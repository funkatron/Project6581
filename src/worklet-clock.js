// The audio clock plays the drums and the arps (steps 3c, G3 and G5b). There is no setting for it.
// When the sequencer modules did not load in the worklet, or failed their self-test, the page's own
// timer plays the drums, and the arps do not play: the app says so. `support` is the worklet's
// sequencer-support report, or null before the engine starts.

const DRUMS_VERSION=6,ARPS_VERSION=11;

/**
 * Why the audio clock cannot play: 'starting' (no report yet), 'not-loaded', 'self-test' or
 * 'old-version'. null when it can.
 */
function unavailableReason(support,version){
 if(!support)return 'starting';
 if(support.available!==true)return 'not-loaded';
 if(support.selfTest?.ok!==true)return 'self-test';
 return Number(support.version)>=version?null:'old-version';
}
export const drumsPageClockReason=support=>unavailableReason(support,DRUMS_VERSION);
export const arpsUnavailableReason=support=>unavailableReason(support,ARPS_VERSION);
