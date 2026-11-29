/**
 * Latimer's Jar — status panel and playback controls.
 *
 * A small set of DOM components (readout rows, gauges, segmented radio groups)
 * composed into three regions: the top bar (name + clock), the field log
 * (readouts) and the dock (transport + speed). The HUD owns no simulation
 * state: it renders a view model and reports user intent through callbacks.
 */
import {
  CONDENSATE_BEADING_ML,
  CONDENSATE_MAX_ML,
  HYPOXIC_TORPOR_ENTER_O2_PPM,
  LETHAL_ANOXIA_ENTER_O2_PPM,
  LIGHT_LEVELS,
  MOLAR_MASS_H2O,
  SOIL_WATER_CAPACITY_MM,
  WILTING_POINT_MM,
  type LightLevelName,
} from '../simulation/constants';
import {
  clockOf,
  type Environment,
  type HealthStatus,
  type LedgerDrift,
  type MassLedger,
  type TerrariumState,
} from '../simulation/engine';
import { SPEED_PRESETS, type SpeedPreset } from '../playback';

// ─── View model & callbacks ──────────────────────────────────────────────────

export interface HudView {
  readonly state: TerrariumState;
  readonly env: Environment;
  /** Net change in headspace CO₂ over the latest simulated interval, or null if none ran. */
  readonly co2TrendPpmPerHour: number | null;
  readonly ledger: MassLedger;
  /** Relative change of each conserved total since the jar was (re)sealed. */
  readonly drift: LedgerDrift;
  readonly playing: boolean;
  readonly speed: SpeedPreset;
  /** Fraction of the requested speed the device is achieving (1 = keeping up). */
  readonly achievedSpeedRatio: number;
  readonly lightName: LightLevelName;
}

export interface HudCallbacks {
  onTogglePlay(): void;
  onStepHour(): void;
  onReset(): void;
  onSpeedChange(speedId: string): void;
  onLightChange(light: LightLevelName): void;
}

export interface HudRegions {
  readonly top: HTMLElement;
  readonly log: HTMLElement;
  readonly dock: HTMLElement;
}

export interface Hud {
  update(view: HudView): void;
  destroy(): void;
}

// ─── Tiny DOM helpers ────────────────────────────────────────────────────────

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | undefined>;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

/** Static, trusted SVG markup for icons. */
function icon(paths: string, className = 'icon'): HTMLSpanElement {
  const span = el('span', { class: className, 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" focusable="false">${paths}</svg>`;
  return span;
}

const ICONS = {
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
  step: '<path d="M5.5 5.5v13L14 12zM15.5 5.5h3v13h-3z"/>',
  reset:
    '<path d="M12 4.5V1.8L7.4 6.2l4.6 4.4V7.5a5 5 0 1 1-5 5H4a8 8 0 1 0 8-8z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  moon: '<path d="M15.5 3.2a8.8 8.8 0 1 0 5.3 13.6A7.4 7.4 0 0 1 15.5 3.2z"/>',
  lapse:
    '<path d="M6 3h12v2.2c0 2.7-1.9 4.6-4.2 6.8 2.3 2.2 4.2 4.1 4.2 6.8V21H6v-2.2c0-2.7 1.9-4.6 4.2-6.8C7.9 9.8 6 7.9 6 5.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 19.2h6c-.3-1.2-1.4-2.3-3-3.7-1.6 1.4-2.7 2.5-3 3.7z"/>',
};

/** Write text only when it changed, so 10 Hz updates stay cheap. */
function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function setAttr(node: Element, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

// ─── Formatting ──────────────────────────────────────────────────────────────

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const SUPERSCRIPT: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

export function formatFixed(value: number, digits: number): string {
  const rounded = value.toFixed(digits);
  // Avoid "-0.00" from tiny negative noise.
  return /^-0(\.0+)?$/.test(rounded) ? rounded.slice(1) : rounded;
}

/** A relative drift such as 3.1e-15 rendered as "3.1×10⁻¹⁵". */
export function formatDrift(relative: number): string {
  if (relative === 0) return '0';
  const [mantissa, exponent] = Math.abs(relative).toExponential(1).split('e') as [string, string];
  const exp = String(Number(exponent))
    .split('')
    .map((ch) => SUPERSCRIPT[ch] ?? ch)
    .join('');
  return `${relative < 0 ? '−' : ''}${mantissa}×10${exp}`;
}

export function formatClock(simTimeMinutes: number): { day: string; time: string } {
  const { day, hour, minute } = clockOf(simTimeMinutes);
  return { day: `Day ${day}`, time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` };
}

export function formatTrend(ppmPerHour: number | null): string {
  if (ppmPerHour === null) return '';
  if (Math.abs(ppmPerHour) < 0.5) return 'steady';
  const arrow = ppmPerHour > 0 ? '↑' : '↓';
  return `${arrow} ${integer.format(Math.abs(ppmPerHour))} ppm/h`;
}

export function healthCopy(state: TerrariumState): { title: string; detail: string } {
  const fauna = `${state.isopodCount} isopods and ${state.springtailCount} springtails`;
  const status: HealthStatus = state.healthStatus;
  switch (status) {
    case 'optimal':
      return { title: 'Optimal', detail: `${fauna} active` };
    case 'hypoxic_torpor':
      return {
        title: 'Hypoxic torpor',
        detail: `O₂ below ${HYPOXIC_TORPOR_ENTER_O2_PPM / 1e4} %. ${fauna} curled up at ~30 % metabolism.`,
      };
    case 'lethal_anoxia':
      return {
        title: 'Lethal anoxia',
        detail: `O₂ below ${LETHAL_ANOXIA_ENTER_O2_PPM / 1e4} %. Aerobic life has stopped for ${fauna}.`,
      };
  }
}

const LIGHT_OPTIONS: ReadonlyArray<{ id: LightLevelName; label: string; description: string }> = [
  { id: 'dark', label: 'Dark', description: 'Dark closet: no light reaches the moss' },
  { id: 'dim', label: 'Dim', description: `Dim corner: ${LIGHT_LEVELS.dim * 100} % of window light` },
  { id: 'window', label: 'Window', description: 'Bright indirect window light (150 µmol m⁻² s⁻¹ at noon)' },
  { id: 'bright', label: 'Bright', description: `Grow light: ${LIGHT_LEVELS.bright * 100} % of window light` },
];

// ─── Components ──────────────────────────────────────────────────────────────

interface Readout {
  readonly root: HTMLElement;
  set(value: string, note?: string): void;
}

function readout(label: string, unit: string, extra?: HTMLElement): Readout {
  const num = el('span', { class: 'readout-num' }, '–');
  const note = el('span', { class: 'readout-note' });
  const root = el(
    'div',
    { class: 'readout' },
    el('span', { class: 'readout-label' }, label),
    el('span', { class: 'readout-value' }, num, unit ? el('span', { class: 'readout-unit' }, unit) : null),
    note,
    extra ?? null,
  );
  return {
    root,
    set(value, noteText = '') {
      setText(num, value);
      setText(note, noteText);
      note.hidden = noteText === '';
    },
  };
}

interface Gauge {
  readonly root: HTMLElement;
  set(fraction: number): void;
}

/** A horizontal level bar with labelled tick marks (fractions of the full scale). */
function gauge(label: string, marks: ReadonlyArray<{ at: number; title: string }>): Gauge {
  const fill = el('span', { class: 'gauge-fill' });
  const root = el(
    'span',
    { class: 'gauge', role: 'presentation', title: label },
    fill,
    ...marks.map((mark) =>
      el('span', { class: 'gauge-mark', style: `--at:${(mark.at * 100).toFixed(2)}%`, title: mark.title }),
    ),
  );
  let last = -1;
  return {
    root,
    set(fraction) {
      const clamped = Math.min(1, Math.max(0, fraction));
      if (Math.abs(clamped - last) < 0.001) return;
      last = clamped;
      fill.style.setProperty('--fill', `${(clamped * 100).toFixed(1)}%`);
    },
  };
}

interface Segmented {
  readonly root: HTMLFieldSetElement;
  select(id: string): void;
}

/** Native radio inputs styled as a segmented control: keyboard and screen-reader support for free. */
function segmented(
  name: string,
  legend: string,
  options: ReadonlyArray<{ id: string; label: string; description: string }>,
  onChange: (id: string) => void,
): Segmented {
  const inputs = new Map<string, HTMLInputElement>();
  const root = el(
    'fieldset',
    { class: 'segmented', id: `${name}-control` },
    el('legend', { class: 'segmented-legend' }, legend),
    el(
      'div',
      { class: 'segmented-track' },
      ...options.map((option) => {
        const id = `${name}-${option.id}`;
        const input = el('input', { type: 'radio', name, id, value: option.id, class: 'segmented-input' });
        input.addEventListener('change', () => {
          if (input.checked) onChange(option.id);
        });
        inputs.set(option.id, input);
        return el(
          'span',
          { class: 'segmented-option' },
          input,
          el('label', { for: id, title: option.description, class: 'segmented-label' }, option.label),
        );
      }),
    ),
  );
  return {
    root,
    select(id) {
      const input = inputs.get(id);
      if (input && !input.checked) input.checked = true;
    },
  };
}

/** A titled block of readouts; on a wide panel they tile into `columns` columns. */
function group(title: string, columns: number, rows: Child[], ...after: Child[]): HTMLElement {
  return el(
    'section',
    { class: 'log-group' },
    el('h2', { class: 'log-heading' }, title),
    el('div', { class: 'log-grid', 'data-cols': columns }, ...rows),
    ...after,
  );
}

// ─── The HUD ─────────────────────────────────────────────────────────────────

export function createHud(regions: HudRegions, callbacks: HudCallbacks): Hud {
  // Top bar: name and the simulation clock.
  const clockIcon = el('span', { class: 'clock-icon' });
  const clockDay = el('span', { class: 'clock-day' });
  const clockTime = el('span', { class: 'clock-time' });
  regions.top.replaceChildren(
    el(
      'div',
      { class: 'brand' },
      el('h1', { class: 'brand-name' }, 'Latimer’s Jar'),
      el('p', { class: 'brand-sub' }, 'Sealed 2.0 L terrarium'),
    ),
    el('div', { class: 'clock', 'aria-label': 'Simulation clock' }, clockIcon, clockDay, clockTime),
  );
  let clockIconKey = '';

  // Field log: health first, then the pools.
  const healthTitle = el('strong', { class: 'health-title' });
  const healthDetail = el('span', { class: 'health-detail' });
  const health = el(
    'div',
    { class: 'health', role: 'status', 'aria-live': 'polite', 'data-status': 'optimal' },
    el('span', { class: 'health-dot', 'aria-hidden': 'true' }),
    el('span', { class: 'health-text' }, healthTitle, healthDetail),
  );

  const co2 = readout('CO₂', 'ppm');
  const o2 = readout('O₂', '%');
  const rh = readout('Humidity', '% RH');

  const soilGauge = gauge('Soil water, 0–50 mm', [
    { at: WILTING_POINT_MM / SOIL_WATER_CAPACITY_MM, title: `Wilting point ${WILTING_POINT_MM} mm` },
  ]);
  const soil = readout('Soil water', 'mm', soilGauge.root);
  const dewGauge = gauge(`Dew on glass, 0–${CONDENSATE_MAX_ML} mL`, [
    { at: CONDENSATE_BEADING_ML / CONDENSATE_MAX_ML, title: `Drops start running at ${CONDENSATE_BEADING_ML} mL` },
  ]);
  const dew = readout('Dew on glass', 'mL', dewGauge.root);

  const moss = readout('Moss', 'g fresh');
  const detritus = readout('Detritus', 'g dry');

  const lightRow = readout('Light', 'µmol/m²/s');
  const air = readout('Air', '°C');
  const placement = segmented(
    'light',
    'Placement',
    LIGHT_OPTIONS,
    (id) => callbacks.onLightChange(id as LightLevelName),
  );

  const carbon = readout('Carbon', 'µmol');
  const water = readout('Water, all forms', 'g');
  water.root.title = 'Liquid, vapour, dew, moss tissue water and the hydrogen bound in biomass, as grams of H₂O';
  const gasSum = readout('CO₂ + O₂', 'µmol');
  const ledgerNote = el(
    'p',
    { class: 'ledger-note' },
    'Δ is the relative drift since the jar was sealed. Only light crosses the glass, so each total must stay fixed.',
  );

  regions.log.replaceChildren(
    health,
    group('Atmosphere', 3, [co2.root, o2.root, rh.root]),
    group('Water', 2, [soil.root, dew.root]),
    group('Life', 2, [moss.root, detritus.root]),
    group('Light', 2, [lightRow.root, air.root], placement.root),
    group('Conserved totals', 3, [carbon.root, water.root, gasSum.root], ledgerNote),
  );

  // Dock: transport and speed.
  const playIcon = el('span', { class: 'btn-icon' });
  const playLabel = el('span', { class: 'btn-label' });
  const playButton = el('button', { type: 'button', id: 'play-toggle', class: 'btn btn-primary' }, playIcon, playLabel);
  playButton.addEventListener('click', () => callbacks.onTogglePlay());

  const stepButton = el(
    'button',
    { type: 'button', id: 'step-hour', class: 'btn', title: 'Advance one simulated hour' },
    icon(ICONS.step, 'btn-icon'),
    el('span', { class: 'btn-label' }, '+1 h'),
  );
  stepButton.addEventListener('click', () => callbacks.onStepHour());

  const resetButton = el(
    'button',
    { type: 'button', id: 'reset-jar', class: 'btn', 'aria-label': 'Reset the jar to its sealed state', title: 'Reset the jar' },
    icon(ICONS.reset, 'btn-icon'),
    el('span', { class: 'btn-label' }, 'Reset'),
  );
  resetButton.addEventListener('click', () => callbacks.onReset());

  const speed = segmented('speed', 'Speed', SPEED_PRESETS, (id) => callbacks.onSpeedChange(id));
  const speedNote = el('p', { class: 'speed-note', hidden: true });

  regions.dock.replaceChildren(
    el('div', { class: 'transport' }, resetButton, playButton, stepButton),
    speed.root,
    speedNote,
  );
  let playKey = '';

  return {
    update(view) {
      const { state, env } = view;

      // Clock.
      const { day, time } = formatClock(state.simTimeMinutes);
      setText(clockDay, day);
      setText(clockTime, time);
      const iconKey =
        view.playing && view.speed.simMinutesPerSecond >= 1440 ? 'lapse' : env.daylight > 0 ? 'sun' : 'moon';
      if (iconKey !== clockIconKey) {
        clockIconKey = iconKey;
        clockIcon.replaceChildren(icon(ICONS[iconKey as keyof typeof ICONS]));
        setAttr(clockIcon, 'title', iconKey === 'lapse' ? 'Time-lapse' : iconKey === 'sun' ? 'Daytime' : 'Night');
      }

      // Health.
      if (health.dataset.status !== state.healthStatus) health.dataset.status = state.healthStatus;
      const copy = healthCopy(state);
      setText(healthTitle, copy.title);
      setText(healthDetail, copy.detail);

      // Atmosphere.
      co2.set(integer.format(state.co2Ppm), formatTrend(view.co2TrendPpmPerHour));
      o2.set(formatFixed(state.o2Ppm / 1e4, 2));
      rh.set(formatFixed(state.relativeHumidity, 1));

      // Water.
      const soilNote =
        state.soilWaterMm < WILTING_POINT_MM
          ? 'below wilting point'
          : state.soilWaterMm > SOIL_WATER_CAPACITY_MM * 0.84
            ? 'waterlogged'
            : '';
      soil.set(formatFixed(state.soilWaterMm, 1), soilNote);
      soilGauge.set(state.soilWaterMm / SOIL_WATER_CAPACITY_MM);
      dew.set(
        formatFixed(state.condensedWaterMl, 2),
        state.condensedWaterMl > CONDENSATE_BEADING_ML ? 'drops running' : '',
      );
      dewGauge.set(state.condensedWaterMl / CONDENSATE_MAX_ML);

      // Life.
      moss.set(formatFixed(state.mossBiomassGrams, 2));
      detritus.set(formatFixed(state.detritusGrams, 2));

      // Light.
      lightRow.set(integer.format(env.ppfd));
      air.set(formatFixed(env.airTempC, 1));
      placement.select(view.lightName);

      // Conserved totals.
      const waterGrams = ((view.ledger.hydrogenUmol / 2) * MOLAR_MASS_H2O) / 1e6;
      carbon.set(integer.format(view.ledger.carbonUmol), `Δ ${formatDrift(view.drift.carbonUmol)}`);
      water.set(formatFixed(waterGrams, 2), `Δ ${formatDrift(view.drift.hydrogenUmol)}`);
      gasSum.set(integer.format(view.ledger.co2PlusO2Umol), `Δ ${formatDrift(view.drift.co2PlusO2Umol)}`);

      // Transport.
      const nextPlayKey = view.playing ? 'pause' : 'play';
      if (nextPlayKey !== playKey) {
        playKey = nextPlayKey;
        playIcon.replaceChildren(icon(view.playing ? ICONS.pause : ICONS.play));
        setText(playLabel, view.playing ? 'Pause' : 'Play');
        setAttr(playButton, 'aria-label', view.playing ? 'Pause the simulation' : 'Run the simulation');
      }
      speed.select(view.speed.id);
      const lagging = view.playing && view.achievedSpeedRatio < 0.9;
      speedNote.hidden = !lagging;
      if (lagging) {
        setText(speedNote, `This device is keeping up with ${Math.round(view.achievedSpeedRatio * 100)} % of that speed.`);
      }
    },
    destroy() {
      regions.top.replaceChildren();
      regions.log.replaceChildren();
      regions.dock.replaceChildren();
    },
  };
}
