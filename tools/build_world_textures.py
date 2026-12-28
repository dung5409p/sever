#!/usr/bin/env python3
"""
Sinh texture PBR cho thế giới quanh trường: đá mài, gạch men, vữa trắng, gỗ véc-ni,
vỏ cây, tôn sóng, gạch vỉa hè và atlas tán lá (màu + alpha + normal từng chiếc lá).

    py -3.12 tools/build_world_textures.py            # tất cả
    py -3.12 tools/build_world_textures.py flora bark  # chỉ vài bộ
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "site" / "assets" / "textures"


# --------------------------------------------------------------------------- nền
def noise(n, fy, fx, seed):
    """Nhiễu giá trị tuần hoàn n×n, tần số nguyên nên ghép mép liền khít."""
    g = np.random.default_rng(seed).random((max(1, fy), max(1, fx)), dtype=np.float32)
    fy, fx = g.shape
    y = np.arange(n, dtype=np.float32) * fy / n
    x = np.arange(n, dtype=np.float32) * fx / n
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    ty, tx = y - y0, x - x0
    ty, tx = (t * t * t * (t * (t * 6 - 15) + 10) for t in (ty, tx))
    y0 %= fy; x0 %= fx
    y1, x1 = (y0 + 1) % fy, (x0 + 1) % fx
    a = g[np.ix_(y0, x0)] * (1 - tx) + g[np.ix_(y0, x1)] * tx
    b = g[np.ix_(y1, x0)] * (1 - tx) + g[np.ix_(y1, x1)] * tx
    return a * (1 - ty[:, None]) + b * ty[:, None]


def fbm(n, fy, fx, octaves=5, seed=1, gain=0.5):
    s, amp, tot = np.zeros((n, n), np.float32), 1.0, 0.0
    for i in range(octaves):
        s += noise(n, fy << i, fx << i, seed + i * 97) * amp
        tot += amp
        amp *= gain
    s /= tot
    return (s - s.min()) / (s.max() - s.min() + 1e-6)


def voronoi(n, cells, seed):
    """Trả về (F1, F2, id ô) theo đơn vị ô, tuần hoàn."""
    rng = np.random.default_rng(seed)
    pts = rng.random((cells, cells, 2), dtype=np.float32)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) * cells / n
    cy, cx = y.astype(int), x.astype(int)
    f1 = np.full((n, n), 9.0, np.float32); f2 = f1.copy(); idx = np.zeros((n, n), np.int32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            gy, gx = cy + dy, cx + dx
            p = pts[gy % cells, gx % cells]
            d = np.hypot(gy + p[..., 0] - y, gx + p[..., 1] - x)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            idx = np.where(near, (gy % cells) * cells + gx % cells, idx)
            f1 = np.where(near, d, f1)
    return f1, f2, idx


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hexc(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float32) / 255


def lerp(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def normal_of(h, k):
    dx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    nrm = np.dstack([dx, dy, np.ones_like(h)])
    return nrm / np.linalg.norm(nrm, axis=2, keepdims=True) * 0.5 + 0.5


def save(name, arr, q=86):
    a = np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8)
    p = OUT / f"{name}.webp"
    Image.fromarray(a).save(p, "WEBP", quality=q, method=6)
    print(f"{p.name:34s}{a.shape[1]}x{a.shape[0]} {p.stat().st_size // 1024} KB")


def save_set(name, col, h, rough, bump, q=86):
    save(f"{name}_albedo", col, q)
    save(f"{name}_normal", normal_of(h, bump), 84)
    save(f"{name}_roughness", np.repeat(rough[..., None], 3, 2), 78)


# ------------------------------------------------------------------ mặt vật liệu
def terrazzo(n=1024):
    """Đá mài granitô: hạt đá lẫn trong xi măng, mặt mài bóng."""
    base = lerp(hexc(0xD2CBBC), hexc(0xBDB5A5), fbm(n, 3, 3, 5, 11))
    h = np.full((n, n), 0.5, np.float32)
    pal = np.array([hexc(c) for c in (0x8D8778, 0xEFEADF, 0x5E5A52, 0xB3805F, 0xA79F8F, 0x7C6A58, 0xF6F2E8)])
    for cells, r, seed in ((26, 0.34, 3), (54, 0.36, 7), (110, 0.38, 19)):
        f1, f2, idx = voronoi(n, cells, seed)
        rng = np.random.default_rng(seed + 5)
        pick = rng.integers(0, len(pal), cells * cells)
        keep = rng.random(cells * cells) < 0.72
        size = r * (0.55 + rng.random(cells * cells) * 0.6)
        m = step(0.05, 0.0, f1 - size[idx]) * step(0.02, 0.12, f2 - f1) * keep[idx]
        base = lerp(base, pal[pick][idx] * (0.92 + noise(n, 64, 64, seed)[..., None] * 0.16), m * 0.62)
    wear = fbm(n, 4, 4, 4, 41)
    base *= (0.93 + 0.10 * wear)[..., None]
    save_set("terrazzo", base, h + noise(n, 256, 256, 9) * 0.05, 0.30 + 0.22 * wear, 0.5)


def tiles(n=1024, k=4):
    """Gạch men lát lớp học, 4×4 viên, ron xi măng."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) * k / n
    fy, fx = y % 1, x % 1
    edge = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy))
    ids = y.astype(int) * k + x.astype(int)
    tone = np.random.default_rng(5).random(k * k)[ids]
    vein = np.abs(fbm(n, 4, 4, 5, 23) - 0.5) * 2
    col = lerp(hexc(0xE9E4D8), hexc(0xD8D1C2), np.clip(tone * 0.45 + (1 - vein) ** 6 * 0.55, 0, 1))
    grout = 1 - step(0.006, 0.013, edge)
    dirt = fbm(n, 5, 5, 5, 31)
    col = lerp(col, hexc(0x9B9384), grout * 0.85)
    col *= (0.95 + dirt * 0.07)[..., None]
    h = step(0.004, 0.022, edge) * 0.9 + tone * 0.05
    save_set("floor_tile", col, h, 0.22 + grout * 0.6 + dirt * 0.14, 2.2)


def concrete(n=1024):
    """Vữa sơn trắng ngoài trời: ố nước, rêu nhạt, hạt mịn."""
    big, mid, fine = fbm(n, 2, 2, 5, 51), fbm(n, 6, 6, 5, 53), fbm(n, 48, 48, 3, 57)
    streak = fbm(n, 3, 40, 4, 59)
    col = lerp(hexc(0xF3EFE4), hexc(0xD9D3C4), np.clip(big * 0.75 + mid * 0.25, 0, 1))
    col = lerp(col, hexc(0xA49F8D), step(0.60, 0.95, streak * 0.7 + mid * 0.3) * 0.38)
    col = lerp(col, hexc(0x8C9077), step(0.70, 0.95, mid) * 0.24)
    col *= (0.955 + fine * 0.075)[..., None]
    pits = step(0.80, 0.92, fine)
    save_set("concrete_white", col, fine * 0.7 + mid * 0.6 - pits * 0.5, 0.74 + fine * 0.2, 2.6)


def wood(n=1024):
    """Gỗ xoan véc-ni: vân dọc trục u, mắt gỗ, tom gỗ mảnh."""
    v = np.arange(n, dtype=np.float32)[:, None] / n
    warp = fbm(n, 5, 1, 4, 61) * 0.16 + fbm(n, 12, 3, 3, 67) * 0.03
    ring = 0.5 + 0.5 * np.sin((v + warp) * 2 * math.pi * 9)
    ring2 = 0.5 + 0.5 * np.sin((v + warp) * 2 * math.pi * 31)
    fiber = noise(n, 512, 6, 71) * 0.6 + noise(n, 256, 11, 73) * 0.4
    pore = step(0.80, 0.93, noise(n, 512, 34, 79))
    t = np.clip(ring ** 2.2 * 0.42 + ring2 * 0.12 + fiber * 0.42, 0, 1)
    col = lerp(hexc(0xC98A48), hexc(0x7F4620), t)
    col = lerp(col, hexc(0x4A2611), pore * 0.55)
    col *= (0.90 + fbm(n, 2, 2, 4, 83) * 0.18)[..., None]
    wear = step(0.62, 0.90, fbm(n, 7, 4, 5, 89))
    col = lerp(col, hexc(0xD9B27C), wear * 0.18)
    save_set("wood_varnish", col, fiber * 0.45 + ring * 0.2 - pore * 0.8, 0.34 + fiber * 0.12 + wear * 0.22, 1.5)


def bark(n=1024):
    """Vỏ cây: thớ nứt dọc trục v xoắn nhẹ, mảng địa y, không lộ ô lặp."""
    warp = (fbm(n, 4, 3, 4, 107) - 0.5) * 90
    x = np.arange(n, dtype=np.float32)[None, :] + warp
    xi = np.floor(x).astype(int)
    fr = (x - xi)[..., None]
    rows = np.arange(n)[:, None]
    bend = lambda z: z[rows, xi % n] * (1 - fr[..., 0]) + z[rows, (xi + 1) % n] * fr[..., 0]
    a = bend(1 - np.abs(fbm(n, 3, 15, 4, 101) * 2 - 1))
    b = bend(1 - np.abs(fbm(n, 7, 34, 4, 103) * 2 - 1))
    crack = np.clip(step(0.62, 0.98, a) + step(0.72, 1.0, b) * 0.55, 0, 1)
    fine = fbm(n, 24, 110, 3, 109)
    plate = np.clip((1 - crack) * 0.8 + fine * 0.3, 0, 1)
    col = lerp(hexc(0x2C2119), hexc(0x8F7E6B), np.clip(plate * 0.92 + fbm(n, 5, 5, 4, 111) * 0.22 - 0.12, 0, 1))
    lichen = step(0.66, 0.84, fbm(n, 6, 5, 5, 113)) * (1 - crack)
    col = lerp(col, hexc(0xA6A892), lichen * 0.40)
    save_set("bark", col, plate * 1.9 + fine * 0.4, 0.86 + fine * 0.12, 3.2)


def corrugated(n=1024, ribs=8):
    """Tôn sóng dọc trục v; màu để trung tính cho vật liệu tự nhuộm."""
    x = np.arange(n, dtype=np.float32) / n * ribs % 1
    prof = np.clip(np.sin(x * 2 * math.pi) * 1.9, -1, 1) * 0.5 + 0.5
    h = np.repeat(prof[None], n, 0)
    dirt, big = fbm(n, 2, 18, 5, 121), fbm(n, 3, 3, 5, 127)
    y = np.arange(n, dtype=np.float32)[:, None] / n
    lap = np.exp(-((y * 2 % 1 - 0.5) * 2 / 0.018) ** 2)
    grime = np.clip((1 - h) * 0.35 + step(0.45, 0.9, dirt) * 0.5 + lap * 0.5, 0, 1)
    col = lerp(np.array([0.93, 0.93, 0.93], np.float32), np.array([0.52, 0.47, 0.42], np.float32), grime * 0.75)
    rust = step(0.70, 0.84, big * 0.6 + dirt * 0.4)
    col = lerp(col, hexc(0x8A4A24), rust * 0.55)
    save_set("corrugated", col, h * 3.0 + lap * 0.4, 0.42 + grime * 0.35 + rust * 0.2, 2.2)


def sidewalk(n=1024, k=4):
    """Gạch terrazzo vỉa hè 40×40 có hoa văn múi."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) * k / n
    fy, fx = y % 1 - 0.5, x % 1 - 0.5
    edge = 0.5 - np.maximum(np.abs(fx), np.abs(fy))
    r, a = np.hypot(fx, fy), np.arctan2(fy, fx)
    petal = np.abs(r - 0.33 - 0.06 * np.cos(a * 8))
    groove = np.maximum(1 - step(0.010, 0.022, petal), 1 - step(0.010, 0.022, np.abs(edge - 0.045)))
    ids = y.astype(int) * k + x.astype(int)
    tone = np.random.default_rng(8).random(k * k)[ids]
    col = lerp(hexc(0xB5644A), hexc(0x97907F), ((y.astype(int) + x.astype(int)) % 2).astype(np.float32))
    col *= (0.86 + tone * 0.12 + noise(n, 256, 256, 131) * 0.12)[..., None]
    grout, dirt = 1 - step(0.004, 0.012, edge), fbm(n, 4, 4, 5, 137)
    col = lerp(col, hexc(0x5C564C), np.clip(grout * 0.8 + groove * 0.22 + step(0.55, 0.95, dirt) * 0.35, 0, 1))
    save_set("sidewalk", col, step(0.003, 0.02, edge) - groove * 0.35 + noise(n, 256, 256, 139) * 0.1, 0.78 + dirt * 0.18, 2.4)


# --------------------------------------------------------------------- atlas lá
class Card:
    """Khung vẽ một cụm lá: màu, alpha, normal; vẽ sau đè lên trước kèm bóng đổ."""

    def __init__(self, w, h, seed):
        self.w, self.h = w, h
        self.rng = np.random.default_rng(seed)
        self.c = np.zeros((h, w, 3), np.float32)
        self.a = np.zeros((h, w), np.float32)
        self.n = np.zeros((h, w, 3), np.float32); self.n[..., 2] = 1

    def leaf(self, x, y, ang, length, width, col, *, tip=1.0, base=0.72, bend=0.0, tilt=None, fold=0.35,
             veins=7, gloss=0.0, shade=True, rib=0.28, alpha=1.0):
        r = length * 1.05 + 6
        x0, x1 = max(0, int(x - r)), min(self.w, int(x + r) + 1)
        y0, y1 = max(0, int(y - r)), min(self.h, int(y + r) + 1)
        if x1 <= x0 or y1 <= y0:
            return
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        ca, sa = math.cos(ang), math.sin(ang)
        s = ((xx - x) * ca + (yy - y) * sa) / length
        t = (-(xx - x) * sa + (yy - y) * ca) / length - bend * s * s
        sc = np.clip(s, 1e-4, 1)
        prof = np.maximum(np.sin(math.pi * sc ** base), 0) ** tip * width / length * 0.5
        d = prof - np.abs(t)
        m = np.clip(d * length + 0.5, 0, 1) * (s > 0) * (s < 1) * alpha
        if m.max() <= 0:
            return
        k = np.clip(t / np.maximum(prof, 1e-4), -1, 1)
        if shade:
            off = max(2, int(length * 0.06))
            sh = cv2.GaussianBlur(m, (0, 0), max(1.0, length * 0.05))
            sh = np.roll(np.roll(sh, off, 0), off // 2, 1)
            self.c[y0:y1, x0:x1] *= (1 - 0.42 * sh * (1 - m))[..., None]
        col = np.asarray(col, np.float32)
        lit = 0.90 + 0.16 * sc - 0.10 * np.abs(k) + 0.10 * (k > 0) * fold
        vein = np.exp(-(k / 0.055) ** 2) * rib
        if veins:
            q = np.abs(((sc * veins - np.abs(k) * 1.1) % 1) - 0.5) * 2
            vein = np.maximum(vein, step(0.86, 1.0, q) * rib * 0.42 * (1 - np.abs(k)))
        px = col * lit[..., None]
        px = px * (1 - vein[..., None]) + np.clip(col * 1.45 + 0.05, 0, 1) * vein[..., None]
        px += gloss * (np.exp(-((k - 0.42) / 0.22) ** 2) * np.sin(math.pi * sc))[..., None]
        mm = m[..., None]
        self.c[y0:y1, x0:x1] = self.c[y0:y1, x0:x1] * (1 - mm) + px * mm
        self.a[y0:y1, x0:x1] = np.maximum(self.a[y0:y1, x0:x1], m)
        tx, ty = tilt if tilt is not None else self.rng.normal(0, 0.30, 2)
        side = np.sign(k) * fold + k * 0.25
        nx = tx - sa * side
        ny = ty + ca * side
        nl = np.sqrt(nx * nx + ny * ny + 1)
        nn = np.dstack([nx / nl, -ny / nl, 1 / nl])
        self.n[y0:y1, x0:x1] = self.n[y0:y1, x0:x1] * (1 - mm) + nn * mm

    def twig(self, p, q, w0, w1, col=0x5A432E):
        n = max(2, int(math.hypot(q[0] - p[0], q[1] - p[1]) / 1.6))
        for i in range(n):
            t = i / (n - 1)
            c = hexc(col) * (0.86 + 0.16 * math.sin(i * 0.7))
            pt = (int(p[0] + (q[0] - p[0]) * t), int(p[1] + (q[1] - p[1]) * t))
            r = max(1, int((w0 + (w1 - w0) * t) / 2))
            cv2.circle(self.c, pt, r, tuple(float(v) for v in c), -1, cv2.LINE_AA)
            cv2.circle(self.a, pt, r, 1.0, -1, cv2.LINE_AA)

    def out(self, w, h):
        rs = lambda z: cv2.resize(z, (w, h), interpolation=cv2.INTER_AREA)
        a = rs(self.a)
        c = rs(self.c * self.a[..., None]) / np.maximum(a, 1e-3)[..., None]
        nn = rs(self.n * self.a[..., None])
        # Loang màu ra vùng trong suốt để mipmap không viền đen.
        known = (a > 0.25).astype(np.uint8)
        _, lab = cv2.distanceTransformWithLabels(1 - known, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        ys, xs = np.nonzero(known)
        if len(ys):
            src = np.zeros(lab.max() + 1, np.int64)
            src[lab[ys, xs]] = ys * w + xs
            near = src[lab]
            c = np.where(known[..., None] > 0, c, c.reshape(-1, 3)[near])
            nn = np.where(known[..., None] > 0, nn, nn.reshape(-1, 3)[near])
        nn /= np.linalg.norm(nn, axis=2, keepdims=True) + 1e-6
        return np.clip(c, 0, 1), np.clip(a, 0, 1), nn


def branchy(card, *, pal, leaf_len, ratio, tip=1.0, base=0.72, twigs=9, per=9, crown=30, spread=0.95, bend=0.10,
            veins=7, gloss=0.05, reach=0.40, fold=0.35, jitter=0.10):
    """Cành con toả từ cuống giữa đáy, lá mọc so le; lớp sau tối, lớp trước sáng."""
    w, h, r = card.w, card.h, card.rng
    cx, cy = w * 0.5, h * 0.56
    card.twig((cx, h * 0.985), (cx, cy), w * 0.020, w * 0.012)
    items = []
    for i in range(twigs):
        a = -math.pi / 2 + (i / max(1, twigs - 1) - 0.5) * 2 * math.pi * 0.86 + r.normal(0, 0.10)
        L = w * reach * r.uniform(0.78, 1.04)
        ex, ey = cx + math.cos(a) * L, cy + math.sin(a) * L * 0.95
        card.twig((cx, cy + h * 0.05), (ex, ey), w * 0.010, w * 0.004)
        for k in range(per):
            t = 0.22 + 0.80 * k / per
            side = -1 if k % 2 else 1
            la = a + side * r.uniform(0.35, spread) * (1 - 0.35 * t)
            items.append((r.random() * 0.75 + t * 0.35, cx + (ex - cx) * t, cy + h * 0.05 * (1 - t) + (ey - cy) * t, la, 1 - 0.18 * t))
        items.append((1.1, ex, ey, a, 0.92))
    for _ in range(crown):
        a, d = r.uniform(0, 2 * math.pi), abs(r.normal(0, 0.15)) * w
        items.append((r.uniform(0.35, 1.25), cx + math.cos(a) * d, cy + math.sin(a) * d, a + r.normal(0, 0.8), r.uniform(0.8, 1.0)))
    items.sort(key=lambda q: q[0])
    lo, hi = items[0][0], items[-1][0]
    dark, mid, light = (hexc(c) for c in pal)
    for z, x, y, a, s in items:
        t = (z - lo) / (hi - lo)
        c = dark + (mid - dark) * min(1, t * 2) if t < 0.5 else mid + (light - mid) * (t - 0.5) * 2
        c = c * (1 + r.normal(0, jitter * 0.6)) + r.normal(0, jitter * 0.12, 3)
        L = leaf_len * w * s * r.uniform(0.82, 1.12)
        card.leaf(x, y, a, L, L * ratio * r.uniform(0.9, 1.1), np.clip(c, 0.02, 1), tip=tip, base=base,
                  bend=r.normal(0, bend), veins=veins, gloss=gloss * r.random(), fold=fold)


def feather(card, x, y, ang, length, *, col, pairs, leaflet, ratio, droop, curve=0.12, rach=0x6D7A3A, close=1.15, w0=6):
    """Lá kép lông chim (cọng + 2 hàng lá chét)."""
    r = card.rng
    pts = []
    for i in range(41):
        t = i / 40
        a = ang + curve * t
        pts.append((x + math.cos(a) * length * t, y + math.sin(a) * length * t + droop * length * t * t))
    for i in range(40):
        card.twig(pts[i], pts[i + 1], w0 * (1 - i / 44), w0 * (1 - (i + 1) / 44), rach)
    for k in range(pairs):
        t = 0.08 + 0.92 * k / pairs
        i = min(39, int(t * 40))
        px, py = pts[i]
        a = math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0])
        s = math.sin(math.pi * min(1, 0.16 + t * 0.84) ** 0.8) * 0.75 + 0.25
        for side in (-1, 1):
            L = leaflet * s * r.uniform(0.9, 1.08)
            c = np.clip(col * (0.82 + 0.36 * r.random()) * (0.92 if side > 0 else 1.05), 0, 1)
            card.leaf(px, py, a + side * close * r.uniform(0.9, 1.06), L, L * ratio, c, base=0.8, bend=side * r.uniform(0.02, 0.12),
                      veins=0, fold=0.2, shade=False, rib=0.12)


def phuong(card, flowers):
    """Phượng vĩ: tàu lá kép hai lần lông chim. Lá chét li ti, giữa các nhánh phụ có khe hở nên tán thoáng như ren."""
    w, r = card.w, card.rng
    x0, y0 = w * 0.5, w * 0.60
    card.twig((x0, w * 0.985), (x0, y0), w * 0.018, w * 0.010)
    n = 17
    fronds = []
    for i in range(n):
        a = -math.pi / 2 + (i / (n - 1) - 0.5) * 2 * math.pi * 0.80 + r.normal(0, 0.10)
        up = 0.5 - 0.5 * math.sin(a)
        fronds.append((r.random() * 0.8 + 0.3 * up, a, w * r.uniform(0.40, 0.49) * (0.86 + 0.18 * up), r.normal(0, 0.38), r.uniform(0.02, 0.14)))
    fronds.sort()
    for z, (_, a, L, curl, droop) in enumerate(fronds):
        k = z / (n - 1)
        green = lerp(hexc(0x2C5220), hexc(0x86B04A), np.array(k ** 1.2))
        pts, px, py, d = [], x0, y0, a
        for i in range(41):
            pts.append((px, py, d))
            px += math.cos(d) * L / 40; py += math.sin(d) * L / 40 + droop * L * i / 820
            d += curl / 40
        for i in range(40):
            card.twig(pts[i][:2], pts[i + 1][:2], 5.5 * (1 - i / 46), 5.5 * (1 - (i + 1) / 46), 0x7C7A3C)
        pairs = 19
        for j in range(pairs):
            t = 0.12 + 0.88 * j / (pairs - 1)
            px, py, d = pts[min(40, int(t * 40))]
            grow = math.sin(math.pi * min(1.0, 0.20 + t * 0.74)) ** 0.7
            for side in (-1, 1):
                pl = w * 0.098 * grow * r.uniform(0.92, 1.08)
                pa = d + side * (1.12 - 0.30 * t) * r.uniform(0.95, 1.05)
                hue = np.clip(green * r.uniform(0.86, 1.14) + np.array([0.05, 0.035, -0.01]) * t * k, 0, 1)
                m = max(4, int(pl / (w * 0.0082)))
                for q in range(m):
                    u = (q + 0.6) / m
                    bow = side * 0.10 * u * u * pl
                    qx, qy = px + math.cos(pa) * pl * u - math.sin(pa) * bow, py + math.sin(pa) * pl * u + math.cos(pa) * bow
                    size = 1 - 0.45 * u * u
                    for s2 in (-1, 1):
                        card.leaf(qx, qy, pa + s2 * 1.02, w * 0.0108 * size, w * 0.0062 * size, np.clip(hue * r.uniform(0.92, 1.10) * (1.05 if s2 > 0 else 0.93), 0, 1),
                                  veins=0, fold=0.12, shade=False, rib=0.0, tilt=(r.normal(0, 0.22), r.normal(0, 0.22)))
    if not flowers:
        return
    # Chùm hoa đầu cành: năm cánh đỏ cam có cuống hẹp, một cánh đốm trắng vàng, nhị dài, lác đác nụ
    blooms = []
    for _ in range(30):
        a, d = r.uniform(0, 6.283), math.sqrt(r.random()) * 0.27 * w
        blooms.append((r.random(), w * 0.5 + math.cos(a) * d, w * 0.40 + math.sin(a) * d * 0.74, r.uniform(0.82, 1.12), r.uniform(0, 6.283)))
    for _ in range(26):
        a, d = r.uniform(0, 6.283), math.sqrt(r.random()) * 0.30 * w
        card.leaf(w * 0.5 + math.cos(a) * d, w * 0.40 + math.sin(a) * d * 0.8, r.uniform(0, 6.283), w * 0.026, w * 0.015, np.clip(hexc(0xB8391C) * r.uniform(0.8, 1.2), 0, 1), base=0.9, veins=0, shade=True, rib=0.1)
    blooms.sort()
    for i, (_, fx, fy, size, turn) in enumerate(blooms):
        glow = 0.80 + 0.34 * i / len(blooms)
        for q in range(5):
            pa = turn + q * 1.2566 + r.normal(0, 0.06)
            c = np.clip(lerp(hexc(0xC91F0E), hexc(0xF4531F), np.array(r.random())) * glow, 0, 1)
            if q == 0:
                c = np.clip(lerp(c, hexc(0xF7D9A2), np.array(0.62)), 0, 1)
            card.leaf(fx, fy, pa, w * 0.046 * size, w * 0.036 * size, c, base=1.75, tip=0.8, veins=4, fold=0.30, shade=q < 2, rib=0.14, gloss=0.03)
        for q in range(6):
            pa = turn + q * 1.05 + r.normal(0, 0.2)
            tip = (fx + math.cos(pa) * w * 0.021 * size, fy + math.sin(pa) * w * 0.021 * size)
            card.twig((fx, fy), tip, 1.6, 1.2, 0xE2472A)
            cv2.circle(card.c, (int(tip[0]), int(tip[1])), 2, (0.96, 0.80, 0.34), -1, cv2.LINE_AA)


def cypress(card):
    """Tùng tháp: nhánh vảy dẹt xếp quạt, ngọn sáng hơn gốc."""
    w, r = card.w, card.rng
    dark, light = hexc(0x1F3D22), hexc(0x7C9C4E)

    def grow(x, y, a, L, depth, t0):
        n = max(4, int(L / (w * 0.013)))
        for i in range(n):
            t = i / n
            px, py = x + math.cos(a) * L * t, y + math.sin(a) * L * t
            g = min(1.0, t0 + t * (0.45 if depth else 0.7))
            c = np.clip((dark + (light - dark) * g) * r.uniform(0.86, 1.14), 0, 1)
            for side in (-1, 1):
                card.leaf(px, py, a + side * 0.42, w * 0.026, w * 0.013, c, veins=0, fold=0.3, shade=False, rib=0.0)
            if depth and i % 2 == 0 and t > 0.06:
                side = -1 if (i // 2) % 2 else 1
                grow(px, py, a + side * r.uniform(0.44, 0.66), L * 0.50 * (1 - t * 0.66), depth - 1, g * 0.7)

    for z in range(3):
        for i in range(7):
            k = (i - 3) / 3
            a = -math.pi / 2 + k * 0.98 + r.normal(0, 0.07)
            grow(w * 0.5 + r.normal(0, w * 0.02), w * (0.95 - z * 0.04), a, w * (0.80 - 0.30 * abs(k)) * r.uniform(0.86, 1.02), 2, z * 0.12)


def bougain(card, pal):
    w, r = card.w, card.rng
    branchy(card, pal=(0x24401F, 0x3F6A2C, 0x5F8C3C), leaf_len=0.13, ratio=0.62, twigs=8, per=5, crown=8)
    pts = []
    for _ in range(64):
        a, d = r.uniform(0, 6.283), math.sqrt(r.random()) * 0.38 * w
        pts.append((w * 0.5 + math.cos(a) * d, w * 0.48 + math.sin(a) * d * 0.94))
    pts.sort(key=lambda p: r.random())
    dark, light = hexc(pal[0]), hexc(pal[1])
    for i, (x, y) in enumerate(pts):
        c = dark + (light - dark) * (0.25 + 0.75 * i / len(pts))
        a0 = r.uniform(0, 6.283)
        for p in range(3):
            card.leaf(x, y, a0 + p * 2.094, w * 0.082, w * 0.066, np.clip(c * r.uniform(0.88, 1.12), 0, 1), base=0.85, veins=5,
                      fold=0.45, rib=0.16, gloss=0.03)
        cv2.circle(card.c, (int(x), int(y)), int(w * 0.006), (0.98, 0.95, 0.72), -1, cv2.LINE_AA)


def flora():
    S, CELL = 2048, 512
    atlas = np.zeros((S, S, 3), np.float32); alpha = np.zeros((S, S), np.float32)
    nrm = np.zeros((S, S, 3), np.float32); nrm[..., 2] = 1

    def put(cx, cy, card, cw=1, ch=1):
        c, a, nn = card.out(CELL * cw, CELL * ch)
        ys, xs = slice(cy * CELL, (cy + ch) * CELL), slice(cx * CELL, (cx + cw) * CELL)
        g = 5
        a[:g] = a[-g:] = 0; a[:, :g] = a[:, -g:] = 0
        atlas[ys, xs], alpha[ys, xs], nrm[ys, xs] = c, a, nn

    K = 1024
    oak = dict(pal=(0x1D3A17, 0x3E6B26, 0x79A03C), leaf_len=0.135, ratio=0.44, twigs=12, per=10, crown=44, reach=0.375)
    c = Card(K, K, 21); branchy(c, **oak); put(0, 0, c)
    c = Card(K, K, 22); branchy(c, **{**oak, "pal": (0x24421A, 0x4F7D2C, 0x93B54B), "leaf_len": 0.120}); put(1, 0, c)
    c = Card(K, K, 23); phuong(c, False); put(2, 0, c)
    c = Card(K, K, 24); phuong(c, True); put(3, 0, c)
    c = Card(K, K, 25); cypress(c); put(0, 1, c)
    c = Card(K, K, 26); cypress(c); put(1, 1, c)
    c = Card(K, K, 27); branchy(c, pal=(0x2A4B1C, 0x5E8F31, 0xA5CB55), leaf_len=0.112, ratio=0.50, twigs=13, per=10, crown=54, gloss=0.12, reach=0.37); put(2, 1, c)
    c = Card(K, K, 28); bougain(c, (0x9C1F63, 0xEE63A8)); put(3, 1, c)
    c = Card(K, K, 29); bougain(c, (0xCFC3BE, 0xFFFBF6)); put(0, 2, c)
    # Cau vua: 1 tàu lá dài nằm ngang 2 ô, cuống ở mép trái.
    c = Card(K * 2, K, 30)
    feather(c, 20, K * 0.40, 0.0, K * 1.92, col=hexc(0x4C7A35), pairs=74, leaflet=K * 0.46, ratio=0.085, droop=0.10, curve=0.02, close=1.0, w0=22)
    put(1, 2, c, 2, 1)
    c = Card(K, K, 31); branchy(c, pal=(0x2B4A20, 0x587F34, 0x9CB95B), leaf_len=0.19, ratio=0.15, tip=0.8, twigs=14, per=9, crown=20, veins=0, bend=0.05, reach=0.34); put(3, 2, c)
    # Bàng: lá to bản, xếp hoa thị.
    c = Card(K, K, 32); branchy(c, pal=(0x23411B, 0x46742B, 0x86A942), leaf_len=0.205, ratio=0.54, base=1.35, twigs=9, per=5, crown=26, gloss=0.10, reach=0.32); put(0, 3, c)
    c = Card(K, K, 33); branchy(c, pal=(0x4C4A1C, 0x9A7A2B, 0xD8A63D), leaf_len=0.15, ratio=0.46, twigs=9, per=7, crown=24, reach=0.35); put(1, 3, c)
    # Cụm cỏ lá hẹp mọc từ đáy.
    c = Card(K, K, 34)
    r = c.rng
    for i in range(150):
        x = K * (0.5 + r.normal(0, 0.15)); a = -math.pi / 2 + (x / K - 0.5) * 1.7 + r.normal(0, 0.20)
        L = K * r.uniform(0.42, 0.94)
        g = hexc(0x35601F) + (hexc(0x9DBE58) - hexc(0x35601F)) * (i / 150)
        c.leaf(x, K * 0.99, a, L, K * r.uniform(0.012, 0.024), g, base=0.45, tip=0.9, bend=r.normal(0, 0.22), veins=0, fold=0.3, shade=i % 4 == 0, rib=0.15)
    put(2, 3, c)
    # Cụm cúc dại viền bồn.
    c = Card(K, K, 35); branchy(c, pal=(0x2A4B1C, 0x4F7F2C, 0x86B048), leaf_len=0.105, ratio=0.42, twigs=11, per=8, crown=26)
    for i in range(20):
        a, d = c.rng.uniform(0, 6.283), math.sqrt(c.rng.random()) * 0.36 * K
        x, y = K * 0.5 + math.cos(a) * d, K * 0.46 + math.sin(a) * d
        for p in range(9):
            c.leaf(x, y, p * 0.698, K * 0.034, K * 0.017, (0.97, 0.95, 0.90), base=1.3, veins=0, shade=p == 0, rib=0.0)
        cv2.circle(c.c, (int(x), int(y)), int(K * 0.009), (0.93, 0.70, 0.13), -1, cv2.LINE_AA)
    put(3, 3, c)

    rgba = np.dstack([atlas, alpha])
    save("flora_atlas", rgba, 84)
    save("flora_normal", nrm * 0.5 + 0.5, 80)
    small = cv2.resize(rgba, (1024, 1024), interpolation=cv2.INTER_AREA)
    save("flora_atlas_1k", small, 82)
    cover = [round(float((alpha[y * CELL:(y + 1) * CELL, x * CELL:(x + 1) * CELL] > 0.5).mean()), 2) for y in range(4) for x in range(4)]
    print("độ phủ từng ô:", cover)


JOBS = dict(terrazzo=terrazzo, tiles=tiles, concrete=concrete, wood=wood, bark=bark, corrugated=corrugated, sidewalk=sidewalk, flora=flora)

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    OUT.mkdir(parents=True, exist_ok=True)
    for job in sys.argv[1:] or JOBS:
        JOBS[job]()
