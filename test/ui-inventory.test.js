import test from 'node:test';
import assert from 'node:assert/strict';
import {directEvents,filesMentioning,groupRows,renderInventory} from '../scripts/ui-inventory.mjs';

const src=[
 {path:'src/a.js',text:"$('arpOn').addEventListener('change',f);\n$('arpOn')?.addEventListener('input',g);"},
 {path:'src/b.js',text:"document.getElementById('seqRun').addEventListener('click',run);"},
 {path:'src/c.js',text:"input.dataset.prop='pan';"},
 {path:'index.html',text:'<input id="arpOn" type="checkbox">'}
];
const tests=[
 {path:'test/x.test.js',text:"assert.ok(page.locator('#arpOn'));"},
 {path:'test/y.test.js',text:"const arpOnline=1;"}
];

const row=(over)=>({region:'voicePanel',tag:'input',type:'range',id:'',cls:'',role:'',label:'',data:{},scope:{},name:'',...over});

test('directEvents finds events bound by id, including optional chaining',()=>{
 assert.deepEqual(directEvents('arpOn',src),['change','input']);
 assert.deepEqual(directEvents('seqRun',src),['click']);
 assert.deepEqual(directEvents('missing',src),[]);
});

test('filesMentioning matches the whole id, not a prefix',()=>{
 assert.deepEqual(filesMentioning('arpOn',tests),['x.test.js']);
 assert.deepEqual(filesMentioning('arpOn',src),['a.js','index.html']);
});

test('per-SID copies form one family; different fields stay apart',()=>{
 const rows=[0,1,2].flatMap(engine=>[
  row({data:{'data-prop':'pan'},scope:{engine:String(engine)}}),
  row({data:{'data-prop':'pulse'},scope:{engine:String(engine)}})
 ]);
 const grouped=groupRows(rows);
 assert.equal(grouped.length,2);
 assert.deepEqual(grouped.map(r=>r.count),[3,3]);
 assert.deepEqual([...grouped[0].scopes.engine],['0','1','2']);
});

test('instance attributes (lane, step) do not split a family',()=>{
 const rows=['kick','snare'].flatMap(lane=>[0,1,2].map(step=>
  row({tag:'button',type:'button',cls:'drum-cell',data:{'data-lane':lane,'data-step':String(step)}})));
 assert.equal(groupRows(rows).length,1);
 assert.equal(groupRows(rows)[0].count,6);
});

test('controls without attributes group by label with numbers masked',()=>{
 const rows=[1,2,3].map(n=>row({region:'lfoPanel',label:'LFO '+n+' Depth'}));
 const grouped=groupRows(rows);
 assert.equal(grouped.length,1);
 assert.equal(grouped[0].count,3);
});

test('controls with ids are never grouped',()=>{
 const rows=[row({id:'cutoff'}),row({id:'resonance'})];
 assert.equal(groupRows(rows).length,2);
});

test('renderInventory lists regions, totals and keys',()=>{
 const rows=[
  row({id:'arpOn',region:'playPanel',type:'checkbox',label:'Enabled'}),
  ...[0,1,2].map(engine=>row({data:{'data-prop':'pan'},scope:{engine:String(engine)},min:'-100',max:'100',step:'1'}))
 ];
 const md=renderInventory(rows,{src,test:tests},{date:'2026-12-02',commit:'abc1234'});
 assert.match(md,/^# UI v2 control inventory/);
 assert.match(md,/\| \*\*Total\*\* \| 4 \| 1 \|/);
 assert.match(md,/\| #arpOn \| checkbox \| Enabled \|  \|  \| change, input \| x\.test\.js \| a\.js, index\.html \|/);
 assert.match(md,/\| \[data-prop=pan\] ×3 \| range \|  \| engine 0,1,2 \| -100–100 \|/);
 assert.match(md,/c\.js/);
});
