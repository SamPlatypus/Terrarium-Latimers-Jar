/**
 * Latimer's Jar — floating controls and the telemetry drawer.
 *
 * Plain-DOM components composed into four regions over the full-screen jar:
 *  - the top overlay: the name, the Loupe and Guide toggles (only one is on
 *    at a time; a check mark shows which, not just a colour) and the
 *    Telemetry toggle;
 *  - the playback pill: play/pause, the clock and the speed;
 *  - the drawer: health, trend sparklines, pools, water (pour, syphon and
 *    the water table), light, jar controls (unseal, step, new jar), saves
 *    (built by savesPanel.ts) and the conservation ledger;
 * What the drawer shows follows the kind of jar: the moss jar's moss, the
 * desert jar's succulent, its stored acid and its "too humid" status, and the
 * alpine jar's cushion plant and its grit.
 *  - a scrim that closes the drawer when tapped.
 * The HUD owns no simulation state: it renders a view model and reports intent.
 */
import {
  FIELD_CAPACITY_MM,
  LIGHT_LEVELS,
  MOLAR_MASS_H2O,
  POUR_INCREMENT_ML,
  SOIL_WATER_CAPACITY_MM,
  WILTING_POINT_MM,
  type LightLevelName,
} from '../simulation/constants';
import { hydrologyOf, type Hydrology } from '../simulation/habitat';
import { ALPINE_JAR, CLASSIC_JAR, DESERT_JAR, isC3Plant, isTooHumid, jarType, type JarType, type JarTypeId } from '../simulation/jarTypes';
import {
  clockOf,
  succulentHydration,
  type Environment,
  type HealthStatus,
  type LedgerDrift,
  type MassLedger,
  type StepFluxes,
  type TerrariumState,
} from '../simulation/engine';
import { SPEED_PRESETS, type SpeedPreset } from '../playback';
import { GUIDE_UI } from '../guide/entries';
import { el, icon, setAttr, setText, type Child } from './dom';
import { createTrendsPanel, type TelemetryHistory, type TrendsPanel } from './sparklines';

// ─── View model & callbacks ──────────────────────────────────────────────────

export interface HudView {
  readonly state: TerrariumState;
  readonly env: Environment;
  /** Net change in headspace CO₂ over the latest simulated interval, or null if none ran. */
  readonly co2TrendPpmPerHour: number | null;
  readonly ledger: MassLedger;
  /** Imbalance of each conserved total since sealing, net of what crossed the open neck. */
  readonly drift: LedgerDrift;
  /** Everything exchanged with the room since the jar was last reset. */
  readonly boundary: StepFluxes;
  readonly playing: boolean;
  readonly speed: SpeedPreset;
  /** Fraction of the requested speed the device is achieving (1 = keeping up). */
  readonly achievedSpeedRatio: number;
  readonly lightName: LightLevelName;
  readonly sealed: boolean;
  /** Pill bugs that have drowned. */
  readonly drowned: number;
  /** Water poured in and syphoned out since the jar was reset (mL). */
  readonly pouredMl: number;
  readonly syphonedMl: number;
  /** Whether another pour fits, and whether there is free water to syphon. */
  readonly canPour: boolean;
  readonly canSyphon: boolean;
  /** Top of the tallest moss cushion, or of the succulent (cm), to say when the plant is under water. */
  readonly canopyTopCm: number;
}

export interface HudCallbacks {
  onTogglePlay(): void;
  onSpeedChange(speedId: string): void;
  onStepHour(): void;
  /** "New jar": open the picker of jar types. */
  onNewJar(): void;
  onLightChange(light: LightLevelName): void;
  onToggleSeal(): void;
  onPour(): void;
  onSyphon(): void;
  onToggleDrawer(): void;
  onToggleLoupe(): void;
  onToggleGuide(): void;
}

/** Sections other components build for the drawer. */
export interface HudExtras {
  /** Saves: the jar's name, the save slots, export and import (savesPanel.ts). */
  readonly saves?: HTMLElement;
}

export interface HudRegions {
  readonly app: HTMLElement;
  readonly top: HTMLElement;
  readonly pill: HTMLElement;
  readonly drawer: HTMLElement;
  readonly scrim: HTMLElement;
}

export interface Hud {
  update(view: HudView): void;
  /** Redraw the sparklines if the drawer is showing them. */
  updateTrends(state: TerrariumState, co2PpmPerHour: number | null): void;
  setDrawerOpen(open: boolean): void;
  setLoupeActive(active: boolean): void;
  setGuideActive(active: boolean): void;
  /** Where focus goes back to when a field guide card closes. */
  focusGuideToggle(): void;
  /** Speak a short status message to assistive technology. */
  announce(text: string): void;
  readonly trends: TrendsPanel;
}

// ─── Icons ───────────────────────────────────────────────────────────────────

const ICONS = {
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
  step: '<path d="M5.5 5.5v13L14 12zM15.5 5.5h3v13h-3z"/>',
  reset:
    '<path d="M12 4.5V1.8L7.4 6.2l4.6 4.4V7.5a5 5 0 1 1-5 5H4a8 8 0 1 0 8-8z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  moon: '<path d="M15.5 3.2a8.8 8.8 0 1 0 5.3 13.6A7.4 7.4 0 0 1 15.5 3.2z"/>',
  loupe:
    '<circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M15.2 15.2l5.6 5.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  telemetry:
    '<path d="M3 17.5l5-6.5 4 3.2 5-7.2 4 4.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  guide:
    '<path d="M12 6.4C9.7 4.7 6.6 4.3 3.4 5.1v13.6c3.2-.8 6.3-.4 8.6 1.3 2.3-1.7 5.4-2.1 8.6-1.3V5.1c-3.2-.8-6.3-.4-8.6 1.3z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M12 6.4V20" stroke="currentColor" stroke-width="1.9"/>',
  check: '<path d="M5.5 12.6l4.3 4.3 8.7-9.4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  pour: '<path d="M12 3c-2.9 3.7-6.2 7.6-6.2 10.9a6.2 6.2 0 0 0 12.4 0C18.2 10.6 14.9 6.7 12 3z"/>',
  syphon:
    '<path d="M6.5 21V9.5a4.5 4.5 0 0 1 9 0V14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M12.2 13.2l3.3 3.8 3.3-3.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  lapse:
    '<path d="M6 3h12v2.2c0 2.7-1.9 4.6-4.2 6.8 2.3 2.2 4.2 4.1 4.2 6.8V21H6v-2.2c0-2.7 1.9-4.6 4.2-6.8C7.9 9.8 6 7.9 6 5.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 19.2h6c-.3-1.2-1.4-2.3-3-3.7-1.6 1.4-2.7 2.5-3 3.7z"/>',
};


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

/** "2 pill bugs", "1 pill bug". */
function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function healthCopy(state: TerrariumState, drowned = 0): { title: string; detail: string } {
  const { isopodNoun: noun, oxygen } = jarType(state.jarType).animals;
  const living = [
    state.isopodCount > 0 ? count(state.isopodCount, noun.one, noun.many) : '',
    state.springtailCount > 0 ? count(state.springtailCount, 'springtail', 'springtails') : '',
  ].filter(Boolean);
  const fauna = living.length > 0 ? living.join(' and ') : 'No animals';
  const lost = drowned > 0 ? ` ${drowned === 1 ? `A ${noun.one} has` : `${drowned} ${noun.many} have`} drowned.` : '';
  const status: HealthStatus = state.healthStatus;
  switch (status) {
    case 'optimal':
      return { title: 'Optimal', detail: `${fauna} active.${lost}` };
    case 'hypoxic_torpor':
      return {
        title: 'Hypoxic torpor',
        // Springtails go still rather than roll up, as woodlice do.
        detail: `O₂ below ${oxygen.torporEnterPpm / 1e4} %. ${fauna} ${state.isopodCount > 0 ? 'curled up' : 'still'} at ~30 % metabolism.${lost}`,
      };
    case 'lethal_anoxia':
      return {
        title: 'Anoxic coma',
        detail: `O₂ below ${oxygen.comaEnterPpm / 1e4} %. The animals are in an anoxic coma. They can recover if oxygen returns.${lost}`,
      };
  }
}

/** Free water below this (mL) is a trace that drains into the clay balls' films, not a water table. */
export const TRACE_FREE_WATER_ML = 0.5;

/** The water level as a signed height over the soil surface: "+1.2" standing, "−5.9" below, "—" with no free water. */
export function formatWaterLevel(water: Hydrology): string {
  if (water.stratum === 'none' || water.freeMl < TRACE_FREE_WATER_ML) return '—';
  const v = water.levelCm;
  if (Math.abs(v) < 0.05) return '0.0';
  return `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
}

/** What each kind of plant is called where water rises over it, and what the water stands on. */
const PLANT_WORDS = {
  moss: { plant: 'the moss', surface: 'the soil' },
  cushion: { plant: 'the cushion plant', surface: 'the soil' },
  succulent: { plant: 'the succulent', surface: 'the gravel' },
} as const;

/** Where the free water is, in words. `plantTopCm` is the top of the moss (or the succulent, or the cushion plant). */
export function describeWater(water: Hydrology, plantTopCm = Infinity, jar: JarType = CLASSIC_JAR): string {
  if (water.freeMl < TRACE_FREE_WATER_ML) return 'none: all held at field capacity';
  const words = PLANT_WORDS[jar.plant.kind];
  switch (water.stratum) {
    case 'none':
      return 'none: all held at field capacity';
    case 'drainage':
      return 'pooled in the clay balls';
    case 'mesh':
    case 'charcoal':
      return 'up to the charcoal';
    case 'soil':
      return 'rising through the soil';
    case 'mineral':
      return 'pooled in the mineral soil';
    case 'sand':
      return 'rising through the sand';
    case 'gravel':
      // The desert jar's gravel is its top layer; the alpine jar's lies at the bottom.
      return jar.strata[0]?.name === 'gravel' ? 'pooled in the gravel' : 'up into the gravel';
    case 'grit':
      return 'rising through the grit';
    case 'organic':
      return 'up into the organic layer';
    case 'surface':
      if (water.standingCm > plantTopCm) return `over the top of ${words.plant}`;
      return `standing on ${words.surface}`;
  }
}

/** The desert jar's plain status when its air is too humid. Nothing rots in the model: it is a warning only. */
export const TOO_HUMID_STATUS = 'Too humid for a desert jar';

const LIGHT_OPTIONS: ReadonlyArray<{ id: LightLevelName; label: string; description: string }> = [
  { id: 'dark', label: 'Dark', description: 'Dark closet: no light reaches the jar' },
  { id: 'dim', label: 'Dim', description: `Dim corner: ${LIGHT_LEVELS.dim * 100} % of window light` },
  { id: 'window', label: 'Window', description: 'Bright indirect window light (150 µmol m⁻² s⁻¹ at noon)' },
  { id: 'bright', label: 'Bright', description: `Grow light: ${LIGHT_LEVELS.bright * 100} % of window light` },
];

// ─── Components ──────────────────────────────────────────────────────────────

interface Readout {
  readonly root: HTMLElement;
  set(value: string, note?: string): void;
  setLabel(label: string): void;
}

function readout(label: string, unit: string, extra?: HTMLElement): Readout {
  const num = el('span', { class: 'readout-num' }, '–');
  const note = el('span', { class: 'readout-note' });
  const name = el('span', { class: 'readout-label' }, label);
  const root = el(
    'div',
    { class: 'readout' },
    name,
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
    setLabel(text) {
      setText(name, text);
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

export function createHud(regions: HudRegions, callbacks: HudCallbacks, history: TelemetryHistory, extras: HudExtras = {}): Hud {
  // ── Top overlay ──
  const statusDot = el('span', { class: 'fab-dot', 'data-status': 'optimal', 'aria-hidden': 'true' });
  const loupeButton = el(
    'button',
    { type: 'button', id: 'loupe-toggle', class: 'fab', 'aria-pressed': 'false', title: 'Loupe (L)' },
    icon(ICONS.loupe, 'fab-icon'),
    el('span', { class: 'fab-label' }, 'Loupe'),
    icon(ICONS.check, 'fab-check'),
  );
  loupeButton.addEventListener('click', () => callbacks.onToggleLoupe());
  const guideButton = el(
    'button',
    { type: 'button', id: 'guide-toggle', class: 'fab', 'aria-pressed': 'false', title: GUIDE_UI.toggleTitle },
    icon(ICONS.guide, 'fab-icon'),
    el('span', { class: 'fab-label' }, GUIDE_UI.toggle),
    icon(ICONS.check, 'fab-check'),
  );
  guideButton.addEventListener('click', () => callbacks.onToggleGuide());
  const drawerButton = el(
    'button',
    {
      type: 'button',
      id: 'drawer-toggle',
      class: 'fab',
      'aria-expanded': 'false',
      'aria-controls': regions.drawer.id || 'drawer',
      title: 'Telemetry (T)',
    },
    icon(ICONS.telemetry, 'fab-icon'),
    el('span', { class: 'fab-label' }, 'Telemetry'),
    statusDot,
  );
  drawerButton.addEventListener('click', () => callbacks.onToggleDrawer());
  const announcer = el('p', { class: 'visually-hidden', 'aria-live': 'polite', id: 'announcer' });
  regions.top.replaceChildren(
    el('p', { class: 'brand-name' }, 'Latimer’s Jar'),
    el('div', { class: 'overlay-actions' }, loupeButton, guideButton, drawerButton),
    announcer,
  );

  // ── Playback pill ──
  const playIcon = el('span', { class: 'pill-play-icon' });
  const playButton = el('button', { type: 'button', id: 'play-toggle', class: 'pill-play' }, playIcon);
  playButton.addEventListener('click', () => callbacks.onTogglePlay());
  const clockIcon = el('span', { class: 'clock-icon' });
  const clockDay = el('span', { class: 'clock-day' });
  const clockTime = el('span', { class: 'clock-time' });
  const speedSelect = el(
    'select',
    { id: 'speed-select', class: 'pill-select', 'aria-label': 'Playback speed' },
    ...SPEED_PRESETS.map((preset) => el('option', { value: preset.id, title: preset.description }, preset.label)),
  );
  speedSelect.addEventListener('change', () => callbacks.onSpeedChange(speedSelect.value));
  const openChip = el('span', { class: 'pill-chip', hidden: true, title: 'The cork is out: the jar trades air with the room' }, 'Open');
  const floodChip = el('span', { class: 'pill-flag', id: 'flood-chip', hidden: true, title: 'Water stands over the soil' }, 'Flooded');
  const humidChip = el(
    'span',
    { class: 'pill-flag pill-flag-humid', id: 'humid-chip', hidden: true, title: TOO_HUMID_STATUS },
    'Too humid',
  );
  const pill = el(
    'div',
    { class: 'pill', role: 'group', 'aria-label': 'Playback' },
    playButton,
    el('span', { class: 'pill-clock', 'aria-label': 'Simulation clock' }, clockIcon, clockDay, clockTime),
    speedSelect,
    openChip,
    floodChip,
    humidChip,
  );
  regions.pill.replaceChildren(pill);
  let playKey = '';
  let clockIconKey = '';

  // ── Drawer ──
  const closeButton = el(
    'button',
    { type: 'button', class: 'drawer-close', id: 'drawer-close', 'aria-label': 'Close telemetry' },
    icon(ICONS.close, 'btn-icon'),
  );
  closeButton.addEventListener('click', () => callbacks.onToggleDrawer());

  const healthTitle = el('strong', { class: 'health-title' });
  const healthDetail = el('span', { class: 'health-detail' });
  const health = el(
    'div',
    { class: 'health', role: 'status', 'aria-live': 'polite', 'data-status': 'optimal' },
    el('span', { class: 'health-dot', 'aria-hidden': 'true' }),
    el('span', { class: 'health-text' }, healthTitle, healthDetail),
  );

  const trends = createTrendsPanel(history);

  const soilGauge = gauge('Soil water, 0–50 mm', [
    { at: WILTING_POINT_MM / SOIL_WATER_CAPACITY_MM, title: `Wilting point ${WILTING_POINT_MM} mm` },
    { at: FIELD_CAPACITY_MM / SOIL_WATER_CAPACITY_MM, title: `Field capacity ${FIELD_CAPACITY_MM} mm` },
  ]);
  const desertGauge = gauge(`Water in the sand and gravel, 0–${formatFixed(DESERT_JAR.saturationMm, 1)} mm`, [
    {
      at: (DESERT_JAR.surfaceDryBelowMm ?? 0) / DESERT_JAR.saturationMm,
      title: `Surface dry below ${formatFixed(DESERT_JAR.surfaceDryBelowMm ?? 0, 1)} mm`,
    },
    { at: DESERT_JAR.fieldCapacityMm / DESERT_JAR.saturationMm, title: `Field capacity ${formatFixed(DESERT_JAR.fieldCapacityMm, 1)} mm` },
  ]);
  const alpineWilting = isC3Plant(ALPINE_JAR.plant) ? ALPINE_JAR.plant.wiltingPointMm : 0;
  const alpineGauge = gauge(`Water in the grit and gravel, 0–${formatFixed(ALPINE_JAR.saturationMm, 1)} mm`, [
    { at: alpineWilting / ALPINE_JAR.saturationMm, title: `Wilting point ${formatFixed(alpineWilting, 1)} mm` },
    { at: ALPINE_JAR.fieldCapacityMm / ALPINE_JAR.saturationMm, title: `Field capacity ${formatFixed(ALPINE_JAR.fieldCapacityMm, 1)} mm` },
  ]);
  const gauges = el('span', { class: 'gauge-set' }, soilGauge.root, desertGauge.root, alpineGauge.root);
  const soil = readout('Soil water', 'mm', gauges);
  const moss = readout('Moss', 'g fresh');
  const succulent = readout('Succulent', 'g dry');
  succulent.root.title = 'Dry matter of the rosette';
  const leafWater = readout('Leaf water', '% full');
  leafWater.root.title = 'How full the water store in the succulent’s leaves is';
  const acid = readout('Stored acid', 'µmol CO₂');
  acid.root.title = 'CO₂ the succulent took in at night and holds as acid, to use by day';
  const detritus = readout('Detritus', 'g dry');
  const humidNote = el('p', { class: 'jar-status', id: 'humid-status', role: 'status', hidden: true });
  const waterTable = readout('Water table', 'cm');
  waterTable.root.title = 'Height of the free water above (+) or below (−) the soil surface';
  const freeWater = readout('Free water', 'mL');
  freeWater.root.title = 'Water beyond field capacity: the water table plus anything standing on the soil';
  const pores = readout('Soil pores', '% full');
  const pourButton = el(
    'button',
    { type: 'button', id: 'pour-water', class: 'btn', title: `Lift the cork and pour ${POUR_INCREMENT_ML} mL onto the moss` },
    icon(ICONS.pour, 'btn-icon'),
    el('span', { class: 'btn-label' }, `Pour ${POUR_INCREMENT_ML} mL`),
  );
  pourButton.addEventListener('click', () => callbacks.onPour());
  const syphonButton = el(
    'button',
    { type: 'button', id: 'syphon-water', class: 'btn', title: `Syphon ${POUR_INCREMENT_ML} mL of free water out through the neck` },
    icon(ICONS.syphon, 'btn-icon'),
    el('span', { class: 'btn-label' }, `Syphon ${POUR_INCREMENT_ML} mL`),
  );
  syphonButton.addEventListener('click', () => callbacks.onSyphon());
  const waterNote = el('p', { class: 'control-note', id: 'water-note' });
  const lightRow = readout('Light', 'µmol/m²/s');
  const air = readout('Air', '°C');
  const placement = segmented('light', 'Placement', LIGHT_OPTIONS, (id) => callbacks.onLightChange(id as LightLevelName));

  const sealSwitch = el(
    'button',
    { type: 'button', role: 'switch', id: 'seal-switch', class: 'switch', 'aria-checked': 'false' },
    el('span', { class: 'switch-track', 'aria-hidden': 'true' }, el('span', { class: 'switch-thumb' })),
    el('span', { class: 'switch-label' }, 'Unseal jar'),
  );
  sealSwitch.addEventListener('click', () => callbacks.onToggleSeal());
  const sealNote = el('p', { class: 'control-note' });
  const stepButton = el(
    'button',
    { type: 'button', id: 'step-hour', class: 'btn', title: 'Advance one simulated hour (→)' },
    icon(ICONS.step, 'btn-icon'),
    el('span', { class: 'btn-label' }, '+1 h'),
  );
  stepButton.addEventListener('click', () => callbacks.onStepHour());
  const resetButton = el(
    'button',
    { type: 'button', id: 'reset-jar', class: 'btn', title: 'Start a new jar: choose its kind', 'aria-haspopup': 'dialog' },
    icon(ICONS.reset, 'btn-icon'),
    el('span', { class: 'btn-label' }, 'New jar'),
  );
  resetButton.addEventListener('click', () => callbacks.onNewJar());
  const speedNote = el('p', { class: 'speed-note', hidden: true });

  const carbon = readout('Carbon', 'µmol');
  const water = readout('Water, all forms', 'g');
  water.root.title = 'Liquid, vapour, dew, moss tissue water and the hydrogen bound in biomass, as grams of H₂O';
  const gasSum = readout('CO₂ + O₂', 'µmol');
  const exchange = el('p', { class: 'ledger-exchange', hidden: true });
  const ledgerNote = el(
    'p',
    { class: 'ledger-note' },
    'Δ is the relative imbalance since sealing, after subtracting anything that crossed an open neck. Each must stay at zero.',
  );

  regions.drawer.replaceChildren(
    el(
      'header',
      { class: 'drawer-head' },
      el('h2', { class: 'drawer-title', id: 'drawer-title' }, 'Telemetry'),
      closeButton,
    ),
    el(
      'div',
      { class: 'drawer-body' },
      health,
      humidNote,
      trends.root,
      group('Pools', 3, [soil.root, moss.root, succulent.root, leafWater.root, acid.root, detritus.root]),
      group(
        'Water',
        3,
        [waterTable.root, freeWater.root, pores.root],
        el('div', { class: 'control-row' }, pourButton, syphonButton),
        waterNote,
      ),
      group('Light', 2, [lightRow.root, air.root], placement.root),
      el(
        'section',
        { class: 'log-group controls' },
        el('h2', { class: 'log-heading' }, 'Jar'),
        sealSwitch,
        sealNote,
        el('div', { class: 'control-row' }, stepButton, resetButton),
        speedNote,
      ),
      extras.saves,
      group('Conserved totals', 3, [carbon.root, water.root, gasSum.root], exchange, ledgerNote),
    ),
  );
  regions.drawer.setAttribute('aria-labelledby', 'drawer-title');
  regions.drawer.setAttribute('role', 'dialog');
  regions.drawer.inert = true;
  regions.scrim.addEventListener('click', () => callbacks.onToggleDrawer());

  let drawerOpen = false;
  let shownJar: JarTypeId | null = null;

  /** Show the readouts and words for this kind of jar. */
  function showJar(jar: JarType): void {
    if (jar.id === shownJar) return;
    shownJar = jar.id;
    const desert = jar.plant.kind === 'succulent';
    const alpine = jar.plant.kind === 'cushion';
    soil.setLabel(desert ? 'Sand water' : 'Soil water');
    soilGauge.root.hidden = desert || alpine;
    desertGauge.root.hidden = !desert;
    alpineGauge.root.hidden = !alpine;
    moss.root.hidden = desert;
    moss.setLabel(alpine ? 'Cushion plant' : 'Moss');
    succulent.root.hidden = !desert;
    leafWater.root.hidden = !desert;
    acid.root.hidden = !desert;
    pores.setLabel(desert ? 'Sand pores' : 'Soil pores');
    const surface = desert ? 'the gravel' : alpine ? 'the soil' : 'the moss';
    setAttr(pourButton, 'title', `Lift the cork and pour ${POUR_INCREMENT_ML} mL onto ${surface}`);
    setAttr(floodChip, 'title', desert ? 'Water stands over the gravel' : 'Water stands over the soil');
    waterTable.root.title = `Height of the free water above (+) or below (−) the ${desert ? 'gravel' : 'soil'} surface`;
    freeWater.root.title = `Water beyond field capacity: the water table plus anything standing on the ${desert ? 'gravel' : 'soil'}`;
    gasSum.setLabel(desert ? 'CO₂ + O₂ + acid' : 'CO₂ + O₂');
    gasSum.root.title = desert
      ? 'CO₂ and O₂ in the air, with the CO₂ the succulent holds as acid: photosynthesis and respiration trade them one for one'
      : '';
    water.root.title = desert
      ? 'Liquid, vapour, dew, the water in the succulent’s leaves and the hydrogen bound in biomass, as grams of H₂O'
      : alpine
        ? 'Liquid, vapour, dew, the cushion plant’s tissue water and the hydrogen bound in biomass, as grams of H₂O'
        : 'Liquid, vapour, dew, moss tissue water and the hydrogen bound in biomass, as grams of H₂O';
  }

  return {
    trends,

    update(view) {
      const { state, env } = view;

      // Clock & playback.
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
      const nextPlayKey = view.playing ? 'pause' : 'play';
      if (nextPlayKey !== playKey) {
        playKey = nextPlayKey;
        playIcon.replaceChildren(icon(view.playing ? ICONS.pause : ICONS.play));
        setAttr(playButton, 'aria-label', view.playing ? 'Pause the simulation' : 'Run the simulation');
        setAttr(playButton, 'title', view.playing ? 'Pause (Space)' : 'Play (Space)');
      }
      if (speedSelect.value !== view.speed.id) speedSelect.value = view.speed.id;
      openChip.hidden = view.sealed;
      const jar = jarType(state.jarType);
      showJar(jar);
      const desert = jar.plant.kind === 'succulent';
      const alpine = jar.plant.kind === 'cushion';
      const hydro = hydrologyOf(state.soilWaterMm, state.standingWaterMm, jar);
      floodChip.hidden = hydro.standingCm <= 0;
      const tooHumid = isTooHumid(jar, state.relativeHumidity);
      humidChip.hidden = !tooHumid;
      humidNote.hidden = !tooHumid;
      if (tooHumid) {
        setText(
          humidNote,
          `${TOO_HUMID_STATUS}: humidity is ${integer.format(state.relativeHumidity)} %.${view.sealed ? ' Lift the cork to let it dry out.' : ''}`,
        );
      }
      if (statusDot.dataset.status !== state.healthStatus) statusDot.dataset.status = state.healthStatus;

      // Health.
      if (health.dataset.status !== state.healthStatus) health.dataset.status = state.healthStatus;
      const copy = healthCopy(state, view.drowned);
      setText(healthTitle, copy.title);
      setText(healthDetail, copy.detail);

      // Pools.
      const onset = jar.decomposers.anoxiaOnsetSaturation;
      const dryBelow = desert ? (jar.surfaceDryBelowMm ?? 0) : isC3Plant(jar.plant) ? jar.plant.wiltingPointMm : 0;
      const soilNote =
        state.soilWaterMm < dryBelow
          ? desert
            ? 'surface dry'
            : 'below wilting point'
          : hydro.soilSaturation >= 0.999
            ? 'saturated'
            : hydro.soilSaturation > onset
              ? 'waterlogged'
              : '';
      soil.set(formatFixed(state.soilWaterMm, 1), soilNote);
      (desert ? desertGauge : alpine ? alpineGauge : soilGauge).set(state.soilWaterMm / jar.saturationMm);

      // Water.
      waterTable.set(formatWaterLevel(hydro), describeWater(hydro, view.canopyTopCm, jar));
      freeWater.set(
        integer.format(hydro.freeMl),
        hydro.standingMl >= 0.5 ? `${integer.format(hydro.standingMl)} mL standing` : '',
      );
      pores.set(
        integer.format(hydro.soilSaturation * 100),
        hydro.soilSaturation >= 0.999 ? 'anoxic' : hydro.soilSaturation > onset ? 'suffocating' : '',
      );
      pourButton.disabled = !view.canPour;
      syphonButton.disabled = !view.canSyphon;
      const deepest = `${jar.maxStandingWaterMm / 10} cm over the ${desert ? 'gravel' : 'soil'}`;
      setText(
        waterNote,
        !view.canPour
          ? `Flooded as deep as the jar allows (${deepest}). Syphon some off to let it recover.`
          : hydro.standingCm > 0
            ? desert
              ? 'The sand is saturated: microbes in it have stopped breathing, and a drowned succulent trades gas 85 % more slowly.'
              : alpine
                ? 'The substrate is saturated: microbes in the grit and litter have stopped breathing, and a drowned cushion plant trades gas 85 % more slowly.'
                : 'The substrate is saturated: microbes in the soil and litter have stopped breathing, and drowned moss trades gas 85 % more slowly.'
            : desert
              ? 'Each pour first wets the sand and gravel to field capacity, which is low; the rest drains to the bottom, where the water table rises.'
              : alpine
                ? 'Each pour first wets the grit to field capacity, which is low; the rest drains to the gravel at the bottom, where the water table rises.'
                : 'Each pour first soaks the soil to field capacity; the rest drains to the clay balls, where the water table rises.',
      );
      if (desert && jar.plant.kind === 'succulent') {
        const hydration = succulentHydration(state, jar.plant);
        succulent.set(formatFixed(state.succulentDryGrams, 2));
        leafWater.set(
          integer.format(hydration * 100),
          hydration < jar.plant.hydrationEmptyFraction
            ? 'parched'
            : hydration < jar.plant.hydrationFullFraction
              ? 'drawing on its store'
              : '',
        );
        acid.set(integer.format(state.storedAcidUmol));
      } else {
        moss.set(formatFixed(state.mossBiomassGrams, 2));
      }
      detritus.set(formatFixed(state.detritusGrams, 2));

      // Light.
      lightRow.set(integer.format(env.ppfd));
      air.set(formatFixed(env.airTempC, 1));
      placement.select(view.lightName);

      // Jar.
      setAttr(sealSwitch, 'aria-checked', view.sealed ? 'false' : 'true');
      setText(
        sealNote,
        view.sealed
          ? 'Sealed: only light crosses the glass.'
          : `Open: CO₂, O₂ and water vapour diffuse through the neck to and from ${integer.format(jar.climate.roomAirTempC)} °C, ${integer.format(jar.climate.roomAirRelativeHumidity)} % RH room air.`,
      );
      const lagging = view.playing && view.achievedSpeedRatio < 0.9;
      speedNote.hidden = !lagging;
      if (lagging) {
        setText(speedNote, `This device is keeping up with ${Math.round(view.achievedSpeedRatio * 100)} % of that speed.`);
      }

      // Conserved totals.
      const waterGrams = ((view.ledger.hydrogenUmol / 2) * MOLAR_MASS_H2O) / 1e6;
      carbon.set(integer.format(view.ledger.carbonUmol), `Δ ${formatDrift(view.drift.carbonUmol)}`);
      water.set(formatFixed(waterGrams, 2), `Δ ${formatDrift(view.drift.hydrogenUmol)}`);
      gasSum.set(integer.format(view.ledger.co2PlusO2Umol), `Δ ${formatDrift(view.drift.co2PlusO2Umol)}`);
      const b = view.boundary;
      const exchanged = b.ventCo2 !== 0 || b.ventO2 !== 0 || b.ventWater !== 0 || b.addedWater !== 0;
      exchange.hidden = !exchanged;
      if (exchanged) {
        const signed = (v: number, digits: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatFixed(Math.abs(v), digits)}`;
        const poured =
          view.pouredMl > 0 || view.syphonedMl > 0
            ? ` Poured in ${integer.format(view.pouredMl)} mL, syphoned out ${integer.format(view.syphonedMl)} mL.`
            : '';
        setText(
          exchange,
          `Through the neck since sealing: CO₂ ${signed(b.ventCo2, 1)} µmol, O₂ ${signed(b.ventO2, 1)} µmol, water vapour ${signed((b.ventWater * MOLAR_MASS_H2O) / 1e6, 2)} g.${poured}`,
        );
      }
    },

    updateTrends(state, co2PpmPerHour) {
      trends.update(state, drawerOpen, co2PpmPerHour);
    },

    setDrawerOpen(open) {
      if (open === drawerOpen) return;
      drawerOpen = open;
      regions.app.classList.toggle('drawer-open', open);
      regions.drawer.inert = !open;
      setAttr(drawerButton, 'aria-expanded', String(open));
      if (open) {
        closeButton.focus({ preventScroll: true });
      } else if (regions.drawer.contains(document.activeElement)) {
        drawerButton.focus({ preventScroll: true });
      }
    },

    setLoupeActive(active) {
      setAttr(loupeButton, 'aria-pressed', String(active));
      regions.app.classList.toggle('loupe-on', active);
    },

    setGuideActive(active) {
      setAttr(guideButton, 'aria-pressed', String(active));
      regions.app.classList.toggle('guide-on', active);
    },

    focusGuideToggle() {
      guideButton.focus({ preventScroll: true });
    },

    announce(text) {
      // Clear first so repeating the same message is still spoken.
      announcer.textContent = '';
      requestAnimationFrame(() => {
        announcer.textContent = text;
      });
    },
  };
}
