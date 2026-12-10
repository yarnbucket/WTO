const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const scope = 'https://example.test/WTO/';
const workerSource = fs.readFileSync('sw.js','utf8');
const name = workerSource.match(/^const CACHE = '([^']+)';/m)?.[1];
assert.match(name || '', /^wto-shell-[\w-]+$/);
function setup() {
  const handlers = {}, deleted = [], writes = [], reads = [];
  const entries = new Map();
  let network = async () => { throw Error('offline'); };
  const own = {match: async req => { reads.push(req.url || req); return entries.get(req.url || req); }, put: async (req,res) => writes.push([req.url,res]), addAll: async () => {}};
  vm.runInNewContext(workerSource, {
    URL, Response, fetch: (...args) => network(...args),
    self: {registration:{scope}, addEventListener:(n,f)=>handlers[n]=f, skipWaiting:async()=>{}, clients:{claim:async()=>{}}},
    caches:{open:async key=>{assert.equal(key,name);return own;},keys:async()=>[name,'wto-shell-old','wtg-shell-other'],delete:async key=>deleted.push(key),match:()=>{throw Error('global lookup');}}
  });
  function request(path, mode='cors', method='GET') {
    let result;
    handlers.fetch({request:{url:new URL(path,scope).href,mode,method},respondWith:p=>result=p});
    return result;
  }
  return {handlers,deleted,writes,reads,entries,request,setNetwork:f=>network=f};
}
test('activation deletes only obsolete WTO caches',async()=>{
  const s=setup(); let p; s.handlers.activate({waitUntil:x=>p=x}); await p; assert.deepEqual(s.deleted,['wto-shell-old']);
});
test('out of scope, cross origin and POST bypass worker',()=>{
  const s=setup(); assert.equal(s.request('/WTG/a'),undefined); assert.equal(s.request('https://other.test/a'),undefined); assert.equal(s.request('a','cors','POST'),undefined);
});
test('JSON uses network first and caches successful response',async()=>{
  const s=setup(); s.entries.set(scope+'data.json',new Response('old')); s.setNetwork(async(req,opts)=>{assert.equal(opts.cache,'reload');return new Response('new');}); assert.equal(await (await s.request('data.json')).text(),'new'); assert.equal(s.writes.length,1);
});
test('failed HTTP responses are not cached',async()=>{
  const s=setup(); s.setNetwork(async()=>new Response('bad',{status:503})); assert.equal((await s.request('data.json')).status,503); assert.equal(s.writes.length,0); await s.request('asset.js'); assert.equal(s.writes.length,0);
});
test('offline JSON uses own cache and never HTML fallback',async()=>{
  const s=setup(); s.entries.set(scope+'index.html',new Response('html')); s.entries.set(scope+'data.json',new Response('cached')); assert.equal(await (await s.request('data.json')).text(),'cached'); assert.equal((await s.request('missing.json')).type,'error'); assert.equal(await (await s.request('page','navigate')).text(),'html');
});
test('static assets use own cache first',async()=>{
  const s=setup(); s.entries.set(scope+'asset.js',new Response('asset')); assert.equal(await (await s.request('asset.js')).text(),'asset'); assert.equal(s.writes.length,0);
});
