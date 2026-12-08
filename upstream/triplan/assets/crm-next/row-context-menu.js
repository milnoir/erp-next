/* One native-popover action menu for every collection row, including keyboard access. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  let adapter,active,sequence=0;
  function resolve(target){
    if(!(target instanceof Element))return null;
    if(target.closest('textarea,input:not([type="checkbox"]):not([type="radio"]),[contenteditable="true"],[role="textbox"]'))return null;
    const row=target.closest('tbody tr,.lead-row,.destination-list-row,.evaluation-list-row,[data-user-row],.edition-list-row,.task-list-row');
    if(!row||row.closest('[inert],[data-skeleton],.skeleton,.skeleton-host,.skeleton-table,.skeleton-overlay'))return null;
    const region=row.closest('#lead-list,#sample-datatable,#editions-page,#destinations-page,#activities-page,#providers-page,#evaluations-page,#users-page,#tasks-page');
    if(!region)return null;
    const table=row.closest('table');
    // FullCalendar and report matrices also contain tbody rows. They are not
    // collection items; never infer an edition from the first event in a week.
    if(table&&!window.jQuery?.fn?.dataTable?.isDataTable(table))return null;
    const rowRecord=window.CrmNextHooks.get('rowRecord:'+region.id);
    if(rowRecord||region.id==='users-page'){const record=rowRecord?.(row);return record?{row,kind:record.kind,id:record.id}:null;}
    const kind=({ 'editions-page':'edition','destinations-page':'destination','activities-page':'activity','providers-page':'provider','evaluations-page':'evaluation','tasks-page':'task'})[region.id]||'lead';
    const related=kind==='lead'?target.closest('.related-person[data-lead]'):null;
    let id=related?.dataset.lead||row.dataset.lead||row.dataset.id||row.dataset.editionRecord;
    if(table)id=window.jQuery(table).DataTable().row(row).data()?.id;
    if(!id)id=row.querySelector('[data-edition-record],[data-destination-open],[data-activity-open],[data-provider-open],[data-evaluation-open]')?.dataset[{edition:'editionRecord',destination:'destinationOpen',activity:'activityOpen',provider:'providerOpen',evaluation:'evaluationOpen'}[kind]];
    return Number.isSafeInteger(Number(id))&&Number(id)>0?{row:related||row,kind,id:Number(id)}:null;
  }
  function close(){const previous=active;active=null;sequence++;previous?.request.abort();previous?.controller.destroy();}
  async function show(ref,point){
    if(!adapter||!ref?.row?.isConnected)return;
    close();const token=++sequence,currentAdapter=adapter,request=new AbortController();let items=[{action:'loading',label:t('Chargement des actions…'),icon:'ellipsis',disabled:true}];
    const controller=window.TriplanNextActions.mount(document.createElement('div'),{id:ref.id},{kind:ref.kind,items:()=>items,run:action=>action==='retry'?show(ref,point):currentAdapter.run(ref,action),onClose:()=>{if(active?.controller===controller){sequence++;request.abort();}}});
    active={controller,request};controller.open(ref.row,point);
    try{items=await currentAdapter.items(ref,{signal:request.signal});if(token!==sequence||request.signal.aborted)return;if(!ref.row.isConnected){close();return;}controller.refreshMenu?.();}
    catch(error){if(token!==sequence||request.signal.aborted)return;items=[{action:'retry',label:t('Réessayer'),icon:'rotate-right'}];currentAdapter.notice?.(error.message);controller.refreshMenu?.();}
  }
  function context(event){if(event.shiftKey||!adapter)return;const ref=resolve(event.target);if(!ref)return;event.preventDefault();void show(ref,{x:event.clientX,y:event.clientY});}
  function keyboard(event){if(!adapter||!(event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey))return;const ref=resolve(event.target);if(!ref)return;event.preventDefault();const box=event.target.getBoundingClientRect();void show(ref,{x:Math.min(box.left+12,innerWidth-24),y:box.bottom});}
  document.addEventListener('contextmenu',context);document.addEventListener('keydown',keyboard);
  window.TriplanRowContextMenu={configure(value){close();adapter=value;},resolve,close,open:show};
})();
