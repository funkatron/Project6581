// The audio clock plays the drums and the arps (steps 3c, G3 and G5b). There is no setting for it:
// the page's own timers play only when the sequencer modules did not load in the worklet, or
// failed their self-test. `support` is the worklet's sequencer-support report, or null before
// the engine starts.

const DRUMS_VERSION=6,ARPS_VERSION=11;

/**
 * Why the page's timers play instead of the audio clock: 'starting' (no report yet),
 * 'not-loaded', 'self-test' or 'old-version'. null when the audio clock can play.
 */
function pageClockReason(support,version){
 if(!support)return 'starting';
 if(support.available!==true)return 'not-loaded';
 if(support.selfTest?.ok!==true)return 'self-test';
 return Number(support.version)>=version?null:'old-version';
}
export const drumsPageClockReason=support=>pageClockReason(support,DRUMS_VERSION);
export const arpsPageClockReason=support=>pageClockReason(support,ARPS_VERSION);
