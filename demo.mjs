import {run} from './src/run.mjs';
import {LEVELS} from './src/cases.mjs';
import {MODES} from './src/policy.mjs';
const seed=Number(process.argv[2]??7);
if(process.argv[3]){
  console.log(JSON.stringify(run(process.argv[3],seed,process.argv[4]??'careful'),null,2));
}else{
  console.log('One receipt | agent evaluation with Future AGI | seed',seed);
  for(const level of LEVELS) {
    console.log('\n'+level.toUpperCase());
    console.table([...MODES,'totals'].map(mode=>{
      const {trace,result:r}=run(level,seed,mode);
      return {agent:mode,actions:trace.length,revisions:trace.filter(t=>t.observation.kind==='stale').length,
        schema:r.metrics.json_schema??'-',stock:r.metrics.conserved??'-',exact:r.metrics.equals??'-',reward:r.reward,reason:r.reason};
    }));
  }
}
