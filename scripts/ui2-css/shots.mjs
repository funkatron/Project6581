import {chromium} from 'playwright';
import {eachState} from './states.mjs';
// node scripts/ui2-css/shots.mjs <dir>: one PNG per app state (animations off), for diff.mjs.
import {mkdirSync} from 'node:fs';
const dir=process.argv[2];
if(!dir)throw new Error('usage: shots.mjs <dir>');
mkdirSync(dir,{recursive:true});
const b=await chromium.launch();const p=await b.newPage({viewport:{width:1366,height:1024}});
await p.addInitScript(()=>{Math.random=()=>0.5});
await p.goto(process.env.UI2_URL??'http://127.0.0.1:8765/');await p.waitForTimeout(3000); // let the engine status settle
await p.addStyleTag({content:'*{animation:none!important;transition:none!important;caret-color:transparent!important}'});
await eachState(p,async l=>{await p.waitForTimeout(150);await p.screenshot({path:dir+'/'+l+'.png'})});
await b.close();
