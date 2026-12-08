const fs=require('fs'),path=require('path');
beforeAll(()=>window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/dashboard-layout.js'),'utf8')));
test.each(['ov_acquisition','mkt_overview'])('%s fits the three stacked performance groups without mutating saved sizing',id=>{
  const saved=[{id,cols:12,rows:9}];
  for(const width of [375,599,600,699])expect(window.TriplanDashboardLayout.pack(saved,width)[0].height).toBe(19);
  for(const width of [700,1024,1440])expect(window.TriplanDashboardLayout.pack(saved,width)[0].height).toBe(9);
  expect(saved).toEqual([{id,cols:12,rows:9}]);
  expect(window.TriplanDashboardLayout.pack([{id,cols:12,rows:20}],375)[0].height).toBe(20);
});
test('minimum keeps neighbours aligned while unrelated and prototype block sizes retain their rules',()=>{
  const layout=window.TriplanDashboardLayout;
  const groups=layout.pack([{id:'ov_acquisition',cols:6,rows:9},{id:'ordinary',cols:6,rows:6}],650);
  expect(groups).toHaveLength(1);expect(groups[0].height).toBe(19);expect(groups[0].items.map(row=>row.id)).toEqual(['ov_acquisition','ordinary']);
  expect(layout.pack([{id:'marketing',cols:12,rows:6},{id:'performance',cols:12,rows:6},{id:'sales_performance',cols:12,rows:8}],375).map(group=>group.height)).toEqual([14,11,8]);
});
