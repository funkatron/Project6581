// Exports: a blob: link everywhere, except in Safari on an iPad or iPhone, which lost such files. There the
// share sheet gets the file and the visible link holds the contents itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {exportJsonFile,touchSafari} from '../src/export-file.js';

const IPAD={userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Safari/605.1.15',maxTouchPoints:5};
const MAC={...IPAD,maxTouchPoints:0};
const CHROME_TOUCH={userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',maxTouchPoints:10};
const TEXT=JSON.stringify({name:'Bäss · 6581',list:Array.from({length:20000},(_,i)=>i)});
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));

function link(){
 const anchor={href:'',download:'',hidden:true,clicked:[],click(){anchor.clicked.push(anchor.href)}};
 return anchor;
}
const read=async address=>(await fetch(address)).text();

test('only Safari on a touch device, outside the iPad app, needs the other way',()=>{
 assert.equal(touchSafari({nav:IPAD,capacitor:undefined}),true);
 for(const nav of [MAC,CHROME_TOUCH,undefined])assert.equal(touchSafari({nav,capacitor:undefined}),false);
 assert.equal(touchSafari({nav:IPAD,capacitor:{isNativePlatform:()=>true}}),false);
});

test('elsewhere the link is clicked with a blob: address that stays valid until the next export',async()=>{
 const anchor=link();
 exportJsonFile({text:TEXT,filename:'bank.json',anchor,nav:MAC,capacitor:undefined});
 const first=anchor.href;
 assert.match(first,/^blob:/);
 assert.deepEqual(anchor.clicked,[first]);
 assert.equal(anchor.download,'bank.json');assert.equal(anchor.hidden,false);
 assert.equal(await read(first),TEXT);
 exportJsonFile({text:'{}',filename:'bank.json',anchor,nav:MAC,capacitor:undefined});
 await assert.rejects(read(first),'the first address is given back');
 URL.revokeObjectURL(anchor.href);
});

test('iPad: the share sheet gets the named file, and the link holds the whole file without a blob: address',async()=>{
 const anchor=link(),shared=[];
 const nav={...IPAD,canShare:data=>data.files.length===1,share:async data=>{shared.push(data.files[0])}};
 exportJsonFile({text:TEXT,filename:'bank.json',anchor,nav,capacitor:undefined});
 assert.equal(shared.length,1,'opened within the tap');
 assert.equal(shared[0].name,'bank.json');assert.equal(shared[0].type,'application/json');
 assert.equal(await shared[0].text(),TEXT);
 assert.deepEqual(anchor.clicked,[],'one way at a time');
 assert.match(anchor.href,/^data:/);assert.equal(anchor.hidden,false);assert.equal(anchor.download,'bank.json');
 assert.equal(await read(anchor.href),TEXT);
});

test('iPad: closing the share sheet says nothing more; a sheet that cannot open is reported',async()=>{
 for(const [name,messages] of [['AbortError',1],['NotAllowedError',2]]){
  const said=[];
  const nav={...IPAD,canShare:()=>true,share:async()=>{throw Object.assign(new Error('x'),{name})}};
  exportJsonFile({text:'{}',filename:'a.json',anchor:link(),say:message=>said.push(message),nav,capacitor:undefined});
  await settle();
  assert.equal(said.length,messages,name);
 }
});

test('iPad without file sharing: the link is clicked',()=>{
 for(const nav of [IPAD,{...IPAD,canShare:()=>false,share:()=>assert.fail('not shareable')}]){
  const anchor=link();
  exportJsonFile({text:'{}',filename:'a.json',anchor,nav,capacitor:undefined});
  assert.equal(anchor.clicked.length,1);assert.match(anchor.clicked[0],/^data:/);
 }
});
