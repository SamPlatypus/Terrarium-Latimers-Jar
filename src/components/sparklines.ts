/**
 * Latimer's Jar — rolling telemetry sparklines.
 *
 * History lives in fixed-size ring buffers sampled on exact simulation-clock
 * boundaries (every 10 sim-minutes for the 24 h window, every sim-hour for the
 * 7 d window), so a month-per-second time-lapse records the same smooth curve
 * as real-time play, and memory stays constant however long the jar runs.
 *
 * Each sparkline is a single series on its own canvas: a 2 px line with a 10 %
 * area wash, an end dot, dashed threshold references (drawn only when they fall
 * inside the auto-scaled range, otherwise flagged at the edge), and a hover /
 * keyboard crosshair that reads out any sample.
 */
import {
  CO2_COMPENSATION_PPM,
  CUSHION_CO2_COMPENSATION_PPM,
  CONDENSATE_MAX_ML,
  MINUTES_PER_HOUR,
} from '../simulation/constants';
import type { TerrariumState } from '../simulation/engine';
import { hydrologyOf } from '../simulation/habitat';
import { jarType, type JarTypeId } from '../simulation/jarTypes';

// ─── Ring buffer ─────────────────────────────────────────────────────────────

/** A fixed-capacity FIFO of numbers: pushing past capacity overwrites the oldest. */
export class RingBuffer {
  private readonly data: Float64Array;
  private head = 0; // next write position
  private count = 0;

  constructor(readonly capacity: number) {
    this.data = new Float64Array(capacity);
  }

  get length(): number {
    return this.count;
  }

  /** Storage actually held (constant, whatever has been pushed). */
  get storageLength(): number {
    return this.data.length;
  }

  push(value: number): void {
    this.data[this.head] = value;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  /** The i-th sample, oldest first (0 = oldest, length − 1 = newest). */
  at(i: number): number {
    const start = (this.head - this.count + this.capacity) % this.capacity;
    return this.data[(start + i) % this.capacity]!;
  }

  newest(): number | undefined {
    return this.count === 0 ? undefined : this.at(this.count - 1);
  }

  minMax(): [number, number] | null {
    if (this.count === 0) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < this.count; i++) {
      const v = this.at(i);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return [lo, hi];
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }
}

// ─── Metrics & windows ───────────────────────────────────────────────────────

export type MetricId = 'co2' | 'o2' | 'rh' | 'dew' | 'water';
export type WindowId = '24h' | '7d';

export interface ReferenceLine {
  readonly value: number;
  readonly label: string;
  /** The kinds of jar it applies to; every kind if left out. */
  readonly jars?: readonly JarTypeId[];
}

export interface MetricDef {
  readonly id: MetricId;
  readonly label: string;
  readonly unit: string;
  read(state: TerrariumState): number;
  format(value: number): string;
  readonly references: readonly ReferenceLine[];
  /** Smallest y-span shown, so a flat trace is not blown up into noise. */
  readonly minSpan: number;
}

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const METRICS: readonly MetricDef[] = [
  {
    id: 'co2',
    label: 'CO₂',
    unit: 'ppm',
    read: (s) => s.co2Ppm,
    format: (v) => integer.format(v),
    references: [
      { value: 400, label: 'outdoor 400' },
      // The moss's compensation point: a CAM succulent draws CO₂ far lower at night.
      { value: CO2_COMPENSATION_PPM, label: `compensation ${CO2_COMPENSATION_PPM}`, jars: ['classic'] },
      { value: CUSHION_CO2_COMPENSATION_PPM, label: `compensation ${CUSHION_CO2_COMPENSATION_PPM}`, jars: ['alpine'] },
    ],
    minSpan: 40,
  },
  {
    id: 'o2',
    label: 'O₂',
    unit: '%',
    read: (s) => s.o2Ppm / 1e4,
    format: (v) => v.toFixed(2),
    // Where the animals go still: the alpine jar's cold-tolerant springtails hold out longer.
    references: (['classic', 'desert', 'alpine'] as const).map((id) => {
      const percent = jarType(id).animals.oxygen.torporEnterPpm / 1e4;
      return { value: percent, label: `hypoxia ${percent}`, jars: [id] };
    }),
    minSpan: 0.1,
  },
  {
    id: 'rh',
    label: 'Humidity',
    unit: '% RH',
    read: (s) => s.relativeHumidity,
    format: (v) => v.toFixed(1),
    references: [],
    minSpan: 2,
  },
  {
    id: 'dew',
    label: 'Dew on glass',
    unit: 'mL',
    read: (s) => s.condensedWaterMl,
    format: (v) => v.toFixed(2),
    references: [],
    minSpan: CONDENSATE_MAX_ML / 12,
  },
  {
    id: 'water',
    label: 'Water table',
    unit: 'cm',
    // Free-water level against the soil surface: negative in the substrate, positive standing.
    read: (s) => hydrologyOf(s.soilWaterMm, s.standingWaterMm, jarType(s.jarType)).levelCm,
    format: (v) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`),
    references: [
      { value: 0, label: 'soil surface', jars: ['classic', 'alpine'] },
      { value: 0, label: 'gravel surface', jars: ['desert'] },
    ],
    minSpan: 0.5,
  },
];

export interface HistoryWindow {
  readonly id: WindowId;
  readonly label: string;
  /** Spoken span, e.g. "24 hours". */
  readonly span: string;
  readonly intervalMinutes: number;
  readonly capacity: number;
}

export const WINDOWS: readonly HistoryWindow[] = [
  { id: '24h', label: '24 h', span: '24 hours', intervalMinutes: 10, capacity: 144 },
  { id: '7d', label: '7 d', span: '7 days', intervalMinutes: MINUTES_PER_HOUR, capacity: 168 },
];

// ─── History ─────────────────────────────────────────────────────────────────

/** Rolling telemetry for every metric in every window, sampled on clock boundaries. */
export class TelemetryHistory {
  readonly buffers: Record<WindowId, Record<MetricId, RingBuffer>>;
  /** Simulation time of each window's newest sample. */
  readonly lastSampleAt: Record<WindowId, number | null> = { '24h': null, '7d': null };
  /** Bumped whenever a sample lands, so views know to redraw. */
  version = 0;

  constructor() {
    const make = (w: HistoryWindow): Record<MetricId, RingBuffer> =>
      Object.fromEntries(METRICS.map((m) => [m.id, new RingBuffer(w.capacity)])) as Record<MetricId, RingBuffer>;
    this.buffers = { '24h': make(WINDOWS[0]!), '7d': make(WINDOWS[1]!) };
  }

  /** The finest sampling interval: every chunk of stepping must stop on these. */
  static readonly STRIDE_MINUTES = WINDOWS[0]!.intervalMinutes;

  /** Simulated minutes from `t` until the next sampling boundary, in (0, STRIDE]. */
  static minutesToNextSample(t: number): number {
    const stride = TelemetryHistory.STRIDE_MINUTES;
    const r = t - Math.floor(t / stride + 1e-9) * stride;
    const left = stride - r;
    return left <= 1e-9 ? stride : left;
  }

  /** Record `state` into every window whose boundary it sits on. Returns whether anything was recorded. */
  record(state: TerrariumState): boolean {
    let recorded = false;
    for (const w of WINDOWS) {
      const t = state.simTimeMinutes;
      const offset = Math.abs(t / w.intervalMinutes - Math.round(t / w.intervalMinutes));
      if (offset > 1e-9 || this.lastSampleAt[w.id] === t) continue;
      for (const m of METRICS) this.buffers[w.id][m.id].push(m.read(state));
      this.lastSampleAt[w.id] = t;
      recorded = true;
    }
    if (recorded) this.version++;
    return recorded;
  }

  clear(): void {
    for (const w of WINDOWS) {
      for (const m of METRICS) this.buffers[w.id][m.id].clear();
      this.lastSampleAt[w.id] = null;
    }
    this.version++;
  }
}

// ─── Scaling & curves (pure, tested) ─────────────────────────────────────────

/**
 * Y-range for a trace: its own extent, never narrower than `minSpan`, padded
 * so the line does not touch the edges. Reference lines deliberately play no
 * part, so an off-scale threshold cannot squash the curve.
 */
export function autoscale(min: number, max: number, minSpan: number, pad = 0.12): [number, number] {
  const span = Math.max(max - min, minSpan);
  const mid = (min + max) / 2;
  const half = (span / 2) * (1 + 2 * pad);
  return [mid - half, mid + half];
}

/** Which references fall inside the range, and which lie above or below it. */
export function placeReferences(
  refs: readonly ReferenceLine[],
  lo: number,
  hi: number,
): { inside: ReferenceLine[]; above: ReferenceLine[]; below: ReferenceLine[] } {
  return {
    inside: refs.filter((r) => r.value >= lo && r.value <= hi),
    above: refs.filter((r) => r.value > hi),
    below: refs.filter((r) => r.value < lo),
  };
}

/**
 * Fritsch–Carlson monotone tangents: the cubic Hermite curve through the
 * points never overshoots between samples, so a smooth trace cannot invent a
 * peak the data does not have.
 */
export function monotoneTangents(xs: ArrayLike<number>, ys: ArrayLike<number>): Float64Array {
  const n = xs.length;
  const m = new Float64Array(n);
  if (n < 2) return m;
  const delta = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) delta[i] = (ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!);
  m[0] = delta[0]!;
  m[n - 1] = delta[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    const a = delta[i - 1]!;
    const b = delta[i]!;
    m[i] = a * b <= 0 ? 0 : (a + b) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    const d = delta[i]!;
    if (d === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const alpha = m[i]! / d;
    const beta = m[i + 1]! / d;
    const s = alpha * alpha + beta * beta;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      m[i] = tau * alpha * d;
      m[i + 1] = tau * beta * d;
    }
  }
  return m;
}

/** Trace the monotone curve through (xs, ys) onto a path (moveTo + bezierCurveTo). */
export function traceCurve(path: CanvasPath, xs: ArrayLike<number>, ys: ArrayLike<number>): void {
  const n = xs.length;
  if (n === 0) return;
  path.moveTo(xs[0]!, ys[0]!);
  if (n === 1) return;
  const m = monotoneTangents(xs, ys);
  for (let i = 0; i < n - 1; i++) {
    const dx = (xs[i + 1]! - xs[i]!) / 3;
    path.bezierCurveTo(xs[i]! + dx, ys[i]! + m[i]! * dx, xs[i + 1]! - dx, ys[i + 1]! - m[i + 1]! * dx, xs[i + 1]!, ys[i + 1]!);
  }
}

/** "now", "40 min ago", "3 h ago", "2 d 5 h ago". */
export function formatAgo(minutes: number): string {
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${Math.round(minutes)} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  const rest = hours - days * 24;
  return rest === 0 ? `${days} d ago` : `${days} d ${rest} h ago`;
}

// ─── View ────────────────────────────────────────────────────────────────────

interface Palette {
  series: string;
  surface: string;
  ink: string;
  inkSoft: string;
  rule: string;
}

function readPalette(el: Element): Palette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback;
  return {
    series: v('--series', '#257de0'),
    surface: v('--panel', '#ffffff'),
    ink: v('--ink', '#191919'),
    inkSoft: v('--ink-soft', '#666666'),
    rule: v('--rule', '#e7e7e7'),
  };
}

interface Row {
  readonly metric: MetricDef;
  readonly canvas: HTMLCanvasElement;
  readonly value: HTMLElement;
  readonly note: HTMLElement;
  readonly axisStart: HTMLElement;
  readonly axisMiddle: HTMLElement;
  hover: number | null;
}

export interface TrendsPanel {
  readonly root: HTMLElement;
  /**
   * Redraw if visible and something changed (new samples, resize, theme,
   * window). `co2PpmPerHour` is the current rate of change, shown beside CO₂.
   */
  update(state: TerrariumState, visible: boolean, co2PpmPerHour?: number | null): void;
  readonly window: WindowId;
}

/** "↑ 58/h", "↓ 1,234/h", or "steady" for a rate in ppm per hour. */
export function formatRate(ppmPerHour: number): string {
  if (Math.abs(ppmPerHour) < 0.5) return 'steady';
  return `${ppmPerHour > 0 ? '↑' : '↓'} ${integer.format(Math.abs(ppmPerHour))}/h`;
}

const CHART_HEIGHT = 56;

/** The "Trends" block of the telemetry drawer: a window toggle and one sparkline per metric. */
export function createTrendsPanel(history: TelemetryHistory): TrendsPanel {
  /** Range of the window, with CO₂'s current rate of change in front of it. */
  const restingNote = (metric: MetricDef, range: [number, number] | null): string => {
    const span = range ? `${metric.format(range[0])}–${metric.format(range[1])}` : 'collecting';
    return metric.id === 'co2' && co2Rate !== null ? `${formatRate(co2Rate)} · ${span}` : span;
  };
  let windowId: WindowId = '24h';
  let drawnVersion = -1;
  let drawnKey = '';
  let lastState: TerrariumState | null = null;
  let co2Rate: number | null = null;

  const root = document.createElement('section');
  root.className = 'trends';
  root.setAttribute('aria-label', 'Trends');

  // Window toggle (native radios, styled as a small segmented control).
  const toggle = document.createElement('div');
  toggle.className = 'trends-window';
  toggle.setAttribute('role', 'radiogroup');
  toggle.setAttribute('aria-label', 'Trend window');
  for (const w of WINDOWS) {
    const id = `trend-window-${w.id}`;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'trend-window';
    input.id = id;
    input.value = w.id;
    input.className = 'segmented-input';
    input.checked = w.id === windowId;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      windowId = w.id;
      for (const row of rows) row.hover = null;
      drawnVersion = -1;
      if (lastState) draw(lastState);
    });
    const label = document.createElement('label');
    label.htmlFor = id;
    label.className = 'segmented-label';
    label.textContent = w.label;
    const option = document.createElement('span');
    option.className = 'segmented-option';
    option.append(input, label);
    toggle.append(option);
  }
  const heading = document.createElement('div');
  heading.className = 'trends-head';
  const title = document.createElement('h2');
  title.className = 'log-heading';
  title.textContent = 'Trends';
  heading.append(title, toggle);
  root.append(heading);

  const rows: Row[] = METRICS.map((metric) => {
    const wrap = document.createElement('div');
    wrap.className = 'trend';
    const head = document.createElement('div');
    head.className = 'trend-head';
    const label = document.createElement('span');
    label.className = 'trend-label';
    label.textContent = metric.label;
    const value = document.createElement('span');
    value.className = 'trend-value';
    const note = document.createElement('span');
    note.className = 'trend-note';
    head.append(label, value, note);
    const canvas = document.createElement('canvas');
    canvas.className = 'trend-chart';
    canvas.height = CHART_HEIGHT;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    const axis = document.createElement('div');
    axis.className = 'trend-axis';
    axis.setAttribute('aria-hidden', 'true');
    const axisStart = document.createElement('span');
    const axisMiddle = document.createElement('span');
    axisMiddle.className = 'trend-offscale';
    const axisEnd = document.createElement('span');
    axisEnd.textContent = 'now';
    axis.append(axisStart, axisMiddle, axisEnd);
    wrap.append(head, canvas, axis);
    root.append(wrap);
    const row: Row = { metric, canvas, value, note, axisStart, axisMiddle, hover: null };

    const pick = (clientX: number): void => {
      const rect = canvas.getBoundingClientRect();
      const buffer = history.buffers[windowId][metric.id];
      const w = WINDOWS.find((x) => x.id === windowId)!;
      if (buffer.length === 0 || rect.width === 0) return;
      const slot = Math.round(((clientX - rect.left) / rect.width) * (w.capacity - 1));
      const index = slot - (w.capacity - buffer.length);
      row.hover = Math.max(0, Math.min(buffer.length - 1, index));
      if (lastState) draw(lastState);
    };
    canvas.addEventListener('pointermove', (event) => pick(event.clientX));
    canvas.addEventListener('pointerdown', (event) => pick(event.clientX));
    const clear = (): void => {
      row.hover = null;
      if (lastState) draw(lastState);
    };
    canvas.addEventListener('pointerleave', clear);
    canvas.addEventListener('blur', clear);
    canvas.addEventListener('keydown', (event) => {
      const buffer = history.buffers[windowId][metric.id];
      if (buffer.length === 0) return;
      const current = row.hover ?? buffer.length - 1;
      let next = current;
      if (event.key === 'ArrowLeft') next = current - 1;
      else if (event.key === 'ArrowRight') next = current + 1;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buffer.length - 1;
      else if (event.key === 'Escape') {
        clear();
        return;
      } else return;
      event.preventDefault();
      row.hover = Math.max(0, Math.min(buffer.length - 1, next));
      if (lastState) draw(lastState);
    });
    return row;
  });

  function draw(state: TerrariumState): void {
    const w = WINDOWS.find((x) => x.id === windowId)!;
    const palette = readPalette(root);
    for (const row of rows) drawRow(row, w, palette, state);
  }

  function drawRow(row: Row, w: HistoryWindow, palette: Palette, state: TerrariumState): void {
    const { metric, canvas } = row;
    const buffer = history.buffers[w.id][metric.id];
    const cssWidth = canvas.clientWidth || 300;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxW = Math.round(cssWidth * dpr);
    const pxH = Math.round(CHART_HEIGHT * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, CHART_HEIGHT);

    const n = buffer.length;
    const current = metric.read(state);
    const hover = row.hover !== null && row.hover < n ? row.hover : null;
    const shown = hover === null ? current : buffer.at(hover);
    row.value.textContent = `${metric.format(shown)} ${metric.unit}`;
    const range = buffer.minMax();
    const minutesAgo = hover === null ? 0 : (n - 1 - hover) * w.intervalMinutes + (state.simTimeMinutes - (history.lastSampleAt[w.id] ?? state.simTimeMinutes));
    row.note.textContent = hover !== null ? formatAgo(minutesAgo) : restingNote(metric, range);
    row.canvas.setAttribute(
      'aria-label',
      range
        ? `${metric.label} over the last ${w.span}: from ${metric.format(range[0])} to ${metric.format(range[1])} ${metric.unit}, now ${metric.format(current)} ${metric.unit}.`
        : `${metric.label}: no history yet.`,
    );
    row.axisStart.textContent = `${w.label} ago`;
    row.axisMiddle.textContent = '';

    if (!range) return;
    const padX = 5;
    const padTop = 6;
    const padBottom = 6;
    const plotW = cssWidth - 2 * padX;
    const plotH = CHART_HEIGHT - padTop - padBottom;
    const [lo, hi] = autoscale(range[0], range[1], metric.minSpan);
    const toY = (v: number): number => padTop + (1 - (v - lo) / (hi - lo)) * plotH;
    const firstSlot = w.capacity - n;
    const xs = new Float64Array(n);
    const ys = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      xs[i] = padX + ((firstSlot + i) / (w.capacity - 1)) * plotW;
      ys[i] = toY(buffer.at(i));
    }

    // Threshold references: dashed (they are thresholds, not grid), labelled in ink.
    const refs = placeReferences(
      metric.references.filter((ref) => ref.jars === undefined || ref.jars.includes(state.jarType)),
      lo,
      hi,
    );
    ctx.font = '10px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';
    for (const ref of refs.inside) {
      const y = Math.round(toY(ref.value)) + 0.5;
      ctx.strokeStyle = palette.inkSoft;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(padX + plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.inkSoft;
      ctx.textAlign = 'left';
      ctx.fillText(ref.label, padX + 2, y < padTop + 8 ? y + 7 : y - 7);
    }
    // Thresholds beyond the scale are named under the chart rather than squashing the trace.
    const offscale = [
      ...refs.above.map((r) => `↑ ${r.label}`),
      ...refs.below.map((r) => `↓ ${r.label}`),
    ];
    row.axisMiddle.textContent = offscale.join(' · ');

    // Area wash, then the line.
    if (n >= 2) {
      ctx.beginPath();
      traceCurve(ctx, xs, ys);
      ctx.lineTo(xs[n - 1]!, CHART_HEIGHT - padBottom);
      ctx.lineTo(xs[0]!, CHART_HEIGHT - padBottom);
      ctx.closePath();
      ctx.fillStyle = palette.series;
      ctx.globalAlpha = 0.1;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      traceCurve(ctx, xs, ys);
      ctx.strokeStyle = palette.series;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Crosshair (hover or keyboard), else the newest sample's end dot.
    const dotIndex = hover ?? n - 1;
    if (hover !== null) {
      ctx.strokeStyle = palette.inkSoft;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(xs[hover]!) + 0.5, padTop - 4);
      ctx.lineTo(Math.round(xs[hover]!) + 0.5, CHART_HEIGHT - padBottom + 4);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(xs[dotIndex]!, ys[dotIndex]!, 4, 0, Math.PI * 2);
    ctx.fillStyle = palette.series;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.surface;
    ctx.stroke();
  }

  return {
    root,
    get window() {
      return windowId;
    },
    update(state, visible, co2PpmPerHour = null) {
      lastState = state;
      co2Rate = co2PpmPerHour;
      if (!visible) return;
      const key = `${windowId}|${rows.map((r) => r.canvas.clientWidth).join(',')}|${readPalette(root).series}`;
      const hovering = rows.some((r) => r.hover !== null);
      if (history.version === drawnVersion && key === drawnKey && !hovering) {
        // Only the live values can have moved; refresh the readouts cheaply.
        for (const row of rows) {
          row.value.textContent = `${row.metric.format(row.metric.read(state))} ${row.metric.unit}`;
          row.note.textContent = restingNote(row.metric, history.buffers[windowId][row.metric.id].minMax());
        }
        return;
      }
      drawnVersion = history.version;
      drawnKey = key;
      draw(state);
    },
  };
}
