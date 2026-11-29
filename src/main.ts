/**
 * Latimer's Jar — application entry point.
 *
 * Owns the single source of truth (the TerrariumState and its boundary
 * conditions), advances it with the fixed-step engine on the telemetry
 * sampling grid, runs the fauna, routes pointer input (loupe drags versus
 * taps on animals) and hands read-only views to the renderer and the HUD.
 */
import './styles.css';
import { createHud } from './components/hud';
import { TelemetryHistory } from './components/sparklines';
import {
  DEFAULT_SPEED_ID,
  createPlaybackClock,
  displaySmoothingSeconds,
  smoothToward,
  speedById,
  type SpeedPreset,
} from './playback';
import {
  FAUNA_MAX_MINUTES_PER_SECOND,
  createFauna,
  curlIsopod,
  isopodActivity,
  isopodAt,
  scatterSpringtails,
  settleFauna,
  updateFauna,
  type FaunaWorld,
} from './render/fauna';
import { habitatFor } from './render/habitat';
import { createJarRenderer, type Insets, type LoupeView } from './render/jarCanvas';
import { LIGHT_LEVELS, MINUTES_PER_DAY, MINUTES_PER_HOUR, SIM_DT_MINUTES, type LightLevelName } from './simulation/constants';
import {
  accumulateFluxes,
  boundaryLedger,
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
const HUD_INTERVAL_MS = 100;
/** Finger-sized touch radius for picking an animal (CSS px). */
const TOUCH_RADIUS_PX = 22;
/** Springtails within this distance of a tap jump (CSS px). */
const SCATTER_RADIUS_PX = 44;

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

function isLightName(value: string | null): value is LightLevelName {
  return value !== null && Object.hasOwn(LIGHT_LEVELS, value);
}

function required<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

function boot(): void {
  const app = required<HTMLElement>('app');
  const canvas = required<HTMLCanvasElement>('jar');
  const stage = required<HTMLElement>('stage');
  const top = required<HTMLElement>('hud-top');
  const pill = required<HTMLElement>('hud-pill');
  const drawer = required<HTMLElement>('drawer');
  const scrim = required<HTMLElement>('scrim');
  const query = new URLSearchParams(location.search);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Simulation state ──
  let lightName: LightLevelName = isLightName(query.get('light')) ? (query.get('light') as LightLevelName) : 'window';
  let params: SimulationParams = { lightLevel: LIGHT_LEVELS[lightName], sealed: !query.has('open') };
  let speed: SpeedPreset = speedById(query.get('speed') ?? DEFAULT_SPEED_ID);
  let playing = !(query.has('paused') || reducedMotion);
  let state: TerrariumState = createInitialState();
  let sealedLedger: MassLedger = massLedger(state);
  /** Everything that has crossed the open neck since the jar was (re)set. */
  let boundary: StepFluxes = zeroFluxes();
  let trend: number | null = null;
  let achievedSpeedRatio = 1;
  const history = new TelemetryHistory();
  history.record(state);
  let world: FaunaWorld = createFauna(state.isopodCount, state.springtailCount, habitatFor(state));

  /**
   * Advance the jar by `minutes`, stopping on every telemetry boundary so the
   * history samples the exact state there, whatever the playback speed.
   */
  function advance(minutes: number, budgetMs = Number.POSITIVE_INFINITY): number {
    const started = performance.now();
    let ran = 0;
    while (minutes - ran > 1e-9) {
      const chunk = Math.min(minutes - ran, TelemetryHistory.minutesToNextSample(state.simTimeMinutes));
      const result = stepDetailed(state, chunk, params);
      state = result.state;
      accumulateFluxes(boundary, result.fluxes);
      // The rate over the latest stretch (≤ 10 sim-minutes), not the whole jump.
      trend = netCo2PpmPerHour(result.fluxes);
      ran += chunk;
      history.record(state);
      if (performance.now() - started > budgetMs) break;
    }
    return ran;
  }

  // Optional fast-forward for sharing a moment: ?at=<simulated minutes since day 1, 00:00>.
  const at = Number(query.get('at'));
  if (Number.isFinite(at) && at > state.simTimeMinutes) {
    const target = Math.min(at, 3650 * MINUTES_PER_DAY);
    // Only the last week can show in the history, so jump straight to it.
    const lead = target - 7 * MINUTES_PER_DAY - state.simTimeMinutes;
    if (lead > 0) {
      const result = stepDetailed(state, lead, params);
      state = result.state;
      accumulateFluxes(boundary, result.fluxes);
    }
    advance(target - state.simTimeMinutes);
    settleFauna(world, habitatFor(state));
  }

  // ── Display smoothing (presentation only; the simulation stays exact) ──
  const firstEnv = environmentAt(state.simTimeMinutes, params);
  let shownAmbient = firstEnv.daylight * params.lightLevel;
  let shownDaylight = firstEnv.daylight;
  let shownDew = state.condensedWaterMl;

  const renderer = createJarRenderer(canvas);
  const clock = createPlaybackClock({ dtMinutes: SIM_DT_MINUTES });
  let envDirty = true;
  let forceEnv = true;
  let frameDirty = true;
  let hudDirty = true;
  let lastEnvAt = -Infinity;
  let envInterval = 100;
  let lastHudAt = -Infinity;
  let lastFrameAt = performance.now();
  let lastDescription = '';
  let shownHealth = state.healthStatus;

  // ── Loupe (anchored in jar centimetres, so it survives resizes) ──
  const loupe = { active: false, x: 2.5, y: 0.6, placed: false };
  const loupeView = (): LoupeView => {
    const p = renderer.fromJarCm(loupe.x, loupe.y);
    return { fx: p.x, fy: p.y };
  };
  let drag: { pointerId: number; offsetX: number; offsetY: number } | null = null;

  // ── HUD ──
  let drawerOpen = false;
  const markDirty = (): void => {
    hudDirty = true;
    lastHudAt = -Infinity;
  };
  const hud = createHud(
    { app, top, pill, drawer, scrim },
    {
      onTogglePlay: togglePlay,
      onSpeedChange(id) {
        speed = speedById(id);
        clock.dropBacklog();
        achievedSpeedRatio = 1;
        markDirty();
      },
      onStepHour: stepHour,
      onReset() {
        state = createInitialState();
        params = { ...params, sealed: true };
        sealedLedger = massLedger(state);
        boundary = zeroFluxes();
        trend = null;
        history.clear();
        history.record(state);
        world = createFauna(state.isopodCount, state.springtailCount, habitatFor(state));
        shownDew = state.condensedWaterMl;
        clock.reset();
        forceEnv = frameDirty = true;
        markDirty();
        hud.announce('The jar is freshly sealed again.');
      },
      onLightChange(name) {
        lightName = name;
        params = { ...params, lightLevel: LIGHT_LEVELS[name] };
        forceEnv = true;
        markDirty();
      },
      onToggleSeal() {
        params = { ...params, sealed: !(params.sealed ?? true) };
        forceEnv = true;
        markDirty();
        hud.announce(
          params.sealed
            ? 'Cork back in: the jar is sealed.'
            : 'Cork out: the jar now trades air and moisture with the room.',
        );
      },
      onToggleDrawer() {
        setDrawer(!drawerOpen);
      },
      onToggleLoupe() {
        setLoupe(!loupe.active);
      },
    },
    history,
  );

  function togglePlay(): void {
    playing = !playing;
    clock.reset();
    achievedSpeedRatio = 1;
    markDirty();
  }

  function stepHour(): void {
    advance(MINUTES_PER_HOUR);
    forceEnv = true;
    markDirty();
  }

  function setDrawer(open: boolean): void {
    if (open === drawerOpen) return;
    drawerOpen = open;
    hud.setDrawerOpen(open);
    if (open) hud.updateTrends(state, trend);
  }

  function setLoupe(active: boolean): void {
    if (active && !loupe.placed) {
      // Start on the first pill bug, the most rewarding thing to look at.
      const iso = world.isopods[0];
      loupe.x = iso ? iso.x : 2.5;
      loupe.y = habitatFor(state).litterTop + 0.2;
      loupe.placed = true;
    }
    loupe.active = active;
    drag = null;
    hud.setLoupeActive(active);
    canvas.classList.toggle('is-inspecting', active);
    frameDirty = true;
    hud.announce(active ? 'Loupe on: drag across the jar to inspect it.' : 'Loupe off.');
  }

  // ── Sizing ──
  const measureInsets = (): Insets => {
    const stageBox = stage.getBoundingClientRect();
    const topBox = top.getBoundingClientRect();
    const pillBox = pill.getBoundingClientRect();
    return {
      top: Math.max(0, topBox.bottom - stageBox.top),
      bottom: Math.max(0, stageBox.bottom - pillBox.top),
      left: 0,
      right: 0,
    };
  };
  const resize = (): void => {
    const box = canvas.getBoundingClientRect();
    renderer.resize(box.width, box.height, window.devicePixelRatio || 1, measureInsets());
    forceEnv = frameDirty = true;
  };
  new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  resize();

  // ── Pointer: drag the loupe when it is on, otherwise touch the animals ──
  const pointerPoint = (event: PointerEvent): { x: number; y: number } => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const moveLoupeTo = (x: number, y: number): void => {
    const L = renderer.layout;
    const p = renderer.toJarCm(clamp(x, 0, L.width), clamp(y, 0, L.height));
    loupe.x = p.x;
    loupe.y = p.y;
    frameDirty = true;
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (drawerOpen || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const point = pointerPoint(event);
    if (loupe.active) {
      const view = loupeView();
      const hit = renderer.loupeHit(view, point.x, point.y);
      if (hit === 'close') {
        setLoupe(false);
        return;
      }
      // Grab the lens itself to slide it; touch anywhere else to look there.
      if (hit === 'lens') {
        drag = { pointerId: event.pointerId, offsetX: view.fx - point.x, offsetY: view.fy - point.y };
      } else {
        drag = { pointerId: event.pointerId, offsetX: 0, offsetY: 0 };
        moveLoupeTo(point.x, point.y);
      }
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }

    const habitat = habitatFor(state);
    const scale = renderer.layout.scale;
    const cm = renderer.toJarCm(point.x, point.y);
    const iso = isopodAt(world, cm.x, cm.y, TOUCH_RADIUS_PX / scale, habitat);
    if (iso) {
      if (curlIsopod(world, iso, state.healthStatus)) hud.announce('The pill bug rolled itself into a ball.');
      frameDirty = true;
      return;
    }
    const hopped = scatterSpringtails(world, cm.x, cm.y, SCATTER_RADIUS_PX / scale, habitat, state.healthStatus);
    if (hopped > 0) {
      hud.announce(hopped === 1 ? 'A springtail sprang away.' : `${hopped} springtails sprang away.`);
      frameDirty = true;
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = pointerPoint(event);
    if (drag && event.pointerId === drag.pointerId) {
      moveLoupeTo(point.x + drag.offsetX, point.y + drag.offsetY);
      return;
    }
    if (event.pointerType !== 'mouse' || loupe.active) return;
    // Show that the pill bugs can be touched.
    const cm = renderer.toJarCm(point.x, point.y);
    const over = isopodAt(world, cm.x, cm.y, TOUCH_RADIUS_PX / renderer.layout.scale, habitatFor(state)) !== null;
    canvas.classList.toggle('is-over-animal', over);
  });

  const endDrag = (event: PointerEvent): void => {
    if (drag && event.pointerId === drag.pointerId) drag = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ── Keyboard ──
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (drawerOpen) setDrawer(false);
      else if (loupe.active) setLoupe(false);
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target && target.closest('input, select, textarea, button, [contenteditable="true"], .trend-chart')) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const onCanvas = target === canvas;
    if (loupe.active && onCanvas && event.key.startsWith('Arrow')) {
      // Move the loupe from the keyboard: 12 px a press, 48 with Shift.
      event.preventDefault();
      const step = event.shiftKey ? 48 : 12;
      const view = loupeView();
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      moveLoupeTo(view.fx + dx, view.fy + dy);
      return;
    }
    switch (event.key) {
      case ' ':
        event.preventDefault();
        togglePlay();
        break;
      case 'ArrowRight':
        event.preventDefault();
        stepHour();
        break;
      case 'l':
      case 'L':
        setLoupe(!loupe.active);
        break;
      case 't':
      case 'T':
        setDrawer(!drawerOpen);
        break;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clock.reset();
  });

  if (query.has('drawer')) setDrawer(true);
  if (query.has('loupe')) setLoupe(true);

  // Read-only handle for automated browser tests, only with ?debug in the URL.
  if (query.has('debug')) {
    Object.defineProperty(window, '__latimer', {
      value: Object.freeze({
        state: () => state,
        world: () => world,
        renderer,
        loupe: () => ({ ...loupe }),
        sealed: () => params.sealed ?? true,
        history,
      }),
    });
  }

  // ── Frame loop ──
  const frame = (now: number): void => {
    const elapsed = Math.min(0.25, Math.max(0, (now - lastFrameAt) / 1000));
    lastFrameAt = now;

    const due = clock.tick(now, playing ? speed.simMinutesPerSecond : 0) * SIM_DT_MINUTES;
    if (due > 0) {
      const ran = advance(due, FRAME_BUDGET_MS);
      if (ran < due - 1e-9) clock.dropBacklog();
      achievedSpeedRatio += (ran / due - achievedSpeedRatio) * 0.08;
      envDirty = true;
      hudDirty = true;
    }
    if (state.healthStatus !== shownHealth) {
      shownHealth = state.healthStatus;
      forceEnv = true;
      markDirty();
      hud.announce(
        state.healthStatus === 'optimal'
          ? 'Oxygen has recovered: the fauna are active again.'
          : state.healthStatus === 'hypoxic_torpor'
            ? 'Hypoxic torpor: oxygen is below 12 percent and the fauna have curled up.'
            : 'Lethal anoxia: oxygen is below 2 percent.',
      );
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

    // Fauna live on the simulation clock, capped so they stay legible in time-lapse.
    const habitat = habitatFor(state);
    const faunaMinutes = playing ? elapsed * Math.min(speed.simMinutesPerSecond, FAUNA_MAX_MINUTES_PER_SECOND) : 0;
    const hopping = world.springtails.some((st) => st.hop !== null);
    if (faunaMinutes > 0 || hopping) {
      settleFauna(world, habitat);
      updateFauna(world, { habitat, light: shownAmbient, health: state.healthStatus }, faunaMinutes, elapsed);
      frameDirty = true;
    }

    // The scene repaints at a pace the device can afford; the fauna every frame.
    const sealed = params.sealed ?? true;
    if ((envDirty || settling || forceEnv) && (forceEnv || now - lastEnvAt >= envInterval)) {
      const started = performance.now();
      const view = { state, ambient: shownAmbient, daylight: shownDaylight, dewMl: shownDew, sealed };
      renderer.renderEnvironment(view);
      envInterval = clamp((performance.now() - started) * 4, 66, 250);
      lastEnvAt = now;
      envDirty = forceEnv = false;
      frameDirty = true;
      const description = renderer.describe(
        { state, ambient: targetAmbient, daylight: env.daylight, dewMl: state.condensedWaterMl, sealed },
        playing && isopodActivity(targetAmbient) > 0.5,
      );
      if (description !== lastDescription) {
        lastDescription = description;
        canvas.setAttribute('aria-label', description);
      }
    }
    if (frameDirty) {
      renderer.renderFrame({ world, health: state.healthStatus }, loupe.active ? loupeView() : null);
      frameDirty = false;
    }

    if (hudDirty && now - lastHudAt >= HUD_INTERVAL_MS) {
      const ledger = massLedger(state);
      hud.update({
        state,
        env,
        co2TrendPpmPerHour: trend,
        ledger,
        drift: ledgerDrift(sealedLedger, ledger, boundaryLedger(boundary)),
        boundary,
        playing,
        speed,
        achievedSpeedRatio,
        lightName,
        sealed,
      });
      hud.updateTrends(state, trend);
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
