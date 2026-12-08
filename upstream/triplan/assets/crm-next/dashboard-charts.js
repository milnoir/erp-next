/* The CRM's Chart.js 4.4.5 bundle, loaded only on the first dashboard visit. */
(() => {
  const {t}=window.CrmNextI18n;
  let loading;const charts=new Map(),pending=new WeakMap();
  const palette=['#278895','#456db1','#af7136','#895ead','#bd5666','#657b8b'];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const motion=()=>!reduced.matches&&!document.documentElement.classList.contains('reduce-motion')&&document.documentElement.dataset.input!=='keyboard';
  function format(value,{format:kind='number',currency}={}){
    if(value==null||value===''||!Number.isFinite(Number(value)))return '—';
    const money=kind==='money',text=window.CrmNextI18n.number(Number(value),{minimumFractionDigits:money?2:0,maximumFractionDigits:money?2:1});
    return text+(kind==='percent'?' %':money&&currency?' '+currency:'');
  }
  function library(){if(window.Chart)return Promise.resolve(window.Chart);if(loading)return loading;
    loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=window.TriplanNextAssets?.url('vendor/chartjs.min.js')||'vendor/chartjs.min.js';script.onload=()=>resolve(window.Chart);script.onerror=()=>{script.remove();loading=null;reject(new Error('Chart.js indisponible'));};document.head.append(script);});return loading;
  }
  function config(spec){const pie=['pie','doughnut'].includes(spec.type),horizontal=!!spec.horizontal&&!pie,theme=getComputedStyle(document.documentElement),muted=theme.getPropertyValue('--muted').trim()||'#586a78',border=theme.getPropertyValue('--border').trim()||'#dce5eb',surface=theme.getPropertyValue('--surface').trim()||'#fff';
    const result={type:spec.type,data:{labels:spec.labels,datasets:spec.datasets.map((set,i)=>({...set,backgroundColor:pie?palette:palette[i%palette.length]+(spec.type==='line'?'20':''),borderColor:pie?surface:palette[i%palette.length],borderWidth:pie?2:spec.type==='line'?2:0,borderRadius:4,maxBarThickness:48,pointRadius:2,pointHoverRadius:4,tension:.25,fill:false}))},options:{responsive:true,maintainAspectRatio:false,locale:window.CrmNextI18n.intl,indexAxis:horizontal?'y':'x',animation:spec.animate!==false&&motion()?{duration:200,easing:'easeOutQuart'}:false,transitions:{active:{animation:{duration:motion()?160:0}},resize:{animation:{duration:0}}},layout:{padding:pie?4:0},plugins:{legend:{display:pie||spec.datasets.length>1,position:'bottom',labels:{color:muted,boxWidth:8,boxHeight:8,usePointStyle:true,padding:12,font:{family:'Inter',size:11}}},tooltip:{backgroundColor:'#182f42',padding:10,cornerRadius:6,titleFont:{family:'Inter'},bodyFont:{family:'Inter'},callbacks:{label:item=>{
      const label=pie?item.label:item.dataset.label,text=format(item.raw,spec),total=pie?item.dataset.data.reduce((sum,value)=>sum+(Number(value)||0),0):0;
      return (label?t('{label} : {value}',{label,value:text}):text)+(pie&&total&&item.raw!=null?' ('+Math.round(Number(item.raw)/total*100)+' %)':'');
    }}}},scales:pie?{}:{x:{beginAtZero:true,border:{display:false},grid:{display:horizontal,color:border},ticks:{color:muted,maxRotation:0,autoSkip:true,maxTicksLimit:7,font:{family:'Inter',size:10}}},y:{beginAtZero:true,border:{display:false},grid:{display:!horizontal,color:border},ticks:{color:muted,font:{family:'Inter',size:10}}}}}};
    if(!pie)result.options.scales[horizontal?'x':'y'].ticks.callback=value=>format(value,spec);
    return result;
  }
  function destroy(host){pending.delete(host);const chart=charts.get(host);if(chart){chart.destroy();charts.delete(host);}}
  async function render(host,spec){destroy(host);const ticket={};pending.set(host,ticket);host.setAttribute('aria-busy','true');
    try{const Chart=await library();if(!host.isConnected||pending.get(host)!==ticket)return;
      const canvas=host.querySelector('canvas');const chart=new Chart(canvas,config(spec));chart.$crmSpec=spec;charts.set(host,chart);host.setAttribute('aria-busy','false');host.querySelector('.dashboard-chart-loading')?.remove();
    }catch{if(!host.isConnected||pending.get(host)!==ticket)return;host.setAttribute('aria-busy','false');host.querySelector('.dashboard-chart-loading')?.remove();const error=document.createElement('div');error.className='dashboard-chart-error';error.innerHTML='<span>'+t('Graphique indisponible')+'</span><button class="button" type="button">'+t('Réessayer')+'</button>';host.append(error);error.querySelector('button').onclick=()=>{error.remove();render(host,spec);};}
  }
  function clear(root){root.querySelectorAll('.dashboard-chart').forEach(destroy);}
  function settle(){for(const chart of charts.values()){if(!chart.options.animation)continue;chart.stop();chart.options.animation=false;chart.options.transitions.active.animation.duration=0;chart.update('none');}}
  document.addEventListener('keydown',settle);reduced.addEventListener?.('change',()=>{if(reduced.matches)settle();});
  document.addEventListener('crm:theme-change',()=>{for(const chart of charts.values()){const next=config({...chart.$crmSpec,animate:false});chart.options=next.options;chart.data.datasets=next.data.datasets;chart.update('none');}});
  window.PrototypeDashboardCharts={render,clear,config,motion,format};
})();
