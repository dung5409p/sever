---
name: aaa-threejs-webgl2-architecture
description: >-
  Architect and upgrade Three.js WebGL2 scenes (especially zero-bundler ES module apps
  using instancing, custom onBeforeCompile shaders, dual Ortho/Perspective cameras, and
  custom post-processing) toward AAA visual quality without breaking performance budgets.
  Use when auditing WebGL2 rendering bottlenecks, designing Hybrid GI, dual-camera shadows,
  AgX post-processing, KTX2/Meshopt asset compression, or foliage/puddle shaders.
---

# AAA Three.js WebGL2 Upgrade Architecture

Follow these architectural invariants before implementing heavy visual upgrades in a Three.js WebGL2 project:

## 1. Asset Budget & Resolution Unlock First (Tier 0)
- **Audit `assets/` sizes before adding effects.** Convert bloated FBX / non-PBR character rigs into compressed `.glb` (Meshopt + WebP/KTX2, shared skeleton animations) to reclaim load budget first.
- **Check hidden resolution clamps.** Verify `renderer.setPixelRatio` / dynamic pixel-ceiling functions (`pixelRatioFor`) are not silently downscaling 1080p/1440p desktops; introduce a dedicated `ultra` tier before increasing shader complexity.
- **Keep vendor dependencies aligned.** In zero-bundler native ES module apps, vendor `GLTFLoader`, `KTX2Loader`, `MeshoptDecoder`, and `EXRLoader` locally and update Service Worker precache lists together.

## 2. Shader & Tone-Mapping Integrity
- **Never overwrite `material.onBeforeCompile`.** Always wrap existing hooks with a `chainOnBeforeCompile(mat, keySuffix, fn)` helper so weather, wind, lighting, and custom passes compose cleanly.
- **Sync Tone Mapping across every pass.** When switching to `AgXToneMapping`, apply the exact matching AgX curve inside custom fullscreen `postfx` composite shaders AND keep depth-cleared overlays (e.g., FPV viewmodels) color-matched.
- **Protect hardware MSAA fallback.** When enabling `samples: 4` on `HalfFloatType` render targets with `DepthTexture`, feature-detect support and automatically fall back to `samples: 0` + edge AA on restrictive drivers (e.g., ANGLE D3D11).

## 3. Dual-Camera Shadows & Rain Reflections
- **Never feed an `OrthographicCamera` into perspective-only CSM plugins.** Use dynamic zoom-fitted shadow frustums + world-space texel snapping in Orthographic mode, and 2–3 perspective cascades + Vogel-Disk PCF + IGN + Screen-Space Contact Shadows in Perspective FPV.
- **Prefer Planar Mirror over SSR for top-down rain puddles.** SSR misses upper floors when looking downward in Ortho; reuse a single low-res (1/3–1/2) planar reflection render pass at ground puddle height (`y ≈ 0.03`) distorted by ripple normals.

## 4. Hybrid GI for Instanced Geometry + Cutaway Floors
- **Never assign per-instance `lightMap` UV2 onto a shared `InstancedMesh(unitBox)`.** Instead:
  1. Merge static architectural shells per cutaway unit (e.g., per building floor) with clean `uv1` channels for baked Day + Night Lightmaps (RGBM / HalfFloat KTX2).
  2. Bake a compact **3D Irradiance Volume** (`Data3DTexture` L1-SH) and sample it by world position in shared material shaders so all `InstancedMesh` props, trees, and animated characters receive bounced indoor/outdoor GI seamlessly.

## 5. High-Value Surface & Foliage Upgrades
- **PostFX chain:** 5-tap depth-min-diff normals + GTAO Multi-Bounce (0 extra draw calls) -> Dual-Kawase 5-mip Bloom -> Height-based Aerial Perspective -> Shadow-Map God Rays.
- **Materials & Foliage:** Pair 2K KTX2 (`UASTC` normal/ORM, `ETC1S` albedo) with distance-faded POM (4–6 steps) and `InstancedMesh` macro breakup decals; give canopy cards **spherical transferred normals** + **backlit subsurface scattering (SSS)**.
