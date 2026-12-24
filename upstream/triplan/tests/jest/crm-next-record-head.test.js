/** The heading every record shares (#1727): window.CrmNextRecords.head(spec) and paintHead(node, html). */
const Records=()=>window.CrmNextRecords;
let host;
const draw=spec=>{host.innerHTML=Records().head(spec);return host;};
const texts=selector=>[...host.querySelectorAll(selector)].map(node=>node.textContent.trim());
beforeEach(()=>{document.body.innerHTML='<section></section>';host=document.querySelector('section');});

test('who it is, what to do, its figures: each part in its place, and nothing for a part left out',()=>{
  draw({avatar:{name:'Amina Test'},name:'Amina Test',kind:'Lead',states:[{label:'Corbeille',tone:'red'},false],line:['27 ans',null,{text:'Confidentiel',icon:'lock'},{text:'En retard',tone:'late'}],id:1004,
    actions:[{label:'WhatsApp',primary:true,iconClass:'fa-brands fa-whatsapp',attrs:'data-act="wa"'},{label:'Contact',out:true,href:'/c/1'},{label:'CODE',code:true},false,'<div data-slot></div>'],
    figures:[{label:'Prix',html:'<strong>900 MAD</strong>'},{label:'Avec',words:true,html:'<strong>Amina</strong>',attrs:'data-with'}],switches:[{label:'Publique',checked:true,attrs:'data-public'},{label:'Phare',disabled:true}]});
  expect(texts('.avatar')).toEqual(['AT']);expect(texts('#record-name')).toEqual(['Amina Test']);expect(texts('.identity-name .badge')).toEqual(['Lead','Corbeille']);
  expect(host.querySelector('.identity-name .badge.status-cell.red').textContent).toBe('Corbeille');
  expect(texts('.identity-fact')).toEqual(['27 ans','Confidentiel','En retard']);expect(host.querySelector('.identity-fact.is-late').textContent).toBe('En retard');
  expect(texts('.contact-actions > *')).toEqual(['WhatsApp','Contact','CODE','']);
  expect(host.querySelector('[data-act=wa]').className).toBe('button primary');expect(host.querySelector('a[href="/c/1"]').lastElementChild.className).toContain('arrow-up-right-from-square');
  expect(host.querySelector('.identity-figures').dataset.figures).toBe('2');expect(texts('.identity-figures > div > span')).toEqual(['Prix','Avec']);expect(host.querySelector('[data-with]').className).toBe('is-words');
  expect(host.querySelector('[data-public]').checked).toBe(true);expect(host.querySelector('[aria-label=Phare]').disabled).toBe(true);
  draw({name:'Seul',kind:'Contact'});
  expect(host.querySelector('.subtitle,.contact-actions,.workspace-overview,.record-id')).toBeNull();expect(host.querySelector('.identity-actions')).not.toBeNull();
});

test('the number copies itself from either place, a code stands as it is, and texts are escaped',()=>{
  draw({name:'<b>Test</b>',kind:'<i>',line:['<u>'],id:7,actions:[{label:'<s>'}]});
  expect(host.querySelector('b,u,s,.badge i')).toBeNull();expect(texts('#record-name')).toEqual(['<b>Test</b>']);
  expect([...host.querySelectorAll('.record-id')].map(node=>[node.parentElement.classList.contains('identity-line'),node.textContent,node.querySelector('button').dataset.recordCopyId])).toEqual([[true,'N° 7','7'],[false,'N° 7','7']]);
  draw({name:'Rôle',code:'sales_agent'});expect(texts('.record-id > span')).toEqual(['sales_agent','sales_agent']);expect(host.querySelector('.identity-line.is-number')).not.toBeNull();
  draw({name:'Nouveau',id:''});expect(host.querySelector('.record-id')).toBeNull();
});

test('a picture replaces the initials, an icon stands for what has none, and a link opens beside the name',()=>{
  draw({name:'Sac',avatar:{image:'https://example.test/a.jpg'},open:{label:'Page publique',href:'https://example.test/?a=1&b=2'}});
  expect(host.querySelector('.avatar.is-square img').getAttribute('src')).toBe('https://example.test/a.jpg');
  const link=host.querySelector('.identity-name > a.icon-button');expect(link.getAttribute('href')).toBe('https://example.test/?a=1&b=2');expect(link.rel).toContain('noopener');expect(link.getAttribute('aria-label')).toBe('Page publique');
  draw({name:'Sac',avatar:{icon:'box-open',square:true},open:{label:'Ouvrir la destination',attrs:'data-open="9"'}});
  expect(host.querySelector('.avatar.is-square i').className).toContain('fa-box-open');expect(host.querySelector('.identity-name > button[data-open="9"]')).not.toBeNull();
});

test('drawing again keeps « Autres actions » and the focus, and leaves an unchanged heading alone',()=>{
  const spec=name=>Records().head({name,actions:[{label:'Un',attrs:'data-act="one"'},{label:'Deux',attrs:'data-act="two"'}]});
  Records().paintHead(host,spec('Avant'));
  const more=document.createElement('button');more.dataset.contextHeader='';host.querySelector('.identity-actions').append(more);
  const before=host.querySelector('#record-name');host.querySelector('[data-act=two]').focus();
  Records().paintHead(host,spec('Avant'));expect(host.querySelector('#record-name')).toBe(before);
  Records().paintHead(host,spec('Après'));
  expect(texts('#record-name')).toEqual(['Après']);expect(host.querySelector('.identity-actions > [data-context-header]')).toBe(more);expect(document.activeElement).toBe(host.querySelector('[data-act=two]'));
  // The control that had the focus is gone: the name takes it, so the keyboard stays in the record.
  Records().paintHead(host,Records().head({name:'Seul'}));expect(document.activeElement).toBe(host.querySelector('#record-name'));
  more.focus();Records().paintHead(host,Records().head({name:'Encore'}));expect(document.activeElement).toBe(more);
  Records().paintHead(null,'');
});
