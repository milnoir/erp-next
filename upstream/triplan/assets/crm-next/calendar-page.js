/* Calendar module (#1116): the « Agenda » page. One FullCalendar grid (month, week or list) with the items of the
   chosen sources, the public holidays of the core engine (holidays.js) and a dialog to create, change or delete an
   event. Items of other sources open their page. Dates are wall times of the site's time zone: « Y-m-d » for all-day
   items (end exclusive), « Y-m-d\TH:i » otherwise. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const VIEWS={month:'dayGridMonth',week:'timeGridWeek',list:'listMonth'};
  const pad=value=>String(value).padStart(2,'0');
  const day=date=>date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());
  const clock=date=>pad(date.getHours())+':'+pad(date.getMinutes());
  const parse=value=>{const [date,time='00:00']=String(value).split('T'),[year,month,dayOfMonth]=date.split('-').map(Number),[hours,minutes]=time.split(':').map(Number);return new Date(year,month-1,dayOfMonth,hours,minutes);};
  const shift=(value,days)=>{const date=parse(value);date.setDate(date.getDate()+days);return day(date);};
  const requestKey=()=>window.crypto?.randomUUID?.()||('agenda-'+Date.now().toString(36)+Math.random().toString(36).slice(2,10));
  function contrast(hex){
    const full=hex.length===4?'#'+[...hex.slice(1)].map(char=>char+char).join(''):hex;
    const rgb=[1,3,5].map(offset=>parseInt(full.slice(offset,offset+2),16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#000':'#fff';
  }
  /** « 8 déc. 2026 », « 8 déc. 2026, 14:00 → 15:00 », « 8 déc. → 10 déc. 2026 »: an item's period, end exclusive for all-day items. */
  function period(item){
    const intl=window.CrmNextI18n.intl,dateText=value=>parse(value).toLocaleDateString(intl,{day:'numeric',month:'short',year:'numeric'});
    if(item.allDay){const last=item.end?shift(item.end,-1):item.start;return last===item.start?dateText(item.start):t('{start} → {end}',{start:dateText(item.start),end:dateText(last)});}
    const start=dateText(item.start)+', '+item.start.slice(11,16);
    if(!item.end)return start;
    return t('{start} → {end}',{start,end:item.end.slice(0,10)===item.start.slice(0,10)?item.end.slice(11,16):dateText(item.end)+', '+item.end.slice(11,16)});
  }

  function mount(host,{notify,modal,script}){
    const data=window.CrmNextCalendarData,events=new AbortController(),q=selector=>host.querySelector(selector);
    let calendar,holidays,releaseSegments,read,loading,resizeFrame,observer,destroyed=false,ready=false,lastHeartbeat=Date.now(),busy=false,draft=null;
    let sources=[],members=[],items=[],range=null,today='';
    const storageKey='crm-next-agenda:'+(window.TriplanNextConfig?.user?.id||0);
    const saved=(()=>{try{return JSON.parse(sessionStorage.getItem(storageKey)||'{}')||{};}catch{return {};}})();
    const narrow=()=>host.clientWidth<768;
    let view=Object.hasOwn(VIEWS,saved.view)?saved.view:(narrow()?'list':'month'),scope=saved.scope==='mine'?'mine':'team',hidden=new Set(Array.isArray(saved.hidden)?saved.hidden:[]),showHolidays=saved.holidays!==false,date=/^\d{4}-\d{2}-\d{2}$/.test(saved.date||'')?saved.date:null;
    const persist=()=>{try{sessionStorage.setItem(storageKey,JSON.stringify({view,scope,hidden:[...hidden],holidays:showHolidays,date}));}catch{}};
    const status=(message='')=>{const node=q('[data-agenda-status]');node.hidden=!message;node.textContent=message;};
    const sourceOf=key=>sources.find(source=>source.key===key);

    function shell(){
      host.classList.add('crm-agenda-page');
      const segments=window.PrototypeSegments;
      host.innerHTML='<div class="crm-agenda"><header class="crm-agenda-toolbar"><div data-agenda-views>'+segments.html(t('Affichage'),[['month',t('Mois')],['week',t('Semaine')],['list',t('Liste')]],view,{name:'agenda-view'})+'</div><div data-agenda-scope>'+segments.html(t('Éléments'),[['team',t('Équipe')],['mine',t('Les miens')]],scope,{name:'agenda-scope'})+'</div><button type="button" class="button primary crm-agenda-create" data-agenda-create>'+icon('plus')+'<span>'+t('Nouvel événement')+'</span></button></header>'
        +'<section class="data-block crm-agenda-block"><div class="edition-calendar crm-agenda-calendar" data-agenda-calendar></div><p class="crm-agenda-empty" role="status" hidden>'+t('Aucun élément pour cette période.')+'</p></section>'
        +'<footer class="edition-calendar-footer crm-agenda-footer"><nav class="edition-month" aria-label="'+t('Navigation du calendrier')+'"><button type="button" class="icon-button" data-agenda-step="-1" aria-label="'+t('Période précédente')+'">'+icon('chevron-left')+'</button><span data-agenda-title role="status"></span><button type="button" class="icon-button" data-agenda-step="1" aria-label="'+t('Période suivante')+'">'+icon('chevron-right')+'</button><button type="button" class="text-button" data-agenda-today>'+t('Aujourd’hui')+'</button></nav><button type="button" class="icon-button" data-editions-calendar-settings-toggle popovertarget="agenda-settings" aria-expanded="false" aria-label="'+t('Options du calendrier')+'" title="'+t('Options du calendrier')+'">'+icon('sliders')+'</button></footer><p class="crm-agenda-status" data-agenda-status role="alert" hidden></p></div>'
        +'<section id="agenda-settings" class="calendar-popover" popover data-editions-calendar-settings aria-label="'+t('Options du calendrier')+'"><header><h2>'+t('Calendrier')+'</h2><button type="button" class="icon-button" aria-label="'+t('Fermer les options')+'">'+icon('xmark')+'</button></header><label class="holiday-option">'+t('Jours fériés')+'<input class="crm-toggle" type="checkbox" role="switch" data-editions-holidays-toggle></label><p data-editions-holidays-help>'+t('Les dates religieuses prévisionnelles restent marquées « Prévu ».')+'</p><fieldset class="calendar-kind-options" data-agenda-sources><legend>'+t('Éléments affichés')+'</legend></fieldset></section>'
        +'<section id="agenda-holiday-details" class="calendar-popover" popover data-editions-holiday-details role="dialog" aria-label="'+t('Jour férié')+'"><header><h2></h2><button type="button" class="icon-button" aria-label="'+t('Fermer')+'">'+icon('xmark')+'</button></header><ul data-editions-holiday-list></ul></section>'
        +'<section id="agenda-item" class="calendar-popover crm-agenda-item" popover role="dialog" aria-labelledby="agenda-item-title"></section>';
      releaseSegments=segments.mount(host);
      const popover=q('#agenda-item');
      // Closed by its button, Escape or a click outside: focus goes back to the item that opened it.
      popover.addEventListener('toggle',event=>{if(event.newState==='closed'&&(popover.contains(document.activeElement)||document.activeElement===document.body))host.querySelector('[data-agenda-entry="'+CSS.escape(popover.dataset.anchor||'')+'"]')?.focus({preventScroll:true});});
    }
    function drawSources(){
      q('[data-agenda-sources]').insertAdjacentHTML('beforeend',sources.map(source=>'<label class="holiday-option calendar-kind-option" style="--trip-kind-color:'+esc(source.color)+'"><span>'+icon(source.icon)+esc(source.label)+'</span><input class="crm-toggle" type="checkbox" role="switch" data-agenda-source="'+esc(source.key)+'"'+(hidden.has(source.key)?'':' checked')+'></label>').join(''));
    }
    function paint(){
      if(!calendar)return;
      const shown=items.filter(item=>!hidden.has(item.source));
      calendar.batchRendering(()=>{calendar.removeAllEvents();calendar.addEventSource(shown.map(item=>{const color=item.color||sourceOf(item.source)?.color||'#3960b0';return {id:item.id,title:item.title,start:item.start,end:item.end||undefined,allDay:item.allDay,backgroundColor:color,borderColor:color,textColor:contrast(color),classNames:['crm-agenda-entry'],extendedProps:{item}};}));});
      q('.crm-agenda-empty').hidden=!!shown.length||view==='list';
    }
    async function load(quiet=false){
      if(destroyed||!range)return;read?.abort();read=new AbortController();const signal=read.signal;
      if(!quiet){loading?.();loading=window.PrototypeSkeleton?.show(q('[data-agenda-calendar]'),'calendar',{month:range.start});}
      try{
        const result=await data.range({...range,scope,sources:sources.map(source=>source.key).filter(key=>!hidden.has(key))},signal);if(destroyed||signal.aborted)return;
        items=Array.isArray(result.items)?result.items:[];paint();
        const failed=(result.failed||[]).map(key=>sourceOf(key)?.label||key);status(failed.length?t('Sources indisponibles : {sources}.',{sources:failed.join(', ')}):'');
      }catch(error){if(!destroyed&&error.name!=='AbortError')status(error.message);}
      finally{if(!signal.aborted){loading?.();loading=null;}}
    }
    const size=()=>{if(resizeFrame)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=null;if(!destroyed)calendar?.updateSize();});};
    function changeView(next){
      if(!Object.hasOwn(VIEWS,next)||next===view&&calendar?.view.type===VIEWS[next])return;view=next;persist();
      // The new view opens on today when the shown period holds it, else on the shown period's first day.
      const shown=calendar?.view,target=shown&&today>=day(shown.currentStart)&&today<day(shown.currentEnd)?today:shown&&day(shown.currentStart);
      calendar?.changeView(VIEWS[view],target||undefined);paint();
    }

    function position(popover,anchor){
      const rect=anchor.getBoundingClientRect();
      popover.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-popover.offsetWidth-8))+'px';
      const top=Math.max(8,Math.min(rect.bottom+6,window.innerHeight-popover.offsetHeight-8));popover.style.top=top+'px';popover.style.maxHeight=Math.max(0,window.innerHeight-top-8)+'px';
    }
    function showItem(item,anchor){
      const popover=q('#agenda-item'),source=sourceOf(item.source),href=item.url?window.CrmNextHost.safeHref(item.url,window.TriplanNextConfig?.baseUrl||location.href):'';
      popover.innerHTML='<header><h2 id="agenda-item-title">'+esc(item.title)+'</h2><button type="button" class="icon-button" data-agenda-item-close aria-label="'+t('Fermer')+'">'+icon('xmark')+'</button></header><dl class="workspace-facts"><div><dt>'+t('Quand')+'</dt><dd>'+esc(period(item))+'</dd></div><div><dt>'+t('Source')+'</dt><dd>'+esc(source?.label||item.source)+'</dd></div>'+(item.details||[]).map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+(href?'<a class="button soft crm-agenda-open" href="'+esc(href)+'">'+icon('arrow-up-right-from-square')+'<span>'+t('Ouvrir')+'</span></a>':'');
      popover.dataset.anchor=item.id;popover.showPopover();position(popover,anchor);popover.querySelector('[data-agenda-item-close]').focus();
    }
    function closeItem(){const popover=q('#agenda-item');if(popover?.matches(':popover-open'))popover.hidePopover();}
    async function openEntry(item,anchor){
      closeItem();
      if(!item.event){showItem(item,anchor);return;}
      try{const event=await data.event(item.event);if(!destroyed)eventDialog(event);}
      catch(error){notify(error.message);if(error.status===404)void load(true);}
    }

    /** The defaults of a new event: the clicked day or time, else today (or the period's first day) at 09:00, for one hour. */
    function defaults(start=null,allDay=false){
      if(!start){const first=range&&today>=range.start&&today<=range.end?today:range?.start||today;start=first+'T09:00';}
      if(allDay)return {title:'',start,end:shift(start,1),allDay:true,location:'',notes:'',attendees:[]};
      const end=parse(start);end.setHours(end.getHours()+1);return {title:'',start,end:day(end)+'T'+clock(end),allDay:false,location:'',notes:'',attendees:[]};
    }
    function facts(event){
      const people=list=>list.map(person=>person.name).join(', ');
      return '<dl class="workspace-facts crm-agenda-facts"><div><dt>'+t('Quand')+'</dt><dd>'+esc(period(event))+'</dd></div>'+(event.location?'<div><dt>'+t('Lieu')+'</dt><dd>'+esc(event.location)+'</dd></div>':'')+(event.attendees?.length?'<div><dt>'+t('Participants')+'</dt><dd>'+esc(people(event.attendees))+'</dd></div>':'')+'<div><dt>'+t('Créé par')+'</dt><dd>'+esc(event.author?.name||'—')+'</dd></div>'+(event.notes?'<div class="crm-agenda-notes"><dt>'+t('Notes')+'</dt><dd>'+esc(event.notes)+'</dd></div>':'')+'</dl>';
    }
    function eventDialog(event,initial=null){
      const value=event||initial||defaults(),editable=!event||event.canEdit,form=document.createElement('form');
      form.className='crm-agenda-form';
      if(!editable){form.innerHTML=facts(event)+'<p class="field-hint">'+t('Seul l’auteur ou un administrateur modifie cet événement.')+'</p><div class="crm-agenda-actions"><button type="button" class="button primary" data-agenda-cancel>'+t('Fermer')+'</button></div>';}
      else{
        const lastDay=value.allDay?shift(value.end,-1):value.end.slice(0,10),selected=new Set((value.attendees||[]).map(person=>Number(person.id??person)));
        const moment=(name,label,dateValue,timeValue)=>'<div class="field crm-agenda-moment"><span>'+label+'</span><div class="crm-agenda-moment-inputs"><input type="date" name="'+name+'Date" value="'+esc(dateValue)+'" required aria-label="'+(name==='start'?t('Date de début'):t('Date de fin'))+'"><input type="time" name="'+name+'Time" value="'+esc(timeValue)+'" step="300" aria-label="'+(name==='start'?t('Heure de début'):t('Heure de fin'))+'"'+(value.allDay?' hidden disabled':' required')+'></div></div>';
        form.innerHTML='<label class="field crm-agenda-wide">'+t('Titre')+'<input name="title" value="'+esc(value.title)+'" required maxlength="200" autocomplete="off"></label>'
          +'<label class="field crm-agenda-wide">'+t('Toute la journée')+'<span class="switch-field"><span data-agenda-all-day-label>'+(value.allDay?t('Oui'):t('Non'))+'</span><input class="crm-toggle" type="checkbox" role="switch" name="allDay" aria-label="'+t('Toute la journée')+'"'+(value.allDay?' checked':'')+'></span></label>'
          +moment('start',t('Début'),value.start.slice(0,10),value.allDay?'09:00':value.start.slice(11,16))+moment('end',t('Fin'),lastDay,value.allDay?'10:00':value.end.slice(11,16))
          +'<label class="field crm-agenda-wide">'+t('Lieu')+'<input name="location" value="'+esc(value.location)+'" maxlength="200" autocomplete="off"></label>'
          +'<label class="field crm-agenda-wide">'+t('Participants')+'<select name="attendees" multiple aria-label="'+t('Participants')+'">'+members.map(member=>'<option value="'+member.id+'"'+(selected.has(member.id)?' selected':'')+'>'+esc(member.name)+'</option>').join('')+'</select></label>'
          +'<label class="field crm-agenda-wide">'+t('Notes')+'<textarea name="notes" rows="4" maxlength="5000">'+esc(value.notes)+'</textarea></label>'
          +(event?'<p class="field-hint crm-agenda-wide">'+esc(t('Créé par {name}',{name:event.author?.name||'—'}))+'</p>':'')
          +'<p class="crm-agenda-error crm-agenda-wide" role="alert" hidden></p><div class="crm-agenda-actions crm-agenda-wide">'+(event?'<button type="button" class="button quiet crm-agenda-delete" data-agenda-delete>'+icon('trash')+'<span>'+t('Supprimer')+'</span></button>':'')+'<button type="button" class="button" data-agenda-cancel>'+t('Annuler')+'</button><button type="submit" class="button primary">'+t('Enregistrer')+'</button></div>';
      }
      modal(event?(editable?t('Modifier l’événement'):event.title):t('Nouvel événement'),form);
      const dialog=form.closest('dialog'),key=requestKey(),snapshot=()=>editable?JSON.stringify([...new FormData(form)]):'';
      const initialState=snapshot();draft={form,changed:()=>form.isConnected&&dialog?.open&&snapshot()!==initialState};
      dialog?.classList.add('crm-agenda-dialog');
      dialog?.addEventListener('close',()=>{dialog.classList.remove('crm-agenda-dialog');if(draft?.form===form)draft=null;},{once:true});
      form.querySelector('[data-agenda-cancel]').addEventListener('click',()=>dialog?.close());
      if(!editable)return;
      const alert=form.querySelector('[role="alert"]'),fail=message=>{alert.hidden=false;alert.textContent=message;};
      const allDay=form.elements.allDay;
      allDay.addEventListener('change',()=>{form.querySelector('[data-agenda-all-day-label]').textContent=allDay.checked?t('Oui'):t('Non');form.querySelectorAll('input[type="time"]').forEach(input=>{input.hidden=allDay.checked;input.disabled=allDay.checked;input.required=!allDay.checked;});});
      form.querySelector('[data-agenda-delete]')?.addEventListener('click',async()=>{
        if(busy||!await window.CrmConfirm.open({title:t('Supprimer l’événement ?'),message:t('« {title} » sera retiré de l’agenda.',{title:event.title}),cancelLabel:t('Annuler'),confirmLabel:t('Supprimer'),danger:true}))return;
        busy=true;lock(true);
        try{await data.remove(event.id,event.version);draft=null;dialog?.close();notify(t('Événement supprimé.'));void load(true);}
        catch(error){if(error.uncertain){draft=null;dialog?.close();notify(error.message);void load(true);}else fail(error.message);}
        finally{busy=false;lock(false);}
      });
      function lock(state){form.querySelectorAll('input,select,textarea,button').forEach(node=>{if(node.type==='time'&&allDay.checked)return;node.disabled=state;});window.PrototypeControls?.enhance(form);}
      form.addEventListener('submit',async submitEvent=>{
        submitEvent.preventDefault();if(busy||!form.reportValidity())return;alert.hidden=true;
        const fields=form.elements,whole=fields.allDay.checked;
        const start=whole?fields.startDate.value:fields.startDate.value+'T'+fields.startTime.value,end=whole?shift(fields.endDate.value,1):fields.endDate.value+'T'+fields.endTime.value;
        if(end<=start){fail(t('La fin doit suivre le début.'));return;}
        const payload={title:fields.title.value.trim(),allDay:whole,start,end,location:fields.location.value.trim(),notes:fields.notes.value.trim(),attendees:[...fields.attendees.selectedOptions].map(option=>Number(option.value))};
        busy=true;lock(true);
        try{await data.save(payload,event?{id:event.id,version:event.version}:{requestKey:key});draft=null;dialog?.close();notify(t('Événement enregistré.'));void load(true);}
        catch(error){if(error.uncertain){draft=null;dialog?.close();notify(error.message);void load(true);}else fail(error.message);}
        finally{busy=false;if(form.isConnected)lock(false);}
      });
      form.elements.title.focus();
    }

    async function start(){
      shell();loading=window.PrototypeSkeleton?.show(q('[data-agenda-calendar]'),'calendar',{month:date||undefined});
      try{
        const [context]=await Promise.all([data.config(events.signal),window.FullCalendar?null:script('assets/fullcalendar/index.global.min.js'),(window.CrmNextHolidays?Promise.resolve():script('holidays.js')).then(()=>window.CrmNextHolidays.ready(script))]);if(destroyed)return;
        sources=context.sources||[];members=context.members||[];today=context.today||day(new Date());drawSources();
        holidays=window.CrmNextHolidays.mount({root:host,enabled:showHolidays,onChange:value=>{showHolidays=value;persist();},onLayout:size});
        const text=window.CrmNextI18n.locale===window.CrmNextI18n.source?'fr':window.CrmNextI18n.intl,hour={hour:'2-digit',minute:'2-digit',hour12:false};
        calendar=new FullCalendar.Calendar(q('[data-agenda-calendar]'),{initialView:VIEWS[view],initialDate:date||today,locale:text,firstDay:1,height:'100%',handleWindowResize:false,headerToolbar:false,fixedWeekCount:false,dayMaxEvents:3,eventDisplay:'block',editable:false,selectable:false,nowIndicator:true,scrollTime:'08:00:00',allDayText:t('Journée'),noEventsContent:t('Aucun élément pour cette période.'),slotLabelFormat:hour,eventTimeFormat:hour,moreLinkText:count=>'+'+count,moreLinkHint:count=>t('Afficher {count} éléments',{count}),
          datesSet:info=>{const end=new Date(info.end);end.setDate(end.getDate()-1);date=day(info.view.currentStart);range={start:day(info.start),end:day(end)};q('[data-agenda-title]').textContent=info.view.title;persist();if(ready)void load();},
          dayCellDidMount:info=>holidays?.dayCellDidMount(info),dayCellWillUnmount:info=>holidays?.dayCellWillUnmount(info),
          // A day of the month creates a timed event at 09:00; the week's all-day row an all-day event; a slot its time.
          dateClick:info=>{if(busy)return;const wholeDay=view==='week'&&info.allDay;eventDialog(null,defaults(wholeDay?day(info.date):day(info.date)+'T'+(info.allDay?'09:00':clock(info.date)),wholeDay));},
          eventClick:info=>{info.jsEvent.preventDefault();void openEntry(info.event.extendedProps.item,info.el);},
          eventDidMount:info=>{const item=info.event.extendedProps.item;info.el.tabIndex=0;info.el.dataset.agendaEntry=item.id;info.el.setAttribute('role','button');info.el.setAttribute('aria-label',t('Ouvrir {title}, {date}',{title:item.title,date:period(item)}));info.el.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();void openEntry(item,info.el);}});}});
        calendar.render();ready=true;holidays?.sync('calendar');observer=new ResizeObserver(size);observer.observe(q('.crm-agenda-block'));await load();
      }catch(error){loading?.();loading=null;if(!destroyed)status(error.message);if(!calendar)throw error;}
    }
    function step(direction){if(!calendar)return;closeItem();direction<0?calendar.prev():calendar.next();window.PrototypeMotion?.animate(q('[data-agenda-calendar]'),[{opacity:.65,transform:'translateX('+(direction*20)+'px)'},{opacity:1,transform:'none'}],{duration:180});}

    host.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button)return;
      if(button.hasAttribute('data-agenda-step'))step(Number(button.dataset.agendaStep));
      else if(button.hasAttribute('data-agenda-today')){closeItem();calendar?.today();}
      else if(button.hasAttribute('data-agenda-create')){if(!busy&&calendar)eventDialog(null);}
      else if(button.hasAttribute('data-agenda-item-close'))closeItem();
    },{signal:events.signal});
    host.addEventListener('segmentchange',event=>{
      if(event.detail.name==='agenda-view')changeView(event.detail.value);
      else if(event.detail.name==='agenda-scope'){scope=event.detail.value==='mine'?'mine':'team';persist();void load();}
    },{signal:events.signal});
    host.addEventListener('change',event=>{
      const toggle=event.target.closest('[data-agenda-source]');if(!toggle)return;
      toggle.checked?hidden.delete(toggle.dataset.agendaSource):hidden.add(toggle.dataset.agendaSource);persist();
      // A source shown again needs its items: read the period; hiding one only repaints.
      if(toggle.checked)void load(true);else paint();
    },{signal:events.signal});
    window.addEventListener('resize',()=>{const popover=q('#agenda-item');if(popover?.matches(':popover-open'))popover.hidePopover();},{signal:events.signal});

    const startup=start();
    return {
      ready:startup,
      dirty:()=>busy||!!draft?.changed(),
      async heartbeat(){if(destroyed||document.hidden||busy||draft||Date.now()-lastHeartbeat<30000)return;lastHeartbeat=Date.now();await load(true);},
      destroy(){destroyed=true;events.abort();read?.abort();loading?.();cancelAnimationFrame(resizeFrame);observer?.disconnect();releaseSegments?.();calendar?.destroy();host.replaceChildren();host.classList.remove('crm-agenda-page');},
    };
  }
  window.CrmNextCalendar={mount};
})();
