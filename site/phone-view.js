// Điện thoại: khung chat bám vào phần màn hình còn trống khi bàn phím mở; chơi toàn màn hình, dựng hay ngang đều được.
const touch = matchMedia('(pointer:coarse)');
const KEYBOARD = 110;                       // bàn phím ảo luôn che nhiều hơn chừng này (px)
const isField = el => Boolean(el?.matches?.('input:not([type=radio],[type=checkbox],[type=range]),textarea'));

// Hướng của máy, không phải tỉ lệ cửa sổ: bàn phím mở làm cửa sổ bẹt đi nhưng máy vẫn đang dựng đứng.
export function isSideways(){
  const type = screen.orientation?.type;
  return type ? type.startsWith('landscape') : Math.abs(window.orientation ?? 0) === 90;
}

/* Bàn phím ảo có nơi thu nhỏ cả cửa sổ, có nơi chỉ che lên trên, có nơi không báo gì.
   Trang giữ nguyên chiều cao cũ, riêng khung chat dời vào phần còn nhìn thấy. */
export function followKeyboard(dock){
  const root = document.documentElement, view = window.visualViewport;
  let full = {w:innerWidth, h:innerHeight}, keys = 'unknown', placed = false, timer = 0;
  const typing = () => touch.matches && dock.contains(document.activeElement) && isField(document.activeElement);
  const area = () => ({x:view?.offsetLeft ?? 0, y:view?.offsetTop ?? 0, w:view?.width ?? innerWidth, h:view?.height ?? innerHeight});

  function rest(){
    clearTimeout(timer); timer = 0;
    if(!placed) return;
    placed = false;
    dock.classList.remove('is-typing', 'is-short');
    for(const name of ['--type-x', '--type-y', '--type-w', '--type-h']) dock.style.removeProperty(name);
    root.style.removeProperty('--game-height');
    scrollTo(0, 0);
  }
  function place(a, known){
    // Không biết bàn phím cao bao nhiêu thì ghim lên nửa trên: chỗ đó không bàn phím nào che tới
    const w = Math.round(Math.min(a.w - 12, 560)), h = Math.round(Math.min(340, known ? a.h - 12 : a.h * .46));
    const feed = dock.querySelector('.panel:not([hidden]) .feed'), atEnd = !feed || !placed || feed.scrollHeight - feed.scrollTop - feed.clientHeight < 45;
    dock.style.setProperty('--type-x', Math.round(a.x + (a.w - w) / 2) + 'px');
    dock.style.setProperty('--type-y', Math.round(known ? a.y + a.h - h - 6 : a.y + 6) + 'px');
    dock.style.setProperty('--type-w', w + 'px');
    dock.style.setProperty('--type-h', h + 'px');
    dock.classList.add('is-typing');
    dock.classList.toggle('is-short', h < 235);
    placed = true;
    if(feed && atEnd) feed.scrollTop = feed.scrollHeight;
  }
  function sync(){
    if(!typing()){ keys = 'unknown'; rest(); full = {w:innerWidth, h:innerHeight}; return; }
    const a = area(), turned = Math.abs(full.w - innerWidth) > 40;
    if(turned) full = {w:innerWidth, h:0};             // xoay máy giữa lúc đang gõ: chiều cao cũ không còn đúng
    const tall = isSideways() ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    const known = full.h ? full.h - a.h > KEYBOARD : a.h < tall * .7;
    if(known){
      clearTimeout(timer); timer = 0; keys = 'up';
      if(full.h - innerHeight > KEYBOARD) root.style.setProperty('--game-height', full.h + 'px');
      place(a, true);
    }else if(keys !== 'unknown'){ keys = 'down'; rest(); }  // bàn phím đã hạ xuống dù ô chữ vẫn được chọn
    else if(placed) place(a, false);
    else if(!timer) timer = setTimeout(() => { timer = 0; if(typing() && !placed) place(area(), false); }, 450);
  }
  view?.addEventListener('resize', sync); view?.addEventListener('scroll', sync);
  addEventListener('resize', sync);
  dock.addEventListener('focusin', sync);
  dock.addEventListener('focusout', () => requestAnimationFrame(sync));
  // Chạm ra ngoài khung chat là thôi gõ
  document.addEventListener('pointerdown', event => { if(placed && !dock.contains(event.target)) document.activeElement?.blur(); }, true);
}

/* ---- Toàn màn hình trên điện thoại và máy tính bảng (máy tính bàn không có nút này) ---- */
const read = key => { try{ return localStorage.getItem(key); }catch{ return null; } };
const save = (key, value) => { try{ localStorage.setItem(key, value); }catch{} };

// Trình duyệt nằm trong ứng dụng nhắn tin thường khóa lệnh toàn màn hình
function hostApp(){
  const ua = navigator.userAgent;
  if(/Zalo/i.test(ua)) return 'Zalo';
  if(/Instagram/i.test(ua)) return 'Instagram';
  if(/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'TikTok';
  if(/FBAN|FBAV|FB_IAB/.test(ua)) return /Messenger|Orca/i.test(ua) ? 'Messenger' : 'Facebook';
  return /; wv\)/.test(ua) ? 'một ứng dụng khác' : '';
}

/* Trình duyệt chỉ cho bật toàn màn hình ngay lúc xoay máy hoặc sau một cú chạm: thử lúc bấm vào trường, lúc xoay, chưa được thì chờ cú chạm kế tiếp.
   Bấm nút để tắt thì máy nhớ và không tự bật nữa; vuốt thoát thì tới lần xoay sau mới bật lại.
   Nơi không có lệnh này (Safari trên iPhone, trang mở trong Zalo) thì trải hình ra hết trang và chỉ cách chơi tràn màn hình. */
export function phoneFullscreen({toast}){
  const root = document.documentElement, body = document.body, stage = document.getElementById('stage');
  const button = document.getElementById('full-view'), side = document.getElementById('full-side');
  const enter = root.requestFullscreen ?? root.webkitRequestFullscreen, leave = document.exitFullscreen ?? document.webkitExitFullscreen;
  const able = Boolean(enter) && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true);
  const shown = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
  const phone = () => touch.matches && Math.min(screen.width, screen.height) <= 600;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  // Mở từ biểu tượng ở màn hình chính: đã không còn thanh địa chỉ, khỏi cần nút
  const bare = !shown() && matchMedia('(display-mode:fullscreen)').matches || navigator.standalone === true && !able;
  const turnable = Boolean(screen.orientation?.lock) && (able || bare);
  let want = read('nt_full') !== '0', sideways = turnable && read('nt_side') === '1';
  let paged = !able && read('nt_full') === '1', arrived = false, busy = false, done = false, misses = 0, guide = null;

  function paint(){
    const full = Boolean(shown()) || bare || paged, usable = touch.matches;
    body.classList.toggle('is-full', usable && full);
    button.hidden = !usable || bare;
    button.setAttribute('aria-pressed', String(full));
    button.setAttribute('aria-label', full ? 'Thoát toàn màn hình' : 'Toàn màn hình');
    side.hidden = !usable || !turnable;
    side.setAttribute('aria-pressed', String(sideways));
    side.textContent = 'Màn hình ngang: ' + (sideways ? 'Bật' : 'Tắt');
    measure();
  }
  // Hình 3D trải lên tận mép trên, nằm dưới thanh công cụ
  function measure(){ body.style.setProperty('--bar', stage.offsetTop + 'px'); }

  // Có trình duyệt nhận lệnh rồi im lặng, nên hỏi lại xem đã vào thật chưa
  async function request(){
    const asked = Promise.resolve(enter.call(root, {navigationUI:'hide'}));
    await Promise.race([asked, new Promise(resolve => setTimeout(resolve, 900))]);
    if(!shown()) throw Error('refused');
  }
  async function turn(){
    if(!sideways || !(shown() || bare)) return;
    try{ await screen.orientation.lock('landscape'); }
    catch(error){
      if(error?.name === 'AbortError') return;         // một lệnh xoay khác vừa thay chỗ
      sideways = false; save('nt_side', '0'); paint(); toast('Máy này không cho khóa màn hình ngang.');
    }
  }
  async function open(){                                 // tự bật, không làm phiền nếu máy từ chối
    if(!want || busy || done || bare || document.hidden || shown() || !phone() || !(arrived || isSideways()) || isField(document.activeElement)) return;
    if(!able){ done = true; if(isSideways() && !paged) tellHome(); return; }
    busy = true;
    try{ await request(); misses = 0; }
    catch{ if(++misses > 4) done = true; }
    finally{ busy = false; }
  }
  async function press(){
    if(busy) return;
    if(shown() || paged){
      want = paged = false; save('nt_full', '0');
      if(shown()) try{ await leave.call(document); }catch{}
      paint(); return;
    }
    want = true; done = false; misses = 0; save('nt_full', '1');
    busy = true;
    try{ if(!able) throw Error('missing'); await request(); }
    catch{ paged = true; paint(); showGuide(); }
    finally{ busy = false; }
  }
  function tellHome(){
    if(read('nt_home_tip')) return;
    save('nt_home_tip', '1');
    toast('Bấm nút bốn góc cạnh Đi tới để chơi toàn màn hình.');
  }

  function showGuide(){
    if(!guide){
      guide = document.createElement('dialog');
      guide.id = 'full-guide'; guide.setAttribute('aria-labelledby', 'full-guide-title');
      const make = (tag, text) => { const el = document.createElement(tag); el.textContent = text; return el; };
      const app = hostApp(), title = make('h2', app ? 'Mở bằng trình duyệt nhé' : 'Bỏ hẳn thanh địa chỉ'), steps = document.createElement('ol'), row = make('div', '');
      title.id = 'full-guide-title';
      const why = app ? `Trang đang mở trong ${app} nên máy chỉ cho trải hình tới đây.` : 'Hình đã trải hết trang. Thêm game vào màn hình chính là chơi tràn cả màn hình.';
      const list = app && !apple ? ['Bấm nút bên dưới để mở bằng Chrome.', 'Vào trường rồi game tự bật toàn màn hình.']
        : app ? ['Bấm dấu ··· ở góc trên.', 'Chọn mở bằng Safari hoặc trình duyệt.', 'Trong Safari, bấm Chia sẻ rồi chọn Thêm vào MH chính.']
        : apple ? ['Bấm nút Chia sẻ của trình duyệt.', 'Chọn Thêm vào MH chính, bấm Thêm.', 'Mở game bằng biểu tượng Nguyễn Trãi vừa hiện ra.']
        : ['Bấm dấu ⋮ của trình duyệt.', 'Chọn Thêm vào màn hình chính.', 'Mở game bằng biểu tượng Nguyễn Trãi vừa hiện ra.'];
      for(const step of list) steps.append(make('li', step));
      if(app && !apple){
        const link = make('a', 'Mở bằng Chrome');
        link.className = 'entry-link';
        link.href = `intent://${location.host}/#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end`;
        row.append(link);
      }
      if(app){
        const copy = make('button', 'Chép địa chỉ');
        copy.type = 'button';
        copy.onclick = async () => { try{ await navigator.clipboard.writeText(location.origin + '/'); copy.textContent = 'Đã chép'; }catch{ copy.textContent = location.host; } };
        row.append(copy);
      }
      const close = make('button', 'Chơi tiếp');
      close.type = 'button'; close.onclick = () => guide.close();
      row.append(close);
      guide.append(title, make('p', why), steps, row);
      body.append(guide);
    }
    if(!guide.open) guide.showModal();
  }

  button.addEventListener('click', () => void press());
  side.addEventListener('click', async () => {
    sideways = !sideways; save('nt_side', sideways ? '1' : '0'); paint();
    if(!sideways){ try{ screen.orientation.unlock(); }catch{} return; }
    if(!shown() && !bare){ await press(); if(!shown()){ sideways = false; save('nt_side', '0'); paint(); } }
    else void turn();
  });
  // Chỉ sự kiện của screen.orientation được phép bật toàn màn hình; gọi thêm từ orientationchange là mất lượt
  const turned = () => { done = false; misses = 0; if(isSideways()) void open(); };
  if(screen.orientation?.addEventListener) screen.orientation.addEventListener('change', turned);
  else addEventListener('orientationchange', turned);
  for(const name of ['pointerup', 'click']) addEventListener(name, event => {
    if(!isField(event.target) && !event.target.closest?.('#full-view,#full-side')) void open();
  }, {capture:true, passive:true});
  for(const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, () => {
    if(shown()){ paged = false; void turn(); }
    else if(!document.hidden) done = true;               // vuốt thoát: đợi lần xoay sau hoặc bấm nút
    paint();
  });
  touch.addEventListener?.('change', paint);
  new ResizeObserver(measure).observe(stage);
  paint();
  if(bare) void turn();
  return {arrive(){ arrived = true; void open(); }};      // vừa vào trường: cú chạm nút vẫn còn hiệu lực
}
