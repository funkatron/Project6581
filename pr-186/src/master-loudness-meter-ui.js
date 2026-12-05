import {meterDisplayMasterWidth} from './sid-meter-display.js?v=0.63.10+20261205T190942119Z';

/** Combined output level from worklet mixed PCM (0–1). */
export function normalizeMasterPeak(level){
 const value=Number(level);
 if(!Number.isFinite(value)||value<=0)return 0;
 return Math.min(1,value);
}

const masterLevelListeners=new Set();
/** UI v2 header meter: called with each master peak (0–1). Returns an unsubscribe. */
export function onMasterLevel(listener){
 masterLevelListeners.add(listener);
 return ()=>masterLevelListeners.delete(listener);
}

export function mountMasterLoudnessMeter($){
 const root=$('masterLoudnessMeter');
 if(!root)return {update:()=>{}};
 const fill=root.querySelector('.master-rainbow-meter-fill');
 function update(level){
  const width=meterDisplayMasterWidth(normalizeMasterPeak(level));
  if(fill)fill.style.width=width;
  root.setAttribute('aria-label','Overall output level '+width);
  if(masterLevelListeners.size){const peak=normalizeMasterPeak(level);for(const listener of masterLevelListeners)listener(peak)}
 }
 update(0);
 return {update};
}