import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioTraceLog,formatStudioTraceText} from '../src/studio-trace-log.js';

test('studio trace keeps newest lines and formats readable text',()=>{
 const log=createStudioTraceLog({capacity:3,now:()=>1000});
 log.add('boot');
 log.add('unison-update',{voices:9,unison:9,mode:'poly'});
 log.add('panic',{reason:'unison-config'});
 const text=formatStudioTraceText(log.snapshot(),{newestFirst:true});
 assert.match(text,/unison-update/);
 assert.match(text,/panic.*unison-config/);
 assert.match(text,/1000\.0 ms/);
});

test('playing does not push events out: notes have a ring of their own, and a snapshot is in order',()=>{
 let at=0;
 const log=createStudioTraceLog({capacity:3,noteCapacity:2,now:()=>at++});
 log.add('panic');
 for(let i=0;i<10;i++)log.add('note-on',{note:i});
 log.add('page',{tab:'fx'});
 const snapshot=log.snapshot();
 assert.deepEqual(snapshot.entries.map(entry=>entry.note??entry.type),['panic',8,9,'page']);
 assert.deepEqual([snapshot.overwritten,snapshot.overwrittenEvents],[8,0]);
 for(const type of ['a','b','c'])log.add(type);
 assert.equal(log.snapshot().overwrittenEvents,2,'events drop their own oldest');
 log.clear();
 assert.deepEqual([log.snapshot().entries.length,log.snapshot().overwritten],[0,0]);
});

test('text shows the newest lines up to a limit, and the snapshot keeps them all',()=>{
 const log=createStudioTraceLog({now:()=>0});
 for(let i=0;i<20;i++)log.add('event-'+i);
 const text=formatStudioTraceText(log.snapshot(),{newestFirst:true,maxLines:5});
 assert.ok(text.includes('event-19')&&text.includes('event-15')&&!text.includes('event-14'));
 assert.equal(log.snapshot().entries.length,20);
});
