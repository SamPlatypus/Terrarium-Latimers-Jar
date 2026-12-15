/**
 * Latimer's Jar — immersive cutaway scene.
 *
 * Draws the jar in side elevation at its true proportions (9.5 cm bore,
 * 28.2 cm cavity): stratified substrate, moss carpet, leaf litter, dew on the
 * inner glass and the light of the room, with the fauna moving over it. Free
 * water darkens the strata it saturates; in a flood it stands over the moss
 * as a translucent body with a meniscus climbing the glass, and its surface —
 * redrawn every frame — shimmers and ripples where animals break it.
 *
 * Two layers keep this cheap enough for phones:
 *  - the environment (room, jar, substrate, moss, dew, light, labels) is
 *    repainted into an offscreen canvas only when the simulation changes;
 *  - every animation frame, the fauna and the loupe are drawn over a copy of
 *    it, restoring only the rectangles they covered last frame.
 *
 * Static textures (clay balls, charcoal, soil grain, glass, cork) are cached
 * per resize in jar-sized offscreen canvases.
 */
import {
  BASELINE_DETRITUS_G,
  BASELINE_MOSS_FRESH_G,
  CONDENSATE_BEADING_ML,
  CONDENSATE_MAX_ML,
  JAR_INNER_DIAMETER_CM,
  JAR_INNER_HEIGHT_CM,
  SOIL_WATER_CAPACITY_MM,
  STRATA_CM,
  SUBSTRATE_DEPTH_CM,
} from '../simulation/constants';
import { mossTurgor, type HealthStatus, type TerrariumState } from '../simulation/engine';
import { hydrologyOf, type Hydrology } from '../simulation/habitat';
import { CLASSIC_JAR, isTooHumid, jarType, type JarType } from '../simulation/jarTypes';
import {
  DESERT_COLOR,
  DESERT_DEW_FLOOR_CM,
  burrowPath,
  desertDecorOf,
  desertLabelItems,
  paintBurrow,
  paintDesertLitter,
  paintDesertSaturation,
  paintDesertSubstrateBase,
  paintDesertSubstrateTexture,
  paintRosette,
  paintStone,
} from './desertScene';
import {
  ALPINE_COLOR,
  ALPINE_DEW_DROP_SCALE,
  ALPINE_DEW_FLOOR_CM,
  ALPINE_DEW_FULL_ML,
  alpineDecorOf,
  alpineLabelItems,
  paintAlpineLitter,
  paintAlpineSubstrateBase,
  paintAlpineSubstrateTexture,
  paintCushion,
} from './alpineScene';
import {
  ISOPOD_HEIGHT_CM,
  ISOPOD_LENGTH_CM,
  SPRINGTAIL_LENGTH_CM,
  drownedCount,
  inBurrow,
  isopodUnderwater,
  type FaunaWorld,
  type Isopod,
  type Ripple,
  type Springtail,
} from './fauna';
import {
  MOSS_CUSHIONS,
  cushionProfile,
  habitatFor,
  litterThicknessCm,
  mossCoverage,
  mossHeightCm,
  type Habitat,
  type HabitatShelter,
} from './habitat';

// ─── Public interface ────────────────────────────────────────────────────────

export interface JarView {
  readonly state: TerrariumState;
  /** Light reaching the jar: daylight × placement, smoothed for display (0 … 1.8). */
  readonly ambient: number;
  /** Height of the sun, 0–1, smoothed for display (warms the light near dawn and dusk). */
  readonly daylight: number;
  /** Dew on the glass for display (mL), smoothed so time-lapse does not strobe. */
  readonly dewMl: number;
  /** Cork in (sealed) or lifted off (open to the room). */
  readonly sealed: boolean;
}

export interface FaunaView {
  readonly world: FaunaWorld;
  readonly health: HealthStatus;
  /** Seconds on a free-running clock, for the water's shimmer (hold it still to freeze the surface). */
  readonly time?: number;
}

/** The loupe, described by the point it inspects (canvas CSS pixels). */
export interface LoupeView {
  readonly fx: number;
  readonly fy: number;
}

/** Space taken by floating interface around the edges of the canvas (CSS px). */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const NO_INSETS: Insets = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

export type LoupeHit = 'close' | 'lens' | null;

export interface JarRenderer {
  /** Match the canvas to its CSS box; insets keep the jar clear of floating controls. */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number, insets?: Insets): void;
  readonly layout: JarLayout;
  /** Repaint the slow-changing scene and present it. Call when the simulation changed. */
  renderEnvironment(view: JarView): void;
  /** Draw the moving layer (fauna, the field guide's highlight ring, loupe) over the cached scene. Call every frame. */
  renderFrame(fauna: FaunaView, loupe: LoupeView | null, highlight?: Highlight | null): void;
  loupeGeometry(loupe: LoupeView): Lens;
  /** What a pointer at (x, y) would touch on the loupe. */
  loupeHit(loupe: LoupeView, x: number, y: number): LoupeHit;
  /** Canvas CSS px → jar centimetres (x from the inner left wall, y up from the soil surface). */
  toJarCm(x: number, y: number): { x: number; y: number };
  /** Jar centimetres → canvas CSS px. */
  fromJarCm(x: number, y: number): { x: number; y: number };
  /** Plain-language description of the scene for assistive technology. */
  describe(view: JarView, faunaActive: boolean, world?: FaunaWorld): string;
}

// ─── Geometry ────────────────────────────────────────────────────────────────

/** Visual-only dimensions (cm) that the physical model does not need. */
const WALL_CM = 0.32;
const BASE_CM = 0.55;
const CORNER_CM = 1.1;
const MOUTH_CM = 1.0; // glass above the cavity where the cork is seated
const CORK_ABOVE_CM = 1.8;
/** Head-room kept above the mouth so the cork can be lifted off without the jar moving. */
const CORK_LIFT_CM = 1.5;
/** The lifted cork is propped at this angle (radians). */
const CORK_TILT = -0.16;
const JAR_VISUAL_HEIGHT_CM = BASE_CM + JAR_INNER_HEIGHT_CM + MOUTH_CM + CORK_ABOVE_CM + CORK_LIFT_CM;
const JAR_VISUAL_WIDTH_CM = JAR_INNER_DIAMETER_CM + 2 * WALL_CM;
const LABEL_COLUMN_PX = 156;

export interface JarLayout {
  readonly width: number;
  readonly height: number;
  /** Pixels per centimetre. */
  readonly scale: number;
  readonly centerX: number;
  readonly innerLeft: number;
  readonly innerRight: number;
  /** Top of the air cavity (underside of the cork). */
  readonly innerTop: number;
  readonly innerBottom: number;
  readonly mouthTop: number;
  readonly corkTop: number;
  readonly shelfY: number;
  readonly wall: number;
  readonly corner: number;
  /** Top edge of each stratum. */
  readonly drainageTop: number;
  readonly meshTop: number;
  readonly charcoalTop: number;
  readonly surfaceY: number;
  /** Whether there is room beside the jar for annotation labels. */
  readonly labels: boolean;
  /** The floating-interface margins the layout was fitted inside. */
  readonly insets: Insets;
}

/** Fit the jar into a CSS-pixel box at its true proportions, clear of the insets. Pure. */
export function computeJarLayout(width: number, height: number, insets: Insets = NO_INSETS): JarLayout {
  const top = Math.max(10, height * 0.03) + insets.top;
  const bottom = Math.max(20, height * 0.05) + insets.bottom;
  const left = Math.max(8, width * 0.04) + insets.left;
  const right = Math.max(8, width * 0.04) + insets.right;
  const availableWidth = Math.max(1, width - left - right);
  const availableHeight = Math.max(1, height - top - bottom);
  const scale = Math.max(
    0.5,
    Math.min(availableHeight / JAR_VISUAL_HEIGHT_CM, availableWidth / JAR_VISUAL_WIDTH_CM),
  );
  const jarWidth = JAR_VISUAL_WIDTH_CM * scale;
  const centerX = left + availableWidth / 2;
  const labels = width - insets.right - (centerX + jarWidth / 2) >= LABEL_COLUMN_PX + 12;
  const shelfY = height - bottom;
  const innerBottom = shelfY - BASE_CM * scale;
  const innerTop = innerBottom - JAR_INNER_HEIGHT_CM * scale;
  const half = (JAR_INNER_DIAMETER_CM / 2) * scale;
  const drainageTop = innerBottom - STRATA_CM.drainage * scale;
  const meshTop = drainageTop - STRATA_CM.mesh * scale;
  const charcoalTop = meshTop - STRATA_CM.charcoal * scale;
  return {
    width,
    height,
    scale,
    centerX,
    innerLeft: centerX - half,
    innerRight: centerX + half,
    innerTop,
    innerBottom,
    mouthTop: innerTop - MOUTH_CM * scale,
    corkTop: innerTop - (MOUTH_CM + CORK_ABOVE_CM) * scale,
    shelfY,
    wall: WALL_CM * scale,
    corner: CORNER_CM * scale,
    drainageTop,
    meshTop,
    charcoalTop,
    surfaceY: innerBottom - SUBSTRATE_DEPTH_CM * scale,
    labels,
    insets,
  };
}

// ─── Deterministic decoration ────────────────────────────────────────────────

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rgb = readonly [number, number, number];

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const rgb = (c: Rgb, alpha = 1): string =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha.toFixed(3)})`;
const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Everything in centimetres relative to the cavity, so it survives resizes unchanged. */
interface Decor {
  readonly cushions: ReadonlyArray<{
    x0: number;
    x1: number;
    lift: number;
    threshold: number;
    /** Leaflets on the cushion face: u across (0–1), v up (0–1 of the local height). */
    leaves: ReadonlyArray<{ u: number; v: number; angle: number; size: number; tier: 0 | 1 | 2 }>;
    /** Shoot tips breaking the top edge. */
    fringe: ReadonlyArray<{ u: number; lean: number; length: number }>;
  }>;
  readonly sporophytes: ReadonlyArray<{ x: number; height: number; lean: number }>;
  readonly litter: ReadonlyArray<{ x: number; depth: number; w: number; h: number; angle: number; tone: number; threshold: number }>;
  readonly droplets: ReadonlyArray<{ x: number; y: number; r: number; threshold: number }>;
  readonly drips: ReadonlyArray<{ x: number; y: number; length: number }>;
  readonly leca: ReadonlyArray<{ x: number; y: number; r: number }>;
  readonly specks: ReadonlyArray<{ x: number; y: number; r: number; tone: number }>;
  readonly charcoal: ReadonlyArray<{ x: number; y: number; w: number; h: number; angle: number; tone: number }>;
  readonly corkGrain: ReadonlyArray<{ x: number; y: number; r: number; dark: boolean }>;
}

function buildDecor(): Decor {
  const rand = mulberry32(0x1a71e5);
  const width = JAR_INNER_DIAMETER_CM;
  const headspace = JAR_INNER_HEIGHT_CM - SUBSTRATE_DEPTH_CM;

  // The cushions' layout is shared with the fauna (they climb these mounds); only the foliage is decoration.
  const cushions: Array<Decor['cushions'][number]> = MOSS_CUSHIONS.map((cushion) => {
    const leaves = Array.from({ length: 30 }, () => {
      const v = 0.12 + rand() * 0.88;
      return {
        u: 0.06 + rand() * 0.88,
        v,
        angle: -Math.PI / 2 + (rand() - 0.5) * 1.6,
        size: 0.1 + rand() * 0.09,
        tier: (v < 0.42 ? 0 : v < 0.78 ? 1 : 2) as 0 | 1 | 2,
      };
    });
    const fringe = Array.from({ length: 9 }, () => ({
      u: 0.1 + rand() * 0.8,
      lean: (rand() - 0.5) * 1.2,
      length: 0.1 + rand() * 0.16,
    }));
    return { x0: cushion.x0, x1: cushion.x1, lift: cushion.lift, threshold: cushion.threshold, leaves, fringe };
  });

  // A few spore capsules on thin setae, held clear of the carpet.
  const sporophytes = [1.6, 3.9, 4.4, 6.3, 8.1].map((x) => ({
    x: x + (rand() - 0.5) * 0.4,
    height: 0.9 + rand() * 0.6,
    lean: (rand() - 0.5) * 0.5,
  }));

  const tones = 5;
  const litter = Array.from({ length: 150 }, () => ({
    x: rand() * width,
    depth: rand(),
    w: 0.18 + rand() * 0.34,
    h: 0.05 + rand() * 0.08,
    angle: (rand() - 0.5) * 0.9,
    tone: Math.floor(rand() * tones),
    threshold: rand(),
  }));

  const droplets = Array.from({ length: 380 }, () => {
    const y = 0.15 + rand() * (headspace - 1.6);
    // Dew forms first high on the cool glass and spreads downwards.
    const threshold = clamp(0.75 * rand() ** 0.8 + 0.3 * (y / headspace), 0, 1);
    return { x: 0.12 + rand() * (width - 0.24), y, r: 0.06 + rand() ** 2 * 0.17, threshold };
  });
  droplets.sort((a, b) => a.threshold - b.threshold);

  const drips = Array.from({ length: 8 }, () => ({
    x: 0.3 + rand() * (width - 0.6),
    y: 0.4 + rand() * 4,
    length: 3 + rand() * (headspace - 9),
  }));

  const leca: Array<Decor['leca'][number]> = [];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 16; col++) {
      const r = 0.2 + rand() * 0.11;
      leca.push({
        x: (col + (row % 2) * 0.5) * (width / 15.5) + (rand() - 0.5) * 0.12,
        y: STRATA_CM.drainage - (row * 0.34 + 0.18 + (rand() - 0.5) * 0.08),
        r,
      });
    }
  }

  const specks = Array.from({ length: 260 }, () => ({
    x: rand() * width,
    y: rand() * STRATA_CM.soil,
    r: 0.02 + rand() ** 3 * 0.08,
    tone: rand(),
  }));

  const charcoal = Array.from({ length: 70 }, () => ({
    x: rand() * width,
    y: rand() * STRATA_CM.charcoal,
    w: 0.12 + rand() * 0.25,
    h: 0.08 + rand() * 0.14,
    angle: rand() * Math.PI,
    tone: rand(),
  }));

  const corkGrain = Array.from({ length: 90 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.02 + rand() * 0.05,
    dark: rand() < 0.65,
  }));

  return { cushions, sporophytes, litter, droplets, drips, leca, specks, charcoal, corkGrain };
}

// ─── Palette ─────────────────────────────────────────────────────────────────

const COLOR = {
  wallTop: [214, 224, 216] as Rgb,
  wallBottom: [184, 198, 188] as Rgb,
  shelfTop: [116, 92, 70] as Rgb,
  shelfBottom: [74, 58, 45] as Rgb,
  lecaGap: [86, 56, 38] as Rgb,
  leca: [188, 108, 62] as Rgb,
  mesh: [72, 74, 66] as Rgb,
  charcoalBase: [36, 36, 38] as Rgb,
  soilDry: [150, 114, 80] as Rgb,
  soilWet: [58, 40, 27] as Rgb,
  water: [52, 128, 186] as Rgb,
  litterBed: [70, 46, 28] as Rgb,
  litter: [
    [122, 80, 44],
    [160, 104, 50],
    [96, 62, 36],
    [138, 92, 46],
    [176, 124, 66],
  ] as Rgb[],
  mossFresh: { base: [30, 64, 30] as Rgb, mid: [64, 116, 46] as Rgb, tip: [148, 196, 86] as Rgb },
  mossDry: { base: [86, 78, 44] as Rgb, mid: [134, 118, 64] as Rgb, tip: [192, 172, 104] as Rgb },
  seta: [150, 72, 40] as Rgb,
  capsule: [118, 74, 38] as Rgb,
  isopod: [136, 140, 150] as Rgb,
  isopodShade: [78, 80, 92] as Rgb,
  springtail: [228, 224, 214] as Rgb,
  dead: [150, 148, 142] as Rgb,
  cork: [186, 140, 88] as Rgb,
  corkDark: [132, 94, 56] as Rgb,
  waterLine: [232, 246, 255] as Rgb,
  waterShade: [24, 66, 104] as Rgb,
  waterDeep: [40, 98, 142] as Rgb,
  tintNight: [70, 84, 132] as Rgb,
  tintDawn: [255, 196, 142] as Rgb,
  tintDay: [255, 253, 248] as Rgb,
  wisp: [238, 244, 246] as Rgb,
};

// ─── Renderer ────────────────────────────────────────────────────────────────

interface Layer {
  readonly canvas: HTMLCanvasElement;
  readonly bounds: Rect;
}

export function createJarRenderer(canvas: HTMLCanvasElement): JarRenderer {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const decor = buildDecor();
  let insets: Insets = NO_INSETS;
  let layout = computeJarLayout(canvas.clientWidth || 300, canvas.clientHeight || 600, insets);
  let dpr = 1;

  let substrateLayer: Layer | null = null;
  let glassLayer: Layer | null = null;
  let corkLayer: Layer | null = null;
  let dropletSprite: HTMLCanvasElement | null = null;

  // The repainted-when-needed scene, at full resolution.
  const env = document.createElement('canvas');
  const envCtx = env.getContext('2d');
  // Smooth gradients survive upscaling, so the room is painted at a quarter of the pixels.
  const backdrop = document.createElement('canvas');
  const backdropCtx = backdrop.getContext('2d');
  // The loupe's magnified scene, cached until it moves or the scene changes.
  const lensCanvas = document.createElement('canvas');
  const lensCtx = lensCanvas.getContext('2d');
  if (!envCtx || !backdropCtx || !lensCtx) throw new Error('2D canvas is not available');

  let envView: JarView | null = null;
  let envVersion = 0;
  let envTint: Rgb = UNLIT;
  let habitat: Habitat = habitatFor({ detritusGrams: BASELINE_DETRITUS_G, mossBiomassGrams: BASELINE_MOSS_FRESH_G });
  let hydro: Hydrology = hydrologyOf(32);
  let palette = faunaPalette(UNLIT, CLASSIC_JAR);
  /** The kind of jar the cached substrate texture shows. */
  let sceneJar: JarType = CLASSIC_JAR;
  let lensKey = '';
  /** Regions the last frame drew over the environment, to restore next frame. */
  let dirty: Rect[] = [];

  function makeLayer(bounds: Rect, paint: (c: CanvasRenderingContext2D) => void): Layer {
    const layer = document.createElement('canvas');
    layer.width = Math.max(1, Math.round(bounds.w * dpr));
    layer.height = Math.max(1, Math.round(bounds.h * dpr));
    const c = layer.getContext('2d');
    if (!c) throw new Error('2D canvas is not available');
    c.setTransform(dpr, 0, 0, dpr, -bounds.x * dpr, -bounds.y * dpr);
    paint(c);
    return { canvas: layer, bounds };
  }

  function blitLayer(c: CanvasRenderingContext2D, layer: Layer): void {
    const { x, y, w, h } = layer.bounds;
    c.drawImage(layer.canvas, x, y, w, h);
  }

  /** The static grain of a jar's substrate, cached per resize and per kind of jar. */
  function substrateTexture(jar: JarType): Layer {
    const bounds = jarBounds(layout);
    if (jar.plant.kind === 'cushion') {
      const d = alpineDecorOf(jar);
      return makeLayer(bounds, (c) => {
        c.save();
        cavityPath(c, layout);
        c.clip();
        paintAlpineSubstrateTexture(c, layout, jar, d);
        c.restore();
      });
    }
    if (jar.plant.kind === 'succulent') {
      const d = desertDecorOf(jar);
      return makeLayer(bounds, (c) => {
        c.save();
        cavityPath(c, layout);
        c.clip();
        paintDesertSubstrateTexture(c, layout, jar, d);
        c.restore();
      });
    }
    return makeLayer(bounds, (c) => paintSubstrateTexture(c, layout, decor));
  }

  /** The desert jar's cavity: its layers, burrow, litter, stone, rosette, water and dew. */
  function paintDesertInterior(c: CanvasRenderingContext2D, L: JarLayout, view: JarView, jar: JarType, water: Hydrology, texture: Layer | null): void {
    const d = desertDecorOf(jar);
    paintCavityAir(c, L);
    paintDesertSubstrateBase(c, L, jar, view.state);
    if (texture) {
      blitLayer(c, texture);
    } else {
      paintDesertSubstrateTexture(c, L, jar, d);
    }
    paintBurrow(c, L, jar);
    paintDesertSaturation(c, L, jar, water);
    paintStone(c, L, jar, d);
    paintRosette(c, L, jar, d, view.state);
    // The few dry leaves lie at the foot of the stone and the plant, in front of them.
    paintDesertLitter(c, L, d, view.state);
    paintStandingWater(c, L, water);
    if (dropletSprite) paintDew(c, L, decor, view.dewMl, dropletSprite, water, DESERT_DEW);
  }

  /** The alpine jar's cavity: its layers, the lichen-crusted stone, the litter, the cushion plant, water and dew. */
  function paintAlpineInterior(c: CanvasRenderingContext2D, L: JarLayout, view: JarView, jar: JarType, water: Hydrology, texture: Layer | null): void {
    const d = alpineDecorOf(jar);
    paintCavityAir(c, L);
    paintAlpineSubstrateBase(c, L, jar, view.state);
    if (texture) {
      blitLayer(c, texture);
    } else {
      paintAlpineSubstrateTexture(c, L, jar, d);
    }
    // The water table shows in the gravel's voids as in the desert jar's.
    paintDesertSaturation(c, L, jar, water);
    paintAlpineLitter(c, L, d, view.state);
    paintCushion(c, L, d, view.state);
    paintStandingWater(c, L, water);
    if (dropletSprite) paintDew(c, L, decor, view.dewMl, dropletSprite, water, ALPINE_DEW);
  }

  function rebuildCaches(): void {
    const bounds = jarBounds(layout);
    substrateLayer = substrateTexture(sceneJar);
    glassLayer = makeLayer(bounds, (c) => paintGlass(c, layout));
    corkLayer = makeLayer(bounds, (c) => paintCorkSeated(c, layout, decor));
    dropletSprite = makeDropletSprite(Math.max(24, Math.round(0.4 * layout.scale * dpr)));
    env.width = Math.max(1, Math.round(layout.width * dpr));
    env.height = Math.max(1, Math.round(layout.height * dpr));
    backdrop.width = Math.max(1, Math.ceil(layout.width / 2));
    backdrop.height = Math.max(1, Math.ceil(layout.height / 2));
    backdropCtx!.setTransform(0.5, 0, 0, 0.5, 0, 0);
    lensKey = '';
    dirty = [];
  }

  /** The scene inside the loupe, magnified and lit, repainted only when it would change. */
  function lensScene(lens: Lens): HTMLCanvasElement {
    const key = `${envVersion}|${lens.fx.toFixed(1)}|${lens.fy.toFixed(1)}|${lens.r.toFixed(1)}|${lens.zoom.toFixed(3)}|${dpr}`;
    if (key === lensKey || !envView) return lensCanvas;
    lensKey = key;
    const size = Math.max(1, Math.round((2 * lens.r + 2) * dpr));
    if (lensCanvas.width !== size || lensCanvas.height !== size) {
      lensCanvas.width = size;
      lensCanvas.height = size;
    }
    const c = lensCtx!;
    const L = layout;
    const view = envView;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, 2 * lens.r + 2, 2 * lens.r + 2);
    c.save();
    c.beginPath();
    c.arc(lens.r + 1, lens.r + 1, lens.r, 0, Math.PI * 2);
    c.clip();
    c.translate(lens.r + 1, lens.r + 1);
    c.scale(lens.zoom, lens.zoom);
    c.translate(-lens.fx, -lens.fy);
    // Everything unlit, then lit once, exactly as the main scene is.
    paintBackdrop(c, L, view, UNLIT);
    paintShelfContact(c, L, UNLIT);
    c.save();
    cavityPath(c, L);
    c.clip();
    const jar = jarType(view.state.jarType);
    const water = hydrologyOf(view.state.soilWaterMm, view.state.standingWaterMm, jar);
    if (jar.plant.kind === 'cushion') {
      paintAlpineInterior(c, L, view, jar, water, null);
    } else if (jar.plant.kind === 'succulent') {
      paintDesertInterior(c, L, view, jar, water, null);
    } else {
      paintCavityAir(c, L);
      paintSubstrateBase(c, L, view.state);
      paintSubstrateTexture(c, L, decor);
      paintSaturation(c, L, water);
      paintLitter(c, L, decor, view.state);
      paintMoss(c, L, decor, view.state);
      paintStandingWater(c, L, water);
      if (dropletSprite) paintDew(c, L, decor, view.dewMl, dropletSprite, water);
    }
    c.restore();
    paintGlass(c, L);
    if (view.sealed) paintCorkSeated(c, L, decor);
    else paintCorkLifted(c, L, decor, UNLIT);
    c.restore();
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = rgb(envTint);
    c.beginPath();
    c.arc(lens.r + 1, lens.r + 1, lens.r, 0, Math.PI * 2);
    c.fill();
    c.restore();
    return lensCanvas;
  }

  return {
    get layout() {
      return layout;
    },

    resize(cssWidth, cssHeight, devicePixelRatio, nextInsets = NO_INSETS) {
      const width = Math.max(1, cssWidth);
      const height = Math.max(1, cssHeight);
      // Beyond 2× the illustration gains nothing visible but costs 2.25× the pixels.
      dpr = clamp(devicePixelRatio || 1, 1, 2);
      insets = nextInsets;
      layout = computeJarLayout(width, height, insets);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      rebuildCaches();
      envVersion++;
    },

    renderEnvironment(view) {
      const jar = jarType(view.state.jarType);
      if (jar !== sceneJar) {
        // A new kind of jar: its own substrate texture.
        sceneJar = jar;
        if (substrateLayer) substrateLayer = substrateTexture(jar);
        lensKey = '';
      }
      if (!substrateLayer || !glassLayer || !corkLayer || !dropletSprite) rebuildCaches();
      const L = layout;
      const e = envCtx!;
      e.setTransform(dpr, 0, 0, dpr, 0, 0);
      e.globalCompositeOperation = 'source-over';
      e.globalAlpha = 1;

      const { tint, night } = ambientTint(view, jar);
      paintBackdrop(backdropCtx!, L, view, tint);
      e.drawImage(backdrop, 0, 0, L.width, L.height);
      paintShelfContact(e, L, tint);
      // Behind the glass the room is painted unlit; the jar is lit as a whole below.
      e.save();
      jarSilhouette(e, L, view.sealed);
      e.clip();
      paintBackdrop(e, L, view, UNLIT);
      e.restore();

      const water = hydrologyOf(view.state.soilWaterMm, view.state.standingWaterMm, jar);
      e.save();
      cavityPath(e, L);
      e.clip();
      if (jar.plant.kind === 'cushion') {
        paintAlpineInterior(e, L, view, jar, water, substrateLayer);
      } else if (jar.plant.kind === 'succulent') {
        paintDesertInterior(e, L, view, jar, water, substrateLayer);
      } else {
        paintCavityAir(e, L);
        paintSubstrateBase(e, L, view.state);
        blitLayer(e, substrateLayer!);
        paintSaturation(e, L, water);
        paintLitter(e, L, decor, view.state);
        paintMoss(e, L, decor, view.state);
        paintStandingWater(e, L, water);
        paintDew(e, L, decor, view.dewMl, dropletSprite!, water);
      }
      e.restore();

      blitLayer(e, glassLayer!);
      if (view.sealed) blitLayer(e, corkLayer!);
      paintAmbientTint(e, L, tint, night, view.sealed);
      if (!view.sealed) {
        paintCorkLifted(e, L, decor, tint);
        paintOpenNeck(e, L, tint);
      }
      paintNightDew(e, L, decor, view.dewMl, night, water, dewStyleFor(jar));
      if (L.labels) paintLabels(e, L, view, water, jar);

      // Present it; the moving layer is drawn on top by renderFrame().
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(env, 0, 0);
      dirty = [];

      envView = view;
      envTint = tint;
      envVersion++;
      habitat = habitatFor(view.state);
      hydro = water;
      palette = faunaPalette(tint, jar);
    },

    renderFrame(fauna, loupe, highlight = null) {
      if (!envView) return;
      const L = layout;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      for (const r of dirty) blitRegion(ctx, env, r, dpr);
      dirty = [];

      const area = faunaBounds(L, habitat, fauna.world, hydro);
      if (area) {
        ctx.save();
        cavityPath(ctx, L);
        ctx.clip();
        paintFauna(ctx, L, habitat, fauna, palette);
        ctx.restore();
        dirty.push(area);
      }

      if (highlight) dirty.push(paintHighlight(ctx, highlight));

      if (loupe) {
        const lens = loupeGeometry(L, loupe);
        paintLoupe(ctx, L, habitat, fauna, palette, lens, lensScene(lens));
        dirty.push(loupeBounds(L, lens));
      }
    },

    loupeGeometry(loupe) {
      return loupeGeometry(layout, loupe);
    },

    loupeHit(loupe, x, y) {
      const lens = loupeGeometry(layout, loupe);
      const badge = closeBadge(lens);
      if (Math.hypot(x - badge.x, y - badge.y) <= badge.hit) return 'close';
      if (Math.hypot(x - lens.cx, y - lens.cy) <= lens.r) return 'lens';
      return null;
    },

    toJarCm(x, y) {
      return { x: (x - layout.innerLeft) / layout.scale, y: (layout.surfaceY - y) / layout.scale };
    },

    fromJarCm(x, y) {
      return { x: layout.innerLeft + x * layout.scale, y: layout.surfaceY - y * layout.scale };
    },

    describe(view, faunaActive, world) {
      const { state } = view;
      const jar = jarType(state.jarType);
      if (jar.plant.kind === 'succulent') return describeDesert(view, jar, faunaActive, world);
      if (jar.plant.kind === 'cushion') return describeAlpine(view, world);
      const time = view.ambient > 0.25 ? 'in daylight' : view.daylight > 0 ? 'in dim light' : 'at night';
      const dew =
        view.dewMl > CONDENSATE_BEADING_ML
          ? 'The glass is fogged and drops are running down it.'
          : view.dewMl > 0.15
            ? 'Dew is beading on the glass.'
            : 'The glass is clear.';
      const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
      const fauna =
        state.healthStatus === 'optimal'
          ? faunaActive
            ? 'foraging over the litter'
            : 'resting in the litter'
          : state.healthStatus === 'hypoxic_torpor'
            ? 'curled up in torpor'
            : 'lying still in an anoxic coma';
      const seal = view.sealed ? 'sealed' : 'open, its cork lifted off';
      const water = hydrologyOf(state.soilWaterMm, state.standingWaterMm);
      const canopy = habitatFor(state).canopyTop;
      const flood =
        water.standingCm > 0
          ? ` Water stands ${water.standingCm.toFixed(1)} cm deep over the soil${water.standingCm > canopy ? ', over the top of the moss' : ''}.`
          : water.stratum === 'soil'
            ? ' The soil is waterlogged.'
            : '';
      let escape = '';
      if (world) {
        const drowned = drownedCount(world);
        const habitat = habitatFor(state);
        const alive = world.isopods.filter((iso) => iso.mode !== 'drowned');
        const clinging = alive.filter((iso) => iso.wall !== 0 && !isopodUnderwater(iso, habitat)).length;
        const struggling = alive.filter((iso) => isopodUnderwater(iso, habitat)).length;
        const rafting = world.springtails.filter((st) => st.zone === 'water').length;
        if (clinging > 0) escape += ` ${plural(clinging, 'pill bug clings', 'pill bugs cling')} to the glass above the water.`;
        if (struggling > 0) escape += ` ${plural(struggling, 'pill bug is', 'pill bugs are')} struggling under the water.`;
        if (rafting > 0) escape += ` ${plural(rafting, 'springtail is', 'springtails are')} rafting on the surface.`;
        if (drowned > 0) escape += ` ${plural(drowned, 'pill bug has', 'pill bugs have')} drowned.`;
      }
      // In a flood, say where the animals are rather than what they would be doing in the litter.
      const doing = escape && state.healthStatus === 'optimal' ? '' : ` ${fauna}`;
      return (
        `Cutaway of the ${seal} jar ${time}: a moss carpet over leaf litter, soil, charcoal and clay-ball drainage, ` +
        `with ${plural(state.isopodCount, 'pill bug', 'pill bugs')} and ${plural(state.springtailCount, 'springtail', 'springtails')}${doing}.` +
        `${flood}${escape} ${dew}`
      );
    },
  };
}

/** The desert jar, for assistive technology: its plant, its stone and burrow, where the woodlouse is, and the air. */
function describeDesert(view: JarView, jar: JarType, faunaActive: boolean, world: FaunaWorld | undefined): string {
  const { state } = view;
  const time = view.ambient > 0.25 ? 'in daylight' : view.daylight > 0 ? 'in dim light' : 'at night';
  const dew =
    view.dewMl > CONDENSATE_BEADING_ML
      ? 'The glass is fogged and drops are running down it.'
      : view.dewMl > 0.15
        ? 'Dew is beading on the glass.'
        : 'The glass is clear.';
  const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  const noun = jar.animals.isopodNoun;
  const seal = view.sealed ? `sealed desert jar ${time}` : `open desert jar ${time}, its cork lifted off`;
  const habitat = habitatFor(state);
  const hydration = habitat.rosette?.hydration ?? 0;
  const plant =
    state.succulentDryGrams <= 0
      ? 'bare gravel'
      : hydration >= 0.6
        ? 'a plump succulent rosette on gravel'
        : hydration >= 0.2
          ? 'a succulent rosette living on the water in its leaves, on gravel'
          : 'a shrivelled succulent rosette on gravel';
  const water = hydrologyOf(state.soilWaterMm, state.standingWaterMm, jar);
  const flood =
    water.standingCm > 0
      ? ` Water stands ${water.standingCm.toFixed(1)} cm deep over the gravel${water.standingCm > habitat.canopyTop ? ', over the top of the succulent' : ''}.`
      : water.stratum === 'gravel'
        ? ' The sand is waterlogged.'
        : '';
  let animals = '';
  if (state.healthStatus !== 'optimal') {
    const n = state.isopodCount;
    const verb = n === 1 ? 'is' : 'are';
    animals = ` ${plural(n, noun.one, noun.many)} ${verb} ${state.healthStatus === 'hypoxic_torpor' ? 'curled up in torpor' : 'lying still in an anoxic coma'}.`;
  } else if (world) {
    const alive = world.isopods.filter((iso) => iso.mode !== 'drowned');
    const sheltering = alive.filter((iso) => inBurrow(iso)).length;
    const clinging = alive.filter((iso) => iso.wall !== 0 && !isopodUnderwater(iso, habitat)).length;
    const struggling = alive.filter((iso) => isopodUnderwater(iso, habitat)).length;
    const out = alive.length - sheltering - clinging - struggling;
    if (sheltering > 0) animals += ` ${plural(sheltering, `${noun.one} is`, `${noun.many} are`)} sheltering in the burrow under the stone.`;
    if (out > 0) animals += ` ${plural(out, `${noun.one} is`, `${noun.many} are`)} out on the gravel.`;
    if (clinging > 0) animals += ` ${plural(clinging, `${noun.one} clings`, `${noun.many} cling`)} to the glass above the water.`;
    if (struggling > 0) animals += ` ${plural(struggling, `${noun.one} is`, `${noun.many} are`)} struggling under the water.`;
    const drowned = drownedCount(world);
    if (drowned > 0) animals += ` ${plural(drowned, `${noun.one} has`, `${noun.many} have`)} drowned.`;
  } else {
    const n = state.isopodCount;
    animals = ` ${plural(n, `${noun.one} is`, `${noun.many} are`)} ${faunaActive ? 'out on the gravel' : 'sheltering under the stone'}.`;
  }
  const humid = isTooHumid(jar, state.relativeHumidity) ? ' The air is too humid for a desert jar.' : '';
  return (
    `Cutaway of the ${seal}: ${plant} over sand and a thin mineral soil, with a flat stone over a burrow.` +
    `${animals}${flood}${humid} ${dew}`
  );
}

/** The alpine jar, for assistive technology: its cushion plant and stone, where the springtails are, and the air. */
function describeAlpine(view: JarView, world: FaunaWorld | undefined): string {
  const { state } = view;
  const jar = jarType(state.jarType);
  const time = view.ambient > 0.25 ? 'in daylight' : view.daylight > 0 ? 'in dim light' : 'at night';
  const dew =
    view.dewMl > CONDENSATE_BEADING_ML
      ? 'The cold glass is fogged and drops are running down it.'
      : view.dewMl > 0.1
        ? 'Fine dew mists the cold glass.'
        : 'The glass is clear.';
  const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  const seal = view.sealed ? `sealed alpine jar ${time}` : `open alpine jar ${time}, its cork lifted off`;
  const habitat = habitatFor(state);
  const cushion = habitat.cushion;
  const plant = !cushion ? 'bare grit' : cushion.turgor >= 0.5 ? 'a green cushion plant' : 'a wilting cushion plant';
  const water = hydrologyOf(state.soilWaterMm, state.standingWaterMm, jar);
  const flood =
    water.standingCm > 0
      ? ` Water stands ${water.standingCm.toFixed(1)} cm deep over the soil${water.standingCm > habitat.canopyTop ? ', over the top of the cushion plant' : ''}.`
      : water.stratum === 'organic'
        ? ' The grit is waterlogged.'
        : '';
  const n = state.springtailCount;
  let animals: string;
  if (state.healthStatus !== 'optimal') {
    animals = ` ${plural(n, 'springtail is', 'springtails are')} ${state.healthStatus === 'hypoxic_torpor' ? 'still, in torpor' : 'lying still in an anoxic coma'}.`;
  } else {
    const rafting = world ? world.springtails.filter((st) => st.zone === 'water').length : 0;
    animals =
      rafting > 0
        ? ` ${plural(rafting, 'springtail is', 'springtails are')} rafting on the water.`
        : ` ${plural(n, 'springtail is', 'springtails are')} about on the surface and down in the grit.`;
  }
  return (
    `Cutaway of the ${seal}: ${plant} and a lichen-crusted stone on a thin, dark organic layer, over grit and gravel.` +
    `${animals}${flood} ${dew}`
  );
}

// ─── Compositing helpers ─────────────────────────────────────────────────────

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The jar with its cork (seated or lifted), glass and contact shadow. */
function jarBounds(L: JarLayout): Rect {
  const pad = 0.35 * L.scale;
  const x = Math.max(0, Math.floor(L.innerLeft - L.wall - pad - 0.8 * L.scale));
  const y = Math.max(0, Math.floor(L.corkTop - (CORK_LIFT_CM + 0.6) * L.scale));
  const right = Math.min(L.width, Math.ceil(L.innerRight + L.wall + pad + 0.8 * L.scale));
  const bottom = Math.min(L.height, Math.ceil(L.shelfY + 0.6 * L.scale));
  return { x, y, w: right - x, h: bottom - y };
}

/** Copy one region of a full-canvas layer, snapped outward to device pixels. */
function blitRegion(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, r: Rect, dpr: number): void {
  const sx = Math.max(0, Math.floor(r.x * dpr));
  const sy = Math.max(0, Math.floor(r.y * dpr));
  const ex = Math.min(layer.width, Math.ceil((r.x + r.w) * dpr));
  const ey = Math.min(layer.height, Math.ceil((r.y + r.h) * dpr));
  if (ex <= sx || ey <= sy) return;
  ctx.drawImage(layer, sx, sy, ex - sx, ey - sy, sx / dpr, sy / dpr, (ex - sx) / dpr, (ey - sy) / dpr);
}

function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/**
 * Colour of the light falling on the scene, and how night-dark it is (0–1).
 * The desert jar's light is warmer, the alpine jar's a cool blue-white.
 */
function ambientTint(view: JarView, jar: JarType = CLASSIC_JAR): { tint: Rgb; night: number } {
  const light = clamp(view.ambient, 0, 1);
  const brightness = smooth(0, 0.42, light);
  const sunLow = view.daylight > 0 ? (1 - view.daylight) ** 2 * smooth(0, 0.06, view.daylight) : 0;
  const kind = jar.plant.kind;
  const day = kind === 'succulent' ? DESERT_COLOR.tintDay : kind === 'cushion' ? ALPINE_COLOR.tintDay : COLOR.tintDay;
  const dawn = kind === 'succulent' ? DESERT_COLOR.tintDawn : kind === 'cushion' ? ALPINE_COLOR.tintDawn : COLOR.tintDawn;
  let tint = mixRgb(COLOR.tintNight, day, brightness);
  tint = mixRgb(tint, dawn, sunLow * brightness * 0.62);
  return { tint, night: 1 - brightness };
}

const lit = (c: Rgb, tint: Rgb): Rgb => [(c[0] * tint[0]) / 255, (c[1] * tint[1]) / 255, (c[2] * tint[2]) / 255];
const UNLIT: Rgb = [255, 255, 255];

// ─── Field guide highlight ───────────────────────────────────────────────────

/** The ring drawn around whatever a field-guide card is about (canvas px). */
export type Highlight =
  | { readonly kind: 'circle'; readonly x: number; readonly y: number; readonly r: number }
  | { readonly kind: 'rects'; readonly rects: readonly Rect[] }
  | { readonly kind: 'polygon'; readonly points: ReadonlyArray<readonly [number, number]> };

/** What a highlight covers, stroke included. Pure. */
export function highlightBounds(h: Highlight): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number): void => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  if (h.kind === 'circle') {
    add(h.x - h.r, h.y - h.r);
    add(h.x + h.r, h.y + h.r);
  } else if (h.kind === 'rects') {
    for (const r of h.rects) {
      add(r.x, r.y);
      add(r.x + r.w, r.y + r.h);
    }
  } else {
    for (const [x, y] of h.points) add(x, y);
  }
  const pad = 5;
  return { x: Math.floor(x0 - pad), y: Math.floor(y0 - pad), w: Math.ceil(x1 - x0 + 2 * pad), h: Math.ceil(y1 - y0 + 2 * pad) };
}

/** A dark band under a bright line, so the ring reads on light and dark parts of the scene alike. */
function paintHighlight(ctx: CanvasRenderingContext2D, h: Highlight): Rect {
  ctx.save();
  ctx.beginPath();
  if (h.kind === 'circle') {
    ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
  } else if (h.kind === 'rects') {
    for (const r of h.rects) ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(8, r.w / 2, r.h / 2));
  } else {
    h.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
  }
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(10, 18, 14, 0.82)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#ffe27a';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
  return highlightBounds(h);
}

// ─── Loupe ───────────────────────────────────────────────────────────────────

/** A circular loupe: where it is drawn, how much it magnifies, and the point it inspects. */
export interface Lens {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly zoom: number;
  readonly fx: number;
  readonly fy: number;
}

/**
 * Place the loupe for an inspected point: floating just above it (below, near
 * the top), so a finger on the point never covers the magnified view. Pure.
 */
export function loupeGeometry(L: JarLayout, loupe: LoupeView): Lens {
  const r = clamp(Math.min(L.width, L.height) * 0.15, 52, 104);
  const zoom = clamp((2 * r) / (2.4 * L.scale), 2, 4.5);
  const gap = 28;
  const top = L.insets.top + r + 8;
  let cy = loupe.fy - r - gap;
  if (cy < top) cy = loupe.fy + r + gap;
  const cx = clamp(loupe.fx, L.insets.left + r + 8, L.width - L.insets.right - r - 8);
  cy = clamp(cy, r + 8, L.height - r - 8);
  return { cx, cy, r, zoom, fx: loupe.fx, fy: loupe.fy };
}

/** The close button sits on the rim at one o'clock; its touch target is larger than its disc. */
export function closeBadge(lens: Lens): { x: number; y: number; r: number; hit: number } {
  const angle = -Math.PI / 4;
  return { x: lens.cx + lens.r * Math.cos(angle), y: lens.cy + lens.r * Math.sin(angle), r: 12, hit: 24 };
}

function loupeBounds(L: JarLayout, lens: Lens): Rect {
  const pad = 30;
  const box = { x: lens.cx - lens.r - pad, y: lens.cy - lens.r - pad, w: 2 * (lens.r + pad), h: 2 * (lens.r + pad) };
  const foot = lens.r / lens.zoom + 6;
  const all = unionRect(box, { x: lens.fx - foot, y: lens.fy - foot, w: 2 * foot, h: 2 * foot });
  const x = Math.max(0, all.x);
  const y = Math.max(0, all.y);
  return { x, y, w: Math.min(L.width, all.x + all.w) - x, h: Math.min(L.height, all.y + all.h) - y };
}

function paintLoupe(
  ctx: CanvasRenderingContext2D,
  L: JarLayout,
  habitat: Habitat,
  fauna: FaunaView,
  palette: FaunaPalette,
  lens: Lens,
  scene: HTMLCanvasElement,
): void {
  const { cx, cy, r, zoom, fx, fy } = lens;

  // Footprint on the scene and a dashed lead up to the lens.
  const dx = fx - cx;
  const dy = fy - cy;
  const distance = Math.hypot(dx, dy) || 1;
  const foot = r / zoom;
  ctx.save();
  ctx.strokeStyle = 'rgba(250,252,248,0.9)';
  ctx.lineWidth = 1.25;
  if (distance > r + foot) {
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx + (dx / distance) * r, cy + (dy / distance) * r);
    ctx.lineTo(fx - (dx / distance) * foot, fy - (dy / distance) * foot);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  ctx.arc(fx, fy, foot, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // The magnified scene, then the fauna inside it.
  ctx.drawImage(scene, cx - r - 1, cy - r - 1, 2 * r + 2, 2 * r + 2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-fx, -fy);
  cavityPath(ctx, L);
  ctx.clip();
  paintFauna(ctx, L, habitat, fauna, palette);
  ctx.restore();

  // Rim, a touch of sheen, and the two badges.
  ctx.save();
  const sheen = ctx.createLinearGradient(cx - r, cy - r, cx + r * 0.2, cy + r * 0.2);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(246,248,244,0.96)';
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(16,26,20,0.45)';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = '700 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'middle';
  const label = `×${zoom.toFixed(1).replace(/\.0$/, '')}`;
  const width = ctx.measureText(label).width + 10;
  const bx = cx + r * 0.62 - width / 2;
  const by = cy + r * 0.62;
  ctx.fillStyle = 'rgba(246,248,244,0.96)';
  ctx.beginPath();
  ctx.roundRect(bx, by, width, 17, 8.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(22,34,28,0.9)';
  ctx.fillText(label, bx + 5, by + 9);

  const close = closeBadge(lens);
  ctx.fillStyle = 'rgba(246,248,244,0.98)';
  ctx.beginPath();
  ctx.arc(close.x, close.y, close.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(16,26,20,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(22,34,28,0.9)';
  ctx.lineWidth = 1.75;
  ctx.lineCap = 'round';
  const k = close.r * 0.38;
  ctx.beginPath();
  ctx.moveTo(close.x - k, close.y - k);
  ctx.lineTo(close.x + k, close.y + k);
  ctx.moveTo(close.x + k, close.y - k);
  ctx.lineTo(close.x - k, close.y + k);
  ctx.stroke();
  ctx.restore();
}

// ─── Paths ───────────────────────────────────────────────────────────────────

/** The inside of the glass, including the mouth where the cork sits. */
function cavityPath(ctx: CanvasRenderingContext2D, L: JarLayout): void {
  const { innerLeft: l, innerRight: r, mouthTop: t, innerBottom: b, corner: c } = L;
  ctx.beginPath();
  ctx.moveTo(l, t);
  ctx.lineTo(l, b - c);
  ctx.arcTo(l, b, l + c, b, c);
  ctx.lineTo(r - c, b);
  ctx.arcTo(r, b, r, b - c, c);
  ctx.lineTo(r, t);
  ctx.closePath();
}

function outerPath(ctx: CanvasRenderingContext2D, L: JarLayout): void {
  const w = L.wall;
  const l = L.innerLeft - w;
  const r = L.innerRight + w;
  const b = L.shelfY;
  const t = L.mouthTop;
  const c = L.corner + w;
  ctx.moveTo(l, t);
  ctx.lineTo(l, b - c);
  ctx.arcTo(l, b, l + c, b, c);
  ctx.lineTo(r - c, b);
  ctx.arcTo(r, b, r, b - c, c);
  ctx.lineTo(r, t);
  ctx.closePath();
}

interface CorkShape {
  readonly bottom: number;
  readonly top: number;
  readonly halfBottom: number;
  readonly halfTop: number;
  readonly round: number;
}

function corkShape(L: JarLayout): CorkShape {
  const s = L.scale;
  return {
    bottom: L.innerTop + 0.15 * s,
    top: L.corkTop,
    halfBottom: (JAR_INNER_DIAMETER_CM / 2 - 0.02) * s,
    halfTop: (JAR_INNER_DIAMETER_CM / 2 + 0.28) * s,
    round: 0.25 * s,
  };
}

function rimRect(L: JarLayout): Rect {
  const s = L.scale;
  const x = L.innerLeft - L.wall - 0.1 * s;
  return { x, y: L.mouthTop, w: L.innerRight - L.innerLeft + 2 * L.wall + 0.2 * s, h: 0.38 * s };
}

/**
 * Everything that belongs to the jar (body, rim and, when sealed, the cork) as
 * one path. All sub-paths wind the same way, so a nonzero fill covers their
 * union exactly once.
 */
function jarSilhouette(ctx: CanvasRenderingContext2D, L: JarLayout, sealed: boolean): void {
  ctx.beginPath();
  outerPath(ctx, L);
  const rim = rimRect(L);
  ctx.moveTo(rim.x, rim.y);
  ctx.lineTo(rim.x, rim.y + rim.h);
  ctx.lineTo(rim.x + rim.w, rim.y + rim.h);
  ctx.lineTo(rim.x + rim.w, rim.y);
  ctx.closePath();
  if (!sealed) return;
  const c = corkShape(L);
  const cx = L.centerX;
  ctx.moveTo(cx + c.halfBottom, c.bottom);
  ctx.lineTo(cx + c.halfTop, c.top + c.round);
  ctx.quadraticCurveTo(cx + c.halfTop, c.top, cx + c.halfTop - c.round, c.top);
  ctx.lineTo(cx - c.halfTop + c.round, c.top);
  ctx.quadraticCurveTo(cx - c.halfTop, c.top, cx - c.halfTop, c.top + c.round);
  ctx.lineTo(cx - c.halfBottom, c.bottom);
  ctx.closePath();
}

// ─── Shapes shared with the field guide's hit test ──────────────────────────

/** Inside a rectangle whose bottom corners are rounded with radius c. */
function insideRoundedBottom(x: number, y: number, l: number, r: number, t: number, b: number, c: number): boolean {
  if (x < l || x > r || y < t || y > b) return false;
  if (y <= b - c) return true;
  const cx = x < l + c ? l + c : x > r - c ? r - c : x;
  return (x - cx) ** 2 + (y - (b - c)) ** 2 <= c * c;
}

/** Inside the glass's inner surface: the air, water and substrate (canvas px). Pure. */
export function insideCavity(L: JarLayout, x: number, y: number): boolean {
  return insideRoundedBottom(x, y, L.innerLeft, L.innerRight, L.mouthTop, L.innerBottom, L.corner);
}

/** Inside the glass body: the cavity, its walls and the thick base. Pure. */
export function insideJarBody(L: JarLayout, x: number, y: number): boolean {
  return insideRoundedBottom(x, y, L.innerLeft - L.wall, L.innerRight + L.wall, L.mouthTop, L.shelfY, L.corner + L.wall);
}

export function insideRim(L: JarLayout, x: number, y: number): boolean {
  const rim = rimRect(L);
  return x >= rim.x && x <= rim.x + rim.w && y >= rim.y && y <= rim.y + rim.h;
}

/** Underside of the seated cork (canvas px). */
export function corkBottomY(L: JarLayout): number {
  return corkShape(L).bottom;
}

/** The cork's outline (canvas px) as painted: seated in the mouth, or lifted off and propped at an angle. Pure. */
export function corkOutline(L: JarLayout, sealed: boolean): Array<readonly [number, number]> {
  const c = corkShape(L);
  const cx = L.centerX;
  const points: Array<readonly [number, number]> = [
    [cx - c.halfBottom, c.bottom],
    [cx - c.halfTop, c.top + c.round],
    [cx - c.halfTop + c.round, c.top],
    [cx + c.halfTop - c.round, c.top],
    [cx + c.halfTop, c.top + c.round],
    [cx + c.halfBottom, c.bottom],
  ];
  if (sealed) return points;
  // As paintCorkLifted: turned about its lower right corner, then raised.
  const px = cx + c.halfTop;
  const py = c.bottom;
  const cos = Math.cos(CORK_TILT);
  const sin = Math.sin(CORK_TILT);
  const lift = CORK_LIFT_CM * L.scale;
  return points.map(([x, y]) => [px + (x - px) * cos - (y - py) * sin, py + (x - px) * sin + (y - py) * cos - lift] as const);
}

export function insidePolygon(points: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!;
    const [xj, yj] = points[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Anywhere on the jar as drawn: the glass body, the rim and the cork. Pure. */
export function insideJar(L: JarLayout, sealed: boolean, x: number, y: number): boolean {
  return insideJarBody(L, x, y) || insideRim(L, x, y) || insidePolygon(corkOutline(L, sealed), x, y);
}

// ─── Static layers (rebuilt on resize) ───────────────────────────────────────

function paintSubstrateTexture(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor): void {
  const s = L.scale;
  ctx.save();
  cavityPath(ctx, L);
  ctx.clip();

  // Expanded-clay balls with a soft top-left highlight.
  for (const ball of decor.leca) {
    const x = L.innerLeft + ball.x * s;
    const y = L.drainageTop + (STRATA_CM.drainage - ball.y) * s;
    const r = ball.r * s;
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, rgb(mixRgb(COLOR.leca, [240, 190, 150], 0.45)));
    g.addColorStop(0.65, rgb(COLOR.leca));
    g.addColorStop(1, rgb(mixRgb(COLOR.leca, COLOR.lecaGap, 0.6)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Separation mesh.
  ctx.fillStyle = rgb(COLOR.mesh);
  ctx.fillRect(L.innerLeft, L.meshTop, L.innerRight - L.innerLeft, Math.max(1, L.drainageTop - L.meshTop));
  ctx.strokeStyle = rgb([150, 150, 138], 0.55);
  ctx.lineWidth = Math.max(0.5, s * 0.025);
  ctx.beginPath();
  for (let x = L.innerLeft; x < L.innerRight; x += Math.max(3, s * 0.22)) {
    ctx.moveTo(x, L.meshTop);
    ctx.lineTo(x + Math.max(1.5, s * 0.11), L.drainageTop);
  }
  ctx.stroke();

  // Charcoal chunks.
  for (const bit of decor.charcoal) {
    ctx.fillStyle = rgb(mixRgb([20, 20, 22], [78, 78, 82], bit.tone));
    ctx.save();
    ctx.translate(L.innerLeft + bit.x * s, L.charcoalTop + bit.y * s);
    ctx.rotate(bit.angle);
    ctx.fillRect((-bit.w / 2) * s, (-bit.h / 2) * s, bit.w * s, bit.h * s);
    ctx.restore();
  }

  // Soil grain: perlite (white), bark (rust) and fine dark crumbs.
  for (const speck of decor.specks) {
    const tone: Rgb = speck.tone < 0.25 ? [236, 232, 220] : speck.tone < 0.55 ? [120, 70, 40] : [34, 22, 14];
    ctx.fillStyle = rgb(tone, speck.tone < 0.25 ? 0.85 : 0.6);
    ctx.beginPath();
    ctx.arc(L.innerLeft + speck.x * s, L.surfaceY + speck.y * s, Math.max(0.6, speck.r * s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function paintGlass(ctx: CanvasRenderingContext2D, L: JarLayout): void {
  const s = L.scale;

  // Glass walls: the band between the outer and inner surfaces, seen edge-on.
  ctx.save();
  ctx.beginPath();
  outerPath(ctx, L);
  cavityPath(ctx, L);
  ctx.fillStyle = 'rgba(196,226,218,0.34)';
  ctx.fill('evenodd');
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  outerPath(ctx, L);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(70,110,100,0.35)';
  cavityPath(ctx, L);
  ctx.stroke();
  ctx.restore();

  // Thick base: a brighter refracting edge.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(1, 0.06 * s);
  ctx.beginPath();
  ctx.moveTo(L.innerLeft + L.corner, L.innerBottom + 0.22 * s);
  ctx.lineTo(L.innerRight - L.corner, L.innerBottom + 0.22 * s);
  ctx.stroke();

  // Rim.
  const rim = rimRect(L);
  const lip = rim.h;
  ctx.fillStyle = 'rgba(206,232,226,0.55)';
  ctx.fillRect(rim.x, rim.y, rim.w, rim.h);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(rim.x, rim.y, rim.w, Math.max(1, 0.06 * s));

  // Specular highlights running down the cylinder.
  const highlight = (x0: number, x1: number, alpha: number): void => {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, L.mouthTop + lip, x1 - x0, L.innerBottom - L.corner - L.mouthTop - lip);
  };
  highlight(L.innerLeft + 0.45 * s, L.innerLeft + 1.25 * s, 0.26);
  highlight(L.innerRight - 1.0 * s, L.innerRight - 0.6 * s, 0.14);
}

/** The cork seated in the mouth (sealed). */
function paintCorkSeated(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor): void {
  const s = L.scale;
  // Cork stopper, seated in the mouth and standing proud of the rim.
  const { bottom: corkBottom, halfBottom, halfTop, round } = corkShape(L);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(L.centerX - halfBottom, corkBottom);
  ctx.lineTo(L.centerX - halfTop, L.corkTop + round);
  ctx.quadraticCurveTo(L.centerX - halfTop, L.corkTop, L.centerX - halfTop + round, L.corkTop);
  ctx.lineTo(L.centerX + halfTop - round, L.corkTop);
  ctx.quadraticCurveTo(L.centerX + halfTop, L.corkTop, L.centerX + halfTop, L.corkTop + round);
  ctx.lineTo(L.centerX + halfBottom, corkBottom);
  ctx.closePath();
  const cork = ctx.createLinearGradient(L.centerX - halfTop, 0, L.centerX + halfTop, 0);
  cork.addColorStop(0, rgb(COLOR.corkDark));
  cork.addColorStop(0.35, rgb(mixRgb(COLOR.cork, [230, 200, 150], 0.35)));
  cork.addColorStop(1, rgb(COLOR.corkDark));
  ctx.fillStyle = cork;
  ctx.fill();
  ctx.clip();
  const corkHeight = corkBottom - L.corkTop;
  for (const grain of decor.corkGrain) {
    ctx.fillStyle = grain.dark ? rgb([96, 64, 36], 0.55) : rgb([236, 206, 160], 0.5);
    ctx.beginPath();
    ctx.arc(L.centerX - halfTop + grain.x * 2 * halfTop, L.corkTop + grain.y * corkHeight, Math.max(0.6, grain.r * s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

}

/**
 * The cork lifted off and propped at an angle above the open mouth. Painted
 * with the room's light already applied, like the backdrop.
 */
function paintCorkLifted(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, tint: Rgb): void {
  const s = L.scale;
  const c = corkShape(L);
  const pivotX = L.centerX + c.halfTop;
  const pivotY = c.bottom;
  ctx.save();
  ctx.translate(0, -CORK_LIFT_CM * s);
  ctx.translate(pivotX, pivotY);
  ctx.rotate(CORK_TILT);
  ctx.translate(-pivotX, -pivotY);
  ctx.beginPath();
  ctx.moveTo(L.centerX - c.halfBottom, c.bottom);
  ctx.lineTo(L.centerX - c.halfTop, c.top + c.round);
  ctx.quadraticCurveTo(L.centerX - c.halfTop, c.top, L.centerX - c.halfTop + c.round, c.top);
  ctx.lineTo(L.centerX + c.halfTop - c.round, c.top);
  ctx.quadraticCurveTo(L.centerX + c.halfTop, c.top, L.centerX + c.halfTop, c.top + c.round);
  ctx.lineTo(L.centerX + c.halfBottom, c.bottom);
  ctx.closePath();
  const fill = ctx.createLinearGradient(L.centerX - c.halfTop, 0, L.centerX + c.halfTop, 0);
  fill.addColorStop(0, rgb(lit(COLOR.corkDark, tint)));
  fill.addColorStop(0.35, rgb(lit(mixRgb(COLOR.cork, [230, 200, 150], 0.35), tint)));
  fill.addColorStop(1, rgb(lit(COLOR.corkDark, tint)));
  ctx.fillStyle = fill;
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 0.4 * s;
  ctx.shadowOffsetY = 0.15 * s;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  const height = c.bottom - c.top;
  for (const grain of decor.corkGrain) {
    ctx.fillStyle = grain.dark ? rgb(lit([96, 64, 36], tint), 0.55) : rgb(lit([236, 206, 160], tint), 0.5);
    ctx.beginPath();
    ctx.arc(L.centerX - c.halfTop + grain.x * 2 * c.halfTop, c.top + grain.y * height, Math.max(0.6, grain.r * s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Faint wisps of moist air curling out of the gaps beside the lifted cork. */
function paintOpenNeck(ctx: CanvasRenderingContext2D, L: JarLayout, tint: Rgb): void {
  const s = L.scale;
  ctx.save();
  ctx.strokeStyle = rgb(lit(COLOR.wisp, tint), 0.45);
  ctx.lineWidth = Math.max(1, 0.06 * s);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [x0, out] of [
    [L.innerLeft + 0.5 * s, -1],
    [L.innerLeft + 1.4 * s, -1],
    [L.innerRight - 0.5 * s, 1],
  ] as const) {
    const y0 = L.mouthTop - 0.1 * s;
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(x0 + out * 0.3 * s, y0 - 0.7 * s, x0 + out * 1.1 * s, y0 - 0.5 * s, x0 + out * 1.3 * s, y0 - 1.4 * s);
  }
  ctx.stroke();
  ctx.restore();
}

function makeDropletSprite(size: number): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const c = sprite.getContext('2d');
  if (!c) return sprite;
  const r = size / 2;
  const body = c.createRadialGradient(r * 0.75, r * 0.7, r * 0.1, r, r, r);
  body.addColorStop(0, 'rgba(255,255,255,0.75)');
  body.addColorStop(0.45, 'rgba(226,238,244,0.32)');
  body.addColorStop(0.85, 'rgba(170,196,206,0.38)');
  body.addColorStop(1, 'rgba(120,150,160,0)');
  c.fillStyle = body;
  c.beginPath();
  c.arc(r, r, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.9)';
  c.beginPath();
  c.arc(r * 0.68, r * 0.62, r * 0.16, 0, Math.PI * 2);
  c.fill();
  return sprite;
}

// ─── Environment layers ──────────────────────────────────────────────────────

function paintBackdrop(ctx: CanvasRenderingContext2D, L: JarLayout, view: JarView, tint: Rgb): void {
  const wall = ctx.createLinearGradient(0, 0, 0, L.shelfY);
  wall.addColorStop(0, rgb(lit(COLOR.wallTop, tint)));
  wall.addColorStop(1, rgb(lit(COLOR.wallBottom, tint)));
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, L.width, L.shelfY);

  // Window light pooling on the wall, drifting across it as the sun moves.
  const light = clamp(view.ambient, 0, 1.8);
  if (light > 0.01) {
    const dayProgress = clamp((view.state.dayNightPhase - 0.25) / 0.5, 0, 1);
    const gx = L.width * (0.82 - 0.64 * dayProgress);
    const gy = L.height * 0.12;
    const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(L.width, L.height) * 0.85);
    const sun = lit([255, 246, 222], tint);
    glow.addColorStop(0, rgb(sun, 0.55 * Math.min(1, light)));
    glow.addColorStop(1, rgb(sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, L.width, L.shelfY);
  }

  // Shelf and the jar's contact shadow.
  const shelf = ctx.createLinearGradient(0, L.shelfY, 0, L.height);
  shelf.addColorStop(0, rgb(lit(COLOR.shelfTop, tint)));
  shelf.addColorStop(1, rgb(lit(COLOR.shelfBottom, tint)));
  ctx.fillStyle = shelf;
  ctx.fillRect(0, L.shelfY, L.width, L.height - L.shelfY);
}

/** Crisp details painted at full resolution over the stretched backdrop. */
function paintShelfContact(ctx: CanvasRenderingContext2D, L: JarLayout, tint: Rgb): void {
  ctx.fillStyle = rgb(lit([255, 255, 255], tint), 0.18);
  ctx.fillRect(0, L.shelfY, L.width, 1);

  const rx = (JAR_INNER_DIAMETER_CM / 2 + WALL_CM) * L.scale * 1.25;
  const shadow = ctx.createRadialGradient(L.centerX + 0.8 * L.scale, L.shelfY + 2, 0, L.centerX + 0.8 * L.scale, L.shelfY + 2, rx);
  shadow.addColorStop(0, 'rgba(20,14,8,0.45)');
  shadow.addColorStop(1, 'rgba(20,14,8,0)');
  ctx.save();
  ctx.translate(0, L.shelfY);
  ctx.scale(1, 0.16);
  ctx.translate(0, -L.shelfY);
  ctx.fillStyle = shadow;
  ctx.fillRect(L.centerX - rx * 1.2, L.shelfY - rx, rx * 2.6, rx * 2);
  ctx.restore();
}

function paintCavityAir(ctx: CanvasRenderingContext2D, L: JarLayout): void {
  const air = ctx.createLinearGradient(L.innerLeft, 0, L.innerRight, 0);
  air.addColorStop(0, 'rgba(206,228,220,0.16)');
  air.addColorStop(0.5, 'rgba(230,242,236,0.05)');
  air.addColorStop(1, 'rgba(190,216,206,0.18)');
  ctx.fillStyle = air;
  ctx.fillRect(L.innerLeft, L.mouthTop, L.innerRight - L.innerLeft, L.surfaceY - L.mouthTop);
}

function paintSubstrateBase(ctx: CanvasRenderingContext2D, L: JarLayout, state: TerrariumState): void {
  const width = L.innerRight - L.innerLeft;
  ctx.fillStyle = rgb(COLOR.lecaGap);
  ctx.fillRect(L.innerLeft, L.drainageTop, width, L.innerBottom - L.drainageTop + 1);
  ctx.fillStyle = rgb(COLOR.charcoalBase);
  ctx.fillRect(L.innerLeft, L.charcoalTop, width, L.meshTop - L.charcoalTop);
  // Soil darkens as it wets: 0 mm reads pale and dusty, 45 mm nearly black-brown.
  const wetness = clamp(state.soilWaterMm / (SOIL_WATER_CAPACITY_MM * 0.9), 0, 1) ** 0.8;
  const soil = mixRgb(COLOR.soilDry, COLOR.soilWet, wetness);
  const g = ctx.createLinearGradient(0, L.surfaceY, 0, L.charcoalTop);
  g.addColorStop(0, rgb(mixRgb(soil, [24, 16, 10], 0.18)));
  g.addColorStop(1, rgb(soil));
  ctx.fillStyle = g;
  ctx.fillRect(L.innerLeft, L.surfaceY, width, L.charcoalTop - L.surfaceY);
}

// ─── Water ───────────────────────────────────────────────────────────────────

/** The meniscus climbs the hydrophilic glass this high (cm), falling away over the capillary length. */
const MENISCUS_RISE_CM = 0.28;
const CAPILLARY_LENGTH_CM = 0.27;
/** Ripples travel out as wave packets: amplitude and wavelength (cm), speed (cm per real second), fade (s). */
const RIPPLE_AMPLITUDE_CM = 0.07;
const RIPPLE_WAVENUMBER = (2 * Math.PI) / 0.45;
const RIPPLE_SPEED_CM_S = 2.2;
const RIPPLE_FADE_S = 0.8;
const RIPPLE_PACKET_CM = 0.5;

/** Where the water surface is sampled across the bore (cm): finely at the walls, where the meniscus bends. */
const SURFACE_SAMPLES_CM: readonly number[] = (() => {
  const edge = [0, 0.02, 0.05, 0.1, 0.16, 0.24, 0.34, 0.46, 0.6];
  const xs = new Set<number>(edge);
  for (let x = 0.7; x < JAR_INNER_DIAMETER_CM - 0.65; x += 0.1) xs.add(Math.round(x * 1000) / 1000);
  for (const e of edge) xs.add(JAR_INNER_DIAMETER_CM - e);
  return [...xs].sort((a, b) => a - b);
})();

/** Height of the meniscus above the flat water level at x (cm). */
export function meniscusLiftCm(xCm: number): number {
  return (
    MENISCUS_RISE_CM *
    (Math.exp(-xCm / CAPILLARY_LENGTH_CM) + Math.exp(-(JAR_INNER_DIAMETER_CM - xCm) / CAPILLARY_LENGTH_CM))
  );
}

/** Displacement of the water surface at x by ripples and a faint, slow shimmer (cm). */
export function waveHeightCm(xCm: number, ripples: readonly Ripple[], time: number): number {
  let y = 0.006 * Math.sin(xCm * 4.7 + time * 1.6) + 0.004 * Math.sin(xCm * 11.3 - time * 2.4);
  for (const ripple of ripples) {
    const d = Math.abs(xCm - ripple.x) - ripple.age * RIPPLE_SPEED_CM_S;
    if (d > 3 * RIPPLE_PACKET_CM || d < -3 * RIPPLE_PACKET_CM) continue;
    y +=
      ripple.strength *
      RIPPLE_AMPLITUDE_CM *
      Math.exp(-ripple.age / RIPPLE_FADE_S) *
      Math.cos(RIPPLE_WAVENUMBER * d) *
      Math.exp(-((d / RIPPLE_PACKET_CM) ** 2));
  }
  return y;
}

/**
 * Water filling the drained pores below the table: wet media read darker and
 * cooler; the free water itself shows blue in the large voids between the
 * clay balls and charcoal, and as a faint sheen in the fine soil.
 */
function paintSaturation(ctx: CanvasRenderingContext2D, L: JarLayout, water: Hydrology): void {
  if (water.tableCm <= 0) return;
  const s = L.scale;
  const width = L.innerRight - L.innerLeft;
  const table = Math.max(L.surfaceY, L.innerBottom - water.tableCm * s);
  const coarseTop = Math.max(table, L.charcoalTop);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  if (table < L.charcoalTop) {
    // Waterlogged soil: darker and a little cooler, every pore full.
    ctx.fillStyle = 'rgb(168,166,178)';
    ctx.fillRect(L.innerLeft, table, width, L.charcoalTop - table);
  }
  ctx.fillStyle = 'rgb(196,204,216)';
  ctx.fillRect(L.innerLeft, coarseTop, width, L.innerBottom - coarseTop + 1);
  ctx.restore();
  // Between the clay balls and the charcoal the water itself shows.
  ctx.fillStyle = rgb(COLOR.water, 0.3);
  ctx.fillRect(L.innerLeft, coarseTop, width, L.innerBottom - coarseTop + 1);
  if (table < L.charcoalTop) {
    ctx.fillStyle = rgb(COLOR.water, 0.1);
    ctx.fillRect(L.innerLeft, table, width, L.charcoalTop - table);
  }
  if (water.standingCm === 0) {
    // The table's top catches the light through the glass.
    ctx.fillStyle = 'rgba(214,238,250,0.55)';
    ctx.fillRect(L.innerLeft, table, width, Math.max(1, 0.04 * s));
  }
}

/** Water standing over the soil: translucent, bluer with depth, its top curving up the glass. */
function paintStandingWater(ctx: CanvasRenderingContext2D, L: JarLayout, water: Hydrology): void {
  if (water.standingCm <= 0) return;
  const s = L.scale;
  const level = L.surfaceY - water.standingCm * s;
  ctx.beginPath();
  ctx.moveTo(L.innerLeft, L.surfaceY + 1);
  for (const xCm of SURFACE_SAMPLES_CM) ctx.lineTo(L.innerLeft + xCm * s, level - meniscusLiftCm(xCm) * s);
  ctx.lineTo(L.innerRight, L.surfaceY + 1);
  ctx.closePath();
  const body = ctx.createLinearGradient(0, level, 0, L.surfaceY);
  body.addColorStop(0, 'rgba(130,190,226,0.22)');
  body.addColorStop(1, 'rgba(40,98,146,0.42)');
  ctx.fillStyle = body;
  ctx.fill();
}

/**
 * The surface seen edge-on, redrawn every frame: a bright line with a darker
 * underside, carrying the meniscus, the ripples and a few drifting glints.
 */
function paintWaterSurface(
  ctx: CanvasRenderingContext2D,
  L: JarLayout,
  h: Habitat,
  ripples: readonly Ripple[],
  time: number,
  p: FaunaPalette,
): void {
  if (!h.flooded) return;
  const s = L.scale;
  const level = L.surfaceY - h.waterLevel * s;
  const line = Math.max(1, 0.035 * s);
  const ys = SURFACE_SAMPLES_CM.map((xCm) => level - (meniscusLiftCm(xCm) + waveHeightCm(xCm, ripples, time)) * s);
  const trace = (dy: number): void => {
    ctx.beginPath();
    SURFACE_SAMPLES_CM.forEach((xCm, i) => {
      const x = L.innerLeft + xCm * s;
      if (i === 0) ctx.moveTo(x, ys[i]! + dy);
      else ctx.lineTo(x, ys[i]! + dy);
    });
  };
  ctx.save();
  ctx.lineJoin = 'round';
  trace(line * 1.2);
  ctx.strokeStyle = rgb(p.waterShade, 0.4);
  ctx.lineWidth = line;
  ctx.stroke();
  trace(0);
  ctx.strokeStyle = rgb(p.waterLine, 0.85);
  ctx.lineWidth = line;
  ctx.stroke();
  // Glints sliding slowly along the surface.
  ctx.strokeStyle = rgb(p.waterLine, 0.95);
  ctx.lineWidth = line * 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const xCm = 0.8 + ((k * 3.1 + time * 0.12) % (JAR_INNER_DIAMETER_CM - 1.6));
    const y = level - (meniscusLiftCm(xCm) + waveHeightCm(xCm, ripples, time)) * s;
    ctx.moveTo(L.innerLeft + xCm * s, y);
    ctx.lineTo(L.innerLeft + (xCm + 0.35) * s, y);
  }
  ctx.stroke();
  ctx.restore();
}

function paintLitter(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, state: TerrariumState): void {
  const s = L.scale;
  const amount = clamp(state.detritusGrams / BASELINE_DETRITUS_G, 0, 3);
  const band = litterThicknessCm(state.detritusGrams) * s;
  const visible = amount * 0.55;
  if (amount > 0) {
    ctx.fillStyle = rgb(COLOR.litterBed);
    ctx.fillRect(L.innerLeft, L.surfaceY - band * 0.85, L.innerRight - L.innerLeft, band * 0.85 + 1);
  }
  for (let tone = 0; tone < COLOR.litter.length; tone++) {
    ctx.fillStyle = rgb(COLOR.litter[tone]!);
    ctx.beginPath();
    for (const leaf of decor.litter) {
      if (leaf.tone !== tone || leaf.threshold > visible) continue;
      const x = L.innerLeft + leaf.x * s;
      const y = L.surfaceY - leaf.depth * band;
      const rx = (leaf.w * s) / 2;
      ctx.moveTo(x + rx * Math.cos(leaf.angle), y + rx * Math.sin(leaf.angle));
      ctx.ellipse(x, y, rx, Math.max(0.6, (leaf.h * s) / 2), leaf.angle, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function paintMoss(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, state: TerrariumState): void {
  const s = L.scale;
  const vigor = clamp(state.mossBiomassGrams / BASELINE_MOSS_FRESH_G, 0, 3);
  const coverage = mossCoverage(state.mossBiomassGrams);
  if (coverage <= 0.005) return;
  const height = mossHeightCm(state.mossBiomassGrams) * s;
  const base = L.surfaceY - litterThicknessCm(state.detritusGrams) * s * 0.55;

  // Desiccation browns the moss; anoxia leaves it dull and grey-green.
  const dryness = 1 - mossTurgor(state.soilWaterMm);
  const pick = (key: 'base' | 'mid' | 'tip'): Rgb => {
    let c = mixRgb(COLOR.mossFresh[key], COLOR.mossDry[key], dryness);
    if (state.healthStatus === 'lethal_anoxia') c = mixRgb(c, [110, 112, 100], 0.35);
    return c;
  };
  const baseColor = pick('base');
  const midColor = pick('mid');
  const tipColor = pick('tip');

  const visible = decor.cushions.filter((cushion) => cushion.threshold <= coverage);
  // The cubic dome below peaks at 0.94 of its height; the shared profile matches it.
  const profile = cushionProfile;

  // 1. The mat: overlapping cushions.
  const mat = ctx.createLinearGradient(0, base, 0, base - height);
  mat.addColorStop(0, rgb(baseColor));
  mat.addColorStop(1, rgb(midColor));
  ctx.fillStyle = mat;
  ctx.beginPath();
  for (const cushion of visible) {
    const x0 = L.innerLeft + cushion.x0 * s;
    const x1 = L.innerLeft + cushion.x1 * s;
    const h = height * cushion.lift;
    const inset = (x1 - x0) * 0.05;
    ctx.moveTo(x0, base + 1);
    ctx.bezierCurveTo(x0 + inset, base - h * 1.25, x1 - inset, base - h * 1.25, x1, base + 1);
    ctx.closePath();
  }
  ctx.fill();

  // 2. Leaflets: darker deep in the mat, catching light near the top.
  const tiers: Rgb[] = [mixRgb(baseColor, midColor, 0.55), mixRgb(midColor, tipColor, 0.35), mixRgb(midColor, tipColor, 0.75)];
  for (let tier = 0; tier < tiers.length; tier++) {
    ctx.fillStyle = rgb(tiers[tier]!);
    ctx.beginPath();
    for (const cushion of visible) {
      const x0 = L.innerLeft + cushion.x0 * s;
      const span = (cushion.x1 - cushion.x0) * s;
      const h = height * cushion.lift;
      for (const leaf of cushion.leaves) {
        if (leaf.tier !== tier) continue;
        const x = x0 + leaf.u * span;
        const y = base - leaf.v * h * profile(leaf.u);
        const rx = Math.max(0.8, leaf.size * s * 0.5);
        const ry = Math.max(0.5, leaf.size * s * 0.2);
        ctx.moveTo(x + rx * Math.cos(leaf.angle), y + rx * Math.sin(leaf.angle));
        ctx.ellipse(x, y, rx, ry, leaf.angle, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }

  // 3. Shoot tips fringing the top edge.
  ctx.strokeStyle = rgb(tipColor);
  ctx.lineWidth = Math.max(0.6, 0.04 * s);
  ctx.lineCap = 'round';
  ctx.beginPath();
  const reach = 0.7 + 0.3 * Math.sqrt(Math.min(vigor, 2));
  for (const cushion of visible) {
    const x0 = L.innerLeft + cushion.x0 * s;
    const span = (cushion.x1 - cushion.x0) * s;
    const h = height * cushion.lift;
    for (const tip of cushion.fringe) {
      const x = x0 + tip.u * span;
      const y = base - h * profile(tip.u) + 0.04 * s;
      const length = tip.length * s * reach;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + tip.lean * length * 0.2, y - length * 0.7, x + tip.lean * length * 0.6, y - length);
    }
  }
  ctx.stroke();

  // 4. Spore capsules, only on a hydrated, thriving carpet.
  if (dryness < 0.35 && vigor > 0.6 && state.healthStatus !== 'lethal_anoxia') {
    ctx.strokeStyle = rgb(COLOR.seta);
    ctx.lineWidth = Math.max(0.6, 0.03 * s);
    ctx.beginPath();
    const tops: Array<[number, number, number]> = [];
    for (const sporophyte of decor.sporophytes) {
      const x = L.innerLeft + sporophyte.x * s;
      const y0 = base - height * 0.7;
      const x1 = x + sporophyte.lean * s;
      const y1 = y0 - sporophyte.height * s * Math.min(1, vigor);
      ctx.moveTo(x, y0);
      ctx.quadraticCurveTo(x, (y0 + y1) / 2, x1, y1);
      tops.push([x1, y1, sporophyte.lean]);
    }
    ctx.stroke();
    ctx.fillStyle = rgb(COLOR.capsule);
    ctx.beginPath();
    for (const [x, y, lean] of tops) {
      const rx = Math.max(1.2, 0.09 * s);
      const angle = Math.PI / 2 + lean * 1.6 + 0.5;
      ctx.moveTo(x + rx * Math.cos(angle), y + rx * Math.sin(angle));
      ctx.ellipse(x, y, rx, rx * 0.45, angle, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

/** In the moss jar the dew reaches down to just over the moss (cm above the soil). */
export const CLASSIC_DEW_FLOOR_CM = 1.6;

/** How a kind of jar's dew is drawn. */
export interface DewStyle {
  /** The lowest it reaches on the glass, over the surface (cm). */
  readonly floorCm: number;
  /** Drops drawn at this share of the moss jar's size… */
  readonly dropScale: number;
  /** …and the glass fully misted at this much dew (mL). */
  readonly fullMl: number;
  /** The colour of the fine fog under the drops. */
  readonly haze: Rgb;
}

const CLASSIC_DEW: DewStyle = Object.freeze({ floorCm: CLASSIC_DEW_FLOOR_CM, dropScale: 1, fullMl: 0.6, haze: [236, 242, 246] as Rgb });
const DESERT_DEW: DewStyle = Object.freeze({ ...CLASSIC_DEW, floorCm: DESERT_DEW_FLOOR_CM });
/** On the cold alpine glass the dew is finer, so a little of it mists more of the glass, with a cooler sheen. */
const ALPINE_DEW: DewStyle = Object.freeze({
  floorCm: ALPINE_DEW_FLOOR_CM,
  dropScale: ALPINE_DEW_DROP_SCALE,
  fullMl: ALPINE_DEW_FULL_ML,
  haze: ALPINE_COLOR.dewHaze,
});

/** The dew style of a kind of jar. Pure. */
export function dewStyleFor(jar: JarType): DewStyle {
  return jar.plant.kind === 'succulent' ? DESERT_DEW : jar.plant.kind === 'cushion' ? ALPINE_DEW : CLASSIC_DEW;
}

/**
 * The lowest the dew reaches on the glass: just over the moss (or, in the
 * desert jar, the gravel), or the water line in a flood (canvas px). Pure.
 */
export function dewFloorY(L: JarLayout, standingCm: number, floorCm = CLASSIC_DEW_FLOOR_CM): number {
  return Math.min(L.surfaceY - floorCm * L.scale, L.surfaceY - (standingCm + MENISCUS_RISE_CM) * L.scale);
}

function dewFloor(L: JarLayout, water: Hydrology, floorCm: number): number {
  return dewFloorY(L, water.standingCm, floorCm);
}

function paintDew(
  ctx: CanvasRenderingContext2D,
  L: JarLayout,
  decor: Decor,
  dewMl: number,
  sprite: HTMLCanvasElement,
  water: Hydrology,
  style: DewStyle = CLASSIC_DEW,
): void {
  const s = L.scale;
  const amount = dewCoverage(dewMl, style.fullMl);
  if (amount <= 0.002) return;
  const mossTop = dewFloor(L, water, style.floorCm);

  // Fine fog first, then discrete droplets.
  const fog = smooth(0, 0.55, amount);
  const haze = ctx.createLinearGradient(0, L.innerTop, 0, mossTop);
  haze.addColorStop(0, rgb(style.haze, 0.06 + 0.36 * fog));
  haze.addColorStop(1, rgb(style.haze, 0.03 + 0.14 * fog));
  ctx.fillStyle = haze;
  ctx.fillRect(L.innerLeft, L.innerTop, L.innerRight - L.innerLeft, mossTop - L.innerTop);

  const grow = (0.6 + 0.7 * amount) * style.dropScale;
  for (const drop of decor.droplets) {
    if (drop.threshold > amount * 1.05) break; // sorted by threshold
    const r = Math.max(0.8, drop.r * s * grow);
    const y = L.innerTop + drop.y * s;
    if (y + r > mossTop) continue; // below the water line the glass is simply wet
    ctx.drawImage(sprite, L.innerLeft + drop.x * s - r, y - r, 2 * r, 2 * r);
  }

  // Above the beading threshold, drops coalesce and run, leaving clear tracks.
  const running = clamp((dewMl - CONDENSATE_BEADING_ML * 0.9) / (CONDENSATE_MAX_ML - CONDENSATE_BEADING_ML), 0, 1);
  const tracks = Math.round(running * decor.drips.length);
  for (let i = 0; i < tracks; i++) {
    const drip = decor.drips[i]!;
    const x = L.innerLeft + drip.x * s;
    const y0 = L.innerTop + drip.y * s;
    const y1 = Math.min(mossTop, y0 + drip.length * s * (0.5 + 0.5 * running));
    ctx.strokeStyle = 'rgba(244,250,252,0.22)';
    ctx.lineWidth = Math.max(1, 0.1 * s);
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + 0.04 * s, y1);
    ctx.stroke();
    const r = Math.max(1.2, 0.16 * s);
    ctx.drawImage(sprite, x - r, y1 - r * 1.2, 2 * r, 2.3 * r);
  }
}

/** Share of the glass carrying dew: in the moss jar a typical pre-dawn film (~0.6 mL) covers it. */
function dewCoverage(dewMl: number, fullMl = CLASSIC_DEW.fullMl): number {
  return clamp(dewMl / fullMl, 0, 1);
}

/**
 * At night the multiply tint swallows the dew, so add back faint glints and
 * haze — a dark room's last light catching the droplets.
 */
function paintNightDew(
  ctx: CanvasRenderingContext2D,
  L: JarLayout,
  decor: Decor,
  dewMl: number,
  night: number,
  water: Hydrology,
  style: DewStyle = CLASSIC_DEW,
): void {
  const amount = dewCoverage(dewMl, style.fullMl);
  if (amount <= 0.002 || night <= 0.02) return;
  const s = L.scale;
  const mossTop = dewFloor(L, water, style.floorCm);
  ctx.save();
  cavityPath(ctx, L);
  ctx.clip();
  ctx.globalCompositeOperation = 'screen';
  const fog = smooth(0, 0.55, amount);
  ctx.fillStyle = `rgba(120,140,190,${(0.16 * fog * night).toFixed(3)})`;
  ctx.fillRect(L.innerLeft, L.innerTop, L.innerRight - L.innerLeft, mossTop - L.innerTop);
  ctx.fillStyle = `rgba(190,210,250,${(0.55 * night).toFixed(3)})`;
  ctx.beginPath();
  const grow = (0.6 + 0.7 * amount) * style.dropScale;
  for (const drop of decor.droplets) {
    if (drop.threshold > amount * 1.05) break;
    const r = Math.max(0.6, drop.r * s * grow * 0.28);
    const x = L.innerLeft + drop.x * s - drop.r * s * grow * 0.3;
    const y = L.innerTop + drop.y * s - drop.r * s * grow * 0.35;
    if (y > mossTop) continue;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

/** Light the jar by multiplying it with the colour of the ambient light. */
function paintAmbientTint(ctx: CanvasRenderingContext2D, L: JarLayout, tint: Rgb, night: number, sealed: boolean): void {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = rgb(tint);
  jarSilhouette(ctx, L, sealed);
  ctx.fill('nonzero');
  ctx.restore();

  // Keep the glass legible at night with a faint cool rim light.
  if (night > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = `rgba(120,150,200,${(0.35 * night).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    outerPath(ctx, L);
    ctx.stroke();
    ctx.restore();
  }
}

function paintLabels(ctx: CanvasRenderingContext2D, L: JarLayout, view: JarView, water: Hydrology, jar: JarType = CLASSIC_JAR): void {
  const s = L.scale;
  const light = clamp(view.ambient, 0, 1);
  const onLight = smooth(0, 0.42, light) > 0.5;
  const ink = onLight ? 'rgba(22,34,28,0.86)' : 'rgba(232,240,236,0.9)';
  const faint = onLight ? 'rgba(22,34,28,0.6)' : 'rgba(232,240,236,0.66)';
  const leader = onLight ? 'rgba(22,34,28,0.35)' : 'rgba(232,240,236,0.4)';
  const desert = jar.plant.kind === 'succulent';
  const plantTopCm = jar.plant.kind === 'moss' ? mossHeightCm(view.state.mossBiomassGrams) : habitatFor(view.state).canopyTop;
  const mossTop = L.surfaceY - plantTopCm * s;

  const items: Array<{ y: number; title: string; sub: string }> = [
    view.sealed
      ? { y: (L.corkTop + L.mouthTop) / 2, title: 'Cork seal', sub: 'airtight' }
      : { y: L.mouthTop + 0.2 * s, title: 'Open neck', sub: 'trading air with the room' },
    { y: L.innerTop + 2.6 * s, title: 'Dew film', sub: `${view.state.condensedWaterMl.toFixed(2)} mL` },
    {
      y: (L.innerTop + mossTop) / 2 + 3 * s,
      title: 'Headspace',
      sub: desert && isTooHumid(jar, view.state.relativeHumidity)
        ? `${Math.round(view.state.relativeHumidity)} % humid: too humid`
        : `${view.state.headspaceMl >= 1499.5 ? '1.5' : (view.state.headspaceMl / 1000).toFixed(2)} L of air`,
    },
  ];
  if (desert) {
    items.push(...desertLabelItems(L, jar, view.state));
  } else if (jar.plant.kind === 'cushion') {
    items.push(...alpineLabelItems(L, jar, view.state));
  } else {
    items.push(
      { y: mossTop + 0.35 * s, title: 'Moss carpet', sub: `${view.state.mossBiomassGrams.toFixed(2)} g` },
      { y: L.surfaceY - 0.1 * s, title: 'Leaf litter', sub: `${view.state.detritusGrams.toFixed(2)} g` },
      { y: (L.surfaceY + L.charcoalTop) / 2, title: 'Soil', sub: 'coir and peat' },
      { y: (L.charcoalTop + L.meshTop) / 2, title: 'Charcoal', sub: 'over mesh' },
      { y: (L.drainageTop + L.innerBottom) / 2, title: 'Clay-ball drainage', sub: 'LECA' },
    );
  }
  if (water.standingCm > 0) {
    items.push({
      y: L.surfaceY - water.standingCm * s + 0.25 * s,
      title: 'Standing water',
      sub: `${water.standingCm.toFixed(1)} cm deep · ${Math.round(water.standingMl)} mL`,
    });
  } else if (water.tableCm > 0.05) {
    items.push({
      y: L.innerBottom - water.tableCm * s,
      title: 'Water table',
      sub: `${(jar.substrateDepthCm - water.tableCm).toFixed(1)} cm below the surface`,
    });
  }
  items.sort((a, b) => a.y - b.y);

  // Stack labels downwards without overlap, then pull them back above the floating controls.
  const gap = 30;
  const floor = L.height - L.insets.bottom - 16;
  const placed = items.map((item) => ({ ...item, labelY: item.y }));
  for (let i = 1; i < placed.length; i++) {
    placed[i]!.labelY = Math.max(placed[i]!.labelY, placed[i - 1]!.labelY + gap);
  }
  if (placed[placed.length - 1]!.labelY > floor) {
    for (let i = placed.length - 1; i >= 0; i--) {
      const limit = i === placed.length - 1 ? floor : placed[i + 1]!.labelY - gap;
      placed[i]!.labelY = Math.min(placed[i]!.labelY, limit);
    }
  }

  const anchorX = L.innerRight - 0.35 * s;
  const textX = L.innerRight + L.wall + 34;
  ctx.save();
  ctx.textBaseline = 'middle';
  for (const item of placed) {
    ctx.strokeStyle = leader;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(anchorX, item.y);
    ctx.lineTo(L.innerRight + L.wall + 12, item.y);
    ctx.lineTo(textX - 6, item.labelY);
    ctx.stroke();
    ctx.fillStyle = leader;
    ctx.beginPath();
    ctx.arc(anchorX, item.y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(item.title, textX, item.labelY - 7);
    ctx.fillStyle = faint;
    ctx.font = '11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(item.sub, textX, item.labelY + 8);
  }
  ctx.restore();
}

// ─── Fauna ───────────────────────────────────────────────────────────────────

interface CreaturePalette {
  readonly body: Rgb;
  readonly bodyLight: Rgb;
  readonly shade: Rgb;
  readonly springtail: Rgb;
  readonly springtailHead: Rgb;
  readonly dead: Rgb;
  readonly deadShade: Rgb;
}

interface FaunaPalette extends CreaturePalette {
  /** The same animals seen through water. */
  readonly submerged: CreaturePalette;
  readonly waterLine: Rgb;
  readonly waterShade: Rgb;
}

/** Fauna are drawn over the lit scene, so their colours are lit by the same tint. */
function faunaPalette(tint: Rgb, jar: JarType): FaunaPalette {
  const desert = jar.plant.kind === 'succulent';
  const isopod = desert ? DESERT_COLOR.isopod : COLOR.isopod;
  const springtail = jar.plant.kind === 'cushion' ? ALPINE_COLOR.springtail : COLOR.springtail;
  const creatures: CreaturePalette = {
    body: lit(isopod, tint),
    bodyLight: lit(mixRgb(isopod, desert ? [232, 222, 204] : [226, 228, 232], 0.4), tint),
    shade: lit(desert ? DESERT_COLOR.isopodShade : COLOR.isopodShade, tint),
    springtail: lit(springtail, tint),
    springtailHead: lit(mixRgb(springtail, [60, 60, 60], 0.55), tint),
    dead: lit(COLOR.dead, tint),
    deadShade: lit(mixRgb(COLOR.dead, [80, 80, 80], 0.5), tint),
  };
  const deep = lit(COLOR.waterDeep, tint);
  const under = (c: Rgb): Rgb => mixRgb(c, deep, 0.45);
  return {
    ...creatures,
    submerged: {
      body: under(creatures.body),
      bodyLight: under(creatures.bodyLight),
      shade: under(creatures.shade),
      springtail: under(creatures.springtail),
      springtailHead: under(creatures.springtailHead),
      dead: under(creatures.dead),
      deadShade: under(creatures.deadShade),
    },
    waterLine: lit(COLOR.waterLine, tint),
    waterShade: lit(COLOR.waterShade, tint),
  };
}

/** Screen rectangle holding every animal and the water surface this frame (with room for legs, antennae, hops, ripples). */
function faunaBounds(L: JarLayout, habitat: Habitat, world: FaunaWorld, water: Hydrology): Rect | null {
  const flooded = water.standingCm > 0;
  if (world.isopods.length === 0 && world.springtails.length === 0 && !flooded) return null;
  const s = L.scale;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const iso of world.isopods) {
    if (iso.wall !== 0) {
      const wx = iso.wall < 0 ? 0 : habitat.width;
      x0 = Math.min(x0, wx - ISOPOD_HEIGHT_CM - 0.8);
      x1 = Math.max(x1, wx + ISOPOD_HEIGHT_CM + 0.8);
      y0 = Math.min(y0, iso.y - ISOPOD_LENGTH_CM / 2 - 0.7);
      y1 = Math.max(y1, iso.y + ISOPOD_LENGTH_CM / 2 + 0.7);
    } else {
      x0 = Math.min(x0, iso.x - ISOPOD_LENGTH_CM);
      x1 = Math.max(x1, iso.x + ISOPOD_LENGTH_CM);
      y0 = Math.min(y0, iso.y - 0.3);
      y1 = Math.max(y1, iso.y + ISOPOD_HEIGHT_CM + 0.7);
    }
  }
  for (const st of world.springtails) {
    x0 = Math.min(x0, st.x - 0.6);
    x1 = Math.max(x1, st.x + 0.6);
    y0 = Math.min(y0, st.y - 0.6);
    y1 = Math.max(y1, st.y + 0.6);
  }
  if (flooded) {
    x0 = Math.min(x0, 0);
    x1 = Math.max(x1, habitat.width);
    y0 = Math.min(y0, habitat.waterLevel - 0.25);
    y1 = Math.max(y1, habitat.waterLevel + 2 * MENISCUS_RISE_CM + 0.25);
  }
  const left = L.innerLeft + x0 * s;
  const right = L.innerLeft + x1 * s;
  const top = L.surfaceY - y1 * s;
  const bottom = L.surfaceY - y0 * s;
  return { x: Math.floor(left) - 2, y: Math.floor(top) - 2, w: Math.ceil(right - left) + 4, h: Math.ceil(bottom - top) + 4 };
}

function paintFauna(ctx: CanvasRenderingContext2D, L: JarLayout, habitat: Habitat, fauna: FaunaView, palette: FaunaPalette): void {
  const s = L.scale;
  const { world, health } = fauna;
  const time = fauna.time ?? 0;
  const dead = health === 'lethal_anoxia';
  const below = (iso: Isopod): boolean =>
    iso.mode === 'drowned' ? habitat.waterLevel > iso.y + ISOPOD_HEIGHT_CM / 2 : isopodUnderwater(iso, habitat);

  // Inside the soil, then under the water, then the surface, then everything in the air.
  for (const st of world.springtails) {
    if (st.zone !== 'soil') continue;
    drawSpringtail(ctx, L.innerLeft + st.x * s, L.surfaceY - st.y * s, s, -st.angle, health, 0.75, palette);
  }
  const draw = (iso: Isopod, p: CreaturePalette): void => {
    if (habitat.shelter && inBurrow(iso)) {
      ctx.save();
      burrowClip(ctx, L, habitat.shelter);
      ctx.clip();
      drawPillBug(ctx, L, iso, dead, p);
      ctx.restore();
      return;
    }
    drawPillBug(ctx, L, iso, dead, p);
  };
  for (const iso of world.isopods) if (below(iso)) draw(iso, palette.submerged);
  paintWaterSurface(ctx, L, habitat, world.ripples, time, palette);
  for (const st of world.springtails) {
    if (st.zone === 'soil') continue;
    const mark = springtailMark(L, habitat, st, world.ripples, time);
    drawSpringtail(ctx, mark.x, mark.y, s, -st.angle, health, 1, palette);
  }
  for (const iso of world.isopods) if (!below(iso)) draw(iso, palette);
}

/** The burrow and the open air over its mouth, up to the stone: where a woodlouse going in or out can be seen. */
function burrowClip(ctx: CanvasRenderingContext2D, L: JarLayout, shelter: HabitatShelter): void {
  burrowPath(ctx, L, shelter);
  const s = L.scale;
  const left = L.innerLeft;
  const right = L.innerLeft + shelter.stoneX0 * s;
  const bottom = L.surfaceY - 0.02 * s;
  // Wound the same way as the burrow, so the two add up under the nonzero rule.
  ctx.moveTo(left, L.mouthTop);
  ctx.lineTo(left, bottom);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right, L.mouthTop);
  ctx.closePath();
}

/** Where an animal is drawn (canvas px), and half the width and height of its drawn body. */
export interface Mark {
  readonly x: number;
  readonly y: number;
  readonly halfW: number;
  readonly halfH: number;
}

/** The centre of a pill bug's body as drawPillBug draws it: walking, rolled into a ball, on its back or on the glass. Pure. */
export function isopodMark(L: JarLayout, iso: Isopod): Mark {
  const s = L.scale;
  const rolled = iso.mode !== 'drowned' && iso.curl >= 0.5;
  // The body (or the ball) rises from its feet; on the glass, "up" points into the jar.
  const lift = rolled ? 0.4 * s * (0.8 + 0.2 * iso.curl) : (ISOPOD_HEIGHT_CM * s) / 2;
  const along = rolled ? lift : (ISOPOD_LENGTH_CM * s) / 2;
  const y = L.surfaceY - iso.y * s;
  if (iso.wall < 0) return { x: L.innerLeft + lift, y, halfW: lift, halfH: along };
  if (iso.wall > 0) return { x: L.innerRight - lift, y, halfW: lift, halfH: along };
  return { x: L.innerLeft + iso.x * s, y: y - lift, halfW: along, halfH: lift };
}

/** Where drawSpringtail puts a springtail: rafters ride the surface film, bobbing with its ripples. Pure. */
export function springtailMark(L: JarLayout, habitat: Habitat, st: Springtail, ripples: readonly Ripple[], time: number): Mark {
  const s = L.scale;
  const half = SPRINGTAIL_LENGTH_CM * s; // drawn at twice life size
  const girth = SPRINGTAIL_LENGTH_CM * 2 * s * 0.32;
  const y =
    st.zone === 'water' && !st.hop
      ? L.surfaceY - habitat.waterLevel * s - (meniscusLiftCm(st.x) + waveHeightCm(st.x, ripples, time)) * s - girth * 0.45
      : L.surfaceY - st.y * s;
  return { x: L.innerLeft + st.x * s, y, halfW: half, halfH: half };
}

function drawPillBug(ctx: CanvasRenderingContext2D, L: JarLayout, iso: Isopod, dead: boolean, p: CreaturePalette): void {
  const s = L.scale;
  const moving = iso.mode === 'walking' || iso.mode === 'fleeing' || iso.mode === 'climbing' || iso.mode === 'descending';
  if (iso.wall !== 0) {
    // Gripping the glass, belly to the wall.
    const x = iso.wall < 0 ? L.innerLeft : L.innerRight;
    drawIsopod(ctx, x, L.surfaceY - iso.y * s, s, iso.facing, iso.curl, false, iso.gait, moving, p, iso.wall < 0 ? 'wall-left' : 'wall-right');
    return;
  }
  const drowned = iso.mode === 'drowned';
  drawIsopod(ctx, L.innerLeft + iso.x * s, L.surfaceY - iso.y * s, s, iso.facing, drowned ? 0 : iso.curl, dead || drowned, iso.gait, moving, p, 'ground');
}

type IsopodPose = 'ground' | 'wall-left' | 'wall-right';

function drawIsopod(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  s: number,
  facing: 1 | -1,
  curl: number,
  dead: boolean,
  gait: number,
  walking: boolean,
  p: CreaturePalette,
  pose: IsopodPose = 'ground',
): void {
  const len = ISOPOD_LENGTH_CM * s;
  const tall = ISOPOD_HEIGHT_CM * s;
  const line = Math.max(0.6, 0.035 * s);
  ctx.save();
  ctx.translate(x, ground);
  // On the glass the body stands up its wall: legs against the glass, head up (facing +1) or down.
  if (pose === 'wall-left') {
    ctx.rotate(Math.PI / 2);
    ctx.scale(facing === 1 ? -1 : 1, 1);
  } else if (pose === 'wall-right') {
    ctx.rotate(-Math.PI / 2);
    ctx.scale(facing === 1 ? 1 : -1, 1);
  } else {
    ctx.scale(facing, 1);
  }

  if (dead) {
    // On its back: pale underside up, legs in the air.
    ctx.translate(0, -tall);
    ctx.scale(1, -1);
    drawIsopodBody(ctx, len, tall, line, s, p.dead, p.deadShade, p.deadShade, 0, false);
    ctx.restore();
    return;
  }

  if (curl < 0.999) {
    // Unrolling: the body lengthens back out from the sphere.
    ctx.save();
    ctx.globalAlpha = 1 - curl;
    ctx.scale(1 - 0.45 * curl, 1);
    drawIsopodBody(ctx, len, tall, line, s, p.bodyLight, p.body, p.shade, gait, walking);
    ctx.restore();
  }
  if (curl > 0.001) {
    // Conglobated: a closed, armoured sphere.
    const r = 0.4 * s * (0.8 + 0.2 * curl);
    ctx.save();
    ctx.globalAlpha = curl;
    const g = ctx.createRadialGradient(-r * 0.3, -r * 1.35, r * 0.1, 0, -r, r);
    g.addColorStop(0, rgb(p.bodyLight));
    g.addColorStop(1, rgb(p.shade));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -r, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgb(p.shade, 0.9);
    ctx.lineWidth = line;
    ctx.beginPath();
    for (let i = 1; i <= 4; i++) {
      const ring = r * (i / 4.6);
      const start = -Math.PI * 0.95;
      ctx.moveTo(ring * Math.cos(start), -r + ring * Math.sin(start));
      ctx.arc(0, -r, ring, start, -Math.PI * 0.05);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Legs, segmented dome, head, antennae and uropods, facing +x with the ground at y = 0. */
function drawIsopodBody(
  ctx: CanvasRenderingContext2D,
  len: number,
  tall: number,
  line: number,
  s: number,
  light: Rgb,
  body: Rgb,
  shade: Rgb,
  gait: number,
  walking: boolean,
): void {
  // Legs, rippling front to back while it walks.
  ctx.strokeStyle = rgb(shade);
  ctx.lineWidth = line;
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const lx = -len / 2 + len * (0.2 + i * 0.1);
    const swing = walking ? Math.sin(gait * 16 + i * 1.7) * 0.05 * s : 0;
    ctx.moveTo(lx, -0.04 * s);
    ctx.lineTo(lx + 0.07 * s + swing, 0.05 * s);
  }
  ctx.stroke();

  const g = ctx.createLinearGradient(0, -tall, 0, 0);
  g.addColorStop(0, rgb(light));
  g.addColorStop(0.5, rgb(body));
  g.addColorStop(1, rgb(shade));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, tall, 0, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rgb(shade, 0.85);
  ctx.beginPath();
  for (let i = 1; i <= 7; i++) {
    const sx = -len / 2 + (len * i) / 8.2;
    const k = sx / (len / 2);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx + 0.04 * s, -tall * Math.sqrt(Math.max(0, 1 - k * k)) * 0.98);
  }
  ctx.stroke();

  ctx.fillStyle = rgb(shade);
  ctx.beginPath();
  ctx.ellipse(len / 2 - 0.02 * s, -0.09 * s, 0.13 * s, 0.1 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const twitch = walking ? Math.sin(gait * 7) * 0.05 * s : 0;
  ctx.strokeStyle = rgb(shade);
  ctx.lineWidth = line;
  ctx.beginPath();
  ctx.moveTo(len / 2 + 0.06 * s, -0.12 * s);
  ctx.quadraticCurveTo(len / 2 + 0.35 * s, -0.42 * s + twitch, len / 2 + 0.55 * s, -0.12 * s + twitch);
  ctx.moveTo(len / 2 + 0.04 * s, -0.08 * s);
  ctx.quadraticCurveTo(len / 2 + 0.3 * s, -0.25 * s - twitch, len / 2 + 0.5 * s, 0.0);
  ctx.moveTo(-len / 2 + 0.02 * s, -0.05 * s);
  ctx.lineTo(-len / 2 - 0.16 * s, -0.02 * s);
  ctx.stroke();
}

function drawSpringtail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  angle: number,
  health: HealthStatus,
  opacity: number,
  p: CreaturePalette,
): void {
  const len = SPRINGTAIL_LENGTH_CM * 2 * s; // drawn at twice life size
  const girth = len * 0.32;
  const dead = health === 'lethal_anoxia';
  const color = dead ? p.dead : p.springtail;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dead ? 0 : angle);
  ctx.globalAlpha = opacity * (health === 'hypoxic_torpor' ? 0.65 : 1);
  ctx.fillStyle = rgb(color);
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, girth / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgb(dead ? p.deadShade : p.springtailHead);
  ctx.beginPath();
  ctx.arc(len / 2, 0, girth * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgb(color, 0.9);
  ctx.lineWidth = Math.max(0.5, 0.012 * s);
  ctx.beginPath();
  ctx.moveTo(len / 2, 0);
  ctx.lineTo(len / 2 + len * 0.45, -girth * 0.9);
  ctx.moveTo(len / 2, 0);
  ctx.lineTo(len / 2 + len * 0.42, girth * 0.7);
  ctx.stroke();
  ctx.restore();
}
