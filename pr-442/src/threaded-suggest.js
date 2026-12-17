// Suggest threaded render when the audio clock keeps falling behind (dropout watch).
// The suggestion only offers: threaded render changes only when the player taps Turn on.
// Shown at most once per session, never while threaded render is on or the engine is busy.

export const SUGGEST_MIN_SECONDS=4;
export const SUGGEST_MAX_CLOCK=0.9;

/**
 * @param {object} o run {seconds, clockRatio} from the dropout watch; threaded true when on;
 *   busy true while recording or the engine restarts; done true once shown or dismissed
 */
export function shouldSuggestThreaded({run,threaded=false,busy=false,done=false}={}){
 if(done||threaded||busy||!run)return false;
 return run.seconds>=SUGGEST_MIN_SECONDS&&run.clockRatio<=SUGGEST_MAX_CLOCK;
}

const TEXT={
 message:ms=>'Audio is falling behind on this device. Threaded render can keep up; sound comes about '+ms+' ms later.',
 accept:'Turn on',
 decline:'Not now'
};

/**
 * The notice (the shared black notice at the bottom of the screen). Returns {offer(run), hide()}.
 * accept() turns threaded render on; trace(type, details) logs what the player chose.
 */
export function mountThreadedSuggest({doc=globalThis.document,isThreaded,isBusy,leadMs,accept,trace=()=>{}}){
 const note=doc.createElement('div');
 note.className='ss-shell-note';
 note.setAttribute('role','status');
 note.hidden=true;
 const text=doc.createElement('span');
 const yes=doc.createElement('button');yes.type='button';yes.textContent=TEXT.accept;
 const no=doc.createElement('button');no.type='button';no.textContent=TEXT.decline;
 note.append(text,yes,no);
 doc.body.append(note);
 let done=false;
 const close=choice=>{done=true;note.hidden=true;if(choice)trace('threaded-suggest',{choice})};
 yes.addEventListener('click',()=>{close('turn-on');accept()});
 no.addEventListener('click',()=>close('not-now'));
 return {
  offer(run){
   if(!shouldSuggestThreaded({run,threaded:isThreaded(),busy:isBusy(),done})||!note.hidden)return false;
   text.textContent=TEXT.message(leadMs());
   note.hidden=false;
   trace('threaded-suggest',{choice:'shown',seconds:+run.seconds.toFixed(1),clockRatio:+run.clockRatio.toFixed(3)});
   return true;
  },
  hide(){if(!note.hidden)note.hidden=true},
  get open(){return !note.hidden}
 };
}
