# Latimer’s Jar

A sealed-terrarium micro-ecosystem simulator that runs entirely offline. The
classic jar is 2.0 L of moss, leaf litter, two pill bugs and thirty
springtails, closed with a cork; after that, only light crosses the glass.
There are two other kinds of jar: since Phase 5a, an open **desert jar** of
sand and gravel with a succulent and one woodlouse under a stone; and since
Phase 5b, a cool, sealed **alpine jar** of grit and gravel with a cushion
plant, a lichen-crusted stone and springtails. The simulation tracks every
micromole of carbon, oxygen and water as it cycles through air, soil, dew and
biomass.

- **Phase 1** built the verified, mass-conserving numerical engine and a
  cutaway scene.
- **Phase 2** makes the scene immersive and alive:
  - a full-screen jar with a collapsible telemetry drawer;
  - a draggable loupe;
  - pill bugs and springtails that move and react to touch;
  - rolling 24 h and 7 d sparklines;
  - an **Unseal jar** switch that opens the jar to room air without breaking
    the mass budget.
- **Phase 3** adds the **flood**:
  - **Pour** and **Syphon** water through the neck;
  - a water table that rises through the clay balls, the charcoal and the soil
    pores before standing on the moss;
  - soil that suffocates as its pores flood, and moss whose gas exchange
    stalls under water;
  - pill bugs that flee up the glass and can drown;
  - springtails that raft on the surface film.
- **Phase 4a** keeps jars:
  - an **autosave** that reopens the jar where you left it;
  - three named **save slots** in the drawer;
  - **Export** and **Import** of versioned `.jar.json` files;
  - one strict validator that every saved jar passes through, whatever its
    source.
- **Phase 4b** adds a **field guide**:
  - a **Guide** button beside the loupe: tap anything in the jar to open a
    short card about it;
  - each card says what the thing is in the real world, what it is doing in
    this jar right now, and where the model simplifies it;
  - a **Guide index** that opens the same cards from the keyboard or a screen
    reader.

  The guide text is **pending review**, apart from six sentences checked
  against sources in Phase 4b.2. Every factual claim in it is listed, with a
  confidence level and whether it has been checked, in
  [docs/FIELD_GUIDE_FACTS.md](docs/FIELD_GUIDE_FACTS.md).
- **Phase 4b.1** makes the moss easy to reach in the guide. An animal now
  opens only on its drawn body or just beside it, and one a tap just misses is
  offered under **Also here**.
- **Phase 4b.2** corrects six guide sentences after checking them against
  sources: dew on the glass, standing water, the cork, the moss, and a pill
  bug's legs and breathing.
- **Phase 5a** adds **jar types** (see [Jar types](#jar-types)):
  - **New jar** opens a picker that shows each kind of jar with its name, a
    line about it and a small drawing. A jar keeps its kind for life. If the
    running jar has changes that are in no save slot or file, the picker asks
    before replacing it.
  - The **classic moss jar** is unchanged: with the same seed and settings it
    gives version 0.5.2's results bit for bit.
  - The new **desert jar** has sand and gravel over a thin mineral soil, a flat
    stone and a small succulent with CAM photosynthesis. Its one woodlouse
    (*Armadillo officinalis*) shelters under the stone by day. The jar starts
    open, its air close to the room's; sealed, it shows **Too humid for a
    desert jar** within a few hours.

  Every desert rate and threshold is a **provisional assumption**, listed
  under [Desert jar assumptions](#desert-jar-assumptions). None is taken from
  a source yet. The desert jar's guide cards are pending review.
- **Phase 5a.1** brings the open desert jar's air close to the room's. By a
  window its humidity now averages about 62 %, against the room's 50 %,
  where it sat near 79 %. Corked, it takes 2 to 4 hours to turn **Too
  humid**. The classic jar is unchanged.
- **Phase 5b** adds a third kind of jar, and the woodlouse's nights at speed
  (see [The alpine jar](#the-alpine-jar)):
  - The new **alpine jar** has a gritty, fast-draining mineral soil with a
    thin organic layer, over gravel. It holds one lichen-crusted stone, a
    cushion plant (a mossy saxifrage) and 36 springtails (*Folsomia
    quadrioculata*), and no woodlice. It starts sealed, by a window.
  - **Each kind of jar has its own daily temperature cycle.** The alpine jar
    runs at 6–12 °C at the glass and never freezes. The moss and desert jars
    keep 18–22 °C exactly. The temperature-dependent rates, the vapour the
    air can take and so the dew all follow the jar's own cycle.
  - In the cold, the cushion plant trades gas more slowly. Sealed by a
    window, the alpine jar's CO₂ settles at about ±333 ppm a day, against
    the moss jar's ±715 ppm.
  - The desert woodlouse now shelters and comes out by the jar's own clock.
    Up to a day per second, it still spends the night out (see
    [Fauna](#fauna)).
  - The classic jar still gives version 0.5.2's results bit for bit. The
    desert jar's chemistry gives version 0.6.1's; only its woodlouse's
    timing changed.

  Every alpine rate, threshold and temperature is a **provisional
  assumption**, listed under [Alpine jar assumptions](#alpine-jar-assumptions).
  None is taken from a source yet. The alpine jar's guide cards are pending
  review.

| Desktop: loupe and telemetry drawer | Phone, dark theme: loupe on a pill bug |
| --- | --- |
| ![The full-screen jar with labelled strata, a loupe magnifying a pill bug, and the telemetry drawer showing CO₂, O₂, humidity and dew sparklines](docs/desktop.png) | ![The full-screen jar on a phone with the loupe over the litter and the playback pill at the bottom](docs/phone.png) |

| Desktop: a flood, the loupe on a springtail raft | Phone: a pill bug clinging to the glass above the water |
| --- | --- |
| ![The jar flooded 2.2 cm over the moss: the loupe shows a raft of springtails on the water surface beside the glass and a pill bug gripping the wall above it; the drawer's Water section reads +2.2 cm, 330 mL free, soil pores 100 % full](docs/flood-desktop.png) | ![The flooded jar on a phone: pill bugs on both walls just above the water line, the loupe on the left one, the moss under a layer of water, saturated soil and the Flooded chip in the playback pill](docs/flood-phone.png) |

| Desktop: the desert jar on its fourth morning, open | Phone, dark theme: the woodlouse out at night |
| --- | --- |
| ![The open desert jar at 10:00 on day 4: pale gravel over sand over a thin mineral soil, a blue-green succulent rosette and a flat stone with a burrow under it; the telemetry drawer's 24-hour CO₂ trend dips overnight, when the succulent takes CO₂ in, and climbs again by day](docs/desert-desktop.png) | ![The desert jar on a phone at 23:19 on day 3: the loupe magnifies the woodlouse walking on the gravel beside the succulent, out of its burrow under the stone](docs/desert-phone.png) |

| Desktop: the alpine jar on its third morning, sealed | Phone, dark theme: springtails under the loupe just after dawn |
| --- | --- |
| ![The sealed alpine jar at 09:30 on day 3: grey grit over gravel under a thin, dark organic layer, a green cushion plant and a grey lichen-crusted stone, the glass misted with 0.21 mL of dew; the telemetry drawer shows 36 springtails active and a 24-hour CO₂ trend between 507 and 863 ppm](docs/alpine-desktop.png) | ![The alpine jar on a phone at 06:40 on day 3, its glass misted after the cool night: the loupe magnifies springtails on the organic layer at the edge of the cushion plant, with more in the grit below](docs/alpine-phone.png) |

## Running it

```bash
npm install          # dev tooling only: TypeScript, Vite, Vitest, Playwright
npm run dev          # local dev server with hot reload
npm test             # 412 unit tests, including the conservation proofs
npm run build        # type-check, then build dist/
npm run test:e2e     # build, then 96 browser checks on phone and desktop
npm run check        # type-check + unit tests + build
```

The browser checks need Playwright's Chromium once: `npx playwright install chromium`.

`npm run build` produces a **single self-contained `dist/index.html`** (~254 kB),
with all script and styles inlined and no fonts, CDNs or network calls. It works:

- **from disk**: open `dist/index.html` straight from a file manager (`file://`);
- **from any static host**: `dist/` also carries a web manifest, icons and a
  service worker, so on HTTPS it installs to a home screen and keeps working
  with the network off.

### Controls

| Control | Touch or mouse | Keyboard |
| --- | --- | --- |
| Play or pause | Round button in the playback pill | <kbd>Space</kbd> |
| Speed (10 min/s to 1 mo/s) | Menu in the pill | |
| Telemetry drawer | **Telemetry** button; tap the jar outside the drawer to close it | <kbd>T</kbd>; <kbd>Esc</kbd> closes |
| Loupe | **Loupe** button, then drag anywhere to inspect. Grab the lens to slide it; its **×** badge closes it | <kbd>L</kbd>; arrow keys move it while the jar has focus |
| Field guide | **Guide** button, then tap anything in the jar to open its card; **Also here** chips open what else is under or just beside your finger. The card's **×**, a tap outside the jar or **Guide** again closes it (see [Field guide](#field-guide)) | <kbd>G</kbd>; the **Guide index** follows the top buttons in the Tab order; <kbd>Esc</kbd> closes the card, then the guide |
| Roll a pill bug or the woodlouse up | Tap it (with the loupe and the guide off); the woodlouse not while it is in its burrow | |
| Scatter springtails | Tap near them (with the loupe and the guide off), on land or on the water | |
| Pour or syphon 50 mL | **Pour 50 mL** and **Syphon 50 mL** in the drawer under **Water** | |
| Advance an hour, unseal, light | In the drawer under **Jar** and **Light** | <kbd>→</kbd> advances an hour |
| Start a new jar | **New jar** in the drawer under **Jar** opens the picker: choose a kind, then **Start new jar** (see [Jar types](#jar-types)) | Arrow keys choose; <kbd>Esc</kbd> cancels |
| Name, save, load, export, import | In the drawer under **Saves** (see [Saves](#saves)) | <kbd>Esc</kbd> answers “no” to a question in a slot |

Optional URL parameters, handy for sharing a moment or for screenshots. A page
opened with `?jar`, `?at`, `?open`, `?sealed`, `?pour` or `?light` shows the
jar it describes and leaves the jar autosaved in the browser alone: it neither
reopens it nor overwrites it.

| Parameter | Effect |
| --- | --- |
| `?jar=classic\|desert\|alpine` | The kind of jar (default: the classic moss jar). |
| `?paused` | Open paused (also the default with `prefers-reduced-motion`). |
| `?speed=10m\|1h\|1d\|1w\|1mo` | Playback speed (simulated time per real second). |
| `?light=dark\|dim\|window\|bright` | Light placement (default: the jar type's own: window for the moss and alpine jars, bright for the desert jar). |
| `?at=<minutes>` | Fast-forward to an absolute simulation time (0 = day 1, 00:00). |
| `?open`, `?sealed` | Start with the cork out, or in (the moss and alpine jars start sealed, the desert jar open). |
| `?pour=<mL>` | Pour this much water in as the jar opens (after any `?at`). |
| `?drawer`, `?loupe`, `?guide` | Start with the drawer open, the loupe on or the field guide on. |
| `?debug` | Expose a read-only `window.__latimer` handle (used by the browser tests). |
| `?debug&faunarate=<n>` | Debug only: run the animals at n fauna minutes per second (the browser tests use 60 to see a drowning in seconds). |

## Project layout

```
src/
  simulation/constants.ts   Physical constants, gas conversions, room air, thresholds
  simulation/engine.ts      Headless numerical model (pure, DOM-free)
  simulation/habitat.ts     Strata, field capacity, the water table; litter and moss heights
  simulation/jarTypes.ts    Jar types: everything that differs between kinds of jar, as data
  render/jarCanvas.ts       Canvas scene: environment layer + per-frame fauna and loupe
  render/fauna.ts           Pill bug, woodlouse and springtail agents (pure, DOM-free)
  render/habitat.ts         Moss-cushion layout and the habitat the animals see, in centimetres
  render/desertScene.ts     The desert jar's sand, gravel, stone, burrow, dry leaves and succulent
  render/alpineScene.ts     The alpine jar's grit, gravel, organic layer, lichen stone, litter and cushion plant
  components/hud.ts         Floating controls, playback pill and telemetry drawer
  components/jarPicker.ts   The New jar picker: every jar type, with a drawing of each
  components/savesPanel.ts  The drawer's Saves section and the damaged-autosave notice
  components/sparklines.ts  Ring buffers, sampled history and sparkline canvases
  components/dom.ts         Tiny DOM helpers (text is only ever set as text)
  save/schema.ts            The .jar.json header, schema versions and migrations
  save/jarFile.ts           Capture and serialise a jar; the one validator (pure, DOM-free)
  save/storage.ts           Autosave and save slots in localStorage, written atomically
  save/session.ts           Launch, all-or-nothing loads, export, the autosave timer
  save/fileTransfer.ts      Share sheet or download for an exported file
  guide/entries.ts          Every word of the field guide, and "Right now" built from the state (pure)
  guide/hitTest.ts          What a guide tap lands on, in priority order, and the ring (pure)
  guide/controller.ts       Opens, refreshes and closes cards; slides the jar clear of them
  guide/panel.ts            The card and the Guide index
  guide/announcer.ts        When an open card's change of state is spoken
  guide/modes.ts            The loupe and the guide take turns
  playback.ts               Real-time pacing for the fixed-step engine
  main.ts                   Wires state → engine → fauna → renderer + HUD
  styles.css                Themed, mobile-first immersive layout
public/                     Manifest, icons, service worker
docs/FIELD_GUIDE_FACTS.md   Every factual claim in the guide, with a confidence level and a source to check
tests/                      Vitest suites (see "Verification")
tests/fixtures/             A jar saved by version 0.4.0 and a desert jar saved by 0.6.1, which
                            must keep loading unchanged; the classic jar's run as version 0.5.2
                            gave it, and the desert jar's chemistry as 0.6.1 gave it
tests/regression/           The classic and desert jars' regression scripts
e2e/                        Playwright browser checks
```

The engine and the fauna have no DOM dependencies and can be imported anywhere:

```ts
import { createInitialState, step, stepDetailed, massLedger } from './src/simulation/engine';

let jar = createInitialState();                          // Day 1, 07:00, baseline pools
const dry = createInitialState({ jarType: 'desert' });   // a desert jar (step it unsealed: it starts open)
const cold = createInitialState({ jarType: 'alpine' });  // an alpine jar: sealed, 6–12 °C
jar = step(jar);                                         // one 1-minute step
jar = step(jar, 30 * 1440, { lightLevel: 0 });           // 30 days in a dark closet
const { state, fluxes } = stepDetailed(jar, 360, { lightLevel: 1, sealed: false }); // 6 h uncorked
massLedger(state);                                       // C, H, O, CO₂+O₂ and mass totals
const flood = pourWater(state, 250);                     // 250 mL through the neck (fluxes.addedWater)
syphonWater(flood.state, 100);                           // draw 100 mL of free water back out
```

## The model

### Jar types

Every kind of jar is one definition in `simulation/jarTypes.ts`. It holds
everything that differs between kinds: the jar and its substrate layers
(thickness, porosity and field capacity of each), the plant and its rates,
the animals and how many, and their oxygen thresholds. It also holds the
jar's daily temperature cycle and the room air an open neck lets in, the
starting gases, water and litter, whether the jar starts corked, and where
it stands. The engine, the fauna, the renderer, the guide and the save
validator all read the jar's type from its state and take every
jar-specific number from that definition.

| | Classic moss jar | Desert jar | Alpine jar |
| --- | --- | --- | --- |
| Jar | 2.0 L: 500 mL of substrate under 1.5 L of air | the same | the same |
| Substrate, floor up | clay balls, mesh, charcoal, soil (coir and peat) | mineral soil, sand, gravel | gravel, a gritty mineral soil, a thin organic layer |
| Water held, saturated / against gravity | 50 mm / 25 mm | 27.9 mm / 6.24 mm | 31.5 mm / 10.6 mm |
| Plant | carpet moss, 3.0 g fresh | one succulent rosette (CAM), 0.9 g dry with 11.1 g of water in its leaves | one cushion plant (a mossy saxifrage), 4.0 g fresh |
| Scenery | none | a flat stone with a burrow under it | a lichen-crusted stone |
| Animals | 2 pill bugs (*Armadillidium vulgare*) and 30 springtails | 1 woodlouse (*Armadillo officinalis*) | 36 springtails (*Folsomia quadrioculata*) |
| Temperature at the glass, and the room air | 18–22 °C; room air 20 °C, 50 % RH | the moss jar's | 6–12 °C; room air 9 °C, 70 % RH |
| Starts | corked, by a window, at 1000 ppm CO₂, 97 % RH and 32 mm of water | open, in bright light, in room air (420 ppm, 50 % RH), with 4 mm of water | corked, by a window, at 860 ppm CO₂, 95 % RH and 9 mm of water |
| Its own status | none | **Too humid** above 90 % RH | none |

- **A jar keeps its kind for life.** The kind is recorded in the state
  (`jarType`) and in every save. Only a new jar, a loaded slot or an imported
  file changes it.
- **The picker.** **New jar** opens a dialog that lists every kind with its
  name, a line about it and a small drawing. The running jar's kind is chosen
  at first.
  - The arrow keys choose a kind. <kbd>Tab</kbd> reaches **Cancel** and
    **Start new jar**, and <kbd>Esc</kbd> closes the picker with nothing
    changed.
  - The running jar may have changes that are in no save slot and no exported
    file: any time passed, water poured or a cork moved since it was started,
    saved to a slot, loaded or exported, and any reopened autosave. Then
    **Start new jar** first asks **Replace the jar you have now?**, with
    **Go back** and **Replace it**.
  - The jar keeps running behind the picker. A new jar starts at 07:00 on
    day 1, with its type's own cork and light.
- **The classic jar is unchanged.** Its definition only refers to the
  constants the app has always used. `tests/classic-regression.test.ts` runs
  a fixed script of more than a simulated year, sealed and open, through
  pours, a flood, syphons and every placement, plus a seeded fauna run and a
  save. It compares every state, flux and animal with the record kept from
  version 0.5.2, bit for bit.
- **The desert jar's chemistry is unchanged since 0.6.1.**
  `tests/desert-regression.test.ts` runs a fixed script of more than a
  simulated year, open and sealed, through pours, a flood to the brim,
  syphons and every placement, in steps from half a minute to a day. It
  compares every state and flux with the record kept from version 0.6.1, bit
  for bit. The woodlouse is left out: its outings changed in 0.7.0, and
  nothing in the script lets it drown, so the chemistry does not depend on
  it.
- **Adding a kind is mostly data**: its strata, a plant built on one of the
  engine's two plant models, its animals, its temperature cycle and its
  starting values. The two models are daytime (C₃) photosynthesis, used by
  the moss and the alpine cushion plant, and the CAM succulent. A new plant
  model, new animal behaviour and anything new to draw are code. Every kind
  so far shares the same 2 L jar.

### State vector

The public state is the Phase 1 `TerrariumState`, plus two Phase 3 fields
(marked ★) and four for jar types (marked ◆). The baselines are the classic
jar's; the desert jar's are under [The desert jar](#the-desert-jar), and the
alpine jar's under [The alpine jar](#the-alpine-jar).

| Field | Unit | Baseline |
| --- | --- | --- |
| `simTimeMinutes` | min since day 1, 00:00 | 420 (07:00) |
| `dayNightPhase` | 0 = midnight, 0.5 = noon | derived from time |
| `co2Ppm` / `o2Ppm` | ppm of the headspace air (N_total) | 1000 / 209 500 |
| `soilWaterMm` | mm over the substrate (saturated at 50, field capacity 25, wilting 8) | 32 |
| ★ `standingWaterMm` | mm of water standing on the saturated substrate (1 mm ≈ 7.09 mL) | 0 |
| `relativeHumidity` | % | 97 |
| `condensedWaterMl` | mL of dew on the glass (0–1.2) | 0.3 |
| `mossBiomassGrams` | g fresh (20 % dry matter): the moss, or the alpine jar's cushion plant | 3.0 |
| `detritusGrams` | g dry | 1.0 |
| `isopodCount` / `springtailCount` | living pill bugs (fewer once any drown) / springtails | 2 / 30 |
| ★ `headspaceMl` | mL of air over the substrate and any standing water | 1500 |
| `healthStatus` | `optimal` · `hypoxic_torpor` · `lethal_anoxia` (shown as “Anoxic coma”) | optimal |
| ◆ `jarType` | `classic` · `desert` · `alpine`, fixed for the jar's life | classic |
| ◆ `succulentDryGrams` | g dry of the desert jar's succulent (0 in the moss and alpine jars) | 0 |
| ◆ `succulentWaterGrams` | g of water stored in its leaves | 0 |
| ◆ `storedAcidUmol` | µmol of CO₂ it holds as acid, taken in overnight | 0 |

Two boundary conditions sit beside it in `SimulationParams`: the light level,
and whether the jar is `sealed` (default `true`).

Internally each step converts the state into a **molar inventory** of ten
pools (µmol): CO₂, O₂, water vapour, liquid water in the bed (the substrate's
pores plus anything standing on it), dew, living moss (CH₂O plus its tissue
water), detritus (CH₂O), and the succulent's dry matter (CH₂O), leaf water and
stored acid. In the moss jar the last three are empty, and the moss jar's sums
run in the same order as before. All organic matter is modelled as
carbohydrate equivalents, CH₂O.

### Gas conversions

The 1.5 L headspace holds **N_total = 62 400 µmol** at 20 °C and 1 atm. The
ideal-gas law gives 62 357 µmol, within 0.07 %. Concentrations are ppm on that
basis, so **1 ppm = 0.0624 µmol** and **1 µmol = 16.03 ppm**.

Standing water takes room from the headspace. The air keeps 41.6 µmol per mL,
so the basis scales with `headspaceMl`: with 172 mL standing, the jar holds
55 240 µmol of air and 1 ppm is 0.0552 µmol. The vapour the air can hold, and
the Fick exchange through the neck, scale with it too.

### Reactions

Every biological process is an element-balanced reaction with fixed
stoichiometry (`STOICHIOMETRY` in `engine.ts`). Living moss carries
r ≈ 6.67 µmol of tissue water per µmol of CH₂O (the 5:1 fresh:dry ratio).

| Reaction | Stoichiometry |
| --- | --- |
| Photosynthesis | CO₂ + (1+r) H₂O(soil) → CH₂O(moss) + O₂ |
| Moss respiration | CH₂O(moss) + O₂ → CO₂ + (1+r) H₂O(soil) |
| Senescence | CH₂O(moss) → CH₂O(detritus) + r H₂O(soil) |
| Decomposition (microbes) | CH₂O(detritus) + O₂ → CO₂ + H₂O(soil) |
| Fauna respiration | CH₂O(detritus) + O₂ → CO₂ + H₂O(soil) |

Each reaction is equimolar in CO₂ and O₂, so **ΔCO₂ ≡ −ΔO₂** and, while sealed,
CO₂ + O₂ is an invariant. Anaerobic pathways, which would break this, are out of
scope. The desert jar's succulent has five reactions of its own, under
[The desert jar](#the-desert-jar). The alpine jar's cushion plant uses the
moss's reactions, with rates of its own, under
[The alpine jar](#the-alpine-jar).

Rates per minute, at 20 °C reference (Q₁₀ scaling on the substrate
temperature, which follows the jar's own daily cycle):

- **Photosynthesis** = P_max · canopy(B) · I/(I+100) · (C−60)/(C−60+500) · turgor(W) · submersion.
  P_max = 53 µmol CO₂ g⁻¹ h⁻¹, and canopy(B) = 1.5·(1−e^(−B/1.5)) g self-shades
  the moss. C is CO₂ in ppm, and the moss fixes nothing below its **60 ppm
  compensation floor**.
- **Moss respiration** = 2.5 µmol g⁻¹ h⁻¹ · B, falling to 10 % when desiccated,
  also times the submersion factor.
- **Senescence**: the moss turns over once a year, up to 3× faster in drought.
- **Decomposition**: 0.12825 % of the detritus per day, limited by drought and
  suffocated by flooding (see below).
- **Fauna respiration**: 0.2 µmol O₂ h⁻¹ per pill bug and 0.004 per springtail,
  fed by detritus. It drops to 30 % in torpor and stops in an anoxic coma.
- Every aerobic rate carries a normalised Michaelis–Menten O₂ term.

### Water cycle and dew

Temperatures are a pure function of the time of day and the kind of jar. The
glass tracks the room (18–22 °C in the moss and desert jars, 6–12 °C in the
alpine jar), while the substrate lags two hours behind, so the glass is colder
at night (dew forms) and warmer by day (dew clears). The air holds at most its
Magnus–Tetens saturation; any excess condenses on the colder surface. Above
0.5 mL, drops run back to the soil, and the film never exceeds 1.2 mL.

Vapour exchange is solved **implicitly (backward Euler)**, because the air
equilibrates with the glass in about 15 s, far faster than the step.

### The unsealed jar

With the cork out, CO₂, O₂ and water vapour diffuse between the headspace and
room air (20 °C, 420 ppm CO₂, 209 500 ppm O₂, 50 % RH; the alpine jar's room
is 9 °C at 70 % RH) by **Fick's first law** through the open neck:

    F_i = D_i · A · (c_room − c_jar) / L        A ≈ 70 cm² (the 9.5 cm bore)
                                                 L ≈ 22 cm (the air column, moss to mouth)

Dividing by the 1.5 L headspace turns this into a relaxation rate D·A/(L·V) for
each gas:

| Gas | D (m²/s) | Time constant |
| --- | --- | --- |
| CO₂ | 1.6 × 10⁻⁵ | 49 min |
| O₂ | 2.0 × 10⁻⁵ | 39 min |
| H₂O | 2.5 × 10⁻⁵ | 31 min |

CO₂ and O₂ relax exactly (exponentially) within each step. The room joins the
implicit vapour solve as a third, inexhaustible reservoir.

- **Gases**: from a 02:00 high of 1150 ppm, CO₂ falls to 665 ppm within the
  hour and settles near room air after about 3 hours. By day photosynthesis
  pulls it to about 390 ppm; at night respiration holds it near 450–470.
- **Water**: the open jar loses about **0.55 g a day**. That is 4 g in a week
  and 17 g in a month, and the soil reaches the wilting point after about
  **300 days** open. The humid headspace barely changes, because the moist soil
  resupplies vapour far faster than the neck lets it out.

  With one diffusion conductance per gas, these two timescales are linked.
  Drying the soil within days would need the headspace air replaced about once
  a minute, and then CO₂ would equilibrate in minutes, not hours.

Every micromole that crosses the neck is reported in `StepFluxes`
(`ventCo2`, `ventO2`, `ventWater`). `boundaryLedger()` converts it into a change
of each conserved total, so the budget still closes exactly while unsealed.

### Water: capillary water, the water table and flooding

The 9.5 cm bore has a cross-section of 70.88 cm², so 1 cm of open water is
70.9 mL, and 1 mm of "soil water" is 7.09 mL wherever it sits. The substrate
stack shares one porosity, **70.9 %**. That is the Phase 1 capacity of 50 mm
(354 mL) spread over the 500 mL stack. Water lives in two states
(`simulation/habitat.ts`):

1. **Capillary (bound) water** is held in the pores against gravity, up to each
   stratum's field capacity: **25 mm** for the whole stack.
2. **Free (gravitational) water** is everything beyond field capacity. It
   drains to the bottom and stands as a **water table**. The table fills each
   stratum's drained pores in turn, from the floor up. Once every pore is full,
   the rest **stands on the surface**, over the litter and then the moss.

| Stratum (floor up) | Thickness | Field capacity | Drained pores | Takes | Table rise per 50 mL |
| --- | --- | --- | --- | --- | --- |
| Clay-ball drainage (LECA) | 2.2 cm | 8 % | 62.9 % | 98.1 mL | 1.12 cm |
| Mesh | 0.1 cm | 0 % | 70.9 % | 5.0 mL | — |
| Charcoal | 0.6 cm | 25 % | 45.9 % | 19.5 mL | 1.54 cm |
| Soil (coir and peat) | 4.15 cm | 52.3 % | 18.5 % | 54.6 mL | 3.80 cm |
| Standing water | — | — | 100 % | 70.9 mL per cm | 0.71 cm |

The baseline jar (32 mm) holds a shallow reservoir: 50 mL of free water stands
1.1 cm deep in the clay balls, 5.9 cm below the surface. Successive 50 mL pours:

| Poured | Where the water is |
| --- | --- |
| +50 mL | the clay balls fill; the table reaches the mesh |
| +100 mL | the table is 2.1 cm below the surface, inside the soil |
| +150 mL | the stack is saturated; 0.3 cm stands on the soil |
| +250 mL | 1.7 cm stands, just over the tallest moss (1.65 cm) |
| +553 mL | 6 cm stands: pouring stops, leaving the jar 72 % of its air |

`pourWater()` tops dry soil up to field capacity before any table forms.
`syphonWater()` draws standing water first, then the table, but never takes
capillary water, so it stops at field capacity. Both move liquid water through
the neck as `StepFluxes.addedWater`.

**The headspace.** While the neck is open for a pour, rising water pushes out
the air it displaces: 41.6 µmol per mL, carrying CO₂, O₂ and vapour in
proportion, so ppm and % RH are unchanged. A syphon draws room air in instead.
Both are booked as vent flux. Pouring 300 mL into the baseline jar sends about
7 200 µmol of air out of the neck. The air space is also re-measured when the
cork goes in or out (`equalizeHeadspace()`). Between those moments a sealed jar
keeps its air, so the ppm basis never shifts while it is sealed.

### Soil-pore asphyxiation and submerged moss

O₂ diffuses about 10 000× more slowly through water (2 × 10⁻⁵ cm² s⁻¹) than
through air, so flooding suffocates whatever it covers:

- **Soil microbes** carry half of decomposition. Their activity is unaffected
  up to 80 % pore saturation (the soil sits at 74 % at field capacity). Above
  that it chokes off smoothly, and stops in fully saturated soil.
- **Litter microbes** carry the other half, and stop wherever standing water
  covers the litter. A saturated jar therefore decomposes at 50 %; once water
  stands over the litter, detrital CO₂ stops altogether.
- **Submerged moss** exchanges CO₂ and O₂ only by that slow diffusion.
  Photosynthesis and respiration both fall by **85 %** in proportion to how
  much of the carpet is under water.

With the moss under 3 cm of water, the daily CO₂ swing falls from about
760 ppm to about 170 ppm, and decomposition reads zero. Syphon the jar back to
field capacity and the cycle returns within days.

### Health status

Fauna health is an O₂ diagnostic with hysteresis (drowning is separate, per
animal):

| Transition | O₂ |
| --- | --- |
| optimal → hypoxic torpor | below 12 % (recovers above 13 %) |
| → anoxic coma | below 2 % (eases above 3 %) |

An anoxic coma is not death: the animals stop breathing and lie still, and
recover once O₂ climbs back above 3 %. Only drowning kills a pill bug for good.

The alpine jar's springtails have provisional thresholds of their own: torpor
below 10 % (recovering above 11 %), and an anoxic coma below 1.5 % (easing
above 2.5 %).

### Numerical scheme and why it conserves

Each 1-minute step uses operator splitting:

1. **Biology** runs explicitly, with forcing sampled at the step midpoint. A
   positivity-preserving **flux limiter** scales back any reaction that would
   drain a pool. Scaling keeps the stoichiometry intact.
2. **Venting** (when unsealed) relaxes CO₂ and O₂ exactly towards room air.
3. **Vapour exchange** is solved implicitly, then supersaturation and dew
   run-off are applied. All are paired transfers.
4. **Clock and health** advance.

Pours, syphons and the cork moving are instantaneous events between steps.
Each returns its own `StepFluxes`.

A step of the engine costs about 0.7 µs in a bundled build.

### Calibrated behaviour

| Placement | Daily CO₂ (sealed) |
| --- | --- |
| Bright (1.8×) | mean ≈ 665 ppm |
| Window (1×) | **mean ≈ 1000 ppm**, swinging ≈ 625 → 1385 ppm each day: about ±715 ppm, once settled |
| Dim (0.5×) | stressed but stable near 0.76 % |
| Dark (0×) | slow suffocation: torpor after ~68 days, anoxic coma after ~190 |

In window light, moss, detritus and soil water hold steady to within 0.2 % for
years. Dew builds after dusk, peaks around 0.5 mL before dawn and clears by
mid-afternoon.

A new jar starts at 1000 ppm at 07:00 and settles into this cycle within its
first week, as it reaches its daily rhythm. From then on, each night (18:00 to
06:00) gains about 715 ppm and each day gives the same back.

### The desert jar

The desert jar is the same 2 L jar with the same 500 mL of substrate, built
from different data (`DESERT_JAR`). Every rate and threshold in it is a
provisional assumption, listed under
[Desert jar assumptions](#desert-jar-assumptions); none is taken from a source
yet. It starts open, in bright light, at 07:00, in room air with no dew, 4 mm
of water in the bed and 0.3 g of dry leaves on the gravel.

**Sand and gravel.** A gravel top-dressing over sand, over a thin mineral
soil. Unlike the moss jar's strata, each has its own porosity:

| Stratum (floor up) | Thickness | Porosity | Field capacity | Holds saturated / against gravity |
| --- | --- | --- | --- | --- |
| Mineral soil | 1.2 cm | 45 % | 22 % | 5.40 / 2.64 mm |
| Sand | 4.6 cm | 38 % | 7 % | 17.48 / 3.22 mm |
| Gravel | 1.25 cm | 40 % | 3 % | 5.02 / 0.38 mm |
| **The bed** | 7.05 cm | | | **27.9 / 6.24 mm** (198 / 44 mL) |

- **Drainage.** The bed holds a quarter of the moss jar's water against
  gravity, so a pour soon becomes a water table. Water moves through the
  substrate instantly in every jar, so the sand drains fast only in that it
  holds little water against gravity.
- **Everything else about water is the moss jar's:** the water table,
  flooding, pouring (up to 6 cm standing), syphoning back to field capacity,
  venting, dew and the boundary ledger.
- **The dry crust.** Moist sand holds its water loosely: the air over it
  would saturate. Its water activity is 1 − e^(−W/0.5 mm), where the moss's
  is 1 − e^(−W/1 mm). But sand dries at the surface first, and the dry crust
  slows evaporation to 0.6 % of the moss carpet's exchange with the air.
  - Open, the air stays close to the room's 50 % RH. Undisturbed by a
    window, its daily mean is about 62 % RH and its peak about 68 %. Damp
    sand and the succulent's leaves keep it a little above the room.
  - Corked, it passes 90 % within 2 to 4 hours and then sits at 94–100 %.
    It takes longest from a fresh jar in the morning, as the jar warms, and
    least in the evening, as it cools.

**The succulent** is one small rosette that photosynthesises by
crassulacean acid metabolism (CAM). It takes in CO₂ at night and stores it as
acid, then fixes that acid by day, with its pores closed, into sugar and
oxygen:

| Reaction | Stoichiometry | When |
| --- | --- | --- |
| Night uptake | CO₂ → acid | in the dark |
| Acid fixation | acid + H₂O(leaf) → CH₂O(succulent) + O₂ | by day |
| Day uptake | CO₂ + H₂O(leaf) → CH₂O(succulent) + O₂ | by day, a little, once the acid runs low |
| Respiration | CH₂O(succulent) + O₂ → CO₂ + H₂O(leaf) | always |
| Leaf fall | CH₂O(succulent) → CH₂O(detritus) | always; faster in drought |

**The acid is a conserved reservoir.** The acid is counted as the CO₂ it
holds, one C and two O per µmol; the carbon backbone that carries it cycles
inside the leaf and is left out. So **Δ(CO₂ + acid) ≡ −ΔO₂**, and while sealed
CO₂ + acid + O₂ is the invariant, booked in the same ledger total
(`co2PlusO2Umol`).

- By night, CO₂ leaves the air with no O₂ in return.
- By day, O₂ comes back with almost no CO₂ taken.
- Over a whole day the two trade one for one, but not hour by hour.

**Rates** per minute, at the 20 °C reference, with the moss's Q₁₀ factors.
B is the rosette's dry mass in grams, and size(B) = 1.0·(1 − e^(−B/1.0)) g
self-shades it, as canopy(B) does the moss.

- **Night uptake** = 30 µmol CO₂ g⁻¹ h⁻¹ · size(B) · dark · (C−5)/(C−5+200)
  · (1 − a) · vigour.
  - "dark" fades out as the light rises to 10 µmol m⁻² s⁻¹.
  - a is the share of the acid store already full. The store holds 300 µmol
    per gram dry, and starts 60 % full.
- **Acid fixation** = 60 µmol g⁻¹ h⁻¹ · size(B) · I/(I+100) · a/(a+0.1) ·
  vigour.
- **Day uptake** = 0.5 µmol g⁻¹ h⁻¹ · size(B) · I/(I+100) ·
  (C−60)/(C−60+500) · (1 − a/(a+0.1)) · vigour, with the moss's light and
  CO₂ terms.
- **Respiration** = 1 µmol g⁻¹ h⁻¹ · B, falling to 10 % when parched.
- **Leaf fall**: the rosette turns over once every two years, up to 3× faster
  when parched.
- Standing water over the rosette cuts its gas exchange as it does the
  moss's, and its respiration needs O₂ in the same way.

**Water stored in the leaves** is a pool of its own (`succulentWaterGrams`),
up to 12.3 g per gram dry.

- The roots refill 70 % of the store's shortfall a day from moist substrate.
  They start at 0.5 mm of substrate water and draw freely from 3 mm.
- Dry air draws off up to 1.5 % of the store a day.
- Water the store can no longer hold, as old leaves fall, goes back to the
  soil.
- **Vigour** is 1 while the store is more than 60 % full, and falls smoothly
  to 0 at 20 %.

So in drought the succulent lives on its store, long after moss would have
wilted. Measured open, in bright light, never watered:

- the roots run dry (under 0.5 mm in the bed) on day 204, the leaves still
  62 % full;
- on day 234 the rosette's vigour is 0.83, its leaves 50 % full, losing
  under 1 % of its store a day;
- vigour falls to 0.53 by day 264 and 0.31 by day 294, and reaches 0, the
  store down to a fifth, on about day 449.

Moss on this sand would be wilted from the start: the bed holds 6.24 mm
against gravity, under the moss's 8 mm wilting point. The open moss jar
itself falls below half turgor on day 223.

**Decomposers and the woodlouse.** Decomposers work at the moss jar's rate,
but on drier ground: from 0.5 mm of substrate water, and freely from 4 mm.
The woodlouse breathes 0.2 µmol O₂ an hour, the pill bug's figure, fed by
the dry leaves. There are no springtails.

**Too humid.** Above 90 % RH the drawer shows a plain status: “Too humid
for a desert jar: humidity is 97 %. Lift the cork to let it dry out.” The
last sentence shows only while the cork is in. The playback pill also shows
a **Too humid** flag, as it shows **Flooded**. Corked, the status appears
within 2 to 4 hours, as vapour comes up slowly through the dry crust;
uncorked, it clears within hours. It is only a
warning: nothing rots or goes mouldy (see [Simplifications](#simplifications)).
The drawer's readouts follow the jar: the desert jar shows the succulent's
dry mass, how full its leaves are and its stored acid in place of the moss.

**Measured behaviour.** Corked, from the second day on, the CO₂ swings the
opposite way to the moss jar's:

| Placement | Night (18:00 → 06:00) | Lowest | Highest | Daily swing |
| --- | --- | --- | --- | --- |
| Bright | −296 to −300 ppm | 27.2 ppm, about 04:12 | 331.7 ppm, about 17:48 | ≈ 304 ppm |
| Window | −286 to −293 ppm | 27.2 ppm | 330.2 ppm | ≈ 303 ppm |
| Dim | −266 to −280 ppm | 27.7 ppm | 323.1 ppm | ≈ 295 ppm |

- In bright light the day gives the same 296 ppm back. The moss jar,
  measured the same way by a window, has a settled cycle of about ±715 ppm,
  settling within the first week as a new jar reaches its daily rhythm. The
  alpine jar, measured the same way by a window, has a settled cycle of
  about ±333 ppm from its first day (see [The alpine jar](#the-alpine-jar)).
- The air's CO₂ + O₂ falls by more than 100 ppm over a night, while that CO₂
  is in the acid. It is back within 5 ppm by the next dusk.
- Open, in bright light, the CO₂ falls to about 312 ppm by 20:30, as the
  night uptake outpaces the air coming in through the neck, and rises to
  about 442 ppm by late afternoon: the reverse of the open moss jar.
- Over a simulated year, sealed or open, the budget closes to about 1e-13,
  the acid included.

The jar's temperatures are the moss jar's daily cycle; it has no hot days or
cold nights of its own.

### Desert jar assumptions

Every number in this section is a **provisional modelling assumption**,
chosen to give a plausible desert jar. None is taken from a source yet. Each
is marked `PROVISIONAL` in `src/simulation/constants.ts`, or for the
woodlouse's behaviour in `src/render/fauna.ts`. Read the desert jar's
behaviour, the measurements above included, as the model's, not as facts
about real desert plants or animals.

**Sand, gravel and air**

| Assumption | Value | Constant |
| --- | --- | --- |
| Strata thickness: mineral soil, sand, gravel | 1.2, 4.6 and 1.25 cm (the rest of the 7.05 cm bed) | `DESERT_MINERAL_SOIL_CM`, `DESERT_SAND_CM`, `DESERT_GRAVEL_CM` |
| Porosity: mineral soil, sand, gravel | 0.45, 0.38, 0.40 | `DESERT_*_POROSITY` |
| Field capacity: mineral soil, sand, gravel | 0.22, 0.07, 0.03 | `DESERT_*_FIELD_CAPACITY` |
| Water in the bed at the start | 4 mm | `DESERT_BASELINE_SOIL_WATER_MM` |
| Surface water activity scale | 0.5 mm (the moss's is 1 mm) | `DESERT_SURFACE_DRYING_SCALE_MM` |
| Dry crust: vapour exchange, as a share of the moss carpet's | 0.006, provisional (0.04 until 0.6.1) | `DESERT_SURFACE_VAPOR_CONDUCTANCE` |
| Deepest standing water a pour makes | 60 mm, as in the moss jar | `DESERT_MAX_STANDING_WATER_MM` |
| Starting air | 420 ppm CO₂, 209 500 ppm O₂, 50 % RH, no dew | `DESERT_BASELINE_*` |
| Dry leaves at the start | 0.3 g | `DESERT_BASELINE_DETRITUS_G` |
| Decomposers: dry limit, moist optimum | 0.5 mm, 4 mm (the rate is the moss jar's) | `DESERT_DECOMPOSITION_*` |
| Too humid above | 90 % RH | `DESERT_TOO_HUMID_RH` |
| The surface counts as dry below | 1.5 mm of substrate water | `DESERT_SURFACE_DRY_MM` |

**The succulent**

| Assumption | Value | Constant |
| --- | --- | --- |
| Dry mass at the start | 0.9 g | `SUCCULENT_BASELINE_DRY_G` |
| Water the leaves hold when full | 12.3 g per g dry (11.1 g at the start) | `SUCCULENT_WATER_CAPACITY_G_PER_G_DRY` |
| Acid the leaves can store | 300 µmol CO₂ per g dry | `SUCCULENT_ACID_CAPACITY_UMOL_PER_G_DRY` |
| Acid store full at the start | 60 % (162 µmol) | `SUCCULENT_BASELINE_ACID_FRACTION` |
| Self-shading size | 1.0 g dry | `SUCCULENT_SIZE_SATURATION_G_DRY` |
| Night uptake at saturating CO₂ | 30 µmol CO₂ g⁻¹ h⁻¹ | `SUCCULENT_NIGHT_UPTAKE_MAX` |
| Night uptake stops above | 10 µmol m⁻² s⁻¹ of light | `SUCCULENT_NIGHT_LIGHT_LIMIT_PPFD` |
| Night uptake: compensation, half-saturation | 5 ppm, 200 ppm above it | `SUCCULENT_NIGHT_CO2_*` |
| Acid fixation at full light | 60 µmol CO₂ g⁻¹ h⁻¹ | `SUCCULENT_DAY_FIXATION_MAX` |
| Acid fixation halves at | 10 % of the store left | `SUCCULENT_ACID_HALF_SATURATION_FRACTION` |
| Day uptake from the air | 0.5 µmol CO₂ g⁻¹ h⁻¹, with the moss's 60 ppm compensation and half-saturations of 500 ppm and 100 µmol m⁻² s⁻¹ | `SUCCULENT_DAY_UPTAKE_MAX` |
| Respiration | 1 µmol CO₂ g⁻¹ h⁻¹ (the moss's is 2.5) | `SUCCULENT_RESPIRATION` |
| Respiration when parched | 10 % | `SUCCULENT_DORMANT_RESPIRATION_FRACTION` |
| Leaf turnover | 730 days | `SUCCULENT_TURNOVER_DAYS` |
| Extra leaf fall when parched | up to 2× more, so 3× in all | `SUCCULENT_DROUGHT_SENESCENCE_FACTOR` |
| Full vigour above, none below | 60 %, 20 % of the water store | `SUCCULENT_HYDRATION_FULL_FRACTION`, `SUCCULENT_HYDRATION_EMPTY_FRACTION` |
| Root refill | 70 % of the shortfall a day | `SUCCULENT_ROOT_REFILL_PER_DAY` |
| Roots draw from, and freely from | 0.5 mm, 3 mm of substrate water | `SUCCULENT_ROOT_DRY_MM`, `SUCCULENT_ROOT_MOIST_MM` |
| Water lost to perfectly dry air | 1.5 % of the store a day | `SUCCULENT_TRANSPIRATION_PER_DAY` |
| Temperature response and O₂ need | the moss's Q₁₀ factors and O₂ half-saturation, reused | |

**The woodlouse**

| Assumption | Value | Constant |
| --- | --- | --- |
| Routine respiration | 0.2 µmol O₂ an hour, the pill bug's figure | `DESERT_ISOPOD_RESPIRATION_UMOL_PER_HOUR` |
| Stays out while its activity is above | one half (on the pill bugs' light curve) | `DESERT_ACTIVE_ABOVE` |
| Stirs and sets out, once dark and damp, within | 0.3 fauna minutes | `SHELTER_STIR_MINUTES` |
| Heading home, walks faster by | 1.4× | `HOMEWARD_HURRY` |

The sizes and places of the rosette, the stone and the burrow are layout,
not rates: they decide only what is drawn and where the woodlouse walks.

### The alpine jar

The alpine jar is the same 2 L jar with the same 500 mL of substrate, built
from different data (`ALPINE_JAR`). Every rate, threshold and temperature in
it is a provisional assumption, listed under
[Alpine jar assumptions](#alpine-jar-assumptions); none is taken from a source
yet. It starts sealed, by a window, at 07:00: 860 ppm CO₂, 95 % RH, 0.2 mL of
dew, 9 mm of water in the bed and 1.3 g of dead leaves in the cushion and the
organic layer. The cork can come out, as in the moss jar.

**Grit and gravel.** Gravel at the bottom, a gritty mineral soil over it, and
a thin organic layer on top. Each has its own porosity:

| Stratum (floor up) | Thickness | Porosity | Field capacity | Holds saturated / against gravity |
| --- | --- | --- | --- | --- |
| Gravel | 1.8 cm | 40 % | 4 % | 7.20 / 0.72 mm |
| Gritty mineral soil | 4.45 cm | 42 % | 15 % | 18.71 / 6.68 mm |
| Organic layer | 0.8 cm | 70 % | 40 % | 5.60 / 3.20 mm |
| **The bed** | 7.05 cm | | | **31.5 / 10.6 mm** (223 / 75 mL) |

- **Drainage.** The bed holds 10.6 mm against gravity, under half the moss
  jar's 25 mm, so a pour soon becomes a water table in the gravel. As in the
  other jars, water moves through the substrate instantly.
- **Everything else about water is the moss jar's:** the water table,
  flooding, pouring (up to 6 cm standing), syphoning back to field capacity,
  venting, dew and the boundary ledger. A saturated bed stops the soil
  microbes breathing, and standing water over the cushion cuts its gas
  exchange by 85 %, as it does the moss's.
- **The surface.** The organic layer keeps the surface as damp to the air as
  the moss carpet: its water activity is 1 − e^(−W/1 mm), the moss's. Bare
  grit and the cushion trade vapour with the air half as readily as a moss
  carpet.

**The cold.** The alpine jar stands somewhere cool, such as an unheated room.
Its glass runs at 9 ± 3 °C (6–12 °C), warmest at 15:00 as in the moss jar.
The substrate runs at 9 ± 2.1 °C (6.9–11.1 °C), two hours behind. It never
comes near freezing. An open neck lets in room air at 9 °C and 70 % RH.
Every process that depends on temperature follows this cycle:

- **The Q₁₀ rates**, on the substrate temperature. At the 9 °C mean the
  cushion's photosynthesis runs at 64 % of its 20 °C rate. Respiration, the
  springtails' breathing and decomposition run at 42–47 %.
- **The vapour the air can take.** Cold air saturates with about half the
  vapour of the moss jar's air at the same hour (48–55 %). So the same
  humidity is less water, and the swing between night and day leaves less
  dew on the glass.
- **Gas** is still counted at 20 °C, in every jar (see
  [Simplifications](#simplifications)).

**The cushion plant** is one low dome of a mossy saxifrage. It runs on the
moss's model: daytime (C₃) photosynthesis, respiration and dieback, with the
moss's reactions and its fixed 4:1 water:dry ratio, but rates of its own.
B is its dry mass in grams:

- **Photosynthesis** = 40 µmol CO₂ g⁻¹ h⁻¹ · canopy(B) · I/(I+120) ·
  (C−50)/(C−50+400) · turgor(W) · submersion, where canopy(B) =
  1.0·(1 − e^(−B/1.0)) g. The moss's figures are 53, 1.5, 100, 60 and 500.
- **Respiration** = 2 µmol g⁻¹ h⁻¹ · B (the moss's is 2.5), falling to 10 %
  when wilted.
- **Turgor** rises from 0 at 3 mm of substrate water to 1 at 7 mm (the
  moss's: 8 and 20 mm). So the cushion is fully turgid at the grit's field
  capacity, and in the 9 mm the jar starts with.
- **Dieback**: the cushion turns over once every three years, up to 3×
  faster when wilted.
- Its temperature response and its need for O₂ are the moss's.

**Decomposers** work at the moss jar's rate, half in the litter and half in
the soil, but from 1.5 mm of substrate water, and freely from 7 mm (the moss
jar's: 2 and 14 mm).

**The lichen-crusted stone** is scenery: a stone 2.95 cm across and 1.25 cm
high, on the surface. Its lichen takes up no CO₂ or water and gives off no
O₂, and the stone takes up no room in the air space (see
[Simplifications](#simplifications)).

**The springtails** are 36 *Folsomia quadrioculata*: 14 on the surface, 16 in
the grit's pores and 6 on the glass. They behave exactly as the moss jar's
springtails do (see [Fauna](#fauna)), with their own count and thresholds.
Each breathes 0.003 µmol O₂ an hour at 20 °C (the moss jar's breathe 0.004),
and they go still only below 10 % O₂. There are no woodlice.

- **Why this species:** it is a widespread springtail of cold soils, common
  in the Arctic and on high mountains as well as in cool forests. It lives in
  the soil and leaf litter, as the jar's springtails do.
- Springtails that live on snow or ice were considered and set aside,
  because the jar has neither: the snow fleas (*Hypogastrura*), which gather
  in swarms on melting snow, and the glacier flea (*Desoria saltans*).
- The species is named in the guide, and its facts are pending review.

**The drawer** shows the cushion plant's fresh mass where the moss's would
be. Its water gauge reads the grit and gravel, 0–31.5 mm, with marks at the
cushion's wilting point and at field capacity. The CO₂ chart marks the
cushion's 50 ppm compensation floor, and the O₂ chart the springtails' 10 %
threshold.

**Measured behaviour.** Corked, the CO₂ swings the same way as the moss jar's,
but by less than half as much. Measured over the whole day from 06:00, a
month after setting up:

| Placement | Lowest – highest | Night (18:00 → 06:00) | Day (06:00 → 18:00) | Daily swing | The moss jar's swing |
| --- | --- | --- | --- | --- | --- |
| Bright | 262 – 615 ppm | +333 ppm | −333 ppm | ≈ 353 ppm | ≈ 756 ppm |
| Window | 507 – 863 ppm | +333 ppm | −333 ppm | ≈ 356 ppm | ≈ 761 ppm |
| Dim | 2692 – 3041 ppm, still climbing | +332 ppm | −300 ppm | ≈ 350 ppm | ≈ 743 ppm |

- **The settled cycle by a window is about ±333 ppm**, against the moss
  jar's ±715 ppm. The CO₂ peaks just after dawn, about 06:39, and is lowest
  at about 16:57, as in the moss jar.
- **It is in its rhythm from its first day** by a window: the first full
  day's mean is within 1 ppm of the settled one. The moss jar takes about a
  week. In bright light the alpine jar takes four or five days, and in dim
  light neither jar settles within a month.
- **The cold slows its gas exchange.** Over a settled day by a window, the
  cushion fixes 42.7 µmol of CO₂ and breathes out 18.0 µmol; the moss fixes
  90.8 and breathes out 36.1. The microbes give off 23.5 µmol (the moss
  jar's 42.8) and the springtails 1.2 (the moss jar's animals, 11.9).
- **The air** stays at 94–100 % RH, with at most 0.26 mL of dew on the glass
  before dawn, against the moss jar's 0.52 mL.
- **Open**, by a window, the CO₂ stays near 430 ppm. The jar dries slowly,
  losing about 0.15 g of water a day (the moss jar: 0.55 g). The cushion
  falls below half turgor on day 167 and wilts on day 260, when the bed holds
  under 3 mm. By day 365 it is down to 2.2 g.
- Over a simulated year, sealed or open, the budget closes to about 1e-13.

### Alpine jar assumptions

Every number in this section is a **provisional modelling assumption**,
chosen to give a plausible cool, damp jar. None is taken from a source yet.
Each is marked `PROVISIONAL` in `src/simulation/constants.ts`. Read the alpine
jar's behaviour, the measurements above included, as the model's, not as
facts about real mountain plants, soils or animals.

**The cold**

| Assumption | Value | Constant |
| --- | --- | --- |
| Glass temperature: mean and half-swing | 9 °C ± 3 °C (6–12 °C), warmest at 15:00 as in the moss jar | `ALPINE_MEAN_TEMP_C`, `ALPINE_TEMP_AMPLITUDE_C` |
| Substrate temperature: half-swing | ± 2.1 °C (6.9–11.1 °C), two hours behind the glass, as in the moss jar | `ALPINE_SUBSTRATE_TEMP_AMPLITUDE_C` |
| Room air through an open neck | 9 °C and 70 % RH, with the moss jar's 420 ppm CO₂ and 209 500 ppm O₂ | `ALPINE_ROOM_AIR_TEMP_C`, `ALPINE_ROOM_AIR_RELATIVE_HUMIDITY` |

**Grit, gravel and air**

| Assumption | Value | Constant |
| --- | --- | --- |
| Strata thickness: gravel, grit, organic layer | 1.8 cm, 4.45 cm (the rest of the 7.05 cm bed) and 0.8 cm | `ALPINE_GRAVEL_CM`, `ALPINE_GRIT_CM`, `ALPINE_ORGANIC_CM` |
| Porosity: gravel, grit, organic layer | 0.40, 0.42, 0.70 | `ALPINE_*_POROSITY` |
| Field capacity: gravel, grit, organic layer | 0.04, 0.15, 0.40 | `ALPINE_*_FIELD_CAPACITY` |
| Water in the bed at the start | 9 mm | `ALPINE_BASELINE_SOIL_WATER_MM` |
| Surface water activity scale | 1 mm, the moss's | `ALPINE_SURFACE_DRYING_SCALE_MM` |
| Surface vapour exchange, as a share of the moss carpet's | 0.5 | `ALPINE_SURFACE_VAPOR_CONDUCTANCE` |
| Deepest standing water a pour makes | 60 mm, as in the moss jar | `ALPINE_MAX_STANDING_WATER_MM` |
| Starting air | 860 ppm CO₂, 209 500 ppm O₂, 95 % RH, 0.2 mL of dew | `ALPINE_BASELINE_*` |
| Dead leaves at the start | 1.3 g | `ALPINE_BASELINE_DETRITUS_G` |
| Decomposers: dry limit, moist optimum | 1.5 mm, 7 mm (the rate is the moss jar's) | `ALPINE_DECOMPOSITION_*` |

**The cushion plant**

| Assumption | Value | Constant |
| --- | --- | --- |
| Fresh mass at the start | 4.0 g (0.8 g dry) | `CUSHION_BASELINE_FRESH_G` |
| Photosynthesis at saturating light and CO₂ | 40 µmol CO₂ g⁻¹ h⁻¹ (the moss's is 53) | `CUSHION_PHOTOSYNTHESIS_MAX` |
| Self-shading size | 1.0 g dry (the moss's is 1.5 g) | `CUSHION_CANOPY_SATURATION_G_DRY` |
| Light at half the maximum | 120 µmol m⁻² s⁻¹ (the moss's is 100) | `CUSHION_LIGHT_HALF_SATURATION_PPFD` |
| CO₂ compensation, and half-saturation above it | 50 ppm, 400 ppm (the moss's: 60, 500) | `CUSHION_CO2_COMPENSATION_PPM`, `CUSHION_CO2_HALF_SATURATION_PPM` |
| Wilting point, and fully turgid from | 3 mm, 7 mm of substrate water (the moss's: 8, 20) | `CUSHION_WILTING_POINT_MM`, `CUSHION_OPTIMAL_SOIL_WATER_MM` |
| Respiration | 2 µmol CO₂ g⁻¹ h⁻¹ (the moss's is 2.5) | `CUSHION_RESPIRATION` |
| Respiration when wilted | 10 %, as the moss's | `CUSHION_DORMANT_RESPIRATION_FRACTION` |
| Turnover | 1095 days (the moss's is 365) | `CUSHION_TURNOVER_DAYS` |
| Extra dieback when wilted | up to 2× more, so 3× in all, as the moss's | `CUSHION_DROUGHT_SENESCENCE_FACTOR` |
| Temperature response and O₂ need | the moss's Q₁₀ factors and O₂ half-saturation, reused | |

**The springtails**

| Assumption | Value | Constant |
| --- | --- | --- |
| Number | 36 (the moss jar has 30) | `ALPINE_SPRINGTAIL_COUNT` |
| Where they live | 14 on the surface, 16 in the grit's pores, the other 6 on the glass | `ALPINE_SPRINGTAILS_ON_SURFACE`, `ALPINE_SPRINGTAILS_IN_SOIL` |
| Routine respiration | 0.003 µmol O₂ an hour each, at 20 °C (the moss jar's: 0.004) | `ALPINE_SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR` |
| Torpor below, recovering above | 10 %, 11 % O₂ (the moss jar's animals: 12 %, 13 %) | `ALPINE_TORPOR_ENTER_O2_PPM`, `ALPINE_TORPOR_EXIT_O2_PPM` |
| Anoxic coma below, easing above | 1.5 %, 2.5 % O₂ (the moss jar's: 2 %, 3 %) | `ALPINE_COMA_ENTER_O2_PPM`, `ALPINE_COMA_EXIT_O2_PPM` |

The sizes and places of the cushion and the lichen-crusted stone are layout,
not rates: they decide only what is drawn and where the springtails walk. So
are the drawing's dew settings, which change nothing in the model: on the
cold glass the drops are drawn at 70 % of the moss jar's size, down to 0.5 cm
above the surface, and the glass looks fully misted from 0.3 mL, where the
moss jar's needs 0.6 mL (`ALPINE_DEW_DROP_SCALE`, `ALPINE_DEW_FLOOR_CM` and
`ALPINE_DEW_FULL_ML` in `src/render/alpineScene.ts`).

## Fauna

The animals are lightweight kinematic agents (`render/fauna.ts`): points with
bounds, a few behavioural rules and a seeded random generator. The only
interactions between agents are cheap: the two pill bugs turn back when they
meet, and rafting springtails gather along the water line.

- **Fauna time.** Behaviour runs on the simulation clock, capped at one
  simulated minute per real second, so a pill bug still crawls at a legible
  pace during a month-per-second time-lapse. The one exception is the desert
  woodlouse's choice between its burrow and the open, which follows the jar's
  own clock (below).
- **Pill bugs** (*Armadillidium vulgare*, 2):
  - **Movement:** they crawl slowly (about 0.5 cm a minute) along the litter.
    They forage at dusk and in the dark and rest in bright daylight, preferring
    to rest against the glass (thigmotaxis).
  - **Touch:** a tapped bug rolls into a sphere at once, stays rolled for
    5–10 simulated minutes, then unrolls over about 90 seconds.
  - **Health:** torpor rolls them up and holds them still; an anoxic coma
    leaves them on their backs until O₂ recovers.
  - **Floods:** they breathe through pleopodal lungs and cannot breathe under
    water.
    - Once the water table is within 0.8 cm of the surface, they abandon the
      litter. They scramble up over the moss mounds towards the nearer wall,
      then climb the glass and cling with their bodies 0.9 cm above the water.
      They climb higher as it rises.
    - Under water they struggle along at a third of their pace.
    - Smooth, wet glass gives them grip only up to **4.2 cm** above the soil,
      about three body lengths above the litter.
    - A pill bug held under water for **120 fauna minutes** (2 hours) drowns,
      for good. It sinks to the litter on its back, and the engine stops
      counting its respiration. The 2 hours is a provisional modelling
      assumption: terrestrial isopods are thought to survive hours under water,
      but the exact figure still needs a scientific source.
    - Any breath resets that clock. Once the table has drained 1.5 cm below
      the surface, survivors climb back down.
    - Because the fauna clock is capped, a drowning takes about 2 real minutes
      at any playback speed: time enough to syphon a pill bug to safety.
- **Springtails** (*Folsomia candida*, 30, in the moss jar; the alpine jar's
  36 *Folsomia quadrioculata* behave the same way, with their own oxygen
  thresholds, as [The alpine jar](#the-alpine-jar) says):
  - **Movement:** they wander over moss and litter, in the soil pores of the cut
    face, and up the glass.
  - **Furcula hops:** a hop carries a springtail 3–6 body lengths along a
    ballistic arc. It is triggered when a crawling pill bug comes close, when a
    tap lands near the cluster, or now and then on its own. Hops play out in
    real time, so a tap gets a reaction even while paused.
  - **Floods:** their hydrophobic cuticle means they never drown.
    - Rising water pushes the soil dwellers up through the pores, then out onto
      the surface. Whatever the water reaches floats on the meniscus: its
      height is clamped to the water plane, never below it.
    - Rafters drift with slow sloshing currents and gather into rafts. Their
      bodies dimple the surface, which pulls them together (the "Cheerios
      effect"). The meniscus climbing the hydrophilic glass pushes them off the
      walls.
    - They still spring off the surface film when tapped, and land back on it.
      Glass dwellers keep climbing ahead of the water.
  - **Ripples** spread from wherever an animal lands on, leaves or stirs the
    water.
- **The woodlouse** (*Armadillo officinalis*, 1, in the desert jar only):
  - **Why this species:** it is a real woodlouse of dry, warm places around
    the Mediterranean that shelters under stones by day and rolls into a
    ball, so it suits a jar that comes alive at night.
    - A day-active desert woodlouse that lives in family burrows
      (*Hemilepistus reaumuri*) was considered and set aside.
    - The species is named in the guide, unlike the moss jar's animals, and
      its facts are pending review.
  - **Shelter:** it spends the day in a scrape under the flat stone.
    - It comes out once it is dark and the surface is damp: its activity on
      the pill bugs' light curve must be above one half, and the bed must
      hold at least 1.5 mm of water.
    - It stirs within a moment, then forages over the gravel and the stone.
    - It heads home at dawn, or as soon as the surface dries, walking 1.4×
      faster than it forages.
  - **Time-lapse.** Whether it shelters or comes out follows the jar's own
    clock: the light, the time of day and the dryness of the surface as the
    jar has them, every frame. Only its walking and its animations run on the
    capped fauna clock, so at an hour per second it walks at a sixtieth of
    the jar's pace.
    - When the jar's clock moves faster than it can walk, it jumps. Each frame
      it works out how long the walk home, or out of the burrow, would take.
      If that is more than 60 of the jar's minutes, it goes there at once:
      home to its resting place under the stone, or out to a spot on the
      surface picked by the fauna's seeded random generator. So a jump is
      deterministic, and saving and reloading a jar gives the same jumps.
      It jumps only while it is well, on the ground, uncurled and clear of
      any flood.
    - Up to 10 min/s it always walks. From 1 h/s it walks when the jar's clock
      leaves time to, and otherwise jumps, about once out and once home a
      night.
    - It jumps only up to 2 days a second. Faster than that, at 1 wk/s and
      1 mo/s, it stays in its burrow: it stirs, but the next day comes before
      it reaches the mouth.
    - The moss jar's pill bugs and every springtail are unchanged: their
      behaviour runs on the capped fauna clock alone.
    - `updateFauna` gets two fields for it: `jarLight`, the jar's light without
      the easing the renderer uses, and `jarPace`, the jar's minutes per
      fauna minute (`keepPace` in `render/fauna.ts`).
  - **Measured** over five simulated days, as `tests/desert.test.ts` measures
    it: the share of daylight it spends in the burrow, and the share of the
    night it spends out.

    | Pace | Dim | Window | Bright |
    | --- | --- | --- | --- |
    | Real time | 73.5 % / 100 % | 87.1 % / 100 % | 92.6 % / 100 % |
    | 10 min/s | 76.4 % / 100 % | 87.8 % / 100 % | 92.1 % / 98.2 % |
    | 1 h/s (the default) | 73.0 % / 100 % | 85.7 % / 100 % | 92.8 % / 100 % |
    | 1 d/s | 73.3 % / 100 % | 86.7 % / 100 % | 93.3 % / 100 % |
    | 1 wk/s and 1 mo/s | 100 % / 0 % | 100 % / 0 % | 100 % / 0 % |

    By a window, every pace up to 1 d/s is within 1.4 points of real time.
    Before 0.7.0, at 1 h/s, it spent only 74.0 % of daylight in its burrow
    and 73.2 % of the night out. On a dry surface it stays in all day and all
    night, at every pace. Daylight here includes dawn and dusk, when it is
    still on its way.
  - **Everything else** is the pill bugs': a tap rolls it up (except in its
    burrow), torpor and an anoxic coma hold it where it lies, and a flood
    brings it out of the burrow and up the glass. It drowns after
    120 fauna minutes under water.

## Telemetry

The drawer's sparklines (`components/sparklines.ts`) read from fixed-size ring
buffers:

| Window | Sampling | Points |
| --- | --- | --- |
| Last 24 sim-hours | every 10 sim-minutes | 144 |
| Last 7 sim-days | every sim-hour | 168 |

The app always steps the engine to the next 10-minute boundary before sampling.
A month-per-second time-lapse therefore records the same smooth daily wave as
real-time play, with no stepping. Memory stays constant: in the browser the
heap held at about 2.1 MB across five simulated years.

- **Metrics:** CO₂ (references at 400 ppm outdoor air and the plant's
  compensation floor: 60 ppm for the moss, 50 ppm for the alpine cushion, none
  for the desert succulent), O₂ (reference at the animals' hypoxia threshold:
  12 %, or 10 % in the alpine jar), relative humidity, dew, and the **water
  table** (cm above or below the soil surface, with a reference at the
  surface).
- **Scaling:** each Y-axis fits its own data with padding. A reference outside
  that range is named under the chart, not allowed to squash the trace.
- **Drawing:** curves use monotone cubic interpolation, which never overshoots
  between samples.
- **Reading values:** hover, drag or use the arrow keys on a chart to read any
  sample.

## Saves

A jar can be kept three ways, all in one format:

- **The autosave.** While the jar changes, it is written to the browser's
  `localStorage` every 30 real seconds, and again whenever the page is hidden
  or left (`visibilitychange`, `pagehide`). A jar standing still is not
  written again. At launch the autosave reopens, through the same validator
  as a file, and carries on the way a fresh jar starts (playing, unless
  `?paused` or reduced motion).
- **Three save slots**, in the drawer under **Saves**. Each shows its name,
  the simulated day and when it was saved. Saving over a slot, loading one
  over the running jar and deleting one each ask first, in the slot's own row:
  **Cancel** takes the focus, and <kbd>Esc</kbd> also answers no.
- **Export and Import.** **Export** writes `<name>.jar.json`, through the share
  sheet where the browser can share files and as a download otherwise.
  **Import** opens one. Both work offline and from `file://`.
- **Any kind of jar.** A slot or file of another kind of jar loads as that
  kind: a desert or alpine file opened over a moss jar brings back the desert
  or alpine jar, and the reverse.

Loading a slot or importing a file pauses the jar. Every button in **Saves**
is at least 44 × 44 px.

### The format

```json
{
  "format": "latimers-jar",
  "schemaVersion": 2,
  "appVersion": "0.7.0",
  "createdAt": "2026-12-06T10:42:00.000Z",
  "name": "Kitchen jar",
  "jarType": "classic",
  "state": {
    "simTimeMinutes": 31080,
    "placement": "window",
    "seal": "sealed",
    "pools": { "co2Ppm": 762.6, "o2Ppm": 209737.4, "relativeHumidity": 100, "soilWaterMm": 32.0,
               "condensedWaterMl": 0.07, "mossBiomassGrams": 3.002, "detritusGrams": 1.000 },
    "water": { "standingWaterMm": 0, "tableCm": 1.12, "soilPoreSaturation": 0.74 },
    "headspaceMl": 1500,
    "healthMemory": "optimal",
    "ledger": { "reference": { … }, "boundary": { … }, "pouredMl": 0, "syphonedMl": 0 },
    "fauna": { "seed": 24301, "rngState": 2559981998, "clockMinutes": 1533.0,
               "isopods": [ … 2 … ], "springtails": [ … 30 … ] }
  }
}
```

This is a real jar on day 22, with its values rounded. A real file keeps
every digit and is about 9 kB, or 15 kB as an indented export.

**The jar type is a header field**, so a moss jar's `state` is exactly what
every earlier version wrote. A desert jar's `state` has the same shape, with
its own fields:

- its `pools` hold `succulentDryGrams`, `succulentWaterGrams` and
  `storedAcidUmol` in place of `mossBiomassGrams`;
- its ledger's boundary totals hold the succulent's reactions, root uptake
  and leaf water loss in place of the moss's reactions;
- its fauna lists hold one woodlouse and no springtails.

An alpine jar's `state` has exactly the moss jar's fields: its cushion plant
is in `mossBiomassGrams`, its ledger holds the moss's reactions, and its fauna
lists hold no woodlice and 36 springtails.

- **Pools are stored in the engine's own units.** Gases stay mole fractions
  of the headspace rather than µmol, because converting there and back is not
  exact in floating point, while JSON keeps every double exactly. Loading a
  save and running N steps therefore gives a state identical, bit for bit, to
  the original jar running the same N steps. The tests check this for sealed,
  open, flooded, mid-drowning, drowned, mid-hop and anoxic jars, through
  pours, syphons and the cork.
- **The ledger** is the conserved totals the jar was set up with, everything
  that has crossed its boundary since, and the water poured and syphoned.
- **Every animal is stored whole**: position, facing, the wall it clings to,
  behaviour and timers, its drowning clock (`submerged`), its fixed walking
  speed, and any springtail hop in flight. So is the state of the fauna's
  32-bit random generator (`rngState`), so their next moves come out the same.
- **Versions.** `schemaVersion` and the migrations live together in
  `src/save/schema.ts`. Migrations run in order, oldest first, before
  validation, so the validator only ever sees the current schema.
  - Version 2 (0.6.0) adds `jarType`.
  - `MIGRATIONS[1]` brings a version-1 save (0.4.0 to 0.5.2) up to version 2.
    It builds a new document from the fields it knows and sets `jarType` to
    `"classic"`, leaving the state exactly as it was. So every older save,
    slot, autosave and shared file opens as the moss jar it is.
  - A `jarType` found in a version-1 file is replaced, not trusted: version 1
    knew only the moss jar.
  - 0.7.0 keeps version 2. The alpine jar adds only a new value of
    `jarType`, `"alpine"`, and the fields its file holds all exist in
    version 2. Every older file, of any version, migrates and opens exactly
    as before. A 0.6.x app refuses an alpine file as a kind of jar it does
    not have, with that message, and changes nothing.

Readings the app can work out again are not trusted from the file:

- The day/night phase follows from the time.
- The living pill bug count follows from the census: a drowned animal no longer
  breathes.
- The ppm and % readouts follow from the pools.
- `tableCm` and `soilPoreSaturation` are written for people reading the file,
  and only checked on load.

Two values look derived but are not, and are kept and checked instead:

- **`headspaceMl`.** The engine measures the air space only when water moves
  through the neck or the cork moves. In an open, flooded jar the room takes
  water in between, so the air space can trail the geometry by as much as
  the standing water lost since: up to about 425 mL when a 6 cm flood dries.
  Recomputing it on load would change the gas amounts, break the ledger, and
  break bit-for-bit continuation. It is checked against the geometry instead
  (below).
- **`healthMemory`.** Inside the 2–3 % and 12–13 % O₂ bands (1.5–2.5 % and
  10–11 % in the alpine jar), health depends on history (hysteresis), so O₂
  alone cannot give it back. The memory is
  kept, and refused if it is healthier than O₂ allows. It can be worse for a
  moment: a syphon or the cork lets room air in, and the engine re-evaluates
  health only at its next step. Keeping the memory as it was makes a reloaded
  jar take exactly that step.

Left out of a save, and rebuilt on load:

| Left out | Why | After a load |
| --- | --- | --- |
| The 24 h and 7 d sparklines | A view of the past, not state; full, they would add about 26 kB, three times the rest of the save | Start empty and refill as the jar runs |
| The CO₂ trend arrow | The rate over the last step | Blank until the next step |
| Ripples on the water | Real-time decoration that fades within 2.4 s | None |
| Eased display values (the water rising after a pour, smoothed light and dew) | Presentation only | Shown at their true values at once |
| Playback speed and play/pause | Preferences, not the jar | A load pauses; speed is kept |
| Drawer, loupe and scroll positions | Interface state | Unchanged |

### The validator

`jarValidator.read` in `src/save/jarFile.ts` is the only way in, for files,
slots and the autosave alike. It treats every source as untrusted, the app's
own `localStorage` included, never throws, and never touches the running jar:

1. **Size.** Anything over 1 MB (UTF-8 bytes) is refused. An imported file's
   size is checked before a byte of it is read.
2. **Parse.** Invalid JSON gets a friendly message. `__proto__`,
   `constructor` and `prototype` keys are dropped at every depth as the JSON
   is parsed.
3. **Header.** `format` must be exactly `"latimers-jar"`, and
   `schemaVersion` a known integer. A newer version is refused as “made by a
   newer version of the app”.
4. **Migrate**, then validate.
5. **Jar type.** `jarType` must be text naming a kind of jar this app has.
   An unknown kind is refused with its own message. Its definition then sets
   the limits for everything after it: which pools and reaction totals the
   file must have, how much water its bed can hold, its census and its
   burrow.
6. **Copy.** Known fields are copied one by one into freshly built objects;
   the parsed object is never spread or assigned, and only own properties are
   read. Numbers must be finite numbers: not numeric strings like `"12.5"`,
   not NaN, not `1e999`. Placement, cork, health and every animal state must
   be known values. Lists must have their exact length, and every field must
   be present.
   - A field that belongs to another kind of jar is refused, even when it is
     zero: moss in a desert jar, or a succulent in a moss jar. Such a file
     does not match its own jar type.
7. **Ranges.** Every value must be one the engine can produce in that kind
   of jar: no negative pools or time, humidity ≤ 100 %, no more water than
   its bed and standing water can hold, no more water in the succulent's
   leaves than they hold, positions inside the jar, timers and drowning
   clocks within their limits. **Nothing is ever clamped**, because nudging
   one value would break conservation; the file is refused instead.
8. **Cross-checks.**
   - The engine's own state invariants hold.
   - The water table and pore saturation match the water (to 1e-9).
   - The headspace matches the jar less the substrate less the standing
     water, to ±15 mL. Sealed jars stay within 2.5 mL over ten simulated
     years. An open jar may trail the geometry but never exceed it.
   - The census holds exactly the jar type's animals, living plus drowned,
     in order: 2 pill bugs and 30 springtails in a moss jar, 1 woodlouse and
     no springtails in a desert jar, no woodlice and 36 springtails in an
     alpine jar. Each springtail's home and wall side are fixed by its place
     in the list, by its jar's own split between surface, soil and glass.
   - Only a jar with a burrow can have a woodlouse in one. A woodlouse in
     its burrow must be inside it, between its mouth and its end under the
     stone, and no deeper than its floor.
   - A living pill bug's drowning clock is under 120 minutes. A drowned one's
     timer and curl are 0, and its clock stopped at the limit.
   - The health memory is never healthier than O₂ allows, by the jar's own
     thresholds.
   - The ledger agrees with the pools. The C, H, O, CO₂ + O₂ and mass totals,
     net of the boundary flux, must be within 1e-9 relative, plus 1e-10 per
     simulated year: the engine's rounding drifts by about 4e-12 a year. The
     liquid water booked through the neck must equal what was poured less
     what was syphoned.

A refused save changes nothing. People see one short sentence (“This jar file
looks damaged and couldn’t be opened.”, “This file is too big to be a jar
file.”, “This file isn’t a Latimer’s Jar save.”, “This jar was made by a
newer version of the app. Update the app to open it.”, “This jar file is for
a kind of jar this version of the app doesn’t have, so it couldn’t be
opened.”). The technical detail goes to the console only.

### Writing, loading and the damaged autosave

- **Writes are atomic.** A save is serialised, read back through the
  validator, and only then stored, with one `setItem`. A write the browser
  refuses, for lack of room for example, leaves the previous save exactly as
  it was. A jar that would not read back is never stored.
- **Loads are all or nothing.** A slot or file is validated in full and the
  new jar's objects are built first. Only then is playback paused and the jar
  swapped in, in one step.
- **A damaged autosave is moved, not deleted.** If the autosave fails
  validation at launch, it is copied to `latimers-jar:autosave-unreadable`
  and then cleared. A fresh jar starts, with a one-time notice. If the browser
  has no room even for that copy, the autosave stays where it is, and autosave
  is switched off for the session so it is never overwritten.
- **Names** are trimmed, line breaks become spaces, and control and
  bidirectional-override characters are removed. They are capped at 40
  characters and only ever shown as text. A file name keeps only `[a-z0-9-_]`
  of the folded name (`Sam’s Café jar!` → `sams-cafe-jar.jar.json`), with
  `jar` when nothing is left.

## Field guide

> **Status: pending review, apart from six sentences checked against
> sources.** The guide is written for a reader of about ten and has not yet
> been checked by a biologist or a teacher. In 0.5.2, six of its "What it is"
> sentences were checked against sources and corrected: on dew, standing
> water, the cork, the moss, and a pill bug's legs and breathing. The rest is
> pending review, including every card and sentence added for the desert jar
> in 0.6.0 and for the alpine jar in 0.7.0. Every factual claim in the guide
> is listed in
> [docs/FIELD_GUIDE_FACTS.md](docs/FIELD_GUIDE_FACTS.md) with a confidence
> level, the kind of source to check it against and whether it has been
> checked, along with the facts left out for lack of confidence.

Press **Guide** (beside **Loupe**) or <kbd>G</kbd>, then tap anything in the
jar. The guide and the loupe take turns: turning one on turns the other off,
and a tick on the button shows which is on. A guide tap opens a card and never
pokes the animals. The jar keeps running behind the card.

**What a tap opens.** Each kind of jar has its own cards. In the moss jar
you can tap:

- either pill bug, drowned ones included;
- any springtail;
- the moss, the leaf litter and standing water (when there is any);
- the soil and the drainage layers;
- dew on the glass, the air and the cork.

In the desert jar you can tap:

- the woodlouse, in its burrow or out, drowned included;
- the succulent, the flat stone and its burrow, and the dry leaves;
- standing water (when there is any);
- the sand and gravel;
- dew on the glass, the air and the cork.

In the alpine jar you can tap:

- any springtail;
- the cushion plant, the lichen on its stone, and the leaf litter;
- standing water (when there is any);
- the alpine soil (the grit, its organic layer and the gravel);
- dew on the glass, the air and the cork.

In the desert jar the air brings **Too humid** with it under **Also here**,
and in the alpine jar it brings **The cold**. The Guide index lists both.

Every tap inside the jar opens something, with the air as the fallback. An
animal opens only on its drawn body or just beside it:

- a pill bug or woodlouse, living or drowned, within 8 px of its body (about
  42 × 24 px on a 390 px phone);
- a springtail within 2 px of its body (about 10 px across).

These are CSS pixels, so the reach is the same on every screen; only the
bodies grow with the jar. The desert jar's stone and burrow, and the alpine
jar's lichen-crusted stone, open within 4 px of their outline; the succulent
opens on its leaves, and the cushion plant on its dome. When several things
are under the finger, the card goes to the first of these:

1. a living animal (the nearest centre wins);
2. a drowned one;
3. standing water;
4. in the moss jar: moss, leaf litter, dew on the glass, the cork, then the
   soil or drainage layers;
5. in the desert jar: a dry leaf tapped on itself (they lie in front), the
   succulent, the stone and its burrow, the dry leaves when the tap is near
   them, dew on the glass, the cork, then the sand and gravel;
6. in the alpine jar: the cushion plant, the lichen-crusted stone, the leaf
   litter, dew on the glass, the cork, then the alpine soil;
7. the air.

The others show as **Also here** chips. A tap that just misses an animal,
inside the 44 × 44 px square centred on it, opens what is there instead. The
animal is then offered as the first chip, or the first two, in the order
above, when a pill bug and a springtail are both that close.

In the moss jar, thirty springtails and two pill bugs live in and under the
moss. Even so, most of the moss opens **Moss**. In the default jar that is 50.9 % of its drawn area
on a 390 px phone and 52.4 % on a 1440 px desktop, counting the moss under the
animals too. The share is lower on the narrowest phones (42.3 % at 320 px).

**Each card** has three parts:

- **What it is**: two to four short sentences of real-world science. Where
  the moss jar's words would be wrong in another jar (standing water and the
  air), that jar has its own. The woodlouse's card names its species; the CAM
  succulent's card explains night-time CO₂ storage in one plain sentence.
  In the alpine jar, the springtail's card names its species and the cushion
  plant's says it is a flowering plant, not a moss. The lichen's card says in
  one plain sentence that a lichen is a fungus and an alga living together,
  and The cold's says why dew forms more easily in cold air.
- **Right now**: what this animal, or this part of the jar, is doing in the
  simulation. It is rebuilt from the state every second while the card is
  open. It covers the animal's state, oxygen and CO₂, humidity, how wet the
  soil is, the dew, and how long an animal has been under water.
  - A pill bug or woodlouse that drowns while its card is open switches to
    the drowned text.
  - An anoxic coma is described as reversible; only drowning is permanent.
- **In this model**: where the model simplifies, quoting a line of
  [Simplifications](#simplifications) word for word.

**Layout and closing.** A ring on the canvas marks what the card is about.

- On a phone the card is a bottom sheet no taller than 45 % of the screen.
- From 768 px wide it is a side panel, 320–400 px wide.
- Either way, the canvas keeps its size and slides just far enough for the
  ringed subject to stay in view.

A card closes with:

- its **×**, or <kbd>Esc</kbd>;
- a tap outside the jar;
- turning the guide off;
- a jar being reset, loaded or imported.

**The Guide index** lists every entry while the guide is on. It follows the top
buttons in the Tab order, appears when it takes focus, and opens the same
cards.

- Opening a card moves focus to its heading.
- Closing returns focus to the index item, or to **Guide** if the card was
  opened by a tap.
- A screen reader hears a card only when its state changes category (active →
  torpor, dry → under water), at most once every 10 s, never for a number
  ticking over.

The guide is a preference of the page. Whether it is on is never written to the
autosave, a slot or an exported file.

## Verification

`npm test` runs twenty suites (412 tests):

- **`classic-regression.test.ts`**: the classic jar against version 0.5.2,
  bit for bit. It runs a script of more than a simulated year (sealed and
  open, pours, a flood, syphons, every placement, steps from half a minute to
  a day) and compares every state, flux and ledger with the stored record.
  A seeded fauna run and the save at its end must match too.
- **`desert-regression.test.ts`**: the desert jar against version 0.6.1, bit
  for bit. A script of more than a simulated year (open and sealed, pours, a
  flood to the brim, syphons, every placement including a long spell of
  darkness, steps from half a minute to a day) must give the same state,
  fluxes and ledger at every checkpoint, and the same hash of every step,
  the succulent and its acid included.
- **`desert.test.ts`**
  - The desert jar starts as its type says, and its ledger agrees with totals
    re-derived independently, the succulent's pools and the acid included.
  - Over a simulated year, sealed and open, its C, H, O, CO₂ + O₂ and mass
    totals stay fixed to ≤ 1e-11, net of the boundary flux. In every minute
    of two days, Δ(CO₂ + acid + O₂) is under 1e-9 µmol, while the air alone
    is out of balance.
  - Pours, a flood, the cork in and out, and syphoning back to field capacity
    all conserve mass.
  - The sand drains fast: field capacity is under a third of the moss jar's,
    and below the moss's wilting point.
  - **CAM over three days** in dim, window and bright light: CO₂ falls by
    more than 200 ppm every night and rises by more than 200 ppm every day,
    while the moss jar does the opposite. The air's CO₂ and O₂ trade one for
    one over a whole day (within 5 ppm), but not overnight. The low comes
    before dawn and the high at dusk.
  - In drought the succulent lives on its leaf water: a month after its roots
    run dry, it is still above half vigour, taking in and fixing CO₂, and its
    store lasts more than a hundred days beyond the roots.
  - Open and undisturbed by a window, each of five days has a mean humidity
    within 15 points of the room air's 50 %, and never reaches Too humid.
  - Too humid shows within four hours of corking and never in the moss jar.
  - **The woodlouse**, on a damp surface by a window, spends 87 % of
    daylight in its burrow and the whole night out at real time. At 10 min/s,
    1 h/s and 1 day/s it stays within 10 points of both, and in dim and
    bright light it still shelters by day and is out at night.
  - On a dry surface it stays in at every speed, and if the surface dries at
    night it goes home. Faster than a day a second it stays in.
  - It walks out and home at 10 min/s and jumps from an hour a second. After
    a save and reload it jumps the same way, frame for frame.
  - The moss and alpine jars' animals take no notice of the jar's pace.
- **`alpine.test.ts`**
  - The alpine jar starts as its type says. Over a simulated year, sealed and
    open, its C, H, O and mass totals stay fixed to ≤ 1e-11, net of the
    boundary flux, and so they do through pours, a flood, the cork in and
    out, and syphoning back to field capacity.
  - The grit drains fast: field capacity is under half the moss jar's peat
    and above the desert jar's sand, and still wet enough for the cushion
    plant.
  - Its glass runs from 6 to 12 °C, and its soil, air and room air stay
    within that range, above freezing. The moss and desert jars keep 18 to
    22 °C exactly. Its air saturates with about half the moss jar's vapour.
  - Sealed by a window, its settled CO₂ cycle is about ±333 ppm a day against
    the moss jar's ±715 ppm. In dim, window and bright light its daily swing
    and its photosynthesis and respiration are each under 60 % of the moss
    jar's.
  - It keeps its daily rhythm from its first day, where the moss jar takes
    about a week to settle.
- **`save-jar-types.test.ts`**
  - Version-1 saves (file, slot and autosave) migrate to classic moss jars,
    which save again with exactly the same state. A jarType in a version-1
    file is replaced, and a damaged old file is still refused.
  - The jar type is a header field. A desert jar has its own pools, its own
    reaction totals, one woodlouse and no springtails.
  - An unknown jar type is refused with its own message, and a file whose
    contents do not match its jar type is refused, even if the other kind's
    fields are zero.
  - A desert jar is held to the desert jar's limits: the water its sand and
    gravel hold, its census, its leaf water and acid, and its burrow.
  - A file of the other kind loads as that kind, and an unknown kind leaves
    the running jar untouched.
  - A desert jar saved by 0.6.1 loads with no migration and saves again
    unchanged.
  - An alpine jar saves and loads as it was, and opens into a running jar of
    another type as an alpine jar. It is held to its own limits: the water
    its grit and gravel hold, its 36 springtails and no woodlice, their homes
    by its own split between surface, soil and glass, their health by its
    own oxygen bands, and no burrow.
  - A moss or desert jar called an alpine jar is refused, and the reverse.

- **`conservation.test.ts`**
  - Every reaction balances C, H, O and mass, and is equimolar in CO₂/O₂.
  - Totals re-derived from the public state with literal constants stay fixed
    to **≤ 1e-11 relative**:
    - over a simulated year in four light regimes;
    - over 30 days of one-minute steps;
    - with the light changing from step to step;
    - from 200 random jars and from near-empty pools.
  - Reported fluxes reconcile with every pool's change.
- **`unseal.test.ts`**
  - The Fick rates derive from D·A/(L·V).
  - Sealing exchanges nothing.
  - Unsealing vents CO₂ gradually over hours and brings O₂ to 20.95 %.
  - The soil dries a little every day, and passes wilting within a year.
  - The budget **closes across the open neck to ~1e-15** once the boundary
    flux is counted.
  - Strict conservation returns once re-sealed.
  - The budget closes with the cork toggled at random from 60 random jars.
- **`hydrology.test.ts`**
  - The strata hold exactly 50 mm at 71 % porosity and 25 mm at field capacity.
  - 50 mL lifts the table 1.12 cm in the clay balls.
  - The fill order is drainage, mesh, charcoal, soil, then the surface.
  - 177 mL saturates the stack, after which each centimetre of standing water
    takes 70.9 mL.
  - The table/free-water functions invert exactly, the soil saturates linearly,
    and soil aeration chokes off above 80 % saturation.
- **`flood.test.ts`**
  - A pour moves exactly 50 mL. Dry soil fills to field capacity before any
    table forms, and pouring stops at 6 cm.
  - Syphoning takes standing water first and never capillary water.
  - Displaced air leaves with its composition unchanged, and a syphon draws in
    room air.
  - The budget **closes to < 1e-14 across any sequence of pours and syphons**,
    and to < 1e-14 over a sealed day after a flood.
  - It also closes over random floods, syphons and seal toggles.
  - Saturated soil halves decomposition, and drowned litter stops it.
  - Submerged moss loses 85 % of its gas exchange, damping the daily CO₂ swing
    below 30 %. The swing recovers after syphoning.
- **`engine.test.ts`**: the steady state, daily cycles, light regimes, the dark
  jar's path to anoxia and recovery, moisture extremes and health hysteresis.
- **`fauna.test.ts`**
  - Agents stay in bounds and are reproducible from a seed.
  - Pill bugs are active at night, rest against walls, and roll and unroll on
    schedule. Health overrides hold.
  - Hops are 3–6 body lengths and come only near taps or crawling bugs, and
    they complete while paused.
  - A frame of agent updates costs well under 0.05 ms.
- **`fauna-flood.test.ts`**
  - Pill bugs evacuate a rising table over the moss mounds and cling above the
    water, never higher than their reach.
  - They are alive after 119 fauna minutes under water, drown at exactly 120,
    and stay drowned after it drains. A breath resets the clock, after a
    syphon or by climbing out, and survivors climb down.
  - Springtails raft with their height clamped to the water plane, including
    through hops, and gather into rafts clear of the glass.
  - Soil dwellers climb out of drowned pores and return when the pores drain.
- **`sparklines.test.ts`**: ring buffers never grow, sampling lands on exact
  boundaries for multi-year runs, the day draws as a smooth wave, auto-scaling
  excludes references, and the interpolation is monotone. Each jar draws only
  its own references: its plant's compensation point, and the oxygen level
  where its animals go still.
- **`save-roundtrip.test.ts`**: saving and loading changes nothing. Pools,
  ledger, every animal and the random generator come back bit for bit. A
  loaded jar then runs identically to the original through pours, syphons, the
  cork and taps. This holds for fresh, sealed, open, flooded, mid-drowning,
  drowned, mid-hop and anoxic jars, for a save taken between a syphon and
  the next step, and for a desert jar with its stored acid and its
  woodlouse.
- **`save-validator.test.ts`**
  - It refuses an unknown format, a newer or unknown schemaVersion, oversize
    text and files (without parsing or reading them), and invalid JSON.
  - It refuses a missing field at any of the 400-plus paths in a save, and a
    wrong type at any of them: numeric strings, NaN and `1e999`. It refuses
    unknown enum values.
  - It refuses negative pools and time, out-of-range timers and positions,
    and values that would need clamping.
  - It refuses headspace, water, census, drowning-clock, health and ledger
    mismatches.
  - Prototype keys at any depth are ignored and pollute nothing.
  - Names and file names are cleaned.
  - Migrations run before validation (a v0 → v1 stub as well as the real
    v1 → v2), and their output is still validated.
- **`save-storage.test.ts`**
  - The autosave reopens at launch.
  - A corrupt one is moved to the backup key, with a fresh jar and the notice
    raised once. With no room to move it, it is kept and autosave is held.
  - Writes are atomic.
  - The autosave timer runs every 30 s only while the jar changes.
  - Slots save, list, load, overwrite and delete.
  - A failed import or a damaged slot leaves the running jar byte-identical
    and playing.
  - A spy shows file, slot and autosave all read through the same validator.
- **`guide.test.ts`**
  - Every tappable thing has an entry with all three parts.
  - Each "What it is" has two to four sentences of at most 20 words. A number
    appears only where [the facts file](docs/FIELD_GUIDE_FACTS.md) rates the
    claim high.
  - The facts file lists every "What it is" sentence the guide says, and no
    other. Exactly the six corrected in 0.5.2 are marked checked against
    sources; every other row is pending review.
  - The old dew wording ("hold more water vapour") appears nowhere in the
    guide.
  - Each "In this model" quotes a line of [Simplifications](#simplifications).
  - "Right now" covers:
    - each animal state: active, torpor, anoxic coma, under water with its
      timer, and drowned;
    - a flooded jar and a dry one, a sealed jar and an open one.
  - No card for an active, torpid or comatose animal says "dead", "died",
    "death", "lethal", "killed" or "dying", across more than 500 jar states.
  - Taps:
    - every point in the jar hits something, and the priority order holds;
    - between animals the nearest wins, and a living one beats a drowned one;
    - a pill bug, living or drowned, opens within 8 px of its body and a
      springtail within 2 px, the same at every screen size;
    - a tap just past that but inside the animal's 44 × 44 px square opens
      what is there, such as the moss, and offers the animal under Also here.
  - A card follows its pill bug by id through drowning. It speaks only on a
    change of state, at most every 10 s.
  - The loupe and the guide take turns, and the jar slides clear of a card.
  - No save carries the guide. A jar saved by 0.4.0 loads and writes back
    unchanged.
  - The desert jar has its own cards, words and Guide index: one woodlouse,
    unnumbered, the succulent, the stone and burrow, sand and gravel, and
    Too humid. Each "Right now" follows the jar: the woodlouse in its burrow
    by day, out at night and in on dry sand; the succulent storing acid by
    night and using it by day; Too humid above 90 %.
  - Every desert card can be reached by a tap, the air bringing Too humid
    with it. The succulent opens on its leaves, the stone and burrow within
    4 px, and the woodlouse within 8 px, in its burrow or out.
  - The alpine jar has its own cards and words where another jar's would be
    wrong, and a Guide index that lists the springtails once, its own parts,
    and The cold with the air. Each "Right now" follows the jar: a springtail
    active in the cold, still below the jar's own 10 % oxygen and floating in
    a flood; the cushion plant making food slowly by day, none at night,
    wilting when dry and swapping little gas under water; the soil following
    its water and its cold, and The cold following the day.
  - Every alpine card can be reached by a tap, the air bringing The cold
    with it. The cushion plant opens on its dome, the lichen on its stone and
    4 px round it, and the alpine soil below.
- **`constants.test.ts`**, **`playback.test.ts`** and **`ui-helpers.test.ts`**:
  conversions, pacing and anti-strobe smoothing, and layout, loupe and HUD
  formatting, including the anoxic-coma wording.

`npm run test:e2e` drives the built single file in Chromium at phone
(390 × 844, touch) and desktop (1440 × 900) sizes:

- immersion with no overflow;
- the drawer sliding in and closing by outside tap, close button and
  <kbd>Esc</kbd>;
- the jar fitting between the floating controls at 320, 390 and 1280 px;
- tap-to-curl and tap-to-scatter, and pill bugs crawling at night;
- the loupe dragging over a pill bug without curling it, and closing with a
  pixel-identical canvas;
- sparklines in both windows;
- unsealing that vents CO₂ while the ledger still balances;
- pouring through to standing water and syphoning back to field capacity, with
  the ledger balanced and the springtails rafting;
- pill bugs climbing the glass, then drowning in a deluge deeper than their
  reach, with the engine's living count falling to 0;
- springtails springing off the water when tapped and landing back on it;
- the health card's anoxic-coma wording;
- **saves**:
  - export then import restoring the jar in the UI;
  - the three slots saving, loading and deleting with their confirmations,
    touch-sized, with no sideways overflow;
  - names shown as text, never markup;
  - the autosave surviving a reload, and written every 30 s on a fake clock;
  - a corrupt autosave giving the notice and a fresh jar;
  - invalid files getting friendly messages while the jar stays byte-identical
    and keeps running;
  - all of it offline from `file://`;
  - a shared `?at` page leaving the autosave alone;
- **the field guide**:
  - the Guide button beside the loupe, touch-sized. The two take turns in the
    same frame, shown by a tick as well as a colour.
  - Guide taps on a pill bug, a springtail, moss and standing water open the
    right cards without curling or scattering anything.
  - At least half of the moss in the default jar opens Moss; the test prints
    the share for each size.
  - A tap just off a springtail opens the moss, and one just above a pill bug
    opens a part of the jar. Each offers the animal as a chip that opens its
    card.
  - A tap in the headspace opens Air, and only a tap outside the jar closes it.
  - "Right now" refreshes at most once a second while the jar runs on, and
    nothing is announced when only the numbers change.
  - A card closes with ×, <kbd>Esc</kbd>, Guide off, a reset, a slot load,
    and an import of a 0.4.0 file.
  - The phone gets a bottom sheet of at most 45 % and the desktop a side
    panel. The canvas is never resized and the drawer never opens.
  - The Guide index works by keyboard, with focus returning to the item or the
    toggle.
  - A card follows its pill bug as it drowns, and is spoken at most every
    10 s.
  - axe finds no serious or critical issues with a card open or the index
    showing, in light and dark.
  - It works at 320 px wide and at 200 % zoom.
  - It works offline from `file://`, with no trace of the guide in the export,
    the autosave or a slot.
- **jar types**:
  - **New jar** opens the picker, which offers all three kinds with a name,
    a line and a drawing, each row at least 44 px tall, within the screen and
    passing axe at 390 px and on the desktop;
  - the whole picker works by keyboard, the arrow keys moving through all
    three kinds, <kbd>Esc</kbd> closing only the picker, with focus going
    back to **New jar**;
  - a jar with unsaved changes asks before it is replaced, while a fresh jar
    or one just saved to a slot does not, and **Go back** and **Cancel**
    change nothing;
  - a desert jar starts open in bright light, shows Too humid five hours
    after corking, and clears three hours after uncorking;
  - a desert file imported into a moss jar, and the reverse, arrives exactly
    as saved, while a file for an unknown kind of jar changes nothing;
  - an alpine jar starts sealed by a window, with a Cushion plant readout
    where the moss was. Its air stays between 6 and 12 °C through a day, and
    opening it notes the 9 °C, 70 % RH room air;
  - an alpine file opened in a moss jar brings back the alpine jar exactly
    as saved, and the picker starts a new one;
- at least 30 fps with the fauna moving, and again in a flood. At a month per
  second the desert and alpine jars must each reach 90 % of the moss jar's
  frame rate.

Measured in headless (software-rendered) Chromium, the app holds about 60 fps
at phone size, with or without a flood and with the loupe on. A full-screen 2×
desktop canvas runs at 51–53 fps, including a flooded, open jar at a month per
second. At a month per second the desert and alpine jars keep pace with the
moss jar. Over two test runs at a month per second, with two samples a run,
the phone held 60.1–60.6 fps for every jar. The desktop held 52.1–52.8 fps
for the moss jar, 52.3–52.8 for the desert jar and 51.8–52.6 for the alpine
jar.

## The scene

The jar is drawn at its true proportions: a 9.5 cm bore and a 28.2 cm cavity,
with strata of LECA, mesh, charcoal and soil. Every visual is read from the
state:

- soil darkens as it wets;
- free water darkens and cools every stratum it saturates. It shows blue
  between the clay balls and charcoal, and its table catches the light through
  the glass;
- standing water is a translucent body, bluer with depth. Its meniscus climbs
  the glass, and its surface is redrawn every frame with a faint shimmer and
  the ripples animals make;
- pill bugs grip the glass silhouette belly-first, are tinted when under water,
  and lie on their backs once drowned. Rafting springtails ride the surface
  line;
- litter thickness tracks detritus;
- the moss thins and browns with biomass and drought, and puts up spore
  capsules when it thrives;
- dew fogs, beads and runs;
- the room's light follows the time of day and the placement;
- unsealing lifts the cork, and wisps of moist air leave the neck.

The desert jar uses the same renderer, at the same frame budget, with its own
scene (`render/desertScene.ts`):

- pale gravel over sand over a thin, ruddy mineral soil, each darkening as
  it wets and showing the water table as the moss jar's strata do;
- a flat stone with the woodlouse's scrape under its left edge, and a few dry
  leaves;
- the succulent, a blue-green rosette whose leaves grow thinner and duller
  as its water store runs down;
- the woodlouse, drawn like the pill bugs, under the stone by day;
- warmer, drier light from a sunnier room.

The alpine jar does the same with its own scene (`render/alpineScene.ts`):

- grey gravel under grey grit, and a thin, dark organic layer on top, each
  darkening as it wets and showing the water table as the other jars' strata
  do;
- a stone crusted with grey-green, yellow and orange lichen, the coloured
  crusts dotted with dark fruiting bodies. The lichen is part of the stone's
  texture and never changes;
- a few dead leaves on the organic layer, as thick as its litter;
- the cushion plant, a low dome of tiny deep-green shoots that dulls to
  olive as it wilts;
- the springtails, a pale grey, a little darker than the moss jar's;
- finer dew on the colder glass, so the same water mists more of it, with a
  cooler sheen;
- cool, blue-white light from a cold, bright room, with a pale, rosy dawn.

Rendering is split in two:

- **The environment** (room, jar, substrate, moss, dew, light, labels) is
  repainted into an offscreen canvas only when the simulation changes. The
  repaint rate adapts to what the device can afford, between 4 and 15 per
  second.
- **Every frame** draws the fauna, the water surface and the loupe over a copy
  of the environment, restoring only the rectangles they covered last frame.
  A pour or syphon eases the drawn water level to its new height over about a
  third of a second.

The loupe re-draws the scene as vectors at up to 4.5×, so the magnified view
stays sharp. Above a day per second, lighting and dew are low-passed so
time-lapse does not strobe.

## Simplifications

These are deliberate, and candidates for later phases:

- Body masses are fixed: the animals eat exactly what they respire. An anoxic
  coma stops their metabolism but kills no one. A drowned pill bug stops
  respiring, but its body is not added to the detritus.
- Aerobic metabolism only: no fermentation or methanogenesis. Under water,
  decomposition simply stops rather than turning anaerobic. No CO₂ or O₂
  dissolves in the soil water or the standing water.
- The air space is re-measured only at a pour, a syphon or a seal toggle. Dew
  or evaporation can shift the standing water by a few millilitres in between
  without moving any air.
- Drowning, climbing and rafting run on the capped fauna clock, as all
  behaviour does. The pill bugs' grip on glass is a fixed height.
- Temperatures are prescribed by time of day; room air for venting is a
  constant 20 °C. (The alpine jar has its own, cooler cycle and room air:
  see below.)
- Moss holds a fixed 4:1 water:dry ratio rather than drying and rewetting.
- All four layers share one porosity, differing only in field capacity. The
  charcoal filters and absorbs nothing. (The desert jar's three layers each
  have their own porosity.)
- The soil never becomes water-repellent, however dry it gets: water stands on
  it only once every pore below is full.
- The cork seals perfectly: no gas or vapour crosses it while it is in.
- Water moves through the substrate instantly. The water table and the wet
  layers over it are worked out afresh from the total at every step, so the
  desert jar’s sand and the alpine jar’s grit drain fast only in that they
  hold little water against gravity.
- In the desert jar:
  - The woodlouse never dries out: it shelters by day or when the surface is
    dry, but loses no water. Its body mass is fixed, as the pill bugs’ are. A
    drowned woodlouse stops respiring, but its body is not added to the
    detritus.
  - The succulent makes its night-time acid without spending any of its
    sugar. In the mass balance its stored acid counts as CO₂.
  - The stone and its burrow are scenery: under the stone it is no cooler or
    damper than in the open. The stone takes up no room in the air space.
  - Every rate and threshold in it is a provisional assumption, listed under
    [Desert jar assumptions](#desert-jar-assumptions), not taken from a
    source.
- In the alpine jar:
  - The alpine jar never freezes: its air stays between 6 and 12 °C, and
    frost and snow are left out. Every process that depends on temperature
    (the Q10 rates, the saturation vapour pressure, and so the dew) follows
    this cooler cycle.
  - The alpine jar’s temperatures are prescribed by time of day too, and room
    air for venting is a constant 9 °C at 70 % humidity.
  - Gas is counted at 20 °C in every jar: the alpine jar’s colder air is not
    denser, so the same air space has as many moles of gas as the moss
    jar’s.
  - The cushion plant runs on the moss’s chemistry with its own provisional
    rates: it never flowers, sets seed or spreads. Like the moss, its fresh
    mass is a fixed 4:1 water:dry.
  - The lichen on the stone is scenery: it takes in no carbon dioxide and
    gives off no oxygen. The stone takes up no room in the air space.
  - The springtails behave as the moss jar’s do, with their own count (36)
    and their own provisional oxygen thresholds: they go still below 10 % O₂
    (waking above 11 %) and fall into a coma below 1.5 % (recovering above
    2.5 %).
  - Every rate, threshold and temperature in it is a provisional assumption,
    listed under [Alpine jar assumptions](#alpine-jar-assumptions), not taken
    from a source.

### Left out

These are not modelled at all, in the desert and alpine jars:

- **Rot and mould (desert jar).** Nothing rots or goes mouldy, however humid
  the jar gets: the too-humid status is only a warning. In a real corked
  desert jar, damp air could make the succulent rot.
- **Hot days and cold nights (desert jar).** Its temperatures are the moss
  jar’s: it has no hot days or cold nights of its own. The glass follows the
  room between 18 and 22 °C, as in the moss jar, however bright the light.
- **Freezing, frost and snow (alpine jar).** The alpine jar never falls below
  6 °C, so nothing in it freezes: no ice in the soil, no frost on the glass
  or the plant, and no snow. A real mountain night can freeze the soil and
  coat the plants with frost.
- **Lichen gas exchange (alpine jar).** The lichen on the stone takes up no
  carbon dioxide, gives off no oxygen and takes up no water. A real lichen
  makes food in the light and uses oxygen, as plants do, but very slowly.
