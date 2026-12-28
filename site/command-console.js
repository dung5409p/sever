// ============================================================================
// KHUNG LỆNH ĐẶC BIỆT (E + O + P Command Console)
// Standalone UI + command parser/dispatcher for THPT Nguyễn Trãi Online
// ============================================================================

import { asset } from '/asset-url.js';

const CHORD_KEYS = new Set(['KeyE', 'KeyO', 'KeyP']);
const heldChord = new Set();
let chordFired = false;

/**
 * Returns true while the E+O+P chord is actively being held (or E is pressed alongside O/P)
 * so external key handlers (like KeyE nearby interaction) can suppress accidental triggers.
 */
export function isChordActive() {
  return chordFired || (heldChord.has('KeyE') && (heldChord.has('KeyO') || heldChord.has('KeyP')));
}

const TIME_MODES = ['realtime', 'morning', 'sunset', 'night'];
const WEATHER_MODES = ['clear', 'cloudy', 'rain'];
const CAMERA_MODES = ['first', 'overhead'];
const SPLAT_MODES = ['hybrid', 'splat', 'off'];
const QUALITY_MODES = ['auto', 'ultra', 'high', 'medium', 'low'];
const AVATAR_STYLES = ['mixamo', 'classic'];
const EMOTE_NAMES = ['wave', 'dance', 'meditate', 'stop'];
const SHOP_ITEMS = ['bread', 'rice', 'tea'];
const SPECIAL_ITEMS = ['ak47', 'lighter', 'lambo', 'tank'];
const GIVE_ITEMS = [...SHOP_ITEMS, ...SPECIAL_ITEMS, 'all'];
const LAMBO_COLORS = ['yellow', 'red', 'green', 'black', 'white'];
const LAMBO_ARGS = [...LAMBO_COLORS, 'on', 'off'];
const EQUIP_ARGS = [...SPECIAL_ITEMS, 'off'];
const TOGGLE_MODES = ['on', 'off'];

const QUICK_CHIPS = [
  '/give all',
  '/lambo',
  '/tank',
  '/ak47',
  '/lighter',
  '/help',
  '/fly',
  '/tp stage',
  '/time night',
  '/unequip',
  '/weather rain',
  '/bike',
  '/money 10000000000'
];

const CHIP_PICTURES = { '/lambo': 'lambo', '/tank': 'tank', '/ak47': 'ak47', '/lighter': 'lighter', '/bike': 'bike' };

const COMMAND_SPECS = [
  { name: 'help', hasArgs: false, desc: '/help — Hiển thị danh sách tất cả lệnh' },
  { name: 'tp', hasArgs: true, desc: '/tp <spot|phòng|x y z> — Dịch chuyển (vd: /tp stage, /tp 12A2, /tp 0 0 10)' },
  { name: 'speed', hasArgs: true, desc: '/speed <0.2..5> — Chỉnh hệ số tốc độ di chuyển (mặc định 1)' },
  { name: 'fly', hasArgs: true, desc: '/fly [on|off] — Bật/tắt chế độ bay xuyên tường (WASD + Space/Shift)' },
  { name: 'time', hasArgs: true, desc: '/time <realtime|morning|sunset|night> — Đổi thời gian & ánh sáng' },
  { name: 'weather', hasArgs: true, desc: '/weather <clear|cloudy|rain> — Đổi thời tiết 3D' },
  { name: 'camera', hasArgs: true, desc: '/camera <first|overhead> — Đổi góc nhìn thứ nhất / trên cao' },
  { name: '3dgs', hasArgs: true, desc: '/3dgs <hybrid|splat|off> — Đổi chế độ lớp ảnh 3DGS' },
  { name: 'quality', hasArgs: true, desc: '/quality <auto|ultra|high|medium|low> — Đổi chất lượng đồ họa' },
  { name: 'avatar', hasArgs: true, desc: '/avatar <mixamo|classic> — Đổi kiểu nhân vật 3D' },
  { name: 'outfit', hasArgs: false, desc: '/outfit (alias /wardrobe) — Mở tủ trang phục tùy chỉnh đồng phục, màu & phụ kiện' },
  { name: 'emote', hasArgs: true, desc: '/emote <wave|dance|meditate|stop> — Thực hiện hoặc dừng biểu cảm' },
  { name: 'hp', hasArgs: true, desc: '/hp <1..100> — Đặt lượng máu hiện tại (1..100)' },
  { name: 'damage', hasArgs: true, desc: '/damage <1..100> — Tự gây sát thương để thử thanh máu' },
  { name: 'heal', hasArgs: true, desc: '/heal [1..100] — Hồi máu (mặc định hồi đầy 100 HP)' },
  { name: 'bike', hasArgs: true, desc: '/bike [on|off] — Lấy hoặc cất xe đạp' },
  { name: 'give', hasArgs: true, desc: '/give <bread|rice|tea|ak47|lighter|lambo|tank|all> [số lượng] — Nhận đồ ăn hoặc trang bị 3D đặc biệt' },
  { name: 'arsenal', hasArgs: false, desc: '/arsenal — Mở khóa toàn bộ 4 trang bị 3D (tương đương /give all)' },
  { name: 'ak47', hasArgs: true, desc: '/ak47 [on|off] (alias /ak) — Trang bị hoặc cất súng AK-47 3D' },
  { name: 'lighter', hasArgs: true, desc: '/lighter [on|off] (alias /batlua) — Trang bị hoặc cất bật lửa Zippo phát sáng' },
  { name: 'lambo', hasArgs: true, desc: '/lambo [yellow|red|green|black|white|on|off] (alias /lamborghini, /sieuxe) — Lái / đổi màu / cất Lamborghini' },
  { name: 'tank', hasArgs: true, desc: '/tank [on|off] (alias /xetang) — Lái hoặc cất xe tăng 3D (Space tạo khói mừng)' },
  { name: 'equip', hasArgs: true, desc: '/equip <ak47|lighter|lambo|tank|off> — Trang bị nhanh món đã sở hữu hoặc cất hết' },
  { name: 'unequip', hasArgs: false, desc: '/unequip (alias /cat) — Cất toàn bộ vật phẩm cầm tay và xe đang lái' },
  { name: 'throw', hasArgs: true, desc: '/throw [bread|rice|tea|ak47|lighter|lambo|tank] (alias /nem, phím Q) — Ném món đang chọn ra ngoài, 10 giây sau thì biến mất' },
  { name: 'pos', hasArgs: false, desc: '/pos — Xem tọa độ x, y, z, tầng, map và khu vực hiện tại' },
  { name: 'money', hasArgs: true, desc: '/money <số tiền> — Đặt số dư ví (0..999.999.999.999 đ)' },
  { name: 'notice', hasArgs: true, desc: '/notice <nội dung | clear> — Đặt hoặc xóa thông báo toàn trường' },
  { name: 'players', hasArgs: false, desc: '/players — Liệt kê người chơi đang online & tọa độ' },
  { name: 'clear', hasArgs: false, desc: '/clear — Xóa nhật ký khung lệnh' },
  { name: 'close', hasArgs: false, desc: '/close — Đóng khung lệnh (hoặc nhấn Esc / E+O+P)' }
];

const COMMAND_NAMES = COMMAND_SPECS.map(c => c.name);

function parseToggle(arg, current) {
  if (!arg) return !current;
  const v = arg.toLowerCase();
  if (v === 'on' || v === '1' || v === 'true' || v === 'bat' || v === 'bật') return true;
  if (v === 'off' || v === '0' || v === 'false' || v === 'tat' || v === 'tắt') return false;
  return null;
}

function commonPrefix(items) {
  if (!items.length) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i++) {
    while (prefix && !items[i].toLowerCase().startsWith(prefix.toLowerCase())) {
      prefix = prefix.slice(0, -1);
    }
  }
  return prefix;
}

async function defaultApi(path, body) {
  const res = await fetch('/api/' + path, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(data?.error || `Lỗi máy chủ (${res.status})`);
  }
  return data;
}

let activeTeardown = null;

export function setupCommandConsole(ctx = {}) {
  if (activeTeardown) activeTeardown();

  let flyState = Boolean(ctx.getFlyMode?.());
  let bikeState = Boolean(ctx.getBike?.());
  const history = [];
  let historyIdx = -1;
  let draftInput = '';

  // Build self-contained DOM
  const existing = document.getElementById('cmd-console');
  if (existing) existing.remove();

  const root = document.createElement('section');
  root.id = 'cmd-console';
  root.hidden = true;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Khung lệnh đặc biệt E+O+P');

  const header = document.createElement('div');
  header.className = 'cmd-header';

  const title = document.createElement('h2');
  title.className = 'cmd-title';
  title.innerHTML = 'Khung lệnh đặc biệt <kbd>E</kbd><kbd>O</kbd><kbd>P</kbd>';

  const headerActions = document.createElement('div');
  headerActions.className = 'cmd-header-actions';

  const flyBadge = document.createElement('span');
  flyBadge.className = 'cmd-badge';
  flyBadge.textContent = 'Đang bay';
  flyBadge.hidden = !flyState;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'cmd-close';
  closeBtn.title = 'Đóng khung lệnh (Esc)';
  closeBtn.setAttribute('aria-label', 'Đóng khung lệnh');
  closeBtn.textContent = '×';

  headerActions.append(flyBadge, closeBtn);
  header.append(title, headerActions);

  const chipsBar = document.createElement('div');
  chipsBar.className = 'cmd-chips';
  chipsBar.setAttribute('aria-label', 'Lệnh nhanh');
  for (const cmdText of QUICK_CHIPS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'cmd-chip';
    chip.dataset.cmd = cmdText;
    if (CHIP_PICTURES[cmdText]) {
      const picture = document.createElement('img');
      picture.src = asset(`/assets/icons/${CHIP_PICTURES[cmdText]}.webp`);
      picture.alt = '';
      chip.append(picture);
    }
    chip.append(cmdText);
    chip.addEventListener('click', () => {
      void runCommand(cmdText);
      input.focus({ preventScroll: true });
    });
    chipsBar.append(chip);
  }

  const logEl = document.createElement('div');
  logEl.id = 'cmd-log';
  logEl.className = 'cmd-log';
  logEl.setAttribute('aria-live', 'polite');

  const acHint = document.createElement('div');
  acHint.className = 'cmd-autocomplete';
  acHint.hidden = true;

  const form = document.createElement('form');
  form.className = 'cmd-form';

  const promptSpan = document.createElement('span');
  promptSpan.className = 'cmd-prompt';
  promptSpan.textContent = '❯';

  const input = document.createElement('input');
  input.id = 'cmd-input';
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = 'Nhập lệnh (vd: /help, /tp stage, /fly, /money 10000000000)… Tab gợi ý, ↑↓ lịch sử';
  input.setAttribute('aria-label', 'Nhập lệnh điều khiển');

  const runBtn = document.createElement('button');
  runBtn.type = 'submit';
  runBtn.className = 'cmd-run';
  runBtn.textContent = 'Chạy';

  form.append(promptSpan, input, runBtn);
  root.append(header, chipsBar, logEl, acHint, form);
  (ctx.mount || document.body).append(root);

  function log(text, kind = 'info') {
    const line = document.createElement('p');
    line.className = `cmd-line cmd-${kind}`;
    line.textContent = text;
    logEl.append(line);
    while (logEl.childElementCount > 160) {
      logEl.firstElementChild.remove();
    }
    logEl.scrollTop = logEl.scrollHeight;
  }

  function syncFlyBadge(next) {
    flyState = Boolean(next);
    flyBadge.hidden = !flyState;
  }

  function showHelp() {
    const lines = [
      '=== DANH SÁCH LỆNH ĐẶC BIỆT (không phân biệt hoa/thường, có thể bỏ dấu /) ===',
      ...COMMAND_SPECS.map(c => c.desc)
    ];
    log(lines.join('\n'), 'help');
  }

  log('Khung lệnh đã sẵn sàng. Gõ /help để xem toàn bộ lệnh hoặc bấm nút ở trên.', 'info');

  function isOpen() {
    return !root.hidden;
  }

  function open() {
    if (document.querySelector('dialog[open]')) return false;
    root.hidden = false;
    acHint.hidden = true;
    if (ctx.getFlyMode) syncFlyBadge(ctx.getFlyMode());
    ctx.onToggle?.(true);
    requestAnimationFrame(() => input.focus({ preventScroll: true }));
    return true;
  }

  function close() {
    if (root.hidden) return;
    root.hidden = true;
    acHint.hidden = true;
    if (root.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    ctx.onToggle?.(false);
  }

  function toggle() {
    return isOpen() ? (close(), false) : open();
  }

  closeBtn.addEventListener('click', close);

  // Draggable header
  let drag = null;
  header.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const rect = root.getBoundingClientRect();
    root.style.left = rect.left + 'px';
    root.style.top = rect.top + 'px';
    root.style.bottom = 'auto';
    root.style.transform = 'none';
    root.classList.add('cmd-dragging');
    drag = {
      id: e.pointerId,
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      w: rect.width,
      h: rect.height
    };
    header.setPointerCapture(e.pointerId);
  });
  header.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const maxX = Math.max(8, window.innerWidth - drag.w - 8);
    const maxY = Math.max(8, window.innerHeight - drag.h - 8);
    const x = Math.min(maxX, Math.max(8, e.clientX - drag.dx));
    const y = Math.min(maxY, Math.max(8, e.clientY - drag.dy));
    root.style.left = x + 'px';
    root.style.top = y + 'px';
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    root.classList.remove('cmd-dragging');
  };
  header.addEventListener('pointerup', endDrag);
  header.addEventListener('pointercancel', endDrag);

  function callApi(path, body) {
    return (ctx.api || defaultApi)(path, body);
  }

  function ensureEntered() {
    if (ctx.isReady && !ctx.isReady()) {
      log('Bạn cần vào trường trước khi dùng lệnh này.', 'warn');
      return false;
    }
    return true;
  }

  function logResult(res, fallback) {
    if (typeof res === 'string') {
      log(res, 'ok');
      return true;
    }
    if (res && typeof res === 'object' && 'message' in res) {
      log(res.message, res.ok === false ? 'warn' : 'ok');
      return res.ok !== false;
    }
    if (fallback) log(fallback, 'ok');
    return res !== false;
  }

  async function grantSpecial(item) {
    const res = await callApi('cmd', { action: 'give', item });
    if (res?.wallet) ctx.setWallet?.(res.wallet);
    return res;
  }

  async function toggleSpecialHeld(item, label, arg) {
    const cur = ctx.getEquipped?.()?.held === item;
    const next = parseToggle(arg, cur);
    if (next === null) {
      log(`Cú pháp: /${item} [on|off]`, 'err');
      return false;
    }
    if (next) {
      await grantSpecial(item);
      const eqRes = await ctx.equipItem?.(item);
      return logResult(eqRes, `Đã trang bị ${label}.`);
    }
    const offRes = await ctx.unequipHeld?.();
    return logResult(offRes, `Đã cất ${label}.`);
  }

  function getTpCandidates() {
    const spots = Object.keys(ctx.campusSpots || {});
    const rooms = (ctx.classrooms || []).map(r => r.name || r.id).filter(Boolean);
    return [...spots, ...rooms];
  }

  function getArgCandidates(cmdName) {
    switch (cmdName) {
      case 'tp': return getTpCandidates();
      case 'time': return TIME_MODES;
      case 'weather': return WEATHER_MODES;
      case 'camera': return CAMERA_MODES;
      case '3dgs': return SPLAT_MODES;
      case 'quality': return QUALITY_MODES;
      case 'avatar': return AVATAR_STYLES;
      case 'emote': return EMOTE_NAMES;
      case 'give': return GIVE_ITEMS;
      case 'equip': return EQUIP_ARGS;
      case 'throw':
      case 'nem':
      case 'drop': return [...SHOP_ITEMS, ...SPECIAL_ITEMS];
      case 'lambo':
      case 'lamborghini':
      case 'sieuxe': return LAMBO_ARGS;
      case 'fly':
      case 'bike':
      case 'ak47':
      case 'ak':
      case 'lighter':
      case 'batlua':
      case 'tank':
      case 'xetang': return TOGGLE_MODES;
      default: return [];
    }
  }

  function handleAutocomplete() {
    const raw = input.value;
    const trimmedLeft = raw.replace(/^\s+/, '');
    const hasSlash = trimmedLeft.startsWith('/');
    const body = hasSlash ? trimmedLeft.slice(1) : trimmedLeft;
    const endsWithSpace = /\s$/.test(body);
    const parts = body.trim() ? body.trim().split(/\s+/) : [];

    if (!parts.length || (parts.length === 1 && !endsWithSpace)) {
      const partial = (parts[0] || '').toLowerCase();
      const matches = COMMAND_NAMES.filter(c => c.startsWith(partial));
      if (!matches.length) {
        acHint.hidden = true;
        return;
      }
      if (matches.length === 1) {
        const spec = COMMAND_SPECS.find(c => c.name === matches[0]);
        input.value = '/' + matches[0] + (spec?.hasArgs ? ' ' : '');
        acHint.hidden = true;
      } else {
        const cp = commonPrefix(matches);
        if (cp.length > partial.length) input.value = '/' + cp;
        acHint.textContent = 'Gợi ý: ' + matches.map(m => '/' + m).join('  ');
        acHint.hidden = false;
      }
      return;
    }

    const cmdName = parts[0].toLowerCase();
    const candidates = getArgCandidates(cmdName);
    if (!candidates.length) {
      acHint.hidden = true;
      return;
    }
    const argPartial = endsWithSpace ? '' : (parts[1] || '').toLowerCase();
    const matches = candidates.filter(c => c.toLowerCase().startsWith(argPartial));
    if (!matches.length) {
      acHint.hidden = true;
      return;
    }
    if (matches.length === 1) {
      input.value = '/' + cmdName + ' ' + matches[0];
      acHint.hidden = true;
    } else {
      const cp = commonPrefix(matches);
      if (cp.length > argPartial.length) {
        input.value = '/' + cmdName + ' ' + cp;
      }
      acHint.textContent = 'Gợi ý: ' + matches.slice(0, 14).join('  ') + (matches.length > 14 ? ' …' : '');
      acHint.hidden = false;
    }
  }

  async function runCommand(rawLine) {
    const raw = String(rawLine ?? '').trim();
    if (!raw) return false;
    acHint.hidden = true;

    const normalizedEcho = raw.startsWith('/') ? raw : '/' + raw;
    if (history[history.length - 1] !== normalizedEcho) {
      history.push(normalizedEcho);
      if (history.length > 80) history.shift();
    }
    historyIdx = -1;
    draftInput = '';

    log('❯ ' + normalizedEcho, 'echo');

    const body = raw.startsWith('/') ? raw.slice(1).trim() : raw;
    if (!body) {
      showHelp();
      return true;
    }
    const tokens = body.split(/\s+/);
    const cmd = tokens[0].toLowerCase();
    const args = tokens.slice(1);
    const argStr = body.slice(tokens[0].length).trim();

    try {
      switch (cmd) {
        case 'help':
        case '?':
        case 'h':
          showHelp();
          return true;

        case 'clear':
          logEl.replaceChildren();
          return true;

        case 'close':
        case 'exit':
        case 'quit':
          close();
          return true;

        case 'tp': {
          if (!ensureEntered()) return false;
          if (!args.length) {
            const spotList = Object.keys(ctx.campusSpots || {}).join(', ');
            log(`Cú pháp: /tp <spot | tên lớp | x y z>. Điểm gợi ý: ${spotList || 'gate, yard, stage, ...'}`, 'warn');
            return false;
          }
          if (args.length >= 2 && args.every(a => Number.isFinite(Number(a)))) {
            const nums = args.map(Number);
            const x = nums[0];
            const y = nums.length >= 3 ? nums[1] : undefined;
            const z = nums.length >= 3 ? nums[2] : nums[1];
            if (Math.abs(x) > 250 || Math.abs(z) > 250 || (y !== undefined && (y < -2 || y > 30))) {
              log('Tọa độ vượt quá giới hạn khuôn viên (|x|,|z| <= 250, -2 <= y <= 30).', 'err');
              return false;
            }
            const res = await ctx.teleport?.({ x, y, z });
            const msg = typeof res === 'string' ? res : res?.message ?? `Đã dịch chuyển tới (${x.toFixed(2)}, ${(y ?? 0).toFixed(2)}, ${z.toFixed(2)}).`;
            log(msg, 'ok');
            return true;
          }
          const query = argStr.toLowerCase();
          const spots = ctx.campusSpots || {};
          const spotEntry = Object.entries(spots).find(([k, s]) =>
            k.toLowerCase() === query || (s?.name && s.name.toLowerCase() === query)
          );
          if (spotEntry) {
            const [key, spot] = spotEntry;
            const res = await ctx.teleport?.({
              x: spot.x, y: spot.y ?? 0, z: spot.z, label: spot.name ?? key, spot: key
            });
            log(typeof res === 'string' ? res : res?.message ?? `Đã dịch chuyển tới ${spot.name ?? key}.`, 'ok');
            return true;
          }
          const rooms = ctx.classrooms || [];
          const rm = rooms.find(r =>
            r.name?.toLowerCase() === query || r.id?.toLowerCase() === query
          );
          if (rm) {
            const res = await ctx.teleport?.({
              x: rm.spawn.x, y: rm.spawn.y ?? 0, z: rm.spawn.z, label: rm.name, room: rm
            });
            log(typeof res === 'string' ? res : res?.message ?? `Đã dịch chuyển vào lớp ${rm.name}.`, 'ok');
            return true;
          }
          if (!Object.keys(spots).length && !rooms.length && ctx.teleport) {
            const res = await ctx.teleport({ query: argStr });
            log(typeof res === 'string' ? res : res?.message ?? `Đã dịch chuyển tới ${argStr}.`, 'ok');
            return true;
          }
          log(`Không tìm thấy điểm hoặc phòng học "${argStr}". Thử: gate, yard, memorial, stage, classroom, stairs, labs, office, subject, backyard, canteen, parking, field, badminton, volleyball, basketball, hoặc tên lớp như 12A2, 10A1.`, 'err');
          return false;
        }

        case 'speed': {
          if (!ensureEntered()) return false;
          if (!args.length) {
            const cur = ctx.getSpeedScale?.() ?? 1;
            log(`Hệ số tốc độ hiện tại: ×${cur}. Dùng /speed <0.2..5> để chỉnh.`, 'info');
            return true;
          }
          const n = args[0].toLowerCase() === 'reset' ? 1 : Number(args[0]);
          if (!Number.isFinite(n) || n < 0.2 || n > 5) {
            log('Hệ số tốc độ phải nằm trong khoảng 0.2 đến 5.', 'err');
            return false;
          }
          const res = ctx.setSpeedScale?.(n);
          log(typeof res === 'string' ? res : `Đã đặt hệ số tốc độ: ×${n}.`, 'ok');
          return true;
        }

        case 'fly': {
          if (!ensureEntered()) return false;
          const cur = ctx.getFlyMode ? Boolean(ctx.getFlyMode()) : flyState;
          const next = parseToggle(args[0], cur);
          if (next === null) {
            log('Cú pháp: /fly [on|off]', 'err');
            return false;
          }
          const res = ctx.setFlyMode?.(next);
          const actual = typeof res === 'boolean' ? res : next;
          syncFlyBadge(actual);
          log(actual ? 'Đã BẬT chế độ bay (noclip): WASD bay theo hướng nhìn, Space lên, Shift xuống.' : 'Đã TẮT chế độ bay.', 'ok');
          return true;
        }

        case 'time': {
          const mode = (args[0] || '').toLowerCase();
          if (!TIME_MODES.includes(mode)) {
            log(`Cú pháp: /time <${TIME_MODES.join('|')}>`, 'err');
            return false;
          }
          const res = ctx.setTimeMode?.(mode);
          log(typeof res === 'string' ? res : `Đã chuyển chế độ thời gian: ${mode}.`, 'ok');
          return true;
        }

        case 'weather': {
          const mode = (args[0] || '').toLowerCase();
          if (!WEATHER_MODES.includes(mode)) {
            log(`Cú pháp: /weather <${WEATHER_MODES.join('|')}>`, 'err');
            return false;
          }
          const res = ctx.setWeather?.(mode);
          log(typeof res === 'string' ? res : `Đã chuyển thời tiết: ${mode}.`, 'ok');
          return true;
        }

        case 'camera': {
          const mode = (args[0] || '').toLowerCase();
          if (!CAMERA_MODES.includes(mode)) {
            log(`Cú pháp: /camera <${CAMERA_MODES.join('|')}>`, 'err');
            return false;
          }
          const res = ctx.setCameraMode?.(mode);
          log(typeof res === 'string' ? res : `Đã chuyển camera: ${mode}.`, 'ok');
          return true;
        }

        case '3dgs': {
          const mode = (args[0] || '').toLowerCase();
          if (!SPLAT_MODES.includes(mode)) {
            log(`Cú pháp: /3dgs <${SPLAT_MODES.join('|')}>`, 'err');
            return false;
          }
          const res = ctx.setSplatMode?.(mode);
          log(typeof res === 'string' ? res : `Đã chuyển 3DGS: ${mode}.`, 'ok');
          return true;
        }

        case 'quality': {
          const q = (args[0] || '').toLowerCase();
          if (!QUALITY_MODES.includes(q)) {
            log(`Cú pháp: /quality <${QUALITY_MODES.join('|')}>`, 'err');
            return false;
          }
          const res = ctx.setQuality?.(q);
          log(typeof res === 'string' ? res : `Đã chuyển chất lượng đồ họa: ${q}.`, 'ok');
          return true;
        }

        case 'avatar': {
          const style = (args[0] || '').toLowerCase();
          if (!AVATAR_STYLES.includes(style)) {
            log(`Cú pháp: /avatar <${AVATAR_STYLES.join('|')}>`, 'err');
            return false;
          }
          const res = await ctx.setAvatarStyle?.(style);
          if (typeof res === 'string') {
            log(res, 'ok');
          } else if (res && typeof res === 'object' && 'message' in res) {
            log(res.message, res.ok === false ? 'warn' : 'ok');
          } else {
            log(`Đã chuyển kiểu nhân vật: ${style}.`, 'ok');
          }
          return true;
        }

        case 'emote': {
          if (!ensureEntered()) return false;
          const name = (args[0] || '').toLowerCase();
          if (!EMOTE_NAMES.includes(name)) {
            log(`Cú pháp: /emote <${EMOTE_NAMES.join('|')}>`, 'err');
            return false;
          }
          const res = ctx.runEmote?.(name);
          log(typeof res === 'string' ? res : (name === 'stop' ? 'Đã dừng biểu cảm.' : `Đang chạy biểu cảm: ${name}.`), 'ok');
          return true;
        }

        case 'bike': {
          if (!ensureEntered()) return false;
          const cur = ctx.getBike ? Boolean(ctx.getBike()) : bikeState;
          const next = parseToggle(args[0], cur);
          if (next === null) {
            log('Cú pháp: /bike [on|off]', 'err');
            return false;
          }
          const res = ctx.setBike?.(next);
          bikeState = typeof res === 'boolean' ? res : next;
          log(bikeState ? 'Đã lấy xe đạp.' : 'Đã cất xe đạp.', 'ok');
          return true;
        }

        case 'throw':
        case 'nem':
        case 'drop': {
          if (!ensureEntered()) return false;
          const item = (args[0] || '').toLowerCase();
          if (item && !SHOP_ITEMS.includes(item) && !SPECIAL_ITEMS.includes(item)) {
            log(`Cú pháp: /throw [${[...SHOP_ITEMS, ...SPECIAL_ITEMS].join('|')}]`, 'err');
            return false;
          }
          const res = await ctx.throwItem?.(item || undefined);
          log(res?.message ?? 'Chưa ném được.', res?.ok ? 'ok' : 'warn');
          return Boolean(res?.ok);
        }

        case 'pos': {
          if (!ensureEntered()) return false;
          const p = ctx.getPosition?.();
          if (!p) {
            log('Chưa có dữ liệu vị trí nhân vật.', 'warn');
            return false;
          }
          const x = Number(p.x ?? 0).toFixed(2);
          const y = Number(p.y ?? 0).toFixed(2);
          const z = Number(p.z ?? 0).toFixed(2);
          log(`Vị trí: x=${x}, y=${y}, z=${z} · tầng=${p.floor ?? 0} · map=${p.map ?? '?'} · khu=${p.zone ?? '?'}`, 'info');
          return true;
        }

        case 'money': {
          if (!ensureEntered()) return false;
          const cleaned = (args[0] || '').replace(/[_,.\s]/g, '');
          if (!cleaned || !/^\d+$/.test(cleaned)) {
            log('Cú pháp: /money <số nguyên 0..999999999999>', 'err');
            return false;
          }
          const amount = Number(cleaned);
          if (!Number.isSafeInteger(amount) || amount < 0 || amount > 999_999_999_999) {
            log('Số tiền phải là số nguyên từ 0 đến 999.999.999.999.', 'err');
            return false;
          }
          const res = await callApi('cmd', { action: 'money', amount });
          if (res?.wallet) ctx.setWallet?.(res.wallet);
          log(res?.message || `Đã đặt số dư ví: ${amount.toLocaleString('vi-VN')} đ.`, 'ok');
          return true;
        }

        case 'give': {
          if (!ensureEntered()) return false;
          const item = (args[0] || '').toLowerCase();
          if (!GIVE_ITEMS.includes(item)) {
            log(`Cú pháp: /give <${GIVE_ITEMS.join('|')}> [1..20]`, 'err');
            return false;
          }
          if (item === 'all' || SPECIAL_ITEMS.includes(item)) {
            const res = await grantSpecial(item);
            log(res?.message || `Đã nhận trang bị 3D: ${item}.`, 'ok');
            if (item !== 'all') {
              const eqRes = await ctx.equipItem?.(item);
              if (eqRes !== undefined) logResult(eqRes);
            }
            return true;
          }
          const qty = args[1] === undefined ? 1 : Number(args[1]);
          if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
            log('Số lượng phải là số nguyên từ 1 đến 20.', 'err');
            return false;
          }
          const res = await callApi('cmd', { action: 'give', item, qty });
          if (res?.wallet) ctx.setWallet?.(res.wallet);
          log(res?.message || `Đã thêm ${item} ×${qty}.`, 'ok');
          return true;
        }

        case 'arsenal': {
          if (!ensureEntered()) return false;
          const res = await grantSpecial('all');
          log(res?.message || 'Đã mở khóa toàn bộ 4 trang bị 3D đặc biệt!', 'ok');
          return true;
        }

        case 'ak47':
        case 'ak': {
          if (!ensureEntered()) return false;
          return await toggleSpecialHeld('ak47', 'AK-47', args[0]);
        }

        case 'lighter':
        case 'batlua': {
          if (!ensureEntered()) return false;
          return await toggleSpecialHeld('lighter', 'bật lửa Zippo', args[0]);
        }

        case 'lambo':
        case 'lamborghini':
        case 'sieuxe': {
          if (!ensureEntered()) return false;
          const arg = (args[0] || '').toLowerCase();
          if (LAMBO_COLORS.includes(arg)) {
            await grantSpecial('lambo');
            ctx.setLamboColor?.(arg);
            const eqRes = await ctx.equipItem?.('lambo');
            return logResult(eqRes, `Đã triệu hồi Lamborghini (${arg}).`);
          }
          const cur = ctx.getEquipped?.()?.vehicle === 'lambo';
          const next = parseToggle(args[0], cur);
          if (next === null) {
            log(`Cú pháp: /lambo [${LAMBO_ARGS.join('|')}]`, 'err');
            return false;
          }
          if (next) {
            await grantSpecial('lambo');
            const eqRes = await ctx.equipItem?.('lambo');
            return logResult(eqRes, 'Đã triệu hồi Lamborghini.');
          }
          const offRes = await ctx.unequipVehicle?.();
          return logResult(offRes, 'Đã cất Lamborghini.');
        }

        case 'tank':
        case 'xetang': {
          if (!ensureEntered()) return false;
          const cur = ctx.getEquipped?.()?.vehicle === 'tank';
          const next = parseToggle(args[0], cur);
          if (next === null) {
            log('Cú pháp: /tank [on|off]', 'err');
            return false;
          }
          if (next) {
            await grantSpecial('tank');
            const eqRes = await ctx.equipItem?.('tank');
            return logResult(eqRes, 'Đã triệu hồi Xe tăng.');
          }
          const offRes = await ctx.unequipVehicle?.();
          return logResult(offRes, 'Đã cất Xe tăng.');
        }

        case 'equip': {
          if (!ensureEntered()) return false;
          const item = (args[0] || '').toLowerCase();
          if (!EQUIP_ARGS.includes(item)) {
            log(`Cú pháp: /equip <${EQUIP_ARGS.join('|')}>`, 'err');
            return false;
          }
          if (item === 'off') {
            const offRes = await ctx.unequipAll?.();
            return logResult(offRes, 'Đã cất toàn bộ trang bị.');
          }
          const eqRes = await ctx.equipItem?.(item);
          return logResult(eqRes, `Đã trang bị ${item}.`);
        }

        case 'unequip':
        case 'cat': {
          if (!ensureEntered()) return false;
          const offRes = await ctx.unequipAll?.();
          return logResult(offRes, 'Đã cất toàn bộ vật phẩm cầm tay và xe.');
        }

        case 'notice': {
          if (!ensureEntered()) return false;
          if (!argStr) {
            log('Cú pháp: /notice <nội dung tối đa 180 ký tự> (dùng /notice clear để xóa thông báo)', 'err');
            return false;
          }
          const noticeText = argStr.toLowerCase() === 'clear' || argStr === '""' ? '' : argStr;
          if ([...noticeText].length > 180) {
            log('Thông báo dài quá 180 ký tự.', 'err');
            return false;
          }
          const res = await callApi('cmd', { action: 'notice', text: noticeText });
          ctx.setNotice?.(res?.notice ?? noticeText);
          log(res?.message || (noticeText ? `Đã đặt thông báo: ${noticeText}` : 'Đã xóa thông báo.'), 'ok');
          return true;
        }

        case 'players': {
          if (!ensureEntered()) return false;
          const res = await callApi('cmd', { action: 'players' });
          const list = res?.players || [];
          if (!list.length) {
            log('Hiện chưa có người chơi nào online.', 'info');
            return true;
          }
          const formatted = list.map((p, i) => {
            const x = Number(p.x ?? 0).toFixed(1);
            const y = Number(p.y ?? 0).toFixed(1);
            const z = Number(p.z ?? 0).toFixed(1);
            return `${i + 1}. ${p.name} [${p.role}] · (${x}, ${y}, ${z}) · ${p.map}`;
          }).join('\n');
          log(`Đang online (${list.length}):\n${formatted}`, 'info');
          return true;
        }

        case 'outfit':
        case 'wardrobe':
        case 'trangphuc': {
          if (!ensureEntered()) return false;
          if (!ctx.openWardrobe) {
            log('Chức năng tủ trang phục chưa sẵn sàng.', 'warn');
            return false;
          }
          close();
          ctx.openWardrobe();
          log('Đã mở tủ trang phục.', 'ok');
          return true;
        }

        case 'hp': {
          if (!ensureEntered()) return false;
          const amount = Number(args[0]);
          if (!Number.isFinite(amount) || amount < 1 || amount > 100) {
            log('Cú pháp: /hp <1..100>', 'err');
            return false;
          }
          const res = await callApi('cmd', { action: 'hp', amount: Math.round(amount) });
          if (res?.hp !== undefined) ctx.setHp?.(res.hp, res.maxHp, { source: 'cmd' });
          log(res?.message || `Đã đặt máu: ${res?.hp ?? Math.round(amount)}/${res?.maxHp ?? 100} HP.`, 'ok');
          return true;
        }

        case 'damage': {
          if (!ensureEntered()) return false;
          const amount = Number(args[0]);
          if (!Number.isFinite(amount) || amount < 1 || amount > 100) {
            log('Cú pháp: /damage <1..100>', 'err');
            return false;
          }
          const res = await callApi('cmd', { action: 'damage', amount: Math.round(amount) });
          if (res?.hp !== undefined) ctx.setHp?.(res.hp, res.maxHp, { source: 'cmd' });
          log(res?.message || `Đã nhận ${Math.round(amount)} sát thương (còn ${res?.hp ?? '?'}/${res?.maxHp ?? 100} HP).`, 'ok');
          return true;
        }

        case 'heal': {
          if (!ensureEntered()) return false;
          let amount = 100;
          if (args.length) {
            amount = Number(args[0]);
            if (!Number.isFinite(amount) || amount < 1 || amount > 100) {
              log('Cú pháp: /heal [1..100]', 'err');
              return false;
            }
          }
          const res = await callApi('cmd', { action: 'heal', amount: Math.round(amount) });
          if (res?.hp !== undefined) ctx.setHp?.(res.hp, res.maxHp, { source: 'cmd' });
          log(res?.message || `Đã hồi máu (hiện tại ${res?.hp ?? 100}/${res?.maxHp ?? 100} HP).`, 'ok');
          return true;
        }

        default:
          log(`Không rõ lệnh "${cmd}". Gõ /help để xem danh sách lệnh.`, 'err');
          return false;
      }
    } catch (err) {
      log(err?.message || 'Thực thi lệnh thất bại.', 'err');
      return false;
    }
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const val = input.value;
    input.value = '';
    void runCommand(val);
  });

  input.addEventListener('keydown', e => {
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      handleAutocomplete();
      return;
    }
    if (e.code === 'ArrowUp') {
      if (!history.length) return;
      e.preventDefault();
      if (historyIdx === -1) {
        draftInput = input.value;
        historyIdx = history.length - 1;
      } else if (historyIdx > 0) {
        historyIdx--;
      }
      input.value = history[historyIdx];
      acHint.hidden = true;
      return;
    }
    if (e.code === 'ArrowDown') {
      if (historyIdx === -1) return;
      e.preventDefault();
      if (historyIdx < history.length - 1) {
        historyIdx++;
        input.value = history[historyIdx];
      } else {
        historyIdx = -1;
        input.value = draftInput;
      }
      acHint.hidden = true;
    }
  });

  input.addEventListener('input', () => {
    acHint.hidden = true;
  });

  function onKeyDownCapture(e) {
    if (e.code === 'Escape' && isOpen()) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (!CHORD_KEYS.has(e.code)) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;

    heldChord.add(e.code);
    const allThree = heldChord.has('KeyE') && heldChord.has('KeyO') && heldChord.has('KeyP');
    if (allThree) {
      e.preventDefault();
      e.stopPropagation();
      if (!chordFired) {
        chordFired = true;
        toggle();
      }
      return;
    }
    if (e.code === 'KeyE' && (heldChord.has('KeyO') || heldChord.has('KeyP'))) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onKeyUpCapture(e) {
    if (!CHORD_KEYS.has(e.code)) return;
    heldChord.delete(e.code);
    chordFired = false;
  }

  function resetChord() {
    heldChord.clear();
    chordFired = false;
  }

  function onVisibilityChange() {
    if (document.hidden) resetChord();
  }

  window.addEventListener('keydown', onKeyDownCapture, { capture: true });
  window.addEventListener('keyup', onKeyUpCapture, { capture: true });
  window.addEventListener('blur', resetChord);
  document.addEventListener('visibilitychange', onVisibilityChange);

  activeTeardown = () => {
    window.removeEventListener('keydown', onKeyDownCapture, { capture: true });
    window.removeEventListener('keyup', onKeyUpCapture, { capture: true });
    window.removeEventListener('blur', resetChord);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    resetChord();
    root.remove();
    activeTeardown = null;
  };

  return {
    open,
    close,
    toggle,
    isOpen,
    isChordActive,
    runCommand,
    log,
    syncFlyBadge,
    el: root
  };
}
