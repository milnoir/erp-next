// « Emails » in CRM Next (#657): the classic outbox, its filters, resend, cancel, message detail and global switch (part 1),
// « Modèles » (part 2): navigation, levels, saves with their version, reset, test send and the unsaved-changes guard,
// and « Mise en page » (part 3): the layouts, saves with their version, creation, deletion and the refresh between views.
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/emails-page.js'),'utf8');
const editorSource=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/emails-templates.js'),'utf8');
const layoutsSource=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/emails-layouts.js'),'utf8');
const segments=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/segments.js'),'utf8');
const dropdown=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/pipeline-dropdown.js'),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const row=(id,extra={})=>({id,correlation:'c-'+id,status:'sent',statusLabel:'Envoyé',tone:'success',recipient:'client'+id+'@example.test',subject:'Réservation '+id,source:'automation',sourceLabel:'Automatique',
  template:'booking_customer',leadId:3000+id,attempts:'1 / 5',error:'',updatedAt:'2026-12-10 09:30:00',updatedLabel:'10/12/2026 09:30',live:false,...extra});
let page,adapter,dt,config,width,requests,listing,answers,confirmed,dialogs,catalogue;
const layer=(extra={})=>({isRoot:true,scopeType:'common',scopeKey:'common',hasLocal:true,canReset:false,parentLabel:'',breadcrumbs:[{label:'Commun',type:'common',key:'common'}],
  products:[{key:'group_trip',label:'Voyage de groupe',customized:false},{key:'activity',label:'Activité',customized:true}],markets:[{key:'national',label:'National',customized:false}],
  destinations:[{key:'41',label:'Merzouga',customized:false}],activities:[{key:'71',label:'Quad',customized:false}],customized:1,fields:{subject:false,body:false,layout:false},...extra});
const editor=(extra={})=>({eventKey:'booking_customer',name:'Confirmation de réservation client',summary:'Un seul modèle client.',audience:'client',enabled:true,allowManual:true,layoutKey:'global_default',
  recipient:'',subject:'Votre réservation {lead_id}',body:'<p>Bonjour {first_name}</p>',sections:[],cases:[],caseContents:{},placeholders:['{first_name}','{lead_id}'],
  preview:{subject:'Votre réservation 3042',body:'<p>Bonjour Salma</p>'},version:'v1',layer:layer(),...extra});
const welcome=(extra={})=>editor({eventKey:'customer_welcome',name:'Bienvenue client',layer:null,sections:[{key:'bonus',html:'<p>Bonus</p>'}],
  cases:[{key:'activation_email',label:'Activation email',placeholders:['{first_name}']}],caseContents:{activation_email:'<p>Activé</p>'},...extra});
const group=(key,editors)=>({audience:'client',group:{key,label:key==='booking'?'Réservation':'Bienvenue client',description:'Emails envoyés aux clients.'},layouts:[{key:'global_default',name:'Layout global'},{key:'business',name:'Business'}],editors});
const layoutOf=(extra={})=>({key:'global_default',name:'Layout global',description:'Enveloppe par défaut.',html:'<div>{{content}}</div>',enabled:true,isDefault:true,
  usage:['Confirmation de réservation client'],placeholders:['{{content}}','{first_name}'],preview:'<div><p>Bonjour Salma</p></div>',version:'L1',...extra});
const business=(extra={})=>layoutOf({key:'business',name:'Business',description:'',enabled:false,isDefault:false,usage:[],version:'B1',...extra});
const layoutsOf=(layout,more=[])=>({layouts:[{key:'global_default',name:'Layout global',enabled:true,isDefault:true},{key:'business',name:'Business',enabled:false,isDefault:false},...more],layout});
const bodyOf=(action,operation)=>requests.filter(body=>body.get('action')===action&&(!operation||body.get('operation')===operation));
const cells=()=>[...document.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(cell=>cell.textContent));
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(dropdown);window.eval(segments);});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="emails-page"></section></section>';width=900;requests=[];confirmed=true;dialogs=[];
  history.replaceState(null,'','/CRM/emails');
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={data:[row(11),row(12,{status:'queued',statusLabel:'En file',tone:'info',attempts:'0 / 5',live:true,leadId:0}),row(13,{status:'dead',statusLabel:'Échec définitif',tone:'danger',error:'Échec de wp_mail',attempts:'5 / 5'})],
    recordsTotal:3,recordsFiltered:3,summary:{total:3,queued:1,retrying:0,sent:1,dead:1,canceled:0},sources:[{value:'automation',label:'Automatique'},{value:'cron',label:'Relance programmée'}],templates:['booking_customer','payment_reminder'],enabled:true};
  answers={
    triplan_email_outbox_retry:{success:true,data:{sent:true,status:'sent',message:'Email renvoyé avec succès.'}},
    triplan_email_outbox_cancel:{success:true,data:{message:'Envoi annulé.'}},
    triplan_email_message_body:{success:true,data:{body_html:'<p>Bonjour Ana</p>',attempts:[{attempt_no:1,status_label:'Envoyé',tone:'success',error:'',created_at:'10/12/2026 09:30'}],
      meta:{recipient_email:'client11@example.test',status_label:'Envoyé',source_label:'Automatique',attempts_label:'1 / 5',created_at:'10/12/2026 09:29',updated_at:'10/12/2026 09:30',last_error:''}}},
    system:{success:true,data:{enabled:false,message:'Envois suspendus : aucun email automatique ne part jusqu’à leur réactivation.'}},
  };
  catalogue=[{key:'reservations',label:'Réservations',groups:[{key:'booking',label:'Réservation',count:1}]},{key:'account',label:'Compte et sécurité',groups:[{key:'customer_welcome',label:'Bienvenue client',count:1}]}];
  answers.template=body=>({success:true,data:body.get('group')==='customer_welcome'?group('customer_welcome',[welcome()]):body.get('scope_type')==='product'
    ?group('booking',[editor({version:'v2',layer:layer({isRoot:false,scopeType:'product',scopeKey:body.get('scope_key'),hasLocal:false,parentLabel:'Commun',breadcrumbs:[{label:'Commun',type:'common',key:'common'},{label:'Voyage de groupe',type:'product',key:'group_trip'}]})})])
    :group('booking',[editor()])});
  answers.templates=body=>{const result=answers.template(body);result.data.categories=catalogue;return result;};
  answers.layouts=body=>({success:true,data:layoutsOf(body.get('layout')==='business'?business():layoutOf())});
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce',emails:{enabled:true}};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const action=body.get('action');
    const operation=body.get('operation'),answer=action==='triplan_next_emails'?(operation==='list'?{success:true,data:JSON.parse(JSON.stringify(listing))}:answers[operation]):answers[action];
    const result=typeof answer==='function'?answer(body):answer;return {ok:result.success,status:result.status||(result.success?200:422),json:async()=>result};});
  window.CrmConfirm={open:jest.fn(async()=>confirmed)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanRichEditor={init:jest.fn(),getContent:surface=>surface.innerHTML};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{config=options;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#emails-datatable').append(element);let onDraw=()=>{};let search='';
    dt={data:[],_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:value=>{if(value===undefined)return search;search=value;return dt;},on:(_event,fn)=>{onDraw=fn;},
      ajax:{reload:jest.fn((callback,reset)=>{dt.lastReset=reset;return options.serverDatatableOverrides.ajax({draw:1,start:0,length:25,search:{value:search}},response=>{dt.response=response;dt.data=response.data;element.querySelector('tbody').innerHTML=dt.data.map(item=>'<tr data-id="'+item.id+'">'+options.columns.map(column=>'<td>'+column.render(item[column.data],'display',item)+'</td>').join('')+'</tr>').join('');onDraw();});})}};
    dt.ajax.reload();return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(editorSource);window.eval(layoutsSource);window.eval(source);page=window.PrototypeEmailsPage;
  adapter={view:'logs',notice:jest.fn(),viewChanged:jest.fn(),modal:jest.fn((title,content)=>{const dialog=document.createElement('dialog');dialog.close=jest.fn(()=>dialog.remove());dialog.dataset.title=title;if(typeof content==='string')dialog.innerHTML=content;else dialog.append(content);document.body.append(dialog);dialogs.push(dialog);})};
  page.mount(adapter);
});
afterEach(()=>page.destroy());

test('« Suivi des envois » opens by default and asks the server for one page with the classic columns',async()=>{
  await page.activate();await settle();
  expect(page.view()).toBe('logs');expect(config.mode).toBe('server');expect(config.pageLength).toBe(25);
  expect(config.columns.map(column=>column.title)).toEqual(['Statut','Destinataire','Objet','Déclencheur','Modèle','Lead','Tentatives','Dernière erreur','Mis à jour','Actions']);
  expect(config.columns.filter(column=>column.filterable).map(column=>[column.name,column.filterConfig.type])).toEqual([['leadId','text-multi'],['updatedAt','date-range']]);
  expect(Object.fromEntries(bodyOf('triplan_next_emails','list').at(-1))).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'list',start:'0',length:'25'});
  expect(cells()[0]).toEqual(['Envoyé','client11@example.test','Réservation 11','Automatique','booking_customer','#3011','1 / 5','—','10/12/2026 09:30','']);
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:false});
  expect(cells()[1][5]).toBe('—');expect(cells()[2][7]).toBe('Échec de wp_mail');
  // « Annuler » only for a message still waiting to leave.
  expect([...document.querySelectorAll('[data-emails-cancel]')].map(node=>node.dataset.emailsCancel)).toEqual(['12']);
  expect(document.querySelectorAll('[data-emails-resend]').length).toBe(3);
  expect(document.querySelector('[data-emails-resend="11"]').getAttribute('aria-label')).toBe('Renvoyer à client11@example.test');
  expect([...document.querySelectorAll('[data-pipe-field="status"] [data-pipe-value]')].map(node=>[node.textContent])).toEqual([['Tous les statuts3'],['En file1'],['Nouvelle tentative0'],['Envoyé1'],['Échec définitif1'],['Annulé0']]);
  expect([...document.querySelectorAll('[data-pipe-field="source"] [data-pipe-label]')].map(node=>node.textContent)).toEqual(['Tous les déclencheurs','Automatique','Relance programmée']);
  expect([...document.querySelectorAll('[data-pipe-field="template"] [data-pipe-label]')].map(node=>node.textContent)).toEqual(['Tous les modèles','booking_customer','payment_reminder']);
  expect(document.querySelector('[data-emails-system]').hidden).toBe(false);expect(document.querySelector('[data-emails-system-state]').textContent).toBe('Envois actifs');
  expect(document.querySelector('[data-emails-system-toggle]').checked).toBe(true);
});

test('status, trigger, template, search, lead and dates filter on the server',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="dead"]').click();await settle();
  expect(dt.lastReset).toBe(true);expect(bodyOf('triplan_next_emails','list').at(-1).get('status')).toBe('dead');
  expect(document.querySelector('[data-pipe-field="status"] [data-pipe-caption]').textContent).toBe('Échec définitif');
  document.querySelector('[data-pipe-field="source"] [data-pipe-value="cron"]').click();await settle();
  document.querySelector('[data-pipe-field="template"] [data-pipe-value="payment_reminder"]').click();await settle();
  dt.search('ana');dt._triplanColFilters={leadId:'3011, 3012',updatedAt:{type:'date-range',start:'2026-12-01',end:'2026-12-10'}};dt.ajax.reload(null,true);await settle();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','list').at(-1))).toMatchObject({status:'dead',source:'cron',template:'payment_reminder',search:'ana',lead:'3011',from:'2026-12-01',to:'2026-12-10'});
  // A choice the server no longer finds stays offered, so it remains visible.
  listing.templates=['booking_customer'];dt.ajax.reload(null,false);await settle();
  expect([...document.querySelectorAll('[data-pipe-field="template"] [data-pipe-value]')].map(node=>node.dataset.pipeValue)).toEqual(['','booking_customer','payment_reminder']);
  expect(document.querySelector('[data-pipe-field="template"] [data-pipe-caption]').textContent).toBe('payment_reminder');
});

test('« Renvoyer » and « Annuler » ask first, then call the classic actions and read the list again',async()=>{
  await page.activate();await settle();
  confirmed=false;document.querySelector('[data-emails-resend="11"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Renvoyer cet email ?',message:'client11@example.test l’a déjà reçu : il le recevra une seconde fois.',confirmLabel:'Renvoyer'}));
  expect(bodyOf('triplan_email_outbox_retry')).toEqual([]);
  confirmed=true;const lists=bodyOf('triplan_next_emails','list').length;
  document.querySelector('[data-emails-resend="13"]').click();await settle();
  expect(Object.fromEntries(bodyOf('triplan_email_outbox_retry')[0])).toEqual({action:'triplan_email_outbox_retry',nonce:'n0nce',id:'13'});
  expect(adapter.notice).toHaveBeenCalledWith('Email renvoyé avec succès.');
  expect(bodyOf('triplan_next_emails','list').length).toBe(lists+1);expect(dt.lastReset).toBe(false);expect(page.hasPending()).toBe(false);
  document.querySelector('[data-emails-cancel="12"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Annuler cet envoi ?',message:'Le message ne partira pas vers client12@example.test.',cancelLabel:'Garder l’envoi',danger:true}));
  expect(Object.fromEntries(bodyOf('triplan_email_outbox_cancel')[0])).toEqual({action:'triplan_email_outbox_cancel',nonce:'n0nce',id:'12'});
  answers.triplan_email_outbox_cancel={success:false,data:{message:'Cet envoi ne peut plus être annulé.'}};
  document.querySelector('[data-emails-cancel="12"]').click();await settle();
  expect(adapter.notice).toHaveBeenLastCalledWith('Cet envoi ne peut plus être annulé.');
});

test('a message opens as sent, in a sandboxed frame without scripts, with its attempts and actions',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-emails-open="11"]').click();await settle();
  expect(Object.fromEntries(bodyOf('triplan_email_message_body')[0])).toEqual({action:'triplan_email_message_body',nonce:'n0nce',id:'11',correlation_id:'c-11'});
  const dialog=dialogs.at(-1);expect(dialog.dataset.title).toBe('Envoi à client11@example.test');
  expect([...dialog.querySelectorAll('dt')].map(node=>node.textContent)).toEqual(['Destinataire','Objet','Statut','Déclencheur','Tentatives','Créé le','Mis à jour']);
  expect(dialog.querySelector('.emails-attempts').textContent).toBe('#1 · Envoyé10/12/2026 09:30');
  const frame=dialog.querySelector('iframe.emails-preview');
  expect(frame.getAttribute('sandbox')).toBe('allow-popups allow-popups-to-escape-sandbox');expect(frame.srcdoc).toContain('<body><p>Bonjour Ana</p></body>');
  expect(dialog.querySelector('[data-emails-cancel]')).toBeNull();
  dialog.querySelector('[data-emails-resend="11"]').click();await settle();
  expect(bodyOf('triplan_email_outbox_retry').map(body=>body.get('id'))).toEqual(['11']);expect(dialog.close).toHaveBeenCalled();
  config.onRowClick({id:12});await settle();
  expect(dialogs.at(-1).querySelector('[data-emails-cancel="12"]')).not.toBeNull();
  answers.triplan_email_message_body={success:false,data:{message:'Message introuvable'}};
  document.querySelector('[data-emails-open="13"]').click();await settle();
  expect(dialogs.at(-1).querySelector('[role="alert"]').textContent).toBe('Message introuvable');
});

test('the switch asks before suspending sends and shows only the state the server saved',async()=>{
  await page.activate();await settle();
  const toggle=()=>document.querySelector('[data-emails-system-toggle]');
  confirmed=false;toggle().checked=false;toggle().dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Suspendre les envois ?',danger:true}));
  expect(bodyOf('triplan_next_emails','system')).toEqual([]);expect(toggle().checked).toBe(true);
  confirmed=true;toggle().checked=false;toggle().dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','system')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'system',enabled:'0'});
  expect(toggle().checked).toBe(false);expect(document.querySelector('[data-emails-system-state]').textContent).toBe('Envois suspendus');
  expect(document.querySelector('[data-emails-system]').classList.contains('is-off')).toBe(true);
  expect(adapter.notice).toHaveBeenCalledWith('Envois suspendus : aucun email automatique ne part jusqu’à leur réactivation.');
  // Resuming does not ask; a refused save keeps the saved state.
  answers.system={success:false,data:{message:'Accès aux emails refusé.'}};const asked=window.CrmConfirm.open.mock.calls.length;
  toggle().checked=true;toggle().dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(window.CrmConfirm.open.mock.calls.length).toBe(asked);expect(bodyOf('triplan_next_emails','system')[1].get('enabled')).toBe('1');
  expect(toggle().checked).toBe(false);expect(adapter.notice).toHaveBeenLastCalledWith('Accès aux emails refusé.');
});

test('« Mise en page » lists the layouts, opens the default one with its preview and keeps it in the address',async()=>{
  await page.activate();await settle();
  expect([...document.querySelectorAll('[data-pipe-field="view"] [data-pipe-label]')].map(node=>node.textContent)).toEqual(['Modèles','Mise en page','Suivi des envois']);
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="layout"]').click();await settled();
  expect(adapter.viewChanged).toHaveBeenCalledWith('layout');expect(new URL(location.href).search).toBe('?view=layout&layout=global_default');
  expect(Object.fromEntries(bodyOf('triplan_next_emails','layouts')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'layouts'});
  expect(document.querySelector('[data-emails-view="layout"]').hidden).toBe(false);expect(document.querySelector('[data-emails-view="logs"]').hidden).toBe(true);
  expect([...document.querySelectorAll('[data-emails-layout]')].map(node=>[node.textContent,node.getAttribute('aria-current')])).toEqual([['Layout globalPar défaut','true'],['BusinessDésactivée',null]]);
  expect([...document.querySelectorAll('[data-emails-layout-select] option')].map(node=>node.textContent)).toEqual(['Layout global','Business (désactivée)']);
  const card=document.querySelector('[data-emails-layout-card="global_default"]');
  expect([card.querySelector('h2').textContent,card.querySelector('.emails-chip').textContent,card.querySelector('.emails-status').textContent]).toEqual(['Layout global','Par défaut','Active']);
  expect(card.querySelector('[data-emails-layout-form]').elements.html_wrapper.value).toBe('<div>{{content}}</div>');
  expect([...card.querySelectorAll('[data-emails-variable] option')].map(node=>node.value)).toEqual(['','{{content}}','{first_name}']);
  expect(card.querySelector('iframe.emails-preview').srcdoc).toContain('<p>Bonjour Salma</p>');expect(card.querySelector('iframe.emails-preview').getAttribute('sandbox')).not.toContain('allow-scripts');
  expect([...card.querySelectorAll('.emails-usage li')].map(node=>node.textContent)).toEqual(['Confirmation de réservation client']);
  expect(card.querySelector('[data-emails-layout-delete]')).toBeNull();
  expect(['status','source','template'].map(key=>document.querySelector('[data-pipe-field="'+key+'"]').hidden)).toEqual([true,true,true]);
  expect(document.querySelector('#emails-table-pagination').hidden).toBe(true);expect(document.querySelector('[data-emails-system]').hidden).toBe(false);
  expect(await page.reload({quiet:true})).toBe(false);
  // Another layout: read from the server, kept in the address; an unused one offers « Supprimer ».
  document.querySelector('[data-emails-layout="business"]').click();await settled();
  expect(bodyOf('triplan_next_emails','layouts').at(-1).get('layout')).toBe('business');expect(new URL(location.href).searchParams.get('layout')).toBe('business');
  const business=document.querySelector('[data-emails-layout-card="business"]');
  expect([business.querySelector('.emails-status').textContent,business.querySelector('[data-emails-layout-delete]').disabled]).toEqual(['Désactivée',false]);
  expect(business.querySelector('.emails-layout-usage .emails-hint').textContent).toBe('Cette mise en page n’est associée à aucun email.');
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="logs"]').click();await settled();
  expect(document.querySelector('[data-emails-view="logs"]').hidden).toBe(false);expect(new URL(location.href).search).toBe('?view=logs');
});

test('narrow panes show one card per message; an empty outbox says so',async()=>{
  width=400;await page.activate();await settle();
  expect(document.querySelector('#emails-list').hidden).toBe(false);
  const cards=[...document.querySelectorAll('.emails-list-row')];
  expect(cards.map(card=>card.querySelector('.emails-recipient').textContent)).toEqual(['client11@example.test','client12@example.test','client13@example.test']);
  expect(cards[2].querySelector('.emails-error').textContent).toBe('Échec de wp_mail');expect(cards[1].querySelector('[data-emails-cancel="12"]')).not.toBeNull();
  listing.data=[];listing.recordsTotal=listing.recordsFiltered=0;dt.ajax.reload(null,true);await settle();
  expect(document.querySelector('#emails-list').textContent).toBe('Aucun envoi — Les emails envoyés par le CRM apparaîtront ici.');
  window.fetch=jest.fn(async()=>({ok:false,json:async()=>({success:false,data:{message:'Accès aux emails refusé.'}})}));
  dt.ajax.reload(null,false);await settle();
  expect(document.querySelector('.emails-load-error').textContent).toContain('Accès aux emails refusé.');expect(document.querySelector('[data-emails-retry]')).not.toBeNull();
});

/* ---------- « Modèles » (part 2) ---------- */
const remount=(extra={})=>{page.destroy();document.body.innerHTML='<section class="list-pane"><section id="emails-page"></section></section>';
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});window.eval(editorSource);window.eval(layoutsSource);window.eval(source);page=window.PrototypeEmailsPage;
  adapter={...adapter,view:undefined,...extra};page.mount(adapter);};
const unit=key=>document.querySelector('[data-emails-unit="'+key+'"]'),form=key=>document.querySelector('[data-emails-form="'+key+'"]');
const settled=async()=>{for(let i=0;i<4;i++)await settle();};

test('« Modèles » opens first, as on the classic page, with its navigation, its card and its saved preview',async()=>{
  remount();await page.activate();await settled();
  expect(page.view()).toBe('template');expect(bodyOf('triplan_next_emails','list')).toEqual([]);
  expect(Object.fromEntries(bodyOf('triplan_next_emails','templates')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'templates',audience:'client',scope_type:'common',scope_key:'common'});
  expect(new URL(location.href).search).toBe('?view=template&audience=client&group=booking');
  expect([...document.querySelectorAll('.emails-nav-heading')].map(node=>node.textContent)).toEqual(['Réservations','Compte et sécurité']);
  expect([...document.querySelectorAll('[data-emails-group]')].map(node=>[node.dataset.emailsGroup,node.getAttribute('aria-current')])).toEqual([['booking','true'],['customer_welcome',null]]);
  expect([...document.querySelectorAll('[data-emails-group-select] optgroup')].map(node=>node.label)).toEqual(['Réservations','Compte et sécurité']);
  const card=unit('booking_customer');
  expect(card.querySelector('h3[id$="-name"]').textContent).toBe('Confirmation de réservation client');expect(card.querySelector('.emails-template-card .emails-status').textContent).toBe('Actif');
  expect(form('booking_customer').elements.subject_template.value).toBe('Votre réservation {lead_id}');
  expect(form('booking_customer').elements.body_template.value).toBe('<p>Bonjour {first_name}</p>');
  expect([...card.querySelectorAll('[data-emails-variable] option')].map(node=>node.value)).toEqual(['','{first_name}','{lead_id}']);
  expect([...card.querySelectorAll('select[name="layout_key"] option')].map(node=>node.value)).toEqual(['global_default','business']);expect(form('booking_customer').elements.layout_key.value).toBe('global_default');
  // The common level offers its products; a customized one is marked, in words for screen readers too.
  expect([...card.querySelectorAll('[data-emails-scope^="product:"]')].map(node=>node.textContent)).toEqual(['Voyage de groupe','Activité (personnalisé)']);
  expect(card.querySelector('[data-emails-scope="common:common"]').getAttribute('aria-pressed')).toBe('true');
  const frame=card.querySelector('iframe.emails-preview');
  expect(frame.getAttribute('sandbox')).toBe('allow-popups allow-popups-to-escape-sandbox');expect(frame.srcdoc).toContain('<body><p>Bonjour Salma</p></body>');
  expect(card.querySelector('.emails-preview-subject strong').textContent).toBe('Votre réservation 3042');
  expect(window.TriplanRichEditor.init).toHaveBeenCalled();expect(card.querySelector('[data-emails-test]')).not.toBeNull();
  expect(page.hasDraft()).toBe(false);
});

test('saving the common template sends every field with its version, keeps emptied blocks and answers a conflict',async()=>{
  remount({query:{audience:'client',group:'customer_welcome'}});await page.activate();await settled();
  expect(bodyOf('triplan_next_emails','templates')[0].get('group')).toBe('customer_welcome');
  const f=form('customer_welcome');
  expect([...f.querySelectorAll('details summary strong')].map(node=>node.textContent)).toEqual(['bonus','Activation email']);
  f.elements.subject_template.value='Bienvenue {first_name}';f.elements.subject_template.dispatchEvent(new Event('input',{bubbles:true}));
  f.querySelector('textarea[name="sections[bonus]"]').value='';f.elements.allow_manual_send.checked=false;
  expect(page.hasDraft()).toBe(true);
  answers.save={success:true,data:{message:'Modèle enregistré.',editor:welcome({subject:'Bienvenue {first_name}',allowManual:false,version:'v9',sections:[{key:'bonus',html:''}]})}};
  f.querySelector('[data-emails-save]').click();await settled();
  const sent=bodyOf('triplan_next_emails','save')[0];
  expect(Object.fromEntries(sent)).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'save',event_key:'customer_welcome',version:'v1',audience:'client',group:'customer_welcome',scope_type:'common',scope_key:'common',
    subject_template:'Bienvenue {first_name}',body_template:'<p>Bonjour {first_name}</p>',layout_key:'global_default','sections[bonus]':'','case_contents[activation_email]':'<p>Activé</p>',enabled:'1',allow_manual_send:'0'});
  expect(adapter.notice).toHaveBeenLastCalledWith('Modèle enregistré.');expect(page.hasDraft()).toBe(false);
  expect(unit('customer_welcome').querySelector('[data-emails-test]')).toBeNull();expect(document.activeElement).toBe(form('customer_welcome').querySelector('[data-emails-save]'));
  // Changed elsewhere meanwhile: the page offers to read it again, and does only when asked.
  answers.save={success:false,status:409,data:{message:'Ce modèle a changé depuis son ouverture. Rechargez-le avant d’enregistrer.'}};
  confirmed=false;form('customer_welcome').querySelector('[data-emails-save]').click();await settled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Modèle modifié entre-temps',confirmLabel:'Recharger le modèle'}));
  const reads=bodyOf('triplan_next_emails','template').length;expect(page.hasPending()).toBe(false);
  confirmed=true;form('customer_welcome').querySelector('[data-emails-save]').click();await settled();
  expect(bodyOf('triplan_next_emails','template').length).toBe(reads+1);
});

test('a level reads its parent until « Personnaliser ici », saves its differences and goes back to the inherited content',async()=>{
  remount();await page.activate();await settled();
  unit('booking_customer').querySelector('[data-emails-scope="product:group_trip"]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','template').at(-1))).toMatchObject({operation:'template',group:'booking',scope_type:'product',scope_key:'group_trip'});
  expect(new URL(location.href).search).toBe('?view=template&audience=client&group=booking&scope_type=product&scope_key=group_trip');
  const card=unit('booking_customer');
  expect(card.querySelector('.emails-crumbs').textContent).toBe('CommunVoyage de groupe');expect(card.querySelector('.emails-template-title p').textContent).toBe('Hérité de Commun');
  expect(card.querySelector('[data-emails-fields]').disabled).toBe(true);expect(card.querySelector('[data-emails-save]').disabled).toBe(true);
  expect(card.querySelector('.emails-template-card .emails-status').textContent).toBe('Hérité');expect(card.querySelector('label[for$="-subject"]').textContent).toBe('Objet Hérité');
  // The group-trip branch offers its zones and destinations; the sections and use cases stay on « Commun ».
  expect(card.querySelector('[data-emails-scope="market:national"]')).not.toBeNull();expect(card.querySelector('[data-emails-scope-select="destination"]')).not.toBeNull();
  expect(card.querySelector('[data-emails-switches], input[name="enabled"]')).toBeNull();
  card.querySelector('[data-emails-customize]').click();
  expect(card.querySelector('[data-emails-fields]').disabled).toBe(false);expect(card.querySelector('[data-emails-save]').disabled).toBe(false);expect(document.activeElement.name).toBe('subject_template');
  form('booking_customer').elements.subject_template.value='Votre voyage {lead_id}';form('booking_customer').elements.subject_template.dispatchEvent(new Event('input',{bubbles:true}));
  answers.save_layer={success:true,data:{message:'Personnalisation enregistrée.',editor:editor({subject:'Votre voyage {lead_id}',version:'v3',layer:layer({isRoot:false,scopeType:'product',scopeKey:'group_trip',hasLocal:true,canReset:true,parentLabel:'Commun',fields:{subject:true,body:false,layout:false}})})}};
  form('booking_customer').querySelector('[data-emails-save]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','save_layer')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'save_layer',event_key:'booking_customer',version:'v2',audience:'client',group:'booking',
    scope_type:'product',scope_key:'group_trip',subject_template:'Votre voyage {lead_id}',body_template:'<p>Bonjour {first_name}</p>',layout_key:'global_default'});
  expect(unit('booking_customer').querySelector('label[for$="-subject"]').textContent).toBe('Objet Local');expect(page.hasDraft()).toBe(false);
  confirmed=false;unit('booking_customer').querySelector('[data-emails-reset]').click();await settled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Revenir au contenu hérité ?',message:'La personnalisation de ce niveau sera effacée : il reprendra le contenu de Commun.',danger:true}));
  expect(bodyOf('triplan_next_emails','reset_layer')).toEqual([]);
  answers.reset_layer={success:true,data:{message:'Personnalisation effacée : ce niveau reprend le contenu hérité.',editor:editor({version:'v4',layer:layer({isRoot:false,scopeType:'product',scopeKey:'group_trip',hasLocal:false,parentLabel:'Commun'})})}};
  confirmed=true;unit('booking_customer').querySelector('[data-emails-reset]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','reset_layer')[0])).toMatchObject({event_key:'booking_customer',version:'v3',scope_type:'product',scope_key:'group_trip'});
  expect(adapter.notice).toHaveBeenLastCalledWith('Personnalisation effacée : ce niveau reprend le contenu hérité.');
  expect(document.activeElement).toBe(unit('booking_customer').querySelector('[data-emails-customize]'));
});

test('unsaved changes ask before another group, another view or the page; abandoned ones are dropped',async()=>{
  remount();await page.activate();await settled();
  const subject=form('booking_customer').elements.subject_template;subject.value='Brouillon';subject.dispatchEvent(new Event('input',{bubbles:true}));
  expect(page.hasDraft()).toBe(true);const reads=bodyOf('triplan_next_emails','template').length;
  confirmed=false;document.querySelector('[data-emails-group="customer_welcome"]').click();await settled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Abandonner les modifications ?',cancelLabel:'Continuer la modification'}));
  expect(bodyOf('triplan_next_emails','template').length).toBe(reads);expect(form('booking_customer').elements.subject_template.value).toBe('Brouillon');
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="logs"]').click();await settled();
  expect(page.view()).toBe('template');expect(document.querySelector('[data-pipe-field="view"] [data-pipe-caption]').textContent).toBe('Modèles');
  expect(await page.reload({quiet:false})).toBe(false);
  confirmed=true;document.querySelector('[data-pipe-field="view"] [data-pipe-value="logs"]').click();await settled();
  expect(page.view()).toBe('logs');expect(page.hasDraft()).toBe(false);expect(new URL(location.href).search).toBe('?view=logs');
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="template"]').click();await settled();
  expect(bodyOf('triplan_next_emails','template').length).toBe(reads+1);expect(form('booking_customer').elements.subject_template.value).toBe('Votre réservation {lead_id}');
  // Variables go in at the cursor of the source.
  const body=form('booking_customer').elements.body_template;body.setSelectionRange(3,3);unit('booking_customer').querySelector('[data-emails-variable]').value='{lead_id}';
  unit('booking_customer').querySelector('[data-emails-insert]').click();expect(body.value).toBe('<p>{lead_id}Bonjour {first_name}</p>');expect(page.hasDraft()).toBe(true);
});

test('a test goes to a valid address only; « Équipe » lists its own groups',async()=>{
  remount();await page.activate();await settled();
  const test=unit('booking_customer').querySelector('[data-emails-test]');
  test.elements.recipient.value='nope';test.querySelector('button[type="submit"]').click();await settled();
  expect(adapter.notice).toHaveBeenLastCalledWith('Adresse email invalide.');expect(bodyOf('triplan_next_emails','test')).toEqual([]);
  answers.test={success:true,data:{message:'Test envoyé à qa@example.test.'}};
  test.elements.recipient.value='qa@example.test';test.querySelector('button[type="submit"]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','test')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'test',event_key:'booking_customer',recipient:'qa@example.test',case_key:'',
    audience:'client',group:'booking',scope_type:'common',scope_key:'common'});
  expect(adapter.notice).toHaveBeenLastCalledWith('Test envoyé à qa@example.test.');
  catalogue=[{key:'reservations',label:'Réservations',groups:[{key:'booking',label:'Réservation',count:1}]}];
  document.querySelector('.emails-audience [data-segment-value="team"]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','templates').at(-1))).toMatchObject({audience:'team',scope_type:'common',scope_key:'common'});
  expect(document.querySelector('.emails-audience [aria-pressed="true"]').textContent).toBe('Équipe');expect(new URL(location.href).searchParams.get('audience')).toBe('team');
});

const layoutForm=()=>document.querySelector('[data-emails-layout-form]');
const edit=(field,value)=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));};

test('saving a layout sends its fields with its version, keeps a refused draft and answers a conflict',async()=>{
  remount({view:'layout',query:{layout:'business'}});await page.activate();await settled();
  expect(bodyOf('triplan_next_emails','layouts')[0].get('layout')).toBe('business');
  edit(layoutForm().elements.name,'Business 2027');edit(layoutForm().elements.html_wrapper,'<main>{{content}}</main>');layoutForm().elements.enabled.checked=true;
  expect(page.hasDraft()).toBe(true);
  answers.save_layout={success:true,data:{message:'Mise en page enregistrée.',...layoutsOf(business({name:'Business 2027',enabled:true,html:'<main>{{content}}</main>',version:'B2'}))}};
  layoutForm().querySelector('[data-emails-layout-save]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','save_layout')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'save_layout',layout_key:'business',version:'B1',
    name:'Business 2027',description:'',html_wrapper:'<main>{{content}}</main>',enabled:'1'});
  expect(adapter.notice).toHaveBeenLastCalledWith('Mise en page enregistrée.');expect(page.hasDraft()).toBe(false);
  expect(document.querySelector('[data-emails-layout-card="business"] h2').textContent).toBe('Business 2027');expect(document.activeElement.hasAttribute('data-emails-layout-save')).toBe(true);
  // A refused save keeps what was typed.
  answers.save_layout={success:false,data:{message:'Gardez {{content}} dans l’enveloppe HTML : le contenu de chaque email s’y insère.'}};
  edit(layoutForm().elements.html_wrapper,'<main></main>');layoutForm().querySelector('[data-emails-layout-save]').click();await settled();
  expect(adapter.notice).toHaveBeenLastCalledWith('Gardez {{content}} dans l’enveloppe HTML : le contenu de chaque email s’y insère.');
  expect([page.hasDraft(),layoutForm().elements.html_wrapper.value,bodyOf('triplan_next_emails','save_layout')[1].get('version')]).toEqual([true,'<main></main>','B2']);
  // Saved elsewhere meanwhile: offered again from the server, or kept.
  answers.save_layout={success:false,status:409,data:{message:'Cette mise en page a changé depuis son ouverture. Rechargez-la avant de continuer.'}};
  confirmed=false;layoutForm().querySelector('[data-emails-layout-save]').click();await settled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Mise en page modifiée entre-temps',confirmLabel:'Recharger la mise en page',cancelLabel:'Garder mes modifications'}));
  const reads=bodyOf('triplan_next_emails','layouts').length;expect(layoutForm().elements.html_wrapper.value).toBe('<main></main>');
  confirmed=true;layoutForm().querySelector('[data-emails-layout-save]').click();await settled();
  expect(bodyOf('triplan_next_emails','layouts').length).toBe(reads+1);expect([page.hasDraft(),layoutForm().elements.name.value]).toEqual([false,'Business']);
});

test('a new layout starts empty or from a copy; an unused one is deleted after a confirm, never the default or a used one',async()=>{
  remount({view:'layout'});await page.activate();await settled();
  const create=document.querySelector('[data-emails-layout-create]');
  expect([...create.elements.source_key.options].map(node=>[node.value,node.textContent])).toEqual([['','Enveloppe vide'],['global_default','Layout global'],['business','Business']]);
  create.elements.name.value='  ';create.querySelector('button[type="submit"]').click();await settled();
  expect(adapter.notice).toHaveBeenLastCalledWith('Indiquez un nom pour la mise en page.');expect(bodyOf('triplan_next_emails','create_layout')).toEqual([]);
  const summer=layoutOf({key:'layout_ab12',name:'Été',description:'',isDefault:false,usage:[],version:'E1'});
  answers.create_layout={success:true,data:{message:'Mise en page créée. Associez-la à vos emails dans « Modèles ».',...layoutsOf(summer,[{key:'layout_ab12',name:'Été',enabled:true,isDefault:false}])}};
  create.closest('details').open=true;create.elements.name.value='Été';create.elements.source_key.value='business';create.querySelector('button[type="submit"]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','create_layout')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'create_layout',name:'Été',source_key:'business'});
  expect([new URL(location.href).searchParams.get('layout'),create.closest('details').open,create.elements.name.value]).toEqual(['layout_ab12',false,'']);
  expect(document.activeElement).toBe(layoutForm().elements.name);expect(adapter.notice).toHaveBeenLastCalledWith('Mise en page créée. Associez-la à vos emails dans « Modèles ».');
  // Deletion asks first and names what goes.
  confirmed=false;document.querySelector('[data-emails-layout-delete]').click();await settled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Supprimer la mise en page ?',message:'« Été » sera supprimée définitivement. Aucun email ne l’utilise.',confirmLabel:'Supprimer',danger:true}));
  expect(bodyOf('triplan_next_emails','delete_layout')).toEqual([]);
  answers.delete_layout={success:true,data:{message:'Mise en page supprimée.',...layoutsOf(layoutOf())}};
  confirmed=true;document.querySelector('[data-emails-layout-delete]').click();await settled();
  expect(Object.fromEntries(bodyOf('triplan_next_emails','delete_layout')[0])).toEqual({action:'triplan_next_emails',nonce:'n0nce',operation:'delete_layout',layout_key:'layout_ab12',version:'E1'});
  expect([new URL(location.href).searchParams.get('layout'),document.activeElement.textContent]).toEqual(['global_default','Layout global']);
  expect(document.querySelector('[data-emails-layout="layout_ab12"]')).toBeNull();expect(document.querySelector('[data-emails-layout-delete]')).toBeNull();
  // A layout still used by an email: « Supprimer » is unavailable and says why.
  answers.layouts=()=>({success:true,data:layoutsOf(business({usage:['Bienvenue client']}))});
  document.querySelector('[data-emails-layout="business"]').click();await settled();
  const remove=document.querySelector('[data-emails-layout-delete]');
  expect([remove.disabled,document.getElementById(remove.getAttribute('aria-describedby')).textContent]).toEqual([true,'Choisissez une autre mise en page dans ces emails avant de la supprimer.']);
});

test('unsaved layout changes ask before another layout or view; each view reads again after the other one saves',async()=>{
  remount();await page.activate();await settled();
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="layout"]').click();await settled();
  edit(layoutForm().elements.description,'Brouillon');expect(page.hasDraft()).toBe(true);const reads=bodyOf('triplan_next_emails','layouts').length;
  confirmed=false;document.querySelector('[data-emails-layout="business"]').click();await settled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Abandonner les modifications ?',message:'Les modifications non enregistrées de cette mise en page seront perdues.'}));
  const select=document.querySelector('[data-emails-layout-select]');select.value='business';select.dispatchEvent(new Event('change',{bubbles:true}));await settled();
  expect([bodyOf('triplan_next_emails','layouts').length,select.value,layoutForm().elements.description.value]).toEqual([reads,'global_default','Brouillon']);
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="template"]').click();await settled();expect(page.view()).toBe('layout');
  // A saved layout: « Modèles » reads its layout choices again on return.
  answers.save_layout={success:true,data:{message:'Mise en page enregistrée.',...layoutsOf(layoutOf({description:'Brouillon',version:'L2'}))}};
  layoutForm().querySelector('[data-emails-layout-save]').click();await settled();
  const templates=bodyOf('triplan_next_emails','template').length;
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="template"]').click();await settled();
  expect([page.view(),bodyOf('triplan_next_emails','template').length]).toEqual(['template',templates+1]);
  // A saved template may change which emails use a layout: « Mise en page » reads again on return.
  answers.save={success:true,data:{message:'Modèle enregistré.',editor:editor({layoutKey:'business',version:'v5'})}};
  form('booking_customer').querySelector('[data-emails-save]').click();await settled();
  const layoutReads=bodyOf('triplan_next_emails','layouts').length;
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="layout"]').click();await settled();
  expect(bodyOf('triplan_next_emails','layouts').length).toBe(layoutReads+1);
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="logs"]').click();await settled();
  document.querySelector('[data-pipe-field="view"] [data-pipe-value="layout"]').click();await settled();
  expect(bodyOf('triplan_next_emails','layouts').length).toBe(layoutReads+1);
});
