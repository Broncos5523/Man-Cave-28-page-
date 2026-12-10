import {chromium} from 'playwright';
import fs from 'node:fs';
const base='https://man-cave-28-page.broncos5523.workers.dev';fs.mkdirSync('review-evidence',{recursive:true});
const manifest=await (await fetch(base+'/staging/boards.json')).json();if(manifest.boards.length!==28)throw Error('Expected approved 28-board manifest');
const browser=await chromium.launch({headless:true});const results=[];
for(const board of manifest.boards){
 const page=await browser.newPage({viewport:{width:720,height:1280}}),errors=[],failed=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&/\/api\/|\/proxy|runtime_/.test(r.url()))failed.push({url:r.url(),status:r.status()})});
 await page.route('**/*',route=>route.request().resourceType()==='image'?route.abort():route.continue());let status=0,view={};
 try{const r=await page.goto(base+'/staging/boards/'+board.id+'.html?review=cc2-20261210',{waitUntil:'domcontentloaded',timeout:30000});status=r.status();await page.waitForFunction(()=>window.MCBoard?.ready,null,{timeout:12000}).catch(()=>{});
 view=await page.evaluate(()=>({ready:!!window.MCBoard?.ready,bridge:!!window.MCBoard?.activate,content:document.body?.innerText?.replace(/\s+/g,' ').slice(0,900),bodyChildren:document.body?.children?.length}));
 if(board.id==='page1_nfl'){fs.writeFileSync('review-evidence/nfl-standings-renderer.html',await page.content());fs.writeFileSync('review-evidence/nfl-live-contract.json',JSON.stringify(await page.evaluate(()=>{try{return JSON.parse(localStorage.getItem('mc-v2-feed-page1_nfl')||'null')}catch{return null}})));}
 }catch(e){errors.push(e.message)}finally{await page.close()}
 results.push({id:board.id,status,...view,errors,failed});console.log('BOARD',JSON.stringify(results.at(-1)));
}
await browser.close();const report={retrievedAt:new Date().toISOString(),note:'Read-only public browser audit. Images skipped to reduce repeated transfer. This does not send Firebase commands or establish physical TV playback. NFL bracket inconsistency found in the live cloud browser is tracked separately.',boards:results};fs.writeFileSync('review-evidence/board-audit.json',JSON.stringify(report,null,2));console.log('BOARD_SUMMARY',JSON.stringify({html200:results.filter(x=>x.status===200).length,ready:results.filter(x=>x.ready).length,total:results.length,withErrors:results.filter(x=>x.errors.length||x.failed.length).map(x=>x.id)}));
