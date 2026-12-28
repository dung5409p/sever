# Position-based cloth on all cores (numba). Inextensible, self-colliding, collides with a sampled field.
import numpy as np, time, math
from numba import njit, prange

def edges_of(q):
    n = q.shape[1]
    e = np.concatenate([q[:, [i, (i + 1) % n]] for i in range(n)])
    e = np.unique(np.sort(e, 1), axis=0)
    d = np.concatenate([q[:, [0, 2]], q[:, [1, 3]]]) if n == 4 else np.zeros((0, 2), e.dtype)
    return e, d

def border_of(q, N):
    n = q.shape[1]
    e = np.sort(np.concatenate([q[:, [i, (i + 1) % n]] for i in range(n)]), 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    b = np.zeros(N, bool); b[u[c == 1].ravel()] = True
    return b

def csr(n, a, b, *vals):
    i = np.concatenate([a, b]); j = np.concatenate([b, a]); o = np.argsort(i, kind='stable')
    ptr = np.zeros(n + 1, np.int64); np.add.at(ptr, i + 1, 1); ptr = np.cumsum(ptr)
    return (ptr, j[o].astype(np.int64)) + tuple(np.concatenate([v, v])[o].astype(np.float32) for v in vals)

@njit(parallel=True, fastmath=True, cache=True)
def _rings(ptr, adj, L, span, per, cap):
    n = len(ptr) - 1
    out = np.full((n, per), -1, np.int64); od = np.zeros((n, per), np.float32)
    for s in prange(n):
        ids = np.empty(cap, np.int64); ds = np.empty(cap, np.float32); done = np.zeros(cap, np.uint8)
        ids[0] = s; ds[0] = 0; m = 1; hits = np.empty(cap, np.int64); h = 0
        while True:
            k = -1; best = 1e9
            for i in range(m):
                if done[i] == 0 and ds[i] < best: best = ds[i]; k = i
            if k < 0 or best > span: break
            done[k] = 1
            if best > span * .86: hits[h] = k; h += 1
            v = ids[k]
            for e in range(ptr[v], ptr[v + 1]):
                w = adj[e]; nd = best + L[e]
                if nd > span * 1.02: continue
                f = -1
                for i in range(m):
                    if ids[i] == w: f = i; break
                if f < 0:
                    if m < cap: ids[m] = w; ds[m] = nd; done[m] = 0; m += 1
                elif nd < ds[f]: ds[f] = nd
        st = max(1., h / per); c = 0; off = (s * 0.618) % 1.0
        while c < per:
            i = int((c + off) * st)
            if i >= h: break
            out[s, c] = ids[hits[i]]; od[s, c] = ds[hits[i]]; c += 1
    return out, od

def rings(v, e, span, per):
    n = len(v); L = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
    ptr, adj, l = csr(n, e[:, 0], e[:, 1], L)
    area = (span / L.mean()) ** 2 * 5 + 60
    o, d = _rings(ptr, adj, l, span, per, int(area))
    s = np.repeat(np.arange(n), per); o = o.ravel(); k = o >= 0
    p = np.sort(np.stack([s[k], o[k]], 1), 1); p = np.unique(p, axis=0)
    return p

@njit(parallel=True, fastmath=True, cache=True)
def _relax(x, out, old, w, ptr, adj, rest, ks, kc, over, omega):
    n = len(x)
    for i in prange(n):
        if w[i] == 0:
            for j in range(3): out[i, j] = x[i, j]
            continue
        sx = 0.; sy = 0.; sz = 0.; sk = 0.
        for e in range(ptr[i], ptr[i + 1]):
            j = adj[e]
            dx = x[j, 0] - x[i, 0]; dy = x[j, 1] - x[i, 1]; dz = x[j, 2] - x[i, 2]
            L = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
            err = L - rest[e]; k = ks[e] if err > 0 else kc[e]
            if k == 0: continue
            f = err * k / L * (1. if w[j] == 0 else .5)
            sx += dx * f; sy += dy * f; sz += dz * f; sk += k
        s = over / max(sk, 1.)
        nx = x[i, 0] + sx * s; ny = x[i, 1] + sy * s; nz = x[i, 2] + sz * s
        out[i, 0] = omega * (nx - old[i, 0]) + old[i, 0]
        out[i, 1] = omega * (ny - old[i, 1]) + old[i, 1]
        out[i, 2] = omega * (nz - old[i, 2]) + old[i, 2]

@njit(fastmath=True, inline='always')
def _tri(a, nx, ny, nz, gx, gy, gz):
    gx = min(max(gx, 0.), nx - 1.001); gy = min(max(gy, 0.), ny - 1.001); gz = min(max(gz, 0.), nz - 1.001)
    i = int(gx); j = int(gy); k = int(gz); u = gx - i; v = gy - j; w = gz - k
    c000 = a[i, j, k]; c001 = a[i, j, k + 1]; c010 = a[i, j + 1, k]; c011 = a[i, j + 1, k + 1]
    c100 = a[i + 1, j, k]; c101 = a[i + 1, j, k + 1]; c110 = a[i + 1, j + 1, k]; c111 = a[i + 1, j + 1, k + 1]
    l00 = c000 * (1 - w) + c001 * w; l01 = c010 * (1 - w) + c011 * w; l10 = c100 * (1 - w) + c101 * w; l11 = c110 * (1 - w) + c111 * w
    l0 = l00 * (1 - v) + l01 * v; l1 = l10 * (1 - v) + l11 * v
    d = l0 * (1 - u) + l1 * u
    dx = l1 - l0; dy = (l01 - l00) * (1 - u) + (l11 - l10) * u
    dz = ((c001 - c000) * (1 - v) + (c011 - c010) * v) * (1 - u) + ((c101 - c100) * (1 - v) + (c111 - c110) * v) * u
    g = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
    return d, dx / g, dy / g, dz / g

@njit(parallel=True, fastmath=True, cache=True)
def _collide(x, prev, w, a, lo, vox, gap, mu, snug):
    nx, ny, nz = a.shape
    for i in prange(len(x)):
        if w[i] == 0: continue
        d, gx, gy, gz = _tri(a, nx, ny, nz, (x[i, 0] - lo[0]) / vox, (x[i, 1] - lo[1]) / vox, (x[i, 2] - lo[2]) / vox)
        p = 0.
        if d < gap: p = min(gap - d, .03)
        elif snug[i] >= 0 and d > gap + snug[i]: p = -min((d - gap - snug[i]) * .35, .01)
        if p == 0.: continue
        x[i, 0] += gx * p; x[i, 1] += gy * p; x[i, 2] += gz * p
        mx = x[i, 0] - prev[i, 0]; my = x[i, 1] - prev[i, 1]; mz = x[i, 2] - prev[i, 2]
        mn = mx * gx + my * gy + mz * gz; mx -= mn * gx; my -= mn * gy; mz -= mn * gz
        lt = math.sqrt(mx * mx + my * my + mz * mz) + 1e-9
        k = min(1., mu * (abs(p) + .0004) / lt)
        x[i, 0] -= mx * k; x[i, 1] -= my * k; x[i, 2] -= mz * k

@njit(parallel=True, fastmath=True, cache=True)
def _self(x, out, rest0, w, solid, order, start, cells, lo, size, thick):
    nx, ny, nz = cells
    for i in prange(len(x)):
        out[i, 0] = x[i, 0]; out[i, 1] = x[i, 1]; out[i, 2] = x[i, 2]
        if w[i] == 0 or solid[i] == 0: continue
        a = int((x[i, 0] - lo[0]) / size); b = int((x[i, 1] - lo[1]) / size); c = int((x[i, 2] - lo[2]) / size)
        sx = 0.; sy = 0.; sz = 0.; m = 0
        for da in range(max(a - 1, 0), min(a + 2, nx)):
            for db in range(max(b - 1, 0), min(b + 2, ny)):
                for dc in range(max(c - 1, 0), min(c + 2, nz)):
                    h = (da * ny + db) * nz + dc
                    for t in range(start[h], start[h + 1]):
                        j = order[t]
                        if j == i or solid[j] == 0: continue
                        dx = x[i, 0] - x[j, 0]; dy = x[i, 1] - x[j, 1]; dz = x[i, 2] - x[j, 2]
                        d2 = dx * dx + dy * dy + dz * dz
                        if d2 >= thick * thick: continue
                        rx = rest0[i, 0] - rest0[j, 0]; ry = rest0[i, 1] - rest0[j, 1]; rz = rest0[i, 2] - rest0[j, 2]
                        r2 = rx * rx + ry * ry + rz * rz
                        lim = thick if r2 > 6.25 * thick * thick else 0.
                        if lim == 0.: continue
                        L = math.sqrt(d2) + 1e-9
                        f = (lim - L) / L * (.5 if w[j] > 0 else 1.)
                        sx += dx * f; sy += dy * f; sz += dz * f; m += 1
        if m:
            s = min(1., 1.6 / m)
            out[i, 0] += sx * s; out[i, 1] += sy * s; out[i, 2] += sz * s

@njit(cache=True)
def _sort(x, lo, size, nx, ny, nz):
    n = len(x); key = np.empty(n, np.int64); start = np.zeros(nx * ny * nz + 1, np.int64)
    for i in range(n):
        a = min(max(int((x[i, 0] - lo[0]) / size), 0), nx - 1); b = min(max(int((x[i, 1] - lo[1]) / size), 0), ny - 1); c = min(max(int((x[i, 2] - lo[2]) / size), 0), nz - 1)
        key[i] = (a * ny + b) * nz + c; start[key[i] + 1] += 1
    for i in range(len(start) - 1): start[i + 1] += start[i]
    pos = start[:-1].copy(); order = np.empty(n, np.int64)
    for i in range(n): order[pos[key[i]]] = i; pos[key[i]] += 1
    return order, start

class Grid:
    """Collision field on a lattice."""
    def __init__(self, fn, lo, hi, voxel=.006):
        from concurrent.futures import ThreadPoolExecutor
        self.lo = np.asarray(lo, np.float64); self.vox = voxel
        n = np.ceil((np.asarray(hi, float) - self.lo) / voxel).astype(int) + 1
        ax = [(self.lo[i] + np.arange(n[i]) * voxel).astype(np.float32) for i in range(3)]
        out = np.empty(n, np.float32); yy, zz = (c.ravel() for c in np.meshgrid(ax[1], ax[2], indexing='ij'))
        def job(i): out[i] = fn((np.full(yy.shape, ax[0][i], np.float32), yy, zz)).reshape(n[1], n[2])
        with ThreadPoolExecutor(28) as pool: list(pool.map(job, range(n[0])))
        self.a = out

class Cloth:
    def __init__(self, v, q, pin, loose, bend=((.04, .25), (.08, .06)), reach=(.16,), per=6):
        n = len(v); self.q = q; self.x = v.astype(np.float32).copy(); self.home = self.x.copy()
        self.w = np.where(pin, 0, 1).astype(np.float32); self.solid = np.ones(n, np.uint8)
        self.snug = np.full(n, -1, np.float32)
        e, d = edges_of(q); A, R, S, C = [], [], [], []
        def add(i, ks, kc):
            a, b = v[i[:, 0]], v[i[:, 1]]; g = 1 + loose((a + b) / 2)
            A.append(i); R.append(np.linalg.norm((a - b) * g, axis=1)); S.append(np.full(len(i), ks)); C.append(np.full(len(i), kc))
        add(e, 1., .9)
        if len(d): add(d, .5, .4)
        for span, k in bend: add(rings(v, e, span, per), max(k, .35), k)
        for span in reach: add(rings(v, e, span, per), .8, 0.)
        A = np.concatenate(A); self.net = csr(n, A[:, 0], A[:, 1], np.concatenate(R), np.concatenate(S), np.concatenate(C)); self.links = len(A)

    def run(self, field, steps=200, dt=1 / 90, iters=60, gap=.007, friction=.5, drag=.985, gravity=9.8, thick=0., wind=None, label='', rho=.97, vmax=1.5):
        x = self.x; vel = np.zeros_like(x); t0 = time.time(); w = self.w; ptr, adj, rest, ks, kc = self.net
        lo = field.lo.astype(np.float32); rest0 = self.home
        for s in range(steps):
            prev = x.copy(); vel[:, 1] -= gravity * dt
            if wind is not None: vel += wind(x, s).astype(np.float32) * dt
            vel *= drag; sp = np.linalg.norm(vel, axis=1); vel *= np.minimum(1, vmax / np.maximum(sp, 1e-9))[:, None]
            x = x + vel * (dt * (w > 0))[:, None].astype(np.float32); old = x.copy(); om = 1.
            for i in range(iters):
                out = np.empty_like(x)
                om = 1. if i < 6 else (2 / (2 - rho * rho) if i == 6 else 4 / (4 - rho * rho * om))
                _relax(x, out, old, w, ptr, adj, rest, ks, kc, 1.0, om)
                old, x = x, out
                if i % 6 == 5 or i == iters - 1:
                    if thick and (i % 12 == 11 or i == iters - 1):
                        a = x.min(0) - thick; m = np.ceil((x.max(0) + thick - a) / thick).astype(np.int64)
                        order, start = _sort(x, a, thick, *m); y = np.empty_like(x)
                        _self(x, y, rest0, w, self.solid, order, start, (m[0], m[1], m[2]), a, thick, thick); x = y
                    _collide(x, prev, w, field.a, lo, field.vox, gap, friction, self.snug); old = x.copy(); om = 1.
            vel = (x - prev) / dt
            if s % 50 == 49: print(label, s + 1, 'speed %.3f' % np.linalg.norm(vel, axis=1).mean(), 'floor %.3f' % x[:, 1].min(), round(time.time() - t0, 1), 's', flush=True)
        self.x = x
        return x

    def strain(self):
        e, _ = edges_of(self.q); L = np.linalg.norm(self.x[e[:, 0]] - self.x[e[:, 1]], axis=1); L0 = np.linalg.norm(self.home[e[:, 0]] - self.home[e[:, 1]], axis=1)
        return np.percentile(L / L0, (5, 50, 95, 99.5))

def smooth(v, q, n=1, amount=.5, border=True):
    """Taubin smoothing: takes the jitter off without shrinking the folds."""
    e, _ = edges_of(q); N = len(v); deg = np.bincount(e.ravel(), minlength=N).clip(1)[:, None]
    b = border_of(q, N); v = v.astype(np.float64).copy(); be = e[b[e[:, 0]] & b[e[:, 1]]]; bd = np.bincount(be.ravel(), minlength=N).clip(1)[:, None]
    for i in range(n * 2):
        k = amount if i % 2 == 0 else -amount * 1.04
        avg = np.stack([np.bincount(e[:, 0], v[e[:, 1], j], N) + np.bincount(e[:, 1], v[e[:, 0], j], N) for j in range(3)], 1) / deg
        if border:
            ba = np.stack([np.bincount(be[:, 0], v[be[:, 1], j], N) + np.bincount(be[:, 1], v[be[:, 0], j], N) for j in range(3)], 1) / bd
            avg[b] = ba[b]
        else: avg[b] = v[b]
        v += (avg - v) * k
    return v

def fair_border(v, q, n=30):
    """Straighten the cut edges."""
    e, _ = edges_of(q); N = len(v); b = border_of(q, N); v = v.astype(np.float64).copy()
    be = np.sort(np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]), 1); u, c = np.unique(be, axis=0, return_counts=True); be = u[c == 1]
    bd = np.bincount(be.ravel(), minlength=N).clip(1)[:, None]
    for i in range(n):
        k = .5 if i % 2 == 0 else -.505
        ba = np.stack([np.bincount(be[:, 0], v[be[:, 1], j], N) + np.bincount(be[:, 1], v[be[:, 0], j], N) for j in range(3)], 1) / bd
        v[b] += (ba[b] - v[b]) * k
    return smooth(v, q, 3)

def hem_weight(v, q, width=.030):
    """1 on the border falling to 0 at `width` metres inside."""
    e, _ = edges_of(q); N = len(v); d = np.where(border_of(q, N), 0., 9.); L = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
    for _ in range(12):
        np.minimum.at(d, e[:, 0], d[e[:, 1]] + L); np.minimum.at(d, e[:, 1], d[e[:, 0]] + L)
    return d
