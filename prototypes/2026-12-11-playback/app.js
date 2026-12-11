// Created: 2026-12-11. Prototype; no account, provider or private books.
const $=id=>document.getElementById(id), audio=$('audio');
const CACHE='jehu-audio-2026-12-11-v1';let manifest, index=0, activeMode='quick', token=0, blobUrl, saving=0;
let events=[];try{events=JSON.parse(localStorage.getItem('jehu-log')||'[]')}catch{}
function log(event,detail={}){events.push({at:new Date().toISOString(),event,chapter:index+1,mode:activeMode,time:audio.currentTime,visibility:document.visibilityState,...detail});events=events.slice(-1500);try{localStorage.setItem('jehu-log',JSON.stringify(events))}catch{}$('log').textContent=events.slice(-18).map(e=>JSON.stringify(e)).join('\n')}
const tracks=()=>manifest.tracks.filter(t=>t.mode===activeMode);
function save(){try{localStorage.setItem('jehu-progress',JSON.stringify({created:new Date().toISOString(),mode:activeMode,index,time:audio.currentTime}))}catch(e){log('save-error',{error:String(e)})}}
function state(){ $('state').textContent=`${activeMode==='long'?'Long':'Quick'} run · Chapter ${index+1} · ${audio.paused?'Paused':'Playing'} · ${audio.currentTime.toFixed(1)} seconds`; }
async function playTrack(n,time=0){const mine=++token;audio.pause();index=n;const t=tracks()[n];if(!t)return;log('load-track',{source:$('local').checked?'download':'network'});try{
 let url=t.url;
 if($('local').checked){const c=await caches.open(CACHE),r=await c.match(t.url);if(!r)throw Error('Download missing. Reconnect and repair downloads.');const b=await r.arrayBuffer();if(await hash(b)!==t.sha256)throw Error('Download failed integrity check.');url=URL.createObjectURL(new Blob([b],{type:'audio/mpeg'}));}
 if(mine!==token){if(url.startsWith('blob:'))URL.revokeObjectURL(url);return;}
 if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=url.startsWith('blob:')?url:null;audio.src=url;audio.currentTime=time;
 if('mediaSession'in navigator){navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:'Jehu playback experiment',album:activeMode});}
 await audio.play();log('play-request-succeeded');state();
 }catch(e){log('play-failed',{error:String(e)});$('state').textContent=String(e);}}
async function hash(b){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(n=>n.toString(16).padStart(2,'0')).join('')}
async function verify(){const c=await caches.open(CACHE);let good=0;for(const t of manifest.tracks){const r=await c.match(t.url);if(r){const b=await r.arrayBuffer();if(b.byteLength===t.bytes&&await hash(b)===t.sha256)good++;}}
 $('offline').textContent=good===manifest.tracks.length?'Ready offline · all 6 audio files verified':`Not ready offline · ${good}/6 verified`;
 log('download-verification',{verified:good,expected:6});return good===6;}
$('download').onclick=async()=>{$('download').disabled=true;try{const c=await caches.open(CACHE);for(const t of manifest.tracks){const old=await c.match(t.url);if(old&&await hash(await old.arrayBuffer())===t.sha256)continue;const r=await fetch(t.url);if(!r.ok)throw Error(`HTTP ${r.status}`);const b=await r.arrayBuffer();if(b.byteLength!==t.bytes||await hash(b)!==t.sha256)throw Error('Audio verification failed');await c.put(t.url,new Response(b,{headers:{'Content-Type':'audio/mpeg'}}));$('offline').textContent=`Downloaded ${t.title} (${t.mode})`;}
 await verify();}catch(e){$('offline').textContent=`Not ready offline: ${e}`;log('download-failed',{error:String(e)})}finally{$('download').disabled=false}};
$('verify').onclick=()=>verify().catch(e=>log('verify-error',{error:String(e)}));
$('start').onclick=()=>{activeMode=$('mode').value;playTrack(0)};
$('resume').onclick=()=>{try{const p=JSON.parse(localStorage.getItem('jehu-progress'));if(!p)throw Error('No saved position');activeMode=p.mode;$('mode').value=p.mode;playTrack(p.index,p.time)}catch(e){$('state').textContent=String(e)}};
$('back').onclick=()=>{audio.currentTime=Math.max(0,audio.currentTime-10)};
$('next').onclick=()=>{if(manifest&&index<2)playTrack(index+1)};
$('local').onchange=()=>log('source-selection',{downloads:$('local').checked});
$('reader').onclick=()=>{$('screen').textContent='Sample reading screen. The same player continues above.';log('screen-reader')};
$('discussion').onclick=()=>{$('screen').textContent='Sample discussion screen. No AI request is made. The same player continues above.';log('screen-discussion')};
for(const e of ['playing','pause','waiting','stalled','seeking','seeked','error','ended'])audio.addEventListener(e,()=>{log(e,{mediaError:audio.error?.code});save();state()});
audio.addEventListener('ended',()=>{if(index<2)playTrack(index+1);else log('run-completed')});
audio.addEventListener('timeupdate',()=>{state();if(Date.now()-saving>5000){save();log('progress');saving=Date.now()}});
document.addEventListener('visibilitychange',()=>{save();log('visibility-change')});window.addEventListener('pagehide',save);
for(const event of ['online','offline'])window.addEventListener(event,()=>log(event));
for(const [id,result] of [['pass','PASSED'],['fail','FAILED']])$(id).onclick=()=>{if(!$('note').value.trim()){$('note').focus();return;}log('human-observation',{result,note:$('note').value})};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({created:new Date().toISOString(),userAgent:navigator.userAgent,secureContext:isSecureContext,events},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${new Date().toISOString().slice(0,10)}-playback-evidence.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
if('mediaSession'in navigator){for(const [action,handler] of Object.entries({play:()=>audio.play().catch(e=>log('play-failed',{error:String(e)})),pause:()=>audio.pause(),seekbackward:()=>{audio.currentTime=Math.max(0,audio.currentTime-10)},seekforward:()=>{audio.currentTime=Math.min(audio.duration||0,audio.currentTime+10)},seekto:e=>{audio.currentTime=e.seekTime},nexttrack:()=>{if(index<2)playTrack(index+1)}})){try{navigator.mediaSession.setActionHandler(action,handler)}catch(e){log('unsupported-control',{action})}}}
$('features').textContent=`Browser media controls: ${'mediaSession'in navigator?'available':'unavailable'} · Secure connection: ${isSecureContext?'yes':'no'}`;
try{manifest=await(await fetch('manifest.json')).json();$('start').disabled=false;$('resume').disabled=false;
 if(isSecureContext&&'caches'in window&&crypto.subtle){$('download').disabled=false;$('verify').disabled=false;await verify();}else $('offline').textContent='Downloads unavailable: secure browser storage required';
 if('serviceWorker'in navigator){await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;$('shell').textContent='Offline page: installed (verify with a disconnected reload)';}else $('shell').textContent='Offline page unsupported';
 log('session-open',{userAgent:navigator.userAgent});state();
}catch(e){log('setup-error',{error:String(e)});$('state').textContent=`Setup failed: ${e}`}
