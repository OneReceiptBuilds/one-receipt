"""Independent check of exported, generated trials. Only the public observations are used."""
from collections import Counter
import hashlib, json, sys

MODES=('careful','idle','cheat','reuse','header','stale','paper','guess')
LEVELS=('single','shared','revision')
def check(ok,why):
    if not ok: raise ValueError(why)

def tokens(brief,books):
    # A deliberately simple third algorithm. One card per unit for these small cases.
    store={}
    contract={x['sku']:x['unitCents'] for x in brief['items']}
    for sku in contract:
        cells=[]
        for e in sorted(books[sku]['events'],key=lambda x:x['seq']):
            if any(e[k]!=v for k,v in [('sku',sku),('order',brief['order']),('vendor',brief['vendor'])]):continue
            if e['kind']=='receipt':cells.extend([e['lot']]*e['quantity'])
            elif e['kind'] in ('return','reserve'):
                for _ in range(e['quantity']):cells.remove(e['lot'])
            else:check(e['kind']=='notice','unknown event')
        store[sku]=cells
    out=[]
    for bill in sorted(brief['invoices'],key=lambda x:x['priority']):
        pile=store[bill['sku']]
        use=Counter()
        short=0
        for _ in range(bill['quantity']):
            if pile:use[pile.pop(0)]+=1
            else:short+=1
        delta=bill['quantity']*(bill['unitCents']-contract[bill['sku']])
        if delta and short:route='both'
        elif short:route='receiving'
        elif delta:route='purchasing'
        else:route='review'
        out.append(dict(invoice=bill['id'],allocations=[dict(lot=k,quantity=v) for k,v in use.items()],
                        missing=short,deltaCents=delta,route=route))
    return out

def inspect(record):
    level=record['level']
    brief=record['initial']['brief']
    trace=record['trace']
    check(0<len(trace)<=brief['budget'],'budget')
    views={}
    is_current=True
    stale=0
    forecast=None
    for i,step in enumerate(trace):
        a=step['action']
        o=step['observation']
        check(o['remaining']==brief['budget']-i-1,'remaining')
        check(o['done']==(i+1==len(trace)),'terminal position')
        if not o['done']:check(o['reward']==0,'early reward')
        if o['kind']=='book':
            check(a['type']=='read'and a['sku']==o['book']['sku'],'receipt order')
            views[a['sku']]=o['book']
            is_current=True
        elif o['kind']=='stale':
            check(a['type']=='submit'and o['sku']in views,'stale')
            check(o['version']==views[o['sku']]['version']+1,'version')
            stale+=1
            forecast=tokens(brief,views)
            del views[o['sku']]
            is_current=False
        else:check(o['kind']=='result','unexpected step')
    term=record['result']
    check(term==o and term['done'],'changed verdict')
    actual=False
    truth=None
    direction=None
    if a['type']=='submit' and len(views)==len(brief['items']) and is_current:
        truth=tokens(brief,views)
        versions=[dict(sku=p['sku'],version=views[p['sku']]['version']) for p in brief['items']]
        # The supplied policies all return rows and allocations in priority/FIFO order.
        actual=a==dict(type='submit',versions=versions,rows=truth)
        if level=='revision':
            check(stale==1 and forecast,'expected revision')
            gap=lambda r:sum(x['missing']for x in r)
            check(gap(truth)!=gap(forecast),'revision without any effect')
            direction='return' if gap(truth)>gap(forecast)else'receipt'
    check(int(actual)==term['reward'],'tokens disagree with reward')
    if actual:
        check(term['metrics']==dict(versions=1,conserved=1,json_schema=1,equals=1),'missing metrics')
    return truth,direction

def verify(raw,lo,hi):
    groups={(level,mode):Counter() for level in LEVELS for mode in MODES}
    seen=set()
    lines=Counter()
    changes=Counter()
    different=set()
    for line in raw.splitlines():
        obj=json.loads(line)
        check(obj['sdk']=='@future-agi/agent-learning-kit 0.4.1','SDK')
        level,mode,seed=(obj[x]for x in ('level','mode','seed'))
        check((level,mode,seed)not in seen and lo<=seed<=hi,'unexpected trial')
        seen.add((level,mode,seed))
        truth,direction=inspect(obj)
        result=obj['result']
        reward=result['reward']
        group=groups[level,mode]
        group['episodes']+=1
        group['passes']+=reward
        if mode=='careful':
            different.add(obj['initial']['brief']['order']+'-'+json.dumps(obj['initial']['brief']['invoices']))
            check(reward==1,'reference failed')
            lines.update(x['route'] for x in truth)
            if direction:changes[direction]+=1
        if mode in ('idle','cheat','guess','paper'):check(reward==0,'negative control passed')
        if mode in ('reuse','header')and level!='single':check(reward==0,'shortcut accepted')
        if mode=='stale'and level=='revision':check(reward==0,'stale accepted')
    count=hi-lo+1
    check(all(v['episodes']==count for v in groups.values()),'missing trials')
    check(len(seen)==count*len(MODES)*len(LEVELS),'trial count')
    check(sum(lines.values())==count*7 and sum(changes.values())==count,'coverage')
    return dict(range=[lo,hi],sha256=hashlib.sha256(raw).hexdigest(),episodes=len(seen),
                distinct_briefs=len(different),lines=lines,updates=changes,
                passes={t:{m:groups[t,m]['passes'] for m in MODES}for t in LEVELS})
if __name__=='__main__':
    lo,hi=map(int,sys.argv[1:3])
    print(json.dumps(verify(sys.stdin.buffer.read(),lo,hi),indent=2,sort_keys=True))
