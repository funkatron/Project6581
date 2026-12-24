import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';

const {APP_ORIGIN, ALLOWED_PERMISSIONS, isAppUrl, allowsPermission} = createRequire(import.meta.url)('../apps/desktop/permissions.cjs');
const PAGE = APP_ORIGIN + '/index.html';

test('only the app origin and addresses inside it count as the app', () => {
  assert.equal(isAppUrl(APP_ORIGIN), true);
  assert.equal(isAppUrl(PAGE), true);
  for (const other of [APP_ORIGIN + '.example/', APP_ORIGIN + '@example.com/', 'app://other/index.html', 'https://example.com/', 'file:///etc/passwd', '', undefined, null])
    assert.equal(isAppUrl(other), false, String(other));
});

test('MIDI, sysex, output selection and clipboard writes are allowed for the app, from a page address or an origin', () => {
  for (const permission of ['midi', 'midiSysex', 'speaker-selection', 'clipboard-sanitized-write']) {
    assert.equal(allowsPermission(permission, PAGE), true, permission);
    assert.equal(allowsPermission(permission, APP_ORIGIN), true, permission);
  }
});

test('media is allowed for audio only', () => {
  assert.equal(allowsPermission('media', PAGE, ['audio']), true);
  for (const mediaTypes of [['video'], ['audio', 'video'], ['unknown'], [], undefined])
    assert.equal(allowsPermission('media', PAGE, mediaTypes), false, JSON.stringify(mediaTypes));
});

test('nothing is allowed for any other requester', () => {
  for (const permission of ALLOWED_PERMISSIONS) {
    assert.equal(allowsPermission(permission, 'https://example.com/', ['audio']), false, permission);
    assert.equal(allowsPermission(permission, undefined, ['audio']), false, permission);
  }
});

test('permissions the app does not need are refused', () => {
  for (const permission of ['geolocation', 'notifications', 'openExternal', 'fullscreen', 'hid', 'serial', 'usb', 'display-capture', 'clipboard-read', 'unknown'])
    assert.equal(allowsPermission(permission, PAGE), false, permission);
});
