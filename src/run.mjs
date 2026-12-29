import {createEpisode} from './env.mjs';
import {policy} from './policy.mjs';
import {SDK} from './metrics.mjs';

// Demonstrations run trusted policies against the same interface as external participants.
export function run(level,seed,mode) {
  const env=createEpisode(level,seed);
  const state=structuredClone(env.initial);
  const next=policy(mode,structuredClone(state.brief));
  const trace=[];
  let observation=env.initial;
  while(!observation.done) {
    const action=next(structuredClone(observation));
    observation=env.step(JSON.stringify(action));
    trace.push({action,observation:structuredClone(observation)});
  }
  return {format:'one-receipt/v1',sdk:SDK,level,seed,mode,initial:state,trace,result:observation};
}

// Recompute a demonstration from actions rather than trusting its reported score.
export function replay(log) {
  const env=createEpisode(log.level,log.seed);
  if(!Array.isArray(log.trace)||log.trace.length>env.initial.remaining)throw Error('Invalid length');
  let result=env.initial;
  for(const entry of log.trace)result=env.step(JSON.stringify(entry.action));
  if(!result.done)throw Error('Unfinished trace');
  return result;
}
