# Head of the Nguyen Trai statue. Local space: life-size metres, origin between the ears, y up, z front.
import numpy as np
from sdf import *

def face(p):
    m = mirror(p); x, y, z = m
    d = ell(p, (0, .030, -.012), (.0765, .087, .096))
    d = smin(d, ell(p, (0, -.030, .018), (.0655, .081, .070)), .042)
    d = smin(d, ell(m, (.0475, -.062, .012), (.018, .027, .036)), .036)          # jaw corner
    d = smin(d, ell(p, (0, -.097, .064), (.0275, .0195, .0215)), .036)           # chin
    d = smin(d, ell(m, (.0430, -.0205, .0595), (.0200, .0150, .0180), euler(0, 24, -14)), .034)  # cheekbone
    d = smin(d, ell(m, (.0350, -.0440, .0400), (.0215, .0285, .0260), euler(0, 20, 0)), .034)   # cheek
    d = smin(d, ell(m, (.027, .0205, .0795), (.0285, .0080, .0105), euler(0, 16, -5)), .020)   # brow ridge
    d = smin(d, ell(p, (0, .052, .066), (.050, .030, .026)), .030)              # forehead
    d = cut(d, ell(m, (.0320, .0035, .0985), (.0195, .0110, .0150), euler(0, 18, -4)), .013)   # socket
    d = cut(d, ell(m, (.0760, .022, .050), (.009, .020, .016)), .024)            # temple
    # eyeball and lids
    eye = (.0322, -.0012, .0712)
    ball = sphere(m, eye, .0136)
    ex = x - F(eye[0]); ey = y - F(eye[1]) + ex * F(.07)
    u = ex / F(.0168)
    w = np.maximum(1 - u * u, 0)
    up = F(.0062) * w ** F(.75) * (1 - F(.12) * u); lo_ = -F(.0040) * w
    front = F(eye[2]) - z
    upper = smax(sphere(m, eye, .0166), np.maximum(up - ey, front), .0014)
    lower = smax(sphere(m, eye, .0152), np.maximum(ey - lo_, front), .0014)
    d = smin(d, upper, .0050)
    d = smin(d, lower, .0060)
    open_ = np.maximum(np.maximum(ey - up, lo_ - ey), front)
    d = cut(d, open_, .0008)
    fold = (ey - up - F(.0040)) / F(.0011)
    d = d + F(.0016) * np.exp(-fold * fold) * np.sqrt(w) * (z > .070)                    # upper crease
    pr = length(ex + F(.0004), ey - F(.0012))
    ball = ball + F(.0010) * np.exp(-((pr - F(.0060)) / F(.0006)) ** 2) + F(.0026) * np.exp(-(pr / F(.0024)) ** 2)
    d = np.minimum(d, np.maximum(ball, front))
    d = smin(d, tube(m, [(.0190, -.0135, .0850), (.031, -.0185, .0830), (.043, -.0150, .0740)], [.0012, .0024, .0012]), .010)  # bag
    # nose
    n = capsule(p, (0, .0165, .0835), (0, -.0285, .1010), .0082, .0098)
    n = smin(n, ell(p, (0, -.0350, .1025), (.0104, .0080, .0084)), .010)
    n = smin(n, ell(m, (.0125, -.0385, .0930), (.0068, .0060, .0088), euler(0, 10, 12)), .0075)
    n = cut(n, ell(m, (.0062, -.0472, .1000), (.0034, .0040, .0052), euler(-20, 0, 0)), .0030)
    d = smin(d, n, .0105)
    d = cut(d, tube(m, [(.0185, -.036, .0945), (.0265, -.050, .0890), (.0335, -.068, .0770)], [.0012, .0022, .0010]), .0095)  # nasolabial fold
    # mouth
    lipU = ell(m, (.0085, -.0655, .0905), (.0150, .0044, .0085), euler(0, 14, -8))
    lipL = ell(p, (0, -.0745, .0890), (.0185, .0052, .0085))
    d = smin(d, smin(lipU, lipL, .0030), .0055)
    d = cut(d, tube(m, [(0, -.0696, .0985), (.012, -.0690, .0955), (.0245, -.0712, .0855)], [.0010, .0010, .0008]), .0026)
    d = cut(d, ell(p, (0, -.0835, .0915), (.015, .0045, .0060)), .0085)
    # forehead lines and crow's feet
    ax = np.abs(p[0])
    for i, yy in enumerate((.0345, .0425, .0505)):
        c = F(yy) + F(.0016) * np.cos(ax * F(95)) - ax * F(.03)
        d = d + F(.0011) * np.exp(-((y - c) / F(.0013)) ** 2) * step(.046 - i * .004, .020, ax) * (z > .03)
    for a in (-.32, .02, .36):
        r_ = length(x - F(.0465), y); t_ = np.arctan2(y - F(.0005), x - F(.0465))
        d = d + F(.0008) * np.exp(-((t_ - F(a)) / F(.085)) ** 2) * step(.003, .006, r_) * step(.017, .010, r_) * (z > .03)
    # ear
    e = loc(m, (.0755, -.010, -.010), euler(8, -20, 6))
    ear = ell(e, (0, 0, 0), (.0072, .0330, .0190))
    ear = smin(ear, ell(e, (.001, -.0300, .006), (.0062, .0125, .0085)), .008)
    ear = cut(ear, ell(e, (.0082, .004, .001), (.0058, .0205, .0110)), .0045)
    ear = smin(ear, tube(e, [(.004, .010, .012), (.0045, .006, .002), (.004, -.012, -.001), (.004, -.018, .009)], [.0016, .0024, .0026, .0020]), .0030)
    d = smin(d, ear, .0075)
    # neck
    d = smin(d, capsule(p, (0, -.055, -.020), (0, -.215, -.048), .0530, .0600), .030)
    d = smin(d, capsule(m, (.052, -.055, -.022), (.014, -.190, .012), .0110, .0100), .022)
    return d

def _strands(seed, roots, tips, sag, r0, r1, n):
    rng = np.random.default_rng(seed); out = []
    for (a, b, ra) in zip(roots, tips, rng.random((len(roots), 6))):
        a = np.asarray(a, float); b = np.asarray(b, float)
        mid = (a + b) / 2 + np.array([(ra[0] - .5) * .010, 0, sag + (ra[1] - .5) * .007])
        q = a + (b - a) * .80 + np.array([(ra[2] - .5) * .010, 0, sag * .55 + (ra[3] - .5) * .006])
        out.append(([a, mid, q, b], [r0 * (.8 + .4 * ra[4]), r0 * 1.05, r0 * .75, r1]))
    return out

def beard(p):
    x, y, z = p; m = mirror(p)
    d = tube(p, [(0, -.088, .064), (0, -.150, .078), (0, -.235, .083), (0, -.312, .076)], [.020, .0215, .0150, .0030], 16, .01)
    d = smin(d, tube(m, [(.018, -.090, .060), (.022, -.150, .073), (.0125, -.245, .080)], [.0135, .0135, .0055], 12), .012)
    wave = x * F(620) + F(2.4) * np.sin(y * F(26) + x * F(40)) + F(1.3) * np.sin(y * F(61))
    d = d + F(.0013) * np.sin(wave) + F(.0006) * np.sin(wave * F(2.3) + F(1))
    locks = []; rng = np.random.default_rng(3); N = 19
    for layer, (zoff, len_) in enumerate(((.002, 1.), (.0080, .84))):
        for i in range(N):
            u = (i + (.5 if layer else 0)) / (N - 1) * 2 - 1
            if abs(u) > 1: continue
            root = (.040 * np.sign(u) * abs(u) ** .85, -.090 + .022 * abs(u) ** 1.6, .0790 - .032 * abs(u) ** 2 + zoff * .6)
            L = (.242 - .120 * abs(u) ** 1.3) * len_ * (.88 + .24 * rng.random())
            locks.append((root, (.034 * u + .010 * (rng.random() - .5), root[1] - L, .090 - .014 * abs(u) + zoff)))
    for pts, rad in _strands(5, [a for a, _ in locks], [b for _, b in locks], .0185, .0040, .0008, 9):
        d = smin(d, tube(p, pts, rad, 9), .0018)
    return d

def moustache(p):
    m = mirror(p); d = None
    for i in range(6):
        o = i * .0021
        t = tube(m, [(.0035 + o * .2, -.0565 - o * .55, .1010 - o * .1), (.0165, -.0600 - o * .85, .0975), (.0330 + o * .35, -.0800 - o * .8, .0850),
                     (.0400 - o * .5, -.1150, .0860 + o * .2), (.0395 - o * .9, -.158 + o * 1.4, .0900)], [.0021, .0029, .0027, .0021, .0006], 14)
        d = t if d is None else smin(d, t, .0011)
    return d

def brows(p):
    m = mirror(p); d = None; rng = np.random.default_rng(9)
    for i in range(16):
        t = i / 15
        a = (.0110 + .037 * t, .0195 + .0055 * np.sin(t * 2.5), .0975 - .0290 * t ** 1.75)
        b = (a[0] + .0135, a[1] - .0005 - .0085 * t + .0030 * rng.random(), a[2] - .0040 - .0070 * t)
        s = tube(m, [a, ((a[0] + b[0]) / 2, max(a[1], b[1]) + .0022, (a[2] + b[2]) / 2 + .0036), b], [.0026, .0028, .0007], 6)
        d = s if d is None else smin(d, s, .0010)
    return d

def hat(p):
    """Winged mandarin hat (mu canh chuon)."""
    x, y, z = p; m = mirror(p)
    q = loc(p, (0, .070, -.006), euler(-7, 0, 0))
    d = cyl(q, (0, .012, 0), .0865, .034, .006, squash=1.225)                      # head band
    d = smin(d, ell(q, (0, .046, .002), (.0825, .040, .1005)), .010)
    crown = box(q, (0, .070, -.043), (.0560, .049, .0420), .026)                    # tall back step
    crown = smin(crown, ell(q, (0, .112, -.043), (.0500, .012, .0360)), .014)
    d = smin(d, crown, .012)
    d = cut(d, np.maximum(np.abs(q[0]) - F(.0010), F(.040) - q[1]), .0045)          # centre seam
    # rims
    d = smin(d, torus(q, (0, -.0195, 0), .0875, .0038, squash=1.225), .0030)
    d = smin(d, torus(q, (0, .0300, 0), .0868, .0020, squash=1.225), .0026)
    d = smin(d, torus(q, (0, .1090, -.043), .0500, .0022, squash=.74), .0030)
    # front jewel with a cloud frame
    f = loc(q, (0, .006, .1075), euler(-4, 0, 0))
    d = smin(d, ell(f, (0, 0, 0), (.0115, .0140, .0065)), .0022)
    d = smin(d, torus(loc(f, (0, 0, -.001), euler(90, 0, 0)), (0, 0, 0), .0165, .0022), .0020)
    mf = mirror(f)
    for u, v, r_ in ((0, .0245, .0062), (.0135, .0205, .0056), (.0225, .0095, .0052), (.0215, -.0050, .0046)):
        d = smin(d, ell(mf, (u, v, -.0030), (r_, r_, .0046)), .0022)
    mq = mirror(q)
    d = smin(d, tube(mq, [(.030, -.004, .1030), (.044, .006, .0960), (.057, -.004, .0835), (.069, .004, .0655), (.080, -.003, .0400)], [.0034, .0040, .0036, .0034, .0016], 20), .0018)
    d = smin(d, tube(mq, [(.040, .013, .0975), (.050, .019, .0900), (.059, .012, .0800)], [.0014, .0028, .0012], 12), .0018)
    # wings
    w = loc(mq, (.060, .052, -.072), euler(0, 9, 3))
    ux = w[0]
    t = np.clip(ux / F(.255), 0, 1)
    half = F(.0085) + F(.0190) * np.sin(np.minimum(t * F(1.10), 1) * F(np.pi * .72)) ** F(1.3)
    arch = F(.020) * np.sin(t * F(np.pi)) - F(.004) * t
    yy = w[1] - arch; zz = w[2] + F(.018) * t * t
    end = np.maximum(np.maximum(ux - F(.255) + half * F(.55), 0), np.maximum(-ux, 0))
    out2d = length(end, np.maximum(np.abs(yy) - half * F(.45), 0)) - half * F(.55)
    plate = smax(out2d, np.abs(zz) - F(.0026), .002)
    rim = length(np.maximum(np.abs(out2d + F(.0026)) - F(.0008), 0), np.maximum(np.abs(zz) - F(.0034), 0)) - F(.0016)
    vein = np.maximum(np.maximum(np.abs(yy) - F(.0012), np.abs(zz) - F(.0042)), out2d + F(.006)) - F(.0008)
    d = smin(d, np.minimum(np.minimum(plate, rim), vein) * F(.8), .0024)
    d = smin(d, capsule(w, (-.020, -.004, .006), (.020, .006, 0), .0052, .0040), .004)
    return d

def hair(p):
    # Combed hair between the hat rim and the ears, gathered at the nape.
    m = mirror(p)
    d = ell(p, (0, .022, -.018), (.0800, .080, .0985))
    d = smax(d, p[2] - F(.034) + p[1] * F(.10), .010)
    d = smax(d, -(p[1] + F(.052) + p[2] * F(.42)), .010)
    a = np.arctan2(p[1] + F(.03), p[2] + F(.02))
    d = d + F(.0010) * np.sin(p[1] * F(520) + p[2] * F(260) + F(1.8) * np.sin(p[2] * F(60)))
    return d

def head(p):
    d = face(p)
    d = smin(d, hair(p), .0022)
    d = smin(d, brows(p), .0014)
    d = smin(d, beard(p), .0032)
    d = smin(d, moustache(p), .0014)
    return smin(d, hat(p), .0016)

LO, HI = (-.36, -.36, -.16), (.36, .22, .15)
