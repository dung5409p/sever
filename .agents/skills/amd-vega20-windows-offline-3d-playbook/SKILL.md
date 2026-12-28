---
name: amd-vega20-windows-offline-3d-playbook
description: >-
  Select compatible GPU/CPU backends, offline baking tools, AI PBR pipelines, and
  3D Gaussian Splatting (3DGS) workflows on Windows workstations powered by AMD Vega 20
  GPUs (Radeon Pro VII / Instinct MI50, gfx906, 16GB HBM2) paired with multi-core CPUs.
  Use when planning photogrammetry, lightmap baking, AI texture delighting/upscaling,
  or 3DGS training without hitting unsupported CUDA/HIP/TDR failures.
---

# AMD Vega 20 (`gfx906`) Windows Offline 3D Playbook

## 1. Verified Compute Backend Matrix (Windows)
Use the right execution backend for each workload on AMD Radeon Pro VII / MI50 (`gfx906`, 16GB HBM2):
- **Use Vulkan Compute:** Brush 3DGS (`brush_app`), Godot 4 `LightmapGI`, Material Maker.
- **Use ONNX-DirectML (Python 3.12 venv):** Real-ESRGAN upscaling, Depth Anything V2, YOLO/SAM2 occlusion masking. (Note: `torch-directml` lags recent PyTorch releases; always benchmark new `diffusers` models like StableDelight/Marigold-IID for GPU vs silent CPU fallback.)
- **Use OpenCL 2.0:** LuxCoreRender GPU path tracing.
- **Use High-Thread CPU (e.g., Dual Xeon):** Blender Cycles CPU + Intel OIDN denoising, COLMAP SfM, OpenMVS, Godot JNLM/OIDN denoising, `toktx` / `gltf-transform` batch compression.
- **Avoid on Windows Vega 20:** CUDA-only tools and AMD HIP Cycles/OIDN GPU (HIP requires RDNA/RX 5000+ architecture).
- **Watch Windows TDR (2s limit):** Long single-dispatch Vulkan compute shaders (Ultra `LightmapGI` or heavy 2K 3DGS) can trigger driver resets unless tile/batch sizes are tuned or `TdrDelay` is raised cleanly by the user.

## 2. Multi-Video 3DGS & Photogrammetry Quality Gates
Before running COLMAP, OpenMVS, or Brush on field footage:
1. **Verify true parallax:** Reject stationary camera clips (even 4K60) for SfM/OpenMVS; use them only for clean 2D texture projection.
2. **Audit temporal consistency across capture years:** Never blindly merge footage taken before and after major landmarks were built without masking changed zones, or ghosting will appear.
3. **Mask occluders first:** Run object/crowd/tent masks (or use clean empty-scene 4K walkthrough + flycam) before training 3DGS with `--sh-degree 3 --max-resolution 2048 --lpips-loss-weight 0.05`.
4. **Compress for web delivery:** Convert multi-million splat `.ply` outputs with `splat-transform` (SOGS/SPZ) to achieve ~10x–20x size reduction before web deployment.

## 3. Photo-to-PBR & Hero Landmark Workflow
- Extract high-res patches from 4K frames/photos -> AI upscale (`onnxruntime-directml`) -> delight -> tile/author 2048² Albedo + Normal + packed ORM (`R=AO, G=Roughness, B=Metalness`) + Height -> encode via `toktx --t2` (`ETC1S` for albedo, `UASTC` for normal/ORM).
- For architectural landmarks lacking 360° unobstructed photos, model clean beveled hard-surface geometry in Blender from measured dimensions and project delighted 4K camera textures onto clean UVs instead of forcing noisy partial photogrammetry.
