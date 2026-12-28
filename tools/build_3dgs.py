#!/usr/bin/env python3
"""
End-to-end reproducible 3D Gaussian Splatting (3DGS) build pipeline
for THPT Nguyen Trai Online (Windows + COLMAP CPU + Brush Vulkan).

Pipeline stages:
  1. extract : ffmpeg frame extraction (optional watermark crop) + Laplacian sharpness bucket selection
  2. sfm     : COLMAP feature_extractor -> sequential + exhaustive matching -> mapper -> image_undistorter
  3. train   : Brush headless Vulkan 3DGS training -> binary .ply export
  4. export  : COLMAP-to-campus.js canonical alignment, floater pruning, 32B .splat packing, campus.json & diagnostic overlay

Usage:
  tools\\.venv\\Scripts\\python.exe tools\\build_3dgs.py
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import Dict, List, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_VIDEO = (
    ROOT
    / "Nguyen_Trai_danh_muc_tu_lieu"
    / "Tu_lieu_3D"
    / "08_Video"
    / "Video_3DGS"
    / "04_2024-04-08_Flycam_SanVang_jxCPtlGpSZw.mkv"
)
COLMAP_EXE = ROOT / "tools" / "bin" / "colmap" / "bin" / "colmap.exe"
BRUSH_EXE = ROOT / "tools" / "bin" / "brush" / "brush_app.exe"
OUT_SPLAT = ROOT / "site" / "assets" / "splats" / "campus.splat"
OUT_JSON = ROOT / "site" / "assets" / "splats" / "campus.json"

SH_C0 = 0.28209479177387814


def log(msg: str) -> None:
    print(f"[3dgs] {msg}", flush=True)


def run_cmd(cmd: List[str], cwd: Path | None = None, capture: bool = False) -> subprocess.CompletedProcess:
    log("RUN: " + " ".join(str(c) for c in cmd))
    t0 = time.time()
    proc = subprocess.run(
        [str(c) for c in cmd],
        cwd=str(cwd) if cwd else None,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.STDOUT if capture else None,
        text=True,
        check=False,
    )
    dt = time.time() - t0
    if proc.returncode != 0:
        if capture and proc.stdout:
            print(proc.stdout[-4000:], flush=True)
        raise RuntimeError(f"Command failed (exit {proc.returncode}) after {dt:.1f}s: {cmd[0]}")
    log(f"OK ({dt:.1f}s)")
    return proc


# ---------------------------------------------------------------------------
# Stage 1: Frame extraction & Laplacian sharpness filtering
# ---------------------------------------------------------------------------
def stage_extract(
    video_path: Path,
    work_dir: Path,
    extract_fps: float,
    target_frames: int,
    crop_bottom_pct: float,
    max_width: int,
) -> Dict:
    raw_dir = work_dir / "raw_frames"
    img_dir = work_dir / "images"
    if raw_dir.exists():
        shutil.rmtree(raw_dir)
    if img_dir.exists():
        shutil.rmtree(img_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)
    img_dir.mkdir(parents=True, exist_ok=True)

    vf_parts = [f"fps={extract_fps:.4f}"]
    if crop_bottom_pct > 0.0:
        keep_h = 1.0 - crop_bottom_pct / 100.0
        vf_parts.append(f"crop=iw:floor(ih*{keep_h:.4f}/2)*2:0:0")
    if max_width > 0:
        vf_parts.append(f"scale='min(iw,{max_width})':-2:flags=lanczos")

    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-v",
            "warning",
            "-i",
            str(video_path),
            "-vf",
            ",".join(vf_parts),
            "-q:v",
            "2",
            str(raw_dir / "raw_%05d.jpg"),
        ]
    )

    raw_files = sorted(raw_dir.glob("raw_*.jpg"))
    if not raw_files:
        raise RuntimeError(f"No frames extracted from {video_path}")
    log(f"Extracted {len(raw_files)} candidate frames; scoring sharpness (Laplacian variance)...")

    scored: List[Tuple[int, Path, float]] = []
    for idx, fpath in enumerate(raw_files):
        gray = cv2.imread(str(fpath), cv2.IMREAD_GRAYSCALE)
        if gray is None:
            continue
        score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        scored.append((idx, fpath, score))

    # Stratified temporal bucket selection: pick sharpest frame per time window
    # to guarantee both crisp detail and continuous camera overlap for COLMAP.
    n_total = len(scored)
    n_keep = min(target_frames, n_total)
    selected: List[Tuple[int, Path, float]] = []
    for b in range(n_keep):
        lo = int(math.floor(b * n_total / n_keep))
        hi = max(lo + 1, int(math.floor((b + 1) * n_total / n_keep)))
        bucket = scored[lo:hi]
        best = max(bucket, key=lambda item: item[2])
        selected.append(best)

    # Drop severe blur outliers (< 25% of median sharpness) while preserving endpoints
    scores_arr = np.array([s[2] for s in selected], dtype=np.float64)
    med_sharp = float(np.median(scores_arr))
    min_thresh = med_sharp * 0.25
    kept = [
        item
        for i, item in enumerate(selected)
        if item[2] >= min_thresh or i == 0 or i == len(selected) - 1
    ]

    for out_idx, (_, src_path, _) in enumerate(kept):
        dst = img_dir / f"frame_{out_idx:04d}.jpg"
        shutil.copy2(src_path, dst)

    # Clean up raw candidates to save disk
    shutil.rmtree(raw_dir, ignore_errors=True)

    meta = {
        "video": video_path.name,
        "candidateFrames": n_total,
        "selectedFrames": len(kept),
        "medianSharpness": round(med_sharp, 2),
        "minSharpness": round(float(min(x[2] for x in kept)), 2),
        "maxSharpness": round(float(max(x[2] for x in kept)), 2),
    }
    (work_dir / "extract_stats.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    log(f"Kept {len(kept)}/{n_total} sharp keyframes (median Laplacian var={med_sharp:.1f})")
    return meta


# ---------------------------------------------------------------------------
# COLMAP binary readers (cameras.bin, images.bin, points3D.bin)
# ---------------------------------------------------------------------------
def read_colmap_images_bin(path: Path) -> Dict[int, Dict]:
    images: Dict[int, Dict] = {}
    with path.open("rb") as f:
        num_reg_images = struct.unpack("<Q", f.read(8))[0]
        for _ in range(num_reg_images):
            header = struct.unpack("<idddddddi", f.read(64))
            image_id = header[0]
            qvec = np.array(header[1:5], dtype=np.float64)  # qw, qx, qy, qz
            tvec = np.array(header[5:8], dtype=np.float64)
            camera_id = header[8]
            name_bytes = bytearray()
            while True:
                ch = f.read(1)
                if not ch or ch == b"\x00":
                    break
                name_bytes.extend(ch)
            name = name_bytes.decode("utf-8")
            num_points2d = struct.unpack("<Q", f.read(8))[0]
            f.seek(num_points2d * 24, os.SEEK_CUR)
            images[image_id] = {
                "id": image_id,
                "qvec": qvec,
                "tvec": tvec,
                "camera_id": camera_id,
                "name": name,
            }
    return images


def read_colmap_points3d_bin(path: Path) -> Tuple[np.ndarray, np.ndarray]:
    xyz_list = []
    rgb_list = []
    with path.open("rb") as f:
        num_points = struct.unpack("<Q", f.read(8))[0]
        for _ in range(num_points):
            data = struct.unpack("<QdddBBBd", f.read(43))
            xyz_list.append(data[1:4])
            rgb_list.append(data[4:7])
            track_len = struct.unpack("<Q", f.read(8))[0]
            f.seek(track_len * 8, os.SEEK_CUR)
    if not xyz_list:
        return np.zeros((0, 3), dtype=np.float64), np.zeros((0, 3), dtype=np.uint8)
    return np.array(xyz_list, dtype=np.float64), np.array(rgb_list, dtype=np.uint8)


def qvec_to_rotmat(qvec: np.ndarray) -> np.ndarray:
    w, x, y, z = qvec / np.linalg.norm(qvec)
    return np.array(
        [
            [1 - 2 * y * y - 2 * z * z, 2 * x * y - 2 * w * z, 2 * x * z + 2 * w * y],
            [2 * x * y + 2 * w * z, 1 - 2 * x * x - 2 * z * z, 2 * y * z - 2 * w * x],
            [2 * x * z - 2 * w * y, 2 * y * z + 2 * w * x, 1 - 2 * x * x - 2 * y * y],
        ],
        dtype=np.float64,
    )


def rotmat_to_quat_wxyz(R: np.ndarray) -> np.ndarray:
    tr = float(np.trace(R))
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (R[2, 1] - R[1, 2]) / s
        y = (R[0, 2] - R[2, 0]) / s
        z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2.0
        w = (R[2, 1] - R[1, 2]) / s
        x = 0.25 * s
        y = (R[0, 1] + R[1, 0]) / s
        z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2.0
        w = (R[0, 2] - R[2, 0]) / s
        x = (R[0, 1] + R[1, 0]) / s
        y = 0.25 * s
        z = (R[1, 2] + R[2, 1]) / s
    else:
        s = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2.0
        w = (R[1, 0] - R[0, 1]) / s
        x = (R[0, 2] + R[2, 0]) / s
        y = (R[1, 2] + R[2, 1]) / s
        z = 0.25 * s
    q = np.array([w, x, y, z], dtype=np.float64)
    return q / np.linalg.norm(q)


def quat_mul_wxyz(q1: np.ndarray, q2: np.ndarray) -> np.ndarray:
    """Multiply scalar quaternion q1 (4,) with array of quaternions q2 (N, 4) in wxyz order."""
    w1, x1, y1, z1 = q1
    w2, x2, y2, z2 = q2[:, 0], q2[:, 1], q2[:, 2], q2[:, 3]
    out = np.empty_like(q2)
    out[:, 0] = w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2
    out[:, 1] = w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2
    out[:, 2] = w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2
    out[:, 3] = w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2
    return out


# ---------------------------------------------------------------------------
# Stage 2: COLMAP SfM + Undistortion
# ---------------------------------------------------------------------------
def stage_sfm(work_dir: Path, use_exhaustive: bool = False) -> Dict:
    if not COLMAP_EXE.exists():
        raise FileNotFoundError(f"COLMAP binary not found at {COLMAP_EXE}")

    img_dir = work_dir / "images"
    total_frames = len(list(img_dir.glob("*.jpg")))
    if total_frames < 10:
        raise RuntimeError(f"Too few frames in {img_dir}: {total_frames}")

    db_path = work_dir / "database.db"
    sparse_dir = work_dir / "sparse"
    dense_dir = work_dir / "dense"
    if db_path.exists():
        db_path.unlink()
    if sparse_dir.exists():
        shutil.rmtree(sparse_dir)
    if dense_dir.exists():
        shutil.rmtree(dense_dir)
    sparse_dir.mkdir(parents=True, exist_ok=True)
    dense_dir.mkdir(parents=True, exist_ok=True)

    run_cmd(
        [
            COLMAP_EXE,
            "feature_extractor",
            "--database_path",
            db_path,
            "--image_path",
            img_dir,
            "--ImageReader.single_camera",
            "1",
            "--ImageReader.camera_model",
            "SIMPLE_RADIAL",
            "--FeatureExtraction.use_gpu",
            "0",
            "--FeatureExtraction.max_image_size",
            "1280",
            "--SiftExtraction.first_octave",
            "0",
            "--SiftExtraction.max_num_features",
            "4096",
        ]
    )

    run_cmd(
        [
            COLMAP_EXE,
            "sequential_matcher",
            "--database_path",
            db_path,
            "--FeatureMatching.use_gpu",
            "0",
            "--SequentialMatching.overlap",
            "20",
            "--SequentialMatching.quadratic_overlap",
            "1",
        ]
    )

    if use_exhaustive and total_frames <= 140:
        run_cmd(
            [
                COLMAP_EXE,
                "exhaustive_matcher",
                "--database_path",
                db_path,
                "--FeatureMatching.use_gpu",
                "0",
            ]
        )

    run_cmd(
        [
            COLMAP_EXE,
            "mapper",
            "--database_path",
            db_path,
            "--image_path",
            img_dir,
            "--output_path",
            sparse_dir,
            "--Mapper.ba_refine_focal_length",
            "1",
            "--Mapper.ba_refine_extra_params",
            "1",
        ]
    )

    # Pick largest reconstructed model
    candidates = [d for d in sorted(sparse_dir.iterdir()) if d.is_dir() and (d / "images.bin").exists()]
    if not candidates:
        raise RuntimeError("COLMAP mapper produced no sparse reconstruction.")
    best_model = None
    best_reg = -1
    for cand in candidates:
        imgs = read_colmap_images_bin(cand / "images.bin")
        log(f"Sparse model {cand.name}: {len(imgs)}/{total_frames} registered images")
        if len(imgs) > best_reg:
            best_reg = len(imgs)
            best_model = cand

    assert best_model is not None
    log(f"Selected sparse model: {best_model} ({best_reg}/{total_frames} = {100.0 * best_reg / total_frames:.1f}%)")

    # Undistort to pure PINHOLE for Brush
    run_cmd(
        [
            COLMAP_EXE,
            "image_undistorter",
            "--image_path",
            img_dir,
            "--input_path",
            best_model,
            "--output_path",
            dense_dir,
            "--output_type",
            "COLMAP",
            "--max_image_size",
            "1600",
        ]
    )

    # Ensure dense/sparse/0/ contains the .bin files (Brush supports sparse/0)
    dense_sparse_0 = dense_dir / "sparse" / "0"
    dense_sparse_0.mkdir(parents=True, exist_ok=True)
    for fname in ("cameras.bin", "images.bin", "points3D.bin"):
        src = dense_dir / "sparse" / fname
        if src.exists():
            shutil.copy2(src, dense_sparse_0 / fname)

    pts, _ = read_colmap_points3d_bin(dense_sparse_0 / "points3D.bin")
    sfm_stats = {
        "totalFrames": total_frames,
        "registeredFrames": best_reg,
        "registrationRate": round(best_reg / max(1, total_frames), 4),
        "sparsePoints": int(len(pts)),
        "bestModel": str(best_model.name),
    }
    (work_dir / "sfm_stats.json").write_text(json.dumps(sfm_stats, indent=2), encoding="utf-8")
    log(f"SfM complete: {best_reg}/{total_frames} registered, {len(pts)} sparse 3D points.")
    return sfm_stats


# ---------------------------------------------------------------------------
# Stage 3: Brush 3DGS Training (Vulkan headless on AMD MI50)
# ---------------------------------------------------------------------------
def stage_train(
    work_dir: Path,
    steps: int,
    max_splats: int,
    max_resolution: int,
    sh_degree: int,
) -> Dict:
    if not BRUSH_EXE.exists():
        raise FileNotFoundError(f"Brush binary not found at {BRUSH_EXE}")

    dense_dir = work_dir / "dense"
    export_dir = work_dir / "brush_out"
    export_dir.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    cmd = [
        BRUSH_EXE,
        str(dense_dir),
        "--total-steps",
        str(steps),
        "--max-splats",
        str(max_splats),
        "--max-resolution",
        str(max_resolution),
        "--sh-degree",
        str(sh_degree),
        "--growth-stop-iter",
        str(int(steps * 0.65)),
        "--eval-split-every",
        "16",
        "--eval-every",
        str(max(2500, steps // 4)),
        "--export-every",
        str(steps),
        "--export-path",
        str(export_dir),
        "--export-name",
        "campus_{iter}.ply",
    ]
    log_file = work_dir / "brush_train.log"
    log("RUN: " + " ".join(str(c) for c in cmd))
    with log_file.open("w", encoding="utf-8") as lf:
        proc = subprocess.Popen(
            [str(c) for c in cmd],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
        assert proc.stdout is not None
        for line in proc.stdout:
            lf.write(line)
            lf.flush()
            print("  [brush] " + line.rstrip(), flush=True)
        ret = proc.wait()
    elapsed = time.time() - t0
    if ret != 0:
        raise RuntimeError(f"Brush failed (exit {ret}) after {elapsed:.1f}s")

    ply_files = sorted(export_dir.glob("*.ply"), key=lambda p: p.stat().st_mtime)
    if not ply_files:
        raise RuntimeError(f"Brush finished but no .ply found in {export_dir}")
    final_ply = ply_files[-1]

    train_stats = {
        "steps": steps,
        "maxSplats": max_splats,
        "maxResolution": max_resolution,
        "shDegree": sh_degree,
        "trainSeconds": round(elapsed, 1),
        "plyPath": str(final_ply),
        "plySizeMB": round(final_ply.stat().st_size / (1024 * 1024), 2),
    }
    (work_dir / "train_stats.json").write_text(json.dumps(train_stats, indent=2), encoding="utf-8")
    log(f"Brush training done in {elapsed:.1f}s -> {final_ply.name} ({train_stats['plySizeMB']} MB)")
    return train_stats


# ---------------------------------------------------------------------------
# Stage 4: PLY reader, canonical alignment, pruning, .splat packing, diagnostics
# ---------------------------------------------------------------------------
def read_gaussians_ply(path: Path) -> Dict[str, np.ndarray]:
    type_map = {
        "char": "i1",
        "int8": "i1",
        "uchar": "u1",
        "uint8": "u1",
        "short": "i2",
        "int16": "i2",
        "ushort": "u2",
        "uint16": "u2",
        "int": "i4",
        "int32": "i4",
        "uint": "u4",
        "uint32": "u4",
        "float": "f4",
        "float32": "f4",
        "double": "f8",
        "float64": "f8",
    }
    with path.open("rb") as f:
        vertex_count = 0
        in_vertex = False
        props: List[Tuple[str, str]] = []
        fmt = "binary_little_endian"
        while True:
            line = f.readline()
            if not line:
                raise RuntimeError("Unexpected EOF reading PLY header")
            s = line.decode("ascii").strip()
            if s.startswith("format "):
                fmt = s.split()[1]
            elif s.startswith("element "):
                parts = s.split()
                in_vertex = parts[1] == "vertex"
                if in_vertex:
                    vertex_count = int(parts[2])
            elif s.startswith("property ") and in_vertex:
                parts = s.split()
                if parts[1] == "list":
                    raise RuntimeError("Unexpected list property in gaussian vertex PLY")
                props.append((parts[2], "<" + type_map[parts[1]]))
            elif s == "end_header":
                break
        if fmt != "binary_little_endian":
            raise RuntimeError(f"Unsupported PLY format: {fmt}")
        dtype = np.dtype(props)
        arr = np.fromfile(f, dtype=dtype, count=vertex_count)

    out = {name: arr[name].astype(np.float32) for name, _ in props}
    return out


def fit_ground_plane_ransac(points: np.ndarray, up_hint: np.ndarray, iters: int = 1200) -> Tuple[np.ndarray, float]:
    """Fit dominant horizontal ground plane normal & offset (dot(n, p) = d) near up_hint."""
    rng = np.random.default_rng(42)
    n_pts = len(points)
    if n_pts < 50:
        return up_hint, float(np.percentile(points @ up_hint, 10))

    # Threshold scaled to scene extent
    span = float(np.percentile(np.linalg.norm(points - np.median(points, axis=0), axis=1), 75))
    thresh = max(0.015 * span, 1e-4)

    # Focus on lower 60% of points along up_hint (courtyard floor & roads, not roofs/trees)
    proj = points @ up_hint
    low_mask = proj <= np.percentile(proj, 55)
    cand = points[low_mask]
    if len(cand) < 50:
        cand = points

    best_n = up_hint.copy()
    best_d = float(np.percentile(cand @ up_hint, 20))
    best_inliers = -1

    m = len(cand)
    for _ in range(iters):
        idx = rng.choice(m, 3, replace=False)
        p0, p1, p2 = cand[idx]
        n = np.cross(p1 - p0, p2 - p0)
        norm = np.linalg.norm(n)
        if norm < 1e-9:
            continue
        n /= norm
        if np.dot(n, up_hint) < 0:
            n = -n
        # Reject planes tilted > 22 deg from camera-up hint (avoid walls!)
        if np.dot(n, up_hint) < math.cos(math.radians(22.0)):
            continue
        d = float(np.dot(n, p0))
        inliers = int(np.sum(np.abs(cand @ n - d) < thresh))
        if inliers > best_inliers:
            best_inliers = inliers
            best_n = n
            best_d = d

    # Refine with SVD on inliers
    inlier_pts = cand[np.abs(cand @ best_n - best_d) < thresh * 1.5]
    if len(inlier_pts) >= 20:
        centroid = inlier_pts.mean(axis=0)
        _, _, vt = np.linalg.svd(inlier_pts - centroid, full_matrices=False)
        n_ref = vt[-1]
        if np.dot(n_ref, up_hint) < 0:
            n_ref = -n_ref
        if np.dot(n_ref, up_hint) > math.cos(math.radians(20.0)):
            best_n = n_ref / np.linalg.norm(n_ref)
            best_d = float(np.dot(best_n, centroid))

    return best_n, best_d


def compute_campus_alignment(
    work_dir: Path,
    scale_mult: float = 1.0,
    yaw_deg: float = 0.0,
    shift_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> Tuple[np.ndarray, float, np.ndarray, Dict]:
    """
    Compute canonical right-handed similarity transform (R, s, t) from COLMAP space
    to site/campus.js coordinates:
      +X : right (toward Right Wing x=+28)
      +Y : up (ground y=0)
      +Z : South (from Main Building z=-22 toward Fountain z=+10 & Gate z=+38)
    """
    sparse_0 = work_dir / "dense" / "sparse" / "0"
    imgs = read_colmap_images_bin(sparse_0 / "images.bin")
    pts, _ = read_colmap_points3d_bin(sparse_0 / "points3D.bin")

    # Sort registered cameras chronologically by frame name
    ordered = sorted(imgs.values(), key=lambda d: d["name"])
    cam_centers = []
    cam_ups = []
    cam_rights = []
    cam_fwds = []
    for im in ordered:
        R_cw = qvec_to_rotmat(im["qvec"])  # world -> cam
        C = -R_cw.T @ im["tvec"]  # camera center in world
        cam_centers.append(C)
        # In COLMAP cam frame: +X right, +Y down, +Z forward
        cam_rights.append(R_cw.T @ np.array([1.0, 0.0, 0.0]))
        cam_ups.append(R_cw.T @ np.array([0.0, -1.0, 0.0]))
        cam_fwds.append(R_cw.T @ np.array([0.0, 0.0, 1.0]))

    cam_centers = np.array(cam_centers)
    cam_rights = np.array(cam_rights)
    cam_ups = np.array(cam_ups)
    cam_fwds = np.array(cam_fwds)

    # Filter sparse outliers before ground plane fitting
    med = np.median(pts, axis=0)
    dists = np.linalg.norm(pts - med, axis=1)
    core_pts = pts[dists < np.percentile(dists, 85)]

    # Drone horizon is horizontal, so mean camera right is horizontal;
    # mean camera up gives a solid initial up hint (tilted slightly back by gimbal pitch).
    up_hint = cam_ups.mean(axis=0)
    up_hint /= np.linalg.norm(up_hint)
    # Ensure cameras sit above median scene points along up_hint
    if float(np.mean(cam_centers @ up_hint) - np.median(core_pts @ up_hint)) < 0:
        up_hint = -up_hint

    # Fit actual courtyard ground plane via RANSAC
    y_axis, ground_d = fit_ground_plane_ransac(core_pts, up_hint)

    # Forward (+Z in campus.js = away from main building, toward gate):
    # Camera looks toward main building (-Z), so -mean(cam_fwd) projected onto ground = +Z!
    # Also drone pullback trajectory (C_end - C_start) moves along +Z!
    traj_vec = cam_centers[-1] - cam_centers[0]
    neg_fwd = -cam_fwds.mean(axis=0)
    # Use mean camera -forward projected onto ground plane (cleanly perpendicular to facade!)
    z_axis = neg_fwd - np.dot(neg_fwd, y_axis) * y_axis
    if np.linalg.norm(z_axis) < 1e-6:
        z_axis = traj_vec - np.dot(traj_vec, y_axis) * y_axis
    z_axis /= np.linalg.norm(z_axis)
    # Make sure pullback moves in +Z direction (if drone pulls back from main building to gate)
    if np.dot(traj_vec, z_axis) < 0:
        z_axis = -z_axis

    # Right-handed X = cross(Y, Z) -> verify it matches mean camera right!
    x_axis = np.cross(y_axis, z_axis)
    x_axis /= np.linalg.norm(x_axis)
    # Re-orthogonalize Z = cross(X, Y)
    z_axis = np.cross(x_axis, y_axis)
    z_axis /= np.linalg.norm(z_axis)

    R_base = np.vstack([x_axis, y_axis, z_axis])  # rows are new basis vectors

    # Optional manual yaw adjustment around Y
    if abs(yaw_deg) > 1e-6:
        rad = math.radians(yaw_deg)
        c, s = math.cos(rad), math.sin(rad)
        Ry = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)
        R_base = Ry @ R_base

    # Transform sparse points & camera centers into unscaled aligned frame (ground y = 0)
    pts_al = (R_base @ core_pts.T).T
    cams_al = (R_base @ cam_centers.T).T
    ground_y0 = float(np.percentile(pts_al[:, 1], 12))
    # Refine ground_y0 using RANSAC plane offset
    ground_y0 = ground_d
    pts_al[:, 1] -= ground_y0
    cams_al[:, 1] -= ground_y0

    # Estimate metric scale:
    # In 04_Flycam_SanVang, camera 0 starts right in front of the 4-story main building (~15m tall,
    # centered at x=0, z ~ -12..0) and pulls back over the full U-courtyard (~60m courtyard + gate).
    # We measure the robust horizontal width of high-elevation building points (y > 25% of 95th pct height)
    # corresponding to the U-shaped campus wings (in campus.js: outer wing walls x = -34.4 .. +34.4 -> width ~68.8m,
    # inner courtyard walls x = -28 .. +28 -> 56m).
    h95 = float(np.percentile(pts_al[:, 1], 95))
    # Main building height in campus.js is 4 * 3.6 + 2.4 roof = ~16.8m (floor 1-4 facade ~15.5m).
    # Let's check both building height and camera starting elevation / travel!
    cam_start_h = float(cams_al[0, 1])
    cam_end_h = float(cams_al[-1, 1])
    cam_travel_z = float(cams_al[-1, 2] - cams_al[0, 2])
    # In video 04: frame 0 hovers at ~3rd-4th floor (~11m high) just in front of stage (z ~ -5m),
    # and pulls back to ~55m altitude, ~90m behind the start (above street outside gate).
    # More reliably, measure main building facade wall points right in front of camera 0!
    # Points near start camera (within early frames view): look at building-height cluster
    bldg_pts = pts_al[(pts_al[:, 1] > 0.18 * h95) & (pts_al[:, 1] < 1.05 * h95)]
    # Campus main+wing X spread (10th to 90th percentile of elevated points in courtyard region)
    if len(bldg_pts) > 100:
        x_span = float(np.percentile(bldg_pts[:, 0], 92) - np.percentile(bldg_pts[:, 0], 8))
    else:
        x_span = float(np.percentile(pts_al[:, 0], 90) - np.percentile(pts_al[:, 0], 10))

    # Typical main+wing span visible in core sparse points is ~68m (left wing -34.4 to right wing +34.4)
    # Also cross-check against facade height (~15.5m):
    scale_by_h = 15.5 / max(h95, 1e-3)
    scale_by_x = 68.0 / max(x_span, 1e-3)
    # Use geometric mean clamped gently, or prefer height-based if x_span includes town houses
    # Actually frame 0-20 points are PURELY the main building facade (exact 52m wide, 15.5m tall)!
    # Let's estimate scale directly from the 4-story main building height near cam[0]:
    z0 = float(cams_al[0, 2])
    near_main = pts_al[(pts_al[:, 2] < z0) & (pts_al[:, 1] > 0)]
    if len(near_main) > 100:
        main_h = float(np.percentile(near_main[:, 1], 97))
        # Main building roof ridge in real life / campus.js is ~16.2m above courtyard
        base_scale = 16.2 / max(main_h, 1e-3)
    else:
        base_scale = scale_by_h

    s = base_scale * scale_mult

    # Now compute translation t so:
    # - Ground plane is at y = 0
    # - X is centered on the symmetry axis of the camera flight (which flies straight down courtyard center x=0!)
    # - Main building front facade (dense vertical wall behind cam[0]) sits at z = -22.2 (campus.js main building front wall!)
    pts_sc = pts_al * s
    cams_sc = cams_al * s

    cx = float(np.median(cams_sc[: max(10, len(cams_sc) // 3), 0]))
    # Main building facade Z: points in front of cam[0] (z < cams_sc[0, 2]) with y between 2m and 14m
    facade_pts = pts_sc[
        (pts_sc[:, 2] < cams_sc[0, 2] - 2.0)
        & (pts_sc[:, 1] > 2.0)
        & (pts_sc[:, 1] < 14.5)
        & (np.abs(pts_sc[:, 0] - cx) < 26.0)
    ]
    if len(facade_pts) > 50:
        main_facade_z = float(np.percentile(facade_pts[:, 2], 70))
    else:
        main_facade_z = float(cams_sc[0, 2]) - 15.0

    # Target main building corridor/front wall is z = -21.0 in campus.js
    t = np.array(
        [
            -cx + shift_xyz[0],
            -ground_y0 * s + shift_xyz[1],
            (-21.0 - main_facade_z) + shift_xyz[2],
        ],
        dtype=np.float64,
    )

    info = {
        "scale": round(float(s), 4),
        "scaleByHeight": round(float(scale_by_h), 4),
        "scaleByWidth": round(float(scale_by_x), 4),
        "camStartCampus": [round(float(v), 2) for v in (s * (R_base @ cam_centers[0]) + t)],
        "camEndCampus": [round(float(v), 2) for v in (s * (R_base @ cam_centers[-1]) + t)],
        "camTravelMeters": round(float(cam_travel_z * s), 2),
        "camStartHeightMeters": round(float(cam_start_h * s), 2),
        "camEndHeightMeters": round(float(cam_end_h * s), 2),
    }
    log(f"Estimated alignment: {json.dumps(info)}")
    return R_base, float(s), t, info


def render_alignment_diagnostic(
    xyz: np.ndarray,
    rgb: np.ndarray,
    alpha: np.ndarray,
    out_path: Path,
) -> None:
    """Render top-down (XZ) and side-elevation (ZY) views overlaid with campus.js footprints."""
    W, H = 900, 900
    canvas = Image.new("RGB", (W * 2, H), (18, 22, 28))
    draw = ImageDraw.Draw(canvas)

    # Subsample visible splats for crisp scatter plot
    mask = alpha > 0.15
    pts = xyz[mask]
    cols = rgb[mask]
    if len(pts) > 120000:
        idx = np.linspace(0, len(pts) - 1, 120000, dtype=np.int64)
        pts = pts[idx]
        cols = cols[idx]

    # --- Panel 1: Top-down XZ (x: -75..75 -> 0..W, z: -65..65 -> 0..H) ---
    # Sort by Y ascending so roofs/trees draw on top of ground
    order = np.argsort(pts[:, 1])
    pts_top = pts[order]
    cols_top = cols[order]

    def xz_to_px(x: float, z: float) -> Tuple[int, int]:
        px = int((x + 75.0) / 150.0 * W)
        py = int((z + 65.0) / 130.0 * H)
        return px, py

    arr_top = np.full((H, W, 3), (18, 22, 28), dtype=np.uint8)
    pxs = ((pts_top[:, 0] + 75.0) / 150.0 * W).astype(np.int32)
    pys = ((pts_top[:, 2] + 65.0) / 130.0 * H).astype(np.int32)
    valid = (pxs >= 0) & (pxs < W) & (pys >= 0) & (pys < H)
    arr_top[pys[valid], pxs[valid]] = cols_top[valid]
    canvas.paste(Image.fromarray(arr_top), (0, 0))

    # Draw campus.js footprints in bright cyan/yellow on Panel 1
    footprints = [
        ("Main Bldg", -26.0, -28.6, 26.0, -19.6, (0, 255, 255)),
        ("Left Wing", -34.4, -15.0, -25.4, 21.4, (0, 255, 255)),
        ("Right Wing", 25.4, -15.0, 34.4, 21.4, (0, 255, 255)),
        ("Rear Wing", 37.8, -46.4, 46.8, -20.8, (0, 220, 180)),
        ("Stage", -7.2, -19.4, 7.2, -16.8, (255, 255, 0)),
        ("Fountain/Tower", -4.5, 7.5, 4.5, 16.0, (255, 160, 0)),
        ("Gate", -15.0, 37.5, 15.0, 38.6, (255, 80, 80)),
        ("Football", -60.0, -17.0, -38.0, 23.0, (80, 255, 120)),
    ]
    for label, x1, z1, x2, z2, color in footprints:
        p1 = xz_to_px(x1, z1)
        p2 = xz_to_px(x2, z2)
        draw.rectangle([p1, p2], outline=color, width=2)
        draw.text((p1[0] + 4, p1[1] + 4), label, fill=color)

    draw.text((14, 14), "TOP-DOWN (XZ) vs campus.js footprints (cyan)", fill=(255, 255, 255))

    # --- Panel 2: Side elevation ZY (z: -65..65 -> W..2W, y: -10..40 -> H..0) ---
    arr_side = np.full((H, W, 3), (18, 22, 28), dtype=np.uint8)
    spx = ((pts[:, 2] + 65.0) / 130.0 * W).astype(np.int32)
    spy = (H - (pts[:, 1] + 10.0) / 50.0 * H).astype(np.int32)
    svalid = (spx >= 0) & (spx < W) & (spy >= 0) & (spy < H)
    arr_side[spy[svalid], spx[svalid]] = cols[svalid]
    canvas.paste(Image.fromarray(arr_side), (W, 0))

    # Draw y=0 ground line and y=15.5m roofline
    y0_px = int(H - (0.0 + 10.0) / 50.0 * H)
    y15_px = int(H - (15.5 + 10.0) / 50.0 * H)
    draw.line([(W, y0_px), (2 * W, y0_px)], fill=(0, 255, 120), width=2)
    draw.line([(W, y15_px), (2 * W, y15_px)], fill=(255, 255, 0), width=1)
    # Main building Z box (-28.6 .. -19.6, y: 0..16)
    z1_px = W + int((-28.6 + 65.0) / 130.0 * W)
    z2_px = W + int((-19.6 + 65.0) / 130.0 * W)
    draw.rectangle([(z1_px, y15_px), (z2_px, y0_px)], outline=(0, 255, 255), width=2)
    draw.text((W + 14, 14), "SIDE ELEVATION (ZY): green=y0 ground, yellow=15.5m roof", fill=(255, 255, 255))

    canvas.save(out_path)
    log(f"Saved alignment diagnostic image -> {out_path}")


def stage_export(
    work_dir: Path,
    budget_splats: int,
    scale_mult: float,
    yaw_deg: float,
    shift_xyz: Tuple[float, float, float],
    crop_box: Tuple[float, float, float, float, float, float],
) -> Dict:
    train_stats = json.loads((work_dir / "train_stats.json").read_text(encoding="utf-8"))
    sfm_stats = json.loads((work_dir / "sfm_stats.json").read_text(encoding="utf-8"))
    extract_stats = json.loads((work_dir / "extract_stats.json").read_text(encoding="utf-8"))

    ply_path = Path(train_stats["plyPath"])
    log(f"Loading trained Gaussian PLY: {ply_path}")
    g = read_gaussians_ply(ply_path)

    xyz = np.stack([g["x"], g["y"], g["z"]], axis=1).astype(np.float64)
    scales = np.exp(np.stack([g["scale_0"], g["scale_1"], g["scale_2"]], axis=1).astype(np.float64))
    quats = np.stack([g["rot_0"], g["rot_1"], g["rot_2"], g["rot_3"]], axis=1).astype(np.float64)
    q_norm = np.linalg.norm(quats, axis=1, keepdims=True)
    quats = quats / np.maximum(q_norm, 1e-8)

    f_dc = np.stack([g["f_dc_0"], g["f_dc_1"], g["f_dc_2"]], axis=1).astype(np.float64)
    rgb_f = np.clip(0.5 + SH_C0 * f_dc, 0.0, 1.0)
    opacity_raw = g["opacity"].astype(np.float64)
    alpha = 1.0 / (1.0 + np.exp(-np.clip(opacity_raw, -30.0, 30.0)))

    raw_count = len(xyz)
    log(f"Raw PLY splats: {raw_count:,}")

    # Canonical transform COLMAP -> campus.js meters
    R, s, t, align_info = compute_campus_alignment(
        work_dir, scale_mult=scale_mult, yaw_deg=yaw_deg, shift_xyz=shift_xyz
    )
    q_R = rotmat_to_quat_wxyz(R)

    xyz_t = (s * (R @ xyz.T).T) + t
    scales_t = scales * s
    quats_t = quat_mul_wxyz(q_R, quats)
    quats_t /= np.maximum(np.linalg.norm(quats_t, axis=1, keepdims=True), 1e-8)

    # Surgical pruning of NaNs, milky low-alpha haze, oversized floaters,
    # elongated streaky ribbons, and open-courtyard air mist.
    xmin, xmax, ymin, ymax, zmin, zmax = crop_box
    finite_mask = (
        np.all(np.isfinite(xyz_t), axis=1)
        & np.all(np.isfinite(scales_t), axis=1)
        & np.all(np.isfinite(quats_t), axis=1)
        & np.isfinite(alpha)
    )
    sc_sorted = np.sort(scales_t, axis=1)
    min_sc = sc_sorted[:, 0]
    med_sc = sc_sorted[:, 1]
    max_sc = sc_sorted[:, 2]
    elong = max_sc / np.maximum(med_sc, 1e-5)

    box_mask = (
        (xyz_t[:, 0] >= xmin)
        & (xyz_t[:, 0] <= xmax)
        & (xyz_t[:, 1] >= ymin)
        & (xyz_t[:, 1] <= ymax)
        & (xyz_t[:, 2] >= zmin)
        & (xyz_t[:, 2] <= zmax)
    )
    # Open courtyard air mist volume (removes floating air haze while keeping
    # perimeter trees, stage, memorial, and solid ground tiles at y<=0.35).
    in_yard_air = (
        (np.abs(xyz_t[:, 0]) < 19.5)
        & (xyz_t[:, 2] > -15.5)
        & (xyz_t[:, 2] < 34.0)
        & (xyz_t[:, 1] > 0.35)
        & (xyz_t[:, 1] < 8.5)
        & ((alpha < 0.75) | (max_sc > 0.60))
    )
    # 1. Crisp architectural & foliage detail splats (compact <= 0.60m)
    compact_detail = (alpha >= 0.15) & (max_sc <= 0.60) & ((max_sc <= 0.32) | (elong <= 8.0))
    # 2. Solid flat surface discs ("pancakes") for walls, roofs, and lawns (0.60..2.2m, low elongation)
    surface_disc = (alpha >= 0.25) & (max_sc > 0.60) & (max_sc <= 2.2) & (elong <= 4.0)
    # 3. Solid courtyard & road ground discs (y <= 0.35) so Only-3DGS mode shows a full solid floor
    ground_disc = (
        (xyz_t[:, 1] <= 0.35)
        & (xyz_t[:, 1] >= -1.2)
        & (alpha >= 0.18)
        & (max_sc <= 2.4)
        & (elong <= 6.5)
    )
    quality_mask = (
        finite_mask
        & box_mask
        & (~in_yard_air)
        & (min_sc > 1e-4)
        & (compact_detail | surface_disc | ground_disc)
    )

    xyz_f = xyz_t[quality_mask].copy()
    scales_f = scales_t[quality_mask]
    quats_f = quats_t[quality_mask]
    rgb_f2 = rgb_f[quality_mask]
    alpha_f = alpha[quality_mask]

    log(f"After pruning/cropping: {len(xyz_f):,} / {raw_count:,} splats")

    # Sort descending by visual importance (opacity * geometric mean radius, clamped to avoid sky-blob bias)
    geom_radius = np.cbrt(np.maximum(scales_f[:, 0] * scales_f[:, 1] * scales_f[:, 2], 1e-12))
    importance = alpha_f * np.minimum(geom_radius, 0.8)
    order = np.argsort(-importance)
    if len(order) > budget_splats:
        order = order[:budget_splats]

    xyz_f = xyz_f[order].astype(np.float32)
    scales_f = scales_f[order].astype(np.float32)
    quats_f = quats_f[order].astype(np.float32)
    rgb_u8 = np.clip(np.round(rgb_f2[order] * 255.0), 0, 255).astype(np.uint8)
    alpha_u8 = np.clip(np.round(alpha_f[order] * 255.0), 0, 255).astype(np.uint8)
    quat_u8 = np.clip(np.round(quats_f * 128.0 + 128.0), 0, 255).astype(np.uint8)

    # Diagnostic visual check PNG
    render_alignment_diagnostic(
        xyz_f,
        rgb_u8,
        alpha_f[order],
        work_dir / "alignment_check.png",
    )

    # Pack standard 32-byte-per-splat binary format:
    # float32 x,y,z (12B) | float32 sx,sy,sz (12B) | uint8 r,g,b,a (4B) | uint8 rw,rx,ry,rz (4B)
    OUT_SPLAT.parent.mkdir(parents=True, exist_ok=True)
    n_out = len(xyz_f)
    splat_dtype = np.dtype(
        [
            ("pos", "<f4", (3,)),
            ("scale", "<f4", (3,)),
            ("rgba", "u1", (4,)),
            ("rot", "u1", (4,)),
        ]
    )
    assert splat_dtype.itemsize == 32
    buf = np.empty(n_out, dtype=splat_dtype)
    buf["pos"] = xyz_f
    buf["scale"] = scales_f
    buf["rgba"][:, :3] = rgb_u8
    buf["rgba"][:, 3] = alpha_u8
    buf["rot"] = quat_u8
    buf.tofile(OUT_SPLAT)

    bmin = np.percentile(xyz_f, 1, axis=0)
    bmax = np.percentile(xyz_f, 99, axis=0)
    bcenter = (bmin + bmax) * 0.5
    size_bytes = OUT_SPLAT.stat().st_size

    meta = {
        "format": "splat-v1",
        "quatOrder": "wxyz",
        "count": int(n_out),
        "bytesPerSplat": 32,
        "sizeBytes": int(size_bytes),
        "source": extract_stats["video"],
        "steps": int(train_stats["steps"]),
        "registeredFrames": int(sfm_stats["registeredFrames"]),
        "totalFrames": int(sfm_stats["totalFrames"]),
        "bounds": {
            "min": [round(float(v), 3) for v in bmin],
            "max": [round(float(v), 3) for v in bmax],
            "center": [round(float(v), 3) for v in bcenter],
        },
        "defaultTransform": {
            "position": [0.0, 0.0, 0.0],
            "rotation": [0.0, 0.0, 0.0],
            "scale": 1.0,
        },
        "alignment": align_info,
    }
    OUT_JSON.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    log(
        f"Exported {OUT_SPLAT.relative_to(ROOT)}: {n_out:,} splats, "
        f"{size_bytes / (1024 * 1024):.2f} MB | bounds min={meta['bounds']['min']} max={meta['bounds']['max']}"
    )
    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description="Build 3DGS campus.splat + campus.json")
    parser.add_argument("--video", type=Path, default=DEFAULT_VIDEO)
    parser.add_argument("--work-dir", type=Path, default=ROOT / "tools" / "work" / "campus_04")
    parser.add_argument("--stage", choices=["all", "extract", "sfm", "train", "export"], default="all")
    parser.add_argument("--extract-fps", type=float, default=3.5)
    parser.add_argument("--target-frames", type=int, default=120)
    parser.add_argument("--exhaustive", action="store_true", help="Also run exhaustive matcher after sequential")
    parser.add_argument("--crop-bottom", type=float, default=0.0, help="Bottom % to crop for watermarks")
    parser.add_argument("--max-width", type=int, default=1920)
    parser.add_argument("--steps", type=int, default=20000)
    parser.add_argument("--max-splats", type=int, default=350000)
    parser.add_argument("--max-resolution", type=int, default=1600)
    parser.add_argument("--sh-degree", type=int, default=0)
    parser.add_argument("--budget-splats", type=int, default=240000)
    parser.add_argument("--scale-mult", type=float, default=0.75)
    parser.add_argument("--yaw-deg", type=float, default=0.0)
    parser.add_argument("--shift-x", type=float, default=1.5)
    parser.add_argument("--shift-y", type=float, default=0.90)
    parser.add_argument("--shift-z", type=float, default=2.5)
    parser.add_argument(
        "--crop-box",
        type=float,
        nargs=6,
        default=[-85.0, 85.0, -2.0, 26.0, -58.0, 68.0],
        metavar=("XMIN", "XMAX", "YMIN", "YMAX", "ZMIN", "ZMAX"),
    )
    args = parser.parse_args()
    args.work_dir.mkdir(parents=True, exist_ok=True)

    if args.stage in ("all", "extract"):
        stage_extract(
            args.video,
            args.work_dir,
            args.extract_fps,
            args.target_frames,
            args.crop_bottom,
            args.max_width,
        )
    if args.stage in ("all", "sfm"):
        stage_sfm(args.work_dir, use_exhaustive=args.exhaustive)
    if args.stage in ("all", "train"):
        stage_train(
            args.work_dir,
            args.steps,
            args.max_splats,
            args.max_resolution,
            args.sh_degree,
        )
    if args.stage in ("all", "export"):
        stage_export(
            args.work_dir,
            args.budget_splats,
            args.scale_mult,
            args.yaw_deg,
            (args.shift_x, args.shift_y, args.shift_z),
            tuple(args.crop_box),
        )


if __name__ == "__main__":
    main()
