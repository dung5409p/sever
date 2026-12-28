# Meshes -> cut into materials, exact normals, atlas, baked masks, one GLB. python finish.py mesh.npz
import sys, os, time, math
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from numba import njit, prange
import body as B, inside as I, rim as W
from grid import PARTS
from body import poly, pline, step, clip, AFT


# ------------------------------------------------------------------ fields at many points
def many(fn):
    @njit(fastmath=True, parallel=True)
    def run(P):
        o = np.empty(len(P))
        for i in prange(len(P)): o[i] = fn(P[i, 0], P[i, 1], P[i, 2])
        return o
    return run


def grad(f, P, h=.0012):
    g = np.empty_like(P)
    for k in range(3): e = np.zeros(3); e[k] = h; g[:, k] = f(P + e) - f(P - e)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)


def settle(f, P, seam=False, turns=5, limit=.004):
    """Walk the vertices onto the exact surface."""
    s = np.abs(P[:, 0]) < 1.5e-3 if seam else np.zeros(len(P), bool); P = P.copy(); P[s, 0] = 0
    for _ in range(turns): P -= np.clip(f(P), -limit, limit)[:, None] * grad(f, P); P[s, 0] = 0
    return P


def tangent(f, surf, Q, h=.0008):
    g = np.stack([f(Q + e) - f(Q - e) for e in np.eye(3) * h], 1) / (2 * h); n = grad(surf, Q); return g - (g * n).sum(1, keepdims=True) * n


def cut(P, T, f, surf, snap=.003, held=None):
    """Split triangles along f = 0 on the surface. Loose vertices within `snap` metres are slid onto the line first."""
    held = np.zeros(len(P), bool) if held is None else held; s = f(P); near = np.nonzero((np.abs(s) < .02) & ~held)[0]
    if len(near):
        g = tangent(f, surf, P[near]); near = near[np.abs(s[near]) < snap * np.linalg.norm(g, axis=1)]; Q = P[near]; keep = Q[:, 0] == 0
        for _ in range(7):
            g = tangent(f, surf, Q); g[keep, 0] = 0; d = (f(Q) / np.maximum((g * g).sum(1), 1e-3))[:, None] * g; k = np.minimum(1, .002 / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)); Q = Q - d * k; Q = Q - surf(Q)[:, None] * grad(surf, Q); Q[keep, 0] = 0
        good = (np.abs(f(Q)) < 3e-5) & (np.linalg.norm(Q - P[near], axis=1) < 1.6 * snap); P = P.copy(); P[near[good]] = Q[good]; s = f(P); s[near[good]] = 0; held = held.copy(); held[near[good]] = True
    s[np.abs(s) < 1e-6] = 0; sg = np.sign(s).astype(int); t = sg[T]; cross = (t.min(1) < 0) & (t.max(1) > 0)
    if not cross.any(): return P, T, held
    C = T[cross]; E = np.concatenate([C[:, [0, 1]], C[:, [1, 2]], C[:, [2, 0]]]); m = sg[E[:, 0]] * sg[E[:, 1]] < 0; e = np.unique(np.sort(E[m], 1), axis=0)
    a, b, sa, sb = P[e[:, 0]], P[e[:, 1]], s[e[:, 0]], s[e[:, 1]]; lo, hi = np.zeros(len(e)), np.ones(len(e)); w = sa / (sa - sb); on = lambda w: (lambda q: q - surf(q)[:, None] * grad(surf, q))(a + (b - a) * w[:, None])
    for _ in range(18): same = np.sign(f(on(w))) == np.sign(sa); lo = np.where(same, w, lo); hi = np.where(same, hi, w); w = (lo + hi) / 2
    Q = on(np.clip(w, .01, .99)); Q[(a[:, 0] == 0) & (b[:, 0] == 0), 0] = 0; index = {tuple(x): len(P) + k for k, x in enumerate(e)}; P2 = np.vstack([P, Q]); out = [T[~cross]]; new = []
    for tri in C:
        q = sg[tri]
        if (q == 0).any(): r = int(np.nonzero(q == 0)[0][0]); z, x, y = np.roll(tri, -r); k = index[tuple(sorted((x, y)))]; new += [(z, x, k), (z, k, y)]
        else:
            odd = int(np.nonzero(q == (-1 if (q < 0).sum() == 1 else 1))[0][0]); o, x, y = np.roll(tri, -odd); k, l = index[tuple(sorted((o, x)))], index[tuple(sorted((o, y)))]; new += [(o, k, l), (k, x, y), (k, y, l)]
    return P2, np.vstack(out + [np.array(new, T.dtype)]), np.r_[held, np.ones(len(Q), bool)]


def tidy(P, T, area=2e-9):
    a = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1); T = T[a > area]
    u, i = np.unique(T, return_inverse=True); return P[u], i.reshape(-1, 3).astype(np.int32)


def corner_normals(f, P, T, angle=16., reach=.010, h=.0012):
    """Normals sampled a little inside every triangle; corners that agree share a vertex, creases stay crisp."""
    C = P[T].mean(1); d = C[:, None] - P[T]; L = np.linalg.norm(d, axis=2, keepdims=True); Q = (P[T] + d * np.minimum(.45, reach / np.maximum(L, 1e-9))).reshape(-1, 3); Q = Q - np.clip(f(Q), -.004, .004)[:, None] * grad(f, Q)
    N = grad(f, Q, h); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12); F3 = np.repeat(fn, 3, 0); bad = (N * F3).sum(1) < .2; N[bad] = F3[bad]
    a, b = d * 0, 0; e1, e2 = P[np.roll(T, -1, 1)] - P[T], P[np.roll(T, 1, 1)] - P[T]; w = np.arccos(np.clip((e1 * e2).sum(2) / np.maximum(np.linalg.norm(e1, axis=2) * np.linalg.norm(e2, axis=2), 1e-12), -1, 1)).ravel()
    v = T.ravel(); order = np.argsort(v, kind='stable'); lab = np.zeros(len(v), int); out = np.empty_like(N); c = math.cos(math.radians(angle)); starts = np.nonzero(np.r_[True, np.diff(v[order]) > 0])[0]; k = 0
    for s, e in zip(starts, np.r_[starts[1:], len(v)]):
        ids = order[s:e]; todo = list(ids[np.argsort(-w[ids])])
        while todo:
            m = N[todo[0]] * 1.; grp = [i for i in todo if N[i] @ m > c]
            for _ in range(2): m = (N[grp] * w[grp][:, None]).sum(0); m /= np.linalg.norm(m); grp = [i for i in todo if N[i] @ m > c] or [todo[0]]
            m = (N[grp] * w[grp][:, None]).sum(0); m /= max(np.linalg.norm(m), 1e-9); lab[grp] = k; out[grp] = m; k += 1; g = set(grp); todo = [i for i in todo if i not in g]
    first = np.unique(lab, return_index=True)[1]; return P[v[first]], out[first], lab.reshape(-1, 3), v[first]


def pick(P, N, T, m, *extra):
    u, i = np.unique(T[m], return_inverse=True); return (P[u], N[u], i.reshape(-1, 3)) + tuple(x[u] for x in extra)


# ------------------------------------------------------------------ light and markings
@njit(fastmath=True)
def solid(x, y, z):
    a = abs(x); return min(min(B.body(a, y, z), B.carbon(a, y, z)), B.mirror_head(a, y, z))
@njit(fastmath=True)
def within(x, y, z): return min(min(I.seat(x, y, z), I.seat(-x, y, z)), min(I.dash(x, y, z), -I.around(x, y, z)))


def fan(n):
    k = np.arange(n) + .5; r = np.sqrt(k / n); a = k * 2.399963; return np.column_stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - k / n)])


def sky(scene, reach=1.1, start=.006, ground=.42):
    """Share of the sky a point sees; the road gives back a part of it."""
    @njit(fastmath=True, parallel=True)
    def run(P, N, D):
        o = np.empty(len(P))
        for i in prange(len(P)):
            nx, ny, nz = N[i]; s = 1. if nz >= 0 else -1.; q = -1 / (s + nz); b = nx * ny * q; ux, uy, uz = 1 + s * nx * nx * q, s * b, -s * nx; vx, vy, vz = b, s + ny * ny * q, -ny; acc = 0.
            for j in range(len(D)):
                dx, dy, dz = D[j, 0] * ux + D[j, 1] * vx + D[j, 2] * nx, D[j, 0] * uy + D[j, 1] * vy + D[j, 2] * ny, D[j, 0] * uz + D[j, 1] * vz + D[j, 2] * nz
                x, y, z = P[i, 0] + nx * start, P[i, 1] + ny * start, P[i, 2] + nz * start; t = 0.; v = 1.
                for _ in range(26):
                    d = scene(x + dx * t, y + dy * t, z + dz * t)
                    if d < .0012: v = min(t / reach, 1.) * .35; break
                    t += max(d * .8, .003)
                    if t > reach: break
                    if y + dy * t < 0: v = ground; break
                acc += v
            o[i] = acc / len(D)
        return o
    return run


# panel gaps, measured like the skin: seen from the side (z, y)
DOOR = np.array([(.808, .730), (.956, .622), (.900, .257), (-.176, .302), (-.183, .352), (-.368, .794), (-.184, .841)])
BUMPER_F, BUMPER_R, BLADE = np.array([(2.129, .518), (1.625, .613)]), np.array([(-1.900, .528), (-1.726, .424)]), np.array([(-.767, .712), (-1.056, .618)])
CAP = B.outline([(-.743, .873), (-.685, .904), (-.537, .903), (-.467, .881), (-.537, .847), (-.670, .848)], .006)
SLIT_F, SLIT_R = np.array([(1.690, .490), (1.852, .467), (1.846, .453), (1.700, .471)]), np.array([(-1.650, .641), (-1.785, .690), (-1.780, .673), (-1.645, .621)])          # side markers
# from above (x, z)
BONNET = np.array([(0, 2.313), (.089, 2.331), (.402, 2.232), (.549, 2.179)]); FENDER = np.array([(.561, 2.103), (.614, 2.034), (.669, 1.813), (.727, 1.585), (.775, 1.360), (.803, 1.237)])
DECK = np.array([(0, -2.025), (.319, -1.979), (.487, -1.927), (.684, -1.869), (.844, -2.003)]); HAUNCH = np.array([(.684, -1.869), (.722, -1.710), (.825, -1.154), (.858, -.927)])
POST = np.array([(.722, -1.710), (.598, -1.588), (.561, -.761), (.825, -1.154)]); ROOF = np.array([(0, -.647), (.286, -.608), (.551, -.725)])
# from the front (x, y)
SEAM_F = np.array([(.776, .518), (.715, .447)])


@njit(fastmath=True)
def groove(x, y, z):
    """Distance to the nearest panel gap."""
    d = 1.
    if z > 1.2:
        if y > .50 and x < .82: d = min(d, min(pline(BONNET, x, z), pline(FENDER, x, z)))
        if y > .50 and x > .75: d = min(d, pline(BUMPER_F, z, y))
        if y < .53 and .68 < x < .81 and z > 2.0: d = min(d, pline(SEAM_F, x, y))
    if y > .78:
        if z < -.7: d = min(d, min(pline(DECK, x, z), min(pline(HAUNCH, x, z), pline(POST, x, z))))
        if y > 1.04 and z < -.5: d = min(d, pline(ROOF, x, z))
    if x > .75:
        if y < .86 and -.5 < z < 1.1: d = min(d, min(pline(DOOR, z, y), abs(poly(B.HANDLE, z, y))))
        if y > .80 and z < -.4: d = min(d, abs(poly(CAP, z, y)))
        if x > .86 and z < -.7: d = min(d, min(pline(BLADE, z, y), pline(BUMPER_R, z, y)))
    return d


@njit(fastmath=True, parallel=True)
def marks(P):
    """Gaps and side markers: 1 where the paint turns black. Edges fade over two texels, or thin lines would crawl."""
    o = np.empty(len(P))
    for i in prange(len(P)):
        x, y, z = abs(P[i, 0]), P[i, 1], P[i, 2]; g = groove(x, y, z); o[i] = max(step(.0048, .0006, g), .25 * step(.011, .002, g))
        if x > .82 and y < .72: s = min(poly(SLIT_F, z, y), poly(SLIT_R, z, y)); o[i] = max(o[i], .96 * step(.0018, -.0022, s))
    return o


# ------------------------------------------------------------------ atlas for the painted skin
AW, GAP = 2048, 6; ZL, ZH = -2.35, 2.61; S = (AW - 2 * GAP) / (ZH - ZL)
px = lambda m: int(math.ceil(m * S))
SIDE = (GAP, GAP, px(ZH - ZL), px(1.15 - .08), ZL, .08); TOP = (GAP, SIDE[1] + SIDE[3] + GAP, SIDE[2], px(1.04 + .03), ZL, -.03)
FRONT = (GAP, TOP[1] + TOP[3] + GAP, px(1.04), px(.74 - .08), -.03, .08); REAR = (FRONT[0] + FRONT[2] + GAP, FRONT[1], px(1.04), px(.90 - .12), -.03, .12); CLEAN = (REAR[0] + REAR[2] + GAP, FRONT[1], 24, 24)
AH = REAR[1] + REAR[3] + GAP; CH = (SIDE, TOP, FRONT, REAR)


def chart_px(k, P):
    u, v = ((P[:, 2], P[:, 1]), (P[:, 2], P[:, 0]), (P[:, 0], P[:, 1]), (P[:, 0], P[:, 1]))[k]; x, y, w, h, u0, v0 = CH[k]; return np.column_stack([x + (u - u0) * S, y + h - (v - v0) * S])


def charts(f, P, T):
    """Side, top, front or rear for every triangle, smoothed over the neighbours so seams stay simple."""
    C = P[T].mean(1); n = grad(f, C, .003); W = np.column_stack([n[:, 0] * 1.10, n[:, 1], n[:, 2] * 1.02, -n[:, 2] * 1.02])
    e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); q = np.tile(np.arange(len(T)), 3); o = np.lexsort((e[:, 1], e[:, 0])); e, q = e[o], q[o]; s = np.nonzero((e[1:] == e[:-1]).all(1))[0]; a, b = q[s], q[s + 1]; w = W.copy()
    for _ in range(5): acc = W.copy(); np.add.at(acc, a, w[b] * .5); np.add.at(acc, b, w[a] * .5); w = acc / 2.5
    g = w.argmax(1); own = np.take_along_axis(W, g[:, None], 1)[:, 0]; bad = own < .12; g[bad] = W[bad].argmax(1)
    y, z = C[:, 1], C[:, 2]; ledge = (g == 1) & ((y < .45) | ((z < -1.9) & (y < .60)) | ((z > 1.9) & (y < .30))); g[ledge] = np.array([0, 2, 3])[W[ledge][:, [0, 2, 3]].argmax(1)]; return g          # low ledges lie under the deck: they go to the other views


@njit(parallel=False)
def raster(V, P, N, Z, h, w, pad):
    """Position and normal for every texel a triangle covers (pad texels of overlap); where charts fold over, the outer sheet (Z) wins."""
    A = np.zeros((h, w, 6), np.float32); best = np.full((h, w), 1e9, np.float32); top = np.full((h, w), -1e9, np.float32)
    for t in range(len(V)):
        ax, ay, bx, by, cx, cy = V[t, 0, 0], V[t, 0, 1], V[t, 1, 0], V[t, 1, 1], V[t, 2, 0], V[t, 2, 1]; D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(D) < 1e-6: continue
        L = math.sqrt(max((bx - ax) ** 2 + (by - ay) ** 2, (cx - ax) ** 2 + (cy - ay) ** 2, (cx - bx) ** 2 + (cy - by) ** 2)); m = min(pad * L / abs(D), 6.)
        for j in range(max(int(min(ay, by, cy) - pad), 0), min(int(max(ay, by, cy) + pad) + 1, h)):
            for i in range(max(int(min(ax, bx, cx) - pad), 0), min(int(max(ax, bx, cx) + pad) + 1, w)):
                x, y = i + .5, j + .5; u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / D; v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / D; q = 1 - u - v; o = max(-min(u, v, q), 0.)
                d = u * Z[t, 0] + v * Z[t, 1] + q * Z[t, 2]
                if o > m or (o > 0 and o >= best[j, i]) or (o <= 0 and best[j, i] <= 0 and d <= top[j, i]): continue
                best[j, i] = o; top[j, i] = d; u, v, q = max(u, 0.), max(v, 0.), max(q, 0.); k = u + v + q; u /= k; v /= k; q /= k
                for c in range(3): A[j, i, c] = u * P[t, 0, c] + v * P[t, 1, c] + q * P[t, 2, c]; A[j, i, 3 + c] = u * N[t, 0, c] + v * N[t, 1, c] + q * N[t, 2, c]
    return A, best < 1e8


def grow(img, ok, n=6):
    """Bleed texels outwards so mip levels never meet the background."""
    img, ok = img.copy(), ok.copy()
    for _ in range(n):
        acc = np.zeros_like(img); cnt = np.zeros(ok.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)): q = np.roll(ok, (dy, dx), (0, 1)); acc += np.roll(img, (dy, dx), (0, 1)) * q[..., None]; cnt += q
        new = ~ok & (cnt > 0); img[new] = acc[new] / cnt[new][:, None]; ok |= new
    return img


# ------------------------------------------------------------------ assembling
def ready(name, reach=.006, angle=16., turns=5):
    fn, lo, hi, h, tris, half = PARTS[name]; f = many(fn); P = settle(f, MESH[name + '/p'].astype(float), half, turns); P, T = tidy(P, MESH[name + '/t']); return f, P, T


def boxed(P, N, T, scale):
    """Weave coordinates by box projection, 0..1 over `scale` metres."""
    n = np.abs(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])); ax = n.argmax(1); key = T * 3 + ax[:, None]; u, i = np.unique(key, return_inverse=True); v, a = u // 3, u % 3; p = P[v]
    uv = np.where((a == 0)[:, None], p[:, [2, 1]], np.where((a == 1)[:, None], p[:, [2, 0]], p[:, [0, 1]])); return p, N[v], i.reshape(-1, 3), (uv + [2.40, 0]) / scale


def ears(q):
    """Triangles of a simple outline (counter-clockwise)."""
    ids, out = list(range(len(q))), []; area = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    while len(ids) > 3:
        best = None
        for k in range(len(ids)):
            a, b, c = ids[k - 1], ids[k], ids[(k + 1) % len(ids)]; s = area(q[a], q[b], q[c])
            if s <= 1e-12 or any(min(area(q[a], q[b], q[m]), area(q[b], q[c], q[m]), area(q[c], q[a], q[m])) > -1e-12 for m in ids if m not in (a, b, c)): continue
            e = np.array([q[a] - q[b], q[b] - q[c], q[c] - q[a]]); v = s / (e * e).sum()
            if best is None or v > best[0]: best = (v, k)
        k = best[1] if best else 0; out.append((ids[k - 1], ids[k], ids[(k + 1) % len(ids)])); ids.pop(k)
    return np.array(out + [tuple(ids)])


def slab(q, lift, hi, lo, bevel=.0016):
    """Extrude an outline standing on the skin; lift(uv, depth) -> xyz."""
    q = np.asarray(q, float); x, y = q[:, 0], q[:, 1]; q = q if (x * np.roll(y, -1) - np.roll(x, -1) * y).sum() > 0 else q[::-1]; q = np.vstack([a + (b - a) * np.linspace(0, 1, max(1, int(np.ceil(np.linalg.norm(b - a) / .02))), endpoint=False)[:, None] for a, b in zip(q, np.roll(q, -1, 0))])
    e1, e2 = q - np.roll(q, 1, 0), np.roll(q, -1, 0) - q; n1, n2 = [np.column_stack([e[:, 1], -e[:, 0]]) / np.linalg.norm(e, axis=1, keepdims=True) for e in (e1, e2)]; m = n1 + n2; m /= np.maximum((m * n1).sum(1, keepdims=True), .3); inner = q - m * bevel
    top, rim_, low = lift(inner, hi), lift(q, hi - bevel), lift(q, lo); k = len(q); T = ears(inner); flat = lift(inner, hi + .001) - top; flat /= np.linalg.norm(flat, axis=1, keepdims=True); P, N, I_ = [top], [flat], [T]; c = k
    away = lift(q + e2 / 2 + n2 * .002, hi) - lift(q + e2 / 2, hi)
    for i in range(k):
        j = (i + 1) % k
        for A, B_ in ((top, rim_), (rim_, low)):
            v = np.array([A[i], B_[i], B_[j], A[j]]); n = np.cross(v[1] - v[0], v[2] - v[0]); n /= max(np.linalg.norm(n), 1e-12); n = -n if n @ away[i] < 0 else n; P.append(v); N.append(np.tile(n, (4, 1))); I_.append(np.array([(0, 1, 2), (0, 2, 3)]) + c); c += 4
    P, N, T = np.vstack(P), np.vstack(N), np.vstack(I_); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); w = (f * N[T].mean(1)).sum(1) < 0; T[w] = T[w][:, ::-1]
    return P, N, T


def solve(fn, lo, hi):
    """Root of fn(t) between lo and hi, element by element (fn grows with t)."""
    for _ in range(40): m = (lo + hi) / 2; v = fn(m) < 0; lo = np.where(v, m, lo); hi = np.where(v, hi, m)
    return (lo + hi) / 2


def guides(skin):
    def up(q, d): return np.column_stack([q[:, 0], solve(lambda y: skin(np.column_stack([q[:, 0], y, q[:, 1]])) - d, np.full(len(q), .40), np.full(len(q), .80)), q[:, 1]])
    def aft(q, d): return np.column_stack([q[:, 0], q[:, 1], many(njit(fastmath=True)(lambda x, y, z: B.tail_z(x, y)))(np.column_stack([q, q[:, :1]])) - d])
    return [slab(B.GUIDE, up, -.012, -.034)], [slab(np.asarray(B.YT0) + c, aft, -.010, -.040) for c in B.YAT]


def projectors(skin):
    """One big lens between the arms of the light guide and a cluster of small ones beside it, all in chromed cups."""
    eyes, rings = [], []
    for x, z, r, n in ((.716, 1.995, .0385, 32),) + tuple((x, z, .0100, 12) for x, z in ((.575, 2.122), (.599, 2.088), (.612, 2.116), (.584, 2.156), (.628, 2.146), (.604, 2.180))):
        y = solve(lambda y: skin(np.array([[x, y[0], z]])), np.array([.40]), np.array([.80]))[0]; c = np.array([x, y, z]); up_ = grad(skin, c[None])[0]; a = up_ * .55 + np.array([.10, .16, .60]); a /= np.linalg.norm(a); c = c - up_ * (.0100 + r * math.sqrt(1 - (a @ up_) ** 2)) + a * .0105; u = np.cross(a, (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(a, u)
        k = min(1., r / .0235); deep = -.034 if n > 20 else -.022; cup = [(r, deep), (r, -.0105), (r - .0012 * k, -.0092), (r - .0032 * k, -.0092), (r - .0046 * k, -.0110), (r - .0060 * k, -.0105 - .0135 * k)]; h0 = cup[-1][1]; w = r - .0058 * k; dome = [(w, h0)] + [(w * math.cos(t), h0 + (.52 if n > 20 else .8) * w * math.sin(t)) for t in np.linspace(.25, math.pi / 2, 7 if n > 20 else 3)]
        for prof, to in ((cup, rings), (dome, eyes)):
            t = np.arange(n) * 2 * np.pi / n; d = np.cos(t)[:, None] * u + np.sin(t)[:, None] * v; P, N, T = [], [], []; q = np.array(prof); s = np.gradient(q, axis=0); m = len(q)
            for (rr, h), (dr, dh) in zip(q, s): P.append(c + d * rr + a * h); nn = d * dh - a * dr; N.append(nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9))
            for i in range(m - 1):
                for k in range(n): k2 = (k + 1) % n; T += [(i * n + k, i * n + k2, (i + 1) * n + k2), (i * n + k, (i + 1) * n + k2, (i + 1) * n + k)]
            P, N, T = np.vstack(P), np.vstack(N), np.array(T); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); ok = np.linalg.norm(f, axis=1) > 1e-12; T, f = T[ok], f[ok]; w = (f * N[T].mean(1)).sum(1) < 0; T[w] = T[w][:, ::-1]; to.append((P, N, T))
    join = lambda L: (np.vstack([q[0] for q in L]), np.vstack([q[1] for q in L]), np.vstack([q[2] + sum(len(r[0]) for r in L[:i]) for i, q in enumerate(L)])); return join(eyes), join(rings)


def lathe(prof, n, crease=28.):
    """Revolve (a, r) points around the wheel axle; corners sharper than `crease` keep their edge."""
    q = np.asarray(prof, float); d = np.diff(q, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); nn = np.column_stack([d[:, 1], -d[:, 0]]); m = len(q); one = [nn[0]] + [nn[k - 1] + nn[k] for k in range(1, m - 1)] + [nn[-1]]; hard = [False] + [nn[k - 1] @ nn[k] < math.cos(math.radians(crease)) for k in range(1, m - 1)] + [False]
    t = np.arange(n) * 2 * np.pi / n; c, s = np.cos(t), np.sin(t); P, N, T = [], [], []; b = 0
    for k in range(m - 1):
        for j, e in ((k, one[k] if not hard[k] else nn[k]), (k + 1, one[k + 1] if not hard[k + 1] else nn[k])):
            e = np.asarray(e) / np.linalg.norm(e); P.append(np.column_stack([np.full(n, q[j, 0]), q[j, 1] * c, q[j, 1] * s])); N.append(np.column_stack([np.full(n, e[0]), e[1] * c, e[1] * s]))
        i = np.arange(n); i2 = (i + 1) % n; T.append(np.vstack([np.column_stack([b + i, b + n + i, b + n + i2]), np.column_stack([b + i, b + n + i2, b + i2])])); b += 2 * n
    P, N, T = np.vstack(P), np.vstack(N), np.vstack(T); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); w = (f * N[T].mean(1)).sum(1) < 0; T[w] = T[w][:, ::-1]; return P, N, T


def tyre(R=W.RT, r=W.RR, w=2 * W.HALF):
    """Outline of the rubber around the wheel centre."""
    h = w / 2; out = [(h - .012, r - .004), (h - .003, r + .003), (h + .0005, r + .010), (h + .0005, r + .013), (h - .003, r + .017), (h, R * .885), (h - .001, R * .925), (h - .006, R * .962), (h - .016, R * .985), (h - .034, R * .9975), (h - .046, R)]
    cut_ = lambda g: [(g + .0065, R), (g + .0050, R - .0075), (g - .0050, R - .0075), (g - .0065, R)]; tread = cut_(w * .245) + cut_(0) + cut_(-w * .245); return out + tread + [(-a, b) for a, b in out[::-1]]


def calm(P, N, a, reach=.07):
    """Average a per-vertex shade over the neighbours that face the same way."""
    from scipy.spatial import cKDTree
    q = np.hstack([P, N * reach * 1.4]); near = cKDTree(q).query_ball_point(q, reach); return np.array([a[k].mean() for k in near])


def joined(name, L): return dict(name=name, p=np.vstack([q[0] for q in L]), n=np.vstack([q[1] for q in L]), i=np.vstack([q[2] + sum(len(r[0]) for r in L[:k]) for k, q in enumerate(L)]))


class Heap:
    def __init__(s): s.p, s.n, s.i, s.c, s.b, s.k = [], [], [], [], [], 0
    def add(s, P, N, T, colour, pbr, shade=None):
        c = np.broadcast_to(np.asarray(colour, float), (len(P), 3)).copy(); a = np.ones(len(P)) if shade is None else np.clip(shade, 0, 1); s.p.append(P); s.n.append(N); s.i.append(T + s.k); s.c.append(c * a[:, None] ** .6); s.b.append(np.column_stack([np.broadcast_to(np.asarray(pbr, float), (len(P), 2)), 1 - a])); s.k += len(P)          # pbr: roughness, metal, hidden share of the sky
    def done(s, name): return dict(name=name, p=np.concatenate(s.p), n=np.concatenate(s.n), i=np.concatenate(s.i), color=np.concatenate(s.c), pbr=np.concatenate(s.b), fine=True)


def twin(P, N, T): m = np.array([-1., 1, 1]); return np.vstack([P, P * m]), np.vstack([N, N * m]), np.vstack([T, T[:, ::-1] + len(P)])


if __name__ == '__main__':
    from PIL import Image
    from pack import write_glb
    from paths import SITE
    from decal import sheet, PLATE, BADGE, DECAL
    MESH = np.load(sys.argv[1]); t0 = time.time(); tick = lambda *a: print(*a, round(time.time() - t0, 1), 's', flush=True); D = fan(72); outside = sky(solid); inroom = sky(within, .9, .006, .4); out = []

    # ---- the skin: settled, cut along every edge and border, labelled
    f, P, T = ready('body')
    crease = many(njit(fastmath=True)(lambda x, y, z: B.shell(x, y, z) + B.openings(x, y, z, B.shell(x, y, z)))); lip = lambda q: crease(q) + .005
    black = many(njit(fastmath=True)(lambda x, y, z: B.glazing(x, y, z)[0])); glass = many(njit(fastmath=True)(lambda x, y, z: B.glazing(x, y, z)[1])); floor = many(njit(fastmath=True)(lambda x, y, z: B.grille(x, y, z)))
    held = None; below = many(B.lower); spine = lambda L: (lambda q: np.maximum(q[:, 2] - np.interp(q[:, 1], L[:, 1], L[:, 0]), np.maximum(-black(q), .60 - q[:, 0])))
    for g, snap in ((crease, .0035), (lip, .0020), (black, .0030), (spine(B.POSTS[0]), .0050), (spine(B.POSTS[1]), .0050), (glass, .0030), (below, .0030), (floor, .0035)): P, T, held = cut(P, T, g, f, snap, held); tick('cut', len(T))
    sill = many(njit(fastmath=True)(lambda x, y, z: y - B.tab(B.FLOOR, z) - .012)); P, T, held = cut(P, T, sill, f, .0030, held); P, T = tidy(P, T)
    P, N, T, src = corner_normals(f, P, T); C = P[T].mean(1); C -= np.clip(f(C), -.004, .004)[:, None] * grad(f, C); kind = many(B.region)(C).astype(int); tick('skin', len(T), 'tris', len(P), 'verts', {k: int((kind == v).sum()) for k, v in dict(paint=0, black=1, glass=3, mesh=4).items()})
    # nobody sees the inner end of the wheel wells or the belly
    kind[(sill(C) < 0) & (kind == 0)] = 1

    p, n, i = pick(P, N, T, kind == 0); g = charts(f, p, i); key = i * 4 + g[:, None]; u, j = np.unique(key, return_inverse=True); j = j.reshape(-1, 3); v, k = u // 4, u % 4; p, n = p[v], n[v]; q = np.zeros((len(p), 2))
    for c in range(4): m = k == c; q[m] = chart_px(c, p[m])
    out_ = np.choose(k, [p[:, 0], p[:, 1], p[:, 2], -p[:, 2]])[j]; A, ok = raster(q[j], p[j], n[j], out_, AH, AW, 1.6); t = A[ok].astype(float); xyz = t[:, :3]; xyz -= np.clip(f(xyz), -.003, .003)[:, None] * grad(f, xyz); m = marks(xyz); tick('texels', len(xyz))
    A2, ok2 = raster(q[j] / 2, p[j], n[j], out_, (AH + 1) // 2, AW // 2, 1.6); t = A2[ok2].astype(float); w = t[:, :3]; g3 = grad(f, w); w -= np.clip(f(w), -.003, .003)[:, None] * g3; ao = np.zeros(ok2.shape + (1,), np.float32); ao[ok2, 0] = outside(w, g3, D); ao = grow(ao, ok2); tick('sky')
    tex = np.zeros((AH, AW, 1), np.float32); tex[ok, 0] = m; tex = grow(tex, ok)[..., 0]; ao = np.clip(np.asarray(Image.fromarray(ao[..., 0]).resize((AW, (AH + 1) // 2 * 2), Image.BICUBIC))[:AH], 0, 1); x, y, w_, h_ = CLEAN; ao[y - 3:y + h_ + 3, x - 3:x + w_ + 3] = 1
    # upper half: open sky; falling to black in the gaps
    Image.fromarray(((.5 + .5 * ao) * (1 - np.clip(tex, 0, 1)) * 255 + .5).astype(np.uint8)).convert('RGB').save(SITE + 'textures/supercar_m.webp', quality=93, method=6); uv = np.column_stack([q[:, 0] / AW, 1 - q[:, 1] / AH]); out.append(dict(name='paint_h', p=p, n=n, i=j, uv=uv, fine=True))

    trim = Heap(); BK, SAT = (.020, .021, .024), (.52, .0); p, n, i = pick(P, N, T, kind == 1); trim.add(p, n, i, BK, SAT, outside(p, n, D))
    p, n, i = pick(P, N, T, kind == 3); out.append(dict(name='glass_h', p=p, n=n, i=i, fine=True))
    p, n, i = pick(P, N, T, kind == 4); a = outside(p, n, D); p2, n2, i2, uv = boxed(p, n, i, 5.); out.append(dict(name='mesh_h', p=p2, n=n2, i=i2, uv=uv)); tick('regions')

    # ---- bolt-on parts
    f, P, T = ready('lens'); lamp = many(njit(fastmath=True)(lambda x, y, z: .003 - max(poly(B.LAMP, x, z), -B.socket(x, y, z) - .060))); P, T, _ = cut(P, T, lamp, f); C = P[T].mean(1); T = T[(lamp(C) > 0) & (np.abs(f(C)) < .002) & (grad(f, C)[:, 1] > .2)]; P, T = tidy(P, T); P, N, T, _ = corner_normals(f, P, T); out.append(dict(name='lens_h', p=P, n=N, i=T, fine=True))
    weave = [[], [], [], []]; base = 0
    for nm in ('splitter', 'skirt', 'diffuser', 'wing', 'arm', 'slats'):
        f, P, T = ready(nm); P, N, T, _ = corner_normals(f, P, T, 24., .004); p, n, i, uv = boxed(P, N, T, 5.); a = calm(p, n, outside(p, n, D)); weave[0].append(p); weave[1].append(n); weave[2].append(i + base); weave[3].append(np.column_stack([uv, a])); base += len(p)
    w = np.concatenate(weave[3]); out.append(dict(name='carbon_h', p=np.concatenate(weave[0]), n=np.concatenate(weave[1]), i=np.concatenate(weave[2]), uv=w[:, :2], color=np.repeat(np.clip(w[:, 2:3], .08, 1) ** .7, 3, 1), fine=True))
    f, P, T = ready('mirror', turns=8); fold = many(B.fold); case = many(njit(fastmath=True)(lambda x, y, z: B.mirror_case(x, y, z) + .0085)); P, T, held = cut(P, T, fold, f, .0025); P, T, held = cut(P, T, case, f, .0020, held); P, T = tidy(P, T); P, N, T, _ = corner_normals(f, P, T, 20., .004)
    C = P[T].mean(1); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True); rear = fn[:, 2] < -.7; back = rear & (case(C) < 0); low = ((fold(C) < 0) | rear) & ~back
    p, n, i = pick(P, N, T, ~back & ~low); x, y, w_, h_ = CLEAN; out.append(dict(name='mirror_h', p=p, n=n, i=i, uv=np.tile([(x + w_ / 2) / AW, 1 - (y + h_ / 2) / AH], (len(p), 1)), fine=True))
    p, n, i = pick(P, N, T, low); trim.add(p, n, i, BK, (.30, .0), outside(p, n, D)); p, n, i = pick(P, N, T, back); trim.add(p, n, i, (.55, .60, .66), (.04, 1.)); f, P, T = ready('wiper'); P, N, T, _ = corner_normals(f, P, T, 24., .003); trim.add(P, N, T, BK, (.46, .0), outside(P, N, D))
    skin = many(B.shell); eyes, rings = projectors(skin); trim.add(*rings, (.62, .64, .68), (.14, 1.))
    f, P, T = ready('exhaust'); end = many(njit(fastmath=True)(lambda x, y, z: z + 2.212 + .90 * abs(y - .313) - .007)); P, T, _ = cut(P, T, end, f, .0020); P, N, T, _ = corner_normals(f, P, T, 20., .004); C = P[T].mean(1); v = np.abs(C[:, 1] - .313); r = np.maximum((np.abs(C[:, 0]) - .200) * .634 + v * .773, v - .041); bright = (end(C) < 0) & (r > -.0050)
    for m, col, pbr in ((bright, (.52, .53, .55), (.20, 1.)), (~bright & (r < -.0035), (.016, .016, .018), (.60, .3)), (~bright & (r >= -.0035), (.050, .051, .055), (.42, .5))): p, n, i = pick(P, N, T, m); trim.add(p, n, i, col, pbr, outside(p, n, D))          # bright lip, sooty throat, dark sleeve
    out.append(trim.done('trim_h'))
    w, r = guides(skin); out.append(joined('white_h', w)); out.append(dict(name='eye_h', p=eyes[0], n=eyes[1], i=eyes[2], fine=True)); out.append(joined('red_h', r))
    tick('parts')

    # ---- inside
    room = Heap(); hide, stitch = (.030, .031, .036), (.045, .046, .052)
    f, P, T = ready('tub'); pane = lambda q: glass(q + grad(f, q) * .026) + .002; P, T, _ = cut(P, T, pane, f, .004); P, N, T, _ = corner_normals(f, P, T, 24.); P, N, T = pick(P, N, T, pane(P[T].mean(1)) < 0); P, N, T = twin(P, -N, T[:, ::-1]); room.add(P - [0, 0, AFT], N, T, hide, (.92, 0), inroom(P - [0, I.UP, I.FWD + AFT], N, D))
    for nm, col, pbr in (('seats', stitch, (.86, 0)), ('dash', hide, (.80, 0)), ('steer', (.028, .029, .033), (.62, 0)), ('torso', (.86, .88, .91), (.80, 0)), ('arms', (.86, .88, .91), (.80, 0)), ('hands', (.030, .030, .034), (.55, 0)), ('legs', (.050, .070, .130), (.85, 0)), ('helmet', (.86, .87, .89), (.16, 0)), ('visor', (.016, .020, .030), (.05, .35))):
        f, P, T = ready(nm); P, N, T, _ = corner_normals(f, P, T, 26., .005); c = np.tile(np.asarray(col, float), (len(P), 1)); u = np.abs(P[:, 0] - I.DX)
        if nm == 'helmet': c[(u < .022) & (P[:, 1] > .86)] = (.62, .05, .06)
        if nm == 'seats': c[np.abs(np.abs(np.abs(P[:, 0]) - I.DX) - .125) < .012] = (.45, .06, .07)
        room.add(P + [0, I.UP, I.FWD], N, T, c, pbr, inroom(P, N, D))
    out.append(room.done('inside')); tick('inside')

    # ---- one forged wheel
    wheel = Heap(); P, N, T = lathe(tyre(), 64); wheel.add(P, N, T, (.030, .031, .034), (.86, 0)); f, P, T = ready('rim'); shade = many(W.paint); held = None
    for g in (W.line3, W.line1, W.line2, W.line4): P, T, held = cut(P, T, many(g), f, .0012, held)
    P, T = tidy(P, T, 2e-10); P, N, T, _ = corner_normals(f, P, T, 20., .003); C = P[T].mean(1); k = shade(C - np.clip(f(C), -.002, .002)[:, None] * grad(f, C)); ao = sky(W.rim, .25, .003, .4)
    for v, col, pbr in ((0, (.040, .042, .047), (.22, .70)), (1, (.60, .62, .66), (.18, 1.)), (2, (.20, .21, .23), (.30, .9)), (3, (.80, .58, .22), (.20, 1.))):
        p, n, i = pick(P, N, T, k == v)
        if len(i): wheel.add(p + [W.HALF - .010, 0, 0], n, i, col, pbr, ao(p, n, D))
    P, N, T = lathe([(W.HALF - .022, W.RR - .0035), (.010 - W.HALF, W.RR - .0035)], 60); wheel.add(P, -N, T[:, ::-1], (.045, .047, .052), (.42, .7)); out.append(wheel.done('wheel')); tick('wheel')

    # ---- plate and badge
    for nm, cy, (w_, h_), s, off, rect in (('plate', .600, (.470, .111), -1, .012, PLATE), ('badge', .468, (.062, .074), 1, .003, BADGE)):
        z0 = float(many(njit(fastmath=True)(lambda x, y, z: B.tail_z(x, y) if z < 0 else B.nose_z(x, y)))(np.array([[0, cy, float(s)]]))[0]); c = np.array([0, cy, z0]); n = grad(skin, c[None], .012)[0]; n[0] = 0; c = c + n * off
        r = np.array([s, 0, 0.]); up = np.cross(n, r); co = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)]) / 2; P = np.array([c + r * a * w_ + up * b * h_ for a, b in co])
        uv = np.array([((rect[0] + (a + .5) * rect[2]) / DECAL[0], 1 - (rect[1] + (.5 - b) * rect[3]) / DECAL[1]) for a, b in co]); out.append(dict(name=nm, p=P, n=np.tile(n, (4, 1)), i=[(0, 1, 2), (0, 2, 3)], uv=uv))
    sheet().save(SITE + 'textures/supercar_d.webp', quality=92, method=6)
    for m in out:          # to the middle of the car; cabin and wheel are there already
        if m['name'] not in ('inside', 'wheel'): m['p'] = m['p'] - [0, 0, AFT]
    tris, size = write_glb(SITE + 'models/supercar.glb', out); tick('glb', tris, 'tris', size // 1024, 'KB', {m['name']: len(np.asarray(m['i']).reshape(-1, 3)) for m in out})
