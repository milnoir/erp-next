// « Marketing › Modèles WhatsApp » in CRM Next (#966): Meta's templates on the shared local table, the connection line,
// the synchronisation and the preview (part 1); the editor beside its live preview, changes and deletion (part 2).
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const template=(id,name,status,extra={})=>({id:String(id),name,language:'fr',category:'MARKETING',status,quality:'GREEN',reason:'',detail:'',parameter_format:'POSITIONAL',header:null,
  body:'Bonjour {{1}}',footer:'',buttons:[],cards:0,declared:false,declared_label:'',...extra});
const ok={ok:true,problem:'',message:'',token_type:'SYSTEM_USER',expires_at:0,manage:true,send:true,account_source:'setting',checked:true};
let page,adapter,options,dt,width,requests,listing,synced,answers;
const bodies=operation=>requests.filter(body=>body.get('operation')===operation);
const rowsShown=()=>[...document.querySelectorAll('#wa-templates-datatable tbody tr')].map(tr=>tr.dataset.id);
const caption=()=>document.querySelector('[data-pipe-field="status"] [data-pipe-caption]').textContent;
const counts=()=>Object.fromEntries([...document.querySelectorAll('[data-pipe-field="status"] [data-pipe-value]')].map(node=>[node.dataset.pipeValue,node.querySelector('[data-pipe-count]').textContent]));
const line=()=>document.querySelector('.wa-templates-connection');
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(read('assets/crm-next/vendor/pipeline-dropdown.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="whatsapp-templates-page"></section></section>';width=900;requests=[];
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={templates:[template(11,'evaluation_request','APPROVED',{category:'UTILITY',declared:true,declared_label:'Évaluation après voyage'}),
    template(12,'offre_ramadan','REJECTED',{language:'ar',quality:'UNKNOWN',reason:'INVALID_FORMAT'}),template(13,'promo_ete','PENDING',{quality:''}),
    template(14,'rappel_paiement','PAUSED',{quality:'RED',detail:'En pause pendant 3 heures.'})],
    connection:ok,synced_at:{iso:'2026-12-11T09:30:00+00:00',label:'11/12/2026 10:30'},checked_at:{iso:'2026-12-11T09:30:00+00:00',label:'11/12/2026 10:30'},stale:false};
  synced=null;answers={};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};window.CrmNextI18n={t:value=>value};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const operation=body.get('operation'),data=operation==='sync'?synced:operation in answers?answers[operation]:listing;
    if(data&&data.refuse)return {ok:false,status:422,json:async()=>({success:false,data:{message:data.refuse}})};
    return data?{ok:true,status:200,json:async()=>({success:true,data:JSON.parse(JSON.stringify(data))})}:{ok:false,status:500,json:async()=>({success:false,data:{message:'Modèles WhatsApp indisponibles. Réessayez.'}})};});
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{options=value;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#wa-templates-datatable').append(element);let onDraw=()=>{};
    const paint=()=>{element.querySelector('tbody').innerHTML=dt._triplanLocalSourceData.map(row=>'<tr data-id="'+row.id+'">'+value.columns.map(column=>'<td>'+column.render(row[column.data],'display',row)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:()=>'',on:(_event,fn)=>{onDraw=fn;},rows:()=>({data:()=>({toArray:()=>dt._triplanLocalSourceData})}),
      _triplanLocalReload:jest.fn(reset=>{dt.lastReset=reset;paint();})};
    queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(read('assets/crm-next/whatsapp-templates-page.js'));page=window.PrototypeWhatsAppTemplatesPage;
  adapter={modal:jest.fn(),notice:jest.fn()};page.mount(adapter);
});
afterEach(()=>page.destroy());

test('the kept templates load once on a local table, with their status, reason, quality and use in the CRM',async()=>{
  await page.activate();await settle();
  expect(Object.fromEntries(bodies('list')[0])).toEqual({action:'triplan_marketing_whatsapp_templates',nonce:'n0nce',operation:'list'});
  expect(bodies('sync')).toEqual([]);
  expect(options).toMatchObject({mode:'local',selectable:false,pageLength:20,rowIdPrefix:'whatsapp-template-'});
  expect(options.columns.map(column=>column.title)).toEqual(['Nom','Langue','Catégorie','Statut','Qualité','Message','Dans le CRM','Aperçu']);
  expect(rowsShown()).toEqual(['11','12','13','14']);expect(caption()).toBe('Tous');
  expect(counts()).toEqual({all:'4',approved:'1',pending:'1',rejected:'1',inactive:'1'});
  const cells=id=>[...document.querySelector('#wa-templates-datatable tr[data-id="'+id+'"]').children].map(td=>td.textContent);
  expect(cells('11')).toEqual(['evaluation_request','Français','Utilitaire','Approuvé','Élevée','Bonjour {{1}}','Évaluation après voyage','']);
  expect(cells('12').slice(1,5)).toEqual(['Arabe','Marketing','RefuséFormat invalide','Inconnue']);
  expect(cells('14').slice(3,5)).toEqual(['En pauseEn pause pendant 3 heures.','Faible']);
  // Plain values keep the column filters and the search working.
  expect(options.columns[3].render('PAUSED','filter',listing.templates[3])).toBe('En pause');
  expect(line().textContent).toBe('Liste lue chez Meta le 11/12/2026 10:30.');expect(line().className).toBe('wa-templates-connection');
});

test('the status choice filters locally without reaching the Leads workspace',async()=>{
  let selections=0;document.addEventListener('triplan:pipeline-select',()=>selections++);
  await page.activate();await settle();
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="inactive"]').click();await settle();
  expect(selections).toBe(0);expect(caption()).toBe('Inactifs');expect(dt.lastReset).toBe(true);expect(rowsShown()).toEqual(['14']);
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="rejected"]').click();await settle();
  expect(rowsShown()).toEqual(['12']);expect(bodies('list')).toHaveLength(1);
});

test('a list never checked, or older than an hour, is read again from Meta on opening',async()=>{
  listing={...listing,templates:[],connection:{ok:false,problem:'',message:'',checked:false},synced_at:null,checked_at:null,stale:true};
  synced={...listing,templates:[template(21,'nouveau','APPROVED')],connection:ok,synced_at:{iso:'',label:'11/12/2026 11:00'},stale:false};
  await page.activate();await settle();
  expect(bodies('sync')).toHaveLength(1);expect(rowsShown()).toEqual(['21']);
  // Quiet: no message for a synchronisation nobody asked for.
  expect(adapter.notice).not.toHaveBeenCalled();
  expect(line().textContent).toBe('Liste lue chez Meta le 11/12/2026 11:00.');
});

test('« Synchroniser » reads Meta again; a refused token is explained and the last list stays',async()=>{
  await page.activate();await settle();
  const message='Meta refuse le jeton WhatsApp : « Session invalidated ». Enregistrez un nouveau jeton dans Clés API › WhatsApp Cloud API.';
  synced={...listing,connection:{ok:false,problem:'token_invalid',message,checked:true}};
  const button=document.querySelector('[data-wa-templates-sync]');expect(button.getAttribute('aria-label')).toBe('Synchroniser avec Meta');
  button.click();expect(button.disabled).toBe(true);expect(button.hasAttribute('aria-busy')).toBe(true);await settle();
  expect(Object.fromEntries(bodies('sync')[0])).toEqual({action:'triplan_marketing_whatsapp_templates',nonce:'n0nce',operation:'sync'});
  expect(rowsShown()).toEqual(['11','12','13','14']);
  expect(line().className).toBe('wa-templates-connection is-danger');
  expect(line().textContent).toBe(message+' Dernière liste lue chez Meta le 11/12/2026 10:30.');
  expect(adapter.notice).toHaveBeenCalledWith('Synchronisation impossible. Le détail est au-dessus du tableau.');
  expect(button.disabled).toBe(false);
  synced={...listing,templates:listing.templates.slice(0,2),connection:{...ok,token_type:'USER',expires_at:Date.UTC(2027,0,9,12)/1000}};
  button.click();await settle();
  expect(rowsShown()).toEqual(['11','12']);expect(adapter.notice).toHaveBeenLastCalledWith('2 modèles synchronisés.');
  // A person's token stops with their session: the line says when and suggests a system user's.
  expect(line().className).toBe('wa-templates-connection is-warning');
  expect(line().textContent).toContain('Le jeton WhatsApp expire le 09/01/2027 : préférez celui d’un utilisateur système.');
});

test('« Aperçu » shows the message as received, buttons and Meta’s reason included, escaped',async()=>{
  listing.templates[1]={...listing.templates[1],header:{format:'TEXT',text:'<b>Ramadan</b>'},body:'مرحبا {{1}}',footer:'Triplan',
    buttons:[{type:'URL',text:'Réserver',url:'https://triplan.ma/{{1}}'},{type:'QUICK_REPLY',text:'STOP'}]};
  await page.activate();await settle();
  document.querySelector('[data-wa-template-preview="12"]').click();
  const [title,body]=adapter.modal.mock.calls[0];expect(title).toBe('offre_ramadan');
  const host=document.createElement('div');host.innerHTML=body;
  expect([...host.querySelectorAll('dt')].map(node=>node.textContent)).toEqual(['Langue','Catégorie','Statut','Qualité','Motif']);
  expect(host.querySelector('.wa-bubble-header').textContent).toBe('<b>Ramadan</b>');expect(host.querySelector('b')).toBeNull();
  expect(host.querySelector('.wa-bubble-body').getAttribute('dir')).toBe('auto');
  expect([...host.querySelectorAll('.wa-bubble-buttons li')].map(node=>node.textContent)).toEqual(['RéserverLien · https://triplan.ma/{{1}}','STOPRéponse rapide']);
});

test('a narrow pane lists one card per template, and a failed load offers to retry',async()=>{
  width=500;await page.activate();await settle();
  expect(document.querySelector('#wa-templates-list').hidden).toBe(false);
  expect([...document.querySelectorAll('.wa-templates-list-row')].map(row=>row.dataset.id)).toEqual(['11','12','13','14']);
  expect(document.querySelector('.wa-templates-list-row[data-id="11"] .wa-template-crm').textContent).toBe('Évaluation après voyage');
  page.deactivate();listing=null;await page.activate();await settle();
  expect(document.querySelector('.wa-templates-load-error').textContent).toBe('Modèles WhatsApp indisponibles. Réessayez.Réessayer');
});

/* ---------- Part 2: the editor ---------- */
const FIELDS=[{key:'first_name',label:'Prénom du client',example:'Salma'},{key:'lead_id',label:'Numéro du lead',example:'4512'},{key:'literal',label:'Texte fixe',example:''}];
const EDITOR={fields:FIELDS,languages:{fr:'Français',ar:'Arabe',en:'Anglais'},categories:{MARKETING:'Marketing',UTILITY:'Utilitaire',AUTHENTICATION:'Authentification'},
  headers:{TEXT:'Texte',IMAGE:'Image',VIDEO:'Vidéo',DOCUMENT:'Document'},buttons:{QUICK_REPLY:'Réponse rapide',URL:'Lien',PHONE_NUMBER:'Appel',COPY_CODE:'Copier le code',OPT_OUT:'Désinscription du marketing'},
  limits:{name:512,header:60,body:1024,footer:60,button:25,buttons:10,url:2000,code:15,example:200},opt_out:'Arrêter les promotions'};
const own=(extra={})=>({created:false,label:'',simulated:false,library:'',library_note:'',editable:true,edit_note:'',next_edit:null,deletable:true,delete_note:'',...extra});
function managed(simulated=true){
  listing.can_manage=true;listing.simulated=simulated;listing.editor=EDITOR;
  listing.templates=listing.templates.map(row=>({...row,crm:own(row.declared?{deletable:false,delete_note:'Utilisé par le CRM : retirez-le d’abord de la bibliothèque.'}:row.status==='PENDING'?{editable:false,edit_note:'Meta examine ce modèle : il se modifie après sa décision.'}:{})}));
}
// The shell's dialog, as host.js fills it.
function dialog(){
  document.body.insertAdjacentHTML('beforeend','<dialog id="modal"><div class="dialog-header"><h2 id="modal-title"></h2><button class="icon-button" data-action="close-modal"></button></div><div id="modal-body"></div></dialog>');
  const node=document.querySelector('#modal');node.showModal=function(){this.setAttribute('open','');};node.close=function(){if(!this.hasAttribute('open'))return;this.removeAttribute('open');this.dispatchEvent(new Event('close'));};
  adapter.modal=jest.fn((title,content)=>{document.querySelector('#modal-title').textContent=title;const body=document.querySelector('#modal-body');body.replaceChildren();if(typeof content==='string')body.innerHTML=content;else body.append(content);node.showModal();});
  window.CrmConfirm={open:jest.fn(async()=>true)};return node;
}
const form=()=>document.querySelector('.wa-template-editor');
const set=(field,value)=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));};
const variables=()=>[...form().querySelectorAll('.wa-editor-variable')].map(node=>[node.dataset.key,node.querySelector('[data-var="source"]').value,node.querySelector('[data-var="example"]').value]);

test('« Nouveau modèle » is for people who manage templates; outside production the page says writes are simulated',async()=>{
  await page.activate();await settle();
  expect(document.querySelector('[data-wa-template-new]').hidden).toBe(true);expect(document.querySelector('.wa-templates-simulated').hidden).toBe(true);
  page.deactivate();managed();await page.activate();await settle();
  expect(document.querySelector('[data-wa-template-new]').hidden).toBe(false);
  expect(document.querySelector('.wa-templates-simulated').textContent).toContain('Rien n’est envoyé à Meta en dehors du site de production.');
  page.deactivate();listing.simulated=false;await page.activate();await settle();
  expect(document.querySelector('.wa-templates-simulated').hidden).toBe(true);
});

test('the editor links each variable to CRM data with Meta’s example, previews the message and sends the draft',async()=>{
  managed();const modal=dialog();await page.activate();await settle();
  document.querySelector('[data-wa-template-new]').click();await settle();
  expect(adapter.modal.mock.calls[0][0]).toBe('Nouveau modèle WhatsApp');expect(modal.classList.contains('wa-template-editor-dialog')).toBe(true);
  const e=form().elements;expect(document.activeElement).toBe(e.name);
  expect(form().querySelector('[type="submit"]').textContent).toBe('Enregistrer (simulé)');
  set(e.name,'promo_automne');set(e.label,'Promo automne');set(e.header_format,'TEXT');set(e.header_text,'Automne {{1}}');
  set(e.body,'Bonjour , nos départs sont ouverts : *Merzouga* dès 1 490 MAD.');e.body.setSelectionRange(8,8);
  // « Insérer une variable » writes the next number where the cursor is and links it.
  set(form().querySelector('[data-wa-editor-insert]'),'first_name');
  expect(e.body.value).toBe('Bonjour {{1}}, nos départs sont ouverts : *Merzouga* dès 1 490 MAD.');expect(form().querySelector('[data-wa-editor-insert]').value).toBe('');
  form().querySelector('[data-wa-editor-button-add]').click();const link=form().querySelector('.wa-editor-button');
  set(link.querySelector('[data-btn="type"]'),'URL');set(link.querySelector('[data-btn="text"]'),'Mon voyage');set(link.querySelector('[data-btn="url"]'),'https://triplan.ma/voyage/{{1}}');
  form().querySelector('[data-wa-editor-button-add]').click();set(form().querySelectorAll('.wa-editor-button')[1].querySelector('[data-btn="type"]'),'OPT_OUT');
  expect(variables()).toEqual([['header:1','',''],['body:1','first_name','Salma'],['button:0:1','','']]);
  // A variable without CRM data is named in the form; nothing is sent.
  form().requestSubmit();await settle();
  expect(form().querySelector('[data-wa-editor-error]').textContent).toBe('Choisissez la donnée CRM de la variable {{1}} de l’en-tête.');expect(bodies('create')).toEqual([]);
  const row=key=>form().querySelector('.wa-editor-variable[data-key="'+key+'"]');
  set(row('header:1').querySelector('[data-var="source"]'),'literal');expect(row('header:1').querySelector('[data-var-field="value"]').hidden).toBe(false);
  set(row('header:1').querySelector('[data-var="value"]'),'2027');
  // A link's example is the whole address, built from the data's example.
  set(row('button:0:1').querySelector('[data-var="source"]'),'lead_id');
  expect(variables()).toEqual([['header:1','literal','2027'],['body:1','first_name','Salma'],['button:0:1','lead_id','https://triplan.ma/voyage/4512']]);
  const preview=form().querySelector('[data-wa-editor-preview]');
  expect(preview.querySelector('.wa-bubble-header').textContent).toBe('Automne 2027');
  expect(preview.querySelector('.wa-bubble-body').innerHTML).toBe('Bonjour Salma, nos départs sont ouverts : <strong>Merzouga</strong> dès 1 490 MAD.');
  // Meta shows quick replies first.
  expect([...preview.querySelectorAll('.wa-bubble-buttons li')].map(node=>node.textContent)).toEqual(['Arrêter les promotions','Mon voyage']);

  answers.create={...listing,templates:[...listing.templates,template(31,'promo_automne','PENDING',{crm:own({created:true,simulated:true,editable:false})})],message:'Modèle enregistré en mode simulé.'};
  form().requestSubmit();await settle();
  const sent=bodies('create')[0];expect(sent.get('id')).toBeNull();
  expect(JSON.parse(sent.get('template'))).toEqual({name:'promo_automne',language:'fr',category:'MARKETING',label:'Promo automne',format:'MESSAGE',header:{format:'TEXT',text:'Automne {{1}}'},
    body:'Bonjour {{1}}, nos départs sont ouverts : *Merzouga* dès 1 490 MAD.',footer:'',
    buttons:[{type:'URL',text:'Mon voyage',url:'https://triplan.ma/voyage/{{1}}',phone:'',example:''},{type:'OPT_OUT',text:'',url:'',phone:'',example:''}],
    variables:[{slot:'header',number:1,index:0,source:'literal',value:'2027',example:'2027'},{slot:'body',number:1,index:0,source:'first_name',value:'',example:'Salma'},
      {slot:'button',number:1,index:0,source:'lead_id',value:'',example:'https://triplan.ma/voyage/4512'}],auth:{security:false,expiry:0,button:''},carousel:null});
  expect(modal.hasAttribute('open')).toBe(false);expect(adapter.notice).toHaveBeenLastCalledWith('Modèle enregistré en mode simulé.');
  expect(rowsShown()).toContain('31');expect(page.hasDraft()).toBe(false);
});

test('the editor’s full-width field rule leaves the radios of its enhanced dropdowns at their own size (#1246)',()=>{
  const css=read('assets/crm-next/whatsapp-templates.css'),rule=css.split('\n').find(row=>/^\.wa-template-editor \.field input:not\(/.test(row));
  expect(rule).toMatch(/^\.wa-template-editor \.field input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\),\.wa-template-editor \.field textarea \{ width:100%; min-width:0; \}$/);
});
test('a carousel shares one structure: each card takes its sample and examples, and the preview shows the cards side by side',async()=>{
  // #967: the message keeps its CRM data; cards share media, text and buttons, each with Meta's examples.
  managed();EDITOR.upload_max=500;dialog();await page.activate();await settle();
  URL.createObjectURL=jest.fn(file=>'blob:'+file.name);URL.revokeObjectURL=jest.fn();
  document.querySelector('[data-wa-template-new]').click();await settle();const e=form().elements;
  expect(form().querySelector('[data-wa-editor-carousel]').hidden).toBe(true);
  set(e.format,'CAROUSEL');
  expect(form().querySelector('[data-wa-editor-carousel]').hidden).toBe(false);
  expect([...form().querySelectorAll('[data-wa-editor-message]')].every(node=>node.hidden)).toBe(true);expect(e.header_format.disabled).toBe(true);
  set(e.name,'prochains_departs');set(e.body,'Bonjour , nos prochains départs :');e.body.setSelectionRange(8,8);set(form().querySelector('[data-wa-editor-insert]'),'first_name');
  set(e.card_count,'3');set(e.card_body,'Départ {{1}}, dès {{2}} MAD.');
  // A new carousel starts with one link per card.
  const link=form().querySelector('[data-wa-editor-card-buttons] .wa-editor-button');
  expect(link.querySelector('[data-btn="type"]').value).toBe('URL');
  set(link.querySelector('[data-btn="text"]'),'Réserver');set(link.querySelector('[data-btn="url"]'),'https://triplan.ma/voyage/{{1}}');
  const cards=[...form().querySelectorAll('.wa-editor-card')];expect(cards).toHaveLength(3);
  expect(cards.map(card=>[...card.querySelectorAll('[data-card-example]')].map(input=>input.dataset.cardExample))).toEqual(Array(3).fill(['body:1','body:2','button:0']));
  expect(cards[0].querySelector('input[type="file"]').accept).toBe('image/jpeg,image/png');
  [['Merzouga','1490'],['Chefchaouen','990'],['Essaouira','1190']].forEach(([place,price],index)=>{
    const input=key=>cards[index].querySelector('[data-card-example="'+key+'"]');
    set(input('body:1'),place);set(input('body:2'),price);set(input('button:0'),'https://triplan.ma/voyage/'+place.toLowerCase());
    const file=new File(['x'.repeat(200)],place.toLowerCase()+'.png',{type:'image/png'}),sample=cards[index].querySelector('input[type="file"]');
    Object.defineProperty(sample,'files',{configurable:true,value:[file]});sample.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const preview=form().querySelector('[data-wa-editor-preview]');
  expect(preview.querySelector('.wa-bubble .wa-bubble-body').textContent).toBe('Bonjour Salma, nos prochains départs :');
  expect([...preview.querySelectorAll('.wa-carousel-card')].map(card=>[card.querySelector('img').getAttribute('src'),card.querySelector('.wa-bubble-body').textContent,card.querySelector('li').textContent]))
    .toEqual([['blob:merzouga.png','Départ Merzouga, dès 1490 MAD.','Réserver'],['blob:chefchaouen.png','Départ Chefchaouen, dès 990 MAD.','Réserver'],['blob:essaouira.png','Départ Essaouira, dès 1190 MAD.','Réserver']]);

  // jsdom keeps no chosen file for the browser's check: the page's own checks are what this test follows.
  form().reportValidity=jest.fn(()=>true);
  form().requestSubmit();await settle();
  expect(form().querySelector('[data-wa-editor-error]').textContent).toBe('Les exemples pèsent 0,1 Mo : le serveur en reçoit 0,1 Mo par envoi. Choisissez des fichiers plus légers.');
  expect(bodies('create')).toEqual([]);
  EDITOR.upload_max=10*1024*1024;listing.editor=EDITOR;
  page.deactivate();await page.activate();await settle();
  answers.create={...listing,templates:[...listing.templates,template(41,'prochains_departs','PENDING',{body:'Bonjour {{1}}, nos prochains départs :',cards:3})],message:'Modèle enregistré en mode simulé.'};
  form().requestSubmit();await settle();
  const sent=bodies('create')[0];
  expect(['card_sample_0','card_sample_1','card_sample_2'].map(name=>sent.get(name).name)).toEqual(['merzouga.png','chefchaouen.png','essaouira.png']);expect(sent.get('sample')).toBeNull();
  const draft=JSON.parse(sent.get('template'));
  expect([draft.format,draft.header,draft.footer,draft.buttons]).toEqual(['CAROUSEL',{format:'',text:''},'',[]]);
  expect(draft.variables).toEqual([{slot:'body',number:1,index:0,source:'first_name',value:'',example:'Salma'}]);
  expect(draft.carousel).toEqual({media:'IMAGE',count:3,body:'Départ {{1}}, dès {{2}} MAD.',buttons:[{type:'URL',text:'Réserver',url:'https://triplan.ma/voyage/{{1}}',phone:''}],
    cards:[{examples:{body:['Merzouga','1490'],buttons:['https://triplan.ma/voyage/merzouga']}},{examples:{body:['Chefchaouen','990'],buttons:['https://triplan.ma/voyage/chefchaouen']}},
      {examples:{body:['Essaouira','1190'],buttons:['https://triplan.ma/voyage/essaouira']}}]});
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3);
  delete EDITOR.upload_max;
});

test('a carousel without card buttons is stopped, and « Modifier » keeps its cards’ media and number',async()=>{
  managed();dialog();await page.activate();await settle();
  document.querySelector('[data-wa-template-new]').click();await settle();let e=form().elements;
  set(e.format,'CAROUSEL');set(e.name,'sans_bouton');set(e.body,'Nos départs du moment.');
  form().querySelector('[data-wa-editor-card-buttons] [data-wa-editor-button-remove]').click();
  form().requestSubmit();await settle();
  expect(form().querySelector('[data-wa-editor-error]').textContent).toBe('Ajoutez un bouton aux cartes : Meta en demande 1 ou 2.');expect(bodies('create')).toEqual([]);
  document.querySelector('#modal').close();await settle();

  listing.templates[3]={...listing.templates[3],cards:2,crm:own()};page.deactivate();await page.activate();await settle();
  answers.draft={draft:{name:'rappel_paiement',language:'fr',category:'MARKETING',label:'',format:'CAROUSEL',header:{format:'',text:''},body:'Nos départs du moment.',footer:'',buttons:[],variables:[],
    auth:{security:false,expiry:0,button:''},carousel:{media:'VIDEO',count:2,body:'',buttons:[{type:'QUICK_REPLY',text:'Je suis intéressé',url:'',phone:''}],
      cards:[{examples:{body:[],buttons:['']}},{examples:{body:[],buttons:['']}}]}},editable:true,edit_note:'',next_edit:null};
  await page.openEditor('14');await settle();e=form().elements;
  expect([e.format.value,e.format.disabled,e.card_media.value,e.card_media.disabled,e.card_count.value,e.card_count.disabled]).toEqual(['CAROUSEL',true,'VIDEO',true,'2',true]);
  expect(form().querySelectorAll('.wa-editor-card')).toHaveLength(2);
  expect(form().querySelector('.wa-editor-card input[type="file"]').accept).toBe('video/mp4');
  expect(form().querySelector('[data-wa-editor-cards-help]').textContent).toBe('Meta demande un exemple de média et des exemples pour chaque carte, à chaque modification.');
  expect([...form().querySelectorAll('[data-wa-editor-preview] .wa-carousel-card li')].map(node=>node.textContent)).toEqual(['Je suis intéressé','Je suis intéressé']);
});

test('« Aperçu » of a carousel read from Meta shows its cards after the message',async()=>{
  listing.templates[0]={...listing.templates[0],body:'Nos départs :',cards:2,carousel:{cards:[{media:'IMAGE',body:'Départ {{1}}',examples:['Merzouga'],buttons:[{type:'URL',text:'Réserver',url:'https://triplan.ma/{{1}}'}]},
    {media:'IMAGE',body:'Départ {{1}}',examples:['Chefchaouen'],buttons:[{type:'URL',text:'Réserver',url:'https://triplan.ma/{{1}}'}]}]}};
  await page.activate();await settle();
  document.querySelector('[data-wa-template-preview="11"]').click();
  const html=adapter.modal.mock.calls[0][1],host=document.createElement('div');host.innerHTML=html;
  expect([...host.querySelectorAll('.wa-carousel-card')].map(card=>card.textContent)).toEqual(['ImageDépart {{1}}Réserver','ImageDépart {{1}}Réserver']);
  expect(host.querySelector('.wa-bubble-note')).toBeNull();
});

test('an authentication template only chooses Meta’s options; a media header asks for its sample',async()=>{
  managed();dialog();await page.activate();await settle();
  document.querySelector('[data-wa-template-new]').click();await settle();const e=form().elements;
  set(e.header_format,'IMAGE');expect(e.sample.required).toBe(true);expect(e.sample.accept).toBe('image/jpeg,image/png');
  expect(form().querySelector('[data-wa-editor-sample-help]').textContent).toBe('Image JPEG ou PNG, 5 Mo au plus. Meta le demande pour valider le modèle.');
  set(e.category,'AUTHENTICATION');
  expect(form().querySelector('[data-wa-editor-content]').hidden).toBe(true);expect(e.body.disabled).toBe(true);expect(form().querySelector('[data-wa-editor-auth]').hidden).toBe(false);
  e.auth_security.checked=true;set(e.auth_expiry,'10');
  const preview=form().querySelector('[data-wa-editor-preview]').textContent;
  expect(preview).toContain('482913 est votre code de vérification. Pour votre sécurité, ne le communiquez pas.');expect(preview).toContain('Ce code expire dans 10 minutes.');
  expect(preview).toContain('Copier le code');
});

test('« Modifier » opens Meta’s content with its mapping; a refusal stays in the form and leaving asks first',async()=>{
  managed(false);const modal=dialog();
  listing.templates[3]={...listing.templates[3],crm:own({edit_note:'En pause : modifiable librement.'})};
  answers.draft={draft:{name:'rappel_paiement',language:'fr',category:'UTILITY',label:'',header:{format:'',text:''},body:'Bonjour {{1}}, il reste un solde.',footer:'',buttons:[],
    variables:[{slot:'body',number:1,index:0,source:'first_name',value:'',example:'Salma'}],auth:{}},editable:true,edit_note:'En pause : modifiable librement.'};
  await page.activate();await settle();
  document.querySelector('[data-wa-template-preview="14"]').click();
  expect(document.querySelector('#modal-body [data-wa-template-delete="14"]')).not.toBeNull();
  document.querySelector('#modal-body [data-wa-template-edit="14"]').click();await settle();
  expect(Object.fromEntries(bodies('draft')[0])).toMatchObject({operation:'draft',id:'14'});
  expect(adapter.modal).toHaveBeenLastCalledWith('Modifier le modèle',form());
  const e=form().elements;expect([e.name.value,e.name.readOnly,e.language.disabled,e.category.disabled,e.category.value]).toEqual(['rappel_paiement',true,true,true,'UTILITY']);
  expect(form().querySelector('.wa-editor-note').textContent).toBe('En pause : modifiable librement.');
  expect(form().querySelector('[type="submit"]').textContent).toBe('Envoyer la modification');
  expect(variables()).toEqual([['body:1','first_name','Salma']]);
  set(e.body,'{{1}}, il reste un solde.');answers.edit={refuse:'Meta refuse un message qui commence ou finit par une variable : ajoutez du texte avant ou après.'};
  form().requestSubmit();await settle();
  expect(bodies('edit')[0].get('id')).toBe('14');
  expect(form().querySelector('[data-wa-editor-error]').textContent).toBe(answers.edit.refuse);expect(modal.hasAttribute('open')).toBe(true);expect(e.body.disabled).toBe(false);
  expect(page.hasDraft()).toBe(true);
  window.CrmConfirm.open.mockResolvedValueOnce(false);
  const cancel=new Event('cancel',{cancelable:true});modal.dispatchEvent(cancel);await settle();
  expect(cancel.defaultPrevented).toBe(true);expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Abandonner les modifications ?'}));expect(modal.hasAttribute('open')).toBe(true);
  form().querySelector('[data-wa-editor-cancel]').click();await settle();
  expect(modal.hasAttribute('open')).toBe(false);expect(page.hasDraft()).toBe(false);
});

test('the preview explains Meta’s limits; « Supprimer » confirms, warns about the 30 days and deletes',async()=>{
  managed(false);dialog();
  listing.templates[0]={...listing.templates[0],crm:own({editable:false,edit_note:'Meta limite les modifications d’un modèle approuvé : 1 par 24 h et 10 par 30 jours.',next_edit:{iso:'',label:'12/12/2026 10:30'},deletable:false,delete_note:'Utilisé par le CRM : retirez-le d’abord de la bibliothèque.'})};
  await page.activate();await settle();
  document.querySelector('[data-wa-template-preview="11"]').click();
  expect(document.querySelector('#modal-body .wa-template-manage')).toBeNull();
  expect([...document.querySelectorAll('#modal-body .wa-template-manage-notes li')].map(node=>node.textContent)).toEqual([
    'Meta limite les modifications d’un modèle approuvé : 1 par 24 h et 10 par 30 jours. Prochaine modification possible le 12/12/2026 10:30.','Utilisé par le CRM : retirez-le d’abord de la bibliothèque.']);
  document.querySelector('#modal').close();
  answers.delete={...listing,templates:listing.templates.filter(row=>row.id!=='12'),message:'Modèle supprimé chez Meta. Son nom ne pourra pas resservir avant 30 jours.'};
  document.querySelector('[data-wa-template-preview="12"]').click();document.querySelector('#modal-body [data-wa-template-delete="12"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Supprimer ce modèle ?',danger:true,message:expect.stringContaining('son nom ne pourra pas resservir avant 30 jours')}));
  expect(Object.fromEntries(bodies('delete')[0])).toMatchObject({operation:'delete',id:'12'});
  expect(rowsShown()).toEqual(['11','13','14']);expect(adapter.notice).toHaveBeenLastCalledWith(answers.delete.message);
  expect(document.activeElement).toBe(document.querySelector('[data-wa-template-new]'));
});

// #969: the month's costs above the table, the « Coûts » dialog and its rates.
const space=value=>String(value).replace(/[  ]/g,' ');
const pricing=(extra={})=>({currency:'USD',seeded:true,verified:false,verified_at:'',verified_by:'',can_edit:true,categories:{marketing:'Marketing',utility:'Utilitaire',authentication:'Authentification',service:'Service'},
  markets:{212:'Maroc',other:'Autres pays'},currencies:{USD:'$ US',EUR:'€',MAD:'MAD'},starts:[{value:'2027-01',label:'Janvier 2027'},{value:'2026-12',label:'Décembre 2026'}],
  periods:[{from:'2026-10',label:'Octobre 2026',free_service:1000,rates:{212:{marketing:0.041,utility:0.023,authentication:0.023,service:0.023},other:{marketing:null,utility:null,authentication:null,service:null}}}],...extra});
const report=(extra={})=>({month:'2026-12',currency:'USD',verified:false,total:0.151,delivered:1006,billed:6,unpriced:1,failed:1,entries:1,pending:{messages:1,max:0.041},service:{used:1003,quota:1000,billed:3},
  categories:[{key:'marketing',label:'Marketing',delivered:3,free:0,billed:3,cost:0.082,unpriced:1},{key:'service',label:'Service',delivered:1003,free:1000,billed:3,cost:0.069,unpriced:0}],
  campaigns:[{id:7,label:'Été 2027',delivered:1,billed:1,cost:0.041,unpriced:0},{id:0,label:'Hors campagne',delivered:1005,billed:5,cost:0.11,unpriced:1}],...extra});
const view=(extra={})=>({month:'2026-12',label:'Décembre 2026',months:[{value:'2026-12',label:'Décembre 2026'},{value:'2026-11',label:'Novembre 2026'}],report:report(),
  history:[{month:'2026-11',label:'Novembre 2026',delivered:1,billed:1,total:0.041,unpriced:0},{month:'2026-12',label:'Décembre 2026',delivered:1006,billed:6,total:0.151,unpriced:1}],
  ads:{total:1,numbers:true,rows:[{at:'05/12/2026 09:00',until:'12/12/2026 09:00',source:'Publicité',headline:'Merzouga <en mars>',phone:'+212 6 00 00 00 09',conversation:'/CRM/inbox?conversation=5'}]},
  meta:{ok:false,message:'Meta refuse le jeton WhatsApp.'},pricing:pricing(),...extra});
const health=()=>[...document.querySelectorAll('.wa-templates-health-facts > div')].map(node=>space(node.textContent));
const cells=selector=>[...document.querySelectorAll(selector+' tbody tr')].map(tr=>[...tr.children].map(cell=>space(cell.textContent)));

test('the month’s estimated cost and free service messages sit above the table',async()=>{
  listing.costs={month:'2026-12',label:'Décembre 2026',currency:'USD',total:0.151,unpriced:1,service:{used:1003,quota:1000,billed:3},verified:false,entries:2};
  await page.activate();await settle();
  expect(health()).toEqual(['Coût estimé · Décembre 20260,151 $ US + 1 sans tarif','Service gratuit1 003 / 1 000','Venus d’une publicité2 gratuits']);
  expect(document.querySelector('.wa-templates-health-facts .is-over dt').textContent).toBe('Service gratuit');
  expect(document.querySelector('.wa-templates-health-note').textContent).toBe('Tarifs à vérifier');
  // A synchronisation that changes nothing leaves the line, and the focus on « Coûts », as they are.
  const button=document.querySelector('[data-wa-templates-costs]');button.focus();
  synced=listing;await page.sync();await settle();
  expect(document.activeElement).toBe(button);
});

test('without costs the line stays hidden',async()=>{
  await page.activate();await settle();
  expect(document.querySelector('.wa-templates-health').hidden).toBe(true);
});

test('« Coûts » shows the month by category, campaign and month, the ad conversations and Meta’s answer, escaped',async()=>{
  listing.costs={month:'2026-12',label:'Décembre 2026',currency:'USD',total:0.1,unpriced:0,service:{used:10,quota:1000,billed:0},verified:false,entries:0};
  answers.costs=view();const modal=dialog();
  await page.activate();await settle();
  document.querySelector('[data-wa-templates-costs]').click();await settle();
  expect(Object.fromEntries(bodies('costs')[0])).toMatchObject({operation:'costs',month:'2026-12'});
  expect(adapter.modal.mock.calls[0][0]).toBe('Coûts WhatsApp');expect(modal.classList.contains('wa-costs-dialog')).toBe(true);
  expect([...document.querySelectorAll('.wa-costs-facts > div')].map(node=>space(node.textContent))).toEqual(['Coût estimé0,151 $ US + 1 sans tarif','Messages remis1 006 · 6 facturés',
    'Service gratuit1 003 / 1 000','En cours de remise1 · 0,041 $ US au plus','Échecs, non facturés1','Selon Meta—']);
  expect(cells('[aria-label="Coûts par catégorie"]')).toEqual([['Marketing','3','0','3','0,082 $ US + 1 sans tarif'],['Service','1 003','1 000','3','0,069 $ US']]);
  expect(cells('[aria-label="Coûts par campagne"]')).toEqual([['Été 2027','1','1','0,041 $ US'],['Hors campagne','1 005','5','0,110 $ US + 1 sans tarif']]);
  expect(cells('[aria-label="Coûts des six derniers mois"]').map(row=>row[0])).toEqual(['Novembre 2026','Décembre 2026']);
  expect(cells('[aria-label="Conversations venues d’une publicité"]')).toEqual([['05/12/2026 09:00','12/12/2026 09:00','Publicité','Merzouga <en mars>','+212 6 00 00 00 09']]);
  expect(document.querySelector('[aria-label="Conversations venues d’une publicité"] a').getAttribute('href')).toBe('/CRM/inbox?conversation=5');
  expect(document.querySelector('#modal-body').textContent).toContain('Meta refuse le jeton WhatsApp.');
  expect(cells('[aria-label="Tarif par message"]')).toEqual([['Maroc','0,041 $ US','0,023 $ US','0,023 $ US','0,023 $ US'],['Autres pays','—','—','—','—']]);
  // The page's line follows the month just read.
  expect(health()[0]).toBe('Coût estimé · Décembre 20260,151 $ US + 1 sans tarif');

  // Another month replaces the content; Meta's own figures when it answers.
  answers.costs=view({month:'2026-11',report:report({month:'2026-11',total:0.041,unpriced:0,categories:[],campaigns:[]}),meta:{ok:true,currency:'USD',total:4.92,read_at:'14/12/2026 10:00',
    categories:[{key:'marketing',label:'Marketing',volume:120,billed:120,cost:4.92}]}});
  const select=document.querySelector('[data-wa-costs-month]');select.value='2026-11';select.dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(bodies('costs')[1].get('month')).toBe('2026-11');
  expect(cells('[aria-label="Coûts selon Meta"]')).toEqual([['Marketing','120','120','4,92 $ US']]);
  expect(document.querySelector('[aria-label="Coûts par campagne"]')).toBeNull();
  expect(health()[0]).toBe('Coût estimé · Décembre 20260,151 $ US + 1 sans tarif');
});

test('the rates change from the dialog with the settings right; a refusal stays in the form',async()=>{
  listing.costs={month:'2026-12',label:'Décembre 2026',currency:'USD',total:0.1,unpriced:0,service:{used:10,quota:1000,billed:0},verified:false,entries:0};
  answers.costs=view();dialog();
  await page.activate();await settle();
  document.querySelector('[data-wa-templates-costs]').click();await settle();
  document.querySelector('[data-wa-costs-rates-edit]').click();
  const rates=document.querySelector('.wa-costs-rates-form'),e=rates.elements;
  expect(document.activeElement).toBe(e.from);expect(e.from.value).toBe('2026-12');expect(e.free_service.value).toBe('1000');expect(e.rate_212_marketing.value).toBe('0,041');expect(e.rate_other_marketing.value).toBe('');
  e.rate_other_marketing.value='0,0859';
  answers.pricing={refuse:'Un tarif doit être un nombre entre 0 et 10.'};
  rates.requestSubmit();await settle();
  expect(JSON.parse(bodies('pricing')[0].get('pricing'))).toEqual({from:'2026-12',currency:'USD',free_service:'1000',rates:{212:{marketing:'0,041',utility:'0,023',authentication:'0,023',service:'0,023'},other:{marketing:'0,0859',utility:'',authentication:'',service:''}}});
  expect(rates.querySelector('[data-wa-costs-error]').textContent).toBe('Un tarif doit être un nombre entre 0 et 10.');expect(e.rate_other_marketing.disabled).toBe(false);
  answers.pricing={...view({pricing:pricing({verified:true,verified_at:'14/12/2026',verified_by:'Salma',seeded:false})}),message:'Tarifs enregistrés.'};
  rates.requestSubmit();await settle();
  expect(adapter.notice).toHaveBeenLastCalledWith('Tarifs enregistrés.');
  expect(document.querySelector('.wa-costs-rates-form')).toBeNull();expect(document.activeElement).toBe(document.querySelector('[data-wa-costs-rates-edit]'));
  expect(space(document.querySelector('#modal-body').textContent)).toContain('Vérifiés le 14/12/2026 par Salma.');
});

test('a colleague without the settings right reads the rates without changing them',async()=>{
  listing.costs={month:'2026-12',label:'Décembre 2026',currency:'USD',total:0,unpriced:0,service:{used:0,quota:1000,billed:0},verified:true,entries:0};
  answers.costs=view({pricing:pricing({can_edit:false,verified:true})});dialog();
  await page.activate();await settle();
  expect(document.querySelector('.wa-templates-health-note')).toBeNull();
  document.querySelector('[data-wa-templates-costs]').click();await settle();
  expect(document.querySelector('[data-wa-costs-rates-edit]')).toBeNull();
  expect(document.querySelector('#modal-body').textContent).not.toContain('Tarifs indicatifs');
});

// #969 part 2: the number's quality and limit, the templates Meta stopped, the alerts of the last 7 days.
test('the line gives the number’s quality and limit, the stopped templates and the recent alerts, escaped',async()=>{
  listing.templates.push(template(15,'relance_devis','APPROVED',{quality:'RED'}));
  listing.quality={phone:{configured:true,number:'+212 5 22 00 00 00',quality:'YELLOW',quality_label:'Moyenne',flagged:false,limit:'TIER_1K',limit_label:'1 000 personnes / 24 h',problem:'',message:''},
    alerts:[{kind:'template_paused',text:'Meta a mis en pause le modèle « rappel_paiement » <fr>.',at:'14/12/2026 09:00'}]};
  await page.activate();await settle();
  expect(health()).toEqual(['Numéro +212 5 22 00 00 00Moyenne','Limite1 000 personnes / 24 h','Qualité faible1 modèle']);
  expect(document.querySelector('.wa-templates-health-facts .wa-template-quality').className).toBe('wa-template-quality is-medium');
  expect([...document.querySelectorAll('.wa-templates-alerts li')].map(node=>node.textContent)).toEqual(['Meta a mis en pause le modèle « rappel_paiement » <fr>. 14/12/2026 09:00']);
  expect(document.querySelector('[data-wa-templates-costs]')).toBeNull();
  // « 1 modèle arrêté » shows the inactive templates.
  const stopped=document.querySelector('[data-wa-templates-stopped]');expect(stopped.textContent).toBe('1 modèle arrêté');
  stopped.click();await settle();
  expect(caption()).toBe('Inactifs');expect(rowsShown()).toEqual(['14']);
});

test('a flagged or unreadable number says so',async()=>{
  listing.quality={phone:{configured:true,number:'',quality:'GREEN',flagged:true,limit:'',limit_label:'',problem:'',message:''},alerts:[]};
  await page.activate();await settle();
  expect(health()).toEqual(['NuméroSignalé par Meta']);expect(document.querySelector('.wa-templates-alerts')).toBeNull();
  listing.quality={phone:{configured:true,number:'',quality:'',flagged:false,limit:'',limit_label:'',problem:'phone_failed',message:'Lecture du numéro WhatsApp impossible : jeton refusé.'},alerts:[]};
  synced=listing;await page.sync();await settle();
  expect(health()).toEqual(['NuméroIllisible']);
  expect(document.querySelector('.wa-templates-health-facts .wa-template-quality').title).toBe('Lecture du numéro WhatsApp impossible : jeton refusé.');
});

test('several WhatsApp accounts: one at a time, the conversation account read only, each number’s quality (#1242)',async()=>{
  const number=(id,role_label,value,quality,label)=>({id,role_label,configured:true,number:value,quality,quality_label:label,flagged:false,limit:'',limit_label:'',problem:'',message:''});
  listing.accounts=[{id:'111',main:true,label:'Automatisations · Automatisations'},{id:'222',main:false,label:'Conversations · Chat équipe'}];
  listing.account='111';listing.read_only=false;listing.can_manage=true;
  listing.quality={phone:number('9','Automatisations','+1 555-662-5211','YELLOW','Moyenne'),numbers:[number('9','Automatisations','+1 555-662-5211','YELLOW','Moyenne'),number('8','Conversations','+1 555-662-0000','GREEN','Élevée')],alerts:[]};
  await page.activate();await settle();
  const select=document.querySelector('[data-wa-templates-account]');
  expect(select.closest('label').hidden).toBe(false);
  expect([...select.options].map(option=>[option.value,option.textContent])).toEqual([['111','Automatisations · Automatisations'],['222','Conversations · Chat équipe']]);
  expect(health()).toEqual(['Numéro +1 555-662-5211 · AutomatisationsMoyenne','Numéro +1 555-662-0000 · ConversationsÉlevée']);
  expect(document.querySelector('[data-wa-template-new]').hidden).toBe(false);

  listing={...listing,account:'222',read_only:true,can_manage:false,templates:[template(21,'relance_chat','APPROVED',{category:'UTILITY'})],
    quality:{phone:listing.quality.phone,numbers:[listing.quality.numbers[1]],alerts:[]}};
  select.value='222';select.dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(bodies('list').at(-1).get('account')).toBe('222');
  expect(rowsShown()).toEqual(['21']);
  expect(line().textContent).toBe('Compte des conversations : modèles en lecture seule. Liste lue chez Meta le 11/12/2026 10:30.');
  expect(document.querySelector('[data-wa-template-new]').hidden).toBe(true);
  expect(health()).toEqual(['Numéro +1 555-662-0000Élevée']);
  synced=listing;await page.sync();await settle();
  expect(bodies('sync').at(-1).get('account')).toBe('222');
});
