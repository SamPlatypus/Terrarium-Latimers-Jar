/**
 * Latimer's Jar — the alpine jar's scene.
 *
 * Painted with the same approach as the other jars (jarCanvas.ts): a static
 * texture cached per resize (the gravel, the grit and the crumbs of the
 * organic layer, and the lichen-crusted stone, which never changes), and
 * slow-changing layers repainted with the environment (the layers' colour as
 * they wet, the water table, a few dead leaves and the cushion plant).
 * Everything is drawn unlit; the room's cool, blue-white light is applied over
 * the whole jar afterwards, as for the other jars.
 *
 * Geometry comes from the jar type (strata, stone, plant), so what is drawn
 * agrees with the hydrology and with where the springtails walk.
 */
import type { TerrariumState } from '../simulation/engine';
import { ALPINE_BASELINE_DETRITUS_G } from '../simulation/constants';
import { alpineLitterCm, hydraulicStrata } from '../simulation/habitat';
import type { JarType, LichenStone } from '../simulation/jarTypes';
import { strataPx } from './desertScene';
import { habitatFor, type HabitatCushion } from './habitat';
import type { JarLayout } from './jarCanvas';

type Rgb = readonly [number, number, number];

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const rgb = (c: Rgb, alpha = 1): string =>
  `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha.toFixed(3)})`;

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

// ─── Palette ─────────────────────────────────────────────────────────────────

export const ALPINE_COLOR = {
  organicDry: [98, 78, 60] as Rgb,
  organicWet: [46, 34, 26] as Rgb,
  gritDry: [172, 170, 164] as Rgb,
  gritWet: [104, 104, 102] as Rgb,
  gravelBedDry: [126, 132, 138] as Rgb,
  gravelBedWet: [80, 86, 94] as Rgb,
  pebbles: [
    [150, 156, 162],
    [186, 188, 190],
    [118, 124, 132],
    [204, 204, 200],
    [100, 106, 114],
    [166, 162, 154],
  ] as Rgb[],
  stone: [118, 122, 129] as Rgb,
  stoneLight: [172, 176, 181] as Rgb,
  stoneDark: [68, 72, 80] as Rgb,
  /** Crusts of grey-green, yellow and orange lichen, with dark fruiting dots. */
  lichen: {
    grey: [178, 188, 166] as Rgb,
    yellow: [206, 200, 96] as Rgb,
    orange: [222, 142, 62] as Rgb,
    fruit: [54, 50, 44] as Rgb,
  },
  /** A deep green cushion of tiny shoots… */
  cushionFresh: { dark: [34, 70, 42] as Rgb, mid: [76, 122, 64] as Rgb, light: [150, 190, 108] as Rgb },
  /** …that dulls to olive as it wilts. */
  cushionWilted: { dark: [92, 86, 56] as Rgb, mid: [136, 126, 78] as Rgb, light: [186, 174, 118] as Rgb },
  leaf: [
    [112, 96, 76],
    [140, 120, 92],
    [84, 70, 56],
  ] as Rgb[],
  /** The cool, blue-white light of a cold, bright room… */
  tintDay: [228, 238, 255] as Rgb,
  /** …and a pale, rosy dawn. */
  tintDawn: [238, 206, 222] as Rgb,
  /** Folsomia quadrioculata: a pale grey springtail, a little darker than the moss jar's white Folsomia candida. */
  springtail: [198, 204, 212] as Rgb,
  /** The haze of fine dew on cold glass. */
  dewHaze: [222, 236, 252] as Rgb,
};

/** The lowest the dew reaches on the glass in the alpine jar: just over the organic layer, or the water line. */
export const ALPINE_DEW_FLOOR_CM = 0.5;
/** On the colder glass the dew forms finer drops, drawn at this share of the moss jar's size… */
export const ALPINE_DEW_DROP_SCALE = 0.7;
/** …so the same water mists more of the glass: fully misted at this much dew (mL; the moss jar's is 0.6). */
export const ALPINE_DEW_FULL_ML = 0.3;

// ─── Decoration ──────────────────────────────────────────────────────────────

/** A crust of lichen on the stone: a cluster of overlapping lobes (u across, v up the stone, 0–1). */
export interface LichenPatch {
  readonly u: number;
  readonly v: number;
  readonly kind: 'grey' | 'yellow' | 'orange';
  readonly lobes: ReadonlyArray<{ readonly du: number; readonly dv: number; readonly r: number }>;
}

/** One tiny shoot of the cushion, seen from the side (u across −1…1, v up the dome 0…1). */
export interface CushionShoot {
  readonly u: number;
  readonly v: number;
  /** Radius at the baseline size (cm). */
  readonly r: number;
  /** 0 darkest … 2 lightest. */
  readonly tone: 0 | 1 | 2;
  /** On the dome's outer surface, catching the light. */
  readonly outer: boolean;
}

/** Everything in centimetres, so it survives resizes unchanged. */
export interface AlpineDecor {
  /** Pebbles of the gravel bed: x across, d down from its top. */
  readonly pebbles: ReadonlyArray<{ x: number; d: number; rx: number; ry: number; angle: number; tone: number }>;
  /** Angular grains of the grit: x across, d down from its top. */
  readonly grit: ReadonlyArray<{ x: number; d: number; r: number; angle: number; tone: number }>;
  /** Crumbs and fibres in the organic layer: x across, d down from its top. */
  readonly crumbs: ReadonlyArray<{ x: number; d: number; r: number; tone: number }>;
  readonly fibres: ReadonlyArray<{ x: number; d: number; length: number; angle: number }>;
  /** Dead leaves and bits of old shoots lying on the surface. */
  readonly leaves: ReadonlyArray<{ x: number; w: number; h: number; angle: number; tone: number; threshold: number }>;
  /** Grain on the stone's face (u across, v up, 0–1). */
  readonly stoneSpecks: ReadonlyArray<{ u: number; v: number; r: number; dark: boolean }>;
  readonly lichen: ReadonlyArray<LichenPatch>;
  /** The cushion's shoots, back to front. */
  readonly shoots: ReadonlyArray<CushionShoot>;
}

export function buildAlpineDecor(jar: JarType): AlpineDecor {
  const rand = mulberry32(0xa1b1e5);
  const strata = hydraulicStrata(jar);
  const width = 9.5;
  const thickness = (name: string, fallback: number): number => strata.find((s) => s.name === name)?.thicknessCm ?? fallback;
  const gravelCm = thickness('gravel', 1.8);
  const gritCm = thickness('grit', 4.45);
  const organicCm = thickness('organic', 0.8);

  // Gravel: rows of rounded pebbles, packed on the floor of the jar.
  const pebbles: Array<AlpineDecor['pebbles'][number]> = [];
  for (let d = 0.14; d < gravelCm + 0.1; d += 0.26) {
    for (let x = -0.1; x < width + 0.2; ) {
      const rx = 0.13 + rand() * 0.15;
      pebbles.push({
        x: x + rx,
        d: d + (rand() - 0.5) * 0.12,
        rx,
        ry: rx * (0.6 + rand() * 0.32),
        angle: (rand() - 0.5) * 0.9,
        tone: Math.floor(rand() * ALPINE_COLOR.pebbles.length),
      });
      x += rx * (1.6 + rand() * 0.5);
    }
  }

  const grit = Array.from({ length: 1100 }, () => ({
    x: rand() * width,
    d: rand() * gritCm,
    r: 0.014 + rand() ** 3 * 0.06,
    angle: rand() * Math.PI,
    tone: rand(),
  }));

  const crumbs = Array.from({ length: 260 }, () => ({
    x: rand() * width,
    d: rand() * organicCm,
    r: 0.02 + rand() ** 2 * 0.05,
    tone: rand(),
  }));
  const fibres = Array.from({ length: 60 }, () => ({
    x: rand() * width,
    d: 0.05 + rand() * (organicCm - 0.1),
    length: 0.12 + rand() * 0.3,
    angle: (rand() - 0.5) * 0.9,
  }));

  const leaves = Array.from({ length: 40 }, () => ({
    x: 0.25 + rand() * (width - 0.5),
    w: 0.14 + rand() * 0.22,
    h: 0.035 + rand() * 0.04,
    angle: (rand() - 0.5) * 0.7,
    tone: Math.floor(rand() * ALPINE_COLOR.leaf.length),
    threshold: rand(),
  }));

  const stoneSpecks = Array.from({ length: 80 }, () => ({
    u: rand(),
    v: rand(),
    r: 0.012 + rand() * 0.035,
    dark: rand() < 0.55,
  }));

  // Lichen crusts, more of them on the stone's upper, lit side.
  const kinds: ReadonlyArray<LichenPatch['kind']> = ['grey', 'grey', 'yellow', 'orange', 'grey', 'yellow'];
  const lichen: LichenPatch[] = Array.from({ length: 16 }, (_, i) => {
    const u = 0.08 + rand() * 0.84;
    const v = 0.25 + rand() ** 0.6 * 0.7;
    const n = 4 + Math.floor(rand() * 5);
    const size = 0.05 + rand() * 0.09;
    return {
      u,
      v,
      kind: kinds[i % kinds.length]!,
      lobes: Array.from({ length: n }, () => ({
        du: (rand() - 0.5) * size * 3.2,
        dv: (rand() - 0.5) * size * 1.6,
        r: size * (0.45 + rand() * 0.6),
      })),
    };
  });

  // The cushion: a dark core of shoots, and an outer skin of lit ones.
  const shoots: CushionShoot[] = [];
  for (let i = 0; i < 70; i++) {
    shoots.push({ u: (rand() * 2 - 1) * 0.9, v: 0.1 + rand() * 0.72, r: 0.12 + rand() * 0.06, tone: 0, outer: false });
  }
  for (const [v, step, tone] of [
    [0.84, 0.05, 1],
    [0.97, 0.042, 2],
  ] as const) {
    for (let u = -1; u <= 1.0001; u += step) {
      shoots.push({
        u: clamp(u + (rand() - 0.5) * step * 0.5, -1, 1),
        v: v - rand() * 0.05,
        r: 0.1 + rand() * 0.05,
        tone: rand() < 0.25 ? 1 : tone,
        outer: true,
      });
    }
  }

  return { pebbles, grit, crumbs, fibres, leaves, stoneSpecks, lichen, shoots };
}

const DECOR = new Map<JarType['id'], AlpineDecor>();

/** A jar type's decor, built once: the renderer and the field guide's hit test share it. */
export function alpineDecorOf(jar: JarType): AlpineDecor {
  let decor = DECOR.get(jar.id);
  if (!decor) {
    decor = buildAlpineDecor(jar);
    DECOR.set(jar.id, decor);
  }
  return decor;
}

// ─── Shapes ──────────────────────────────────────────────────────────────────

/** How rounded the stone is: 2 an ellipse, higher a flatter top. */
const STONE_ROUNDNESS = 2.6;
/** The stone is bedded this far into the organic layer (cm). */
const STONE_BEDDED_CM = 0.08;

/** Height of the stone's top above the surface at x (cm; 0 off the stone). Pure. */
export function lichenStoneTopAt(stone: LichenStone, xCm: number): number {
  const half = (stone.x1 - stone.x0) / 2;
  const t = Math.abs(xCm - (stone.x0 + half)) / half;
  if (t >= 1) return 0;
  // A boulder a little higher on its left, lit shoulder.
  const lean = 1 + 0.06 * (stone.x0 + half - xCm) / half;
  return stone.heightCm * lean * (1 - t ** STONE_ROUNDNESS) ** (1 / STONE_ROUNDNESS);
}

/** The stone as drawn (canvas px): over its top and back along its bedded base. Pure. */
export function lichenStoneOutline(L: JarLayout, stone: LichenStone): Array<readonly [number, number]> {
  const s = L.scale;
  const x = (cm: number): number => L.innerLeft + cm * s;
  const y = (cm: number): number => L.surfaceY - cm * s;
  const points: Array<readonly [number, number]> = [];
  const steps = 32;
  for (let i = 0; i <= steps; i++) {
    const cm = stone.x0 + ((stone.x1 - stone.x0) * i) / steps;
    points.push([x(cm), y(Math.max(lichenStoneTopAt(stone, cm), 0))]);
  }
  points.push([x(stone.x1 - 0.15), y(-STONE_BEDDED_CM)], [x(stone.x0 + 0.15), y(-STONE_BEDDED_CM)]);
  return points;
}

/** Height of the cushion's dome above the surface at x (cm; 0 beyond its edge). Pure. */
export function cushionTopAt(cushion: HabitatCushion, xCm: number): number {
  const t = (xCm - cushion.x) / cushion.halfWidth;
  if (Math.abs(t) >= 1) return 0;
  return domeHeight(cushion) * (1 - t * t) ** 0.6;
}

/** The dome sags a little as the cushion wilts. */
const domeHeight = (cushion: HabitatCushion): number => cushion.top * (0.82 + 0.18 * clamp(cushion.turgor, 0, 1));

/** Where one shoot is drawn (cm across the jar, cm up from the surface, radius in cm). */
function shootAt(cushion: HabitatCushion, shoot: CushionShoot): { x: number; y: number; r: number } {
  const x = cushion.x + shoot.u * cushion.halfWidth * 0.97;
  return { x, y: shoot.v * cushionTopAt(cushion, x), r: shoot.r * cushion.scale };
}

/** The cushion as drawn now (canvas px): its dome and the shoots on its skin. Empty when there is none. Pure. */
export function cushionOutline(L: JarLayout, state: TerrariumState): Array<readonly [number, number]> {
  const cushion = habitatFor(state).cushion;
  if (!cushion || cushion.scale <= 0.02) return [];
  const s = L.scale;
  // The outer shoots stand proud of the dome by about their own radius.
  const skin = 0.12 * cushion.scale;
  const points: Array<readonly [number, number]> = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = -1 + (2 * i) / steps;
    const cm = cushion.x + t * (cushion.halfWidth + skin);
    const top = cushionTopAt(cushion, clamp(cm, cushion.x - cushion.halfWidth * 0.999, cushion.x + cushion.halfWidth * 0.999));
    points.push([L.innerLeft + cm * s, L.surfaceY - (top + skin * Math.sqrt(1 - t * t)) * s]);
  }
  return points;
}

// ─── Static texture (cached per resize) ──────────────────────────────────────

/** Grain of the three layers and the lichen-crusted stone; the caller clips it to the cavity. */
export function paintAlpineSubstrateTexture(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType, decor: AlpineDecor): void {
  const s = L.scale;
  const layers = strataPx(L, jar);
  const layer = (name: string) => layers.find((p) => p.stratum.name === name) ?? null;
  const gravel = layer('gravel');
  const grit = layer('grit');
  const organic = layer('organic');

  // Grit: small angular grains, pale and dark.
  if (grit) {
    for (let tone = 0; tone < 3; tone++) {
      ctx.fillStyle = tone === 0 ? rgb([224, 222, 216], 0.7) : tone === 1 ? rgb([136, 134, 130], 0.6) : rgb([74, 74, 78], 0.55);
      ctx.beginPath();
      for (const g of decor.grit) {
        if ((g.tone < 0.45 ? 0 : g.tone < 0.8 ? 1 : 2) !== tone) continue;
        const r = Math.max(0.5, g.r * s);
        const cx = L.innerLeft + g.x * s;
        const cy = grit.top + g.d * s;
        // A rough triangle: grit is broken rock, not rounded sand.
        ctx.moveTo(cx + r * Math.cos(g.angle), cy + r * Math.sin(g.angle));
        ctx.lineTo(cx + r * Math.cos(g.angle + 2.2), cy + r * Math.sin(g.angle + 2.2));
        ctx.lineTo(cx + r * Math.cos(g.angle + 4.1), cy + r * Math.sin(g.angle + 4.1));
        ctx.closePath();
      }
      ctx.fill();
    }
  }

  // The organic layer: dark crumbs and a few pale root fibres.
  if (organic) {
    for (const c of decor.crumbs) {
      ctx.fillStyle = c.tone < 0.4 ? rgb([34, 24, 18], 0.6) : c.tone < 0.8 ? rgb([120, 96, 70], 0.5) : rgb([168, 160, 146], 0.55);
      ctx.beginPath();
      ctx.arc(L.innerLeft + c.x * s, organic.top + c.d * s, Math.max(0.5, c.r * s), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = rgb([176, 150, 112], 0.4);
    ctx.lineWidth = Math.max(0.5, 0.018 * s);
    ctx.beginPath();
    for (const f of decor.fibres) {
      const x0 = L.innerLeft + f.x * s;
      const y0 = organic.top + f.d * s;
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(f.angle) * f.length * s, y0 + Math.sin(f.angle) * f.length * s);
    }
    ctx.stroke();
  }

  // Gravel: rounded grey pebbles with a soft highlight.
  if (gravel) {
    for (const p of decor.pebbles) {
      const x = L.innerLeft + p.x * s;
      const y = gravel.top + p.d * s;
      const rx = p.rx * s;
      const ry = p.ry * s;
      const base = ALPINE_COLOR.pebbles[p.tone]!;
      const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, rx * 0.1, x, y, Math.max(rx, ry));
      g.addColorStop(0, rgb(mixRgb(base, [248, 250, 252], 0.45)));
      g.addColorStop(0.7, rgb(base));
      g.addColorStop(1, rgb(mixRgb(base, [44, 48, 56], 0.45)));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, p.angle, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (jar.lichenStone) paintLichenStone(ctx, L, jar.lichenStone, decor);
}

/** The stone, bedded in the organic layer and crusted with lichen. */
function paintLichenStone(ctx: CanvasRenderingContext2D, L: JarLayout, stone: LichenStone, decor: AlpineDecor): void {
  const s = L.scale;
  const x = (cm: number): number => L.innerLeft + cm * s;
  const y = (cm: number): number => L.surfaceY - cm * s;
  const width = stone.x1 - stone.x0;
  const outline = lichenStoneOutline(L, stone);

  // Its shadow on the surface to the right, away from the window light.
  ctx.fillStyle = 'rgba(24,28,36,0.24)';
  ctx.beginPath();
  ctx.ellipse(x(stone.x0 + width / 2 + 0.25), y(0.02), (width / 2 + 0.2) * s, 0.12 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  outline.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  const body = ctx.createLinearGradient(x(stone.x0), y(stone.heightCm), x(stone.x1), y(0));
  body.addColorStop(0, rgb(ALPINE_COLOR.stoneLight));
  body.addColorStop(0.45, rgb(ALPINE_COLOR.stone));
  body.addColorStop(1, rgb(ALPINE_COLOR.stoneDark));
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();

  const at = (u: number, v: number): [number, number] => {
    const cm = stone.x0 + u * width;
    return [x(cm), y(v * lichenStoneTopAt(stone, cm))];
  };
  for (const speck of decor.stoneSpecks) {
    ctx.fillStyle = speck.dark ? rgb([70, 72, 78], 0.45) : rgb([214, 216, 218], 0.5);
    ctx.beginPath();
    ctx.arc(...at(speck.u, speck.v), Math.max(0.5, speck.r * s), 0, Math.PI * 2);
    ctx.fill();
  }
  // Crusts of lichen: lobed patches, a darker rim, and dark fruiting dots on the yellow ones.
  for (const patch of decor.lichen) {
    const [cx, cy] = at(patch.u, patch.v);
    const colour = ALPINE_COLOR.lichen[patch.kind];
    ctx.fillStyle = rgb(mixRgb(colour, [40, 40, 36], 0.35), 0.55);
    ctx.beginPath();
    for (const lobe of patch.lobes) {
      const r = (lobe.r + 0.012) * s;
      ctx.moveTo(cx + lobe.du * s + r, cy - lobe.dv * s);
      ctx.arc(cx + lobe.du * s, cy - lobe.dv * s, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.fillStyle = rgb(colour, 0.92);
    ctx.beginPath();
    for (const lobe of patch.lobes) {
      const r = lobe.r * s;
      ctx.moveTo(cx + lobe.du * s + r, cy - lobe.dv * s);
      ctx.arc(cx + lobe.du * s, cy - lobe.dv * s, r, 0, Math.PI * 2);
    }
    ctx.fill();
    if (patch.kind !== 'grey') {
      ctx.fillStyle = rgb(ALPINE_COLOR.lichen.fruit, 0.7);
      ctx.beginPath();
      for (const lobe of patch.lobes) {
        const r = Math.max(0.5, lobe.r * 0.28 * s);
        ctx.moveTo(cx + lobe.du * s + r, cy - lobe.dv * s);
        ctx.arc(cx + lobe.du * s, cy - lobe.dv * s, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
  ctx.restore();

  // A fine dark rim, so the stone stands out against the pale air behind it.
  ctx.strokeStyle = 'rgba(36,40,48,0.42)';
  ctx.lineWidth = Math.max(0.8, 0.03 * s);
  ctx.beginPath();
  outline.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.stroke();

  // A bright upper edge where the light catches the stone.
  ctx.strokeStyle = rgb([232, 236, 240], 0.65);
  ctx.lineWidth = Math.max(0.8, 0.04 * s);
  ctx.beginPath();
  for (let cm = stone.x0 + width * 0.12; cm <= stone.x1 - width * 0.3; cm += 0.05) {
    const py = y(lichenStoneTopAt(stone, cm)) + 0.03 * s;
    if (cm === stone.x0 + width * 0.12) ctx.moveTo(x(cm), py);
    else ctx.lineTo(x(cm), py);
  }
  ctx.stroke();
}

// ─── Slow-changing layers (repainted with the environment) ───────────────────

/** How wet the layers look (0 dust-dry, 1 at field capacity and above). */
function wetness(jar: JarType, soilWaterMm: number): number {
  return clamp(soilWaterMm / jar.fieldCapacityMm, 0, 1) ** 0.8;
}

/** Each layer's colour, darkening as it wets. */
export function paintAlpineSubstrateBase(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType, state: TerrariumState): void {
  const width = L.innerRight - L.innerLeft;
  const wet = wetness(jar, state.soilWaterMm);
  for (const p of strataPx(L, jar)) {
    const name = p.stratum.name;
    const [dry, damp] =
      name === 'organic'
        ? [ALPINE_COLOR.organicDry, ALPINE_COLOR.organicWet]
        : name === 'grit'
          ? [ALPINE_COLOR.gritDry, ALPINE_COLOR.gritWet]
          : [ALPINE_COLOR.gravelBedDry, ALPINE_COLOR.gravelBedWet];
    // The organic layer shows its wetting most; gravel hardly holds any water.
    const shade = mixRgb(dry, damp, wet * (name === 'gravel' ? 0.45 : name === 'grit' ? 0.75 : 1));
    const g = ctx.createLinearGradient(0, p.top, 0, p.bottom);
    g.addColorStop(0, rgb(mixRgb(shade, [250, 252, 255], name === 'grit' ? 0.05 : 0)));
    g.addColorStop(1, rgb(mixRgb(shade, [24, 26, 32], 0.1)));
    ctx.fillStyle = g;
    ctx.fillRect(L.innerLeft, p.top, width, p.bottom - p.top + (name === 'gravel' ? 1 : 0));
  }
}

/** The share of the decor's dead leaves that show, from the litter there is. */
const visibleLeafShare = (detritusGrams: number): number =>
  clamp(detritusGrams / ALPINE_BASELINE_DETRITUS_G, 0, 3) / 3 + (detritusGrams > 0 ? 0.1 : 0);

/** A few dead leaves and bits of old shoots on the organic layer; more of them as litter builds up. */
export function paintAlpineLitter(ctx: CanvasRenderingContext2D, L: JarLayout, decor: AlpineDecor, state: TerrariumState): void {
  if (state.detritusGrams <= 0) return;
  const s = L.scale;
  const visible = visibleLeafShare(state.detritusGrams);
  const thickness = alpineLitterCm(state.detritusGrams);
  // A thin, dark mat first…
  ctx.fillStyle = rgb([58, 44, 34], 0.55);
  ctx.fillRect(L.innerLeft, L.surfaceY - thickness * 0.5 * s, L.innerRight - L.innerLeft, thickness * 0.5 * s + 1);
  // …then the leaves on it.
  const y = L.surfaceY - thickness * 0.35 * s;
  for (let tone = 0; tone < ALPINE_COLOR.leaf.length; tone++) {
    ctx.fillStyle = rgb(ALPINE_COLOR.leaf[tone]!);
    ctx.beginPath();
    for (const leaf of decor.leaves) {
      if (leaf.tone !== tone || leaf.threshold > visible) continue;
      const x = L.innerLeft + leaf.x * s;
      const rx = (leaf.w * s) / 2;
      const ry = Math.max(0.6, (leaf.h * s) / 2);
      ctx.moveTo(x + rx * Math.cos(leaf.angle), y + rx * Math.sin(leaf.angle));
      ctx.ellipse(x, y, rx, ry, leaf.angle, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

/**
 * The cushion plant seen from the side: a low dome packed with tiny shoots,
 * deep green when turgid, duller and a little flatter as it wilts.
 */
export function paintCushion(ctx: CanvasRenderingContext2D, L: JarLayout, decor: AlpineDecor, state: TerrariumState): void {
  const cushion = habitatFor(state).cushion;
  if (!cushion || cushion.scale <= 0.02) return;
  const s = L.scale;
  const x = (cm: number): number => L.innerLeft + cm * s;
  const y = (cm: number): number => L.surfaceY - cm * s;
  const wilt = clamp(1 - cushion.turgor, 0, 1);
  const anoxic = state.healthStatus === 'lethal_anoxia';
  const tone = (key: 'dark' | 'mid' | 'light'): Rgb => {
    let c = mixRgb(ALPINE_COLOR.cushionFresh[key], ALPINE_COLOR.cushionWilted[key], wilt);
    if (anoxic) c = mixRgb(c, [112, 116, 108], 0.3);
    return c;
  };

  // A soft shadow where it sits, to the right, away from the window.
  ctx.fillStyle = 'rgba(24,28,36,0.22)';
  ctx.beginPath();
  ctx.ellipse(x(cushion.x + 0.2), y(0.02), (cushion.halfWidth + 0.15) * s, 0.13 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // The dome, in shadow inside.
  ctx.beginPath();
  ctx.moveTo(x(cushion.x - cushion.halfWidth), y(0));
  for (let t = -1; t <= 1.0001; t += 0.05) {
    const cm = cushion.x + t * cushion.halfWidth;
    ctx.lineTo(x(cm), y(cushionTopAt(cushion, cm)));
  }
  ctx.lineTo(x(cushion.x + cushion.halfWidth), y(0));
  ctx.closePath();
  const body = ctx.createLinearGradient(0, y(domeHeight(cushion)), 0, y(0));
  body.addColorStop(0, rgb(tone('mid')));
  body.addColorStop(1, rgb(mixRgb(tone('dark'), [20, 24, 20], 0.35)));
  ctx.fillStyle = body;
  ctx.fill();

  // The shoots: the dark core, then the lit skin, each shade in one pass.
  const fills: ReadonlyArray<readonly [boolean, 0 | 1 | 2, Rgb]> = [
    [false, 0, mixRgb(tone('dark'), tone('mid'), 0.3)],
    [true, 1, tone('mid')],
    [true, 2, mixRgb(tone('mid'), tone('light'), 0.55)],
  ];
  for (const [outer, shade, colour] of fills) {
    ctx.fillStyle = rgb(colour);
    ctx.beginPath();
    for (const shoot of decor.shoots) {
      if (shoot.outer !== outer || (outer && shoot.tone !== shade)) continue;
      const p = shootAt(cushion, shoot);
      const r = Math.max(0.6, p.r * s);
      ctx.moveTo(x(p.x) + r, y(p.y));
      ctx.arc(x(p.x), y(p.y), r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  // Each outer shoot's tip catches the light, up and to the left.
  ctx.fillStyle = rgb(tone('light'), 0.75 - 0.3 * wilt);
  ctx.beginPath();
  for (const shoot of decor.shoots) {
    if (!shoot.outer) continue;
    const p = shootAt(cushion, shoot);
    const r = Math.max(0.5, p.r * 0.42 * s);
    const cx = x(p.x) - p.r * 0.32 * s;
    const cy = y(p.y) - p.r * 0.38 * s;
    ctx.moveTo(cx + r, cy);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

/** What the label column says about the alpine jar's plant, stone and layers (y in canvas px). */
export function alpineLabelItems(L: JarLayout, jar: JarType, state: TerrariumState): Array<{ y: number; title: string; sub: string }> {
  const s = L.scale;
  const items: Array<{ y: number; title: string; sub: string }> = [];
  const cushion = habitatFor(state).cushion;
  if (cushion) {
    items.push({ y: L.surfaceY - domeHeight(cushion) * 0.6 * s, title: 'Cushion plant', sub: `${state.mossBiomassGrams.toFixed(2)} g` });
  }
  if (jar.lichenStone) {
    items.push({ y: L.surfaceY - jar.lichenStone.heightCm * 0.5 * s, title: 'Lichen-crusted stone', sub: 'scenery' });
  }
  items.push({ y: L.surfaceY - 0.08 * s, title: 'Leaf litter', sub: `${state.detritusGrams.toFixed(2)} g` });
  for (const p of strataPx(L, jar).reverse()) {
    const name = p.stratum.name;
    items.push({
      y: (p.top + p.bottom) / 2,
      title: name === 'organic' ? 'Organic layer' : name === 'grit' ? 'Grit' : 'Gravel',
      sub: name === 'organic' ? 'thin and dark' : name === 'grit' ? 'gritty mineral soil' : 'drains the grit',
    });
  }
  return items;
}
