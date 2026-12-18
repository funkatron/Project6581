import test from 'node:test';
import assert from 'node:assert/strict';
import {browserName,deviceInfo,deviceKind,deviceSummary} from '../src/device-info.js';

const IPAD_DESKTOP='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Safari/605.1.15';

test('an iPad that reports itself as a Mac is told apart by its touch screen',()=>{
 assert.equal(deviceKind(IPAD_DESKTOP,5),'iPad');
 assert.equal(deviceKind(IPAD_DESKTOP,0),'Mac');
 assert.equal(deviceKind('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)',5),'iPad');
 assert.equal(deviceKind('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',5),'iPhone');
 assert.equal(deviceKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64)',0),'Windows');
 assert.equal(deviceKind('',0),'unknown');
});

test('the browser and its version come from the user agent',()=>{
 assert.equal(browserName(IPAD_DESKTOP),'Safari 27.0.1');
 assert.equal(browserName('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/140.0.1.2 Safari/537.36'),'Chrome 140.0.1.2');
 assert.equal(browserName('Mozilla/5.0 Chrome/140.0 Safari/537.36 Edg/140.0'),'Edge 140.0');
 assert.equal(browserName(''),null);
});

test('device info reads what the browser gives and leaves the rest null',()=>{
 const info=deviceInfo({userAgent:IPAD_DESKTOP,maxTouchPoints:5,hardwareConcurrency:8,platform:'MacIntel',language:'en-US',standalone:true},
  {screen:{width:1366,height:1024},devicePixelRatio:2,innerWidth:1366,innerHeight:980,matchMedia:()=>({matches:false})});
 assert.equal(info.kind,'iPad');
 assert.equal(info.reportsAsMac,true);
 assert.equal(info.cores,8);
 assert.equal(info.memoryGb,null);
 assert.equal(info.standalone,true);
 assert.deepEqual(info.screen,{width:1366,height:1024,pixelRatio:2});
 assert.equal(deviceSummary(info),'iPad · Safari 27.0.1 · 8 cores · 1366×1024 @2x · Home Screen app');
 assert.equal(deviceInfo(undefined,undefined).kind,'unknown');
 assert.equal(deviceSummary(null),'unknown device');
});
