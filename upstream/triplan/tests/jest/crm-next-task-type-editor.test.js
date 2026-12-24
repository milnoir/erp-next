/* CRM Next « Types de tâches » editing (#656, part 2): section editors that save the whole type through `type_save`. */
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const UNCERTAIN='Confirmation non reçue. Réessayez la même action pour vérifier l’enregistrement sans doublon.';
const FIELD_KINDS={text:'Texte court',textarea:'Texte long',number:'Nombre',select:'Choix unique',multiselect:'Choix multiples',checkbox:'Case à cocher',date:'Date',object:'Objet lié',repeater:'Groupe répétable'};
const RELATIONS={edition:'Édition',prestataire:'Prestataire',crm_page:'Page CRM'};
const ICONS={'fa-list-check':'Liste','fa-users':'Équipe','fa-clipboard-check':'Contrôle'};
const quality={id:'custom_0a1b2c3d4e5f',version:2,title:'Contrôle qualité',icon:'fa-clipboard-check',color:'#0f766e',active:true,allow_objects:true,object_types:['edition','prestataire'],
  title_rule:{enabled:true,template:'{{type}} · {{field:scope}}'},automation:{kind:'standard'},fields:[
    {id:'scope',label:'Périmètre',kind:'select',required:true,options:[{value:'trip',label:'Voyage'},{value:'provider',label:'Prestataire'}]},
    {id:'provider',label:'Prestataire contrôlé',kind:'object',object_type:'prestataire',visible_when:{field:'scope',value:'provider'}},
    {id:'checks',label:'Contrôles',kind:'repeater',fields:[{id:'point',label:'Point',kind:'text'}]}]};
const capacity={id:'capacity_increase',version:1,title:'Augmenter la capacité',icon:'fa-users',color:'#2563eb',active:true,allow_objects:true,object_types:['edition'],title_rule:{enabled:false,template:''},
  fields:[{id:'editions',label:'Éditions concernées',kind:'repeater',required:true,fields:[{id:'edition',label:'Édition à venir',kind:'object',required:true,object_type:'edition',upcoming:true},
    {id:'capacity',label:'Capacité totale souhaitée',kind:'number',required:true,min:1,max:100000,integer:true}]}],
  automation:{kind:'capacity_increase',repeater:'editions',edition:'edition',capacity:'capacity'}};
const clone=value=>JSON.parse(JSON.stringify(value));
let config,uuid;
// TaskTypes::save() in short: the expected version, then the saved definition one version later.
function store(payload){
  const old=config.type_definitions[payload.id];
  if((old?.version||0)!==payload.version)throw Object.assign(Error('Ce type a changé. Rechargez sa configuration avant de réessayer.'),{status:409,confirmed:true});
  config={...config,type_definitions:{...config.type_definitions,[payload.id]:{...clone(payload),version:payload.version+1}}};return {data:config};
}
beforeEach(()=>{
  document.body.innerHTML='<div id="host"></div>';uuid=0;
  window.crypto.randomUUID=()=>String(++uuid).padStart(8,'0')+'-aaaa-4bbb-8ccc-dddddddddddd';
  Element.prototype.getClientRects=function(){return this.closest('[hidden]')?[]:[{}];};
  config={admin:true,field_kinds:FIELD_KINDS,relation_types:RELATIONS,type_icons:ICONS,workflows:['capacity_increase'],type_definitions:{capacity_increase:clone(capacity),[quality.id]:clone(quality)}};
  window.CrmNextTaskData={config:jest.fn(async()=>config),call:jest.fn(async(_operation,payload)=>store(payload))};
  window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};
  for(const file of ['assets/crm-next/vendor/task-titles.js','assets/crm-next/task-types.js','assets/crm-next/task-type-editor.js'])window.eval(read(file));
});
async function open(type,options={}){
  const record=await window.CrmNextTaskTypeData.get(type.id),host=document.querySelector('#host');
  host.innerHTML=window.CrmNextTaskTypes.render(record);
  const controller=window.CrmNextTaskTypes.mount(host.querySelector('.task-type-workspace'),record,options);
  const block=key=>host.querySelector('[data-task-type-block="'+key+'"]');
  const edit=key=>{block(key).querySelector('[data-type-edit]').click();return block(key).querySelector('[data-type-form="'+key+'"]');};
  const save=async key=>{block(key).querySelector('[data-type-save]').click();await flush();};
  const error=key=>{const node=block(key).querySelector('[data-type-edit-error]');return node.hidden?'':node.querySelector('span').textContent;};
  return {record,controller,block,edit,save,error,host};
}
const fire=(node,type)=>node.dispatchEvent(new Event(type,{bubbles:true}));
const sent=()=>window.CrmNextTaskData.call.mock.calls.map(call=>call[1]);

test('each section saves the whole type with its draft, its version and a request key',async()=>{
  const notify=jest.fn(),onSaved=jest.fn();const {controller,block,edit,save,host}=await open(quality,{notify,onSaved});
  expect([...host.querySelectorAll('[data-type-edit]')].map(button=>button.dataset.typeEdit)).toEqual(['identity','fields','objects','title','automation']);
  const form=edit('identity');
  expect(block('identity').querySelector('[data-type-edit]').hidden).toBe(true);expect(document.activeElement).toBe(form.elements.title);expect(controller.hasDraft()).toBe(true);
  form.elements.title.value='  Contrôle qualité renforcé ';form.elements.active.value='0';
  form.elements.color.value='#abcdef';fire(form.elements.color,'input');expect(form.querySelector('[data-type-color-value]').textContent).toBe('#abcdef');
  await save('identity');
  expect(window.CrmNextTaskData.call).toHaveBeenCalledWith('type_save',{...clone(quality),title:'Contrôle qualité renforcé',color:'#abcdef',active:false},{request_key:'00000001-aaaa-4bbb-8ccc-dddddddddddd'},{write:true});
  expect(host.querySelector('#record-name').textContent).toBe('Contrôle qualité renforcé');expect([...host.querySelectorAll('.identity-name .status-cell,.identity-fact')].map(node=>node.textContent)).toEqual(['Archivé','Version 3','3 champs']);
  expect(block('identity').querySelector('[data-type-form]')).toBeNull();expect(document.activeElement).toBe(block('identity').querySelector('[data-type-edit]'));
  expect(notify).toHaveBeenCalledWith('Type enregistré.');expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({id:quality.id,version:3,active:false}));
  expect(controller.hasDraft()).toBe(false);

  // Linked objects: « none » hides the kinds; the kinds stay as chosen, as in the classic builder.
  const objects=edit('objects');objects.elements.no_objects.click();
  expect(objects.querySelector('[data-type-kinds]').hidden).toBe(true);expect(objects.querySelector('[data-type-kinds-hint]').hidden).toBe(true);
  await save('objects');
  expect(sent()[1]).toEqual({...clone(quality),version:3,title:'Contrôle qualité renforcé',color:'#abcdef',active:false,allow_objects:false});
  expect(block('objects').querySelector('[data-type-body]').textContent).toBe('Aucun objet lié : les sélecteurs d’objets sont masqués à la création.');
});

test('the fields builder adds, edits, moves and nests fields with the classic defaults',async()=>{
  const {edit,save,block}=await open(quality),form=edit('fields'),card=path=>block('fields').querySelector('[data-type-path="'+path+'"]');
  form.querySelector('[data-type-act="add-field"][data-type-parent=""]').click();
  expect(card(3).querySelector('details').open).toBe(true);expect(document.activeElement).toBe(card(3).querySelector('[data-type-f="label"]'));
  const label=card(3).querySelector('[data-type-f="label"]');label.value='Gravité';fire(label,'input');expect(card(3).querySelector('[data-type-name]').textContent).toBe('Gravité');
  const kind=card(3).querySelector('[data-type-f="kind"]');kind.value='select';fire(kind,'change');
  expect([...card(3).querySelectorAll('[data-type-option]')].map(input=>input.value)).toEqual(['Option 1']);expect(document.activeElement).toBe(card(3).querySelector('[data-type-f="kind"]'));
  card(3).querySelector('[data-type-act="add-option"]').click();
  const second=card(3).querySelector('[data-type-option="1"]');expect(document.activeElement).toBe(second);second.value='Majeure';fire(second,'input');
  card(3).querySelector('[data-type-f="required"]').click();expect(card(3).querySelector('[data-type-required]').textContent).toBe('Obligatoire');
  // Conditions read a single choice placed before, at the same level.
  const when=card(3).querySelector('[data-type-f="when"]');expect([...when.options].map(option=>option.textContent)).toEqual(['Toujours','Selon : Périmètre']);
  when.value='scope';fire(when,'change');expect(card(3).querySelector('[data-type-f="when-value"]').value).toBe('trip');
  card(3).querySelector('[data-type-act="up"]').click();
  expect(card(2).querySelector('[data-type-name]').textContent).toBe('Gravité');expect(document.activeElement).toBe(card(2).querySelector('[data-type-act="up"]'));
  // A group's sub-fields cannot be groups.
  card(3).querySelector('[data-type-act="add-field"]').click();
  expect(card('3.1').querySelector('[data-type-f="kind"]').textContent).not.toContain('Groupe répétable');
  const sub=card('3.1').querySelector('[data-type-f="label"]');sub.value='Commentaire';fire(sub,'input');
  await save('fields');
  expect(sent()[0].fields).toEqual([quality.fields[0],quality.fields[1],
    {id:'field_00000001aaaa',label:'Gravité',kind:'select',required:true,options:[{value:'option_00000002aaaa',label:'Option 1'},{value:'option_00000003aaaa',label:'Majeure'}],visible_when:{field:'scope',value:'trip'}},
    {...quality.fields[2],fields:[...quality.fields[2].fields,{id:'field_00000004aaaa',label:'Commentaire',kind:'text',required:false}]}]);
});

test('a broken condition or capacity mapping is refused before sending, and the draft stays open',async()=>{
  const {edit,save,block,error}=await open(quality),form=edit('fields');
  form.querySelector('[data-type-path="0"] [data-type-act="remove"]').click();
  expect(document.activeElement).toBe(form.querySelector('[data-type-path="0"] summary'));
  await save('fields');
  expect(error('fields')).toBe('« Prestataire contrôlé » : la condition doit utiliser un choix unique situé avant ce champ.');
  expect(block('fields').querySelector('[data-type-form]')).not.toBeNull();expect(window.CrmNextTaskData.call).not.toHaveBeenCalled();
  block('fields').querySelector('[data-type-cancel]').click();expect(block('fields').querySelectorAll('[data-type-body] > ol > li')).toHaveLength(3);

  const automation=edit('automation'),kind=automation.querySelector('[data-type-a="kind"]');kind.value='capacity_increase';fire(kind,'change');
  const repeater=automation.querySelector('[data-type-a="repeater"]');expect([...repeater.options].map(option=>option.value)).toEqual(['','checks']);
  repeater.value='checks';fire(repeater,'change');
  expect(automation.querySelector('[data-type-a="edition"]').options).toHaveLength(1);expect(document.activeElement).toBe(automation.querySelector('[data-type-a="repeater"]'));
  await save('automation');
  expect(error('automation')).toBe('Associez un groupe répétable, son édition et sa capacité, ou choisissez « Aucune automatisation ».');expect(window.CrmNextTaskData.call).not.toHaveBeenCalled();
});

test('the editor offers only the automations the application runs, and the saved one (#1618)',async()=>{
  config.workflows=[];const kinds=form=>[...form.querySelector('[data-type-a="kind"]').options].map(option=>option.value);
  expect(kinds((await open(quality)).edit('automation'))).toEqual(['standard']);
  expect(kinds((await open(capacity)).edit('automation'))).toEqual(['standard','capacity_increase']);
  config.workflows=['capacity_increase'];expect(kinds((await open(quality)).edit('automation'))).toEqual(['standard','capacity_increase']);
});

test('capacity automation keeps its mapping, and can be turned off',async()=>{
  const {edit,save}=await open(capacity),form=edit('automation');
  expect(['repeater','edition','capacity'].map(name=>form.querySelector('[data-type-a="'+name+'"]').value)).toEqual(['editions','edition','capacity']);
  await save('automation');expect(sent()[0]).toEqual(clone(capacity));
  const again=edit('automation'),kind=again.querySelector('[data-type-a="kind"]');kind.value='standard';fire(kind,'change');
  expect(again.querySelector('[data-type-a="repeater"]')).toBeNull();
  await save('automation');expect(sent()[1]).toEqual({...clone(capacity),version:2,automation:{kind:'standard'}});
});

test('the automatic title inserts variables at the caret and shows a sample',async()=>{
  const {edit,save}=await open(quality),form=edit('title'),template=form.elements.template,sample=form.querySelector('[data-type-title-sample]'),variable=form.querySelector('[data-type-variable]');
  expect(sample.textContent).toBe('Contrôle qualité · [Périmètre]');
  expect([...variable.options].map(option=>option.value)).toEqual(['','type','objects','objects:edition','objects:prestataire','field:scope','field:provider','field:checks.point']);
  template.setSelectionRange(8,8);variable.value='objects:edition';fire(variable,'change');
  expect(template.value).toBe('{{type}}{{objects:edition}} · {{field:scope}}');expect(variable.value).toBe('');expect(document.activeElement).toBe(template);
  expect(sample.textContent).toBe('Contrôle qualité[Édition] · [Périmètre]');
  form.elements.enabled.click();expect(form.querySelector('[data-type-title-editor]').hidden).toBe(true);expect(template.required).toBe(false);
  await save('title');expect(sent()[0].title_rule).toEqual({enabled:false,template:'{{type}}{{objects:edition}} · {{field:scope}}'});
});

test('an unconfirmed save freezes its section and is replayed with the same key; cancelling reads the type again',async()=>{
  const {controller,edit,save,block,error,host}=await open(quality);let answer='uncertain';
  window.CrmNextTaskData.call.mockImplementation(async(_operation,payload)=>{if(answer==='uncertain')throw Object.assign(Error(UNCERTAIN),{confirmed:false,retry:true});return store(payload);});
  const form=edit('identity');form.elements.title.value='Contrôle qualité v3';
  await save('identity');
  const button=block('identity').querySelector('[data-type-save]');
  expect(error('identity')).toBe(UNCERTAIN);expect(form.elements.title.disabled).toBe(true);expect(button.disabled).toBe(false);expect(button.title).toBe('Réessayer sans doublon');
  expect(host.querySelector('[data-type-edit="fields"]').disabled).toBe(true);expect(controller.hasDraft()).toBe(true);
  answer='saved';await save('identity');
  const [first,second]=window.CrmNextTaskData.call.mock.calls;expect(second).toEqual(first);
  expect(host.querySelector('#record-name').textContent).toBe('Contrôle qualité v3');expect(host.querySelector('[data-type-edit="fields"]').disabled).toBe(false);

  answer='uncertain';const objects=edit('objects');objects.elements.no_objects.click();await save('objects');
  const reads=window.CrmNextTaskData.config.mock.calls.length;
  block('objects').querySelector('[data-type-cancel]').click();await flush();
  expect(block('objects').querySelector('[data-type-form]')).toBeNull();expect(window.CrmNextTaskData.config.mock.calls.length).toBe(reads+1);
  expect(controller.hasDraft()).toBe(false);expect(host.querySelector('[data-type-edit="objects"]').disabled).toBe(false);
});

test('a type changed elsewhere: 409 offers a reload that keeps drafts, and changed sections are put in conflict',async()=>{
  const notify=jest.fn(),{controller,edit,save,block,error,host}=await open(quality,{notify});
  const identity=edit('identity'),title=edit('title');identity.elements.title.value='Mon titre';title.elements.template.value='{{type}} — {{field:scope}}';
  config.type_definitions[quality.id]={...clone(quality),version:3,title:'Renommé ailleurs'};
  await save('title');
  expect(error('title')).toBe('Ce type a changé. Rechargez sa configuration avant de réessayer.');expect(block('title').querySelector('[data-type-reload]').hidden).toBe(false);
  block('title').querySelector('[data-type-reload]').click();await flush();
  expect(host.querySelector('#record-name').textContent).toBe('Renommé ailleurs');expect(error('title')).toBe('');expect(title.elements.template.value).toBe('{{type}} — {{field:scope}}');
  expect(error('identity')).toBe('Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.');
  expect(block('identity').querySelector('[data-type-save]').disabled).toBe(true);expect(identity.elements.title.value).toBe('Mon titre');
  await save('title');expect(sent()[1]).toMatchObject({version:3,title:'Renommé ailleurs',title_rule:{enabled:true,template:'{{type}} — {{field:scope}}'}});
  // A newer version from the list: an open section it changed is put in conflict too.
  const automation=edit('automation');
  controller.sync(window.CrmNextTaskTypeData.record({...clone(quality),version:9,automation:{kind:'capacity_increase'}},config));
  expect(error('automation')).toBe('Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.');expect(automation.isConnected).toBe(true);
  block('identity').querySelector('[data-type-cancel]').click();expect(block('identity').querySelector('[data-type-body]').textContent).toContain('Version9');
});

test('the preview follows the fields being edited, and the saved type again on cancel',async()=>{
  const destroy=jest.fn();window.CrmNextTaskFields={mount:jest.fn(()=>({destroy}))};
  const {edit,block}=await open(quality),last=()=>window.CrmNextTaskFields.mount.mock.calls.at(-1)[1];
  block('preview').querySelector('[data-type-preview]').click();expect(last().definition.fields).toHaveLength(3);
  const form=edit('fields');form.querySelector('[data-type-act="add-field"][data-type-parent=""]').click();
  expect(last().definition.fields).toHaveLength(4);expect(block('preview').textContent).toContain('Aperçu avec les champs en cours de modification.');
  block('fields').querySelector('[data-type-cancel]').click();
  expect(last().definition.fields).toHaveLength(3);expect(block('preview').textContent).not.toContain('Aperçu avec les champs');
});

test('a save in flight keeps the record and blocks other sections',async()=>{
  let finish;window.CrmNextTaskData.call.mockImplementation((_operation,payload)=>new Promise(resolve=>{finish=()=>resolve(store(payload));}));
  const {controller,edit,block,host}=await open(quality),form=edit('identity');
  block('identity').querySelector('[data-type-save]').click();await flush();
  expect(controller.busy()).toBe(true);expect(controller.destroy()).toBe(false);expect(form.getAttribute('aria-busy')).toBe('true');
  expect(block('identity').querySelector('[data-type-save]').getAttribute('aria-busy')).toBe('true');expect(host.querySelector('[data-type-edit="fields"]').disabled).toBe(true);
  finish();await flush();
  expect(controller.busy()).toBe(false);expect(controller.hasDraft()).toBe(false);expect(controller.destroy()).toBe(true);
});

test('a blank type starts as the classic builder does',()=>{
  const E=window.CrmNextTaskTypeEditor,draft=E.blank({type_icons:ICONS});
  expect(draft).toEqual({id:'custom_00000001aaaa',version:0,title:'',name:'',icon:'fa-list-check',color:'#2563eb',active:true,allow_objects:true,object_types:[],fields:[],title_rule:{enabled:false,template:''},automation:{kind:'standard'},catalogue:{type_icons:ICONS}});
  expect(E.form('identity',draft,{},{create:true})).not.toContain('name="active"');
  expect(E.part('objects',quality)).toBe(JSON.stringify([true,['edition','prestataire']]));
});
