const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/responsive-workspace.js'),'utf8');
let callback,disconnect,host,width,columns,geometry,poses,operations,enabled,rectReads;
const field=(id,text=id)=>`<label class="field" id="${id}">${text}<input value="${text}"></label>`;
const leadMarkup=()=>`<section class="identity-card"><div class="identity-top"><span class="avatar">AB</span><div class="identity-title">Alice</div><div class="identity-actions">Actions</div></div><div class="contact-actions"><button>WhatsApp</button><button>Téléphone</button><button>Email</button></div><ol class="journey"><li>Réservation</li><li>Paiement</li><li>Voyage</li><li>Évaluation</li></ol><div class="status-fields">${[1,2,3,4].map(id=>field('status-'+id)).join('')}</div></section><div class="lead-details"><div class="detail-column"><section class="card" id="reservation"><div class="card-heading"><h3>Réservation</h3><button class="entity-action">Éditer</button></div><div class="field-grid">${field('trip')}${field('date')}</div></section><div data-next-payments><section class="card"><div class="card-heading"><h3>Paiements</h3></div><button class="payment-action">Ajouter une transaction</button></section></div><section class="card lead-notes"><div class="card-heading"><h3>Notes</h3></div><textarea>Unsaved note</textarea></section></div><section class="card messages-card"><div class="card-heading"><h3>Messages</h3></div>${Array.from({length:100},()=>'<div class="message excluded-row">Message</div>').join('')}</section></div><section class="card additional-card" id="additional"><div class="card-heading"><h3>Données complémentaires</h3></div><div class="field-grid">${field('extra-1')}${field('extra-2')}</div></section><section data-next-comments class="next-comments"><details class="card comment-card"><summary><h3>Commentaires</h3><span class="count">60</span><button type="button" class="next-comment-add">Ajouter</button><i class="fa-solid fa-chevron-down"></i></summary><div class="next-comments-content"><div data-wys-editor><iframe title="Rich editor"></iframe></div><input value="Comment draft">${Array.from({length:60},()=>'<article class="next-comment excluded-row">Comment</article>').join('')}</div></details></section><details class="card contact-disclosure"><summary><h3>Metadata</h3></summary>Data</details>`;
const node=selector=>host.querySelector(selector);
function position(selector,x,y,w=160,h=40){const element=typeof selector==='string'?node(selector):selector;if(element)geometry.set(element,{x,y,w,h});}
function seed(){
  position('#reservation',0,220,390,200);position('[data-next-payments]',0,430,390,180);position('.lead-notes',0,620,390,140);position('.messages-card',420,220,390,540);position('#additional',420,500,390,200);position('[data-next-comments]',0,770,800,250);position('.contact-disclosure',0,1030,800,100);
  for(let id=1;id<=4;id++)position('#status-'+id,(id-1)*180,70);
  position('#trip',12,250);position('#date',212,250);position('#extra-1',432,540);position('#extra-2',632,540);
}
function statusCompact(){position('#status-3',0,120);position('#status-4',180,120);}
function resize(nextWidth,nextColumns=columns){width=nextWidth;columns=nextColumns;callback();jest.advanceTimersByTime(20);}
function callsFor(element){return window.CrmNextMotion.animate.mock.calls.filter(call=>call[0]===element);}
function translation(call){const transform=call[1][0].transform;expect(transform).not.toMatch(/scale/);const match=transform.match(/translate(?:3d)?\(([-\d.]+)px,\s*([-\d.]+)px/);expect(match).not.toBeNull();return match.slice(1,3).map(Number);}
beforeEach(()=>{
  delete window.CrmNextHooks;delete window.CrmNextConfig;delete window.CrmNextWorkspacePreferences;
  jest.useFakeTimers();width=800;columns='2';geometry=new Map();poses=new Map();operations=[];enabled=true;
  document.body.innerHTML='<div id="record-scroll" class="record-scroll"><div id="host">'+leadMarkup()+'</div></div>';host=document.querySelector('#host');seed();
  disconnect=jest.fn();window.ResizeObserver=jest.fn(fn=>{callback=fn;return {observe:jest.fn(),disconnect};});
  jest.spyOn(window,'getComputedStyle').mockImplementation(element=>{operations.push('read');return {transform:poses.get(element)||'none',display:'grid',visibility:'visible',gridTemplateColumns:columns==='1'?'350px':'390px 390px',getPropertyValue:name=>name==='--record-columns'?columns:name==='transform'?poses.get(element)||'none':''};});
  jest.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>width);
  jest.spyOn(HTMLElement.prototype,'offsetParent','get').mockImplementation(function(){return this===host?null:host;});
  for(const [property,key,fallback] of [['offsetWidth','w',160],['offsetHeight','h',40],['offsetLeft','x',0],['offsetTop','y',0]])jest.spyOn(HTMLElement.prototype,property,'get').mockImplementation(function(){operations.push(this.classList.contains('excluded-row')?'excluded-read':'read');return geometry.get(this)?.[key]??fallback;});
  rectReads=jest.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(){const rect=geometry.get(this)||{x:0,y:0,w:160,h:40};return {left:rect.x+900,top:rect.y+700,right:rect.x+rect.w+900,bottom:rect.y+rect.h+700,width:rect.w,height:rect.h};});
  const active=new Map();
  window.CrmNextMotion={enabled:()=>enabled,animate:jest.fn(element=>{operations.push('write');active.get(element)?.cancel();const animation={cancel:jest.fn(()=>operations.push('write')),finished:new Promise(()=>{})};active.set(element,animation);return animation;})};
  window.CrmNextControls={beforeResize:jest.fn()};
  localStorage.setItem('triplan-next-workspace-layout-v1:1:lead:group',JSON.stringify({version:1,layout:[{id:'notes',cols:3,rows:30}]}));
  window.eval(source);window.CrmNextResponsiveWorkspace.attach(host,{kind:'lead'});operations=[];rectReads.mockClear();
});
afterEach(()=>{window.CrmNextResponsiveWorkspace.detach();jest.restoreAllMocks();jest.useRealTimers();localStorage.clear();});

test('evaluation blocks use the shared accordion/fullscreen grid without replacing answer drafts',()=>{
  window.CrmNextResponsiveWorkspace.detach();host.innerHTML='<div class="evaluation-workspace"><section class="card evaluation-identity">Amina</section><div class="evaluation-details">'+['context','scores','answers'].map(name=>'<section class="card" data-evaluation-block="'+name+'"><div class="card-heading"><h3>'+name+'</h3></div><input value="Draft '+name+'"></section>').join('')+'</div></div>';
  const input=node('[data-evaluation-block="answers"] input');columns='1';window.CrmNextResponsiveWorkspace.attach(host,{kind:'evaluation',recordKey:'evaluation:42'});
  expect([...node('.responsive-record-grid').children].map(element=>element.dataset.workspaceBlock)).toEqual(['context','scores','answers']);
  node('[data-workspace-expand="answers"]').click();expect(node('[data-evaluation-block="answers"]').classList.contains('is-fullscreen-block')).toBe(true);expect(node('.evaluation-identity')).not.toBeNull();
  window.CrmNextResponsiveWorkspace.detach();window.CrmNextResponsiveWorkspace.attach(host,{kind:'evaluation',recordKey:'evaluation:42'});expect(node('[data-evaluation-block="answers"] input')).toBe(input);expect(input.value).toBe('Draft answers');
});

test('the score keeps its place on the record, after the messages (#992)',()=>{
  window.CrmNextResponsiveWorkspace.detach();host.innerHTML=leadMarkup();
  node('.lead-details').insertAdjacentHTML('beforeend','<section class="card score-card"><div class="card-heading"><h3>Score</h3></div><dl></dl></section>');
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'lead',recordKey:'lead:43'});
  expect([...node('.responsive-record-grid').children].map(element=>element.dataset.workspaceBlock)).toEqual(['reservation','payments','notes','messages','score','additional','comments','metadata']);
});

test('automatic layout retains field/editor nodes, drafts, listeners, focus, scroll and metadata',()=>{
  const note=node('textarea'),editor=node('iframe'),comment=node('[data-next-comments] input'),listener=jest.fn();note.addEventListener('input',listener);note.value='Local draft';note.focus();document.querySelector('#record-scroll').scrollTop=140;
  expect([...node('.responsive-record-grid').children].map(element=>element.dataset.workspaceBlock)).toEqual(['reservation','payments','notes','messages','additional','comments','metadata']);
  expect(node('.identity-card').parentElement).toBe(host);statusCompact();resize(680);
  expect(node('textarea')).toBe(note);expect(note.value).toBe('Local draft');expect(document.activeElement).toBe(note);expect(document.querySelector('#record-scroll').scrollTop).toBe(140);
  note.dispatchEvent(new Event('input'));expect(listener).toHaveBeenCalledTimes(1);expect(node('iframe')).toBe(editor);expect(node('[data-next-comments] input')).toBe(comment);expect(comment.value).toBe('Comment draft');expect(document.querySelector('[data-action="workspace-layout"]')).toBeNull();
});

test('inner status topology reflows at the same outer column mode',()=>{
  statusCompact();resize(680,'2');const animation=callsFor(node('#status-3')).at(-1);
  expect(animation).toBeDefined();expect(translation(animation)).toEqual([360,-50]);expect(animation[2]).toEqual(expect.objectContaining({duration:180}));
  expect(callsFor(node('#reservation'))).toHaveLength(0);
});

test('a preserved typed workspace reattaches its existing grid without replacing draft nodes',()=>{
  const grid=node('.responsive-record-grid'),draft=node('.lead-notes textarea');
  draft.value='Retained across tabs';window.CrmNextResponsiveWorkspace.detach();
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'lead'});
  expect(node('.responsive-record-grid')).toBe(grid);expect(node('.lead-notes textarea')).toBe(draft);expect(draft.value).toBe('Retained across tabs');
  window.CrmNextMotion.animate.mockClear();statusCompact();resize(680,'2');
  expect(callsFor(node('#status-3'))).toHaveLength(1);
});

test('continuous width changes coalesce and do not animate widths or repeatedly restart unchanged topology',()=>{
  for(const value of [795,790,785]){width=value;position('#status-2',value/4,70);position('#status-3',value/2,70);position('#status-4',value*3/4,70);callback();callback();callback();jest.advanceTimersByTime(20);}
  expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();
  expect(node('#status-2').style.width).toBe('');expect(node('#reservation').style.height).toBe('');
});

test('aligned siblings can exchange top-edge order while remaining in the same row without animation',()=>{
  const buttons=[...host.querySelectorAll('.contact-actions > button')];
  buttons.forEach((button,index)=>position(button,index*170,200+index*2,160,40-index*4));position(host,0,0,800,1000);callback();jest.advanceTimersByTime(20);
  buttons.forEach((button,index)=>position(button,index*165,204-index*2,155,32+index*4));resize(790);
  expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();
});

test('a continuous drag with padding shifts and same-row top-order changes does not create an animation storm',()=>{
  const buttons=[...host.querySelectorAll('.contact-actions > button')];
  for(let frame=1;frame<=120;frame++){
    const step=frame*.25;
    buttons.forEach((button,index)=>position(button,index*(170-step),200+step+(frame%2?index:2-index),160-step,40));
    position('#reservation',0,220+step,390-step,200+step);position('#trip',12,250+step*2);position('#date',212-step,250+step*2);
    width=800-frame*.5;callback();callback();jest.advanceTimersByTime(20);
  }
  expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();
});

test('nested field movement is relative to its moving card rather than applied twice',()=>{
  position('#additional',0,600,350,250);position('#extra-1',12,640);position('#extra-2',12,700);resize(350,'1');
  const outer=callsFor(node('#additional')).at(-1),inner=callsFor(node('#extra-2')).at(-1);
  expect(outer).toBeDefined();expect(inner).toBeDefined();expect(translation(outer)).toEqual([420,-100]);expect(translation(inner)).toEqual([200,-60]);
  expect(callsFor(node('#extra-1'))).toHaveLength(0);expect(rectReads).not.toHaveBeenCalled();
});

test('rapid threshold reversal starts from the current visual translation and batches reads before writes',()=>{
  const field=node('#status-3');statusCompact();resize(680);
  const index=window.CrmNextMotion.animate.mock.calls.findIndex(call=>call[0]===field),previous=window.CrmNextMotion.animate.mock.results[index].value;
  poses.set(field,'matrix(1, 0, 0, 1, 90, -12.5)');position(field,360,70);position('#status-4',540,70);operations=[];resize(800);
  expect(previous.cancel).toHaveBeenCalled();expect(translation(callsFor(field).at(-1))).toEqual([-270,37.5]);
  const firstWrite=operations.indexOf('write');expect(firstWrite).toBeGreaterThan(-1);expect(operations.slice(firstWrite)).not.toContain('read');
});

test('discrete vertical reflow moves inner content without requiring a new outer column count',()=>{
  position('#date',212,290);resize(790);
  const animation=callsFor(node('#date')).at(-1);expect(animation).toBeDefined();expect(translation(animation)).toEqual([0,-40]);
});

test('measurement and animation exclude long record rows and rich-editor internals',async()=>{
  statusCompact();resize(680);expect(operations).not.toContain('excluded-read');
  expect(window.CrmNextMotion.animate.mock.calls.every(([element])=>!element.matches('.excluded-row,iframe,input,textarea,[data-wys-editor]'))).toBe(true);
  expect(window.ResizeObserver).toHaveBeenCalledTimes(1);
  operations=[];node('[data-next-comments] .next-comment').textContent='Background thread update';await Promise.resolve();jest.advanceTimersByTime(20);expect(operations).toEqual([]);
});

test('same-width content height changes update the baseline without animating a heartbeat update',()=>{
  position(host,0,0,800,1000);position('#date',212,290);callback();jest.advanceTimersByTime(20);
  expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();expect(window.CrmNextControls.beforeResize).not.toHaveBeenCalled();
  // A real label wrap changes the leaf height; a padding-only Y shift is fluid sizing.
  position('#date',212,310,160,60);resize(790);expect(translation(callsFor(node('#date')).at(-1))).toEqual([0,-20]);
  expect(window.CrmNextControls.beforeResize).toHaveBeenCalledWith(host);
});

test('structurally added fields establish a quiet baseline and participate in the next resize',async()=>{
  const group=node('#reservation .field-grid');group.insertAdjacentHTML('beforeend',field('new-field'));position('#new-field',12,300);
  await Promise.resolve();jest.advanceTimersByTime(20);expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();
  position('#date',12,310);position('#new-field',12,370);resize(780);expect(translation(callsFor(node('#new-field')).at(-1))).toEqual([0,-70]);
});

test('contact editing uses the same relative movement and preserves compound fields',()=>{
  window.CrmNextResponsiveWorkspace.detach();host.innerHTML='<section class="contact-identity">Contact</section><div class="contact-grid"><div class="detail-column"><section class="card" id="contact-fields"><div class="field-grid">'+field('first-name')+field('last-name')+'<div class="contact-phone-field" id="phone-group">'+field('phone-code')+field('phone-number')+'</div></div></section><section class="card"><div class="contact-notes">'+field('contact-note')+'</div></section></div><div class="detail-column"><section class="card"><dl class="identity-read"><div>Vue d’ensemble</div></dl></section><section class="card">Segmentation</section></div></div><section class="card">History</section><section data-next-comments>Comments</section>';
  position('#contact-fields',0,220,390,300);position('#first-name',12,250);position('#last-name',212,250);position('#phone-group',12,310,350,50);
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'contact'});const input=node('#phone-number input');input.value='612345678';input.focus();
  position('#contact-fields',0,250,350,400);position('#first-name',12,280);position('#last-name',12,330);position('#phone-group',12,390,320,50);resize(350,'1');
  expect(translation(callsFor(node('#contact-fields')).at(-1))).toEqual([0,-30]);expect(translation(callsFor(node('#last-name')).at(-1))).toEqual([200,-50]);
  expect(node('#phone-number input')).toBe(input);expect(input.value).toBe('612345678');expect(document.activeElement).toBe(input);expect(callsFor(node('#phone-number'))).toHaveLength(0);
});

test('hiding a pane cancels active movement and reopening establishes a fresh baseline',()=>{
  statusCompact();resize(680);const count=window.CrmNextMotion.animate.mock.calls.length;expect(count).toBeGreaterThan(0);
  resize(0);const animations=window.CrmNextMotion.animate.mock.results.map(result=>result.value);expect(animations.every(animation=>animation.cancel.mock.calls.length>0)).toBe(true);
  position('#status-3',360,70);position('#status-4',540,70);resize(800);expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(count);
});

test('edition cards and compact statistics share FLIP without rebuilding section drafts or measuring travelers',()=>{
  window.CrmNextResponsiveWorkspace.detach();
  const keys=['details','pricing','team','transport','hebergement','guide','communication','notes','travelers','comments'];
  host.innerHTML='<section class="edition-identity"><div class="edition-stats" data-resize-group>'+[1,2,3,4].map(id=>`<div id="edition-stat-${id}">${id}</div>`).join('')+'</div></section><div class="edition-details">'+keys.map(key=>`<section class="card" data-edition-block="${key}">${key==='pricing'?'<div class="field-grid">'+field('price')+field('advance')+'</div>':key==='notes'?'<textarea>Draft</textarea>':key==='transport'?'<button>Modify provider</button>':key==='travelers'?'<div class="edition-travelers">'+Array.from({length:100},()=>'<div class="field-grid excluded-row"><span class="excluded-row">Traveler</span></div>').join('')+'</div>':key}</section>`).join('')+'</div>';
  for(let id=1;id<=4;id++)position('#edition-stat-'+id,(id-1)*180,70);
  position('[data-edition-block="pricing"]',420,220,390,200);position('#price',432,250);position('#advance',632,250);
  const note=node('textarea'),provider=node('[data-edition-block="transport"] button'),listener=jest.fn();provider.addEventListener('click',listener);
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'edition'});
  note.value='Unsaved organizer note';note.focus();operations=[];
  position('#edition-stat-3',0,120);position('#edition-stat-4',180,120);
  position('[data-edition-block="pricing"]',0,420,350,260);position('#price',12,450);position('#advance',12,510);resize(350,'1');
  expect([...node('.responsive-record-grid').children].map(element=>element.dataset.workspaceBlock)).toEqual(keys);
  expect(node('.edition-details')).toBeNull();expect(node('.edition-identity').parentElement).toBe(host);
  expect(translation(callsFor(node('#edition-stat-3')).at(-1))).toEqual([360,-50]);
  expect(translation(callsFor(node('#advance')).at(-1))).toEqual([200,-60]);
  expect(node('textarea')).toBe(note);expect(note.value).toBe('Unsaved organizer note');expect(document.activeElement).toBe(note);
  provider.click();expect(listener).toHaveBeenCalledTimes(1);expect(operations).not.toContain('excluded-read');
  expect(window.CrmNextMotion.animate.mock.calls.every(call=>call[2].duration===180)).toBe(true);
});

test('the private YouVIP or Business trip card is a registered edition section and survives the layout',()=>{
  window.CrmNextResponsiveWorkspace.detach();
  host.innerHTML='<div class="edition-details"><section class="card" data-edition-block="private"><button data-action="edition-private">Modifier</button></section><section class="card" data-edition-block="team">team</section></div>';
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'edition'});
  expect(node('[data-edition-block="private"]').dataset.workspaceBlock).toBe('private');
  expect(node('[data-action="edition-private"]')).not.toBeNull();
  expect([...node('.responsive-record-grid').children].map(block=>block.dataset.workspaceBlock)).toEqual(['private','team']);
});

test('the field programme card (#832) is a registered edition section and survives the layout',()=>{
  window.CrmNextResponsiveWorkspace.detach();
  host.innerHTML='<div class="edition-details"><section class="card" data-edition-block="notes">notes</section><section class="card" data-edition-block="programme" data-next-edition-programme><button data-epg-action="edit">Modifier</button></section><section class="card" data-edition-block="travelers">travelers</section></div>';
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'edition'});
  expect(node('[data-next-edition-programme]').dataset.workspaceBlock).toBe('programme');
  expect(node('[data-epg-action="edit"]')).not.toBeNull();
  expect([...node('.responsive-record-grid').children].map(block=>block.dataset.workspaceBlock)).toEqual(['notes','programme','travelers']);
});

test('the field cash (#833), activities (#834) and expenses (#835) cards are registered edition sections and survive the layout',()=>{
  window.CrmNextResponsiveWorkspace.detach();
  host.innerHTML='<div class="edition-details"><section class="card" data-edition-block="programme">programme</section><section class="card" data-edition-block="encaissements" data-next-edition-cash><button data-ecs-action="more">Voir</button></section><section class="card" data-edition-block="activites" data-next-edition-activities><button data-eac-action="more">Voir</button></section><section class="card" data-edition-block="depenses" data-next-edition-expenses><button data-eex-action="more">Voir</button></section><section class="card" data-edition-block="travelers">travelers</section></div>';
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'edition'});
  expect(node('[data-next-edition-cash]').dataset.workspaceBlock).toBe('encaissements');
  expect(node('[data-next-edition-activities]').dataset.workspaceBlock).toBe('activites');
  expect(node('[data-next-edition-expenses]').dataset.workspaceBlock).toBe('depenses');
  expect([...node('.responsive-record-grid').children].map(block=>block.dataset.workspaceBlock)).toEqual(['programme','encaissements','activites','depenses','travelers']);
});

test('the layout keeps keyboard focus on a control inside a block it moves',()=>{
  window.CrmNextResponsiveWorkspace.detach();
  host.innerHTML='<div class="edition-details"><section class="card" data-edition-block="notes">notes</section><section class="card" data-edition-block="programme"><button data-epg-action="edit">Modifier</button></section></div>';
  const pen=node('[data-epg-action="edit"]');pen.focus();expect(document.activeElement).toBe(pen);
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'edition'});
  expect(pen.closest('.responsive-record-grid')).not.toBeNull();expect(document.activeElement).toBe(pen);
});

test('a card a module redraws keeps its focused control and inner scroll when the layout wraps it again (#961)',()=>{
  window.CrmNextResponsiveWorkspace.detach();
  host.innerHTML='<div class="contact-grid"><section class="card" data-contact-block="identities"><div class="card-heading"><h3>Identités</h3></div><button data-link>Rattacher ici</button></section><section class="card" data-contact-block="messages"><div class="card-heading"><h3>Messages</h3></div><div class="list"></div></section></div>';
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'contact'});
  const identities=node('[data-contact-block="identities"]'),messages=node('[data-contact-block="messages"]');
  expect(identities.querySelector(':scope > .workspace-block-body [data-link]')).not.toBeNull();
  // The module replaces the card's markup and focuses its new button; the list is scrolled.
  identities.innerHTML='<div class="card-heading"><h3>Identités</h3></div><button data-unlink>Annuler le rattachement</button>';
  identities.querySelector('[data-unlink]').focus();
  messages.innerHTML='<div class="card-heading"><h3>Messages</h3></div><div class="list"></div>';
  const list=messages.querySelector('.list');let top=0;
  Object.defineProperty(list,'scrollTop',{configurable:true,get:()=>top,set:value=>{top=value;}});list.scrollTop=90;
  const append=HTMLElement.prototype.append;
  jest.spyOn(HTMLElement.prototype,'append').mockImplementation(function(...nodes){if(nodes.includes(list))top=0;return append.apply(this,nodes);});
  resize(820);
  const unlink=identities.querySelector(':scope > .workspace-block-body [data-unlink]');
  expect(unlink).not.toBeNull();expect(document.activeElement).toBe(unlink);
  expect(messages.querySelector(':scope > .workspace-block-body .list')).toBe(list);expect(list.scrollTop).toBe(90);
});

test('keyboard/reduced-motion changes settle immediately and detach cancels pending work and animations',()=>{
  enabled=false;statusCompact();resize(680);expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();
  enabled=true;position('#status-3',360,70);position('#status-4',540,70);resize(800);
  const animations=window.CrmNextMotion.animate.mock.results.map(result=>result.value);expect(animations.length).toBeGreaterThan(0);
  const count=window.CrmNextMotion.animate.mock.calls.length;width=680;callback();window.CrmNextResponsiveWorkspace.detach();jest.advanceTimersByTime(20);
  expect(disconnect).toHaveBeenCalledTimes(1);expect(animations.every(animation=>animation.cancel.mock.calls.length>0)).toBe(true);expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(count);
});

const section=name=>node('[data-workspace-block="'+name+'"]');
const collapseControl=name=>node('[data-workspace-collapse="'+name+'"]');
const expandControl=name=>node('[data-workspace-expand="'+name+'"]');
const sectionBody=name=>document.getElementById(collapseControl(name).getAttribute('aria-controls'));
function reattachRecord(recordKey,{markup=leadMarkup(),kind='lead'}={}){
  window.CrmNextResponsiveWorkspace.detach();host.innerHTML=markup;seed();window.CrmNextResponsiveWorkspace.attach(host,{kind,recordKey});
}
const mutate=async()=>{await Promise.resolve();jest.advanceTimersByTime(20);await Promise.resolve();jest.advanceTimersByTime(20);};

test('all mono-column blocks collapse and reopen their live content without replacing drafts, editors or listeners',()=>{
  resize(400,'1');const note=node('.lead-notes textarea'),editor=node('iframe'),draft=node('[data-next-comments] input'),listener=jest.fn();
  note.value='Unsaved text';draft.value='Unpublished comment';note.addEventListener('input',listener);
  for(const name of ['reservation','payments','notes','messages','additional','comments','metadata']){
    const trigger=collapseControl(name),body=sectionBody(name),children=[...body.childNodes];
    if(name==='metadata'){expect(body.hidden).toBe(true);trigger.click();}
    expect(trigger.getAttribute('aria-expanded')).toBe('true');expect(trigger.matches('button,summary')).toBe(true);
    if(name==='notes')note.focus();trigger.click();
    expect(body.hidden).toBe(true);expect(trigger.getAttribute('aria-expanded')).toBe('false');expect(section(name).classList.contains('is-collapsed-block')).toBe(true);
    if(name==='notes')expect(document.activeElement).toBe(trigger);
    trigger.click();expect(body.hidden).toBe(false);expect([...body.childNodes]).toEqual(children);
  }
  expect(node('.lead-notes textarea')).toBe(note);expect(note.value).toBe('Unsaved text');expect(node('iframe')).toBe(editor);expect(node('[data-next-comments] input')).toBe(draft);expect(draft.value).toBe('Unpublished comment');
  note.dispatchEvent(new Event('input'));expect(listener).toHaveBeenCalledTimes(1);
});

test('multiple columns force blocks open and returning to one column restores their independent collapse choices',()=>{
  resize(400,'1');collapseControl('notes').click();collapseControl('comments').click();
  resize(900,'2');expect(sectionBody('notes').hidden).toBe(false);expect(sectionBody('comments').hidden).toBe(false);
  expect(collapseControl('notes').disabled).toBe(true);expect(collapseControl('comments').disabled).toBe(true);expect(node('.comment-card > summary').getAttribute('role')).toBe('group');
  expect(expandControl('comments').disabled).toBe(false);expandControl('comments').click();expect(section('comments').classList.contains('is-fullscreen-block')).toBe(true);expect(collapseControl('comments').disabled).toBe(true);expandControl('comments').click();
  collapseControl('comments').click();expect(node('.comment-card').open).toBe(true);
  resize(400,'1');expect(sectionBody('notes').hidden).toBe(true);expect(sectionBody('comments').hidden).toBe(true);expect(sectionBody('reservation').hidden).toBe(false);expect(collapseControl('comments').tagName).toBe('BUTTON');expect(collapseControl('comments').disabled).toBe(false);
});

test('native disclosures keep one collapse control, respect entity actions and reveal their containing block',()=>{
  resize(400,'1');const comments=section('comments'),details=node('.comment-card'),summary=details.querySelector('summary');
  expect(details.querySelectorAll('summary')).toHaveLength(1);expect(details.querySelectorAll('.workspace-block-toggle')).toHaveLength(1);expect(summary.tabIndex).toBe(-1);
  summary.click();expect(details.open).toBe(true);collapseControl('comments').click();expect(details.open).toBe(false);expect(collapseControl('comments').getAttribute('aria-expanded')).toBe('false');
  const action=node('.next-comment-add');action.onclick=event=>{event.preventDefault();event.stopPropagation();comments.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));};action.click();
  expect(details.open).toBe(true);expect(sectionBody('comments').hidden).toBe(false);
  const entityAction=document.createElement('button'),listener=jest.fn();entityAction.type='button';entityAction.textContent='Action liée';entityAction.onclick=listener;summary.append(entityAction);entityAction.click();
  expect(listener).toHaveBeenCalledTimes(1);expect(details.open).toBe(true);
  details.open=false;details.dispatchEvent(new Event('toggle'));expect(sectionBody('comments').hidden).toBe(true);
  resize(900,'2');details.open=false;details.dispatchEvent(new Event('toggle'));expect(details.open).toBe(true);
});

test('entering one column never hides a focused draft, while other collapse preferences still restore',()=>{
  resize(400,'1');collapseControl('notes').click();collapseControl('comments').click();resize(900,'2');
  const note=node('.lead-notes textarea');note.value='Continue editing through resize';note.focus();
  resize(400,'1');expect(sectionBody('notes').hidden).toBe(false);expect(collapseControl('notes').getAttribute('aria-expanded')).toBe('true');expect(document.activeElement).toBe(note);expect(note.value).toBe('Continue editing through resize');
  expect(sectionBody('comments').hidden).toBe(true);
  note.blur();resize(900,'2');resize(400,'1');expect(sectionBody('notes').hidden).toBe(false);expect(sectionBody('comments').hidden).toBe(true);
});

test('fullscreen retains the identity and live editor nodes, restores focus and scroll on Escape and preserves collapse state',()=>{
  resize(400,'1');const identity=node('.identity-card'),note=node('.lead-notes textarea'),scroll=document.querySelector('#record-scroll'),originalParent=section('notes').parentElement;
  note.value='Fullscreen draft';collapseControl('notes').click();scroll.scrollTop=173;
  const expand=expandControl('notes');expand.click();
  expect(section('notes').classList.contains('is-fullscreen-block')).toBe(true);expect(sectionBody('notes').hidden).toBe(false);expect(scroll.scrollTop).toBe(0);expect(document.activeElement).toBe(expand);
  expect(node('.identity-card')).toBe(identity);expect(identity.parentElement).toBe(host);expect(section('notes').parentElement).toBe(originalParent);expect(node('.lead-notes textarea')).toBe(note);expect(note.value).toBe('Fullscreen draft');
  expect(host.querySelectorAll('.lead-notes')).toHaveLength(1);expect(expand.getAttribute('aria-label')).toBe('Réduire le bloc Notes');
  scroll.scrollTop=61;const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});note.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(true);expect(section('notes').classList.contains('is-fullscreen-block')).toBe(false);expect(sectionBody('notes').hidden).toBe(true);expect(scroll.scrollTop).toBe(173);expect(document.activeElement).toBe(expand);
});

test('destination Identity photos join shared section controls without losing either photo draft or sibling editors in fullscreen',()=>{
  const names=['identity','offer','classification','logistics','content','program','lists','faq','videos','providers','field','editions','form'];
  const card=name=>'<section class="card" data-destination-block="'+name+'"><div class="card-heading"><h3>'+name+'</h3></div>'+(name==='identity'?'<form><input name="imageId" value="7001"><iframe title="Photo preview"></iframe></form>':'<input value="'+name+'">')+'</section>';
  reattachRecord('destination:photos',{kind:'destination',markup:'<section class="destination-workspace"><section class="identity-card">Destination identity</section><div class="destination-details">'+names.map(card).join('')+'</div></section>'});
  resize(400,'1');
  const grid=node('.responsive-record-grid'),container=node('.destination-workspace'),identity=node('.identity-card'),photo=node('[name="imageId"]'),iframe=node('iframe'),other=section('program').querySelector('input');
  expect([...grid.children].map(element=>element.dataset.workspaceBlock)).toEqual(names);
  photo.value='7002';other.value='Unpublished program';collapseControl('identity').click();expect(sectionBody('identity').hidden).toBe(true);
  expandControl('identity').click();
  expect(container.classList.contains('workspace-block-container')).toBe(true);expect(host.classList.contains('workspace-block-mode')).toBe(true);
  expect(sectionBody('identity').hidden).toBe(false);expect(section('identity').classList.contains('is-fullscreen-block')).toBe(true);
  expect(node('iframe')).toBe(iframe);expect(node('.identity-card')).toBe(identity);expect(photo.value).toBe('7002');expect(other.value).toBe('Unpublished program');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  expect(container.classList.contains('workspace-block-container')).toBe(false);expect(host.classList.contains('workspace-block-mode')).toBe(false);
  expect(sectionBody('identity').hidden).toBe(true);expect(document.activeElement).toBe(expandControl('identity'));expect(node('iframe')).toBe(iframe);expect(photo.value).toBe('7002');expect(other.value).toBe('Unpublished program');
});

test('fullscreen inner scroll survives a same-record rerender and does not overwrite later scrolling',()=>{
  reattachRecord('lead:scroll');const scroll=document.querySelector('#record-scroll');scroll.scrollTop=173;
  expandControl('comments').click();section('comments').scrollTop=235;
  reattachRecord('lead:scroll');expect(section('comments').classList.contains('is-fullscreen-block')).toBe(true);expect(section('comments').scrollTop).toBe(235);
  section('comments').scrollTop=310;resize(900,'2');expect(section('comments').scrollTop).toBe(310);
  expandControl('comments').click();expect(scroll.scrollTop).toBe(173);
});

test('captured fullscreen scroll survives a module removing its surface before engine teardown and stays record scoped',()=>{
  reattachRecord('lead:detached-scroll');expandControl('comments').click();const comments=section('comments');comments.scrollTop=275;comments.dispatchEvent(new Event('scroll'));
  comments.remove();comments.scrollTop=0;
  reattachRecord('lead:other-scroll');expect(node('.is-fullscreen-block')).toBeNull();expect(section('comments').scrollTop).toBe(0);
  reattachRecord('lead:detached-scroll');expect(section('comments').classList.contains('is-fullscreen-block')).toBe(true);expect(section('comments').scrollTop).toBe(275);
  window.CrmNextResponsiveWorkspace.detach();window.CrmNextResponsiveWorkspace.forget('lead:detached-scroll');reattachRecord('lead:detached-scroll');expect(node('.is-fullscreen-block')).toBeNull();expect(section('comments').scrollTop).toBe(0);
});

test('Escape belongs to a nested dialog or popover before the fullscreen section',()=>{
  expandControl('reservation').click();const dialog=document.createElement('dialog');dialog.open=true;document.body.append(dialog);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(section('reservation').classList.contains('is-fullscreen-block')).toBe(true);dialog.remove();
  const popover=document.createElement('div');popover.setAttribute('popover','auto');popover.getClientRects=()=>[{width:200,height:180}];document.body.append(popover);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(section('reservation').classList.contains('is-fullscreen-block')).toBe(true);popover.remove();
  const handled=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});handled.preventDefault();document.dispatchEvent(handled);expect(section('reservation').classList.contains('is-fullscreen-block')).toBe(true);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(section('reservation').classList.contains('is-fullscreen-block')).toBe(false);
});

test('hidden dropdown and calendar nodes do not intercept fullscreen Escape',()=>{
  expandControl('reservation').click();
  for(const markup of ['<div class="crm-choice-menu" style="display:none"></div>','<div popover="auto" style="display:none"></div>','<div class="daterangepicker" style="display:none"></div>'])document.body.insertAdjacentHTML('beforeend',markup);
  const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});document.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(true);expect(node('.is-fullscreen-block')).toBeNull();expect(document.activeElement).toBe(expandControl('reservation'));
});

test('collapse defaults carry across records while fullscreen and forget remain record scoped',()=>{
  width=400;columns='1';reattachRecord('lead:41');collapseControl('notes').click();expandControl('payments').click();
  reattachRecord('lead:42');expect(sectionBody('notes').hidden).toBe(true);expect(node('.is-fullscreen-block')).toBeNull();collapseControl('messages').click();
  reattachRecord('lead:41');expect(sectionBody('notes').hidden).toBe(true);expect(section('payments').classList.contains('is-fullscreen-block')).toBe(true);expandControl('payments').click();
  window.CrmNextResponsiveWorkspace.detach();window.CrmNextResponsiveWorkspace.forget('lead:41');reattachRecord('lead:41');
  expect(sectionBody('notes').hidden).toBe(true);expect(node('.is-fullscreen-block')).toBeNull();
  reattachRecord('lead:42');expect(sectionBody('messages').hidden).toBe(true);
});

test('metadata retains native details with the same operable button as every accordion in multiple columns',()=>{
  const metadata=section('metadata'),trigger=collapseControl('metadata');
  expect(metadata.tagName).toBe('DETAILS');expect(metadata.open).toBe(false);expect(trigger.tagName).toBe('BUTTON');expect(trigger.tabIndex).toBe(0);expect(trigger.disabled).toBe(false);
  trigger.click();expect(metadata.open).toBe(true);expect(sectionBody('metadata').hidden).toBe(false);
  trigger.click();expandControl('metadata').click();expect(metadata.open).toBe(true);expect(trigger.disabled).toBe(true);
  expandControl('metadata').click();expect(metadata.open).toBe(false);expect(trigger.disabled).toBe(false);
});

test('row packing fills spare tracks before a wide block without moving live controls or DOM order',()=>{
  const style=window.getComputedStyle.getMockImplementation();window.getComputedStyle.mockImplementation(element=>{const value=style(element),read=value.getPropertyValue;value.getPropertyValue=name=>name==='--block-span'?element.style.getPropertyValue(name):read(name);return value;});
  const card=name=>'<section class="card" data-destination-block="'+name+'"'+(name==='faq'?' style="--block-span:all"':'')+'><div class="card-heading"><h3>'+name+'</h3></div><input value="'+name+'"></section>';
  reattachRecord('destination:packing',{kind:'destination',markup:'<section class="identity-card">Identity</section><div class="destination-details">'+['identity','offer','classification','faq'].map(card).join('')+'</div>'});
  const grid=node('.responsive-record-grid'),before=[...grid.children],input=node('[data-destination-block="classification"] input');input.value='Draft';input.focus();
  expect(section('identity').style.gridColumn).toBe('span 1');expect(section('offer').style.gridColumn).toBe('span 1');expect(section('classification').style.gridColumn).toBe('span 2');expect(section('faq').style.gridColumn).toBe('span 2');
  resize(1200,'3');expect(section('classification').style.gridColumn).toBe('span 1');expect(section('faq').style.gridColumn).toBe('span 3');expect([...grid.children]).toEqual(before);expect(document.activeElement).toBe(input);expect(input.value).toBe('Draft');
  resize(400,'1');expect([...grid.children].every(child=>child.style.gridColumn==='span 1')).toBe(true);
});

test('an incomplete lead summary uses ordinary row packing instead of leaving reserved empty grid areas',()=>{
  const fragment=document.createElement('div');fragment.innerHTML=leadMarkup();fragment.querySelector('#reservation').remove();reattachRecord('lead:incomplete',{markup:fragment.innerHTML});
  expect(node('.responsive-record-grid').classList.contains('has-lead-summary')).toBe(false);expect(section('payments').style.gridColumn).toBe('span 1');
  reattachRecord('lead:complete');expect(node('.responsive-record-grid').classList.contains('has-lead-summary')).toBe(true);expect(section('payments').style.gridColumn).toBe('');
});

test('bootstrap defaults apply across records and only explicit section choices are saved',()=>{
  const stored={lead:{notes:true,metadata:false}},get=(kind,name)=>stored[kind]?.[name]??name==='metadata';
  const set=jest.fn((kind,name,value)=>{(stored[kind]||={})[name]=value;});window.CrmNextWorkspacePreferences={get,set};window.CrmNextConfig={user:{id:7}};
  width=400;columns='1';reattachRecord('lead:prefs');expect(sectionBody('notes').hidden).toBe(true);expect(sectionBody('metadata').hidden).toBe(false);
  expandControl('notes').click();expandControl('notes').click();expect(set).not.toHaveBeenCalled();
  collapseControl('notes').click();expect(set).toHaveBeenCalledWith('lead','notes',false);
  reattachRecord('lead:prefs-next');expect(sectionBody('notes').hidden).toBe(false);
  collapseControl('notes').click();set.mockClear();resize(900,'2');const note=node('textarea');note.focus();resize(400,'1');
  expect(sectionBody('notes').hidden).toBe(false);expect(stored.lead.notes).toBe(true);expect(set).not.toHaveBeenCalled();
  node('[data-next-comments]').dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));expect(set).not.toHaveBeenCalled();
  reattachRecord('lead:another');expect(sectionBody('notes').hidden).toBe(true);
});

test('record-local fullscreen and fallback section preferences never cross user accounts',()=>{
  window.CrmNextConfig={user:{id:7}};width=400;columns='1';reattachRecord('lead:account');collapseControl('notes').click();expandControl('comments').click();
  window.CrmNextConfig={user:{id:8}};reattachRecord('lead:account');expect(node('.is-fullscreen-block')).toBeNull();expect(sectionBody('notes').hidden).toBe(false);
});

test('payment card replacement is enhanced once and inherits the live block collapse/fullscreen state',async()=>{
  resize(400,'1');collapseControl('payments').click();const payments=section('payments');
  payments.innerHTML='<section class="card"><div class="card-heading"><h3>Paiements actualisés</h3></div><button class="new-payment">Ajouter une transaction</button></section>';
  const action=payments.querySelector('.new-payment'),listener=jest.fn();action.onclick=listener;await mutate();
  expect(payments.querySelectorAll('.workspace-block-expand')).toHaveLength(1);expect(payments.querySelectorAll('.workspace-block-toggle')).toHaveLength(1);expect(sectionBody('payments').hidden).toBe(true);
  collapseControl('payments').click();action.click();expect(listener).toHaveBeenCalledTimes(1);expect(payments.querySelector('.new-payment')).toBe(action);
  expandControl('payments').click();payments.innerHTML='<section class="card"><div class="card-heading"><h3>Solde actualisé</h3></div><output>1200 MAD</output></section>';await mutate();
  expect(payments.classList.contains('is-fullscreen-block')).toBe(true);expect(sectionBody('payments').hidden).toBe(false);expect(expandControl('payments').getAttribute('aria-label')).toBe('Réduire le bloc Solde actualisé');
});

test('rapid fullscreen reversals cancel prior motion and reduced-motion actions settle without new animations',()=>{
  const expand=expandControl('reservation');expand.click();const first=window.CrmNextMotion.animate.mock.results.at(-1).value;
  expand.click();const second=window.CrmNextMotion.animate.mock.results.at(-1).value;expect(first.cancel).toHaveBeenCalled();expect(section('reservation').classList.contains('is-fullscreen-block')).toBe(false);
  enabled=false;window.CrmNextMotion.animate.mockClear();expand.click();expand.click();expect(second.cancel).toHaveBeenCalled();expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();expect(node('.is-fullscreen-block')).toBeNull();
  resize(400,'1');collapseControl('notes').click();collapseControl('notes').click();expect(sectionBody('notes').hidden).toBe(false);expect(window.CrmNextMotion.animate).not.toHaveBeenCalled();
});

test('scrollbar width changes preserve fullscreen growth and later reflow starts from the updated geometry',async()=>{
  const reservation=section('reservation');let finish;
  const growth={cancel:jest.fn(),finished:new Promise(resolve=>{finish=resolve;})};
  window.CrmNextMotion.animate.mockImplementationOnce(()=>growth);
  rectReads.mockImplementation(function(){
    const rect=this===reservation&&reservation.classList.contains('is-fullscreen-block')?{x:0,y:0,w:800,h:600}:geometry.get(this)||{x:0,y:0,w:160,h:40};
    return {left:rect.x,top:rect.y,right:rect.x+rect.w,bottom:rect.y+rect.h,width:rect.w,height:rect.h};
  });
  expandControl('reservation').click();const original=callsFor(reservation)[0];
  expect(original[1][0].transform).toContain('scale(0.4875,');
  position(reservation,0,0,800,600);position('#trip',12,30);position('#date',12,90);resize(810,'2');
  expect(callsFor(reservation)).toEqual([original]);expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(1);expect(growth.cancel).not.toHaveBeenCalled();
  finish();await growth.finished;await Promise.resolve();await Promise.resolve();
  position('#date',212,30);resize(800,'2');
  expect(translation(callsFor(node('#date')).at(-1))).toEqual([-200,60]);expect(callsFor(reservation)).toEqual([original]);expect(section('reservation').classList.contains('is-fullscreen-block')).toBe(true);
});

test('record action enhancement leaves shared section titles and collapse/fullscreen controls intact',()=>{
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/record-actions.js'),'utf8'));
  resize(400,'1');const title=collapseControl('reservation'),expand=expandControl('reservation');
  const choices=document.createElement('div');choices.className='crm-segments';choices.innerHTML='<button data-segment-value="desktop" aria-pressed="true">Desktop</button>';title.closest('.card-heading').append(choices);
  window.CrmNextRecordActions.enhance(host);window.CrmNextRecordActions.enhance(host);
  expect(choices.querySelector('button').textContent).toBe('Desktop');expect(choices.querySelector('.section-action')).toBeNull();
  expect(title.textContent).toBe('Réservation');expect(title.querySelector('.fa-chevron-down')).not.toBeNull();expect(expand.querySelector('.fa-expand')).not.toBeNull();
  expect(title.classList.contains('section-action')).toBe(false);expect(expand.classList.contains('section-action')).toBe(false);
  title.click();expect(sectionBody('reservation').hidden).toBe(true);expand.click();expect(sectionBody('reservation').hidden).toBe(false);
});


test('application record layouts reuse section controls and retain draft nodes across reattachment',()=>{
  window.CrmNextResponsiveWorkspace.detach();
  host.innerHTML='<header class="identity-card">School</header><div class="school-details"><section class="card" data-school-block="identity"><header class="card-heading"><h3>Identity</h3></header><input value="Unsaved school"></section></div>';
  window.CrmNextHooks={get:name=>name==='workspaceLayout'?(kind=>kind==='school'?{anchor:'.school-details',blocks:[['identity','[data-school-block="identity"]']]}:undefined):undefined};
  const input=node('input');columns='1';
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'school',recordKey:'school:7'});
  expect(node('.responsive-record-grid').dataset.kind).toBe('school');
  node('[data-workspace-expand="identity"]').click();
  expect(node('[data-school-block="identity"]').classList.contains('is-fullscreen-block')).toBe(true);
  window.CrmNextResponsiveWorkspace.detach();window.CrmNextResponsiveWorkspace.attach(host,{kind:'school',recordKey:'school:7'});
  expect(node('input')).toBe(input);expect(input.value).toBe('Unsaved school');expect(node('.identity-card')).not.toBeNull();
  node('[data-workspace-expand="identity"]').click();
  expect(node('.is-fullscreen-block')).toBeNull();
});

test('an unregistered application kind leaves its DOM unchanged',()=>{
  window.CrmNextResponsiveWorkspace.detach();host.innerHTML='<div class="unknown"><input value="Draft"></div>';
  window.CrmNextHooks={get:()=>()=>undefined};const before=host.innerHTML;
  window.CrmNextResponsiveWorkspace.attach(host,{kind:'unknown',recordKey:'unknown:1'});
  expect(host.innerHTML).toBe(before);
});

// The fullscreen rules hide everything beside the expanded section. Jest computes no layout, so these tests ask the real
// stylesheet which elements it hides (#1600: a rule naming three wrappers blanked every other record).
const hiddenInFullscreen=(()=>{
  const css=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/responsive-workspace.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
  const selectors=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,,body])=>/display:\s*none/.test(body)).map(([,selector])=>selector.trim()).filter(selector=>/workspace-block-mode|has-fullscreen-block/.test(selector));
  return element=>selectors.some(selector=>element.matches(selector));
})();
function shownThrough(element){for(let current=element;current&&current!==host;current=current.parentElement)if(hiddenInFullscreen(current))return false;return true;}
const record=(wrapper,anchor,attribute,names)=>'<div class="'+wrapper+'"><section class="card record-identity">Identity</section><div class="'+anchor+'">'+names.map(name=>'<section class="card" data-'+attribute+'-block="'+name+'"><div class="card-heading"><h3>'+name+'</h3></div><input value="'+name+'"></section>').join('')+'</div></div>';

test.each([
  ['edition','edition-workspace','edition-details','edition',['pricing','team']],
  ['destination','destination-workspace','destination-details','destination',['identity','offer']],
  ['evaluation','evaluation-workspace','evaluation-details','evaluation',['context','scores']],
  ['provider','provider-workspace','provider-details','provider',['identity','pricing']],
  ['activity','activity-workspace','activity-details','activity',['identity','offer']],
  ['task','task-workspace','task-details','task',['mission','description']],
  ['task-type','task-workspace task-type-workspace','task-type-details','task-type',['identity','fields']],
  ['user','user-workspace','user-details','user',['identity','access']],
  ['role','user-workspace','user-details','user',['identity','menu']]
])('fullscreen shows the expanded %s section alone and restores the whole record (#1600)',(kind,wrapper,anchor,attribute,names)=>{
  reattachRecord(kind+':1600',{kind,markup:record(wrapper,anchor,attribute,names)});
  const [other,name]=names,identity=node('.record-identity');expandControl(name).click();
  expect(shownThrough(section(name))).toBe(true);expect(shownThrough(section(other))).toBe(false);expect(shownThrough(identity)).toBe(false);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  for(const element of [section(name),section(other),identity])expect(shownThrough(element)).toBe(true);
  expect(host.querySelector('.workspace-block-container')).toBeNull();
});

test('fullscreen follows any wrapper depth of an application record and leaves no mark when it detaches (#1600)',()=>{
  window.CrmNextHooks={get:name=>name==='workspaceLayout'?(kind=>kind==='school'?{anchor:'.school-details',blocks:[['identity','[data-school-block="identity"]'],['staff','[data-school-block="staff"]']]}:undefined):undefined};
  reattachRecord('school:1600',{kind:'school',markup:'<div class="school-shell"><p class="school-notice">Notice</p>'+record('school-body','school-details','school',['identity','staff'])+'</div>'});
  expandControl('staff').click();
  expect(shownThrough(section('staff'))).toBe(true);expect(shownThrough(section('identity'))).toBe(false);expect(shownThrough(node('.school-notice'))).toBe(false);expect(shownThrough(node('.record-identity'))).toBe(false);
  window.CrmNextResponsiveWorkspace.detach();
  expect(host.classList.contains('workspace-block-mode')).toBe(false);expect(host.querySelector('.workspace-block-container')).toBeNull();expect(shownThrough(node('.record-identity'))).toBe(true);
});

test('a side pane that scrolls inside its host expands a section and gets its own scroll back (#1600)',()=>{
  reattachRecord('personal-edition:1600',{kind:'edition',markup:'<header class="pane-heading">Édition</header><div class="pane-content record-scroll"><div class="edition-details"><section class="card" data-edition-block="pricing"><div class="card-heading"><h3>Tarifs</h3></div></section><section class="card" data-edition-block="team"><div class="card-heading"><h3>Équipe</h3></div></section></div></div>'});
  const content=node('.pane-content'),outer=document.querySelector('#record-scroll');content.scrollTop=140;outer.scrollTop=30;expandControl('team').click();
  expect(shownThrough(section('team'))).toBe(true);expect(shownThrough(node('.pane-heading'))).toBe(false);
  expect(content.classList.contains('workspace-block-scroll')).toBe(true);expect(content.scrollTop).toBe(0);expect(outer.scrollTop).toBe(30);
  expandControl('team').click();
  expect(content.scrollTop).toBe(140);expect(content.classList.contains('workspace-block-scroll')).toBe(false);expect(shownThrough(node('.pane-heading'))).toBe(true);
});
