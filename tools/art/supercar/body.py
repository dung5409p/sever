# The Lamborghini Aventador as distance fields. x to the side (mirrored), y up, z forward from the middle of the wheelbase, metres.
import math
import numpy as np
from numba import njit
from skins import load, STEP, TOP_, SIDE_, FRONT_, REAR_

J = njit(fastmath=True)
Z0, Z1, NT = -2.6, 2.7, 4096
AFT = .150          # the model is centred on the car, which reaches further ahead of the front axle than behind the rear one


# ------------------------------------------------------------------ curves
def line(pts, w=.10, lo=Z0, hi=Z1):
    """Straight runs through (t, value) with corners eased over w."""
    P = np.array(sorted(pts), float); t = np.linspace(lo, hi, NT); h = t[1] - t[0]; n = max(1, int(w / h / 2)) | 1; m = 3 * (n // 2) + 2
    q = np.arange(-m, NT + m) * h + lo; v = np.interp(q, P[:, 0], P[:, 1]); a, b, y, z = P[0], P[1], P[-2], P[-1]
    v = np.where(q < a[0], a[1] + (q - a[0]) * (b[1] - a[1]) / (b[0] - a[0]), v); v = np.where(q > z[0], z[1] + (q - z[0]) * (z[1] - y[1]) / (z[0] - y[0]), v)
    k = np.ones(n) / n
    for _ in range(3): v = np.convolve(v, k, 'same')
    return v[m:m + NT].copy()


@J
def tab(T, t):
    u = (t - Z0) * ((NT - 1) / (Z1 - Z0)); i = int(u); i = 1 if i < 1 else NT - 3 if i > NT - 3 else i; f = u - i
    a, b, c, d = T[i - 1], T[i], T[i + 1], T[i + 2]
    return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))


@J
def clip(v, a, b): return a if v < a else b if v > b else v
@J
def step(a, b, v): t = clip((v - a) / (b - a), 0., 1.); return t * t * (3 - 2 * t)
@J
def smin(a, b, k): h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25
@J
def smax(a, b, k): h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25
@J
def hinge(t, w): return (t + math.sqrt(t * t + w * w)) * .5
@J
def rint2(r, a, b): p, q = max(a + r, 0.), max(b + r, 0.); return min(max(a, b), -r) + math.sqrt(p * p + q * q)
@J
def rint3(r, a, b, c): p, q, s = max(a + r, 0.), max(b + r, 0.), max(c + r, 0.); return min(max(a, max(b, c)), -r) + math.sqrt(p * p + q * q + s * s)
@J
def rint4(r, a, b, c, d): p, q, s, t = max(a + r, 0.), max(b + r, 0.), max(c + r, 0.), max(d + r, 0.); return min(max(max(a, b), max(c, d)), -r) + math.sqrt(p * p + q * q + s * s + t * t)
@J
def capsule(x, y, z, ax, ay, az, bx, by, bz, ra, rb):
    dx, dy, dz = bx - ax, by - ay, bz - az; x, y, z = x - ax, y - ay, z - az; t = clip((x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz), 0., 1.)
    x, y, z = x - t * dx, y - t * dy, z - t * dz; return math.sqrt(x * x + y * y + z * z) - ra - t * (rb - ra)


@J
def poly(P, u, v):
    """Signed distance to a closed outline."""
    d = 1e9; s = 1.; j = len(P) - 1
    for i in range(len(P)):
        ax, ay, bx, by = P[i, 0], P[i, 1], P[j, 0], P[j, 1]; ex, ey, wx, wy = bx - ax, by - ay, u - ax, v - ay
        t = clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0., 1.); qx, qy = wx - ex * t, wy - ey * t; q = qx * qx + qy * qy
        if q < d: d = q
        c1, c2, c3 = v >= ay, v < by, ex * wy > ey * wx
        if (c1 and c2 and c3) or not (c1 or c2 or c3): s = -s
        j = i
    return s * math.sqrt(d)


@J
def pline(P, u, v):
    d = 1e9
    for i in range(len(P) - 1):
        ax, ay = P[i]; ex, ey, wx, wy = P[i + 1, 0] - ax, P[i + 1, 1] - ay, u - ax, v - ay; t = clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0., 1.); d = min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
    return math.sqrt(d)


def outline(pts, r=0., n=5, half=False):
    """Closed outline with every corner replaced by an arc of radius r; half mirrors an x >= 0 outline."""
    P = [np.array(p, float) for p in pts]
    if half: P = P + [np.array((-p[0], p[1])) for p in P[::-1] if p[0] > 1e-6]
    if r <= 0: return np.array(P)
    out = []
    for i, p in enumerate(P):
        a, b = P[i - 1] - p, P[(i + 1) % len(P)] - p; la, lb = np.linalg.norm(a), np.linalg.norm(b); a, b = a / la, b / lb
        ang = math.acos(np.clip(a @ b, -1, 1)); t = min(r / math.tan(ang / 2), .45 * la, .45 * lb); r_ = t * math.tan(ang / 2)
        if abs(math.pi - ang) < .02: out.append(p); continue
        c = p + (a + b) / np.linalg.norm(a + b) * (r_ / math.sin(ang / 2)); s, e = p + a * t - c, p + b * t - c
        A0 = math.atan2(s[1], s[0]); A1 = math.atan2(e[1], e[0]); dA = (A1 - A0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(n + 1): q = A0 + dA * k / n; out.append(c + r_ * np.array((math.cos(q), math.sin(q))))
    return np.array(out)


def inset(q, d):
    """The outline moved inwards by d, corners kept."""
    q = np.asarray(q, float); x, y = q[:, 0], q[:, 1]; q = q if (x * np.roll(y, -1) - np.roll(x, -1) * y).sum() > 0 else q[::-1]; e = np.roll(q, -1, 0) - q; n = np.column_stack([e[:, 1], -e[:, 0]]) / np.linalg.norm(e, axis=1, keepdims=True); m = np.roll(n, 1, 0); return q - d * (n + m) / (1 + (n * m).sum(1, keepdims=True))


def planes(inside, *tri):
    """Unit normals and offsets of the faces through three points each, turned away from `inside`."""
    out = []
    for a, b, c in tri: a, b, c = (np.array(p, float) for p in (a, b, c)); n = np.cross(b - a, c - a); n /= np.linalg.norm(n); s = 1 if n @ (np.array(inside) - a) < 0 else -1; out.append(np.r_[n, n @ a] * s)
    return np.array(out)


# ------------------------------------------------------------------ height maps
SK = load()
def slopes(M):
    a, b = np.gradient(M, STEP); return 1 / np.sqrt(1 + a * a + b * b)
MT, MS, MF, MR = (np.ascontiguousarray(SK[k], dtype=np.float64) for k in ('top', 'side', 'front', 'rear'))
KT, KS, KF, KR = (np.ascontiguousarray(slopes(M)) for M in (MT, MS, MF, MR))
TU, TV, SU, SV, FU, FV, RU, RV = TOP_[0][0], TOP_[1][0], SIDE_[0][0], SIDE_[1][0], FRONT_[0][0], FRONT_[1][0], REAR_[0][0], REAR_[1][0]


@J
def cub(M, i, j, f): a, b, c, d = M[i, j - 1], M[i, j], M[i, j + 1], M[i, j + 2]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
@J
def look(M, u, v):
    """Smooth height; past the border the edge value is kept."""
    n, m = M.shape; u = clip(u / STEP, 1., n - 2.001); v = clip(v / STEP, 1., m - 2.001); i, j = int(u), int(v); f, g = u - i, v - j
    a, b, c, d = cub(M, i - 1, j, g), cub(M, i, j, g), cub(M, i + 1, j, g), cub(M, i + 2, j, g); return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
@J
def near(M, u, v):
    n, m = M.shape; u = clip(u / STEP, 0., n - 1.001); v = clip(v / STEP, 0., m - 1.001); i, j = int(u), int(v); f, g = u - i, v - j
    return (M[i, j] * (1 - g) + M[i, j + 1] * g) * (1 - f) + (M[i + 1, j] * (1 - g) + M[i + 1, j + 1] * g) * f


@J
def top_y(x, z): return look(MT, x - TU, z - TV)
@J
def side_x(y, z): return look(MS, z - SU, y - SV)
@J
def nose_z(x, y): return look(MF, x - FU, y - FV)
@J
def tail_z(x, y): return look(MR, x - RU, y - RV)
@J
def over(x, y, z): return (y - top_y(x, z)) * near(KT, x - TU, z - TV)
@J
def beside(x, y, z): return (x - side_x(y, z)) * near(KS, z - SU, y - SV)
@J
def ahead(x, y, z): return (z - nose_z(x, y)) * near(KF, x - FU, y - FV)
@J
def behind(x, y, z): return (tail_z(x, y) - z) * near(KR, x - RU, y - RV)


# ------------------------------------------------------------------ measured outlines
FLOOR = line([(2.6, .098), (1.75, .102), (.9, .110), (-1.45, .114), (-1.80, .160), (-2.05, .215), (-2.4, .30)], .16)
ROUND = line([(2.6, .035), (1.55, .045), (1.12, .040), (.97, .004), (-.40, .004), (-.75, .008), (-1.05, .014), (-1.55, .016), (-1.80, .008), (-1.95, .004), (-2.5, .004)], .10)      # top to flank
WF, WR = (1.350, .334, .374), (-1.350, .357, .386)      # wheel openings: z, y, radius
INTAKE = outline([(.416, .350), (.392, .288), (.484, .184), (.670, .201), (.838, .233), (.742, .411), (.560, .369)], .006)      # front (x, y)
CHIN = outline([(0, .226), (.170, .238), (.337, .255), (.432, .124), (.425, .02), (0, .02)], .004, half=True)
LAMP = outline([(.825, 1.814), (.565, 2.100), (.553, 2.176), (.665, 2.216), (.772, 2.130)], .008)                               # top (x, z)
VENT = outline([(.770, 1.270), (.575, 1.392), (.615, 1.428), (.748, 1.330)], .004)
SCOOP = outline([(-.374, .782), (-.306, .620), (-.190, .360), (-.215, .334), (-.392, .350), (-.612, .738)], .008)               # side (z, y)
PILLAR = outline([(-.440, 1.016), (-.885, .899), (-.650, .886), (-.540, .884), (-.462, .955)], .005)
COMB = outline([(-1.000, .532), (-.850, .334), (-.984, .158), (-.955, .240), (-.948, .400), (-.968, .480)], .003)
SILL = outline([(.866, .216), (.752, .130), (-.160, .124), (-.160, .131)], .002)
ENGINE = outline([(0, -.908), (.264, -.822), (.379, -.919), (.446, -1.660), (.285, -1.766), (0, -1.823)], .006, half=True)      # top (x, z)
TAIL = outline([(.366, .766), (.524, .710), (.690, .706), (.862, .704), (.852, .766), (.716, .776), (.594, .785), (.475, .781)], .003)                      # rear (x, y)
RGRILLE = outline([(.429, .634), (.376, .512), (.542, .501), (.700, .502), (.856, .506), (.880, .535), (.858, .652), (.640, .648)], .006)
TUNNEL = outline([(0, .402), (.344, .397), (.522, .298), (.600, .02), (0, .02)], .004, half=True)
VALANCE = np.array([(.40, .299), (.522, .298), (.807, .273), (.900, .313), (.938, .256), (1.1, .16)])                          # lower edge of the painted bumper
SCREEN = outline([(0, 1.524), (.277, 1.488), (.50, 1.380), (.66, 1.297), (.792, 1.236), (.684, .860), (.546, .436), (.28, .536), (0, .561)], .006, half=True)
SCUTTLE = outline([(0, 1.594), (.277, 1.556), (.50, 1.424), (.66, 1.320), (.796, 1.244), (.69, 1.10), (0, 1.20)], .004, half=True)
PANES = outline([(1.066, .788), (.930, .757), (.790, .738), (.500, .765), (.200, .800), (-.100, .833), (-.184, .845), (-.350, .860), (-.520, .872), (-.420, 1.024), (-.219, 1.036), (.000, 1.033), (.238, 1.020), (.462, .985), (.690, .929), (.870, .857)], .006)
POSTS = (np.array([(.770, .72), (.752, .845), (.735, .93)]), np.array([(-.180, .82), (-.222, 1.06)]))          # dividers of the side glass (z, y)
HANDLE = outline([(-.270, .757), (-.250, .7575), (-.064, .743), (-.041, .726), (-.060, .714), (-.212, .723)], .003)                      # door handle slot (z, y)
GUIDE = np.array([(.817, 1.858), (.806, 1.935), (.783, 2.021), (.733, 2.107), (.695, 2.184), (.668, 2.203), (.651, 2.194), (.622, 2.070), (.647, 2.046), (.687, 2.128), (.767, 2.000), (.784, 1.907)])      # daytime light, top (x, z)
GUIDE = inset(GUIDE, .004)
WIPER, WARM = np.array([(.160, 1.505), (.625, 1.297)]), np.array([(.075, 1.560), (.160, 1.512), (.400, 1.3985)])          # blade and its arm, top (x, z)
YT0 = [(-.052, .0235), (-.036, .0235), (-.006, .0045), (.050, .0045), (.050, -.0045), (-.006, -.0045), (-.036, -.0235), (-.052, -.0235), (-.022, 0)]      # one tail arrow
YT = outline(YT0, .001); YAT = ((.530, .745), (.650, .743), (.770, .737))


# ------------------------------------------------------------------ skins
@J
def arch(x, y, z):
    zc, yc, r = WF if z > 0 else WR; u, v = z - zc, y - yc
    return max(math.sqrt(u * u + v * v) - r, .62 - x)


@J
def socket(x, y, z): return (.0194 * (x - .828) + .0616 * (y - .678) + .0330 * (z - 1.808)) * 13.77     # the headlamp's facet


@J
def hull(x, y, z):
    s = rint2(tab(ROUND, z), over(x, y, z), beside(x, y, z))
    if z > 1.45: s = rint2(.004, s, ahead(x, y, z))
    if z < -1.40: s = rint2(.004, s, behind(x, y, z))
    return rint2(.010, s, tab(FLOOR, z) - y)


@J
def shell(x, y, z): return hull(x, y, z)


@J
def hollow(s, flat, depth): return max(flat, -(s + depth))


@J
def openings(x, y, z, s):
    """Everything taken out of the closed skin, as one field: negative where there is air. s is the skin distance."""
    c = arch(x, y, z)
    if z > .60:
        if z > 1.7: n = ahead(x, y, z); c = min(c, min(hollow(n, poly(INTAKE, x, y), .13), hollow(n, poly(CHIN, x, y), .17)))
        if z > 1.7 and y > .45: c = min(c, hollow(s, max(poly(LAMP, x, z), -socket(x, y, z) - .060), .046 - .028 * step(.002, -.006, (x - .622) * .945 - (z - 2.070) * .327)))
        if y > .70: c = min(c, hollow(s, poly(VENT, x, z), .020))
    if -1.1 < z < .95:
        if x > .55: b = beside(x, y, z); c = min(c, min(min(hollow(b, poly(SCOOP, z, y), .20), hollow(b, poly(COMB, z, y), .030)), hollow(b, poly(SILL, z, y), .022)))
        if y > .80 and x > .5: c = min(c, hollow(s, poly(PILLAR, z, y), .085))
        if y > .69 and x > .9 and z < .0: c = min(c, hollow(s, poly(HANDLE, z, y) + .0055, .015))
    if z < -.75 and y > .70: c = min(c, hollow(over(x, y, z), poly(ENGINE, x, z), .110))
    if z < -1.5:
        n = behind(x, y, z); c = min(c, min(min(hollow(n, poly(TAIL, x, y), .034), hollow(n, poly(RGRILLE, x, y), .075)), max(poly(TUNNEL, x, y), z + 1.78)))
    return c


@J
def grille(x, y, z):
    """Positive on the back walls that carry mesh, zero along their edges."""
    if z > 1.7: n = ahead(x, y, z); return max(-(poly(INTAKE, x, y) + n + .13), min(-(poly(CHIN, x, y) + n + .17), y - .176)) if n > -.24 else -1.
    if z < -1.5: n = behind(x, y, z); return -(poly(RGRILLE, x, y) + n + .075) if n > -.14 else -1.
    if -1.1 < z < .3 and x > .55:
        n = beside(x, y, z)
        if y < .55 and z < -.80: return -(poly(COMB, z, y) + n + .030) if n > -.07 else -1.
        return -(poly(SCOOP, z, y) + n + .20) if n > -.28 else -1.
    return -1.


@J
def body(x, y, z):
    s = shell(x, y, z)
    return s if s > .10 else smax(s, -openings(x, y, z, s), .0025)


# ------------------------------------------------------------------ the rest of the car
@J
def wheels(x, y, z):
    zc, yc, r, w, xo = (1.350, .3305, .3305, .255, .985) if z > 0 else (-1.350, .3545, .3545, .335, 1.012)
    return rint3(.02, math.sqrt((z - zc) ** 2 + (y - yc) ** 2) - r, x - xo, xo - w - x)


@J
def splitter(x, y, z):
    e = ahead(x, .110, z); lip = rint4(.003, abs(y - .094) - .007, e - .014, 1.735 - z, x - side_x(.15, z) - .006)
    q = 2.436 - .085 * x; tray = rint4(.003, x - .428 - .35 * (y - .10), y - .118 - .050 * step(-.01, .12, q - z), .098 - y, max(z - q, 2.12 - z))          # black chin between the lips
    k = -.880 * (x - .742) - .475 * (y - .411); n = ahead(x, y, z); fin = rint4(.003, abs(k - .030) - .026, abs(n + .020 + .35 * k) - .004, poly(INTAKE, x, y) + .001, y - .420)              # dark flap in the outer end of the intake
    return min(min(lip, tray), fin)
@J
def skirt(x, y, z):
    return rint4(.003, abs(y - .098) - .007, x - side_x(.17, z) - .004 - .010 * step(.5, -.8, z), max(-.945 - z, z - .955), .62 - x)
@J
def diffuser(x, y, z):
    roof = .118 + .235 * hinge(-1.60 - z, .06); pan = rint4(.003, abs(y - roof) - .007, x - .600 + .20 * (y - .15), z + 1.50, -(z + 2.135 + .02 * x))
    k = min(abs(x - .262), abs(x - .405)); fin = rint4(.0025, k - .005, max(.118 + .30 * hinge(-1.98 - z, .02) - y, y - roof - .012), z + 1.62, -(z + 2.185 - .10 * x * x)); k2 = rint4(.0025, abs(x - .118) - .005, max(.118 + .30 * hinge(-1.98 - z, .02) - y, y - roof - .012), z + 1.62, -(z + 2.185))
    wedge = rint4(.004, abs(y - .185 - .25 * hinge(x - .80, .03)) - .014, x - .930, .56 - x, max(-(z - tail_z(x, .30) - .005), z + 1.735))                  # ledge under the corner
    return min(min(pan, min(fin, k2)), wedge)
@J
def wing(x, y, z):
    c = -2.222 + .30 * hinge(x - .10, .22) ** 1.35; h = .100 - .036 * step(.0, .72, x); t = (z - c) / h; mid = 1.094 - .012 * x * x - .010 * t * t - .016 * t; foil = abs(y - mid) - .0105 * math.sqrt(max(1.0 - t * t, .0)) * (1.05 + .25 * t)
    f = max(max(foil * .9, abs(z - c) - h), x - .706 + .012 * t)
    lean = z + 2.142 + .10 * (y - .83); post = rint4(.003, abs(x - .338) - .0055, abs(lean) - .040 - .055 * hinge(y - 1.045, .02) - .10 * hinge(.87 - y, .02), y - 1.108, .79 - y)
    clamp = rint4(.003, abs(x - .338) - .012, abs(z - c + .004) - .070, abs(y - mid - .006) - .009, abs(x) - 1.); return min(f, min(post, clamp))
@J
def carbon(x, y, z): return min(min(splitter(x, y, z), skirt(x, y, z)), min(diffuser(x, y, z), wing(x, y, z)))
E_, F_, K_, A_, O_, G_, H_ = (.842, .846, .800), (1.048, .858, .812), (.905, .848, .872), (.888, .912, .738), (1.025, .906, .738), (.880, .798, .757), (1.035, .825, .745)      # inner corner, tip, front corner, top inner, top outer, foot inner, foot outer
HEAD = planes((.95, .855, .78), (A_, O_, (.95, .907, .82)), (F_, K_, (.958, .909, .772)), (K_, E_, A_), (F_, O_, (1.045, .858, .70)), (F_, H_, (1.045, .858, .70)), (E_, A_, (.842, .846, .70)), (E_, G_, (.842, .846, .70)), (F_, K_, G_), (K_, E_, G_))
SOFT = np.array([.03, .030, .016, .006, .006, .006, .006, .0025, .0025])          # how gently each face meets the ones before it


@J
def fold(x, y, z): return y - (.846 + .032 * (x - .842) + .038 * max(x - .905, 0.))          # the line round the housing: colour above, black below
@J
def mirror_case(x, y, z):
    """The housing without its back: a wedge with one fold running round it."""
    d = -1.
    for i in range(len(HEAD)): d = smax(d, HEAD[i, 0] * x + HEAD[i, 1] * y + HEAD[i, 2] * z - HEAD[i, 3], SOFT[i])
    return d
@J
def mirror_head(x, y, z): d = mirror_case(x, y, z); r = .738 + .06 * (y - .855) - z; return max(smax(d, r, .005), -max(d + .008, -(r + .005)))
@J
def mirror_arm(x, y, z):
    t = clip((y - .69) / .13, 0., 1.); return rint3(.007, abs(x - .893 - .010 * t) - .020 + .003 * t, abs(z - .728 - .066 * t) - .046 + .010 * t, abs(y - .755) - .070) * .88
@J
def wiper(x, y, z):
    if y < .70 or z < 1.2: return 1.
    s = over(x, y, z); return min(rint3(.0015, pline(WIPER, x, z) - .0045, s - .015, -s - .004), rint3(.002, pline(WARM, x, z) - .0105 + .012 * clip(x - .10, 0., .30), s - .025, .012 - s + .1 * hinge(.11 - x, .01)))


@J
def lamps(x, y, z):
    """Light guides standing in the recesses: positive half is white, tail red."""
    if z > 0:
        if y < .47 or z < 1.7: return 1.
        k = socket(x, y, z); return max(poly(GUIDE, x, z), max(k + .012, -(k + .032)))
    if z > -1.88 or y < .6: return 1.
    n = behind(x, y, z); d = 1.
    for cx, cy in YAT: d = min(d, poly(YT, x - cx, y - cy))
    return max(d, max(n + .010, -(n + .040)))
@J
def exhaust(x, y, z):
    """One wide six-sided outlet in the middle."""
    v = y - .313; r = max((x - .200) * .634 + abs(v) * .773, abs(v) - .041) if x > .10 else abs(v) - .041; return rint2(.002, max(r, -(r + .0065)), max(z + 1.98, -(z + 2.212 + .90 * v) * .74))
@J
def slats(x, y, z):
    """Three broad louvres and the cover behind them, bent back in the middle."""
    if z > -.80 or z < -1.86 or y < .70: return 1.
    s = over(x, y, z); e = poly(ENGINE, x, z); q = z + .115 * step(.34, .0, x) * 0. + .060 * (1 - min(x / .30, 1.)) - .030 * step(.28, .40, x); d = 1.
    for a, b in ((-.880, -1.122), (-1.085, -1.360), (-1.320, -1.618)):
        f = clip((a - q) / (a - b), 0., 1.); d = min(d, max(max(abs(s + .006 + .058 * (1 - f)) - .006, max(q - a, b - q)), e + .006))
    cover = max(max(abs(s + .034 + .028 * step(-1.60, -1.72, q)) - .006, q + 1.600), e - .001); vent = max(abs(x - .150) - .085, abs(z + 1.735 - .10 * x) - .020); return min(d, max(cover, -vent))


@J
def everything(x, y, z):
    a = min(min(body(x, y, z), wheels(x, y, z)), min(min(carbon(x, y, z), wiper(x, y, z)), min(mirror_head(x, y, z), mirror_arm(x, y, z))))
    return min(a, min(min(lamps(x, y, z), exhaust(x, y, z)), slats(x, y, z)))


PAINT, BLACK, CARBON, GLASS, MESH, WHITE, RED, METAL, RUBBER = range(9)


@J
def glazing(x, y, z):
    """(black, glass) fields over the skin: positive inside, zero along the borders."""
    if y < .60: return -1., -1.
    a, b = -poly(SCREEN, x, z), -poly(SCUTTLE, x, z); black, glass = max(a, b), min(a - .020, 1.)
    if x > .52 and z < 1.10:
        c = -poly(PANES, z, y); black = max(black, c); posts = min(pline(POSTS[0], z, y), pline(POSTS[1], z, y)); glass = max(glass, min(c - .013, posts - .009))
    return black, glass


@J
def lower(x, y, z):
    """Positive on the unpainted plastic below the rear bumper."""
    if z > -1.66 or y > .45: return -1.
    d = 1e9; s = -1.
    for i in range(len(VALANCE) - 1):
        ax, ay, bx, by = VALANCE[i, 0], VALANCE[i, 1], VALANCE[i + 1, 0], VALANCE[i + 1, 1]
        if ax <= x < bx: s = 1. if y < ay + (x - ax) * (by - ay) / (bx - ax) else -1.
    return s * pline(VALANCE, x, y)


@J
def region(x, y, z):
    """Surface kind of the main body at a point on it."""
    s = shell(x, y, z)
    if s + openings(x, y, z, s) < -.005: return MESH if grille(x, y, z) > 0 else BLACK
    k, g = glazing(x, y, z)
    return GLASS if g > 0 else BLACK if k > 0 or lower(x, y, z) > 0 else PAINT


@J
def material(x, y, z):
    """What the finished car is made of at a surface point (preview)."""
    d = [body(x, y, z), wheels(x, y, z), carbon(x, y, z), mirror_head(x, y, z), mirror_arm(x, y, z), lamps(x, y, z), exhaust(x, y, z), slats(x, y, z), wiper(x, y, z)]; k = 0
    for i in range(1, 9):
        if d[i] < d[k]: k = i
    if k == 0: return region(x, y, z)
    if k == 5: return WHITE if z > 0 else RED
    if k == 3 and fold(x, y, z) < 0: return BLACK
    return (RUBBER, CARBON, PAINT, CARBON, RED, METAL, BLACK, BLACK)[k - 1]
