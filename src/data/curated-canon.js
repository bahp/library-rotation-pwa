/**
 * @fileoverview Bundled starter Discovery Canon matching `/public/curated-canon.json` so
 * discovery & Bunko librarian work immediately offline and in tests even before syncing a remote GitHub canon.
 */

export const DEFAULT_CURATED_CANON_META = Object.freeze({
  "version": 1,
  "name": "Bunko Curated Children's Discovery Canon",
  "description": "Privacy-safe, parent-curated children's book recommendations ready for offline discovery and GitHub sharing.",
  "updatedAt": "2026-12-02T10:42:17.506Z"
});

/** @type {ReadonlyArray<import('../types/models.js').CanonBookEntry>} */
export const DEFAULT_CURATED_CANON_ENTRIES = Object.freeze([
  {
    "id": "canon_9780399214578",
    "title": "Owl Moon",
    "authors": [
      "Jane Yolen",
      "John Schoenherr"
    ],
    "isbn13": "9780399214578",
    "isbn10": "0399214577",
    "publishedYear": 1987,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature",
      "winter",
      "animals",
      "bedtime"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/259420-L.jpg",
    "addedAt": "2026-12-02T10:35:43.392Z"
  },
  {
    "id": "canon_dear_zoo",
    "title": "Dear Zoo",
    "authors": [
      "Rod Campbell"
    ],
    "isbn13": "9781416947370",
    "isbn10": "141694737X",
    "publishedYear": 1982,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 3,
    "language": "english",
    "tags": [
      "animals",
      "interactive",
      "bedtime",
      "classic"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781416947370-L.jpg",
    "whyRecommended": "Crisp lift-the-flap anticipation and rhythmic repetition make toddlers chime in on every animal.",
    "synopsis": "A child writes to the zoo for a pet and tests crated surprises—from an elephant to a grumpy camel—before finding the ideal match."
  },
  {
    "id": "canon_everywhere_babies",
    "title": "Everywhere Babies",
    "authors": [
      "Susan Meyers",
      "Marla Frazee"
    ],
    "isbn13": "9780152053154",
    "isbn10": "0152053158",
    "publishedYear": 2001,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 0,
    "ageMax": 3,
    "language": "english",
    "tags": [
      "family",
      "bedtime",
      "kindness",
      "daily-life"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780152053154-L.jpg",
    "whyRecommended": "Warm rhyming cadences celebrate everyday family caregiving with joyful, observant illustrations.",
    "synopsis": "Diverse families kiss, feed, rock, and play with babies from morning stretch through bedtime."
  },
  {
    "id": "canon_little_blue_truck",
    "title": "Little Blue Truck",
    "authors": [
      "Alice Schertle",
      "Jill McElmurry"
    ],
    "isbn13": "9780547248288",
    "isbn10": "0547248288",
    "publishedYear": 2008,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "seriesName": "Little Blue Truck",
    "tags": [
      "vehicles",
      "animals",
      "kindness",
      "friendship"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780547248288-L.jpg",
    "whyRecommended": "Bouncy animal sounds and a gentle lesson about helping friends out of the mud never lose read-aloud charm.",
    "synopsis": "Friendly Little Blue Truck greets every farm animal until a rushing dump truck gets stuck and needs a neighborly rescue."
  },
  {
    "id": "canon_chicka_chicka_boom_boom",
    "title": "Chicka Chicka Boom Boom",
    "authors": [
      "Bill Martin Jr.",
      "John Archambault",
      "Lois Ehlert"
    ],
    "isbn13": "9781442450707",
    "isbn10": "1442450703",
    "publishedYear": 1989,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "alphabet",
      "music",
      "humor",
      "classic"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781442450707-L.jpg",
    "whyRecommended": "Irresistible rhythmic bounce turns letter recognition into a joyful chant for laps and living rooms.",
    "synopsis": "Every lowercase letter races up the coconut tree until the whole alphabet tumbles down in a bright heap."
  },
  {
    "id": "canon_frog_and_toad_friends",
    "title": "Frog and Toad Are Friends",
    "authors": [
      "Arnold Lobel"
    ],
    "isbn13": "9780064440202",
    "isbn10": "0064440206",
    "publishedYear": 1970,
    "format": "paperback",
    "readingStage": "early-reader",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "seriesName": "Frog and Toad",
    "tags": [
      "friendship",
      "animals",
      "humor",
      "classic"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780064440202-L.jpg",
    "whyRecommended": "Quietly hilarious short chapters capture patient, affectionate friendship that parents enjoy as much as kids.",
    "synopsis": "Five tender vignettes follow devoted friends Frog and Toad through lost buttons, spring awakenings, and waited-for mail."
  },
  {
    "id": "canon_where_is_the_green_sheep",
    "title": "Where Is the Green Sheep?",
    "authors": [
      "Mem Fox",
      "Judy Horacek"
    ],
    "isbn13": "9780152049072",
    "isbn10": "015204907X",
    "publishedYear": 2004,
    "format": "hardcover",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "animals",
      "bedtime",
      "humor",
      "opposites"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780152049072-L.jpg",
    "whyRecommended": "Playful opposites and a whispered final page create the ultimate calming bedtime bridge.",
    "synopsis": "Meet the blue sheep, bath sheep, moon sheep, and swing sheep on a gentle search for the missing green sheep."
  },
  {
    "id": "canon_snail_and_the_whale",
    "title": "The Snail and the Whale",
    "authors": [
      "Julia Donaldson",
      "Axel Scheffler"
    ],
    "isbn13": "9780142405802",
    "isbn10": "0142405809",
    "publishedYear": 2003,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "ocean",
      "adventure",
      "animals",
      "kindness"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780142405802-L.jpg",
    "whyRecommended": "Musical rhyme carries a sweeping ocean voyage while showing how the smallest helper can make the biggest difference.",
    "synopsis": "A tiny sea snail hitches a ride on a humpback whale's tail to explore icebergs, volcanoes, and coral seas."
  },
  {
    "id": "canon_the_gruffalo",
    "title": "The Gruffalo",
    "authors": [
      "Julia Donaldson",
      "Axel Scheffler"
    ],
    "isbn13": "9780142403877",
    "isbn10": "0142403873",
    "publishedYear": 1999,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "seriesName": "The Gruffalo",
    "tags": [
      "animals",
      "nature",
      "humor",
      "adventure"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780142403877-L.jpg",
    "whyRecommended": "Clever mouse outsmarts every woodland predator in crisp rhyming couplets kids soon recite by heart.",
    "synopsis": "A quick-thinking mouse invents a fearsome creature to stroll safely through the deep dark wood—until they actually meet."
  },
  {
    "id": "canon_last_stop_market_street",
    "title": "Last Stop on Market Street",
    "authors": [
      "Matt de la Peña",
      "Christian Robinson"
    ],
    "isbn13": "9780399257742",
    "isbn10": "0399257748",
    "publishedYear": 2015,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "family",
      "kindness",
      "city",
      "gratitude"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780399257742-L.jpg",
    "whyRecommended": "Newbery-winning prose spotlights wonder, community, and beauty in ordinary city bus rides with Grandma.",
    "synopsis": "CJ rides the Sunday bus across town with his vibrant Nana, discovering music, kindness, and neighborhood warmth."
  },
  {
    "id": "canon_drawn_together",
    "title": "Drawn Together",
    "authors": [
      "Minh Lê",
      "Dan Santat"
    ],
    "isbn13": "9781484767603",
    "isbn10": "1484767608",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "family",
      "art",
      "feelings",
      "intergenerational"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781484767603-L.jpg",
    "whyRecommended": "Almost wordless spreads show a boy and grandfather bridging language barriers through shared drawing.",
    "synopsis": "When words fall short between a grandson and his Thai grandfather, their sketchbooks spark an epic world together."
  },
  {
    "id": "canon_rabbit_listened",
    "title": "The Rabbit Listened",
    "authors": [
      "Cori Doerrfeld"
    ],
    "isbn13": "9780735229358",
    "isbn10": "073522935X",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 6,
    "language": "english",
    "tags": [
      "feelings",
      "kindness",
      "animals",
      "bedtime"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780735229358-L.jpg",
    "whyRecommended": "Gentle, deeply reassuring portrait of empathy when big feelings or toppled plans don't need fixing right away.",
    "synopsis": "After Taylor's block castle crashes down, animals offer noisy advice—until Rabbit arrives simply to sit and listen."
  },
  {
    "id": "canon_du_iz_tak",
    "title": "Du Iz Tak?",
    "authors": [
      "Carson Ellis"
    ],
    "isbn13": "9780763665302",
    "isbn10": "0763665304",
    "publishedYear": 2016,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "nature",
      "seasons",
      "humor",
      "wonder"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780763665302-L.jpg",
    "whyRecommended": "Invented insect language invites playful voices and keen close-looking at seasons unfolding around a tiny sprout.",
    "synopsis": "Tiny bugs puzzle over a mysterious green shoot growing, blooming, and transforming across the seasons."
  },
  {
    "id": "canon_we_dont_eat_classmates",
    "title": "We Don't Eat Our Classmates",
    "authors": [
      "Ryan T. Higgins"
    ],
    "isbn13": "9781368003551",
    "isbn10": "1368003559",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "seriesName": "Penelope Rex",
    "tags": [
      "humor",
      "school",
      "friendship",
      "dinosaurs"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781368003551-L.jpg",
    "whyRecommended": "Laugh-out-loud dinosaur comedy gently softens first-day-of-school jitters and practicing empathy.",
    "synopsis": "Young T. rex Penelope Rex learns it's tough making human friends until Walter the classroom goldfish teaches her a bite-sized lesson."
  },
  {
    "id": "canon_the_dot",
    "title": "The Dot",
    "authors": [
      "Peter H. Reynolds"
    ],
    "isbn13": "9780763619619",
    "isbn10": "0763619612",
    "publishedYear": 2003,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "seriesName": "Creatrilogy",
    "tags": [
      "art",
      "creativity",
      "school",
      "confidence"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780763619619-L.jpg",
    "whyRecommended": "Encourages hesitant young makers that even a single brave mark on paper is the start of art.",
    "synopsis": "Vashti insists she can't draw until her teacher frames a single dot and sparks an unexpected burst of creativity."
  },
  {
    "id": "canon_interstellar_cinderella",
    "title": "Interstellar Cinderella",
    "authors": [
      "Deborah Underwood",
      "Meg Hunt"
    ],
    "isbn13": "9781452125329",
    "isbn10": "1452125325",
    "publishedYear": 2015,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "space",
      "inventors",
      "fairy-tale",
      "humor"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781452125329-L.jpg",
    "whyRecommended": "Witty space-age fairy tale where the heroine fixes broken starships with her own socket wrench.",
    "synopsis": "Rocket-repairing Cinderella trades a glass slipper for a toolbox to become the royal chief mechanic."
  },
  {
    "id": "canon_mae_among_stars",
    "title": "Mae Among the Stars",
    "authors": [
      "Roda Ahmed",
      "Stasia Burrington"
    ],
    "isbn13": "9780062651730",
    "isbn10": "0062651730",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "space",
      "stem",
      "biography",
      "wonder"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780062651730-L.jpg",
    "whyRecommended": "Inspiring true story of astronaut Mae Jemison encouraging big childhood curiosity despite doubters.",
    "synopsis": "Young Mae dreams of dancing in space and learns with determination and family support that astronauts start with curiosity."
  },
  {
    "id": "canon_rosie_revere_engineer",
    "title": "Rosie Revere, Engineer",
    "authors": [
      "Andrea Beaty",
      "David Roberts"
    ],
    "isbn13": "9781419708459",
    "isbn10": "1419708457",
    "publishedYear": 2013,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "seriesName": "The Questioneers",
    "tags": [
      "inventors",
      "stem",
      "creativity",
      "perseverance"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781419708459-L.jpg",
    "whyRecommended": "Rollicking rhyme celebrates tinkering and reframes 'flops' as essential first steps for young builders.",
    "synopsis": "Shy tinkerer Rosie designs wild gizmos from attic treasures until Great-Great-Aunt Rose inspires her to build a flying cheese-copter."
  },
  {
    "id": "canon_octonauts_only_lonely_monster",
    "title": "The Octonauts & the Only Lonely Monster",
    "authors": [
      "Meomi"
    ],
    "isbn13": "9780007339099",
    "isbn10": "0007339097",
    "publishedYear": 2006,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "seriesName": "Octonauts",
    "tags": [
      "ocean",
      "adventure",
      "animals",
      "friendship"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780007339099-L.jpg",
    "whyRecommended": "Lively graphic-style ocean spreads delight sea-creature fans with gentle teamwork and discovery.",
    "synopsis": "Captain Barnacles and the Octonauts dive deep to help a lonely giant squid find others like himself."
  },
  {
    "id": "canon_mercy_watson_toast",
    "title": "Mercy Watson to the Rescue",
    "authors": [
      "Kate DiCamillo",
      "Chris Van Dusen"
    ],
    "isbn13": "9780763622701",
    "isbn10": "0763622702",
    "publishedYear": 2005,
    "format": "hardcover",
    "readingStage": "early-reader",
    "ageMin": 5,
    "ageMax": 9,
    "language": "english",
    "seriesName": "Mercy Watson",
    "tags": [
      "animals",
      "humor",
      "adventure",
      "chapter-opener"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780763622701-L.jpg",
    "whyRecommended": "Glossy gouache art and breezy short chapters build bridge-reader confidence with nonstop buttered-toast laughs.",
    "synopsis": "Porcine wonder Mercy Watson seeks late-night hot buttered toast and accidentally triggers a hilarious neighborhood rescue."
  },
  {
    "id": "canon_zoey_sassafras_dragons",
    "title": "Dragons and Marshmallows",
    "authors": [
      "Asia Citro",
      "Marion Lindsay"
    ],
    "isbn13": "9781943147090",
    "isbn10": "1943147094",
    "publishedYear": 2017,
    "format": "paperback",
    "readingStage": "early-reader",
    "ageMin": 6,
    "ageMax": 10,
    "language": "english",
    "seriesName": "Zoey and Sassafras",
    "tags": [
      "stem",
      "magic",
      "animals",
      "inventors"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781943147090-L.jpg",
    "whyRecommended": "Mixes magical creatures with real scientific hypothesis testing—ideal first chapter book for curious thinkers.",
    "synopsis": "Zoey discovers she can see backyard magical creatures and uses the scientific method to nurse a sick baby dragon."
  },
  {
    "id": "canon_kingdom_of_wrenly",
    "title": "The Lost Stone",
    "authors": [
      "Jordan Quinn",
      "Robert McPhillips"
    ],
    "isbn13": "9781481404556",
    "isbn10": "1481404555",
    "publishedYear": 2014,
    "format": "paperback",
    "readingStage": "early-reader",
    "ageMin": 5,
    "ageMax": 9,
    "language": "english",
    "seriesName": "The Kingdom of Wrenly",
    "tags": [
      "adventure",
      "magic",
      "friendship",
      "fantasy"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781481404556-L.jpg",
    "whyRecommended": "Fast-paced fantasy chapters with generous line art help newly independent readers breeze through a whole quest.",
    "synopsis": "Prince Lucas and Clara search the enchanting islands of Wrenly—from dragons to fairies—to find the Queen's missing emerald."
  },
  {
    "id": "canon_wild_robot",
    "title": "The Wild Robot",
    "authors": [
      "Peter Brown"
    ],
    "isbn13": "9780316381994",
    "isbn10": "0316381993",
    "publishedYear": 2016,
    "format": "hardcover",
    "readingStage": "chapter-book",
    "ageMin": 7,
    "ageMax": 11,
    "language": "english",
    "seriesName": "The Wild Robot",
    "tags": [
      "nature",
      "animals",
      "inventors",
      "adventure"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780316381994-L.jpg",
    "whyRecommended": "Short, luminous chapters pair wilderness survival and empathy in an unforgettable family read-aloud.",
    "synopsis": "Shipwrecked robot Roz activates alone on a wild island, gradually learning animal languages and becoming an unlikely mother."
  },
  {
    "id": "canon_charlottes_web",
    "title": "Charlotte's Web",
    "authors": [
      "E. B. White",
      "Garth Williams"
    ],
    "isbn13": "9780064400558",
    "isbn10": "0064400557",
    "publishedYear": 1952,
    "format": "paperback",
    "readingStage": "chapter-book",
    "ageMin": 7,
    "ageMax": 11,
    "language": "english",
    "tags": [
      "animals",
      "friendship",
      "seasons",
      "classic"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780064400558-L.jpg",
    "whyRecommended": "Timeless prose about devotion, seasons on the farm, and words that save a friend.",
    "synopsis": "A clever barn spider weaves miraculous words into her web to protect Wilbur the pig and teach the farm about friendship."
  },
  {
    "id": "canon_leonora_bolt",
    "title": "Leonora Bolt: Secret Inventor",
    "authors": [
      "Lucy Brandt",
      "Gladys Jose"
    ],
    "isbn13": "9780593484364",
    "isbn10": "0593484363",
    "publishedYear": 2022,
    "format": "paperback",
    "readingStage": "chapter-book",
    "ageMin": 6,
    "ageMax": 10,
    "language": "english",
    "seriesName": "Leonora Bolt",
    "tags": [
      "inventors",
      "humor",
      "adventure",
      "stem"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780593484364-L.jpg",
    "whyRecommended": "Zany lighthouse inventions and a plucky heroine make transitioning into longer chapter books pure fun.",
    "synopsis": "Secret inventor Leonora builds brilliant gadgets on Crabby Island until she has to rescue her creations from sneaky Uncle Luther."
  },
  {
    "id": "canon_el_monstruo_de_colores",
    "title": "El monstruo de colores",
    "authors": [
      "Anna Llenas"
    ],
    "isbn13": "9788494563331",
    "isbn10": "8494563335",
    "publishedYear": 2012,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 2,
    "ageMax": 6,
    "language": "spanish",
    "tags": [
      "feelings",
      "colors",
      "bedtime",
      "family"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9788494563331-L.jpg",
    "whyRecommended": "Beloved Spanish emotional-literacy picture book helping little readers sort joy, calm, anger, and sadness by color.",
    "synopsis": "El monstruo se ha hecho un lío con sus emociones y, con ayuda de una amiga, aprende a poner cada sentimiento en su frasco."
  },
  {
    "id": "canon_donde_viven_los_monstruos",
    "title": "Donde viven los monstruos",
    "authors": [
      "Maurice Sendak"
    ],
    "isbn13": "9788494408939",
    "isbn10": "8494408933",
    "publishedYear": 1963,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "adventure",
      "imagination",
      "bedtime",
      "classic"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9788494408939-L.jpg",
    "whyRecommended": "Iconic Spanish edition honoring wild imagination while always landing safely home to a warm supper.",
    "synopsis": "Max navega a través de días y noches hasta la tierra de los monstruos, donde manda en una gran fiesta antes de volver a casa."
  },
  {
    "id": "canon_nina_oceanography",
    "title": "Shark Lady: The True Story of How Eugenie Clark Became the Ocean's Most Fearless Scientist",
    "authors": [
      "Jess Keating",
      "Marta Álvarez Miguéns"
    ],
    "isbn13": "9781492642046",
    "isbn10": "1492642045",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "ocean",
      "stem",
      "biography",
      "animals"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781492642046-L.jpg",
    "whyRecommended": "Turns ocean wonder into scientific courage with rich illustrations and back-matter shark facts.",
    "synopsis": "Young Eugenie falls in love with sharks at the aquarium and grows up to prove they are smart, graceful creatures worth studying."
  },
  {
    "id": "canon_percy_jackson_lightning_thief",
    "title": "The Lightning Thief",
    "authors": [
      "Rick Riordan"
    ],
    "isbn13": "9780786838653",
    "isbn10": "0786838655",
    "publishedYear": 2005,
    "format": "paperback",
    "readingStage": "middle-grade",
    "ageMin": 9,
    "ageMax": 13,
    "language": "english",
    "seriesName": "Percy Jackson & the Olympians",
    "tags": [
      "adventure",
      "mythology",
      "humor",
      "friendship"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780786838653-L.jpg",
    "whyRecommended": "Irresistible first-person humor and fast mythology quests pull reluctant middle-grade readers right in.",
    "synopsis": "Twelve-year-old Percy discovers Greek gods are real—and he has ten days to recover Zeus's stolen lightning bolt."
  },
  {
    "id": "canon_9781665940740",
    "title": "You Are Not Sleepy!",
    "authors": [
      "Mark Teague"
    ],
    "isbn13": "9781665940740",
    "isbn10": "1665940743",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "bedtime"
    ],
    "coverUrl": "https://books.google.com/books/content?id=UvkhEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-16T19:55:53.405Z"
  },
  {
    "id": "canon_9781405258166",
    "title": "How to Keep a Boy as a Pet",
    "authors": [
      "Diane Messidoro"
    ],
    "isbn13": "9781405258166",
    "isbn10": "1405258160",
    "publishedYear": 2012,
    "format": "hardcover",
    "readingStage": "teen-ya",
    "ageMin": 12,
    "ageMax": 17,
    "language": "english",
    "tags": [
      "friendship"
    ],
    "coverUrl": "https://books.google.com/books/content?id=sDb_ygAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:08:30.812Z"
  },
  {
    "id": "canon_9780572032111",
    "title": "Zen Therapy",
    "authors": [
      "Robert Milton Anthony"
    ],
    "isbn13": "9780572032111",
    "isbn10": "0572032110",
    "publishedYear": 2006,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "adventure",
      "spiritual-life",
      "zen-meditations"
    ],
    "coverUrl": "https://books.google.com/books/content?id=-1HYAAAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:51.019Z"
  },
  {
    "id": "canon_9780552149518",
    "title": "The Da Vinci Code",
    "authors": [
      "Dan Brown"
    ],
    "isbn13": "9780552149518",
    "isbn10": "0552149519",
    "publishedYear": 2004,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "bedtime",
      "history",
      "adventure",
      "art-music",
      "suspense-thriller",
      "spiritual-fiction",
      "hieros-gamos",
      "holy-grail"
    ],
    "coverUrl": "https://books.google.com/books/content?id=WNvKHnZHY-AC&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:41.536Z"
  },
  {
    "id": "canon_9780199239627",
    "title": "Oxford Handbook of Women's Health Nursing",
    "authors": [
      "Sunanda Gupta",
      "Debra Holloway",
      "Ali Kubba"
    ],
    "isbn13": "9780199239627",
    "isbn10": "0199239622",
    "publishedYear": 2009,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=1v1wPgAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:34.951Z"
  },
  {
    "id": "canon_9780199215683",
    "title": "Child Health",
    "authors": [
      "Francoise van Dorp",
      "Chantal Simon"
    ],
    "isbn13": "9780199215683",
    "isbn10": "0199215685",
    "publishedYear": 2007,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "family"
    ],
    "coverUrl": "https://books.google.com/books/content?id=2Ru2Leteck0C&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:29.865Z"
  },
  {
    "id": "canon_9780702044526",
    "title": "Nursing Calculations",
    "authors": [
      "J. D. Gatford",
      "Nicole Phillips",
      "John D. Gatford"
    ],
    "isbn13": "9780702044526",
    "isbn10": "0702044520",
    "publishedYear": 2011,
    "format": "paperback",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "mathematics"
    ],
    "coverUrl": "https://books.google.com/books/content?id=waz5kQAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:24.651Z"
  },
  {
    "id": "canon_9780702045868",
    "title": "Survival Guide to Midwifery",
    "authors": [
      "Diane M. Fraser",
      "Margaret A. Cooper",
      "Diane Fraser"
    ],
    "isbn13": "9780702045868",
    "isbn10": "0702045861",
    "publishedYear": 2012,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=5YzLygAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:19.454Z"
  },
  {
    "id": "canon_9781408726600",
    "title": "Verity",
    "authors": [
      "Colleen Hoover"
    ],
    "isbn13": "9781408726600",
    "isbn10": "1408726602",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "suspense-fiction",
      "family",
      "romance",
      "contemporary",
      "suspense"
    ],
    "coverUrl": "https://books.google.com/books/content?id=0TbUzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:12.021Z"
  },
  {
    "id": "canon_9781903230152",
    "title": "Crazy Tricks and Crafty Challenges",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9781903230152",
    "isbn10": "1903230152",
    "publishedYear": 2006,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "fairy-tales",
      "magic-tricks",
      "tricks"
    ],
    "coverUrl": "https://books.google.com/books/content?id=GfxpPQAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:07:06.387Z"
  },
  {
    "id": "canon_9781847370297",
    "title": "The Secret",
    "authors": [
      "Rhonda Byrne"
    ],
    "isbn13": "9781847370297",
    "isbn10": "1847370292",
    "publishedYear": 2006,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "counting",
      "adventure",
      "success",
      "happiness"
    ],
    "coverUrl": "https://books.google.com/books/content?id=lqnXjgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:06:58.252Z"
  },
  {
    "id": "canon_9780141033570",
    "title": "Thinking, Fast and Slow",
    "authors": [
      "Daniel Kahneman"
    ],
    "isbn13": "9780141033570",
    "isbn10": "0141033576",
    "publishedYear": 2011,
    "format": "paperback",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "feelings",
      "intuition",
      "reasoning",
      "decision-making",
      "thinking",
      "creativity"
    ],
    "coverUrl": "https://books.google.com/books/content?id=AV9x8XakdV0C&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:06:14.671Z"
  },
  {
    "id": "canon_9780008544539",
    "title": "The List",
    "authors": [
      "Yomi Adegoke"
    ],
    "isbn13": "9780008544539",
    "isbn10": "0008544530",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "family",
      "family-relationships",
      "thrillers"
    ],
    "coverUrl": "https://books.google.com/books/content?id=wuIM0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:06:10.441Z"
  },
  {
    "id": "canon_9780552159739",
    "title": "Digital Fortress",
    "authors": [
      "Dan Brown"
    ],
    "isbn13": "9780552159739",
    "isbn10": "0552159735",
    "publishedYear": 2009,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "techno-thriller",
      "supercomputers"
    ],
    "coverUrl": "https://books.google.com/books/content?id=fKeIswEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-14T08:05:50.128Z"
  },
  {
    "id": "canon_9782374931746",
    "title": "La maison du yato",
    "authors": [
      "Keiji Yatsuo"
    ],
    "isbn13": "9782374931746",
    "isbn10": "2374931749",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "french",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9782374931746-L.jpg?default=false",
    "addedAt": "2026-11-13T22:47:04.286Z"
  },
  {
    "id": "canon_9786267430101",
    "title": "Hulot Goes to School",
    "authors": [
      "Juliette Lagrange",
      "拉格朗日"
    ],
    "isbn13": "9786267430101",
    "isbn10": "6267430103",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "chinese",
    "tags": [
      "animals",
      "feelings",
      "family",
      "art-music",
      "bashfulness"
    ],
    "coverUrl": "https://books.google.com/books/content?id=jsHw0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-13T22:45:17.297Z"
  },
  {
    "id": "canon_9788414031803",
    "title": "Espíritus y criaturas de Japón",
    "authors": [
      "Lafcadio Hearn"
    ],
    "isbn13": "9788414031803",
    "isbn10": "8414031803",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/id/11119144-M.jpg",
    "addedAt": "2026-11-13T22:37:55.352Z"
  },
  {
    "id": "canon_9791387614072",
    "title": "Guille detective y el huevo desaparecido",
    "authors": [
      "Susanna Isern"
    ],
    "isbn13": "9791387614072",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "animals",
      "nature",
      "boys"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9791387614072-L.jpg?default=false",
    "addedAt": "2026-11-13T22:36:09.721Z"
  },
  {
    "id": "canon_9791387614294",
    "title": "Guille detective y el robo de los pastelitos tropicales",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9791387614294",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9791387614294-L.jpg?default=false",
    "addedAt": "2026-11-13T22:36:06.477Z"
  },
  {
    "id": "canon_9781917768887",
    "title": "Believe: A World Where Magic Still Hides: Over 100 Fantastical Beasts!",
    "authors": [
      "Catherine Doyle"
    ],
    "isbn13": "9781917768887",
    "isbn10": "1917768885",
    "publishedYear": 2026,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 5,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "fairy-tales",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=5n3AEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-13T22:32:17.298Z"
  },
  {
    "id": "canon_9788491066323",
    "title": "Way Home for Wolf",
    "authors": [
      "Rachel Bright"
    ],
    "isbn13": "9788491066323",
    "isbn10": "8491066322",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "catalan, spanish",
    "tags": [
      "animals"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/8444808-M.jpg",
    "addedAt": "2026-11-12T23:36:54.062Z"
  },
  {
    "id": "canon_9781419776939",
    "title": "5-Minute Ocean Stories",
    "authors": [
      "Gabby Dawnay",
      "Mona K"
    ],
    "isbn13": "9781419776939",
    "isbn10": "1419776932",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "chapter-book",
    "ageMin": 7,
    "ageMax": 11,
    "language": "english",
    "tags": [
      "animals",
      "ocean",
      "nature",
      "science",
      "rhyme",
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=poTc0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T23:27:47.817Z"
  },
  {
    "id": "canon_9781419748387",
    "title": "Slow Down: 50 Mindful Moments in Nature",
    "authors": [
      "Rachel Williams"
    ],
    "isbn13": "9781419748387",
    "isbn10": "1419748386",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "chapter-book",
    "ageMin": 7,
    "ageMax": 11,
    "language": "english",
    "tags": [
      "nature",
      "feelings",
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=SblRzQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T23:27:11.422Z"
  },
  {
    "id": "canon_9798887073217",
    "title": "Patience . . .: Discover How the Best Things in Life Take Time",
    "authors": [
      "Rachel Williams"
    ],
    "isbn13": "9798887073217",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "early-reader",
    "ageMin": 5,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "seasons",
      "animals",
      "nature",
      "farm"
    ],
    "coverUrl": "https://books.google.com/books/content?id=dpP2EAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T23:26:10.000Z"
  },
  {
    "id": "canon_9781915569912",
    "title": "Letters from the North Pole: With Five Letters from Santa Claus to Pull Out and Read",
    "authors": [
      "Annie Atkins",
      "Fia Tobig"
    ],
    "isbn13": "9781915569912",
    "isbn10": "1915569915",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "holidays",
      "animals",
      "alphabet",
      "bedtime",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=AvWM0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T23:24:07.414Z"
  },
  {
    "id": "canon_9781250165572",
    "title": "Brown Bear, Brown Bear, What Do You See? / Oso pardo, oso pardo, ¿qué ves ahí? (Bilingual board book - English / Spanish)",
    "authors": [
      "Bill Martin, Jr."
    ],
    "isbn13": "9781250165572",
    "isbn10": "1250165571",
    "publishedYear": 2017,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english, spanish",
    "tags": [
      "animals",
      "colors",
      "counting",
      "classic"
    ],
    "coverUrl": "https://books.google.com/books/content?id=R35EDgAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T22:15:14.483Z"
  },
  {
    "id": "canon_9788491451808",
    "title": "Pajaros En La Cabeza",
    "authors": [
      "Monika Filipina"
    ],
    "isbn13": "9788491451808",
    "isbn10": "8491451803",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "animals",
      "feelings",
      "friendship",
      "history",
      "birds"
    ],
    "coverUrl": "https://books.google.com/books/content?id=0AYItwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T21:31:58.722Z"
  },
  {
    "id": "canon_9780500653494",
    "title": "The House with the Little Red Door",
    "authors": [
      "Grace Easton"
    ],
    "isbn13": "9780500653494",
    "isbn10": "0500653496",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "friendship",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Xxwb0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T21:24:26.467Z"
  },
  {
    "id": "canon_9781408357408",
    "title": "Hello Lighthouse",
    "authors": [
      "Sophie Blackall"
    ],
    "isbn13": "9781408357408",
    "isbn10": "1408357402",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "seasons",
      "adventure",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=9x19DwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Caldecott winner celebrating a faithful lighthouse keeper’s changing seasons by the sea.",
    "addedAt": "2026-11-12T21:22:58.518Z"
  },
  {
    "id": "canon_9781786485076",
    "title": "The World to Come: Stories",
    "authors": [
      "Jim Shepard"
    ],
    "isbn13": "9781786485076",
    "isbn10": "1786485079",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "nature",
      "humor",
      "friendship",
      "family",
      "history"
    ],
    "coverUrl": "https://books.google.com/books/content?id=v1Y_DQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "hidden": true,
    "addedAt": "2026-11-12T21:21:31.466Z"
  },
  {
    "id": "canon_9798384515623",
    "title": "Your Worth Never Wavers: Discover True Beauty as a Girl Made by God",
    "authors": [
      "Laura Wifler"
    ],
    "isbn13": "9798384515623",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=oT6FEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T21:20:41.713Z"
  },
  {
    "id": "canon_9781957891194",
    "title": "Why Not?",
    "authors": [
      "Kobi Yamada"
    ],
    "isbn13": "9781957891194",
    "isbn10": "195789119X",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "bedtime",
      "feelings",
      "friendship",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=xwnVEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T13:41:58.258Z"
  },
  {
    "id": "canon_9798217215348",
    "title": "What Do You Do With a Problem?",
    "authors": [
      "Kobi Yamada"
    ],
    "isbn13": "9798217215348",
    "publishedYear": 2026,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "bedtime",
      "feelings",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=1gQDEgAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Encouraging story helping kids face worries and challenges head-on instead of hiding from them.",
    "addedAt": "2026-11-12T13:40:59.095Z"
  },
  {
    "id": "canon_9781481439794",
    "title": "The Night Gardener: with audio recording",
    "authors": [
      "Terry Fan",
      "Eric Fan"
    ],
    "isbn13": "9781481439794",
    "isbn10": "1481439790",
    "publishedYear": 2016,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "bedtime",
      "family",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=KkLVCQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Dreamy picture book about an orphanage gardener who transforms drab street trees into living sculptures.",
    "addedAt": "2026-11-12T13:40:35.796Z"
  },
  {
    "id": "canon_9788830382640",
    "title": "Tutti i colori del mio amore",
    "authors": [
      "Isabel Otter"
    ],
    "isbn13": "9788830382640",
    "isbn10": "8830382647",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "art-music",
      "animals"
    ],
    "coverUrl": "https://books.google.com/books/content?id=ZJ130QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T09:46:59.360Z"
  },
  {
    "id": "canon_9781783703562",
    "title": "The Colour Monster",
    "authors": [
      "Anna Llenas"
    ],
    "isbn13": "9781783703562",
    "isbn10": "1783703563",
    "publishedYear": 2015,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "feelings",
      "friendship",
      "art-music",
      "emotions"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Mpo9rgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-12T09:46:47.650Z"
  },
  {
    "id": "canon_9781957891606",
    "title": "Caring",
    "authors": [
      "Kobi Yamada"
    ],
    "isbn13": "9781957891606",
    "isbn10": "1957891602",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "holidays",
      "friendship",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=jQ3VEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T22:46:19.784Z"
  },
  {
    "id": "canon_9781970147896",
    "title": "Noticing",
    "authors": [
      "Kobi Yamada",
      "Elise Hurst"
    ],
    "isbn13": "9781970147896",
    "isbn10": "197014789X",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "science",
      "bedtime",
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Q-BWzwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T22:46:18.034Z"
  },
  {
    "id": "canon_9781970147285",
    "title": "Trying",
    "authors": [
      "Kobi Yamada"
    ],
    "isbn13": "9781970147285",
    "isbn10": "1970147288",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "feelings",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Dhe_zQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T22:46:17.502Z"
  },
  {
    "id": "canon_9788419511478",
    "title": "Altres",
    "authors": [
      "Kobi Yamada"
    ],
    "isbn13": "9788419511478",
    "isbn10": "8419511471",
    "publishedYear": 2026,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "catalan",
    "tags": [
      "history"
    ],
    "coverUrl": "https://books.google.com/books/content?id=jYjuEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T22:46:14.918Z"
  },
  {
    "id": "canon_9788484459637",
    "title": "Puede ser: Un cuento sobre tus posibilidades infinitas",
    "authors": [
      "Kobi Yamada",
      "Gabriella Barouch",
      "Nora Steinbrun Cagigal"
    ],
    "isbn13": "9788484459637",
    "isbn10": "8484459632",
    "publishedYear": 2026,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=YcRwQwAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T22:46:07.040Z"
  },
  {
    "id": "canon_9781250185839",
    "title": "Goodbye Autumn, Hello Winter",
    "authors": [
      "Kenard Pak"
    ],
    "isbn13": "9781250185839",
    "isbn10": "1250185831",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "winter",
      "autumn",
      "seasons",
      "animals",
      "nature",
      "family",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=QpUqDwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T21:44:28.472Z"
  },
  {
    "id": "canon_9781499882230",
    "title": "Little Acorn",
    "authors": [
      "Melanie Joyce",
      "IglooBooks"
    ],
    "isbn13": "9781499882230",
    "isbn10": "1499882238",
    "publishedYear": 2017,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "french",
    "tags": [
      "autumn",
      "nature",
      "family"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/9227357-M.jpg",
    "addedAt": "2026-11-09T21:43:31.086Z"
  },
  {
    "id": "canon_9781423653912",
    "title": "Fall Walk, Paperback",
    "authors": [
      "Virginia Brimhall Snow"
    ],
    "isbn13": "9781423653912",
    "isbn10": "1423653912",
    "publishedYear": 2019,
    "format": "paperback",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "winter",
      "autumn",
      "nature",
      "counting",
      "adventure",
      "art-music",
      "leaves"
    ],
    "coverUrl": "https://books.google.com/books/content?id=2JKdEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T21:43:15.922Z"
  },
  {
    "id": "canon_9781913634315",
    "title": "Fletcher and the Falling Leaves",
    "authors": [
      "Julia Rawlinson",
      "Tiphanie Beeke"
    ],
    "isbn13": "9781913634315",
    "isbn10": "1913634310",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "autumn",
      "seasons",
      "nature",
      "humor",
      "feelings"
    ],
    "coverUrl": "https://books.google.com/books/content?id=DdRHEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-09T21:42:54.362Z"
  },
  {
    "id": "canon_9781947165687",
    "title": "Seeds and Trees",
    "authors": [
      "Brandon Walden"
    ],
    "isbn13": "9781947165687",
    "isbn10": "1947165682",
    "publishedYear": 2018,
    "format": "paperback",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature",
      "friendship"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/9196527-M.jpg",
    "addedAt": "2026-11-09T21:42:06.997Z"
  },
  {
    "id": "canon_9780593380635",
    "title": "Emily Winfield Martin's Dreamy & Magical Three-Book Boxed Set, Hardcover",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9780593380635",
    "isbn10": "0593380630",
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "fairy-tales"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9780593380635-L.jpg?default=false",
    "addedAt": "2026-11-08T18:07:49.162Z"
  },
  {
    "id": "canon_9788858017395",
    "title": "I colori delle emozioni. Libro pop-up",
    "authors": [
      "Anna Llenas"
    ],
    "isbn13": "9788858017395",
    "isbn10": "8858017390",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "feelings",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=cU5KMQAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-08T18:07:28.918Z"
  },
  {
    "id": "canon_9798217113378",
    "title": "The Rabbit Listened/El conejo escuchó (Bilingual English-Spanish Edition)",
    "authors": [
      "Cori Doerrfeld"
    ],
    "isbn13": "9798217113378",
    "publishedYear": 2026,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english, spanish",
    "tags": [
      "animals",
      "feelings",
      "friendship"
    ],
    "coverUrl": "https://books.google.com/books/content?id=t2JgEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-07T14:24:47.194Z"
  },
  {
    "id": "canon_9780063598355",
    "title": "Trash Truck",
    "authors": [
      "Max Keane"
    ],
    "isbn13": "9780063598355",
    "isbn10": "0063598353",
    "publishedYear": 2026,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "vehicles",
      "bedtime",
      "friendship",
      "adventure",
      "history"
    ],
    "coverUrl": "https://books.google.com/books/content?id=_pfsEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-07T14:24:22.937Z"
  },
  {
    "id": "canon_9788830310186",
    "title": "Il mare. La mia prima biblioteca. Ediz. a colori",
    "authors": [
      "Giulia Pesavento"
    ],
    "isbn13": "9788830310186",
    "isbn10": "8830310182",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "ocean"
    ],
    "coverUrl": "https://books.google.com/books/content?id=UujtzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-05T20:07:44.626Z"
  },
  {
    "id": "canon_9781960107817",
    "title": "The Sorcerer's Apprentice and Other Timeless Tales",
    "authors": [
      "Julie Harman"
    ],
    "isbn13": "9781960107817",
    "isbn10": "196010781X",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "bedtime"
    ],
    "coverUrl": "https://books.google.com/books/content?id=bscQ0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-04T18:12:00.197Z"
  },
  {
    "id": "canon_9788411821308",
    "title": "Buenas noches, pollo Pepe",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9788411821308",
    "isbn10": "8411821307",
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "bedtime"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9788411821308-L.jpg?default=false",
    "addedAt": "2026-11-04T18:08:45.933Z"
  },
  {
    "id": "canon_9781536248548",
    "title": "Dasher and the Polar Bear",
    "authors": [
      "Matt Tavares"
    ],
    "isbn13": "9781536248548",
    "isbn10": "1536248541",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "christmas",
      "bedtime",
      "friendship",
      "fairy-tales",
      "art-music"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/15132978-M.jpg",
    "addedAt": "2026-11-03T22:32:15.715Z"
  },
  {
    "id": "canon_9781536214901",
    "title": "Dasher",
    "authors": [
      "Matt Tavares"
    ],
    "isbn13": "9781536214901",
    "isbn10": "1536214906",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "winter",
      "feelings",
      "family"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/12010923-M.jpg",
    "addedAt": "2026-11-03T22:32:13.786Z"
  },
  {
    "id": "canon_9780763677336",
    "title": "Red and Lulu",
    "authors": [
      "Matt Tavares"
    ],
    "isbn13": "9780763677336",
    "isbn10": "0763677337",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "holidays",
      "seasons",
      "fairy-tales",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=5HwtDwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T22:30:24.343Z"
  },
  {
    "id": "canon_9781681926421",
    "title": "The Light of Christmas Morning",
    "authors": [
      "Susan Joy Bellavance"
    ],
    "isbn13": "9781681926421",
    "isbn10": "1681926423",
    "publishedYear": 2021,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "christmas",
      "holidays",
      "nature",
      "family"
    ],
    "coverUrl": "https://books.google.com/books/content?id=_sFzzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T22:29:37.472Z"
  },
  {
    "id": "canon_9781782501350",
    "title": "The Three Wise Men",
    "authors": [
      "Loek Koopmans"
    ],
    "isbn13": "9781782501350",
    "isbn10": "1782501355",
    "publishedYear": 2014,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "bedtime",
      "adventure",
      "magi"
    ],
    "coverUrl": "https://books.google.com/books/content?id=J5raoAEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T22:28:17.341Z"
  },
  {
    "id": "canon_9780863157172",
    "title": "The Little Christmas Tree",
    "authors": [
      "Loek Koopmans"
    ],
    "isbn13": "9780863157172",
    "isbn10": "0863157173",
    "publishedYear": 2009,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "holidays",
      "seasons",
      "nature"
    ],
    "coverUrl": "https://books.google.com/books/content?id=HCZZPgAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T22:28:08.914Z"
  },
  {
    "id": "canon_9781783706587",
    "title": "Snow",
    "authors": [
      "Sam Usher"
    ],
    "isbn13": "9781783706587",
    "isbn10": "1783706589",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "winter",
      "animals"
    ],
    "coverUrl": "https://books.google.com/books/content?id=0cvwDQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T22:26:19.366Z"
  },
  {
    "id": "canon_9781782501343",
    "title": "The Tale of Tam Linn",
    "authors": [
      "Lari Don",
      "Philip Longson"
    ],
    "isbn13": "9781782501343",
    "isbn10": "1782501347",
    "publishedYear": 2014,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "family",
      "fairy-tales",
      "folklore"
    ],
    "coverUrl": "https://books.google.com/books/content?id=JutloAEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:32:31.334Z"
  },
  {
    "id": "canon_9781782502524",
    "title": "Secret of the Kelpie",
    "authors": [
      "Lari Don"
    ],
    "isbn13": "9781782502524",
    "isbn10": "1782502521",
    "publishedYear": 2016,
    "format": "paperback",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "feelings",
      "family",
      "fairy-tales",
      "art-music"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10490367-M.jpg",
    "addedAt": "2026-11-03T21:32:08.740Z"
  },
  {
    "id": "canon_9781782504801",
    "title": "The Treasure of the Loch Ness Monster",
    "authors": [
      "Lari Don",
      "Nataea Ilincic"
    ],
    "isbn13": "9781782504801",
    "isbn10": "178250480X",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "vehicles",
      "family",
      "adventure",
      "fairy-tales",
      "food",
      "monsters"
    ],
    "coverUrl": "https://books.google.com/books/content?id=6fE1swEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:31:33.440Z"
  },
  {
    "id": "canon_9781782509622",
    "title": "Celtic Folk and Fairy Tales: Magical Stories from Scotland, Ireland, Wales, Cornwall, the Isle of Man and Brittany",
    "authors": [
      "Lari Don",
      "Elise Carmichael"
    ],
    "isbn13": "9781782509622",
    "isbn10": "1782509623",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=958d0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:30:29.275Z"
  },
  {
    "id": "canon_9781782506478",
    "title": "The Legend of the First Unicorn",
    "authors": [
      "Lari Don"
    ],
    "isbn13": "9781782506478",
    "isbn10": "1782506470",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=BCWZzAEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:29:48.344Z"
  },
  {
    "id": "canon_9780099725411",
    "title": "Not Now, Bernard",
    "authors": [
      "David McKee"
    ],
    "isbn13": "9780099725411",
    "isbn10": "009972541X",
    "publishedYear": 1996,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature",
      "family"
    ],
    "coverUrl": "https://books.google.com/books/content?id=8FhmW8D5VskC&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Sly, memorable picture book about busy grown-ups who miss a monster right in front of them.",
    "addedAt": "2026-11-03T21:24:38.428Z"
  },
  {
    "id": "canon_9780857078995",
    "title": "How to Wash a Woolly Mammoth",
    "authors": [
      "Michelle Robinson"
    ],
    "isbn13": "9780857078995",
    "isbn10": "0857078992",
    "publishedYear": 2013,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature",
      "humor"
    ],
    "coverUrl": "https://books.google.com/books/content?id=MJ8wwgLyZ74C&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:24:12.532Z"
  },
  {
    "id": "canon_9788833716817",
    "title": "Sei qui papà pinguino? Feltro cucù. Ediz. a colori",
    "authors": [
      "Benedetta Nigelli"
    ],
    "isbn13": "9788833716817",
    "isbn10": "8833716813",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "animals",
      "family"
    ],
    "coverUrl": "https://books.google.com/books/content?id=BxafzwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:19:15.516Z"
  },
  {
    "id": "canon_9788893483360",
    "title": "Il mio piccolo Chopin. Libro sonoro. Ediz. a colori",
    "authors": [
      "Emilie Collet",
      "Séverine Cordier"
    ],
    "isbn13": "9788893483360",
    "isbn10": "889348336X",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "art-music",
      "music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=xz-xswEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:18:33.891Z"
  },
  {
    "id": "canon_9781835870143",
    "title": "Train",
    "authors": [
      "Ruth Symons"
    ],
    "isbn13": "9781835870143",
    "isbn10": "1835870147",
    "publishedYear": 2024,
    "format": "board-book",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "vehicles"
    ],
    "coverUrl": "https://books.google.com/books/content?id=3HWizwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:16:53.829Z"
  },
  {
    "id": "canon_9788851177690",
    "title": "Numeri. Tocca e impara. Ediz. a colori",
    "authors": [
      "Sarah Ward"
    ],
    "isbn13": "9788851177690",
    "isbn10": "8851177694",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "counting"
    ],
    "coverUrl": "https://books.google.com/books/content?id=fL6GzQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:16:04.197Z"
  },
  {
    "id": "canon_9788893480635",
    "title": "Il mio piccolo Beethoven. Libro sonoro",
    "authors": [
      "Emilie Collet"
    ],
    "isbn13": "9788893480635",
    "isbn10": "8893480638",
    "publishedYear": 2016,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=ordYvgAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:15:40.300Z"
  },
  {
    "id": "canon_9788883624551",
    "title": "A più tardi! Ediz. a colori",
    "authors": [
      "Jeanne Ashbé"
    ],
    "isbn13": "9788883624551",
    "isbn10": "8883624556",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=5HT2yQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:15:21.955Z"
  },
  {
    "id": "canon_9788858044766",
    "title": "L'oceano. Scopri la natura pop-up. Ediz. a colori",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9788858044766",
    "isbn10": "8858044762",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "ocean",
      "nature"
    ],
    "coverUrl": "https://books.google.com/books/content?id=pfbXzwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:14:42.451Z"
  },
  {
    "id": "canon_9780857632630",
    "title": "Knight's Castle",
    "authors": [
      "Benji Davies"
    ],
    "isbn13": "9780857632630",
    "isbn10": "0857632639",
    "publishedYear": 2014,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=EsLVngEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:14:21.937Z"
  },
  {
    "id": "canon_9780241656044",
    "title": "Spot's New Game",
    "authors": [
      "Eric Hill"
    ],
    "isbn13": "9780241656044",
    "isbn10": "0241656044",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "friendship"
    ],
    "coverUrl": "https://books.google.com/books/content?id=ItrnmQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:14:05.559Z"
  },
  {
    "id": "canon_9798855180251",
    "title": "Lily the Pond Mermaid",
    "authors": [
      "Lucy Fleming"
    ],
    "isbn13": "9798855180251",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "feelings",
      "friendship"
    ],
    "coverUrl": "https://books.google.com/books/content?id=b3je0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:12:39.537Z"
  },
  {
    "id": "canon_9781529523201",
    "title": "Oak, the Littlest Leaf Girl",
    "authors": [
      "Lucy Fleming"
    ],
    "isbn13": "9781529523201",
    "isbn10": "1529523206",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "winter",
      "autumn",
      "seasons",
      "insects",
      "nature",
      "family",
      "adventure",
      "change"
    ],
    "coverUrl": "https://books.google.com/books/content?id=JJd20QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:12:37.040Z"
  },
  {
    "id": "canon_9781529519112",
    "title": "Arlo and the Raven",
    "authors": [
      "Lucy Fleming"
    ],
    "isbn13": "9781529519112",
    "isbn10": "152951911X",
    "publishedYear": 2026,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "bedtime",
      "feelings",
      "friendship",
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=OvuU0gEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:12:35.844Z"
  },
  {
    "id": "canon_9781406387452",
    "title": "Ella's Night Lights",
    "authors": [
      "Lucy Fleming"
    ],
    "isbn13": "9781406387452",
    "isbn10": "1406387452",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "bedtime",
      "friendship",
      "foxes"
    ],
    "coverUrl": "https://books.google.com/books/content?id=7xK-zQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:12:20.097Z"
  },
  {
    "id": "canon_9781474971843",
    "title": "Abbino e scombino. Che lavoro fai? Ediz. a colori",
    "authors": [
      "Fiona Watt"
    ],
    "isbn13": "9781474971843",
    "isbn10": "1474971849",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=ay9byQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:06:31.897Z"
  },
  {
    "id": "canon_9791221202267",
    "title": "Le mie mani sono le tue ali. Ediz. a colori",
    "authors": [
      "Alberto Pellai"
    ],
    "isbn13": "9791221202267",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "family",
      "family-relationships"
    ],
    "coverUrl": "https://books.google.com/books/content?id=cxx1zwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:06:06.358Z"
  },
  {
    "id": "canon_9781474971980",
    "title": "Perché devo usare il vasino? Ediz. a colori",
    "authors": [
      "Marta Álvarez Miguénz",
      "Katie Daynes"
    ],
    "isbn13": "9781474971980",
    "isbn10": "1474971989",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=37hSzQEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:05:54.449Z"
  },
  {
    "id": "canon_9781447218470",
    "title": "Colours",
    "authors": [
      "Julia Donaldson"
    ],
    "isbn13": "9781447218470",
    "isbn10": "1447218477",
    "publishedYear": 2011,
    "format": "board-book",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "art-music",
      "colors"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781447218470-L.jpg?default=false",
    "addedAt": "2026-11-03T21:03:25.868Z"
  },
  {
    "id": "canon_9781474990707",
    "title": "Things That Go: Sound Book",
    "authors": [
      "Sam Taplin"
    ],
    "isbn13": "9781474990707",
    "isbn10": "1474990703",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "vehicles"
    ],
    "coverUrl": "https://books.google.com/books/content?id=_JbszgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:02:37.252Z"
  },
  {
    "id": "canon_9788855064903",
    "title": "Dov'è la mia mamma? Corri ditino",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9788855064903",
    "isbn10": "8855064908",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "family",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=QRwZ0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:02:30.917Z"
  },
  {
    "id": "canon_9788836243709",
    "title": "Gli animali della savana. Chi sei? Dove stai? Ediz. a colori",
    "authors": [
      "Laval Anne"
    ],
    "isbn13": "9788836243709",
    "isbn10": "8836243703",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "animals"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Yke3zgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:02:22.920Z"
  },
  {
    "id": "canon_9788836243716",
    "title": "Gli animali della fattoria. Chi sei? Dove stai? Ediz. a colori",
    "authors": [
      "Laval Anne"
    ],
    "isbn13": "9788836243716",
    "isbn10": "8836243711",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "animals",
      "farm"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Ol63zgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:02:14.171Z"
  },
  {
    "id": "canon_9781529084702",
    "title": "Who's Hiding on the Farm?: A Felt Flaps Book",
    "authors": [
      "Axel Scheffler"
    ],
    "isbn13": "9781529084702",
    "isbn10": "1529084709",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "farm",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=oCaZzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:01:57.423Z"
  },
  {
    "id": "canon_9788855061278",
    "title": "La gara. Libro puzzle. Ediz. a colori",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9788855061278",
    "isbn10": "8855061275",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=lIcszgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T21:00:23.711Z"
  },
  {
    "id": "canon_9780670882786",
    "title": "Each Peach Pear Plum board book",
    "authors": [
      "Allan Ahlberg",
      "Janet Ahlberg"
    ],
    "isbn13": "9780670882786",
    "isbn10": "067088278X",
    "publishedYear": 1999,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "christmas",
      "animals",
      "bedtime",
      "rhyme",
      "humor",
      "feelings",
      "family",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=zDGTEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Playful nursery-rhyme I-Spy board book linking fairytale characters until everyone shares plum pie.",
    "addedAt": "2026-11-03T21:00:06.842Z"
  },
  {
    "id": "canon_9781782508151",
    "title": "The Tall Tale of the Giant's Causeway: Finn McCool, Benandonner and the Road Between Ireland and Scotland",
    "authors": [
      "Lari Don",
      "Emilie Gill"
    ],
    "isbn13": "9781782508151",
    "isbn10": "1782508155",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=bHX3zgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T20:59:11.477Z"
  },
  {
    "id": "canon_9781615196272",
    "title": "My Big Wimmelbook—Fire Trucks!",
    "authors": [
      "Max Walther"
    ],
    "isbn13": "9781615196272",
    "isbn10": "1615196277",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 2,
    "ageMax": 5,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "vehicles",
      "humor",
      "feelings",
      "family",
      "food"
    ],
    "coverUrl": "https://books.google.com/books/content?id=3DqPDwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T20:58:13.603Z"
  },
  {
    "id": "canon_9788494681516",
    "title": "Monstruo de colores",
    "authors": [
      "Anna Llenas",
      "Anna Llenas Serra"
    ],
    "isbn13": "9788494681516",
    "isbn10": "8494681516",
    "publishedYear": 2017,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "spanish",
    "tags": [
      "feelings",
      "adventure",
      "art-music",
      "monsters",
      "emotions"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/7322567-M.jpg",
    "addedAt": "2026-11-03T19:56:54.900Z"
  },
  {
    "id": "canon_9780689866524",
    "title": "Buenas noches a todos",
    "authors": [
      "Sandra Boynton"
    ],
    "isbn13": "9780689866524",
    "isbn10": "0689866526",
    "publishedYear": 2004,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "bedtime"
    ],
    "coverUrl": "https://books.google.com/books/content?id=1zANAQAAMAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:56:23.650Z"
  },
  {
    "id": "canon_9781525306297",
    "title": "The Most Magnificent Maker's A to Z",
    "authors": [
      "Ashley Spires"
    ],
    "isbn13": "9781525306297",
    "isbn10": "1525306294",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "inventors",
      "counting"
    ],
    "coverUrl": "https://books.google.com/books/content?id=-mHQEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:51:01.464Z"
  },
  {
    "id": "canon_9781525305047",
    "title": "The Most Magnificent Idea",
    "authors": [
      "Ashley Spires"
    ],
    "isbn13": "9781525305047",
    "isbn10": "1525305042",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "inventors"
    ],
    "coverUrl": "https://books.google.com/books/content?id=GzJyEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:50:58.732Z"
  },
  {
    "id": "canon_9781525313103",
    "title": "The Most Magnificent Team",
    "authors": [
      "Ashley Spires"
    ],
    "isbn13": "9781525313103",
    "isbn10": "152531310X",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "friendship"
    ],
    "coverUrl": "https://books.google.com/books/content?id=tQ1ZEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:50:47.114Z"
  },
  {
    "id": "canon_9781771381741",
    "title": "The Most Magnificent Thing",
    "authors": [
      "Ashley Spires"
    ],
    "isbn13": "9781771381741",
    "isbn10": "1771381744",
    "publishedYear": 2014,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=6YPCDwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Humorous STEM tale showing how stepping away from frustration sparks a creative breakthrough.",
    "addedAt": "2026-11-03T19:50:13.651Z"
  },
  {
    "id": "canon_9780316515825",
    "title": "Knight Owl (Caldecott Honor Book)",
    "authors": [
      "Christopher Denise"
    ],
    "isbn13": "9780316515825",
    "isbn10": "0316515825",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "bedtime",
      "humor",
      "friendship",
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=nchpEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:49:13.989Z"
  },
  {
    "id": "canon_9781836001126",
    "title": "Fox and the Mystery Letter",
    "authors": [
      "Alex G Griffiths"
    ],
    "isbn13": "9781836001126",
    "isbn10": "1836001126",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "feelings",
      "friendship",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=1KwfEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:47:58.523Z"
  },
  {
    "id": "canon_9789895794522",
    "title": "Ser diferente é normal",
    "authors": [
      "Rui Malvarez"
    ],
    "isbn13": "9789895794522",
    "isbn10": "9895794525",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "portuguese",
    "tags": [
      "animals",
      "history"
    ],
    "coverUrl": "https://books.google.com/books/content?id=mBk6EQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:47:12.328Z"
  },
  {
    "id": "canon_9791387501037",
    "title": "O carteiro que non sabía ler",
    "authors": [
      "Susana Peix"
    ],
    "isbn13": "9791387501037",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "galician",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9791387501037-L.jpg?default=false",
    "addedAt": "2026-11-03T19:44:33.602Z"
  },
  {
    "id": "canon_9780008639037",
    "title": "The Café at the Edge of the Woods",
    "authors": [
      "Mikey Please"
    ],
    "isbn13": "9780008639037",
    "isbn10": "0008639035",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature"
    ],
    "coverUrl": "https://books.google.com/books/content?id=kE7NEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:40:39.493Z"
  },
  {
    "id": "canon_9780008808402",
    "title": "The Thieves Beneath the Floorboards",
    "authors": [
      "Mikey Please"
    ],
    "isbn13": "9780008808402",
    "isbn10": "0008808406",
    "publishedYear": 2026,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature",
      "bedtime",
      "rhyme",
      "humor",
      "family",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=vobp0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:40:28.879Z"
  },
  {
    "id": "canon_9780711279148",
    "title": "The Thing at 52",
    "authors": [
      "Ross Montgomery"
    ],
    "isbn13": "9780711279148",
    "isbn10": "0711279144",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature",
      "counting",
      "feelings",
      "friendship",
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=qVOjEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:39:03.598Z"
  },
  {
    "id": "canon_9789898327086",
    "title": "Perdido e achado",
    "authors": [
      "Oliver Jeffers"
    ],
    "isbn13": "9789898327086",
    "isbn10": "9898327081",
    "publishedYear": 2011,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "portuguese",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9789898327086-L.jpg?default=false",
    "addedAt": "2026-11-03T19:37:47.470Z"
  },
  {
    "id": "canon_9780547349954",
    "title": "Odd Boy Out: Young Albert Einstein",
    "authors": [
      "Don Brown"
    ],
    "isbn13": "9780547349954",
    "isbn10": "0547349955",
    "publishedYear": 2008,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "friendship",
      "family"
    ],
    "coverUrl": "https://books.google.com/books/content?id=92gSg_fD7FEC&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T19:36:55.569Z"
  },
  {
    "id": "canon_9789728920067",
    "title": "Um rapaz invulgar: o pequeno Albert Einstein",
    "authors": [
      "Don Brown"
    ],
    "isbn13": "9789728920067",
    "isbn10": "9728920067",
    "publishedYear": 2007,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "portuguese",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9789728920067-L.jpg?default=false",
    "addedAt": "2026-11-03T19:36:47.702Z"
  },
  {
    "id": "canon_9780007491872",
    "title": "Up and Down (Read aloud by Richard E Grant)",
    "authors": [
      "Oliver Jeffers"
    ],
    "isbn13": "9780007491872",
    "isbn10": "0007491875",
    "publishedYear": 2012,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals"
    ],
    "coverUrl": "https://books.google.com/books/content?id=sWXVAAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:55:40.036Z"
  },
  {
    "id": "canon_9780008410940",
    "title": "What We’ll Build: Plans for Our Together Future",
    "authors": [
      "Oliver Jeffers"
    ],
    "isbn13": "9780008410940",
    "isbn10": "0008410941",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "friendship",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=gJPVDwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Lyrical keepsake picture book from Oliver Jeffers about tools, love, and building a life together.",
    "addedAt": "2026-11-03T18:55:01.809Z"
  },
  {
    "id": "canon_9780571391523",
    "title": "The Christmas Book",
    "authors": [
      "Katherine Woodfine"
    ],
    "isbn13": "9780571391523",
    "isbn10": "0571391524",
    "publishedYear": 2026,
    "format": "hardcover",
    "readingStage": "early-reader",
    "ageMin": 5,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "christmas",
      "feelings",
      "family",
      "food"
    ],
    "coverUrl": "https://books.google.com/books/content?id=t3_yEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:53:43.591Z"
  },
  {
    "id": "canon_9781771381079",
    "title": "The Tea Party in the Woods",
    "authors": [
      "Akiko Miyakoshi"
    ],
    "isbn13": "9781771381079",
    "isbn10": "1771381078",
    "publishedYear": 2015,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "family"
    ],
    "coverUrl": "https://books.google.com/books/content?id=gqF6BwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:53:22.960Z"
  },
  {
    "id": "canon_9781406384482",
    "title": "Snow in the Garden: A First Book of Christmas",
    "authors": [
      "Shirley Hughes"
    ],
    "isbn13": "9781406384482",
    "isbn10": "1406384488",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "early-reader",
    "ageMin": 5,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "christmas",
      "holidays",
      "winter",
      "nature",
      "rhyme",
      "adventure",
      "crafts-hobbies"
    ],
    "coverUrl": "https://books.google.com/books/content?id=qNf4swEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:52:35.543Z"
  },
  {
    "id": "canon_9781529083903",
    "title": "Advent Street",
    "authors": [
      "Carol Ann Duffy"
    ],
    "isbn13": "9781529083903",
    "isbn10": "1529083907",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "holidays",
      "bedtime",
      "rhyme"
    ],
    "coverUrl": "https://books.google.com/books/content?id=jrqiEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:51:40.881Z"
  },
  {
    "id": "canon_9780763695712",
    "title": "Pick a Pine Tree",
    "authors": [
      "Patricia Toht"
    ],
    "isbn13": "9780763695712",
    "isbn10": "0763695718",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "holidays",
      "nature",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=FTA7DwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:51:02.582Z"
  },
  {
    "id": "canon_9781536200027",
    "title": "The Christmas Eve Tree",
    "authors": [
      "Delia Huddy"
    ],
    "isbn13": "9781536200027",
    "isbn10": "1536200026",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "nature",
      "friendship",
      "fairy-tales",
      "christmas-trees"
    ],
    "coverUrl": "https://books.google.com/books/content?id=YO6PEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:50:08.986Z"
  },
  {
    "id": "canon_9781801040112",
    "title": "The Christmas Department Store",
    "authors": [
      "Maudie Powell-Tuck"
    ],
    "isbn13": "9781801040112",
    "isbn10": "1801040117",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "animals",
      "nature",
      "humor",
      "family",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=8IdqzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:48:38.891Z"
  },
  {
    "id": "canon_9781452156880",
    "title": "The Wish Tree",
    "authors": [
      "Kyo Maclear"
    ],
    "isbn13": "9781452156880",
    "isbn10": "1452156883",
    "publishedYear": 2016,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "holidays",
      "seasons",
      "nature",
      "family",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=lkYKDAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:35:07.601Z"
  },
  {
    "id": "canon_9781416987123",
    "title": "We're Going on a Bear Hunt: Anniversary Edition of a Modern Classic",
    "authors": [
      "Michael Rosen"
    ],
    "isbn13": "9781416987123",
    "isbn10": "1416987126",
    "publishedYear": 2009,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "family",
      "adventure",
      "seasons",
      "bears",
      "hunting"
    ],
    "coverUrl": "https://books.google.com/books/content?id=7KChngEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Rhythmic family chanting adventure through swishy grass, squelchy mud, and a snowy cave.",
    "addedAt": "2026-11-03T18:34:28.372Z"
  },
  {
    "id": "canon_9798997744199",
    "title": "The Tiger Who Came to Tea",
    "authors": [
      "Judith Kerr"
    ],
    "isbn13": "9798997744199",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals"
    ],
    "coverUrl": "https://books.google.com/books/content?id=nqKB0gEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Endlessly polite picture book where an unexpected tiger drops in and clears out afternoon tea.",
    "addedAt": "2026-11-03T18:33:43.196Z"
  },
  {
    "id": "canon_9781515802341",
    "title": "Herbie's Big Adventure",
    "authors": [
      "Jennie Poh"
    ],
    "isbn13": "9781515802341",
    "isbn10": "1515802345",
    "publishedYear": 2016,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "family",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=_SPZDAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:31:43.028Z"
  },
  {
    "id": "canon_9781835750155",
    "title": "Home of the Wild: A Poetic Picture Book about Wild Animals and Freedom",
    "authors": [
      "Louise Greig"
    ],
    "isbn13": "9781835750155",
    "isbn10": "183575015X",
    "publishedYear": 2027,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "nature"
    ],
    "coverUrl": "https://books.google.com/books/content?id=CeuY0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:30:22.721Z"
  },
  {
    "id": "canon_9780008621759",
    "title": "The Little Prince",
    "authors": [
      "Antoine de Saint-Exupéry",
      "Louise Greig"
    ],
    "isbn13": "9780008621759",
    "isbn10": "0008621756",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "nature",
      "bedtime",
      "adventure",
      "fairy-tales",
      "friendship",
      "fantasy"
    ],
    "coverUrl": "https://books.google.com/books/content?id=sQmLzwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Poetic illustrated adaptation of Antoine de Saint-Exupéry’s timeless story of friendship and wonder.",
    "addedAt": "2026-11-03T18:29:53.903Z"
  },
  {
    "id": "canon_9781761294587",
    "title": "Possum Magic (40th Anniversary Edition)",
    "authors": [
      "Mem Fox"
    ],
    "isbn13": "9781761294587",
    "isbn10": "176129458X",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "fairy-tales",
      "animals"
    ],
    "coverUrl": "https://books.google.com/books/content?id=S43gzwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:29:19.611Z"
  },
  {
    "id": "canon_9781471172489",
    "title": "The Snow Dragon: The perfect book for cold winter's nights, and cosy Christmas mornings.",
    "authors": [
      "Abi Elphinstone"
    ],
    "isbn13": "9781471172489",
    "isbn10": "1471172481",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "christmas",
      "winter",
      "animals",
      "rhyme",
      "adventure",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=0GWGDwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:27:23.584Z"
  },
  {
    "id": "canon_9781406349948",
    "title": "Hello, Horse",
    "authors": [
      "Vivian French",
      "Catherine Rayner"
    ],
    "isbn13": "9781406349948",
    "isbn10": "1406349941",
    "publishedYear": 2018,
    "format": "paperback",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "horses",
      "horsemanship",
      "nature",
      "art-music"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/9221934-M.jpg",
    "addedAt": "2026-11-03T18:26:00.107Z"
  },
  {
    "id": "canon_9781907825590",
    "title": "Zeki Goes to the Park",
    "authors": [
      "Anna McQuinn"
    ],
    "isbn13": "9781907825590",
    "isbn10": "1907825592",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=uiCSzwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:21:22.210Z"
  },
  {
    "id": "canon_9788491459088",
    "title": "Un cumpleaños mágico: Un libro para soplar",
    "authors": [
      "MARIA. HOCK"
    ],
    "isbn13": "9788491459088",
    "isbn10": "8491459081",
    "publishedYear": 2026,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "animals",
      "rhyme",
      "friendship",
      "family",
      "fairy-tales",
      "food"
    ],
    "coverUrl": "https://books.google.com/books/content?id=I-Lq0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-03T18:15:23.337Z"
  },
  {
    "id": "canon_9788891594266",
    "title": "Storie da 5 minuti. Bluey. Ediz. a colori",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9788891594266",
    "isbn10": "8891594261",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=kQXK0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-02T20:48:39.657Z"
  },
  {
    "id": "canon_9788867149148",
    "title": "Il paurosauro. Ediz. a colori",
    "authors": [
      "Rachel Bright",
      "Chris Chatterton"
    ],
    "isbn13": "9788867149148",
    "isbn10": "8867149148",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=-5jHygEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-02T20:48:23.576Z"
  },
  {
    "id": "canon_9788861455450",
    "title": "Le stagioni. Scorri e gioca",
    "authors": [
      "Nathalie Choux"
    ],
    "isbn13": "9788861455450",
    "isbn10": "886145545X",
    "publishedYear": 2013,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "seasons"
    ],
    "coverUrl": "https://books.google.com/books/content?id=WYpLnAEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-02T20:47:56.067Z"
  },
  {
    "id": "canon_9788830329614",
    "title": "La fattoria. Dolci storie sonore. Ediz. a colori",
    "authors": [
      "Giulia Pesavento",
      "Nelli Aghekyan"
    ],
    "isbn13": "9788830329614",
    "isbn10": "8830329614",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "italian",
    "tags": [
      "sound",
      "farm",
      "art-music",
      "music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=fBSq0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-11-02T20:47:14.948Z"
  },
  {
    "id": "canon_9781406397673",
    "title": "Through the North Pole Snow",
    "authors": [
      "Polly Faber",
      "Richard Jones"
    ],
    "isbn13": "9781406397673",
    "isbn10": "1406397679",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "winter",
      "christmas"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/13028456-M.jpg",
    "addedAt": "2026-11-01T12:05:51.040Z"
  },
  {
    "id": "canon_9781405918060",
    "title": "Rosie Effect",
    "authors": [
      "Graeme Simsion"
    ],
    "isbn13": "9781405918060",
    "isbn10": "1405918063",
    "publishedYear": 2015,
    "format": "paperback",
    "readingStage": "adult",
    "ageMin": 18,
    "ageMax": 99,
    "language": "english",
    "tags": [
      "humor",
      "pregnancy",
      "romance"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10167193-M.jpg",
    "hidden": true,
    "addedAt": "2026-10-31T12:00:41.156Z"
  },
  {
    "id": "canon_9788484645641",
    "title": "A Que Sabe la Luna",
    "authors": [
      "Michael Grejniec"
    ],
    "isbn13": "9788484645641",
    "isbn10": "8484645649",
    "publishedYear": 2000,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "animals"
    ],
    "coverUrl": "https://books.google.com/books/content?id=DKQDAgAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Poetic cumulative Spanish tale where forest animals climb atop one another to reach the moon.",
    "addedAt": "2026-10-31T11:56:55.881Z"
  },
  {
    "id": "canon_9788418054716",
    "title": "El hilo invisible",
    "authors": [
      "Míriam Tirado",
      "Marta Moreno"
    ],
    "isbn13": "9788418054716",
    "isbn10": "8418054719",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "feelings",
      "friendship",
      "family",
      "fairy-tales",
      "history"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10455852-M.jpg",
    "whyRecommended": "Reassuring Spanish picture book about an invisible thread of love connecting people who care for each other.",
    "addedAt": "2026-10-31T11:56:43.582Z"
  },
  {
    "id": "canon_9788467783384",
    "title": "León",
    "authors": [
      "Susaeta Ediciones"
    ],
    "isbn13": "9788467783384",
    "isbn10": "8467783389",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/id/13929338-L.jpg",
    "addedAt": "2026-10-31T11:56:17.320Z"
  },
  {
    "id": "canon_9788491012528",
    "title": "Buenas noches",
    "authors": [
      "Meritxell Martí"
    ],
    "isbn13": "9788491012528",
    "isbn10": "8491012524",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "bedtime"
    ],
    "coverUrl": "https://books.google.com/books/content?id=1SIXtAEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T11:56:06.392Z"
  },
  {
    "id": "canon_9780448455976",
    "title": "Very Hungry Caterpillar's Finger Puppet Book",
    "authors": [
      "Eric Carle"
    ],
    "isbn13": "9780448455976",
    "isbn10": "0448455978",
    "publishedYear": 2011,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "spring",
      "animals",
      "insects",
      "nature",
      "family",
      "food",
      "caterpillars"
    ],
    "coverUrl": "https://books.google.com/books/content?id=xMA2QQAACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Interactive finger-puppet board edition of Eric Carle’s beloved counting and nature classic.",
    "addedAt": "2026-10-31T09:10:45.286Z"
  },
  {
    "id": "canon_9781406358780",
    "title": "Guess How Much I Love You",
    "authors": [
      "Sam McBratney",
      "Anita Jeram"
    ],
    "isbn13": "9781406358780",
    "isbn10": "1406358789",
    "publishedYear": 2014,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "animals",
      "bedtime",
      "humor",
      "feelings",
      "family",
      "adventure",
      "art-music",
      "love"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/8469772-L.jpg",
    "whyRecommended": "Tender bedtime dialogue between Little and Big Nutbrown Hare trying to measure their love.",
    "addedAt": "2026-10-31T09:09:45.246Z"
  },
  {
    "id": "canon_9780593223970",
    "title": "Rome: A Book of Days",
    "authors": [
      "Ashley Evanson"
    ],
    "isbn13": "9780593223970",
    "isbn10": "0593223977",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "art-music",
      "food"
    ],
    "coverUrl": "https://books.google.com/books/content?id=4yAXEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T08:08:34.789Z"
  },
  {
    "id": "canon_9781839132469",
    "title": "Duck Never Blinks",
    "authors": [
      "Alex Latimer"
    ],
    "isbn13": "9781839132469",
    "isbn10": "1839132469",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/14419937-M.jpg",
    "addedAt": "2026-10-31T07:48:42.379Z"
  },
  {
    "id": "canon_9781838910754",
    "title": "You Are My Happiness",
    "authors": [
      "Patricia Hegarty",
      "Thomas Elliott"
    ],
    "isbn13": "9781838910754",
    "isbn10": "1838910751",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "rhyme",
      "family",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=qPkGzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T07:44:06.788Z"
  },
  {
    "id": "canon_9781912756148",
    "title": "Goodnight Ocean",
    "authors": [
      "Becky Davies",
      "Carmen Saldaña"
    ],
    "isbn13": "9781912756148",
    "isbn10": "1912756145",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "ocean",
      "bedtime",
      "rhyme",
      "fairy-tales"
    ],
    "coverUrl": "https://books.google.com/books/content?id=pBFqxgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T07:43:56.271Z"
  },
  {
    "id": "canon_9781801044905",
    "title": "Goodnight Dinosaurs",
    "authors": [
      "Molly Littleboy",
      "Jacob Souva"
    ],
    "isbn13": "9781801044905",
    "isbn10": "1801044902",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "dinosaurs",
      "bedtime",
      "nature",
      "farm",
      "rhyme"
    ],
    "coverUrl": "https://books.google.com/books/content?id=_dLtzwEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T07:43:47.242Z"
  },
  {
    "id": "canon_9781912756131",
    "title": "Goodnight Forest",
    "authors": [
      "Becky Davies",
      "Carmen Saldaña"
    ],
    "isbn13": "9781912756131",
    "isbn10": "1912756137",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "nature",
      "bedtime",
      "animals",
      "rhyme",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=zTJHxgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T07:43:37.556Z"
  },
  {
    "id": "canon_9781801042246",
    "title": "What Can You See in Space?",
    "authors": [
      "Kate Ware",
      "María Perera"
    ],
    "isbn13": "9781801042246",
    "isbn10": "1801042241",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "space",
      "outer-space"
    ],
    "coverUrl": "https://books.google.com/books/content?id=GtfnzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T07:43:28.588Z"
  },
  {
    "id": "canon_9781912756407",
    "title": "On the Farm",
    "authors": [
      "María Perera",
      "Kate Ware"
    ],
    "isbn13": "9781912756407",
    "isbn10": "1912756404",
    "publishedYear": 2020,
    "format": "board-book",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "farm"
    ],
    "coverUrl": "https://books.google.com/books/content?id=d-NlyAEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T07:43:18.740Z"
  },
  {
    "id": "canon_9781788810081",
    "title": "Little Penguin Lost",
    "authors": [
      "Tracey Corderoy",
      "Gavin Scott"
    ],
    "isbn13": "9781788810081",
    "isbn10": "1788810082",
    "publishedYear": 2018,
    "format": "paperback",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "penguins",
      "lost-articles",
      "walrus",
      "walruses",
      "winter",
      "family"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/9059060-M.jpg",
    "addedAt": "2026-10-31T07:43:08.925Z"
  },
  {
    "id": "canon_9780241367476",
    "title": "Snowman",
    "authors": [
      "Raymond Briggs"
    ],
    "isbn13": "9780241367476",
    "isbn10": "0241367476",
    "publishedYear": 2018,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "winter",
      "bedtime",
      "rhyme",
      "friendship",
      "snowmen",
      "dreams"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/458091-M.jpg",
    "whyRecommended": "Wordless winter wonder about a boy and a snowman taking flight through the starry night.",
    "addedAt": "2026-10-31T07:42:58.827Z"
  },
  {
    "id": "canon_9781848578920",
    "title": "Everybody’s Welcome",
    "authors": [
      "Patricia Hegarty"
    ],
    "isbn13": "9781848578920",
    "isbn10": "184857892X",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "rhyme",
      "home",
      "building"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10515041-L.jpg",
    "addedAt": "2026-10-31T07:42:46.295Z"
  },
  {
    "id": "canon_9781838912772",
    "title": "An Alphabet of Animals: A to Z",
    "authors": [
      "Harriet Evans",
      "Linda Tordoff"
    ],
    "isbn13": "9781838912772",
    "isbn10": "1838912770",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "lift-the-flap",
      "animals",
      "alphabet"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Sl8FzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T07:42:31.844Z"
  },
  {
    "id": "canon_9781801046701",
    "title": "Tractors Have Wings!",
    "authors": [
      "Becky Davies",
      "Gareth Lucas"
    ],
    "isbn13": "9781801046701",
    "isbn10": "1801046700",
    "publishedYear": 2025,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "vehicles"
    ],
    "coverUrl": "https://books.google.com/books/content?id=SojT0AEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T06:53:29.560Z"
  },
  {
    "id": "canon_9781783417452",
    "title": "See, Touch, Feel",
    "authors": [
      "Roger Priddy",
      "Priddy Books"
    ],
    "isbn13": "9781783417452",
    "isbn10": "1783417455",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "science",
      "feelings",
      "friendship",
      "family",
      "adventure"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10123397-M.jpg",
    "addedAt": "2026-10-31T00:51:53.802Z"
  },
  {
    "id": "canon_9780571374366",
    "title": "Roar",
    "authors": [
      "Eoin McLaughlin",
      "Polly Dunbar"
    ],
    "isbn13": "9780571374366",
    "isbn10": "0571374360",
    "publishedYear": 2022,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [],
    "coverUrl": "https://covers.openlibrary.org/b/id/12726786-M.jpg",
    "addedAt": "2026-10-31T00:50:59.520Z"
  },
  {
    "id": "canon_9781782449133",
    "title": "My Shadow",
    "authors": [
      "Robert Louis Stevenson",
      "Sara Sanchez"
    ],
    "isbn13": "9781782449133",
    "isbn10": "1782449132",
    "publishedYear": 2014,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "rhyme",
      "counting"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10868292-L.jpg",
    "addedAt": "2026-10-31T00:50:50.954Z"
  },
  {
    "id": "canon_9781529513219",
    "title": "How to Make a Bird",
    "authors": [
      "Meg McKinlay",
      "Matt Ottley"
    ],
    "isbn13": "9781529513219",
    "isbn10": "1529513219",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "human-body",
      "birds",
      "fairy-tales"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/11272714-M.jpg",
    "addedAt": "2026-10-31T00:50:30.589Z"
  },
  {
    "id": "canon_9781529502473",
    "title": "Winter Lullaby",
    "authors": [
      "Dianne White",
      "Ramona Kaulitzki"
    ],
    "isbn13": "9781529502473",
    "isbn10": "1529502470",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "winter",
      "bedtime"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/12396713-M.jpg",
    "addedAt": "2026-10-31T00:50:21.143Z"
  },
  {
    "id": "canon_9781444915884",
    "title": "How to Babysit a Grandad",
    "authors": [
      "Jean Reagan",
      "Lee Wildish"
    ],
    "isbn13": "9781444915884",
    "isbn10": "1444915886",
    "publishedYear": 2013,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "humor",
      "adventure",
      "food"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9781444915884-L.jpg?default=false",
    "addedAt": "2026-10-31T00:49:46.061Z"
  },
  {
    "id": "canon_9781444918120",
    "title": "How to Babysit a Grandma",
    "authors": [
      "Jean Reagan"
    ],
    "isbn13": "9781444918120",
    "isbn10": "1444918125",
    "publishedYear": 2014,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "family",
      "babysitters",
      "grandmothers",
      "grandparents",
      "bedtime"
    ],
    "coverUrl": "https://books.google.com/books/content?id=jh0oAwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T00:49:34.361Z"
  },
  {
    "id": "canon_9781406394306",
    "title": "Hugo",
    "authors": [
      "Atinuke",
      "Birgitta Sif"
    ],
    "isbn13": "9781406394306",
    "isbn10": "1406394300",
    "publishedYear": 2021,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "feelings",
      "friendship",
      "birds",
      "emotions",
      "humor",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=Qz_3zgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T00:48:59.690Z"
  },
  {
    "id": "canon_9781783447954",
    "title": "When Sadness Comes to Call",
    "authors": [
      "Eva Eland"
    ],
    "isbn13": "9781783447954",
    "isbn10": "1783447958",
    "publishedYear": 2020,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "friendship"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/13762847-M.jpg",
    "addedAt": "2026-10-31T00:48:30.744Z"
  },
  {
    "id": "canon_9780702311925",
    "title": "How Will It Be with Baby and Me? A New Baby Story for Big Brothers and Sisters",
    "authors": [
      "Anna Friend",
      "Jake Biggin"
    ],
    "isbn13": "9780702311925",
    "isbn10": "0702311928",
    "publishedYear": 2022,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "family",
      "friendship",
      "feelings",
      "adventure"
    ],
    "coverUrl": "https://books.google.com/books/content?id=z0CjzgEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T00:47:13.695Z"
  },
  {
    "id": "canon_9781841210681",
    "title": "There's a House Inside My Mummy",
    "authors": [
      "Giles Andreae",
      "Vanessa Cabban"
    ],
    "isbn13": "9781841210681",
    "isbn10": "1841210684",
    "publishedYear": 2002,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "pregnancy",
      "rhyme",
      "humor",
      "friendship",
      "family",
      "art-music"
    ],
    "coverUrl": "https://books.google.com/books/content?id=zBgCCwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T00:13:15.034Z"
  },
  {
    "id": "canon_9788416434749",
    "title": "Marcelina en la cocina",
    "authors": [
      "Gracia Iglesias Lodares"
    ],
    "isbn13": "9788416434749",
    "isbn10": "8416434743",
    "publishedYear": 2017,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "spanish",
    "tags": [
      "holidays",
      "friendship",
      "food"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/8074447-L.jpg",
    "addedAt": "2026-10-31T00:05:56.134Z"
  },
  {
    "id": "canon_9781839942655",
    "title": "Peekaboo Dinosaur",
    "authors": [
      "Camilla Reid",
      "Ingela P. Arrhenius"
    ],
    "isbn13": "9781839942655",
    "isbn10": "1839942657",
    "publishedYear": 2024,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "dinosaurs"
    ],
    "coverUrl": "https://books.google.com/books/content?id=9N8G0QEACAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-31T00:05:17.388Z"
  },
  {
    "id": "canon_9781848957008",
    "title": "Noisy Farm",
    "authors": [
      "Little Tiger Press"
    ],
    "isbn13": "9781848957008",
    "isbn10": "1848957009",
    "publishedYear": 2015,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "farm",
      "vehicles"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/13221024-L.jpg",
    "addedAt": "2026-10-31T00:04:57.705Z"
  },
  {
    "id": "canon_9781848577565",
    "title": "Architecture for Babies",
    "authors": [
      "Jonathan Litton",
      "Thomas Elliott"
    ],
    "isbn13": "9781848577565",
    "isbn10": "1848577567",
    "publishedYear": 2019,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "architecture"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10897544-M.jpg",
    "addedAt": "2026-10-31T00:04:35.673Z"
  },
  {
    "id": "canon_9788434856813",
    "title": "El Pollo Pepe/ Pepe the Chicken (Divulgacion 1)",
    "authors": [
      "Nick Denchfield"
    ],
    "isbn13": "9788434856813",
    "isbn10": "8434856816",
    "publishedYear": 2002,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english, spanish",
    "tags": [
      "farm",
      "family",
      "food",
      "chickens"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/isbn/9788434856813-M.jpg?default=false",
    "addedAt": "2026-10-31T00:03:59.622Z"
  },
  {
    "id": "canon_9780723281429",
    "title": "Tale of Peter Rabbit Board Book",
    "authors": [
      "Beatrix Potter"
    ],
    "isbn13": "9780723281429",
    "isbn10": "0723281424",
    "publishedYear": 2014,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "animals",
      "spring",
      "humor"
    ],
    "coverUrl": "https://books.google.com/books/content?id=ErqOEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Timeless Beatrix Potter board book following mischievous Peter Rabbit through Mr. McGregor’s garden.",
    "addedAt": "2026-10-31T00:03:40.492Z"
  },
  {
    "id": "canon_9780744536607",
    "title": "Farmer Duck",
    "authors": [
      "Martin Waddell"
    ],
    "isbn13": "9780744536607",
    "isbn10": "074453660X",
    "publishedYear": 1995,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "animals",
      "farm",
      "love",
      "ducks",
      "farm-life",
      "justice",
      "kindergarten"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/481864-L.jpg",
    "whyRecommended": "Warm farmyard classic where loyal animals band together to rescue their overworked duck friend.",
    "addedAt": "2026-10-30T23:19:08.766Z"
  },
  {
    "id": "canon_9781529512472",
    "title": "Piano Fingers",
    "authors": [
      "Caroline Magerl"
    ],
    "isbn13": "9781529512472",
    "isbn10": "1529512476",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [],
    "coverUrl": "https://books.google.com/books/content?id=Ba1AEQAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-30T23:18:37.598Z"
  },
  {
    "id": "canon_9781843323969",
    "title": "Nursery rhymes",
    "authors": [
      "Unknown Author"
    ],
    "isbn13": "9781843323969",
    "isbn10": "1843323966",
    "publishedYear": 2006,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "rhyme"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10182690-L.jpg",
    "addedAt": "2026-10-30T23:18:19.778Z"
  },
  {
    "id": "canon_9780241605066",
    "title": "Bluey: Shadowlands",
    "authors": [
      "Bluey"
    ],
    "isbn13": "9780241605066",
    "isbn10": "0241605067",
    "publishedYear": 2023,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 7,
    "language": "english",
    "tags": [
      "summer",
      "bedtime",
      "friendship"
    ],
    "coverUrl": "https://books.google.com/books/content?id=8jBoEAAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "addedAt": "2026-10-30T23:17:50.600Z"
  },
  {
    "id": "canon_9780670654000",
    "title": "The Snowy Day",
    "authors": [
      "Ezra Jack Keats",
      "Marilyn Sanabria",
      "Shang yi bian ji bu"
    ],
    "isbn13": "9780670654000",
    "isbn10": "0670654000",
    "publishedYear": 1962,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 2,
    "ageMax": 5,
    "language": "english",
    "tags": [
      "winter",
      "seasons",
      "wonder",
      "classic"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/10134995-M.jpg",
    "whyRecommended": "Caldecott classic capturing a small child’s quiet joy exploring fresh city snow.",
    "addedAt": "2026-10-30T12:00:00.000Z"
  },
  {
    "id": "canon_9780670175918",
    "title": "Blueberries for Sal",
    "authors": [
      "Robert McCloskey"
    ],
    "isbn13": "9780670175918",
    "isbn10": "0670175919",
    "publishedYear": 1948,
    "format": "hardcover",
    "readingStage": "picture-book",
    "ageMin": 3,
    "ageMax": 6,
    "language": "english",
    "tags": [
      "nature",
      "animals",
      "family",
      "seasons",
      "bears",
      "blueberries",
      "humor",
      "berries"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/14391508-M.jpg",
    "whyRecommended": "Charming parallel adventure as Sal and Little Bear mix up their mothers on Blueberry Hill.",
    "addedAt": "2026-10-30T12:00:00.000Z"
  },
  {
    "id": "canon_9780064430173",
    "title": "Goodnight Moon",
    "authors": [
      "Margaret Wise Brown",
      "Clement Hurd"
    ],
    "isbn13": "9780064430173",
    "isbn10": "0064430170",
    "publishedYear": 1947,
    "format": "board-book",
    "readingStage": "board-toddler",
    "ageMin": 1,
    "ageMax": 4,
    "language": "english",
    "tags": [
      "bedtime",
      "animals",
      "rhyme",
      "classic"
    ],
    "coverUrl": "https://books.google.com/books/content?id=L5bxPI2YhfEC&printsec=frontcover&img=1&zoom=1&source=gbs_api",
    "whyRecommended": "Gentle rhyming bedtime ritual that quiets down a cozy green room object by object.",
    "addedAt": "2026-10-30T12:00:00.000Z"
  },
  {
    "id": "canon_9781419721373",
    "title": "Ada Twist, Scientist",
    "authors": [
      "Andrea Beaty",
      "David Roberts"
    ],
    "isbn13": "9781419721373",
    "isbn10": "1419721372",
    "publishedYear": 2016,
    "format": "hardcover",
    "readingStage": "early-reader",
    "ageMin": 5,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "stem",
      "inventors",
      "curiosity",
      "humor"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/14304005-M.jpg",
    "whyRecommended": "Rhyming STEM picture book celebrating boundless curiosity, sticky questions, and experiments.",
    "addedAt": "2026-10-30T12:00:00.000Z"
  },
  {
    "id": "canon_9780062742469",
    "title": "Hidden Figures: The True Story of Four Black Women and the Space Race",
    "authors": [
      "Margot Lee Shetterly",
      "Laura Freeman"
    ],
    "isbn13": "9780062742469",
    "isbn10": "0062742469",
    "publishedYear": 2018,
    "format": "hardcover",
    "readingStage": "early-reader",
    "ageMin": 5,
    "ageMax": 9,
    "language": "english",
    "tags": [
      "space",
      "stem",
      "biography",
      "history"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/14359131-M.jpg",
    "whyRecommended": "Inspiring picture-book biography of four brilliant mathematicians who powered NASA’s space race.",
    "addedAt": "2026-10-30T12:00:00.000Z"
  },
  {
    "id": "canon_9780803736801",
    "title": "Dragons Love Tacos",
    "authors": [
      "Adam Rubin",
      "Daniel Salmieri"
    ],
    "isbn13": "9780803736801",
    "isbn10": "0803736800",
    "publishedYear": 2012,
    "format": "paperback",
    "readingStage": "early-reader",
    "ageMin": 4,
    "ageMax": 8,
    "language": "english",
    "tags": [
      "humor",
      "dragons",
      "food",
      "adventure"
    ],
    "coverUrl": "https://covers.openlibrary.org/b/id/14028757-M.jpg",
    "whyRecommended": "Deadpan comedy about party-loving dragons, delicious tacos, and one spicy salsa mishap.",
    "addedAt": "2026-10-30T12:00:00.000Z"
  }
]);
