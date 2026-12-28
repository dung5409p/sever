const adminPanelMarkup=`<dialog id="admin-panel" aria-labelledby="admin-title">
  <header class="admin-head"><h2 id="admin-title">Quản trị trường</h2><button id="admin-close" type="button" aria-label="Đóng quản trị">Đóng</button></header>
  <form id="notice-form">
    <label for="notice-edit">Thông báo toàn trường</label>
    <input id="notice-edit" maxlength="180" placeholder="Để trống để gỡ thông báo">
    <button type="submit">Lưu thông báo</button>
  </form>
  <section><h3>Đang online (<span id="admin-online-count">0</span>)</h3><ul id="admin-online"></ul></section>
  <section><h3>Confession chờ duyệt</h3><ul id="admin-queue"></ul></section>
  <button id="admin-refresh" type="button">Làm mới</button>
  <p id="admin-status" role="status"></p>
</dialog>`;

export function createAdminBadge(){
  const chip=document.createElement('span');chip.className='admin-chip';
  const check=document.createElement('i');check.className='admin-check';check.textContent='✓';
  check.setAttribute('aria-label','Quản trị viên đã xác minh');
  chip.append(check,'[admin]');
  return chip;
}

export function setupAdmin({get,api}){
  if(!get('admin-panel')){
    const template=document.createElement('template');template.innerHTML=adminPanelMarkup;
    document.body.append(template.content);
  }
  const dialog=get('admin-panel'), status=get('admin-status'), notice=get('notice-edit');
  let busy=false, noticeDirty=false;
  const button=(text,fn)=>{
    const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b;
  };
  const row=(text,...buttons)=>{
    const item=document.createElement('li'), caption=document.createElement('span');
    caption.textContent=text;item.append(caption,...buttons);return item;
  };
  function draw(data){
    get('admin-online-count').textContent=data.online.length;
    get('admin-online').replaceChildren(...data.online.map(p=>{
      const muted=p.mutedUntil>Date.now();
      const self=p.id===data.adminId;
      return row(p.name+(p.role==='guest'?' · Khách':p.className?' · '+p.className:'')+(self?' · Bạn':''),
        ...(self?[]:[
          button(muted?'Bỏ mute':'Mute 10 phút',()=>void update({action:muted?'unmute':'mute',id:p.id})),
          button('Kick',()=>void update({action:'kick',id:p.id}))
        ]));
    }));
    get('admin-queue').replaceChildren(...(data.queue.length?data.queue.map(p=>row(p.body,
      button('Duyệt',()=>void update({action:'approve',id:p.id})),
      button('Từ chối',()=>void update({action:'reject',id:p.id}))
    )):[row('Chưa có confession chờ duyệt.')]));
    if(!noticeDirty)notice.value=data.notice;
  }
  async function update(body){
    if(busy)return;
    busy=true;status.textContent='Đang tải…';
    try{
      if(body){await api('admin/action',body);if(body.action==='notice')noticeDirty=false;}
      const data=await api('admin');
      if(dialog.open){draw(data);status.textContent=body?'Đã cập nhật.':'';}
    }catch(error){status.textContent=error.message;}
    finally{busy=false;}
  }
  get('open-admin').onclick=()=>{noticeDirty=false;dialog.showModal();void update();};
  get('admin-refresh').onclick=()=>void update();
  get('admin-close').onclick=()=>dialog.close();
  notice.oninput=()=>{noticeDirty=true;};
  get('notice-form').onsubmit=e=>{e.preventDefault();void update({action:'notice',text:notice.value});};
}

const get=id=>document.getElementById(id);
async function api(path,body){
  const response=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
    .catch(()=>{throw new Error('Chưa kết nối được máy chủ. Thử lại nhé.');});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw new Error(data?.error??'Máy chủ chưa phản hồi. Thử lại sau một chút nhé.');
  return data;
}
const state=get('management-state');
if(state)try{
  const session=await api('session');
  if(session.admin){
    setupAdmin({get,api});
    get('open-admin').hidden=false;
    const logout=get('management-logout');
    logout.hidden=false;
    logout.onclick=async()=>{
      try{await api('logout',{});location.replace('/admin');}
      catch(error){state.textContent=error.message;}
    };
    state.textContent='Đã xác minh quyền quản trị.';
    get('open-admin').click();
  }else{
    get('management-login').hidden=!session.google;
    const result=new URLSearchParams(location.search).get('login');
    if(result)history.replaceState(null,'','/admin');
    state.textContent=!session.google?'Đăng nhập Google đang chờ cấu hình.':result==='admin'?'Tài khoản này không có quyền quản trị.':result==='failed'?'Đăng nhập chưa hoàn tất. Thử lại nhé.':'Dùng tài khoản Google đã được cấp quyền quản trị.';
  }
}catch(error){state.textContent=error.message;}
