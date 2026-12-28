// =============================================================================
// CAMPUS COLOR GRADE - một đường cong màu duy nhất cho scene, FPV overlay & postfx
// AgX (r170) + "Punchy" look (ASC CDL slope/power/saturation) -> tương phản sâu,
// màu gạch đỏ / tường vàng / cây xanh tươi mà vùng sáng không cháy.
// =============================================================================

export const CAMPUS_GRADE_GLSL = /* glsl */ `
const mat3 CG_REC2020_TO_SRGB = mat3(
  vec3( 1.6605, -0.1246, -0.0182 ),
  vec3( -0.5876, 1.1329, -0.1006 ),
  vec3( -0.0728, -0.0083, 1.1187 )
);
const mat3 CG_SRGB_TO_REC2020 = mat3(
  vec3( 0.6274, 0.0691, 0.0164 ),
  vec3( 0.3293, 0.9195, 0.0880 ),
  vec3( 0.0433, 0.0113, 0.8956 )
);
const mat3 CG_AGX_INSET = mat3(
  vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
  vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
  vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
);
const mat3 CG_AGX_OUTSET = mat3(
  vec3( 1.1271005818144368, -0.1413297634984383, -0.14132976349843826 ),
  vec3( -0.11060664309660323, 1.157823702216272, -0.11060664309660294 ),
  vec3( -0.016493938717834573, -0.016493938717834257, 1.2519364065950405 )
);
vec3 cgAgxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4
    - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
// Nhận màu HDR tuyến tính đã nhân exposure, trả về sRGB-linear trong [0,1].
vec3 campusToneMap(vec3 color) {
  color = CG_AGX_INSET * (CG_SRGB_TO_REC2020 * max(color, vec3(0.0)));
  color = clamp((log2(max(color, vec3(1e-10))) + 12.47393) / 16.5, 0.0, 1.0);
  color = cgAgxContrast(color);
  color = pow(max(color * 1.045, vec3(0.0)), vec3(1.24));
  float cgLum = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(vec3(0.0), cgLum + (color - cgLum) * 1.30);
  color = pow(max(CG_AGX_OUTSET * color, vec3(0.0)), vec3(2.2));
  return clamp(CG_REC2020_TO_SRGB * color, 0.0, 1.0);
}
`;

let installed = false;

// Gắn đường cong vào CustomToneMapping để vật liệu Three.js khớp 100% với composite.
export function installCampusToneMapping(T, renderer) {
  const chunk = T.ShaderChunk;
  const stub = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (!installed && chunk?.tonemapping_pars_fragment?.includes(stub)) {
    chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(
      stub,
      `${CAMPUS_GRADE_GLSL}\nvec3 CustomToneMapping( vec3 color ) { return campusToneMap( toneMappingExposure * color ); }`
    );
    installed = true;
  }
  // Ánh trời ban ngày hắt vào bóng râm: bớt sắc xanh như mắt đã quen sáng, ban đêm và lúc trời ngả vàng giữ nguyên
  const skyIrr = 'return PI * envMapColor.rgb * envMapIntensity;';
  if (chunk?.envmap_physical_pars_fragment?.includes(skyIrr)) {
    chunk.envmap_physical_pars_fragment = chunk.envmap_physical_pars_fragment.replace(skyIrr, `vec3 skyIrr = PI * envMapColor.rgb * envMapIntensity;
      float skyIrrLum = dot( skyIrr, vec3( 0.2126, 0.7152, 0.0722 ) );
      float skyIrrBlue = smoothstep( 0.0, 0.30, ( skyIrr.b - skyIrr.r ) / max( skyIrrLum, 1e-4 ) ) * smoothstep( 0.05, 0.30, skyIrrLum );
      return mix( skyIrr, vec3( skyIrrLum ), 0.40 * skyIrrBlue );`);
  }
  renderer.toneMapping = installed ? T.CustomToneMapping : T.AgXToneMapping;
  return installed;
}
