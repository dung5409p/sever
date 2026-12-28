const installButton=document.getElementById('install-game');
let deferredPrompt;
addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();deferredPrompt=event;installButton.hidden=false;
});
installButton.onclick=async()=>{
  if(!deferredPrompt)return;
  const prompt=deferredPrompt;deferredPrompt=null;installButton.hidden=true;
  await prompt.prompt();
};
addEventListener('appinstalled',()=>{installButton.hidden=true;deferredPrompt=null;});
if('serviceWorker' in navigator && isSecureContext){
  addEventListener('load',()=>{
    navigator.serviceWorker.register('/sw.js').catch(error=>console.warn('PWA',error));
  });
}
