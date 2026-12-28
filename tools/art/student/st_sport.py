# PE kit: loose polo with coloured yoke and sleeves, track trousers with side stripes.
from st_more import *
TEE = [(.640, .1570, .1215, -.002, 2.3), (.700, .1560, .1205, .000, 2.3), (.780, .1500, .1150, .004, 2.3), (.860, .1470, .1110, .007, 2.25), (.930, .1480, .1075, .007, 2.25), (.990, .1500, .1010, .004, 2.3), (1.030, .1490, .0880, -.003, 2.3), (1.068, .1160, .0705, -.010, 2.1), (1.098, .0760, .0610, -.011, 2.0), (1.125, .0580, .0560, -.010, 2.0), (1.160, .055, .054, -.006, 2.0)]
CUT = .80
def tee(p):
    d = shoulders(p, stack(p, TEE, .0), .0500, .050)
    for s in (-1, 1): k = 'r' if s < 0 else 'l'; S, E = J['arm_' + k], J['fore_' + k]; d = smin(d, capsule(p, S - armdir(s) * .012, E, .0540, .0600), .038)
    return d
def sleeve_diff(v, s):
    k = 'r' if s < 0 else 'l'; S, E = J['arm_' + k], J['fore_' + k]; return attr(lambda p: stack(p, TEE, .0), v) - attr(lambda p: capsule(p, S - armdir(s) * .012, E, .0540, .0600), v)
def sleeve_side(v, s):
    """Points of the sleeve rather than of the body: whichever surface is nearer."""
    k = 'r' if s < 0 else 'l'; S, E = J['arm_' + k], J['fore_' + k]; return (v[:, 0] * s > .12) & (attr(lambda p: capsule(p, S - armdir(s) * .012, E, .0540, .0600), v) < attr(lambda p: stack(p, TEE, .0), v))
NECK = (.066, .058, .062)
def upper_dist(v):
    out = np.full(len(v), -9.)
    for s in (-1, 1): k = 'r' if s < 0 else 'l'; S, E = J['arm_' + k], J['fore_' + k]; d = (E - S) / np.linalg.norm(E - S); t = (v - S) @ d - U * CUT; out = np.where(sleeve_side(v, s), t, out)
    return out
def keep(v):
    return (v[:, 1] > .648) & ~neckline(v, *NECK) & (upper_dist(v) < 0)
GARMENTS = dict(shirt=(tee, (-.42, .60, -.17), (.42, 1.18, .17), keep)); REUSE = dict(trousers='shirt_1.npz'); UNDER = dict(shirt=lambda p: trousers(p))
def sim(name, v):
    x, y, z = v.T; pin = neckline(v, *NECK, .013)
    def loose(m):
        g = np.zeros_like(m); free = rise(1.09, 1.0, m[:, 1]); g[:, 0] = g[:, 2] = .020 * free + .020 * rise(.80, .66, m[:, 1]); g[:, 1] = .006 * free; return g
    return pin, loose, dict(bend=((.020, .60), (.042, .25)), reach=(.075,))
def outfit(D, piece, flat, decimated, copy):
    c = shirt_piece(D, piece, tris=2200, waist=(.720, .860), k=8, end=.93, flaps=dict(top=.745, low=.625, most=.8), lip=lambda p: (p[:, 1] < .70) | (p[:, 1] < .96) & (np.abs(p[:, 0]) > .13))
    v, q = collar(tee, tip=(.034, 1.056, .084)); lo = collar(tee, cols=25, tip=(.034, 1.056, .084)); piece('collar', (v, q), 0, SLOT['top'], bone='torso', low=lo, sub=1, k=4); inner_tee(piece, 1.092, 1.074)
    pants_only(D, piece, top=.700); shoes_pieces(piece, flat, decimated, copy); buttons(flat, c, tee, (1.060, 1.026)); patch_piece(piece, c, tee, 'badge', .040, .092, .962, 1.000)
def paint(S):
    from paint import line, edge, stitch, print_, ink
    m, V = S.at('shirt'); x, y, z = V; v = V.T.astype(float); h = np.zeros(m.sum()); f = z > 0; a = upper_dist(v); sl = sleeve_side(v, 1) | sleeve_side(v, -1) | (np.abs(x) > .147) & (y > .99); R = S.M[..., 0]
    yoke = np.where(f, y - (1.040 - .33 * np.maximum(0, np.abs(x) - .020)), y - (1.030 - .10 * np.abs(x))); sf = np.maximum.reduce([ink(S, m, sleeve_diff(v, s) * .8) * (x * s > .12) for s in (-1, 1)] + [ink(S, m, np.abs(x) - .147) * (y > .99)]); c = np.maximum(ink(S, m, yoke), ink(S, m, .0035 - np.abs(yoke + .0085))) * (1 - sf) + (1 - ink(S, m, .0045 - np.abs(a + .020))) * sf; side = f & ~sl
    pl = np.minimum(ink(S, m, .0135 - np.abs(x)), ink(S, m, y - .998)) * f; R[m] = c * (1 - pl)
    h += .0007 * edge(yoke, .0012) * ~sl - .0009 * line(np.abs(x) - .147, .0012) * (y > .93) - .0007 * line(z + .004, .0010) * (np.abs(x) > .118) * ~sl; h[side] += (.0010 * edge(np.minimum(.0135 - np.abs(x), y - .998), .0008) - .0004 * stitch(np.minimum(.0135 - np.abs(x), y - .998) - .0022, x + y))[side]
    h += .0006 * edge(a + .016, .0010) * sl - .0004 * (stitch(a + .0180, z, .0007) + stitch(a + .0150, z, .0007)) * sl + (.0006 * edge(.668 - y, .0010) - .0004 * (stitch(y - .6705, np.arctan2(x, z) * .12, .0007) + stitch(y - .6735, np.arctan2(x, z) * .12, .0007))) * ~sl
    b = ~f & ~sl; T = lettering('NGUYỄN TRÃI', arc=.34); t_ = print_(S, m, T, -x, y, 0., .940, .216); N = print_(S, m, lettering('1965', font='BeVietnamPro-Black.ttf'), -x, y, 0., .852, .150); g = np.maximum(t_, N) * b; R[m] = np.maximum(R[m], g); h += .0004 * g
    # breathable knit
    h += .00022 * np.sin(x * 2 * np.pi / .0042) * np.sin(y * 2 * np.pi / .0042); S.raise_(m, h); m, _ = S.at('collar'); R[m] = 1.
    paint_trousers(S, crease=False, stripe=((-.0095, .0042), (.0065, .0042))); paint_shoes(S); paint_badge(S); paint_tee(S)
