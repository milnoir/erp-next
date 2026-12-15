/* One accessible device selector for public previews and media framing. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const modes=Object.freeze({desktop:{label:t('Desktop'),width:1024,icon:'desktop'},tablet:{label:t('Tablette'),width:768,icon:'tablet-screen-button'},mobile:{label:t('Mobile'),width:375,icon:'mobile-screen-button'}});
  const valid=value=>Object.hasOwn(modes,value)?value:'desktop';
  function html({value='desktop',label=t('Format de l’aperçu')}={}){
    return window.CrmNextUiSegments.html(label,Object.entries(modes).map(([key,mode])=>[key,mode.label,mode.icon]),valid(value),{className:'crm-device-preview'});
  }
  function mount(host,{value='desktop',onChange}={}){
    const group=host.matches?.('.crm-device-preview')?host:host.querySelector('.crm-device-preview');
    if(!group)return {sync(){},destroy(){}};
    let selected=valid(value);const release=window.CrmNextUiSegments.mount(group);
    const sync=next=>{selected=valid(next);window.CrmNextUiSegments.sync(group,selected);};
    const change=event=>{if(event.target!==group||!Object.hasOwn(modes,event.detail?.value))return;selected=event.detail.value;onChange?.(selected,modes[selected]);};
    group.addEventListener('segmentchange',change);sync(selected);
    return {sync,destroy(){group.removeEventListener('segmentchange',change);release();}};
  }
  window.CrmDevicePreview={modes,html,mount};
})();
