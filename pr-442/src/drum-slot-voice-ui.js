import {mountPitchEnvelopeEditor} from './pitch-envelope-editor.js?v=0.157.0+20261217T184938981Z';
import {setLayoutInert} from './ui-layout.js?v=0.157.0+20261217T184938981Z';
import {drumLaneTimbre} from './drum-lane-trigger.js?v=0.157.0+20261217T184938981Z';
import {applyDrumVoiceColorTokens} from './drum-voice-colors.js?v=0.157.0+20261217T184938981Z';
import {DRUM_PITCH_OFFSET_SEMITONES} from './drum-step-sequencer.js?v=0.157.0+20261217T184938981Z';
import {mountWaveStepsEditor} from './drum-wave-steps-ui.js?v=0.157.0+20261217T184938981Z';
import {normalizeWaveSteps} from './drum-wave-steps.js?v=0.157.0+20261217T184938981Z';
import {
  DRUM_BUS_LANES,
  DRUM_VOICE_ADSR_FIELDS,
  DRUM_VOICE_PULSE_FIELDS,
  drumBusShowsPitchEnvelope,
  drumBusShowsPulse,
  drumBusWaveLabel,
  drumFactoryPresetOptions,
  drumBusEditLane,
  DRUM_HAT_EDIT_LANES,
  DRUM_WAVE_BUTTONS,
  drumWaveParts,
  toggleDrumWavePart,
} from './drum-voice-ui-policy.js?v=0.157.0+20261217T184938981Z';

const BUS_TAB_BUS = Object.freeze(['kick', 'sn', 'hat']);

function formatPitchOffsetLabel(semitones) {
  if (semitones > 0) return '+' + semitones;
  return String(semitones);
}

const BUS_TAB_LABELS = Object.freeze(['Kick', 'Snare', 'Hat']);

function factoryPresetForLane(presets, lane) {
  return presets.find(preset => preset.id === lane.presetId) ?? null;
}

/**
 * The lane's own sound for the editor: factory preset plus the lane overrides,
 * before lane level scaling (playback scales sustain and decay by level; showing
 * scaled values made every edit write a smaller value back).
 */
export function effectiveLaneTimbre(presets, lane) {
  const factory = factoryPresetForLane(presets, lane);
  if (!factory) throw new Error('Missing factory preset for lane');
  const {voice, filter} = drumLaneTimbre(factory.settings, {...lane, level: 100});
  return {voice, filter, presetName: factory.name, presetId: factory.id};
}

export function mountDrumSlotVoicePanels({
  $,
  getDrumKit,
  setDrumKit,
  factoryPresets,
  formatControlValue,
  onKitStructureChange,
  onActiveBusChange,
  onAfterRender,
  bindHelp,
} = {}) {
  if (!$ || !getDrumKit || !factoryPresets?.length) {
    throw new TypeError('mountDrumSlotVoicePanels requires $, getDrumKit, and factoryPresets');
  }

  const drumPresets = drumFactoryPresetOptions(factoryPresets);
  let activeBusIndex = 0;
  // Hat bus (SID 6): which hat lane the editor reads and writes.
  let hatEditLane = 'ch';

  function appendSlider(parent, labelText, value, min, max, step, formatFn) {
    const row = document.createElement('div');
    row.className = 'param-row';
    const label = document.createElement('span');
    label.className = 'param-label';
    label.textContent = labelText;
    const track = document.createElement('div');
    track.className = 'param-track';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    const values = document.createElement('div');
    values.className = 'param-values';
    const output = document.createElement('output');
    output.className = 'param-value base-value';
    output.textContent = formatFn(value);
    track.append(input);
    values.append(output);
    row.append(label, track, values);
    parent.append(row);
    return {row, input, output};
  }

  function commitLane(laneId, laneRow) {
    const nextKit = getDrumKit();
    const lanes = {...nextKit.lanes, [laneId]: laneRow};
    setDrumKit({...nextKit, lanes});
  }

  function renderBus(bus) {
    const kit = getDrumKit();
    // Sound, waveform, ADSR, pulse and pitch envelope belong to the edited lane;
    // pitch offset, pan, filter, model, boost and LFO are shared by the chip.
    const laneId = drumBusEditLane(bus, hatEditLane);
    const lane = kit.lanes[laneId];
    const {voice, presetId} = effectiveLaneTimbre(factoryPresets, lane);
    const card = document.createElement('article');
    card.className = 'drum-bus-card panel';
    card.dataset.drumBus = String(bus.slot);
    card.dataset.drumWave = voice.wave;
    card.id = 'drumBusPanel' + bus.slot;
    card.setAttribute('role', 'tabpanel');
    card.setAttribute('aria-labelledby', 'drumBusTab' + bus.slot);

    const title = document.createElement('h4');
    title.className = 'drum-bus-title';
    title.textContent = bus.title;
    if (bus.helpId) {
      const helpBtn = document.createElement('button');
      helpBtn.type = 'button';
      helpBtn.className = 'help-trigger';
      helpBtn.dataset.help = bus.helpId;
      helpBtn.setAttribute('aria-label', 'Help: ' + bus.title);
      helpBtn.textContent = '?';
      title.append(' ', helpBtn);
    }

    const presetLabel = document.createElement('label');
    presetLabel.className = 'drum-bus-preset';
    presetLabel.textContent = 'Sequence sound ';
    const presetSelect = document.createElement('select');
    presetSelect.setAttribute('aria-label', bus.title + ' sequence sound');
    for (const preset of drumPresets) {
      const option = document.createElement('option');
      option.value = preset.id;
      option.textContent = preset.name;
      presetSelect.append(option);
    }
    presetSelect.value = presetId;
    presetLabel.append(presetSelect);

    const meta = document.createElement('p');
    meta.className = 'drum-bus-meta';
    meta.textContent = 'Synthesis · ' + drumBusWaveLabel(voice.wave);
      const pitchLabel = document.createElement('label');
    pitchLabel.className = 'drum-bus-preset';
    pitchLabel.textContent = 'Pitch offset ';
    const pitchSelect = document.createElement('select');
    pitchSelect.setAttribute('aria-label', bus.title + ' pitch offset semitones');
    for (const step of DRUM_PITCH_OFFSET_SEMITONES) {
      const option = document.createElement('option');
      option.value = String(step);
      option.textContent = formatPitchOffsetLabel(step);
      pitchSelect.append(option);
    }
    const kitLane = getDrumKit().lanes[laneId];
    pitchSelect.value = String(kitLane.pitchOffsetSemitones ?? 0);
    pitchLabel.append(pitchSelect);

    card.append(title);
    if (bus.slot === 2) {
      // Edit CH / OH: which hat lane the controls below read and write.
      const pick = document.createElement('div');
      pick.className = 'drum-hat-edit';
      pick.setAttribute('role', 'group');
      pick.setAttribute('aria-label', 'Edit closed or open hat');
      pick.append('Edit ');
      for (const [hat, text, name] of DRUM_HAT_EDIT_LANES) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'drum-hat-edit-btn';
        button.dataset.hat = hat;
        button.textContent = text;
        button.setAttribute('aria-label', 'Edit ' + name);
        button.setAttribute('aria-pressed', String(hat === laneId));
        button.addEventListener('click', () => {
          if (hatEditLane === hat) return;
          hatEditLane = hat;
          render();
          $('drumBusPanel2')?.querySelector('.drum-hat-edit-btn[data-hat="' + hat + '"]')?.focus?.();
        });
        pick.append(button);
      }
      card.append(pick);
    }
    card.append(presetLabel, pitchLabel, meta);

    pitchSelect.addEventListener('change', () => {
      const semitones = Number(pitchSelect.value);
      if (bus.slot === 2) {
        const kitNow = getDrumKit();
        const lanes = {
          ...kitNow.lanes,
          ch: {...kitNow.lanes.ch, pitchOffsetSemitones: semitones},
          oh: {...kitNow.lanes.oh, pitchOffsetSemitones: semitones},
        };
        setDrumKit({...kitNow, lanes});
      } else {
        const laneRow = {...getDrumKit().lanes[laneId], pitchOffsetSemitones: semitones};
        commitLane(laneId, laneRow);
      }
      onKitStructureChange?.();
    });

    presetSelect.addEventListener('change', () => {
      const laneRow = {...getDrumKit().lanes[laneId], presetId: presetSelect.value};
      delete laneRow.voice;
      delete laneRow.filter;
      commitLane(laneId, laneRow);
      onKitStructureChange?.();
    });

    const grid = document.createElement('div');
    grid.className = 'drum-bus-controls';

    const commitVoice = (key, raw) => {
      const laneRow = {...getDrumKit().lanes[laneId]};
      laneRow.voice = {...(laneRow.voice ?? {}), [key]: raw};
      commitLane(laneId, laneRow);
    };

    // Waveform buttons: any non-empty mix (written as the lane's voice.wave).
    const waves = document.createElement('div');
    waves.className = 'drum-bus-waves';
    waves.setAttribute('role', 'group');
    waves.setAttribute('aria-label', bus.title + ' waveform');
    const onParts = drumWaveParts(voice.wave);
    for (const [part, label] of DRUM_WAVE_BUTTONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'drum-wave-btn';
      button.dataset.wave = part;
      button.textContent = label;
      const on = onParts.includes(part);
      button.setAttribute('aria-pressed', String(on));
      if (on && onParts.length === 1) button.title = 'At least one waveform stays on';
      button.addEventListener('click', () => {
        const current = effectiveLaneTimbre(factoryPresets, getDrumKit().lanes[laneId]).voice.wave;
        const next = toggleDrumWavePart(current, part);
        if (!next) return;
        commitVoice('wave', next);
        onKitStructureChange?.();
      });
      waves.append(button);
    }
    // Steps: the last segment of the wave group; lit while the lane's wave steps are on. UI v2
    // opens the steps pop-up from it (ui2/drum-sid-column.js); the editor is in the card below.
    const stepsButton = document.createElement('button');
    stepsButton.type = 'button';
    stepsButton.className = 'drum-wave-btn drum-wave-steps';
    stepsButton.dataset.steps = 'open';
    stepsButton.textContent = 'Steps';
    stepsButton.setAttribute('aria-haspopup', 'dialog');
    const showStepsOn = (enabled) => {
      stepsButton.dataset.on = String(enabled);
      stepsButton.setAttribute('aria-label', 'SID ' + (bus.slot + 4) + ' wave steps, ' + (enabled ? 'on' : 'off'));
    };
    showStepsOn(normalizeWaveSteps(voice.waveSteps).enabled);
    waves.append(stepsButton);
    meta.after(waves);

    for (const [prop, label, min, max, step] of DRUM_VOICE_ADSR_FIELDS) {
      const slider = appendSlider(
        grid,
        label,
        voice[prop],
        min,
        max,
        step,
        value => formatControlValue(prop, value),
      );
      // MIDI knobs find these by prop on the DRUMS page (midi-knob-control.js); the name is for
      // screen readers and the Launchkey screen.
      slider.input.dataset.drumProp = prop;
      slider.input.setAttribute('aria-label', 'SID ' + (bus.slot + 4) + ' ' + label.toLowerCase());
      slider.input.addEventListener('input', () => {
        const value = Number(slider.input.value);
        slider.output.textContent = formatControlValue(prop, value);
        commitVoice(prop, value);
      });
    }

    if (drumBusShowsPulse(voice.wave)) {
      for (const [prop, label, min, max, step] of DRUM_VOICE_PULSE_FIELDS) {
        const slider = appendSlider(
          grid,
          label,
          voice[prop],
          min,
          max,
          step,
          value => formatControlValue(prop, value),
        );
        slider.input.dataset.drumProp = prop;
        slider.input.setAttribute('aria-label', 'SID ' + (bus.slot + 4) + ' ' + label.toLowerCase());
        slider.input.addEventListener('input', () => {
          const value = Number(slider.input.value);
          slider.output.textContent = formatControlValue(prop, value);
          commitVoice(prop, value);
        });
      }
    }

    const pitchHost = document.createElement('div');
    pitchHost.className = 'drum-bus-pitch drum-bus-controls-full';
    const showPitch = drumBusShowsPitchEnvelope(voice);
    setLayoutInert(pitchHost, !showPitch);
    if (showPitch) {
      const pitchHeading = document.createElement('h5');
      pitchHeading.textContent = 'Pitch envelope';
      pitchHost.append(pitchHeading);
      const priorEnabled = Boolean(voice.pitchEnvelope?.enabled);
      mountPitchEnvelopeEditor(pitchHost, {
        getEnvelope: () => effectiveLaneTimbre(factoryPresets, getDrumKit().lanes[laneId]).voice.pitchEnvelope,
        applyEnvelope: envelope => {
          const laneRow = {...getDrumKit().lanes[laneId]};
          laneRow.voice = {...(laneRow.voice ?? {}), pitchEnvelope: envelope};
          commitLane(laneId, laneRow);
          if (Boolean(envelope?.enabled) !== priorEnabled) onKitStructureChange?.();
        },
      });
    }

    const stepsHost = document.createElement('div');
    stepsHost.className = 'drum-bus-steps drum-bus-controls-full';
    mountWaveStepsEditor(stepsHost, {
      name: 'SID ' + (bus.slot + 4) + ' ' + bus.title.toLowerCase(),
      getSteps: () => effectiveLaneTimbre(factoryPresets, getDrumKit().lanes[laneId]).voice.waveSteps,
      applySteps: (next) => {
        commitVoice('waveSteps', next);
        showStepsOn(next.enabled);
      },
    });

    const sidHost = document.createElement('div');
    sidHost.className = 'drum-bus-sid-engine';
    sidHost.dataset.drumBus = String(bus.slot);
    const sidNumber = 4 + bus.slot;
    sidHost.setAttribute('aria-label', bus.title + ' SID ' + sidNumber);

    card.append(grid, pitchHost, stepsHost, sidHost);
    bindHelp?.(card);
    return card;
  }

  function syncTabSelection(tablist) {
    const tabs = tablist.querySelectorAll('[role="tab"]');
    tabs.forEach((tab, index) => {
      const selected = index === activeBusIndex;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      tab.classList.toggle('is-active', selected);
    });
  }

  function selectBus(index) {
    if (!Number.isInteger(index) || index < 0 || index >= DRUM_BUS_LANES.length) return;
    activeBusIndex = index;
    onActiveBusChange?.(index);
    render();
  }

  function render() {
    const tablist = $('drumBusTablist');
    const host = $('drumSlotVoices');
    if (!host || !tablist) return;

    applyDrumVoiceColorTokens($('drumPanel'));

    tablist.replaceChildren();
    DRUM_BUS_LANES.forEach((bus, index) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'drum-bus-tab';
      tab.id = 'drumBusTab' + bus.slot;
      tab.dataset.bus = BUS_TAB_BUS[index] ?? 'kick';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'drumBusPanel' + bus.slot);
      tab.textContent = BUS_TAB_LABELS[index] ?? bus.title;
      tab.addEventListener('click', () => selectBus(index));
      tablist.append(tab);
    });
    syncTabSelection(tablist);

    host.replaceChildren();
    DRUM_BUS_LANES.forEach((bus, index) => {
      const panel = renderBus(bus);
      const selected = index === activeBusIndex;
      panel.hidden = !selected;
      panel.classList.toggle('is-active-drum-bus', selected);
      host.append(panel);
    });
    host.dataset.activeBus = BUS_TAB_BUS[activeBusIndex] ?? 'kick';
    onAfterRender?.();
  }

  render();
  return {
    render,
    syncFromKit: render,
    selectBus,
    getActiveBusIndex: () => activeBusIndex,
    getHatEditLane: () => hatEditLane,
    setHatEditLane(lane) {
      if (lane !== 'ch' && lane !== 'oh') return;
      hatEditLane = lane;
      render();
    },
  };
}