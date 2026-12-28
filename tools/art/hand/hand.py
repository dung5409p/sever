# First-person hand. Right hand: palm faces -x, fingers point to -z, thumb side is +y, the wrist joint is
# the origin and the forearm runs along +z. Metres. Sculpted half closed so that both an open palm and a
# fist stay within about 60 degrees of every joint.
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from sdf import *
rad = math.radians
def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def ss(a, b, v): t = np.clip((v - F(a)) / F(b - a), 0, 1); return t * t * (3 - 2 * t)

# name, knuckle joint, bone lengths, radii at joints and tip, flexion in degrees, spread
FINGERS = [
    ('index', (.0004, .0262, -.0862), (.0400, .0245, .0200), (.0102, .0089, .0079, .0068), (13, 18, 10), 8.),
    ('middle', (.0028, .0068, -.0902), (.0440, .0275, .0208), (.0104, .0091, .0081, .0070), (12, 18, 10), 2.),
    ('ring', (.0012, -.0128, -.0862), (.0405, .0255, .0203), (.0099, .0087, .0077, .0067), (14, 19, 10), -5.5),
    ('pinky', (-.0026, -.0308, -.0778), (.0318, .0192, .0180), (.0088, .0077, .0068, .0060), (16, 20, 10), -14.)]
CMC = np.array((-.0062, .0185, -.0135))
THUMB = [((-.40, .57, -.72), .0435, (-.05, .74, .55)), ((-.47, .37, -.80), .0325, (-.12, .84, .46)), ((-.50, .22, -.84), .0240, (-.16, .88, .38))]
THUMB_R = (.0142, .0112, .0102, .0083)

def basis(d, n):
    """Columns: side, dorsal, direction."""
    d = unit(d); n = np.asarray(n, float); n = unit(n - d * (n @ d)); return np.stack([np.cross(n, d), n, d], 1)
class Bone:
    def __init__(self, name, a, d, n, L, r0, r1): self.name, self.a, self.L, self.r0, self.r1 = name, np.asarray(a, float), L, r0, r1; self.R = basis(d, n); self.d = self.R[:, 2]; self.n = self.R[:, 1]; self.b = self.a + self.d * L
def chain(name, P0, lens, radii, flex, spread):
    S = euler(rx=spread); a = 0.; P = np.asarray(P0, float); out = []
    for j, (L, f) in enumerate(zip(lens, flex)):
        a += rad(f); d = S @ np.array([-math.sin(a), 0, -math.cos(a)]); n = S @ np.array([math.cos(a), 0, -math.sin(a)]); b = Bone(f'{name}{j + 1}', P, d, n, L, radii[j], radii[j + 1]); out.append(b); P = b.b
    return out
CHAINS = [chain(*f) for f in FINGERS]; T_ = []; P = CMC
for j, (d, L, n) in enumerate(THUMB): b = Bone(f'thumb{j + 1}', P, d, n, L, THUMB_R[j], THUMB_R[j + 1]); T_.append(b); P = b.b
THUMB_B = T_; ALL = [b for c in CHAINS for b in c] + THUMB_B

def local(p, b):
    """Coordinates in a bone: side, dorsal, along."""
    return loc(p, b.a, b.R)
def groove(u, w): return np.exp(-(u / F(w)) ** 2)

# ---------------------------------------------------------------- one digit
NAIL = dict(index=(.0053, .0112), middle=(.0056, .0118), ring=(.0052, .0111), pinky=(.0044, .0094), thumb=(.0070, .0136))
def digit(bones, thumb=False):
    first = bones[1] if thumb else bones[0]; last = bones[-1]; name = last.name[:-1]; seg = bones[1:] if thumb else bones
    def body(p):
        d = None
        for b in seg:
            e = capsule(p, b.a, b.b, b.r0, b.r1); d = e if d is None else smin(d, e, .0040)
        # flesh: pads between the creases, a full round finger tip
        for j, b in enumerate(seg):
            r = (b.r0 + b.r1) / 2
            if b is last: c = b.a + b.d * b.L * .60 - b.n * .0016; d = smin(d, ell(p, c, (r * (1.10 if thumb else 1.05), r * .92, b.L * .60), b.R), .0060)
            else: c = b.a + b.d * b.L * .52 - b.n * r * .26; d = smin(d, ell(p, c, (r * .90, r * .86, b.L * .40), b.R), .0040)
        for b in seg[1:]: d = smin(d, ell(p, b.a + b.n * .0002, (b.r0 * 1.030, b.r0 * .985, b.r0 * 1.10), b.R), .0040)      # joints a little wider
        # skin folds: two or three on the back of a joint, sharper ones on the palm side
        for j, b in enumerate(seg):
            if b is seg[0]: continue
            s, n, u = local(p, b); near = ss(.0125, .0085, np.abs(u)) ; back = ss(-.10, .55, n / F(b.r0)); front = ss(.10, -.45, n / F(b.r0)); sq = s * s / F(b.r0)
            big = .75 if b is last else 1.
            for u0, k, w in ((0., 1., .00062), (-.0024, .62, .00060), (.0025, .58, .00060)):
                d = d + F(.00030 * k * big) * groove(u - F(u0) * (1 + sq * F(26.)) - F(.0003) * np.sin(s * F(900) + F(u0 * 4000)), w) * back * near
            for u0, k in (((0., 1.),) if b is last else ((-.0011, 1.), (.0013, .8))): d = d + F(.00080 * k) * groove(u - F(u0) - sq * F(.10), .00062) * front * near
        if not thumb:                                       # crease where the finger leaves the palm
            b = seg[0]; s, n, u = local(p, b); front = ss(.15, -.45, n / F(b.r0))
            for u0, k in ((.0185, 1.), (.0205, .6)): d = d + F(.00075 * k) * groove(u - F(u0 * b.L / .040) - s * s * F(9.), .0007) * front
        return d
    lo = np.min([b.a - .014 for b in seg] + [last.b - .014], 0); hi = np.max([b.a + .014 for b in seg] + [last.b + .014], 0)
    return lambda p: bounded(p, lo, hi, body, .05)

def nail_frame(b):
    """Nail centre line: along the bone, on its back, tipped a little towards the finger tip."""
    hw, L = NAIL[b.name[:-1]]; top = b.L + b.r1 * .62; a = -rad(9 if b.name[0] == 't' else 11); d = b.d * math.cos(a) + b.n * math.sin(a); n = b.n * math.cos(a) - b.d * math.sin(a); return hw, L, b.a + b.d * (top - L / 2) + b.n * (b.r0 * .55 + b.r1 * .45) * .93, basis(d, n)
def nail_parts(p, b):
    """Outline distance (negative inside) and height over the plate surface."""
    hw, L, c, R = nail_frame(b); s, n, u = loc(p, c, R); q = u / F(L / 2)
    w = F(hw) * (1 - F(.07) * q * q - F(.05) * ss(.0, -1., q))
    root = u + F(L / 2) - F(.0014) * (1 - (s / F(hw)) ** 2) * F(-1.)                       # rounded cuticle
    tip = F(L / 2) - F(.0020) * (s / F(hw)) ** 2 - u
    a = np.abs(s) - w; e = F(.0016); k = np.maximum(-root, -tip); o = smax(smax(a, -(u + F(L / 2) - F(.0030) * (s / F(hw)) ** 2), .0034), -tip, .0016)
    r = b.r0 * .5 + b.r1 * .5; h = n + s * s / F(2 * r * .98) + u * u * F(2.2) + F(.0) ; return o, h

def web(p, a, b, r): return capsule(p, a, b, r)
FINGER_F = [digit(c) for c in CHAINS]; THUMB_F = digit(THUMB_B, True)

# ---------------------------------------------------------------- palm, wrist, forearm
CARPAL = [(.0010, .0135, -.008), (.0030, .0050, -.008), (.0026, -.0050, -.008), (.0006, -.0145, -.008)]
ARM_ROWS = [(-.070, .0100, .0050, .0010, 2.0), (-.050, .0170, .0095, .0010, 2.1), (-.030, .0225, .0140, .0005, 2.2), (-.012, .0255, .0170, 0., 2.3), (.004, .0268, .0182, 0., 2.35), (.018, .0262, .0184, 0., 2.3), (.040, .0268, .0198, .0002, 2.2), (.075, .0305, .0244, .0004, 2.1), (.120, .0360, .0312, .0006, 2.05), (.170, .0402, .0368, .0006, 2.0), (.220, .0420, .0395, 0., 2.0), (.270, .0420, .0402, 0., 2.0), (.320, .0418, .0402, 0., 2.0)]
_A = np.asarray(ARM_ROWS); _AS = spline(_A, 400)
def forearm(p):
    """Superelliptic column along z: half width in y, half thickness in x."""
    a, b, c, e = (np.interp(p[2], _AS[:, 0], _AS[:, i]).astype(F) for i in (1, 2, 3, 4)); y, x = np.abs(p[1]) / a, np.abs(p[0] - c) / b; r = (x ** e + y ** e) ** (1 / e)
    return smax((r - 1) * np.minimum(a, b) * F(.95), np.maximum(F(_A[0, 0]) - p[2], p[2] - F(_A[-1, 0])), .004)
LINES = [  # palm creases as (y, z) curves: heart, head, life
    ([(-.0385, -.0600), (-.0230, -.0655), (-.0060, -.0705), (.0085, -.0790), (.0135, -.0850)], .0017, 1.), ([(.0300, -.0660), (.0140, -.0625), (-.0040, -.0545), (-.0220, -.0440)], .0016, .85), ([(.0300, -.0670), (.0170, -.0590), (.0075, -.0440), (.0045, -.0270), (.0080, -.0100)], .0018, 1.05)]
_LN = [(spline(np.asarray(c, float), 40), w, k) for c, w, k in LINES]
def curve_dist(y, z, C):
    best = np.full(y.shape, 9., F)
    for a, b in zip(C[:-1], C[1:]):
        d = b - a; t = np.clip(((y - F(a[0])) * F(d[0]) + (z - F(a[1])) * F(d[1])) / F(d @ d), 0, 1); best = np.minimum(best, np.hypot(y - F(a[0]) - t * F(d[0]), z - F(a[1]) - t * F(d[1])))
    return best
def palm(p):
    x, y, z = p; d = None
    for c, ch in zip(CARPAL, CHAINS):
        K = ch[0].a; e = capsule(p, c, K + np.array((-.0010, 0, .002)), .0128, ch[0].r0 * 1.04); d = e if d is None else smin(d, e, .0130)
    d = smin(d, ell(p, (-.0062, -.0030, -.0795), (.0088, .0365, .0165)), .0100)                      # pads under the knuckles
    d = smin(d, ell(p, (-.0074, -.0212, -.0385), (.0122, .0132, .0330), euler(rx=4)), .0110)           # heel of the hand, little finger side
    m = THUMB_B[0]; d = smin(d, capsule(p, m.a, m.b, m.r0, m.r1), .0160)
    d = smin(d, ell(p, m.a + m.d * .0200 - m.n * .0030 + np.array((-.0010, -.0035, 0)), (.0135, .0128, .0245), m.R), .0120)      # ball of the thumb
    d = smin(d, capsule(p, m.b - m.d * .010 - m.n * .001, CHAINS[0][0].a + np.array((-.0035, .0010, .0170)), .0058, .0075), .0170)     # web of the thumb
    d = smax(d, -ell(p, (-.0300, -.0010, -.0500), (.0140, .0200, .0320)), .0220)                       # hollow of the palm
    for a, b in zip(CHAINS[:-1], CHAINS[1:]):                                                       # webs between the fingers
        q = (a[0].a + a[0].d * .0165 * a[0].L / .04 + b[0].a + b[0].d * .0165 * b[0].L / .04) / 2 - np.array((.0030, 0, 0)); d = smin(d, capsule(p, (a[0].a + b[0].a) / 2 - np.array((.0035, 0, 0)), q, .0072, .0046), .0060)
    for ch in CHAINS: k = ch[0]; d = smin(d, ell(p, k.a + np.array((.0022, 0, .0004)), (.0094, k.r0 * .90, .0105)), .0070)       # knuckles
    return d
def hand_smooth(p):
    d = smin(palm(p), forearm(p), .0220); d = smin(d, ell(p, (.0104, -.0192, .0140), (.0074, .0074, .0110)), .0150)              # wrist bone
    f = None
    for g in FINGER_F: e = g(p); f = e if f is None else np.minimum(f, e)
    d = smin(d, f, .0065); return smin(d, THUMB_F(p), .0075)
def detail(p):
    """Fine relief of the palm and the back of the hand; positive carves."""
    x, y, z = p; out = np.zeros_like(x); pal = ss(-.002, -.009, x) * (z > F(-.100)) * (z < F(.004))
    if pal.max() > 0:
        for C, w, k in _LN: out = out + F(.00068 * k) * groove(curve_dist(y, z, C), w) * pal
    fr = ss(-.004, -.011, x)
    for z0, k in ((.0040, 1.), (.0110, .8)): out = out + F(.00034 * k) * groove(z - F(z0) - y * y * F(3.) - np.sin(y * F(190.) + F(z0 * 400)) * F(.0005), .0017) * fr * ss(.024, .012, np.abs(y))
    bk = ss(.002, .012, x) * ss(-.090, -.050, z) * ss(-.002, -.046, z)
    for c, ch in zip(CARPAL, CHAINS):                      # tendons
        K = ch[0].a; t = np.clip((z - F(c[2])) / F(K[2] - c[2]), 0, 1); out = out - F(.00030) * groove(y - (F(c[1] * .62) + t * F(K[1] - c[1] * .62)), .0032) * bk
    return out
def skin(p):
    d = hand_smooth(p) + detail(p); x, y, z = p
    for b in [c[-1] for c in CHAINS] + [THUMB_B[-1]]:      # bed of the nail
        hw, L, c, R = nail_frame(b); near = length(*(p[i] - F(c[i]) for i in range(3))) < .016
        if near.any():
            q = tuple(v[near] for v in p); o, h = nail_parts(q, b); e = d[near]
            bed = smax(o - F(.00035), -h - F(.0016), .0006)                                         # room for the plate
            e = smax(e, -np.maximum(bed, h * 0 + bed), .0005); d[near] = e
    return d
def nails(p):
    out = np.full(p[0].shape, .02, F)
    for b in [c[-1] for c in CHAINS] + [THUMB_B[-1]]:
        hw, L, c, R = nail_frame(b); near = length(*(p[i] - F(c[i]) for i in range(3))) < .016
        if near.any():
            q = tuple(v[near] for v in p); o, h = nail_parts(q, b); s = smax(smax(o + F(.00005), h - F(.00030), .0005), -h - F(.0020), .0003); out[near] = np.minimum(out[near], s)
    return out
def hand(p): return np.minimum(skin(p), nails(p))
LO, HI = (-.062, -.052, -.206), (.046, .092, .285)

def plain(p): return np.minimum(hand_smooth(p), nails(p))
BONES = ['forearm', 'palm'] + [b.name for b in ALL]
