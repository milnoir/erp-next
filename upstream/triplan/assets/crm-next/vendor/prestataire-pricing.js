(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normal = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
  const clone = value => JSON.parse(JSON.stringify(value));
  const normalize = value => ({type:'fixed',perPerson:false,fixed:'',default:'',approximate:'',conditions:[],capacities:[],...clone(value || {}),products:{...(value?.products || {})},capacityPrices:Object.fromEntries(Object.entries(value?.capacityPrices || {}).map(([target,prices]) => [target,{...prices}]))});
  const amount = (name, label, value = '', placeholder = '') => `<label class="lp-field"><span class="lp-field-label">${esc(label)}</span><span class="crm-pricing-amount"><input type="number" min="0" max="999999999" step="0.01" inputmode="decimal" name="${name}" value="${esc(value)}" placeholder="${esc(placeholder)}"><span>MAD</span></span></label>`;
  const companyFields = {legalName:'Raison sociale',ice:'ICE',rc:'Registre de commerce',taxId:'Identifiant fiscal',cnss:'CNSS',bank:'Banque',rib:'RIB',address:'Adresse'};

  function mount(root, {value, company, request, getApplicability, getType = () => '', capacitiesHost, invoiceHost, onChange = () => {}}) {
    let pricing = normalize(value), coords = {enabled:false,...company}, catalog = [], disposed = false;
    const expanded = new Set();
    root.classList.add('crm-pricing');
    for (const name of ['input','change']) root.addEventListener(name, event => event.stopPropagation());
    root.innerHTML = `
      <section class="crm-pricing-block">
        <h4>Facturation & entreprise</h4>
        <div class="crm-pricing-switches"><div data-invoice-slot></div><label class="crm-pricing-switch"><span><strong>Entreprise</strong><small>Coordonnées professionnelles</small></span><input type="checkbox" role="switch" data-company-enabled></label></div>
        <div class="crm-pricing-company" data-company-fields hidden>${Object.entries(companyFields).map(([key,label]) => `<label class="lp-field ${['legalName','address'].includes(key) ? 'crm-pricing-span' : ''}"><span class="lp-field-label">${label}</span>${key === 'address' ? `<textarea rows="2" maxlength="1000" data-company="${key}"></textarea>` : `<input type="text" maxlength="200" data-company="${key}" autocomplete="off">`}</label>`).join('')}</div>
      </section>
      <section class="crm-pricing-block">
        <div class="crm-pricing-heading"><h4>Tarification</h4><label class="crm-pricing-unit"><input type="checkbox" role="switch" data-per-person><span>Par personne</span></label></div>
        <div class="crm-pricing-types" role="group" aria-label="Formule de prix">${[['fixed','tag','Prix fixe','Un montant unique'],['product','map-location-dot','Par produit','Destination ou activité'],['conditional','list-check','Conditionnel','Selon vos conditions']].map(([type,icon,label,hint]) => `<button type="button" data-pricing-type="${type}" aria-pressed="false"><i class="fa-solid fa-${icon}" aria-hidden="true"></i><span><strong>${label}</strong><small>${hint}</small></span></button>`).join('')}</div>
        <div class="crm-pricing-base">
          <div data-pricing-fixed>${amount('fixed','Prix fixe')}</div>
          <div data-pricing-default hidden>${amount('default','Prix par défaut')}</div>
          <div data-pricing-approximate hidden>${amount('approximate','Prix approximatif / personne')}</div>
          <p class="crm-pricing-hint" data-unit-hint></p>
        </div>
        <div data-pricing-products hidden>
          <div class="crm-pricing-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" placeholder="Rechercher un produit applicable…" aria-label="Rechercher un tarif produit"></div>
          <p class="crm-pricing-hint" data-product-hint></p><div class="crm-pricing-product-list"></div>
        </div>
        <div data-pricing-conditions hidden><div class="crm-pricing-condition-head"><span>Condition</span><span>Prix (MAD)</span></div><div data-condition-list></div><button type="button" class="crm-pricing-add" data-condition-add><i class="fa-solid fa-plus" aria-hidden="true"></i> Ajouter une condition</button></div>
        <p class="crm-pricing-hint" data-pricing-status role="status"></p>
      </section>`;
    const q = selector => root.querySelector(selector), search = q('input[type=search]');
    if (invoiceHost) { q('[data-invoice-slot]').append(invoiceHost); invoiceHost.querySelector('input')?.addEventListener('change', onChange); }
    else q('[data-invoice-slot]').hidden = true;

    if (capacitiesHost) {
      capacitiesHost.classList.add('crm-pricing-capacities');
      capacitiesHost.innerHTML = `<div class="crm-pricing-heading"><h4>Capacités disponibles</h4><span data-capacity-count></span></div><p class="crm-pricing-hint">Ajoutez les capacités proposées par ce transporteur. Elles servent à filtrer les choix dans les éditions.</p><div class="crm-pricing-capacity-add"><label>Nombre de places<input type="number" min="1" max="999999" step="1" inputmode="numeric" data-capacity-input placeholder="Ex. : 20"></label><button type="button" class="crm-pricing-add" data-capacity-add><i class="fa-solid fa-plus" aria-hidden="true"></i> Ajouter</button></div><p class="crm-pricing-error" data-capacity-error role="status"></p><div data-capacity-list></div>`;
      const transport=document.createElement('div');transport.dataset.transportCapacities='';while(capacitiesHost.firstChild)transport.append(capacitiesHost.firstChild);capacitiesHost.append(transport);
      const accommodation=document.createElement('label');accommodation.className='lp-field';accommodation.dataset.accommodationCapacity='';
      accommodation.innerHTML='<span class="lp-field-label"><i class="fa-solid fa-bed" aria-hidden="true"></i> Capacité maximale</span><span class="crm-pricing-maximum-input"><input type="number" min="1" max="999999" step="1" inputmode="numeric" data-max-capacity placeholder="Non renseignée"><span>places</span></span>';capacitiesHost.append(accommodation);
      accommodation.querySelector('input').addEventListener('input',event=>{pricing.maxCapacity=event.target.value;onChange();});
      for (const name of ['input','change']) capacitiesHost.addEventListener(name, event => event.stopPropagation());
      const input = capacitiesHost.querySelector('[data-capacity-input]');
      const add = () => {
        const n = Number(input.value), error = capacitiesHost.querySelector('[data-capacity-error]');
        if (!/^[1-9][0-9]{0,5}$/.test(input.value)) { error.textContent = 'Saisissez un nombre entier entre 1 et 999 999.'; input.focus(); return; }
        if (pricing.capacities.includes(n)) { error.textContent = 'Cette capacité existe déjà.'; input.focus(); return; }
        pricing.capacities.push(n); pricing.capacities.sort((a,b) => a-b); input.value = ''; error.textContent = '';
        paintCapacities(); paintProducts(); onChange(); input.focus();
      };
      capacitiesHost.querySelector('[data-capacity-add]').addEventListener('click', add);
      input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); add(); } });
    }
    function paintCapacities() {
      if (!capacitiesHost) return;
      capacitiesHost.hidden = !['transport','hebergement'].includes(getType());
      capacitiesHost.querySelector('[data-transport-capacities]').hidden=getType()!=='transport';
      capacitiesHost.querySelector('[data-accommodation-capacity]').hidden=getType()!=='hebergement';
      capacitiesHost.querySelector('[data-max-capacity]').value=pricing.maxCapacity??'';
      capacitiesHost.querySelector('[data-capacity-count]').textContent = `${pricing.capacities.length} capacité${pricing.capacities.length > 1 ? 's' : ''}`;
      const host = capacitiesHost.querySelector('[data-capacity-list]');
      host.innerHTML = pricing.capacities.length ? `<table><thead><tr><th>Capacité</th><th><span class="visually-hidden">Actions</span></th></tr></thead><tbody>${pricing.capacities.map(n => `<tr><td><i class="fa-solid fa-bus-simple" aria-hidden="true"></i> <strong>${n}</strong> places</td><td><button type="button" class="crm-pricing-remove" data-capacity-remove="${n}" aria-label="Retirer la capacité ${n}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></td></tr>`).join('')}</tbody></table>` : '<p class="crm-pricing-empty">Aucune capacité. Ajoutez-en une pour proposer ce transporteur dans les éditions.</p>';
      host.querySelectorAll('[data-capacity-remove]').forEach(button => button.addEventListener('click', () => {
        pricing.capacities = pricing.capacities.filter(n => n !== Number(button.dataset.capacityRemove));
        paintCapacities(); paintProducts(); onChange(); capacitiesHost.querySelector('[data-capacity-input]').focus();
      }));
    }
    function sync() {
      q('[data-company-enabled]').checked = coords.enabled; q('[data-company-fields]').hidden = !coords.enabled;
      root.querySelectorAll('[data-company]').forEach(input => input.value = coords[input.dataset.company] || '');
      q('[data-per-person]').checked = pricing.perPerson;
      q('[data-unit-hint]').textContent = pricing.perPerson ? 'Montants en MAD / personne. Le coût reste unitaire dans l’édition.' : 'Montants en MAD pour la prestation.';
      for (const key of ['fixed','default','approximate']) q(`[name="${key}"]`).value = pricing[key];
      for (const section of ['fixed','default','approximate','products','conditions']) {
        const shown = section === 'fixed' ? pricing.type === 'fixed' : section === 'default' ? pricing.type === 'conditional' : section === 'approximate' ? pricing.type === 'conditional' && pricing.perPerson : section === 'products' ? pricing.type === 'product' : pricing.type === 'conditional';
        const host = q(`[data-pricing-${section}]`); host.hidden = !shown; host.querySelectorAll('input,textarea,button').forEach(input => input.disabled = !shown);
      }
      root.querySelectorAll('[data-pricing-type]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.pricingType === pricing.type)));
      paintCapacities(); paintProducts(); paintConditions();
    }
    function paintProducts() {
      const host = q('.crm-pricing-product-list'); host.replaceChildren();
      const rules = getApplicability?.() || {mode:'all',exclusions:[]}, transport = getType() === 'transport';
      q('[data-product-hint]').textContent = (transport ? 'Ouvrez une destination pour saisir les prix par capacité. ' : '') + 'NA = tarif non renseigné. Le coût sera à saisir dans l’édition, sans prix de remplacement.';
      const rows = catalog.filter(row => rules.mode === 'all' ? !(rules.exclusions || []).includes(row.id) : (rules.targets || []).includes(row.id)).filter(row => normal(row.name + ' ' + row.group).includes(normal(search.value)));
      rows.forEach(row => {
        const matrix = transport && row.id.startsWith('destination:');
        const div = document.createElement(matrix ? 'details' : 'div');
        div.className = matrix ? 'crm-pricing-destination' : 'crm-pricing-product-row';
        if (matrix) {
          const prices = pricing.capacityPrices[row.id] || {}, count = pricing.capacities.filter(n => prices[n] != null && prices[n] !== '').length;
          div.open = expanded.has(row.id);
          div.innerHTML = `<summary><i class="fa-solid fa-chevron-right" aria-hidden="true"></i><span><strong>${esc(row.name)}</strong><small>${count} / ${pricing.capacities.length} tarifs renseignés</small></span><span class="crm-pricing-count">${pricing.capacities.length} capacités</span></summary><div class="crm-pricing-capacity-rates">${pricing.capacities.length ? pricing.capacities.map(n => `<div class="crm-pricing-capacity-rate"><span><strong>${n}</strong> places</span>${amount('capacityPrice',`${row.name} — ${n} places`, prices[n] ?? '', 'NA')}</div>`).join('') : '<p class="crm-pricing-empty">Ajoutez des capacités dans la section Applicabilité.</p>'}</div>`;
          div.addEventListener('toggle', () => div.open ? expanded.add(row.id) : expanded.delete(row.id));
          div.querySelectorAll('input').forEach((input, index) => input.addEventListener('input', () => {
            pricing.capacityPrices[row.id] = {...(pricing.capacityPrices[row.id] || {}), [pricing.capacities[index]]: input.value};
            const count = pricing.capacities.filter(n => pricing.capacityPrices[row.id][n] != null && pricing.capacityPrices[row.id][n] !== '').length;
            div.querySelector('summary small').textContent = `${count} / ${pricing.capacities.length} tarifs renseignés`; onChange();
          }));
        } else {
          div.innerHTML = `<span><strong>${esc(row.name)}</strong><small>${esc(row.group)}</small></span>${amount('product',`Prix — ${row.name}`,pricing.products[row.id] ?? '', 'NA')}`;
          div.querySelector('input').addEventListener('input', event => { pricing.products[row.id] = event.target.value; onChange(); });
        }
        div.querySelectorAll('input').forEach(input => input.disabled = pricing.type !== 'product'); host.append(div);
      });
      if (!rows.length) host.innerHTML = '<p class="crm-pricing-empty">Aucun produit applicable trouvé.</p>';
    }
    function paintConditions() {
      const host = q('[data-condition-list]'); host.replaceChildren();
      pricing.conditions.forEach((row,index) => {
        const div = document.createElement('div'); div.className = 'crm-pricing-condition-row';
        div.innerHTML = `<input type="text" maxlength="1000" required aria-label="Condition ${index+1}" value="${esc(row.condition)}" placeholder="Ex. : groupe de 20 personnes">${amount('conditionPrice',`Prix de la condition ${index+1}`,row.price)}<button type="button" class="crm-pricing-remove" aria-label="Retirer la condition ${index+1}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>`;
        const text = div.querySelector('input[type=text]'), price = div.querySelector('input[type=number]'); price.required = true;
        [text,price].forEach(input => { input.disabled = pricing.type !== 'conditional'; input.addEventListener('input', () => { row.condition = text.value; row.price = price.value; onChange(); }); });
        div.querySelector('button').addEventListener('click', () => { pricing.conditions.splice(index,1); paintConditions(); onChange(); q('[data-condition-add]').focus(); }); host.append(div);
      });
    }
    root.querySelectorAll('[data-pricing-type]').forEach(button => button.addEventListener('click', () => { pricing.type = button.dataset.pricingType; sync(); onChange(); }));
    for (const key of ['fixed','default','approximate']) q(`[name="${key}"]`).addEventListener('input', event => { pricing[key] = event.target.value; if (key === 'default') paintProducts(); onChange(); });
    q('[data-per-person]').addEventListener('change', event => { pricing.perPerson = event.target.checked; sync(); onChange(); });
    q('[data-company-enabled]').addEventListener('change', event => { coords.enabled = event.target.checked; q('[data-company-fields]').hidden = !coords.enabled; onChange(); });
    root.querySelectorAll('[data-company]').forEach(input => input.addEventListener('input', () => { coords[input.dataset.company] = input.value; onChange(); }));
    q('[data-condition-add]').addEventListener('click', () => { pricing.conditions.push({condition:'',price:''}); paintConditions(); onChange(); q('[data-condition-list]').lastElementChild.querySelector('input').focus(); });
    search.addEventListener('input', paintProducts); search.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    sync(); q('[data-pricing-status]').textContent = 'Chargement des produits…';
    request('triplan_prestataire_applicability', {operation:'catalog'}).then(data => { if (disposed) return; catalog = data.rows || []; paintProducts(); q('[data-pricing-status]').textContent = ''; }).catch(error => { if (!disposed) q('[data-pricing-status]').textContent = error.message; });
    return {get:() => clone(pricing), company:() => ({...coords}), set:(next,company) => { pricing = normalize(next); coords = {enabled:false,...company}; sync(); }, refresh:() => {paintCapacities(); paintProducts();}, destroy:() => {disposed = true;}};
  }
  window.TriplanPrestatairePricing = {mount};
})();
