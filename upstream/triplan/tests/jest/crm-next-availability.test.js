// « Mes disponibilités » and « Disponibilités » (#1432): the page shows the server's month, marks days in a draft, saves
// them with the month's version and one uuid (kept for a retry after an unclear answer), keeps the draft over a fresh month
// on 409, and lets an organiser pick an accompagnateur. #1434: after the closing day a change goes to the organisers as one
// request, which locks the month until it is answered or withdrawn; organisers decide in « Demandes en attente » and set
// the closing day. Synthetic people, trips and dates only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};

const month=(statuses={},overrides={})=>{
  const jours=[];
  for(let day=1;day<=31;day++){const date='2027-03-'+String(day).padStart(2,'0');jours.push({date,statut:statuses[date]??null,modifiable:day>=10});}
  return {accompagnateur:{id:21,nom:'Ali <Test>',statut:'freelance'},mois:'2027-03',version:'7',aujourdhui:'2027-03-10',mois_a_remplir:'2027-04',organisateur:false,
    periode:{min:'2026-03',max:'2027-06'},modifiable:{du:'2027-03-10',au:'2027-06-30'},resume:{},jours,...overrides};
};
const json=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body,text:async()=>JSON.stringify(body)});

describe('Availability page',()=>{
  let host,controller,requests,answers,notice,confirm;
  const q=selector=>host.querySelector(selector),text=()=>host.textContent.replace(/\s+/g,' ');
  const day=date=>q('[data-avp-day="'+date+'"]');
  const mount=async(options={})=>{controller=window.TriplanNextAvailability.mount(host,{rest:{url:'https://staging.example.test/wp-json/triplan/v1/',nonce:'abc',nonceUrl:'/wp-admin/admin-ajax.php?action=rest-nonce'},
    fetch:async(url,init)=>{requests.push({url,init,body:init.body?JSON.parse(init.body):null});const next=answers.shift();if(!next)throw Error('unexpected '+url);if(next instanceof Error)throw next;return next;},
    notice,confirm,...options});await controller.ready;await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('availability-page.js'));
    requests=[];notice=jest.fn();confirm=jest.fn(async()=>true);
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextAvailability;delete window.TriplanNextAvailabilityRequests;});

  test('shows the month with each day as an icon and a word, past days locked',async()=>{
    answers=[json(200,month({'2027-03-10':'libre','2027-03-11':'pas_libre'}))];
    await mount({mode:'mine',month:'2027-03'});
    expect(requests[0].url).toBe('https://staging.example.test/wp-json/triplan/v1/hr/disponibilites?mois=2027-03');
    expect(requests[0].init.headers['X-WP-Nonce']).toBe('abc');
    expect(q('h1').textContent).toBe('Mes disponibilités');
    expect(q('.tpp-month h2').textContent).toBe('Mars 2027');
    // 1 March 2027 is a Monday: no blank cell before it.
    expect(q('.avp-cal tbody tr td').querySelector('[data-avp-day="2027-03-01"]')).not.toBeNull();
    expect(day('2027-03-10').getAttribute('aria-label')).toBe('mercredi 10 mars : libre');
    expect(day('2027-03-10').classList.contains('is-today')).toBe(true);
    expect(day('2027-03-11').textContent).toContain('Pas libre');
    expect(day('2027-03-09').getAttribute('aria-disabled')).toBe('true');
    expect([...host.querySelectorAll('.avp-metrics dd')].map(cell=>cell.textContent)).toEqual(['1','1','29']);
    // A locked day ignores clicks.
    day('2027-03-09').click();await flush();
    expect(q('.avp-savebar')).toBeNull();
  });

  test('marks days, fills the blanks and saves them with the version and one uuid',async()=>{
    answers=[json(200,month({'2027-03-10':'libre'}))];
    await mount({mode:'mine',month:'2027-03'});
    day('2027-03-12').click();await flush();
    q('input[name="avp-mode"][value="pas_libre"]').click();await flush();
    day('2027-03-13').click();await flush();
    day('2027-03-13').click();await flush();
    day('2027-03-14').click();await flush();
    expect(q('.avp-count').textContent).toBe('2 jours modifiés');
    expect(day('2027-03-14').getAttribute('aria-label')).toBe('dimanche 14 mars : pas libre, modifié, non enregistré');
    q('input[name="avp-mode"][value="libre"]').click();await flush();
    q('[data-avp-fill]').click();await flush();
    expect(q('.avp-count').textContent).toBe('21 jours modifiés');

    answers=[json(200,{result:'accepted',jours:[],disponibilites:month({'2027-03-12':'libre','2027-03-14':'pas_libre'},{version:'9'})})];
    q('[data-avp-save]').click();await flush();
    const save=requests[1];
    expect([save.url,save.init.method]).toEqual(['https://staging.example.test/wp-json/triplan/v1/hr/disponibilites','POST']);
    expect(save.body.mois).toBe('2027-03');
    expect(save.body.version).toBe('7');
    expect(save.body.uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(save.body.jours['2027-03-14']).toBe('pas_libre');
    expect(save.body.jours['2027-03-31']).toBe('libre');
    expect(save.body.jours['2027-03-10']).toBeUndefined();
    expect(save.body.user_id).toBeUndefined();
    expect(notice).toHaveBeenCalledWith('Disponibilités enregistrées.');
    expect(q('.avp-savebar')).toBeNull();
    expect(day('2027-03-12').textContent).toContain('Libre');
  });

  test('keeps the uuid for a retry after an unclear answer, and keeps the draft over a fresh month on 409',async()=>{
    answers=[json(200,month())];
    await mount({mode:'mine',month:'2027-03'});
    day('2027-03-20').click();await flush();
    day('2027-03-21').click();await flush();
    answers=[new TypeError('Failed to fetch')];
    q('[data-avp-save]').click();await flush();
    expect(q('.avp-save-error').textContent).toContain('Connexion impossible');
    expect(q('[data-avp-save]').textContent).toBe('Réessayer');
    const first=requests[1].body.uuid;

    answers=[json(409,{code:'version_perimee',message:'Les disponibilités ont changé entre-temps.',data:{status:409,disponibilites:month({'2027-03-21':'libre','2027-03-25':'pas_libre'},{version:'8'})}})];
    q('[data-avp-save]').click();await flush();
    expect(requests[2].body.uuid).toBe(first);
    expect(text()).toContain('Ces disponibilités ont été modifiées entre-temps');
    // The 21st is already free on the server: only the 20th is still to save, against the new version.
    expect(q('.avp-count').textContent).toBe('1 jour modifié');
    expect(day('2027-03-25').textContent).toContain('Pas libre');
    answers=[json(200,{result:'accepted',jours:[],disponibilites:month({'2027-03-20':'libre','2027-03-21':'libre','2027-03-25':'pas_libre'},{version:'10'})})];
    q('[data-avp-save]').click();await flush();
    expect(requests[3].body.version).toBe('8');
    expect(requests[3].body.uuid).not.toBe(first);
    expect(Object.keys(requests[3].body.jours)).toEqual(['2027-03-20']);
    expect(text()).not.toContain('modifiées entre-temps');
  });

  test('a refused day shows the server message and the next save is a new write',async()=>{
    answers=[json(200,month())];
    await mount({mode:'mine',month:'2027-03'});
    day('2027-03-20').click();await flush();
    answers=[json(422,{code:'jour_ferme',message:'Le 20 mars 2027 ne peut plus être modifié ici : demandez à un organisateur.',data:{status:422}})];
    q('[data-avp-save]').click();await flush();
    expect(q('.avp-save-error').textContent).toContain('demandez à un organisateur');
    expect(q('[data-avp-save]').textContent).toBe('Enregistrer');
  });

  test('an organiser picks an accompagnateur, saves for them and reads the history with its authors',async()=>{
    answers=[json(200,{accompagnateurs:[{id:21,nom:'Ali Test',statut:'freelance'},{id:22,nom:'Sara Test',statut:'team'}]})];
    await mount({mode:'team'});
    expect(q('h1').textContent).toBe('Disponibilités');
    expect(text()).toContain('Choisissez un accompagnateur');
    const select=q('[data-avp-person]');
    expect([...select.options].map(option=>option.textContent)).toEqual(['Choisir un accompagnateur','Ali Test · Freelance','Sara Test']);

    answers=[json(200,month({},{organisateur:true,modifiable:{du:'2026-03-01',au:'2028-03-31'},jours:month().jours.map(row=>({...row,modifiable:true}))}))];
    select.value='21';select.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(requests[1].url).toBe('https://staging.example.test/wp-json/triplan/v1/hr/disponibilites?user_id=21');
    expect(new URL(location.href).searchParams.get('user_id')).toBe('21');
    expect(q('.al-head p:not(.al-eyebrow)').textContent).toBe('Ali <Test> · Freelance');
    day('2027-03-02').click();await flush();
    answers=[json(200,{result:'accepted',jours:[],disponibilites:month({'2027-03-02':'libre'},{version:'8',organisateur:true})})];
    q('[data-avp-save]').click();await flush();
    expect(requests[2].body.user_id).toBe(21);

    answers=[json(200,{accompagnateur:{id:21},mois:'2027-03',changements:[
      {id:'u2',le:'2027-03-10T09:30:00Z',auteur:{id:2,nom:'Yasmine Orga',soi:false},jours:[{date:'2027-03-02',avant:null,apres:'libre'}]},
      {id:'u1',le:'2027-03-01T08:00:00Z',auteur:{id:21,nom:'Ali Test',soi:true},jours:[{date:'2027-03-11',avant:'libre',apres:'pas_libre'}]}]})];
    const details=q('[data-avp-history]');details.open=true;details.dispatchEvent(new Event('toggle'));await flush();
    expect(requests[3].url).toBe('https://staging.example.test/wp-json/triplan/v1/hr/disponibilites/historique?mois=2027-03&user_id=21');
    const entries=[...host.querySelectorAll('.avp-history-list > li')].map(item=>item.textContent.replace(/\s+/g,' ').trim());
    expect(entries[0]).toContain('Yasmine Orga · organisation');
    expect(entries[0]).toContain('Sans réponse Libre');
    expect(entries[1]).toContain('Ali Test');
    expect(entries[1]).toContain('Libre Pas libre');
  });

  test('asks before leaving unsaved days for another month, and renews an expired nonce once',async()=>{
    answers=[json(200,month())];
    await mount({mode:'mine',month:'2027-03'});
    day('2027-03-20').click();await flush();
    confirm.mockResolvedValueOnce(false);
    q('[data-avp-month="1"]').click();await flush();
    expect(confirm).toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    answers=[json(403,{code:'rest_cookie_invalid_nonce',message:'Nonce'}),{ok:true,status:200,text:async()=>'0123456789'},json(200,month({},{mois:'2027-04',jours:[]}))];
    q('[data-avp-month="1"]').click();await flush();
    expect(requests[1].url).toContain('mois=2027-04');
    expect(requests[2].url).toBe('http://localhost/wp-admin/admin-ajax.php?action=rest-nonce');
    expect(requests[3].init.headers['X-WP-Nonce']).toBe('0123456789');
    expect(q('.tpp-month h2').textContent).toBe('Avril 2027');
  });

  // #1434 — the window and the requests.
  const OPEN={jour_de_cloture:15,libre_jusquau:'2027-02-15',par_demande:false},CLOSED={...OPEN,par_demande:true};
  const ask=(overrides={})=>({id:5,accompagnateur:{id:21,nom:'Ali <Test>',statut:'freelance'},mois:'2027-03',le:'2027-03-10T09:00:00Z',statut:'en_attente',
    jours:[{date:'2027-03-20',avant:null,apres:'libre'},{date:'2027-03-21',avant:'libre',apres:'pas_libre'}],decision:null,...overrides});

  test('before the closing day the month says until when it changes freely, and saves as before',async()=>{
    answers=[json(200,month({},{mois:'2027-04',fenetre:{...OPEN,libre_jusquau:'2027-03-15'},demandes:[],jours:month().jours.map(row=>({...row,date:row.date.replace('-03-','-04-'),modifiable:true})).slice(0,30)}))];
    await mount({mode:'mine',month:'2027-04'});
    expect(q('.avp-window').textContent).toBe('Modifiable jusqu’au 15 mars, ensuite par demande aux organisateurs.');
    day('2027-04-02').click();await flush();
    expect(q('[data-avp-save]').textContent).toBe('Enregistrer');
    expect(q('.avr-month')).toBeNull();
  });

  test('after the closing day a change is sent as one request, locks the month and can be withdrawn',async()=>{
    answers=[json(200,month({'2027-03-21':'libre'},{fenetre:CLOSED,demandes:[]}))];
    await mount({mode:'mine',month:'2027-03'});
    expect(q('.avp-window').textContent).toBe('Mois clos depuis le 15 février : vos changements partent en demande aux organisateurs.');
    day('2027-03-20').click();await flush();
    q('input[name="avp-mode"][value="pas_libre"]').click();await flush();
    day('2027-03-21').click();await flush();
    expect(q('[data-avp-save]').textContent).toBe('Envoyer la demande');

    answers=[json(200,{result:'requested',jours:[{date:'2027-03-20',resultat:'requested'},{date:'2027-03-21',resultat:'requested'}],demande:ask(),disponibilites:month({'2027-03-21':'libre'},{fenetre:CLOSED,demandes:[ask()]})})];
    q('[data-avp-save]').click();await flush();
    expect(requests[1].body.jours).toEqual({'2027-03-20':'libre','2027-03-21':'pas_libre'});
    expect(notice).toHaveBeenCalledWith('Demande envoyée aux organisateurs.');
    // Nothing changed yet: the days keep their value, show what is asked and stay locked while the request waits.
    expect(day('2027-03-21').textContent).toContain('Libre');
    expect(day('2027-03-21').classList.contains('is-requested')).toBe(true);
    expect(day('2027-03-21').getAttribute('aria-label')).toBe('dimanche 21 mars : libre, demandé : pas libre, non modifiable');
    expect(day('2027-03-25').getAttribute('aria-disabled')).toBe('true');
    expect(q('.avp-closed').textContent).toBe('Votre demande attend la réponse des organisateurs. Retirez-la pour la modifier.');
    const item=q('.avr-month .avr-item').textContent.replace(/\s+/g,' ');
    expect(item).toContain('En attente');
    expect(item).toContain('Sans réponse Libre');
    expect(item).not.toContain('Ali <Test>');
    day('2027-03-25').click();await flush();
    expect(q('.avp-savebar')).toBeNull();

    answers=[json(200,{result:'accepted',demande:ask({statut:'retiree',decision:{par:{id:21,nom:'Ali Test'},le:'2027-03-10T10:00:00Z'}})}),
      json(200,month({'2027-03-21':'libre'},{fenetre:CLOSED,demandes:[ask({statut:'retiree',decision:{par:{id:21,nom:'Ali Test'},le:'2027-03-10T10:00:00Z'}})]}))];
    q('[data-avp-withdraw="5"]').click();await flush();
    expect([requests[2].url,requests[2].init.method,requests[2].body]).toEqual(['https://staging.example.test/wp-json/triplan/v1/hr/disponibilites/demandes/5','POST',{decision:'retirer'}]);
    expect(notice).toHaveBeenCalledWith('Demande retirée.');
    expect(q('.avr-month .avr-item').textContent).toContain('Retirée');
    expect(q('[data-avp-withdraw]')).toBeNull();
    expect(day('2027-03-25').hasAttribute('aria-disabled')).toBe(false);
  });

  test('a second request while one waits keeps the draft and says why',async()=>{
    answers=[json(200,month({},{fenetre:CLOSED,demandes:[]}))];
    await mount({mode:'mine',month:'2027-03'});
    day('2027-03-20').click();await flush();
    answers=[json(409,{code:'demande_en_attente',message:'Une demande attend déjà la réponse des organisateurs pour ce mois.',data:{status:409,disponibilites:month({},{fenetre:CLOSED,demandes:[ask()]})}})];
    q('[data-avp-save]').click();await flush();
    expect(q('.avp-save-error').textContent).toContain('Une demande attend déjà');
    expect(q('.avp-count').textContent).toBe('1 jour modifié');
    expect(q('[data-avp-withdraw="5"]')).not.toBeNull();
  });

  test('the history says when a change came from an accepted request',async()=>{
    answers=[json(200,month({},{fenetre:CLOSED,demandes:[ask({statut:'acceptee',decision:{par:{id:2,nom:'Yasmine Orga'},le:'2027-03-11T08:00:00Z'}})]}))];
    await mount({mode:'mine',month:'2027-03'});
    expect(q('.avr-month .avr-item').textContent).toContain('Acceptée par Yasmine Orga');
    answers=[json(200,{accompagnateur:{id:21},mois:'2027-03',changements:[
      {id:'demande-5',le:'2027-03-11T08:00:00Z',auteur:{id:2,nom:'Yasmine Orga',soi:false},demande:5,jours:[{date:'2027-03-20',avant:null,apres:'libre'}]},
      {id:'u1',le:'2027-03-01T08:00:00Z',auteur:{id:2,nom:'Yasmine Orga',soi:false},demande:null,jours:[{date:'2027-03-11',avant:null,apres:'pas_libre'}]}]})];
    const details=q('[data-avp-history]');details.open=true;details.dispatchEvent(new Event('toggle'));await flush();
    const entries=[...host.querySelectorAll('.avp-history-list > li')].map(entry=>entry.textContent.replace(/\s+/g,' ').trim());
    expect(entries[0]).toContain('Yasmine Orga · demande acceptée');
    expect(entries[1]).toContain('Yasmine Orga · organisation');
  });

  describe('Demandes en attente',()=>{
    let slot,block,blockRequests,blockAnswers,open,changed;
    const b=selector=>slot.querySelector(selector);
    const trip={id:501,titre:'Toubkal <Challenge>',du:'2027-03-19',au:'2027-03-21'};
    const mountBlock=async()=>{
      window.eval(read('availability-requests.js'));
      slot=document.createElement('div');open=jest.fn();changed=jest.fn();blockRequests=[];
      answers=[json(200,{accompagnateurs:[{id:21,nom:'Ali Test',statut:'freelance'}]})];
      await mount({mode:'team',slot});
      block=window.TriplanNextAvailabilityRequests.mount(slot,{rest:{url:'https://staging.example.test/wp-json/triplan/v1/',nonce:'abc'},notice,confirm,open,changed,
        fetch:async(url,init)=>{blockRequests.push({url,init,body:init.body?JSON.parse(init.body):null});const next=blockAnswers.shift();if(!next)throw Error('unexpected '+url);return next;}});
      await block.ready;await flush();
    };
    afterEach(()=>block?.destroy());

    test('lists each request with its person, days and trip, under the page header, and keeps it across repaints',async()=>{
      blockAnswers=[json(200,{demandes:[ask({voyages:[trip]}),ask({id:6,accompagnateur:{id:22,nom:'Sara Test',statut:'team'},voyages:[]})],jour_de_cloture:15})];
      await mountBlock();
      expect(blockRequests[0].url).toBe('https://staging.example.test/wp-json/triplan/v1/hr/disponibilites/demandes');
      expect(q('.avp-head').nextElementSibling).toBe(slot);
      expect(b('#avr-title').textContent).toBe('Demandes en attente2');
      const first=b('.avr-item').textContent.replace(/\s+/g,' ');
      expect(first).toContain('Ali <Test>');
      expect(first).toContain('Mars 2027');
      expect(first).toContain('Déjà sur Toubkal <Challenge> (19–21 mars)');
      expect(b('.avr-item:nth-child(2) .avr-trip')).toBeNull();
      expect(b('#avr-closing').value).toBe('15');

      const link=new URL(b('[data-avr-open="5"]').getAttribute('href'),location.href);
      expect([link.searchParams.get('user_id'),link.searchParams.get('month')]).toEqual(['21','2027-03']);
      b('[data-avr-open="5"]').click();await flush();
      expect(open).toHaveBeenCalledWith(21,'2027-03');
      // The page repaints (an accompagnateur is chosen): the same block comes back in its place, focus included.
      b('[data-avr-open="5"]').focus();
      answers=[json(200,month())];
      const select=q('[data-avp-person]');select.value='21';select.dispatchEvent(new Event('change',{bubbles:true}));await flush();
      expect(q('.avp-head').nextElementSibling).toBe(slot);
      expect(document.activeElement).toBe(b('[data-avr-open="5"]'));
    });

    test('refuses at once, asks before accepting a request on a trip, and names the trip after',async()=>{
      blockAnswers=[json(200,{demandes:[ask({voyages:[trip]}),ask({id:6,accompagnateur:{id:22,nom:'Sara Test',statut:'team'},voyages:[]})],jour_de_cloture:15})];
      await mountBlock();
      blockAnswers=[json(200,{result:'accepted',demande:ask({id:6,statut:'refusee',voyages:[]})}),json(200,{demandes:[ask({voyages:[trip]})],jour_de_cloture:15})];
      b('[data-avr-decide="refuser"][data-avr-for="6"]').click();await flush();
      expect([blockRequests[1].url,blockRequests[1].init.method,blockRequests[1].body]).toEqual(['https://staging.example.test/wp-json/triplan/v1/hr/disponibilites/demandes/6','POST',{decision:'refuser'}]);
      expect(confirm).not.toHaveBeenCalled();
      expect(notice).toHaveBeenCalledWith('Demande de Sara Test refusée : rien ne change.');
      expect(changed).toHaveBeenCalledTimes(1);
      expect(slot.querySelectorAll('.avr-item')).toHaveLength(1);

      confirm.mockResolvedValueOnce(false);
      b('[data-avr-decide="accepter"]').click();await flush();
      expect(confirm.mock.calls[0][0].message).toBe('Ali <Test> reste sur Toubkal <Challenge> (19–21 mars). Le voyage signalera ces jours.');
      expect(blockRequests).toHaveLength(3);

      blockAnswers=[json(200,{result:'accepted',demande:ask({statut:'acceptee',voyages:[trip]})}),json(200,{demandes:[],jour_de_cloture:15})];
      b('[data-avr-decide="accepter"]').click();await flush();
      expect(blockRequests[3].body).toEqual({decision:'accepter'});
      expect(notice).toHaveBeenCalledWith('Demande de Ali <Test> acceptée. Reste sur Toubkal <Challenge> (19–21 mars).');
      expect(b('.al-note').textContent).toBe('Aucune demande en attente.');
    });

    test('a request another organiser answered first is reported, then the list refreshes',async()=>{
      blockAnswers=[json(200,{demandes:[ask()],jour_de_cloture:15})];
      await mountBlock();
      const done=ask({statut:'acceptee',decision:{par:{id:3,nom:'Omar Orga'},le:'2027-03-10T09:05:00Z'}});
      blockAnswers=[json(409,{code:'demande_traitee',message:'Cette demande est déjà acceptée par Omar Orga.',data:{status:409,demande:done}}),json(200,{demandes:[],jour_de_cloture:15})];
      b('[data-avr-decide="refuser"]').click();await flush();
      expect(notice).toHaveBeenCalledWith('Cette demande est déjà acceptée par Omar Orga.');
      expect(changed).toHaveBeenCalledWith(done);
      expect(slot.querySelectorAll('.avr-item')).toHaveLength(0);
    });

    test('sits under the month grid header too, and stays there when the grid repaints',async()=>{
      window.eval(read('availability-grid.js'));
      slot=document.createElement('div');slot.innerHTML='<button type="button" data-probe>Demandes</button>';
      const grille=mois=>json(200,{mois,aujourdhui:'2027-03-10',mois_a_remplir:'2027-04',periode:{min:'2026-03',max:'2028-03'},jours:['2027-03-01'],resume:{accompagnateurs:1,a_completer:0},
        accompagnateurs:[{id:21,nom:'Ali Test',statut:'freelance',jours:{},voyages:[],sans_reponse:0}]});
      answers=[grille('2027-03')];
      controller=window.TriplanNextAvailabilityGrid.mount(host,{rest:{url:'https://staging.example.test/wp-json/triplan/v1/',nonce:'abc'},slot,
        fetch:async(url,init)=>{requests.push({url,init});return answers.shift();}});
      await controller.ready;await flush();
      expect(q('.avp-head').nextElementSibling).toBe(slot);
      slot.querySelector('[data-probe]').focus();
      answers=[grille('2027-04')];
      await controller.reload();await flush();
      expect(q('.avp-head').nextElementSibling).toBe(slot);
      expect(document.activeElement).toBe(slot.querySelector('[data-probe]'));
      delete window.TriplanNextAvailabilityGrid;
    });

    test('sets the closing day between 5 and 28',async()=>{
      blockAnswers=[json(200,{demandes:[],jour_de_cloture:15})];
      await mountBlock();
      b('#avr-closing').value='4';
      b('[data-avr-setting]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(b('.avr-setting-error').textContent).toBe('Choisissez un jour entre 5 et 28.');
      expect(b('#avr-closing').getAttribute('aria-invalid')).toBe('true');
      expect(blockRequests).toHaveLength(1);
      blockAnswers=[json(200,{jour_de_cloture:12})];
      b('#avr-closing').value='12';
      b('[data-avr-setting]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect([blockRequests[1].url,blockRequests[1].body]).toEqual(['https://staging.example.test/wp-json/triplan/v1/hr/disponibilites/reglages',{jour_de_cloture:12}]);
      expect(notice).toHaveBeenCalledWith('Chaque mois se remplit désormais jusqu’au 12 du mois précédent.');
      expect(changed).toHaveBeenCalledWith(null);
      expect(b('#avr-closing').value).toBe('12');
      expect(b('.avr-setting-error')).toBeNull();
    });
  });
});
