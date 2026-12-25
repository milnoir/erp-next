const fs=require('fs'),path=require('path');
beforeAll(()=>window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/dashboard-layout.js'),'utf8')));
test.each(['ov_acquisition','mkt_overview'])('%s fits the three stacked performance groups without mutating saved sizing',id=>{
  const saved=[{id,cols:12,rows:9}];
  for(const width of [375,599,600,699])expect(window.CrmNextDashboardLayout.pack(saved,width)[0].height).toBe(19);
  for(const width of [700,1024,1440])expect(window.CrmNextDashboardLayout.pack(saved,width)[0].height).toBe(9);
  expect(saved).toEqual([{id,cols:12,rows:9}]);
  expect(window.CrmNextDashboardLayout.pack([{id,cols:12,rows:20}],375)[0].height).toBe(20);
});
test('minimum keeps neighbours aligned while unrelated and prototype block sizes retain their rules',()=>{
  const layout=window.CrmNextDashboardLayout;
  const groups=layout.pack([{id:'ov_acquisition',cols:6,rows:9},{id:'ordinary',cols:6,rows:6}],650);
  expect(groups).toHaveLength(1);expect(groups[0].height).toBe(19);expect(groups[0].items.map(row=>row.id)).toEqual(['ov_acquisition','ordinary']);
  expect(layout.pack([{id:'marketing',cols:12,rows:6},{id:'performance',cols:12,rows:6},{id:'sales_performance',cols:12,rows:8}],375).map(group=>group.height)).toEqual([14,11,8]);
});
describe('automatic layout (#1772)',()=>{
  // needs: {id:[rows,most?]}; every width suits every block unless the test says otherwise.
  const run=(needs,width=1200,cost=()=>0)=>{const items=Object.keys(needs).map(id=>({id,cols:12,rows:6})),rows=layout().arrange(items,width,(id,cols)=>({rows:needs[id][0],most:needs[id][1]??needs[id][0],cost:cost(id,cols)}));return{rows,drawn:layout().packIndependent(rows,width,id=>needs[id][0])};};
  const layout=()=>window.CrmNextDashboardLayout;
  const gaps=drawn=>12*Math.max(...drawn.map(group=>group.start+group.height-1))-drawn.reduce((sum,group)=>sum+group.items[0].span*group.height,0);
  test.each([1200,800,375])('fills a grid of %i px without a gap, in the order given and within the saved limits',width=>{
    const {rows,drawn}=run({a:[7],b:[10],c:[19],d:[9,14],e:[6],f:[12,16],g:[9]},width);
    expect(rows.map(row=>row.id)).toEqual(['a','b','c','d','e','f','g']);expect(gaps(drawn)).toBe(0);
    rows.forEach(row=>{expect(row.cols).toBeGreaterThanOrEqual(width<600?12:width<=900?6:3);expect(row.cols).toBeLessThanOrEqual(12);expect(row.rows).toBeGreaterThanOrEqual(6);expect(row.rows).toBeLessThanOrEqual(24);});
  });
  test('two short blocks share a column beside a tall one, on either side',()=>{
    const beside=run({short:[9],tall:[19],last:[10]}),first=run({tall:[19],short:[9],last:[10]});
    for(const {rows,drawn} of [beside,first]){expect(gaps(drawn)).toBe(0);expect(Math.max(...drawn.map(group=>group.start+group.height-1))).toBe(19);expect(rows.find(row=>row.id==='tall').rows).toBe(19);}
  });
  test('a width that does not suit a block is avoided, and a small block is not stretched beside a tall one',()=>{
    expect(run({table:[10],other:[10]},1200,(id,cols)=>id==='table'&&cols<9?500:0).rows[0].cols).toBeGreaterThanOrEqual(9);
    expect(run({number:[6],list:[24]}).rows.map(row=>row.cols)).toEqual([12,12]);
  });
  test('a block alone in its band keeps following its content; one that can use more keeps the height it was given',()=>{
    expect(run({table:[36],chart:[9,14]},375).rows).toEqual([{id:'table',cols:12,rows:6},{id:'chart',cols:12,rows:9}]);
  });
  test('content taller than a saved height can be keeps its own band, with nothing beside it that could not follow',()=>{
    const {rows,drawn}=run({table:[36],after:[9]});expect(rows.map(row=>row.cols)).toEqual([12,12]);expect(drawn.map(group=>group.height)).toEqual([36,9]);expect(gaps(drawn)).toBe(0);
  });
});
