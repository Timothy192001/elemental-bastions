"""Realism stage 8: the particle flipbook atlas from Kenney's CC0 sprites, in the layout of look-and-move's
FLIPBOOK (src/game/fx.ts there, look plan step 58): 4 x 4 cells of 128 px (512 px in all), cell 0 the soft
disc, cells 1-7 a smoke puff that grows and breaks up over its life, cells 8-15 a flame tongue that flickers
(white-hot root, orange body, red tips in the colour channels; the particle's own colour multiplies it).
Drop-in: the same cells as the atlas fx.ts draws in code, so swapping the image changes nothing else.

usage: python3 -I tools/assets/flipbook.py <kenney smoke dir> <kenney particle pack dir> public/fx/flipbook.webp
  (the Smoke pack's "PNG/White puff" and the Particle Pack's "PNG (Transparent)" folders are read)
"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter

SMOKE, PARTS, OUT = sys.argv[1:4]
CELLS, C = 4, 128
SMOKE_FIRST, SMOKE_FRAMES = 1, 7
FLAME_FIRST, FLAME_FRAMES = 8, 8
PUFF = 'whitePuff00.png'       # the puff every smoke frame is made from
NOISE = 'smoke_03.png'         # its alpha eats the puff away as it ages
TONGUES = ['flame_05.png', 'flame_06.png']
rng = np.random.default_rng(0x5EED)

atlas = np.zeros((CELLS * C, CELLS * C, 4), np.float32)


def at(n):
    return (n % CELLS) * C, (n // CELLS) * C


def rgba(path):
    return np.asarray(Image.open(path).convert('RGBA'), np.float32) / 255.0


def fit(img, scale, dx=0.0, dy=0.0):
    """img (h, w, 4) scaled to `scale` of a cell, centred (+ offset in cells), in a C x C cell."""
    h, w = img.shape[:2]
    k = scale * C / max(h, w)
    im = Image.fromarray((img * 255).astype(np.uint8), 'RGBA').resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255.0
    cell = np.zeros((C, C, 4), np.float32)
    x0 = round(C / 2 - a.shape[1] / 2 + dx * C)
    y0 = round(C / 2 - a.shape[0] / 2 + dy * C)
    xs, ys = max(0, x0), max(0, y0)
    xe, ye = min(C, x0 + a.shape[1]), min(C, y0 + a.shape[0])
    cell[ys:ye, xs:xe] = a[ys - y0:ye - y0, xs - x0:xe - x0]
    return cell


def put(n, cell):
    x, y = at(n)
    # keep a 2 px clear border so neighbouring cells never bleed in with mip-mapping / filtering
    cell[:2] = cell[-2:] = 0
    cell[:, :2] = cell[:, -2:] = 0
    atlas[y:y + C, x:x + C] = cell


# 0: the soft disc (same stops as the coded one)
yy, xx = np.mgrid[0:C, 0:C] + 0.5
r = np.hypot(xx - C / 2, yy - C / 2) / (C / 2)
stops = [(0.0, 1.0), (0.45, 0.72), (0.8, 0.18), (1.0, 0.0)]
disc = np.interp(r, [s[0] for s in stops], [s[1] for s in stops])
cell = np.ones((C, C, 4), np.float32)
cell[..., 3] = disc
put(0, cell)

# 1-7: smoke. The puff grows (0.62 -> 0.96 of a cell), turns slowly, its edge frays and it thins from the
# inside out (noise threshold rising), lit from above (top 1.0, underside 0.86, like the coded atlas).
puff = rgba(os.path.join(SMOKE, PUFF))
noise = rgba(os.path.join(PARTS, NOISE))[..., 3]
for k in range(SMOKE_FRAMES):
    t = k / (SMOKE_FRAMES - 1)
    im = Image.fromarray((puff * 255).astype(np.uint8), 'RGBA').rotate(t * 25, resample=Image.BICUBIC, expand=True)
    if t > 0:
        im = im.filter(ImageFilter.GaussianBlur(1 + t * 5))
    cell = fit(np.asarray(im, np.float32) / 255.0, 0.62 + 0.34 * t, 0, -0.04 * t)
    n = np.asarray(Image.fromarray((noise * 255).astype(np.uint8)).resize((C, C), Image.BILINEAR).rotate(k * 40), np.float32) / 255.0
    eat = np.clip((n - (1 - t) * 1.1 + 0.15) * 2.2, 0, 1) * t       # 0 at birth, holes open with age
    eat = np.asarray(Image.fromarray((eat * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), np.float32) / 255.0
    cell[..., 3] *= (1 - eat) * (1 - 0.45 * t)
    shade = 1.0 - 0.14 * np.clip((yy / C - 0.3) / 0.45, 0, 1)
    cell[..., :3] = shade[..., None]
    put(SMOKE_FIRST + k, cell)

# 8-15: flame. The two tongues alternate, each frame swayed (sheared at the top) and stretched a little.
tongues = [rgba(os.path.join(PARTS, f)) for f in TONGUES]
ramp_y = np.linspace(0, 1, C)[:, None]           # 0 top .. 1 root
for k in range(FLAME_FRAMES):
    ph = k / FLAME_FRAMES * np.pi * 2
    src = tongues[k % 2]
    im = Image.fromarray((src * 255).astype(np.uint8), 'RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())   # just the tongue
    pad = Image.new('RGBA', (int(im.width * 1.6), im.height), (0, 0, 0, 0))            # room for the sway
    pad.paste(im, ((pad.width - im.width) // 2, 0))
    im = pad
    w, h = im.size
    sway = np.sin(ph) * 0.16
    im = im.transform(im.size, Image.AFFINE, (1, sway, -sway * h * 0.5, 0, 1, 0), resample=Image.BICUBIC)
    # the tongues are slim: widen them to the coded flame's body (about 0.4 of a cell at the root)
    im = im.resize((int(w * 1.5), int(h * (1 + 0.08 * np.sin(ph * 2 + 1)))), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255.0
    cell = fit(a, 0.86 * max(a.shape[:2]) / a.shape[0], 0, 0.0)   # 0.86 of a cell tall
    # colour ramp over the cell height: red tips, orange body, white-hot root
    t = ramp_y
    col = np.concatenate([
        np.ones_like(t),
        np.clip(0.35 + t * 0.9, 0, 1),
        np.clip((t - 0.55) * 2.0, 0, 1),
    ], axis=1)[:, None, :].repeat(C, 1)
    cell[..., :3] = cell[..., :3].mean(axis=2, keepdims=True) * col
    put(FLAME_FIRST + k, cell)

# straight alpha; colours under fully clear pixels set to white so filtering never pulls in dark fringes
clear = atlas[..., 3] < 1 / 255
atlas[clear, :3] = 1.0
img = Image.fromarray((np.clip(atlas, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
img.save(OUT, 'WEBP', quality=88, method=6, exact=True)
print(OUT, os.path.getsize(OUT), 'bytes')
