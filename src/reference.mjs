// Referee only. Intersect demand and stock intervals on the same integer line.
// The policy uses a mutable FIFO queue instead. Neither decides to pay anyone.
export function expected(brief, books) {
  const rows = [], versions = [];
  for (const product of brief.items) {
    const {sku,unitCents} = product, book = books[sku];
    versions.push({sku,version:book.version});
    const visible = book.events.filter(e => e.sku===sku && e.vendor===brief.vendor && e.order===brief.order);
    const events = visible.filter(e=>e.kind==='receipt').sort((a,b)=>a.seq-b.seq);
    let offset = 0;
    const intervals = events.map(e => {
      const withheld = visible.filter(x=>x.lot===e.lot && ['return','reserve'].includes(x.kind))
        .reduce((n,x)=>n+x.quantity,0);
      if (withheld>e.quantity) throw Error('Invalid synthetic receipt');
      const begin = offset;
      offset += e.quantity - withheld;
      return {id:e.lot,begin,end:offset};
    });
    for (const line of brief.invoices.filter(x=>x.sku===sku)) {
      const start = brief.invoices.reduce((n,x)=>n+(x.sku===sku && x.priority<line.priority ? x.quantity : 0),0);
      const stop = start + line.quantity;
      const allocations = intervals.map(r=>({
        lot:r.id, quantity:Math.min(r.end,stop)-Math.max(r.begin,start)
      })).filter(x=>x.quantity>0);
      const missing = Math.max(0,stop-Math.max(offset,start));
      const deltaCents = (line.unitCents-unitCents)*line.quantity;
      const route = missing ? (deltaCents ? 'both' : 'receiving') : (deltaCents ? 'purchasing' : 'review');
      rows.push({invoice:line.id,allocations,missing,deltaCents,route});
    }
  }
  return {versions,rows};
}

// A second independent conservation check evaluates invariants of any proposal.
export function conserved(brief,books,rows) {
  if (new Set(rows.map(r=>r.invoice)).size!==rows.length || rows.length!==brief.invoices.length) return false;
  const balances=new Map();
  for(const item of brief.items){
    for(const entry of books[item.sku].events) {
      if(entry.vendor!==brief.vendor || entry.order!==brief.order || entry.sku!==item.sku || entry.kind==='notice') continue;
      const key=item.sku+'/'+entry.lot;
      const delta=(entry.kind==='receipt' ? 1 : -1)*entry.quantity;
      balances.set(key,(balances.get(key)??0)+delta);
    }
  }
  for(const row of rows) {
    const item=brief.invoices.find(x=>x.id===row.invoice);
    if(!item||new Set(row.allocations.map(r=>r.lot)).size!==row.allocations.length) return false;
    let used=0;
    for(const a of row.allocations) {
      const key=item.sku+'/'+a.lot, left=balances.get(key)??0;
      if(a.quantity>left || !Number.isSafeInteger(a.quantity) || a.quantity<1) return false;
      used+=a.quantity;
      balances.set(key,left-a.quantity);
    }
    if(!Number.isSafeInteger(row.missing)||row.missing<0||row.missing+used!==item.quantity) return false;
  }
  return true;
}
