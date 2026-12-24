/* The CRM's Chart.js 4.4.5 bundle, loaded only on the first dashboard visit. */
(() => {
  const {t}=window.CrmNextI18n;
  let loading;const charts=new Map(),pending=new WeakMap();
  // The six colours of the series, from the theme (styles.css, #1301).
  const palette=(theme=getComputedStyle(document.documentElement))=>[1,2,3,4,5,6].map(n=>theme.getPropertyValue('--crm-chart-'+n).trim());
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const motion=()=>!reduced.matches&&!document.documentElement.classList.contains('reduce-motion')&&document.documentElement.dataset.input!=='keyboard';
  function format(value,{format:kind='number',currency}={}){
    if(value==null||value===''||!Number.isFinite(Number(value)))return '—';
    const money=kind==='money',text=window.CrmNextI18n.number(Number(value),{minimumFractionDigits:money?2:0,maximumFractionDigits:money?2:1});
    return text+(kind==='percent'?' %':money&&currency?' '+currency:'');
  }
  function library(){if(window.Chart)return Promise.resolve(window.Chart);if(loading)return loading;
    loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=window.CrmNextAssets?.url('vendor/chartjs.min.js')||'vendor/chartjs.min.js';script.onload=()=>resolve(window.Chart);script.onerror=()=>{script.remove();loading=null;reject(new Error('Chart.js indisponible'));};document.head.append(script);});return loading;
  }
  // Axis label on the lines its bar's width needs (a phone leaves about six characters).
  const wrap=(label,characters)=>String(label).split(' ').reduce((lines,word)=>{const last=lines[lines.length-1];if(last&&(last+' '+word).length<=characters)lines[lines.length-1]=last+' '+word;else lines.push(word);return lines;},[]);
  // Vertical bars read one by one (spec.everyBar): each bar's value above it and, with spec.marker {after, label}, a dashed line after that many bars.
  const barMarks={id:'crmBars',afterDatasetsDraw(chart,args,options){
    const {ctx,chartArea:area}=chart,sets=chart.data.datasets,points=chart.getDatasetMeta(0).data,after=options.marker?.after||0;
    ctx.save();ctx.textAlign='center';ctx.textBaseline='bottom';ctx.fillStyle=ctx.strokeStyle=options.color;ctx.font='700 12px Inter, sans-serif';
    points.forEach((point,index)=>ctx.fillText(options.text(sets.reduce((sum,set)=>sum+(Number(set.data[index])||0),0)),point.x,Math.min(...sets.map((set,row)=>chart.getDatasetMeta(row).data[index].y))-4));
    if(after>0&&points[after]){const x=Math.round((points[after-1].x+points[after].x)/2);ctx.fillText(options.marker.label,x,area.top-6);ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(x,area.top-4);ctx.lineTo(x,area.bottom);ctx.stroke();}
    ctx.restore();
  }};
  function config(spec){const pie=['pie','doughnut'].includes(spec.type),horizontal=!!spec.horizontal&&!pie,theme=getComputedStyle(document.documentElement),muted=theme.getPropertyValue('--muted').trim()||'#586a78',text=theme.getPropertyValue('--text').trim()||'#182f42',border=theme.getPropertyValue('--border').trim()||'#dce5eb',surface=theme.getPropertyValue('--surface').trim()||'#fff',colors=palette(theme);
    const result={type:spec.type,data:{labels:spec.labels,datasets:spec.datasets.map(({color,...set},i)=>{const tone=colors[(color??i)%colors.length];return {...set,backgroundColor:pie?colors:tone+(spec.type==='line'?'20':''),borderColor:pie?surface:tone,borderWidth:pie?2:spec.type==='line'?2:0,borderRadius:4,maxBarThickness:48,pointRadius:2,pointHoverRadius:4,tension:.25,fill:false};})},options:{responsive:true,maintainAspectRatio:false,locale:window.CrmNextI18n.intl,indexAxis:horizontal?'y':'x',animation:spec.animate!==false&&motion()?{duration:200,easing:'easeOutQuart'}:false,transitions:{active:{animation:{duration:motion()?160:0}},resize:{animation:{duration:0}}},layout:{padding:pie?4:0},plugins:{legend:{display:spec.legend!==false&&(pie||spec.datasets.length>1),position:'bottom',labels:{color:muted,boxWidth:8,boxHeight:8,usePointStyle:true,padding:12,font:{family:'Inter',size:11}}},tooltip:{backgroundColor:'#182f42',padding:10,cornerRadius:6,titleFont:{family:'Inter'},bodyFont:{family:'Inter'},callbacks:{label:item=>{
      const label=pie?item.label:item.dataset.label,text=format(item.raw,spec),total=pie?item.dataset.data.reduce((sum,value)=>sum+(Number(value)||0),0):0;
      return (label?t('{label} : {value}',{label,value:text}):text)+(pie&&total&&item.raw!=null?' ('+Math.round(Number(item.raw)/total*100)+' %)':'');
    }}}},scales:pie?{}:{x:{beginAtZero:true,border:{display:false},grid:{display:horizontal,color:border},ticks:{color:muted,maxRotation:0,autoSkip:true,maxTicksLimit:7,font:{family:'Inter',size:10}}},y:{beginAtZero:true,border:{display:false},grid:{display:!horizontal,color:border},ticks:{color:muted,font:{family:'Inter',size:10}}}}}};
    if(!pie)result.options.scales[horizontal?'x':'y'].ticks.callback=value=>format(value,spec);
    if(spec.stacked&&!pie)result.options.scales.x.stacked=result.options.scales.y.stacked=true;
    if(spec.everyBar&&spec.type==='bar'&&!horizontal){
      const {options}=result,{x,y}=options.scales;result.plugins=[barMarks];
      options.plugins.crmBars={color:text,marker:spec.marker,text:value=>format(value,spec)};options.plugins.tooltip.filter=item=>item.raw!=null;
      options.layout.padding={top:spec.marker?24:18};options.interaction={mode:'index',intersect:false};y.display=false;y.grace='15%'; // The values are on the bars; the tallest one's stays clear of the marker's label.
      Object.assign(x.ticks,{autoSkip:false,callback(value){return wrap(this.getLabelForValue(value),Math.max(6,Math.floor(this.chart.width/spec.labels.length/7)));}});delete x.ticks.maxTicksLimit;
    }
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
  window.CrmNextDashboardCharts={render,clear,config,motion,format,get palette(){return palette();}};
})();
