import {cohortCode,firstSchoolYear} from '/school.js';

export const avatarDefaults={gender:'male',uniform:'shirt',hair:'short',skin:'light',hairColor:'dark'};
export const skinTones={light:'#ffd9c3',warm:'#d8996f',deep:'#9b614a'};
export const hairTones={dark:'#3b2f2f',brown:'#674634',black:'#252635'};
export const uniformAccents={shirt:'#e9eaf2',jacket:'#7a1f35',sport:'#0a63b7'};

function drawPortrait(canvas,avatar){
  const g=canvas.getContext('2d');
  g.clearRect(0,0,48,64);
  const {gender,uniform,hair,skin,hairColor}=avatar;
  const female=gender==='female';
  const skinColor=skinTones[skin],hairTone=hairTones[hairColor],accent=uniformAccents[uniform];
  const rect=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x,y,w,h);};
  const dark='#23283e', white='#f2f4f7', shade='#a5aabf', navy='#242c45';
  rect('#263551',9,60,30,2);
  if(hair==='long'){
    rect(dark,9,15,31,19);rect(hairTone,11,16,27,16);rect('#ffffff19',11,19,2,10);
    rect(dark,10,32,7,4);rect(dark,31,32,8,4);
  }else if(hair==='pony'){
    rect(dark,31,10,10,12);rect(dark,34,20,8,12);rect(hairTone,33,11,6,11);rect(hairTone,35,21,5,10);
    rect('#ffffff20',38,19,1,9);rect(female?'#eaa379':'#527797',34,11,3,3);
  }
  const pants=uniform==='sport'?'#274374':'#222d4b';
  rect(dark,14,40,21,19);rect(pants,15,40,18,17);rect('#394763',17,43,4,12);rect('#394763',27,43,4,12);
  if(uniform==='sport'){rect('#5b8ac0',15,43,1,13);rect('#5b8ac0',32,43,1,13);}
  rect(shade,14,56,9,4);rect(shade,26,56,9,4);rect(white,14,57,8,2);rect(white,27,57,8,2);
  rect('#17243a',23,45,2,12);
  rect(dark,12,26,25,18);rect(white,15,27,19,16);rect(shade,16,40,17,2);
  rect(dark,10,27,6,14);rect(dark,33,27,6,14);
  rect(uniform==='sport'?accent:white,11,28,4,10);rect(uniform==='sport'?accent:white,34,28,4,10);
  rect(skinColor,11,38,4,4);rect(skinColor,34,38,4,4);
  if(uniform==='jacket'){
    rect(accent,12,28,2,10);rect(accent,35,28,2,10);rect(accent,23,27,2,16);
    rect(accent,17,36,2,4);rect(accent,30,36,2,4);rect(accent,15,41,19,2);
  }else{
    rect(uniform==='sport'?accent:shade,19,27,5,3);rect(uniform==='sport'?accent:shade,25,27,5,3);
    rect(shade,23,30,1,10);
  }
  rect('#1d5e9f',28,32,4,3);rect('#a73542',29,33,2,1);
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
}

export async function setupStudent({get,api,onEnter,onSession}){
  let profile=null, guest=false, backupKey='', backup={};
  const dialog=get('join'), avatarForm=get('avatar-form'), enterForm=get('enter-form');
  let inMap=false;
  const fields=['gender','uniform','hair','skin','hairColor'];
  const defaultHair={male:'short',female:'pony'};
  let previewGender='male';
  const tones={skin:skinTones,hairColor:hairTones};
  for(const key of fields){
    const select=avatarForm.elements[key], label=select.parentElement;
    const group=document.createElement('fieldset'), legend=document.createElement('legend'), choices=document.createElement('div');
    legend.textContent=label.firstChild.textContent;
    choices.className='avatar-choices';
    for(const option of select.options){
      const choice=document.createElement('label'), radio=document.createElement('input'), caption=document.createElement('span');
      radio.type='radio';radio.name=key;radio.value=option.value;
      const color=tones[key]?.[option.value];
      if(color){
        const swatch=document.createElement('i');
        swatch.style.backgroundColor=color;swatch.setAttribute('aria-hidden','true');
        caption.append(swatch);
      }
      caption.append(option.textContent);choice.append(radio,caption);choices.append(choice);
    }
    group.append(legend,choices);label.replaceWith(group);
  }
  const values=()=>Object.fromEntries(new FormData(avatarForm));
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
  function showAvatar(){
    const look={...avatarDefaults,...profile.avatar};
    previewGender=look.gender;
    for(const key of fields)avatarForm.elements[key].value=look[key];
    drawPortrait(get('avatar-preview'),values());
    show('avatar-form',profile.avatar?'Chỉnh diện mạo':'Tạo nhân vật');
    get('avatar-back').hidden=!profile.avatar;
  }
  function showCard(){
    document.querySelector('.student-card').hidden=guest;
    get('card-meta').hidden=guest;
    get('visitor-note').hidden=!guest;
    get('guest-name').hidden=!guest;
    get('room-name').disabled=!guest;
    if(!guest){
      get('card-name').textContent=profile.name;
      get('card-class').textContent=profile.className;
      get('card-year').textContent=profile.entryYear+'–'+(profile.entryYear+3);
      get('card-cohort').textContent=cohortCode(profile.entryYear)||'—';
      drawPortrait(get('card-avatar'),profile.avatar);
    }
    show('card-step',guest?'Khách tham quan':'Thẻ học sinh của bạn');
    get('close-card').hidden=!inMap;
    enterForm.hidden=inMap;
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
    if(event.target.name==='gender'){
      const gender=event.target.value;
      if(avatarForm.elements.hair.value===defaultHair[previewGender])avatarForm.elements.hair.value=defaultHair[gender];
      previewGender=gender;
    }
    drawPortrait(get('avatar-preview'),values());
  });
  action('avatar-form',async()=>{
    profile=(await api('avatar',values())).profile;
    rememberProfile();
    if(inMap)onEnter(null,profile.avatar);
    showCard();
  });
  async function enter(details={}){
    const {identityReceipt,...player}=await api('enter',details);
    if(identityReceipt)backup.identityReceipt=identityReceipt;
    if(guest)profile={...profile,name:player.name};
    rememberProfile();
    inMap=true;get('my-card').hidden=false;
    dialog.close();
    onEnter(player);
  }
  action('enter-form',form=>enter(Object.fromEntries(new FormData(form))));
  get('avatar-back').addEventListener('click',showCard);
  get('my-card').addEventListener('click',()=>{showCard();dialog.showModal();});
  get('close-card').addEventListener('click',()=>dialog.close());
  get('edit-avatar').addEventListener('click',showAvatar);
  get('log-out').addEventListener('click',async()=>{
    try{await api('logout',{});location.replace('/');}
    catch(error){get('join-error').textContent=error.message;}
  });
  dialog.addEventListener('cancel',e=>{if(!inMap)e.preventDefault();});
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
        return;
      }
      guest=session.role==='guest';
      if(guest)get('my-card').textContent='Hồ sơ khách';
      await resumeProfile(session);
      const query=new URLSearchParams(location.search);
      if(query.get('login')==='ok')history.replaceState(null,'','/');
      if(guest)get('room-name').value=profile?.name??'';
      if(!guest&&!profile?.entryYear){
        const fields=get('student-form').elements;
        for(let y=new Date().getFullYear();y>=firstSchoolYear;y--)fields.entryYear.add(new Option(cohortCode(y)+' · '+y,y));
        fields.name.value=profile?.name??'';
        fields.className.value=profile?.className??'';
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
  return name=>{
    if(!profile)return;
    profile={...profile,name};
    if(guest)get('room-name').value=name;
    rememberProfile();
  };
}
