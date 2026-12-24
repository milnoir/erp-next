/* The common and product layers use the same builder as destination/edition overrides. */
(() => {
  'use strict';
  const scopes=[['common','Global','layer-group'],['group_trip','Voyages','people-group'],['activities','Activités','person-hiking'],['youvip','YouVIP','crown'],['teambuilding','Business','building'],['product','Produits','basket-shopping']];
  function mount(host,options={}){
    host.classList.add('booking-forms-page');host.innerHTML='<div class="booking-forms-tabs page-toolbar">'+window.TriplanSegments.html('Formulaires de réservation',scopes.map(([key,label])=>[key,label]),'common')+'</div><div class="booking-forms-editor"></div>';
    const tabs=host.querySelector('.booking-forms-tabs'),target=host.querySelector('.booking-forms-editor'),release=window.TriplanSegments.mount(tabs);
    let current='common',editor,changing=false;
    const select=value=>{current=value;editor=window.CrmBookingFormBuilder.mount(target,{scope:value==='common'?'global':'product',productType:value},options);window.TriplanSegments.sync(tabs.querySelector('.crm-segments'),value);};
    const change=async event=>{const value=event.detail.value;if(value===current||changing)return;changing=true;window.TriplanSegments.sync(tabs.querySelector('.crm-segments'),current);try{if(await editor.canClose()){editor.destroy();select(value);}}finally{changing=false;}};
    tabs.addEventListener('segmentchange',change);select(current);
    return {dirty:()=>editor.dirty(),destroy(){editor.destroy();release();tabs.removeEventListener('segmentchange',change);}};
  }
  window.CrmBookingFormsPage={mount};
})();
