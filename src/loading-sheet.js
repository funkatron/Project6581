// The loading sheet (agents/loading-sheet-plan.md): a 6581 warming up covers the app while it
// cannot be used. Its pins count the engine's real startup stages. The markup is in index.html,
// the look in src/ui2/loading-sheet.css; this module only decides what is lit and when it goes.

export const LOADING_SHEET_TIMING=Object.freeze({showAfterMs:250,pinMs:80,blinkMs:500,finishMs:300,giveUpMs:6000});

const PIN_COUNT=28;
const PINS_PER_HEAT_STEP=7;
const STAGES=['loading','workers','chip'];

/** The last pin each stage finishes. Without threaded render there is no `workers` stage. */
export function stagePins(threaded){
 return threaded?{loading:9,workers:21,chip:PIN_COUNT}:{loading:14,chip:PIN_COUNT};
}

/**
 * The pins finished at this point of a stage, and the last pin its sweep may light.
 * `part` is the finished part of the stage, 0 to 1, or null when it reports none. Only a stage
 * without parts sweeps, and it stops one pin short of the pins it finishes.
 */
export function pinTarget(stage,part,threaded){
 const pins=stagePins(threaded),names=Object.keys(pins),index=names.indexOf(stage);
 const first=index>0?pins[names[index-1]]:0,last=pins[stage];
 if(part===null)return {lit:first,limit:last-1};
 const lit=first+Math.floor((last-first)*Math.min(1,Math.max(0,part)));
 return {lit,limit:lit};
}

/** The number's colour step, 0 (cold) to 4 (cream), from the pins lit. */
export function heatStep(lit){
 return Math.floor(Math.min(PIN_COUNT,Math.max(0,lit))/PINS_PER_HEAT_STEP);
}

/**
 * @param dialog the `#loadingSheet` dialog; already open at page load, opened as a modal otherwise
 * @returns begin({threaded,reason}), stage(name,part), finish({ok}), interfaceReady(), active
 */
export function createLoadingSheet({dialog,trace=()=>{},now=()=>performance.now(),
 setTimer=(run,ms)=>setTimeout(run,ms),clearTimer=id=>clearTimeout(id),reducedMotion=()=>false}){
 const pins=[...dialog.querySelectorAll('[data-pin]')],labels=[...dialog.querySelectorAll('[data-stage]')];
 // One wait, from begin() to its end; null when there is none.
 let run=null;

 // Chrome lets a second Esc close a modal dialog without a cancel event, so the key is stopped too.
 dialog.addEventListener('cancel',event=>event.preventDefault());
 dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.preventDefault()});

 const setState=(element,state)=>{if(state)element.dataset.state=state;else delete element.dataset.state};
 const draw=()=>{
  const {lit,stage,threaded,engineReady,finishing}=run;
  dialog.dataset.lit=String(lit);
  dialog.dataset.heat=String(heatStep(lit));
  dialog.dataset.ready=String(finishing);
  for(const pin of pins){
   const number=Number(pin.dataset.pin);
   setState(pin,number<=lit?'done':number===lit+1?'working':null);
  }
  const at=engineReady?STAGES.length:STAGES.indexOf(stage);
  for(const label of labels){
   const name=label.dataset.stage;
   if(name==='workers')label.hidden=!threaded;
   const index=name==='ready'?STAGES.length:STAGES.indexOf(name);
   setState(label,finishing||index<at?'done':index===at?'working':null);
  }
 };
 const stopTimer=name=>{
  if(run[name]===null)return;
  clearTimer(run[name]);
  run[name]=null;
 };
 const startTimer=(name,action,ms)=>{
  stopTimer(name);
  run[name]=setTimer(()=>{run[name]=null;action()},ms);
 };
 const end=result=>{
  for(const name of ['showTimer','sweepTimer','blinkTimer','giveUpTimer','finishTimer'])stopTimer(name);
  const {reason,shownAt}=run;
  run=null;
  if(dialog.open)dialog.close();
  trace('loading-sheet',{reason,shownMs:shownAt===null?0:Math.round(now()-shownAt),end:result});
 };
 const show=()=>{
  if(!dialog.open)dialog.showModal();
  run.shownAt=now();
 };
 const sweep=()=>{
  if(reducedMotion()||run.lit>=run.limit)return;
  startTimer('sweepTimer',()=>{run.lit+=1;draw();sweep()},LOADING_SHEET_TIMING.pinMs);
 };
 // A timer and not a CSS animation: that redraws on every frame, which held up the engine's own
 // start by about 200 ms in WebKit.
 const blink=()=>{
  if(reducedMotion())return;
  startTimer('blinkTimer',()=>{run.dim=!run.dim;dialog.dataset.dim=String(run.dim);blink()},LOADING_SHEET_TIMING.blinkMs);
 };
 const expectProgress=()=>startTimer('giveUpTimer',()=>end('gave-up'),LOADING_SHEET_TIMING.giveUpMs);
 const update=()=>{
  const target=pinTarget(run.stage,run.part,run.threaded);
  // Never back: a sweep, or a change of `threaded`, may have lit more than is now asked for.
  run.lit=Math.max(run.lit,target.lit);
  run.limit=target.limit;
  draw();
  sweep();
 };
 const endWhenReady=()=>{
  if(!run.engineReady||!run.interfaceReady||run.finishing)return;
  if(run.shownAt===null){end('short');return}
  run.finishing=true;
  stopTimer('giveUpTimer');
  draw();
  startTimer('finishTimer',()=>end('ready'),LOADING_SHEET_TIMING.finishMs);
 };

 return {
  /** Starts a wait. During one it only says whether threaded render is on. */
  begin({threaded=false,reason='engine-start'}={}){
   if(run?.finishing)end('ready');
   if(run){
    if(run.threaded!==threaded&&!run.engineReady){run.threaded=threaded;update()}
    return;
   }
   run={reason,threaded,stage:STAGES[0],part:null,lit:0,limit:0,shownAt:null,
    engineReady:false,interfaceReady:reason!=='page-load',finishing:false,
    dim:false,
    showTimer:null,sweepTimer:null,blinkTimer:null,giveUpTimer:null,finishTimer:null};
   dialog.classList.remove('is-boot');
   dialog.dataset.dim='false';
   if(dialog.open)show();
   else startTimer('showTimer',show,LOADING_SHEET_TIMING.showAfterMs);
   expectProgress();
   blink();
   update();
  },
  /** The engine reached a stage, or finished a part (0 to 1) of it. An earlier stage is ignored. */
  stage(name,part=null){
   if(!run||run.engineReady||!(name in stagePins(run.threaded)))return;
   if(STAGES.indexOf(name)<STAGES.indexOf(run.stage))return;
   if(name===run.stage&&part===run.part)return;
   stopTimer('sweepTimer');
   run.stage=name;run.part=part;
   expectProgress();
   update();
  },
  /** The engine start ended. A failed one closes the sheet at once: the error and Retry are under it. */
  finish({ok}){
   if(!run||run.engineReady)return;
   if(!ok){end('failed');return}
   stopTimer('sweepTimer');
   run.engineReady=true;run.lit=PIN_COUNT;
   draw();
   endWhenReady();
  },
  /** Page load only: the interface is mounted. */
  interfaceReady(){
   if(!run)return;
   run.interfaceReady=true;
   endWhenReady();
  },
  get active(){return run!==null},
 };
}
