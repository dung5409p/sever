#!/usr/bin/env python3
"""
Sinh texture cho làng xóm, đồng ruộng quanh trường: mái ngói, ruộng lúa nhìn từ trên,
dải lúa đứng (xanh / chín), tàu lá chuối, lá sen, bèo, lau.

    python tools/build_country_textures.py              # tất cả
    python tools/build_country_textures.py roof crops   # chỉ vài bộ
"""

from __future__ import annotations

import math
import sys

import cv2
import numpy as np

from build_world_textures import OUT, fbm, hexc, lerp, noise, normal_of, save, step


# ------------------------------------------------------------------------ mái ngói
def roof(n=1024, k=8):
    """Ngói đất nung lợp so le. Màu để trung tính cho đỉnh nhuộm; đỉnh ảnh = phía nóc."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) * k / n
    row = np.floor(y).astype(int)
    xs = (x + (row % 2) * 0.5) % k
    col = np.floor(xs).astype(int)
    fy, fx = y - row, xs - col                       # fy: 0 = khuất dưới hàng trên, 1 = mép dưới viên ngói
    rng = np.random.default_rng(77)
    ids = row * k + col
    tone, skew, lift = (rng.random(k * k).astype(np.float32)[ids] for _ in range(3))
    ex = np.minimum(fx, 1 - fx)
    # Mặt viên: gờ hai bên, hai rãnh thoát nước, mép dưới bo tròn
    lip = 1 - 0.10 * (np.abs(fx - 0.5) * 2) ** 2.4
    body = step(0.0, 0.05, ex)
    rib = np.exp(-((ex - 0.075) / 0.030) ** 2) * 0.55
    groove = np.exp(-((np.abs(fx - 0.5) - 0.17) / 0.045) ** 2) * 0.42 * step(0.10, 0.30, fy) * (1 - step(0.78, 0.94, fy))
    edge = 1 - step(lip - 0.035, lip + 0.004, fy)
    h = (0.35 + 0.65 * fy + (skew - 0.5) * 0.10 * (fx - 0.5) + lift * 0.10) * body * edge + rib * edge * 0.55 - groove * 0.55
    # Bóng mép viên trên đổ xuống viên dưới, khe hai bên
    under = np.clip(1 - fy / 0.16, 0, 1) ** 1.3
    gap = np.maximum(1 - body, 1 - edge)
    dirt, moss, fine = fbm(n, 5, 7, 5, 211), fbm(n, 3, 4, 6, 223), noise(n, 256, 256, 227)
    streak = fbm(n, 2, 34, 4, 229)
    shade = (0.74 + tone * 0.30) * (0.94 + fine * 0.10) * (1 - 0.52 * under) * (1 - 0.62 * gap) * (1 - 0.18 * groove)
    shade *= 1 - 0.30 * step(0.52, 0.95, dirt) - 0.16 * step(0.50, 0.85, streak)
    c = np.repeat(shade[..., None], 3, 2) * np.array([1.0, 0.985, 0.965], np.float32)
    c = c * (1 + (tone - 0.5)[..., None] * np.array([0.10, -0.02, -0.10], np.float32))
    lichen = step(0.66, 0.84, moss * 0.7 + dirt * 0.3) * step(0.35, 0.7, fy + fine * 0.4)
    c = lerp(c, np.array([0.40, 0.43, 0.33], np.float32), lichen * 0.55)
    save("roof_tile_albedo", c, 84)
    save("roof_tile_normal", normal_of(cv2.GaussianBlur(h, (0, 0), 0.8), 5.2), 86)
    save("roof_tile_roughness", np.repeat((0.70 + dirt * 0.16 + lichen * 0.12 - rib * 0.08)[..., None], 3, 2), 76)


# ------------------------------------------------------------------------ nét vẽ lá
def blade(img, alpha, pts, w0, w1, c0, c1):
    """Lá hẹp vuốt nhọn: chuỗi đoạn dày dần nhỏ, màu chuyển từ gốc tới ngọn."""
    m = len(pts) - 1
    for i in range(m):
        t = (i + 0.5) / m
        w = w0 + (w1 - w0) * t ** 1.4
        col = c0 + (c1 - c0) * t
        a, b = pts[i], pts[i + 1]
        th = max(1, int(round(w)))
        p, q = (int(a[0] * 16), int(a[1] * 16)), (int(b[0] * 16), int(b[1] * 16))
        cv2.line(img, p, q, tuple(float(v) for v in col), th, cv2.LINE_AA, 4)
        cv2.line(alpha, p, q, 1.0, th, cv2.LINE_AA, 4)


def arc_blade(x, y, ang, length, droop, n=7):
    """Đường cong lá: mọc theo ang rồi rủ xuống dần."""
    pts, a, s = [(x, y)], ang, length / n
    for _ in range(n):
        x += math.cos(a) * s
        y -= math.sin(a) * s
        a -= droop / n * (1 if math.cos(a) >= 0 else -1)
        pts.append((x, y))
    return pts


# ------------------------------------------------------------------------ ruộng lúa từ trên
def paddy(n=1024, k=16):
    """Khóm lúa cấy hàng nhìn từ trên, 3,2 m mỗi vòng lặp; dưới là nước bùn sẫm."""
    S = n * 2
    rng = np.random.default_rng(303)
    mud, wet = fbm(S, 6, 6, 6, 307), fbm(S, 3, 3, 4, 311)
    img = lerp(hexc(0x20261A), hexc(0x3A3F28), mud)
    img = lerp(img, hexc(0x33472C), step(0.55, 0.9, wet) * 0.6).astype(np.float32).copy()
    hgt = np.zeros((S, S), np.float32)
    cell = S / k
    clumps = [((i + 0.5 + rng.normal(0, 0.07)) * cell, (j + 0.5 + rng.normal(0, 0.09)) * cell) for j in range(k) for i in range(k)]
    rng.shuffle(clumps)
    dark, light = hexc(0x3C6424), hexc(0xA9C95C)
    for cx, cy in clumps:
        for b in range(24):
            a, L = rng.uniform(0, 2 * math.pi), cell * rng.uniform(0.42, 0.98)
            t = b / 24
            col = (dark + (light - dark) * (0.25 + 0.75 * t)) * rng.uniform(0.82, 1.15)
            bend = rng.normal(0, 0.5)
            pts = [(cx + math.cos(a + bend * q * q) * L * q, cy + math.sin(a + bend * q * q) * L * q) for q in np.linspace(0, 1, 6)]
            for ox in (-S, 0, S):
                for oy in (-S, 0, S):
                    if not (-L < cx + ox < S + L and -L < cy + oy < S + L):
                        continue
                    P = [(px + ox, py + oy) for px, py in pts]
                    dummy = hgt
                    for i in range(5):
                        q = (i + 0.5) / 5
                        w = max(1, int(round(cell * 0.062 * (1 - q * 0.75))))
                        p0, p1 = (int(P[i][0] * 16), int(P[i][1] * 16)), (int(P[i + 1][0] * 16), int(P[i + 1][1] * 16))
                        cv2.line(img, p0, p1, tuple(float(v) for v in col * (0.72 + 0.42 * q)), w, cv2.LINE_AA, 4)
                        cv2.line(dummy, p0, p1, float(0.35 + 0.65 * t * (1 - q * 0.5)), w, cv2.LINE_AA, 4)
    img = cv2.resize(img, (n, n), interpolation=cv2.INTER_AREA)
    hgt = cv2.resize(hgt, (n, n), interpolation=cv2.INTER_AREA)
    # Kẽ giữa các khóm tối hẳn để nhìn xa vẫn ra hàng
    img *= (0.66 + 0.42 * np.clip(cv2.GaussianBlur(hgt, (0, 0), 5) * 1.5, 0, 1))[..., None]
    save("paddy_albedo", img, 82)
    save("paddy_normal", normal_of(cv2.GaussianBlur(hgt, (0, 0), 0.9), 3.4), 80)


# ------------------------------------------------------------------------ atlas cây trồng
def rice_strip(w, h, ripe, seed, ss=3):
    W, H = w * ss, h * ss
    rng = np.random.default_rng(seed)
    img, al = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32)
    clumps = 15
    if ripe:
        base, mid, tip = hexc(0x5C6A25), hexc(0x9C9A36), hexc(0xD9BE58)
    else:
        base, mid, tip = hexc(0x2C4F1C), hexc(0x5B8E31), hexc(0xA6CC5C)
    for layer in range(4):
        z = layer / 3
        for i in range(clumps):
            cx = (i + (layer % 2) * 0.5 + rng.normal(0, 0.10)) * W / clumps
            for b in range(15):
                side = rng.normal(0, 1)
                ang = math.pi / 2 - side * 0.26
                L = H * rng.uniform(0.62, 1.02) * (0.86 + 0.14 * z)
                droop = rng.uniform(0.35, 1.25) * (1.25 if ripe else 1.0)
                pts = arc_blade(cx + side * W * 0.0042, H + 2, ang, L, droop, 9)
                g = rng.uniform(0.74, 1.12) * (0.62 + 0.38 * z)
                c0, c1 = base * g * 0.62, (mid + (tip - mid) * rng.random()) * g
                for ox in (-W, 0, W):
                    if -L < cx + ox < W + L:
                        blade(img, al, [(p + ox, q) for p, q in pts], ss * 3.0, ss * 0.9, c0, c1)
            if ripe:
                for b in range(4):
                    side = rng.normal(0, 1)
                    L = H * rng.uniform(0.72, 0.92)
                    pts = arc_blade(cx + side * W * 0.004, H + 2, math.pi / 2 - side * 0.20, L, rng.uniform(1.5, 2.3), 12)
                    g = rng.uniform(0.80, 1.10) * (0.70 + 0.30 * z)
                    for ox in (-W, 0, W):
                        if not -L < cx + ox < W + L:
                            continue
                        Q = [(p + ox, q) for p, q in pts]
                        blade(img, al, Q, ss * 1.4, ss * 1.0, base * g, mid * g)
                        for j in range(7, 13):
                            for s in (-1, 1, 0):
                                px, py = Q[j][0] + s * ss * 2.6 + rng.normal(0, ss), Q[j][1] + rng.normal(0, ss * 1.6)
                                gc = hexc(0xE3B64C) * g * rng.uniform(0.80, 1.12)
                                e = ((int(px * 16), int(py * 16)), (int(ss * 1.9 * 16), int(ss * 3.2 * 16)))
                                cv2.ellipse(img, e[0], e[1], s * 24, 0, 360, tuple(float(v) for v in gc), -1, cv2.LINE_AA, 4)
                                cv2.ellipse(al, e[0], e[1], s * 24, 0, 360, 1.0, -1, cv2.LINE_AA, 4)
    # Gốc lúa chìm trong bóng
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    img *= (1 - 0.55 * step(0.45, 1.0, y))[..., None]
    return cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA), cv2.resize(al, (w, h), interpolation=cv2.INTER_AREA)


def banana_leaf(w, h, seed=5, ss=2):
    """Tàu lá nằm ngang: cuống bên trái, phiến rách theo gân ngang."""
    W, H = w * ss, h * ss
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    s, t = x / W, (y / H - 0.5) * 2                              # s dọc tàu, t ngang phiến
    prof = np.clip(np.sin(np.pi * np.clip((s - 0.09) / 0.90, 0, 1) ** 0.62), 0, 1) ** 0.55 * 0.93
    edge = np.abs(t) / np.maximum(prof, 1e-3)
    slant = s - np.abs(t) * 0.055                                 # gân ngang hơi xiên về ngọn
    vein = 0.5 + 0.5 * np.sin(slant * 2 * np.pi * 86)
    tear = np.zeros((H, W), np.float32)
    for side in (-1, 1):
        for _ in range(10):
            at, deep, wide = rng.uniform(0.18, 0.95), rng.uniform(0.25, 0.85), rng.uniform(0.0025, 0.0085)
            cut = (np.abs(slant - at) < wide * np.clip((edge - 1 + deep) / deep, 0, 1)) & (t * side > 0) & (edge > 1 - deep)
            tear[cut] = 1
    blob = fbm(max(W, H), 5, 9, 5, 401)[:H, :W]
    a = ((edge < 1) & (tear < 0.5) & (s > 0.09)).astype(np.float32)
    body = lerp(hexc(0x4C8A2A), hexc(0x8FBF45), np.clip(0.30 + 0.45 * (1 - np.abs(t)) + blob * 0.35, 0, 1))
    body *= (0.86 + 0.20 * vein)[..., None]
    body = lerp(body, hexc(0xB99A4C), step(0.90, 1.0, edge) * step(0.35, 0.7, blob) * 0.8)
    rib = np.exp(-(t * H / 2 / (ss * (3.4 - 2.4 * s))) ** 2)
    body = lerp(body, hexc(0xC9D88A), np.clip(rib, 0, 1))
    stalk = (np.abs(t) * H / 2 < ss * (4.6 - 3.0 * s)) & (s < 0.99)
    a = np.maximum(a, stalk.astype(np.float32))
    body[stalk & (s < 0.10)] = hexc(0x9DB55A)
    return cv2.resize(body, (w, h), interpolation=cv2.INTER_AREA), cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)


def pad(n, seed, old=False, ss=3):
    """Lá sen / súng nhìn từ trên: tròn, gân tỏa, khía một bên."""
    N = n * ss
    y, x = (np.mgrid[0:N, 0:N].astype(np.float32) / N - 0.5) * 2
    r, a = np.hypot(x, y), np.arctan2(y, x)
    rim = 0.90 + 0.018 * np.sin(a * 9 + seed) + 0.012 * np.sin(a * 17 + seed * 2)
    ribs = np.abs(((a / (2 * np.pi) * 18) % 1) - 0.5) * 2
    vein = step(0.90, 1.0, ribs) * step(0.06, 0.25, r) * (1 - step(0.75, 0.95, r))
    blob = fbm(N, 4, 4, 5, 500 + seed)
    lo, hi = (hexc(0x55702E), hexc(0x9DA24C)) if old else (hexc(0x2F6A34), hexc(0x7FB55A))
    c = lerp(lo, hi, np.clip(0.25 + 0.55 * r + (blob - 0.5) * 0.6, 0, 1))
    c = lerp(c, hexc(0xBFD98E), vein * 0.55)
    c = lerp(c, hexc(0x8A6A34), step(0.88, 0.99, r / rim) * (0.75 if old else 0.35))
    c = lerp(c, hexc(0xD5E3A2), 1 - step(0.03, 0.06, r))
    m = (r < rim).astype(np.float32)
    m[(np.abs(a - 0.6) < 0.055 + 0.03 * r) & (r > 0.10)] = 0
    return cv2.resize(c, (n, n), interpolation=cv2.INTER_AREA), cv2.resize(m, (n, n), interpolation=cv2.INTER_AREA)


def hyacinth(n, seed=9, ss=3):
    """Bèo tây: hoa thị lá tròn bóng."""
    N = n * ss
    rng = np.random.default_rng(seed)
    img, al = np.zeros((N, N, 3), np.float32), np.zeros((N, N), np.float32)
    for k in range(17):
        t = k / 17
        a, d = k * 2.39996, N * (0.34 * (1 - t) + 0.02)
        cx, cy = N / 2 + math.cos(a) * d, N / 2 + math.sin(a) * d
        R = N * rng.uniform(0.105, 0.135)
        g = (0.62 + 0.50 * t) * rng.uniform(0.9, 1.1)
        cv2.line(img, (N // 2, N // 2), (int(cx), int(cy)), tuple(float(v) for v in hexc(0x7FA648) * g), int(N * 0.022), cv2.LINE_AA)
        cv2.line(al, (N // 2, N // 2), (int(cx), int(cy)), 1.0, int(N * 0.022), cv2.LINE_AA)
        cv2.ellipse(img, (int(cx), int(cy)), (int(R), int(R * 0.88)), math.degrees(a), 0, 360, tuple(float(v) for v in hexc(0x5E9A3A) * g), -1, cv2.LINE_AA)
        cv2.ellipse(al, (int(cx), int(cy)), (int(R), int(R * 0.88)), math.degrees(a), 0, 360, 1.0, -1, cv2.LINE_AA)
        cv2.ellipse(img, (int(cx - R * 0.18), int(cy - R * 0.22)), (int(R * 0.55), int(R * 0.42)), math.degrees(a), 0, 360, tuple(float(v) for v in hexc(0x8CC158) * g), -1, cv2.LINE_AA)
    return cv2.resize(img, (n, n), interpolation=cv2.INTER_AREA), cv2.resize(al, (n, n), interpolation=cv2.INTER_AREA)


def reed(n, seed=13, ss=3):
    """Khóm lau: lá dài và bông bạc trên ngọn."""
    N = n * ss
    rng = np.random.default_rng(seed)
    img, al = np.zeros((N, N, 3), np.float32), np.zeros((N, N), np.float32)
    for i in range(110):
        side = rng.normal(0, 1)
        L = N * rng.uniform(0.40, 0.86)
        g = 0.55 + 0.55 * i / 110
        pts = arc_blade(N * 0.5 + side * N * 0.035, N + 2, math.pi / 2 - side * 0.21, L, rng.uniform(0.4, 1.4), 9)
        blade(img, al, pts, ss * 2.6, ss * 0.9, hexc(0x3F5A22) * g, hexc(0xA8B866) * g)
    for i in range(11):
        side = rng.normal(0, 1)
        pts = arc_blade(N * 0.5 + side * N * 0.03, N + 2, math.pi / 2 - side * 0.13, N * rng.uniform(0.84, 0.98), rng.uniform(0.15, 0.5), 12)
        blade(img, al, pts, ss * 1.6, ss * 1.1, hexc(0x6E7A3A), hexc(0xB9A874))
        for j in range(8, 13):
            for _ in range(13):
                px, py = pts[j][0] + rng.normal(0, N * 0.013), pts[j][1] + rng.normal(0, N * 0.022)
                a = rng.uniform(-0.6, 0.6) - math.pi / 2
                c = hexc(0xE9DFC6) * rng.uniform(0.80, 1.05)
                q = (int(px + math.cos(a) * N * 0.022), int(py + math.sin(a) * N * 0.022))
                cv2.line(img, (int(px), int(py)), q, tuple(float(v) for v in c), ss, cv2.LINE_AA)
                cv2.line(al, (int(px), int(py)), q, 1.0, ss, cv2.LINE_AA)
    return cv2.resize(img, (n, n), interpolation=cv2.INTER_AREA), cv2.resize(al, (n, n), interpolation=cv2.INTER_AREA)


def crops():
    S = 1024
    rgb, a = np.zeros((S, S, 3), np.float32), np.zeros((S, S), np.float32)

    def put(x, y, pair):
        c, m = pair
        h, w = m.shape
        rgb[y:y + h, x:x + w], a[y:y + h, x:x + w] = c, m

    put(0, 0, rice_strip(S, 256, False, 41))
    put(0, 256, rice_strip(S, 256, True, 43))
    put(0, 512, banana_leaf(S, 256))
    put(0, 768, pad(256, 1))
    put(256, 768, pad(256, 4, True))
    put(512, 768, hyacinth(256))
    put(768, 768, reed(256))
    # Mép trên của dải lúa phải trong suốt hẳn để không ló vạch của ô bên cạnh
    for y in (0, 256, 512, 768):
        a[y:y + 3] = 0
    a[509:512] = 0
    # Từng ô loang màu riêng để không lẫn sang nhau
    out = np.zeros_like(rgb)
    for y in range(4):
        cells = [(0, S)] if y < 3 else [(i * 256, 256) for i in range(4)]
        for x, w in cells:
            ys, xs = slice(y * 256, y * 256 + 256), slice(x, x + w)
            c, m = rgb[ys, xs], np.clip(a[ys, xs], 0, 1)
            fill, know = c * m[..., None], m.copy()
            res = np.where(m[..., None] > 0.03, c / np.maximum(m, 0.03)[..., None] if y in (0, 1) else c, 0)
            for s in (2, 5, 12, 30, 70):
                bc, bw = cv2.GaussianBlur(fill, (0, 0), s, borderType=cv2.BORDER_REPLICATE), cv2.GaussianBlur(know, (0, 0), s, borderType=cv2.BORDER_REPLICATE)
                hole = (m < 0.03) & (res.sum(2) == 0) & (bw > 0.004)
                res[hole] = (bc / np.maximum(bw, 1e-5)[..., None])[hole]
            out[ys, xs] = np.clip(res, 0, 1)
    save("crops", np.dstack([out, a]), 84)


JOBS = dict(roof=roof, paddy=paddy, crops=crops)

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    OUT.mkdir(parents=True, exist_ok=True)
    for job in sys.argv[1:] or JOBS:
        JOBS[job]()
