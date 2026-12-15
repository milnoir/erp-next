// « Historique des fiches » (#668): the classic object-history page over the unchanged triplan_object_history action. The same
// operations and fields as the classic page, never object_id on detail / preview / restore, an in-place restore preview, and a
// lost restore answer that is never replayed.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const TYPES={lead:'Lead',contact:'Contact',edition:'Édition'};
const row=(id,over={})=>({id:String(id),object_type:'lead',object_id:'1001',object_title:'Test — Lead',action:'updated',actor_id:'7',actor_name:'Agent',source:'ajax:triplan_lead_save',created_at:'2026-12-01 08:00:00',restored_from:null,...over});
const detailOf=(id,over={})=>({id,object_type:'lead',object_id:1001,object_title:'Test — Lead',action:'updated',actor_id:7,actor_name:'Agent',source:'ajax:x',created_at:'2026-12-01 08:00:00',
  record_state:'active',concurrent:false,has_before:true,has_after:true,changes:{'meta:lead_inside_notes':{label:'Note interne',before_display:'avant',after_display:'après'}},...over});

describe('object history page',()=>{
  let host,controller,transport,notice,pages;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const text=element=>element.textContent.replace(/\s+/g,' ').trim();
  const calls=operation=>transport.read.mock.calls.filter(call=>call[1].operation===operation);
  const mount=async(options={})=>{controller=window.TriplanNextObjectHistory.mount(host,{types:TYPES,canView:true,transport,notice,nonce:'history-nonce',search:'',...options});await controller.ready;await flush();};
  const open=async id=>{q('[data-oh-version="'+id+'"]').click();await flush();};
  const status=()=>q('[data-oh-status]');
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('object-history-page.js'));
    notice=jest.fn();
    // Page 1: 30 rows and a cursor; page 2: the rest and no cursor (HistoryStore::list).
    pages=[{items:Array.from({length:30},(_,index)=>row(7100-index)),cursor:'7071'},{items:[row(7070),row(7069,{action:'created'})],cursor:null}];
    transport={read:jest.fn(async(action,values)=>{
      if(values.operation==='list')return values.cursor?pages[1]:pages[0];
      if(values.operation==='detail')return detailOf(Number(values.version_id));
      if(values.operation==='preview')return {version_id:Number(values.version_id),side:values.side,object_id:1001,fingerprint:'fp-1',changes:{
        'meta:lead_inside_notes':{label:'Note interne',before_display:'actuelle',after_display:'ancienne',restorable:true,reason:''},
        'meta:lead_payment_amount':{label:'Montant payé',before_display:'500',after_display:'0',restorable:false,reason:'Les paiements se corrigent depuis leur module.'}}};
      if(values.operation==='restore')return {version_id:7101,object_id:1001,restored_fields:1};
      throw new Error('unexpected');
    })};
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextObjectHistory;});

  test('lists versions with the classic filters, the history nonce and string ids, then pages with the cursor',async()=>{
    await mount();
    expect(transport.read).toHaveBeenCalledWith('triplan_object_history',{operation:'list',object_type:'',object_id:'',actor_id:'',event_action:''},expect.any(AbortSignal),'POST',expect.objectContaining({nonce:'history-nonce',object:true}));
    expect(all('[data-oh-version]')).toHaveLength(30);
    expect(text(q('[data-oh-version="7100"]'))).toContain('Modification · Lead #1001 · Version #7100');
    expect(text(q('[data-oh-version="7100"]'))).toContain('Agent (#7) · CRM / formulaire');
    expect(q('[data-oh-more]').hidden).toBe(false);
    q('[data-oh-more]').click();await flush();
    expect(calls('list')[1][1]).toEqual({operation:'list',object_type:'',object_id:'',actor_id:'',event_action:'',cursor:'7071'});
    expect(all('[data-oh-version]')).toHaveLength(32);
    expect(q('[data-oh-more]').hidden).toBe(true);
    expect(text(q('[data-oh-version="7069"]'))).toContain('Création');
  });

  test('prefills the filters from the address, ignores unknown values and reloads on a filter change',async()=>{
    await mount({search:'?object_id=1001&object_type=contact&event_action=deleted&actor_id=abc'});
    expect(calls('list')[0][1]).toEqual({operation:'list',object_type:'contact',object_id:'1001',actor_id:'',event_action:'deleted'});
    controller.destroy();
    await mount({search:'?object_type=unknown&event_action=drop'});
    expect(calls('list').at(-1)[1]).toEqual(expect.objectContaining({object_type:'',event_action:''}));
    const type=host.querySelector('[name="object_type"]');type.value='edition';type.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(calls('list').at(-1)[1]).toEqual(expect.objectContaining({object_type:'edition'}));
    q('[data-oh-lifecycle]').click();await flush();
    expect(host.querySelector('[name="event_action"]').value).toBe('lifecycle');
    expect(calls('list').at(-1)[1]).toEqual(expect.objectContaining({event_action:'lifecycle',object_type:'edition'}));
  });

  test('says when no version matches and keeps the list usable after a refused read',async()=>{
    pages[0]={items:[],cursor:null};
    await mount();
    expect(text(q('[data-oh-list]'))).toBe('Aucun changement enregistré pour ces filtres.');
    transport.read.mockImplementationOnce(async()=>{throw Object.assign(new Error('Accès refusé ou session expirée. Rechargez la page.'),{confirmed:true});});
    q('[data-oh-refresh]').click();await flush();
    expect(status().classList.contains('is-error')).toBe(true);
    expect(status().textContent).toBe('Accès refusé ou session expirée. Rechargez la page.');
    expect(text(q('[data-oh-list]'))).toBe('Versions indisponibles.');
  });

  test('shows a version without object_id, then compares it with another version of the same record',async()=>{
    await mount();
    await open('7100');
    expect(calls('detail')[0][1]).toEqual({operation:'detail',version_id:'7100',compare_id:''});
    expect(q('[data-oh-version="7100"]').getAttribute('aria-current')).toBe('true');
    expect(text(q('[data-oh-detail] h3'))).toBe('Test — Lead · Version #7100');
    expect(text(q('.oh-field'))).toContain('Note interne');
    expect(all('.oh-field .next-revision-value').map(text)).toEqual(['avant','après']);
    expect(all('[data-oh-restore]').map(button=>button.dataset.ohRestore)).toEqual(['before','after']);
    const compare=q('[name="compare_id"]');
    compare.value='';q('.oh-compare').dispatchEvent(new Event('submit',{cancelable:true}));await flush();
    expect(q('[data-oh-compare-error]').hidden).toBe(false);
    expect(compare.getAttribute('aria-invalid')).toBe('true');
    expect(calls('detail')).toHaveLength(1);
    compare.value='7090';q('.oh-compare').dispatchEvent(new Event('submit',{cancelable:true}));await flush();
    expect(calls('detail')[1][1]).toEqual({operation:'detail',version_id:'7100',compare_id:'7090'});
    expect(text(q('.oh-compare-line'))).toBe('Version #7090 → version #7100');
    transport.read.mockImplementationOnce(async()=>{throw Object.assign(new Error('Choisissez deux versions de la même fiche.'),{confirmed:true});});
    q('[name="compare_id"]').value='5';q('.oh-compare').dispatchEvent(new Event('submit',{cancelable:true}));await flush();
    expect(q('[data-oh-compare-error]').textContent).toBe('Choisissez deux versions de la même fiche.');
    expect(document.activeElement).toBe(q('[name="compare_id"]'));
    expect(transport.read.mock.calls.every(call=>!('object_id' in call[1])||call[1].operation==='list')).toBe(true);
  });

  test('explains receipts, deleted and trashed records and simultaneous changes',async()=>{
    await mount();
    transport.read.mockImplementationOnce(async()=>detailOf(7100,{source:'crm:job-receipt',action:'trash_receipt',has_before:false,has_after:false,changes:[]}));
    await open('7100');
    expect(text(q('[data-oh-detail]'))).toContain('Cette preuve ne contient pas d’ancienne version');
    expect(q('.oh-compare')).toBeNull();expect(q('[data-oh-restore]')).toBeNull();
    transport.read.mockImplementationOnce(async()=>detailOf(7099,{record_state:'deleted',has_before:false,has_after:false,changes:[]}));
    await open('7099');
    expect(text(q('[data-oh-detail]'))).toContain('supprimée définitivement');
    expect(text(q('[data-oh-detail]'))).toContain('Aucune différence entre ces versions.');
    expect(q('[data-oh-restore]')).toBeNull();
    transport.read.mockImplementationOnce(async()=>detailOf(7098,{record_state:'trash',concurrent:true}));
    await open('7098');
    expect(text(q('[data-oh-detail]'))).toContain('dans la corbeille');
    expect(q('.next-revision-notice.is-warning')).not.toBeNull();
  });

  test('previews a restore in place: protected fields keep their reason and nothing is written before confirmation',async()=>{
    await mount();
    await open('7100');
    q('[data-oh-restore="before"]').click();await flush();
    expect(calls('preview')[0][1]).toEqual({operation:'preview',version_id:'7100',side:'before'});
    expect(text(q('[data-oh-detail] h3'))).toBe('Restaurer la version #7100 ?');
    const boxes=all('[data-oh-restore-field]');
    expect(boxes.map(box=>[box.value,box.checked])).toEqual([['meta:lead_inside_notes',true]]);
    expect(text(q('.oh-protected'))).toBe('Les paiements se corrigent depuis leur module.');
    const confirm=q('[data-oh-confirm]');
    expect(confirm.disabled).toBe(false);
    boxes[0].click();await flush();
    expect(confirm.disabled).toBe(true);
    expect(calls('restore')).toHaveLength(0);
    all('.next-restore-actions button')[0].click();await flush();
    expect(text(q('[data-oh-detail] h3'))).toBe('Test — Lead · Version #7100');
    expect(calls('restore')).toHaveLength(0);
  });

  test('stacked, the opened version and its restore preview start at the top of the page; beside the list nothing scrolls',async()=>{
    const scrolls=[];
    Element.prototype.scrollIntoView=function(options){scrolls.push([this.hasAttribute('data-oh-detail'),options]);};
    const focus=jest.spyOn(HTMLElement.prototype,'focus');
    try{
      await mount();
      await open('7100');
      expect(scrolls).toEqual([[true,{block:'start'}]]);
      expect(focus.mock.contexts.at(-1)).toBe(q('[data-oh-detail]'));
      expect(focus.mock.calls.at(-1)).toEqual([{preventScroll:true}]);
      q('[data-oh-restore="before"]').click();await flush();
      expect(scrolls).toEqual([[true,{block:'start'}],[true,{block:'start'}]]);
      q('.oh-layout').style.display='grid';
      await open('7099');
      expect(scrolls).toHaveLength(2);
      expect(focus.mock.calls.at(-1)).toEqual([{preventScroll:true}]);
    }finally{focus.mockRestore();delete Element.prototype.scrollIntoView;}
  });

  test('a confirmed restore sends the fingerprint and the chosen paths as a write, then shows the new version',async()=>{
    await mount();
    await open('7100');
    q('[data-oh-restore="after"]').click();await flush();
    q('[data-oh-confirm]').click();await flush();
    const call=calls('restore')[0];
    expect(call[1]).toEqual({operation:'restore',version_id:'7100',side:'after',fingerprint:'fp-1',paths:'["meta:lead_inside_notes"]'});
    expect(call[2]).toBeUndefined();
    expect(call[4]).toEqual(expect.objectContaining({nonce:'history-nonce',write:true,object:true}));
    expect(notice).toHaveBeenCalledWith('1 champ(s) restauré(s). Version #7101 enregistrée.');
    expect(calls('detail').at(-1)[1]).toEqual({operation:'detail',version_id:'7101',compare_id:''});
    expect(status().textContent).toBe('1 champ(s) restauré(s). Version #7101 enregistrée.');
    expect(controller.hasPending()).toBe(false);
  });

  test('locks the page while a restore is in flight',async()=>{
    await mount();
    await open('7100');
    q('[data-oh-restore="after"]').click();await flush();
    let finish;transport.read.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    q('[data-oh-confirm]').click();await flush();
    expect(controller.hasPending()).toBe(true);
    expect(q('[data-oh-fields]').disabled).toBe(true);
    expect(q('[data-oh-version="7100"]').disabled).toBe(true);
    expect(q('[data-oh-confirm]').disabled).toBe(true);
    q('[data-oh-confirm]').click();await flush();
    expect(calls('restore')).toHaveLength(1);
    finish({version_id:7101,object_id:1001,restored_fields:1});await flush();
    expect(controller.hasPending()).toBe(false);
    expect(q('[data-oh-fields]').disabled).toBe(false);
  });

  test('a refused restore wrote nothing and asks for a new preview',async()=>{
    await mount();
    await open('7100');
    q('[data-oh-restore="before"]').click();await flush();
    transport.read.mockImplementationOnce(async()=>{throw Object.assign(new Error('Cette fiche est en cours de modification. Ouvrez-la pour demander la main.'),{confirmed:true,status:409});});
    q('[data-oh-confirm]').click();await flush();
    expect(status().textContent).toBe('Cette fiche est en cours de modification. Ouvrez-la pour demander la main.');
    expect(text(q('[data-oh-detail]'))).toContain('La restauration n’a pas été effectuée.');
    expect(notice).not.toHaveBeenCalled();
    expect(q('[data-oh-fields]').disabled).toBe(false);
    q('[data-oh-detail] button').click();await flush();
    expect(calls('detail').at(-1)[1]).toEqual({operation:'detail',version_id:'7100',compare_id:''});
    expect(calls('restore')).toHaveLength(1);
  });

  test('an unknown restore result is never replayed: the user reloads the versions first',async()=>{
    await mount();
    await open('7100');
    q('[data-oh-restore="before"]').click();await flush();
    transport.read.mockImplementationOnce(async()=>{throw Object.assign(new Error('Résultat de la restauration inconnu.'),{uncertain:true});});
    q('[data-oh-confirm]').click();await flush();
    expect(status().textContent).toBe('Résultat de la restauration inconnu. Rechargez les versions avant de réessayer.');
    expect(q('.next-revision-notice.is-warning')).not.toBeNull();
    expect(q('[data-oh-confirm]')).toBeNull();
    const lists=calls('list').length;
    q('[data-oh-detail] button').click();await flush();
    expect(calls('list')).toHaveLength(lists+1);
    expect(calls('restore')).toHaveLength(1);
  });

  test('a restore answer without a version is treated as unknown',async()=>{
    await mount();
    await open('7100');
    q('[data-oh-restore="before"]').click();await flush();
    transport.read.mockImplementationOnce(async()=>({ok:true}));
    q('[data-oh-confirm]').click();await flush();
    expect(status().textContent).toBe('Résultat de restauration incomplet. Rechargez les versions avant de réessayer.');
    expect(notice).not.toHaveBeenCalled();
  });

  test('moves between versions with the arrow keys',async()=>{
    await mount();
    const first=q('[data-oh-version="7100"]');first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
    expect(document.activeElement.dataset.ohVersion).toBe('7099');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
    expect(document.activeElement.dataset.ohVersion).toBe('7071');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));
    expect(document.activeElement.dataset.ohVersion).toBe('7100');
  });

  test('values are shown as text, never as markup',async()=>{
    pages[0]={items:[row(7100,{object_title:'<img src=x onerror=alert(1)>'})],cursor:null};
    await mount();
    transport.read.mockImplementationOnce(async()=>detailOf(7100,{changes:{'meta:x':{label:'<b>x</b>',before_display:'<script>1</script>',after_display:''}}}));
    await open('7100');
    expect(host.querySelector('img,script,b')).toBeNull();
    expect(text(q('.oh-field'))).toContain('<b>x</b>');
  });

  test('administrators only: others see why and no request is sent',async()=>{
    await mount({canView:false});
    expect(text(q('.oh-denied'))).toContain('Historique réservé aux administrateurs');
    expect(transport.read).not.toHaveBeenCalled();
    expect(controller.hasPending()).toBe(false);
  });

  test('without a history nonce nothing is requested and the session message is shown',async()=>{
    await mount({nonce:''});
    expect(transport.read).not.toHaveBeenCalled();
    expect(status().textContent).toBe('Session indisponible. Rechargez la page pour vous reconnecter.');
  });
});
