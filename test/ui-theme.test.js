import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {THEME_CHOICES,THEME_KEY,mountThemePref,onThemeChange,readThemeChoice,shownTheme} from '../src/ui-theme.js';

const early=readFileSync(new URL('../src/ui-theme-early.js',import.meta.url),'utf8');
const blocked={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}};
function memoryStorage(saved){
 const data=saved===undefined?{}:{[THEME_KEY]:saved};
 return {data,getItem:key=>data[key]??null,setItem:(key,value)=>{data[key]=value}};
}
/** A page on a device that is or is not dark. `device.set(dark)` is the device changing. */
function fakePage({dark=false,storage=memoryStorage()}={}){
 const heard=[];
 const device={matches:dark,addEventListener:(type,fn)=>heard.push(fn),set(value){this.matches=value;for(const fn of heard)fn()}};
 const select={value:'',listeners:[],addEventListener(type,fn){this.listeners.push(fn)},choose(value){this.value=value;for(const fn of this.listeners)fn()}};
 const meta={content:'',setAttribute(name,value){this[name]=value}};
 const doc={documentElement:{dataset:{}},querySelector:()=>meta};
 const win={localStorage:storage,matchMedia:()=>device};
 return {device,select,meta,doc,win,storage,theme:()=>doc.documentElement.dataset.uiTheme,mount:()=>mountThemePref(id=>id==='uiTheme'?select:null,{doc,win})};
}

test('the saved choice: as the device, unless light or dark was stored',()=>{
 assert.equal(readThemeChoice(memoryStorage()),'system');
 for(const choice of THEME_CHOICES)assert.equal(readThemeChoice(memoryStorage(choice)),choice);
 assert.equal(readThemeChoice(memoryStorage('purple')),'system');
 assert.equal(readThemeChoice(blocked),'system');
});

test('light and dark win over the device; system follows it',()=>{
 for(const dark of [false,true]){
  assert.equal(shownTheme('light',dark),'light');
  assert.equal(shownTheme('dark',dark),'dark');
  assert.equal(shownTheme('system',dark),dark?'dark':'light');
 }
});

test('the script before the first paint shows the theme the app then shows',()=>{
 for(const dark of [false,true])for(const storage of [memoryStorage(),...['system','light','dark','purple'].map(memoryStorage),blocked]){
  const page=fakePage({dark,storage});
  new Function('document','localStorage','matchMedia',early)(page.doc,storage,page.win.matchMedia);
  const first=page.theme();
  page.mount();
  assert.equal(page.theme(),first,JSON.stringify([dark,storage.data]));
 }
});

test('a choice shows at once, is saved, and the list shows it after a reload',()=>{
 const page=fakePage();
 page.mount();
 assert.equal(page.select.value,'system');
 page.select.choose('dark');
 assert.equal(page.theme(),'dark');
 assert.equal(page.storage.data[THEME_KEY],'dark');
 const reloaded=fakePage({storage:page.storage});
 reloaded.mount();
 assert.deepEqual([reloaded.select.value,reloaded.theme()],['dark','dark']);
});

test('the device changing changes the page only while it follows the device',()=>{
 const page=fakePage();
 page.mount();
 page.device.set(true);
 assert.equal(page.theme(),'dark');
 page.select.choose('light');
 page.device.set(false);
 page.device.set(true);
 assert.equal(page.theme(),'light');
 page.select.choose('system');
 assert.equal(page.theme(),'dark');
});

test('with storage blocked a choice still works until the page closes',()=>{
 const page=fakePage({storage:blocked});
 page.mount();
 page.select.choose('dark');
 assert.equal(page.theme(),'dark');
});

test('listeners hear a change of the shown theme, and nothing when it stays the same',()=>{
 const heard=[],page=fakePage({dark:true});
 page.mount();
 const stop=onThemeChange(theme=>heard.push(theme));
 page.select.choose('dark');
 page.select.choose('light');
 stop();
 page.select.choose('dark');
 assert.deepEqual(heard,['light']);
});
