"""🎧 Mix: voice, score and effects, timed to src/clock.js. Usage: python3 scripts/audio.py out/mix.wav"""
import os, subprocess, sys
import numpy as np

SR, DUR = 48000, 30.0
A = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio')
START, TEMPO, CUT, GAP = 1.1, 1.08, 24.76, .5          # same numbers as VO in clock.js
T = lambda s: START + s / TEMPO + (GAP if s >= CUT else 0)
db = lambda x: 10 ** (x / 20)

def load(name, flt='anull'):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{A}/{name}.mp3', '-af', flt, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], stdout=subprocess.PIPE, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)

def fade(a, i=.005, o=.05):
    n, m = int(i * SR), int(o * SR); e = np.ones(len(a)); e[:n] = np.linspace(0, 1, n); e[-m:] *= np.linspace(1, 0, m); return a * e[:, None]

def place(bus, a, t, gain=0.0):
    i = int(round(t * SR)); a = a[max(0, -i):]; i = max(0, i); a = a[:len(bus) - i]; bus[i:i + len(a)] += a * db(gain)

def norm(a, peak=-3): return a / np.abs(a).max() * db(peak)
def hit(bus, name, t, gain, trim=None, flt='anull'):   # align the loudest moment to t
    a = norm(load(name, flt)); p = np.abs(a).max(1).argmax() / SR
    if trim: a = a[:int(trim * SR)]
    place(bus, fade(a, o=.2), t - p, gain)
def run(bus, name, t0, t1, gain, tempo=1.0):           # texture that starts at t0 and is gone by t1
    a = norm(load(name, f'atempo={tempo}')); on = (np.abs(a).max(1) > .04).argmax(); a = a[on:on + int((t1 - t0) * SR)]; place(bus, fade(a, .02, min(.5, (t1 - t0) * .4)), t0, gain)

bus = lambda: np.zeros((int(DUR * SR), 2))
vo, mus, fx = bus(), bus(), bus()
src = load('vo'); n = int(CUT * SR)
for part, at in ((src[:n], T(0)), (src[n:], T(CUT))):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-af', f'atempo={TEMPO},highpass=f=75,equalizer=f=3200:t=q:w=1:g=1.5,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120', '-f', 'f32le', '-'], input=fade(part, .004, .02).astype(np.float32).tobytes(), stdout=subprocess.PIPE, check=True).stdout
    place(vo, np.frombuffer(p, np.float32).reshape(-1, 2).astype(np.float64), at)
m = load('music', f'atempo={24 / 24.45:.5f},acompressor=threshold=-34dB:ratio=2.4:attack=25:release=350:makeup=4'); place(mus, fade(m, .002, .6), 0)

hit(fx, 'cut', T(2.24) - .02, -3); hit(fx, 'boom', T(2.24) + .02, -7)
hit(fx, 'whoosh', 5.38, -9); run(fx, 'paper', 5.35, 9.3, -8); hit(fx, 'boom', 9.36, -12)
run(fx, 'plates', 9.35, 10.75, -10, 1.5); run(fx, 'plates', 11.65, 13.35, -9, 1.3); hit(fx, 'boom', T(13.88), -8)
run(fx, 'pulse', 16.25, 18.6, -8); hit(fx, 'boom', T(18.32), -9); hit(fx, 'whoosh', T(19.64) - .1, -17)
run(fx, 'plates', 20.62, 21.8, -11, 1.6); run(fx, 'plates', 22.55, 23.7, -9, 1.6)
hit(fx, 'whoosh', 24.44, -11); hit(fx, 'chime', 28.62, -15)

# 🦆 the score steps back under the voice
env = np.abs(vo).max(1); w = int(.03 * SR); env = np.convolve(env, np.ones(w) / w, 'same'); k = np.exp(-1 / (.28 * 200)); d, g = env[::SR // 200], []
for x in d: g.append(max(min(1, x / .035), (g[-1] if g else 0) * k))
duck = np.interp(np.arange(len(env)), np.arange(len(d)) * (SR // 200), g)[:, None]
rms = lambda a: np.sqrt((a[np.abs(a).max(1) > .01] ** 2).mean())
vo *= db(-19) / rms(vo); mus *= db(-22.5) / rms(mus); fx *= db(1)
mix = vo + mus * db(-7 * duck) + fx * db(-2 * duck)
raw = mix.astype(np.float32).tobytes(); inp = ['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-']
def lufs(gain):
    r = subprocess.run(['ffmpeg', *inp, '-af', f'volume={gain}dB,alimiter=limit=0.78:level=0:attack=3:release=60,ebur128=peak=true', '-f', 'null', '-'], input=raw, stderr=subprocess.PIPE).stderr.decode(); return float(r.split('Integrated loudness:')[1].split('I:')[1].split('LUFS')[0])
g = 0.0
for _ in range(3): g += -15 - lufs(round(g, 2))
subprocess.run(['ffmpeg', '-y', '-v', 'error', *inp, '-af', f'volume={g:.2f}dB,alimiter=limit=0.78:level=0:attack=3:release=60', '-c:a', 'pcm_s16le', sys.argv[1]], input=raw, check=True)
lv = lambda a, t: 20 * np.log10(np.sqrt((a[int(t * SR):int((t + 1) * SR)] ** 2).mean()) + 1e-6)
print('gain', round(g, 2)); print('sec  voice score fx'); [print(f'{t:3d} {lv(vo, t):6.0f} {lv(mus * db(-7 * duck), t):6.0f} {lv(fx, t):6.0f}') for t in range(30)]
