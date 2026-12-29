// Manual Future AGI spans, scoped to synthetic purchase orders. Only an in-memory exporter.
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createEpisode} from './src/env.mjs';
import {policy} from './src/policy.mjs';
import {SDK,exact} from './src/metrics.mjs';

// The CommonJS entry avoids directory imports in the ESM build of fi-core 0.1.16.
const require=createRequire(import.meta.url);
const {FITracer}=require('@traceai/fi-core');
const {BasicTracerProvider,SimpleSpanProcessor,InMemorySpanExporter}=require('@opentelemetry/sdk-trace-base');
const {trace,ROOT_CONTEXT}=require('@opentelemetry/api');
const kinds=['header','totals','careful'];
const levels=['single','shared','revision'];
const traceKeys=new Set(['single/6/header','single/6/totals','revision/7/careful','shared/7/totals']);

// Check the controller's aggregate claim with a separate sum of signed line differences.
// This is a diagnostic only. The referee still requires an exact match on every row.
export function priceAudit(brief,action) {
  const expected=brief.invoices.reduce((a,x)=>{
    const price=brief.items.find(item=>item.sku===x.sku).unitCents;
    return a+(x.unitCents-price)*x.quantity;
  },0);
  const reported=action.rows.reduce((a,x)=>a+x.deltaCents,0);
  return {expected,reported,agree:exact(String(reported),String(expected))};
}
function execute(tracer,level,seed,mode) {
  const env=createEpisode(level,seed),brief=structuredClone(env.initial.brief);
  const root=tracer.startSpan('Review purchase order');
  root.setAttributes({'fi.span.kind':'AGENT','receipt.mode':mode,'receipt.level':level,
    'receipt.seed':seed,'input.value':JSON.stringify(brief)});
  const ctx=trace.setSpan(ROOT_CONTEXT,root);
  const act=policy(mode,structuredClone(brief));
  let obs=env.initial,audit,turn=0;
  try {
    while(!obs.done){
      const step=tracer.startSpan('Decide and act',{},ctx);
      try {
        const action=act(structuredClone(obs));
        step.updateName(action.type==='read'?'Read '+action.sku:'Submit allocation');
        step.setAttributes({'fi.span.kind':'TOOL','receipt.step':++turn,'input.value':JSON.stringify(action)});
        obs=env.step(JSON.stringify(action));
        step.setAttribute('output.value',JSON.stringify(obs));
        if(action.type==='submit'){
          audit=priceAudit(brief,action);
          step.setAttributes({'receipt.observed_cents':audit.expected,'receipt.stated_cents':audit.reported,
            'receipt.amount_match':audit.agree});
        }
        // Absent checks were not reported for this response. Never replace them with a zero.
        for(const [kind,v] of Object.entries(obs.metrics??{}))step.setAttribute('receipt.eval.'+kind,v);
      }finally{step.end()}
    }
    root.setAttributes({'receipt.reward':obs.reward,'receipt.why':obs.reason,'output.value':JSON.stringify(obs)});
    assert(audit);
    return {level,seed,mode,...audit,reward:obs.reward,reason:obs.reason,steps:turn,id:root.spanContext().traceId};
  }finally{root.end()}
}
function materialise(span) {
  const [seconds,nanoseconds]=span.duration;
  const {traceId,spanId}=span.spanContext();
  return {traceId,spanId,parent:span.parentSpanContext?.spanId??null,name:span.name,
    start:span.startTime,durationNs:seconds*1e9+nanoseconds,attributes:span.attributes};
}
export function summarize(rows) {
  return levels.flatMap(level=>kinds.map(mode=>{
    const group=rows.filter(q=>q.mode===mode&&q.level===level);
    return {level,mode,cases:group.length,amountMatches:group.filter(q=>q.agree===1).length,
      exactPasses:group.filter(q=>q.reward===1).length};
  }));
}
export async function collect() {
  const exporter=new InMemorySpanExporter();
  const provider=new BasicTracerProvider({spanProcessors:[new SimpleSpanProcessor(exporter)]});
  const tracer=new FITracer({tracer:provider.getTracer('one-receipt','0.2.0')});
  try {
    const rows=[];
    for(const level of levels)for(let seed=1;seed<=12;seed++)for(const mode of kinds)
      rows.push(execute(tracer,level,seed,mode));
    await provider.forceFlush();
    const spans=exporter.getFinishedSpans();
    assert.equal(rows.length,108);
    assert.equal(spans.length,rows.reduce((n,r)=>n+1+r.steps,0));
    const selected={};
    for(const row of rows){
      const key=[row.level,row.seed,row.mode].join('/');
      if(!traceKeys.has(key))continue;
      const all=spans.filter(s=>s.spanContext().traceId===row.id).map(materialise);
      const root=all.find(s=>!s.parent);
      assert.equal(all.length,row.steps+1);
      const steps=all.filter(s=>s.parent===root.spanId);
      assert.equal(steps.length,row.steps);
      selected[key]={root,steps};
    }
    assert.equal(Object.keys(selected).length,traceKeys.size);
    return {format:'one-receipt/local-trace/v1',tracer:'@traceai/fi-core 0.1.16 · FITracer',evaluator:SDK,
      export:'InMemorySpanExporter',suite:'Development seeds 1–12, matched by level and seed. Synthetic inputs.',
      spanCount:spans.length,summary:summarize(rows),runs:rows.map(({id,...result})=>result),selected};
  } finally {await provider.shutdown()}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const data=await collect();
  if(process.argv[2]==='--json')console.log(JSON.stringify(data,null,2));
  else {
    console.log(data.tracer,'/',data.export,'/',data.spanCount,'spans');
    console.table(data.summary);
    for(const [key,{root,steps}]of Object.entries(data.selected)){
      console.log('\n'+key,'trace',root.traceId);
      for(const s of steps) {
        const a=s.attributes,out=JSON.parse(a['output.value']);
        const price=a['receipt.stated_cents'];
        console.log(a['receipt.step'],s.name,'>',out.kind,out.reason??'',
          price===undefined?'':'reported '+price+' cents, expected '+a['receipt.observed_cents']+' cents');
      }
    }
  }
}
