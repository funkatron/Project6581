import test from 'node:test';
import assert from 'node:assert/strict';
import {UnisonSidController} from '../src/unison-sid-controller.js';
const sound={wave:'sawtooth',attack:.01,decay:.1,sustain:.8,release:.2,pulse:50};
const gateOns=writes=>writes.filter(([r,v])=>r%32<21&&r%32%7===4&&(v&1));
const gateOffs=writes=>writes.filter(([r,v])=>r%32<21&&r%32%7===4&&!(v&1));

test('eight unison layers sound across all three SID chips in Mono',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:8,unisonCount:8,mode:'mono',detune:30});
 const token=sid.noteOn(69,sound);
 assert.equal(gateOns(writes).length,8);
 assert.deepEqual([...new Set(gateOns(writes).map(([r])=>Math.floor(r/32)))],[0,1,2]);
 const offAt=writes.length;
 sid.noteOff(69,token);assert.equal(sid.current,null);assert.equal(gateOffs(writes.slice(offAt)).length,8);
});

test('nine voices with eight unison layers in Poly allow one sounding pitch',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:9,unisonCount:8,mode:'poly'});
 assert.equal(sid.capacity,1);
 sid.noteOn(60,sound);
 assert.equal(sid.polyNotes.size,1);
 assert.equal(gateOns(writes).length,8);
 sid.configure({unisonCount:4,voiceCount:9,mode:'poly'});
 assert.equal(sid.voiceCount,9);assert.equal(sid.unisonCount,4);assert.equal(sid.polyNotes.size,0);
});

test('layer poly with nine global unison does not hang on a three-voice chip',()=>{
 const started=performance.now();
 const sid=new UnisonSidController(()=>{},{voiceCount:9,unisonCount:9,mode:'poly'});
 const token=sid.noteOn(60,sound,{chipMask:[0],layerChip:0});
 assert.ok(Number.isInteger(token));
 assert.equal(sid.layerPoly[0].size,1);
 assert.ok(performance.now()-started<50,'noteOn should return immediately');
 sid.noteOff(60,token);
});

test('nine unison layers use every SID oscillator in Mono',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:9,unisonCount:9,mode:'mono'});
 const token=sid.noteOn(69,sound);
 assert.equal(gateOns(writes).length,9);
 assert.deepEqual([...new Set(gateOns(writes).map(([r])=>Math.floor(r/32)))],[0,1,2]);
 sid.noteOff(69,token);
});

test('six Voices and two Unison layers allow three Poly pitches',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:6,unisonCount:2,mode:'poly',detune:40});
 const owners=[60,64,67].map(n=>sid.noteOn(n,sound));
 assert.equal(sid.capacity,3);assert.equal(sid.polyNotes.size,3);
 assert.deepEqual([...sid.polyNotes.values()].map(x=>x.slots),[[0,1],[2,3],[4,5]]);
 assert.equal(gateOns(writes).length,6);
 sid.noteOff(64,owners[1]);assert.equal(sid.polyNotes.size,2);
 assert.deepEqual([...sid.polyNotes.keys()],[60,67]);
});

test('Duo steals the oldest complete stack and ignores its stale release',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:4,unisonCount:2,mode:'duo'});
 const first=sid.noteOn(60,sound);
 sid.noteOn(64,sound);
 const newer=sid.noteOn(67,sound);
 assert.deepEqual([...sid.polyNotes.keys()],[64,67]);
 assert.equal(sid.polyNotes.size,2);
 const before=writes.length;
 sid.noteOff(60,first);
 assert.equal(writes.length,before,'stolen note-off cannot silence replacement');
 sid.noteOff(67,newer);
 assert.deepEqual([...sid.polyNotes.keys()],[64]);
});

test('repeated pitches replace their ownership token without stopping a newer press',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:2,unisonCount:1,mode:'poly'});
 const old=sid.noteOn(60,sound),latest=sid.noteOn(60,sound);
 const prior=writes.length;
 sid.noteOff(60,old);
 assert.equal(writes.length,prior);
 assert.equal(sid.polyNotes.get(60).token,latest);
 sid.noteOff(60,latest);
 assert.equal(sid.polyNotes.size,0);
});

test('Legato changes pitch without resetting SID gates even on held-note fallback',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:3,unisonCount:2,mode:'legato'});
 const c=sid.noteOn(60,sound);
 assert.equal(gateOns(writes).length,2);
 const at=writes.length;
 const e=sid.noteOn(64,sound);
 assert.equal(gateOns(writes.slice(at)).length,0);
 assert.equal(gateOffs(writes.slice(at)).length,0);
 assert.ok(writes.slice(at).some(([r])=>r%32===0||r%32===7));
 const fallbackAt=writes.length;
 sid.noteOff(64,e);
 assert.equal(sid.current,60);
 assert.equal(gateOns(writes.slice(fallbackAt)).length,0);
 assert.equal(gateOffs(writes.slice(fallbackAt)).length,0);
 const offAt=writes.length;
 sid.noteOff(60,c);
 assert.equal(sid.current,null);
 assert.equal(gateOffs(writes.slice(offAt)).length,2);
});

test('Mono retriggers overlapping notes and safely returns to held pitch',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:2,unisonCount:2,mode:'mono'});
 const c=sid.noteOn(60,sound),e=sid.noteOn(64,sound);
 const at=writes.length;
 sid.noteOff(64,e);assert.equal(sid.current,60);
 assert.equal(gateOns(writes.slice(at)).length,2);
 sid.noteOff(60,c);assert.equal(sid.current,null);
});

test('Detune retunes active polyphonic stacks without restarting envelopes',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:6,unisonCount:2,mode:'poly',detune:10});
 sid.noteOn(60,sound);sid.noteOn(64,sound);
 const before=writes.length;
 sid.setLiveDetune(90);
 assert.equal(gateOns(writes.slice(before)).length,0);
 assert.equal(gateOffs(writes.slice(before)).length,0);
 assert.ok(writes.length>before);
 const next=writes.length;
 sid.setEnvelope({...sound,attack:.8,release:1.2});
 assert.equal(gateOns(writes.slice(next)).length,0);
 const envelopeSlots=new Set(writes.slice(next).filter(([r])=>[5,6,12,13,19,20].includes(r%32)).map(([r])=>r));
 assert.equal(envelopeSlots.size,8,'ADSR updates both registers for four active oscillators');
});

test('layer routing stacks the same pitch on three chips without replacing prior chips',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:6,unisonCount:2,mode:'poly',detune:0});
 const token0=sid.noteOn(60,sound,{chipMask:[0],layerChip:0});
 const token1=sid.noteOn(60,sound,{chipMask:[1],layerChip:1});
 const token2=sid.noteOn(60,sound,{chipMask:[2],layerChip:2});
 assert.equal(gateOns(writes).length,6);
 assert.deepEqual([...new Set(gateOns(writes).map(([reg])=>Math.floor(reg/32)))].sort(),[0,1,2]);
 assert.equal(sid.layerPoly[0].size,1);
 assert.equal(sid.layerPoly[1].size,1);
 assert.equal(sid.layerPoly[2].size,1);
 const offAt=writes.length;
 sid.noteOff(60,token0);sid.noteOff(60,token1);sid.noteOff(60,token2);
 assert.equal(gateOffs(writes.slice(offAt)).length,6);
});

test('layer mono keeps earlier chips sounding when later chips trigger',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:2,unisonCount:2,mode:'mono'});
 sid.noteOn(60,sound,{chipMask:[0],layerChip:0});
 const gatesAfterChip0=gateOns(writes).length;
 sid.noteOn(60,sound,{chipMask:[1],layerChip:1});
 assert.equal(gateOns(writes).length,gatesAfterChip0+2);
 assert.equal(gateOns(writes).filter(([reg])=>Math.floor(reg/32)===0).length,2);
 assert.equal(sid.current,null);
});

test('chip mask limits register writes to the routed SID',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:3,unisonCount:1,mode:'poly'});
 const token=sid.noteOn(69,sound,{chipMask:[1]});
 assert.equal(gateOns(writes).length,1);
 assert.ok(gateOns(writes).every(([reg])=>Math.floor(reg/32)===1));
 sid.noteOff(69,token);
});

test('capacity respects full stacks and changes release active voices',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:3,unisonCount:2,mode:'duo'});
 assert.equal(sid.capacity,1);
 sid.noteOn(60,sound);sid.noteOn(64,sound);
 assert.deepEqual([...sid.polyNotes.keys()],[64]);
 sid.configure({unisonCount:1,mode:'poly'});
 assert.equal(sid.capacity,3);
 assert.equal(sid.polyNotes.size,0);
 sid.noteOn(69,sound);sid.panic();
 assert.equal(sid.polyNotes.size,0);
 assert.equal(sid.held.length,0);
});

test('a drum chip is monophonic even when global mode is mono',()=>{
 const sid=new UnisonSidController(()=>{},{voiceCount:3,unisonCount:1,mode:'mono'});
 const a=sid.noteOn(36,sound,{chipMask:[3],layerChip:3});
 const b=sid.noteOn(38,sound,{chipMask:[3],layerChip:3});
 assert.ok(Number.isInteger(a));
 assert.ok(Number.isInteger(b));
 assert.equal(sid.layerPoly[3].size,1);
 assert.equal(sid.layerPoly[3].has(38),true);
 sid.noteOff(38,b);
 assert.equal(sid.layerPoly[3].size,0);
});

test('open hat on SID 6 evicts the closed hat on that chip',()=>{
 let evicted=[];
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{
  voiceCount:1,unisonCount:1,mode:'mono',onDrumNoteEvicted:note=>evicted.push(note)
 });
 sid.noteOn(36,sound,{chipMask:[3],layerChip:3});
 sid.noteOn(42,sound,{chipMask:[5],layerChip:5});
 const chGate=gateOns(writes).find(([r])=>r===164);
 assert.ok(chGate,'closed hat uses SID 6 voice 1 (register 164)');
 assert.equal(sid.layerPoly[3].size,1);
 assert.equal(sid.layerPoly[5].size,1);
 evicted.length=0;
 sid.noteOn(46,sound,{chipMask:[5],layerChip:5});
 assert.deepEqual(evicted,[42],'open hat reuses SID 6 and evicts closed hat');
 assert.equal(sid.layerPoly[3].has(36),true);
 assert.equal(sid.layerPoly[5].has(46),true);
});

test('kick, snare, and cymbals gate SID 4, 5, and 6',()=>{
 const writes=[];
 const sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:1,unisonCount:1,mode:'mono'});
 sid.noteOn(36,{...sound,wave:'triangle+noise'},{chipMask:[3],layerChip:3});
 sid.noteOn(38,{...sound,wave:'noise'},{chipMask:[4],layerChip:4});
 sid.noteOn(42,{...sound,wave:'noise'},{chipMask:[5],layerChip:5});
 const drumGateOns=gateOns(writes).map(([r])=>r);
 assert.deepEqual(drumGateOns,[100,132,164]);
 const offAt=writes.length;
 sid.panic();
 const released=gateOffs(writes.slice(offAt));
 assert.equal(released.length,3);
 assert.deepEqual(released.map(([register,value])=>[register,value]),[[100,0x90],[132,0x80],[164,0x80]],'noise drums release with their waveform; the worklet parks them after the release');
 const again=writes.length;
 sid.noteOn(38,{...sound,wave:'noise'},{chipMask:[4],layerChip:4});
 assert.equal(gateOns(writes.slice(again)).length,1);
});

// Layer (per SID): Unison counts across SID 1–3 and Voices is the total budget (Edward, 2026-12-11).
const LAYER=[0,1,2];
const layerNoteOn=(sid,note,velocity)=>LAYER.map(chip=>sid.noteOn(note,sound,{chipMask:[chip],layerChip:chip,layerGroup:LAYER,velocity}));
const gatedVoices=writes=>gateOns(writes).map(([r])=>Math.floor(r/32)*3+(r%32-4)/7);
// Last frequency word written per oscillator (registers 0/1 of each voice).
const frequencies=writes=>{
 const out=new Map();
 for(const [r,v] of writes){
  const reg=r%32;if(reg>=21||reg%7>1)continue;
  const slot=Math.floor(r/32)*3+Math.floor(reg/7);
  const word=out.get(slot)??0;
  out.set(slot,reg%7===0?(word&0xff00)|v:(word&0xff)|(v<<8));
 }
 return out;
};

test('Layer, Voices 9, Unison 3: a three-note chord gets one oscillator per SID per note, none stolen',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:9,unisonCount:3,mode:'poly',detune:24});
 assert.equal(sid.capacityForRoute(LAYER,{layer:true}),3);
 for(const note of [60,64,67])layerNoteOn(sid,note);
 const gated=gatedVoices(writes);
 assert.equal(gated.length,9,'nine gate-ons: three notes × three SIDs');
 assert.equal(new Set(gated).size,9,'nine distinct oscillators');
 // Gate bit of each oscillator's last control write: all nine still open (no note stole another).
 const lastControl=new Map();for(const [r,v] of writes)if(r%32<21&&r%32%7===4)lastControl.set(r,v);
 assert.equal([...lastControl.values()].filter(v=>v&1).length,9,'no note stole another');
 for(const chip of LAYER)assert.deepEqual([...sid.layerPoly[chip].keys()],[60,64,67]);
});

test('Layer shape: Unison 1, 6, 9 and Voices 6 set oscillators per SID and the notes that fit',()=>{
 const cases=[
  {voiceCount:9,unisonCount:1,perSid:1,notes:3},
  {voiceCount:9,unisonCount:6,perSid:2,notes:1},
  {voiceCount:9,unisonCount:9,perSid:3,notes:1},
  {voiceCount:6,unisonCount:2,perSid:1,notes:2},
  {voiceCount:4,unisonCount:1,perSid:1,notes:1},
 ];
 for(const {voiceCount,unisonCount,perSid,notes} of cases){
  const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount,unisonCount,mode:'poly'});
  const label='V'+voiceCount+' U'+unisonCount;
  assert.equal(sid.capacityForRoute(LAYER,{layer:true}),notes,label);
  layerNoteOn(sid,60);
  assert.equal(gateOns(writes).length,3*perSid,label+': oscillators for one note');
  for(const note of [64,67,71])layerNoteOn(sid,note);
  assert.equal(sid.layerPoly[0].size,notes,label+': notes held on SID 1');
 }
});

test('Layer detune spreads across the SIDs; Unison 1 plays them in tune',()=>{
 const spread=(unisonCount,detune)=>{
  const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:9,unisonCount,mode:'poly',detune});
  layerNoteOn(sid,69);
  const f=frequencies(writes);
  return [f.get(0),f.get(3),f.get(6)];
 };
 const [low,mid,high]=spread(3,50);
 assert.ok(low<mid&&mid<high,'SID 1 below, SID 3 above');
 assert.ok(Math.abs((mid/low)-(high/mid))<0.002,'symmetric spread');
 assert.ok(Math.abs(Math.log2(high/low)*1200-100)<2,'±50 cents');
 const flat=spread(1,50);
 assert.equal(new Set(flat).size,1);
});

test('Layer keeps its spread through Live Detune and releases every oscillator',()=>{
 const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:9,unisonCount:3,mode:'poly',detune:0});
 const tokens=layerNoteOn(sid,69);
 const at=writes.length;
 sid.setLiveDetune(50);
 assert.ok(writes.length>at,'Live Detune retunes the layer');
 const f=frequencies(writes);
 assert.ok(f.get(0)<f.get(3)&&f.get(3)<f.get(6));
 const offAt=writes.length;
 LAYER.forEach((chip,i)=>sid.noteOff(69,tokens[i]));
 assert.equal(gateOffs(writes.slice(offAt)).length,3);
});

test('Layer in Mono and Legato uses one oscillator per SID at Unison 3',()=>{
 for(const mode of ['mono','legato']){
  const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount:9,unisonCount:3,mode});
  layerNoteOn(sid,60);
  assert.equal(gateOns(writes).length,3,mode);
  for(const chip of LAYER)assert.deepEqual(sid.layerStacks[chip].slots,[chip*3],mode);
 }
});

test('other routes keep full Unison per note: one SID, and a per-SID layer without the group (All arp)',()=>{
 const single=[],a=new UnisonSidController((r,v)=>single.push([r,v]),{voiceCount:9,unisonCount:3,mode:'poly'});
 a.noteOn(60,sound,{chipMask:[0]});
 assert.equal(gateOns(single).length,3);
 const perSid=[],b=new UnisonSidController((r,v)=>perSid.push([r,v]),{voiceCount:9,unisonCount:3,mode:'poly'});
 for(const chip of LAYER)b.noteOn(60,sound,{chipMask:[chip],layerChip:chip});
 assert.equal(gateOns(perSid).length,9);
});

test('previewSlots names the voices that noteOn then takes, once the note before is gone',()=>{
 const slotsOf=writes=>gateOns(writes).map(([r])=>Math.floor(r/32)*3+Math.floor(r%32/7));
 const routes=[...[0,1,2].map(chip=>({chipMask:[chip]})),{chipMask:[0,1,2]},
  ...[0,1,2].flatMap(chip=>[{chipMask:[chip],layerChip:chip},{chipMask:[chip],layerChip:chip,layerGroup:[0,1,2]}])];
 let compared=0;
 for(const mode of ['mono','legato','duo','poly'])for(let voiceCount=1;voiceCount<=9;voiceCount++)
  for(const unisonCount of [1,2,3,voiceCount])for(const route of routes)for(const others of [0,1,2]){
   if(unisonCount>voiceCount||others&&(mode==='mono'||mode==='legato'))continue;
   const writes=[],sid=new UnisonSidController((r,v)=>writes.push([r,v]),{voiceCount,unisonCount,mode});
   const before=sid.noteOn(72,sound,route);
   const held=Array.from({length:others},(_,i)=>sid.noteOn(50+i,sound,route));
   const preview=sid.previewSlots(route,before);
   const label=JSON.stringify({mode,voiceCount,unisonCount,route,others});
   sid.noteOff(72,before);writes.length=0;
   sid.noteOn(74,sound,route);
   const taken=slotsOf(writes);
   if(preview.length){assert.deepEqual(preview,taken,label);compared++}
   else assert.ok(held.length>0,label+': only other notes can leave no place');
  }
 assert.ok(compared>500);
});
