#!/usr/bin/env python3
"""Import and validate Mixamo FBX characters & animations into site/assets/mixamo/."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
from pathlib import Path

FBX_MAGIC = b"Kaydara FBX Binary"
MIN_FBX_BYTES = 1024

CHARACTER_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    # Check 'female' before 'male' because 'female' contains 'male'.
    ("female", ("female", "girl", "nu", "claire", "kate", "amy", "megan", "sophie", "elizabeth", "michelle", "jill", "ch03", "ch19", "ch22", "ch33")),
    ("male", ("male", "boy", "nam", "remy", "xbot", "ybot", "adam", "aj", "josh", "eric", "leonard", "malcolm", "kachujin", "ch14", "ch21", "ch31")),
]

ANIMATION_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("meditate", ("meditat", "lotus", "zen", "yoga", "pray", "praying")),
    ("dance", ("danc", "hip_hop", "hip hop", "hiphop", "macarena", "samba", "twist", "breakdance", "silly")),
    ("wave", ("wave", "waving", "greet")),
    ("sit", ("sit", "sitting", "chair")),
    ("jump", ("jump", "leap")),
    ("run", ("run", "running", "jog", "sprint")),
    ("walk", ("walk", "walking", "stroll")),
    ("idle", ("idle", "breathing", "standing")),
]


def is_valid_fbx_binary(path: Path) -> bool:
    try:
        if not path.is_file() or path.stat().st_size < MIN_FBX_BYTES:
            return False
        with path.open("rb") as fh:
            header = fh.read(24)
        return header.startswith(FBX_MAGIC)
    except OSError:
        return False


def classify_fbx(stem: str) -> tuple[str, str] | None:
    """Return ('characters' | 'animations', canonical_name) or None if unmatched."""
    normalized = re.sub(r"[\s\-]+", "_", stem.strip().lower())
    # Exact canonical match first
    for key, _ in CHARACTER_KEYWORDS:
        if normalized == key:
            return ("characters", key)
    for key, _ in ANIMATION_KEYWORDS:
        if normalized == key:
            return ("animations", key)

    # Token / substring match (female before male)
    tokens = set(re.split(r"[^a-z0-9]+", normalized))
    for key, kws in CHARACTER_KEYWORDS:
        for kw in kws:
            if kw in tokens or (len(kw) >= 4 and kw in normalized):
                if key == "male" and "female" in normalized:
                    continue
                return ("characters", key)

    for key, kws in ANIMATION_KEYWORDS:
        for kw in kws:
            if kw in tokens or kw in normalized:
                return ("animations", key)

    return None


def scan_sources(source_dirs: list[Path]) -> dict[tuple[str, str], Path]:
    """Scan source directories for valid Mixamo FBX files, keeping newest per slot."""
    found: dict[tuple[str, str], tuple[int, float, Path]] = {}
    for src_dir in source_dirs:
        if not src_dir.is_dir():
            continue
        for entry in src_dir.iterdir():
            if not entry.is_file() or entry.suffix.lower() != ".fbx":
                continue
            if not is_valid_fbx_binary(entry):
                continue
            slot = classify_fbx(entry.stem)
            if not slot:
                continue
            exact_bonus = 1 if entry.stem.strip().lower() == slot[1] else 0
            mtime = entry.stat().st_mtime
            prev = found.get(slot)
            if prev is None or (exact_bonus, mtime) > (prev[0], prev[1]):
                found[slot] = (exact_bonus, mtime, entry)
    return {slot: info[2] for slot, info in found.items()}


def import_mixamo(source_dirs: list[Path], dest_dir: Path, dry_run: bool = False) -> dict:
    dest_dir.mkdir(parents=True, exist_ok=True)
    matched = scan_sources(source_dirs)

    manifest: dict = {
        "available": False,
        "characters": {},
        "animations": {},
    }

    # Include any already-imported canonical FBX files in dest_dir as fallback
    for kind, table in (("characters", CHARACTER_KEYWORDS), ("animations", ANIMATION_KEYWORDS)):
        for key, _ in table:
            dest_file = dest_dir / f"{key}.fbx"
            src_file = matched.get((kind, key))
            source_name = None

            if src_file is not None:
                source_name = src_file.name
                if not dry_run and src_file.resolve() != dest_file.resolve():
                    shutil.copy2(src_file, dest_file)
            elif is_valid_fbx_binary(dest_file):
                source_name = dest_file.name

            if (src_file is not None and dry_run) or is_valid_fbx_binary(dest_file):
                size = src_file.stat().st_size if (src_file and dry_run) else dest_file.stat().st_size
                manifest[kind][key] = {
                    "url": f"/assets/mixamo/{key}.fbx",
                    "size": size,
                    "source": source_name or f"{key}.fbx",
                }

    manifest["available"] = len(manifest["characters"]) > 0

    manifest_path = dest_dir / "manifest.json"
    if not dry_run:
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    return manifest


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    default_downloads = Path(os.environ.get("USERPROFILE") or Path.home()) / "Downloads"
    default_raw = repo_root / "tools" / "mixamo_raw"
    default_dest = repo_root / "site" / "assets" / "mixamo"

    parser = argparse.ArgumentParser(description="Import Mixamo FBX files into site/assets/mixamo/")
    parser.add_argument("--src", action="append", type=Path, help="Extra source directory to scan for .fbx files")
    parser.add_argument("--dest", type=Path, default=default_dest, help="Destination directory (default: site/assets/mixamo)")
    parser.add_argument("--dry-run", action="store_true", help="Scan without copying files or writing manifest.json")
    args = parser.parse_args()

    sources = [default_raw, default_downloads]
    if args.src:
        sources.extend(args.src)

    manifest = import_mixamo(sources, args.dest, dry_run=args.dry_run)
    print(json.dumps(manifest, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
