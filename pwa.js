(() => {
  'use strict';
  let installPrompt;
  const standalone=()=>window.matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
  function syncButton(){for(const id of ['btn-install-crm','btn-manager-install-crm']){const btn=document.getElementById(id);if(btn)btn.hidden=standalone();}}
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;syncButton();});
  window.addEventListener('appinstalled',()=>{installPrompt=null;syncButton();});
  window.addEventListener('load',()=>{
    if('serviceWorker' in navigator&&window.isSecureContext){navigator.serviceWorker.register('/service-worker.js',{scope:'/'}).catch(()=>{});}
    syncButton();
    const install=async()=>{
      if(standalone())return;
      if(installPrompt){const prompt=installPrompt;installPrompt=null;try{await prompt.prompt();await prompt.userChoice;}catch{}syncButton();return;}
      if(/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1){
        alert(L.text('В Safari нажмите «Поделиться» (квадрат со стрелкой вверх) → «На экран Домой» → «Добавить».'));
      }else alert(L.text('Откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран».'));
    };
    for(const id of ['btn-install-crm','btn-manager-install-crm']){const btn=document.getElementById(id);if(btn)btn.onclick=install;}
  });
})();
