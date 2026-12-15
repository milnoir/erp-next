// « Contenu du site » (#665 parts 1 and 2): the classic website content editor, its search, its changed-only save, its
// reset and its rich editors (desktop menu, « À propos » cards, Business activities, B2B logos).
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const field=(page,key,label,value,type='text',extra={})=>({key,page,label,type,value,...extra});
const TEAM=[{key:'name',label:'Prénom / nom',type:'text'},{key:'group',label:'Groupe',type:'select',options:[{value:'leadership',label:'Direction'},{value:'support',label:'Préparation et support'},{value:'field',label:'Terrain'}]},
  {key:'mission',label:'Mission',type:'textarea'},{key:'image',label:'Portrait',type:'image'},{key:'icon',label:'Icône Font Awesome',type:'icon'}];
const MENU=[{label:'Accueil',href:'/',new_tab:false},{label:'Voyages',href:'/nos-voyage-en-groupe/',new_tab:false},{label:'Business',href:'/business/',new_tab:true}];
const LOGOS=[{value:'41',url:'https://staging.triplan.ma/wp-content/uploads/alpha.png',title:'Client Alpha',description:'Séminaire',available:true},
  {value:'42',url:'https://staging.triplan.ma/wp-content/uploads/beta.png',title:'Client Beta',description:'',available:true},
  {value:'https://triplan.ma/wp-content/uploads/old.png',url:'https://triplan.ma/wp-content/uploads/old.png',title:'Ancien',description:'',available:false}];
const payload=(over={})=>({site:'https://staging.triplan.ma/',canEdit:true,imageNonce:'img-nonce',imageMax:8388608,
  menuPages:[{href:'/',label:'Accueil'},{href:'/contact/',label:'Contact'},{href:'/faq/',label:'FAQ'}],
  logos:{items:LOGOS.map(logo=>({...logo})),limit:24,nonce:'logo-nonce',max:2097152},pages:[
  {key:'home_v5',label:'Accueil',group:'Pages du site',icon:'fa-solid fa-house',description:'Textes et images de l’accueil.',preview:'https://staging.triplan.ma/',logos:'business',sections:[
    {key:'meta',label:'Titre de l’onglet',description:'Titre de la page affiché dans le navigateur.',links:[],fields:[field('home_v5','page_title','Titre de l’onglet','Triplan · Voyages')]},
    {key:'navigation',label:'En-tête et navigation partagés',description:'Ces textes sont communs à toutes les pages du site.',links:[{label:'Personnaliser le menu sur ordinateur',url:'https://staging.triplan.ma/CRM/website-content?page_tab=header'}],
      fields:[field('header','nav_home','Accueil','Accueil')]},
    {key:'hero',label:'Bannière d’accueil',description:'Titre et images.',links:[],fields:[field('home_v5','hero_lead','Accroche','Partez en groupe.','textarea'),
      field('home_v5','hero_image_mobile','Image sur mobile','','image',{url:''}),field('home_v5','hero_url','Lien','/voyages/','url')]},
    {key:'business',label:'Entreprises',description:'Bloc Business.',links:[{label:'Gérer les avis Google',url:'https://staging.triplan.ma/CRM/api-keys'}],fields:[field('home_v5','business_title','Titre','Vos équipes')]}]},
  {key:'about',label:'À propos',group:'Pages du site',icon:'fa-solid fa-circle-info',description:'',preview:'https://staging.triplan.ma/a-propos/',logos:'',sections:[
    {key:'values',label:'Nos valeurs',description:'Cartes.',links:[],fields:[field('about','values_title','Titre','Ce qui nous anime'),field('about','team_cards','Profils','','about_collection',
      {kind:'about',schema:TEAM,items:[{name:'Salma',group:'leadership',mission:'Fixe le cap.',image:'7',icon:''},{name:'Yassine',group:'',mission:'',image:'',icon:'fa-solid fa-compass'}],
        images:[{image:'https://staging.triplan.ma/wp-content/uploads/salma.jpg'},{image:''}]})]}]},
  {key:'destination',label:'Voyage : fiche et réservation',group:'Fiches et réservation',icon:'fa-solid fa-map',description:'',preview:'https://staging.triplan.ma/voyage/',logos:'',sections:[
    {key:'booking',label:'Formulaire de réservation',description:'Titres avant le paiement.',links:[],fields:[field('destination','booking_title','Titre','Réserver ma place')]}]},
  {key:'header',label:'Navigation du site',group:'Éléments communs',icon:'fa-solid fa-bars',description:'',preview:'https://staging.triplan.ma/',logos:'',sections:[
    {key:'desktop',label:'Menu sur ordinateur',description:'Liens du menu.',links:[],fields:[field('header','desktop_menu','Éléments du menu','','header_navigation',{items:MENU.map(item=>({...item})),max:20})]},
    {key:'nav',label:'Libellés d’origine',description:'Libellés.',links:[],fields:[field('header','nav_home','Accueil','Accueil')]}]}],...over});

describe('website content page',()=>{
  let host,controller,request,upload,uploadLogo,confirm,notice;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const mount=async(options={})=>{controller=window.TriplanNextWebsiteContent.mount(host,{request,upload,uploadLogo,confirm,notice,...options});await controller.ready;await flush();};
  const edit=async(input,value)=>{if(input.type==='checkbox')input.checked=value;else input.value=value;input.dispatchEvent(new Event(input.tagName==='SELECT'||input.type==='checkbox'?'change':'input',{bubbles:true}));await flush();};
  const files=async(input,list)=>{Object.defineProperty(input,'files',{value:list,configurable:true});input.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
  const rows=()=>all('[data-row]').map(row=>row.querySelector('[data-menu-input$="|label"]').value);
  const lastSave=()=>request.mock.calls.filter(call=>call[0]==='save').at(-1)?.[1];
  const type=async(id,value)=>{const input=q('[data-content-field="'+id+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  const search=async value=>{const input=q('[data-site-content-search]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  const page=key=>q('[data-site-content-page="'+key+'"]');
  const status=()=>q('[data-site-content-status]').textContent;
  const shownFields=()=>all('[data-field-id]:not([hidden])').map(node=>node.dataset.fieldId);
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    Element.prototype.scrollIntoView=jest.fn();
    history.replaceState(null,'','/CRM/website-content');
    window.eval(read('website-content-page.js'));
    request=jest.fn(async()=>payload());upload=jest.fn();uploadLogo=jest.fn();confirm=jest.fn(async()=>true);notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextWebsiteContent;});

  test('lists the pages in their groups and opens the page of the address on its first block',async()=>{
    await mount({page:'about'});
    expect(request).toHaveBeenCalledWith('read',{},expect.any(AbortSignal));
    expect(all('.site-content-group').map(node=>node.textContent)).toEqual(['Pages du site','Fiches et réservation','Éléments communs']);
    expect(page('home_v5').textContent).toContain('5 blocs · 6 champs · logos');
    expect(page('about').getAttribute('aria-current')).toBe('true');
    expect(q('#site-content-title').textContent).toBe('À propos');
    expect(new URL(location.href).searchParams.get('page_tab')).toBe('about');
    expect(all('details[data-section]').map(node=>node.open)).toEqual([true]);
    expect(q('a.button[href="https://staging.triplan.ma/a-propos/"]').textContent).toContain('Prévisualiser');
    page('home_v5').click();await flush();
    expect(new URL(location.href).searchParams.get('page_tab')).toBe('home_v5');
    expect(all('details[data-section]').map(node=>node.open)).toEqual([true,false,false,false,false]);
    // The B2B logos follow their block, as on the classic page.
    expect(q('[data-section="business"]').nextElementSibling.dataset.section).toBe('b2b-logos');
    expect(q('[data-site-content-jump] option[value="b2b-logos"]').previousElementSibling.value).toBe('business');
    // An unknown page opens the first one.
    controller.destroy();await mount({page:'nope'});
    expect(q('#site-content-title').textContent).toBe('Accueil');
  });

  test('saves only the fields changed, empty ones included, the shared header text under its own page',async()=>{
    await mount();
    expect(q('[data-site-content-save]').disabled).toBe(true);
    expect(status()).toBe('Aucune modification en attente.');
    await type('header:nav_home','Bienvenue');
    await type('home_v5:hero_lead','');
    await type('home_v5:page_title','Triplan · Voyages');// Back to the saved value: no longer a change.
    expect(status()).toBe('2 champs modifiés · à enregistrer');
    expect(page('home_v5').querySelector('.site-content-dirty')).not.toBeNull();
    expect(page('header').querySelector('.site-content-dirty')).not.toBeNull();
    const saved=payload();saved.pages[0].sections[1].fields[0].value='Bienvenue';saved.pages[3].sections[1].fields[0].value='Bienvenue';saved.pages[0].sections[2].fields[0].value='';
    request.mockResolvedValueOnce({message:'Le contenu du site a été enregistré et le cache public a été purgé.',...saved});
    q('[data-site-content-save]').click();await flush();
    expect(request).toHaveBeenLastCalledWith('save',{'content[header][nav_home]':'Bienvenue','content[home_v5][hero_lead]':''},expect.any(AbortSignal));
    expect(notice).toHaveBeenCalledWith('Le contenu du site a été enregistré et le cache public a été purgé.');
    expect(status()).toBe('Aucune modification en attente.');
    expect(all('.site-content-dirty')).toHaveLength(0);
    // The shared text is the same value on the menu's own page.
    page('header').click();await flush();
    q('[data-section="nav"]').open=true;
    expect(q('[data-content-field="header:nav_home"]').value).toBe('Bienvenue');
  });

  test('a refused save keeps every change and says why; a field typed into during the save stays changed',async()=>{
    await mount();
    await type('home_v5:page_title','Nouveau titre');
    request.mockRejectedValueOnce(Error('Seuls les administrateurs enregistrent le contenu du site.'));
    q('[data-site-content-save]').click();await flush();
    expect(status()).toBe('Enregistrement impossible : Seuls les administrateurs enregistrent le contenu du site. Vos modifications sont conservées.');
    expect(q('[data-site-content-savebar]').classList.contains('is-error')).toBe(true);
    expect(q('[data-content-field="home_v5:page_title"]').value).toBe('Nouveau titre');
    expect(q('[data-site-content-save]').disabled).toBe(false);
    expect(notice).not.toHaveBeenCalled();

    let answer;request.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve;}));
    q('[data-site-content-save]').click();await flush();
    expect(status()).toBe('Enregistrement en cours…');
    expect(q('[data-site-content-save]').disabled).toBe(true);
    await type('home_v5:page_title','Titre retouché');
    const saved=payload();saved.pages[0].sections[0].fields[0].value='Nouveau titre';
    answer({message:'Enregistré.',...saved});await flush();
    expect(q('[data-content-field="home_v5:page_title"]').value).toBe('Titre retouché');
    expect(status()).toBe('1 champ modifié · à enregistrer');
  });

  test('the search keeps the pages and fields that match, opens their blocks and restores them after',async()=>{
    await mount();
    await search('réserver');
    expect(all('.site-content-pages li:not([hidden]) [data-site-content-page]').map(node=>node.dataset.siteContentPage)).toEqual(['destination']);
    expect(q('#site-content-title').textContent).toBe('Voyage : fiche et réservation');
    expect(q('[data-site-content-search-status]').textContent).toBe('1 page correspondante');
    expect(all('.site-content-group:not([hidden])').map(node=>node.textContent)).toEqual(['Fiches et réservation']);
    expect(q('[data-site-content-picker] option[value="home_v5"]').disabled).toBe(true);
    await search('accueil bienvenue');
    expect(q('[data-site-content-search-status]').textContent).toBe('Aucun résultat. Essayez un autre mot.');
    expect(q('.site-content-no-match').hidden).toBe(false);
    page('home_v5').click();await flush();
    await search('ACCROCHE');
    expect(shownFields()).toEqual(['home_v5:hero_lead']);
    expect(q('[data-section="hero"]').open).toBe(true);
    expect(q('[data-section="meta"]').hidden).toBe(true);
    await search('');
    expect(q('[data-site-content-search-status]').hidden).toBe(true);
    expect(all('details[data-section]').map(node=>node.open)).toEqual([true,false,false,false,false]);
    expect(shownFields()).toContain('home_v5:page_title');
    // The menu's links, the cards' texts and the logos' titles are searched too.
    await search('client beta');
    expect(q('[data-section="b2b-logos"]').open).toBe(true);
    expect(q('[data-section="hero"]').hidden).toBe(true);
    await search('yassine');
    expect(q('#site-content-title').textContent).toBe('À propos');
    await search('nos-voyage-en-groupe');
    expect(q('#site-content-title').textContent).toBe('Navigation du site');
    expect(shownFields()).toEqual(['header:desktop_menu']);
  });

  test('« Réinitialiser » asks first and drops only the page’s own changes',async()=>{
    await mount();
    await type('home_v5:page_title','Brouillon');
    await type('header:nav_home','Bienvenue');
    confirm.mockResolvedValueOnce(false);
    q('[data-site-content-reset]').click();await flush();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Réinitialiser « Accueil » ?',danger:true,confirmLabel:'Réinitialiser',
      message:'Rétablir les textes et images par défaut de cette page ? Ses modifications non enregistrées seront abandonnées.'}));
    expect(request).toHaveBeenCalledTimes(1);
    request.mockResolvedValueOnce({message:'Cette page utilise de nouveau les textes par défaut.',...payload()});
    q('[data-site-content-reset]').click();await flush();
    expect(request).toHaveBeenLastCalledWith('reset',{page:'home_v5'},expect.any(AbortSignal));
    expect(notice).toHaveBeenCalledWith('Cette page utilise de nouveau les textes par défaut.');
    expect(q('[data-content-field="home_v5:page_title"]').value).toBe('Triplan · Voyages');
    // The header text is the header page's: it stays a change to save.
    expect(status()).toBe('1 champ modifié · à enregistrer');
  });

  test('an image uploads through the classic action and is published with the next save; « Retirer » empties it',async()=>{
    await mount();
    q('[data-section="hero"]').open=true;
    const choose=async file=>{const input=q('[data-image-file="home_v5:hero_image_mobile"]');Object.defineProperty(input,'files',{value:[file],configurable:true});input.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
    const imageStatus=()=>q('[data-field-id="home_v5:hero_image_mobile"] .site-content-image-status').textContent;
    expect(q('[data-field-id="home_v5:hero_image_mobile"]').textContent).toContain('Aucune image sélectionnée');
    await choose(new File(['x'],'logo.gif',{type:'image/gif'}));
    expect(imageStatus()).toBe('Format non accepté. Utilisez une image PNG, JPG ou WebP.');
    expect(upload).not.toHaveBeenCalled();
    upload.mockResolvedValueOnce({id:812,url:'https://staging.triplan.ma/wp-content/uploads/mobile.webp',alt:''});
    await choose(new File(['x'],'mobile.webp',{type:'image/webp'}));
    expect(upload).toHaveBeenCalledWith(expect.any(File),'img-nonce',expect.any(AbortSignal));
    expect(imageStatus()).toBe('Image téléversée. Enregistrez le contenu pour publier le changement.');
    expect(q('[data-field-id="home_v5:hero_image_mobile"] img').getAttribute('src')).toBe('https://staging.triplan.ma/wp-content/uploads/mobile.webp');
    expect(q('[data-image-select="home_v5:hero_image_mobile"]').textContent).toBe('Modifier l’image');
    expect(status()).toBe('1 champ modifié · à enregistrer');
    q('[data-image-clear="home_v5:hero_image_mobile"]').click();await flush();
    expect(imageStatus()).toBe('L’image a été retirée. Enregistrez le contenu pour publier le changement.');
    expect(q('[data-field-id="home_v5:hero_image_mobile"] img')).toBeNull();
    expect(status()).toBe('Aucune modification en attente.');
    upload.mockRejectedValueOnce(Error('L’image doit peser moins de 8 Mo.'));
    await choose(new File(['x'],'big.png',{type:'image/png'}));
    expect(imageStatus()).toBe('L’image doit peser moins de 8 Mo.');
    expect(status()).toBe('Aucune modification en attente.');
  });

  test('the desktop menu adds, fills, moves, removes and restores links, then saves them as the classic JSON',async()=>{
    await mount({page:'header'});
    expect(rows()).toEqual(['Accueil','Voyages','Business']);
    expect(q('[data-menu-input$="|new_tab"]:checked').closest('[data-row]').querySelector('[data-menu-input$="|label"]').value).toBe('Business');
    expect(q('.site-content-menu .site-content-count').textContent).toBe('3 / 20');
    expect(all('#site-content-menu-pages option').map(option=>option.value)).toEqual(['/','/contact/','/faq/']);
    expect(q('[data-rich-action="up"]').disabled).toBe(true);
    // An untouched menu is never sent.
    await type('header:nav_home','Bienvenue');
    q('[data-site-content-save]').click();await flush();
    expect(lastSave()).toEqual({'content[header][nav_home]':'Bienvenue'});

    q('[data-rich-action="add"]').click();await flush();
    expect(rows()).toEqual(['Accueil','Voyages','Business','']);
    expect(document.activeElement.dataset.menuInput).toMatch(/\|label$/);
    expect(q('.site-content-menu .site-content-rich-status').textContent).toBe('Élément ajouté. Renseignez son libellé et son lien.');
    // A suggested page fills the empty label.
    const fresh=all('[data-row]').at(-1).dataset.row;
    await edit(q('[data-menu-input="'+fresh+'|href"]'),'/contact/');
    expect(rows().at(-1)).toBe('Contact');
    await edit(q('[data-menu-input="'+fresh+'|new_tab"]'),true);
    expect(status()).toBe('1 champ modifié · à enregistrer');

    const voyages=all('[data-row]')[1].dataset.row;
    q('[data-rich-action="remove"][data-rich-uid="'+voyages+'"]').click();await flush();
    expect(rows()).toEqual(['Accueil','Business','Contact']);
    expect(q('.site-content-menu .site-content-rich-status').textContent).toBe('Élément supprimé. Enregistrez pour publier ce changement.');
    q('[data-rich-action="undo"]').click();await flush();
    expect(rows()).toEqual(['Accueil','Voyages','Business','Contact']);
    expect(q('[data-rich-action="undo"]')).toBeNull();
    q('[data-rich-action="up"][data-rich-uid="'+fresh+'"]').click();await flush();
    expect(rows()).toEqual(['Accueil','Voyages','Contact','Business']);
    expect(document.activeElement).toBe(q('[data-rich-action="up"][data-rich-uid="'+fresh+'"]'));
    expect(q('[data-rich-action="remove"][data-rich-uid="'+fresh+'"]').getAttribute('aria-label')).toBe('Supprimer Contact');

    // A link the server would refuse stops the save on that field.
    q('[data-rich-action="add"]').click();await flush();
    const bad=all('[data-row]').at(-1).dataset.row;
    await edit(q('[data-menu-input="'+bad+'|label"]'),'Piège');
    await edit(q('[data-menu-input="'+bad+'|href"]'),'javascript:alert(1)');
    const saves=request.mock.calls.length;
    q('[data-site-content-save]').click();await flush();
    expect(request.mock.calls.length).toBe(saves);
    expect(status()).toBe('Complétez le menu avant d’enregistrer.');
    expect(document.activeElement).toBe(q('[data-menu-input="'+bad+'|href"]'));
    expect(document.activeElement.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement.validationMessage).toBe('Choisissez une page, un chemin /page/, une ancre #section ou un lien HTTP(S).');
    q('[data-rich-action="remove"][data-rich-uid="'+bad+'"]').click();await flush();

    const saved=payload();saved.pages[3].sections[0].fields[0].items=[...MENU.slice(0,2),{label:'Contact',href:'/contact/',new_tab:true},MENU[2]];
    request.mockResolvedValueOnce({message:'Enregistré.',...saved});
    q('[data-site-content-save]').click();await flush();
    expect(JSON.parse(lastSave()['content[header][desktop_menu]'])).toEqual(saved.pages[3].sections[0].fields[0].items);
    expect(status()).toBe('Aucune modification en attente.');
    expect(rows()).toEqual(['Accueil','Voyages','Contact','Business']);
  });

  test('the menu stops at 20 links',async()=>{
    const full=payload();full.pages[3].sections[0].fields[0].items=Array.from({length:20},(_,index)=>({label:'Lien '+index,href:'/l'+index+'/',new_tab:false}));
    request.mockResolvedValue(full);
    await mount({page:'header'});
    expect(q('[data-rich-action="add"]').disabled).toBe(true);
    expect(q('.site-content-menu .site-content-count').textContent).toBe('20 / 20');
  });

  test('cards add, edit, move and remove, take an uploaded image and save in the classic order of their fields',async()=>{
    await mount({page:'about'});
    const cards=()=>all('[data-card-heading]').map(node=>node.textContent);
    expect(cards()).toEqual(['1 · Salma','2 · Yassine']);
    // A card without a group shows the classic default; Salma's portrait has its address.
    const yassine=all('[data-card]')[1].dataset.card;
    expect(q('[data-card-field="'+yassine+'|group"]').value).toBe('support');
    expect(q('[data-card]').querySelector('img').getAttribute('src')).toBe('https://staging.triplan.ma/wp-content/uploads/salma.jpg');
    expect(status()).toBe('Aucune modification en attente.');

    q('[data-rich-action="add"]').click();await flush();
    const fresh=all('[data-card]').at(-1);
    expect(fresh.open).toBe(true);
    expect(document.activeElement).toBe(fresh.querySelector('[data-card-field$="|name"]'));
    expect(q('.site-content-cards .site-content-rich-status').textContent).toBe('Élément ajouté. Enregistrez pour le publier.');
    await edit(document.activeElement,'Nadia');
    expect(fresh.querySelector('[data-card-heading]').textContent).toBe('3 · Nadia');
    await edit(fresh.querySelector('select'),'field');
    upload.mockResolvedValueOnce({id:913,url:'https://staging.triplan.ma/wp-content/uploads/nadia.webp',alt:''});
    await files(fresh.querySelector('[data-image-file]'),[new File(['x'],'nadia.webp',{type:'image/webp'})]);
    expect(upload).toHaveBeenCalledWith(expect.any(File),'img-nonce',expect.any(AbortSignal));
    const image=all('[data-card]').at(-1).querySelector('[data-image-block]');
    expect(image.querySelector('img').getAttribute('src')).toBe('https://staging.triplan.ma/wp-content/uploads/nadia.webp');
    expect(image.querySelector('.site-content-image-status').textContent).toBe('Image téléversée. Enregistrez le contenu pour publier le changement.');

    const id=all('[data-card]').at(-1).dataset.card;
    q('[data-rich-action="up"][data-rich-uid="'+id+'"]').click();await flush();
    expect(cards()).toEqual(['1 · Salma','2 · Nadia','3 · Yassine']);
    expect(q('.site-content-cards .site-content-rich-status').textContent).toBe('Ordre des éléments modifié.');
    q('[data-rich-action="remove"][data-rich-uid="'+yassine+'"]').click();await flush();
    expect(cards()).toEqual(['1 · Salma','2 · Nadia']);
    expect(document.activeElement).toBe(q('[data-card="'+id+'"] summary'));

    q('[data-site-content-save]').click();await flush();
    const sent=lastSave()['content[about][team_cards]'];
    expect(Object.keys(JSON.parse(sent)[0])).toEqual(['name','group','mission','image','icon']);
    expect(JSON.parse(sent)).toEqual([{name:'Salma',group:'leadership',mission:'Fixe le cap.',image:'7',icon:''},{name:'Nadia',group:'field',mission:'',image:'913',icon:''}]);
  });

  test('Business activities speak of activities',async()=>{
    const business=payload();
    business.pages[0].sections[3].fields.push(field('team_building','activity_cards','Activités','','business_activities',{kind:'business',
      schema:[{key:'image',label:'Image',type:'image'},{key:'title',label:'Titre de l’activité',type:'text'},{key:'description',label:'Description de l’activité',type:'textarea'}],items:[],images:[]}));
    request.mockResolvedValue(business);
    await mount();
    q('[data-section="business"]').open=true;
    expect(q('[data-field-id="team_building:activity_cards"]').textContent).toContain('Aucune activité. Ajoutez votre première carte.');
    q('[data-field-id="team_building:activity_cards"] [data-rich-action="add"]').click();await flush();
    expect(q('[data-field-id="team_building:activity_cards"] [data-card-heading]').textContent).toBe('1 · Nouvelle activité');
    expect(q('[data-field-id="team_building:activity_cards"] [data-rich-action="remove"]').textContent).toBe('Retirer l’activité');
    expect(document.activeElement.dataset.cardField).toMatch(/\|title$/);
  });

  test('B2B logos upload within the limit, move, take a title and go with the save only when they changed',async()=>{
    await mount();
    const logos=()=>all('[data-logo-input$="|title"]').map(input=>input.value);
    q('[data-section="b2b-logos"]').open=true;
    expect(logos()).toEqual(['Client Alpha','Client Beta','Ancien']);
    expect(q('.site-content-logos-toolbar strong').textContent).toBe('3 / 24 logos');
    expect(all('[data-logo]')[2].textContent).toContain('Image absente de cet environnement');
    const input=()=>q('[data-logo-file]');
    await files(input(),[new File(['x'],'logo.gif',{type:'image/gif'})]);
    expect(q('[data-section="b2b-logos"] .site-content-rich-status').textContent).toBe('Format non accepté. Utilisez un fichier PNG, JPG ou WebP.');
    await files(input(),[new File([new Uint8Array(2097153)],'big.png',{type:'image/png'})]);
    expect(q('[data-section="b2b-logos"] .site-content-rich-status').textContent).toBe('Chaque fichier doit peser moins de 2 Mo.');
    expect(uploadLogo).not.toHaveBeenCalled();
    uploadLogo.mockResolvedValueOnce({id:51,url:'https://staging.triplan.ma/wp-content/uploads/gamma.png',title:'gamma'}).mockResolvedValueOnce({id:52,url:'https://staging.triplan.ma/wp-content/uploads/delta.png',title:''});
    q('[data-logo-add]').focus();
    await files(input(),[new File(['x'],'gamma.png',{type:'image/png'}),new File(['x'],'delta.png',{type:'image/png'})]);
    expect(uploadLogo).toHaveBeenNthCalledWith(1,expect.any(File),'logo-nonce',expect.any(AbortSignal));
    expect(logos()).toEqual(['Client Alpha','Client Beta','Ancien','gamma','Logo client']);
    expect(q('[data-section="b2b-logos"] .site-content-rich-status').textContent).toBe('2 logos téléversés. Enregistrez le contenu pour publier le changement.');
    expect(document.activeElement).toBe(q('[data-logo-add]'));
    expect(status()).toBe('Logos modifiés · à enregistrer');
    expect(page('home_v5').querySelector('.site-content-dirty')).not.toBeNull();

    const ancien=all('[data-logo]')[2].dataset.logo;
    q('[data-logo-action="remove"][data-logo-uid="'+ancien+'"]').click();await flush();
    expect(q('[data-section="b2b-logos"] .site-content-rich-status').textContent).toBe('Ancien a été retiré. Enregistrez le contenu pour publier le changement.');
    const delta=all('[data-logo]').at(-1).dataset.logo;
    await edit(q('[data-logo-input="'+delta+'|title"]'),'Client Delta');
    expect(q('[data-logo-edit="'+delta+'"]').getAttribute('aria-label')).toBe('Modifier l’image de Client Delta');
    q('[data-logo-action="previous"][data-logo-uid="'+delta+'"]').click();await flush();
    expect(logos()).toEqual(['Client Alpha','Client Beta','Client Delta','gamma']);
    await type('home_v5:page_title','Nouveau titre');
    expect(status()).toBe('1 champ et les logos modifiés · à enregistrer');

    q('[data-site-content-save]').click();await flush();
    expect(lastSave()).toEqual({'content[home_v5][page_title]':'Nouveau titre','b2b_logos_present':'1',
      'b2b_logos[0][value]':'41','b2b_logos[0][title]':'Client Alpha','b2b_logos[0][description]':'Séminaire',
      'b2b_logos[1][value]':'42','b2b_logos[1][title]':'Client Beta','b2b_logos[1][description]':'',
      'b2b_logos[2][value]':'52','b2b_logos[2][title]':'Client Delta','b2b_logos[2][description]':'',
      'b2b_logos[3][value]':'51','b2b_logos[3][title]':'gamma','b2b_logos[3][description]':''});
    expect(status()).toBe('Aucune modification en attente.');
    // Saved: the next save leaves the logos alone.
    await type('home_v5:page_title','Encore');
    q('[data-site-content-save]').click();await flush();
    expect(lastSave()).toEqual({'content[home_v5][page_title]':'Encore'});
  });

  test('logos replace one image, and stop at the limit',async()=>{
    const full=payload();full.logos.items=Array.from({length:24},(_,index)=>({value:String(100+index),url:'https://staging.triplan.ma/l'+index+'.png',title:'L'+index,description:'',available:true}));
    request.mockResolvedValue(full);
    await mount();
    expect(q('[data-logo-add]').disabled).toBe(true);
    expect(q('[data-logo-add]').title).toBe('La limite de 24 logos est atteinte. Retirez un logo pour en ajouter un autre.');
    const first=q('[data-logo]').dataset.logo;
    const click=jest.spyOn(HTMLInputElement.prototype,'click').mockImplementation(()=>{});
    q('[data-logo-edit="'+first+'"]').click();
    expect(q('[data-logo-file]').multiple).toBe(false);
    click.mockRestore();
    uploadLogo.mockResolvedValueOnce({id:300,url:'https://staging.triplan.ma/new.png',title:'Nouveau'});
    await files(q('[data-logo-file]'),[new File(['x'],'new.png',{type:'image/png'})]);
    expect(q('[data-logo="'+first+'"] img').getAttribute('src')).toBe('https://staging.triplan.ma/new.png');
    expect(q('[data-logo-input="'+first+'|title"]').value).toBe('L0');
    expect(q('[data-section="b2b-logos"] .site-content-rich-status').textContent).toBe('L’image a été remplacée dans l’environnement actuel. Enregistrez le contenu pour publier le changement.');
    expect(all('[data-logo]')).toHaveLength(24);
  });

  test('only administrators save: the page is read-only otherwise',async()=>{
    request.mockResolvedValue(payload({canEdit:false}));
    await mount();
    expect(q('.site-content-readonly').textContent).toBe('Lecture seule : seuls les administrateurs enregistrent le contenu du site.');
    expect(q('[data-site-content-save]')).toBeNull();
    expect(q('[data-site-content-reset]')).toBeNull();
    expect(q('[data-content-field="home_v5:page_title"]').readOnly).toBe(true);
    q('[data-section="hero"]').open=true;
    expect(q('[data-image-select]')).toBeNull();
    // The rich editors show their content without any control that changes it.
    expect(q('[data-logo-add], [data-logo-edit], [data-logo-action]')).toBeNull();
    expect(q('[data-logo-input]').readOnly).toBe(true);
    page('header').click();await flush();
    expect(q('[data-rich-action]')).toBeNull();
    expect(q('[data-menu-input$="|label"]').readOnly).toBe(true);
    expect(q('[data-menu-input$="|new_tab"]').disabled).toBe(true);
    page('about').click();await flush();
    expect(q('[data-card-field$="|group"]').disabled).toBe(true);
    expect(q('[data-rich-action]')).toBeNull();
  });

  test('arrows, « Aller à un bloc » and the menu link move through the pages and blocks',async()=>{
    await mount();
    page('home_v5').focus();
    page('home_v5').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));await flush();
    expect(document.activeElement.dataset.siteContentPage).toBe('about');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));await flush();
    expect(q('#site-content-title').textContent).toBe('Navigation du site');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));await flush();
    const jump=q('[data-site-content-jump]');jump.value='business';jump.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(q('[data-section="business"]').open).toBe(true);
    expect(document.activeElement).toBe(q('[data-section="business"] summary'));
    expect(q('a[href="https://staging.triplan.ma/CRM/api-keys"]').target).toBe('_blank');
    // On another host the menu link opens as a link; on the CRM's own host it opens the menu's page here.
    expect(q('[data-site-content-goto]')).toBeNull();
    const local=payload();local.pages[0].sections[1].links[0].url=location.origin+'/CRM/website-content?page_tab=header';
    request.mockResolvedValueOnce(local);controller.destroy();await mount();
    q('[data-section="navigation"]').open=true;
    q('[data-site-content-goto="header"]').click();await flush();
    expect(page('header').getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(q('#site-content-title'));
  });
});
