/** A ticket's QR code (#1283): /CRM/terrain/?billet=<lead id> marks the trip leader's traveller present, or says which trip. */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const json=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body,text:async()=>JSON.stringify(body)});
const packet=(overrides={})=>({packet_version:3,
  edition:{id:318,destination:'Imsouane',date_depart:'2026-08-07',date_retour:'2026-08-09',statut:'terrain'},
  participants:[{lead_id:9911,nom_complet:'Sara <b>Chihab</b>',type:'client',telephone:'',ville_depart:'Casablanca',check_depart:false,etat:'injoignable'},
    {lead_id:9913,nom_complet:'Nâdia Alaoui',type:'client',telephone:'',ville_depart:'Rabat',check_depart:true}],
  programme:[],...overrides});
let server,calls,online,host,controller,confirm;
const outbox=()=>JSON.parse(localStorage.getItem('triplan-field:v1:17:outbox')||'[]');
const toastText=()=>host.querySelector('[data-field-toast]').textContent;
/** The big coloured toast of a ticket's outcome, or '' for the small dark one. */
const toastTone=()=>{const node=host.querySelector('[data-field-toast]');return node.classList.contains('is-ticket')?node.dataset.tone:'';};
function sync(){
  return window.TriplanFieldSync.create({userId:17,restUrl:location.origin+'/wp-json/triplan/v1/',restNonce:'aaaaaaaaaa',nonceUrl:'',
    fetch:async(url,init={})=>{calls.push(String(url));return server(String(url),init);},online:()=>online,locks:null,uuid:(()=>{let n=0;return()=>'uuid-'+(++n);})(),now:()=>new Date('2026-08-07T19:02:11')});
}
/** The phone already has trip 318 when the ticket is opened, as after a first visit. */
async function saved(data,value=packet()){server=async url=>url.endsWith('/packet')?json(200,value):json(200,[{id:318,destination:'Imsouane',date_depart:'2026-08-07',date_retour:'2026-08-09'}]);await data.trips();await data.packet(318);calls.length=0;}
async function open(billet,data){
  window.history.replaceState(null,'','/CRM/terrain/?billet='+billet);
  document.body.innerHTML='<main id="host"></main>';host=document.querySelector('main');
  controller=window.TriplanNextFieldApp.mount(host,{sync:data,config:{user:{id:17},route:{query:{}},fieldApp:{enabled:true,restUrl:location.origin+'/wp-json/triplan/v1/',restNonce:'aaaaaaaaaa'}},
    history:{pushState:(state,title,url)=>window.history.pushState(state,title,url),replaceState:(state,title,url)=>window.history.replaceState(state,title,url),state:null},notice:()=>{}});
  await controller.ready;await settle();
}
beforeEach(()=>{
  localStorage.clear();calls=[];online=true;jest.useFakeTimers({doNotFake:['queueMicrotask']});
  window.eval(read('field-sync.js'));window.eval(read('field-app.js'));
  confirm=jest.fn(async()=>false);window.CrmConfirm={open:confirm};
  server=async()=>json(500,{});
});
afterEach(()=>{controller?.destroy();jest.useRealTimers();document.body.replaceChildren();window.history.replaceState(null,'','/');delete window.CrmConfirm;});

describe('ticket link in the field app',()=>{
  test('my traveller, without network: present on the trip saved on the phone, the toast names them, « Annuler » undoes it',async()=>{
    const data=sync();await saved(data);online=false;
    await open('9911',data);
    expect(location.search).toBe('?edition_id=318&vue=presences');
    expect(outbox().map(row=>[row.type,row.payload])).toEqual([['check_depart',{lead_id:9911,value:true}],['etat',{lead_id:9911,value:''}]]);
    expect(host.querySelector('[data-field-check="9911"]').getAttribute('aria-pressed')).toBe('true');
    expect(toastText()).toContain('Présent : Sara <b>Chihab</b>');expect(toastTone()).toBe('present');
    expect(calls.some(url=>url.includes('/billets/'))).toBe(false);
    // The scan button steps above the open ticket toast, and back down with the small toast.
    const app=host.querySelector('.field-app');
    expect(app.classList.contains('has-ticket-toast')).toBe(true);expect(app.style.getPropertyValue('--field-toast-lift')).toMatch(/^\d+px$/);
    host.querySelector('[data-field-toast-undo]').click();
    expect(toastText()).toContain('Pointage annulé.');expect(toastTone()).toBe('');
    expect(app.classList.contains('has-ticket-toast')).toBe(false);expect(app.style.getPropertyValue('--field-toast-lift')).toBe('');
    expect(data.pending(318).filter(row=>row.type==='check_depart').map(row=>row.payload.value)).toEqual([true,false]);
    data.destroy();
  });

  test('the address loses the ticket at once: a reload does not point again',async()=>{
    const data=sync();await saved(data);online=false;
    await open('9911',data);
    expect(location.href).not.toContain('billet');
    controller.destroy();document.body.innerHTML='<main></main>';host=document.querySelector('main');
    controller=window.TriplanNextFieldApp.mount(host,{sync:data,config:{user:{id:17},route:{query:{edition_id:'318'}},fieldApp:{enabled:true,restUrl:location.origin+'/wp-json/triplan/v1/',restNonce:'aaaaaaaaaa'}},history:window.history,notice:()=>{}});
    await controller.ready;await settle();
    expect(outbox().filter(row=>row.type==='check_depart')).toHaveLength(1);
    data.destroy();
  });

  test('already present, or a closed trip: nothing changes and the toast says why',async()=>{
    let data=sync();await saved(data);online=false;
    await open('9913',data);
    expect(toastText()).toContain('Déjà présent : Nâdia Alaoui');expect(toastTone()).toBe('info');expect(outbox()).toEqual([]);
    controller.destroy();data.destroy();localStorage.clear();
    data=sync();online=true;await saved(data,packet({edition:{...packet().edition,statut:'cloture'}}));online=false;
    await open('9911',data);
    expect(toastText()).toContain('Voyage clôturé : le pointage est fermé.');expect(toastTone()).toBe('info');expect(outbox()).toEqual([]);
    data.destroy();
  });

  test('my traveller not yet on the phone: the server says it is my trip, the trip loads and the traveller is present',async()=>{
    const data=sync();
    server=async url=>url.includes('/billets/9911')?json(200,{lead_id:9911,nom:'Sara Chihab',edition:{id:318,destination:'Imsouane',date_depart:'2026-08-07',date_retour:'2026-08-09',statut:'terrain'},mine:true,accompagnateurs:[]})
      :url.endsWith('/packet')?json(200,packet()):url.endsWith('/events')?json(200,{accepted:[],duplicates:[],rejected:[]}):json(200,[]);
    await open('9911',data);
    expect(calls.some(url=>url.endsWith('/field/billets/9911'))).toBe(true);
    expect(location.search).toBe('?edition_id=318&vue=presences');
    expect(toastText()).toContain('Présent : Sara <b>Chihab</b>');
    data.destroy();
  });

  test('a traveller of another trip: the blue toast says which trip, with which leader, and calls the leader',async()=>{
    const data=sync();
    const found={lead_id:7001,nom:'Ilyas Berrada',edition:{id:400,destination:'Merzouga',date_depart:'2027-12-21',date_retour:'2027-12-23',statut:'preparation'},mine:false,
      accompagnateurs:[{id:7,nom:'Youssef Amrani',telephone:'+212 6 11 22 33 44'},{id:8,nom:'Imane Tazi',telephone:''}]};
    server=async url=>url.includes('/billets/')?json(200,found):json(200,[]);
    await open('7001',data);
    expect(confirm).not.toHaveBeenCalled();expect(toastTone()).toBe('trip');
    expect(host.querySelector('.field-toast-text').textContent).toBe('Ilyas Berrada voyage sur Merzouga · 21/12/2027 → 23/12/2027 avec Youssef Amrani et Imane Tazi.');
    expect(host.querySelector('[data-field-toast-undo]').textContent).toBe('Appeler Youssef');
    expect(outbox()).toEqual([]);
    controller.destroy();
    server=async url=>url.includes('/billets/')?json(200,{...found,accompagnateurs:[]}):json(200,[]);
    await open('7001',data);
    expect(host.querySelector('.field-toast-text').textContent).toBe('Ilyas Berrada voyage sur Merzouga · 21/12/2027 → 23/12/2027 (pas encore d’accompagnateur).');
    expect(host.querySelector('[data-field-toast-undo]')).toBeNull();expect(toastTone()).toBe('trip');
    data.destroy();
  });

  test('an unknown ticket, and no network for a traveller not on the phone',async()=>{
    const data=sync();
    server=async url=>url.includes('/billets/')?json(404,{code:'billet_inconnu',message:'Billet non reconnu : réservation introuvable ou annulée.'}):json(200,[]);
    await open('5555',data);
    expect(toastText()).toContain('Billet non reconnu : réservation introuvable ou annulée.');expect(toastTone()).toBe('invalid');
    controller.destroy();
    await open('abc',data);
    expect(toastText()).toContain('Billet non reconnu');expect(calls.some(url=>url.includes('/billets/abc'))).toBe(false);
    controller.destroy();
    server=async()=>{throw TypeError('Failed to fetch');};
    await open('5555',data);
    expect(toastText()).toContain('Hors ligne : voyageur absent de vos voyages enregistrés. Réessayez avec du réseau.');expect(toastTone()).toBe('info');
    expect(outbox()).toEqual([]);
    data.destroy();
  });
});

describe('ticket scanner on Présences (#1284)',()=>{
  let codes,track,camera;
  const link=id=>'https://staging.triplan.ma/CRM/terrain/?billet='+id;
  const frame=async()=>{jest.advanceTimersByTime(200);await settle();};
  /** jsdom never loads a script tag: the reader's download stays under way until the test ends it. */
  const jsqrTags=()=>[...document.head.querySelectorAll('script[src*="vendor/jsqr.js"]')];
  async function presences(data,app=false){
    window.history.replaceState(null,'','/CRM/terrain/?edition_id=318&vue=presences');
    document.body.innerHTML='<main></main>';host=document.querySelector('main');
    controller=window.TriplanNextFieldApp.mount(host,{sync:data,config:{user:{id:17},route:{query:{edition_id:'318'}},fieldApp:{enabled:true,app,restUrl:location.origin+'/wp-json/triplan/v1/',restNonce:'aaaaaaaaaa'}},history:window.history,notice:()=>{}});
    await controller.ready;await settle();
  }
  beforeEach(()=>{
    codes=[];track={stop:jest.fn()};
    camera=jest.fn(async()=>({getTracks:()=>[track]}));
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:camera},configurable:true});
    Object.defineProperty(HTMLMediaElement.prototype,'play',{value:jest.fn(async()=>{}),configurable:true});
    Object.defineProperty(HTMLMediaElement.prototype,'pause',{value:jest.fn(),configurable:true});
    window.BarcodeDetector=class{static async getSupportedFormats(){return ['qr_code'];}async detect(){const code=codes.shift();return code?[{rawValue:code}]:[];}};
  });
  afterEach(()=>{delete window.BarcodeDetector;delete window.jsQR;delete navigator.mediaDevices;for(const node of jsqrTags())node.remove();});

  test('the button opens the back camera; the first code read closes it and the big toast says what it was',async()=>{
    const data=sync();await saved(data);online=false;
    await presences(data);
    const button=host.querySelector('[data-field-scan-open]'),overlay=host.querySelector('[data-field-scanner]');
    const checks=()=>outbox().filter(row=>row.type==='check_depart').map(row=>row.payload);
    expect(button.hidden).toBe(false);expect(button.getAttribute('aria-label')).toBe('Scanner un billet');
    expect(host.querySelector('.field-app').classList.contains('has-scanner')).toBe(true);
    button.click();await settle();
    expect(camera).toHaveBeenCalledWith({video:{facingMode:{ideal:'environment'}},audio:false});
    expect(overlay.hidden).toBe(false);expect(document.activeElement).toBe(host.querySelector('[data-field-scan-close]'));
    expect(host.querySelector('[data-field-scanner-status]').textContent).toBe('Placez le QR code du billet dans le cadre.');
    expect(host.querySelector('.field-body').inert).toBe(true);
    codes.push(link(9911));await frame();
    // One read: the camera is off and the focus is back on the button; the traveller is present, in green.
    expect(overlay.hidden).toBe(true);expect(track.stop).toHaveBeenCalledTimes(1);expect(host.querySelector('.field-body').inert).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(checks()).toEqual([{lead_id:9911,value:true}]);
    expect(toastText()).toContain('Présent : Sara <b>Chihab</b>');expect(toastTone()).toBe('present');
    expect(host.querySelector('.field-app').classList.contains('has-ticket-toast')).toBe(true);
    codes.push(link(9911));await frame();await frame();
    expect(checks()).toHaveLength(1);expect(camera).toHaveBeenCalledTimes(1);codes.length=0;
    // Until the button again: already present stays dark, a code that is no ticket is red; each read closes the camera.
    button.click();await settle();codes.push(link(9913));await frame();
    expect(overlay.hidden).toBe(true);expect(toastText()).toContain('Déjà présent : Nâdia Alaoui');expect(toastTone()).toBe('info');
    button.click();await settle();codes.push('https://example.com/menu');await frame();
    expect(overlay.hidden).toBe(true);expect(toastText()).toContain('Ce code n’est pas un billet Triplan.');expect(toastTone()).toBe('invalid');
    expect(camera).toHaveBeenCalledTimes(3);expect(track.stop).toHaveBeenCalledTimes(3);expect(checks()).toHaveLength(1);
    data.destroy();
  });

  test('only on Présences: another tab, Escape or the app going to the background closes the camera',async()=>{
    const data=sync();await saved(data);online=false;
    await presences(data);
    host.querySelector('[data-field-scan-open]').click();await settle();
    host.querySelector('[data-field-scan-close]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    expect(host.querySelector('[data-field-scanner]').hidden).toBe(true);expect(track.stop).toHaveBeenCalledTimes(1);
    host.querySelector('[data-field-scan-open]').click();await settle();
    Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    expect(host.querySelector('[data-field-scanner]').hidden).toBe(true);expect(track.stop).toHaveBeenCalledTimes(2);
    host.querySelector('[data-field-scan-open]').click();await settle();
    host.querySelector('[data-field-tab="trip"]').click();await settle();
    expect(track.stop).toHaveBeenCalledTimes(3);
    expect(host.querySelector('[data-field-scan-open]').hidden).toBe(true);expect(host.querySelector('[data-field-scanner]').hidden).toBe(true);
    data.destroy();
  });

  test('a refused camera says so; without a built-in reader, jsQR reads the frames',async()=>{
    const data=sync();await saved(data);online=false;
    camera.mockImplementationOnce(async()=>{throw Object.assign(Error('denied'),{name:'NotAllowedError'});});
    await presences(data);
    host.querySelector('[data-field-scan-open]').click();await settle();
    expect(host.querySelector('[data-field-scanner-status]').textContent).toBe('Accès à la caméra refusé : autorisez-le dans les réglages du navigateur.');
    host.querySelector('[data-field-scan-close]').click();
    delete window.BarcodeDetector;
    window.jsQR=jest.fn(()=>({data:link(9911)}));
    Object.defineProperty(HTMLVideoElement.prototype,'videoWidth',{get:()=>1280,configurable:true});
    Object.defineProperty(HTMLVideoElement.prototype,'videoHeight',{get:()=>720,configurable:true});
    const context={drawImage:jest.fn(),getImageData:jest.fn((x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h}))};
    const canvas=jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>context);
    host.querySelector('[data-field-scan-open]').click();await settle();await frame();
    expect(context.getImageData).toHaveBeenCalledWith(0,0,640,360);
    expect(window.jsQR).toHaveBeenCalledWith(expect.any(Uint8ClampedArray),640,360,{inversionAttempts:'dontInvert'});
    expect(toastText()).toContain('Présent : Sara <b>Chihab</b>');
    canvas.mockRestore();delete HTMLVideoElement.prototype.videoWidth;delete HTMLVideoElement.prototype.videoHeight;
    data.destroy();
  });

  // An Android phone without Google's barcode module: BarcodeDetector is there, lists « qr_code » and never reads one.
  test.each([['refuses every frame',async()=>{throw Error('Barcode detection service unavailable');}],['never finds a code',async()=>[]]])('a built-in reader that %s: jsQR reads the ticket',async(name,detect)=>{
    const data=sync();await saved(data);online=false;
    window.BarcodeDetector=class{static async getSupportedFormats(){return ['qr_code'];}detect(){return detect();}};
    Object.defineProperty(HTMLVideoElement.prototype,'videoWidth',{get:()=>640,configurable:true});
    Object.defineProperty(HTMLVideoElement.prototype,'videoHeight',{get:()=>480,configurable:true});
    const canvas=jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>({drawImage:jest.fn(),getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h})}));
    await presences(data);
    host.querySelector('[data-field-scan-open]').click();await settle();await frame();
    // jsQR arrives while the camera is open; no ticket in the frame yet.
    window.jsQR=jest.fn(()=>null);await frame();
    expect(host.querySelector('[data-field-scanner]').hidden).toBe(false);
    window.jsQR.mockReturnValue({data:link(9911)});await frame();
    expect(host.querySelector('[data-field-scanner]').hidden).toBe(true);
    expect(toastText()).toContain('Présent : Sara <b>Chihab</b>');expect(toastTone()).toBe('present');
    canvas.mockRestore();delete HTMLVideoElement.prototype.videoWidth;delete HTMLVideoElement.prototype.videoHeight;
    data.destroy();
  });

  test('jsQR is downloaded with the trip, before the first scan; where it cannot be, the built-in reader still reads',async()=>{
    const data=sync();await saved(data);online=false;
    server=async()=>{throw TypeError('Failed to fetch');};
    await presences(data);
    expect(jsqrTags()).toHaveLength(0);
    controller.destroy();online=true;await saved(data);
    await presences(data);
    expect(jsqrTags()).toHaveLength(1);expect(camera).not.toHaveBeenCalled();
    // The download fails: the scanner asks again when it opens, and reads with the phone's own reader meanwhile.
    jsqrTags()[0].dispatchEvent(new Event('error'));await settle();
    host.querySelector('[data-field-scan-open]').click();await settle();
    expect(jsqrTags()).toHaveLength(1);
    jsqrTags()[0].dispatchEvent(new Event('error'));await settle();
    codes.push(link(9911));await frame();
    expect(toastText()).toContain('Présent : Sara <b>Chihab</b>');
    data.destroy();
  });

  test('in the staff app, a refused camera points to the phone’s settings (#1635)',async()=>{
    const data=sync();await saved(data);online=false;
    camera.mockImplementationOnce(async()=>{throw Object.assign(Error('denied'),{name:'NotAllowedError'});});
    await presences(data,true);
    host.querySelector('[data-field-scan-open]').click();await settle();
    expect(host.querySelector('[data-field-scanner-status]').textContent).toBe('Accès à la caméra refusé : autorisez-le dans les réglages du téléphone.');
    data.destroy();
  });

  test('no camera API, or a closed trip: no scanner button',async()=>{
    delete navigator.mediaDevices;
    let data=sync();await saved(data);online=false;
    await presences(data);
    expect(host.querySelector('[data-field-scan-open]').hidden).toBe(true);
    controller.destroy();data.destroy();localStorage.clear();
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:camera},configurable:true});
    data=sync();online=true;await saved(data,packet({edition:{...packet().edition,statut:'cloture'}}));online=false;
    await presences(data);
    expect(host.querySelector('[data-field-scan-open]').hidden).toBe(true);
    data.destroy();
  });
});
