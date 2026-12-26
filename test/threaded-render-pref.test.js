import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createThreadedRenderPref,readThreadedRender,normalizeThreadedRender,threadedRenderStatus,threadedRenderHeldUpByPage,THREADED_RENDER_KEY,THREADED_RENDER_DEFAULTS} from '../src/threaded-render-pref.js';

const storage=initial=>{const map=new Map(initial);return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),map}};

test('threaded render is off by default with 3 workers and 21 ms render-ahead',()=>{
 assert.deepEqual(readThreadedRender(storage([])),{...THREADED_RENDER_DEFAULTS});
 assert.deepEqual(createThreadedRenderPref({storage:storage([])}).state,{enabled:false,workers:3,leadBlocks:8});
});

test('the setting persists on the device and is read back after a reload',()=>{
 const store=storage([]);
 const pref=createThreadedRenderPref({storage:store});
 assert.equal(pref.set({enabled:true}),true);
 assert.deepEqual(JSON.parse(store.map.get(THREADED_RENDER_KEY)),{enabled:true,workers:3,leadBlocks:8});
 pref.set({workers:6,leadBlocks:4});
 assert.deepEqual(createThreadedRenderPref({storage:store}).state,{enabled:true,workers:6,leadBlocks:4});
});

test('subscribers get the new and previous state once per real change',()=>{
 const pref=createThreadedRenderPref({storage:storage([])});
 const seen=[];
 pref.subscribe((next,previous)=>seen.push([next.enabled,previous.enabled]));
 pref.set({enabled:true});
 assert.equal(pref.set({enabled:true}),false,'no change, no notification');
 pref.set({enabled:false});
 assert.deepEqual(seen,[[true,false],[false,true]]);
});

test('bad or unreadable saved values fall back to safe defaults',()=>{
 assert.deepEqual(normalizeThreadedRender({enabled:'yes',workers:12,leadBlocks:2}),{enabled:false,workers:3,leadBlocks:8});
 assert.deepEqual(readThreadedRender(storage([[THREADED_RENDER_KEY,'{not json']])),{enabled:false,workers:3,leadBlocks:8});
 const throwing={getItem(){throw new Error('private mode')},setItem(){throw new Error('private mode')}};
 const pref=createThreadedRenderPref({storage:throwing});
 assert.equal(pref.state.enabled,false);
 assert.equal(pref.set({enabled:true}),true,'still works for this session');
 assert.equal(pref.state.enabled,true);
});

test('status names the layout and added latency',()=>{
 assert.match(threadedRenderStatus({enabled:false}),/^Off:/);
 assert.match(threadedRenderStatus({enabled:true,workers:3,leadBlocks:8}),/^On: 3 workers × 2 chips, about 21 ms/);
 assert.match(threadedRenderStatus({enabled:true,workers:6,leadBlocks:4}),/6 workers × 1 chip, about 11 ms/);
});

test('Prefs has an off-by-default toggle whose status matches the module, and both views share the pref',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const studio=readFileSync(new URL('../src/sid-studio.js',import.meta.url),'utf8');
 assert.match(html,/<input id="threadedRenderPref" type="checkbox">/);
 const status=html.match(/<p id="threadedRenderPrefStatus"[^>]*>([^<]*)<\/p>/);
 assert.ok(status);assert.equal(status[1],threadedRenderStatus({enabled:false}));
 assert.match(studio,/threadedRenderPrefInput\?\.addEventListener\('change',\(\)=>requestThreadedRender\(\{enabled:threadedRenderPrefInput\.checked\}\)\)/);
 assert.match(studio,/outputDiagnosticThreaded\.addEventListener\('change',\(\)=>requestThreadedRender\(\{enabled:outputDiagnosticThreaded\.checked\}\)\)/);
 assert.match(studio,/if\(sidAudio\)outputDiagnosticRestart\.click\(\);/);
});

test('only Safari without isolation is told about the address with shared memory',()=>{
 const safari='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Safari/605.1.15';
 const chrome='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
 const heldUp=options=>threadedRenderHeldUpByPage({isolated:false,nativeApp:false,userAgent:safari,...options});
 assert.equal(heldUp(),true);
 assert.equal(heldUp({isolated:true}),false);
 assert.equal(heldUp({nativeApp:true}),false,'the iPad app has no address to change');
 assert.equal(heldUp({userAgent:chrome}),false);
 const on={enabled:true,workers:3,leadBlocks:8};
 assert.match(threadedRenderStatus(on,{heldUpByPage:true}),/app\.project6581\.com/);
 assert.doesNotMatch(threadedRenderStatus(on),/app\.project6581\.com/);
 assert.doesNotMatch(threadedRenderStatus({enabled:false},{heldUpByPage:true}),/app\.project6581\.com/);
});
