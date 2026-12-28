# Accessories: shared helpers. Head things are modelled in the frame of the head joint, the rest in world bind space.
from st_more import *
from st_head import HS, EYE, headears
HEAD = J['head']
def to_head(p): return tuple(c / F(HS) for c in loc(p, HEAD))
def world(P): return np.asarray(P, float) * HS + HEAD
def head_occ(p): return headears(to_head(p)) * F(HS)
HEADBOX = (head_occ, (-.24, 1.12, -.24), (.24, 1.66, .24))
def meshed(fn, lo, hi, vox): v, q = Field(fn, lo, hi, vox).mesh(); return np.asarray(v, float), q
def settled(fn, P, gap, n=8):
    """Points moved along the field until they are exactly `gap` outside of it; also the normals there."""
    P = np.array(P, float)
    for _ in range(n): P = P - gradient(fn, P) * np.clip(attr(fn, P) - gap, -.02, .02)[:, None]
    return P, gradient(fn, P)
def resample(P, n):
    P = spline(np.asarray(P, float), 600); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, :3], axis=0), axis=1))]; t = np.linspace(0, L[-1], n); return np.stack([np.interp(t, L, P[:, c]) for c in range(P.shape[1])], 1), t
def smooth_rows(P, n=2):
    P = P.copy()
    for _ in range(n): P[1:-1] = (P[:-2] + P[1:-1] * 2 + P[2:]) / 4
    return P
def band(P, N, half, thick, m=12, ex=.45, ez=.7, cap=True):
    """Closed strap along points P facing N: rows x m x 3 and its rest coordinates (across, along, side)."""
    half = np.broadcast_to(half, len(P)); thick = np.broadcast_to(thick, len(P)); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); N = N - T * (N * T).sum(1, keepdims=True); N = N / np.linalg.norm(N, axis=1, keepdims=True); W = np.cross(T, N)
    a = np.linspace(0, 2 * np.pi, m, endpoint=False) + np.pi / m; c, s = np.cos(a), np.sin(a); u, w = np.sign(c) * np.abs(c) ** ex, np.sign(s) * np.abs(s) ** ez
    G = P[:, None] + W[:, None] * (u[None] * half[:, None])[..., None] + N[:, None] * (w[None] * thick[:, None])[..., None]; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    R = np.stack([u[None] * half[:, None], np.repeat(L[:, None], m, 1), np.repeat(w[None], len(P), 0) * .1], 2)
    if cap:                                                # rounded ends
        G = np.concatenate([G[:1] * .15 + P[0] * .85, G[:1] * .85 + P[0] * .15 , G, G[-1:] * .85 + P[-1] * .15, G[-1:] * .15 + P[-1] * .85]); R = np.concatenate([R[:1]] * 2 + [R] + [R[-1:]] * 2)
    return G, R
def cut_open(G, R, step, axis=1):
    """Repeat the first column (or row) at the end with its rest coordinate one turn further, so the bake has no smear there."""
    take = (slice(None), slice(0, 1)) if axis == 1 else (slice(0, 1), slice(None)); return np.concatenate([G, G[take]], axis), np.concatenate([R, R[take] + np.asarray(step, float)], axis)
def loft(piece, name, G, slot, R=None, bone='torso', wrap=True, k=3, density=1., rows=2, cols=1, sub=1, weigh=None, cage=None):
    """Piece from a grid; the game mesh keeps every `rows`-th row and `cols`-th column."""
    n, m = G.shape[:2]; f = grid_faces(n, m, wrap); c = G.mean((0, 1)) if not wrap else G.mean(1)[:, None]
    a, b = G[:-1, 1:] - G[:-1, :-1], G[1:, :-1] - G[:-1, :-1]; out = (G - c)[:-1, :-1]
    flip = (np.cross(a, b) * out).sum() < 0; f = f[:, ::-1] if flip else f
    i = np.unique(np.r_[np.arange(0, n, rows), 1 if n > 4 else 0, n - 2, n - 1]); lo = G[i][:, ::cols]; lf = grid_faces(len(i), lo.shape[1], wrap); lf = lf[:, ::-1] if flip else lf
    g = piece(name, (G.reshape(-1, 3), f), 0, SLOT[slot], rest=None if R is None else R.reshape(-1, 3), bone=bone, low=(lo.reshape(-1, 3), lf), sub=sub, k=k, density=density, weigh=weigh)
    if cage: g['cage'] = cage
    return g
def lumps(flat, name, fn, lo, hi, vox, tris, slot, decimated, bone='torso', to=None):
    """Small plain solid: colour only."""
    v, q = meshed(fn, lo, hi, vox); v, t = decimated(v, q, tris); v = to(v) if to else v; flat(name, v, t, SLOT[slot], one(bone, len(v)))
