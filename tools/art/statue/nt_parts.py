# Everything that is laid over the simulated robe.
import numpy as np, bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from sdf import *
import nt_head as H
from nt_body import *

HEAD_AT, HEAD_S, HEAD_R = (0, 1.452, .008), 1.22, euler(5, 0, 0)

def head_field(p):
    q = loc(p, HEAD_AT, HEAD_R)
    return H.head(tuple(c / F(HEAD_S) for c in q)) * F(HEAD_S)

def finger(q, base, dirn, up, lens, bends, r):
    """Three phalanges bending towards -up."""
    pts = [np.array(base, float)]; d = np.array(dirn, float); d /= np.linalg.norm(d); u = np.array(up, float); u -= d * (u @ d); u /= np.linalg.norm(u)
    for L, b in zip(lens, bends):
        a = np.radians(b); d, u = d * np.cos(a) - u * np.sin(a), u * np.cos(a) + d * np.sin(a)
        pts.append(pts[-1] + d * L)
    rr = [r, r * .98, r * .90, r * .78]; e = None
    for i in range(3):
        c = capsule(q, pts[i], pts[i + 1], rr[i], rr[i + 1]); e = c if e is None else smin(e, c, r * .5)
        e = smin(e, sphere(q, pts[i], rr[i] * 1.07), r * .5)
    tip = pts[3]; nail = ell(q, tip - d * r * .35 + u * r * .62, (r * .62, r * .30, r * .75), np.stack([np.cross(u, d), u, d], 1))
    return smin(e, nail, r * .16)

def right_hand(p):
    """Open hand resting on the right knee."""
    R = frame((.05, -.30, 1.), (-.06, 1, .3)); q = loc(p, (-.250, .7185, .352), R)
    q = (-q[0], q[1], q[2])                       # thumb side faces the lap
    d = box(q, (0, 0, .000), (.041, .0135, .046), .013)
    d = smin(d, ell(q, (-.002, .006, .005), (.036, .013, .050)), .02)
    d = smin(d, capsule(q, (-.002, .012, -.110), (0, .004, -.045), .029, .028), .03)
    for i, (x, L, yaw) in enumerate(((-.0315, 1., -7), (-.0105, 1.1, -2), (.0108, 1.03, 3), (.0315, .82, 9))):
        a = np.radians(yaw); f = finger(q, (x, .002, .044 - abs(i - 1.2) * .0032), (np.sin(a), 0, np.cos(a)), (0, 1, 0), (.044 * L, .029 * L, .021 * L), (7 + 2 * i, 15, 12), .0098 - .0007 * (i == 3))
        d = smin(d, f, .0065)
        d = smin(d, capsule(q, (x * .55, .0135, -.030), (x, .0110, .036), .0026), .010)     # tendons
    t = finger(q, (-.034, -.004, -.018), (-.62, -.06, .78), (.25, 1, 0), (.040, .032, .026), (6, 10, 12), .0112)
    return smin(d, t, .016)

SCROLL = dict(at=np.array((.136, .815, .362)), axis=np.array((.20, .93, .22)), r=.0225, half=.185)
def scroll_frame():
    a = SCROLL['axis'] / np.linalg.norm(SCROLL['axis']); f = ARMS[1][2] - ARMS[1][1]; f = f - a * (f @ a); f /= np.linalg.norm(f)
    return np.stack([np.cross(a, f), a, f], 1)

def left_hand(p):
    """Fist around the scroll."""
    q = loc(p, SCROLL['at'], scroll_frame()); r = SCROLL['r']
    d = box(q, (r + .0155, -.002, -.004), (.0150, .042, .033), .0135)
    d = smin(d, capsule(q, (r + .010, -.004, -.030), (r + .006, -.012, -.110), .029, .028), .03)
    for i, y in enumerate((.031, .0105, -.0100, -.0300)):
        R0 = r + .0088; m = 12; a0, a1 = np.radians(48), np.radians(252 - 8 * i); f = None
        for k in range(m):
            t0, t1 = a0 + (a1 - a0) * k / m, a0 + (a1 - a0) * (k + 1) / m
            rr = .0101 - .0024 * k / m - .0008 * (i == 3); rb = .0101 - .0024 * (k + 1) / m - .0008 * (i == 3)
            c = capsule(q, (np.cos(t0) * R0, y - .004 * k / m, np.sin(t0) * R0), (np.cos(t1) * R0, y - .004 * (k + 1) / m, np.sin(t1) * R0), rr, rb)
            f = c if f is None else np.minimum(f, c)
        for ang in (52, 118, 180):
            t = np.radians(ang); f = smin(f, sphere(q, (np.cos(t) * (R0 + .0006), y, np.sin(t) * (R0 + .0006)), .0106 - .0008 * (i == 3)), .006)
        d = smin(d, f, .0050)
    pts = [(r + .020, .030, -.022), (r + .004, .046, -.034), (-.006, .050, -.0330), (-.0270, .046, -.0180)]
    d = smin(d, tube(q, pts, [.0128, .0118, .0108, .0082], 12, .004), .009)
    return d

def scroll(p):
    q = loc(p, SCROLL['at'], scroll_frame()); r, h = SCROLL['r'], SCROLL['half']
    d = cyl(q, (0, .018, 0), r, h, .0015)
    a = np.arctan2(q[2], q[0]); rad = length(q[0], q[2])
    spiral = np.sin((rad * F(900) - a))
    end = np.abs(np.abs(q[1] - F(.018)) - F(h)) < .004
    d = d + F(.0012) * spiral * end * (rad < r * .95)
    lip = box(q, (0, .018, r - .001), (.0075, h - .001, .0022), .0015)      # loose edge of the paper
    d = smin(d, lip, .001)
    for s in (-1, 1):
        d = np.minimum(d, cyl(q, (0, .018 + s * (h + .010), 0), .0085, .014, .003))
        d = np.minimum(d, ell(q, (0, .018 + s * (h + .028), 0), (.0130, .0105, .0130)))
    for y in (.105, -.085): d = np.minimum(d, cyl(q, (0, y, 0), r + .0016, .0035, .001))
    return d

class Drape:
    """Ray queries against the simulated cloth, in field space."""
    def __init__(self, v, q): self.t = BVHTree.FromPolygons([Vector(a) for a in v], [tuple(int(i) for i in f) for f in q])
    def hit(self, o, d):
        h = self.t.ray_cast(Vector(o), Vector(d))[0]
        return None if h is None else np.array(h)

def smooth1(a, n=3):
    a = np.asarray(a, float)
    for _ in range(n): a = np.concatenate([a[:1], (a[:-2] + 2 * a[1:-1] + a[2:]) / 4, a[-1:]])
    return a

def collar_path(dr, side, end, n=20):
    """Neck band: from the nape round one side of the neck down across the chest."""
    x0 = side * .074; pts = [((0, 1.262, -.150), (0, .45, -1)), ((side * .052, 1.268, -.128), (side * .7, .5, -.7)), ((side * .083, 1.262, -.082), (side * 1., .55, 0)), ((side * .084, 1.236, -.030), (side * .8, .5, .6))]
    ex, ey = end; xs = np.linspace(x0, ex, n); ys = np.linspace(1.195, ey, n) - .012 * np.sin(np.linspace(0, np.pi, n))
    zs = []
    for x, y in zip(xs, ys):
        c = [dr.hit((x + a, y + b, .6), (0, 0, -1)) for a in (-.022, 0, .022) for b in (-.015, .015)]
        zs.append(max([h[2] for h in c if h is not None] + [.02]))
    zs = smooth1(np.maximum(zs, smooth1(zs, 6)), 5) + .002
    for i, (x, y, z) in enumerate(zip(xs, ys, zs)): pts.append(((x, y, z), (x * 1.6, .25 * (1 - i / n), 1)))
    return [a for a, _ in pts], [np.array(b, float) / np.linalg.norm(b) for _, b in pts]

def band(p, path, half, thick, lift=0., shift=0., n=46):
    pts, nrm = np.array(path[0]), np.array(path[1])
    t = np.gradient(pts, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); w = np.cross(nrm, t)
    return ribbon(p, pts + nrm * lift + w * shift, half, thick, nrm, n)

def build(cv, cq, belt_ids):
    dr = Drape(cv, cq)
    top = collar_path(dr, 1, (-.176, .828)); under = collar_path(dr, -1, (.008, 1.088), 12)
    ring = cv[belt_ids]; yb = float(np.median(ring[:, 1])); c0 = np.array((0, 0, -.045))
    ang = np.arctan2(ring[:, 0], ring[:, 2] - c0[2]); rad = np.hypot(ring[:, 0], ring[:, 2] - c0[2])
    A = np.linspace(-np.pi, np.pi, 73); prof = np.array([np.percentile(rad[np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi) < .13], 88) for a in A])
    prof[-1] = prof[0]
    for _ in range(4): prof = np.concatenate([[(prof[-2] + 2 * prof[0] + prof[1]) / 4], (prof[:-2] + 2 * prof[1:-1] + prof[2:]) / 4, [(prof[-2] + 2 * prof[0] + prof[1]) / 4]])
    print('belt y', yb, 'r', prof.min(), prof.max())
    pc = np.append(prof[:-1], prof[0]).astype(F)

    def belt(p):
        x, y, z = p[0], p[1] - F(yb), p[2] - F(c0[2])
        def body_(q):
            x, y, z = q; r = length(x, z); a = np.arctan2(x, z)
            u = (a + F(np.pi)) / F(2 * np.pi) * 72; i = np.clip(u.astype(np.int32), 0, 71); f = u - i
            R = pc[i] * (1 - f) + pc[i + 1] * f
            k = r - R
            d = length(np.maximum(np.abs(k - F(.004)) - F(.0045), 0), np.maximum(np.abs(y) - F(.0215), 0)) - F(.0025)
            s = (a * F(11.5) / F(np.pi) + F(.5)); fr = np.abs(s - np.floor(s) - F(.5)) * F(np.pi / 11.5) * R
            pl = length(np.maximum(np.maximum(fr - F(.0185), np.abs(y) - F(.0150)), 0), np.maximum(k - F(.0125), 0)) - F(.0022)
            pl = np.maximum(pl, -(k + F(.002)))
            e = smin(d, pl, .002)
            inner = length(np.maximum(np.maximum(fr - F(.0110), np.abs(y) - F(.0078)), 0), np.maximum(np.abs(k - F(.0155)), 0)) - F(.0018)
            return cut(e, inner, .0015)
        return bounded((x, y, z), (-.32, -.03, -.30), (.32, .03, .30), body_)

    def lap_path(x0, dx, z0, zb, yend):
        pts, nrm = [], []
        for z in np.linspace(z0, zb, 9):
            c = [dr.hit((x0 + dx * (z - z0) + a, 1.0 if z > .16 else .77, z), (0, -1, 0)) for a in (-.02, 0, .02)]
            y = max([h[1] for h in c if h is not None and h[1] < .80] + [.60]); pts.append((x0 + dx * (z - z0), y + .004, z)); nrm.append((0, 1, .15))
        yk = pts[-1][1]
        for y in np.linspace(yk - .055, yend, 9):
            c = [dr.hit((x0 + dx * (zb - z0) + a, y, 1.2), (0, 0, -1)) for a in (-.02, 0, .02)]
            z = max([h[2] for h in c if h is not None] + [.3]); pts.append((x0 + dx * (zb - z0), y, z + .005)); nrm.append((0, .1, 1))
        P = np.array(pts); 
        for j in (1, 2): P[:, j] = smooth1(P[:, j], 3)
        s_ = np.linspace(0, 1, len(P)); P[:, 0] += .010 * np.sin(s_ * 9 + x0 * 60) * s_
        N = np.array(nrm, float); N[:, 0] += .35 * np.sin(s_ * 7 + x0 * 90) * s_; N /= np.linalg.norm(N, axis=1, keepdims=True)
        return P, N
    sash = [lap_path(-.022, -.03, .115, .455, .235), lap_path(.018, .10, .115, .455, .300)]

    def trims(p):
        inner = np.minimum(band(p, under, .024, .0045, .000, -.016), band(p, top, .024, .0045, .001, .016))
        a = band(p, under, .0290, .0055, .0050); a = smin(a, band(p, under, .0205, .0052, .0085), .0015)
        b = band(p, top, .0290, .0060, .0090); b = smin(b, band(p, top, .0205, .0055, .0125), .0015)
        d = np.minimum(np.minimum(inner, a), b)
        for i, (P, N) in enumerate(sash):
            half = np.interp(np.linspace(0, 1, len(P)), (0, .2, 1), (.012, .021, .024))
            w = ribbon(p, P + N * (.002 + .005 * i), half, .0036, N, 60); w = smin(w, ribbon(p, P + N * (.004 + .005 * i), half * .74, .0036, N, 60), .0015)
            T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); S = np.cross(N, T)
            for o in (-.36, .30): w = cut(w, tube(p, P + N * (.0088 + .005 * i) + S * (half * o)[:, None], np.full(len(P), .0016), 60), .003)
            e = P[-1]
            for j in range(9):
                x = e[0] - .021 + .00525 * j
                w = np.minimum(w, capsule(p, (x, e[1] + .004, e[2] + .003 + .005 * i), (x + .002 * np.sin(j * 2.1), e[1] - .050, e[2] + .004 + .005 * i), .0026, .0022))
            d = np.minimum(d, w)
        knot = smin(ell(p, (-.004, yb - .004, pts_front + .020), (.026, .020, .016)), ell(p, (-.004, yb - .004, pts_front + .026), (.012, .024, .014)), .006)
        return np.minimum(d, knot)
    h = dr.hit((0, yb, .7), (0, 0, -1)); pts_front = float(h[2]) if h is not None else .12

    def solid_core(p):
        """Fills the inside so the shell has a body behind every opening."""
        d = smin(limbs(p), arms(p), .01)
        d = np.minimum(d, seat(p))
        d = smin(d, ell(p, (0, 1.205, -.062), (.100, .058, .088)), .02)
        return smin(d, capsule(p, (0, 1.18, -.055), (0, 1.33, -.030), .060, .058), .02)

    def base(p):
        d = box(p, (0, -.0225, .040), (.500, .0225, .600), .010)
        return smin(d, box(p, (0, -.036, .040), (.520, .009, .620), .005), .004)

    def extras(p):
        d = np.minimum(solid_core(p), boots(p))
        d = np.minimum(d, np.minimum(trims(p), belt(p)))
        d = np.minimum(d, np.minimum(right_hand(p), np.minimum(left_hand(p), scroll(p))))
        return d
    return extras
