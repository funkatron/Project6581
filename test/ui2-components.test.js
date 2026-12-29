import test from 'node:test';
import assert from 'node:assert/strict';
import {createFakeDocument,rangeInput,selectWith,recordEvents,fire} from './fixtures/ui2-fake-dom.mjs';
import {mountFader,rangeOf,DOUBLE_TAP_MS} from '../src/ui2/fader.js';
import {mountSwitch,arrowTarget} from '../src/ui2/switch.js';
import {mountLedToggle,createLedIndicator} from '../src/ui2/led-toggle.js';
import {mountReadout,openOptionList,popoverPlacement,listTarget} from '../src/ui2/readout.js';
import {createModule,createGroup,tintBackground} from '../src/ui2/module.js';

function faderSetup(options={},rangeProps={value:40}){
 const doc=createFakeDocument();
 const parent=doc.createElement('div');
 doc.body.append(parent);
 const input=rangeInput(doc,rangeProps);
 input.id='testFader';
 parent.append(input);
 let time=0;
 const fader=mountFader(input,{doc,now:()=>time,...options});
 const slot=fader.element.children.find(c=>c.classList.contains('ss-fader__slot'));
 const ticks=slot.children.find(c=>c.classList.contains('ss-fader__ticks'));
 ticks.rect={top:0,left:0,width:44,height:108,bottom:108,right:44};
 const events=recordEvents(input,['input','change']);
 const clock={advance:ms=>{time+=ms}};
 return {doc,parent,input,fader,slot,ticks,events,clock};
}

test('fader adopts the native range in place, keeping its id and parent position',()=>{
 const {parent,input,fader}=faderSetup({label:'Drive',color:'sid2'});
 assert.equal(parent.children[0],fader.element);
 assert.ok(fader.element.contains(input));
 assert.equal(input.id,'testFader');
 assert.ok(fader.element.classList.contains('ss-fader--sid2'));
 assert.ok(input.classList.contains('ss-fader__native'));
 assert.equal(fader.element.style.getPropertyValue('--pos'),'0.4000');
 assert.equal(input.getAttribute('aria-valuetext'),'40');
});

test('fader drag: input events while moving, one change on release, no jump on touch',()=>{
 const {slot,input,events,ticks}=faderSetup();
 fire(slot,'pointerdown',{pointerId:1,clientY:200});
 assert.equal(input.value,'40','touching does not move the value');
 fire(slot,'pointermove',{pointerId:1,clientY:146});
 assert.equal(input.value,'90');
 fire(slot,'pointermove',{pointerId:1,clientY:150});
 fire(slot,'pointerup',{pointerId:1,clientY:150});
 assert.deepEqual(events,['input:90','input:86','change:86']);
 assert.equal(ticks.layoutReads,1,'one layout read per gesture');
});

test('horizontal fader: right raises the value by the ticks\' width; vertical movement is ignored',()=>{
 const {slot,input,events,ticks,fader}=faderSetup({orientation:'horizontal'});
 assert.ok(fader.element.classList.contains('ss-fader--h'));
 ticks.rect={top:0,left:0,width:100,height:16,bottom:16,right:100};
 fire(slot,'pointerdown',{pointerId:1,clientX:10,clientY:5});
 fire(slot,'pointermove',{pointerId:1,clientX:60,clientY:80});
 assert.equal(input.value,'90','+50 px of a 100 px travel is +50');
 fire(slot,'pointermove',{pointerId:1,clientX:0,clientY:80});
 fire(slot,'pointerup',{pointerId:1,clientX:0});
 assert.deepEqual(events,['input:90','input:30','change:30']);
});

test('level bar: a horizontal fader whose slot is returned as the touch area',()=>{
 const {slot,input,events,ticks,fader}=faderSetup({orientation:'bar',label:'Kick',defaultValue:100});
 assert.ok(fader.element.classList.contains('ss-fader--bar'));
 assert.ok(fader.element.classList.contains('ss-fader--h'),'still a horizontal fader');
 assert.equal(fader.slot,slot);
 ticks.rect={top:0,left:0,width:200,height:44,bottom:44,right:200};
 fire(slot,'pointerdown',{pointerId:1,clientX:100,clientY:20});
 fire(slot,'pointermove',{pointerId:1,clientX:50,clientY:40});
 fire(slot,'pointerup',{pointerId:1,clientX:50});
 assert.equal(input.value,'15','-50 px of a 200 px travel is -25');
 assert.deepEqual(events,['input:15','change:15']);
});

test('fader: a tap with no movement fires nothing; a double-tap resets to the default',()=>{
 const {slot,input,events,clock}=faderSetup({defaultValue:25});
 const tap=()=>{
  fire(slot,'pointerdown',{pointerId:1,clientY:50});
  clock.advance(40);
  fire(slot,'pointerup',{pointerId:1,clientY:50});
 };
 tap();
 assert.deepEqual(events,[]);
 clock.advance(100);
 tap();
 assert.equal(input.value,'25');
 assert.deepEqual(events,['input:25','change:25']);
});

test('fader: taps too far apart do not reset, and no default means double-tap is ignored',()=>{
 const a=faderSetup({defaultValue:25});
 const tap=s=>{fire(s.slot,'pointerdown',{pointerId:1,clientY:50});s.clock.advance(40);fire(s.slot,'pointerup',{pointerId:1,clientY:50})};
 tap(a);a.clock.advance(DOUBLE_TAP_MS+50);tap(a);
 assert.equal(a.input.value,'40');
 const b=faderSetup();
 tap(b);b.clock.advance(50);tap(b);
 assert.equal(b.input.value,'40');
});

test('fader: a second finger switches to fine (¼) without jumping',()=>{
 const {slot,input}=faderSetup({},{min:0,max:100,step:0.25,value:40});
 fire(slot,'pointerdown',{pointerId:1,clientY:200});
 fire(slot,'pointermove',{pointerId:1,clientY:178.4});
 assert.equal(input.value,'60');
 fire(slot,'pointerdown',{pointerId:2,clientY:300});
 fire(slot,'pointermove',{pointerId:1,clientY:178.4});
 assert.equal(input.value,'60');
 fire(slot,'pointermove',{pointerId:1,clientY:135.2});
 assert.equal(input.value,'70');
 fire(slot,'pointermove',{pointerId:2,clientY:100});
 assert.equal(input.value,'70','the second finger does not drag');
 fire(slot,'pointerup',{pointerId:2});
 fire(slot,'pointermove',{pointerId:1,clientY:124.4});
 assert.equal(input.value,'80','back to normal speed after the second finger lifts');
});

test('fader: Shift gives fine adjust too',()=>{
 const {slot,input}=faderSetup({},{min:0,max:100,step:0.25,value:0});
 fire(slot,'pointerdown',{pointerId:1,clientY:200,shiftKey:true});
 fire(slot,'pointermove',{pointerId:1,clientY:91.6,shiftKey:true});
 assert.equal(input.value,'25');
});

test('fader follows keyboard and ui-control writes; disabled ignores touch',()=>{
 const {slot,input,fader}=faderSetup({format:v=>v+'%'});
 input.value='55';
 fire(input,'change');
 assert.equal(fader.element.style.getPropertyValue('--pos'),'0.5500');
 assert.equal(input.getAttribute('aria-valuetext'),'55%');
 fader.setDisabled(true);
 assert.ok(fader.element.hasAttribute('inert'));
 fire(slot,'pointerdown',{pointerId:1,clientY:200});
 fire(slot,'pointermove',{pointerId:1,clientY:100});
 assert.equal(input.value,'55');
});

test('fader LFO band and current-step mark',()=>{
 const {fader}=faderSetup();
 const band=fader.element.find(c=>c.classList.contains('ss-fader__band'));
 assert.equal(band.hidden,true);
 fader.setBand(70,30);
 assert.equal(band.hidden,false);
 assert.equal(fader.element.style.getPropertyValue('--band-lo'),'0.3000');
 assert.equal(fader.element.style.getPropertyValue('--band-hi'),'0.7000');
 fader.setBand(null,null);
 assert.equal(band.hidden,true);
 fader.setCurrent(true);
 assert.ok(fader.element.classList.contains('is-current'));
});

test('rangeOf reads native defaults and step="any"',()=>{
 const doc=createFakeDocument();
 const input=doc.createElement('input');
 assert.deepEqual(rangeOf(input),{min:0,max:100,step:1,curve:'linear'});
 input.step='any';
 assert.equal(rangeOf(input).step,0);
});

test('switch: radiogroup over the select; a click writes the select and fires change once',()=>{
 const doc=createFakeDocument();
 const parent=doc.createElement('div');
 const select=selectWith(doc,['tri','saw','pul'],'saw');
 select.id='wave';
 parent.append(select);
 const events=recordEvents(select,['change']);
 const sw=mountSwitch(select,{label:'Wave',doc});
 assert.equal(parent.children[0],sw.element);
 assert.equal(select.getAttribute('aria-hidden'),'true');
 assert.deepEqual(sw.buttons.map(b=>b.getAttribute('aria-checked')),['false','true','false']);
 assert.deepEqual(sw.buttons.map(b=>b.tabIndex),[-1,0,-1]);
 fire(sw.buttons[2],'click');
 assert.equal(select.value,'pul');
 assert.deepEqual(events,['change:pul']);
 fire(sw.buttons[2],'keydown',{key:'ArrowDown'});
 assert.equal(select.value,'tri');
 assert.equal(doc.activeElement,sw.buttons[0]);
 select.value='saw';
 fire(select,'change');
 assert.equal(sw.buttons[1].getAttribute('aria-checked'),'true');
});

test('arrowTarget wraps and handles Home/End',()=>{
 assert.equal(arrowTarget('ArrowDown',2,3),0);
 assert.equal(arrowTarget('ArrowUp',0,3),2);
 assert.equal(arrowTarget('End',0,4),3);
 assert.equal(arrowTarget('a',0,4),-1);
});

test('LED toggle: aria-pressed mirrors the checkbox and a click fires its change',()=>{
 const doc=createFakeDocument();
 const parent=doc.createElement('div');
 const box=doc.createElement('input');
 box.type='checkbox';box.id='sync';
 parent.append(box);
 const events=[];
 box.addEventListener('change',()=>events.push(box.checked));
 const led=mountLedToggle(box,{label:'Sync',doc});
 assert.equal(led.element.getAttribute('aria-pressed'),'false');
 fire(led.element,'click');
 assert.equal(box.checked,true);
 assert.deepEqual(events,[true]);
 assert.equal(led.element.getAttribute('aria-pressed'),'true');
 assert.equal(parent.children.indexOf(led.element)+1,parent.children.indexOf(box));
 const indicator=createLedIndicator({label:'Kick lane',onText:'audible',offText:'muted',doc});
 assert.equal(indicator.element.getAttribute('aria-label'),'Kick lane, muted');
 indicator.setLit(true);
 assert.equal(indicator.element.getAttribute('aria-label'),'Kick lane, audible');
});

test('readout: opens a listbox, a choice writes the select, closes and returns focus',()=>{
 const doc=createFakeDocument();
 const parent=doc.createElement('div');
 doc.body.append(parent);
 const select=selectWith(doc,['major','minor','dorian'],'major');
 parent.append(select);
 const events=recordEvents(select,['change']);
 const field=mountReadout(select,{label:'Scale',doc,win:{innerHeight:1024}});
 assert.equal(field.element.getAttribute('aria-label'),'Scale, MAJOR');
 fire(field.element,'click');
 assert.equal(field.isOpen,true);
 assert.equal(field.element.getAttribute('aria-expanded'),'true');
 const list=doc.body.find(c=>c.getAttribute('role')==='listbox');
 const items=list.children;
 assert.equal(doc.activeElement,items[0]);
 fire(items[0],'keydown',{key:'ArrowDown'});
 assert.equal(doc.activeElement,items[1]);
 fire(items[2],'click');
 assert.equal(select.value,'dorian');
 assert.deepEqual(events,['change:dorian']);
 assert.equal(field.isOpen,false);
 assert.equal(doc.activeElement,field.element);
 assert.equal(field.element.getAttribute('aria-label'),'Scale, DORIAN');
});

test('readout: Esc and an outside tap close without choosing',()=>{
 const doc=createFakeDocument();
 const select=selectWith(doc,['a','b'],'a');
 doc.body.append(select);
 const field=mountReadout(select,{label:'X',doc,win:{innerHeight:1024}});
 field.open();
 const list=doc.body.find(c=>c.getAttribute('role')==='listbox');
 fire(list.children[1],'keydown',{key:'Escape'});
 assert.equal(field.isOpen,false);
 assert.equal(select.value,'a');
 field.open();
 const outside=doc.createElement('div');
 doc.body.append(outside);
 const event=new Event('pointerdown');
 Object.defineProperty(event,'target',{value:outside});
 doc.dispatchEvent(event);
 assert.equal(field.isOpen,false);
});

test('option list: a control without a select opens one under any element; a disabled row is not chosen',()=>{
 const doc=createFakeDocument(),anchor=doc.createElement('button'),field=doc.createElement('span'),log=[];
 field.rect={top:10,left:200,bottom:42,right:350,width:150,height:32};
 doc.body.append(field);field.append(anchor);
 const open=()=>openOptionList({anchor,field,name:'Slot 2',options:[{label:'Phaser'},{label:'Delay 2'},{label:'EQ',disabled:true}],selected:1,
  onChoose:index=>log.push(index),onClose:()=>log.push('closed'),doc,win:{innerHeight:1024}});
 let list=open();
 const items=list.element.children;
 assert.equal(doc.activeElement,items[1],'the focus starts on the selected row');
 assert.equal(list.element.style.left,'200px');
 assert.equal(anchor.getAttribute('aria-expanded'),'true');
 fire(items[2],'click');
 assert.deepEqual(log,[],'a disabled row does nothing');
 fire(items[0],'click');
 assert.deepEqual(log,[0,'closed']);
 assert.equal(doc.activeElement,anchor);
 assert.equal(anchor.getAttribute('aria-expanded'),'false');
 list.close();
 assert.deepEqual(log,[0,'closed'],'it closes once');
 list=open();
 list.close({focus:false});
 assert.notEqual(doc.activeElement,anchor);
});

function groupedSelect(doc){
 const select=doc.createElement('select');
 const current=doc.createElement('option');
 current.value='__current';current.textContent='Mine *';current.disabled=true;
 select.append(current);
 for(const [label,values] of [['Factory kits',['f1','f2']],['My kits',['u1','u2']]]){
  const group=doc.createElement('optgroup');
  group.label=label;
  for(const v of values){
   const option=doc.createElement('option');
   option.value=v;option.textContent=v.toUpperCase();
   group.append(option);
  }
  select.append(group);
 }
 select.value='__current';
 return select;
}

test('readout: optgroup labels show as headers that the keys skip; choosing a grouped option sets the select',()=>{
 const doc=createFakeDocument();
 const select=groupedSelect(doc);
 doc.body.append(select);
 const events=recordEvents(select,['change']);
 const field=mountReadout(select,{label:'Kit',doc,win:{innerHeight:1024}});
 field.open();
 const list=doc.body.find(c=>c.getAttribute('role')==='listbox');
 const options=list.children.filter(c=>c.getAttribute('role')==='option');
 const headers=list.children.filter(c=>c.classList.contains('ss-popover__group'));
 assert.equal(options.length,select.options.length);
 assert.equal(headers.length,2);
 assert.ok(headers.every(h=>h.getAttribute('role')==='presentation'));
 assert.ok(list.children.indexOf(headers[1])<list.children.indexOf(options[3]),'My kits header before its first kit');
 assert.equal(doc.activeElement,options[0]);
 fire(options[2],'keydown',{key:'ArrowDown'});
 assert.equal(doc.activeElement,options[3],'ArrowDown goes from the last factory kit to the first user kit');
 fire(options[3],'keydown',{key:'Enter'});
 assert.equal(select.value,'u1');
 assert.equal(events.length,1);
});

test('readout: a select without optgroups has no group headers',()=>{
 const doc=createFakeDocument();
 const select=selectWith(doc,['a','b'],'a');
 doc.body.append(select);
 const field=mountReadout(select,{label:'X',doc,win:{innerHeight:1024}});
 field.open();
 const list=doc.body.find(c=>c.getAttribute('role')==='listbox');
 assert.equal(list.children.length,2);
 assert.ok(list.children.every(c=>c.getAttribute('role')==='option'));
});

test('popoverPlacement flips above when there is no room below; listTarget clamps',()=>{
 assert.deepEqual(popoverPlacement({left:10,top:100,bottom:144},{height:200,viewportHeight:1024}),{left:10,top:148,above:false,maxHeight:null});
 assert.deepEqual(popoverPlacement({left:10,top:900,bottom:944},{height:200,viewportHeight:1024}),{left:10,top:696,above:true,maxHeight:null});
 // Too tall for either side: the roomier side, scrolled, never past the viewport bottom.
 const low=popoverPlacement({left:10,top:700,bottom:744},{height:900,viewportHeight:1024});
 assert.equal(low.above,true);
 assert.ok(low.top>=0&&low.top+low.maxHeight<=700);
 const high=popoverPlacement({left:10,top:200,bottom:244},{height:900,viewportHeight:1024});
 assert.equal(high.above,false);
 assert.ok(high.top+high.maxHeight<=1024);
 assert.equal(listTarget('ArrowDown',2,3),2);
 assert.equal(listTarget('ArrowUp',0,3),0);
});

test('module: header with a help button, hatching on the body only; groups get tints',()=>{
 const doc=createFakeDocument();
 const keys=[];
 const mod=createModule({title:'Delay',helpKey:'fx-delay',onHelp:key=>keys.push(key),doc});
 const help=mod.head.find(c=>c.classList.contains('ss-module__help'));
 assert.equal(help.getAttribute('aria-label'),'Help: Delay');
 fire(help,'click');
 assert.deepEqual(keys,['fx-delay']);
 mod.setHatched(true);
 assert.ok(mod.body.classList.contains('is-hatched'));
 assert.ok(!mod.head.classList.contains('is-hatched'));
 assert.equal(createModule({title:'No help',doc}).head.children.length,1);
 const group=createGroup({title:'SID 2',engine:'sid2',doc});
 assert.equal(group.element.style.getPropertyValue('background'),'color-mix(in srgb, var(--sid2) 18%, transparent)');
 assert.ok(group.element.children[0].classList.contains('ss-group__h--sid2'));
 assert.equal(tintBackground('kick',{lane:true}),'color-mix(in srgb, var(--drum-kick) 22%, transparent)');
 assert.equal(tintBackground('lfo1'),'');
});
