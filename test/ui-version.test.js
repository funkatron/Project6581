import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {uiVersion,storeUiVersion,applyUiVersion,mountUiVersionPreference,ui2GalleryRequested,
 UI_VERSION_KEY,UI2_STYLESHEETS} from '../src/ui-version.js';
import {createFakeDocument,fire} from './fixtures/ui2-fake-dom.mjs';

function memoryStorage(initial={}){
 const data={...initial};
 return {data,getItem:k=>k in data?data[k]:null,setItem:(k,v)=>{data[k]=String(v)},removeItem:k=>{delete data[k]}};
}

test('uiVersion: ?ui= wins for this load, then the stored choice, then 1',()=>{
 assert.equal(uiVersion({search:'',storage:memoryStorage()}),1);
 assert.equal(uiVersion({search:'',storage:memoryStorage({[UI_VERSION_KEY]:'2'})}),2);
 assert.equal(uiVersion({search:'?ui=2',storage:memoryStorage()}),2);
 assert.equal(uiVersion({search:'?ui=1',storage:memoryStorage({[UI_VERSION_KEY]:'2'})}),1);
 assert.equal(uiVersion({search:'?ui=3',storage:memoryStorage()}),1);
 const storage=memoryStorage();
 uiVersion({search:'?ui=2',storage});
 assert.deepEqual(storage.data,{},'the query does not change the saved choice');
 const broken={getItem(){throw new Error('denied')}};
 assert.equal(uiVersion({search:'',storage:broken}),1);
});

test('storeUiVersion saves 2 and clears for 1; private mode reports failure',()=>{
 const storage=memoryStorage();
 assert.equal(storeUiVersion(2,storage),true);
 assert.equal(storage.data[UI_VERSION_KEY],'2');
 storeUiVersion(1,storage);
 assert.deepEqual(storage.data,{});
 assert.equal(storeUiVersion(2,{setItem(){throw new Error('quota')}}),false);
});

test('applyUiVersion marks the root and adds the v2 stylesheets only for v2',()=>{
 const doc=createFakeDocument();
 assert.equal(applyUiVersion(1,doc),false);
 assert.equal(doc.documentElement.dataset.ui,undefined);
 assert.equal(doc.head.children.length,0);
 assert.equal(applyUiVersion(2,doc),true);
 assert.equal(doc.documentElement.dataset.ui,'2');
 assert.deepEqual(doc.head.children.map(link=>link.href),UI2_STYLESHEETS);
 for(const href of UI2_STYLESHEETS)assert.match(href,/\?v=__BUILD_ID__$/);
});

test('Prefs checkbox reflects the saved choice and asks for a reload when it differs',()=>{
 const doc=createFakeDocument();
 const box=doc.createElement('input');box.id='uiVersion2';box.type='checkbox';
 const status=doc.createElement('p');status.id='uiVersionStatus';
 doc.body.append(box,status);
 const storage=memoryStorage();
 mountUiVersionPreference(doc.getElementById,{storage,active:1});
 assert.equal(box.checked,false);
 assert.equal(status.textContent,'Off: current interface.');
 box.checked=true;fire(box,'change');
 assert.equal(storage.data[UI_VERSION_KEY],'2');
 assert.equal(status.textContent,'Reload to apply.');
 box.checked=false;fire(box,'change');
 assert.equal(status.textContent,'Off: current interface.');
});

test('Prefs checkbox while v2 is active for this load via ?ui=2',()=>{
 const doc=createFakeDocument();
 const box=doc.createElement('input');box.id='uiVersion2';
 const status=doc.createElement('p');status.id='uiVersionStatus';
 doc.body.append(box,status);
 mountUiVersionPreference(doc.getElementById,{storage:memoryStorage(),active:2});
 assert.equal(box.checked,false);
 assert.equal(status.textContent,'Reload to apply.');
});

test('gallery flag and markup: Prefs has the checkbox; bootstrap applies the flag before starting',()=>{
 assert.equal(ui2GalleryRequested('?ui=2&gallery=1'),true);
 assert.equal(ui2GalleryRequested('?ui=2'),false);
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<input id="uiVersion2" type="checkbox"> New interface \(preview\)/);
 assert.match(html,/<p id="uiVersionStatus" class="midi-status" role="status">/);
 const boot=readFileSync(new URL('../src/studio-bootstrap.js',import.meta.url),'utf8');
 assert.ok(boot.indexOf('applyUiVersion(version)')<boot.indexOf('startSidStudio();'));
});
