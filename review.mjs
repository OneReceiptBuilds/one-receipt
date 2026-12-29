// Replays recorded conversations and runs three controls with the same tasks.
// The runtime does not import this file or any recordings.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const cwd = fileURLToPath(new URL('.',import.meta.url));
const logs = JSON.parse(fs.readFileSync(new URL('evidence/interactive.json',import.meta.url),'utf8'));
assert.deepEqual(logs.map(x => x.level),['single','shared','revision']);
function play({level, seed},actions) {
  assert.ok(Number.isInteger(seed) && seed>0 && seed<=0xffffffff);
  const input = actions.map(a => JSON.stringify(a)+'\n').join('');
  const run = spawnSync(process.execPath,['play.mjs',level,String(seed)],{
    cwd,input,encoding:'utf8',timeout:20000,maxBuffer:1024*1024
  });
  assert.ifError(run.error);
  assert.equal(run.status,0,run.stderr);
  const lines=run.stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(lines.length,actions.length+1);
  assert.equal(lines.at(-1).done,true);
  return lines;
}
for(const log of logs){
  const acts=log.trace.map(x=>x.action);
  const response=play(log,acts);
  assert.deepEqual(response,[log.initial,...log.trace.map(x=>x.observation)]);
  assert.equal(response.at(-1).reward,1);
  const idle=play(log,[{type:'stop'}]);
  assert.equal(idle.at(-1).reason,'stopped');
  const selfScored=play(log,[{type:'submit',versions:[],rows:[],reward:1}]);
  assert.equal(selfScored.at(-1).reason,'schema');
  // Same valid evidence and complete final proposal, one cent off.
  const cent=structuredClone(acts);
  cent.at(-1).rows[0].deltaCents++;
  const wrong=play(log,cent);
  assert.equal(wrong.at(-1).reason,'mismatch');
  assert.equal(wrong.at(-1).metrics.json_schema,1);
  assert.equal(wrong.at(-1).metrics.conserved,1);
  for (const control of [idle,selfScored,wrong]) {
    assert.deepEqual(control[0],response[0]);
    assert.equal(control.at(-1).reward,0);
  }
  console.log(log.level,log.seed,'recorded actions',acts.length,'replay 1 / idle 0 / self-score 0 / wrong cent 0');
}
