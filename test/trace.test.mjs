import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {run} from '../src/run.mjs';
import {compareTotals,policy,MODES} from '../src/policy.mjs';
import {collect,priceAudit,summarize} from '../trace.mjs';
const recorded=JSON.parse(await readFile(new URL('../evidence/traceai.json',import.meta.url)));
const act=log=>log.trace.at(-1).action;
function signature(data) {
  const shape=s=>({name:s.name,attributes:s.attributes});
  return {...data,selected:Object.fromEntries(Object.entries(data.selected).map(([k,t])=>
    [k,{root:shape(t.root),steps:t.steps.map(shape)}]))};
}
test('a price-blind rule and a total check disagree on a single non-zero line',()=>{
  const a=run('single',6,'header'),b=run('single',6,'totals');
  assert.deepEqual(a.initial,b.initial);
  assert.deepEqual(compareTotals(b.initial.brief),{contract:3876,invoiced:4038});
  assert.deepEqual(priceAudit(a.initial.brief,act(a)),{expected:162,reported:0,agree:0});
  assert.deepEqual(priceAudit(b.initial.brief,act(b)),{expected:162,reported:162,agree:1});
  assert.equal(act(b).rows[0].route,'purchasing');
  assert.equal(a.result.reward,0);assert.equal(b.result.reward,1);
});
test('a real net check still misses cancelling line differences',()=>{
  const a=run('shared',7,'totals'),b=run('shared',7,'careful');
  assert.deepEqual(a.initial,b.initial);
  assert.deepEqual(act(a).rows.map(r=>r.deltaCents),[0,0,0]);
  assert.deepEqual(act(b).rows.map(r=>r.deltaCents),[-42,0,42]);
  const late=run('revision',7,'careful');
  assert.deepEqual(act(late).rows.map(r=>r.deltaCents),[0,-49,49]);
  assert.equal(priceAudit(a.initial.brief,act(a)).agree,1);
  assert.equal(a.result.reward,0);assert.equal(b.result.reward,1);
});
test('prices are weighted by quantity and the total rule escalates a negative discrepancy',()=>{
  const brief={vendor:'V',order:'P',items:[{sku:'X',unitCents:200}],invoices:[
    {priority:2,id:'B',quantity:1,sku:'X',unitCents:510},
    {priority:1,id:'A',quantity:2,sku:'X',unitCents:40}
  ]};
  assert.deepEqual(compareTotals(brief),{contract:600,invoiced:590});
  const agent=policy('totals',brief);
  assert.deepEqual(agent({kind:'brief'}),{type:'read',sku:'X'});
  const action=agent({kind:'book',book:{sku:'X',version:1,events:[]}});
  assert.deepEqual(action.rows.map(r=>[r.invoice,r.deltaCents,r.route]),[['A',-320,'both'],['B',310,'both']]);
  assert.deepEqual(priceAudit(brief,action),{expected:-10,reported:-10,agree:1});
  assert.throws(()=>compareTotals({...brief,items:[]}),/No price/);
  assert.equal(MODES.length,8);assert.ok(!MODES.includes('totals'));
});
test('every displayed child span matches the public observation and action',()=>{
  const traceIds=new Set(),spanIds=new Set();
  for(const [key,{root,steps}]of Object.entries(recorded.selected)){
    const [level,num,mode]=key.split('/');
    const log=run(level,Number(num),mode);
    assert.equal(root.parent,null);
    assert.match(root.traceId,/^[0-9a-f]{32}$/);
    assert(!traceIds.has(root.traceId));traceIds.add(root.traceId);
    assert.deepEqual(JSON.parse(root.attributes['input.value']),log.initial.brief);
    assert.deepEqual(JSON.parse(root.attributes['output.value']),log.result);
    assert.equal(root.attributes['receipt.reward'],log.result.reward);
    assert.equal(log.trace.length,steps.length);
    for(const span of [root,...steps]){
      assert.match(span.spanId,/^[0-9a-f]{16}$/);
      assert(!spanIds.has(span.spanId));spanIds.add(span.spanId);
      assert.equal(span.traceId,root.traceId);
      assert.equal(span.start.length,2);
      assert.ok(span.durationNs>=0);
    }
    for(const [i,s]of steps.entries()){
      const {action,observation}=log.trace[i],a=s.attributes;
      assert.equal(s.parent,root.spanId);
      assert.equal(a['receipt.step'],i+1);
      assert.deepEqual(JSON.parse(a['input.value']),action);
      assert.deepEqual(JSON.parse(a['output.value']),observation);
      for(const check of ['json_schema','versions','conserved','equals'])
        assert.equal(a['receipt.eval.'+check],observation.metrics?.[check]);
      if(action.type==='submit')assert.equal(priceAudit(log.initial.brief,action).agree,a['receipt.amount_match']);
    }
  }
  assert.equal(traceIds.size,4);assert.equal(spanIds.size,16);
});
test('108 complete paired runs give consistent outcomes across all nine cells',()=>{
  const {runs,summary}=recorded;
  assert.equal(runs.length,108);
  assert.equal(new Set(runs.map(q=>[q.level,q.mode,q.seed].join('/'))).size,108);
  assert.deepEqual(summarize(runs),summary);
  for(const row of runs){
    const game=run(row.level,row.seed,row.mode);
    assert.equal(row.reward,game.result.reward);
    assert.equal(row.reason,game.result.reason);
    assert.equal(row.steps,game.trace.length);
    assert.deepEqual(priceAudit(game.initial.brief,act(game)),{expected:row.expected,reported:row.reported,agree:row.agree});
  }
  assert.deepEqual(summary.map(o=>[o.cases,o.amountMatches,o.exactPasses]),[
    [12,11,11],[12,12,12],[12,12,12],[12,12,0],[12,12,0],[12,12,12],[12,12,0],[12,12,0],[12,12,12]]);
});
test('fresh in-memory FITracer export reproduces the stored evidence apart from clocks and IDs',async()=>{
  const fresh=await collect();
  assert.equal(fresh.spanCount,468);
  assert.notEqual(fresh.selected['revision/7/careful'].root.traceId,recorded.selected['revision/7/careful'].root.traceId);
  assert.deepEqual(signature(fresh),signature(recorded));
});
