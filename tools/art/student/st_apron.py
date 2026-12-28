# Canteen apron over the shirt: bib, skirt hanging from the waist tie, kangaroo pocket, neck loop and a bow at the back.
from st_x import *
from skinw import add_flaps, ramp
GARMENTS = {}
def wear(p): return np.minimum(shirt(p), trousers(p))
def OCC(p): return np.minimum(body(p), wear(p) + F(.003))
OCCLUDER = (OCC, (-.45, -.02, -.2), (.45, 1.25, .2))
TOP, WAIST, HEM = 1.0280, .8040, .4720; ROWS = 113
def smooth1(a, s, axis):
    k = int(3 * s) + 1; w = np.exp(-.5 * (np.arange(-k, k + 1) / s) ** 2); w /= w.sum(); a = np.moveaxis(a, axis, -1); p = np.pad(a, [(0, 0)] * (a.ndim - 1) + [(k, k)], mode='edge'); return np.moveaxis(np.apply_along_axis(lambda v: np.convolve(v, w, 'valid'), -1, p), -1, axis)
def sections(y, phi):
    """Distance from the axis to the clothes for each height and angle: the first exit, sleeves are never reached."""
    r = np.linspace(.035, .200, 100); Y, PH, R_ = np.meshgrid(y, phi, r, indexing='ij'); d = attr(wear, np.stack([R_ * np.sin(PH), Y, R_ * np.cos(PH)], -1).reshape(-1, 3)).reshape(R_.shape); ins = d < 0; j = np.where(ins.any(2), ins.shape[2] - 1 - np.argmax(ins[:, :, ::-1], 2), 0)
    first = np.argmax(~ins & (np.cumsum(ins, 2) > 0), 2); k = np.where((~ins & (np.cumsum(ins, 2) > 0)).any(2), first, j); return np.where(ins.any(2), r[np.clip(k, 0, 99)], .035)
def width(y):                                              # half width along the cloth
    return np.interp(y, [HEM, .560, .700, .790, .822, .852, .890, .940, TOP], [.2320, .2300, .2240, .2150, .1960, .1500, .1120, .0920, .0800])
def surface(cols=121):
    y = np.linspace(TOP, HEM, ROWS); phi = np.radians(np.linspace(-126, 126, 127)); r = sections(y, phi); low = y < WAIST; i = int(np.argmax(low)); r = smooth1(smooth1(r, 3., 0), 3.5, 1); r[i:] = np.maximum.accumulate(r[i:], 0)
    # an ellipse-like hull at every height, so the cloth spans hollows
    x, z = r * np.sin(phi), r * np.cos(phi)
    for a in range(len(y)):
        n = np.stack([np.sin(phi), np.cos(phi)], 1); sup = (x[a][None] * n[:, :1] + z[a][None] * n[:, 1:]).max(1); q = np.min(sup[:, None] / np.maximum(n @ np.stack([np.sin(phi), np.cos(phi)]), 1e-3) + 9 * (n @ np.stack([np.sin(phi), np.cos(phi)]) < .2), 0); r[a] = q
    r = smooth1(r, 2.5, 1); drop = np.clip((WAIST - y) / (WAIST - HEM), 0, 1); gap = np.where(y > WAIST, .0062 + .0040 * np.clip((y - .84) / .1, 0, 1) * np.clip((1.02 - y) / .05, 0, 1), .0062 + .0060 * np.clip(drop / .12, 0, 1)); r = r + gap[:, None] + .034 * drop[:, None] ** 1.25
    f = np.clip((drop - .10) / .55, 0, 1)[:, None]; r = r + f * (.0085 * np.cos(phi * 8.2 + .9 + .5 * np.sin(phi * 3)) * (.55 + .45 * np.abs(phi) / 1.6) + .0040 * np.cos(phi * 15 + 2.)); r += .0022 * np.exp(-((drop - .035) / .035) ** 2)[:, None] * np.cos(phi * 21 + np.sin(phi * 5)) * (y < WAIST)[:, None]
    C = np.stack([r * np.sin(phi), np.repeat(y[:, None], len(phi), 1), r * np.cos(phi)], 2); L = np.concatenate([np.zeros((ROWS, 1)), np.cumsum(np.linalg.norm(np.diff(C, axis=1), axis=2), 1)], 1); L -= np.array([np.interp(0, phi, l) for l in L])[:, None]
    s = np.linspace(-1, 1, cols)[None] * width(y)[:, None]; G = np.stack([np.stack([np.interp(s[a], L[a], C[a, :, k]) for k in range(3)], 1) for a in range(ROWS)]); G[:, :, 1] -= (.012 * np.clip((np.abs(s) - .06) / .16, 0, 1) ** 2 * drop[:, None]); return G, np.stack([s, np.repeat(y[:, None], cols, 1), 0 * s], 2)
def back(P): return np.stack([P[:, 0], P[:, 1], P[:, 2]], 1)
def outfit(D, piece, flat, decimated, copy):
    G, Q = surface(); n, m = G.shape[:2]; f = grid_faces(n, m); a = np.cross(G[60, 61] - G[60, 60], G[61, 60] - G[60, 60]); f = f if a[2] > 0 else f[:, ::-1]; i = np.unique(np.r_[0, 8, 16, 24, 32, 38, 43, 46, 50, 56, 64, 74, 84, 94, 104, 112]); j = np.arange(0, m, 5); lo = G[i][:, j]; lf = grid_faces(len(i), len(j)); lf = lf if a[2] > 0 else lf[:, ::-1]; v = G.reshape(-1, 3)
    def weigh(p): W = np.zeros((len(v), len(BONES_))); t = ramp(.770, .885, v[:, 1]); W[:, B_['torso']] = t; W[:, B_['pelvis']] = 1 - t; return add_flaps(v, W, top=.760, low=.600, most=.90)
    from skinw import BONES as BONES_, B as B_
    g = piece('panel', (v, f), 0, SLOT['top'], rest=Q.reshape(-1, 3), weigh=weigh, low=(lo.reshape(-1, 3), lf), k=3, sub=1); g['cage'] = .008
    e = G[0, 3]; half = np.array([(e[0] * -1, e[1] - .006, e[2] - .001), (.0790, 1.0620, .0700), (.0790, 1.0980, .0260), (.0720, 1.1130, -.0240), (.0440, 1.1130, -.0640), (0, 1.1100, -.0780)]); P = np.concatenate([half, half[-2::-1] * (-1, 1, 1)]); P, _ = resample(P, 89); gap = np.interp(np.abs(np.linspace(-1, 1, 89)), [0, .45, .8, 1], [.0120, .0130, .0080, .0075])
    for _ in range(8): P = P - gradient(shirt, P) * np.clip(attr(shirt, P) - gap, -.02, .02)[:, None]
    P = smooth_rows(P, 5); g, r = band(P, smooth_rows(np.array(gradient(shirt, P)), 6), .0085, .0013, 10, .5, .8); loft(piece, 'loop', g, 'trim', r, 'torso', True, 4, rows=5, cols=2, density=.8, cage=.003)
    ph = np.radians(np.linspace(84, 276, 97)); y0 = WAIST - .002; r0 = sections(np.array([y0]), ph)[0]; r0 = smooth1(r0[None], 4., 1)[0] + .0062; P = np.stack([r0 * np.sin(ph), np.full(97, y0), r0 * np.cos(ph)], 1); g, r = band(P, np.stack([np.sin(ph), 0 * ph, np.cos(ph)], 1), .0095, .0014, 10, .5, .8); loft(piece, 'tie', g, 'trim', r, 'torso', True, 3, rows=6, cols=2, density=.8, cage=.003)
    zb = P[48, 2] - .0030                                   # the bow
    for name, pts in (('loop_a', [(0, 0, -.004), (.020, .013, -.010), (.046, .017, -.013), (.063, .004, -.011), (.050, -.013, -.009), (.022, -.009, -.008), (0, 0, -.004)]), ('tail_a', [(0, 0, -.004), (.010, -.024, -.010), (.018, -.060, -.010), (.021, -.100, -.006)])):
        for s, k in ((1, 'l'), (-1, 'r')):
            q = np.array(pts) * (s, 1, 1) + (0, y0, zb); q, _ = resample(q, 49); T = np.gradient(q, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); N = np.cross(T, (0, 0, 1.)) if name == 'loop_a' else np.tile((0, 0, -1.), (49, 1)); g, r = band(q, N if name == 'tail_a' else N * .55 + np.array([0, 0, -.45]), .0090, .0012, 8, .5, .8); loft(piece, name + k, g, 'trim', r, 'torso', True, 3, rows=6, cols=2, density=.6, cage=.003)
    lumps(flat, 'knot', lambda p: ell(p, (0, y0, zb - .006), (.0100, .0105, .0070)), (-.02, y0 - .02, zb - .03), (.02, y0 + .02, zb + .01), .0014, 90, 'trim', decimated)
def paint(S):
    from paint import line, edge, stitch, ink, print_
    m, (s, y, _) = S.at('panel'); w = width(y); e = np.minimum(w - np.abs(s), np.minimum(TOP - y, y - HEM)); h = .0011 * edge(.0100 - e, .0009) - .0005 * stitch(e - .0080, s + y, .0007); px, py = np.abs(s) - .0880, np.abs(y - .6560) - .0560; pd = -np.maximum(px, py); cut_ = (np.abs(s) + (y - .6560) - .1200) * .7; pd = np.minimum(pd, -cut_); h += .0015 * edge(pd, .0010) - .0006 * stitch(pd - .0040, s + y, .0007) - .0005 * stitch(pd - .0085, s + y, .0007) - .0010 * line(s, .0008) * (pd > 0) - .0006 * (stitch(np.abs(s) - .0040, y, .0007)) * (pd > 0)
    h += .0012 * line(pd - .0060, .0060) * (y > .700) + .00016 * np.sin((s + y) * 2 * np.pi / .0026); wave = .0011 * np.sin(s * 60 + 3 * np.sin(y * 14)) * np.exp(-((y - .770) / .028) ** 2) + .0010 * np.sin(s * 34 + y * 55 + 2 * np.sin(s * 21)) * np.clip((.87 - y) / .02, 0, 1) * np.clip((y - .81) / .02, 0, 1); S.raise_(m, h + wave)
    T = S.M[..., 0]; T[m] = np.maximum.reduce([ink(S, m, .0050 - e), print_(S, m, lettering('CĂNG TIN'), s, y, 0, .9660, .1300), print_(S, m, lettering('NGUYỄN TRÃI', font='BeVietnamPro-SemiBold.ttf'), s, y, 0, .9350, .1080), ink(S, m, .0011 - np.abs(y - .9505)) * (np.abs(s) < .050)])
    m, (x, t, _) = S.at('loop', 'tie', 'loop_a*', 'tail_a*'); S.raise_(m, .0003 * np.sin((t + np.abs(x)) * 2 * np.pi / .0030) - .0006 * line(np.abs(x) - .0065, .0007))
