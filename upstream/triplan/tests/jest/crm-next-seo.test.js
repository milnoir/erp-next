// « Référencement (SEO) » (#665 parts 3 and 4): the classic overview (cards, Search Console readings, completion per
// type), « Pages et produits » (static pages, objects by type with a pager and a search, the SEO dialog saved as the
// classic page), « Sitemap », « Backlinks » and « IA / LLM », each saved through the classic actions.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const seo=(over={})=>({title:'',description:'',canonical:'',og_image:'',noindex:false,...over});
const page=(key,label,over={})=>({key,label,url:'https://staging.triplan.ma/'+key+'/',seo:seo(over)});
const object=(id,title,over={})=>({id,title,url:'https://staging.triplan.ma/voyage/'+id+'/',has_title:!!over.title,has_description:!!over.description,noindex:!!over.noindex,seo:seo(over)});
const BACKLINKS=[{id:5,source_url:'https://blog.example/article',anchor:'Triplan',target_url:'https://staging.triplan.ma/voyage/agafay/',type:'guest_post',type_label:'Article invité',
  status:'live',status_label:'Actif',domain_rating:38,discovered_at:'2026-12-02',notes:'Lien dans l’introduction.'},
  {id:4,source_url:'https://annuaire.example/',anchor:'',target_url:'',type:'old_type',type_label:'old_type',status:'lost',status_label:'Perdu',domain_rating:null,discovered_at:'2026-11-01',notes:''}];
const KPIS=[{id:1,snapshot_date:'2026-11-27',clicks:450,impressions:13000,ctr:3.46,avg_position:16.2},{id:2,snapshot_date:'2026-12-04',clicks:480,impressions:13600,ctr:3.53,avg_position:15.4}];
const payload=(over={})=>({canEdit:true,today:'2026-12-12',
  links:{guide:'https://staging.triplan.ma/CRM/docs?doc=google-search-console',searchConsole:'https://search.google.com/search-console',sitemap:'https://staging.triplan.ma/sitemap.xml',
    aiGuide:'https://staging.triplan.ma/CRM/docs?doc=llm-optimization',llms:'https://staging.triplan.ma/llms.txt',robots:'https://staging.triplan.ma/robots.txt'},
  pages:[page('home','Accueil',{title:'Triplan',description:'Voyages de groupe.'}),page('faq','FAQ',{title:'FAQ'}),page('evaluation','Évaluation',{noindex:true})],
  types:[{key:'destination',label:'Voyages de groupe',icon:'fa-solid fa-map-location-dot',total:25,missing:16},{key:'activite',label:'Activités',icon:'fa-solid fa-person-hiking',total:6,missing:0},
    {key:'post',label:'Articles',icon:'fa-solid fa-newspaper',total:0,missing:0}],
  sitemap:{total:148,generatedAt:'11/12/2026 06:00',frequency:'weekly',counts:{pages:3,destinations:25,activites:6},
    frequencies:[{key:'daily',label:'Quotidienne'},{key:'weekly',label:'Hebdomadaire'},{key:'monthly',label:'Mensuelle'}],
    types:[{key:'pages',label:'Pages',enabled:true},{key:'destinations',label:'Voyages de groupe',enabled:true},{key:'activites',label:'Activités',enabled:true},{key:'articles',label:'Articles',enabled:false}]},
  backlinks:{total:9,live:6,pending:2,lost:1,items:BACKLINKS.map(item=>({...item})),types:[{key:'guest_post',label:'Article invité'},{key:'other',label:'Autre'}],
    statuses:[{key:'pending',label:'En cours'},{key:'live',label:'Actif'},{key:'lost',label:'Perdu'}]},
  kpis:KPIS.map(kpi=>({...kpi})),
  ai:{intro:'Triplan, agence de voyages.',defaultIntro:'Présentation par défaut.',llms:{generatedAt:'10/12/2026 08:30',bytes:2048},
    bots:[{key:'gptbot',label:'OpenAI GPTBot',category:'training',allowed:false},{key:'perplexitybot',label:'Perplexity (index)',category:'answer',allowed:true}],
    stats:{daily:[{date:'2026-12-11',crawls:3,referrals:0},{date:'2026-12-12',crawls:5,referrals:2}],totals:{crawls:8,referrals:2},
      crawlsByAgent:[{agent:'perplexitybot',label:'Perplexity (index)',hits:5},{agent:'gptbot',label:'OpenAI GPTBot',hits:3}],referralsByAgent:[{agent:'chatgpt',label:'ChatGPT',hits:2}]}},...over});
const objects=({object_type,paged,search})=>{
  if(search==='mer')return {items:[object(130,'Merzouga en groupe')],total:1,total_pages:1,paged:1};
  if(search)return {items:[],total:0,total_pages:0,paged:1};
  if(object_type==='post')return {items:[],total:0,total_pages:0,paged:1};
  return {items:Number(paged)===2?[object(121,'Zagora en groupe')]:[object(101,'Agafay en groupe',{title:'Agafay · Triplan',description:'Le désert.',noindex:true}),object(102,'Atlas en groupe')],total:25,total_pages:2,paged:Number(paged)};
};

describe('SEO page',()=>{
  let host,controller,request,save,notice,charts,media,modal,confirm;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const mount=async(options={})=>{controller=window.TriplanNextSeo.mount(host,{request,save,notice,charts,media,modal,confirm,...options});await controller.ready;await flush();};
  const text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const calls=operation=>request.mock.calls.filter(call=>call[0]===operation).map(call=>call[1]);
  const dialog=()=>document.querySelector('dialog[open]'),form=()=>dialog()?.querySelector('.seo-meta-form');
  const type=async(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  const submit=async target=>{target.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    Element.prototype.scrollIntoView=jest.fn();
    HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
    history.replaceState(null,'','/CRM/seo');
    window.eval(read('seo-page.js'));
    request=jest.fn(async(operation,fields)=>operation==='read'?payload():objects(fields));
    save=jest.fn(async()=>({}));notice=jest.fn();confirm=jest.fn(async()=>true);charts={render:jest.fn(),clear:jest.fn()};media={pick:jest.fn()};
    modal=jest.fn((title,body)=>{const node=document.createElement('dialog');node.innerHTML='<h2>'+title+'</h2>';node.append(body);document.body.append(node);node.showModal();});
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextSeo;document.querySelectorAll('dialog').forEach(node=>node.remove());jest.useRealTimers();});

  test('opens on the overview: the classic cards, one chart per measure with its table and the completion per type',async()=>{
    await mount();
    expect(request).toHaveBeenCalledWith('read',{},expect.any(AbortSignal));
    expect(all('[data-seo-tab]').map(tab=>[tab.dataset.seoTab,text(tab),tab.getAttribute('aria-selected')])).toEqual([['overview','Vue d’ensemble','true'],['pages','Pages et produits','false'],
      ['sitemap','Sitemap','false'],['backlinks','Backlinks','false'],['ia','IA / LLM','false']]);
    expect(all('.seo-card').map(card=>[...card.children].map(text))).toEqual([['Pages statiques','3','2 sans méta-description'],['Fiches produits / objets','31','16 sans méta-description'],
      ['Sitemap','148 URL','Généré le 11/12/2026 06:00'],['Backlinks suivis','9','6 actifs · 2 en cours']]);
    // Clicks and impressions differ in scale: one chart each, never two axes.
    expect(charts.render.mock.calls.map(([plot,config])=>[plot.dataset.seoChart,config])).toEqual([
      ['clicks',{type:'line',labels:['27/11/26','04/12/26'],datasets:[{label:'Clics',data:[450,480]}],format:'number'}],
      ['impressions',{type:'line',labels:['27/11/26','04/12/26'],datasets:[{label:'Impressions',data:[13000,13600]}],format:'number'}]]);
    expect(text(q('.seo-readings summary'))).toBe('Voir les relevés (2)');
    expect(all('.seo-readings tbody th').map(text)).toEqual(['04/12/2026','27/11/2026']);
    expect(all('[data-seo-type-jump]').map(button=>[...button.children].map(text).filter(Boolean))).toEqual([['Voyages de groupe','9/25 complétés'],['Activités','6/6 complétés'],['Articles','Aucun élément publié']]);
    expect(q('[data-seo-type-jump="destination"] .seo-state').classList.contains('is-warn')).toBe(true);
    expect(q('[data-seo-type-jump="activite"] .seo-state').classList.contains('is-ok')).toBe(true);
    expect(q('.seo-links a').getAttribute('href')).toBe('https://search.google.com/search-console');
    expect(q('[data-seo-kpi-form] [name="snapshot_date"]').value).toBe('2026-12-12');
    expect(q('.seo-readonly')).toBeNull();
    // Without a chart module the table is the view, open.
    controller.destroy();await mount({charts:null});
    expect(all('[data-seo-chart]')).toHaveLength(0);
    expect(q('.seo-readings').open).toBe(true);
  });

  test('switches tabs by click or arrow keys, follows ?tab= and opens the tab of the address',async()=>{
    await mount();
    q('[data-seo-tab="pages"]').click();await flush();
    expect(new URL(location.href).searchParams.get('tab')).toBe('pages');
    expect(q('#seo-panel-overview').hidden).toBe(true);
    expect(calls('objects')).toEqual([{object_type:'destination',paged:1,search:''}]);
    expect(all('#seo-panel-pages .seo-block')[0].querySelectorAll('tbody tr')).toHaveLength(3);
    q('[data-seo-tab="pages"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));await flush();
    expect(new URL(location.href).searchParams.get('tab')).toBe('overview');
    expect(document.activeElement).toBe(q('[data-seo-tab="overview"]'));
    expect(q('[data-seo-tab="pages"]').tabIndex).toBe(-1);
    q('[data-seo-tab="overview"]').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));await flush();
    expect(document.activeElement).toBe(q('[data-seo-tab="ia"]'));
    expect(new URL(location.href).searchParams.get('tab')).toBe('ia');
    // The list already read is not read again.
    expect(calls('objects')).toHaveLength(1);
    controller.destroy();request.mockClear();await mount({tab:'pages'});
    expect(q('[data-seo-tab="pages"]').getAttribute('aria-selected')).toBe('true');
    expect(calls('objects')).toHaveLength(1);
    controller.destroy();await mount({tab:'nope'});
    expect(q('[data-seo-tab="overview"]').getAttribute('aria-selected')).toBe('true');
  });

  test('adds a Search Console reading through the classic save, redraws the charts and refuses an empty date',async()=>{
    save=jest.fn(async(action,fields)=>({snapshots:[...KPIS,{id:3,snapshot_date:fields.snapshot_date,clicks:+fields.clicks,impressions:+fields.impressions,ctr:+fields.ctr,avg_position:+fields.avg_position}]}));
    await mount();
    const kpi=q('[data-seo-kpi-form]'),status=()=>q('[data-seo-kpi-status]');
    Object.entries({snapshot_date:'2026-12-11',clicks:'510',impressions:'14200',ctr:'3.59',avg_position:'15.2'}).forEach(([name,value])=>{kpi.elements[name].value=value;});
    charts.render.mockClear();
    await submit(kpi);
    expect(save).toHaveBeenCalledWith('triplan_seo_kpi_save',{snapshot_date:'2026-12-11',clicks:'510',impressions:'14200',ctr:'3.59',avg_position:'15.2'},expect.any(AbortSignal));
    expect([status().textContent,status().dataset.tone]).toEqual(['Relevé du 11/12/2026 enregistré.','success']);
    expect(text(q('.seo-readings summary'))).toBe('Voir les relevés (3)');
    expect(text(q('.seo-readings tbody th'))).toBe('11/12/2026');
    expect(charts.render.mock.calls.map(([,config])=>config.labels.at(-1))).toEqual(['11/12/26','11/12/26']);
    expect(q('[data-seo-kpi-submit]').disabled).toBe(false);

    save.mockRejectedValueOnce(new Error('Date invalide'));
    await submit(kpi);
    expect([status().textContent,status().dataset.tone]).toEqual(['Date invalide','danger']);

    kpi.elements.snapshot_date.value='';save.mockClear();
    await submit(kpi);
    expect(save).not.toHaveBeenCalled();
    expect(status().textContent).toBe('Choisissez la date du relevé.');
    expect(document.activeElement).toBe(kpi.elements.snapshot_date);
    kpi.elements.snapshot_date.value='2026-12-10';kpi.elements.clicks.value='-3';
    await submit(kpi);
    expect(save).not.toHaveBeenCalled();
  });

  test('lists a type page by page, searches it and opens it from the completion list',async()=>{
    await mount();
    q('[data-seo-type-jump="activite"]').click();await flush();
    expect(new URL(location.href).searchParams.get('tab')).toBe('pages');
    expect(q('[data-seo-objects-type]').value).toBe('activite');
    expect(calls('objects').at(-1)).toEqual({object_type:'activite',paged:1,search:''});
    const select=q('[data-seo-objects-type]');
    expect([...select.options].map(option=>option.textContent)).toEqual(['Voyages de groupe (25)','Activités (6)','Articles (0)']);
    select.value='destination';select.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(all('[data-seo-objects] tbody th strong').map(text)).toEqual(['Agafay en groupe','Atlas en groupe']);
    expect(all('[data-seo-objects] tbody tr')[0].querySelectorAll('.seo-state.is-ok')).toHaveLength(2);
    expect(text(all('[data-seo-objects] tbody tr')[0].querySelector('[data-label="Index"]'))).toBe('noindex');
    expect(text(q('.seo-pager span'))).toBe('Page 1 sur 2 · 25 éléments');
    expect(q('[data-seo-page="prev"]').disabled).toBe(true);
    q('[data-seo-page="next"]').click();await flush();
    expect(calls('objects').at(-1)).toEqual({object_type:'destination',paged:2,search:''});
    expect(all('[data-seo-objects] tbody th strong').map(text)).toEqual(['Zagora en groupe']);
    expect(q('[data-seo-page="next"]').disabled).toBe(true);
    expect(document.activeElement).toBe(q('[data-seo-page="prev"]'));

    jest.useFakeTimers();
    await type(q('[data-seo-objects-search]'),' mer ');
    expect(calls('objects').at(-1).search).toBe('');
    jest.advanceTimersByTime(350);await flush();
    expect(calls('objects').at(-1)).toEqual({object_type:'destination',paged:1,search:'mer'});
    expect(text(q('.seo-pager span'))).toBe('Page 1 sur 1 · 1 élément');
    await type(q('[data-seo-objects-search]'),'zzz');jest.advanceTimersByTime(350);await flush();
    expect(text(q('[data-seo-objects] .seo-table-note'))).toBe('Aucun résultat pour « zzz ».');
    expect(q('.seo-pager')).toBeNull();
    await type(q('[data-seo-objects-search]'),'');jest.advanceTimersByTime(350);await flush();
    select.value='post';select.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(text(q('[data-seo-objects] .seo-table-note'))).toBe('Aucun élément publié.');

    request.mockImplementation(async operation=>{if(operation==='objects')throw new Error('Référencement indisponible. Réessayez.');return payload();});
    select.value='activite';select.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(text(q('[data-seo-objects] [role="alert"]'))).toBe('Référencement indisponible. Réessayez.');
    request.mockImplementation(async(operation,fields)=>operation==='read'?payload():objects(fields));
    q('[data-seo-objects-retry]').click();await flush();
    expect(all('[data-seo-objects] tbody th strong').map(text)).toEqual(['Agafay en groupe','Atlas en groupe']);
  });

  test('edits a static page with the classic fields, checks the canonical address and gives the focus back',async()=>{
    await mount({tab:'pages'});
    const opener=q('[data-seo-edit="page:faq"]');
    expect(opener.getAttribute('aria-label')).toBe('Éditer le SEO de FAQ');
    opener.click();await flush();
    expect(modal).toHaveBeenCalledWith('SEO — FAQ',expect.any(HTMLFormElement));
    const f=form();
    expect([f.elements.title.value,f.elements.title.maxLength,f.elements.description.maxLength]).toEqual(['FAQ',70,200]);
    expect(document.activeElement).toBe(f.elements.title);
    expect(f.querySelector('[data-seo-count="title"]').textContent).toBe('3 / 70');
    await type(f.elements.description,'Toutes les réponses sur nos voyages.');
    expect(f.querySelector('[data-seo-count="description"]').textContent).toBe('36 / 200');
    f.elements.canonical.value='javascript:alert(1)';
    await submit(f);
    expect(save).not.toHaveBeenCalled();
    expect(f.elements.canonical.validationMessage).toBe('Saisissez une adresse HTTP(S) complète, ou laissez le champ vide.');
    await type(f.elements.canonical,'https://staging.triplan.ma/faq/');
    expect(f.elements.canonical.validationMessage).toBe('');
    f.elements.noindex.checked=true;
    request.mockClear();
    await submit(f);
    expect(save).toHaveBeenCalledWith('triplan_seo_save_meta',{kind:'page',title:'FAQ',description:'Toutes les réponses sur nos voyages.',og_image:'',canonical:'https://staging.triplan.ma/faq/',noindex:'1',page_key:'faq'},expect.any(AbortSignal));
    expect(dialog()).toBeNull();
    expect(notice).toHaveBeenCalledWith('SEO enregistré.');
    expect(calls('read')).toHaveLength(1);
    expect(calls('objects')).toHaveLength(0);
    expect(document.activeElement).toBe(q('[data-seo-edit="page:faq"]'));
    // Cancel closes without saving and gives the focus back.
    save.mockClear();q('[data-seo-edit="page:home"]').click();await flush();
    form().querySelector('[data-seo-meta-cancel]').click();await flush();
    expect([dialog(),save.mock.calls.length]).toEqual([null,0]);
    expect(document.activeElement).toBe(q('[data-seo-edit="page:home"]'));
  });

  test('edits an object with a share image from the media library, keeps the dialog on a failed save and reloads its list',async()=>{
    media.pick.mockResolvedValueOnce([{url:'javascript:alert(1)'}]).mockResolvedValue([{id:7,url:'https://staging.triplan.ma/wp-content/uploads/agafay.jpg'}]);
    await mount({tab:'pages'});
    q('[data-seo-edit="object:101"]').click();await flush();
    const f=form(),pick=f.querySelector('[data-seo-share-pick]'),remove=f.querySelector('[data-seo-share-remove]'),image=f.querySelector('[data-seo-share-image]');
    expect([f.elements.title.value,f.elements.noindex.checked,image.hidden,remove.hidden]).toEqual(['Agafay · Triplan',true,true,true]);
    pick.click();await flush();
    expect(media.pick).toHaveBeenCalledWith({multiple:false,selectedIds:[],scope:'seo',recordId:0,anchor:pick});
    expect(f.querySelector('[data-seo-share-status]').textContent).toBe('Choisissez une image valide dans la médiathèque.');
    expect(f.elements.og_image.value).toBe('');
    pick.click();await flush();
    expect([f.elements.og_image.value,image.hidden,image.getAttribute('src'),remove.hidden]).toEqual(['https://staging.triplan.ma/wp-content/uploads/agafay.jpg',false,'https://staging.triplan.ma/wp-content/uploads/agafay.jpg',false]);
    expect(f.querySelector('[data-seo-share-label]').textContent).toBe('Modifier l’image');
    remove.click();await flush();
    expect([f.elements.og_image.value,image.hidden,remove.hidden,document.activeElement]).toEqual(['',true,true,pick]);
    pick.click();await flush();

    save.mockRejectedValueOnce(new Error('Référencement indisponible. Réessayez.'));
    await submit(f);
    expect(dialog()).not.toBeNull();
    expect([f.querySelector('.seo-meta-error').hidden,f.querySelector('.seo-meta-error').textContent]).toEqual([false,'Référencement indisponible. Réessayez.']);
    expect(f.elements.title.disabled).toBe(false);
    request.mockClear();
    await submit(f);
    expect(save.mock.calls.at(-1)[1]).toEqual({kind:'object',title:'Agafay · Triplan',description:'Le désert.',og_image:'https://staging.triplan.ma/wp-content/uploads/agafay.jpg',canonical:'',noindex:'1',id:101});
    expect(dialog()).toBeNull();
    expect(calls('objects')).toEqual([{object_type:'destination',paged:1,search:''}]);
    expect(document.activeElement).toBe(q('[data-seo-edit="object:101"]'));
    // Without the media library, the dialog says so.
    controller.destroy();await mount({tab:'pages',media:{}});
    q('[data-seo-edit="object:101"]').click();await flush();
    form().querySelector('[data-seo-share-pick]').click();await flush();
    expect(form().querySelector('[data-seo-share-status]').textContent).toBe('La médiathèque est indisponible. Rechargez la page, puis réessayez.');
  });

  test('saves the sitemap settings as the classic page, keeps unsaved choices across tabs and regenerates',async()=>{
    await mount({tab:'sitemap'});
    const f=()=>q('[data-seo-sitemap-form]'),status=()=>q('[data-seo-sitemap-status]');
    expect(f().elements.frequency.value).toBe('weekly');
    expect(all('[name="types"]').map(input=>[input.value,input.checked,text(input.closest('label'))])).toEqual([['pages',true,'Pages (3)'],['destinations',true,'Voyages de groupe (25)'],
      ['activites',true,'Activités (6)'],['articles',false,'Articles (0)']]);
    expect(text(status())).toBe('Dernière génération : 11/12/2026 06:00 · 148 URL');
    expect(q('.seo-hint a').getAttribute('href')).toBe('https://staging.triplan.ma/sitemap.xml');
    // Unsaved choices survive a tab change, as on the classic page where every tab stays in the page.
    f().elements.frequency.value='monthly';f().elements.frequency.dispatchEvent(new Event('change',{bubbles:true}));
    const activities=f().querySelector('[value="activites"]');activities.checked=false;activities.dispatchEvent(new Event('change',{bubbles:true}));
    q('[data-seo-tab="backlinks"]').click();await flush();q('[data-seo-tab="sitemap"]').click();await flush();
    expect([f().elements.frequency.value,f().querySelector('[value="activites"]').checked]).toEqual(['monthly',false]);

    let answer;save.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve;}));
    await submit(f());
    expect(save).toHaveBeenCalledWith('triplan_seo_sitemap_settings',{frequency:'monthly',types:'pages,destinations'},expect.any(AbortSignal));
    const button=q('[data-seo-sitemap-save]');
    expect([controller.busy(),button.disabled,button.getAttribute('aria-busy'),text(button),text(status())]).toEqual([true,true,'true','Enregistrement…','Enregistrement des paramètres…']);
    answer({status:{generated_at:'2026-12-12 09:15:00',counts:{pages:3,destinations:25},frequency:'monthly',next_run:false,total:28}});await flush();
    expect([controller.busy(),button.disabled,text(button)]).toEqual([false,false,'Enregistrer les paramètres']);
    expect([text(status()),status().dataset.tone]).toEqual(['Paramètres enregistrés. Dernière génération : 12/12/2026 09:15 · 28 URL','success']);
    expect(text(q('[data-seo-sitemap-count="activites"]'))).toBe('(0)');

    save.mockRejectedValueOnce(new Error('Référencement indisponible. Réessayez.'));
    q('[data-seo-sitemap-regenerate]').click();await flush();
    expect(save).toHaveBeenLastCalledWith('triplan_seo_sitemap_regenerate',{},expect.any(AbortSignal));
    expect([text(status()),status().dataset.tone]).toEqual(['Référencement indisponible. Réessayez.','danger']);
    save.mockResolvedValueOnce({status:{generated_at:'2026-12-12 09:20:00',counts:{pages:3,destinations:25},frequency:'monthly',total:28}});
    q('[data-seo-sitemap-regenerate]').click();await flush();
    expect(text(status())).toBe('Sitemap régénéré. Dernière génération : 12/12/2026 09:20 · 28 URL');
    // The saved values are now the page's: the overview card follows.
    q('[data-seo-tab="overview"]').click();await flush();
    expect([...all('.seo-card')[2].children].map(text)).toEqual(['Sitemap','28 URL','Généré le 12/12/2026 09:20']);
    q('[data-seo-tab="sitemap"]').click();await flush();
    expect([f().elements.frequency.value,f().querySelector('[value="activites"]').checked]).toEqual(['monthly',false]);
  });

  test('lists the backlinks, adds and edits them through the classic save with checked addresses, and deletes after confirmation',async()=>{
    await mount({tab:'backlinks'});
    expect(all('[data-seo-backlink-cards] .seo-card').map(card=>[...card.children].map(text))).toEqual([['Total','9','backlinks suivis'],['Actifs','6','en ligne'],
      ['En cours','2','demandés ou à vérifier'],['Perdus','1','retirés']]);
    const rows=()=>all('[data-seo-backlinks] tr').map(row=>[...row.children].slice(0,7).map(text));
    expect(rows()).toEqual([['blog.example/article','Triplan','staging.triplan.ma/voyage/agafay','Article invité','Actif','38','02/12/2026'],
      ['annuaire.example','—','—','old_type','Perdu','—','01/11/2026']]);
    expect(q('[data-seo-backlinks] tr .seo-state').className).toBe('seo-state is-ok');
    expect(all('[data-seo-backlinks] tr')[1].querySelector('.seo-state').className).toBe('seo-state is-danger');
    expect(q('[data-seo-backlinks] th a').getAttribute('href')).toBe('https://blog.example/article');

    const add=q('[data-seo-backlink-add]');
    add.click();await flush();
    expect(modal).toHaveBeenLastCalledWith('Ajouter un backlink',expect.any(HTMLFormElement));
    let f=dialog().querySelector('.seo-backlink-form');
    expect([f.elements.type.value,f.elements.status.value,f.elements.discovered_at.value,document.activeElement]).toEqual(['other','pending','2026-12-12',f.elements.source_url]);
    await submit(f);
    expect(f.elements.source_url.validationMessage).toBe('Saisissez l’adresse de la page qui contient le lien.');
    await type(f.elements.source_url,'blog.example/page');
    await submit(f);
    expect(f.elements.source_url.validationMessage).toBe('Saisissez une adresse HTTP(S) complète.');
    await type(f.elements.source_url,'https://nouveau.example/page');
    await type(f.elements.target_url,'javascript:alert(1)');
    await submit(f);
    expect(f.elements.target_url.validationMessage).toBe('Saisissez une adresse HTTP(S) complète, ou laissez le champ vide.');
    expect(save).not.toHaveBeenCalled();
    await type(f.elements.target_url,'');
    f.elements.domain_rating.value='45';f.elements.notes.value='  Relancer le 15/12. ';
    save.mockResolvedValueOnce({items:[{...BACKLINKS[0],id:6,source_url:'https://nouveau.example/page',anchor:'',target_url:'',type:'other',type_label:'Autre',status:'pending',status_label:'En cours',domain_rating:45,discovered_at:'2026-12-12'},...BACKLINKS],
      summary:{total:3,live:1,pending:1,lost:1}});
    await submit(f);
    expect(save).toHaveBeenCalledWith('triplan_seo_backlink_save',{id:'',source_url:'https://nouveau.example/page',anchor:'',target_url:'',type:'other',status:'pending',domain_rating:'45',
      discovered_at:'2026-12-12',notes:'  Relancer le 15/12. '},expect.any(AbortSignal));
    expect([dialog(),notice.mock.calls.at(-1)[0]]).toEqual([null,'Backlink enregistré.']);
    expect(all('[data-seo-backlink-cards] strong').map(text)).toEqual(['3','1','1','1']);
    expect(rows()[0].slice(0,5)).toEqual(['nouveau.example/page','—','—','Autre','En cours']);

    // An edit keeps its values; a failed save keeps the dialog; a saved one gives the focus to its row.
    q('[data-seo-backlink-edit="4"]').click();await flush();
    expect(modal).toHaveBeenLastCalledWith('Modifier le backlink',expect.any(HTMLFormElement));
    f=dialog().querySelector('.seo-backlink-form');
    // A type the list no longer has falls back to « Autre », as the server's save does.
    expect([f.elements.source_url.value,f.elements.type.value,f.elements.status.value,f.elements.domain_rating.value,f.elements.discovered_at.value]).toEqual(['https://annuaire.example/','other','lost','','2026-11-01']);
    save.mockRejectedValueOnce(new Error('Enregistrement impossible (URL source requise).'));
    await submit(f);
    expect([dialog()!==null,f.querySelector('.seo-meta-error').hidden,text(f.querySelector('.seo-meta-error')),f.elements.source_url.disabled]).toEqual([true,false,'Enregistrement impossible (URL source requise).',false]);
    expect(document.activeElement).toBe(f.querySelector('[data-seo-backlink-save]'));
    save.mockResolvedValueOnce({items:BACKLINKS,summary:{total:2,live:1,pending:0,lost:1}});
    await submit(f);
    expect(save.mock.calls.at(-1)[1]).toMatchObject({id:4,source_url:'https://annuaire.example/',type:'other',status:'lost',domain_rating:''});
    expect(document.activeElement).toBe(q('[data-seo-backlink-edit="4"]'));

    // Deleting asks first; a refusal changes nothing.
    confirm.mockResolvedValueOnce(false);save.mockClear();
    q('[data-seo-backlink-delete="4"]').click();await flush();
    expect(confirm).toHaveBeenCalledWith({title:'Supprimer ce backlink ?',message:'annuaire.example',confirmLabel:'Supprimer',danger:true});
    expect(save).not.toHaveBeenCalled();
    save.mockResolvedValueOnce({items:[BACKLINKS[0]],summary:{total:1,live:1,pending:0,lost:0}});
    q('[data-seo-backlink-delete="4"]').click();await flush();
    expect(save).toHaveBeenCalledWith('triplan_seo_backlink_delete',{id:4},expect.any(AbortSignal));
    expect([rows().length,notice.mock.calls.at(-1)[0],document.activeElement]).toEqual([1,'Backlink supprimé.',q('[data-seo-backlink-edit="5"]')]);
    save.mockResolvedValueOnce({items:[],summary:{total:0,live:0,pending:0,lost:0}});
    q('[data-seo-backlink-delete="5"]').click();await flush();
    expect(text(q('[data-seo-backlinks]'))).toBe('Aucun backlink suivi pour l’instant.');
    expect(document.activeElement).toBe(add.isConnected ? add : q('[data-seo-backlink-add]'));
  });

  test('saves llms.txt and the AI robots as the classic page, and draws one chart per measure with its table',async()=>{
    await mount({tab:'ia'});
    expect(charts.render.mock.calls.map(([plot,config])=>[plot.dataset.seoAiChart,config])).toEqual([
      ['crawls',{type:'line',labels:['11/12','12/12'],datasets:[{label:'Passages de robots IA',data:[3,5]}],format:'number'}],
      ['referrals',{type:'line',labels:['11/12','12/12'],datasets:[{label:'Visites depuis une IA',data:[0,2]}],format:'number'}]]);
    expect(all('#seo-panel-ia .seo-cards .seo-card strong').map(text)).toEqual(['8','2']);
    expect(all('.seo-agents li').map(item=>[...item.children].map(text))).toEqual([['Perplexity (index)','5'],['OpenAI GPTBot','3'],['ChatGPT','2']]);
    expect(all('.seo-ai-daily tbody tr').map(row=>[...row.children].map(text))).toEqual([['12/12/2026','5','2'],['11/12/2026','3','0']]);
    expect(all('[data-seo-ai-policy-form] fieldset').map(set=>[text(set.querySelector('legend')),...[...set.querySelectorAll('input')].map(input=>input.value+':'+input.checked)]))
      .toEqual([['Moteurs de réponse','perplexitybot:true'],['Entraînement et index','gptbot:false']]);
    expect(all('#seo-panel-ia a.button').map(link=>link.getAttribute('href'))).toEqual(['https://staging.triplan.ma/llms.txt','https://staging.triplan.ma/robots.txt']);
    expect(text(q('[data-seo-llms-status]'))).toBe('Dernière génération : 10/12/2026 08:30 · 2 048 octets');

    const llms=q('[data-seo-llms-form]'),intro=llms.elements.intro;
    expect(intro.value).toBe('Triplan, agence de voyages.');
    await type(intro,'Une agence #echec');
    save.mockRejectedValueOnce(new Error('Référencement indisponible. Réessayez.'));
    await submit(llms);
    expect([text(q('[data-seo-llms-status]')),q('[data-seo-llms-status]').dataset.tone,intro.value]).toEqual(['Référencement indisponible. Réessayez.','danger','Une agence #echec']);
    // An empty introduction gives the default one back, as the server does.
    await type(intro,'  ');
    save.mockResolvedValueOnce({status:{generated_at:'2026-12-12 10:00:00',bytes:2100}});
    await submit(llms);
    expect(save).toHaveBeenLastCalledWith('triplan_llms_regenerate',{intro:'  '},expect.any(AbortSignal));
    expect([intro.value,text(q('[data-seo-llms-status]'))]).toEqual(['Présentation par défaut.','llms.txt régénéré. Dernière génération : 12/12/2026 10:00 · 2 100 octets']);

    const policy=q('[data-seo-ai-policy-form]'),gpt=policy.querySelector('[value="gptbot"]');
    gpt.checked=true;gpt.dispatchEvent(new Event('change',{bubbles:true}));
    save.mockResolvedValueOnce({policy:{gptbot:true,perplexitybot:true}});
    await submit(policy);
    expect(save).toHaveBeenLastCalledWith('triplan_ai_policy_save',{allowed:'perplexitybot,gptbot'},expect.any(AbortSignal));
    expect(text(q('[data-seo-ai-policy-status]'))).toBe('Accès enregistrés : 2 robots autorisés sur 2.');
    // No chart module: no canvas, and the table is open.
    controller.destroy();await mount({tab:'ia',charts:null});
    expect([all('[data-seo-ai-chart]').length,q('#seo-panel-ia .seo-readings').open]).toEqual([0,true]);
  });

  test('is read-only without the administrator right, and offers a retry when the page cannot load',async()=>{
    request=jest.fn(async(operation,fields)=>operation==='read'?payload({canEdit:false}):objects(fields));
    await mount();
    expect(text(q('.seo-readonly'))).toBe('Lecture seule : seuls les administrateurs enregistrent le référencement.');
    expect(q('[data-seo-kpi-form]')).toBeNull();
    expect(all('.seo-readings tbody tr')).toHaveLength(2);
    q('[data-seo-tab="pages"]').click();await flush();
    const opener=q('[data-seo-edit="page:home"]');
    expect([text(opener),opener.getAttribute('aria-label')]).toEqual(['Voir','Voir le SEO de Accueil']);
    opener.click();await flush();
    const f=form();
    expect([f.elements.title.readOnly,f.elements.description.readOnly,f.elements.canonical.readOnly,f.elements.noindex.disabled]).toEqual([true,true,true,true]);
    expect([f.querySelector('[data-seo-share-pick]'),f.querySelector('[data-seo-meta-save]')]).toEqual([null,null]);
    await submit(f);
    expect(save).not.toHaveBeenCalled();
    expect(text(f.querySelector('[data-seo-meta-cancel]'))).toBe('Fermer');
    f.querySelector('[data-seo-meta-cancel]').click();await flush();
    expect(dialog()).toBeNull();
    // The three other tabs show their settings without a save.
    q('[data-seo-tab="sitemap"]').click();await flush();
    expect([q('[data-seo-sitemap-form] select').disabled,all('[name="types"]').every(input=>input.disabled),q('[data-seo-sitemap-form] button')]).toEqual([true,true,null]);
    q('[data-seo-tab="backlinks"]').click();await flush();
    expect([q('[data-seo-backlink-add]'),q('[data-seo-backlink-delete]')]).toEqual([null,null]);
    const view=q('[data-seo-backlink-edit="5"]');
    expect([text(view),view.getAttribute('aria-label')]).toEqual(['Voir','Voir le backlink de blog.example/article']);
    view.click();await flush();
    const b=dialog().querySelector('.seo-backlink-form');
    expect([b.elements.source_url.readOnly,b.elements.type.disabled,b.querySelector('[data-seo-backlink-save]'),text(b.querySelector('[data-seo-dialog-cancel]'))]).toEqual([true,true,null,'Fermer']);
    await submit(b);
    expect(save).not.toHaveBeenCalled();
    b.querySelector('[data-seo-dialog-cancel]').click();await flush();
    q('[data-seo-tab="ia"]').click();await flush();
    expect([q('[data-seo-llms-form] textarea').readOnly,all('[name="allowed"]').every(input=>input.disabled),q('[data-seo-llms-save]'),q('[data-seo-ai-policy-save]')]).toEqual([true,true,null,null]);
    await submit(q('[data-seo-ai-policy-form]'));
    expect(save).not.toHaveBeenCalled();

    controller.destroy();
    request=jest.fn().mockRejectedValueOnce(new Error('Accès au référencement refusé.')).mockImplementation(async()=>payload());
    await mount();
    expect(text(q('.seo-error'))).toContain('Accès au référencement refusé.');
    q('[data-seo-retry]').click();await flush();
    expect(q('#seo-title').textContent).toBe('Référencement (SEO)');
  });
});
