import { describe, expect, it } from 'vitest';
import {
  CONDENSATE_MAX_ML,
  HYPOXIC_TORPOR_ENTER_O2_PPM,
  HYPOXIC_TORPOR_EXIT_O2_PPM,
  LETHAL_ANOXIA_ENTER_O2_PPM,
  LETHAL_ANOXIA_EXIT_O2_PPM,
  LIGHT_LEVELS,
  MOLAR_MASS_H2O,
  PEAK_PPFD,
} from '../src/simulation/constants';
import {
  DEFAULT_PARAMS,
  classifyHealth,
  clockOf,
  createInitialState,
  daylightFraction,
  environmentAt,
  netCo2PpmPerHour,
  nextHealthStatus,
  phaseOf,
  step,
  stepDetailed,
  validateState,
  type HealthStatus,
  type TerrariumState,
} from '../src/simulation/engine';

const DAY = 1440;
const HOUR = 60;

/** Run day by day, collecting a per-day summary from one-minute samples. */
function runDays(start: TerrariumState, days: number, lightLevel = 1) {
  let s = start;
  const daily: Array<{ co2Mean: number; filmMax: number; filmMin: number; rhMin: number; state: TerrariumState }> = [];
  for (let d = 0; d < days; d++) {
    let co2 = 0;
    let filmMax = 0;
    let filmMin = Infinity;
    let rhMin = Infinity;
    for (let m = 0; m < DAY; m += 10) {
      s = step(s, 10, { lightLevel });
      co2 += s.co2Ppm;
      filmMax = Math.max(filmMax, s.condensedWaterMl);
      filmMin = Math.min(filmMin, s.condensedWaterMl);
      rhMin = Math.min(rhMin, s.relativeHumidity);
    }
    daily.push({ co2Mean: co2 / (DAY / 10), filmMax, filmMin, rhMin, state: s });
  }
  return { state: s, daily };
}

describe('initial state', () => {
  it('matches the specified baseline', () => {
    const s = createInitialState();
    expect(s).toMatchObject({
      co2Ppm: 1000,
      o2Ppm: 209_500,
      mossBiomassGrams: 3.0,
      isopodCount: 2,
      springtailCount: 30,
      healthStatus: 'optimal',
    });
    expect(s.soilWaterMm).toBeGreaterThan(8);
    expect(s.soilWaterMm).toBeLessThanOrEqual(50);
    expect(s.relativeHumidity).toBeLessThanOrEqual(100);
    expect(s.condensedWaterMl).toBeLessThanOrEqual(1.2);
    expect(validateState(s)).toEqual([]);
  });

  it('starts at 07:00 on day 1 with a consistent day/night phase', () => {
    const s = createInitialState();
    expect(clockOf(s.simTimeMinutes)).toEqual({ day: 1, hour: 7, minute: 0 });
    expect(s.dayNightPhase).toBeCloseTo(7 / 24, 12);
  });

  it('derives the phase from simTimeMinutes and the health from O₂', () => {
    const s = createInitialState({ simTimeMinutes: 3 * DAY + 12 * HOUR, o2Ppm: 100_000 });
    expect(s.dayNightPhase).toBe(0.5);
    expect(s.healthStatus).toBe('hypoxic_torpor');
  });

  it('rejects impossible overrides', () => {
    const bad: Array<Partial<TerrariumState>> = [
      { co2Ppm: -1 },
      { o2Ppm: Number.NaN },
      { relativeHumidity: 101 },
      { condensedWaterMl: 1.5 },
      { soilWaterMm: 51 },
      { soilWaterMm: -0.1 },
      { mossBiomassGrams: -3 },
      { isopodCount: 2.5 },
      { springtailCount: -1 },
      { co2Ppm: 900_000, o2Ppm: 200_000 },
    ];
    for (const overrides of bad) expect(() => createInitialState(overrides), JSON.stringify(overrides)).toThrow(RangeError);
  });
});

describe('stepping', () => {
  it('is pure: never mutates its input and is deterministic', () => {
    const s0 = Object.freeze(createInitialState());
    const a = step(s0, 90);
    const b = step(s0, 90);
    expect(a).toEqual(b);
    expect(a).not.toBe(s0);
    expect(s0.simTimeMinutes).toBe(420);
  });

  it('advances the clock and keeps the phase in step with it', () => {
    let s = createInitialState();
    for (let i = 0; i < 2000; i++) {
      s = step(s, 1);
      expect(s.dayNightPhase).toBeGreaterThanOrEqual(0);
      expect(s.dayNightPhase).toBeLessThan(1);
      expect(s.dayNightPhase).toBe(phaseOf(s.simTimeMinutes));
    }
    expect(s.simTimeMinutes).toBe(420 + 2000);
  });

  it('gives the same answer for one long step as for many one-minute steps', () => {
    const s0 = createInitialState();
    const long = step(s0, 6 * HOUR);
    let short = s0;
    for (let i = 0; i < 6 * HOUR; i++) short = step(short, 1);
    for (const key of ['co2Ppm', 'o2Ppm', 'soilWaterMm', 'relativeHumidity', 'condensedWaterMl', 'mossBiomassGrams', 'detritusGrams'] as const) {
      expect(Math.abs(long[key] - short[key]) / Math.max(1, Math.abs(short[key])), key).toBeLessThan(1e-9);
    }
    expect(long.simTimeMinutes).toBe(short.simTimeMinutes);
  });

  it('converges as the step shrinks', () => {
    const s0 = createInitialState();
    const coarse = step(s0, DAY); // 1-minute sub-steps
    let fine = s0;
    for (let i = 0; i < 4 * DAY; i++) fine = step(fine, 0.25);
    expect(Math.abs(coarse.co2Ppm - fine.co2Ppm) / fine.co2Ppm).toBeLessThan(0.01);
    expect(Math.abs(coarse.condensedWaterMl - fine.condensedWaterMl)).toBeLessThan(0.02);
    expect(Math.abs(coarse.relativeHumidity - fine.relativeHumidity)).toBeLessThan(0.5);
    expect(Math.abs(coarse.mossBiomassGrams - fine.mossBiomassGrams)).toBeLessThan(1e-4);
  });

  it('treats a zero-length step as a no-op and rejects invalid input', () => {
    const s0 = createInitialState();
    expect(step(s0, 0)).toEqual(s0);
    expect(() => step(s0, -1)).toThrow(RangeError);
    expect(() => step(s0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => step(s0, 1, { lightLevel: -0.5 })).toThrow(RangeError);
  });

  it('keeps the Phase 1 fauna populations fixed', () => {
    let s = createInitialState();
    for (let d = 0; d < 60; d++) {
      s = step(s, DAY, { lightLevel: 0 });
      expect(s.isopodCount).toBe(2);
      expect(s.springtailCount).toBe(30);
    }
  });
});

describe('environment', () => {
  it('follows a half-sine daylight curve from 06:00 to 18:00', () => {
    expect(daylightFraction(0)).toBe(0);
    expect(daylightFraction(0.2)).toBe(0);
    expect(daylightFraction(0.5)).toBeCloseTo(1, 12);
    expect(daylightFraction(0.375)).toBeCloseTo(Math.SQRT1_2, 12);
    expect(daylightFraction(0.8)).toBe(0);
  });

  it('scales the photon flux with the light placement', () => {
    const noon = 12 * HOUR;
    expect(environmentAt(noon, DEFAULT_PARAMS).ppfd).toBeCloseTo(PEAK_PPFD, 9);
    expect(environmentAt(noon, { lightLevel: LIGHT_LEVELS.bright }).ppfd).toBeCloseTo(PEAK_PPFD * 1.8, 9);
    expect(environmentAt(noon, { lightLevel: LIGHT_LEVELS.dark }).ppfd).toBe(0);
    expect(environmentAt(0, DEFAULT_PARAMS).ppfd).toBe(0);
  });

  it('keeps temperatures in a room-like 18–22 °C band, glass leading the substrate', () => {
    for (let m = 0; m < DAY; m += 15) {
      const env = environmentAt(m);
      for (const t of [env.glassTempC, env.substrateTempC, env.airTempC]) {
        expect(t).toBeGreaterThanOrEqual(17.99);
        expect(t).toBeLessThanOrEqual(22.01);
      }
    }
    expect(environmentAt(10 * HOUR).glassTempC).toBeGreaterThan(environmentAt(10 * HOUR).substrateTempC);
    expect(environmentAt(22 * HOUR).glassTempC).toBeLessThan(environmentAt(22 * HOUR).substrateTempC);
  });
});

describe('the balanced jar', () => {
  const { state, daily } = runDays(createInitialState(), 120);

  it('settles into a steady daily CO₂ cycle around ~1000 ppm', () => {
    const late = daily.slice(-30).map((d) => d.co2Mean);
    for (const mean of late) {
      expect(mean).toBeGreaterThan(800);
      expect(mean).toBeLessThan(1300);
    }
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(5);
  });

  it('keeps moss and detritus stable and the fauna healthy', () => {
    expect(Math.abs(state.mossBiomassGrams - 3.0) / 3.0).toBeLessThan(0.01);
    expect(Math.abs(state.detritusGrams - 1.0) / 1.0).toBeLessThan(0.01);
    expect(daily.every((d) => d.state.healthStatus === 'optimal')).toBe(true);
    expect(state.o2Ppm / 1e4).toBeGreaterThan(20.8);
  });

  it('keeps the soil moist and the air humid', () => {
    expect(state.soilWaterMm).toBeGreaterThan(30);
    expect(state.soilWaterMm).toBeLessThan(34);
    for (const d of daily) expect(d.rhMin).toBeGreaterThan(90);
  });

  it('fogs the glass every night and clears it every afternoon', () => {
    for (const d of daily.slice(1)) {
      expect(d.filmMax).toBeGreaterThan(0.3);
      expect(d.filmMax).toBeLessThanOrEqual(CONDENSATE_MAX_ML + 1e-9);
      expect(d.filmMin).toBeLessThan(0.02);
    }
  });

  it('fixes ~100 µmol CO₂ a day and swings CO₂ down by day and up by night', () => {
    const atDusk = step(state, ((18 * HOUR - (state.simTimeMinutes % DAY)) + DAY) % DAY);
    const night = stepDetailed(atDusk, 12 * HOUR);
    const day = stepDetailed(night.state, 12 * HOUR);
    expect(netCo2PpmPerHour(night.fluxes)).toBeGreaterThan(20);
    expect(netCo2PpmPerHour(day.fluxes)).toBeLessThan(-20);
    expect(night.fluxes.photosynthesis).toBe(0);
    expect(day.fluxes.photosynthesis).toBeGreaterThan(50);
    expect(day.fluxes.photosynthesis).toBeLessThan(200);
    // Overnight the glass collects a few hundred milligrams of dew.
    const dewMg = (night.fluxes.condensation * MOLAR_MASS_H2O) / 1000;
    expect(dewMg).toBeGreaterThan(200);
    expect(dewMg).toBeLessThan(1200);
  });
});

describe('light regimes', () => {
  it('draws CO₂ lower in bright light and lets it build in dim light', () => {
    const bright = runDays(createInitialState(), 40, LIGHT_LEVELS.bright).daily.at(-1)!.co2Mean;
    const window = runDays(createInitialState(), 40, LIGHT_LEVELS.window).daily.at(-1)!.co2Mean;
    const dim = runDays(createInitialState(), 40, LIGHT_LEVELS.dim).daily.at(-1)!.co2Mean;
    expect(bright).toBeLessThan(window);
    expect(window).toBeLessThan(dim);
    expect(dim).toBeLessThan(20_000);
  });

  it('suffocates a jar kept in the dark: torpor first, then lethal anoxia', () => {
    let s = createInitialState();
    const statuses: HealthStatus[] = [];
    let torporDay = -1;
    let lethalDay = -1;
    let previousO2 = s.o2Ppm;
    for (let d = 1; d <= 300; d++) {
      s = step(s, DAY, { lightLevel: 0 });
      expect(s.o2Ppm).toBeLessThanOrEqual(previousO2 + 1e-9); // no photosynthesis: O₂ only falls
      previousO2 = s.o2Ppm;
      if (statuses.at(-1) !== s.healthStatus) statuses.push(s.healthStatus);
      if (torporDay < 0 && s.healthStatus === 'hypoxic_torpor') torporDay = d;
      if (lethalDay < 0 && s.healthStatus === 'lethal_anoxia') lethalDay = d;
    }
    expect(statuses).toEqual(['optimal', 'hypoxic_torpor', 'lethal_anoxia']);
    expect(torporDay).toBeGreaterThan(30);
    expect(torporDay).toBeLessThan(120);
    expect(lethalDay).toBeGreaterThan(torporDay);
    expect(s.mossBiomassGrams).toBeLessThan(2.0);
    expect(s.co2Ppm + s.o2Ppm).toBeCloseTo(createInitialState().co2Ppm + createInitialState().o2Ppm, 6);
  });

  it('recovers through torpor once light returns to a hypoxic jar', () => {
    let s = createInitialState({ co2Ppm: 120_000, o2Ppm: 90_500 });
    expect(s.healthStatus).toBe('hypoxic_torpor');
    let recoveredDay = -1;
    for (let d = 1; d <= 720 && recoveredDay < 0; d++) {
      s = step(s, DAY, { lightLevel: LIGHT_LEVELS.bright });
      if (s.healthStatus === 'optimal') recoveredDay = d;
    }
    expect(recoveredDay).toBeGreaterThan(0);
    // Recovery needs O₂ above the exit threshold at some point in the day; the
    // dawn reading may dip below it again without re-entering torpor (hysteresis).
    expect(s.o2Ppm).toBeGreaterThan(HYPOXIC_TORPOR_ENTER_O2_PPM);
    expect(s.o2Ppm).toBeGreaterThan(HYPOXIC_TORPOR_EXIT_O2_PPM - 5_000);
  });
});

describe('moisture extremes', () => {
  it('desiccates and kills back the moss when the soil starts below the wilting point', () => {
    let s = createInitialState({ soilWaterMm: 6 });
    s = step(s, 90 * DAY);
    expect(s.mossBiomassGrams).toBeLessThan(1.5);
    expect(s.detritusGrams).toBeGreaterThan(1.0);
  });

  it('slows decomposition in waterlogged soil, so litter accumulates', () => {
    const wet = step(createInitialState({ soilWaterMm: 49 }), 120 * DAY);
    const moist = step(createInitialState(), 120 * DAY);
    expect(wet.detritusGrams).toBeGreaterThan(moist.detritusGrams);
  });
});

describe('health diagnostics', () => {
  it('classifies O₂ levels without history', () => {
    expect(classifyHealth(209_500)).toBe('optimal');
    expect(classifyHealth(HYPOXIC_TORPOR_ENTER_O2_PPM - 1)).toBe('hypoxic_torpor');
    expect(classifyHealth(LETHAL_ANOXIA_ENTER_O2_PPM - 1)).toBe('lethal_anoxia');
  });

  it('applies hysteresis between optimal and torpor', () => {
    expect(nextHealthStatus('optimal', 125_000)).toBe('optimal');
    expect(nextHealthStatus('optimal', 119_000)).toBe('hypoxic_torpor');
    expect(nextHealthStatus('hypoxic_torpor', 125_000)).toBe('hypoxic_torpor');
    expect(nextHealthStatus('hypoxic_torpor', 131_000)).toBe('optimal');
  });

  it('applies hysteresis between torpor and lethal anoxia', () => {
    expect(nextHealthStatus('hypoxic_torpor', 25_000)).toBe('hypoxic_torpor');
    expect(nextHealthStatus('hypoxic_torpor', 19_000)).toBe('lethal_anoxia');
    expect(nextHealthStatus('lethal_anoxia', 25_000)).toBe('lethal_anoxia');
    expect(nextHealthStatus('lethal_anoxia', LETHAL_ANOXIA_EXIT_O2_PPM + 1)).toBe('hypoxic_torpor');
    expect(nextHealthStatus('lethal_anoxia', 200_000)).toBe('optimal');
    expect(nextHealthStatus('optimal', 10_000)).toBe('lethal_anoxia');
  });
});

describe('clock', () => {
  it('reads days, hours and minutes from simulation time', () => {
    expect(clockOf(0)).toEqual({ day: 1, hour: 0, minute: 0 });
    expect(clockOf(DAY - 1)).toEqual({ day: 1, hour: 23, minute: 59 });
    expect(clockOf(3 * DAY + 13 * HOUR + 7.9)).toEqual({ day: 4, hour: 13, minute: 7 });
  });

  it('wraps the phase every day', () => {
    expect(phaseOf(0)).toBe(0);
    expect(phaseOf(DAY / 2)).toBe(0.5);
    expect(phaseOf(DAY)).toBe(0);
    expect(phaseOf(10 * DAY + 360)).toBe(0.25);
  });
});
