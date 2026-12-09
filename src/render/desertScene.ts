/**
 * Latimer's Jar — the desert jar's scene.
 *
 * Painted with the same approach as the moss jar (jarCanvas.ts): a static
 * texture cached per resize (the gravel, sand and mineral-soil grain), and
 * slow-changing layers repainted with the environment (the layers' colour as
 * they wet, the water table, the burrow, a few dry leaves, the stone and the
 * succulent rosette). Everything is drawn unlit; the room's light is applied
 * over the whole jar afterwards, as for the moss jar.
 *
 * Geometry comes from the jar type (strata, stone, burrow, plant), so what is
 * drawn agrees with the hydrology and with where the woodlouse walks.
 */
import { succulentHydration, type TerrariumState } from '../simulation/engine';
import { desertLitterCm, hydraulicStrata, rosetteScale, type Hydrology, type Stratum } from '../simulation/habitat';
import type { JarType, SucculentPlant } from '../simulation/jarTypes';
import { STONE_SHOULDER_CM, burrowFloorAt, shelterFor, stoneTopAt, type HabitatShelter } from './habitat';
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

export const DESERT_COLOR = {
  mineralDry: [168, 116, 80] as Rgb,
  mineralWet: [92, 60, 42] as Rgb,
  sandDry: [228, 206, 166] as Rgb,
  sandWet: [170, 140, 100] as Rgb,
  gravelBedDry: [162, 150, 132] as Rgb,
  gravelBedWet: [104, 96, 86] as Rgb,
  pebbles: [
    [176, 168, 156],
    [204, 192, 170],
    [146, 138, 128],
    [190, 162, 128],
    [126, 120, 114],
    [214, 206, 192],
  ] as Rgb[],
  burrow: [58, 44, 32] as Rgb,
  burrowDeep: [30, 22, 16] as Rgb,
  leaf: [
    [176, 150, 108],
    [150, 124, 88],
    [196, 174, 132],
  ] as Rgb[],
  stone: [150, 140, 128] as Rgb,
  stoneLight: [196, 188, 174] as Rgb,
  stoneDark: [92, 86, 78] as Rgb,
  /** A glaucous, blue-green rosette… */
  leafFresh: { dark: [54, 96, 86] as Rgb, mid: [98, 148, 132] as Rgb, light: [170, 206, 190] as Rgb },
  /** …that yellows and greys as its water store runs down… */
  leafParched: { dark: [104, 98, 66] as Rgb, mid: [150, 140, 96] as Rgb, light: [204, 194, 148] as Rgb },
  /** …and blushes red at the tips under stress. */
  leafTip: [184, 84, 66] as Rgb,
  /** The light of a dry, sunny room: warmer by day and at dawn than the moss jar's. */
  tintDay: [255, 244, 224] as Rgb,
  tintDawn: [255, 184, 124] as Rgb,
  /** A woodlouse a little browner than the moss jar's pill bugs, as Armadillo officinalis is. */
  isopod: [134, 122, 110] as Rgb,
  isopodShade: [74, 64, 56] as Rgb,
};

// ─── Decoration ──────────────────────────────────────────────────────────────

/** Everything in centimetres, so it survives resizes unchanged. */
export interface DesertDecor {
  /** Pebbles of the gravel top-dressing: centre (x across, d down from the surface), radii, turn, colour. */
  readonly pebbles: ReadonlyArray<{ x: number; d: number; rx: number; ry: number; angle: number; tone: number }>;
  /** Sand grains: x across, d down from the top of the sand. */
  readonly sand: ReadonlyArray<{ x: number; d: number; r: number; tone: number }>;
  /** Grit and crumbs in the mineral soil: x across, d down from its top. */
  readonly grit: ReadonlyArray<{ x: number; d: number; r: number; tone: number }>;
  /** Faint bedding lines in the sand (d down from its top). */
  readonly bedding: ReadonlyArray<{ d: number; x0: number; x1: number; wave: number }>;
  /** Dry leaves lying on the gravel. */
  readonly leaves: ReadonlyArray<{ x: number; w: number; h: number; angle: number; tone: number; threshold: number }>;
  /** Speckles on the stone's face (u across, v up, 0–1). */
  readonly stoneSpecks: ReadonlyArray<{ u: number; v: number; r: number; dark: boolean }>;
  /** The rosette's leaves, back to front. */
  readonly rosette: ReadonlyArray<RosetteLeaf>;
}

/** One fleshy leaf of the rosette, seen from the side. */
export interface RosetteLeaf {
  /** Lean from upright (radians; negative to the left). */
  readonly lean: number;
  /** Length and thickness as shares of the rosette's height. */
  readonly length: number;
  readonly width: number;
  /** Where it springs from the stem (cm across, from the centre; cm up). */
  readonly baseX: number;
  readonly baseY: number;
  /** 0 behind, 1 at the sides, 2 in front: back leaves are drawn darker. */
  readonly tier: 0 | 1 | 2;
}

export function buildDesertDecor(jar: JarType): DesertDecor {
  const rand = mulberry32(0xde5e27);
  const strata = hydraulicStrata(jar);
  const width = 9.5;
  const gravel = strata.find((s) => s.name === 'gravel');
  const sandStratum = strata.find((s) => s.name === 'sand');
  const mineral = strata.find((s) => s.name === 'mineral');
  const gravelCm = gravel?.thicknessCm ?? 1.2;
  const sandCm = sandStratum?.thicknessCm ?? 4.6;
  const mineralCm = mineral?.thicknessCm ?? 1.2;

  // Gravel: rows of rounded pebbles packed down from the surface.
  const pebbles: Array<DesertDecor['pebbles'][number]> = [];
  for (let d = 0.12; d < gravelCm + 0.15; d += 0.21) {
    for (let x = -0.1; x < width + 0.2; ) {
      const rx = 0.1 + rand() * 0.13;
      pebbles.push({
        x: x + rx,
        d: d + (rand() - 0.5) * 0.1,
        rx,
        ry: rx * (0.62 + rand() * 0.3),
        angle: (rand() - 0.5) * 0.8,
        tone: Math.floor(rand() * DESERT_COLOR.pebbles.length),
      });
      x += rx * (1.55 + rand() * 0.5);
    }
  }

  const sand = Array.from({ length: 900 }, () => ({
    x: rand() * width,
    d: rand() * sandCm,
    r: 0.012 + rand() ** 3 * 0.04,
    tone: rand(),
  }));

  const grit = Array.from({ length: 220 }, () => ({
    x: rand() * width,
    d: rand() * mineralCm,
    r: 0.02 + rand() ** 3 * 0.07,
    tone: rand(),
  }));

  const bedding = Array.from({ length: 7 }, (_, i) => ({
    d: ((i + 0.5 + (rand() - 0.5) * 0.6) / 7) * sandCm,
    x0: rand() * 2,
    x1: width - rand() * 2,
    wave: rand() * Math.PI * 2,
  }));

  const leaves = Array.from({ length: 18 }, () => ({
    x: 0.3 + rand() * (width - 0.6),
    w: 0.22 + rand() * 0.3,
    h: 0.05 + rand() * 0.06,
    angle: (rand() - 0.5) * 0.6,
    tone: Math.floor(rand() * DESERT_COLOR.leaf.length),
    threshold: rand(),
  }));

  const stoneSpecks = Array.from({ length: 70 }, () => ({
    u: rand(),
    v: rand(),
    r: 0.015 + rand() * 0.04,
    dark: rand() < 0.6,
  }));

  // The rosette: outer leaves splayed low to each side, inner ones upright.
  const rosette: RosetteLeaf[] = [];
  // Broad, spoon-shaped leaves, as on an Echeveria: the outer ones splayed, the inner ones cupped upright.
  const whorls: ReadonlyArray<{ n: number; lean: number; length: number; width: number; tier: 0 | 1 | 2 }> = [
    { n: 4, lean: 1.22, length: 0.8, width: 0.34, tier: 0 },
    { n: 4, lean: 0.95, length: 0.8, width: 0.36, tier: 1 },
    { n: 4, lean: 0.55, length: 0.78, width: 0.34, tier: 1 },
    { n: 3, lean: 0.28, length: 0.74, width: 0.3, tier: 2 },
    { n: 2, lean: 0.06, length: 0.6, width: 0.26, tier: 2 },
  ];
  for (const whorl of whorls) {
    for (let i = 0; i < whorl.n; i++) {
      // Spread the whorl across both sides, foreshortening the ones that point at the viewer.
      const side = whorl.n === 1 ? 0 : (i / (whorl.n - 1)) * 2 - 1;
      const lean = side * whorl.lean + (rand() - 0.5) * 0.12;
      const foreshorten = 1 - 0.35 * (1 - Math.abs(side)) * (whorl.tier === 2 ? 0 : 1);
      rosette.push({
        lean,
        length: whorl.length * foreshorten * (0.92 + rand() * 0.12),
        width: whorl.width * (0.9 + rand() * 0.2),
        baseX: side * 0.12,
        baseY: whorl.tier === 0 ? 0.08 : whorl.tier === 1 ? 0.1 : 0.14,
        tier: whorl.tier,
      });
    }
  }
  // Within a tier, paint the outermost leaves first so the inner ones overlap them.
  rosette.sort((a, b) => a.tier - b.tier || Math.abs(b.lean) - Math.abs(a.lean));

  return { pebbles, sand, grit, bedding, leaves, stoneSpecks, rosette };
}

const DECOR = new Map<JarType['id'], DesertDecor>();

/** A jar type's decor, built once: the renderer and the field guide's hit test share it. */
export function desertDecorOf(jar: JarType): DesertDecor {
  let decor = DECOR.get(jar.id);
  if (!decor) {
    decor = buildDesertDecor(jar);
    DECOR.set(jar.id, decor);
  }
  return decor;
}

// ─── Strata in canvas pixels ─────────────────────────────────────────────────

export interface StratumPx {
  readonly stratum: Stratum;
  /** Top and bottom edges on the canvas (px). */
  readonly top: number;
  readonly bottom: number;
}

/** A jar's strata placed on the canvas, floor up. Pure. */
export function strataPx(L: JarLayout, jar: JarType): StratumPx[] {
  return hydraulicStrata(jar).map((stratum) => ({
    stratum,
    top: L.innerBottom - stratum.topCm * L.scale,
    bottom: L.innerBottom - stratum.bottomCm * L.scale,
  }));
}

function stratumPx(L: JarLayout, jar: JarType, name: Stratum['name']): StratumPx | null {
  return strataPx(L, jar).find((p) => p.stratum.name === name) ?? null;
}

// ─── Static texture (cached per resize) ──────────────────────────────────────

/** Grain of the three layers; the caller clips it to the cavity. */
export function paintDesertSubstrateTexture(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType, decor: DesertDecor): void {
  const s = L.scale;
  const sand = stratumPx(L, jar, 'sand');
  const mineral = stratumPx(L, jar, 'mineral');

  // Mineral soil: grit and darker crumbs.
  if (mineral) {
    for (const g of decor.grit) {
      const tone: Rgb = g.tone < 0.3 ? [214, 190, 160] : g.tone < 0.65 ? [128, 84, 56] : [70, 46, 30];
      ctx.fillStyle = rgb(tone, 0.7);
      ctx.beginPath();
      ctx.arc(L.innerLeft + g.x * s, mineral.top + g.d * s, Math.max(0.5, g.r * s), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sand: faint bedding, then fine light and dark grains.
  if (sand) {
    ctx.strokeStyle = rgb([150, 124, 88], 0.18);
    ctx.lineWidth = Math.max(0.6, 0.03 * s);
    ctx.beginPath();
    for (const b of decor.bedding) {
      const y = sand.top + b.d * s;
      ctx.moveTo(L.innerLeft + b.x0 * s, y);
      for (let x = b.x0; x <= b.x1; x += 0.5) {
        ctx.lineTo(L.innerLeft + x * s, y + Math.sin(x * 0.9 + b.wave) * 0.05 * s);
      }
    }
    ctx.stroke();
    for (const g of decor.sand) {
      const light = g.tone < 0.45;
      ctx.fillStyle = light ? rgb([250, 240, 216], 0.75) : g.tone < 0.8 ? rgb([168, 140, 100], 0.55) : rgb([96, 84, 72], 0.5);
      const r = Math.max(0.45, g.r * s);
      ctx.fillRect(L.innerLeft + g.x * s - r, sand.top + g.d * s - r, 2 * r, 2 * r);
    }
  }

  // Gravel: rounded pebbles with a soft highlight, packed under the surface.
  for (const p of decor.pebbles) {
    const x = L.innerLeft + p.x * s;
    const y = L.surfaceY + p.d * s;
    const rx = p.rx * s;
    const ry = p.ry * s;
    const base = DESERT_COLOR.pebbles[p.tone]!;
    const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, rx * 0.1, x, y, Math.max(rx, ry));
    g.addColorStop(0, rgb(mixRgb(base, [252, 248, 240], 0.45)));
    g.addColorStop(0.7, rgb(base));
    g.addColorStop(1, rgb(mixRgb(base, [60, 54, 48], 0.45)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, p.angle, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ─── Slow-changing layers (repainted with the environment) ───────────────────

/** How wet the layers look (0 dust-dry, 1 at field capacity and above). */
function wetness(jar: JarType, soilWaterMm: number): number {
  return clamp(soilWaterMm / jar.fieldCapacityMm, 0, 1) ** 0.8;
}

/** Each layer's colour, darkening as it wets. */
export function paintDesertSubstrateBase(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType, state: TerrariumState): void {
  const width = L.innerRight - L.innerLeft;
  const wet = wetness(jar, state.soilWaterMm);
  for (const p of strataPx(L, jar)) {
    const name = p.stratum.name;
    const [dry, damp] =
      name === 'mineral'
        ? [DESERT_COLOR.mineralDry, DESERT_COLOR.mineralWet]
        : name === 'sand'
          ? [DESERT_COLOR.sandDry, DESERT_COLOR.sandWet]
          : [DESERT_COLOR.gravelBedDry, DESERT_COLOR.gravelBedWet];
    // Sand shows its wetting most; gravel hardly holds any water.
    const shade = mixRgb(dry, damp, wet * (name === 'gravel' ? 0.5 : name === 'sand' ? 0.8 : 1));
    const g = ctx.createLinearGradient(0, p.top, 0, p.bottom);
    g.addColorStop(0, rgb(mixRgb(shade, [255, 250, 240], name === 'sand' ? 0.06 : 0)));
    g.addColorStop(1, rgb(mixRgb(shade, [40, 30, 20], 0.08)));
    ctx.fillStyle = g;
    ctx.fillRect(L.innerLeft, p.top, width, p.bottom - p.top + (name === 'mineral' ? 1 : 0));
  }
}

/** Free water below the table: wet layers read darker and cooler, the water itself shows in the gravel's voids. */
export function paintDesertSaturation(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType, water: Hydrology): void {
  if (water.tableCm <= 0) return;
  const s = L.scale;
  const width = L.innerRight - L.innerLeft;
  const table = Math.max(L.surfaceY, L.innerBottom - water.tableCm * s);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgb(176,176,190)';
  ctx.fillRect(L.innerLeft, table, width, L.innerBottom - table + 1);
  ctx.restore();
  for (const p of strataPx(L, jar)) {
    const top = Math.max(table, p.top);
    if (top >= p.bottom) continue;
    ctx.fillStyle = `rgba(52,128,186,${p.stratum.name === 'gravel' ? 0.28 : 0.12})`;
    ctx.fillRect(L.innerLeft, top, width, p.bottom - top + 1);
  }
  if (water.standingCm === 0) {
    ctx.fillStyle = 'rgba(214,238,250,0.55)';
    ctx.fillRect(L.innerLeft, table, width, Math.max(1, 0.04 * s));
  }
}

/** The scrape under the stone's edge, seen through the glass: the woodlouse's shelter (canvas px). */
export function burrowPath(ctx: CanvasRenderingContext2D, L: JarLayout, shelter: HabitatShelter): void {
  const s = L.scale;
  const x = (cm: number): number => L.innerLeft + cm * s;
  const y = (cm: number): number => L.surfaceY - cm * s;
  const end = shelter.burrowX1;
  const cap = Math.min(0.3, -shelter.burrowFloor);
  ctx.beginPath();
  ctx.moveTo(x(shelter.burrowX0 - 0.05), y(0.02));
  for (let cm = shelter.burrowX0; cm <= end - cap; cm += 0.05) ctx.lineTo(x(cm), y(burrowFloorAt(shelter, cm)));
  // A rounded blind end under the stone.
  ctx.quadraticCurveTo(x(end), y(shelter.burrowFloor), x(end), y(shelter.burrowFloor / 2));
  ctx.quadraticCurveTo(x(end), y(0), x(end - cap), y(0.02));
  ctx.lineTo(x(shelter.burrowX0 - 0.05), y(0.02));
  ctx.closePath();
}

export function paintBurrow(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType): void {
  const shelter = shelterFor(jar);
  if (!shelter) return;
  const s = L.scale;
  burrowPath(ctx, L, shelter);
  const g = ctx.createLinearGradient(L.innerLeft + shelter.burrowX0 * s, 0, L.innerLeft + shelter.burrowX1 * s, 0);
  g.addColorStop(0, rgb(DESERT_COLOR.burrow, 0.75));
  g.addColorStop(0.4, rgb(DESERT_COLOR.burrow, 0.92));
  g.addColorStop(1, rgb(DESERT_COLOR.burrowDeep, 0.96));
  ctx.fillStyle = g;
  ctx.fill();
  // A lip of loose grains along the floor.
  ctx.strokeStyle = rgb([196, 176, 140], 0.5);
  ctx.lineWidth = Math.max(0.6, 0.035 * s);
  ctx.beginPath();
  for (let cm = shelter.burrowX0; cm <= shelter.burrowX1 - 0.3; cm += 0.05) {
    const px = L.innerLeft + cm * s;
    const py = L.surfaceY - burrowFloorAt(shelter, cm) * s;
    if (cm === shelter.burrowX0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

/** The share of the decor's dry leaves that show, from the litter there is. */
const visibleLeafShare = (detritusGrams: number): number => clamp(detritusGrams / 0.3, 0, 3) / 3 + (detritusGrams > 0 ? 0.08 : 0);

/** A dry leaf as drawn: centre, half-length, half-thickness and turn (canvas px). */
export interface LitterLeafPx {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly angle: number;
  readonly tone: number;
}

/** The dry leaves showing on the gravel now: what is drawn, and what a guide tap finds. Pure. */
export function litterLeavesPx(L: JarLayout, decor: DesertDecor, detritusGrams: number): LitterLeafPx[] {
  const s = L.scale;
  const visible = visibleLeafShare(detritusGrams);
  const y = L.surfaceY - desertLitterCm(detritusGrams) * s * 0.4;
  return decor.leaves
    .filter((leaf) => leaf.threshold <= visible)
    .map((leaf) => ({
      x: L.innerLeft + leaf.x * s,
      y,
      rx: (leaf.w * s) / 2,
      ry: Math.max(0.6, (leaf.h * s) / 2),
      angle: leaf.angle,
      tone: leaf.tone,
    }));
}

/** A few dry leaves lying on the gravel; more of them as litter builds up. */
export function paintDesertLitter(ctx: CanvasRenderingContext2D, L: JarLayout, decor: DesertDecor, state: TerrariumState): void {
  const leaves = litterLeavesPx(L, decor, state.detritusGrams);
  for (let tone = 0; tone < DESERT_COLOR.leaf.length; tone++) {
    ctx.fillStyle = rgb(DESERT_COLOR.leaf[tone]!);
    ctx.beginPath();
    for (const leaf of leaves) {
      if (leaf.tone !== tone) continue;
      ctx.moveTo(leaf.x + leaf.rx * Math.cos(leaf.angle), leaf.y + leaf.rx * Math.sin(leaf.angle));
      ctx.ellipse(leaf.x, leaf.y, leaf.rx, leaf.ry, leaf.angle, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

/** The flat stone lying on the gravel, over the burrow's blind end. */
export function paintStone(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType, decor: DesertDecor): void {
  const shelter = shelterFor(jar);
  if (!shelter) return;
  const s = L.scale;
  const x = (cm: number): number => L.innerLeft + cm * s;
  const y = (cm: number): number => L.surfaceY - cm * s;
  const { stoneX0, stoneX1, stoneTop } = shelter;

  // Its shadow on the gravel to the right, away from the window light.
  ctx.fillStyle = 'rgba(40,30,20,0.22)';
  ctx.beginPath();
  ctx.ellipse(x((stoneX0 + stoneX1) / 2 + 0.25), y(0.02), ((stoneX1 - stoneX0) / 2 + 0.2) * s, 0.12 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x(stoneX0), y(0));
  for (let cm = stoneX0; cm <= stoneX1; cm += 0.05) ctx.lineTo(x(cm), y(stoneTopAt(shelter, cm)));
  ctx.lineTo(x(stoneX1), y(0));
  // The underside rests on the gravel, a little uneven.
  ctx.quadraticCurveTo(x((stoneX0 + stoneX1) / 2), y(-0.04), x(stoneX0), y(0));
  ctx.closePath();
  const body = ctx.createLinearGradient(0, y(stoneTop), 0, y(0));
  body.addColorStop(0, rgb(DESERT_COLOR.stoneLight));
  body.addColorStop(0.35, rgb(DESERT_COLOR.stone));
  body.addColorStop(1, rgb(DESERT_COLOR.stoneDark));
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();
  // Grain and a few darker flecks.
  for (const speck of decor.stoneSpecks) {
    ctx.fillStyle = speck.dark ? rgb([88, 80, 72], 0.5) : rgb([226, 220, 208], 0.55);
    ctx.beginPath();
    ctx.arc(x(stoneX0 + speck.u * (stoneX1 - stoneX0)), y(speck.v * stoneTop), Math.max(0.5, speck.r * s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // A bright upper edge, falling away over the rounded shoulders.
  ctx.strokeStyle = rgb([236, 230, 218], 0.7);
  ctx.lineWidth = Math.max(0.8, 0.04 * s);
  ctx.beginPath();
  const inset = STONE_SHOULDER_CM * 0.5;
  for (let cm = stoneX0 + inset; cm <= stoneX1 - inset; cm += 0.05) {
    const py = y(stoneTopAt(shelter, cm)) + 0.03 * s;
    if (cm === stoneX0 + inset) ctx.moveTo(x(cm), py);
    else ctx.lineTo(x(cm), py);
  }
  ctx.stroke();
}

/** How plump the leaves are drawn: thinner as the water store runs down. */
const leafPlumpness = (hydration: number): number => 0.55 + 0.45 * clamp(hydration, 0, 1);

/** The leaf's outline as drawn, as (u along, v across) control points of its four curves, start included. */
const LEAF_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [0, -0.3],
  [0.25, -0.75],
  [0.45, -1.05],
  [0.68, -1],
  [0.86, -0.95],
  [0.95, -0.45],
  [1, 0],
  [0.95, 0.45],
  [0.86, 0.95],
  [0.68, 1],
  [0.45, 1.05],
  [0.25, 0.75],
  [0, 0.3],
];

/**
 * Where one leaf lies now (canvas px): the point `u` of its length out from
 * the stem and `v` half-widths across it. Outer leaves sag a little, and all
 * thin, as the water store runs down.
 */
function leafFrame(L: JarLayout, plant: SucculentPlant, look: RosetteLook, leaf: RosetteLeaf): (u: number, v: number) => [number, number] {
  const s = L.scale;
  const plump = leafPlumpness(look.hydration);
  const height = plant.heightCm * look.scale * s;
  const length = leaf.length * height;
  const half = leaf.width * height * 0.5 * plump;
  const bx = L.innerLeft + plant.xCm * s + leaf.baseX * s * look.scale;
  const by = L.surfaceY - leaf.baseY * s * look.scale;
  const lean = leaf.lean * (1 + (1 - plump) * 0.12);
  const dx = Math.sin(lean);
  const dy = -Math.cos(lean);
  const nx = -dy;
  const ny = dx;
  return (u, v) => [bx + dx * length * u + nx * half * v, by + dy * length * u + ny * half * v];
}

/** The convex hull of a set of points, anticlockwise on screen. Pure. */
function convexHull(points: ReadonlyArray<readonly [number, number]>): Array<readonly [number, number]> {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<readonly [number, number]> = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Array<readonly [number, number]> = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * The rosette's outline as drawn now (canvas px): the hull round every leaf's
 * curves, which holds the leaves and the narrow gaps between them. Empty when
 * there is no plant to see. Pure.
 */
export function rosetteOutline(L: JarLayout, jar: JarType, decor: DesertDecor, state: TerrariumState): Array<readonly [number, number]> {
  if (jar.plant.kind !== 'succulent' || state.succulentDryGrams <= 0) return [];
  const look = rosetteLook(jar, state);
  if (look.scale <= 0.02) return [];
  const points: Array<readonly [number, number]> = [];
  for (const leaf of decor.rosette) {
    const at = leafFrame(L, jar.plant, look, leaf);
    for (const [u, v] of LEAF_OUTLINE) points.push(at(u, v));
  }
  return convexHull(points);
}

/**
 * The stone and the burrow under its edge as one outline (canvas px): in
 * along the burrow's floor to its blind end, back under the stone to its far
 * end, and over its top. Pure.
 */
export function shelterOutline(L: JarLayout, shelter: HabitatShelter): Array<readonly [number, number]> {
  const s = L.scale;
  const x = (cm: number): number => L.innerLeft + cm * s;
  const y = (cm: number): number => L.surfaceY - cm * s;
  const points: Array<readonly [number, number]> = [[x(shelter.burrowX0 - 0.05), y(0)]];
  for (let cm = shelter.burrowX0; cm < shelter.burrowX1; cm += 0.1) points.push([x(cm), y(burrowFloorAt(shelter, cm))]);
  points.push([x(shelter.burrowX1), y(shelter.burrowFloor)], [x(shelter.burrowX1), y(0)], [x(shelter.stoneX1), y(0)]);
  for (let cm = shelter.stoneX1; cm > shelter.stoneX0; cm -= 0.1) points.push([x(cm), y(stoneTopAt(shelter, cm))]);
  points.push([x(shelter.stoneX0), y(0)]);
  return points;
}

/** How the rosette looks now: its leaves' colour and plumpness. */
export interface RosetteLook {
  readonly scale: number;
  readonly hydration: number;
}

export function rosetteLook(jar: JarType, state: TerrariumState): RosetteLook {
  const plant = jar.plant as SucculentPlant;
  const hydration = succulentHydration(state, plant);
  return { scale: rosetteScale(state.succulentDryGrams, hydration), hydration };
}

/**
 * The succulent seen from the side: fleshy, pointed leaves fanning out of a
 * short stem, plump and blue-green when its store is full, thinner, duller and
 * red-tipped as it draws the store down.
 */
export function paintRosette(ctx: CanvasRenderingContext2D, L: JarLayout, jar: JarType, decor: DesertDecor, state: TerrariumState): void {
  if (jar.plant.kind !== 'succulent' || state.succulentDryGrams <= 0) return;
  const plant = jar.plant;
  const s = L.scale;
  const { scale, hydration } = rosetteLook(jar, state);
  if (scale <= 0.02) return;
  const cx = L.innerLeft + plant.xCm * s;
  const ground = L.surfaceY;
  const parched = clamp((0.7 - hydration) / 0.6, 0, 1);
  const anoxic = state.healthStatus === 'lethal_anoxia';
  const tone = (key: 'dark' | 'mid' | 'light'): Rgb => {
    let c = mixRgb(DESERT_COLOR.leafFresh[key], DESERT_COLOR.leafParched[key], parched);
    if (anoxic) c = mixRgb(c, [116, 116, 104], 0.3);
    return c;
  };
  const plump = leafPlumpness(hydration);

  // A soft shadow where it sits on the gravel.
  ctx.fillStyle = 'rgba(40,30,20,0.2)';
  ctx.beginPath();
  ctx.ellipse(cx + 0.15 * s, ground - 0.02 * s, plant.widthCm * 0.42 * scale * s, 0.13 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  const tiers: ReadonlyArray<readonly [Rgb, Rgb]> = [
    [tone('dark'), mixRgb(tone('dark'), tone('mid'), 0.5)],
    [mixRgb(tone('dark'), tone('mid'), 0.6), tone('mid')],
    [tone('mid'), mixRgb(tone('mid'), tone('light'), 0.6)],
  ];
  const tipColor = mixRgb(tone('mid'), DESERT_COLOR.leafTip, 0.3 + 0.6 * parched);
  const outline = rgb(mixRgb(tone('dark'), [30, 40, 36], 0.4), 0.55);
  for (const leaf of decor.rosette) {
    const [base, edge] = tiers[leaf.tier]!;
    const at = leafFrame(L, plant, { scale, hydration }, leaf);
    const g = ctx.createLinearGradient(...at(0, 0), ...at(1, 0));
    g.addColorStop(0, rgb(base));
    g.addColorStop(0.75, rgb(edge));
    g.addColorStop(1, rgb(tipColor));
    ctx.fillStyle = g;
    // Narrow at the stem, widest two-thirds out, rounding off to a short point.
    ctx.beginPath();
    ctx.moveTo(...at(0, -0.3));
    ctx.bezierCurveTo(...at(0.25, -0.75), ...at(0.45, -1.05), ...at(0.68, -1));
    ctx.bezierCurveTo(...at(0.86, -0.95), ...at(0.95, -0.45), ...at(1, 0));
    ctx.bezierCurveTo(...at(0.95, 0.45), ...at(0.86, 0.95), ...at(0.68, 1));
    ctx.bezierCurveTo(...at(0.45, 1.05), ...at(0.25, 0.75), ...at(0, 0.3));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.5, 0.018 * s);
    ctx.stroke();
    // The waxy bloom catches the light along the upper flank.
    ctx.strokeStyle = rgb(tone('light'), 0.3 + 0.3 * plump);
    ctx.lineWidth = Math.max(0.6, 0.03 * s);
    const flank = leaf.lean < 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(...at(0.12, 0.4 * flank));
    ctx.bezierCurveTo(...at(0.35, 0.75 * flank), ...at(0.6, 0.8 * flank), ...at(0.85, 0.55 * flank));
    ctx.stroke();
  }
}

/** The lowest the dew reaches on the glass in the desert jar: just over the gravel, or the water line. */
export const DESERT_DEW_FLOOR_CM = 0.5;

/** What the label column says about the desert jar's layers and plant (y in canvas px). */
export function desertLabelItems(L: JarLayout, jar: JarType, state: TerrariumState): Array<{ y: number; title: string; sub: string }> {
  const s = L.scale;
  const items: Array<{ y: number; title: string; sub: string }> = [];
  const plant = jar.plant;
  if (plant.kind === 'succulent') {
    const { scale, hydration } = rosetteLook(jar, state);
    items.push({
      y: L.surfaceY - plant.heightCm * scale * 0.6 * s,
      title: 'Succulent',
      sub: `${state.succulentDryGrams.toFixed(2)} g · leaves ${Math.round(hydration * 100)} % full`,
    });
  }
  const shelter = shelterFor(jar);
  if (shelter) items.push({ y: L.surfaceY - shelter.stoneTop * 0.5 * s, title: 'Flat stone', sub: 'a burrow beneath' });
  for (const p of strataPx(L, jar).reverse()) {
    const name = p.stratum.name;
    items.push({
      y: (p.top + p.bottom) / 2,
      title: name === 'gravel' ? 'Gravel' : name === 'sand' ? 'Sand' : 'Mineral soil',
      sub: name === 'gravel' ? 'top dressing' : name === 'sand' ? 'drains fast' : 'thin and gritty',
    });
  }
  return items;
}
