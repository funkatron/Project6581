// node scripts/ui2-css/diff.mjs <beforeDir> <afterDir>: pixel-compares same-named PNGs
// in a headless browser (no image libraries needed). Exits 1 if any differ.
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';

const [before,after]=process.argv.slice(2);
if(!before||!after)throw new Error('usage: diff.mjs <beforeDir> <afterDir>');
const browser=await chromium.launch();
const page=await browser.newPage();
let changed=0;
for(const name of readdirSync(before).filter(file=>file.endsWith('.png')).sort()){
 const a=readFileSync(join(before,name)).toString('base64');
 const b=readFileSync(join(after,name)).toString('base64');
 const box=await page.evaluate(async([a,b])=>{
  const load=src=>new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.src='data:image/png;base64,'+src});
  const [x,y]=await Promise.all([load(a),load(b)]);
  if(x.width!==y.width||x.height!==y.height)return 'size';
  const pixels=img=>{const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);return g.getImageData(0,0,c.width,c.height).data};
  const p=pixels(x),q=pixels(y);
  let minX=Infinity,minY=Infinity,maxX=-1,maxY=-1;
  for(let i=0;i<p.length;i+=4){
   if(p[i]!==q[i]||p[i+1]!==q[i+1]||p[i+2]!==q[i+2]){const n=i/4,px=n%x.width,py=Math.floor(n/x.width);minX=Math.min(minX,px);minY=Math.min(minY,py);maxX=Math.max(maxX,px);maxY=Math.max(maxY,py)}
  }
  return maxX<0?null:[minX,minY,maxX,maxY].join(',');
 },[a,b]);
 if(box){changed++;console.log(name+': differs in '+box)}
}
await browser.close();
console.log(changed?changed+' screenshot(s) differ':'All screenshots identical.');
process.exit(changed?1:0);
