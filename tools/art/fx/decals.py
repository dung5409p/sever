"""Vết đạn (4 kiểu) và vết cháy sém: màu + alpha, pháp tuyến."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np, scipy.ndimage as nd
from PIL import Image
from paths import SITE
def fbm(n, freq, seed, oct=5, wrap=False):
    r = np.random.default_rng(seed); out = np.zeros((n, n)); a = 1; t = 0
    for o in range(oct):
        m = int(freq * 2 ** o) + 2
        if m > n: break
        out += a * nd.zoom(r.random((m, m)) * 2 - 1, n / m, order=3, mode='nearest', grid_mode=True)[:n, :n]; t += a; a *= .55
    return out / t
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def grid(n): v = (np.arange(n) + .5) / n * 2 - 1; return np.meshgrid(v, v)
def hole(seed, n=512):
    x, y = grid(n); r0 = np.hypot(x, y); a = np.arctan2(y, x); g = np.random.default_rng(seed)
    f1, f2, f3 = fbm(n, 5, seed), fbm(n, 14, seed + 50), fbm(n, 40, seed + 90, 3)
    # Viền sứt theo mảnh: bán kính nhảy bậc theo góc
    k = g.integers(9, 13); edges = np.sort(g.uniform(-np.pi, np.pi, k)); lens = g.uniform(.72, 1.22, k); idx = (np.searchsorted(edges, a) - 1) % k
    nxt = (idx + 1) % k; span = (edges[nxt] - edges[idx]) % (2 * np.pi); tt = ((a - edges[idx]) % (2 * np.pi)) / span
    rim = (lens[idx] * (1 - tt) + lens[nxt] * tt) * .40 * (1 + .22 * f1); r = r0 * (1 + .10 * f2)
    crater = 1 - ss(rim - .05, rim + .02, r); core = 1 - ss(.085, .135, r0 * (1 + .25 * f1))
    H = -crater * (.42 + .58 * np.clip(1 - r / np.maximum(rim, .05), 0, 1)) - core * .9 + (.10 * f2 + .06 * f3) * crater
    # Vài vết nứt toả ra
    crack = np.zeros((n, n))
    for _ in range(g.integers(4, 7)):
        th = g.uniform(-np.pi, np.pi); L = g.uniform(.55, .92); wob = .16 * np.interp(r0, np.linspace(0, 1.42, 12), np.cumsum(g.normal(0, .35, 12))); da = np.angle(np.exp(1j * (a - th - wob)))
        w = .016 * np.clip(1 - r0 / L, 0, 1) + .002; crack = np.maximum(crack, (np.abs(da) * r0 < w) * (np.cos(da) > 0) * (r0 < L) * (r0 > .12))
    crack = nd.gaussian_filter(crack.astype(float), 1.1); H -= crack * .35
    dust = np.exp(-(r0 / .52) ** 2.4) * (.55 + .6 * f1) * (1 - ss(.75, .98, r0))
    chip = np.array([.70, .655, .60]) * (1 + .22 * f2 + .16 * f3)[..., None]; soot = np.array([.115, .105, .10])
    col = chip * (.62 + .5 * np.clip(1 + H, 0, 1))[..., None]
    col = col * (1 - (crack * .8)[..., None]) + np.array([.10, .09, .085]) * (crack * .8)[..., None]
    ring = np.exp(-((r0 - .17) / .085) ** 2) * .75; col = col * (1 - ring[..., None]) + soot * ring[..., None]
    col = col * (1 - core[..., None]) + np.array([.012, .011, .011]) * core[..., None]
    alpha = np.clip(np.maximum.reduce([crater, crack * .85, dust * .34, core]), 0, 1)
    out = 1 - crater; col = col * crater[..., None] + (np.array([.74, .70, .65]) * (1 - (crack * .9)[..., None]) + .05 * (crack * .9)[..., None]) * out[..., None]
    return col, alpha, H
def scorch(seed, n=512):
    x, y = grid(n); r = np.hypot(x, y); a = np.arctan2(y, x); f1, f2, f3 = fbm(n, 4, seed), fbm(n, 12, seed + 5), fbm(n, 60, seed + 9, 3)
    rv = nd.gaussian_filter1d(np.random.default_rng(seed).random(90), .8, mode='wrap'); ray = np.interp(a, np.linspace(-np.pi, np.pi, 91), np.append(rv, rv[0])); reach = .62 + .44 * ray + .16 * f1
    soot = (1 - ss(.10, 1, r / reach)) ** .80 * (.95 + .30 * f2 + .16 * f3); soot *= 1 - ss(.80, .99, r)
    ash = np.exp(-((r - .16) / .12) ** 2) * (.35 + .5 * f2); col = np.array([.030, .027, .025]) + np.clip(ash, 0, 1)[..., None] * np.array([.10, .095, .09])
    H = -np.exp(-(r / .20) ** 2) * .35 + .08 * f3 * np.exp(-(r / .5) ** 2)
    return col, np.clip(soot * 1.12, 0, .97), H
def normal(H, k):
    gy, gx = np.gradient(nd.gaussian_filter(H, .8)); n = np.stack([-gx * k, gy * k, np.ones_like(H)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
C = np.zeros((512, 1024, 3)); A = np.zeros((512, 1024)); Nm = np.zeros((512, 1024, 3)); Nm[..., 2] = 1
c, al, H = scorch(4); C[:, :512], A[:, :512], Nm[:, :512] = c, al, normal(H, 14)
half = lambda q: q.reshape(256, 2, 256, 2, -1).mean((1, 3)).squeeze()
for i, sd in enumerate((11, 23, 37, 58)):
    c, al, H = hole(sd); Y, X = (i // 2) * 256, 512 + (i % 2) * 256
    w = al[..., None] + 1e-3; C[Y:Y + 256, X:X + 256] = half(c * w) / half(w)[..., None]; A[Y:Y + 256, X:X + 256] = half(al); Nm[Y:Y + 256, X:X + 256] = normal(half(H), 16)
img = np.dstack([srgb(np.clip(C, 0, 1)), A]); Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(SITE + 'textures/fx_decals.webp', quality=88, method=6, exact=True)
Image.fromarray(((Nm * .5 + .5) * 255 + .5).astype('u1')).save(SITE + 'textures/fx_decals_normal.webp', quality=90, method=6)
