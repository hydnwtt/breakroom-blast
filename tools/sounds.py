#!/usr/bin/env python3
"""Generate the game's sound effects and music with the PixelLab API.

Writes public/sfx/<name>.wav (and music.mp3). Skips anything already there, so
delete a file and re-run to get a new take of that one sound.
Usage: python3 tools/sounds.py [sfx|music]
"""
import json, os, sys, time, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pixellab import call, ROOT

OUT = os.path.join(ROOT, 'public', 'sfx')
STYLE = ', retro 16-bit video game sound effect, clean, no voice'
SOUNDS = {
    'place':   ('a small soft thud of something set down on the floor', 0.6),
    'explode': ('a short punchy arcade explosion blast', 1.4),
    'pickup':  ('a bright cheerful power-up chime, rising notes', 0.8),
    'curse':   ('an ominous descending wobble, something bad just happened', 1.0),
    'ko':      ('a comic defeated squeak sliding downward, character knocked out', 1.0),
    'kick':    ('a quick kick whoosh and sliding object', 0.6),
    'punch':   ('a cartoon springy boing punch', 0.6),
    'warp':    ('a quick sci-fi teleport zap', 0.7),
    'shield':  ('a glassy bubble pop', 0.6),
    'count':   ('a single short countdown beep', 0.5),
    'go':      ('a bright start bell ding', 0.8),
    'win':     ('a short triumphant victory fanfare', 3.0),
    'draw':    ('a short deflated losing jingle', 2.0),
    'hurry':   ('an urgent warning alarm, three quick pulses', 1.5),
}

def download(url, path):
    req = urllib.request.Request(url, headers={'User-Agent': 'team-game-tools'})
    with urllib.request.urlopen(req, timeout=120) as r: open(path, 'wb').write(r.read())

def poll(path):
    while True:
        j = call('GET', path)
        if j['status'] == 'completed' and j.get('audio_url'): return j
        if j['status'] == 'failed': sys.exit(f'{path} failed: {j.get("error")}')
        time.sleep(4)

def sfx():
    os.makedirs(OUT, exist_ok=True)
    pending = {}
    for name, (prompt, secs) in SOUNDS.items():
        path = os.path.join(OUT, name + '.wav')
        if os.path.exists(path): continue
        r = call('POST', '/sound-effects', {'prompt': prompt + STYLE, 'seconds': secs, 'name': 'bb-' + name})
        sid = (r.get('sound_effect') or {}).get('id')
        pending[name] = (sid, path, r.get('quoted_generations'))
    for name, (sid, path, cost) in pending.items():
        j = poll(f'/sound-effects/{sid}')
        download(j['audio_url'], path)
        print(name, 'ok', j.get('duration_ms'), 'ms, cost', cost)

def music():
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'music.mp3')
    if os.path.exists(path): return
    r = call('POST', '/music', {
        'style': 'Upbeat 16-bit chiptune battle theme for a playful office party game. A bouncy square-wave lead carries a catchy '
                 'melody, a plucky bass keeps a driving groove, crisp chip drums push the tempo, light arpeggios sparkle on top. '
                 'Energetic, mischievous and fun, ends on the home chord without fading.',
        'instrumental': True, 'length_s': 60, 'bpm': 150, 'exclude': 'fade out, vocals', 'name': 'bb-battle'})
    print('music quoted', r.get('quoted_generations'))
    song = r['songs'][0]
    sid = song['id'] if isinstance(song, dict) else song
    j = poll(f'/music/{sid}')
    download(j['audio_url'], path)
    print('music ok', j.get('duration_ms'), 'ms')

if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'sfx'
    {'sfx': sfx, 'music': music}[what]()
