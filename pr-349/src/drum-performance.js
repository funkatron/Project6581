import {DRUM_STEP_COUNT} from './drum-step-sequencer.js?v=0.105.1+20261212T123642685Z';
import {createGridTimer} from './grid-timer.js?v=0.105.1+20261212T123642685Z';
import {drumStep} from './sequencer-steps.js?v=0.105.1+20261212T123642685Z';
import {stepMilliseconds} from './arp-composition.js?v=0.105.1+20261212T123642685Z';
import {drumBpm} from './drum-lane-trigger.js?v=0.105.1+20261212T123642685Z';
import {drumSequence} from './transport-state.js?v=0.105.1+20261212T123642685Z';
import {formatBpm} from './midi-clock-follow.js?v=0.105.1+20261212T123642685Z';

/**
 * "Worklet drum timing": the page asks the worklet to play steps from this far
 * ahead, because its start message can arrive late (iPad −5 to −11 ms, CI WebKit
 * down to −64 ms). The page's own step clock starts with the same delay so the
 * grid highlight and the shadow comparison stay on the same steps.
 */
export const WORKLET_DRUM_LEAD_MS = 50;

const RATE_LABEL = {0.25: '1/1', 0.5: '1/2', 1: '1/4', 2: '1/8', 4: '1/16', 8: '1/32', 16: '1/64', 32: '1/128'};

export function drumStepIntervalMs(sequence, masterBpm) {
  const bpm = drumBpm(sequence, masterBpm);
  const rate = Number(sequence.rate);
  if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('Invalid drum rate');
  return stepMilliseconds(bpm, rate);
}

export function mountDrumPerformance({
  $,
  drum,
  transport,
  triggerDrumStep,
  stopDrumVoices,
  refreshPresetDirty,
  onTransportChange,
  onStep,
  onDrumStart,
  shadow,
  // True when the worklet should play the drums (Prefs → Worklet drum timing,
  // and the worklet modules loaded). Read at each start/restart.
  workletDrums = () => false,
  leadMs = WORKLET_DRUM_LEAD_MS,
  // The running arp grid timer when the drums should share its phase (arps running, both on
  // the master BPM), else null. Drum starts/restarts then wait for the next arp step.
  arpGrid = () => null,
  // MIDI clock as the tempo source (midi-clock-follow.js): {stepMs(rate), follow, release, poll}.
  // stepMs() is null at the internal tempo, and then nothing below changes. Only a
  // sequence with Sync on follows it (its own local BPM stays its own).
  tempoClock = null,
  // Injectable for tests. now() is in milliseconds.
  now = () => performance.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = id => clearTimeout(id),
}) {
  if (!$) throw new TypeError('mountDrumPerformance requires $');
  if (!transport) throw new TypeError('mountDrumPerformance requires transport');

  const liveSequence = () => drumSequence(transport.getState());
  /** One step at the MIDI clock's tempo, or null: use the master or local BPM. */
  const clockStepMs = seq => (seq.sync !== false ? tempoClock?.stepMs?.(seq.rate) ?? null : null);
  /** Adds the step length to a worklet message while the MIDI clock sets the tempo. */
  const withStepMs = (message, stepMs) => (stepMs === null ? message : {...message, stepMs});
  function followClock(seq) {
    if (!tempoClock) return;
    if (seq.sync !== false) tempoClock.follow?.('drum', gridTimer, seq.rate);
    else tempoClock.release?.('drum');
  }

  function setTransportLabel(running) {
    const run = $('drumSeqRun');
    const stop = $('drumSeqStop');
    if (run) {
      run.textContent = running ? '▶ Previewing' : '▶ Preview';
      run.setAttribute('aria-pressed', String(running));
      run.disabled = false;
    }
    if (stop) stop.disabled = false;
    onTransportChange?.(running);
  }

  function updateStatus(running, stepIndex) {
    const status = $('drumStatus');
    if (!status) return;
    const seq = liveSequence();
    const rateLabel = RATE_LABEL[seq.rate] ?? '1/16';
    // While the MIDI clock sets the steps, its tempo (127.5), not the master BPM.
    const ext = clockStepMs(seq);
    const bpm = ext !== null ? formatBpm(60000 / (ext * Number(seq.rate))) : drumBpm(seq, transport.masterBpm);
    status.dataset.bpm = String(bpm);
    status.dataset.tempoSource = ext !== null ? 'midi-clock' : 'internal';
    const step = running ? ' step ' + ((stepIndex % DRUM_STEP_COUNT) + 1) : '';
    status.textContent =
      (running ? 'Drum preview · ' + bpm + ' BPM · ' + rateLabel + step : '16 steps · 4 lanes · stopped');
  }

  // Steps follow the grid (see grid-timer.js): a busy page delays a step at most
  // until the page is free; passed steps are skipped instead of dragging the groove.
  const gridTimer = createGridTimer({now, setTimer, clearTimer});
  function onGridStep({n, skipped, nextAt}) {
    if (skipped > 0) drum.step = (drum.step + skipped) % DRUM_STEP_COUNT;
    drumTick({n, skipped});
    tempoClock?.poll?.(now());
    // Keep the worklet's drum grid on the page clock (it can lose time when audio stalls).
    if (drum.worklet && drum.running && Number.isFinite(nextAt)) {
      const external = clockStepMs(liveSequence()) !== null;
      shadow?.sync?.(withStepMs({n: n + 1, delayMs: nextAt - now()}, external ? gridTimer.ms : null));
    }
  }

  function drumTick({n, skipped = 0} = {}) {
    const {clock, index, hits} = drumStep({step: drum.step}, {sequence: liveSequence()});
    drum.step = clock.step;
    shadow?.tick({index, hits, n, skipped});
    triggerDrumStep(hits);
    onStep?.(index);
    updateStatus(true, index);
  }

  function drumStop({resetStep = true} = {}) {
    gridTimer.stop();
    tempoClock?.release?.('drum');
    drum.timer = null;
    drum.running = false;
    drum.worklet = false;
    shadow?.stop();
    if (resetStep) drum.step = 0;
    stopDrumVoices();
    onStep?.(-1);
    setTransportLabel(false);
    updateStatus(false, 0);
  }

  /**
   * Starts from step 1. For MIDI start and continue: `step` (0–15) starts there
   * instead, and `delayMs` puts the first step that far from now, with no worklet
   * lead and no arp phase lock (the MIDI clock decides where the step goes).
   */
  function drumStart({step = null, delayMs: forcedDelayMs = null} = {}) {
    drumStop({resetStep: true});
    if (Number.isInteger(step)) drum.step = ((step % DRUM_STEP_COUNT) + DRUM_STEP_COUNT) % DRUM_STEP_COUNT;
    drum.running = true;
    drum.worklet = Boolean(shadow) && workletDrums() === true;
    setTransportLabel(true);
    const seq = liveSequence();
    const clockMs = clockStepMs(seq);
    const ms = clockMs ?? drumStepIntervalMs(seq, transport.masterBpm);
    drum.timer = gridTimer;
    if (forcedDelayMs !== null) {
      shadow?.run(withStepMs({step: drum.step, delayMs: forcedDelayMs, play: drum.worklet}, clockMs));
      gridTimer.start({ms, onStep: onGridStep, delayMs: forcedDelayMs});
    } else if (drum.worklet) {
      const delayMs = arpGrid()?.delayToGrid(leadMs) ?? leadMs;
      shadow.run(withStepMs({step: drum.step, delayMs, play: true}, clockMs));
      gridTimer.start({ms, onStep: onGridStep, delayMs});
    } else {
      // Phase lock: first step on the next arp step (now, if one is due now).
      const lockMs = arpGrid()?.delayToGrid(0) ?? null;
      if (lockMs !== null && lockMs >= 0.5) {
        shadow?.run(withStepMs({step: drum.step, delayMs: lockMs}, clockMs));
        gridTimer.start({ms, onStep: onGridStep, delayMs: lockMs});
      } else {
        shadow?.run(withStepMs({step: drum.step, delayMs: 0}, clockMs));
        gridTimer.start({ms, onStep: onGridStep, immediate: true});
      }
    }
    followClock(seq);
    onDrumStart?.();
    refreshPresetDirty?.();
  }

  function drumRestartIfRunning() {
    if (!drum.running) return;
    drumStop({resetStep: false});
    drum.running = true;
    drum.worklet = Boolean(shadow) && workletDrums() === true;
    setTransportLabel(true);
    const seq = liveSequence();
    const clockMs = clockStepMs(seq);
    const ms = clockMs ?? drumStepIntervalMs(seq, transport.masterBpm);
    // Keep the step; the next tick is one new interval from now (worklet: at least the lead).
    const unlocked = drum.worklet ? Math.max(ms, leadMs) : ms;
    // Phase lock: the next arp step at least the worklet lead away instead.
    const delayMs = arpGrid()?.delayToGrid(drum.worklet ? leadMs : 0) ?? unlocked;
    shadow?.run(withStepMs({step: drum.step, delayMs, play: drum.worklet}, clockMs));
    drum.timer = gridTimer;
    gridTimer.start({ms, onStep: onGridStep, delayMs});
    followClock(seq);
    updateStatus(true, drum.step);
  }

  $('drumBpm')?.addEventListener('input', () => {
    const out = $('drumBpmValue');
    if (out) out.textContent = $('drumBpm').value;
  });

  $('drumSeqRun')?.addEventListener('click', () => drumStart());
  $('drumSeqStop')?.addEventListener('click', () => {
    drumStop();
    refreshPresetDirty?.();
  });
  for (const id of ['drumRate', 'drumSync', 'drumBpm', 'masterBpm']) {
    $(id)?.addEventListener('input', () => drumRestartIfRunning());
    $(id)?.addEventListener('change', () => drumRestartIfRunning());
  }

  setTransportLabel(false);
  updateStatus(false, 0);

  /** The running drum grid timer (for the arps' phase lock), else null. */
  const drumGrid = () => (drum.running && gridTimer.running ? gridTimer : null);

  return {drumStart, drumStop, drumRestartIfRunning, drumTick, drumGrid};
}