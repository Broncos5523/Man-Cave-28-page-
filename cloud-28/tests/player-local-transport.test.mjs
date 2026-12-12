import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const modulePath=fileURLToPath(new URL('../cloudflare_player_transport.py',import.meta.url));
const fixturePath=fileURLToPath(new URL('./fixtures/cloudflare-player-20261212.js',import.meta.url));
const original=fs.readFileSync(fixturePath,'utf8');
const transform=source=>execFileSync('python3',['-c',
 'import importlib.util,sys; s=importlib.util.spec_from_file_location("transport",sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.local_player_transport(sys.stdin.read()),end="")',
 modulePath],{input:source,encoding:'utf8',stdio:['pipe','pipe','pipe']});
const patched=transform(original);

function harness(){
 const calls=[],window={};
 const start=patched.indexOf('async function request('),end=patched.indexOf('\n  function persist()',start);
 assert.ok(start>=0&&end>start);
 vm.runInNewContext(patched.slice(start,end)+'\nwindow.request=request;',{
  window,AbortController,setTimeout,clearTimeout,
  fetch:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({upstream:true,url})};}
 });
 return {request:window.request,calls};
}

test('ten-second keepalives and browser-state saves require zero Worker requests',async()=>{
 const h=harness();
 // One continuous day of the existing ten-second heartbeat, plus frequent saves.
 for(let i=0;i<8640;i++){
  const heartbeat=await h.request('/staging/api/heartbeat',{method:'POST',body:'{"at":1}'});
  const saved=await h.request('/staging/api/state',{method:'POST',body:'{"spots":{}}'});
  assert.equal(heartbeat.ok,true);assert.equal(saved.storage,'browser-local');
 }
 assert.equal(h.calls.length,0);
});

test('startup merges the same empty remote state with its authoritative localStorage',async()=>{
 const h=harness(),state=await h.request('/staging/api/state');
 assert.deepEqual(JSON.parse(JSON.stringify(state)),{spots:{},playback:{}});
 assert.equal(h.calls.length,0);
});

test('sports data, Firebase, other origins and unsupported methods retain network behavior',async()=>{
 const h=harness();
 for(const [url,method] of [
  ['/proxy?url=public-sports','GET'],['/staging/boards.json','GET'],
  ['https://example.invalid/staging/api/state','POST'],['/production/api/state','POST'],
  ['https://example.invalid/firebase.json','GET'],['/staging/api/heartbeat','GET'],
  ['/staging/api/state','DELETE']
 ]){
  const result=await h.request(url,{method});assert.equal(result.upstream,true);
  assert.equal(h.calls.at(-1).url,url);assert.equal(h.calls.at(-1).options.method,method);
 }
 assert.equal(h.calls.length,7);
});

test('the existing persistence, spotlight, rotation and receiver code stays byte-identical',()=>{
 const anchor='async function request(url,options={}){';
 assert.equal(patched.slice(0,patched.indexOf(anchor)),original.slice(0,original.indexOf(anchor)));
 const suffix='\n  function persist()';
 assert.equal(patched.slice(patched.indexOf(suffix)),original.slice(original.indexOf(suffix)));
 assert.ok(patched.includes('const DUR=30000;'));
 assert.ok(patched.includes('localStorage.setItem(STORAGE,JSON.stringify(store))'));
});

test('changed source anchors and repeated patching fail closed',()=>{
 for(const changed of [patched,original.replace('async function request(url,options={}){','async function changed(){'),
  original.replace('localStorage.setItem(STORAGE,JSON.stringify(store))','changedStorage()'),
  original.replace('const DUR=30000;','const DUR=10000;')]){
  assert.throws(()=>transform(changed));
 }
});
