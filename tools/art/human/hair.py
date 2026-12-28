"""Sáu mái tóc của học sinh người thật -> real_hair.glb.  python hair.py [kiểu...]

short_m mái rũ hai tầng   long_m  rẽ ngôi giữa   pony_m  cạo hai bên, buộc nửa đầu
short_f ngang cằm mái thưa   long_f  dài thẳng   pony_f  đuôi ngựa cao
"""
import os, sys; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from groom import *
from pack import write_glb
from paths import SITE

EL = [-90, -40, -20, -8, 4, 16, 28, 40, 55, 72, 90]
def away(s, W):
    """Tóc mọc toả ra từ xoáy."""
    w = dirs(*map(float, W))
    def f(p): q = nz(p - s.C); return nz(q * (q @ w)[:, None] - w)
    return f
def toward(at): return lambda p: nz(np.asarray(at) - p)
def mixv(*pairs): return nz(sum(np.asarray(w)[..., None] * v if np.ndim(w) else w * v for w, v in pairs))
R_ = lambda a, b, v: ramp(a, b, v)
def under(k, p, W, near=.88, far=.42):
    """Chân tóc nằm sâu đến đâu: sát xoáy thì nổi, càng xa xoáy càng chui dưới lớp trên."""
    a = np.degrees(np.arccos(np.clip(nz(p - k.C) @ dirs(*map(float, W)), -1, 1))); return near + (far - near) * R_(14, 40, a)

def short_m(k):
    """Mái rũ: tóc trên dài phủ xuống gần mày, hơi lệch một bên; hai bên và gáy cắt ngắn ôm đầu."""
    G = Groom(k, 11); e = k.p.eye; W = (172, 62); grow = away(k, W); yb = e[1]
    thick = table([(0, [.004, .004, .006, .009, .0115, .0150, .0205, .0245, .0265, .0255, .0235]), (45, [.004, .004, .006, .009, .0110, .0145, .0200, .0240, .0260, .0255, .0235]), (75, [.003, .003, .003, .0040, .0065, .0100, .0155, .0210, .0245, .0250, .0235]), (100, [.003, .003, .0035, .0050, .0075, .0115, .0165, .0210, .0240, .0245, .0235]), (140, [.003, .0035, .0065, .0105, .0145, .0180, .0210, .0225, .0238, .0240, .0235]), (180, [.003, .0035, .0070, .0115, .0155, .0190, .0215, .0228, .0236, .0238, .0235])], EL)
    # tầng dưới: ngắn, xuôi xuống và ra sau
    def low_flow(p, az, el, t): back = np.clip((np.abs(az) - 70) / 60, 0, 1); return mixv((1 - .6 * back, grow(p)), (.75, np.array([0, -1., 0]) + 0 * p), (.35 * (1 - back), np.array([0, 0, -1.]) + 0 * p))
    never = lambda p, az, el: np.zeros(len(p), bool)
    for lam, gap, L, cols, w in ((.45, .0100, .026, (1, 1, 2), .0150), (.80, .0095, .028, (1, 2, 2), .0140), (1., .0110, .030, (2, 2, 3), .0130)):
        r = G.roots(lambda az, el: (el < 34) & (np.abs(az) > 48), gap); az, el = k.azel(r); G.many(G.comb(r, low_flow, L * G.rng.uniform(.85, 1.2, len(r)) * np.interp(el, [-40, -28, -14, 10], [.42, .60, .85, 1.]), lam, thick, never, start=.12, rise=.6, base=.40), w, cols, lam)
    # tầng trên: từ xoáy ra trước, trùm hai bên
    def top_flow(p, az, el, t):
        front = R_(75, 35, np.abs(az)); low = R_(34, 12, el); return mixv((1., grow(p)), (.30 * front * (1 - low), np.array([-1., 0, 0]) + 0 * p), (.55 * low, np.array([0, -1., 0]) + 0 * p), (-.16 * front * low * np.sign(p[:, 0]) * (np.abs(p[:, 0]) > .03), np.array([1., 0, 0]) + 0 * p))
    jag = lambda p: .0045 * np.sin(p[:, 0] * 190 + 1.3) + .0025 * np.sin(p[:, 0] * 430)
    def cut(p, az, el): a = np.abs(az); return p[:, 1] < np.interp(a, [0, 25, 45, 58, 72, 84, 100, 120, 150, 180], [yb + .0160, yb + .0140, yb + .0110, yb + .0020, yb - .0050, yb + .0130, yb + .0110, yb - .006, yb - .022, yb - .026]) + jag(p)
    free = lambda p, az, el: R_(24, 10, el) * R_(80, 55, np.abs(az))
    for lam, gap, cols, w, L, size, pull in ((.50, .0145, (0, 1, 1), .0200, .088, .020, .25), (.74, .0135, (1, 1, 2), .0190, .092, .018, .35), (.90, .0125, (1, 2, 3), .0175, .094, .017, .45), (1.0, .0130, (2, 3, 4), .0160, .092, .019, .55)):
        r = G.roots(lambda az, el: el > 24, gap); az, el = k.azel(r); lines = G.comb(r, top_flow, L * G.rng.uniform(.82, 1.1, len(r)), lam * G.rng.uniform(.92, 1.05, len(r)), thick, cut, free=free, sag=.25, start=.05, rise=.22, base=under(k, r, W), wave=.05, tip=.88); G.many(G.lock(lines, size, pull, least=.026), w, cols, np.clip(lam, 0, 1))
    r = G.roots(lambda az, el: (el > 34) & (el < 62) & (np.abs(az) < 72), .0095); az, el = k.azel(r); G.many(G.comb(r, top_flow, .064 * G.rng.uniform(.85, 1.12, len(r)), .66, thick, cut, free=free, sag=.25, start=.05, rise=.3, base=.5, wave=.05, tip=.9), .0170, (1, 1, 2), .66)
    r = G.roots(lambda az, el: el > 30, .030); G.many(G.lock(G.comb(r, top_flow, .085, 1.05, thick, cut, free=free, sag=.2, start=.15, base=.8, wave=.12), .01, 0, least=.03), .017, (5,), 1.)
    G.lining(W, thick, part=.84, edge=.6); return G, thick

DOWN, FORE = np.array([0, -1., 0]), np.array([0, 0, 1.])
def vec(v, p): return np.asarray(v, float) + 0 * p
def outward(p): q = p * [1, 0, 1.] + [0, 0, .010]; return nz(q)

def long_m(k):
    """Rẽ ngôi giữa: mái chia hai bên như rèm, rủ tới gò má, hai bên phủ nửa tai, gáy tỉa ôm cổ."""
    G = Groom(k, 23); e = k.p.eye; W = (180, 66); yb = e[1]; grow = away(k, W)
    thick = table([(0, [.004, .004, .008, .014, .019, .024, .0275, .0275, .0260, .0250, .0235]), (30, [.004, .004, .008, .014, .019, .024, .0275, .0285, .0270, .0255, .0235]), (60, [.004, .004, .006, .011, .016, .021, .0250, .0275, .0275, .0260, .0235]), (90, [.004, .004, .006, .010, .0135, .0175, .0215, .0245, .0260, .0255, .0235]), (140, [.004, .006, .010, .0145, .0175, .0200, .0220, .0235, .0245, .0245, .0235]), (180, [.004, .007, .0115, .0155, .0185, .0205, .0220, .0232, .0240, .0240, .0235])], EL)
    def flow_of(sg, seam):
        def flow(p, az, el, t):
            a = np.abs(az); front = R_(105, 60, a); low = R_(40, 8, el); curl = np.clip(t * 2.2 - 1.2, 0, 1) * front
            return mixv((1 - .75 * front, grow(p)), (front * (1.15 - .75 * low), np.stack([sg, 0 * sg, 0 * sg], 1)), (.18 + 1.1 * low, vec(DOWN, p)), (front * (.42 * (1 - low) - .35 * curl), vec(FORE, p)), (.45 * low * (1 - front), nz(-outward(p) * [1, 0, .3]) * .6 + vec([0, 0, -.2], p)))
        return flow
    def cut(p, az, el): a = np.abs(az); return p[:, 1] < np.interp(a, [0, 20, 42, 60, 72, 88, 104, 125, 150, 180], [yb - .006, yb - .012, yb - .024, yb - .030, yb - .022, yb + .001, yb - .006, yb - .030, yb - .050, yb - .056]) + .0045 * np.sin(p[:, 0] * 210 + p[:, 2] * 160) + .003 * np.sin(az * .31)
    free = lambda p, az, el: np.maximum(R_(26, 8, el) * R_(85, 58, np.abs(az)), R_(-14, -26, el) * R_(100, 130, np.abs(az)) * .6)
    never = lambda p, az, el: np.zeros(len(p), bool)
    def low_flow(p, az, el, t): return mixv((.4, grow(p)), (1., vec(DOWN, p)), (.35, vec([0, 0, -1.], p) * R_(120, 70, np.abs(az))[:, None]))
    for lam, gap, L, cols, w in ((.40, .0105, .034, (1, 1, 2), .0155), (.70, .0105, .040, (1, 2, 2), .0150)):
        r = G.roots(lambda az, el: (el < 26) & (np.abs(az) > 56), gap); az, el = k.azel(r); G.many(G.comb(r, low_flow, L * G.rng.uniform(.85, 1.15, len(r)) * np.interp(el, [-40, -28, -14, 10], [.55, .75, 1., 1.1]), lam, thick, cut, start=.1, rise=.5, base=.4), w, cols, lam)
    for lam, gap, cols, w, size, pull in ((.45, .0135, (0, 1, 1), .0200, .020, .25), (.70, .0125, (1, 1, 2), .0190, .018, .35), (.88, .0120, (1, 2, 2), .0180, .018, .45), (1.0, .0125, (2, 2, 3), .0165, .020, .55)):
        r = G.roots(lambda az, el: el > 22, gap); az, el = k.azel(r); r = r[~((np.abs(r[:, 0]) < .0028) & (np.abs(az) < 100))]; az, el = k.azel(r); sg = np.where(np.abs(r[:, 0]) < 1e-4, 1., np.sign(r[:, 0])); L = np.interp(np.abs(az), [0, 60, 100, 180], [.128, .118, .100, .100]) * G.rng.uniform(.86, 1.08, len(r)); part = np.exp(-(r[:, 0] / .010) ** 2) * (np.abs(az) < 100)
        lines = G.comb(r, flow_of(sg, part), L, lam * G.rng.uniform(.94, 1.04, len(r)), thick, cut, free=free, sag=.28, start=.10 + .55 * part[:, None] if False else .12, rise=.20, base=np.maximum(under(k, r, W), .50 * part), wave=.06, tip=.92, ears=False); G.many(G.lock(lines, size, pull, least=.028), w, cols, np.clip(lam, 0, 1))
    r = G.roots(lambda az, el: el > 30, .032); sg = np.where(r[:, 0] < 0, -1., 1.); G.many(G.lock(G.comb(r, flow_of(sg, 0), .11, 1.05, thick, cut, free=free, sag=.25, start=.15, base=.7, wave=.12), .01, 0, least=.03), .017, (5,), 1.)
    G.lining(W, lambda az, el: thick(az, el) * (1 - .55 * np.exp(-(np.sin(np.radians(az)) * np.cos(np.radians(el)) / .07) ** 2) * (np.abs(az) < 95)), part=.82, edge=.6); return G, thick

def tail(G, at, axis, L, n, rad, cols, width, bend=2.4, seed=5, tip=.30, lam=(.35, .7, 1.), sway=0.):
    """Đuôi tóc: bó sợi rời dây buộc theo hướng axis rồi rủ xuống; mọi đỉnh theo khớp tóc động."""
    r_ = np.random.default_rng(seed); m = 40; s = np.linspace(0, 1, m); ax = nz(np.asarray(axis, float)); c = [np.asarray(at, float)]; d = ax
    for i in range(1, m): w = np.clip(s[i] * bend, 0, 1); w = w * w * (3 - 2 * w); d = nz(ax * (1 - w) + DOWN * w + np.array([0, 0, sway]) * np.sin(s[i] * 5)); c.append(c[-1] + d * L / (m - 1))
    c = np.array(c); T = nz(np.gradient(c, axis=0)); X = np.tile([1., 0, 0], (m, 1)); Y = nz(np.cross(T, X)); prof = np.interp(s, [0, .05, .18, .45, .75, 1.], [.42, .55, .95, 1.08, .86, tip])
    if G.body is not None:
        for _ in range(12): c = np.where((np.arange(m) > 2)[:, None], G.keep_out(c, np.full(m, rad * .62 + .004), .01), c); c[1:-1] = c[1:-1] * .6 + (c[2:] + c[:-2]) * .2
    tree = cKDTree(c); face = lambda q: nz(q - c[tree.query(q)[1]] + 1e-6)
    for q_, l in enumerate(lam):
        k_ = int(n * (.5 + .5 * l)); th = (np.arange(k_) + r_.uniform(0, 1, k_) * .7) / k_ * 2 * np.pi
        for j in range(k_):
            e = r_.uniform(.80, 1.) if l > .5 else r_.uniform(.9, 1.); q = c + (X * np.cos(th[j]) + Y * np.sin(th[j]) * .82)[:] * (rad * l * prof * (1 + .10 * np.sin(s * 7 + th[j] * 3)))[:, None]; keep = s <= e; G.add(q[keep], width * r_.uniform(.85, 1.15), cols[r_.integers(len(cols))], .35 + .65 * l, bone=1., face=face, taper=.55, v0=max(0., 1 - L * e / G.LONG) if L < G.LONG else 0.)
    return c

def tie_flow(T, lift=.0): return lambda p, az, el, t: nz(T - p + vec([0, lift, 0], p) * (1 - t)[:, None])

def pony_m(k):
    """Cạo hai bên và gáy, tóc trên dài vuốt ngược, buộc nửa đầu."""
    G = Groom(k, 31); e = k.p.eye; at = (180, 40); T = k.on(*at, .010); grow = away(k, (180, 62)); thick = table([(0, [.002, .002, .002, .002, .002, .003, .0060, .0125, .0165, .0160, .0135]), (40, [.002, .002, .002, .002, .002, .003, .0060, .0125, .0165, .0160, .0135]), (70, [.002, .002, .002, .002, .002, .003, .0060, .0120, .0155, .0150, .0135]), (110, [.0025, .0025, .0025, .0025, .003, .0045, .0080, .0120, .0145, .0145, .0135]), (150, [.0025, .0025, .0025, .003, .004, .006, .0090, .0115, .0135, .0138, .0135]), (180, [.0025, .0025, .0025, .003, .004, .007, .0095, .0115, .0130, .0135, .0135])], EL)
    top = lambda az, el: el > np.interp(np.abs(az), [0, 40, 60, 100, 140, 180], [26, 27, 27, 27, 24, 20])
    def cut(p, az, el): return np.linalg.norm(p - T, axis=1) < .0085
    for lam, gap, cols, w in ((.50, .0125, (0, 0, 1), .0170), (.80, .0115, (0, 1, 1), .0155), (1.0, .0120, (1, 1, 2), .0145)):
        r = G.roots(top, gap); d = np.linalg.norm(r - T, axis=1); G.many(G.comb(r, tie_flow(T, .02), d * 1.6 + .01, lam, thick, cut, start=.12, rise=.35, base=.30, turn=.35, wave=.03), w, cols, lam, taper=.42)
    r = G.roots(lambda az, el: top(az, el) & ~top(az, el - 9), .0048, edge=.22); G.many(G.comb(r, tie_flow(T, .02), .034 * G.rng.uniform(.7, 1.2, len(r)), 1., thick, cut, start=.25, rise=.5, base=.05, wave=.05), .0095, (2, 3, 4), .9)      # chân tóc tơi ở viền
    c = tail(G, T + nz(T - k.C) * .004, nz(T - k.C) + [0, .35, 0], .060, 15, .0135, (2, 3, 3), .0125, bend=1.5, tip=.55); G.ribbon(T + nz(T - k.C) * .0035, nz(T - k.C) + [0, .25, 0], .0085, .0030)
    G.lining(at, thick, part=.62, edge=.75, stop=lambda P, az, el: ~top(az, el - 4)); return G, thick

def girl_thick(side=.0150, back=.0185):
    return table([(0, [.004, .006, .010, .013, .0155, .0180, .0205, .0225, .0235, .0230, .0215]), (45, [.004, .008, .012, .0145, .0160, .0175, .0195, .0215, .0230, .0230, .0215]), (75, [.004, .010, .014, side, side, .0160, .0180, .0200, .0220, .0225, .0215]), (100, [.004, .012, .015, side, side, .0160, .0175, .0195, .0215, .0222, .0215]), (140, [.004, .014, back, back, back, .0190, .0200, .0208, .0214, .0217, .0215]), (180, [.004, .015, back, back + .001, back + .0015, .0205, .0212, .0215, .0217, .0217, .0215])], EL)

def fringe(G, k, W, thick, end, wide=46, thin=False, seed=0):
    """Mái: từ đỉnh ra trước, rủ tới ngang mày."""
    e = k.p.eye; grow = away(k, W); f = lambda p, az, el, t: mixv((1. - .5 * R_(40, 15, el), grow(p)), (.75 * R_(40, 12, el), vec(DOWN, p)), (.20 * np.sign(p[:, 0]) * np.clip(np.abs(p[:, 0]) / .03, 0, 1) * R_(30, 10, el), vec([1., 0, 0], p)))
    cut = lambda p, az, el: p[:, 1] < end + .010 * np.clip(np.abs(p[:, 0]) / .045, 0, 1) ** 2 * -1 + .0030 * np.sin(p[:, 0] * 260 + seed) + .002 * np.sin(p[:, 0] * 610); free = lambda p, az, el: R_(30, 12, el)
    rows = ((.50, .0105, (2, 2, 3), .0140, .30), (.75, .0110, (2, 3, 3), .0135, .40), (1., .0125, (3, 3, 4), .0130, .50)) if thin else ((.45, .0110, (1, 1, 2), .0165, .2), (.70, .0105, (1, 2), .0160, .3), (.92, .0110, (2, 2, 3), .0150, .4))
    for lam, gap, cols, w, pull in rows:
        r = G.roots(lambda az, el: (el > 38) & (el < 68) & (np.abs(az) < wide), gap); G.many(G.lock(G.comb(r, f, .082 * G.rng.uniform(.9, 1.1, len(r)), lam, thick, cut, free=free, sag=.25, start=.08, rise=.3, base=.45, wave=.04, tip=.85), .014, pull, least=.02), w, cols, lam)

def clear_face(l, eye):
    """Lọn nào lạc ra trước mặt thì cắt ngang mày."""
    bad = (l[:, 1] < eye + .008) & (np.abs(l[:, 0]) < .046) & (l[:, 2] > .025) & (l[:, 1] > eye - .09); return l[:np.argmax(bad)] if bad.any() else l

def drape(G, k, W, thick, end, long_, sway=.0, inward=.0, layers=None, front=52, split=74, rag=.005, taper=.62):
    """Tóc xoã: từ đỉnh toả đều, rủ thẳng; trước `split` độ thì ra trước vai, sau thì ra sau lưng."""
    grow = away(k, W); free = lambda p, az, el: R_(2, -14, el)
    def flow_of(a0, sg):
        fore, side = R_(split + 5, split - 5, a0), R_(96, 56, a0); half = np.interp(a0, [40, 60, 80], [.050, .056, .064])
        def flow(p, az, el, t):
            low = R_(46, 6, el); neck = ramp(1.235, 1.190, p[:, 1]) * ramp(1.05, 1.11, p[:, 1]); curl = np.clip(t * 4 - 3, 0, 1); open_ = side * R_(70, 40, el) * np.clip((half - np.abs(p[:, 0])) / .012, 0, 1); shut = side * R_(20, -10, el) * np.clip((np.abs(p[:, 0]) - half - .010) / .02, 0, 1)
            return mixv((1 - .85 * low, grow(p)), (.12 + low, vec(DOWN, p)), (1.7 * open_ - .45 * shut, np.stack([sg, 0 * sg, 0 * sg], 1)), (neck * (.40 * fore - .90 * (1 - fore)), vec(FORE, p)), (-.48 * neck * (1 - fore) - inward * curl, outward(p) * [1, 0, .25]), (sway * np.sin(t * 7 + a0 * .05), np.cross(outward(p), DOWN)))
        return flow
    for lam, gap, lo, cols, w, size, pull in layers:
        r = G.roots(lambda az, el: (el > lo) & ((np.abs(az) > front) | (el > 64)), gap); az, el = k.azel(r); a0 = np.abs(az); ok = a0 > front - 4; r, a0, sg = r[ok], a0[ok], np.sign(az[ok]); cut = lambda p, az, el: p[:, 1] < end(p, np.abs(az)) + rag * np.sin(p[:, 0] * 170 + p[:, 2] * 140) + .003 * np.sin(p[:, 0] * 420)
        lines = G.comb(r, flow_of(a0, sg), long_ * G.rng.uniform(.93, 1.06, len(r)), lam * G.rng.uniform(.95, 1.04, len(r)), thick, cut, ds=.0045, free=free, sag=.35, start=.05, rise=.12, base=under(k, r, W, .86, .40), wave=.035, tip=1., ears=True, turn=.24); lines = [l for l in map(lambda l: clear_face(l, k.p.eye[1]), lines) if len(l) > 3 and not ((l[:, 1] < 1.150) & (l[:, 1] > 1.06) & (np.abs(l[:, 0]) > .080)).any()]; G.many(G.lock(lines, size, pull, least=.03), w, cols, np.clip(lam, 0, 1), taper=taper)

def short_f(k):
    """Tóc ngắn ngang cằm, đuôi cúp vào, mái thưa."""
    G = Groom(k, 41); e = k.p.eye; W = (180, 74); thick = girl_thick(); G.wear(CLOTH); end = lambda p, a: e[1] - .088 + .012 * np.clip((a - 100) / 80, 0, 1)
    drape(G, k, W, thick, end, .20, inward=.8, layers=((.42, .0120, -30, (0, 0, 1), .0200, .02, .1), (.68, .0120, -8, (0, 1, 1), .0195, .02, .2), (.88, .0120, 18, (1, 1, 2), .0185, .018, .3), (1., .0125, 34, (1, 2, 2), .0175, .018, .4)), front=50)
    fringe(G, k, W, thick, e[1] + .0130, wide=48, thin=True); G.lining(W, thick, part=.80, edge=.6, ears=True); return G, thick

def long_f(k):
    """Tóc dài thẳng qua vai, mái thưa."""
    G = Groom(k, 43); e = k.p.eye; W = (180, 74); thick = girl_thick(.0145, .0180); G.wear(CLOTH); end = lambda p, a: np.interp(a, [0, 46, 54, 62, 72, 90, 130, 180], [1.100, 1.092, 1.066, 1.028, 1.004, 1.006, .985, .975])      # hai bên mặt tỉa ngắn dần
    drape(G, k, W, thick, end, .345, inward=.30, rag=.011, taper=.40, layers=((.42, .0125, -30, (0, 0, 1), .0210, .025, .1), (.68, .0125, -8, (0, 1, 1), .0205, .025, .2), (.88, .0125, 18, (1, 1, 2), .0195, .022, .3), (1., .0130, 34, (1, 2, 2), .0185, .022, .4)), front=50)
    fringe(G, k, W, thick, e[1] + .0125, wide=48, thin=True, seed=2); G.lining(W, thick, part=.80, edge=.6, ears=True); return G, thick

def pony_f(k):
    """Đuôi ngựa cao, mái thưa và hai lọn tóc mai."""
    G = Groom(k, 47); e = k.p.eye; at = (180, 36); T = k.on(*at, .012); G.wear(CLOTH); out = nz(T - k.C)
    thick = table([(0, [.003, .003, .004, .005, .006, .008, .0110, .0135, .0150, .0150, .0140]), (60, [.003, .003, .004, .005, .006, .008, .0105, .0130, .0145, .0148, .0140]), (100, [.003, .003, .005, .006, .0075, .0095, .0115, .0130, .0140, .0142, .0140]), (180, [.003, .004, .006, .0075, .0090, .0105, .0120, .0130, .0138, .0140, .0140])], EL)
    cut = lambda p, az, el: np.linalg.norm(p - T, axis=1) < .0085
    for lam, gap, cols, w in ((.45, .0125, (0, 0, 1), .0175), (.75, .0115, (0, 1, 1), .0160), (1.0, .0115, (1, 1, 2), .0150)):
        r = G.roots(lambda az, el: ~((np.abs(az) < 44) & (el < 62)) | (lam < .5), gap, edge=.35); d = np.linalg.norm(r - T, axis=1); G.many(G.comb(r, tie_flow(T, .01), d * 1.8 + .01, lam, thick, cut, start=.10, rise=.35, base=.30, turn=.35, wave=.02), w, cols, lam, taper=.40)
    r = G.roots(lambda az, el: np.abs(az) > 46, .0070, edge=.25); h = hairline(r, k.p, 14.); r = r[h < .9]; G.many(G.comb(r, tie_flow(T, .01), .036 * G.rng.uniform(.7, 1.2, len(r)), 1., thick, cut, start=.2, rise=.5, base=.05, wave=.04), .0095, (3, 4), .9)
    fr = table([(0, [.004, .006, .009, .011, .013, .015, .017, .018, .0175, .0165, .0150]), (180, [.004, .006, .009, .011, .013, .015, .017, .018, .0175, .0165, .0150])], EL); fringe(G, k, (180, 78), fr, e[1] + .0125, wide=44, thin=True, seed=4)
    r = np.concatenate([k.on(np.array([s * a for s in (1, -1) for a in (50, 54, 58)]), np.array([30, 25, 20] * 2))]); sg = np.sign(r[:, 0]); G.many(G.lock(G.comb(r, lambda p, az, el, t: mixv((.35 * (1 - t), np.stack([sg, 0 * sg, 0 * sg], 1)), (1., vec(DOWN, p)), (.30 * (1 - 2 * t), vec(FORE, p))), .125 * G.rng.uniform(.8, 1.05, len(r)), 1., lambda az, el: 0 * el + .0085, lambda p, az, el: p[:, 1] < e[1] - .075, free=lambda p, az, el: R_(8, -6, el), sag=.4, start=.3, rise=.2, base=.4, wave=.06, ears=True), .016, .5, least=.02), .0110, (3, 4, 4), 1.)
    tail(G, T + out * .005, out + [0, .42, 0], .285, 24, .0215, (0, 1, 1, 2), .0185, bend=2.9, tip=.26); G.ribbon(T + out * .0045, out + [0, .3, 0], .0105, .0040); G.lining(at, thick, part=.70, edge=.45); return G, thick

CLOTH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cloth.npz')
STYLES = dict(short_m=short_m, long_m=long_m, pony_m=pony_m, short_f=short_f, long_f=long_f, pony_f=pony_f)
HAIRB = {'m': (0, .046, -.062), 'f': (0, .046, -.060)}

def build(name):
    from skin import BONES, B
    g = name[-1]; k = Skull(g); G, thick = STYLES[name](k); M = G.mesh(thick); n = len(M['p']); W = np.zeros((n, 3)); b = np.clip(M.pop('bone'), 0, 1); tr = ramp(1.115, 1.020, M['p'][:, 1]) * .55 * (M['p'][:, 1] < 1.13); W[:, 0] = (1 - b) * (1 - tr); W[:, 1] = tr; W[:, 2] = b * (1 - tr); W /= W.sum(1, keepdims=True); q = np.floor(W * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    j = np.zeros((n, 4), np.uint8); j[:, :3] = [B['head'], B['torso'], B['hair']]; j[:, :3][q == 0] = 0; w = np.zeros((n, 4), np.uint8); w[:, :3] = q
    print(f"{name}: {len(G.cards)} thẻ, {n} đỉnh, {len(M['i'])} tam giác", flush=True); return dict(name=name, joints=j, weights=w, **M)

if __name__ == '__main__':
    for n in sys.argv[1:] or STYLES: M = build(n); np.savez(f'hair_{n}.npz', **{k: v for k, v in M.items() if k != 'name'})
    M = [dict(name=n, **np.load(f'hair_{n}.npz')) for n in STYLES if os.path.exists(f'hair_{n}.npz')]; t, n = write_glb(SITE + 'models/real_hair.glb', M); print(len(M), 'kiểu', t, 'tris', n // 1024, 'KB')
