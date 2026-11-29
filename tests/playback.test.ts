import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPEED_ID,
  SPEED_PRESETS,
  createPlaybackClock,
  displaySmoothingSeconds,
  smoothToward,
  speedById,
} from '../src/playback';

/** Drive a clock with evenly spaced frames and total the steps it hands out. */
function run(clock: ReturnType<typeof createPlaybackClock>, frames: number, frameMs: number, speed: number, startMs = 0): number {
  let steps = 0;
  for (let i = 0; i <= frames; i++) steps += clock.tick(startMs + i * frameMs, speed);
  return steps;
}

describe('playback clock', () => {
  it('owes nothing on the very first frame', () => {
    const clock = createPlaybackClock();
    expect(clock.tick(1000, 60)).toBe(0);
  });

  it('delivers simulated minutes at the requested rate', () => {
    const clock = createPlaybackClock();
    expect(run(clock, 60, 1000 / 60, 60)).toBe(60); // 1 h/s for one second of 60 fps frames
  });

  it('accumulates fractional steps across frames', () => {
    const clock = createPlaybackClock();
    const perFrame: number[] = [];
    clock.tick(0, 10);
    for (let i = 1; i <= 60; i++) perFrame.push(clock.tick((i * 1000) / 60, 10));
    expect(perFrame.reduce((a, b) => a + b, 0)).toBe(10);
    expect(Math.max(...perFrame)).toBe(1);
  });

  it('caps the time credited after a stall, instead of freezing to catch up', () => {
    const clock = createPlaybackClock({ maxFrameSeconds: 0.25 });
    clock.tick(0, 60);
    expect(clock.tick(10_000, 60)).toBe(15); // 0.25 s × 60 min/s
  });

  it('accrues nothing while paused', () => {
    const clock = createPlaybackClock();
    expect(run(clock, 120, 1000 / 60, 0)).toBe(0);
    // Resuming owes only the time since the last frame (0.1 s × 60 min/s), not the paused span.
    expect(clock.tick(2100, 60)).toBe(6);
  });

  it('drops a partial backlog and forgets the last frame on reset', () => {
    const clock = createPlaybackClock();
    clock.tick(0, 60);
    clock.tick(10, 60); // 0.6 min accrued
    clock.dropBacklog();
    expect(clock.tick(20, 60)).toBe(0);
    clock.reset();
    expect(clock.tick(5_000, 60)).toBe(0);
    expect(clock.tick(5_250, 60)).toBe(15);
  });
});

describe('speed presets', () => {
  it('offers distinct, increasing speeds', () => {
    const ids = SPEED_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (let i = 1; i < SPEED_PRESETS.length; i++) {
      expect(SPEED_PRESETS[i]!.simMinutesPerSecond).toBeGreaterThan(SPEED_PRESETS[i - 1]!.simMinutesPerSecond);
    }
  });

  it('defaults to one simulated hour per second', () => {
    expect(speedById(DEFAULT_SPEED_ID).simMinutesPerSecond).toBe(60);
    expect(speedById('nonsense').id).toBe(DEFAULT_SPEED_ID);
  });
});

describe('display smoothing', () => {
  it('converges on its target', () => {
    let value = 0;
    for (let i = 0; i < 600; i++) value = smoothToward(value, 1, 1 / 60, 0.5);
    expect(value).toBeCloseTo(1, 6);
  });

  it('is independent of frame rate', () => {
    const oneFrame = smoothToward(0, 1, 0.1, 0.4);
    const twoFrames = smoothToward(smoothToward(0, 1, 0.05, 0.4), 1, 0.05, 0.4);
    expect(twoFrames).toBeCloseTo(oneFrame, 12);
  });

  it('damps the day/night cycle hard enough at time-lapse speeds not to strobe', () => {
    // At a day per second or faster, a 1 Hz (or faster) light cycle must be attenuated.
    const tau = displaySmoothingSeconds(1440);
    const attenuationAt1Hz = 1 / Math.sqrt(1 + (2 * Math.PI * tau) ** 2);
    expect(attenuationAt1Hz).toBeLessThan(0.35);
    expect(displaySmoothingSeconds(60)).toBeLessThan(0.1);
    expect(displaySmoothingSeconds(7 * 1440)).toBeGreaterThanOrEqual(displaySmoothingSeconds(1440));
  });
});
