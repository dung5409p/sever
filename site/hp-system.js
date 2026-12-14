// ============================================================================
// Liên Quân Mobile + Roblox Hybrid HP Bar System
// Manages #player-hp-hud, #hp-popups, #hp-damage-vignette, and #ko-overlay
// ============================================================================

const TRAIL_HOLD_SEC = 0.22;
const TRAIL_DRAIN_RATE = 46; // HP per second
const AUTO_HIDE_SEC = 1.2;
const KO_DURATION_SEC = 3.0;
const VIGNETTE_SEC = 0.48;
const POPUP_TTL_SEC = 0.95;

const BASE_CSS = `
:where(#player-hp-hud){
  position:absolute;left:50%;bottom:84px;transform:translateX(-50%);
  z-index:6;width:min(320px,calc(100% - 28px));padding:7px 10px 8px;
  border-radius:10px;background:rgba(12,22,36,.88);border:1px solid rgba(154,196,232,.42);
  box-shadow:0 6px 18px rgba(4,10,22,.5);color:#f7f9fc;pointer-events:none;
  font:700 .78rem/1.2 system-ui,sans-serif;
  opacity:1;transition:opacity .28s ease,transform .28s ease;
}
:where(#player-hp-hud.hp-hidden){opacity:0;transform:translate(-50%,8px)}
:where(#player-hp-hud .hp-hud-head){display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;font-size:.74rem;letter-spacing:.03em}
:where(#player-hp-hud .hp-bar-track){position:relative;height:12px;border-radius:6px;overflow:hidden;background:rgba(10,16,28,.9);border:1px solid rgba(255,255,255,.16)}
:where(#player-hp-trail){position:absolute;inset:0 auto 0 0;width:100%;background:linear-gradient(90deg,#ffffff,#f7b731);transition:none}
:where(#player-hp-fill){position:absolute;inset:0 auto 0 0;width:100%;background:#2ecc71;transition:width .1s ease-out,background-color .18s ease}
:where(#player-hp-hud .hp-ticks){position:absolute;inset:0;display:grid;grid-template-columns:repeat(5,1fr);pointer-events:none}
:where(#player-hp-hud .hp-ticks i){display:block;border-right:1px solid rgba(8,14,24,.55)}
:where(#player-hp-hud .hp-ticks i:last-child){border-right:0}
:where(#hp-popups){position:absolute;left:50%;bottom:124px;transform:translateX(-50%);z-index:7;pointer-events:none;display:grid;justify-items:center;gap:2px}
:where(.hp-popup){font:800 1rem/1 system-ui,sans-serif;text-shadow:0 2px 6px rgba(0,0,0,.75);animation:hp-float .95s cubic-bezier(.2,.8,.2,1) forwards}
:where(.hp-popup.damage){color:#ff6b6b}
:where(.hp-popup.heal){color:#4ade80}
@keyframes hp-float{0%{opacity:0;transform:translateY(8px) scale(.85)}18%{opacity:1;transform:translateY(0) scale(1.08)}100%{opacity:0;transform:translateY(-28px) scale(.95)}}
:where(#hp-damage-vignette){position:absolute;inset:0;z-index:5;pointer-events:none;opacity:0;background:radial-gradient(circle at center,transparent 56%,rgba(231,76,60,.52) 100%);transition:opacity .18s ease-out}
:where(#hp-damage-vignette.active){opacity:1}
:where(#ko-overlay){position:absolute;inset:0;z-index:9;display:grid;place-items:center;background:rgba(10,14,24,.72);backdrop-filter:blur(3px);color:#fff5f5;text-align:center}
:where(#ko-overlay .ko-card){padding:18px 26px;border-radius:14px;background:rgba(24,14,20,.92);border:1px solid rgba(231,76,60,.65);box-shadow:0 12px 32px rgba(0,0,0,.6)}
:where(#ko-overlay h2){margin:0 0 6px;font:800 1.25rem/1.2 system-ui,sans-serif;color:#ff7675;letter-spacing:.04em}
:where(#ko-overlay p){margin:0;font:600 .9rem/1.4 system-ui,sans-serif;color:#f4e9e9}
`;

function ensureBaseStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('hp-system-base-style')) return;
  const style = document.createElement('style');
  style.id = 'hp-system-base-style';
  style.textContent = BASE_CSS;
  document.head.append(style);
}

function tierColor(pct) {
  if (pct > 55) return { tier: 'high', color: '#2ecc71' };
  if (pct > 25) return { tier: 'mid', color: '#f1c40f' };
  return { tier: 'low', color: '#e74c3c' };
}

function createEl(tag, attrs = {}) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'className') el.className = v;
    else if (k === 'textContent') el.textContent = v;
    else el.setAttribute(k, v);
  }
  return el;
}

/**
 * Creates the Liên Quân Mobile + Roblox hybrid HP HUD system.
 * @param {{ stage?: HTMLElement, onRespawn?: () => void }} opts
 */
export function createHpSystem({ stage, onRespawn } = {}) {
  ensureBaseStyles();
  const mount = stage || document.body;
  const created = [];
  const register = el => {
    created.push(el);
    return el;
  };

  let vignetteEl = mount.querySelector('#hp-damage-vignette') || document.getElementById('hp-damage-vignette');
  if (!vignetteEl) {
    vignetteEl = register(createEl('div', { id: 'hp-damage-vignette', 'aria-hidden': 'true' }));
    mount.append(vignetteEl);
  }

  let hudEl = mount.querySelector('#player-hp-hud') || document.getElementById('player-hp-hud');
  let trailEl;
  let fillEl;
  let textEl;

  if (!hudEl) {
    hudEl = register(createEl('section', {
      id: 'player-hp-hud',
      className: 'hp-hidden',
      role: 'status',
      'aria-label': 'Thanh máu nhân vật'
    }));
    const head = createEl('div', { className: 'hp-hud-head' });
    const label = createEl('span', { className: 'hp-hud-label', textContent: 'HP' });
    textEl = createEl('span', { id: 'player-hp-text', textContent: '100 / 100' });
    head.append(label, textEl);

    const track = createEl('div', { className: 'hp-bar-track' });
    trailEl = createEl('div', { id: 'player-hp-trail', className: 'trail' });
    fillEl = createEl('div', { id: 'player-hp-fill', className: 'fill' });
    const ticks = createEl('div', { className: 'hp-ticks ticks', 'aria-hidden': 'true' });
    for (let i = 0; i < 4; i++) ticks.append(createEl('span', { className: 'hp-tick' }));
    track.append(trailEl, fillEl, ticks);

    hudEl.append(head, track);
    mount.append(hudEl);
  } else {
    trailEl = hudEl.querySelector('#player-hp-trail') || hudEl.querySelector('.trail');
    fillEl = hudEl.querySelector('#player-hp-fill') || hudEl.querySelector('.fill');
    textEl = hudEl.querySelector('#player-hp-text');
    hudEl.classList.add('hp-hidden');
  }

  let popupsEl = mount.querySelector('#hp-popups') || document.getElementById('hp-popups');
  if (!popupsEl) {
    popupsEl = register(createEl('div', { id: 'hp-popups', 'aria-hidden': 'true' }));
    mount.append(popupsEl);
  }

  let koEl = mount.querySelector('#ko-overlay') || document.getElementById('ko-overlay');
  let koCountdownEl;
  if (!koEl) {
    koEl = register(createEl('div', {
      id: 'ko-overlay',
      role: 'alertdialog',
      'aria-live': 'assertive'
    }));
    koEl.hidden = true;
    const card = createEl('div', { className: 'ko-card' });
    const title = createEl('h2', { textContent: 'BẠN ĐÃ GỤC NGÃ!' });
    const desc = createEl('p');
    koCountdownEl = createEl('strong', { id: 'ko-countdown', textContent: '3' });
    desc.append('Hồi sinh tại cổng trường sau ', koCountdownEl, ' giây…');
    card.append(title, desc);
    koEl.append(card);
    mount.append(koEl);
  } else {
    koCountdownEl = koEl.querySelector('#ko-countdown');
    koEl.hidden = true;
  }

  let hp = 100;
  let maxHp = 100;
  let trailHp = 100;
  let trailHoldTimer = 0;
  let fullElapsed = AUTO_HIDE_SEC;
  let vignetteTimer = 0;
  let koActive = false;
  let koTimer = 0;
  let koTriggered = false;
  let isHidden = true;
  const activePopups = [];

  function setHidden(nextHidden) {
    const val = Boolean(nextHidden);
    if (isHidden === val) return;
    isHidden = val;
    hudEl.classList.toggle('hp-hidden', val);
  }

  function spawnPopup(delta) {
    if (!popupsEl || !delta) return;
    const isDamage = delta < 0;
    const label = isDamage ? `-${Math.abs(Math.round(delta))}` : `+${Math.round(delta)}`;
    const node = createEl('span', {
      className: `hp-popup ${isDamage ? 'damage' : 'heal'}`,
      textContent: label
    });
    popupsEl.append(node);
    activePopups.push({ node, ttl: POPUP_TTL_SEC });
    while (activePopups.length > 8) {
      const oldest = activePopups.shift();
      oldest?.node?.remove();
    }
  }

  function renderBars() {
    const safeMax = Math.max(1, maxHp);
    const pct = Math.max(0, Math.min(100, (hp / safeMax) * 100));
    const trailPct = Math.max(pct, Math.min(100, (trailHp / safeMax) * 100));
    const { tier, color } = tierColor(pct);

    if (fillEl) {
      fillEl.style.width = `${pct.toFixed(2)}%`;
      fillEl.style.backgroundColor = color;
    }
    if (trailEl) {
      trailEl.style.width = `${trailPct.toFixed(2)}%`;
    }
    if (textEl) {
      textEl.textContent = `${Math.round(hp)} / ${Math.round(safeMax)}`;
    }
    hudEl.dataset.tier = tier;
  }

  function updateKoCountdownText() {
    if (!koCountdownEl) return;
    const secs = Math.max(1, Math.ceil(koTimer));
    koCountdownEl.textContent = String(secs);
  }

  function setHp(nextHp, nextMaxHp = maxHp, opts = {}) {
    const prevHp = hp;
    const safeMax = Math.max(1, Number(nextMaxHp) || 100);
    const clampedHp = Math.max(0, Math.min(safeMax, Number(nextHp ?? safeMax)));
    maxHp = safeMax;
    hp = clampedHp;

    const diff = hp - prevHp;
    const silent = Boolean(opts?.silent);
    const explicitDelta = typeof opts?.delta === 'number' ? opts.delta : null;

    if (silent) {
      trailHp = Math.max(hp, Math.min(maxHp, trailHp));
      if (hp >= maxHp) trailHp = maxHp;
    } else if (diff < -0.01 || (opts?.forceFx && explicitDelta !== null && explicitDelta < 0)) {
      const dmg = Math.abs(diff < -0.01 ? diff : explicitDelta);
      trailHp = Math.max(trailHp, prevHp);
      trailHoldTimer = TRAIL_HOLD_SEC;
      fullElapsed = 0;
      setHidden(false);
      vignetteTimer = VIGNETTE_SEC;
      vignetteEl?.classList.add('active');
      spawnPopup(-dmg);
    } else if (diff > 0.01 || (opts?.forceFx && explicitDelta !== null && explicitDelta > 0)) {
      const gained = diff > 0.01 ? diff : explicitDelta;
      if (trailHp < hp) trailHp = hp;
      fullElapsed = 0;
      setHidden(false);
      spawnPopup(gained);
    }

    if (hp < maxHp) {
      fullElapsed = 0;
      setHidden(false);
    }

    if (hp <= 0) {
      if (!koActive) {
        koActive = true;
        koTriggered = false;
        koTimer = KO_DURATION_SEC;
        if (koEl) koEl.hidden = false;
        updateKoCountdownText();
      }
    } else if (koActive) {
      koActive = false;
      koTriggered = false;
      koTimer = 0;
      if (koEl) koEl.hidden = true;
    }

    renderBars();
  }

  function update(dt) {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.5) : 0;
    if (step <= 0) return;

    if (trailHp > hp) {
      if (trailHoldTimer > 0) {
        trailHoldTimer = Math.max(0, trailHoldTimer - step);
      } else {
        trailHp = Math.max(hp, trailHp - TRAIL_DRAIN_RATE * step);
      }
    } else if (trailHp < hp) {
      trailHp = hp;
    }

    if (vignetteTimer > 0) {
      vignetteTimer = Math.max(0, vignetteTimer - step);
      if (vignetteTimer === 0) vignetteEl?.classList.remove('active');
    }

    for (let i = activePopups.length - 1; i >= 0; i--) {
      activePopups[i].ttl -= step;
      if (activePopups[i].ttl <= 0) {
        activePopups[i].node.remove();
        activePopups.splice(i, 1);
      }
    }

    if (hp >= maxHp && trailHp >= maxHp - 0.2) {
      fullElapsed += step;
      if (fullElapsed >= AUTO_HIDE_SEC) setHidden(true);
    } else {
      fullElapsed = 0;
      setHidden(false);
    }

    if (koActive) {
      koTimer = Math.max(0, koTimer - step);
      updateKoCountdownText();
      if (koTimer <= 0 && !koTriggered) {
        koTriggered = true;
        onRespawn?.();
      }
    }

    renderBars();
  }

  function reset() {
    hp = 100;
    maxHp = 100;
    trailHp = 100;
    trailHoldTimer = 0;
    fullElapsed = AUTO_HIDE_SEC;
    vignetteTimer = 0;
    koActive = false;
    koTimer = 0;
    koTriggered = false;
    vignetteEl?.classList.remove('active');
    if (koEl) koEl.hidden = true;
    while (activePopups.length) {
      activePopups.pop()?.node?.remove();
    }
    setHidden(true);
    renderBars();
  }

  function destroy() {
    while (activePopups.length) {
      activePopups.pop()?.node?.remove();
    }
    for (const el of created) el.remove();
  }

  renderBars();

  return {
    setHp,
    getHp: () => ({ hp, maxHp, trailHp, ko: koActive, hidden: isHidden }),
    update,
    reset,
    destroy
  };
}
