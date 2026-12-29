// Synthetic order book. Counts are indivisible and prices are integer euro cents.
// Only the referee imports this file. Agents receive the public brief, then observations.
export const LEVELS = ['single', 'shared', 'revision'];

function sampler(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return (x ^ (x >>> 16)) >>> 0;
  };
  return {
    integer(low, high) { return low + next() % (high - low + 1); },
    shuffle(a) {
      for (let i = a.length - 1; i > 0; --i) {
        const j = next() % (i + 1);
        [a[i],a[j]] = [a[j],a[i]];
      }
      return a;
    }
  };
}

export function makeCase(level, seed) {
  if (!LEVELS.includes(level) || !Number.isInteger(seed) || seed < 1 || seed > 0xffffffff)
    throw new RangeError('Expected single, shared or revision and a nonzero uint32 seed');
  const {integer, shuffle} = sampler(seed);
  const number = () => integer(100,999);
  const order = 'PO-' + number(), vendor = 'V-' + number();
  const ids = shuffle(Array.from({length:23},(_,i) => i + integer(10,30)*100));
  const tag = p => p + '-' + ids.pop();
  const skuA = tag('K'), skuB = tag('K');
  const x = integer(3,9), y = integer(3,8);
  const baseA = integer(175,10600), baseB = integer(500,7500);
  const variance = integer(2,67)*(integer(0,1)?1:-1);
  const items = [{sku:skuA, unitCents:baseA}];
  const invoices = [], books = {};
  const addClaim = (sku, quantity, unitCents) => {
    invoices.push({id:tag('I'), priority:invoices.length+1, sku, quantity, unitCents});
  };
  const makeBook = sku => (books[sku] = {sku, version:1, events:[]});
  let seq = integer(21,51);
  const item = (sku,kind,lot,quantity,changes={}) =>
    ({seq:++seq, order, vendor, sku, kind, lot, quantity, ...changes});
  const first = makeBook(skuA), a1 = tag('R'), a2 = tag('R');
  let update = null;
  if (level === 'single') {
    // All single cases are fully received. Price may differ.
    addClaim(skuA,x,baseA+(integer(0,4) === 0 ? variance : 0));
    first.events.push(item(skuA,'receipt',a1,x+integer(0,2)));
    first.events.push(item(skuA,'notice',tag('N'),integer(1,6)));
  } else {
    items.push({sku:skuB,unitCents:baseB});
    const second = makeBook(skuB);
    addClaim(skuA,x,baseA+variance);
    addClaim(skuA,y,baseA);
    addClaim(skuB,x,baseB-variance);
    // One claim must span two receipts. The other cannot reuse those units.
    const short = integer(1, y - 1), keep = integer(1,x-1);
    const used = integer(1,3), returned = integer(1,3);
    first.events.push(item(skuA,'receipt',tag('R'),x+y,{vendor:vendor+'X'}));
    first.events.push(item(skuA,'receipt',a1,keep+used));
    first.events.push(item(skuA,'reserve',a1,used));
    first.events.push(item(skuA,'notice',tag('N'),short));
    first.events.push(item(skuA,'receipt',a2,x-keep+y-short+returned));
    first.events.push(item(skuA,'return',a2,returned));
    second.events.push(item(skuB,'receipt',tag('R'),x,{order:order+'X'}));
    second.events.push(item(skuB,'receipt',tag('R'),x));
    if (level === 'revision') {
      // The update reaches the reviewer at commit time, never in the initial brief.
      update = integer(0,1) ? item(skuA,'receipt',tag('R'),short)
                            : item(skuA,'return',a2,integer(1,Math.min(3,y-short)));
    }
  }
  if (level !== 'single' && integer(0,1)===1) {
    // Sometimes the under-delivered item ALSO needs a price review.
    invoices[0].unitCents=baseA;
    invoices[1].unitCents=baseA+variance;
    invoices[2].quantity=y;
    for(const entry of books[skuB].events)entry.quantity=y;
  }
  for (const book of Object.values(books)) shuffle(book.events);
  return {
    brief:{order,vendor,items:shuffle(items),invoices:shuffle(invoices),budget:items.length + 3},
    books, update
  };
}
