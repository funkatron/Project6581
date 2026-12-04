import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readStudioCss} from './studio-css.mjs';

// U11b: the v1 meter CSS was removed (the v2 pages draw their own meters); the width-driven fill code stays.
test('per-chip rainbow meter is horizontal with width-driven fill',()=>{
 const ui=readFileSync(new URL('../src/sid-engine-panels-ui.js',import.meta.url),'utf8');
 assert.match(ui,/meterDisplayWidth/);
 assert.doesNotMatch(ui,/meterDisplayHeight/);
 assert.match(ui,/fill\.style\.width/);
 assert.doesNotMatch(ui,/fill\.style\.height/);
 assert.match(ui,/sid-rainbow-meter-track/);
});

test('app header layout does not style sid-engine headers',()=>{
 const css=readStudioCss();
 assert.doesNotMatch(css,/[^>]header\{[^}]*flex-direction:column/);
});