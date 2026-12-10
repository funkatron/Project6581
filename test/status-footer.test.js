import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {announceStatus,STATUS_EVENT} from '../src/status-messages.js';
import {createStatusFooter,FOOTER_MESSAGE_MS} from '../src/ui2/status-footer.js';

function fakeDoc(){
 const target=new globalThis.EventTarget();
 const make=tag=>({tag,className:'',id:'',textContent:'',attrs:{},children:[],
  setAttribute(k,v){this.attrs[k]=v},append(...n){this.children.push(...n)},remove(){this.removed=true}});
 return {createElement:make,addEventListener:(...a)=>target.addEventListener(...a),removeEventListener:(...a)=>target.removeEventListener(...a),
  dispatchEvent:e=>target.dispatchEvent(e)};
}

test('announceStatus posts to the footer; the message clears after a few seconds',()=>{
 const doc=fakeDoc();
 const timers=[];
 const footer=createStatusFooter(doc,{setTimer:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimer:id=>{timers[id-1].cleared=true}});
 assert.equal(footer.element.attrs['aria-live'],'polite');
 const message=footer.element.children[0];
 assert.equal(announceStatus('Loaded: Arcade Lead',{doc}),true);
 assert.equal(message.textContent,'Loaded: Arcade Lead');
 assert.equal(timers[0].ms,FOOTER_MESSAGE_MS);
 announceStatus('Saved: Bass',{doc});
 assert.equal(timers[0].cleared,true,'a new message restarts the timer');
 timers[1].fn();
 assert.equal(message.textContent,'');
 announceStatus('Stays',{doc,ms:0});
 assert.equal(timers.length,2,'ms 0 keeps it');
 assert.equal(announceStatus('   ',{doc}),false);
 footer.destroy();
 doc.dispatchEvent(new CustomEvent(STATUS_EVENT,{detail:{text:'after'}}));
 assert.equal(message.textContent,'Stays','no longer listening');
});

test('status the app keeps current moves into the footer',()=>{
 const doc=fakeDoc();
 const footer=createStatusFooter(doc);
 footer.adopt({id:'recordStatus'},null,{id:'ui2FullscreenStatus'});
 assert.deepEqual(footer.element.children[1].children.map(n=>n.id),['recordStatus','ui2FullscreenStatus']);
 footer.destroy();
});

test('the shell puts the footer under the keyboard; the drawer gives up its 28 px; no floating toast',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const shell=read('src/ui2/shell.js'),css=read('src/ui2/shell.css'),pages=read('src/ui2/pages.css');
 assert.match(shell,/const statusFooter=createStatusFooter\(doc\);\n main\.append\(statusFooter\.element\);/);
 assert.match(shell,/statusFooter\.adopt\(\$\('recordStatus'\),\$\('recordDownload'\)\)/);
 assert.match(shell,/statusFooter\.adopt\(fullscreenStatus\)/);
 assert.doesNotMatch(shell+css,/ss-shell-toast/);
 assert.match(css,/grid-template-rows:auto auto minmax\(0,1fr\) auto auto;/);
 assert.match(css,/main\.ss-shell>\.ss-status-footer\{grid-row:5\}/);
 assert.match(css,/\.ss-status-footer\{[^}]*height:calc\(28 \* var\(--u\)\)/);
 assert.match(css,/\.ss-shell-drawer\{display:flex;flex-direction:column;height:calc\(272 \* var\(--u\)\)/);
 assert.match(css,/\.ss-shell-drawer\.is-slim\{height:calc\(192 \* var\(--u\)\)\}/);
 assert.match(pages,/has-monitor\.is-slim\{height:calc\(192 \* var\(--u\)\) !important\}/);
 const presets=read('src/preset-library-ui.js');
 assert.match(presets,/if\(announce\)announceStatus\(message\);/);
 assert.match(presets,/,\{announce:message!=null\}\);/,'plain refreshes are not announced');
});
