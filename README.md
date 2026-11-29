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

| Desktop: loupe and telemetry drawer | Phone, dark theme: loupe on a pill bug |
| --- | --- |
| ![The full-screen jar with labelled strata, a loupe magnifying a pill bug, and the telemetry drawer showing CO₂, O₂, humidity and dew sparklines](docs/desktop.png) | ![The full-screen jar on a phone with the loupe over the litter and the playback pill at the bottom](docs/phone.png) |

## Running it

```bash
npm install          # dev tooling only: TypeScript, Vite, Vitest, Playwright
npm run dev          # local dev server with hot reload
npm test             # 137 unit tests, including the conservation proofs
npm run build        # type-check, then build dist/
npm run test:e2e     # build, then 20 browser checks on phone and desktop
npm run check        # type-check + unit tests + build
```

The browser checks need Playwright's Chromium once: `npx playwright install chromium`.

`npm run build` produces a **single self-contained `dist/index.html`** (~87 kB),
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
| Roll a pill bug up | Tap it (with the loupe off) | |
| Scatter springtails | Tap near them (with the loupe off) | |
| Advance an hour, reset, unseal, light | In the drawer under **Jar** and **Light** | <kbd>→</kbd> advances an hour |

Optional URL parameters, handy for sharing a moment or for screenshots:

| Parameter | Effect |
| --- | --- |
| `?paused` | Open paused (also the default with `prefers-reduced-motion`). |
| `?speed=10m\|1h\|1d\|1w\|1mo` | Playback speed (simulated time per real second). |
| `?light=dark\|dim\|window\|bright` | Light placement. |
| `?at=<minutes>` | Fast-forward to an absolute simulation time (0 = day 1, 00:00). |
| `?open` | Start with the cork out. |
| `?drawer`, `?loupe` | Start with the drawer open or the loupe on. |
| `?debug` | Expose a read-only `window.__latimer` handle (used by the browser tests). |

## Project layout

```
src/
  simulation/constants.ts   Physical constants, gas conversions, room air, thresholds
  simulation/engine.ts      Headless numerical model (pure, DOM-free)
  render/jarCanvas.ts       Canvas scene: environment layer + per-frame fauna and loupe
  render/fauna.ts           Pill bug and springtail agents (pure, DOM-free)
  render/habitat.ts         Shared geometry of the living layer, in centimetres
  components/hud.ts         Floating controls, playback pill and telemetry drawer
  components/sparklines.ts  Ring buffers, sampled history and sparkline canvases
  playback.ts               Real-time pacing for the fixed-step engine
  main.ts                   Wires state → engine → fauna → renderer + HUD
  styles.css                Themed, mobile-first immersive layout
public/                     Manifest, icons, service worker
tests/                      Vitest suites (see "Verification")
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
```

## The model

### State vector

The public state is exactly the Phase 1 `TerrariumState`:

| Field | Unit | Baseline |
| --- | --- | --- |
| `simTimeMinutes` | min since day 1, 00:00 | 420 (07:00) |
| `dayNightPhase` | 0 = midnight, 0.5 = noon | derived from time |
| `co2Ppm` / `o2Ppm` | ppm of N_total | 1000 / 209 500 |
| `soilWaterMm` | mm over the substrate (capacity 50, wilting 8) | 32 |
| `relativeHumidity` | % | 97 |
| `condensedWaterMl` | mL of dew on the glass (0–1.2) | 0.3 |
| `mossBiomassGrams` | g fresh (20 % dry matter) | 3.0 |
| `detritusGrams` | g dry | 1.0 |
| `isopodCount` / `springtailCount` | fixed populations | 2 / 30 |
| `healthStatus` | `optimal` · `hypoxic_torpor` · `lethal_anoxia` | optimal |

Two boundary conditions sit beside it in `SimulationParams`: the light level,
and whether the jar is `sealed` (default `true`).

Internally each step converts the state into a **molar inventory** of seven
pools (µmol): CO₂, O₂, water vapour, soil water, dew, living moss (CH₂O plus its
tissue water) and detritus (CH₂O). All organic matter is modelled as
carbohydrate equivalents, CH₂O.

### Gas conversions

The 1.5 L headspace holds **N_total = 62 400 µmol** at 20 °C and 1 atm. The
ideal-gas law gives 62 357 µmol, within 0.07 %. Concentrations are ppm on that
fixed basis, so **1 ppm = 0.0624 µmol** and **1 µmol = 16.03 ppm**.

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

- **Photosynthesis** = P_max · canopy(B) · I/(I+100) · (C−60)/(C−60+500) · turgor(W).
  P_max = 53 µmol CO₂ g⁻¹ h⁻¹, and canopy(B) = 1.5·(1−e^(−B/1.5)) g self-shades
  the moss. C is CO₂ in ppm, and the moss fixes nothing below its **60 ppm
  compensation floor**.
- **Moss respiration** = 2.5 µmol g⁻¹ h⁻¹ · B, falling to 10 % when desiccated.
- **Senescence**: the moss turns over once a year, up to 3× faster in drought.
- **Decomposition**: 0.12825 % of the detritus per day, limited by drought and
  waterlogging.
- **Fauna respiration**: 0.2 µmol O₂ h⁻¹ per pill bug and 0.004 per springtail,
  fed by detritus. It drops to 30 % in torpor and stops in lethal anoxia.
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

### Health status

Fauna health is an O₂ diagnostic with hysteresis:

| Transition | O₂ |
| --- | --- |
| optimal → hypoxic torpor | below 12 % (recovers above 13 %) |
| → lethal anoxia | below 2 % (eases above 3 %) |

### Numerical scheme and why it conserves

Each 1-minute step uses operator splitting:

1. **Biology** runs explicitly, with forcing sampled at the step midpoint. A
   positivity-preserving **flux limiter** scales back any reaction that would
   drain a pool. Scaling keeps the stoichiometry intact.
2. **Venting** (when unsealed) relaxes CO₂ and O₂ exactly towards room air.
3. **Vapour exchange** is solved implicitly, then supersaturation and dew
   run-off are applied. All are paired transfers.
4. **Clock and health** advance.

A step of the engine costs about 0.7 µs in a bundled build.

### Calibrated behaviour

| Placement | Daily CO₂ (sealed) |
| --- | --- |
| Bright (1.8×) | mean ≈ 665 ppm |
| Window (1×) | **mean ≈ 1000 ppm**, swinging ≈ 625 → 1385 ppm each day |
| Dim (0.5×) | stressed but stable near 0.76 % |
| Dark (0×) | slow suffocation: torpor after ~68 days, lethal anoxia after ~190 |

In window light, moss, detritus and soil water hold steady to within 0.2 % for
years. Dew builds after dusk, peaks around 0.5 mL before dawn and clears by
mid-afternoon.

## Fauna

The animals are lightweight kinematic agents (`render/fauna.ts`): points with
bounds, a few behavioural rules and a seeded random generator, with no pairwise
collision beyond the two pill bugs turning back when they meet.

- **Fauna time.** Behaviour runs on the simulation clock, capped at one
  simulated minute per real second, so a pill bug still crawls at a legible
  pace during a month-per-second time-lapse.
- **Pill bugs** (*Armadillidium vulgare*, 2):
  - **Movement:** they crawl slowly (about 0.5 cm a minute) along the litter.
    They forage at dusk and in the dark and rest in bright daylight, preferring
    to rest against the glass (thigmotaxis).
  - **Touch:** a tapped bug rolls into a sphere at once, stays rolled for
    5–10 simulated minutes, then unrolls over about 90 seconds.
  - **Health:** torpor rolls them up and holds them still; lethal anoxia leaves
    them on their backs.
- **Springtails** (*Folsomia candida*, 30):
  - **Movement:** they wander over moss and litter, in the soil pores of the cut
    face, and up the glass.
  - **Furcula hops:** a hop carries a springtail 3–6 body lengths along a
    ballistic arc. It is triggered when a crawling pill bug comes close, when a
    tap lands near the cluster, or now and then on its own. Hops play out in
    real time, so a tap gets a reaction even while paused.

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
  O₂ (reference at the 12 % hypoxia threshold), relative humidity, and dew.
- **Scaling:** each Y-axis fits its own data with padding. A reference outside
  that range is named under the chart, not allowed to squash the trace.
- **Drawing:** curves use monotone cubic interpolation, which never overshoots
  between samples.
- **Reading values:** hover, drag or use the arrow keys on a chart to read any
  sample.

## Verification

`npm test` runs eight suites (137 tests):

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
- **`engine.test.ts`**: the steady state, daily cycles, light regimes, the dark
  jar's path to anoxia and recovery, moisture extremes and health hysteresis.
- **`fauna.test.ts`**
  - Agents stay in bounds and are reproducible from a seed.
  - Pill bugs are active at night, rest against walls, and roll and unroll on
    schedule. Health overrides hold.
  - Hops are 3–6 body lengths and come only near taps or crawling bugs, and
    they complete while paused.
  - A frame of agent updates costs well under 0.05 ms.
- **`sparklines.test.ts`**: ring buffers never grow, sampling lands on exact
  boundaries for multi-year runs, the day draws as a smooth wave, auto-scaling
  excludes references, and the interpolation is monotone.
- **`constants.test.ts`**, **`playback.test.ts`** and **`ui-helpers.test.ts`**:
  conversions, pacing and anti-strobe smoothing, and layout, loupe and HUD
  formatting.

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
- at least 30 fps with the fauna moving.

Measured in headless (software-rendered) Chromium, the app holds about 60 fps
at phone size and 47–52 fps on a full-screen 2× desktop canvas.

## The scene

The jar is drawn at its true proportions: a 9.5 cm bore and a 28.2 cm cavity,
with strata of LECA, mesh, charcoal and soil. Every visual is read from the
state:

- soil darkens as it wets, and free water collects in the drainage layer near
  saturation;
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
- **Every frame** draws the fauna and the loupe over a copy of the
  environment, restoring only the rectangles they covered last frame.

The loupe re-draws the scene as vectors at up to 4.5×, so the magnified view
stays sharp. Above a day per second, lighting and dew are low-passed so
time-lapse does not strobe.

## Simplifications

These are deliberate, and candidates for later phases:

- Fauna populations and body mass are fixed: they eat exactly what they
  respire, and "lethal" describes conditions rather than killing anyone.
- Aerobic metabolism only: no fermentation or methanogenesis, and no CO₂
  dissolved in soil water.
- Temperatures are prescribed by time of day; room air for venting is a
  constant 20 °C.
- Moss holds a fixed 4:1 water:dry ratio rather than drying and rewetting.
