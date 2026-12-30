#!/usr/bin/env node
// Local, read-only Chrome DevTools Protocol collector. Never exposes a debugger
// endpoint, evaluates page scripts, or attaches to non-Project6581 tabs.
import {writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';

const args=process.argv.slice(2);
const seconds=Number(args.find(arg=>!arg.startsWith('--'))??30);
const profile=args.includes('--profile');
if(!Number.isFinite(seconds)||seconds<5||seconds>300)throw Error('Duration must be 5–300 seconds');
const origin='http://127.0.0.1:9222';
const response=await fetch(origin+'/json/list',{signal:globalThis.AbortSignal.timeout(5000)});
if(!response.ok)throw Error('Chrome discovery failed: '+response.status);
const targets=(await response.json()).filter(target=>{
 if(target.type!=='page'||!target.webSocketDebuggerUrl)return false;
 const url=new URL(target.url);
 // The app, or a pull request preview or the old studio.html on GitHub Pages.
 return url.origin==='https://app.project6581.com'
  ||(url.origin==='https://funkatron.github.io'&&url.pathname.startsWith('/Project6581/'));
});
if(targets.length!==1)throw Error('Open exactly one Project6581 tab in the separate debug Chrome profile');
const target=targets[0];
const endpoint=new URL(target.webSocketDebuggerUrl);
if(endpoint.protocol!=='ws:'||!['127.0.0.1','localhost'].includes(endpoint.hostname)||endpoint.port!=='9222')
 throw Error('Refusing a non-loopback debugger endpoint');
const socket=new globalThis.WebSocket(endpoint.href);
await new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('Chrome WebSocket connection timed out')),5000);
 socket.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});
 socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('Chrome WebSocket connection failed'))},{once:true});
});
const pending=new Map(),contexts=new Map(),events=[],samples=[],errors=[];
let id=0,profiling=false,cpuProfile=null;
const started=Date.now();
const at=()=>Date.now()-started;
function command(method,params={}){
 return new Promise((resolve,reject)=>{
  const requestId=++id;
  const timer=setTimeout(()=>{pending.delete(requestId);reject(Error(method+' timed out'))},5000);
  pending.set(requestId,{resolve,reject,timer});
  try{socket.send(JSON.stringify({id:requestId,method,params}))}
  catch(error){clearTimeout(timer);pending.delete(requestId);reject(error)}
 });
}
socket.addEventListener('message',event=>{
 const data=JSON.parse(event.data);
 if(data.id!==undefined){
  const request=pending.get(data.id);
  if(!request)return;
  clearTimeout(request.timer);pending.delete(data.id);
  if(data.error)request.reject(Error(data.error.message));else request.resolve(data.result);
  return;
 }
 if(!data.method?.startsWith('WebAudio.'))return;
 const params=data.params??{};
 if(data.method==='WebAudio.contextCreated'||data.method==='WebAudio.contextChanged'){
  contexts.set(params.context.contextId,params.context);
 }else if(data.method==='WebAudio.contextWillBeDestroyed')contexts.delete(params.contextId);
 if(events.length<5000)events.push({atMs:at(),method:data.method,params});
});
socket.addEventListener('close',()=>{
 for(const request of pending.values()){clearTimeout(request.timer);request.reject(Error('Chrome debugger disconnected'))}
 pending.clear();
});
const safe=async(method,params)=>{
 try{return await command(method,params)}
 catch(error){if(errors.length<200)errors.push({atMs:at(),method,message:String(error.message||error)});return null}
};
try{
 await command('WebAudio.enable');
 await safe('Performance.enable');
 if(profile){
  if(await safe('Profiler.enable')!==null&&await safe('Profiler.start')!==null)profiling=true;
 }
 console.log('Collecting for '+seconds+' seconds. Play the synth now. If no audio context appears, reload the page, then play.');
 const deadline=Date.now()+seconds*1000;
 while(Date.now()<deadline&&socket.readyState===globalThis.WebSocket.OPEN){
  const sample={atMs:at(),contexts:[],metrics:null};
  for(const [contextId,context] of contexts){
   if(context.contextType!=='realtime')continue;
   const result=await safe('WebAudio.getRealtimeData',{contextId});
   sample.contexts.push({context,...(result?.realtimeData??{})});
  }
  const metrics=await safe('Performance.getMetrics');
  if(metrics)sample.metrics=Object.fromEntries(metrics.metrics.map(item=>[item.name,item.value]));
  samples.push(sample);
  console.log(JSON.stringify({atMs:sample.atMs,contexts:sample.contexts.map(c=>({state:c.context.contextState,capacity:c.renderCapacity,currentTime:c.currentTime,callbackIntervalMean:c.callbackIntervalMean}))}));
  await delay(Math.min(1000,Math.max(0,deadline-Date.now())));
 }
}finally{
 if(profiling)cpuProfile=(await safe('Profiler.stop'))?.profile??null;
 await safe('WebAudio.disable');await safe('Performance.disable');
 socket.close();
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const file='project6581-chrome-'+stamp;
 writeFileSync(file+'.json',JSON.stringify({schemaVersion:1,target:target.url,startedAt:new Date(started).toISOString(),samples,events,errors},null,2));
 if(cpuProfile)writeFileSync(file+'.cpuprofile',JSON.stringify(cpuProfile));
 console.log('Saved '+file+'.json'+(cpuProfile?' and '+file+'.cpuprofile':''));
}
