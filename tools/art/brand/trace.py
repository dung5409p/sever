"""Ảnh logo phẳng màu -> đường Bézier. Góc nhọn giữ nhọn, cạnh cong khớp bằng bình phương tối thiểu."""
import math
import numpy as np
from PIL import Image
from scipy import ndimage as nd

UP = 4


def regions(path, palette, box):
    """Mỗi điểm ảnh (phóng 4 lần) thuộc màu gần nhất trong bảng màu."""
    im = Image.open(path).convert('RGB').crop(box)
    im = np.asarray(im.resize((im.width * UP, im.height * UP), Image.BICUBIC), np.float32)
    d = np.stack([((im - np.array(c, np.float32)) ** 2).sum(2) for c in palette])
    return d.argmin(0)


def loops(mask):
    """Viền kín của vùng, đi dọc mép điểm ảnh; bên trong vùng luôn nằm bên trái."""
    m = np.pad(mask, 1).astype(np.int8)
    nxt = {}
    for y, x in np.argwhere(m[1:, :] != m[:-1, :]):               # mép ngang, giữa hàng y và y + 1
        a, b = ((y, x - 1), (y, x)) if m[y, x] else ((y, x), (y, x - 1))
        nxt.setdefault(a, []).append(b)
    for y, x in np.argwhere(m[:, 1:] != m[:, :-1]):
        a, b = ((y, x), (y - 1, x)) if m[y, x] else ((y - 1, x), (y, x))
        nxt.setdefault(a, []).append(b)
    out = []
    while nxt:
        start = next(iter(nxt)); p, q = [start], nxt[start].pop()
        if not nxt[start]: del nxt[start]
        while q != start:
            p.append(q); r = nxt[q].pop()
            if not nxt[q]: del nxt[q]
            q = r
        out.append(np.array(p, float)[:, ::-1] / UP)
    return out


def even(p, step=1.):
    q = np.vstack([p, p[:1]]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    t = np.linspace(0, s[-1], max(8, int(s[-1] / step)), endpoint=False)
    return np.column_stack([np.interp(t, s, q[:, k]) for k in (0, 1)])


def corners(p, reach=9, angle=32.):
    """Chỗ hướng đi đổi đột ngột."""
    n = len(p); i = np.arange(n); s = nd.gaussian_filter1d(p, 1.4, axis=0, mode='wrap')
    a, b = s - s[(i - reach) % n], s[(i + reach) % n] - s
    t = np.degrees(np.abs(np.angle(np.exp(1j * (np.arctan2(b[:, 1], b[:, 0]) - np.arctan2(a[:, 1], a[:, 0]))))))
    peak = (t > angle) & (t == nd.maximum_filter1d(t, reach * 2 + 1, mode='wrap')); k = np.nonzero(peak)[0]
    return k[np.r_[True, np.diff(k) > reach]] if len(k) else k


def line_at(p, k, side, reach=9, skip=3):
    """Đường thẳng khớp với đoạn viền ngay trước (side -1) hoặc sau góc k."""
    q = p[(k + side * np.arange(skip, skip + reach)) % len(p)]; c = q.mean(0); u = np.linalg.svd(q - c)[2][0]; return c, u


def sharpen(p, ks):
    """Góc bị khử răng cưa bo tròn: đặt lại vào giao điểm của hai cạnh."""
    p = p.copy()
    for k in ks:
        (c, u), (d, v) = line_at(p, k, -1), line_at(p, k, 1); den = u[0] * v[1] - u[1] * v[0]
        if abs(den) < .25: continue
        t = ((d[0] - c[0]) * v[1] - (d[1] - c[1]) * v[0]) / den; q = c + u * t
        if np.linalg.norm(q - p[k]) < 7:
            p[k] = q
            for s in (-1, 1):                                      # trải đều phần viền sát góc
                e = p[(k + s * 4) % len(p)].copy()
                for j in (1, 2, 3): p[(k + s * j) % len(p)] = q + (e - q) * j / 4
    return p


B = lambda t: np.stack([(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3], -1)


def bezier(q, t1, t2, tol):
    """Schneider: một cung bậc ba, chưa khít thì chia đôi ở chỗ lệch nhất."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    if len(q) < 4 or s[-1] < 2: d = np.linalg.norm(q[-1] - q[0]) / 3; return [np.array([q[0], q[0] + t1 * d, q[-1] + t2 * d, q[-1]])]
    u = s / s[-1]
    for _ in range(12):
        b = B(u); A1, A2 = b[:, 1:2] * t1, b[:, 2:3] * t2; base = (b[:, :1] + b[:, 1:2]) * q[0] + (b[:, 2:3] + b[:, 3:]) * q[-1]; r = q - base
        C = np.array([[(A1 * A1).sum(), (A1 * A2).sum()], [(A1 * A2).sum(), (A2 * A2).sum()]]); X = np.array([(A1 * r).sum(), (A2 * r).sum()])
        try: a = np.linalg.solve(C, X)
        except np.linalg.LinAlgError: a = np.zeros(2)
        if a.min() < s[-1] * .02: a = np.full(2, s[-1] / 3)
        c = np.array([q[0], q[0] + t1 * a[0], q[-1] + t2 * a[1], q[-1]]); e = b @ c - q; d1 = 3 * ((1 - u) ** 2)[:, None] * (c[1] - c[0]) + 6 * (u * (1 - u))[:, None] * (c[2] - c[1]) + 3 * (u * u)[:, None] * (c[3] - c[2])
        u = np.clip(u - (e * d1).sum(1) / np.maximum((d1 * d1).sum(1), 1e-9), 0, 1); u = np.maximum.accumulate(u)
    err = np.linalg.norm(B(u) @ c - q, axis=1); k = int(err.argmax())
    if err[k] < tol or len(q) < 10: return [c]
    k = min(max(k, 4), len(q) - 5); w = min(6, k, len(q) - 1 - k); m = q[k + w] - q[k - w]; m /= np.linalg.norm(m)
    return bezier(q[:k + 1], t1, -m, tol) + bezier(q[k:], m, t2, tol)


def curves(p, tol=.55, reach=9, angle=32.):
    p = even(p); ks = corners(p, reach, angle); smooth = nd.gaussian_filter1d(p, 2.2, axis=0, mode='wrap')
    for k in ks:                                                    # làm mượt nhưng không ăn vào góc
        i = (k + np.arange(-7, 8)) % len(p); smooth[i] = p[i]
    p = sharpen(smooth, ks); n = len(p)
    if not len(ks): ks = np.array([0]); loop = True
    else: loop = False
    out = []
    for a, b in zip(ks, np.r_[ks[1:], ks[0] + n]):
        q = p[np.arange(a, b + 1) % n]; w = min(6, len(q) - 1)
        if loop: m = p[w] - p[-w]; t1 = m / np.linalg.norm(m); t2 = -t1
        else: t1, t2 = q[w] - q[0], q[-1 - w] - q[-1]; t1, t2 = t1 / np.linalg.norm(t1), t2 / np.linalg.norm(t2)
        chord = q[-1] - q[0]; L = np.linalg.norm(chord)
        if L > 1 and np.abs((q - q[0]) @ np.array([-chord[1], chord[0]]) / L).max() < .7: out.append(np.array([q[0], q[0], q[-1], q[-1]])); continue
        out += bezier(q, t1, t2, tol)
    return out


def path(cs, scale=1., digits=1):
    f = lambda v: f'{v * scale:.{digits}f}'.rstrip('0').rstrip('.').replace('-0.', '-.') if abs(v * scale) >= .5 * 10 ** -digits else '0'
    f2 = lambda q: ' '.join(f(v) for v in q); s = 'M' + f2(cs[0][0])
    for c in cs: s += 'L' + f2(c[3]) if (c[0] == c[1]).all() and (c[2] == c[3]).all() else 'C' + ' '.join(f2(q) for q in c[1:])
    return s + 'z'
