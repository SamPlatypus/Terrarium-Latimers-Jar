/**
 * The field guide (Phase 4b): every entry's three parts, "Right now" for each
 * state an animal or a part of the jar can be in, coma-safe wording, the
 * README quotes and the fact sheet, what a tap lands on (since 4b.1, an
 * animal only on or just beside its drawn body, with a near miss offered under
 * "Also here"), the card following one animal through a drowning, the loupe
 * and the guide taking turns, and saves that never carry the guide.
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
  GUIDE_ENTRIES,
  GUIDE_ORDER,
  GUIDE_UI,
  cardTitle,
  duration,
  indexLabel,
  liveText,
  modelNote,
  targetKey,
  type GuideEntryId,
  type GuideSnapshot,
  type GuideTarget,
} from '../src/guide/entries';
import {
  NEARBY_SQUARE_PX,
  PILL_BUG_REACH_PX,
  SPRINGTAIL_REACH_PX,
  animalTargets,
  highlightFor,
  hitTest,
  opens,
  type GuideScene,
} from '../src/guide/hitTest';
import { nextInspectMode } from '../src/guide/modes';
import { createFauna, settleFauna, type FaunaWorld } from '../src/render/fauna';
import { habitatFor, mossSurfaceAt } from '../src/render/habitat';
import { computeJarLayout, insideJar, isopodMark, springtailMark, type JarLayout, type Rect } from '../src/render/jarCanvas';
import { captureJar, jarValidator, restoreLiveJar, serializeJar } from '../src/save/jarFile';
import { APP_VERSION, SCHEMA_VERSION } from '../src/save/schema';
import { ISOPOD_DROWNING_MINUTES, MINUTES_PER_HOUR } from '../src/simulation/constants';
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
const place = (entry: Exclude<GuideEntryId, 'pillbug' | 'springtail'>): GuideTarget => ({ entry });
/** Whether a point is in a rectangle, edges included, as the hit test reads one. */
const inRect = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** What a card reads, for a jar as the harness runs it (optionally with another state, same world). */
function snap(jar: Running, state: TerrariumState = jar.state): GuideSnapshot {
  const params = paramsOf(jar);
  return {
    state,
    sealed: jar.sealed,
    lightLevel: params.lightLevel,
    env: environmentAt(state.simTimeMinutes, params),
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

/** Every "Right now" a card can show, for a sweep of states. */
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
  for (const [name, jar] of jars) {
    for (const [health, state] of [
      ['active', jar.state],
      ['torpor', torpid(jar.state)],
      ['coma', comatose(jar.state)],
      ['night', atHour(jar.state, 23)],
      ['noon', atHour(jar.state, 12)],
    ] as const) {
      const snapshot = snap(jar, state);
      for (const item of indexItems(jar.world)) cases.push({ target: item.target, snapshot, label: `${name}/${health}` });
      for (const st of jar.world.springtails) cases.push({ target: springtail(st.id), snapshot, label: `${name}/${health}` });
    }
  }
  return cases;
}

describe('field guide entries', () => {
  it('cover everything that can be tapped, each with all three parts', () => {
    expect([...GUIDE_ORDER].sort()).toEqual(['air', 'cork', 'dew', 'drainage', 'litter', 'moss', 'pillbug', 'soil', 'springtail', 'water']);
    const jar = freshJar();
    for (const id of GUIDE_ORDER) {
      const entry = GUIDE_ENTRIES[id];
      expect(entry.name.length, id).toBeGreaterThan(0);
      expect(entry.what.length, id).toBeGreaterThanOrEqual(2);
      expect(entry.what.length, id).toBeLessThanOrEqual(4);
      expect(entry.model.sentences.length, id).toBeGreaterThanOrEqual(1);
      expect(entry.model.sentences.length, id).toBeLessThanOrEqual(2);
      expect(entry.model.sentences, id).toContain(entry.model.quote);
      const target: GuideTarget = id === 'pillbug' ? pillBug(0) : id === 'springtail' ? springtail(0) : place(id);
      expect(liveText(target, snap(jar)).text.length, id).toBeGreaterThan(20);
    }
  });

  it('"What it is": two to four sentences of at most 20 words each', () => {
    for (const id of GUIDE_ORDER) {
      for (const sentence of GUIDE_ENTRIES[id].what) {
        expect(words(sentence), sentence).toBeLessThanOrEqual(20);
        expect(sentence, 'one sentence, ending in a full stop').toMatch(/^[A-Z][^.!?]*[.!]$/);
      }
    }
  });

  it('"In this model" quotes a README simplification word for word', () => {
    const bullets = simplifications();
    expect(bullets.length).toBeGreaterThanOrEqual(8);
    for (const note of [...GUIDE_ORDER.map((id) => GUIDE_ENTRIES[id].model), DROWNED_MODEL]) {
      expect(
        bullets.some((bullet) => bullet.includes(normalise(note.quote))),
        note.quote,
      ).toBe(true);
    }
  });

  it('lists every "What it is" sentence in FIELD_GUIDE_FACTS.md, and uses numbers only where it rates the claim high', () => {
    for (const id of GUIDE_ORDER) {
      for (const sentence of GUIDE_ENTRIES[id].what) {
        const confidence = factConfidence(sentence);
        expect(confidence, sentence).toMatch(/^(high|medium)$/);
        if (NUMBER.test(sentence)) expect(confidence, sentence).toBe('high');
      }
    }
    // The number words the guide uses are caught, the teens included.
    for (const phrase of ['fourteen legs', 'about nine years', 'one-fifth oxygen', 'ten thousand times']) expect(NUMBER.test(phrase), phrase).toBe(true);
  });

  it('no longer says that warm air can "hold more water vapour", anywhere in the guide', () => {
    const jar = freshJar();
    const text = [
      ...GUIDE_ORDER.flatMap((id) => [GUIDE_ENTRIES[id].name, ...GUIDE_ENTRIES[id].what, ...GUIDE_ENTRIES[id].model.sentences]),
      ...DROWNED_MODEL.sentences,
      ...Object.values(GUIDE_UI),
      ...indexItems(jar.world).map((item) => item.label),
      ...everyCase().flatMap(({ target, snapshot }) => {
        const now = liveText(target, snapshot);
        return [now.text, now.announcement];
      }),
      ENTRIES_SOURCE, // every string in the module, shown or not
    ].map(normalise);
    const myth = /\bholds?\s+more\s+(water\s+)?vapou?r\b/i;
    for (const line of text) expect(line).not.toMatch(myth);
    expect(text.join(' ').toLowerCase()).not.toContain('hold more water vapour');
    expect(GUIDE_ENTRIES.dew.what[0]).toBe('The warmer it is, the more water can stay as vapour: water as an invisible gas.');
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

    // One row per "What it is" sentence the guide says now, and no other.
    const what = GUIDE_ORDER.flatMap((id) => GUIDE_ENTRIES[id].what);
    for (const sentence of CHECKED_AGAINST_SOURCES) expect(what, sentence).toContain(sentence);
    expect(factRows(/^## What it is$/m).map((cells) => cells[0]).sort()).toEqual([...what].sort());
    // Each real-world second sentence of "In this model" is one the guide says now.
    const model = [...GUIDE_ORDER.flatMap((id) => GUIDE_ENTRIES[id].model.sentences), ...DROWNED_MODEL.sentences];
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
      const drowned = target.entry === 'pillbug' && snapshot.world.isopods.some((iso) => iso.id === target.id && iso.mode === 'drowned');
      const words = [live.text, live.announcement, ...modelNote(target, snapshot.world).sentences, indexLabel(target, snapshot.world)].join(' ');
      expect(words, `${label} ${JSON.stringify(target)}`).not.toMatch(BANNED);
      if (!drowned) expect(words, `${label} ${JSON.stringify(target)}`).not.toMatch(/drowned/i);
    }
    const fixed = [...GUIDE_ORDER.flatMap((id) => [...GUIDE_ENTRIES[id].what, ...GUIDE_ENTRIES[id].model.sentences]), ...Object.values(GUIDE_UI)].join(' ');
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

  it('loads a save written by version 0.4.0 unchanged, and writes the same jar back', () => {
    const doc = JSON.parse(FIXTURE) as Record<string, unknown>;
    expect(doc.appVersion).toBe('0.4.0');
    expect(doc.schemaVersion).toBe(SCHEMA_VERSION);
    const read = jarValidator.read(FIXTURE, 'file');
    if (!read.ok) throw new Error(read.detail);
    expect(read.saved.name).toBe('Flooded kitchen jar');
    const again = JSON.parse(serializeJar(captureJar(restoreLiveJar(read.saved.jar)), { name: read.saved.name, createdAt: new Date(String(doc.createdAt)) })) as Record<
      string,
      unknown
    >;
    expect(again.appVersion).toBe(APP_VERSION);
    expect({ ...again, appVersion: doc.appVersion }).toEqual(doc);
  });
});
