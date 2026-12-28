"""What bullets and fire leave behind, painted flat. Every mark is two pictures: how much light the
surface keeps (1 is untouched, 0 black, up to 2 for fresh stone), and light that is added."""
import numpy as np

from gas import noise, smooth

F = np.float32


def _paper(size, seed):
    y, x = np.meshgrid((np.arange(size) + 0.5) / size * 2 - 1, (np.arange(size) + 0.5) / size * 2 - 1, indexing="ij")
    grain = lambda cells, k=0, octaves=4: noise((1, size, size), cells, seed + k, octaves)[0]
    return x, y, np.sqrt(x * x + y * y), np.arctan2(y, x), grain


def _around(angle, seed, waves=(3, 5, 8, 13)):
    """An uneven outline: one number for every direction."""
    rng = np.random.default_rng(seed)
    return sum(np.cos(angle * w + rng.random() * 6.3) * rng.random() / (1 + i * 0.6) for i, w in enumerate(waves)) / 2


def concrete(size, seed):
    x, y, r, a, grain = _paper(size, seed)
    uneven = 1 + 0.4 * _around(a, seed) + 0.1 * grain(14)
    pit, chip = 0.17 * uneven, 0.46 * (1 + 0.55 * _around(a, seed + 3) + 0.14 * grain(9, 2))
    keep = np.ones_like(r)
    fresh = 1 - smooth(r, chip - 0.05, chip + 0.03)
    keep += fresh * (0.42 + 0.22 * grain(24, 4))
    # The crater is lit from above: its upper rim lies in shade.
    keep -= fresh * smooth(y, -0.4, 0.3) * 0 + fresh * 0.35 * smooth(-y / (r + 0.05), -0.2, 1) * smooth(r, 0.1, 0.45)
    keep -= (1 - smooth(r, pit * 0.75, pit * 1.35)) * (1.25 + 0.1 * grain(30, 5))
    rng = np.random.default_rng(seed + 9)
    for _ in range(4):
        to = rng.random() * 6.3
        bend = a - to + 0.16 * np.sin(r * 9 + rng.random() * 6)
        line = np.abs(np.arctan2(np.sin(bend), np.cos(bend))) * r
        keep -= 0.55 * (1 - smooth(line, 0.004, 0.016)) * smooth(r, 0.15, 0.3) * (1 - smooth(r, 0.45, 0.45 + 0.4 * rng.random()))
    dust = np.exp(-((r / 0.62) ** 2) * 2.4) * (1 - fresh)
    return keep + dust * 0.16, np.zeros_like(r)


def metal(size, seed):
    x, y, r, a, grain = _paper(size, seed)
    hole = 0.13 * (1 + 0.24 * _around(a, seed, (3, 4, 6)))
    lip = np.exp(-(((r - hole * 1.35) / 0.045) ** 2))
    scrape = np.exp(-(((r - 0.27) / 0.12) ** 2)) * (0.55 + 0.45 * smooth(np.sin(a * 41 + grain(6) * 2), 0.1, 0.9))
    keep = 1 + 0.75 * lip * (0.6 + 0.4 * np.sin(a - 0.8)) + 0.5 * scrape - 0.35 * np.exp(-(((r - 0.4) / 0.1) ** 2)) * (0.7 + 0.3 * grain(12))
    keep = keep * (1 - (1 - smooth(r, hole * 0.82, hole * 1.02)) * 0.97)
    glint = 0.5 * lip * smooth(np.sin(a + 2.4), 0.35, 1) + 0.12 * scrape
    return keep, glint


def wood(size, seed):
    x, y, r, a, grain = _paper(size, seed)
    fibre = noise((1, size, size), 40, seed + 2, 2)[0]
    fibre = np.mean([np.roll(fibre, i, 0) for i in range(-size // 9, size // 9, 2)], 0)
    fibre /= fibre.std()
    shape = np.sqrt((x * 1.9) ** 2 + (y * 0.95) ** 2) + 0.05 * fibre
    keep = np.ones_like(r)
    torn = 1 - smooth(shape, 0.42, 0.6)
    keep += torn * (0.62 + 0.24 * fibre) - (1 - smooth(shape, 0.13, 0.22)) * 1.5
    return keep, np.zeros_like(r)


def glass(size, seed):
    x, y, r, a, grain = _paper(size, seed)
    rng = np.random.default_rng(seed)
    n = 17 + seed % 5
    rays = np.sort((np.arange(n) + rng.random(n) * 0.75) * 2 * np.pi / n)
    lines = np.zeros_like(r)
    thin = 0.9 / size
    reach = 0.5 + 0.45 * rng.random(n)
    for to, far in zip(rays, reach):
        bend = a - to + 0.022 * np.sin(r * 14 + to * 3) * r
        d = np.abs(np.arctan2(np.sin(bend), np.cos(bend))) * r
        lines = np.maximum(lines, (1 - smooth(d, thin, thin * 3.6)) * (1 - smooth(r, far - 0.15, far)) * smooth(r, 0.05, 0.08))
    # Straight pieces from ray to ray, like a web.
    at = np.searchsorted(rays, np.mod(a, 2 * np.pi))
    left, right = rays[(at - 1) % n], rays[at % n]
    width = np.mod(right - left, 2 * np.pi)
    from_middle = np.mod(np.mod(a, 2 * np.pi) - left, 2 * np.pi) - width / 2
    straight = r * np.cos(from_middle) / np.cos(width / 2)
    for k, ring in enumerate((0.16, 0.28, 0.43, 0.6)):
        jitter = np.array([ring * (1 + 0.24 * (rng.random() - 0.5)) for _ in range(n)])[at % n]
        gate = np.array([rng.random() for _ in range(n)])[at % n] > 0.16 + 0.17 * k
        lines = np.maximum(lines, (1 - smooth(np.abs(straight - jitter), thin, thin * 3.4)) * gate * (1 - 0.18 * k))
    hole = 1 - smooth(r, 0.045, 0.06)
    frost = np.exp(-((r / 0.2) ** 2)) * (0.6 + 0.4 * grain(50))
    keep = (1 + 0.35 * frost - 0.35 * lines) * (1 - 0.95 * hole)
    return keep, np.clip(lines * 0.95 + frost * 0.34, 0, 1) * (1 - hole)


def soil(size, seed):
    x, y, r, a, grain = _paper(size, seed)
    edge = 0.36 * (1 + 0.5 * _around(a, seed) + 0.1 * grain(10))
    keep = 1 - 0.62 * (1 - smooth(r, edge * 0.5, edge * 1.1))
    crumbs = smooth(grain(34, 3), 1.15, 1.7) * np.exp(-((r / 0.6) ** 2) * 1.6)
    return keep - 0.4 * crumbs + 0.25 * np.exp(-(((r - edge * 1.25) / 0.1) ** 2)), np.zeros_like(r)


def scorch(size, seed):
    x, y, r, a, grain = _paper(size, seed)
    ragged = r * (1 + 0.3 * _around(a, seed, (2, 3, 5, 9)) + 0.11 * grain(6) + 0.04 * grain(20, 1))
    core = 1 - smooth(ragged, 0.2, 0.8)
    # Soot thrown outwards: broad, uneven tongues instead of a star.
    turn = np.mod(a, 2 * np.pi) / (2 * np.pi)
    at = np.arange(256) / 256
    broad = np.interp(turn, at, noise((1, 8, 256), 24, seed + 5, 2)[0][3], period=1)
    fine = np.interp(turn, at, noise((1, 8, 256), 90, seed + 6, 2)[0][3], period=1)
    tongues = np.clip(0.3 + 0.3 * broad + 0.13 * fine + 0.16 * grain(9, 3), 0, 1)
    rays = tongues * (1 - smooth(ragged, 0.5, 1.0 + 0.1 * broad)) * smooth(ragged, 0.15, 0.5)
    speck = smooth(grain(70, 4), 1.5, 2.1) * (1 - smooth(r, 0.5, 0.92))
    dark = np.clip(core * (0.93 + 0.06 * grain(16, 2)) + rays * 0.75 + speck * 0.35, 0, 0.965) * (1 - smooth(r, 0.8, 0.985))
    ash = np.exp(-((r / 0.33) ** 2)) * smooth(grain(9, 7), 0.4, 1.6) * 0.13
    return 1 - dark + ash, np.zeros_like(r)


def tiles(size):
    """Sixteen places of a four by four sheet. A big scorch takes four of them."""
    out = {0: concrete(size, 1), 1: concrete(size, 5), 2: metal(size, 2), 3: metal(size, 7)}
    out.update({4: wood(size, 3), 5: glass(size, 4), 6: glass(size, 9), 7: soil(size, 6)})
    out.update({10: scorch(size, 12), 11: scorch(size, 31), 14: concrete(size, 21), 15: glass(size, 17)})
    return out, scorch(size * 2, 40)
