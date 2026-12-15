/* The same searchable radio dropdown binds saved lead panels and creation forms. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  let serial = 0;
  const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
  function mount(host, options) {
    host.__reservationDropdown?.destroy();
    const toggle = host.querySelector('.dropdown-toggle');
    let menu = host.querySelector('.dropdown-menu');
    // The header never scrolls; keep only option rows in the list's scroll owner.
    if(menu.tagName==='UL'){
      const shell=document.createElement('div');for(const attribute of menu.attributes)shell.setAttribute(attribute.name,attribute.value);
      shell.append(...menu.childNodes);menu.replaceWith(shell);menu=shell;
    }
    let header=menu.querySelector('.search-li');
    if(header?.tagName==='LI'){const replacement=document.createElement('div');for(const attribute of header.attributes)replacement.setAttribute(attribute.name,attribute.value);replacement.append(...header.childNodes);header.replaceWith(replacement);header=replacement;}
    let viewport=menu.querySelector(':scope > .crm-choice-viewport'),list=viewport?.querySelector('.crm-choice-options');
    if(!viewport){viewport=document.createElement('div');viewport.className='crm-choice-viewport';list=document.createElement('ul');list.className='crm-choice-options';[...menu.children].filter(node=>node!==header).forEach(node=>list.append(node));viewport.append(list);menu.append(viewport);}
    const search = menu.querySelector('input[type="search"]');
    menu.classList.add('crm-choice-menu');
    if(options.density==='compact')menu.dataset.density='compact';
    const uid = 'lead-choice-' + (++serial);
    const managed = document.body.dataset.leadsFrontend === 'clean' || !!host.closest('dialog') || !!options.floating;
    const popup = managed && typeof menu.showPopover === 'function';
    let version = 0, timer, controller, detachedObserver, disposed = false, rows = [], page = 1, opened = false;
    const listeners = new AbortController();
    const listen = (node, type, fn, extra = {}) => node.addEventListener(type, fn, { ...extra, signal: listeners.signal });
    search.setAttribute('aria-label', t('Filtrer : {label}',{label:options.label}));
    search.removeAttribute('onfocus'); search.removeAttribute('onfocusout');
    toggle.setAttribute('aria-label', options.label);
    toggle.setAttribute('aria-expanded', 'false');
    if (!menu.id) menu.id = uid + '-menu';
    toggle.setAttribute('aria-controls', menu.id);
    let selected = String(options.value ?? '');
    const valueOf = row => String(row.value ?? row.id ?? '');
    const selection = new Map((options.selectedItems || []).map(row => [valueOf(row),row]));
    (options.values || []).forEach(value => {
      const row = options.items?.find(item => valueOf(item) === String(value));
      selection.set(String(value), row || {id:value,label:String(value)});
    });
    const icon = (name, host) => {
      if (!/^fa-[a-z0-9-]+$/.test(name || '')) return;
      const node=document.createElement('i');node.className='fa-solid '+name;node.setAttribute('aria-hidden','true');host.append(node);return node;
    };
    const decorate = (row, host) => {
      delete host.dataset.choiceTone;
      if(['new','in_progress','blocked','needs_review','canceled','completed'].includes(row?.tone))host.dataset.choiceTone=row.tone;
      if (!row?.initials) { const node=icon(row?.icon || options.icon,host);if(node&&/^#[a-f0-9]{6}$/i.test(row?.color||''))node.style.color=row.color; return; }
      const avatar=document.createElement('span');avatar.className='crm-reservation-avatar';
      avatar.textContent=String(row.initials).slice(0,4);avatar.setAttribute('aria-hidden','true');host.append(avatar);
    };
    function paintToggle(row) {
      toggle.replaceChildren();
      const chosen=[...selection.values()];
      decorate(row,toggle);
      const text=document.createElement('span');
      text.textContent=options.multiple
        ? (chosen.length ? (options.selectionLabel?.(chosen) || (chosen.length===1 ? chosen[0].label : tn(chosen.length,'{count} sélectionné','{count} sélectionnés'))) : options.placeholder || options.label)
        : row?.label || options.selectedLabel || selected || options.placeholder || options.label;
      toggle.append(text);
    }
    paintToggle(options.items?.find(row=>valueOf(row)===selected));
    search.closest('.search-li').hidden=options.searchable===false;
    function close(focus = false) {
      opened = false;
      if (popup && menu.matches(':popover-open')) menu.hidePopover();
      if (managed) menu.classList.remove('show');
      else window.bootstrap?.Dropdown?.getInstance(toggle)?.hide();
      toggle.setAttribute('aria-expanded', 'false');
      if (focus && toggle.isConnected) toggle.focus({ preventScroll: true });
    }
    function position() {
      if (!popup || !opened) return;
      const box = toggle.getBoundingClientRect(), width = Math.min(options.menuWidth||Math.max(box.width, 240), innerWidth - 24);
      menu.style.setProperty('width', width + 'px', 'important');
      const height = Math.min(300, Math.max(120, innerHeight - 24));
      menu.style.setProperty('max-height', height + 'px', 'important');
      menu.style.setProperty('left', Math.max(12, Math.min(box.left, innerWidth - width - 12)) + 'px', 'important');
      const below = innerHeight - box.bottom - 12;
      const top = below >= Math.min(menu.scrollHeight, height) ? box.bottom + 4 : Math.max(12, box.top - Math.min(menu.scrollHeight, height) - 4);
      menu.style.setProperty('top', top + 'px', 'important');
    }
    const clear = () => list.replaceChildren();
    function paint() {
      const active=document.activeElement,focused=list.contains(active)?active.value:null,scroll=list.scrollTop;
      clear();
      const term = normalize(search.value);
      const choices = rows;
      let group;
      choices.forEach((row, index) => {
        const hidden=!options.load && !normalize(row.label+' '+(row.description||'')).includes(term);
        if (!hidden && row.group && row.group!==group) {
          const heading=document.createElement('li');heading.className='crm-reservation-group';heading.textContent=row.group;heading.setAttribute('role','presentation');list.append(heading);group=row.group;
        }
        const li = document.createElement('li'), check = document.createElement('div'); check.className = 'form-check';
        li.className='crm-choice-item';
        const input = document.createElement('input'); input.type = options.multiple ? 'checkbox' : 'radio'; input.className = 'form-check-input';
        if (!options.name) input.dataset.reservationChoice = '';
        li.hidden = hidden;
        input.name = options.name || uid; input.id = uid + '-' + index; input.value = String(row.value ?? row.id ?? '');
        input.checked = options.multiple ? selection.has(input.value) : input.value === selected; input.disabled = !!row.disabled;
        const label = document.createElement('label'); label.className = 'custom-control-label'; label.htmlFor = input.id;
        decorate(row,label);
        const caption=document.createElement('span');caption.textContent=row.label;label.append(caption);
        if(row.description){const detail=document.createElement('small');detail.className='crm-reservation-description';detail.textContent=row.description;caption.append(detail);}
        input.addEventListener('change', () => {
          if(options.multiple){
            if(input.checked) selection.set(input.value,row); else selection.delete(input.value);
            paintToggle();options.onChange?.([...selection.values()],row,input);return;
          }
          if (!input.checked) return;
          selected = input.value; paintToggle(row); close(true); options.onSelect?.(row, input);
          if(options.resetOnSelect){selected='';input.checked=false;paintToggle();}
        });
        check.append(input, label); li.append(check); list.append(li);
      });
      if (!choices.some(row => options.load || normalize(row.label+' '+(row.description||'')).includes(term))) message(t('Aucun résultat.'));
      if (options.emptyHint) message(options.emptyHint).classList.add('lp-custom-options-empty');
      options.onRender?.({menu,list,viewport});list.scrollTop=scroll;
      if(focused!==null&&!list.inert){const replacement=[...list.querySelectorAll('input:not(:disabled)')].find(input=>input.value===focused&&!input.closest('[hidden]'));replacement?.focus({preventScroll:true});}
      position();
    }
    function message(text) { const li = document.createElement('li'); li.className = 'crm-reservation-status'; li.setAttribute('role', 'status'); li.textContent = text; list.append(li); return li; }
    function action(text, handler) { const li = document.createElement('li'), button = document.createElement('button'); button.type = 'button'; button.className = 'crm-reservation-more'; button.textContent = text; button.addEventListener('click', handler); li.append(button); list.append(li); }
    async function load(append = false) {
      controller?.abort(); controller = new AbortController(); const current = ++version;
      if (!append) { rows = []; clear(); }
      menu.querySelectorAll('.crm-reservation-status,.crm-reservation-more').forEach(node => node.remove());
      const status = message(t('Chargement…'));
      try {
        const result = await options.load(search.value, page, controller.signal);
        if (disposed || current !== version || !host.isConnected) return;
        rows = [...new Map((append ? [...rows, ...result.items] : result.items).map(row=>[valueOf(row),row])).values()];
        paint();
        if (result.more) action(t('Afficher plus'), () => { page++; load(true); });
        position();
      } catch (error) {
        if (disposed || current !== version || error.name === 'AbortError') return;
        status.textContent = error.message; action(t('Réessayer'), () => load(append)); position();
      }
    }
    function open() {
      if (options.disabled || toggle.disabled || host.closest('[data-presence-readonly]')) return;
      if (managed) {
        opened = true; menu.classList.add('show');
        if (popup && !menu.matches(':popover-open')) menu.showPopover();
        toggle.setAttribute('aria-expanded', 'true'); position();
      }
      if (options.load) { page = 1; load(); }
      if(options.searchable!==false) search.focus({ preventScroll: true });
      else menu.querySelector('li:not([hidden]) input:not(:disabled)')?.focus({preventScroll:true});
    }
    if (managed) {
      toggle.removeAttribute('data-bs-toggle'); toggle.setAttribute('role', 'button');
      if (popup) { menu.setAttribute('popover', 'manual'); menu.classList.add('crm-reservation-popover'); }
      listen(toggle, 'click', event => { event.preventDefault(); opened ? close() : open(); });
      listen(host.ownerDocument, 'pointerdown', event => { if (opened && !host.contains(event.target)) close(); });
      listen(window, 'resize', () => close());
      listen(host.closest('dialog') || host.ownerDocument, 'scroll', event => { if (!menu.contains(event.target)) position(); }, { capture: true });
    } else listen(host, 'shown.bs.dropdown', open);
    // Managed popovers have no Bootstrap toggle. Handle their navigation before
    // Bootstrap's delegated document-capture listener tries to find one.
    listen(managed ? window : host, 'keydown', event => {
      if (!host.contains(event.target)) return;
      if (managed && ['Escape', 'ArrowDown', 'ArrowUp'].includes(event.key)
          && (opened || event.target === toggle)) event.stopPropagation();
      if (event.key === 'Escape' && (opened || menu.classList.contains('show'))) { event.preventDefault(); event.stopPropagation(); close(true); }
      if (event.target === toggle && ['ArrowDown', ' ', 'Enter'].includes(event.key) && managed) { event.preventDefault(); open(); }
      else if (event.key === 'Enter' && event.target === search) { event.preventDefault(); clearTimeout(timer); if (options.load) { page = 1; load(); } }
      else if (['ArrowDown', 'ArrowUp'].includes(event.key) && menu.contains(event.target)) {
        const controls = [...menu.querySelectorAll('input[type="radio"]:not(:disabled),input[type="checkbox"]:not(:disabled),button')].filter(node => !node.closest('[hidden]'));
        if (controls.length) { event.preventDefault(); const i = controls.indexOf(document.activeElement); controls[(i + (event.key === 'ArrowDown' ? 1 : -1) + controls.length) % controls.length].focus(); }
      }
      if (event.key === 'Tab') {
        const controls = [...menu.querySelectorAll('input:not(:disabled),button:not(:disabled)')].filter(node => !node.closest('[hidden]'));
        if ((event.shiftKey && event.target === controls[0]) || (!event.shiftKey && event.target === controls.at(-1))) close();
      }
    }, { capture: managed });
    listen(search, 'input', () => {
      if (!options.load) { paint(); return; }
      clearTimeout(timer); controller?.abort(); version++; page = 1; rows = []; clear(); message(t('Recherche…'));
      timer = setTimeout(() => load(), 250);
    });
    toggle.setAttribute('aria-disabled', String(!!options.disabled));
    if ('disabled' in toggle) toggle.disabled = !!options.disabled;
    rows = options.items || []; paint();
    const api = { open, close, update(next) {
      options = next; selected = String(next.value ?? ''); rows = next.items || [];
      selection.clear();(next.selectedItems||[]).forEach(row=>selection.set(valueOf(row),row));(next.values||[]).forEach(value=>selection.set(String(value),rows.find(row=>valueOf(row)===String(value))||{value,label:String(value)}));
      search.closest('.search-li').hidden=options.searchable===false;
      toggle.disabled=!!options.disabled;toggle.setAttribute('aria-disabled',String(toggle.disabled));
      paintToggle(rows.find(row => valueOf(row) === selected));
      paint();
      window.CrmNextHooks?.get('departureCalendar')?.mountDeparture(host, options);
    }, destroy() { disposed = true; version++; clearTimeout(timer); controller?.abort(); detachedObserver?.disconnect(); close(); listeners.abort(); } };
    if (options.floating) {
      detachedObserver = new MutationObserver(() => { if (!host.isConnected) api.destroy(); });
      detachedObserver.observe(host.ownerDocument.body,{childList:true,subtree:true});
    }
    host.__reservationDropdown = api;
    window.CrmNextHooks?.get('departureCalendar')?.mountDeparture(host, options);
    return api;
  }
  function create(host, options) {
    host.classList.add('dropdown');
    host.innerHTML = '<button type="button" class="btn dropdown-toggle" data-bs-toggle="dropdown">'+t('Choisir')+'</button><ul class="dropdown-menu"><li class="search-li"><div class="form-check search-container"><input type="search" class="form-control" placeholder="'+t('Filtrer')+'" autocomplete="off"></div></li></ul>';
    return mount(host, options);
  }
  window.CrmNextReservationDropdown = { mount, create };

  // A panel-only lookup preference. It never writes the lead or relaxes seat checks.
  function editionScope(root) {
    return root.__editionScope ||= { all: false, requests: {} };
  }
  function resetEditionScope(root, leadId) {
    const previous = editionScope(root);
    Object.values(previous.requests).forEach(request => request.abort());
    root.__editionScope = { leadId, all: previous.leadId === leadId && previous.all, requests: {} };
  }
  function bindEditionScope(root, reload) {
    const scope = editionScope(root);
    root.querySelectorAll('.lead_trip_dropdown,.lead_date_dropdown').forEach(host => {
      let button = host.querySelector('[data-lead-edition-filter]');
      if (!button) {
        button = document.createElement('button');
        button.type = 'button'; button.className = 'crm-edition-scope-switch';
        button.dataset.leadEditionFilter = ''; button.setAttribute('role', 'switch');
        button.innerHTML = '<span class="crm-edition-scope-switch__track" aria-hidden="true"></span><span>'+t('Inclure les départs passés ou indisponibles')+'</span>';
        host.querySelector('.search-li')?.append(button);
        host.querySelector('.dropdown-toggle')?.setAttribute('data-bs-auto-close', 'outside');
      }
      button.setAttribute('aria-checked', String(!!scope.all));
      button.onclick = event => {
        event.preventDefault(); event.stopPropagation();
        scope.all = !scope.all;
        Object.values(scope.requests).forEach(request => request.abort());
        bindEditionScope(root, reload);
        reload();
      };
    });
  }
  async function fetchEditionChoices(root, kind, params, render) {
    const scope = editionScope(root), request = new AbortController();
    scope.requests[kind]?.abort(); scope.requests[kind] = request;
    params.set('only_available', scope.all ? 'false' : 'true');
    const host = root.querySelector(kind === 'trips' ? '.lead_trip_dropdown' : '.lead_date_dropdown');
    host?.setAttribute('aria-busy', 'true');
    host?.querySelector('.crm-edition-scope-error')?.remove();
    try {
      // Through the shared transport (#1187), with the form's own payload and nonce.
      const data = await window.CrmNextTransport.read(params.get('action') || '', params, request.signal, 'POST', {nonce: params.get('nonce') || undefined, object: true, messages: {failed: t('Chargement impossible.')}});
      if (request.signal.aborted || root.__editionScope !== scope || scope.requests[kind] !== request || !root.isConnected) return;
      render(data);
    } catch (error) {
      if (request.signal.aborted || root.__editionScope !== scope || scope.requests[kind] !== request) return;
      const notice = document.createElement('div');
      notice.className = 'crm-reservation-status crm-edition-scope-error'; notice.setAttribute('role', 'status');
      notice.textContent = t('Chargement impossible. Réessayez avec le sélecteur.');
      host?.querySelector('.search-li')?.append(notice);
    } finally {
      if (root.__editionScope === scope && scope.requests[kind] === request) host?.removeAttribute('aria-busy');
    }
  }
  window.CrmNextReservationScope = { reset: resetEditionScope, bind: bindEditionScope, fetch: fetchEditionChoices };
})();
