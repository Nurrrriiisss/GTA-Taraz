"""What is burnt in the box: one function per sheet. Each returns frames of (cover, heat, gx, gy)."""
import numpy as np

from gas import F, Gas, noise, picture, smooth


def _ball(g, radius, seed, rough=0.35, cells=6, squash=1.0):
    """1 inside a lumpy ball in the middle of the box, 0 outside."""
    nz, ny, nx = g.shape
    x, y, z = g.x - nx / 2, (g.y - ny / 2) / squash, g.z - nz / 2
    r = np.sqrt(x * x + y * y + z * z)
    edge = radius * (1 + rough * np.tanh(noise(g.shape, cells, seed, 3)))
    return (1 - smooth(r, edge - 1.5, edge + 1.5)).astype(F), r


def _reach(density):
    """Middle of a cloud, and how far it goes from there."""
    total = density.sum() + 1e-6
    n = density.shape
    at = []
    for axis in (2, 1, 0):
        line = density.sum(tuple(a for a in range(3) if a != axis))
        at.append(float((line * np.arange(n[axis])).sum() / total))
    z, y, x = np.meshgrid(*[np.arange(m, dtype=F) for m in n], indexing="ij")
    r = np.sqrt((x - at[0]) ** 2 + (y - at[1]) ** 2 + (z - at[2]) ** 2)
    order = np.bincount(np.minimum(r.astype(int), max(n)).ravel(), density.ravel())
    share = np.cumsum(order) / order.sum()
    return at, float(np.searchsorted(share, 0.992))


def _swirls(g, cells, seed):
    """A flow of eddies without sources, used to keep the gas boiling."""
    u, v, w = g.u, g.v, g.w
    g.u, g.v, g.w = [noise(g.shape, cells, seed + i, 3) for i in range(3)]
    g.project()
    flow = [f / f.std() for f in (g.u, g.v, g.w)]
    g.u, g.v, g.w = u, v, w
    return flow


def _open(g, rim=0.04):
    """The box repeats. Whatever reaches its wall is gone instead of coming back on the other side."""
    if not hasattr(g, "inside"):
        nz, ny, nx = g.shape
        far = [1 - np.abs(q / (m / 2) - 1) for q, m in ((g.x, nx), (g.y, ny), (g.z, nz))]
        g.inside = smooth(np.minimum(np.minimum(far[0], far[1]), far[2]), 0.0, rim * 2).astype(F)
    for f in ("heat", "soot", "fuel"):
        setattr(g, f, getattr(g, f) * g.inside)


def _blur(f, cells):
    """How much of f there is around each place."""
    nz, ny, nx = f.shape
    k = [np.fft.fftfreq(nz)[:, None, None], np.fft.fftfreq(ny)[None, :, None], np.fft.rfftfreq(nx)[None, None, :]]
    soft = np.exp(-2 * (np.pi * cells) ** 2 * sum(q * q for q in k)).astype(F)
    return np.fft.irfftn(np.fft.rfftn(f) * soft, f.shape).astype(F)


def _frame(shot, rim=0.9):
    """Fade out before the edge of the picture, so that no billow is ever cut off straight."""
    cover, warm, gx, gy = shot
    h, w = cover.shape
    y, x = np.meshgrid((np.arange(h) + 0.5) / h * 2 - 1, (np.arange(w) + 0.5) / w * 2 - 1, indexing="ij")
    return cover * (1 - smooth(np.sqrt(x * x + y * y), rim - 0.12, rim + 0.08)), warm, gx, gy


def blast(n=112, frames=64, size=256, seed=3, log=print):
    """One billow of an explosion: burning petrol that rolls up, cools from outside and turns to soot."""
    g = Gas(n, n, n)
    ball, r = _ball(g, n * 0.07, seed, 0.45, 8)
    lumps = noise(g.shape, 11, seed + 1, 4)
    g.fuel = ball.copy()
    g.heat = ball * (0.95 + 0.2 * lumps)
    g.soot = ball * 0.2
    nz, ny, nx = g.shape
    out = 1 / np.maximum(r, 1)
    push = ball * n * 0.42 * (1 + 0.7 * np.tanh(lumps))
    for f, q in zip("uvw", (g.x - nx / 2, g.y - ny / 2, g.z - nz / 2)):
        setattr(g, f, q * out * push + noise(g.shape, 9, seed + ord(f), 4) * ball * n * 0.2)
    coarse, fine = _swirls(g, 7, seed + 20), _swirls(g, 17, seed + 40)
    shots, scale = [], None
    total, inner = 2.1, 3
    dt = total / frames / inner
    t, count = 0.0, 0
    for i in range(frames):
        for _ in range(inner):
            # Fuel burns, which heats and expands the gas. Soot is left.
            burn = g.fuel * (1 - np.exp(-dt * 4.2))
            g.fuel -= burn
            g.heat += burn * 0.7
            g.soot += burn * 1.6
            around = _blur(g.soot + g.fuel, n * 0.022)
            skin = 1 - smooth(around, 0.35, 1.25)
            # The skin of a billow loses its heat first, the folds between billows stay bright.
            g.heat *= np.exp(-dt * (0.35 + 3.6 * skin + 1.5 * smooth(t, 0.5, 1.6)))
            here = np.clip(g.soot + g.heat, 0, 1)
            boil = n * dt * (2.3 * np.exp(-t * 1.5) + 0.36)
            for f, a, b in zip("uvw", coarse, fine):
                turn = (count // 2) % n
                setattr(g, f, getattr(g, f) + here * boil * (a * 0.55 + np.roll(b, turn, 1) * 0.45))
            g.v += (g.heat * 0.55 - g.soot * 0.05) * dt * n
            weight = g.soot + g.heat
            g.v -= (g.v * weight).sum() / (weight.sum() + 1e-3) * 0.5
            still = np.exp(-dt * (0.25 + 0.9 * smooth(t, 0, 0.6)))
            g.u, g.v, g.w = g.u * still, g.v * still, g.w * still
            g.step(dt, 0.3, burn / dt * 2.7)
            _open(g)
            g.heat, g.soot, g.fuel = [np.maximum(q, 0) for q in (g.heat, g.soot, g.fuel)]
            t += dt
            count += 1
        d = g.soot + g.fuel * 0.8
        at, far = _reach(d)
        scale = far if scale is None else scale + (max(far, scale) - scale) * 0.35
        half = min(scale * 1.08, n * 0.5)
        depth = int(half * 2)
        fd, fh = g.film([d, g.heat], at, half, size, size, depth)
        shots.append(_frame(picture(fd, np.clip(fh, 0, 1.6), 96 / n * 2 * half / depth, 0.5, 0.13)) + (half,))
        if i % 16 == 15:
            log("blast", i + 1, "reach %.1f of %d" % (far, n // 2), "heat %.2f" % g.heat.max(), "soot %.2f" % g.soot.max(), "speed %.1f" % abs(g.u).max())
    return shots


def smoke(n=112, frames=64, size=256, seed=11, log=print):
    """A cold billow that swells, rolls and comes apart. Exhaust, tyres, dust and thick black smoke."""
    g = Gas(n, n, n)
    ball, r = _ball(g, n * 0.15, seed, 0.4, 7)
    lumps = noise(g.shape, 13, seed + 1, 4)
    g.soot = ball * np.clip(1.1 + 0.4 * lumps, 0, 2)
    nz, ny, nx = g.shape
    out = 1 / np.maximum(r, 1)
    for f, q in zip("uvw", (g.x - nx / 2, g.y - ny / 2, g.z - nz / 2)):
        setattr(g, f, (q * out * 0.55 + noise(g.shape, 7, seed + ord(f), 4) * 0.3) * ball * n)
    coarse, fine = _swirls(g, 6, seed + 20), _swirls(g, 15, seed + 40)
    shots, scale = [], None
    total, inner = 2.6, 3
    dt = total / frames / inner
    t, count = 0.0, 0
    for i in range(frames):
        for _ in range(inner):
            around = _blur(g.soot, n * 0.03)
            # It thins from the skin inwards.
            g.soot *= np.exp(-dt * (0.1 + 1.5 * smooth(t, 0.7, 2.6) * (1 - smooth(around, 0.1, 0.9))))
            here = np.clip(g.soot * 1.5, 0, 1)
            boil = n * dt * (1.7 * np.exp(-t * 0.9) + 0.32)
            for f, a, b in zip("uvw", coarse, fine):
                setattr(g, f, getattr(g, f) + here * boil * (a * 0.6 + np.roll(b, (count // 2) % n, 1) * 0.4))
            swell = here * 0.9 * np.exp(-t * 1.6)
            still = np.exp(-dt * (0.35 + 0.5 * smooth(t, 0, 0.8)))
            g.u, g.v, g.w = g.u * still, g.v * still, g.w * still
            g.step(dt, 0.26, swell)
            _open(g)
            g.soot = np.maximum(g.soot, 0)
            t += dt
            count += 1
        at, far = _reach(g.soot)
        scale = far if scale is None else scale + (max(far, scale) - scale) * 0.35
        half = min(scale * 1.08, n * 0.5)
        depth = int(half * 2)
        fd, fh = g.film([g.soot, g.heat], at, half, size, size, depth)
        shots.append(_frame(picture(fd, fh, 96 / n * 2 * half / depth, 0.17 + 0.05 * i / frames, 0.05)) + (half,))
        if i % 16 == 15:
            log("smoke", i + 1, "reach %.1f of %d" % (far, n // 2), "soot %.2f" % g.soot.max(), "speed %.1f" % abs(g.u).max())
    return shots


def flame(n=96, frames=32, size=128, seed=5, log=print, tail=10):
    """Fire that keeps burning, twice as high as wide. The last frames lead back to the first."""
    nx, ny, nz = n * 3 // 4, n * 3 // 2, n * 3 // 4
    g = Gas(nx, ny, nz)
    foot = n * 0.19
    x, z = g.x - nx / 2, g.z - nz / 2
    wobble = [noise(g.shape, c, seed + i, 3) for i, c in enumerate((9, 9, 14))]
    coarse, fine = _swirls(g, 8, seed + 20), _swirls(g, 18, seed + 40)
    ground = foot * 0.9
    dt, inner = 0.0125, 3
    warm_up = 70
    shots = []
    for i in range(warm_up + (frames + tail) * inner):
        r = np.sqrt((x + wobble[0] * 2.2) ** 2 + (z + wobble[1] * 2.2) ** 2 + ((g.y - ground) * 1.5) ** 2)
        feed = (1 - smooth(r, foot * 0.7, foot * 1.08)) * np.clip(0.75 + 0.6 * np.roll(wobble[2], i, 1), 0.05, 1.6)
        g.fuel = np.maximum(g.fuel, feed)
        burn = g.fuel * (1 - np.exp(-dt * 7))
        g.fuel -= burn
        g.heat += burn * 0.95
        g.soot += burn * 0.5
        thin = 1 - smooth(_blur(g.heat, n * 0.02), 0.1, 0.8)
        g.heat *= np.exp(-dt * (1.5 + 6.5 * thin))
        g.soot *= np.exp(-dt * 2.6)
        here = np.clip(g.heat, 0, 1)
        for f, a, b in zip("uvw", coarse, fine):
            setattr(g, f, getattr(g, f) + here * n * dt * (np.roll(a, i, 1) * 1.3 + np.roll(b, i, 1) * 1.1))
        g.v += g.heat * dt * n * 5.6
        # Air comes in at the foot, and everything leaves at the top.
        lid = smooth(g.y, ny * 0.9, ny * 0.97) + 1 - smooth(g.y, 1, 4)
        for f in ("u", "v", "w"):
            setattr(g, f, getattr(g, f) * (1 - 0.6 * lid) * np.exp(-dt * 0.8))
        for f in ("heat", "soot", "fuel"):
            setattr(g, f, np.maximum(getattr(g, f), 0) * (1 - smooth(g.y, ny * 0.86, ny * 0.95)))
        g.step(dt, 0.34, burn / dt * 0.5)
        _open(g)
        if i < warm_up or (i - warm_up) % inner:
            continue
        glow = smooth(g.heat, 0.06, 0.5) * 1.2
        at = (nx / 2, ny * 0.5 - 1, nz / 2)
        fd, fh = g.film([glow, g.heat], at, ny * 0.5 - 1, size, size * 2, nx, aspect=0.5)
        shots.append(picture(fd, np.clip(fh, 0, 1.6), 96 / n, 0.16, 0.05))
        if len(shots) % 16 == 0:
            log("flame", len(shots), "heat %.2f" % g.heat.max(), "speed %.1f" % abs(g.v).max())
    # Close the loop: the frames past the end melt into the first ones.
    loop = []
    for i in range(frames):
        if i < tail:
            k = (i + 0.5) / tail
            loop.append(tuple(a * F(k) + b * F(1 - k) for a, b in zip(shots[i], shots[frames + i])))
        else:
            loop.append(shots[i])
    h, w = loop[0][0].shape
    y, x = np.meshgrid((np.arange(h) + 0.5) / h, (np.arange(w) + 0.5) / w * 2 - 1, indexing="ij")
    rim = ((1 - smooth(np.abs(x), 0.8, 0.98)) * smooth(y, 0.01, 0.12) * (1 - smooth(y, 0.95, 0.995))).astype(F)
    return [(c * rim, warm, gx, gy) for c, warm, gx, gy in loop]


def jets(n=96, frames=16, size=256, seed=2, log=print):
    """Burnt powder leaving a barrel: torn tongues of fire, the long ones ahead and short ones out of
    the slots at the side. For each of four shots: from the side early and late, then from the front
    early and late. Seen from the side it flies to the right.

    A simulated jet rolls up into a mushroom. A flash is over long before that, so it is modelled."""
    nx, ny, nz = n * 3 // 2, n, n
    x, y, z = [q.astype(F) for q in np.meshgrid(np.arange(nx), np.arange(ny), np.arange(nz), indexing="ij")]
    x, y, z = [q.transpose(2, 1, 0) for q in (x, y, z)]
    rows = []
    for shot in range(frames // 4):
        rng = np.random.default_rng(seed + shot * 7)
        tongues = []
        for i in range(int(rng.integers(3, 6))):
            tilt, turn = abs(rng.normal(0, 0.16)), rng.random() * 6.28
            tongues.append((tilt, turn, n * rng.uniform(0.75, 1.3), n * rng.uniform(0.09, 0.15)))
        petals, first = int(rng.integers(3, 6)), rng.random() * 6.28
        for i in range(petals):
            tongues.append((rng.uniform(0.75, 1.15), first + i * 6.28 / petals, n * rng.uniform(0.3, 0.52), n * rng.uniform(0.06, 0.1)))
        warp = [noise((nz, ny, nx), 9, seed + shot * 11 + i, 5, 0.62) for i in range(3)]
        grit = noise((nz, ny, nx), 22, seed + shot * 11 + 5, 4, 0.6)
        taken = []
        for late in (0, 1):
            start = nx * 0.06
            far = np.sqrt((x - start) ** 2 + (y - ny / 2) ** 2 + (z - nz / 2) ** 2)
            loose = np.clip(far / n, 0, 1) ** 0.8 * n * (0.055 + 0.045 * late)
            px, py, pz = x - start + warp[0] * loose, y - ny / 2 + warp[1] * loose, z - nz / 2 + warp[2] * loose
            glow, heat = np.zeros((nz, ny, nx), F), np.zeros((nz, ny, nx), F)
            for tilt, turn, long_, wide in tongues:
                long_, wide = long_ * (1 + 0.18 * late), wide * (1 + 0.35 * late)
                dx, dy, dz = np.cos(tilt), np.sin(tilt) * np.cos(turn), np.sin(tilt) * np.sin(turn)
                s = px * dx + py * dy + pz * dz
                k = np.clip(s / long_, 0, 1)
                off = np.sqrt(np.maximum((px - s * dx) ** 2 + (py - s * dy) ** 2 + (pz - s * dz) ** 2, 0))
                body = wide * (0.28 + 2.1 * k**0.6 * (1 - k) ** 0.75) * (s > -2)
                fill = 1 - smooth(off / np.maximum(body, 0.5), 0.35, 1.05)
                fill = fill * smooth(k, 0.12 + 0.12 * late, 0.3) if late else fill
                glow = np.maximum(glow, fill * (1 - smooth(k, 0.8, 1.0)))
                heat = np.maximum(heat, fill * (1.45 - 0.35 * late) * (1 - 0.62 * k))
            torn = smooth(glow + grit * (0.16 + 0.1 * late), 0.22, 0.72) * smooth(glow, 0.02, 0.22)
            heat = heat * (0.82 + 0.2 * grit)
            g = Gas.__new__(Gas)
            g.shape = (nz, ny, nx)
            fd, fh = Gas.film(g, [torn, heat], (nx * 0.5, ny / 2, nz / 2), nx * 0.5, size, size, n)
            taken.append(_frame(picture(fd, np.clip(fh, 0, 1.6), 1.4, 0.075, 0.04), 1.02))
            fd, fh = Gas.film(g, [torn, heat], (nx * 0.5, ny / 2, nz / 2), n * 0.46, size, size, nx, turn=np.pi / 2)
            taken.append(_frame(picture(fd, np.clip(fh, 0, 1.6), 1.0, 0.06, 0.04)))
        rows += [taken[0], taken[2], taken[1], taken[3]]
        log("jet", shot + 1)
    return rows
