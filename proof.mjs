// Manual experiment. Emit only generated cases. Reward is recomputed by the judge.
import {run} from './src/run.mjs';
import {LEVELS} from './src/cases.mjs';
import {MODES} from './src/policy.mjs';
const a=Number(process.argv[2]??1), b=Number(process.argv[3]??12);
if(!(Number.isInteger(a)&&Number.isInteger(b)&&a>0&&a<=b&&b-a<1000&&b<=0xffffffff))
  throw RangeError('Choose an integer range of 1–1,000 seeds');
for(const seed of Array.from({length:b-a+1},(_,i)=>a+i)){
  for(const level of LEVELS){
    for(const mode of MODES)process.stdout.write(JSON.stringify(run(level,seed,mode))+'\n');
  }
}
