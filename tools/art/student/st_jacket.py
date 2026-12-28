# School jacket: white body, coloured ribs, zip, slanted pockets, two sleeve stripes, name on the back.
from st_more import *
JACKET = [(.655, .1560, .1175, -.004, 2.3), (.705, .1560, .1175, -.004, 2.3), (.722, .1580, .1195, -.002, 2.3), (.750, .1660, .1285, .003, 2.3), (.800, .1665, .1290, .006, 2.3), (.870, .1625, .1255, .008, 2.25), (.940, .1615, .1195, .007, 2.25), (.995, .1600, .1090, .003, 2.3), (1.035, .1530, .0925, -.004, 2.3), (1.072, .1180, .0740, -.010, 2.1), (1.100, .0800, .0650, -.011, 2.0), (1.130, .0620, .0600, -.010, 2.0), (1.160, .058, .057, -.006, 2.0)]
END = .955
def jacket(p):
    d = shoulders(p, stack(p, JACKET, .0), .0545, .052, .004)
    for s in (-1, 1): d = smin(d, cuffed(p, s, .0585, .0565, .0480, end=END), .040)
    return d
def keep(v):
    return ((v[:, 1] > .661) | (np.abs(v[:, 0]) > .175)) & ~neckline(v, *NECK) & (wrist_dist(v, END) < 0)
NECK = (.0690, .0710, .0660)
GARMENTS = dict(shirt=(jacket, (-.42, .60, -.17), (.42, 1.18, .17), keep)); REUSE = dict(trousers='shirt_1.npz')
UNDER = dict(shirt=lambda p: trousers(p))
def sim(name, v):
    x, y, z = v.T; pin = (y < .716) & (np.abs(x) < .175) | neckline(v, *NECK, .014) | (wrist_dist(v, .86) > -.004)
    def loose(m):
        g = np.zeros_like(m); a = np.abs(m[:, 0]) > .172; belly = np.exp(-((m[:, 1] - .775) / .065) ** 2); free = rise(1.09, 1.0, m[:, 1]); g[:, 0] = g[:, 2] = .016 * free; g[:, 1] = .020 * free + .058 * belly; g[a] = (.03, .085, .05); return g
    return pin, loose, dict(bend=((.020, .70), (.042, .30)), reach=(.075,), run=dict(gap=.0045))
def outfit(D, piece, flat, decimated, copy):
    from skinw import add_flaps
    c = shirt_piece(D, piece, tris=2600, waist=(.720, .860), k=10, end=.86, flaps=dict(top=.735, low=.630, most=.7))
    grids_piece(piece, 'collar', stand_collar(jacket, NECK, .034, side=.80), 'top', k=3); inner_tee(piece, 1.104, 1.082, 1.110); pants_only(D, piece, top=.702); shoes_pieces(piece, flat, decimated, copy)
    patch_piece(piece, c, jacket, 'zip', -.0034, .0034, .664, 1.083, nx=3, ny=28, slot='metal', density=1.5, off=.0012, stiff=1); patch_piece(piece, c, jacket, 'badge', .044, .100, .972, 1.013)
    P, N, W = c.at(front(jacket, [0.], [1.064])); R = frame(N[0]); v, q = Field(lambda p: np.minimum(box(p, (0, 0, .0042), (.0036, .0050, .0022), .0012), ribbon(p, [(0, -.003, .0052), (0, -.012, .0056), (0, -.021, .0050)], .0026, .0010, (0, 0, 1), n=8)), (-.01, -.03, -.01), (.01, .012, .016), .0009).mesh(); v, t = decimated(np.asarray(v, float), q, 90); flat('puller', v @ R.T + P[0], t, SLOT['metal'], np.tile(W[0], (len(v), 1)))
def paint(S):
    from paint import line, edge, stitch, print_, ink
    m, V = S.at('shirt'); x, y, z = V; v = V.T.astype(float); h = np.zeros(m.sum()); f = z > 0; body_ = np.abs(x) < .172; w = wrist_dist(v, .86); R = S.M[..., 0]
    hem = body_ & (y < .717); h[hem] += rib(np.arctan2(x, z) * .137)[hem]; h += .0010 * edge(.717 - y, .0010) * body_; cuff = w > -.002; ang = np.where(x > 0, arm_angle(v, 1), arm_angle(v, -1)); h[cuff] += rib(ang)[cuff]; h += .0010 * edge(w + .002, .0010); R[m] = np.maximum(ink(S, m, .7165 - y) * body_, ink(S, m, w + .0015))
    # placket beside the zip, slanted welt pockets, shoulder and side seams
    a = f & body_; h[a] += (.0010 * edge(.0105 - np.abs(x), .0008) - .0004 * stitch(np.abs(x) - .0085, y))[a] * (y[a] > .716)
    u, t = np.abs(x) - .083, y - .800; c_, s_ = math.cos(.42), math.sin(.42); pu, pv = u * c_ + t * s_, -u * s_ + t * c_; d = np.minimum(.0070 - np.abs(pu), .046 - np.abs(pv)); h[a] += (.0014 * edge(d, .0008) - .0010 * line(pu, .0009) * (np.abs(pv) < .043) - .0004 * stitch(d - .0020, pv))[a]; R[m] = np.maximum(R[m], ink(S, m, d) * a)
    h -= .0011 * line(np.abs(x) - .156, .0012) * (y > .93); h -= .0008 * line(z + .004, .0010) * (np.abs(x) > .125) * body_ * (y > .717); b = ~f & body_; h[b] -= (.0010 * line(y - 1.030, .0011))[b]
    # two stripes down the outside of the sleeves
    for s in (-1, 1):
        k = 'r' if s < 0 else 'l'; S_, E_, W_ = J['arm_' + k], J['fore_' + k], J['hand_' + k]; ax = np.where(v[:, 1] > E_[1], v[:, 2] - .0, v[:, 2] - (E_[1] - v[:, 1]) * .105); outer = (x * s > .156) & ((v - S_) @ np.array([s * math.cos(rad(ARM)), math.sin(rad(ARM)), 0]) > 0) & (w < -.002)
        for z0, half in ((-.0105, .0048), (.0105, .0048)): R[m] = np.maximum(R[m], ink(S, m, half - np.abs(ax - z0)) * outer); h -= .0003 * line(np.abs(ax - z0) - half, .0006) * outer
    t_ = np.maximum(print_(S, m, lettering('NGUYỄN TRÃI', arc=.34), -x, y, 0., .938, .246), print_(S, m, lettering('TRƯỜNG THPT', font='BeVietnamPro-ExtraBold.ttf'), -x, y, 0., .988, .150)); R[m] = np.maximum(R[m], t_ * b); h += .0004 * t_ * b; S.raise_(m, h)
    m, (x, y, z) = S.at('collar'); S.raise_(m, rib(np.arctan2(x, z + .008) * .068)); R[m] = 1.
    m, (u, v_, _) = S.at('zip'); S.raise_(m, .0016 * (np.sin(v_ * .419 / .0052 * 2 * np.pi + (u > .5) * np.pi) > 0) * edge(.30 - np.abs(u - .5), .06) - .0012 * line(u - .5, .05)); S.shade[m] *= .72
    paint_trousers(S); paint_shoes(S); paint_badge(S); paint_tee(S)
