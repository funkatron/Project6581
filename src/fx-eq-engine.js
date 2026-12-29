// Hands the running audio engine's EQ calls to the FX page (agents/fx-eq-plan.md, E8), as
// fx-levels.js hands over the meter levels: the page never sees the engine itself.
const listeners=new Set();
let current=null;

/**
 * `engine` is {createProbe(options), setListen(chain, band, name)} while the audio engine runs, and null while
 * it does not. `name` is which of the chain's EQs: 'eq' (default) or 'eq2'. createProbe() is createEqProbe() of master-fx-bus.js; setListen is for band Listen (E9).
 */
export function setEqEngine(engine){
 if(engine===current)return;
 current=engine;
 for(const listener of listeners)listener(current);
}
/** The engine now, or null. */
export function eqEngine(){return current}
/** Calls `listener(engine)` when the engine starts or stops. Returns a function that undoes it. */
export function onEqEngine(listener){
 listeners.add(listener);
 return ()=>listeners.delete(listener);
}
