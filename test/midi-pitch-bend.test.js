import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {UnisonSidController} from '../src/unison-sid-controller.js';
import {createMidiInputController} from '../src/midi-input.js';
import {parseMidiMessage} from '../src/midi-message.js';
import {pitchBendSemitones} from '../src/midi-controller-profiles.js';

const sound={wave:'sawtooth',attack:.01,decay:.1,sustain:.8,release:.2,pulse:50};
const gateOns=writes=>writes.filter(([r,v])=>r%32<21&&r%32%7===4&&(v&1));
// Last frequency written to each voice (chip*3+voice), from the lo/hi register pair.
function frequencies(writes){
 const regs=new Map();
 for(const [r,v] of writes)regs.set(r,v);
 const out={};
 for(let chip=0;chip<6;chip++)for(let voice=0;voice<3;voice++){
  const base=chip*32+voice*7;
  if(regs.has(base))out[chip*3+voice]=regs.get(base)|(regs.get(base+1)??0)<<8;
 }
 return out;
}
const sidWith=options=>{const writes=[];const sid=new UnisonSidController((r,v)=>writes.push([r,v]),options);return {sid,writes}};

test('parser reads 14-bit pitch bend and aftertouch',()=>{
 assert.deepEqual(parseMidiMessage([0xe0,0x00,0x40]),{kind:'pitch-bend',channel:1,value:8192});
 assert.deepEqual(parseMidiMessage([0xe0,0x7f,0x7f]),{kind:'pitch-bend',channel:1,value:16383});
 assert.deepEqual(parseMidiMessage([0xe0,0x00,0x00]),{kind:'pitch-bend',channel:1,value:0});
 assert.deepEqual(parseMidiMessage([0xa9,40,17]),{kind:'poly-aftertouch',channel:10,note:40,value:17});
 assert.deepEqual(parseMidiMessage([0xd0,90]),{kind:'channel-aftertouch',channel:1,value:90});
});

test('a full wheel throw is exactly ±range and centre is 0',()=>{
 assert.equal(pitchBendSemitones(0,12),-12);
 assert.equal(pitchBendSemitones(16383,12),12);
 assert.equal(pitchBendSemitones(8192,12),0);
 assert.equal(pitchBendSemitones(4096,2),-1);
});

test('bending retunes a held note to the bent pitch without retriggering it',()=>{
 const {sid,writes}=sidWith({voiceCount:3,unisonCount:1,mode:'poly'});
 sid.noteOn(60,sound,{chipMask:[0]});
 const at=writes.length;
 sid.setPitchBend(2,[0]);
 assert.equal(gateOns(writes.slice(at)).length,0,'no new gate');
 const ref=sidWith({voiceCount:3,unisonCount:1,mode:'poly'});
 ref.sid.noteOn(62,sound,{chipMask:[0]});
 assert.equal(frequencies(writes)[0],frequencies(ref.writes)[0],'60 bent +2 sounds as 62');
 sid.setPitchBend(0,[0]);
 const plain=sidWith({voiceCount:3,unisonCount:1,mode:'poly'});
 plain.sid.noteOn(60,sound,{chipMask:[0]});
 assert.equal(frequencies(writes)[0],frequencies(plain.writes)[0],'centre returns to 60');
});

test('notes started while bent start at the bent pitch',()=>{
 const {sid,writes}=sidWith({voiceCount:3,unisonCount:1,mode:'poly'});
 sid.setPitchBend(-12,[0]);
 sid.noteOn(72,sound,{chipMask:[0]});
 const ref=sidWith({voiceCount:3,unisonCount:1,mode:'poly'});
 ref.sid.noteOn(60,sound,{chipMask:[0]});
 assert.equal(frequencies(writes)[0],frequencies(ref.writes)[0]);
});

test('only SIDs in the keyboard route bend; others and drum SIDs stay put',()=>{
 const {sid,writes}=sidWith({voiceCount:9,unisonCount:1,mode:'poly'});
 sid.noteOn(60,sound,{chipMask:[0],layerChip:0});
 sid.noteOn(60,sound,{chipMask:[1],layerChip:1});
 const before=frequencies(writes);
 sid.setPitchBend(5,[0]);
 const after=frequencies(writes);
 assert.notEqual(after[0],before[0],'SID 1 bent');
 assert.equal(after[3],before[3],'SID 2 unchanged');
 sid.setPitchBend(5,[0,1,2,3,4,5]);
 assert.deepEqual(sid.chipBend,[5,5,5],'drum SIDs are never bent');
 sid.setPitchBend(5,[1]);
 assert.deepEqual(sid.chipBend,[0,5,0],'a SID that leaves the route returns to centre');
});

test('a pitch envelope or vibrato voice is retuned through the worklet, not overwritten',()=>{
 const retunes=[];
 const sid=new UnisonSidController(()=>{},{voiceCount:3,unisonCount:1,mode:'poly',onPitchRetune:(slot,note,glide)=>retunes.push([slot,note,glide])});
 sid.noteOn(60,{...sound,pitchEnvelope:{enabled:true,points:[{ms:0,semitones:0}],interpolation:'linear',end:'hold'}},{chipMask:[0]});
 sid.setPitchBend(3,[0]);
 assert.deepEqual(retunes.at(-1),[0,63,null]);
});

test('MIDI controller sends pitch bend, centres it on release-all, and ignores unmapped controls',()=>{
 const bends=[],downs=[];
 const midi=createMidiInputController({traceInput:(_n,_s,_d,run)=>run(),keyDown:n=>downs.push(n),keyUp(){},onPitchBend:(v,ch)=>bends.push([v,ch])});
 midi.onMidiMessage({data:[0xe0,0x7f,0x7f]});
 midi.onMidiMessage({data:[0xbf,115,127]});// Play button
 midi.onMidiMessage({data:[0xb0,21,64]});// knob
 midi.onMidiMessage({data:[0xa9,40,17]});// pad pressure
 assert.deepEqual(bends,[[16383,1]]);
 assert.deepEqual(downs,[]);
 midi.releaseAll();
 assert.deepEqual(bends.at(-1),[8192,null]);
 midi.releaseAll();
 assert.equal(bends.length,2,'already centred: no extra message');
});

test('studio bends the keyboard route and re-sends the wheel to a new note controller',()=>{
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(studio,/function applyPitchBend\(\)\{sidController\?\.setPitchBend\?\.\(midiPitchBend,routeMask\(performanceRouting\.keyboard\)\)\}/);
 assert.match(studio,/\$\('keyboardRoute'\)\?\.addEventListener\('change',applyPitchBend\);/);
 assert.match(studio,/sidController\.setLiveDetune\(globalDetune\);\n \/\/ A new note controller starts unbent; re-send the wheel's position\.\n applyPitchBend\(\);/);
});
