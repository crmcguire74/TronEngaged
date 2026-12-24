"""The $60,000 question. A 30 second film for Thrive Financial, drawn frame by frame with Cairo.

    python film.py still 14.8 out.png     one frame
    python film.py render out.mp4         all 900 frames, silent
"""
import math, random, subprocess, sys
from contextlib import contextmanager
from multiprocessing import Pool

import numpy as np

from engine import *

# ---------- voice clock: source seconds in vo.mp3 -> film seconds ----------
VO_START, TEMPO, VO_CUT, VO_GAP = 1.60, 1.06, 22.80, 0.75


def T(s):
    return VO_START + s / TEMPO + (VO_GAP if s >= VO_CUT else 0)


STATEMENTS, TAX, AFFID = T(5.4), T(5.92), T(6.88)
REPORTED, K100, DEPOSITS, K160 = T(7.87), T(8.94), T(10.57), T(11.39)
THATS, K60 = T(13.39), T(13.92)
TRANSFER, ACCOUNT, NEVER, DRAFTS, REQUEST = T(15.73), T(16.8), T(17.6), T(18.42), T(19.2)
FIFTY, LEAVES, DEBT = T(20.67), T(21.2), T(22.12)
KNOW, FIND, UNDERSTAND = T(22.95), T(24.1), T(25.45)
PUSH_IN, PULL_OUT = (4.75, 5.6), (23.6, 24.5)
MOVES = ((8.6, 9.45), (16.2, 17.0), (20.1, 20.95))
STEP = 2100                                   # world distance between scenes


@contextmanager
def shift(cs, x=0, y=0, sx=1, sy=None, r=0):
    for c in cs:
        c.save(); c.translate(x, y); c.rotate(r); c.scale(sx, sy if sy is not None else sx)
    yield
    for c in cs: c.restore()


# =====================================================================  the room
SCR = (720, 500, 480, 270)                    # laptop screen in room space, 16:9
MTN_X, MTN_W, MTN_Y = 700, 520, 236           # logo mark placement in room space


def mountain(c, dawn, body=1.0, snow=None):
    k = MTN_W / 48
    c.save(); c.translate(MTN_X, MTN_Y - 17.3 * k); c.scale(k, k)
    if body > 0:
        c.new_path(); c.move_to(-30, 60)
        for x, y in ((-30, 47), (-17, 43), (-8, 40)): c.line_to(x, y)
        for x, y in RIDGE: c.line_to(x, y)
        for x, y in ((54, 36), (61, 40), (80, 46), (80, 60)): c.line_to(x, y)
        c.close_path()
        c.set_source(lin(0, 17, 0, 46, (0, mix('#3A2270', '#6B3E8F', dawn), body), (1, mix('#160B30', '#2E1857', dawn), body)))
        c.fill()
    play(c, SNOW)
    top = snow or mix('#B9A8E8', '#FFE9C9', dawn)
    low = snow or mix('#7C67BE', '#E9A6B4', dawn)
    c.set_source(lin(30, 17, 24, 37, (0, top, 1), (1, low, 1))); c.fill()
    c.restore()


def bird(c, dx, dy, flap, col=BRIGHT):
    """The logo bird, offset from its resting place in mark units."""
    k = MTN_W / 48
    c.save(); c.translate(MTN_X, MTN_Y - 17.3 * k); c.scale(k, k)
    c.translate(26.5 + dx, 19.6 + dy); c.scale(1, flap); c.translate(-26.5, -19.6)
    play(c, BIRD); fill(c, col); c.restore()


def sky(c, dawn, x, y, w, h):
    c.rectangle(x, y, w, h)
    c.set_source(lin(0, y, 0, y + h * .92,
                     (0, mix('#090417', '#24104F', dawn), 1), (.45, mix('#1A0D3C', '#5B2C8C', dawn), 1),
                     (.75, mix('#2C1763', '#B9608F', dawn), 1), (1, mix('#3B2080', '#F3BC63', dawn), 1)))
    c.fill()


STARS = tuple((random.Random(i).uniform(430, 1490), random.Random(i + 99).uniform(46, 330), random.Random(i + 7).uniform(.5, 1.5)) for i in range(90))


def table_sheet(c, x, y, r, seed, tint=0.0, lift=0.0):
    """One sheet of paper lying on (or falling toward) the table, foreshortened."""
    rnd = random.Random(seed)
    if lift < .14:
        c.save(); c.translate(x + 10 * lift, y + 10); c.scale(1, .36); c.rotate(r)
        c.rectangle(-125, -160, 250, 320); fill(c, '#04010A', .35 * (1 - lift / .14)); c.restore()
    c.save(); c.translate(x, y - lift * 900); c.scale(1, lerp(.36, .9, min(1, lift * 1.6))); c.rotate(r + lift * rnd.uniform(-2.2, 2.2))
    c.rectangle(-125, -160, 250, 320); fill(c, mix(PAPER, PAPER_D, .25 + .75 * tint))
    c.rectangle(-100, -132, rnd.uniform(80, 130), 13); fill(c, PURPLE, .55)
    for i in range(9):
        c.rectangle(-100, -96 + i * 25, rnd.uniform(90, 140), 6); c.rectangle(60, -96 + i * 25, 40, 6)
        fill(c, INK, .28)
    c.restore()


FALLS = tuple((2.05 + 2.55 * (i / 40) ** .85, i % 2, i) for i in range(40))
STRAY = {5: (610, 965, .5), 12: (1330, 985, -.4), 19: (455, 1010, -.7), 26: (1500, 1015, .55), 33: (900, 1040, .2)}


def paperwork(c, t):
    counts, falling = [0, 0], []
    for t0, side, i in FALLS:
        u = prog(t, t0 - .62, t0)
        if u <= 0: continue
        if i in STRAY:
            x, y, r = STRAY[i]
        else:
            n = counts[side]; rnd = random.Random(500 * side + n)
            x, y, r = (330, 1590)[side] + rnd.uniform(-15, 15), (815, 800)[side] - n * 10, rnd.uniform(-.17, .17)
            counts[side] += 1
        falling.append((u, x, y, r, i))
    for u, x, y, r, i in falling:
        table_sheet(c, x, y, r, i, tint=random.Random(i * 3).uniform(0, .8), lift=(1 - u) ** 1.5)


def folder(c, x, y, col):
    c.save(); c.translate(x, y)
    for i in range(3):
        c.save(); c.translate(0, 14 - i * 9); c.scale(1, .36); c.rectangle(-150, -165, 300, 330); fill(c, mix(PAPER_D, INK, .12 * (2 - i))); c.restore()
    c.save(); c.translate(0, -16); c.scale(1, .36); c.rectangle(-155, -170, 310, 340); fill(c, col)
    c.rectangle(-70, 40, 140, 80); fill(c, PAPER); c.restore()
    c.restore()


def room(c, g, t, dawn, screen):
    # wall
    c.rectangle(-900, -700, 3800, 2600)
    c.set_source(lin(0, -100, 0, 640, (0, mix('#120828', '#2A1650', dawn), 1), (1, mix('#1A0D38', '#432468', dawn), 1))); c.fill()
    c.rectangle(-900, -700, 3800, 1500); c.set_source(rad(960, 300, 900, (0, mix('#5B2FC0', '#F0A978', dawn), .30), (1, PURPLE, 0))); c.fill()
    # window
    wx, wy, ww, wh = 430, 40, 1060, 470
    c.save(); c.rectangle(wx, wy, ww, wh); c.clip()
    sky(c, dawn, wx, wy, ww, wh)
    for x, y, r in STARS:
        c.new_path(); c.arc(x, y, r * .8, 0, 7); fill(c, '#FFFFFF', (1 - dawn) * (.35 + .35 * math.sin(t * 2 + x)))
    if dawn > 0:
        c.rectangle(wx, wy, ww, wh); c.set_source(rad(1130, 420, 420, (0, '#FFE2A6', .75 * dawn), (1, '#F3BC63', 0))); c.fill()
    mountain(c, dawn)
    c.restore()
    c.rectangle(wx - 7, wy - 7, ww + 14, wh + 14); stroke(c, mix('#26154B', '#5A3780', dawn), 16)
    c.rectangle(wx - 34, wy + wh + 6, ww + 68, 18); fill(c, mix('#2E1A59', '#6C4592', dawn))
    # the empty chair across the table
    ch = mix('#1D103C', '#3A2060', dawn)
    for dx in (0, 150):
        rrect(c, 1330 + dx, 408, 17, 260, 8); fill(c, ch)
    for yy in (424, 476, 528):
        rrect(c, 1340, yy, 150, 24, 8); fill(c, mix(ch, '#5A3A96', .25))
    # table
    c.new_path()
    for p in ((-900, 1900), (-900, 760), (150, 606), (1770, 606), (2820, 760), (2820, 1900)): c.line_to(*p)
    c.close_path()
    c.set_source(lin(0, 606, 0, 1080, (0, mix('#3A2266', '#8A5A86', dawn), 1), (.5, mix('#28164C', '#5E376F', dawn), 1), (1, mix('#150A2B', '#321A4B', dawn), 1))); c.fill()
    c.rectangle(-900, 606, 3800, 500); c.set_source(rad(960, 800, 620, (0, mix('#8E63F5', '#FFD08A', dawn), .32), (1, PURPLE, 0))); c.fill()
    # paperwork: chaos by night, two folders by dawn
    if dawn < .5:
        paperwork(c, t)
    else:
        folder(c, 370, 845, PURPLE); folder(c, 1560, 845, GOLD_D)
    # a wedding ring, set aside
    for w, col in ((9, GOLD_D), (4, '#FFE7A8')):
        c.save(); c.translate(1010, 938); c.scale(1, .42); c.new_path(); c.arc(0, 0, 25, 0, 7); c.restore(); stroke(c, col, w)
    g.new_path(); g.arc(1030, 932, 7, 0, 7); fill(g, GOLD, .25 + .25 * math.sin(t * 2.4))
    # laptop
    x, y, w, h = SCR
    c.new_path()
    for p in ((x - 28, y + h + 12), (x + w + 28, y + h + 12), (x + w + 104, y + h + 118), (x - 104, y + h + 118)): c.line_to(*p)
    c.close_path()
    c.set_source(lin(0, y + h, 0, y + h + 118, (0, '#4A3A78', 1), (1, '#2B1D52', 1))); c.fill()
    rrect(c, x - 104, y + h + 116, w + 208, 11, 5); fill(c, '#5D4A92')
    for r in range(4):
        q = y + h + 26 + r * 15; m = 34 + r * 10
        c.rectangle(x - m + 20, q, w + 2 * m - 40, 10); fill(c, '#160B30', .75)
    c.new_path()
    for p in ((x + 170, y + h + 90), (x + w - 170, y + h + 90), (x + w - 162, y + h + 112), (x + 162, y + h + 112)): c.line_to(*p)
    c.close_path(); fill(c, '#3A2A68')
    rrect(c, x - 13, y - 13, w + 26, h + 27, 13); fill(c, '#0B0618')
    k = w / W
    for q in (c, g):
        q.save(); q.rectangle(x, y, w, h); q.clip(); q.translate(x, y); q.scale(k, k)
    screen(c, g)
    for q in (c, g): q.restore()
    z_out = 1 - prog(room_cam(t)[0], 1.2, 3.2)       # screen halo, gone by the time we are inside it
    g.rectangle(x, y, w, h); fill(g, BRIGHT, .16 * z_out)


ROOM_IN = ((0, 2.72, 960, 254), (1.8, 2.6, 960, 257), (3.5, 1.0, 960, 540), (PUSH_IN[0], 1.05, 960, 548), (PUSH_IN[1], 4.0, 960, 635))
ROOM_OUT = ((PULL_OUT[0], 4.0, 960, 635), (PULL_OUT[1], 1.0, 540, 540), (25.15, 1.0, 528, 537), (26.3, .92, 482, 512))


def room_cam(t):
    keys = tuple((k[0], math.log(k[1]), *k[2:]) for k in (ROOM_IN if t < 10 else ROOM_OUT))
    lz, cx, cy = keyed(t, keys)
    return math.exp(lz), cx, cy


# =====================================================================  inside Thrive
def insight(c, g, t, t0, n, l1, l2, x, y, size=66):
    u = prog(t, t0, t0 + .75)
    if u <= 0: return
    h = expo(u)
    c.rectangle(x - 34, y - 78, 5, 206 * h); fill(c, GOLD); g.rectangle(x - 36, y - 78, 9, 206 * h); fill(g, GOLD, .55)
    text(c, 'semi', 28, f'Insight {n} of 3', x, y - 50, GOLD, out(u))
    text(c, 'serif', size, l1, x, y + 26, TEXT, 1, reveal=prog(t, t0 + .08, t0 + .75))
    text(c, 'serif', size, l2, x, y + 102, TEXT, 1, reveal=prog(t, t0 + .24, t0 + .95))


def headline(c, t, t0, s, x=140, y=236):
    text(c, 'serif', 78, s, x, y, TEXT, 1, reveal=prog(t, t0, t0 + .8))


DOCS = (('Bank statement', 330, 640, -.10, STATEMENTS - .75, 'Statement'), ('Business ledger', 700, 660, .07, STATEMENTS - .42, 'Ledger'),
        ('Tax return', 420, 660, .03, TAX - .12, 'Tax return'), ('Cash App history', 610, 650, -.05, TAX + .28, 'Cash App'),
        ('Financial affidavit', 515, 640, .02, AFFID - .1, 'Affidavit'))
ROWS = (('Jan 12', 'Payroll deposit', '$4,166.00', 0), ('Jan 19', 'Cash App transfer in', '$1,250.00', 3), ('Feb 02', 'Mortgage payment', '−$2,840.00', 0),
        ('Feb 11', 'Client payment', '$6,400.00', 1), ('Mar 03', 'Equipment lease', '−$1,120.00', 1), ('Mar 14', 'Transfer to 4471', '−$18,500.00', 0),
        ('Annual', 'Reported income', '$100,000.00', 4))


def sheet(c, title, x, y, r, scan=None):
    c.save(); c.translate(x, y); c.rotate(r)
    soft_shadow(c, -175, -230, 350, 460, 6, .3)
    rrect(c, -175, -230, 350, 460, 5); c.set_source(lin(0, -230, 0, 230, (0, '#F6F2FD', 1), (1, '#DCD3F0', 1))); c.fill()
    text(c, 'serif', 40, title, -145, -172, INK)
    c.rectangle(-145, -152, 290, 2); fill(c, PURPLE, .6)
    rnd = random.Random(title)
    for i in range(11):
        yy = -120 + i * 29; tail = rnd.uniform(46, 70)
        c.rectangle(-145, yy, 44, 8); c.rectangle(-88, yy, rnd.uniform(60, 130), 8); c.rectangle(145 - tail, yy, tail, 8)
        fill(c, INK, .24)
        if scan is not None and scan * 460 - 230 > yy:
            c.rectangle(-150, yy - 7, 300, 22); fill(c, BRIGHT, .14)
    c.restore()


def s_docs(c, g, t):
    headline(c, t, 5.35, 'Years of paperwork. One clear record.')
    for title, x, y, r, t0, _ in DOCS:
        u = prog(t, t0 - .4, t0 + .15)
        if u <= 0: continue
        e = out(u); sc = prog(t, t0 + .1, t0 + .62)
        px, py, pr = lerp(x - 500, x, e), lerp(y + 620, y, e), lerp(r - .6, r, e)
        sheet(c, title, px, py, pr, sc)
        if 0 < sc < 1:
            yy = -230 + sc * 460
            with shift((c, g), px, py, 1, 1, pr):
                c.rectangle(-190, yy - 2, 380, 4); fill(c, GOLD); g.rectangle(-190, yy - 8, 380, 16); fill(g, GOLD, .9)
    u = seg(t, 5.55, 6.2, expo)
    if u <= 0: return
    x, y, w, h = 1000, 322, 780, 620
    with shift((c, g), 0, (1 - u) * 60):
        soft_shadow(c, x, y, w, h, 18, .4 * u)
        rrect(c, x, y, w, h, 18); fill(c, CARD, u); rrect(c, x, y, w, h, 18); stroke(c, PURPLE, 1.5, .5 * u)
        text(c, 'semi', 30, 'Transactions', x + 36, y + 58, TEXT, u)
        n = int(1284 * io(prog(t, STATEMENTS - .4, AFFID + .55)))
        text(c, 'med', 30, f'{n:,} extracted', x + w - 36, y + 58, GOLD, u, 1, feats=TN)
        c.rectangle(x + 36, y + 84, w - 72, 1.5); fill(c, PURPLE, .5 * u)
    for i, (d, desc, amt, doc) in enumerate(ROWS):
        t0 = max(lerp(STATEMENTS - .2, AFFID + .2, i / 6), DOCS[doc][4] + .5)
        q = prog(t, t0 - .38, t0)
        if q <= 0: continue
        ry = y + 132 + i * 68
        if q < 1:                                   # the fact flies from its page to its row
            e = io(q); sx, sy = DOCS[doc][1] + 60, DOCS[doc][2] - 60
            bx, by = lerp(sx, x + 150, e), lerp(sy, ry - 8, e) - 130 * math.sin(math.pi * e)
            rrect(c, bx - 60, by - 7, 120, 14, 7); fill(c, GOLD); rrect(g, bx - 70, by - 12, 140, 24, 10); fill(g, GOLD, .9)
            continue
        a = seg(t, t0, t0 + .25); hot = i == 5
        if hot:
            rrect(c, x + 18, ry - 40, w - 36, 60, 10); fill(c, GOLD, .13 * a)
        flash = 1 - prog(t, t0, t0 + .4)
        if flash > 0: rrect(g, x + 18, ry - 40, w - 36, 60, 10); fill(g, BRIGHT, .4 * flash)
        text(c, 'reg', 27, d, x + 36, ry, MUTED, a, feats=TN); text(c, 'med', 27, desc, x + 150, ry, GOLD if hot else TEXT, a)
        text(c, 'reg', 23, DOCS[doc][5], x + 440, ry, MUTED, a)
        text(c, 'med', 27, amt, x + w - 36, ry, GOLD if hot else TEXT, a, 1, feats=TN)


K = 2.3                                             # chart pixels per $1,000
BASE = 900


def column(c, x, w, top_px, full_px, light, dark):
    c.rectangle(x, BASE - top_px, w, top_px); c.set_source(lin(0, BASE - full_px, 0, BASE, (0, light, 1), (1, dark, 1))); c.fill()


def s_income(c, g, t):
    headline(c, t, 9.0, 'Does the income match the records?')
    bx, dx, bw = 200, 500, 170
    # reported
    u = seg(t, K100 - .15, K100 + .75, io); h = 100 * K * u
    if u > 0:
        column(c, bx, bw, h, 100 * K, '#CFC0F5', '#9F8AD6')
        text(c, 'semi', 40, f'${round(100 * u)},000', bx + bw / 2, BASE - h - 22, TEXT, 1, .5, feats=TN)
    text(c, 'med', 30, 'Reported', bx + bw / 2, BASE + 50, TEXT, seg(t, REPORTED, REPORTED + .4), .5)
    # deposits: 245 rises, 55 of transfers and 30 of loans peel away, 160 stays
    text(c, 'med', 30, 'Deposits', dx + bw / 2, BASE + 50, TEXT, seg(t, DEPOSITS - .1, DEPOSITS + .3), .5)
    u = seg(t, DEPOSITS - .1, DEPOSITS + .55, io); top = 245 * u
    gold = seg(t, THATS, THATS + .5)
    if u > 0:
        core = min(160, top) * K
        column(c, dx, bw, core, 160 * K, '#9C5BFF', '#6A2BD9')
        for lo, hi, t1, lab, amt, yy in ((190, 245, K160 - .28, 'Own transfers', '−$55,000', 430), (160, 190, K160 + .02, 'Loans, refunds', '−$30,000', 545)):
            if top <= lo: continue
            v = io(prog(t, t1, t1 + .55)); hh = (min(top, hi) - lo) * K - 3
            x = lerp(dx, 716, v); y = lerp(BASE - lo * K - hh, yy - hh / 2, v); ww = lerp(bw, 26, v)
            c.rectangle(x, y, ww, hh); fill(c, mix(PURPLE, '#6B5A94', v))
            text(c, 'med', 27, amt, 762, yy, TEXT, v, feats=TN); text(c, 'reg', 24, lab, 762, yy + 33, MUTED, v)
        val = 245 * u if t < K160 - .28 else lerp(245, 160, io(prog(t, K160 - .28, K160 + .57)))
        text(c, 'semi', 40, f'${round(val)},000', dx + bw / 2, BASE - val * K - 22, TEXT, 1, .5, feats=TN)
    if gold > 0:
        hh = 60 * K * gold
        c.rectangle(dx, BASE - 100 * K - hh, bw, hh); fill(c, GOLD); g.rectangle(dx, BASE - 100 * K - hh, bw, hh); fill(g, GOLD, .5)
        c.new_path(); c.move_to(bx + bw, BASE - 100 * K); c.line_to(lerp(bx + bw, dx, gold), BASE - 100 * K); stroke(c, GOLD, 3, 1, [2, 10])
    # source documents, so every number has a page behind it
    for i, (t0, ttl, sub, amt) in enumerate(((REPORTED + .1, 'Financial affidavit', 'Page 2, annual income', '$100,000'), (DEPOSITS, 'Bank and Cash App records', '12 months, all deposits', '$245,000'))):
        v = seg(t, t0, t0 + .5, expo)
        if v <= 0: continue
        x, y = 1060 + (1 - v) * 90, 306 + i * 120
        rrect(c, x, y, 720, 104, 14); fill(c, CARD, v); rrect(c, x, y, 720, 104, 14); stroke(c, PURPLE, 1.5, .5 * v)
        rrect(c, x + 26, y + 22, 44, 60, 4); fill(c, PAPER, v)
        for j in range(4): c.rectangle(x + 33, y + 34 + j * 11, 30 - 6 * (j % 2), 4); fill(c, INK, .4 * v)
        text(c, 'med', 30, ttl, x + 96, y + 46, TEXT, v); text(c, 'reg', 24, sub, x + 96, y + 80, MUTED, v)
        text(c, 'semi', 32, amt, x + 690, y + 63, TEXT, v, 1, feats=TN)
    # the question, waiting for its answer
    v = seg(t, 9.9, 10.5) * (1 - seg(t, THATS + .3, THATS + .9))
    text(c, 'med', 30, 'Difference to reconcile', 1060, 578, MUTED, seg(t, 9.9, 10.5))
    c.rectangle(1060, 767, 720, 2); fill(c, BRIGHT, .45 * v)
    text(c, 'serif', 172, '$', 1060, 731, DIM, v)
    u = prog(t, THATS + .1, K60 + .35)
    if u > 0:
        n = round(60 * io(u)); a = out(prog(t, THATS + .1, THATS + .5))
        pop = 1 + .05 * math.sin(math.pi * prog(t, K60 + .2, K60 + .7))
        with shift((c, g), 1420, 731, pop):
            text(c, 'serif', 172, f'${n},000', -360, 0, GOLD, a, feats=TN)
            text(g, 'serif', 172, f'${n},000', -360, 0, GOLD, .30 * a, feats=TN)
    insight(c, g, t, K60 - .25, 1, 'The numbers don’t', 'always match.', 1094, 888)


def node(c, g, t, t0, x, y, ttl, sub, ghost=False):
    u = prog(t, t0, t0 + .45)
    if u <= 0: return
    e = back(u); w, h = 400, 128
    with shift((c, g), x, y, .7 + .3 * e):
        rrect(g, -w / 2, -h / 2, w, h, 16); cut_glow(g, u)
        rrect(c, -w / 2, -h / 2, w, h, 16)
        if ghost:
            fill(c, '#241505'); rrect(c, -w / 2, -h / 2, w, h, 16); stroke(c, GOLD, 3, u, [3, 11])
            rrect(g, -w / 2, -h / 2, w, h, 16); stroke(g, GOLD, 14, (.35 + .25 * math.sin((t - t0) * 6)) * u)
        else:
            fill(c, CARD); rrect(c, -w / 2, -h / 2, w, h, 16); stroke(c, PURPLE, 2, .8 * u)
        text(c, 'med', 32, ttl, 0, -8, GOLD if ghost else TEXT, u, .5); text(c, 'reg', 26, sub, 0, 34, TEXT if ghost else MUTED, u, .5)


NODE_Y = 420
REQ = ('To produce:', 'All statements for account ending 4471', 'January 2023 to present')


def s_trace(c, g, t):
    headline(c, t, 16.6, 'Follow every transfer.')
    node(c, g, t, TRANSFER + .05, 340, NODE_Y, 'Joint checking', 'Ending 2210')
    node(c, g, t, TRANSFER + .5, 960, NODE_Y, 'Business account', 'Ending 7304')
    node(c, g, t, ACCOUNT + .25, 1580, NODE_Y, 'Ending 4471', 'Not in the disclosures', True)
    for x, t0 in ((650, TRANSFER + .35), (1270, ACCOUNT + .15)):
        text(c, 'med', 27, '$18,500', x, NODE_Y - 24, GOLD, seg(t, t0, t0 + .3), .5, feats=TN)
    insight(c, g, t, NEVER, 2, 'A missing account', 'can still leave a trail.', 174, 720)
    # the discovery request writes itself
    if t <= DRAFTS - .15: return
    u = seg(t, DRAFTS - .15, DRAFTS + .45, back)
    x, y, w, h = 1080, 580, 700, 400
    with shift((c, g), 0, (1 - u) * 520):
        soft_shadow(c, x, y, w, h, 6, .4)
        rrect(c, x, y, w, h, 6); c.set_source(lin(0, y, 0, y + h, (0, '#F6F2FD', 1), (1, '#DCD3F0', 1))); c.fill()
        text(c, 'serif', 50, 'Discovery request', x + 44, y + 76, INK)
        c.rectangle(x + 44, y + 100, w - 88, 2); fill(c, PURPLE, .6)
        left = prog(t, DRAFTS + .1, REQUEST + .35) * sum(map(len, REQ))
        for i, s in enumerate(REQ):
            n = int(clamp(left, 0, len(s))); left -= len(s)
            text(c, 'semi' if i == 1 else 'reg', 30, s[:n], x + 44, y + 156 + i * 46, INK)
        if t > REQUEST + .3:
            with shift((c, g), x + 142, y + 338, max(.01, seg(t, REQUEST + .3, REQUEST + .6, back))):
                rrect(c, -98, -28, 196, 56, 28); fill(c, PURPLE)
                c.new_path(); c.move_to(-68, 0); c.line_to(-60, 9); c.line_to(-44, -9); stroke(c, '#FFFFFF', 4.5)
                text(c, 'semi', 27, 'Drafted', -28, 10, '#FFFFFF')


KS = .95


def s_settle(c, g, t):
    headline(c, t, 20.55, 'What does 50/50 leave you with?')
    bw = 236
    for name, x, debt in (('You', 190, 200), ('Spouse', 556, 60)):
        u = seg(t, FIFTY - .1, FIFTY + .5, io); full = 450 * KS * u; mid = x + bw / 2
        if u <= 0: continue
        v = io(prog(t, DEBT - .1, DEBT + .5))
        column(c, x, bw, full, 450 * KS, '#9C5BFF', '#6A2BD9')
        if v > 0:                                    # debt eats the column from the top
            dh = debt * KS * v; y0 = BASE - full
            c.rectangle(x - 1, y0 - 1, bw + 2, dh); fill(c, '#120825')
            c.save(); c.rectangle(x, y0, bw, dh); c.clip(); c.new_path()
            for k in range(-30, 40): c.move_to(x + k * 16, y0 + dh); c.line_to(x + k * 16 + dh, y0)
            stroke(c, MUTED, 2, .22); c.restore()
            c.rectangle(x, y0, bw, dh); stroke(c, MUTED, 2, .8)
            if debt > 100:
                text(c, 'med', 28, 'Debt', mid, y0 + dh / 2 - 8, TEXT, v, .5); text(c, 'med', 28, f'−${debt},000', mid, y0 + dh / 2 + 28, TEXT, v, .5)
            else:
                text(c, 'med', 28, f'−${debt},000', mid, y0 + dh / 2 + 10, TEXT, v, .5)
        val = round(450 * u - debt * v)
        text(c, 'semi', 44, f'${val},000', mid, BASE - 40, '#FFFFFF', prog(u, .4, .8), .5, feats=TN)
        text(c, 'med', 30, name, mid, BASE + 50, TEXT, u, .5)
    insight(c, g, t, LEAVES, 3, 'An equal split can look', 'different after debt.', 1034, 410)
    u = seg(t, DEBT + .1, DEBT + .6, expo)
    if u > 0:
        x, y, w, h = 1000, 640, 780, 240
        with shift((c, g), 0, (1 - u) * 50):
            rrect(c, x, y, w, h, 18); fill(c, CARD, u); rrect(c, x, y, w, h, 18); stroke(c, PURPLE, 1.5, .5 * u)
            text(c, 'med', 30, 'Difference in net allocation', x + 40, y + 78, TEXT, u); text(c, 'semi', 36, '$140,000', x + w - 40, y + 80, TEXT, u, 1, feats=TN)
            c.rectangle(x + 40, y + 118, w - 80, 1.5); fill(c, PURPLE, .5 * u)
            text(c, 'med', 30, 'Equalization payment to model', x + 40, y + 182, TEXT, u); text(c, 'semi', 36, '$70,000', x + w - 40, y + 184, GOLD, u, 1, feats=TN)


# ---------- the gold thread: one line through the whole investigation ----------
def _thread():
    X1, X2, X3 = STEP, 2 * STEP, 3 * STEP
    P = [(1780, 774), (X1 + 130, BASE + 2), (X1 + 760, BASE + 2), (X1 + 1060, 768), (X1 + 1780, 768),
         (X2 + 140, NODE_Y), (X2 + 760, NODE_Y), (X2 + 1368, NODE_Y), (X2 + 1780, NODE_Y), (X3 + 150, BASE + 2), (X3 + 830, BASE + 2)]
    pts = [P[0]]
    for a, b in zip(P, P[1:]):
        d = (b[0] - a[0]) * .5
        for i in range(1, 49):
            u = i / 48; v = 1 - u
            pts.append((v ** 3 * a[0] + 3 * v * v * u * (a[0] + d) + 3 * v * u * u * (b[0] - d) + u ** 3 * b[0],
                        v ** 3 * a[1] + 3 * v * v * u * a[1] + 3 * v * u * u * b[1] + u ** 3 * b[1]))
    A = np.array(pts); L = np.r_[0, np.cumsum(np.hypot(*np.diff(A, axis=0).T))]
    return A, L, L[::48]


TH, TL, TM = _thread()
TK = ((8.35, 0), (9.35, 1), (10.0, 2), (THATS + .1, 2), (THATS + .55, 3), (THATS + 1.0, 4), (16.2, 4), (16.95, 5), (17.15, 6),
      (ACCOUNT - .1, 6), (ACCOUNT + .4, 7), (20.05, 7), (20.4, 8), (21.0, 9), (21.5, 10))


def thread(c, g, t):
    if t < TK[0][0]: return
    ln = TM[-1]
    for (t0, a), (t1, b) in zip(TK, TK[1:]):
        if t <= t1:
            ln = lerp(TM[a], TM[b], io(prog(t, t0, t1))); break
    n = max(1, min(int(np.searchsorted(TL, ln)), len(TL) - 1))
    hx, hy = TH[n - 1] + (TH[n] - TH[n - 1]) * clamp((ln - TL[n - 1]) / max(1e-6, TL[n] - TL[n - 1]))
    for q, w, a in ((c, 5, 1), (g, 12, .5)):
        q.new_path(); q.move_to(*TH[0])
        for p in TH[1:n]: q.line_to(*p)
        q.line_to(hx, hy); stroke(q, GOLD, w, a)
    c.new_path(); c.arc(hx, hy, 9, 0, 7); fill(c, '#FFF3D0'); g.new_path(); g.arc(hx, hy, 24, 0, 7); fill(g, GOLD, 1)


FEATURES = (('Document analysis', 5.0), ('Income reconciliation', 9.0), ('Tracing and discovery', 16.65), ('Settlement modeling', 20.55))


def chrome(c, t):
    """Top rail: which part of Thrive is working right now."""
    c.save(); c.translate(140, 62); c.scale(1.7, 1.7); c.translate(0, -17.3); play(c, SNOW); fill(c, '#FFFFFF'); play(c, BIRD); fill(c, BRIGHT); c.restore()
    x = 280
    for i, (s, t0) in enumerate(FEATURES):
        on = seg(t, t0, t0 + .35) * (1 - (seg(t, FEATURES[i + 1][1], FEATURES[i + 1][1] + .35) if i < 3 else 0))
        w = tw('med', 27, s)
        text(c, 'med', 27, s, x, 88, mix('#8E7DB6', '#FFFFFF', on))
        c.rectangle(x, 106, w * seg(t, t0, t0 + .6, io), 3); fill(c, GOLD, on)
        x += w + 62
    text(c, 'reg', 24, 'Illustrative data', 1780, 88, MUTED, 1, 1)


SCENES = (s_docs, s_income, s_trace, s_settle)


def world(c, g, t):
    c.rectangle(0, 0, W, H); c.set_source(lin(0, 0, 0, H, (0, '#0C0619', 1), (1, '#150A2D', 1))); c.fill()
    pos = sum(io(prog(t, a, b)) for a, b in MOVES); cx = pos * STEP
    c.rectangle(0, 0, W, H); c.set_source(rad(W * (.72 + .1 * math.sin(t * .4)), 620, 1000, (0, PURPLE, .26), (1, PURPLE, 0))); c.fill()
    for i in range(16):                               # faint ledger ruling, parallax columns
        c.rectangle(0, 160 + i * 62, W, 1); fill(c, BRIGHT, .05)
    for i in range(7):
        c.rectangle((i * 420 - cx * .35) % 2940 - 420, 160, 1, H); fill(c, BRIGHT, .06)
    with shift((c, g), -cx):
        thread(c, g, t)
        for i, s in enumerate(SCENES):
            if abs(i - pos) < .999:
                with shift((c, g), i * STEP): s(c, g, t)
    chrome(c, t)
    a = 1 - prog(t, 5.0, 5.4)                         # the app's own splash, seen on the laptop
    if a > 0:
        c.rectangle(0, 0, W, H); fill(c, '#150A2D', a)
        c.rectangle(0, 0, W, H); c.set_source(rad(960, 540, 900, (0, PURPLE, .5 * a), (1, PURPLE, 0))); c.fill()
        c.save(); c.translate(960, 420); c.scale(11, 11); c.translate(-24, -27); play(c, SNOW); fill(c, '#FFFFFF', a); play(c, BIRD); fill(c, BRIGHT, a); c.restore()
        wordmark(c, 960, 690, 120, a)


# =====================================================================  opening title and closing summary
def opening(c, g, t):
    a = 1 - prog(t, 2.25, 2.75)
    if a <= 0: return
    c.rectangle(0, 0, W, H); c.set_source(lin(0, 0, 0, 640, (0, '#0A0514', .55 * a), (1, '#0A0514', 0))); c.fill()
    up = 30 * io(prog(t, 2.2, 2.75))
    text(c, 'med', 34, 'Thrive Financial presents', W / 2, 176 - up, TEXT, a * seg(t, .15, .6), .5)
    u = prog(t, .3, 1.15)
    text(c, 'serif', 168, 'The $60,000 question', W / 2, 336 - up, '#FFFFFF', a, .5, reveal=u)
    text(g, 'serif', 168, 'The $60,000 question', W / 2, 336 - up, BRIGHT, .45 * a * u, .5)


def wordmark(c, x, y, size, a):
    """'thrive financial' set as in the logo, with violet dots on each i."""
    s = 'thr\u0131ve f\u0131nanc\u0131al'
    text(c, 'mark', size, s, x, y, '#FFFFFF', a, .5)
    x0 = x - tw('mark', size, s) / 2
    for i, ch in enumerate(s):
        if ch == '\u0131':
            mid = x0 + (tw('mark', size, s[:i]) + tw('mark', size, s[:i + 1])) / 2
            c.new_path(); c.arc(mid, y - size * .69, size * .085, 0, 7); fill(c, BRIGHT, a)


LINES = (('Know what you have.', KNOW), ('Find what’s missing.', FIND), ('Understand what’s at stake.', UNDERSTAND))


def closing(c, g, t):
    z, cx, cy = room_cam(t); e = io(prog(t, 24.95, 26.25))
    if e > 0:
        g.rectangle(0, 0, W, H); cut_glow(g, e)         # the room dissolves, the mountain stays
        c.rectangle(0, 0, W, H); c.set_source(lin(0, 0, 0, H, (0, '#0E061F', e), (.62, '#271152', e), (1, '#12082A', e))); c.fill()
        c.rectangle(0, 0, W, H); c.set_source(rad(1400, 520, 760, (0, '#F3BC63', .30 * e), (.45, '#B9608F', .16 * e), (1, PURPLE, 0))); c.fill()
        with shift((c, g), W / 2 - cx * z, H / 2 - cy * z, z):
            mountain(c, 1, body=0, snow=None if t < 25.4 else mix('#F7D3C0', '#FFFFFF', prog(t, 25.4, 26.6)))
            if t > 25.2:
                f = io(prog(t, 25.2, 27.0))
                bird(c, lerp(-46, 0, f), lerp(-9, 0, f) + 1.6 * math.sin(f * 9) * (1 - f), lerp(1 + .75 * math.sin(t * 15), 1, io(prog(t, 26.5, 27.1))))
    s = seg(t, KNOW - .3, KNOW + .2) * (1 - e)        # scrim so the lines hold over the room
    c.rectangle(0, 0, W, H); c.set_source(lin(0, 0, 1250, 0, (0, '#0A0514', .88 * s), (.7, '#0A0514', .6 * s), (1, '#0A0514', 0))); c.fill()
    for i, (line, t0) in enumerate(LINES):
        text(c, 'serif', 84, line, 140, 440 + i * 116, TEXT, 1, reveal=prog(t, t0 - .08, t0 + .7))
    u = prog(t, 26.75, 27.35)
    if u > 0:
        wordmark(c, 1400, 636, 66, out(u))
        text(c, 'reg', 32, 'Financial transparency for divorce', 1400, 700, TEXT, seg(t, 27.0, 27.5), .5)
    v = prog(t, 27.45, 27.95)
    if v > 0:
        with shift((c, g), 1400, 806, .85 + .15 * back(v)):
            rrect(c, -230, -43, 460, 86, 16); c.set_source(lin(-230, 0, 230, 0, (0, GOLD, v), (1, '#D9A53F', v))); c.fill()
            rrect(g, -230, -43, 460, 86, 16); fill(g, GOLD, .28 * v)
            text(c, 'semi', 35, 'thrivefinancial.app', 0, 12, BG, v, .5)
        text(c, 'reg', 25, 'Illustrative data. Thrive Financial is financial analysis software, not legal advice.', 140, 990, MUTED, v)


# =====================================================================  frames
def in_room(t):
    return t < PUSH_IN[1] or t >= PULL_OUT[0]


def draw(t):
    f = Frame(); c, g = f.c, f.gc
    if in_room(t):
        z, cx, cy = room_cam(t)
        with shift((c, g), W / 2 - cx * z, H / 2 - cy * z, z):
            room(c, g, t, 0.0 if t < 10 else 1.0, lambda a, b: world(a, b, t))
        (opening if t < 10 else closing)(c, g, t)
    else:
        world(c, g, t)
    return f.array() * seg(t, 0, .45)


def speed(t):
    """Screen pixels per frame, to decide where motion blur is worth paying for."""
    d = 1 / FPS
    if in_room(t) and in_room(t + d):
        a, b = room_cam(t), room_cam(t + d)
        return abs(b[0] / a[0] - 1) * 900 + math.hypot(b[1] - a[1], b[2] - a[2]) * a[0]
    p = lambda q: sum(io(prog(q, *m)) for m in MOVES) * STEP
    return abs(p(t + d) - p(t))


NOISE = [np.random.default_rng(i).normal(0, 1.35, (H, W, 1)).astype(np.float32) for i in range(6)]
VIG = 1 - .22 * np.clip(np.hypot(*np.meshgrid(np.linspace(-1, 1, W), np.linspace(-1, 1, H))) - .62, 0, 1)[:, :, None].astype(np.float32)


def frame(i):
    t = i / FPS; n = int(clamp(speed(t) / 5, 1, 18))   # 180 degree shutter on fast camera moves
    a = sum(draw(t + .5 / FPS * j / n) for j in range(n)) / n
    return np.clip(a * VIG + NOISE[i % 6] + .5, 0, 255).astype(np.uint8)


def frame_bytes(i):
    return frame(i).tobytes()


if __name__ == '__main__':
    if sys.argv[1] == 'still':
        from PIL import Image
        for s, p in zip(sys.argv[2::2], sys.argv[3::2]):
            Image.fromarray(frame(round(float(s) * FPS))[:, :, ::-1]).save(p)
    else:
        ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                               '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p',
                               '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', sys.argv[2]], stdin=subprocess.PIPE)
        with Pool() as p:
            for b in p.imap(frame_bytes, range(FPS * DUR), chunksize=4):
                ff.stdin.write(b)
        ff.stdin.close(); sys.exit(ff.wait())
