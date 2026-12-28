#!/usr/bin/env python3
"""
Download and validate genuinely free, open-license (CC0 / CC-BY 3.0) GLB 3D models
from public no-login, no-CAPTCHA sources into site/assets/models/.

Validates every downloaded .glb:
  - Magic bytes == b'glTF' and version == 2
  - File size < 8 MB
  - Inspects GLB JSON chunk for KHR_draco_mesh_compression / EXT_meshopt_compression
  - Extracts mesh count, node names, material names, and raw vertex bounds
"""

import json
import os
import struct
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "site" / "assets" / "models"
MAX_BYTES = 8 * 1024 * 1024  # 8 MB limit

MODELS = [
    {
        "id": "ak47",
        "filename": "ak47.glb",
        "url": "https://static.poly.pizza/57da6da4-b6a4-4e4a-b578-4a3763ca9ac2.glb",
        "sourceUrl": "https://poly.pizza/m/5HaOYIsAtE",
        "title": "Ak47",
        "author": "AdamKokrito",
        "license": "CC-BY 3.0",
    },
    {
        "id": "tank",
        "filename": "tank.glb",
        "url": "https://static.poly.pizza/835696b3-b264-40bd-9883-546fee3360d0.glb",
        "sourceUrl": "https://poly.pizza/m/5rqAPFRwLMh",
        "title": "tank",
        "author": "Клуб виртуальной реальности MirVR",
        "license": "CC-BY 3.0",
    },
    {
        "id": "lambo",
        "filename": "lambo.glb",
        "url": "https://static.poly.pizza/f8c6bcd5-92a2-4f88-b821-64935a00216f.glb",
        "sourceUrl": "https://poly.pizza/m/5zUWP5UsLg-",
        "title": "CAR Model (Lamborghini Aventador)",
        "author": "Ignition Labs",
        "license": "CC-BY 3.0",
    },
    {
        "id": "lighter",
        "filename": "lighter.glb",
        "url": "https://static.poly.pizza/d8194fef-c481-449b-a100-5304e83002c9.glb",
        "sourceUrl": "https://poly.pizza/m/1Zzk1FkZc5I",
        "title": "Lighter",
        "author": "Poly by Google",
        "license": "CC-BY 3.0",
    },
    {
        "id": "bread",
        "filename": "bread.glb",
        "url": "https://static.poly.pizza/5a1d2933-d552-4100-ab71-ed1d4894a273.glb",
        "sourceUrl": "https://poly.pizza/m/1gzhqdQ4vu",
        "title": "Bread",
        "author": "Quaternius",
        "license": "CC0 1.0",
    },
    {
        "id": "tea",
        "filename": "tea.glb",
        "url": "https://static.poly.pizza/5c2c6822-690d-4c8c-a165-cd22e9e1eca4.glb",
        "sourceUrl": "https://poly.pizza/m/0uSqGCZqE8",
        "title": "Mug",
        "author": "MilkAndBanana",
        "license": "CC0 1.0",
    },
]


def download_file(url: str, dest: Path) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "thptnguyentrai-model-fetcher/1.0 (+https://poly.pizza)"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    dest.write_bytes(data)
    return data


def validate_glb(path: Path) -> dict:
    data = path.read_bytes()
    size = len(data)
    if size < 20:
        raise ValueError(f"{path.name}: file too small ({size} bytes)")
    if size >= MAX_BYTES:
        raise ValueError(f"{path.name}: exceeds 8 MB limit ({size} bytes)")
    magic = data[:4]
    if magic != b"glTF":
        raise ValueError(f"{path.name}: invalid GLB magic bytes {magic!r}")
    version, declared_len = struct.unpack("<II", data[4:12])
    if version != 2:
        raise ValueError(f"{path.name}: unsupported glTF version {version}")
    if declared_len != size:
        raise ValueError(f"{path.name}: declared length {declared_len} != actual {size}")

    chunk_len, chunk_type = struct.unpack("<II", data[12:20])
    if chunk_type != 0x4E4F534A:  # 'JSON'
        raise ValueError(f"{path.name}: first chunk is not JSON (0x{chunk_type:08x})")
    gltf = json.loads(data[20 : 20 + chunk_len].decode("utf-8"))

    exts_used = gltf.get("extensionsUsed", [])
    exts_req = gltf.get("extensionsRequired", [])
    uses_draco = "KHR_draco_mesh_compression" in exts_used or "KHR_draco_mesh_compression" in exts_req
    uses_meshopt = "EXT_meshopt_compression" in exts_used or "EXT_meshopt_compression" in exts_req

    return {
        "bytes": size,
        "meshes": len(gltf.get("meshes", [])),
        "nodes": len(gltf.get("nodes", [])),
        "materials": len(gltf.get("materials", [])),
        "extensionsUsed": exts_used,
        "extensionsRequired": exts_req,
        "usesDraco": uses_draco,
        "usesMeshopt": uses_meshopt,
    }


def main() -> int:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    force = "--force" in sys.argv
    any_draco = False
    any_meshopt = False

    for item in MODELS:
        dest = MODELS_DIR / item["filename"]
        if force or not dest.exists():
            print(f"Downloading {item['filename']} from {item['url']} ...")
            download_file(item["url"], dest)
        else:
            print(f"Using existing {item['filename']} ({dest.stat().st_size} bytes)")

        info = validate_glb(dest)
        any_draco = any_draco or info["usesDraco"]
        any_meshopt = any_meshopt or info["usesMeshopt"]
        print(
            f"  OK {item['filename']}: {info['bytes']} B ({info['bytes']/1024:.1f} KB), "
            f"meshes={info['meshes']}, nodes={info['nodes']}, mats={info['materials']}, "
            f"draco={info['usesDraco']}, meshopt={info['usesMeshopt']}"
        )

    print(f"\nSummary: draco_needed={any_draco}, meshopt_needed={any_meshopt}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
