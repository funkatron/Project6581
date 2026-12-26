// Page side of lab/shared-memory-probe (agents/shared-memory-render-plan.md, step 0).
const RUN_MS=10000,BLOCK_MS=100,EVERY_MS=500,WORKERS=6;
const $=id=>document.getElementById(id);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const workerUrl=new URL('./probe-worker.js',import.meta.url);

function row(name,value){
 const tr=document.createElement('tr'),th=document.createElement('th'),td=document.createElement('td');
 th.textContent=name;td.textContent=value;tr.append(th,td);$('results').append(tr);
}
const status=text=>{$('status').textContent=text};

function startWorker(first,transfer=[]){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(workerUrl,{type:'module'});
  const timer=setTimeout(()=>reject(new Error('worker did not start')),5000);
  worker.onerror=event=>{clearTimeout(timer);reject(new Error(event.message||'worker failed to load'))};
  worker.onmessage=({data})=>{if(data.type==='ready'){clearTimeout(timer);resolve(worker)}};
  worker.postMessage(first,transfer);
 });
}

/** Keeps this page's main thread busy for BLOCK_MS, every EVERY_MS, for RUN_MS. */
function keepBusy(){
 return new Promise(resolve=>{
  const stopAt=performance.now()+RUN_MS;
  const timer=setInterval(()=>{
   const end=performance.now()+BLOCK_MS;
   while(performance.now()<end);
   if(performance.now()>=stopAt){clearInterval(timer);resolve()}
  },EVERY_MS);
 });
}

function result(node){
 return new Promise(resolve=>{
  node.port.onmessage=({data})=>{if(data.type==='result')resolve(data)};
  node.port.postMessage({type:'stop'});
 });
}
const ms=value=>value.toFixed(1)+' ms';
const wait=value=>Math.round(value)+' ms';

async function run(){
 $('run').disabled=true;$('results').replaceChildren();
 const isolated=globalThis.crossOriginIsolated===true;
 row('Browser',navigator.userAgent);
 row('Address',location.origin);
 row('crossOriginIsolated',String(isolated));
 const Context=globalThis.AudioContext??globalThis.webkitAudioContext;
 const context=new Context();
 try{
  await context.resume();
  await context.audioWorklet.addModule(new URL('./probe-worklet.js',import.meta.url));
  row('Audio block',ms(128/context.sampleRate*1000)+' at '+context.sampleRate+' Hz');
  const buffer=isolated?new SharedArrayBuffer(24):null;
  const node=new AudioWorkletNode(context,'shared-memory-probe',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{buffer}});
  node.connect(context.destination);

  status('1 of 3: messages, 10 seconds…');
  const channel=new MessageChannel();
  const echo=await startWorker({type:'messages',port:channel.port2},[channel.port2]);
  node.port.postMessage({type:'start',mode:'messages',port:channel.port1},[channel.port1]);
  await keepBusy();
  const messages=await result(node);
  echo.terminate();
  row('Messages: longest wait',wait(messages.longestMs)+' ('+messages.answers+' answers)');

  if(isolated){
   status('2 of 3: shared memory, 10 seconds…');
   const waiter=await startWorker({type:'shared',buffer});
   node.port.postMessage({type:'start',mode:'shared'});
   await keepBusy();
   const shared=await result(node);
   const cells=new Int32Array(buffer,0,4);Atomics.store(cells,2,1);Atomics.notify(cells,0);
   await delay(100);waiter.terminate();
   // No answers at all means the worklet got a copy of the memory, not the memory.
   row('Shared memory: longest wait',shared.answers>0?wait(shared.longestMs)+' ('+shared.answers+' answers)':'no answers: the memory was not shared');
  }else{
   row('Shared memory','not run: this page is not isolated. Open it at https://app.project6581.com/lab/shared-memory-probe/');
  }

  status('3 of 3: six workers…');
  const started=await Promise.allSettled(Array.from({length:WORKERS},()=>startWorker({type:'hello'})));
  for(const one of started)if(one.status==='fulfilled')one.value.terminate();
  row('Workers started together',started.filter(one=>one.status==='fulfilled').length+' of '+WORKERS);
  status('Done.');
 }catch(error){
  row('Error',String(error?.message??error));
  status('Stopped on an error.');
 }finally{
  await context.close().catch(()=>{});
  $('run').disabled=false;
  globalThis.__probeDone=true;
 }
}
$('run').addEventListener('click',run);
