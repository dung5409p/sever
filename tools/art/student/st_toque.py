# Canteen cook's hat: straight band and a soft pleated top.
from st_x import *
GARMENTS = {}; OCCLUDER = HEADBOX
O = np.array([0, .3050, -.0210]); TILT = euler(rx=5); AX, AZ = .2345, .2295; PLEATS = 22
def out(P): return world(np.asarray(P, float) @ TILT.T + O)
PROF = np.array([(.966, .0400), (.966, .0100), (.972, -.0110), (.990, -.0148), (1.004, -.0120), (1.006, .0), (1.010, .0400), (1.012, .0760), (1.006, .0840), (1.030, .0930), (1.100, .1090), (1.180, .1330), (1.225, .1620), (1.215, .1930), (1.130, .2230), (.960, .2460), (.720, .2580), (.440, .2590), (.190, .2520), (.030, .2480)])
def shell(rows=97, cols=264):
    P, t = resample(np.column_stack([PROF * [.23, 1], np.zeros(len(PROF))]), rows); r, y = P[:, :1] / .23, P[:, 1:2]; th = np.linspace(-np.pi, np.pi, cols, endpoint=False)[None]; i0 = int(np.argmin(np.hypot(P[:, 0] / .23 - 1.006, P[:, 1] - .084))); up = (np.arange(rows) >= i0)[:, None]
    ph = PLEATS * th + 1.1 * np.sin(th * 3 + .7) + .8 * np.sin(th * 5 + 2.); w = up * np.clip((y - .084) / .040, 0, 1) * np.clip((r - .10) / .5, 0, 1); g = r * (1 + w * (.034 * np.cos(ph) + .012 * np.cos(ph * 2 + 1.) + .028 * np.sin(th * 2 + .5) + .018 * np.sin(th * 3 + 2.))); Y = y + up * np.clip((y - .13) / .08, 0, 1) * (.0100 * np.sin(th + .6) + .0060 * np.sin(th * 3 + 1.) + .0035 * np.cos(ph) * np.clip(r / .6, 0, 1))
    G = np.stack([AX * g * np.sin(th), np.broadcast_to(Y, g.shape), AZ * g * np.cos(th)], 2); return G, np.stack([np.repeat(th / (2 * np.pi), rows, 0), np.repeat(t[:, None], cols, 1), np.full((rows, cols), 0.)], 2), i0
def outfit(D, piece, flat, decimated, copy):
    G, Q, i0 = shell(); n = len(G); M, MR = cut_open(G, Q, (1, 0, 0)); f = grid_faces(*M.shape[:2]); i = np.unique(np.r_[0, 6, 10, 13, 17, i0 - 1, i0, i0 + 2, np.arange(i0 + 5, n, 5), n - 1]); lo = G[i][:, ::6]; lf = grid_faces(len(i), lo.shape[1], True); a = np.cross(G[60, 1] - G[60, 0], G[61, 0] - G[60, 0]) @ (G[60, 0] - (0, .12, 0)); f, lf = (f, lf) if a > 0 else (f[:, ::-1], lf[:, ::-1])
    g = piece('hat', (out(M.reshape(-1, 3)), f), 0, SLOT['top'], rest=MR.reshape(-1, 3), bone='head', low=(out(lo.reshape(-1, 3)), lf), k=10, sub=1); g['cage'] = .012
def paint(S):
    from paint import line, edge, stitch
    m, (u, t, _) = S.at('hat'); th = u * 2 * np.pi; P, L = resample(np.column_stack([PROF * [.23, 1], np.zeros(len(PROF))]), 97); T0 = L[int(np.argmin(np.hypot(P[:, 0] / .23 - 1.006, P[:, 1] - .084)))]; low = L[int(np.argmin(P[:, 1]))]; r = np.interp(t, L, P[:, 0]); ph = PLEATS * th + 1.1 * np.sin(th * 3 + .7) + .8 * np.sin(th * 5 + 2.); above = np.clip((t - T0) / .012, 0, 1); fall = np.exp(-np.maximum(t - T0, 0) / .050)
    h = -.0012 * line(t - T0, .0018) - .0006 * stitch(t - T0 + .0060, th * .23, .0007) - .0006 * stitch(t - low - .0090, th * .23, .0007) * (t > low); h += above * fall * (.0018 * np.cos(ph * 2 + .6) + .0010 * np.cos(ph * 3 + 2.)); h += .00025 * np.sin(th * .23 * 2 * np.pi / .0022) * np.sin(t * 2 * np.pi / .0022); S.raise_(m, h); S.shade[m] *= 1 - .16 * above * fall * (.5 - .5 * np.cos(ph * 2 + .6))
