/* « Migrations & corrections techniques » in CRM Next (#668): the classic /CRM/data-recovery DRY / Recovery tools over
   their unchanged endpoints (right developer-settings.data-recovery; each action also requires an administrator).
   One tool at a time from a tablist; every panel is rendered once and only hidden, so switching tools keeps the
   chosen files, signed plans, resume points and loops running. #tool opens a tool (the classic anchors), and the
   old #client-duplicates and #explicit-sources anchors open their own pages.
   - Historical evaluations (data-recovery-evaluations.js): trip names, editions, guides, questions, final import and
     the editions' guides, over data_recovery_evaluation_destinations / _editions / _migration.
   - « Hébergements des éditions » (administrators, as the classic page): a reviewed, resumable accommodation backfill
     over data_recovery_edition_accommodation (catalog, dry, apply in batches with pause and resume).
   - « Numéros de téléphone » and « Statuts des contacts »: DRY report then a reviewed file applied, over
     data_recovery_lead_phones_* (Excel, batched DRY) and data_recovery_contacts_* (CSV). */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const MAX_BYTES = 5242880;
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const MESSAGES = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès refusé ou session expirée. Rechargez la page.',
    failed:'Le traitement a échoué. Réessayez.', uncertain:'Résultat du lot inconnu. Reprenez : les éléments déjà traités seront reconnus.'};
  const TOOLS = [
    {id:'evaluation-destinations', group:'Évaluations historiques', title:'1. Noms de voyages', hint:'Corriger les noms courts', icon:'map-location-dot', kind:'destinations'},
    {id:'evaluation-editions', title:'2. Éditions', hint:'Vérifier voyage + départ', icon:'calendar-check', kind:'editions'},
    {id:'evaluation-guides', title:'3. Accompagnateurs', hint:'Noms et affectations', icon:'user-check', kind:'migration', stage:'guides'},
    {id:'evaluation-questions', title:'4. Questions', hint:'Associer ou ignorer les colonnes', icon:'list-check', kind:'migration', stage:'questions'},
    {id:'evaluation-import', title:'5. Import', hint:'DRY final et Recovery', icon:'file-import', kind:'migration', stage:'import'},
    {id:'evaluation-assignments', title:'Accompagnateurs des éditions', hint:'Recovery depuis l’Excel final', icon:'users', kind:'migration', stage:'assignments'},
    {id:'edition-accommodation', group:'Prestataires des éditions', title:'Hébergements des éditions', hint:'Affectation en masse', icon:'bed', kind:'accommodation', admin:true},
    {id:'lead-phones', group:'Leads et contacts', title:'Numéros de téléphone', hint:'DRY et corrections Excel', icon:'phone', kind:'run', run:'lead_phones'},
    {id:'contact-statuses', title:'Statuts des contacts', hint:'DRY et corrections CSV', icon:'user-check', kind:'run', run:'contacts'},
  ];
  // Panel header and steps of the generic file tools; other panels share the same parts.
  const head = (iconName, title, subtitle, format, id) => '<header class="rec-head"><span class="rec-icon" aria-hidden="true">'+icon(iconName)+'</span><div><h2'+(id ? ' id="'+id+'"' : '')+'>'+esc(title)+'</h2>'
    +(subtitle ? '<p>'+esc(subtitle)+'</p>' : '')+'</div>'+(format ? '<span class="rec-format">'+esc(format)+'</span>' : '')+'</header>';
  const step = (n, title, body, key = '') => '<li class="rec-step"'+(key ? ' data-rec-step="'+key+'"' : '')+'><span class="rec-step-number" aria-hidden="true">'+n+'</span><h3>'+esc(title)+'</h3>'+body+'</li>';
  const fileInput = (attribute, accept, label, button) => '<label class="rec-file"><input type="file" '+attribute+' accept="'+accept+'" aria-label="'+esc(label)+'">'
    +'<span class="button">'+icon('file-arrow-up')+'<span>'+esc(button)+'</span></span><span class="rec-file-name" '+attribute+'-name>Aucun fichier sélectionné</span></label>';

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const baseUrl = options.baseUrl || '/CRM/', allowed = page => !options.allowedPages?.length || options.allowedPages.includes(page);
    const tools = TOOLS.filter(tool => !tool.admin || options.admin);
    const events = new AbortController(), signal = events.signal;
    const controllers = new Map(), running = new Set();
    let current = '', destroyed = false;

    async function request(action, values = {}, write = false) {
      if (options.request) return options.request(action, values, write);
      return window.CrmNextTransport.read(action, values, undefined, 'POST', {object:true, write, messages:MESSAGES});
    }
    function download(blob, filename) {
      if (options.download) return options.download(blob, filename);
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    const bytes = base64 => Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const xlsxBlob = base64 => new Blob([bytes(base64)], {type:XLSX});
    // Shared by the evaluation tools (data-recovery-evaluations.js).
    const context = {request, download, xlsxBlob, esc, icon, head, step, fileInput, notice, confirm, MAX_BYTES, XLSX,
      busy:(id, value) => { value ? running.add(id) : running.delete(id); paintRunning(id); },
      refresh:root => window.PrototypeControls?.enhance?.(root),
      link:(page, hash = '') => allowed(page) ? baseUrl+page+hash : '',
      goto:id => { if (activate(id)) host.querySelector('#rec-'+id)?.focus({preventScroll:true}); }};

    let group = '';
    const nav = tools.map(tool => {
      const label = tool.group && tool.group !== group ? '<p class="rec-group" role="presentation">'+esc(tool.group)+'</p>' : '';
      group = tool.group || group;
      return label+'<button type="button" role="tab" id="rec-tab-'+tool.id+'" aria-selected="false" aria-controls="rec-'+tool.id+'" tabindex="-1" data-rec-tool="'+tool.id+'">'
        +icon(tool.icon)+'<span><strong>'+esc(tool.title)+'</strong><small>'+esc(tool.hint)+'</small><small class="rec-running" data-rec-running hidden>Traitement en cours…</small></span></button>';
    }).join('');
    host.innerHTML = '<div class="dry-page rec-page"><div class="rec-layout">'
      + '<nav class="rec-nav" aria-label="Outils DRY et Recovery"><div role="tablist" aria-label="Choisir un outil" aria-orientation="vertical">'+nav+'</div></nav>'
      + '<div class="rec-panels">'+tools.map(tool => '<section class="card rec-panel" id="rec-'+tool.id+'" role="tabpanel" tabindex="-1" aria-labelledby="rec-tab-'+tool.id+'" data-rec-panel="'+tool.id+'" hidden></section>').join('')+'</div>'
      + '</div></div>';
    const tabs = [...host.querySelectorAll('[data-rec-tool]')], tablist = host.querySelector('[role="tablist"]');
    const panelOf = id => host.querySelector('[data-rec-panel="'+id+'"]');
    function paintRunning(id) {
      const tab = tabs.find(item => item.dataset.recTool === id);
      if (!tab) return;
      tab.classList.toggle('is-running', running.has(id));
      tab.querySelector('[data-rec-running]').hidden = !running.has(id);
    }
    // On a narrow page the tool list is a horizontal strip: keep the chosen tool visible in it.
    function reveal() {
      if (tablist.getAttribute('aria-orientation') === 'horizontal') tabs.find(tab => tab.dataset.recTool === current)?.scrollIntoView?.({block:'nearest', inline:'nearest'});
    }
    function select(id) {
      if (!tools.some(tool => tool.id === id)) return false;
      current = id;
      tabs.forEach(tab => { const active = tab.dataset.recTool === id; tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1; });
      tools.forEach(tool => { panelOf(tool.id).hidden = tool.id !== id; });
      reveal();
      return true;
    }
    function activate(id) {
      if (!select(id)) return false;
      history.replaceState(history.state, '', location.pathname+location.search+'#'+id);
      return true;
    }
    function fromHash() {
      const hash = location.hash.slice(1);
      if (hash === 'client-duplicates' || hash === 'explicit-sources') { location.replace(baseUrl+hash); return; }
      select(hash);
    }

    // ── DRY report then reviewed file (phones: Excel, batched; contacts: CSV) ──
    const RUNS = {
      lead_phones: {prefix:'data_recovery_lead_phones', batched:true, excel:true,
        confirm:'Appliquer les téléphones corrigés de ce fichier aux leads et à leurs contacts liés ? Les autres leads de ces contacts afficheront aussi le nouveau numéro.'},
      contacts: {prefix:'data_recovery_contacts', confirm:'Appliquer ce CSV va modifier l’attribut email vérifié et le statut des contacts concernés. Continuer ?'},
    };
    const LABELS = {scanned:'leads analysés', flagged:'anomalies', suggested:'corrections proposées', manual:'à vérifier manuellement', updated:'leads corrigés', unchanged:'déjà corrects',
      skipped:'ignorés', invalid:'numéros invalides', conflict:'conflits', stale:'fiches modifiées', error:'erreurs'};
    const stats = (node, summary, labels = LABELS) => { node.innerHTML = Object.entries(summary || {}).map(([key, value]) => '<span class="rec-stat"><strong>'+esc(value)+'</strong> '+esc(labels[key] || key)+'</span>').join(''); node.hidden = !node.innerHTML; };
    function runPanel(panel, tool) {
      const phones = tool.run === 'lead_phones';
      panel.innerHTML = phones
        ? head('phone', 'Corriger les numéros de téléphone', 'Téléphones des leads avec un indicatif répété ou plus de 10 chiffres hors indicatif.', 'Excel · .xlsx')
          + '<ol class="rec-steps">'
          + step(1, 'Télécharger le rapport', '<p>Analysez les leads pour obtenir uniquement les anomalies et les numéros proposés.</p><button type="button" class="button" data-rec-dry>'+icon('download')+'<span>Analyser et télécharger</span></button><small>DRY · Aucune modification des données</small>', 'download')
          + step(2, 'Vérifier dans Excel', '<p>Comparez le numéro original aux <strong>deux colonnes jaunes</strong> : un seul numéro et un seul indicatif corrigés, communs au lead et à son contact.</p><ul><li><strong>Numéro corrigé :</strong> 9 à 10 chiffres, sans indicatif. Retirez le 0 initial d’un numéro de 10 chiffres.</li><li><strong>Indicatif corrigé :</strong> par exemple +212.</li></ul><small>Numéro corrigé vide = ligne ignorée</small>', 'review')
          + step(3, 'Importer et appliquer', '<p>Importez le fichier vérifié : ces deux valeurs mettent à jour le lead et son contact lié. Un rapport de résultats sera téléchargé.</p>'
            + fileInput('data-rec-file', '.xlsx,'+XLSX+',.csv,text/csv', 'Choisir le fichier Excel des téléphones corrigés', 'Choisir le fichier corrigé')
            + '<button type="button" class="button primary" data-rec-apply disabled>'+icon('check')+'<span>Appliquer les corrections</span></button><small>Recovery · Excel ou ancien CSV · 5 Mo max.</small>', 'apply')
          + '</ol>'
        : head('user-check', 'Mettre à jour les statuts des contacts', 'Vérification de l’email et statut nouveau, intéressé ou client.', 'DRY / Recovery · CSV')
          + '<ol class="rec-steps">'
          + step(1, 'Télécharger le rapport', '<p>Analysez les comptes liés, les leads et les paiements pour calculer les statuts proposés.</p><button type="button" class="button" data-rec-dry>'+icon('download')+'<span>Analyser et télécharger</span></button><small>DRY · Rapport CSV</small>', 'download')
          + step(2, 'Vérifier le fichier', '<p>Vérifiez la confirmation d’email et le statut proposé de chaque contact. Ajustez les valeurs si nécessaire.</p><small>Conservez les IDs et les en-têtes du rapport.</small>', 'review')
          + step(3, 'Importer et appliquer', '<p>Le fichier vérifié met à jour la confirmation d’email et le statut des contacts.</p>'
            + fileInput('data-rec-file', '.csv,text/csv', 'Choisir le fichier CSV des contacts corrigés', 'Choisir le CSV corrigé')
            + '<button type="button" class="button primary" data-rec-apply disabled>'+icon('check')+'<span>Appliquer les corrections</span></button>', 'apply')
          + '</ol>';
      panel.insertAdjacentHTML('beforeend', '<p class="dry-message" data-rec-progress role="status" aria-live="polite" hidden></p><div class="rec-stats" data-rec-summary role="status" aria-live="polite" hidden></div>'
        + (phones ? '<details class="dry-help"><summary>À savoir avant de corriger</summary>'
          + '<p>Le DRY analyse uniquement le numéro enregistré dans le lead (<code>lead_phone</code>). Les champs téléphone du contact ne servent pas à sélectionner les leads. Si le numéro du lead est correct, le lead est exclu du rapport.</p>'
          + '<p>Ce numéro contient normalement un indicatif pays : le DRY en écarte un seul pour compter les chiffres restants. Par exemple, +212612345678 est accepté ; +212212612345678 est signalé. Les espaces et la ponctuation ne comptent pas comme chiffres. Un numéro national de 9 à 10 chiffres qui commence simplement par 212 reste accepté.</p>'
          + '<p>La correction met à jour le lead et son contact lié : les autres leads de ce contact afficheront aussi son nouveau numéro. Utilisez la même correction pour toutes les lignes d’un même contact, ou videz les lignes à ignorer.</p>'
          + '<p>La colonne <code>original_phone</code> montre le numéro du lead tel qu’il a été enregistré, avec ses préfixes. Les propositions de correction viennent de ce numéro. Vérifiez les deux colonnes jaunes avant l’import ; les cas ambigus restent à compléter manuellement.</p>'
          + '<p>Modifiez uniquement les deux colonnes jaunes. Les valeurs brutes et les références de contrôle restent dans des colonnes masquées : ne les modifiez pas et ne les supprimez pas. Utilisez le fichier sur le site où il a été exporté. Les fiches modifiées depuis l’export sont ignorées. Les numéros et indicatifs sont des cellules texte : saisissez directement les chiffres, sans conversion ni choix de séparateur. Conservez le format .xlsx (5 Mo maximum). Les anciens rapports Excel et CSV restent acceptés.</p></details>'
          + (context.link('whatsapp') ? '<div class="rec-next">'+icon('comment-dots')+'<span><strong>Des évaluations à relancer ?</strong> Réutilisez ce rapport comme filtre dans le journal WhatsApp.</span><a class="button" href="'+esc(context.link('whatsapp', '#whatsapp-logs'))+'">Ouvrir les messages '+icon('arrow-right')+'</a></div>' : '')
          : '<details class="dry-help"><summary>Détail des colonnes du rapport</summary><p><code>contact_id</code> identifie le contact, <code>email_verified</code> indique si son email est confirmé et <code>predicted_status</code> contient le statut à appliquer. Conservez le format CSV.</p></details>'));
      const config = RUNS[tool.run], q = key => panel.querySelector('[data-rec-'+key+']');
      const dry = q('dry'), file = q('file'), apply = q('apply'), progress = q('progress'), summaryNode = q('summary');
      let busy = false, writing = false;
      const say = (text, error = false) => { progress.textContent = text; progress.hidden = !text; progress.dataset.tone = error ? 'error' : ''; };
      const complete = (key, value) => panel.querySelector('[data-rec-step="'+key+'"]').classList.toggle('is-complete', value);
      function setBusy(value) {
        busy = value; dry.disabled = value; file.disabled = value; apply.disabled = value || !file.files?.[0];
        panel.setAttribute('aria-busy', String(value)); context.busy(tool.id, value);
      }
      dry.addEventListener('click', async () => {
        if (busy) return;
        setBusy(true); complete('download', false); summaryNode.hidden = true;
        say(config.batched ? 'Analyse des leads en cours…' : 'Analyse des contacts en cours…');
        try {
          const rows = [], summary = {};
          let cursor = 0, until = 0, done = false, report = null;
          do {
            const data = await request(config.prefix+'_dry', config.batched ? {cursor, until, format:'xlsx'} : {});
            if (destroyed) return;
            if (config.excel) {
              if (!Array.isArray(data.rows)) throw new Error('Actualisez la page, puis relancez le DRY.');
              rows.push(...data.rows);
            } else report = data;
            if (config.batched) {
              Object.entries(data.summary || {}).forEach(([key, value]) => { summary[key] = (summary[key] || 0) + value; });
              done = !!data.done;
              if (!done && !(Number(data.cursor) > cursor)) throw new Error('Analyse interrompue : relancez le DRY.');
              cursor = Number(data.cursor); until = Number(data.until);
              say(summary.scanned+' leads analysés — '+summary.flagged+' anomalies trouvées…');
            } else { Object.assign(summary, data.summary); done = true; }
            stats(summaryNode, summary);
          } while (!done);
          if (config.excel) {
            say('Préparation du fichier Excel…');
            const result = await request(config.prefix+'_export', {rows:JSON.stringify(rows)});
            if (destroyed) return;
            if (!result.xlsx) throw new Error('Échec de création du fichier Excel.');
            download(xlsxBlob(result.xlsx), result.filename || 'report.xlsx');
          } else download(new Blob([report.csv || ''], {type:'text/csv;charset=utf-8;'}), report.filename || 'report.csv');
          const format = config.excel ? 'Excel' : 'CSV';
          say(summary.flagged === 0 ? 'Analyse terminée : aucune anomalie détectée.' : 'Analyse terminée. Vérifiez les corrections dans le fichier '+format+' téléchargé.');
          notice('DRY run terminé. Le rapport '+format+' a été téléchargé.');
          complete('download', true);
        } catch (error) { if (!destroyed) say(error.message || 'Erreur réseau pendant le DRY run.', true); }
        finally { if (!destroyed) setBusy(false); }
      }, {signal});
      file.addEventListener('change', () => {
        const chosen = file.files?.[0];
        q('file-name').textContent = chosen ? chosen.name : 'Aucun fichier sélectionné';
        complete('apply', false); apply.disabled = busy || !chosen;
      }, {signal});
      apply.addEventListener('click', async () => {
        const chosen = file.files?.[0];
        if (busy || !chosen) return;
        if (config.batched && chosen.size > MAX_BYTES) { say('Le fichier doit faire au maximum 5 Mo.', true); return; }
        if (config.excel && !/\.(xlsx|csv)$/i.test(chosen.name)) { say('Choisissez le rapport Excel .xlsx (ou un ancien rapport CSV).', true); return; }
        if (!(await confirm({title:'Appliquer les corrections ?', message:config.confirm, confirmLabel:'Appliquer', cancelLabel:'Annuler', danger:false})) || destroyed) return;
        setBusy(true); writing = true; say('Correction en cours. Gardez cette page ouverte jusqu’au résultat…');
        try {
          let payload;
          if (config.excel && /\.xlsx$/i.test(chosen.name)) { payload = new FormData(); payload.append('workbook', chosen, chosen.name); }
          else payload = {csv:await chosen.text()};
          const result = await request(config.prefix+'_apply', payload, true);
          if (destroyed) return;
          stats(summaryNode, result.summary);
          if (result.xlsx) download(xlsxBlob(result.xlsx), result.filename || 'report.xlsx');
          else if (result.csv) download(new Blob([result.csv], {type:'text/csv;charset=utf-8;'}), result.filename || 'report.csv');
          say(result.message || 'Recovery run terminé.'); notice(result.message || 'Recovery run terminé.');
          complete('apply', true);
        } catch (error) {
          if (!destroyed) say((error.message || 'Erreur réseau pendant le Recovery run.')+' Relancez le DRY pour vérifier l’état des fiches avant de réessayer.', true);
        } finally { writing = false; if (!destroyed) setBusy(false); }
      }, {signal});
      return {pending:() => writing};
    }

    // ── Hébergements des éditions (reviewed, resumable; the server owns the signed plan) ──
    function accommodationPanel(panel, tool) {
      const PAGE = 25;
      panel.innerHTML = head('bed', 'Hébergements des éditions', 'Ajoutez un hébergement aux éditions d’une destination. Les éditions déjà liées sont ignorées.')
        + '<form class="rec-form" data-acc-form novalidate>'
        + '<fieldset class="rec-fieldset"><legend>1. Choisir les éditions</legend><div class="rec-fields">'
        + '<label class="field"><span>Destination</span><select name="destination" required><option value="">Chargement…</option></select></label>'
        + '<label class="field"><span>Hébergement</span><select name="provider" required disabled><option value="">Choisir une destination</option></select></label>'
        + '<label class="field"><span>Période</span><select name="scope"><option value="past">Éditions passées</option><option value="upcoming">En cours et à venir</option><option value="all">Toutes les éditions</option></select></label>'
        + '<label class="field"><span>Départ à partir du</span><input type="date" name="from"></label>'
        + '<label class="field"><span>Départ jusqu’au</span><input type="date" name="to"></label></div></fieldset>'
        + '<fieldset class="rec-fieldset"><legend>2. Définir le lien à créer</legend><div class="rec-fields">'
        + '<label class="field"><span>Statut du lien</span><select name="status" required><option value="">Choisir un statut</option><option>Non traité</option><option>En cours</option><option>Traité</option></select></label>'
        + '<label class="field"><span>Capacité <small>facultatif</small></span><input type="number" name="capacity" min="0" max="999999999" step="1" inputmode="numeric" placeholder="Non renseignée"></label>'
        + '<label class="field"><span>Coût convenu (MAD) <small>facultatif</small></span><input type="number" name="cost" min="0" max="999999999" step="0.01" inputmode="decimal" placeholder="Non renseigné"></label>'
        + '<label class="field"><span>Unité du coût</span><select name="unit"><option value="person">Par personne</option><option value="total">Forfait</option></select></label></div>'
        + '<p class="field-hint">Ces valeurs seront identiques pour les éditions sélectionnées. Laissez capacité et coût vides s’ils sont inconnus ; aucun tarif actuel n’est repris.</p></fieldset>'
        + '<div class="rec-actions"><button type="submit" class="button" data-acc-dry disabled>'+icon('magnifying-glass')+'<span>Prévisualiser (DRY)</span></button><small class="dry-muted">Éditions annulées et liens existants exclus.</small></div></form>'
        + '<p class="dry-message" data-acc-progress role="status" aria-live="polite" hidden></p>'
        + '<div class="rec-review" data-acc-review hidden><h3>3. Vérifier et appliquer</h3><p class="rec-proposal" data-acc-proposal></p><div class="rec-stats" data-acc-summary></div>'
        + '<div class="rec-actions"><label class="rec-check"><input type="checkbox" data-acc-all><span>Toutes les éditions prêtes</span></label><span class="dry-muted" data-acc-count></span>'
        + '<button type="button" class="button" data-acc-export>'+icon('download')+'<span>Rapport CSV</span></button></div>'
        + '<div class="src-table-wrap" role="region" aria-label="Prévisualisation des éditions" tabindex="0"><table class="src-table rec-acc-table"><thead><tr><th scope="col"><span class="sr-only">Sélection</span></th><th scope="col">Édition</th><th scope="col">Départ</th><th scope="col">Résultat</th></tr></thead><tbody data-acc-rows></tbody></table></div>'
        + '<div class="dry-pager"><button type="button" class="icon-button" data-acc-previous aria-label="Page précédente">'+icon('chevron-left')+'</button><span data-acc-page aria-live="polite"></span><button type="button" class="icon-button" data-acc-next aria-label="Page suivante">'+icon('chevron-right')+'</button></div>'
        + '<div class="rec-actions"><button type="button" class="button primary" data-acc-apply disabled>Appliquer la sélection</button><button type="button" class="button" data-acc-pause hidden>Arrêter après ce lot</button></div></div>'
        + '<details class="dry-help"><summary>Fonctionnement du Recovery</summary><p>Le DRY ne modifie aucune donnée. Le Recovery ajoute uniquement les liens manquants et recontrôle les éditions avant chaque écriture. Les prestataires inactifs ou non applicables actuellement restent sélectionnables pour corriger l’historique. Les valeurs par défaut des destinations sont inchangées.</p>'
        + '<p>Le statut Traité permet d’inclure l’hébergement dans les évaluations d’équipe encore ouvertes. Aucun message WhatsApp ou email n’est envoyé par cet outil. Après une interruption, utilisez Reprendre ou relancez le DRY : les éditions déjà corrigées ne seront pas dupliquées. Le plan expire après une heure.</p></details>';
      const q = key => panel.querySelector('[data-acc-'+key+']'), form = q('form'), field = name => form.elements.namedItem(name);
      let report = null, selected = new Set(), page = 0, busy = false, applying = false, started = false, complete = false, pause = false, cursor = 0, selection = [], catalogRequest = 0;
      const call = (mode, input = {}, write = false) => request('data_recovery_edition_accommodation', {mode, input:JSON.stringify(input)}, write);
      const say = (text, error = false) => { const node = q('progress'); node.textContent = text; node.hidden = !text; node.dataset.tone = error ? 'error' : ''; };
      function controls() {
        form.querySelectorAll('input, select, button').forEach(node => { node.disabled = busy; });
        field('provider').disabled = busy || !field('destination').value;
        q('dry').disabled = busy || !field('destination').value || !field('provider').value || !field('status').value;
        panel.setAttribute('aria-busy', String(busy)); context.busy(tool.id, busy);
        q('apply').disabled = busy || complete || !selected.size;
        q('apply').textContent = complete ? 'Recovery terminé' : started ? 'Reprendre' : 'Appliquer '+selected.size+' édition'+(selected.size > 1 ? 's' : '');
        q('pause').hidden = !applying; q('pause').disabled = pause;
        q('all').disabled = busy || started; q('export').disabled = busy && !applying;
        panel.querySelectorAll('[data-acc-select]').forEach(node => { node.disabled = busy || started; });
        context.refresh(form);
      }
      function clear() { report = null; selected.clear(); page = 0; started = complete = false; cursor = 0; selection = []; q('review').hidden = true; say(''); controls(); }
      const STATE_LABELS = {ready:'prêtes', occupied:'déjà liées', canceled:'annulées', invalid:'dates invalides', filtered:'hors période'};
      function render() {
        if (!report) return;
        const pages = Math.max(1, Math.ceil(report.rows.length / PAGE));
        page = Math.min(page, pages - 1);
        const rows = report.rows.slice(page * PAGE, (page + 1) * PAGE);
        q('rows').innerHTML = rows.map(row => '<tr><td data-label="Sélection">'+(row.state === 'ready' || selected.has(row.id)
          ? '<input type="checkbox" data-acc-select="'+Number(row.id)+'" aria-label="Sélectionner '+esc(row.name)+'"'+(selected.has(row.id) ? ' checked' : '')+'>' : '—')+'</td>'
          +'<td data-label="Édition"><strong>'+esc(row.name)+'</strong> <small class="dry-muted">#'+Number(row.id)+'</small></td>'
          +'<td data-label="Départ">'+esc(row.date ? row.date.split('-').reverse().join('/') : '—')+'</td>'
          +'<td data-label="Résultat"><span class="rec-state" data-state="'+esc(row.state)+'">'+esc(row.message)+'</span></td></tr>').join('')
          || '<tr><td colspan="4">Aucune édition dans cette période.</td></tr>';
        q('count').textContent = selected.size+' sélectionnée'+(selected.size > 1 ? 's' : '');
        const ready = report.rows.filter(row => row.state === 'ready').length;
        q('all').checked = selected.size > 0 && selected.size === ready; q('all').indeterminate = selected.size > 0 && selected.size < ready;
        q('page').textContent = (page + 1)+' / '+pages+' · '+report.rows.length+' éditions';
        q('previous').disabled = page === 0; q('next').disabled = page + 1 >= pages;
        q('summary').innerHTML = Object.entries(STATE_LABELS).map(([key, label]) => '<span class="rec-stat"><strong>'+(report.summary?.[key] || 0)+'</strong> '+label+'</span>').join('');
        controls();
      }
      async function catalog(destination = 0) {
        const serial = ++catalogRequest; busy = true; controls(); say('Chargement des destinations et hébergements…');
        try {
          const data = await call('catalog', {destination});
          if (serial !== catalogRequest || destroyed) return;
          if (!destination) field('destination').innerHTML = '<option value="">Choisir une destination</option>'+(data.destinations || []).map(item => '<option value="'+Number(item.id)+'">'+esc(item.name)+'</option>').join('');
          field('provider').innerHTML = '<option value="">Choisir un hébergement</option>'+(data.providers || []).map(item => '<option value="'+Number(item.id)+'">'+esc(item.name)
            +(item.default ? ' · par défaut' : '')+(!item.active ? ' · inactif' : '')+(!item.applicable ? ' · non applicable actuellement' : '')+'</option>').join('');
          say('');
        } catch (error) { if (serial === catalogRequest && !destroyed) say(error.message, true); }
        finally { if (serial === catalogRequest && !destroyed) { busy = false; controls(); } }
      }
      form.addEventListener('change', event => { clear(); if (event.target === field('destination')) void catalog(Number(field('destination').value)); }, {signal});
      form.addEventListener('input', () => { if (report) clear(); else controls(); }, {signal});
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy || !form.reportValidity()) return;
        clear();
        const input = Object.fromEntries(new FormData(form)); input.perPerson = input.unit === 'person'; delete input.unit;
        busy = true; controls(); say('DRY en cours : aucune modification…');
        try {
          report = await call('dry', input);
          if (destroyed) return;
          selected = new Set(report.rows.filter(row => row.state === 'ready').map(row => row.id));
          const link = report.link || {};
          q('proposal').textContent = report.providerName+' · '+link.status+' · '+(link.capacity === '' ? 'Capacité non renseignée' : link.capacity+' places')+' · '
            +(link.cost === '' ? 'Coût non renseigné' : link.cost+(link.perPerson ? ' MAD / personne' : ' MAD forfait'));
          q('review').hidden = false; say('DRY terminé : '+selected.size+' éditions prêtes. Vérifiez le tableau avant d’appliquer.');
          busy = false; render();
        } catch (error) { report = null; if (!destroyed) say(error.message, true); }
        finally { if (!destroyed) { busy = false; controls(); } }
      }, {signal});
      panel.addEventListener('change', event => {
        if (event.target.matches('[data-acc-select]') && !busy && !started) { const id = Number(event.target.dataset.accSelect); event.target.checked ? selected.add(id) : selected.delete(id); render(); }
        else if (event.target.matches('[data-acc-all]') && !busy && !started) { selected = new Set(event.target.checked ? report.rows.filter(row => row.state === 'ready').map(row => row.id) : []); render(); }
      }, {signal});
      q('previous').addEventListener('click', () => { page--; render(); }, {signal});
      q('next').addEventListener('click', () => { page++; render(); }, {signal});
      q('pause').addEventListener('click', () => { pause = true; controls(); }, {signal});
      q('apply').addEventListener('click', async () => {
        if (busy || !report || !selected.size || complete) return;
        if (!started) {
          busy = true; controls();
          let accepted = false;
          try { accepted = await confirm({title:'Affecter les hébergements ?', message:'Ajouter '+report.providerName+' à '+selected.size+' éditions avec le statut '+report.link.status+' ? Les éditions déjà liées ou modifiées seront ignorées.', confirmLabel:'Appliquer', cancelLabel:'Annuler', danger:false}); }
          catch { say('Confirmation indisponible. Actualisez la page.', true); }
          busy = false; controls();
          if (!accepted || destroyed) return;
          selection = [...selected]; started = true;
        }
        busy = applying = true; pause = false; controls();
        try {
          do {
            say('Recovery : '+cursor+' / '+selection.length+' éditions traitées…');
            const result = await call('apply', {plan:report.plan, signature:report.signature, selected:selection, cursor, confirmed:true}, true);
            if (destroyed) return;
            if (!result.complete && !(Number(result.cursor) > cursor)) throw new Error('Progression interrompue. Utilisez Reprendre.');
            for (const row of result.rows || []) { const existing = report.rows.find(item => item.id === row.id); if (existing) Object.assign(existing, row); }
            cursor = Number(result.cursor); complete = !!result.complete; render();
          } while (!complete && !pause);
          const counts = report.rows.reduce((totals, row) => { totals[row.state] = (totals[row.state] || 0) + 1; return totals; }, {});
          say(complete ? 'Recovery terminé : '+(counts.updated || 0)+' ajouts, '+(counts.unchanged || 0)+' déjà appliqués, '+(counts.stale || 0)+' éditions modifiées ignorées, '+(counts.error || 0)+' erreurs. Téléchargez le rapport ; relancez le DRY pour les erreurs.'
            : 'Recovery arrêté après '+cursor+' éditions. Utilisez Reprendre pour continuer.');
          if (complete) notice('Hébergements affectés.');
        } catch (error) { if (!destroyed) say(error.message+' Utilisez Reprendre ou relancez le DRY.', true); }
        finally { busy = applying = false; if (!destroyed) render(); }
      }, {signal});
      q('export').addEventListener('click', () => {
        if (!report) return;
        const cell = value => '"'+String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')+'"';
        const rows = [['edition_id','edition','depart','hebergement','statut_lien','capacite','cout','unite','selectionnee','resultat'],
          ...report.rows.map(row => [row.id, row.name, row.date, report.providerName, report.link.status, report.link.capacity, report.link.cost, report.link.perPerson ? 'par personne' : 'forfait', selected.has(row.id) ? 'oui' : 'non', row.message])];
        download(new Blob(['﻿'+rows.map(row => row.map(cell).join(';')).join('\r\n')], {type:'text/csv;charset=utf-8'}), 'recovery-hebergements.csv');
      }, {signal});
      void catalog();
      return {pending:() => applying};
    }

    const evaluations = window.TriplanNextRecoveryEvaluations;
    tools.forEach(tool => {
      const panel = panelOf(tool.id);
      const controller = tool.kind === 'run' ? runPanel(panel, tool) : tool.kind === 'accommodation' ? accommodationPanel(panel, tool)
        : evaluations[tool.kind](panel, {...context, tool, signal, destroyed:() => destroyed});
      controllers.set(tool.id, controller);
      context.refresh(panel);
    });

    host.addEventListener('click', event => {
      const tab = event.target.closest('[data-rec-tool]');
      if (tab && host.contains(tab)) { activate(tab.dataset.recTool); return; }
      const link = event.target.closest('[data-rec-goto]');
      if (link && host.contains(link)) { event.preventDefault(); context.goto(link.dataset.recGoto); }
    }, {signal});
    tablist.addEventListener('keydown', event => {
      const index = tabs.indexOf(event.target);
      if (index < 0) return;
      let next;
      if (['ArrowRight', 'ArrowDown'].includes(event.key)) next = (index + 1) % tabs.length;
      if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault(); tabs[next].focus(); activate(tabs[next].dataset.recTool);
    }, {signal});
    window.addEventListener('hashchange', fromHash, {signal});
    // The tool list runs down the side on a wide page and across the top on a narrow one.
    const layout = host.querySelector('.rec-layout');
    const orient = () => {
      const next = layout.clientWidth && layout.clientWidth < 900 ? 'horizontal' : 'vertical';
      if (tablist.getAttribute('aria-orientation') === next) return;
      tablist.setAttribute('aria-orientation', next); reveal();
    };
    const observer = window.ResizeObserver ? new ResizeObserver(orient) : null;
    observer?.observe(layout); orient();
    select(tools[0].id); fromHash();

    return {
      ready:Promise.resolve(),
      // A Recovery batch in flight warns before leaving; analyses and downloads do not.
      hasPending:() => [...controllers.values()].some(controller => controller?.pending?.()),
      destroy() { destroyed = true; observer?.disconnect(); events.abort(); controllers.forEach(controller => controller?.destroy?.()); }
    };
  }
  window.TriplanNextDataRecovery = {mount};
})();
