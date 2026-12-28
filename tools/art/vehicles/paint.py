# Material layers for the car bodies, evaluated at 3D surface points.
from car import *

lin = lambda *c: np.array([(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in c], F)


def sd_poly(a, b, pts, r=0.):
    """Signed distance (2D) to a closed polygon, grown by r."""
    P = np.asarray(pts, float); d = np.full(a.shape, 1e9, F); s = np.ones(a.shape, F)
    for i in range(len(P)):
        p, q = P[i], P[i - 1]; e = q - p; wx, wy = a - F(p[0]), b - F(p[1])
        t = np.clip((wx * F(e[0]) + wy * F(e[1])) / F(max(e @ e, 1e-12)), 0, 1); bx, by = wx - t * F(e[0]), wy - t * F(e[1])
        d = np.minimum(d, bx * bx + by * by)
        c1, c2, c3 = b >= F(p[1]), b < F(q[1]), F(e[0]) * wy > F(e[1]) * wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d) - F(r)


def sd_line(a, b, pts, closed=False, smooth=0):
    """Distance (2D) to a polyline; smooth > 0 resamples it as a spline first."""
    P = np.asarray(pts, float)
    if smooth: P = spline(np.column_stack([P, np.zeros(len(P))]), smooth)[:, :2]
    if closed: P = np.vstack([P, P[:1]])
    d = np.full(a.shape, 1e9, F)
    for p, q in zip(P[:-1], P[1:]):
        e = q - p; wx, wy = a - F(p[0]), b - F(p[1]); t = np.clip((wx * F(e[0]) + wy * F(e[1])) / F(max(e @ e, 1e-12)), 0, 1)
        d = np.minimum(d, (wx - t * F(e[0])) ** 2 + (wy - t * F(e[1])) ** 2)
    return np.sqrt(d)


def sd_box(a, b, ca, cb, ha, hb, r=0.):
    x, y = np.abs(a - F(ca)) - F(ha - r), np.abs(b - F(cb)) - F(hb - r)
    return np.sqrt(np.maximum(x, 0) ** 2 + np.maximum(y, 0) ** 2) + np.minimum(np.maximum(x, y), 0) - F(r)


# side: polygons in (z, y); corner: in (q, y) with q = (x -+ z)/sqrt2 + off; front/rear in (x, y); top in (x, z)
DESIGN = dict(
    sedan=dict(
        dlo=[(.735, 1.004), (.60, 1.085), (.40, 1.200), (.18, 1.310), (-.02, 1.372), (-.30, 1.400), (-.62, 1.392), (-.92, 1.345), (-1.16, 1.262), (-1.36, 1.140), (-1.30, 1.082), (-.9, 1.052), (-.3, 1.028), (.3, 1.010)],
        bpillar=(-.268, .036), dbar=(-1.035, .011), belt=[(.74, .998), (.3, 1.003), (-.3, 1.021), (-.9, 1.045), (-1.31, 1.076)],
        door1=[(.835, .985), (.800, .80), (.782, .55), (.768, .36), (.700, .268), (.45, .262), (-.10, .262), (-.215, .285), (-.250, .40), (-.262, .75), (-.268, 1.02)],
        door2=[(-.285, .275), (-.60, .262), (-.80, .272), (-.905, .345), (-.955, .52), (-1.03, .66), (-1.16, .775), (-1.31, .90), (-1.375, 1.02), (-1.38, 1.09)],
        roofcut=[(.80, 1.00), (.52, 1.175), (.22, 1.335), (-.02, 1.405), (-.32, 1.432), (-.66, 1.424), (-.98, 1.372), (-1.24, 1.268), (-1.40, 1.12)],
        fuel=(-1.62, .895, .072), handles=[(-.105, .878), (-1.065, .912)], sill=.232,
        head=dict(off=1.16, lens=[(-.015, .688), (.15, .672), (.34, .684), (.49, .732), (.585, .806), (.52, .803), (.36, .782), (.16, .752), (.02, .720)], proj=[(.21, .716, .031), (.35, .735, .031)], amber=(.50, .10)),
        tail=dict(off=1.22, lens=[(-.10, .90), (.10, .885), (.30, .872), (.475, .905), (.60, .985), (.52, 1.010), (.36, 1.000), (.14, .985), (-.08, .972)], white=(.07, .055), amber=(.225, .05)),
        hood=[(.0, 2.095), (.30, 2.075), (.52, 2.005), (.665, 1.86), (.745, 1.60), (.755, 1.30), (.735, 1.02)],
        trunk_top=[(.0, -1.80), (.40, -1.785), (.575, -1.745), (.655, -1.86), (.690, -2.05), (.660, -2.20)],
        trunk_rear=[(.690, 1.06), (.655, .97), (.60, .88), (.56, .775), (.48, .742), (.0, .738)],
        grille=[(0, .705), (.26, .702), (.375, .690), (.36, .672), (.29, .640), (.0, .634)], intake=[(0, .458), (.395, .452), (.445, .405), (.40, .300), (.33, .275), (0, .272)],
        fog=[(.52, .448), (.70, .470), (.735, .420), (.69, .335), (.58, .318)], fogc=(.655, .392, .042), bumper=(1.55, .60, 1.80, .700), rbump=[(-1.60, .60), (-1.86, .720), (-2.12, .735), (-2.3, .738)],
        diff=[(0, .400), (.42, .395), (.56, .345), (.62, .15), (0, .15)], refl=(.665, .420, .055, .016), plate_r=(0, .872), plate_f=.545, emblem_r=1.035, emblem_f=.735, clad=0),
    suv=dict(
        dlo=[(.800, 1.150), (.62, 1.255), (.42, 1.385), (.20, 1.505), (.02, 1.565), (-.30, 1.592), (-.80, 1.590), (-1.30, 1.568), (-1.66, 1.520), (-1.86, 1.440), (-1.985, 1.262), (-1.90, 1.222), (-1.3, 1.200), (-.5, 1.176), (.3, 1.156)],
        bpillar=(-.262, .040), dbar=(-1.20, .036), belt=[(.80, 1.143), (.3, 1.149), (-.5, 1.168), (-1.3, 1.192), (-1.93, 1.216)],
        door1=[(.885, 1.13), (.850, .92), (.835, .65), (.820, .43), (.745, .335), (.45, .328), (-.09, .328), (-.205, .350), (-.240, .47), (-.255, .85), (-.262, 1.16)],
        door2=[(-.280, .342), (-.62, .328), (-.80, .338), (-.890, .42), (-.930, .60), (-1.00, .74), (-1.10, .86), (-1.185, .98), (-1.205, 1.10), (-1.205, 1.19)],
        roofcut=[(.87, 1.14), (.54, 1.360), (.25, 1.525), (.03, 1.598), (-.30, 1.624), (-.80, 1.622), (-1.32, 1.600), (-1.69, 1.552), (-1.92, 1.455), (-2.05, 1.27)],
        fuel=(-1.72, .985, .078), handles=[(-.095, 1.005), (-1.075, 1.030)], sill=.300,
        head=dict(off=1.235, lens=[(-.02, .862), (.14, .846), (.32, .852), (.46, .890), (.560, .965), (.50, .975), (.34, .958), (.14, .938), (.0, .905)], proj=[(.20, .894, .034), (.345, .910, .034)], amber=(.485, .09)),
        tail=dict(off=1.05, lens=[(.12, .985), (.30, .972), (.44, .985), (.52, 1.05), (.505, 1.20), (.46, 1.245), (.37, 1.22), (.33, 1.10), (.22, 1.055), (.12, 1.045)], white=(.20, .05), amber=(.30, .035)),
        hood=[(.0, 2.160), (.30, 2.140), (.55, 2.065), (.700, 1.90), (.795, 1.64), (.805, 1.35), (.785, 1.10)],
        trunk_top=None, trunk_rear=[(.76, 1.62), (.805, 1.35), (.80, 1.20), (.735, .96), (.70, .80), (.62, .728), (.0, .722)],
        grille=[(0, .912), (.33, .908), (.485, .892), (.46, .80), (.40, .705), (.34, .688), (0, .686)], intake=[(0, .552), (.44, .548), (.50, .50), (.46, .420), (.40, .396), (0, .392)],
        fog=[(.58, .585), (.78, .612), (.80, .54), (.75, .455), (.64, .435)], fogc=(.700, .525, .045), bumper=(1.72, .70, 1.93, .835), rbump=[(-1.70, .70), (-1.95, .745), (-2.2, .728), (-2.4, .722)],
        diff=[(0, .520), (.55, .515), (.80, .470), (.92, .20), (0, .20)], refl=(.700, .585, .070, .018), plate_r=(0, .893), plate_f=.622, emblem_r=1.085, emblem_f=.800, clad=.075),
    hatch=dict(
        dlo=[(.690, 1.020), (.55, 1.110), (.36, 1.232), (.16, 1.345), (-.04, 1.402), (-.32, 1.425), (-.64, 1.418), (-.92, 1.385), (-1.12, 1.325), (-1.26, 1.215), (-1.28, 1.130), (-1.20, 1.088), (-.8, 1.066), (-.3, 1.042), (.3, 1.022)],
        bpillar=(-.250, .034), dbar=(-.985, .012), belt=[(.69, 1.013), (.3, 1.015), (-.3, 1.035), (-.8, 1.059), (-1.21, 1.081)],
        door1=[(.765, .995), (.735, .80), (.720, .55), (.705, .345), (.640, .258), (.42, .252), (-.09, .252), (-.200, .272), (-.235, .38), (-.246, .75), (-.250, 1.035)],
        door2=[(-.268, .262), (-.55, .252), (-.73, .262), (-.835, .335), (-.880, .50), (-.95, .63), (-1.06, .74), (-1.17, .86), (-1.215, .98), (-1.225, 1.085)],
        roofcut=[(.755, 1.01), (.47, 1.205), (.20, 1.368), (-.04, 1.434), (-.32, 1.456), (-.66, 1.449), (-.96, 1.413), (-1.18, 1.342), (-1.30, 1.23), (-1.33, 1.10)],
        fuel=(-1.44, .885, .066), handles=[(-.105, .895), (-1.000, .930)], sill=.222,
        head=dict(off=.955, lens=[(-.005, .672), (.12, .655), (.29, .668), (.425, .720), (.535, .815), (.47, .815), (.30, .800), (.13, .765), (.02, .720)], proj=[(.185, .714, .035), (.325, .745, .032)], amber=(.46, .10)),
        tail=dict(off=.80, lens=[(.235, .850), (.36, .835), (.445, .860), (.485, .95), (.475, 1.055), (.42, 1.085), (.345, 1.05), (.29, .97), (.235, .935)], white=(.285, .03), amber=(.335, .03)),
        hood=[(.0, 1.752), (.26, 1.735), (.46, 1.665), (.595, 1.525), (.675, 1.30), (.685, 1.05), (.665, .92)],
        trunk_top=None, trunk_rear=[(.62, 1.40), (.66, 1.18), (.655, 1.06), (.60, .93), (.575, .74), (.50, .682), (.0, .676)],
        grille=[(0, .690), (.24, .687), (.345, .676), (.33, .658), (.27, .628), (0, .622)], intake=[(0, .474), (.355, .470), (.405, .42), (.375, .295), (.31, .266), (0, .264)],
        fog=[(.49, .455), (.655, .478), (.685, .425), (.645, .340), (.545, .322)], fogc=(.606, .398, .040), bumper=(1.42, .55, 1.63, .690), rbump=[(-1.48, .56), (-1.62, .665), (-1.75, .678), (-1.85, .676)],
        diff=[(0, .385), (.38, .380), (.50, .335), (.56, .14), (0, .14)], refl=(.590, .410, .050, .015), plate_r=(0, .800), plate_f=.545, emblem_r=.955, emblem_f=.720, clad=0))

PAINT = np.ones(3, F)
BLACK, RUBBER = lin(.115, .118, .125), lin(.085, .087, .092)
GLASS, CHROME = lin(.175, .200, .215), lin(.86, .88, .90)


class Coat:
    """Accumulates layers; every mask is an antialiased signed distance."""
    def __init__(s, n, px):
        s.px = F(px); s.c = np.ones((n, 3), F); s.r = np.full(n, .34, F); s.m = np.full(n, .28, F); s.p = np.ones(n, F); s.h = np.zeros(n, F)

    def a(s, d, soft=1.):
        return np.clip(.5 - d / (s.px * F(soft)), 0, 1)

    def put(s, d, col, rough, metal, paint=0., gate=None, soft=1., alpha=1.):
        a = s.a(d, soft) * F(alpha)
        if gate is not None: a = a * gate
        s.c += (np.asarray(col, F) - s.c) * a[:, None]; s.r += (F(rough) - s.r) * a; s.m += (F(metal) - s.m) * a; s.p += (F(paint) - s.p) * a
        return a

    def gap(s, d, w=.0032, depth=.0042, gate=None):
        """Shut line: a dark groove with a soft shoulder in the height map."""
        a = np.clip((F(w) + s.px * F(.35) - d) / (s.px * F(.7)), 0, 1)
        g = np.clip(1 - d / F(w + .0035), 0, 1); g = g * g * (3 - 2 * g)
        if gate is not None: a, g = a * gate, g * gate
        s.h -= g * F(depth); s.c *= (1 - .90 * a)[:, None]; s.r += (F(.75) - s.r) * a; s.m *= 1 - a

    def bump(s, d, h, w, gate=1):
        g = np.clip(.5 - d / F(w), 0, 1); s.h += F(h) * g * g * (3 - 2 * g) * gate


def paint(car, p, n, px):
    """p, n: (N,3) surface points and normals; px: metres per texel. Returns the filled Coat."""
    D = DESIGN[car.name]; x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; nx, ny, nz = np.abs(n[:, 0]), n[:, 1], n[:, 2]
    K = Coat(len(p), px); T3 = (p[:, 0], y, z)
    side = step(.30, .42, nx); front = step(.02, .12, nz); rear = step(.02, .12, -nz)
    low, cab = car.lower(T3), car.cabin(T3); incab = step(-.004, .012, low - cab)          # 1 on the greenhouse
    q = np.where(z > 0, (x - z), (x + z)) * F(.70710678)
    H, TL = D['head'], D['tail']; qf, qr = q + F(H['off']), q + F(TL['off'])
    nose, tail = (z > .9).astype(F), (z < -.9).astype(F)

    # ---- sheet metal shut lines
    K.gap(sd_line(z, y, D['door1'], smooth=60), gate=side * (1 - incab)); K.gap(sd_line(z, y, D['door2'], smooth=60), gate=side * (1 - incab))
    fz, fy, fr = D['fuel']; K.gap(np.abs(sd_box(z, y, fz, fy, fr, fr * .92, .03)), w=.0022, gate=side * (p[:, 0] < 0) if False else side)
    K.gap(sd_line(z, y, D['roofcut'], smooth=60), w=.0026, depth=.003, gate=side)
    hood = sd_line(x, z, D['hood'], smooth=50); K.gap(hood, gate=nose * step(.15, .3, ny) * (y < car.yb + .2))
    if D['trunk_top']: K.gap(sd_line(x, z, D['trunk_top'], smooth=40), gate=tail * step(.25, .4, ny) * (1 - incab))
    K.gap(sd_line(x, y, D['trunk_rear'], smooth=40), gate=rear * tail * step(-.1, .05, -nz - ny * F(.4)))
    b = D['bumper']; K.gap(sd_line(z, y, [(b[0] - .3, b[1] - .15), (b[0], b[1]), (b[2], b[3])], smooth=20), gate=nose * step(.3, .45, nx))
    K.gap(sd_line(z, y, D['rbump'], smooth=30), gate=tail * np.maximum(side, rear) * (z > -9))

    # ---- lower trim and cladding
    K.put(y - F(D['sill']), BLACK, .62, 0)
    if D['clad']:
        ring = np.minimum(length(z - F(car.zf), y - F(car.r)), length(z - F(car.zr), y - F(car.r))) - F(car.ra + D['clad'])
        K.put(np.minimum(ring, y - F(D['sill'] + .085)), BLACK, .60, 0, gate=np.maximum(side, .0)); K.gap(np.abs(np.minimum(ring, y - F(D['sill'] + .085))), w=.002, depth=.004, gate=side)
        K.put(y - F(D['sill'] + .14), BLACK, .60, 0, gate=(1 - side) * np.maximum(front, rear))

    # ---- glasshouse
    gx = car.HG(y) * car.HP(z); wl = z + F(car.wc) * np.clip(x / F(car.hw), 0, 1.1) ** 2 - car.WS(y); rl = car.RW(y) - (z - F(car.rwc) * np.clip(x / F(car.hw), 0, 1.1) ** 2)
    onws = step(.10, .22, nz) * step(-.08, -.03, wl) * (z > .05); onrw = step(.10, .22, -nz) * step(-.08, -.03, rl) * (z < -.5)
    roof_y = car.R(z)
    ws = np.maximum(np.maximum(x - (gx - F(.052)), y - F(car.ytop - .012)), F(car.ycowl) - y)
    K.put(ws - F(.014), RUBBER, .5, 0, gate=onws * incab); K.put(ws, GLASS, .045, .62, gate=onws * incab); K.gap(np.abs(ws - F(.016)), w=.0015, depth=.002, gate=onws * incab)
    frit = np.minimum(np.minimum((gx - F(.052)) - x, F(car.ytop - .012) - y), y - F(car.ycowl)); K.c *= (1 - .55 * (1 - step(.02, .05, frit)) * onws * incab * K.a(ws))[:, None]
    rg = np.maximum(np.maximum(x - (gx - F(car.cp)), y - F(car.yrtop)), F(car.yrbot) - y)
    K.put(rg - F(.013), RUBBER, .5, 0, gate=onrw); K.put(rg, GLASS, .05, .62, gate=onrw)
    heat = np.abs(((y / F(.030)) % 1) - F(.5)) * F(.030); K.put(np.maximum(heat - F(.0012), rg + F(.05)), lin(.30, .22, .16), .4, .3, gate=onrw, alpha=.55)
    zc = z + F(car.wc) * np.clip(x / F(car.hw), 0, 1.1) ** 2 - car.WS(np.array([car.ycowl], F))[0]; cowl = np.maximum(np.maximum(zc - F(.088), F(-.10) - zc), x - F(.61 * car.hw / .865 * 1.12)); gc = (z > .3) * step(.3, .5, ny) * step(-.03, .01, wl + F(.03)); K.put(cowl, BLACK, .65, 0, gate=gc); K.gap(np.abs(zc - F(.090)), w=.0026, gate=gc * (x < .61 * car.hw / .865 * 1.12))
    slot = np.abs(((x / F(.024)) % 1) - F(.5)) * F(.024) - F(.0035); K.put(np.maximum(np.maximum(slot, np.abs(zc - F(.045)) - F(.020)), x - F(.50)), lin(.03, .03, .032), .8, 0, gate=gc)

    dl = sd_poly(z, y, D['dlo']); gs = side * step(-.35, -.05, -np.abs(nz) * F(.5) + F(.15))
    K.put(dl - F(.017), RUBBER, .48, 0, gate=side); K.gap(np.abs(dl - F(.0175)), w=.0014, depth=.003, gate=side)
    K.put(dl, GLASS, .045, .62, gate=side)
    bp = np.abs(z - F(D['bpillar'][0])) - F(D['bpillar'][1]); K.put(np.maximum(bp, dl - F(.004)), lin(.075, .077, .082), .20, 0, gate=side); K.gap(np.abs(z - F(D['bpillar'][0])), w=.0022, gate=side * (dl < .012))
    db = np.abs(z + (y - F(1.0)) * F(-.10) - F(D['dbar'][0])) - F(D['dbar'][1]); K.put(np.maximum(db, dl), RUBBER, .45, 0, gate=side)
    belt = sd_line(z, y, D['belt'], smooth=40); K.put(belt - F(.0075), CHROME, .16, 1, gate=side); K.bump(belt - F(.006), .003, .006, side)
    # hints of the cabin behind the tint: seat backs and headrests
    for sz in ((D['bpillar'][0] + .16), (D['bpillar'][0] - .74)):
        s1 = np.minimum(sd_box(z, y, sz, car.ybelt + .02, .085, .13, .05), sd_box(z, y, sz - .01, car.ybelt + .205, .055, .045, .03)); K.c *= (1 - .45 * K.a(np.maximum(s1, dl + F(.01)), 4) * side)[:, None]

    # ---- lamps
    hl = sd_poly(qf, y, H['lens'], .004); g = nose * step(.02, .12, nz + nx * F(.9))
    K.gap(np.abs(hl - F(.003)), w=.0028, depth=.004, gate=g); K.put(hl, lin(.50, .53, .57), .10, .55, gate=g); inner = hl + F(.012); K.put(inner, lin(.30, .32, .35), .16, .80, gate=g)
    for k, (a, b_, r) in enumerate(H['proj']):
        d = np.sqrt((qf - F(a)) ** 2 + (y - F(b_)) ** 2); K.put(d - F(r), lin(.72, .75, .79), .08, 1, gate=g * (inner < 0)); K.put(d - F(r * .80), lin(.10, .11, .13), .12, .5, gate=g * (inner < 0)); K.put(d - F(r * .58), lin(.80, .86, .93), .05, .55, gate=g * (inner < 0)); K.put(d - F(r * .22), lin(.97, .98, 1.), .1, 0, gate=g * (inner < 0))
    low_e = np.abs(hl + F(.011)) - F(.0042); K.put(np.maximum(low_e, y - F(np.mean([v[1] for v in H['lens']]))), lin(.96, .98, 1.), .12, 0, gate=g)
    K.put(np.maximum(np.abs(qf - F(H['amber'][0])) - F(H['amber'][1] * .45), hl + F(.014)), lin(.90, .48, .10), .16, .2, gate=g, alpha=.85)
    tl = sd_poly(qr, y, TL['lens'], .004); g = tail * step(.02, .12, -nz + nx * F(.9))
    K.gap(np.abs(tl - F(.003)), w=.0028, depth=.004, gate=g); K.put(tl, lin(.42, .030, .030), .09, .12, gate=g); inner = tl + F(.010); K.put(np.maximum(inner, -(tl + F(.020))), lin(.86, .10, .08), .10, .05, gate=g)
    stripe = np.abs(((y / F(.017)) % 1) - F(.5)) * F(.017) - F(.0030); K.put(np.maximum(stripe, tl + F(.026)), lin(.78, .085, .07), .12, .1, gate=g, alpha=.7)
    for key, col in (('white', lin(.86, .87, .88)), ('amber', lin(.88, .42, .09))):
        c0, w0 = TL[key]; K.put(np.maximum(np.abs(qr - F(c0)) - F(w0 * .5), tl + F(.018)), col, .12, .15, gate=g)

    # ---- face
    G = nose * front * (x < car.hw * .97)
    gr = sd_poly(x, y, [(-v[0], v[1]) for v in reversed(D['grille'])] + D['grille']); K.put(gr - F(.013), CHROME, .13, 1, gate=G); K.gap(np.abs(gr - F(.014)), w=.0018, depth=.003, gate=G); K.put(gr, lin(.050, .052, .057), .42, .3, gate=G)
    bars = np.abs(((y / F(.022)) % 1) - F(.5)) * F(.022) - F(.0042); K.put(np.maximum(bars, gr + F(.004)), lin(.26, .27, .29), .24, .8, gate=G); K.bump(np.maximum(bars, gr + F(.004)), .004, .004, G)
    it = sd_poly(x, y, [(-v[0], v[1]) for v in reversed(D['intake'])] + D['intake'], .006); K.put(it - F(.014), BLACK, .55, 0, gate=G); K.put(it, lin(.040, .041, .045), .7, 0, gate=G)
    u, v = ((x / F(.030)) % 1), ((y / F(.021)) % 1); hexa = np.minimum(np.abs(u - F(.5)) * F(.030), np.abs(v - F(.5)) * F(.021)) - F(.0024); K.put(np.maximum(hexa, it + F(.003)), lin(.19, .195, .205), .5, .1, gate=G); K.bump(np.maximum(hexa, it), .003, .004, G)
    fg = sd_poly(x, y, D['fog'], .008); K.gap(np.abs(fg), w=.002, depth=.003, gate=G); K.put(fg, BLACK, .5, 0, gate=G); fx, fy, fr = D['fogc']; d = np.sqrt((x - F(fx)) ** 2 + (y - F(fy)) ** 2)
    K.put(d - F(fr), CHROME, .16, 1, gate=G); K.put(d - F(fr * .84), lin(.52, .55, .58), .10, .5, gate=G); K.put(d - F(fr * .30), lin(.95, .96, .97), .1, 0, gate=G)
    ye = np.abs(y - F(D['emblem_f'])); em = (x * F(.55) + ye - F(.034)) * F(.87); gb = G * step(.1, .3, nz); K.put(em, CHROME, .12, 1, gate=gb); K.put(np.abs(em + F(.012)) - F(.0022), lin(.30, .31, .34), .3, 1, gate=gb); K.bump(em, .004, .006, gb)

    # ---- back
    G = tail * rear
    df = sd_poly(x, y, [(-v[0], v[1]) for v in reversed(D['diff'])] + D['diff']); K.put(df, BLACK, .60, 0, gate=G); K.gap(np.abs(df), w=.0018, depth=.003, gate=G)
    cx, cy, hx, hy = D['refl']; K.put(sd_box(x, y, cx, cy, hx, hy, .008), lin(.62, .03, .03), .18, .1, gate=G)
    pz, py = D['plate_r']; pr = sd_box(x, y, 0, py, .262, .068 if car.name != 'suv' else .078, .02); K.gap(np.abs(pr), w=.002, depth=.003, gate=G)
    K.put(sd_box(x, y, 0, py + .083, .235, .010, .005), CHROME, .16, 1, gate=G)
    ye = np.abs(y - F(D['emblem_r'])); em = (x * F(.55) + ye - F(.028)) * F(.87); K.put(em, CHROME, .12, 1, gate=G); K.put(np.abs(em + F(.010)) - F(.002), lin(.30, .31, .34), .3, 1, gate=G); K.bump(em, .003, .006, G)
    return K
