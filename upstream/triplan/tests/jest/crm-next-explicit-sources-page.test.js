// « Sources explicites » in CRM Next (#635): the classic DRY / Recovery page over the unchanged data_recovery_explicit_sources endpoint.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<60;i++)await Promise.resolve();};
let host,page,calls,handlers,notice,confirm;
const click=selector=>{const node=host.querySelector(selector);if(!node)throw new Error('missing '+selector);node.click();return node;};
const text=selector=>host.querySelector(selector).textContent;
const sent=mode=>calls.filter(([name])=>name===mode).map(([,values])=>values);
const check=(value,checked=true)=>{const node=[...host.querySelectorAll('[data-src-source]')].find(input=>input.closest('label').textContent.includes('« '+value+' »'));node.checked=checked;node.dispatchEvent(new Event('change',{bubbles:true}));};
const typeIn=(selector,value)=>{const node=host.querySelector(selector);node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};
const GROUPS=[{id:'a'.repeat(64),value:'Facebook',count:14},{id:'b'.repeat(64),value:'facebook',count:6},{id:'c'.repeat(64),value:'<b>FB</b>',count:3}];
const event=(id,extra={})=>({id,at:'2026-12-01T10:00:00+00:00',actor:{id:7,name:'Test Agent'},target:'Facebook',sources:[{value:'facebook',count:6}],affected:6,restored:0,...extra});

beforeAll(()=>{window.eval(read('assets/crm-next/vendor/segments.js'));window.eval(read('assets/crm-next/explicit-sources-page.js'));});
beforeEach(()=>{
  jest.useFakeTimers();
  document.body.innerHTML='<section id="dashboards-page"></section>';host=document.querySelector('#dashboards-page');calls=[];notice=jest.fn();confirm=jest.fn(async()=>true);
  let applied=0;
  handlers={
    list:()=>({groups:JSON.parse(JSON.stringify(GROUPS)),total:30,missing:2}),
    preview:values=>({plan:'plan-1',signature:'sig-1',sources:[{value:'facebook',count:6},{value:'<b>FB</b>',count:3}],target:values.target,affected:9,destination_count:14,after_count:23}),
    apply:values=>{applied++;return Number(values.cursor)===0?{updated:5,unchanged:0,skipped:0,skipped_ids:[],cursor:5,total:9,complete:false}:{updated:3,unchanged:0,skipped:1,skipped_ids:[7009],cursor:9,total:9,complete:true};},
    history:values=>({items:[event('batch-1'),event('batch-2',{restored:6})],total:2,page:Number(values.page),pages:1}),
    history_details:values=>({items:[{lead_id:7001,before:['facebook'],after:'Facebook',at:'2026-12-01T10:00:00+00:00',restored:null}],total:1,page:Number(values.page),pages:1}),
    restore_preview:()=>({plan:'restore-1',signature:'rsig-1',affected:5,skipped:1,skipped_ids:[7006],restored:0,total:6}),
    restore:()=>({updated:5,unchanged:0,skipped:0,skipped_ids:[],cursor:5,total:5,complete:true}),
  };
  page=window.TriplanNextExplicitSources.mount(host,{notice,confirm,request:async(mode,values,write)=>{calls.push([mode,values,write]);if(!handlers[mode])throw new Error('unexpected '+mode);return handlers[mode](values);}});
});
afterEach(()=>{page.destroy();jest.useRealTimers();});

test('nothing is read until the analysis, and the history waits for its own view',async()=>{
  expect(calls).toEqual([]);
  expect(text('[data-src-intro]')).toContain('L’analyse ne modifie aucune donnée');
  click('[data-src-load]');await settle();
  expect(sent('list')).toEqual([{}]);
  expect(text('[data-src-summary]')).toBe('30 leads · 3 sources · 2 sans source renseignée');
  expect(text('[data-src-load]')).toBe('Actualiser les sources');
  // User text is escaped, never parsed.
  expect(host.querySelector('[data-src-list] b')).toBeNull();
  expect(text('[data-src-list]')).toContain('« <b>FB</b> »');
  expect(sent('history')).toEqual([]);
});

test('a merge is previewed, applied in batches with resume, then the sources are read again',async()=>{
  click('[data-src-load]');await settle();
  check('facebook');check('<b>FB</b>');
  expect(text('[data-src-selection]')).toBe('2 source(s) sélectionnée(s) · 9 lead(s)');
  expect(host.querySelector('[data-src-preview]').disabled).toBe(true);
  const existing=host.querySelector('[data-src-existing]');existing.value='a'.repeat(64);existing.dispatchEvent(new Event('change',{bubbles:true}));
  expect(host.querySelector('[data-src-target]').value).toBe('Facebook');
  click('[data-src-preview]');await settle();
  expect(sent('preview')).toEqual([{sources:JSON.stringify(['b'.repeat(64),'c'.repeat(64)]),target:'Facebook'}]);
  expect(text('[data-src-impact]')).toBe('9 lead(s) à modifier. « Facebook » : 14 avant, 23 après la fusion.');
  expect(text('[data-src-apply]')).toBe('Appliquer la fusion à 9 lead(s)');
  // A failed batch keeps the resume point and offers to resume.
  const apply=handlers.apply;let fail=true;
  handlers.apply=values=>{if(Number(values.cursor)===5&&fail){fail=false;throw new Error('Résultat du lot inconnu.');}return apply(values);};
  click('[data-src-apply]');await settle();
  expect(text('[data-src-status]')).toBe('Résultat du lot inconnu.');
  expect(text('[data-src-apply]')).toBe('Reprendre la fusion');
  click('[data-src-apply]');await settle();
  expect(calls.filter(([mode])=>mode==='apply').map(([,values,write])=>[values.cursor,write])).toEqual([['0',true],['5',true],['5',true]]);
  expect(text('[data-src-result]')).toBe('8 lead(s) corrigé(s), 0 déjà à jour, 1 ignoré(s) car modifié(s) depuis la prévisualisation. Leads à revérifier : 7009.');
  expect(notice).toHaveBeenCalledWith('Fusion appliquée.');
  expect(sent('list')).toHaveLength(2);
  expect(host.querySelector('[data-src-review]').hidden).toBe(true);
});

test('only a batch in flight warns before leaving',async()=>{
  click('[data-src-load]');await settle();
  check('facebook');typeIn('[data-src-target]','Facebook');
  click('[data-src-preview]');await settle();
  let release;handlers.apply=()=>new Promise(resolve=>{release=resolve;});
  expect(page.hasPending()).toBe(false);
  click('[data-src-apply]');await settle();
  expect(page.hasPending()).toBe(true);
  release({updated:6,unchanged:0,skipped:0,skipped_ids:[],cursor:6,total:6,complete:true});await settle();
  expect(page.hasPending()).toBe(false);
});

test('the history lists merges, opens their old values and restores after one confirmation',async()=>{
  click('[data-src-view="history"]');await settle();
  expect(sent('history')).toEqual([{status:'',search:'',page:'1'}]);
  expect(text('[data-src-history-status]')).toBe('2 fusion(s) archivée(s)');
  const restored=host.querySelector('[data-src-event="batch-2"]');
  expect(restored.querySelector('.dry-level').textContent).toBe('Restaurée');expect(restored.querySelector('[data-src-restore]')).toBeNull();
  click('[data-src-event-toggle="batch-1"]');await settle();
  expect(sent('history_details')).toEqual([{batch:'batch-1',page:'1'}]);
  expect(host.querySelector('[data-src-event-toggle="batch-1"]').getAttribute('aria-expanded')).toBe('true');
  expect(text('[data-src-detail-body="batch-1"]')).toContain('#7001');
  click('[data-src-restore="batch-1"]');await settle();
  expect(text('[data-src-restore-panel="batch-1"]')).toContain('5 lead(s) à restaurer, 0 déjà restauré(s), 1 préservé(s)');
  expect(text('[data-src-restore-panel="batch-1"]')).toContain('Leads à revérifier : 7006.');
  // Escape closes the panel without writing.
  host.querySelector('[data-src-restore-confirm="batch-1"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  expect(host.querySelector('[data-src-restore-panel="batch-1"]')).toBeNull();
  click('[data-src-restore="batch-1"]');await settle();
  confirm.mockResolvedValueOnce(false);
  click('[data-src-restore-confirm="batch-1"]');await settle();
  expect(sent('restore')).toEqual([]);
  click('[data-src-restore-confirm="batch-1"]');await settle();
  expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Restaurer cette fusion ?',confirmLabel:'Restaurer'}));
  expect(calls.filter(([mode])=>mode==='restore')).toEqual([['restore',{plan:'restore-1',signature:'rsig-1',cursor:'0',confirmed:'1'},true]]);
  expect(text('[data-src-history-status]')).toBe('5 lead(s) restauré(s), 1 préservé(s). Leads à revérifier : 7006.');
  expect(notice).toHaveBeenCalledWith('Fusion restaurée.');
  expect(sent('history')).toHaveLength(2);
  // The open entry reads its leads again instead of waiting forever.
  expect(sent('history_details')).toEqual([{batch:'batch-1',page:'1'},{batch:'batch-1',page:'1'}]);
  expect(text('[data-src-detail-body="batch-1"]')).toContain('#7001');
});

test('a merge marks the history stale and a restoration re-reads the merge list',async()=>{
  click('[data-src-view="history"]');await settle();
  click('[data-src-view="merge"]');click('[data-src-load]');await settle();
  check('facebook');typeIn('[data-src-target]','Facebook');click('[data-src-preview]');await settle();
  click('[data-src-apply]');await settle();
  expect(sent('history')).toHaveLength(1);
  click('[data-src-view="history"]');await settle();
  expect(sent('history')).toHaveLength(2);
  click('[data-src-restore="batch-1"]');await settle();click('[data-src-restore-confirm="batch-1"]');await settle();
  expect(sent('list')).toHaveLength(3);
});
