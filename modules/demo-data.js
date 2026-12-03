/* Synthetic demo data. Every name, address and amount here is invented. Delete this file when you
   connect a real backend (see docs/BACKEND.md). Deterministic, so screenshots and tests are stable. */
(() => {
  'use strict';
  let seed = 20261203;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const pad = (n) => String(n).padStart(2, '0');
  const dateBetween = (from, days) => {
    const date = new Date(from);
    date.setDate(date.getDate() + Math.floor(random() * days));
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };

  const prefixes = ['North', 'Blue', 'Summit', 'Cedar', 'Harbor', 'Atlas', 'Nova', 'Pioneer', 'Silver', 'Golden', 'Bright', 'Lumen', 'Vertex', 'Orchid', 'Granite'];
  const suffixes = ['Logistics', 'Foods', 'Studio', 'Systems', 'Retail', 'Clinic', 'Partners', 'Works', 'Labs', 'Trading', 'Hotels', 'Motors'];
  const first = ['Lina', 'Omar', 'Sofia', 'Yanis', 'Maya', 'Noah', 'Ines', 'Adam', 'Sara', 'Hugo', 'Nora', 'Ilyes', 'Emma', 'Rayan', 'Lea'];
  const last = ['Bennani', 'Durand', 'El Amrani', 'Martin', 'Haddad', 'Moreau', 'Alaoui', 'Bernard', 'Tazi', 'Petit', 'Chraibi', 'Roux'];
  const cities = [['Casablanca', 'MA'], ['Rabat', 'MA'], ['Marrakesh', 'MA'], ['Paris', 'FR'], ['Lyon', 'FR'], ['Madrid', 'ES'], ['Lisbon', 'PT'], ['Brussels', 'BE']];
  const owners = ['Alex Martin', 'Samira Idrissi', 'Jonas Weber', 'Claire Dubois'];
  const segments = ['smb', 'enterprise', 'public'];
  const statuses = ['lead', 'active', 'active', 'active', 'inactive'];

  const customers = Array.from({ length: 64 }, (_, index) => {
    const company = `${pick(prefixes)} ${pick(suffixes)}`;
    const person = `${pick(first)} ${pick(last)}`;
    const [city, country] = pick(cities);
    const slug = company.toLowerCase().replace(/[^a-z]+/g, '');
    return {
      id: 1001 + index,
      name: company,
      contact: person,
      email: `${person.split(' ')[0].toLowerCase()}@${slug}.example`,
      phone: `+212 6${Math.floor(10000000 + random() * 89999999)}`,
      city, country,
      segment: pick(segments),
      status: pick(statuses),
      owner: pick(owners),
      vip: random() > .82,
      credit_limit: Math.round(5 + random() * 95) * 1000,
      created: dateBetween('2025-01-01', 640),
      notes: random() > .6 ? 'Prefers e-mail. Quarterly review with the account owner.' : '',
    };
  });

  const products = [['Annual licence', 1200], ['Support pack', 450], ['Onboarding day', 900], ['Hardware kit', 320], ['Training seat', 180], ['Custom report', 650]];
  const orderStatuses = ['draft', 'confirmed', 'confirmed', 'shipped', 'delivered', 'delivered', 'cancelled'];
  const orders = Array.from({ length: 180 }, (_, index) => {
    const customer = pick(customers);
    const [product, price] = pick(products);
    return {
      id: 5001 + index,
      number: `SO-${String(24000 + index)}`,
      customer_id: customer.id,
      customer_name: customer.name,
      product,
      quantity: 1 + Math.floor(random() * 12),
      unit_price: price,
      status: pick(orderStatuses),
      date: dateBetween('2026-01-01', 330),
      notes: '',
    };
  });

  window.DemoData = { customers, orders };
})();
