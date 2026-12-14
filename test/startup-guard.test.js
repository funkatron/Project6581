import test from 'node:test';
import assert from 'node:assert/strict';
import {createElementLookup,createStartupGuard,describeStartupError,mountInOrder,offerStartupDiagnostics,partSlug,reportStartupFailures,watchUncaughtErrors} from '../src/startup-guard.js';

const traced=()=>{const lines=[];return {lines,trace:(type,details)=>lines.push({type,...details})}};

test('a part that works returns its own result and records nothing',()=>{
 const {lines,trace}=traced();
 const guard=createStartupGuard({trace});
 const ui={render(){}};
 assert.equal(guard.part('Help',()=>ui,{stub:true}),ui);
 assert.deepEqual(guard.failed(),[]);
 assert.equal(lines.length,0);
});

test('a part that throws returns its stub, and the failure is listed and traced',()=>{
 const {lines,trace}=traced();
 const guard=createStartupGuard({trace});
 const stub={openHelp(){}};
 assert.equal(guard.part('Help',()=>{throw new Error('no #helpDialog')},stub),stub);
 assert.equal(guard.part('MIDI',()=>{throw 'plain string'},null),null);
 assert.deepEqual(guard.failed().map(f=>f.part),['Help','MIDI']);
 assert.deepEqual(lines.map(line=>line.part),['Help','MIDI']);
 assert.ok(lines.every(line=>line.type===lines[0].type&&line.message));
});

test('a broken trace never turns a contained failure into a thrown one',()=>{
 const guard=createStartupGuard({trace:()=>{throw new Error('trace broke')}});
 assert.equal(guard.part('Help',()=>{throw new Error('x')},'stub'),'stub');
 assert.equal(guard.failed().length,1);
});

test('failed() returns a copy',()=>{
 const guard=createStartupGuard();
 guard.part('Help',()=>{throw new Error('x')});
 guard.failed()[0].part='changed';
 assert.equal(guard.failed()[0].part,'Help');
});

test('mountInOrder: a failing module does not stop the ones after it, and order is kept',async()=>{
 const guard=createStartupGuard();
 const ran=[];
 await mountInOrder(guard,[
  ['shell',async()=>{ran.push('shell')}],
  ['synth',async()=>{ran.push('synth');throw new Error('bad import')}],
  ['seq',()=>{ran.push('seq');throw new Error('sync throw')}],
  ['drums',async()=>{ran.push('drums')}],
 ]);
 assert.deepEqual(ran,['shell','synth','seq','drums']);
 assert.deepEqual(guard.failed().map(f=>f.part),['synth','seq']);
});

test('uncaught errors and rejections are traced',()=>{
 const {lines,trace}=traced();
 const target=new globalThis.EventTarget();
 watchUncaughtErrors(target,trace);
 const error=Object.assign(new globalThis.Event('error'),{error:new Error('boom'),filename:'x.js',lineno:3});
 target.dispatchEvent(error);
 target.dispatchEvent(Object.assign(new globalThis.Event('unhandledrejection'),{reason:new Error('lost')}));
 assert.equal(lines.length,2);
 assert.ok(lines.every(line=>line.message));
 assert.notEqual(lines[0].message,lines[1].message);
});

test('failPart makes only the named part fail, matched by its slug',()=>{
 const guard=createStartupGuard({failPart:'drum-kit-library'});
 assert.equal(guard.part('Drum kit library',()=>'real','stub'),'stub');
 assert.equal(guard.part('Help',()=>'real','stub'),'real');
 assert.deepEqual(guard.failed().map(f=>f.part),['Drum kit library']);
 assert.equal(partSlug('UI v2 shell'),'ui-v2-shell');
});

test('reportStartupFailures shows the failed parts once each, and hides when none failed',()=>{
 const element={hidden:true,textContent:''};
 reportStartupFailures(element,[{part:'Help',message:'a'},{part:'MIDI',message:'b'},{part:'Help',message:'c'}]);
 assert.equal(element.hidden,false);
 assert.equal(element.textContent.split('Help').length-1,1);
 assert.ok(element.textContent.includes('MIDI'));
 reportStartupFailures(element,[]);
 assert.equal(element.hidden,true);
 reportStartupFailures(null,[{part:'Help'}]);
});

function fakeButton(){
 const target=new globalThis.EventTarget();
 return Object.assign(target,{hidden:true,textContent:'Copy diagnostics',click(){
  return new Promise(resolve=>{this.addEventListener('click',()=>setTimeout(resolve),{once:true});this.dispatchEvent(new globalThis.Event('click'))});
 }});
}

test('Copy diagnostics: shown, and copies the report to the clipboard',async()=>{
 const button=fakeButton(),copied=[];
 const field={hidden:true,value:''};
 offerStartupDiagnostics({button,field,getReport:()=>'{"trace":1}',clipboard:{writeText:async text=>{copied.push(text)}}});
 assert.equal(button.hidden,false);
 await button.click();
 assert.deepEqual(copied,['{"trace":1}']);
 assert.equal(field.hidden,true);
});

test('Copy diagnostics: where the clipboard is refused, the report is shown selected instead',async()=>{
 const button=fakeButton();
 let selected=false;
 const field={hidden:true,value:'',focus(){},select(){selected=true}};
 offerStartupDiagnostics({button,field,getReport:()=>'report',clipboard:{writeText:async()=>{throw new Error('denied')}}});
 await button.click();
 assert.equal(field.hidden,false);
 assert.equal(field.value,'report');
 assert.ok(selected);
});

test('the element lookup remembers the last id it did not find',()=>{
 const doc={getElementById:id=>id==='here'?{id}:null};
 const $=createElementLookup(doc);
 assert.equal($.lastMissing(),null);
 assert.equal($('here').id,'here');
 assert.equal($('gone'),null);
 assert.equal($('here').id,'here');
 assert.equal($.lastMissing(),'gone');
});

test('a fatal null read names the last missing element; other errors are left as they are',()=>{
 let nullRead;
 try{null.value}catch(error){nullRead=error}
 assert.ok(describeStartupError(nullRead,'masterBpm').includes('#masterBpm'));
 assert.ok(!describeStartupError(nullRead,null).includes('#'));
 assert.ok(!describeStartupError(new RangeError('bad value'),'masterBpm').includes('#masterBpm'));
 assert.equal(describeStartupError(undefined),'unknown error');
});
