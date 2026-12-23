"""Lays jump.cjs's pictures out as one sheet: a row a move, a column a moment.
   python3 tools/shots/jump-sheet.py <folder> <out.jpg> earth-boost fire-boost ...   (WIDTH=420 a picture, CROP=l,t,r,b in shares)"""
import glob, os, sys
from PIL import Image, ImageDraw
folder, out, rows = sys.argv[1], sys.argv[2], sys.argv[3:]
w = int(os.environ.get('WIDTH', 420))
crop = [float(v) for v in os.environ.get('CROP', '0,0,1,1').split(',')]
lines = []
for r in rows:
    files = sorted(glob.glob(os.path.join(folder, r + '-*.jpg')))
    ims = []
    for f in files:
        im = Image.open(f)
        im = im.crop((int(im.width * crop[0]), int(im.height * crop[1]), int(im.width * crop[2]), int(im.height * crop[3])))
        im = im.resize((w, int(im.height * w / im.width)))
        ImageDraw.Draw(im).text((8, 6), f'{r} {os.path.basename(f)[len(r) + 1:-4]} s', fill='white', stroke_width=2, stroke_fill='black')
        ims.append(im)
    lines.append(ims)
h = lines[0][0].height
sheet = Image.new('RGB', (max(len(l) for l in lines) * w, len(lines) * h))
for y, l in enumerate(lines):
    for x, im in enumerate(l):
        sheet.paste(im, (x * w, y * h))
sheet.save(out, quality=86)
print(out, sheet.size)
