"""Drawing helpers: easing, shaped text, glow and the Thrive mark. Pure functions wherever possible."""
import math, os, re
from functools import lru_cache

import cairo
import numpy as np
import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont
from scipy.ndimage import gaussian_filter

W, H, FPS, DUR = 1920, 1080, 30, 30
HERE = os.path.dirname(os.path.abspath(__file__))

# ---------- brand tokens (thrivefinancial.app design.css) ----------
BG, SURFACE, CARD = '#0A0514', '#100820', '#1C1138'
PURPLE, BRIGHT = '#7C3AED', '#9C5BFF'
GOLD, GOLD_D = '#E8B84E', '#C89A3A'
TEXT, MUTED, DIM = '#EDE8F8', '#B3A3D6', '#5A4A78'
PAPER, PAPER_D, INK = '#EFEAF9', '#CDC2E6', '#2A1B4D'


def rgb(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


def mix(a, b, t):
    A, B = rgb(a), rgb(b)
    return '#' + ''.join('%02x' % round(255 * (x + (y - x) * t)) for x, y in zip(A, B))


# ---------- time ----------
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def prog(t, a, b):
    return clamp((t - a) / (b - a))


def io(x):
    return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2


def out(x):
    return 1 - (1 - x) ** 3


def expo(x):
    return 1 if x >= 1 else 1 - 2 ** (-10 * x)


def back(x, s=1.2):
    return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2


def lerp(a, b, t):
    return a + (b - a) * t


def seg(t, a, b, e=out):
    return e(prog(t, a, b))


def keyed(t, keys, e=io):
    """keys: ((time, value...), ...) eased between neighbours."""
    if t <= keys[0][0]:
        return keys[0][1:]
    for k0, k1 in zip(keys, keys[1:]):
        if t <= k1[0]:
            u = e(prog(t, k0[0], k1[0]))
            return tuple(lerp(a, b, u) for a, b in zip(k0[1:], k1[1:]))
    return keys[-1][1:]


# ---------- shaped text drawn as outlines ----------
class _Rec(BasePen):
    def __init__(self, gs):
        super().__init__(gs)
        self.ops = []

    def _moveTo(self, p): self.ops.append(('m', *p))
    def _lineTo(self, p): self.ops.append(('l', *p))
    def _curveToOne(self, a, b, c): self.ops.append(('c', *a, *b, *c))
    def _closePath(self): self.ops.append(('z',))


def play(c, ops):
    for o in ops:
        k = o[0]
        if k == 'm': c.move_to(*o[1:])
        elif k == 'l': c.line_to(*o[1:])
        elif k == 'c': c.curve_to(*o[1:])
        else: c.close_path()


FONTS = {'serif': 'Cormorant-SemiBold', 'serifm': 'Cormorant-Medium', 'reg': 'Outfit-Regular',
         'med': 'Outfit-Medium', 'semi': 'Outfit-SemiBold', 'mark': 'Montserrat-Regular'}


@lru_cache(None)
def _font(key):
    p = f'{HERE}/assets/fonts/{FONTS[key]}.ttf'
    tt = TTFont(p)
    return tt.getGlyphSet(), tt.getGlyphOrder(), hb.Font(hb.Face(hb.Blob.from_file_path(p))), tt['head'].unitsPerEm


@lru_cache(None)
def _glyph(key, gid):
    gs, order, _, _ = _font(key)
    pen = _Rec(gs)
    gs[order[gid]].draw(pen)
    return tuple(pen.ops)


@lru_cache(4096)
def shape(key, text, feats=()):
    _, _, f, upm = _font(key)
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties()
    hb.shape(f, b, dict(feats))
    x, res = 0, []
    for i, p in zip(b.glyph_infos, b.glyph_positions):
        res.append((i.codepoint, (x + p.x_offset) / upm, i.cluster))
        x += p.x_advance
    return tuple(res), x / upm


def tw(key, size, text, track=0, feats=()):
    g, w = shape(key, text, feats)
    return w * size + track * max(0, len(g) - 1)


LN = (('lnum', True),)
TN = (('tnum', True), ('lnum', True))


def text(c, key, size, s, x, y, col=TEXT, a=1.0, align=0, track=0, feats=LN, reveal=None, rise=.35):
    """align 0 left, .5 centre, 1 right. reveal in 0..1 staggers glyphs upward into place."""
    if a <= 0 or not s: return
    glyphs, _ = shape(key, s, feats)
    _, _, _, upm = _font(key)
    x0 = x - align * tw(key, size, s, track, feats)
    k, r = size / upm, rgb(col)
    n = max(1, len(glyphs))
    for i, (gid, gx, _) in enumerate(glyphs):
        u = 1.0 if reveal is None else out(clamp(reveal * (1 + .9) - .9 * i / n))
        if u <= 0: continue
        c.save()
        c.translate(x0 + gx * size + track * i, y + (1 - u) * size * rise)
        c.scale(k, -k)
        c.new_path(); play(c, _glyph(key, gid))
        c.restore()
        c.set_source_rgba(*r, a * u); c.fill()


# ---------- shapes ----------
def fill(c, col, a=1.0):
    c.set_source_rgba(*rgb(col), a); c.fill()


def stroke(c, col, w, a=1.0, dash=None):
    c.set_source_rgba(*rgb(col), a); c.set_line_width(w)
    c.set_dash(dash or []); c.stroke(); c.set_dash([])


def rrect(c, x, y, w, h, r):
    r = min(r, w / 2, h / 2)
    c.new_path()
    c.arc(x + w - r, y + r, r, -math.pi / 2, 0); c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    c.arc(x + r, y + h - r, r, math.pi / 2, math.pi); c.arc(x + r, y + r, r, math.pi, 1.5 * math.pi)
    c.close_path()


def cut_glow(g, a=1.0):
    """Erase glow inside the current path, so light stays behind solid cards."""
    g.set_operator(cairo.OPERATOR_DEST_OUT); g.set_source_rgba(0, 0, 0, a); g.fill(); g.set_operator(cairo.OPERATOR_OVER)


def lin(x0, y0, x1, y1, *stops):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    for o, col, a in stops: g.add_color_stop_rgba(o, *rgb(col), a)
    return g


def rad(x, y, r, *stops):
    g = cairo.RadialGradient(x, y, 0, x, y, r)
    for o, col, a in stops: g.add_color_stop_rgba(o, *rgb(col), a)
    return g


def soft_shadow(c, x, y, w, h, r=14, a=.35, spread=26):
    for i in range(6):
        k = (i + 1) / 6 * spread
        rrect(c, x - k, y - k + 14, w + 2 * k, h + 2 * k, r + k)
        fill(c, '#04010A', a / 9)


# ---------- the Thrive mark ----------
def _svg():
    s = open(f'{HERE}/assets/mark.svg').read()
    ps = []
    for d in re.findall(r'<path[^>]*?\sd="([^"]+)"', s):
        pen = _Rec(None); parse_path(d, pen); ps.append(tuple(pen.ops))
    return ps


MARK = _svg()
SNOW, BIRD = MARK[0], MARK[-1]


def _ridge():
    """Upper envelope of the snowcap, so a mountain body can sit underneath it."""
    pts, cur = [], (0, 0)
    for o in SNOW:
        if o[0] == 'c':
            a, b, d = o[1:3], o[3:5], o[5:7]
            for i in range(1, 25):
                u = i / 24; v = 1 - u
                pts.append(tuple(v ** 3 * cur[j] + 3 * v * v * u * a[j] + 3 * v * u * u * b[j] + u ** 3 * d[j] for j in (0, 1)))
            cur = d
        elif o[0] in 'ml':
            cur = o[1:3]; pts.append(cur)
    P = np.array(pts); xs = np.linspace(.1, 47.9, 160)
    ys = [P[np.abs(P[:, 0] - x) < .45][:, 1].min() for x in xs]
    return list(zip(xs, ys))


RIDGE = _ridge()


# ---------- frame ----------
class Frame:
    """A colour surface plus a quarter-res additive glow surface."""
    def __init__(self):
        self.s = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H); self.c = cairo.Context(self.s)
        self.g = cairo.ImageSurface(cairo.FORMAT_ARGB32, W // 4, H // 4); self.gc = cairo.Context(self.g)
        self.gc.scale(.25, .25)
        self.c.set_line_cap(cairo.LINE_CAP_ROUND); self.gc.set_line_cap(cairo.LINE_CAP_ROUND)

    def array(self):
        self.s.flush(); self.g.flush()
        a = np.ndarray((H, W, 4), np.uint8, self.s.get_data())[:, :, :3].astype(np.float32)
        g = np.ndarray((H // 4, W // 4, 4), np.uint8, self.g.get_data())[:, :, :3].astype(np.float32)
        if g.any():
            b = sum(gaussian_filter(g, (s, s, 0)) * k for s, k in ((2.2, .55), (8, .6), (22, .55)))
            b = np.stack([_up(b[:, :, i]) for i in range(3)], 2)
            a = 255 - (255 - a) * (255 - np.clip(b, 0, 255)) / 255
        return a


def _up(m):
    from PIL import Image
    return np.asarray(Image.fromarray(m).resize((W, H), Image.BICUBIC))
