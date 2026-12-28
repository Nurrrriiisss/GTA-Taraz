"""Pictures of the simulated frames in the colours of the game, to judge a recipe by."""
import numpy as np
from PIL import Image


def ramp(h):
    """Colour of glowing soot. The same curve is in src/game/vfx/sprites.ts."""
    h = np.clip(h, 0, 1.4)[..., None]
    return np.array([7.5, 5.2, 3.2]) * h ** np.array([2.3, 3.6, 7.0]) * np.array([1.0, 0.62, 0.42])


def develop(shot, warm=1.0, tint=(0.05, 0.047, 0.045), sun=(0.55, 0.75), back=(0.30, 0.38, 0.47)):
    cover, heat, gx, gy = shot[:4]
    a = np.clip(cover, 0, 1)[..., None]
    light = np.clip(0.62 + 0.75 * (gx * sun[0] + gy * sun[1]), 0.05, 2)[..., None] * np.array([1.9, 1.75, 1.5])
    c = np.array(tint) * light * a + ramp(heat * warm) * a + np.array(back) * (1 - a)
    c = np.clip((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0, 1)
    return (c ** (1 / 2.2) * 255).astype(np.uint8)


def sheet(shots, path, pick, cols=8, size=160, **more):
    high = size * shots[0][0].shape[0] // shots[0][0].shape[1]
    tiles = [Image.fromarray(develop(shots[i], **more)).resize((size, high)) for i in pick]
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new("RGB", (cols * size, rows * high))
    for i, t in enumerate(tiles):
        out.paste(t, ((i % cols) * size, (i // cols) * high))
    out.save(path)
