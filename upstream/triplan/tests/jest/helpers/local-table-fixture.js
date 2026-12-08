// Component boundary fixture. Shared DataTables sorting/filtering has its own integration suite.
module.exports = function install() {
  window.TriplanAdminDatatableFramework = {mount:jest.fn(config=>{
    const host=config.hostSelector instanceof HTMLElement?config.hostSelector:document.querySelector(config.hostSelector);
    let rows=config.data||[],query='';const fixedSearch=new Map();
    const normal=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const toolbar=document.createElement('div');toolbar.className='crm-table-toolbar';const search=document.createElement('input');search.type='search';search.setAttribute('aria-label','Rechercher dans le tableau');toolbar.append(search);
    const render=()=>{
      const data=rows.filter(row=>normal(Object.values(row).join(' ')).includes(normal(query))&&[...fixedSearch.values()].every(filter=>filter('',row)));
      host.innerHTML='<table><thead><tr></tr></thead><tbody></tbody></table>';
      config.columns.forEach(column=>{const th=document.createElement('th');th.textContent=column.title;host.querySelector('thead tr').append(th);});
      data.forEach(row=>{const tr=document.createElement('tr');config.columns.forEach(column=>{const td=document.createElement('td');const value=row[column.data];td.innerHTML=column.render?column.render(value,'display',row):String(value??'');column.createdCell?.(td,value,row);tr.append(td);});host.querySelector('tbody').append(tr);});
      if(!data.length)host.append(Object.assign(document.createElement('p'),{textContent:'Aucun résultat. Changez de filtre.'}));
    };
    const dt={_triplanChrome:{toolbar},column:()=>({visible:()=>{}}),search:value=>{if(value===undefined)return query;query=value;search.value=value;return dt;},draw:()=>{render();return dt;}};
    dt.search.fixed=(key,filter)=>{if(filter===null)fixedSearch.delete(key);else fixedSearch.set(key,filter);return dt;};
    search.addEventListener('input',()=>{query=search.value;render();});
    render();config.afterMount?.(dt);
    return {setData:data=>{rows=data;render();config.afterMount?.(dt);},getDatatable:()=>dt,destroy:()=>{host.replaceChildren();toolbar.remove();},config};
  })};
};
