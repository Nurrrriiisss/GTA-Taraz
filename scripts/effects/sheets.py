"""Simulate, film and pack everything the effects of the game are drawn with.

    python3 scripts/effects/sheets.py [folder for finished frames]

Needs Python 3 with numpy and Pillow, and a C compiler. Takes about five minutes on four cores.
Writes src/game/vfx/fire.webp (cover and heat) and src/game/vfx/light.webp (side light and marks).
The places of the frames are listed in src/game/vfx/atlas.ts.
"""
import os
import sys
import tempfile
from multiprocessing import get_context

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

# name: recipe, frames, edge of a frame in the sheet, seed, grid
JOBS = {
    "blast_a": ("blast", 32, 192, 13, 128),
    "blast_b": ("blast", 32, 192, 21, 128),
    "smoke_a": ("smoke", 32, 128, 11, 112),
    "smoke_b": ("smoke", 32, 128, 27, 112),
    "flame": ("flame", 32, 96, 5, 104),
    "jets": ("jets", 16, 256, 2, 96),
}


def work(args):
    name, folder = args
    import numpy as np

    import recipes

    path = os.path.join(folder, name + ".npy")
    recipe, frames, size, seed, n = JOBS[name]
    if not os.path.exists(path):
        shots = getattr(recipes, recipe)(n=n, frames=frames, size=size, seed=seed, log=lambda *a: print(name, *a, flush=True))
        np.save(path, np.array([np.stack(s[:4]) for s in shots], np.float16))
    return name


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tempfile.gettempdir(), "taraz_effects")
    os.makedirs(folder, exist_ok=True)
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    with get_context("spawn").Pool(4) as pool:
        for name in pool.imap_unordered(work, [(name, folder) for name in JOBS], chunksize=1):
            print("ready:", name, flush=True)
    pack(folder)


def pack(folder):
    import numpy as np
    from PIL import Image

    import marks

    frames = {name: np.load(os.path.join(folder, name + ".npy")).astype(np.float32) for name in JOBS}
    W, H = 2560, 2048
    sheet = np.zeros((4, H, W), np.float32)
    sheet[2:] = 0.5

    def put(name, x0, y0, columns, first=0):
        for i, shot in enumerate(frames[name]):
            h, w = shot.shape[1:]
            x, y = x0 + ((i + first) % columns) * w, y0 + ((i + first) // columns) * h
            cover, heat, gx, gy = shot
            sheet[0, y : y + h, x : x + w] = cover
            # Outside the cloud there is no heat to speak of. Keep what is next to it, for soft edges.
            sheet[1, y : y + h, x : x + w] = np.clip(heat / 1.5, 0, 1)
            sheet[2, y : y + h, x : x + w] = 0.5 + 0.5 * np.clip(gx * 1.6, -1, 1)
            sheet[3, y : y + h, x : x + w] = 0.5 + 0.5 * np.clip(gy * 1.6, -1, 1)

    put("blast_a", 0, 0, 8)
    put("blast_b", 0, 0, 8, 32)
    put("smoke_a", 1536, 0, 8)
    put("smoke_b", 1536, 0, 8, 32)
    put("flame", 0, 1536, 16)
    put("jets", 1536, 1024, 4)
    grey = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    fire = np.concatenate([grey(sheet[0]), grey(sheet[1])])
    half = lambda a: a.reshape(H // 2, 2, W // 2, 2).mean((1, 3))
    side = np.concatenate([grey(half(sheet[2])), grey(half(sheet[3]))], 1)
    tiles, big = marks.tiles(256)
    keep, glow = np.full((1024, 1024), 0.5, np.float32), np.zeros((1024, 1024), np.float32)
    for i, (k, a) in list(tiles.items()) + [(8, big)]:
        y, x, n = i // 4 * 256, i % 4 * 256, len(k)
        keep[y : y + n, x : x + n] = k / 2
        glow[y : y + n, x : x + n] = a
    row = np.full((1024, W), 128, np.uint8)
    row[:, :1024] = grey(keep)
    row[:, 1024:2048] = grey(glow)
    out = os.path.join(HERE, "../../src/game/vfx")
    os.makedirs(out, exist_ok=True)
    for name, image, quality in (("fire", fire, 62), ("light", np.concatenate([side, row]), 70)):
        path = os.path.join(out, name + ".webp")
        Image.fromarray(image).convert("RGB").save(path, quality=quality, method=6)
        print(name, image.shape, os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    main()
