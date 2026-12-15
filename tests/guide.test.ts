/**
 * The field guide (Phase 4b): every entry's three parts, "Right now" for each
 * state an animal or a part of the jar can be in, coma-safe wording, the
 * README quotes and the fact sheet, what a tap lands on (since 4b.1, an
 * animal only on or just beside its drawn body, with a near miss offered under
 * "Also here"), the card following one animal through a drowning, the loupe
 * and the guide taking turns, and saves that never carry the guide. Since
 * 0.6.0, the desert jar's own cards too: its woodlouse, succulent, stone and
 * burrow, sand and gravel, and "Too humid"; since 0.7.0, the alpine jar's:
 * its springtail, cushion plant, lichen, soil and "The cold".
 */
import { describe, expect, it } from 'vitest';
import README from '../README.md?raw';
import FACTS from '../docs/FIELD_GUIDE_FACTS.md?raw';
import FIXTURE from './fixtures/phase-4a.jar.json?raw';
import ENTRIES_SOURCE from '../src/guide/entries.ts?raw';
import { ANNOUNCE_INTERVAL_MS, CategoryAnnouncer } from '../src/guide/announcer';
import { MAX_ALSO, REFRESH_MS, alsoHere, indexItems, panToClear } from '../src/guide/controller';
import {
  DROWNED_MODEL,
  DROWNED_WOODLOUSE_MODEL,
  GUIDE_ENTRIES,
  GUIDE_ENTRY_IDS,
  GUIDE_ORDER,
  GUIDE_ORDERS,
  GUIDE_UI,
  cardTitle,
  duration,
  indexLabel,
  isIsopod,
  liveText,
  modelFor,
  modelNote,
  targetKey,
  whatItIs,
  type GuideEntryId,
  type GuideSnapshot,
  type GuideTarget,
  type PlaceEntryId,
} from '../src/guide/entries';
import {
  DESERT_LEAF_ON_PX,
  DESERT_LEAF_REACH_PX,
  NEARBY_SQUARE_PX,
  PILL_BUG_REACH_PX,
  SPRINGTAIL_REACH_PX,
  STONE_REACH_PX,
  animalTargets,
  highlightFor,
  hitTest,
  opens,
  type GuideScene,
} from '../src/guide/hitTest';
import { nextInspectMode } from '../src/guide/modes';
import { createFauna, settleFauna, type FaunaWorld } from '../src/render/fauna';
import { habitatFor, mossSurfaceAt } from '../src/render/habitat';
import { computeJarLayout, insideCavity as insideCavityish, insideJar, isopodMark, springtailMark, type JarLayout, type Rect } from '../src/render/jarCanvas';
import { desertDecorOf, litterLeavesPx, rosetteOutline, shelterOutline } from '../src/render/desertScene';
import { cushionOutline, lichenStoneOutline } from '../src/render/alpineScene';
import { shelterFor } from '../src/render/habitat';
import { captureJar, jarValidator, restoreLiveJar, serializeJar } from '../src/save/jarFile';
import { APP_VERSION, SCHEMA_VERSION } from '../src/save/schema';
import { ISOPOD_DROWNING_MINUTES, MINUTES_PER_HOUR } from '../src/simulation/constants';
import { ALPINE_JAR, DESERT_JAR, JAR_TYPE_IDS, jarType } from '../src/simulation/jarTypes';
import { environmentAt, type TerrariumState } from '../src/simulation/engine';
import { freshJar, paramsOf, play, pour, saveText, toggleSeal, type Running } from './save-harness';

const INSETS = { top: 72, bottom: 78, left: 0, right: 0 };
const PHONE = computeJarLayout(390, 844, INSETS);
const DESKTOP = computeJarLayout(1440, 900, INSETS);

const BANNED = /\b(dead|died|death|lethal|killed|dying)\b/i;
const NUMBER =
  /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|half|third|quarter|fifth|tenth|dozen)\b/i;
const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The "What it is" sentences corrected in 0.5.2 after checking them against sources. */
const CHECKED_AGAINST_SOURCES = [
  'The warmer it is, the more water can stay as vapour: water as an invisible gas.',
  'This water sits on top because every pore below is full, or because dry peat repels water.',
  'It is peeled off the living tree, and new bark grows back, ready to harvest again in about nine years.',
  'It has no true roots, so most kinds soak up water all over their leaves and stems.',
  'It has fourteen legs, and when startled it rolls into a tight, armoured ball.',
  'It breathes through lung-like patches under its back end, which work only while damp, so it needs damp places.',
];

/** Every table row in FIELD_GUIDE_FACTS.md, or in the section under one heading, as trimmed cells (headers and rules left out). */
function factRows(heading?: RegExp): string[][] {
  const text = heading ? (FACTS.split(heading)[1]?.split(/^## /m)[0] ?? '') : FACTS;
  return text
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) => line.split('|').slice(1, -1).map(normalise))
    .filter((cells) => cells[0] !== 'Sentence' && !/^-+$/.test(cells[0] ?? ''));
}

const words = (sentence: string): number => sentence.trim().split(/\s+/).length;

const pillBug = (id: number): GuideTarget => ({ entry: 'pillbug', id });
const springtail = (id: number): GuideTarget => ({ entry: 'springtail', id });
const woodlouse = (id: number): GuideTarget => ({ entry: 'woodlouse', id });
const place = (entry: PlaceEntryId): GuideTarget => ({ entry });
/** A fresh desert jar, as the app starts one: open, in bright light. */
const desertJar = (overrides: Partial<TerrariumState> = {}): Running => freshJar({ jarType: 'desert', ...overrides });
/** A fresh alpine jar, as the app starts one: sealed, by a window. */
const alpineJar = (overrides: Partial<TerrariumState> = {}): Running => freshJar({ jarType: 'alpine', ...overrides });
const alpineSpringtail = (id: number): GuideTarget => ({ entry: 'alpineSpringtail', id });
/** Every "What it is" sentence a card can show, in any jar, each once. */
const allWhat = (): string[] => [...new Set(GUIDE_ENTRY_IDS.flatMap((id) => JAR_TYPE_IDS.flatMap((jar) => [...whatItIs(id, jar)])))];
/** Every "In this model" note a card can show, in any jar. */
const allModels = () => [
  ...GUIDE_ENTRY_IDS.flatMap((id) => [GUIDE_ENTRIES[id].model, ...Object.values(GUIDE_ENTRIES[id].modelIn ?? {})]),
  DROWNED_MODEL,
  DROWNED_WOODLOUSE_MODEL,
];
/** Whether a point is in a rectangle, edges included, as the hit test reads one. */
const inRect = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** What a card reads, for a jar as the harness runs it (optionally with another state, same world). */
function snap(jar: Running, state: TerrariumState = jar.state): GuideSnapshot {
  const params = paramsOf(jar);
  return {
    state,
    sealed: jar.sealed,
    lightLevel: params.lightLevel,
    env: environmentAt(state.simTimeMinutes, params, jarType(state.jarType).climate),
    world: jar.world,
    habitat: habitatFor(state),
  };
}

/** What a tap sees: the jar drawn at a layout. */
function scene(jar: Running, layout: JarLayout = PHONE): GuideScene {
  const habitat = habitatFor(jar.state);
  settleFauna(jar.world, habitat);
  return { layout, state: jar.state, habitat, world: jar.world, sealed: jar.sealed, time: 0 };
}

const torpid = (s: TerrariumState): TerrariumState => ({ ...s, healthStatus: 'hypoxic_torpor', o2Ppm: 110_000 });
const comatose = (s: TerrariumState): TerrariumState => ({ ...s, healthStatus: 'lethal_anoxia', o2Ppm: 15_000 });
const atHour = (s: TerrariumState, hour: number): TerrariumState => ({ ...s, simTimeMinutes: 2 * 24 * MINUTES_PER_HOUR + hour * MINUTES_PER_HOUR });

/** A jar flooded over the moss, its animals given time to react. */
function floodedJar(ml = 260): Running {
  const jar = freshJar();
  pour(jar, ml);
  play(jar, 60, 1, 1);
  return jar;
}

/** The same jar with no animals, so only the parts of the jar are under a tap. */
function emptied(jar: Running): Running {
  return { ...jar, world: createFauna(0, 0, habitatFor(jar.state)) };
}

/** Every README simplification bullet, whitespace normalised. */
function simplifications(): string[] {
  const section = README.split(/^## Simplifications$/m)[1]?.split(/^## /m)[0] ?? '';
  return section
    .split(/^- /m)
    .slice(1)
    .map(normalise);
}

/** The confidence FIELD_GUIDE_FACTS.md gives a sentence, from the first table row that quotes it. */
function factConfidence(sentence: string): string | null {
  for (const line of FACTS.split('\n')) {
    const cells = line.split('|').map((cell) => normalise(cell));
    if (cells.length < 5) continue;
    if (cells[1] === sentence) return (cells[3] ?? '').toLowerCase();
  }
  return null;
}

/** Desert jars in the states their cards tell apart (each starts open, in bright light, at 07:00). */
function desertSweep(): Array<[string, Running]> {
  const night = desertJar();
  play(night, 16 * 6, 10, 10); // to 23:00: the woodlouse is out
  const sealed = desertJar();
  toggleSeal(sealed);
  play(sealed, 2 * 24 * 6, 10, 10); // two days sealed: too humid
  const flooded = desertJar();
  pour(flooded, 300);
  play(flooded, 30, 1, 1);
  const wet = desertJar();
  pour(wet, 20); // past field capacity: water drains to the bottom
  return [
    ['fresh', desertJar()],
    ['night', night],
    ['sealed', sealed],
    ['flooded', flooded],
    ['wet', wet],
    ['dry', desertJar({ soilWaterMm: 0.5 })],
    ['parched', desertJar({ succulentWaterGrams: 1 })],
  ];
}

/** Alpine jars in the states their cards tell apart (each starts sealed, by a window, at 07:00). */
function alpineSweep(): Array<[string, Running]> {
  const night = alpineJar();
  play(night, 16 * 6, 10, 10); // to 23:00
  const open = alpineJar();
  toggleSeal(open);
  const flooded = alpineJar();
  pour(flooded, 300);
  play(flooded, 30, 1, 1);
  const wet = alpineJar();
  pour(wet, 20); // past field capacity: water drains to the gravel
  return [
    ['fresh', alpineJar()],
    ['night', night],
    ['open', open],
    ['flooded', flooded],
    ['wet', wet],
    ['dry', alpineJar({ soilWaterMm: 1 })],
  ];
}

/** Every "Right now" a card can show, for a sweep of states, in every kind of jar. */
function everyCase(): Array<{ target: GuideTarget; snapshot: GuideSnapshot; label: string }> {
  const cases: Array<{ target: GuideTarget; snapshot: GuideSnapshot; label: string }> = [];
  const jars: Array<[string, Running]> = [
    ['fresh', freshJar()],
    ['flooded', floodedJar()],
    ['deluge', floodedJar(600)],
    ['dry', freshJar({ soilWaterMm: 4 })],
  ];
  const open = freshJar();
  toggleSeal(open);
  jars.push(['open', open]);
  for (const [name, jar] of desertSweep()) jars.push([`desert ${name}`, jar]);
  for (const [name, jar] of alpineSweep()) jars.push([`alpine ${name}`, jar]);
  for (const [name, jar] of jars) {
    for (const [health, state] of [
      ['active', jar.state],
      ['torpor', torpid(jar.state)],
      ['coma', comatose(jar.state)],
      ['night', atHour(jar.state, 23)],
      ['noon', atHour(jar.state, 12)],
    ] as const) {
      const snapshot = snap(jar, state);
      for (const item of indexItems(jar.world, jar.state.jarType)) cases.push({ target: item.target, snapshot, label: `${name}/${health}` });
      for (const st of jar.world.springtails) cases.push({ target: springtail(st.id), snapshot, label: `${name}/${health}` });
    }
  }
  return cases;
}

describe('field guide entries', () => {
  it('cover everything that can be tapped, in each kind of jar, each with all three parts', () => {
    expect([...GUIDE_ORDER].sort()).toEqual(['air', 'cork', 'dew', 'drainage', 'litter', 'moss', 'pillbug', 'soil', 'springtail', 'water']);
    expect(GUIDE_ORDERS.classic).toBe(GUIDE_ORDER);
    expect([...GUIDE_ORDERS.desert].sort()).toEqual(['air', 'cork', 'dew', 'humid', 'litter', 'sand', 'stone', 'succulent', 'water', 'woodlouse']);
    expect([...GUIDE_ORDERS.alpine].sort()).toEqual(['air', 'alpineSoil', 'alpineSpringtail', 'cold', 'cork', 'cushion', 'dew', 'lichen', 'litter', 'water']);
    expect([...GUIDE_ENTRY_IDS].sort()).toEqual([...new Set([...GUIDE_ORDERS.classic, ...GUIDE_ORDERS.desert, ...GUIDE_ORDERS.alpine])].sort());
    for (const jarId of JAR_TYPE_IDS) {
      const jar = jarId === 'desert' ? desertJar() : jarId === 'alpine' ? alpineJar() : freshJar();
      for (const id of GUIDE_ORDERS[jarId]) {
        const entry = GUIDE_ENTRIES[id];
        expect(entry.name.length, id).toBeGreaterThan(0);
        expect(whatItIs(id, jarId).length, id).toBeGreaterThanOrEqual(2);
        expect(whatItIs(id, jarId).length, id).toBeLessThanOrEqual(4);
        expect(entry.model.sentences.length, id).toBeGreaterThanOrEqual(1);
        expect(entry.model.sentences.length, id).toBeLessThanOrEqual(2);
        expect(entry.model.sentences, id).toContain(entry.model.quote);
        const model = modelFor(id, jarId);
        expect(model.sentences.length, id).toBeGreaterThanOrEqual(1);
        expect(model.sentences.length, id).toBeLessThanOrEqual(2);
        expect(model.sentences, id).toContain(model.quote);
        const target: GuideTarget =
          id === 'pillbug'
            ? pillBug(0)
            : id === 'springtail'
              ? springtail(0)
              : id === 'woodlouse'
                ? woodlouse(0)
                : id === 'alpineSpringtail'
                  ? alpineSpringtail(0)
                  : place(id);
        const now = liveText(target, snap(jar));
        expect(now.text.length, id).toBeGreaterThan(20);
        expect(now.category, `${jarId} ${id}`).not.toBe('missing');
      }
    }
    // A card from the other kind of jar says so rather than describing the wrong jar.
    expect(liveText(place('moss'), snap(desertJar())).category).toBe('missing');
    expect(liveText(place('succulent'), snap(freshJar())).category).toBe('missing');
    expect(liveText(place('cushion'), snap(freshJar())).category).toBe('missing');
    expect(liveText(place('moss'), snap(alpineJar())).category).toBe('missing');
  });

  it('gives the desert jar its own words where the moss jar’s would be wrong', () => {
    expect(whatItIs('water', 'classic')).toBe(GUIDE_ENTRIES.water.what);
    expect(whatItIs('water', 'desert').join(' ')).not.toMatch(/peat|moss/);
    expect(whatItIs('air', 'desert').join(' ')).not.toMatch(/moss/);
    for (const id of GUIDE_ORDERS.desert) {
      expect(whatItIs(id, 'desert').join(' '), id).not.toMatch(/\b(peat|moss|springtails?)\b/i);
    }
  });

  it('gives the alpine jar its own words where another jar’s would be wrong', () => {
    expect(whatItIs('water', 'alpine').join(' ')).not.toMatch(/\b(peat|moss|sand)\b/); // ("thousand" is fine)
    expect(whatItIs('air', 'alpine').join(' ')).not.toMatch(/moss|succulent/);
    for (const id of GUIDE_ORDERS.alpine) {
      expect(whatItIs(id, 'alpine').join(' '), id).not.toMatch(/\b(peat|sand|succulents?|woodlice|woodlouse|pill bugs?)\b/i);
    }
    // Only the cushion plant's card says "moss", to say it is not one.
    for (const id of GUIDE_ORDERS.alpine) if (id !== 'cushion') expect(whatItIs(id, 'alpine').join(' '), id).not.toMatch(/\bmoss\b/i);
    expect(whatItIs('cushion', 'alpine')).toContain('The jar’s plant is a mossy saxifrage: a flowering plant, not a moss, with soft, moss-like leaves.');
    // The lichen, in one plain sentence; the cold, in the vapour wording of 0.5.2.
    expect(whatItIs('lichen', 'alpine')[0]).toBe('A lichen is a fungus and an alga living together.');
    expect(whatItIs('cold', 'alpine')).toContain('The colder it is, the less water can stay as vapour, so dew forms more easily in cold air.');
    // The dew card keeps its words, but not the moss jar's 20 °C room.
    expect(whatItIs('dew', 'alpine')).toBe(GUIDE_ENTRIES.dew.what);
    expect(modelFor('dew', 'classic')).toBe(GUIDE_ENTRIES.dew.model);
    expect(modelFor('dew', 'alpine').quote).toContain('9 °C');
    expect(modelNote(place('dew'), alpineJar().world, 'alpine')).toBe(modelFor('dew', 'alpine'));
  });

  it('"What it is": two to four sentences of at most 20 words each', () => {
    for (const sentence of allWhat()) {
      expect(words(sentence), sentence).toBeLessThanOrEqual(20);
      expect(sentence, 'one sentence, ending in a full stop').toMatch(/^[A-Z][^.!?]*[.!]$/);
    }
  });

  it('"In this model" quotes a README simplification word for word', () => {
    const bullets = simplifications();
    expect(bullets.length).toBeGreaterThanOrEqual(8);
    for (const note of allModels()) {
      expect(
        bullets.some((bullet) => bullet.includes(normalise(note.quote))),
        note.quote,
      ).toBe(true);
    }
  });

  it('lists every "What it is" sentence in FIELD_GUIDE_FACTS.md, and uses numbers only where it rates the claim high', () => {
    for (const sentence of allWhat()) {
      const confidence = factConfidence(sentence);
      expect(confidence, sentence).toMatch(/^(high|medium)$/);
      if (NUMBER.test(sentence)) expect(confidence, sentence).toBe('high');
    }
    // The number words the guide uses are caught, the teens included.
    for (const phrase of ['fourteen legs', 'about nine years', 'one-fifth oxygen', 'ten thousand times']) expect(NUMBER.test(phrase), phrase).toBe(true);
  });

  it('never says that air "holds" water vapour, anywhere in the guide, in either jar', () => {
    const text = [
      ...GUIDE_ENTRY_IDS.flatMap((id) => [GUIDE_ENTRIES[id].name, ...GUIDE_ENTRIES[id].model.sentences]),
      ...allWhat(),
      ...DROWNED_MODEL.sentences,
      ...DROWNED_WOODLOUSE_MODEL.sentences,
      ...Object.values(GUIDE_UI),
      ...indexItems(freshJar().world).map((item) => item.label),
      ...indexItems(desertJar().world, 'desert').map((item) => item.label),
      ...indexItems(alpineJar().world, 'alpine').map((item) => item.label),
      ...everyCase().flatMap(({ target, snapshot }) => {
        const now = liveText(target, snapshot);
        return [now.text, now.announcement];
      }),
      ENTRIES_SOURCE, // every string in the module, shown or not
    ].map(normalise);
    // "Holds" (or hold, holding, held) and vapour in one sentence, either way round.
    const sentences = text.flatMap((line) => line.split(/(?<=[.!?])\s+/));
    const holds = /\b(hold|holds|holding|held)\b[^.!?]*\bvapou?rs?\b|\bvapou?rs?\b[^.!?]*\b(hold|holds|holding|held)\b/i;
    for (const sentence of sentences) expect(sentence).not.toMatch(holds);
    expect(text.join(' ').toLowerCase()).not.toContain('hold more water vapour');
    expect(text.join(' ').toLowerCase()).not.toContain('the air holds');
    expect(GUIDE_ENTRIES.dew.what[0]).toBe('The warmer it is, the more water can stay as vapour: water as an invisible gas.');
    // The check itself catches the old wording.
    expect('The air holds 62 % of the water vapour it could.').toMatch(holds);
    expect('Warm air can hold more water vapour.').toMatch(holds);
  });

  it('says what humidity is on the dew card: the vapour as a share of its limit at that temperature', () => {
    for (const jar of [freshJar(), desertJar(), alpineJar()]) {
      const rh = Math.round(jar.state.relativeHumidity);
      const now = liveText(place('dew'), snap(jar)).text;
      expect(now).toContain(`Humidity is ${rh} %: the vapour is at ${rh} % of its limit for this temperature.`);
    }
  });

  it('marks the six corrected sentences "checked against sources" in FIELD_GUIDE_FACTS.md, every other row "pending review", and lists no sentence the guide no longer says', () => {
    const rows = factRows();
    expect(rows.length).toBeGreaterThan(40);
    for (const cells of rows) {
      expect(cells, cells[0]).toHaveLength(5);
      expect(['checked against sources', 'pending review'], cells[0]).toContain(cells[4]);
    }
    const checked = rows.filter((cells) => cells[4] === 'checked against sources').map((cells) => cells[0]!);
    expect([...checked].sort()).toEqual([...CHECKED_AGAINST_SOURCES].sort());

    // One row per "What it is" sentence the guide says now, in either jar, and no other.
    const what = allWhat();
    for (const sentence of CHECKED_AGAINST_SOURCES) expect(what, sentence).toContain(sentence);
    expect(factRows(/^## What it is$/m).map((cells) => cells[0]).sort()).toEqual([...what].sort());
    // Every desert and alpine row is pending review.
    for (const id of ['woodlouse', 'succulent', 'stone', 'sand', 'humid', 'alpineSpringtail', 'cushion', 'lichen', 'alpineSoil', 'cold'] as const) {
      for (const sentence of GUIDE_ENTRIES[id].what) expect(rows.find((cells) => cells[0] === sentence)?.[4], sentence).toBe('pending review');
    }
    for (const id of ['water', 'air'] as const) {
      for (const sentence of whatItIs(id, 'alpine')) expect(rows.find((cells) => cells[0] === sentence)?.[4], sentence).toBe('pending review');
    }
    // The moss row's claim says "most kinds", as its sentence does.
    const mossRow = rows.find((cells) => cells[0] === 'It has no true roots, so most kinds soak up water all over their leaves and stems.')!;
    expect(mossRow[1]).toContain('most kinds take up water');
    expect(mossRow[1]).not.toMatch(/\bmany take up\b/);
    // Each real-world second sentence of "In this model" is one the guide says now.
    const model = allModels().flatMap((note) => note.sentences);
    const seconds = factRows(/^## In this model \(real-world second sentences\)$/m).map((cells) => cells[0]!);
    expect(seconds.length).toBeGreaterThan(0);
    for (const sentence of seconds) expect(model, sentence).toContain(sentence);
  });

  it('the index lists each pill bug, the springtails once, and every part of the jar', () => {
    const jar = freshJar();
    expect(indexItems(jar.world).map((item) => item.label)).toEqual([
      'Pill bug 1',
      'Pill bug 2',
      'Springtails',
      'Moss',
      'Leaf litter',
      'Standing water',
      'Soil',
      'Drainage layers',
      'Dew on the glass',
      'Air',
      'Cork',
    ]);
    jar.world.isopods[1]!.mode = 'drowned';
    expect(indexLabel(pillBug(1), jar.world)).toBe('Pill bug 2 (drowned)');
    expect(cardTitle(springtail(4))).toBe('Springtail 5');
  });

  it('the desert jar’s index lists its one woodlouse, unnumbered, and its own parts', () => {
    const jar = desertJar();
    expect(DESERT_JAR.animals.isopods).toBe(1);
    expect(indexItems(jar.world, 'desert').map((item) => item.label)).toEqual([
      'Woodlouse',
      'Succulent',
      'Flat stone and burrow',
      'Leaf litter',
      'Standing water',
      'Sand and gravel',
      'Dew on the glass',
      'Air',
      'Too humid',
      'Cork',
    ]);
    expect(indexItems(jar.world, 'desert')[0]!.target).toEqual(woodlouse(0));
    jar.world.isopods[0]!.mode = 'drowned';
    expect(indexLabel(woodlouse(0), jar.world)).toBe('Woodlouse (drowned)');
    expect(modelNote(woodlouse(0), jar.world)).toBe(DROWNED_WOODLOUSE_MODEL);
  });
});

describe('"Right now"', () => {
  it('describes an active, a torpid and a comatose pill bug, and says a coma can end', () => {
    const jar = freshJar();
    const active = liveText(pillBug(0), snap(jar));
    expect(active.category).toBe('active');
    expect(active.text).toMatch(/Oxygen is 20\.\d %/);
    const torpor = liveText(pillBug(0), snap(jar, torpid(jar.state)));
    expect(torpor.category).toBe('torpor');
    expect(torpor.text).toContain('11.0 %');
    expect(torpor.text).toContain('torpor');
    expect(torpor.text).toContain('13 %');
    const coma = liveText(pillBug(0), snap(jar, comatose(jar.state)));
    expect(coma.category).toBe('coma');
    expect(coma.text).toContain('anoxic coma');
    expect(coma.text).toMatch(/can recover once oxygen passes 3 %/);
    for (const t of [active, torpor, coma]) {
      expect(t.text).not.toMatch(BANNED);
      expect(t.text).not.toMatch(/drown/i);
    }
  });

  it('counts the minutes a pill bug has been under water, and how long it has left', () => {
    const jar = freshJar();
    const iso = jar.world.isopods[0]!;
    iso.submerged = 34;
    const under = liveText(pillBug(0), snap(jar));
    expect(under.category).toBe('underwater');
    expect(under.text).toContain('under for 34 minutes');
    expect(under.text).toContain(`can last ${duration(ISOPOD_DROWNING_MINUTES)}`);
    expect(under.text).toContain('needs air within 1 hour 26 minutes');
    expect(under.text).not.toMatch(BANNED);
    expect(under.text).not.toMatch(/drowned/i);
    iso.submerged = 35;
    expect(liveText(pillBug(0), snap(jar)).text).toContain('under for 35 minutes'); // rebuilt, not kept
  });

  it('says a drowned pill bug drowned, and that this, unlike a coma, is for good', () => {
    const jar = freshJar();
    jar.world.isopods[0]!.mode = 'drowned';
    const t = liveText(pillBug(0), snap(jar));
    expect(t.category).toBe('drowned');
    expect(t.text).toMatch(/drowned/);
    expect(t.text).toMatch(/cannot be undone/);
    expect(modelNote(pillBug(0), jar.world)).toBe(DROWNED_MODEL);
    expect(modelNote(pillBug(1), jar.world)).toBe(GUIDE_ENTRIES.pillbug.model);
  });

  it('describes springtails at home, rafting, torpid and in a coma', () => {
    const dry = freshJar();
    expect(liveText(springtail(0), snap(dry)).category).toBe('active');
    expect(liveText(springtail(0), snap(dry, torpid(dry.state))).category).toBe('torpor');
    expect(liveText(springtail(0), snap(dry, comatose(dry.state))).text).toContain('anoxic coma');
    const wet = floodedJar();
    const rafter = wet.world.springtails.find((st) => st.zone === 'water')!;
    const rafting = liveText(springtail(rafter.id), snap(wet));
    expect(rafting.category).toBe('rafting');
    expect(rafting.text).toMatch(/floats on the surface/);
    expect(rafting.text).toMatch(/\d+ springtails are afloat/);
  });

  it('tells a flooded jar from a dry one', () => {
    const dry = freshJar();
    const wet = floodedJar(600);
    const category = (jar: Running, target: GuideTarget): string => liveText(target, snap(jar, atHour(jar.state, 12))).category;
    expect(category(dry, place('water'))).toBe('none');
    expect(category(wet, place('water'))).toBe('over-moss');
    expect(category(dry, place('moss'))).toBe('growing');
    expect(category(wet, place('moss'))).toBe('submerged');
    expect(category(dry, place('litter'))).toBe('rotting');
    expect(category(wet, place('litter'))).toBe('underwater');
    expect(category(dry, place('soil'))).toBe('moist');
    expect(category(wet, place('soil'))).toBe('saturated');
    expect(category(wet, place('drainage'))).toBe('full');
    expect(category(dry, place('drainage'))).not.toBe('full');
    expect(category(freshJar({ soilWaterMm: 4 }), place('soil'))).toBe('dry');
    const deep = liveText(place('water'), snap(wet)).text;
    expect(deep).toMatch(/Water stands \d+\.\d cm deep/);
  });

  it('tells a sealed jar from an open one', () => {
    const sealed = freshJar();
    const open = freshJar();
    toggleSeal(open);
    expect(liveText(place('air'), snap(sealed)).category).toBe('fresh-sealed');
    expect(liveText(place('air'), snap(open)).category).toBe('fresh-open');
    expect(liveText(place('cork'), snap(sealed)).category).toBe('sealed');
    const cork = liveText(place('cork'), snap(open));
    expect(cork.category).toBe('open');
    expect(cork.text).toContain('420 ppm');
    expect(liveText(place('air'), snap(sealed, torpid(sealed.state))).category).toBe('low-sealed');
  });

  it('follows the dew from clear glass to running drops, and the moss into the night', () => {
    const jar = freshJar();
    const dew = (ml: number): string => liveText(place('dew'), snap(jar, { ...jar.state, condensedWaterMl: ml })).category;
    expect([dew(0), dew(0.3), dew(1)]).toEqual(['clear', 'beading', 'running']);
    expect(liveText(place('moss'), snap(jar, atHour(jar.state, 23))).category).toBe('dark');
    expect(liveText(place('air'), snap(jar)).text).toMatch(/Humidity: \d+ %/);
  });

  it('never calls a living animal dead, and says "drowned" only of a drowned pill bug', () => {
    const cases = everyCase();
    expect(cases.length).toBeGreaterThan(500);
    for (const { target, snapshot, label } of cases) {
      const live = liveText(target, snapshot);
      const drowned = isIsopod(target) && snapshot.world.isopods.some((iso) => iso.id === target.id && iso.mode === 'drowned');
      const words = [live.text, live.announcement, ...modelNote(target, snapshot.world).sentences, indexLabel(target, snapshot.world)].join(' ');
      expect(words, `${label} ${JSON.stringify(target)}`).not.toMatch(BANNED);
      if (!drowned) expect(words, `${label} ${JSON.stringify(target)}`).not.toMatch(/drowned/i);
    }
    const fixed = [...allWhat(), ...GUIDE_ENTRY_IDS.flatMap((id) => GUIDE_ENTRIES[id].model.sentences), ...Object.values(GUIDE_UI)].join(' ');
    expect(fixed).not.toMatch(BANNED);
    expect(fixed).not.toMatch(/drowned/i);
  });
});

describe('what a tap lands on', () => {
  const RANK: Readonly<Record<string, number>> = { water: 2, moss: 3, litter: 4, dew: 5, cork: 6, soil: 7, drainage: 7, air: 8 };
  const rankOf = (world: FaunaWorld, target: GuideTarget): number => {
    if (target.entry === 'pillbug') return world.isopods.some((iso) => iso.id === target.id && iso.mode === 'drowned') ? 1 : 0;
    if (target.entry === 'springtail') return 0;
    return RANK[target.entry]!;
  };

  it('finds something everywhere inside the jar, and only off the jar finds nothing', () => {
    for (const layout of [PHONE, DESKTOP]) {
      for (const jar of [freshJar(), floodedJar()]) {
        for (const sealed of [true, false]) {
          const sc = { ...scene(jar, layout), sealed };
          const step = layout === PHONE ? 5 : 9;
          for (let y = 0; y < layout.height; y += step) {
            for (let x = 0; x < layout.width; x += step) {
              const hit = hitTest(sc, x, y);
              if (insideJar(layout, sealed, x, y)) expect(hit.targets.length, `${x},${y}`).toBeGreaterThan(0);
              else if (hit.targets.length === 0) expect(hit.inside, `${x},${y}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it('lists what is under a tap in priority order, one of each kind, with any animal it just missed second', () => {
    const drownedJar = floodedJar(600);
    play(drownedJar, 140, 1, 1);
    expect(drownedJar.world.isopods.some((iso) => iso.mode === 'drowned')).toBe(true);
    const missedKinds = new Set<GuideEntryId>();
    for (const jar of [freshJar(), floodedJar(), drownedJar]) {
      const sc = scene(jar);
      const animals = animalTargets(sc);
      for (let y = PHONE.corkTop - 10; y < PHONE.shelfY + 10; y += 3) {
        for (let x = PHONE.innerLeft - 30; x < PHONE.innerRight + 30; x += 3) {
          const targets = hitTest(sc, x, y).targets;
          const where = `${x},${y}: ${targets.map(targetKey).join(',')}`;
          const opened = new Set(animals.filter((a) => opens(a, x, y)).map((a) => targetKey(a.target)));
          // Listed for "Also here" only: its square holds the tap, but the tap is too far from its body to open it.
          const missed = targets.filter((t) => (t.entry === 'pillbug' || t.entry === 'springtail') && !opened.has(targetKey(t)));
          expect(targets.slice(1, 1 + missed.length), where).toEqual(missed);
          for (const t of missed) {
            const animal = animals.find((a) => targetKey(a.target) === targetKey(t))!;
            expect(inRect(animal.nearby, x, y), where).toBe(true);
            missedKinds.add(t.entry);
          }
          // Every kind of animal whose square holds the tap is on the list, opened or missed.
          if (targets.length > 0) {
            for (const a of animals) if (inRect(a.nearby, x, y)) expect(targets.some((t) => t.entry === a.target.entry), where).toBe(true);
          }
          const ranks = targets.filter((t) => !missed.includes(t)).map((t) => rankOf(jar.world, t));
          expect([...ranks].sort((a, b) => a - b), where).toEqual(ranks);
          expect(new Set(targets.map((t) => t.entry)).size).toBe(targets.length);
        }
      }
    }
    expect([...missedKinds].sort()).toEqual(['pillbug', 'springtail']);
  });

  it('opens a pill bug within 8 px of its body and a springtail within 2 px, the same at every size, and offers either from a 44 px square', () => {
    for (const layout of [PHONE, DESKTOP, computeJarLayout(320, 640, INSETS)]) {
      const jar = floodedJar();
      const sc = scene(jar, layout);
      const targets = animalTargets(sc);
      expect(targets).toHaveLength(32);
      for (const a of targets) {
        // The square that offers a near miss: at least 44 × 44 px, centred where the animal is drawn, round all of its tap area.
        expect(a.nearby.w).toBeGreaterThanOrEqual(NEARBY_SQUARE_PX);
        expect(a.nearby.h).toBeGreaterThanOrEqual(NEARBY_SQUARE_PX);
        expect(a.nearby.x + a.nearby.w / 2).toBeCloseTo(a.mark.x, 9);
        expect(a.nearby.y + a.nearby.h / 2).toBeCloseTo(a.mark.y, 9);
        // The same reach in CSS px at every size: only the body scales with the jar.
        if (a.area.kind === 'rect') {
          expect(a.target.entry).toBe('pillbug');
          expect(a.area.rect.w / 2 - a.mark.halfW).toBeCloseTo(PILL_BUG_REACH_PX, 9);
          expect(a.area.rect.h / 2 - a.mark.halfH).toBeCloseTo(PILL_BUG_REACH_PX, 9);
          expect(a.area.rect.x + a.area.rect.w / 2).toBeCloseTo(a.mark.x, 9);
          expect(a.area.rect.y + a.area.rect.h / 2).toBeCloseTo(a.mark.y, 9);
          expect(a.nearby.w).toBeGreaterThanOrEqual(a.area.rect.w);
          expect(a.nearby.h).toBeGreaterThanOrEqual(a.area.rect.h);
        } else {
          expect(a.target.entry).toBe('springtail');
          expect(a.area.r - Math.max(a.mark.halfW, a.mark.halfH)).toBeCloseTo(SPRINGTAIL_REACH_PX, 9);
          expect([a.area.x, a.area.y]).toEqual([a.mark.x, a.mark.y]);
          expect(a.nearby.w).toBeGreaterThanOrEqual(2 * a.area.r);
        }
      }
      for (const iso of jar.world.isopods) {
        const drawn = isopodMark(layout, iso);
        const mine = targets.find((a) => targetKey(a.target) === targetKey(pillBug(iso.id)))!;
        expect(mine.mark).toEqual(drawn);
        // A tap on the drawn body opens this pill bug's card.
        expect(hitTest(sc, drawn.x, drawn.y).targets[0]).toEqual(pillBug(iso.id));
      }
      for (const st of jar.world.springtails) {
        const drawn = springtailMark(layout, sc.habitat, st, jar.world.ripples, 0);
        expect(hitTest(sc, drawn.x, drawn.y).targets[0]).toEqual(springtail(st.id));
      }
    }
  });

  /** One springtail and nothing else alive, sitting in the moss in the middle of the jar. */
  function springtailInMoss(layout: JarLayout): { sc: GuideScene; id: number; x: number; y: number; r: number } {
    const jar = freshJar();
    jar.world = createFauna(0, 1, habitatFor(jar.state));
    const sc = scene(jar, layout);
    const st = jar.world.springtails[0]!;
    st.zone = 'surface';
    st.x = 4.75;
    st.y = sc.habitat.mossBase + 0.15;
    const mark = springtailMark(layout, sc.habitat, st, [], 0);
    return { sc, id: st.id, x: mark.x, y: mark.y, r: Math.max(mark.halfW, mark.halfH) };
  }

  it('opens a springtail on its body and up to 2 px from its edge, and the moss from 3 px, with the springtail under "Also here"', () => {
    for (const layout of [PHONE, DESKTOP]) {
      const { sc, id, x, y, r } = springtailInMoss(layout);
      const first = (dx: number, dy: number): GuideTarget | undefined => hitTest(sc, x + dx, y + dy).targets[0];
      const out = r + SPRINGTAIL_REACH_PX - 1e-9; // 2 px from the edge, less a hair of floating-point rounding
      expect(first(0, 0)).toEqual(springtail(id)); // on the body
      expect(first(r, 0)).toEqual(springtail(id)); // its edge
      expect(first(out, 0)).toEqual(springtail(id));
      expect(first(-out, 0)).toEqual(springtail(id));
      expect(first(0, out)).toEqual(springtail(id));
      expect(first(0, -out)).toEqual(springtail(id));
      expect(first(out * Math.SQRT1_2, -out * Math.SQRT1_2)).toEqual(springtail(id));
      const offered = (dx: number, dy: number): void => {
        const hit = hitTest(sc, x + dx, y + dy).targets;
        expect(hit[0]?.entry, `${dx},${dy}`).not.toBe('springtail');
        expect(alsoHere(hit, hit[0]!), `${dx},${dy}`).toContainEqual(springtail(id));
      };
      offered(out, -out); // a disc, not a square: the corner of the square round it misses
      for (const dx of [r + 3, -(r + 3), r + 9, r + 15]) {
        const hit = hitTest(sc, x + dx, y).targets;
        expect(hit[0], `${dx} px`).toEqual(place('moss'));
        expect(alsoHere(hit, hit[0]!)[0], `${dx} px`).toEqual(springtail(id));
        expect(alsoHere(hit, hit[0]!).length).toBeLessThanOrEqual(MAX_ALSO);
      }
      // The corner of the 44 px square it had until 4b.1: no longer the springtail's, but it is still offered.
      offered(21, -21);
      // Out of its square, it is not offered at all.
      expect(hitTest(sc, x + 23, y).targets).not.toContainEqual(springtail(id));
      expect(hitTest(sc, x + 30, y).targets).not.toContainEqual(springtail(id));
    }
  });

  it('opens a pill bug, living or drowned, within 8 px of its body, and offers it under "Also here" out to its 44 × 44 px square', () => {
    const jar = freshJar();
    jar.world = createFauna(2, 0, habitatFor(jar.state)); // two pill bugs, no springtails
    const sc = scene(jar);
    const [living, drowned] = jar.world.isopods;
    living!.x = 2.2;
    drowned!.x = 7.3;
    drowned!.mode = 'drowned';
    for (const iso of [living!, drowned!]) {
      const mine = animalTargets(sc).find((a) => targetKey(a.target) === targetKey(pillBug(iso.id)))!;
      expect(mine.drowned).toBe(iso.mode === 'drowned');
      const { x, y, halfW, halfH } = mine.mark;
      const w = halfW + PILL_BUG_REACH_PX - 1e-9; // 8 px beyond its body, less a hair of floating-point rounding
      const h = halfH + PILL_BUG_REACH_PX - 1e-9;
      for (const [dx, dy] of [[0, 0], [halfW, 0], [-halfW, -halfH], [w, 0], [-w, 0], [0, h], [0, -h], [w, h], [-w, -h], [w, -h], [-w, h]] as const) {
        expect(hitTest(sc, x + dx, y + dy).targets[0], `${iso.mode} ${dx},${dy}`).toEqual(pillBug(iso.id));
      }
      // At 390 px its tap area (about 42 × 24 px) fits inside the 44 px square, and between the two it is offered.
      const sqW = mine.nearby.w / 2;
      const sqH = mine.nearby.h / 2;
      expect(sqW).toBeCloseTo(NEARBY_SQUARE_PX / 2, 9);
      expect(sqH).toBeCloseTo(NEARBY_SQUARE_PX / 2, 9);
      expect(w).toBeLessThan(sqW);
      expect(h).toBeLessThan(sqH);
      const midW = (w + sqW) / 2;
      const midH = (h + sqH) / 2;
      for (const [dx, dy] of [[midW, 0], [-midW, 0], [0, midH], [0, -midH], [0, -(sqH - 0.5)], [midW, -(sqH - 0.5)]] as const) {
        const hit = hitTest(sc, x + dx, y + dy).targets;
        expect(hit[0]?.entry, `${iso.mode} ${dx},${dy}`).not.toBe('pillbug');
        expect(alsoHere(hit, hit[0]!)[0], `${iso.mode} ${dx},${dy}`).toEqual(pillBug(iso.id));
      }
      // Out of its square, it is not offered at all.
      for (const [dx, dy] of [[sqW + 1, 0], [-(sqW + 1), 0], [0, sqH + 1], [0, -(sqH + 1)]] as const) {
        expect(hitTest(sc, x + dx, y + dy).targets, `${iso.mode} ${dx},${dy}`).not.toContainEqual(pillBug(iso.id));
      }
    }
  });

  it('between two animals, the one whose centre is nearest wins', () => {
    const jar = freshJar();
    jar.world = createFauna(0, 2, habitatFor(jar.state)); // just two springtails
    const [a, b] = jar.world.springtails;
    const sc = scene(jar);
    a!.zone = b!.zone = 'surface';
    a!.x = 4;
    b!.x = a!.x + 12 / PHONE.scale;
    b!.y = a!.y;
    const ma = springtailMark(PHONE, sc.habitat, a!, [], 0);
    const mb = springtailMark(PHONE, sc.habitat, b!, [], 0);
    expect(hitTest(sc, ma.x + 3, ma.y).targets[0]).toEqual(springtail(a!.id));
    expect(hitTest(sc, mb.x - 3, mb.y).targets[0]).toEqual(springtail(b!.id));
    expect(hitTest(sc, ma.x + 3, ma.y).targets.filter((t) => t.entry === 'springtail')).toHaveLength(1);
  });

  it('puts a living animal before a drowned one, even when the drowned one is nearer', () => {
    const jar = freshJar();
    jar.world = createFauna(2, 1, habitatFor(jar.state)); // two pill bugs and one springtail
    const bug = jar.world.isopods[0]!;
    jar.world.isopods[1]!.x = bug.x > 4.75 ? 0.8 : 8.7;
    bug.mode = 'drowned';
    const sc = scene(jar);
    const body = isopodMark(PHONE, bug);
    const st = jar.world.springtails[0]!;
    st.zone = 'surface';
    st.x = (body.x - PHONE.innerLeft + 4) / PHONE.scale; // 4 px from the drowned bug's centre
    st.y = (PHONE.surfaceY - body.y) / PHONE.scale;
    // 1 px from the drowned bug and 3 px from the springtail: a tap that opens both.
    const tap = { x: body.x + 1, y: body.y };
    const opened = animalTargets(sc).filter((a) => opens(a, tap.x, tap.y)).map((a) => a.target);
    expect(opened).toEqual(expect.arrayContaining([springtail(st.id), pillBug(bug.id)]));
    const targets = hitTest(sc, tap.x, tap.y).targets;
    expect(targets[0]).toEqual(springtail(st.id));
    expect(targets[1]).toEqual(pillBug(bug.id));
  });

  it('ranks standing water over moss, moss over litter, litter over soil, and leaves the air for last', () => {
    const wet = emptied(floodedJar(600));
    const sw = scene(wet);
    const mid = (PHONE.innerLeft + PHONE.innerRight) / 2;
    const inMoss = PHONE.surfaceY - (sw.habitat.mossBase + 0.15) * PHONE.scale;
    expect(hitTest(sw, mid, inMoss).targets.map((t) => t.entry).slice(0, 2)).toEqual(['water', 'moss']);

    const dry = emptied(freshJar());
    const sd = scene(dry);
    let mossOverLitter = false;
    for (let x = PHONE.innerLeft + 30; x < PHONE.innerRight - 30 && !mossOverLitter; x += 2) {
      const top = mossSurfaceAt(sd.habitat, (x - PHONE.innerLeft) / PHONE.scale);
      for (let y = PHONE.surfaceY - top * PHONE.scale; y <= PHONE.surfaceY; y += 1) {
        const entries = hitTest(sd, x, y).targets.map((t) => t.entry);
        if (entries.includes('moss') && entries.includes('litter')) {
          expect(entries.indexOf('moss')).toBeLessThan(entries.indexOf('litter'));
          mossOverLitter = true;
          break;
        }
      }
    }
    expect(mossOverLitter).toBe(true);
    expect(hitTest(sd, mid, PHONE.surfaceY + 4).targets.map((t) => t.entry)).toEqual(['litter', 'soil']);
    expect(hitTest(sd, mid, PHONE.charcoalTop + 6).targets.map((t) => t.entry)).toEqual(['drainage']);
    expect(hitTest(sd, mid, (PHONE.innerTop + PHONE.surfaceY) / 2).targets.map((t) => t.entry)).toEqual(['air']);
    expect(hitTest(sd, PHONE.innerLeft + 6, (PHONE.innerTop + PHONE.surfaceY) / 2).targets.map((t) => t.entry)).toEqual(['dew']);
    expect(hitTest(sd, mid, PHONE.corkTop + 8).targets.map((t) => t.entry)).toEqual(['cork']);
    const off = hitTest(sd, 5, 5);
    expect(off.inside).toBe(false);
    expect(off.targets).toEqual([]);
  });

  it('lets every entry be reached by a tap', () => {
    const seen = new Set<string>();
    for (const jar of [freshJar(), floodedJar()]) {
      const sc = scene(jar);
      for (let y = 0; y < PHONE.height; y += 4) for (let x = 0; x < PHONE.width; x += 4) for (const t of hitTest(sc, x, y).targets) seen.add(t.entry);
    }
    expect([...seen].sort()).toEqual([...GUIDE_ORDER].sort());
  });

  it('rings the subject where it is drawn, and rings no water when there is none', () => {
    const jar = freshJar();
    const sc = scene(jar);
    const ring = highlightFor(sc, pillBug(1));
    const body = isopodMark(PHONE, jar.world.isopods[1]!);
    expect(ring).toMatchObject({ kind: 'circle', x: body.x, y: body.y });
    expect(highlightFor(sc, place('water'))).toBeNull();
    expect(highlightFor(scene(floodedJar()), place('water'))).toMatchObject({ kind: 'rects' });
    expect(highlightFor(sc, place('cork'))).toMatchObject({ kind: 'polygon' });
  });
});

describe('the desert jar’s cards, right now', () => {
  /** A desert jar played on to 23:00 on day 1, when its woodlouse is out. */
  const nightJar = (overrides: Partial<TerrariumState> = {}): Running => {
    const jar = desertJar(overrides);
    play(jar, 16 * 6, 10, 10);
    return jar;
  };

  it('the woodlouse shelters in its burrow by day, comes out at night, and stays in when the surface is dry', () => {
    const day = desertJar();
    play(day, 5 * 6, 10, 10); // noon
    const sheltering = liveText(woodlouse(0), snap(day));
    expect(day.world.isopods[0]!.mode).toBe('sheltering');
    expect(sheltering.category).toBe('sheltering');
    expect(sheltering.text).toContain('sheltering in its burrow under the stone, because it is daytime');
    expect(sheltering.announcement).toBe('Woodlouse: in its burrow.');

    const night = nightJar();
    const out = liveText(woodlouse(0), snap(night));
    expect(out.category).toBe('out');
    expect(out.text).toMatch(/on the gravel/);
    expect(out.announcement).toBe('Woodlouse: out on the surface.');

    const dry = nightJar({ soilWaterMm: 0.5 });
    const stays = liveText(woodlouse(0), snap(dry));
    expect(stays.category).toBe('sheltering');
    expect(stays.text).toContain('because the surface is dry');
    for (const t of [sheltering, out, stays]) expect(t.text).toMatch(/Oxygen is \d+\.\d % of the air/);
  });

  it('the woodlouse under water, torpid, in a coma and drowned, in coma-safe words', () => {
    const jar = desertJar();
    const iso = jar.world.isopods[0]!;
    iso.submerged = 20;
    const under = liveText(woodlouse(0), snap(jar));
    expect(under.category).toBe('underwater');
    expect(under.text).toContain('Water has filled its burrow, and woodlice breathe air.');
    expect(under.text).toContain('a woodlouse can last');
    iso.submerged = 0;
    expect(liveText(woodlouse(0), snap(jar, torpid(jar.state))).text).toMatch(/^It has rolled up in its burrow under the stone\./);
    expect(liveText(woodlouse(0), snap(jar, comatose(jar.state))).text).toMatch(/^It is lying still in its burrow under the stone\. .*can recover/);
    iso.mode = 'drowned';
    expect(liveText(woodlouse(0), snap(jar)).category).toBe('drowned');
  });

  it('the succulent stores carbon dioxide as acid at night and makes food from it by day', () => {
    const jar = desertJar();
    const night = liveText(place('succulent'), snap(jar, atHour(jar.state, 23)));
    expect(night.category).toBe('night');
    expect(night.text).toMatch(/^It is night, so its leaf pores are open\. It is taking in carbon dioxide and storing it as acid: the store is \d+ % full\./);
    expect(night.announcement).toBe('Succulent: storing carbon dioxide.');
    const full = liveText(place('succulent'), snap(jar, { ...atHour(jar.state, 23), storedAcidUmol: 1e6 }));
    expect(full.category).toBe('night-full');
    const day = liveText(place('succulent'), snap(jar, atHour(jar.state, 12)));
    expect(day.category).toBe('day');
    expect(day.text).toContain('turning its stored acid into food and giving off oxygen');
    const spent = liveText(place('succulent'), snap(jar, { ...atHour(jar.state, 12), storedAcidUmol: 0 }));
    expect(spent.category).toBe('day-spent');
    const parched = liveText(place('succulent'), snap(desertJar({ succulentWaterGrams: 1 })));
    expect(parched.category).toBe('parched');
    for (const t of [night, day, parched]) expect(t.text).toMatch(/It has \d\.\d\d g of dry matter, and its leaves are \d+ % full of water\./);
    const flooded = desertJar();
    pour(flooded, 400);
    expect(liveText(place('succulent'), snap(flooded)).category).toBe('submerged');
  });

  it('the stone and burrow, the sand and gravel, and standing water follow the jar', () => {
    const fresh = desertJar();
    expect(liveText(place('stone'), snap(fresh)).text).toBe('The woodlouse is sheltering in the burrow under the stone.');
    expect(liveText(place('stone'), snap(nightJar())).text).toBe('The burrow under the stone is empty: the woodlouse is out.');
    const flooded = desertJar();
    pour(flooded, 300);
    expect(liveText(place('stone'), snap(flooded)).category).toBe('flooded');

    const sand = (jar: Running): string => liveText(place('sand'), snap(jar)).category;
    const wet = desertJar();
    pour(wet, 20);
    expect([sand(fresh), sand(desertJar({ soilWaterMm: 0.5 })), sand(wet), sand(flooded)]).toEqual(['moist', 'dry', 'draining', 'saturated']);
    expect(liveText(place('sand'), snap(wet)).text).toMatch(/Extra water has drained to the bottom of the jar: \d+(\.\d)? mL, \d\.\d cm deep\./);

    const water = liveText(place('water'), snap(flooded));
    expect(water.text).toMatch(/^Water stands \d+\.\d cm deep over the gravel/);
    expect(water.text).not.toMatch(/moss|soil|pill bug/);
    expect(liveText(place('litter'), snap(fresh)).category).toBe('rotting');
  });

  it('"Too humid" warns once a sealed desert jar passes 90 % humidity, and says how to dry it out', () => {
    const open = desertJar();
    const fine = liveText(place('humid'), snap(open));
    expect(fine.category).toBe('fine');
    expect(fine.text).toMatch(/^Humidity is \d+ %, dry enough for a desert jar, which counts as too humid over 90 %\.$/);
    const sealed = desertJar();
    toggleSeal(sealed);
    play(sealed, 2 * 24 * 6, 10, 10);
    expect(sealed.state.relativeHumidity).toBeGreaterThan(90);
    const humid = liveText(place('humid'), snap(sealed));
    expect(humid.category).toBe('too-humid');
    expect(humid.text).toContain('Lift the cork to let the jar dry out.');
    expect(humid.announcement).toBe('Too humid: the air is too humid for a desert jar.');
  });
});

describe('what a tap lands on, in the desert jar', () => {
  const RANK: Readonly<Record<string, number>> = { water: 2, succulent: 3, stone: 4, litter: 5, dew: 6, cork: 7, sand: 8, air: 9, humid: 10 };
  /** A dry leaf tapped on itself comes straight after standing water: the leaves lie in front of the plant and the stone. */
  const rankOf = (world: FaunaWorld, target: GuideTarget, onLeaf: boolean): number => {
    if (target.entry === 'woodlouse') return world.isopods.some((iso) => iso.id === target.id && iso.mode === 'drowned') ? 1 : 0;
    if (target.entry === 'litter' && onLeaf) return 2.5;
    return RANK[target.entry]!;
  };
  const flooded = (): Running => {
    const jar = desertJar();
    pour(jar, 300);
    play(jar, 30, 1, 1);
    return jar;
  };
  const night = (): Running => {
    const jar = desertJar();
    play(jar, 16 * 6, 10, 10);
    return jar;
  };

  it('finds something everywhere inside the jar, lists it in priority order, one of each kind, and only off the jar finds nothing', () => {
    for (const layout of [PHONE, DESKTOP]) {
      for (const jar of [desertJar(), flooded(), night()]) {
        for (const sealed of [true, false]) {
          const sc = { ...scene(jar, layout), sealed };
          const animals = animalTargets(sc);
          const leaves = litterLeavesPx(layout, desertDecorOf(DESERT_JAR), jar.state.detritusGrams);
          const step = layout === PHONE ? 5 : 9;
          for (let y = 0; y < layout.height; y += step) {
            for (let x = 0; x < layout.width; x += step) {
              const hit = hitTest(sc, x, y);
              const where = `${x},${y}: ${hit.targets.map(targetKey).join(',')}`;
              if (insideJar(layout, sealed, x, y)) expect(hit.targets.length, where).toBeGreaterThan(0);
              else if (hit.targets.length === 0) expect(hit.inside, where).toBe(false);
              const opened = new Set(animals.filter((a) => opens(a, x, y)).map((a) => targetKey(a.target)));
              const ranked = hit.targets.filter((t) => t.entry !== 'woodlouse' || opened.has(targetKey(t)));
              const onLeaf =
                insideCavityish(layout, x, y) &&
                leaves.some((leaf) => Math.abs(x - leaf.x) <= leaf.rx + DESERT_LEAF_ON_PX && Math.abs(y - leaf.y) <= leaf.ry + DESERT_LEAF_ON_PX);
              const ranks = ranked.map((t) => rankOf(jar.world, t, onLeaf));
              expect([...ranks].sort((a, b) => a - b), where).toEqual(ranks);
              expect(new Set(hit.targets.map((t) => t.entry)).size, where).toBe(hit.targets.length);
              expect(hit.targets.some((t) => ['pillbug', 'springtail', 'moss', 'soil', 'drainage'].includes(t.entry)), where).toBe(false);
            }
          }
        }
      }
    }
  });

  it('lets every desert card be reached by a tap, the air bringing "Too humid" with it', () => {
    const seen = new Set<string>();
    for (const jar of [desertJar(), flooded(), night()]) {
      const sc = scene(jar);
      for (let y = 0; y < PHONE.height; y += 3) for (let x = 0; x < PHONE.width; x += 3) for (const t of hitTest(sc, x, y).targets) seen.add(t.entry);
    }
    expect([...seen].sort()).toEqual([...GUIDE_ORDERS.desert].sort());
    const sc = scene(desertJar());
    const mid = (PHONE.innerLeft + PHONE.innerRight) / 2;
    expect(hitTest(sc, mid, (PHONE.innerTop + PHONE.surfaceY) / 2).targets.map((t) => t.entry)).toEqual(['air', 'humid']);
  });

  it('opens the succulent on its leaves, the stone on itself, its burrow and 4 px round it, and the sand below', () => {
    for (const layout of [PHONE, DESKTOP]) {
      const jar = desertJar();
      jar.world.isopods[0]!.mode = 'walking'; // out of the way, so only the parts of the jar are under a tap
      jar.world.isopods[0]!.x = 1;
      const sc = scene(jar, layout);
      const s = layout.scale;
      const plant = DESERT_JAR.plant;
      const shelter = shelterFor(DESERT_JAR)!;
      const xAt = (cm: number): number => layout.innerLeft + cm * s;
      const yAt = (cm: number): number => layout.surfaceY - cm * s;
      // The middle of the rosette, and a leaf tip.
      expect(hitTest(sc, xAt(plant.kind === 'succulent' ? plant.xCm : 0), yAt(0.6)).targets[0]).toEqual(place('succulent'));
      const outline = rosetteOutline(layout, DESERT_JAR, desertDecorOf(DESERT_JAR), jar.state);
      expect(outline.length).toBeGreaterThan(4);
      // The stone's top, just above it, and the burrow under its edge.
      const stoneMid = (shelter.stoneX0 + shelter.stoneX1) / 2 + 0.6;
      expect(hitTest(sc, xAt(stoneMid), yAt(shelter.stoneTop / 2)).targets[0]).toEqual(place('stone'));
      expect(hitTest(sc, xAt(stoneMid), yAt(shelter.stoneTop) - (STONE_REACH_PX - 1)).targets[0]).toEqual(place('stone'));
      expect(hitTest(sc, xAt(stoneMid), yAt(shelter.stoneTop) - (STONE_REACH_PX + 2)).targets[0]?.entry).not.toBe('stone');
      const burrowX = (shelter.burrowX0 + shelter.burrowX1) / 2 + 0.4;
      const inBurrow = hitTest(sc, xAt(burrowX), yAt(shelter.burrowFloor / 2)).targets.map((t) => t.entry);
      expect(inBurrow[0]).toBe('stone');
      expect(inBurrow).toContain('sand');
      expect(insidePolygonish(shelterOutline(layout, shelter), xAt(burrowX), yAt(shelter.burrowFloor / 2))).toBe(true);
      // Deep in the sand, only the sand.
      expect(hitTest(sc, xAt(4.75), layout.innerBottom - 20).targets.map((t) => t.entry)).toEqual(['sand']);
    }
  });

  it('opens the dry leaves within 8 px of each, and nowhere else on the gravel', () => {
    const jar = desertJar();
    jar.world.isopods[0]!.mode = 'walking';
    jar.world.isopods[0]!.x = 9;
    const sc = scene(jar);
    const leaves = litterLeavesPx(PHONE, desertDecorOf(DESERT_JAR), jar.state.detritusGrams);
    expect(leaves.length).toBeGreaterThan(0);
    // Clear of the rosette and of the stone and burrow (with the stone's reach), across the whole surface band.
    const hull = rosetteOutline(PHONE, DESERT_JAR, desertDecorOf(DESERT_JAR), jar.state);
    const shelter = shelterFor(DESERT_JAR)!;
    const xAt = (cm: number): number => PHONE.innerLeft + cm * PHONE.scale;
    const clear = (x: number): boolean =>
      (x < Math.min(...hull.map(([hx]) => hx)) || x > Math.max(...hull.map(([hx]) => hx))) &&
      (x < xAt(shelter.burrowX0 - 0.05) - STONE_REACH_PX || x > xAt(shelter.stoneX1) + STONE_REACH_PX);
    // Every leaf that shows opens on itself, even in front of the stone or the plant, and is offered from 8 px away.
    for (const leaf of leaves) {
      expect(hitTest(sc, leaf.x, leaf.y).targets[0], `leaf at ${leaf.x}`).toEqual(place('litter'));
      expect(hitTest(sc, leaf.x + leaf.rx + DESERT_LEAF_ON_PX - 0.5, leaf.y).targets[0], `leaf at ${leaf.x}`).toEqual(place('litter'));
      expect(hitTest(sc, leaf.x, leaf.y - (leaf.ry + DESERT_LEAF_REACH_PX - 0.5)).targets.map((t) => t.entry), `leaf at ${leaf.x}`).toContain('litter');
    }
    // Gravel with no leaf near it opens the sand and gravel.
    for (let x = PHONE.innerLeft + 30; x < PHONE.innerRight - 30; x += 2) {
      const near = leaves.some((leaf) => Math.abs(x - leaf.x) <= leaf.rx + DESERT_LEAF_REACH_PX);
      const entries = hitTest(sc, x, PHONE.surfaceY + 6).targets.map((t) => t.entry);
      if (!near && clear(x)) expect(entries[0], `${x}`).toBe('sand');
    }
  });

  it('opens the woodlouse within 8 px of its body, in its burrow or out, and offers it from its 44 px square', () => {
    for (const jar of [desertJar(), night()]) {
      const sc = scene(jar);
      const [lou] = animalTargets(sc);
      expect(lou!.target).toEqual(woodlouse(0));
      const { x, y, halfW, halfH } = lou!.mark;
      const w = halfW + PILL_BUG_REACH_PX - 1e-9;
      const h = halfH + PILL_BUG_REACH_PX - 1e-9;
      for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h], [w, h], [-w, -h]] as const) {
        expect(hitTest(sc, x + dx, y + dy).targets[0], `${dx},${dy}`).toEqual(woodlouse(0));
      }
      expect(lou!.nearby.w).toBeGreaterThanOrEqual(NEARBY_SQUARE_PX);
      const sq = lou!.nearby.w / 2;
      if (w < sq - 1) {
        const hit = hitTest(sc, x + (w + sq) / 2, y).targets;
        expect(hit[0]?.entry).not.toBe('woodlouse');
        expect(alsoHere(hit, hit[0]!)[0]).toEqual(woodlouse(0));
      }
    }
  });

  it('rings the succulent, the stone and burrow, the sand and the air where they are drawn', () => {
    const jar = desertJar();
    const sc = scene(jar);
    expect(highlightFor(sc, place('succulent'))).toMatchObject({ kind: 'polygon' });
    expect(highlightFor(sc, place('stone'))).toMatchObject({ kind: 'polygon' });
    expect(highlightFor(sc, place('sand'))).toMatchObject({ kind: 'rects' });
    expect(highlightFor(sc, place('humid'))).toEqual(highlightFor(sc, place('air')));
    expect(highlightFor(sc, woodlouse(0))).toMatchObject({ kind: 'circle' });
    expect(highlightFor(sc, place('water'))).toBeNull();
  });
});

describe('the alpine jar’s cards', () => {
  it('the index lists the springtails once and the alpine jar’s own parts, "The cold" with the air', () => {
    const jar = alpineJar();
    expect(ALPINE_JAR.animals.isopods).toBe(0);
    expect(jar.world.isopods).toHaveLength(0);
    expect(indexItems(jar.world, 'alpine').map((item) => item.label)).toEqual([
      'Springtails',
      'Cushion plant',
      'Lichen',
      'Leaf litter',
      'Standing water',
      'Alpine soil',
      'Dew on the glass',
      'Air',
      'The cold',
      'Cork',
    ]);
    expect(indexItems(jar.world, 'alpine')[0]!.target).toEqual(alpineSpringtail(0));
    expect(cardTitle(alpineSpringtail(4))).toBe('Springtail 5');
    expect(whatItIs('alpineSpringtail', 'alpine')[0]).toContain('Folsomia quadrioculata');
  });

  it('a springtail stays active in the cold, goes still below the jar’s own 10 % threshold, and floats in a flood', () => {
    const jar = alpineJar();
    const now = liveText(alpineSpringtail(0), snap(jar));
    expect(now.category).toBe('active');
    expect(now.text).toMatch(/The air is only \d+\.\d °C, but this springtail stays active in the cold\./);
    // Torpor below 10 % O₂ in this jar (the moss jar's animals go still below 12 %).
    const still = liveText(alpineSpringtail(0), snap(jar, { ...jar.state, healthStatus: 'hypoxic_torpor', o2Ppm: 90_000 }));
    expect(still.category).toBe('torpor');
    expect(still.text).toContain('below the 10 % needed to stay active');
    expect(still.text).toContain('once oxygen passes 11 %');
    const coma = liveText(alpineSpringtail(0), snap(jar, { ...jar.state, healthStatus: 'lethal_anoxia', o2Ppm: 10_000 }));
    expect(coma.text).toContain('It can recover once oxygen passes 2.5 %.');
    const air = liveText(place('air'), snap(jar, { ...jar.state, healthStatus: 'hypoxic_torpor', o2Ppm: 90_000 }));
    expect(air.text).toContain('Oxygen is below 10 %');
    const flooded = alpineJar();
    pour(flooded, 300);
    play(flooded, 30, 1, 1);
    const rafters = flooded.world.springtails.filter((st) => st.zone === 'water');
    expect(rafters.length).toBeGreaterThan(0);
    expect(liveText(alpineSpringtail(rafters[0]!.id), snap(flooded)).category).toBe('rafting');
  });

  it('the cushion plant makes food by day, slowly in the cold, and none at night; it wilts when dry and swaps little gas under water', () => {
    const jar = alpineJar();
    const cushion = (state: TerrariumState): string => liveText(place('cushion'), snap(jar, state)).category;
    const noon = liveText(place('cushion'), snap(jar, atHour(jar.state, 12)));
    expect(noon.category).toBe('growing');
    expect(noon.text).toMatch(/but slowly: its leaves are only \d+\.\d °C\./);
    expect(cushion(atHour(jar.state, 23))).toBe('dark');
    expect(cushion({ ...jar.state, soilWaterMm: 2 })).toBe('dry');
    const flooded = alpineJar();
    pour(flooded, 300);
    expect(liveText(place('cushion'), snap(flooded)).category).toBe('submerged');
  });

  it('the lichen is scenery, the soil follows its water and its cold, and "The cold" follows the day', () => {
    const jar = alpineJar();
    const lichen = liveText(place('lichen'), snap(jar, atHour(jar.state, 12)));
    expect(lichen.category).toBe('light');
    expect(lichen.text).toContain('it trades no gases with the air in the jar');
    expect(liveText(place('lichen'), snap(jar, atHour(jar.state, 23))).category).toBe('dark');
    const flooded = alpineJar();
    pour(flooded, 300);
    expect(liveText(place('lichen'), snap(flooded)).category).toBe('underwater');

    const soil = (j: Running): string => liveText(place('alpineSoil'), snap(j)).category;
    const wet = alpineJar();
    pour(wet, 20);
    expect([soil(jar), soil(alpineJar({ soilWaterMm: 1 })), soil(wet), soil(flooded)]).toEqual(['moist', 'dry', 'draining', 'saturated']);
    expect(liveText(place('alpineSoil'), snap(jar)).text).toMatch(/The soil is \d+\.\d °C, so its decomposers work slowly\./);

    const morning = liveText(place('cold'), snap(jar, atHour(jar.state, 9)));
    const evening = liveText(place('cold'), snap(jar, atHour(jar.state, 20)));
    expect(morning.category).toBe('warming');
    expect(evening.category).toBe('cooling');
    expect(morning.text).toContain('Each day they swing between 6 and 12 °C, and never reach freezing.');
    expect(morning.text).not.toMatch(/\bhold/i);
    expect(evening.announcement).toBe('The cold: the jar is cooling down.');

    const water = liveText(place('water'), snap(flooded));
    expect(water.text).toMatch(/^Water stands \d+\.\d cm deep over the soil/);
    expect(water.text).not.toMatch(/moss|gravel|pill bug|woodl/);
    expect(liveText(place('litter'), snap(jar)).category).toBe('rotting');
  });
});

describe('what a tap lands on, in the alpine jar', () => {
  const RANK: Readonly<Record<string, number>> = { water: 2, cushion: 3, lichen: 4, litter: 5, dew: 6, cork: 7, alpineSoil: 8, air: 9, cold: 10 };
  const flooded = (): Running => {
    const jar = alpineJar();
    pour(jar, 300);
    play(jar, 30, 1, 1);
    return jar;
  };

  it('finds something everywhere inside the jar, lists it in priority order, one of each kind, and only off the jar finds nothing', () => {
    for (const layout of [PHONE, DESKTOP]) {
      for (const jar of [alpineJar(), flooded()]) {
        for (const sealed of [true, false]) {
          const sc = { ...scene(jar, layout), sealed };
          const animals = animalTargets(sc);
          const step = layout === PHONE ? 5 : 9;
          for (let y = 0; y < layout.height; y += step) {
            for (let x = 0; x < layout.width; x += step) {
              const hit = hitTest(sc, x, y);
              const where = `${x},${y}: ${hit.targets.map(targetKey).join(',')}`;
              if (insideJar(layout, sealed, x, y)) expect(hit.targets.length, where).toBeGreaterThan(0);
              else if (hit.targets.length === 0) expect(hit.inside, where).toBe(false);
              const opened = new Set(animals.filter((a) => opens(a, x, y)).map((a) => targetKey(a.target)));
              const ranked = hit.targets.filter((t) => t.entry !== 'alpineSpringtail' || opened.has(targetKey(t)));
              const ranks = ranked.map((t) => (t.entry === 'alpineSpringtail' ? 0 : RANK[t.entry]!));
              expect([...ranks].sort((a, b) => a - b), where).toEqual(ranks);
              expect(new Set(hit.targets.map((t) => t.entry)).size, where).toBe(hit.targets.length);
              expect(
                hit.targets.some((t) => ['pillbug', 'springtail', 'woodlouse', 'moss', 'soil', 'drainage', 'sand', 'stone'].includes(t.entry)),
                where,
              ).toBe(false);
            }
          }
        }
      }
    }
  });

  it('lets every alpine card be reached by a tap, the air bringing "The cold" with it', () => {
    const seen = new Set<string>();
    for (const jar of [alpineJar(), flooded()]) {
      const sc = scene(jar);
      for (let y = 0; y < PHONE.height; y += 3) for (let x = 0; x < PHONE.width; x += 3) for (const t of hitTest(sc, x, y).targets) seen.add(t.entry);
    }
    expect([...seen].sort()).toEqual([...GUIDE_ORDERS.alpine].sort());
    const sc = scene(emptied(alpineJar()));
    const mid = (PHONE.innerLeft + PHONE.innerRight) / 2;
    expect(hitTest(sc, mid, (PHONE.innerTop + PHONE.surfaceY) / 2).targets.map((t) => t.entry)).toEqual(['air', 'cold']);
  });

  it('opens the cushion plant on its dome, the lichen on its stone and 4 px round it, and the alpine soil below', () => {
    for (const layout of [PHONE, DESKTOP]) {
      const jar = emptied(alpineJar());
      const sc = scene(jar, layout);
      const s = layout.scale;
      const plant = ALPINE_JAR.plant;
      const stone = ALPINE_JAR.lichenStone!;
      const xAt = (cm: number): number => layout.innerLeft + cm * s;
      const yAt = (cm: number): number => layout.surfaceY - cm * s;
      // The middle of the dome.
      expect(hitTest(sc, xAt(plant.kind === 'cushion' ? plant.xCm : 0), yAt(0.7)).targets[0]).toEqual(place('cushion'));
      const dome = cushionOutline(layout, jar.state);
      expect(dome.length).toBeGreaterThan(4);
      expect(insidePolygonish(dome, xAt(plant.kind === 'cushion' ? plant.xCm : 0), yAt(0.7))).toBe(true);
      // The stone's face, just above its top, and further off.
      const mid = (stone.x0 + stone.x1) / 2;
      const outline = lichenStoneOutline(layout, stone);
      const top = Math.min(...outline.map(([, py]) => py));
      expect(hitTest(sc, xAt(mid), yAt(stone.heightCm / 2)).targets[0]).toEqual(place('lichen'));
      expect(hitTest(sc, xAt(mid), top - (STONE_REACH_PX - 1)).targets[0]).toEqual(place('lichen'));
      expect(hitTest(sc, xAt(mid), top - (STONE_REACH_PX + 2)).targets[0]?.entry).not.toBe('lichen');
      // Deep in the grit, only the alpine soil.
      expect(hitTest(sc, xAt(4.75), layout.innerBottom - 20).targets.map((t) => t.entry)).toEqual(['alpineSoil']);
      // The thin litter just under the surface, between the plant and the stone.
      expect(hitTest(sc, xAt(5.55), layout.surfaceY + 4).targets.map((t) => t.entry)).toEqual(['litter', 'alpineSoil']);
    }
  });

  it('opens a springtail within 2 px of its body, the same at every size, and offers it from its 44 px square', () => {
    for (const layout of [PHONE, DESKTOP, computeJarLayout(320, 640, INSETS)]) {
      const jar = alpineJar();
      const sc = scene(jar, layout);
      const targets = animalTargets(sc);
      expect(targets).toHaveLength(ALPINE_JAR.animals.springtails);
      for (const a of targets) {
        expect(a.target.entry).toBe('alpineSpringtail');
        expect(a.area.kind).toBe('disc');
        if (a.area.kind === 'disc') expect(a.area.r - Math.max(a.mark.halfW, a.mark.halfH)).toBeCloseTo(SPRINGTAIL_REACH_PX, 9);
        expect(a.nearby.w).toBeGreaterThanOrEqual(NEARBY_SQUARE_PX);
        expect(a.nearby.h).toBeGreaterThanOrEqual(NEARBY_SQUARE_PX);
      }
      for (const st of jar.world.springtails) {
        const drawn = springtailMark(layout, sc.habitat, st, jar.world.ripples, 0);
        expect(hitTest(sc, drawn.x, drawn.y).targets[0]).toEqual(alpineSpringtail(st.id));
      }
    }
    // One springtail alone, out on the surface in the open: 2 px off its edge opens it, further only offers it.
    const jar = alpineJar();
    jar.world = createFauna(0, 1, habitatFor(jar.state));
    const sc = scene(jar);
    const st = jar.world.springtails[0]!;
    st.zone = 'surface';
    st.x = 5.55;
    st.y = sc.habitat.mossBase + 0.06;
    const mark = springtailMark(PHONE, sc.habitat, st, [], 0);
    const r = Math.max(mark.halfW, mark.halfH);
    expect(hitTest(sc, mark.x + r + SPRINGTAIL_REACH_PX - 1e-9, mark.y).targets[0]).toEqual(alpineSpringtail(st.id));
    const near = hitTest(sc, mark.x + r + 6, mark.y).targets;
    expect(near[0]?.entry).not.toBe('alpineSpringtail');
    expect(alsoHere(near, near[0]!)[0]).toEqual(alpineSpringtail(st.id));
    expect(hitTest(sc, mark.x + 30, mark.y).targets).not.toContainEqual(alpineSpringtail(st.id));
  });

  it('rings the cushion plant, the lichen stone, the soil and the air where they are drawn', () => {
    const jar = alpineJar();
    const sc = scene(jar);
    expect(highlightFor(sc, place('cushion'))).toMatchObject({ kind: 'polygon' });
    expect(highlightFor(sc, place('lichen'))).toMatchObject({ kind: 'polygon' });
    expect(highlightFor(sc, place('alpineSoil'))).toMatchObject({ kind: 'rects' });
    expect(highlightFor(sc, place('litter'))).toMatchObject({ kind: 'rects' });
    expect(highlightFor(sc, place('cold'))).toEqual(highlightFor(sc, place('air')));
    expect(highlightFor(sc, alpineSpringtail(0))).toMatchObject({ kind: 'circle' });
    expect(highlightFor(sc, place('water'))).toBeNull();
  });
});

/** Whether a point is inside a polygon (even–odd), for checks that do not go through the hit test. */
function insidePolygonish(points: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!;
    const [xj, yj] = points[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

describe('a card follows one animal', () => {
  it('stays with the same pill bug through a drowning, and never mixes it up with the other', () => {
    const jar = freshJar();
    pour(jar, 600); // deeper than a pill bug can climb
    const id = jar.world.isopods[1]!.id;
    const seen: string[] = [];
    for (let i = 0; i < 200 && jar.world.isopods[1]!.mode !== 'drowned'; i++) {
      play(jar, 1, 1, 1);
      const t = liveText(pillBug(id), snap(jar));
      if (seen.at(-1) !== t.category) seen.push(t.category);
      expect(cardTitle(pillBug(id))).toBe('Pill bug 2');
    }
    const after = liveText(pillBug(id), snap(jar));
    if (seen.at(-1) !== after.category) seen.push(after.category);
    expect(seen).toContain('underwater');
    expect(seen.at(-1)).toBe('drowned');
    expect(seen.indexOf('underwater')).toBeLessThan(seen.indexOf('drowned'));
    expect(modelNote(pillBug(id), jar.world)).toBe(DROWNED_MODEL);
  });

  it('announces a change of state, never a change of number, at most once every 10 s', () => {
    const say = new CategoryAnnouncer();
    say.reset('pillbug:1', 'active');
    expect(say.observe('pillbug:1', 'active', 'Pill bug 2: active.', 1_000)).toBeNull();
    expect(say.observe('pillbug:1', 'underwater', 'Pill bug 2: under water.', 2_000)).toBe('Pill bug 2: under water.');
    expect(say.observe('pillbug:1', 'underwater', 'Pill bug 2: under water.', 3_000)).toBeNull(); // only the minutes changed
    expect(say.observe('pillbug:1', 'drowned', 'Pill bug 2: drowned.', 2_000 + ANNOUNCE_INTERVAL_MS - 1)).toBeNull();
    expect(say.observe('pillbug:1', 'drowned', 'Pill bug 2: drowned.', 2_000 + ANNOUNCE_INTERVAL_MS)).toBe('Pill bug 2: drowned.');
    // Another card starts quietly: opening it already says what it is.
    expect(say.observe('moss', 'growing', 'Moss: making food.', 30_000)).toBeNull();
    expect(REFRESH_MS).toBe(1000);
    expect(MAX_ALSO).toBeGreaterThanOrEqual(1);
  });
});

describe('the loupe and the guide take turns', () => {
  it('turning one on turns the other off; turning one off leaves the other alone', () => {
    expect(nextInspectMode('none', 'guide', true)).toBe('guide');
    expect(nextInspectMode('loupe', 'guide', true)).toBe('guide');
    expect(nextInspectMode('guide', 'loupe', true)).toBe('loupe');
    expect(nextInspectMode('guide', 'guide', false)).toBe('none');
    expect(nextInspectMode('loupe', 'guide', false)).toBe('loupe');
    expect(nextInspectMode('loupe', 'loupe', false)).toBe('none');
  });
});

describe('the jar slides clear of the card', () => {
  const view = { x: 0, y: 72, w: 390, h: 772 };
  const sheet = { x: 0, y: 386, w: 390, h: 380 };
  const jarBox = { x: 99, y: 126, w: 192, h: 598 };

  it('lifts the subject just above a bottom sheet, and no further', () => {
    const pan = panToClear({ mode: 'sheet', target: { x: 120, y: 540, w: 40, h: 40 }, jar: jarBox, card: sheet, view });
    expect(pan.dx).toBe(0);
    expect(540 + 40 + pan.dy).toBe(sheet.y - 12);
  });

  it('leaves the jar alone when the subject already shows, or a big one already half shows', () => {
    expect(panToClear({ mode: 'sheet', target: { x: 120, y: 200, w: 40, h: 40 }, jar: jarBox, card: sheet, view })).toEqual({ dx: 0, dy: 0 });
    expect(panToClear({ mode: 'sheet', target: { x: 99, y: 130, w: 192, h: 430 }, jar: jarBox, card: sheet, view })).toEqual({ dx: 0, dy: 0 });
  });

  it('never lifts the jar so far that the page shows beneath it', () => {
    const pan = panToClear({ mode: 'sheet', target: { x: 99, y: 800, w: 192, h: 44 }, jar: jarBox, card: sheet, view });
    expect(844 + pan.dy).toBeGreaterThanOrEqual(sheet.y);
  });

  it('moves the whole jar out from behind a side panel when it fits', () => {
    const panel = { x: 0, y: 0, w: 320, h: 1024 };
    const page = { x: 0, y: 0, w: 768, h: 1024 };
    const jar = { x: 263, y: 139, w: 242, h: 756 };
    const pan = panToClear({ mode: 'panel', target: { x: 400, y: 700, w: 30, h: 30 }, jar, card: panel, view: page });
    expect(pan).toEqual({ dx: 320 + 12 - 263, dy: 0 });
    const wide = { x: 0, y: 0, w: 1440, h: 900 };
    expect(panToClear({ mode: 'panel', target: jar, jar: { ...jar, x: 616 }, card: { ...panel, w: 400 }, view: wide })).toEqual({ dx: 0, dy: 0 });
  });
});

describe('saves never carry the guide', () => {
  it('has no guide, loupe or inspect field anywhere in a save', () => {
    const keys: string[] = [];
    const walk = (value: unknown): void => {
      if (value === null || typeof value !== 'object') return;
      for (const [key, inner] of Object.entries(value)) {
        keys.push(key);
        walk(inner);
      }
    };
    walk(JSON.parse(saveText(floodedJar())));
    expect(keys.length).toBeGreaterThan(50);
    expect(keys.filter((key) => /guide|loupe|inspect/i.test(key))).toEqual([]);
  });

  it('loads a save written by version 0.4.0 as a classic jar, and writes the same jar back', () => {
    const doc = JSON.parse(FIXTURE) as Record<string, unknown>;
    expect(doc.appVersion).toBe('0.4.0');
    expect(doc.schemaVersion).toBe(1);
    const read = jarValidator.read(FIXTURE, 'file');
    if (!read.ok) throw new Error(read.detail);
    expect(read.migrations).toBe(1);
    expect(read.saved.name).toBe('Flooded kitchen jar');
    const again = JSON.parse(serializeJar(captureJar(restoreLiveJar(read.saved.jar)), { name: read.saved.name, createdAt: new Date(String(doc.createdAt)) })) as Record<
      string,
      unknown
    >;
    expect(again.appVersion).toBe(APP_VERSION);
    expect(again.schemaVersion).toBe(SCHEMA_VERSION);
    expect(again.jarType).toBe('classic');
    // Apart from the header the migration added to, the jar is written back exactly.
    const back: Record<string, unknown> = { ...again, appVersion: doc.appVersion, schemaVersion: doc.schemaVersion };
    delete back.jarType;
    expect(back).toEqual(doc);
  });
});
