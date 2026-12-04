/* Activity section editors (#643): the classic activity form, one record section at a time. Programme and lists reuse the destination editor. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const button=(action,label,glyph)=>'<button type="button" class="icon-button" data-activity-action="'+action+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(glyph)+'</button>';
  const input=(name,label,value,{type='text',required=false,max=500,placeholder='',wrap=''}={})=>'<label class="field" '+wrap+'>'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value??'')+'"'+(required?' required':'')+(type==='number'?' min="0" max="999999999" step="0.01" inputmode="decimal"':' maxlength="'+max+'"')+(placeholder?' placeholder="'+esc(placeholder)+'"':'')+'></label>';
  const area=(name,label,value,max)=>'<label class="field">'+esc(label)+'<textarea name="'+name+'" rows="3" maxlength="'+max+'">'+esc(value??'')+'</textarea></label>';
  const rich=(name,label,value,images=true)=>'<div class="destination-edit-rich" data-activity-rich="'+name+'"><label>'+esc(label)+'</label><div data-wys-field '+(images?'':'data-rich-images="false" ')+'data-rich-mentions="false"><textarea hidden data-wys-input name="'+name+'">'+esc(value)+'</textarea><div data-wys-editor contenteditable="true" role="textbox" aria-multiline="true" aria-label="'+esc(label)+'">'+window.PrototypeActivities.rich(value)+'</div></div></div>';
  const getRich=node=>window.TriplanRichEditor?.getContent(node.querySelector('[data-wys-editor]'))??node.querySelector('[data-wys-input]')?.value??'';
  const amount=value=>value===''?null:Number(value);
  const modes=[['per_person','Par personne','Le prix de l’option choisie est multiplié par le nombre de participants.'],['forfait','Forfait (prix fixe)','Un prix fixe pour la réservation, sans compteur de participants. Un seul contact remplit le formulaire.'],['custom_unit','Unité personnalisée','Le prix est multiplié par le nombre d’unités (véhicules, tentes, vols…).']];
  const choiceLabels={departures:['Villes','Choisissez au moins une ville.'],types:['Types d’activité','Choisissez au moins un type d’activité.']};
  const lists={highlights:'Points forts',included:'Inclus',excluded:'Exclus'};
  const rowTools=kind=>'<span class="destination-row-actions">'+button('up','Monter '+kind,'arrow-up')+button('down','Descendre '+kind,'arrow-down')+button('duplicate','Dupliquer '+kind,'clone')+button('remove','Supprimer '+kind,'trash-can')+'</span>';
  function create(section,record,options={}){
    const root=document.createElement('div');root.className='destination-author activity-author';root.dataset.authorSection=section;
    let busy=false,dead=false,picker=null,nested=null;
    const images={imageId:record.image||null,popularImageId:record.popularImage||null};
    const changed=()=>options.changed?.();
    const enhance=()=>{window.PrototypeControls?.enhance(root);window.TriplanRichEditor?.init(root);};
    const check=(key,value,checked)=>'<label class="activity-check"><input class="crm-checkbox" type="checkbox" name="'+key+'" value="'+esc(value)+'"'+(checked?' checked':'')+'>'+esc(value)+'</label>';
    function choiceGroup(key){
      const selected=(record[key]||[]).map(String),values=[...new Set([...(record.choices?.[key]||[]),...selected])];
      return '<fieldset class="activity-choice-group" data-activity-choices="'+key+'"><legend>'+choiceLabels[key][0]+'</legend><div class="activity-choice-list">'+values.map(value=>check(key,value,selected.includes(value))).join('')+'</div><div class="activity-choice-add"><label class="field"><span class="sr-only">Autre valeur : '+choiceLabels[key][0].toLowerCase()+'</span><input data-choice-new maxlength="100" placeholder="Autre…"></label><button type="button" class="button soft" data-activity-action="add-choice">'+icon('plus')+' Ajouter</button></div></fieldset>';
    }
    const imageField=(key,label)=>'<div class="activity-image-field" data-activity-image="'+key+'"><span class="activity-image-label">'+esc(label)+'</span><div class="activity-image-preview" data-image-preview></div><span class="activity-image-actions"><button type="button" class="button soft" data-activity-action="pick-image">'+icon('image')+' Choisir</button><button type="button" class="text-button" data-activity-action="clear-image">Retirer</button></span></div>';
    function paintImage(key){
      const node=root.querySelector('[data-activity-image="'+key+'"]'),image=images[key],preview=node.querySelector('[data-image-preview]');preview.replaceChildren();
      if(image?.url){const img=document.createElement('img');img.src=image.url;img.alt='';img.loading='lazy';preview.append(img);}else preview.innerHTML='<span class="destination-empty">Aucune image</span>';
      node.querySelector('[data-activity-action="clear-image"]').hidden=!image;
    }
    function syncChoices(){root.querySelectorAll('[data-activity-choices]').forEach(group=>{const boxes=[...group.querySelectorAll('input[type=checkbox]')],first=boxes[0];if(first)first.setCustomValidity(boxes.some(box=>box.checked)?'':choiceLabels[group.dataset.activityChoices][1]);});}
    function syncMode(){const unit=root.querySelector('[data-unit-field]');if(unit)unit.hidden=root.querySelector('[name=pricingMode]:checked')?.value!=='custom_unit';}
    function optionRow(row={title:'',description:'',price:null}){
      const node=document.createElement('div');node.className='activity-edit-row';node.dataset.activityRow='options';
      node.innerHTML='<div class="activity-row-head"><strong data-row-index></strong>'+rowTools('cette option')+'</div><div class="field-grid" data-resize-group>'+input('option_title','Titre',row.title,{required:true,max:200})+input('option_price','Prix (MAD)',row.price??'',{type:'number',required:true})+'</div>'+rich('option_description','Description',row.description||'',false);
      return node;
    }
    function faqRow(row={question:'',answer:''}){
      const node=document.createElement('div');node.className='activity-edit-row';node.dataset.activityRow='faq';
      node.innerHTML='<div class="activity-row-head"><strong data-row-index></strong>'+rowTools('cette question')+'</div>'+input('question','Question',row.question)+area('answer','Réponse',row.answer,5000);
      return node;
    }
    const readOption=node=>({title:node.querySelector('[name=option_title]').value,description:getRich(node.querySelector('[data-activity-rich]')),price:amount(node.querySelector('[name=option_price]').value)});
    const readFaq=node=>({question:node.querySelector('[name=question]').value,answer:node.querySelector('[name=answer]').value});
    const rows=()=>[...root.querySelectorAll('[data-activity-row]')];
    function renumber(){rows().forEach((node,index)=>{node.querySelector('[data-row-index]').textContent=(node.dataset.activityRow==='options'?'Option ':'Question ')+(index+1);});}
    const add=label=>'<button type="button" class="button soft" data-activity-action="add-row">'+icon('plus')+' '+label+'</button>';
    if(section==='identity'){
      root.innerHTML='<div class="field-grid" data-resize-group>'+input('name','Titre',record.name,{required:true})+input('shortTitle','Titre court',record.shortTitle,{required:true})+input('location','Localisation',record.location,{required:true})+input('duration','Durée',record.duration,{required:true})+input('time','Horaire',record.time,{required:true})+input('popularTitle','Titre « populaire »',record.popularTitle)+'</div>'+choiceGroup('departures')+choiceGroup('types')+'<div class="activity-image-fields">'+imageField('imageId','Image principale')+imageField('popularImageId','Affiche « Activité populaire »')+'</div>';
      paintImage('imageId');paintImage('popularImageId');syncChoices();
    }else if(section==='offer'){
      root.innerHTML='<fieldset class="activity-pricing-modes"><legend>Mode de prix</legend>'+modes.map(([value,label,detail])=>'<label class="activity-mode-option"><input type="radio" name="pricingMode" value="'+value+'"'+(record.pricingMode===value?' checked':'')+'><span><strong>'+label+'</strong><small>'+detail+'</small></span></label>').join('')+'</fieldset><div class="field-grid" data-resize-group>'+input('unitLabel','Unité',record.unitLabel,{max:100,placeholder:'ex : véhicule, tente, vol',wrap:'data-unit-field'})+input('price','Prix par défaut (MAD)',record.price??'',{type:'number',required:true})+input('per','Vendu par',record.per)+'</div><label class="activity-check"><input class="crm-checkbox" type="checkbox" name="multiActivated"'+(record.multiActivated?' checked':'')+'>Réservations multiples acceptées</label>';
      syncMode();
    }else if(section==='options'){
      root.innerHTML='<div class="activity-edit-rows" data-activity-rows></div>'+add('Ajouter une option');
      for(const row of record.options||[])root.firstElementChild.append(optionRow(row));renumber();
    }else if(section==='faq'){
      root.innerHTML='<div class="activity-edit-rows" data-activity-rows></div>'+add('Ajouter une question');
      for(const row of record.qna||[])root.firstElementChild.append(faqRow(row));renumber();
    }else if(section==='content'){
      root.innerHTML=rich('description','Description',record.description||'')+'<div data-activity-lists></div>';
    }else if(section==='seo'){
      const seo=record.seo||{};
      root.innerHTML='<p class="field-hint">Un champ vide reprend la valeur par défaut du site.</p><div class="field-grid" data-resize-group>'+input('seoTitle','Titre SEO',seo.title)+input('seoCanonical','URL canonique',seo.canonical,{type:'url',max:2000,placeholder:'https://…'})+'</div>'+area('seoDescription','Méta description',seo.description,1000)+'<div class="activity-seo-image">'+input('seoImage','Image de partage',seo.ogImage,{type:'url',max:2000,placeholder:'https://…'})+'<button type="button" class="button soft" data-activity-action="pick-seo-image">'+icon('image')+' Médiathèque</button></div><label class="activity-check"><input class="crm-checkbox" type="checkbox" name="seoNoindex"'+(seo.noindex?' checked':'')+'>Exclure des moteurs de recherche (noindex)</label>';
    }
    if(section==='program'||section==='content'){
      if(!window.TriplanDestinationEditor?.create)throw Error('Éditeur indisponible. Rechargez la page.');
      nested=window.TriplanDestinationEditor.create(section==='program'?'program':'lists',record,{...options,scope:'activity',lists});
      if(section==='program')root.append(nested.root);else root.querySelector('[data-activity-lists]').append(nested.root);
    }
    const field=name=>root.querySelector('[name="'+name+'"]');
    function values(){
      if(section==='identity')return {...Object.fromEntries(['name','shortTitle','location','duration','time','popularTitle'].map(name=>[name,field(name).value])),
        departures:[...root.querySelectorAll('[name=departures]:checked')].map(box=>box.value),types:[...root.querySelectorAll('[name=types]:checked')].map(box=>box.value),
        imageId:Number(images.imageId?.id||0),popularImageId:Number(images.popularImageId?.id||0)};
      if(section==='offer')return {pricingMode:root.querySelector('[name=pricingMode]:checked')?.value||'per_person',unitLabel:field('unitLabel').value,price:amount(field('price').value),per:field('per').value,multiActivated:field('multiActivated').checked};
      if(section==='options')return {options:rows().map(readOption)};
      if(section==='faq')return {qna:rows().map(readFaq)};
      if(section==='content')return {description:getRich(root.querySelector('[data-activity-rich="description"]')),...nested.values()};
      if(section==='program')return nested.values();
      if(section==='seo')return {seoTitle:field('seoTitle').value,seoDescription:field('seoDescription').value,seoImage:field('seoImage').value,seoCanonical:field('seoCanonical').value,seoNoindex:field('seoNoindex').checked};
      return {};
    }
    async function pick(selected,control){
      if(!window.CrmMediaLibrary?.pick)throw Error('La médiathèque est indisponible. Réessayez.');
      busy=true;options.busy?.();picker=window.CrmMediaLibrary.pick({multiple:false,selectedIds:selected?[selected]:[],recordId:record.id,scope:'activity',anchor:control});
      const chosen=await picker;picker=null;return dead?null:chosen?.[0]||null;
    }
    root.addEventListener('change',event=>{if(event.target.name==='pricingMode')syncMode();if(event.target.closest('[data-activity-choices]'))syncChoices();changed();});
    root.addEventListener('input',()=>changed());
    root.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('[data-choice-new]')){event.preventDefault();event.target.closest('[data-activity-choices]').querySelector('[data-activity-action="add-choice"]').click();}});
    root.addEventListener('click',async event=>{
      const control=event.target.closest('[data-activity-action]');if(!control||control.disabled||root.closest('[inert]'))return;event.preventDefault();event.stopPropagation();
      const action=control.dataset.activityAction,row=control.closest('[data-activity-row]');
      try{
        if(action==='add-choice'){
          const group=control.closest('[data-activity-choices]'),entry=group.querySelector('[data-choice-new]'),value=entry.value.replace(/\s+/g,' ').trim();if(!value)return;
          const existing=[...group.querySelectorAll('input[type=checkbox]')].find(box=>box.value===value);
          if(existing)existing.checked=true;else group.querySelector('.activity-choice-list').insertAdjacentHTML('beforeend',check(group.dataset.activityChoices,value,true));
          entry.value='';syncChoices();
        }else if(action==='pick-image'){
          const key=control.closest('[data-activity-image]').dataset.activityImage,image=await pick(images[key]?.id,control);if(!image)return;
          images[key]={id:Number(image.id),url:image.url};paintImage(key);
        }else if(action==='clear-image'){const key=control.closest('[data-activity-image]').dataset.activityImage;images[key]=null;paintImage(key);root.querySelector('[data-activity-image="'+key+'"] [data-activity-action="pick-image"]').focus();}
        else if(action==='pick-seo-image'){const image=await pick(0,control);if(!image)return;field('seoImage').value=image.url;}
        else if(action==='add-row'){const created=section==='options'?optionRow():faqRow();root.querySelector('[data-activity-rows]').append(created);renumber();enhance();created.querySelector('input')?.focus();}
        else if(action==='up'||action==='down'){
          const sibling=action==='up'?row.previousElementSibling:row.nextElementSibling;if(!sibling)return;
          if(action==='up')sibling.before(row);else sibling.after(row);renumber();control.focus();
        }else if(action==='duplicate'){const copy=section==='options'?optionRow(readOption(row)):faqRow(readFaq(row));row.after(copy);renumber();enhance();}
        else if(action==='remove'){
          if(options.confirm&&!await options.confirm('Supprimer cet élément ?','Il sera retiré après l’enregistrement de la section.'))return;
          const next=row.nextElementSibling||row.previousElementSibling;row.remove();renumber();(next?.querySelector('[data-activity-action="remove"]')||root.querySelector('[data-activity-action="add-row"]'))?.focus();
        }else return;
        changed();
      }catch(failure){options.error?.(failure.message);}finally{if(busy){busy=false;options.busy?.();}}
    });
    enhance();
    return {root,values,busy:()=>busy||!!nested?.busy?.(),destroy(){dead=true;picker?.remove?.();nested?.destroy();}};
  }
  window.TriplanActivityEditor={create};
})();
