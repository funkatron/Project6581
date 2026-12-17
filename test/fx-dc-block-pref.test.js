import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FX_ALIGN_KEY,FX_DC_BLOCK_KEY,fxAlignStatus,fxDcBlockStatus,mountFxAlignPref,mountFxDcBlockPref} from '../src/studio-preferences-ui.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function fakeDom(){
 const input={checked:false,listeners:[],addEventListener(type,fn){this.listeners.push(fn)},fire(){for(const fn of this.listeners)fn()}};
 const status={textContent:''};
 return {input,status,$:id=>({fxDcBlock:input,fxDcBlockStatus:status})[id]??null};
}
function memoryStorage(initial={}){
 const data={...initial};
 return {getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=String(v)},data};
}

test('DC blocker pref: on by default, off is remembered and reported',()=>{
 const dom=fakeDom();const storage=memoryStorage();const changes=[];
 const pref=mountFxDcBlockPref(dom.$,{storage,onChange:v=>changes.push(v)});
 assert.equal(pref.enabled,true);
 assert.equal(dom.input.checked,true);
 assert.equal(dom.status.textContent,fxDcBlockStatus(true));
 dom.input.checked=false;dom.input.fire();
 assert.equal(pref.enabled,false);
 assert.equal(storage.data[FX_DC_BLOCK_KEY],'off');
 assert.deepEqual(changes,[false]);
 const again=mountFxDcBlockPref(fakeDom().$,{storage});
 assert.equal(again.enabled,false,'kept after reload');
});

test('the studio applies the pref to the running engine and on every start',()=>{
 const studio=read('src/sid-studio.js');
 assert.match(studio,/const fxDcBlock=mountFxDcBlockPref\(\$,\{onChange:enabled=>sidAudio\?\.setDcBlock\?\.\(enabled\)\}\);/);
 assert.match(studio,/audio\.setDcBlock\?\.\(fxDcBlock\.enabled\);/);
 assert.match(read('src/create-residfp-audio.js'),/setDcBlock\(enabled\)\{bus\?\.setDcBlock\?\.\(enabled\)[;}]/);
 assert.match(read('index.html'),/<input id="fxDcBlock" type="checkbox" checked>/);
});

test('Align chains pref: off by default, on is remembered and applied to the engine',()=>{
 const input={checked:true,listeners:[],addEventListener(type,fn){this.listeners.push(fn)},fire(){for(const fn of this.listeners)fn()}};
 const status={textContent:''},$=id=>({fxAlign:input,fxAlignStatus:status})[id]??null;
 const storage=memoryStorage();const changes=[];
 const pref=mountFxAlignPref($,{storage,onChange:v=>changes.push(v)});
 assert.equal(pref.enabled,false);
 assert.equal(input.checked,false);
 assert.equal(status.textContent,fxAlignStatus(false));
 input.checked=true;input.fire();
 assert.equal(storage.data[FX_ALIGN_KEY],'on');
 assert.deepEqual(changes,[true]);
 assert.equal(mountFxAlignPref(()=>null,{storage}).enabled,true,'kept after reload');
 const studio=read('src/sid-studio.js');
 assert.match(studio,/mountFxAlignPref\(\$,\{onChange:enabled=>sidAudio\?\.setFxAlign\?\.\(enabled\)\}\)/);
 assert.match(studio,/audio\.setFxAlign\?\.\(fxAlign\.enabled\);/);
 assert.match(read('index.html'),/<input id="fxAlign" type="checkbox">/);
});
