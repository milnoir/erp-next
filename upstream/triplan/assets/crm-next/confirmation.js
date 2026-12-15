/* One confirmation surface for workspace, nested wizard and legacy domain adapters. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const node=(tag,text,className)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(className)el.className=className;return el;};
  function open(value,message){
    const spec=typeof value==='string'?{title:value,message}:value||{};
    if(spec.signal?.aborted||document.querySelector('dialog.crm-confirm[open]'))return Promise.resolve(false);
    const options={cancelLabel:t('Annuler'),confirmLabel:t('Confirmer'),...spec};
    if(spec.details?.length){
      const content=node('div',null,'crm-confirm__content');
      if(spec.content instanceof HTMLElement)content.append(spec.content);
      const rows=node('dl',null,'crm-confirm__details');
      for(const row of spec.details){const item=node('div');item.append(node('dt',row.label),node('dd',row.value));rows.append(item);}
      content.append(rows);options.content=content;
    }
    const before=new Set(document.querySelectorAll('.crm-confirm'));
    const result=window.CrmNextConfirm.ask(options);
    const dialog=[...document.querySelectorAll('.crm-confirm')].find(el=>!before.has(el));
    const abort=()=>dialog?.close();
    spec.signal?.addEventListener('abort',abort,{once:true});
    if(spec.signal?.aborted)abort();
    return result.finally(()=>spec.signal?.removeEventListener('abort',abort));
  }
  window.CrmConfirm={open};
})();
