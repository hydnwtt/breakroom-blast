#!/usr/bin/env python3
"""Pack each generated character into files the game loads.

Reads art/<slug>/portrait.png and art/<slug>/character.zip, writes:
  public/chars/<slug>/thumb.png   64x64 pixel portrait for menus and the scoreboard
  public/chars/<slug>/sheet.png   448x256 sprite sheet: rows = facing down, left, right, up;
                                  column 0 = standing, columns 1-6 = walk cycle
  public/chars/<slug>/ghost.png   256x256: the same character as a ghost with a wispy tail instead of legs,
                                  for knocked-out players; rows = facing down, left, right, up; 4 float frames
"""
import io, os, sys, zipfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART, OUT = os.path.join(ROOT, 'art'), os.path.join(ROOT, 'public', 'chars')
ROWS = ['south', 'west', 'east', 'north']
CELL, WALK = 64, 6

TARGET_H = 58      # how tall a standing character should be, so nobody looks small next to the others

def cell(img, k=1.0):
    """Scale a frame by k, then centre-crop (or pad) it to one sheet cell; frames come in a few canvas sizes."""
    img = img.convert('RGBA')
    if k != 1.0: img = img.resize((round(img.width * k), round(img.height * k)), Image.NEAREST)
    out = Image.new('RGBA', (CELL, CELL), (0, 0, 0, 0))
    out.alpha_composite(img, ((CELL - img.width) // 2, (CELL - img.height) // 2)) if img.width <= CELL else \
        out.alpha_composite(img.crop(((img.width - CELL) // 2, (img.height - CELL) // 2, (img.width + CELL) // 2, (img.height + CELL) // 2)))
    return out

import math
GHOST_TINT, GHOST_EDGE = (205, 232, 255), (52, 74, 120)

def ghost_frame(stand, direction, phase):
    """Turn a standing frame into a ghost: keep head and torso, swap the legs for a tapering wavy tail, wash it pale blue."""
    src = stand.load()
    x0, y0, x1, y1 = stand.getbbox()
    cut = y0 + round((y1 - y0) * 0.70)                      # roughly the waist on these big-headed sprites
    out = Image.new('RGBA', (CELL, CELL), (0, 0, 0, 0)); px = out.load()
    for y in range(y0, cut):
        for x in range(CELL):
            if src[x, y][3] > 40: px[x, y] = src[x, y]
    row = [x for x in range(CELL) if src[x, cut - 1][3] > 40] or [x0, x1 - 1]
    left, right = min(row), max(row)
    cx, half = (left + right) / 2, (right - left + 1) / 2
    inner = [src[x, cut - 1][:3] for x in row[1:-1]] or [(120, 130, 150)]
    cloth = tuple(sum(c[i] for c in inner) // len(inner) for i in range(3))
    cloth = tuple((c + t) // 2 for c, t in zip(cloth, GHOST_TINT))      # the tail fades toward ghost-white
    drift = {'west': 1, 'east': -1}.get(direction, 0)       # when facing sideways the tail trails behind
    length = CELL - 2 - cut
    for y in range(cut, cut + length):
        t = (y - cut) / (length - 1)
        w = max(0.6, half * (1 - t) ** 0.75)
        mid = cx + math.sin(t * 4.2 + phase) * 3.2 * t + drift * 7 * t * t
        a, b = round(mid - w), round(mid + w)
        for x in range(max(0, a), min(CELL, b + 1)):
            edge = x in (a, b) or t > 0.93
            shade = 1 - 0.25 * t
            px[x, y] = (*GHOST_EDGE, 255) if edge else (*(int(c * shade) for c in cloth), 255)
    # pale wash over everything, keeping the dark outline readable
    for y in range(CELL):
        for x in range(CELL):
            r, g, b, al = px[x, y]
            if not al: continue
            k = 0.22 if r + g + b < 120 else 0.45
            px[x, y] = (int(r + (GHOST_TINT[0] - r) * k), int(g + (GHOST_TINT[1] - g) * k), int(b + (GHOST_TINT[2] - b) * k), 255)
    return out

made = 0
for slug in sorted(os.listdir(ART)):
    d = os.path.join(ART, slug)
    zp, portrait = os.path.join(d, 'character.zip'), os.path.join(d, 'portrait.png')
    if not (os.path.exists(zp) and os.path.exists(portrait)): continue
    z = zipfile.ZipFile(zp)
    names = z.namelist()
    def find(suffix):
        hits = [n for n in names if n.endswith(suffix)]
        return Image.open(io.BytesIO(z.read(hits[0]))) if hits else None
    sheet = Image.new('RGBA', (CELL * (WALK + 1), CELL * len(ROWS)), (0, 0, 0, 0))
    ghost = Image.new('RGBA', (CELL * 4, CELL * len(ROWS)), (0, 0, 0, 0))
    ok = True
    # Characters that came out noticeably short (props like a bat make the generator shrink the body) are scaled up.
    front = find('rotations/south.png')
    box = front.convert('RGBA').getbbox() if front is not None else None
    k = TARGET_H / (box[3] - box[1]) if box and (box[3] - box[1]) < TARGET_H * 0.9 else 1.0
    if k != 1.0: print(slug, f'scaled x{k:.2f}')
    for r, direction in enumerate(ROWS):
        stand = find(f'rotations/{direction}.png')
        if stand is None: ok = False; break
        sheet.alpha_composite(cell(stand, k), (0, r * CELL))
        for f in range(4): ghost.alpha_composite(ghost_frame(cell(stand, k), direction, f * math.pi / 2), (f * CELL, r * CELL))
        for f in range(WALK):
            frame = find(f'/{direction}/frame_{f:03d}.png')
            sheet.alpha_composite(cell(frame if frame is not None else stand, k), ((f + 1) * CELL, r * CELL))
    if not ok: print(slug, 'skipped: rotations missing'); continue
    os.makedirs(os.path.join(OUT, slug), exist_ok=True)
    sheet.save(os.path.join(OUT, slug, 'sheet.png'))
    ghost.save(os.path.join(OUT, slug, 'ghost.png'))
    Image.open(portrait).convert('RGB').save(os.path.join(OUT, slug, 'thumb.png'))
    made += 1; print(slug, 'ok')
print(made, 'characters packed')
