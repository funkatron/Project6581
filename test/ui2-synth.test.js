import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFakeDocument,selectWith,recordEvents,fire} from './fixtures/ui2-fake-dom.mjs';
import {mountSwitch} from '../src/ui2/switch.js';
import {mountLedToggle} from '../src/ui2/led-toggle.js';
import {mountReadout} from '../src/ui2/readout.js';
import {WAVE_ICONS,ASSIGN_LABELS,formatSeconds,formatPercent,formatFraction,formatRate,formatCents,
 synthFaderSpecs,envelopePoints,ENVELOPE_BOX,voiceSlots,voiceSlotsLabel,FILTER_LABELS,formatHz,formatPan,
 mixFaderSpecs,filterResponsePoints,RESPONSE_BOX,scopePoints,SCOPE_BOX} from '../src/ui2/synth-logic.js';
import {defaultEngineSettings} from '../src/sid-engines.js';
import {HELP_CONTENT} from '../src/ui-help-content.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('SYNTH fader text matches the board: 5ms, 0.14s, 92%, 2.6 Hz, 24¢',()=>{
 assert.equal(formatSeconds(0.005),'5ms');
 assert.equal(formatSeconds(0.008),'8ms');
 assert.equal(formatSeconds(0.14),'0.14s');
 assert.equal(formatSeconds(0),'0ms');
 assert.equal(formatFraction(0.92),'92%');
 assert.equal(formatPercent(26),'26%');
 assert.equal(formatRate(2.6),'2.6 Hz');
 assert.equal(formatRate(1),'1 Hz');
 assert.equal(formatCents(24),'24¢');
 assert.equal(formatSeconds('x'),'—');
});

test('fader specs cover every oscillator and envelope range, with the init voice as default',()=>{
 const voice=defaultEngineSettings().voice;
 const specs=synthFaderSpecs();
 assert.deepEqual(specs.oscillator.map(s=>s.prop),['pulse','pwmDepth','pwmRate']);
 assert.deepEqual(specs.envelope.map(s=>s.prop),['attack','decay','sustain','release']);
 for(const spec of [...specs.oscillator,...specs.envelope])assert.equal(spec.defaultValue,voice[spec.prop],spec.prop);
 assert.ok(specs.oscillator.every(s=>s.pulseOnly),'PW, PWM and Rate apply to Pulse only');
 assert.ok(specs.envelope.every(s=>!s.pulseOnly));
});

test('envelope shape: starts and ends on the floor, peaks at the top, sustain sets the plateau',()=>{
 const pts=envelopePoints({attack:0.005,decay:0.14,sustain:0.92,release:0.2}).split(' ').map(p=>p.split(',').map(Number));
 assert.equal(pts.length,5);
 assert.deepEqual(pts[0],[ENVELOPE_BOX.left,ENVELOPE_BOX.bottom]);
 assert.deepEqual(pts[4],[ENVELOPE_BOX.right,ENVELOPE_BOX.bottom]);
 assert.equal(pts[1][1],ENVELOPE_BOX.top);
 assert.equal(pts[2][1],pts[3][1]);
 assert.ok(Math.abs(pts[2][1]-(39-0.92*31))<0.1);
 for(let i=1;i<pts.length;i++)assert.ok(pts[i][0]>=pts[i-1][0],'x never runs backwards');
 const slow=envelopePoints({attack:2,decay:3,sustain:0,release:4}).split(' ').map(p=>p.split(',').map(Number));
 assert.ok(slow[1][0]>pts[1][0],'longer attack, wider segment');
 assert.equal(slow[2][1],ENVELOPE_BOX.bottom,'sustain 0 sits on the floor');
 assert.ok(slow[3][0]>=slow[2][0],'the sustain hold never goes negative');
 const clamped=envelopePoints({attack:-1,decay:99,sustain:5,release:NaN});
 assert.doesNotMatch(clamped,/NaN/);
});

test('active voices: oscillators fill SID by SID, as the allocator does',()=>{
 assert.deepEqual(voiceSlots(1),[[true,false,false],[false,false,false],[false,false,false]]);
 assert.deepEqual(voiceSlots(4),[[true,true,true],[true,false,false],[false,false,false]]);
 assert.deepEqual(voiceSlots(9).flat().filter(Boolean).length,9);
 assert.deepEqual(voiceSlots(42).flat().filter(Boolean).length,9);
 assert.equal(voiceSlotsLabel(voiceSlots(4)),'Oscillators in use: SID 1 3 of 3, SID 2 1 of 3, SID 3 0 of 3');
});

test('Wave switch draws icons and keeps the option names for VoiceOver',()=>{
 const doc=createFakeDocument();
 const parent=doc.createElement('div');
 const select=selectWith(doc,['triangle','sawtooth','square','noise'],'square');
 select.options.forEach((o,i)=>{o.textContent=['Triangle','Sawtooth','Pulse','Noise'][i]});
 parent.append(select);
 const sw=mountSwitch(select,{label:'Wave',name:'SID 1 waveform',icons:WAVE_ICONS,inset:true,doc});
 assert.ok(sw.element.classList.contains('ss-switch--inset'));
 assert.deepEqual(sw.buttons.map(b=>b.getAttribute('aria-label')),['Triangle','Sawtooth','Pulse','Noise']);
 for(const b of sw.buttons){
  const icon=b.children[0];
  assert.equal(icon.getAttribute('aria-hidden'),'true');
  assert.equal(icon.children[0].getAttribute('d'),WAVE_ICONS[b.dataset.value]);
 }
 assert.equal(sw.buttons[2].getAttribute('aria-checked'),'true');
 assert.deepEqual(Object.values(ASSIGN_LABELS),['Mono','Leg','Duo','Poly']);
});

test('engine LED fires input then change, like a v1 checkbox click (the card listens on input)',()=>{
 const doc=createFakeDocument();
 const parent=doc.createElement('div');
 const box=doc.createElement('input');
 box.type='checkbox';box.checked=true;box.dataset.prop='enabled';
 parent.append(box);
 const events=[];
 for(const type of ['input','change'])box.addEventListener(type,()=>events.push(type+':'+box.checked));
 const led=mountLedToggle(box,{name:'SID 1 engine',className:'ss-synth-on',events:['input','change'],doc});
 assert.equal(led.element.className,'ss-synth-on');
 assert.equal(led.element.getAttribute('aria-label'),'SID 1 engine');
 fire(led.element,'click');
 assert.deepEqual(events,['input:false','change:false']);
 assert.equal(led.element.getAttribute('aria-pressed'),'false');
});

test('readout: short display text, full spoken name; disabled options cannot be chosen',()=>{
 const doc=createFakeDocument();
 const parent=doc.createElement('div');
 doc.body.append(parent);
 const select=selectWith(doc,['1','2','3'],'1');
 select.options[2].disabled=true;
 parent.append(select);
 const events=recordEvents(select,['change']);
 const field=mountReadout(select,{label:'Unison',name:'Unison',display:o=>'×'+o.value,doc,win:{innerHeight:1024}});
 const lcd=field.element.children.find(c=>c.classList.contains('ss-readout__lcd'));
 assert.equal(lcd.textContent,'×1');
 assert.equal(field.element.getAttribute('aria-label'),'Unison, 1');
 fire(field.element,'click');
 const items=doc.body.find(c=>c.getAttribute('role')==='listbox').children;
 assert.equal(items[2].getAttribute('aria-disabled'),'true');
 fire(items[2],'click');
 assert.equal(select.value,'1');
 assert.deepEqual(events,[]);
 fire(items[1],'click');
 assert.deepEqual(events,['change:2']);
 assert.equal(lcd.textContent,'×2');
});

test('SYNTH page adopts every U3a control, re-adopts after the cards are rebuilt, and is loaded in v2 only',()=>{
 const page=read('src/ui2/page-synth.js');
 for(const id of ['voiceAssign','detune','voiceCount','unisonCount','voiceCapacity'])assert.match(page,new RegExp("\\$\\('"+id+"'\\)"),id);
 const specs=synthFaderSpecs();
 for(const prop of ['enabled','wave'])assert.match(page,new RegExp("find\\('"+prop+"'\\)"),prop);
 assert.match(page,/for\(const spec of specs\.oscillator\)adoptFader/);
 assert.match(page,/for\(const spec of specs\.envelope\)adoptFader/);
 assert.equal(specs.oscillator.length+specs.envelope.length,7);
 assert.match(page,/select\[data-prop="model"\]/);
 assert.match(page,/addEventListener\('sid-engines-rendered',\(\)=>\{adopted=adoptAll\(\);/);
 for(const prop of ['pan'])assert.ok(mixFaderSpecs().mix.some(s=>s.prop===prop));
 assert.match(page,/select\[data-filter="mode"\]/);
 assert.match(page,/for\(const spec of mixSpecs\.filter\)adoptMixFader/);
 assert.match(page,/for\(const spec of mixSpecs\.mix\)adoptMixFader/);
 assert.match(page,/onChipLevels\(/);
 assert.match(page,/synthSidMute\.toggleMute\(chip\)/);
 assert.match(page,/synthSidMute\.toggleSolo\(chip\)/);
 assert.match(page,/synthSidMute\.subscribe\(renderMuteSolo\)/);
 assert.match(read('src/sid-engine-panels-ui.js'),/for\(const listener of chipLevelListeners\)listener\(levels,busMeterLevels\)/);
 assert.match(page,/panel\.insertBefore\(page,enginesHost\)/,'the row stays inside #voicePanel (unsaved * still works)');
 assert.match(read('src/sid-engine-panels-ui.js'),/melodic\?\.dispatchEvent\(new Event\('sid-engines-rendered'\)\)/);
 assert.match(read('src/ui-version.js'),/\.\/src\/ui2\/pages\.css\?v=__BUILD_ID__/);
 for(const key of ['voice-allocation','oscillators','envelopes','filter','mix'])assert.ok(HELP_CONTENT[key],key);
});

test('Filter and Mix text matches the board: 820 Hz, 2.2k, L44, C',()=>{
 assert.equal(formatHz(820),'820 Hz');
 assert.equal(formatHz(2200),'2.2k');
 assert.equal(formatHz(10000),'10k');
 assert.equal(formatPan(-44),'L44');
 assert.equal(formatPan(0),'C');
 assert.equal(formatPan(12),'R12');
 assert.deepEqual(FILTER_LABELS,{lowpass:'LP',bandpass:'BP',highpass:'HP'});
 const engine=defaultEngineSettings();
 const specs=mixFaderSpecs();
 assert.deepEqual(specs.filter.map(s=>[s.key,s.defaultValue,s.curve??'linear']),[['cutoff',engine.filter.cutoff,'log'],['resonance',engine.filter.resonance,'linear']]);
 assert.deepEqual(specs.mix.map(s=>[s.prop??s.key,s.defaultValue]),[['pan',engine.pan],['volume',engine.filter.volume]]);
});

test('filter response: LP falls above the cutoff, HP rises, BP peaks; resonance lifts the knee',()=>{
 const ys=points=>points.split(' ').map(p=>Number(p.split(',')[1]));
 const lp=ys(filterResponsePoints({mode:'lowpass',cutoff:820,resonance:0}));
 const hp=ys(filterResponsePoints({mode:'highpass',cutoff:820,resonance:0}));
 const bp=ys(filterResponsePoints({mode:'bandpass',cutoff:820,resonance:0}));
 assert.equal(lp.length,61);
 assert.ok(lp[0]<lp[60],'low-pass: louder (higher up) at the low end');
 assert.ok(hp[0]>hp[60],'high-pass: louder at the high end');
 const peak=bp.indexOf(Math.min(...bp));
 assert.ok(peak>0&&peak<60,'band-pass peaks inside the range');
 for(const y of [...lp,...hp,...bp])assert.ok(y>=RESPONSE_BOX.top&&y<=RESPONSE_BOX.bottom);
 const flat=Math.min(...ys(filterResponsePoints({mode:'lowpass',cutoff:820,resonance:0})));
 const res=Math.min(...ys(filterResponsePoints({mode:'lowpass',cutoff:820,resonance:100})));
 assert.ok(res<flat,'resonance raises the peak');
});

test('scope: flat at silence, full swing stays inside the box, pulse width sets the duty',()=>{
 const ys=points=>points.split(' ').map(p=>Number(p.split(',')[1]));
 assert.ok(ys(scopePoints({wave:'sawtooth',level:0})).every(y=>y===SCOPE_BOX.mid));
 for(const wave of ['triangle','sawtooth','square','noise']){
  const y=ys(scopePoints({wave,level:1}));
  assert.equal(y.length,81);
  assert.ok(y.every(v=>v>=SCOPE_BOX.mid-SCOPE_BOX.swing&&v<=SCOPE_BOX.mid+SCOPE_BOX.swing),wave);
 }
 const high=pulse=>ys(scopePoints({wave:'square',pulse,level:1})).filter(y=>y<SCOPE_BOX.mid).length;
 assert.ok(high(20)<high(80));
});

import {LFO_WAVE_ICONS,LFO_WAVE_NAMES,LFO_TARGET_GROUPS,lfoEngineTint,lfoReadoutText,showPulseTargets,modulationBand} from '../src/ui2/synth-logic.js';
import {createLfoPicker,pickerPlacement} from '../src/ui2/lfo-picker.js';
import {LFO_WAVES,LFO_TARGET_ORDER,LFO_TARGETS} from '../src/lfo-modulation.js';

test('LFO helpers: every wave has an icon and name; the picker lists every LFO target once',()=>{
 for(const wave of LFO_WAVES){assert.ok(LFO_WAVE_ICONS[wave],wave);assert.ok(LFO_WAVE_NAMES[wave],wave)}
 const listed=LFO_TARGET_GROUPS.flatMap(g=>g.targets.map(([v])=>v));
 assert.deepEqual([...listed].sort(),[...LFO_TARGET_ORDER].sort());
 assert.equal(lfoReadoutText('pwmDepth','3'),'PWM · S3');
 assert.equal(lfoReadoutText('cutoff','all'),'Cut · All');
 assert.equal(lfoEngineTint('all'),'global');
 assert.equal(lfoEngineTint('2'),'sid2');
});

test('PWM targets show only when a chosen SID is on Pulse (or one is already the target)',()=>{
 const waves=['sawtooth','triangle','square'];
 assert.equal(showPulseTargets({engines:'3',waves,target:'cutoff'}),true);
 assert.equal(showPulseTargets({engines:'2',waves,target:'cutoff'}),false);
 assert.equal(showPulseTargets({engines:'all',waves,target:'cutoff'}),true);
 assert.equal(showPulseTargets({engines:'all',waves:['noise','noise','noise'],target:'cutoff'}),false);
 assert.equal(showPulseTargets({engines:'2',waves,target:'pwmDepth'}),true);
});

test('modulation band: base ± summed depth on the matching SID, clamped, in the first LFO colour',()=>{
 const [min,max]=LFO_TARGETS.cutoff;
 const lfos=[
  {enabled:true,depth:0.1,target:'cutoff',engines:'all'},
  {enabled:true,depth:0.2,target:'cutoff',engines:'2'},
  {enabled:false,depth:1,target:'cutoff',engines:'all'},
  {enabled:true,depth:0.5,target:'pan',engines:'1'}
 ];
 const swing1=0.1*(max-min)/2;
 assert.deepEqual(modulationBand({base:5000,min,max,target:'cutoff',chip:0,lfos}),{lo:5000-swing1,hi:5000+swing1,tint:'global'});
 const b2=modulationBand({base:5000,min,max,target:'cutoff',chip:1,lfos});
 assert.ok(Math.abs((b2.hi-b2.lo)-0.3*(max-min))<1e-6,'two LFOs add up on SID 2');
 assert.deepEqual(modulationBand({base:9900,min,max,target:'cutoff',chip:2,lfos}).hi,max,'clamped');
 assert.equal(modulationBand({base:0,min:-100,max:100,target:'pan',chip:1,lfos}),null,'pan LFO is on SID 1 only');
 assert.equal(modulationBand({base:0,min:-100,max:100,target:'pan',chip:0,lfos}).tint,'sid1');
 assert.equal(modulationBand({base:12,min:0,max:100,target:'detune',chip:null,lfos:[{enabled:true,depth:0.2,target:'detune',engines:'3'}]}).lo,2);
});

test('picker placement: right of the readout, bottoms aligned; flips left and stays on screen',()=>{
 assert.deepEqual(pickerPlacement({left:100,right:194,top:600,bottom:640},{width:500,height:300},{width:1366,height:1024}),{left:210,top:340});
 assert.deepEqual(pickerPlacement({left:1000,right:1094,top:600,bottom:640},{width:500,height:300},{width:1366,height:1024}),{left:484,top:340});
 assert.deepEqual(pickerPlacement({left:100,right:194,top:10,bottom:50},{width:500,height:300},{width:1366,height:1024}).top,8);
});

test('picker: engine and target buttons write the native selects (one change each); target closes and returns focus',()=>{
 const doc=createFakeDocument();
 const host=doc.createElement('div');doc.body.append(host);
 const target=selectWith(doc,['cutoff','resonance','pulse','pwmDepth'],'cutoff');
 const engines=selectWith(doc,['all','1','2','3'],'all');
 const anchor=doc.createElement('button');host.append(target,engines,anchor);
 const tEvents=recordEvents(target,['change']),eEvents=recordEvents(engines,['change']);
 const picker=createLfoPicker({index:0,targetSelect:target,enginesSelect:engines,anchor,waves:()=>['sawtooth','sawtooth','square'],doc,win:{innerWidth:1366,innerHeight:1024}});
 picker.open();
 assert.equal(picker.isOpen,true);
 assert.equal(anchor.getAttribute('aria-expanded'),'true');
 const dialog=doc.body.find(c=>c.getAttribute('role')==='dialog');
 assert.equal(dialog.getAttribute('aria-label'),'LFO 1 target');
 const btn=text=>{const all=[];const walk=n=>{for(const c of n.children){if(c.tagName==='BUTTON')all.push(c);walk(c)}};walk(dialog);return all.find(b=>b.textContent===text)};
 const rowOf=text=>btn(text).parentNode.parentNode;
 assert.equal(rowOf('PWM depth').hidden,false,'All includes SID 3 on Pulse');
 fire(btn('SID 2'),'click');
 assert.equal(engines.value,'2');
 assert.deepEqual(eEvents,['change:2']);
 assert.equal(rowOf('PWM depth').hidden,true,'SID 2 on saw: PWM targets hidden');
 assert.equal(btn('SID 2').getAttribute('aria-pressed'),'true');
 assert.equal(picker.isOpen,true,'choosing engines keeps the picker open');
 fire(btn('Resonance'),'click');
 assert.equal(target.value,'resonance');
 assert.deepEqual(tEvents,['change:resonance']);
 assert.equal(picker.isOpen,false);
 assert.equal(doc.activeElement,anchor);
 assert.equal(anchor.getAttribute('aria-expanded'),'false');
});

test('LFOs adopt from the v1 panel and re-adopt when it re-renders (preset load, Sync)',()=>{
 const page=read('src/ui2/page-synth.js');
 for(const label of ['On','Sync','Wave','Target','Engines','Rate Hz','Rate division','Depth'])assert.match(page,new RegExp("q\\('"+label+"'\\)"),label);
 assert.match(page,/lfoHost\?\.addEventListener\('lfo-panel-rendered',adoptLfos\)/);
 assert.match(read('src/lfo-panel-ui.js'),/root\.dispatchEvent\(new Event\('lfo-panel-rendered'\)\)/);
 assert.match(page,/retire\(\$\('lfoPanel'\)\)/);
 assert.ok(HELP_CONTENT.lfos);
});

import {pitchSummary,pitchReadoutText,PITCH_SHAPE_LABELS} from '../src/ui2/pitch-sheet.js';
import {MONITOR_SCOPE_BOX,MONITOR_CELLS} from '../src/ui2/monitor.js';

test('pitch envelope sheet: shape labels match the v1 editor options; summary and readout text',()=>{
 const editor=read('src/pitch-envelope-editor.js');
 for(const [value,label] of Object.entries(PITCH_SHAPE_LABELS))assert.match(editor,new RegExp('<option value="'+value+'">'+label+'</option>'),value);
 assert.equal(pitchSummary('custom',5),'Custom · 5 pts');
 assert.equal(pitchSummary('kick',2),'Kick drop');
 assert.equal(pitchSummary(undefined,0),'Off');
 assert.deepEqual(['off','kick','tom','laser','custom','x'].map(pitchReadoutText),['Off','Kick','Tom','Laser','Custom','Off']);
});

test('U3d: the sheet adopts each card editor, P.Env opens it, cards are retired, monitor follows the keyboard',()=>{
 const page=read('src/ui2/page-synth.js');
 assert.match(page,/sheet\.adopt\(chip,card\.querySelector\('fieldset\.pitch-envelope-editor'\)\)/);
 assert.match(page,/button\.addEventListener\('click',\(\)=>sheet\.open\(chip,button\)\)/);
 assert.match(page,/createPitchSheet\(\{doc,host:page,/,'the sheet sits inside the SYNTH page, inside #voicePanel (unsaved * still works)');
 assert.match(page,/retire\(enginesHost\)/);
 assert.match(page,/mountMonitor\(\{doc,drawer:\$\('keyboardPanel'\),keyboard:\$\('keyboard'\)/);
 const sheet=read('src/ui2/pitch-sheet.js');
 for(const sel of ['[data-pitch-template]','[data-pitch-interp]','[data-pitch-end]'])assert.ok(sheet.includes("editor.querySelector('"+sel+"')"),sel);
 assert.match(sheet,/event\.key==='Escape'&&!sheet\.hidden/);
 const monitor=read('src/ui2/monitor.js');
 assert.match(monitor,/attributeFilter:\['hidden'\]/);
 assert.equal(MONITOR_CELLS,24);
 assert.equal(MONITOR_SCOPE_BOX.width,300);
 assert.match(read('src/ui2/pages.css'),/\.ss-shell-drawer\.is-collapsed\.has-monitor\{height:calc\(272 \* var\(--u\)\) !important/);
});

test('voice gates: listeners hear changes only, and can unsubscribe',async()=>{
 const {onVoiceGates,publishVoiceGates}=await import('../src/sid-engine-panels-ui.js');
 const seen=[];
 const stop=onVoiceGates(masks=>seen.push([...masks]));
 publishVoiceGates([1,0,4]);publishVoiceGates([1,0,4]);publishVoiceGates([0,0,0]);
 assert.deepEqual(seen,[[1,0,4],[0,0,0]]);
 stop();
 publishVoiceGates([7,7,7]);
 assert.equal(seen.length,2);
});
