/* Historical evaluation tools of « Migrations & corrections techniques » (#668), mounted by data-recovery-page.js.
   The classic steps over their unchanged endpoints, all reading the uploaded Excel without writing CRM records:
   1. trip names (data_recovery_evaluation_destinations: inspect, analyse), 2. editions (data_recovery_evaluation_editions:
   inspect, analyse), 3. guides, 4. questions, 5. final import and the editions' guides (data_recovery_evaluation_migration:
   inspect, analyse, correct). Corrections are chosen in the page and verified by the server (mode correct) into a new
   report; only the explicitly confirmed Recovery of the import and of the editions' guides writes (mode apply, signed
   plan, batches of 20 with resume). */
(() => {
  'use strict';
  const MIGRATION = 'data_recovery_evaluation_migration';
  const xlsx = file => /\.xlsx$/i.test(file.name);
  const option = (value, label) => { const node = document.createElement('option'); node.value = String(value); node.textContent = label; return node; };
  const options = (select, items, placeholder, selected) => {
    select.replaceChildren(...(placeholder !== undefined ? [option('', placeholder)] : []), ...items.map(item => option(item.index, item.label ?? item.name)));
    if (selected !== undefined && selected !== null && selected !== '') select.value = String(selected);
  };

  // In-page Excel corrections, verified by the server into a new report (classic EvaluationInlineReview).
  function inlineReview(ctx, root, stage, onChange) {
    const changes = new Map();
    let report = null;
    return {
      reset(next = null) { report = next; changes.clear(); },
      get pending() { return changes.size > 0; },
      setBusy(busy) { root.querySelectorAll('[data-inline-control]').forEach(control => { control.disabled = busy; }); },
      editor({kind, id, value = '', choices = [], options: list = [], label, onChoose, resolveChoice, isChoiceSelected}) {
        const box = document.createElement('div'); box.className = 'rec-correction';
        const input = document.createElement(list.length ? 'select' : 'input');
        input.dataset.inlineControl = ''; input.setAttribute('aria-label', label);
        input.dataset.correctionKind = kind; input.dataset.correctionId = String(id);
        if (list.length) {
          input.append(option('', 'Choisir une correspondance'), ...list.map(item => option(item.value, item.label)));
          if (value && !list.some(item => String(item.value) === String(value))) input.append(option(value, value));
        } else { input.type = 'text'; input.maxLength = 1000; }
        input.value = String(value ?? '');
        const original = input.value, key = kind+':'+id, buttons = [];
        const selected = item => isChoiceSelected ? isChoiceSelected(item, input.value) : input.value === String(item.value);
        const note = document.createElement('small'); note.setAttribute('aria-live', 'polite');
        const undo = document.createElement('button'); undo.type = 'button'; undo.className = 'text-button rec-undo'; undo.textContent = 'Annuler';
        undo.dataset.inlineControl = ''; undo.hidden = true; undo.setAttribute('aria-label', 'Annuler la correction : '+label);
        const update = () => {
          if (input.value === original) changes.delete(key); else changes.set(key, {kind, id:String(id), value:input.value});
          box.classList.toggle('is-pending', changes.has(key)); undo.hidden = !changes.has(key);
          note.textContent = changes.has(key) ? 'Correction choisie · à vérifier' : '';
          buttons.forEach(([button, item]) => button.setAttribute('aria-pressed', String(selected(item))));
          onChange(changes.size);
        };
        input.addEventListener(list.length ? 'change' : 'input', update);
        box.append(input);
        if (choices.length) {
          const group = document.createElement('div'); group.className = 'rec-suggestions';
          choices.forEach(item => {
            const button = document.createElement('button'); button.type = 'button'; button.className = 'rec-suggestion'; button.dataset.inlineControl = '';
            button.textContent = item.label; button.setAttribute('aria-label', item.ariaLabel || 'Choisir '+item.label); button.setAttribute('aria-pressed', String(selected(item)));
            button.addEventListener('click', () => {
              const next = resolveChoice ? resolveChoice(item, input.value) : item.value;
              if (next === null) { note.textContent = 'Liste de noms modifiée. Relancez le DRY pour actualiser les suggestions.'; return; }
              input.value = String(next); if (list.length) ctx.refresh(box); update(); onChoose?.(item);
            });
            buttons.push([button, item]); group.append(button);
          });
          box.append(group);
        }
        undo.addEventListener('click', () => { input.value = original; if (list.length) ctx.refresh(box); update(); });
        box.append(note, undo);
        box.setValue = next => { input.value = String(next ?? ''); update(); };
        return box;
      },
      blob() { return ctx.xlsxBlob(report.xlsx); },
      async verify() {
        const body = new FormData();
        body.append('mode', 'correct'); body.append('stage', stage); body.append('workbook', this.blob(), report.filename);
        body.append('changes', JSON.stringify([...changes.values()]));
        let data;
        try { data = await ctx.request(MIGRATION, body); }
        catch (error) { throw new Error(error.message || 'Corrections non vérifiées. Vos choix sont conservés.'); }
        if (!data?.xlsx || !data.summary || !Array.isArray(data.mappings)) throw new Error('Rapport incomplet. Vos choix sont conservés.');
        return data;
      }
    };
  }

  // Parts shared by the evaluation panels.
  function parts(panel, ctx, prefix) {
    const q = key => panel.querySelector('[data-'+prefix+'-'+key+']');
    const say = (text, error = false) => { const node = q('progress'); node.textContent = text; node.hidden = !text; node.dataset.tone = error ? 'error' : ''; };
    const stats = (summary, labels, skip = () => false) => {
      const node = q('summary'); node.replaceChildren();
      Object.entries(labels).forEach(([key, label]) => {
        const value = summary?.[key] ?? 0;
        if (skip(key, value)) return;
        const item = document.createElement('span'); item.className = 'rec-stat';
        const count = document.createElement('strong'); count.textContent = String(value);
        item.append(count, document.createTextNode(' '+label)); node.append(item);
      });
      node.hidden = false;
    };
    const cell = (tr, label, value, className = '') => { const td = document.createElement('td'); td.dataset.label = label; if (className) td.className = className; td.textContent = String(value ?? ''); tr.append(td); return td; };
    const download = report => ctx.download(ctx.xlsxBlob(report.xlsx), report.filename);
    const tail = '<p class="dry-message" data-'+prefix+'-progress role="status" aria-live="polite" hidden></p><div class="rec-stats" data-'+prefix+'-summary hidden></div>';
    const preview = (summaryText, label, caption, headers = '') => '<details class="rec-preview" data-'+prefix+'-preview hidden><summary>'+summaryText+' <span data-'+prefix+'-preview-count></span></summary>'
      +'<div class="src-table-wrap" tabindex="0" role="region" aria-label="'+ctx.esc(label)+'"><table class="src-table rec-eval-table">'+(caption ? '<caption class="sr-only">'+ctx.esc(caption)+'</caption>' : '')
      +'<thead data-'+prefix+'-head>'+headers+'</thead><tbody data-'+prefix+'-rows></tbody></table></div></details>';
    const header = labels => '<tr>'+labels.map(label => '<th scope="col">'+ctx.esc(label)+'</th>').join('')+'</tr>';
    return {q, say, stats, cell, download, tail, preview, header};
  }

  // ── 1. Noms de voyages (read-only) ──
  function destinations(panel, ctx) {
    const COLUMNS = ['Nom original', 'Nom corrigé', 'Réponses', 'Résultat', 'Suggestions à vérifier'];
    const {q, say, stats, cell, download, tail, preview, header} = parts(panel, ctx, 'evd');
    panel.innerHTML = ctx.head('map-location-dot', 'Vérifier les noms de voyages', 'Évaluations historiques · Étape 1 sur 3 avant l’import', 'DRY · Excel')
      + '<ol class="rec-steps">'
      + ctx.step(1, 'Choisir le fichier Excel', '<p>Utilisez l’export original ou le rapport de cette étape avec vos noms corrigés.</p>'+ctx.fileInput('data-evd-file', '.xlsx,'+ctx.XLSX, 'Choisir l’Excel des évaluations', 'Choisir le fichier .xlsx')+'<small>5 Mo maximum · Les en-têtes doivent être sur la première ligne.</small>')
      + ctx.step(2, 'Analyser les noms', '<div class="rec-fields-stack" data-evd-fields hidden><label class="field"><span>Feuille des réponses</span><select data-evd-sheet></select></label><label class="field"><span>Colonne du nom de voyage</span><select data-evd-column></select></label></div>'
        +'<p data-evd-hint>Les destinations publiées, privées et en brouillon sont incluses.</p><button type="button" class="button primary" data-evd-analyse disabled>'+ctx.icon('magnifying-glass')+'<span>Analyser les destinations</span></button><small>Aucune fiche n’est créée ou modifiée.</small>')
      + ctx.step(3, 'Corriger puis vérifier', '<p>Dans <strong>Noms de voyages</strong>, modifiez la colonne jaune <strong>corrected_short_name</strong>. Une correction s’applique à toutes les réponses portant ce nom.</p>'
        +'<button type="button" class="button" data-evd-download disabled>'+ctx.icon('file-excel')+'<span>Télécharger le rapport</span></button><small>Réimportez ici pour vérifier les corrections. Puis passez à <a href="#evaluation-editions" data-rec-goto="evaluation-editions">Vérifier les éditions</a> avec ce rapport.</small>')
      + '</ol>' + tail
      + preview('Voir les correspondances', 'Correspondances des noms de voyages', 'Les noms à vérifier apparaissent en premier. Le rapport Excel contient toutes les lignes.', header(COLUMNS))
      + '<details class="dry-help"><summary>Comprendre le rapport</summary>'
      + '<p><strong>Noms de voyages :</strong> une ligne par nom original, son nombre de réponses et la destination trouvée. Une suggestion n’est jamais choisie automatiquement. Les noms ambigus restent à vérifier. Chaque réponse sans nom de voyage garde sa propre ligne et sa référence.</p>'
      + '<p><strong>Réponses originales :</strong> toutes les réponses de la feuille choisie et leurs références stables. Conservez cette feuille. <strong>Destinations CRM :</strong> la liste des noms courts à recopier, avec leurs IDs et leur statut.</p>'
      + '<p>Modifiez uniquement <strong>corrected_short_name</strong>, puis réanalysez le rapport sur ce même site. Un nom vide reste à corriger et ne supprime aucune réponse. Les éditions, accompagnateurs et objets d’évaluation seront traités aux étapes suivantes.</p></details>';
    const input = q('file'), sheet = q('sheet'), column = q('column'), analyse = q('analyse'), save = q('download');
    let busy = false, inspection = null, report = null;
    function controls() {
      input.disabled = busy; sheet.disabled = busy || !!inspection?.report; column.disabled = busy || !!inspection?.report;
      analyse.disabled = busy || !inspection || column.value === ''; save.disabled = busy || !report;
      panel.setAttribute('aria-busy', String(busy)); ctx.busy(ctx.tool.id, busy); ctx.refresh(panel);
    }
    function clearResult() { report = null; q('summary').hidden = true; q('preview').hidden = true; q('rows').replaceChildren(); controls(); }
    async function call(mode, file) {
      const body = new FormData();
      body.append('mode', mode); body.append('workbook', file, file.name); body.append('sheet', sheet.value || '0'); body.append('column', column.value || '0');
      return ctx.request('data_recovery_evaluation_destinations', body);
    }
    function setColumns() {
      const chosen = inspection?.sheets.find(item => String(item.index) === sheet.value);
      options(column, chosen?.columns || [], 'Choisir une colonne', chosen?.suggested_column);
      controls();
    }
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; inspection = null; clearResult(); q('fields').hidden = true;
      q('file-name').textContent = file?.name || 'Aucun fichier sélectionné';
      if (!file) { say(''); return; }
      if (!xlsx(file) || file.size > ctx.MAX_BYTES || file.size === 0) { say('Choisissez un fichier Excel .xlsx de 5 Mo maximum.', true); return; }
      busy = true; controls(); say('Lecture des feuilles et des colonnes…');
      try {
        inspection = await call('inspect', file);
        if (ctx.destroyed()) return;
        options(sheet, inspection.sheets || []);
        const suggested = (inspection.sheets || []).filter(item => item.suggested_column);
        if (suggested.length === 1) sheet.value = String(suggested[0].index);
        setColumns(); q('fields').hidden = false;
        q('hint').textContent = inspection.report ? 'Rapport reconnu : les noms corrigés seront comparés au catalogue actuel.' : 'Vérifiez la feuille et la colonne détectées avant de lancer l’analyse.';
        say(inspection.report ? 'Rapport prêt à être vérifié.' : 'Fichier prêt. Vérifiez la colonne du nom de voyage.');
      } catch (error) { inspection = null; say(error.message, true); }
      finally { busy = false; controls(); }
    }, {signal:ctx.signal});
    sheet.addEventListener('change', () => { clearResult(); setColumns(); say('Colonne mise à jour. Relancez l’analyse.'); }, {signal:ctx.signal});
    column.addEventListener('change', () => { clearResult(); say('Colonne mise à jour. Relancez l’analyse.'); }, {signal:ctx.signal});
    analyse.addEventListener('click', async () => {
      if (busy || !inspection || column.value === '') return;
      clearResult(); busy = true; controls(); say('Analyse des noms et préparation du rapport Excel…');
      try {
        const data = await call('analyse', input.files[0]);
        if (ctx.destroyed()) return;
        if (!data.xlsx || !data.summary || !Array.isArray(data.mappings)) throw new Error('Rapport incomplet. Relancez l’analyse.');
        report = data;
        stats(data.summary, {responses:'réponses conservées', names:'noms distincts', matched_names:'noms reconnus', unresolved_names:'noms à vérifier', unresolved_responses:'réponses à vérifier'});
        data.mappings.forEach(row => {
          const tr = document.createElement('tr'); tr.dataset.state = row.state;
          [row.original_short_name || '(vide'+(row.response_reference ? ' · '+row.response_reference : '')+')', row.corrected_short_name || '(vide)', row.responses, row.result, row.suggestions || '—']
            .forEach((value, index) => cell(tr, COLUMNS[index], value, index === 3 ? 'rec-result' : ''));
          q('rows').append(tr);
        });
        q('preview-count').textContent = '('+data.mappings.length+' sur '+data.summary.names+')';
        q('preview').hidden = false; q('preview').open = data.summary.unresolved_names > 0;
        say(data.message+' Téléchargez le rapport pour le conserver.');
      } catch (error) { report = null; say(error.message, true); }
      finally { busy = false; controls(); }
    }, {signal:ctx.signal});
    save.addEventListener('click', () => { if (report && !busy) download(report); }, {signal:ctx.signal});
    controls();
    return {pending:() => false};
  }

  // ── 2. Éditions (read-only; corrections verified by the server) ──
  function editions(panel, ctx) {
    const COLUMNS = ['Voyage', 'Date de départ', 'Réponses', 'Résultat', 'Édition', 'Suggestions de correction'];
    const {q, say, stats, cell, download, tail, preview, header} = parts(panel, ctx, 'eve');
    panel.innerHTML = ctx.head('calendar-check', 'Vérifier les éditions', 'Évaluations historiques · Noms courts corrigés + jour de départ', 'DRY · Excel')
      + '<ol class="rec-steps">'
      + ctx.step(1, 'Choisir le rapport corrigé', '<p>Utilisez directement votre Excel d’évaluations avec les noms courts corrigés, ou un rapport DRY précédent.</p>'+ctx.fileInput('data-eve-file', '.xlsx,'+ctx.XLSX, 'Choisir le rapport Excel pour vérifier les éditions', 'Choisir le fichier .xlsx')+'<small>5 Mo maximum · Toutes les réponses sont conservées.</small>')
      + ctx.step(2, 'Comparer aux éditions CRM', '<div class="rec-fields-stack" data-eve-fields hidden><div class="rec-fields-stack" data-eve-source hidden><label class="field"><span>Feuille des réponses</span><select data-eve-sheet></select></label>'
        +'<label class="field"><span>Colonne des noms courts corrigés</span><select data-eve-trip></select></label></div><label class="field"><span>Colonne de la date de départ</span><select data-eve-column></select></label></div>'
        +'<p data-eve-hint>Correspondance exacte : destination + date de départ.</p><button type="button" class="button primary" data-eve-analyse disabled>'+ctx.icon('magnifying-glass')+'<span>Analyser les éditions</span></button><small>Dates : JJ/MM/AAAA, AAAA-MM-JJ ou dates Excel. Aucun décalage de jour.</small>')
      + ctx.step(3, 'Vérifier les écarts', '<p>Choisissez une date proche pour le même voyage, ou un autre voyage à la même date. Vous pouvez aussi saisir les corrections. Le téléchargement vérifie vos choix et génère l’Excel corrigé.</p>'
        +'<button type="button" class="button" data-eve-download disabled>'+ctx.icon('file-excel')+'<span>Télécharger l’Excel corrigé</span></button><small>Les éditions manquantes sont signalées. Aucune édition n’est créée ou modifiée.</small>')
      + '</ol>' + tail
      + preview('Voir les correspondances', 'Correspondances des éditions', 'Les correspondances à vérifier apparaissent en premier. Toutes les lignes sont dans le rapport Excel.', header(COLUMNS))
      + '<details class="dry-help"><summary>Comment vérifier les éditions</summary>'
      + '<p>Le DRY relit les noms corrigés et le catalogue actuel. Vous pouvez corriger le voyage pour un seul groupe de réponses ici, ou corriger un nom dans <strong>Noms de voyages</strong> pour toutes ses dates. Les groupes non reconnus restent à vérifier.</p>'
      + '<p>Une correspondance exige une seule édition avec la même destination et le même jour de départ. Deux groupes de boutons proposent les trois dates les plus proches du même voyage et les autres voyages à la date indiquée. Choisir une suggestion conserve l’autre valeur affichée dans le rapport vérifié ; pour corriger les deux, saisissez-les ou relancez l’analyse entre les choix. Plusieurs éditions au même jour restent ambiguës. Les éditions non publiées sont incluses et identifiées ; celles dans la corbeille sont exclues.</p>'
      + '<p>Dans <strong>Vérification éditions</strong>, les colonnes jaunes <strong>corrected_short_name</strong> et <strong>corrected_departure_date</strong> sont modifiables. Utilisez AAAA-MM-JJ ou JJ/MM/AAAA pour la date. Conservez les noms et dates d’origine, références et feuilles. Chaque date vide garde une ligne par réponse pour permettre des corrections distinctes. La feuille <strong>Éditions CRM</strong> fournit le catalogue de référence.</p>'
      + '<p>Réimportez ce rapport dans cet outil sur le même site. Les IDs sont recalculés à chaque analyse. Pour changer la colonne de départ, repartez du rapport des noms. Les accompagnateurs, types de produit et évaluations seront vérifiés aux étapes suivantes ; aucun message ni point n’est déclenché ici.</p></details>';
    const input = q('file'), column = q('column'), analyse = q('analyse'), save = q('download'), sheet = q('sheet'), trip = q('trip');
    let busy = false, inspection = null, report = null;
    const inline = inlineReview(ctx, panel, 'editions', count => say(count ? count+' correction(s) choisie(s). Vérifiez ou téléchargez l’Excel corrigé.' : 'Choix annulés. Le rapport vérifié est conservé.'));
    function controls() {
      input.disabled = busy; column.disabled = busy || !!inspection?.report; sheet.disabled = busy; trip.disabled = busy;
      analyse.disabled = busy || !inspection || column.value === '' || (!!inspection?.raw && !trip.value); save.disabled = busy || !report;
      panel.setAttribute('aria-busy', String(busy)); ctx.busy(ctx.tool.id, busy); inline.setBusy(busy); ctx.refresh(panel);
    }
    function clearResult() { report = null; inline.reset(); q('summary').hidden = true; q('preview').hidden = true; q('rows').replaceChildren(); controls(); }
    async function call(mode, file) {
      const body = new FormData();
      body.append('mode', mode); body.append('column', column.value || '0'); body.append('workbook', file, file.name || 'rapport.xlsx');
      body.append('sheet', sheet.value || '0'); body.append('trip_column', trip.value || '0');
      return ctx.request('data_recovery_evaluation_editions', body);
    }
    function sourceColumns() {
      const source = inspection.sheets.find(item => String(item.index) === sheet.value);
      options(trip, source?.columns || [], 'Choisir le nom court', source?.suggested_column);
      options(column, source?.columns || [], 'Choisir le jour de départ', source?.suggested_date_column);
      clearResult();
    }
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; inspection = null; clearResult(); q('fields').hidden = true;
      q('file-name').textContent = file?.name || 'Aucun fichier sélectionné';
      if (!file) { say(''); return; }
      if (!xlsx(file) || !file.size || file.size > ctx.MAX_BYTES) { say('Choisissez un rapport Excel .xlsx de 5 Mo maximum.', true); return; }
      busy = true; controls(); say('Vérification du rapport et des réponses originales…');
      try {
        inspection = await call('inspect', file);
        if (ctx.destroyed()) return;
        column.replaceChildren(); q('source').hidden = !inspection.raw;
        if (inspection.raw) {
          options(sheet, inspection.sheets || []); sourceColumns(); q('fields').hidden = false;
          q('hint').textContent = 'Vérifiez les colonnes du nom court corrigé et du jour de départ.';
          say('Excel des évaluations reconnu. Vérifiez la feuille et les deux colonnes.'); return;
        }
        options(column, inspection.columns || [], 'Choisir la colonne de départ', inspection.suggested_column);
        q('fields').hidden = false;
        q('hint').textContent = inspection.report ? 'Rapport des éditions reconnu. Les noms et dates corrigés seront vérifiés à nouveau.' : 'Sélectionnez le jour de départ du voyage, pas la date d’envoi du formulaire.';
        say(inspection.responses+' réponses conservées. '+(inspection.report ? 'Rapport prêt à être vérifié.' : 'Vérifiez la colonne de départ.'));
      } catch (error) { inspection = null; say(error.message, true); }
      finally { busy = false; controls(); }
    }, {signal:ctx.signal});
    sheet.addEventListener('change', () => { sourceColumns(); say('Feuille modifiée. Relancez l’analyse.'); }, {signal:ctx.signal});
    trip.addEventListener('change', () => { clearResult(); say('Nom court sélectionné. Relancez l’analyse.'); }, {signal:ctx.signal});
    column.addEventListener('change', () => { clearResult(); say('Colonne modifiée. Relancez l’analyse.'); }, {signal:ctx.signal});
    function render(data) {
      if (!data.xlsx || !data.summary || !Array.isArray(data.mappings)) throw new Error('Rapport incomplet. Relancez l’analyse.');
      report = data; inline.reset(data); q('rows').replaceChildren();
      stats(data.summary, {responses:'réponses', groups:'groupes de réponses', matched:'groupes reconnus', missing:'groupes sans édition', ambiguous:'correspondances multiples',
        invalid_date:'dates à corriger', destination_unresolved:'noms à corriger', unresolved_responses:'réponses à vérifier'},
        (key, value) => !value && ['ambiguous', 'invalid_date', 'destination_unresolved'].includes(key));
      data.mappings.forEach(row => {
        const tr = document.createElement('tr'); tr.dataset.state = row.state;
        [row.corrected_short_name || '(nom vide)', row.corrected_departure_date || '(date vide)', row.responses, row.result, row.edition_id ? '#'+row.edition_id : '—']
          .forEach((value, index) => cell(tr, COLUMNS[index], value, index === 3 ? 'rec-result' : ''));
        const correction = document.createElement('td'); correction.dataset.label = COLUMNS[5];
        const dateGroup = document.createElement('fieldset'), tripGroup = document.createElement('fieldset');
        dateGroup.className = tripGroup.className = 'rec-choice';
        const dateLegend = document.createElement('legend'), tripLegend = document.createElement('legend');
        dateLegend.textContent = 'Dates proches pour '+(row.corrected_short_name || '(nom vide)');
        tripLegend.textContent = 'Voyages au '+(row.corrected_departure_date || '(date vide)');
        // Each suggestion is based on the verified pair: choosing one resets the other field, so two stale suggestions never combine.
        const dateEditor = inline.editor({kind:'edition_date', id:row.mapping_id, value:row.corrected_departure_date, choices:row.choices || [], label:'Date corrigée pour '+row.corrected_short_name+' ('+(row.original_departure_date || 'date vide')+')', onChoose:() => tripEditor.setValue(row.corrected_short_name)});
        const tripEditor = inline.editor({kind:'edition_trip', id:row.mapping_id, value:row.corrected_short_name, choices:row.trip_choices || [], label:'Voyage corrigé au '+(row.corrected_departure_date || '(date vide)'), onChoose:() => dateEditor.setValue(row.corrected_departure_date)});
        dateGroup.append(dateLegend, dateEditor); tripGroup.append(tripLegend, tripEditor);
        if (!row.choices?.length) { const empty = document.createElement('small'); empty.textContent = 'Aucune autre date suggérée.'; dateGroup.append(empty); }
        if (!row.trip_choices?.length) { const empty = document.createElement('small'); empty.textContent = 'Aucun autre voyage suggéré à cette date.'; tripGroup.append(empty); }
        correction.append(dateGroup, tripGroup); tr.append(correction); q('rows').append(tr);
      });
      q('preview-count').textContent = '('+data.mappings.length+' sur '+data.summary.groups+')';
      q('preview').hidden = false; q('preview').open = data.summary.unresolved_responses > 0;
      say(data.message+' Téléchargez le rapport pour le conserver.'+(data.catalog_invalid ? ' '+data.catalog_invalid+' édition(s) CRM sans destination ou date valide sont signalées dans Éditions CRM.' : ''));
    }
    async function verifyCorrections() {
      busy = true; controls(); say('Vérification des voyages et dates choisis et préparation de l’Excel corrigé…');
      try { const data = await inline.verify(); if (!ctx.destroyed()) render(data); return true; }
      catch (error) { say(error.message, true); return false; }
      finally { busy = false; controls(); }
    }
    analyse.addEventListener('click', async () => {
      if (busy || !inspection || column.value === '') return;
      if (inline.pending) { await verifyCorrections(); return; }
      const workbook = report ? new File([inline.blob()], report.filename) : input.files[0];
      clearResult(); busy = true; controls(); say('Recherche des éditions et préparation du rapport Excel…');
      try { const data = await call('analyse', workbook); if (!ctx.destroyed()) render(data); }
      catch (error) { report = null; say(error.message, true); }
      finally { busy = false; controls(); }
    }, {signal:ctx.signal});
    save.addEventListener('click', async () => {
      if (busy || !report) return;
      if (inline.pending && !await verifyCorrections()) return;
      download(report);
    }, {signal:ctx.signal});
    controls();
    return {pending:() => false};
  }

  // ── 3–5 and « Accompagnateurs des éditions » (analyses read-only; import and assignments apply a signed plan) ──
  const STAGES = {
    guides: {title:'Accompagnateurs', icon:'user-check', description:'Vérifiez chaque nom, même lorsque plusieurs accompagnateurs sont séparés par une virgule.', input:'Rapport des éditions',
      help:'Dans Accompagnateurs, corrigez corrected_names. Les noms complets peuvent être séparés par une virgule, un point-virgule ou un retour à la ligne. Chaque nom est vérifié séparément ; choisir une suggestion conserve les autres accompagnateurs. Tous les noms doivent être reconnus avant de valider l’affectation. Dans Affectations éditions, indiquez les approved_guide_ids validés à partir du catalogue CRM.'},
    questions: {title:'Questions des voyages de groupe', icon:'list-check', description:'Associez les colonnes utiles aux questions CRM des voyages de groupe. Ignorez celles qui ne sont pas des questions.', input:'Rapport des éditions ou des accompagnateurs',
      help:'Pour chaque colonne, choisissez une question CRM ou cliquez sur Ignorer cette colonne. Les colonnes ignorées restent intactes dans l’Excel et ne sont pas importées comme réponses. Année, mois et type de plan sont ignorés par défaut. Les évaluations de cette migration sont toujours des voyages de groupe (group_trip) ; aucun choix de type n’est nécessaire. Conservez une colonne d’horodateur pour l’import. Dans Excel, les choix figurent dans crm_field : @ignore conserve la colonne uniquement dans la source. Corrigez les réponses invalides dans le fichier source, puis recommencez les vérifications.'},
    import: {title:'DRY final et Recovery', icon:'file-import', description:'Vérifiez le plan complet avant de créer les évaluations historiques des voyages de groupe.', input:'Rapport des questions',
      help:'Le plan liste les créations, les réponses déjà importées et les blocages. Les accompagnateurs sont repris directement des éditions CRM ; aucune validation de leurs noms dans cet Excel n’est nécessaire. decision = exclude exclut explicitement une réponse. Les réponses identiques nécessitent un choix include ou exclude. Les évaluations sont toujours de type group_trip. Les éditions publiées reconnues sont liées automatiquement. Cochez Autoriser l’import Legacy sans édition liée pour conserver aussi les réponses sans correspondance, avec leur voyage et date historiques. Les colonnes ignorées sont conservées dans la source et ne deviennent pas des réponses CRM.'},
    assignments: {title:'Accompagnateurs des éditions', icon:'users', description:'Corrigez les accompagnateurs des anciennes éditions à partir des réponses du même Excel final.', input:'Excel final des évaluations',
      help:'Utilisez le rapport final après vérification des éditions, des accompagnateurs et des questions, avant ou après l’import des évaluations. Le rapport regroupe les réponses par édition et compare les noms actuels aux noms proposés. Deux noms séparés par une virgule désignent deux accompagnateurs. En cas de réponses contradictoires, choisissez explicitement les accompagnateurs à affecter. Vous pouvez exclure une édition du Recovery. Seuls les voyages de groupe partis avant aujourd’hui sont concernés ; les exclusions vérifiées du plan import sont conservées. Les noms inconnus et les éditions ambiguës restent à corriger dans les DRY précédents.'},
  };
  function migration(panel, ctx) {
    const stage = ctx.tool.stage, spec = STAGES[stage], assignments = stage === 'assignments', recovers = stage === 'import' || assignments;
    const {q, say, stats, cell, download, tail, preview} = parts(panel, ctx, 'evm');
    const applyLabel = assignments ? 'Appliquer les corrections dans le CRM' : 'Importer les évaluations validées';
    const editionsLink = ctx.link('editions');
    const recovery = assignments
      ? '<div class="rec-recovery" data-evm-recovery hidden><h3>Enregistrer les accompagnateurs dans le CRM</h3><p data-evm-scope aria-live="polite"></p>'
        +'<button type="button" class="button" data-evm-verify hidden>Vérifier les corrections</button>'
        +'<label class="rec-check"><input type="checkbox" data-evm-confirm><span>J’ai vérifié les accompagnateurs proposés et je veux appliquer les corrections prêtes dans le CRM. Les entrées en attente restent inchangées.</span></label>'
        +'<div class="rec-actions"><button type="button" class="button primary" data-evm-apply disabled>'+applyLabel+'</button>'
        +(editionsLink ? '<a class="button" href="'+ctx.esc(editionsLink)+'" target="_blank" rel="noopener">Ouvrir le calendrier des éditions</a>' : '')
        +'<button type="button" class="button" data-evm-results hidden>Télécharger les résultats CSV (facultatif)</button></div>'
        +'<p class="field-hint">Les accompagnateurs sont enregistrés directement dans la base CRM, par lots de 20 éditions. Les anciennes affectations sont journalisées. Les dates, les statuts et les évaluations sont conservés. En cas d’interruption, reprenez le même plan.</p></div>'
      : stage === 'import'
        ? '<div class="rec-recovery" data-evm-recovery hidden><h3>Appliquer le plan vérifié</h3><p data-evm-scope aria-live="polite"></p><p>Le Recovery crée les évaluations anonymes avec le flag Legacy et reprend les accompagnateurs des éditions CRM. Les affectations des éditions restent inchangées. Les réponses bloquées restent en attente. Il conserve les dates historiques et les réponses. Aucun message, point fidélité ou export Sheets n’est déclenché.</p>'
          +'<label class="rec-check"><input type="checkbox" data-evm-confirm><span>J’ai vérifié les éditions, les questions, les doublons et les exclusions. Je veux importer les réponses validées ; les réponses bloquées restent en attente.</span></label>'
          +'<div class="rec-actions"><button type="button" class="button primary" data-evm-apply disabled>'+applyLabel+'</button><button type="button" class="button" data-evm-results hidden>Télécharger les résultats CSV</button></div>'
          +'<p class="field-hint">Lots de 20 réponses. Après une interruption, reprenez le même plan ou relancez le DRY final. Les réponses déjà importées sont reconnues.</p></div>'
        : '';
    const fields = stage === 'guides' ? '<label class="field"><span>Colonne accompagnateur</span><select data-evm-column></select></label>'
      : stage === 'questions' ? '<label class="field"><span>Fuseau horaire du formulaire original</span><select data-evm-timezone>'+['Africa/Casablanca', 'UTC', 'Europe/Paris'].map(zone => '<option value="'+zone+'">'+zone+'</option>').join('')+'</select></label>'
      : stage === 'import' ? '<label class="rec-check"><input type="checkbox" data-evm-unlinked><span>Autoriser l’import Legacy sans édition liée</span></label><small>Si aucune édition publiée unique ne correspond, le voyage, la date et les réponses sont conservés sans affecter d’accompagnateur. Relancez le DRY après tout changement de cette option.</small>' : '';
    panel.innerHTML = ctx.head(spec.icon, spec.title, spec.description, recovers ? 'DRY / Recovery' : 'DRY · Excel')
      + '<ol class="rec-steps">'
      + ctx.step(1, spec.input, '<p>'+(assignments ? 'Choisissez le même Excel final des évaluations ou le dernier rapport de ce Recovery.' : 'Choisissez le rapport de l’étape précédente ou le dernier rapport corrigé de cet outil.')+'</p>'
        +ctx.fileInput('data-evm-file', '.xlsx,'+ctx.XLSX, 'Choisir le fichier pour '+spec.title, 'Choisir le fichier .xlsx')+'<small>5 Mo maximum · Même site que le rapport initial</small>')
      + ctx.step(2, 'Analyser et vérifier', '<div class="rec-fields-stack" data-evm-fields hidden>'+fields+'</div><button type="button" class="button primary" data-evm-analyse disabled>'+ctx.icon('magnifying-glass')+'<span>'+(stage === 'import' ? 'Vérifier le plan final' : 'Lancer le DRY')+'</span></button><small>L’analyse ne modifie aucun enregistrement.</small>')
      + ctx.step(3, assignments ? 'Corriger dans le CRM' : 'Corriger et télécharger', '<p>'+(assignments ? 'Vérifiez les noms proposés, puis utilisez le bouton Appliquer les corrections dans le CRM ci-dessous. Les entrées en attente restent à traiter.'
          : stage === 'import' ? 'Relisez les décisions du plan avant le Recovery.' : 'Cliquez sur une suggestion ou choisissez une correction dans le rapport ci-dessous. Le téléchargement vérifie vos choix et génère l’Excel corrigé.')+'</p>'
        +'<button type="button" class="button" data-evm-download disabled>'+ctx.icon('file-excel')+'<span>'+(assignments ? 'Télécharger le rapport (facultatif)' : 'Télécharger l’Excel corrigé')+'</span></button><small>'+(assignments ? 'Le téléchargement n’est pas nécessaire pour corriger le CRM.' : 'Toutes les réponses originales sont conservées.')+'</small>')
      + '</ol>' + tail + (assignments ? recovery : '')
      + preview('Voir les résultats', 'Résultats '+spec.title, '')
      + '<div class="rec-extra" data-evm-extra></div>' + (stage === 'import' ? recovery : '')
      + '<details class="dry-help"><summary>Comment utiliser ce rapport</summary><p>'+ctx.esc(spec.help)+'</p><p>Conservez les feuilles et les références originales. Une correction des noms, dates ou affectations impose une nouvelle vérification avant l’import.</p></details>';
    const file = q('file'), column = q('column'), timezone = q('timezone'), unlinked = q('unlinked');
    let busy = false, inspection = null, report = null, cursor = 0, complete = false, applying = false;
    const results = new Map();
    const inline = inlineReview(ctx, panel, stage, count => {
      if (q('confirm')) q('confirm').checked = false;
      if (q('recovery')) q('recovery').hidden = assignments ? !report : !!count || !report?.ready;
      controls();
      say(count ? (assignments ? count+' correction(s) choisie(s). Cliquez sur Vérifier les corrections, puis appliquez-les dans le CRM.'
        : count+' correction(s) choisie(s). Vérifiez ou téléchargez l’Excel corrigé.'+(stage === 'guides' ? ' Après correction des noms, vérifiez les affectations proposées.' : '')) : 'Choix annulés. Le rapport vérifié est conservé.');
    });
    const columns = stage === 'guides' ? {original_name:'Noms Excel', corrected_names:'Noms corrigés', responses:'Réponses', result:'Résultat', guide_ids:'IDs CRM'}
      : stage === 'questions' ? {excel_question:'Colonne Excel', crm_question:'Question CRM ou colonne ignorée', answer_type:'Type', invalid_answers:'Réponses invalides', result:'Résultat'}
      : assignments ? {short_name:'Voyage', departure_date:'Départ', edition_id:'Édition', current_names:'Actuellement dans le CRM', suggested_names:'Noms dans les réponses', approved_names:'Accompagnateurs à affecter', responses:'Réponses', result:'Résultat'}
      : {reference:'Réponse', decision:'Décision', short_name:'Voyage', departure_date:'Départ', edition_id:'Édition', guide_ids:'Accompagnateurs', result:'Résultat'};
    const labels = {responses:'réponses', names:'noms', unresolved_names_responses:'réponses avec nom à corriger', editions:'éditions', conflicting_editions:'éditions avec noms divergents', pending_assignments:'affectations à valider',
      unresolved_editions_responses:'réponses sans édition validée', questions:'questions', mapping_blockers:'colonnes à corriger', invalid_responses:'réponses invalides', types:'types de plans', to_create:'évaluations à créer',
      already_imported:'déjà importées', excluded:'exclues', blocked:'réponses bloquées', editions_to_correct:'affectations à corriger', unlinked_to_create:'à créer sans édition liée', ignored_columns:'colonnes ignorées'};
    if (assignments) Object.assign(labels, {to_update:'affectations prêtes à corriger', updated:'corrigées dans le CRM', unchanged:'déjà correctes', blocked:'entrées en attente (non modifiées)', ignored_responses:'réponses exclues du plan import'});
    if (stage === 'import') labels.blocked = 'réponses en attente (non importées)';
    function controls() {
      file.disabled = busy; if (column) column.disabled = busy || !!inspection?.locked_column; if (timezone) timezone.disabled = busy; if (unlinked) unlinked.disabled = busy;
      q('analyse').disabled = busy || !inspection || (!!column && !column.value);
      q('download').disabled = busy || !report;
      if (q('apply')) { q('apply').disabled = busy || inline.pending || !report?.ready || !q('confirm').checked || complete; q('confirm').disabled = busy || inline.pending || complete; }
      if (assignments) {
        q('verify').hidden = !inline.pending; q('verify').disabled = busy;
        if (!complete && cursor === 0) q('apply').textContent = applyLabel+(report?.summary?.to_update ? ' ('+report.summary.to_update+')' : '');
        q('scope').textContent = complete ? 'Les corrections ont été enregistrées. Actualisez le calendrier des éditions pour afficher les accompagnateurs corrigés.'
          : inline.pending ? 'Vérifiez vos nouveaux choix avant de confirmer. Aucun téléchargement Excel n’est nécessaire.'
          : report ? (report.summary.to_update || 0)+' édition(s) seront corrigées dans la base CRM. '+(report.summary.blocked || 0)+' entrée(s) en attente et '+(report.summary.excluded || 0)+' exclue(s) ne seront pas modifiées. Aucun téléchargement Excel n’est nécessaire.' : '';
      }
      if (stage === 'import') q('scope').textContent = report ? (report.summary.to_create || 0)+' évaluation(s) à créer avec le flag Legacy, dont '+(report.summary.unlinked_to_create || 0)+' sans édition liée. '
        +(report.summary.blocked || 0)+' réponse(s) en attente et '+(report.summary.excluded || 0)+' exclue(s) ne seront pas importées. Les accompagnateurs proviennent des éditions CRM lorsqu’une édition est liée.' : '';
      panel.setAttribute('aria-busy', String(busy)); ctx.busy(ctx.tool.id, busy); inline.setBusy(busy); ctx.refresh(panel);
    }
    function clear() {
      report = null; inline.reset(); cursor = 0; complete = false; results.clear(); q('extra').replaceChildren();
      q('summary').hidden = true; q('preview').hidden = true;
      if (q('recovery')) { q('recovery').hidden = true; q('confirm').checked = false; q('results').hidden = true; q('apply').textContent = applyLabel; }
      controls();
    }
    async function call(mode, workbook = file.files[0]) {
      if (mode === 'apply') return ctx.request(MIGRATION, {stage, mode, confirmed:'1', plan:report.plan, signature:report.signature, cursor:String(cursor)}, true);
      const body = new FormData();
      body.append('stage', stage); body.append('mode', mode); body.append('workbook', workbook, workbook.name || 'rapport.xlsx');
      body.append('column', column?.value || '0'); body.append('timezone', timezone?.value || 'Africa/Casablanca');
      if (stage === 'import') body.append('allow_unlinked_editions', unlinked?.checked ? '1' : '0');
      return ctx.request(MIGRATION, body);
    }
    file.addEventListener('change', async () => {
      inspection = null; clear(); q('fields').hidden = true;
      const chosen = file.files?.[0]; q('file-name').textContent = chosen?.name || 'Aucun fichier sélectionné';
      if (!chosen) { say(''); return; }
      if (!xlsx(chosen) || !chosen.size || chosen.size > ctx.MAX_BYTES) { say('Choisissez un fichier .xlsx de 5 Mo maximum.', true); return; }
      busy = true; controls(); say('Lecture du rapport…');
      try {
        inspection = await call('inspect');
        if (ctx.destroyed()) return;
        if (column) options(column, inspection.columns || [], 'Choisir la colonne accompagnateur', inspection.suggested_column);
        if (timezone && inspection.timezone) timezone.value = inspection.timezone;
        q('fields').hidden = false; say(inspection.responses+' réponses conservées. Vous pouvez lancer le DRY.');
      } catch (error) { inspection = null; say(error.message, true); }
      finally { busy = false; controls(); }
    }, {signal:ctx.signal});
    column?.addEventListener('change', clear, {signal:ctx.signal});
    timezone?.addEventListener('change', clear, {signal:ctx.signal});
    unlinked?.addEventListener('change', () => { clear(); say('Option modifiée. Relancez le DRY final pour vérifier les réponses avec ou sans édition liée.'); }, {signal:ctx.signal});
    q('confirm')?.addEventListener('change', controls, {signal:ctx.signal});
    function guideEditor(row) {
      const split = value => String(value).split(/[,;،，\r\n]+/u).map(name => name.trim()).filter(Boolean);
      const originals = split(row.corrected_names), choices = row.choices || [];
      return {kind:'guide_name', id:row.mapping_id, value:row.corrected_names, choices, label:'Noms corrigés pour '+(row.original_name || '(nom vide)'),
        resolveChoice(item, value) {
          if (!Number.isInteger(item.part)) return item.value;
          const names = split(value), known = [originals[item.part], ...choices.filter(choice => choice.part === item.part).map(choice => choice.replacement)];
          // Keep the other people's names; a changed list or order is checked again instead of replacing someone else.
          if (names.length !== originals.length || !known.includes(names[item.part])) return null;
          names[item.part] = item.replacement;
          return names.join('; ');
        },
        isChoiceSelected(item, value) {
          if (!Number.isInteger(item.part)) return value === String(item.value);
          const names = split(value);
          return names.length === originals.length && names[item.part] === item.replacement;
        }};
    }
    function drawMappings(data) {
      const head = q('head'), rows = q('rows'), tr = document.createElement('tr');
      head.replaceChildren(); rows.replaceChildren();
      const titles = [...Object.values(columns), ...(stage !== 'import' ? ['Correction et suggestions'] : [])];
      titles.forEach(label => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = label; tr.append(th); });
      head.append(tr);
      data.mappings.forEach(row => {
        const line = document.createElement('tr');
        Object.entries(columns).forEach(([key, label]) => cell(line, label, stage === 'import' && key === 'edition_id' && !Number(row[key]) ? 'Sans édition liée' : row[key] ?? '', key === 'result' ? 'rec-plain' : ''));
        if (stage !== 'import') {
          const td = document.createElement('td'); td.dataset.label = 'Correction et suggestions';
          const config = stage === 'guides' ? guideEditor(row)
            : assignments ? {kind:'edition_assignment', id:row.mapping_id, value:row.approved_guide_ids, choices:row.choices || [], label:'IDs accompagnateurs à affecter à l’édition '+(row.edition_id || row.short_name)}
            : {kind:'question', id:row.column, value:row.crm_field, options:data.question_options || [], choices:[...(row.choices || []).filter(choice => choice.value !== '@ignore'), {value:'@ignore', label:'Ignorer cette colonne', ariaLabel:'Ignorer la colonne '+row.column+' : '+row.excel_question}], label:'Question CRM ou colonne ignorée pour '+row.excel_question};
          if (assignments) td.append(inline.editor({kind:'edition_decision', id:row.mapping_id, value:row.decision, options:[{value:'include', label:'Inclure cette édition'}, {value:'exclude', label:'Exclure cette édition'}], label:'Décision pour l’édition '+(row.edition_id || row.short_name)}));
          td.append(inline.editor(config)); line.append(td);
        }
        rows.append(line);
      });
    }
    function extraTables(data) {
      const extra = q('extra'); extra.replaceChildren();
      const rows = stage === 'guides' ? data.assignments : null;
      if (!rows?.length) return;
      const title = document.createElement('h3'); title.textContent = 'Affectations des éditions à valider'; extra.append(title);
      const region = document.createElement('div'); region.className = 'src-table-wrap'; region.tabIndex = 0; region.setAttribute('role', 'region'); region.setAttribute('aria-label', title.textContent);
      const table = document.createElement('table'); table.className = 'src-table rec-eval-table';
      const titles = ['Édition', 'Actuellement dans le CRM', 'Proposition', 'Réponses', 'Évaluations existantes', 'Résultat', 'Affectation validée'];
      const head = table.createTHead().insertRow();
      titles.forEach(label => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = label; head.append(th); });
      const body = table.createTBody();
      rows.forEach(row => {
        const tr = body.insertRow();
        [row.short_name+' · '+row.departure_date+' · #'+row.edition_id, row.current_names, row.suggested_names, row.responses, row.existing_evaluations, row.result].forEach((value, index) => cell(tr, titles[index], value));
        const td = document.createElement('td'); td.dataset.label = titles[6];
        td.append(inline.editor({kind:'guide_assignment', id:row.edition_id, value:row.approved_guide_ids, label:'IDs accompagnateurs validés pour l’édition '+row.edition_id,
          choices:row.suggested_guide_ids && !row.unresolved ? [{value:row.suggested_guide_ids, label:'Valider : '+row.suggested_names+' ('+row.suggested_guide_ids+')'}] : []}));
        tr.append(td);
      });
      region.append(table); extra.append(region);
    }
    function render(data) {
      if (!data.xlsx || !data.summary || !Array.isArray(data.mappings)) throw new Error('Rapport incomplet. Réessayez.');
      report = data; inline.reset(data); cursor = 0; complete = false; results.clear();
      if (q('confirm')) { q('confirm').checked = false; q('results').hidden = true; q('apply').textContent = applyLabel; }
      stats(data.summary, Object.fromEntries(Object.keys(data.summary).map(key => [key, labels[key] || key])));
      drawMappings(data); extraTables(data);
      q('preview-count').textContent = '('+data.mappings.length+(stage === 'import' ? ' premières, points à vérifier en tête' : '')+' lignes)';
      q('preview').hidden = false; q('preview').open = true;
      if (q('recovery')) q('recovery').hidden = assignments ? false : !data.ready;
      say([data.message, ...(data.blockers || [])].join(' '));
    }
    async function verifyCorrections() {
      busy = true; controls(); say(assignments ? 'Vérification des corrections à appliquer dans le CRM…' : 'Vérification de vos choix et préparation de l’Excel corrigé…');
      try { const data = await inline.verify(); if (!ctx.destroyed()) render(data); return true; }
      catch (error) { say(error.message, true); return false; }
      finally { busy = false; controls(); }
    }
    q('analyse').addEventListener('click', async () => {
      if (busy || !inspection) return;
      if (inline.pending) { await verifyCorrections(); return; }
      const workbook = report ? new File([inline.blob()], report.filename) : file.files[0];
      clear(); busy = true; controls(); say('Analyse des correspondances et préparation du rapport…');
      try { const data = await call('analyse', workbook); if (!ctx.destroyed()) render(data); }
      catch (error) { say(error.message, true); }
      finally { busy = false; controls(); }
    }, {signal:ctx.signal});
    q('verify')?.addEventListener('click', () => { if (!busy && inline.pending) void verifyCorrections(); }, {signal:ctx.signal});
    q('download').addEventListener('click', async () => {
      if (!report || busy) return;
      if (inline.pending && !await verifyCorrections()) return;
      ctx.download(inline.blob(), report.filename);
    }, {signal:ctx.signal});
    q('apply')?.addEventListener('click', async () => {
      if (busy || inline.pending || !report?.ready || !q('confirm').checked || complete) return;
      busy = applying = true; controls();
      try {
        do {
          say('Recovery en cours : '+cursor+' '+(assignments ? 'éditions' : 'réponses')+' traitées…');
          const data = await call('apply');
          if (ctx.destroyed()) return;
          if (!Array.isArray(data.results) || !Number.isInteger(data.cursor) || (data.cursor <= cursor && !data.complete)) throw new Error('Progression interrompue. Reprenez le même plan.');
          data.results.forEach(row => results.set(row.reference, row)); cursor = data.cursor; complete = !!data.complete;
          q('results').hidden = !results.size;
        } while (!complete);
        if (assignments) {
          const updated = [...results.values()].filter(row => row.status === 'updated').length;
          report.mappings = report.mappings.map(row => {
            const saved = results.get('edition-'+row.edition_id);
            return saved ? {...row, current_names:saved.after_names, current_guide_ids:saved.after_guide_ids, result:saved.status === 'updated' ? 'Corrigée dans le CRM' : 'Déjà correcte dans le CRM'} : row;
          });
          drawMappings(report);
          const summary = {...report.summary, to_update:0, updated, unchanged:(report.summary.unchanged || 0) + results.size - updated};
          stats(summary, Object.fromEntries(Object.keys(summary).map(key => [key, labels[key] || key])));
          say(updated+' édition(s) corrigée(s) dans le CRM. '+(results.size - updated)+' déjà correcte(s) lors de l’application. '+(report.summary.blocked || 0)+' entrée(s) restent en attente. Actualisez le calendrier des éditions.');
          q('apply').textContent = 'Corrections enregistrées dans le CRM';
        } else {
          say('Recovery terminé : '+cursor+' réponses vérifiées ou importées. '+(report.summary.blocked || 0)+' réponse(s) restent en attente. Téléchargez les résultats.');
          q('apply').textContent = 'Recovery terminé';
        }
        ctx.notice(assignments ? 'Accompagnateurs corrigés.' : 'Évaluations importées.');
      } catch (error) { if (!ctx.destroyed()) { say(error.message+' Les lots terminés sont conservés.', true); q('apply').textContent = 'Reprendre le Recovery'; } }
      finally { busy = applying = false; if (!ctx.destroyed()) controls(); }
    }, {signal:ctx.signal});
    q('results')?.addEventListener('click', () => {
      const headers = assignments ? ['reference', 'status', 'edition_id', 'before_names', 'after_names', 'before_guide_ids', 'after_guide_ids'] : ['reference', 'status', 'evaluation_id', 'edition_id'];
      const quote = value => { let text = String(value ?? ''); if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'"+text; return '"'+text.replace(/"/g, '""')+'"'; };
      ctx.download(new Blob(['﻿'+[headers.join(','), ...[...results.values()].map(row => headers.map(key => quote(row[key])).join(','))].join('\r\n')], {type:'text/csv;charset=utf-8'}),
        assignments ? 'editions-recovery-accompagnateurs-results.csv' : 'evaluations-recovery-results.csv');
    }, {signal:ctx.signal});
    controls();
    return {pending:() => applying};
  }

  window.TriplanNextRecoveryEvaluations = {destinations, editions, migration};
})();
