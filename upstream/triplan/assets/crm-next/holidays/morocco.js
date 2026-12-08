/* Moroccan public holidays, a dataset for holidays.js (#1047). Official sources and update procedure:
   docs/EDITION-HOLIDAYS.md. The classic CRM's assets/js/admin/editions/morocco-holidays.js holds the same dates;
   tests/jest/crm-next-holidays.test.js keeps both lists equal. Only replace a forecast after verifying a Moroccan
   official announcement. */
window.CrmNextHolidays.register('morocco', {
  label: { fr: 'Jours fériés au Maroc', en: 'Public holidays in Morocco' },
  provisionalNote: { fr: 'Date prévisionnelle — à confirmer par les autorités marocaines.', en: 'Provisional date — to be confirmed by the Moroccan authorities.' },
  confirmedNote: { fr: 'Date confirmée au Maroc.', en: 'Date confirmed in Morocco.' },
  fixed: [
    ['01-01', { fr: 'Nouvel An', en: 'New Year’s Day' }],
    ['01-11', { fr: 'Manifeste de l’Indépendance', en: 'Independence Manifesto Day' }],
    ['01-14', { fr: 'Nouvel An amazigh', en: 'Amazigh New Year' }, 2024],
    ['05-01', { fr: 'Fête du Travail', en: 'Labour Day' }],
    ['07-30', { fr: 'Fête du Trône', en: 'Throne Day' }],
    ['08-14', { fr: 'Récupération de Oued Eddahab', en: 'Oued Eddahab Day' }],
    ['08-20', { fr: 'Révolution du Roi et du Peuple', en: 'Revolution of the King and the People' }],
    ['08-21', { fr: 'Fête de la Jeunesse', en: 'Youth Day' }],
    ['10-31', { fr: 'Fête de l’Unité', en: 'Unity Day' }, 2026],
    ['11-06', { fr: 'Anniversaire de la Marche Verte', en: 'Green March Day' }],
    ['11-18', { fr: 'Fête de l’Indépendance', en: 'Independence Day' }],
  ],
  religious: [
    { id: 'moharram', month: 1, day: 1, duration: 1, name: { fr: 'Nouvel An hégirien', en: 'Islamic New Year' } },
    { id: 'mawlid', month: 3, day: 12, duration: 2, name: { fr: 'Aïd Al-Mawlid', en: 'Eid al-Mawlid' } },
    { id: 'fitr', month: 10, day: 1, duration: 2, name: { fr: 'Aïd Al-Fitr', en: 'Eid al-Fitr' } },
    { id: 'adha', month: 12, day: 10, duration: 2, name: { fr: 'Aïd Al-Adha', en: 'Eid al-Adha' } },
  ],
  confirmed: {
    '1447-fitr': '2026-03-20', '1447-adha': '2026-05-27',
    '1448-moharram': '2026-06-17', '1448-mawlid': '2026-08-25',
  },
});
