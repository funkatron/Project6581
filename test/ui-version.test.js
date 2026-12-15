import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ui2GalleryRequested,UI2_STYLESHEETS} from '../src/ui-version.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('U11: index.html is always the new interface, with the v2 stylesheets linked in order',()=>{
 const html=read('index.html');
 assert.match(html,/<html lang="en" data-ui="2">/);
 let last=html.indexOf('./src/v1-base.css');
 for(const href of UI2_STYLESHEETS){
  const at=html.indexOf('<link rel="stylesheet" href="'+href+'">');
  assert.ok(at>last,href+' linked after the previous sheet');
  last=at;
 }
});

test('U11: no interface switch: no ?ui= handling, no Prefs Interface section',()=>{
 const html=read('index.html');
 assert.doesNotMatch(html,/uiVersion2|uiVersionStatus|uiVersionPrefsTitle/);
 const boot=read('src/studio-bootstrap.js');
 assert.doesNotMatch(boot,/uiVersion|applyUiVersion/);
 assert.ok(boot.indexOf('startSidStudio();')<boot.indexOf("import('./ui2/shell.js"));
 assert.doesNotMatch(read('src/ui-version.js'),/localStorage|URLSearchParams\(search\)\.get\('ui'\)/);
});

test('gallery flag',()=>{
 assert.equal(ui2GalleryRequested('?gallery=1'),true);
 assert.equal(ui2GalleryRequested(''),false);
});
