/* CRM Next rich editor (#655): text typed while TinyMCE starts is what a save reads, not TinyMCE's empty answer. */
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/rich-editor.js'),'utf8');
const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
afterEach(()=>{window.CrmNextRichEditor?.destroy();delete window.CrmNextRichEditor;delete window.tinymce;});

test('until TinyMCE has initialised, the surface holds the content; afterwards the editor does',async()=>{
  document.body.innerHTML='<form><div data-wys-field data-rich-mentions="false"><textarea data-wys-input hidden><p>Avant</p></textarea><div data-wys-editor contenteditable="true"><p>Avant</p></div></div></form>';
  let editor;
  // TinyMCE 4.9 calls setup() at once and initialises later; getContent() answers '' until then.
  window.tinymce={PluginManager:{get:()=>({}),add:jest.fn()},addI18n:jest.fn(),init:jest.fn(options=>{editor={initialized:false,on:jest.fn(),remove:jest.fn(),getContent:()=>editor.initialized?'<p>Depuis TinyMCE</p>':''};options.setup(editor);return new Promise(()=>{});})};
  window.eval(source);window.CrmNextRichEditor.init();
  const surface=document.querySelector('[data-wys-editor]');surface.dispatchEvent(new Event('focus'));await flush();
  expect(window.tinymce.init).toHaveBeenCalled();
  surface.innerHTML='<p>Avant, puis tapé pendant le chargement</p>';
  expect(window.CrmNextRichEditor.getContent(surface)).toBe('<p>Avant, puis tapé pendant le chargement</p>');
  surface.closest('form').dispatchEvent(new Event('submit',{cancelable:true}));expect(document.querySelector('[data-wys-input]').value).toBe('<p>Avant, puis tapé pendant le chargement</p>');
  editor.initialized=true;expect(window.CrmNextRichEditor.getContent(surface)).toBe('<p>Depuis TinyMCE</p>');
});
