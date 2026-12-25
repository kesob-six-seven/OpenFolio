"""Original soundtrack and sound design, synthesised from scratch (no samples, so nothing to license).

120 BPM, F minor. Every effect sits on the same times as scenes.js.   Usage: python3 score.py <out.wav>
"""
import re, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

SR, LEN = 48000, 28.0
N = int(SR * LEN)
rng = np.random.default_rng(74)
music, drums, fx, wet = (np.zeros((N + SR * 4, 2)) for _ in range(4))
T = lambda d: np.arange(int(d * SR)) / SR
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
noise = lambda d: rng.normal(0, 1, int(d * SR))


def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)


def put(bus, t, x, g=1.0, pan=0.0, send=0.0):
    i = int(round(t * SR))
    if i < 0: x, i = x[-i:], 0
    st = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * g * 1.414 if x.ndim == 1 else x * g
    n = min(len(st), len(bus) - i)
    bus[i:i + n] += st[:n]
    if send: wet[i:i + n] += st[:n] * send


# ---------- instruments
def kick(p=1.0):
    t = T(0.42); f = 47 + 130 * np.exp(-t * 34)
    return np.tanh(1.9 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8.5) * p) + 0.25 * filt(noise(0.42), 'high', 3000) * np.exp(-t * 260)
def clap():
    t = T(0.3); e = sum(np.exp(-np.maximum(t - d, 0) * 160) * (t >= d) for d in (0, .011, .021)) * .5 + np.exp(-t * 19) * .75
    return filt(noise(0.3), 'band', [900, 5200]) * e
def hat(d=0.045):
    t = T(d * 5); return filt(noise(d * 5), 'high', 8200) * np.exp(-t / d)
def pluck(m, d=0.5, bright=9.0, det=0.004):
    """band-limited saw whose upper harmonics fade first, like a closing filter"""
    t, f = T(d), hz(m); out = np.zeros_like(t)
    for dt in (-det, 0, det):
        for k in range(1, int(min(30, 15000 / f)) + 1):
            out += np.sin(2 * np.pi * f * (1 + dt) * k * t + k * dt * 900) / k * np.exp(-t * (3.2 + k * bright * .55))
    return out / 3 * np.minimum(1, t * 900) * np.minimum(1, (d - t) * 60)
def bass(m, d):
    t, f = T(d), hz(m)
    x = np.sin(2 * np.pi * f * t) + .55 * np.sin(4 * np.pi * f * t) * np.exp(-t * 5) + .3 * np.sin(6 * np.pi * f * t) * np.exp(-t * 9)
    return np.tanh(1.7 * x) * np.minimum(1, t * 400) * np.minimum(1, (d - t) * 90)
def pad(ms, d, cut=1200, att=0.4):
    t = T(d); L, R = np.zeros_like(t), np.zeros_like(t)
    for m in ms:
        for j, dt in enumerate((-.006, -.002, .003, .007)):
            f = hz(m) * (1 + dt); p = rng.random() * 6.28
            x = sum(np.sin(2 * np.pi * f * k * t + p * k) / k for k in range(1, int(min(14, 6000 / f)) + 1))
            if j % 2: L += x
            else: R += x
    e = np.minimum(1, t / att) * np.minimum(1, (d - t) / .12)
    return np.stack([filt(L, 'low', cut) * e, filt(R, 'low', cut) * e], 1) / len(ms) / 2
def whoosh(d, peak=.6, lo=300, hi=6000):
    t = T(d) / d; e = np.where(t < peak, (t / peak) ** 2.5, (np.maximum(0, 1 - t) / (1 - peak)) ** 1.7); n = noise(d)
    return (filt(n, 'band', [lo, lo * 4]) * (1 - e) + filt(n, 'band', [hi / 5, hi]) * e) * e
def boom(d=1.6, f0=95, f1=34):
    t = T(d); f = f1 + (f0 - f1) * np.exp(-t * 9)
    return np.tanh(2.2 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.9)) + .5 * filt(noise(d), 'low', 1500) * np.exp(-t * 15) + .25 * filt(noise(d), 'high', 3000) * np.exp(-t * 30)
def riser(d, a=200, b=2400):
    t = T(d) / d; f = a * (b / a) ** t
    return (.35 * np.sin(2 * np.pi * np.cumsum(f) / SR) + .3 * np.sin(2 * np.pi * np.cumsum(f * 1.5) / SR) + .5 * filt(noise(d), 'high', 2500)) * t ** 2.2
def click(f=2400, d=.03): t = T(d); return (np.sin(2 * np.pi * f * t) * .6 + filt(noise(d), 'high', 2500) * .7) * np.exp(-t * 190)
def key(): return click(1500 + rng.random() * 900, .03) + .5 * click(420, .03)
def blip(m, d=.09): t = T(d); return np.sin(2 * np.pi * hz(m) * t) * np.exp(-t * 38)
def bell(m, d=1.1): t = T(d); return sum(a * np.sin(2 * np.pi * hz(m) * r * t) * np.exp(-t * q) for a, r, q in ((1, 1, 4), (.5, 2, 6), (.25, 3.01, 9), (.12, 5.4, 14)))
def scratch(d, rate=9):
    t = T(d); return filt(noise(d), 'band', [2200, 7000]) * (.35 + .65 * np.abs(np.sin(np.pi * rate * t + np.sin(t * 13)))) * np.minimum(1, t * 60) * np.minimum(1, (d - t) * 40)


# ---------- 0 - 3: tension
put(music, 0, pad([41, 48, 53, 56], 3.0, 1100, .02), .8, send=.3)
for i in range(6):
    put(drums, i * .5, filt(kick(), 'low', 220), .62); put(drums, i * .5 + .14, filt(kick(), 'low', 160), .3)
for i in range(12): put(fx, i * .25, click(3100 if i % 2 else 2300), .1 + i * .008, .3 * (-1) ** i, .3)
for t in (.42, .67, .92): put(fx, t, scratch(.24, 6), .24, .2, .1)
put(fx, 1.2, whoosh(.75, .45), .55, send=.3)
put(fx, 1.72, filt(boom(.5, 120, 60), 'low', 700), .4)
for i in range(26):                                             # data leaving, faster and higher
    t = 1.75 + 1.1 * (i / 26) ** .8; put(fx, t, blip(77 + i * .75, .05), .12, .5 * np.sin(i * 2.1), .25)
put(fx, 1.9, riser(1.08, 160, 1900), .34, send=.2)
# ---------- 3: STOP, then the tape runs back
hook = (music + drums + fx)[:3 * SR].copy()
put(fx, 3.0, boom(1.9, 130, 36), 1.0, send=.5)
put(fx, 3.0, clap(), .8, send=.8)
rev = hook[::-1]; m = int(.74 * SR); idx = (np.linspace(0, 1, m) ** 1.25) * (len(rev) - 2)
tape = np.stack([np.interp(idx, np.arange(len(rev)), rev[:, c]) for c in (0, 1)], 1)
wow = T(.74); squeal = np.sin(2 * np.pi * np.cumsum(500 + 2600 * (wow[:m] / .74) ** 1.5 + 160 * np.sin(wow[:m] * 70)) / SR) * np.sin(np.pi * wow[:m] / .74) ** .6
put(fx, 3.75, tape, 1.0); put(fx, 3.75, squeal, .13); put(fx, 3.75, filt(noise(.74), 'band', [1200, 5000]), .07); put(fx, 3.74, click(900, .05), .6); put(fx, 4.48, click(700, .05), .7)
# ---------- 4.5 - 6: the question
put(music, 4.5, pad([53, 56, 60, 63], 1.46, 2200, .25), .8, send=.6)
for t, n in ((4.5, 65), (4.62, 68), (4.74, 72), (5.0, 75), (5.25, 77), (5.37, 80), (5.5, 84)): put(music, t, pluck(n, .5, 5), .34, .2, .7)
for i, t in enumerate(np.concatenate([np.arange(5, 5.5, .125), np.arange(5.5, 5.92, .0625)])): put(drums, t, clap()[:4000], .1 + i * .028, 0, .2)
put(fx, 4.5, riser(1.45, 220, 3200), .42, send=.25); put(fx, 5.6, whoosh(.4, .92, 300, 8000), .8)

# ---------- the groove
CH = {'Fm': (29, [53, 60, 63, 68]), 'Db': (25, [53, 56, 61, 68]), 'Ab': (32, [51, 56, 60, 67]), 'Eb': (27, [51, 55, 58, 65])}
kicks = []
def bar(t0, chord, level=1.0, hats=True, lead=None, end=2.0):
    root, notes = CH[chord]
    for b in (0, .75, 1.0, 1.625):
        if b < end: put(drums, t0 + b, kick(), .62 * level); kicks.append(t0 + b)
    for b in (.5, 1.5):
        if b < end: put(drums, t0 + b, clap(), .85 * level, 0, .3)
    if hats:
        for i in range(16):
            if i * .125 < end: put(drums, t0 + i * .125, hat(.05 if i % 4 == 2 else .022), (.36 if i % 4 == 2 else .19 + .05 * (i % 2)) * level, .35 * (-1) ** i)
    for b, d in ((0, .34), (.375, .2), (.625, .11), (.875, .11), (1.125, .3), (1.5, .1), (1.75, .22)):
        if b < end: put(music, t0 + b, bass(root + 12 * (b in (.625, 1.5)), d), .3 * level); put(music, t0 + b, pluck(root + 12, max(d, .16), 3.2, .007), .42 * level)
    for b in (0, .375, .75, 1.25, 1.625):
        if b < end:
            for i, n in enumerate(notes): put(music, t0 + b, pluck(n, .42, 3.6), .44 * level, (-.6, -.2, .2, .6)[i], .35)
    put(music, t0, pad([n + 12 for n in notes], min(end, 2.0), 2600, .05), .34 * level, send=.3)
    for b, n in (lead or []): put(music, t0 + b, pluck(n, .5, 2.6), .56 * level, .15 * (-1) ** int(b * 8), .6)
A = [(0, 80), (.375, 79), (.75, 75), (1.25, 72), (1.5, 75), (1.75, 77)]; B = [(0, 77), (.375, 75), (.75, 72), (1.25, 68), (1.625, 72)]
put(fx, 6.0, boom(1.8, 120, 36), .85, send=.5); put(fx, 6.0, filt(noise(2.2), 'high', 4500) * np.exp(-T(2.2) * 2.2), .2, send=.4)
bar(6, 'Fm', lead=[(0, 84), (1, 80), (1.5, 82)]); bar(8, 'Db', lead=A); bar(10, 'Ab', lead=B); bar(12, 'Eb', lead=[]); bar(14, 'Fm', lead=A); bar(16, 'Db', lead=[(1, 84), (1.25, 80), (1.5, 77)], end=1.9)
put(fx, 6.3, whoosh(.5, .5), .35); put(fx, 7.5, whoosh(.52, .9, 200, 7000), .8, send=.2)
# Edit
put(fx, 8.02, boom(.6, 150, 60), .4); put(fx, 8.5, scratch(.46, 3), .3, -.1)
for i in range(13): put(fx, 9.14 + i * .045, key(), .3, .2)
for t in (8.5, 9.13): put(fx, t, click(1800), .45)
# whips
for t in (9.8, 11.8, 14.82): put(fx, t, whoosh(.42, .52, 260, 7000), .7, send=.15)
# Sign
put(fx, 10.28, scratch(.86, 11), .38, .1, .1); put(fx, 11.29, click(1800), .5); put(fx, 11.74, filt(boom(.35, 170, 80), 'low', 1500), .4); put(fx, 11.76, bell(84, .7), .12, send=.6)
# Redact: four hits
for i, t in enumerate((12.5, 12.75, 13.0, 13.25)): put(fx, t + .03, boom(.45, 190 - i * 14, 52), .75, send=.15); put(fx, t, filt(noise(.09), 'band', [500, 3500]) * np.exp(-T(.09) * 30), .5)
put(fx, 13.6, whoosh(.42, .92, 200, 5000), .7)
# Word, Excel
put(fx, 14, boom(.5, 150, 60), .45)
for i in range(17): put(fx, 14.28 + i * .034, key(), .24, -.2)
for i in range(4): put(fx, 15.28 + i * .085, key(), .4, .2)
put(fx, 15.66, bell(87, .8), .2, send=.6)
# 74
put(fx, 15.9, whoosh(.9, .3, 200, 5000), .55, send=.3)
for i in range(30): put(fx, 16.3 + .7 * (i / 30) ** 1.5, blip(80 + i * .5, .04), .13, .4 * np.sin(i))
put(fx, 17, boom(.9, 140, 40), .7, send=.4); put(fx, 17, bell(80, 1.0), .16, send=.6)
t = T(.5); put(fx, 17.86, np.sin(2 * np.pi * np.cumsum(900 * np.exp(-t * 9) + 30) / SR) * np.exp(-t * 6), .5, send=.3)
# ---------- 18 - 20: the dare
put(music, 18.05, pad([41, 48, 53, 56], 1.95, 480, .3), .5, send=.5)
for t in (18.0, 18.5, 19.0, 19.5): put(drums, t, filt(kick(), 'low', 200), .6); put(drums, t + .14, filt(kick(), 'low', 150), .28)
put(fx, 19, click(1300, .05), .9, send=.3); put(fx, 19, filt(boom(.5, 200, 60), 'low', 900), .5)
for i in range(4): put(fx, 19.08 + i * .11, blip(76 - i * 5, .16), .28, send=.5)
put(fx, 19.35, riser(.65, 180, 1500), .28); put(fx, 19.6, whoosh(.42, .93), .5)
# ---------- 20 - 24
bar(20, 'Db', .75, hats=False); put(fx, 20, boom(.7, 140, 50), .5); put(fx, 20.6, click(1800), .6); put(fx, 20.74, bell(80), .24, send=.6); put(fx, 20.84, bell(87), .24, send=.6)
put(fx, 21, boom(1.1, 130, 38), .8, send=.4)
for i in range(8): put(drums, 21 + i * .125, hat(.03), .14)
bar(22, 'Eb', lead=[])
for i in range(4): put(fx, 22 + i * .5, boom(.5, 180 + 12 * i, 55), .7, send=.2); put(fx, 22 + i * .5, clap(), .6, send=.4)
put(fx, 23.55, whoosh(.55, .9, 250, 8000), .8)
# ---------- 24 - 28: name, address, loop
put(fx, 24.08, boom(1.6, 120, 36), .75, send=.5); put(fx, 24.08, filt(noise(1.8), 'high', 4500) * np.exp(-T(1.8) * 2.6), .16, send=.4)
bar(24, 'Fm', lead=A); bar(26, 'Db', lead=[(0, 77), (.375, 80), (.75, 84), (1.25, 87)], end=1.5)
for i in range(25): put(fx, 25.12 + i * .034, key(), .2, .3 * np.sin(i))
put(fx, 26.5, click(1800), .6); put(fx, 26.52, bell(84), .2, send=.6)
put(fx, 27.42, whoosh(.58, .94, 200, 7000), .75)

# ---------- mix
duck = np.ones(len(music))
for k in kicks:
    i = int(k * SR); e = 1 - .62 * np.exp(-T(.3) * 13); duck[i:i + len(e)] = np.minimum(duck[i:i + len(e)], e)
music *= duck[:, None]
t = T(1.7); ir = np.stack([filt(noise(1.7), 'band', [250, 7500]) * np.exp(-t * 4.2) for _ in (0, 1)], 1); ir /= np.sqrt((ir ** 2).sum(0))
rv = np.stack([fftconvolve(wet[:, c], ir[:, c])[:len(wet)] for c in (0, 1)], 1) * duck[:, None]
rv[:, 0], rv[:, 1] = filt(rv[:, 0], 'high', 220), filt(rv[:, 1], 'high', 220)
gate = np.ones(len(music)); a, b = int(5.955 * SR), int(6 * SR); gate[a:b] = 0     # a breath before the drop
music[:, 0], music[:, 1] = filt(music[:, 0], 'high', 32), filt(music[:, 1], 'high', 32)
mix = (music * 1.15 + drums * .8 + fx * .8 + rv * .75) * gate[:, None]
mix = mix[:N]
for ch in (0, 1):                                            # tone: phones have no sub, so lean on the mids
    mix[:, ch] = mix[:, ch] - .42 * filt(mix[:, ch], 'low', 95, 1) + .35 * filt(mix[:, ch], 'high', 1800, 1)
fade = np.minimum(1, np.minimum(np.arange(N) / (.004 * SR), (N - np.arange(N)) / (.012 * SR)))[:, None]
mix = np.tanh(mix * .8) * fade
mix /= np.abs(mix).max() / .92
wavfile.write(sys.argv[1], SR, (mix * 32767).astype(np.int16))
log = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', sys.argv[1], '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
loud = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1])
mix *= min(10 ** ((-14 - loud) / 20), 1.0)                     # plain gain to -14 LUFS, no pumping
wavfile.write(sys.argv[1], SR, (mix * 32767).astype(np.int16))
print(f'loudness {loud:.1f} -> -14 LUFS')
for n, x in (('music', music), ('drums', drums), ('fx', fx), ('reverb', rv)): print(f'{n:7s} rms {20 * np.log10(np.sqrt((x[:N] ** 2).mean()) + 1e-9):6.1f} dB')
