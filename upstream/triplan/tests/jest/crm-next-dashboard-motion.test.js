const fs=require('fs'),path=require('path'),source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/dashboard-motion.js'),'utf8');
let callbacks,serial,now,motion,requestFrame,cancelFrame;
beforeEach(()=>{
  document.body.innerHTML='<div><strong data-final-value="5,25 EUR">5,25 EUR</strong><strong data-final-value="0,05 MAD">0,05 MAD</strong></div>';
  document.documentElement.dataset.input='pointer';document.documentElement.classList.remove('reduce-motion');callbacks=new Map();serial=0;now=0;
  jest.spyOn(performance,'now').mockImplementation(()=>now);requestFrame=window.requestAnimationFrame;cancelFrame=window.cancelAnimationFrame;
  window.requestAnimationFrame=jest.fn(callback=>{callbacks.set(++serial,callback);return serial;});window.cancelAnimationFrame=jest.fn(id=>callbacks.delete(id));window.matchMedia=()=>({matches:false,addEventListener(){}});
  window.eval(source);motion=window.TriplanDashboardMotion;
});
afterEach(()=>{motion.stop();window.requestAnimationFrame=requestFrame;window.cancelAnimationFrame=cancelFrame;jest.restoreAllMocks();document.body.replaceChildren();});
function frame(time){now=time;const pending=[...callbacks.values()];callbacks.clear();pending.forEach(callback=>callback(time));}
test('count-up preserves cents and currency during motion and settles to the exact final value',()=>{
  motion.count(document.body);frame(100);const [eur,mad]=document.querySelectorAll('strong');expect(eur.textContent).toBe('4,59 EUR');expect(mad.textContent).toBe('0,04 MAD');expect(eur.getAttribute('aria-label')).toBe('5,25 EUR');frame(200);expect(eur.textContent).toBe('5,25 EUR');expect(mad.textContent).toBe('0,05 MAD');expect(callbacks.size).toBe(0);
});
test('keyboard interruption and reduced motion settle immediately without losing decimals',()=>{
  motion.count(document.body);frame(75);document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}));expect(document.querySelector('strong').textContent).toBe('5,25 EUR');expect(callbacks.size).toBe(0);document.documentElement.classList.add('reduce-motion');window.requestAnimationFrame.mockClear();motion.count(document.body);expect(window.requestAnimationFrame).not.toHaveBeenCalled();expect(document.querySelector('strong').textContent).toBe('5,25 EUR');
});
