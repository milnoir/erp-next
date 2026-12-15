/**
 * The shared creation dialog (create-wizards.js) and the forms an application or a module registers with
 * CrmCreate.register(kind, form) (#1187 part 5, docs/crm-next-core.md « Record types »). Portable: core files and
 * neutral forms only. Triplan's forms are in crm-next-create-wizards-triplan.test.js.
 */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const source=read('create-wizards.js'),transport=read('transport.js'),segments=read('vendor/segments.js');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const reply=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
let confirm,notice,segmentListeners,answers;
beforeAll(()=>{const add=jest.spyOn(document,'addEventListener');window.eval(segments);segmentListeners=add.mock.calls.slice();add.mockRestore();});
afterAll(()=>{for(const args of segmentListeners)document.removeEventListener(...args);window.CrmNextUiSegments=undefined;});
beforeEach(()=>{
  jest.useFakeTimers();document.body.innerHTML='<button id="opener">Créer</button>';document.querySelector('#opener').focus();
  window.CrmNextConfig={ajaxUrl:'/ajax',nonce:'nonce',user:{id:7}};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextMotion={animate:jest.fn()};
  answers={config:{groups:[{value:'a',label:'Groupe A'},{value:'b',label:'Groupe B'}]},lookup:{items:[{id:3,label:'Client trois'}],more:false},create:{id:40,message:'Créée'}};
  window.fetch=jest.fn(async(_url,{body})=>reply(answers[body.get('operation')]));
  window.eval(transport);window.eval(source);confirm=jest.fn(async()=>true);notice=jest.fn();window.CrmCreate.configure({confirm,notify:notice,action:'app_creation'});
});
afterEach(()=>{window.CrmCreate.destroy();delete window.CrmCreate;delete window.fetch;jest.useRealTimers();});
const $=selector=>document.querySelector(selector);
const input=(name,value)=>{const item=$(`[name="${name}"]`);item.value=value;item.dispatchEvent(new Event('input',{bubbles:true}));item.dispatchEvent(new Event('change',{bubbles:true}));};
const submit=()=>$('form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
const calls=operation=>fetch.mock.calls.filter(call=>call[1].body.get('operation')===operation).map(call=>Object.fromEntries(call[1].body));

test('a kind without a registered form does not open',async()=>{
  await expect(window.CrmCreate.open('note')).rejects.toThrow('Type de création indisponible.');
  expect(window.CrmCreate.isOpen()).toBe(false);
});

test('a form that only names its title asks a « Titre » and sends it through the application\'s creation request',async()=>{
  window.CrmCreate.register('note',{title:'Créer une note'});
  const onCreated=jest.fn(),completion=window.CrmCreate.open('note',{onCreated});await flush();
  expect($('h2').textContent).toBe('Créer une note');expect($('[type="submit"]').textContent).toBe('Créer');
  expect(calls('config')).toEqual([expect.objectContaining({action:'app_creation',type:'note',operation:'config',nonce:'nonce'})]);
  expect($('[name="title"]').required).toBe(true);expect($('[name="title"]').value).toBe('');
  input('title','Relance');submit();await flush();
  expect(calls('create')).toEqual([expect.objectContaining({action:'app_creation',type:'note',payload:JSON.stringify({title:'Relance'}),request_id:expect.any(String)})]);
  expect(await completion).toMatchObject({id:40});expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({id:40}));
  expect(notice).toHaveBeenCalledWith('Créée','success');expect(document.activeElement.id).toBe('opener');
});

test('title and submit follow the state; opening values are the defaults, the caller\'s, then the form\'s adjustments',async()=>{
  const prepare=jest.fn((values,input)=>{if(input.copy)values.title=values.source+' (copie)';});
  window.CrmCreate.register('note',{title:state=>state.values.copy?'Copier la note':'Créer une note',submit:state=>state.values.copy?'Copier':'',
    defaults:input=>({title:'',source:'',copy:false,seen:Object.keys(input).join()}),prepare});
  window.CrmCreate.open('note',{defaults:{copy:true,source:'Relance'}});await flush();
  expect($('h2').textContent).toBe('Copier la note');expect($('[type="submit"]').textContent).toBe('Copier');
  expect(prepare).toHaveBeenCalledWith(expect.objectContaining({copy:true,source:'Relance',seen:'copy,source'}),{copy:true,source:'Relance'});
  expect($('[name="title"]').value).toBe('Relance (copie)');
  await window.CrmCreate.close();window.CrmCreate.open('note');await flush();
  expect($('h2').textContent).toBe('Créer une note');expect($('[type="submit"]').textContent).toBe('Créer');
});

test('a form\'s own metadata, fields, payload and request replace the core ones',async()=>{
  const create=jest.fn(async()=>({id:41})),load=jest.fn(async()=>({groups:[{value:'x',label:'X'}]}));
  window.CrmCreate.register('note',{title:'Créer une note',defaults:()=>({label:'',groups:[]}),load,create,
    render:({body,field,choiceRow,state})=>{field(body,'Libellé','label',{required:true});choiceRow(body,'Groupes','groups',state.metadata.groups,true);},
    payload:({values})=>{if(!values.groups.length)throw Error('Choisissez un groupe.');return {label:values.label.trim(),groups:values.groups};}});
  const completion=window.CrmCreate.open('note');await flush();
  expect(load).toHaveBeenCalledWith(expect.any(AbortSignal),{label:'',groups:[]});expect(calls('config')).toHaveLength(0);
  input('label',' Relance ');submit();await flush();expect($('.next-create-error').textContent).toBe('Choisissez un groupe.');expect(create).not.toHaveBeenCalled();
  $('[name="groups"]').click();await flush();submit();await flush();
  expect(create).toHaveBeenCalledWith({label:'Relance',groups:['x']},expect.any(String));expect(calls('create')).toHaveLength(0);expect(await completion).toMatchObject({id:41});
});

test('the mode row keeps its node through renders and lets the form adjust its values first',async()=>{
  const seen=[];
  window.CrmCreate.register('note',{title:'Créer une note',defaults:()=>({mode:'one',items:['a']}),
    render:({body,node,modeRow,state})=>{modeRow('Quantité',[['one','Une'],['many','Plusieurs']],({values})=>{if(values.mode==='many')values.items.push('b');});seen.push(state.values.items.length);body.append(node('p','count',String(state.values.items.length)));}});
  window.CrmCreate.open('note');await flush();
  const group=$('.next-create-mode');group.dispatchEvent(new CustomEvent('segmentchange',{detail:{value:'many'}}));await flush();
  expect($('.next-create-mode')).toBe(group);expect($('.count').textContent).toBe('2');expect(seen).toEqual([1,2]);expect(window.CrmCreate.hasDraft()).toBe(true);
});

test('a lookup searches through the form\'s kind with its placeholder and minimum length',async()=>{
  const chosen=jest.fn();
  window.CrmCreate.register('note',{title:'Créer une note',defaults:()=>({client:''}),
    render:({body,lookup})=>{lookup(body,'Client','client',null,item=>chosen(item),{placeholder:'Nom du client…',minLength:3});lookup(body,'Autre','other',null,()=>{});}});
  window.CrmCreate.open('note');await flush();
  const [search,other]=document.querySelectorAll('[type="search"]');expect(search.placeholder).toBe('Nom du client…');expect(other.placeholder).toBe('Rechercher…');
  search.focus();search.value='Cl';search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(250);await flush();
  expect(document.body.textContent).toContain('Saisissez au moins 3 caractères.');expect(calls('lookup')).toHaveLength(0);
  search.value='Cli';search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(250);await flush();
  expect(calls('lookup')).toEqual([expect.objectContaining({type:'note',kind:'client',search:'Cli',page:'1'})]);
  document.querySelector('.contact-link-results button').click();await flush();expect(chosen).toHaveBeenCalledWith(expect.objectContaining({id:3,label:'Client trois'}));
  other.focus();await flush();expect(calls('lookup')).toHaveLength(2);
});

test('a child creation opens over the form, hands its result back and shows the form again with its draft',async()=>{
  const done=jest.fn();
  window.CrmCreate.register('client',{title:'Créer un client'});
  window.CrmCreate.register('note',{title:'Créer une note',
    render:({body,field,button,child,state})=>{field(body,'Titre','title');body.append(button('Nouveau client','text-button',()=>void child('client',result=>{done(result);state.values.client=result.id;})));}});
  const completion=window.CrmCreate.open('note');await flush();input('title','Brouillon');
  [...document.querySelectorAll('button')].find(item=>item.textContent==='Nouveau client').click();await flush();
  expect($('h2').textContent).toBe('Créer un client');await window.CrmCreate.close();await flush();
  expect($('h2').textContent).toBe('Créer une note');expect($('[name="title"]').value).toBe('Brouillon');expect(done).not.toHaveBeenCalled();
  [...document.querySelectorAll('button')].find(item=>item.textContent==='Nouveau client').click();await flush();input('title','Client neuf');submit();await flush();
  expect(done).toHaveBeenCalledWith(expect.objectContaining({id:40}));expect($('h2').textContent).toBe('Créer une note');expect($('[name="title"]').value).toBe('Brouillon');
  expect(calls('create').map(call=>call.type)).toEqual(['client']);expect(window.CrmCreate.isOpen()).toBe(true);
  await window.CrmCreate.close();expect(await completion).toBeNull();
});

test('a form registered later replaces the earlier one of the same kind',async()=>{
  window.CrmCreate.register('note',{title:'Créer une note'});
  window.CrmCreate.register('note',{title:'Nouvelle note',render:({body,field})=>field(body,'Sujet','subject',{required:true}),payload:({values})=>({subject:values.subject})});
  window.CrmCreate.open('note');await flush();
  expect($('h2').textContent).toBe('Nouvelle note');expect($('[name="title"]')).toBeNull();input('subject','Atlas');submit();await flush();
  expect(calls('create')[0].payload).toBe(JSON.stringify({subject:'Atlas'}));
});

test('without an application action, a form that needs the creation request refuses and sends nothing (#1296)',async()=>{
  window.CrmCreate.configure({action:''});window.CrmCreate.register('note',{title:'Créer une note'});
  const completion=window.CrmCreate.open('note');await flush();
  expect(fetch).not.toHaveBeenCalled();expect($('.next-create-error').textContent).toBe('Requête de création indisponible.');
  expect($('.next-create-body button').textContent).toBe('Réessayer');expect(window.CrmCreate.hasDraft()).toBe(false);
  expect(await window.CrmCreate.close()).toBe(true);expect(await completion).toBeNull();
  // A form that loads and creates through its own requests needs no application action.
  window.CrmCreate.register('memo',{title:'Créer un mémo',load:async()=>({}),create:async()=>({id:41})});
  const own=window.CrmCreate.open('memo');await flush();input('title','Relance');submit();await flush();
  expect(fetch).not.toHaveBeenCalled();expect(await own).toMatchObject({id:41});
});

test('the core request keeps an unknown result uncertain with the same key; a refusal takes a fresh key',async()=>{
  window.CrmCreate.register('note',{title:'Créer une note'});
  const normal=fetch.getMockImplementation();let next=[()=>Promise.reject(Error('Network')),()=>Promise.resolve(reply({message:'Titre refusé'},422))];
  fetch.mockImplementation((url,options)=>options.body.get('operation')==='create'&&next.length?next.shift()():normal(url,options));
  const completion=window.CrmCreate.open('note');await flush();input('title','Relance');submit();await flush();
  expect($('.next-create-body').inert).toBe(true);expect($('[type="submit"]').textContent).toBe('Réessayer la confirmation');
  submit();await flush();expect(calls('create')[1].request_id).toBe(calls('create')[0].request_id);
  expect($('.next-create-body').inert).toBe(false);expect($('.next-create-error').textContent).toBe('Titre refusé');
  submit();await flush();expect(calls('create')[2].request_id).not.toBe(calls('create')[1].request_id);expect(await completion).toMatchObject({id:40});
});
