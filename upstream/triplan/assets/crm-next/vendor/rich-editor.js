/* Shared CRM rich text. Uses the open-source TinyMCE bundled with WordPress. */
(() => {
  'use strict';
  const {t} = window.CrmNextI18n;
  if (window.TriplanRichEditor?.registerPlugin) { window.TriplanRichEditor.registerPlugin(); return; }
  const selector = '[data-booking-terms-editor], [data-wys-field], [data-email-editor]';
  const states = new Map();
  let sequence = 0, enginePromise, memberPromise, membersAt = 0, observer, translations = {};
  const config = () => window.triplanRichEditorConfig || {};
  const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const imagesAllowed = surface => !surface.closest('[data-rich-images="false"]');
  const mentionsAllowed = surface => !surface.closest('[data-rich-mentions="false"]');
  const own = (root, query) => [...root.querySelectorAll(query)].find(node => node.closest(selector) === root);
  function locked(surface, input) {
    return surface.getAttribute('contenteditable') === 'false' || Boolean(surface.disabled || surface.readOnly || input?.disabled || input?.readOnly || surface.closest('fieldset[disabled], [inert]'));
  }
  async function request(action, values = {}, file) {
    const body = new FormData(); body.append('action', action); body.append('nonce', config().nonce || '');
    Object.entries(values).forEach(([key, value]) => body.append(key, String(value)));
    if (file) body.append('image', file, file.name);
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(config().ajaxUrl, {method:'POST', credentials:'same-origin', body, signal:controller.signal});
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.data?.message || t('Opération impossible. Réessayez.'));
      return result.data;
    } finally { clearTimeout(timer); }
  }
  function members() {
    if (!memberPromise || Date.now() - membersAt > 300000) {
      membersAt = Date.now();
      memberPromise = request('triplan_rich_members').then(data => data.members).catch(error => {memberPromise = null; throw error;});
    }
    return memberPromise;
  }
  function context(surface) {
    const record = surface.closest('[data-history-object-id]');
    const richRecordId = surface.closest('[data-rich-record-id]')?.dataset.richRecordId;
    let scope = surface.closest('[data-rich-scope]')?.dataset.richScope;
    const comments = surface.closest('[data-business-comments]');
    if (comments) return {scope:scope || 'business', record_id:comments.dataset.commentObjectId || record?.dataset.historyObjectId || 0};
    if (surface.closest('[data-prestataire-panel]')) scope = 'prestataire';
    if (surface.closest('[data-crm-destination-editor]')) scope = 'destination';
    if (surface.closest('[data-email-editor]')) scope = 'email';
    if (!scope && record) scope = ({activite:'activity', destination:'destination', edition:'edition', prestataire:'prestataire'})[record.dataset.historyObjectType];
    return {scope:scope || config().nativeScope || '', record_id:richRecordId || record?.dataset.historyObjectId || surface.closest('[data-business-comments]')?.dataset.commentObjectId || surface.closest('.single_lead_container')?.__businessComments?.id || surface.closest('form')?.querySelector('[name="post_ID"]')?.value || 0};
  }
  function getContent(surface) {
    // TinyMCE exists from its setup callback but answers '' until init gives it a body; the surface holds the text until then.
    const editor = states.get(surface)?.editor;
    return (editor?.initialized ? editor.getContent() : null) ?? surface?.innerHTML ?? '';
  }
  function updatePlaceholder(state) {
    if(!state.surface.hasAttribute('data-placeholder'))return;
    const empty=!state.surface.textContent.replace(/[\s\u200b\ufeff]/g,'')&&!state.surface.querySelector('img,video,audio,iframe,table,hr');
    state.surface.dataset.richEmpty=String(empty);
  }
  function setContent(surface, html) {
    const state = states.get(surface);
    if (state?.editor) state.editor.setContent(html || ''); else if (surface) surface.innerHTML = html || '';
    if (state) {state.input.value = html || '';if(state.emailMode)state.emailBaseline=getContent(surface);updatePlaceholder(state);}
  }
  function sync(state, notify = false) {
    // Viewing or switching modes must not normalize an untouched email document.
    if (state.root.matches('[data-email-editor]') && state.surface.hidden) return;
    const content=getContent(state.surface);
    if (state.emailMode && content===state.emailBaseline) return;
    state.input.value = content.trim();if(state.emailMode)state.emailBaseline=content;updatePlaceholder(state);
    if (notify && !state.notifying) {
      state.notifying = true;
      state.surface.dispatchEvent(new Event('input', {bubbles:true}));
      state.notifying = false;
    }
  }
  function emailPrefs() {
    return typeof userPrefs!=='undefined' && userPrefs && typeof userPrefs==='object' ? userPrefs : window.userPrefs;
  }
  function setEmailMode(state, mode, persist=false) {
    mode=mode==='visual'?'visual':'code';
    if(state.emailMode===mode)return;
    if(state.editor?.__richUploading){state.status.textContent=t('Attendez la fin de l’ajout de l’image.');return;}
    if(mode==='code' && state.emailMode==='visual')sync(state);
    state.emailMode=mode;state.root.dataset.emailMode=mode;
    if(mode==='visual')setContent(state.surface,state.input.value);
    state.surface.hidden=mode!=='visual';state.input.hidden=mode!=='code';
    const label=mode==='code'?t('Passer en mode visuel'):t('Afficher le code HTML');
    state.modeToggle.setAttribute('aria-label',label);state.modeToggle.title=label;
    state.modeToggle.firstElementChild.className='fa-solid fa-'+(mode==='code'?'eye':'code');
    refresh(state);
    if(persist){
      const prefs=emailPrefs();
      if(prefs){prefs.emailEditorMode=mode;if(typeof updateUserPrefs==='function')updateUserPrefs();}
      (mode==='visual'?state.surface:state.input).focus();
    }
  }
  function registerPlugin() {
    if (!window.tinymce || window.tinymce.PluginManager.get('triplanrich')) return;
    window.tinymce.PluginManager.add('triplanrich', function (editor) {attach(editor);});
  }
  function engine() {
    if (window.tinymce) {registerPlugin(); return Promise.resolve(window.tinymce);}
    if (enginePromise) return enginePromise;
    enginePromise = new Promise((resolve, reject) => {
      if (!config().tinyBase) {reject(new Error(t('L’éditeur est indisponible. Rechargez la page.'))); return;}
      const script = document.createElement('script'); script.src = config().tinyScript || config().tinyBase + '/tinymce.min.js';
      script.onload = () => {registerPlugin(); resolve(window.tinymce);};
      script.onerror = () => {script.remove(); enginePromise = null; reject(new Error(t('Chargement de l’éditeur impossible. Réessayez.')));};
      document.head.append(script);
    });
    return enginePromise;
  }
  function settings(extra = {}) {
    return {cache_suffix:config().cacheSuffix || '', plugins:'lists link image textcolor colorpicker paste triplanrich',
      toolbar:false, toolbar1:'', toolbar2:'',
      menubar:false, branding:false, statusbar:false, browser_spellcheck:true,
      object_resizing:'img', fontsize_formats:'10px 12px 14px 16px 18px 20px 24px 32px 48px',
      block_formats:t('Paragraphe')+'=p;'+t('Titre 1')+'=h1;'+t('Titre 2')+'=h2;'+t('Titre 3')+'=h3;'+t('Titre 4')+'=h4',
      relative_urls:false, remove_script_host:false, convert_urls:false,
      paste_data_images:false, automatic_uploads:false, image_description:true, image_dimensions:true,
      extended_valid_elements:'span[class|style|data-mention-id|data-mention-label|contenteditable]',
      ...extra};
  }
  function translate(tiny) {
    // Core WP installs do not all ship a standalone French TinyMCE language file.
    translations = {'Undo':t('Annuler', null, 'historique'),'Redo':t('Rétablir'),'Bold':t('Gras'),'Italic':t('Italique'),'Underline':t('Souligner'),
      'Strikethrough':t('Barrer'),'Formats':t('Formats'),'Font Sizes':t('Taille'),'Paragraph':t('Paragraphe'),'Headings':t('Titres'),
      'Bullet list':t('Liste à puces'),'Numbered list':t('Liste numérotée'),'Align left':t('Aligner à gauche'),'Align center':t('Centrer'),
      'Align right':t('Aligner à droite'),'Justify':t('Justifier'),'Decrease indent':t('Réduire le retrait'),'Increase indent':t('Augmenter le retrait'),
      'Blockquote':t('Citation'),'Text color':t('Couleur du texte'),'Background color':t('Surlignage'),'Remove formatting':t('Effacer la mise en forme'),'Clear formatting':t('Effacer la mise en forme'),
      'Insert/edit link':t('Ajouter / modifier un lien'),'Remove link':t('Retirer le lien'),'Insert link':t('Ajouter un lien'),
      'Text to display':t('Texte à afficher'),'Title':t('Titre'),'Target':t('Ouvrir dans'),'None':t('Même onglet'),'New window':t('Nouvel onglet'),
      'Insert/edit image':t('Ajouter / modifier une image'),'Source':t('Adresse de l’image'),'Image description':t('Texte alternatif'),
      'Dimensions':t('Dimensions'),'Constrain proportions':t('Conserver les proportions'),'Ok':t('Valider'),'Cancel':t('Annuler'),
      'Close':t('Fermer'),'Custom color':t('Couleur personnalisée'),'No color':t('Sans couleur'),'Color':t('Couleur')};
    tiny.addI18n('fr_FR', translations);
  }
  async function start(state, focus = false) {
    if (state.startPromise) return state.startPromise;
    if (state.editor) {if (focus) state.editor.focus(); return state.editor;}
    if (!state.surface.isConnected || locked(state.surface, state.input)) return null;
    state.status.textContent = t('Chargement de l’éditeur…');
    state.startPromise = (async () => {
      try {
        const tiny = await engine();
        if (!state.surface.isConnected || locked(state.surface, state.input)) return null;
        translate(tiny);
        const id = ++sequence;
        if (!state.surface.id || document.getElementById(state.surface.id) !== state.surface) state.surface.id = 'crm-rich-surface-' + id;
        const editors = await tiny.init(settings({target:state.surface, inline:true, theme:'modern', skin:'lightgray',
          add_form_submit_trigger:false, submit_patch:false, hidden_input:false,
          language:'fr_FR', language_url:'',
          setup(editor) {
            state.editor = editor;
            editor.on('init', () => {state.status.textContent = '';if(state.emailMode)state.emailBaseline=editor.getContent(); if (focus && !state.surface.hidden && state.surface.closest('[data-comment-composer]')?.dataset.commentEditing !== 'false') editor.focus();updatePlaceholder(state);updateToolbar(state);});
            editor.on('NodeChange SelectionChange', () => updateToolbar(state));
            editor.on('input change undo redo ObjectResized', () => {sync(state, true);updateToolbar(state);});
            editor.on('remove', () => {state.editor = null;});
          }}));
        if (!state.surface.isConnected) editors?.forEach(editor => editor.remove());
        return state.editor;
      } catch (error) {state.status.textContent = error.message; return null;}
      finally {state.startPromise = null;}
    })();
    return state.startPromise;
  }
  function updateToolbar(state) {
    const editor = state.editor;
    if (!editor?.initialized) return;
    state.toolbar.querySelectorAll('[data-rich-command]').forEach(button => {
      const command = button.dataset.richCommand;
      if (button.hasAttribute('aria-pressed')) button.setAttribute('aria-pressed', String(Boolean(editor.queryCommandState(command))));
    });
  }
  function createToolbar(state) {
    const toolbar=state.toolbar;
    toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label',t('Mise en forme'));
    const basic=document.createElement('div');basic.className='crm-rich-basic';
    const advanced=document.createElement('div');advanced.className='crm-rich-advanced';advanced.id='crm-rich-more-'+(++sequence);advanced.hidden=true;
    const command = async (name,value) => {
      const selection=window.getSelection();
      const range=selection?.rangeCount && state.surface.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
      const editor=await start(state);
      if (!editor || locked(state.surface,state.input)) return;
      editor.focus();if(range && !state.native) {try{editor.selection.setRng(range);}catch(_error){/* Content may have normalized on activation. */}}
      editor.execCommand(name,false,value);editor.fire('change');updateToolbar(state);
    };
    const group=(row,label)=>{const node=document.createElement('div');node.className='crm-rich-group';node.setAttribute('role','group');node.setAttribute('aria-label',label);row.append(node);return node;};
    const button=(parent,label,icon,action,toggle=false)=>{
      const node=document.createElement('button');node.type='button';node.className='crm-rich-button';node.setAttribute('aria-label',label);node.title=label;
      node.innerHTML='<i class="fa-solid fa-'+icon+'" aria-hidden="true"></i>';
      if(typeof action==='string'){node.dataset.richCommand=action;if(toggle)node.setAttribute('aria-pressed','false');node.addEventListener('click',()=>command(action));}
      else node.addEventListener('click',action);
      node.addEventListener('mousedown',e=>e.preventDefault());parent.append(node);return node;
    };
    const emphasis=group(basic,t('Style du texte'));
    button(emphasis,t('Gras'),'bold','Bold',true);button(emphasis,t('Italique'),'italic','Italic',true);button(emphasis,t('Souligner'),'underline','Underline',true);
    const lists=group(basic,t('Listes'));button(lists,t('Liste à puces'),'list-ul','InsertUnorderedList',true);button(lists,t('Liste numérotée'),'list-ol','InsertOrderedList',true);
    const insert=group(basic,t('Insérer'));button(insert,t('Ajouter / modifier un lien'),'link','mceLink');
    if(imagesAllowed(state.surface)){
    const media=button(insert,t('Média'),'image',async()=>{const editor=await start(state);editor?.__openRichMedia?.();});
    media.classList.add('crm-rich-button--label');media.insertAdjacentHTML('beforeend','<span>'+t('Média')+'</span>');
    }
    const history=group(basic,t('Historique'));button(history,t('Annuler', null, 'historique'),'rotate-left','Undo');button(history,t('Rétablir'),'rotate-right','Redo');
    const more=button(basic,t('Plus de mise en forme'),'sliders',()=>{advanced.hidden=!advanced.hidden;more.setAttribute('aria-expanded',String(!advanced.hidden));});
    more.classList.add('crm-rich-more');more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls',advanced.id);
    const typography=group(advanced,t('Police et taille'));
    const select=(label,items,name)=>{const field=document.createElement('label');field.className='crm-rich-select';const caption=document.createElement('span');caption.textContent=label;const input=document.createElement('select');input.setAttribute('aria-label',label);items.forEach(([value,text])=>{const option=document.createElement('option');option.value=value;option.textContent=text;input.append(option);});input.addEventListener('change',()=>command(name,input.value));field.append(caption,input);typography.append(field);};
    select(t('Format'),[['p',t('Paragraphe')],['h1',t('Titre 1')],['h2',t('Titre 2')],['h3',t('Titre 3')],['blockquote',t('Citation')]],'FormatBlock');
    select(t('Taille'),[['14px','14 px'],['10px','10 px'],['12px','12 px'],['16px','16 px'],['18px','18 px'],['20px','20 px'],['24px','24 px'],['32px','32 px'],['48px','48 px']],'FontSize');
    const colors=group(advanced,t('Couleurs'));
    [[t('Couleur du texte'),'ForeColor','#29405f'],[t('Surlignage'),'HiliteColor','#fff1a8']].forEach(([label,name,value])=>{const field=document.createElement('label');field.className='crm-rich-color';field.title=label;const input=document.createElement('input');input.type='color';input.value=value;input.setAttribute('aria-label',label);input.addEventListener('input',()=>command(name,input.value));const text=document.createElement('span');text.textContent=label;field.append(input,text);colors.append(field);});
    const align=group(advanced,t('Alignement'));[[t('Aligner à gauche'),'align-left','JustifyLeft'],[t('Centrer'),'align-center','JustifyCenter'],[t('Aligner à droite'),'align-right','JustifyRight']].forEach(args=>button(align,...args,true));
    const tools=group(advanced,t('Autres options'));[[t('Barrer'),'strikethrough','Strikethrough'],[t('Réduire le retrait'),'outdent','Outdent'],[t('Augmenter le retrait'),'indent','Indent'],[t('Retirer le lien'),'link-slash','Unlink'],[t('Effacer la mise en forme'),'eraser','RemoveFormat']].forEach(args=>button(tools,...args));
    toolbar.append(basic,advanced);
    state.visualTools=[emphasis,lists,insert,history,more];state.advanced=advanced;state.more=more;
  }
  function mount(root) {
    const surface = own(root, '[data-booking-terms-surface], [data-wys-editor], [data-email-editor-visual]');
    const input = own(root, '[data-booking-terms-input], [data-wys-input], [data-email-editor-source]');
    if (!surface || !input || states.has(surface) || !surface.hasAttribute('contenteditable') || root.closest('.acf-clone, [data-revision-copy], .crm-revisions')) return;
    root.querySelectorAll('[data-rich-ui]').forEach(node => {if(node.closest(selector) === root) node.remove();});
    root.classList.add('crm-rich-field');
    const toolbar = document.createElement('div'); toolbar.className = 'crm-rich-toolbar'; toolbar.dataset.richUi = '';
    const status = document.createElement('span'); status.className = 'crm-rich-status'; status.setAttribute('role', 'status');status.dataset.richUi='';
    const help = document.createElement('small'); help.className = 'crm-rich-help'; help.textContent = [mentionsAllowed(surface)?t('@ pour mentionner un membre'):'',imagesAllowed(surface)?t('Double-cliquez sur une image pour ses réglages'):''].filter(Boolean).join(' · ');help.hidden=!help.textContent;
    help.dataset.richUi = '';(root.matches('[data-email-editor]')?input:surface).before(toolbar);surface.after(help,status);
    const state = {root, surface, input, toolbar, status, help, editor:null}; states.set(surface, state);createToolbar(state);
    if(surface.closest('[data-comment-composer]'))surface.dataset.placeholder=mentionsAllowed(surface)?t('Écrire un commentaire… @ pour mentionner un membre'):t('Écrire un commentaire…');
    if(surface.dataset.placeholder)surface.setAttribute('aria-placeholder',surface.dataset.placeholder);
    surface.classList.add('crm-rich-surface'); surface.setAttribute('role', 'textbox'); surface.setAttribute('aria-multiline', 'true');
    if (!surface.getAttribute('aria-label')) surface.setAttribute('aria-label', root.querySelector('label, span')?.textContent.trim() || t('Texte enrichi'));
    root.querySelectorAll('.tp-booking-terms-editor__toolbar, .crm-presta-editor-tools, .crm-destination-editor__wys-toolbar, .crm-email-format-toolbar').forEach(node => node.hidden = true);
    if (root.matches('[data-email-editor]')) {
      const footer=document.createElement('div');footer.className='crm-rich-footer';footer.dataset.richUi='';
      const toggle=document.createElement('button');toggle.type='button';toggle.className='crm-rich-button';toggle.dataset.emailEditorToggle='';
      toggle.innerHTML='<i class="fa-solid" aria-hidden="true"></i>';
      toggle.addEventListener('click',()=>{if(!locked(surface,input))setEmailMode(state,state.emailMode==='code'?'visual':'code',true);});
      surface.after(footer);footer.append(help,toggle);state.footer=footer;state.modeToggle=toggle;
      surface.innerHTML=input.value;
      setEmailMode(state,emailPrefs()?.emailEditorMode);
      state.emailBaseline=getContent(surface);
    } else sync(state);
    surface.addEventListener('focus', () => start(state, true));
    surface.addEventListener('input', () => {if (!state.notifying) sync(state);});
    input.addEventListener('change', () => setContent(surface, input.value));
    const form = root.closest('form');
    state.submit = () => sync(state); form?.addEventListener('submit', state.submit, true);
    state.form = form;
    state.guard = event => {
      if (state.editor?.__richUploading) {event.preventDefault(); event.stopImmediatePropagation(); status.textContent = t('Attendez la fin de l’ajout de l’image.');}
    };
    form?.addEventListener('submit', state.guard, true);
    state.clickGuard = event => {if(event.target.closest('[data-record-save], [data-record-save-close], [data-comment-send], [data-business-submit]')) state.guard(event);};
    root.closest('form')?.addEventListener('click', state.clickGuard, true);
    refresh(state);
  }
  function refresh(state) {
    const disabled = locked(state.surface, state.input);
    state.toolbar.querySelectorAll('button,input,select').forEach(control=>{if(control.disabled!==disabled)control.disabled=disabled;});
    state.toolbar.inert = disabled;
    state.toolbar.classList.toggle('is-readonly', disabled);
    const email=state.root.matches('[data-email-editor]'),code=email&&state.emailMode==='code';
    const hidden = email ? Boolean(state.root.closest('[hidden]')) : state.surface.hidden || Boolean(state.surface.closest('[hidden]'));
    state.visualTools?.forEach(control=>{if(control.hidden!==code)control.hidden=code;});
    if(state.advanced){const hideAdvanced=code||state.more.getAttribute('aria-expanded')!=='true';if(state.advanced.hidden!==hideAdvanced)state.advanced.hidden=hideAdvanced;}
    const compact=state.surface.closest('[data-comment-composer]')?.dataset.commentEditing==='false';
    const hideHelp=hidden||code||!state.help.textContent||state.surface.hasAttribute('data-placeholder');
    if (state.toolbar.hidden !== (hidden||compact||code)) state.toolbar.hidden = hidden||compact||code;
    if (state.footer) {
      if(state.footer.hidden!==hidden)state.footer.hidden=hidden;
      if(state.modeToggle.disabled!==disabled)state.modeToggle.disabled=disabled;
    }
    if (state.help.hidden !== hideHelp) state.help.hidden = hideHelp;
    if (state.status.hidden !== hidden) state.status.hidden = hidden;
    if (state.editor && state.editor.readonly !== disabled) state.editor.setMode(disabled ? 'readonly' : 'design');
  }
  function init(scope = document) {
    if (!scope?.querySelectorAll) scope = document;
    if (!scope) return;
    if (scope.matches?.(selector)) mount(scope);
    scope.querySelectorAll(selector).forEach(mount);
    for (const [surface, state] of states) {
      if (!surface.isConnected) {
        state.editor?.remove(); state.form?.removeEventListener('submit', state.submit, true);
        state.form?.removeEventListener('submit', state.guard, true); state.form?.removeEventListener('click', state.clickGuard, true);
        states.delete(surface);
      } else refresh(state);
    }
  }
  function mentionMatch(editor) {
    const range = editor.selection.getRng();
    if (!range.collapsed || range.startContainer.nodeType !== 3 || range.startContainer.parentElement?.closest('[data-mention-id]')) return null;
    const text = range.startContainer.textContent.slice(0, range.startOffset);
    const match = text.match(/(?:^|[\s\u00a0])@([^@\n\r]{0,80})$/u);
    if (!match) return null;
    const result = range.cloneRange(); result.setStart(range.startContainer, range.startOffset - match[1].length - 1);
    return {range:result, query:match[1].trim()};
  }
  function attach(editor) {
    if (editor.__triplanRich) return;
    editor.__triplanRich = true;
    let popup, match, rows = [], selected = 0, revision = 0, timer, nativeLockObserver, nativeToolbar;
    const element = () => editor.getElement();
    const isLocked = () => editor.readonly || locked(element(), states.get(element())?.input);
    const announce = message => {
      const state = states.get(element());
      if (state) state.status.textContent = message;
      else editor.notificationManager.open({text:message, type:'info'});
    };
    function close() {clearTimeout(timer); rows = []; revision++; popup?.remove(); popup = null; element()?.removeAttribute('aria-activedescendant'); editor.getBody()?.removeAttribute('aria-activedescendant');}
    function select(index) {
      const member = rows[index]; if (!member || !match || isLocked()) return;
      editor.focus(); editor.selection.setRng(match.range);
      editor.undoManager.transact(() => editor.insertContent('<span class="crm-mention" data-mention-id="' + Number(member.id) + '" data-mention-label="' + escape(member.name) + '">@' + escape(member.name) + '</span>&nbsp;'));
      close(); editor.fire('change');
    }
    function paint() {
      [...popup.querySelectorAll('[role="option"]')].forEach((option, i) => option.setAttribute('aria-selected', String(i === selected)));
      const active = popup.querySelectorAll('[role="option"]')[selected];
      if (active) {editor.getBody().setAttribute('aria-activedescendant', active.id); active.scrollIntoView?.({block:'nearest'});}
    }
    async function suggest() {
      if(!mentionsAllowed(element())){close();return;}
      match = mentionMatch(editor); if (!match || isLocked()) {close(); return;}
      const current = ++revision, query = match.query; rows = []; selected = 0;
      popup?.remove(); popup = document.createElement('div'); popup.className = 'crm-rich-mentions';
      popup.setAttribute('role','listbox'); popup.setAttribute('aria-label',t('Membres de l’équipe')); popup.textContent = t('Chargement…');
      const rect = match.range.getBoundingClientRect?.() || element().getBoundingClientRect();
      const frame = editor.iframeElement?.getBoundingClientRect();
      popup.style.left = Math.max(8, Math.min((frame?.left || 0) + rect.left, window.innerWidth - 296)) + 'px';
      popup.style.top = Math.max(8, Math.min((frame?.top || 0) + rect.bottom + 6, window.innerHeight - 250)) + 'px';
      (element().closest('dialog[open]') || document.body).append(popup);
      try {
        const all = await members(); if (current !== revision || !popup) return;
        rows = all.filter(member => normalize(member.name + ' ' + member.role).includes(normalize(query))); selected = 0;
        popup.replaceChildren();
        if (!rows.length) popup.textContent = t('Aucun membre trouvé.');
        rows.forEach((member, index) => {
          const option = document.createElement('button'); option.type = 'button'; option.id = 'crm-rich-option-' + (++sequence);
          option.setAttribute('role','option'); option.tabIndex = -1;
          const name = document.createElement('strong'), role = document.createElement('small'); name.textContent = member.name; role.textContent = member.role;
          option.append(name, role); option.addEventListener('mousedown', event => event.preventDefault()); option.addEventListener('click', () => select(index)); popup.append(option);
        }); paint();
      } catch (error) {if (current === revision && popup) popup.textContent = t('Liste indisponible. Retapez @ pour réessayer.');}
    }
    async function upload(file) {
      if (isLocked() || editor.__richUploading || !imagesAllowed(element())) return;
      if (pendingTaskMedia()) return;
      if (!file || !file.size || file.size > 10485760 || !['image/jpeg','image/png','image/gif','image/webp'].includes(file.type)) {announce(t('Choisissez une image JPG, PNG, GIF ou WebP de 10 Mo maximum.')); return;}
      const bookmark = editor.selection.getBookmark(2, true);
      editor.__richUploading = true; editor.setProgressState(true); announce(t('Ajout de l’image…'));
      try {
        let image;
        if(window.TriplanRichMedia?.publicScope?.(context(element()))){
          const pending=window.TriplanRichMedia.pickUpload(context(element()),file);mediaFrame={remove:()=>pending.remove?.()};
          image=(await pending)?.[0];if(!image)return;
        }else image=await request('triplan_rich_image', context(element()), file);
        if (editor.removed || !element().isConnected) return;
        if (isLocked()) {announce(t('Image ajoutée, mais le champ est verrouillé. Réessayez après déverrouillage.')); return;}
        editor.focus(); editor.selection.moveToBookmark(bookmark);
        const width = Math.min(image.width || 640, 640), height = Math.round(width * image.height / image.width);
        editor.undoManager.transact(() => editor.insertContent('<img src="' + escape(image.url) + '" alt="" width="' + width + '" height="' + height + '">'));
        editor.fire('change'); announce(t('Image ajoutée. Cliquez dessus pour ajuster sa taille ou son texte alternatif.'));
      } catch (error) {announce(error.name === 'AbortError' ? t('L’ajout a expiré. Réessayez.') : error.message);}
      finally {editor.__richUploading = false; if (!editor.removed) editor.setProgressState(false);}
    }
    let mediaFrame;
    function pendingTaskMedia() {
      const target=context(element());
      if(target.scope==='task'&&!Number(target.record_id)) {
        announce(t('Créez la tâche avant d’ajouter des images à sa description.'));return true;
      }
      return false;
    }
    editor.__openRichMedia = () => {
      if (isLocked() || editor.__richUploading || !imagesAllowed(element())) return;
      if (pendingTaskMedia()) return;
      const bookmark=editor.selection.getBookmark(2,true);
      try {
        mediaFrame?.remove();
        mediaFrame=window.TriplanRichMedia.open({context:context(element()),anchor:element(),
          onBusy:busy=>{editor.__richUploading=busy;},
          onClose:()=>{if(!editor.removed)editor.focus();},
          onSelect:image=>{
            if(editor.removed||!element().isConnected||isLocked())return;
            editor.focus();editor.selection.moveToBookmark(bookmark);
            const width=Math.min(image.width||640,640),height=Math.round(width*image.height/image.width);
            editor.undoManager.transact(()=>editor.insertContent('<img src="'+escape(image.url)+'" alt="'+escape(image.alt||'')+'" width="'+width+'" height="'+height+'">'));
            editor.fire('change');announce(t('Image insérée. Faites glisser un angle pour la redimensionner.'));
          }});
      } catch(error){announce(error.message);}
    };
    editor.on('dblclick', event=>{if(event.target.nodeName==='IMG'&&!isLocked()&&imagesAllowed(element()))editor.execCommand('mceImage');});
    editor.on('keydown', event => {
      if (!popup) return;
      if (event.key === 'Escape') {event.preventDefault(); event.stopImmediatePropagation(); close();}
      else if (rows.length && ['ArrowDown','ArrowUp','Enter','Tab'].includes(event.key)) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (event.key === 'Enter' || event.key === 'Tab') select(selected);
        else {selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; paint();}
      }
    });
    editor.on('input keyup', event => {
      if(!mentionsAllowed(element())){close();return;}
      if (['ArrowDown','ArrowUp','Enter','Tab','Escape'].includes(event.key) || event.isComposing) return;
      clearTimeout(timer); timer = setTimeout(suggest, 100);
    });
    editor.on('blur', close);
    editor.on('PastePreProcess',event=>{if(!imagesAllowed(element())){const fragment=document.createElement('div');fragment.innerHTML=event.content;fragment.querySelectorAll('img,picture').forEach(node=>node.remove());event.content=fragment.innerHTML;}});
    editor.on('BeforeExecCommand',event=>{if(!imagesAllowed(element())&&['mceImage','mceEditImage'].includes(event.command))event.preventDefault();});
    editor.on('paste drop', event => {
      const files = event.clipboardData?.files || event.dataTransfer?.files;
      if (files?.length) {event.preventDefault(); event.stopImmediatePropagation(); if(imagesAllowed(element()))void upload(files[0]);else announce(t('Utilisez la galerie de cet élément pour ajouter des images.'));}
    });
    editor.on('init', () => {
      editor.getBody().classList.add('crm-rich-content');
      if (!editor.inline && config().contentCss) editor.dom.loadCSS(config().contentCss);
      if (!editor.inline) {
        const container=editor.getContainer();container.classList.add('crm-rich-native');
        nativeToolbar=document.createElement('div');nativeToolbar.className='crm-rich-toolbar';nativeToolbar.dataset.richUi='';container.before(nativeToolbar);
        const nativeState={native:true,surface:element(),input:element(),toolbar:nativeToolbar,editor,status:{textContent:''}};
        createToolbar(nativeState);editor.on('NodeChange SelectionChange',()=>updateToolbar(nativeState));
        const refreshLock = () => {const disabled=locked(element());if(editor.readonly!==disabled)editor.setMode(disabled?'readonly':'design');nativeToolbar.querySelectorAll('button,input,select').forEach(control=>{if(control.disabled!==disabled)control.disabled=disabled;});};
        nativeLockObserver = new MutationObserver(refreshLock);
        nativeLockObserver.observe(element().closest('form') || element().parentElement, {subtree:true,attributes:true,attributeFilter:['disabled','readonly']});
        refreshLock();
      }
    });
    const scrollClose = () => close(); window.addEventListener('resize', scrollClose);
    // Native ACF/wp_editor fields use their own save lifecycle, but still must
    // wait for uploads before submitting the surrounding record.
    const form = element().closest('form');
    const guardUpload = event => {
      if (editor.__richUploading && (event.type === 'submit' || event.target.closest('[type="submit"], [data-record-save], [data-record-save-close]'))) {
        event.preventDefault(); event.stopImmediatePropagation(); announce(t('Attendez la fin de l’ajout de l’image.'));
      }
    };
    form?.addEventListener('submit', guardUpload, true); form?.addEventListener('click', guardUpload, true);
    editor.on('remove', () => {clearTimeout(timer); close(); nativeLockObserver?.disconnect();nativeToolbar?.remove();mediaFrame?.remove();window.removeEventListener('resize', scrollClose);form?.removeEventListener('submit',guardUpload,true);form?.removeEventListener('click',guardUpload,true);});
  }
  function nativeAcf() {
    if (!window.acf?.add_filter || window.acf.__triplanRich) return;
    window.acf.__triplanRich = true;
    window.acf.add_filter('wysiwyg_tinymce_settings', options => {
      const merged = settings(options);
      merged.plugins = [...new Set(String(options.plugins || '').split(/[ ,]+/).concat(settings().plugins.split(' ')))].filter(Boolean).join(',');
      merged.toolbar=false;merged.toolbar1='';merged.toolbar2='';merged.menubar=false;
      const setup = options.setup; merged.setup = editor => {setup?.(editor); attach(editor);};
      return merged;
    });
  }
  function destroy() {observer?.disconnect(); for(const state of states.values()){state.editor?.remove();state.form?.removeEventListener('submit',state.submit,true);state.form?.removeEventListener('submit',state.guard,true);state.form?.removeEventListener('click',state.clickGuard,true);}states.clear();}
  window.TriplanRichEditor = {destroy, init, getContent, setContent, registerPlugin, attach, settings, context, normalize, mentionMatch, isUploading:surface=>Boolean(states.get(surface)?.editor?.__richUploading)};
  registerPlugin(); nativeAcf();
  function ready() {
    init(); nativeAcf();
    observer = new MutationObserver(records => {
      const relevant = records.some(record => record.type === 'attributes'
        ? [...states.values()].some(state => record.target === state.input || state.root.contains(record.target) || record.target.contains(state.root))
        : [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector)))
          || [...record.removedNodes].some(node => node.nodeType === 1 && [...states.keys()].some(surface => node.contains(surface))));
      if (relevant) init();
    });
    observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['disabled','readonly','contenteditable','hidden','data-comment-editing']});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, {once:true}); else ready();
})();
