import {createAdminBadge} from './social-tools.js';
import {cohortCode} from './school.js';

const themes={courtyard:'Sân trường',sunset:'Hoàng hôn',library:'Thư viện',night:'Đêm sao'};
const badges={none:'Không dùng',book:'📚 Sách',ball:'🏐 Thể thao',star:'⭐ Ngôi sao',leaf:'🌿 Lá xanh'};
const friendActions={
  none:[['request','Gửi lời mời']],
  incoming:[['accept','Chấp nhận'],['remove','Từ chối']],
  outgoing:[['remove','Hủy lời mời']],
  friend:[['remove','Hủy kết bạn']]
};

function field(label,control){
  const node=document.createElement('label');
  node.append(label,control);
  return node;
}
function button(label,run){
  const node=document.createElement('button');
  node.type='button';node.textContent=label;node.onclick=run;
  return node;
}
function select(options,current){
  const node=document.createElement('select');
  for(const [key,text] of Object.entries(options))node.add(new Option(text,key,false,key===current));
  return node;
}
function identityLine(person){
  return [person.className,cohortCode(person.entryYear)].filter(Boolean).join(' · ')||'Khách tham quan';
}
const profileImageTypes='image/jpeg,image/png,image/webp,image/avif,image/gif';
function imageInput(){
  const input=document.createElement('input');
  input.type='file';input.accept=profileImageTypes;
  return input;
}
async function encodeImage(file,kind){
  if(!file||!profileImageTypes.split(',').includes(file.type)||file.size>10_000_000)
    throw new Error('Chọn ảnh JPG, PNG, WebP, AVIF hoặc GIF dưới 10 MB.');
  const uri=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=uri;
    await image.decode().catch(()=>{throw new Error('Không đọc được ảnh này.');});
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{alpha:false});
    const [ow,oh]=[image.naturalWidth,image.naturalHeight];
    const avatar=kind==='avatar',cover=kind==='cover';
    const ratio=avatar?1:cover?2.4:ow/oh;
    const sw=Math.min(ow,oh*ratio),sh=Math.min(oh,ow/ratio);
    const max=avatar?256:cover?960:1024;
    const limit=avatar?65_000:235_000;
    for(const scale of [1,.78,.6]){
      const shrink=Math.min(1,max*scale/Math.max(sw,sh));
      canvas.width=Math.max(1,Math.round(sw*shrink));canvas.height=Math.max(1,Math.round(sh*shrink));
      ctx.fillStyle='#f7efdd';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,(ow-sw)/2,(oh-sh)/2,sw,sh,0,0,canvas.width,canvas.height);
      for(const quality of [.85,.72,.55,.38]){
        const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];
        if(data&&data.length<=limit)return data;
      }
    }
    throw new Error('Ảnh chưa thể thu nhỏ. Hãy chọn ảnh khác.');
  }finally{URL.revokeObjectURL(uri);}
}

export function setupProfiles({get,api,onNameChanged}){
  const dialog=get('profile-dialog'),status=get('profile-feedback'),content=get('profile-content');
  const cover=get('profile-cover');
  const personal=get('profile-tab'),friends=get('friends-tab');
  const results=get('friends-results'),search=get('friend-search');
  let version=0,view='profile',busy=false,listBusy=false;

  function show(tab){
    view=tab;version++;
    dialog.dataset.view=tab;
    cover.hidden=tab!=='profile';
    cover.replaceChildren();
    delete cover.dataset.theme;
    personal.setAttribute('aria-pressed',String(tab==='profile'));
    friends.setAttribute('aria-pressed',String(tab==='friends'));
    content.hidden=tab!=='profile';
    get('friends-content').hidden=tab!=='friends';
    status.textContent='';
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
    return version;
  }

  async function perform(node,job){
    if(busy)return;
    const current=version;
    busy=true;node.disabled=true;status.textContent='';
    try{await job(current);}
    catch(error){if(version===current)status.textContent=error.message;}
    finally{busy=false;node.disabled=false;}
  }

  function relationshipButtons(person){
    return (friendActions[person.status]??[]).map(([action,label])=>button(label,event=>{
      void perform(event.currentTarget,async current=>{
        const result=await api('friend-action',{action,id:person.id},AbortSignal.timeout(6000));
        if(current!==version)return;
        if(view==='friends')await refreshFriends();
        else if(action==='accept'||person.status==='friend')await openProfile(person.id);
        else renderProfile({...person,status:result.status});
        status.textContent=action==='request'&&result.status==='outgoing'?'Đã gửi lời mời kết bạn.':
          action==='accept'?'Đã thêm bạn.':action==='remove'?'Đã cập nhật danh sách bạn bè.':'';
      });
    }));
  }

  function changeImage(kind,node,file,draft){
    void perform(node,async current=>{
      const photo=file?await encodeImage(file,kind):null;
      const route=kind==='avatar'?'profile-edit':'profile-gallery';
      const result=await api(route,{action:kind==='avatar'?'photo':'cover',photo},AbortSignal.timeout(12_000));
      if(current!==version)return;
      renderProfile(result.profile,{edit:true,draft});
      status.textContent=file?'Đã lưu ảnh.':'Đã gỡ ảnh.';
    });
  }

  function makeProfileEditor(person,cover,draft={}){
    const editor=document.createElement('section');editor.className='profile-editor';
    const form=document.createElement('form');form.className='profile-controls';
    const name=document.createElement('input');
    name.required=true;name.maxLength=person.className?180:96;name.value=draft.name??person.name;
    name.autocomplete='nickname';
    const intro=document.createElement('textarea');
    intro.maxLength=180;intro.rows=3;intro.value=draft.bio??person.bio;
    const theme=select(themes,draft.theme??person.theme);
    const badge=select(badges,draft.badge??person.badge);
    const choices=document.createElement('div');choices.className='profile-choices';
    choices.append(field('Chủ đề',theme),field('Huy hiệu',badge));
    theme.onchange=()=>{cover.dataset.theme=theme.value;};
    const getDraft=()=>({name:name.value,theme:theme.value,badge:badge.value,bio:intro.value});
    const save=document.createElement('button');save.textContent='Lưu trang trí';save.type='submit';
    form.append(field('Tên hiển thị',name),choices,field('Giới thiệu',intro),save);
    form.onsubmit=event=>{
      event.preventDefault();
      void perform(save,async current=>{
        const {profile}=await api('profile-edit',{action:'decorate',...getDraft()},AbortSignal.timeout(6000));
        if(profile.name!==person.name)onNameChanged(profile.name);
        if(current!==version)return;
        renderProfile(profile);
        status.textContent='Đã lưu hồ sơ.';
      });
    };
    const controls=document.createElement('div');controls.className='profile-actions';
    for(const [kind,existing,upload,remove] of [
      ['avatar',person.photo,'Đổi avatar','Gỡ avatar'],
      ['cover',person.gallery?.cover,'Đổi ảnh bìa','Gỡ ảnh bìa']
    ]){
      const picker=imageInput();picker.hidden=true;
      const choose=button(upload,()=>picker.click());
      controls.append(picker,choose);
      picker.onchange=()=>{
        const file=picker.files[0];picker.value='';
        if(file)changeImage(kind,choose,file,getDraft());
      };
      if(existing){
        const detach=button(remove,()=>changeImage(kind,detach,null,getDraft()));
        detach.className='profile-subtle';controls.append(detach);
      }
    }
    editor.append(controls,form);
    return editor;
  }

  function showPost(person,post,gallery,trigger){
    const viewer=document.createElement('figure');viewer.className='profile-viewer';
    const heading=document.createElement('div');heading.className='profile-actions';
    const back=button('‹ Lưới ảnh',()=>{viewer.remove();gallery.hidden=false;trigger.focus();});
    const image=document.createElement('img');image.src='/api/profile-image?post='+post.id;
    image.alt=post.caption||'Ảnh của '+person.name;
    const caption=document.createElement('figcaption');
    if(post.caption){
      const text=document.createElement('p');text.textContent=post.caption;caption.append(text);
    }
    const time=document.createElement('time');time.dateTime=new Date(post.created).toISOString();
    time.textContent=new Date(post.created).toLocaleDateString('vi-VN');caption.append(time);
    heading.append(back);
    if(person.status==='self'){
      const remove=button('Xóa ảnh',()=>{remove.hidden=true;confirm.hidden=false;confirm.focus();});
      const confirm=button('Xác nhận xóa',()=>void perform(confirm,async current=>{
        const {profile}=await api('profile-gallery',{action:'delete',id:post.id},AbortSignal.timeout(6000));
        if(current!==version)return;
        renderProfile(profile);status.textContent='Đã xóa ảnh.';
      }));
      remove.className='profile-subtle';confirm.className='profile-subtle';confirm.hidden=true;
      heading.append(remove,confirm);
    }
    viewer.append(heading,image,caption);
    gallery.hidden=true;gallery.after(viewer);back.focus();viewer.scrollIntoView({block:'nearest'});
  }

  function makeGallery(person){
    const gallery=document.createElement('section');gallery.className='profile-gallery';
    const head=document.createElement('header'),label=document.createElement('h4');
    label.textContent='Ảnh trên trang cá nhân';
    head.append(label);gallery.append(head);
    const {posts}=person.gallery;
    if(person.status==='self'){
      const form=document.createElement('form');form.className='profile-controls profile-composer';form.hidden=true;
      const photo=imageInput();photo.required=true;
      const caption=document.createElement('textarea');caption.maxLength=180;caption.rows=2;caption.placeholder='Viết vài dòng về bức ảnh…';
      const submit=document.createElement('button');submit.textContent='Đăng ảnh';submit.type='submit';
      const privacy=document.createElement('small');privacy.textContent='Người chơi trong trường đều có thể xem ảnh.';
      form.append(field('Chọn ảnh',photo),field('Chú thích',caption),privacy,submit);
      const toggle=button('+ Đăng ảnh',()=>{
        form.hidden=!form.hidden;toggle.setAttribute('aria-expanded',String(!form.hidden));
        if(!form.hidden)photo.focus();
      });
      toggle.setAttribute('aria-expanded','false');head.append(toggle);gallery.append(form);
      form.onsubmit=event=>{
        event.preventDefault();
        const file=photo.files[0];
        void perform(submit,async current=>{
          const image=await encodeImage(file,'post');
          const {profile}=await api('profile-gallery',{action:'post',photo:image,caption:caption.value},AbortSignal.timeout(12_000));
          if(current!==version)return;
          renderProfile(profile);status.textContent='Đã đăng ảnh.';
        });
      };
    }
    if(!posts.length){
      const hint=document.createElement('p');hint.className='profile-empty';
      hint.textContent='Chưa có ảnh nào.';
      gallery.append(hint);return gallery;
    }
    const grid=document.createElement('div');grid.className='profile-grid';
    for(const [i,post] of posts.entries()){
      const tile=button('',()=>showPost(person,post,gallery,tile));
      tile.className='profile-tile';
      tile.setAttribute('aria-label',post.caption?'Xem ảnh: '+post.caption:'Xem ảnh '+(i+1));
      const image=document.createElement('img');image.alt='';image.loading='lazy';image.decoding='async';
      image.src='/api/profile-image?post='+post.id;
      tile.append(image);grid.append(tile);
    }
    gallery.append(grid);
    return gallery;
  }

  function renderProfile(person,options={}){
    cover.replaceChildren();
    cover.dataset.theme=Object.hasOwn(themes,person.theme)?person.theme:'courtyard';
    if(person.gallery?.cover){
      const image=document.createElement('img');image.alt='';image.decoding='async';
      image.src='/api/profile-image?cover='+person.id+'&v='+person.gallery.cover;
      cover.append(image);
    }
    const body=document.createElement('section');body.className='profile-summary';
    const avatar=person.photo?document.createElement('img'):document.createElement('div');
    avatar.className='profile-photo';
    if(person.photo){avatar.src='data:image/jpeg;base64,'+person.photo;avatar.alt='Ảnh đại diện của '+person.name;}
    else {avatar.textContent=Array.from(person.name.trim())[0]?.toLocaleUpperCase('vi')??'•';avatar.setAttribute('aria-hidden','true');}
    const name=document.createElement('h3');name.textContent=person.name;
    if(person.admin)name.append(createAdminBadge());
    const detail=document.createElement('p');detail.className='profile-class';detail.textContent=identityLine(person);
    const title=document.createElement('div');title.className='profile-identity';title.append(name,detail);
    if(person.badge!=='none'&&Object.hasOwn(badges,person.badge)){
      const mark=document.createElement('span');mark.className='profile-badge';mark.textContent=badges[person.badge];title.append(mark);
    }
    const bio=document.createElement('p');bio.className='profile-bio';
    bio.textContent=person.bio||'';
    const actions=document.createElement('div');actions.className='profile-actions profile-summary-actions';
    content.replaceChildren(body);
    body.append(avatar,title);
    if(person.bio)body.append(bio);
    body.append(actions);

    if(person.status==='self'){
      const id=document.createElement('span');id.className='profile-code';id.textContent='ID '+person.friendCode;
      const copy=button('Sao chép',async ()=>{
        try{await navigator.clipboard.writeText(person.friendCode);status.textContent='Đã sao chép ID.';}
        catch{
          const range=document.createRange();range.selectNodeContents(id);
          const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
          status.textContent='ID đã được chọn để sao chép.';
        }
      });
      copy.setAttribute('aria-label','Sao chép ID');copy.className='profile-subtle';
      const edit=button('Sửa hồ sơ',()=>{editor.hidden=!editor.hidden;edit.setAttribute('aria-expanded',String(!editor.hidden));});
      edit.setAttribute('aria-expanded',String(!!options.edit));
      actions.append(id,copy,edit);
      const editor=makeProfileEditor(person,cover,options.draft);editor.hidden=!options.edit;
      content.append(editor);
    }else actions.append(...relationshipButtons(person));
    content.append(makeGallery(person));
  }

  async function openProfile(id){
    const current=show('profile');
    content.textContent='Đang tải hồ sơ…';
    try{
      const {profile}=await api('profile'+(id?'?id='+encodeURIComponent(id):''),undefined,AbortSignal.timeout(5000));
      if(current===version)renderProfile(profile);
    }catch(error){if(current===version){content.replaceChildren();status.textContent=error.message;}}
  }

  let lastList='';
  async function refreshFriends(){
    if(listBusy)return;
    const current=version;
    listBusy=true;
    try{
      const {people}=await api('friends',undefined,AbortSignal.timeout(5000));
      if(current!==version)return;
      const key=JSON.stringify(people);
      if(key===lastList)return;
      lastList=key;
      const sections=[];
      for(const [kind,label,empty] of [
        ['incoming','Lời mời đến','Chưa có lời mời đến.'],
        ['outgoing','Lời mời đã gửi','Chưa gửi lời mời nào.'],
        ['friend','Bạn bè','Chưa có bạn bè.']
      ]){
        const section=document.createElement('section'), heading=document.createElement('h3');
        heading.textContent=label;
        section.append(heading);
        const rows=people.filter(person=>person.status===kind);
        if(!rows.length){const hint=document.createElement('small');hint.textContent=empty;section.append(hint);}
        for(const person of rows){
          const row=document.createElement('div');row.className='friend-row';
          const name=button(person.name,()=>void openProfile(person.id));name.className='friend-name';
          const data=document.createElement('div'),info=document.createElement('small');
          info.textContent=identityLine(person);data.append(name,info);
          const actions=document.createElement('div');actions.className='profile-actions';actions.append(...relationshipButtons(person));
          row.append(data,actions);section.append(row);
        }
        sections.push(section);
      }
      results.replaceChildren(...sections);
    }catch(error){if(current===version)status.textContent=error.message;}
    finally{listBusy=false;if(dialog.open&&view==='friends'&&current!==version)void refreshFriends();}
  }
  function openFriends(){
    show('friends');
    lastList='';results.textContent='Đang tải danh sách…';
    void refreshFriends();
  }
  search.onsubmit=event=>{
    event.preventDefault();
    const id=get('friend-id').value.trim();
    if(id)void openProfile(id);
  };
  dialog.addEventListener('close',()=>{version++;});
  get('profile-close').onclick=()=>dialog.close();
  personal.onclick=()=>void openProfile();
  friends.onclick=openFriends;
  get('open-profile').onclick=()=>void openProfile();
  get('open-friends').onclick=openFriends;
  setInterval(()=>{if(dialog.open&&view==='friends'&&!document.hidden&&!busy)void refreshFriends();},9000);
  return {openProfile,enable(){
    get('open-profile').hidden=false;
    get('open-friends').hidden=false;
  }};
}
