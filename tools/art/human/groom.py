"""Chải tóc: sợi dẫn chạy trên vỏ sọ theo trường hướng, cắt theo đường kéo, rồi bọc thành thẻ tóc.

Toạ độ là hệ dựng của khung xương (đầu người thật). Mỗi sợi có tầng lam: 0 sát da đầu, 1 ngoài cùng của mái tóc.
"""
import os, sys; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from body import *
from raster import occlusion, normals, RAYS
from scalp import centre, hairline
from numba import njit, prange
from scipy import ndimage
from scipy.spatial import cKDTree

def nz(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def dirs(az, el): a, e = np.radians(az), np.radians(el); return np.stack(np.broadcast_arrays(np.cos(e) * np.sin(a), np.sin(e), np.cos(e) * np.cos(a)), -1)

@njit(parallel=True, cache=True)
def farthest(C, D, P, T):
    out = np.zeros(len(D))
    for i in prange(len(D)):
        d = D[i]; best = 0.
        for k in range(len(T)):
            a, b, c = P[T[k, 0]], P[T[k, 1]], P[T[k, 2]]; e1 = b - a; e2 = c - a; p = np.array([d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]]); det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
            if abs(det) < 1e-14: continue
            t = C - a; u = (t[0] * p[0] + t[1] * p[1] + t[2] * p[2]) / det
            if u < -1e-6 or u > 1 + 1e-6: continue
            q = np.array([t[1] * e1[2] - t[2] * e1[1], t[2] * e1[0] - t[0] * e1[2], t[0] * e1[1] - t[1] * e1[0]]); v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det
            if v < -1e-6 or u + v > 1 + 1e-6: continue
            h = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det
            if h > best: best = h
        out[i] = best
    return out

class Skull:
    STEP = 3
    def __init__(s, g, folder='.'):
        s.g = g; s.p = Person(g); s.C = centre(s.p); D = np.load(f'{folder}/skin_{g}.npz'); P, T, px, kind = (D['head_' + k] for k in ('p', 'i', 'px', 'kind')); T = T[(kind[T] == 0).all(1)]; s.P, s.T = P, T
        q = px[T].mean(1); ear = (np.abs(np.abs(q[:, 0] - 512) - 312) < 46) & (np.abs(q[:, 1] - 302) < 76); s.maps = [s.grid(P, T[~ear], 1.1), s.grid(P, T, .7)]
    def grid(s, P, T, blur):
        az, el = np.arange(-180, 180, s.STEP), np.arange(-84, 91, s.STEP); d = dirs(az[None], el[:, None]).reshape(-1, 3); r = farthest(s.C, d, P, T).reshape(len(el), len(az)); bad = (r < .035) | (r > .20); r[bad] = r[~bad].mean()
        for _ in range(600): a = np.pad(np.pad(r, ((0, 0), (1, 1)), 'wrap'), ((1, 1), (0, 0)), 'edge'); m = (a[:-2, 1:-1] + a[2:, 1:-1] + a[1:-1, :-2] + a[1:-1, 2:]) / 4; r[bad] = m[bad]
        return ndimage.gaussian_filter(r, blur, mode=('nearest', 'wrap'))
    def R(s, d, ears=False):
        a = (np.degrees(np.arctan2(d[..., 0], d[..., 2])) + 180) / s.STEP; e = np.clip((np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1))) + 84) / s.STEP, 0, 57.999); m = s.maps[int(ears)]; w = m.shape[1]
        i, j = np.floor(e).astype(int), np.floor(a).astype(int); u, v = e - i, a - j; j0, j1 = j % w, (j + 1) % w; return (m[i, j0] * (1 - v) + m[i, j1] * v) * (1 - u) + (m[i + 1, j0] * (1 - v) + m[i + 1, j1] * v) * u
    def clear(s, p, ears=False): q = p - s.C; r = np.linalg.norm(q, axis=-1); return r - s.R(q / np.maximum(r, 1e-9)[..., None], ears)
    def normal(s, p, ears=False, h=.004):
        return nz(np.stack([s.clear(p + e, ears) - s.clear(p - e, ears) for e in np.eye(3) * h], -1))
    def on(s, az, el, lift=0., ears=False): d = dirs(np.asarray(az, float), np.asarray(el, float)); return s.C + d * (s.R(d, ears) + lift)[..., None]
    def azel(s, p): q = nz(p - s.C); return np.degrees(np.arctan2(q[..., 0], q[..., 2])), np.degrees(np.arcsin(np.clip(q[..., 1], -1, 1)))

def table(rows, els):
    """Bảng trơn theo |az| (hàng: az, giá trị tại từng độ cao els)."""
    A = np.array([r[0] for r in rows], float); V = np.array([r[1] for r in rows], float); E = np.array(els, float)
    ga, ge = np.arange(0, 181, 5.), np.arange(-90, 91, 5.); g = np.stack([np.interp(ge, E, v) for v in V]); g = np.stack([np.interp(ga, A, g[:, k]) for k in range(len(ge))], 1); g = ndimage.gaussian_filter(g, 1.6, mode='nearest')
    def f(az, el): return ndimage.map_coordinates(g, [np.abs(az) / 5, (np.clip(el, -90, 90) + 90) / 5], order=1, mode='nearest')
    return f

class Groom:
    LONG = .165                                   # độ dài tóc ứng với cả chiều cao ảnh sợi
    LOW = .62                                     # độ sáng ở chân tóc và ở lớp lót
    def __init__(s, skull, seed=1): s.k = skull; s.rng = np.random.default_rng(seed); s.cards = []; s.solid = []; s.body = None
    def wear(s, path):
        """Áo đã may lại cho người thật (cloth.npz, in từ student-real.js): tóc dài nằm ngoài mọi áo."""
        D = np.load(path); s.body = []
        for k in D.files:
            if k.startswith(s.k.g + '_') and k.endswith('_p'): n = D[k[:-1] + 'n'] / 127.; s.body.append((cKDTree(D[k] / 20000.), n))
    def keep_out(s, q, gap, most=.006):
        """Đẩy điểm q ra khỏi mặt áo ít nhất `gap`."""
        low = q[:, 1] < 1.150; best = np.zeros(len(q)); way = np.zeros((len(q), 3))
        for tree, nn in s.body:
            e, b = tree.query(q, k=6); n = nn[b]; w = 1 / (e + 1e-4) ** 2; w = w / w.sum(1, keepdims=True); n = nz((n * w[..., None]).sum(1)); o = (tree.data[b] * w[..., None]).sum(1); deep = np.where((e[:, 0] < .05) & low, gap - ((q - o) * n).sum(1), 0); more = deep > best; best = np.where(more, deep, best); way = np.where(more[:, None], n, way)
        return q + way * np.clip(best, 0, most)[:, None]
    # ---------------------------------------------------------------- gốc tóc rải đều
    def roots(s, where, gap, edge=.45):
        n = 9000; i = np.arange(n) + .5; y = 1 - 2 * i / n; a = np.pi * (1 + 5 ** .5) * i; d = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], 1); p = s.k.C + d * s.k.R(d)[:, None]; az, el = s.k.azel(p); ok = np.nonzero((hairline(p, s.k.p) > edge) & where(az, el))[0]; s.rng.shuffle(ok); keep = []
        for j in ok:
            if not keep or (np.linalg.norm(p[keep] - p[j], axis=1) > gap).all(): keep.append(j)
        return p[keep]
    # ---------------------------------------------------------------- chải
    def comb(s, root, flow, length, lam, thick, cut, ds=.0035, rise=.28, turn=.30, ears=False, free=None, sag=.0, start=.35, tip=1., wave=0., clear_body=.010, base=0.):
        """root (M,3). flow(p, az, el, t) -> hướng chải; thick(az, el) -> bề dày mái tóc; cut(p, az, el) -> True là hết sợi; free(p, az, el) 0..1 chỗ tóc buông khỏi đầu."""
        M = len(root); length = np.broadcast_to(length, M).astype(float); lam = np.broadcast_to(lam, M).astype(float); N = s.k.normal(root, ears); az, el = s.k.azel(root); p = root + N * (.0015 + np.broadcast_to(base, M) * lam * thick(az, el))[:, None]; az, el = s.k.azel(p); f = nz(flow(p, az, el, np.zeros(M))); d = nz(N * start + nz(f - N * (f * N).sum(1, keepdims=True))); P = [p]; live = np.ones(M, bool); end = np.full(M, 0); ph = s.rng.uniform(0, 6.3, (M, 2)); steps = int(np.ceil(length.max() / ds))
        for i in range(1, steps + 1):
            t = np.minimum(i * ds / length, 1); az, el = s.k.azel(p); N = s.k.normal(p, ears); fr = np.zeros(M) if free is None else np.clip(free(p, az, el), 0, 1); f = nz(flow(p, az, el, t)); g = f - N * (f * N).sum(1, keepdims=True) * (1 - fr)[:, None]; g = nz(g) + np.array([0, -1., 0]) * (sag * fr)[:, None]
            if wave: side = nz(np.cross(d, N)); g = g + side * (wave * np.sin(i * ds * 60 + ph[:, 0]) * np.minimum(t * 2, 1))[:, None] + N * (wave * .5 * np.sin(i * ds * 47 + ph[:, 1]) * fr)[:, None]
            d = nz(d * (1 - turn) + nz(g) * turn); q = p + d * ds; a2, e2 = s.k.azel(q); up = np.clip(t / rise, 0, 1); up = up * up * (3 - 2 * up); want = lam * thick(a2, e2) * (base + (1 - base) * up) * (1 + (tip - 1) * np.clip(t * 2 - 1, 0, 1)) + .0012; c = s.k.clear(q, ears); fix = np.where(want > c, want - c, (want - c) * (1 - fr)); q = q + s.k.normal(q, ears) * (np.clip(fix, -.0035, .0035) * .75)[:, None]
            if s.body is not None and (q[:, 1] < 1.150).any(): q = s.keep_out(q, clear_body * (.3 + .7 * lam))
            p = np.where(live[:, None], q, p); P.append(p); az, el = s.k.azel(p); done = cut(p, az, el) | (i * ds >= length); live = live & ~done; end[live] = i
            if not live.any(): break
        P = np.stack(P, 1); return [P[m, :end[m] + 2] for m in range(M)]
    def lock(s, lines, size, amount, power=1.7, least=.0):
        """Chụm ngọn các sợi gần nhau thành lọn."""
        lines = [l for l in lines if np.linalg.norm(np.diff(l, axis=0), axis=1).sum() > least]
        if not lines: return lines
        tips = np.array([l[-1] for l in lines]); order = s.rng.permutation(len(lines)); lead = []
        for j in order:
            if not lead or (np.linalg.norm(tips[lead] - tips[j], axis=1) > size).all(): lead.append(j)
        t = np.linspace(0, 1, 40); R = [np.stack([np.interp(t, np.linspace(0, 1, len(l)), l[:, a]) for a in range(3)], 1) for l in lines]; out = []
        for j, l in enumerate(R): c = lead[int(np.argmin(np.linalg.norm(tips[lead] - tips[j], axis=1)))]; out.append(l + (R[c] - l) * (amount * t ** power)[:, None])
        return out
    # ---------------------------------------------------------------- bọc thẻ
    def add(s, line, width, col, lam=1., segs=None, roll=0., v0=None, bone=0., ears=False, taper=.62, face=None, flat=.22, dark=1.):
        """Một thẻ dọc theo đường line; col là cột trong ảnh sợi; bone là phần theo khớp tóc động."""
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        if L[-1] < .008: return
        n = segs or int(np.clip(round(L[-1] / .019), 2, 13)); t = np.linspace(0, 1, n + 1); q = np.stack([np.interp(t * L[-1], L, line[:, a]) for a in range(3)], 1); T = nz(np.gradient(q, axis=0)); N = s.k.normal(q, ears) if face is None else np.broadcast_to(face(q) if callable(face) else face, q.shape); N = nz(N - T * (N * T).sum(1, keepdims=True)); B_ = nz(np.cross(T, N)); a = np.radians(roll + s.rng.normal(0, 9)); B2 = B_ * np.cos(a) + N * np.sin(a); N2 = N * np.cos(a) - B_ * np.sin(a)
        w = width * (1 - (1 - taper) * t ** 2.2) * (.86 + .14 * np.minimum(t * 6, 1)); v = np.clip(1 - L[-1] / s.LONG, 0, .72) if v0 is None else v0; s.cards.append(dict(q=q, B=B2, N=N2, T=T, w=w, t=t, col=col, lam=lam, v0=v, bone=bone, flat=flat, flip=s.rng.uniform() < .5, id=s.rng.uniform(-1, 1), dark=dark, ears=ears))
    def many(s, lines, width, cols, lam, **k):
        for i, l in enumerate(lines): s.add(l, width * s.rng.uniform(.85, 1.15), cols[s.rng.integers(len(cols))], float(np.broadcast_to(lam, len(lines))[i]), **k)
    # ---------------------------------------------------------------- vỏ lót: lấp khe giữa các thẻ
    def lining(s, W, thick, part=.42, edge=.80, ears=False, stop=None):
        """Lưới tròn quanh xoáy tóc W=(az, el), nằm ở `part` bề dày mái tóc."""
        w = dirs(*map(float, W)); a = nz(np.cross([0, 1., 0], w)); b = np.cross(w, a); rho, phi = np.radians(np.arange(0, 157, 6)), np.radians(np.arange(0, 361, 9)); d = np.cos(rho)[:, None, None] * w + np.sin(rho)[:, None, None] * (np.cos(phi)[None, :, None] * a + np.sin(phi)[None, :, None] * b); P = s.k.C + d * s.k.R(d, ears)[..., None]; az, el = s.k.azel(P); h = hairline(P, s.k.p, 9.); lift = (part + (.95 - part) * ramp(42, 66, el)) * thick(az, el) * np.clip((h - .3) / .6, 0, 1); N = s.k.normal(P, ears); q = P + N * lift[..., None]
        T = nz(np.gradient(q, axis=0)); T[0] = T[1]; ok = h > edge
        if stop is not None: ok &= ~stop(P, az, el)
        n, m = ok.shape; i = np.arange(n * m).reshape(n, m); f = ok[:-1, :-1] & ok[1:, :-1] & ok[:-1, 1:] & ok[1:, 1:]; Q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1)[f]; tri = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]); u = np.abs((np.arange(m) * 2.5 / 10 * 1.0) % 2 - 1) * np.ones((n, 1)); v = np.linspace(0, .62, n)[:, None] * np.ones((1, m)); use = np.unique(tri); re = np.zeros(n * m, int); re[use] = np.arange(len(use))
        s.solid.append(dict(p=q.reshape(-1, 3)[use], n=N.reshape(-1, 3)[use], T=T.reshape(-1, 3)[use], uv=np.stack([(.12 + .76 * u) / 6, 1 - v], -1).reshape(-1, 2)[use], i=re[tri], ao=np.full(len(use), s.LOW), y=np.full(len(use), .2), rib=np.zeros(len(use)), bone=np.zeros(len(use)), id=0., lift=lift.reshape(-1)[use]))
    def ribbon(s, at, axis, radius, tube, turns=14, sides=7, squash=1.):
        """Dây buộc tóc nhún."""
        ax = nz(np.asarray(axis, float)); a = nz(np.cross(ax, [1., 0, .01])); b = np.cross(ax, a); u, v = np.meshgrid(np.linspace(0, 2 * np.pi, turns * 2, endpoint=False), np.linspace(0, 2 * np.pi, sides, endpoint=False), indexing='ij'); r = tube * (1 + .16 * np.cos(u * turns)); c = np.cos(u)[..., None] * a + np.sin(u)[..., None] * b; P = np.asarray(at) + c * (radius + r * np.cos(v))[..., None] + ax * (r * np.sin(v) * squash)[..., None]; n, m = u.shape; i = np.arange(n * m).reshape(n, m); j = np.roll(i, -1, 0); k, l = np.roll(i, -1, 1), np.roll(j, -1, 1); tri = np.concatenate([np.stack([i, j, l], -1).reshape(-1, 3), np.stack([i, l, k], -1).reshape(-1, 3)]); P = P.reshape(-1, 3); Nn = normals(P, tri)
        if ((P - np.asarray(at) - nz(P - np.asarray(at)) * radius) * Nn).sum() < 0: tri = tri[:, ::-1]; Nn = -Nn
        s.solid.append(dict(p=P, n=Nn, T=np.tile(ax, (len(P), 1)), uv=np.tile([752 / 768, 1 - 1008 / 1024], (len(P), 1)), i=tri, ao=np.full(len(P), .9), y=np.full(len(P), .5), rib=np.ones(len(P)), bone=np.zeros(len(P)), id=0., lift=np.zeros(len(P))))
    # ---------------------------------------------------------------- ghép lưới
    def mesh(s, thick, ao_far=.030):
        P, N, T, UV, I, AO, Y, RIB, BONE, ID, LIFT = ([] for _ in range(11)); k = 0; W = 128 / 768
        for c in s.cards:
            n = len(c['q']); half = c['w'][:, None] / 2; side = c['B'] * half; edge = c['flat']; top = .98 if c['col'] < 5 else .74; u = np.array([.02, top]) if not c['flip'] else np.array([top, .02]); v = c['v0'] + (1 - c['v0']) * c['t']
            for j, sg in enumerate((-1, 1)): P.append(c['q'] + side * sg); N.append(nz(c['N'] + c['B'] * sg * edge)); T.append(c['T']); UV.append(np.stack([np.full(n, (c['col'] + u[j]) * W), 1 - v], 1)); AO.append(c['dark'] * (s.LOW + (.42 + .58 * c['lam'] - s.LOW) * ramp(0, .40, c['t']))); Y.append(c['t']); RIB.append(np.zeros(n)); BONE.append(c['bone'] * np.clip(c['t'] * 1.3 - .05, 0, 1)); ID.append(np.full(n, c['id'])); LIFT.append(np.zeros(n))
            a = k + np.arange(n - 1); b = a + n; I.append(np.concatenate([np.stack([a, b, b + 1], 1), np.stack([a, b + 1, a + 1], 1)])); k += 2 * n
        for c in s.solid: n = len(c['p']); P.append(c['p']); N.append(c['n']); T.append(c['T']); UV.append(c['uv']); I.append(c['i'] + k); AO.append(c['ao']); Y.append(c['y']); RIB.append(c['rib']); BONE.append(c['bone']); ID.append(np.full(n, c['id'])); LIFT.append(c['lift']); k += n
        P, N, T, UV, I, AO, Y, RIB, BONE, ID = (np.concatenate(v) for v in (P, N, T, UV, I, AO, Y, RIB, BONE, ID)); Nh = s.k.normal(P); near = np.clip(1 - s.k.clear(P) / .06, 0, 1) * (P[:, 1] > s.k.C[1] - .03); N = nz(N + Nh * (1.5 * near * (1 - RIB))[:, None])
        occ = occlusion(P + N * .0025, N, P, I, RAYS[:110], ao_far); AO = AO * (.45 + .55 * np.clip(occ * 1.25, 0, 1)); q = P - s.k.C; r = np.linalg.norm(q, axis=1); press = np.clip((r - s.k.R(nz(q))) / .06, 0, 1)
        return dict(p=P, n=N, i=I, uv=UV, flow=np.concatenate([T, ID[:, None]], 1), pbr=np.stack([np.clip(AO, 0, 1), Y, RIB, press], 1), bone=BONE)
