/**
 * The classic moss jar is unchanged by jar types: with the same seed and the
 * same settings it gives exactly what version 0.5.2 gave, bit for bit, over
 * more than a simulated year (tests/regression/classicScenario.ts).
 */
import { describe, expect, it } from 'vitest';
import reference from './fixtures/classic-0.5.2-reference.json';
import { runEngineScenario, runFaunaScenario, type EngineCheckpoint, type FaunaCheckpoint } from './regression/classicScenario';

/** Every number equal to the last bit (Object.is also tells 0 from −0). */
function expectIdentical(actual: unknown, expected: unknown, path: string): void {
  if (typeof expected === 'number') {
    expect(Object.is(actual, expected), `${path}: ${String(actual)} ≠ ${expected}`).toBe(true);
  } else if (Array.isArray(expected)) {
    expect(Array.isArray(actual), `${path} is not a list`).toBe(true);
    const list = actual as unknown[];
    expect(list.length, `${path} length`).toBe(expected.length);
    expected.forEach((item, i) => expectIdentical(list[i], item, `${path}[${i}]`));
  } else if (expected !== null && typeof expected === 'object') {
    expect(actual !== null && typeof actual === 'object', `${path} is not an object`).toBe(true);
    const record = actual as Record<string, unknown>;
    for (const [key, value] of Object.entries(expected)) expectIdentical(record[key], value, `${path}.${key}`);
  } else {
    expect(actual, path).toBe(expected);
  }
}

describe('the classic jar against version 0.5.2', () => {
  it('runs the same year, step for step: every state and flux hashes the same', () => {
    const engine = runEngineScenario();
    const expected = reference.engine as unknown as EngineCheckpoint[];
    expect(engine.map((c) => c.label)).toEqual(expected.map((c) => c.label));
    expect(engine.at(-1)!.state.simTimeMinutes).toBeGreaterThan(365 * 1440);
    engine.forEach((checkpoint, i) => {
      const want = expected[i]!;
      // The full state first, so a failure says what moved, then the hash of every step before it.
      expectIdentical(checkpoint.state, want.state, `${want.label} state`);
      expectIdentical(checkpoint.boundary, want.boundary, `${want.label} boundary`);
      expectIdentical(checkpoint.ledger, want.ledger, `${want.label} ledger`);
      expect(checkpoint.steps, `${want.label} steps`).toBe(want.steps);
      expect(checkpoint.hash, `${want.label} hash`).toBe(want.hash);
    });
  });

  it('lives the same seeded fauna run, and saves the same jar', () => {
    const { checkpoints, save } = runFaunaScenario();
    const expected = reference.fauna as unknown as FaunaCheckpoint[];
    expect(checkpoints.map((c) => c.label)).toEqual(expected.map((c) => c.label));
    checkpoints.forEach((checkpoint, i) => {
      const want = expected[i]!;
      expectIdentical(checkpoint.state, want.state, `${want.label} state`);
      expectIdentical(checkpoint.world, want.world, `${want.label} fauna`);
      expect(checkpoint.hash, `${want.label} hash`).toBe(want.hash);
    });
    // The saved jar's own fields are exactly 0.5.2's (the jar type is a header field of its own).
    expectIdentical(save, reference.save, 'save.state');
    expect(Object.keys(save as object).sort()).toEqual(Object.keys(reference.save).sort());
  });
});
