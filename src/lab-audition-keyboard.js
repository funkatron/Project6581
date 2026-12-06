// SID Lab "Audition on keyboard": a keyboard of its own that replaces the main keyboard
// and its toolbar while audition is on. It plays a recording of the tune's note, transposed
// per key; the studio mutes every SID chip and all other sound sources while it is shown.
export const AUDITION_KEY_LAYOUT='awsedftgyhujkolp;';
const MIN_OCTAVE=0,MAX_OCTAVE=7;

/** Samples of a 16-bit PCM WAV as floats (all channels averaged), exactly as rendered; no resampling. */
export function decodePcmWav(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=(at)=>String.fromCharCode(view.getUint8(at),view.getUint8(at+1),view.getUint8(at+2),view.getUint8(at+3));
  if(bytes.byteLength<12||tag(0)!=='RIFF'||tag(8)!=='WAVE')throw new Error('Not a WAV file');
  let channels=1,sampleRate=0,bits=0,at=12;
  while(at+8<=bytes.byteLength){
    const size=view.getUint32(at+4,true),body=at+8;
    if(tag(at)==='fmt '){channels=view.getUint16(body+2,true);sampleRate=view.getUint32(body+4,true);bits=view.getUint16(body+14,true)}
    if(tag(at)==='data'){
      if(bits!==16||!sampleRate)throw new Error('Expected 16-bit PCM');
      const frames=Math.floor(Math.min(size,bytes.byteLength-body)/(2*channels));
      const pcm=new Float32Array(frames);
      for(let i=0;i<frames;i++){let sum=0;for(let c=0;c<channels;c++)sum+=view.getInt16(body+(i*channels+c)*2,true);pcm[i]=sum/channels/32768}
      return {pcm,sampleRate};
    }
    at=body+size+(size&1);
  }
  throw new Error('WAV has no audio data');
}

/** MIDI note for a computer key at an octave, or null if the key is not a note key. */
export function auditionNoteForKey(key,octave){
  const index=AUDITION_KEY_LAYOUT.indexOf(String(key).toLowerCase());
  return index<0||String(key).length!==1?null:(octave+1)*12+index;
}

export function createLabAuditionKeyboard({panel,names,startOctave=3,isBusy=()=>false,play,onExit=()=>{},compact=()=>false}){
  let root=null,keysEl=null,info=null,octaveLabel=null,down=null,up=null;
  let active=false,script=null,octave=Math.max(MIN_OCTAVE,Math.min(MAX_OCTAVE,startOctave));
  const keys=new Map();
  const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node};

  function trigger(note){
    if(!active||!script||isBusy())return;
    play(script,note);
  }
  function renderKeys(){
    keys.clear();
    keysEl.replaceChildren();
    const start=(octave+1)*12;
    const count=compact()?13:25;
    for(let i=0;i<count;i++){
      const note=start+i;
      const key=el('button','key'+(names[note%12].includes('♯')?' black':''),names[note%12]+(Math.floor(note/12)-1));
      key.type='button';
      key.dataset.note=String(note);
      key.setAttribute('aria-label','Audition '+key.textContent);
      let pointer=null;
      key.addEventListener('pointerdown',e=>{if(pointer!==null)return;e.preventDefault();pointer=e.pointerId;key.setPointerCapture(e.pointerId);key.classList.add('down');trigger(note)});
      const end=e=>{if(pointer!==e.pointerId)return;pointer=null;key.classList.remove('down')};
      key.addEventListener('pointerup',end);
      key.addEventListener('pointercancel',end);
      key.addEventListener('lostpointercapture',end);
      key.addEventListener('click',e=>{if(e.detail===0)trigger(note)});
      keysEl.append(key);
      keys.set(note,key);
    }
    octaveLabel.textContent='C'+octave+'–C'+(octave+(compact()?1:2));
    root.querySelector('[data-act="down"]').disabled=octave===MIN_OCTAVE;
    root.querySelector('[data-act="up"]').disabled=octave===MAX_OCTAVE;
  }
  function build(){
    root=el('div','lab-audition');
    root.hidden=true;
    const bar=el('div','lab-audition__bar');
    info=el('span','lab-audition__info','Audition · recorded sound');
    const downBtn=el('button','','−');downBtn.type='button';downBtn.dataset.act='down';downBtn.setAttribute('aria-label','Previous octave');
    octaveLabel=el('output','lab-audition__octave');
    const upBtn=el('button','','+');upBtn.type='button';upBtn.dataset.act='up';upBtn.setAttribute('aria-label','Next octave');
    const exit=el('button','lab-audition__exit','Exit audition');exit.type='button';
    bar.append(info,downBtn,octaveLabel,upBtn,exit);
    keysEl=el('div','keyboard lab-audition__keys');
    root.append(bar,keysEl);
    panel.append(root);
    const shift=delta=>{octave=Math.max(MIN_OCTAVE,Math.min(MAX_OCTAVE,octave+delta));renderKeys()};
    downBtn.addEventListener('click',()=>shift(-1));
    upBtn.addEventListener('click',()=>shift(1));
    exit.addEventListener('click',onExit);
    down=e=>{
      if(!active||e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.target.matches?.('input,select,textarea,[contenteditable="true"]'))return;
      const note=auditionNoteForKey(e.key,octave);
      if(note===null)return;
      e.preventDefault();
      keys.get(note)?.classList.add('down');
      trigger(note);
    };
    up=e=>{const note=auditionNoteForKey(e.key,octave);if(note!==null)keys.get(note)?.classList.remove('down')};
    window.addEventListener('keydown',down);
    window.addEventListener('keyup',up);
    window.addEventListener('resize',()=>{if(active)renderKeys()});
  }
  return {
    get active(){return active},
    /** Show the audition keyboard for this tune note, or hide it when `next` is null. */
    set(next){
      if(next&&!root)build();
      active=Boolean(next);
      script=next||null;
      panel.classList.toggle('is-lab-audition',active);
      if(!root)return;
      root.hidden=!active;
      if(active){
        info.textContent='Audition · recorded sound (SID chips off)';
        renderKeys();
      }
    },
  };
}

/**
 * Plays a rendered sample ({pcm, sampleRate, note, level}) at a key, like a sampler: pitch follows the
 * playback rate. One note at a time; a new key cuts the previous one with a short fade.
 */
export function createLabSamplePlayer(getContext){
  let current=null;
  const buffers=new WeakMap();
  /** The rendered samples as an AudioBuffer at their own rate (built once per sample and context). */
  const bufferFor=(context,sample)=>{
    let byContext=buffers.get(sample);
    if(!byContext){byContext=new WeakMap();buffers.set(sample,byContext)}
    let buffer=byContext.get(context);
    if(!buffer){buffer=context.createBuffer(1,sample.pcm.length,sample.sampleRate);buffer.copyToChannel(sample.pcm,0);byContext.set(context,buffer)}
    return buffer;
  };
  const FADE=0.01;
  const DC_BLOCK_HZ=30;
  function cut(){
    if(!current)return;
    const {source,gain,context}=current;
    current=null;
    try{
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(gain.gain.value,context.currentTime);
      gain.gain.linearRampToValueAtTime(0,context.currentTime+FADE);
      source.stop(context.currentTime+FADE+0.005);
    }catch{/* already stopped */}
  }
  return {
    play(sample,note){
      const context=getContext();
      if(!context||context.state!=='running'||!sample?.pcm)return;
      cut();
      const source=context.createBufferSource();
      source.buffer=bufferFor(context,sample);
      source.playbackRate.value=2**((note-sample.note)/12);
      const gain=context.createGain();
      const level=sample.level??1;
      // Short fades hide the clicks at the cut ends of the recording.
      const end=context.currentTime+source.buffer.duration/source.playbackRate.value;
      gain.gain.setValueAtTime(0,context.currentTime);
      gain.gain.linearRampToValueAtTime(level,context.currentTime+0.003);
      gain.gain.setValueAtTime(level,Math.max(context.currentTime+0.003,end-FADE));
      gain.gain.linearRampToValueAtTime(0,end);
      // A SID's output sits on a DC level that settles slowly; blocking it removes the pop at each note start.
      const block=context.createBiquadFilter();
      block.type='highpass';
      block.frequency.value=DC_BLOCK_HZ;
      block.Q.value=Math.SQRT1_2;
      source.connect(block).connect(gain).connect(context.destination);
      const entry={source,gain,context};
      current=entry;
      source.onended=()=>{source.disconnect();block.disconnect();gain.disconnect();if(current===entry)current=null};
      source.start();
    },
    stop:cut,
  };
}
