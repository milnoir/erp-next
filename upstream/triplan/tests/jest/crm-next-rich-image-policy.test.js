const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/rich-editor.js'),'utf8');
let api,handlers,editor;
beforeEach(()=>{
  document.body.innerHTML='<form><div data-wys-field data-rich-images="false" data-rich-scope="destination" data-rich-record-id="42"><textarea data-wys-input hidden><p>Existing<img src="/old.jpg"></p></textarea><div data-wys-editor contenteditable="true"><p>Existing<img src="/old.jpg"></p></div></div></form>';
  delete window.CrmNextRichEditor;delete window.tinymce;window.eval(source);api=window.CrmNextRichEditor;api.init();handlers={};
  const element=document.querySelector('[data-wys-editor]');editor={getElement:()=>element,getBody:()=>element,on:(names,handler)=>names.split(' ').forEach(name=>handlers[name]=handler),addButton:jest.fn(),notificationManager:{open:jest.fn()}};
  window.CrmNextRichMedia={open:jest.fn()};api.attach(editor);
});
afterEach(()=>{handlers.remove?.();api.destroy();delete window.CrmNextRichEditor;delete window.CrmNextRichMedia;});
test('program steps preserve existing content, hide image insertion and retain text controls',()=>{
  expect(document.querySelector('[aria-label="Média"]')).toBeNull();expect(document.querySelector('[aria-label="Gras"]')).not.toBeNull();
  expect(document.querySelector('textarea').value).toContain('/old.jpg');editor.__openRichMedia();expect(window.CrmNextRichMedia.open).not.toHaveBeenCalled();
});
test('pasted text survives while inline pasted images and dropped files are blocked',()=>{
  const paste={content:'<p>Text<img src="/new.jpg"></p><picture><img src="/other.jpg"></picture>'};handlers.PastePreProcess(paste);expect(paste.content).toBe('<p>Text</p>');
  const drop={dataTransfer:{files:[new File(['bytes'],'photo.jpg',{type:'image/jpeg'})]},preventDefault:jest.fn(),stopImmediatePropagation:jest.fn()};handlers.drop(drop);expect(drop.preventDefault).toHaveBeenCalled();expect(document.querySelector('.crm-rich-status').textContent).toContain('galerie');
  const command={command:'mceImage',preventDefault:jest.fn()};handlers.BeforeExecCommand(command);expect(command.preventDefault).toHaveBeenCalled();
});
test('public destination content opts out of member suggestions and the private hint',()=>{
  const field=document.querySelector('[data-wys-field]');api.destroy();field.setAttribute('data-rich-mentions','false');api.init();
  expect(field.querySelector('.crm-rich-help').hidden).toBe(true);expect(field.textContent).not.toContain('@ pour mentionner');
  const timer=jest.spyOn(window,'setTimeout');handlers.keyup({key:'@'});expect(timer).not.toHaveBeenCalled();timer.mockRestore();
});
test('private notes and comments retain the default member hint and suggestions',()=>{
  expect(document.querySelector('.crm-rich-help').textContent).toBe('@ pour mentionner un membre');
  jest.useFakeTimers();const timer=jest.spyOn(window,'setTimeout');handlers.keyup({key:'@'});expect(timer).toHaveBeenCalled();handlers.blur();timer.mockRestore();jest.useRealTimers();
});
