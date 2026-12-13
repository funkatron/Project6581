import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HELP_CONTENT} from '../src/ui-help-content.js';
import {readStudioCoreCss} from './studio-css.mjs';

test('help content includes core topics',()=>{
 for(const id of ['latch','play-target-keyboard','root-arp','game-arp','keyboard','drum-seq','drum-voice-allocation','drum-lane-kick','drum-lane-ch','drum-cell','drum-groove','drum-lfo','sid4-boost','master-fx'])
  assert.ok(HELP_CONTENT[id],id);
});

test('index provides studio help dialog and latch help trigger',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/id="studioHelp"/);
 assert.match(html,/data-help="latch"/);
 assert.doesNotMatch(html,/Touch and hold · layered unison/);
 assert.match(html,/data-help="play-target-keyboard"/);
 assert.match(html,/id="arpLatchHelpSr"/);
});

test('help popover styles are present',()=>{
 const css=readStudioCoreCss();
 assert.match(css,/\.help-popover\{/);
 assert.match(css,/\.help-trigger\{/);
});
test('the Kit library and Preset library headers each have a ? with its own help entry (K11)',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const [dialog,key] of [['drumKitDialog','drum-kits'],['presetDialog','presets']]){
  const start=html.indexOf('<dialog id="'+dialog+'"');
  const header=html.slice(start,html.indexOf('</div>',start));
  assert.match(header,new RegExp('class="help-trigger" data-help="'+key+'"'),dialog);
  assert.ok(HELP_CONTENT[key]?.bullets.length>0,key);
 }
});
