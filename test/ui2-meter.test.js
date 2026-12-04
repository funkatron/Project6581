import test from 'node:test';
import assert from 'node:assert/strict';
import {createFakeDocument} from './fixtures/ui2-fake-dom.mjs';
import {litCells,cellColor,createMeterLoop,createMeter,METER_COLORS,UNLIT_OPACITY} from '../src/ui2/meter.js';

test('litCells maps 0…1 to cells and clamps',()=>{
 assert.equal(litCells(0,20),0);
 assert.equal(litCells(0.5,20),10);
 assert.equal(litCells(1,24),24);
 assert.equal(litCells(2,20),20);
 assert.equal(litCells(-1,20),0);
 assert.equal(litCells(NaN,20),0);
});

test('cell colours run red (quiet) → orange → yellow → green → blue (loud)',()=>{
 for(const n of [20,24]){
  const bands=[...new Set(Array.from({length:n},(_,i)=>cellColor(i,n)))];
  assert.deepEqual(bands,METER_COLORS);
  assert.equal(cellColor(0,n),METER_COLORS[0]);
  assert.equal(cellColor(n-1,n),METER_COLORS[4]);
 }
});

test('one shared loop: many sets in a frame cause one rAF and one paint per meter',()=>{
 const frames=[];
 const loop=createMeterLoop({raf:fn=>frames.push(fn)});
 const doc=createFakeDocument();
 const a=createMeter({cells:20,channels:2,doc,loop});
 const b=createMeter({cells:20,doc,loop});
 a.set(0.5,0.25);a.set(0.6,0.3);b.set(1);
 assert.equal(frames.length,1);
 assert.equal(loop.pending,2);
 frames.shift()();
 assert.equal(a.lit(0),12);
 assert.equal(a.lit(1),6);
 assert.equal(b.lit(0),20);
 a.set(0.6,0.3);
 assert.equal(frames.length,0,'an unchanged level schedules nothing');
});

test('painting only changes cell opacity, and only for cells that changed',()=>{
 const frames=[];
 const loop=createMeterLoop({raf:fn=>frames.push(fn)});
 const doc=createFakeDocument();
 const meter=createMeter({cells:10,label:'Kick lane level',doc,loop});
 assert.equal(meter.element.getAttribute('role'),'img');
 assert.equal(meter.element.getAttribute('aria-label'),'Kick lane level');
 const cells=meter.element.children[0].children;
 const before=cells.map(c=>({...c.style.props}));
 meter.set(0.3);frames.shift()();
 assert.deepEqual(cells.map(c=>c.style.props.opacity),['1','1','1',...Array(7).fill(String(UNLIT_OPACITY))]);
 for(let i=0;i<10;i++)assert.equal(cells[i].style.props.background,before[i].background,'colours never change');
 for(const cell of cells)cell.style.props.opacity='x';
 meter.set(0.1);frames.shift()();
 assert.deepEqual(cells.map(c=>c.style.props.opacity),['x',String(UNLIT_OPACITY),String(UNLIT_OPACITY),...Array(7).fill('x')]);
});

test('stereo meters accept one level for both channels',()=>{
 const frames=[];
 const loop=createMeterLoop({raf:fn=>frames.push(fn)});
 const meter=createMeter({cells:20,channels:2,doc:createFakeDocument(),loop});
 meter.set(0.5);frames.shift()();
 assert.equal(meter.lit(0),10);
 assert.equal(meter.lit(1),10);
});
