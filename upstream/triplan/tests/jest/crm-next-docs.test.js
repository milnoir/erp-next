// « Docs » (#668): the guides a person may open, as real links, and one guide rendered from its classic partial
// (triplan_next_docs: read; doc), with wide tables scrolling in their own region.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const guides=[
  {slug:'tracking-system',title:'Système de tracking',icon:'fa-solid fa-diagram-project',summary:'Carte des événements.'},
  {slug:'google-search-console',title:'Google Search Console & SEO',icon:'fa-solid fa-magnifying-glass-chart" onmouseover="x',summary:'Vérifier le site <b>.'}];
const guide={slug:'tracking-system',title:'Système de tracking',icon:'fa-solid fa-diagram-project',
  html:'<div class="crm-doc"><p class="crm-doc__lead">Intro <a href="https://staging.triplan.ma/CRM/seo">SEO</a></p><h2>1. Carte des événements</h2>'
    +'<table class="crm-doc__table"><thead><tr><th>Événement</th></tr></thead><tbody><tr><td>PageView</td></tr></tbody></table></div>'};

describe('Docs page',()=>{
  let host,controller,transport,answer;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const mount=async(options={})=>{controller=window.TriplanNextDocs.mount(host,{transport,baseUrl:'https://staging.triplan.ma/CRM/',...options});await controller.ready;await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('docs-page.js'));
    answer=values=>values.doc?{guide}:{guides};
    transport={read:jest.fn(async(action,values)=>answer(values))};
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextDocs;});

  test('lists the guides this person may open as links to their own page',async()=>{
    await mount();
    expect(transport.read).toHaveBeenCalledWith('triplan_next_docs',{operation:'read',doc:''},expect.any(AbortSignal),'POST',expect.objectContaining({object:true}));
    expect(text(q('h1'))).toBe('Docs');
    expect(all('.docs-card').map(card=>card.getAttribute('href'))).toEqual(['https://staging.triplan.ma/CRM/docs?doc=tracking-system','https://staging.triplan.ma/CRM/docs?doc=google-search-console']);
    expect(all('.docs-card strong').map(text)).toEqual(['Système de tracking','Google Search Console & SEO']);
    // Registry values are text: an icon keeps only well-formed Font Awesome classes, a summary is not markup.
    expect(all('.docs-card .docs-icon i')[1].getAttribute('class')).toBe('fa-solid');
    expect(all('.docs-card .docs-icon i')[1].hasAttribute('onmouseover')).toBe(false);
    expect(q('.docs-card b')).toBeNull();
    expect(text(all('.docs-card-text span')[1])).toBe('Vérifier le site <b>.');
  });

  test('says so when no guide is open to this person',async()=>{
    answer=()=>({guides:[]});
    await mount();
    expect(q('.docs-card')).toBeNull();
    expect(text(q('.docs-empty'))).toContain('Aucun document');
  });

  test('opens ?doc= with the server-rendered guide and a link back to every guide',async()=>{
    await mount({doc:'tracking-system'});
    expect(transport.read).toHaveBeenCalledWith('triplan_next_docs',{operation:'read',doc:'tracking-system'},expect.any(AbortSignal),'POST',expect.anything());
    expect(text(q('#docs-title'))).toBe('Système de tracking');
    expect(q('.docs-article').getAttribute('aria-labelledby')).toBe('docs-title');
    expect(q('.docs-back').getAttribute('href')).toBe('https://staging.triplan.ma/CRM/docs');
    expect(q('.docs-body .crm-doc__lead a').getAttribute('href')).toBe('https://staging.triplan.ma/CRM/seo');
    // The wide table scrolls in its own focusable region, named after its section.
    const region=q('.docs-table');
    expect(region.contains(q('.crm-doc__table'))).toBe(true);
    expect([region.getAttribute('role'),region.tabIndex,region.getAttribute('aria-label')]).toEqual(['region',0,'Tableau : 1. Carte des événements']);
    expect(region.classList.contains('is-wide')).toBe(false);
  });

  test('lets only tables of four columns or more keep their width and scroll',async()=>{
    answer=()=>({guide:{...guide,html:'<div class="crm-doc"><table><tr><th>A</th><th>B</th><th>C</th><th>D</th></tr></table><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table></div>'}});
    await mount({doc:'tracking-system'});
    expect(all('.docs-table').map(region=>[region.classList.contains('is-wide'),region.getAttribute('aria-label')])).toEqual([[true,'Tableau'],[false,'Tableau']]);
  });

  test('breaks code names in tables only after « _ . - / », keeping their exact text',async()=>{
    answer=()=>({guide:{...guide,html:'<div class="crm-doc"><p><code>outside_table</code></p><table><tr><td><code>triplan_lifecycle_edition_start</code></td>'
      +'<td><code><b>docs/SCHEDULED-JOBS.md</b></code></td><td><code>trailing_</code> <code>Registry</code> <code>&lt;b&gt;x_y</code></td></tr></table></div>'}});
    await mount({doc:'tracking-system'});
    const codes=all('.docs-body code');
    expect(codes.map(code=>code.innerHTML)).toEqual(['outside_table','triplan_<wbr>lifecycle_<wbr>edition_<wbr>start','<b>docs/<wbr>SCHEDULED-<wbr>JOBS.<wbr>md</b>','trailing_','Registry','&lt;b&gt;x_<wbr>y']);
    expect(codes.map(code=>code.textContent)).toEqual(['outside_table','triplan_lifecycle_edition_start','docs/SCHEDULED-JOBS.md','trailing_','Registry','<b>x_y']);
  });

  test('shows the reason and retries when the documentation cannot load',async()=>{
    transport.read.mockRejectedValueOnce(new Error('Accès à la documentation refusé.'));
    await mount({doc:'scheduled-jobs'});
    expect(text(q('.docs-error'))).toContain('Accès à la documentation refusé.');
    q('[data-docs-retry]').click();await flush();
    expect(transport.read).toHaveBeenCalledTimes(2);
    expect(text(q('#docs-title'))).toBe('Système de tracking');
  });

  test('ignores an answer that arrives after the page was left',async()=>{
    let resolve;transport.read.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));
    controller=window.TriplanNextDocs.mount(host,{transport});
    expect(q('.docs-loading').getAttribute('role')).toBe('status');
    controller.destroy();resolve({guides});await flush();
    expect(q('.docs-card')).toBeNull();
  });
});
