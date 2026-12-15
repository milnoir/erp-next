/* Declarative title suggestions shared by the type builder and task composer. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const allowed=(type,kinds)=>type.allow_objects?(type.object_types?.length?type.object_types:Object.keys(kinds)):[];
  function variables(type,kinds={}) {
    const rows=[{value:'type',label:t('Type de tâche')}],objects=allowed(type,kinds);
    if(type.allow_objects){rows.push({value:'objects',label:t('Tous les objets liés')});objects.forEach(kind=>rows.push({value:'objects:'+kind,label:kinds[kind]}));}
    const walk=(fields,prefix='',label='')=>fields.forEach(field=>{
      const path=prefix+field.id,caption=label+field.label;
      if(field.kind==='repeater')walk(field.fields||[],path+'.',caption+' · ');
      else if(field.kind!=='object'||objects.includes(field.object_type))rows.push({value:'field:'+path,label:caption});
    });walk(type.fields||[]);return rows;
  }
  function render(type,values={},links=[],kinds={}) {
    const tokens=new Map([['type',[type.title]]]),objects=allowed(type,kinds),add=(key,value)=>{if(value!==undefined&&value!==null&&value!=='')tokens.set(key,[...(tokens.get(key)||[]),String(value)]);};
    const references=new Map();
    const ref=(kind,row)=>{if(row?.key&&objects.includes(kind))references.set(kind+':'+row.key,{type:kind,...row});};
    const walk=(fields,data,prefix='')=>fields.forEach(field=>{
      if(field.visible_when&&data[field.visible_when.field]!==field.visible_when.value)return;
      const value=data[field.id],path=prefix+field.id,key='field:'+path;
      if(value===undefined||value===null)return;
      if(field.kind==='repeater'){(value||[]).forEach(row=>walk(field.fields||[],row,path+'.'));return;}
      if(field.kind==='object'){if(objects.includes(field.object_type))(field.multiple?value:[value]).forEach(row=>{ref(field.object_type,row);if(row?.key)add(key,row.label);});}
      else if(['select','multiselect'].includes(field.kind))(Array.isArray(value)?value:[value]).forEach(v=>add(key,field.options?.find(option=>option.value===v)?.label));
      else add(key,field.kind==='checkbox'?(value?'Oui':'Non'):value);
    });walk(type.fields||[],values);
    links.forEach(row=>ref(row.type,row));references.forEach(row=>{add('objects',row.label);add('objects:'+row.type,row.label);});
    const text=(type.title_rule?.template||'').replace(/\{\{\s*([^{}]+?)\s*\}\}/gu,(_,token)=>[...new Set(tokens.get(token.trim())||[])].join(', ')).replace(/\s+/gu,' ').trim();
    const chars=Array.from(text);return chars.length>180?chars.slice(0,179).join('')+'…':text;
  }
  window.CrmNextTaskTitles={variables,render};
})();
