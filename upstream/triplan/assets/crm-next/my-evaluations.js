/* « Mes évaluations » (#649): the read-only record of an anonymous customer evaluation. Same presentation as the customer
   evaluation record (evaluations.css), without its tools: no record number, copy, links, KPI change, history, presence
   or editing, even for an administrator. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tone=value=>value===''||!Number.isFinite(Number(value))?'neutral':Number(value)<=4?'bad':Number(value)<=7?'mid':'good';
  const badge=record=>'<span class="status-cell '+(record.ignored?'unpaid':'confirmed')+'">'+(record.ignored?'Ignorée dans les KPIs':'Incluse dans les KPIs')+'</span>';
  const skipped=answer=>'Non applicable'+(answer.not_applicable_label?'<small class="my-evaluation-na">'+esc(answer.not_applicable_label)+'</small>':'');
  function score(answer){
    const value=answer.not_applicable?skipped(answer):answer.value===''?'—':esc(answer.value)+'<small>/10</small>';
    return '<div class="evaluation-score" data-tone="'+(answer.not_applicable?'neutral':tone(answer.value))+'"><div class="my-evaluation-score-row"><span>'+esc(answer.label)+'</span><strong>'+value+'</strong></div></div>';
  }
  const comment=answer=>'<div class="evaluation-answer"><span>'+esc(answer.label)+'</span><p>'+(answer.not_applicable?skipped(answer):esc(answer.value||'Aucune réponse'))+'</p></div>';
  const card=(key,title,body)=>'<section class="card" data-my-evaluation-block="'+key+'"><div class="card-heading"><h3>'+title+'</h3></div>'+body+'</section>';
  function render(record){
    const ratings=record.answers.filter(answer=>answer.type==='rating'),texts=record.answers.filter(answer=>answer.type==='text');
    const facts=[['Origine',record.source_label],['Type',record.item_type_label],['Accompagnateurs',record.accompagnateurs]].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value||'—')+'</dd></div>').join('');
    return '<div class="evaluation-workspace my-evaluation-workspace"><section class="card evaluation-identity my-evaluation-identity"><div class="identity-top"><div><h2 id="record-name" tabindex="-1">'+esc(record.trip)+'</h2>'
      +(record.date?'<p>'+esc(record.date)+'</p>':'')+'</div></div><div class="contact-actions">'+badge(record)+'</div></section><div class="evaluation-details">'
      +card('context','Contexte','<dl class="identity-read workspace-facts">'+facts+'</dl>')
      +(record.answers.length?card('scores','Notes',ratings.length?'<div class="evaluation-scores">'+ratings.map(score).join('')+'</div>':'<p class="muted">Aucune réponse</p>')
        +card('answers','Commentaires du voyageur',texts.length?'<div class="evaluation-answers">'+texts.map(comment).join('')+'</div>':'<p class="muted">Aucune réponse</p>')
        :card('answers','Réponses','<p class="muted">Aucune réponse</p>'))
      +'</div></div>';
  }
  window.PrototypeMyEvaluations={render,tone};
})();
