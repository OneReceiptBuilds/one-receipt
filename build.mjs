// Make a single local page with the unmodified Future AGI local evaluation functions.
// The SDK's optional cloud clients and the build tools must be absent from the output.
import {rollup} from '@rollup/wasm-node';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,relative,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=dirname(fileURLToPath(import.meta.url));
const file=p=>readFile(resolve(root,p),'utf8');
const sdk='node_modules/@future-agi/agent-learning-kit/';
const pkg=JSON.parse(await file(sdk+'package.json'));
assert.equal(pkg.version,'0.4.1');
const sdkEntry=resolve(root,sdk,pkg.exports['./local'].import);
const bundle=await rollup({
  input:resolve(root,'web/main.mjs'),
  treeshake:{moduleSideEffects:false},
  plugins:[{name:'resolve-local-sdk-only',resolveId(id) {
    if(id==='@future-agi/agent-learning-kit/local')return sdkEntry;
    if(['axios','@anthropic-ai/sdk','openai'].includes(id))return {id,external:true,moduleSideEffects:false};
    return null;
  }}],
  onwarn(w){ if(w.code!=='CIRCULAR_DEPENDENCY')throw Error(w.message); }
});
const {output}=await bundle.generate({format:'iife',name:'OneReceipt'});
await bundle.close();
assert.equal(output.length,1);
const result=output[0], js=result.code;
const used=Object.entries(result.modules).filter(([,v])=>v.renderedLength>0).map(([k])=>relative(root,k));
assert.deepEqual(result.imports,[]);assert.deepEqual(result.dynamicImports,[]);
assert.ok(used.includes(sdk+'dist/esm/local/evaluator.js'));
assert.ok(used.every(p=>p.startsWith('web/')||p.startsWith('src/')||p.startsWith(sdk+'dist/esm/local/')));
assert.ok(!/axios|fetch\s*\(|XMLHttpRequest|document\.cookie|(?:local|session)Storage|navigator\.sendBeacon|process\.env|<\/script/i.test(js));
const [html,css,license,notice]=await Promise.all(['web/index.html','web/style.css',sdk+'LICENSE',sdk+'NOTICE'].map(file));
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const full=html.replace('/*CSS*/',()=>css).replace('/*JS*/',()=>js)
  .replace('/*LICENSE*/',()=>escape(notice+'\nIncludes a bundled subset of the local SDK. Original source https://github.com/future-agi/agent-learning-kit\n\n'+license));
assert.equal(full.split('<script>').length,2);
assert.ok(!/\/\*(?:JS|CSS|LICENSE)\*\//.test(full));
const digest=createHash('sha256').update(full).digest('hex');
await mkdir(resolve(root,'dist'),{recursive:true});
await writeFile(resolve(root,'dist/Un-albaran.html'),full,'utf8');
await writeFile(resolve(root,'dist/modules.json'),JSON.stringify({sha256:digest,used},null,2)+'\n');
console.log(digest,Buffer.byteLength(full),'bytes',used.length,'modules');
