/* The Marketing dashboard's « Délai entre le premier contact et la réservation » block (#1588): hook dashboardRenderers,
   kind first_contact. The dashboards module draws payload.chart; this file adds the two shares, which are also the
   chart's legend, and the notes. Every figure comes from the server (FirstContactDelay). */
(() => {
  'use strict';
  const HELP = [
    'Le premier contact est suivi sur un seul navigateur, pendant 90 jours au plus. Un client qui change d’appareil compte comme un nouveau contact : son délai réel est plus long.',
    '« Avant le 1er déc. 2026, sans date » : clients venus par un lien de campagne quand la date n’était pas encore enregistrée. Ils comptent dans « Plus tard ».',
    'Une famille compte pour une réservation. Tous les produits sont comptés, sauf les leads supprimés ou exclus des statistiques.',
  ];
  const opened = new Set(); // Blocks whose help is open: a quiet refresh repaints them.
  window.CrmNextHooks?.provide('dashboardRenderers', {...window.CrmNextHooks.get('dashboardRenderers'), first_contact:{
    html(payload, {id, title, esc, number, date, empty}) {
      const bookings = count => number(count)+(count > 1 ? ' réservations' : ' réservation'), {chart} = payload;
      const share = (index, rate, count) => '<li><span class="ad-costs-key" style="background:'+window.CrmNextDashboardCharts.palette[chart.datasets[index].color]+'" aria-hidden="true"></span>'
        +esc(chart.datasets[index].label)+' <strong>'+(rate == null ? '—' : number(rate)+' %')+'</strong> '+bookings(count)+'</li>';
      return '<ul class="first-contact-shares">'+share(0, payload.within_rate, payload.within)+share(1, payload.later_rate, payload.later)+'</ul>'
        +(payload.limited ? '<p class="ad-costs-remark" role="note">Réservations comptées à partir du '+esc(date(payload.counted_from))+' seulement : avant cette date, les délais longs ne sont pas mesurés.</p>' : '')
        +(payload.total ? '<div class="dashboard-chart"><canvas role="img" aria-label="'+esc(title)+'" aria-describedby="dashboard-values-'+id+'"></canvas></div>'
          +'<div class="sr-only" id="dashboard-values-'+id+'"><table><caption>'+esc(title)+'</caption><thead><tr><th scope="col">Délai</th><th scope="col">Réservations</th></tr></thead><tbody>'
          +payload.bars.map(bar => '<tr><th scope="row">'+esc(bar.label)+'</th><td>'+number(bar.count)+'</td></tr>').join('')+'</tbody></table></div>'
          : empty('Aucune réservation à afficher sur cette période'))
        +(payload.no_first_contact ? '<p class="ad-costs-remark">'+bookings(payload.no_first_contact)+' sans premier contact connu (saisie par l’équipe, par exemple), hors graphique.</p>' : '')
        +'<details class="ad-costs-help"'+(opened.has(id) ? ' open' : '')+'><summary>Comment lire ce graphique</summary><ul>'+HELP.map(text => '<li>'+esc(text)+'</li>').join('')+'</ul></details>';
    },
    bind(content, {id}) {
      const help = content.querySelector('.ad-costs-help'), toggle = () => { if (help.open) opened.add(id); else opened.delete(id); };
      help.addEventListener('toggle', toggle);
      return () => help.removeEventListener('toggle', toggle);
    },
  }});
})();
