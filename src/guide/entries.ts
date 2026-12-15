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
 * pill bug's or woodlouse's card says "drowned". An anoxic coma is reversible
 * here, and only drowning is for good.
 *
 * Each kind of jar has its own cards (GUIDE_ORDERS): the moss jar's pill bugs,
 * springtails, moss, soil and drainage layers; the desert jar's woodlouse,
 * succulent, stone and burrow, sand and gravel, and its "Too humid" status;
 * the alpine jar's springtail, cushion plant, lichen, soil and "The cold".
 * The rest (leaf litter, standing water, dew, air, cork) are in every jar,
 * and a card whose "What it is" would be wrong in a jar has its own sentences
 * there (whatIn), as one whose "In this model" would be has its own note
 * (modelIn).
 */
import {
  ALPINE_SPRINGTAIL_COUNT,
  CO2_COMPENSATION_PPM,
  ISOPOD_DROWNING_MINUTES,
  LETHAL_ANOXIA_EXIT_O2_PPM,
  ROOM_AIR_CO2_PPM,
  WILTING_POINT_MM,
} from '../simulation/constants';
import {
  decomposerMoisture,
  glassTemperatureC,
  mossTurgor,
  storedAcidFraction,
  succulentHydration,
  succulentVigor,
  type Environment,
  type TerrariumState,
} from '../simulation/engine';
import { alpineLayer, desertLayer, hydrologyOf, livingLayer, submergedFraction, type Hydrology } from '../simulation/habitat';
import { ALPINE_JAR, DESERT_JAR, isTooHumid, jarType, type JarType, type JarTypeId } from '../simulation/jarTypes';
import {
  FLOOD_ALERT_DEPTH_CM,
  ISOPOD_GLASS_REACH_CM,
  inBurrow,
  wantsShelter,
  type FaunaWorld,
  type Isopod,
  type Springtail,
} from '../render/fauna';
import { shelterFor, type Habitat } from '../render/habitat';

// ─── What can be looked up ───────────────────────────────────────────────────

export type GuideEntryId =
  | 'pillbug'
  | 'springtail'
  | 'moss'
  | 'litter'
  | 'soil'
  | 'drainage'
  | 'water'
  | 'dew'
  | 'air'
  | 'cork'
  | 'woodlouse'
  | 'succulent'
  | 'stone'
  | 'sand'
  | 'humid'
  | 'alpineSpringtail'
  | 'cushion'
  | 'lichen'
  | 'alpineSoil'
  | 'cold';
export type AnimalEntryId = 'pillbug' | 'springtail' | 'woodlouse' | 'alpineSpringtail';
export type PlaceEntryId = Exclude<GuideEntryId, AnimalEntryId>;

/** What a card is about: a particular animal (followed by its id), or a part of the jar. */
export type GuideTarget = { readonly entry: AnimalEntryId; readonly id: number } | { readonly entry: PlaceEntryId };

/**
 * Each jar's cards, in index order: the animals, then the jar from the top of
 * the living layer down, then the air and the cork (the desert jar's "Too
 * humid" status and the alpine jar's "The cold" go with its air).
 */
export const GUIDE_ORDERS: Readonly<Record<JarTypeId, readonly GuideEntryId[]>> = {
  classic: ['pillbug', 'springtail', 'moss', 'litter', 'water', 'soil', 'drainage', 'dew', 'air', 'cork'],
  desert: ['woodlouse', 'succulent', 'stone', 'litter', 'water', 'sand', 'dew', 'air', 'humid', 'cork'],
  alpine: ['alpineSpringtail', 'cushion', 'lichen', 'litter', 'water', 'alpineSoil', 'dew', 'air', 'cold', 'cork'],
};

/** The moss jar's cards: the guide of every version before the desert jar. */
export const GUIDE_ORDER: readonly GuideEntryId[] = GUIDE_ORDERS.classic;

/** Every card in any jar. */
export const GUIDE_ENTRY_IDS: readonly GuideEntryId[] = [...new Set(Object.values(GUIDE_ORDERS).flat())];

/** The isopod's card in each kind of jar: the moss jar's pill bugs, the desert jar's woodlouse; the alpine jar has none. */
export const ISOPOD_ENTRY: Readonly<Record<JarTypeId, 'pillbug' | 'woodlouse' | null>> = { classic: 'pillbug', desert: 'woodlouse', alpine: null };

/** The springtails' card in each kind of jar: the alpine jar's are a species of their own. */
export const SPRINGTAIL_ENTRY: Readonly<Record<JarTypeId, 'springtail' | 'alpineSpringtail'>> = {
  classic: 'springtail',
  desert: 'springtail',
  alpine: 'alpineSpringtail',
};

export function isAnimal(target: GuideTarget): target is { readonly entry: AnimalEntryId; readonly id: number } {
  return target.entry === 'pillbug' || target.entry === 'springtail' || target.entry === 'woodlouse' || target.entry === 'alpineSpringtail';
}

/** A card about one springtail, of either kind, followed by its id. */
export function isSpringtail(target: GuideTarget): target is { readonly entry: 'springtail' | 'alpineSpringtail'; readonly id: number } {
  return target.entry === 'springtail' || target.entry === 'alpineSpringtail';
}

/** A card about a woodlouse of either kind, followed by its id. */
export function isIsopod(target: GuideTarget): target is { readonly entry: 'pillbug' | 'woodlouse'; readonly id: number } {
  return target.entry === 'pillbug' || target.entry === 'woodlouse';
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
  /** "What it is" in a kind of jar where `what` would be wrong (the moss jar's peat and moss in the desert jar). */
  readonly whatIn?: Partial<Record<JarTypeId, readonly string[]>>;
  /** "In this model". */
  readonly model: ModelNote;
  /** "In this model" in a kind of jar where `model` would be wrong (the moss jar's 20 °C room in the alpine jar). */
  readonly modelIn?: Partial<Record<JarTypeId, ModelNote>>;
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
    whatIn: {
      desert: [
        'This water sits on top because every pore in the sand below is already full.',
        'Oxygen spreads through water about ten thousand times more slowly than through air.',
        'So the roots and leaves of a plant under water can run short of oxygen.',
        'Water clings to clean glass, so its edge curves up the wall; this curve is called a meniscus.',
      ],
      alpine: [
        'This water sits on top because every pore in the grit below is already full.',
        'Oxygen spreads through water about ten thousand times more slowly than through air.',
        'So the roots and leaves of a plant under water can run short of oxygen.',
        'Water clings to clean glass, so its edge curves up the wall; this curve is called a meniscus.',
      ],
    },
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
    modelIn: {
      alpine: note(
        'The alpine jar’s temperatures are prescribed by time of day too, and room air for venting is a constant 9 °C at 70 % humidity.',
        'So the glass cools and warms on the same daily rhythm, whatever the weather.',
      ),
    },
  },
  air: {
    name: 'Air',
    what: [
      'The space above the soil, called the headspace, is full of air: a mix of invisible gases.',
      'Fresh air is about one-fifth oxygen, the gas animals and plants use to get energy from food.',
      'In a sealed jar, plants like the moss put back the oxygen that animals and rotting leaves use up.',
    ],
    whatIn: {
      desert: [
        'The space above the soil, called the headspace, is full of air: a mix of invisible gases.',
        'Fresh air is about one-fifth oxygen, the gas animals and plants use to get energy from food.',
        'In a sealed jar, plants like the succulent put back the oxygen that animals and rotting leaves use up.',
      ],
      alpine: [
        'The space above the soil, called the headspace, is full of air: a mix of invisible gases.',
        'Fresh air is about one-fifth oxygen, the gas animals and plants use to get energy from food.',
        'In a sealed jar, the cushion plant puts back the oxygen that animals and rotting leaves use up.',
      ],
    },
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
  woodlouse: {
    name: 'Woodlouse',
    what: [
      'This woodlouse, Armadillo officinalis, lives in dry, rocky places around the Mediterranean Sea.',
      'Like a pill bug, it is a crustacean that rolls into a tight ball when disturbed.',
      'It shelters under stones by day and comes out at night, when the air is cooler and damper.',
      'Its shell lets water escape only slowly, so it copes with drier places than most woodlice.',
    ],
    model: note(
      'The woodlouse never dries out: it shelters by day or when the surface is dry, but loses no water.',
      'A real woodlouse slowly loses water through its shell, so it needs damp shelter to rest in.',
    ),
  },
  succulent: {
    name: 'Succulent',
    what: [
      'A succulent is a plant that stores water in thick, fleshy leaves, so it can last through long droughts.',
      'Like many succulents, it takes in carbon dioxide at night and stores it as an acid until morning.',
      'By day it turns the acid into food with its leaf pores shut, so it loses little water.',
      'Its leaves grow in a tight ring called a rosette.',
    ],
    model: note(
      'The succulent makes its night-time acid without spending any of its sugar.',
      'A real plant like this breaks down some of its stored starch each night to make the acid.',
    ),
  },
  stone: {
    name: 'Flat stone and burrow',
    what: [
      'Under a flat stone, the ground stays shaded, so it keeps cooler and damper than the open sand.',
      'Many small desert animals, such as woodlice, scorpions and beetles, hide under stones by day.',
      'A burrow is a hole or tunnel that an animal digs to live or shelter in.',
      'Lifting a stone lets in light and dry air, so always put it back gently, just as it was.',
    ],
    model: note(
      'The stone and its burrow are scenery: under the stone it is no cooler or damper than in the open.',
      'The stone takes up no room in the air space.',
    ),
  },
  sand: {
    name: 'Sand and gravel',
    what: [
      'Sand is made of tiny grains of rock, and gravel of bigger ones, with gaps called pores between them.',
      'The pores are fairly wide, so water drains through quickly and little of it stays behind.',
      'A gravel layer on top dries out fast, which helps keep the base of a succulent from rotting.',
      'Below the sand lies a thin layer of mineral soil, made mostly from tiny bits of broken-down rock.',
    ],
    model: note(
      'Water moves through the substrate instantly.',
      'So the sand drains fast only in that it holds little water against gravity.',
    ),
  },
  humid: {
    name: 'Too humid',
    what: [
      'Humidity compares the water vapour in the air with the most there can be at that temperature.',
      'Desert plants and animals are suited to dry air.',
      'In damp, still air, a succulent’s roots and leaves can rot, and moulds can grow.',
      'With its cork in, a desert jar keeps all its water, so the air grows more and more humid.',
    ],
    model: note(
      'Nothing rots or goes mouldy, however humid the jar gets: the too-humid status is only a warning.',
      'In a real sealed desert jar, damp air could make the succulent rot.',
    ),
  },
  alpineSpringtail: {
    name: 'Springtail',
    what: [
      'This springtail, Folsomia quadrioculata, lives in the soil of cold northern lands and high mountains.',
      'Like other springtails, it is a tiny six-legged animal, related to insects.',
      'It stays active in cold soil, near freezing, when many small animals have slowed right down.',
      'Like many springtails, it eats moulds and rotting plant matter in the soil and leaf litter.',
    ],
    model: note(FIXED_MASSES, `So the springtails never grow or have young, and there are always ${ALPINE_SPRINGTAIL_COUNT}.`),
  },
  cushion: {
    name: 'Cushion plant',
    what: [
      'A cushion plant grows as a low, tight dome of short shoots, packed closely together.',
      'Its low dome stays out of the worst wind, and in sunshine it gets warmer than the air.',
      'The jar’s plant is a mossy saxifrage: a flowering plant, not a moss, with soft, moss-like leaves.',
      'Like other plants, it makes food from light, carbon dioxide and water, but more slowly in the cold.',
    ],
    model: note(
      'The cushion plant runs on the moss’s chemistry with its own provisional rates: it never flowers, sets seed or spreads.',
      'A real cushion plant flowers, sets seed and slowly widens its dome.',
    ),
  },
  lichen: {
    name: 'Lichen',
    what: [
      'A lichen is a fungus and an alga living together.',
      'The alga makes food from light, and the fungus shelters it and soaks up water.',
      'Lichens crust bare rock and bark in grey, yellow and orange patches, and grow very slowly.',
      'They can dry out completely, then start growing again once rain or dew wets them.',
    ],
    model: note(
      'The lichen on the stone is scenery: it takes in no carbon dioxide and gives off no oxygen.',
      'A real lichen makes food in the light and uses oxygen, as plants do, but very slowly.',
    ),
  },
  alpineSoil: {
    name: 'Alpine soil',
    what: [
      'High on mountains, soil is often thin and gritty: mostly small bits of broken rock, called grit.',
      'The gaps between the grains, called pores, are wide, so water drains through quickly.',
      'On top lies a thin, dark layer of organic matter: crumbly, rotting bits of plants.',
      'At the bottom, gravel, made of bigger bits of rock, leaves gaps where extra water can collect.',
    ],
    model: note('Water moves through the substrate instantly.', 'So the grit drains fast only in that it holds little water against gravity.'),
  },
  cold: {
    name: 'The cold',
    what: [
      'The higher up a mountain you go, the colder the air usually gets.',
      'Cold slows living things down, so plants make food and decomposers break down leaves more slowly.',
      'The colder it is, the less water can stay as vapour, so dew forms more easily in cold air.',
    ],
    model: note(
      'The alpine jar never freezes: its air stays between 6 and 12 °C, and frost and snow are left out.',
      'A real mountain night can freeze the soil and coat the plants with frost.',
    ),
  },
};

/** "What it is" for a card in a kind of jar. */
export function whatItIs(entry: GuideEntryId, jar: JarTypeId): readonly string[] {
  const card = GUIDE_ENTRIES[entry];
  return card.whatIn?.[jar] ?? card.what;
}

/** "In this model" for a card in a kind of jar (a drowned animal's card has its own: see modelNote). */
export function modelFor(entry: GuideEntryId, jar: JarTypeId): ModelNote {
  const card = GUIDE_ENTRIES[entry];
  return card.modelIn?.[jar] ?? card.model;
}

/** "In this model" for a pill bug that has drowned… */
export const DROWNED_MODEL: ModelNote = note(
  'A drowned pill bug stops respiring, but its body is not added to the detritus.',
  'In a real jar, its body would slowly rot and feed the soil.',
);

/** …and for the desert jar's woodlouse. */
export const DROWNED_WOODLOUSE_MODEL: ModelNote = note(
  'A drowned woodlouse stops respiring, but its body is not added to the detritus.',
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

/** The O₂ levels (%) at which a jar's animals go still in torpor, come round from it, and wake from a coma. */
function oxygenLimits(state: TerrariumState): { hypoxia: number; recovery: number; waking: number } {
  const oxygen = jarType(state.jarType).animals.oxygen;
  return { hypoxia: oxygen.torporEnterPpm / 1e4, recovery: oxygen.torporExitPpm / 1e4, waking: oxygen.comaExitPpm / 1e4 };
}

const HEALTH = { optimal: 'active', hypoxic_torpor: 'torpor', lethal_anoxia: 'coma' } as const;
const HEALTH_WORDS = { active: 'active', torpor: 'in torpor', coma: 'in an anoxic coma' } as const;

/** How the air is treating an animal, in words that never call a coma anything worse. */
function animalAir(state: TerrariumState): string {
  const o2 = percent(state.o2Ppm);
  const { hypoxia, recovery, waking } = oxygenLimits(state);
  switch (state.healthStatus) {
    case 'optimal':
      return `Oxygen is ${o2} of the air: ${state.o2Ppm >= 150_000 ? 'plenty' : 'still enough'} to stay active.`;
    case 'hypoxic_torpor':
      return `Oxygen is only ${o2}, below the ${hypoxia} % needed to stay active, so it has gone still in torpor to save energy. It will wake once oxygen passes ${recovery} %.`;
    case 'lethal_anoxia':
      return `Oxygen is only ${o2}, so it is in an anoxic coma: still, and not breathing. It can recover once oxygen passes ${waking} %.`;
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
    const lead = iso.wall !== 0 ? 'The water has risen over it on the glass' : 'It is under water';
    return live(underwaterText(iso, lead, 'pill bugs', 'pill bug', health, air), 'underwater', `${title}: under water.`);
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

/** Under water, as a pill bug's card says it, in the jar's own words for its woodlice. */
function underwaterText(iso: Isopod, lead: string, many: string, one: string, health: string, air: string): string {
  return (
    `${lead}, and ${many} breathe air. ` +
    `It has been under for ${duration(iso.submerged)}. In this model a ${one} can last ${duration(ISOPOD_DROWNING_MINUTES)} under water, ` +
    `so it needs air within ${duration(ISOPOD_DROWNING_MINUTES - iso.submerged)}. Syphoning water out would help.${health === 'active' ? '' : ` ${air}`}`
  );
}

/** What the desert jar's woodlouse is doing: in its burrow by day or when the surface is dry, out on the gravel at night. */
function woodlouseNow(iso: Isopod, title: string, snap: GuideSnapshot): LiveText {
  const { state, habitat } = snap;
  if (iso.mode === 'drowned') {
    return live(
      `It drowned after ${duration(ISOPOD_DROWNING_MINUTES)} under water. Unlike an anoxic coma, drowning cannot be undone: it will not move again.`,
      'drowned',
      `${title}: drowned.`,
    );
  }
  const health = HEALTH[state.healthStatus];
  const air = animalAir(state);
  const burrowed = inBurrow(iso);
  if (iso.submerged > 0) {
    const lead = iso.wall !== 0 ? 'The water has risen over it on the glass' : burrowed ? 'Water has filled its burrow' : 'It is under water';
    return live(underwaterText(iso, lead, 'woodlice', 'woodlouse', health, air), 'underwater', `${title}: under water.`);
  }
  if (health !== 'active') {
    const where = burrowed ? 'in its burrow under the stone' : 'on the gravel';
    return live(`${health === 'coma' ? 'It is lying still' : 'It has rolled up'} ${where}. ${air}`, health, `${title}: ${HEALTH_WORDS[health]}.`);
  }
  let doing: string;
  switch (iso.mode) {
    case 'sheltering':
      doing = wantsShelter(snap.env.daylight * snap.lightLevel, habitat)
        ? `It is sheltering in its burrow under the stone, because ${habitat.surfaceDry ? 'the surface is dry' : 'it is daytime'}. It comes out when it is dark and the surface is damp.`
        : 'It is in its burrow under the stone, and will soon come out to look for food.';
      break;
    case 'emerging':
      doing =
        habitat.waterLevel > -FLOOD_ALERT_DEPTH_CM
          ? 'Water is seeping into its burrow, so it is coming out.'
          : 'It is coming out of its burrow to look for food.';
      break;
    case 'retreating':
      doing = habitat.surfaceDry
        ? 'The surface has dried out, so it is heading back to its burrow under the stone.'
        : 'It is getting light, so it is heading back to its burrow under the stone.';
      break;
    case 'walking':
      doing = 'It is out on the gravel, looking for food.';
      break;
    case 'resting':
      doing = 'It is resting on the gravel.';
      break;
    case 'clinging': {
      const top = iso.y >= ISOPOD_GLASS_REACH_CM - 0.05 ? ', as high as it can grip' : '';
      doing = `It is clinging to the glass ${cm(iso.y - habitat.waterLevel)} above the water${top}.`;
      break;
    }
    default:
      doing = ISOPOD_DOING[iso.mode] ?? 'It is out on the gravel.';
  }
  const escaping = iso.mode === 'fleeing' || iso.mode === 'climbing' || iso.mode === 'clinging' || iso.mode === 'descending';
  const category = escaping ? 'escaping' : burrowed ? 'sheltering' : 'out';
  return live(
    `${doing} ${air}`,
    category,
    `${title}: ${category === 'escaping' ? 'escaping the water' : category === 'sheltering' ? 'in its burrow' : 'out on the surface'}.`,
  );
}

function springtailNow(st: Springtail, title: string, snap: GuideSnapshot): LiveText {
  const { state } = snap;
  const alpine = jarType(state.jarType).plant.kind === 'cushion';
  const rafting = st.zone === 'water';
  const afloat = snap.world.springtails.filter((other) => other.zone === 'water').length;
  const place = rafting
    ? `Water covers its home, so it floats on the surface, kept dry by its water-repelling skin. ${plural(afloat, 'springtail is', 'springtails are')} afloat.`
    : st.zone === 'soil'
      ? alpine
        ? 'It is down in the grit, among the air-filled pores.'
        : 'It is down in the soil, among the air-filled pores.'
      : st.zone === 'glass'
        ? 'It is on the glass wall.'
        : alpine
          ? 'It is on the surface, among the leaf litter.'
          : 'It is on the moss and leaf litter.';
  // In the alpine jar, the cold it stays active in.
  const cold =
    alpine && state.healthStatus === 'optimal' ? ` The air is only ${celsius(snap.env.airTempC)}, but this springtail stays active in the cold.` : '';
  const health = HEALTH[state.healthStatus];
  const category = health === 'active' && rafting ? 'rafting' : health;
  return live(
    `${st.hop ? 'It just sprang into the air with its furcula! ' : ''}${place}${cold} ${animalAir(state)}`,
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

function litterNow(snap: GuideSnapshot, water: Hydrology, jar: JarType): LiveText {
  const { state } = snap;
  const plant = jar.plant;
  const litterCm =
    plant.kind === 'succulent'
      ? desertLayer(state.detritusGrams, state.succulentDryGrams, plant.heightCm, succulentHydration(state, plant)).litterCm
      : plant.kind === 'cushion'
        ? alpineLayer(state.detritusGrams, state.mossBiomassGrams, plant.heightCm).litterCm
        : livingLayer(state.detritusGrams, state.mossBiomassGrams).litterCm;
  const aeration = 1 - submergedFraction(water.standingCm, 0, litterCm);
  const amount = `There are ${state.detritusGrams.toFixed(2)} g of leaf litter. `;
  if (aeration < 0.5) {
    return live(`${amount}Water covers it, so its decomposers have stopped: oxygen cannot reach them fast enough.`, 'underwater', 'Leaf litter: under water.');
  }
  const why =
    state.o2Ppm < LETHAL_ANOXIA_EXIT_O2_PPM
      ? 'there is so little oxygen'
      : decomposerMoisture(state.soilWaterMm, aeration, jar) >= 0.5
        ? ''
        : state.soilWaterMm < jar.decomposers.moistOptimumMm
          ? 'it is so dry'
          : plant.kind === 'succulent'
            ? 'the sand is so wet'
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

function waterNow(snap: GuideSnapshot, water: Hydrology, jar: JarType): LiveText {
  if (water.standingCm <= 0) {
    return live('There is no standing water now. Pour some in from the Telemetry drawer to see what a flood does.', 'none', 'Standing water: none.');
  }
  const { world } = snap;
  const { one, many } = jar.animals.isopodNoun;
  const living = world.isopods.filter((iso) => iso.mode !== 'drowned');
  const counts: ReadonlyArray<readonly [number, string, string]> = [
    [world.springtails.filter((st) => st.zone === 'water').length, 'springtail floats on it', 'springtails float on it'],
    [living.filter((iso) => iso.wall !== 0 && iso.submerged === 0).length, `${one} clings to the glass above it`, `${many} cling to the glass above it`],
    [living.filter((iso) => iso.submerged > 0).length, `${one} is under it`, `${many} are under it`],
  ];
  const animals = counts
    .filter(([n]) => n > 0)
    .map(([n, a, b]) => ` ${plural(n, a, b)}.`)
    .join('');
  const over = water.standingCm > snap.habitat.canopyTop;
  const kind = jar.plant.kind;
  const surface = kind === 'succulent' ? 'gravel' : 'soil';
  const plant = kind === 'succulent' ? 'succulent' : kind === 'cushion' ? 'cushion plant' : 'moss';
  return live(
    `Water stands ${cm(water.standingCm)} deep over the ${surface} (${ml(water.standingMl)})${over ? `, over the top of the ${plant}` : ''}. The leaf litter under it has stopped decaying.${animals}`,
    over ? (kind === 'moss' ? 'over-moss' : 'over-plant') : 'standing',
    over ? `Standing water: over the ${plant}.` : `Standing water: on the ${surface}.`,
  );
}

function dewNow(snap: GuideSnapshot, jar: JarType): LiveText {
  const { state, env } = snap;
  const dew = state.condensedWaterMl;
  const humidity = Math.round(state.relativeHumidity);
  const ground = jar.plant.kind === 'succulent' ? 'sand' : 'soil';
  const why =
    ` The glass is ${celsius(env.glassTempC)} and the ${ground} ${celsius(env.substrateTempC)}, so vapour ${env.glassTempC < env.substrateTempC ? 'condenses on the glass' : 'dries off it'}.` +
    ` Humidity is ${humidity} %: the vapour is at ${humidity} % of its limit for this temperature.`;
  if (dew < 0.05) return live(`The glass is clear.${why}`, 'clear', 'Dew: the glass is clear.');
  if (dew > 0.5) return live(`There is ${ml(dew)} of dew, and drops are running down the glass.${why}`, 'running', 'Dew: drops are running down.');
  return live(`There is ${ml(dew)} of dew on the glass.${why}`, 'beading', 'Dew: beading on the glass.');
}

function airNow(snap: GuideSnapshot): LiveText {
  const { state, sealed } = snap;
  const { hypoxia, waking } = oxygenLimits(state);
  const band = state.healthStatus === 'optimal' ? 'fresh' : state.healthStatus === 'hypoxic_torpor' ? 'low' : 'very-low';
  const animals =
    band === 'low'
      ? ` Oxygen is below ${hypoxia} %, so the animals have gone still in torpor to save energy.`
      : band === 'very-low'
        ? ` Oxygen is almost gone, so the animals are in an anoxic coma. They can recover if it passes ${waking} %.`
        : '';
  return live(
    `Oxygen: ${percent(state.o2Ppm)}. Carbon dioxide: ${ppm(state.co2Ppm)} (parts per million). Humidity: ${Math.round(state.relativeHumidity)} %. ` +
      (sealed ? `The cork is in, so everything living here shares these ${ml(state.headspaceMl)} of air.` : 'The cork is out, so this air is slowly mixing with the room’s.') +
      animals,
    `${band}-${sealed ? 'sealed' : 'open'}`,
    `Air: ${band === 'fresh' ? 'enough oxygen' : band === 'low' ? 'oxygen low' : 'almost no oxygen'}, jar ${sealed ? 'sealed' : 'open'}.`,
  );
}

/** The succulent: storing CO₂ as acid at night, making food from it by day, or saving its stored water. */
function succulentNow(snap: GuideSnapshot, water: Hydrology, jar: JarType): LiveText {
  const { state } = snap;
  const plant = jar.plant;
  if (plant.kind !== 'succulent' || state.succulentDryGrams <= 0) return live('There is no succulent in this jar.', 'missing', 'Succulent: not here.');
  const hydration = succulentHydration(state, plant);
  const acid = Math.min(1, storedAcidFraction(state, plant));
  const amount = ` It has ${state.succulentDryGrams.toFixed(2)} g of dry matter, and its leaves are ${Math.round(hydration * 100)} % full of water.`;
  const co2 = ` Carbon dioxide in the jar is at ${ppm(state.co2Ppm)} (parts per million of the air).`;
  const layer = desertLayer(state.detritusGrams, state.succulentDryGrams, plant.heightCm, hydration);
  const under = water.standingCm > 0 ? submergedFraction(water.standingCm, 0, layer.plantTopCm) : 0;
  if (under >= 0.5) {
    return live(
      `Water covers ${Math.round(under * 100)} % of it. Under water it swaps gases very slowly, so it makes much less food.${amount}`,
      'submerged',
      'Succulent: under water.',
    );
  }
  if (succulentVigor(hydration, plant) < 0.5) {
    return live(
      `Its leaves have used up most of their stored water, so it has almost stopped making food, to save what is left.${amount}`,
      'parched',
      'Succulent: saving its water.',
    );
  }
  if (snap.env.ppfd < plant.nightLightLimitPpfd / 2) {
    const lead = snap.lightLevel === 0 ? 'The jar is in the dark' : 'It is night';
    if (acid >= 0.98) {
      return live(`${lead}, but its acid store is full, so it has stopped taking in carbon dioxide.${co2}${amount}`, 'night-full', 'Succulent: acid store full.');
    }
    return live(
      `${lead}, so its leaf pores are open. It is taking in carbon dioxide and storing it as acid: the store is ${Math.round(acid * 100)} % full.${co2}${amount}`,
      'night',
      'Succulent: storing carbon dioxide.',
    );
  }
  if (acid < 0.05) {
    return live(
      `It is light, and its stored acid is used up, so it opens its pores a little to take carbon dioxide from the air.${co2}${amount}`,
      'day-spent',
      'Succulent: its acid is used up.',
    );
  }
  return live(
    `It is light, so it is turning its stored acid into food and giving off oxygen, with its pores almost shut. The acid store is ${Math.round(acid * 100)} % full.${amount}`,
    'day',
    'Succulent: making food from its acid.',
  );
}

/** The stone and the burrow under it: who is sheltering there, or the water in it. */
function stoneNow(snap: GuideSnapshot, jar: JarType): LiveText {
  const shelter = shelterFor(jar);
  const { one, many } = jar.animals.isopodNoun;
  const living = snap.world.isopods.filter((iso) => iso.mode !== 'drowned');
  const home = living.filter((iso) => inBurrow(iso)).length;
  if (shelter && snap.habitat.waterLevel > shelter.burrowFloor) {
    return live('Water has risen into the burrow under the stone, so it is no place to shelter now.', 'flooded', 'Flat stone and burrow: flooded.');
  }
  if (home > 0) {
    return live(
      living.length === 1 ? `The ${one} is sheltering in the burrow under the stone.` : `${plural(home, `${one} is`, `${many} are`)} sheltering in the burrow under the stone.`,
      'occupied',
      `Flat stone and burrow: the ${home === 1 ? one : many} ${home === 1 ? 'is' : 'are'} in.`,
    );
  }
  return live(
    living.length > 0 ? `The burrow under the stone is empty: the ${living.length === 1 ? one : many} ${living.length === 1 ? 'is' : 'are'} out.` : 'The burrow under the stone is empty.',
    'empty',
    'Flat stone and burrow: empty.',
  );
}

/** The sand and gravel: how wet, whether water has drained to the bottom, and whether the surface is dry. */
function sandNow(snap: GuideSnapshot, water: Hydrology, jar: JarType): LiveText {
  const filled = `Water fills ${Math.round(water.soilSaturation * 100)} % of the pores in the sand`;
  if (water.standingCm > 0 || water.soilSaturation >= 0.995) {
    return live(`${filled}. With no air left between the grains, the decay in it has stopped.`, 'saturated', 'Sand and gravel: full of water.');
  }
  if (water.stratum !== 'none') {
    return live(
      `${filled}. Extra water has drained to the bottom of the jar: ${ml(water.freeMl)}, ${cm(water.tableCm)} deep.`,
      'draining',
      'Sand and gravel: water at the bottom.',
    );
  }
  if (jar.surfaceDryBelowMm !== null && snap.state.soilWaterMm < jar.surfaceDryBelowMm) {
    return live(`${filled}: the surface is dry, so the woodlouse stays in its burrow.`, 'dry', 'Sand and gravel: dry on top.');
  }
  return live(`${filled}. The rest hold air, so roots and the life in the sand can breathe.`, 'moist', 'Sand and gravel: moist.');
}

/** The desert jar's "Too humid" status. */
function humidNow(snap: GuideSnapshot, jar: JarType): LiveText {
  const rh = Math.round(snap.state.relativeHumidity);
  const limit = jar.tooHumidAboveRh;
  if (limit === null) return live(`Humidity is ${rh} %. This kind of jar likes damp air.`, 'fine', 'Too humid: no.');
  if (isTooHumid(jar, snap.state.relativeHumidity)) {
    return live(
      `Humidity is ${rh} %, over the ${limit} % at which a desert jar counts as too humid. ` +
        (snap.sealed
          ? 'The cork is in, so the water vapour has nowhere to go. Lift the cork to let the jar dry out.'
          : 'The cork is out, so the jar is slowly drying out.'),
      'too-humid',
      'Too humid: the air is too humid for a desert jar.',
    );
  }
  return live(
    `Humidity is ${rh} %, dry enough for a desert jar, which counts as too humid over ${limit} %.` +
      (snap.sealed ? ' The cork is in, so the air will grow more humid.' : ''),
    'fine',
    'Too humid: the air is dry enough.',
  );
}

/** The cushion plant: making food by day, slowly in the cold, or wilting, flooded or in the dark. */
function cushionNow(snap: GuideSnapshot, water: Hydrology, jar: JarType): LiveText {
  const { state } = snap;
  const plant = jar.plant;
  if (plant.kind !== 'cushion' || state.mossBiomassGrams <= 0) return live('There is no cushion plant in this jar.', 'missing', 'Cushion plant: not here.');
  const layer = alpineLayer(state.detritusGrams, state.mossBiomassGrams, plant.heightCm);
  const under = water.standingCm > 0 ? submergedFraction(water.standingCm, 0, layer.plantTopCm) : 0;
  const amount = ` There are ${state.mossBiomassGrams.toFixed(2)} g of cushion plant.`;
  const co2 = ` Carbon dioxide, the gas it feeds on, is at ${ppm(state.co2Ppm)} (parts per million of the air).`;
  if (under >= 0.5) {
    return live(
      `Water covers ${Math.round(under * 100)} % of it. Under water it swaps gases very slowly, so it makes much less food.${amount}`,
      'submerged',
      'Cushion plant: under water.',
    );
  }
  if (mossTurgor(state.soilWaterMm, plant) < 0.5) {
    return live(`The soil is drying out, so the cushion plant is wilting and making less food.${amount}`, 'dry', 'Cushion plant: drying out.');
  }
  if (snap.env.daylight * snap.lightLevel <= 0.02) {
    return live(
      `${snap.lightLevel === 0 ? 'The jar is in the dark' : 'It is night'}, so the cushion plant makes no food, but it still uses a little oxygen.${co2}${amount}`,
      'dark',
      'Cushion plant: in the dark.',
    );
  }
  return live(
    `It is light, so the cushion plant is making food and giving off oxygen, but slowly: its leaves are only ${celsius(snap.env.airTempC)}.${co2}${amount}`,
    'growing',
    'Cushion plant: making food.',
  );
}

/** The lichen on the stone: scenery, but what a real one would be doing now. */
function lichenNow(snap: GuideSnapshot, water: Hydrology, jar: JarType): LiveText {
  const stone = jar.lichenStone;
  if (!stone) return live('There is no lichen in this jar.', 'missing', 'Lichen: not here.');
  const patches = 'The lichen crusts the stone in grey, yellow and orange patches.';
  const scenery = 'This one is scenery: it trades no gases with the air in the jar.';
  if (water.standingCm >= stone.heightCm * 0.5) {
    const covered = Math.min(100, Math.round((water.standingCm / stone.heightCm) * 100));
    return live(`Water covers ${covered >= 100 ? 'all' : `${covered} %`} of the stone and its lichen. ${scenery}`, 'underwater', 'Lichen: under water.');
  }
  if (snap.env.daylight * snap.lightLevel > 0.02) {
    return live(`${patches} It is light, so a real lichen could be making a little food now. ${scenery}`, 'light', 'Lichen: in the light.');
  }
  return live(`${patches} It is dark, so a real lichen would make no food now. ${scenery}`, 'dark', 'Lichen: in the dark.');
}

/** The alpine soil: how wet the grit is, whether water has drained to the gravel, and how cold it is. */
function alpineSoilNow(snap: GuideSnapshot, water: Hydrology, jar: JarType): LiveText {
  const filled = `Water fills ${Math.round(water.soilSaturation * 100)} % of the pores in the grit`;
  const cold = ` The soil is ${celsius(snap.env.substrateTempC)}, so its decomposers work slowly.`;
  if (water.standingCm > 0 || water.soilSaturation >= 0.995) {
    return live(`${filled}. With no air left between the grains, the decay in it has stopped.`, 'saturated', 'Alpine soil: full of water.');
  }
  if (water.stratum !== 'none') {
    return live(
      `${filled}. Extra water has drained down to the gravel at the bottom: ${ml(water.freeMl)}, ${cm(water.tableCm)} deep.${cold}`,
      'draining',
      'Alpine soil: water in the gravel.',
    );
  }
  const plant = jar.plant;
  if (plant.kind === 'cushion' && snap.state.soilWaterMm < plant.wiltingPointMm) {
    return live(`${filled}: it is very dry, and the cushion plant is wilting.`, 'dry', 'Alpine soil: very dry.');
  }
  return live(`${filled}. The rest hold air, so roots and the life in the soil can breathe.${cold}`, 'moist', 'Alpine soil: moist.');
}

/** The cold: how cool the jar is now, which way it is going, and what that does to the vapour. */
function coldNow(snap: GuideSnapshot, jar: JarType): LiveText {
  const { state, env } = snap;
  const { climate } = jar;
  const low = climate.meanTempC - climate.glassAmplitudeC;
  const high = climate.meanTempC + climate.glassAmplitudeC;
  // Which way the glass is heading over the next quarter of an hour.
  const warming = glassTemperatureC(env.phase + 0.01, climate) > env.glassTempC;
  const humidity = Math.round(state.relativeHumidity);
  return live(
    `The air in the jar is ${celsius(env.airTempC)} and the glass ${celsius(env.glassTempC)}, and both are ${warming ? 'warming' : 'cooling'}. ` +
      `Each day they swing between ${int.format(low)} and ${int.format(high)} °C, and never reach freezing. ` +
      `Humidity is ${humidity} %: in air this cold, the vapour is close to its limit, so dew forms easily on the glass.`,
    warming ? 'warming' : 'cooling',
    `The cold: the jar is ${warming ? 'warming up' : 'cooling down'}.`,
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

/** Animals whose cards carry a number, because a jar has several: not the desert jar's one woodlouse. */
const NUMBERED: Readonly<Record<AnimalEntryId, boolean>> = {
  pillbug: true,
  springtail: true,
  woodlouse: DESERT_JAR.animals.isopods > 1,
  alpineSpringtail: ALPINE_JAR.animals.springtails > 1,
};

/** A card's heading: an animal's name and number, or the part of the jar. */
export function cardTitle(target: GuideTarget): string {
  const name = GUIDE_ENTRIES[target.entry].name;
  return isAnimal(target) && NUMBERED[target.entry] ? `${name} ${target.id + 1}` : name;
}

/** "Right now", rebuilt from the live jar. */
export function liveText(target: GuideTarget, snap: GuideSnapshot): LiveText {
  const jar = jarType(snap.state.jarType);
  const title = cardTitle(target);
  if (!GUIDE_ORDERS[jar.id].includes(target.entry)) return live('This card is about another kind of jar.', 'missing', `${title}: not in this jar.`);
  const water = hydrologyOf(snap.state.soilWaterMm, snap.state.standingWaterMm, jar);
  switch (target.entry) {
    case 'pillbug': {
      const iso = snap.world.isopods.find((candidate) => candidate.id === target.id);
      return iso ? pillBugNow(iso, title, snap) : live('This pill bug is not in this jar.', 'missing', `${title}: not here.`);
    }
    case 'woodlouse': {
      const iso = snap.world.isopods.find((candidate) => candidate.id === target.id);
      return iso ? woodlouseNow(iso, title, snap) : live('This woodlouse is not in this jar.', 'missing', `${title}: not here.`);
    }
    case 'springtail':
    case 'alpineSpringtail': {
      const st = snap.world.springtails.find((candidate) => candidate.id === target.id);
      return st ? springtailNow(st, title, snap) : live('This springtail is not in this jar.', 'missing', `${title}: not here.`);
    }
    case 'moss':
      return mossNow(snap, water);
    case 'cushion':
      return cushionNow(snap, water, jar);
    case 'lichen':
      return lichenNow(snap, water, jar);
    case 'alpineSoil':
      return alpineSoilNow(snap, water, jar);
    case 'cold':
      return coldNow(snap, jar);
    case 'succulent':
      return succulentNow(snap, water, jar);
    case 'stone':
      return stoneNow(snap, jar);
    case 'litter':
      return litterNow(snap, water, jar);
    case 'soil':
      return soilNow(snap, water);
    case 'drainage':
      return drainageNow(water);
    case 'sand':
      return sandNow(snap, water, jar);
    case 'water':
      return waterNow(snap, water, jar);
    case 'dew':
      return dewNow(snap, jar);
    case 'air':
      return airNow(snap);
    case 'humid':
      return humidNow(snap, jar);
    case 'cork':
      return corkNow(snap);
  }
}

/** Whether this card's animal has drowned. */
const drownedTarget = (target: GuideTarget, world: FaunaWorld): boolean =>
  isIsopod(target) && world.isopods.some((iso) => iso.id === target.id && iso.mode === 'drowned');

/** "In this model" for the card in a kind of jar: a drowned pill bug or woodlouse has its own. */
export function modelNote(target: GuideTarget, world: FaunaWorld, jar: JarTypeId = 'classic'): ModelNote {
  if (drownedTarget(target, world)) return target.entry === 'woodlouse' ? DROWNED_WOODLOUSE_MODEL : DROWNED_MODEL;
  return modelFor(target.entry, jar);
}

/** The Guide index's label for an entry, or for one pill bug or woodlouse. */
export function indexLabel(target: GuideTarget, world: FaunaWorld): string {
  if (isIsopod(target)) return drownedTarget(target, world) ? `${cardTitle(target)} (drowned)` : cardTitle(target);
  return isSpringtail(target) ? 'Springtails' : GUIDE_ENTRIES[target.entry].name;
}
