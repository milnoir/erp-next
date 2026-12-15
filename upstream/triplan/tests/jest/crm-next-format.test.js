const fs=require('fs');
const path=require('path');
beforeEach(()=>window.eval(fs.readFileSync(path.join(__dirname,'../../assets/crm-next/format.js'),'utf8')));
afterEach(()=>delete window.CrmNextFormat);

test.each(['2026-11-06','20261106','06/11/2026','6 novembre 2026','2026-11-06 09:04:00'])('production date %s retains the exact calendar day',value=>{
  expect(window.CrmNextFormat.date(value)).toBe('06 novembre 2026');
  expect(window.CrmNextFormat.numericDate(value)).toBe('06/11/2026');
  expect(window.CrmNextFormat.isoDate(value)).toBe('2026-11-06');
});
test('transaction datetimes retain unzoned server wall time and explicit offsets match native production behavior',()=>{
  expect(window.CrmNextFormat.dateTime('2026-11-06 09:04:00')).toBe('06/11/2026 09:04');
  expect(window.CrmNextFormat.time('09:04:27')).toBe('09:04');
  const iso='2026-11-06T09:04:00+01:00',native=new Date(iso),pad=v=>String(v).padStart(2,'0');
  expect(window.CrmNextFormat.dateTime(iso)).toBe(`${pad(native.getDate())}/${pad(native.getMonth()+1)}/${native.getFullYear()} ${pad(native.getHours())}:${pad(native.getMinutes())}`);
});
test.each([null,undefined,'','garbage','2026-02-30','2026-13-01','2026-11-06 26:04:00','20261100','31 avril 2026'])('invalid date %s remains explicitly unknown',value=>{
  expect(window.CrmNextFormat.date(value)).toBe('—');expect(window.CrmNextFormat.dateTime(value)).toBe('—');expect(window.CrmNextFormat.isoDate(value)).toBe('');
});
test('leap day validation and months with accented names are consistent',()=>{
  expect(window.CrmNextFormat.date('2028-02-29')).toBe('29 février 2028');
  expect(window.CrmNextFormat.isoDate('02 août 2026')).toBe('2026-08-02');
});
