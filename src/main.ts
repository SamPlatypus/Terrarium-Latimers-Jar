/**
 * Latimer's Jar — application entry point.
 *
 * Owns the single source of truth (the TerrariumState), advances it with the
 * fixed-step engine at the chosen playback speed, and hands read-only views to
 * the canvas renderer and the HUD.
 */
import './styles.css';
import { createHud } from './components/hud';
import {
  DEFAULT_SPEED_ID,
  createPlaybackClock,
  displaySmoothingSeconds,
  smoothToward,
  speedById,
  type SpeedPreset,
} from './playback';
import { createJarRenderer } from './render/jarCanvas';
import { LIGHT_LEVELS, MINUTES_PER_HOUR, SIM_DT_MINUTES, type LightLevelName } from './simulation/constants';
import {
  createInitialState,
  environmentAt,
  ledgerDrift,
  massLedger,
  netCo2PpmPerHour,
  stepDetailed,
  zeroFluxes,
  type MassLedger,
  type SimulationParams,
  type StepFluxes,
  type TerrariumState,
} from './simulation/engine';

/** Wall-clock budget for simulation work in one frame; the rest is dropped. */
const FRAME_BUDGET_MS = 8;
/** Steps are run in chunks so the budget can be checked between them. */
const CHUNK_MINUTES = 240;
const HUD_INTERVAL_MS = 100;
/** The scene changes slowly; 30 redraws a second is indistinguishable and halves the cost. */
const SCENE_INTERVAL_MS = 1000 / 30;

function addFluxes(into: StepFluxes, from: StepFluxes): void {
  for (const key of Object.keys(into) as Array<keyof StepFluxes>) into[key] += from[key];
}

function isLightName(value: string | null): value is LightLevelName {
  return value !== null && Object.hasOwn(LIGHT_LEVELS, value);
}

function required<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

function boot(): void {
  const canvas = required<HTMLCanvasElement>('jar');
  const stage = required<HTMLElement>('stage');
  const query = new URLSearchParams(location.search);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Simulation state ──
  let lightName: LightLevelName = isLightName(query.get('light')) ? (query.get('light') as LightLevelName) : 'window';
  let params: SimulationParams = { lightLevel: LIGHT_LEVELS[lightName] };
  let speed: SpeedPreset = speedById(query.get('speed') ?? DEFAULT_SPEED_ID);
  let playing = !(query.has('paused') || reducedMotion);
  let state: TerrariumState = createInitialState();
  let sealedLedger: MassLedger = massLedger(state);
  let trend: number | null = null;
  let achievedSpeedRatio = 1;

  // Optional fast-forward for sharing a moment: ?at=<simulated minutes since day 1, 00:00>.
  const at = Number(query.get('at'));
  if (Number.isFinite(at) && at > state.simTimeMinutes) {
    const result = stepDetailed(state, Math.min(at, 3650 * 1440) - state.simTimeMinutes, params);
    state = result.state;
  }

  // ── Display smoothing (presentation only; the simulation stays exact) ──
  const firstEnv = environmentAt(state.simTimeMinutes, params);
  let shownAmbient = firstEnv.daylight * params.lightLevel;
  let shownDaylight = firstEnv.daylight;
  let shownDew = state.condensedWaterMl;

  const renderer = createJarRenderer(canvas);
  const clock = createPlaybackClock({ dtMinutes: SIM_DT_MINUTES });
  let sceneDirty = true;
  let forceScene = true;
  let lastSceneAt = -Infinity;
  let shownHealth = state.healthStatus;
  let hudDirty = true;
  let lastHudAt = -Infinity;
  let lastFrameAt = performance.now();
  let lastDescription = '';

  const hud = createHud(
    { top: required('hud-top'), log: required('hud-log'), dock: required('hud-dock') },
    {
      onTogglePlay() {
        playing = !playing;
        clock.reset();
        achievedSpeedRatio = 1;
        hudDirty = true;
        lastHudAt = -Infinity;
      },
      onStepHour() {
        const result = stepDetailed(state, MINUTES_PER_HOUR, params);
        state = result.state;
        trend = netCo2PpmPerHour(result.fluxes);
        sceneDirty = hudDirty = forceScene = true;
        lastHudAt = -Infinity;
      },
      onReset() {
        state = createInitialState();
        sealedLedger = massLedger(state);
        trend = null;
        shownDew = state.condensedWaterMl;
        clock.reset();
        sceneDirty = hudDirty = forceScene = true;
        lastHudAt = -Infinity;
      },
      onSpeedChange(id) {
        speed = speedById(id);
        clock.dropBacklog();
        achievedSpeedRatio = 1;
        hudDirty = true;
        lastHudAt = -Infinity;
      },
      onLightChange(name) {
        lightName = name;
        params = { lightLevel: LIGHT_LEVELS[name] };
        sceneDirty = hudDirty = forceScene = true;
        lastHudAt = -Infinity;
      },
    },
  );

  // ── Sizing ──
  const resize = (): void => {
    const box = canvas.getBoundingClientRect();
    renderer.resize(box.width, box.height, window.devicePixelRatio || 1);
    sceneDirty = forceScene = true;
  };
  new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  resize();

  // ── Keyboard: Space plays/pauses, → advances an hour (outside form controls) ──
  window.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement | null;
    if (target && target.closest('input, button, select, textarea, [contenteditable="true"]')) return;
    if (event.key === ' ') {
      event.preventDefault();
      required<HTMLButtonElement>('play-toggle').click();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      required<HTMLButtonElement>('step-hour').click();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clock.reset();
  });

  // ── Frame loop ──
  const frame = (now: number): void => {
    const elapsed = Math.min(0.25, Math.max(0, (now - lastFrameAt) / 1000));
    lastFrameAt = now;

    const due = clock.tick(now, playing ? speed.simMinutesPerSecond : 0) * SIM_DT_MINUTES;
    if (due > 0) {
      const started = performance.now();
      const fluxes = zeroFluxes();
      let ran = 0;
      while (ran < due) {
        const result = stepDetailed(state, Math.min(CHUNK_MINUTES, due - ran), params);
        state = result.state;
        addFluxes(fluxes, result.fluxes);
        ran += result.fluxes.minutes;
        if (ran < due && performance.now() - started > FRAME_BUDGET_MS) {
          clock.dropBacklog();
          break;
        }
      }
      trend = netCo2PpmPerHour(fluxes);
      achievedSpeedRatio += (ran / due - achievedSpeedRatio) * 0.08;
      sceneDirty = hudDirty = true;
    }

    const env = environmentAt(state.simTimeMinutes, params);
    const tau = displaySmoothingSeconds(playing ? speed.simMinutesPerSecond : 0);
    const targetAmbient = env.daylight * params.lightLevel;
    shownAmbient = smoothToward(shownAmbient, targetAmbient, elapsed, tau);
    shownDaylight = smoothToward(shownDaylight, env.daylight, elapsed, tau);
    shownDew = smoothToward(shownDew, state.condensedWaterMl, elapsed, tau);
    const settling =
      Math.abs(shownAmbient - targetAmbient) > 1e-3 ||
      Math.abs(shownDaylight - env.daylight) > 1e-3 ||
      Math.abs(shownDew - state.condensedWaterMl) > 1e-3;

    if (state.healthStatus !== shownHealth) {
      shownHealth = state.healthStatus;
      forceScene = true;
    }
    if ((sceneDirty || settling) && (forceScene || now - lastSceneAt >= SCENE_INTERVAL_MS)) {
      const view = { state, ambient: shownAmbient, daylight: shownDaylight, dewMl: shownDew };
      renderer.render(view);
      sceneDirty = forceScene = false;
      lastSceneAt = now;
      if (hudDirty) {
        // Describe where the scene is heading, not the mid-fade frame.
        const description = renderer.describe({
          state,
          ambient: targetAmbient,
          daylight: env.daylight,
          dewMl: state.condensedWaterMl,
        });
        if (description !== lastDescription) {
          lastDescription = description;
          canvas.setAttribute('aria-label', description);
        }
      }
    }

    if (hudDirty && now - lastHudAt >= HUD_INTERVAL_MS) {
      const ledger = massLedger(state);
      hud.update({
        state,
        env,
        co2TrendPpmPerHour: trend,
        ledger,
        drift: ledgerDrift(sealedLedger, ledger),
        playing,
        speed,
        achievedSpeedRatio,
        lightName,
      });
      hudDirty = false;
      lastHudAt = now;
    }

    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();

// Offline support when installed from a web server. Skipped on file:// and when
// embedded in another page, where service workers are unavailable.
if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  /^https?:$/.test(location.protocol) &&
  window.self === window.top
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* Offline caching is an enhancement; the app works without it. */
    });
  });
}
