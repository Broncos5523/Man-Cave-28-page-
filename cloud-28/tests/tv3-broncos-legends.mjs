import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(process.env.TV3_RECEIVER_SOURCE||new URL('../tv3-remote.js',import.meta.url),'utf8');
let frame=null,receive,reloads=0;
const stage={style:{width:'720px',height:'1280px',left:'600px',top:'-100px',transformOrigin:'center center',transform:'rotate(-90deg) scale(1.5)'}};
const body={appendChild(node){frame=node;node.parentNode=body;},removeChild(node){assert.equal(node,frame);frame=null;node.parentNode=null;}};
const sandbox={
 window:{},isFinite,Number,String,Math,Array,encodeURIComponent,setInterval(){},
 XMLHttpRequest:function(){this.open=()=>{};this.setRequestHeader=()=>{};this.send=()=>{};},
 document:{body,head:{appendChild(script){script.onload();}},
  getElementById(id){return id==='stage'?stage:id==='mc-tv3-single-board'?frame:null;},
  querySelector(){return stage;},
  createElement(tag){
   const node={style:{},setAttribute(){},getBoundingClientRect(){return {width:1920,height:1080,left:0,top:0};}};
   if(tag==='iframe')Object.defineProperty(node,'src',{get(){return this.url;},set(value){this.url=value;reloads++;}});
   return node;
  }
 }
};
sandbox.window.firebase=sandbox.firebase={
 app(){throw Error('No existing mock app');},
 initializeApp(){return {auth(){return {signInAnonymously(){return Promise.resolve();}};},database(){return {ref(path){
  assert.equal(path,'screens/third');return {on(event,callback){assert.equal(event,'value');receive=value=>callback({val:()=>value});}};
 }};}};}
};
vm.runInNewContext(source,sandbox);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(typeof receive,'function');
const state=()=>sandbox.window.__MC_TV3_REMOTE__.getState();
receive({type:'broncos-legends',view:'random',updatedAt:1});
assert.equal(state().held,'broncos-legends');
let url=new URL(frame.src);
assert.equal(url.origin,'https://broncos5523.github.io');
assert.equal(url.pathname,'/left-right-/broncos-legends-tv.html');
assert.equal(url.searchParams.get('mode'),'random');
assert.equal(url.searchParams.get('seconds'),'30');
assert.equal(url.searchParams.get('side'),'third');
for(const key of ['width','height','left','top','transformOrigin','transform'])assert.equal(frame.style[key],stage.style[key]);
const before=reloads;
receive({type:'broncos-legends',view:'random',updatedAt:1});
assert.equal(reloads,before,'Duplicate snapshots must not restart playback');
receive({type:'broncos-legends',view:'random',updatedAt:2});
assert.equal(reloads,before+1,'Fresh assignments restart the selected mode');
receive({type:'broncos-legends',view:'static',legend:'john-elway',updatedAt:3});
assert.equal(new URL(frame.src).searchParams.get('legend'),'john-elway');
receive({type:'broncos-legends',view:'static',legend:'von-miller',updatedAt:4});
assert.equal(new URL(frame.src).searchParams.get('legend'),'von-miller');
receive({type:'broncos-legends',view:'custom',legends:['john-elway','john-elway','von-miller','../bad',7],seconds:5,updatedAt:5});
url=new URL(frame.src);
assert.equal(url.searchParams.get('mode'),'custom');
assert.equal(url.searchParams.get('legends'),'john-elway,von-miller');
assert.equal(url.searchParams.get('seconds'),'10');
receive({type:'broncos-legends',view:'random',seconds:999,updatedAt:6});
assert.equal(new URL(frame.src).searchParams.get('seconds'),'300');
receive({type:'rotation'});assert.equal(frame,null);assert.equal(state().held,'');
for(const type of ['upcoming','live','wrestling']){
 receive({type});assert.equal(state().held,type);assert.ok(frame.src.startsWith('https://'));
}
receive({type:'gta-map',map:'leonida'});assert.ok(frame.src.includes('gta-vi-leonida-map.html?display=portrait'));
const groups=[['page1_nfl','page2_nfl','page3_broncos','page4_broncos'],['page1_nba','page2_nba','page3_celtics','page4_celtics'],['page1_nhl','page2_nhl','page3_bruins','page4_bruins'],['page1_mlb','page2_mlb','page3_redsox','page4_redsox'],['page1_wnba','page2_wnba','page3_fever','page4_fever'],['page1_cfb','page2_cfb','page3_arizona_cfb','page4_arizona_cfb'],['page1_cbb','page2_cbb','page3_arizona_cbb','page4_arizona_cbb']];
for(const id of groups.flat()){
 receive({type:'board',board:id});assert.equal(frame.src,process.env.TV3_STAGED?'/staging/boards/'+id+'.html?tv3=hold':'/production/board/'+id+'?tv3=hold');
}
receive({type:'unknown'});assert.equal(frame,null);
console.log('PASS TV3 source: random/static/custom, fresh and duplicate assignments, original rotation geometry, all 28 sports routes, existing external boards; mocked Firebase only');

if(!process.argv.includes('--published'))process.exit(0);
const root='https://man-cave-28-page.broncos5523.workers.dev';
let ready=false;
for(let attempt=0;attempt<48;attempt++){
 try{
  const [pageResponse,scriptResponse]=await Promise.all([
   fetch(root+'/staging/tv3.html?legends-release='+Date.now()),
   fetch(root+'/staging/tv3-remote.js?legends-release='+Date.now())
  ]);
  const [html,script]=await Promise.all([pageResponse.text(),scriptResponse.text()]);
  if(pageResponse.ok&&scriptResponse.ok&&html.includes('tv3-remote.js?v=broncos-legends-20261209')&&script.includes('function legendsURL(value)')){ready=true;break;}
 }catch{}
 console.log('Waiting for the existing Cloudflare receiver deployment',attempt+1);
 await new Promise(resolve=>setTimeout(resolve,10000));
}
assert.ok(ready,'Updated receiver did not reach its existing Cloudflare address');
const assignmentBase=Date.now();
const {chromium}=await import('playwright');
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:1920,height:1080}});
 await context.route('**/*',route=>{
  const address=route.request().url();
  if(address.startsWith(root+'/'))return route.request().resourceType()==='image'?route.abort():route.continue();
  if(address.startsWith('https://broncos5523.github.io/left-right-/'))return route.continue();
  return route.fulfill({status:200,contentType:'application/json',body:'{"events":[]}'});
 });
 await context.route('https://www.gstatic.com/firebasejs/**',route=>route.fulfill({status:200,contentType:'text/javascript',body:'// Firebase SDK intercepted by the receiver test'}));
 await context.addInitScript(()=>{
  window.firebase={app(){throw Error('No mock app');},initializeApp(){return {
   auth(){return {signInAnonymously(){return Promise.resolve();}};},
   database(){return {ref(path){if(path!=='screens/third')throw Error('Unexpected Firebase path');return {
    on(event,callback){window.__MOCK_THIRD__=value=>callback({val:()=>value});callback({val:()=>({type:'rotation'})});}
   };}};}
  };}};
 });
 const page=await context.newPage();
 await page.goto(root+'/staging/tv3.html?rotate=ccw&legends=20261209');
 await page.waitForFunction(()=>window.__MOCK_THIRD__&&window.__MC_ONN_FIT_REPORT__?.mode==='ccw');
 async function command(value){await page.evaluate(value=>window.__MOCK_THIRD__(value),value);}
 await command({type:'broncos-legends',view:'static',legend:'karl-mecklenburg',updatedAt:assignmentBase+1});
 let poster=page.frameLocator('#mc-tv3-single-board').locator('.slide.visible .poster');
 await poster.waitFor();await poster.evaluate(image=>image.decode());
 assert.equal(await poster.evaluate(image=>getComputedStyle(image).objectFit),'fill');
 assert.ok(await poster.evaluate(image=>image.naturalWidth>0&&image.naturalHeight>0));
 const boxes=await page.evaluate(()=>[document.getElementById('stage'),document.getElementById('mc-tv3-single-board')].map(el=>el.getBoundingClientRect().toJSON()));
 for(const key of ['x','y','width','height'])assert.ok(Math.abs(boxes[0][key]-boxes[1][key])<2,'Original CCW frame geometry: '+key);
 await command({type:'broncos-legends',view:'static',legend:'von-miller',updatedAt:assignmentBase+2});
 await page.frameLocator('#mc-tv3-single-board').locator('#gallery[data-legend="von-miller"]').waitFor();
 await command({type:'broncos-legends',view:'custom',legends:['john-elway','von-miller'],seconds:10,updatedAt:assignmentBase+3});
 await page.frameLocator('#mc-tv3-single-board').locator('#gallery[data-mode="custom"][data-count="2"]').waitFor();
 await command({type:'broncos-legends',view:'random',seconds:30,updatedAt:assignmentBase+4});
 await page.frameLocator('#mc-tv3-single-board').locator('#gallery[data-mode="random"][data-count="50"]').waitFor();
 await command({type:'rotation'});
 await page.waitForFunction(()=>!document.getElementById('mc-tv3-single-board'));
 assert.equal(await page.locator('#mc-tv3-rotate-button,#mc-tv3-rotate-menu').count(),0);
 await context.close();
 console.log('PASS published TV3: wider Karl Mecklenburg poster decodes, edge-to-edge complete-image fit, fixed CCW receiver geometry, individual changes, custom pool, all-50 random mode, return to rotation; no real Firebase commands');
}finally{await browser.close();}
