import {bindHelpGesture} from './ui-help-gesture.js?v=0.157.0+20261217T184938981Z';
import {
  DRUM_LANE_COUNT,
  DRUM_LANE_IDS,
  DRUM_STEP_COUNT,
  defaultDrumSequence,
  validateDrumSequence,
} from './drum-step-sequencer.js?v=0.157.0+20261217T184938981Z';

const LANE_LABEL = {
  kick: 'Kick',
  sn: 'Sn',
  ch: 'CH',
  oh: 'OH',
};

const LANE_HELP = {
  kick: 'drum-lane-kick',
  sn: 'drum-lane-sn',
  ch: 'drum-lane-ch',
  oh: 'drum-lane-oh',
};

/** SID 4 voice slot colors (mixer strip / rail). */
const LANE_VOICE_RAIL = {
  kick: ['drum-lane-rail--v1'],
  sn: ['drum-lane-rail--v2'],
  ch: ['drum-lane-rail--hat'],
  oh: ['drum-lane-rail--hat'],
};

function syncLaneLevelReadout(head, levelInput, readout) {
  const level = Number(levelInput.value);
  if (readout) readout.textContent = String(level);
  head.classList.toggle('is-muted', level <= 0);
  levelInput.setAttribute('aria-valuenow', String(level));
}

function bindLaneLevelInput({
  head,
  laneId,
  kit,
  level,
  readout,
  getDrumKit,
  setDrumKit,
  onPatternChange,
}) {
  level.value = String(kit.lanes[laneId]?.level ?? 80);
  level.setAttribute('aria-label', (LANE_LABEL[laneId] ?? laneId) + ' level');
  level.addEventListener('input', () => {
    const kitNow = getDrumKit();
    const nextLevel = Number(level.value);
    setDrumKit({
      ...kitNow,
      lanes: {...kitNow.lanes, [laneId]: {...kitNow.lanes[laneId], level: nextLevel}},
    });
    if (head.classList.contains('drum-lane-head--hat-stack')) {
      const lanes = getDrumKit().lanes;
      head.classList.toggle(
        'is-muted',
        (lanes.ch?.level ?? 0) <= 0 && (lanes.oh?.level ?? 0) <= 0,
      );
    } else {
      syncLaneLevelReadout(head, level, readout);
    }
    readout.textContent = String(nextLevel);
    level.setAttribute('aria-valuenow', String(nextLevel));
    onPatternChange?.();
  });
  syncLaneLevelReadout(head, level, readout);
}

function buildLaneMixerRow(laneId, ctx) {
  const {kit, getDrumKit, setDrumKit, onPatternChange, help$, headForMute} = ctx;
  const row = document.createElement('div');
  row.className = 'drum-lane-mixer-row';

  const title = document.createElement('span');
  title.className = 'drum-lane-label';
  title.textContent = LANE_LABEL[laneId] ?? laneId;
  title.tabIndex = 0;
  title.dataset.helpId = LANE_HELP[laneId] ?? 'drum-voice-allocation';
  title.setAttribute('role', 'button');
  title.setAttribute(
    'aria-label',
    (LANE_LABEL[laneId] ?? laneId) + ' lane — long-press for voice help',
  );
  bindHelpGesture(title, {helpId: LANE_HELP[laneId] ?? 'drum-voice-allocation', $: help$});

  const mixer = document.createElement('div');
  mixer.className = 'drum-lane-mixer';
  const levelStack = document.createElement('span');
  levelStack.className = 'slider-stack drum-lane-level-stack';
  const level = document.createElement('input');
  level.type = 'range';
  level.className = 'drum-lane-level';
  level.min = '0';
  level.max = '100';
  level.step = '1';
  const readout = document.createElement('output');
  readout.className = 'drum-lane-level-readout';
  readout.setAttribute('aria-hidden', 'true');

  bindLaneLevelInput({
    head: headForMute,
    laneId,
    kit,
    level,
    readout,
    getDrumKit,
    setDrumKit,
    onPatternChange,
  });

  levelStack.append(level);
  mixer.append(levelStack, readout);
  row.append(title, mixer);
  if (ctx.mixButtons) row.append(buildMuteSolo(laneId, ctx));
  return row;
}

/** Small M / S toggles. State lives in the transport; syncMix() redraws every lane. */
function buildMuteSolo(laneId, {getDrumMix, setDrumMute, setDrumSolo, syncMix, mixButtons}) {
  const group = document.createElement('span');
  group.className = 'drum-lane-ms';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', (LANE_LABEL[laneId] ?? laneId) + ' mute and solo');
  for (const [kind, text, label, set] of [
    ['mute', 'M', 'Mute', setDrumMute],
    ['solo', 'S', 'Solo', setDrumSolo],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'drum-lane-ms-btn drum-lane-ms-btn--' + kind;
    button.textContent = text;
    button.dataset.lane = laneId;
    button.dataset.kind = kind;
    button.setAttribute('aria-label', label + ' ' + (LANE_LABEL[laneId] ?? laneId));
    button.title = label + ' ' + (LANE_LABEL[laneId] ?? laneId);
    button.addEventListener('click', () => {
      set?.(laneId, !getDrumMix()[kind][laneId]);
      syncMix();
    });
    mixButtons.push(button);
    group.append(button);
  }
  return group;
}

function buildMergedHatLaneHead(gridRowStart, ctx) {
  const {kit} = ctx;
  const head = document.createElement('div');
  head.className = 'drum-lane-head drum-lane-head--hat-stack';
  head.style.gridRow = gridRowStart + ' / ' + (gridRowStart + 2);
  head.setAttribute('role', 'rowheader');

  const rail = document.createElement('span');
  rail.className = 'drum-lane-rail drum-lane-rail--hat';
  rail.setAttribute('aria-hidden', 'true');
  rail.title = 'SID voice 3 (hat)';

  const stack = document.createElement('div');
  stack.className = 'drum-lane-hat-stack';
  stack.append(
    buildLaneMixerRow('ch', {...ctx, headForMute: head}),
    buildLaneMixerRow('oh', {...ctx, headForMute: head}),
  );
  head.classList.toggle(
    'is-muted',
    (kit.lanes.ch?.level ?? 0) <= 0 && (kit.lanes.oh?.level ?? 0) <= 0,
  );
  head.append(rail, stack);
  return head;
}

/**
 * 16×4 drum grid, lane level sliders, playhead column highlight.
 */
export function mountDrumPanel({
  $,
  getDrumSequence,
  setDrumSequence,
  getDrumKit,
  setDrumKit,
  triggerDrumLane,
  onPatternChange,
  getDrumMix,
  isLaneAudible,
  setDrumMute,
  setDrumSolo,
  help$ = id => document.getElementById(id),
} = {}) {
  if (!$) throw new TypeError('mountDrumPanel requires $');
  const scroller = $('drumGridScroller');
  const host = $('drumGrid');
  if (!host) return {setActiveStep: () => {}, render: () => {}};

  let activeStep = -1;
  const cellByStep = Array.from({length: DRUM_STEP_COUNT}, () => []);
  const stepHeaders = [];
  const mixButtons = [];
  const hasMix = typeof getDrumMix === 'function' && typeof isLaneAudible === 'function';

  /** Redraws M/S buttons and dims the steps of lanes the sequencer will skip. */
  function syncMix() {
    if (!hasMix) return;
    const mix = getDrumMix();
    for (const button of mixButtons) {
      button.setAttribute('aria-pressed', String(mix[button.dataset.kind][button.dataset.lane] === true));
    }
    for (const cells of cellByStep) {
      for (const cell of cells) cell.classList.toggle('is-silent', !isLaneAudible(cell.dataset.lane));
    }
  }

  function setActiveStep(stepIndex) {
    if (activeStep === stepIndex) return;
    for (const cell of cellByStep[activeStep] ?? []) {
      cell.classList.remove('is-playing');
      cell.removeAttribute('aria-current');
    }
    for (const num of stepHeaders) num.classList.remove('is-playing');
    activeStep = stepIndex;
    if (activeStep < 0) return;
    stepHeaders[activeStep]?.classList.add('is-playing');
    for (const cell of cellByStep[activeStep] ?? []) {
      cell.classList.add('is-playing');
      cell.setAttribute('aria-current', 'step');
    }
  }

  function syncCell(cell, on, hit = on) {
    cell.dataset.on = on ? '1' : '0';
    // The grid value itself (a lane at level 0 shows off but still plays); UI v2 reads it.
    cell.dataset.hit = hit ? '1' : '0';
    cell.classList.toggle('is-on', on);
    cell.setAttribute('aria-pressed', String(on));
  }

  function sequenceNeedsHeal(raw) {
    if (!raw?.grid || !Array.isArray(raw.grid)) return true;
    if (raw.grid.length !== DRUM_LANE_COUNT) return true;
    return raw.grid.some(
      (row) => !Array.isArray(row) || row.length !== DRUM_STEP_COUNT,
    );
  }

  function sequenceForRender() {
    const raw = getDrumSequence();
    try {
      const seq = validateDrumSequence(raw);
      if (sequenceNeedsHeal(raw)) setDrumSequence(seq);
      return seq;
    } catch {
      const seq = validateDrumSequence(defaultDrumSequence());
      setDrumSequence(seq);
      return seq;
    }
  }

  function render() {
    const seq = sequenceForRender();
    const kit = getDrumKit();
    host.replaceChildren();
    cellByStep.forEach((_, i) => {
      cellByStep[i] = [];
    });
    stepHeaders.length = 0;
    mixButtons.length = 0;
    activeStep = -1;

    const table = document.createElement('div');
    table.className = 'drum-grid-table';
    table.setAttribute('role', 'grid');
    table.setAttribute(
      'aria-label',
      'Drum pattern, ' + DRUM_LANE_COUNT + ' lanes by ' + DRUM_STEP_COUNT + ' steps',
    );

    const header = document.createElement('div');
    header.className = 'drum-grid-row drum-grid-header';
    header.setAttribute('role', 'row');
    const corner = document.createElement('div');
    corner.className = 'drum-grid-corner';
    corner.setAttribute('role', 'columnheader');
    corner.setAttribute('aria-hidden', 'true');
    header.append(corner);
    for (let step = 0; step < DRUM_STEP_COUNT; step++) {
      const num = document.createElement('div');
      num.className = 'drum-step-num';
      num.setAttribute('role', 'columnheader');
      num.textContent = String(step + 1);
      stepHeaders.push(num);
      header.append(num);
    }
    table.append(header);

    const laneCtx = {
      kit,
      getDrumKit,
      setDrumKit,
      onPatternChange,
      help$,
      ...(hasMix ? {getDrumMix, setDrumMute, setDrumSolo, syncMix, mixButtons} : {}),
    };

    DRUM_LANE_IDS.forEach((laneId, rowIndex) => {
      const row = document.createElement('div');
      row.className = 'drum-grid-row';
      row.setAttribute('role', 'row');
      const dataRow = rowIndex + 2;

      if (laneId === 'ch') {
        row.append(buildMergedHatLaneHead(dataRow, laneCtx));
      } else if (laneId !== 'oh') {
        const head = document.createElement('div');
        head.className = 'drum-lane-head';
        head.style.gridRow = String(dataRow);
        head.setAttribute('role', 'rowheader');
        const rail = document.createElement('span');
        rail.className = ['drum-lane-rail', ...(LANE_VOICE_RAIL[laneId] ?? [])].join(' ');
        rail.setAttribute('aria-hidden', 'true');
        rail.title = laneId === 'sn' ? 'SID voice 2' : 'SID voice 1';
        head.append(rail, buildLaneMixerRow(laneId, {...laneCtx, headForMute: head}));
        row.append(head);
      }

      for (let step = 0; step < DRUM_STEP_COUNT; step++) {
        const on = Boolean(seq.grid[rowIndex][step]);
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'drum-cell';
        cell.style.gridRow = String(dataRow);
        cell.dataset.lane = laneId;
        cell.dataset.step = String(step);
        const laneLevel = kit.lanes[laneId]?.level ?? 0;
        syncCell(cell, on && laneLevel > 0, on);
        cell.setAttribute(
          'aria-label',
          (LANE_LABEL[laneId] ?? laneId) + ' step ' + (step + 1) + (on ? ', hit' : ', rest'),
        );
        bindHelpGesture(cell, {
          helpId: 'drum-cell',
          $: help$,
          onTap: () => {
            const current = getDrumSequence();
            const wasOn = Boolean(current.grid[rowIndex][step]);
            const nowOn = !wasOn;
            const nextGrid = current.grid.map((r, ri) =>
              ri === rowIndex ? r.map((c, ci) => (ci === step ? nowOn : c)) : [...r],
            );
            setDrumSequence({...current, grid: nextGrid});
            syncCell(cell, nowOn);
            cell.setAttribute(
              'aria-label',
              (LANE_LABEL[laneId] ?? laneId) + ' step ' + (step + 1) + (nowOn ? ', hit' : ', rest'),
            );
            if (nowOn) triggerDrumLane?.(laneId);
            onPatternChange?.();
          },
        });
        cellByStep[step].push(cell);
        row.append(cell);
      }
      table.append(row);
    });

    host.append(table);
    if (scroller && !scroller.contains(host)) scroller.append(host);
    syncMix();
    // UI v2 (src/ui2/page-drums.js) re-adopts the new lane controls on this event.
    host.dispatchEvent?.(new Event('drum-grid-rendered'));
  }

  render();
  return {render, setActiveStep, syncMix};
}