# Ao dai: fitted body, stand collar, curved side opening, long front and back panels, wide silk trousers.
from st_more import *
AO = [(.735, .1200, .0970, -.006, 2.2), (.775, .1140, .0885, -.002, 2.2), (.815, .1080, .0795, .003, 2.2), (.860, .1110, .0815, .006, 2.2), (.915, .1220, .0900, .009, 2.2), (.965, .1330, .0935, .009, 2.25), (1.005, .1410, .0870, .003, 2.3), (1.035, .1380, .0740, -.004, 2.25), (1.066, .1060, .0610, -.010, 2.1), (1.094, .0660, .0530, -.011, 2.0), (1.120, .0535, .0515, -.010, 2.0), (1.160, .051, .051, -.006, 2.0)]
SKIRT = [(.130, .1700, .1330, .004, 2.15), (.300, .1600, .1290, .003, 2.2), (.480, .1500, .1240, .001, 2.2), (.620, .1400, .1160, -.002, 2.2), (.700, .1330, .1085, -.005, 2.2), (.740, .1250, .1010, -.005, 2.2), (.775, .1140, .0885, -.002, 2.2), (.800, .1090, .0810, .001, 2.2)]
END = .965; SLIT = .770; HEM_ = .205; NECK = (.0610, .0600, .0590)
def top(p):
    d = shoulders(p, stack(p, AO, .0), .0445, .045, -.001)
    for s in (-1, 1): d = smin(d, sleeve(p, s, .0465, .0430, .0325, end=END), .036)
    return d
def ao(p): return smin(top(p), stack(p, SKIRT, .0), .012)
def keep(v):
    ax = np.abs(v[:, 0]); gap = .085 + .012 * np.clip((SLIT - v[:, 1]) / .5, 0, 1); side = (v[:, 1] < SLIT) & (ax > .09) & (np.abs(v[:, 2]) < .030 + .035 * np.clip((SLIT - v[:, 1]) / .10, 0, 1))
    return ((v[:, 1] > HEM_) | (ax > .172)) & ~neckline(v, *NECK) & (wrist_dist(v, END) < 0) & ~(side & (ax < .172))
def slim(p): return stack(p, SKIRT, .0) + F(.0095) - F(.07) * (1 - step(.63, .750, p[1]))                  # the waist of the trousers fits inside the dress
def silk(p): return smax(trousers(p, ease=.010, hem=.0820, knee=.0700), slim(p), .010)
def standing(p):
    """The same legs hanging straight down, as the character mostly stands."""
    d = None
    for s in (-1, 1): H = np.array([s * .0665, .69935, 0.]); K_ = H + (0, -.35372, .004); A = K_ + (0, -.29698 * 1.12, -.010); l = smin(capsule(p, H + np.array([0, .02, -.003]), K_, .084, .0790), capsule(p, K_, A, .0790, .0900), .02); d = l if d is None else np.minimum(d, l)
    return d
def keep_silk(v): return (v[:, 1] < .7905) & (v[:, 1] > .012)
GARMENTS = dict(trousers=(silk, (-.28, -.04, -.18), (.28, .84, .18), keep_silk), shirt=(ao, (-.42, .10, -.18), (.42, 1.18, .18), keep))
UNDER = dict(trousers=lambda p: np.minimum(footwear(p), p[1]), shirt=lambda p: smax(np.minimum(silk(p), smax(standing(p), slim(p), .010)) + F(.002) - F(.016) * (1 - step(.26, .62, p[1])), p[1] - F(.800), .008))
def sim(name, v):
    x, y, z = v.T
    if name == 'trousers':
        pin = y > .765
        def loose(m): g = np.zeros_like(m); g[:, 0] = g[:, 2] = .004 + .010 * rise(.66, .3, m[:, 1]); g[:, 1] = .004 + .030 * rise(.16, .04, m[:, 1]); return g
        return pin, loose, dict(bend=((.020, .35), (.042, .10)), reach=(.075,))
    pin = (np.abs(y - .800) < .022) & (np.abs(x) < .172) | neckline(v, *NECK, .012) | (wrist_dist(v, END) > -.016)
    def loose(m):
        g = np.zeros_like(m); a = np.abs(m[:, 0]) > .165; free = rise(1.08, 1.0, m[:, 1]) * rise(.80, .86, m[:, 1]); g[:, 0] = g[:, 2] = .004 * free + .034 * rise(.74, .34, m[:, 1]); g[:, 1] = .012 * free; g[a & (m[:, 1] > .5)] = (.010, .035, .02); return g
    return pin, loose, dict(bend=((.020, .32), (.042, .09)), reach=(.075,), run=dict(gap=.0030))
def side_line(y):
    """The curved opening: from the collar over the left breast down to the side; x of the line at height y."""
    return np.interp(y, [.790, .860, .930, .985, 1.030, 1.060, 1.078, 1.088], [.1130, .1190, .1290, .1300, .1060, .0720, .0400, .0060])
def opening(x, y):
    """Distance from the curved opening on the front (positive towards the arm)."""
    t = np.linspace(0, 1, 90); Y = .790 + (1.088 - .790) * t; X = side_line(Y); i = np.argmin((x[:, None] - X[None]) ** 2 + (y[:, None] - Y[None]) ** 2, 1); d = np.hypot(x - X[i], y - Y[i]); return np.where((x > side_line(np.clip(y, .790, 1.088))) | (y > 1.088), d, -d)
def outfit(D, piece, flat, decimated, copy):
    from skinw import diffuse, label_top, add_panels
    v, q, r = D['shirt_v'].astype(float), D['shirt_q'], D['shirt_r'].astype(float); W = diffuse(v, q, label_top(v, waist=(.800, .905)), .022); W = add_panels(r, W, top=.790, low=.655); W = diffuse(v, q, W, .008)
    wr = np.clip(1 + wrist_dist(r, END) / .03, 0, 1) * .8
    piece('shirt', (v, q), 2900, SLOT['top'], rest=r, weigh=lambda p: W, sub=1, k=12, lip=lambda p: np.ones(len(p), bool), protect=lambda p: np.maximum(wr, np.exp(-((r[:, 1] - .345) / .07) ** 2) * .35)); c = Cloth_(v, q, r, W)
    grids_piece(piece, 'collar', stand_collar(top, NECK, .036, .0022, .0036, lean=.0055, round_=.42, side=.80), 'top', k=3); trousers_piece(D, piece, tris=1500, k=7, top=.786); shoes_pieces(piece, flat, decimated, copy)
    # five small fabric buttons along the opening
    Y = np.array([1.082, 1.052, 1.004, .930, .850]); X = np.array([.0250, .0820, .1235, .1270, .1165]) - .004; P = front(top, X, Y); p, n, w = c.at(P); V, T, WW = [], [], []
    for a, b, k in zip(p, n, w):
        R = frame(b); u, t = Field(lambda s: ell(s, (0, 0, .0022), (.0048, .0048, .0030)), (-.008, -.008, -.004), (.008, .008, .008), .0011).mesh(); u, t = decimated(np.asarray(u, float), t, 44); T.append(np.asarray(t) + sum(map(len, V))); V.append(u @ R.T + a); WW.append(np.tile(k, (len(u), 1)))
    flat('buttons', np.concatenate(V), np.concatenate(T), SLOT['button'], np.concatenate(WW))
def blossom(x, y, cx, cy, r, turn=0., petals=5):
    """Apricot blossom: outline and stamens, 0..1 stitched thread, and its relief."""
    dx, dy = x - cx, y - cy; a = np.arctan2(dy, dx) + turn; q = np.hypot(dx, dy) / r; k = np.abs(np.cos(a * petals / 2)); rim = .58 + .42 * k ** .7 - .10 * np.exp(-((k - 1) / .015) ** 2); inside = q < rim
    return inside, q, rim, a
def paint(S):
    from paint import line, edge, stitch
    m, V = S.at('shirt'); x, y, z = V; v = V.T.astype(float); h = np.zeros(m.sum()); f = z > 0; torso_ = np.abs(x) < .150; R = S.M[..., 0]; w = wrist_dist(v, END)
    # curved placket with a gold cord on its edge
    d = np.full(m.sum(), 9.); on = f & torso_ & (y > .790); d[on] = opening(x[on], y[on]); h += (.0012 * edge(-d, .0009) * on); g = line(d + .0010, .0017) * on
    # gold lines: cuffs, hems and slits of both panels
    ax = np.abs(x); pan = (y < SLIT) & (ax < .172); lim = .085 + .012 * np.clip((SLIT - y) / .5, 0, 1); rim = np.minimum(y - HEM_, np.where(np.abs(z) > .05, np.maximum(.150 - ax, 0) + .02, 9))
    g = np.maximum(g, line(y - HEM_ - .0100, .0019) * pan); g = np.maximum(g, .9 * line(y - HEM_ - .0170, .0014) * pan); g = np.maximum(g, line(w + .0080, .0018)); g = np.maximum(g, .9 * line(w + .0145, .0014))
    h += .0006 * line(y - HEM_ - .0030, .0012) * pan; h -= .0008 * line(z + .004, .0010) * (ax > .10) * torso_ * (y > SLIT)
    # apricot blossoms climbing the front panel and one spray on the chest, embroidered
    red = np.zeros(m.sum())
    def flower(cx, cy, r, turn, where):
        nonlocal g, red, h
        i, q, rm, a = blossom(x, y, cx, cy, r, turn); i &= where; c = q < .20; red = np.maximum(red, (i & ~c) * edge((rm - q) * r - .0004, .0003) * np.clip(.86 - .62 * q / np.maximum(rm, .2), .2, 1)); g = np.maximum(g, (i & (np.abs(q - .24) < .10)) * 1. + i * line(((a * 5 / np.pi) % 2 - 1) * q * r, .0005) * (q < .52)); h += i * (.0009 * np.maximum(np.sin(np.clip(q / np.maximum(rm, .2), 0, 1) * np.pi), 0) ** .5 + .0002 * np.sin(a * 60))
    def twig(P, w0, where):
        nonlocal g, h
        P = spline(np.array(P), 60); e = np.min((x[:, None] - P[None, :, 0]) ** 2 + (y[:, None] - P[None, :, 1]) ** 2, 1) ** .5; t = line(e, w0) * where; g = np.maximum(g, t); h += .0006 * t
    F_ = f & pan; near = np.nonzero(F_)[0]
    twig([(-.105, .232), (-.070, .262), (-.052, .310), (-.020, .345), (.000, .400), (.030, .440)], .0018, F_); twig([(-.052, .310), (-.080, .350), (-.076, .392)], .0015, F_); twig([(-.020, .345), (.020, .352), (.048, .335)], .0015, F_); twig([(-.070, .262), (-.030, .262), (.004, .250)], .0015, F_)
    for a in ((-.078, .286, .0165, .2), (-.040, .322, .0200, 1.1), (-.084, .362, .0150, .7), (-.070, .402, .0105, 2.), (.004, .372, .0185, .4), (.050, .334, .0160, 1.6), (.010, .420, .0120, .9), (.034, .450, .0100, 2.4), (-.020, .268, .0165, .1), (.012, .246, .0110, 1.3), (-.100, .240, .0125, .6)): flower(*a, F_)
    C_ = f & torso_ & (y > .86); twig([(-.090, .962), (-.066, .982), (-.040, .990)], .0014, C_); [flower(*a, C_) for a in ((-.078, .984, .0120, .3), (-.052, .998, .0095, 1.2), (-.038, .984, .0070, 2.1))]
    S.ao[m] = np.maximum(S.ao[m], .66 * np.clip((.74 - y) / .06, 0, 1)); R[m] = np.clip(g, 0, 1); S.M[..., 1][m] = red * (1 - np.clip(g, 0, 1)); S.raise_(m, h)
    m, V = S.at('collar'); x, y, z = V; top_ = 1.086 + .002 + .034 - np.clip(z + .01, -.1, .1) * -.0 ; R[m] = 0.; S.raise_(m, .0003 * np.sin((x + y) * 2 * np.pi / .0030))
    m, (x, y, z) = S.at('trousers'); S.ao[m] = np.maximum(S.ao[m], .62 - .20 * np.clip((y - .55) / .15, 0, 1)); paint_trousers_silk(S); paint_shoes(S)
def paint_trousers_silk(S):
    from paint import line, edge, stitch
    m, (x, y, z) = S.at('trousers'); ax = np.abs(x); leg = .0665 + (.69935 - y) * math.tan(rad(LEG)); S.raise_(m, -.0008 * line(z + .003, .0010) * (ax > leg) + .0007 * edge(.026 - y, .0010) - .0004 * stitch(y - .0285, x + z) + .0010 * line(ax - leg, .0030) * np.clip((.62 - y) / .10, 0, 1) * (np.abs(z) > .02))
