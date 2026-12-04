/* Sandboxed public field preview. Only the parent applies presentation behavior. */
(() => {
  'use strict';
  const modes=window.CrmDevicePreview.modes;
  function controls(){
    return '<div class="destination-preview-controls"><div data-destination-preview-travelers>'+window.TriplanSegments.html('Voyageur affiché',[['primary','Principal'],['secondary','Secondaire']],'primary')+'</div><div data-destination-preview-modes>'+window.CrmDevicePreview.html()+'</div></div>';
  }
  // Same row-packing calculation as the public applyFlexibleReservationLayout.
  // Do not import its booking controller into this document.
  function layout(frame,initialTraveler='primary'){
    let queued=0,disposed=false,content=null,contentRoot=null,traveler=initialTraveler;
    const percent=(value,fallback)=>{const number=parseFloat(String(value||'').replace('%','').trim());return Number.isFinite(number)&&number>0?Math.max(5,Math.min(100,number)):fallback;};
    function pack(){
      queued=0;if(disposed||!frame.isConnected)return;
      let view,document;try{view=frame.contentWindow;document=frame.contentDocument;}catch{return;}
      if(!view||!document)return;
      const mobile=view.matchMedia?view.matchMedia('(max-width: 767px)').matches:frame.clientWidth<=767;
      for(const panel of document.querySelectorAll('[data-tp-reservation-panel]')){
        if(panel.hidden||panel.closest('.tp-destination-reservation__form-card')?.hidden)continue;
        const styles=view.getComputedStyle(panel),parsedGap=parseFloat(styles.columnGap||styles.gap||'0'),gap=Number.isFinite(parsedGap)?parsedGap:0;
        let row=[],total=0;
        const flush=()=>{
          if(!row.length)return;
          const remaining=Math.max(0,100-total);if(remaining>.5)row[row.length-1].width=Math.min(100,row[row.length-1].width+remaining);
          const gapWidth=Math.max(0,gap*(row.length-1));
          for(const {element,width} of row){element.style.setProperty('--tp-field-flow-width',width+'%');element.style.setProperty('--tp-field-gap-offset',(gapWidth*(width/100))+'px');}
          row=[];total=0;
        };
        for(const element of panel.querySelectorAll('[data-tp-reservation-field-wrap]')){
          if(element.hidden){element.style.removeProperty('--tp-field-flow-width');element.style.removeProperty('--tp-field-gap-offset');continue;}
          const fieldStyle=view.getComputedStyle(element),rawDesktop=fieldStyle.getPropertyValue('--tp-field-desktop-width').trim(),rawMobile=fieldStyle.getPropertyValue('--tp-field-mobile-width').trim();
          const desktop=percent(rawDesktop,element.matches('.tp-destination-reservation__field--wide,.tp-destination-reservation__field--full')?100:50),width=mobile?percent(rawMobile,rawDesktop!==''?desktop:100):desktop;
          if(row.length&&total+width>100.5)flush();row.push({element,width});total+=width;if(total>=99.5)flush();
        }flush();
      }
      // Public body min-height/padding can depend on this iframe's viewport.
      // Measure only the intrinsic form root, never either viewport-sized ancestor.
      const root=document.querySelector('[data-tp-reservation-preview]'),height=Math.ceil(root?.getBoundingClientRect().height||0);
      if(height>0&&frame.style.height!==height+'px')frame.style.height=height+'px';
    }
    function schedule(){if(!disposed&&!queued)queued=window.requestAnimationFrame(pack);}
    function showTraveler(value){
      traveler=value==='secondary'?'secondary':'primary';
      content?.querySelectorAll('[data-tp-reservation-panel]').forEach((panel,index)=>{
        const container=panel.closest('.tp-destination-reservation__form-card')||panel;
        container.hidden=index!==(traveler==='secondary'?1:0);
      });schedule();
    }
    function conditionVisible(panel,rule){
      if(!rule||rule.source!=='field')return true;
      const fields=[...panel.querySelectorAll('[data-tp-reservation-field]')].filter(field=>field.dataset.tpReservationField===rule.target&&!field.matches(':disabled')&&!field.closest('[data-tp-condition-rule][hidden],[data-tp-condition][hidden],[data-tp-secondary-hidden-active="1"]'));
      if(!fields.length)return false;
      const radios=fields.filter(field=>field.type==='radio'),checkboxes=fields.filter(field=>field.type==='checkbox');
      const value=radios.length?String(radios.find(field=>field.checked)?.value??'').trim():checkboxes.length?checkboxes.filter(field=>field.checked).map(field=>String(field.value).trim()).filter(Boolean).join(','):String(fields[0]?.value??'').trim();if(!value&&!['empty','is_false'].includes(rule.operator))return false;
      const actual=value.toLowerCase(),expected=String(rule.value??'').trim().toLowerCase();
      switch(rule.operator){case 'not_equals':return actual!==expected;case 'contains':return actual.includes(expected);case 'not_contains':return !actual.includes(expected);case 'filled':return value!=='';case 'empty':return value==='';case 'is_true':return ['1','true','oui','yes'].includes(actual);case 'is_false':return ['','0','false','non','no'].includes(actual);default:return actual===expected;}
    }
    function conditional(panel){
      for(const container of panel.querySelectorAll('[data-tp-condition-rule]')){
        let rule;try{rule=JSON.parse(container.dataset.tpConditionRule);}catch{continue;}
        container.hidden=!conditionVisible(panel,rule);
      }
    }
    function update(event){const panel=event.target.closest?.('[data-tp-reservation-panel]');if(panel)conditional(panel);schedule();}
    function preventSubmit(event){event.preventDefault();}
    function escape(event){
      if(event.key!=='Escape'||event.defaultPrevented)return;
      // Iframe events do not bubble to the shared workspace fullscreen handler.
      const forwarded=new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true});
      if(!frame.dispatchEvent(forwarded)){event.preventDefault();event.stopPropagation();}
    }
    function releaseContent(){if(content){content.removeEventListener('input',update);content.removeEventListener('change',update);content.removeEventListener('submit',preventSubmit,true);content.removeEventListener('keydown',escape);if(contentRoot)observer?.unobserve?.(contentRoot);contentRoot=null;content=null;}}
    function loaded(){
      if(disposed)return;releaseContent();
      try{content=frame.contentDocument;}catch{return;}if(!content)return;
      content.querySelectorAll('[data-tp-reservation-panel]').forEach((panel,index)=>{
        panel.querySelectorAll('[data-tp-reservation-field]').forEach(field=>{field.name='preview['+index+']['+field.dataset.tpReservationField+']';});
        conditional(panel);
      });
      showTraveler(traveler);
      content.addEventListener('input',update);content.addEventListener('change',update);content.addEventListener('submit',preventSubmit,true);content.addEventListener('keydown',escape);
      contentRoot=content.querySelector('[data-tp-reservation-preview]');if(contentRoot)observer?.observe(contentRoot);
      schedule();
    }
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
    observer?.observe(frame);if(!observer)window.addEventListener('resize',schedule);
    frame.addEventListener('load',loaded);
    return {schedule,showTraveler,destroy(){disposed=true;releaseContent();frame.removeEventListener('load',loaded);observer?.disconnect();window.removeEventListener('resize',schedule);if(queued)window.cancelAnimationFrame(queued);}};
  }
  function mount(host,initial,{data=window.TriplanNextDestinations}={}){
    let record=initial,mode='desktop',traveler='primary',target=null,key=null,task=null,frame=null,frameLayout=null,disposed=false,failed=false,deviceControl=null,segmentHost=null,travelerHost=null,releaseTraveler=null;
    const controller=new AbortController();
    const fingerprint=value=>JSON.stringify(['id','name','form','departures','customOptions','classifications'].map(name=>value[name]??null));
    function syncControls(){
      const next=host.querySelector('[data-destination-preview-modes]');
      if(next!==segmentHost){deviceControl?.destroy();segmentHost=next;deviceControl=next?window.CrmDevicePreview.mount(next,{value:mode,onChange:value=>{mode=value;applyMode();}}):null;}
      deviceControl?.sync(mode);
      const nextTraveler=host.querySelector('[data-destination-preview-travelers]');
      if(nextTraveler!==travelerHost){releaseTraveler?.();travelerHost=nextTraveler;releaseTraveler=nextTraveler?window.TriplanSegments.mount(nextTraveler):null;}
      if(nextTraveler)window.TriplanSegments.sync(nextTraveler.querySelector('.crm-segments'),traveler);
    }
    function applyMode(){
      syncControls();if(!frame)return;
      frame.style.width=modes[mode].width+'px';frame.dataset.previewMode=mode;
      frame.title='Formulaire public — '+modes[mode].label+' ('+modes[mode].width+' px) — voyageur '+(traveler==='secondary'?'secondaire':'principal');
      frame.parentElement?.setAttribute('aria-label','Aperçu '+modes[mode].label+', largeur '+modes[mode].width+' pixels. Défilement horizontal et vertical disponible.');
      frameLayout?.showTraveler(traveler);
    }
    function reset(){frameLayout?.destroy();frameLayout=null;frame=null;task=null;failed=false;}
    async function load(){
      if(disposed||!target?.isConnected||!data?.preview||frame||failed)return;
      const requestedKey=key,requestedTarget=target,id=record.id,request=task||=(Promise.resolve().then(()=>data.preview(id)));
      const current=()=>!disposed&&requestedTarget===target&&target.isConnected&&requestedKey===key&&task===request;
      try{
        const response=await request;if(!current()||frame)return;
        if(typeof response.html!=='string')throw Error('Aperçu indisponible.');
        frame=document.createElement('iframe');frame.className='destination-booking-preview';frame.setAttribute('sandbox','allow-same-origin');
        const viewport=document.createElement('div');viewport.className='destination-preview-viewport';viewport.tabIndex=0;viewport.setAttribute('role','region');
        frameLayout=layout(frame,traveler);frame.srcdoc=response.html;viewport.append(frame);target.replaceChildren(viewport);applyMode();
      }catch(error){
        if(!current())return;failed=true;task=null;target.replaceChildren();
        const message=document.createElement('p');message.className='destination-preview-error';message.setAttribute('role','alert');message.textContent=error.message||'Aperçu indisponible.';
        const retry=document.createElement('button');retry.className='button compact';retry.type='button';retry.textContent='Réessayer';retry.addEventListener('click',()=>{failed=false;void load();},{signal:controller.signal});target.append(message,retry);
      }
    }
    function sync(next=record){
      if(disposed)return;record=next;const nextTarget=host.querySelector('[data-destination-preview]'),nextKey=fingerprint(record);
      if(nextTarget!==target||nextKey!==key){reset();target=nextTarget;key=nextKey;if(target)target.innerHTML='<div class="destination-editor-loading" role="status">Chargement de l’aperçu…</div>';}
      syncControls();void load();
    }
    host.addEventListener('segmentchange',event=>{if(!event.target.closest('[data-destination-preview-travelers]')||!['primary','secondary'].includes(event.detail?.value))return;traveler=event.detail.value;applyMode();},{signal:controller.signal});
    sync();
    return {sync,resume(){sync();frameLayout?.schedule();},destroy(){disposed=true;reset();deviceControl?.destroy();releaseTraveler?.();controller.abort();}};
  }
  window.TriplanDestinationPreview={controls,mount};
})();
