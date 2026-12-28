// =============================================================================
// ĐÈN ĐỘNG — bật lửa, đèn pha, chớp nòng, vụ nổ, đống lửa, đèn soi mặt nhân vật.
// Mỗi nguồn chỉ là một điểm mốc trong cảnh (createGlow). Mỗi khung, vài nguồn đáng kể nhất quanh
// người xem được đẩy vào uniform, nên thêm bớt đèn không bao giờ bắt shader biên dịch lại.
// =============================================================================
const known = new WeakMap();
const listOf = T => { if (!known.has(T)) known.set(T, new Set()); return known.get(T); };

// aim + cone: chùm đèn pha (hướng theo hệ trục của vật mang đèn, cone = cos góc mép chùm)
// core: độ to của bóng đèn (m²), càng lớn thì vùng sát đèn càng dịu; sudden: bật tắt tức thì
export function createGlow(T, { color = 0xffffff, intensity = 0, range = 9, core = .30, aim = null, cone = 0, sudden = false, weight = 1 } = {}) {
  const o = new T.Object3D();
  o.name = 'glow';
  Object.assign(o, { color: new T.Color(color), intensity, range, core, cone, aim: aim ? new T.Vector3(...aim).normalize() : null, sudden, weight, gain: 0 });
  listOf(T).add(new WeakRef(o));
  return o;
}

export function createGlowLights(T, scene, { slots = 4 } = {}) {
  const at = Array.from({ length: slots }, () => new T.Vector4()), col = at.map(() => new T.Vector4()), aim = at.map(() => new T.Vector4());
  const uniforms = { uGlowAt: { value: at }, uGlowCol: { value: col }, uGlowAim: { value: aim } };
  const refs = listOf(T), pos = new T.Vector3(), live = [];

  function shown(o, through) {
    let top = o;
    for (; top; top = top.parent) {
      if (top === scene) return true;
      if (!top.visible && top !== through) return false;
    }
    return false;
  }

  // through: thân nhân vật của chính mình bị ẩn ở góc nhìn thứ nhất nhưng đèn xe vẫn phải chiếu
  function update(focus, dt, through = null) {
    live.length = 0;
    for (const ref of refs) {
      const o = ref.deref();
      if (!o) { refs.delete(ref); continue; }
      const on = o.intensity > .004 && shown(o, through);
      if (!on) { o.gain = 0; continue; }
      o.getWorldPosition(pos);
      o.wx = pos.x; o.wy = pos.y; o.wz = pos.z;
      const gap = Math.max(0, Math.hypot(pos.x - focus.x, pos.y - focus.y, pos.z - focus.z) - o.range);
      o.score = o.intensity * o.weight / (1 + gap * gap * .02);
      if (gap < 70) live.push(o); else o.gain = 0;
    }
    live.sort((a, b) => b.score - a.score);
    let n = 0;
    for (const o of live) {
      if (n >= slots) { o.gain = 0; continue; }
      o.gain = o.sudden ? 1 : Math.min(1, o.gain + dt * 7);
      const k = o.intensity * o.gain / Math.PI;
      at[n].set(o.wx, o.wy, o.wz, 1 / (o.range * o.range));
      col[n].set(o.color.r * k, o.color.g * k, o.color.b * k, o.core);
      if (o.aim) { pos.copy(o.aim).transformDirection(o.matrixWorld); aim[n].set(pos.x, pos.y, pos.z, o.cone); } else aim[n].set(0, 0, 0, -2);
      n++;
    }
    for (; n < slots; n++) col[n].set(0, 0, 0, 0);
  }

  const head = /* glsl */`
#define GLOW_SLOTS ${slots}
uniform vec4 uGlowAt[GLOW_SLOTS];
uniform vec4 uGlowCol[GLOW_SLOTS];
uniform vec4 uGlowAim[GLOW_SLOTS];`;

  // Đặt sau khi lampN (pháp tuyến) và lampP (vị trí) ở hệ thế giới đã có
  const body = /* glsl */`
  for (int i = 0; i < GLOW_SLOTS; i++) {
    if (uGlowCol[i].w <= 0.) break;
    vec3 glowD = uGlowAt[i].xyz - lampP;
    float glow2 = dot(glowD, glowD), glowK = 1. - glow2 * uGlowAt[i].w;
    if (glowK <= 0.) continue;
    glowD *= inversesqrt(glow2 + 1e-5);
    glowK *= glowK / (glow2 + uGlowCol[i].w);
    float glowF = dot(lampN, glowD), glowW = .15;
    if (uGlowAim[i].w > -1.5) {
      float glowC = -dot(glowD, uGlowAim[i].xyz);
      glowK *= smoothstep(uGlowAim[i].w, mix(uGlowAim[i].w, 1., .62), glowC); glowW = .42;
    }
    vec3 glowE = uGlowCol[i].rgb * glowK;
    reflectedLight.directDiffuse += diffuseColor.rgb * glowE * mix(max(glowF, 0.), max(0., .5 + .5 * glowF), glowW);
    #ifdef STANDARD
      vec3 glowL = normalize((viewMatrix * vec4(glowD * lampR, 0.)).xyz);
      reflectedLight.directSpecular += min(glowE, vec3(2.4)) * PI * saturate(dot(geometryNormal, glowL)) * BRDF_GGX(glowL, geometryViewDir, geometryNormal, material);
    #endif
  }`;

  return { update, uniforms, head, body };
}
