/* Shared workshop motion and loading primitives. No data transport or artificial delay. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  window.PrototypeMotion=window.TriplanUiMotion;
  const {enabled,animate}=window.TriplanUiMotion;
  const copied=new WeakMap();
  window.PrototypeCopy={async write(button,text){
    await navigator.clipboard.writeText(text);
    if(!button?.isConnected)return;
    const icon=button.querySelector('i');if(!icon)return;
    const previous=copied.get(button),original=previous?.original||{html:icon.innerHTML,classes:icon.className,label:button.getAttribute('aria-label'),title:button.title};
    clearTimeout(previous?.timer);icon.className='fa-solid fa-check';icon.textContent='';button.classList.add('is-copied');button.setAttribute('aria-label',t('Copié'));button.title=t('Copié');
    animate(icon,[{transform:'scale(.5) rotate(-20deg)',opacity:.3},{transform:'scale(1.12)',offset:.7},{transform:'none',opacity:1}],{duration:180});
    const timer=setTimeout(()=>{icon.className=original.classes;icon.innerHTML=original.html;button.classList.remove('is-copied');if(original.label===null)button.removeAttribute('aria-label');else button.setAttribute('aria-label',original.label);button.title=original.title;copied.delete(button);},1400);
    copied.set(button,{original,timer});
  }};

  // Native state and events remain authoritative; this only acknowledges user input.
  // Capture also covers checkbox handlers that stop bubbling inside shared table menus.
  document.addEventListener('input',event=>{
    const input=event.target;
    if(!input.matches?.('input[type="checkbox"]:not([role="switch"]):not(:disabled)')||!enabled())return;
    const current=getComputedStyle(input).transform;
    animate(input,[{transform:current&&current!=='none'?current:'scale(.86)'},{transform:'scale(1.04)',offset:.7},{transform:'none'}],{duration:160});
  },true);

  const bar=(width='100%',className='')=>`<span class="skeleton-bar ${className}" style="width:${width}"></span>`;
  const field=()=>`<div class="skeleton-field">${bar('35%')}${bar('100%','skeleton-control')}</div>`;
  const shapes={
    button:()=>bar('100%','skeleton-control'),
    field, dropdown:field, toggle:()=>`<div class="skeleton-line">${bar('40%')}${bar('36px','skeleton-switch')}</div>`,
    tabs:()=>`<div class="skeleton-line">${bar('34%','skeleton-control')}${bar('28%','skeleton-control')}${bar('20%','skeleton-control')}</div>`,
    header:()=>`<div class="skeleton-line">${bar('18%','skeleton-control')}${bar('45%','skeleton-control')}${bar('24%','skeleton-control')}</div>`,
    navigation:()=>Array.from({length:6},()=>bar('80%','skeleton-control')).join(''),
    lead:()=>`<div class="skeleton-line">${bar('60%')}${bar('28px','skeleton-circle')}</div>${bar('70%')}<div class="skeleton-line">${bar('35%','skeleton-control')}${bar('25%')}</div>${bar('45%')}`,
    identity:()=>`<div class="skeleton-line">${bar('44px','skeleton-circle')}<div class="skeleton-stack">${bar('60%')}${bar('40%')}</div></div><div class="skeleton-line">${bar('25%','skeleton-control')}${bar('35%','skeleton-control')}</div><div class="skeleton-grid">${field().repeat(4)}</div>`,
    form:()=>`<div class="skeleton-grid">${field().repeat(4)}</div>`,
    payments:()=>`${bar('45%')}<div class="skeleton-line">${bar('30%')}${bar('35%','skeleton-control')}</div>${bar('100%')}${bar('100%','skeleton-control')}`,
    notes:()=>`${bar('30%')}${bar('80%')}${bar('100%','skeleton-textarea')}`,
    messages:()=>Array.from({length:4},()=>`<div class="skeleton-line">${bar('28px','skeleton-circle')}<div class="skeleton-stack">${bar('80%')}${bar('55%')}</div></div>`).join(''),
    calendar:({month='2026-11-01'}={})=>{
      const start=new Date(month+'T12:00:00'),offset=(start.getDay()+6)%7,days=new Date(start.getFullYear(),start.getMonth()+1,0).getDate(),count=Math.ceil((offset+days)/7)*7;
      return `<div class="skeleton-calendar" style="--calendar-weeks:${count/7}"><div class="skeleton-calendar-weekdays">${[t('Lun.',null,'jour'),t('Mar.',null,'jour'),t('Mer.',null,'jour'),t('Jeu.',null,'jour'),t('Ven.',null,'jour'),t('Sam.',null,'jour'),t('Dim.',null,'jour')].map(day=>`<span>${day}</span>`).join('')}</div><div class="skeleton-calendar-days">${Array.from({length:count},(_,i)=>`<div class="skeleton-calendar-cell"><span class="skeleton-calendar-date">${i>=offset&&i<offset+days?i-offset+1:''}</span>${i%3===0?bar('92%','skeleton-event')+bar('76%','skeleton-event'):i%4===0?bar('88%','skeleton-event'):''}</div>`).join('')}</div></div>`;
    },
    list:()=>`<div class="skeleton-list">${Array.from({length:6},()=>`<div class="skeleton-list-row">${shapes.lead()}</div>`).join('')}</div>`,
    editionList:()=>`<div class="skeleton-list">${Array.from({length:7},()=>`<div class="skeleton-list-row"><div class="skeleton-line">${bar('62%')}${bar('24%')}</div><div class="skeleton-line">${bar('24%','skeleton-control')}${bar('22%')}</div>${bar('48%')}</div>`).join('')}</div>`,
    editionTable:()=>table(['Destination','Départ','N° édition','Confirmés','Équipe','Objectif','Prix'],10),
    workspace:()=>workspace('lead'),
    contactWorkspace:()=>workspace('contact'),
    editionWorkspace:()=>workspace('edition'),
    destinationWorkspace:()=>workspace('destination'),activityWorkspace:()=>workspace('activity'),providerWorkspace:()=>workspace('provider'),evaluationWorkspace:()=>workspace('evaluation')
  };
  function workspace(kind){
    const block=(name,shape,extra='')=>`<section class="card skeleton-workspace-card ${extra}"><h3>${t(name)}</h3>${shapes[shape]()}</section>`;
    const content=kind==='evaluation'?block('Contexte','form')+block('Notes','form')+block('Réponses','notes'):kind==='edition'?block('Réservation','form')+block('Équipe','messages')+block('Transport','payments')+block('Hébergement','payments')+block('Guides','payments')+block('Communication','messages'):kind==='contact'?block('Identité','form')+block('Vue d’ensemble','payments')+block('Réservations','messages')+block('Notes','notes'):kind==='destination'?block('Identité','form')+block('Tarifs','form')+block('Programme','notes')+block('Réservation','form'):kind==='provider'?block('Informations générales','form')+block('Applicabilité','form')+block('Tarifs et facturation','payments')+block('Contacts liés','notes'):kind==='activity'?block('Identité','form')+block('Tarification','form')+block('Options','payments')+block('Contenu','notes'): `<div class="skeleton-workspace-primary">${block('Réservation','form')}${block('Paiements','payments')}${block('Notes','notes')}</div>${block('Messages','messages','skeleton-workspace-messages')}`;
    return `<div class="skeleton-workspace"><section class="card skeleton-workspace-card">${shapes.identity()}</section><div class="skeleton-workspace-grid">${content}</div></div>`;
  }
  const pending=new WeakMap();
  function show(target,kind='form',options={}) {
    pending.get(target)?.();
    const oldBusy=target.getAttribute('aria-busy'), oldInert=target.inert;
    const status=document.createElement('span');status.className='sr-only';status.setAttribute('role','status');status.textContent=t('Chargement…');
    target.setAttribute('aria-busy','true');target.inert=true;
    let overlay;
    if(kind==='table') {
      // Preserve the real header, widths, pinning and scroll position. Only body cells mask.
      target.classList.add('skeleton-table');target.after(status);
    } else {
      target.classList.add('skeleton-host');
      overlay=document.createElement('div');overlay.className='skeleton-overlay';overlay.setAttribute('aria-hidden','true');overlay.innerHTML=shapes[kind]?.(options)||shapes.form();
      target.append(overlay);target.after(status);
    }
    const clear=()=>{
      if(pending.get(target)!==clear)return;
      overlay?.remove();status.remove();target.classList.remove('skeleton-host','skeleton-table');
      if(oldBusy===null)target.removeAttribute('aria-busy');else target.setAttribute('aria-busy',oldBusy);
      target.inert=oldInert;pending.delete(target);
    };
    pending.set(target,clear);return clear;
  }
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function table(labels,rowCount=10) {
    return `<table class="skeleton-table initial-table" aria-busy="true" aria-label="${escape(t('Chargement du tableau'))}"><thead><tr>${labels.map(label=>`<th>${escape(t(label))}</th>`).join('')}</tr></thead><tbody aria-hidden="true">${Array.from({length:rowCount},()=>`<tr>${labels.map(()=>'<td><span>'+escape(t('Chargement'))+'</span></td>').join('')}</tr>`).join('')}</tbody></table><span class="sr-only" role="status">${escape(t('Chargement du tableau…'))}</span>`;
  }
  window.PrototypeSkeleton={show,table,shapes};
})();
