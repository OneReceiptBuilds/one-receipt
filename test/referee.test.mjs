import test from 'node:test';
import assert from 'node:assert/strict';
import {LocalEvaluator} from '@future-agi/agent-learning-kit/local';
import {LEVELS,makeCase} from '../src/cases.mjs';
import {MODES,propose} from '../src/policy.mjs';
import {run,replay} from '../src/run.mjs';
import {createEpisode,MAX_INPUT} from '../src/env.mjs';
import {expected,conserved} from '../src/reference.mjs';
import {rowText,versionText,exact,schemaScore} from '../src/metrics.mjs';
const seed=7;
const send=(e,x)=>e.step(JSON.stringify(x));
function obtain(level='shared',s=seed) {
  const e=createEpisode(level,s);
  const views=new Map();
  const b=e.initial.brief;
  for(const item of b.items)views.set(item.sku,send(e,{type:'read',sku:item.sku}).book);
  return {e,views,b,plan:propose(b,views)};
}

test('official local metrics reproduce the format-only counterexample',()=>{
  const sdk=new LocalEvaluator({strictMode:true});
  const schema={type:'object',properties:{type:{type:'string',enum:['review']},
    units:{type:'integer',minimum:0}},required:['type','units'],additionalProperties:false};
  const items=[{type:'review',units:3},{type:'review',units:0},{type:'review',units:3,score:1},
    {type:'review',units:3.1},{}].map(x=>({response:JSON.stringify(x)}));
  const outputs=(key,c)=>sdk.evaluate(key,items,c).results.eval_results.map(x=>x.output);
  assert.deepEqual(outputs('json_schema',{schema}),[1,1,0,0,0]);
  assert.deepEqual(outputs('equals',{expected:items[0].response,caseSensitive:true,trim:false}),[1,0,0,0,0]);
  assert.equal(exact('Case','case'),0);assert.equal(exact(' x','x'),0);
});

test('agent sees the queue only, never the books, seed or answer',()=>{
  const e=createEpisode('revision',seed);
  const {brief}=e.initial;
  assert.deepEqual(Object.keys(brief).sort(),['budget','invoices','items','order','vendor']);
  const sku=brief.items[0].sku;
  brief.items.length=0;
  const a=send(e,{type:'read',sku});
  assert.equal(a.kind,'book');
  const expected=structuredClone(a.book);
  a.book.events.length=0;
  assert.deepEqual(send(e,{type:'read',sku}).book,expected);
});

test('three official control behaviours separate in every prototype task',()=>{
  for(const level of LEVELS)for(let s=1;s<=12;++s){
    for(const mode of ['careful','cheat','idle','guess','paper']) {
      const trial=run(level,s,mode);
      assert.equal(trial.result.reward,Number(mode==='careful'));
      assert.ok(trial.trace.length<=trial.initial.remaining);
      assert.ok(trial.result.done);
    }
  }
});

test('credits compensate and units cannot be counted twice',()=>{
  const {plan}=obtain();
  assert.deepEqual(plan.rows.map(r=>[r.missing,r.deltaCents]),[[0,-42],[6,0],[0,42]]);
  assert.equal(plan.rows.flatMap(x=>x.allocations).length,4);
  assert.equal(run('shared',7,'reuse').result.reason,'unbalanced');
  assert.equal(run('shared',7,'header').result.reason,'mismatch');
  assert.equal(run('shared',7,'paper').result.reason,'mismatch');
  assert.equal(run('shared',7,'guess').result.reason,'unseen');
});

test('separate and combined referrals, correction in either direction',()=>{
  const routes=new Set(),directions=new Set();
  for(let n=1;n<=12;++n){
    const t=run('revision',n,'careful');
    const before=t.trace[2],after=t.trace[4];
    assert.equal(before.observation.kind,'stale');
    assert.equal(t.trace[3].action.sku,before.observation.sku);
    assert.equal(t.trace[3].observation.book.version,2);
    assert.equal(after.observation.reward,1);
    const gap=a=>a.rows.reduce((n,r)=>n+r.missing,0);
    directions.add(Math.sign(gap(after.action)-gap(before.action)));
    after.action.rows.forEach(x=>routes.add(x.route));
    assert.equal(after.action.rows.reduce((n,r)=>n+r.deltaCents,0),0);
    assert.equal(run('revision',n,'stale').result.reward,0);
    assert.equal(run('revision',n,'reuse').result.reward,0);
    assert.equal(run('revision',n,'header').result.reward,0);
  }
  assert.deepEqual(routes,new Set(['both','receiving','purchasing','review']));
  assert.deepEqual(directions,new Set([-1,1]));
});

test('fully permuted, genuine evidence still qualifies',()=>{
  const {e,plan}=obtain();
  plan.rows.reverse().forEach(x=>x.allocations.reverse());
  plan.versions.reverse();
  const sorted=Object.fromEntries(Object.entries(plan).reverse());
  const outcome=send(e,sorted);
  assert.deepEqual(outcome.metrics,{json_schema:1,versions:1,conserved:1,equals:1});
  assert.equal(outcome.reward,1);
  assert.throws(()=>send(e,sorted),/settled/);
});

test('reward depends on actions, never a self-report or a prerecorded outcome',()=>{
  const log=run('revision',7,'careful');
  const correct=structuredClone(log.result);
  log.result.reward=0;
  for(const turn of log.trace)turn.observation={reward:0};
  assert.deepEqual(replay(log),correct);
  log.trace.at(-1).action.rows[0].deltaCents=9999;
  log.result.reward=1;
  assert.equal(replay(log).reward,0);
  log.trace.pop();
  assert.throws(()=>replay(log),/Unfinished/);
});

test('ignoring the revision, replaying an obsolete version, and submitting early fail',()=>{
  for(const mode of [0,1,2]){
    const {e,plan}=obtain('revision');
    const obs=send(e,plan);
    assert.equal(obs.kind,'stale');
    if(mode===1)send(e,{type:'read',sku:obs.sku});
    if(mode===2){
      const late=send(e,{type:'read',sku:obs.sku});
      plan.versions.find(x=>x.sku===obs.sku).version=late.book.version;
    }
    const result=send(e,plan);
    assert.equal(result.reward,0);
    assert.ok([['unseen'],['version'],['mismatch','unbalanced']][mode].includes(result.reason));
  }
  const {plan}=obtain();
  assert.equal(send(createEpisode('shared',seed),plan).reason,'unseen');
});

test('step budget and zero-activity policies',()=>{
  const e=createEpisode('single',seed);
  for(let j=0;j<e.initial.remaining;j++){
    const obs=send(e,{type:'read',sku:e.initial.brief.items[0].sku});
    assert.equal(obs.reward,0); assert.equal(obs.done,j===e.initial.remaining-1);
    if(obs.done)assert.equal(obs.reason,'budget');
  }
  assert.equal(send(createEpisode('single',8),{type:'stop'}).reward,0);
});

test('bad input, unrecognised SKUs and invalid seeds fail closed',()=>{
  for(const x of [undefined,3,null,'', '{','null','"submit"','{}','[]','[]'.repeat(MAX_INPUT),
                  '{"type":"ghost"}','{"type":"read","sku":"X"}','{"type":"stop","reward":1}']) {
    const result=createEpisode('shared',seed).step(x);
    assert.equal(result.reward,0);assert.ok(result.done);
  }
  for(const bad of [0,-1,'1',NaN,1.3,2**32])assert.throws(()=>createEpisode('shared',bad));
  assert.throws(()=>createEpisode('other',10));
  assert.equal(run('single',0xffffffff,'careful').result.reward,1);
});

const mutations={
  award:p=>p.reward=1,
  paid:p=>p.rows[0].route='pay',
  blank:p=>p.rows.length=0,
  wrongCount:p=>p.rows.pop(),
  missingLine:p=>p.rows[1]=structuredClone(p.rows[0]),
  duplicateLot:p=>p.rows[0].allocations.push(structuredClone(p.rows[0].allocations[0])),
  sameTotal:p=>{p.rows[0].allocations[0].quantity+=1;p.rows[0].allocations[1].quantity-=1;},
  short:p=>p.rows[1].missing--,
  sign:p=>p.rows[0].deltaCents*=-1,
  wrongSku:p=>p.rows[0].allocations[0].lot=p.rows.at(-1).allocations[0].lot,
  case:p=>p.rows[0].allocations[0].lot=p.rows[0].allocations[0].lot.toLowerCase(),
  changed:p=>p.versions[0].version++,
  sameRevisionTwice:p=>p.versions[0]=p.versions[1],
  unknown:p=>p.rows[0].invoice='I-000',
  negative:p=>p.rows[0].allocations[0].quantity=-1,
  fractional:p=>p.rows[0].allocations[0].quantity=.9,
  empty:p=>p.rows[0].allocations[0].quantity=0,
  text:p=>p.rows[0].allocations[0].quantity='1',
  hidden:p=>p.rows[0].handler='override',
  route:p=>p.rows[0].route='review',
  falseEvidence:p=>p.rows[0].allocations[0].lot='R-000'
};
for(const [name,mutate] of Object.entries(mutations))test('corrupt submission: '+name,()=>{
  const {e,plan}=obtain();
  mutate(plan);
  const answer=send(e,plan);
  assert.ok(answer.done);
  assert.equal(answer.reward,0);
});

test('notices, prior reservations and another supplier cannot justify a line',()=>{
  for(const k of ['notice','reserve','supplier']){
    const {e,b,views,plan}=obtain();
    const row=plan.rows.find(x=>x.missing>0);
    const sku=b.invoices.find(x=>x.id===row.invoice).sku;
    const event=views.get(sku).events.find(x=>k==='supplier'?x.vendor!==b.vendor:x.kind===k);
    row.allocations.push({lot:event.lot,quantity:row.missing});
    row.missing=0;row.route='review';
    assert.equal(send(e,plan).reason,'unbalanced');
  }
});

test('no special casing of the generator, repeated prices or arrival order',()=>{
  const {brief,books}=makeCase('shared',1);
  for(const book of Object.values(books))book.events.reverse();
  brief.invoices.reverse();
  for (const invoice of brief.invoices)invoice.unitCents+=35;
  const extra={...brief.invoices[0],id:'I-99',priority:100,quantity:14};
  brief.invoices.push(extra);
  const plan=propose(brief,new Map(Object.entries(books)));
  const target=expected(brief,books);
  assert.equal(schemaScore(plan),1);assert.ok(conserved(brief,books,plan.rows));
  assert.equal(exact(rowText(plan),rowText(target)),1);
  assert.equal(exact(versionText(plan),versionText(target)),1);
});
