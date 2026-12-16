#!/usr/bin/env python3
"""Turn team photos into pixel-art characters with the PixelLab API.

For each photo in public/team this makes, under art/<slug>/:
  portrait.png   pixel-art bust (thumbnail)
  body.png       full-body sprite, facing the camera
  then a 4-direction character with a walk animation (see the 'rotate' and 'walk' steps)

Usage: python3 tools/pixellab.py <step> [name ...]
  steps: portrait | body | rotate | walk | fetch | balance
Each step skips anything already made, so it is safe to re-run.
"""
import base64, io, json, os, re, sys, time, urllib.request, urllib.error
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEAM = os.path.join(ROOT, 'public', 'team')
ART = os.path.join(ROOT, 'art')
API = 'https://api.pixellab.ai/v2'

def key():
    for line in open(os.path.join(ROOT, '.env')):
        if line.startswith('PIXELLAB_API_KEY='):
            return line.split('=', 1)[1].strip()
    sys.exit('PIXELLAB_API_KEY missing from .env')

def call(method, path, body=None, raw=False):
    req = urllib.request.Request(API + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + key(), 'Content-Type': 'application/json', 'User-Agent': 'team-game-tools'})
    for attempt in range(90):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = r.read()
                return data if raw else json.loads(data)
        except urllib.error.HTTPError as e:
            # Tier 1 allows 8 jobs at once: wait for a slot instead of giving up.
            if e.code == 429 and attempt < 89: time.sleep(20); continue
            sys.exit(f'{method} {path} failed: {e.code} {e.read().decode()[:600]}')

def b64(img):
    buf = io.BytesIO(); img.save(buf, 'PNG')
    return {'type': 'base64', 'base64': base64.b64encode(buf.getvalue()).decode(), 'format': 'png'}

def unb64(obj):
    data = obj['base64'].split(',')[-1]
    return Image.open(io.BytesIO(base64.b64decode(data)))

def wait(job_id, label):
    while True:
        j = call('GET', f'/background-jobs/{job_id}')
        if j['status'] == 'completed': return j
        if j['status'] == 'failed': sys.exit(f'{label}: job failed: {json.dumps(j)[:500]}')
        time.sleep(6)

def people(names):
    out = []
    for f in sorted(os.listdir(TEAM)):
        if not re.search(r'\.(jpe?g|png|webp)$', f, re.I): continue
        slug = re.sub(r'[^a-z0-9]+', '-', os.path.splitext(f)[0].lower()).strip('-')
        if names and slug not in names and slug.split('-')[0] not in names: continue
        d = os.path.join(ART, slug); os.makedirs(d, exist_ok=True)
        out.append((slug, os.path.join(TEAM, f), d))
    return out

def load_meta(d):
    p = os.path.join(d, 'meta.json')
    return json.load(open(p)) if os.path.exists(p) else {}
def save_meta(d, m): json.dump(m, open(os.path.join(d, 'meta.json'), 'w'), indent=1)

def portrait(slug, photo, d):
    out = os.path.join(d, 'portrait.png')
    if os.path.exists(out): return
    src = Image.open(photo).convert('RGB').resize((256, 256), Image.LANCZOS)
    r = call('POST', '/image-to-pixelart', {'image': b64(src), 'image_size': {'width': 256, 'height': 256},
                                            'output_size': {'width': 64, 'height': 64}})
    unb64(r['image']).save(out); print(slug, 'portrait ok', r.get('usage'))

def body(slug, photo, d):
    out = os.path.join(d, 'body.png')
    if os.path.exists(out): return
    src = Image.open(os.path.join(d, 'portrait.png')).convert('RGBA')
    r = call('POST', '/portrait-character-pro', {'direction': 'portrait_to_character', 'image': b64(src),
                                                 'view': 'low top-down', 'result_size': 64})
    j = wait(r['background_job_id'], slug + ' body')
    imgs = (j.get('last_response') or {}).get('images') or []
    if not imgs: sys.exit(f'{slug} body: no image in {json.dumps(j)[:400]}')
    unb64(imgs[0]).save(out); print(slug, 'body ok', r.get('usage'))

def rotate(slug, photo, d):
    m = load_meta(d)
    if m.get('character_id'): return
    ref = Image.open(os.path.join(d, 'body.png')).convert('RGBA')
    r = call('POST', '/create-character-v3', {'description': 'office worker, chibi pixel art', 'name': 'team-' + slug,
                                              'reference_image': b64(ref), 'n_directions': 4, 'view': 'low top-down'})
    m['character_id'] = r['character_id']; m['rotate_job'] = r.get('background_job_id'); save_meta(d, m)
    print(slug, 'rotate started', r.get('usage'))

def walk(slug, photo, d):
    m = load_meta(d)
    if m.get('walk_group') or not m.get('character_id'): return
    if m.get('rotate_job'): wait(m['rotate_job'], slug + ' rotate')
    r = call('POST', '/characters/animations', {'character_id': m['character_id'], 'template_animation_id': 'walking',
                                                'animation_name': 'walk'})
    m['walk_group'] = r.get('animation_group_id'); m['walk_jobs'] = r.get('background_job_ids'); save_meta(d, m)
    print(slug, 'walk started', r.get('directions'))

def fetch(slug, photo, d):
    m = load_meta(d)
    if not m.get('character_id'): return
    for j in (m.get('walk_jobs') or []): wait(j, slug + ' walk')
    data = call('GET', f"/characters/{m['character_id']}/zip", raw=True)
    open(os.path.join(d, 'character.zip'), 'wb').write(data); print(slug, 'zip', len(data))

STEPS = {'portrait': portrait, 'body': body, 'rotate': rotate, 'walk': walk, 'fetch': fetch}
if __name__ == '__main__':
    step = sys.argv[1] if len(sys.argv) > 1 else ''
    if step == 'balance': print(json.dumps(call('GET', '/balance'))); sys.exit()
    if step not in STEPS: sys.exit(__doc__)
    for p in people(set(sys.argv[2:])): STEPS[step](*p)
