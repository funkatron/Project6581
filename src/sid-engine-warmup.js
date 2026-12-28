// Gets the SID engine's WebAssembly up to speed before a render worker's first block is due.
//
// A browser starts WebAssembly in a slow mode and optimizes it while it runs. In WebKit the first
// blocks took 7 to 23 ms each, against about 0.5 ms later, so threaded render left holes in the
// first half second to second of sound after the first tap (measured 2026-12-26,
// agents/shared-memory-render-plan.md). The optimized code belongs to the module, not to one
// engine, so a throwaway engine is run and the one that is heard starts fast and untouched.

/** Blocks after which WebKit had settled, in nearly every run. */
export const WARM_UP_BLOCKS=200;
/** A slow computer stops here instead, so the engine's start is not held up for long. */
export const WARM_UP_MAX_MS=1000;
const BLOCK_FRAMES=128;
const REGISTERS_PER_CHIP=0x20,VOICE_REGISTERS=7;
// Triangle, sawtooth and pulse, one on each voice, with the gate on.
const WAVEFORMS=[0x11,0x21,0x41];

// A filtered note on every voice of the range, so the code a real note uses is warmed as well.
function playNotes(engine,first,count){
 for(let chip=first;chip<first+count;chip++){
  const base=chip*REGISTERS_PER_CHIP;
  engine.sid_write(base+0x16,0x50);engine.sid_write(base+0x17,0xf7);engine.sid_write(base+0x18,0x1f);
  WAVEFORMS.forEach((waveform,voice)=>{
   const register=base+voice*VOICE_REGISTERS;
   engine.sid_write(register+1,0x1c+voice*8);engine.sid_write(register+3,0x08);
   engine.sid_write(register+5,0x09);engine.sid_write(register+6,0xa8);engine.sid_write(register+4,waveform);
  });
 }
}

/** Renders `count` chips from `first` on a throwaway engine. Returns the blocks rendered. */
export function warmUpEngine(engine,first,count,{now=()=>performance.now()}={}){
 playNotes(engine,first,count);
 const start=now();
 let blocks=0;
 while(blocks<WARM_UP_BLOCKS&&now()-start<WARM_UP_MAX_MS){
  engine.sid_render_range(first,count,BLOCK_FRAMES);
  blocks++;
 }
 return blocks;
}
