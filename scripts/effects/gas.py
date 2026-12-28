"""Fire and smoke in a box. A small 3D gas simulation that films itself for the sprite sheets.

Hot gas rises, swirls and cools, soot is what is left of the fire. The flow is kept free of
sources with a Fourier transform, except where burning gas expands.
"""
import ctypes
import os
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
F = np.float32
_pool = ThreadPoolExecutor(3)


def _library():
    out = os.path.join(tempfile.gettempdir(), "taraz_gas_%d.so" % int(os.path.getmtime(os.path.join(HERE, "gas.c"))))
    if not os.path.exists(out):
        subprocess.check_call(["cc", "-O3", "-march=native", "-ffast-math", "-fopenmp", "-shared", "-fPIC", "-o", out, os.path.join(HERE, "gas.c"), "-lm"])
    return ctypes.CDLL(out)


C = _library()
_p = lambda a: a.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
_list = lambda fs: (ctypes.POINTER(ctypes.c_float) * len(fs))(*[_p(f) for f in fs])
_f = ctypes.c_float


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(shape, cells, seed, octaves=4, gain=0.55):
    """Smooth noise that repeats, with an average of 0 and a spread of about 1."""
    rng = np.random.default_rng(seed)
    out = np.zeros(shape, F)
    size, weight = cells, 1.0
    for _ in range(octaves):
        dims = [max(2, round(size * n / max(shape))) for n in shape]
        grid = rng.standard_normal(dims).astype(F)
        for axis, n in enumerate(shape):
            at = np.arange(n) * dims[axis] / n
            i = np.floor(at).astype(int)
            t = (at - i).astype(F)
            t = t * t * (3 - 2 * t)
            view = [1, 1, 1]
            view[axis] = n
            t = t.reshape(view)
            grid = np.take(grid, i % dims[axis], axis) * (1 - t) + np.take(grid, (i + 1) % dims[axis], axis) * t
        out += grid * F(weight)
        size *= 2
        weight *= gain
    return out / F(out.std() + 1e-6)


class Gas:
    """Fields are indexed [z, y, x]. Lengths are cells, y points up."""

    def __init__(self, nx, ny, nz):
        self.shape = (nz, ny, nx)
        zero = lambda: np.zeros(self.shape, F)
        self.u, self.v, self.w = zero(), zero(), zero()
        self.heat, self.soot, self.fuel = zero(), zero(), zero()
        self.spare = np.zeros((4,) + self.shape, F)
        kz, ky, kx = np.meshgrid(np.fft.fftfreq(nz), np.fft.fftfreq(ny), np.fft.rfftfreq(nx), indexing="ij")
        k2 = kx * kx + ky * ky + kz * kz
        k2[0, 0, 0] = 1
        self.k = [(q / k2).astype(F) for q in (kx, ky, kz)]
        self.q = [q.astype(F) for q in (kx, ky, kz)]
        z, y, x = np.meshgrid(*[np.arange(n, dtype=F) for n in self.shape], indexing="ij")
        self.x, self.y, self.z = x, y, z

    def project(self, source=None):
        """Remove whatever compresses the gas, and let `source` (per second) push it apart."""
        fu = list(_pool.map(np.fft.rfftn, (self.u, self.v, self.w)))
        div = sum(q * f for q, f in zip(self.q, fu))
        if source is not None:
            div = div + 1j / (2 * np.pi) * np.fft.rfftn(source).astype(np.complex64)
        fixed = [(f - k * div) for k, f in zip(self.k, fu)]
        self.u, self.v, self.w = [f.astype(F) for f in _pool.map(lambda f: np.fft.irfftn(f, self.shape), fixed)]

    def step(self, dt, confine=0.0, source=None):
        nz, ny, nx = self.shape
        # The C code reads single precision only.
        for name in ("u", "v", "w", "heat", "soot", "fuel"):
            setattr(self, name, np.ascontiguousarray(getattr(self, name), F))
        if confine:
            C.confine(_p(self.u), _p(self.v), _p(self.w), _f(confine * dt), _p(self.spare), nx, ny, nz)
        self.project(source)
        old = [self.u, self.v, self.w, self.heat, self.soot, self.fuel]
        new = [np.empty(self.shape, F) for _ in old]
        C.advect(_p(self.u), _p(self.v), _p(self.w), _f(dt), len(old), _list(old), _list(new), _p(self.spare), nx, ny, nz)
        self.u, self.v, self.w, self.heat, self.soot, self.fuel = new

    def film(self, fields, centre, half, width, height, depth, aspect=1.0, turn=0.0):
        nz, ny, nx = self.shape
        fields = [np.ascontiguousarray(f, F) for f in fields]
        out = [np.empty((depth, height, width), F) for _ in fields]
        cx, cy, cz = centre
        C.look(len(fields), _list(fields), _list(out), nx, ny, nz, _f(cx), _f(cy), _f(cz), _f(half), _f(aspect), width, height, depth, _f(turn))
        return out


def picture(density, heat, step, thick, shade):
    """Look through a filmed block: cover, heat of what is seen, and which side the light is on.

    density, heat: [depth, row, column]. step: cells per sample. thick, shade: how quickly the
    gas hides what is behind it, and how quickly light dies inside it.
    """
    cover = 1 - np.exp(-density * step * thick)
    left = np.cumprod(1 - cover, axis=0)
    seen = np.concatenate([np.ones_like(left[:1]), left[:-1]]) * cover
    total = seen.sum(0)
    safe = np.maximum(total, 1e-4)
    side = lambda axis, flip: _shade(density * step * shade, axis, flip)
    right, down = side(2, True), side(1, True)
    lft, up = side(2, False), side(1, False)
    gx = ((right - lft) * seen).sum(0) / safe
    gy = ((up - down) * seen).sum(0) / safe
    warm = (heat * seen).sum(0) / safe
    return total, warm, gx, gy


def _shade(d, axis, flip):
    """Light left after coming in from one side of the block."""
    a = np.flip(d, axis) if flip else d
    a = np.exp(-(np.cumsum(a, axis) - a * 0.5))
    return np.flip(a, axis) if flip else a
