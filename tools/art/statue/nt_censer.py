# Bronze incense burner standing in front of the statue; modelled at x = 1.4 so one bake covers both.
from sdf import *
CX = 1.4
def censer(p):
    q = loc(p, (CX, 0, 0)); x, y, z = q; r = length(x, z); a = np.arctan2(x, z); m = (np.abs(x), y, z)
    d = ell(q, (0, .205, 0), (.185, .108, .185))
    d = smax(d, y - F(.268), .020)
    neck = np.maximum(np.abs(r - F(.137)) - F(.011), np.abs(y - F(.285)) - F(.030))
    d = smin(d, neck, .024)
    lip = length(np.maximum(np.abs(r - F(.150)) - F(.014), 0), np.maximum(np.abs(y - F(.322)) - F(.007), 0)) - F(.007)
    d = smin(d, lip, .010)
    d = cut(d, cyl(q, (0, .300, 0), .126, .060, .02), .006)
    ash = smax(cyl(q, (0, .262, 0), .130, .024), y - F(.281) - F(.007) * noise(x * F(28), z * F(28), y * 0), .01)
    d = np.minimum(d, ash)
    # raised belly band with a running fret
    s = a * F(24 / (2 * np.pi)); u = s - np.floor(s) - F(.5)
    fret = np.minimum(np.maximum(np.abs(np.abs(u) - F(.30)) - F(.060), np.abs(y - F(.214)) - F(.017)), np.maximum(np.abs(u) - F(.30), np.abs(np.abs(y - F(.214)) - F(.014)) - F(.0035)))
    band = np.abs(y - F(.214)) - F(.026)
    d = d - F(.0042) * step(.002, -.002, band) - F(.0040) * step(.05, -.02, fret / F(.6)) * step(.0, -.004, np.abs(y - F(.214)) - F(.019))
    for yy in (.186, .242): d = smin(d, length(r - np.interp(yy, (.186, .242), (.1845, .1770)), y - F(yy)) - F(.0036), .003)
    # upright loop handles with a flared top
    for t in (d,):
        h = tube(m, [(.150, .285, 0), (.196, .300, 0), (.214, .350, 0), (.200, .402, 0), (.176, .418, 0)], [.0150, .0135, .0125, .0125, .0150], 22, .004)
        h = smin(h, tube(m, [(.150, .318, 0), (.171, .345, 0), (.177, .385, 0), (.176, .416, 0)], [.0110, .0095, .0090, .0110], 16, .004), .006)
        d = smin(d, h, .010)
    # three lion-paw legs
    for k in range(3):
        b = 2 * np.pi * k / 3 + np.pi; c, s_ = np.cos(b), np.sin(b)
        w = (F(c) * x - F(s_) * z, y, F(s_) * x + F(c) * z)
        leg = tube(w, [(0, .165, .118), (0, .118, .150), (0, .060, .146), (0, .026, .160)], [.036, .030, .0185, .0200], 18, .01)
        leg = smin(leg, ell(w, (0, .020, .170), (.026, .020, .030)), .012)
        for o in (-.013, 0, .013): leg = smin(leg, ell(w, (o, .016, .193), (.0068, .012, .012)), .004)
        leg = smin(leg, ell(w, (0, .128, .168), (.017, .017, .015)), .008)
        for o in (-1, 1): leg = smin(leg, ell(w, (o * .017, .141, .162), (.010, .010, .010)), .005)
        d = smin(d, smax(leg, F(.001) - y, .003), .012)
    return d
def plinth(p):
    """Low lotus stand under the legs."""
    q = loc(p, (CX, 0, 0)); x, y, z = q; r = length(x, z); a = np.arctan2(x, z)
    s = a * F(16 / (2 * np.pi)); u = np.abs(s - np.floor(s) - F(.5))
    lobe = F(.018) * np.sqrt(np.maximum(1 - (u * 2) ** 2, 0))
    d = smax(r - F(.205) - lobe * step(-.052, -.022, y) + F(.6) * np.maximum(-y - F(.030), 0), np.abs(y + F(.026)) - F(.026), .008)
    return smin(d, cyl(q, (0, -.060, 0), .215, .012, .005), .004)
def field(p): return np.minimum(censer(p), plinth(p))
LO, HI = (CX - .26, -.08, -.26), (CX + .26, .45, .26)
