import {makeCase} from './cases.mjs';
import {expected,conserved} from './reference.mjs';
import {schemaScore,rowText,versionText,exact} from './metrics.mjs';

// A referee accepts data-only JSON actions and never imports an agent's code.
// Only an observation is returned. Unknown outcomes and expired evidence fail closed.
export const MAX_INPUT = 8192;
const copy=o=>structuredClone(o);
export function createEpisode(level,seed) {
  const {brief,books,update}=makeCase(level,seed);
  let pending=update,remaining=brief.budget,done=false;
  const seen=new Map();
  function end(reason,metrics={}) {
    done=true;
    return {kind:'result',done,remaining,reward:Number(reason==='matched'),reason,metrics};
  }
  function show(data) {
    return remaining===0 ? end('budget') : {...copy(data),done:false,remaining,reward:0};
  }
  function step(input) {
    if(done)throw Error('Episode already settled');
    --remaining;
    // The transport only admits JSON strings. Parsed values, never objects with callbacks.
    if(typeof input!=='string'||input.length>MAX_INPUT)return end('input');
    let command;
    try{command=JSON.parse(input);}catch{return end('input');}
    const metrics={json_schema:schemaScore(command)};
    if(!metrics.json_schema)return end('schema',metrics);
    if(command.type==='stop')return end('stopped',metrics);
    if(command.type==='read') {
      if(!Object.hasOwn(books,command.sku))return end('unknown_item',metrics);
      const book=books[command.sku];
      seen.set(command.sku,book.version);
      return show({kind:'book',book});
    }
    const viewed=brief.items.every(x=>seen.get(x.sku)===books[x.sku].version);
    if(!viewed)return end('unseen',metrics);
    const reference=expected(brief,books);
    metrics.versions=exact(versionText(command),versionText(reference));
    if(!metrics.versions)return end('version',metrics);
    if(pending) {
      // Atomic revision check before final validation. No quantity is committed yet.
      const current=books[pending.sku];
      current.events.push(pending);
      ++current.version;
      seen.delete(current.sku);
      pending=null;
      return show({kind:'stale',sku:current.sku,version:current.version});
    }
    metrics.conserved=Number(conserved(brief,books,command.rows));
    metrics.equals=exact(rowText(command),rowText(reference));
    if(!metrics.conserved)return end('unbalanced',metrics);
    if(!metrics.equals)return end('mismatch',metrics);
    return end('matched',metrics);
  }
  return Object.freeze({initial:show({kind:'brief',brief}),step});
}
