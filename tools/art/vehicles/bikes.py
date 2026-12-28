# Scooter and underbone motorbike as assemblies of distance fields. blender -P bikes.py -- out.npz [scooter|motorbike]
# x>0 is the rider's left, y up, z forward, metres; origin on the ground between the wheels.
import sys, os, time
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import bpy
from car import *
from paint import lin, sd_poly
from carmesh import simplify, fnormal
PI = np.pi
hexc = lambda h: np.array([(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255])
BLACKP, RUB, SEATC = 0x23262b, 0x1b1c1e, 0x26272b
CHR, STL, ALU, DARK = (0xdfe4e8, .16, 1.), (0x9aa1a8, .36, .85), (0xb4bac0, .34, .85), (0x3a3f45, .45, .6)
PLA, RUBR, LEA = (0x24272c, .52, 0.), (0x1a1b1d, .90, 0.), (0x222327, .58, 0.)


# ---------------------------------------------------------------- 2D helpers
def rbox2(a, b, ca, cb, ha, hb, r):
    x, y = np.abs(a - F(ca)) - F(ha - r), np.abs(b - F(cb)) - F(hb - r); return np.sqrt(np.maximum(x, 0) ** 2 + np.maximum(y, 0) ** 2) + np.minimum(np.maximum(x, y), 0) - F(r)


def smooth_poly(pts, n=72, tension=.5):
    """Closed Catmull-Rom outline; a third value of 1 keeps the corner sharp."""
    P = [tuple(q) + (0,) * (3 - len(q)) for q in pts]; m = len(P); out = []; k = max(2, n // m)
    for i in range(m):
        a, b, c, d = (np.array(P[(i + j) % m][:2], float) for j in (-1, 0, 1, 2)); t1 = (c - a) * tension * (1 - P[i][2]) if not P[i][2] else (c - b) * .5; t2 = (d - b) * tension if not P[(i + 1) % m][2] else (c - b) * .5
        for t in np.arange(k) / k: h = t * t; w = h * t; out.append((2 * w - 3 * h + 1) * b + (w - 2 * h + t) * t1 + (3 * h - 2 * w) * c + (w - h) * t2)
    return np.array(out)


def slab(outline, width, r=.02, k=.0):
    """Side outline (z, y) with a half width that varies with (y, z)."""
    P = smooth_poly(outline)
    def f(p):
        d = sd_poly(p[2], p[1], P); w = np.abs(p[0]) - width(p[1], p[2]); return rint(r, d * F(.95), w * F(.95))
    return f


def shell(f, t):  # hollow skin of thickness t under the surface
    return lambda p: np.maximum(f(p), -(f(p) + F(t)))


both = lambda f: (lambda p: f((np.abs(p[0]), p[1], p[2])))


# ---------------------------------------------------------------- parts
class Part:
    def __init__(s, f, lo, hi, vox, near, far, mat, paint=False, mir=False, amb=None, tint=None, glow=0., solid=True):
        s.f, s.lo, s.hi, s.vox, s.near, s.far, s.mat, s.paint, s.mir, s.tint, s.glow, s.solid = f, lo, hi, vox, near, far, mat, paint, mir, tint, glow, solid


class Bike:
    def __init__(s): s.parts, s.sweeps, s.raw = [], [], []
    def add(s, f, lo, hi, vox, near, far, mat, **k): s.parts.append(Part(f, lo, hi, vox, near, far, mat, **k))
    def rod(s, pts, r, mat, n=8, seg=None, far=5, mir=False, paint=False, cap=True): s.sweeps.append((np.asarray(pts, float), r, mat, n, seg, far, mir, paint, cap))
    def field(s):
        fs = [(q.f, np.asarray(q.lo, F) - F(.02), np.asarray(q.hi, F) + F(.02), q.mir) for q in s.parts if q.solid]; ts = [(w[0], w[1], w[6]) for w in s.sweeps]
        def f(p):
            d = p[1].copy()
            for g, lo, hi, m in fs:
                q = (np.abs(p[0]), p[1], p[2]) if m else p; e = [np.maximum(np.maximum(lo[i] - q[i], q[i] - hi[i]), 0) for i in range(3)]; b = length(*e); near = b < F(.03); v = b + F(.02)
                if near.any(): v[near] = g(tuple(c[near] for c in q))
                d = np.minimum(d, v)
            for pts, r, m in ts:
                q = (np.abs(p[0]), p[1], p[2]) if m else p; rr = np.broadcast_to(np.asarray(r, float), (len(pts),)); d = np.minimum(d, tube(q, pts, rr, max(3, len(pts) * 3)))
            return d
        return f


def lathe_x(prof, seg, at, mat, arc=None):
    """Profile of (x, r) spun about the x axis at (y, z)."""
    prof = np.asarray(prof, float); a = np.linspace(0, 2 * PI, seg + 1); P, N, T = [], [], []; t = np.gradient(prof, axis=0); n = np.column_stack([-t[:, 1], t[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True)
    for k in range(seg + 1):
        for (x, r), (nx, nr) in zip(prof, n): P.append((x, at[0] + r * np.cos(a[k]), at[1] + r * np.sin(a[k]))); N.append((nx, nr * np.cos(a[k]), nr * np.sin(a[k])))
    m = len(prof); P, N = np.array(P), np.array(N)
    for k in range(seg):
        for j in range(m - 1): b = k * m + j; T += [(b, b + 1, b + m + 1), (b, b + m + 1, b + m)]
    T = np.array(T); f = fnormal(P, T); bad = (f * N[T].mean(1)).sum(1) < 0
    if bad.mean() > .5: T = T[:, ::-1]
    return P, N, T, mat


def tyre(R0, Rr, w, seg, at, knob=1):
    h = R0 - Rr; prof = [(-w * .36, Rr), (-w * .47, Rr + h * .30), (-w * .50, Rr + h * .58), (-w * .40, Rr + h * .84), (-w * .19, R0 - h * .03), (0, R0), (w * .19, R0 - h * .03), (w * .40, Rr + h * .84), (w * .50, Rr + h * .58), (w * .47, Rr + h * .30), (w * .36, Rr)]
    return lathe_x(prof if seg > 16 else prof[::2], seg, at, RUBR)


def fender(at, R, w, drop, a0, a1, mat, segs=22, near=True, t=.004):
    """Mudguard: an arched section swept around the wheel, tapered at both tips; outer skin, inner skin and rim."""
    m = 11 if near else 7; q = np.linspace(-1, 1, m); aa = np.linspace(a0, a1, segs + 1); O, NO, I_ = [], [], []
    for a in aa:
        e = min(1, (a - a0) / .30, (a1 - a) / .34); e = max(e, 0); k = .72 + .28 * np.sin(e * PI / 2); W, D = w * k, drop * (.45 + .55 * np.sin(e * PI / 2)); th = q * PI / 2 * 1.12; x = W * np.sign(np.sin(th)) * np.abs(np.sin(th)) ** .62; h = -D * (1 - np.abs(np.cos(np.clip(th, -PI / 2, PI / 2))) ** .62) - D * .35 * np.maximum(np.abs(th) - PI / 2, 0); r_ = R + h
        O.append(np.stack([x, at[0] + r_ * np.cos(a), at[1] + r_ * np.sin(a)], 1)); xi = x * (1 - t / W); r2 = r_ - t; I_.append(np.stack([xi, at[0] + r2 * np.cos(a), at[1] + r2 * np.sin(a)], 1))
    O, I_ = np.array(O), np.array(I_); T = []
    for i in range(segs):
        for j in range(m - 1): b = i * m + j; T += [(b, b + 1, b + m + 1), (b, b + m + 1, b + m)]
    T = np.array(T); P = O.reshape(-1, 3); Q = I_.reshape(-1, 3); f = fnormal(P, T); N = np.zeros_like(P); [np.add.at(N, T[:, c], f) for c in range(3)]; N /= np.linalg.norm(N, axis=1, keepdims=True); rad_ = np.stack([P[:, 0] * 0, P[:, 1] - at[0], P[:, 2] - at[1]], 1)
    if (N * rad_).sum() < 0: N, T = -N, T[:, ::-1]
    n0 = len(P); edge = [i * m for i in range(segs + 1)] + [segs * m + j for j in range(1, m)] + [i * m + m - 1 for i in range(segs - 1, -1, -1)] + [j for j in range(m - 2, 0, -1)]; EP, EN, ET = [], [], []; c = P.mean(0)
    for u, v in zip(edge, edge[1:] + edge[:1]):
        b = len(EP); EP += [P[u], P[v], Q[v], Q[u]]; e = np.cross(P[v] - P[u], N[u]); e /= max(np.linalg.norm(e), 1e-9); EN += [e] * 4; ET += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
    EP, EN, ET = np.array(EP), np.array(EN), np.array(ET); fe = fnormal(EP, ET); bad = (fe * EN[ET].mean(1)).sum(1) < 0; ET[bad] = ET[bad][:, ::-1]; out_ = ((EP - c) * EN).sum(1).reshape(-1, 4).mean(1) < 0
    return np.concatenate([P, Q, EP]), np.concatenate([N, -N, EN]), np.concatenate([T, T[:, ::-1] + n0, ET + 2 * n0]), mat


def alloy(Rr, w, k, at, twist=.0, hub=.040):
    """Cast wheel with k split spokes."""
    y0, z0 = at
    def f(p):
        x, y, z = p[0], p[1] - F(y0), p[2] - F(z0); r = length(y, z); ph = np.arctan2(z, y); t = np.clip(r / F(Rr), 0, 1.2)
        rim = np.maximum(np.abs(r - F(Rr - .010)) - F(.0085), np.abs(x) - F(w * .5)); lip = length(np.maximum(np.abs(r - F(Rr - .003)) - F(.004), 0), np.abs(x) - F(w * .5 - .004)) - F(.004)
        seg = F(2 * PI / k); q = (ph + F(twist) * t + seg / 2) % seg - seg / 2; off = np.abs(q) - F(.20) * np.clip((t - .30) / .7, 0, 1); arm = np.abs(r * np.sin(off)) - F(.0085); sp = smax(np.maximum(arm, r - F(Rr - .006)), np.abs(x) - (F(w * .30) - F(w * .12) * t), .006)
        h = rint(.006, r - F(hub), np.abs(x) - F(w * .56)); return np.minimum(smin(smin(sp, rim, .012), h, .014), lip)
    return f


def plate(b, y, z, tilt, w=.19, h=.14, t=.004):
    n = np.array([0, np.sin(tilt), -np.cos(tilt)]); u = np.array([0, np.cos(tilt), np.sin(tilt)]); r_ = np.array([-1., 0, 0]); c = np.array([0, y, z]) + n * .010; P, N, T = [], [], []
    for d, a, e, hd, ha, he in ((n, r_, u, t / 2, w / 2, h / 2), (-n, u, r_, t / 2, h / 2, w / 2), (u, n, r_, h / 2, t / 2, w / 2), (-u, r_, n, h / 2, w / 2, t / 2), (r_, u, n, w / 2, h / 2, t / 2), (-r_, n, u, w / 2, t / 2, h / 2)):
        k = len(P); P += [c + d * hd + a * ha * i + e * he * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; N += [d] * 4; T += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    P, N, T = np.array(P), np.array(N), np.array(T); f = fnormal(P, T); bad = (f * N[T].mean(1)).sum(1) < 0; T[bad] = T[bad][:, ::-1]; g = (P, N, T, (0xeeeeea, .42, .05)); b.raw.append((g, g)); print('plate centre', c + n * (t / 2 + .0012), 'tilt', tilt)


# ================================================================ SCOOTER
def scooter():
    b = Bike(); FW, RW_ = (.250, .655), (.257, -.600); R1, R2 = .250, .257
    Wt = spline1([(-1.05, .045), (-.93, .066), (-.80, .100), (-.62, .138), (-.40, .156), (-.20, .150), (-.05, .124), (.05, .105)])
    def tail_w(y, z): return Wt(z) - F(1.1) * np.maximum(y - F(.66) + z * F(.10), 0) ** 2 * F(3.2) - F(2.0) * np.maximum(F(.56) - z * F(.32) - y, 0) ** 2
    tail_o = [(-.050, .330, 1), (-.018, .50), (-.030, .690, 1), (-.13, .735), (-.45, .772), (-.74, .822), (-.945, .872, 1), (-.965, .846, 1), (-.885, .770), (-.72, .680), (-.52, .575), (-.36, .462), (-.23, .355), (-.15, .312, 1)]
    tail = slab(tail_o, tail_w, .022)
    crease = lambda p: p[1] - (F(.60) - p[2] * F(.255)); upper = lambda p: np.maximum(tail(p), -(crease(p) - F(.0022))); lower = lambda p: np.maximum(tail(p) + F(.006), crease(p) + F(.0022))
    b.add(upper, (-.19, .28, -1.0), (.19, .90, .02), .0045, 760, 240, (0xffffff, .20, .12), paint=True); b.add(lower, (-.19, .28, -1.0), (.19, .90, .02), .0045, 420, 120, PLA)
    # leg shield: skin that wraps the legs, wheel well cut out
    Zf = spline1([(.20, .345), (.30, .395), (.44, .470), (.60, .536), (.72, .530), (.84, .470), (.94, .395), (1.0, .34)]); Ws = spline1([(.20, .12), (.30, .150), (.42, .188), (.56, .208), (.68, .204), (.80, .172), (.90, .122), (1.0, .07)])
    def shield(p): x = np.abs(p[0]); return rint(.018, (p[2] - (Zf(p[1]) - F(2.1) * x * x - F(9.) * np.maximum(x - F(.10), 0) ** 2 * F(1.))) * F(.86), (x - Ws(p[1])) * F(.93), p[1] - F(.945), F(.262) - p[1])
    Zb = spline1([(.20, .290), (.32, .318), (.45, .372), (.62, .404), (.80, .372), (.94, .318), (1.0, .30)])
    well = lambda p: np.maximum(length(p[1] - F(FW[0]), p[2] - F(FW[1])) - F(.292), np.abs(p[0]) - F(.078)); seam = lambda p: p[2] - (Zb(p[1]) + F(.036) - F(1.1) * p[0] * p[0])
    front = lambda p: np.maximum(np.maximum(shield(p), -seam(p) + F(.002)), -well(p)); inner = lambda p: np.maximum(np.maximum(shield(p) + F(.004), seam(p) + F(.002)), Zb(p[1]) - F(2.0) * p[0] * p[0] * F(.6) - p[2])
    lensp = lambda x, y: sd_poly(x, y, smooth_poly([(.052, .742, 1), (.120, .772), (.176, .842, 1), (.158, .868), (.115, .835), (.066, .790)], 40)); lens = lambda p: np.maximum(np.maximum(shield(p) - F(.003), -(shield(p) + F(.012))), np.maximum(lensp(np.abs(p[0]), p[1]), F(.36) - p[2]))
    front2 = lambda p: np.maximum(front(p), -np.maximum(lensp(np.abs(p[0]), p[1]) - F(.003), -(shield(p) + F(.014)))); vline = lambda p: smin(front2(p), 9 + p[0] * 0, .0)
    b.add(vline, (-.23, .25, .25), (.23, .96, .56), .0042, 1100, 300, (0xffffff, .20, .12), paint=True); b.add(inner, (-.23, .25, .22), (.23, .96, .50), .0045, 420, 140, PLA)
    b.add(lens, (.04, .72, .34), (.19, .88, .52), .003, 90, 30, (0xf0a53a, .12, .05), mir=True, glow=.12)
    b.add(lambda p: np.maximum(rbox2(p[0], p[1], 0, .690, .036, .0045, .002) , np.abs(shield(p)) - F(.004)) , (-.05, .68, .45), (.05, .70, .56), .002, 40, 10, CHR, solid=False)
    # floor, mat, skirts
    floor = lambda p: rint(.014, np.abs(p[0]) - (F(.158) - F(.03) * step(.10, .40, p[2])), F(.262) - p[1], p[1] - F(.326), F(-.12) - p[2], p[2] - F(.372)); skirt = lambda p: np.maximum(floor(p), p[1] - F(.312))
    b.add(skirt, (-.18, .25, -.14), (.18, .33, .39), .0045, 240, 80, (0xffffff, .22, .12), paint=True)
    mat_ = lambda p: rint(.004, np.abs(p[0]) - (F(.150) - F(.03) * step(.10, .40, p[2])), F(.300) - p[1], p[1] - F(.322) - F(.0035) * (np.abs(((p[0] / F(.022)) % 1) - F(.5)) < .28), F(-.050) - p[2], p[2] - F(.345)); b.add(mat_, (-.17, .29, -.07), (.17, .335, .36), .003, 360, 24, RUBR)
    # headlight nacelle on the handlebar
    nac = lambda p: smin(smin(ell(p, (0, 1.000, .372), (.152, .086, .112)), capsule((np.abs(p[0]), p[1], p[2]), (.06, 1.012, .325), (.192, 1.020, .272), .046, .030), .05), ell(p, (0, 1.062, .318), (.082, .048, .070)), .035)
    cutp = lambda p: p[2] + (p[1] - F(1.0)) * F(.55) - F(.325) + F(.25) * np.abs(p[0]); lamp2 = lambda p: sd_poly(np.abs(p[0]), p[1], smooth_poly([(-.10, .945), (0, .940), (.070, .952), (.118, .990), (.128, 1.032, 1), (.070, 1.040), (0, 1.044), (-.10, 1.044)], 48))
    b.add(lambda p: np.maximum(np.maximum(nac(p), -cutp(p) + F(.0018)), -np.maximum(lamp2(p) - F(.003), F(.40) - p[2])), (-.23, .90, .23), (.23, 1.13, .50), .0038, 620, 170, (0xffffff, .20, .12), paint=True)
    b.add(lambda p: np.maximum(nac(p) + F(.003), cutp(p) + F(.0018)), (-.24, .90, .19), (.24, 1.13, .46), .004, 380, 100, PLA)
    b.add(lambda p: np.maximum(np.maximum(nac(p) + F(.0025), lamp2(p)), F(.40) - p[2]), (-.14, .93, .39), (.14, 1.05, .50), .003, 200, 60, (0xe9eef2, .07, .35), glow=.05, tint=lambda p, n: np.where((length(np.abs(p[:, 0]) - .058, p[:, 1] - .990) < .030)[:, None], hexc(0xffffff), np.where((np.abs(p[:, 0]) < .012)[:, None], hexc(0x5a6169), hexc(0xb9c2ca))))
    b.add(lambda p: np.maximum(np.abs(nac(p)) - F(.0025), np.maximum(length(p[0] / F(1.35), (p[2] - F(.262))) - F(.047), F(1.02) - p[1])), (-.08, 1.0, .20), (.08, 1.12, .32), .0025, 90, 24, (0x11161b, .08, .3), solid=False)
    # mudguard
    ang = lambda p, c: np.arctan2(p[2] - F(c[1]), p[1] - F(c[0])); rad = lambda p, c: length(p[1] - F(c[0]), p[2] - F(c[1])); PT = (0xffffff, .20, .12)
    b.raw.append((fender(FW, .288, .066, .078, -1.90, .78, PT, 22), fender(FW, .288, .066, .078, -1.90, .78, PT, 9, False), True))
    # seat in two steps
    seat_o = [(-.035, .760, 1), (-.045, .800), (-.14, .815), (-.36, .800), (-.47, .820), (-.56, .848), (-.74, .862), (-.800, .852, 1), (-.795, .825, 1), (-.60, .785), (-.35, .755), (-.14, .738)]
    Wse = spline1([(-.9, .09), (-.78, .108), (-.60, .138), (-.40, .146), (-.22, .138), (-.08, .100), (.0, .07)]); seat = slab(seat_o, lambda y, z: Wse(z), .030)
    b.add(lambda p: seat(p), (-.17, .72, -.83), (.17, .88, .0), .0045, 560, 170, LEA); b.add(lambda p: np.abs(rint(.026, seat(p) - F(.0015), np.abs(p[1] - (F(.778) - p[2] * F(.050))) - F(.0028))), (-.17, .75, -.83), (.17, .84, .0), .003, 0, 0, STL, solid=False)
    # hugger, plate carrier, tail lamp, rail
    b.add(slab([(-.80, .770, 1), (-.93, .800, 1), (-.985, .640), (-1.022, .488, 1), (-1.008, .480, 1), (-.965, .600), (-.90, .700)], lambda y, z: F(.040) + F(.055) * step(-.80, -.95, z), .006), (-.12, .43, -1.05), (.12, .82, -.78), .004, 220, 70, PLA)
    b.add(lambda p: np.maximum(np.maximum(tail(p) - F(.004), -(tail(p) + F(.012))), np.maximum(p[2] + F(.885) , np.abs(p[1] - F(.832) ) - F(.030))), (-.11, .79, -1.0), (.11, .88, -.86), .003, 160, 50, (0xc41a14, .10, .05), glow=.10, tint=lambda p, n: np.where((np.abs(p[:, 0]) > .046)[:, None], hexc(0xf09a2c), hexc(0xc41a14)))
    b.rod([(.105, .810, -.56), (.120, .868, -.70), (.108, .900, -.86), (.060, .912, -.945), (0, .915, -.965)], .0115, (0x30343a, .40, .3), 8, 12, 4, mir=True)
    # wheels, fork, brake
    b.add(alloy(.182, .062, 5, FW), (-.05, .06, .46), (.05, .44, .85), .0033, 620, 120, ALU); b.add(alloy(.182, .070, 5, RW_), (-.05, .06, -.80), (.05, .45, -.40), .0033, 620, 120, ALU)
    b.raw += [(tyre(R1, .182, .082, 30, FW), tyre(R1, .182, .082, 14, FW)), (tyre(R2, .182, .094, 30, RW_), tyre(R2, .182, .094, 14, RW_))]
    b.add(lambda p: np.maximum(np.maximum(rad(p, FW) - F(.112), F(.074) - rad(p, FW)), np.abs(p[0] - F(.052)) - F(.0022)), (.04, .13, .53), (.065, .37, .78), .002, 150, 40, STL, tint=None); b.add(lambda p: box(p, (.058, .322, .570), (.020, .036, .026), .008), (.03, .28, .53), (.09, .37, .61), .004, 60, 0, (0xb08a3a, .4, .6))
    b.rod([(.064, FW[0], FW[1]), (.064, .43, .592), (.060, .60, .525)], .0170, DARK, 10, 3, 5, mir=True); b.rod([(.064, FW[0] - .02, FW[1] + .012), (.064, .40, .600)], .0225, (0x4a4f55, .42, .6), 10, 2, 0, mir=True); b.rod([(-.075, FW[0], FW[1]), (.075, FW[0], FW[1])], .010, STL, 6, 2, 0)
    # drive unit on the left, muffler on the right, shock
    cvt = lambda p: smin(rint(.014, length(p[1] - F(.268), p[2] - F(-.245)) - F(.098), np.abs(p[0] - F(.118)) - F(.036)), rint(.014, length(p[1] - F(.262), p[2] - F(-.590)) - F(.082), np.abs(p[0] - F(.112)) - F(.034)), .02); bridge = lambda p: rint(.014, np.abs(p[1] - F(.266)) - (F(.078) - F(.012) * step(-.25, -.58, p[2])), np.abs(p[0] - F(.114)) - F(.032), np.abs(p[2] + F(.42)) - F(.18)); ribs_ = lambda p: np.abs(((p[2] / F(.026)) % 1) - F(.5)) * F(.026) - F(.004)
    b.add(lambda p: np.minimum(smin(cvt(p), bridge(p), .02), np.maximum(np.maximum(bridge(p) - F(.006), ribs_(p)), np.abs(p[2] + F(.42)) - F(.11))), (.06, .14, -.70), (.18, .40, -.12), .0036, 620, 130, (0x565b61, .46, .55)); b.add(lambda p: np.minimum(rint(.012, length(p[1] - F(.268), p[2] + F(.245)) - F(.050), np.abs(p[0] - F(.158)) - F(.006)), rint(.008, length(p[1] - F(.262), p[2] + F(.590)) - F(.040), np.abs(p[0] - F(.150)) - F(.006))), (.13, .2, -.66), (.18, .34, -.18), .003, 90, 0, (0x8d949b, .38, .7))
    b.add(lambda p: rint(.02, np.abs(p[0]) - F(.080), np.abs(p[1] - F(.300)) - F(.085), np.abs(p[2] + F(.22)) - F(.13)), (-.10, .19, -.37), (.10, .41, -.07), .006, 90, 30, DARK)
    b.rod([(-.05, .250, -.20), (-.095, .185, -.22), (-.128, .185, -.34), (-.135, .225, -.44)], .0165, (0x6b6660, .45, .8), 9, 9, 4)
    mu = lambda p: capsule(p, (-.140, .245, -.475), (-.156, .338, -.880), .053, .060); b.add(lambda p: rint(.010, mu(p), -(p[2] + F(.905)) + 0 * p[0]), (-.24, .16, -.93), (-.06, .42, -.40), .0045, 220, 80, (0x33373c, .42, .55)); b.add(lambda p: np.maximum(np.abs(mu(p) - F(.007)) - F(.0035), np.maximum(np.maximum(p[0] + F(.150), np.abs(p[2] + F(.66)) - F(.155)), -(rbox2(p[2] + p[1] * F(.6), p[1], -.46, .293, .10, .006, .005)))), (-.24, .18, -.84), (-.13, .40, -.48), .003, 170, 40, (0xc3c8cd, .26, .9)); b.rod([(-.157, .345, -.895), (-.160, .360, -.935)], .017, (0x1a1b1d, .6, .5), 9, 2, 0)
    b.rod([(.105, .300, -.655), (.112, .600, -.560)], .013, (0x24272c, .4, .5), 8, 2, 4); th = np.linspace(0, 2 * PI * 8, 97); ax0, ax1 = np.array([.1065, .345, -.640]), np.array([.1115, .570, -.5695]); t_ = np.linspace(0, 1, 97)[:, None]; b.rod(ax0 + (ax1 - ax0) * t_ + np.column_stack([np.cos(th) * .026, th * 0, np.sin(th) * .026]), .0048, (0xb32a22, .38, .2), 5, 96, 0)
    # controls
    b.rod([(.19, 1.020, .273), (.235, 1.024, .255), (.345, 1.030, .205)], .0125, STL, 8, 4, 4, mir=True); b.rod([(.238, 1.0245, .254), (.350, 1.0305, .203)], .0185, RUBR, 10, 2, 5, mir=True); b.rod([(.185, 1.022, .305), (.225, 1.026, .312), (.330, 1.030, .262)], .0062, STL, 6, 6, 0, mir=True)
    b.rod([(.165, 1.045, .315), (.200, 1.150, .312), (.248, 1.235, .300)], .0065, PLA, 6, 6, 3, mir=True); mc = (.262, 1.262, .295); face = lambda p: (p[2] - F(mc[2])) + F(.22) * (p[0] - F(mc[0]))
    def mirror_(p): q = sd_poly(p[0], p[1], smooth_poly([(.205, 1.238), (.262, 1.222), (.322, 1.245), (.330, 1.283), (.275, 1.303), (.212, 1.288)], 40)); return rint(.010, q, face(p) - F(.018), -face(p) - F(.006))
    b.add(mirror_, (.19, 1.20, .25), (.35, 1.32, .35), .0035, 130, 40, PLA, mir=True); b.add(lambda p: np.maximum(mirror_(p) + F(.004), np.abs(face(p) + F(.0062)) - F(.0024)) if False else np.maximum(sd_poly(p[0], p[1], smooth_poly([(.213, 1.242), (.262, 1.229), (.316, 1.249), (.322, 1.280), (.274, 1.296), (.219, 1.283)], 40)), np.abs(face(p) + F(.0062)) - F(.0016)), (.20, 1.21, .26), (.34, 1.31, .33), .0018, 40, 12, (0xb8c8d6, .04, 1.), mir=True, solid=False)
    b.rod([(.070, .235, -.10), (.150, .115, -.075), (.205, .023, -.045)], .0095, DARK, 7, 4, 3); b.rod([(.195, .024, -.070), (.222, .025, -.020)], .008, DARK, 5, 2, 0)
    plate(b, .575, -1.011, .235); return b, {}


# ================================================================ UNDERBONE MOTORBIKE
def spokes(at, r0, r1, w, n=36, r=.0016):
    y0, z0 = at; P, N, T = [], [], []
    for i in range(n):
        s_ = 1 if i % 2 else -1; a0 = 2 * PI * i / n; a1 = a0 + (.32 if (i // 2) % 2 else -.32); A = np.array([s_ * w, y0 + r0 * np.cos(a0), z0 + r0 * np.sin(a0)]); C = np.array([s_ * .004, y0 + r1 * np.cos(a1), z0 + r1 * np.sin(a1)]); d = (C - A) / np.linalg.norm(C - A); u = np.cross(d, (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(d, u); t = np.arange(3) * 2 * PI / 3; e = np.cos(t)[:, None] * u + np.sin(t)[:, None] * v; b = len(P); P += list(A + e * r) + list(C + e * r); N += list(e) * 2
        for k in range(3): j = (k + 1) % 3; T += [(b + k, b + j, b + 3 + j), (b + k, b + 3 + j, b + 3 + k)]
    P, N, T = np.array(P), np.array(N), np.array(T); f = fnormal(P, T); bad = (f * N[T].mean(1)).sum(1) < 0; T[bad] = T[bad][:, ::-1]; return P, N, T, CHR


def motorbike():
    b = Bike(); FW, RW_ = (.285, .640), (.290, -.585); rad = lambda p, c: length(p[1] - F(c[0]), p[2] - F(c[1])); ang = lambda p, c: np.arctan2(p[2] - F(c[1]), p[1] - F(c[0]))
    # leg shield wings around an open centre
    Zs = spline1([(.28, .410), (.34, .452), (.45, .500), (.60, .517), (.75, .486), (.88, .412), (.96, .36)]); Wm = spline1([(.28, .14), (.36, .188), (.46, .226), (.58, .234), (.70, .200), (.80, .148), (.88, .096), (.96, .05)])
    def surf(p): x = np.abs(p[0]); return (p[2] - (Zs(p[1]) - F(1.6) * x * x - F(5.) * np.maximum(x - F(.12), 0) ** 2)) * F(.86)
    hole = lambda p: sd_poly(np.abs(p[0]), p[1], smooth_poly([(-.10, .25), (-.10, .655), (.030, .655), (.078, .610), (.094, .470), (.108, .25)], 40))
    def shield(p): s_ = surf(p); return rint(.010, s_, (np.abs(p[0]) - Wm(p[1])) * F(.92), p[1] - F(.898), F(.325) - p[1], -(s_ + F(.020)))
    lensp = lambda x, y: sd_poly(x, y, smooth_poly([(.070, .735, 1), (.128, .752), (.168, .800, 1), (.140, .822), (.080, .792, 1)], 40))
    b.add(lambda p: np.maximum(np.maximum(shield(p), -hole(p)), -np.maximum(lensp(np.abs(p[0]), p[1]) - F(.003), -(surf(p) + F(.012)))), (-.25, .30, .20), (.25, .92, .54), .0042, 1080, 300, (0xffffff, .20, .12), paint=True)
    b.add(lambda p: np.maximum(np.maximum(np.maximum(shield(p) - F(.0), -(surf(p) + F(.010))), lensp(p[0], p[1])), surf(p) - F(.004)), (.05, .71, .34), (.19, .84, .52), .003, 90, 30, (0xf0a53a, .12, .05), mir=True, glow=.12)
    # louvre strips on each wing
    b.add(lambda p: np.maximum(np.maximum(np.abs(surf(p)) - F(.0035), np.abs(((p[1] - F(.45) * p[0]) / F(.022)) % 1 - F(.5)) * F(.022) - F(.0045)), sd_poly(p[0], p[1], smooth_poly([(.118, .41), (.128, .60), (.180, .625), (.200, .47)], 24))), (.10, .40, .30), (.21, .64, .54), .003, 130, 0, PLA, mir=True, solid=False)
    tunnel = slab([(.385, .885, 1), (.415, .77), (.320, .655), (.130, .545), (.02, .500, 1), (-.035, .53), (-.02, .628), (.09, .662), (.225, .745), (.318, .880, 1)], lambda y, z: F(.060) + 0 * y, .016); b.add(tunnel, (-.07, .48, -.05), (.07, .90, .43), .0048, 300, 90, PLA)
    # side covers with a silver flash
    Wt = spline1([(-1.05, .030), (-.95, .050), (-.80, .080), (-.60, .112), (-.35, .128), (-.10, .116), (.06, .080)]); side_o = [(.030, .530, 1), (.046, .640), (.012, .700, 1), (-.20, .714), (-.50, .738), (-.80, .802), (-.955, .858, 1), (-.976, .832, 1), (-.88, .752), (-.66, .650), (-.44, .568), (-.24, .500), (-.06, .472, 1)]
    cover = slab(side_o, lambda y, z: Wt(z) - F(2.4) * np.maximum(F(.60) - z * F(.20) - y, 0) ** 2, .020); b.add(cover, (-.15, .45, -1.0), (.15, .88, .06), .0045, 860, 260, (0xffffff, .20, .12), paint=True)
    b.add(lambda p: np.maximum(np.abs(cover(p)) - F(.0022), sd_poly(p[2], p[1], smooth_poly([(-.045, .600, 1), (-.30, .640), (-.62, .712), (-.86, .800, 1), (-.62, .690), (-.34, .606), (-.10, .555, 1)], 48))), (.03, .53, -.88), (.15, .82, -.03), .0020, 320, 60, (0xd3d8dc, .28, .6), mir=True, solid=False)
    # handlebar cover
    nac = lambda p: smin(smin(ell(p, (0, .986, .384), (.130, .080, .104)), capsule((np.abs(p[0]), p[1], p[2]), (.05, 1.000, .335), (.170, 1.010, .276), .042, .027), .045), ell(p, (0, 1.048, .330), (.074, .040, .062)), .03)
    cutp = lambda p: p[2] + (p[1] - F(.986)) * F(.55) - F(.338) + F(.25) * np.abs(p[0]); lamp2 = lambda p: sd_poly(np.abs(p[0]), p[1], smooth_poly([(-.10, .926), (0, .922), (.058, .932), (.096, .966), (.104, 1.010, 1), (.058, 1.020), (0, 1.024), (-.10, 1.024)], 48))
    b.add(lambda p: np.maximum(np.maximum(nac(p), -cutp(p) + F(.0018)), -np.maximum(lamp2(p) - F(.003), F(.415) - p[2])), (-.21, .89, .24), (.21, 1.10, .50), .0038, 560, 160, (0xffffff, .20, .12), paint=True); b.add(lambda p: np.maximum(nac(p) + F(.003), cutp(p) + F(.0018)), (-.21, .89, .20), (.21, 1.10, .46), .004, 340, 90, PLA)
    b.add(lambda p: np.maximum(np.maximum(nac(p) + F(.0025), lamp2(p)), F(.41) - p[2]), (-.12, .91, .40), (.12, 1.03, .50), .003, 180, 60, (0xe9eef2, .07, .35), glow=.05, tint=lambda p, n: np.where((length(p[:, 0], p[:, 1] - .972) < .036)[:, None], hexc(0xffffff), hexc(0xaab4bd)))
    b.add(lambda p: np.maximum(np.abs(nac(p)) - F(.0025), np.maximum(length(p[0] / F(1.35), p[2] - F(.275)) - F(.043), F(1.0) - p[1])), (-.07, 1.0, .21), (.07, 1.10, .33), .0025, 80, 20, (0x11161b, .08, .3), solid=False)
    PT = (0xffffff, .20, .12); b.raw.append((fender(FW, .322, .058, .066, -1.62, .84, PT, 24), fender(FW, .322, .058, .066, -1.62, .84, PT, 9, False), True)); b.rod([(0, .84, .400), (0, .955, .362)], .052, PLA, 12, 2, 6); b.rod([(.056, .455, .600), (.058, .57, .560)], .012, DARK, 6, 2, 0, mir=True)
    # seat
    seat_o = [(-.005, .738, 1), (-.012, .772), (-.10, .788), (-.33, .782), (-.45, .803), (-.55, .828), (-.76, .840), (-.818, .832, 1), (-.812, .802, 1), (-.60, .765), (-.34, .732), (-.10, .712)]; Wse = spline1([(-.9, .085), (-.78, .104), (-.56, .134), (-.38, .138), (-.20, .120), (-.06, .086), (.02, .06)]); seat = slab(seat_o, lambda y, z: Wse(z), .028)
    b.add(lambda p: seat(p) + F(.0016) * (np.abs((p[2] / F(.042)) % 1 - F(.5)) < .07) * (p[1] > .775), (-.16, .70, -.84), (.16, .86, .02), .0045, 560, 170, LEA)
    b.add(slab([(-.80, .765, 1), (-.93, .800, 1), (-.995, .640), (-1.030, .488, 1), (-1.014, .480, 1), (-.970, .600), (-.89, .690)], lambda y, z: F(.036) + F(.045) * step(-.80, -.95, z), .006), (-.10, .43, -1.05), (.10, .82, -.78), .004, 200, 70, PLA)
    b.add(lambda p: np.maximum(np.maximum(cover(p) - F(.004), -(cover(p) + F(.012))), np.maximum(p[2] + F(.900), np.abs(p[1] - F(.822)) - F(.026))), (-.08, .78, -1.0), (.08, .87, -.88), .003, 130, 50, (0xc41a14, .10, .05), glow=.10)
    b.add(lambda p: ell(p, (.092, .800, -.905), (.034, .020, .022)), (.05, .77, -.94), (.14, .83, -.87), .004, 60, 24, (0xf0982c, .14, .05), mir=True, glow=.08)
    b.rod([(.100, .775, -.50), (.124, .838, -.66), (.114, .868, -.84), (.062, .880, -.945), (0, .883, -.968)], .0100, CHR, 8, 12, 4, mir=True)
    # engine
    crank = lambda p: rint(.022, np.abs(p[0]) - F(.082), np.abs(p[1] - F(.322)) - F(.092), np.abs(p[2] + F(.030)) - F(.160)); caps = lambda p: np.minimum(np.minimum(rint(.016, length(p[1] - F(.318), p[2] - F(.035)) - F(.090), np.abs(np.abs(p[0]) - F(.108)) - F(.026)), rint(.014, length(p[1] - F(.330), p[2] + F(.105)) - F(.062), np.abs(np.abs(p[0]) - F(.100)) - F(.020))), rint(.004, length(p[1] - F(.318), p[2] - F(.035)) - F(.030), np.abs(np.abs(p[0]) - F(.136)) - F(.004)))
    b.add(lambda p: smin(crank(p), caps(p), .012), (-.15, .21, -.21), (.15, .43, .15), .0045, 640, 180, (0x9da3a8, .40, .75))
    fins = lambda p: np.maximum(rint(.016, np.abs(p[0]) - F(.064), np.abs(p[1] - F(.352) - (p[2] - F(.2)) * F(.10)) - F(.062)), np.maximum(np.abs(((p[2] / F(.0135)) % 1) - F(.5)) * F(.0135) - F(.0030), np.abs(p[2] - F(.208)) - F(.074))); barrel = lambda p: rint(.012, length(p[0], p[1] - F(.352) - (p[2] - F(.2)) * F(.10)) - F(.047), np.abs(p[2] - F(.215)) - F(.095)); head = lambda p: rint(.014, np.abs(p[0]) - F(.058), np.abs(p[1] - F(.364)) - F(.056), np.abs(p[2] - F(.312)) - F(.030))
    b.add(lambda p: np.minimum(np.minimum(fins(p), barrel(p)), head(p)), (-.08, .27, .11), (.08, .45, .36), .0028, 620, 90, (0x8b9197, .46, .7)); b.rod([(0, .415, .305), (0, .470, .300), (0, .510, .235)], .015, DARK, 7, 6, 0)
    b.rod([(-.030, .312, .318), (-.042, .240, .305), (-.082, .200, .190), (-.108, .196, .0), (-.126, .218, -.220), (-.140, .262, -.420)], .0145, (0xc9b99a, .26, 1.), 10, 16, 5); mu = lambda p: capsule(p, (-.146, .280, -.44), (-.166, .388, -.900), .035, .043)
    b.add(lambda p: rint(.008, mu(p), -(p[2] + F(.918))), (-.23, .22, -.94), (-.09, .45, -.40), .0042, 200, 70, CHR); b.add(lambda p: np.maximum(np.abs(mu(p) - F(.006)) - F(.003), np.maximum(np.maximum(p[0] + F(.150), np.abs(p[2] + F(.64)) - F(.150)), -(np.abs((((p[2] + p[1] * F(.4)) / F(.045)) % 1) - F(.5)) * F(.045) - F(.006)) - F(.02) * (np.abs(p[1] - F(.33) - (p[2] + F(.64)) * F(-.235)) > .016))), (-.23, .24, -.80), (-.14, .44, -.48), .003, 150, 40, (0x2a2d31, .4, .4)); b.rod([(-.1665, .391, -.915), (-.168, .400, -.945)], .013, (0x1a1b1d, .6, .5), 9, 2, 0)
    # pegs, levers, stands
    b.rod([(-.150, .262, .055), (.150, .262, .055)], .0095, DARK, 7, 2, 0); b.rod([(.135, .262, .055), (.262, .264, .050)], .0165, RUBR, 9, 2, 4, mir=True); b.rod([(.112, .300, -.02), (.150, .262, .05), (.153, .262, .165)], .0060, STL, 6, 8, 0); b.rod([(.150, .264, .165), (.200, .264, .165)], .0105, RUBR, 7, 2, 0); b.rod([(-.112, .245, -.04), (-.152, .236, .05), (-.155, .250, .165), (-.195, .250, .172)], .0062, STL, 6, 10, 0)
    b.rod([(.098, .480, -.300), (.128, .345, -.325)], .0095, DARK, 7, 2, 0, mir=True); b.rod([(.128, .345, -.325), (.222, .350, -.330)], .0135, RUBR, 8, 2, 0, mir=True); b.rod([(-.118, .330, -.105), (-.150, .352, -.150), (-.158, .425, -.205)], .0072, CHR, 6, 6, 0); b.rod([(-.155, .428, -.206), (-.205, .432, -.206)], .0110, RUBR, 7, 2, 0)
    b.rod([(.080, .238, .02), (.150, .118, .045), (.212, .024, .080)], .0090, DARK, 7, 4, 3); b.rod([(.200, .024, .055), (.228, .026, .108)], .0075, DARK, 5, 2, 0)
    # rear end
    b.rod([(.078, .322, -.12), (.086, RW_[0], RW_[1])], .0130, DARK, 8, 2, 4, mir=True); b.add(lambda p: rint(.008, sd_poly(p[2], p[1], smooth_poly([(-.05, .285), (-.06, .362), (-.14, .372), (-.585, .345), (-.640, .295), (-.590, .246), (-.14, .262)], 48)), np.abs(p[0] - F(.066)) - F(.014)), (.045, .23, -.66), (.09, .39, -.03), .004, 200, 60, (0x2f3338, .45, .3))
    b.rod([(.108, .296, -.602), (.120, .645, -.500)], .0085, CHR, 7, 2, 4, mir=True); b.rod([(.1175, .570, -.522), (.1200, .650, -.4985)], .0245, DARK, 9, 2, 0, mir=True); b.rod([(.1085, .305, -.600), (.1095, .340, -.590)], .0235, DARK, 9, 2, 0, mir=True)
    th = np.linspace(0, 2 * PI * 9, 91); a0, a1 = np.array([.1095, .335, -.591]), np.array([.1172, .572, -.5215]); t_ = np.linspace(0, 1, 91)[:, None]; b.rod(a0 + (a1 - a0) * t_ + np.column_stack([np.cos(th) * .0205, th * 0, np.sin(th) * .0205]), .0042, CHR, 4, 90, 0, mir=True)
    # wheels
    rim = [(-.025, .2300), (-.025, .2235), (-.013, .2120), (.013, .2120), (.025, .2235), (.025, .2300)]
    for at, R0, w, hub in ((FW, .285, .070, [(-.040, .02), (-.040, .044), (-.030, .050), (.030, .050), (.040, .044), (.040, .02)]), (RW_, .290, .082, [(-.052, .02), (-.052, .066), (-.040, .074), (.030, .074), (.046, .060), (.046, .02)])):
        b.raw += [(tyre(R0, .226, w, 32, at), tyre(R0, .226, w, 14, at)), (lathe_x(rim, 32, at, CHR), lathe_x(rim[1:5:3], 14, at, CHR)), (lathe_x(hub, 16, at, ALU), lathe_x(hub[1:5], 8, at, ALU)), (spokes(at, hub[2][1] - .004, .216, .026), spokes(at, .06, .216, .02, 12, .003))]
    b.raw += [(lathe_x([(x_, r_) for x_, r_ in ((-.046, .0), (-.046, .040))], 12, FW, ALU), None), (lathe_x([(.046, .0), (.046, .040)], 12, FW, ALU), None), (lathe_x([(-.058, .0), (-.058, .060)], 14, RW_, ALU), None), (lathe_x([(.050, .0), (.050, .055)], 14, RW_, ALU), None)]
    b.add(lambda p: np.maximum(np.maximum(rad(p, FW) - F(.112), F(.076) - rad(p, FW)), np.abs(p[0] - F(.050)) - F(.0022)), (.04, .16, .52), (.06, .41, .77), .002, 150, 40, STL); b.add(lambda p: box(p, (.055, .362, .560), (.018, .034, .024), .008), (.03, .32, .53), (.08, .41, .60), .004, 60, 0, (0x3a3f45, .4, .6))
    b.rod([(.070, FW[0], FW[1]), (.070, .520, .537), (.066, .800, .413)], .0145, CHR, 10, 3, 5, mir=True); b.rod([(.070, FW[0] - .022, FW[1] + .010), (.070, .505, .5435)], .0205, ALU, 10, 2, 0, mir=True); b.rod([(-.085, FW[0], FW[1]), (.085, FW[0], FW[1])], .0095, STL, 6, 2, 0); b.rod([(-.100, RW_[0], RW_[1]), (.100, RW_[0], RW_[1])], .0095, STL, 6, 2, 0)
    # controls
    b.rod([(.165, 1.010, .278), (.225, 1.018, .256), (.340, 1.022, .205)], .0120, CHR, 8, 4, 4, mir=True); b.rod([(.232, 1.0185, .253), (.345, 1.0222, .203)], .0178, RUBR, 10, 2, 5, mir=True); b.rod([(.175, 1.014, .305), (.215, 1.018, .312), (.322, 1.022, .262)], .0060, STL, 6, 6, 0, mir=True); b.rod([(.145, 1.030, .315), (.182, 1.130, .314), (.232, 1.205, .300)], .0060, CHR, 6, 6, 3, mir=True)
    mc = (.246, 1.232, .296); face = lambda p: (p[2] - F(mc[2])) + F(.22) * (p[0] - F(mc[0])); mirror_ = lambda p: rint(.010, ell((p[0], p[1], p[2] * 0), (mc[0], mc[1], 0), (.058, .040, .05)), face(p) - F(.016), -face(p) - F(.006))
    b.add(mirror_, (.17, 1.17, .25), (.32, 1.29, .35), .0035, 130, 40, PLA, mir=True); b.add(lambda p: np.maximum(ell((p[0], p[1], p[2] * 0), (mc[0], mc[1], 0), (.052, .034, .05)), np.abs(face(p) + F(.0062)) - F(.0016)), (.18, 1.18, .26), (.31, 1.28, .33), .0018, 40, 12, (0xb8c8d6, .04, 1.), mir=True, solid=False)
    plate(b, .578, -1.020, .225); return b, {}


# ================================================================ EXPORT
to_lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
to_srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


def sweep(pts, r, n, seg):
    P = np.asarray(pts, float); C = spline(P, seg + 1) if seg and seg != len(P) - 1 else P; rr = np.interp(np.linspace(0, 1, len(C)), np.linspace(0, 1, len(np.atleast_1d(r))), np.atleast_1d(r)) if np.ndim(r) else np.full(len(C), r)
    d = np.gradient(C, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); u = np.cross(d[0], (0, 1, 0) if abs(d[0][1]) < .9 else (1, 0, 0)); u /= np.linalg.norm(u); V, N, T = [], [], []; t = np.arange(n) * 2 * PI / n
    for i in range(len(C)):
        u = u - d[i] * (u @ d[i]); u /= np.linalg.norm(u); v = np.cross(d[i], u); e = np.cos(t)[:, None] * u + np.sin(t)[:, None] * v; V += list(C[i] + e * rr[i]); N += list(e)
        if i:
            for k in range(n): j = (k + 1) % n; a, c = (i - 1) * n, i * n; T += [(a + k, a + j, c + j), (a + k, c + j, c + k)]
    for i, s_ in ((0, -1), (len(C) - 1, 1)):
        b = len(V); V.append(C[i] + d[i] * s_ * rr[i] * .35); N.append(d[i] * s_); T += [(b, i * n + k, i * n + (k + 1) % n) for k in range(n)]
    V, N, T = np.array(V), np.array(N), np.array(T); f = fnormal(V, T); bad = (f * N[T].mean(1)).sum(1) < 0; T[bad] = T[bad][:, ::-1]; return V, N, T


def corner_normals(f, P, T, h=.0014):
    """Smooth where the surface is smooth, split where it turns sharply."""
    C = P[T].mean(1); fn = fnormal(P, T); V = T.ravel(); face = np.repeat(np.arange(len(T)), 3); q = P[V] * .78 + C[face] * .22; g = gradient(f, q, h).astype(float); g = np.where(((g * fn[face]).sum(1) > .3)[:, None], g, fn[face])
    avg = np.zeros_like(P); np.add.at(avg, V, g); avg /= np.maximum(np.linalg.norm(avg, axis=1, keepdims=True), 1e-9); sm = (g * avg[V]).sum(1) > .84; ax = np.abs(g).argmax(1); grp = np.where(sm, 0, 1 + ax * 2 + (g[np.arange(len(g)), ax] > 0)); key = V.astype(np.int64) * 8 + grp; u, inv = np.unique(key, return_inverse=True); n = np.zeros((len(u), 3)); np.add.at(n, inv, g); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return P[u // 8], n, inv.reshape(-1, 3)


def crisp(f, P, T, vox, rounds=3):
    """Pull vertices that sit on a crease onto the meeting line of the two surfaces (dual-contouring style least squares)."""
    for _ in range(rounds):
        C = P[T].mean(1); C = C - np.clip(attr(f, C), -vox, vox)[:, None] * gradient(f, C, .0008); N = gradient(f, C, .0008).astype(float); V = T.ravel(); face = np.repeat(np.arange(len(T)), 3); A = np.zeros((len(P), 3, 3)); B = np.zeros((len(P), 3)); av = np.zeros((len(P), 3)); cnt = np.zeros(len(P))
        n = N[face]; np.add.at(A, V, n[:, :, None] * n[:, None, :]); np.add.at(B, V, n * ((C[face] - P[V]) * n).sum(1)[:, None]); np.add.at(av, V, n); np.add.at(cnt, V, 1)
        sharp = np.linalg.norm(av, axis=1) / np.maximum(cnt, 1) < .93; k = np.nonzero(sharp & (cnt > 2))[0]
        if not len(k): break
        x = np.linalg.solve(A[k] + np.eye(3) * .06 * cnt[k][:, None, None], B[k][:, :, None])[:, :, 0]; L = np.linalg.norm(x, axis=1, keepdims=True); P = P.copy(); P[k] += x * np.minimum(1, vox * 1.1 / np.maximum(L, 1e-9))
    return P


def build(b, far, scale=1.):
    allf = b.field(); out = {True: [], False: []}
    def put(p, n, t, mat, paint, tint=None, glow=0., mir=False):
        for s_ in ((1, -1) if mir else (1,)):
            q, m = p * [s_, 1, 1], n * [s_, 1, 1]; c = np.broadcast_to(hexc(mat[0]), p.shape).copy()
            if tint is not None: c = np.array(tint(q, m), float)
            a = np.ones(len(q))
            for h, w in ((.007, .26), (.022, .28), (.055, .26), (.13, .20)): a -= w * np.clip(1 - attr(allf, (q + m * h).astype(F)) / h, 0, 1)
            a = np.clip(a, .16, 1); col = to_lin(c) * a[:, None]; dust = np.clip((.36 - q[:, 1]) / .36, 0, 1) ** 1.4 * .22 * (1 - .4 * paint); col = col * (1 - dust[:, None]) + to_lin(np.array([.50, .475, .44])) * dust[:, None] * a[:, None]
            out[paint].append((q, m, t if s_ > 0 else t[:, ::-1], to_srgb(col), np.column_stack([np.clip(mat[1] + dust * .5, 0, 1), np.full(len(q), mat[2]) * (1 - dust), np.full(len(q), glow / 4)])))
    for q in b.parts:
        n = q.far if far else int(q.near * scale)
        if not n: continue
        v, f = Field(q.f, q.lo, q.hi, q.vox * (1.25 if far else 1)).mesh()
        if not len(v): print('EMPTY', q.lo, q.hi); continue
        P, T = simplify(v, f, n // (2 if False else 1), False); d = np.clip(attr(q.f, P), -.003, .003)[:, None] * gradient(q.f, P, .0012); P = P - d.astype(float); P = crisp(q.f, P, T, q.vox) if q.solid else P; keep = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) > 1e-9; T = T[keep]
        p, nn, t = corner_normals(q.f, P, T); put(p, nn, t, q.mat, q.paint, q.tint, q.glow, q.mir)
    for pts, r, mat, n, seg, fr, mir, paint, cap in b.sweeps:
        if far and not fr: continue
        p, nn, t = sweep(pts, r, fr if far else n, max(1, seg // 3) if far and seg else seg); put(p, nn, t, mat, paint, None, 0., mir)
    for near_, far_, *pf in b.raw:
        g = far_ if far else near_
        if g is not None: put(g[0], g[1], g[2], g[3], bool(pf and pf[0]))
    res = {}
    for paint, L in out.items():
        k = np.cumsum([0] + [len(x[0]) for x in L]); res['paint' if paint else 'mech'] = dict(p=np.concatenate([x[0] for x in L]), n=np.concatenate([x[1] for x in L]), i=np.concatenate([x[2] + o for x, o in zip(L, k)]), color=np.concatenate([x[3] for x in L]), pbr=np.concatenate([x[4] for x in L]))
    return res


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; dst = a[0]; which = a[1].split(',') if len(a) > 1 else ['scooter', 'motorbike']; res = dict(np.load(dst)) if os.path.exists(dst) else {}
    for k in which:
        t0 = time.time(); b, info = globals()[k]()
        for far in (False, True):
            r = build(b, far)
            for part, m in r.items():
                nm = f"{k}_{part}{'_far' if far else ''}"; print(nm, len(m['i']), 'tris', len(m['p']), 'verts', round(time.time() - t0, 1), 's', flush=True)
                for q, v in m.items(): res[f'{nm}/{q}'] = v
    np.savez(dst, **res)
