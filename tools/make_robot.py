#!/usr/bin/env python3
"""Build the CPU players' character: a robot version of the photo in art/robot/source.png.
Steps are skipped when their output exists. Usage: python3 tools/make_robot.py"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pixellab as pl
from PIL import Image

d = os.path.join(pl.ART, 'robot'); src = os.path.join(d, 'source.png')
pl.portrait('robot', src, d)
human = os.path.join(d, 'human.png')
if not os.path.exists(human):
    pl.body('robot', src, d); os.rename(os.path.join(d, 'body.png'), human)
if not os.path.exists(os.path.join(d, 'body.png')):
    r = pl.call('POST', '/edit-image-pixen', {'image': pl.b64(Image.open(human).convert('RGBA')), 'description':
        'make him an android version of the same man: his skin becomes smooth silver metal with thin panel seams on the cheeks and forehead, '
        'his eyes glow cyan, a small antenna sits behind one ear, and his hands are metal. Keep his exact face, features, smile, short brown hair and hairline, '
        'and keep his black jacket, shirt and trousers. Same pose and height.'})
    j = pl.wait(r['background_job_id'], 'robot edit')
    lr = j.get('last_response') or {}
    img = lr.get('image') or (lr.get('images') or [None])[0]
    if not img: sys.exit(json.dumps(j)[:500])
    pl.unb64(img).convert('RGBA').save(os.path.join(d, 'body.png')); print('robot body ok')
if len(sys.argv) > 1 and sys.argv[1] == 'all':
    for step in (pl.rotate, pl.walk, pl.fetch): step('robot', src, d)
