/* CRM Next « Types de tâches » record (#656, part 1): the classic catalogue read from `config`, administrators only. Editing: crm-next-task-type-editor.test.js. */
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const FIELD_KINDS={text:'Texte court',textarea:'Texte long',number:'Nombre',select:'Choix unique',multiselect:'Choix multiples',checkbox:'Case à cocher',date:'Date',object:'Objet lié',repeater:'Groupe répétable'};
const RELATIONS={edition:'Édition',prestataire:'Prestataire',crm_page:'Page CRM'};
const ICONS={'fa-users':'Équipe','fa-clipboard-check':'Contrôle'};
const quality={id:'custom_0a1b2c3d4e5f',version:2,title:'Contrôle qualité',icon:'fa-clipboard-check',color:'#0f766e',active:true,allow_objects:true,object_types:['edition','prestataire'],
  title_rule:{enabled:true,template:'{{type}} · {{field:scope}}'},automation:{kind:'standard'},fields:[
    {id:'scope',label:'Périmètre',kind:'select',required:true,options:[{value:'trip',label:'Voyage'},{value:'provider',label:'Prestataire'}]},
    {id:'provider',label:'Prestataire contrôlé',kind:'object',object_type:'prestataire',visible_when:{field:'scope',value:'provider'}},
    {id:'checks',label:'Contrôles',kind:'repeater',fields:[{id:'point',label:'Point',kind:'text',help:'Un point par ligne'}]}]};
const capacity={id:'capacity_increase',version:1,title:'Augmenter la capacité',icon:'fa-users',color:'#2563eb',active:true,allow_objects:true,object_types:['edition'],title_rule:{enabled:false,template:''},
  fields:[{id:'editions',label:'Éditions concernées',kind:'repeater',required:true,fields:[{id:'edition',label:'Édition à venir',kind:'object',required:true,object_type:'edition',upcoming:true},
    {id:'capacity',label:'Capacité totale souhaitée',kind:'number',required:true,min:1,max:100000,integer:true}]}],
  automation:{kind:'capacity_increase',repeater:'editions',edition:'edition',capacity:'capacity'}};
const archived={id:'custom_ffffffffffff',version:3,title:'',icon:'fa-users" onclick="x',color:'red',active:false,allow_objects:false,object_types:[],fields:[],title_rule:{enabled:false,template:''},automation:{kind:'standard'}};
let config;
beforeEach(()=>{
  document.body.innerHTML='<div id="host"></div>';
  config={admin:true,field_kinds:FIELD_KINDS,relation_types:RELATIONS,type_icons:ICONS,type_definitions:{capacity_increase:capacity,[quality.id]:quality,[archived.id]:archived}};
  window.CrmNextTaskData={config:jest.fn(async()=>config)};window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};
  window.eval(read('assets/crm-next/vendor/task-titles.js'));window.eval(read('assets/crm-next/task-types.js'));
});
async function open(type,options={}){
  const record=await window.CrmNextTaskTypeData.get(type.id),host=document.querySelector('#host');
  host.innerHTML=window.CrmNextTaskTypes.render(record);
  const controller=window.CrmNextTaskTypes.mount(host.querySelector('.task-type-workspace'),record,options);
  const block=key=>host.querySelector('[data-task-type-block="'+key+'"] [data-type-body]');
  return {record,controller,block,host};
}

test('the catalogue is read fresh, for administrators only, with list summaries',async()=>{
  const {types}=await window.CrmNextTaskTypeData.context();
  expect(window.CrmNextTaskData.config).toHaveBeenCalledWith({fresh:true,signal:undefined});
  expect(types.map(type=>[type.id,type.name,type.kind])).toEqual([['capacity_increase','Augmenter la capacité','task-type'],[quality.id,'Contrôle qualité','task-type'],[archived.id,'Type sans titre','task-type']]);
  const T=window.CrmNextTaskTypeData;
  expect(types.map(T.objects)).toEqual(['Édition','Édition, Prestataire','Aucun']);
  expect(types.map(T.automation)).toEqual(['Augmenter la capacité des éditions','Aucune automatisation','Aucune automatisation']);
  expect(types.map(T.count)).toEqual(['1 champ','3 champs','0 champ']);
  expect(T.objects({...types[1],object_types:[]})).toBe('Tous');
  config.admin=false;await expect(T.context()).rejects.toThrow('Configuration réservée aux administrateurs.');
  config.admin=true;await expect(T.get('custom_000000000000')).rejects.toThrow('Type de tâche introuvable.');
});

test('a type reads as the classic builder describes it: identity, form, objects and automatic title',async()=>{
  const {block,host}=await open(quality);
  expect(host.querySelector('#record-name').textContent).toBe('Contrôle qualité');
  expect([...host.querySelectorAll('.identity-name .status-cell,.identity-fact')].map(node=>node.textContent)).toEqual(['Actif','Version 2','3 champs']);
  expect(block('identity').textContent).toContain('Contrôle');expect(block('identity').textContent).toContain('#0f766e');
  const fields=[...block('fields').querySelectorAll(':scope > ol > li')].map(node=>node.textContent);
  expect(fields[0]).toBe('PérimètreChoix uniqueObligatoireChoix : Voyage, Prestataire');
  expect(fields[1]).toBe('Prestataire contrôléObjet liéObjet : PrestataireAffiché si « Périmètre » vaut « Prestataire »');
  expect(fields[2]).toContain('ContrôlesGroupe répétable');expect(block('fields').querySelector('ol.is-nested').textContent).toBe('PointTexte courtAide : Un point par ligne');
  expect([...block('objects').querySelectorAll('li')].map(node=>node.textContent)).toEqual(['Édition','Prestataire']);
  expect(block('title').querySelector('code').textContent).toBe('{{type}} · {{field:scope}}');expect(block('title').textContent).toContain('Contrôle qualité · [Périmètre]');
  expect(block('automation').textContent).toBe('Aucune automatisation.');
});

test('capacity automation names its fields, and number limits read in French',async()=>{
  const {block}=await open(capacity);
  expect(block('automation').textContent).toContain('À la validationAugmenter la capacité des éditions');
  expect(block('automation').textContent).toContain('Groupe des éditionsÉditions concernées');
  expect(block('automation').textContent).toContain('Champ éditionÉdition à venir');expect(block('automation').textContent).toContain('Champ capacité totaleCapacité totale souhaitée');
  expect(block('fields').textContent).toMatch(/Minimum 1, maximum 100\s000/u);expect(block('fields').textContent).toContain('Nombres entiers uniquement');
  expect(block('fields').textContent).toContain('Objet : ÉditionÉditions à venir, groupées par semaine');
  expect(block('title').textContent).toBe('Désactivé : la personne qui crée la tâche saisit le titre.');
});

test('an archived type with unsafe presentation values falls back to safe ones',async()=>{
  const {block,host}=await open(archived);
  const glyph=host.querySelector('.avatar i');expect(glyph.className).toBe('fa-solid fa-list-check');expect(glyph.getAttribute('onclick')).toBeNull();
  expect(block('identity').querySelector('.task-type-icon').style.getPropertyValue('--task-type-color')).toBe('#64748b');
  expect(host.querySelector('.identity-name .status-cell').textContent).toBe('Archivé');
  expect(block('objects').textContent).toBe('Aucun objet lié : les sélecteurs d’objets sont masqués à la création.');
  expect(block('fields').textContent).toBe('Aucun champ spécifique. La création ne demande que les informations communes.');
});

test('the form preview mounts the type form read-only, and hides again',async()=>{
  const destroy=jest.fn();window.CrmNextTaskFields={mount:jest.fn(()=>({destroy}))};
  const {block}=await open(capacity),button=block('preview').querySelector('[data-type-preview]');
  button.click();
  expect(window.CrmNextTaskFields.mount).toHaveBeenCalledWith(block('preview').querySelector('[data-type-preview-area] > div'),expect.objectContaining({readonly:true,values:{editions:[{}]},relations:[],relationTypes:RELATIONS}));
  await expect(window.CrmNextTaskFields.mount.mock.calls[0][1].lookup()).resolves.toEqual({items:[],more:false});
  expect(button.getAttribute('aria-expanded')).toBe('true');expect(button.textContent).toBe(' Masquer l’aperçu');
  button.click();expect(destroy).toHaveBeenCalled();expect(block('preview').querySelector('[data-type-preview-area]').hidden).toBe(true);expect(button.getAttribute('aria-expanded')).toBe('false');
});

test('refresh reads the type again; a newer version from the list repaints it',async()=>{
  const onReconciled=jest.fn(),notify=jest.fn();const {controller,host,record}=await open(quality,{onReconciled,notify});
  config.type_definitions[quality.id]={...quality,version:3,title:'Contrôle qualité renforcé'};
  await controller.refresh();
  expect(host.querySelector('#record-name').textContent).toBe('Contrôle qualité renforcé');expect(onReconciled).toHaveBeenCalledWith(expect.objectContaining({version:3}));expect(notify).toHaveBeenCalledWith('Fiche actualisée.');
  controller.sync({...record,version:3,name:'Ignoré'});expect(host.querySelector('#record-name').textContent).toBe('Contrôle qualité renforcé');
  controller.sync({...record,version:4,name:'Contrôle qualité v4'});expect(host.querySelector('#record-name').textContent).toBe('Contrôle qualité v4');
  expect(controller.hasDraft()).toBe(false);expect(controller.busy()).toBe(false);controller.destroy();
});
