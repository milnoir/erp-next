const fs=require('fs'),path=require('path'),source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/dashboard-charts.js'),'utf8');
let C,reduced;
const spec=patch=>({type:'line',labels:['Novembre'],datasets:[{label:'Coût / lead',data:[5.25]}],format:'money',currency:'EUR',...patch});
const colours=['#110000','#220000','#330000','#440000','#550000','#660000'];
beforeEach(()=>{document.body.replaceChildren();colours.forEach((value,i)=>document.documentElement.style.setProperty('--crm-chart-'+(i+1),value));document.documentElement.dataset.input='pointer';document.documentElement.classList.remove('reduce-motion');reduced={matches:false,addEventListener:jest.fn()};window.matchMedia=()=>reduced;window.eval(source);C=window.CrmNextDashboardCharts;});
afterEach(()=>{delete window.Chart;delete window.CrmNextDashboardCharts;});
test('money formatting preserves cents and currency without inventing an unknown currency or zero',()=>{
  expect(C.format(5.25,{format:'money',currency:'EUR'})).toBe('5,25 EUR');expect(C.format(0,{format:'money',currency:'MAD'})).toBe('0,00 MAD');expect(C.format(.05,{format:'money'})).toBe('0,05');
  for(const value of [null,undefined,'',NaN])expect(C.format(value,{format:'money',currency:'MAD'})).toBe('—');
  expect(C.format(12.25,{format:'percent'})).toBe('12,3 %');
});
test('money charts format their actual value axis and tooltip with matching units',()=>{
  const config=C.config(spec());expect(config.options.locale).toBe('fr-FR');expect(config.options.scales.y.ticks.callback(5.25)).toBe('5,25 EUR');expect(config.options.scales.x.ticks.callback).toBeUndefined();
  const label=config.options.plugins.tooltip.callbacks.label;expect(label({dataset:{label:'Coût / lead'},raw:5.25})).toBe('Coût / lead : 5,25 EUR');expect(label({dataset:{label:'Coût / lead'},raw:null})).toBe('Coût / lead : —');
});
test('horizontal percentages use the x value axis and preserve category labels',()=>{
  const config=C.config(spec({type:'bar',horizontal:true,format:'percent',currency:null}));expect(config.options.indexAxis).toBe('y');expect(config.options.scales.x.ticks.callback(87.5)).toBe('87,5 %');expect(config.options.scales.y.ticks.callback).toBeUndefined();
});
test('doughnuts use categorical colors without axes and report totals safely',()=>{
  const config=C.config(spec({type:'doughnut',format:'number',datasets:[{label:'Population',data:[3,1,null]}]}));expect(config.options.scales).toEqual({});expect(Array.isArray(config.data.datasets[0].backgroundColor)).toBe(true);
  expect(config.options.plugins.tooltip.callbacks.label({label:'Femmes',raw:3,dataset:{data:[3,1,null]}})).toBe('Femmes : 3 (75 %)');expect(config.options.plugins.tooltip.callbacks.label({label:'Absent',raw:null,dataset:{data:[0,null]}})).toBe('Absent : —');
});
test('quiet refresh, keyboard and reduced motion disable data entrance animation',()=>{
  expect(C.config(spec({animate:false})).options.animation).toBe(false);document.documentElement.dataset.input='keyboard';expect(C.config(spec()).options.animation).toBe(false);document.documentElement.dataset.input='pointer';reduced.matches=true;expect(C.config(spec()).options.animation).toBe(false);
});
test('theme updates reuse the existing chart, preserve format and settle without animated replay',async()=>{
  const host=document.createElement('div');host.className='dashboard-chart';host.innerHTML='<canvas></canvas>';document.body.append(host);
  let chart;window.Chart=jest.fn(function(canvas,config){chart={options:config.options,data:config.data,update:jest.fn(),destroy:jest.fn(),stop:jest.fn()};return chart;});await C.render(host,spec());document.dispatchEvent(new CustomEvent('crm:theme-change'));
  expect(window.Chart).toHaveBeenCalledTimes(1);expect(chart.options.scales.y.ticks.callback(5.25)).toBe('5,25 EUR');expect(chart.options.animation).toBe(false);expect(chart.update).toHaveBeenCalledWith('none');C.clear(document.body);expect(chart.destroy).toHaveBeenCalledTimes(1);
});
test('bars read one by one show every label and value, a marker line and chosen colours; other charts keep their axes (#1588)',()=>{
  const bars=spec({type:'bar',format:'number',currency:null,labels:['Moins d’1 h','4–7 jours','Plus de 30 jours'],datasets:[{label:'Dans les 7 jours',data:[31,8,null],color:1},{label:'Plus tard',data:[null,null,21],color:2}],stacked:true,everyBar:true,legend:false,marker:{after:2,label:'7 jours'}});
  const {options,plugins,data}=C.config(bars),{x,y}=options.scales;
  expect(data.datasets.map(set=>set.backgroundColor)).toEqual([C.palette[1],C.palette[2]]);expect([x.stacked,y.stacked,y.display,y.grace,x.ticks.autoSkip,options.plugins.legend.display]).toEqual([true,true,false,'15%',false,false]);
  const label=(index,width)=>x.ticks.callback.call({chart:{width},getLabelForValue:value=>bars.labels[value]},index);expect(label(2,300)).toEqual(['Plus de 30','jours']);expect(label(2,100)).toEqual(['Plus','de 30','jours']);
  expect([{raw:31},{raw:null}].filter(options.plugins.tooltip.filter)).toEqual([{raw:31}]);
  const written=[],lines=[],ctx={save(){},restore(){},setLineDash(){},beginPath(){},stroke(){},moveTo:(...at)=>lines.push(at),lineTo:(...at)=>lines.push(at),fillText:(...text)=>written.push(text)};
  const points=[[{x:10,y:20},{x:30,y:80},{x:50,y:100}],[{x:10,y:100},{x:30,y:100},{x:50,y:40}]];
  plugins[0].afterDatasetsDraw({ctx,chartArea:{top:24,bottom:100},data,getDatasetMeta:row=>({data:points[row]})},{},options.plugins.crmBars);
  expect(written).toEqual([['31',10,16],['8',30,76],['21',50,36],['7 jours',40,18]]);expect(lines).toEqual([[40,20],[40,100]]);
  const usual=C.config(spec({type:'bar'}));expect(usual.plugins).toBeUndefined();expect([usual.options.scales.y.display,usual.options.scales.x.ticks.autoSkip,usual.options.scales.x.stacked]).toEqual([undefined,true,undefined]);
});
test('series and slices take the six colours of the theme, read again when the theme changes (#1301)',async()=>{
  const seven=type=>C.config(spec({type,datasets:Array.from({length:7},(_,i)=>({label:'S'+i,data:[1]}))})).data.datasets;
  expect(C.palette).toEqual(colours);expect(seven('bar').map(set=>set.backgroundColor)).toEqual([...colours,colours[0]]);
  expect([seven('line')[1].backgroundColor,seven('line')[1].borderColor,seven('pie')[0].backgroundColor]).toEqual(['#22000020','#220000',colours]);
  const host=document.createElement('div');host.innerHTML='<canvas></canvas>';document.body.append(host);
  let chart;window.Chart=jest.fn(function(canvas,config){chart={options:config.options,data:config.data,update:jest.fn(),destroy:jest.fn(),stop:jest.fn()};return chart;});await C.render(host,spec());
  document.documentElement.style.setProperty('--crm-chart-1','#abcdef');document.dispatchEvent(new CustomEvent('crm:theme-change'));expect(chart.data.datasets[0].borderColor).toBe('#abcdef');
});
