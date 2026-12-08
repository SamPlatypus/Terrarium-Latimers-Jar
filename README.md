# Latimer’s Jar

A sealed-terrarium micro-ecosystem simulator that runs entirely offline. A 2.0 L
jar of moss, leaf litter, two pill bugs and thirty springtails is closed with a
cork; after that, only light crosses the glass. The simulation tracks every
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

| Desktop: loupe and telemetry drawer | Phone, dark theme: loupe on a pill bug |
| --- | --- |
| ![The full-screen jar with labelled strata, a loupe magnifying a pill bug, and the telemetry drawer showing CO₂, O₂, humidity and dew sparklines](docs/desktop.png) | ![The full-screen jar on a phone with the loupe over the litter and the playback pill at the bottom](docs/phone.png) |

| Desktop: a flood, the loupe on a springtail raft | Phone: a pill bug clinging to the glass above the water |
| --- | --- |
| ![The jar flooded 2.2 cm over the moss: the loupe shows a raft of springtails on the water surface beside the glass and a pill bug gripping the wall above it; the drawer's Water section reads +2.2 cm, 330 mL free, soil pores 100 % full](docs/flood-desktop.png) | ![The flooded jar on a phone: pill bugs on both walls just above the water line, the loupe on the left one, the moss under a layer of water, saturated soil and the Flooded chip in the playback pill](docs/flood-phone.png) |

## Running it

```bash
npm install          # dev tooling only: TypeScript, Vite, Vitest, Playwright
npm run dev          # local dev server with hot reload
npm test             # 295 unit tests, including the conservation proofs
npm run build        # type-check, then build dist/
npm run test:e2e     # build, then 80 browser checks on phone and desktop
npm run check        # type-check + unit tests + build
```

The browser checks need Playwright's Chromium once: `npx playwright install chromium`.

`npm run build` produces a **single self-contained `dist/index.html`** (~170 kB),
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
| Roll a pill bug up | Tap it (with the loupe and the guide off) | |
| Scatter springtails | Tap near them (with the loupe and the guide off), on land or on the water | |
| Pour or syphon 50 mL | **Pour 50 mL** and **Syphon 50 mL** in the drawer under **Water** | |
| Advance an hour, reset, unseal, light | In the drawer under **Jar** and **Light** | <kbd>→</kbd> advances an hour |
| Name, save, load, export, import | In the drawer under **Saves** (see [Saves](#saves)) | <kbd>Esc</kbd> answers “no” to a question in a slot |

Optional URL parameters, handy for sharing a moment or for screenshots. A page
opened with `?at`, `?open`, `?pour` or `?light` shows the jar it describes and
leaves the jar autosaved in the browser alone: it neither reopens it nor
overwrites it.

| Parameter | Effect |
| --- | --- |
| `?paused` | Open paused (also the default with `prefers-reduced-motion`). |
| `?speed=10m\|1h\|1d\|1w\|1mo` | Playback speed (simulated time per real second). |
| `?light=dark\|dim\|window\|bright` | Light placement. |
| `?at=<minutes>` | Fast-forward to an absolute simulation time (0 = day 1, 00:00). |
| `?open` | Start with the cork out. |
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
  render/jarCanvas.ts       Canvas scene: environment layer + per-frame fauna and loupe
  render/fauna.ts           Pill bug and springtail agents (pure, DOM-free)
  render/habitat.ts         Moss-cushion layout and the habitat the animals see, in centimetres
  components/hud.ts         Floating controls, playback pill and telemetry drawer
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
tests/fixtures/             A jar saved by version 0.4.0, which must keep loading unchanged
e2e/                        Playwright browser checks
```

The engine and the fauna have no DOM dependencies and can be imported anywhere:

```ts
import { createInitialState, step, stepDetailed, massLedger } from './src/simulation/engine';

let jar = createInitialState();                          // Day 1, 07:00, baseline pools
jar = step(jar);                                         // one 1-minute step
jar = step(jar, 30 * 1440, { lightLevel: 0 });           // 30 days in a dark closet
const { state, fluxes } = stepDetailed(jar, 360, { lightLevel: 1, sealed: false }); // 6 h uncorked
massLedger(state);                                       // C, H, O, CO₂+O₂ and mass totals
const flood = pourWater(state, 250);                     // 250 mL through the neck (fluxes.addedWater)
syphonWater(flood.state, 100);                           // draw 100 mL of free water back out
```

## The model

### State vector

The public state is the Phase 1 `TerrariumState` plus two Phase 3 fields
(marked ★):

| Field | Unit | Baseline |
| --- | --- | --- |
| `simTimeMinutes` | min since day 1, 00:00 | 420 (07:00) |
| `dayNightPhase` | 0 = midnight, 0.5 = noon | derived from time |
| `co2Ppm` / `o2Ppm` | ppm of the headspace air (N_total) | 1000 / 209 500 |
| `soilWaterMm` | mm over the substrate (saturated at 50, field capacity 25, wilting 8) | 32 |
| ★ `standingWaterMm` | mm of water standing on the saturated substrate (1 mm ≈ 7.09 mL) | 0 |
| `relativeHumidity` | % | 97 |
| `condensedWaterMl` | mL of dew on the glass (0–1.2) | 0.3 |
| `mossBiomassGrams` | g fresh (20 % dry matter) | 3.0 |
| `detritusGrams` | g dry | 1.0 |
| `isopodCount` / `springtailCount` | living pill bugs (fewer once any drown) / springtails | 2 / 30 |
| ★ `headspaceMl` | mL of air over the substrate and any standing water | 1500 |
| `healthStatus` | `optimal` · `hypoxic_torpor` · `lethal_anoxia` (shown as “Anoxic coma”) | optimal |

Two boundary conditions sit beside it in `SimulationParams`: the light level,
and whether the jar is `sealed` (default `true`).

Internally each step converts the state into a **molar inventory** of seven
pools (µmol): CO₂, O₂, water vapour, liquid water in the bed (the substrate's
pores plus anything standing on it), dew, living moss (CH₂O plus its tissue
water) and detritus (CH₂O). All organic matter is modelled as carbohydrate
equivalents, CH₂O.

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
scope.

Rates per minute, at 20 °C reference (Q₁₀ scaling on the substrate temperature):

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

Temperatures are a pure function of the time of day. The glass tracks the room
(18–22 °C), while the substrate lags two hours behind, so the glass is colder at
night (dew forms) and warmer by day (dew clears). The air holds at most its
Magnus–Tetens saturation; any excess condenses on the colder surface. Above
0.5 mL, drops run back to the soil, and the film never exceeds 1.2 mL.

Vapour exchange is solved **implicitly (backward Euler)**, because the air
equilibrates with the glass in about 15 s, far faster than the step.

### The unsealed jar

With the cork out, CO₂, O₂ and water vapour diffuse between the headspace and
room air (20 °C, 420 ppm CO₂, 209 500 ppm O₂, 50 % RH) by **Fick's first law**
through the open neck:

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
| Window (1×) | **mean ≈ 1000 ppm**, swinging ≈ 625 → 1385 ppm each day |
| Dim (0.5×) | stressed but stable near 0.76 % |
| Dark (0×) | slow suffocation: torpor after ~68 days, anoxic coma after ~190 |

In window light, moss, detritus and soil water hold steady to within 0.2 % for
years. Dew builds after dusk, peaks around 0.5 mL before dawn and clears by
mid-afternoon.

## Fauna

The animals are lightweight kinematic agents (`render/fauna.ts`): points with
bounds, a few behavioural rules and a seeded random generator. The only
interactions between agents are cheap: the two pill bugs turn back when they
meet, and rafting springtails gather along the water line.

- **Fauna time.** Behaviour runs on the simulation clock, capped at one
  simulated minute per real second, so a pill bug still crawls at a legible
  pace during a month-per-second time-lapse.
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
- **Springtails** (*Folsomia candida*, 30):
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

- **Metrics:** CO₂ (references at 400 ppm outdoor air and 60 ppm compensation),
  O₂ (reference at the 12 % hypoxia threshold), relative humidity, dew, and the
  **water table** (cm above or below the soil surface, with a reference at the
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

Loading a slot or importing a file pauses the jar. Every button in **Saves**
is at least 44 × 44 px.

### The format

```json
{
  "format": "latimers-jar",
  "schemaVersion": 1,
  "appVersion": "0.5.2",
  "createdAt": "2026-12-06T10:42:00.000Z",
  "name": "Kitchen jar",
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
  `src/save/schema.ts`. A version 2 would add `MIGRATIONS[1]`. Migrations run
  in order, oldest first, before validation, so the validator only ever sees
  the current schema.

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
- **`healthMemory`.** Inside the 2–3 % and 12–13 % O₂ bands, health depends
  on history (hysteresis), so O₂ alone cannot give it back. The memory is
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
5. **Copy.** Known fields are copied one by one into freshly built objects;
   the parsed object is never spread or assigned, and only own properties are
   read. Numbers must be finite numbers: not numeric strings like `"12.5"`,
   not NaN, not `1e999`. Placement, cork, health and every animal state must
   be known values. Lists must have their exact length, and every field must
   be present.
6. **Ranges.** Every value must be one the engine can produce: no negative
   pools or time, humidity ≤ 100 %, positions inside the jar, timers and
   drowning clocks within their limits. **Nothing is ever clamped**, because
   nudging one value would break conservation; the file is refused instead.
7. **Cross-checks.**
   - The engine's own state invariants hold.
   - The water table and pore saturation match the water (to 1e-9).
   - The headspace matches the jar less the substrate less the standing
     water, to ±15 mL. Sealed jars stay within 2.5 mL over ten simulated
     years. An open jar may trail the geometry but never exceed it.
   - The census holds exactly 2 pill bugs and 30 springtails, living plus
     drowned, in order. Each springtail's home and wall side are fixed by its
     place in the list.
   - A living pill bug's drowning clock is under 120 minutes. A drowned one's
     timer and curl are 0, and its clock stopped at the limit.
   - The health memory is never healthier than O₂ allows.
   - The ledger agrees with the pools. The C, H, O, CO₂ + O₂ and mass totals,
     net of the boundary flux, must be within 1e-9 relative, plus 1e-10 per
     simulated year: the engine's rounding drifts by about 4e-12 a year. The
     liquid water booked through the neck must equal what was poured less
     what was syphoned.

A refused save changes nothing. People see one short sentence (“This jar file
looks damaged and couldn’t be opened.”, “This file is too big to be a jar
file.”, “This file isn’t a Latimer’s Jar save.”, “This jar was made by a
newer version of the app. Update the app to open it.”). The technical detail
goes to the console only.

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
> pending review. Every factual claim in the guide is listed in
> [docs/FIELD_GUIDE_FACTS.md](docs/FIELD_GUIDE_FACTS.md) with a confidence
> level, the kind of source to check it against and whether it has been
> checked, along with the facts left out for lack of confidence.

Press **Guide** (beside **Loupe**) or <kbd>G</kbd>, then tap anything in the
jar. The guide and the loupe take turns: turning one on turns the other off,
and a tick on the button shows which is on. A guide tap opens a card and never
pokes the animals. The jar keeps running behind the card.

**What a tap opens.** You can tap:

- either pill bug, drowned ones included;
- any springtail;
- the moss, the leaf litter and standing water (when there is any);
- the soil and the drainage layers;
- dew on the glass, the air and the cork.

Every tap inside the jar opens something, with the air as the fallback. An
animal opens only on its drawn body or just beside it:

- a pill bug, living or drowned, within 8 px of its body (about 42 × 24 px on
  a 390 px phone);
- a springtail within 2 px of its body (about 10 px across).

These are CSS pixels, so the reach is the same on every screen; only the
bodies grow with the jar. When several things are under the finger, the card
goes to the first of these:

1. a living animal (the nearest centre wins);
2. a drowned one;
3. standing water;
4. moss;
5. leaf litter;
6. dew on the glass;
7. the cork;
8. the soil or drainage layers;
9. the air.

The others show as **Also here** chips. A tap that just misses an animal,
inside the 44 × 44 px square centred on it, opens what is there instead. The
animal is then offered as the first chip, or the first two, in the order
above, when a pill bug and a springtail are both that close.

Thirty springtails and two pill bugs live in and under the moss. Even so, most
of the moss opens **Moss**. In the default jar that is 50.9 % of its drawn area
on a 390 px phone and 52.4 % on a 1440 px desktop, counting the moss under the
animals too. The share is lower on the narrowest phones (42.3 % at 320 px).

**Each card** has three parts:

- **What it is**: two to four short sentences of real-world science.
- **Right now**: what this animal, or this part of the jar, is doing in the
  simulation. It is rebuilt from the state every second while the card is
  open. It covers the animal's state, oxygen and CO₂, humidity, how wet the
  soil is, the dew, and how long an animal has been under water.
  - A pill bug that drowns while its card is open switches to the drowned text.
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

`npm test` runs fifteen suites (295 tests):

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
  excludes references, and the interpolation is monotone.
- **`save-roundtrip.test.ts`**: saving and loading changes nothing. Pools,
  ledger, every animal and the random generator come back bit for bit. A
  loaded jar then runs identically to the original through pours, syphons, the
  cork and taps. This holds for fresh, sealed, open, flooded, mid-drowning,
  drowned, mid-hop and anoxic jars, and for a save taken between a syphon and
  the next step.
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
  - Migrations run before validation (a v0 → v1 stub), and their output is
    still validated.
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
- at least 30 fps with the fauna moving, and again in a flood.

Measured in headless (software-rendered) Chromium, the app holds about 60 fps
at phone size, with or without a flood and with the loupe on. A full-screen 2×
desktop canvas runs at 51–53 fps, including a flooded, open jar at a month per
second.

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
  constant 20 °C.
- Moss holds a fixed 4:1 water:dry ratio rather than drying and rewetting.
- All four layers share one porosity, differing only in field capacity. The
  charcoal filters and absorbs nothing.
- The soil never becomes water-repellent, however dry it gets: water stands on
  it only once every pore below is full.
- The cork seals perfectly: no gas or vapour crosses it while it is in.
