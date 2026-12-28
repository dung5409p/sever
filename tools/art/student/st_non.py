# Palm-leaf hat (non la): pressed leaves over sixteen hoops, bamboo rim, silk ribbon under the chin.
from st_x import *
GARMENTS = {}; OCCLUDER = HEADBOX
O = np.array([0, .3160, -.0060]); TILT = euler(rx=-7); R, H, HOOPS = .4300, .3420, 16
def out(P): return world(np.asarray(P, float) @ TILT.T + O)
def height(r): t = r / R; return H * (1 - t) + .009 * np.sin(np.pi * t)
def shell(cols=180):
    a = np.linspace(.003, R - .001, 61); b = np.linspace(R - .010, .012, 25)
    r = np.r_[a, R + .0032, R + .0068, R + .0042, R - .0020, R - .0068, b]; y = np.r_[height(a), .0050, -.0002, -.0060, -.0070, -.0030, height(b) - .0075]
    t = np.r_[a / R, np.linspace(.2, .8, 5), b / R]; s = np.r_[np.full(61, .5), np.zeros(5), np.full(25, -.5)]; th = np.linspace(-np.pi, np.pi, cols, endpoint=False)
    G = np.stack([r[:, None] * np.sin(th), np.repeat(y[:, None], cols, 1), r[:, None] * np.cos(th)], 2); return G, np.stack([np.repeat(th[None] / (2 * np.pi), len(r), 0), np.repeat(t[:, None], cols, 1), np.repeat(s[:, None], cols, 1)], 2)
def ribbon_path(n=97):
    """From the inside of the hat down along the cheeks, close under the chin."""
    half = np.array([(.2480, .4440, .004), (.2660, .3900, .010), (.2740, .3200, .016), (.2640, .2400, .026), (.2360, .1500, .040), (.1780, .0720, .052), (.0980, .0180, .062), (0, -.0040, .066)]); P = np.concatenate([half * (-1, 1, 1), half[-2::-1]]); Q, _ = resample(P, n)
    W = world(Q); u = np.abs(np.linspace(-1, 1, n)); gap = np.interp(u, [0, .30, .55, .80, 1], [.0050, .0070, .0200, .0400, .0400]); k = slice(8, n - 8); S = W[k].copy()
    for _ in range(8): S = S - gradient(head_occ, S) * np.clip(attr(head_occ, S) - gap[k], -.02, .02)[:, None]
    W[k] = S; W = smooth_rows(W, 8); return W, smooth_rows(np.array(gradient(head_occ, W)), 8)
def outfit(D, piece, flat, decimated, copy):
    G, Q = shell(); M, MR = cut_open(G, Q, (1, 0, 0)); f = grid_faces(*M.shape[:2]); i = np.r_[0, 6, 18, 34, 50, 60, 62, 64, 66, 74, 84, len(G) - 1]; lo = G[i][:, ::5]; lf = grid_faces(len(i), lo.shape[1], True); a = np.cross(G[30, 1] - G[30, 0], G[31, 0] - G[30, 0]); f, lf = (f, lf) if a[1] > 0 else (f[:, ::-1], lf[:, ::-1])
    g = piece('shell', (out(M.reshape(-1, 3)), f), 0, SLOT['top'], rest=MR.reshape(-1, 3), bone='head', low=(out(lo.reshape(-1, 3)), lf), k=10, sub=1); g['cage'] = .006
    P, N = ribbon_path(); g, r = band(P, N, .0120, .0011, 10, .5, .8); loft(piece, 'ribbon', g, 'tie', r, 'head', True, 4, rows=5, cols=2, density=.7, cage=.004)
def paint(S):
    from paint import line, edge, stitch, ink
    m, (u, t, s) = S.at('shell'); th = u * 2 * np.pi; r = t * R * HS; o, i = s > .25, s < -.25; rim = ~o & ~i; slope = math.hypot(R, H) * HS; rng = np.random.default_rng(9); h = np.zeros(m.sum()); sh = np.ones(m.sum()); q = t * HOOPS; d = (q - np.round(q)) * slope / HOOPS; k = np.round(q)
    # leaves run down from the tip, each one lies over its neighbour
    L = 56; f = (u + .5) * L + .16 * np.sin(t * 7 + u * 31); leaf = np.floor(f).astype(int) % L; c = f - np.floor(f); tone = rng.uniform(-1, 1, L)[leaf]; tone2 = rng.uniform(-1, 1, (HOOPS + 1, L))[np.clip(k, 0, HOOPS).astype(int), leaf]; fine = np.sin(c * 2 * np.pi * 5 + tone * 9) * .5 + np.sin(c * 2 * np.pi * 11 + 3 * tone2) * .5; far = np.clip((t - .07) / .10, 0, 1)
    h += (.0009 * (c - .5) - .0010 * line(np.minimum(c, 1 - c) * 2 * np.pi * r / L, .0012) + .00022 * fine) * far * (o | i) + .0012 * line(d, .0052) * o + .0026 * line(d, .0032) * i
    sh *= 1 - (.075 * (1 - tone) + .040 * (1 - tone2) + .050 * (.5 - .5 * fine)) * far * .8; sh *= 1 - .22 * line(np.minimum(c, 1 - c) * 2 * np.pi * r / L, .0016) * far * (o | i); sh[o] *= (1 - .10 * line(d, .0022))[o]; sh[i] *= .80
    n = np.round(th * r / .0125); x = th * r - n * .0125; dash = line(d - .0006 * np.where(n % 2, 1, -1), .0010) * line(x, .0034); h -= .0008 * dash * o; sh[o] *= (1 - .30 * dash)[o]              # sewing thread on every hoop
    h[rim] += (.0007 * np.abs(np.sin(th * 90)) - .0012 * line((th * 9 / np.pi) % 1 - .5, .05))[rim]; S.M[..., 0][m] = np.maximum(rim * 1., ink(S, m, .0165 - r) * o); S.raise_(m, h); S.shade[m] *= sh
    m, (x, t, s) = S.at('ribbon'); S.raise_(m, .00035 * np.sin(x * 2 * np.pi / .0026) - .0005 * line(np.abs(x) - .0100, .0008)); S.shade[m] *= .93 + .07 * np.cos(x * 2 * np.pi / .024)
