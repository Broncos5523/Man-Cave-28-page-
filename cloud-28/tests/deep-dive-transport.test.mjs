import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const shim=readFileSync(new URL('../cloudflare-public-feed-shim.js',import.meta.url),'utf8');
const host='https://man-cave-28-page.broncos5523.workers.dev';
const nfl='https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/2026/types/2/teams/7/statistics';
const nba='https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/seasons/2027/types/2/teams/2/statistics';
const site='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
function board(id,native,now=()=>Date.now(),storage=new Map()){
 const sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const window={fetch:native,sessionStorage};class Clock extends Date{static now(){return now()}}
 runInNewContext(shim,{window,location:{pathname:'/staging/boards/'+id,origin:host},URL,Response,Headers,Date:Clock,encodeURIComponent});
 return window;
}
const ok=(v={ok:true},cache='public, max-age=35')=>new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json','Cache-Control':cache}});
test('NBA and NFL regular-season public Core team data bypass Worker; no credentials forwarded',async()=>{
 const hits=[];const w=board('page3_broncos',async(url,init)=>{hits.push({url,init});return ok()});
 await w.fetch('/proxy?url='+encodeURIComponent(nfl));await w.fetch(nba);
 assert.deepEqual(hits.map(x=>x.url),[nfl,nba]);assert.ok(hits.every(x=>x.init.credentials==='omit'&&x.init.mode==='cors'));
});
test('failed direct read falls back once, but never after AbortError',async()=>{
 const hits=[];const w=board('page3_celtics',async(url)=>{hits.push(url);if(url===nba)throw new Error('offline');return ok()});
 assert.equal((await w.fetch(nba)).status,200);assert.equal(hits.length,2);assert.match(hits[1],/^\/proxy\?/);
 const aborted=[];const b=board('page3_celtics',async(url)=>{aborted.push(url);throw Object.assign(new Error('cancelled'),{name:'AbortError'})});
 await assert.rejects(b.fetch(nba));assert.equal(aborted.length,1);
});
test('browser response cache does not outlive upstream max-age; no 503 cache',async()=>{
 let t=0,hits=0;const w=board('page1_nfl',async()=>{hits++;return ok({hits},'public, max-age=2')},()=>t);
 await w.fetch(site);await new Promise(r=>setTimeout(r,5));await w.fetch(site);assert.equal(hits,1);
 t=3000;await w.fetch(site);assert.equal(hits,2);
 const e=board('page1_nfl',async()=>{hits++;return new Response('error',{status:503})});await e.fetch(site);await e.fetch(site);assert.equal(hits,4);
});
test('Broncos athlete still uses the verified team-aware adapter, not arbitrary direct player fetch',async()=>{
 let url;const w=board('page4_broncos',async(u)=>{url=u;return ok()});
 await w.fetch('https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/seasons/2026/types/2/athletes/123456/statistics/0');
 assert.equal(url,'/migration-api/nfl/season-stats?season=2026&athlete=123456&team=7');
});
