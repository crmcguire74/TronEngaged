"""🎧 Mix: voice, score and effects, timed to src/clock.js. Usage: python3 scripts/audio.py out/mix.wav"""
import json, os, subprocess, sys
import numpy as np

SR, DUR = 48000, 30.0
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
A = f'{ROOT}/public/audio'
LINES = json.load(open(f'{ROOT}/src/vo.json'))['lines']
T = lambda name, s: next(l['at'] + s - l['from'] for l in LINES if l['id'] == name)
MISSING, LOGO, LAST = 13.56, 24.82, 27.07               # same numbers as HIT in clock.js
db = lambda x: 10 ** (x / 20)
CLEAN = 'highpass=f=75,equalizer=f=3200:t=q:w=1:g=1.5,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120'

def ff(args, data=None):
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', *args, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], input=data, stdout=subprocess.PIPE, check=True).stdout, np.float32).reshape(-1, 2).astype(np.float64)
def load(name, flt='anull'): return ff(['-i', f'{A}/{name}.mp3', '-af', flt])
def fade(a, i=.005, o=.05):
    n, m = int(i * SR), int(o * SR); e = np.ones(len(a)); e[:n] = np.linspace(0, 1, n); e[-m:] *= np.linspace(1, 0, m); return a * e[:, None]
def place(bus, a, t, gain=0.0):
    i = int(round(t * SR)); a = a[max(0, -i):]; i = max(0, i); a = a[:len(bus) - i]; bus[i:i + len(a)] += a * db(gain)
def norm(a, peak=-3): return a / np.abs(a).max() * db(peak)
def hit(bus, name, t, gain, flt='anull'):               # align the loudest moment to t
    a = norm(load(name, flt)); place(bus, fade(a, o=.2), t - np.abs(a).max(1).argmax() / SR, gain)
def run(bus, name, t0, t1, gain, tempo=1.0, flt='anull'):  # texture that starts at t0 and is gone by t1
    a = norm(load(name, f'atempo={tempo},{flt}')); on = (np.abs(a).max(1) > .04).argmax(); a = a[on:on + int((t1 - t0) * SR)]; place(bus, fade(a, .02, min(.5, (t1 - t0) * .4)), t0, gain)

bus = lambda: np.zeros((int(DUR * SR), 2))
vo, mus, fx = bus(), bus(), bus()
src = load('vo', CLEAN)
for l in LINES: place(vo, fade(src[int(l['from'] * SR):int(l['to'] * SR)], .012, .04), l['at'])

# 🎻 the score runs straight to its big arrival, then jumps to its own final chord so it resolves at 30 seconds
m = load('music', 'acompressor=threshold=-30dB:ratio=2.2:attack=25:release=350:makeup=3'); X = LAST - .05
head, tail = m[:int((X + .06) * SR)].copy(), m[int(42.91 * SR):].copy()
place(mus, fade(head, .002, .06), 0); place(mus, fade(tail, .02, .5)[:int((DUR - X) * SR)], X); mus *= np.minimum(1, np.maximum(0, (DUR - np.arange(len(mus)) / SR) / .5))[:, None]

run(fx, 'shimmer', 1.2, 4.2, -13); hit(fx, 'boom', 4.52, -8); hit(fx, 'chime', 4.56, -20)
hit(fx, 'whoosh', 5.98, -13); run(fx, 'pieces', 8.24, 9.2, -13, 1.3); hit(fx, 'boom', T('place', 7.68), -14)
hit(fx, 'whoosh', 10.98, -14); run(fx, 'flips', 11.3, 13.35, -13, 1.12); hit(fx, 'boom', MISSING, -9)
hit(fx, 'whoosh', 15.38, -14); run(fx, 'pulse', 16.0, 17.6, -11)
[hit(fx, 'chime', T('source', 12.64) + d, g) for d, g in ((-.08, -21), (.20, -23), (.48, -25))]
hit(fx, 'whoosh', 19.28, -14); run(fx, 'plates', 20.85, 21.75, -13, 1.6); run(fx, 'scale', 21.5, 24.2, -9)
hit(fx, 'whoosh', LOGO - .02, -12); hit(fx, 'boom', LOGO, -9); run(fx, 'shimmer', 24.7, 26.8, -14, 1.2); hit(fx, 'chime', LAST + .22, -18)

# 🦆 the score steps back under the voice
env = np.abs(vo).max(1); w = int(.03 * SR); env = np.convolve(env, np.ones(w) / w, 'same'); k = np.exp(-1 / (.28 * 200)); d, g = env[::SR // 200], []
for x in d: g.append(max(min(1, x / .035), (g[-1] if g else 0) * k))
duck = np.interp(np.arange(len(env)), np.arange(len(d)) * (SR // 200), g)[:, None]
rms = lambda a: np.sqrt((a[np.abs(a).max(1) > .01] ** 2).mean())
vo *= db(-19) / rms(vo); mus *= db(-22) / rms(mus)
mix = vo + mus * db(-6.5 * duck) + fx * db(-2 * duck)
raw = mix.astype(np.float32).tobytes(); inp = ['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-']
def lufs(gain):
    r = subprocess.run(['ffmpeg', *inp, '-af', f'volume={gain}dB,alimiter=limit=0.78:level=0:attack=3:release=60,ebur128=peak=true', '-f', 'null', '-'], input=raw, stderr=subprocess.PIPE).stderr.decode(); return float(r.split('Integrated loudness:')[1].split('I:')[1].split('LUFS')[0])
gain = 0.0
for _ in range(3): gain += -15 - lufs(round(gain, 2))
subprocess.run(['ffmpeg', '-y', '-v', 'error', *inp, '-af', f'volume={gain:.2f}dB,alimiter=limit=0.78:level=0:attack=3:release=60', '-c:a', 'pcm_s16le', sys.argv[1]], input=raw, check=True)
lv = lambda a, t: 20 * np.log10(np.sqrt((a[int(t * SR):int((t + 1) * SR)] ** 2).mean()) + 1e-6)
print('gain', round(gain, 2)); print('sec  voice score fx'); [print(f'{t:3d} {lv(vo, t):6.0f} {lv(mus * db(-6.5 * duck), t):6.0f} {lv(fx, t):6.0f}') for t in range(30)]
