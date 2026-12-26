import test from 'node:test';
import assert from 'node:assert/strict';
import {
 detectPitchTemplate,
 pitchEnvelopeTemplates,
 pitchEnvelopesEqual
} from '../src/pitch-envelope-editor.js';
import {pitchOffsetAt,validatePitchEnvelope} from '../src/pitch-envelope.js';

test('pitch envelope templates validate and kick matches detection',()=>{
 const templates=pitchEnvelopeTemplates();
 assert.equal(templates.off.enabled,false);
 assert.equal(templates.kick.enabled,true);
 assert.equal(templates.tom.points.length,3);
 assert.equal(detectPitchTemplate(templates.off), 'off');
 assert.equal(detectPitchTemplate(templates.kick), 'kick');
 assert.equal(detectPitchTemplate(templates.tom), 'tom');
 assert.equal(detectPitchTemplate(templates.laser), 'laser');
});

test('the kick template falls from the hit to a body below the note and never rises',()=>{
 const {kick}=pitchEnvelopeTemplates(),heard=Array.from({length:201},(_,ms)=>pitchOffsetAt(kick,ms));
 assert.ok(heard[0]>=12,'it starts well above the note');
 for(let ms=1;ms<heard.length;ms++)assert.ok(heard[ms]<=heard[ms-1]+1e-9,'at '+ms+' ms');
 assert.ok(heard.at(-1)<0);
});

test('the tom template falls onto the note that is played and never rises',()=>{
 const {tom}=pitchEnvelopeTemplates(),heard=Array.from({length:301},(_,ms)=>pitchOffsetAt(tom,ms));
 assert.ok(heard[0]>0);
 for(let ms=1;ms<heard.length;ms++)assert.ok(heard[ms]<=heard[ms-1]+1e-9,'at '+ms+' ms');
 assert.equal(heard.at(-1),0);
});

test('custom edits are not mistaken for factory templates',()=>{
 const templates=pitchEnvelopeTemplates();
 const custom=validatePitchEnvelope({
  enabled:true,interpolation:'linear',end:'hold',
  points:[{ms:0,semitones:5},{ms:90,semitones:-3}]
 });
 assert.equal(detectPitchTemplate(custom,templates),'custom');
});

test('pitchEnvelopesEqual compares normalized validation output',()=>{
 const templates=pitchEnvelopeTemplates();
 assert.ok(pitchEnvelopesEqual(templates.kick,templates.kick));
 assert.equal(pitchEnvelopesEqual(templates.kick,templates.tom),false);
});
