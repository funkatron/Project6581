import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PAGE_LABELS,scaleAbbrev,keyReadout,designScale,portraitNote,engineAlert,buildVersion} from '../src/ui2/shell-logic.js';
import {orderedPresetKeys,stepPresetKey,onPresetState} from '../src/preset-library-ui.js';
import {onMasterLevel,publishMasterLevel} from '../src/master-loudness-meter-ui.js';
import {HELP_CONTENT} from '../src/ui-help-content.js';
import {METER_COLORS} from '../src/ui2/meter.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('page switch keeps the v1 tab ids and uses the design labels',()=>{
 assert.deepEqual(PAGE_LABELS,{tabVoice:'Synth',tabPlay:'Seq',tabDrum:'Drums',tabFx:'FX'});
 const html=read('index.html');
 for(const id of Object.keys(PAGE_LABELS))assert.match(html,new RegExp('id="'+id+'" type="button" role="tab"'));
});

test('KEY readout abbreviates scale names and speaks the full state',()=>{
 assert.equal(scaleAbbrev('Chromatic'),'Chrom');
 assert.equal(scaleAbbrev('Major'),'Major');
 assert.equal(scaleAbbrev('Natural minor'),'Nat min');
 assert.equal(scaleAbbrev('Major pentatonic'),'Maj pen');
 assert.deepEqual(keyReadout({keyName:'C♯',scaleName:'Harmonic minor',lock:true}),
  {key:'C♯',scale:'Har min',label:'Key and scale: C♯ harmonic minor, scale lock on'});
});

test('portrait note: none in landscape; dismissible at scale ≥ 0.75, persistent below',()=>{
 assert.equal(designScale(1366,1024),1);
 assert.ok(Math.abs(designScale(1024,1366)-0.75)<0.001);
 assert.equal(designScale(4000,4000),1.4);
 assert.deepEqual(portraitNote({width:1366,height:1024}),{show:false,dismissible:false});
 assert.deepEqual(portraitNote({width:1024,height:1366}),{show:true,dismissible:true});
 assert.deepEqual(portraitNote({width:1024,height:1366,dismissed:true}),{show:false,dismissible:true});
 assert.deepEqual(portraitNote({width:744,height:1133,dismissed:true}),{show:true,dismissible:false},'iPad mini keeps the note');
});

test('Prefs alert: retry needed or a failed engine',()=>{
 assert.equal(engineAlert({ledState:'on',retryVisible:false}),false);
 assert.equal(engineAlert({ledState:'loading',retryVisible:false,statusText:'Loading…'}),false);
 assert.equal(engineAlert({ledState:'on',retryVisible:false,partsFailed:true}),true,'a part that did not start lights Prefs');
 assert.equal(engineAlert({ledState:'off',retryVisible:true}),true);
 assert.equal(engineAlert({ledState:'off',retryVisible:false,statusText:'SID failed to start: x'}),true);
});

test('preset ▲ ▼ step through the library order and wrap',()=>{
 const factory=[{id:'a',category:'Bass'},{id:'b',category:'Lead'}];
 const user=[{id:'u1'},{id:'u2'}];
 const order=orderedPresetKeys(factory,user,['Lead','Bass']);
 assert.deepEqual(order.map(k=>k.kind+':'+k.id),['factory:b','factory:a','user:u1','user:u2']);
 assert.deepEqual(stepPresetKey(order,null,1),order[0]);
 assert.deepEqual(stepPresetKey(order,null,-1),order[3]);
 assert.deepEqual(stepPresetKey(order,{kind:'factory',id:'a'},1),order[2]);
 assert.deepEqual(stepPresetKey(order,{kind:'user',id:'u2'},1),order[0]);
 assert.deepEqual(stepPresetKey(order,{kind:'factory',id:'b'},-1),order[3]);
 assert.equal(stepPresetKey([],null,1),null);
 assert.equal(typeof onPresetState(()=>{}),'function');
});

test('master level subscribers receive each normalised peak, and can unsubscribe',()=>{
 const seen=[];
 const off=onMasterLevel(level=>seen.push(level));
 publishMasterLevel(0.5);publishMasterLevel(7);publishMasterLevel(-1);
 off();
 publishMasterLevel(0.25);
 assert.deepEqual(seen,[0.5,1,0]);
});

test('shell is UI only: it never imports audio, engine or transport modules',()=>{
 const shell=read('src/ui2/shell.js');
 const imports=[...shell.matchAll(/from '([^']+)'/g)].map(m=>m[1].split('?')[0]);
 for(const path of imports)assert.doesNotMatch(path,/audio|worklet|sid-studio|engine|transport|sequencer|residfp/,path);
});

// The application's name, one word (Edward, 2026-12-31).
const APP_NAME='Project6581';

test('the page is titled with the application\'s name alone',()=>{
 assert.equal(read('index.html').match(/<title>([^<]*)<\/title>/)[1],APP_NAME);
});

test('the Help button has an overview entry; meters use the design system colours',()=>{
 assert.equal(HELP_CONTENT.studio.title,APP_NAME);
 assert.ok(HELP_CONTENT.studio.bullets.length>=4);
 assert.deepEqual(METER_COLORS,['#d8262e','#ef7d22','#f6c623','#3ea44a','#2a6fb8']);
});

test('index.html: preset ▲ ▼ exist hidden for v1',()=>{
 const html=read('index.html');
 assert.match(html,/<button id="presetPrev" type="button" aria-label="Previous preset" hidden><\/button>/);
 assert.match(html,/<button id="presetNext" type="button" aria-label="Next preset" hidden><\/button>/);
});

test('the top bar and Prefs title show the app version from the build footer',()=>{
 assert.equal(buildVersion('Project6581 v0.58.1 · Built 2026-12-04T01:00:00Z (UTC)'),'0.58.1');
 assert.equal(buildVersion('Project6581 v1.2.3-rc.1 · Built x'),'1.2.3-rc.1');
 assert.equal(buildVersion('Project6581 v__BUILD_VERSION__ · Built __BUILD_TIMESTAMP__ (UTC)'),'dev');
 assert.equal(buildVersion(''),null);
 const shell=read('src/ui2/shell.js');
 assert.match(shell,/const version=buildVersion\(\$\('buildInfo'\)\?\.textContent\);/);
 assert.match(shell,/tag\.id='ui2Version';/);
 assert.match(read('index.html'),/<p id="buildInfo">Project6581 v__BUILD_VERSION__/);
});

test('Prefs follows the design system under ?ui=2: panel sheet, module headers, LED switches',()=>{
 const css=read('src/ui2/shell.css');
 assert.match(css,/(?:^|[},\n])#preferencesDialog\{[^}]*background:var\(--panel\);color:var\(--ink\)/);
 assert.match(css,/(?:^|[},\n])#preferencesDialog h3\{[^}]*background:var\(--block\);color:var\(--block-ink\)/);
 assert.match(css,/#preferencesDialog input\[type=checkbox\]:checked::before\{background:var\(--led-on\)/);
});

test('top bar: rare buttons live in the Studio menu; the patch name never reaches the page tabs',()=>{
 const shell=read('src/ui2/shell.js'),css=read('src/ui2/shell.css');
 assert.match(shell,/left\.append\(menuBtn,save,patch,prev,next\);/,'bar: menu, Save, patch, ▲ ▼');
 assert.match(shell,/menu\.append\(prefs,help,\.\.\.\(mapToggle\?\[mapToggle\]:\[\]\)\);/,'menu: Preferences, Help, MIDI map');
 // Diagnostics is the last row, after Full screen and above the version.
 assert.ok(shell.indexOf('menu.append(diagnostics)')>shell.indexOf('menu.append(fullscreen)'));
 assert.ok(shell.indexOf('menu.append(diagnostics)')<shell.indexOf('menu.append(tag)'));
 // The website row is a real link that leaves the studio running, between Full screen and Diagnostics.
 assert.ok(shell.indexOf('menu.append(website)')>shell.indexOf('menu.append(fullscreen)'));
 assert.ok(shell.indexOf('menu.append(website)')<shell.indexOf('menu.append(diagnostics)'));
 assert.match(shell,/const WEBSITE_URL='https:\/\/project6581\.com\/';/);
 assert.match(shell,/website\.href=WEBSITE_URL;website\.target='_blank';website\.rel='noopener';/);
 // Diagnostics is a Studio menu row, no longer a link at the foot of Prefs.
 assert.match(shell,/const diagnostics=\$\('diagnosticsOpen'\);/);
 assert.doesNotMatch(shell,/\$\('diagnosticsOpen'\)\?\.addEventListener\('click',\(\)=>prefsDialog\.close\(\)\)/);
 assert.match(shell,/menu\.append\(fullscreen\);/);
 assert.match(shell,/menuBtn\.classList\.toggle\('is-alert',alert\);/,'the menu button carries the Prefs alert');
 assert.match(css,/\.ss-shell-left\{max-width:calc\(50% - 179 \* var\(--u\)\)\}/,'left group stops before the centred tabs');
 assert.match(css,/\.ss-shell-bar #presetOpen\.ss-shell-patch\{max-width:calc\(292 \* var\(--u\)\)\}/,'beats v1 #presetOpen cap');
});
