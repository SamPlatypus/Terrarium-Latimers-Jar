/**
 * The desert jar's chemistry is unchanged by later jar types: with the same
 * settings it gives exactly what version 0.6.1 gave, bit for bit, over more
 * than a simulated year (tests/regression/desertScenario.ts).
 */
import { describe, expect, it } from 'vitest';
import reference from './fixtures/desert-0.6.1-reference.json';
import { runDesertScenario, type DesertCheckpoint } from './regression/desertScenario';

/** Every number equal to the last bit (Object.is also tells 0 from −0). */
function expectIdentical(actual: unknown, expected: unknown, path: string): void {
  if (typeof expected === 'number') {
    expect(Object.is(actual, expected), `${path}: ${String(actual)} ≠ ${expected}`).toBe(true);
  } else if (expected !== null && typeof expected === 'object') {
    expect(actual !== null && typeof actual === 'object', `${path} is not an object`).toBe(true);
    const record = actual as Record<string, unknown>;
    for (const [key, value] of Object.entries(expected)) expectIdentical(record[key], value, `${path}.${key}`);
  } else {
    expect(actual, path).toBe(expected);
  }
}

describe('the desert jar against version 0.6.1', () => {
  it('runs the same year, step for step: every state and flux hashes the same, the succulent and its acid included', () => {
    const engine = runDesertScenario();
    const expected = reference.engine as unknown as DesertCheckpoint[];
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
});
