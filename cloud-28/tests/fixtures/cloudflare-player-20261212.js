(()=>{
  'use strict';
  const STORAGE='mc-production-v1',stage=document.getElementById('stage');
  let config,store,position=0,deadline=0,current=null,next=null,loopTimer,stopped=false,events=[],failures=0;
  let saveChain=Promise.resolve(),heartbeatTimer;
  const DUR=30000;
  const metrics=()=>({innerWidth,innerHeight,screenWidth:screen.width,screenHeight:screen.height,availableWidth:screen.availWidth,availableHeight:screen.availHeight,devicePixelRatio,visualScale:visualViewport?.scale||1,orientation:screen.orientation?.type||'unknown',screenX,screenY});
  const log=(event,extra={})=>{const row={event,at:Date.now(),...extra};events.push(row);if(events.length>200)events.shift();window.__MC_PRODUCTION_EVENTS=events;};
  async function request(url,options={}){const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);try{const r=await fetch(url,{...options,signal:c.signal,cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(t)}}
  function persist(){
    try{localStorage.setItem(STORAGE,JSON.stringify(store))}catch(e){log('local-state-failed',{message:e.message})}
    const snapshot=JSON.stringify({spots:store.spots,playback:store.playback});
    saveChain=saveChain.catch(()=>{}).then(()=>request('/staging/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:snapshot,keepalive:true})).catch(e=>log('server-state-pending',{message:e.message}));
  }
  function fit(){
const mode=window.__MC_ONN_ROTATION__||'off';
const fill=window.__MC_TV_FIT__!=='contain';
const rotated=mode!=='off'&&innerWidth>innerHeight;
const viewWidth=rotated?innerHeight:innerWidth;
const viewHeight=rotated?innerWidth:innerHeight;
const w=Math.min(viewWidth,viewHeight*9/16),h=w*16/9;
const scaleX=fill?viewWidth/w:1,scaleY=fill?viewHeight/h:1;
const angle=rotated?' rotate('+(mode==='ccw'?'-90':'90')+'deg)':'';
Object.assign(stage.style,{
 width:w+'px',height:h+'px',left:'50%',top:'50%',
 transformOrigin:'center center',
 transform:'translate(-50%,-50%)'+angle+' scale('+scaleX.toFixed(5)+','+scaleY.toFixed(5)+')'
});
window.__MC_ONN_STAGE_ELEMENT__=stage;
window.__MC_ONN_FIT_REPORT__={mode:mode,fill:fill,rotated:rotated,viewport:[innerWidth,innerHeight],
  board:[w,h],scale:[scaleX,scaleY]};
}
  addEventListener('resize',fit);fit();
  function load(index){
    const board=config.boards[index],frame=document.createElement('iframe');
    frame.title=board.name+' Page '+board.page;frame.allow='autoplay; fullscreen';
    frame.dataset.board=board.id;stage.append(frame);
    const rec={index,board,frame,ready:false,created:performance.now(),attempts:0};
    frame.src='/staging/boards/'+encodeURIComponent(board.id)+'.html'+(['page4_celtics','page4_arizona_cbb','page4_bruins','page2_nfl','page2_cbb','page1_cbb'].includes(board.id)?'?stats=20261115-v5':'');
    frame.onerror=()=>{log('frame-network-error',{board:board.id});rec.failed=true};
    return rec;
  }
  function activate(rec,value){try{rec.frame.contentWindow.MCBoard?.activate(value)}catch(e){log('activation-error',{board:rec.board.id,message:e.message})}}
  function discard(rec){if(!rec)return;activate(rec,false);rec.frame.remove();}
  function swap(rec){
    const old=current;
    current=rec;position=rec.index;activate(rec,true);rec.frame.classList.add('current');
    if(old&&old!==rec){old.frame.classList.remove('current');discard(old)}
    document.getElementById('starting').hidden=true;document.getElementById('starting').style.display='none';
    log('board-visible',{index:position+1,board:rec.board.id,frames:stage.querySelectorAll('iframe').length});
    store.playback={index:position,startedAt:Date.now(),duration:DUR};persist();
    failures=0;
  }
  async function heartbeat(){
    const body={board:current?.board.id,index:position+1,deadlineIn:Math.round(deadline-performance.now()),metrics:metrics(),frames:stage.querySelectorAll('iframe').length,events:events.splice(0),at:Date.now()};
    try{await request('/staging/api/heartbeat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});window.__MC_LAST_HEARTBEAT=body.at;}
    catch(e){log('heartbeat-failed',{message:e.message})}
  }
  function loop(){
    if(stopped)return;
    const now=performance.now();
    if(!current){
      if(!next)next=load(position);
      if(next&&!next.ready&&now-next.created>16000){next.ready=true;log('first-board-readiness-fallback',{board:next.board.id})}if(next.ready){swap(next);next=null;deadline=performance.now()+DUR;heartbeat()}
    }else{
      if(!next&&now>=deadline-28000)next=load((position+1)%config.boards.length);
      if(now>=deadline&&next?.ready){
        swap(next);next=null;
        // Absolute monotonic deadlines prevent transition work from accumulating drift.
        const late=performance.now()-deadline;
        if(late>1000){log('deadline-rebased-after-interruption',{late});deadline=performance.now()+DUR}
        else deadline+=DUR;
        heartbeat();
      }
    }
    if(next&&!next.ready&&(next.failed||now-next.created>25000)){
      const index=next.index;discard(next);next=null;failures++;
      log('board-load-retry',{index:index+1,attempt:failures});
      // Keep the current board visible while retrying. No blank or skipped board.
      if(failures>=4){log('player-recovery-reload');location.reload();return}
      next=load(index);
    }
    loopTimer=setTimeout(loop,Math.max(10,Math.min(100,current?deadline-performance.now():100)));
  }
  addEventListener('message',e=>{
    if(e.origin!==location.origin||!e.data?.type?.startsWith('mc-'))return;
    const rec=[current,next].find(r=>r&&r.board.id===e.data.board);
    if(!rec)return;
    // A nested CFB frame may report first; readiness is confirmed on its outer wrapper.
    if(e.data.type==='mc-board-ready'&&e.source===rec.frame.contentWindow){rec.ready=true;if(current===rec)activate(rec,true);}
    if(e.data.type==='mc-board-load-failed'&&e.source===rec.frame.contentWindow)rec.failed=true;
    if(e.data.type==='mc-spotlight'||e.data.type==='mc-board-error')log(e.data.type,{...e.data,type:undefined});
  });
  addEventListener('online',()=>{persist();heartbeat();log('network-online')});
  addEventListener('pagehide',()=>{persist();if(current)activate(current,false)});
  addEventListener('keydown',e=>{if(e.ctrlKey&&e.altKey&&e.code==='KeyD')window.open('/production/diagnostics','_blank')});
  async function start(){
    config=await request('/staging/boards.json');
    let local={};try{local=JSON.parse(localStorage.getItem(STORAGE)||'{}')}catch{}
    let disk={};try{disk=await request('/staging/api/state')}catch{}
    const spots={};
    for(const k of new Set([...Object.keys(local.spots||{}),...Object.keys(disk.spots||{})])){
      const a=local.spots?.[k],b=disk.spots?.[k];spots[k]=(Number(a?.serial)||0)>(Number(b?.serial)||0)?a:b||a;
    }
    const playback=(local.playback?.startedAt||0)>(disk.playback?.startedAt||0)?local.playback:disk.playback;
    store={spots,playback};
    window.MCStore={spots,saveSpot(id,s){spots[id]=s;persist()},get playback(){return store.playback}};
    if(playback&&Number.isInteger(playback.index))position=((playback.index+Math.floor(Math.max(0,Date.now()-playback.startedAt)/DUR))%config.boards.length+config.boards.length)%config.boards.length;
    window.__MC_PRODUCTION={get current(){return current?.board.id},get index(){return position},get deadline(){return deadline},get frames(){return stage.querySelectorAll('iframe').length},get state(){return store},metrics};
    log('player-start',{metrics:metrics()});loop();heartbeatTimer=setInterval(heartbeat,10000);
  }
  start().catch(e=>{log('startup-retry',{message:e.message});setTimeout(()=>location.reload(),5000)});
})();
