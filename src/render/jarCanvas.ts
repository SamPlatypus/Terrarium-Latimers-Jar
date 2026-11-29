/**
 * Latimer's Jar — static cutaway scene.
 *
 * Draws the sealed jar in side elevation at its true proportions (9.5 cm bore,
 * 28.2 cm cavity): stratified substrate, moss carpet, leaf litter, the resting
 * fauna, dew on the inner glass and the ambient light of the room. Nothing
 * moves on its own; every visual quantity is read from the simulation state.
 *
 * Static textures (clay balls, charcoal, soil grain, cork, glass) are rendered
 * once per resize into offscreen canvases; each frame composites those with the
 * state-driven layers, which keeps redraws cheap enough for phones.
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

// ─── Public interface ────────────────────────────────────────────────────────

export interface JarView {
  readonly state: TerrariumState;
  /** Light reaching the jar: daylight × placement, smoothed for display (0 … 1.8). */
  readonly ambient: number;
  /** Height of the sun, 0–1, smoothed for display (warms the light near dawn and dusk). */
  readonly daylight: number;
  /** Dew on the glass for display (mL), smoothed so time-lapse does not strobe. */
  readonly dewMl: number;
}

export interface JarRenderer {
  /** Match the canvas to its CSS box. Call on resize and on devicePixelRatio changes. */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void;
  render(view: JarView): void;
  /** Plain-language description of the scene for assistive technology. */
  describe(view: JarView): string;
}

// ─── Geometry ────────────────────────────────────────────────────────────────

/** Visual-only dimensions (cm) that the physical model does not need. */
const WALL_CM = 0.32;
const BASE_CM = 0.55;
const CORNER_CM = 1.1;
const MOUTH_CM = 1.0; // glass above the cavity where the cork is seated
const CORK_ABOVE_CM = 1.8;
const JAR_VISUAL_HEIGHT_CM = BASE_CM + JAR_INNER_HEIGHT_CM + MOUTH_CM + CORK_ABOVE_CM;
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
}

/** Fit the jar into a CSS-pixel box at its true proportions. Pure. */
export function computeJarLayout(width: number, height: number): JarLayout {
  const top = Math.max(10, height * 0.035);
  const bottom = Math.max(22, height * 0.07);
  const side = Math.max(8, width * 0.04);
  const scale = Math.max(
    0.5,
    Math.min((height - top - bottom) / JAR_VISUAL_HEIGHT_CM, (width - 2 * side) / JAR_VISUAL_WIDTH_CM),
  );
  const jarWidth = JAR_VISUAL_WIDTH_CM * scale;
  const labels = (width - jarWidth) / 2 >= LABEL_COLUMN_PX + 12;
  const centerX = width / 2;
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
  readonly springtails: ReadonlyArray<{ x: number; y: number; angle: number; zone: 'litter' | 'soil' | 'glass' }>;
  readonly leca: ReadonlyArray<{ x: number; y: number; r: number }>;
  readonly specks: ReadonlyArray<{ x: number; y: number; r: number; tone: number }>;
  readonly charcoal: ReadonlyArray<{ x: number; y: number; w: number; h: number; angle: number; tone: number }>;
  readonly corkGrain: ReadonlyArray<{ x: number; y: number; r: number; dark: boolean }>;
}

function buildDecor(): Decor {
  const rand = mulberry32(0x1a71e5);
  const width = JAR_INNER_DIAMETER_CM;
  const headspace = JAR_INNER_HEIGHT_CM - SUBSTRATE_DEPTH_CM;

  const cushions: Array<Decor['cushions'][number]> = [];
  for (let x = -0.3; x < width; ) {
    const span = 0.7 + rand() * 0.6;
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
    cushions.push({ x0: x, x1: x + span, lift: 0.75 + rand() * 0.45, threshold: rand(), leaves, fringe });
    x += span * (0.55 + rand() * 0.2);
  }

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

  // Springtails rest in the litter, in pore spaces of the cut soil face, and on the glass.
  const springtails: Array<Decor['springtails'][number]> = [];
  for (let i = 0; i < 30; i++) {
    const zone = i < 17 ? 'litter' : i < 24 ? 'soil' : 'glass';
    const x =
      zone === 'glass'
        ? i % 2 === 0
          ? 0.08 + rand() * 0.5
          : width - 0.08 - rand() * 0.5
        : i < 6
          ? 1.4 + rand() * 2.3 // a little group beside the first isopod, inside the lens
          : 0.35 + rand() * (width - 0.7);
    const y =
      zone === 'litter' ? -0.05 - rand() * 0.25 : zone === 'soil' ? 0.25 + rand() * 1.2 : -0.9 - rand() * 2.2;
    const angle = zone === 'glass' ? -Math.PI / 2 + (rand() - 0.5) * 0.8 : (rand() - 0.5) * 0.7 + (rand() < 0.5 ? Math.PI : 0);
    springtails.push({ x, y, angle, zone });
  }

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

  return { cushions, sporophytes, litter, droplets, drips, springtails, leca, specks, charcoal, corkGrain };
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
  tintNight: [70, 84, 132] as Rgb,
  tintDawn: [255, 196, 142] as Rgb,
  tintDay: [255, 253, 248] as Rgb,
};

// ─── Renderer ────────────────────────────────────────────────────────────────

export function createJarRenderer(canvas: HTMLCanvasElement): JarRenderer {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const decor = buildDecor();
  let layout = computeJarLayout(canvas.clientWidth || 300, canvas.clientHeight || 600);
  let dpr = 1;
  let substrateLayer: HTMLCanvasElement | null = null;
  let glassLayer: HTMLCanvasElement | null = null;
  let dropletSprite: HTMLCanvasElement | null = null;
  // Smooth gradients survive upscaling, so the room behind the jar is painted
  // at a quarter of the pixels and stretched: one blit instead of three fills.
  const backdrop = document.createElement('canvas');
  const backdropCtx = backdrop.getContext('2d');
  if (!backdropCtx) throw new Error('2D canvas is not available');

  function offscreen(): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const layer = document.createElement('canvas');
    layer.width = Math.max(1, Math.round(layout.width * dpr));
    layer.height = Math.max(1, Math.round(layout.height * dpr));
    const layerCtx = layer.getContext('2d');
    if (!layerCtx) throw new Error('2D canvas is not available');
    layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [layer, layerCtx];
  }

  function rebuildCaches(): void {
    const [sub, subCtx] = offscreen();
    paintSubstrateTexture(subCtx, layout, decor);
    substrateLayer = sub;
    const [glass, glassCtx] = offscreen();
    paintGlass(glassCtx, layout, decor);
    glassLayer = glass;
    dropletSprite = makeDropletSprite(Math.max(24, Math.round(0.4 * layout.scale * dpr)));
    backdrop.width = Math.max(1, Math.ceil(layout.width / 2));
    backdrop.height = Math.max(1, Math.ceil(layout.height / 2));
    backdropCtx!.setTransform(0.5, 0, 0, 0.5, 0, 0);
  }

  return {
    resize(cssWidth, cssHeight, devicePixelRatio) {
      const width = Math.max(1, cssWidth);
      const height = Math.max(1, cssHeight);
      // Beyond 2× the illustration gains nothing visible but costs 2.25× the pixels.
      dpr = clamp(devicePixelRatio || 1, 1, 2);
      layout = computeJarLayout(width, height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      rebuildCaches();
    },

    render(view) {
      if (!substrateLayer || !glassLayer || !dropletSprite) rebuildCaches();
      const L = layout;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      const { tint, night } = ambientTint(view);
      const bounds = jarBounds(L);
      paintBackdrop(backdropCtx!, L, view, tint);
      ctx.drawImage(backdrop, 0, 0, L.width, L.height);
      paintShelfContact(ctx, L, tint);
      // Behind the glass the room is painted unlit; the jar is lit as a whole below.
      ctx.save();
      jarSilhouette(ctx, L, null);
      ctx.clip();
      paintBackdrop(ctx, L, view, UNLIT);
      ctx.restore();

      ctx.save();
      cavityPath(ctx, L);
      ctx.clip();
      paintCavityAir(ctx, L);
      paintSubstrateBase(ctx, L, view.state);
      blitRegion(ctx, substrateLayer!, bounds, dpr);
      paintWaterTable(ctx, L, view.state);
      paintLitter(ctx, L, decor, view.state);
      paintMoss(ctx, L, decor, view.state);
      paintFauna(ctx, L, decor, view.state);
      paintDew(ctx, L, decor, view.dewMl, dropletSprite!);
      ctx.restore();

      blitRegion(ctx, glassLayer!, bounds, dpr);
      const lens = lensFor(L, view.state.detritusGrams);
      if (lens) paintLens(ctx, L, decor, view.state, lens);
      // The room was painted pre-lit; now light the jar and the loupe once.
      paintAmbientTint(ctx, L, tint, night, lens);
      paintNightDew(ctx, L, decor, view.dewMl, night, lens);
      if (lens) paintLensBadge(ctx, lens);
      if (L.labels) paintLabels(ctx, L, view, lens);
    },

    describe(view) {
      const { state } = view;
      const time = view.ambient > 0.25 ? 'in daylight' : view.daylight > 0 ? 'in dim light' : 'at night';
      const dew =
        view.dewMl > CONDENSATE_BEADING_ML
          ? 'The glass is fogged and drops are running down it.'
          : view.dewMl > 0.15
            ? 'Dew is beading on the glass.'
            : 'The glass is clear.';
      const fauna =
        state.healthStatus === 'optimal'
          ? 'resting on the litter'
          : state.healthStatus === 'hypoxic_torpor'
            ? 'curled up in torpor'
            : 'lying still in lethal anoxia';
      return (
        `Cutaway of the sealed jar ${time}: a moss carpet over leaf litter, soil, charcoal and clay-ball drainage, ` +
        `with ${state.isopodCount} isopods and ${state.springtailCount} springtails ${fauna}. ${dew}`
      );
    },
  };
}

// ─── Compositing helpers ─────────────────────────────────────────────────────

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The jar with its cork, glass and contact shadow: the only region that needs per-frame layers. */
function jarBounds(L: JarLayout): Rect {
  const pad = 0.35 * L.scale;
  const x = Math.max(0, Math.floor(L.innerLeft - L.wall - pad));
  const y = Math.max(0, Math.floor(L.corkTop - 2));
  const right = Math.min(L.width, Math.ceil(L.innerRight + L.wall + pad));
  const bottom = Math.min(L.height, Math.ceil(L.shelfY + 0.6 * L.scale));
  return { x, y, w: right - x, h: bottom - y };
}

/** Copy one region of a full-canvas offscreen layer instead of the whole thing. */
function blitRegion(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, r: Rect, dpr: number): void {
  if (r.w <= 0 || r.h <= 0) return;
  const sx = Math.min(layer.width, Math.round(r.x * dpr));
  const sy = Math.min(layer.height, Math.round(r.y * dpr));
  const sw = Math.min(layer.width - sx, Math.round(r.w * dpr));
  const sh = Math.min(layer.height - sy, Math.round(r.h * dpr));
  if (sw <= 0 || sh <= 0) return;
  ctx.drawImage(layer, sx, sy, sw, sh, sx / dpr, sy / dpr, sw / dpr, sh / dpr);
}

/** Colour of the light falling on the scene, and how night-dark it is (0–1). */
function ambientTint(view: JarView): { tint: Rgb; night: number } {
  const light = clamp(view.ambient, 0, 1);
  const brightness = smooth(0, 0.42, light);
  const sunLow = view.daylight > 0 ? (1 - view.daylight) ** 2 * smooth(0, 0.06, view.daylight) : 0;
  let tint = mixRgb(COLOR.tintNight, COLOR.tintDay, brightness);
  tint = mixRgb(tint, COLOR.tintDawn, sunLow * brightness * 0.62);
  return { tint, night: 1 - brightness };
}

const lit = (c: Rgb, tint: Rgb): Rgb => [(c[0] * tint[0]) / 255, (c[1] * tint[1]) / 255, (c[2] * tint[2]) / 255];
const UNLIT: Rgb = [255, 255, 255];

// ─── Magnifier ───────────────────────────────────────────────────────────────

/** A circular loupe showing the litter surface, where the fauna rest, enlarged. */
export interface Lens {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly zoom: number;
  /** The point on the litter the loupe is centred on. */
  readonly fx: number;
  readonly fy: number;
}

/** Where the loupe goes: beside the jar when there is room, otherwise in the lower headspace. Pure. */
export function lensFor(L: JarLayout, detritusGrams: number): Lens | null {
  const s = L.scale;
  const litterTop = L.surfaceY - litterThicknessCm(detritusGrams) * s * 0.75;
  const fx = L.innerLeft + 2.55 * s;
  const fy = litterTop - 0.3 * s;
  const innerWidth = L.innerRight - L.innerLeft;
  if (L.labels) {
    const room = L.innerLeft - L.wall - 24;
    const r = clamp(room / 2 - 10, 56, 118);
    return {
      cx: L.innerLeft - L.wall - 24 - r,
      cy: clamp(fy - r * 0.9, r + 8, L.height - r - 48),
      r,
      zoom: clamp((2 * r) / (2.6 * s), 2, 4.5),
      fx,
      fy,
    };
  }
  const r = innerWidth * 0.38;
  if (r < 28) return null;
  return {
    cx: L.centerX + innerWidth * 0.06,
    cy: L.surfaceY - 2.0 * s - r,
    r,
    zoom: clamp((2 * r) / (2.4 * s), 2, 4.5),
    fx,
    fy,
  };
}

function paintLens(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, state: TerrariumState, lens: Lens): void {
  const { cx, cy, r, zoom, fx, fy } = lens;

  // Footprint on the litter and a dashed lead to the loupe.
  const dx = fx - cx;
  const dy = fy - cy;
  const distance = Math.hypot(dx, dy) || 1;
  ctx.save();
  ctx.strokeStyle = 'rgba(250,252,248,0.85)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(cx + (dx / distance) * r, cy + (dy / distance) * r);
  ctx.lineTo(fx - (dx / distance) * (r / zoom), fy - (dy / distance) * (r / zoom));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(fx, fy, r / zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Enlarged view, re-drawn as vectors so it stays crisp.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = rgb(COLOR.wallBottom);
  ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-fx, -fy);
  ctx.save();
  cavityPath(ctx, L);
  ctx.clip();
  paintCavityAir(ctx, L);
  paintSubstrateBase(ctx, L, state);
  paintSubstrateTexture(ctx, L, decor);
  paintWaterTable(ctx, L, state);
  paintLitter(ctx, L, decor, state);
  paintMoss(ctx, L, decor, state);
  paintFauna(ctx, L, decor, state);
  ctx.restore();
  ctx.restore();

  // Rim and a touch of sheen.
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
  ctx.restore();
}

/** Magnification badge on the loupe's rim: interface, so drawn after the lighting. */
function paintLensBadge(ctx: CanvasRenderingContext2D, lens: Lens): void {
  const { cx, cy, r, zoom } = lens;
  ctx.save();
  const label = `×${zoom.toFixed(1).replace(/\.0$/, '')}`;
  ctx.font = '700 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const width = ctx.measureText(label).width + 10;
  const bx = cx + r * 0.62 - width / 2;
  const by = cy + r * 0.62;
  ctx.fillStyle = 'rgba(246,248,244,0.96)';
  ctx.beginPath();
  ctx.roundRect(bx, by, width, 17, 8.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(22,34,28,0.9)';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 5, by + 9);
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
 * Everything that belongs to the jar (body, rim, cork, loupe) as one path. All
 * sub-paths wind the same way, so a nonzero fill covers their union exactly once.
 */
function jarSilhouette(ctx: CanvasRenderingContext2D, L: JarLayout, lens: Lens | null): void {
  ctx.beginPath();
  outerPath(ctx, L);
  const rim = rimRect(L);
  ctx.moveTo(rim.x, rim.y);
  ctx.lineTo(rim.x, rim.y + rim.h);
  ctx.lineTo(rim.x + rim.w, rim.y + rim.h);
  ctx.lineTo(rim.x + rim.w, rim.y);
  ctx.closePath();
  const c = corkShape(L);
  const cx = L.centerX;
  ctx.moveTo(cx + c.halfBottom, c.bottom);
  ctx.lineTo(cx + c.halfTop, c.top + c.round);
  ctx.quadraticCurveTo(cx + c.halfTop, c.top, cx + c.halfTop - c.round, c.top);
  ctx.lineTo(cx - c.halfTop + c.round, c.top);
  ctx.quadraticCurveTo(cx - c.halfTop, c.top, cx - c.halfTop, c.top + c.round);
  ctx.lineTo(cx - c.halfBottom, c.bottom);
  ctx.closePath();
  if (lens) {
    ctx.moveTo(lens.cx + lens.r + 2.5, lens.cy);
    ctx.arc(lens.cx, lens.cy, lens.r + 2.5, 0, Math.PI * 2, true);
  }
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

function paintGlass(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor): void {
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

// ─── Per-frame layers ────────────────────────────────────────────────────────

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

/** Free water collects in the clay-ball false bottom as the substrate nears saturation. */
function paintWaterTable(ctx: CanvasRenderingContext2D, L: JarLayout, state: TerrariumState): void {
  const fill = clamp((state.soilWaterMm - 25) / (SOIL_WATER_CAPACITY_MM - 25), 0, 1);
  if (fill <= 0) return;
  const level = L.innerBottom - fill * (L.innerBottom - L.drainageTop);
  ctx.fillStyle = rgb(COLOR.water, 0.5);
  ctx.fillRect(L.innerLeft, level, L.innerRight - L.innerLeft, L.innerBottom - level + 1);
  ctx.fillStyle = 'rgba(210,236,250,0.55)';
  ctx.fillRect(L.innerLeft, level, L.innerRight - L.innerLeft, Math.max(1, 0.04 * L.scale));
}

function litterThicknessCm(detritusGrams: number): number {
  return 0.12 + 0.32 * clamp(detritusGrams / BASELINE_DETRITUS_G, 0, 2.5) ** 0.7;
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

function mossHeightCm(mossGrams: number): number {
  const vigor = clamp(mossGrams / BASELINE_MOSS_FRESH_G, 0, 3);
  return 1.25 * (0.45 + 0.55 * Math.sqrt(vigor));
}

function paintMoss(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, state: TerrariumState): void {
  const s = L.scale;
  const vigor = clamp(state.mossBiomassGrams / BASELINE_MOSS_FRESH_G, 0, 3);
  const coverage = clamp(vigor ** 0.6 * 0.96, 0, 1);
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
  // The cubic dome below peaks at 0.94 of its height; this matches its profile.
  const profile = (u: number): number => 3.75 * u * (1 - u);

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

function paintFauna(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, state: TerrariumState): void {
  const s = L.scale;
  const litterTop = L.surfaceY - litterThicknessCm(state.detritusGrams) * s * 0.75;
  const pose = state.healthStatus;

  // Springtails (~1.6 mm, drawn at twice life size).
  const springtailCount = Math.min(state.springtailCount, decor.springtails.length);
  for (let i = 0; i < springtailCount; i++) {
    const spot = decor.springtails[i]!;
    const x = L.innerLeft + spot.x * s;
    const y = spot.zone === 'litter' ? litterTop + spot.y * s : spot.zone === 'soil' ? L.surfaceY + spot.y * s : litterTop + spot.y * s;
    drawSpringtail(ctx, x, y, s, spot.angle, pose, spot.zone === 'soil' ? 0.75 : 1);
  }

  // Isopods (~1.35× life size) resting on the litter.
  const isopodSpots = [
    { x: 2.4, facing: 1 as const },
    { x: 6.9, facing: -1 as const },
    { x: 4.7, facing: 1 as const },
    { x: 8.3, facing: -1 as const },
    { x: 1.2, facing: 1 as const },
  ];
  for (let i = 0; i < Math.min(state.isopodCount, isopodSpots.length); i++) {
    const spot = isopodSpots[i]!;
    drawIsopod(ctx, L.innerLeft + spot.x * s, litterTop, s, spot.facing, pose);
  }
}

function drawIsopod(
  ctx: CanvasRenderingContext2D,
  x: number,
  ground: number,
  s: number,
  facing: 1 | -1,
  pose: HealthStatus,
): void {
  const len = 1.35 * s;
  const tall = 0.42 * s;
  const line = Math.max(0.6, 0.035 * s);
  ctx.save();
  ctx.translate(x, ground);
  ctx.scale(facing, 1);

  if (pose === 'hypoxic_torpor') {
    // Rolled into a defensive ball, as pill bugs do when they shut down.
    const r = 0.4 * s;
    const g = ctx.createRadialGradient(-r * 0.3, -r * 1.35, r * 0.1, 0, -r, r);
    g.addColorStop(0, rgb(mixRgb(COLOR.isopod, [210, 212, 218], 0.45)));
    g.addColorStop(1, rgb(COLOR.isopodShade));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -r, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgb(COLOR.isopodShade, 0.9);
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
    return;
  }

  const dead = pose === 'lethal_anoxia';
  const body = dead ? COLOR.dead : COLOR.isopod;
  const shade = dead ? mixRgb(COLOR.dead, [80, 80, 80], 0.5) : COLOR.isopodShade;
  if (dead) {
    // On its back: pale underside up, legs in the air.
    ctx.translate(0, -tall);
    ctx.scale(1, -1);
  }

  // Legs.
  ctx.strokeStyle = rgb(shade);
  ctx.lineWidth = line;
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const lx = -len / 2 + len * (0.2 + i * 0.1);
    ctx.moveTo(lx, -0.04 * s);
    ctx.lineTo(lx + 0.07 * s, 0.05 * s);
  }
  ctx.stroke();

  // Segmented dome.
  const g = ctx.createLinearGradient(0, -tall, 0, 0);
  g.addColorStop(0, rgb(mixRgb(body, [226, 228, 232], 0.35)));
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

  // Head, antennae and tail uropods.
  ctx.fillStyle = rgb(shade);
  ctx.beginPath();
  ctx.ellipse(len / 2 - 0.02 * s, -0.09 * s, 0.13 * s, 0.1 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgb(shade);
  ctx.lineWidth = line;
  ctx.beginPath();
  ctx.moveTo(len / 2 + 0.06 * s, -0.12 * s);
  ctx.quadraticCurveTo(len / 2 + 0.35 * s, -0.42 * s, len / 2 + 0.55 * s, -0.12 * s);
  ctx.moveTo(len / 2 + 0.04 * s, -0.08 * s);
  ctx.quadraticCurveTo(len / 2 + 0.3 * s, -0.25 * s, len / 2 + 0.5 * s, 0.0);
  ctx.moveTo(-len / 2 + 0.02 * s, -0.05 * s);
  ctx.lineTo(-len / 2 - 0.16 * s, -0.02 * s);
  ctx.stroke();
  ctx.restore();
}

function drawSpringtail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  angle: number,
  pose: HealthStatus,
  opacity: number,
): void {
  const len = 0.16 * 2 * s; // drawn at twice life size
  const girth = len * 0.32;
  const color = pose === 'lethal_anoxia' ? COLOR.dead : COLOR.springtail;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(pose === 'lethal_anoxia' ? 0 : angle);
  ctx.globalAlpha = opacity * (pose === 'hypoxic_torpor' ? 0.65 : 1);
  ctx.fillStyle = rgb(color);
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, girth / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgb(mixRgb(color, [60, 60, 60], 0.55));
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

function paintDew(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, dewMl: number, sprite: HTMLCanvasElement): void {
  const s = L.scale;
  const amount = dewCoverage(dewMl);
  if (amount <= 0.002) return;
  const mossTop = L.surfaceY - 1.6 * s;

  // Fine fog first, then discrete droplets.
  const fog = smooth(0, 0.55, amount);
  const haze = ctx.createLinearGradient(0, L.innerTop, 0, mossTop);
  haze.addColorStop(0, `rgba(236,242,246,${(0.06 + 0.36 * fog).toFixed(3)})`);
  haze.addColorStop(1, `rgba(236,242,246,${(0.03 + 0.14 * fog).toFixed(3)})`);
  ctx.fillStyle = haze;
  ctx.fillRect(L.innerLeft, L.innerTop, L.innerRight - L.innerLeft, mossTop - L.innerTop);

  const grow = 0.6 + 0.7 * amount;
  for (const drop of decor.droplets) {
    if (drop.threshold > amount * 1.05) break; // sorted by threshold
    const r = Math.max(0.8, drop.r * s * grow);
    ctx.drawImage(sprite, L.innerLeft + drop.x * s - r, L.innerTop + drop.y * s - r, 2 * r, 2 * r);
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

/** Share of the glass carrying dew: a typical pre-dawn film (~0.6 mL) covers it. */
function dewCoverage(dewMl: number): number {
  return clamp(dewMl / 0.6, 0, 1);
}

/**
 * At night the multiply tint swallows the dew, so add back faint glints and
 * haze — a dark room's last light catching the droplets.
 */
function paintNightDew(ctx: CanvasRenderingContext2D, L: JarLayout, decor: Decor, dewMl: number, night: number, lens: Lens | null): void {
  const amount = dewCoverage(dewMl);
  if (amount <= 0.002 || night <= 0.02) return;
  const s = L.scale;
  const mossTop = L.surfaceY - 1.6 * s;
  ctx.save();
  cavityPath(ctx, L);
  if (lens) {
    ctx.moveTo(lens.cx + lens.r + 3, lens.cy);
    ctx.arc(lens.cx, lens.cy, lens.r + 3, 0, Math.PI * 2);
  }
  ctx.clip('evenodd');
  ctx.globalCompositeOperation = 'screen';
  const fog = smooth(0, 0.55, amount);
  ctx.fillStyle = `rgba(120,140,190,${(0.16 * fog * night).toFixed(3)})`;
  ctx.fillRect(L.innerLeft, L.innerTop, L.innerRight - L.innerLeft, mossTop - L.innerTop);
  ctx.fillStyle = `rgba(190,210,250,${(0.55 * night).toFixed(3)})`;
  ctx.beginPath();
  const grow = 0.6 + 0.7 * amount;
  for (const drop of decor.droplets) {
    if (drop.threshold > amount * 1.05) break;
    const r = Math.max(0.6, drop.r * s * grow * 0.28);
    const x = L.innerLeft + drop.x * s - drop.r * s * grow * 0.3;
    const y = L.innerTop + drop.y * s - drop.r * s * grow * 0.35;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

/** Light the jar region by multiplying it with the colour of the ambient light. */
function paintAmbientTint(ctx: CanvasRenderingContext2D, L: JarLayout, tint: Rgb, night: number, lens: Lens | null): void {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = rgb(tint);
  jarSilhouette(ctx, L, lens);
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

function paintLabels(ctx: CanvasRenderingContext2D, L: JarLayout, view: JarView, lens: Lens | null): void {
  const s = L.scale;
  const light = clamp(view.ambient, 0, 1);
  const onLight = smooth(0, 0.42, light) > 0.5;
  const ink = onLight ? 'rgba(22,34,28,0.86)' : 'rgba(232,240,236,0.9)';
  const faint = onLight ? 'rgba(22,34,28,0.6)' : 'rgba(232,240,236,0.66)';
  const leader = onLight ? 'rgba(22,34,28,0.35)' : 'rgba(232,240,236,0.4)';
  const mossTop = L.surfaceY - mossHeightCm(view.state.mossBiomassGrams) * s;

  const items: Array<{ y: number; title: string; sub: string }> = [
    { y: (L.corkTop + L.mouthTop) / 2, title: 'Cork seal', sub: 'airtight' },
    { y: L.innerTop + 2.6 * s, title: 'Dew film', sub: `${view.state.condensedWaterMl.toFixed(2)} mL` },
    { y: (L.innerTop + mossTop) / 2 + 3 * s, title: 'Headspace', sub: '1.5 L of air' },
    { y: mossTop + 0.35 * s, title: 'Moss carpet', sub: `${view.state.mossBiomassGrams.toFixed(2)} g` },
    { y: L.surfaceY - 0.1 * s, title: 'Leaf litter', sub: `${view.state.detritusGrams.toFixed(2)} g` },
    { y: (L.surfaceY + L.charcoalTop) / 2, title: 'Soil', sub: 'coir and peat' },
    { y: (L.charcoalTop + L.meshTop) / 2, title: 'Charcoal', sub: 'over mesh' },
    { y: (L.drainageTop + L.innerBottom) / 2, title: 'Clay-ball drainage', sub: 'LECA' },
  ];

  // Stack labels downwards without overlap, then pull them back inside the canvas.
  const gap = 30;
  const placed = items.map((item) => ({ ...item, labelY: item.y }));
  for (let i = 1; i < placed.length; i++) {
    placed[i]!.labelY = Math.max(placed[i]!.labelY, placed[i - 1]!.labelY + gap);
  }
  const overflow = placed[placed.length - 1]!.labelY - (L.height - 16);
  if (overflow > 0) {
    for (let i = placed.length - 1; i >= 0; i--) {
      const limit = i === placed.length - 1 ? L.height - 16 : placed[i + 1]!.labelY - gap;
      placed[i]!.labelY = Math.min(placed[i]!.labelY, limit);
    }
  }

  const anchorX = L.innerRight - 0.35 * s;
  const textX = L.innerRight + L.wall + 34;
  ctx.save();
  ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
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

  // Caption under the loupe.
  if (lens) {
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Litter surface', lens.cx, lens.cy + lens.r + 18);
    ctx.fillStyle = faint;
    ctx.font = '11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const fauna =
      view.state.healthStatus === 'optimal'
        ? 'resting'
        : view.state.healthStatus === 'hypoxic_torpor'
          ? 'curled up in torpor'
          : 'no longer moving';
    ctx.fillText(`${view.state.isopodCount} isopods, ${view.state.springtailCount} springtails ${fauna}`, lens.cx, lens.cy + lens.r + 33);
  }
  ctx.restore();
}
