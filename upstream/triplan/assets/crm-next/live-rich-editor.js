/* Real private-media transport for the shared rich editor in the new CRM shell. */
(() => {
  'use strict';
  const {t} = window.CrmNextI18n;
  const config = window.TriplanNextConfig || {};
  const asset = name => window.TriplanNextAssets?.url(name) || new URL(name, config.assetBase || document.baseURI).href;
  window.triplanRichEditorConfig = {ajaxUrl: config.ajaxUrl, nonce: config.richNonce,
    tinyBase: new URL('assets/tinymce', config.assetBase || document.baseURI).href,
    tinyScript: asset('assets/tinymce/tinymce.min.js'), contentCss: asset('vendor/rich-content.css'),
    cacheSuffix: config.assetVersion ? '?v=' + encodeURIComponent(config.assetVersion) : '', allowMobile: true};
  const node = (tag, text, className) => { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; };
  const safeImage = value => { try { const url = new URL(value, location.origin); return ['http:', 'https:'].includes(url.protocol) ? url.href : ''; } catch (_) { return ''; } };
  // Through the shared transport (#1187) with the rich-media nonce. An upload left without a usable answer is unconfirmed.
  function request(action, values, signal, upload = false) {
    const failed = t('Média indisponible. Réessayez.'), unknown = upload ? t('Ajout non confirmé. Vérifiez la médiathèque avant de réessayer.') : undefined;
    return window.CrmNextTransport.read(action, values, signal, 'POST', {nonce: config.richNonce, messages: {offline: unknown, invalid: unknown, denied: failed, failed}});
  }
  window.TriplanRichMedia = {open({context, onSelect, onClose, onBusy, anchor}) {
    if (!context?.scope || !Number(context.record_id)) throw new Error(t('Enregistrez la fiche avant d’ajouter une image.'));
    const dialog = node('dialog', undefined, 'next-media-dialog'), header = node('div', undefined, 'dialog-header'), title = node('h2', t('Média'));
    title.id = 'next-media-title'; dialog.setAttribute('aria-labelledby', title.id);
    const close = node('button', undefined, 'icon-button'); close.type = 'button'; close.setAttribute('aria-label', t('Fermer la médiathèque')); close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>'; header.append(title, close);
    const body = node('div', undefined, 'dialog-body'), toolbar = node('div', undefined, 'next-media-toolbar');
    const search = node('input'); search.type = 'search'; search.placeholder = t('Rechercher une image…'); search.setAttribute('aria-label', t('Rechercher une image'));
    const month = node('input'); month.type = 'month'; month.setAttribute('aria-label', t('Mois des images'));
    const uploadLabel = node('label', t('Ajouter une image'), 'button soft'), input = node('input'); input.type = 'file'; input.accept = 'image/jpeg,image/png,image/gif,image/webp'; input.className = 'sr-only'; uploadLabel.append(input);
    toolbar.append(search, month, uploadLabel); const grid = node('div', undefined, 'next-media-grid'), status = node('p'); status.setAttribute('role', 'status');
    const retry = node('button', t('Réessayer'), 'button soft'); retry.type = 'button'; retry.hidden = true;
    const previous = node('button', t('Précédent'), 'button'), next = node('button', t('Suivant'), 'button'), pager = node('div', undefined, 'next-media-pagination'); previous.type = next.type = 'button'; pager.append(previous, next);
    body.append(toolbar, status, retry, grid, pager, node('p', t('JPG, PNG, GIF ou WebP · 10 Mo maximum'), 'field-hint')); dialog.append(header, body); document.body.append(dialog);
    let page = 1, uploading = false, removed = false, generation = 0, timer, controller;
    function remove(force = false) { if (removed || (uploading && !force)) return; removed = true; generation++; clearTimeout(timer); controller?.abort(); dialog.close(); dialog.remove(); onBusy?.(false); onClose?.(); if (anchor?.isConnected) anchor.focus(); }
    async function load() {
      const current = ++generation; controller?.abort(); controller = new AbortController(); retry.hidden = true; status.textContent = t('Chargement des images…'); grid.setAttribute('aria-busy', 'true'); previous.disabled = next.disabled = true;
      try {
        const [year, monthnum] = month.value.split('-');
        const query = ({'query[crmRichScope]': context.scope, 'query[crmRichRecord]': context.record_id, 'query[crmRichNonce]': config.richNonce || '', 'query[paged]': page, 'query[s]': search.value, 'query[year]': year || '', 'query[monthnum]': monthnum || ''});
        const images = await request('query-attachments', query, controller.signal); if (removed || current !== generation) return;
        grid.replaceChildren();
        (Array.isArray(images) ? images : []).forEach(image => {
          const url = safeImage(image.url); if (!url || image.type !== 'image') return;
          const choice = node('button', undefined, 'next-media-choice'); choice.type = 'button'; choice.setAttribute('aria-label', image.title || image.filename ? t('Insérer {name}', {name: image.title || image.filename}) : t('Insérer cette image'));
          const thumbnail = node('img'); thumbnail.src = safeImage(image.sizes?.thumbnail?.url) || url; thumbnail.alt = ''; thumbnail.loading = 'lazy'; choice.append(thumbnail, node('span', image.title || image.filename || t('Image')));
          choice.onclick = () => { if (uploading) return; onSelect({...image, url}); remove(); }; grid.append(choice);
        });
        status.textContent = grid.childElementCount ? '' : t('Aucune image.'); previous.disabled = page <= 1; next.disabled = images.length < 40;
      } catch (error) { if (!removed && current === generation && error.name !== 'AbortError') { status.textContent = error.message; retry.hidden = false; } }
      finally { if (current === generation) grid.removeAttribute('aria-busy'); }
    }
    input.onchange = async () => {
      const file = input.files?.[0]; if (!file || uploading) return;
      if (file.size > 10485760 || !['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) { status.textContent = t('Choisissez une image JPG, PNG, GIF ou WebP de 10 Mo maximum.'); input.value = ''; return; }
      uploading = true; onBusy?.(true); close.disabled = input.disabled = true; grid.inert = true; status.textContent = t('Ajout de l’image…');
      const upload = new FormData(); upload.append('scope', context.scope); upload.append('record_id', context.record_id); upload.append('image', file, file.name);
      const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 60000);
      try { const image = await request('triplan_rich_image', upload, abort.signal, true); if (removed) return; const url = safeImage(image.url); if (!url) throw new Error(t('Adresse de l’image invalide.')); uploading = false; onBusy?.(false); onSelect({...image, url, alt: image.alt || ''}); remove(); }
      catch (error) { if (!removed) status.textContent = error.name === 'AbortError' ? t('Ajout non confirmé. Vérifiez la médiathèque avant de réessayer.') : error.message; }
      finally { clearTimeout(timeout); uploading = false; onBusy?.(false); close.disabled = input.disabled = false; grid.inert = false; input.value = ''; }
    };
    search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { page = 1; void load(); }, 200); };
    month.onchange = () => { page = 1; void load(); }; retry.onclick = load;
    previous.onclick = () => { if (page > 1) { page--; void load(); } }; next.onclick = () => { page++; void load(); };
    close.onclick = () => remove(); dialog.addEventListener('cancel', event => { event.preventDefault(); remove(); });
    dialog.showModal(); search.focus(); void load(); return {remove: () => remove(true)};
  }};
  const publicScope=context=>['destination','activity','edition','email','options'].includes(context?.scope);
  const privateOpen=window.TriplanRichMedia.open;
  window.TriplanRichMedia.open=options=>{
    if(!publicScope(options.context))return privateOpen(options);
    if(!window.CrmMediaLibrary)throw Error(t('Médiathèque indisponible. Rechargez la page.'));
    return window.CrmMediaLibrary.open({...options,multiple:false,returnFocus:options.anchor,onSelect:items=>options.onSelect?.(items[0])});
  };
  window.TriplanRichMedia.publicScope=publicScope;
  window.TriplanRichMedia.pickUpload=(context,file)=>window.CrmMediaLibrary.pick({context,initialFile:file,multiple:false});
})();
