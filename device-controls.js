'use strict';
(() => {
  const drawer=document.querySelector('#quick-controls-dialog');
  const banner=document.querySelector('.top-banner');
  const trigger=document.querySelector('#quick-controls-open');
  const settings=document.querySelector('#device-settings-dialog');
  const content=document.querySelector('#device-settings-content');
  let pull=null,returnFocus=null,brightness=100,cameraStream=null,photoUrl=null,inlineTarget=null;

  // The Android shell may supply this adapter. The browser never simulates an OS toggle.
  const deviceHost=()=>window.RESTRODevice;
  function openQuickControls(){
    if(document.querySelector('dialog[open]'))return;
    returnFocus=document.activeElement;
    drawer.showModal();
    updateConnectionStatus();
    window.RestroNotifications?.refresh();
  }
  trigger.addEventListener('click',openQuickControls);
  document.querySelector('.quick-drawer-handle').addEventListener('click',()=>drawer.close());
  drawer.addEventListener('close',()=>{if(!document.querySelector('dialog[open]'))returnFocus?.focus({preventScroll:true});});

  // Capture only pulls beginning in the top banner, leaving More Apps gestures untouched.
  banner.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.target.closest('button,input,a')||document.querySelector('dialog[open]'))return;
    pull={id:event.pointerId,x:event.clientX,y:event.clientY,direction:'down',surface:banner};
    banner.setPointerCapture(event.pointerId);
  });
  function beginClose(event){
    if(event.button!==0||event.target.closest('button:not(.quick-drawer-handle)'))return;
    pull={id:event.pointerId,x:event.clientX,y:event.clientY,direction:'up',surface:event.currentTarget};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  document.querySelector('.quick-drawer-heading').addEventListener('pointerdown',beginClose);
  document.querySelector('.quick-drawer-handle').addEventListener('pointerdown',beginClose);
  document.addEventListener('pointerup',event=>{
    if(!pull||event.pointerId!==pull.id)return;
    const dx=event.clientX-pull.x,dy=event.clientY-pull.y;
    const direction=pull.direction;pull=null;
    if(Math.abs(dy)<36||Math.abs(dy)<Math.abs(dx)*1.2)return;
    if(direction==='down'&&dy>0)openQuickControls();
    if(direction==='up'&&dy<0)drawer.close();
  });
  document.addEventListener('pointercancel',()=>{pull=null;});
  drawer.addEventListener('click',event=>{
    if(event.target!==drawer)return;
    const rect=drawer.getBoundingClientRect();
    if(event.clientY>rect.bottom||event.clientX<rect.left||event.clientX>rect.right)drawer.close();
  });
  function updateConnectionStatus(){
    const status=window.RestroConnectivity?.getStatus();
    document.querySelector('#quick-wifi-status').textContent=status?.preview?.wifi?(window.RestroWifi?.sampleNetwork?`${window.RestroWifi.sampleNetwork} (sample)`:'Visual preview'):status?.wifi.connected?(status.wifi.internetAvailable===false?'No internet access':'Connected'):'Network settings';
    document.querySelector('#quick-bluetooth-status').textContent=window.RestroBluetooth?.connectedCount?`${window.RestroBluetooth.connectedCount} connected`:'Connections';
    const summary=document.querySelector('#wifi-internet-status');if(summary)summary.textContent=status?.internetAvailable?'Internet available':'No internet connection';
  }
  window.addEventListener('online',updateConnectionStatus);
  window.addEventListener('offline',updateConnectionStatus);
  window.addEventListener('restro:connectivity-changed',updateConnectionStatus);
  window.addEventListener('restro:bluetooth-changed',updateConnectionStatus);
  function section(markup){content.innerHTML=`<div class="device-section">${markup}</div>`;return content.firstElementChild;}
  function showSettings(title,markup){
    // Settings renders the same panels in place instead of opening a dialog.
    if(inlineTarget){inlineTarget.innerHTML=`<div class="device-section">${markup}</div>`;return inlineTarget.firstElementChild;}
    drawer.close();
    document.querySelector('#device-settings-title').textContent=title;
    const node=section(markup);settings.showModal();return node;
  }
  async function hostSettings(kind,feedback){
    try{
      if(typeof deviceHost()?.openSettings!=='function')throw new Error('Open these controls on your RESTRO Android device.');
      const result=await deviceHost().openSettings(kind);
      if(result===false)throw new Error('Device settings could not be opened. Please try again.');
      feedback.textContent='Device settings opened.';
    }catch(error){feedback.textContent=error.message||'Unable to open device settings.';}
  }
  function networkSettings(){
    const section=showSettings('Wi-Fi','<div class="wifi-panel"></div>');
    window.RestroWifi?.mount(section.querySelector('.wifi-panel'));
  }
  function bluetoothSettings(){
    const section=showSettings('Bluetooth','<div class="bt-panel"></div>');
    window.RestroBluetooth?.mount(section.querySelector('.bt-panel'));
  }
  const brightnessRange=document.querySelector('#quick-brightness-range');
  function setBrightness(value){
    brightness=Math.max(20,Math.min(100,Number(value)||100));
    const dimmer=document.querySelector('#screen-dimmer'),opacity=String((100-brightness)/125);
    dimmer.style.opacity=opacity;
    document.querySelector('#quick-brightness-value').textContent=`${brightness}%`;
    document.querySelector('#quick-brightness-status').textContent=`${brightness}%`;
    brightnessRange.value=String(brightness);
    window.dispatchEvent(new CustomEvent('restro:brightness-changed',{detail:{brightness}}));
    if(typeof deviceHost()?.setBrightness==='function'){
      try{Promise.resolve(deviceHost().setBrightness(brightness)).then(()=>{dimmer.style.opacity='0';}).catch(()=>{});}catch{}
    }
  }
  brightnessRange.addEventListener('input',event=>setBrightness(event.target.value));
  window.RestroDeviceControls=Object.freeze({
    renderInto(kind,container){
      const panel={wifi:networkSettings,bluetooth:bluetoothSettings}[kind];
      if(!panel||!container)return;
      inlineTarget=container;try{panel();}finally{inlineTarget=null;}
    },
    setBrightness,
    get brightness(){return brightness;}
  });

  const camera=document.querySelector('#camera-dialog');
  const video=document.querySelector('#camera-video'),photo=document.querySelector('#camera-photo'),message=document.querySelector('#camera-message');
  function stopCamera(){cameraStream?.getTracks().forEach(track=>track.stop());cameraStream=null;video.srcObject=null;}
  function resetPhoto(){if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=null;photo.hidden=true;photo.removeAttribute('src');document.querySelector('#camera-save').hidden=true;document.querySelector('#camera-retake').hidden=true;}
  async function startCamera(){
    message.hidden=false;message.textContent='Opening camera…';resetPhoto();stopCamera();
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera is not available in this preview. Open RESTRO on a supported device to take photos.');
      cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(!camera.open){stopCamera();return;}
      video.srcObject=cameraStream;await video.play();video.hidden=false;message.hidden=true;
      document.querySelector('#camera-start').hidden=true;document.querySelector('#camera-capture').hidden=false;
    }catch(error){stopCamera();video.hidden=true;message.textContent=error.name==='NotAllowedError'?'Camera access is off. Allow access in your device settings, then try again.':error.message||'Unable to open the camera.';document.querySelector('#camera-start').hidden=false;document.querySelector('#camera-capture').hidden=true;}
  }
  function openCamera(){drawer.close();resetPhoto();video.hidden=true;message.hidden=false;message.textContent='Open the camera to take a photo.';document.querySelector('#camera-start').hidden=false;document.querySelector('#camera-capture').hidden=true;camera.showModal();startCamera();}
  document.querySelector('#camera-start').addEventListener('click',startCamera);
  document.querySelector('#camera-retake').addEventListener('click',startCamera);
  document.querySelector('#camera-capture').addEventListener('click',()=>{
    if(!video.videoWidth)return;
    const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d').drawImage(video,0,0);
    canvas.toBlob(blob=>{
      if(!blob||!camera.open)return;
      resetPhoto();photoUrl=URL.createObjectURL(blob);photo.src=photoUrl;photo.hidden=false;video.hidden=true;stopCamera();
      document.querySelector('#camera-capture').hidden=true;document.querySelector('#camera-retake').hidden=false;
      const save=document.querySelector('#camera-save');save.href=photoUrl;save.hidden=false;
    },'image/jpeg',.95);
  });
  camera.addEventListener('close',()=>{stopCamera();resetPhoto();});

  drawer.querySelectorAll('[data-control]').forEach(button=>button.addEventListener('click',()=>{
    switch(button.dataset.control){
      case 'wifi':networkSettings();break;
      case 'bluetooth':bluetoothSettings();break;
      case 'camera':openCamera();break;
      case 'brightness':brightnessRange.focus();break;
      case 'calculator':drawer.close();window.RestroCalculator?.open();break;   // (the Calculator app, Update Pack 12)
      case 'settings':drawer.close();openSettings();break;
    }
  }));
})();
