// Drum study (agents/drum-reference-notes.md): capture every SID write from a .sid tune,
// rebuild per-voice registers per PAL frame, find drum hits (gate on, or a switch into
// noise, with noise early or a fast pitch drop) and group them by frame-by-frame recipe.
// Needs libsidplayfp-wasm, not a project dependency:
//   npm install --no-save --package-lock=false libsidplayfp-wasm
//   node scripts/sid-drum-study.mjs tune.sid [song (0-based, -1 = start song)] [seconds] [out.json]
// Tunes are not checked in (HVSC: https://hvsc.c64.org/download/sids/<id>).
import {readFileSync,writeFileSync} from 'node:fs';
import {SidAudioEngine} from 'libsidplayfp-wasm';

const PAL_CLOCK=985248, FRAME_CYCLES=19656, FRAMES_TO_STUDY=10;
const file=process.argv[2], song=Number(process.argv[3]??-1), seconds=Number(process.argv[4]??40);
const engine=new SidAudioEngine();
await engine.loadSidBuffer(new Uint8Array(readFileSync(file)));
const info=engine.getTuneInfo();
if(song>=0)await engine.selectSong(song);
engine.setSidWriteTraceEnabled(true);
const writes=[];
const chunk=1;
for(let t=0;t<seconds;t+=chunk){
 await engine.renderSeconds(chunk);
 for(const w of engine.getAndClearSidWriteTraces())if(w.sidNumber===0)writes.push(w);
}
engine.dispose();

const hz=reg=>reg*PAL_CLOCK/16777216;
const semis=(a,b)=>a>0&&b>0?12*Math.log2(b/a):null;
const regs=new Uint8Array(32);
const t0=writes[0]?.cyclePhi1??0;
const lastFrame=Math.floor(((writes.at(-1)?.cyclePhi1??t0)-t0)/FRAME_CYCLES);
// Per-frame snapshot of registers at the end of each frame.
const frames=[];
let wi=0;
for(let f=0;f<=lastFrame;f++){
 const end=t0+(f+1)*FRAME_CYCLES;
 const gateEdges=[0,0,0];
 while(wi<writes.length&&writes[wi].cyclePhi1<end){
  const {address,value}=writes[wi++];
  const reg=address&0x1f;
  for(let v=0;v<3;v++){
   if(reg===v*7+4&&(value&1)&&!(regs[reg]&1))gateEdges[v]=1;
   // Hard restart: gate off then on within one frame still counts.
   if(reg===v*7+4&&(value&1)&&(regs[reg]&1)===0)gateEdges[v]=1;
  }
  regs[reg]=value;
 }
 frames.push({regs:Uint8Array.from(regs),gateEdges});
}
const WAVE={0x10:'tri',0x20:'saw',0x40:'pul',0x80:'noi'};
const waveName=ctrl=>{
 const parts=Object.entries(WAVE).filter(([bit])=>ctrl&Number(bit)).map(([,n])=>n);
 let s=parts.join('+')||'none';
 if(ctrl&0x02)s+='+sync';if(ctrl&0x04)s+='+ring';if(ctrl&0x08)s+='+TEST';
 return s+((ctrl&1)?'':' (gate off)');
};
const hits=[];
for(let f=0;f<frames.length-FRAMES_TO_STUDY;f++){
 for(let v=0;v<3;v++){
  const ctrlNow=frames[f].regs[v*7+4],ctrlPrev=f>0?frames[f-1].regs[v*7+4]:0;
  const noiseEdge=(ctrlNow&0x80)&&!(ctrlPrev&0x80)&&(ctrlNow&1);
  if(!frames[f].gateEdges[v]&&!noiseEdge)continue;
  const base=v*7;
  const rows=[];
  for(let k=0;k<FRAMES_TO_STUDY;k++){
   const r=frames[f+k].regs;
   const freq=r[base]|(r[base+1]<<8);
   const pw=((r[base+2]|(r[base+3]<<8))&0xfff)/40.95;
   rows.push({ctrl:r[base+4],wave:waveName(r[base+4]),freq,hz:hz(freq),pw:Math.round(pw)});
  }
  const r=frames[f].regs;
  const ad=r[base+5],sr=r[base+6];
  const noisy=rows.slice(0,3).some(x=>x.ctrl&0x80);
  const drop=semis(rows[0].hz,rows[4].hz);
  const drumLike=noisy||(drop!==null&&drop<-7);
  if(!drumLike)continue;
  const filt={cutoff:(r[0x15]&7)|(r[0x16]<<3),res:r[0x17]>>4,routed:Boolean(r[0x17]&(1<<v)),mode:['','lp','bp','lp+bp','hp','lp+hp','bp+hp','lp+bp+hp'][(r[0x18]>>4)&7]||'none'};
  hits.push({frame:f,voice:v+1,attack:ad>>4,decay:ad&15,sustain:sr>>4,release:sr&15,rows,filt});
 }
}
// Group by recipe: waves for the first frames plus rounded pitch moves in semitones.
const recipe=h=>{
 const waves=h.rows.slice(0,6).map(x=>x.wave.replace(' (gate off)','~')).join(' > ');
 const steps=h.rows.slice(0,6).map(x=>{const s=semis(h.rows[0].hz,x.hz);return s===null?'-':Math.round(s)}).join(',');
 return 'ADSR '+[h.attack,h.decay,h.sustain,h.release].join('/')+' | '+waves+' | semis '+steps;
};
const groups=new Map();
for(const h of hits){
 const key=recipe(h);
 const g=groups.get(key)??{count:0,example:h,voices:new Set()};
 g.count++;g.voices.add(h.voice);groups.set(key,g);
}
const ranked=[...groups.entries()].sort((a,b)=>b[1].count-a[1].count).slice(0,8);
const out={file,title:info?.infoStrings?.[0]??'',author:info?.infoStrings?.[1]??'',songs:info?.songs,writes:writes.length,frames:frames.length,hits:hits.length,
 recipes:ranked.map(([key,g])=>({count:g.count,voices:[...g.voices],key,startHz:Math.round(g.example.rows[0].hz),
  frames:g.example.rows.map(x=>x.wave+' '+Math.round(x.hz)+'Hz pw'+x.pw),filter:g.example.filt}))};
writeFileSync(process.argv[5]??'/dev/stdout',JSON.stringify(out,null,1));
