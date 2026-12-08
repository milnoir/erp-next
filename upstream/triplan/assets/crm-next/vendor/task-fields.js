/* Shared schema renderer for task creation, saved tasks and type previews. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  let serial=0;
  const el=(tag,cls='',text='')=>{const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;};
  const button=(text,cls,fn)=>{const node=el('button',cls,text);node.type='button';node.onclick=fn;return node;};
  const allowed=(definition,types)=>definition.allow_objects?(definition.object_types?.length?definition.object_types:Object.keys(types)):[];
  const visible=(field,values,definition,types)=>!(field.kind==='object'&&!allowed(definition,types).includes(field.object_type))&&(!field.visible_when||values[field.visible_when.field]===field.visible_when.value);
  function clean(fields,values,definition,types) {
    return Object.fromEntries(fields.filter(f=>visible(f,values,definition,types)&&values[f.id]!==undefined).map(f=>[f.id,f.kind==='repeater'?(values[f.id]||[]).map(row=>clean(f.fields,row,definition,types)):values[f.id]]));
  }
  function validate(fields,values,definition,types) {
    for(const field of fields) {
      if(!visible(field,values,definition,types))continue;
      const value=values[field.id],empty=value===undefined||value===null||value===''||(typeof value==='string'&&!value.trim())||(Array.isArray(value)&&!value.length);
      if(field.required&&(empty||(field.kind==='checkbox'&&!value)))return t('Complétez « {field} ».',{field:field.label});
      if(field.kind==='repeater')for(const row of value||[]){const message=validate(field.fields,row,definition,types);if(message)return message;}
    }
    return '';
  }
  function mount(host,settings) {
    const {definition,values,relations=[],relationTypes={},onChange=()=>{},readonly=false}=settings;
    let controls=[],disposed=false;
    const uid='task-fields-'+(++serial);
    function disposeControls(){controls.forEach(c=>c.destroy?.());controls=[];}
    function changed(){onChange();}
    function rerender(focus){changed();render();if(focus)host.querySelector('[data-field-id="'+focus+'"] button, [data-field-id="'+focus+'"] input')?.focus();}
    function dropdown(parent,options,disabled=false){const node=el('div','task-create-choice choice-control');parent.append(node);const control=window.TriplanReservationDropdown.create(node,{floating:true,...options});controls.push(control);const caption=parent.querySelector('label[for]');if(caption)node.querySelector('button').id=caption.htmlFor;if(readonly||disabled)node.querySelectorAll('button,input').forEach(input=>input.disabled=true);return node;}
    function wrap(parent,field,path){const node=el('div','task-schema-field');node.dataset.fieldId=field.id;const label=el('label','task-create-label',field.label+(field.required?' *':''));label.htmlFor=uid+'-'+path;node.append(label);parent.append(node);return node;}
    function draw(parent,fields,data,path='',locked=false) {
      fields.forEach(field=>{
        if(!visible(field,data,definition,relationTypes))return;
        const key=path+field.id,node=wrap(parent,field,key),value=data[field.id],disabled=readonly||locked;
        const update=value=>{data[field.id]=value;changed();};
        const input=(tag,type)=>{const n=el(tag,'form-control');n.id=uid+'-'+key;if(type&&tag==='input')n.type=type;n.disabled=disabled;n.required=!!field.required;n.value=value??'';n.oninput=()=>update(type==='checkbox'?n.checked:n.value);node.append(n);return n;};
        if(field.kind==='text'||field.kind==='textarea'){const n=input(field.kind==='textarea'?'textarea':'input','text');n.maxLength=field.kind==='text'?500:10000;if(field.kind==='textarea')n.rows=3;}
        else if(field.kind==='number'){const n=input('input','number');n.step=field.integer?'1':'any';if(field.min!==undefined)n.min=field.min;if(field.max!==undefined)n.max=field.max;}
        else if(field.kind==='checkbox'){const n=input('input','checkbox');n.className='form-check-input';n.checked=!!value;node.classList.add('task-schema-check');}
        else if(field.kind==='select'||field.kind==='multiselect') {
          const options={label:field.label,value:value??'',placeholder:t('Choisir…'),items:field.options,searchable:field.options.length>7,
            onSelect:row=>{update(row.value);render();host.querySelector('[data-field-id="'+field.id+'"] button')?.focus();},multiple:field.kind==='multiselect',values:field.kind==='multiselect'?value||[]:[],onChange:rows=>update(rows.map(row=>row.value))};
          const choice=dropdown(node,options,disabled);choice.querySelector('button').id=uid+'-'+key;
          if(!field.required&&value?.length)node.append(button(t('Effacer'),'btn btn-link task-schema-clear',()=>{update(field.kind==='multiselect'?[]:'');render();}));
        } else if(field.kind==='date') {
          node.firstChild.remove();const controllers=[];
          const name=(uid+'-'+key).replaceAll('.','_'),dateValues={[name]:value||''};
          const w={values:dateValues,controllers,dialog:settings.dialog||host.closest('dialog')||host,dirty:false};
          window.TriplanNextDatePicker.mount(w,node,{name,label:field.label,required:field.required,change:()=>update(dateValues[name])});
          node.querySelector('.crm-create-date-clear')?.addEventListener('click',()=>update(dateValues[name]));
          node.querySelectorAll('button').forEach(n=>n.disabled=disabled);controls.push({destroy:()=>controllers.forEach(c=>c.abort())});
        } else if(field.kind==='object') {
          const current=field.multiple?(value||[]):(value?[value]:[]);
          const select=row=>({key:String(row.key??row.id??row.value),label:row.label,...(row.capacity!==undefined?{capacity:row.capacity}:{})});
          const choice=dropdown(node,{label:field.label+(path?' '+(Number(path.split('.').at(-2))+1):''),multiple:!!field.multiple,value:field.multiple?'':value?.key||'',selectedLabel:value?.label,
            selectedItems:current.map(row=>({id:row.key,label:row.label||row.key})),placeholder:field.multiple?t('Choisir des objets'):t('Choisir un objet'),
            load:async(search,page,signal)=>{const result=await settings.lookup(field.upcoming&&field.object_type==='edition'?'upcoming_edition':field.object_type,search,page,signal);const map=definition.automation;if(map?.kind==='capacity_increase'&&field.id===map.edition)result.items=result.items.map(item=>({...item,disabled:(values[map.repeater]||[]).some(row=>row!==data&&String(row[map.edition]?.key)===String(item.id))}));return result;},
            onSelect:row=>{update(select(row));render();host.querySelector('[data-field-id="'+field.id+'"] button')?.focus();},onChange:rows=>{update(rows.map(select));paint();}},disabled);choice.querySelector('button').id=uid+'-'+key;
          if(!field.multiple&&value?.capacity!==undefined)node.append(el('small','task-create-hint',t('Capacité actuelle : {capacity} places.',{capacity:value.capacity})));
          const chips=el('ul','task-create-page-list');node.append(chips);
          function paint(){chips.replaceChildren();const rows=field.multiple?(data[field.id]||[]):(data[field.id]?[data[field.id]]:[]);rows.forEach(row=>{const li=el('li','',row.label||row.key);if(!disabled){const remove=button('×','task-schema-chip-remove',()=>{update(field.multiple?rows.filter(r=>r.key!==row.key):null);render();});remove.setAttribute('aria-label',t('Retirer {label}',{label:row.label||row.key}));li.append(remove);}chips.append(li);});}paint();
        } else if(field.kind==='repeater') {
          node.classList.add('task-schema-wide');const rows=data[field.id]||[];
          rows.forEach((row,index)=>{const card=el('section','task-schema-row'),head=el('header');head.append(el('h4','',field.label+' · '+(index+1)));card.append(head);
            const frozen=settings.lockedCapacity&&definition.automation?.repeater===field.id&&settings.lockedCapacity.some(item=>String(item.edition_id)===String(row[definition.automation.edition]?.key));
            if(!disabled&&!frozen){const remove=button(t('Retirer'),'btn btn-link',()=>{rows.splice(index,1);rerender(field.id);});remove.setAttribute('aria-label',t('Retirer {label} {number}',{label:field.label,number:index+1}));head.append(remove);}
            const grid=el('div','task-schema-grid');card.append(grid);draw(grid,field.fields,row,path+field.id+'.'+index+'.',locked);
            if(frozen){for(const id of [definition.automation.edition,definition.automation.capacity])card.querySelectorAll('[data-field-id="'+id+'"] input, [data-field-id="'+id+'"] button').forEach(n=>n.disabled=true);card.append(el('small','task-create-hint',t('Demande enregistrée. Ajoutez une ligne pour une autre édition.')));}
            node.append(card);
          });
          if(!disabled){const add=button(t('Ajouter une ligne'),'btn btn-outline-primary task-schema-add',()=>{(data[field.id]??=[]).push({});rerender(field.id);});add.disabled=rows.length>=30;node.append(add);}
        }
        if(disabled)node.querySelectorAll('button').forEach(n=>n.disabled=true);
        if(field.help)node.append(el('small','task-create-hint',field.help));
      });
    }
    function extraObjects(){
      const types=allowed(definition,relationTypes);if(!types.length)return;
      const section=el('section','task-schema-objects');section.append(el('h4','',t('Objets liés')),el('p','task-create-hint',t('Ajoutez les fiches ou pages utiles à cette tâche.')));host.append(section);
      relations.forEach((row,index)=>{const line=el('div','task-create-relation');section.append(line);
        dropdown(wrap(line,{id:'relation_type_'+index,label:t('Type d’objet')},'relation_type_'+index),{label:t('Type d’objet {number}',{number:index+1}),value:row.type,items:types.map(value=>({value,label:relationTypes[value]})),onSelect:chosen=>{relations[index]={type:chosen.value,key:'',label:''};rerender();}});
        dropdown(wrap(line,{id:'relation_'+index,label:t('Objet lié')},'relation_'+index),{label:t('Objet lié {number}',{number:index+1}),value:row.key,selectedLabel:row.label,placeholder:t('Choisir un objet'),load:(search,page,signal)=>settings.lookup(row.type,search,page,signal),onSelect:chosen=>{row.key=String(chosen.id??chosen.value);row.label=chosen.label;changed();}});
        if(!readonly){const remove=button('×','btn btn-link task-create-remove',()=>{relations.splice(index,1);rerender();});remove.setAttribute('aria-label',t('Retirer l’objet {number}',{number:index+1}));line.append(remove);}
      });
      if(!readonly){const add=button(t('Ajouter un objet lié'),'btn btn-outline-secondary task-schema-add',()=>{relations.push({type:types[0],key:'',label:''});rerender();});add.disabled=relations.length>=50;section.append(add);}
    }
    function render(){if(disposed)return;disposeControls();host.replaceChildren();host.classList.add('task-schema');const grid=el('div','task-schema-grid');host.append(grid);draw(grid,definition.fields,values);if(settings.objects!==false)extraObjects();if(!grid.children.length&&!allowed(definition,relationTypes).length)host.append(el('p','task-create-hint',t('Ce type ne demande aucune information supplémentaire.')));}
    render();return {destroy:()=>{disposed=true;disposeControls();},validate:()=>validate(definition.fields,values,definition,relationTypes),values:()=>clean(definition.fields,values,definition,relationTypes)};
  }
  window.TriplanTaskFields={mount,clean,validate,allowed};
})();
