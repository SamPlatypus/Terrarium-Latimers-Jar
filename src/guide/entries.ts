/**
 * Latimer's Jar — every word of the field guide.
 *
 * Each card has three parts:
 *  - "What it is": two to four short sentences of real-world science for a
 *    reader of about ten, each at most 20 words, explaining any unusual term
 *    in the same sentence. Every claim is listed, with its confidence, in
 *    docs/FIELD_GUIDE_FACTS.md; numbers appear only where that file rates the
 *    claim high.
 *  - "Right now": built afresh from the simulation each time it is read.
 *  - "In this model": one or two sentences, one of them quoted word for word
 *    from the README's list of simplifications.
 *
 * Coma-safe wording: nothing a living animal's card can show (active, torpid,
 * in an anoxic coma, or under water) says it is dead or dying; only a drowned
 * pill bug's card says "drowned". An anoxic coma is reversible here, and only
 * drowning is for good.
 */
import {
  CO2_COMPENSATION_PPM,
  DECOMPOSITION_MOIST_OPTIMUM_MM,
  HYPOXIC_TORPOR_ENTER_O2_PPM,
  HYPOXIC_TORPOR_EXIT_O2_PPM,
  ISOPOD_DROWNING_MINUTES,
  LETHAL_ANOXIA_EXIT_O2_PPM,
  ROOM_AIR_CO2_PPM,
  WILTING_POINT_MM,
} from '../simulation/constants';
import { decomposerMoisture, mossTurgor, type Environment, type TerrariumState } from '../simulation/engine';
import { hydrologyOf, livingLayer, submergedFraction, type Hydrology } from '../simulation/habitat';
import { ISOPOD_GLASS_REACH_CM, type FaunaWorld, type Isopod, type Springtail } from '../render/fauna';
import type { Habitat } from '../render/habitat';

// ─── What can be looked up ───────────────────────────────────────────────────

export type GuideEntryId = 'pillbug' | 'springtail' | 'moss' | 'litter' | 'soil' | 'drainage' | 'water' | 'dew' | 'air' | 'cork';
export type AnimalEntryId = 'pillbug' | 'springtail';
export type PlaceEntryId = Exclude<GuideEntryId, AnimalEntryId>;

/** What a card is about: a particular animal (followed by its id), or a part of the jar. */
export type GuideTarget = { readonly entry: AnimalEntryId; readonly id: number } | { readonly entry: PlaceEntryId };

/** Index order: the animals, then the jar from the top of the living layer down, then the air and the cork. */
export const GUIDE_ORDER: readonly GuideEntryId[] = ['pillbug', 'springtail', 'moss', 'litter', 'water', 'soil', 'drainage', 'dew', 'air', 'cork'];

export function isAnimal(target: GuideTarget): target is { readonly entry: AnimalEntryId; readonly id: number } {
  return target.entry === 'pillbug' || target.entry === 'springtail';
}

export function targetKey(target: GuideTarget): string {
  return isAnimal(target) ? `${target.entry}:${target.id}` : target.entry;
}

export interface ModelNote {
  /** One or two sentences. */
  readonly sentences: readonly string[];
  /** The sentence taken word for word from the README's Simplifications list. */
  readonly quote: string;
}

export interface GuideEntry {
  /** Card title and index label (animals add their number). */
  readonly name: string;
  /** "What it is": two to four sentences, each at most 20 words. */
  readonly what: readonly string[];
  /** "In this model". */
  readonly model: ModelNote;
}

const note = (quote: string, more?: string): ModelNote => ({ sentences: more ? [quote, more] : [quote], quote });

const FIXED_MASSES = 'Body masses are fixed: the animals eat exactly what they respire.';

export const GUIDE_ENTRIES: Readonly<Record<GuideEntryId, GuideEntry>> = {
  pillbug: {
    name: 'Pill bug',
    what: [
      'A pill bug is not an insect but a crustacean, from the same animal group as crabs and shrimps.',
      'It has fourteen legs, and when startled it rolls into a tight, armoured ball.',
      'It breathes through lung-like patches under its back end, which work only while damp, so it needs damp places.',
      'It feeds on rotting leaves and other decaying plant matter, helping to break it down.',
    ],
    model: note(FIXED_MASSES, 'In other words, the pill bugs never grow or have young.'),
  },
  springtail: {
    name: 'Springtail',
    what: [
      'Springtails are tiny six-legged animals, related to insects, that live in soil and leaf litter.',
      'Most have a forked spring, called a furcula, tucked under the body to fling them into the air.',
      'Many eat fungi, such as moulds, and decaying plant matter.',
      'Their skin repels water so well that many kinds can float on a water surface.',
    ],
    model: note(FIXED_MASSES, 'So the springtails never grow or have young, and there are always 30.'),
  },
  moss: {
    name: 'Moss',
    what: [
      'Moss is a small plant with no flowers or seeds.',
      'It spreads by spores, tiny specks as fine as dust that drift to new places.',
      'Like other plants, it uses light to turn carbon dioxide gas and water into food, giving off oxygen.',
      'It has no true roots, so most kinds soak up water all over their leaves and stems.',
    ],
    model: note(
      'Moss holds a fixed 4:1 water:dry ratio rather than drying and rewetting.',
      'Many real mosses can dry out almost completely and recover when watered again.',
    ),
  },
  litter: {
    name: 'Leaf litter',
    what: [
      'Leaf litter is the layer of fallen leaves and bits of old plants lying on the soil.',
      'Decomposers, tiny living things such as moulds and bacteria, slowly break it down.',
      'As they feed, decomposers use oxygen and give off carbon dioxide gas.',
      'This returns nutrients, the substances plants need to grow, to the soil.',
    ],
    model: note(
      'Under water, decomposition simply stops rather than turning anaerobic.',
      'Real flooded litter keeps rotting slowly without oxygen, giving off gases such as methane.',
    ),
  },
  water: {
    name: 'Standing water',
    what: [
      'This water sits on top because every pore below is full, or because dry peat repels water.',
      'Oxygen spreads through water about ten thousand times more slowly than through air.',
      'So moss, leaves and soil life under water can run short of oxygen.',
      'Water clings to clean glass, so its edge curves up the wall; this curve is called a meniscus.',
    ],
    model: note(
      'The soil never becomes water-repellent, however dry it gets: water stands on it only once every pore below is full.',
      'No CO₂ or O₂ dissolves in the soil water or the standing water.',
    ),
  },
  soil: {
    name: 'Soil',
    what: [
      'Potting soil like this is made mostly from plant fibres, and is full of tiny holes called pores.',
      'The pores hold both water and air, and the living things in soil need both.',
      'When water fills every pore, the soil is waterlogged, and oxygen reaches the life inside only very slowly.',
    ],
    model: note(
      'Aerobic metabolism only: no fermentation or methanogenesis.',
      'So when soil here is waterlogged, its decay simply stops instead of switching to ways that need no oxygen.',
    ),
  },
  drainage: {
    name: 'Drainage layers',
    what: [
      'At the bottom, a layer of clay balls leaves big gaps where extra water can collect.',
      'A sheet of mesh stops the soil from washing down between the balls.',
      'Many builders also add a thin layer of charcoal, though people disagree about how much it helps.',
      'Even with these layers, a sealed jar keeps every drop of water, so careful watering matters most.',
    ],
    model: note(
      'All four layers share one porosity, differing only in field capacity.',
      'So each has the same share of empty space, but holds on to a different amount of water.',
    ),
  },
  dew: {
    name: 'Dew on the glass',
    what: [
      'The warmer it is, the more water can stay as vapour: water as an invisible gas.',
      'On cool glass, some of that vapour turns back into liquid drops: this is condensation.',
      'When drops grow heavy enough, they run down the glass, carrying water back to the soil.',
      'In a sealed jar, water goes round and round like this, in a tiny water cycle.',
    ],
    model: note(
      'Temperatures are prescribed by time of day; room air for venting is a constant 20 °C.',
      'So the glass cools and warms on the same daily rhythm, whatever the weather.',
    ),
  },
  air: {
    name: 'Air',
    what: [
      'The space above the soil, called the headspace, is full of air: a mix of invisible gases.',
      'Fresh air is about one-fifth oxygen, the gas animals and plants use to get energy from food.',
      'In a sealed jar, plants like the moss put back the oxygen that animals and rotting leaves use up.',
    ],
    model: note(
      'The air space is re-measured only at a pour, a syphon or a seal toggle.',
      'In between, its size stays the same even if a little water evaporates or condenses.',
    ),
  },
  cork: {
    name: 'Cork',
    what: [
      'Cork is the light, springy bark of the cork oak tree.',
      'It is peeled off the living tree, and new bark grows back, ready to harvest again in about nine years.',
      'It is full of tiny air-filled cells, so it squashes to fit a jar’s neck tightly.',
      'With the cork out, air and moisture can drift in and out of the jar.',
    ],
    model: note(
      'The cork seals perfectly: no gas or vapour crosses it while it is in.',
      'Real corks let tiny amounts of gas creep through, very slowly.',
    ),
  },
};

/** "In this model" for a pill bug that has drowned. */
export const DROWNED_MODEL: ModelNote = note(
  'A drowned pill bug stops respiring, but its body is not added to the detritus.',
  'In a real jar, its body would slowly rot and feed the soil.',
);

/** Labels and messages around the cards. */
export const GUIDE_UI = {
  toggle: 'Guide',
  toggleTitle: 'Field guide (G)',
  what: 'What it is',
  now: 'Right now',
  model: 'In this model',
  close: 'Close card',
  also: 'Also here:',
  index: 'Guide index',
  indexHint: 'Open a card about any part of the jar.',
  on: 'Guide on: tap anything in the jar, or use the Guide index, to read about it.',
  off: 'Guide off.',
} as const;

// ─── Right now ───────────────────────────────────────────────────────────────

/** Everything "Right now" reads. Always the live jar, never text kept from before. */
export interface GuideSnapshot {
  readonly state: TerrariumState;
  readonly sealed: boolean;
  /** The placement's light multiplier (0 = a dark cupboard). */
  readonly lightLevel: number;
  /** The forcing at this moment: daylight and temperatures. */
  readonly env: Environment;
  readonly world: FaunaWorld;
  readonly habitat: Habitat;
}

export interface LiveText {
  /** The visible "Right now" paragraph. */
  readonly text: string;
  /** The state category: only a change in it is announced, never a change in a number. */
  readonly category: string;
  /** What to announce when the category changes. */
  readonly announcement: string;
}

const live = (text: string, category: string, announcement: string): LiveText => ({ text, category, announcement });
const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const percent = (ppm: number): string => `${(ppm / 1e4).toFixed(1)} %`;
const ppm = (value: number): string => `${int.format(value)} ppm`;
const cm = (value: number): string => `${Math.abs(value).toFixed(1)} cm`;
const ml = (value: number): string => `${value < 10 ? value.toFixed(1) : int.format(value)} mL`;
const celsius = (value: number): string => `${value.toFixed(1)} °C`;
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "34 minutes", "1 hour 26 minutes". */
export function duration(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  if (m < 1) return 'less than a minute';
  if (m < 60) return plural(m, 'minute', 'minutes');
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? plural(h, 'hour', 'hours') : `${plural(h, 'hour', 'hours')} ${plural(rest, 'minute', 'minutes')}`;
}

const HYPOXIA = HYPOXIC_TORPOR_ENTER_O2_PPM / 1e4;
const RECOVERY = HYPOXIC_TORPOR_EXIT_O2_PPM / 1e4;
const WAKING = LETHAL_ANOXIA_EXIT_O2_PPM / 1e4;

const HEALTH = { optimal: 'active', hypoxic_torpor: 'torpor', lethal_anoxia: 'coma' } as const;
const HEALTH_WORDS = { active: 'active', torpor: 'in torpor', coma: 'in an anoxic coma' } as const;

/** How the air is treating an animal, in words that never call a coma anything worse. */
function animalAir(state: TerrariumState): string {
  const o2 = percent(state.o2Ppm);
  switch (state.healthStatus) {
    case 'optimal':
      return `Oxygen is ${o2} of the air: ${state.o2Ppm >= 150_000 ? 'plenty' : 'still enough'} to stay active.`;
    case 'hypoxic_torpor':
      return `Oxygen is only ${o2}, below the ${HYPOXIA} % needed to stay active, so it has gone still in torpor to save energy. It will wake once oxygen passes ${RECOVERY} %.`;
    case 'lethal_anoxia':
      return `Oxygen is only ${o2}, so it is in an anoxic coma: still, and not breathing. It can recover once oxygen passes ${WAKING} %.`;
  }
}

const ISOPOD_DOING: Partial<Record<Isopod['mode'], string>> = {
  fleeing: 'The water is rising, so it is scrambling towards the glass.',
  climbing: 'It is climbing the glass to keep above the rising water.',
  descending: 'The water has gone down, so it is climbing back down the glass.',
  curled: 'Something startled it, so it has rolled into a ball. It will unroll in a few minutes.',
  uncurling: 'It is slowly unrolling after being startled.',
  walking: 'It is crawling over the leaf litter, looking for food.',
};

function pillBugNow(iso: Isopod, title: string, snap: GuideSnapshot): LiveText {
  const { state } = snap;
  if (iso.mode === 'drowned') {
    return live(
      `It drowned after ${duration(ISOPOD_DROWNING_MINUTES)} under water. Unlike an anoxic coma, drowning cannot be undone: it will not move again.`,
      'drowned',
      `${title}: drowned.`,
    );
  }
  const health = HEALTH[state.healthStatus];
  const air = animalAir(state);
  if (iso.submerged > 0) {
    return live(
      `${iso.wall !== 0 ? 'The water has risen over it on the glass' : 'It is under water'}, and pill bugs breathe air. ` +
        `It has been under for ${duration(iso.submerged)}. In this model a pill bug can last ${duration(ISOPOD_DROWNING_MINUTES)} under water, ` +
        `so it needs air within ${duration(ISOPOD_DROWNING_MINUTES - iso.submerged)}. Syphoning water out would help.${health === 'active' ? '' : ` ${air}`}`,
      'underwater',
      `${title}: under water.`,
    );
  }
  if (health !== 'active') {
    return live(
      `${health === 'coma' ? 'It is lying still on its back' : 'It has rolled up'} in the leaf litter. ${air}`,
      health,
      `${title}: ${HEALTH_WORDS[health]}.`,
    );
  }
  let doing = ISOPOD_DOING[iso.mode];
  if (iso.mode === 'clinging') {
    const top = iso.y >= ISOPOD_GLASS_REACH_CM - 0.05 ? ', as high as it can grip' : '';
    doing = `It is clinging to the glass ${cm(iso.y - snap.habitat.waterLevel)} above the water${top}.`;
  }
  doing ??=
    snap.env.daylight * snap.lightLevel > 0.3
      ? 'It is resting in the leaf litter. Pill bugs hide from bright light and come out when it is dim.'
      : 'It is resting in the leaf litter.';
  const escaping = iso.mode === 'fleeing' || iso.mode === 'climbing' || iso.mode === 'clinging' || iso.mode === 'descending';
  return live(`${doing} ${air}`, escaping ? 'escaping' : 'active', `${title}: ${escaping ? 'escaping the water' : 'active'}.`);
}

function springtailNow(st: Springtail, title: string, snap: GuideSnapshot): LiveText {
  const { state } = snap;
  const rafting = st.zone === 'water';
  const afloat = snap.world.springtails.filter((other) => other.zone === 'water').length;
  const place = rafting
    ? `Water covers its home, so it floats on the surface, kept dry by its water-repelling skin. ${plural(afloat, 'springtail is', 'springtails are')} afloat.`
    : st.zone === 'soil'
      ? 'It is down in the soil, among the air-filled pores.'
      : st.zone === 'glass'
        ? 'It is on the glass wall.'
        : 'It is on the moss and leaf litter.';
  const health = HEALTH[state.healthStatus];
  const category = health === 'active' && rafting ? 'rafting' : health;
  return live(
    `${st.hop ? 'It just sprang into the air with its furcula! ' : ''}${place} ${animalAir(state)}`,
    category,
    `${title}: ${category === 'rafting' ? 'floating on the water' : HEALTH_WORDS[health]}.`,
  );
}

function mossNow(snap: GuideSnapshot, water: Hydrology): LiveText {
  const { state } = snap;
  const layer = livingLayer(state.detritusGrams, state.mossBiomassGrams);
  const under = water.standingCm > 0 ? submergedFraction(water.standingCm, layer.mossBaseCm, layer.canopyTopCm) : 0;
  const amount = ` There are ${state.mossBiomassGrams.toFixed(2)} g of living moss.`;
  const co2 = ` Carbon dioxide, the gas it feeds on, is at ${ppm(state.co2Ppm)} (parts per million of the air).`;
  if (under >= 0.5) {
    return live(
      `Water covers ${Math.round(under * 100)} % of it. Under water it swaps gases very slowly, so it makes much less food.${amount}`,
      'submerged',
      'Moss: under water.',
    );
  }
  if (mossTurgor(state.soilWaterMm) < 0.5) {
    return live(`The soil is drying out, so the moss is wilting and making less food.${amount}`, 'dry', 'Moss: drying out.');
  }
  if (snap.env.daylight * snap.lightLevel <= 0.02) {
    return live(
      `${snap.lightLevel === 0 ? 'The jar is in the dark' : 'It is night'}, so the moss makes no food, but it still uses a little oxygen.${co2}${amount}`,
      'dark',
      'Moss: in the dark.',
    );
  }
  const low = state.co2Ppm < 100 ? ` Below ${CO2_COMPENSATION_PPM} ppm it could make none at all.` : '';
  return live(`It is light, so the moss is making food and giving off oxygen.${co2}${low}${amount}`, 'growing', 'Moss: making food.');
}

function litterNow(snap: GuideSnapshot, water: Hydrology): LiveText {
  const { state } = snap;
  const aeration = 1 - submergedFraction(water.standingCm, 0, livingLayer(state.detritusGrams, state.mossBiomassGrams).litterCm);
  const amount = `There are ${state.detritusGrams.toFixed(2)} g of leaf litter. `;
  if (aeration < 0.5) {
    return live(`${amount}Water covers it, so its decomposers have stopped: oxygen cannot reach them fast enough.`, 'underwater', 'Leaf litter: under water.');
  }
  const why =
    state.o2Ppm < LETHAL_ANOXIA_EXIT_O2_PPM
      ? 'there is so little oxygen'
      : decomposerMoisture(state.soilWaterMm, aeration) >= 0.5
        ? ''
        : state.soilWaterMm < DECOMPOSITION_MOIST_OPTIMUM_MM
          ? 'it is so dry'
          : 'the soil is so wet';
  return why
    ? live(`${amount}Decay has slowed right down, because ${why}.`, 'slow', 'Leaf litter: decay has slowed.')
    : live(`${amount}Decomposers are slowly breaking it down, using oxygen and giving off carbon dioxide.`, 'rotting', 'Leaf litter: decaying.');
}

function soilNow(snap: GuideSnapshot, water: Hydrology): LiveText {
  const filled = `Water fills ${Math.round(water.soilSaturation * 100)} % of the soil’s pores`;
  if (snap.state.soilWaterMm < WILTING_POINT_MM) return live(`${filled}: it is very dry, and the moss is wilting.`, 'dry', 'Soil: very dry.');
  if (water.soilSaturation >= 0.995) {
    return live(`${filled}. With no air left in it, the decay in the soil has stopped.`, 'saturated', 'Soil: full of water.');
  }
  if (water.soilSaturation > 0.8) {
    return live(`${filled}, so it is waterlogged: its decomposers are running short of oxygen.`, 'waterlogged', 'Soil: waterlogged.');
  }
  return live(`${filled}. The rest hold air, so the living things in it can breathe.`, 'moist', 'Soil: moist.');
}

function drainageNow(water: Hydrology): LiveText {
  switch (water.stratum) {
    case 'none':
      return live('No extra water has drained down: the layers hold it all in their tiny pores.', 'empty', 'Drainage layers: no extra water.');
    case 'drainage':
    case 'mesh':
    case 'charcoal':
      return live(
        water.stratum === 'drainage'
          ? `${ml(water.freeMl)} of extra water has drained into the clay balls, ${cm(water.tableCm)} deep.`
          : `The clay balls are full: ${ml(water.freeMl)} of extra water has risen into the charcoal.`,
        'holding',
        'Drainage layers: holding extra water.',
      );
    default:
      return live(
        `Every drainage layer is full, and the water has risen ${water.stratum === 'surface' ? 'over the soil' : 'into the soil'}.`,
        'full',
        'Drainage layers: full of water.',
      );
  }
}

function waterNow(snap: GuideSnapshot, water: Hydrology): LiveText {
  if (water.standingCm <= 0) {
    return live('There is no standing water now. Pour some in from the Telemetry drawer to see what a flood does.', 'none', 'Standing water: none.');
  }
  const { world } = snap;
  const living = world.isopods.filter((iso) => iso.mode !== 'drowned');
  const counts: ReadonlyArray<readonly [number, string, string]> = [
    [world.springtails.filter((st) => st.zone === 'water').length, 'springtail floats on it', 'springtails float on it'],
    [living.filter((iso) => iso.wall !== 0 && iso.submerged === 0).length, 'pill bug clings to the glass above it', 'pill bugs cling to the glass above it'],
    [living.filter((iso) => iso.submerged > 0).length, 'pill bug is under it', 'pill bugs are under it'],
  ];
  const animals = counts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => ` ${plural(n, one, many)}.`)
    .join('');
  const over = water.standingCm > snap.habitat.canopyTop;
  return live(
    `Water stands ${cm(water.standingCm)} deep over the soil (${ml(water.standingMl)})${over ? ', over the top of the moss' : ''}. The leaf litter under it has stopped decaying.${animals}`,
    over ? 'over-moss' : 'standing',
    over ? 'Standing water: over the moss.' : 'Standing water: on the soil.',
  );
}

function dewNow(snap: GuideSnapshot): LiveText {
  const { state, env } = snap;
  const dew = state.condensedWaterMl;
  const why =
    ` The glass is ${celsius(env.glassTempC)} and the soil ${celsius(env.substrateTempC)}, so vapour ${env.glassTempC < env.substrateTempC ? 'condenses on the glass' : 'dries off it'}.` +
    ` The air holds ${Math.round(state.relativeHumidity)} % of the water vapour it could.`;
  if (dew < 0.05) return live(`The glass is clear.${why}`, 'clear', 'Dew: the glass is clear.');
  if (dew > 0.5) return live(`There is ${ml(dew)} of dew, and drops are running down the glass.${why}`, 'running', 'Dew: drops are running down.');
  return live(`There is ${ml(dew)} of dew on the glass.${why}`, 'beading', 'Dew: beading on the glass.');
}

function airNow(snap: GuideSnapshot): LiveText {
  const { state, sealed } = snap;
  const band = state.healthStatus === 'optimal' ? 'fresh' : state.healthStatus === 'hypoxic_torpor' ? 'low' : 'very-low';
  const animals =
    band === 'low'
      ? ` Oxygen is below ${HYPOXIA} %, so the animals have gone still in torpor to save energy.`
      : band === 'very-low'
        ? ` Oxygen is almost gone, so the animals are in an anoxic coma. They can recover if it passes ${WAKING} %.`
        : '';
  return live(
    `Oxygen: ${percent(state.o2Ppm)}. Carbon dioxide: ${ppm(state.co2Ppm)} (parts per million). Humidity: ${Math.round(state.relativeHumidity)} %. ` +
      (sealed ? `The cork is in, so everything living here shares these ${ml(state.headspaceMl)} of air.` : 'The cork is out, so this air is slowly mixing with the room’s.') +
      animals,
    `${band}-${sealed ? 'sealed' : 'open'}`,
    `Air: ${band === 'fresh' ? 'enough oxygen' : band === 'low' ? 'oxygen low' : 'almost no oxygen'}, jar ${sealed ? 'sealed' : 'open'}.`,
  );
}

function corkNow(snap: GuideSnapshot): LiveText {
  return snap.sealed
    ? live('The cork is in: no air or moisture gets in or out, so everything the jar needs is recycled inside it.', 'sealed', 'Cork: in.')
    : live(
        `The cork is out, so air and water vapour trade with the room. Carbon dioxide is ${ppm(snap.state.co2Ppm)} inside and ${ppm(ROOM_AIR_CO2_PPM)} in the room. Switch off Unseal jar, in the Telemetry drawer, to put it back.`,
        'open',
        'Cork: out.',
      );
}

/** A card's heading: an animal's name and number, or the part of the jar. */
export function cardTitle(target: GuideTarget): string {
  return isAnimal(target) ? `${GUIDE_ENTRIES[target.entry].name} ${target.id + 1}` : GUIDE_ENTRIES[target.entry].name;
}

/** "Right now", rebuilt from the live jar. */
export function liveText(target: GuideTarget, snap: GuideSnapshot): LiveText {
  const water = hydrologyOf(snap.state.soilWaterMm, snap.state.standingWaterMm);
  const title = cardTitle(target);
  switch (target.entry) {
    case 'pillbug': {
      const iso = snap.world.isopods.find((candidate) => candidate.id === target.id);
      return iso ? pillBugNow(iso, title, snap) : live('This pill bug is not in this jar.', 'missing', `${title}: not here.`);
    }
    case 'springtail': {
      const st = snap.world.springtails.find((candidate) => candidate.id === target.id);
      return st ? springtailNow(st, title, snap) : live('This springtail is not in this jar.', 'missing', `${title}: not here.`);
    }
    case 'moss':
      return mossNow(snap, water);
    case 'litter':
      return litterNow(snap, water);
    case 'soil':
      return soilNow(snap, water);
    case 'drainage':
      return drainageNow(water);
    case 'water':
      return waterNow(snap, water);
    case 'dew':
      return dewNow(snap);
    case 'air':
      return airNow(snap);
    case 'cork':
      return corkNow(snap);
  }
}

/** "In this model" for the card: a drowned pill bug has its own. */
export function modelNote(target: GuideTarget, world: FaunaWorld): ModelNote {
  if (target.entry === 'pillbug' && world.isopods.some((iso) => iso.id === target.id && iso.mode === 'drowned')) return DROWNED_MODEL;
  return GUIDE_ENTRIES[target.entry].model;
}

/** The Guide index's label for an entry, or for one pill bug. */
export function indexLabel(target: GuideTarget, world: FaunaWorld): string {
  if (target.entry === 'pillbug') {
    const drowned = world.isopods.some((iso) => iso.id === target.id && iso.mode === 'drowned');
    return drowned ? `${cardTitle(target)} (drowned)` : cardTitle(target);
  }
  return target.entry === 'springtail' ? 'Springtails' : GUIDE_ENTRIES[target.entry].name;
}
