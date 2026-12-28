# Knitted scarf: one full turn around the neck, both ends hanging in front, fringes.
from st_x import *
GARMENTS = {}
def OCC(p): return np.minimum(body(p), shirt(p) + F(.004))
OCCLUDER = (OCC, (-.45, -.02, -.2), (.45, 1.25, .2))
def ring(rows=144, cols=40):
    t = np.linspace(np.pi, 3 * np.pi, rows, endpoint=False); b = np.linspace(0, 2 * np.pi, cols, endpoint=False); T, Bm = np.meshgrid(t, b, indexing='ij'); c, s = np.cos(T), np.sin(T); rad0 = .0860 - .0020 * c; y0 = 1.0990 - .0200 * np.maximum(c, 0) ** 1.3 + .0060 * np.maximum(-c, 0)
    fold = 1 + .10 * np.sin(Bm * 3 + T * 2.0 + .6) + .055 * np.sin(Bm * 5 - T * 3.0 + 1.9) + .03 * np.sin(T * 7 + Bm * 2); rr, ry = .0275 * fold, .0335 * fold; out = rad0 + rr * np.cos(Bm); G = np.stack([s * out, y0 + ry * np.sin(Bm) - .10 * (out - rad0), -.0090 + c * out * .97], 2)
    return G, np.stack([Bm * .031, T * .088, np.full(T.shape, .3)], 2)
def tail(P, half, gap, n=61):
    Q, _ = resample(np.array(P, float), n); k = 5; fit, N = settled(shirt, Q[k:], gap); free = np.linspace(0, 1, n - k)[:, None] ** 2; Q[k:] = fit + np.array([0, 0, .010]) * free; Q = smooth_rows(Q, 6); L = np.linspace(0, 1, n); N = np.array(gradient(shirt, Q)); N = smooth_rows(N * (.6, .2, 1) + (0, 0, .4), 6)
    w = half * np.interp(L, [0, .10, .35, 1], [.62, .74, .95, 1.06]); G, R = band(Q, N, w, .0062, 20, .55, .9); wave = .0042 * np.sin(R[..., 0] / half * 3.4 + R[..., 1] * 16)[..., None] * np.clip(R[..., 1:2] / .06, 0, 1); G = G + N.mean(0) * wave; return G, R, Q, N, w
TAILS = dict(a=([(-.044, 1.086, .066), (-.014, 1.078, .092), (.020, 1.056, .107), (.038, 1.016, .114), (.046, .960, .122), (.050, .900, .126), (.052, .842, .126)], .0330, .0115), b=([(.046, 1.078, .066), (.018, 1.066, .086), (-.012, 1.040, .098), (-.026, .996, .106), (-.032, .950, .114), (-.036, .905, .118)], .0315, .0075))
def outfit(D, piece, flat, decimated, copy):
    G, R = ring(); H, HR = cut_open(G, R, (2 * np.pi * .031, 0, 0)); H, HR = cut_open(H, HR, (0, 2 * np.pi * .088, 0), 0); f = grid_faces(*H.shape[:2]); lo = G[::4][:, ::4]; n_, m_ = lo.shape[:2]; j = np.arange(m_); j1 = (j + 1) % m_; lf = np.concatenate([grid_faces(n_, m_, True), np.stack([(n_ - 1) * m_ + j, (n_ - 1) * m_ + j1, j1, j], 1)])
    a, b = G[0, 1] - G[0, 0], G[1, 0] - G[0, 0]; flip = np.dot(np.cross(a, b), G[0, 0] - G[0].mean(0)) < 0; f, lf = (f[:, ::-1], lf[:, ::-1]) if flip else (f, lf); g = piece('ring', (H.reshape(-1, 3), f), 0, SLOT['top'], rest=HR.reshape(-1, 3), bone='torso', low=(lo.reshape(-1, 3), lf), k=9, sub=1); g['cage'] = .006
    V, T, WW = [], [], []
    for name, spec in TAILS.items():
        G, R, Q, N, w = tail(*spec); loft(piece, 'tail_' + name, G, 'top', R + (0, 0, .5 if name == 'a' else .5), 'torso', True, 4, rows=5, cols=2, cage=.005); t = Q[-1] - Q[-3]; t /= np.linalg.norm(t); n = N[-1] / np.linalg.norm(N[-1]); W_ = np.cross(t, n); rng = np.random.default_rng(5)
        for u in np.linspace(-.9, .9, 9):
            p0 = Q[-1] + W_ * u * w[-1] - t * .003; d = t + W_ * rng.uniform(-.16, .16) + n * rng.uniform(-.05, .20); pts = np.array([p0, p0 + d * .012, p0 + d * .027 + n * .001]); rad_ = [.0031, .0026, .0033]; k = sum(map(len, V)); an = np.linspace(0, 2 * np.pi, 5, endpoint=False); ringp = np.concatenate([p + (np.cos(an)[:, None] * W_ + np.sin(an)[:, None] * n) * r for p, r in zip(pts, rad_)] + [pts[-1:] + d * .002]); q = grid_faces(3, 5, True); f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]], np.stack([10 + np.arange(5), 10 + (np.arange(5) + 1) % 5, np.full(5, 15)], 1)])
            fn = np.cross(ringp[f[0, 1]] - ringp[f[0, 0]], ringp[f[0, 2]] - ringp[f[0, 0]]); f = f if np.dot(fn, ringp[f[0]].mean(0) - pts[:2].mean(0)) > 0 else f[:, ::-1]; V.append(ringp); T.append(f + k); WW.append(one('torso', len(ringp)))
    flat('fringe', np.concatenate(V), np.concatenate(T), SLOT['lace'], np.concatenate(WW))
def knit(u, t, w=.0068, r=.0062):
    """Stockinette: columns of little Vs."""
    c = (u / w) % 1; k = np.abs(c - .5) * 2; ph = (t / r + k * .55) % 1; return .0015 * np.abs(np.sin(c * np.pi)) ** .55 * (.55 + .45 * np.sin(ph * 2 * np.pi)) - .0008 * np.exp(-((k - 1) / .16) ** 2)
def paint(S):
    from paint import line, edge, ink
    m, (u, t, _) = S.at('ring'); S.raise_(m, knit(u, t, .0068)); S.shade[m] *= .86 + .14 * np.abs(np.sin(u / .0068 * np.pi)) ** .5
    m, (u, t, s) = S.at('tail*'); S.raise_(m, knit(u, t)); S.shade[m] *= .86 + .14 * np.abs(np.sin(u / .0068 * np.pi)) ** .5
    for name, L in (('tail_a', .272), ('tail_b', .206)):
        m, (u, t, s) = S.at(name); e = t.max() - t; S.M[..., 0][m] = np.maximum.reduce([ink(S, m, .0085 - np.abs(e - .030)), ink(S, m, .0030 - np.abs(e - .049)), ink(S, m, .0030 - np.abs(e - .011))])
