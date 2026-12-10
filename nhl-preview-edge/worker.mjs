// Isolated read-only NHL preview relay. No credentials, arbitrary URLs, or production routing.
const origin='https://broncos5523.github.io';
const headers={'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':origin,'Vary':'Origin','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
export async function handle(request,env,ctx){
 const u=new URL(request.url);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Accept','Access-Control-Max-Age':'600'}});
 if(request.method!=='GET')return reply({error:'GET only'},405);
 if(u.pathname==='/health')return reply({ok:true,service:'isolated-nhl-preview'});
 const m=u.pathname.match(/^\/game\/(20\d{8})$/);
 if(!m||u.search)return reply({error:'Only public NHL gamecenter bundles supported'},404);
 const id=m[1],key=new Request('https://nhl-preview-cache.invalid/game/'+id),cache=typeof caches!=='undefined'?caches.default:null;
 if(cache){const old=await cache.match(key);if(old)return new Response(old.body,{status:old.status,headers});}
 const paths=['play-by-play','boxscore','right-rail'];
 const data=await Promise.all(paths.map(async path=>{try{const target='https://api-web.nhle.com/v1/gamecenter/'+id+'/'+path;for(const url of ['https://man-cave-28-page.broncos5523.workers.dev/proxy?url='+encodeURIComponent(target),'https://man-cave-28-board-player.onrender.com/proxy?url='+encodeURIComponent(target),target]){try{const r=await fetch(url,{headers:{Accept:'application/json','User-Agent':'ManCaveSportsBook-v8l'},redirect:'error',signal:AbortSignal.timeout(9500)});if(!r.ok)continue;const raw=await r.text();if(raw.length>2500000)continue;const d=JSON.parse(raw);if(path==='right-rail'?Array.isArray(d.teamGameStats):String(d.id)===id)return d}catch(e){}}return null}catch(e){return null}}));
 if(String(data[0]?.id)!==id||!Array.isArray(data[0]?.plays))return reply({error:'NHL game feed temporarily unavailable'},503);
 const body={play:data[0],box:String(data[1]?.id)===id?data[1]:null,rail:Array.isArray(data[2]?.teamGameStats)?data[2]:null};
 if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(key,new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=5'}})));
 return reply(body);
}
export default {fetch:handle};
