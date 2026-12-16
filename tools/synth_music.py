#!/usr/bin/env python3
"""Compose and render the game's music: an original jungle / drum-and-bass loop.

Everything is synthesised here (drums from noise and sine sweeps, a detuned
"reese" bass, pad stabs and a chip arpeggio), so there are no samples to license.
Writes public/sfx/music.wav, which loops seamlessly. Usage: python3 tools/synth_music.py
"""
import os, wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR, BPM, BARS = 32000, 170, 16
STEP = 60 / BPM / 4                       # one sixteenth note
N = int(round(BARS * 16 * STEP * SR))
rng = np.random.default_rng(11)
mix = np.zeros(N + SR * 2)                # tail room; folded back onto the start so the loop is seamless

def note(n): return 440 * 2 ** ((n - 69) / 12)
def _filt(x, hz, order, high):             # Butterworth-shaped filter done in the frequency domain (numpy only)
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); f[0] = 1e-9
    r = (hz / f) if high else (f / hz)
    return np.fft.irfft(X / np.sqrt(1 + r ** (2 * order)), len(x))
def lp(x, hz, order=2): return _filt(x, hz, order, False)
def hp(x, hz, order=2): return _filt(x, hz, order, True)
def add(sig, step, vol=1.0, swing=0.0):
    i = int(round((step + swing) * STEP * SR)); mix[i:i + len(sig)] += sig[:len(mix) - i] * vol
def env(n, decay): return np.exp(-np.arange(n) / (decay * SR))

def kick():
    n = int(0.22 * SR); t = np.arange(n) / SR
    f = 48 + 130 * np.exp(-t * 38)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.07) + hp(rng.uniform(-1, 1, n), 3000) * env(n, 0.004) * 0.4
def snare(pitch=1.0, length=0.2):
    n = int(length * SR); t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 205 * pitch * t) * env(n, 0.035) + np.sin(2 * np.pi * 330 * pitch * t) * env(n, 0.02) * 0.5
    return body * 0.7 + hp(lp(rng.uniform(-1, 1, n), 9000), 1400) * env(n, 0.06) * 0.9
def hat(length=0.05, decay=0.012):
    n = int(length * SR); return hp(rng.uniform(-1, 1, n), 7500, 3) * env(n, decay)
def ride():
    n = int(0.25 * SR); t = np.arange(n) / SR
    tone = sum(np.sign(np.sin(2 * np.pi * f * t)) for f in (3120, 4170, 5410, 6230)) / 4
    return hp(tone + rng.uniform(-1, 1, n) * 0.5, 6000, 3) * env(n, 0.07)

K, S, HT, HO, RD = kick(), snare(), hat(), hat(0.14, 0.05), ride()
GHOST = snare(1.15, 0.09)

# Drum bars as 16 steps: K kick, S snare, g ghost snare, r snare roll. Chopped-break feel, bars vary.
BREAKS = [
    'K...S..g.gK.S...',
    'K...S..g.KK.S.g.',
    'K.K.S..g.gK.S..g',
    'K...S.gK..K.S.rr',
]
ORDER = [0, 1, 0, 3, 2, 1, 0, 3, 0, 1, 2, 3, 2, 1, 0, 3]
for bar in range(BARS):
    intro = bar < 2                        # first two bars are lighter so the loop breathes
    pat = BREAKS[ORDER[bar]]
    for s, ch in enumerate(pat):
        pos = bar * 16 + s
        if ch == 'K': add(K, pos, 0.95)
        elif ch == 'S': add(S, pos, 0.0 if intro and s != 12 else 0.8)
        elif ch == 'g' and not intro: add(GHOST, pos, 0.28)
        elif ch == 'r': add(snare(1.0 + 0.12 * (s % 2), 0.08), pos, 0.5); add(snare(1.2, 0.06), pos + 0.5, 0.35)
        if s % 2 == 0: add(HT, pos, 0.22 if s % 4 else 0.3)
        elif not intro: add(HT, pos, 0.1, swing=0.12)
        if s == 6 and bar % 2: add(HO, pos, 0.2)
        if s % 4 == 2 and bar >= 8: add(RD, pos, 0.1)

# Harmony: F minor, two bars per chord. (bass root, pad notes)
CHORDS = [(29, [56, 60, 63, 67]), (25, [56, 60, 61, 65]), (27, [55, 58, 62, 65]), (24, [55, 58, 60, 63])]

def reese(midi, steps, glide_from=None):
    n = int(steps * STEP * SR); t = np.arange(n) / SR
    f = np.full(n, note(midi))
    if glide_from is not None:
        g = int(0.06 * SR); f[:g] = np.linspace(note(glide_from), note(midi), g)
    ph = np.cumsum(f) / SR
    saws = sum(2 * ((ph * d) % 1) - 1 for d in (0.993, 1.0, 1.008)) / 3
    wob = 320 + 260 * (0.5 + 0.5 * np.sin(2 * np.pi * t / (STEP * 8)))
    out = np.zeros(n); y = 0.0                       # one-pole filter with a moving cutoff: the bass "wobble"
    a = 1 - np.exp(-2 * np.pi * wob / SR)
    for i in range(n): y += a[i] * (saws[i] - y); out[i] = y
    sub = np.sin(2 * np.pi * ph)
    e = np.minimum(1, np.arange(n) / (0.008 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.02 * SR))
    return (sub * 0.55 + out * 1.1) * e

# Bass rhythm per bar: (start step, length in steps, semitone offset from the chord root)
BASS = [[(0, 5, 0), (6, 2, 0), (10, 4, 12), (14, 2, 7)], [(0, 3, 0), (3, 3, 0), (8, 2, 3), (10, 6, 0)]]
last = None
for bar in range(2, BARS):
    root = CHORDS[(bar // 2) % 4][0]
    for st, ln, off in BASS[bar % 2]:
        add(reese(root + off, ln, last), bar * 16 + st, 0.42); last = root + off

def pad(notes, steps):
    n = int(steps * STEP * SR); t = np.arange(n) / SR
    x = sum((2 * ((note(m) * d * t) % 1) - 1) for m in notes for d in (0.996, 1.004)) / (len(notes) * 2)
    e = np.minimum(1, t / 0.25) * np.minimum(1, (n - np.arange(n)) / (0.4 * SR))
    return lp(x, 1500) * e
for bar in range(0, BARS, 2): add(pad(CHORDS[(bar // 2) % 4][1], 32), bar * 16, 0.26)

def stab(notes):                           # short offbeat chord hit with a delay tail
    n = int(0.16 * SR); t = np.arange(n) / SR
    x = sum(np.sign(np.sin(2 * np.pi * note(m + 12) * t)) for m in notes) / len(notes)
    return lp(x, 2600) * env(n, 0.05)
for bar in range(4, BARS):
    notes = CHORDS[(bar // 2) % 4][1]
    for s in ((3, 11) if bar % 2 == 0 else (6,)):
        for echo, v in enumerate((0.22, 0.1, 0.05)): add(stab(notes), bar * 16 + s + echo * 3, v)

def blip(midi):                            # chip arpeggio: the video-game layer
    n = int(0.11 * SR); t = np.arange(n) / SR
    return np.where((note(midi) * t) % 1 < 0.25, 1.0, -1.0) * env(n, 0.04)
for bar in range(8, BARS):
    notes = CHORDS[(bar // 2) % 4][1]
    arp = [notes[0], notes[2], notes[1], notes[3], notes[2], notes[3] + 12 - 12, notes[1] + 12, notes[3]]
    for k in range(8):
        if bar % 4 == 3 and k > 5: continue
        add(blip(arp[k] + 12), bar * 16 + k * 2, 0.12); add(blip(arp[k] + 12), bar * 16 + k * 2 + 3, 0.045)

# Fold the tail back onto the start, tame the peaks, and write the file.
mix[:len(mix) - N] += mix[N:]
out = np.tanh(mix[:N] * 1.15)
out = out / np.max(np.abs(out)) * 0.9
os.makedirs(os.path.join(ROOT, 'public', 'sfx'), exist_ok=True)
with wave.open(os.path.join(ROOT, 'public', 'sfx', 'music.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((out * 32767).astype('<i2').tobytes())
print(f'music.wav: {N / SR:.2f}s, {BARS} bars at {BPM} BPM')
