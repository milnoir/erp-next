const fs=require('fs'),path=require('path'),source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/dashboard-charts.js'),'utf8');
let C,reduced;
const spec=patch=>({type:'line',labels:['Novembre'],datasets:[{label:'Coût / lead',data:[5.25]}],format:'money',currency:'EUR',...patch});
beforeEach(()=>{document.body.replaceChildren();document.documentElement.dataset.input='pointer';document.documentElement.classList.remove('reduce-motion');reduced={matches:false,addEventListener:jest.fn()};window.matchMedia=()=>reduced;window.eval(source);C=window.PrototypeDashboardCharts;});
afterEach(()=>{delete window.Chart;delete window.PrototypeDashboardCharts;});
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
