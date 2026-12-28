# Knitted V-neck vest over the white shirt, with a tie.
from st_more import *
VEST = [(.690, .1530, .1155, -.004, 2.3), (.735, .1515, .1150, -.002, 2.3), (.765, .1530, .1185, .003, 2.3), (.820, .1525, .1190, .006, 2.3), (.880, .1505, .1175, .009, 2.25), (.940, .1510, .1150, .009, 2.25), (.990, .1540, .1090, .005, 2.3), (1.032, .1520, .0935, -.003, 2.3), (1.070, .1190, .0755, -.010, 2.1), (1.100, .0790, .0655, -.011, 2.0), (1.150, .066, .063, -.008, 2.0)]
def vest(p): return shoulders(p, stack(p, VEST, .0), .0540, .050, .004)
def arm_edge(v): return np.abs(v[:, 0]) - (.1365 + .020 * np.clip((.985 - v[:, 1]) / .10, 0, 1) ** 2)          # past the armhole
def vee(v): return np.where(v[:, 2] > 0, v[:, 1] - (.952 + 2.05 * np.maximum(np.abs(v[:, 0]) - .004, 0)), np.where(v[:, 1] > 1.0, .080 * (1 - np.hypot(v[:, 0] / .0855, v[:, 2] / .0800)), -9.))      # inside the neck opening: a V in front, round at the back
def keep(v): return (v[:, 1] > .697) & ~((arm_edge(v) > 0) & (v[:, 1] > .905)) & (np.abs(v[:, 0]) < .175) & ~((vee(v) > 0) & (np.abs(v[:, 0]) < .088))
GARMENTS = dict(vest=(vest, (-.20, .64, -.16), (.20, 1.18, .16), keep)); REUSE = dict(trousers='shirt_1.npz', shirt='shirt_1.npz')
UNDER = dict(vest=lambda p: np.minimum(trousers(p), shirt(p) - F(.004)))
def sim(name, v):
    x, y, z = v.T; pin = (np.abs(vee(v)) < .012) & (y > 1.05) | (y < .728)
    def loose(m): g = np.zeros_like(m); belly = np.exp(-((m[:, 1] - .780) / .060) ** 2); g[:, 0] = g[:, 2] = .008; g[:, 1] = .012 + .045 * belly; return g
    return pin, loose, dict(bend=((.022, .75), (.050, .40)), reach=(.075,), run=dict(gap=.0040))
def tie():
    """Knot and blade as one grid: rows from the collar down, columns across, edges folded back."""
    rows = [(1.0905, .0100, .0620, .0030), (1.0850, .0140, .0720, .0060), (1.0760, .0150, .0795, .0075), (1.0670, .0118, .0805, .0050), (1.0635, .0098, .0800, .0020), (1.0600, .0104, .0835, .0030), (1.0400, .0122, .0935, .0032), (1.0150, .0144, .1035, .0032), (.9900, .0163, .1110, .0032), (.9650, .0180, .1165, .0030), (.9400, .0194, .1200, .0030), (.9150, .0205, .1215, .0028)]
    R = spline(np.array(rows), 45); c = np.linspace(-1, 1, 9); u = np.array([-.86, -1., -.97, -.6, 0, .6, .97, 1., .86]); b = np.array([-.9, -.35, .25, .75, 1., .75, .25, -.35, -.9]); return np.stack([np.stack([u * w, np.full(9, y), z + b * h], 1) for y, w, z, h in R])
def outfit(D, piece, flat, decimated, copy):
    from skinw import diffuse, label_top, add_flaps
    r = D['shirt_r'].astype(float); q = D['shirt_q']; e = arm_edge(r); show = (e > -.030) & (r[:, 1] > .60) & ((np.abs(r[:, 0]) > .150) | (r[:, 1] > .905)) | (vee(r) > -.018); k = show[q].all(1); used = np.unique(q[k]); re = np.full(len(r), -1); re[used] = np.arange(len(used)); D['full_v'], D['full_q'], D['full_r'] = D['shirt_v'], q, D['shirt_r']
    n_ = Cloth_(D['shirt_v'].astype(float), q, r, r).n; sink = .0055 * np.clip(np.minimum(-e, -vee(r)) / .007, 0, 1); D['shirt_v'] = (D['shirt_v'] - n_ * sink[:, None]).astype(np.float32)          # tucked under the knit
    D['shirt_v'], D['shirt_r'], D['shirt_q'] = D['shirt_v'][used], D['shirt_r'][used], re[q[k]]; c0 = shirt_piece(D, piece, tris=1700, k=8, slot='trim', weights=dict(v=D['full_v'], r=D['full_r'], q=D['full_q'], part=used)); collar_piece(piece, slot='trim', gap=.06)
    v, q, r = D['vest_v'].astype(float), D['vest_q'], D['vest_r'].astype(float); W = diffuse(v, q, label_top(r, waist=(.760, .890)), .022); W = add_flaps(r, W, top=.745, low=.640, most=.6); W = diffuse(v, q, W, .008)
    piece('vest', (v, q), 1300, SLOT['top'], rest=r, weigh=lambda p: W, sub=1, k=6, lip=lambda p: np.ones(len(p), bool), protect=lambda p: np.exp(-(np.minimum(np.abs(vee(r)), np.abs(arm_edge(r))) / .012) ** 2) * .7); c = Cloth_(v, q, r, W)
    g = tie(); g[..., 2] += .0035; n, m = g.shape[:2]; lo = g[::4]; piece('tie', (g.reshape(-1, 3), grid_faces(n, m)[:, ::-1]), 0, SLOT['tie'], bone='torso', low=(lo.reshape(-1, 3), grid_faces(len(lo), m)[:, ::-1]), sub=1, k=1)
    pants_only(D, piece, top=.734); shoes_pieces(piece, flat, decimated, copy); patch_piece(piece, c, vest, 'badge', .052, .100, .945, .980)
def paint(S):
    from paint import line, edge, stitch, ink
    paint_shirt(S, pocket=False); m, V = S.at('vest'); x, y, z = V; v = V.T.astype(float); h = np.zeros(m.sum()); R = S.M[..., 0]; f = z > 0
    a, n = -arm_edge(v) + np.where(y < .905, 1., 0.), np.where((np.abs(x) < .100) & (f | (y > 1.0)), -vee(v) * np.where(f, .44, 1.), 9.); band = np.minimum(np.where(y > .90, a, 9), n); hem = y < .729; ang = np.arctan2(x, z) * .14; collar_ = np.abs(x) < .078
    knit = .00055 * np.abs(np.sin(ang * np.pi / .0052)) + .00020 * np.sin(y * 2 * np.pi / .0040 + 3. * np.abs(np.sin(ang * np.pi / .0052))); h += knit * ~hem; h[hem] += rib(ang, .0050, .0012)[hem]; h += .0010 * edge(.0125 - band, .0009) + .0009 * edge(.729 - y, .0010); t = band < .0125; h[t] += rib((x + y), .0046, .0010)[t]
    # two cables down the front and back
    for cx in (-.050, .050):
        d = x - cx; on = np.abs(d) < .0125; ph = y * 2 * np.pi / .034; s1, s2 = .0052 * np.sin(ph), -.0052 * np.sin(ph); r1, r2 = np.exp(-((d - s1) / .0036) ** 2) * (1 + .5 * np.cos(ph)), np.exp(-((d - s2) / .0036) ** 2) * (1 - .5 * np.cos(ph)); h += (.0016 * np.maximum(r1, r2) - .0008 * line(np.abs(d) - .0118, .0010) - .0005) * on * (~hem) * edge(band - .014, .002)
    R[m] = np.maximum(R[m], ink(S, m, .0036 - np.abs(n - .0066)))          # one band: two hairlines ran together at this size
    for d0 in (.7110, .7200): R[m] = np.maximum(R[m], ink(S, m, .0019 - np.abs(y - d0)))
    S.raise_(m, h); m, (x, y, z) = S.at('tie'); st = ((x + y * .9) % .022) / .022; S.M[..., 0][m] = ink(S, m, (.0024 - np.abs(st - .5) * .022) * .74) * (y < 1.064); S.raise_(m, .0002 * np.sin((x - y) * 2 * np.pi / .0022)); paint_trousers(S); paint_shoes(S); paint_badge(S)
