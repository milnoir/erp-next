// Accompagnateur experience (#1431): the team pickers show the server's counts for the trip's destination beside each
// name and keep its order (most experienced first within free / busy); a member's record and « Mon expérience » list every
// destination. Synthetic people and trips only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../..',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const options=[
  {id:8,name:'Sara',status:'freelance',roles:['accompagnateur'],busy:[],experience:{trips:3,reperage:1}},
  {id:11,name:'Nour',status:'team',roles:['accompagnateur'],busy:[],experience:{trips:0,reperage:0}},
  {id:7,name:'Ali',status:'team',roles:['accompagnateur'],busy:[{id:45,label:'Atlas'}],experience:{trips:5,reperage:0}},
];

describe.each(['assets/js/admin/editions/provider-link.js','assets/crm-next/vendor/provider-link.js'])('Team dialog (%s)',file=>{
  beforeEach(()=>{document.body.innerHTML='';HTMLDialogElement.prototype.showModal??=function(){this.open=true;};HTMLDialogElement.prototype.close??=function(){this.open=false;this.dispatchEvent(new Event('close'));};window.eval(read(file));});
  afterEach(()=>{document.querySelector('dialog')?.close();delete window.TriplanProviderLinkControls;});

  test('labels each person with the destination counts, in the server order within free and busy',async()=>{
    window.TriplanProviderLinkControls.linkTeam(null,{load:async()=>({value:{},experience:{destination:'Toubkal'},options}),add:jest.fn()});await flush();
    const rows=[...document.querySelectorAll('.crm-edition-picker-row')];
    expect(rows.map(row=>row.querySelector('strong').textContent)).toEqual(['Sara','Nour','Ali']);
    expect(rows.map(row=>row.querySelector('.crm-edition-person-experience').textContent)).toEqual(['Toubkal ×3 · repérage ×1','Toubkal ×0','Toubkal ×5']);
    expect(rows[1].querySelector('.crm-edition-person-experience').classList.contains('is-none')).toBe(true);
  });

  test('a private trip, or an answer without experience, shows no label',()=>{
    const {experience}=window.TriplanProviderLinkControls;
    expect(experience(options[0],{})).toBe('');
    expect(experience({id:9,name:'Omar'},{experience:{destination:'Toubkal'}})).toBe('');
    expect(experience({experience:{trips:1,reperage:0}},{experience:{destination:'<b>Désert</b>'}})).toBe('<span class="crm-edition-person-experience">&lt;b&gt;Désert&lt;/b&gt; ×1</span>');
  });
});

describe.each([['assets/js/admin/editions/provider-link.js','assets/js/admin/editions/table-editor.js'],['assets/crm-next/vendor/provider-link.js','assets/crm-next/vendor/edition-editor.js']])('Team cell picker (%s)',(links,editorFile)=>{
  test('shows the counts after the availability and keeps the server order',async()=>{
    document.body.innerHTML='<main></main>';const root=document.querySelector('main');
    window.matchMedia=jest.fn(()=>({matches:false}));window.TriplanConfirm={ask:jest.fn().mockResolvedValue(true)};
    window.eval(read(links));window.eval(read(editorFile));
    const context={id:12,field:'team',version:'v1',value:{accompagnateur:[],accompagnateurReperage:[]},experience:{destination:'Toubkal'},options};
    fetch.mockReset().mockImplementation(async()=>({ok:true,json:async()=>({success:true,data:context})}));
    const row={id:12,canEdit:true,statusCategory:'unavailable',accompagnateur:[],accompagnateurReperage:[]};
    const editor=window.TriplanEditionTableEditor({root,canEdit:true,getEdition:()=>row,getPeople:()=>[],getProviders:()=>[],onSaved:jest.fn(),notify:jest.fn(),request:jest.fn(async()=>context)});
    root.innerHTML=editor.team(row);root.querySelector('[data-cell-edit]').click();await flush();
    const rows=[...document.querySelectorAll('.crm-edition-picker-row')];
    expect(rows.map(item=>item.querySelector('strong').textContent)).toEqual(['Sara','Nour','Ali']);
    expect(rows[0].querySelector('small').textContent.replace(/\s+/g,' ')).toBe('Freelance · Disponible · Toubkal ×3 · repérage ×1');
    expect(rows[2].querySelector('small').textContent).toContain('Sur 1 autre édition · Toubkal ×5');
    editor.close({force:true});delete window.TriplanProviderLinkControls;delete window.TriplanEditionTableEditor;
  });
});

describe('experience.js',()=>{
  const rows=[{destination:10,nom:'Toubkal Challenge',trips:3,reperage:1,last:'2026-10-12'},{destination:11,nom:'Cascades <d’Ouzoud>',trips:0,reperage:2,last:'2025-05-03'}];
  beforeEach(()=>{delete window.TriplanNextExperience;window.eval(read('assets/crm-next/experience.js'));});

  test('the record card lists every destination, then reads the next member on reuse, and retries after a failure',async()=>{
    document.body.innerHTML='<section data-experience-section><div data-experience-body></div></section>';
    const host=document.querySelector('section'),text=()=>host.textContent.replace(/\s+/g,' ');
    const load=jest.fn().mockResolvedValueOnce({id:7,destinations:rows}).mockRejectedValueOnce(Error('Utilisateurs indisponibles.')).mockResolvedValueOnce({id:8,destinations:[]});
    const card=window.TriplanNextExperience.section(host,{id:7,load});
    expect(host.querySelector('[role=status]').textContent).toBe('Chargement de l’expérience…');
    await flush();
    expect([...host.querySelectorAll('tbody tr')].map(row=>[...row.children].map(cell=>cell.textContent))).toEqual([['Toubkal Challenge','3 voyages','1 repérage','12 oct. 2026'],['Cascades <d’Ouzoud>','0 voyage','2 repérages','3 mai 2025']]);
    expect(host.querySelector('tbody td .exp-unit')).not.toBeNull();
    expect(host.querySelector('tbody th').getAttribute('scope')).toBe('row');
    card.sync({id:7});expect(load).toHaveBeenCalledTimes(1);
    card.sync({id:8});await flush();
    expect(load.mock.calls[1][0]).toBe('8');
    expect(host.querySelector('[role=alert]').textContent).toContain('Utilisateurs indisponibles.');
    host.querySelector('[data-experience-retry]').click();await flush();
    expect(text()).toContain('Aucun voyage terminé dans le CRM.');
    card.destroy();
  });

  test('« Mon expérience » reads only the personal operation',async()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';const host=document.querySelector('main');
    const transport={read:jest.fn(async()=>({destinations:rows}))};
    const page=window.TriplanNextExperience.mount(host,{transport});await page.ready;await flush();
    expect(transport.read.mock.calls).toEqual([['triplan_next_personal',{operation:'my_experience'},expect.anything(),'POST',expect.objectContaining({object:true})]]);
    expect(host.querySelector('h1').textContent).toBe('Mon expérience');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(host.querySelector('input, form, [data-experience-retry]')).toBeNull();
    page.destroy();
  });

  test('« Mon expérience » says so when nothing is counted yet, and offers a retry on failure',async()=>{
    document.body.innerHTML='<main></main>';const host=document.querySelector('main');
    const transport={read:jest.fn().mockRejectedValueOnce(Error('Connexion impossible. Réessayez.')).mockResolvedValueOnce({destinations:[]})};
    const page=window.TriplanNextExperience.mount(host,{transport});await page.ready;await flush();
    expect(host.querySelector('[role=alert]').textContent).toContain('Connexion impossible.');
    host.querySelector('[data-exp-retry]').click();await flush();
    expect(host.textContent).toContain('Aucun voyage terminé dans le CRM pour le moment.');
    page.destroy();
  });
});
