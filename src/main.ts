/**
 * Latimer's Jar — application entry point.
 *
 * Owns the single source of truth (the TerrariumState and its boundary
 * conditions), advances it with the fixed-step engine on the telemetry
 * sampling grid, applies disturbances (unsealing, pouring, syphoning), runs
 * the fauna — feeding drownings back into the state — routes pointer input
 * (loupe drags, field-guide taps, or taps on animals; the loupe and the guide
 * are never on together) and hands read-only views to the renderer, the HUD
 * and the field guide. Saved jars (the autosave, three slots, exported
 * files) come and go only through src/save: a load is validated in full
 * before installJar swaps it in, in one step. "New jar" offers the jar
 * types (src/simulation/jarTypes.ts); a jar keeps its type for life.
 */
import './styles.css';
import { createHud } from './components/hud';
import { createJarPicker } from './components/jarPicker';
import { createSavesPanel, showSaveNotice } from './components/savesPanel';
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
  drownedCount,
  inBurrow,
  isopodActivity,
  isopodAt,
  isopodCentre,
  scatterSpringtails,
  settleFauna,
  updateFauna,
  type FaunaWorld,
} from './render/fauna';
import { habitatFor } from './render/habitat';
import { createJarRenderer, type Insets, type LoupeView } from './render/jarCanvas';
import { createGuide } from './guide/controller';
import { GUIDE_UI, targetKey, type GuideSnapshot } from './guide/entries';
import { animalTargets, hitTest, type GuideScene } from './guide/hitTest';
import { nextInspectMode, type InspectMode, type InspectTool } from './guide/modes';
import {
  LIGHT_LEVELS,
  MINUTES_PER_DAY,
  MINUTES_PER_HOUR,
  POUR_INCREMENT_ML,
  SIM_DT_MINUTES,
  type LightLevelName,
} from './simulation/constants';
import {
  accumulateFluxes,
  addedWaterMl,
  boundaryLedger,
  createInitialState,
  environmentAt,
  equalizeHeadspace,
  jarOf,
  ledgerDrift,
  massLedger,
  netCo2PpmPerHour,
  pourWater,
  stepDetailed,
  syphonWater,
  zeroFluxes,
  type MassLedger,
  type SimulationParams,
  type StepFluxes,
  type TerrariumState,
} from './simulation/engine';
import { hydrologyOf, splitBedWater } from './simulation/habitat';
import { isJarTypeId, isTooHumid, jarType, type JarTypeId } from './simulation/jarTypes';
import { captureJar, serializeJar, type LiveJar } from './save/jarFile';
import { deliverFile } from './save/fileTransfer';
import { Autosaver, exportJar, importFile, loadSlot, saveToSlot, startup, type JarHost, type Startup } from './save/session';
import { STORAGE_MESSAGES, browserStorage, deleteSlot, listSlots, type WriteResult } from './save/storage';

/** Wall-clock budget for simulation work in one frame; the rest is dropped. */
const FRAME_BUDGET_MS = 8;
const HUD_INTERVAL_MS = 100;
/** Finger-sized touch radius for picking an animal (CSS px). */
const TOUCH_RADIUS_PX = 22;
/** Springtails within this distance of a tap jump (CSS px). */
const SCATTER_RADIUS_PX = 44;
/**
 * Address parameters that describe a jar to show (for sharing a moment). Such
 * a page opens that jar instead of the autosave, and never overwrites it.
 * ?jar=desert picks the kind of jar; ?open and ?sealed override how it starts.
 */
const SHARED_VIEW_PARAMS = ['at', 'pour', 'open', 'sealed', 'light', 'jar'] as const;

/** “Kitchen jar”, in messages. */
const quoted = (name: string): string => `“${name}”`;

/** The one-time notice when the autosave could not be opened. */
function noticeText(start: Startup): string {
  const kept = start.backedUp ? 'The old save was kept in this browser, just in case.' : 'Autosave is off for now, so the old save isn’t lost.';
  return start.notice?.problem === 'newer'
    ? `Your saved jar was made by a newer version of the app, so a fresh jar has started. ${kept}`
    : `Your saved jar looked damaged, so a fresh jar has started. ${kept}`;
}

const AUTOSAVE_NOTES: Readonly<Record<Startup['autosave'], string>> = {
  on: 'Your jar is saved in this browser every 30 seconds while it runs, and whenever you leave.',
  unavailable: 'Autosave is off: this browser isn’t letting the app save here.',
  held: 'Autosave is off for now, so the damaged save isn’t lost.',
  shared: 'Autosave is off for this shared jar, so the jar saved in this browser stays as it was.',
};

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

  // ── The jar to open: the autosave (validated like any file), or a fresh one ──
  const storage = browserStorage();
  const start = startup(storage, SHARED_VIEW_PARAMS.some((key) => query.has(key)));
  const restored = start.live;
  let jarName = start.name;

  // ── Simulation state ──
  const askedJar = query.get('jar');
  const firstJar = jarType(isJarTypeId(askedJar) ? askedJar : 'classic');
  let lightName: LightLevelName = restored
    ? restored.placement
    : isLightName(query.get('light'))
      ? (query.get('light') as LightLevelName)
      : firstJar.start.light;
  let params: SimulationParams = {
    lightLevel: LIGHT_LEVELS[lightName],
    sealed: restored ? restored.sealed : query.has('open') ? false : query.has('sealed') ? true : firstJar.start.sealed,
  };
  let speed: SpeedPreset = speedById(query.get('speed') ?? DEFAULT_SPEED_ID);
  let playing = !(query.has('paused') || reducedMotion);
  let state: TerrariumState = restored ? restored.state : createInitialState({ jarType: firstJar.id });
  /**
   * Whether the running jar has changed since it was started, loaded, saved to
   * a slot or exported: if so, "New jar" asks before replacing it. A jar
   * reopened from the autosave counts, as the autosave is its only copy.
   */
  let unsaved = restored !== null;
  let sealedLedger: MassLedger = restored ? restored.reference : massLedger(state);
  /** Everything that has crossed the open neck since the jar was (re)set. */
  let boundary: StepFluxes = restored ? restored.boundary : zeroFluxes();
  let trend: number | null = null;
  let achievedSpeedRatio = 1;
  /** Water poured in and syphoned out since the jar was (re)set (mL). */
  let pouredMl = restored ? restored.pouredMl : 0;
  let syphonedMl = restored ? restored.syphonedMl : 0;
  /** Set by a pour or syphon so the drawn water level eases to the new one; the simulation's own drift never is. */
  let waterEasing = false;
  const history = new TelemetryHistory();
  history.record(state);
  let world: FaunaWorld = restored ? restored.world : createFauna(state.isopodCount, state.springtailCount, habitatFor(state));
  let drowned = drownedCount(world);
  // Debug only: run the fauna faster than the legible cap, so browser tests need not wait.
  const faunaRate = query.has('debug') && Number(query.get('faunarate')) > 0 ? Number(query.get('faunarate')) : FAUNA_MAX_MINUTES_PER_SECOND;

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
      trend = netCo2PpmPerHour(result.fluxes, state.headspaceMl);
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

  /** The water in words, for announcements. */
  const waterNow = (): string => {
    const jar = jarOf(state);
    const desert = jar.plant.kind === 'succulent';
    const water = hydrologyOf(state.soilWaterMm, state.standingWaterMm, jar);
    if (water.standingCm > 0) return `water now stands ${water.standingCm.toFixed(1)} cm deep over the ${desert ? 'gravel' : 'soil'}`;
    if (water.stratum === 'none') return desert ? 'the sand and gravel hold it all at field capacity' : 'the soil holds it all at field capacity';
    return `the water table is ${(-water.levelCm).toFixed(1)} cm below the surface`;
  };

  /** Pour or syphon through the neck. Returns the volume that actually moved (mL, signed). */
  function moveWater(volumeMl: number): number {
    const result = volumeMl >= 0 ? pourWater(state, volumeMl) : syphonWater(state, -volumeMl);
    const moved = addedWaterMl(result.fluxes);
    if (moved === 0) return 0;
    state = result.state;
    accumulateFluxes(boundary, result.fluxes);
    if (moved > 0) pouredMl += moved;
    else syphonedMl -= moved;
    waterEasing = true;
    return moved;
  }

  // Optional flood for sharing a moment: ?pour=<mL> poured onto the jar as it opens.
  const preflood = Number(query.get('pour'));
  if (Number.isFinite(preflood) && preflood > 0) {
    moveWater(preflood);
    settleFauna(world, habitatFor(state));
  }

  // ── Display smoothing (presentation only; the simulation stays exact) ──
  const firstEnv = environmentAt(state.simTimeMinutes, params, jarOf(state).climate);
  let shownAmbient = firstEnv.daylight * params.lightLevel;
  let shownDaylight = firstEnv.daylight;
  let shownDew = state.condensedWaterMl;
  /** Water in the bed for display (mm), eased so a pour visibly rises rather than jumping. */
  let shownWater = state.soilWaterMm + state.standingWaterMm;
  /** Seconds of shimmer on the water; it only moves while the jar is playing. */
  let waterClock = 0;
  /** The state as drawn: the true state with the displayed water level. */
  const displayState = (): TerrariumState => {
    const split = splitBedWater(shownWater, jarOf(state));
    return split.soilWaterMm === state.soilWaterMm && split.standingWaterMm === state.standingWaterMm
      ? state
      : { ...state, soilWaterMm: split.soilWaterMm, standingWaterMm: split.standingWaterMm };
  };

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
  let shownHumid = isTooHumid(jarOf(state), state.relativeHumidity);

  // ── Loupe (anchored in jar centimetres, so it survives resizes) ──
  const loupe = { active: false, x: 2.5, y: 0.6, placed: false };
  const loupeView = (): LoupeView => {
    const p = renderer.fromJarCm(loupe.x, loupe.y);
    return { fx: p.x, fy: p.y };
  };
  let drag: { pointerId: number; offsetX: number; offsetY: number } | null = null;

  // ── HUD ──
  /** The jar changed: due for the autosave, and not yet in a slot or a file. */
  const changed = (): void => {
    unsaved = true;
    autosaver.markChanged();
  };
  let drawerOpen = false;
  const markDirty = (): void => {
    hudDirty = true;
    lastHudAt = -Infinity;
  };
  const saves = createSavesPanel({
    onRename(name) {
      jarName = name;
      changed();
    },
    onSaveSlot(slot) {
      if (!storage) return;
      const written = saveToSlot(host, storage, slot);
      if (written.ok) unsaved = false;
      reportWrite(written, (name) => `Saved ${quoted(name)} to slot ${slot}.`);
      refreshSlots();
    },
    onLoadSlot(slot) {
      if (!storage) return;
      const result = loadSlot(host, storage, slot);
      if (result.ok) {
        saves.setStatus(`Loaded ${quoted(result.name)} from slot ${slot}. It’s paused: press play to carry on.`);
      } else {
        console.warn(`[saves] ${result.detail}`);
        saves.setStatus(result.message, 'problem');
      }
      refreshSlots();
    },
    onDeleteSlot(slot) {
      if (!storage) return;
      if (deleteSlot(storage, slot)) saves.setStatus(`Slot ${slot} is empty now.`);
      else saves.setStatus(STORAGE_MESSAGES.unavailable, 'problem');
      refreshSlots();
    },
    onExport() {
      void exportCurrentJar();
    },
    onImport(file) {
      void importChosenFile(file);
    },
  });
  saves.setName(jarName);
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
      onNewJar() {
        picker.open(state.jarType, unsaved);
      },
      onLightChange(name) {
        changed();
        lightName = name;
        params = { ...params, lightLevel: LIGHT_LEVELS[name] };
        forceEnv = true;
        markDirty();
      },
      onToggleSeal() {
        changed();
        params = { ...params, sealed: !(params.sealed ?? true) };
        // With the cork moving, the air space over any standing water settles with the room.
        const settled = equalizeHeadspace(state);
        state = settled.state;
        accumulateFluxes(boundary, settled.fluxes);
        forceEnv = true;
        markDirty();
        hud.announce(
          params.sealed
            ? 'Cork back in: the jar is sealed.'
            : 'Cork out: the jar now trades air and moisture with the room.',
        );
      },
      onPour() {
        changed();
        const moved = moveWater(POUR_INCREMENT_ML);
        markDirty();
        frameDirty = true;
        const jar = jarOf(state);
        const onto = jar.plant.kind === 'succulent' ? 'gravel' : 'soil';
        hud.announce(
          moved > 0
            ? `Poured ${Math.round(moved)} mL onto the ${jar.plant.kind === 'succulent' ? 'gravel' : jar.plant.kind === 'cushion' ? 'soil' : 'moss'}: ${waterNow()}.`
            : `The jar is flooded as deep as it can go (${jar.maxStandingWaterMm / 10} cm over the ${onto}).`,
        );
      },
      onSyphon() {
        changed();
        const moved = moveWater(-POUR_INCREMENT_ML);
        markDirty();
        frameDirty = true;
        hud.announce(moved < 0 ? `Syphoned out ${Math.round(-moved)} mL: ${waterNow()}.` : 'There is no free water left to syphon.');
      },
      onToggleDrawer() {
        setDrawer(!drawerOpen);
      },
      onToggleLoupe() {
        setInspect('loupe', inspect !== 'loupe');
      },
      onToggleGuide() {
        setInspect('guide', inspect !== 'guide');
      },
    },
    history,
    { saves: saves.root },
  );

  /**
   * Start a fresh jar of a kind: its own gases, water, plant and animals, its
   * own lid and light. Nothing of the old jar is kept.
   */
  function newJar(id: JarTypeId): void {
    const jar = jarType(id);
    state = createInitialState({ jarType: id });
    lightName = jar.start.light;
    params = { lightLevel: LIGHT_LEVELS[lightName], sealed: jar.start.sealed };
    sealedLedger = massLedger(state);
    boundary = zeroFluxes();
    pouredMl = 0;
    syphonedMl = 0;
    trend = null;
    history.clear();
    history.record(state);
    world = createFauna(state.isopodCount, state.springtailCount, habitatFor(state));
    drowned = 0;
    const env = environmentAt(state.simTimeMinutes, params, jarOf(state).climate);
    shownAmbient = env.daylight * params.lightLevel;
    shownDaylight = env.daylight;
    shownDew = state.condensedWaterMl;
    shownWater = state.soilWaterMm;
    waterEasing = false;
    shownHealth = state.healthStatus;
    shownHumid = isTooHumid(jar, state.relativeHumidity);
    clock.reset();
    forceEnv = frameDirty = true;
    markDirty();
    autosaver.markChanged();
    unsaved = false;
    guide.jarChanged();
    hud.announce(`A new ${jar.name.charAt(0).toLowerCase()}${jar.name.slice(1)} has started, ${jar.start.sealed ? 'sealed' : 'open to the room'}.`);
  }
  const picker = createJarPicker(document.body, newJar);

  // ── Field guide (a preference of this page only: never saved) ──
  /** The jar as drawn, for the guide's hit-testing and its ring. */
  const guideScene = (): GuideScene => {
    const drawn = displayState();
    return { layout: renderer.layout, state: drawn, habitat: habitatFor(drawn), world, sealed: params.sealed ?? true, time: waterClock };
  };
  /** The live jar, for the cards' "Right now". */
  const guideSnapshot = (): GuideSnapshot => ({
    state,
    sealed: params.sealed ?? true,
    lightLevel: params.lightLevel,
    env: environmentAt(state.simTimeMinutes, params, jarOf(state).climate),
    world,
    habitat: habitatFor(state),
  });
  const guide = createGuide({
    app,
    anchor: top,
    canvas,
    stage,
    reducedMotion,
    scene: guideScene,
    snapshot: guideSnapshot,
    topZone: () => top.getBoundingClientRect().bottom,
    redraw: () => {
      frameDirty = true;
    },
    focusToggle: () => hud.focusGuideToggle(),
  });

  function setPlaying(next: boolean): void {
    if (next === playing) return;
    playing = next;
    clock.reset();
    achievedSpeedRatio = 1;
    markDirty();
  }

  function togglePlay(): void {
    setPlaying(!playing);
  }

  function stepHour(): void {
    changed();
    advance(MINUTES_PER_HOUR);
    forceEnv = true;
    markDirty();
  }

  function setDrawer(open: boolean): void {
    if (open === drawerOpen) return;
    drawerOpen = open;
    hud.setDrawerOpen(open);
    if (open) {
      hud.updateTrends(state, trend);
      refreshSlots();
    }
  }

  // ── Saving and loading ──
  /** The running jar, as the save system sees it. */
  const host: JarHost = {
    current: (): LiveJar => ({
      state,
      placement: lightName,
      sealed: params.sealed ?? true,
      reference: sealedLedger,
      boundary,
      pouredMl,
      syphonedMl,
      world,
    }),
    name: () => jarName,
    pause: () => setPlaying(false),
    install: installJar,
  };

  /**
   * Swap a validated jar in, in one step: every piece of the running jar is
   * replaced together, and the views that are not part of a save (the trend
   * sparklines, the eased display values) start again from it.
   */
  function installJar(live: LiveJar, name: string): void {
    state = live.state;
    lightName = live.placement;
    params = { lightLevel: LIGHT_LEVELS[live.placement], sealed: live.sealed };
    sealedLedger = live.reference;
    boundary = live.boundary;
    pouredMl = live.pouredMl;
    syphonedMl = live.syphonedMl;
    world = live.world;
    drowned = drownedCount(world);
    jarName = name;
    saves.setName(name);
    trend = null;
    history.clear();
    history.record(state);
    const env = environmentAt(state.simTimeMinutes, params, jarOf(state).climate);
    shownAmbient = env.daylight * params.lightLevel;
    shownDaylight = env.daylight;
    shownDew = state.condensedWaterMl;
    shownWater = state.soilWaterMm + state.standingWaterMm;
    waterEasing = false;
    shownHealth = state.healthStatus;
    clock.reset();
    achievedSpeedRatio = 1;
    shownHumid = isTooHumid(jarOf(state), state.relativeHumidity);
    forceEnv = frameDirty = true;
    markDirty();
    autosaver.markChanged();
    // It came from a slot or a file, so nothing is lost by replacing it until it changes.
    unsaved = false;
    guide.jarChanged();
  }

  function refreshSlots(): void {
    saves.showSlots(storage ? listSlots(storage) : null);
  }

  function reportWrite(result: WriteResult, done: (name: string) => string): void {
    if (result.ok) {
      saves.setStatus(done(result.saved.name));
    } else {
      console.warn(`[saves] ${result.detail}`);
      saves.setStatus(result.message, 'problem');
    }
  }

  async function exportCurrentJar(): Promise<void> {
    const file = exportJar(host);
    if (!file.ok) {
      console.warn(`[saves] export: ${file.detail}`);
      saves.setStatus(file.message, 'problem');
      return;
    }
    const delivery = await deliverFile(file.text, file.fileName);
    if (delivery !== 'cancelled') unsaved = false;
    saves.setStatus(
      delivery === 'cancelled' ? 'Export cancelled.' : `${delivery === 'shared' ? 'Shared' : 'Exported'} ${quoted(file.name)} as ${file.fileName}.`,
    );
  }

  async function importChosenFile(file: File): Promise<void> {
    const result = await importFile(host, file);
    if (result.ok) {
      saves.setStatus(`Opened ${quoted(result.name)}. It’s paused: press play to carry on.`);
    } else {
      console.warn(`[saves] import of ${JSON.stringify(file.name)}: ${result.detail}`);
      saves.setStatus(result.message, 'problem');
    }
  }

  let autosaveProblem = false;
  const autosaver = new Autosaver({
    storage,
    host,
    mode: start.autosave,
    onWrite(result) {
      if (result.ok) {
        if (autosaveProblem) saves.setAutosaveNote(AUTOSAVE_NOTES.on);
        autosaveProblem = false;
        return;
      }
      // Shown once per run of failures, logged every time.
      console.warn(`[saves] ${result.detail}`);
      if (!autosaveProblem) saves.setAutosaveNote(result.message, 'problem');
      autosaveProblem = true;
    },
  });
  saves.setAutosaveNote(AUTOSAVE_NOTES[start.autosave], start.autosave === 'on' || start.autosave === 'shared' ? 'done' : 'problem');
  refreshSlots();
  autosaver.start();
  window.addEventListener('pagehide', () => autosaver.flush());
  window.addEventListener('storage', (event) => {
    // Another tab saved or deleted something.
    if (event.key === null || event.key.startsWith('latimers-jar:')) refreshSlots();
  });
  if (start.notice) {
    console.warn(`[saves] the autosave could not be opened: ${start.notice.detail}`);
    showSaveNotice(app, noticeText(start));
  }

  // ── Inspecting: the loupe or the field guide, never both ──
  let inspect: InspectMode = 'none';
  function setInspect(tool: InspectTool, on: boolean): void {
    const next = nextInspectMode(inspect, tool, on);
    if (next === inspect) return;
    inspect = next;
    const loupeOn = next === 'loupe';
    if (loupeOn && !loupe.placed) {
      // Start on the first pill bug, the most rewarding thing to look at — even up on the glass.
      const habitat = habitatFor(displayState());
      const iso = world.isopods[0];
      const centre = iso ? isopodCentre(iso, habitat) : null;
      loupe.x = centre ? centre.x : 2.5;
      loupe.y = centre ? centre.y : habitat.litterTop + 0.2;
      loupe.placed = true;
    }
    loupe.active = loupeOn;
    drag = null;
    // Both toggles change together, in the same frame.
    hud.setLoupeActive(loupeOn);
    hud.setGuideActive(next === 'guide');
    guide.setActive(next === 'guide');
    canvas.classList.toggle('is-inspecting', loupeOn);
    canvas.classList.toggle('is-guiding', next === 'guide');
    canvas.classList.remove('is-over-animal');
    frameDirty = true;
    hud.announce(
      loupeOn ? 'Loupe on: drag across the jar to inspect it.' : next === 'guide' ? GUIDE_UI.on : tool === 'loupe' ? 'Loupe off.' : GUIDE_UI.off,
    );
  }
  const setLoupe = (active: boolean): void => setInspect('loupe', active);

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
    guide.relayout();
  };
  new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  resize();

  // ── Pointer: drag the loupe, open a guide card, or touch the animals ──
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
    if (inspect === 'guide') {
      // A card, not a poke: the animals are left alone.
      event.preventDefault();
      guide.tap(point.x, point.y);
      return;
    }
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

    const habitat = habitatFor(displayState());
    const scale = renderer.layout.scale;
    const cm = renderer.toJarCm(point.x, point.y);
    const iso = isopodAt(world, cm.x, cm.y, TOUCH_RADIUS_PX / scale, habitat);
    if (iso) {
      changed();
      const noun = jarOf(state).animals.isopodNoun.one;
      if (curlIsopod(world, iso, state.healthStatus)) hud.announce(`The ${noun} rolled itself into a ball.`);
      else if (iso.mode === 'drowned') hud.announce(`This ${noun} has drowned.`);
      else if (inBurrow(iso)) hud.announce(`The ${noun} is tucked away in its burrow under the stone.`);
      else if (iso.wall !== 0) hud.announce(`The ${noun} clamps itself tighter to the glass.`);
      else if (iso.submerged > 0) hud.announce(`The ${noun} is struggling under the water.`);
      frameDirty = true;
      return;
    }
    const hopped = scatterSpringtails(world, cm.x, cm.y, SCATTER_RADIUS_PX / scale, habitat, state.healthStatus);
    if (hopped > 0) {
      changed();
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
    if (event.pointerType !== 'mouse' || inspect !== 'none') return;
    // Show that the pill bugs can be touched.
    const cm = renderer.toJarCm(point.x, point.y);
    const over = isopodAt(world, cm.x, cm.y, TOUCH_RADIUS_PX / renderer.layout.scale, habitatFor(state)) !== null;
    canvas.classList.toggle('is-over-animal', over);
  });

  // A guide tap moves focus to the card it opens: the canvas must not take it back.
  canvas.addEventListener('mousedown', (event) => {
    if (inspect === 'guide') event.preventDefault();
  });

  const endDrag = (event: PointerEvent): void => {
    if (drag && event.pointerId === drag.pointerId) drag = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ── Keyboard ──
  window.addEventListener('keydown', (event) => {
    // The picker is a modal dialog: its keys are its own (Escape closes it, and only it).
    if (picker.isOpen) return;
    if (event.key === 'Escape') {
      if (drawerOpen) setDrawer(false);
      else if (guide.current) guide.close('escape');
      else if (inspect !== 'none') setInspect(inspect, false);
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
        setInspect('loupe', inspect !== 'loupe');
        break;
      case 'g':
      case 'G':
        setInspect('guide', inspect !== 'guide');
        break;
      case 't':
      case 'T':
        setDrawer(!drawerOpen);
        break;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    clock.reset();
    autosaver.flush();
  });

  if (query.has('drawer')) setDrawer(true);
  if (query.has('loupe')) setLoupe(true);
  if (query.has('guide')) setInspect('guide', true);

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
        boundary: () => ({ ...boundary }),
        playing: () => playing,
        jarName: () => jarName,
        jarType: () => state.jarType,
        /** Whether "New jar" would ask before replacing this jar. */
        unsaved: () => unsaved,
        pickerOpen: () => picker.isOpen,
        /** Everything a save keeps, as text: equal fingerprints mean identical jars. */
        fingerprint: () => serializeJar(captureJar(host.current()), { name: 'fingerprint', createdAt: new Date(0) }),
        /** What Export would write now. */
        exportText: () => {
          const file = exportJar(host);
          return file.ok ? file.text : null;
        },
        /** The field guide: on or off, what the open card is about, and how far the jar slid. */
        guide: () => ({ active: guide.active, open: guide.current ? targetKey(guide.current) : null, pan: guide.pan }),
        /** What a guide tap at canvas px (x, y) would land on, most important first. */
        guideHit: (x: number, y: number) => hitTest(guideScene(), x, y).targets.map(targetKey),
        /** Where each animal is drawn (canvas px). */
        guideMarks: () =>
          animalTargets(guideScene()).map((a) => ({ key: targetKey(a.target), x: a.mark.x, y: a.mark.y, drowned: a.drowned })),
      }),
    });
  }

  // ── Frame loop ──
  const frame = (now: number): void => {
    const elapsed = Math.min(0.25, Math.max(0, (now - lastFrameAt) / 1000));
    lastFrameAt = now;

    const due = clock.tick(now, playing ? speed.simMinutesPerSecond : 0) * SIM_DT_MINUTES;
    if (due > 0) {
      changed();
      const ran = advance(due, FRAME_BUDGET_MS);
      if (ran < due - 1e-9) clock.dropBacklog();
      achievedSpeedRatio += (ran / due - achievedSpeedRatio) * 0.08;
      envDirty = true;
      hudDirty = true;
    }
    if (state.healthStatus !== shownHealth) {
      shownHealth = state.healthStatus;
      const { animals } = jarOf(state);
      forceEnv = true;
      markDirty();
      hud.announce(
        state.healthStatus === 'optimal'
          ? 'Oxygen has recovered: the fauna are active again.'
          : state.healthStatus === 'hypoxic_torpor'
            ? `Hypoxic torpor: oxygen is below ${animals.oxygen.torporEnterPpm / 1e4} percent and the fauna have ${animals.isopods > 0 ? 'curled up' : 'gone still'}.`
            : `Anoxic coma: oxygen is below ${animals.oxygen.comaEnterPpm / 1e4} percent.`,
      );
    }
    const humid = isTooHumid(jarOf(state), state.relativeHumidity);
    if (humid !== shownHumid) {
      shownHumid = humid;
      markDirty();
      hud.announce(
        humid
          ? `Too humid for a desert jar: humidity is ${Math.round(state.relativeHumidity)} percent.`
          : 'The desert jar’s air is dry enough again.',
      );
    }

    const env = environmentAt(state.simTimeMinutes, params, jarOf(state).climate);
    const tau = displaySmoothingSeconds(playing ? speed.simMinutesPerSecond : 0);
    const targetAmbient = env.daylight * params.lightLevel;
    shownAmbient = smoothToward(shownAmbient, targetAmbient, elapsed, tau);
    shownDaylight = smoothToward(shownDaylight, env.daylight, elapsed, tau);
    shownDew = smoothToward(shownDew, state.condensedWaterMl, elapsed, tau);
    // A pour rises (and a syphon falls) over a third of a second, whatever the playback speed.
    // The simulation's own drift (evaporation, dew) is shown as it happens, never eased.
    const bedWater = state.soilWaterMm + state.standingWaterMm;
    const waterMoving = waterEasing;
    if (waterEasing && !reducedMotion) {
      shownWater = smoothToward(shownWater, bedWater, elapsed, 0.12);
      if (Math.abs(shownWater - bedWater) < 0.05) waterEasing = false;
    } else {
      waterEasing = false;
    }
    if (!waterEasing) shownWater = bedWater;
    const settling =
      Math.abs(shownAmbient - targetAmbient) > 1e-3 ||
      Math.abs(shownDaylight - env.daylight) > 1e-3 ||
      Math.abs(shownDew - state.condensedWaterMl) > 1e-3;
    if (playing && !reducedMotion) waterClock += elapsed;
    const drawn = displayState();

    // Fauna live on the simulation clock, capped so they stay legible in time-lapse.
    const habitat = habitatFor(drawn);
    const faunaMinutes = playing ? elapsed * Math.min(speed.simMinutesPerSecond, faunaRate) : 0;
    // How far the jar's clock runs ahead of the animals' (the desert woodlouse keeps pace with it).
    const jarPace = speed.simMinutesPerSecond / Math.min(speed.simMinutesPerSecond, faunaRate);
    const hopping = world.springtails.some((st) => st.hop !== null);
    if (faunaMinutes > 0 || hopping || waterMoving || world.ripples.length > 0) {
      if (faunaMinutes > 0 || hopping) changed();
      settleFauna(world, habitat);
      updateFauna(world, { habitat, light: shownAmbient, health: state.healthStatus, jarLight: targetAmbient, jarPace }, faunaMinutes, elapsed);
      frameDirty = true;
    }
    // A drowning is for good: the engine stops counting that pill bug's breath.
    const nowDrowned = drownedCount(world);
    if (nowDrowned !== drowned) {
      const more = nowDrowned - drowned;
      drowned = nowDrowned;
      state = { ...state, isopodCount: Math.max(0, world.isopods.length - drowned) };
      forceEnv = true;
      markDirty();
      const noun = jarOf(state).animals.isopodNoun;
      hud.announce(more === 1 ? `A ${noun.one} has drowned.` : `${more} ${noun.many} have drowned.`);
    }

    // The scene repaints at a pace the device can afford; the fauna every frame; a moving water level every frame.
    const sealed = params.sealed ?? true;
    if (waterMoving) forceEnv = true;
    if ((envDirty || settling || forceEnv) && (forceEnv || now - lastEnvAt >= envInterval)) {
      const started = performance.now();
      const view = { state: drawn, ambient: shownAmbient, daylight: shownDaylight, dewMl: shownDew, sealed };
      renderer.renderEnvironment(view);
      envInterval = clamp((performance.now() - started) * 4, 66, 250);
      lastEnvAt = now;
      envDirty = forceEnv = false;
      frameDirty = true;
      const description = renderer.describe(
        { state, ambient: targetAmbient, daylight: env.daylight, dewMl: state.condensedWaterMl, sealed },
        playing && isopodActivity(targetAmbient) > 0.5,
        world,
      );
      if (description !== lastDescription) {
        lastDescription = description;
        canvas.setAttribute('aria-label', description);
      }
    }
    guide.tick(now);
    if (frameDirty) {
      renderer.renderFrame({ world, health: state.healthStatus, time: waterClock }, loupe.active ? loupeView() : null, guide.highlight());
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
        drowned,
        pouredMl,
        syphonedMl,
        // Half a millilitre is the smallest amount worth a button press either way.
        canPour: state.standingWaterMm < jarOf(state).maxStandingWaterMm - 0.07,
        canSyphon: state.soilWaterMm + state.standingWaterMm > jarOf(state).fieldCapacityMm + 0.07,
        canopyTopCm: habitat.canopyTop,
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
