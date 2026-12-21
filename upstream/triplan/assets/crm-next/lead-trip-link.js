/* « Même expérience que » on a YouVIP or Business request (#1442): the group-trip destination its private trip repeats,
   so the trip counts in its accompagnateurs' experience (and, later, the field app shows that destination). Its own read
   and write (triplan_next_trip_link), outside the record's lease: organisateurs set it although the rest of the request
   is read-only for them. The server says who may change it. Never shown to the customer. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const LABEL = 'Même expérience que';
  const available = record => ['vip','business'].includes(record?.pipeline) && !record.trashed && Number(record.id) > 0;

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = false, editing = false, working = false, destroyed = false, generation = 0, loadedFor = 0, markup = '';
    // The destination being saved: the list keeps it while the save runs and after a failure, for a retry.
    let choice = null;
    const request = values => (options.request || window.TriplanNextActions.request)('triplan_next_trip_link', values);
    const id = () => Number(record.id);
    host.classList.add('trip-link');
    const button = (action, glyph, label, disabled=false) => '<button type="button" class="icon-button" data-trip-link="'+action+'" aria-label="'+esc(label)+'" title="'+esc(label)+'"'+(disabled?' disabled':'')+'>'+icon(glyph)+'</button>';

    function value() {
      if (!data) return '<span class="value-field">'+(loading ? 'Chargement…' : '—')+'</span>';
      if (!editing) return '<span class="value-field">'+esc(data.destination?.label || 'Aucune')+'</span>';
      const current = Number(data.destination?.id) || 0, picked = choice ?? current, choices = data.choices || [];
      // A linked destination no longer published stays selectable until it is changed.
      const items = current && !choices.some(item => Number(item.id) === current) ? [data.destination, ...choices] : choices;
      // aria-label too: CRM Next's dropdown takes its name from it (controls.js labelFor), not from aria-labelledby.
      return '<select data-trip-link-select aria-labelledby="trip-link-'+id()+'" aria-label="'+esc(LABEL)+'"'+(working ? ' disabled' : '')+'><option value="0">Aucune</option>'
        + items.map(item => '<option value="'+Number(item.id)+'"'+(Number(item.id) === picked ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select>';
    }
    function actions() {
      if (!data) return error ? button('retry', 'rotate', 'Recharger le lien', loading) : '';
      if (!data.editable) return '';
      return editing ? button('save', 'check', 'Enregistrer le lien', working) + button('cancel', 'xmark', 'Annuler la modification du lien', working)
        : button('edit', 'pen', 'Modifier le lien « '+LABEL+' »');
    }
    function render() {
      if (destroyed) return;
      host.hidden = !available(record);
      if (host.hidden) return;
      const next = '<div class="field"><span id="trip-link-'+id()+'">'+LABEL+'</span><div class="trip-link-row">'+value()+'<span class="trip-link-actions">'+actions()+'</span></div></div>'
        + '<p class="trip-link-feedback" role="'+(error ? 'alert' : 'status')+'" aria-live="polite"'+(error ? '' : ' hidden')+'>'+esc(error)+'</p>';
      if (next === markup) return;
      const active = document.activeElement;
      const focused = host.contains(active) ? active.dataset.tripLink || (active.hasAttribute('data-trip-link-select') || active.closest('.choice-control') ? 'select' : '') : '';
      markup = next; host.innerHTML = next;
      host.setAttribute('aria-busy', String(loading || working));
      if (editing && (focused === 'select' || focused === 'edit')) focusSelect();
      else if (focused) host.querySelector('[data-trip-link="'+(editing ? focused : 'edit')+'"]')?.focus({preventScroll:true});
    }
    // Explicit: Safari does not focus a clicked button, so the re-render cannot follow it.
    const focus = selector => host.querySelector(selector+':not(:disabled)')?.focus({preventScroll:true});
    // CRM Next swaps the select for its own dropdown and hides it (controls.js, through a MutationObserver), except on
    // phones: focus whichever shows, once that has run.
    const focusSelect = () => setTimeout(() => {
      const select = host.querySelector('[data-trip-link-select]:not(:disabled)');
      if (destroyed || !editing || !select) return;
      ((select.classList.contains('choice-native-hidden') && select.parentElement.querySelector('.choice-control .dropdown-toggle')) || select).focus({preventScroll:true});
    }, 0);
    async function load() {
      if (destroyed || !available(record) || working) return;
      const ticket = ++generation; loading = true; error = ''; render();
      try {
        const result = await request({operation:'context', lead_id:id()});
        if (destroyed || ticket !== generation) return;
        data = result; loadedFor = id();
      } catch (failure) {
        if (destroyed || ticket !== generation) return;
        error = failure.message || 'Lien indisponible.';
      } finally {
        if (ticket === generation) { loading = false; render(); }
      }
    }
    async function save() {
      const select = host.querySelector('[data-trip-link-select]');
      if (!select || working || !data?.editable) return;
      const destination = Number(select.value) || 0;
      if (destination === (Number(data.destination?.id) || 0)) { editing = false; render(); return; }
      choice = destination; working = true; error = ''; render(); options.onChange?.();
      let saved = false;
      try {
        data = await request({operation:'save', lead_id:id(), destination:String(destination), version:String(data.version ?? '')});
        editing = false; choice = null; saved = true;
        options.notify?.(data.destination ? 'Lien enregistré : '+data.destination.label+'.' : 'Lien retiré.');
      } catch (failure) {
        error = failure.message || 'Le lien n’a pas pu être enregistré.';
        // A link changed meanwhile: read it again, keep the message.
        if (failure.status === 409 || /changé/.test(error)) { const message = error; working = false; editing = false; choice = null; await load(); error = message; }
      } finally {
        working = false;
        if (!destroyed) {
          // Back to the pen, or to the list after a failure, unless the user has moved on meanwhile.
          const active = document.activeElement, lost = !active || active === document.body || host.contains(active);
          render(); if (lost) { if (editing) focusSelect(); else focus('[data-trip-link="edit"]'); }
          options.onChange?.();
        }
      }
    }
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-trip-link]');
      if (!target || target.disabled) return;
      const action = target.dataset.tripLink;
      if (action === 'retry') void load();
      else if (action === 'edit') { editing = true; choice = null; error = ''; render(); focusSelect(); }
      else if (action === 'cancel') { editing = false; choice = null; error = ''; render(); focus('[data-trip-link="edit"]'); }
      else if (action === 'save') void save();
    });
    host.addEventListener('keydown', event => {
      if (event.key === 'Escape' && editing && !working) { event.stopPropagation(); editing = false; choice = null; render(); focus('[data-trip-link="edit"]'); }
    });
    render();
    if (available(record)) void load();
    return {
      sync(next) { const changed = Number(next?.id) !== id(); record = next; if (changed) { data = null; editing = false; choice = null; error = ''; } render(); if (available(record) && (changed || (!data && !loading && !error && loadedFor !== id()))) void load(); },
      busy: () => working,
      hasDraft: () => editing && Number(host.querySelector('[data-trip-link-select]')?.value || 0) !== (Number(data?.destination?.id) || 0),
      destroy() { destroyed = true; generation++; return true; },
    };
  }
  window.TriplanNextTripLink = {mount};
})();
