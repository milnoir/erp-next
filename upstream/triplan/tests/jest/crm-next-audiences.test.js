const fs=require('fs');
const path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../../assets/crm-next/audiences-page.js'),'utf8');
const rules=(extra={})=>({leads:{kinds:[],destinations:[],activities:[],editions:[],statuses:[],payments:[],origins:[],score:0,...(extra.leads||{})},
  contacts:{cities:[],consent:[],last_trip:{mode:'',months:0},last_click:{mode:'',days:0},last_reply:{mode:'',days:0},interest:{destinations:[],near:[]},...(extra.contacts||{})},exclude:{editions:[],...(extra.exclude||{})}});
const audience=(id,name,extra={})=>({id,name,kind:'dynamic',rules:rules(extra.rules||{}),count:120,counted_at:'2026-12-08T10:00:00Z',updated_at:'2026-12-08T10:00:00Z',updated_by:'Admin Triplan',...extra,...(extra.rules?{rules:rules(extra.rules)}:{})});
const options={kinds:[{value:'group_trip',label:'Voyages de groupe'},{value:'activity',label:'Activités'}],statuses:[{value:'past_trip',label:'Voyage terminé'},{value:'new',label:'Non traité'}],
  payments:[{value:'paid',label:'Payé'}],channels:[{value:'email',label:'Email'},{value:'whatsapp',label:'WhatsApp'}],topics:[{value:'group_trips',label:'Voyages en groupe'}],
  destinations:[{value:40,label:'Merzouga'}],activities:[{value:90,label:'Surf'}],editions:[{value:400,label:'Merzouga · 12/01/2027'}],origins:[{value:'ig',label:'ig (498)'}],cities:[{value:'Rabat',label:'Rabat'}]};
const preview=(extra={})=>({count:9290,excluded:{editions:0,blacklist:16},reachable:20,topic:'',weekly_cap:2,
  channels:{email:{label:'Email',count:20,reasons:[{reason:'no_consent',label:'Sans consentement',count:9175}]},whatsapp:{label:'WhatsApp',count:0,reasons:[]}},
  sample:[{id:205699,name:'Claude QA',city:'Casablanca',email:true,whatsapp:false}],...extra});
let host,request,notice,confirm,list;

beforeEach(()=>{
  jest.useRealTimers();
  document.body.innerHTML='<div id="page"></div>';host=document.querySelector('#page');
  history.replaceState(null,'','/CRM/audiences');
  window.TriplanNextConfig={baseUrl:'/CRM/'};
  list={audiences:[audience(3,'Anciens voyageurs',{rules:{leads:{kinds:['group_trip'],statuses:['past_trip']},contacts:{cities:['Rabat']}}}),audience(5,'Surf')],can_prepare:true,weekly_cap:2};
  notice=jest.fn();confirm=jest.fn().mockResolvedValue(true);
  request=jest.fn(async(operation,signal,fields)=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    if(operation==='preview')return preview();
    if(operation==='save')return {...list,audience:{...audience(Number(fields.id)||7,fields.name,{rules:JSON.parse(fields.rules)}),updated_at:'2026-12-09T09:00:00Z'},audiences:list.audiences};
    if(operation==='delete')return {...list,audiences:list.audiences.filter(item=>item.id!==Number(fields.id))};
    throw Error('unexpected '+operation);
  });
  delete window.TriplanNextAudiences;window.eval(source);
});
const mount=async()=>{const page=window.TriplanNextAudiences.mount(host,{request,notice,confirm});await page.ready;await wait();return page;};
const wait=(ms=500)=>new Promise(resolve=>setTimeout(resolve,ms));
const q=selector=>host.querySelector(selector);
// French numbers group thousands with a narrow no-break space.
const text=node=>node.textContent.replace(/\s/g,' ').trim();
const texts=selector=>[...host.querySelectorAll(selector)].map(text);
const calls=operation=>request.mock.calls.filter(call=>call[0]===operation);

test('the list shows each audience with its criteria and count; the first one opens with its preview (#963)',async()=>{
  await mount();
  expect(texts('.audience-item-name')).toEqual(['Anciens voyageurs','Surf']);
  expect(texts('.audience-item-rules')).toEqual(['Voyages de groupe · Voyage terminé · Rabat','Tous les contacts']);
  expect(texts('.audience-item-meta')[1]).toBe('120 contacts · le 08/12/2026');
  expect(q('[data-audience-open="3"]').getAttribute('aria-current')).toBe('true');
  expect(new URL(location.href).searchParams.get('audience')).toBe('3');
  expect(q('input[name="name"]').value).toBe('Anciens voyageurs');
  expect([...q('select[data-rule="statuses"]').selectedOptions].map(option=>option.value)).toEqual(['past_trip']);
  expect([...q('select[data-rule="cities"]').selectedOptions].map(option=>option.value)).toEqual(['Rabat']);
  // The preview of the saved criteria, for any topic, and the saved audience's fresh count.
  expect(JSON.parse(calls('preview')[0][2].rules).leads.statuses).toEqual(['past_trip']);
  expect(calls('preview')[0][2]).toEqual(expect.objectContaining({topic:'',id:'3'}));
  expect(text(q('.audience-total'))).toBe('9 290contacts');
  expect(q('.audience-preview .audience-meta').textContent).toBe('Exclus : 16 contacts en liste noire');
  expect(texts('.audience-channel h4')).toEqual(['Joignables par email20','Joignables sur WhatsApp0']);
  expect(texts('.audience-channel li')).toEqual(['Sans consentement9 175']);
  expect(text(q('[data-preview-status]'))).toBe('9 290 contacts, 20 joignables par email, 0 sur WhatsApp.');
  expect(q('.audience-sample a').getAttribute('href')).toBe('/CRM/contacts/?contact_id=205699');
  expect(texts('.audience-item-meta')[0]).toMatch(/^9 290 contacts · le /);
  // Nothing changed yet: nothing to save.
  expect(q('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
});

test('changing a criterion previews again; saving sends the name, the criteria and the version read (#963)',async()=>{
  await mount();
  const select=q('select[data-rule="payments"]');select.options[0].selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));
  expect(q('button[type="submit"]').hasAttribute('aria-disabled')).toBe(false);
  expect(q('.audience-preview-body').classList.contains('is-stale')).toBe(true);
  await wait();
  expect(JSON.parse(calls('preview').at(-1)[2].rules).leads.payments).toEqual(['paid']);
  const trip=q('[data-trip-mode]');trip.value='within';trip.dispatchEvent(new Event('change',{bubbles:true}));
  expect(q('.audience-months').hidden).toBe(false);
  q('[data-audience-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(0);
  const sent=calls('save')[0][2];
  expect(sent).toEqual(expect.objectContaining({id:'3',name:'Anciens voyageurs',version:'2026-12-08T10:00:00Z'}));
  expect(JSON.parse(sent.rules).contacts.last_trip).toEqual({mode:'within',months:12});
  expect(notice).toHaveBeenCalledWith('Audience enregistrée.');
  expect(q('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
  expect(document.activeElement).toBe(q('button[type="submit"]'));
  // A name is required before anything is sent.
  q('input[name="name"]').value='  ';q('input[name="name"]').dispatchEvent(new Event('input',{bubbles:true}));
  q('[data-audience-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  expect(q('.audience-error').textContent).toBe('Donnez un nom à l’audience.');
  expect(calls('save')).toHaveLength(1);
});

test('« Score au moins » previews, is saved with the audience and shows in its summary (#992)',async()=>{
  list.audiences[1].rules.leads.score=60;await mount();
  expect(texts('.audience-item-rules')).toEqual(['Voyages de groupe · Voyage terminé · Rabat','Score au moins 60']);
  const field=q('[data-lead-score]');expect(field.value).toBe('');
  field.value='140';field.dispatchEvent(new Event('input',{bubbles:true}));await wait();
  expect(JSON.parse(calls('preview').at(-1)[2].rules).leads.score).toBe(100);
  field.value='70';field.dispatchEvent(new Event('input',{bubbles:true}));
  q('[data-audience-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);
  expect(JSON.parse(calls('save')[0][2].rules).leads.score).toBe(70);
});

test('unsaved criteria ask before another audience opens; a new audience starts from everyone (#963)',async()=>{
  await mount();
  q('input[name="name"]').value='Anciens voyageurs 2026';q('input[name="name"]').dispatchEvent(new Event('input',{bubbles:true}));
  confirm.mockResolvedValueOnce(false);
  q('[data-audience-open="5"]').click();await wait(0);
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Abandonner les modifications ?'}));
  expect(q('input[name="name"]').value).toBe('Anciens voyageurs 2026');
  q('[data-audience="new"]').click();await wait(0);
  expect(q('input[name="name"]').value).toBe('');
  expect(document.activeElement).toBe(q('input[name="name"]'));
  expect(new URL(location.href).searchParams.get('audience')).toBeNull();
  expect(q('[data-audience="delete"]')).toBeNull();
  await wait();
  expect(JSON.parse(calls('preview').at(-1)[2].rules)).toEqual(rules());
  expect(calls('preview').at(-1)[2]).toEqual(expect.objectContaining({type:'dynamic',list:''}));
});

test('engagement criteria: last click and last reply within or not for N days (#963)',async()=>{
  await mount();
  expect(q('[data-engagement="last_click"]').closest('.audience-trip').querySelector('.audience-months').hidden).toBe(true);
  const click=q('[data-engagement="last_click"]');click.value='within';click.dispatchEvent(new Event('change',{bubbles:true}));
  expect(click.closest('.audience-trip').querySelector('.audience-months').hidden).toBe(false);
  const reply=q('[data-engagement="last_reply"]');reply.value='not_within';reply.dispatchEvent(new Event('change',{bubbles:true}));
  const days=q('[data-engagement-days="last_reply"]');days.value='900';days.dispatchEvent(new Event('input',{bubbles:true}));
  await wait();
  const sent=JSON.parse(calls('preview').at(-1)[2].rules).contacts;
  expect(sent.last_click).toEqual({mode:'within',days:30});
  expect(sent.last_reply).toEqual({mode:'not_within',days:365});
});

test('the people interested in a destination, or who already went near it, are two more criteria (#988)',async()=>{
  list.audiences.push(audience(6,'Départ Merzouga',{rules:{contacts:{interest:{destinations:[40],near:[41,42]}}}}));
  await mount();
  expect(texts('.audience-item-rules').at(-1)).toBe('Intéressés par Merzouga · Anciens voyageurs de 2 destinations');
  const choose=(key,value)=>{const input=q('[data-rule-key="'+key+'"]');[...input.options].forEach(option=>{option.selected=option.value===value;});input.dispatchEvent(new Event('change',{bubbles:true}));};
  expect(q('[data-rule-key="interest"]').dataset.placeholder).toBe('Indifférent');
  choose('interest','40');await wait();
  expect(JSON.parse(calls('preview').at(-1)[2].rules)).toEqual(rules({leads:{kinds:['group_trip'],statuses:['past_trip']},contacts:{cities:['Rabat'],interest:{destinations:[40],near:[]}}}));
  choose('near','40');await wait();
  expect(JSON.parse(calls('preview').at(-1)[2].rules).contacts.interest).toEqual({destinations:[40],near:[40]});
});

test('a new imported list reads pasted text or a file, previews what it recognized and creates the list (#963, #974)',async()=>{
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    if(operation==='preview')return fields.type==='fixed'&&!fields.id?preview({count:2,import:{addresses:4,matched:2,unknown:1,shared:1,undeliverable:1,unknown_sample:['inconnu@example.com'],undeliverable_sample:['sara@gmial.com']}}):preview();
    if(operation==='save'){const item=audience(9,fields.name,{kind:'fixed',count:2,created_at:'2026-12-09T09:00:00Z',created_by:'Admin Triplan',origin:{type:'import',file:fields.file,addresses:4,matched:2,unknown:1,shared:1,undeliverable:1}});return {...list,audiences:[...list.audiences,item],audience:item};}
    throw Error('unexpected '+operation);
  });
  await mount();
  q('[data-audience="new"]').click();await wait(0);
  const fixed=q('input[name="audience-type"][value="fixed"]');fixed.checked=true;fixed.dispatchEvent(new Event('change',{bubbles:true}));
  expect(document.activeElement).toBe(q('input[name="audience-type"][value="fixed"]'));
  expect(q('select[data-rule="kinds"]')).toBeNull();
  expect(q('select[data-rule="editions"]')).not.toBeNull();
  expect(text(q('button[type="submit"]'))).toBe('Créer la liste');
  const area=q('[data-import-list]');area.value='nadia@example.com\n06 12 34 56 78\ninconnu@example.com';area.dispatchEvent(new Event('input',{bubbles:true}));
  await wait();
  expect(calls('preview').at(-1)[2]).toEqual(expect.objectContaining({type:'fixed',id:'',list:'nadia@example.com\n06 12 34 56 78\ninconnu@example.com'}));
  expect(text(q('.audience-import .audience-reach'))).toBe('2 adresses reconnues sur 4');
  expect(texts('.audience-import li')).toEqual(['Sans contact dans le CRM1','Partagées par plusieurs contacts1','Domaine sans messagerie1']);
  expect(texts('.audience-import .audience-meta')).toEqual(['Inconnues : inconnu@example.com','Sans messagerie : sara@gmial.com']);
  // A file replaces the text and keeps its name.
  const file=q('[data-import-file]');
  Object.defineProperty(file,'files',{configurable:true,value:[{name:'salon.csv',size:40,text:async()=>'Nom;Email\nNadia;nadia@example.com'}]});
  file.dispatchEvent(new Event('change',{bubbles:true}));await wait(0);
  expect(q('[data-import-list]').value).toBe('Nom;Email\nNadia;nadia@example.com');
  expect(q('[data-import-file-name]').textContent).toBe('salon.csv');
  q('input[name="name"]').value='Salon du voyage';q('input[name="name"]').dispatchEvent(new Event('input',{bubbles:true}));
  q('[data-audience-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(0);
  expect(calls('save')[0][2]).toEqual(expect.objectContaining({id:'',name:'Salon du voyage',type:'fixed',list:'Nom;Email\nNadia;nadia@example.com',file:'salon.csv'}));
  expect(notice).toHaveBeenCalledWith('Liste créée : 2 contacts.');
  // Saved: where it came from instead of its text, and the list item says so.
  expect(q('[data-import-list]')).toBeNull();
  expect(q('input[name="audience-type"]')).toBeNull();
  expect(text(q('.audience-origin'))).toBe('Importée le 09/12/2026 depuis salon.csv par Admin Triplan : 2 adresses reconnues sur 4, 1 inconnue, 1 sans messagerie. Ses membres ne changent plus ; les exclusions s’appliquent à chaque utilisation.');
  expect(texts('.audience-item-rules').at(-1)).toBe('Liste importée · salon.csv');
  expect(q('[data-audience="snapshot"]')).toBeNull();
  await wait();
  expect(calls('preview').at(-1)[2]).toEqual(expect.objectContaining({id:'9',list:''}));
});

test('a file too heavy is refused before it is read (#963)',async()=>{
  await mount();
  q('[data-audience="new"]').click();await wait(0);
  const fixed=q('input[name="audience-type"][value="fixed"]');fixed.checked=true;fixed.dispatchEvent(new Event('change',{bubbles:true}));
  const read=jest.fn();
  const file=q('[data-import-file]');
  Object.defineProperty(file,'files',{configurable:true,value:[{name:'big.csv',size:3000000,text:read}]});
  file.dispatchEvent(new Event('change',{bubbles:true}));await wait(0);
  expect(read).not.toHaveBeenCalled();
  expect(q('.audience-error').textContent).toBe('Fichier trop lourd : 2 Mo au plus.');
});

test('« Figer » freezes the saved audience into a fixed list and opens it (#963)',async()=>{
  const frozen=audience(11,'Anciens voyageurs (figée le 09/12/2026)',{kind:'fixed',count:9290,created_at:'2026-12-09T09:00:00Z',created_by:'Admin Triplan',origin:{type:'snapshot',audience_id:3,audience_name:'Anciens voyageurs'}});
  request.mockImplementation(async(operation)=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    if(operation==='preview')return preview();
    if(operation==='snapshot')return {...list,audiences:[...list.audiences,frozen],audience:frozen};
    throw Error('unexpected '+operation);
  });
  await mount();
  // Unsaved changes are saved first.
  q('input[name="name"]').value='Anciens voyageurs bis';q('input[name="name"]').dispatchEvent(new Event('input',{bubbles:true}));
  expect(q('[data-audience="snapshot"]').getAttribute('aria-disabled')).toBe('true');
  q('[data-audience="snapshot"]').click();await wait(0);
  expect(calls('snapshot')).toHaveLength(0);
  expect(q('.audience-error').textContent).toBe('Enregistrez d’abord les modifications, puis figez l’audience.');
  q('input[name="name"]').value='Anciens voyageurs';q('input[name="name"]').dispatchEvent(new Event('input',{bubbles:true}));
  q('[data-audience="snapshot"]').click();await wait(0);
  expect(calls('snapshot')[0][2]).toEqual({id:'3'});
  expect(notice.mock.calls.at(-1)[0].replace(/\s/g,' ')).toBe('Liste figée : 9 290 contacts.');
  expect(new URL(location.href).searchParams.get('audience')).toBe('11');
  expect(text(q('.audience-origin'))).toMatch(/^Figée le 09\/12\/2026 par Admin Triplan depuis « Anciens voyageurs »\./);
  expect(texts('.audience-item-rules').at(-1)).toBe('Figée depuis « Anciens voyageurs »');
  expect(document.activeElement).toBe(q('[data-audience-open="11"]'));
});

test('deleting asks first, then opens the next audience (#963)',async()=>{
  await mount();
  q('[data-audience="delete"]').click();await wait(0);
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Supprimer l’audience « Anciens voyageurs » ?'}));
  expect(calls('delete')[0][2]).toEqual({id:'3'});
  expect(notice).toHaveBeenCalledWith('Audience supprimée.');
  expect(texts('.audience-item-name')).toEqual(['Surf']);
  expect(q('input[name="name"]').value).toBe('Surf');
});

test('without the prepare right the page only reads; a failed preview offers a retry (#963)',async()=>{
  list={...list,can_prepare:false};
  request.mockImplementation(async operation=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    throw Error('Audiences indisponibles. Réessayez.');
  });
  history.replaceState(null,'','/CRM/audiences?audience=5');
  await mount();
  expect(q('[data-audience="new"]')).toBeNull();
  expect(q('input[name="name"]').value).toBe('Surf');
  expect(q('input[name="name"]').disabled).toBe(true);
  expect(q('select[data-rule="kinds"]').disabled).toBe(true);
  expect(q('button[type="submit"]')).toBeNull();
  expect(q('.audience-note').textContent).toContain('Lecture seule');
  expect(q('.audience-preview .audience-error').textContent).toBe('Audiences indisponibles. Réessayez.');
  request.mockImplementation(async operation=>operation==='preview'?preview({count:1}):list);
  q('[data-audience="preview"]').click();await wait(50);
  expect(text(q('.audience-total'))).toBe('1contact');
});
