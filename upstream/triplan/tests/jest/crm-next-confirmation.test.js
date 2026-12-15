const fs=require('fs'),path=require('path');
const shared=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/confirmations.js'),'utf8');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/confirmation.js'),'utf8');
let listeners,shows;
beforeEach(()=>{
  document.body.innerHTML='<dialog id="wizard" open><button id="opener">Supprimer</button></dialog>';document.querySelector('#opener').focus();window.CrmNextConfirm=undefined;listeners=[];shows=[];
  for(const target of [window,document]){const original=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,listener,options)=>{listeners.push([target,type,listener,options]);original(type,listener,options);});}
  HTMLDialogElement.prototype.showModal=function(){this.open=true;shows.push(this);};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.eval(shared);window.eval(source);
});
afterEach(()=>{window.dispatchEvent(new Event('pagehide'));listeners.forEach(([target,type,listener,options])=>target.removeEventListener(type,listener,options));jest.restoreAllMocks();window.CrmNextConfirm=undefined;delete window.CrmConfirm;});
test('confirmation opens in the native top layer outside its invoking wizard, safely renders details and restores focus',async()=>{
  const result=window.CrmConfirm.open({title:'Supprimer',message:'Action partagée',danger:true,details:[{label:'Fiche',value:'<img src=x onerror=alert(1)>'}],confirmLabel:'Supprimer'});
  const dialog=document.querySelector('.crm-confirm');expect(shows).toEqual([dialog]);expect(dialog.parentElement).toBe(document.body);expect(dialog.querySelector('img')).toBeNull();expect(dialog.querySelector('dd').textContent).toContain('<img');expect(document.activeElement).toBe(dialog.querySelector('[data-confirm-no]'));expect(dialog.getAttribute('aria-labelledby')).toBe(dialog.querySelector('h2').id);
  dialog.querySelector('[data-confirm-yes]').click();expect(await result).toBe(true);expect(document.querySelector('#wizard').open).toBe(true);expect(document.activeElement.id).toBe('opener');
});
test('Escape cancels only the confirmation and traps Tab inside its controls',async()=>{
  const result=window.CrmConfirm.open('Confirmer','Contexte');const dialog=document.querySelector('.crm-confirm'),yes=dialog.querySelector('[data-confirm-yes]'),no=dialog.querySelector('[data-confirm-no]');yes.focus();yes.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));expect(document.activeElement).toBe(no);no.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));expect(document.activeElement).toBe(yes);
  yes.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(await result).toBe(false);expect(document.querySelector('#wizard').open).toBe(true);expect(document.activeElement.id).toBe('opener');
});
test('aborted request never opens and aborting an active confirmation resolves false and cleans its listener',async()=>{
  const already=new AbortController();already.abort();expect(await window.CrmConfirm.open({signal:already.signal})).toBe(false);expect(shows).toHaveLength(0);
  const controller=new AbortController(),remove=jest.spyOn(controller.signal,'removeEventListener');const result=window.CrmConfirm.open({title:'Confirmer',signal:controller.signal});controller.abort();expect(await result).toBe(false);expect(document.querySelector('.crm-confirm')).toBeNull();expect(remove).toHaveBeenCalledWith('abort',expect.any(Function));
});
test('a second confirmation cannot approve or abort the existing decision',async()=>{
  const first=window.CrmConfirm.open('Première');const controller=new AbortController();expect(await window.CrmConfirm.open({title:'Deuxième',signal:controller.signal})).toBe(false);controller.abort();expect(document.querySelector('.crm-confirm h2').textContent).toBe('Première');document.querySelector('[data-confirm-no]').click();expect(await first).toBe(false);
});
test('abort during native dialog focus settles instead of leaving an orphan confirmation',async()=>{
  const controller=new AbortController();HTMLDialogElement.prototype.showModal=function(){this.open=true;controller.abort();};const result=window.CrmConfirm.open({title:'Confirmer',signal:controller.signal});
  expect(document.querySelector('.crm-confirm')).toBeNull();expect(await result).toBe(false);
});
test('a rejected second confirmation leaves caller-owned detail content in its original wizard',async()=>{
  const content=document.createElement('input');content.value='Draft';document.querySelector('#wizard').append(content);const first=window.CrmConfirm.open('Première');
  expect(await window.CrmConfirm.open({title:'Deuxième',content,details:[{label:'Fiche',value:'2'}]})).toBe(false);expect(content.parentElement.id).toBe('wizard');expect(content.value).toBe('Draft');document.querySelector('[data-confirm-no]').click();await first;
});
