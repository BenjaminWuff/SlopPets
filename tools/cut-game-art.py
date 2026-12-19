# Cuts tools/juegos.jpeg (4x3 drawings on magenta) into assets/juegos/*.png. Run again if the picture changes.
import os
import numpy as np
from PIL import Image, ImageOps
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '..', 'assets', 'juegos')
px = np.asarray(Image.open(os.path.join(here, 'juegos.jpeg')).convert('RGB')).astype(float)
e = np.minimum(px[..., 0], px[..., 2]) - px[..., 1]  # the same unmixing as src/chroma.js
e[e <= 8] = 0
a = 1 - e / 255
a[a < .1] = 0
safe = np.maximum(a, .1)
rgb = np.stack([(px[..., 0] - e) / safe, px[..., 1] / safe, (px[..., 2] - e) / safe, a * 255], -1)
sheet = Image.fromarray(np.clip(rgb, 0, 255).round().astype('uint8'), 'RGBA')
W, H = sheet.size
cell = lambda i: sheet.crop((i % 4 * W // 4, i // 4 * H // 3, (i % 4 + 1) * W // 4, (i // 4 + 1) * H // 3))
box = lambda im: im.getchannel('A').point(lambda v: 255 * (v > 60)).getbbox()
os.makedirs(out, exist_ok=True)
def save(im, name):
    im.save(os.path.join(out, name + '.png'), optimize=True)
    print(name, im.size)
for i, name in enumerate(['coffee', 'ticket', None, None, 'meeting', 'cable', 'chair', 'ball', 'boss', None, 'heart', 'gloves']):
    if name:
        im = cell(i)
        im = im.crop(box(im))
        save(ImageOps.mirror(im) if name == 'boss' else im, name)  # he comes from the right
bugs = [cell(2), cell(3)]  # wings open and closed, side by side, with the body in the same place
boxes = [box(b) for b in bugs]
both = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
w, h = both[2] - both[0], both[3] - both[1]
strip = Image.new('RGBA', (2 * w, h))
for i, b in enumerate(bugs): strip.paste(b.crop(both), (i * w, 0))
save(strip, 'bug')
