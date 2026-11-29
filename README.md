# Latimer’s Jar

A sealed-terrarium micro-ecosystem simulator that runs entirely offline. A 2.0 L
jar of moss, leaf litter, two isopods and thirty springtails is closed with a
cork; after that, only light crosses the glass. The simulation tracks every
micromole of carbon, oxygen and water as it cycles through air, soil, dew and
biomass.

**Phase 1** delivers the verified, mass-conserving numerical engine and a static
cutaway scene. The fauna rest in fixed positions; there is no pathfinding, agent
movement or history charts yet.

| Desktop | Phone (dark theme) |
| --- | --- |
| ![Desktop: cutaway jar with labelled strata, a loupe on the litter surface and the readout panel](docs/desktop.png) | ![Phone: the jar beside a column of readouts](docs/phone.png) |

## Running it

```bash
npm install        # dev tooling only: TypeScript, Vite, Vitest
npm run dev        # local dev server with hot reload
npm test           # 95 tests, including the conservation proofs
npm run build      # type-check, then build dist/
npm run check      # type-check + tests + build
```

`npm run build` produces a **single self-contained `dist/index.html`** (~55 kB),
with all script and styles inlined and no fonts, CDNs or network calls. It works:

- **from disk**: open `dist/index.html` straight from a file manager (`file://`);
- **from any static host**: `dist/` also carries a web manifest, icons and a
  service worker, so on HTTPS it installs to a home screen and keeps working
  with the network off.

Optional URL parameters, handy for sharing a moment or for screenshots:

| Parameter | Effect |
| --- | --- |
| `?paused` | Open paused (also the default with `prefers-reduced-motion`). |
| `?speed=10m\|1h\|1d\|1w\|1mo` | Playback speed (simulated time per real second). |
| `?light=dark\|dim\|window\|bright` | Light placement. |
| `?at=<minutes>` | Fast-forward to an absolute simulation time (0 = day 1, 00:00). |

Keyboard: <kbd>Space</kbd> plays/pauses, <kbd>→</kbd> advances one simulated hour.

## Project layout

```
src/
  simulation/constants.ts   Physical constants, gas conversions, biological thresholds
  simulation/engine.ts      Headless numerical model (pure, DOM-free)
  render/jarCanvas.ts       Canvas cutaway: jar, strata, dew, light, resting fauna
  components/hud.ts         Status panel and playback controls (plain DOM)
  playback.ts               Real-time pacing for the fixed-step engine
  main.ts                   Wires state → engine → renderer + HUD
  styles.css                Themed, mobile-first layout
public/                     Manifest, icons, service worker
tests/                      Vitest suites (see “Verification”)
```

The engine has no DOM dependencies and can be imported anywhere:

```ts
import { createInitialState, step, massLedger } from './src/simulation/engine';

let jar = createInitialState();             // Day 1, 07:00, baseline pools
jar = step(jar);                            // one 1-minute step
jar = step(jar, 30 * 1440, { lightLevel: 0 }); // 30 days in a dark closet
massLedger(jar);                            // C, H, O, CO₂+O₂ and mass totals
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
| `isopodCount` / `springtailCount` | fixed in Phase 1 | 2 / 30 |
| `healthStatus` | `optimal` · `hypoxic_torpor` · `lethal_anoxia` | optimal |

Internally each step converts the state into a **molar inventory** of seven
pools (µmol): CO₂, O₂, water vapour, soil water, dew, living moss (CH₂O plus its
tissue water) and detritus (CH₂O). All organic matter is modelled as
carbohydrate equivalents, CH₂O.

### Gas conversions

The 1.5 L headspace holds **N_total = 62 400 µmol** at 20 °C and 1 atm. The
ideal-gas law gives 62 357 µmol, within 0.07 %. Concentrations are ppm on that
fixed basis, so **1 ppm = 0.0624 µmol** and **1 µmol = 16.03 ppm**: 1000 ppm CO₂
is 62.4 µmol and 20.95 % O₂ is about 13 070 µmol.

### Reactions

Every biological process is an element-balanced reaction with fixed
stoichiometry (`STOICHIOMETRY` in `engine.ts`). Living moss carries
r ≈ 6.67 µmol of tissue water per µmol of CH₂O, which gives the 5:1 fresh:dry
ratio, so growth draws that water from the soil and dieback returns it.

| Reaction | Stoichiometry |
| --- | --- |
| Photosynthesis | CO₂ + (1+r) H₂O(soil) → CH₂O(moss) + O₂ |
| Moss respiration | CH₂O(moss) + O₂ → CO₂ + (1+r) H₂O(soil) |
| Senescence | CH₂O(moss) → CH₂O(detritus) + r H₂O(soil) |
| Decomposition (microbes) | CH₂O(detritus) + O₂ → CO₂ + H₂O(soil) |
| Fauna respiration | CH₂O(detritus) + O₂ → CO₂ + H₂O(soil) |

Each reaction is equimolar in CO₂ and O₂, so **ΔCO₂ ≡ −ΔO₂** and CO₂ + O₂ is an
invariant. Anaerobic pathways, which would break this, are deliberately out of
scope.

Rates per minute, at 20 °C reference (Q₁₀ scaling on the substrate temperature):

- **Photosynthesis** = P_max · canopy(B) · I/(I+100) · (C−45)/(C−45+500) · turgor(W).
  P_max = 52 µmol CO₂ g⁻¹ h⁻¹. canopy(B) = 1.5·(1−e^(−B/1.5)) g self-shades
  the moss. C is CO₂ in ppm and 45 ppm is the photocompensation point.
- **Moss respiration** = 2.5 µmol g⁻¹ h⁻¹ · B, falling to 10 % when desiccated
  (dormancy).
- **Senescence**: the moss turns over once a year, up to 3× faster in drought.
- **Decomposition**: 0.12825 % of the detritus per day, limited by drought and
  by waterlogging.
- **Fauna**: 0.2 µmol O₂ h⁻¹ per isopod and 0.004 per springtail, fed by
  detritus. Torpor drops this to 30 %; lethal anoxia stops it.
- Every aerobic rate carries a Michaelis–Menten O₂ term, normalised to 1 in the
  baseline atmosphere, so respiration slows as O₂ runs out.

### Water cycle and dew

Temperatures are a pure function of the time of day. The glass tracks the room
(18–22 °C), while the substrate's thermal mass damps the swing and lags it by
two hours. So the glass is **colder than the moss at night** (dew forms) and
**warmer by day** (dew clears). The air holds at most its saturation amount,
from the Magnus–Tetens equation (about 1436 µmol, or 25.9 mg, at 20 °C).
Supersaturation condenses onto the colder surface. Above 0.5 mL, drops bead and
run back into the soil, and the film never exceeds 1.2 mL.

The air equilibrates with the glass in about 15 s, much faster than the step, so
vapour exchange is solved **implicitly (backward Euler)**. It is unconditionally
stable and can't overshoot. A surface that would give up more water than it
holds (an empty dew film, say) is clamped by an active-set pass.

### Health status

Fauna health is an O₂ diagnostic with hysteresis, so it does not flicker near a
threshold:

| Transition | O₂ |
| --- | --- |
| optimal → hypoxic torpor | below 12 % (recovers above 13 %) |
| → lethal anoxia | below 2 % (eases above 3 %) |

Populations are fixed in Phase 1, so mortality is not modelled: “lethal”
describes the conditions.

### Numerical scheme and why it conserves

Each 1-minute step uses operator splitting:

1. **Biology (explicit, forcing sampled at the step midpoint).** Reaction
   extents = rate × dt. A positivity-preserving **flux limiter** scales back
   every reaction drawing on a pool that would go negative. Scaling a reaction
   keeps its stoichiometry, so limiting can't break conservation.
2. **Vapour exchange (implicit)**, then supersaturation, then dew run-off.
   These are all transfers that subtract from one pool exactly what they add to
   another.
3. **Clock and health** advance.

Longer requests (`step(state, 1440)`) are split into 1-minute sub-steps with a
single state↔inventory conversion, about 0.7 µs per step in a bundled build.

### Calibrated behaviour

With window light (150 µmol photons m⁻² s⁻¹ at noon) the jar settles in a few
days into a periodic steady state, and stays there for years:

- CO₂ swings **≈ 650 → 1410 ppm** each day (moss draws it down by day,
  respiration rebuilds it overnight), averaging about 1030 ppm;
- dew builds after dusk, peaks around 0.5 mL before dawn (some drops run) and
  clears by mid-afternoon; RH sits at 100 % while dew is present and around
  97 % otherwise;
- moss, detritus and soil water hold steady to within 0.2 %.

Light is the only control, under **Placement**:

| Placement | Outcome |
| --- | --- |
| Bright (1.8×) | CO₂ drawn down to about 670 ppm |
| Window (1×) | balanced at about 1030 ppm |
| Dim (0.5×) | stressed but stable near 1 % CO₂ |
| Dark (0×) | slow suffocation: torpor after about 68 days, lethal anoxia after about 190 |

## Verification

`npm test` runs five suites (95 tests):

- **`conservation.test.ts`**
  - Every reaction balances C, H, O and mass, and is equimolar in CO₂/O₂.
  - Totals re-derived from the public state with literal physical constants
    (independent of the engine's own tables) stay fixed to **≤ 1e-11 relative**:
    - over a simulated year in bright, window, dim and dark light;
    - over 30 days of one-minute steps (a state round-trip every step);
    - with the light changing from step to step;
    - from **200 random jars** and from empty or near-empty pools.
  - CO₂ + O₂ is checked at every step.
  - The fluxes the engine reports reconcile with every pool's change.
- **`engine.test.ts`**
  - Baseline values; purity and determinism; agreement between one long step
    and many short ones, and convergence as dt shrinks.
  - The balanced jar's steady state and its daily dew and CO₂ cycles.
  - Light regimes; the dark jar's path to torpor then anoxia; recovery when
    light returns.
  - Drought and waterlogging; health hysteresis.
- **`constants.test.ts`**: unit conversions, the ideal-gas cross-check, jar
  geometry (the 50 mm capacity is a plausible ~71 % pore volume), threshold
  ordering.
- **`playback.test.ts`** and **`ui-helpers.test.ts`**: pacing, anti-strobe
  smoothing, layout and HUD formatting.

The HUD shows the same check live: **Conserved totals** lists carbon, water in
all forms and CO₂ + O₂, each with its relative drift since sealing (typically
10⁻¹⁵ to 10⁻¹³).

## The scene

The cutaway is drawn at the jar's true proportions: a 9.5 cm bore and a 28.2 cm
cavity, with strata of 2.2 cm clay balls (LECA), mesh, 0.6 cm charcoal and
4.15 cm of soil. Every visual is read from the state:

- soil darkens as it wets, and free water collects in the drainage layer near
  saturation;
- litter thickness tracks detritus;
- the moss thins and browns with biomass and drought, and puts up spore
  capsules when it thrives;
- dew fogs, beads and runs;
- the room's light follows the time of day and placement.

A **loupe** magnifies the litter surface so the resting fauna stay visible on a
phone. Isopods roll into balls in torpor and lie on their backs in lethal
anoxia. Above a day per second, lighting and dew are low-passed so time-lapse
does not strobe.

## Phase 1 simplifications

These are deliberate, and candidates for later phases:

- Fauna populations, positions and body mass are fixed: they eat exactly what
  they respire.
- Aerobic metabolism only: no fermentation or methanogenesis, and no CO₂
  dissolved in soil water.
- Temperatures are prescribed by time of day rather than simulated.
- Moss holds a fixed 4:1 water:dry ratio rather than drying and rewetting.
