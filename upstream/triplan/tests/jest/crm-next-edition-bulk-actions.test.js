const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/edition-bulk-actions.js'),'utf8');
const flush=async()=>{for(let i=0;i<60;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const refused=message=>Object.assign(Error(message),{confirmed:true,status:409});
let dt,rows,options,menu,controller,results;

beforeEach(()=>{
  document.body.innerHTML='<section id="editions-page" class="collection-page"><div class="edition-selection selection-bar"><span role="status"></span><div class="selection-tools"><button type="button" data-edition-selected-open>Ouvrir</button></div></div></section>';
  window.TriplanNextConfig={canEditEditions:true,canDeleteEditions:true};window.TriplanNextFormat={date:value=>value};
  window.requestAnimationFrame=callback=>callback();
  dt={_triplanSelectedIds:new Set(['1','2'])};
  window.setAdminDatatableBulkSelection=jest.fn((table,ids)=>{table._triplanSelectedIds=new Set(ids.map(String));});
  window.clearAdminDatatableBulkSelection=jest.fn(table=>table._triplanSelectedIds.clear());
  window.PrototypeRecords={openMenu:jest.fn((trigger,items,choose,settings)=>{menu={trigger,items,choose,settings};})};
  rows=new Map([1,2,3,4].map(id=>[id,{id,tripLabel:'Voyage '+id,date:'2027-03-1'+id,canDelete:id!==4,trashed:false}]));
  results=new Map();
  options={bar:document.querySelector('.edition-selection'),table:()=>dt,get:id=>rows.get(Number(id)),confirm:jest.fn(async()=>true),blocked:jest.fn(()=>''),busy:jest.fn(),settled:jest.fn(),trash:jest.fn(async()=>{}),restore:jest.fn(async()=>{}),
    request:jest.fn(async(action,values)=>{
      expect(action).toBe('triplan_editions_bulk');
      if(values.operation==='preview')return {rows:results.get('preview'),action:values.bulk_action};
      const outcome=results.get(values.payload);if(Array.isArray(outcome)){const next=outcome.shift();if(next instanceof Error)throw next;return next;}
      if(outcome instanceof Error)throw outcome;return outcome||{phase:'done',message:'Mise à jour.'};
    })};
  window.eval(source);controller=window.TriplanNextEditionBulk.mount(options);
});
afterEach(()=>{controller?.destroy();delete window.TriplanNextEditionBulk;});
const bar=()=>[...document.querySelectorAll('.selection-actions [data-bulk-action]')].map(button=>button.dataset.bulkAction);
const feedback=()=>document.querySelector('.selection-feedback');
const executes=()=>options.request.mock.calls.filter(([,values])=>values.operation==='execute').map(([,values])=>values.payload);
async function choose(kind,action){document.querySelector(`[data-bulk-action="${kind}"]`).click();if(action){menu.choose(action);}await flush();}
const ready=(id,payload,extra={})=>({id,label:'Voyage '+id,state:'ready',message:'Prête',payload,signature:'sig-'+payload,...extra});

test('offers the classic actions by role, and only Restaurer for a trashed selection',()=>{
  expect(bar()).toEqual(['planning','sale','send','trash']);
  document.querySelector('[data-bulk-action="planning"]').click();
  expect(menu.items.map(item=>item.label)).toEqual(['Publier le planning','Remettre en brouillon']);expect(menu.settings).toEqual({heading:'Planning de l’équipe',label:'Planning des éditions sélectionnées'});
  document.querySelector('[data-bulk-action="send"]').click();expect(menu.items).toEqual([expect.objectContaining({action:'evaluation',label:'WhatsApp · Évaluation équipe',iconClass:'fa-brands fa-whatsapp'})]);
  // Commercials manage sale and the evaluation; schedule and trash stay with administrators and organisers.
  window.TriplanNextConfig={canEditEditions:true,canDeleteEditions:false};controller.render();expect(bar()).toEqual(['sale','send']);
  window.TriplanNextConfig={};controller.render();expect(document.querySelector('.selection-actions').hidden).toBe(true);
  window.TriplanNextConfig={canEditEditions:true,canDeleteEditions:true};rows.get(1).trashed=true;rows.get(2).trashed=true;controller.render();expect(bar()).toEqual(['restore']);
  window.TriplanNextConfig.recordActions={'edition.restore':false};controller.render();expect(bar()).toEqual([]);
});

test('publishing reads the server preview, confirms it and writes each ready row once',async()=>{
  results.set('preview',[ready(1,'p1'),{id:2,label:'Voyage 2',state:'skipped',message:'Planning déjà publié.'}]);
  await choose('planning','publish');
  expect(options.request.mock.calls[0][1]).toEqual({operation:'preview',bulk_action:'publish',edition_ids:'[1,2]'});
  const spec=options.confirm.mock.calls[0][0];expect(spec).toMatchObject({title:'Publier le planning de 1 édition ?',confirmLabel:'Publier'});
  // toBe, not toMatchObject: Jest's subset matcher walks the whole jsdom graph of a DOM node and never ends.
  expect(spec.opener).toBe(document.querySelector('[data-bulk-action="planning"]'));
  expect(spec.message).toContain('Les membres affectés verront leur planning.');expect(spec.content.textContent).toContain('1 édition à traiter · 1 ignorée');expect(spec.content.textContent).toContain('Planning déjà publié.');
  expect(executes()).toEqual(['p1']);expect(options.request.mock.calls[1][1]).toEqual({operation:'execute',payload:'p1',signature:'sig-p1'});
  expect(feedback().textContent).toContain('Planning publié pour 1 édition. 1 ignorée.');expect(feedback().className).toContain('is-success');
  expect(window.clearAdminDatatableBulkSelection).toHaveBeenCalledWith(dt);expect(options.settled).toHaveBeenCalledWith([1]);
  expect(options.busy.mock.calls.map(call=>call[0])).toEqual([true,false,true,false]);
  // A report about another selection disappears.
  dt._triplanSelectedIds=new Set(['3']);controller.render();expect(feedback().hidden).toBe(true);
});

test('a declined confirmation writes nothing, and a preview without ready rows explains why',async()=>{
  results.set('preview',[ready(1,'p1'),ready(2,'p2')]);options.confirm.mockResolvedValueOnce(false);
  await choose('sale','off_sale');expect(options.confirm.mock.calls[0][0].title).toBe('Mettre 2 éditions hors vente ?');expect(executes()).toEqual([]);expect(feedback().hidden).toBe(true);expect(options.settled).not.toHaveBeenCalled();
  results.set('preview',[{id:1,label:'Voyage 1',state:'skipped',message:'Édition passée, en cours ou annulée : vente non modifiable.'},{id:2,label:'Voyage 2',state:'skipped',message:'Déjà en vente.'}]);
  await choose('sale','on_sale');expect(options.confirm).toHaveBeenCalledTimes(1);
  expect(feedback().textContent).toContain('Aucune édition sélectionnée ne permet cette action.');expect(feedback().textContent).toContain('Voyage 2 — Déjà en vente.');expect(feedback().className).toContain('is-warning');
  results.set('preview',[ready(1,'p1')]);options.confirm.mockResolvedValueOnce(false);await choose('sale','on_sale');
  expect(options.confirm.mock.calls[1][0]).toMatchObject({title:'Mettre 1 édition en vente ?',message:'Elle sera proposée aux clients avec ses tarifs et places disponibles actuels.'});
});

test('the team evaluation counts accepted, uncertain and refused sends, and keeps those editions selected',async()=>{
  dt._triplanSelectedIds=new Set(['1','2','3']);
  results.set('preview',[ready(1,'p1',{recipient:'Salma'}),{id:1,label:'Voyage 1',recipient:'Karim',state:'skipped',message:'Évaluation déjà remplie.'},ready(2,'p2',{recipient:'Salma'}),ready(3,'p3',{recipient:'Salma'})]);
  results.set('p1',{id:1,phase:'accepted',message:'Envoyé.'});results.set('p2',{id:2,phase:'sending',message:'Envoi à vérifier dans les journaux WhatsApp.'});results.set('p3',refused('Le téléphone a changé. Rouvrez l’action.'));
  await choose('send','evaluation');
  const spec=options.confirm.mock.calls[0][0];expect(spec.title).toBe('Envoyer l’évaluation équipe par WhatsApp à 3 membres ?');expect(spec.content.textContent).toContain('3 messages à envoyer · 1 ignoré');expect(spec.message).toContain('ne peut pas être annulée');
  expect(executes()).toEqual(['p1','p2','p3']);
  expect(feedback().textContent).toContain('Évaluation équipe : 1 envoi accepté. 1 ignoré. 1 envoi à vérifier dans les journaux WhatsApp. 1 échec. Ces éditions restent sélectionnées.');
  expect(feedback().textContent).toContain('Voyage 3 · Salma — Le téléphone a changé.');expect(feedback().className).toContain('is-warning');
  expect([...dt._triplanSelectedIds]).toEqual(['2','3']);expect(options.settled).toHaveBeenCalledWith([1]);
});

test('a lost answer stops the run, and Reprendre finishes the same preview without repeating a row',async()=>{
  dt._triplanSelectedIds=new Set(['1','2','3']);
  results.set('preview',[ready(1,'p1'),ready(2,'p2'),ready(3,'p3')]);results.set('p2',[Error('Failed to fetch'),{id:2,phase:'done',message:'Mise à jour.'}]);
  await choose('sale','off_sale');
  expect(executes()).toEqual(['p1','p2']);expect(feedback().textContent).toContain('Connexion interrompue après 1/3. Reprenez');expect([...dt._triplanSelectedIds]).toEqual(['2','3']);expect(options.settled).toHaveBeenCalledWith([1]);
  // The resumable report survives a selection change.
  dt._triplanSelectedIds=new Set(['4']);controller.render();expect(feedback().hidden).toBe(false);
  feedback().querySelector('.edition-bulk-resume').click();await flush();
  expect(executes()).toEqual(['p1','p2','p2','p3']);expect(options.request.mock.calls.filter(([,values])=>values.operation==='preview')).toHaveLength(1);
  expect(feedback().textContent).toContain('3 éditions mises hors vente.');expect(feedback().querySelector('.edition-bulk-resume')).toBeNull();
  expect(document.activeElement).toBe(feedback().querySelector('[aria-label="Fermer le message"]'));expect(options.settled).toHaveBeenLastCalledWith([1,2,3]);
});

test('trash keeps the lease path, warns as destructive and stops after an uncertain write',async()=>{
  dt._triplanSelectedIds=new Set(['1','2','3','4']);options.trash.mockImplementation(async id=>{if(id===2)throw Object.assign(Error('Réponse incertaine.'),{uncertain:true});});
  await choose('trash');
  expect(options.confirm.mock.calls[0][0]).toMatchObject({title:'Mettre 3 éditions à la corbeille ?',message:'Elles pourront être restaurées depuis la corbeille.',confirmLabel:'Mettre à la corbeille',danger:true});
  expect(options.trash.mock.calls.map(call=>call[0])).toEqual([1,2]);expect(options.request).not.toHaveBeenCalled();
  expect(feedback().textContent).toContain('1 édition mise à la corbeille. 1 non applicable. 1 échec. Les autres actions ont été arrêtées');expect(feedback().textContent).toContain('Voyage 3 · 2027-03-13 — Non traitée.');
  expect([...dt._triplanSelectedIds]).toEqual(['2','3']);expect(options.settled).toHaveBeenCalledWith([1]);
  rows.forEach(row=>{row.trashed=true;});dt._triplanSelectedIds=new Set(['1']);controller.render();await choose('restore');
  expect(options.confirm.mock.calls[1][0]).toMatchObject({title:'Restaurer 1 édition ?',message:expect.stringContaining('L’édition retrouvera son état'),confirmLabel:'Restaurer',danger:false});expect(options.restore).toHaveBeenCalledWith(1);
});

test('the 200-edition limit, open drafts and a running action are respected',async()=>{
  dt._triplanSelectedIds=new Set(Array.from({length:201},(_value,index)=>String(index+1)));
  await choose('sale','on_sale');expect(feedback().textContent).toContain('au maximum 200 éditions');expect(options.request).not.toHaveBeenCalled();
  dt._triplanSelectedIds=new Set(['1']);options.blocked.mockReturnValueOnce('Enregistrez ou annulez les modifications de l’édition #1 avant cette action groupée.');
  await choose('sale','on_sale');expect(feedback().textContent).toContain('de l’édition #1');expect(feedback().className).toContain('is-error');expect(options.request).not.toHaveBeenCalled();
  const pending=deferred();options.request.mockImplementationOnce(()=>pending.promise);
  await choose('sale','on_sale');expect(feedback().textContent).toContain('Vérification de 1 édition…');
  expect(document.querySelector('.selection-bar').getAttribute('aria-busy')).toBe('true');expect([...document.querySelectorAll('.selection-bar button')].every(button=>button.disabled)).toBe(true);
  const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
  pending.reject(Error('Accès refusé.'));await flush();
  expect(feedback().textContent).toContain('Accès refusé.');expect(document.querySelector('.selection-bar').getAttribute('aria-busy')).toBe('false');
  const after=new Event('beforeunload',{cancelable:true});window.dispatchEvent(after);expect(after.defaultPrevented).toBe(false);
});
