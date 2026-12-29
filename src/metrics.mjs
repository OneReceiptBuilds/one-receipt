import {LocalEvaluator} from '@future-agi/agent-learning-kit/local';
const kit=new LocalEvaluator({strictMode:true});
export const SDK='@future-agi/agent-learning-kit 0.4.1';
for(const name of ['json_schema','equals'])if(!kit.canRunLocally(name))throw Error('Missing local metric '+name);

function record(properties) {
  return {type:'object',properties,required:Object.keys(properties),additionalProperties:false};
}
const list=(items,minItems,maxItems)=>({type:'array',items,minItems,maxItems});
const tag={type:'string',minLength:1,maxLength:32};
const integer=(minimum,maximum)=>({type:'integer',minimum,maximum});
const allocation=record({lot:tag,quantity:integer(1,10000)});
const line=record({
  invoice:tag,allocations:list(allocation,0,8),missing:integer(0,10000),
  deltaCents:integer(-10000000,10000000),
  route:{type:'string',enum:['review','receiving','purchasing','both']}
});
const version=record({sku:tag,version:integer(1,100)});
const schemas={
  read:record({type:{enum:['read']},sku:tag}),
  stop:record({type:{enum:['stop']}}),
  submit:record({type:{enum:['submit']},versions:list(version,1,6),rows:list(line,1,12)})
};

function metric(name,response,config) {
  // Agent fields cannot override the expected answer or the schema.
  const result=kit.evaluate(name,[{response}],config);
  const x=result.results.eval_results[0];
  if (!x || (x.output!==0 && x.output!==1) || x.output_type!=='score' ||
      (x.reason!=='EQUAL' && x.reason!=='NOT_EQUAL' && x.reason!=='Response matches JSON schema' &&
       x.reason!=='SCHEMA_VALIDATION_FAILED'))throw Error('Unavailable local evaluation '+name+': '+x?.reason);
  return x.output;
}
export function schemaScore(command) {
  if(typeof command?.type!=='string' || !Object.hasOwn(schemas,command.type))return 0;
  return metric('json_schema',JSON.stringify(command),{schema:schemas[command.type]});
}
const by=key=>(a,b)=>a[key]<b[key]?-1:a[key]>b[key]?1:0;
export function versionText(plan) {
  return JSON.stringify(plan.versions.map(({sku,version})=>[sku,version]).sort(by(0)));
}
export function rowText(plan) {
  return JSON.stringify(plan.rows.map(r=>[
    r.invoice,r.missing,r.deltaCents,r.route,
    r.allocations.map(a=>[a.lot,a.quantity]).sort(by(0))
  ]).sort(by(0)));
}
export function exact(actual,expected) {
  return metric('equals',actual,{expected,caseSensitive:true,trim:false});
}
