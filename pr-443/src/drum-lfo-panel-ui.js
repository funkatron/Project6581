import {LFO_WAVES} from './lfo-modulation.js?v=0.160.0+20261218T033718707Z';

/** Drum LFO targets (no global detune / PWM rate controls on this tab). */
export const DRUM_LFO_TARGET_ORDER = [
  'cutoff', 'resonance', 'volume', 'pan', 'pulse', 'attack', 'decay', 'sustain', 'release',
];

function appendSliderRow(parent, labelText, input, formatValue) {
  const row = document.createElement('div');
  row.className = 'param-row lfo-slider-row';
  const label = document.createElement('span');
  label.className = 'param-label';
  label.textContent = labelText;
  const track = document.createElement('div');
  track.className = 'param-track';
  const values = document.createElement('div');
  values.className = 'param-values';
  const output = document.createElement('output');
  output.className = 'param-value base-value';
  output.textContent = formatValue(input);
  track.append(input);
  values.append(output);
  row.append(label, track, values);
  parent.append(row);
  return {row, output};
}

const DRUM_SIDS = [4, 5, 6];

/**
 * Drum LFOs (E1): one per drum SID. The On switches for SID 4, 5 and 6 are
 * always shown (#drumLfoOn0–2); the rest of the panel edits the SID of the
 * selected drum bus tab (getActiveIndex). The UI v2 DRUMS page and drum sound
 * editor adopt these controls and re-adopt on `drum-lfo-rendered`.
 */
export function mountDrumLfoPanel({$, drumLfoStates, getActiveIndex = () => 0, lfoTargetNames, syncedRates, getLfoTargets, onChange, bindHelp} = {}) {
  if (!$ || !Array.isArray(drumLfoStates) || drumLfoStates.length !== 3) {
    throw new TypeError('mountDrumLfoPanel requires $ and three drumLfoStates');
  }

  function renderDrumLfo() {
    const root = $('drumLfoControls');
    if (!root) return;
    root.replaceChildren();
    const active = Math.max(0, Math.min(2, Number(getActiveIndex()) || 0));
    const sid = DRUM_SIDS[active];
    const group = document.createElement('fieldset');
    group.className = 'lfo-controls drum-lfo-block';
    group.dataset.sid = String(sid);
    const legend = document.createElement('legend');
    legend.textContent = 'Drum LFOs · SID ' + sid + ' shown';
    group.append(legend);

    // On, per SID.
    const ons = document.createElement('div');
    ons.className = 'drum-lfo-ons';
    ons.setAttribute('role', 'group');
    ons.setAttribute('aria-label', 'Drum LFO on, per SID');
    DRUM_SIDS.forEach((n, index) => {
      const row = document.createElement('label');
      row.textContent = 'SID ' + n + ' On ';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = 'drumLfoOn' + index;
      input.checked = Boolean(drumLfoStates[index].enabled);
      // The UI v2 Drum SID column shows each LFO's wave on its LFO chip.
      input.dataset.wave = String(drumLfoStates[index].wave);
      input.setAttribute('aria-label', 'Drum LFO On, SID ' + n);
      input.addEventListener('change', () => {
        drumLfoStates[index].enabled = input.checked;
        onChange?.();
      });
      row.append(input);
      ons.append(row);
    });
    group.append(ons);

    const sliderGrid = document.createElement('div');
    sliderGrid.className = 'lfo-slider-grid';
    const lfo = drumLfoStates[active];
    const fields = [
      ['sync', 'Sync'],
      ['wave', 'Wave'],
      ['target', 'Target'],
      ['rate', 'Rate'],
      ['depth', 'Depth'],
    ];
    for (const [prop, label] of fields) {
      const row = document.createElement('label');
      row.textContent = label + ' ';
      const isSwitch = prop === 'sync';
      const isSelect = prop === 'wave' || prop === 'target' || (prop === 'rate' && lfo.sync);
      const input = document.createElement(isSelect ? 'select' : 'input');
      if (isSwitch) {
        input.type = 'checkbox';
        input.checked = Boolean(lfo[prop]);
      } else if (isSelect) {
        const lfoTargets = getLfoTargets?.(active) ?? DRUM_LFO_TARGET_ORDER;
        const choices =
          prop === 'wave' ? LFO_WAVES :
          prop === 'target' ? lfoTargets :
          syncedRates;
        choices.forEach(value => {
          const option = document.createElement('option');
          option.value = String(prop === 'rate' ? value.value : value);
          option.textContent =
            prop === 'rate' ? value.label :
            prop === 'target' ? (lfoTargetNames[value] || value) :
            value;
          input.append(option);
        });
        if (prop === 'target' && !lfoTargets.includes(lfo.target)) lfo.target = lfoTargets[0];
        input.value = String(prop === 'rate' ? lfo.syncDivision : lfo[prop]);
      } else {
        input.type = 'range';
        input.min = prop === 'rate' ? '0.05' : '0';
        input.max = prop === 'rate' ? '20' : '100';
        input.step = prop === 'rate' ? '0.05' : '1';
        input.value = prop === 'rate' ? lfo.rate : lfo.depth * 100;
      }
      input.setAttribute(
        'aria-label',
        'Drum LFO ' + label + (prop === 'rate' ? (lfo.sync ? ' division' : ' Hz') : '') + ', SID ' + sid,
      );
      if (isSwitch || isSelect) {
        input.addEventListener('change', () => {
          if (isSwitch) lfo[prop] = input.checked;
          else if (prop === 'rate' && lfo.sync) lfo.syncDivision = Number(input.value);
          else lfo[prop] = isSelect ? input.value : Number(input.value);
          if (prop === 'wave') {
            const on = $('drumLfoOn' + active);
            if (on) on.dataset.wave = input.value;
          }
          if (prop === 'sync') renderDrumLfo();
          onChange?.();
        });
        row.append(input);
        group.append(row);
        continue;
      }
      const {output} = appendSliderRow(
        sliderGrid,
        label,
        input,
        inp => (prop === 'rate' ? Number(inp.value).toFixed(2) + ' Hz' : inp.value + '%'),
      );
      input.addEventListener('input', () => {
        if (prop === 'depth') lfo.depth = Number(input.value) / 100;
        else lfo[prop] = Number(input.value);
        output.textContent = prop === 'rate' ? Number(input.value).toFixed(2) + ' Hz' : input.value + '%';
        onChange?.();
      });
    }
    if (sliderGrid.childElementCount) group.append(sliderGrid);
    root.append(group);
    bindHelp?.(root);
    // UI v2 (src/ui2/page-drums.js, drum-sheet.js) re-adopts on this event.
    root.dispatchEvent?.(new Event('drum-lfo-rendered'));
  }

  renderDrumLfo();
  return {renderDrumLfo};
}