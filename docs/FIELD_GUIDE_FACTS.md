# Field guide: facts and confidence

**Status: pending review, apart from six sentences checked against sources.**
Every real-world claim in the field guide (`src/guide/entries.ts`) is listed
here with how confident we are in it and the kind of source a reviewer should
check it against. Six "What it is" sentences were checked against sources and
corrected in version 0.5.2; their rows say **checked against sources** in the
Review column. Every other row is still **pending review**: its confidence
level is the author's judgement, and the claims are kept to general,
well-established facts for that reason.

Rules the guide follows:

- "What it is" states only general facts, for a reader of about ten: no
  species-specific claims, statistics or invented numbers. The two exceptions
  are the desert jar's woodlouse (added in 0.6.0), whose species is named,
  Armadillo officinalis, and the alpine jar's springtail (added in 0.7.0),
  Folsomia quadrioculata. Their rows stay **pending review**, as do all the
  desert and alpine jars' rows.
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

Review: **checked against sources** — the claim was checked against the kind of
source named, and the sentence corrected to match; **pending review** — not
checked yet.

## What it is

### Pill bug

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| A pill bug is not an insect but a crustacean, from the same animal group as crabs and shrimps. | Pill bugs are terrestrial isopods: crustaceans in the class Malacostraca, as crabs and shrimps are. | high | Invertebrate zoology textbook; natural history museum guide to woodlice | pending review |
| It has fourteen legs, and when startled it rolls into a tight, armoured ball. | Woodlice have seven pairs of walking legs; pill bugs roll into a ball. | high | Invertebrate zoology reference on woodlice | checked against sources |
| It breathes through lung-like patches under its back end, which work only while damp, so it needs damp places. | Terrestrial isopods breathe through pleopodal lungs (respiratory pleopods) on the underside of the abdomen, which need moisture; they lose water easily. | high | Invertebrate zoology reference; review of woodlouse respiratory physiology | checked against sources |
| It feeds on rotting leaves and other decaying plant matter, helping to break it down. | Pill bugs are detritivores that speed the breakdown of leaf litter. | high | Soil ecology textbook; university extension fact sheet | pending review |

### Springtail

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Springtails are tiny six-legged animals, related to insects, that live in soil and leaf litter. | Springtails (Collembola) are small six-legged hexapods, closely related to insects, abundant in soil and litter. | high | Soil biology textbook; entomology reference on Collembola | pending review |
| Most have a forked spring, called a furcula, tucked under the body to fling them into the air. | Most springtails carry a forked jumping organ, the furcula, folded under the abdomen; some groups lack it. | high | Entomology reference on Collembola | pending review |
| Many eat fungi, such as moulds, and decaying plant matter. | Many springtails feed on fungi and decaying organic matter (diets vary between species). | high | Soil biology textbook | pending review |
| Their skin repels water so well that many kinds can float on a water surface. | Springtail cuticle is strongly water-repellent, and many species can rest on a water surface. | high | Peer-reviewed study of springtail cuticle; entomology reference | pending review |

### Moss

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Moss is a small plant with no flowers or seeds. | Mosses are small non-flowering plants (bryophytes) that do not make seeds. | high | Botany textbook; botanic garden bryophyte guide | pending review |
| It spreads by spores, tiny specks as fine as dust that drift to new places. | Mosses reproduce by dust-fine spores carried by air (they also spread from fragments). | high | Botany textbook | pending review |
| Like other plants, it uses light to turn carbon dioxide gas and water into food, giving off oxygen. | Mosses photosynthesise, taking in CO₂ and water and releasing O₂. | high | Biology textbook | pending review |
| It has no true roots, so most kinds soak up water all over their leaves and stems. | Mosses have rhizoids, not true roots, and most kinds take up water over their whole surface. (Not all: some mosses also conduct water inside their stems.) | high | Botany textbook; bryology reference | checked against sources |

### Leaf litter

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Leaf litter is the layer of fallen leaves and bits of old plants lying on the soil. | Definition of leaf litter. | high | Soil ecology textbook; forestry glossary | pending review |
| Decomposers, tiny living things such as moulds and bacteria, slowly break it down. | Fungi and bacteria decompose leaf litter. | high | Soil ecology textbook | pending review |
| As they feed, decomposers use oxygen and give off carbon dioxide gas. | Aerobic decomposition consumes O₂ and releases CO₂. | high | Soil ecology or biochemistry textbook | pending review |
| This returns nutrients, the substances plants need to grow, to the soil. | Decomposition releases plant nutrients back into the soil. | high | Soil ecology textbook | pending review |

### Standing water

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| This water sits on top because every pore below is full, or because dry peat repels water. | Water ponds on a saturated substrate, and dried peat-based mixes are water-repellent and can make water pool. | high | Horticulture extension guidance on hydrophobic potting mix | checked against sources |
| Oxygen spreads through water about ten thousand times more slowly than through air. | The diffusion coefficient of O₂ is about 0.2 cm²/s in air and about 2 × 10⁻⁵ cm²/s in water: a ratio of roughly 10⁴. | high | Physical chemistry or soil physics textbook (diffusion coefficients) | pending review |
| So moss, leaves and soil life under water can run short of oxygen. | Flooding cuts the oxygen supply to submerged plants and soil organisms. | high | Soil ecology textbook; plant physiology textbook (flooding stress) | pending review |
| Water clings to clean glass, so its edge curves up the wall; this curve is called a meniscus. | Water wets clean glass, forming a concave meniscus. | high | Physics textbook (surface tension and wetting) | pending review |

### Soil

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Potting soil like this is made mostly from plant fibres, and is full of tiny holes called pores. | Coir- and peat-based potting mixes are mostly organic fibre with a high pore space. | high | Horticulture extension publication on growing media | pending review |
| The pores hold both water and air, and the living things in soil need both. | Soil pore space holds water and air; soil organisms need both. | high | Soil science textbook | pending review |
| When water fills every pore, the soil is waterlogged, and oxygen reaches the life inside only very slowly. | Saturated soil has no air-filled pores, so oxygen arrives only by slow diffusion through water. | high | Soil science textbook (soil aeration) | pending review |

### Drainage layers

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| At the bottom, a layer of clay balls leaves big gaps where extra water can collect. | A layer of expanded clay balls has large gaps that hold excess water below the soil. | high | Horticulture extension publication; terrarium building guide (for the practice) | pending review |
| A sheet of mesh stops the soil from washing down between the balls. | A mesh separator keeps substrate from migrating into the drainage layer. | high | Terrarium building guide (for the practice) | pending review |
| Many builders also add a thin layer of charcoal, though people disagree about how much it helps. | Charcoal layers are common in terrarium builds; their benefit is disputed. | high | Terrarium building guides (practice); horticulture research or extension notes (the dispute) | pending review |
| Even with these layers, a sealed jar keeps every drop of water, so careful watering matters most. | A sealed jar has no outlet: drainage layers store water but cannot remove it. | high | Physics of closed systems; horticulture extension publication | pending review |

### Dew on the glass

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| The warmer it is, the more water can stay as vapour: water as an invisible gas. | Saturation vapour pressure depends on temperature; air does not "hold" vapour (a common myth). | high | Meteorology textbook; atmospheric science tutorial on water vapour myths | checked against sources |
| On cool glass, some of that vapour turns back into liquid drops: this is condensation. | Vapour condenses on surfaces below the air's dew point. | high | Physics or meteorology textbook | pending review |
| When drops grow heavy enough, they run down the glass, carrying water back to the soil. | Condensed drops coalesce and run down vertical surfaces. | high | Physics textbook; direct observation | pending review |
| In a sealed jar, water goes round and round like this, in a tiny water cycle. | Evaporation, condensation and run-off recycle water inside a closed terrarium. | high | Earth science textbook (water cycle); terrarium guide | pending review |

### Air

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| The space above the soil, called the headspace, is full of air: a mix of invisible gases. | Air is a mixture of gases; "headspace" names the gas space above the contents of a container. | high | Chemistry textbook; packaging or lab glossary | pending review |
| Fresh air is about one-fifth oxygen, the gas animals and plants use to get energy from food. | Dry air is about 21 % oxygen by volume; aerobic respiration uses oxygen to release energy from food. | high | Atmospheric science reference (composition of dry air); biology textbook | pending review |
| In a sealed jar, plants like the moss put back the oxygen that animals and rotting leaves use up. | Photosynthesis by plants replaces oxygen consumed by respiration and decomposition. | high | Biology textbook | pending review |

### Cork

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Cork is the light, springy bark of the cork oak tree. | Cork is the outer bark of the cork oak, Quercus suber. | high | Botany or forestry reference | pending review |
| It is peeled off the living tree, and new bark grows back, ready to harvest again in about nine years. | Cork oak bark is harvested without felling the tree, and regrows for harvest about every nine years. | high | Cork-industry or forestry source on cork harvesting | checked against sources |
| It is full of tiny air-filled cells, so it squashes to fit a jar’s neck tightly. | Cork tissue is made of small gas-filled cells, which make it compressible and resilient. | high | Materials science reference on cork | pending review |
| With the cork out, air and moisture can drift in and out of the jar. | An open neck lets gases and water vapour exchange with the room. | high | Physics textbook (diffusion) | pending review |

### Standing water, in the desert jar

The desert jar has no peat and no moss, so two of the card's sentences differ
there. The other two are the moss jar's, listed above.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| This water sits on top because every pore in the sand below is already full. | Water ponds on a saturated substrate. | high | Soil science textbook (infiltration) | pending review |
| So the roots and leaves of a plant under water can run short of oxygen. | Flooding cuts the oxygen supply to submerged plant parts. | high | Plant physiology textbook (flooding stress) | pending review |

### Air, in the desert jar

One sentence differs; the other two are the moss jar's, listed above.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| In a sealed jar, plants like the succulent put back the oxygen that animals and rotting leaves use up. | Photosynthesis, by day in a CAM succulent, replaces the oxygen used by respiration and decomposition. | high | Biology textbook; plant physiology textbook (CAM) | pending review |

### Woodlouse (desert jar)

Armadillo officinalis was chosen because it is a woodlouse of dry, warm
places that shelters under stones by day and rolls into a ball. A
day-active desert woodlouse that lives in family burrows (Hemilepistus
reaumuri) was considered and set aside, because the jar's woodlouse comes out
at night.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| This woodlouse, Armadillo officinalis, lives in dry, rocky places around the Mediterranean Sea. | Armadillo officinalis is a terrestrial isopod of the Mediterranean region, found in dry, warm habitats such as rocky scrub and coasts. | medium | Checklist of the terrestrial isopods of the Mediterranean; species account | pending review |
| Like a pill bug, it is a crustacean that rolls into a tight ball when disturbed. | A. officinalis is an isopod crustacean (family Armadillidae) that rolls into a ball (conglobation). | high | Invertebrate zoology reference; species account | pending review |
| It shelters under stones by day and comes out at night, when the air is cooler and damper. | Woodlice, this species included, are mostly active at night and shelter under stones by day, where it is cooler and more humid. | medium | Ecology or behaviour study of terrestrial isopods; species account | pending review |
| Its shell lets water escape only slowly, so it copes with drier places than most woodlice. | Woodlice of dry habitats, such as A. officinalis, lose water through the cuticle more slowly than woodlice of damp ones. | medium | Peer-reviewed study of water loss in terrestrial isopods | pending review |

### Succulent (desert jar)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| A succulent is a plant that stores water in thick, fleshy leaves, so it can last through long droughts. | Succulents store water in fleshy tissue (in rosette succulents, the leaves) and survive drought. | high | Botany textbook; botanic garden guide to succulents | pending review |
| Like many succulents, it takes in carbon dioxide at night and stores it as an acid until morning. | Many succulents use crassulacean acid metabolism (CAM): their stomata open at night and CO₂ is fixed into malic acid, stored in the cell vacuoles until day. Not every succulent is a CAM plant. | high | Plant physiology textbook (CAM) | pending review |
| By day it turns the acid into food with its leaf pores shut, so it loses little water. | By day a CAM plant releases the stored CO₂ behind closed stomata and fixes it by photosynthesis, which greatly cuts water loss. | high | Plant physiology textbook (CAM and water-use efficiency) | pending review |
| Its leaves grow in a tight ring called a rosette. | A rosette is a circular cluster of leaves, as in Echeveria and Haworthia. | high | Botany glossary | pending review |

### Flat stone and burrow (desert jar)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Under a flat stone, the ground stays shaded, so it keeps cooler and damper than the open sand. | Stones shade the ground beneath them and slow evaporation, so the space under them is cooler by day and moister than open ground. | high | Desert ecology textbook; microclimate studies of rock refuges | pending review |
| Many small desert animals, such as woodlice, scorpions and beetles, hide under stones by day. | Many desert invertebrates, among them scorpions, darkling beetles and some woodlice, shelter under stones by day. | high | Desert ecology textbook; field guide to desert invertebrates | pending review |
| A burrow is a hole or tunnel that an animal digs to live or shelter in. | Definition of a burrow. | high | Dictionary; ecology glossary | pending review |
| Lifting a stone lets in light and dry air, so always put it back gently, just as it was. | Turning a stone exposes the animals and the damp ground under it; field codes ask that stones be put back as they were found. | high | Field-study code of conduct (for example a natural history society's guidance on turning stones) | pending review |

### Sand and gravel (desert jar)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Sand is made of tiny grains of rock, and gravel of bigger ones, with gaps called pores between them. | Sand and gravel are rock particles of different sizes (gravel the coarser), with pore space between the grains. | high | Soil science or geology textbook (particle sizes) | pending review |
| The pores are fairly wide, so water drains through quickly and little of it stays behind. | Sandy material has large pores, drains quickly and has a low water-holding capacity (field capacity). | high | Soil science textbook (soil texture and water) | pending review |
| A gravel layer on top dries out fast, which helps keep the base of a succulent from rotting. | A mineral top-dressing dries quickly at the surface and is widely recommended to keep succulent stems from staying wet and rotting. | medium | Horticulture extension guidance on growing succulents and cacti | pending review |
| Below the sand lies a thin layer of mineral soil, made mostly from tiny bits of broken-down rock. | Mineral soil is made mostly of weathered rock particles, with little organic matter. | high | Soil science textbook | pending review |

### Too humid (desert jar)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Humidity compares the water vapour in the air with the most there can be at that temperature. | Relative humidity is the actual vapour pressure as a share of the saturation vapour pressure at the same temperature; the limit is set by temperature, not by the air "holding" vapour. | high | Meteorology textbook | pending review |
| Desert plants and animals are suited to dry air. | Desert organisms are adapted to low humidity (stored water, slow water loss, activity at night). | high | Desert ecology textbook | pending review |
| In damp, still air, a succulent’s roots and leaves can rot, and moulds can grow. | Succulents kept in humid, poorly ventilated conditions are prone to rots and fungal disease. | high | Horticulture extension guidance on succulent care | pending review |
| With its cork in, a desert jar keeps all its water, so the air grows more and more humid. | In a closed container evaporated water cannot escape, so the air approaches saturation. | high | Physics of closed systems | pending review |

### Standing water, in the alpine jar

The alpine jar has no peat and no moss either. Its first sentence differs; its
third is the desert jar's, and the other two are the moss jar's, all listed
above.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| This water sits on top because every pore in the grit below is already full. | Water ponds on a saturated substrate. | high | Soil science textbook (infiltration) | pending review |

### Air, in the alpine jar

One sentence differs; the other two are the moss jar's, listed above.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| In a sealed jar, the cushion plant puts back the oxygen that animals and rotting leaves use up. | Photosynthesis replaces the oxygen used by respiration and decomposition. | high | Biology textbook | pending review |

### Springtail (alpine jar)

Folsomia quadrioculata was chosen because it is a widespread springtail of
cold soils, common in the Arctic and on high mountains as well as in cool
forests, and it lives in the soil and leaf litter, as the jar's springtails
do. Springtails that live on snow or ice were considered and set aside,
because the jar has neither: the snow fleas (Hypogastrura species), which
gather in swarms on melting snow, and the glacier flea (Desoria saltans),
which lives on glacier ice.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| This springtail, Folsomia quadrioculata, lives in the soil of cold northern lands and high mountains. | F. quadrioculata is a Holarctic soil and litter springtail, common in arctic and alpine soils (and found in cool temperate forests too). | medium | Collembola checklist or species account (for example a regional Collembola fauna); arctic soil-fauna studies | pending review |
| Like other springtails, it is a tiny six-legged animal, related to insects. | Springtails (Collembola) are small hexapods, closely related to insects. | high | Invertebrate zoology textbook | pending review |
| It stays active in cold soil, near freezing, when many small animals have slowed right down. | Cold-climate springtails, this species included, stay active at low soil temperatures, close to 0 °C. | medium | Ecophysiology study of cold tolerance in arctic or alpine Collembola | pending review |
| Like many springtails, it eats moulds and rotting plant matter in the soil and leaf litter. | F. quadrioculata, like many soil springtails, feeds on fungal hyphae and decaying plant material. | medium | Study of Collembola feeding (for example gut-content or food-choice studies); species account | pending review |

### Cushion plant (alpine jar)

The jar's plant is a mossy saxifrage: one of the saxifrages, such as
Saxifraga hypnoides and the tufted saxifrage, S. cespitosa, that grow as low,
moss-like cushions on mountain rock and grit. A mossy saxifrage was chosen
because it is a real cushion plant small enough for a 2 L jar, and the card
says outright that it is not a moss, which its name and look suggest.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| A cushion plant grows as a low, tight dome of short shoots, packed closely together. | Cushion plants are a growth form of compact, hemispherical domes of densely packed short shoots. | high | Alpine plant ecology textbook (growth forms) | pending review |
| Its low dome stays out of the worst wind, and in sunshine it gets warmer than the air. | The cushion form keeps out of the strongest wind near the ground, and in sun its surface warms well above the air temperature. | high | Alpine plant ecology textbook (microclimate of cushion plants) | pending review |
| The jar’s plant is a mossy saxifrage: a flowering plant, not a moss, with soft, moss-like leaves. | Mossy saxifrages (for example S. hypnoides and S. cespitosa) are flowering plants named for their moss-like cushions of soft leaves. | high | Flora, or botanic garden guide to saxifrages | pending review |
| Like other plants, it makes food from light, carbon dioxide and water, but more slowly in the cold. | Photosynthesis slows at low temperatures; alpine plants are partly adapted to the cold, but still make food more slowly at 6 to 12 °C than near their best temperature. | medium | Plant physiology textbook (temperature and photosynthesis); alpine plant ecology textbook | pending review |

### Lichen (alpine jar)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| A lichen is a fungus and an alga living together. | A lichen is a partnership of a fungus with a partner that makes food from light, usually a green alga. In some lichens the partner is a cyanobacterium instead, and many lichens also hold a yeast; the plain sentence leaves these out. | medium | Lichenology textbook; botanic garden guide to lichens | pending review |
| The alga makes food from light, and the fungus shelters it and soaks up water. | The photosynthetic partner supplies sugars to the fungus; the fungus makes up most of the lichen's body, shields its partner and takes up water and minerals. | high | Lichenology textbook | pending review |
| Lichens crust bare rock and bark in grey, yellow and orange patches, and grow very slowly. | Crust-forming lichens grow on rock and bark, in many colours including grey, yellow and orange, and grow slowly. | high | Lichen field guide; lichen growth-rate studies | pending review |
| They can dry out completely, then start growing again once rain or dew wets them. | Lichens are desiccation tolerant: they survive drying out and start photosynthesising again when rain or dew rewets them. "Completely" is loose: an air-dry lichen still holds a little water. | medium | Lichenology textbook (water relations) | pending review |

### Alpine soil (alpine jar)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| High on mountains, soil is often thin and gritty: mostly small bits of broken rock, called grit. | Mountain soils are often shallow and coarse, made largely of weathered rock fragments. Not all are: alpine meadows can have deeper soils, rich in organic matter. | medium | Soil science textbook (mountain soils); alpine ecology textbook | pending review |
| The gaps between the grains, called pores, are wide, so water drains through quickly. | Coarse-textured soils have large pores and drain quickly. | high | Soil science textbook (soil texture and water) | pending review |
| On top lies a thin, dark layer of organic matter: crumbly, rotting bits of plants. | Many mountain soils have a thin organic layer over mineral material, as the jar does. | medium | Soil science textbook (soil horizons) | pending review |
| At the bottom, gravel, made of bigger bits of rock, leaves gaps where extra water can collect. | Gravel has wide pores, so water that drains down through the jar collects there. | high | Soil physics textbook; terrarium-building guide | pending review |

### The cold (alpine jar)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| The higher up a mountain you go, the colder the air usually gets. | Air temperature usually falls with height above sea level. | high | Meteorology textbook | pending review |
| Cold slows living things down, so plants make food and decomposers break down leaves more slowly. | Lower temperatures slow metabolism, including photosynthesis and decomposition. | high | Biology or ecology textbook (temperature and metabolic rate; decomposition) | pending review |
| The colder it is, the less water can stay as vapour, so dew forms more easily in cold air. | The saturation vapour pressure falls as temperature falls, so cold air reaches saturation with less water vapour in it and condensation starts sooner. | high | Meteorology textbook | pending review |

## In this model (real-world second sentences)

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| Many real mosses can dry out almost completely and recover when watered again. | Many mosses are desiccation tolerant. | high | Bryology reference; plant physiology textbook | pending review |
| Real flooded litter keeps rotting slowly without oxygen, giving off gases such as methane. | Anaerobic decomposition continues slowly and can produce methane. | high | Soil microbiology textbook; wetland ecology textbook | pending review |
| Real corks let tiny amounts of gas creep through, very slowly. | Cork stoppers have a small but non-zero gas permeability. | high | Materials science or wine-closure research literature | pending review |
| In a real jar, its body would slowly rot and feed the soil. | Dead invertebrates are decomposed and their nutrients recycled. | high | Soil ecology textbook | pending review |
| A real woodlouse slowly loses water through its shell, so it needs damp shelter to rest in. | Terrestrial isopods lose water through the cuticle and their breathing surfaces, and seek humid refuges. | high | Review of woodlouse water balance and behaviour | pending review |
| A real plant like this breaks down some of its stored starch each night to make the acid. | In CAM plants, starch or sugar is broken down at night to make PEP, the molecule that captures CO₂ as acid. | high | Plant physiology textbook (CAM) | pending review |
| In a real sealed desert jar, damp air could make the succulent rot. | High humidity in a closed container encourages rot in succulents. | high | Horticulture extension guidance on succulent care | pending review |
| A real cushion plant flowers, sets seed and slowly widens its dome. | Cushion plants flower and set seed, and their cushions grow outward slowly over many years. | high | Alpine plant ecology textbook | pending review |
| A real lichen makes food in the light and uses oxygen, as plants do, but very slowly. | Lichens photosynthesise and respire, at low rates. | high | Lichenology textbook (physiology) | pending review |
| A real mountain night can freeze the soil and coat the plants with frost. | Night frost is common high on mountains, even in summer. | high | Alpine ecology textbook; mountain climatology | pending review |

The other second sentences restate the model, not the world ("So the
springtails never grow or have young, and there are always 30", "So each has
the same share of empty space…", "So the glass cools and warms on the same
daily rhythm…", "In between, its size stays the same…", "So when soil here is
waterlogged, its decay simply stops…", "In other words, the pill bugs never
grow or have young", in the desert jar "The stone takes up no room in the
air space" and "So the sand drains fast only in that it holds little water
against gravity", and in the alpine jar "So the springtails never grow or have
young, and there are always 36" and "So the grit drains fast only in that it
holds little water against gravity").

Standing water's two sentences are both lines of Simplifications: the soil
never becomes water-repellent (its "What it is" names dry peat as a second
reason water can stand, which the model leaves out), and no CO₂ or O₂ dissolves
in the soil water or the standing water.

## Right now (general statements)

"Right now" reports numbers and states from the simulation; these are the
general statements it makes about the real world along the way.

| Sentence | Claim | Confidence | Suggested source | Review |
| --- | --- | --- | --- | --- |
| …and pill bugs breathe air. | Terrestrial isopods breathe air (through gill-like and lung-like organs on the underside). | high | Invertebrate zoology textbook | pending review |
| Pill bugs hide from bright light and come out when it is dim. | Woodlice avoid light and are mostly active in darkness or dim light. | high | Animal behaviour textbook (classic woodlouse choice-chamber experiments) | pending review |
| …kept dry by its water-repelling skin. | See the springtail cuticle row above. | high | As above | pending review |
| Under water it swaps gases very slowly, so it makes much less food. | Submerged plants are limited by slow gas diffusion in water. | high | Plant physiology textbook (flooding stress) | pending review |
| …its decomposers have stopped: oxygen cannot reach them fast enough. | In this model decomposition stops under water; in reality it slows and turns anaerobic, which the card's "In this model" says. | medium | Soil microbiology textbook | pending review |
| Decomposers are slowly breaking it down, using oxygen and giving off carbon dioxide. | Aerobic decomposition. | high | Soil ecology textbook | pending review |
| …so vapour condenses on the glass / dries off it. | Condensation on surfaces colder than the air's dew point; evaporation from warmer ones. | high | Physics or meteorology textbook | pending review |
| Humidity is N %: the vapour is at N % of its limit for this temperature. | Relative humidity is the vapour pressure as a share of the saturation vapour pressure at that temperature. | high | Meteorology textbook | pending review |
| …and woodlice breathe air. | Terrestrial isopods breathe air. | high | Invertebrate zoology textbook | pending review |
| …so its leaf pores are open. It is taking in carbon dioxide and storing it as acid… | CAM plants open their stomata at night and store CO₂ as malic acid. | high | Plant physiology textbook (CAM) | pending review |
| …turning its stored acid into food and giving off oxygen, with its pores almost shut. | By day CAM plants fix the CO₂ released from the acid behind closed stomata, giving off O₂. | high | Plant physiology textbook (CAM) | pending review |
| …its stored acid is used up, so it opens its pores a little to take carbon dioxide from the air. | Late in the day, once the acid is used up, CAM plants can open their stomata and fix CO₂ from the air directly. | medium | Plant physiology textbook (the phases of CAM) | pending review |
| …so roots and the life in the sand can breathe. | Air-filled pores supply oxygen to roots and soil organisms. | high | Soil science textbook (soil aeration) | pending review |
| The cork is in, so the water vapour has nowhere to go. | A closed container keeps its water vapour. | high | Physics of closed systems | pending review |
| …but this springtail stays active in the cold. | Cold-climate springtails stay active at low temperatures. | medium | As the alpine springtail row above | pending review |
| …making food and giving off oxygen, but slowly: its leaves are only N °C. | Photosynthesis slows at low temperatures. | medium | As the cushion plant row above | pending review |
| It is light, so a real lichen could be making a little food now. / It is dark, so a real lichen would make no food now. | Lichens photosynthesise in the light, while moist, and not in the dark. | high | Lichenology textbook (physiology) | pending review |
| The soil is N °C, so its decomposers work slowly. | Decomposition slows in cold soil. | high | Soil ecology textbook (temperature and decomposition) | pending review |
| …in air this cold, the vapour is close to its limit, so dew forms easily on the glass. | Cold air reaches saturation with little vapour, so humid cold air condenses on surfaces with little further cooling. | high | Meteorology textbook | pending review |

## Left out for lack of confidence

These were considered and left out because they are species-specific,
disputed, or would need a number we could not stand behind:

- **Species details.** Which species of pill bug and springtail the jar
  holds, and traits of particular species (for example, that some lab
  springtails are white and eyeless). The guide speaks of pill bugs and
  springtails in general. It now gives the general fact about how pill bugs
  breathe (lung-like patches under the back end, which must stay damp); how
  those breathing organs differ from species to species is still left out.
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
- **How quickly gas passes through a real cork.** The guide says only that
  it is very slow.
- **How many springtails live in a patch of soil.** Counts vary enormously
  between soils and studies.
- **More about Armadillo officinalis.** How long it lives, how far it roams,
  its exact range, and other traits reported for it (for example, that it can
  make a faint sound by rubbing parts of its body together) are left out until
  they are checked.
- **Whether a particular succulent uses CAM.** Many succulents do, some do
  not, and some switch between CAM and ordinary photosynthesis as water
  allows; the card says "like many succulents" and describes the jar's plant,
  which the model gives CAM.
- **How humid is too humid for a real succulent.** The 90 % limit is the
  model's, and the card always calls it that.
- **More about Folsomia quadrioculata.** How cold it can stand, its life
  cycle, its exact range and how many live in a patch of soil are left out
  until they are checked. The 10 % and 1.5 % oxygen thresholds that send it
  still are the model's, and the cards present them as what the springtails
  here need, not as measured biology.
- **Which mossy saxifrage.** The card names the group, not a species, and
  leaves out how fast a real cushion grows, how much warmer than the air it
  gets in sunshine, and how its rate of making food compares with a moss's.
- **The other partners in a lichen.** That some lichens pair a fungus with a
  cyanobacterium rather than an alga, and that many also hold a yeast, is left
  out of the one plain sentence (its row says so). How fast lichens grow,
  often given in millimetres a year, is left out too.
- **How much colder the air gets higher up.** The guide says only that it
  usually gets colder; the average figure, and how it varies with weather and
  humidity, is left out.
