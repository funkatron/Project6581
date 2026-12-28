import test from 'node:test';
import assert from 'node:assert/strict';
import {readStudioCss} from './studio-css.mjs';

test('app header layout does not style sid-engine headers',()=>{
 const css=readStudioCss();
 assert.doesNotMatch(css,/[^>]header\{[^}]*flex-direction:column/);
});