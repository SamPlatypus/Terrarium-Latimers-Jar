/**
 * Real-time pacing for the fixed-step engine.
 *
 * The engine always integrates in SIM_DT_MINUTES steps; this module decides how
 * many of them a rendered frame owes, given the wall-clock time that has passed
 * and the chosen playback speed. It never asks for more than a bounded amount of
 * work per frame, so a stalled tab or a slow device drops time instead of
 * freezing ("spiral of death").
 */
import { MINUTES_PER_DAY, MINUTES_PER_HOUR, SIM_DT_MINUTES } from './simulation/constants';

export interface SpeedPreset {
  readonly id: string;
  /** Compact label for the speed control. */
  readonly label: string;
  /** Spoken/long form for assistive tech. */
  readonly description: string;
  readonly simMinutesPerSecond: number;
}

export const SPEED_PRESETS: readonly SpeedPreset[] = [
  { id: '10m', label: '10 min/s', description: '10 minutes per second', simMinutesPerSecond: 10 },
  { id: '1h', label: '1 h/s', description: '1 hour per second', simMinutesPerSecond: MINUTES_PER_HOUR },
  { id: '1d', label: '1 d/s', description: '1 day per second', simMinutesPerSecond: MINUTES_PER_DAY },
  { id: '1w', label: '1 wk/s', description: '1 week per second', simMinutesPerSecond: 7 * MINUTES_PER_DAY },
  { id: '1mo', label: '1 mo/s', description: '30 days per second', simMinutesPerSecond: 30 * MINUTES_PER_DAY },
];

export const DEFAULT_SPEED_ID = '1h';

export function speedById(id: string): SpeedPreset {
  return SPEED_PRESETS.find((preset) => preset.id === id) ?? SPEED_PRESETS[1]!;
}

export interface PlaybackClockOptions {
  /** Size of one engine step in simulated minutes. */
  readonly dtMinutes?: number;
  /** Longest wall-clock gap credited to a single frame (seconds). */
  readonly maxFrameSeconds?: number;
}

export interface PlaybackClock {
  /**
   * Report a frame at `nowMs` (e.g. the requestAnimationFrame timestamp) and
   * get back how many whole engine steps are due at `simMinutesPerSecond`.
   * Pass 0 while paused: time passes but nothing accrues.
   */
  tick(nowMs: number, simMinutesPerSecond: number): number;
  /** Forget any partially accrued step (after a reset, or when work was dropped). */
  dropBacklog(): void;
  /** Forget the previous frame time too, e.g. after the tab was hidden. */
  reset(): void;
}

export function createPlaybackClock(options: PlaybackClockOptions = {}): PlaybackClock {
  const dt = options.dtMinutes ?? SIM_DT_MINUTES;
  const maxFrameSeconds = options.maxFrameSeconds ?? 0.25;
  let lastMs: number | null = null;
  let accrued = 0; // simulated minutes owed but not yet stepped

  return {
    tick(nowMs, simMinutesPerSecond) {
      if (lastMs === null) {
        lastMs = nowMs;
        return 0;
      }
      const elapsedSeconds = Math.min(Math.max(0, (nowMs - lastMs) / 1000), maxFrameSeconds);
      lastMs = nowMs;
      accrued += elapsedSeconds * Math.max(0, simMinutesPerSecond);
      const steps = Math.floor(accrued / dt + 1e-9);
      accrued = Math.max(0, accrued - steps * dt);
      return steps;
    },
    dropBacklog() {
      accrued = 0;
    },
    reset() {
      accrued = 0;
      lastMs = null;
    },
  };
}

/**
 * Exponential smoothing that is independent of frame rate: the value closes
 * (1 − e^(−Δt/τ)) of the gap to its target each frame.
 */
export function smoothToward(current: number, target: number, elapsedSeconds: number, tauSeconds: number): number {
  if (tauSeconds <= 0 || !Number.isFinite(current)) return target;
  return target + (current - target) * Math.exp(-Math.max(0, elapsedSeconds) / tauSeconds);
}

/**
 * Display smoothing time constant for a playback speed. Above about a day per
 * second the day/night cycle would strobe, so lighting and dew are low-passed
 * hard enough that the scene shows the average rather than flashing.
 */
export function displaySmoothingSeconds(simMinutesPerSecond: number): number {
  if (simMinutesPerSecond >= 7 * MINUTES_PER_DAY) return 1.2;
  if (simMinutesPerSecond >= MINUTES_PER_DAY) return 0.6;
  return 0.08;
}
