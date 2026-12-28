// The slow loops of gas.py. Fields are float arrays, x fastest, then y, then z. The box repeats.
#include <math.h>
#include <stdint.h>

static inline int wrap(int i, int n) { i %= n; return i < 0 ? i + n : i; }
static inline float mix(float a, float b, float t) { return a + (b - a) * t; }

typedef struct { int x0, x1, y0, y1, z0, z1; float fx, fy, fz; } Cell;
static inline Cell cell(float x, float y, float z, int nx, int ny, int nz) {
  Cell c;
  int i = (int)floorf(x), j = (int)floorf(y), k = (int)floorf(z);
  c.fx = x - i; c.fy = y - j; c.fz = z - k;
  c.x0 = wrap(i, nx); c.x1 = c.x0 + 1 == nx ? 0 : c.x0 + 1;
  c.y0 = wrap(j, ny) * nx; c.y1 = wrap(j + 1, ny) * nx;
  c.z0 = wrap(k, nz) * nx * ny; c.z1 = wrap(k + 1, nz) * nx * ny;
  return c;
}
static inline float read(const float *f, const Cell *c, float *lo, float *hi) {
  float a = f[c->x0 + c->y0 + c->z0], b = f[c->x1 + c->y0 + c->z0], d = f[c->x0 + c->y1 + c->z0], e = f[c->x1 + c->y1 + c->z0];
  float g = f[c->x0 + c->y0 + c->z1], h = f[c->x1 + c->y0 + c->z1], p = f[c->x0 + c->y1 + c->z1], q = f[c->x1 + c->y1 + c->z1];
  if (lo) {
    *lo = fminf(fminf(fminf(a, b), fminf(d, e)), fminf(fminf(g, h), fminf(p, q)));
    *hi = fmaxf(fmaxf(fmaxf(a, b), fmaxf(d, e)), fmaxf(fmaxf(g, h), fmaxf(p, q)));
  }
  return mix(mix(mix(a, b, c->fx), mix(d, e, c->fx), c->fy), mix(mix(g, h, c->fx), mix(p, q, c->fx), c->fy), c->fz);
}

/* Carry fields along the flow (u, v, w in cells per second). The back-and-forth correction of
   MacCormack keeps small swirls that a plain step would blur away. */
void advect(const float *u, const float *v, const float *w, float dt, int count, const float **from, float **to, float *spare,
            int nx, int ny, int nz) {
  long n = (long)nx * ny * nz;
  for (int f = 0; f < count; f++) {
    const float *a = from[f];
    float *b = to[f];
#pragma omp parallel for schedule(static)
    for (int k = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) {
      long o = i + (long)nx * (j + (long)ny * k);
      Cell c = cell(i - u[o] * dt, j - v[o] * dt, k - w[o] * dt, nx, ny, nz);
      spare[o] = read(a, &c, 0, 0);
    }
#pragma omp parallel for schedule(static)
    for (int k = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) {
      long o = i + (long)nx * (j + (long)ny * k);
      Cell back = cell(i + u[o] * dt, j + v[o] * dt, k + w[o] * dt, nx, ny, nz);
      float again = read(spare, &back, 0, 0), lo, hi;
      Cell c = cell(i - u[o] * dt, j - v[o] * dt, k - w[o] * dt, nx, ny, nz);
      read(a, &c, &lo, &hi);
      float r = spare[o] + 0.5f * (a[o] - again);
      b[o] = r < lo ? lo : r > hi ? hi : r;
    }
  }
  (void)n;
}

/* Swirls that the grid is too coarse for are pushed back in (vorticity confinement). */
void confine(float *u, float *v, float *w, float strength, float *spare, int nx, int ny, int nz) {
#define AT(f, i, j, k) f[wrap(i, nx) + nx * (wrap(j, ny) + (long)ny * wrap(k, nz))]
#define CURL(i, j, k, X, Y, Z) \
  float X = 0.5f * (AT(w, i, j + 1, k) - AT(w, i, j - 1, k) - AT(v, i, j, k + 1) + AT(v, i, j, k - 1)); \
  float Y = 0.5f * (AT(u, i, j, k + 1) - AT(u, i, j, k - 1) - AT(w, i + 1, j, k) + AT(w, i - 1, j, k)); \
  float Z = 0.5f * (AT(v, i + 1, j, k) - AT(v, i - 1, j, k) - AT(u, i, j + 1, k) + AT(u, i, j - 1, k));
  long n = (long)nx * ny * nz;
  float *m = spare, *fx = spare + n, *fy = spare + 2 * n, *fz = spare + 3 * n;
#pragma omp parallel for schedule(static)
  for (int k = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) {
    CURL(i, j, k, X, Y, Z)
    m[i + nx * (j + (long)ny * k)] = sqrtf(X * X + Y * Y + Z * Z);
  }
#pragma omp parallel for schedule(static)
  for (int k = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) {
    long o = i + nx * (j + (long)ny * k);
    CURL(i, j, k, X, Y, Z)
    float gx = AT(m, i + 1, j, k) - AT(m, i - 1, j, k), gy = AT(m, i, j + 1, k) - AT(m, i, j - 1, k), gz = AT(m, i, j, k + 1) - AT(m, i, j, k - 1);
    float s = strength / (sqrtf(gx * gx + gy * gy + gz * gz) + 1e-5f);
    fx[o] = s * (gy * Z - gz * Y); fy[o] = s * (gz * X - gx * Z); fz[o] = s * (gx * Y - gy * X);
  }
#pragma omp parallel for schedule(static)
  for (long o = 0; o < n; o++) { u[o] += fx[o]; v[o] += fy[o]; w[o] += fz[o]; }
}

/* Read `count` fields at the points of a picture: columns right, rows down, depth away from the eye. */
void look(int count, const float **from, float **to, int nx, int ny, int nz, float cx, float cy, float cz, float half,
          float aspect, int width, int height, int depth, float turn) {
  float s = sinf(turn), c = cosf(turn);
#pragma omp parallel for schedule(static)
  for (int k = 0; k < depth; k++) for (int j = 0; j < height; j++) for (int i = 0; i < width; i++) {
    float a = ((i + 0.5f) / width * 2 - 1) * half * aspect, b = (1 - (j + 0.5f) / height * 2) * half, d = ((k + 0.5f) / depth * 2 - 1) * half * aspect;
    float x = cx + a * c + d * s, y = cy + b, z = cz - a * s + d * c;
    long o = i + (long)width * (j + (long)height * k);
    if (x < 0 || y < 0 || z < 0 || x > nx - 1 || y > ny - 1 || z > nz - 1) { for (int f = 0; f < count; f++) to[f][o] = 0; continue; }
    Cell q = cell(x, y, z, nx, ny, nz);
    for (int f = 0; f < count; f++) to[f][o] = read(from[f], &q, 0, 0);
  }
}
