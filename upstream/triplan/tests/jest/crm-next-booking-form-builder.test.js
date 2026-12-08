const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/booking-form-builder.js'),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const base=(key,label,extra={})=>({key,label,type:'text',enabled:true,visible:true,hidden:false,required:false,required_secondary:false,hide_secondary:false,payload:'traveler',desktop_width:50,mobile_width:'',placeholder:'',help:'',default:'',choices:[],condition_source:'',condition_target:'',condition_operator:'equals',condition_value:'',source:'',autocomplete:'',pattern:'',order:10,allowedTypes:['text','select'],overrides:{},constraints:{},...extra});
const context=()=>({label:'Atlas',version:'v1',scope:'destination',productType:'group_trip',id:9,parent:{label:'Voyages'},canEdit:true,properties:{label:{type:'string'},required:{type:'boolean'},desktop_width:{type:'integer'},condition_source:{type:'enum'}},fields:[base('first_name','Prénom',{label:'Votre prénom',overrides:{label:'Votre prénom'},parent:base('first_name','Prénom')}),base('last_name','Nom',{order:20,parent:base('last_name','Nom',{order:20})}),base('note','Note',{order:30,enabled:false,parent:base('note','Note',{order:30,enabled:false})})]});
let root,editor,request,guard;
beforeEach(()=>{
 document.body.innerHTML='<main></main>';root=document.querySelector('main');
 window.TriplanSegments={html:()=>'<div class="crm-segments"></div>',mount:()=>()=>{},sync:jest.fn()};
 window.PrototypeControls={release:jest.fn(),enhance:jest.fn()};window.PrototypeMotion={animate:jest.fn()};window.CrmConfirm={open:jest.fn(async()=>true)};
 window.TriplanDestinationPreview={controls:()=>'',mount:jest.fn(()=>({destroy:jest.fn(),resume:jest.fn()}))};
 request=jest.fn(async(_scope,operation)=>operation==='context'?context():{...context(),version:'v2'});guard=jest.fn(async callback=>callback({9:{token:'test-token',revision:1}}));
 window.eval(source);
});
afterEach(()=>{editor?.destroy();editor=null;});
async function mount(options={}){editor=window.CrmBookingFormBuilder.mount(root,{scope:'destination',productType:'group_trip',id:9},{request,guardedAction:guard,...options});await settle();}
function input(name,value){const field=root.querySelector('[name="'+name+'"]');if(field.type==='checkbox')field.checked=value;else field.value=value;field.dispatchEvent(new Event(field.type==='checkbox'||field.tagName==='SELECT'?'change':'input',{bubbles:true}));}
function click(action){root.querySelector('[data-form-action="'+action+'"]').click();}
test('sparse edits preserve unmentioned overrides and false or empty values',()=>{
 const api=window.CrmBookingFormBuilder,c=context();let patch=api.setProperty(c,{},'first_name','required',true);patch=api.setProperty(c,patch,'first_name','label','');
 expect(patch).toEqual({first_name:{required:true,label:''}});expect(api.resolve(c,patch)[0]).toMatchObject({label:'',required:true});
 patch=api.setProperty(c,patch,'first_name','required',false);expect(patch).toEqual({first_name:{label:''}});
 patch=api.setProperty(c,patch,'first_name','label',null);expect(api.resolve(c,patch)[0]).toMatchObject({label:'Prénom',overrides:{}});
});
test('reset then edit keeps resets for the other overridden properties',()=>{
 const api=window.CrmBookingFormBuilder,c=context();c.fields[0].overrides.required=true;c.fields[0].required=true;
 const patch=api.setProperty(c,{first_name:null},'first_name','label','Nouveau');expect(patch.first_name).toEqual(expect.objectContaining({label:'Nouveau',required:null}));expect(api.resolve(c,patch)[0].required).toBe(false);
});
test('scoped saves use the existing lease and only send changed properties',async()=>{
 await mount();input('label','Prénom voyageur');input('required',true);expect(editor.dirty()).toBe(true);await editor.save();
 expect(guard).toHaveBeenCalledTimes(1);expect(request).toHaveBeenLastCalledWith(expect.objectContaining({id:9}),'save',{version:'v1',patch:JSON.stringify({first_name:{label:'Prénom voyageur',required:true}}),_crm_presence:JSON.stringify({9:{token:'test-token',revision:1}})},expect.anything());expect(editor.dirty()).toBe(false);
});
test('failed save retains editable draft; missing lease cannot write an object form',async()=>{
 await mount({guardedAction:null});input('label','Brouillon');await editor.save();expect(request.mock.calls.filter(call=>call[1]==='save')).toHaveLength(0);expect(editor.dirty()).toBe(true);expect(root.querySelector('[name="label"]').value).toBe('Brouillon');expect(root.querySelector('[role="alert"]').textContent).toContain('Ouvrez la fiche');
});
test('unknown save outcome blocks replay until reconciliation and keeps draft',async()=>{
 request.mockImplementation(async(_scope,operation)=>{if(operation==='context')return context();throw Object.assign(Error('Réseau interrompu'),{uncertain:true});});await mount();input('label','Brouillon');await editor.save();input('label','Brouillon modifié');await editor.save();expect(request.mock.calls.filter(call=>call[1]==='save')).toHaveLength(1);expect(root.querySelector('[data-form-action="save"]').disabled).toBe(true);expect(editor.dirty()).toBe(true);expect(root.querySelector('[data-form-action="reconcile"]')).not.toBeNull();
});
test('adding an existing optional field and keyboard reorder preserve stable keys',async()=>{
 await mount();click('available');root.querySelector('[data-form-key="note"] [data-form-action="add"]').click();expect(root.querySelector('[data-form-key="note"]')).not.toBeNull();const grip=root.querySelector('[data-form-key="note"] [data-form-action="drag"]');grip.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));expect([...root.querySelectorAll('[data-form-key]')].map(node=>node.dataset.formKey)).toEqual(['first_name','note','last_name']);await editor.save();const patch=JSON.parse(request.mock.calls.find(call=>call[1]==='save')[2].patch);expect(patch.note).toEqual({enabled:true,order:20});
});
test('preview sends the draft without saving and uses shared public preview',async()=>{
 await mount();input('label','Brouillon');root.querySelector('.crm-segments').dispatchEvent(new CustomEvent('segmentchange',{bubbles:true,detail:{value:'preview'}}));expect(window.TriplanDestinationPreview.mount).toHaveBeenCalledTimes(1);const options=window.TriplanDestinationPreview.mount.mock.calls[0][2];await options.data.preview();expect(request).toHaveBeenLastCalledWith(expect.anything(),'preview',{version:'v1',patch:JSON.stringify({first_name:{label:'Brouillon'}})},expect.anything());expect(guard).not.toHaveBeenCalled();
});
test('read-only fields and constrained opt-in settings cannot change',async()=>{
 request.mockResolvedValue({...context(),canEdit:false});await mount();expect(root.querySelector('[name="label"]').disabled).toBe(true);expect(root.querySelector('[data-form-action="save"]').disabled).toBe(true);expect(root.querySelector('[data-form-action="available"]').disabled).toBe(true);
});
test('disposal ignores a late context result',async()=>{
 let done;request.mockReturnValue(new Promise(resolve=>{done=resolve;}));editor=window.CrmBookingFormBuilder.mount(root,{scope:'global'},{request});editor.destroy();done(context());await settle();expect(root.childElementCount).toBe(0);
});

test('editing after a whole-field reset sends only canonical editable properties',()=>{
 const api=window.CrmBookingFormBuilder,c=context();c.fields[0].overrides={desktop_width:75,width:'three_quarters'};c.fields[0].desktop_width=75;
 const patch=api.setProperty(c,{first_name:null},'first_name','label','Nouveau');expect(patch.first_name).toEqual(expect.objectContaining({desktop_width:null,label:'Nouveau'}));expect(patch.first_name).not.toHaveProperty('width');
});

test('existing 33 percent widths follow the server integer schema and do not block unrelated saves',async()=>{
 const stored=context();stored.fields[0].desktop_width=33;stored.properties.desktop_width={type:'integer',min:10,max:100};
 request.mockImplementation(async(_scope,operation)=>operation==='context'?stored:{...stored,version:'v2'});await mount();
 const width=root.querySelector('[name="desktop_width"]');expect(width.step).toBe('1');expect(width.validity.valid).toBe(true);
 input('label','Libellé corrigé');await editor.save();expect(request.mock.calls.filter(call=>call[1]==='save')).toHaveLength(1);
});

test('structured taxonomy target definitions display their readable label and preserve their key',async()=>{
 const stored=context();stored.conditionTargets={destination_is_hike:{label:'Destination est une randonnée',type:'boolean'}};stored.fields[0].condition_source='taxonomy';stored.fields[0].condition_target='destination_is_hike';
 request.mockResolvedValue(stored);await mount();const target=root.querySelector('[name="condition_target"]');
 expect(target.selectedOptions[0].textContent).toBe('Destination est une randonnée');expect(target.value).toBe('destination_is_hike');expect(root.textContent).not.toContain('[object Object]');
});

test('accepted write with failed record reread freezes replay and reconciles the same shared session before clearing draft',async()=>{
 let stored=context();const reconcile=jest.fn().mockRejectedValueOnce(Error('Fiche encore indisponible')).mockResolvedValue(undefined);
 request.mockImplementation(async(_scope,operation,values)=>{if(operation==='context')return stored;stored={...context(),version:'v2'};stored.fields[0].label=JSON.parse(values.patch).first_name.label;stored.fields[0].overrides.label=stored.fields[0].label;return stored;});
 guard.mockImplementationOnce(async callback=>{await callback({9:{token:'test-token',revision:1}});throw Object.assign(Error('Action enregistrée, lecture indisponible'),{saved:true});});
 await mount({reconcile});input('label','Déjà enregistré');await editor.save();expect(editor.dirty()).toBe(true);await editor.save();expect(request.mock.calls.filter(call=>call[1]==='save')).toHaveLength(1);
 click('reconcile');await settle();expect(reconcile).toHaveBeenCalledTimes(1);expect(editor.dirty()).toBe(true);expect(root.querySelector('[data-form-action="save"]').disabled).toBe(true);expect(root.querySelector('[data-form-action="reconcile"]').textContent).toBe('Réessayer');
 click('reconcile');await settle();expect(reconcile).toHaveBeenCalledTimes(2);expect(editor.dirty()).toBe(false);expect(root.querySelector('[name="label"]').value).toBe('Déjà enregistré');expect(request.mock.calls.filter(call=>call[1]==='save')).toHaveLength(1);
});

test('a stale draft is discarded only after confirmation and successful shared-session reconciliation',async()=>{
 const reconcile=jest.fn(async()=>{});request.mockImplementation(async(_scope,operation)=>{if(operation==='context')return context();throw Object.assign(Error('Parent modifié'),{status:409});});
 await mount({reconcile});input('label','Brouillon');await editor.save();window.CrmConfirm.open.mockResolvedValueOnce(false);
 click('reconcile');await settle();expect(reconcile).not.toHaveBeenCalled();expect(editor.dirty()).toBe(true);
 // Cancel during an uncertain state uses that same explicit reread path.
 click('cancel');await settle();expect(reconcile).toHaveBeenCalledTimes(1);expect(editor.dirty()).toBe(false);expect(root.querySelector('[name="label"]').value).toBe('Votre prénom');expect(request.mock.calls.filter(call=>call[1]==='save')).toHaveLength(1);
});
