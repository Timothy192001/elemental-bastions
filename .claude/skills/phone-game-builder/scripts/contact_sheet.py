#!/usr/bin/env python3
"""Labelled contact sheet: one row per subject.

Usage: python3 contact_sheet.py out.jpg "Row title" a.png b.png ... -- "Row 2" c.png d.png ...
Each row is a title followed by its pictures; rows are separated by "--".
Options via env: W (cell width, 480), H (cell height, 300), COLS (default: most pictures in a row).
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont

def main():
    if len(sys.argv) < 4:
        print(__doc__); sys.exit(1)
    out, rest = sys.argv[1], sys.argv[2:]
    rows, cur = [], []
    for a in rest:
        if a == '--':
            if cur: rows.append(cur)
            cur = []
        else:
            cur.append(a)
    if cur: rows.append(cur)
    w, h, top = int(os.environ.get('W', 480)), int(os.environ.get('H', 300)), 30
    cols = int(os.environ.get('COLS', max(len(r) - 1 for r in rows)))
    sheet = Image.new('RGB', (w * cols, (h + top) * len(rows)), (20, 18, 16))
    d = ImageDraw.Draw(sheet)
    font = None
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/System/Library/Fonts/Helvetica.ttc'):
        if os.path.exists(f):
            font = ImageFont.truetype(f, 20); break
    for r, row in enumerate(rows):
        y = r * (h + top)
        d.text((10, y + 4), row[0], fill=(240, 220, 170), font=font)
        for c, path in enumerate(row[1:cols + 1]):
            sheet.paste(Image.open(path).convert('RGB').resize((w, h)), (c * w, y + top))
    sheet.save(out, quality=82)
    print(out, sheet.size)

if __name__ == '__main__':
    main()
