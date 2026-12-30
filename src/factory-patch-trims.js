/**
 * The Synth trim of every factory patch, in dB (agents/level-retune-plan.md, L3), so the patches
 * match each other in loudness and hold their own against the drum kits. preset-library.js puts each
 * on its patch.
 *
 * Measured with scripts/level-survey.mjs, two to four runs on 2026-12-25, one held note and one held
 * triad per patch: the smaller of what brings the louder take to the target loudness (loudest 400 ms,
 * K-weighted, the runs averaged) and what brings the highest peak of all runs to the ceiling:
 *
 *   SFX and Drums     -20 dBFS, peaks at -6: the kits' own figures
 *   everything else   -16 dBFS, peaks at -3: at the kits' loudness a held note peaks near -12 and
 *                     sounded too quiet against the drums (Edward, 2026-12-25)
 *
 * Short sounds are set by their peak, the rest by loudness. A sound change that moves a patch's level, or a new patch,
 * needs its trim measured again: node scripts/level-survey.mjs --ids <id> --trims
 */

/**
 * The most a factory patch is lifted (Edward, 2026-12-25). Some very short drum and SFX
 * sounds want more, but a trim also lifts the pops a chip makes when its settings change.
 */
export const FACTORY_SYNTH_TRIM_MAX_DB=12;
export const FACTORY_SYNTH_TRIM_DB=Object.freeze({
 'init':-1.7,
 'showcase-galway-epic':-1.6,
 'showcase-hubbard-commando':2.3,
 'showcase-hubbard-monty':5.4,
 'showcase-huelsbeck-deep':1.1,
 'showcase-hubbard-sanxion':3.7,
 'showcase-follin-ghouls':-0.3,
 'showcase-tel-myth':2.5,
 'showcase-daglish-gauntlet':0.7,
 'showcase-whittaker-chain':2.3,
 'showcase-gray-ninja':2,
 'showcase-fredgray-cauldron':-0.1,
 'showcase-tel-lotus':0.6,
 'showcase-maniacs-speedball':5,
 'showcase-knight-rider':1.9,
 'showcase-airwolf':3.1,
 'showcase-miami-vice':0.6,
 'showcase-a-team':0.9,
 'showcase-vangelis-blade':2.3,
 'showcase-faltermeyer-axel':1.1,
 'deep-bass':3.1,
 'arcade-lead':7.4,
 'chiptune-pluck':12,
 'pulsing-pad':2.8,
 'complex-layer-pad':2.6,
 'complex-layer-bass':3.8,
 'complex-layer-lead':3.9,
 'complex-layer-brass':3.5,
 'complex-layer-wash':11.1,
 'complex-layer-nexus':3.1,
 'complex-layer-commando':4.7,
 'complex-layer-turrican':4,
 'complex-layer-synthpop':2.8,
 'complex-layer-firestart':4.5,
 'soft-flute':8.9,
 'filter-motion':5.9,
 'sfx-laser-zap':9.1,
 'sfx-phaser-blast':12,
 'sfx-coin-pickup':11.1,
 'sfx-power-up':3.8,
 'sfx-game-over':9.3,
 'sfx-explosion-boom':4.3,
 'sfx-alarm-siren':3,
 'sfx-ui-confirm':11.3,
 'sfx-ui-error':10.9,
 'sfx-whoosh':12,
 'sfx-jump':10.6,
 'sfx-hit-damage':12,
 'sfx-door-slide':12,
 'sfx-teleport':5.1,
 'sfx-engine-rev':7.4,
 'sfx-countdown-tick':11.3,
 'sfx-laser-fall':8.9,
 'tight-pulse-bass':12,
 'shimmer-pwm-keys':7.1,
 'bright-pulse-lead':6.8,
 'noise-snare':11.4,
 'pwm-drive-bass':9.6,
 'filtered-saw-bass':12,
 'hollow-square-bass':12,
 'octave-runner-bass':9.7,
 'warm-triangle-bass':10.7,
 'dive-bass':10.3,
 'chip-pluck-keys':12,
 'bell-keys':9.6,
 'chord-stab-keys':12,
 'organ-keys':4.2,
 'slow-glass-pad':6.9,
 'nasal-pwm-lead':11,
 'smooth-legato-lead':8.9,
 'tremolo-pulse-lead':6,
 'octave-chase-lead':8.5,
 'filtered-saw-lead':11.8,
 'scoop-lead':6.8,
 'low-thud-kick':9.4,
 'closed-noise-hat':12,
 'open-noise-hat':11.5,
 'noise-clap':12,
 'low-tom':10.3,
 'pulse-kick':5.1,
 'clean-kick':9.6,
 'clean-snare':11.6,
 'rimshot':12,
 'metal-hat-closed':12,
 'metal-hat-open':12,
 'mid-tom':10.4,
 'high-tom':10.5,
 'sweep-kick':9.4,
 'tracker-steps-lead':3.1,
 'step-arp-keys':0.8,
 'noise-pluck-bass':4.1,
 'glitch-stutter':3,
 'arcade-tom':2.5,
 'pwm-sweep-lead':-3.7
});
