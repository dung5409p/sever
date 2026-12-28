// =============================================================================
// Mức đồ họa tự động: đoán theo tên card lúc mở, rồi đo tốc độ thật mà chỉnh.
// Người chơi tự chọn mức nào thì giữ đúng mức đó, chỉ còn chỉnh độ phân giải.
// Không đụng tới trình duyệt ngoài localStorage nên chạy thử được bằng Node.
// =============================================================================
export const TIERS = ['ultra', 'high', 'medium', 'low'];
const KEY = 'nt_quality';

// Tên card: Chrome "ANGLE (Intel, Intel(R) UHD Graphics 620 …)", Safari "Apple GPU", Firefox "…, or similar"
export function guessTier(name = '', mobile = false) {
  if (mobile) return 'medium';
  const n = String(name).toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|basic render|software/.test(n)) return 'low';
  if (/apple/.test(n)) {
    if (/m\d+ (max|ultra)/.test(n)) return 'ultra';
    return /m\d+ pro|m[3-9]\b|m\d\d/.test(n) ? 'high' : 'medium';      // Safari giấu tên thật, kể cả Mac chip Intel
  }
  if (/nvidia|geforce|quadro|rtx|gtx/.test(n)) {
    if (/rtx (a?[4-9]\d{3}|[2-9]0[6-9]0|a?[2-9]0{3})/.test(n)) return 'ultra';
    return /rtx|gtx 1[06][5-9]0|gtx (9[78]0|1080)|titan/.test(n) ? 'high' : 'medium';
  }
  if (/radeon|amd|ati /.test(n)) {
    if (/rx (vega|5[67]\d\d|[6-9]\d{3})|radeon vii|pro (vii|w?[56][678]\d\d|vega)|instinct/.test(n)) return 'ultra';
    if (/rx \d{3,4}|pro (5[3-6]00m|5[78]0)/.test(n)) return 'high';
    return /\bhd \d{4}|\br[2-5]\b/.test(n) ? 'low' : 'medium';         // "Radeon(TM) Graphics", "Vega 8": card tích hợp
  }
  if (/intel/.test(n)) {
    if (/arc.*[ab]\d{3}/.test(n)) return 'high';
    return /arc|iris|xe/.test(n) ? 'medium' : 'low';                   // UHD / HD Graphics
  }
  return 'high';
}

export function gpuName(gl) {
  try {
    const more = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch { return ''; }
}

// Lựa chọn đã lưu; bỏ trống tên card khi chưa biết. Đổi card (cắm màn khác, đổi máy) thì mức tự động cũ hết giá trị
export function recall(gpu) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!s || !TIERS.includes(s.tier) || (s.auto && gpu !== undefined && s.gpu !== gpu)) return null;
    return { auto: !!s.auto, tier: s.tier };
  } catch { return null; }
}
export function remember(auto, tier, gpu) {
  try { localStorage.setItem(KEY, JSON.stringify({ auto, tier, gpu })); } catch { /* chế độ ẩn danh */ }
}

// Nhận độ dài từng khung hình, trả về việc cần làm: null | 'softer' | 'sharper' | {tier, undo}
export function createPilot() {
  let frames = [], span = 0, slow = 0, crawl = 0, good = 0, patience = 12, rest = 0, floor = false, trial = null, stuck = false;
  const clear = () => { frames = []; span = 0; slow = crawl = good = 0; };

  // Bỏ bớt những khung dài nhất: khựng lẻ tẻ do nạp đồ không phải là máy yếu
  function pace(part) {
    const s = [...frames].sort((a, b) => a - b), n = Math.max(1, Math.ceil(s.length * part));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += s[i];
    return sum / n;
  }

  return {
    // Vừa vào trường, vừa đổi mức, vừa mở lại tab: nghỉ `ms` rồi mới đo tiếp
    pause(ms = 1500) { clear(); rest = Math.max(rest, ms); },
    // Người chơi tự chọn mức: quên hết các lần thử cũ
    restart() { clear(); trial = null; stuck = floor = false; patience = 12; rest = 2500; },
    // Độ phân giải đã chạm đáy
    atFloor() { floor = true; },
    // busy: nền còn đang dịch shader, nạp ảnh. Lúc này chỉ hạ mức khi chậm rõ ràng và kéo dài
    push(ms, { interval, tier, auto, busy = false }) {
      if (!(ms > 0) || ms > 1500) return null;       // tab vừa ngủ dậy
      if (rest > 0) { rest -= ms; return null; }
      frames.push(ms); span += ms;
      if (span < 500 || frames.length < 3) return null;
      const mean = pace(busy ? .6 : .9), next = TIERS[TIERS.indexOf(tier) + 1];
      frames = []; span = 0;

      // Vừa hạ mức mà không nhanh lên chút nào: do trình duyệt khóa 30 khung (tiết kiệm pin), trả lại hình đẹp
      if (trial) {
        trial.seen.push(mean);
        if (trial.seen.length < 4) return null;
        const now = [...trial.seen].sort((a, b) => a - b)[1], { from, before } = trial;
        trial = null;
        if (now > before * .92 && now > interval * 1.18) { stuck = true; clear(); rest = 1500; return { tier: from, undo: true }; }
      }

      if (stuck) return null;
      const late = mean > interval * 1.18;
      crawl = mean > Math.max(40, interval * 1.5) ? crawl + 1 : 0;
      slow = late ? slow + 1 : 0;
      good = mean < interval * 1.05 ? good + 1 : 0;
      const drop = auto && next;
      // Dưới 25 khung/giây thì bớt độ phân giải từng chút không cứu nổi, hạ hẳn một mức
      if (drop && (crawl >= (busy ? 9 : 3) || !busy && floor && slow >= 4 && mean > interval * 1.4)) {
        trial = { from: tier, before: mean, seen: [] };
        clear(); floor = false; rest = 2500;
        return { tier: next };
      }
      if (busy) return null;
      if (slow >= 3 && !floor) { slow = 0; patience = Math.min(90, patience * 2); return 'softer'; }
      if (good >= patience) { good = 0; floor = false; return 'sharper'; }
      return null;
    }
  };
}

// =============================================================================
// Nhịp vẽ của điện thoại: máy đuối thì bớt số khung mỗi giây TRƯỚC, giữ nguyên hình đẹp; hạ hình là việc cuối cùng.
// Nhịp luôn là ước của tần số quét màn hình (60 → 60, 30 · 90 → 45, 30 · 120 → 60, 40, 30) nên khung nào cũng
// nằm trên màn đúng bằng khung kia, không giật cục như khi vẽ 60 khung trên màn 90 Hz.
// =============================================================================
const SCREENS = [30, 48, 60, 72, 90, 120, 144, 165];
export const beatsOf = hz => {
  const list = [];
  for (let k = 1; hz / k >= 29; k++) if (hz / k <= 75) list.push(hz / k);
  return list.length ? list : [30];
};

export function createTempo({ saved = null, save = () => {} } = {}) {
  let hz = 60, beats = beatsOf(60), at = 0, wanted = saved;
  let gaps = [], busyGaps = 0, frames = [], span = 0, late = 0, calm = 0, wait = 15e3, trying = false, rest = 1500;
  const settle = () => { frames = []; span = 0; late = 0; calm = 0; };
  const pick = () => { at = wanted ? Math.max(0, beats.findIndex(b => b <= wanted + 1)) : 0; };
  pick();

  // Tần số quét: những khoảng cách ngắn nhất giữa hai lần trình duyệt gọi, khớp với cỡ màn hình có thật
  function tick(ms, work = 0) {
    if (!(ms > 2 && ms < 60)) return;
    gaps.push(ms); if (work > ms * .5) busyGaps++;
    if (gaps.length < 90) return;
    const quick = gaps.sort((a, b) => a - b)[Math.floor(gaps.length * .25)], seen = SCREENS.reduce((a, b) => Math.abs(1000 / b - quick) < Math.abs(1000 / a - quick) ? b : a);
    const heavy = busyGaps > 25; gaps = []; busyGaps = 0;
    if (seen === hz) return;
    // Máy nặng làm khoảng cách dài gấp đôi, gấp ba chứ không ngắn lại: thấy màn nhanh hơn thì tin ngay;
    // thấy chậm hơn thì chỉ tin khi máy đang thong thả và màn hình có tần số ấy thật
    if (seen < hz) { const k = Math.round(quick * hz / 1000); if (heavy || late || k >= 2 && !SCREENS.includes(hz / k)) return; }
    const now = beats[at]; hz = seen; beats = beatsOf(hz); wanted ??= null;
    at = wanted ? Math.max(0, beats.findIndex(b => b <= wanted + 1)) : Math.max(0, beats.findIndex(b => b <= Math.max(now, 60) + 1));
    settle(); rest = 1000;
  }

  return {
    tick,
    get rate() { return beats[at]; },
    get lowest() { return at >= beats.length - 1; },
    pause(ms = 1200) { settle(); rest = Math.max(rest, ms); },
    // Độ dài một khung vừa vẽ. Trả true khi vừa đổi nhịp
    push(ms, busy = false) {
      if (!(ms > 0) || ms > 1500) return false;
      if (rest > 0) { rest -= ms; return false; }
      frames.push(ms); span += ms;
      if (span < 500 || frames.length < 5) return false;
      const s = frames.sort((a, b) => a - b), n = Math.max(1, Math.ceil(s.length * (busy ? .6 : .88)));
      let sum = 0; for (let i = 0; i < n; i++) sum += s[i];
      const mean = sum / n, step = 1000 / beats[at]; frames = []; span = 0;
      const slow = mean > step * 1.2;
      late = slow ? late + 1 : 0; calm = slow || busy ? 0 : calm + 500;
      if (at < beats.length - 1 && late >= (trying ? 2 : busy ? 5 : 3)) {
        if (trying) wait = Math.min(6e5, wait * 3);       // thử lên không nổi: lần sau lâu hơn hãy thử lại
        trying = false; at++; wanted = beats[at]; save(wanted); settle(); rest = 1200;
        return true;
      }
      if (trying && calm >= 4000) { trying = false; wait = 15e3; wanted = beats[at]; save(wanted); }
      if (!trying && at > 0 && calm >= wait) { at--; trying = true; settle(); rest = 700; return true; }
      return false;
    }
  };
}
export function recallTempo() { try { return Number(localStorage.getItem('nt_tempo')) || null; } catch { return null; } }
export function rememberTempo(rate) { try { localStorage.setItem('nt_tempo', String(Math.round(rate))); } catch { /* chế độ ẩn danh */ } }
