# Field guide: facts and confidence

**Status: pending review.** Every real-world claim in the field guide
(`src/guide/entries.ts`) is listed here with how confident we are in it and the
kind of source a reviewer should check it against. Nothing has been checked
against a source yet: the confidence levels are the author's judgement, and the
claims are kept to general, well-established facts for that reason.

Rules the guide follows:

- "What it is" states only general facts, for a reader of about ten: no
  species-specific claims, statistics or invented numbers.
- A number (in figures or in words) appears in "What it is" only where the row
  below rates the claim **high**. A unit test enforces this, and checks that
  every "What it is" sentence appears in this file word for word.
- Anything rated low is left out of the guide rather than hedged (see the end
  of this file).
- "Right now" reports the simulation, not the real world; its few general
  statements are listed in their own table below. "In this model" quotes the
  README's Simplifications list; the real-world claims in its second sentences
  are listed too.

Confidence: **high** — textbook-level, uncontroversial; **medium** — true in
general but with exceptions, or worded loosely; **low** — uncertain (not used).

## What it is

### Pill bug

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| A pill bug is not an insect but a crustacean, from the same animal group as crabs and shrimps. | Pill bugs are terrestrial isopods: crustaceans in the class Malacostraca, as crabs and shrimps are. | high | Invertebrate zoology textbook; natural history museum guide to woodlice |
| When something touches or startles it, it rolls into a tight, armoured ball. | Pill bugs (the rolling woodlice) defend themselves by rolling into a ball (conglobation). | high | Invertebrate zoology textbook; university extension fact sheet on pill bugs and sow bugs |
| It needs damp places, because its body dries out quickly in dry air. | Terrestrial isopods lose water easily and depend on humid microhabitats. | high | Invertebrate physiology textbook; university extension fact sheet |
| It feeds on rotting leaves and other decaying plant matter, helping to break it down. | Pill bugs are detritivores that speed the breakdown of leaf litter. | high | Soil ecology textbook; university extension fact sheet |

### Springtail

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| Springtails are tiny six-legged animals, related to insects, that live in soil and leaf litter. | Springtails (Collembola) are small six-legged hexapods, closely related to insects, abundant in soil and litter. | high | Soil biology textbook; entomology reference on Collembola |
| Most have a forked spring, called a furcula, tucked under the body to fling them into the air. | Most springtails carry a forked jumping organ, the furcula, folded under the abdomen; some groups lack it. | high | Entomology reference on Collembola |
| Many eat fungi, such as moulds, and decaying plant matter. | Many springtails feed on fungi and decaying organic matter (diets vary between species). | high | Soil biology textbook |
| Their skin repels water so well that many kinds can float on a water surface. | Springtail cuticle is strongly water-repellent, and many species can rest on a water surface. | high | Peer-reviewed study of springtail cuticle; entomology reference |

### Moss

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| Moss is a small plant with no flowers or seeds. | Mosses are small non-flowering plants (bryophytes) that do not make seeds. | high | Botany textbook; botanic garden bryophyte guide |
| It spreads by spores, tiny specks as fine as dust that drift to new places. | Mosses reproduce by dust-fine spores carried by air (they also spread from fragments). | high | Botany textbook |
| Like other plants, it uses light to turn carbon dioxide gas and water into food, giving off oxygen. | Mosses photosynthesise, taking in CO₂ and water and releasing O₂. | high | Biology textbook |
| It has no true roots, so it soaks up water all over its leaves and stems. | Mosses have rhizoids, not true roots, and many take up water over their whole surface. | high | Botany textbook; bryology reference |

### Leaf litter

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| Leaf litter is the layer of fallen leaves and bits of old plants lying on the soil. | Definition of leaf litter. | high | Soil ecology textbook; forestry glossary |
| Decomposers, tiny living things such as moulds and bacteria, slowly break it down. | Fungi and bacteria decompose leaf litter. | high | Soil ecology textbook |
| As they feed, decomposers use oxygen and give off carbon dioxide gas. | Aerobic decomposition consumes O₂ and releases CO₂. | high | Soil ecology or biochemistry textbook |
| This returns nutrients, the substances plants need to grow, to the soil. | Decomposition releases plant nutrients back into the soil. | high | Soil ecology textbook |

### Standing water

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| This is water standing on top of the soil, because every pore below is already full. | In this sealed jar, water stands on the surface only once the substrate below is saturated. | high | Soil physics textbook (saturation and ponding) |
| Oxygen spreads through water about ten thousand times more slowly than through air. | The diffusion coefficient of O₂ is about 0.2 cm²/s in air and about 2 × 10⁻⁵ cm²/s in water: a ratio of roughly 10⁴. | high | Physical chemistry or soil physics textbook (diffusion coefficients) |
| So moss, leaves and soil life under water can run short of oxygen. | Flooding cuts the oxygen supply to submerged plants and soil organisms. | high | Soil ecology textbook; plant physiology textbook (flooding stress) |
| Water clings to clean glass, so its edge curves up the wall; this curve is called a meniscus. | Water wets clean glass, forming a concave meniscus. | high | Physics textbook (surface tension and wetting) |

### Soil

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| Potting soil like this is made mostly from plant fibres, and is full of tiny holes called pores. | Coir- and peat-based potting mixes are mostly organic fibre with a high pore space. | high | Horticulture extension publication on growing media |
| The pores hold both water and air, and the living things in soil need both. | Soil pore space holds water and air; soil organisms need both. | high | Soil science textbook |
| When water fills every pore, the soil is waterlogged, and oxygen reaches the life inside only very slowly. | Saturated soil has no air-filled pores, so oxygen arrives only by slow diffusion through water. | high | Soil science textbook (soil aeration) |

### Drainage layers

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| At the bottom, a layer of clay balls leaves big gaps where extra water can collect. | A layer of expanded clay balls has large gaps that hold excess water below the soil. | high | Horticulture extension publication; terrarium building guide (for the practice) |
| A sheet of mesh stops the soil from washing down between the balls. | A mesh separator keeps substrate from migrating into the drainage layer. | high | Terrarium building guide (for the practice) |
| Many builders also add a thin layer of charcoal, though people disagree about how much it helps. | Charcoal layers are common in terrarium builds; their benefit is disputed. | high | Terrarium building guides (practice); horticulture research or extension notes (the dispute) |
| Even with these layers, a sealed jar keeps every drop of water, so careful watering matters most. | A sealed jar has no outlet: drainage layers store water but cannot remove it. | high | Physics of closed systems; horticulture extension publication |

### Dew on the glass

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| Warm air can hold more water vapour, the invisible gas form of water, than cool air. | Saturation vapour pressure rises with temperature. | high | Physics or meteorology textbook |
| On cool glass, some of that vapour turns back into liquid drops: this is condensation. | Vapour condenses on surfaces below the air's dew point. | high | Physics or meteorology textbook |
| When drops grow heavy enough, they run down the glass, carrying water back to the soil. | Condensed drops coalesce and run down vertical surfaces. | high | Physics textbook; direct observation |
| In a sealed jar, water goes round and round like this, in a tiny water cycle. | Evaporation, condensation and run-off recycle water inside a closed terrarium. | high | Earth science textbook (water cycle); terrarium guide |

### Air

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| The space above the soil, called the headspace, is full of air: a mix of invisible gases. | Air is a mixture of gases; "headspace" names the gas space above the contents of a container. | high | Chemistry textbook; packaging or lab glossary |
| Fresh air is about one-fifth oxygen, the gas animals and plants use to get energy from food. | Dry air is about 21 % oxygen by volume; aerobic respiration uses oxygen to release energy from food. | high | Atmospheric science reference (composition of dry air); biology textbook |
| In a sealed jar, plants like the moss put back the oxygen that animals and rotting leaves use up. | Photosynthesis by plants replaces oxygen consumed by respiration and decomposition. | high | Biology textbook |

### Cork

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| Cork is the light, springy bark of the cork oak tree. | Cork is the outer bark of the cork oak, Quercus suber. | high | Botany or forestry reference |
| It is peeled off the living tree, and new bark grows back over several years. | Cork is harvested without felling the tree, and the bark regrows between harvests (typically about a decade). | high | Forestry or agricultural extension source on cork production |
| It is full of tiny air-filled cells, so it squashes to fit a jar’s neck tightly. | Cork tissue is made of small gas-filled cells, which make it compressible and resilient. | high | Materials science reference on cork |
| With the cork out, air and moisture can drift in and out of the jar. | An open neck lets gases and water vapour exchange with the room. | high | Physics textbook (diffusion) |

## In this model (real-world second sentences)

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| Many real mosses can dry out almost completely and recover when watered again. | Many mosses are desiccation tolerant. | high | Bryology reference; plant physiology textbook |
| Real flooded litter keeps rotting slowly without oxygen, giving off gases such as methane. | Anaerobic decomposition continues slowly and can produce methane. | high | Soil microbiology textbook; wetland ecology textbook |
| Real water holds a little of both gases, which fish and water plants rely on. | O₂ and CO₂ dissolve in water; aquatic life depends on dissolved gases. | high | Chemistry textbook; freshwater ecology textbook |
| Real corks let tiny amounts of gas creep through, very slowly. | Cork stoppers have a small but non-zero gas permeability. | high | Materials science or wine-closure research literature |
| In a real jar, its body would slowly rot and feed the soil. | Dead invertebrates are decomposed and their nutrients recycled. | high | Soil ecology textbook |

The other second sentences restate the model, not the world ("So the
springtails never grow or have young, and there are always 30", "So each has
the same share of empty space…", "So the glass cools and warms on the same
daily rhythm…", "In between, its size stays the same…", "So when soil here is
waterlogged, its decay simply stops…", "In other words, the pill bugs never
grow or have young").

## Right now (general statements)

"Right now" reports numbers and states from the simulation; these are the
general statements it makes about the real world along the way.

| Sentence | Claim | Confidence | Suggested source |
| --- | --- | --- | --- |
| …and pill bugs breathe air. | Terrestrial isopods breathe air (through gill-like and lung-like organs on the underside). | high | Invertebrate zoology textbook |
| Pill bugs hide from bright light and come out when it is dim. | Woodlice avoid light and are mostly active in darkness or dim light. | high | Animal behaviour textbook (classic woodlouse choice-chamber experiments) |
| …kept dry by its water-repelling skin. | See the springtail cuticle row above. | high | As above |
| Under water it swaps gases very slowly, so it makes much less food. | Submerged plants are limited by slow gas diffusion in water. | high | Plant physiology textbook (flooding stress) |
| …its decomposers have stopped: oxygen cannot reach them fast enough. | In this model decomposition stops under water; in reality it slows and turns anaerobic, which the card's "In this model" says. | medium | Soil microbiology textbook |
| Decomposers are slowly breaking it down, using oxygen and giving off carbon dioxide. | Aerobic decomposition. | high | Soil ecology textbook |
| …so vapour condenses on the glass / dries off it. | Condensation on surfaces colder than the air's dew point; evaporation from warmer ones. | high | Physics or meteorology textbook |

## Left out for lack of confidence

These were considered and left out because they are species-specific,
disputed, or would need a number we could not stand behind:

- **Species details.** Which species of pill bug and springtail the jar
  holds, and traits of particular species (for example, that some lab
  springtails are white and eyeless, or how a pill bug's breathing organs
  work). The guide speaks of pill bugs and springtails in general.
- **How long a real pill bug survives under water.** It depends on the
  species, the temperature and the oxygen in the water. The two hours the
  cards mention is the model's figure and is always called that.
- **Whether real pill bugs and springtails go still at a particular oxygen
  level.** The 12 % and 2 % thresholds are the model's; the cards present them
  as what the animals here need, not as measured biology.
- **Whether a drainage layer stops the soil above it from waterlogging.** A
  layer of coarse material under fine soil can make the soil hold more water,
  not less (a "perched water table"); the guide says only that the clay balls
  hold extra water and that careful watering matters most.
- **Whether charcoal keeps a terrarium "fresh" or "filters" it.** Disputed;
  the guide says only that people disagree.
- **How quickly gas passes through a real cork,** and how many years
  pass between cork harvests (the guide says "several years").
- **How many springtails live in a patch of soil.** Counts vary enormously
  between soils and studies.
- **That a pill bug has fourteen legs** (seven pairs). Well established, but
  left out to keep the card short; a reviewer may add it.
