/* The production adapter owns editing. This bridge owns only local fixture storage/media. */
(() => {
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  window.triplanRichEditorConfig={tinyBase:'assets/tinymce',ajaxUrl:window.TriplanNextConfig?.ajaxUrl,nonce:window.TriplanNextConfig?.richNonce||''};
  const allowed=new Set('P BR STRONG B EM I U S SPAN A UL OL LI BLOCKQUOTE H1 H2 H3 H4 IMG'.split(' '));
  function clean(html){
    const source=document.createElement('template');source.innerHTML=String(html||'');
    const walk=node=>{
      for(const child of [...node.childNodes]){
        if(child.nodeType===3)continue;
        if(child.nodeType!==1){child.remove();continue;}
        if(['SCRIPT','STYLE','IFRAME','OBJECT','SVG','MATH','TEMPLATE'].includes(child.tagName)){child.remove();continue;}
        walk(child);
        if(!allowed.has(child.tagName)){child.replaceWith(...child.childNodes);continue;}
        const style=child.style, safeStyle={};
        for(const property of ['color','background-color','font-size','text-align','text-decoration','font-weight','font-style','padding-left']){
          const value=style.getPropertyValue(property);
          if(value&&!/url|expression|var\(/i.test(value)&&value.length<65)safeStyle[property]=value;
        }
        const href=child.getAttribute('href'),src=child.getAttribute('src'),alt=child.getAttribute('alt'),mention=child.getAttribute('data-mention-id'),label=child.getAttribute('data-mention-label');
        for(const attr of [...child.attributes])child.removeAttribute(attr.name);
        Object.entries(safeStyle).forEach(([key,value])=>child.style.setProperty(key,value));
        if(child.tagName==='A'&&/^(https?:\/\/|mailto:|tel:)/i.test(href||'')){child.setAttribute('href',href);child.setAttribute('target','_blank');child.setAttribute('rel','noopener noreferrer');}
        if(child.tagName==='IMG'){
          if(!/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(src||'')){child.remove();continue;}
          child.setAttribute('src',src);child.setAttribute('alt',alt||'');
        }
        if(child.tagName==='SPAN'&&/^\d+$/.test(mention||'')){child.className='crm-mention';child.dataset.mentionId=mention;child.dataset.mentionLabel=label||'';}
      }
    };walk(source.content);return source.innerHTML;
  }
  function text(html){const node=document.createElement('template');node.innerHTML=clean(html);return node.content.textContent.trim();}
  function composer(html='',{name='commentDraft',scope='lead',readonly=false,label=t('Commentaire interne')}={}){
    return `<div class="prototype-rich" data-comment-composer data-comment-editing="${html?'true':'false'}"><div data-wys-field data-rich-scope="${scope}"><textarea hidden data-wys-input data-rich-value name="${name}" ${name==='commentDraft'?'data-comment-draft':''} ${readonly?'disabled':''}>${esc(clean(html))}</textarea><div data-wys-editor contenteditable="${!readonly}" role="textbox" aria-multiline="true" aria-label="${esc(label)}" data-placeholder="${esc(label)}…">${clean(html)}</div></div><span class="rich-error" role="status"></span></div>`;
  }
  function read(root){const surface=root.querySelector('[data-wys-editor]');return clean(window.TriplanRichEditor?.getContent(surface)??surface?.innerHTML??'');}
  document.addEventListener('focusin',event=>{const root=event.target.closest('[data-comment-composer]');if(root&&event.target.closest('[contenteditable=true]')){root.dataset.commentEditing='true';window.TriplanRichEditor?.init(root);}});
  // Local media chooser: nothing is uploaded or sent to WordPress.
  window.TriplanRichMedia={open({onSelect,onClose}){
    const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/gif,image/webp';input.hidden=true;document.body.append(input);
    const remove=()=>input.remove();input.addEventListener('cancel',()=>{remove();onClose?.();});
    input.addEventListener('change',async()=>{
      const file=input.files?.[0];remove();
      if(!file||file.size>512000||!/^image\/(png|jpeg|gif|webp)$/.test(file.type)){document.dispatchEvent(new CustomEvent('prototype:notice',{detail:t('Choisissez une image de 500 Ko maximum pour cet exemple local.')}));onClose?.();return;}
      const reader=new FileReader();reader.onload=()=>{const image=new Image();image.onload=()=>{onSelect({url:reader.result,width:image.width,height:image.height,alt:file.name});onClose?.();};image.src=reader.result;};reader.readAsDataURL(file);
    });input.click();return {remove};
  }};
  window.PrototypeRich={clean,text,composer,read,display:comment=>comment.html?clean(comment.html):`<p>${esc(typeof comment==='string'?comment:comment.text)}</p>`};
})();
