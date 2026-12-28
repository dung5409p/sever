"""Vẽ tam giác lên ảnh trải, dò tia tính độ che khuất."""
import numpy as np
from numba import njit, prange

@njit(cache=True)
def spread(tri, val, size):
    """tri (T,3,2) điểm ảnh, val (T,3,C): ảnh giá trị nội suy + mặt nạ."""
    H, W = size; C = val.shape[2]; out = np.zeros((H, W, C), np.float32); hit = np.zeros((H, W), np.uint8); far = np.full((H, W), 1e9, np.float32)
    for t in range(len(tri)):
        a, b, c = tri[t]; den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9: continue
        x0 = max(0, int(np.floor(min(a[0], b[0], c[0]) - 1.5))); x1 = min(W - 1, int(np.ceil(max(a[0], b[0], c[0]) + 1.5))); y0 = max(0, int(np.floor(min(a[1], b[1], c[1]) - 1.5))); y1 = min(H - 1, int(np.ceil(max(a[1], b[1], c[1]) + 1.5)))
        la = np.sqrt((b[0] - c[0]) ** 2 + (b[1] - c[1]) ** 2); lb = np.sqrt((a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2); lc = np.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2); D = abs(den)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + .5, y + .5; u = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den; v = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den; w = 1 - u - v
                e = max(-u * D / max(la, 1e-6), -v * D / max(lb, 1e-6), -w * D / max(lc, 1e-6), 0.)        # cách mép tam giác bao nhiêu điểm ảnh
                if e > 1.2 or e >= far[y, x]: continue
                far[y, x] = e; hit[y, x] = 1
                for k in range(C): out[y, x, k] = u * val[t, 0, k] + v * val[t, 1, k] + w * val[t, 2, k]
    return out, hit

def sample(img, uv):
    """Lấy màu song tuyến; uv gốc dưới trái."""
    H, W = img.shape[:2]; x = np.clip(uv[..., 0] * W - .5, 0, W - 1.001); y = np.clip((1 - uv[..., 1]) * H - .5, 0, H - 1.001); i, j = x.astype(int), y.astype(int); a, b = (x - i)[..., None], (y - j)[..., None]
    return (img[j, i] * (1 - a) + img[j, i + 1] * a) * (1 - b) + (img[j + 1, i] * (1 - a) + img[j + 1, i + 1] * a) * b

@njit(parallel=True, fastmath=True, cache=True)
def occlusion(P, N, V, T, D, far):
    """Phần trời còn thấy từ mỗi điểm P (0..1), chỉ tính vật che trong khoảng far."""
    out = np.zeros(len(P)); lo = np.empty((len(T), 3)); hi = np.empty((len(T), 3))
    for k in range(len(T)):
        for a in range(3): lo[k, a] = min(V[T[k, 0], a], V[T[k, 1], a], V[T[k, 2], a]); hi[k, a] = max(V[T[k, 0], a], V[T[k, 1], a], V[T[k, 2], a])
    for i in prange(len(P)):
        near = np.empty(len(T), np.int64); m = 0
        for k in range(len(T)):
            q = 0.
            for a in range(3): e = max(lo[k, a] - P[i, a], P[i, a] - hi[k, a], 0.); q += e * e
            if q < far * far: near[m] = k; m += 1
        s = 0.; total = 0.
        for r in range(len(D)):
            c = D[r, 0] * N[i, 0] + D[r, 1] * N[i, 1] + D[r, 2] * N[i, 2]
            if c <= .05: continue
            total += c; best = far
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
                if h > 4e-4 and h < best: best = h
            s += c * (1 - (best / far) ** .7)
        out[i] = 1 - s / max(total, 1e-9)
    return out
_g = np.random.default_rng(5).normal(size=(200, 3)); RAYS = _g / np.linalg.norm(_g, axis=1, keepdims=True)

def normals(P, T):
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; n = np.cross(b - a, c - a); N = np.zeros_like(P)
    for i in range(3): np.add.at(N, T[:, i], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
