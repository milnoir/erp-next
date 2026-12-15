/* « Docs » (#668): the classic /CRM/docs page. Without ?doc= it lists the guides this person may open (each has its own
   docs.<slug> right, as on the classic page); ?doc=<slug> opens one guide, whose content is its classic partial rendered
   by the server, unchanged. Read through triplan_next_docs (read; doc). An unknown slug gives the list, as the classic
   page. Cards and « Tous les documents » are real links: a guide opens as its own page and its page right is checked
   again there. A guide's tables sit in their own region; those of four columns or more scroll sideways there on narrow
   screens. Nothing is written. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_docs';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const classes = value => String(value || '').split(/\s+/).filter(name => /^fa-[a-z0-9-]+$/.test(name)).join(' ');
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.', failed:'Documentation indisponible. Réessayez.'};

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const base = String(options.baseUrl || '/CRM/');
    const url = slug => base+'docs'+(slug ? '?doc='+encodeURIComponent(slug) : '');
    const events = new AbortController();
    let reading = null, dead = false, data = null, failure = '';

    function card(guide) {
      return '<li><a class="docs-card" href="'+esc(url(guide.slug))+'"><span class="docs-icon"><i class="'+esc(classes(guide.icon))+'" aria-hidden="true"></i></span>'
        +'<span class="docs-card-text"><strong>'+esc(guide.title)+'</strong><span>'+esc(guide.summary)+'</span></span>'
        +'<span class="docs-card-cta"><span>Lire</span>'+icon('arrow-right')+'</span></a></li>';
    }

    function list(guides) {
      return '<div class="docs-page"><header class="docs-head"><p class="docs-eyebrow">'+icon('book')+'Documentation</p><h1>Docs</h1>'
        +'<p>Documentation des fonctionnalités du CRM Triplan.</p></header>'
        +(guides.length ? '<ul class="docs-grid" aria-label="Documents">'+guides.map(card).join('')+'</ul>'
          : '<div class="empty-state docs-empty">'+icon('book')+'<strong>Aucun document</strong><p>Aucun document ne vous est ouvert.</p></div>')+'</div>';
    }

    function guide(entry) {
      return '<div class="docs-page"><a class="docs-back" href="'+esc(url(''))+'">'+icon('arrow-left')+'Tous les documents</a>'
        +'<article class="docs-article" aria-labelledby="docs-title"><header class="docs-article-head"><span class="docs-icon"><i class="'+esc(classes(entry.icon))+'" aria-hidden="true"></i></span>'
        +'<h1 id="docs-title">'+esc(entry.title)+'</h1></header><div class="docs-body">'+entry.html+'</div></article></div>';
    }

    /** A guide's wide tables scroll in their own focusable region instead of widening the page. */
    function contain() {
      host.querySelectorAll('.docs-body table').forEach(table => {
        if (table.parentElement.classList.contains('docs-table')) return;
        const region = document.createElement('div');
        // Four columns or more keep a readable width and scroll; narrower tables fit the screen.
        region.className = 'docs-table'+((table.rows[0]?.cells.length || 0) >= 4 ? ' is-wide' : '');
        region.tabIndex = 0; region.setAttribute('role', 'region');
        let heading = table.previousElementSibling;
        while (heading && !/^H[2-4]$/.test(heading.tagName)) heading = heading.previousElementSibling;
        region.setAttribute('aria-label', heading ? 'Tableau : '+heading.textContent.trim() : 'Tableau');
        table.before(region); region.append(table);
        table.querySelectorAll('code').forEach(breakable);
      });
    }

    /** Hook and code names in a table break only after « _ », « . », « - » or « / », never every few letters.
        <wbr> adds no character, so a copied name stays exact. */
    function breakable(code) {
      const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT), texts = [];
      while (walker.nextNode()) texts.push(walker.currentNode);
      texts.forEach(text => {
        const parts = text.data.replace(/[_./-]+(?=[^_./-])/g, '$&').split('');
        if (parts.length < 2) return;
        const pieces = document.createDocumentFragment();
        parts.forEach((part, index) => { if (index) pieces.append(document.createElement('wbr')); pieces.append(part); });
        text.replaceWith(pieces);
      });
    }

    function render() {
      if (!data) {
        host.innerHTML = failure
          ? '<div class="empty-state docs-error">'+icon('triangle-exclamation')+'<strong>Documentation indisponible</strong><p>'+esc(failure)+'</p><button type="button" class="button" data-docs-retry>Réessayer</button></div>'
          : '<div class="docs-loading" role="status" aria-busy="true">Chargement de la documentation…</div>';
        return;
      }
      host.innerHTML = data.guide ? guide(data.guide) : list(Array.isArray(data.guides) ? data.guides : []);
      contain();
    }

    async function load() {
      reading?.abort(); reading = new AbortController();
      const signal = reading.signal;
      data = null; failure = ''; render();
      try {
        const result = await transport().read(ACTION, {operation:'read', doc:String(options.doc || '')}, signal, 'POST', {object:true, messages});
        if (dead || signal.aborted) return;
        data = result;
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        failure = error.message || messages.failed;
      }
      render();
    }

    host.addEventListener('click', event => { if (event.target.closest('[data-docs-retry]')) void load(); }, {signal:events.signal});
    const ready = load();
    return {ready, destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextDocs = {mount};
})();
