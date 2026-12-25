// Chain EQ (agents/fx-eq-plan.md, E8): the audio engine's hand-over to the EQ's views, as
// fx-levels.js is for the meters. sid-studio.js sets it when the engine starts and clears it when
// the engine goes; the FX page reads it.

let current=null;
const listeners=new Set();

/**
 * @param {{createProbe():object, setListen(chain:string, band:string|null):void, sampleRate:number}|null} engine
 *   null when there is no engine.
 */
export function setEqEngine(engine){
 const next=engine??null;
 if(next===current)return;
 current=next;
 for(const listener of listeners)listener(current);
}

/** The engine's hand-over, or null while no engine is running. */
export function eqEngine(){
 return current;
}

/** Calls `listener(engine)` when the engine starts or goes. Returns a function that stops it. */
export function onEqEngine(listener){
 listeners.add(listener);
 return ()=>listeners.delete(listener);
}
