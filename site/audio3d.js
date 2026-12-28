// =============================================================================
// THPT NGUYEN TRAI 3D - PROCEDURAL WEB AUDIO ENGINE (Zero External Assets)
// Synthesizes subtle, natural Vietnamese campus ambience & interactive foley:
//   - Distance-triggered footsteps by surface (tile, grass, indoor, stairs)
//   - Soft bicycle rolling/pedaling hum + wheelie whoosh
//   - Adaptive ambient bed: day breeze + soft birdsong, rain + distant rumble,
//     night crickets, spatial fountain water splash at (0, 0, 11.8)
//   - Auto-unlocks cleanly on first pointerdown / keydown / touchstart
// =============================================================================

const FOUNTAIN_X = 0;
const FOUNTAIN_Y = 0;
const FOUNTAIN_Z = 11.8;

function makeNoiseBuffer(ctx, seconds, kind) {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    if (kind === 'white') {
      for (let i = 0; i < len; i++) {
        out[i] = Math.random() * 2 - 1;
      }
    } else if (kind === 'pink') {
      // Paul Kellet pink noise filter
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    } else {
      // Brown / red noise (soft deep rumble & wind body)
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.022 * w) / 1.022;
        out[i] = Math.max(-1, Math.min(1, last * 3.4));
      }
    }
    // Gentle crossfade at loop seam (first/last 256 samples) to prevent loop click
    const fade = Math.min(256, Math.floor(len * 0.1));
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      const tailIdx = len - fade + i;
      out[tailIdx] = out[tailIdx] * (1 - k) + out[i] * k;
    }
  }
  return buf;
}

export function createCampusAudio() {
  const AudioCtx = (typeof window !== 'undefined')
    ? (window.AudioContext || window.webkitAudioContext)
    : null;

  let ctx = null;
  let unlocked = false;
  let muted = false;
  let tabHidden = (typeof document !== 'undefined') ? document.hidden : false;
  let disposed = false;

  // Persistent graph nodes (created lazily upon first user gesture)
  let masterGain = null;
  let whiteBuf = null;
  let pinkBuf = null;
  let brownBuf = null;

  // Continuous ambient bed gain/filter targets
  let breezeGain = null;
  let breezeFilter = null;
  let rainPatterGain = null;
  let rainBodyGain = null;
  let cricketGain = null;
  let fountainGain = null;
  let fountainPanner = null;
  let bikeGain = null;
  let bikeFilter = null;
  let lamboGain = null;
  let lamboOsc1 = null;
  let lamboOsc2 = null;
  let lamboFilter = null;
  let tankGain = null;
  let tankFilter = null;
  let tankSubOsc = null;
  let tankSubGain = null;

  // State tracking across frames
  let stepAccum = 0;
  let stepSide = 1;
  let pedalAccum = 0;
  let prevWheelie = false;
  let prevGrounded = true;
  let lastSurface = 'tile';
  let birdTimer = 4.0 + Math.random() * 6.0;
  let rumbleTimer = 12.0 + Math.random() * 14.0;
  let clockT = 0;

  const MASTER_LEVEL = 0.52;

  function applyMasterLevel(immediate = false) {
    if (!ctx || !masterGain) return;
    const target = (muted || tabHidden) ? 0.0 : MASTER_LEVEL;
    const now = ctx.currentTime;
    if (immediate) {
      masterGain.gain.setValueAtTime(target, now);
    } else {
      masterGain.gain.setTargetAtTime(target, now, 0.08);
    }
  }

  function createLoopSource(buffer, offset = 0) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start(0, offset % buffer.duration);
    return src;
  }

  function initGraph() {
    if (ctx || !AudioCtx || disposed) return;
    try {
      ctx = new AudioCtx();
    } catch {
      ctx = null;
      return;
    }

    // Soft limiter -> masterGain -> destination (never clips!)
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 18;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.008;
    limiter.release.value = 0.18;

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0;
    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Pre-generate 3-second seamless noise buffers once
    whiteBuf = makeNoiseBuffer(ctx, 3.0, 'white');
    pinkBuf = makeNoiseBuffer(ctx, 3.5, 'pink');
    brownBuf = makeNoiseBuffer(ctx, 4.0, 'brown');

    // 1. Light daytime breeze (pink noise through slow-drifting bandpass)
    const breezeSrc = createLoopSource(pinkBuf, 0.2);
    breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 340;
    breezeFilter.Q.value = 0.65;
    breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.0;
    breezeSrc.connect(breezeFilter).connect(breezeGain).connect(limiter);

    // 2. Soft rain bed (patter + low warm body)
    const rainPatterSrc = createLoopSource(pinkBuf, 1.3);
    const rainHP = ctx.createBiquadFilter();
    rainHP.type = 'highpass';
    rainHP.frequency.value = 900;
    const rainLP = ctx.createBiquadFilter();
    rainLP.type = 'lowpass';
    rainLP.frequency.value = 4800;
    rainPatterGain = ctx.createGain();
    rainPatterGain.gain.value = 0.0;
    rainPatterSrc.connect(rainHP).connect(rainLP).connect(rainPatterGain).connect(limiter);

    const rainBodySrc = createLoopSource(brownBuf, 0.7);
    const rainBodyLP = ctx.createBiquadFilter();
    rainBodyLP.type = 'lowpass';
    rainBodyLP.frequency.value = 320;
    rainBodyGain = ctx.createGain();
    rainBodyGain.gain.value = 0.0;
    rainBodySrc.connect(rainBodyLP).connect(rainBodyGain).connect(limiter);

    // 3. Night crickets (soft dual-tone harmonic pulse chorus)
    const crkOsc1 = ctx.createOscillator();
    crkOsc1.type = 'sine';
    crkOsc1.frequency.value = 4120;
    const crkOsc2 = ctx.createOscillator();
    crkOsc2.type = 'sine';
    crkOsc2.frequency.value = 4345;

    const crkPulseLFO = ctx.createOscillator();
    crkPulseLFO.type = 'sine';
    crkPulseLFO.frequency.value = 14.5;
    const crkPulseDepth = ctx.createGain();
    crkPulseDepth.gain.value = 0.45;
    const crkPulseGate = ctx.createGain();
    crkPulseGate.gain.value = 0.5;
    crkPulseLFO.connect(crkPulseDepth).connect(crkPulseGate.gain);

    const crkSwellLFO = ctx.createOscillator();
    crkSwellLFO.type = 'sine';
    crkSwellLFO.frequency.value = 0.38;
    const crkSwellDepth = ctx.createGain();
    crkSwellDepth.gain.value = 0.45;
    const crkSwellGate = ctx.createGain();
    crkSwellGate.gain.value = 0.52;
    crkSwellLFO.connect(crkSwellDepth).connect(crkSwellGate.gain);

    const crkBP = ctx.createBiquadFilter();
    crkBP.type = 'bandpass';
    crkBP.frequency.value = 4230;
    crkBP.Q.value = 2.5;

    cricketGain = ctx.createGain();
    cricketGain.gain.value = 0.0;

    crkOsc1.connect(crkPulseGate);
    crkOsc2.connect(crkPulseGate);
    crkPulseGate.connect(crkSwellGate).connect(crkBP).connect(cricketGain).connect(limiter);

    crkOsc1.start();
    crkOsc2.start();
    crkPulseLFO.start();
    crkSwellLFO.start();

    // 4. Spatial fountain water splash at Thap Tri Thuc (0, 0, 11.8)
    const fntSrc = createLoopSource(pinkBuf, 2.1);
    const fntBP = ctx.createBiquadFilter();
    fntBP.type = 'bandpass';
    fntBP.frequency.value = 1650;
    fntBP.Q.value = 0.55;

    const fntLFO = ctx.createOscillator();
    fntLFO.type = 'sine';
    fntLFO.frequency.value = 0.85;
    const fntMod = ctx.createGain();
    fntMod.gain.value = 260;
    fntLFO.connect(fntMod).connect(fntBP.frequency);
    fntLFO.start();

    fountainGain = ctx.createGain();
    fountainGain.gain.value = 0.0;

    if (typeof ctx.createStereoPanner === 'function') {
      fountainPanner = ctx.createStereoPanner();
      fountainPanner.pan.value = 0;
      fntSrc.connect(fntBP).connect(fountainGain).connect(fountainPanner).connect(limiter);
    } else {
      fntSrc.connect(fntBP).connect(fountainGain).connect(limiter);
    }

    // 5. Soft bicycle rolling & tire hum
    const bikeSrc = createLoopSource(brownBuf, 1.9);
    bikeFilter = ctx.createBiquadFilter();
    bikeFilter.type = 'bandpass';
    bikeFilter.frequency.value = 260;
    bikeFilter.Q.value = 1.2;
    bikeGain = ctx.createGain();
    bikeGain.gain.value = 0.0;
    bikeSrc.connect(bikeFilter).connect(bikeGain).connect(limiter);

    // 6. Lamborghini sporty engine hum (warm dual-oscillator lowpass)
    lamboOsc1 = ctx.createOscillator();
    lamboOsc1.type = 'sawtooth';
    lamboOsc1.frequency.value = 56;
    lamboOsc2 = ctx.createOscillator();
    lamboOsc2.type = 'triangle';
    lamboOsc2.frequency.value = 112;
    lamboFilter = ctx.createBiquadFilter();
    lamboFilter.type = 'lowpass';
    lamboFilter.frequency.value = 220;
    lamboFilter.Q.value = 1.6;
    lamboGain = ctx.createGain();
    lamboGain.gain.value = 0.0;
    const lamboOsc2Gain = ctx.createGain();
    lamboOsc2Gain.gain.value = 0.55;
    lamboOsc1.connect(lamboFilter);
    lamboOsc2.connect(lamboOsc2Gain).connect(lamboFilter);
    lamboFilter.connect(lamboGain).connect(limiter);
    lamboOsc1.start();
    lamboOsc2.start();

    // 7. Tank steady low diesel & track rumble
    const tankSrc = createLoopSource(brownBuf, 2.7);
    tankFilter = ctx.createBiquadFilter();
    tankFilter.type = 'lowpass';
    tankFilter.frequency.value = 140;
    tankGain = ctx.createGain();
    tankGain.gain.value = 0.0;
    tankSrc.connect(tankFilter).connect(tankGain).connect(limiter);

    tankSubOsc = ctx.createOscillator();
    tankSubOsc.type = 'triangle';
    tankSubOsc.frequency.value = 42;
    tankSubGain = ctx.createGain();
    tankSubGain.gain.value = 0.0;
    tankSubOsc.connect(tankSubGain).connect(limiter);
    tankSubOsc.start();

    // Keep reference to limiter for one-shot events
    ctx._campusOut = limiter;
    applyMasterLevel(false);
  }

  function unlock() {
    if (disposed) return;
    if (!ctx) initGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        unlocked = true;
        applyMasterLevel(false);
      }).catch(() => {});
    } else if (ctx.state === 'running') {
      unlocked = true;
      applyMasterLevel(false);
    }
  }

  function onVisibility() {
    tabHidden = document.hidden;
    applyMasterLevel(false);
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  function isReady() {
    return !disposed && !muted && !tabHidden && !!ctx && ctx.state === 'running' && !!ctx._campusOut;
  }

  // ---------------------------------------------------------------------------
  // One-shot procedural sound synthesizers
  // ---------------------------------------------------------------------------

  function playFootstep(surface, speed) {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const out = ctx._campusOut;

    stepSide = -stepSide;
    const jitter = 1 + stepSide * 0.055 + (Math.random() - 0.5) * 0.08;
    const volScale = Math.min(1.15, Math.max(0.55, speed / 4.2));

    // Surface acoustic profiles
    let noiseFreq = 1550;
    let noiseQ = 1.1;
    let noiseDur = 0.036;
    let noiseGainVal = 0.075 * volScale;
    let thudFreqStart = 185;
    let thudFreqEnd = 82;
    let thudGainVal = 0.05 * volScale;
    let thudDur = 0.042;
    let usePink = false;

    if (surface === 'grass') {
      noiseFreq = 920;
      noiseQ = 0.6;
      noiseDur = 0.072;
      noiseGainVal = 0.068 * volScale;
      thudFreqStart = 115;
      thudFreqEnd = 58;
      thudGainVal = 0.022 * volScale;
      thudDur = 0.05;
      usePink = true;
    } else if (surface === 'indoor') {
      noiseFreq = 1280;
      noiseQ = 1.45;
      noiseDur = 0.038;
      noiseGainVal = 0.068 * volScale;
      thudFreqStart = 235;
      thudFreqEnd = 105;
      thudGainVal = 0.058 * volScale;
      thudDur = 0.048;
    } else if (surface === 'stairs') {
      noiseFreq = 1480;
      noiseQ = 1.25;
      noiseDur = 0.042;
      noiseGainVal = 0.082 * volScale;
      thudFreqStart = 165;
      thudFreqEnd = 72;
      thudGainVal = 0.075 * volScale;
      thudDur = 0.054;
    }

    // Filtered noise transient (shoe sole scrape/tap)
    const src = ctx.createBufferSource();
    src.buffer = usePink ? pinkBuf : whiteBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(noiseFreq * jitter, now);
    bp.Q.value = noiseQ;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(noiseGainVal, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + noiseDur);

    src.connect(bp).connect(g).connect(out);
    src.start(now, Math.random() * 2.0, noiseDur + 0.015);

    // Soft heel impact resonance
    if (thudGainVal > 0.005) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(thudFreqStart * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, thudFreqEnd * jitter), now + thudDur);

      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.0001, now);
      tg.gain.linearRampToValueAtTime(thudGainVal, now + 0.003);
      tg.gain.exponentialRampToValueAtTime(0.0001, now + thudDur);

      osc.connect(tg).connect(out);
      osc.start(now);
      osc.stop(now + thudDur + 0.01);
    }
  }

  function playBikePedalTick(speed) {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const out = ctx._campusOut;
    // Ultra-subtle mechanical chain/spoke tick
    const src = ctx.createBufferSource();
    src.buffer = whiteBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200 + Math.min(800, speed * 75), now);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    const amp = 0.018 * Math.min(1.2, speed / 6.0);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    src.connect(bp).connect(g).connect(out);
    src.start(now, Math.random() * 2.0, 0.025);
  }

  function playWheelieWhoosh() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const out = ctx._campusOut;

    const src = ctx.createBufferSource();
    src.buffer = pinkBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(1150, now + 0.16);
    bp.frequency.exponentialRampToValueAtTime(480, now + 0.28);
    bp.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.29);

    src.connect(bp).connect(g).connect(out);
    src.start(now, Math.random() * 2.0, 0.32);
  }

  function playBirdsong() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const out = ctx._campusOut;

    // Gentle distant 2-3 note songbird phrase
    const notes = 2 + (Math.random() > 0.45 ? 1 : 0);
    const baseFreq = 2400 + Math.random() * 1100;
    const panVal = (Math.random() * 2 - 1) * 0.72;
    const dest = (typeof ctx.createStereoPanner === 'function') ? ctx.createStereoPanner() : null;
    if (dest) {
      dest.pan.value = panVal;
      dest.connect(out);
    }
    const targetNode = dest || out;

    let offset = 0;
    for (let i = 0; i < notes; i++) {
      const dur = 0.075 + Math.random() * 0.055;
      const t0 = now + offset;
      const fStart = baseFreq * (0.92 + Math.random() * 0.22);
      const fPeak = fStart * (1.18 + Math.random() * 0.24);
      const fEnd = fStart * (0.95 + Math.random() * 0.16);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.020 + Math.random() * 0.009, t0 + dur * 0.28);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(g).connect(targetNode);
      osc.start(t0);
      osc.stop(t0 + dur + 0.015);
      offset += dur + 0.045 + Math.random() * 0.06;
    }
  }

  function playDistantRumble() {
    if (!isReady()) return;
    const now = ctx.currentTime;
    const out = ctx._campusOut;

    const dur = 2.6 + Math.random() * 1.4;
    const src = ctx.createBufferSource();
    src.buffer = brownBuf;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(95, now);
    lp.frequency.linearRampToValueAtTime(58, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.032, now + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(lp).connect(g).connect(out);
    src.start(now, Math.random() * 1.0, dur + 0.1);
  }

  function playNoiseBurst({ buf, filterType, freqStart, freqEnd, Q = 1.0, attack = 0.003, dur = 0.1, gain = 0.1, startOffset = 0 }) {
    const t0 = ctx.currentTime + startOffset;
    const out = ctx._campusOut;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== undefined && freqEnd !== freqStart) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t0 + dur);
    }
    flt.Q.value = Q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt).connect(g).connect(out);
    src.start(t0, Math.random() * Math.max(0.2, buf.duration - dur - 0.1), dur + 0.03);
  }

  function playTone({ type = 'sine', freqStart, freqEnd, attack = 0.003, dur = 0.1, gain = 0.1, startOffset = 0, dest = null }) {
    const t0 = ctx.currentTime + startOffset;
    const out = dest || ctx._campusOut;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== undefined && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
  }

  const SOUND_PRESETS = {
    ak_shot() {
      // Sharp supersonic crack + punchy body thump + brief courtyard echo tail
      playNoiseBurst({ buf: whiteBuf, filterType: 'highpass', freqStart: 1350, freqEnd: 650, Q: 0.7, attack: 0.0015, dur: 0.065, gain: 0.24 });
      playTone({ type: 'sawtooth', freqStart: 1450, freqEnd: 240, attack: 0.001, dur: 0.032, gain: 0.11 });
      playTone({ type: 'triangle', freqStart: 175, freqEnd: 46, attack: 0.002, dur: 0.09, gain: 0.23 });
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 780, freqEnd: 380, Q: 0.9, attack: 0.012, dur: 0.22, gain: 0.075, startOffset: 0.04 });
    },
    ak_reload() {
      // Metallic magazine release -> insert clunk -> two-stage bolt rack
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 2700, freqEnd: 1900, Q: 2.2, attack: 0.002, dur: 0.04, gain: 0.085 });
      playTone({ type: 'triangle', freqStart: 1850, freqEnd: 1120, attack: 0.002, dur: 0.042, gain: 0.05 });
      playTone({ type: 'triangle', freqStart: 195, freqEnd: 88, attack: 0.003, dur: 0.065, gain: 0.11, startOffset: 0.36 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 1850, freqEnd: 1200, Q: 1.8, attack: 0.002, dur: 0.048, gain: 0.09, startOffset: 0.36 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 3100, freqEnd: 2400, Q: 2.6, attack: 0.003, dur: 0.055, gain: 0.095, startOffset: 0.78 });
      playTone({ type: 'triangle', freqStart: 2400, freqEnd: 1450, attack: 0.002, dur: 0.045, gain: 0.06, startOffset: 0.93 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 2650, freqEnd: 1800, Q: 2.2, attack: 0.002, dur: 0.045, gain: 0.09, startOffset: 0.93 });
    },
    ak_empty() {
      // Crisp dry-fire firing-pin click
      playTone({ type: 'triangle', freqStart: 2750, freqEnd: 860, attack: 0.001, dur: 0.022, gain: 0.085 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'highpass', freqStart: 3000, freqEnd: 2200, Q: 1.0, attack: 0.001, dur: 0.02, gain: 0.06 });
    },
    tank_fire() {
      // Deep cannon thump + muzzle blast + metallic breech ring
      playTone({ type: 'sine', freqStart: 112, freqEnd: 28, attack: 0.004, dur: 0.38, gain: 0.34 });
      playNoiseBurst({ buf: brownBuf, filterType: 'lowpass', freqStart: 460, freqEnd: 110, Q: 0.8, attack: 0.006, dur: 0.44, gain: 0.28 });
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 950, freqEnd: 320, Q: 0.9, attack: 0.004, dur: 0.22, gain: 0.14 });
      playTone({ type: 'triangle', freqStart: 560, freqEnd: 260, attack: 0.003, dur: 0.13, gain: 0.11, startOffset: 0.028 });
      playTone({ type: 'sine', freqStart: 1480, freqEnd: 1320, attack: 0.002, dur: 0.16, gain: 0.045, startOffset: 0.04 });
    },
    tank_boom() {
      // Heavy explosion rumble + debris crackle
      playTone({ type: 'sine', freqStart: 88, freqEnd: 22, attack: 0.005, dur: 0.62, gain: 0.36 });
      playNoiseBurst({ buf: brownBuf, filterType: 'lowpass', freqStart: 340, freqEnd: 75, Q: 0.7, attack: 0.008, dur: 0.88, gain: 0.34 });
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 1450, freqEnd: 420, Q: 0.85, attack: 0.005, dur: 0.38, gain: 0.18 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 2800, freqEnd: 1400, Q: 2.0, attack: 0.002, dur: 0.045, gain: 0.09, startOffset: 0.09 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 2400, freqEnd: 1100, Q: 2.0, attack: 0.002, dur: 0.05, gain: 0.075, startOffset: 0.19 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 2100, freqEnd: 950, Q: 1.8, attack: 0.002, dur: 0.055, gain: 0.06, startOffset: 0.31 });
    },
    lighter_flick() {
      // Metallic Zippo clink + flint wheel scrape + ignite whoosh
      playTone({ type: 'sine', freqStart: 2640, freqEnd: 2580, attack: 0.001, dur: 0.06, gain: 0.065 });
      playTone({ type: 'sine', freqStart: 4380, freqEnd: 4240, attack: 0.001, dur: 0.045, gain: 0.038 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 3900, freqEnd: 3100, Q: 2.2, attack: 0.003, dur: 0.055, gain: 0.085, startOffset: 0.042 });
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 920, freqEnd: 410, Q: 1.1, attack: 0.012, dur: 0.14, gain: 0.08, startOffset: 0.085 });
    },
    lambo_horn() {
      // Dual-tone Italian supercar horn (~415Hz / 523Hz)
      const now = ctx.currentTime;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, now);
      lp.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.012);
      g.gain.setValueAtTime(0.105, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      lp.connect(g).connect(ctx._campusOut);
      for (const freq of [415.3, 523.25]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.connect(lp);
        osc.start(now);
        osc.stop(now + 0.28);
      }
    },
    lambo_nitro() {
      // Turbo spool whistle + aggressive V12 surge + exhaust crackle
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 950, freqEnd: 3400, Q: 4.0, attack: 0.025, dur: 0.36, gain: 0.095 });
      playTone({ type: 'sine', freqStart: 880, freqEnd: 2900, attack: 0.03, dur: 0.34, gain: 0.04 });
      const now = ctx.currentTime;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      lp.frequency.exponentialRampToValueAtTime(1950, now + 0.24);
      lp.frequency.exponentialRampToValueAtTime(760, now + 0.56);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.12, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
      lp.connect(g).connect(ctx._campusOut);
      for (const [f0, f1, f2] of [[104, 275, 140], [208, 550, 280]]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(f1, now + 0.22);
        osc.frequency.exponentialRampToValueAtTime(f2, now + 0.56);
        osc.connect(lp);
        osc.start(now);
        osc.stop(now + 0.60);
      }
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 1200, freqEnd: 500, Q: 1.5, attack: 0.002, dur: 0.042, gain: 0.11, startOffset: 0.26 });
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 1450, freqEnd: 580, Q: 1.6, attack: 0.002, dur: 0.038, gain: 0.09, startOffset: 0.34 });
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 1050, freqEnd: 460, Q: 1.5, attack: 0.002, dur: 0.045, gain: 0.08, startOffset: 0.43 });
    },
    lambo_drift() {
      // Bandpass tire screech pulse
      const now = ctx.currentTime;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1320, now);
      bp.frequency.linearRampToValueAtTime(1620, now + 0.09);
      bp.frequency.linearRampToValueAtTime(1240, now + 0.22);
      bp.Q.value = 4.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.08, now + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
      bp.connect(g).connect(ctx._campusOut);
      for (const f of [985, 1042]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.connect(bp);
        osc.start(now);
        osc.stop(now + 0.24);
      }
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 1420, freqEnd: 1180, Q: 3.5, attack: 0.015, dur: 0.21, gain: 0.065 });
    },
    swing() {
      // Quick hand air whoosh
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 420, freqEnd: 1380, Q: 1.25, attack: 0.012, dur: 0.135, gain: 0.10 });
    },
    eat() {
      // Crisp bite / sip double crunch
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 1850, freqEnd: 1100, Q: 1.4, attack: 0.003, dur: 0.048, gain: 0.09 });
      playTone({ type: 'sine', freqStart: 230, freqEnd: 125, attack: 0.003, dur: 0.036, gain: 0.055 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 2050, freqEnd: 1250, Q: 1.5, attack: 0.003, dur: 0.045, gain: 0.08, startOffset: 0.115 });
      playTone({ type: 'sine', freqStart: 255, freqEnd: 140, attack: 0.003, dur: 0.034, gain: 0.048, startOffset: 0.115 });
    },
    // Vật phẩm rơi xuống đất; k: mạnh nhẹ theo tốc độ chạm và khoảng cách
    drop_soft(k = 1) {
      playTone({ type: 'sine', freqStart: 150, freqEnd: 62, attack: 0.002, dur: 0.07, gain: 0.15 * k });
      playNoiseBurst({ buf: pinkBuf, filterType: 'bandpass', freqStart: 720, freqEnd: 340, Q: 0.9, attack: 0.002, dur: 0.055, gain: 0.12 * k });
    },
    drop_box(k = 1) {
      playTone({ type: 'triangle', freqStart: 330, freqEnd: 150, attack: 0.0015, dur: 0.055, gain: 0.12 * k });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 1500, freqEnd: 820, Q: 1.4, attack: 0.0015, dur: 0.045, gain: 0.11 * k });
    },
    drop_click(k = 1) {
      for (const [f, a, d] of [[3150, 0.07, 0.10], [4720, 0.045, 0.07], [2210, 0.05, 0.06]]) playTone({ type: 'sine', freqStart: f, freqEnd: f * 0.97, attack: 0.001, dur: d, gain: a * k });
      playNoiseBurst({ buf: whiteBuf, filterType: 'highpass', freqStart: 3400, freqEnd: 2600, Q: 0.8, attack: 0.001, dur: 0.022, gain: 0.08 * k });
    },
    drop_metal(k = 1) {
      for (const [f, a, d, o] of [[640, 0.09, 0.15, 0], [1130, 0.07, 0.12, 0], [1870, 0.05, 0.10, 0.012], [2640, 0.03, 0.07, 0.03]]) playTone({ type: 'triangle', freqStart: f, freqEnd: f * 0.96, attack: 0.001, dur: d, gain: a * k, startOffset: o });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 2100, freqEnd: 1200, Q: 1.2, attack: 0.001, dur: 0.05, gain: 0.13 * k });
      playTone({ type: 'sine', freqStart: 125, freqEnd: 55, attack: 0.002, dur: 0.08, gain: 0.13 * k });
    },
    hitmarker() {
      // Subtle crisp tick
      playTone({ type: 'sine', freqStart: 2450, freqEnd: 1850, attack: 0.001, dur: 0.028, gain: 0.075 });
      playNoiseBurst({ buf: whiteBuf, filterType: 'bandpass', freqStart: 3800, freqEnd: 3200, Q: 2.8, attack: 0.001, dur: 0.02, gain: 0.055 });
    }
  };

  function trigger(eventName, level) {
    if (!eventName || !isReady()) return;
    const now = ctx.currentTime;
    const out = ctx._campusOut;
    const name = String(eventName).toLowerCase();

    if (Object.hasOwn(SOUND_PRESETS, name)) {
      SOUND_PRESETS[name](level);
      return;
    }

    if (name === 'wheelie') {
      playWheelieWhoosh();
      return;
    }

    if (name === 'jump') {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, now);
      bp.frequency.exponentialRampToValueAtTime(920, now + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.055, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      src.connect(bp).connect(g).connect(out);
      src.start(now, Math.random() * 2, 0.16);
      return;
    }

    if (name === 'land') {
      playFootstep(lastSurface, 5.2);
      return;
    }

    if (name === 'bell' || name === 'bikebell' || name === 'bike_bell') {
      // Nostalgic dual-ring Vietnamese bicycle bell
      for (const offset of [0, 0.12]) {
        const t0 = now + offset;
        for (const [freq, amp, dur] of [[1980, 0.055, 0.28], [3965, 0.025, 0.18], [2840, 0.018, 0.16]]) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(amp, t0 + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          osc.connect(g).connect(out);
          osc.start(t0);
          osc.stop(t0 + dur + 0.01);
        }
      }
      return;
    }

    if (name === 'kick' || name === 'ball' || name === 'hit') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.10);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    if (name === 'score' || name === 'win' || name === 'pickup' || name === 'hunt') {
      const freqs = (name === 'win') ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 783.99, 880.0];
      freqs.forEach((f, idx) => {
        const t0 = now + idx * 0.075;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.055, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        osc.connect(g).connect(out);
        osc.start(t0);
        osc.stop(t0 + 0.30);
      });
      return;
    }

    if (name === 'gate' || name === 'door') {
      const src = ctx.createBufferSource();
      src.buffer = brownBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(220, now);
      bp.frequency.linearRampToValueAtTime(160, now + 0.25);
      bp.Q.value = 2.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      src.connect(bp).connect(g).connect(out);
      src.start(now, Math.random() * 2, 0.3);
      return;
    }

    if (name === 'incense') {
      // Soft resonant chime for memorial incense lighting
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.04, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 1.15);
      return;
    }

    if (name === 'lighter') {
      // Crisp metallic Zippo flip-top click + flint spark hiss
      for (const [freq, amp, dur] of [[2480, 0.045, 0.055], [4120, 0.026, 0.042]]) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(amp, now + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      }
      const sparkT = now + 0.028;
      const src = ctx.createBufferSource();
      src.buffer = whiteBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3600, sparkT);
      bp.Q.value = 1.8;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, sparkT);
      sg.gain.linearRampToValueAtTime(0.055, sparkT + 0.008);
      sg.gain.exponentialRampToValueAtTime(0.0001, sparkT + 0.085);
      src.connect(bp).connect(sg).connect(out);
      src.start(sparkT, Math.random() * 1.8, 0.10);
      return;
    }

    if (name === 'lambo') {
      // Warm sporty supercar rev
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, now);
      lp.frequency.exponentialRampToValueAtTime(1480, now + 0.18);
      lp.frequency.exponentialRampToValueAtTime(520, now + 0.56);
      lp.Q.value = 2.0;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.068, now + 0.07);
      g.gain.exponentialRampToValueAtTime(0.032, now + 0.30);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
      lp.connect(g).connect(out);

      for (const [type, f0, f1, f2, lvl] of [['sawtooth', 92, 245, 118, 0.65], ['triangle', 184, 490, 236, 0.45]]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(f1, now + 0.19);
        osc.frequency.exponentialRampToValueAtTime(f2, now + 0.56);
        const og = ctx.createGain();
        og.gain.value = lvl;
        osc.connect(og).connect(lp);
        osc.start(now);
        osc.stop(now + 0.60);
      }
      return;
    }

    if (name === 'tank') {
      // Deep armored diesel rumble
      const src = ctx.createBufferSource();
      src.buffer = brownBuf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(170, now);
      lp.frequency.linearRampToValueAtTime(105, now + 0.55);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.095, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      src.connect(lp).connect(g).connect(out);
      src.start(now, Math.random() * 1.5, 0.60);

      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(48, now);
      sub.frequency.linearRampToValueAtTime(38, now + 0.50);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now);
      sg.gain.linearRampToValueAtTime(0.055, now + 0.06);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
      sub.connect(sg).connect(out);
      sub.start(now);
      sub.stop(now + 0.55);
      return;
    }

    if (name === 'puff') {
      // Soft celebratory pop + confetti whoosh
      const pop = ctx.createOscillator();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(185, now);
      pop.frequency.exponentialRampToValueAtTime(64, now + 0.085);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.0001, now);
      pg.gain.linearRampToValueAtTime(0.085, now + 0.006);
      pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      pop.connect(pg).connect(out);
      pop.start(now);
      pop.stop(now + 0.11);

      const src = ctx.createBufferSource();
      src.buffer = pinkBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(620, now);
      bp.frequency.exponentialRampToValueAtTime(2400, now + 0.24);
      bp.Q.value = 1.1;
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.linearRampToValueAtTime(0.068, now + 0.03);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      src.connect(bp).connect(wg).connect(out);
      src.start(now, Math.random() * 1.5, 0.30);

      for (const [idx, f] of [1046.5, 1318.5].entries()) {
        const t0 = now + 0.03 + idx * 0.045;
        const ch = ctx.createOscillator();
        ch.type = 'sine';
        ch.frequency.setValueAtTime(f, t0);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, t0);
        cg.gain.linearRampToValueAtTime(0.022, t0 + 0.008);
        cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        ch.connect(cg).connect(out);
        ch.start(t0);
        ch.stop(t0 + 0.24);
      }
      return;
    }

    if (name === 'equip') {
      // Subtle crisp equip click
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.032);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.036, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.045);

      const src = ctx.createBufferSource();
      src.buffer = whiteBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2600;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.018, now + 0.002);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      src.connect(hp).connect(ng).connect(out);
      src.start(now, Math.random() * 2.0, 0.025);
      return;
    }

    if (name === 'sit' || name === 'ui' || name === 'click') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(name === 'sit' ? 210 : 620, now);
      osc.frequency.exponentialRampToValueAtTime(name === 'sit' ? 120 : 420, now + 0.045);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.032, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.055);
    }
  }

  function update(state = {}) {
    if (disposed || !ctx) return;

    const dt = Math.max(0, Math.min(0.1, Number.isFinite(state.dt) ? state.dt : 0.016));
    const x = Number.isFinite(state.x) ? state.x : 0;
    const y = Number.isFinite(state.y) ? state.y : 0;
    const z = Number.isFinite(state.z) ? state.z : 0;
    const speed = Math.max(0, Number.isFinite(state.speed) ? state.speed : 0);
    const grounded = state.grounded !== undefined ? !!state.grounded : true;
    const vehicle = state.vehicle || (state.bike ? 'bike' : null);
    const onBike = vehicle === 'bike';
    const onLambo = vehicle === 'lambo';
    const onTank = vehicle === 'tank';
    const inVehicle = Boolean(vehicle);
    const wheelie = !!state.wheelie;
    const surface = state.surface || 'tile';
    const isNight = !!state.isNight;
    const isRain = !!state.isRain;

    lastSurface = surface;
    clockT += dt;

    if (!isReady()) {
      prevWheelie = wheelie;
      prevGrounded = grounded;
      return;
    }

    const now = ctx.currentTime;
    const tau = 0.22;

    // 1. Ambient breeze (soft in clear day, gentler at night/rain)
    const breezeTarget = isRain ? 0.016 : (isNight ? 0.020 : 0.042);
    const breezeMod = 320 + Math.sin(clockT * 0.42) * 95 + Math.sin(clockT * 0.19) * 55;
    breezeGain.gain.setTargetAtTime(breezeTarget, now, tau);
    breezeFilter.frequency.setTargetAtTime(breezeMod, now, 0.35);

    // 2. Rain ambience + occasional distant muffled rumble
    const rainPatterTarget = isRain ? 0.115 : 0.0;
    const rainBodyTarget = isRain ? 0.085 : 0.0;
    rainPatterGain.gain.setTargetAtTime(rainPatterTarget, now, 0.35);
    rainBodyGain.gain.setTargetAtTime(rainBodyTarget, now, 0.40);

    if (isRain) {
      rumbleTimer -= dt;
      if (rumbleTimer <= 0) {
        playDistantRumble();
        rumbleTimer = 18.0 + Math.random() * 20.0;
      }
    }

    // 3. Night crickets (clear night only)
    const cricketTarget = (isNight && !isRain) ? 0.016 : 0.0;
    cricketGain.gain.setTargetAtTime(cricketTarget, now, 0.45);

    // 4. Occasional daytime birdsong (clear day only)
    if (!isNight && !isRain) {
      birdTimer -= dt;
      if (birdTimer <= 0) {
        playBirdsong();
        birdTimer = 6.5 + Math.random() * 9.5;
      }
    }

    // 5. Spatial fountain water splash attenuated by 3D distance to (0, 0, 11.8)
    const dx = x - FOUNTAIN_X;
    const dy = y - FOUNTAIN_Y;
    const dz = z - FOUNTAIN_Z;
    const dist = Math.hypot(dx, dy, dz);
    const atten = (1 / (1 + (dist / 5.4) * (dist / 5.4))) * Math.max(0, 1 - dist / 32);
    const fountainTarget = atten * (isRain ? 0.055 : 0.095);
    fountainGain.gain.setTargetAtTime(fountainTarget, now, 0.12);
    if (fountainPanner) {
      const pan = Math.max(-0.75, Math.min(0.75, (-dx) / Math.max(6.0, dist)));
      fountainPanner.pan.setTargetAtTime(pan, now, 0.12);
    }

    // 6. Bicycle rolling hum + pedal ticks + wheelie whoosh
    if (onBike && grounded && speed > 0.25) {
      const normSpd = Math.min(1.0, speed / 8.5);
      bikeGain.gain.setTargetAtTime(0.018 + normSpd * 0.048, now, 0.10);
      bikeFilter.frequency.setTargetAtTime(220 + normSpd * 340, now, 0.10);
      pedalAccum += speed * dt;
      if (pedalAccum >= 1.35) {
        pedalAccum %= 1.35;
        playBikePedalTick(speed);
      }
    } else {
      bikeGain.gain.setTargetAtTime(0.0, now, 0.10);
      pedalAccum = 0;
    }

    if (onBike && wheelie && !prevWheelie) {
      playWheelieWhoosh();
    }

    // 7. Lamborghini sporty engine hum & Tank low diesel/track rumble
    if (onLambo) {
      const normLambo = Math.min(1.0, speed / 22.5);
      lamboGain.gain.setTargetAtTime(0.026 + normLambo * 0.052, now, 0.10);
      lamboOsc1.frequency.setTargetAtTime(56 + normLambo * 112, now, 0.09);
      lamboOsc2.frequency.setTargetAtTime(112 + normLambo * 224, now, 0.09);
      lamboFilter.frequency.setTargetAtTime(210 + normLambo * 620, now, 0.10);
    } else {
      lamboGain.gain.setTargetAtTime(0.0, now, 0.12);
    }

    if (onTank) {
      const normTank = Math.min(1.0, speed / 11.5);
      tankGain.gain.setTargetAtTime(0.046 + normTank * 0.068, now, 0.12);
      tankFilter.frequency.setTargetAtTime(135 + normTank * 145, now, 0.12);
      tankSubOsc.frequency.setTargetAtTime(40 + normTank * 24, now, 0.12);
      tankSubGain.gain.setTargetAtTime(0.024 + normTank * 0.028, now, 0.12);
    } else {
      tankGain.gain.setTargetAtTime(0.0, now, 0.14);
      tankSubGain.gain.setTargetAtTime(0.0, now, 0.14);
    }

    // 8. Footsteps triggered by movement distance (when walking/running on ground)
    if (!inVehicle && grounded && speed > 0.35) {
      const stride = speed > 4.2 ? 1.92 : 1.52;
      stepAccum += speed * dt;
      if (stepAccum >= stride) {
        stepAccum -= stride;
        playFootstep(surface, speed);
      }
    } else if (!grounded || inVehicle) {
      stepAccum = 0;
    }

    // Subtle landing thud when touching down from a jump
    if (grounded && !prevGrounded && !inVehicle) {
      playFootstep(surface, Math.max(3.8, speed));
    }

    prevWheelie = wheelie;
    prevGrounded = grounded;
  }

  function setMuted(flag) {
    muted = !!flag;
    applyMasterLevel(false);
  }

  function isMuted() {
    return muted;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
    ctx = null;
  }

  return {
    update,
    setMuted,
    isMuted,
    trigger,
    dispose
  };
}
