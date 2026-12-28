import {cohortCode,firstSchoolYear} from '/school.js';
import {asset} from '/asset-url.js';

export const avatarDefaults={
  body:'real',
  face:'a',
  gender:'male',
  uniform:'shirt',
  hair:'short',
  skin:'light',
  hairColor:'dark',
  topColor:'',
  bottomColor:'',
  accessory:'none'
};

export const skinTones={light:'#ffd9c3',warm:'#d8996f',deep:'#9b614a'};
export const hairTones={dark:'#3b2f2f',brown:'#674634',black:'#252635'};
export const uniformAccents={
  shirt:'#e9eaf2',
  jacket:'#7a1f35',
  sport:'#0a63b7',
  hoodie:'#355c7d',
  aodai:'#f4f6fb',
  vest:'#1f2b48'
};

// Kiểu nhân vật: người thật hoặc hoạt hình, cùng đồng phục và động tác
export const BODY_TYPES=[
  {value:'real',label:'Người thật'},
  {value:'toon',label:'Hoạt hình'}
];
export const FACES=['a','b','c'];          // ba gương mặt cho mỗi giới, chỉ kiểu người thật dùng

// Tám nhân vật để chọn; ảnh ô là /assets/textures/pick_<id>.webp, chụp bằng tools/art/build.py picks
export const CHARACTERS=[
  {id:'real-male-a',label:'Nam 1',hair:'short'},{id:'real-male-b',label:'Nam 2',hair:'long'},{id:'real-male-c',label:'Nam 3',hair:'pony'},{id:'toon-male-a',label:'Nam hoạt hình',hair:'short'},
  {id:'real-female-a',label:'Nữ 1',hair:'long'},{id:'real-female-b',label:'Nữ 2',hair:'pony'},{id:'real-female-c',label:'Nữ 3',hair:'short'},{id:'toon-female-a',label:'Nữ hoạt hình',hair:'pony'}
];
export const characterOf=avatar=>{
  const a=normalizeAvatar(avatar);
  return CHARACTERS.find(c=>c.id===`${a.body}-${a.gender}-${a.body==='real'?a.face:'a'}`);
};

export const UNIFORM_STYLES=[
  {value:'shirt',label:'Sơ mi trắng'},
  {value:'jacket',label:'Áo khoác'},
  {value:'sport',label:'Thể dục'},
  {value:'hoodie',label:'Hoodie'},
  {value:'aodai',label:'Áo dài'},
  {value:'vest',label:'Gile / Vest'}
];

export const TOP_COLOR_PRESETS=[
  {value:'',label:'Mặc định'},
  {value:'#f3f5f8',label:'Trắng'},
  {value:'#1e293b',label:'Đen than'},
  {value:'#1e40af',label:'Xanh dương'},
  {value:'#7a1f35',label:'Đỏ đô'},
  {value:'#15803d',label:'Xanh lá'},
  {value:'#d97706',label:'Vàng cam'},
  {value:'#7c3aed',label:'Tím'},
  {value:'#e11d48',label:'Hồng đào'}
];

export const BOTTOM_COLOR_PRESETS=[
  {value:'',label:'Mặc định'},
  {value:'#1e2640',label:'Xanh đậm'},
  {value:'#18181b',label:'Đen'},
  {value:'#475569',label:'Xám đá'},
  {value:'#854d0e',label:'Kaki nâu'},
  {value:'#1d4ed8',label:'Xanh jean'},
  {value:'#f1f5f9',label:'Trắng kem'}
];

export const ACCESSORY_TYPES=[
  {value:'none',label:'Không'},
  {value:'glasses',label:'Kính mắt'},
  {value:'cap',label:'Mũ lưỡi trai'},
  {value:'headphones',label:'Tai nghe'},
  {value:'backpack',label:'Balo'},
  {value:'scarf',label:'Khăn quàng'}
];

const HEX_COLOR_RE=/^#[0-9a-f]{6}$/i;
function validHex(v){
  return typeof v==='string'&&HEX_COLOR_RE.test(v.trim())?v.trim().toLowerCase():'';
}
function shadeHex(hex,amt){
  const h=validHex(hex);
  if(!h)return hex;
  const n=parseInt(h.slice(1),16);
  const f=c=>Math.max(0,Math.min(255,Math.round(c+(amt>=0?(255-c)*amt:c*amt))));
  const r=f((n>>16)&255),g=f((n>>8)&255),b=f(n&255);
  return '#'+((1<<24)|(r<<16)|(g<<8)|b).toString(16).slice(1);
}

export function normalizeAvatar(avatar){
  const raw=avatar&&typeof avatar==='object'?avatar:{};
  return {
    body:BODY_TYPES.some(b=>b.value===raw.body)?raw.body:avatarDefaults.body,
    face:FACES.includes(raw.face)?raw.face:avatarDefaults.face,
    gender:raw.gender==='female'?'female':'male',
    uniform:UNIFORM_STYLES.some(u=>u.value===raw.uniform)?raw.uniform:avatarDefaults.uniform,
    hair:['short','long','pony'].includes(raw.hair)?raw.hair:avatarDefaults.hair,
    skin:skinTones[raw.skin]?raw.skin:avatarDefaults.skin,
    hairColor:hairTones[raw.hairColor]?raw.hairColor:avatarDefaults.hairColor,
    topColor:validHex(raw.topColor),
    bottomColor:validHex(raw.bottomColor),
    accessory:ACCESSORY_TYPES.some(a=>a.value===raw.accessory)?raw.accessory:avatarDefaults.accessory
  };
}

export function drawPortrait(canvas,avatar){
  if(!canvas)return;
  const g=canvas.getContext('2d');
  g.clearRect(0,0,48,64);
  const a=normalizeAvatar(avatar);
  const {gender,uniform,hair,skin,hairColor,topColor,bottomColor,accessory}=a;
  const female=gender==='female';
  const skinColor=skinTones[skin], hairTone=hairTones[hairColor];
  const baseAccent=uniformAccents[uniform]||uniformAccents.shirt;
  const topTone=topColor||(uniform==='shirt'||uniform==='aodai'?'#f2f4f7':baseAccent);
  const topShade=shadeHex(topTone,-0.25);
  const accent=topColor&&uniform!=='shirt'?topColor:baseAccent;
  const rect=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x,y,w,h);};
  const dark='#23283e', white='#f2f4f7', shade='#a5aabf';

  // Ground shadow
  rect('#263551',9,60,30,2);

  // Backpack silhouette behind shoulders
  if(accessory==='backpack'){
    rect(dark,8,25,33,19);
    rect('#324b6e',9,26,31,17);
    rect('#223552',9,36,31,6);
    rect('#d4a954',10,33,3,2);
    rect('#d4a954',36,33,3,2);
  }

  // Back hair layers
  if(hair==='long'){
    rect(dark,9,15,31,19);rect(hairTone,11,16,27,16);rect('#ffffff19',11,19,2,10);
    rect(dark,10,32,7,4);rect(dark,31,32,8,4);
  }else if(hair==='pony'){
    rect(dark,31,10,10,12);rect(dark,34,20,8,12);rect(hairTone,33,11,6,11);rect(hairTone,35,21,5,10);
    rect('#ffffff20',38,19,1,9);rect(female?'#eaa379':'#527797',34,11,3,3);
  }

  // Pants & shoes
  const defaultPants=uniform==='sport'?'#274374':uniform==='aodai'?'#eef2f8':'#222d4b';
  const pants=bottomColor||defaultPants;
  const pantsFold=shadeHex(pants,pants==='#eef2f8'||pants==='#f1f5f9'?-0.18:0.22);
  rect(dark,14,40,21,19);rect(pants,15,40,18,17);
  rect(pantsFold,17,43,4,12);rect(pantsFold,27,43,4,12);
  if(uniform==='sport'&&!bottomColor){rect('#5b8ac0',15,43,1,13);rect('#5b8ac0',32,43,1,13);}
  rect(shade,14,56,9,4);rect(shade,26,56,9,4);rect(white,14,57,8,2);rect(white,27,57,8,2);
  rect('#17243a',23,45,2,12);

  // Torso & arms
  rect(dark,12,26,25,18);
  const torsoMain=uniform==='jacket'||uniform==='sport'?(topColor||white):uniform==='vest'?white:topTone;
  rect(torsoMain,15,27,19,16);
  rect(shadeHex(torsoMain,-0.22),16,40,17,2);
  rect(dark,10,27,6,14);rect(dark,33,27,6,14);
  const sleeveColor=uniform==='sport'?(topColor||'#0a63b7'):uniform==='jacket'?(topColor||white):uniform==='vest'?white:topTone;
  rect(sleeveColor,11,28,4,10);rect(sleeveColor,34,28,4,10);
  rect(skinColor,11,38,4,4);rect(skinColor,34,38,4,4);

  if(uniform==='jacket'){
    const jTrim=topColor?shadeHex(topColor,-0.32):'#7a1f35';
    rect(jTrim,12,28,2,10);rect(jTrim,35,28,2,10);
    rect(jTrim,23,27,2,16);rect(jTrim,17,36,2,4);rect(jTrim,30,36,2,4);rect(jTrim,15,41,19,2);
  }else if(uniform==='hoodie'){
    const hoodBg=shadeHex(topTone,-0.28);
    rect(dark,14,24,21,5);rect(hoodBg,15,25,19,4);
    rect('#f2f4f7',21,29,1,6);rect('#f2f4f7',27,29,1,6);
    rect(topShade,17,35,15,6);rect(dark,17,35,15,1);
    rect(topShade,15,41,19,2);rect(topShade,11,36,4,2);rect(topShade,34,36,4,2);
  }else if(uniform==='aodai'){
    const aoTone=topColor||'#f5f7fb';
    const aoTrim=shadeHex(aoTone,-0.18);
    rect(aoTone,14,27,21,25);
    rect(dark,14,43,1,9);rect(dark,34,43,1,9);
    rect(aoTrim,19,26,11,3);
    rect('#d4a954',23,29,4,1);rect('#d4a954',27,30,2,2);
    rect(aoTrim,16,50,17,2);
  }else if(uniform==='vest'){
    const vestColor=topColor||'#1f2b48';
    const vestShade=shadeHex(vestColor,-0.25);
    rect(vestColor,15,27,19,16);
    // White shirt V-opening + tie
    rect(white,20,27,9,6);rect(white,22,33,5,3);
    rect('#9f2438',24,28,2,8);
    rect(vestShade,15,41,19,2);
    rect(shade,19,27,4,2);rect(shade,26,27,4,2);
  }else{
    rect(uniform==='sport'?accent:shade,19,27,5,3);rect(uniform==='sport'?accent:shade,25,27,5,3);
    rect(shade,23,30,1,10);
  }

  // School badge (except hoodie/aodai center overlap)
  if(uniform!=='aodai') rect('#1d5e9f',28,32,4,3), rect('#a73542',29,33,2,1);

  // Backpack front straps over shoulders
  if(accessory==='backpack'){
    rect('#223552',16,27,2,11);rect('#223552',31,27,2,11);
  }

  // Scarf wrapped around neck
  if(accessory==='scarf'){
    rect(dark,15,24,19,5);
    rect('#c4353f',16,25,17,4);
    rect('#e2585f',17,25,15,1);
    rect(dark,24,28,6,11);
    rect('#c4353f',25,29,4,9);
    rect('#f5d790',25,36,4,1);
  }

  // Head & Face
  rect(dark,13,9,23,15);rect(dark,16,6,17,21);rect(hairTone,14,10,21,13);rect(hairTone,17,7,15,4);
  rect(skinColor,16,15,17,9);rect(skinColor,18,24,13,2);rect(skinColor,21,25,7,2);
  rect(skinColor,14,18,3,4);rect(skinColor,32,18,3,4);
  if(female){
    rect(hairTone,15,11,20,4);rect(hairTone,15,15,7,2);rect(hairTone,15,17,4,3);rect(hairTone,30,14,5,5);
    rect('#ffffff2a',17,10,8,1);rect('#ffffff24',22,9,8,1);
    if(hair==='short'){rect(dark,13,20,3,4);rect(dark,33,20,3,4);}
    rect(dark,18,18,4,1);rect(dark,19,19,3,3);rect(dark,27,18,4,1);rect(dark,27,19,3,3);
    rect(white,19,19,1,1);rect(white,27,19,1,1);
    rect('#db858585',16,22,3,1);rect('#db858585',31,22,3,1);
    rect('#9d5555',22,23,1,1);rect('#9d5555',26,23,1,1);rect('#9d5555',23,24,3,1);
  }else{
    rect(hairTone,15,12,20,5);rect(hairTone,15,16,4,5);rect(hairTone,20,15,3,3);rect(hairTone,28,15,6,4);
    rect('#866960',17,10,5,1);rect('#866960',25,8,5,1);
    rect(dark,19,19,2,3);rect(dark,28,19,2,3);rect('#aa6f67',23,23,4,1);
  }

  // Head accessories
  if(accessory==='glasses'){
    rect('#1a2234',17,17,6,5);rect('#1a2234',26,17,6,5);
    rect('#1a2234',23,19,3,1);rect('#1a2234',15,19,2,1);rect('#1a2234',32,19,2,1);
    rect('#bfe8ff66',18,18,4,3);rect('#bfe8ff66',27,18,4,3);
    rect('#ffffffaa',18,18,1,1);rect('#ffffffaa',27,18,1,1);
  }else if(accessory==='cap'){
    rect(dark,13,5,23,8);
    rect('#25539c',14,6,21,6);
    rect('#3a73c9',16,6,17,2);
    rect(dark,13,12,26,3);
    rect('#1b3c73',14,12,24,2);
  }else if(accessory==='headphones'){
    rect(dark,12,5,25,4);
    rect('#344966',13,6,23,2);
    rect(dark,11,14,5,10);rect(dark,33,14,5,10);
    rect('#233247',12,15,3,8);rect('#233247',34,15,3,8);
    rect('#45c7b5',12,17,2,4);rect('#45c7b5',35,17,2,4);
  }
}

const PRESET_LISTS={
  uniform:UNIFORM_STYLES,
  topColor:TOP_COLOR_PRESETS,
  bottomColor:BOTTOM_COLOR_PRESETS,
  accessory:ACCESSORY_TYPES
};
const FIELD_LABELS={
  gender:'Nhân vật',
  uniform:'Trang phục',
  hair:'Kiểu tóc',
  skin:'Tông da',
  hairColor:'Màu tóc',
  topColor:'Màu áo',
  bottomColor:'Màu quần',
  accessory:'Phụ kiện'
};

export async function setupStudent({get,api,onEnter,onSession,onPreview, onReady}){
  let profile=null, guest=false, backupKey='', backup={};
  const dialog=get('join'), avatarForm=get('avatar-form'), enterForm=get('enter-form');
  let inMap=false, openedFromWardrobe=false;
  const fields=['gender','uniform','hair','skin','hairColor','topColor','bottomColor','accessory'];
  let previewCharacter=CHARACTERS[0];
  const tones={skin:skinTones,hairColor:hairTones};
  const optionsContainer=avatarForm.querySelector('.avatar-options')||avatarForm;

  // Ô chọn nhân vật: kiểu, giới tính, gương mặt đi cùng nhau; ba ô ẩn mang giá trị gửi đi
  const parts=Object.fromEntries(['body','gender','face'].map(name=>{
    const input=document.createElement('input');input.type='hidden';input.name=name;return [name,input];
  }));
  {
    const group=document.createElement('fieldset'),legend=document.createElement('legend'),choices=document.createElement('div');
    group.className='avatar-field avatar-field-character';legend.textContent=FIELD_LABELS.gender;choices.className='avatar-choices';
    for(const one of CHARACTERS){
      const choice=document.createElement('label'),radio=document.createElement('input'),tile=document.createElement('span'),photo=document.createElement('img'),name=document.createElement('b');
      radio.type='radio';radio.name='character';radio.value=one.id;
      photo.src=asset(`/assets/textures/pick_${one.id}.webp`);photo.alt='';photo.width=264;photo.height=228;photo.decoding='async';
      name.textContent=one.label;tile.append(photo,name);choice.append(radio,tile);choices.append(choice);
    }
    group.append(legend,choices,...Object.values(parts));
    avatarForm.elements.gender.parentElement.replaceWith(group);
  }
  function takeCharacter(one){
    [parts.body.value,parts.gender.value,parts.face.value]=one.id.split('-');
    previewCharacter=one;
    const radio=[...avatarForm.querySelectorAll('input[name=character]')].find(r=>r.value===one.id);
    if(radio)radio.checked=true;
  }

  for(const key of fields){
    if(key==='gender')continue;
    const existing=avatarForm.elements[key];
    const presetList=PRESET_LISTS[key];
    let opts=[];
    let legendText=FIELD_LABELS[key]||key;
    let hostLabel=null;

    if(existing&&existing.tagName==='SELECT'){
      hostLabel=existing.parentElement;
      legendText=hostLabel?.firstChild?.textContent?.trim()||legendText;
      if(presetList){
        const existingMap=new Map([...existing.options].map(o=>[o.value,o.textContent]));
        opts=presetList.map(p=>({value:p.value,label:existingMap.get(p.value)||p.label}));
      }else{
        opts=[...existing.options].map(o=>({value:o.value,label:o.textContent}));
      }
    }else if(presetList){
      opts=presetList;
    }else{
      continue;
    }

    const group=document.createElement('fieldset');
    group.className=`avatar-field avatar-field-${key}`;
    const legend=document.createElement('legend'), choices=document.createElement('div');
    legend.textContent=legendText;
    choices.className='avatar-choices';
    if(key==='topColor'||key==='bottomColor')choices.classList.add('avatar-swatches');

    for(const option of opts){
      const choice=document.createElement('label'), radio=document.createElement('input'), caption=document.createElement('span');
      radio.type='radio';radio.name=key;radio.value=option.value;
      const swatchColor=tones[key]?.[option.value]||(key==='topColor'||key==='bottomColor'?option.value:'');
      if(swatchColor){
        const swatch=document.createElement('i');
        swatch.style.backgroundColor=swatchColor;swatch.setAttribute('aria-hidden','true');
        caption.append(swatch);
      }else if(key==='topColor'||key==='bottomColor'){
        const swatch=document.createElement('i');
        swatch.className='swatch-default';
        swatch.style.background='linear-gradient(135deg,#f3f5f8 50%,#475569 50%)';
        swatch.setAttribute('aria-hidden','true');
        caption.append(swatch);
      }
      if((key==='topColor'||key==='bottomColor')&&option.value){
        choice.title=option.label;
        caption.setAttribute('aria-label',option.label);
      }else{
        caption.append(option.label);
      }
      choice.append(radio,caption);choices.append(choice);
    }
    group.append(legend,choices);
    if(hostLabel)hostLabel.replaceWith(group);
    else optionsContainer.append(group);
  }

  const values=()=>normalizeAvatar(Object.fromEntries(new FormData(avatarForm)));

  // Khung xem trước và ảnh thẻ dùng nhân vật 3D; máy không có WebGL thì dùng hình pixel
  const stageModule=()=>import(/* preload */ '/avatar-preview.js').catch(()=>null);
  async function showPreview(changed=''){
    const pixel=get('avatar-preview'),host=pixel.parentElement,look=values();
    if(!changed)host.classList.add('is-3d');
    const stage=await stageModule();
    if(await stage?.previewAvatar(host,look,changed))return;
    host.classList.remove('is-3d');
    drawPortrait(pixel,values());
  }
  let cardLook='',shown=null;              // shown: xong khi hình ở bước đang mở đã hiện ra
  async function showCardPhoto(avatar){
    const card=get('card-avatar'),look=JSON.stringify(normalizeAvatar(avatar));
    if(look===cardLook)return;
    cardLook=look;
    const photo=document.createElement('canvas');
    photo.width=512;photo.height=546;
    const stage=await stageModule();
    const taken=await stage?.photographAvatar(photo,avatar).catch(()=>false);
    if(look!==cardLook)return;
    card.classList.toggle('photo',Boolean(taken));
    card.width=taken?photo.width:48;card.height=taken?photo.height:64;
    if(taken)card.getContext('2d').drawImage(photo,0,0);
    else drawPortrait(card,avatar);
  }

  function rememberProfile(){
    if(!backupKey||!profile)return;
    if(profile.avatar)backup.avatar=profile.avatar;
    if(guest&&profile.name)backup.guestName=profile.name;
    if(!guest&&profile.entryYear)backup.card={name:profile.name,className:profile.className,entryYear:profile.entryYear};
    try{localStorage.setItem(backupKey,JSON.stringify(backup));}catch{}
  }
  async function resumeProfile(session){
    profile=session.profile;
    if(!session.recoveryKey)return;
    backupKey='nt-player-profile:'+session.recoveryKey;
    try{
      const stored=JSON.parse(localStorage.getItem(backupKey)??'{}');
      if(stored&&typeof stored==='object'&&!Array.isArray(stored))backup=stored;
    }catch{}
    const needsRecovery=(!session.hasFriendCode&&backup.identityReceipt)||(!profile?.avatar&&backup.avatar)||
      (guest?!profile?.name&&backup.guestName:!profile?.entryYear&&backup.card);
    if(needsRecovery)profile=(await api('profile-recover',backup,AbortSignal.timeout(6000))).profile;
    rememberProfile();
  }
  function show(id,title){
    dialog.dataset.step=id;
    get('entry-title').textContent=title;
    const progress=get('entry-progress');
    progress.hidden=guest||id==='google-step'||inMap;
    const active=['student-form','avatar-form','card-step'].indexOf(id);
    [...progress.children].forEach((step,i)=>{
      if(i===active)step.setAttribute('aria-current','step');else step.removeAttribute('aria-current');
    });
    for(const step of ['google-step','student-form','avatar-form','card-step'])get(step).hidden=step!==id;
    get('join-error').textContent='';
  }
  function showAvatar(directWardrobe=false){
    openedFromWardrobe=Boolean(directWardrobe&&inMap);
    const look=normalizeAvatar(profile?.avatar);
    takeCharacter(characterOf(look));
    for(const key of fields){
      if(key==='gender')continue;
      const ctrl=avatarForm.elements[key];
      if(ctrl)ctrl.value=look[key];
    }
    shown=showPreview();
    show('avatar-form',inMap?'Tủ đồ & Trang phục':profile?.avatar?'Chỉnh diện mạo':'Tạo nhân vật');
    const backBtn=get('avatar-back');
    backBtn.hidden=!profile?.avatar;
    backBtn.textContent=openedFromWardrobe?'Hủy':'Quay lại';
  }
  // Thẻ nghiêng theo con trỏ, vệt óng chạy theo
  const cardFace=document.querySelector('.student-card');
  cardFace.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch')return;
    const r=cardFace.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
    cardFace.style.setProperty('--tilt-y',(x*10).toFixed(2)+'deg');
    cardFace.style.setProperty('--tilt-x',(-y*8).toFixed(2)+'deg');
    cardFace.style.setProperty('--sheen',(50-x*90).toFixed(1)+'%');
  });
  cardFace.addEventListener('pointerleave',()=>cardFace.removeAttribute('style'));
  function showCard(){
    openedFromWardrobe=false;
    cardFace.hidden=guest;
    get('visitor-note').hidden=!guest;
    get('guest-name').hidden=!guest;
    get('room-name').disabled=!guest;
    if(!guest){
      get('card-name').textContent=profile.name;
      get('card-class').textContent=profile.className;
      get('card-year').textContent=profile.entryYear+'–'+(profile.entryYear+3);
      get('card-cohort').textContent=cohortCode(profile.entryYear)||'—';
      shown=showCardPhoto(profile.avatar);
    }
    show('card-step',guest?'Khách tham quan':'Thẻ học sinh của bạn');
    get('close-card').hidden=!inMap;
    enterForm.hidden=inMap;
  }
  function openWardrobe(){
    if(!profile)return false;
    showAvatar(true);
    if(!dialog.open)dialog.showModal();
    return true;
  }
  function action(id,handler){
    get(id).addEventListener('submit',async e=>{
      e.preventDefault();
      const button=e.submitter;
      button.disabled=true;get('join-error').textContent='';
      try{await handler(e.currentTarget);}catch(error){get('join-error').textContent=error.message;}
      finally{button.disabled=false;}
    });
  }
  action('student-form',async form=>{
    const result=await api('student',Object.fromEntries(new FormData(form)));
    profile=result.profile;
    rememberProfile();
    if(profile.avatar)showCard();else showAvatar();
  });
  avatarForm.addEventListener('change',event=>{
    if(event.target.name==='character'){
      // Chưa tự đổi kiểu tóc thì tóc đi theo nhân vật
      const before=previewCharacter,next=CHARACTERS.find(c=>c.id===event.target.value);
      takeCharacter(next);
      if(avatarForm.elements.hair?.value===before.hair)avatarForm.elements.hair.value=next.hair;
    }
    showPreview(event.target.name);
    if(inMap)onPreview?.(values());
  });
  action('avatar-form',async()=>{
    const payload=values();
    profile=(await api('avatar',payload)).profile;
    rememberProfile();
    if(!inMap)onReady?.(normalizeAvatar(profile.avatar));
    if(inMap){
      onEnter(null,profile.avatar);
      onPreview?.(profile.avatar);
      if(openedFromWardrobe){
        openedFromWardrobe=false;
        dialog.close();
        return;
      }
    }
    showCard();
  });
  async function enter(details={}){
    const {identityReceipt,...player}=await api('enter',details);
    if(identityReceipt)backup.identityReceipt=identityReceipt;
    if(guest)profile={...profile,name:player.name};
    rememberProfile();
    inMap=true;
    get('my-card').hidden=false;
    const wardrobeBtn=get('open-wardrobe');
    if(wardrobeBtn)wardrobeBtn.hidden=false;
    dialog.close();
    onEnter(player);
  }
  action('enter-form',form=>enter(Object.fromEntries(new FormData(form))));
  get('avatar-back').addEventListener('click',()=>{
    if(openedFromWardrobe){
      openedFromWardrobe=false;
      if(inMap&&profile?.avatar)onPreview?.(normalizeAvatar(profile.avatar));
      dialog.close();
      return;
    }
    showCard();
  });
  get('my-card').addEventListener('click',()=>{showCard();if(!dialog.open)dialog.showModal();});
  get('close-card').addEventListener('click',()=>dialog.close());
  get('edit-avatar').addEventListener('click',()=>showAvatar(false));
  get('log-out').addEventListener('click',async()=>{
    try{await api('logout',{});location.replace('/');}
    catch(error){get('join-error').textContent=error.message;}
  });
  dialog.addEventListener('cancel',e=>{
    if(!inMap){e.preventDefault();return;}
    if(dialog.dataset.step==='avatar-form'&&profile?.avatar){
      onPreview?.(normalizeAvatar(profile.avatar));
    }
    openedFromWardrobe=false;
  });
  dialog.addEventListener('close',()=>{
    if(inMap&&openedFromWardrobe&&profile?.avatar){
      onPreview?.(normalizeAvatar(profile.avatar));
    }
    openedFromWardrobe=false;
  });

  show('google-step','Vào trường');
  dialog.showModal();
  try{
    const session=await api('session');
    onSession(session);
    if(session.signedIn){
      get('log-out').hidden=false;
      if(session.role==='admin'){
        const link=document.createElement('a');link.href='/admin';link.textContent='Mở bảng quản trị';
        get('login-note').replaceChildren(link);
        const noop=()=>{};noop.updateName=noop;noop.openWardrobe=()=>false;return noop;
      }
      guest=session.role==='guest';
      if(guest)get('my-card').textContent='Hồ sơ khách';
      await resumeProfile(session);
      const query=new URLSearchParams(location.search);
      if(query.get('login')==='ok')history.replaceState(null,'','/');
      if(guest)get('room-name').value=profile?.name??'';
      if(!guest&&!profile?.entryYear){
        const sFields=get('student-form').elements;
        for(let y=new Date().getFullYear();y>=firstSchoolYear;y--)sFields.entryYear.add(new Option(cohortCode(y)+' · '+y,y));
        sFields.name.value=profile?.name??'';
        sFields.className.value=profile?.className??'';
        show('student-form',profile?'Bổ sung khóa học':'Đăng ký học sinh');
      }else if(profile.avatar){
        showCard();
        if(query.has('kicked')){
          get('join-error').textContent='Quản trị viên đã mời bạn ra khỏi trường. Bạn có thể vào lại sau một phút.';
          history.replaceState(null,'','/');
        }else if(query.get('login')==='ok'&&(!guest||profile.name)){
          const submit=enterForm.querySelector('button');submit.disabled=true;
          submit.textContent='Đang vào trường…';
          try{await enter();}catch(error){get('join-error').textContent=error.message;}
          finally{submit.disabled=false;submit.textContent='Vào trường';}
        }
      }else showAvatar();
      // Hình của bước này hiện xong thì cho dựng trường dần ở phía sau
      if(!inMap)void Promise.race([shown,new Promise(next=>setTimeout(next,3000))]).then(()=>{if(!inMap)onReady?.(normalizeAvatar(profile?.avatar??values()));});
    }else{
      get('google-login').hidden=!session.google;
      get('guest-login').hidden=!session.google;
      const loginResult=new URLSearchParams(location.search).get('login');
      if(loginResult)history.replaceState(null,'','/');
      get('login-note').textContent=loginResult==='failed'?'Đăng nhập Google chưa hoàn tất. Thử lại nhé.':
        !session.google?'Đăng nhập Google đang chờ cấu hình.':'';
    }
  }catch(error){
    const note=get('login-note');
    const retry=document.createElement('button');retry.type='button';retry.textContent='Thử lại';retry.onclick=()=>location.reload();
    note.replaceChildren(error.message,' ',retry);
  }

  const updateName=name=>{
    if(!profile)return;
    profile={...profile,name};
    if(guest)get('room-name').value=name;
    rememberProfile();
  };
  updateName.updateName=updateName;
  updateName.openWardrobe=openWardrobe;
  return updateName;
}
