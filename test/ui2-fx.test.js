import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FX_CHAINS,FX_EQ_SECTION,FX_SECTIONS,compactValue,fxChainSections,fxDelayText,fxSectionFor,fxSpokenTitle,fxSwitchName,fxHasMeter} from '../src/ui2/fx-logic.js';
import {MASTER_FX_RANGE_FORMATS} from '../src/master-fx-format.js';
import {FX_BYPASS_ID,FX_LEVEL_ID,FX_MUTE_IDS,FX_ORDER_ID,FX_TRIM_ID,ensureFxCopies,fxControlIds,fxCopyId,fxVoiceIds,readFxChainsDom,readFxMutesDom,writeFxPartDom} from '../src/fx-chains-dom.js';
import {EQ_GAIN_DB,EQ_HIGH_HZ,EQ_LOW_HZ,EQ_MID_HZ,EQ_MID_Q,EQ_SHELF_Q} from '../src/fx-eq.js';
import {DEFAULT_FX_ORDER,FX_COPIES,FX_EFFECTS,FX_EFFECT_LATENCY_MS,bypassFxChains,defaultFxChains,validateFxChains} from '../src/fx-chains.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const fxPanel=html.slice(html.indexOf('id="fxPanel"'),html.indexOf('</section>',html.indexOf('id="fxPanel"')));
const controls=[...fxPanel.matchAll(/<(input|select)\b[^>]*>/g)].map(([tag,kind])=>({
 id:/\bid="([^"]+)"/.exec(tag)[1],kind,type:/\btype="([^"]+)"/.exec(tag)?.[1]??'select',
 value:/\bvalue="([^"]+)"/.exec(tag)?.[1],checked:/\bchecked\b/.test(tag),label:/aria-label="([^"]+)"/.exec(tag)?.[1]}));

function fakeControl(fields){
 const node={...fields,dispatchEvent(){},cloneNode:()=>fakeControl({...node}),
  getAttribute:name=>name==='aria-label'?node.label:null,setAttribute(name,value){if(name==='aria-label')node.label=value}};
 return node;
}
/** The #fxPanel controls as a fake document, holding the page's starting values and the second copies. */
function fakeDocument(){
 const nodes=new Map(controls.map(c=>[c.id,fakeControl({...c,value:c.value??''})]));
 for(const id of ['fxDistortionVoice','fxDrumsDistortionVoice'])nodes.get(id).value='metal';
 for(const id of ['fxPhaserMode','fxDrumsPhaserMode'])nodes.get(id).value='phaser';
 for(const id of ['fxDelayDivision','fxDrumsDelayDivision'])nodes.get(id).value='0.75';
 nodes.set('fxNatives',{append(...added){for(const node of added)nodes.set(node.id,node)}});
 return {getElementById:id=>nodes.get(id),ids:()=>[...nodes.keys()].filter(id=>id!=='fxNatives')};
}
/** Its id lookup, once the page has added the copies. */
function fakeDom(){
 const doc=fakeDocument();
 ensureFxCopies(doc);
 return doc.getElementById;
}

test('every #fxPanel control belongs to a chain, a lane or Bypass, and is named',()=>{
 const placed=new Set([FX_BYPASS_ID,...FX_MUTE_IDS,...Object.values(FX_LEVEL_ID),...Object.values(FX_TRIM_ID),...Object.values(FX_ORDER_ID)]);
 for(const chain of FX_CHAINS)for(const spec of fxChainSections(chain)){
  placed.add(chain.prefix+spec.enabledId);
  for(const item of spec.top)if(item.id)placed.add(chain.prefix+item.id);
  for(const f of spec.faders)placed.add(chain.prefix+f.id);
 }
 // The EQ's controls are in the store before the EQ is on the page (agents/fx-eq-plan.md, E2; it joins in E4).
 for(const chain of FX_CHAINS.filter(c=>c.key!=='master')){
  placed.add(chain.prefix+FX_EQ_SECTION.enabledId);
  for(const item of [...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced])placed.add(chain.prefix+item.id);
 }
 const ids=controls.map(c=>c.id);
 assert.equal(new Set(ids).size,ids.length,'no id twice');
 for(const id of ids)assert.ok(placed.has(id),id+' is on the page');
 for(const id of placed)assert.ok(ids.includes(id),id+' exists in index.html');
 const labels=controls.map(c=>c.label);
 assert.ok(labels.every(Boolean),'every control has a name');
 assert.equal(new Set(labels).size,labels.length,'no two controls share a name');
 assert.ok(!ids.includes('fxInputKeys')&&!ids.includes('fxInputDrums'),'the Input switch is gone');
});

test('chains: Synth and Drums have the six effects, Master the compressor and limiter and no solo',()=>{
 assert.deepEqual(FX_CHAINS.map(c=>c.key),['synth','drums','master']);
 assert.deepEqual(FX_SECTIONS.map(s=>s.key),FX_EFFECTS);
 for(const key of ['synth','drums']){
  const chain=FX_CHAINS.find(c=>c.key===key);
  assert.deepEqual(fxChainSections(chain).map(s=>s.key),DEFAULT_FX_ORDER);
  assert.equal(chain.solo,true);
 }
 const master=FX_CHAINS.find(c=>c.key==='master');
 assert.deepEqual(fxChainSections(master).map(s=>s.key),['compressor','limiter']);
 assert.equal(master.solo,false);
 assert.ok(!controls.some(c=>c.id==='fxMasterSolo'));
 assert.deepEqual(fxChainSections(FX_CHAINS[0],['limiter','delay','distortion','phaser','compressor']).map(s=>s.key),
  ['limiter','delay','distortion','phaser','compressor'],'sections follow a chain order');
 assert.equal(new Set(FX_CHAINS.map(c=>c.tint)).size,3,'each chain has its own lane colour');
 for(const spec of FX_SECTIONS)for(const f of spec.faders)assert.equal(typeof MASTER_FX_RANGE_FORMATS['fx'+f.id],'function',f.id+' has value text');
 for(const key of ['compressor','limiter'])assert.ok(FX_SECTIONS.find(s=>s.key===key).top.some(t=>t.kind==='reduction'));
});

test('delay text: the sum of what the switched-on effects add',()=>{
 const synth=FX_CHAINS[0],master=FX_CHAINS[2];
 const ms=text=>Number.parseFloat(text);
 assert.equal(ms(fxDelayText(synth,{})),0);
 assert.equal(ms(fxDelayText(synth,{distortion:true,compressor:true})),FX_EFFECT_LATENCY_MS.distortion+FX_EFFECT_LATENCY_MS.compressor);
 assert.equal(ms(fxDelayText(master,{distortion:true,limiter:true})),FX_EFFECT_LATENCY_MS.limiter,'an effect the stage lacks adds nothing');
 assert.equal(ms(fxDelayText(synth,{eq:true})),0,'the EQ adds none');
});

test('delay text goes by the chain\'s order: a copy counts, a replaced effect does not',()=>{
 const synth=FX_CHAINS[0],ms=FX_EFFECT_LATENCY_MS,order=['distortion','distortion2','delay','eq','compressor2','compressor'];
 const on=Object.fromEntries([...FX_EFFECTS,...FX_COPIES].map(name=>[name,true]));
 assert.equal(Number.parseFloat(fxDelayText(synth,on,order)),2*ms.distortion+2*ms.compressor);
 assert.equal(Number.parseFloat(fxDelayText(synth,{...on,compressor2:false},order)),2*ms.distortion+ms.compressor);
});

test('fxSectionFor: a copy has the same controls under its own ids, names and the base\'s value text',()=>{
 const $=fakeDom(),items=spec=>[...spec.top,...spec.faders,...spec.advanced??[]].filter(item=>item.id);
 const keyless=({id,name,...item})=>item;
 for(const [i,effect] of FX_EFFECTS.entries()){
  const base=fxSectionFor(effect),copy=fxSectionFor(FX_COPIES[i]);
  assert.deepEqual([base.key,base.effect,copy.key,copy.effect],[effect,effect,FX_COPIES[i],effect]);
  assert.equal(copy.enabledId,fxCopyId(base.enabledId,copy.key));
  assert.deepEqual(items(copy).map(item=>item.id),items(base).map(item=>fxCopyId(item.id,copy.key)));
  assert.deepEqual(items(copy).map(keyless),items(base).map(keyless),effect+': label, range, curve and value text are the base\'s');
  for(const chain of ['fx','fxDrums'])for(const id of [copy.enabledId,...items(copy).map(item=>item.id)])assert.ok($(chain+id),chain+id+' exists');
  for(const f of copy.faders)assert.equal(typeof MASTER_FX_RANGE_FORMATS['fx'+f.format],'function',f.id+' has value text');
  const said=spec=>[spec.title,spec.short,fxSpokenTitle(spec),...spec.top.map(item=>item.name)];
  said(copy).forEach((text,at)=>assert.notEqual(text,said(base)[at],effect+': the two are told apart'));
 }
});

test('an effect button is spoken with the text it shows, and each name is its own',()=>{
 const words=text=>' '+text.toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ',names=[];
 for(const chain of FX_CHAINS)for(const effect of [...chain.effects,...chain.key==='master'?[]:FX_COPIES]){
  const section=fxSectionFor(effect),name=fxSwitchName(chain,section);
  assert.ok(words(name).includes(words(section.short)),name+' holds '+section.short);
  assert.ok(words(name).includes(words(fxSpokenTitle(section))),name+' holds the effect in full');
  names.push(name);
 }
 assert.equal(new Set(names).size,names.length);
});

test('compact value text is shorter and keeps the number',()=>{
 for(const [id,value] of [['fxDistortionDrive',12],['fxDistortionTone',14000],['fxDistortionTone',900],['fxLimiterRelease',120],['fxPhaserRate',0.4],['fxLimiterCeiling',-0.3]]){
  const full=MASTER_FX_RANGE_FORMATS[id](value),short=compactValue(full);
  assert.ok(short.length<=full.length,full);
  assert.equal(Number.parseFloat(short),Number.parseFloat(full));
 }
});

test('controls ⇄ chains: the page starts at the defaults, and a written chain reads back',()=>{
 const $=fakeDom();
 assert.deepEqual(validateFxChains(readFxChainsDom($)),defaultFxChains(),'index.html holds the defaults');
 const next=defaultFxChains();
 next.drums.level=-6;
 next.drums.delay={enabled:true,sync:false,division:0.5,timeMs:250,feedback:0.4,mix:0.25};
 next.drums.distortion.voice='fuzz';
 next.drums.order=['limiter','compressor','eq','delay','phaser','distortion'];
 next.master.limiter={enabled:true,input:3,ceiling:-1,release:200};
 next.master.level=1.5;
 next.synth.phaser.stereo=true;
 next.synth.eq={enabled:true,lowGain:-3,lowFreq:90,lowQ:1.4,midGain:-4.5,midFreq:2500,midQ:2.5,highGain:1.5,highFreq:8000,highQ:0.4};
 next.drums.eq={...next.drums.eq,enabled:true,highGain:-6};
 for(const part of ['synth','drums','master'])writeFxPartDom($,part,next[part]);
 assert.deepEqual(validateFxChains(readFxChainsDom($)),next);
 assert.equal($('fxDrumsDelayMix').value,'25','mix controls are 0–100');
 assert.equal($('fxDelayMix').value,String(Math.round(next.synth.delay.mix*100)),'the Synth chain was not touched by the Drums chain');
 assert.deepEqual(readFxChainsDom($).synth.order,DEFAULT_FX_ORDER,'nor was its order');
 assert.equal(readFxChainsDom($).master.order,undefined,'the master stage has no order');
 next.synth.trim=-4.5;next.drums.trim=6;
 for(const part of ['synth','drums'])writeFxPartDom($,part,next[part]);
 assert.equal(readFxChainsDom($).synth.trim,-4.5,'trim reads back');
 assert.equal(readFxChainsDom($).drums.trim,6);
 assert.equal($(FX_TRIM_ID.drums).value,'6');
});

test('mutes, and the ids the studio listens on',()=>{
 const doc=fakeDocument(),$=doc.getElementById;
 ensureFxCopies(doc);
 assert.deepEqual(readFxMutesDom($),{synth:{mute:false,solo:false},drums:{mute:false,solo:false},master:{mute:false}});
 $('fxDrumsSolo').checked=true;$('fxMasterMute').checked=true;
 assert.deepEqual(readFxMutesDom($),{synth:{mute:false,solo:false},drums:{mute:false,solo:true},master:{mute:true}});
 const {change,input}=fxControlIds();
 const all=[...change,...input];
 assert.equal(new Set(all).size,all.length);
 assert.deepEqual([...all].sort(),doc.ids().sort(),'every control is listened to, once');
 for(const id of input)assert.equal($(id).type,'range',id);
 for(const id of change)assert.notEqual($(id).type,'range',id);
 for(const {voice,presence} of fxVoiceIds())assert.ok(change.includes(voice)&&input.includes(presence));
});

test('Bypass switches every effect off and keeps levels and settings',()=>{
 const chains=defaultFxChains();
 chains.synth.delay.enabled=true;chains.synth.delay.mix=0.5;chains.drums.compressor.enabled=true;chains.master.limiter.enabled=true;
 chains.synth.level=-3;
 const off=bypassFxChains(chains);
 for(const part of ['synth','drums'])for(const name of FX_EFFECTS)assert.equal(off[part][name].enabled,false);
 assert.equal(off.master.compressor.enabled||off.master.limiter.enabled,false);
 assert.equal(off.synth.delay.mix,0.5);
 assert.equal(off.synth.level,-3);
 assert.equal(chains.synth.delay.enabled,true,'the input is not changed');
});

test('wiring: the studio sends chains and mutes; the page and the drawer share one Bypass',()=>{
 const studio=read('src/sid-studio.js');
 assert.match(studio,/audio\.setFxChains\(/);
 assert.match(studio,/audio\.setFxMutes\(readFxMutesDom\(\$\)\)/);
 assert.match(studio,/bypassFxChains\(chains\)/);
 assert.ok(!/setMasterFx\(/.test(studio),'the one-chain bridge is no longer used by the studio');
 const page=read('src/ui2/page-fx.js');
 assert.match(page,/onPresetState\(soon\);/,'preset loads refresh the skins');
 assert.match(page,/onFxLevels\(levels=>\{/);
 assert.match(read('src/ui2/shell.js'),/\$\('fxBypass'\)/);
});

test('EQ controls: both chains have them in the store, the master stage has none, and each fader has its text',()=>{
 const $=fakeDom(),ranges=[...FX_EQ_SECTION.faders,...FX_EQ_SECTION.advanced];
 assert.equal(ranges.length,9);
 for(const prefix of ['fx','fxDrums']){
  assert.equal(controls.find(c=>c.id===prefix+FX_EQ_SECTION.enabledId).type,'checkbox');
  for(const item of ranges)assert.equal(controls.find(c=>c.id===prefix+item.id).type,'range',prefix+item.id);
 }
 assert.equal($('fxMasterEqEnabled'),undefined);
 assert.equal(controls.some(c=>c.id.startsWith('fxMasterEq')),false);
 for(const item of ranges)assert.equal(typeof MASTER_FX_RANGE_FORMATS['fx'+item.id],'function',item.id);
 assert.equal(FX_SECTIONS.indexOf(FX_EQ_SECTION),3,'between the delay and the compressor');
 assert.equal(fxSpokenTitle(FX_EQ_SECTION),'EQ');
 assert.equal(fxSpokenTitle(FX_SECTIONS[0]),'distortion');
 const ids=fxControlIds();
 assert.ok(ids.change.includes('fxEqEnabled')&&ids.change.includes('fxDrumsEqEnabled'));
 for(const item of ranges)assert.ok(ids.input.includes('fx'+item.id)&&ids.input.includes('fxDrums'+item.id),item.id);
});

test('level meters: the master limiter has the page\'s only one; the page sizes each section from its faders',()=>{
 const metered=FX_CHAINS.flatMap(chain=>fxChainSections(chain).filter(section=>fxHasMeter(chain,section)).map(section=>chain.key+' '+section.key));
 assert.deepEqual(metered,['master limiter']);
 assert.match(read('src/ui2/page-fx.js'),/setProperty\('--fx-faders',String\(spec\.faders\.length\)\)/);
 assert.match(read('src/ui2/pages.css'),/\.ss-fx-sec\{flex:var\(--fx-faders,1\) 1 /);
});

test('EQ controls: each range in index.html matches the EQ\'s own range, step and default',()=>{
 const tagOf=id=>new RegExp('<input id="'+id+'"[^>]*>').exec(fxPanel)[0];
 const attr=(tag,name)=>Number(new RegExp('\\b'+name+'="([^"]+)"').exec(tag)[1]);
 const expected={EqLowGain:EQ_GAIN_DB,EqMidGain:EQ_GAIN_DB,EqHighGain:EQ_GAIN_DB,EqLowFreq:EQ_LOW_HZ,EqMidFreq:EQ_MID_HZ,EqHighFreq:EQ_HIGH_HZ,EqMidQ:EQ_MID_Q,EqLowQ:EQ_SHELF_Q,EqHighQ:EQ_SHELF_Q};
 for(const prefix of ['fx','fxDrums'])for(const [id,range] of Object.entries(expected)){
  const tag=tagOf(prefix+id);
  assert.deepEqual({min:attr(tag,'min'),max:attr(tag,'max'),step:attr(tag,'step'),value:attr(tag,'value')},{min:range.min,max:range.max,step:range.step,value:range.default},prefix+id);
 }
});

// Two of an effect in a chain (agents/fx-slot-picker-plan.md, P2).
const COPY_PARTS=[['synth','fx'],['drums','fxDrums']];

test('second copies: each control has one, for both chains, with a name and an id of its own',()=>{
 const doc=fakeDocument();
 ensureFxCopies(doc);
 const chainControls=controls.filter(c=>/^fx(Drums)?(Distortion|Phaser|Delay|Eq|Compressor|Limiter)[A-Z]/.test(c.id));
 assert.equal(doc.ids().length,controls.length+chainControls.length);
 for(const control of chainControls){
  const [,prefix,effect,rest]=/^(fx(?:Drums)?)(Distortion|Phaser|Delay|Eq|Compressor|Limiter)(.+)$/.exec(control.id);
  const copy=doc.getElementById(prefix+effect+'2'+rest);
  assert.ok(copy,control.id+' has a copy');
  assert.equal(copy.type,control.type);
 }
 const labels=doc.ids().map(id=>doc.getElementById(id).label);
 assert.equal(new Set(labels).size,labels.length,'no two controls share a name');
 const count=doc.ids().length;
 ensureFxCopies(doc);
 assert.equal(doc.ids().length,count,'added once');
 assert.equal(fxCopyId('DelayTime','delay2'),'Delay2Time');
 assert.equal(fxCopyId('EqLowGain','eq2'),'Eq2LowGain');
 assert.equal(fxCopyId('DelayTime','delay'),'DelayTime');
});

test('second copies: they start at the defaults, also when the browser filled in the page\'s controls before',()=>{
 const doc=fakeDocument();
 doc.getElementById('fxDelayTime').value='900';
 doc.getElementById('fxDelayEnabled').checked=true;
 ensureFxCopies(doc);
 const {synth}=readFxChainsDom(doc.getElementById);
 assert.equal(synth.delay.timeMs,900);
 assert.deepEqual(FX_COPIES.filter(name=>name in synth),[]);
});

test('second copies: a chain with one is written and read back; a chain without resets it',()=>{
 for(const [part,prefix] of COPY_PARTS){
  const $=fakeDom(),next=validateFxChains({[part]:{order:['distortion','delay2','delay','eq','compressor','limiter'],
   delay2:{enabled:true,sync:false,timeMs:250,mix:1,feedback:0},eq2:{enabled:true,midGain:-6}}});
  writeFxPartDom($,part,next[part]);
  assert.deepEqual(readFxChainsDom($)[part],next[part]);
  assert.equal($(prefix+'DelayTime').value,String(next[part].delay.timeMs),'the first delay keeps its own');
  writeFxPartDom($,part,defaultFxChains()[part]);
  assert.deepEqual(readFxChainsDom($)[part],defaultFxChains()[part]);
  assert.equal($(prefix+'Delay2Enabled').checked,false);
 }
});
