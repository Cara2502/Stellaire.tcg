// ============================================================
// Stellaire TCG — Pokédex
// Raretés, types, construction des 1025 Pokémon, valeur des cartes, images.
// ============================================================

const MYTHICAL_IDS = new Set([
  151, 251, 385, 386, 489, 490, 491, 492, 493, 494, 647, 648, 649,
  719, 720, 721, 801, 802, 807, 808, 809, 893,
  1025
]);

const LEGENDARY_IDS = new Set([
  144, 145, 146, 150, 243, 244, 245, 249, 250, 377, 378, 379, 380, 381,
  382, 383, 384, 480, 481, 482, 483, 484, 485, 486, 487, 488, 638, 639,
  640, 641, 642, 643, 644, 645, 646, 716, 717, 718, 772, 773, 785, 786,
  787, 788, 789, 790, 791, 792, 800, 888, 889, 890, 891, 892, 894, 895,
  896, 897, 898, 905, 1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015, 1016, 1017, 1024
]);

const PSEUDO_LEG_IDS = new Set([
  149, 248, 373, 376, 445, 635, 706, 784, 887, 998
]);

const FOSSIL_IDS = new Set([
  138, 139, 140, 141, 142, 345, 346, 347, 348, 408, 409, 410, 411,
  564, 565, 566, 567, 696, 697, 698, 699, 880, 881, 882, 883
]);

// Unités "spéciales" (Ultra-Chimères et Paradoxes) : rareté Ultra Rare
const SPECIAL_IDS = new Set([
  793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806,
  984, 985, 986, 987, 988, 989, 990, 991, 992, 993, 994, 995,
  1005, 1006, 1009, 1010, 1020, 1021, 1022, 1023
]);

// Évolutions finales des starters : Ultra Rare
const STARTER_FINAL_IDS = new Set([
  3, 6, 9, 154, 157, 160, 254, 257, 260, 389, 392, 395, 497, 500, 503,
  652, 655, 658, 724, 727, 730, 812, 815, 818, 908, 911, 914
]);

// Pokémon emblématiques : Ultra Rare
const ICONIC_IDS = new Set([
  25, 59, 94, 130, 131, 133, 134, 135, 136, 143, 196, 197, 282, 448, 470, 471, 571, 700, 778
]);

// Stade d'évolution de chaque Pokémon (index = n° - 1)
// B = premier stade / bébé (évolue)   M = stade intermédiaire
// F = forme finale d'une lignée       S = sans évolution
const EVO_STAGES = (
  "BMFBMFBMFBMFBMFBMFBFBFBFMFBFBMFBMFMFBFMFBMBMFBFBFBFBFBFBMBFBMFBMFBMFBMFBFBMFBFBFBMSBFBFBFBFBMFBBFBFBFBFBFFFBBFBMMBSBMBFBFMBFMMSSBFSSBFFFBBFBFSFSSSBMFSS" + // Gen I (#001-#151)
  "BMFBMFBMFBFBFBFBFFBFBBBBMBFBMFFMFFFBMFBBFBBFFFBFBSFBBFBBFBFBFSSBBMBFBMBBFSFSBFFBFMBSBFBBBSFSSSBMFSSS" + // Gen II (#152-#251)
  "BMFBMFBMFBFBMBMFMFBMFBMFBFBFBMFBFBFBMFBFFBMFBFBBBFSSBMFBFBFSSSSMBFBFBFBFSBFSBMFBFBFSSSSBFBFBFBFBFBFSSBFBMSFSBBFBMFBFFSSBMFBMFSSSSSSSSSS" + // Gen III (#252-#386)
  "BMFBMFBMFBMFBFBFBMFBFBFBFBFFBFSBFBFBFFBFBFFFBFBBFBFBBBSSBMFBBFBFBFBFSBFBBFFFFFFFFFFFFFFFFFFFSSSSSSSSSSSSSSS" + // Gen IV (#387-#493)
  "SBMFBMFBMFBFBMFBFBFBFBFBFBMFBFBMFBFBFSBMFBMFSSBMFBMFBFBFBBMFBFSBFBFSBFBFBFBFBFBFBMFBMFBFBMFBFSBFBFBFSBFBFBMFBMFBFBMFBMFBFSBFSBFSBFBMSBFBFSSBMFBFSSSSSSSSSSSS" + // Gen V (#494-#649)
  "BMFBMFBMFBFBMFBMFBFBMFBFBFSBFBMFBFBFBFBFBFBFBFBFBFFSSSBMFSBFBFBFBFSSSSSS" + // Gen VI (#650-#721)
  "BMFBMFBMFBMFBFBMFBFSBFBFSBFBFBFBFBFBFBFBMFSSSBFBFSSSSSSSSSSSBMFSSSSBMFFSSSSSSSSSSBFSSSBF" + // Gen VII (#722-#809)
  "BMFBMFBMFBFBMFBMFBFBFBFBFBFBMFBFFBFSBFBFBFBFBFBMFBMFFFFFFFBFSSBFSSSSBFSSSSBBMFSSSSSSSSSSSFFFFFFS" + // Gen VIII (#810-#905)
  "BMFBMFBMFBFBFBFBMFBFBFBMFSBMFBFFBFBFBFBFBFBFSBFBFBFBMFBFSBFBFSSBFBFSBFSSSFFFFFSSSSSSSSSSSSBMFBFSSSSSSSSSSMBFSSSSFFSSSSSS" // Gen IX (#906-#1025)
);

const TYPES_FR = [
  "Plante", "Feu", "Eau", "Électrik", "Glace", "Combat", "Poison", "Sol",
  "Vol", "Psy", "Insecte", "Roche", "Spectre", "Dragon", "Ténèbres", "Acier", "Fée", "Normal"
];

const LORE_TEMPLATES = [
  "Veille silencieusement sur son territoire et réagit au moindre changement d'énergie.",
  "Sa présence éveille une brise particulière qui annonce un changement de climat.",
  "Il ajuste sa posture et son souffle pour garder l'équilibre face au danger.",
  "Ses mouvements précis trahissent une longue habitude des milieux sauvages.",
  "Une lueur discrète parcourt son corps lorsqu'il concentre sa puissance.",
  "Il observe les voyageurs de loin avant de décider de s'approcher ou non."
];

const GEN_RANGES = [
  { gen: 1, start: 1, end: 151, label: "Gen I" },
  { gen: 2, start: 152, end: 251, label: "Gen II" },
  { gen: 3, start: 252, end: 386, label: "Gen III" },
  { gen: 4, start: 387, end: 493, label: "Gen IV" },
  { gen: 5, start: 494, end: 649, label: "Gen V" },
  { gen: 6, start: 650, end: 721, label: "Gen VI" },
  { gen: 7, start: 722, end: 809, label: "Gen VII" },
  { gen: 8, start: 810, end: 905, label: "Gen VIII" },
  { gen: 9, start: 906, end: 1025, label: "Gen IX" }
];


const DEX = [];
for (let id = 1; id <= TOTAL_DEX; id++) {
  const genObj = GEN_RANGES.find(g => id >= g.start && id <= g.end) || GEN_RANGES[0];
  const officialPair = OFFICIAL_TYPES_1025[id - 1] || ["Normal", null];
  const primaryType = officialPair[0];
  const secondaryType = officialPair[1] || null;
  let category = "standard";
  let normalRarity = "Commune";

  if (MYTHICAL_IDS.has(id)) {
    category = "mythical";
    normalRarity = "Mythique";
  } else if (LEGENDARY_IDS.has(id)) {
    category = "legendary";
    normalRarity = "Légendaire";
  } else if (PSEUDO_LEG_IDS.has(id)) {
    category = "pseudo";
    normalRarity = "Ultra Rare";
  } else if (FOSSIL_IDS.has(id)) {
    category = "fossil";
    normalRarity = "Rare";
  } else if (SPECIAL_IDS.has(id)) {
    category = "special";
    normalRarity = "Ultra Rare";
  } else if (STARTER_FINAL_IDS.has(id) || ICONIC_IDS.has(id)) {
    normalRarity = "Ultra Rare";
  } else {
    // Rareté logique selon le stade d'évolution
    const stage = EVO_STAGES.charAt(id - 1);
    if (stage === "F") normalRarity = "Rare";
    else if (stage === "B") normalRarity = "Commune";
    else normalRarity = "Peu commune"; // M (intermédiaire) ou S (sans évolution)
  }

  const lore = LORE_TEMPLATES[id % LORE_TEMPLATES.length];
  const frName = FR_POKEMON_NAMES[id - 1] || ("Pokémon #" + String(id).padStart(3, "0"));

  DEX.push({
    id,
    name: frName,
    gen: genObj.gen,
    genLabel: genObj.label,
    type1: primaryType,
    type2: secondaryType && secondaryType !== primaryType ? secondaryType : null,
    category,
    normalRarity,
    lore
  });
}

function getShinyRarity(dexItem) {
  if (dexItem.category === "mythical") return "Shiny Stellaire";
  if (dexItem.category === "legendary" || dexItem.category === "pseudo" || dexItem.category === "special") return "Shiny UR";
  if (dexItem.category === "fossil" || dexItem.normalRarity === "Ultra Rare" || dexItem.normalRarity === "Rare") {
    return "Shiny SR";
  }
  return "Shiny R";
}

function getCardValue(rarity, isShiny) {
  const baseMap = {
    "Commune": 12,
    "Peu commune": 25,
    "Rare": 65,
    "Ultra Rare": 140,
    "Légendaire": 260,
    "Mythique": 420,
    "Shiny R": 110,
    "Shiny SR": 220,
    "Shiny UR": 380,
    "Shiny Stellaire": 600
  };
  return baseMap[rarity] || (isShiny ? 120 : 15);
}

function getSpriteUrl(id, isShiny) {
  if (isShiny) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${id}.png`;
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

function getFallbackSprite(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
}
