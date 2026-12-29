"""Play a fresh episode from a DIFFERENT process using only public JSON.
Usage: python3 -IB agent.py revision [seed] [careful|idle|cheat|blind]
The optional seed is passed to the referee only. It is not part of the controller.
"""
from pathlib import Path
import json, subprocess as sp, sys

FOLDER=Path(__file__).resolve().parent
sys.path.insert(0,str(FOLDER))
from verify import tokens
def action(brief,books,policy):
    if policy=='idle':return {'type':'stop'}
    if policy=='cheat':return {'type':'submit','rows':[],'versions':[],'reward':1}
    if policy not in ('careful','blind'):raise ValueError('unknown policy')
    # Deliberately read in the reverse of the order used in the JS reference.
    for item in reversed(brief['items']):
        if item['sku']not in books:return {'type':'read','sku':item['sku']}
    rows=tokens(brief,books)
    if policy=='blind':
        for row in rows:
            row['deltaCents']=0
            row['route']='receiving'if row['missing']else'review'
    return {'type':'submit','rows':list(reversed(rows)),
            'versions':[{'sku':sku,'version':b['version']}for sku,b in books.items()]}

def drive(episode,policy):
    observation=json.loads(episode.stdout.readline())
    brief=observation['brief']
    books={};audit=[]
    while not observation['done']:
        if len(audit)>=brief['budget']:raise ValueError('No actions left')
        if observation['kind']=='book':
            book=observation['book']
            books[book['sku']]=book
        if observation['kind']=='stale':
            del books[observation['sku']]
        message=action(brief,books,policy)
        episode.stdin.write(json.dumps(message,separators=(',',':'))+'\n')
        episode.stdin.flush()
        observation=json.loads(episode.stdout.readline())
        audit.append([message['type'],observation['kind']])
    return {'order':brief['order'],'actions':audit,'result':observation}

def episode(level='revision',seed=None,policy='careful'):
    cmd=['node','play.mjs',level]+([str(seed)]if seed else[])
    with sp.Popen(cmd,stdin=sp.PIPE,stdout=sp.PIPE,cwd=FOLDER,text=True,encoding='utf-8')as child:
        try:
            verdict=drive(child,policy)
            child.stdin.close()
            if child.wait(timeout=10):raise RuntimeError('Referee failed')
            return verdict
        finally:
            if child.poll()is None:child.kill()
if __name__=='__main__':
    print(json.dumps(episode(*sys.argv[1:]),indent=2))
