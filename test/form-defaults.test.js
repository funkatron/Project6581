import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resetControlsToMarkup} from '../src/form-defaults.js';

function select(defaults,{multiple=false,selectedIndex=-1}={}){
 const options=defaults.map((defaultSelected,index)=>({index,defaultSelected,selected:false}));
 return {tagName:'SELECT',multiple,options,selectedIndex};
}
const doc=controls=>({querySelectorAll:()=>controls});

test('a restored select goes back to its marked-up option',()=>{
 const voice=select([false,true,false],{selectedIndex:-1});
 resetControlsToMarkup(doc([voice]));
 assert.equal(voice.selectedIndex,1);
 assert.deepEqual(voice.options.map(option=>option.selected),[false,true,false]);
});

test('a select with no marked-up option falls back to its first option',()=>{
 const plain=select([false,false],{selectedIndex:1});
 resetControlsToMarkup(doc([plain]));
 assert.equal(plain.selectedIndex,0);
});

test('inputs and text areas go back to their markup values',()=>{
 const box={tagName:'INPUT',type:'checkbox',checked:true,defaultChecked:false};
 const range={tagName:'INPUT',type:'range',value:'9',defaultValue:'3'};
 const file={tagName:'INPUT',type:'file',value:'C:\\fakepath\\kit.json'};
 const text={tagName:'TEXTAREA',type:'textarea',value:'old',defaultValue:''};
 resetControlsToMarkup(doc([box,range,file,text]));
 assert.equal(box.checked,false);
 assert.equal(range.value,'3');
 assert.equal(file.value,'');
 assert.equal(text.value,'');
});

test('boot resets controls before the studio reads them',()=>{
 const boot=readFileSync(new URL('../src/studio-bootstrap.js',import.meta.url),'utf8');
 assert.ok(boot.indexOf('resetControlsToMarkup(document)')<boot.indexOf('startSidStudio();'));
 assert.ok(boot.indexOf('resetControlsToMarkup(document)')>boot.indexOf('try{'));
});
