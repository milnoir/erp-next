/* Shared segmented control: one selected button, sliding indicator, arrow-key navigation. */
(() => {
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function html(label,items,value,{name='',className='',attribute='',controlled=false}={}){
    return `<div class="crm-segments ${className}" role="group" ${controlled?'data-segment-controlled':''} aria-label="${esc(label)}"><span class="crm-segment-indicator" aria-hidden="true"></span>${name?`<input type="hidden" name="${esc(name)}" value="${esc(value)}">`:''}${items.map(([key,text,icon])=>`<button type="button" data-segment-value="${esc(key)}" ${attribute?`${attribute}="${esc(key)}"`:''} aria-pressed="${key===value}" tabindex="${key===value?0:-1}" ${icon?`aria-label="${esc(text)}" title="${esc(text)}"`:''}>${icon?`<i class="fa-solid fa-${icon}" aria-hidden="true"></i>`:esc(text)}</button>`).join('')}</div>`;
  }
  function sync(group,value){
    if(value!==undefined)group.querySelectorAll('[data-segment-value]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.segmentValue===value)));
    const selected=group.querySelector('[aria-pressed=true]'),indicator=group.querySelector('.crm-segment-indicator');if(!selected||!indicator)return;
    group.querySelectorAll('[data-segment-value]').forEach(b=>b.tabIndex=b===selected?0:-1);
    const hidden=group.querySelector('input');if(hidden)hidden.value=selected.dataset.segmentValue;
    indicator.style.width=selected.offsetWidth+'px';indicator.style.height=selected.offsetHeight+'px';indicator.style.transform=`translateX(${selected.offsetLeft-2}px)`;
  }
  function mount(root){const groups=[...(root.matches?.('.crm-segments')?[root]:[]),...root.querySelectorAll('.crm-segments')];const observer=window.ResizeObserver?new ResizeObserver(entries=>entries.forEach(({target})=>sync(target))):null;groups.forEach(group=>{sync(group);observer?.observe(group);});return()=>observer?.disconnect();}
  document.addEventListener('click',event=>{const button=event.target.closest?.('.crm-segments [data-segment-value]');if(!button||button.disabled)return;const group=button.closest('.crm-segments'),previous=group.querySelector('[aria-pressed=true]')?.dataset.segmentValue;if(group.hasAttribute('data-segment-controlled'))return;sync(group,button.dataset.segmentValue);if(previous!==button.dataset.segmentValue)group.dispatchEvent(new CustomEvent('segmentchange',{bubbles:true,detail:{value:button.dataset.segmentValue,name:group.querySelector('input')?.name}}));},true);
  document.addEventListener('keydown',event=>{const button=event.target.closest?.('.crm-segments [data-segment-value]');if(!button||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const buttons=[...button.closest('.crm-segments').querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(button),index=event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;buttons[index]?.focus();buttons[index]?.click();});
  window.CrmNextUiSegments={html,sync,mount};
})();
