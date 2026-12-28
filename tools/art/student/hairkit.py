# Hair made of overlapping locks: every lock is a closed tapered strip with its own strand direction. Head frame (before the .94 scale).
from st_skin import *
from numba import njit, prange
C0 = np.array([0, .215, .004])
def attr(fn, P):
    """Few points: straight call, no thread pool."""
    P = np.asarray(P, F); return np.asarray(fn((P[:, 0], P[:, 1], P[:, 2])))
def gradient(fn, P, h=.002):
    P = np.asarray(P, F); n = len(P); Q = np.repeat(P[None], 6, 0)
    for i in range(3): Q[2 * i, :, i] += h; Q[2 * i + 1, :, i] -= h
    d = attr(fn, Q.reshape(-1, 3)).reshape(6, n); g = np.stack([d[0] - d[1], d[2] - d[3], d[4] - d[5]], 1); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
def dirs(phi, el):
    p, e = np.radians(phi), np.radians(el); return np.stack([np.cos(e) * np.sin(p), np.sin(e), np.cos(e) * np.cos(p)], -1)

@njit(parallel=True, fastmath=True, cache=True)
def occlusion(P, N, V, T, D, far):
    out = np.zeros(len(P)); lo = np.empty((len(T), 3)); hi = np.empty((len(T), 3))
    for k in range(len(T)):
        for a in range(3): lo[k, a] = min(V[T[k, 0], a], V[T[k, 1], a], V[T[k, 2], a]); hi[k, a] = max(V[T[k, 0], a], V[T[k, 1], a], V[T[k, 2], a])
    for i in prange(len(P)):
        near = np.empty(len(T), np.int64); m = 0
        for k in range(len(T)):
            q = 0.
            for a in range(3): e = max(lo[k, a] - P[i, a], P[i, a] - hi[k, a], 0.); q += e * e
            if q < far * far: near[m] = k; m += 1
        s = 0.; wsum = 0.
        for r in range(len(D)):
            c = D[r, 0] * N[i, 0] + D[r, 1] * N[i, 1] + D[r, 2] * N[i, 2]
            if c <= .05: continue
            wsum += c; best = far
            for j in range(m):
                k = near[j]; a, b, d = T[k]
                e1x = V[b, 0] - V[a, 0]; e1y = V[b, 1] - V[a, 1]; e1z = V[b, 2] - V[a, 2]; e2x = V[d, 0] - V[a, 0]; e2y = V[d, 1] - V[a, 1]; e2z = V[d, 2] - V[a, 2]
                px = D[r, 1] * e2z - D[r, 2] * e2y; py = D[r, 2] * e2x - D[r, 0] * e2z; pz = D[r, 0] * e2y - D[r, 1] * e2x; det = e1x * px + e1y * py + e1z * pz
                if abs(det) < 1e-14: continue
                inv = 1 / det; tx = P[i, 0] - V[a, 0]; ty = P[i, 1] - V[a, 1]; tz = P[i, 2] - V[a, 2]; u = (tx * px + ty * py + tz * pz) * inv
                if u < 0 or u > 1: continue
                qx = ty * e1z - tz * e1y; qy = tz * e1x - tx * e1z; qz = tx * e1y - ty * e1x; v = (D[r, 0] * qx + D[r, 1] * qy + D[r, 2] * qz) * inv
                if v < 0 or u + v > 1: continue
                h = (e2x * qx + e2y * qy + e2z * qz) * inv
                if h > 1e-4 and h < best: best = h
            s += c * (1 - (best / far) ** .7)
        out[i] = 1 - s / max(wsum, 1e-9)
    return out
_g = np.random.default_rng(5).normal(size=(160, 3)); RAYS = _g / np.linalg.norm(_g, axis=1, keepdims=True)

class Hair:
    def __init__(self, female, seed=1):
        self.fn = lambda p: skull(p, female); self.locks = []; self.rng = np.random.default_rng(seed); self.female = female
    def on(self, phi, el, lift):
        """Points `lift` above the skull in the given directions (degrees)."""
        d = np.atleast_2d(dirs(np.asarray(phi, float), np.asarray(el, float))); lo, hi = np.zeros(len(d)), np.full(len(d), .45)
        for _ in range(26): m = (lo + hi) / 2; s = attr(self.fn, C0 + d * m[:, None]); lo, hi = np.where(s < 0, m, lo), np.where(s < 0, hi, m)
        p = C0 + d * lo[:, None]; return p + gradient(self.fn, p, .004) * np.asarray(lift, float).reshape(-1, 1)
    def arc(self, a, b, lifts, bend=0., n=6):
        """Great-circle path between two directions (phi, elevation); bend pushes the middle sideways, degrees."""
        d0, d1 = dirs(*a), dirs(*b); w = math.acos(float(np.clip(d0 @ d1, -1, 1))); t = np.linspace(0, 1, n)[:, None]; d = (np.sin((1 - t) * w) * d0 + np.sin(t * w) * d1) / max(math.sin(w), 1e-6); side = np.cross(d0, d1); side /= max(np.linalg.norm(side), 1e-9)
        d = d + side * math.tan(rad(bend)) * np.sin(np.pi * t); d /= np.linalg.norm(d, axis=1, keepdims=True); lo, hi = np.zeros(n), np.full(n, .45)
        for _ in range(26): m = (lo + hi) / 2; s = attr(self.fn, C0 + d * m[:, None]); lo, hi = np.where(s < 0, m, lo), np.where(s < 0, hi, m)
        p = C0 + d * lo[:, None]; return p + gradient(self.fn, p, .004) * np.interp(t[:, 0], np.linspace(0, 1, len(lifts)), lifts)[:, None]
    def curve(self, pts, n):
        P = spline(np.asarray(pts, float), 160); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; return np.stack([np.interp(np.linspace(0, L[-1], n), L, P[:, c]) for c in range(3)], 1), L[-1]
    def lock(self, pts, width, thick=.012, n=9, root=.55, tip=.02, peak=.38, clear=.004, sway=(0., 0.), up=None, twist=0., flat=.35, out=None, power=1.35, id=None, layer=0):
        """pts: centre line in the head frame. width, thick: half width and height at the widest place."""
        P, L = self.curve(pts, n); s = np.linspace(0, 1, n)
        if clear is not None:                               # never inside the skull
            for _ in range(4): d = attr(self.fn, P); g = gradient(self.fn, P, .004); P = P + g * np.maximum(clear - d, 0)[:, None]
        t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); g = gradient(self.fn, P, .006) if out is None else np.broadcast_to(np.asarray(out, float), P.shape).copy()
        if up is not None: g = g * (1 - np.asarray(up[1])) + np.asarray(up[0], float) * up[1]
        g -= t * (g * t).sum(1, keepdims=True); g /= np.linalg.norm(g, axis=1, keepdims=True); b = np.cross(t, g)
        if twist: a = np.radians(twist) * s; g, b = g * np.cos(a)[:, None] + b * np.sin(a)[:, None], b * np.cos(a)[:, None] - g * np.sin(a)[:, None]
        w = np.where(s < peak, root + (1 - root) * np.sin(s / peak * np.pi / 2), tip + (1 - tip) * np.clip(1 - (np.clip(s - peak, 0, 1) / (1 - peak)) ** power, 0, 1) ** .85) * width; h = np.where(s < .2, .55 + .45 * s / .2, 1) * thick * np.clip((1 - s) / .5, .10, 1) ** .55
        U = np.array([-1, -.42, .42, 1.]); H = np.array([0, .90, .90, 0]); ring = [P + b * (w * u)[:, None] + g * (h * k)[:, None] for u, k in zip(U, H)] + [P - g * (h * flat)[:, None]]
        V = np.stack(ring, 1); m = V.shape[1]; nr = [g * k + b * u for u, k in ((-1., .30), (-.46, .89), (.46, .89), (1., .30))] + [-g]; N = np.stack(nr, 1); N /= np.linalg.norm(N, axis=2, keepdims=True)
        q = grid_faces(n, m, True); T = np.concatenate([q[:, [0, 2, 1]], q[:, [0, 3, 2]]]); uu = np.array([0, .29, .71, 1., .5]); idd = self.rng.random() if id is None else id
        e1 = V.reshape(-1, 3); f = np.cross(e1[T[:, 1]] - e1[T[:, 0]], e1[T[:, 2]] - e1[T[:, 0]]); 
        if (f * N.reshape(-1, 3)[T].mean(1)).sum() < 0: T = T[:, ::-1]
        self.locks.append(dict(v=e1, n=N.reshape(-1, 3), t=T, uv=np.stack([np.tile(uu * width * 2 / .05, n), np.repeat(s * L / .5, m)], 1), flow=np.repeat(t, m, 0), s=np.repeat(s, m), sway=np.repeat(sway[0] + (sway[1] - sway[0]) * s, m), id=np.full(n * m, idd))); return self.locks[-1]
    def cap(self, line, lift=.0065, rows=8, cols=30, crown=(0, 78), dark=.9):
        """Tight scalp layer above the hair line: line(phi) gives its elevation in degrees."""
        ph = np.linspace(-180, 180, cols + 1); r = np.linspace(0, 1, rows + 1) ** .8; el = np.array([line(p) for p in ph]); E_ = 90 - (90 - el)[None] * r[:, None]; PH = np.broadcast_to(ph, E_.shape); l = lift * np.clip((1 - r) / .10 + .12, 0, 1)
        P = self.on(PH.ravel(), E_.ravel(), np.repeat(l, cols + 1)); N = gradient(self.fn, P, .004); G = P.reshape(rows + 1, cols + 1, 3); t = np.gradient(G, axis=0).reshape(-1, 3); t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9); q = grid_faces(rows + 1, cols + 1); T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); T = T[np.linalg.norm(f, axis=1) > 1e-10]; f = f[np.linalg.norm(f, axis=1) > 1e-10]
        if (f * N[T[:, 0]]).sum() < 0: T = T[:, ::-1]
        self.locks.append(dict(v=P, n=N, t=T, uv=np.stack([(PH.ravel() + 180) / 360 * 15.9, np.repeat(r, cols + 1) * .5], 1), flow=t, s=np.repeat(r, cols + 1), sway=np.zeros(len(P)), id=np.full(len(P), .5), dark=dark))
    def solid(self, fn, lo, hi, vox, tris=None, sway=0., kind=1.):
        raise NotImplementedError
    def build(self):
        """One mesh in the world bind frame."""
        k = 0; out = {a: [] for a in ('v', 'n', 't', 'uv', 'flow', 's', 'sway', 'id', 'dark', 'kind')}
        for l in self.locks:
            for a in ('v', 'n', 'uv', 'flow', 's', 'sway', 'id'): out[a].append(l[a])
            out['dark'].append(np.full(len(l['v']), l.get('dark', 1.))); out['kind'].append(np.full(len(l['v']), l.get('kind', 0.))); out['t'].append(l['t'] + k); k += len(l['v'])
        o = {a: np.concatenate(b) for a, b in out.items()}; hv, ht = self.scalp(); V = np.concatenate([o['v'], hv]); T = np.concatenate([o['t'], ht + len(o['v'])])
        ao = occlusion(o['v'] + o['n'] * .0015, o['n'], V, T.astype(np.int64), RAYS, .060); o['ao'] = np.clip(.14 + ao * .98, .04, 1) * o['dark']; o['lift'] = np.clip(attr(self.fn, o['v']), 0, .12)
        w = o['sway']; W = np.zeros((len(w), 30)); from skinw import B, BONES, top4
        W = np.zeros((len(w), len(BONES))); W[:, B['hair']] = w; W[:, B['head']] = 1 - w; j, jw = top4(W); P = o['v'] * HS + HEAD
        fl = o['flow'] / np.maximum(np.linalg.norm(o['flow'], axis=1, keepdims=True), 1e-9)
        return dict(p=P, n=o['n'], i=o['t'], uv=o['uv'], joints=j, weights=jw, flow=np.column_stack([fl, o['id'] * 2 - 1]), pbr=np.column_stack([o['ao'], o['s'], o['kind'], o['lift'] / .12]))
    def scalp(self):
        if not hasattr(self, '_s'):
            P, uv, f = head_grid_(self.fn); self._s = P, np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
        return self._s
def head_grid_(fn, rows=22, cols=30):
    phi = np.linspace(-np.pi, np.pi, cols + 1); el = np.linspace(-np.pi / 2, np.pi / 2, rows + 1) * .998; ph, e = np.meshgrid(phi, el); d = np.stack([np.cos(e) * np.sin(ph), np.sin(e), np.cos(e) * np.cos(ph)], -1).reshape(-1, 3); lo, hi = np.zeros(len(d)), np.full(len(d), .45)
    for _ in range(24): m = (lo + hi) / 2; s = attr(fn, C0 + d * m[:, None]); lo, hi = np.where(s < 0, m, lo), np.where(s < 0, hi, m)
    return C0 + d * lo[:, None], None, grid_faces(rows + 1, cols + 1)
