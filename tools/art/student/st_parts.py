# Small parts shared by the outfits: collar, belt, sneakers, hands. High meshes come from fields or grids.
from st_body import *

def grid_faces(n, m, wrap=False):
    """Quads of an n x m vertex grid (row major); wrap closes the rows."""
    q = []
    for i in range(n - 1):
        for j in range(m if wrap else m - 1):
            a = i * m + j; b = i * m + (j + 1) % m; q.append((a, b, b + m, a + m))
    return np.array(q)

def out_of(fn, P, gap, n=8):
    """Push points out of a field until they clear it by `gap`."""
    P = np.array(P, float)
    for _ in range(n):
        d = attr(fn, P); g = gradient(fn, P); P += g * np.maximum(gap - d, 0)[:, None]
    return P

# ---------------------------------------------------------------- shirt collar
def collar(surface, cols=57, spread=1., gap=.10, thick=.0032, tip=(.041, 1.046, .088), lift=0.):
    """Stand and folded leaf around the neck. Returns verts, quads (closed skin, grid like)."""
    def loop(points, n):
        P = spline(np.array(points, float), 400); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        return np.stack([np.interp(np.linspace(0, L[-1], n), L, P[:, c]) for c in range(3)], 1)
    def both(half):                                     # half runs from the back centre to the left front
        h = np.array(half, float); r = h[::-1].copy(); r[:, 0] *= -1; return np.concatenate([r[:-1], h])
    y = lift
    base = loop(both([(0, 1.106 + y, -.063), (.036, 1.104 + y, -.047), (.053, 1.099 + y, -.010), (.044, 1.091 + y, .030), (gap * .10, 1.083 + y, .049)]), cols)
    top = loop(both([(0, 1.134 + y, -.060), (.036, 1.131 + y, -.045), (.052, 1.125 + y, -.008), (.042, 1.115 + y, .030), (gap * .07, 1.106 + y, .0475)]), cols)
    edge = loop(both([(0, 1.096 + y, -.086), (.047, 1.093 + y, -.066), (.074, 1.088 + y, -.012), (.068, 1.074 + y, .046), (tip[0], tip[1] + y, tip[2])]), cols)
    rows = [base, base * .5 + top * .5, top]
    fold = top + (edge - top) * .10; fold[:, 1] = top[:, 1] + .0035
    leaf = [fold]
    for t in (.30, .55, .80, 1.):
        P = top + (edge - top) * t; P[:, 1] += .010 * math.sin(math.pi * t) * (1 - .3 * t); leaf.append(P)
    outer = [out_of(surface, P, .0035 + thick) for P in leaf]
    under = [out_of(surface, P + (0, -thick * .7, 0), .0030) for P in leaf[::-1]]
    G = np.array(rows + outer + under); n, m = G.shape[:2]
    return G.reshape(-1, 3), grid_faces(n, m)

# ---------------------------------------------------------------- belt
def belt(rows, y0, y1, thick=.0045, cols=72, grow=.004):
    """Band around a superelliptic column given by `rows` (as in stack)."""
    R = np.asarray(sorted(rows), float); D = spline(R, 400); P = []
    a = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    prof = [(y0, -.004), (y0, thick * .7), (y0 + .003, thick), (y1 - .003, thick), (y1, thick * .7), (y1, -.004)]
    for y, o in prof:
        w, d, z, e = (np.interp(y, D[:, 0], D[:, c]) for c in (1, 2, 3, 4))
        c, s = np.cos(a), np.sin(a); r = (np.abs(c) ** e + np.abs(s) ** e) ** (-1 / e)
        P.append(np.stack([c * r * (w + grow + o), np.full(cols, y), s * r * (d + grow + o) + z], 1))
    return np.concatenate(P), grid_faces(len(prof), cols, True)[:, ::-1]

# ---------------------------------------------------------------- sneaker (foot frame: ankle at the origin, ground at y = -FOOTH)
K = 1.13                                                 # a touch larger than life
def _g(q): x, y, z = q; return x / F(K), (y + F(FOOTH)) / F(K), z / F(K)
def last(q):
    """The foot-shaped volume above the sole."""
    x, y, z = q
    bed = smin(capsule(q, (0, .036, -.038), (0, .034, .030), .0350, .0360), ell(q, (.001, .030, .072), (.0385, .030, .046)), .030)
    throat = capsule(q, (0, .056, -.010), (0, .038, .066), .0250, .0205)
    collar_ = capsule(q, (0, .052, -.030), (0, .082, -.034), .0345, .0325)
    return smin(smin(bed, throat, .024), collar_, .030)
def upper(q0):
    q = _g(q0); x, y, z = q; d = last(q)
    d = smax(d, F(.013) - y, .004)
    rim = y - (F(.083) - F(.55) * np.clip(z + .030, 0, .03)); d = smax(d, rim, .004)
    hole = capsule(q, (0, .070, -.031), (0, .12, -.033), .0270, .0285); d = cut(d, hole, .003)
    # toe cap ridge, eyestay, heel strip
    toe = np.abs(length(x * F(.9), z - F(.052)) - F(.043)) - F(.0011); d = np.where((y > .012) & (z > .055), smin(d, smax(toe, np.abs(d) - F(.0014), .001), .0012), d)
    stay = ribbon(q, [(.0150, .0735, .010), (.0165, .0665, .032), (.0175, .0585, .053)], .0058, .0040, (.55, .8, .2), n=8); d = smin(d, stay, .0015)
    stay = ribbon(q, [(-.0150, .0735, .010), (-.0165, .0665, .032), (-.0175, .0585, .053)], .0058, .0040, (-.55, .8, .2), n=8); d = smin(d, stay, .0015)
    d = smin(d, box(q, (0, .050, -.0705), (.0085, .026, .0022), .002, euler(rx=4)), .002)
    return d * F(K)
def upper_plain(q0):
    """Closed, smooth stand-in for the game mesh (the opening sits inside the trouser leg)."""
    q = _g(q0); x, y, z = q; d = smax(last(q), F(.010) - y, .003); d = smax(d, y - (F(.084) - F(.55) * np.clip(z + .030, 0, .03)), .006)
    return np.minimum(d * F(K), tongue(q0))
def upper_low(q0):
    """The game shoe: closed and lower, so nothing pokes through the trouser hem."""
    q = _g(q0); x, y, z = q; d = smax(last(q), F(.010) - y, .003); return smax(d, y - (F(.076) - F(.70) * np.clip(z + .024, 0, .06)), .010) * F(K)
def sole_plain(q0):
    q = _g(q0); x, y, z = q
    out = length(x, np.maximum(np.abs(z - F(.018)) - F(.052), 0)) - F(.0405) + F(.0030) * np.exp(-((z - F(.006)) / F(.020)) ** 2)
    d = smax(out, np.abs(y - F(.0095)) - F(.0095), .002); toe = smax(length(x, np.maximum(-(z - F(.066)), 0), (z - F(.066)) * (z > .066)) - F(.0410), np.abs(y - F(.014)) - F(.0125), .003)
    return smin(d, smax(toe, F(.050) - z, .003), .004) * F(K)
def tongue(q0):
    q = _g(q0)
    return ribbon(q, [(0, .099, -.010), (0, .086, .000), (0, .074, .026), (0, .062, .054)], (.017, .016, .013, .011), .0028, (0, .75, .6), n=10) * F(K)
def sole(q0):
    q = _g(q0); x, y, z = q
    out = np.minimum(length(x, np.maximum(np.abs(z - F(.018)) - F(.052), 0)) - F(.0405), F(9))
    waist = F(.0030) * np.exp(-((z - F(.006)) / F(.020)) ** 2); out = out + waist
    band = np.abs(y - F(.0095)) - F(.0095)
    d = length(np.maximum(out + F(.002), 0), np.maximum(band + F(.002), 0)) + np.minimum(np.maximum(out + F(.002), band + F(.002)), 0) - F(.002)
    toe = smax(length(x, np.maximum(-(z - F(.066)), 0), (z - F(.066)) * (z > .066)) - F(.0410), np.abs(y - F(.014)) - F(.0125), .003)
    d = smin(d, smax(toe, F(.050) - z, .003), .003)
    groove = np.abs(y - F(.0125)) - F(.0007); d = smax(d, -smax(groove, np.abs(out) - F(.0012), .0005), .0006)
    return d * F(K)
def laces(q0):
    q = _g(q0); d = None
    for i in range(2, 5):                                 # the upper rows lie under the trouser leg
        t = i / 4; y, z, w = .0790 - t * .0140, .012 + t * .042, .0140 + t * .0030
        a = tube(q, [(-w, y - .0058, z - .001), (-w * .45, y, z), (w * .45, y, z + .002), (w, y - .0058, z + .001)], [.0022] * 4, 8)
        d = a if d is None else np.minimum(d, a)
    return d * F(K)                                       # the bow stays under the trouser leg

def footwear(p):
    """What the trouser legs rest on."""
    d = None
    for s in (-1, 1):
        q = to_foot(p, s); e = np.minimum(upper_plain(q), sole_plain(q)); d = e if d is None else np.minimum(d, e)
    return d

# ---------------------------------------------------------------- hands (hand frame: wrist at the origin, fingers down -y, palm to +x for the right hand's inside)
def hand(curl=(18, 22, 16), thumb=28, spread=5., fist=0.):
    """Left hand hanging down: thumb forward (+z), palm facing the body (-x). Returns a field."""
    def rot(ax, a): return euler(**{ax: a})
    fingers = [(.0188, .0340, .0084, .98), (.0063, .0370, .0088, 1.04), (-.0065, .0355, .0085, 1.0), (-.0184, .0310, .0075, .84)]
    segs = []
    for i, (z, y, r, k) in enumerate(fingers):
        p = np.array([-.0005, -.0365 - (.0015 if i in (1, 2) else 0), z]); a = 0.; sp = spread * (1.5 - i) / 1.5
        for j, L in enumerate((.0215, .0150, .0125)):
            a += curl[j] * (1 + .10 * i)
            d = euler(rx=0) @ np.array([-math.sin(rad(a)), -math.cos(rad(a)), 0]); d = rot('rx', -sp) @ d
            q = p + d * L * k; segs.append((p, q, r * (1 - .08 * j), r * (1 - .08 * (j + 1)))); p = q
    t0 = np.array([.0010, -.0100, .0175]); dirs = [(-.10, -.55, .83), (-.18 - fist * .35, -.86, .48 - fist * .3), (-.20 - fist * .6, -.95, .22 - fist * .4)]
    p = t0; tseg = []
    for (dx, dy, dz), L, r in zip(dirs, (.0225, .0175, .0140), (.0105, .0088, .0080)):
        d = np.array([dx, dy, dz]); d /= np.linalg.norm(d); q = p + d * L; tseg.append((p, q, r, r * .92)); p = q
    def f(q):
        palm = box(q, (0, -.0200, .0005), (.0112, .0210, .0245), .0105)
        palm = smin(palm, ell(q, (-.0015, -.0170, .0140), (.0125, .0170, .0110)), .010)
        wrist = capsule(q, (0, .045, 0), (0, -.004, 0), .0215, .0195); x, y, z = q
        d = smin(palm, wrist, .018)
        fan = None
        for i in range(0, len(segs), 3):                  # each finger is one clean tapered tube
            g = None
            for a, b, r0, r1 in segs[i:i + 3]: c = capsule(q, a, b, r0, r1); g = c if g is None else np.minimum(g, c)
            fan = g if fan is None else smin(fan, g, .0022)
        g = None
        for a, b, r0, r1 in tseg: c = capsule(q, a, b, r0, r1); g = c if g is None else np.minimum(g, c)
        return smin(smin(d, fan, .0065), g, .0085)
    return f
