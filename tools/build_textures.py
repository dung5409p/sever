#!/usr/bin/env python3
"""
High-craft seamless PBR texture generator for THPT Nguyen Trai 3D Campus.
Calibrates color palettes from real campus photos in Nguyen_Trai_danh_muc_tu_lieu/Tu_lieu_3D
and writes seamless WebP Albedo + OpenGL Tangent-Space Normal + Roughness maps
into site/assets/textures/.

Usage:
    py -3.12 tools/build_textures.py
"""

from __future__ import annotations

import math
import os
from pathlib import Path
from typing import Dict, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PHOTO_DIR = ROOT / "Nguyen_Trai_danh_muc_tu_lieu" / "Tu_lieu_3D"
OUT_DIR = ROOT / "site" / "assets" / "textures"


# =============================================================================
# Core Periodic Noise & PBR Math Utilities (100% Seamless Wrap-Around)
# =============================================================================

def _quintic(t: np.ndarray) -> np.ndarray:
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def periodic_value_noise(
    h: int,
    w: int,
    fy: int,
    fx: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Strictly periodic 2D value noise on [0, 1) with integer grid frequencies (fy, fx)."""
    fy = max(1, int(fy))
    fx = max(1, int(fx))
    grid = rng.random((fy, fx), dtype=np.float32)

    y = np.linspace(0.0, fy, h, endpoint=False, dtype=np.float32)
    x = np.linspace(0.0, fx, w, endpoint=False, dtype=np.float32)

    yi = np.floor(y).astype(np.int32)
    xi = np.floor(x).astype(np.int32)
    yf = _quintic(y - yi)[:, None]
    xf = _quintic(x - xi)[None, :]

    y0 = yi % fy
    y1 = (y0 + 1) % fy
    x0 = xi % fx
    x1 = (x0 + 1) % fx

    v00 = grid[y0[:, None], x0[None, :]]
    v10 = grid[y0[:, None], x1[None, :]]
    v01 = grid[y1[:, None], x0[None, :]]
    v11 = grid[y1[:, None], x1[None, :]]

    top = v00 * (1.0 - xf) + v10 * xf
    bot = v01 * (1.0 - xf) + v11 * xf
    return (top * (1.0 - yf) + bot * yf).astype(np.float32)


def periodic_fbm(
    h: int,
    w: int,
    base_fy: int,
    base_fx: int,
    octaves: int = 5,
    persistence: float = 0.5,
    seed: int = 42,
) -> np.ndarray:
    """Strictly periodic fractal Brownian motion normalized to [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    fy, fx = base_fy, base_fx
    for _ in range(octaves):
        if fy > h // 2 and fx > w // 2:
            break
        acc += amp * periodic_value_noise(h, w, min(fy, h), min(fx, w), rng)
        norm += amp
        amp *= persistence
        fy *= 2
        fx *= 2
    out = acc / max(norm, 1e-6)
    lo, hi = float(out.min()), float(out.max())
    if hi - lo > 1e-6:
        out = (out - lo) / (hi - lo)
    return out


def periodic_voronoi(
    h: int,
    w: int,
    cells_y: int,
    cells_x: int,
    seed: int = 101,
    jitter: float = 0.88,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Strictly periodic Voronoi F1 distance, (F2 - F1) edge distance, and cell ID value in [0, 1].
    Ideal for aggregate stones, mineral flecks, and organic cellular variation.
    """
    rng = np.random.default_rng(seed)
    pts_y = (np.arange(cells_y)[:, None] + 0.5 + (rng.random((cells_y, cells_x)) - 0.5) * jitter)
    pts_x = (np.arange(cells_x)[None, :] + 0.5 + (rng.random((cells_y, cells_x)) - 0.5) * jitter)
    cell_val = rng.random((cells_y, cells_x), dtype=np.float32)

    gy = np.linspace(0.0, cells_y, h, endpoint=False, dtype=np.float32)[:, None]
    gx = np.linspace(0.0, cells_x, w, endpoint=False, dtype=np.float32)[None, :]
    cy = np.floor(gy).astype(np.int32) % cells_y
    cx = np.floor(gx).astype(np.int32) % cells_x

    d1 = np.full((h, w), 1e9, dtype=np.float32)
    d2 = np.full((h, w), 1e9, dtype=np.float32)
    cid = np.zeros((h, w), dtype=np.float32)

    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ny = (cy + dy) % cells_y
            nx = (cx + dx) % cells_x
            py = pts_y[ny, nx] + (cy + dy - ny)
            px = pts_x[ny, nx] + (cx + dx - nx)
            dist = np.sqrt((gy - py) ** 2 + (gx - px) ** 2).astype(np.float32)
            mask1 = dist < d1
            d2 = np.where(mask1, d1, np.minimum(d2, dist))
            cid = np.where(mask1, cell_val[ny, nx], cid)
            d1 = np.where(mask1, dist, d1)

    return np.clip(d1, 0.0, 1.5), np.clip(d2 - d1, 0.0, 1.5), cid


def height_to_normal(height: np.ndarray, strength: float = 3.0) -> np.ndarray:
    """
    Convert a periodic float32 heightfield [0, 1] into an OpenGL tangent-space Normal Map
    (RGB uint8, neutral = (128, 128, 255)) using a periodic 3x3 Scharr gradient kernel.
    """
    h = height.astype(np.float32)
    # Periodic Scharr derivative in X (right = +) and Y (down in image = +)
    tl = np.roll(np.roll(h, 1, axis=0), 1, axis=1)
    tc = np.roll(h, 1, axis=0)
    tr = np.roll(np.roll(h, 1, axis=0), -1, axis=1)
    ml = np.roll(h, 1, axis=1)
    mr = np.roll(h, -1, axis=1)
    bl = np.roll(np.roll(h, -1, axis=0), 1, axis=1)
    bc = np.roll(h, -1, axis=0)
    br = np.roll(np.roll(h, -1, axis=0), -1, axis=1)

    gx = (3.0 * tr + 10.0 * mr + 3.0 * br - 3.0 * tl - 10.0 * ml - 3.0 * bl) / 32.0
    gy = (3.0 * bl + 10.0 * bc + 3.0 * br - 3.0 * tl - 10.0 * tc - 3.0 * tr) / 32.0

    # OpenGL convention (+X right, +Y up in UV => +gy in image coords, +Z out)
    nx = -gx * strength
    ny = gy * strength
    nz = np.ones_like(h, dtype=np.float32)

    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-12)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    rgb = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, nz * 0.5 + 0.5], axis=-1)
    return np.clip(np.round(rgb * 255.0), 0, 255).astype(np.uint8)


def resize_np(arr: np.ndarray, size: Tuple[int, int]) -> np.ndarray:
    """High-quality LANCZOS resize for RGB or grayscale uint8 arrays."""
    img = Image.fromarray(arr)
    if img.size != size:
        img = img.resize(size, Image.Resampling.LANCZOS)
    return np.asarray(img)


def save_webp(arr: np.ndarray, path: Path, quality: int = 86) -> int:
    """Save RGB/RGBA/L numpy array as optimized WebP and return byte size."""
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.fromarray(arr)
    img.save(path, format="WEBP", quality=quality, method=6)
    return path.stat().st_size


def verify_seamless(arr: np.ndarray, name: str) -> float:
    """Measure edge wrap continuity error (mean abs pixel diff across opposing borders)."""
    a = arr.astype(np.float32)
    horiz = float(np.mean(np.abs(a[:, 0] - a[:, -1])))
    vert = float(np.mean(np.abs(a[0, :] - a[-1, :])))
    return max(horiz, vert)


def rgb_arr(r: float, g: float, b: float) -> np.ndarray:
    return np.array([r, g, b], dtype=np.float32)


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(edge1 - edge0, 1e-6), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def dilate_rgba_rgb(rgba: np.ndarray, iterations: int = 14) -> np.ndarray:
    """Bleed RGB color outward into alpha==0 pixels to prevent dark/white mipmap fringes."""
    out = rgba.astype(np.float32).copy()
    rgb = out[:, :, :3]
    valid = out[:, :, 3] > 20.0
    for _ in range(iterations):
        if np.all(valid):
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(valid.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            v_s = np.roll(np.roll(valid, dy, axis=0), dx, axis=1)
            r_s = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            w = 1.0 if (dy == 0 or dx == 0) else 0.707
            acc += r_s * (v_s[:, :, None] * w)
            cnt += v_s * w
        fill = (~valid) & (cnt > 0)
        rgb[fill] = acc[fill] / cnt[fill, None]
        valid = valid | fill
    out[:, :, :3] = rgb
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


# =============================================================================
# Real Campus Photo Color Calibration
# =============================================================================

def load_photo_anchors() -> Dict[str, np.ndarray]:
    """
    Sample real reference crops from THPT Nguyen Trai campus photos and blend gently
    (20% hue/chroma anchor) with haze-corrected PBR albedo baselines.
    """
    defaults = {
        "courtyard": rgb_arr(174, 93, 73),
        "brick": rgb_arr(156, 79, 51),
        "plaster": rgb_arr(231, 198, 128),
        "pillar": rgb_arr(176, 56, 46),
        "roof": rgb_arr(184, 61, 48),
        "asphalt": rgb_arr(112, 115, 114),
        "grass": rgb_arr(78, 118, 56),
        "stone_tower": rgb_arr(198, 160, 108),
    }
    specs = {
        "courtyard": (r"04_San_truong_va_Canh_quan\vuthu_khaigiang_11_goc_thap_doc_nen_san_gach.jpg", (0.65, 0.85, 0.95, 0.98)),
        "brick": (r"05_Thap_Tri_thuc\vuthu_02_thap_va_dai_phun_tu_loi_di_lat_gach.jpg", (0.72, 0.90, 0.98, 0.97)),
        "pillar": (r"03_Day_nha_va_hanh_lang\bvn_06_mat_dung_co_cot_do_va_lan_can.jpg", (0.46, 0.03, 0.49, 0.10)),
        "roof": (r"01_Toan_canh\muctim_13_flycam_toan_khu_nhin_thang.jpg", (0.65, 0.45, 0.69, 0.58)),
        "stone_tower": (r"05_Thap_Tri_thuc\qdnd_03_can_thap_tri_thuc_khi_khanh_thanh.png", (0.48, 0.37, 0.55, 0.44)),
    }
    anchors = dict(defaults)
    for key, (rel, box) in specs.items():
        p = PHOTO_DIR / rel
        if not p.exists():
            continue
        try:
            im = Image.open(p).convert("RGB")
            w, h = im.size
            crop = im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
            med = np.median(np.asarray(crop, dtype=np.float32).reshape(-1, 3), axis=0)
            # Match luminance to PBR baseline, pull chroma gently (22%) toward measured photo
            base = defaults[key]
            base_l = float(np.mean(base))
            med_l = max(float(np.mean(med)), 1.0)
            med_norm = np.clip(med * (base_l / med_l), 0, 255)
            anchors[key] = base * 0.78 + med_norm * 0.22
        except Exception:
            pass
    return anchors


# =============================================================================
# 1. Courtyard Terracotta Tiles (Authentic THPT Nguyen Trai Diamond-Rib Pavers)
# =============================================================================

def build_courtyard_tile(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 1024
    tiles = 4  # 4x4 grid (256px per tile) for rich natural variation without grid repetition
    ts = N / tiles

    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    ty = np.floor(yy / ts).astype(np.int32)
    tx = np.floor(xx / ts).astype(np.int32)

    # Local tile coords in [-1, 1]
    u = ((xx % ts) / ts) * 2.0 - 1.0
    v = ((yy % ts) / ts) * 2.0 - 1.0
    au = np.abs(u)
    av = np.abs(v)

    # Periodic micro-warp so mortar edges look genuinely laid, not razor-synthetic
    warp_x = (periodic_fbm(N, N, 8, 8, octaves=4, seed=11) - 0.5) * 0.016
    warp_y = (periodic_fbm(N, N, 8, 8, octaves=4, seed=12) - 0.5) * 0.016
    au_w = np.abs(u + warp_x)
    av_w = np.abs(v + warp_y)

    # Outer mortar joint (near |u|==1 or |v|==1)
    edge_dist = 1.0 - np.maximum(au_w, av_w)
    mortar_w = 0.032
    bevel_w = 0.070
    tile_body = smoothstep(mortar_w, bevel_w, edge_dist)

    # Authentic concentric diamond-in-square anti-slip ribs (matching vuthu_02!)
    # Outer smooth frame border around each tile, inner recessed cross + diagonal ribs
    inner_mask = smoothstep(0.115, 0.145, edge_dist)
    cross_groove = np.minimum(
        smoothstep(0.022, 0.050, au_w),
        smoothstep(0.022, 0.050, av_w),
    )

    # Concentric diagonal diamond ribs: phase = (|u| + |v|)
    diamond_d = au + av
    rib_freq = 5.0 * 2.0 * math.pi  # 5 crisp parallel ribs per quadrant
    rib_wave = 0.5 + 0.5 * np.cos(diamond_d * rib_freq)
    # Crisp flat-topped ribs with defined grooves
    rib_profile = smoothstep(0.18, 0.62, rib_wave)

    # Center small diamond boss (classic Vietnamese terrazzo/terracotta paver)
    center_boss = 1.0 - smoothstep(0.14, 0.18, diamond_d)

    # Combine heightfield
    # Frame border = 0.88, rib crests = 0.90, rib valleys = 0.56, cross groove = 0.44, mortar = 0.06
    rib_h = 0.54 + 0.36 * rib_profile
    inner_h = rib_h * (0.62 + 0.38 * cross_groove)
    inner_h = np.maximum(inner_h, center_boss * 0.86)
    clay_h = 0.88 * (1.0 - inner_mask) + inner_h * inner_mask

    # Fine clay micro-pitting and sandy mortar grain
    micro = periodic_fbm(N, N, 32, 32, octaves=5, persistence=0.55, seed=13)
    macro = periodic_fbm(N, N, 4, 4, octaves=4, persistence=0.52, seed=14)
    pores = periodic_fbm(N, N, 128, 128, octaves=3, persistence=0.6, seed=15)

    # Subtle per-tile kiln height & tilt variation
    rng = np.random.default_rng(17)
    tile_h_off = rng.uniform(-0.025, 0.025, (tiles, tiles)).astype(np.float32)
    tile_tone = rng.uniform(-11.0, 11.0, (tiles, tiles)).astype(np.float32)
    tile_warm = rng.uniform(-6.0, 7.0, (tiles, tiles)).astype(np.float32)
    tile_sat = rng.uniform(-4.0, 5.0, (tiles, tiles)).astype(np.float32)

    height = np.clip(
        0.06 + tile_body * (clay_h - 0.06 + tile_h_off[ty, tx])
        + (micro - 0.5) * 0.055 * tile_body
        + (pores - 0.5) * 0.045
        + (1.0 - tile_body) * (pores * 0.06),
        0.0,
        1.0,
    )

    # Color composition calibrated from real courtyard photos
    base_clay = anchors["courtyard"]  # ~ (174, 93, 73)
    rib_top_color = base_clay + rgb_arr(12, 8, 5)
    groove_dust = rgb_arr(106, 68, 54)
    mortar_col = rgb_arr(86, 70, 60)

    # Dusty crease factor (inside diagonal grooves and cross lines)
    crease = np.clip((0.86 - clay_h) * 1.85, 0.0, 1.0) * inner_mask
    clay_rgb = (
        rib_top_color[None, None, :] * (1.0 - crease[:, :, None] * 0.52)
        + groove_dust[None, None, :] * (crease[:, :, None] * 0.52)
    )

    # Add per-tile kiln variation + macro sun/weathering + mineral pores
    clay_rgb[:, :, 0] += tile_tone[ty, tx] + tile_warm[ty, tx] + (macro - 0.5) * 20.0 + (micro - 0.5) * 16.0
    clay_rgb[:, :, 1] += tile_tone[ty, tx] * 0.72 + tile_sat[ty, tx] + (macro - 0.5) * 13.0 + (micro - 0.5) * 11.0
    clay_rgb[:, :, 2] += tile_tone[ty, tx] * 0.58 - tile_warm[ty, tx] * 0.35 + (macro - 0.5) * 10.0 + (micro - 0.5) * 9.0

    # Slight sandy dust speckles inside mortar
    mortar_rgb = mortar_col[None, None, :] + ((pores[:, :, None] - 0.5) * 26.0) + ((macro[:, :, None] - 0.5) * 14.0)

    # Dark ambient occlusion right along mortar lip
    ao = 0.78 + 0.22 * smoothstep(0.02, 0.12, edge_dist)
    albedo = (clay_rgb * tile_body[:, :, None] + mortar_rgb * (1.0 - tile_body[:, :, None])) * ao[:, :, None]
    albedo = np.clip(np.round(albedo), 0, 255).astype(np.uint8)

    normal = height_to_normal(height, strength=4.2)

    # Roughness: foot-worn clay ribs ~0.64-0.74, grooves ~0.86, mortar ~0.94
    rough = (
        0.94 * (1.0 - tile_body)
        + tile_body * (0.67 + 0.19 * crease + (micro - 0.5) * 0.10 + (macro - 0.5) * 0.08)
    )
    rough_u8 = resize_np(np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8), (512, 512))
    return albedo, normal, rough_u8


# =============================================================================
# 2. Warm Cream Vietnamese School Stucco Plaster
# =============================================================================

def build_plaster_cream(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 1024
    broad = periodic_fbm(N, N, 4, 4, octaves=4, persistence=0.55, seed=21)
    trowel = periodic_fbm(N, N, 10, 12, octaves=4, persistence=0.52, seed=22)
    sand = periodic_fbm(N, N, 64, 64, octaves=4, persistence=0.60, seed=23)
    speck = periodic_fbm(N, N, 192, 192, octaves=2, persistence=0.6, seed=24)
    # Subtle vertical tropical rain streaks (periodic in X and Y!)
    streaks = periodic_fbm(N, N, 2, 18, octaves=4, persistence=0.5, seed=25)
    streak_mask = smoothstep(0.56, 0.88, streaks) * smoothstep(0.35, 0.78, broad)

    base = anchors["plaster"]  # ~ (231, 198, 128)
    warm_hi = base + rgb_arr(14, 13, 12)
    ochre_lo = base - rgb_arr(18, 22, 22)
    rain_stain = rgb_arr(174, 152, 104)

    rgb = (
        ochre_lo[None, None, :] * (1.0 - broad[:, :, None])
        + warm_hi[None, None, :] * broad[:, :, None]
    )
    rgb += (trowel[:, :, None] - 0.5) * 14.0
    rgb += (sand[:, :, None] - 0.5) * 15.0
    rgb += (speck[:, :, None] - 0.5) * 10.0
    # Gentle rainwater weathering
    rgb = rgb * (1.0 - streak_mask[:, :, None] * 0.22) + rain_stain[None, None, :] * (streak_mask[:, :, None] * 0.22)

    albedo = np.clip(np.round(rgb), 0, 255).astype(np.uint8)

    height = np.clip(0.5 + (trowel - 0.5) * 0.34 + (sand - 0.5) * 0.44 + (speck - 0.5) * 0.22, 0.0, 1.0)
    normal = resize_np(height_to_normal(height, strength=2.4), (512, 512))

    rough = np.clip(0.87 + (sand - 0.5) * 0.11 - (trowel - 0.5) * 0.06 + streak_mask * 0.05, 0.74, 0.97)
    rough_u8 = resize_np(np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8), (512, 512))
    return albedo, normal, rough_u8


# =============================================================================
# 3. Terracotta-Red Painted Plaster Pillars
# =============================================================================

def build_pillar_red(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 512
    broad = periodic_fbm(N, N, 4, 4, octaves=4, persistence=0.55, seed=31)
    roller = periodic_fbm(N, N, 4, 24, octaves=3, persistence=0.5, seed=32)
    grain = periodic_fbm(N, N, 48, 48, octaves=4, persistence=0.58, seed=33)
    chalk = smoothstep(0.62, 0.92, periodic_fbm(N, N, 6, 6, octaves=3, seed=34))

    base = anchors["pillar"]  # ~ (176, 56, 46)
    hi = base + rgb_arr(20, 12, 10)
    lo = base - rgb_arr(24, 12, 10)
    fade = rgb_arr(204, 102, 88)

    rgb = lo[None, None, :] * (1.0 - broad[:, :, None]) + hi[None, None, :] * broad[:, :, None]
    rgb += (roller[:, :, None] - 0.5) * 10.0 + (grain[:, :, None] - 0.5) * 14.0
    rgb = rgb * (1.0 - chalk[:, :, None] * 0.18) + fade[None, None, :] * (chalk[:, :, None] * 0.18)
    albedo = np.clip(np.round(rgb), 0, 255).astype(np.uint8)

    height = np.clip(0.5 + (roller - 0.5) * 0.25 + (grain - 0.5) * 0.55, 0.0, 1.0)
    normal = height_to_normal(height, strength=2.2)

    rough = np.clip(0.76 + (grain - 0.5) * 0.12 + chalk * 0.08, 0.64, 0.92)
    rough_u8 = np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8)
    return albedo, normal, rough_u8


# =============================================================================
# 4. Corrugated Red Tin Roof Sheets (Vietnamese Ton Song Do)
# =============================================================================

def build_roof_metal(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 1024
    waves = 16  # 16 crisp trapezoidal metal ribs across tile width

    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    phase = (xx / N) * waves
    f = phase - np.floor(phase)  # [0, 1) per corrugation cycle

    # Authentic Vietnamese trapezoidal corrugated tin profile:
    # Crest plateau around f in [0.16, 0.34], sloped flanks, wide flat trough with subtle micro-rib at f=0.75
    rise = smoothstep(0.04, 0.17, f) * (1.0 - smoothstep(0.33, 0.46, f))
    micro_rib = smoothstep(0.69, 0.73, f) * (1.0 - smoothstep(0.77, 0.81, f)) * 0.18
    corrug = np.clip(rise + micro_rib, 0.0, 1.0)

    # Horizontal overlapping sheet seams placed cleanly at y=N/4 and y=3N/4 (so y=0 wraps smoothly)
    sheet_y = ((yy / N) * 2.0 + 0.5) % 2.0
    sy_f = sheet_y - np.floor(sheet_y)
    lap_step = smoothstep(0.0, 0.012, sy_f)
    lap_ao = 1.0 - 0.26 * (1.0 - smoothstep(0.0, 0.016, sy_f))

    # Subtle hex fasteners along crest centers near horizontal seams
    crest_cx = np.abs(f - 0.25) * (N / waves)
    seam_dy = sy_f * (N / 2.0)
    rivet_dist = np.sqrt(crest_cx ** 2 + (seam_dy - 16.0) ** 2)
    rivet = 1.0 - smoothstep(2.2, 4.0, rivet_dist)

    # Weathering, rainwater streaks along corrugation direction, subtle paint fade
    weather = periodic_fbm(N, N, 4, 8, octaves=4, persistence=0.55, seed=41)
    streaks = periodic_fbm(N, N, 2, 32, octaves=4, persistence=0.52, seed=42)
    micro = periodic_fbm(N, N, 48, 48, octaves=3, persistence=0.55, seed=43)

    base = anchors["roof"]  # ~ (184, 61, 48)
    crest_col = base + rgb_arr(22, 14, 11)
    trough_col = base - rgb_arr(34, 16, 12)
    dust_col = rgb_arr(128, 78, 62)

    rgb = trough_col[None, None, :] * (1.0 - corrug[:, :, None]) + crest_col[None, None, :] * corrug[:, :, None]
    # Rainwater dust settling lightly in troughs
    trough_dust = (1.0 - corrug) * smoothstep(0.45, 0.85, streaks) * 0.28
    rgb = rgb * (1.0 - trough_dust[:, :, None]) + dust_col[None, None, :] * trough_dust[:, :, None]
    rgb += (weather[:, :, None] - 0.5) * 18.0 + (micro[:, :, None] - 0.5) * 8.0
    rgb *= lap_ao[:, :, None]
    # Rivet highlights
    rgb = rgb * (1.0 - rivet[:, :, None] * 0.5) + rgb_arr(195, 185, 175)[None, None, :] * (rivet[:, :, None] * 0.5)

    albedo = np.clip(np.round(rgb), 0, 255).astype(np.uint8)

    height = np.clip(
        0.10 + corrug * 0.72 + lap_step * 0.08 + rivet * 0.10 + (micro - 0.5) * 0.025,
        0.0,
        1.0,
    )
    normal = resize_np(height_to_normal(height, strength=5.5), (512, 512))

    # Painted sheet metal: cleaner ridges ~0.42-0.52, dustier troughs ~0.65-0.75
    rough = np.clip(0.66 - corrug * 0.20 + trough_dust * 0.22 + (weather - 0.5) * 0.10, 0.36, 0.82)
    rough_u8 = resize_np(np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8), (512, 512))
    return albedo, normal, rough_u8


# =============================================================================
# 5. Weathered Campus Asphalt & Parking Concrete
# =============================================================================

def build_asphalt(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 1024
    broad = periodic_fbm(N, N, 4, 4, octaves=4, persistence=0.55, seed=51)
    med = periodic_fbm(N, N, 16, 16, octaves=4, persistence=0.58, seed=52)
    fine = periodic_fbm(N, N, 64, 64, octaves=4, persistence=0.62, seed=53)
    micro = periodic_fbm(N, N, 256, 256, octaves=2, persistence=0.65, seed=58)

    # Fine crushed mineral stone aggregate (sharp angular micro-specks, no large round bubbles!)
    rng = np.random.default_rng(54)
    sparkle_hi = (rng.random((N, N)) > 0.945).astype(np.float32) * rng.uniform(0.5, 1.0, (N, N)).astype(np.float32)
    sparkle_lo = (rng.random((N, N)) > 0.92).astype(np.float32) * rng.uniform(0.5, 1.0, (N, N)).astype(np.float32)
    # 2px aggregate chips via periodic roll union
    chip_hi = np.maximum(sparkle_hi, np.roll(sparkle_hi, 1, axis=1) * 0.7)
    chip_hi = np.maximum(chip_hi, np.roll(sparkle_hi, 1, axis=0) * 0.65)
    chip_lo = np.maximum(sparkle_lo, np.roll(sparkle_lo, 1, axis=1) * 0.7)

    # Fine cellular stone facets (dense 140x140 cells -> crisp 7px crushed gravel)
    _, edge_a, cid_a = periodic_voronoi(N, N, 128, 128, seed=55, jitter=0.92)
    stone_facet = smoothstep(0.02, 0.16, edge_a)

    # Subtle natural aged hairline cracks via high-freq warped ridge noise
    wx = (periodic_fbm(N, N, 8, 8, octaves=4, seed=56) - 0.5) * 0.30
    crack_field = np.abs(periodic_fbm(N, N, 6, 6, octaves=5, persistence=0.55, seed=57) + wx - 0.5)
    crack = (1.0 - smoothstep(0.0025, 0.009, crack_field)) * smoothstep(0.62, 0.85, broad)

    base = anchors["asphalt"]  # ~ (112, 115, 114)
    rgb = np.broadcast_to(base, (N, N, 3)).copy()
    # Natural weathered asphalt mottling (warm dusty concrete/tar tones)
    rgb += (broad[:, :, None] - 0.5) * 20.0
    rgb += (med[:, :, None] - 0.5) * 14.0
    rgb += (fine[:, :, None] - 0.5) * 22.0
    rgb += (micro[:, :, None] - 0.5) * 18.0
    # Crushed gravel facets & fine limestone/basalt speckles
    rgb += ((cid_a - 0.5) * 16.0 * stone_facet)[:, :, None]
    rgb += chip_hi[:, :, None] * rgb_arr(44, 42, 38)[None, None, :]
    rgb -= chip_lo[:, :, None] * rgb_arr(30, 31, 33)[None, None, :]
    # Subtle warm dust tint in weathered patches
    rgb += smoothstep(0.55, 0.90, broad)[:, :, None] * rgb_arr(7, 5, 2)[None, None, :]
    rgb *= (1.0 - crack[:, :, None] * 0.42)

    albedo = np.clip(np.round(rgb), 0, 255).astype(np.uint8)

    height = np.clip(
        0.48
        + (fine - 0.5) * 0.34
        + (micro - 0.5) * 0.24
        + (stone_facet - 0.5) * 0.18
        + chip_hi * 0.16
        - chip_lo * 0.12
        - crack * 0.32,
        0.0,
        1.0,
    )
    normal = resize_np(height_to_normal(height, strength=3.2), (512, 512))

    rough = np.clip(
        0.85 + (fine - 0.5) * 0.12 - chip_hi * 0.12 + crack * 0.08 - (broad - 0.5) * 0.08,
        0.66,
        0.97,
    )
    rough_u8 = resize_np(np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8), (512, 512))
    return albedo, normal, rough_u8


# =============================================================================
# 6. Natural Tropical Courtyard Lawn & Sports Turf Grass
# =============================================================================

def build_grass(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 1024
    broad = periodic_fbm(N, N, 4, 4, octaves=4, persistence=0.55, seed=61)
    clump = periodic_fbm(N, N, 16, 16, octaves=4, persistence=0.55, seed=62)
    soil_n = periodic_fbm(N, N, 64, 64, octaves=3, persistence=0.6, seed=63)

    # Rich mossy turf understory + subtle soil thatch base (lush sunlit campus green!)
    base_g = rgb_arr(92, 134, 58) * 0.72 + anchors["grass"] * 0.28
    soil = (
        rgb_arr(54, 78, 36) * (1.0 - broad[:, :, None] * 0.45)
        + rgb_arr(78, 108, 46) * (broad[:, :, None] * 0.45)
    )
    canvas = soil + (clump[:, :, None] - 0.5) * 22.0 + (soil_n[:, :, None] - 0.5) * 14.0
    h_buf = 0.20 + (clump - 0.5) * 0.14 + (soil_n - 0.5) * 0.08

    # Vectorized wrapped continuous grass blade stamping (34,000 smooth solid blades -> 100% seamless!)
    rng = np.random.default_rng(64)
    num_blades = 34000
    bx = rng.uniform(0, N, num_blades).astype(np.float32)
    by = rng.uniform(0, N, num_blades).astype(np.float32)
    angles = rng.uniform(0, 2.0 * math.pi, num_blades).astype(np.float32)
    lengths = rng.uniform(11.0, 24.0, num_blades).astype(np.float32)
    curv = rng.uniform(-0.42, 0.42, num_blades).astype(np.float32)
    b_type = rng.random(num_blades).astype(np.float32)

    order = np.argsort(b_type)
    bx, by, angles, lengths, curv, b_type = (
        bx[order], by[order], angles[order], lengths[order], curv[order], b_type[order]
    )

    is_dry = b_type < 0.055
    shade = np.clip((b_type - 0.055) / 0.945, 0.0, 1.0)
    blade_col = np.zeros((num_blades, 3), dtype=np.float32)
    blade_col[:, 0] = np.where(is_dry, 152.0, base_g[0] * (0.64 + 0.66 * shade))
    blade_col[:, 1] = np.where(is_dry, 138.0, base_g[1] * (0.66 + 0.58 * shade))
    blade_col[:, 2] = np.where(is_dry, 68.0, base_g[2] * (0.58 + 0.50 * shade))
    blade_col += rng.uniform(-9.0, 9.0, (num_blades, 3)).astype(np.float32)

    # 26 dense steps per blade (<1px spacing) so every blade is a smooth solid stroke!
    steps = 26
    cos_a = np.cos(angles)
    sin_a = np.sin(angles)
    perp_x = -sin_a
    perp_y = cos_a

    for s in range(steps):
        t = s / (steps - 1)
        dist = lengths * t
        bend = curv * lengths * (t * t) * 0.45
        px = np.round(bx + cos_a * dist + perp_x * bend).astype(np.int32) % N
        py = np.round(by + sin_a * dist + perp_y * bend).astype(np.int32) % N

        tip_gain = 0.74 + 0.44 * t
        c_step = blade_col * tip_gain
        bh = 0.24 + 0.52 * shade + 0.24 * t

        canvas[py, px] = canvas[py, px] * 0.18 + c_step * 0.82
        h_buf[py, px] = np.maximum(h_buf[py, px], bh)
        if t < 0.70:
            px2 = (px + np.round(perp_x).astype(np.int32)) % N
            py2 = (py + np.round(perp_y).astype(np.int32)) % N
            canvas[py2, px2] = canvas[py2, px2] * 0.35 + c_step * 0.65
            h_buf[py2, px2] = np.maximum(h_buf[py2, px2], bh * 0.94)
        if t < 0.35:
            px3 = (px - np.round(perp_x).astype(np.int32)) % N
            py3 = (py - np.round(perp_y).astype(np.int32)) % N
            canvas[py3, px3] = canvas[py3, px3] * 0.48 + c_step * 0.52

    # Organic sunlit & shaded lawn variation
    canvas *= (0.88 + 0.26 * broad[:, :, None])
    albedo = np.clip(np.round(canvas), 0, 255).astype(np.uint8)

    h_buf = np.clip(h_buf, 0.0, 1.0)
    normal = resize_np(height_to_normal(h_buf, strength=2.8), (512, 512))

    rough = np.clip(0.91 - (h_buf - 0.3) * 0.15 + (soil_n - 0.5) * 0.08, 0.76, 0.96)
    rough_u8 = resize_np(np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8), (512, 512))
    return albedo, normal, rough_u8


# =============================================================================
# 7. Red Clay Bricks for Fountain & Planter Curbs
# =============================================================================

def build_brick_border(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 512
    rows = 8
    cols = 4
    rh = N / rows
    cw = N / cols

    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)

    # Slight organic mortar-line wobble (periodic!)
    wob_x = (periodic_fbm(N, N, 8, 8, octaves=3, seed=71) - 0.5) * 4.0
    wob_y = (periodic_fbm(N, N, 8, 8, octaves=3, seed=72) - 0.5) * 2.6

    wy = (yy + wob_y) % N
    row_idx = np.floor(wy / rh).astype(np.int32) % rows
    # Running bond half-brick stagger on odd rows
    stagger = (row_idx % 2) * (cw * 0.5)
    wx = (xx + wob_x + stagger) % N
    col_idx = np.floor(wx / cw).astype(np.int32) % cols

    fy = (wy % rh) / rh  # [0, 1)
    fx = (wx % cw) / cw  # [0, 1)

    # Distance to mortar joint
    dy = np.minimum(fy, 1.0 - fy)
    dx = np.minimum(fx, 1.0 - fx)
    # Match physical mortar thickness (~6px on 512px -> ~0.095 of row height, ~0.048 of col width)
    m_y = smoothstep(0.055, 0.13, dy)
    m_x = smoothstep(0.028, 0.068, dx)
    brick_mask = m_x * m_y

    # Porous kiln-fired clay surface texture
    pores = periodic_fbm(N, N, 32, 32, octaves=4, persistence=0.62, seed=73)
    rough_clay = periodic_fbm(N, N, 12, 12, octaves=4, persistence=0.55, seed=74)
    speck = periodic_fbm(N, N, 96, 96, octaves=2, seed=75)

    # Per-brick kiln firing variation (some bricks darker toasted clay, some bright terracotta)
    rng = np.random.default_rng(76)
    b_val = rng.uniform(-24.0, 20.0, (rows, cols)).astype(np.float32)
    b_warm = rng.uniform(-10.0, 12.0, (rows, cols)).astype(np.float32)
    b_h = rng.uniform(-0.06, 0.06, (rows, cols)).astype(np.float32)
    # Occasional dark kiln-charred brick
    charred = rng.random((rows, cols)) < 0.14
    b_val = np.where(charred, b_val - 22.0, b_val)

    base = anchors["brick"]  # ~ (156, 79, 51)
    brick_rgb = np.broadcast_to(base, (N, N, 3)).copy()
    brick_rgb[:, :, 0] += b_val[row_idx, col_idx] + b_warm[row_idx, col_idx] + (rough_clay - 0.5) * 26.0 + (pores - 0.5) * 18.0
    brick_rgb[:, :, 1] += b_val[row_idx, col_idx] * 0.65 + (rough_clay - 0.5) * 16.0 + (pores - 0.5) * 12.0
    brick_rgb[:, :, 2] += b_val[row_idx, col_idx] * 0.48 - b_warm[row_idx, col_idx] * 0.2 + (rough_clay - 0.5) * 12.0 + (pores - 0.5) * 10.0

    # Slight edge chipping / lighter exposed clay dust near edges
    edge_wear = (1.0 - smoothstep(0.10, 0.24, np.minimum(dy * 2.0, dx * 4.0))) * brick_mask
    brick_rgb += edge_wear[:, :, None] * 10.0

    mortar_rgb = rgb_arr(92, 82, 74)[None, None, :] + (speck[:, :, None] - 0.5) * 24.0 + (rough_clay[:, :, None] - 0.5) * 14.0

    ao = 0.72 + 0.28 * smoothstep(0.0, 0.35, brick_mask)
    albedo = (brick_rgb * brick_mask[:, :, None] + mortar_rgb * (1.0 - brick_mask[:, :, None])) * ao[:, :, None]
    albedo = np.clip(np.round(albedo), 0, 255).astype(np.uint8)

    height = np.clip(
        0.10 + brick_mask * (0.72 + b_h[row_idx, col_idx] + (rough_clay - 0.5) * 0.14 + (pores - 0.5) * 0.14)
        + (1.0 - brick_mask) * (speck * 0.08),
        0.0,
        1.0,
    )
    normal = height_to_normal(height, strength=4.5)

    rough = np.clip(0.95 * (1.0 - brick_mask) + brick_mask * (0.83 + (pores - 0.5) * 0.14), 0.72, 0.97)
    rough_u8 = np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8)
    return albedo, normal, rough_u8


# =============================================================================
# 8. Warm Varnished School Desk Wood Grain
# =============================================================================

def build_wood_desk() -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 512
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)

    # Asymmetric periodic domain warp (fx>=3 so there is ZERO mirror symmetry!)
    warp1 = periodic_fbm(N, N, 8, 3, octaves=4, persistence=0.52, seed=81)
    warp2 = periodic_fbm(N, N, 18, 5, octaves=3, persistence=0.50, seed=82)
    fibers = periodic_fbm(N, N, 72, 6, octaves=4, persistence=0.58, seed=83)
    pores = periodic_fbm(N, N, 140, 14, octaves=2, persistence=0.60, seed=84)
    broad_tone = periodic_fbm(N, N, 6, 3, octaves=3, persistence=0.50, seed=85)

    # 3 laminated school-desk timber staves (seams at y=N/6, 3N/6, 5N/6 -> wraps cleanly across y=0!)
    stave_idx = ((np.floor((yy / N) * 3.0 + 0.5).astype(np.int32)) % 3)
    s_pos = ((yy / N) * 3.0 + 0.5) % 1.0
    seam_d = np.minimum(s_pos, 1.0 - s_pos) * (N / 3.0)
    seam_mask = smoothstep(0.6, 2.6, seam_d)

    # Shift grain along X per stave so adjacent laminated boards never align artificially
    stave_phase = np.array([0.0, 0.37, 0.71], dtype=np.float32)[stave_idx]
    stave_shift = np.array([0, 173, 341], dtype=np.int32)
    warp1_s = np.empty_like(warp1)
    fibers_s = np.empty_like(fibers)
    for k in range(3):
        m = stave_idx == k
        warp1_s[m] = np.roll(warp1, int(stave_shift[k]), axis=1)[m]
        fibers_s[m] = np.roll(fibers, int(stave_shift[k]), axis=1)[m]

    # Refined straight-to-gentle-cathedral furniture-grade acacia wood rings
    ring_coord = (yy / N) * 21.0 + (warp1_s - 0.5) * 2.1 + (warp2 - 0.5) * 0.55 + stave_phase
    rings = 0.5 + 0.5 * np.sin(ring_coord * 2.0 * math.pi)
    rings = np.power(rings, 0.58)
    fine_ring = 0.5 + 0.5 * np.sin(ring_coord * 6.0 * math.pi)

    # Warm varnished honey-acacia desk wood palette
    light_wood = rgb_arr(216, 162, 98)
    dark_ring = rgb_arr(156, 102, 52)
    pore_col = rgb_arr(116, 72, 36)

    rgb = dark_ring[None, None, :] * (1.0 - rings[:, :, None]) + light_wood[None, None, :] * rings[:, :, None]
    rgb += (fine_ring[:, :, None] - 0.5) * 10.0
    stave_tint = np.array([[-6, -5, -3], [5, 4, 2], [-1, 0, 1]], dtype=np.float32)[stave_idx]
    rgb += stave_tint + (broad_tone[:, :, None] - 0.5) * 14.0
    rgb += (fibers_s[:, :, None] - 0.5) * 22.0
    pore_mask = smoothstep(0.72, 0.93, pores) * 0.30
    rgb = rgb * (1.0 - pore_mask[:, :, None]) + pore_col[None, None, :] * pore_mask[:, :, None]
    rgb *= (0.78 + 0.22 * seam_mask[:, :, None])

    albedo = np.clip(np.round(rgb), 0, 255).astype(np.uint8)

    height = np.clip(
        0.55 + (rings - 0.5) * 0.12 + (fibers_s - 0.5) * 0.24 - pore_mask * 0.22 - (1.0 - seam_mask) * 0.26,
        0.0,
        1.0,
    )
    normal = height_to_normal(height, strength=2.0)

    # Warm satin polyurethane varnish: smooth surface ~0.42-0.52, pores ~0.66
    rough = np.clip(0.46 + (1.0 - rings) * 0.06 + pore_mask * 0.22 + (1.0 - seam_mask) * 0.24, 0.36, 0.78)
    rough_u8 = np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8)
    return albedo, normal, rough_u8


# =============================================================================
# 9. Thap Tri Thuc Warm Sandstone / Brushed Bronze-Gold Cladding
# =============================================================================

def build_stone_tower(anchors: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    N = 512
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)

    # 4 architectural cladding courses vertically (shifted half-course so y=0 wraps seamlessly!)
    courses = 4
    ch = N / courses
    yy_s = (yy + ch * 0.5) % N
    course_idx = np.floor(yy_s / ch).astype(np.int32) % courses
    fy = (yy_s % ch) / ch
    dy = np.minimum(fy, 1.0 - fy)
    joint_mask = smoothstep(0.012, 0.036, dy)

    # Fine horizontal brushed champagne-bronze / travertine sandstone grain
    brush = periodic_fbm(N, N, 64, 8, octaves=4, persistence=0.58, seed=91)
    mineral = periodic_fbm(N, N, 12, 12, octaves=4, persistence=0.55, seed=92)
    vein = periodic_fbm(N, N, 16, 4, octaves=3, persistence=0.52, seed=93)

    rng = np.random.default_rng(94)
    c_tone = rng.uniform(-8.0, 8.0, courses).astype(np.float32)

    base = anchors["stone_tower"]  # ~ (198, 160, 108)
    hi = base + rgb_arr(22, 19, 14)
    patina = base - rgb_arr(30, 26, 20)

    rgb = patina[None, None, :] * (1.0 - mineral[:, :, None]) + hi[None, None, :] * mineral[:, :, None]
    rgb += c_tone[course_idx][:, :, None]
    rgb += (brush[:, :, None] - 0.5) * 16.0 + (vein[:, :, None] - 0.5) * 14.0
    # Subtle bevel highlight above joint and dark recess in joint
    rgb *= (0.68 + 0.32 * joint_mask[:, :, None])

    albedo = np.clip(np.round(rgb), 0, 255).astype(np.uint8)

    height = np.clip(
        0.15 + joint_mask * (0.68 + (brush - 0.5) * 0.14 + (mineral - 0.5) * 0.12),
        0.0,
        1.0,
    )
    normal = height_to_normal(height, strength=2.6)

    # Satin brushed sandstone/bronze sheen ~0.44-0.60, joints ~0.78
    rough = np.clip(0.51 + (mineral - 0.5) * 0.14 + (brush - 0.5) * 0.08 + (1.0 - joint_mask) * 0.28, 0.38, 0.85)
    rough_u8 = np.clip(np.round(rough * 255.0), 0, 255).astype(np.uint8)
    return albedo, normal, rough_u8


# =============================================================================
# 10. Authentic Thap Tri Thuc Roman-Numeral Clock Face (512x512)
# =============================================================================

def _load_serif_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\timesbd.ttf" if bold else r"C:\Windows\Fonts\times.ttf",
        r"C:\Windows\Fonts\georgiab.ttf" if bold else r"C:\Windows\Fonts\georgia.ttf",
        r"C:\Windows\Fonts\cambriab.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_clock_face() -> np.ndarray:
    """
    Supersampled 1024->512 authentic Roman-numeral clock dial matching Thap Tri Thuc
    (qdnd_03 & vuthu_02): obsidian recessed square housing, stepped metallic gold bezel,
    warm ivory dial, crisp minute track, radially aligned serif Roman numerals,
    subtle 'THPT NGUYEN TRAI / 1965 - 2025' medallion, and ornate bronze clock hands.
    """
    S = 1024
    cx = cy = S / 2.0

    # Background: deep obsidian-charcoal recessed housing matching real Thap Tri Thuc clock box
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx = (xx - cx) / (S * 0.5)
    dy = (yy - cy) / (S * 0.5)
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)

    # Subtle diagonal light sheen across gold bezel & ivory dial
    light_dir = np.cos(ang + 0.85) * 0.5 + 0.5

    # 1. Dark recessed frame
    bg = np.zeros((S, S, 3), dtype=np.float32)
    bg[:, :, 0] = 28.0 + (1.0 - np.clip(r * 0.5, 0, 1)) * 8.0
    bg[:, :, 1] = 31.0 + (1.0 - np.clip(r * 0.5, 0, 1)) * 8.0
    bg[:, :, 2] = 36.0 + (1.0 - np.clip(r * 0.5, 0, 1)) * 9.0

    # 2. Stepped metallic gold bezel (r in [0.80, 0.94])
    outer_bezel = (r <= 0.945) & (r >= 0.805)
    bezel_t = np.clip((r - 0.805) / (0.945 - 0.805), 0.0, 1.0)
    # Molded profile: raised ridge at 0.35 and 0.78
    bezel_prof = 0.55 + 0.45 * np.sin(bezel_t * math.pi) + 0.16 * np.sin(bezel_t * 3.0 * math.pi)
    gold_shade = np.clip(bezel_prof * (0.74 + 0.40 * light_dir), 0.35, 1.25)
    gold_rgb = np.stack([
        np.clip(218.0 * gold_shade, 0, 255),
        np.clip(174.0 * gold_shade, 0, 255),
        np.clip(92.0 * gold_shade, 0, 255),
    ], axis=-1)

    # Soft cast shadow from bezel onto dark housing
    bezel_shadow = np.exp(-((np.maximum(r - 0.945, 0.0)) / 0.035) ** 2) * (r > 0.945)
    bg *= (1.0 - bezel_shadow[:, :, None] * 0.55)
    bg = np.where(outer_bezel[:, :, None], gold_rgb, bg)

    # 3. Warm ivory clock dial (r < 0.805) with gentle inner rim shadow & subtle parchment glow
    dial_mask = r < 0.808
    dial_vig = np.clip(r / 0.808, 0.0, 1.0)
    inner_lip_ao = 1.0 - 0.16 * smoothstep(0.73, 0.808, r)
    ivory = np.stack([
        (247.0 - 15.0 * (dial_vig ** 1.8)) * inner_lip_ao,
        (240.0 - 21.0 * (dial_vig ** 1.8)) * inner_lip_ao,
        (216.0 - 30.0 * (dial_vig ** 1.8)) * inner_lip_ao,
    ], axis=-1)
    bg = np.where(dial_mask[:, :, None], ivory, bg)

    img = Image.fromarray(np.clip(np.round(bg), 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img, "RGBA")

    ink_dark = (36, 30, 24, 255)
    ink_bronze = (122, 92, 46, 255)
    ink_gold = (182, 140, 66, 255)

    # Concentric precision rings
    def draw_ring(rad_frac: float, width: int, color: Tuple[int, int, int, int]) -> None:
        rad = rad_frac * (S * 0.5)
        draw.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), outline=color, width=width)

    draw_ring(0.804, 5, (118, 86, 38, 255))
    draw_ring(0.772, 4, ink_dark)
    draw_ring(0.728, 3, ink_dark)
    draw_ring(0.515, 3, ink_bronze)
    draw_ring(0.495, 2, ink_gold)
    draw_ring(0.320, 2, (194, 164, 108, 170))

    # 60-minute railroad track ticks between r=0.728 and r=0.772
    for m in range(60):
        a = math.radians(m * 6.0 - 90.0)
        is_hr = (m % 5 == 0)
        r0 = (0.718 if is_hr else 0.730) * (S * 0.5)
        r1 = 0.772 * (S * 0.5)
        x0, y0 = cx + math.cos(a) * r0, cy + math.sin(a) * r0
        x1, y1 = cx + math.cos(a) * r1, cy + math.sin(a) * r1
        draw.line((x0, y0, x1, y1), fill=ink_dark, width=7 if is_hr else 3)

    # Radially aligned crisp serif Roman numerals around the chapter ring (r=0.625)
    numerals = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"]
    font_num = _load_serif_font(size=66, bold=True)
    for idx, text in enumerate(numerals):
        deg = idx * 30.0
        a = math.radians(deg - 90.0)
        rad = 0.622 * (S * 0.5)
        tx = cx + math.cos(a) * rad
        ty = cy + math.sin(a) * rad

        # Render onto small transparent tile and rotate cleanly
        tile = Image.new("RGBA", (220, 120), (0, 0, 0, 0))
        td = ImageDraw.Draw(tile)
        bbox = td.textbbox((0, 0), text, font=font_num)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        td.text((110 - tw / 2 - bbox[0], 60 - th / 2 - bbox[1]), text, font=font_num, fill=ink_dark)

        # Classic clock convention: top half upright inward, or radial outward (classic tower clock!)
        rot_angle = -deg
        rotated = tile.rotate(rot_angle, resample=Image.Resampling.BICUBIC, expand=True)
        rw, rh = rotated.size
        img.paste(rotated, (int(round(tx - rw / 2)), int(round(ty - rh / 2))), rotated)

    # Re-create draw after pastes
    draw = ImageDraw.Draw(img, "RGBA")

    # Subtle authentic school emblem inscription cleanly above/below the 10:10 clock hands
    font_top = _load_serif_font(size=22, bold=True)
    font_sub = _load_serif_font(size=19, bold=False)
    for txt, y_off, fnt, col in [
        ("THPT NGUYỄN TRÃI", -142, font_top, (108, 80, 38, 225)),
        ("VŨ THƯ", -114, font_sub, (124, 94, 50, 205)),
        ("1965 • 2025", 96, font_sub, (116, 86, 44, 215)),
    ]:
        bb = draw.textbbox((0, 0), txt, font=fnt)
        tw = bb[2] - bb[0]
        draw.text((cx - tw / 2 - bb[0], cy + y_off), txt, font=fnt, fill=col)

    # Ornate classic clock hands (10:10 balanced aesthetic, matching classic tower clocks)
    def draw_hand(angle_deg: float, length: float, tail: float, base_w: float, tip_w: float) -> None:
        a = math.radians(angle_deg - 90.0)
        ca, sa = math.cos(a), math.sin(a)
        px, py = -sa, ca

        def pts(ox: float, oy: float):
            return [
                (cx + ox - ca * tail + px * (base_w * 0.55), cy + oy - sa * tail + py * (base_w * 0.55)),
                (cx + ox + ca * (length * 0.72) + px * (base_w * 0.65), cy + oy + sa * (length * 0.72) + py * (base_w * 0.65)),
                (cx + ox + ca * length, cy + oy + sa * length),
                (cx + ox + ca * (length * 0.72) - px * (base_w * 0.65), cy + oy + sa * (length * 0.72) - py * (base_w * 0.65)),
                (cx + ox - ca * tail - px * (base_w * 0.55), cy + oy - sa * tail - py * (base_w * 0.55)),
            ]

        # Soft drop shadow
        draw.polygon(pts(6, 8), fill=(35, 28, 18, 75))
        # Main dark-bronze hand
        draw.polygon(pts(0, 0), fill=(32, 26, 22, 255), outline=(145, 112, 56, 220))
        # Gold center rib
        draw.line(
            (cx - ca * (tail * 0.5), cy - sa * (tail * 0.5), cx + ca * (length * 0.82), cy + sa * (length * 0.82)),
            fill=(196, 154, 78, 220),
            width=max(2, int(tip_w)),
        )

    draw_hand(305.0, length=215.0, tail=52.0, base_w=16.0, tip_w=3.0)  # Hour hand (~10:10)
    draw_hand(60.0, length=310.0, tail=64.0, base_w=12.0, tip_w=2.0)   # Minute hand (:10)

    # Central brass boss cap
    draw.ellipse((cx - 24, cy - 24, cx + 24, cy + 24), fill=(52, 40, 26, 255))
    draw.ellipse((cx - 19, cy - 19, cx + 19, cy + 19), fill=(214, 172, 88, 255), outline=(120, 88, 36, 255), width=3)
    draw.ellipse((cx - 8, cy - 8, cx + 8, cy + 8), fill=(245, 220, 148, 255))

    # Downsample 1024 -> 512 with crisp LANCZOS anti-aliasing
    final = img.resize((512, 512), Image.Resampling.LANCZOS)
    return np.asarray(final, dtype=np.uint8)


# =============================================================================
# 11. Realistic Tropical Multi-Leaf Branch Cluster (512x512 RGBA)
# =============================================================================

def _draw_single_leaf(
    canvas: Image.Image,
    cx: float,
    cy: float,
    length: float,
    width: float,
    angle_rad: float,
    base_rgb: Tuple[int, int, int],
    sun_rgb: Tuple[int, int, int],
    vein_rgb: Tuple[int, int, int],
    bend: float = 0.08,
) -> None:
    """Draw a realistic shaded lanceolate/elliptical tropical leaf with midrib & lateral veins."""
    pad = int(max(length, width) * 1.45) + 16
    tw = th = pad * 2
    tile = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile, "RGBA")

    # Build top & bottom halves along +X from stem (pad - len*0.45) to tip (pad + len*0.55)
    n_pts = 18
    x0 = pad - length * 0.42
    top_pts = []
    bot_pts = []
    mid_pts = []
    for i in range(n_pts + 1):
        t = i / n_pts  # 0=base, 1=tip
        # Tropical lanceolate profile: fuller near 0.38, gracefully pointed tip
        w_prof = math.sin(math.pi * (t ** 0.78)) * (1.0 - 0.14 * t)
        x = x0 + t * length
        y_mid = pad + bend * length * math.sin(math.pi * t)
        hw = width * 0.5 * w_prof
        mid_pts.append((x, y_mid))
        top_pts.append((x, y_mid - hw))
        bot_pts.append((x, y_mid + hw))

    # Full leaf silhouette (slightly darker underside/base)
    outline = top_pts + list(reversed(bot_pts))
    d.polygon(outline, fill=(*base_rgb, 255))

    # Sunlit upper half-blade for natural 3D leaf fold & volume
    upper_half = top_pts + list(reversed(mid_pts))
    d.polygon(upper_half, fill=(*sun_rgb, 235))

    # Soft dark edge contour for definition when layered
    edge_col = (max(0, base_rgb[0] - 24), max(0, base_rgb[1] - 26), max(0, base_rgb[2] - 18), 220)
    d.line(outline + [outline[0]], fill=edge_col, width=2)

    # Central midrib vein (subtle organic blend, tapers from stem to tip)
    for i in range(len(mid_pts) - 1):
        t = i / (len(mid_pts) - 1)
        vw = max(1, int(round(2.8 * (1.0 - t * 0.72))))
        d.line((mid_pts[i], mid_pts[i + 1]), fill=(*vein_rgb, 155), width=vw)

    # Delicate angled lateral veins
    for frac in (0.22, 0.36, 0.50, 0.64, 0.76):
        idx = int(frac * n_pts)
        mx, my = mid_pts[idx]
        idx2 = min(n_pts - 1, idx + 2)
        tx, ty = top_pts[idx2]
        bx, by = bot_pts[idx2]
        d.line((mx, my, mx + (tx - mx) * 0.74, my + (ty - my) * 0.74), fill=(*vein_rgb, 85), width=1)
        d.line((mx, my, mx + (bx - mx) * 0.74, my + (by - my) * 0.74), fill=(*vein_rgb, 70), width=1)

    # Petiole stem at base
    d.line((x0 - length * 0.14, pad, x0 + 6, pad), fill=(68, 52, 32, 245), width=4)

    # Rotate & composite onto main canvas
    rot = tile.rotate(-math.degrees(angle_rad), resample=Image.Resampling.BICUBIC, expand=True)
    rw, rh = rot.size
    canvas.alpha_composite(rot, (int(round(cx - rw / 2)), int(round(cy - rh / 2))))


def build_foliage_leaf() -> np.ndarray:
    """
    Supersampled 1024->512 RGBA realistic multi-leaf tropical branch cluster for
    alpha-tested / layered tree canopies. Every leaf attaches cleanly to a branching
    woody twig (zero floating leaves!) with RGB edge dilation for zero mipmap halos.
    """
    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    rng = np.random.default_rng(118)

    cx, cy = S * 0.5, S * 0.52

    # 1. Lush radial branching twig skeleton (generously fills 512x512 card with ~24px safety margin)
    twig_branches = [
        ((cx, cy + 310), (cx - 10, cy - 10), 13),
        ((cx - 6, cy + 160), (cx - 295, cy - 55), 9),
        ((cx - 4, cy + 145), (cx + 305, cy - 45), 9),
        ((cx - 10, cy + 35), (cx - 245, cy - 280), 8),
        ((cx - 4, cy + 25), (cx + 235, cy - 285), 8),
        ((cx - 6, cy + 15), (cx + 8, cy - 340), 7),
        ((cx - 140, cy + 45), (cx - 345, cy + 120), 6),
        ((cx + 150, cy + 50), (cx + 345, cy + 125), 6),
        ((cx - 8, cy + 195), (cx - 175, cy + 295), 6),
        ((cx + 2, cy + 195), (cx + 185, cy + 290), 6),
    ]
    for p0, p1, w in twig_branches:
        draw.line((p0[0], p0[1], p1[0], p1[1]), fill=(64, 46, 30, 255), width=w)
        draw.line((p0[0] - 2, p0[1], p1[0] - 2, p1[1]), fill=(92, 68, 44, 180), width=max(2, w // 3))

    # 2. Place 86 attached leaves directly along the woody twigs in 3 realistic depth tiers
    leaves = []
    for p0, p1, _ in twig_branches:
        bx_v = p1[0] - p0[0]
        by_v = p1[1] - p0[1]
        b_ang = math.atan2(by_v, bx_v)
        n_pairs = 4
        for k in range(n_pairs):
            t = 0.24 + (k / n_pairs) * 0.72
            ax = p0[0] + bx_v * t
            ay = p0[1] + by_v * t
            for side in (-1, 1):
                tier = int(rng.choice([0, 1, 1, 2]))
                spread = side * rng.uniform(0.42, 0.92) + rng.uniform(-0.12, 0.12)
                l_ang = b_ang + spread
                length = rng.uniform(130.0, 195.0) * (1.0 - 0.15 * t)
                width = length * rng.uniform(0.36, 0.46)
                # Anchor leaf base right onto the twig node!
                lx = ax + math.cos(l_ang) * (length * 0.44)
                ly = ay + math.sin(l_ang) * (length * 0.44)
                if 75 < lx < S - 75 and 75 < ly < S - 75:
                    leaves.append((tier, lx, ly, length, width, l_ang, rng.uniform(-0.10, 0.10)))
        # Terminal tip leaf at branch end
        t_len = rng.uniform(125.0, 168.0)
        t_wid = t_len * rng.uniform(0.38, 0.46)
        tx = p1[0] + math.cos(b_ang) * (t_len * 0.40)
        ty = p1[1] + math.sin(b_ang) * (t_len * 0.40)
        if 75 < tx < S - 75 and 75 < ty < S - 75:
            leaves.append((2, tx, ty, t_len, t_wid, b_ang + rng.uniform(-0.18, 0.18), rng.uniform(-0.08, 0.08)))

    # Add dense sunlit crown rosette in the center to give lush volume
    for i in range(18):
        theta = (i / 18.0) * 2.0 * math.pi + rng.uniform(-0.18, 0.18)
        rad = rng.uniform(35.0, 145.0)
        lx = cx + math.cos(theta) * rad
        ly = cy + math.sin(theta) * rad
        length = rng.uniform(118.0, 168.0)
        width = length * rng.uniform(0.38, 0.48)
        tier = 1 if i % 3 == 0 else 2
        leaves.append((tier, lx, ly, length, width, theta + rng.uniform(-0.35, 0.35), rng.uniform(-0.09, 0.09)))

    # Sort back-to-front by depth tier (dark shaded understory -> mid lush -> sunlit crown)
    leaves.sort(key=lambda item: item[0])

    palettes = [
        ((30, 64, 26), (44, 84, 34), (72, 108, 48)),
        ((52, 98, 36), (72, 124, 46), (108, 148, 62)),
        ((82, 130, 46), (112, 162, 58), (150, 186, 82)),
    ]

    for tier, lx, ly, length, width, ang, bend in leaves:
        b_col, s_col, v_col = palettes[tier]
        jitter = rng.integers(-8, 9, size=3)
        b_c = tuple(int(np.clip(b_col[k] + jitter[k], 10, 245)) for k in range(3))
        s_c = tuple(int(np.clip(s_col[k] + jitter[k], 10, 245)) for k in range(3))
        v_c = tuple(int(np.clip(v_col[k] + jitter[k] // 2, 15, 250)) for k in range(3))
        _draw_single_leaf(img, lx, ly, length, width, ang, b_c, s_c, v_c, bend=bend)

    # Downsample 1024 -> 512 RGBA and dilate RGB into alpha==0 to eliminate dark/white mipmap fringes
    small = img.resize((512, 512), Image.Resampling.LANCZOS)
    rgba = np.asarray(small, dtype=np.uint8)
    return dilate_rgba_rgb(rgba, iterations=14)


# =============================================================================
# Main Pipeline & Verification
# =============================================================================

def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    anchors = load_photo_anchors()

    print("Calibrated campus color anchors (RGB):")
    for k, v in anchors.items():
        print(f"  {k:12s}: ({v[0]:.0f}, {v[1]:.0f}, {v[2]:.0f})")

    pbr_jobs = [
        ("courtyard_tile", lambda: build_courtyard_tile(anchors), 86, 84, 82),
        ("plaster_cream", lambda: build_plaster_cream(anchors), 85, 82, 80),
        ("pillar_red", lambda: build_pillar_red(anchors), 86, 82, 80),
        ("roof_metal", lambda: build_roof_metal(anchors), 86, 84, 80),
        ("asphalt", lambda: build_asphalt(anchors), 84, 82, 80),
        ("grass", lambda: build_grass(anchors), 85, 82, 80),
        ("brick_border", lambda: build_brick_border(anchors), 86, 84, 80),
        ("wood_desk", lambda: build_wood_desk(), 86, 82, 80),
        ("stone_tower", lambda: build_stone_tower(anchors), 86, 82, 80),
    ]

    manifest = []
    total_bytes = 0

    for name, fn, q_alb, q_nrm, q_rgh in pbr_jobs:
        albedo, normal, rough = fn()
        seam_err = verify_seamless(albedo, name)
        for suffix, arr, q in (
            ("albedo", albedo, q_alb),
            ("normal", normal, q_nrm),
            ("roughness", rough, q_rgh),
        ):
            fname = f"{name}_{suffix}.webp"
            fsize = save_webp(arr, OUT_DIR / fname, quality=q)
            total_bytes += fsize
            h, w = arr.shape[:2]
            manifest.append((fname, f"{w}x{h}", fsize, seam_err if suffix == "albedo" else None))
            print(f"  wrote {fname:32s} {w}x{h:4d}  {fsize/1024:6.1f} KB" + (f"  (seam_diff={seam_err:.2f})" if suffix == "albedo" else ""))

    # Standalone hero textures: clock_face.webp & foliage_leaf.webp
    clock = build_clock_face()
    c_size = save_webp(clock, OUT_DIR / "clock_face.webp", quality=90)
    total_bytes += c_size
    manifest.append(("clock_face.webp", "512x512", c_size, None))
    print(f"  wrote {'clock_face.webp':32s} 512x512   {c_size/1024:6.1f} KB")

    foliage = build_foliage_leaf()
    f_size = save_webp(foliage, OUT_DIR / "foliage_leaf.webp", quality=88)
    total_bytes += f_size
    manifest.append(("foliage_leaf.webp", "512x512", f_size, None))
    print(f"  wrote {'foliage_leaf.webp':32s} 512x512   {f_size/1024:6.1f} KB (RGBA)")

    total_mb = total_bytes / (1024 * 1024)
    print(f"\nDONE: {len(manifest)} textures in {OUT_DIR} | Total = {total_mb:.2f} MB ({total_bytes:,} bytes)")
    if total_mb >= 6.0:
        raise RuntimeError(f"Total texture size {total_mb:.2f} MB exceeds 6.0 MB budget!")


if __name__ == "__main__":
    main()
