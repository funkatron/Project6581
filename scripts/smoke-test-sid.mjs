import {readFileSync} from 'node:fs';
const bytes=readFileSync('dist/residfp.wasm');
const mod=await WebAssembly.compile(bytes);
const imports={};
for(const item of WebAssembly.Module.imports(mod)){
  if(item.kind==='function'){
    (imports[item.module]??={})[item.name]=()=>0;
  }else throw Error('Unsupported import: '+JSON.stringify(item));
}
const instance=await WebAssembly.instantiate(mod,imports);
const e=instance.exports;
e._initialize?.();
for(const rate of [44100,48000]){
  const ok=e.sid_init(6581,rate);
  console.log('SID initialization:',{rate,ok,stage:e.sid_init_stage?.()});
  if(ok!==1){
    const ptr=e.sid_init_error?.();
    const bytes=new Uint8Array(e.memory.buffer);
    let message='';
    if(ptr!==undefined)for(let i=ptr;i<Math.min(ptr+256,bytes.length)&&bytes[i];i++)message+=String.fromCharCode(bytes[i]);
    throw Error('SID initialization failed at '+rate+' Hz, stage '+e.sid_init_stage?.()+': '+message);
  }
  e.sid_write(0,0x30);e.sid_write(1,0x20);
  e.sid_write(5,0x00);e.sid_write(6,0xf0);e.sid_write(4,0x21);
  if(e.sid_render(128)!==128)throw Error('SID rendering failed');
  const ptr=e.sid_pcm_ptr();
  if(ptr<0||ptr+256>e.memory.buffer.byteLength)throw Error('Invalid PCM pointer');
  // Verify every workload and that excluded chip six contributes zero.
  const setCount=e.sid_set_diagnostic_chip_count;
  if(typeof setCount!=='function')throw Error('Missing diagnostic chip-count export');
  const reg=5*0x20;
  e.sid_write(reg,0x30);e.sid_write(reg+1,0x20);
  e.sid_write(reg+5,0x00);e.sid_write(reg+6,0xf0);e.sid_write(reg+4,0x21);
  const peak=()=>new Float32Array(e.memory.buffer,e.sid_chip_peaks_ptr(),6)[5];
  for(let i=0;i<32;i++)e.sid_render(128);
  if(!(peak()>0))throw Error('Chip six should render by default');
  for(const count of [1,2,3]){
    if(setCount(count)!==count||e.sid_render(128)!==128||peak()!==0)throw Error('Excluded chip rendered at count '+count);
  }
  if(setCount(0)!==0||setCount(6)!==6)throw Error('Invalid count handling');
  for(let i=0;i<32;i++)e.sid_render(128);
  if(!(peak()>0))throw Error('Chip six did not resume after restore');
}
// Opt-in threaded render: range rendering and bus accumulator exports.
if(typeof e.sid_render_range!=='function'||typeof e.sid_bus_acc_ptr!=='function')throw Error('Missing threaded render exports');
e.sid_init(6581,48000);
if(e.sid_render_range(0,2,128)!==128||e.sid_render_range(4,2,128)!==128)throw Error('Range render failed');
if(e.sid_render_range(5,2,128)!==0||e.sid_render_range(-1,1,128)!==0)throw Error('Invalid range accepted');
for(let bus=0;bus<4;bus++){const ptr=e.sid_bus_acc_ptr(bus);if(!(ptr>0)||ptr+512>e.memory.buffer.byteLength)throw Error('Invalid bus accumulator pointer '+bus)}
if(e.sid_bus_acc_ptr(4)!==0)throw Error('Invalid bus index accepted');
console.log('Threaded render exports: ok');
