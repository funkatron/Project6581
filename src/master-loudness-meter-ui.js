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
export function publishMasterLevel(level){
 const peak=normalizeMasterPeak(level);
 for(const listener of masterLevelListeners)listener(peak);
}
