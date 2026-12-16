#!/usr/bin/env python3
"""Make the game's retro sound effects from scratch (square waves, noise and
pitch slides, the same ingredients as jsfxr). No account or downloads needed.

Writes public/sfx/<name>.wav. Usage: python3 tools/synth_sounds.py
"""
import math, os, random, struct, wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'sfx')
SR = 22050
random.seed(7)

def tone(freq, dur, wave_='square', vol=0.5, slide=0.0, duty=0.5, attack=0.005, decay=None, vib=0.0, vib_hz=0.0):
    """freq may be a number or a function of time; slide is octaves per second."""
    n = int(SR * dur); out = []; phase = 0.0
    decay = dur if decay is None else decay
    lfsr = 1; held = 0.0
    for i in range(n):
        t = i / SR
        f = freq(t) if callable(freq) else freq * 2 ** (slide * t)
        if vib: f *= 1 + vib * math.sin(2 * math.pi * vib_hz * t)
        prev = phase; phase = (phase + f / SR) % 1.0
        if wave_ == 'square': s = 1.0 if phase < duty else -1.0
        elif wave_ == 'tri': s = 4 * abs(phase - 0.5) - 1
        elif wave_ == 'saw': s = 2 * phase - 1
        elif wave_ == 'sine': s = math.sin(2 * math.pi * phase)
        else:                      # 'noise': new random value each cycle, like an old console
            if phase < prev: held = random.uniform(-1, 1)
            s = held
        env = min(1.0, t / attack) * max(0.0, 1 - t / decay) ** 1.5
        out.append(s * env * vol)
    return out

def seq(*parts):
    out = []
    for p in parts: out += p
    return out

def mix(*parts):
    n = max(len(p) for p in parts); out = [0.0] * n
    for p in parts:
        for i, v in enumerate(p): out[i] += v
    return out

def rest(dur): return [0.0] * int(SR * dur)
def note(n): return 440 * 2 ** ((n - 69) / 12)     # MIDI note number -> Hz
def arp(notes, each, **kw): return seq(*[tone(note(n), each, **kw) for n in notes])

SOUNDS = {
    'place':   lambda: tone(220, 0.09, 'square', 0.35, slide=-6, duty=0.25),
    'explode': lambda: mix(tone(lambda t: 2600 * math.exp(-t * 6) + 180, 0.7, 'noise', 0.75, decay=0.7),
                           tone(110, 0.45, 'tri', 0.6, slide=-3, decay=0.45)),
    'pickup':  lambda: arp([76, 81, 88], 0.07, wave_='square', vol=0.35, duty=0.25, decay=0.12),
    'curse':   lambda: tone(330, 0.55, 'saw', 0.35, slide=-2.2, vib=0.06, vib_hz=18),
    'ko':      lambda: seq(tone(700, 0.28, 'square', 0.4, slide=-5, duty=0.3, vib=0.04, vib_hz=30),
                           tone(lambda t: 900 * math.exp(-t * 9) + 120, 0.3, 'noise', 0.4)),
    'kick':    lambda: mix(tone(lambda t: 3000 * math.exp(-t * 20) + 400, 0.14, 'noise', 0.45), tone(160, 0.1, 'tri', 0.5, slide=-8)),
    'punch':   lambda: tone(180, 0.22, 'square', 0.4, slide=7, duty=0.4, decay=0.22),
    'land':    lambda: tone(140, 0.08, 'tri', 0.5, slide=-10),
    'warp':    lambda: tone(lambda t: 400 + 1800 * (t / 0.3) ** 2, 0.3, 'square', 0.3, duty=0.2, vib=0.1, vib_hz=40),
    'shield':  lambda: seq(tone(1400, 0.05, 'sine', 0.5), tone(900, 0.18, 'sine', 0.45, slide=-4)),
    'count':   lambda: tone(note(69), 0.12, 'square', 0.35, duty=0.5, decay=0.14),
    'go':      lambda: tone(note(81), 0.4, 'square', 0.4, duty=0.5, decay=0.45),
    'hurry':   lambda: seq(*[seq(tone(note(84), 0.11, 'square', 0.35, duty=0.3, decay=0.2), rest(0.05)) for _ in range(4)]),
    'win':     lambda: mix(seq(arp([72, 76, 79], 0.11, wave_='square', vol=0.33, duty=0.25, decay=0.2), tone(note(84), 0.2, 'square', 0.33, duty=0.25, decay=0.3),
                               tone(note(79), 0.1, 'square', 0.33, duty=0.25, decay=0.2), tone(note(84), 0.7, 'square', 0.36, duty=0.25, vib=0.01, vib_hz=6)),
                           seq(arp([48, 52, 55], 0.11, wave_='tri', vol=0.4), tone(note(60), 0.2, 'tri', 0.4), tone(note(55), 0.1, 'tri', 0.4), tone(note(60), 0.7, 'tri', 0.4))),
    'draw':    lambda: seq(arp([67, 64, 60], 0.16, wave_='square', vol=0.33, duty=0.4, decay=0.25), tone(note(55), 0.5, 'square', 0.33, duty=0.4, slide=-0.6)),
    'join':    lambda: arp([72, 79], 0.06, wave_='tri', vol=0.45, decay=0.1),
    'select':  lambda: tone(note(84), 0.05, 'square', 0.25, duty=0.25),
}

os.makedirs(OUT, exist_ok=True)
for name, make in SOUNDS.items():
    data = make()
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, v)) * 30000)) for v in data))
    print(f'{name}: {len(data) / SR:.2f}s')
