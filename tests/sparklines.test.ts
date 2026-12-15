import { describe, expect, it } from 'vitest';
import {
  METRICS,
  RingBuffer,
  TelemetryHistory,
  WINDOWS,
  autoscale,
  formatAgo,
  monotoneTangents,
  placeReferences,
} from '../src/components/sparklines';
import { createInitialState, step } from '../src/simulation/engine';

const DAY = 1440;

/** Step a jar forward on the history's sampling grid, as the app does. */
function runRecording(days: number, history = new TelemetryHistory()) {
  let s = createInitialState();
  history.record(s);
  const end = s.simTimeMinutes + days * DAY;
  while (s.simTimeMinutes < end) {
    s = step(s, Math.min(TelemetryHistory.minutesToNextSample(s.simTimeMinutes), end - s.simTimeMinutes));
    history.record(s);
  }
  return { state: s, history };
}

describe('ring buffer', () => {
  it('keeps the newest values, oldest first, at a fixed capacity', () => {
    const b = new RingBuffer(4);
    for (let i = 1; i <= 10; i++) b.push(i);
    expect(b.length).toBe(4);
    expect([0, 1, 2, 3].map((i) => b.at(i))).toEqual([7, 8, 9, 10]);
    expect(b.newest()).toBe(10);
    expect(b.minMax()).toEqual([7, 10]);
    b.clear();
    expect(b.length).toBe(0);
    expect(b.minMax()).toBeNull();
  });

  it('never grows, however many samples pass through it', () => {
    const b = new RingBuffer(144);
    for (let i = 0; i < 1_000_000; i++) b.push(Math.sin(i));
    expect(b.length).toBe(144);
    expect(b.storageLength).toBe(144);
  });
});

describe('telemetry history', () => {
  it('samples every 10 sim-minutes for 24 h and every sim-hour for 7 d', () => {
    expect(WINDOWS.map((w) => [w.id, w.intervalMinutes, w.capacity])).toEqual([
      ['24h', 10, 144],
      ['7d', 60, 168],
    ]);
    expect(WINDOWS[0]!.intervalMinutes * WINDOWS[0]!.capacity).toBe(DAY);
    expect(WINDOWS[1]!.intervalMinutes * WINDOWS[1]!.capacity).toBe(7 * DAY);
  });

  it('finds the next sampling boundary from any time', () => {
    expect(TelemetryHistory.minutesToNextSample(420)).toBe(10);
    expect(TelemetryHistory.minutesToNextSample(423)).toBeCloseTo(7, 12);
    expect(TelemetryHistory.minutesToNextSample(429.5)).toBeCloseTo(0.5, 12);
  });

  it('fills both windows on exact boundaries, without duplicates', () => {
    const { state, history } = runRecording(8);
    for (const m of METRICS) {
      expect(history.buffers['24h'][m.id].length).toBe(144);
      expect(history.buffers['7d'][m.id].length).toBe(168);
    }
    expect(history.lastSampleAt['24h']).toBe(state.simTimeMinutes);
    expect(history.lastSampleAt['7d']! % 60).toBe(0);
    // Recording the same moment twice adds nothing.
    const before = history.version;
    expect(history.record(state)).toBe(false);
    expect(history.version).toBe(before);
    // The newest 24 h sample is the live state.
    expect(history.buffers['24h'].co2.newest()).toBe(state.co2Ppm);
  });

  it('holds constant memory over a multi-year run', () => {
    const { history } = runRecording(3 * 365);
    for (const w of WINDOWS) {
      for (const m of METRICS) expect(history.buffers[w.id][m.id].storageLength).toBe(w.capacity);
    }
  });

  it('draws the day as a smooth wave: small steps between neighbouring samples', () => {
    const { history } = runRecording(12);
    const co2 = history.buffers['24h'].co2;
    const [lo, hi] = co2.minMax()!;
    expect(hi - lo).toBeGreaterThan(400); // a real diurnal swing
    let largestStep = 0;
    for (let i = 1; i < co2.length; i++) largestStep = Math.max(largestStep, Math.abs(co2.at(i) - co2.at(i - 1)));
    expect(largestStep / (hi - lo)).toBeLessThan(0.06);
  });

  it('clears on reset', () => {
    const { history } = runRecording(1);
    history.clear();
    expect(history.buffers['24h'].co2.length).toBe(0);
    expect(history.lastSampleAt['24h']).toBeNull();
  });
});

describe('scales and curves', () => {
  it('auto-scales to the data with padding, ignoring references', () => {
    const [lo, hi] = autoscale(600, 1400, 40);
    expect(lo).toBeLessThan(600);
    expect(hi).toBeGreaterThan(1400);
    expect(hi - lo).toBeCloseTo(800 * 1.24, 9);
    // The references the moss jar draws: each jar shows only its own plant's compensation point.
    const forJar = (jar: 'classic' | 'desert' | 'alpine') =>
      METRICS[0]!.references.filter((ref) => ref.jars === undefined || ref.jars.includes(jar));
    const refs = placeReferences(forJar('classic'), lo, hi);
    expect(refs.inside).toEqual([]);
    expect(refs.below.map((r) => r.value).sort((a, b) => a - b)).toEqual([60, 400]);
    expect(forJar('alpine').map((r) => r.value).sort((a, b) => a - b)).toEqual([50, 400]);
    expect(forJar('desert').map((r) => r.value)).toEqual([400]);
    // Where the animals go still: 12 % O₂ in the moss and desert jars, 10 % in the alpine jar.
    const o2 = (jar: 'classic' | 'desert' | 'alpine') => METRICS[1]!.references.filter((ref) => ref.jars?.includes(jar)).map((r) => r.value);
    expect([o2('classic'), o2('desert'), o2('alpine')]).toEqual([[12], [12], [10]]);
  });

  it('keeps a flat trace from being blown up into noise', () => {
    const [lo, hi] = autoscale(20.95, 20.95, 0.1);
    expect(hi - lo).toBeCloseTo(0.1 * 1.24, 12);
  });

  it('shows a threshold once the trace reaches it', () => {
    const [lo, hi] = autoscale(380, 1100, 40);
    expect(placeReferences(METRICS[0]!.references, lo, hi).inside.map((r) => r.value)).toEqual([400]);
  });

  it('interpolates monotonically: no invented peaks between samples', () => {
    const xs = [0, 1, 2, 3, 4, 5];
    const ys = [0, 0.1, 3, 3.05, 3.05, 8];
    const m = monotoneTangents(xs, ys);
    for (let i = 0; i < xs.length - 1; i++) {
      // Hermite segment with these tangents stays within its endpoints' range.
      for (let k = 1; k < 20; k++) {
        const t = k / 20;
        const h00 = 2 * t ** 3 - 3 * t ** 2 + 1;
        const h10 = t ** 3 - 2 * t ** 2 + t;
        const h01 = -2 * t ** 3 + 3 * t ** 2;
        const h11 = t ** 3 - t ** 2;
        const y = h00 * ys[i]! + h10 * m[i]! + h01 * ys[i + 1]! + h11 * m[i + 1]!;
        expect(y).toBeGreaterThanOrEqual(Math.min(ys[i]!, ys[i + 1]!) - 1e-12);
        expect(y).toBeLessThanOrEqual(Math.max(ys[i]!, ys[i + 1]!) + 1e-12);
      }
    }
  });

  it('reads elapsed time the way people say it', () => {
    expect(formatAgo(0)).toBe('now');
    expect(formatAgo(40)).toBe('40 min ago');
    expect(formatAgo(180)).toBe('3 h ago');
    expect(formatAgo(53 * 60)).toBe('2 d 5 h ago');
    expect(formatAgo(48 * 60)).toBe('2 d ago');
  });
});
