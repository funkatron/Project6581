// True 16-bit PCM WAV encoding, mono or stereo, from the SID renderer's output samples.
// No browser AudioContext or MediaRecorder dependency: easy to validate offline.
const HEADER_BYTES=44;

/**
 * The file as parts for `new Blob(parts)`: the header, then the chunks themselves. Nothing is copied
 * here, so a long recording does not hold up the page. A WAV file is little-endian, as is every device
 * this runs on (WebAssembly, which the SID engine needs, is little-endian too).
 * With 2 `channels` the samples alternate left, right.
 */
export function wavParts(chunks,sampleRate,channels=1){
 const rate=Number(sampleRate);
 if(!Number.isInteger(rate)||rate<8000||rate>192000)throw new RangeError('Invalid sample rate');
 if(channels!==1&&channels!==2)throw new RangeError('Expected 1 or 2 channels');
 if(!Array.isArray(chunks)||chunks.some(c=>!(c instanceof Int16Array)))
  throw new TypeError('Expected Int16Array PCM chunks');
 const samples=chunks.reduce((sum,c)=>sum+c.length,0);
 if(samples%channels!==0)throw new RangeError('A stereo WAV needs a left and a right sample for every frame');
 const bytes=samples*2,frameBytes=channels*2;
 if(!Number.isSafeInteger(bytes)||bytes>0xFFFFFFFF-36)
  throw new RangeError('WAV exceeds RIFF size limit');
 const header=new ArrayBuffer(HEADER_BYTES),view=new DataView(header);
 const ascii=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i))};
 ascii(0,'RIFF');view.setUint32(4,36+bytes,true);ascii(8,'WAVE');
 ascii(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true); // PCM
 view.setUint16(22,channels,true);
 view.setUint32(24,rate,true);view.setUint32(28,rate*frameBytes,true);
 view.setUint16(32,frameBytes,true);view.setUint16(34,16,true);
 ascii(36,'data');view.setUint32(40,bytes,true);
 return [header,...chunks];
}

/** The whole file in one buffer. */
export function encodeWav(chunks,sampleRate,channels=1){
 const [header,...samples]=wavParts(chunks,sampleRate,channels);
 const output=new Uint8Array(HEADER_BYTES+samples.reduce((sum,c)=>sum+c.byteLength,0));
 output.set(new Uint8Array(header));
 let offset=HEADER_BYTES;
 for(const chunk of samples){
  output.set(new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength),offset);
  offset+=chunk.byteLength;
 }
 return output.buffer;
}
