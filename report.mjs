import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
const base=dirname(fileURLToPath(import.meta.url));
const read=file=>readFile(resolve(base,file),'utf8');
const [shell,program,measured]=await Promise.all([
  read('web/trace.html'),read('web/trace.js'),read('evidence/traceai.json')
]);
new Script(program,{filename:'web/trace.js'});
const data=JSON.parse(measured);
// Recheck the stored measurements before building the local report.
assert.equal(data.format,'one-receipt/local-trace/v1');
assert.equal(data.runs.length,108);
assert.equal(data.spanCount,468);
assert.equal(Object.keys(data.selected).length,4);
assert.ok(!/fetch\s*\(|XMLHttpRequest|document\.cookie|localStorage|sessionStorage|<\/script/i.test(program));
const html=shell.replace('%%JSON%%',()=>JSON.stringify(data).replaceAll('<','\\u003c')).replace('%%VIEW%%',()=>program);
assert.ok(!html.includes('%%'));
await mkdir(resolve(base,'dist'),{recursive:true});
await writeFile(resolve(base,'dist/TraceAI.html'),html);
console.log('dist/TraceAI.html',data.runs.length,'runs',data.spanCount,'spans');
