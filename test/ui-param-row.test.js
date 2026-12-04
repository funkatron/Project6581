import test from 'node:test';
import assert from 'node:assert/strict';
import {readStudioCoreCss} from './studio-css.mjs';

test('param-row tokens and grid are defined in studio CSS',()=>{
 const css=readStudioCoreCss();
 assert.match(css,/--bar-h:38px/);
 assert.match(css,/--label-w:6\.25rem/);
 assert.match(css,/--value-w:5rem/);
});