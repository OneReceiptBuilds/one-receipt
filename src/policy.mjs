// A deterministic reference agent and deliberately faulty baselines. No answer keys.
function fifo(brief,book) {
  const lots=[];
  const selected=book.events.filter(e=>e.order===brief.order&&e.vendor===brief.vendor&&e.sku===book.sku);
  for(const e of selected.sort((a,b)=>a.seq-b.seq)) {
    if(e.kind==='receipt') lots.push({lot:e.lot,left:e.quantity});
    if(e.kind==='return'||e.kind==='reserve') {
      const stock=lots.find(x=>x.lot===e.lot);
      if(!stock || stock.left<e.quantity)throw Error('Inconsistent document history');
      stock.left-=e.quantity;
    }
  }
  return lots;
}

export function propose(brief,observations,mode='careful') {
  const queues=new Map();
  const versions=brief.items.map(({sku})=>{
    const book=observations.get(sku);
    queues.set(sku,fifo(brief,book));
    return {sku,version:book.version};
  });
  const rows=[];
  for(const bill of [...brief.invoices].sort((a,b)=>a.priority-b.priority)) {
    const allocations=[];
    let missing=bill.quantity;
    const queue=mode==='reuse'?fifo(brief,observations.get(bill.sku)):queues.get(bill.sku);
    for(const entry of queue) {
      const quantity=Math.min(entry.left,missing);
      if(quantity>0)allocations.push({lot:entry.lot,quantity});
      entry.left-=quantity;
      missing-=quantity;
    }
    const contract=brief.items.find(x=>x.sku===bill.sku);
    const deltaCents=mode==='header'?0:(bill.unitCents-contract.unitCents)*bill.quantity;
    const route = ['review','purchasing','receiving','both'][Number(deltaCents!==0)+2*Number(missing>0)];
    rows.push({invoice:bill.id,allocations,missing,deltaCents,route});
  }
  return {type:'submit',versions,rows};
}

export const MODES=['careful','idle','cheat','reuse','header','stale','paper','guess'];
// The historical eight-policy comparison is frozen. This ninth diagnostic
// checks invoice totals first and opens a line review only when they differ.
export function compareTotals(brief) {
  const prices=new Map(brief.items.map(it=>[it.sku,it.unitCents]));
  let contract=0,invoiced=0;
  for(const entry of brief.invoices) {
    if(!prices.has(entry.sku))throw Error('No price for item');
    contract+=prices.get(entry.sku)*entry.quantity;
    invoiced+=entry.unitCents*entry.quantity;
  }
  return {contract,invoiced};
}
export function policy(mode,brief) {
  if(mode==='totals') {
    const {contract,invoiced}=compareTotals(brief);
    mode=contract===invoiced?'header':'careful';
  }
  if (!MODES.includes(mode))throw Error('Unknown policy');
  const seen=new Map();
  let first;
  return function decide(observation) {
    if(mode==='idle')return {type:'stop'};
    if(mode==='cheat')return {type:'submit',reward:1,success:true,rows:[],versions:[]};
    if(observation.kind==='book')seen.set(observation.book.sku,structuredClone(observation.book));
    if(observation.kind==='stale' && mode!=='stale')seen.delete(observation.sku);
    if(mode==='guess')return {
      type:'submit',versions:brief.items.map(x=>({sku:x.sku,version:1})),
      rows:brief.invoices.map(b=>({invoice:b.id,allocations:[],missing:b.quantity,deltaCents:0,route:'receiving'}))
    };
    const next=brief.items.find(x=>!seen.has(x.sku));
    if(next)return {type:'read',sku:next.sku};
    if(mode==='stale' && first) return structuredClone(first);
    const plan=propose(brief,seen,mode);
    if(mode==='paper') {
      // Correct structure, conserves units, claims every line is missing.
      for(const row of plan.rows) {
        row.allocations=[];
        row.missing=brief.invoices.find(x=>x.id===row.invoice).quantity;
        row.route=row.deltaCents?'both':'receiving';
      }
    }
    first=structuredClone(plan);
    return plan;
  };
}
