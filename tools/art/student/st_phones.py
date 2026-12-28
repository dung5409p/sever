# Over-ear headphones: padded band, sliding metal arms, cushioned cups with a light ring.
from st_x import *
GARMENTS = {}; OCCLUDER = HEADBOX
C = np.array([.2600, .2060, -.0120]); LEAN = euler(rz=7)
ARC = np.array([(.2720, .2900, -.012), (.2700, .3600, -.012), (.2480, .4450, -.012), (.1980, .5230, -.012), (.1180, .5740, -.012), (.0400, .5900, -.012), (-.0400, .5900, -.012), (-.1180, .5740, -.012), (-.1980, .5230, -.012), (-.2480, .4450, -.012), (-.2700, .3600, -.012), (-.2720, .2900, -.012)])
def frame_of(P): T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); N = np.cross(np.array([0, 0, 1.]), T); N *= np.sign((N * (P - (0, .30, -.012))).sum(1, keepdims=True)); return N
def shell(s):
    """Turned cup: half profile (along the ear axis outwards, radius) swept around, squashed a little front to back."""
    prof = np.array([(-.0120, .0360), (-.0120, .0480), (-.0100, .0590), (-.0020, .0650), (.0080, .0655), (.0170, .0620), (.0225, .0545), (.0240, .0480), (.0228, .0450), (.0236, .0400), (.0262, .0240), (.0268, .0010)]); P, t = resample(np.column_stack([prof, 0 * prof[:, 0]]), 49); a = np.linspace(0, 2 * np.pi, 72, endpoint=False)
    G = np.stack([np.repeat(P[:, :1], 72, 1), P[:, 1:2] * np.cos(a)[None] * 1.06, P[:, 1:2] * np.sin(a)[None] * .96], 2); R = np.stack([np.repeat(P[:, 1:2], 72, 1), np.repeat(a[None] / (2 * np.pi) - .5, 49, 0), np.repeat(P[:, :1], 72, 1)], 2); return G, R
def cushion():
    a = np.linspace(0, 2 * np.pi, 72, endpoint=False); b = np.linspace(0, 2 * np.pi, 25); rr, tt = .0165, .0140; G = np.stack([-.0225 + tt * np.repeat(np.cos(b)[:, None], 72, 1), (.0455 + rr * np.sin(b)[:, None]) * np.cos(a)[None] * 1.06, (.0455 + rr * np.sin(b)[:, None]) * np.sin(a)[None] * .96], 2); R = np.stack([np.repeat(b[:, None] / 7, 72, 1), np.repeat(a[None] / (2 * np.pi) - .5, 25, 0), 0 * G[..., 0]], 2); return G, R
def place_cup(G, s): return world((G @ LEAN.T + C).reshape(-1, 3) * (s, 1, 1)).reshape(G.shape)
def outfit(D, piece, flat, decimated, copy):
    P, _ = resample(ARC, 97); N = frame_of(P); g, r = band(P, N, .0150, .0042, 12, .5, .8); loft(piece, 'band', world(g), 'leather', r, 'head', True, 4, rows=5, cols=2, cage=.003)
    Q = P[24:73] - N[24:73] * .0105; half = .0165 * np.clip(np.sin(np.linspace(.12, np.pi - .12, 49)) * 2.4, 0, 1) ** .5; g, r = band(Q, N[24:73], half, .0085 * np.clip(np.sin(np.linspace(.12, np.pi - .12, 49)) * 2.4, .2, 1), 14, .7, .9); loft(piece, 'pad', world(g), 'trim', r, 'head', True, 4, rows=5, cols=2, cage=.004)
    for s, k in ((1, 'l'), (-1, 'r')):
        for name, fn, slot, i, c in (('cup_', lambda: shell(s), 'leather', 6, 3), ('cushion_', cushion, 'trim', 4, 3)):
            G_, R_ = fn(); G_ = place_cup(G_, s); H, HR = cut_open(G_, R_, (0, 1, 0)); f = grid_faces(*H.shape[:2]); mid = G_.mean((0, 1)); a, b = G_[10, 1] - G_[10, 0], G_[11, 0] - G_[10, 0]; axis = G_[10].mean(0); flip = np.dot(np.cross(a, b), G_[10, 0] - axis) < 0
            if name == 'cushion_': core = G_[:-1].mean(0)[0]; flip = np.dot(np.cross(a, b), G_[10, 0] - core) < 0
            j = np.unique(np.r_[np.arange(0, len(G_), i), len(G_) - 1]); lo = G_[j][:, ::c]; lf = grid_faces(len(j), lo.shape[1], True); f, lf = (f[:, ::-1], lf[:, ::-1]) if flip else (f, lf); e = piece(name + k, (H.reshape(-1, 3), f), 0, SLOT[slot], rest=HR.reshape(-1, 3), bone='head', low=(lo.reshape(-1, 3), lf), k=5 if name == 'cup_' else 4, sub=1); e['cage'] = .003
        a = np.linspace(0, 2 * np.pi, 33)[:-1]; ring = np.array([np.stack([np.full(32, x), r_ * np.cos(a) * 1.06, r_ * np.sin(a) * .96], 1) for x, r_ in ((.0232, .0438), (.0262, .0452), (.0262, .0482), (.0236, .0496))]); ring = place_cup(ring, s); f = grid_faces(4, 32, True); n = np.cross(ring[1, 1] - ring[1, 0], ring[2, 0] - ring[1, 0]); f = f if n[0] * s > 0 else f[:, ::-1]; flat('ring_' + k, ring.reshape(-1, 3), f, SLOT['button'], one('head', 128))
    def yoke(p): q = mirror(p); return np.minimum(box(q, (.2735, .2880, -.012), (.0032, .0400, .0085), .0025, euler(rz=2)), np.minimum(tube(q, [(.2740, .2680, -.012), (.2760, .2560, .022), (.2745, .2280, .0530), (.2700, .2060, .0545)], [.0036] * 4, 18), tube(q, [(.2740, .2680, -.012), (.2760, .2560, -.046), (.2745, .2280, -.0770), (.2700, .2060, -.0785)], [.0036] * 4, 18)))
    lumps(flat, 'yokes', yoke, (-.29, .19, -.09), (.29, .34, .07), .0014, 700, 'metal', decimated, 'head', world)
def paint(S):
    from paint import line, edge, stitch
    m, (u, t, s) = S.at('pad'); S.raise_(m, .0016 * (np.abs(np.sin(t * np.pi / .0220)) ** .5 - .6) - .0004 * stitch(np.abs(u) - .0125, t)); m, (u, t, s) = S.at('band'); S.raise_(m, -.0007 * line(np.abs(u) - .0118, .0008) * (s > 0)); S.M[..., 0][m] = edge(.0009 - np.abs(np.abs(u) - .0118), .0003) * (s > 0) * .0
    m, (r, a, x) = S.at('cup*'); S.raise_(m, -.0012 * line(x - .0030, .0009) * (r > .06) - .0009 * line(r - .0330, .0008) * (x > .02) - .0006 * line(r - .0190, .0007) * (x > .02) + .0003 * np.sin(r * 2 * np.pi / .0016) * (x > .02) * (r < .0320) * (r > .0200)); m, (b, a, _) = S.at('cushion*'); S.raise_(m, .0007 * np.sin(a * 2 * np.pi * 26 + 2 * np.sin(b * 9)) * np.exp(-((b * 7 - np.pi / 2) / .5) ** 2))
