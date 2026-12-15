// « Migrations & corrections techniques » in CRM Next (#668): the classic DRY / Recovery tools over their unchanged endpoints.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
const XLSX='UEsDBBQAAAAIAA==';
let host,page,calls,handlers,notice,confirm,download;
const $=selector=>{const node=host.querySelector(selector);if(!node)throw new Error('missing '+selector);return node;};
const click=selector=>{const node=$(selector);node.click();return node;};
const text=selector=>$(selector).textContent;
const plain=values=>values instanceof FormData?Object.fromEntries([...values].map(([key,value])=>[key,value instanceof Blob?'file:'+(value.name||'blob'):value])):values;
const sent=action=>calls.filter(([name])=>name===action).map(([,values])=>plain(values));
const choose=(selector,files)=>{const input=$(selector);Object.defineProperty(input,'files',{configurable:true,value:files});input.dispatchEvent(new Event('change',{bubbles:true}));};
const xlsx=(name='rapport.xlsx',size=2048)=>new File([new Uint8Array(size)],name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
const pick=(root,selector,value)=>{const node=root.querySelector(selector);node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));};
function mount(options={}){
  page=window.TriplanNextDataRecovery.mount(host,{admin:true,baseUrl:'/CRM/',allowedPages:['whatsapp','editions','data-recovery'],notice,confirm,download,
    request:async(action,values,write)=>{calls.push([action,values,write]);const key=action+(values instanceof FormData?':'+(values.get('stage')?values.get('stage')+':':'')+values.get('mode'):values?.mode?':'+(values.stage?values.stage+':':'')+values.mode:'');
      const handler=handlers[key]||handlers[action];if(!handler)throw new Error('unexpected '+key);return handler(plain(values));},...options});
}
const panel=id=>$('#rec-'+id);

beforeAll(()=>{window.eval(read('assets/crm-next/data-recovery-evaluations.js'));window.eval(read('assets/crm-next/data-recovery-page.js'));});
beforeEach(()=>{
  history.replaceState(null,'','/CRM/data-recovery');
  document.body.innerHTML='<section id="dashboards-page"></section>';host=document.querySelector('#dashboards-page');calls=[];notice=jest.fn();confirm=jest.fn(async()=>true);download=jest.fn();
  handlers={
    'data_recovery_edition_accommodation:catalog':values=>{const destination=JSON.parse(values.input).destination;return {destinations:[{id:5101,name:'Merzouga'},{id:5102,name:'<i>Chaouen</i>'}],
      providers:destination?[{id:8301,name:'Test Kasbah',default:true,active:true,applicable:true},{id:8302,name:'Test Bivouac',default:false,active:false,applicable:true}]:[]};},
  };
});
afterEach(()=>{page?.destroy();page=null;});

test('one tool at a time from a tablist; the hash opens a tool and the accommodation tool is for administrators',async()=>{
  history.replaceState(null,'','/CRM/data-recovery#lead-phones');
  mount();await settle();
  const tabs=[...host.querySelectorAll('[role="tab"]')];
  expect(tabs.map(tab=>tab.dataset.recTool)).toEqual(['evaluation-destinations','evaluation-editions','evaluation-guides','evaluation-questions','evaluation-import','evaluation-assignments','edition-accommodation','lead-phones','contact-statuses']);
  expect([...host.querySelectorAll('.rec-group')].map(node=>node.textContent)).toEqual(['Évaluations historiques','Prestataires des éditions','Leads et contacts']);
  expect($('#rec-tab-lead-phones').getAttribute('aria-selected')).toBe('true');expect(panel('lead-phones').hidden).toBe(false);expect(panel('evaluation-destinations').hidden).toBe(true);
  $('#rec-tab-lead-phones').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
  expect($('#rec-tab-contact-statuses').getAttribute('aria-selected')).toBe('true');expect(location.hash).toBe('#contact-statuses');
  $('#rec-tab-contact-statuses').dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));
  expect(panel('evaluation-destinations').hidden).toBe(false);
  // The trip-names step links to the editions step inside the page.
  click('#rec-evaluation-destinations [data-rec-goto="evaluation-editions"]');
  expect(panel('evaluation-editions').hidden).toBe(false);expect(location.hash).toBe('#evaluation-editions');
  // Catalog names are escaped.
  expect(panel('edition-accommodation').querySelector('select[name="destination"] i')).toBeNull();
  page.destroy();page=null;host.innerHTML='';
  mount({admin:false});
  expect(host.querySelector('[data-rec-tool="edition-accommodation"]')).toBeNull();
  expect(sent('data_recovery_edition_accommodation')).toHaveLength(1);
});

test('lead phones: the DRY reads every batch, exports one Excel report, then a reviewed workbook is applied after confirmation',async()=>{
  handlers.data_recovery_lead_phones_dry=values=>Number(values.cursor)===0
    ?{cursor:40,until:900,done:false,summary:{scanned:200,flagged:2,suggested:1,manual:1},rows:[{lead_id:1},{lead_id:2}]}
    :{cursor:80,until:900,done:true,summary:{scanned:100,flagged:1,suggested:1,manual:0},rows:[{lead_id:3}]};
  handlers.data_recovery_lead_phones_export=()=>({xlsx:XLSX,filename:'leads-telephones.xlsx'});
  let release;handlers.data_recovery_lead_phones_apply=()=>new Promise(resolve=>{release=resolve;});
  mount();
  const root=panel('lead-phones');
  root.querySelector('[data-rec-dry]').click();await settle();
  expect(sent('data_recovery_lead_phones_dry')).toEqual([{cursor:0,until:0,format:'xlsx'},{cursor:40,until:900,format:'xlsx'}]);
  expect(sent('data_recovery_lead_phones_export')).toEqual([{rows:JSON.stringify([{lead_id:1},{lead_id:2},{lead_id:3}])}]);
  expect(download).toHaveBeenCalledWith(expect.any(Blob),'leads-telephones.xlsx');
  expect(root.querySelector('[data-rec-summary]').textContent).toBe('300 leads analysés3 anomalies2 corrections proposées1 à vérifier manuellement');
  expect(root.querySelector('[data-rec-step="download"]').classList.contains('is-complete')).toBe(true);
  expect(root.querySelector('[data-rec-apply]').disabled).toBe(true);
  choose('#rec-lead-phones [data-rec-file]',[xlsx('corrige.xlsx')]);
  expect(root.querySelector('[data-rec-file-name]').textContent).toBe('corrige.xlsx');
  confirm.mockResolvedValueOnce(false);
  root.querySelector('[data-rec-apply]').click();await settle();
  expect(sent('data_recovery_lead_phones_apply')).toEqual([]);
  root.querySelector('[data-rec-apply]').click();await settle();
  expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Appliquer les corrections ?'}));
  expect(calls.at(-1)[2]).toBe(true);expect(sent('data_recovery_lead_phones_apply')).toEqual([{workbook:'file:corrige.xlsx'}]);
  expect(page.hasPending()).toBe(true);expect($('#rec-tab-lead-phones [data-rec-running]').hidden).toBe(false);
  release({summary:{updated:2,skipped:1},message:'2 leads corrigés.',xlsx:XLSX,filename:'resultats.xlsx'});await settle();
  expect(page.hasPending()).toBe(false);
  expect(download).toHaveBeenLastCalledWith(expect.any(Blob),'resultats.xlsx');
  expect(notice).toHaveBeenLastCalledWith('2 leads corrigés.');
  // The WhatsApp journal is offered when that page is allowed.
  expect(root.querySelector('.rec-next a').getAttribute('href')).toBe('/CRM/whatsapp#whatsapp-logs');
});

test('contact statuses: the DRY downloads the CSV and the reviewed CSV is applied as text',async()=>{
  handlers.data_recovery_contacts_dry=()=>({summary:{scanned:3,flagged:3},filename:'contacts.csv',csv:'contact_id\n1\n'});
  handlers.data_recovery_contacts_apply=()=>({message:'3 contacts mis à jour.',summary:{updated:3}});
  mount();
  const root=panel('contact-statuses');
  root.querySelector('[data-rec-dry]').click();await settle();
  expect(download).toHaveBeenCalledWith(expect.any(Blob),'contacts.csv');
  const file=new File(['contact_id,email_verified,predicted_status\n1,1,client\n'],'contacts.csv',{type:'text/csv'});
  if(!file.text)file.text=async()=>'contact_id,email_verified,predicted_status\n1,1,client\n';
  choose('#rec-contact-statuses [data-rec-file]',[file]);
  root.querySelector('[data-rec-apply]').click();await settle();
  expect(sent('data_recovery_contacts_apply')).toEqual([{csv:'contact_id,email_verified,predicted_status\n1,1,client\n'}]);
  expect(root.querySelector('[data-rec-progress]').textContent).toBe('3 contacts mis à jour.');
});

test('accommodation: catalog, DRY, a reviewed selection applied in batches that can pause and resume',async()=>{
  const rows=Array.from({length:30},(_,index)=>({id:6300+index,name:'Merzouga '+(index+1),date:'2026-03-'+String(index%28+1).padStart(2,'0'),state:index===3?'occupied':'ready',message:index===3?'Hébergement déjà lié':'Prête'}));
  handlers['data_recovery_edition_accommodation:dry']=()=>({rows:JSON.parse(JSON.stringify(rows)),summary:{ready:29,occupied:1},link:{status:'Traité',capacity:'',cost:'120',perPerson:true},providerName:'Test Kasbah',plan:'p',signature:'s'});
  const batches=[];
  handlers['data_recovery_edition_accommodation:apply']=values=>{const input=JSON.parse(values.input);batches.push(input.cursor);const chunk=input.selected.slice(input.cursor,input.cursor+10);
    return {rows:chunk.map(id=>({id,state:'updated',message:'Hébergement ajouté'})),cursor:input.cursor+chunk.length,complete:input.cursor+chunk.length>=input.selected.length};};
  mount();await settle();
  const root=panel('edition-accommodation'),form=root.querySelector('[data-acc-form]');
  expect(root.querySelector('[data-acc-dry]').disabled).toBe(true);
  pick(form,'[name="destination"]','5101');await settle();
  expect([...form.querySelector('[name="provider"]').options].map(option=>option.textContent)).toEqual(['Choisir un hébergement','Test Kasbah · par défaut','Test Bivouac · inactif']);
  pick(form,'[name="provider"]','8301');pick(form,'[name="status"]','Traité');
  form.querySelector('[name="cost"]').value='120';
  expect(root.querySelector('[data-acc-dry]').disabled).toBe(false);
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(JSON.parse(sent('data_recovery_edition_accommodation').at(-1).input)).toEqual({destination:'5101',provider:'8301',scope:'past',from:'',to:'',status:'Traité',capacity:'',cost:'120',perPerson:true});
  expect(root.querySelector('[data-acc-proposal]').textContent).toBe('Test Kasbah · Traité · Capacité non renseignée · 120 MAD / personne');
  expect(root.querySelectorAll('[data-acc-rows] tr')).toHaveLength(25);
  expect(root.querySelector('[data-acc-page]').textContent).toBe('1 / 2 · 30 éditions');
  expect(root.querySelector('[data-acc-apply]').textContent).toBe('Appliquer 29 éditions');
  root.querySelector('[data-acc-select="6300"]').click();
  expect(root.querySelector('[data-acc-apply]').textContent).toBe('Appliquer 28 éditions');
  // Pause after the first batch, then resume.
  let first=true;const apply=handlers['data_recovery_edition_accommodation:apply'];
  handlers['data_recovery_edition_accommodation:apply']=values=>{if(first){first=false;root.querySelector('[data-acc-pause]').click();}return apply(values);};
  root.querySelector('[data-acc-apply]').click();await settle();
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Affecter les hébergements ?'}));
  expect(batches).toEqual([0]);
  expect(root.querySelector('[data-acc-progress]').textContent).toBe('Recovery arrêté après 10 éditions. Utilisez Reprendre pour continuer.');
  expect(root.querySelector('[data-acc-apply]').textContent).toBe('Reprendre');
  root.querySelector('[data-acc-apply]').click();await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(batches).toEqual([0,10,20]);
  expect(root.querySelector('[data-acc-apply]').textContent).toBe('Recovery terminé');
  expect(notice).toHaveBeenCalledWith('Hébergements affectés.');
  expect(calls.filter(([,values])=>values.mode==='apply').every(([,,write])=>write===true)).toBe(true);
  root.querySelector('[data-acc-export]').click();
  expect(download).toHaveBeenLastCalledWith(expect.any(Blob),'recovery-hebergements.csv');
});

test('trip names: inspect the workbook, choose the column, analyse and download the report',async()=>{
  handlers['data_recovery_evaluation_destinations:inspect']=()=>({sheets:[{index:0,name:'Réponses',columns:[{index:0,label:'A · Horodateur'},{index:1,label:'B · Voyage'}],suggested_column:1}],report:false});
  handlers['data_recovery_evaluation_destinations:analyse']=()=>({xlsx:XLSX,filename:'noms.xlsx',message:'4 noms analysés.',summary:{responses:29,names:2,matched_names:1,unresolved_names:1,unresolved_responses:6},
    mappings:[{state:'matched',original_short_name:'Merzouga',corrected_short_name:'Merzouga',responses:18,result:'Trouvée',suggestions:''},{state:'missing',original_short_name:'<b>Chaouen</b>',corrected_short_name:'',responses:6,result:'À corriger',suggestions:'Chefchaouen'}]});
  mount();
  const root=panel('evaluation-destinations');
  choose('#rec-evaluation-destinations [data-evd-file]',[xlsx('notes.csv')]);
  expect(root.querySelector('[data-evd-progress]').textContent).toBe('Choisissez un fichier Excel .xlsx de 5 Mo maximum.');
  choose('#rec-evaluation-destinations [data-evd-file]',[xlsx('evaluations.xlsx')]);await settle();
  expect(sent('data_recovery_evaluation_destinations')).toEqual([{mode:'inspect',workbook:'file:evaluations.xlsx',sheet:'0',column:'0'}]);
  expect(root.querySelector('[data-evd-column]').value).toBe('1');
  root.querySelector('[data-evd-analyse]').click();await settle();
  expect(sent('data_recovery_evaluation_destinations').at(-1)).toEqual({mode:'analyse',workbook:'file:evaluations.xlsx',sheet:'0',column:'1'});
  const lines=[...root.querySelectorAll('[data-evd-rows] tr')];
  expect(lines.map(line=>line.dataset.state)).toEqual(['matched','missing']);
  expect(lines[1].querySelector('b')).toBeNull();expect(lines[1].querySelector('td').textContent).toBe('<b>Chaouen</b>');
  expect(root.querySelector('[data-evd-preview]').open).toBe(true);
  root.querySelector('[data-evd-download]').click();
  expect(download).toHaveBeenCalledWith(expect.any(Blob),'noms.xlsx');
});

test('editions: a chosen suggestion is verified by the server before the corrected Excel downloads',async()=>{
  const mapping={mapping_id:'m2',state:'missing',corrected_short_name:'Chefchaouen',corrected_departure_date:'2026-04-02',original_departure_date:'02/04/2026',responses:6,result:'Aucune édition',edition_id:0,
    choices:[{value:'2026-04-03',label:'03/04/2026 (+1 j)'}],trip_choices:[{value:'Chefchaouen Express',label:'Chefchaouen Express'}]};
  handlers['data_recovery_evaluation_editions:inspect']=()=>({raw:false,report:true,columns:[{index:2,label:'C · Départ'}],suggested_column:2,responses:25});
  handlers['data_recovery_evaluation_editions:analyse']=()=>({xlsx:XLSX,filename:'editions.xlsx',message:'1 groupe à vérifier.',summary:{responses:25,groups:1,matched:0,missing:1,unresolved_responses:6},mappings:[mapping]});
  handlers['data_recovery_evaluation_migration:editions:correct']=()=>({xlsx:XLSX,filename:'editions-corrige.xlsx',message:'Corrections vérifiées.',summary:{responses:25,groups:1,matched:1,missing:0,unresolved_responses:0},mappings:[{...mapping,state:'matched',corrected_departure_date:'2026-04-03',edition_id:6203,choices:[],trip_choices:[]}]});
  mount();
  const root=panel('evaluation-editions');
  choose('#rec-evaluation-editions [data-eve-file]',[xlsx('rapport-noms.xlsx')]);await settle();
  root.querySelector('[data-eve-analyse]').click();await settle();
  const suggestion=root.querySelector('.rec-suggestion');
  expect(suggestion.getAttribute('aria-pressed')).toBe('false');
  suggestion.click();
  expect(suggestion.getAttribute('aria-pressed')).toBe('true');expect(root.querySelector('.rec-correction').classList.contains('is-pending')).toBe(true);
  expect(root.querySelector('[data-eve-progress]').textContent).toBe('1 correction(s) choisie(s). Vérifiez ou téléchargez l’Excel corrigé.');
  root.querySelector('[data-eve-download]').click();await settle();
  expect(sent('data_recovery_evaluation_migration')).toEqual([{mode:'correct',stage:'editions',workbook:'file:editions.xlsx',changes:JSON.stringify([{kind:'edition_date',id:'m2',value:'2026-04-03'}])}]);
  expect(download).toHaveBeenCalledWith(expect.any(Blob),'editions-corrige.xlsx');
  expect(root.querySelector('[data-eve-rows] tr').dataset.state).toBe('matched');
});

test('final import: the signed plan is applied in batches only after the confirmation box, with resume and a results CSV',async()=>{
  handlers['data_recovery_evaluation_migration:import:inspect']=()=>({responses:46,columns:[],timezone:'Africa/Casablanca'});
  handlers['data_recovery_evaluation_migration:import:analyse']=()=>({xlsx:XLSX,filename:'import.xlsx',message:'Plan prêt.',ready:true,plan:'plan-import',signature:'sig-import',
    summary:{responses:46,to_create:45,unlinked_to_create:15,blocked:1,excluded:0},mappings:[{reference:'R-0001',decision:'include',short_name:'Merzouga',departure_date:'2026-03-14',edition_id:0,guide_ids:'',result:'À créer'}]});
  let failed=false;
  handlers['data_recovery_evaluation_migration:import:apply']=values=>{const cursor=Number(values.cursor);if(cursor===20&&!failed){failed=true;throw new Error('Résultat du lot inconnu.');}
    const next=Math.min(45,cursor+20);return {results:Array.from({length:next-cursor},(_,index)=>({reference:'R-'+(cursor+index),status:'created',evaluation_id:9000+cursor+index,edition_id:6201})),cursor:next,complete:next>=45};};
  mount();
  const root=panel('evaluation-import');
  choose('#rec-evaluation-import [data-evm-file]',[xlsx('questions.xlsx')]);await settle();
  root.querySelector('[data-evm-unlinked]').click();
  root.querySelector('[data-evm-analyse]').click();await settle();
  expect(sent('data_recovery_evaluation_migration').at(-1)).toEqual({stage:'import',mode:'analyse',workbook:'file:questions.xlsx',column:'0',timezone:'Africa/Casablanca',allow_unlinked_editions:'1'});
  expect(root.querySelector('[data-evm-rows] td:nth-child(5)').textContent).toBe('Sans édition liée');
  expect(root.querySelector('[data-evm-scope]').textContent).toContain('45 évaluation(s) à créer avec le flag Legacy, dont 15 sans édition liée.');
  const apply=root.querySelector('[data-evm-apply]');
  expect(apply.disabled).toBe(true);
  root.querySelector('[data-evm-confirm]').click();
  expect(apply.disabled).toBe(false);
  apply.click();await settle();
  expect(root.querySelector('[data-evm-progress]').textContent).toBe('Résultat du lot inconnu. Les lots terminés sont conservés.');
  expect(apply.textContent).toBe('Reprendre le Recovery');
  apply.click();await settle();
  expect(calls.filter(([,values])=>values?.mode==='apply').map(([,values,write])=>[values.cursor,values.plan,values.confirmed,write])).toEqual([['0','plan-import','1',true],['20','plan-import','1',true],['20','plan-import','1',true],['40','plan-import','1',true]]);
  expect(apply.textContent).toBe('Recovery terminé');expect(apply.disabled).toBe(true);
  expect(notice).toHaveBeenCalledWith('Évaluations importées.');
  root.querySelector('[data-evm-results]').click();
  expect(download).toHaveBeenLastCalledWith(expect.any(Blob),'evaluations-recovery-results.csv');
  const csv=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsText(download.mock.calls.at(-1)[0]);});
  expect(csv.split('\r\n')).toHaveLength(46);expect(csv.split('\r\n')[0]).toBe('reference,status,evaluation_id,edition_id');
});

test('guides: a suggestion replaces one name only and keeps the other guides',async()=>{
  handlers['data_recovery_evaluation_migration:guides:inspect']=()=>({responses:17,columns:[{index:3,label:'D · Accompagnateur'}],suggested_column:3,timezone:'Africa/Casablanca'});
  handlers['data_recovery_evaluation_migration:guides:analyse']=()=>({xlsx:XLSX,filename:'guides.xlsx',message:'1 nom à corriger.',ready:false,summary:{responses:17},
    mappings:[{mapping_id:'g2',original_name:'Test Salma, Test Yasine',corrected_names:'Test Salma, Test Yasine',responses:5,result:'1 nom à corriger',guide_ids:'42',choices:[{part:1,replacement:'Test Yassine',value:'',label:'Test Yassine (#43)'}]}],
    assignments:[{edition_id:6201,short_name:'Merzouga',departure_date:'2026-03-14',current_names:'—',suggested_names:'Test Karim',suggested_guide_ids:'41',responses:12,existing_evaluations:0,result:'À valider',approved_guide_ids:'',unresolved:false}]});
  mount();
  const root=panel('evaluation-guides');
  choose('#rec-evaluation-guides [data-evm-file]',[xlsx('editions.xlsx')]);await settle();
  expect(root.querySelector('[data-evm-column]').value).toBe('3');
  root.querySelector('[data-evm-analyse]').click();await settle();
  root.querySelector('[data-evm-rows] .rec-suggestion').click();
  expect(root.querySelector('[data-evm-rows] input').value).toBe('Test Salma; Test Yassine');
  expect(root.querySelector('[data-evm-extra] h3').textContent).toBe('Affectations des éditions à valider');
  root.querySelector('[data-evm-extra] .rec-suggestion').click();
  expect(root.querySelector('[data-evm-extra] input').value).toBe('41');
});
