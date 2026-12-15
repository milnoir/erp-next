const fs=require('fs'),path=require('path');
// The rich editor module's requests (#1187): the editor's image upload and member list, and the profile card of a
// published mention, all through the shared transport with the editor's own nonce.
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/'+name),'utf8');
const editorSource=read('vendor/rich-editor.js'),transport=read('transport.js');
const result=(data,status=200,success=true)=>({ok:status<400,status,json:async()=>({success,data})});
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const photo=()=>new File(['bytes'],'photo.jpg',{type:'image/jpeg'});
let handlers,editor,status;
// The profile card listens on the document: it is loaded once, and the transport is read when a card opens.
window.eval(read('vendor/mention-cards.js'));
beforeEach(()=>{
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'next-nonce',richNonce:'rich-nonce'};
  window.triplanRichEditorConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'rich-nonce'};
  window.fetch=jest.fn(async()=>result({}));window.eval(transport);
  document.body.innerHTML='<form><div data-wys-field data-rich-scope="destination" data-rich-record-id="42"><textarea data-wys-input hidden><p>Bonjour</p></textarea><div data-wys-editor contenteditable="true"><p>Bonjour @Sa</p></div></div></form>';
  delete window.TriplanRichEditor;delete window.tinymce;delete window.TriplanRichMedia;window.eval(editorSource);window.TriplanRichEditor.init();handlers={};
  const element=document.querySelector('[data-wys-editor]'),text=element.querySelector('p').firstChild,range=document.createRange();range.setStart(text,text.length);range.collapse(true);
  editor={getElement:()=>element,getBody:()=>element,on:(names,handler)=>names.split(' ').forEach(name=>handlers[name]=handler),addButton:jest.fn(),notificationManager:{open:jest.fn()},execCommand:jest.fn(),
    selection:{getRng:()=>range,getBookmark:jest.fn(()=>({})),moveToBookmark:jest.fn()},setProgressState:jest.fn(),focus:jest.fn(),undoManager:{transact:change=>change()},insertContent:jest.fn(),fire:jest.fn()};
  window.TriplanRichEditor.attach(editor);status=document.querySelector('.crm-rich-status');
});
afterEach(()=>{jest.useRealTimers();handlers.remove?.();window.TriplanRichEditor.destroy();window.TriplanMentionCards.destroy();});
async function upload(){handlers.drop({dataTransfer:{files:[photo()]},preventDefault:jest.fn(),stopImmediatePropagation:jest.fn()});await flush();}
test('an image upload posts the file with the editor nonce, then inserts the image',async()=>{
  window.fetch.mockResolvedValue(result({url:'/wp-content/uploads/photo.jpg',width:800,height:600}));await upload();
  const [url,options]=window.fetch.mock.calls[0];
  expect(new URL(url,location.href).href).toBe(new URL('/wp-admin/admin-ajax.php',location.href).href);expect(options).toMatchObject({method:'POST',credentials:'same-origin'});
  expect(['action','nonce','scope','record_id'].map(key=>options.body.get(key))).toEqual(['triplan_rich_image','rich-nonce','destination','42']);expect(options.body.get('image').name).toBe('photo.jpg');
  expect(editor.insertContent).toHaveBeenCalledWith('<img src="/wp-content/uploads/photo.jpg" alt="" width="640" height="480">');
});
test('a refused upload shows the server message, or the editor wording',async()=>{
  window.fetch.mockResolvedValueOnce(result({message:'Image refusée.'},400,false)).mockResolvedValueOnce(result({},500,false));
  await upload();expect(status.textContent).toBe('Image refusée.');await upload();expect(status.textContent).toBe('Opération impossible. Réessayez.');
  expect(editor.insertContent).not.toHaveBeenCalled();
});
test('a lost upload or an unreadable answer is said plainly',async()=>{
  window.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ok:true,status:200,json:async()=>{throw SyntaxError('HTML');}});
  await upload();expect(status.textContent).toBe('Connexion impossible. Réessayez.');await upload();expect(status.textContent).toBe('Réponse invalide ou session expirée. Rechargez la page.');
});
test('an upload still waiting after 60 s is abandoned as expired',async()=>{
  jest.useFakeTimers();window.fetch.mockImplementation((url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('Timeout'),{name:'AbortError'})))));
  await upload();jest.advanceTimersByTime(59999);await flush();expect(status.textContent).toBe('Ajout de l’image…');jest.advanceTimersByTime(2);await flush();
  expect(status.textContent).toBe('L’ajout a expiré. Réessayez.');expect(window.fetch).toHaveBeenCalledTimes(1);
});
test('typing @ reads the member list once with the editor nonce',async()=>{
  window.fetch.mockResolvedValue(result({members:[{id:7,name:'Sara',role:'Commercial'},{id:8,name:'Amine',role:'Organisation'}]}));
  handlers.keyup({key:'a'});await wait(150);await flush();
  const body=window.fetch.mock.calls[0][1].body;expect([body.get('action'),body.get('nonce')]).toEqual(['triplan_rich_members','rich-nonce']);
  expect(document.querySelector('.crm-rich-mentions').textContent).toContain('Sara');
  handlers.keyup({key:'r'});await wait(150);await flush();expect(window.fetch).toHaveBeenCalledTimes(1);
});
test('a member list that cannot be read keeps the editor wording',async()=>{
  window.fetch.mockRejectedValue(new TypeError('Failed to fetch'));handlers.keyup({key:'a'});await wait(150);await flush();
  expect(document.querySelector('.crm-rich-mentions').textContent).toBe('Liste indisponible. Retapez @ pour réessayer.');
});
describe('profile card of a published mention',()=>{
  const open=async(id='7')=>{document.body.innerHTML=`<p><span class="crm-mention" data-mention-id="${id}">@Sara</span></p>`;window.TriplanMentionCards.init();document.querySelector('[data-mention-id]').focus();await flush();return document.querySelector('.crm-mention-card');};
  test('reads the profile with the editor nonce',async()=>{
    window.fetch.mockResolvedValue(result({id:7,name:'Sara',roles:['Commercial'],status_label:'Team',phone:''}));const card=await open();
    const body=window.fetch.mock.calls[0][1].body;expect(['action','nonce','user_id'].map(key=>body.get(key))).toEqual(['triplan_rich_profile','rich-nonce','7']);
    expect(card.textContent).toContain('Sara');
  });
  test('a refusal shows the server message, or the card wording',async()=>{
    window.fetch.mockResolvedValueOnce(result({message:'Profil privé.'},403,false));expect((await open('7')).textContent).toBe('Profil privé.');window.TriplanMentionCards.close();
    window.fetch.mockResolvedValueOnce(result({},403,false));expect((await open('8')).textContent).toBe('Profil indisponible.');
  });
  test('a lost answer is said plainly',async()=>{
    window.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));expect((await open('9')).textContent).toBe('Connexion impossible. Réessayez.');
  });
});
