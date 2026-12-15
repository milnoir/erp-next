/* One presentation adapter for the existing single-date and column-range engines. */
(() => {
  const {t}=window.CrmNextI18n;
  const $=window.jQuery, original=$.fn.daterangepicker;
  function decorate(picker){
    const root=picker.container[0];
    root.querySelectorAll('.calendar-table td[data-title]').forEach(cell=>{
      const match=cell.dataset.title.match(/r(\d)c(\d)/),side=cell.closest('.drp-calendar').classList.contains('left')?'leftCalendar':'rightCalendar';
      const day=picker[side].calendar?.[+match[1]]?.[+match[2]];if(!day)return;
      const departure=picker.prototypeDepartures?.find(row=>row.date===day.format('YYYY-MM-DD'));
      cell.innerHTML=`<span class="calendar-day">${day.date()}${departure?`<small class="calendar-capacity">${departure.left}</small>`:''}</span>`;
      cell.setAttribute('aria-label',day.format('DD/MM/YYYY')+(departure?`, ${departure.left} place${departure.left>1?'s':''} disponible${departure.left>1?'s':''}`:''));
      cell.classList.toggle('departure-available',!!departure);
    });
    root.querySelectorAll('th.prev,th.next').forEach(arrow=>{
      arrow.setAttribute('role','button');arrow.tabIndex=0;
      arrow.setAttribute('aria-label',arrow.classList.contains('prev')?t('Mois précédent'):t('Mois suivant'));
      arrow.innerHTML=`<i class="fa-solid fa-chevron-${arrow.classList.contains('prev')?'left':'right'}" aria-hidden="true"></i>`;
    });
    root.querySelectorAll('.monthselect').forEach(node=>node.setAttribute('aria-label',t('Mois')));
    root.querySelectorAll('.yearselect').forEach(node=>node.setAttribute('aria-label',t('Année')));
    window.CrmNextControls?.enhance(root);
  }
  $.fn.daterangepicker=function(options,...args){
    const result=original.call(this,typeof options==='object'?{showDropdowns:true,...options}:options,...args);
    this.each(function(){
      const picker=$(this).data('daterangepicker');if(!picker||picker.prototypeCalendar)return;
      picker.prototypeCalendar=true;
      const root=picker.container[0];
      // The engine replaces its header; return keyboard focus to the replacement.
      root.addEventListener('change',event=>{
        if(!event.target.matches('.monthselect,.yearselect'))return;
        const side=event.target.closest('.drp-calendar').classList.contains('left')?'left':'right',part=event.target.matches('.monthselect')?'month':'year';
        queueMicrotask(()=>{const select=root.querySelector('.'+side+' .'+part+'select'),custom=select?.nextElementSibling;const target=custom&&!custom.hidden?custom.querySelector('button'):select;target?.focus({preventScroll:true});});
      },true);
      root.addEventListener('keydown',event=>{
        if(!['Enter',' '].includes(event.key)||!event.target.matches('th.prev,th.next'))return;
        const selector=event.target.matches('.prev')?'th.prev':'th.next';queueMicrotask(()=>root.querySelector(selector)?.focus({preventScroll:true}));
      },true);
      const update=picker.updateCalendars;
      picker.updateCalendars=function(...args){const result=update.apply(this,args);decorate(this);return result;};
      decorate(picker);
    });return result;
  };
  window.CrmNextCalendarPicker={decorate};
})();
