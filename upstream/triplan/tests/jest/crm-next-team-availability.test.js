// Team availability (#1433): the team pickers label each accompagnateur « Libre », « Sans réponse » or « Pas libre · date »
// in the server's order, refuse the not-free one (row greyed, buttons disabled) but keep a member already on the trip, whose
// chip warns until replaced; the organisers' month grid shows each person's days. Synthetic people and dates only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../..',name),'utf8');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const options=[
  {id:8,name:'Sara',status:'freelance',roles:['accompagnateur'],busy:[],availability:{state:'libre',notFree:[]},experience:{trips:3,reperage:0}},
  {id:11,name:'Nour',status:'team',roles:['accompagnateur'],busy:[],availability:{state:'sans_reponse',notFree:[]},experience:{trips:1,reperage:0}},
  {id:7,name:'Ali',status:'team',roles:['accompagnateur'],busy:[],availability:{state:'pas_libre',notFree:['2027-01-04','2027-01-05']},experience:{trips:9,reperage:0}},
];

describe.each(['assets/js/admin/editions/provider-link.js','assets/crm-next/vendor/provider-link.js'])('Team dialog (%s)',file=>{
  beforeEach(()=>{document.body.innerHTML='';HTMLDialogElement.prototype.showModal??=function(){this.open=true;};HTMLDialogElement.prototype.close??=function(){this.open=false;this.dispatchEvent(new Event('close'));};window.eval(read(file));});
  afterEach(()=>{document.querySelector('dialog')?.close();delete window.TriplanProviderLinkControls;});

  test('labels availability in words, keeps the server order and cannot add someone not free',async()=>{
    const add=jest.fn();
    window.TriplanProviderLinkControls.linkTeam(null,{load:async()=>({value:{},experience:{destination:'Toubkal'},options}),add});await flush();
    const rows=[...document.querySelectorAll('.crm-edition-picker-row')];
    expect(rows.map(row=>row.querySelector('strong').textContent)).toEqual(['Sara','Nour','Ali']);
    expect(rows.map(row=>[...row.querySelectorAll('.crm-edition-person-status')].slice(1).map(node=>node.textContent))).toEqual([['Libre'],['Sans réponse'],['Pas libre · 4 janv. +1']]);
    // Words separated as in the cell picker: « Team · Sans réponse », not « Team Sans réponse ».
    expect(rows[1].querySelector('small').textContent).toBe('Team · Sans réponseToubkal ×1');
    expect(rows[2].classList.contains('is-blocked')).toBe(true);
    expect([...rows[2].querySelectorAll('button')].every(button=>button.disabled)).toBe(true);
    expect(rows[2].querySelector('button').title).toBe('Ali n’est pas libre sur ce voyage');
    expect([...rows[1].querySelectorAll('button')].some(button=>!button.disabled)).toBe(true);
  });

  // #1464: Nour answered « Pas libre » after the dialog opened; the server refuses her (422) and the open list catches up.
  const refusal='Nour n’est pas libre le 4 janvier 2027 : choisissez une autre personne ou changez d’abord ses disponibilités.';
  const nowNotFree={...options[1],availability:{state:'pas_libre',notFree:['2027-01-04']}};
  const names=()=>[...document.querySelectorAll('.crm-edition-picker-row strong')].map(node=>node.textContent);
  const rowOf=name=>[...document.querySelectorAll('.crm-edition-picker-row')].find(row=>row.querySelector('strong').textContent===name);

  test('a refusal re-reads the list: the person shows « Pas libre » at once, greyed and not selectable, message kept',async()=>{
    const scrolled=jest.fn();Element.prototype.scrollIntoView=scrolled;
    let reload;const load=jest.fn().mockResolvedValueOnce({value:{},options}).mockImplementationOnce(()=>new Promise(resolve=>{reload=resolve;}));
    const add=jest.fn().mockRejectedValue(Object.assign(new Error(refusal),{status:422}));
    window.TriplanProviderLinkControls.linkTeam(null,{load,add});await flush();
    const button=rowOf('Nour').querySelector('button');button.focus();button.click();await flush();
    const alert=document.querySelector('dialog [role=alert]');
    expect(alert.hidden).toBe(false);expect(alert.textContent).toBe(refusal);
    // Still locked while the list is read again: the stale « Sans réponse » row cannot be clicked twice.
    expect(load).toHaveBeenCalledTimes(2);
    expect([...document.querySelectorAll('dialog button:not([data-close]),dialog input')].every(node=>node.disabled)).toBe(true);
    reload({value:{},options:[options[0],options[2],nowNotFree]});await flush();
    expect(names()).toEqual(['Sara','Ali','Nour']);
    const nour=rowOf('Nour');
    expect(nour.classList.contains('is-blocked')).toBe(true);
    expect([...nour.querySelectorAll('.crm-edition-person-status')].slice(1).map(node=>node.textContent)).toEqual(['Pas libre · 4 janv.']);
    expect([...nour.querySelectorAll('button')].every(node=>node.disabled)).toBe(true);
    expect(nour.querySelector('button').title).toBe('Nour n’est pas libre sur ce voyage');
    expect([...rowOf('Sara').querySelectorAll('button')].every(node=>!node.disabled)).toBe(true);
    expect(alert.hidden).toBe(false);expect(alert.textContent).toBe(refusal);
    expect(document.activeElement).toBe(document.querySelector('dialog input[type=search]'));
    expect(document.querySelector('dialog').open).toBe(true);
    // Not free goes last: her row is brought into view in the list instead of leaving someone else under the pointer.
    expect(scrolled).toHaveBeenCalledTimes(1);expect(scrolled.mock.contexts[0]).toBe(nour);expect(scrolled).toHaveBeenCalledWith({block:'nearest'});
    delete Element.prototype.scrollIntoView;
  });

  test('when the re-read fails too, the message and the earlier list stay and the dialog is usable again',async()=>{
    const load=jest.fn().mockResolvedValueOnce({value:{},options}).mockRejectedValueOnce(new Error('Réseau indisponible.'));
    window.TriplanProviderLinkControls.linkTeam(null,{load,add:jest.fn().mockRejectedValue(new Error(refusal))});await flush();
    rowOf('Nour').querySelector('button').click();await flush();
    expect(document.querySelector('dialog [role=alert]').textContent).toBe(refusal);
    expect(names()).toEqual(['Sara','Nour','Ali']);
    expect(rowOf('Nour').textContent).toContain('Sans réponse');
    expect([...rowOf('Nour').querySelectorAll('button')].every(node=>!node.disabled)).toBe(true);
    expect(document.querySelector('dialog input[type=search]').disabled).toBe(false);
  });

  test('a member already on the trip keeps the warning; other roles keep « Disponible »',()=>{
    const {availability,notFree,blocked}=window.TriplanProviderLinkControls;
    const text=list=>list.map(html=>html.replace(/<[^>]+>/g,''));
    expect(text(availability(options[2],true))).toEqual(['Déjà dans l’équipe','Pas libre · 4 janv. +1']);
    expect(text(availability({busy:[{id:4}]}))).toEqual(['Sur 1 autre édition']);
    expect(text(availability({busy:[]}))).toEqual(['Disponible']);
    expect(text(availability({busy:[{id:4},{id:5}],availability:{state:'libre'}}))).toEqual(['Libre','Sur 2 autres éditions']);
    expect(notFree({availability:{notFree:['2027-01-04']}})).toBe('4 janv.');
    expect(blocked(options[1])).toBe(false);
  });
});

describe.each([['assets/js/admin/editions/provider-link.js','assets/js/admin/editions/table-editor.js'],['assets/crm-next/vendor/provider-link.js','assets/crm-next/vendor/edition-editor.js']])('Team cell (%s)',(links,editorFile)=>{
  test('the picker refuses someone not free; a member already on the trip shows the warning',async()=>{
    document.body.innerHTML='<main></main>';const root=document.querySelector('main');
    window.matchMedia=jest.fn(()=>({matches:false}));window.TriplanConfirm={ask:jest.fn().mockResolvedValue(true)};
    window.eval(read(links));window.eval(read(editorFile));
    const context={id:12,field:'team',version:'v1',value:{accompagnateur:[7],accompagnateurReperage:[]},experience:{destination:'Toubkal'},options};
    fetch.mockReset().mockImplementation(async()=>({ok:true,json:async()=>({success:true,data:context})}));
    const row={id:12,canEdit:true,statusCategory:'unavailable',accompagnateur:[7],accompagnateurReperage:[]};
    const editor=window.TriplanEditionTableEditor({root,canEdit:true,getEdition:()=>row,getPeople:()=>[],getProviders:()=>[],onSaved:jest.fn(),notify:jest.fn(),request:jest.fn(async()=>context)});
    root.innerHTML=editor.team(row);
    expect(root.querySelector('.is-not-free')).toBeNull();
    root.querySelector('[data-cell-edit]').click();await flush();
    const rows=[...document.querySelectorAll('.crm-edition-picker-row')];
    expect(rows.map(item=>item.querySelector('strong').textContent)).toEqual(['Sara','Nour','Ali']);
    expect(rows[0].querySelector('small').textContent.replace(/\s+/g,' ')).toContain('Libre');
    expect(rows[1].querySelector('small').textContent.replace(/\s+/g,' ')).toContain('Sans réponse');
    // Ali is already on the trip: he stays, marked, and can only be removed or moved to another role.
    expect(rows[2].querySelector('small').textContent).toContain('Pas libre · 4 janv. +1');
    editor.close({force:true});
    root.innerHTML=editor.team(row);
    const chip=root.querySelector('.crm-edition-cell-tag.is-not-free');
    expect(chip.getAttribute('title')).toContain('Pas libre le 4 janv. +1 : à remplacer');
    expect(chip.querySelector('.crm-edition-not-free').getAttribute('aria-label')).toBe('Pas libre le 4 janv. +1');
    delete window.TriplanProviderLinkControls;delete window.TriplanEditionTableEditor;
  });
});

describe('availability-grid.js',()=>{
  const days=Array.from({length:31},(_,i)=>'2027-01-'+String(i+1).padStart(2,'0'));
  const grid=(overrides={})=>({mois:'2027-01',aujourdhui:'2027-01-03',mois_a_remplir:'2027-02',periode:{min:'2026-01',max:'2027-03'},jours:days,
    resume:{accompagnateurs:2,a_completer:1},accompagnateurs:[
      {id:8,nom:'Sara <B>',statut:'freelance',jours:{'2027-01-04':'libre','2027-01-05':'pas_libre','2027-01-06':'pas_libre'},voyages:[{id:40,titre:'Toubkal',du:'2027-01-06',au:'2027-01-08'}],sans_reponse:0},
      {id:11,nom:'Nour',statut:'team',jours:{},voyages:[],sans_reponse:29},
    ],...overrides});
  const json=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body,text:async()=>JSON.stringify(body)});
  let host,requests,answers,controller;
  const q=selector=>host.querySelector(selector);
  const cell=(row,date)=>host.querySelectorAll('tbody tr')[row].querySelectorAll('td')[Number(date.slice(8))-1];
  const mount=async month=>{controller=window.TriplanNextAvailabilityGrid.mount(host,{month,rest:{url:'https://staging.example.test/wp-json/triplan/v1/',nonce:'abc',nonceUrl:'/wp-admin/admin-ajax.php?action=rest-nonce'},
    fetch:async url=>{requests.push(url);const next=answers.shift();if(!next)throw Error('unexpected '+url);return next;}});await controller.ready;await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main></main>';host=document.querySelector('main');requests=[];
    window.history.replaceState(null,'','/CRM/disponibilites?user_id=8');
    window.eval(read('assets/crm-next/availability-page.js'));window.eval(read('assets/crm-next/availability-grid.js'));
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextAvailability;delete window.TriplanNextAvailabilityGrid;});

  test('one row per accompagnateur, one column per day, each state in words',async()=>{
    answers=[json(200,grid())];
    await mount('2027-01');
    expect(requests[0]).toBe('https://staging.example.test/wp-json/triplan/v1/hr/disponibilites/grille?mois=2027-01');
    expect(location.search).toBe('?month=2027-01');
    expect(q('h1').textContent).toBe('Disponibilités');
    expect(host.querySelectorAll('thead th').length).toBe(32);
    expect(q('thead th.is-today').getAttribute('aria-current')).toBe('date');
    expect([...host.querySelectorAll('tbody th a')].map(link=>[link.textContent,link.getAttribute('href')])).toEqual([['Sara <B>','/CRM/disponibilites?month=2027-01&user_id=8'],['Nour','/CRM/disponibilites?month=2027-01&user_id=11']]);
    expect(cell(0,'2027-01-04').className).toContain('is-libre');
    expect(cell(0,'2027-01-05').getAttribute('title')).toBe('Mardi 5 janvier : pas libre');
    expect(cell(0,'2027-01-06').className).toContain('is-conflict');
    expect(cell(0,'2027-01-06').getAttribute('title')).toBe('Mercredi 6 janvier : Sur Toubkal, pas libre (6 janv. – 8 janv.)');
    expect(cell(0,'2027-01-07').className).toContain('is-trip');
    expect(cell(0,'2027-01-07').textContent).toBe('Sur un voyage');
    expect(cell(1,'2027-01-02').className).toContain('is-past');
    expect(cell(1,'2027-01-02').className).not.toContain('is-missing');
    expect(cell(1,'2027-01-04').className).toContain('is-missing');
    expect(cell(1,'2027-01-04').textContent).toBe('Sans réponse');
    expect(host.querySelectorAll('tbody small')[1].textContent).toBe('Team · 29 sans réponse');
    expect(q('.avg-bar').textContent).toContain('1 sur 2 a des jours sans réponse à venir.');
  });

  test('« À compléter » keeps the people with days to fill in; the switcher reads another month; an error retries',async()=>{
    answers=[json(200,grid())];
    await mount('2027-01');
    q('[data-avg-missing]').click();
    expect([...host.querySelectorAll('tbody th a')].map(link=>link.textContent)).toEqual(['Nour']);
    expect(q('[data-avg-missing]').getAttribute('aria-pressed')).toBe('true');
    answers=[json(500,{message:'Lecture impossible.'}),json(200,grid({mois:'2027-02',resume:{accompagnateurs:2,a_completer:0},accompagnateurs:[]}))];
    q('[data-avg-month="1"]').click();await flush();
    expect(requests[1]).toContain('grille?mois=2027-02');
    expect(q('[role=alert]').textContent).toContain('Lecture impossible.');
    q('[data-avg-retry]').click();await flush();
    expect(q('.al-note').textContent).toContain('Tout le monde a répondu');
    expect(host.textContent).toContain('Aucun accompagnateur Team ou Freelance.');
  });
});
