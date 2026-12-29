// Manual JSON-lines runner. Pipe only the agent's actions to stdin.
// One fresh process per episode. No user-provided modules or command execution.
import {randomInt} from 'node:crypto';
import {createEpisode,MAX_INPUT} from './src/env.mjs';
const seed=process.argv[3]===undefined ? randomInt(1,2**32) : Number(process.argv[3]);
const env=createEpisode(process.argv[2]??'revision',seed);
const send=o=>process.stdout.write(JSON.stringify(o)+'\n');
send(env.initial);
let buffer='',result=env.initial;
process.stdin.setEncoding('utf8');
outer:for await(const chunk of process.stdin) {
  let start=0;
  while(start<chunk.length) {
    const end=chunk.indexOf('\n',start);
    buffer+=chunk.slice(start,end<0?chunk.length:end);
    if(buffer.length>MAX_INPUT){result=env.step('');send(result);break outer;}
    if(end<0)break;
    result=env.step(buffer);
    send(result);
    buffer='';
    start=end+1;
    if(result.done)break outer;
  }
}
if(!result.done&&buffer.length){result=env.step(buffer);send(result);}
if(!result.done)send(env.step('{"type":"stop"}'));
