import {
  WAVE_STEP_MAX, WAVE_STEP_MS, WAVE_STEP_THEN, WAVE_STEP_WAVES, normalizeWaveSteps,
} from './drum-wave-steps.js?v=0.162.0+20261218T141512338Z';

// v1 controls for a drum lane's wave steps (drum-wave-steps.js), in the bus card under the
// pitch envelope. UI v2 adopts them into the DRUMS steps pop-up (ui2/drum-sheet.js). Every
// edit writes the lane at once; nothing here rebuilds the card, so a drag is never cut short.

const WAVE_NAMES = Object.freeze({triangle: 'Triangle', sawtooth: 'Saw', square: 'Pulse', noise: 'Noise'});
const THEN_NAMES = Object.freeze({lane: 'Lane wave', hold: 'Hold last step'});
export const formatStepPitch = (value) => (value > 0 ? '+' : '') + Math.round(value);

/**
 * @param {HTMLElement} host
 * @param {object} options getSteps() → the lane's waveSteps; applySteps(next); name ('SID 4 kick');
 *   laneLabel: the Then option that goes back to the sound's own wave ('Lane wave' on drums)
 * @returns {{element:HTMLElement, sync():void}}
 */
export function mountWaveStepsEditor(host, {getSteps, applySteps, name = 'Drum', laneLabel = THEN_NAMES.lane, doc = globalThis.document} = {}) {
  const el = (tag, className = '', text = '') => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const read = () => normalizeWaveSteps(getSteps?.());
  const write = (change) => {
    const next = normalizeWaveSteps({...read(), ...change});
    applySteps?.(next);
    sync(next);
  };
  const writeStep = (index, change) => {
    const current = read();
    write({steps: current.steps.map((step, i) => (i === index ? {...step, ...change} : step))});
  };

  const set = el('fieldset', 'drum-steps');
  set.append(el('legend', '', 'Wave steps'));
  const on = el('button', 'drum-steps-on');
  on.type = 'button';
  on.dataset.stepsProp = 'enabled';
  on.setAttribute('aria-label', name + ' wave steps on');
  on.textContent = 'On';
  on.addEventListener('click', () => write({enabled: !read().enabled}));

  const select = (prop, label, options) => {
    const node = el('select');
    node.dataset.stepsProp = prop;
    node.setAttribute('aria-label', name + ' wave steps ' + label);
    for (const [value, text] of options) {
      const option = el('option', '', text);
      option.value = String(value);
      node.append(option);
    }
    node.addEventListener('change', () => write({[prop]: prop === 'then' ? node.value : Number(node.value)}));
    return node;
  };
  const count = select('count', 'count', Array.from({length: WAVE_STEP_MAX}, (_, i) => [i + 1, String(i + 1)]));
  const length = select('stepMs', 'step length', WAVE_STEP_MS.map((ms) => [ms, ms + ' ms']));
  const then = select('then', 'then', WAVE_STEP_THEN.map((value) => [value, value === 'lane' ? laneLabel : THEN_NAMES[value]]));
  const top = el('div', 'drum-steps-top');
  top.append(on, count, length, then);

  const rows = [];
  const list = el('div', 'drum-steps-list');
  for (let index = 0; index < WAVE_STEP_MAX; index++) {
    const label = name + ' step ' + (index + 1);
    const row = el('div', 'drum-step');
    row.dataset.step = String(index);
    const waves = el('div', 'drum-step-waves');
    waves.setAttribute('role', 'group');
    waves.setAttribute('aria-label', label + ' wave');
    for (const wave of WAVE_STEP_WAVES) {
      const button = el('button', 'drum-step-wave', WAVE_NAMES[wave]);
      button.type = 'button';
      button.dataset.wave = wave;
      button.setAttribute('aria-label', label + ' ' + WAVE_NAMES[wave].toLowerCase());
      button.addEventListener('click', () => writeStep(index, {wave}));
      waves.append(button);
    }
    const range = (prop, min, max, what) => {
      const input = el('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = '1';
      input.dataset.stepProp = prop;
      input.setAttribute('aria-label', label + ' ' + what);
      input.addEventListener('input', () => writeStep(index, {[prop]: Number(input.value)}));
      return input;
    };
    const pitch = range('semitones', -48, 48, 'pitch, semitones');
    const pulse = range('pulse', 0, 100, 'pulse width');
    const gate = el('button', 'drum-step-gate', 'Gate');
    gate.type = 'button';
    gate.dataset.stepProp = 'gate';
    gate.setAttribute('aria-label', label + ' gate');
    gate.addEventListener('click', () => writeStep(index, {gate: !read().steps[index].gate}));
    row.append(waves, pitch, pulse, gate);
    list.append(row);
    rows.push({row, waves, pitch, pulse, gate});
  }
  set.append(top, list);
  host.append(set);

  function sync(value = read()) {
    on.setAttribute('aria-pressed', String(value.enabled));
    count.value = String(value.count);
    length.value = String(value.stepMs);
    then.value = value.then;
    rows.forEach((r, index) => {
      const step = value.steps[index];
      // Steps past the count stay in place, dimmed: they keep their values for later.
      r.row.dataset.used = String(index < value.count);
      for (const button of r.waves.children) button.setAttribute('aria-pressed', String(button.dataset.wave === step.wave));
      if (r.pitch.value !== String(step.semitones)) r.pitch.value = String(step.semitones);
      if (r.pulse.value !== String(step.pulse)) r.pulse.value = String(step.pulse);
      r.gate.setAttribute('aria-pressed', String(step.gate));
    });
    set.dispatchEvent(new CustomEvent('drum-steps-change', {bubbles: true, detail: value}));
  }
  sync();
  return {element: set, sync};
}
