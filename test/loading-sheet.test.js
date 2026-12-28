import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoadingSheet,heatStep,LOADING_SHEET_TIMING,pinTarget,stagePins} from '../src/loading-sheet.js';

const {showAfterMs,pinMs,blinkMs,finishMs,giveUpMs}=LOADING_SHEET_TIMING;

function fakeClock(){
 let time=0,nextId=0;
 const timers=new Map();
 return {
  now:()=>time,
  setTimer:(run,ms)=>{timers.set(++nextId,{run,at:time+ms});return nextId},
  clearTimer:id=>timers.delete(id),
  advance(ms){
   const until=time+ms;
   for(;;){
    const due=[...timers].filter(([,timer])=>timer.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];
    if(!due)break;
    timers.delete(due[0]);time=due[1].at;due[1].run();
   }
   time=until;
  },
  get pending(){return timers.size},
 };
}

function fakeDialog({open=false}={}){
 const pins=Array.from({length:28},(_,index)=>({dataset:{pin:String(index+1)}}));
 const labels=['loading','workers','chip','ready'].map(stage=>({dataset:{stage},hidden:false}));
 const listeners={};
 return {
  open,opened:0,dataset:{},pins,labels,classList:{remove(){}},
  querySelectorAll:selector=>selector==='[data-pin]'?pins:labels,
  addEventListener:(type,run)=>{listeners[type]=run},
  send(type,event={}){let prevented=false;listeners[type]({...event,preventDefault(){prevented=true}});return prevented},
  showModal(){if(this.open)throw new Error('InvalidStateError');this.open=true;this.opened++},
  close(){this.open=false},
 };
}

function setup({open=false,reducedMotion=false}={}){
 const clock=fakeClock(),dialog=fakeDialog({open}),traces=[];
 const sheet=createLoadingSheet({dialog,now:clock.now,setTimer:clock.setTimer,clearTimer:clock.clearTimer,
  trace:(type,details)=>traces.push({type,...details}),reducedMotion:()=>reducedMotion});
 const lit=()=>Number(dialog.dataset.lit);
 const label=name=>dialog.labels.find(entry=>entry.dataset.stage===name);
 return {clock,dialog,sheet,traces,lit,label};
}

test('each stage finishes more pins than the one before, and the last one all 28',()=>{
 for(const threaded of [true,false]){
  const pins=Object.values(stagePins(threaded));
  assert.deepEqual(pins,[...pins].sort((a,b)=>a-b));
  assert.equal(pins.at(-1),28);
 }
 assert.equal('workers' in stagePins(false),false);
});

test('each worker that is ready finishes its share of the pins',()=>{
 assert.deepEqual([0,1,2,3].map(done=>pinTarget('workers',done/3,true).lit),[9,13,17,21]);
 assert.deepEqual([0,1,2,3,4,5,6].map(done=>pinTarget('workers',done/6,true).lit),[9,11,13,15,17,19,21]);
});

test('a stage without parts may sweep up to one pin short of what it finishes',()=>{
 assert.deepEqual(pinTarget('loading',null,true),{lit:0,limit:8});
 assert.deepEqual(pinTarget('chip',null,true),{lit:21,limit:27});
 assert.deepEqual(pinTarget('chip',null,false),{lit:14,limit:27});
});

test('the number heats up with the pins',()=>{
 const steps=Array.from({length:29},(_,lit)=>heatStep(lit));
 assert.deepEqual(steps,[...steps].sort((a,b)=>a-b));
 assert.equal(steps[0],0);assert.equal(steps[27],3);assert.equal(steps[28],4);
});

test('a threaded start: the pins follow the stages and never go back',()=>{
 const {clock,sheet,dialog,lit}=setup(),seen=[];
 const wait=ms=>{for(let at=0;at<ms;at+=pinMs){clock.advance(pinMs);seen.push(lit())}};
 sheet.begin({threaded:true,reason:'restart'});
 wait(2000);assert.equal(lit(),8);
 assert.equal(dialog.pins[8].dataset.state,'working');
 sheet.stage('workers',0);assert.equal(lit(),9);
 wait(1000);assert.equal(lit(),9,'workers light pins only when they are ready');
 sheet.stage('workers',2/3);wait(200);assert.equal(lit(),17);
 sheet.stage('workers',1);assert.equal(lit(),21);
 sheet.stage('chip');sheet.stage('loading');sheet.stage('workers',0);
 wait(1000);assert.equal(lit(),27);
 sheet.finish({ok:true});assert.equal(lit(),28);
 assert.deepEqual(seen,[...seen].sort((a,b)=>a-b));
});

test('without threaded render there is no workers stage',()=>{
 const {sheet,label,lit}=setup();
 sheet.begin({threaded:false});
 assert.equal(label('workers').hidden,true);
 sheet.stage('workers',1);assert.equal(lit(),0);
 sheet.stage('chip');assert.equal(lit(),14);
 assert.equal(label('loading').dataset.state,'done');
 assert.equal(label('chip').dataset.state,'working');
 assert.equal(label('ready').dataset.state,undefined);
});

test('a restart that is over early never opens the sheet; a longer one opens it, finishes, then closes it',()=>{
 const short=setup();
 short.sheet.begin({reason:'restart'});
 short.clock.advance(showAfterMs-50);short.sheet.finish({ok:true});short.clock.advance(giveUpMs);
 assert.equal(short.dialog.opened,0);assert.equal(short.traces[0].end,'short');

 const {clock,sheet,dialog,traces}=setup();
 sheet.begin({reason:'restart'});
 clock.advance(showAfterMs+50);assert.equal(dialog.open,true);
 sheet.finish({ok:true});assert.equal(dialog.open,true);assert.equal(dialog.dataset.ready,'true');
 clock.advance(finishMs);
 assert.equal(dialog.open,false);assert.equal(sheet.active,false);assert.equal(clock.pending,0);
 assert.deepEqual(traces,[{type:'loading-sheet',reason:'restart',shownMs:50+finishMs,end:'ready'}]);
});

test('a failed start closes the sheet at once',()=>{
 const {clock,sheet,dialog,traces}=setup();
 sheet.begin();clock.advance(1000);
 sheet.finish({ok:false});
 assert.equal(dialog.open,false);assert.equal(traces[0].end,'failed');assert.equal(clock.pending,0);
});

test('without progress it gives up, and a late stage does not open it again',()=>{
 const {clock,sheet,dialog,traces}=setup();
 sheet.begin({threaded:true});
 clock.advance(giveUpMs-1);sheet.stage('workers',0);
 clock.advance(giveUpMs-1);sheet.stage('workers',1/3);
 clock.advance(giveUpMs-1);assert.equal(dialog.open,true);
 clock.advance(1);assert.equal(dialog.open,false);
 sheet.stage('chip');sheet.finish({ok:true});clock.advance(giveUpMs);
 assert.equal(dialog.opened,1);assert.equal(dialog.open,false);
 assert.deepEqual(traces.map(entry=>entry.end),['gave-up']);
});

test('at page load it stays until both the engine and the interface are ready, in either order',()=>{
 for(const order of [['finish','interfaceReady'],['interfaceReady','finish']]){
  const {clock,sheet,dialog,traces}=setup({open:true});
  sheet.begin({reason:'page-load'});
  sheet.begin({reason:'engine-start'});
  sheet[order[0]]({ok:true});clock.advance(finishMs*2);
  assert.equal(dialog.open,true);assert.notEqual(dialog.dataset.ready,'true');
  sheet[order[1]]({ok:true});assert.equal(dialog.dataset.ready,'true');
  clock.advance(finishMs);
  assert.equal(dialog.open,false);assert.equal(dialog.opened,0);
  assert.equal(traces.length,1);assert.equal(traces[0].reason,'page-load');
 }
});

test('a second begin only says whether threaded render is on',()=>{
 const {clock,sheet,dialog,label}=setup();
 sheet.begin({threaded:false});clock.advance(showAfterMs);
 sheet.begin({threaded:true});clock.advance(showAfterMs);
 assert.equal(dialog.opened,1);assert.equal(label('workers').hidden,false);
});

test('a start that begins while the last one finishes gets its own sheet',()=>{
 const {clock,sheet,dialog,traces,lit}=setup();
 sheet.begin();clock.advance(showAfterMs);sheet.finish({ok:true});
 sheet.begin();assert.equal(lit(),0);
 clock.advance(finishMs);assert.equal(dialog.open,true);
 assert.equal(traces.length,1);
});

test('the working pin blinks',()=>{
 const {clock,sheet,dialog}=setup();
 sheet.begin();
 const seen=[0,1,2].map(()=>{clock.advance(blinkMs);return dialog.dataset.dim});
 assert.deepEqual(seen,['true','false','true']);
});

test('reduced motion: pins light only for finished work',()=>{
 const {clock,sheet,dialog,lit}=setup({reducedMotion:true});
 sheet.begin();clock.advance(blinkMs);assert.equal(dialog.dataset.dim,'false');
 clock.advance(2000);assert.equal(lit(),0);
 sheet.stage('chip');clock.advance(2000);assert.equal(lit(),14);
});

test('Esc does not close it',()=>{
 const {dialog}=setup();
 assert.equal(dialog.send('cancel'),true);
 assert.equal(dialog.send('keydown',{key:'Escape'}),true);
 assert.equal(dialog.send('keydown',{key:'Tab'}),false);
});
