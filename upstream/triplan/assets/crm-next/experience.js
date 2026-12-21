/* Accompagnateur experience (#1431, RH-26), read only: every destination a person has done, with their trips, repérages
   and the date of the last one, counted on the server from the CRM's assignments (past, non-cancelled group trips).
   - section(host, {load}): the « Expérience » card of a member's record in « Accompagnateurs » (operation experience of
     triplan_field_team).
   - mount(host): « Mon expérience », the signed-in person's own, through the personal operation my_experience of
     triplan_next_personal, which serves only the signed-in account. Its page shell is « Ma paie »'s. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const day = value => value ? new Date(value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'numeric'}) : '—';
  const SOURCE = 'Voyages terminés et non annulés, d’après les équipes enregistrées dans le CRM.';
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé.', failed:'Expérience indisponible. Réessayez.'};

  function valid(result) {
    if (!Array.isArray(result?.destinations)) throw Error('Réponse incomplète.');
    return result.destinations;
  }

  // The unit shows only in a narrow card, where each row reads « 33 voyages · 0 repérage · 14 nov. 2025 » under its name.
  const count = (value, unit) => { const n = Number(value || 0); return n+'<span class="exp-unit"> '+unit+(n > 1 ? 's' : '')+'</span>'; };

  function table(rows, empty) {
    if (!rows.length) return '<p class="exp-empty">'+esc(empty)+'</p>';
    return '<div class="exp-table-wrap"><table class="exp-table"><thead><tr><th scope="col">Destination</th><th scope="col" class="is-number">Voyages</th>'
      +'<th scope="col" class="is-number">Repérages</th><th scope="col">Dernier voyage</th></tr></thead><tbody>'
      +rows.map(row => '<tr><th scope="row">'+esc(row.nom)+'</th><td class="is-number">'+count(row.trips, 'voyage')+'</td><td class="is-number">'+count(row.reperage, 'repérage')+'</td>'
        +'<td>'+esc(day(row.last))+'</td></tr>').join('')+'</tbody></table></div>';
  }

  const loading = label => '<div class="exp-loading" aria-hidden="true"><span class="skeleton-bar" style="width:55%"></span><span class="skeleton-bar" style="width:80%"></span></div><p class="visually-hidden" role="status">'+esc(label)+'</p>';
  const failed = (message, retry) => '<div class="exp-error" role="alert">'+icon('triangle-exclamation')+'<p>'+esc(message)+'</p><button type="button" class="button" '+retry+'>Réessayer</button></div>';

  /** The record's card: read when the card mounts, again when another member's record reuses it. */
  function section(host, {id, load}) {
    const body = host.querySelector('[data-experience-body]');
    let reading = null, current = String(id), dead = false;
    async function read() {
      reading?.abort();
      const request = reading = new AbortController();
      body.innerHTML = loading('Chargement de l’expérience…');
      let html;
      try { html = table(valid(await load(current, {signal:request.signal})), 'Aucun voyage terminé dans le CRM.')+'<p class="exp-note">'+esc(SOURCE)+'</p>'; }
      catch (error) { html = failed(error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed), 'data-experience-retry'); }
      if (dead || reading !== request) return;
      reading = null;
      body.innerHTML = html;
    }
    host.addEventListener('click', event => { if (event.target.closest('[data-experience-retry]')) void read(); });
    void read();
    return {sync(record) { if (record && String(record.id) !== current) { current = String(record.id); void read(); } }, destroy() { dead = true; reading?.abort(); }};
  }

  /** « Mon expérience ». */
  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const events = new AbortController();
    let rows = null, failure = '', reading = null, dead = false;
    function paint() {
      if (dead) return;
      const body = failure ? '<section class="card al-card">'+failed(failure, 'data-exp-retry')+'</section>'
        : !rows ? '<section class="card al-card">'+loading('Chargement de votre expérience…')+'</section>'
        : '<section class="card al-card exp-card">'+table(rows, 'Aucun voyage terminé dans le CRM pour le moment.')+'</section>';
      host.innerHTML = '<div class="al-page exp-page"><header class="al-head"><div><p class="al-eyebrow">'+icon('route')+'Personnel</p><h1>Mon expérience</h1>'
        +'<p>'+esc(SOURCE)+'</p></div></header>'+body+'</div>';
    }
    async function load() {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController();
      failure = ''; rows = null; paint();
      try {
        const next = valid(await transport().read('triplan_next_personal', {operation:'my_experience'}, request.signal, 'POST', {object:true, messages, timeout:30000}));
        if (dead || reading !== request) return;
        rows = next;
      } catch (error) {
        if (dead || reading !== request) return;
        failure = error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
      }
      reading = null;
      paint();
    }
    host.addEventListener('click', event => { if (event.target.closest('[data-exp-retry]')) void load(); }, {signal:events.signal});
    const ready = load();
    return {ready, busy:() => !!reading, reload:() => load(), destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextExperience = {table, section, mount};
})();
