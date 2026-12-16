/* Saved-object conversations save independently of record fields and edit leases. */
(() => {
  'use strict';
  const {t} = window.CrmNextI18n;
  const mounted = new Set();
  let sequence = 0;
  // A bell link (#1411) names one comment (?comment_id=): the thread holding it fetches it through known_ids, then
  // opens on it and marks it, once per page.
  let target = (() => { const id = Number(window.CrmNextConfig?.route?.query?.comment_id || new URLSearchParams(location.search).get('comment_id')); return Number.isSafeInteger(id) && id > 0 ? id : 0; })(), marked = 0, holding = 0;
  const node = (tag, text, className) => { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; };
  const button = (label, icon, callback) => { const element = node('button', undefined, 'icon-button'); element.type = 'button'; element.title = label; element.setAttribute('aria-label', label); const glyph = node('i', undefined, 'fa-solid fa-' + icon); glyph.setAttribute('aria-hidden', 'true'); element.append(glyph); element.onclick = callback; return element; };
  const containsContent = html => { const test = node('div'); test.innerHTML = html; return Boolean(test.textContent.trim() || test.querySelector('img')); };
  // Provider threads (#645) keep the classic contract: triplan_prestataire_comments with id and text.
  const ACTIONS = {lead: ['triplan_business_comments', 'lead_id'], provider: ['triplan_prestataire_comments', 'id']};
  // Through the shared transport (#1187), 60 s at most: the server's message, else « Impossible de traiter le
  // commentaire. ». A refusal under 500 is `confirmed`, as is a request never sent; the core words a lost answer.
  function request(kind, id, operation, values = {}) {
    const [action, key] = ACTIONS[kind] || ['triplan_' + kind + '_comments', 'object_id'], failed = t('Impossible de traiter le commentaire.');
    if (kind === 'provider' && 'html' in values) { const {html, ...rest} = values; values = {...rest, text: html}; }
    return window.CrmNextTransport.read(action, {[key]: id, operation, ...values}, undefined, 'POST', {timeout: 60000, messages: {denied: failed, failed}});
  }
  function mount(host, record, options = {}) {
    if (host.__nextComments) return host.__nextComments;
    const kind = options.kind || record.kind || 'lead', id = Number(record.id);
    // « room »: a group or room of an accommodation's room map (#1164), triplan_room_comments.
    if (!['lead', 'contact', 'edition', 'provider', 'task', 'room'].includes(kind) || !Number.isSafeInteger(id) || id <= 0) throw new Error(t('Fiche de commentaire invalide.'));
    const transport = options.request || ((operation, values) => request(kind, id, operation, values));
    const state = {rows: new Map(), count: 0, before: 0, more: false, loading: false, saving: false, moderating: false, forbidden: Boolean(record.trashed || record.raw?.post_status === 'trash'), pending: null, reply: null, html: '', editing: false, height: '', open: false, loaded: false, message: '', loadError: '', destroyed: false};
    let surface, input, composer, actions, publish, cancel, list, status, loadStatus, retry, more, count, replyBar, details, richObserver, add, painted='', generation=0;
    const rich = () => window.CrmNextRichEditor;
    const capture = () => { if (surface) { state.html = rich()?.getContent(surface) ?? surface.innerHTML; state.height = surface.style.height; } };
    const uploading = () => Boolean(surface && rich()?.isUploading?.(surface));
    const busy = () => state.saving || state.moderating || uploading();
    const locked = () => state.forbidden || Boolean(state.pending) || state.saving || state.moderating || uploading();
    const changed = () => options.onChange?.(api);
    function mode(value) { state.editing = Boolean(value); if (!composer) return; composer.dataset.commentEditing = String(state.editing); composer.hidden = !state.editing; actions.hidden = !state.editing; rich()?.init(composer); }
    function beginReply(reply=null) {
      if(locked())return;
      if(reply)state.reply=reply;
      host.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));
      details.open=true;state.open=true;mode(true);sync();surface.focus();
      surface.scrollIntoView?.({block:'nearest',behavior:'instant'});
    }
    function sync() {
      if (!surface) return;
      const lock = locked(); surface.contentEditable = String(!lock); input.disabled = lock;
      publish.disabled = state.forbidden || state.saving || state.moderating || uploading(); cancel.disabled = lock;
      publish.textContent = state.pending ? t('Vérifier l’enregistrement') : t('Publier');
      const resumeDraft=containsContent(state.html)||state.reply;
      add.disabled=lock;add.querySelector('span').textContent=resumeDraft?t('Reprendre'):t('Ajouter');add.setAttribute('aria-label',resumeDraft?t('Reprendre le commentaire'):t('Ajouter un commentaire'));
      status.textContent = state.message; loadStatus.textContent = state.loadError;
      retry.hidden = !state.loadError; more.hidden = !state.more; more.disabled = state.loading;
      count.textContent = String(state.count); count.hidden = state.count === 0;
      replyBar.hidden = !state.reply; replyBar.firstChild.textContent = state.reply ? t('Réponse à {name}', {name: state.reply.author}) : '';
      replyBar.querySelector('button').disabled = lock; composer.setAttribute('aria-busy', String(state.saving));
      list.querySelectorAll('[data-comment-action="reply"]').forEach(control=>control.disabled=lock);
      rich()?.init(composer); changed();
    }
    function merge(result) {
      [...(result.rows || []), ...(result.context_rows || []), ...(result.comment ? [result.comment] : [])].forEach(row => state.rows.set(Number(row.id), row));
      if (Number.isSafeInteger(result.count) && result.count >= 0) state.count = result.count;
    }
    function paint() {
      if (!list) return;
      const signature=JSON.stringify([state.loaded,state.forbidden,[...state.rows.values()].sort((a,b)=>Number(a.id)-Number(b.id))]);
      if(signature===painted)return;painted=signature;
      const scrollTop=list.scrollTop,focused=list.contains(document.activeElement)?document.activeElement:null;
      const focusedRow=focused?.closest('[data-comment-id]'),focusId=focusedRow?.dataset.commentId,focusAction=focused?.dataset.commentAction;
      const focusIndex=focusedRow?[...focusedRow.querySelectorAll('button,a,[tabindex]')].indexOf(focused):-1;
      list.replaceChildren();
      const groups = new Map();
      [...state.rows.values()].sort((a, b) => Number(a.id) - Number(b.id)).forEach(row => {
        const root = Number(row.root_id) || Number(row.id);
        if (!groups.has(root)) groups.set(root, {root: state.rows.get(root), replies: [], latest: root});
        const group = groups.get(root); group.latest = Math.max(group.latest, Number(row.id)); if (root !== Number(row.id)) group.replies.push(row);
      });
      const renderRow = row => {
        const article = node('article', undefined, 'next-comment-row' + (row.deleted ? ' is-deleted' : '') + (Number(row.id) === marked ? ' is-target' : '')); article.dataset.commentId = row.id; if (Number(row.id) === marked) article.tabIndex = -1;
        const header = node('header'), avatar = node('span', (row.author || t('Équipe')).split(/\s+/).slice(0, 2).map(part => part[0]).join(''), 'next-comment-avatar'); avatar.setAttribute('aria-hidden', 'true');
        const time = node('time', row.created_label || ''); time.dateTime = row.created_at || ''; header.append(avatar, node('strong', row.author || t('Membre de l’équipe')), time); article.append(header);
        const body = node('div', undefined, 'next-comment-body crm-rich-content');
        if (row.deleted) body.textContent = t('Commentaire supprimé.');
        else if (row.html) body.innerHTML = row.html; // The object service sanitizes every returned body.
        else body.textContent = row.text || '';
        article.append(body);
        if (!row.deleted && row.files?.length) {
          const files = node('ul', undefined, 'next-comment-files');
          row.files.forEach(file => { try { const url = new URL(file.url, location.origin); if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) return; const item = node('li'), link = node('a', file.name); link.href = url.href; item.append(link); files.append(item); } catch (_) { /* Invalid private attachment links stay unavailable. */ } }); article.append(files);
        }
        const footer = node('footer', undefined, 'next-comment-actions');
        if (!row.deleted && !state.forbidden) {
          const reply=button(row.author ? t('Répondre à {name}', {name: row.author}) : t('Répondre à ce commentaire'),'reply',()=>beginReply({id:Number(row.id),author:row.author||t('Membre de l’équipe')}));
          reply.classList.add('next-comment-reply');reply.dataset.commentAction='reply';reply.append(node('span',t('Répondre')));footer.append(reply);
        }
        if (row.deleted ? row.can_restore : row.can_delete) {
          const moderation=button(row.deleted ? t('Restaurer le commentaire') : t('Supprimer le commentaire'), row.deleted ? 'rotate-left' : 'trash-can', () => moderate(row, row.deleted ? 'restore' : 'delete'));
          moderation.dataset.commentAction=row.deleted?'restore':'delete';footer.append(moderation);
        }
        if (footer.childElementCount) article.append(footer); return article;
      };
      [...groups.values()].sort((a, b) => a.latest - b.latest).forEach(group => { const thread = node('section', undefined, 'next-comment-thread'); thread.setAttribute('aria-label', t('Discussion')); if (group.root) thread.append(renderRow(group.root)); if (group.replies.length) { const replies = node('div', undefined, 'next-comment-replies'); group.replies.forEach(row => replies.append(renderRow(row))); thread.append(replies); } list.append(thread); });
      if (!groups.size && state.loaded) list.append(node('p', t('Aucun commentaire.'), 'empty-copy'));
      window.CrmNextMentionCards?.init(list);
      list.scrollTop=scrollTop;
      if(focusId){const row=list.querySelector(`[data-comment-id="${Number(focusId)}"]`),target=(focusAction?row?.querySelector(`[data-comment-action="${focusAction}"]`):row?.querySelectorAll('button,a,[tabindex]')[focusIndex])||row;if(target){if(target===row)target.tabIndex=-1;target.focus({preventScroll:true});}}
    }
    async function load(older = false, {quiet=false} = {}) {
      if (state.loading || state.destroyed || state.forbidden) return;
      const version=generation;
      state.loading = true; if(!quiet)state.loadError = ''; if (list) { list.setAttribute('aria-busy', 'true'); if (!state.loaded&&!quiet) { painted='';list.innerHTML = window.CrmNextSkeleton?.shapes?.messages?.() || ''; list.append(node('span', t('Chargement des commentaires…'), 'sr-only')); } } sync();
      try {
        const known = [...state.rows.keys()]; if (target && !state.rows.has(target)) known.push(target);
        const result = await transport('list', {known_ids: JSON.stringify(known.slice(-500)), ...(older ? {before: state.before} : {})});
        if (state.destroyed||version!==generation) return; merge(result); state.loaded = true;state.loadError='';
        // Refreshing newer rows must not reset an already loaded older-page cursor.
        if (older || !state.before) { state.before = result.before; state.more = Boolean(result.has_more); }
        paint(); if (target && state.rows.has(target)) reveal(target);
      } catch (error) { if (!state.destroyed&&version===generation) { state.loadError = error.message; if ([403, 404].includes(error.status)) state.forbidden = true;if(!state.loaded)painted='';paint(); } }
      finally { state.loading = false; list?.removeAttribute('aria-busy'); if (!state.destroyed) sync(); }
    }
    function reveal(id) {
      if (!list) return;
      target = 0; marked = id; host.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));
      details.open = true; state.open = true; painted = ''; paint(); hold(id);
      const url = new URL(location.href); if (url.searchParams.has('comment_id')) { url.searchParams.delete('comment_id'); history.replaceState(history.state, '', url.pathname + url.search + url.hash); }
    }
    // The record page may still move this block, render it again or load blocks above it: for a short while, keep the
    // comment centred (again only when it drifts) and focused, until the user's first interaction.
    function hold(id) {
      const until = performance.now() + 10000, frame = window.requestAnimationFrame?.bind(window) || (callback => setTimeout(callback, 16));
      let anchor = null; holding = id;
      const release = () => { if (holding === id) holding = 0; };
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(type => document.addEventListener(type, release, {once: true, capture: true, passive: true}));
      const step = () => {
        if (holding !== id || state.destroyed || performance.now() > until) return release();
        const row = list?.querySelector(`[data-comment-id="${Number(id)}"]`);
        if (row?.isConnected) {
          const top = row.getBoundingClientRect().top;
          if (anchor === null || Math.abs(top - anchor) > 1) { row.scrollIntoView?.({block: 'center', behavior: 'instant'}); anchor = row.getBoundingClientRect().top; }
          if (document.activeElement !== row) row.focus({preventScroll: true});
        }
        frame(step);
      };
      step();
    }
    async function submit() {
      if (state.destroyed || busy() || state.forbidden) return;
      capture();
      if (!state.pending && !containsContent(state.html)) { state.message = t('Écrivez un commentaire ou ajoutez une image.'); sync(); surface?.focus(); return; }
      if (!state.pending) state.pending = {key: crypto.randomUUID(), html: state.html, reply: state.reply};
      state.saving = true; generation++;state.message = ''; mode(true); sync();
      try {
        const result = await transport('create', {html: state.pending.html, request_key: state.pending.key, reply_to: state.pending.reply?.id || 0});
        if (state.destroyed) return;
        merge(result); state.loaded=true;state.pending = null; state.reply = null; state.html = ''; if (surface) { if (rich()) rich().setContent(surface, ''); else surface.innerHTML = ''; input.value = ''; }
        state.message = t('Commentaire publié.'); mode(false); paint(); options.notify?.(state.message);
      } catch (error) {
        if (state.destroyed) return;
        if (error.confirmed) state.pending = null;
        state.message = error.confirmed ? error.message : t('Confirmation non reçue. Vérifiez l’enregistrement avec le même envoi, sans créer de doublon.');
      } finally { state.saving = false; if (!state.destroyed) sync(); }
    }
    async function moderate(row, operation) {
      if (busy() || state.destroyed || !(operation === 'restore' ? row.can_restore : row.can_delete)) return;
      if (operation === 'delete' && !(await (options.confirm?.(t('Supprimer ce commentaire ?'), t('Les réponses seront conservées.')) ?? Promise.resolve(window.confirm(t('Supprimer ce commentaire ? Les réponses seront conservées.')))))) return;
      if (state.destroyed) return; state.moderating = true;generation++; sync();
      try { const result = await transport(operation, {comment_id: row.id}); if (state.destroyed) return; merge(result); state.message = operation === 'delete' ? t('Commentaire supprimé.') : t('Commentaire restauré.'); paint(); }
      catch (error) { if (!state.destroyed) { state.message = error.message; await load(); } }
      finally { state.moderating = false; if (!state.destroyed) sync(); }
    }
    function resume() {
      if (state.destroyed || surface) return;
      host.classList.add('next-comments'); details = node('details', undefined, 'card comment-card'); details.open = state.open;
      const summary = node('summary'); summary.append(node('h3', host.dataset.commentsTitle || t('Commentaires'))); count = node('span', '', 'count'); summary.append(count, node('i', undefined, 'fa-solid fa-chevron-down')); details.append(summary);
      const content = node('div', undefined, 'next-comments-content'); list = node('div', undefined, 'next-comment-list');
      // Business threads are internal-only, as the classic panel says (#629).
      if (host.dataset.commentsHint) content.append(node('p', host.dataset.commentsHint, 'next-comments-hint')); loadStatus = node('p'); loadStatus.setAttribute('role', 'status');
      retry = node('button', t('Réessayer'), 'button soft'); retry.type = 'button'; retry.onclick = () => { state.forbidden = Boolean(record.trashed); return load(); };
      more = node('button', t('Commentaires précédents'), 'button soft'); more.type = 'button'; more.onclick = () => load(true);
      composer = node('div', undefined, 'prototype-rich next-comment-composer'); composer.dataset.commentComposer = '';
      replyBar = node('div', undefined, 'next-comment-reply-context'); replyBar.append(node('span'), button(t('Annuler la réponse'), 'xmark', () => { if (!locked()) { state.reply = null; sync(); surface.focus(); } }));
      const field = node('div',undefined,'next-comment-field'); field.dataset.wysField = ''; field.dataset.richScope = kind === 'lead' ? 'business' : kind === 'provider' ? 'prestataire' : kind + '-comment'; field.dataset.richRecordId = String(id);
      input = node('textarea'); input.hidden = true; input.dataset.wysInput = ''; input.value = state.html;
      surface = node('div'); surface.dataset.wysEditor = ''; surface.id = 'next-comment-' + (++sequence); surface.tabIndex=0;surface.setAttribute('contenteditable', 'true'); surface.setAttribute('role', 'textbox'); surface.setAttribute('aria-label', t('Ajouter un commentaire')); surface.setAttribute('aria-multiline', 'true'); surface.innerHTML = state.html; surface.style.height = state.height;
      field.append(input, surface); composer.append(replyBar, field);
      actions = node('div', undefined, 'next-comment-compose-actions'); publish = node('button', t('Publier'), 'button primary'); publish.type = 'button'; publish.onclick = submit;
      cancel = node('button', t('Annuler'), 'button'); cancel.type = 'button'; cancel.onclick = () => { if (!locked()) { capture(); mode(false);sync(); add.focus(); } }; actions.append(publish, cancel); composer.append(actions);
      status = node('p', undefined, 'next-comment-status'); status.setAttribute('role', 'status'); composer.append(status);
      content.append(composer,loadStatus,retry,list,more); details.append(content);
      add=button(t('Ajouter un commentaire'),'plus',event=>{event.preventDefault();event.stopPropagation();beginReply();});add.className='button soft next-comment-add';add.append(node('span',t('Ajouter')));
      summary.insertBefore(add,summary.lastElementChild);
      host.replaceChildren(details);painted='';
      details.addEventListener('toggle', () => { state.open = details.open; if (details.open) rich()?.init(composer); });
      surface.addEventListener('focus', () => {if(!locked())mode(true);}); surface.addEventListener('input', () => { capture(); changed(); });
      mode(state.editing || Boolean(state.pending)); paint(); sync();
      // Upload failures update the editor status without an input event; release a deferred workspace render too.
      richObserver = new MutationObserver(changed); richObserver.observe(field, {subtree: true, childList: true, characterData: true});
    }
    function detach() {
      if (busy()) return false;
      capture(); if (details) state.open = details.open;
      richObserver?.disconnect(); host.replaceChildren(); surface = null; list = null; rich()?.init(document); return true;
    }
    const api = {hasDraft: () => { capture(); return Boolean(state.pending || state.reply || containsContent(state.html)); }, busy, load, reload: () => load(),
      refresh:()=>{if(!surface||!host.isConnected||busy()||state.pending||state.forbidden)return Promise.resolve();return load(false,{quiet:true});},submit, detach, resume,
      capture: () => { capture(); return {kind, id, html: state.html, pending: state.pending, reply: state.reply, editing: state.editing, height: state.height}; },
      destroy: () => { if (busy()) return false; detach(); state.destroyed = true; mounted.delete(api); delete host.__nextComments; return true; },
      get count() { return state.count; }, get loaded() { return state.loaded; }, get pending() { return state.pending; }};
    host.__nextComments = api; mounted.add(api); resume(); void load(); return api;
  }
  window.addEventListener('beforeunload', event => { if ([...mounted].some(item => item.busy() || item.hasDraft())) { event.preventDefault(); event.returnValue = ''; } });
  window.CrmNextComments = {mount};
})();
