/**
 * @fileoverview Deterministic, zero-latency Local Rule-Based Tagging & Reading-Level Hint Engine
 * for children's literature (English, Spanish, Italian, and major European languages).
 *
 * Hardening guarantees:
 * - Strips marketing fluff & false-positive promotional idioms (e.g. "soon to be a major movie star!")
 *   before matching lower-signal prose descriptions.
 * - Separates high-signal structured metadata (`subjects`, `title`, `subtitle`, `series`) from
 *   lower-signal prose (`synopsis`, `notes`, `edition`) and excludes `authors` from generic noun matching.
 * - Uses word-boundary / token-aware matching with clean Unicode diacritic normalization.
 * - Produces structured `BookTag[]` with provenance (`source: 'rule'`), matched-field/token debug
 *   `detail`, and `confidence` ('high' | 'medium').
 */

import {
  getBookSeriesName,
  getBookSynopsis,
  getBookTagSlugs,
  humanizeTagSlug,
  mergeStructuredBookTags,
  normalizeBookTags,
  normalizeTagSlugValue,
  syncTargetAgeRange,
} from '../../types/models.js';

/**
 * Strips Unicode combining diacritics (e.g. `á -> a`, `ñ -> n`, `ù -> u`) for accent-safe matching.
 * @param {string} value
 * @returns {string}
 */
export function stripDiacritics(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** @type {Set<string>} */
const NOISE_WORDS = new Set([
  'juvenile',
  'fiction',
  'nonfiction',
  'non-fiction',
  'general',
  'children',
  'childrens',
  "children's",
  'books',
  'book',
  'literature',
  'stories',
  'story',
  'picture books',
  'picture book',
  'juvenile fiction',
  'juvenile literature',
  'english',
  'spanish',
  'french',
  'italian',
  'german',
  'portuguese',
  'catalan',
  'bilingual',
  'american',
  'united states',
  'readers',
  'easy',
  'hardcover',
  'paperback',
  'board book',
  // Spanish generic catalog descriptors
  'infantil',
  'infantiles',
  'juvenil',
  'ficcion',
  'ficcion infantil',
  'literatura infantil',
  'cuentos',
  'cuento',
  'cuentos infantiles',
  'libros',
  'libro',
  'narrativa',
  'album',
  'album ilustrado',
  'ilustrado',
  'ilustrados',
  'tapa dura',
  'tapa blanda',
  'rustica',
  'cartone',
  'edicion',
  // Italian generic catalog descriptors
  'bambini',
  'ragazzi',
  'libri per bambini',
  'libri',
  'storie',
  'storia',
  'albo',
  'albo illustrato',
  'albi illustrati',
  'illustrati',
  'copertina rigida',
  'copertina flessibile',
  'brossura',
  'cartonato',
  'edizione',
]);

/**
 * Promotional blurb & misleading idiom patterns neutralized prior to prose matching.
 * Prevents false positives such as `"soon to be a major movie star!"` triggering `"space"`,
 * `"Friday night"` triggering `"bedtime"`, or `"skyrocket"` triggering `"space"`.
 * @type {RegExp[]}
 */
const MARKETING_FLUFF_PATTERNS = [
  /\bsoon\s+to\s+be\s+(?:a\s+)?major\s+(?:motion\s+picture|movie\s+star|movie|film|tv\s+series|animated\s+film)\b/gi,
  /\bnow\s+(?:a|an)\s+major\s+(?:motion\s+picture|movie|film|series)\b/gi,
  /\b(?:movie|film|rock|pop|tv|stage|screen|broadway|hollywood|tiktok|youtube)\s+stars?\b/gi,
  /\b(?:superstars?|megastars?|co-?stars?|guest\s+stars?|all-?stars?|rising\s+stars?|star-studded)\b/gi,
  /\b(?:starred\s+review|five-?star|5-?star|four-?star|4-?star|gold\s+star)\b/gi,
  /\b(?:#1|number\s+one|new\s+york\s+times|nyt|usa\s+today|international|national)\s+bestsell(?:er|ing)\b/gi,
  /\bpraise\s+for\s+[^.!?\n]{1,90}[.!?]?/gi,
  /\b(?:from\s+the\s+(?:bestselling\s+)?(?:author|illustrator|creator)s?\s+of)\s+[^.!?\n]{1,70}[.!?]?/gi,
  /\b(?:winner|finalist|honoree)\s+of\s+the\s+[^.!?\n]{1,60}[.!?]?/gi,
  /\b(?:nightmares?|friday\s+night|saturday\s+night|date\s+night|late\s+night|movie\s+night|game\s+night|opening\s+night|last\s+night|overnight)\b/gi,
  /\b(?:sea\s+of\s+(?:faces|people|troubles?|doubt|tears)|lost\s+at\s+sea|all\s+at\s+sea)\b/gi,
  /\b(?:skyrocket(?:ed|ing|s)?|rocket(?:ed|ing)?\s+to\s+(?:the\s+top|fame|success))\b/gi,
  /\b(?:over\s+the\s+moon|once\s+in\s+a\s+blue\s+moon)\b/gi,
  /\bestrella\s+de\s+(?:cine|rock|pop|television|la\s+musica)|stella\s+del\s+(?:cinema|rock|pop)\b/gi,
];

/**
 * Compound celebrity/idiom phrases scrubbed even in subtitles/titles so e.g. `"Movie Star"`
 * never triggers `"space"`.
 * @type {RegExp[]}
 */
const HIGH_SIGNAL_COMPOUND_SCRUB = [
  /\b(?:movie|film|rock|pop|tv|stage|screen|broadway|hollywood)\s+stars?\b/gi,
  /\b(?:superstars?|megastars?|co-?stars?|guest\s+stars?|all-?stars?|rising\s+stars?|star-studded)\b/gi,
  /\b(?:starred\s+review|five-?star|5-?star|gold\s+star)\b/gi,
  /\bestrella\s+de\s+(?:cine|rock|pop)|stella\s+del\s+(?:cinema|rock|pop)\b/gi,
];

/**
 * Neutralizes marketing blurbs and false-positive idioms in prose text before rule matching.
 * Returns both cleaned text (with matched spans replaced by spaces to preserve word boundaries)
 * and the list of stripped phrases for inspector diagnostics.
 *
 * @param {string} rawText
 * @param {{ stripFullFluff?: boolean }} [options]
 * @returns {{ cleaned: string, stripped: string[] }}
 */
export function stripMarketingFluff(rawText, options = {}) {
  const stripFullFluff = options.stripFullFluff !== false;
  let cleaned = stripDiacritics(rawText || '');
  /** @type {string[]} */
  const stripped = [];

  const patterns = stripFullFluff ? MARKETING_FLUFF_PATTERNS : HIGH_SIGNAL_COMPOUND_SCRUB;
  for (const re of patterns) {
    const localRe = new RegExp(re.source, 'gi');
    cleaned = cleaned.replace(localRe, (match) => {
      const trimmed = match.replace(/\s+/g, ' ').trim();
      if (trimmed) stripped.push(trimmed);
      return ' ';
    });
  }

  return {
    cleaned: cleaned.replace(/\s+/g, ' ').trim(),
    stripped: Array.from(new Set(stripped)),
  };
}

/**
 * Structured taxonomy rule definition.
 * `pattern` runs against high-signal fields (`subjects`, `title`, `subtitle`, `series`).
 * Optional `prosePattern` enforces tighter context requirements in free-form prose (`synopsis`, `notes`)
 * so ambiguous nouns (`star`, `night`, `classic`) do not false-positive in blurbs.
 *
 * @typedef {Object} TaxonomyRule
 * @property {string} id - Stable rule identifier (e.g. 'rule:space')
 * @property {string} tag - Normalized canonical tag slug
 * @property {string} label - Human display label
 * @property {RegExp} pattern - High-signal matcher (`title`, `series`)
 * @property {RegExp} [subjectPattern] - Optional matcher specifically for bibliographic `subjects` / categories
 * @property {RegExp} [prosePattern] - Tighter context-gated matcher for `synopsis` / `notes`
 */

/**
 * Curated multilingual children's book taxonomy rules ordered by specificity.
 * Patterns run against diacritic-stripped text (`stripDiacritics`).
 * @type {TaxonomyRule[]}
 */
export const TAXONOMY_RULES = [
  // Holidays & Cultural Celebrations
  {
    id: 'rule:christmas',
    tag: 'christmas',
    label: 'Christmas',
    pattern:
      /\b(christmas|santa|reindeer|nutcracker|nativity|yuletide|xmas|stocking|sleigh|grinch|polar express|navidad|nochebuena|reyes magos|papa noel|natale|babbo natale|befana)\b/i,
  },
  {
    id: 'rule:halloween',
    tag: 'halloween',
    label: 'Halloween',
    pattern:
      /\b(halloween|pumpkin|jack-o-lantern|trick-or-treat|spooky|witch|ghosts?|monster mash|calabaza|brujas?|fantasmas?|zucca|streghe|strega)\b/i,
  },
  {
    id: 'rule:hanukkah',
    tag: 'hanukkah',
    label: 'Hanukkah',
    pattern: /\b(hanukkah|chanukah|menorah|dreidel|latkes?|januca)\b/i,
  },
  {
    id: 'rule:valentines',
    tag: 'valentines',
    label: 'Valentines',
    pattern: /\b(valentine|valentines|sweetheart|san valentin|san valentino)\b/i,
  },
  {
    id: 'rule:holidays',
    tag: 'holidays',
    label: 'Holidays',
    pattern:
      /\b(holiday|holidays|festive|celebration|diwali|eid|lunar new year|easter|passover|thanksgiving|pascua|pasqua|fiestas?)\b/i,
  },

  // Seasons & Weather
  {
    id: 'rule:winter',
    tag: 'winter',
    label: 'Winter',
    pattern:
      /\b(winter|snow|snowy|snowflake|snowman|blizzard|frost|icicle|sled|sledding|mitten|mittens|invierno|nieve|copo de nieve|muneco de nieve|inverno|neve|fiocco di neve|pupazzo di neve)\b/i,
  },
  {
    id: 'rule:autumn',
    tag: 'autumn',
    label: 'Autumn',
    pattern:
      /\b(autumn|harvest|acorn|acorns|falling leaves|apple picking|otono|bellotas?|hojas de otono|autunno|ghiande|foglie)\b/i,
  },
  {
    id: 'rule:spring',
    tag: 'spring',
    label: 'Spring',
    pattern: /\b(springtime|blossom|sprout|puddle|raindrop|caterpillar|hatching|primavera|oruga|bruco)\b/i,
  },
  {
    id: 'rule:summer',
    tag: 'summer',
    label: 'Summer',
    pattern:
      /\b(summertime|sunshine|camping|fireflies|firefly|picnic|popsicle|verano|vacaciones de verano|luciernagas|estate|lucciole)\b/i,
  },
  {
    id: 'rule:seasons',
    tag: 'seasons',
    label: 'Seasons',
    pattern:
      /\b(season|seasons|four seasons|solstice|equinox|estaciones del ano|cuatro estaciones|stagioni|quattro stagioni)\b/i,
  },

  // Nature, Animals & Ecosystems
  {
    id: 'rule:animals',
    tag: 'animals',
    label: 'Animals',
    pattern:
      /\b(animals?|bears?|owls?|dogs?|pupp(?:y|ies)|cats?|kittens?|fox(?:es)?|birds?|frogs?|toads?|rabbits?|bunn(?:y|ies)|ducks?|ducklings?|elephants?|lions?|tigers?|monkeys?|mice|mouse|otters?|penguins?|wolves|wolf|badgers?|squirrels?|wildlife|animales|animali|osos?|orsi|orso|buhos?|lechuzas?|gufi|gufo|perros?|perrito|cani|cane|cuccioli|gatos?|gatito|gatti|gatto|zorros?|volpi|volpe|pajaros?|aves|uccelli|ranas?|rane|conejos?|conejito|conigli|coniglio|patos?|anatre|elefantes?|elefanti|leones?|leoni|raton|ratones|topi|topolino|pinguinos?|pinguini|lobos?|lupi|lupo|ardillas?|scoiattoli)\b/i,
  },
  {
    id: 'rule:dinosaurs',
    tag: 'dinosaurs',
    label: 'Dinosaurs',
    pattern:
      /\b(dinosaurs?|dino|t-rex|tyrannosaurus|triceratops|stegosaurus|velociraptor|prehistoric|fossils?|dinosaurios?|dinosauri|prehistoria|preistoria)\b/i,
  },
  {
    id: 'rule:ocean',
    tag: 'ocean',
    label: 'Ocean',
    pattern:
      /\b(ocean|sea|sharks?|whales?|dolphins?|octopus|coral|reef|marine|beach|tide|underwater|fish|turtle|oceano|mar|mare|tiburones?|squali|ballenas?|balene|delfines?|delfini|pulpo|polpo|playa|spiaggia|peces|pesci|tartaruga|tortugas?)\b/i,
    prosePattern:
      /\b(ocean|deep sea|sea creatures?|sea life|sharks?|whales?|dolphins?|octopus|coral|reef|marine life|underwater|seashore|ocean waves|fish|sea turtle|oceano|criaturas marinas|tiburones?|squali|ballenas?|balene|delfines?|delfini|pulpo|polpo|peces|pesci|tartaruga|tortugas?)\b/i,
  },
  {
    id: 'rule:insects',
    tag: 'insects',
    label: 'Insects',
    pattern:
      /\b(insects?|bugs?|butterfl(?:y|ies)|bees?|ants?|beetles?|ladybugs?|spiders?|cricket|insectos|insetti|mariposas?|farfalle|farfalla|abejas?|api|formiche|hormigas?|mariquita|coccinella)\b/i,
  },
  {
    id: 'rule:nature',
    tag: 'nature',
    label: 'Nature',
    pattern:
      /\b(nature|forest|trees?|woods|woodland|garden|plants?|flowers?|seeds?|meadow|mountains?|river|wilderness|outdoors?|blueberr(?:y|ies)|naturaleza|natura|bosque|bosques|bosco|arboles|alberi|jardin|giardino|plantas|piante|flores|fiori|semillas|semi|montana|montagna|rio|fiume)\b/i,
  },
  {
    id: 'rule:farm',
    tag: 'farm',
    label: 'Farm',
    pattern:
      /\b(farm|barnyard|tractor|rooster|barn|cows?|pigs?|sheep|chickens?|granja|fattoria|vacas?|mucca|cerdos?|maiali|ovejas?|pecore|gallinas?|galline)\b/i,
  },

  // STEM, Space, Vehicles & Early Concepts
  {
    id: 'rule:space',
    tag: 'space',
    label: 'Space',
    // In titles/series, require unambiguous astronomical terms, spacecraft, planets, or lunar missions;
    // bare "moon", "star", or "space" alone must NOT trigger (avoiding Owl Moon, Goodnight Moon, etc.)
    pattern:
      /\b(outer space|deep space|space station|space travel|spacecraft|spaceships?|space shuttle|space mission|space flight|space exploration|space suit|spacewalk|space camp|space adventure|(?:exploring|into|inside|about|around)\s+space|space\s+(?:book|guide|atlas|odyssey|expedition)|astronauts?|cosmonauts?|astronomy|astronomers?|astrophysics|rockets?|blasts? off|launchpad|solar system|planets?|planetary|mercury|venus|mars|jupiter|saturn|uranus|neptune|pluto|galaxy|galaxies|milky way|cosmos|cosmic|constellations?|telescopes?|stargazing|shooting stars?|falling stars?|meteorites?|meteors?|asteroids?|comets?|black holes?|orbit(?:ing|s)?|apollo|nasa|to the moon|fly to the moon|trip to the moon|journey to the moon|walk(?:ed)? on the moon|land(?:ed)? on the moon|moon landing|lunar landing|lunar module|lunar rover|lunar surface|lunar mission|phases of the moon|first man on the moon|man on the moon|espacio exterior|viaje espacial|estacion espacial|nave espacial|mision espacial|astronautas?|cohetes?|sistema solar|planetas?|marte|jupiter|saturno|viaje a la luna|alunizaje|llegada a la luna|pisar la luna|mision lunar|fases de la luna|telescopio|galaxia|universo|estrellas? fugaces|constelaciones?|astronomia|cosmonautas?|spazio aperto|spazio profondo|navicella spaziale|viaggio spaziale|stazione spaziale|astronauti?|razzi|razzo|sistema solare|pianeti|pianeta|marte|giove|saturno|viaggio sulla luna|allunaggio|sulla luna|fasi lunari|telescopio|galassia|universo|stelle cadenti|costellazioni|astronomia)\b/i,
    // In bibliographic subjects/categories, also recognize standard category labels like "Space" or "Astronomy"
    subjectPattern:
      /\b(space|outer space|astronomy|astrophysics|planets?|planetary|astronauts?|cosmonauts?|rockets?|spaceships?|spacecraft|solar system|galaxy|galaxies|cosmos|constellations?|telescope|apollo|nasa|espacio|spazio|planetas?|pianeti|astronautas?|astronauti|cohetes?|razzi|sistema solar|sistema solare)\b/i,
    // In prose descriptions, require unambiguous astronomical context; bare "star" / "moon" / "moonlight" must NOT trigger
    prosePattern:
      /\b(outer space|spacecraft|spaceships?|space station|space exploration|space travel|space mission|space flight|space shuttle|space suit|spacewalk|planets?|planetary|astronauts?|cosmonauts?|astronomy|astronomer|to the moon|fly to the moon|trip to the moon|journey to the moon|walk(?:ed)? on the moon|land(?:ed)? on the moon|moon landing|lunar landing|lunar module|lunar rover|lunar surface|lunar mission|phases of the moon|rockets?|blasts? off|launchpad|galaxy|galaxies|milky way|solar system|cosmos|cosmic|constellations?|stargazing|shooting stars?|falling stars?|meteorites?|meteors?|asteroids?|comets?|black holes?|telescope|orbit(?:ing)?|apollo|nasa|espacio exterior|nave espacial|viaje espacial|planetas?|astronautas?|cohetes?|sistema solar|estrellas? fugaces|alunizaje|viaje a la luna|pianeti|astronauti|razzi|sistema solare|stelle cadenti|allunaggio|viaggio sulla luna)\b/i,
  },
  {
    id: 'rule:inventors',
    tag: 'inventors',
    label: 'Inventors',
    pattern:
      /\b(inventors?|inventions?|makers?|engineers?|engineering|architect|tinker|ada twist|rosie revere|iggy peck|inventores?|inventos?|invenzioni|inventori|ingegneria|ingenieria)\b/i,
  },
  {
    id: 'rule:science',
    tag: 'science',
    label: 'Science',
    pattern:
      /\b(science|scientists?|stem|experiments?|laboratory|biology|physics|chemistry|astronomy|robotics|robots?|ciencia|cientificos?|scienza|scienziati|experimentos?|esperimenti)\b/i,
  },
  {
    id: 'rule:vehicles',
    tag: 'vehicles',
    label: 'Vehicles',
    pattern:
      /\b(trains?|trucks?|construction|excavator|bulldozer|vehicles?|cars?|airplanes?|tractors?|boats?|submarines?|fire engine|vehiculos|veicoli|tren|trenes|treno|treni|camion|camiones|excavadora|ruspa|coches?|automobili|macchine|aviones?|aerei|barcos?|navi|bomberos|pompieri)\b/i,
  },
  {
    id: 'rule:counting',
    tag: 'counting',
    label: 'Counting',
    pattern:
      /\b(counting|numbers?|1-2-3|123|math|addition|shapes|contar|numeros|matematicas|formas|contare|numeri|matematica|forme)\b/i,
  },
  {
    id: 'rule:alphabet',
    tag: 'alphabet',
    label: 'Alphabet',
    pattern: /\b(alphabet|abcs?|letters|phonics|chicka chicka|abecedario|alfabeto|letras|lettere)\b/i,
  },

  // Bedtime, SEL, Relationships & Literary Craft
  {
    id: 'rule:bedtime',
    tag: 'bedtime',
    label: 'Bedtime',
    pattern:
      /\b(bedtime|sleep|sleeping|sleepy|goodnight|good night|dreams?|dreaming|lullab(?:y|ies)|pajamas|naptime|nighttime|night|dormir|hora de dormir|buenas noches|suenos?|sonar|pijama|noche|buonanotte|nanna|sogni|sognare|dormire|pigiama|notte)\b/i,
    // Prose excludes ambiguous bare "night" / "noche" / "notte"
    prosePattern:
      /\b(bedtime|sleep|sleeping|sleepy|goodnight|good night|sweet dreams?|lullab(?:y|ies)|pajamas|naptime|nighttime|ready for bed|tuck(?:ed)? in(?:to bed)?|hora de dormir|buenas noches|dormir|pijama|buonanotte|nanna|dormire|pigiama)\b/i,
  },
  {
    id: 'rule:rhyme',
    tag: 'rhyme',
    label: 'Rhyme',
    pattern:
      /\b(rhymes?|rhyming|verse|poetry|poems?|songs?|sing-along|cadence|dr\.?\s*seuss|rimas?|poesia|poemas?|canciones|filastrocche|filastrocca|poesie|rima|canzoni)\b/i,
  },
  {
    id: 'rule:humor',
    tag: 'humor',
    label: 'Humor',
    pattern:
      /\b(humor|humorous|funny|silly|laugh|laughter|giggle|hilarious|jokes?|tacos?|underpants|pigeon|divertido|divertente|risa|risas|ridere|umorismo|chistes)\b/i,
  },
  {
    id: 'rule:feelings',
    tag: 'feelings',
    label: 'Feelings',
    pattern:
      /\b(feelings?|emotions?|angry|worry|worried|anxious|brave|courage|calm|mindfulness|grumpy|sad|happy|empathy|emociones|sentimientos|miedo|rabia|enfado|triste|tristeza|feliz|alegria|valiente|calma|empatia|emozioni|sentimenti|paura|rabbia|tristezza|felicita|coraggio|gentilezza)\b/i,
  },
  {
    id: 'rule:friendship',
    tag: 'friendship',
    label: 'Friendship',
    pattern:
      /\b(friends?|friendship|sharing|kindness|cooperation|together|helpful|belonging|amigos?|amistad|compartir|amabilidad|juntos|amici|amicizia|condividere|insieme)\b/i,
  },
  {
    id: 'rule:family',
    tag: 'family',
    label: 'Family',
    pattern:
      /\b(family|families|mother|mama|mommy|father|papa|daddy|parents?|siblings?|sisters?|brothers?|grandma|grandmother|grandpa|grandfather|baby|familia|familias|madre|padre|padres|hermanos?|hermanas?|abuela|abuelo|abuelos|bebe|famiglia|famiglie|mamma|genitori|fratelli|fratello|sorelle|sorella|nonna|nonno|nonni|neonato)\b/i,
  },
  {
    id: 'rule:adventure',
    tag: 'adventure',
    label: 'Adventure',
    pattern:
      /\b(adventures?|journey|quest|explore|exploring|dragons?|pirates?|treasure|island|wild things|mystery|aventuras?|viaje|explorar|dragones?|piratas?|tesoro|isla|monstruos?|misterio|avventura|avventure|viaggio|esplorare|draghi|drago|pirati|isola|mostri|mostro|mistero)\b/i,
  },
  {
    id: 'rule:fairy-tales',
    tag: 'fairy-tales',
    label: 'Fairy Tales',
    pattern:
      /\b(fairy tales?|folktales?|fables?|folklore|magic|magical|castle|princess|myth|legend|cuentos de hadas|fabulas?|magia|magico|castillo|princesa|leyenda|fiabe|fiaba|favole|favola|castello|principessa|leggenda)\b/i,
  },
  {
    id: 'rule:art-music',
    tag: 'art-music',
    label: 'Art & Music',
    pattern:
      /\b(art|artist|painting|drawing|crayon|colors?|music|musical|orchestra|jazz|dance|dancing|arte|artista|pintura|dibujo|colores|musica|baile|bailar|danza|pittura|disegno|colori|ballare)\b/i,
  },
  {
    id: 'rule:food',
    tag: 'food',
    label: 'Food',
    pattern:
      /\b(food|cooking|baking|kitchen|soup|bread|cookies?|pizza|feast|hungry|comida|cocina|cocinar|sopa|pan|galletas|cibo|cucina|cucinare|zuppa|pane|biscotti)\b/i,
  },
  {
    id: 'rule:history',
    tag: 'history',
    label: 'History',
    pattern:
      /\b(history|historical|biography|biographies|true story|civil rights|pioneer|historia|biografia|biografias|storia vera|biografie)\b/i,
  },
  {
    id: 'rule:interactive',
    tag: 'interactive',
    label: 'Interactive',
    pattern:
      /\b(lift-the-flap|touch-and-feel|pop-up|peek-a-boo|flaps?|sound book|sensory|solapas?|alette|tattile|sonoro)\b/i,
  },
  {
    id: 'rule:school',
    tag: 'school',
    label: 'School',
    pattern: /\b(school|kindergarten|preschool|classroom|teacher|first day|backpack|escuela|colegio|scuola|maestra)\b/i,
  },
  {
    id: 'rule:classic',
    tag: 'classic',
    label: 'Classic',
    pattern: /\b(classic|caldecott|newbery|treasury|timeless classic|clasico|classico)\b/i,
    prosePattern: /\b(caldecott|newbery|beloved classic|timeless classic|children's classic|modern classic|clasico infantil|classico per l'infanzia)\b/i,
  },
];

/** @type {Set<string>} */
export const VALID_READING_STAGES = new Set([
  'board-toddler',
  'picture-book',
  'early-reader',
  'chapter-book',
  'middle-grade',
  'teen-ya',
  'adult',
]);

/**
 * Escapes regex special characters inside a literal keyword/phrase.
 * @param {string} raw
 * @returns {string}
 */
function escapeRegexLiteral(raw) {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Compiles an array of plain-text keywords into a single diacritic-stripped, case-insensitive
 * whole-word/phrase RegExp without risking invalid regex syntax from user input.
 * @param {string[]} keywords
 * @returns {RegExp | null}
 */
export function buildSafeKeywordRegex(keywords) {
  if (!Array.isArray(keywords) || keywords.length === 0) return null;
  const parts = [];
  for (const kw of keywords) {
    const cleaned = stripDiacritics(String(kw || ''))
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const escaped = escapeRegexLiteral(cleaned).replace(/\s+/g, '\\s+');
    parts.push(`(?<![a-z0-9])${escaped}(?![a-z0-9])`);
  }
  if (parts.length === 0) return null;
  try {
    return new RegExp(`(?:${parts.join('|')})`, 'gi');
  } catch (_) {
    return null;
  }
}

/**
 * Extracts readable keyword examples from a built-in TAXONOMY_RULES RegExp for display in Settings.
 * @param {RegExp} pattern
 * @returns {string[]}
 */
export function extractDefaultKeywordsFromRule(pattern) {
  const src = String(pattern?.source || '')
    .replace(/^\\b\(/, '')
    .replace(/\)\\b$/, '')
    .replace(/^\(/, '')
    .replace(/\)$/, '');
  if (!src) return [];
  return src
    .split('|')
    .map((token) =>
      token
        .replace(/\(\?:([^)|]+)\|([^)]+)\)/g, '$1')
        .replace(/\\\.\\s\*/g, '. ')
        .replace(/\\s\*/g, ' ')
        .replace(/\\\+/g, '+')
        .replace(/\?/g, '')
        .replace(/\\b/g, '')
        .trim()
    )
    .filter((token) => token && token.length >= 2 && !/[()[\]\\]/.test(token));
}

/**
 * Returns structured metadata for all built-in taxonomy rules merged with optional user overrides.
 * @param {import('../../types/models.js').TaggingRulesConfig | null | undefined} [ruleConfig]
 */
export function getBuiltInTaxonomyRuleCatalog(ruleConfig) {
  const disabledSet = new Set((ruleConfig?.disabledBuiltInTags || []).map((t) => String(t).toLowerCase()));
  const extraMap = ruleConfig?.extraKeywordsByTag || {};
  return TAXONOMY_RULES.map((rule) => ({
    id: rule.id,
    tag: rule.tag,
    label: rule.label,
    enabled: !disabledSet.has(rule.tag),
    defaultKeywords: extractDefaultKeywordsFromRule(rule.pattern),
    extraKeywords: Array.isArray(extraMap[rule.tag]) ? [...extraMap[rule.tag]] : [],
  }));
}

/**
 * Normalizes a single candidate tag into a clean lowercase token (`a-z0-9` + single hyphens),
 * preserving accented Spanish/Italian letters as clean ASCII equivalents (`música` -> `musica`).
 * Returns empty string if the tag is noise or invalid.
 *
 * @param {unknown} rawTag
 * @param {Set<string>} [extraNoiseSet]
 * @returns {string}
 */
export function sanitizeTag(rawTag, extraNoiseSet) {
  if (typeof rawTag !== 'string') return '';
  const cleaned = stripDiacritics(rawTag)
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (cleaned.length < 2 || cleaned.length > 24) return '';
  const spaced = cleaned.replace(/-/g, ' ');
  if (
    NOISE_WORDS.has(cleaned) ||
    NOISE_WORDS.has(spaced) ||
    (extraNoiseSet && (extraNoiseSet.has(cleaned) || extraNoiseSet.has(spaced)))
  ) {
    return '';
  }
  if (/^\d+$/.test(cleaned)) return '';
  return cleaned;
}

/**
 * Deduplicates and sanitizes an array of candidate tags up to `maxTags`.
 * Accepts plain strings or structured `BookTag` items (returning normalized slug strings).
 *
 * @param {Iterable<unknown>} rawTags
 * @param {number} [maxTags]
 * @param {Set<string>} [extraNoiseSet]
 * @returns {string[]}
 */
export function sanitizeTagList(rawTags, maxTags = 8, extraNoiseSet) {
  /** @type {string[]} */
  const out = [];
  /** @type {Set<string>} */
  const seen = new Set();

  for (const item of rawTags) {
    const rawStr =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object' && 'slug' in item
          ? String(/** @type {any} */ (item).slug || '')
          : '';
    const clean = sanitizeTag(rawStr, extraNoiseSet);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxTags) break;
  }
  return out;
}

/**
 * Builds an optional Set of normalized extra noise words from TaggingRulesConfig.
 * @param {import('../../types/models.js').TaggingRulesConfig | null | undefined} ruleConfig
 * @returns {Set<string> | undefined}
 */
function buildExtraNoiseSet(ruleConfig) {
  const list = ruleConfig?.extraNoiseWords;
  if (!Array.isArray(list) || list.length === 0) return undefined;
  return new Set(
    list
      .map((w) => stripDiacritics(String(w || '')).trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Prepares field-separated, fluff-scrubbed matching channels for deterministic local rules.
 * Explicitly excludes `authors` from generic noun matching so author surnames (e.g. "Moon", "Fox", "Star")
 * cannot create spurious thematic tags.
 *
 * @param {{
 *   title?: string,
 *   subtitle?: string,
 *   series?: import('../../types/models.js').BookSeries | string,
 *   seriesName?: string,
 *   subjects?: string[],
 *   categories?: string[],
 *   synopsis?: string,
 *   summary?: string,
 *   description?: string,
 *   edition?: string,
 *   bookNotes?: import('../../types/models.js').BookNote[]
 * }} input
 */
function prepareMatchingChannels(input) {
  const subjectsList = Array.isArray(input.subjects)
    ? input.subjects
    : Array.isArray(input.categories)
      ? input.categories
      : [];
  const subjectsText = stripMarketingFluff(subjectsList.join(' | '), { stripFullFluff: false }).cleaned;

  const seriesStr =
    typeof input.series === 'string'
      ? input.series
      : input.series && typeof input.series === 'object'
        ? String(input.series.name || '')
        : String(input.seriesName || '');

  const titleText = stripMarketingFluff(
    [input.title || '', input.subtitle || '', seriesStr].filter(Boolean).join(' | '),
    { stripFullFluff: false }
  ).cleaned;

  const rawProse = getBookSynopsis(input) || String(input.summary || '');
  const synopsisScrubbed = stripMarketingFluff(rawProse, { stripFullFluff: true });

  const noteTexts = Array.isArray(input.bookNotes)
    ? input.bookNotes.map((n) => n?.text || '').filter(Boolean)
    : [];
  const rawNotes = [...noteTexts, input.edition || ''].filter(Boolean).join(' ');
  const notesScrubbed = stripMarketingFluff(rawNotes, { stripFullFluff: true });

  return {
    subjectsText,
    titleText,
    synopsisText: synopsisScrubbed.cleaned,
    notesText: notesScrubbed.cleaned,
    strippedFluff: Array.from(new Set([...synopsisScrubbed.stripped, ...notesScrubbed.stripped])),
  };
}

/**
 * Runs a single RegExp safely with global matching and returns distinct lowercased matched tokens.
 * @param {RegExp} re
 * @param {string} text
 * @returns {string[]}
 */
function collectMatchedTerms(re, text) {
  if (!text) return [];
  const globalRe = new RegExp(re.source, 'gi');
  return Array.from(
    new Set(
      Array.from(text.matchAll(globalRe))
        .map((m) => m[0].replace(/\s+/g, ' ').trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

/**
 * Evaluates all built-in + custom rules across weighted metadata channels and returns
 * structured rule hits + provenance-rich `BookTag[]`.
 *
 * Weighting:
 * - `subjects`: weight 3 (`confidence: 'high'`)
 * - `title` / `subtitle` / `series`: weight 3 (`confidence: 'high'`)
 * - `synopsis` (after `stripMarketingFluff`): weight 1 (`confidence: 'medium'`, or `'high'` if >= 2 hits)
 * - `notes` / `edition` (after `stripMarketingFluff`): weight 1 (`confidence: 'medium'`)
 *
 * @param {{
 *   title?: string,
 *   subtitle?: string,
 *   authors?: string[],
 *   series?: import('../../types/models.js').BookSeries | string,
 *   seriesName?: string,
 *   subjects?: string[],
 *   categories?: string[],
 *   synopsis?: string,
 *   summary?: string,
 *   description?: string,
 *   edition?: string,
 *   bookNotes?: import('../../types/models.js').BookNote[],
 *   existingTags?: Array<import('../../types/models.js').BookTag | string>,
 *   maxTags?: number,
 *   taggingRules?: import('../../types/models.js').TaggingRulesConfig,
 *   separateCategories?: boolean
 * }} input
 * @returns {{
 *   tags: import('../../types/models.js').BookTag[],
 *   tagSlugs: string[],
 *   ruleHits: Array<{
 *     ruleId: string,
 *     tag: string,
 *     label: string,
 *     source: 'builtin' | 'custom',
 *     field: 'subjects' | 'title' | 'synopsis' | 'notes',
 *     weight: number,
 *     confidence: import('../../types/models.js').BookTagConfidence,
 *     matchedTerms: string[],
 *     enabled: boolean
 *   }>,
 *   strippedFluff: string[]
 * }}
 */
export function evaluateLocalRules(input) {
  const maxTags = input.maxTags || 14;
  const subjects = Array.isArray(input.subjects)
    ? input.subjects
    : Array.isArray(input.categories)
      ? input.categories
      : [];
  const ruleConfig = input.taggingRules;
  const extraNoiseSet = buildExtraNoiseSet(ruleConfig);
  const disabledSet = new Set(
    (ruleConfig?.disabledBuiltInTags || []).map((t) => String(t || '').toLowerCase())
  );
  const extraKeywordsMap = ruleConfig?.extraKeywordsByTag || {};
  const customRules = Array.isArray(ruleConfig?.customRules) ? ruleConfig.customRules : [];

  const channels = prepareMatchingChannels(input);
  /** @type {Array<{ key: 'subjects' | 'title' | 'synopsis' | 'notes', text: string, weight: number, isProse: boolean }>} */
  const channelDefs = [
    { key: 'subjects', text: channels.subjectsText, weight: 3, isProse: false },
    { key: 'title', text: channels.titleText, weight: 3, isProse: false },
    { key: 'synopsis', text: channels.synopsisText, weight: 1, isProse: true },
    { key: 'notes', text: channels.notesText, weight: 1, isProse: true },
  ];

  /** @type {Array<{ ruleId: string, tag: string, label: string, source: 'builtin' | 'custom', field: 'subjects' | 'title' | 'synopsis' | 'notes', weight: number, confidence: import('../../types/models.js').BookTagConfidence, matchedTerms: string[], enabled: boolean }>} */
  const ruleHits = [];
  /** @type {Map<string, { score: number, label: string, primaryField: string, primaryToken: string, ruleId: string, confidence: import('../../types/models.js').BookTagConfidence }>} */
  const matchedByTag = new Map();

  for (const rule of TAXONOMY_RULES) {
    const enabled = !disabledSet.has(rule.tag);
    const extraKeywords = extraKeywordsMap[rule.tag];
    const extraRe = extraKeywords ? buildSafeKeywordRegex(extraKeywords) : null;

    let bestScore = 0;
    let totalScore = 0;
    /** @type {'subjects' | 'title' | 'synopsis' | 'notes'} */
    let primaryField = 'synopsis';
    let primaryToken = '';

    for (const ch of channelDefs) {
      if (!ch.text) continue;
      const pattern =
        ch.key === 'subjects' && rule.subjectPattern
          ? rule.subjectPattern
          : ch.isProse && rule.prosePattern
            ? rule.prosePattern
            : rule.pattern;
      const builtInTerms = collectMatchedTerms(pattern, ch.text);
      const extraTerms = extraRe ? collectMatchedTerms(extraRe, ch.text) : [];
      const combined = Array.from(new Set([...builtInTerms, ...extraTerms]));
      if (combined.length === 0) continue;

      const hitConfidence = ch.weight >= 3 || combined.length >= 2 ? 'high' : 'medium';
      ruleHits.push({
        ruleId: rule.id,
        tag: rule.tag,
        label: rule.label,
        source: 'builtin',
        field: ch.key,
        weight: ch.weight,
        confidence: hitConfidence,
        matchedTerms: combined.slice(0, 6),
        enabled,
      });

      if (enabled) {
        totalScore += ch.weight + (combined.length > 1 ? 1 : 0);
        if (ch.weight > bestScore || !primaryToken) {
          bestScore = ch.weight;
          primaryField = ch.key;
          primaryToken = combined[0];
        }
      }
    }

    if (enabled && totalScore > 0) {
      const slug = sanitizeTag(rule.tag, extraNoiseSet);
      if (slug) {
        matchedByTag.set(slug, {
          score: totalScore,
          label: rule.label,
          primaryField,
          primaryToken,
          ruleId: rule.id,
          confidence: bestScore >= 3 || totalScore >= 2 ? 'high' : 'medium',
        });
      }
    }
  }

  for (const customRule of customRules) {
    if (!customRule || !customRule.tag || !Array.isArray(customRule.keywords)) continue;
    const customRe = buildSafeKeywordRegex(customRule.keywords);
    if (!customRe) continue;
    const slug = sanitizeTag(customRule.tag, extraNoiseSet);
    if (!slug) continue;

    const ruleId = `rule:custom:${slug}`;
    let totalScore = 0;
    let bestScore = 0;
    /** @type {'subjects' | 'title' | 'synopsis' | 'notes'} */
    let primaryField = 'synopsis';
    let primaryToken = '';

    for (const ch of channelDefs) {
      if (!ch.text) continue;
      const terms = collectMatchedTerms(customRe, ch.text);
      if (terms.length === 0) continue;
      const hitConfidence = ch.weight >= 3 || terms.length >= 2 ? 'high' : 'medium';
      ruleHits.push({
        ruleId,
        tag: slug,
        label: humanizeTagSlug(slug),
        source: 'custom',
        field: ch.key,
        weight: ch.weight,
        confidence: hitConfidence,
        matchedTerms: terms.slice(0, 6),
        enabled: true,
      });
      totalScore += ch.weight;
      if (ch.weight > bestScore || !primaryToken) {
        bestScore = ch.weight;
        primaryField = ch.key;
        primaryToken = terms[0];
      }
    }

    if (totalScore > 0 && !matchedByTag.has(slug)) {
      matchedByTag.set(slug, {
        score: totalScore,
        label: humanizeTagSlug(slug),
        primaryField,
        primaryToken,
        ruleId,
        confidence: bestScore >= 3 || totalScore >= 2 ? 'high' : 'medium',
      });
    }
  }

  // Convert rule matches sorted by weighted score (highest-signal subject/title hits first)
  /** @type {import('../../types/models.js').BookTag[]} */
  const ruleTags = Array.from(matchedByTag.entries())
    .sort((a, b) => b[1].score - a[1].score)
    .map(([slug, info]) => ({
      slug,
      label: info.label,
      source: 'rule',
      detail: `${info.ruleId} (${info.primaryField}: "${info.primaryToken}")`,
      confidence: info.confidence,
    }));

  // Optional clean subject-token fallback when not separating raw subjects cleanly
  /** @type {import('../../types/models.js').BookTag[]} */
  const subjectExtras = [];
  if (!input.separateCategories) {
    for (const rawSubject of subjects) {
      const parts = String(rawSubject).split(/[\/—–,;:|]/);
      for (const part of parts) {
        const clean = sanitizeTag(part, extraNoiseSet);
        if (clean && clean.split('-').length <= 2 && !matchedByTag.has(clean)) {
          subjectExtras.push({
            slug: clean,
            label: humanizeTagSlug(clean),
            source: 'rule',
            detail: `rule:subject-token ("${part.trim().slice(0, 40)}")`,
            confidence: 'medium',
          });
        }
      }
    }
  }

  const existingNormalized = normalizeBookTags(input.existingTags || [], {
    defaultSource: 'manual',
    maxTags: maxTags + 6,
  }).filter((t) => Boolean(sanitizeTag(t.slug, extraNoiseSet)));

  const merged = mergeStructuredBookTags(existingNormalized, [...ruleTags, ...subjectExtras], {
    maxTags,
  });

  return {
    tags: merged,
    tagSlugs: getBookTagSlugs({ tags: merged }),
    ruleHits,
    strippedFluff: channels.strippedFluff,
  };
}

/**
 * Extracts structured `BookTag[]` from metadata + prose with field weighting & fluff scrubbing.
 * @param {Parameters<typeof evaluateLocalRules>[0]} input
 * @returns {import('../../types/models.js').BookTag[]}
 */
export function inferLocalStructuredTags(input) {
  return evaluateLocalRules(input).tags;
}

/**
 * Extracts normalized children's theme tag slugs from title, subjects, series, and summary prose.
 *
 * @param {Parameters<typeof evaluateLocalRules>[0]} input
 * @returns {string[]}
 */
export function inferLocalTopicTags(input) {
  return evaluateLocalRules(input).tagSlugs;
}

/**
 * Refines age range (`ageMin`, `ageMax`) and `readingStage` using explicit text cues (EN/ES/IT)
 * and format without inventing unverified age/stage defaults.
 *
 * @param {{
 *   hints?: string[],
 *   pageCount?: number,
 *   format?: import('../../types/models.js').BookFormat,
 *   fallbackAgeMin?: number,
 *   fallbackAgeMax?: number,
 *   fallbackStage?: import('../../types/models.js').ReadingStage,
 *   autoInferAgeRange?: boolean
 * }} input
 * @returns {{ ageMin?: number, ageMax?: number, readingStage?: import('../../types/models.js').ReadingStage }}
 */
export function inferAgeAndStageFromSignals(input) {
  const joined = stripDiacritics((input.hints || []).join(' ')).toLowerCase();
  const format = input.format;
  const allowHeuristicAges = input.autoInferAgeRange === true;

  // Check explicit "ages X-Y", "de X a Y años", "da X a Y anni", "X-Y anni", or "0+" / "3+" / "+3 años" cues
  const explicitRange =
    joined.match(/\bages?\s*(\d{1,2})\s*(?:[-–—]|to)\s*(\d{1,2})\b/i) ||
    joined.match(/\b(?:de|da)\s*(\d{1,2})\s*(?:a|[-–—])\s*(\d{1,2})\s*(?:anos|anni)\b/i) ||
    joined.match(/\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*(?:anos|anni)\b/i);

  const explicitPlus = !explicitRange
    ? joined.match(/\b(?:ages?|edad|eta|from|desde|da)\s*\+?\s*(\d{1,2})\s*\+(?:\s*(?:yrs?|years?|anos|anni))?/i) ||
      joined.match(/(?:^|[\s(\/·,])(\d{1,2})\s*\+(?:\s*(?:yrs?|years?|anos|anni))?(?=$|[\s).,;\/])/i) ||
      joined.match(/\b\+(\d{1,2})\s*(?:anos|anni|yrs?|years?)\b/i)
    : null;

  let explicitMin = explicitRange ? Math.max(0, Math.min(18, Number(explicitRange[1]))) : null;
  let explicitMax = explicitRange ? Math.max(1, Math.min(99, Number(explicitRange[2]))) : null;

  if (explicitPlus && Number.isFinite(Number(explicitPlus[1]))) {
    const plusVal = Math.max(0, Math.min(18, Number(explicitPlus[1])));
    explicitMin = plusVal;
    explicitMax = 99;
  }

  /** @type {import('../../types/models.js').ReadingStage | undefined} */
  let readingStage;
  if (input.fallbackStage && VALID_READING_STAGES.has(input.fallbackStage)) {
    readingStage = input.fallbackStage;
  } else if (
    format === 'board-book' ||
    /\b(board\s*book|primera infancia|libro de carton|todo carton|cartonato)\b/.test(joined)
  ) {
    readingStage = 'board-toddler';
  } else if (
    /\b(middle grade|chapter book|ages?\s*8-12|ages?\s*9-12|novela infantil|narrativa juvenil)\b/.test(
      joined
    )
  ) {
    readingStage = 'chapter-book';
  } else if (
    /\b(early reader|beginning reader|beginner books|i can read|step into reading|level\s*[123]\s*reader|ages?\s*5-8|ages?\s*6-8|primeros lectores|prime letture)\b/.test(
      joined
    )
  ) {
    readingStage = 'early-reader';
  } else if (explicitMin !== null && explicitMax !== null && explicitMax >= explicitMin) {
    if (explicitMax <= 3 || (explicitMax >= 99 && explicitMin <= 1)) readingStage = 'board-toddler';
    else if (explicitMin >= 8) readingStage = 'chapter-book';
    else if (explicitMin >= 5) readingStage = 'early-reader';
    else readingStage = 'picture-book';
  }

  if (explicitMin !== null && explicitMax !== null && explicitMax >= explicitMin) {
    return {
      ageMin: explicitMin,
      ageMax: explicitMax,
      ...(readingStage ? { readingStage } : {}),
    };
  }

  if (
    typeof input.fallbackAgeMin === 'number' &&
    typeof input.fallbackAgeMax === 'number'
  ) {
    return {
      ageMin: input.fallbackAgeMin,
      ageMax: Math.max(input.fallbackAgeMin, input.fallbackAgeMax),
      ...(readingStage ? { readingStage } : {}),
    };
  }

  if (!allowHeuristicAges) {
    return {
      ageMin: undefined,
      ageMax: undefined,
      ...(readingStage ? { readingStage } : {}),
    };
  }

  if (readingStage === 'board-toddler') {
    return { ageMin: 1, ageMax: 4, readingStage };
  }
  if (readingStage === 'chapter-book') {
    return { ageMin: 7, ageMax: 11, readingStage };
  }
  if (readingStage === 'early-reader') {
    return { ageMin: 5, ageMax: 8, readingStage };
  }
  if (readingStage === 'picture-book') {
    return { ageMin: 3, ageMax: 7, readingStage };
  }
  return { ageMin: undefined, ageMax: undefined };
}

/**
 * Generates a concise, parent-friendly reading level and read-aloud pacing hint.
 *
 * @param {{
 *   readingStage?: import('../../types/models.js').ReadingStage,
 *   format?: import('../../types/models.js').BookFormat,
 *   pageCount?: number,
 *   tags?: Array<import('../../types/models.js').BookTag | string>,
 *   textCorpus?: string
 * }} input
 * @returns {string}
 */
export function inferReadingLevelHint(input) {
  if (!input.readingStage) return '';
  const tags = new Set(
    (input.tags || []).map((t) => (typeof t === 'string' ? t : normalizeTagSlugValue(t?.slug || '')))
  );
  const corpus = stripDiacritics(input.textCorpus || '').toLowerCase();
  const pages = input.pageCount && input.pageCount > 0 ? input.pageCount : undefined;
  const hasRhyme = tags.has('rhyme') || /\b(rhym(e|ing)|rimas?|filastrocche)\b/.test(corpus);
  const isNonfiction =
    tags.has('science') ||
    tags.has('history') ||
    tags.has('inventors') ||
    /\b(true story|biography|nonfiction|biografia|storia vera)\b/.test(corpus);

  switch (input.readingStage) {
    case 'board-toddler': {
      const style = hasRhyme ? 'Rhyming cadence' : 'Durable pages';
      return `Sensory & Lap Read-Aloud · ${style} · ~2–4 min`;
    }
    case 'early-reader': {
      if (isNonfiction) {
        return 'Transitional Early Reader · Narrative nonfiction · ~6–8 min';
      }
      if (hasRhyme) {
        return 'Transitional Early Reader · Rhyming verse · ~5–7 min';
      }
      return 'Transitional Early Reader · Short decodable sentences · ~5–8 min';
    }
    case 'chapter-book': {
      const pageDetail = pages ? `~${pages} pp` : 'Multi-chapter';
      return `Independent or Serialized Read-Aloud · ${pageDetail}`;
    }
    case 'picture-book':
    default: {
      if (pages && pages >= 48) {
        return 'Extended Storytime Read-Aloud · ~8–10 min';
      }
      if (hasRhyme) {
        return 'Storytime Read-Aloud · Rhyming cadence · ~4–6 min';
      }
      if (isNonfiction) {
        return 'Illustrated Nonfiction Read-Aloud · ~6–8 min';
      }
      return 'Storytime Read-Aloud · Rich illustrations · ~5–7 min';
    }
  }
}

/**
 * Enriches a partial or full Book / BookCandidate using purely local deterministic rules.
 * Returns structured `BookTag[]` alongside `tagSlugs` for convenience.
 *
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   authors?: string[],
 *   series?: import('../../types/models.js').BookSeries | string,
 *   seriesName?: string,
 *   format?: import('../../types/models.js').BookFormat,
 *   pageCount?: number,
 *   ageMin?: number,
 *   ageMax?: number,
 *   targetAgeRange?: import('../../types/models.js').TargetAgeRange,
 *   readingStage?: import('../../types/models.js').ReadingStage,
 *   readingLevelHint?: string,
 *   tags?: Array<import('../../types/models.js').BookTag | string>,
 *   synopsis?: string,
 *   summary?: string,
 *   description?: string,
 *   subjects?: string[],
 *   categories?: string[],
 *   edition?: string,
 *   language?: string,
 *   bookNotes?: import('../../types/models.js').BookNote[]
 * }} bookInput
 * @param {{
 *   maxTags?: number,
 *   preserveExplicitAgeAndStage?: boolean,
 *   taggingRules?: import('../../types/models.js').TaggingRulesConfig,
 *   autoInferAgeRange?: boolean,
 *   separateCategories?: boolean
 * }} [options]
 * @returns {{
 *   tags: import('../../types/models.js').BookTag[],
 *   tagSlugs: string[],
 *   addedTags: import('../../types/models.js').BookTag[],
 *   addedTagSlugs: string[],
 *   ageMin?: number,
 *   ageMax?: number,
 *   targetAgeRange?: import('../../types/models.js').TargetAgeRange,
 *   readingStage?: import('../../types/models.js').ReadingStage,
 *   readingLevelHint: string,
 *   ruleHits: ReturnType<typeof evaluateLocalRules>['ruleHits'],
 *   strippedFluff: string[]
 * }}
 */
export function enrichBookWithLocalRules(bookInput, options = {}) {
  const maxTags = options.maxTags || 14;
  const ruleConfig = options.taggingRules;
  const extraNoiseSet = buildExtraNoiseSet(ruleConfig);
  const existingTags = normalizeBookTags(bookInput.tags || [], {
    defaultSource: 'manual',
    maxTags,
  }).filter((t) => Boolean(sanitizeTag(t.slug, extraNoiseSet)));
  const existingSet = new Set(existingTags.map((t) => t.slug));

  const evaluation = evaluateLocalRules({
    ...bookInput,
    existingTags,
    maxTags,
    taggingRules: ruleConfig,
    separateCategories: Boolean(options.separateCategories),
  });

  let tags = evaluation.tags;
  const proseText = getBookSynopsis(bookInput) || String(bookInput.summary || '');
  const subjectsList = Array.isArray(bookInput.subjects)
    ? bookInput.subjects
    : Array.isArray(bookInput.categories)
      ? bookInput.categories
      : [];
  const hints = [
    bookInput.title || '',
    bookInput.subtitle || '',
    getBookSeriesName(bookInput),
    ...subjectsList,
    proseText,
    ...(Array.isArray(bookInput.bookNotes)
      ? bookInput.bookNotes.map((n) => n?.text || '').filter(Boolean)
      : []),
    bookInput.edition || '',
  ].filter(Boolean);

  const fallbackMin = bookInput.targetAgeRange?.min ?? bookInput.ageMin;
  const fallbackMax = bookInput.targetAgeRange?.max ?? bookInput.ageMax;

  const ageAndStage =
    options.preserveExplicitAgeAndStage &&
    typeof fallbackMin === 'number' &&
    typeof fallbackMax === 'number' &&
    bookInput.readingStage
      ? {
          ageMin: fallbackMin,
          ageMax: Math.max(fallbackMin, fallbackMax),
          readingStage: bookInput.readingStage,
        }
      : inferAgeAndStageFromSignals({
          hints,
          pageCount: bookInput.pageCount,
          format: bookInput.format,
          fallbackAgeMin: fallbackMin,
          fallbackAgeMax: fallbackMax,
          fallbackStage: bookInput.readingStage,
          autoInferAgeRange: options.autoInferAgeRange,
        });

  if (
    tags.length === existingTags.length &&
    tags.length < 3 &&
    (bookInput.format === 'board-book' || ageAndStage.readingStage)
  ) {
    const structuralSlug =
      bookInput.format === 'board-book' || ageAndStage.readingStage === 'board-toddler'
        ? 'toddler-read'
        : ageAndStage.readingStage === 'chapter-book' ||
            ageAndStage.readingStage === 'middle-grade' ||
            ageAndStage.readingStage === 'teen-ya'
          ? 'chapter-read'
          : 'storytime';
    if (!extraNoiseSet || !extraNoiseSet.has(structuralSlug)) {
      tags = mergeStructuredBookTags(
        tags,
        [
          {
            slug: structuralSlug,
            label: humanizeTagSlug(structuralSlug),
            source: 'rule',
            detail: `rule:stage-fallback (${ageAndStage.readingStage || 'board-book'})`,
            confidence: 'medium',
          },
        ],
        { maxTags }
      );
    }
  }

  const tagSlugs = getBookTagSlugs({ tags });
  const addedTags = tags.filter((t) => !existingSet.has(t.slug));
  const addedTagSlugs = addedTags.map((t) => t.slug);

  const readingLevelHint =
    bookInput.readingLevelHint && bookInput.readingLevelHint.trim()
      ? bookInput.readingLevelHint.trim()
      : ageAndStage.readingStage
        ? inferReadingLevelHint({
            readingStage: ageAndStage.readingStage,
            format: bookInput.format,
            pageCount: bookInput.pageCount,
            tags,
            textCorpus: hints.join(' '),
          })
        : '';

  const syncedAge = syncTargetAgeRange(
    bookInput.targetAgeRange,
    ageAndStage.ageMin,
    ageAndStage.ageMax,
    bookInput.targetAgeRange?.source || 'rule'
  );

  return {
    tags,
    tagSlugs,
    addedTags,
    addedTagSlugs,
    ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
    ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(ageAndStage.readingStage ? { readingStage: ageAndStage.readingStage } : {}),
    readingLevelHint,
    ruleHits: evaluation.ruleHits,
    strippedFluff: evaluation.strippedFluff,
  };
}

/**
 * Explains exactly which built-in and custom tagging rules matched on a book/text sample,
 * including matched channel (`subjects` / `title` / `synopsis` / `notes`), rule ID, confidence,
 * and marketing fluff phrases scrubbed before matching.
 * Used by the Settings "Matching Rules & Weights" live tester and Metadata Inspector.
 *
 * @param {{
 *   title?: string,
 *   subtitle?: string,
 *   authors?: string[],
 *   series?: import('../../types/models.js').BookSeries | string,
 *   subjects?: string[],
 *   synopsis?: string,
 *   summary?: string,
 *   format?: import('../../types/models.js').BookFormat,
 *   pageCount?: number,
 *   language?: string
 * }} bookInput
 * @param {import('../../types/models.js').TaggingRulesConfig | null | undefined} [ruleConfig]
 */
export function explainLocalTagMatches(bookInput, ruleConfig) {
  const enriched = enrichBookWithLocalRules(
    {
      title: bookInput.title || '',
      subtitle: bookInput.subtitle,
      authors: bookInput.authors || [],
      series: bookInput.series,
      subjects: bookInput.subjects || [],
      synopsis: bookInput.synopsis || bookInput.summary || '',
      format: bookInput.format,
      pageCount: bookInput.pageCount,
      language: bookInput.language,
    },
    { taggingRules: ruleConfig || undefined }
  );

  return {
    ...enriched,
  };
}
