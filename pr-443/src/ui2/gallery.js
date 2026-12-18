// UI v2 component gallery: `?gallery=1`. One of each U1 component over its
// own demo inputs (never the studio's), for touch, keyboard and VoiceOver checks
// on iPad. The log line shows the input/change events a real handler would see.
import {mountFader} from './fader.js?v=0.160.0+20261218T033718707Z';
import {mountSwitch} from './switch.js?v=0.160.0+20261218T033718707Z';
import {mountLedToggle,createLedIndicator} from './led-toggle.js?v=0.160.0+20261218T033718707Z';
import {mountReadout} from './readout.js?v=0.160.0+20261218T033718707Z';
import {createModule,createGroup} from './module.js?v=0.160.0+20261218T033718707Z';
import {createMeter} from './meter.js?v=0.160.0+20261218T033718707Z';

function range(doc,{id,min,max,step,value,name}){
 const input=doc.createElement('input');
 Object.assign(input,{type:'range',id,min:String(min),max:String(max),step:String(step),value:String(value)});
 input.setAttribute('aria-label',name);
 return input;
}

function select(doc,id,options,value){
 const el=doc.createElement('select');
 el.id=id;
 for(const [v,text] of options){
  const option=doc.createElement('option');
  option.value=v;option.textContent=text;
  el.append(option);
 }
 el.value=value;
 return el;
}

function checkbox(doc,id,checked){
 const el=doc.createElement('input');
 el.type='checkbox';el.id=id;el.checked=checked;
 return el;
}

const hz=v=>v>=1000?(v/1000).toFixed(v>=10000?1:2)+'k':Math.round(v)+'Hz';
const seconds=v=>v<1?Math.round(v*1000)+'ms':v.toFixed(2)+'s';
const db=v=>v<=0?'-∞':(20*Math.log10(v)).toFixed(1)+'dB';
const signed=v=>(v>0?'+':'')+v;

export function mountUi2Gallery(doc=globalThis.document){
 if(doc.getElementById('ui2Gallery'))return null;
 const root=doc.createElement('section');
 root.id='ui2Gallery';
 root.className='ss-gallery';
 root.setAttribute('aria-label','UI v2 component gallery');
 const bar=doc.createElement('div');
 bar.className='ss-gallery__bar';
 const h=doc.createElement('h2');
 h.textContent='UI v2 components';
 const close=doc.createElement('button');
 close.type='button';close.textContent='Close gallery';
 close.addEventListener('click',()=>{root.hidden=true;running=false});
 bar.append(h,close);
 const panel=doc.createElement('div');
 panel.className='ss-panel';
 const log=doc.createElement('output');
 log.className='ss-gallery__log';
 log.setAttribute('aria-live','polite');
 log.textContent='Drag a fader: one finger = normal, add a second finger = fine (¼). Double-tap resets.';
 root.append(bar,panel,log);
 const events=[];
 const note=(type,el)=>{
  events.unshift(type+' '+el.id+'='+(el.type==='checkbox'?(el.checked?'on':'off'):el.value));
  events.length=Math.min(events.length,4);
  log.textContent=events.join(' · ');
 };
 const watch=el=>{
  if(el.type==='range')el.addEventListener('input',()=>note('input',el));
  el.addEventListener('change',()=>note('change',el));
  return el;
 };
 const help=key=>{log.textContent='Help requested: '+key};

 // Faders: one per curve and engine colour, plus a step fader and a disabled one.
 const faders=createModule({title:'Faders',helpKey:'gallery-faders',onHelp:help,doc});
 const env=createGroup({title:'SID 1',engine:'sid1',doc});
 const attack=watch(range(doc,{id:'g2Attack',min:0,max:8,step:0.01,value:0.2,name:'Attack'}));
 const decay=watch(range(doc,{id:'g2Decay',min:0,max:8,step:0.01,value:0.6,name:'Decay'}));
 env.body.append(attack,decay);
 mountFader(attack,{label:'A',color:'sid1',defaultValue:0.2,format:seconds,doc});
 mountFader(decay,{label:'D',color:'sid1',defaultValue:0.6,format:seconds,doc});
 const filt=createGroup({title:'SID 2',engine:'sid2',doc});
 const cutoff=watch(range(doc,{id:'g2Cutoff',min:30,max:12000,step:1,value:1200,name:'Cutoff'}));
 filt.body.append(cutoff);
 const cutoffFader=mountFader(cutoff,{label:'Cutoff',color:'sid2',curve:'log',defaultValue:1200,format:hz,track:160,doc});
 const mix=createGroup({title:'SID 3',engine:'sid3',doc});
 const detune=watch(range(doc,{id:'g2Detune',min:-50,max:50,step:1,value:0,name:'Detune'}));
 mix.body.append(detune);
 mountFader(detune,{label:'Detune',color:'sid3',defaultValue:0,format:signed,doc});
 const glob=createGroup({title:'Global',mark:'global',doc});
 const level=watch(range(doc,{id:'g2Level',min:0,max:1,step:0.001,value:0.7,name:'Level'}));
 const note12=watch(range(doc,{id:'g2Step',min:-12,max:12,step:1,value:0,name:'Step 1 note'}));
 const off=range(doc,{id:'g2Disabled',min:0,max:100,step:1,value:40,name:'Coming soon, not available yet'});
 glob.body.append(level,note12,off);
 mountFader(level,{label:'Level',curve:'db',defaultValue:0.7,format:db,doc});
 const stepFader=mountFader(note12,{label:'Step',defaultValue:0,format:signed,doc});
 mountFader(off,{label:'Soon',doc}).setDisabled(true);
 // Horizontal (DRUMS lane heads): left to right, value text on the right.
 const laneLevel=watch(range(doc,{id:'g2LaneLevel',min:0,max:100,step:1,value:70,name:'Snare lane level'}));
 glob.body.append(laneLevel);
 mountFader(laneLevel,{orientation:'horizontal',color:'snare',defaultValue:100,track:118,doc});
 faders.body.append(env.element,filt.element,mix.element,glob.element);

 // Switches and LEDs.
 const switches=createModule({title:'Switches',helpKey:'gallery-switches',onHelp:help,doc});
 const wave=watch(select(doc,'g2Wave',[['triangle','Triangle'],['sawtooth','Sawtooth'],['square','Pulse'],['noise','Noise']],'sawtooth'));
 const ftype=watch(select(doc,'g2Filter',[['lp','Low pass'],['bp','Band pass'],['hp','High pass']],'lp'));
 switches.body.append(wave,ftype);
 mountSwitch(wave,{label:'Wave',inset:true,labels:{triangle:'TRI',sawtooth:'SAW',square:'PUL',noise:'NOI'},doc});
 mountSwitch(ftype,{label:'Type',inset:true,labels:{lp:'LP',bp:'BP',hp:'HP'},doc});
 const on=watch(checkbox(doc,'g2On',true));
 const sync=watch(checkbox(doc,'g2Sync',false));
 switches.body.append(on,sync);
 mountLedToggle(on,{label:'On',name:'Filter on',doc});
 mountLedToggle(sync,{label:'Sync',name:'LFO sync',doc});
 const gate=createLedIndicator({label:'Gate',doc});
 switches.body.append(gate.element);

 // Picker fields.
 const pickers=createModule({title:'Pickers',helpKey:'gallery-pickers',onHelp:help,doc});
 const col=doc.createElement('div');
 col.className='ss-gallery__col';
 const scale=watch(select(doc,'g2Scale',['Chromatic','Major','Natural minor','Dorian','Phrygian','Lydian',
  'Mixolydian','Locrian','Harmonic minor','Melodic minor','Major pentatonic','Minor pentatonic'].map(s=>[s.toLowerCase().replace(/ /g,'-'),s]),'major'));
 const voices=watch(select(doc,'g2Voices',[1,2,3,4,5,6].map(n=>[String(n),String(n)]),'3'));
 col.append(scale);
 const model=watch(select(doc,'g2Model',[['6581','6581'],['8580','8580']],'6581'));
 pickers.body.append(col,voices,model);
 mountReadout(scale,{label:'Scale',doc});
 mountReadout(voices,{label:'Voices',vertical:true,doc});
 mountReadout(model,{label:'Model',name:'SID model',vertical:true,doc});

 // Hatch: an effect section turned off.
 const hatch=createModule({title:'Distortion',helpKey:'gallery-hatch',onHelp:help,doc});
 const fxOn=watch(checkbox(doc,'g2FxOn',false));
 const drive=watch(range(doc,{id:'g2Drive',min:0,max:100,step:1,value:35,name:'Drive'}));
 hatch.body.append(fxOn,drive);
 mountLedToggle(fxOn,{label:'On',name:'Distortion on',doc});
 mountFader(drive,{label:'Drive',defaultValue:35,format:String,doc});
 const syncHatch=()=>hatch.setHatched(!fxOn.checked);
 fxOn.addEventListener('change',syncHatch);
 syncHatch();

 // Meters, driven by a fake signal so their colours and smoothness can be judged.
 const meters=createModule({title:'Meters',helpKey:'gallery-meters',onHelp:help,doc});
 const mcol=doc.createElement('div');
 mcol.className='ss-gallery__col';
 const master=createMeter({cells:24,channels:2,orientation:'horizontal',label:'Master level',doc});
 mcol.append(master.element);
 const sid=createMeter({cells:20,channels:2,label:'SID 1 level',doc});
 const lane=createMeter({cells:20,label:'Kick lane level',doc});
 meters.body.append(mcol,sid.element,lane.element);

 panel.append(faders.element,switches.element,pickers.element,hatch.element,meters.element);
 doc.body.append(root);

 // Demo motion: meters, the gate LED, a playing step and a moving LFO band.
 let running=true,t0=performance.now();
 const tick=now=>{
  if(!running)return;
  const t=(now-t0)/1000;
  const beat=Math.max(0,1-((t*2)%1)*1.6);
  master.set(0.55+0.35*Math.sin(t*1.3)*beat,0.5+0.4*Math.sin(t*1.1+1)*beat);
  sid.set(0.7*beat+0.1,0.6*beat+0.15);
  lane.set(beat);
  gate.setLit(beat>0.5);
  stepFader.setCurrent(Math.floor(t*2)%4===0);
  const centre=Number(cutoff.value),spread=1.8;
  cutoffFader.setBand(centre/spread,Math.min(12000,centre*spread));
  requestAnimationFrame(tick);
 };
 requestAnimationFrame(tick);
 return root;
}
