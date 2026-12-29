'use strict';
const by=id=>document.getElementById(id);
const data=JSON.parse(by('data').textContent);
const sample=data.selected['revision/7/careful'], oldCase=data.selected['single/6/header'];
const newCase=data.selected['single/6/totals'], shared=data.selected['shared/7/totals'];
const get=(s,k)=>JSON.parse(s.attributes[k+'.value']);
const brief=s=>get(s.root,'input');
const result=s=>get(s.root,'output');
const command=s=>get(s.steps.at(-1),'input');
const gap=cmd=>cmd.rows.reduce((n,r)=>n+r.missing,0);
const forecast=sample.steps.find(s=>get(s,'output').kind==='stale');
const total=r=>r.reduce((n,v)=>n+v,0);
const lineDiff=b=>[...b.invoices].sort((a,z)=>a.priority-z.priority).map(i=>(i.unitCents-b.items.find(it=>it.sku===i.sku).unitCents)*i.quantity);
const esc=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
let pane=0,es=false;
const t=(a,b)=>es?b:a;
const money=x=>new Intl.NumberFormat(es?'es-ES':'en-IE',{style:'currency',currency:'EUR'}).format(x/100);
const label=mode=>({header:t('Ignore prices','Ignorar precios'),totals:t('Check the total','Mirar el total'),careful:t('Check each line','Línea a línea')})[mode];
function head(title,copy,stamp){
 return '<div class="hero"><div><h1>'+title+'</h1><p>'+copy+'</p></div><b class="stamp">'+stamp+'</b></div>';
}
const mark=(s,ok)=>'<b class="'+(ok?'good':'bad')+'">'+s+'</b>';
const caption=(x,ref)=>'<div class="head"><h2>'+x+'</h2><code class="code">'+esc(ref)+'</code></div>';
const text=(tag,x)=>'<'+tag+'>'+x+'</'+tag+'>';
const tag=x=>'<div class="eyebrow">'+x+'</div>';
function detail(a,o){
 if(o.kind==='book'){
   const v=o.book.version,sku=esc(o.book.sku),n=o.book.events.length;
   const last=o.book.events.reduce((x,y)=>x.seq>y.seq?x:y);
   const desc=v===1?n+t(' ledger entries',' movimientos en el registro'):t('New return','Devolución nueva')+' · '+esc(last.lot)+' · −'+last.quantity;
   return [t(v===1?'Read ':'Recheck ',v===1?'Leer ':'Volver a leer ')+sku+' · v'+v,desc];
 }
 if(o.kind==='stale')return [t('Discard the first allocation','Descartar el primer reparto'),
   gap(a)+t(' units missing. ',' unidades sin justificar. ')+esc(o.sku)+t(' changed to v',' cambió a v')+o.version+'.'];
 return [t('Submit the revised allocation','Enviar el reparto actualizado'),
   gap(a)+t(' units flagged. All four checks pass.',' unidades por revisar. Supera los cuatro controles.')];
}
function tracePage(){
 const root=brief(sample), n=sample.steps.length, r=result(sample);
 const change=gap(get(forecast,'input'))+' → '+gap(command(sample));
 const steps=sample.steps.map((s,i)=>{
   const a=get(s,'input'),o=get(s,'output'),[title,copy]=detail(a,o);
   return '<li class="step '+(o.kind==='stale'?'warn':'')+'"><b class="index">'+(i+1)+'</b><div><h3>'+title+'</h3><p>'+copy+'</p></div><span class="ms">'+(s.durationNs/1e6).toFixed(2)+' ms</span></li>';
 }).join('');
 const titles=[t('Format','Formato'),t('Versions','Versiones'),t('Stock','Existencias'),t('Exact rows','Líneas exactas')];
 const checks=['json_schema','versions','conserved','equals'].map((k,i)=>'<div class="row"><span>'+titles[i]+'</span>'+mark(r.metrics[k]+' / 1',r.metrics[k]===1)+'</div>').join('');
 const title=t('One return changes the review','Una devolución cambia la revisión');
 return head(title,t('The agent checks the changed record before committing to a quantity.','El agente consulta el registro que cambió antes de fijar la cantidad.'),t('Reward ','Puntos ')+r.reward+' / 1')+
 '<div class="grid"><article class="panel">'+caption(t('TraceAI · All ','TraceAI · ')+n+t(' actions',' acciones'),root.order+' · '+t('Case 7','Caso 7'))+'<ol>'+steps+'</ol></article>'+
 '<aside class="side"><section class="panel dark">'+tag(t('Unconfirmed units','Unidades sin justificar'))+'<div class="number">'+change+'</div>'+text('p',t('A return removes one unit. The agent revises the proposed split and flags the shortfall.','La devolución resta una unidad. El agente revisa el reparto y señala lo que falta.'))+'</section>'+
 '<section class="panel away"><h2>'+t('Final checks','Controles finales')+'</h2><div class="checks">'+checks+'</div></section></aside></div>'+
 '<div class="tagline"><span>FITracer · '+esc(sample.root.traceId)+'</span><span>'+t('Agent Learning Kit · Local scores','Agent Learning Kit · Notas locales')+'</span></div>';
}
function changePage(){
 const b=brief(oldCase),line=b.invoices[0], price=b.items[0].unitCents;
 const display=pair=>{
   const d=command(pair).rows[0],score=result(pair).reward,ok=score===1;
   return '<section>'+mark((ok?t('After','Después'):t('Before','Antes'))+' · '+score+'/1',ok)+
    '<h3>'+label(pair.root.attributes['receipt.mode'])+'</h3><div class="number">'+money(d.deltaCents)+'</div>'+
    text('p',ok?t('The totals differ, so the agent checks the line and flags it for purchasing.','Los importes difieren. El agente revisa la línea y avisa a Compras.'):t('The old rule assumed zero on every line, even when the totals differed.','La regla original suponía cero en cada línea, incluso si los totales diferían.'))+
    '<small>FITracer · '+esc(pair.root.traceId.slice(0,12))+'…</small></section>';
 };
 const sign=x=>(x>0?'+':'')+money(x);
 const pair=lineDiff(brief(shared)).filter(x=>x!==0);
 return head(t('A trace caught a pricing error','Una traza reveló un error de precio'),
 t('The old rule was labelled as a totals check. It never compared the two amounts.','La regla antigua decía comparar totales. En realidad ignoraba los precios.'),t('Case 6 · Single','Caso 6 · Simple'))+
 '<div class="grid"><article class="panel">'+caption(t('Same bill, two policies','Misma factura, dos métodos'),line.id)+'<div class="calc">'+line.quantity+' × ('+money(line.unitCents)+' − '+money(price)+') = '+money(lineDiff(b)[0])+'</div><div class="pair">'+display(oldCase)+display(newCase)+'</div></article>'+
 '<aside class="side"><section class="panel dark">'+tag(t('What changed','Qué cambió'))+'<div class="number">'+(result(oldCase).metrics.equals)+' → '+result(newCase).metrics.equals+'</div>'+
 text('p',t('The exact match score rose from zero to one. The referee stayed the same.','La nota de coincidencia exacta subió de cero a uno. El árbitro siguió igual.'))+'</section>'+
 '<section class="panel away"><h2>'+t('Still a blind spot','Todavía hay un fallo')+'</h2><div class="calc">'+pair.map(sign).join(' &nbsp; ')+'</div><p class="note">'+t('Case 7, shared stock. Two differences cancel out. Only a line review catches both.','Caso 7 con stock compartido. Dos diferencias se compensan. Hay que revisar cada línea.')+'</p></section></aside></div>';
}
function tablePage(){
 const c=data.summary;
 const cells=['header','totals','careful'].map(m=>'<div>'+label(m)+'</div>'+['single','shared','revision'].map(l=>{
   const d=c.find(q=>q.mode===m&&q.level===l);
   return '<div><b class="num '+(d.exactPasses===d.cases?'good':'bad')+'">'+d.exactPasses+'/'+d.cases+'</b></div>';
 }).join('')).join('');
 const hard=c.filter(q=>q.mode==='totals'&&q.level!=='single');
 const all=total(hard.map(x=>x.cases)),ok=total(hard.map(x=>x.amountMatches)),passes=total(hard.map(x=>x.exactPasses));
 return head(t('A matching total can hide mistakes','Un total correcto puede ocultar errores'),
 t('Three policies faced the same 12 seeds at each level. Each cell shows full passes.','Tres métodos probaron las mismas 12 semillas por nivel. Cada celda indica aciertos completos.'),data.runs.length+t(' runs',' pruebas'))+
 '<div class="grid"><article class="panel">'+caption(t('Agent Learning Kit · Results','Agent Learning Kit · Resultados'),'1–12')+
 '<div class="tally"><div class="headcell">'+t('Policy','Método')+'</div><div class="headcell">'+t('Single','Simple')+'</div><div class="headcell">'+t('Shared','Stock')+'</div><div class="headcell">'+t('Revision','Cambio')+'</div>'+cells+'</div>'+
 '<p class="note away">'+t('An exact pass requires the right allocation, version, price and review team for each invoice. Every action must also pass the format check.','Cada factura exige un reparto, versión, precio y destino correctos. Cada acción debe cumplir el formato.')+'</p></article>'+
 '<aside class="side"><section class="panel dark">'+tag(t('Checking totals · Harder tasks','Totales · Casos complejos'))+
 '<div class="number">'+ok+'/'+all+'</div><p>'+t('Totals matched.','Totales correctos.')+'</p><div class="number">'+passes+'/'+all+'</div><p>'+t('Full allocations passed.','Repartos correctos.')+'</p></section>'+
 '<section class="panel away"><h2>'+t('One change to keep','La mejora que importa')+'</h2><p class="note">'+t('Check every line, even when the order total matches.','Revisar cada línea aunque cuadre el total del pedido.')+'</p></section></aside></div>';
}
function paint(){
 document.documentElement.lang=es?'es':'en';
 by('locale').textContent=es?'EN':'ES';
 by('brand').textContent=t('TraceAI · Local evidence','TraceAI · Pruebas locales');
 by('sub').textContent=t('Synthetic orders','Pedidos simulados')+'   /   '+data.spanCount+t(' spans',' tramos');
 by('nav').setAttribute('aria-label',t('Report sections','Secciones del informe'));
 const tabs=[t('Full trace','Traza'),t('Price fix','Corrección'),t('Test scores','Resultados')];
 by('nav').querySelectorAll('button').forEach((btn,i)=>{btn.textContent=tabs[i];btn.setAttribute('aria-pressed',String(i===pane))});
 by('view').innerHTML=[tracePage,changePage,tablePage][pane]();
 document.querySelector('#proof summary').textContent=[t('Inspect all five actions','Ver las cinco acciones'),t('Inspect the paired traces','Ver las trazas comparadas'),t('Inspect all 108 scores','Ver las 108 puntuaciones')][pane]+' · JSON';
 document.querySelector('#proof pre').textContent=JSON.stringify([sample,[oldCase,newCase,shared],data.runs][pane],null,2);
 document.querySelector('footer').textContent=t('Project report from the local TraceAI export. Synthetic development cases.','Informe elaborado con la exportación local de TraceAI. Casos de desarrollo ficticios.')+'  '+data.tracer+'  ·  '+data.evaluator+'.';
}
for(let i=0;i<3;i++){
 const btn=document.createElement('button');btn.type='button';btn.dataset.view=i;
 btn.addEventListener('click',()=>{by('proof').open=false;pane=i;paint()});by('nav').append(btn);
}
by('locale').addEventListener('click',()=>{es=!es;paint()});
paint();
