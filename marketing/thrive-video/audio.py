"""Mixes the ElevenLabs voice, music and effects to film time.   python3 audio.py mix.wav

Every cue is read from film.py's own clock, so picture and sound cannot drift apart.
"""
import subprocess, sys
import numpy as np
from scipy.ndimage import maximum_filter1d, uniform_filter1d
import film as F

SR, N = 48000, 48000 * F.DUR
db = lambda x: 10 ** (x / 20)


def load(name, *af):
    cmd = ['ffmpeg', '-v', 'error', '-i', f'{F.HERE}/audio/{name}.mp3', *(['-af', ','.join(af)] if af else []), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-']
    return np.frombuffer(subprocess.run(cmd, stdout=subprocess.PIPE, check=True).stdout, np.float32).reshape(-1, 2)


def at(clip, t, gain=0.0, onto=None):
    """A new N-sample track with clip starting at film second t."""
    out = np.zeros((N, 2)) if onto is None else onto.copy()
    i = round(t * SR); clip = clip[max(0, -i):]; i = max(0, i)
    n = min(len(clip), N - i); out[i:i + n] += clip[:n] * db(gain)
    return out


def hit(clip, t, gain):
    """Place a sound so its loudest moment lands on film second t."""
    env = uniform_filter1d(np.abs(clip).max(1), SR // 50)
    return at(clip, t - env.argmax() / SR, gain)


def fade(t0, t1):
    return np.clip((np.arange(N) / SR - t0) / (t1 - t0), 0, 1)[:, None]


# voice: one cut, so the closing lines get a breath before them
clean = ('highpass=f=75', 'acompressor=threshold=-22dB:ratio=2.5:attack=8:release=120:makeup=2', f'atempo={F.TEMPO}')
edge = f'afade=t=out:st={F.VO_CUT - .03:.2f}:d=0.03'
vo = at(load('vo', f'atrim=0:{F.VO_CUT}', edge, *clean), F.VO_START) + at(load('vo', f'atrim={F.VO_CUT}', 'asetpts=PTS-STARTPTS', 'afade=t=in:d=0.02', *clean), F.T(F.VO_CUT))

# music: the last hit (25.8 s in the source) lands with the logo; the quiet opening is lifted; it dips under the voice
music = at(load('music_b', 'highpass=f=35'), 27.2 - 25.8, 4)
music = music * (1 + (db(11) - 1) * (1 - fade(4.5, 8)))
talk = uniform_filter1d(maximum_filter1d(np.abs(vo).max(1), int(.35 * SR)), int(.25 * SR))[:, None]
music = music * db(-7 * np.clip(talk / .10, 0, 1)) * (1 - fade(29.1, 29.98))

whoosh, chime = load('sfx_whoosh'), load('sfx_chime')
fx = hit(load('sfx_boom'), .42, -7) + at(load('sfx_paper'), 2.2, 13)
fx = fx + sum(hit(whoosh, (a + b) / 2, -15) for a, b in (F.PUSH_IN, *F.MOVES, F.PULL_OUT))
fx = fx + sum(hit(chime, t, 1) for t in (F.K60 - .2, F.NEVER + .05, F.LEAVES + .05, 27.45))

if __name__ == '__main__':
    mix = (vo * db(3) + music + fx).astype(np.float32)
    # one fixed gain to -15 LUFS, then a limiter for the odd peak
    raw = ['ffmpeg', '-hide_banner', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-']
    log = subprocess.run([*raw, '-af', 'ebur128', '-f', 'null', '-'], input=mix.tobytes(), stderr=subprocess.PIPE).stderr.decode()
    lufs = float(log.rsplit('I:', 1)[1].split()[0])
    subprocess.run([*raw, '-v', 'error', '-af', f'volume={-15 - lufs}dB,aresample=192000,alimiter=limit={db(-1.8)}:level=0:attack=3:release=60,aresample={SR}', '-c:a', 'pcm_s24le', sys.argv[1]], input=mix.tobytes(), check=True)
    seg = lambda x, a, b: 20 * np.log10(np.sqrt((x[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
    print('mix before gain', lufs, 'LUFS')
    for a in range(0, 30, 2): print(f'{a:2d}-{a + 2}s  vo {seg(vo * db(3), a, a + 2):6.1f}  music {seg(music, a, a + 2):6.1f}  fx {seg(fx, a, a + 2):6.1f}')
