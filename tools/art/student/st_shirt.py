# Garments of the everyday uniform before the simulation: shirt (tucked in) and trousers.
from st_parts import *

def sleeve(p, s, r0, r1, r2, end=.93, wide=1.):
    """Sleeve from the shoulder to `end` of the forearm: radii at shoulder, elbow, wrist."""
    k = 'r' if s < 0 else 'l'; S, E, W = J['arm_' + k], J['fore_' + k], J['hand_' + k]
    a = capsule(p, S - armdir(s) * .012, E, r0, r1); b = capsule(p, E, E + (W - E) * end, r1, r2)
    return smin(a, b, .02)

SHIRT = [(.735, .111, .087, -.003, 2.3), (.772, .111, .087, .000, 2.3), (.792, .1135, .0895, .001, 2.3), (.822, .131, .103, .005, 2.3), (.860, .137, .107, .007, 2.25), (.920, .142, .108, .009, 2.25), (.985, .150, .103, .005, 2.3),
         (1.030, .150, .088, -.003, 2.3), (1.068, .116, .070, -.010, 2.1), (1.098, .074, .060, -.011, 2.0), (1.125, .056, .055, -.010, 2.0), (1.160, .053, .053, -.006, 2.0)]
def shirt(p):
    d = stack(p, SHIRT, .0)
    for s in (-1, 1):
        k = 'r' if s < 0 else 'l'
        d = smin(d, capsule(p, (s * .036, 1.086, -.013), J['arm_' + k] + np.array([-s * .014, .001, -.002]), .042, .0490), .050)
        d = smin(d, sleeve(p, s, .0520, .0505, .0345), .040)
    return d

HEM = .055
def trousers(p, ease=.0, hem=HEM, knee=.061):
    waist = stack(p, [(.585, .030, .030, -.004, 2.0), (.620, .070, .058, -.005, 2.0), (.665, .108, .083, -.007, 2.15), (.705, .119, .096, -.009, 2.25), (.745, .119, .097, -.005, 2.3), (.790, .114, .089, .000, 2.25), (.86, .113, .088, .001, 2.25)], .0)
    d = None
    for s in (-1, 1):
        k = 'r' if s < 0 else 'l'; H, K, A = J['thigh_' + k], J['calf_' + k], J['foot_' + k]
        q = (p[0], p[1], p[2])
        t = capsule(q, H + np.array([s * .001, .02, -.003]), K, .076 + ease, knee + ease); c = capsule(q, K, A + (A - K) * .12, knee + ease, hem + ease)
        l = smin(t, c, .02); d = l if d is None else np.minimum(d, l)
    # The crotch: legs melt into the seat only above it
    w = step(.54, .65, p[1]) * F(.07) + F(.002)
    return smin(d, waist, w)

def along(v, s, frac):
    """Signed distance past a plane across the forearm at `frac` of its length."""
    k = 'r' if s < 0 else 'l'; E, W = J['fore_' + k], J['hand_' + k]; d = (W - E) / np.linalg.norm(W - E)
    return (v - (E + (W - E) * frac)) @ d
def neckline(v, a, front, back, grow=0., z0=-.010):
    """Inside the round neck opening: an oval seen from above, half as wide as `a`."""
    d = v[:, 2] - z0; return ((v[:, 0] / (a + grow)) ** 2 + (d / (np.where(d > 0, front, back) + grow)) ** 2 < 1) & (v[:, 1] > 1.03)
NECK = (.064, .058, .060)
def keep_shirt(v):
    ok = ((v[:, 1] > .768) | (np.abs(v[:, 0]) > .165)) & ~neckline(v, *NECK)
    for s in (-1, 1): ok &= ~((v[:, 0] * s > .15) & (along(v, s, .93) > 0))
    return ok
def keep_trousers(v): return (v[:, 1] < .7905) & (v[:, 1] > .030)
GARMENTS = dict(shirt=(shirt, (-.42, .60, -.16), (.42, 1.18, .16), keep_shirt), trousers=(trousers, (-.24, -.02, -.16), (.24, .84, .16), keep_trousers))


# ---- simulation set-up
BEND = dict(bend=((.020, .55), (.042, .20)), reach=(.075,))
def rise(a, b, v): return np.clip((v - a) / (b - a), 0, 1)
UNDER = dict(trousers=lambda p: np.minimum(footwear(p), p[1]))
def sim(name, v):
    """Pinned vertices, looseness at the link midpoints, solver options."""
    x, y, z = v.T
    if name == 'trousers':
        pin = y > .770
        def loose(m):
            g = np.zeros_like(m); w = rise(.770, .64, m[:, 1]); knee = np.exp(-((m[:, 1] - .34) / .07) ** 2); ank = rise(.20, .09, m[:, 1])
            g[:, 0] = g[:, 2] = .006 + .026 * rise(.66, .50, m[:, 1]); g[:, 1] = .010 * w + .035 * knee + .115 * ank
            return g
        return pin, loose, dict(**BEND)
    if name == 'shirt':
        wrist = np.zeros(len(v), bool)
        for s in (-1, 1): wrist |= (x * s > .15) & (along(v, s, .93) > -.028)
        pin = (y < .789) & (np.abs(x) < .165) | neckline(v, *NECK, .013) | wrist
        def loose(m):
            g = np.zeros_like(m); a = np.abs(m[:, 0]) > .165
            belly = rise(.95, .82, m[:, 1]) ; free = rise(1.09, 1.0, m[:, 1])
            g[:, 0] = g[:, 2] = .022 * free; g[:, 1] = .012 * free + .075 * belly
            g[a] = (.03, .070, .05)
            return g
        return pin, loose, dict(**BEND)

# ---- finished outfit
SLOT = dict(top=0, bottom=1, trim=2, leather=3, metal=4, canvas=5, rubber=6, lace=7, button=8, badge=9, tie=10, inner=11)
def one(bone, n):
    from skinw import B, BONES
    W = np.zeros((n, len(BONES))); W[:, B[bone]] = 1; return W
def shoes_pieces(piece, flat, decimated, copy, res=.0014):
    """The right shoe is baked, the left one repeats it."""
    put = lambda v, s: np.asarray(v, float) @ euler(rz=s * LEG).T + J['foot_' + ('r' if s < 0 else 'l')]
    for name, fn, tris, slot, den, cage in (('upper', lambda q: np.minimum(upper(q), tongue(q)), 440, 'canvas', 1.1, .008), ('sole', sole, 200, 'rubber', .85, .006)):
        v, q = Field(fn, (-.07, -.07, -.10), (.07, .09, .16), res).mesh(); v = np.asarray(v, float)
        lv, lq = Field(upper_low if name == 'upper' else sole_plain, (-.07, -.07, -.10), (.07, .09, .16), .0024).mesh(); lv = np.asarray(lv, float); y = lv[lq].mean(1)[:, 1]
        lv, lq = decimated(lv, lq[y > -FOOTH + .0145 * K] if name == 'upper' else lq, tris)
        g = piece(name, (put(v, -1), q), 0, SLOT[slot], rest=v, bone='foot_r', density=den, k=3 if name == 'upper' else 6, low=(put(lv, -1), lq)); g['cage'] = cage
    copy(('upper', 'sole'), euler(rz=LEG) @ euler(rz=-LEG).T, J['foot_r'], J['foot_l'], 'foot_l')
    v, q = Field(laces, (-.07, -.0, -.05), (.07, .09, .12), .0012).mesh(); v, t = decimated(np.asarray(v, float), q, 260)
    for s, k in ((-1, 'r'), (1, 'l')): flat('laces_' + k, put(v, s), t, SLOT['lace'], one('foot_' + k, len(v)))
def waist_rows():
    return [(.585, .030, .030, -.004, 2.0), (.620, .070, .058, -.005, 2.0), (.665, .108, .083, -.007, 2.15), (.705, .119, .096, -.009, 2.25), (.745, .119, .097, -.005, 2.3), (.790, .114, .089, .000, 2.25), (.86, .113, .088, .001, 2.25)]
def buckle(p):
    d = box(p, (0, .772, .1015), (.0175, .0150, .0030), .0025, euler(rx=-8)); d = cut(d, box(p, (0, .772, .104), (.0120, .0095, .0100), .002, euler(rx=-8)), .001)
    return np.minimum(d, box(p, (.004, .772, .1040), (.0110, .0018, .0016), .0012, euler(rx=-8)))
def trousers_piece(D, piece, tris=1500, k=7, top=None):
    from skinw import diffuse, label_legs
    v, q, r = D['trousers_v'].astype(float), D['trousers_q'], D['trousers_r'].astype(float)
    if top is not None:                                    # nothing under a long top
        f = q[(r[:, 1] < top)[q].all(1)]; u = np.unique(f); re = np.full(len(v), -1); re[u] = np.arange(len(u)); v, r, q = v[u], r[u], re[f]
    piece('trousers', (v, q), tris, SLOT['bottom'], rest=r, weigh=lambda p: diffuse(p, q, label_legs(p), .026), sub=1, k=k, lip=lambda p: p[:, 1] < .16,
          protect=lambda p: np.clip((.115 - r[:, 1]) / .05, 0, 1) * .8 + np.exp(-((r[:, 1] - .345) / .05) ** 2) * .5)
def belt_on(D, cols=72, y0=.7565, y1=.7875, thick=.0045):
    """The strap follows the waistband of the draped trousers."""
    v, q = belt(waist_rows(), y0, y1, thick=0., cols=cols); T = D['trousers_v'].astype(float); T = T[np.abs(T[:, 1] - (y0 + y1) / 2) < .03]; ang = np.arctan2(T[:, 0], T[:, 2]); rad_ = np.hypot(T[:, 0], T[:, 2]); a = np.arctan2(v[:, 0], v[:, 2]); r = np.zeros(len(v))
    for i in range(cols): r[i::cols] = rad_[np.abs((ang - a[i] + np.pi) % (2 * np.pi) - np.pi) < .09].max()
    k = np.arange(cols); m = r[:cols]; m = (m + np.roll(m, 1) + np.roll(m, -1)) / 3; n = len(v) // cols; off = [-.003, thick * .7, thick, thick, thick * .7, -.003]
    for j in range(n): s_ = slice(j * cols, (j + 1) * cols); R = m + .0012 + off[j]; v[s_, 0] = np.sin(a[s_]) * R; v[s_, 2] = np.cos(a[s_]) * R
    return v, q
def belt_pieces(D, piece, flat, decimated):
    v, q = belt_on(D); piece('belt', (v, q), 0, SLOT['leather'], bone='pelvis', low=belt_on(D, 36), k=2, density=.6); z = v[:, 2].max() - .1015
    v, q = Field(buckle, (-.03, .74, .08), (.03, .80, .12), .0009).mesh(); v, t = decimated(np.asarray(v, float) + (0, 0, z + .0025), q, 180); flat('buckle', v, t, SLOT['metal'], one('pelvis', len(v)))
def shirt_piece(D, piece, tris=2300, waist=(.795, .905), k=10, end=.93, flaps=None, lip=None, slot='top', weights=None):
    from skinw import diffuse, label_top, add_flaps
    v, q, r = D['shirt_v'].astype(float), D['shirt_q'], D['shirt_r'].astype(float)
    cuff = np.maximum(along(r, 1, end) * (r[:, 0] > .15), along(r, -1, end) * (r[:, 0] < -.15)) + (np.abs(r[:, 0]) < .15) * -1.
    elbow = np.exp(-(np.minimum(np.linalg.norm(r - J['fore_r'], axis=1), np.linalg.norm(r - J['fore_l'], axis=1)) / .055) ** 2)
    if weights:                                            # a part of a whole shirt keeps the weights of the whole
        W = diffuse(weights['v'].astype(float), weights['q'], label_top(weights['r'].astype(float), waist=waist), .022)[weights['part']]
    else: W = diffuse(v, q, label_top(r, waist=waist), .022)
    if flaps: W = diffuse(v, q, add_flaps(r, W, **flaps), .008)
    piece('shirt', (v, q), tris, SLOT[slot], rest=r, weigh=lambda p: W, sub=1, k=k,
          lip=lip or (lambda p: (np.abs(p[:, 0]) > .20) | (bool(flaps) & (p[:, 1] < .70))), protect=lambda p: np.clip(1 + cuff / .03, 0, 1) * .8 + elbow * .5)
    return Cloth_(v, q, r, W)

class Cloth_:
    """Finds places on a draped garment by where they were before it was draped."""
    def __init__(self, v, q, r, W):
        self.v, self.r, self.W = v, r, W; n = np.zeros_like(v); f = np.cross(v[q[:, 2]] - v[q[:, 0]], v[q[:, 3]] - v[q[:, 1]])
        for i in range(4): np.add.at(n, q[:, i], f)
        self.n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    def at(self, P, k=6):
        P = np.atleast_2d(P); out = []
        for p in P:
            d = np.linalg.norm(self.r - p, axis=1); i = np.argpartition(d, k)[:k]; w = np.exp(-(d[i] / .006) ** 2) + 1e-6; w /= w.sum()
            out.append(np.concatenate([(self.v[i] * w[:, None]).sum(0) , (self.n[i] * w[:, None]).sum(0), (self.W[i] * w[:, None]).sum(0)]))
        o = np.array(out); return o[:, :3], o[:, 3:6] / np.linalg.norm(o[:, 3:6], axis=1, keepdims=True), o[:, 6:]
def front(fn, x, y, back=False):
    """Points on the front (or back) of a field at given x, y."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); s = -1. if back else 1.; lo, hi = np.zeros(x.size), np.full(x.size, .20)
    for _ in range(26):
        m = (lo + hi) / 2; d = attr(fn, np.stack([x.ravel(), y.ravel(), m * s], 1)); lo, hi = np.where(d < 0, m, lo), np.where(d < 0, hi, m)
    return np.stack([x.ravel(), y.ravel(), lo * s], 1)
def patch_piece(piece, cloth, fn, name, x0, x1, y0, y1, nx=9, ny=9, back=False, density=3., slot='badge', off=.0016, warp=None, stiff=5):
    """A thin label lying on the draped cloth; its rest frame is (u, v, 0) in 0..1."""
    X, Y = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
    if warp: X, Y = warp((X - x0) / (x1 - x0), (Y - y0) / (y1 - y0))
    P, N, W = cloth.at(front(fn, X, Y, back)); G = P + N * off
    for _ in range(stiff):
        g = G.reshape(ny, nx, 3).copy(); g[1:-1, 1:-1] = (g[1:-1, 1:-1] * 2 + g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:]) / 6; G = g.reshape(-1, 3)
    G = G + N * .0005; q = grid_faces(ny, nx); q = q[:, ::-1] if back else q; U = np.stack([(X.ravel() - x0) / (x1 - x0), (Y.ravel() - y0) / (y1 - y0), np.zeros(X.size)], 1)
    g = piece(name, (G, q), 0, SLOT[slot], rest=U, weigh=lambda p: W, low=(G, q), k=1, density=density); g['cage'] = .004
def buttons(flat, cloth, fn, ys, x=0., r=.0052, slot='button'):
    P, N, W = cloth.at(front(fn, np.full(len(ys), x), np.array(ys))); V, T, NN, WW = [], [], [], []
    for p, n, w in zip(P, N, W):
        a = np.linspace(0, 2 * np.pi, 10, endpoint=False); u = np.cross((0, 1, 0), n); u /= np.linalg.norm(u); t = np.cross(n, u); k = sum(map(len, V))
        ring = lambda R, h: p + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * t) * R + n * h
        V.append(np.concatenate([ring(r, .0008), ring(r * .92, .0032), [p + n * .0026]])); j = np.arange(10); j1 = (j + 1) % 10
        T.append(k + np.concatenate([np.stack([j, j1, j1 + 10], 1), np.stack([j, j1 + 10, j + 10], 1), np.stack([j + 10, j1 + 10, np.full(10, 20)], 1)])); WW.append(np.tile(w, (21, 1)))
    flat('buttons', np.concatenate(V), np.concatenate(T), SLOT[slot], np.concatenate(WW))
def collar_piece(piece, slot='top', **kw):
    v, q = collar(shirt, **kw); lo = collar(shirt, cols=25, **kw); piece('collar', (v, q), 0, SLOT[slot], bone='torso', low=lo, sub=1, k=4, density=1.)
def outfit(D, piece, flat, decimated, copy):
    c = shirt_piece(D, piece); collar_piece(piece); trousers_piece(D, piece); belt_pieces(D, piece, flat, decimated); shoes_pieces(piece, flat, decimated, copy)
    buttons(flat, c, shirt, (1.066, 1.012, .958, .904, .850)); patch_piece(piece, c, shirt, 'badge', .040, .092, .985, 1.023)

# ---- painted details (system Python): heights in metres on the undraped garment
def paint_shirt(S, name='shirt', placket=True, pocket=True):
    from paint import line, edge, stitch
    m, (x, y, z) = S.at(name); h = np.zeros(m.sum()); f = z > 0; torso_ = np.abs(x) < .150
    a = np.maximum(along(np.stack([x, y, z], 1), 1, .93) * (x > .15) - 9 * (x <= .15), along(np.stack([x, y, z], 1), -1, .93) * (x < -.15) - 9 * (x >= -.15))
    if placket:
        d = .0128 - np.abs(x); on = f & torso_; h[on] += (.0011 * edge(d, .0008) - .0004 * stitch(np.abs(np.abs(x) - .0103), y))[on]
    if pocket:
        u, v = x - .066, y - .930; d = np.minimum(np.minimum(.030 - np.abs(u), .040 - v), v + .038 - np.maximum(0, np.abs(u) * .33)); on = f & torso_
        h[on] += (.0010 * edge(d, .0008) - .0004 * stitch(d - .0024, u + v) - .0004 * line(v - .026, .0007) * (d > 0))[on]
    b = ~f & torso_; h[b] -= (.0009 * line(y - 1.036, .0011) + .0007 * line(np.abs(x) - .013, .0011) * np.clip((y - .80) / .20, 0, 1) * (y < 1.036))[b]; h[b] += (.0008 * edge(y - 1.036, .0012))[b]
    h -= .0010 * line(np.abs(x) - .147, .0012) * (y > .93); h += .0006 * edge(.147 - np.abs(x), .0014) * (y > .93)
    h -= .0007 * line(z + .004, .0010) * (np.abs(x) > .118) * torso_
    c = a > -.030; h += .0011 * edge(a + .0275, .0007) - .0004 * (stitch(a + .0250, z, .0007) + stitch(a + .0030, z, .0007)) * c
    S.raise_(m, h)
def paint_trousers(S, crease=True, stripe=None):
    from paint import line, edge, stitch, ink
    m, (x, y, z) = S.at('trousers'); h = np.zeros(m.sum()); f = z > 0; ax = np.abs(x); leg = .0665 + (.69935 - y) * math.tan(rad(LEG)); low = y < .62
    if crease: h += .0016 * line(ax - leg, .0038) * np.clip((.66 - y) / .10, 0, 1) * (np.abs(z) > .02)
    h -= .0009 * line(z + .003, .0011) * (ax > leg)                                        # side seam
    j = f & (y > .655) & (y < .752); h[j] -= (.0008 * stitch(np.hypot(np.maximum(0, (.690 - y)) * .9, x - .0) - .0225, y, .0009))[j] * (x[j] > -.002); h[j] -= (.0009 * line(x, .0010))[j]
    t = (.747 - y) / .075; px = .112 - .024 * np.clip(t, 0, 1); k = f & (t > 0) & (t < 1); h[k] -= (.0013 * line(ax - px, .0011) + .0004 * stitch(ax - px + .0035, y))[k]; h[k] += (.0009 * edge(px - ax, .0012))[k]
    k = ~f & (np.abs(ax - .062) < .030); h[k] -= (.0013 * line(y - .712, .0011) + .0009 * line(y - .7035, .0009))[k]
    h += .0007 * edge(.0415 - y, .0010) - .0004 * stitch(y - .0440, x + z)
    if stripe:
        for d0, w in stripe: S.M[..., 0][m] = np.maximum(S.M[..., 0][m], ink(S, m, w - np.abs(z + .003 - d0)) * (ax > leg * .9))
    S.raise_(m, h)
def paint_shoes(S, band=True):
    from paint import line, edge, stitch, ink
    m, (x, y, z) = S.at('upper*'); G = (y + FOOTH) / K; h = np.zeros(m.sum()); Z = z / K; X = x / K
    h -= .0006 * stitch(length(X * .9, Z - .052) - .0395, X * 1.5, .0007, .0045) * (G > .012) * (Z > .05); h -= .0005 * stitch(G - (.0775 - .55 * np.clip(Z + .030, 0, .03)), Z, .0007, .0045) * (Z < .0)
    for i in range(5):
        t = i / 4; d = np.sqrt((np.abs(X) - .0158 - t * .0018) ** 2 + (Z - .012 - t * .042) ** 2); on = G > .045; S.M[..., 2][m] = np.maximum(S.M[..., 2][m], ink(S, m, (.0021 - d) * K) * on); h += .0008 * line(d - .0024, .0008) * on
    S.raise_(m, h); m, (x, y, z) = S.at('sole*'); G = (y + FOOTH) / K
    if band: S.M[..., 2][m] = ink(S, m, (.0017 - np.abs(G - .0066)) * K)
    S.shade[m] *= 1 - .45 * edge(.0012 - G, .0004)
def paint_badge(S):
    from paint import logo, print_, ink, edge
    m, (u, v, _) = S.at('badge'); L = logo(); W = print_(S, m, L, u * .052, v * .038, .026, .019, .0468); S.M[..., 1][m] = W[:, 0]; S.M[..., 2][m] = W[:, 1]
    d = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v) * .73) * .052; S.M[..., 2][m] = np.maximum(S.M[..., 2][m], ink(S, m, .0016 - d)); S.raise_(m, .0006 * edge(d - .0006, .0004))
def paint(S):
    paint_shirt(S); paint_trousers(S); paint_shoes(S); paint_badge(S)
    m, (x, y, z) = S.at('belt'); from paint import stitch; S.raise_(m, -.0004 * (stitch(y - .7600, np.arctan2(x, z) * .12, .0006) + stitch(y - .7840, np.arctan2(x, z) * .12, .0006)))
