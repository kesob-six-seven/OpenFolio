"""Renders the composition: real sub-frame motion blur in linear light, then a light finishing grade.

Usage: python3 render.py <work folder> <out.mp4> [--audio mix.wav] [--from 0] [--to 28] [--workers 4]
"""
import argparse, os, struct, subprocess
from multiprocessing import get_context
import cv2
import numpy as np

FPS, SIZE, SHUTTER = 60, 1080, 0.55          # shutter open for 55 % of each frame, about 200 degrees
HERE = os.path.dirname(os.path.abspath(__file__))
TO_LIN = ((np.arange(256) / 255.0) ** 2.2).astype(np.float32)
# moments where the lens "takes the hit": time, strength in pixels, decay
HITS = [(3.0, 9, 9), (6.0, 7, 7), (12.5, 4, 14), (12.75, 4, 14), (13.0, 4, 14), (13.25, 4, 14), (17.0, 4, 9), (21.0, 5, 9),
        (22.0, 5, 12), (22.5, 5, 12), (23.0, 5, 12), (23.5, 5, 12)]


class Frames:
    def __init__(self, work):
        self.p = subprocess.Popen(['node', os.path.join(HERE, 'frames.cjs'), work], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def __call__(self, t):
        self.p.stdin.write(f'{t:.7f}\n'.encode()); self.p.stdin.flush()
        n = struct.unpack('<I', self.p.stdout.read(4))[0]
        return cv2.imdecode(np.frombuffer(self.p.stdout.read(n), np.uint8), cv2.IMREAD_COLOR)

    def close(self):
        self.p.stdin.close(); self.p.wait()


def exposure(shot, n):
    """One frame: average of as many moments as the movement needs."""
    t = n / FPS + 1e-6
    open_for = SHUTTER / FPS
    a, b = shot(t), shot(t + open_for)
    d = cv2.absdiff(cv2.resize(a, (270, 270), interpolation=cv2.INTER_AREA), cv2.resize(b, (270, 270), interpolation=cv2.INTER_AREA)).mean()
    k = 2 if d < 0.05 else 5 if d < 0.8 else 9 if d < 3 else 17 if d < 10 else 33
    acc = cv2.LUT(a, TO_LIN) + cv2.LUT(b, TO_LIN)
    for i in range(1, k - 1):
        cv2.add(acc, cv2.LUT(shot(t + open_for * i / (k - 1)), TO_LIN), dst=acc)
    return acc / k, k


yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
c = (SIZE - 1) / 2
VIGNETTE = (1 - 0.08 * (((xx - c) ** 2 + (yy - c) ** 2) / (2 * c * c)) ** 1.4)[..., None]
rng = np.random.default_rng(7)
GRAIN = cv2.GaussianBlur(rng.normal(0, 1, (SIZE + 256, SIZE + 256)).astype(np.float32), (0, 0), 0.7)
GRAIN *= 0.0065 / GRAIN.std()


def finish(img, n):
    t = n / FPS
    small = cv2.resize(np.maximum(img - 0.75, 0), (270, 270), interpolation=cv2.INTER_AREA)
    glow = cv2.GaussianBlur(small, (0, 0), 5) * 0.6 + cv2.GaussianBlur(small, (0, 0), 20) * 0.4
    img = img + 0.17 * cv2.resize(glow, (SIZE, SIZE), interpolation=cv2.INTER_LINEAR) * (1 - np.minimum(img, 1)) ** 2
    px = 0.35 + sum(s * np.exp(-d * (t - h)) for h, s, d in HITS if 0 <= t - h < 1) + (5.0 if 3.75 <= t < 4.5 else 0)
    k = px / c                                                       # lens fringing: red grows, blue shrinks
    if px > 0.2:
        img = img.copy()
        for ch, s in ((2, 1 + k), (0, 1 - k)):
            m = np.float32([[s, 0, c * (1 - s)], [0, s, c * (1 - s)]])
            img[..., ch] = cv2.warpAffine(img[..., ch], m, (SIZE, SIZE), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    g = np.power(np.clip(img * VIGNETTE, 0, 1), 1 / 2.2)
    ox, oy = np.random.default_rng(n).integers(0, 256, 2)
    g += GRAIN[oy:oy + SIZE, ox:ox + SIZE, None]
    return (np.clip(g, 0, 1) * 255 + 0.5).astype(np.uint8)


def segment(job):
    work, path, a, b = job
    cv2.setNumThreads(1)
    shot = Frames(work)
    enc = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{SIZE}x{SIZE}', '-r', str(FPS), '-i', '-',
                            '-c:v', 'libx264rgb', '-crf', '4', '-preset', 'ultrafast', path], stdin=subprocess.PIPE)
    total = 0
    for n in range(a, b):
        img, k = exposure(shot, n); total += k
        enc.stdin.write(finish(img, n).tobytes())
    enc.stdin.close(); enc.wait(); shot.close()
    return total


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('work'); ap.add_argument('out'); ap.add_argument('--audio')
    ap.add_argument('--from', dest='a', type=float, default=0); ap.add_argument('--to', dest='b', type=float, default=28)
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--only', help='re-render just these seconds and reuse the rest, e.g. 0-8,20-22')
    o = ap.parse_args()
    a, b = round(o.a * FPS), round(o.b * FPS)
    seg = os.path.join(o.work, 'segments'); os.makedirs(seg, exist_ok=True)
    size = 40
    jobs = [(o.work, f'{seg}/{i:05d}.mkv', i, min(i + size, b)) for i in range(a, b, size)]
    todo = jobs
    if o.only:
        spans = [tuple(float(v) * FPS for v in r.split('-')) for r in o.only.split(',')]
        todo = [j for j in jobs if any(j[2] < e and j[3] > s for s, e in spans)]
    with get_context("spawn").Pool(o.workers) as pool:
        for i, k in enumerate(pool.imap(segment, todo, chunksize=1)):
            print(f'segment {i + 1}/{len(todo)}: {k / (todo[i][3] - todo[i][2]):.1f} samples per frame', flush=True)
    with open(f'{seg}/list.txt', 'w') as f:
        f.writelines(f"file '{j[1]}'\n" for j in jobs)
    audio = ['-ss', str(o.a), '-t', str(o.b - o.a), '-i', o.audio, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000'] if o.audio else []
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', f'{seg}/list.txt', *audio,
                    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '17',
                    '-maxrate', '20M', '-bufsize', '30M', '-g', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                    '-movflags', '+faststart', o.out], check=True)
