import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

// The icon files the apps ship, written by design/app-icon/draw-icon.py. Each store and
// packaging tool has rules about them that a later redraw must not break.
const IPAD_ICON = 'apps/ipad/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png';
const DESKTOP_BUILD = 'apps/desktop/build';
const LINUX_SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
const WINDOWS_SIZES = [16, 24, 32, 48, 64, 128, 256];
const MAC_SIZES = [32, 64, 128, 256, 512, 1024];
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOUR_RGB = 2;
const PNG_COLOUR_RGBA = 6;

/** Width, height and colour type from a PNG's first chunk. */
function pngHeader(bytes, offset = 0) {
  assert.deepEqual(bytes.subarray(offset, offset + 8), PNG_SIGNATURE);
  return {
    width: bytes.readUInt32BE(offset + 16),
    height: bytes.readUInt32BE(offset + 20),
    colourType: bytes.readUInt8(offset + 25),
  };
}

test('the iPad icon is 1024 px square with no transparency', () => {
  const {width, height, colourType} = pngHeader(readFileSync(IPAD_ICON));
  assert.deepEqual([width, height], [1024, 1024]);
  assert.equal(colourType, PNG_COLOUR_RGB);
});

test('the Linux icon folder has a PNG of each named size, with transparency', () => {
  for (const size of LINUX_SIZES) {
    const {width, height, colourType} = pngHeader(readFileSync(`${DESKTOP_BUILD}/icons/${size}x${size}.png`));
    assert.deepEqual([width, height], [size, size]);
    assert.equal(colourType, PNG_COLOUR_RGBA);
  }
});

test('the Windows icon holds every size from 16 to 256 px', () => {
  const bytes = readFileSync(`${DESKTOP_BUILD}/icon.ico`);
  const count = bytes.readUInt16LE(4);
  const sizes = [];
  for (let entry = 0; entry < count; entry += 1) {
    // A width of 0 in an .ico directory entry means 256.
    sizes.push(bytes.readUInt8(6 + entry * 16) || 256);
  }
  assert.deepEqual(sizes.sort((a, b) => a - b), WINDOWS_SIZES);
});

test('the Mac icon holds every size from 32 to 1024 px', () => {
  const bytes = readFileSync(`${DESKTOP_BUILD}/icon.icns`);
  assert.equal(bytes.toString('latin1', 0, 4), 'icns');
  const sizes = new Set();
  for (let offset = 8; offset < bytes.length; offset += bytes.readUInt32BE(offset + 4)) {
    const data = offset + 8;
    if (bytes.subarray(data, data + 8).equals(PNG_SIGNATURE)) sizes.add(pngHeader(bytes, data).width);
  }
  assert.deepEqual([...sizes].sort((a, b) => a - b), MAC_SIZES);
});
