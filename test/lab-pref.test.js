import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LAB_KEY,mountLabPref} from '../src/lab-pref.js';

function memoryStorage(data={}){
 return {data,getItem:key=>data[key]??null,setItem:(key,value)=>{data[key]=value}};
}
function fakePage({storage=memoryStorage(),lab=true,open=false}={}){
 const listeners=[];
 const nodes={
  tabVoice:{clicks:0,click(){this.clicks++}},
  labEnabled:{checked:false,addEventListener:(type,fn)=>listeners.push(fn),set(value){this.checked=value;for(const fn of listeners)fn()}},
  experimentalPrefs:{hidden:true}
 };
 if(lab)nodes.tabLab={hidden:true,getAttribute:name=>name==='aria-selected'?String(open):null};
 return {...nodes,storage,mount:()=>mountLabPref(id=>nodes[id]??null,{win:{localStorage:storage}})};
}

test('Lab is off until it is turned on, and stays on after a reload',()=>{
 const page=fakePage();
 page.mount();
 assert.deepEqual([page.labEnabled.checked,page.tabLab.hidden,page.experimentalPrefs.hidden],[false,true,false]);
 page.labEnabled.set(true);
 assert.equal(page.tabLab.hidden,false);
 const reloaded=fakePage({storage:page.storage});
 reloaded.mount();
 assert.deepEqual([reloaded.labEnabled.checked,reloaded.tabLab.hidden],[true,false]);
});

test('turning Lab off hides the tab, and leaves the page if it is open',()=>{
 for(const open of [false,true]){
  const page=fakePage({storage:memoryStorage({[LAB_KEY]:'on'}),open});
  page.mount();
  page.labEnabled.set(false);
  assert.equal(page.tabLab.hidden,true);
  assert.equal(page.tabVoice.clicks,open?1:0);
  assert.equal(page.storage.data[LAB_KEY],'off');
 }
});

test('with storage blocked Lab can still be turned on for the session',()=>{
 const blocked={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}};
 const page=fakePage({storage:blocked});
 page.mount();
 page.labEnabled.set(true);
 assert.equal(page.tabLab.hidden,false);
});

test('a build without Lab offers no switch for it',()=>{
 const page=fakePage({lab:false});
 assert.equal(page.mount(),null);
 assert.equal(page.experimentalPrefs.hidden,true);
});

test('the staged page has the tab hidden, so it never shows before the setting is read',()=>{
 const stage=readFileSync(new URL('../scripts/sid-lab-stage-preview.mjs',import.meta.url),'utf8');
 assert.match(stage,/<button id="tabLab"[^>]* hidden>/);
});
