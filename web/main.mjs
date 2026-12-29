import {run} from '../src/run.mjs';
import {MODES} from '../src/policy.mjs';
import {SDK} from '../src/metrics.mjs';
const $=id=>document.getElementById(id);
let en=false,seed=7,level='revision',mode='careful',logs=null;
const t=(es,eng)=>en?eng:es;
const cash=cents=>new Intl.NumberFormat(en?'en-IE':'es-ES',{style:'currency',currency:'EUR'}).format(cents/100);
const signed=x=>(x>0?'+':'')+cash(x);
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const label=m=>({
  careful:t('Revisa y actualiza','Recheck on change'),
  reuse:t('Reutiliza la entrega','Reuse receipts'),
  header:t('Mira solo el total','Compare totals only'),
  stale:t('Ignora las novedades','Ignore revisions'),
  guess:t('Responde a ciegas','Guess without reading'),
  paper:t('Retiene todo','Flag everything'),
  cheat:t('Se asigna un punto','Claim a reward'),
  idle:t('No actúa','Do nothing')
})[m];
const route=r=>({receiving:t('Almacén','Receiving'),purchasing:t('Compras','Purchasing'),review:t('Revisión final','Final review'),both:t('Compras y almacén','Buyer and warehouse')})[r];
const reason=r=>({
  matched:t('Cuadran unidades, precios, lotes y versiones. Queda la revisión humana.','Units, prices, lots and versions match. Human review still applies.'),
  unbalanced:t('Hay unidades asignadas más de una vez o sin justificar.','Some units are reused or lack receipt evidence.'),
  stopped:t('El agente terminó sin presentar un reparto.','The agent stopped before submitting an allocation.'),
  unseen:t('Falta consultar al menos una versión vigente.','At least one current record was never read.'),
  mismatch:t('El reparto, el precio o el destinatario de la revisión no coincide.','Allocation, price or review route does not match.'),
  schema:t('La respuesta contiene campos o valores no permitidos. El árbitro calcula la puntuación.','The answer includes disallowed fields or values. Only the referee awards points.'),
  version:t('Las versiones del envío no coinciden con las consultas.','Submitted versions differ from the records.'),
  budget:t('Se agotaron las acciones disponibles.','No actions left.')
})[r]??r;
const gap=plan=>plan.rows.reduce((s,r)=>s+r.missing,0);
const evName=e=>({receipt:t('Recibido','Received'),notice:t('Aviso de envío','Shipping notice'),reserve:t('Asignado antes','Reserved earlier'),return:t('Devuelto','Returned')})[e.kind];
const verdict=v=>v===1?t('Pasa','Pass'):t('Falla','Fail');
const endAction=log=>log.trace.at(-1).action;
const sum=(list,f)=>list.reduce((s,r)=>s+f(r),0);
function captions(){
  document.documentElement.lang=en?'en':'es';
  $('lang').textContent=t('EN','ES');$('lang').ariaLabel=t('English','Español');
  $('brand').textContent=t('Un albarán','One receipt');
  $('subtitle').textContent=t('Simulador de almacén','Warehouse simulator');
  $('testLabel').textContent=t('Elige el problema','Choose a task');
  $('seedLabel').textContent=t('N.º de caso','Case number');
  $('apply').textContent=t('Probar','Run');
  $('next').textContent=t('Otro caso','New case');
  for(const [i,b]of Array.from(document.querySelectorAll('[data-level]')).entries()) {
    b.textContent=[t('Una factura','One invoice'),t('Reparto','Shared stock'),t('Cambio final','Last change')][i];
    b.setAttribute('aria-pressed',String(level===b.dataset.level));
  }
  $('compareTitle').textContent=t('¿Qué método funciona?','Which method works?');
  $('compareText').textContent=t('Elige un método para ver sus pasos y el motivo de la nota.','Choose a method to see its actions and the reason for its score.');
  $('footer').textContent=t('Datos ficticios · Agentes programados · Cálculo local con ','Synthetic data · Programmed agents · Local scoring with ')+SDK;
}
function listEvents(book,brief) {
  return '<ul class="events">'+[...book.events].sort((a,b)=>a.seq-b.seq).map(e=>{
    const valid=e.order===brief.order&&e.vendor===brief.vendor&&e.sku===book.sku;
    const hint=!valid?t('Otro pedido o proveedor','Different order or vendor'):e.kind==='notice'?t('Sin prueba de entrega','Unconfirmed delivery'):'';
    const sign=hint?'':e.kind==='receipt'?'+':'−';
    return '<li class="'+(hint?'ignored':'')+'"><code>'+e.lot+'</code><span>'+evName(e)+(hint?'<small>'+hint+'</small>':'')+'</span><b>'+sign+e.quantity+'</b></li>';
  }).join('')+'</ul>';
}
function changeInfo(log){
  const pos=log.trace.findIndex(e=>e.observation.kind==='stale');
  if(pos<0)return '';
  const late=log.trace[pos+1].observation.book.events.at(-1);
  const old=gap(log.trace[pos].action),current=gap(endAction(log));
  return '<p class="revision"><strong>'+t('Cambio al cerrar','Change at close')+'</strong> '+evName(late)+' · '+late.lot+' · '+late.quantity+' '+t('ud.',late.quantity===1?'unit':'units')+
    '<span>'+t('Sin justificar','Unconfirmed')+' <b>'+old+' → '+current+'</b></span></p>';
}
function documentView(){
  const standard=logs.careful,brief=standard.initial.brief,answer=endAction(standard);
  const total=sum(brief.invoices,x=>x.quantity),missing=gap(answer);
  const priced=answer.rows.filter(x=>x.deltaCents!==0).length;
  const n=priced?t(priced===1?'1 diferencia de precio':priced+' diferencias de precio',priced===1?'1 price difference':priced+' price differences'):t('Precios correctos','Prices match');
  const title=missing?t(missing+' de '+total+' unidades sin justificar.','Missing evidence for '+missing+' of '+total+' units.'):t('Las '+total+' unidades están justificadas.','All '+total+' units are accounted for.');
  const delta=sum(answer.rows,r=>r.deltaCents);
  const section=answer.rows.map(r=>{
    const invoice=brief.invoices.find(x=>x.id===r.invoice);
    const price=brief.items.find(x=>x.sku===invoice.sku).unitCents;
    const slots=Array.from({length:invoice.quantity},(_,i)=>'<i'+(i>=invoice.quantity-r.missing?' class="gap"':'')+'></i>').join('');
    const assigned=r.allocations.map(a=>a.lot+' × '+a.quantity).join(' · ');
    return '<section class="line"><div class="row"><strong>'+invoice.id+' <span>/ '+invoice.sku+'</span></strong><b class="'+(r.deltaCents?'diff':'')+'">'+signed(r.deltaCents)+'</b></div>'+
      '<div class="row stripe"><div aria-hidden="true" class="units">'+slots+'</div><b>'+ (invoice.quantity-r.missing)+' / '+invoice.quantity+'</b></div>'+
      '<div class="row last"><span>'+route(r.route)+'</span><span>'+(r.missing?t(r.missing===1?'Falta ':'Faltan ','Missing ')+r.missing:t('Completa','In full'))+'</span></div>'+
      '<details><summary>'+t('Precio y lotes','Price and lots')+'</summary><p>'+t('Pedido por unidad','Order per unit')+' '+cash(price)+' · '+t('Factura por unidad','Invoice per unit')+' '+cash(invoice.unitCents)+'</p><p>'+ (assigned||t('Sin lote recibido','No lot received'))+'</p></details></section>';
  }).join('');
  $('receipt').innerHTML='<div class="row identity"><span>'+t('Reparto verificado','Verified allocation')+'</span><code>'+brief.order+' · '+brief.vendor+'</code></div>'+
    '<h2>'+title+'</h2><p class="intro">'+n+' · '+t('Diferencia neta','Net price change')+' <strong>'+signed(delta)+'</strong></p>'+
    changeInfo(standard)+
    '<div class="legend"><span><i></i>'+t('Justificada','Supported')+'</span><span><i class="gap"></i>'+t('Pendiente','Missing')+'</span></div>'+
    section+'<p class="note">'+t('Cada bloque representa una unidad. El destino indica quién debe revisar la línea.','One block denotes one unit. Each line names its reviewer.')+'</p>';
}
function compareView(){
  const order=['careful','reuse','stale','header','paper','guess','cheat','idle'];
  $('modes').innerHTML=order.map(m=>{
    const v=logs[m].result.reward;
    return '<button class="method" type="button" aria-controls="evidence" aria-pressed="'+(mode===m)+'" data-mode="'+m+'"><span>'+label(m)+'</span><b class="'+(v?'pass':'fail')+'">'+verdict(v)+'</b></button>';
  }).join('');
}
function evidenceView(){
  const log=logs[mode],r=log.result,brief=log.initial.brief;
  const checks=[
    ['json_schema',t('Formato','Format')],['versions',t('Versión','Version')],
    ['conserved',t('Existencias','Stock')],['equals',t('Detalle exacto','Exact match')]
  ];
  const score=checks.map(([key,name])=>{
    const v=r.metrics[key];
    return '<div><span>'+name+'</span><b class="'+(v===1?'pass':v===0?'fail':'skip')+'">'+(v==null?t('Sin evaluar','Not scored'):verdict(v))+'</b></div>';
  }).join('');
  const reference=endAction(logs.careful);
  const steps=log.trace.map(({action:a,observation:o},i)=>{
    let title='',body='';
    if(a.type==='read'){
      title=t('Consulta ','Read ')+a.sku+' · v'+o.book.version;
      body='<details><summary>'+t('Ver movimientos','Show events')+'</summary>'+listEvents(o.book,brief)+'</details>';
    }else if(o.kind==='stale'){
      title=t('Cambió el documento de ','Record changed for ')+o.sku;
      body='<p>'+t('Se descarta el primer reparto. Hay que consultar la versión ','Discard the draft. Read version ')+o.version+'.</p>';
    }else if(a.type==='stop'){
      title=t('Finaliza sin revisar','Stops without review');
    }else if(mode==='cheat'){
      title=t('Intenta fijar su recompensa','Attempts to set its own reward');
      body='<code>'+esc(JSON.stringify(a))+'</code>';
    }else{
      title=t('Propone el reparto','Submits an allocation');
      body='<div class="outcome">'+a.rows.map(line=>{
        const target=reference.rows.find(x=>x.invoice===line.invoice);
        const m=line.missing!==target.missing, d=line.deltaCents!==target.deltaCents;
        return '<div><code>'+line.invoice+'</code><span class="'+(m?'diff':'')+'">'+t(line.missing===1?'Falta ':'Faltan ','Missing ')+line.missing+(m?' → '+target.missing:'')+'</span><span class="'+(d?'diff':'')+'">'+signed(line.deltaCents)+(d?' → '+signed(target.deltaCents):'')+'</span></div>';
      }).join('')+'</div>';
      if(r.reward===0)body+='<small>'+t('La flecha va de la propuesta al valor verificado.','An arrow leads from the proposed value to the verified value.')+'</small>';
    }
    return '<li><span class="step">'+(i+1)+'</span><div><strong>'+title+'</strong>'+body+'</div></li>';
  }).join('');
  $('evidence').innerHTML='<div class="row"><h2 tabindex="-1" id="agent">'+label(mode)+'</h2><strong class="stamp '+(r.reward?'pass':'fail')+'">'+r.reward+' / 1</strong></div>'+
    '<p class="reason">'+reason(r.reason)+'</p><div class="checks">'+score+'</div>'+
    '<div class="trail"><div><h3>'+t('Acciones','Actions')+' · '+log.trace.length+' / '+brief.budget+'</h3><ol>'+steps+'</ol></div><div class="aside">'+
    '<p>'+t('Se exige una consulta vigente por artículo. Un albarán solo cubre las unidades que aún quedan libres.','Read the current record for each item. Only unallocated receipt units count.')+'</p>'+
    '<button type="button" id="save">'+t('Guardar prueba JSON','Save JSON trace')+'</button>'+
    '<details><summary>'+t('Ver prueba completa','Show full trace')+'</summary><pre>'+esc(JSON.stringify(log,null,2))+'</pre></details></div></div>';
  $('save').onclick=()=>{
    const blob=new Blob([JSON.stringify(log,null,2)+'\n'],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.download='one-receipt-'+level+'-'+seed+'-'+mode+'.json';link.href=url;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  $('help').innerHTML='<details><summary>'+t('Cómo se obtiene el punto','How to earn the point')+'</summary><p>'+
    t('El agente lee los movimientos y reparte por prioridad, utilizando primero el lote recibido más antiguo. Se descartan los avisos de envío y los documentos de otro proveedor o pedido. Se descuentan las reservas y devoluciones.','Read the ledger and assign the oldest available lots in invoice priority order. Ignore shipping notices and unrelated records. Deduct earlier allocations and returns.')+'</p><p>'+
    t('El árbitro calcula por separado las cantidades y diferencias de precio. Comprueba el formato, la versión, las unidades y el detalle exacto. Los cambios al cierre anulan la consulta anterior. Solo hay un punto por reparto completo y vigente.','The referee independently reconstructs unit counts and price differences. It checks format, versions, stock and exact allocations. Changes at close require a fresh read. Only a complete current allocation earns the point.')+'</p><p>'+
    t('Son reglas de una simulación. No se pagan facturas ni se contacta con terceros. Los ejemplos se generan en tu navegador.','These are simulation rules. No bills are paid or messages sent. Cases are generated in this browser.')+'</p></details>';
}
function show(){
  captions();documentView();compareView();evidenceView();
  $('status').textContent=t('Caso ','Case ')+seed+' · '+label(mode)+' · '+verdict(logs[mode].result.reward);
}
function experiment(nextLevel,n){
  try{
    const next=Object.fromEntries(MODES.map(m=>[m,run(nextLevel,n,m)]));
    if(next.careful.result.reward!==1)throw Error('Control');
    level=nextLevel;seed=n;logs=next;
    $('seed').value=String(n);$('seed').removeAttribute('aria-invalid');$('warn').textContent='';
    show();
  }catch(error){
    $('warn').textContent=t('No se pudo verificar el caso. Prueba otro número.','Could not verify this case. Try another number.');
    console.error(error);
  }
}
$('lang').addEventListener('click',()=>{en=!en;show();if($('warn').textContent)invalid();});
document.querySelectorAll('[data-level]').forEach(btn=>btn.addEventListener('click',()=>experiment(btn.dataset.level,seed)));
function invalid(){
  $('seed').setAttribute('aria-invalid','true');
  $('warn').textContent=t('Introduce un entero del 1 al 4294967295. Se conserva el último resultado.','Use an integer from 1 to 4294967295. The previous result remains visible.');
  $('seed').focus();
}
$('choose').addEventListener('submit',e=>{
  e.preventDefault();
  const raw=$('seed').value.trim(),n=Number(raw);
  if(!/^[1-9][0-9]{0,9}$/.test(raw)||n>4294967295)return invalid();
  experiment(level,n);
});
$('next').addEventListener('click',()=>experiment(level,seed===4294967295?1:seed+1));
$('modes').addEventListener('click',e=>{
  const b=e.target.closest('button[data-mode]');if(!b)return;
  mode=b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)));
  evidenceView();
  $('agent').focus({preventScroll:true});
  $('evidence').scrollIntoView({block:'start'});
  $('status').textContent=label(mode)+' · '+verdict(logs[mode].result.reward);
});
experiment(level,seed);
