/* One compact action treatment for record sections; values and choices remain readable. */
(() => {
  const icons={trip:'arrow-up-right-from-square','edit-additional':'pen', 'edit-contact-identity':'pen', 'add-resource':'plus','grant-points':'plus','unlock-reward':'gift','publish-comment':'paper-plane',transaction:'plus',refund:'arrow-rotate-left','clear-comment':'xmark'};
  function enhance(root){
    root.querySelectorAll('.card-heading button,.edition-destination-link,.payment-buttons button,.comment-actions button,.destination-repeater > .text-button,.destination-program > .text-button,.destination-day > .text-button,[data-dest-add],[data-dest-media],[data-dest-clear],[data-dest-form-save],[data-dest-form-cancel],[data-comment-reply]').forEach(button=>{
      if(button.hasAttribute('data-section-action')||button.matches('[data-workspace-collapse],[data-workspace-expand]')||button.closest('.crm-segments'))return;
      const label=button.getAttribute('aria-label')||button.textContent.replace(/[\uf000-\uf8ff]/g,'').trim();
      if(!label)return;button.dataset.sectionAction='';button.setAttribute('aria-label',label);button.title=label;
      let icon=button.querySelector('i');if(!icon){icon=document.createElement('i');icon.className='fa-solid fa-'+(button.hasAttribute('data-dest-media')?'image':button.hasAttribute('data-dest-clear')?'trash-can':button.hasAttribute('data-comment-reply')?'reply':button.hasAttribute('data-dest-form-save')?'check':button.hasAttribute('data-dest-form-cancel')?'xmark':icons[button.dataset.action]||'plus');icon.setAttribute('aria-hidden','true');}
      button.replaceChildren(icon);button.classList.add('section-action','icon-button');button.classList.remove('text-button');
    });
  }
  window.PrototypeRecordActions={enhance};
})();
