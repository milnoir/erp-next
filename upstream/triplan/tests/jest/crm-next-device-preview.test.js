const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
beforeAll(()=>{window.eval(read('vendor/segments.js'));window.eval(read('device-preview.js'));});
afterEach(()=>document.body.replaceChildren());

test('shared devices keep accessible icon labels, keyboard selection and literal widths',()=>{
  document.body.innerHTML=window.CrmDevicePreview.html();const root=document.body.firstElementChild,onChange=jest.fn(),control=window.CrmDevicePreview.mount(root,{onChange});
  const buttons=[...root.querySelectorAll('button')];expect(buttons.map(node=>node.getAttribute('aria-label'))).toEqual(['Desktop','Tablette','Mobile']);expect(buttons.every(node=>node.textContent.trim()===''&&node.title===node.getAttribute('aria-label'))).toBe(true);
  buttons[0].focus();buttons[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
  expect(onChange).toHaveBeenCalledWith('tablet',expect.objectContaining({width:768}));expect(document.activeElement).toBe(buttons[1]);expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
  buttons[2].click();expect(onChange).toHaveBeenLastCalledWith('mobile',expect.objectContaining({width:375}));
  control.sync('desktop');expect(buttons[0].getAttribute('aria-pressed')).toBe('true');expect(onChange).toHaveBeenCalledTimes(2);
  control.destroy();buttons[1].click();expect(onChange).toHaveBeenCalledTimes(2);
});

test('independent mounted device groups never change one another',()=>{
  document.body.innerHTML=window.CrmDevicePreview.html({label:'Photo',value:'mobile'})+window.CrmDevicePreview.html({label:'Formulaire'});
  const [a,b]=document.body.children,first=window.CrmDevicePreview.mount(a,{value:'mobile'}),second=window.CrmDevicePreview.mount(b);
  b.querySelector('[data-segment-value=tablet]').click();expect(a.querySelector('[aria-pressed=true]').dataset.segmentValue).toBe('mobile');expect(b.querySelector('[aria-pressed=true]').dataset.segmentValue).toBe('tablet');
  first.destroy();second.destroy();
});
