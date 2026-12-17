// Launchkey [MK3] screen (16×2 LCD) in DAW mode: the knob's parameter and value.
// Novation's Programmer's Reference Guide v1, "Screen" (SysEx, DAW Out):
//   F0 00 20 29 02 0F 07 <index> <chars> F7  parameter name  (top row)
//   F0 00 20 29 02 0F 08 <index> <chars> F7  parameter value (bottom row)
//   F0 00 20 29 02 0F 04 <row> <chars> F7    default display (row 0 / 1)
// The 88-key model uses 12h instead of 0Fh. Pot indices are 38h–3Fh.
// Characters 20h–7Eh only. Web MIDI needs sysex permission to send these.

export const LCD_WIDTH=16;
export const POT_INDEX_BASE=0x38;
const CMD_DEFAULT=0x04,CMD_NAME=0x07,CMD_VALUE=0x08,CMD_CLEAR=0x06;

/** 0Fh for 25/37/49/61 keys, 12h for the 88 (from the port name, e.g. "Launchkey MK3 88 …"). */
export function lcdModelByte(portName){return /\b88\b/.test(String(portName||''))?0x12:0x0f}

const REPLACE=new Map([['–','-'],['—','-'],['±','+-'],['µ','u'],['×','x'],['÷','/'],['°','deg'],['◀','<'],['▶','>'],
 ['▲','^'],['▼','v'],['·','.'],['…','...'],['♯','#'],['♭','b'],['’',"'"],['‘',"'"],['“','"'],['”','"'],['−','-']]);

/** Screen-safe ASCII (20h–7Eh), at most `max` characters. */
export function lcdText(text,max=LCD_WIDTH){
 let out='';
 const replaced=[...String(text??'')].map(ch=>REPLACE.get(ch)??ch).join('');
 for(const ch of replaced.normalize('NFKD')){
  const code=ch.codePointAt(0);
  if(code>=0x20&&code<=0x7e)out+=ch;
  else if(code>=0x300&&code<=0x36f)continue;// combining accents dropped
  else if(/\s/.test(ch))out+=' ';
 }
 return out.replace(/ +/g,' ').trim().slice(0,max);
}

/** A control name shortened for 16 characters: "SID 1 filter cutoff" → "SID1 cutoff". */
export function lcdLabel(name){
 return String(name??'').replace(/\bfilter\s+/i,'').replace(/^SID (\d)\b/,'SID$1').replace(/\s+/g,' ').trim();
}

/**
 * The screen name for a knob move. With several SIDs focused (Track ◀ ▶ All), the
 * knob writes each SID in turn; name the range so the screen does not show only the last:
 * "SID 1 Cutoff" with chips [0,1,2] → "SID1-3 Cutoff".
 */
export function lcdKnobLabel(name,chips=[]){
 const label=lcdLabel(name);
 const list=[...chips].map(Number).filter(Number.isInteger);
 if(list.length<2)return label;
 const range='SID'+(Math.min(...list)+1)+'-'+(Math.max(...list)+1);
 const ranged=label.replace(/^SID\d\b/,range);
 return ranged.length>LCD_WIDTH?ranged.replace(/\bpulse width\b/i,'PW'):ranged;
}

const sysex=(model,command,args,text)=>[0xf0,0x00,0x20,0x29,0x02,model,command,...args,...[...lcdText(text)].map(ch=>ch.charCodeAt(0)),0xf7];
export function paramNameMessage(model,pot,text){return sysex(model,CMD_NAME,[POT_INDEX_BASE+pot],text)}
export function paramValueMessage(model,pot,text){return sysex(model,CMD_VALUE,[POT_INDEX_BASE+pot],text)}
export function defaultRowMessage(model,row,text){return sysex(model,CMD_DEFAULT,[row?1:0],text)}
export function clearMessage(model){return [0xf0,0x00,0x20,0x29,0x02,model,CMD_CLEAR,0xf7]}

/**
 * Show what a knob moved. `pot` 0–7 (knobs 1–8) uses the parameter name/value
 * commands for that knob; any other control (map mode) uses the default display.
 * Coalesced to one update per frame; unchanged text is not resent.
 */
export function createLaunchkeyLcd({send,model=0x0f,schedule=globalThis.requestAnimationFrame?.bind(globalThis)??(fn=>setTimeout(fn,16))}){
 let pending=null,queued=false;
 const last=new Map();
 function put(key,bytes){
  const id=bytes.join(',');
  if(last.get(key)===id)return;
  last.set(key,id);
  send(bytes);
 }
 function flush(){
  queued=false;
  const item=pending;pending=null;
  if(!item)return;
  if(Number.isInteger(item.pot)&&item.pot>=0&&item.pot<8){
   put('n'+item.pot,paramNameMessage(model,item.pot,item.name));
   put('v'+item.pot,paramValueMessage(model,item.pot,item.value));
  }else{
   put('r0',defaultRowMessage(model,0,item.name));
   put('r1',defaultRowMessage(model,1,item.value));
  }
 }
 return {
  show({name,value,pot=null}){
   pending={name,value,pot};
   if(!queued){queued=true;schedule(flush)}
  },
  /** Clear the default display (when leaving, so no stale text stays). */
  clear(){last.clear();pending=null;send(clearMessage(model))}
 };
}
