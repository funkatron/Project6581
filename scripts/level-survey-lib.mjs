// Shared pieces for scripts/level-survey.mjs (agents/level-retune-plan.md): a static server, the page
// set-up and a meter on the engine's stems.
import {createServer} from 'node:http';
import {createReadStream, existsSync, statSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';

export {chromium};
export const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
/** OUTPUT_TRIM_DB in src/master-fx.js: the fixed gain between the master stage and the output guard. */
export const OUTPUT_TRIM_DB = 0.57;

export function serve(root, port) {
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png'};
  return new Promise(resolve => {
    const server = createServer((req, res) => {
      const url = req.url?.split('?')[0] || '/';
      const file = path.join(root, decodeURIComponent(url === '/' ? '/index.html' : url));
      if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, {'Content-Type': types[path.extname(file)] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp'});
      createReadStream(file).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

// Runs in the page before the app: keeps the engine's worklet node (three stereo outputs: mix, keys, drums).
export function initScript() {
  const Original = window.AudioWorkletNode;
  window.__sidNodes = [];
  window.AudioWorkletNode = class extends Original {
    constructor(context, name, options) {
      super(context, name, options);
      if (name === 'residfp-processor') window.__sidNodes.push({node: this, context});
    }
  };
}

// The meter: per 128-frame block, for the keys and the drums stem, the peak, the sum of squares and the
// K-weighted sum of squares (ITU-R BS.1770 pre-filter, coefficients worked out for the context's rate).
const METER_SOURCE = `
function kWeighting(rate){
  const shelf=(()=>{const f0=1681.974450955533,G=3.999843853973347,Q=0.7071752369554196;
    const K=Math.tan(Math.PI*f0/rate),Vh=Math.pow(10,G/20),Vb=Math.pow(Vh,0.4996667741545416),a0=1+K/Q+K*K;
    return {b:[(Vh+Vb*K/Q+K*K)/a0,2*(K*K-Vh)/a0,(Vh-Vb*K/Q+K*K)/a0],a:[2*(K*K-1)/a0,(1-K/Q+K*K)/a0]}})();
  const high=(()=>{const f0=38.13547087602444,Q=0.5003270373238773;const K=Math.tan(Math.PI*f0/rate),a0=1+K/Q+K*K;
    return {b:[1,-2,1],a:[2*(K*K-1)/a0,(1-K/Q+K*K)/a0]}})();
  return [shelf,high];
}
class StemMeter extends AudioWorkletProcessor{
  constructor(){super();this.stages=kWeighting(sampleRate);this.state=new Float64Array(2*2*2*2);this.rows=[];this.on=false;
    this.port.onmessage=event=>{
      if(event.data==='reset'){this.rows=[];this.on=true}
      else if(event.data==='read'){this.port.postMessage({rate:sampleRate,rows:this.rows});this.rows=[];this.on=false}
    }}
  process(inputs){
    if(!this.on)return true;
    const row=[];
    for(let stem=0;stem<2;stem++){
      let peak=0,squares=0,weighted=0;
      const input=inputs[stem];
      for(let channel=0;channel<2;channel++){
        const data=input?.[channel];if(!data)continue;
        for(let i=0;i<data.length;i++){
          let x=data[i];const magnitude=x<0?-x:x;if(magnitude>peak)peak=magnitude;squares+=x*x;
          for(let stage=0;stage<2;stage++){
            const {b,a}=this.stages[stage],at=((stem*2+channel)*2+stage)*2;
            const y=b[0]*x+this.state[at];this.state[at]=b[1]*x-a[0]*y+this.state[at+1];this.state[at+1]=b[2]*x-a[1]*y;x=y;
          }
          weighted+=x*x;
        }
      }
      row.push(peak,squares,weighted);
    }
    this.rows.push(row);
    return true;
  }
}
registerProcessor('stem-meter',StemMeter);`;

export async function attachMeter(page) {
  await page.evaluate(async source => {
    const entry = window.__sidNodes.at(-1);
    if (!entry) throw new Error('no engine node');
    const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
    await entry.context.audioWorklet.addModule(url);
    const meter = new AudioWorkletNode(entry.context, 'stem-meter', {numberOfInputs: 2, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit'});
    entry.node.connect(meter, 1, 0);
    entry.node.connect(meter, 2, 1);
    window.__meter = meter;
    window.__meterRead = () => new Promise(resolve => { meter.port.onmessage = event => resolve(event.data); meter.port.postMessage('read'); });
    window.__meterReset = () => meter.port.postMessage('reset');
  }, METER_SOURCE);
}

const db = value => 10 * Math.log10(Math.max(value, 1e-12));

/**
 * Figures for one stem (0 keys, 1 drums) from the meter's rows, in dBFS as the stem reaches the output
 * guard with every level at 0 dB: the stem (the engine has already applied BUS_OUTPUT_GAIN) plus
 * OUTPUT_TRIM_DB plus `gainDb` (the chain's trim).
 * peak; rms: over rows from..to, both channels' samples together (as test/factory-headroom.test.js);
 * loud: the loudest 400 ms, K-weighted, channel powers summed, -0.691 (ITU-R BS.1770 momentary).
 */
export function figures({rate, rows}, stem, {from = 0, to = rows.length, gainDb = 0} = {}) {
  const at = stem * 3, offset = gainDb + OUTPUT_TRIM_DB;
  let peak = 0, squares = 0;
  for (let i = 0; i < rows.length; i++) peak = Math.max(peak, rows[i][at]);
  for (let i = from; i < Math.min(to, rows.length); i++) squares += rows[i][at + 1];
  const count = Math.max(1, Math.min(to, rows.length) - from) * 128 * 2;
  const window = Math.round(0.4 * rate / 128);
  let sum = 0, best = 0;
  for (let i = 0; i < rows.length; i++) {
    sum += rows[i][at + 2];
    if (i >= window) sum -= rows[i - window][at + 2];
    if (i >= window - 1) best = Math.max(best, sum);
  }
  if (rows.length < window) best = sum;
  return {
    peak: +(2 * db(peak) + offset).toFixed(1),
    rms: +(db(squares / count) + offset).toFixed(1),
    loud: +(-0.691 + db(best / (window * 128)) + offset).toFixed(1)
  };
}

export async function openApp(port) {
  const browser = await chromium.launch({...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {}), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const page = await browser.newPage({viewport: {width: 1366, height: 1024}});
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(initScript);
  await page.goto(`http://127.0.0.1:${port}/?testHooks=1`, {waitUntil: 'domcontentloaded'});
  return {browser, page, errors};
}
