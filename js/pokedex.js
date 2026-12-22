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

// ---------- Descriptions des cartes ----------
// Chaque description est assemblée à partir de trois morceaux (type, rang, région)
// choisis selon le numéro du Pokémon : deux cartes voisines n'ont presque jamais le même texte.
const LORE_BY_TYPE = {
  "Plante": [
    "Il puise son énergie dans la lumière du matin et s'assoupit dès que le ciel se couvre.",
    "Là où il se repose, l'herbe repousse plus verte en quelques jours.",
    "Les feuilles qui l'entourent frémissent à son approche, même sans vent.",
    "Il dégage un parfum de terre mouillée qui apaise les voyageurs fatigués."
  ],
  "Feu": [
    "La chaleur qu'il dégage suffit à sécher la rosée sur plusieurs mètres.",
    "Sa flamme change de couleur selon son humeur : bleue quand il est calme, rouge vif au combat.",
    "On raconte qu'il réchauffe les campements perdus pendant les nuits d'hiver.",
    "Des étincelles s'échappent de lui à chaque éclat de rire."
  ],
  "Eau": [
    "Il suit les courants pendant des jours sans jamais se fatiguer.",
    "Son chant se propage sous la surface et guide les bancs égarés.",
    "Il sent l'arrivée de la pluie bien avant que les nuages n'apparaissent.",
    "Les reflets sur sa peau imitent le scintillement d'un lac au soleil."
  ],
  "Électrik": [
    "L'air crépite autour de lui les jours d'orage.",
    "Il recharge son énergie en se blottissant près des lignes électriques.",
    "Un simple frisson de sa part peut faire clignoter toutes les lumières d'une maison.",
    "Ses réflexes sont si vifs qu'il esquive les gouttes de pluie."
  ],
  "Glace": [
    "Son souffle dessine des fleurs de givre sur les vitres.",
    "Il ne se sent vraiment chez lui que lorsque la neige tombe à gros flocons.",
    "Les flaques gèlent instantanément sous ses pas.",
    "Il sculpte des abris de glace d'une précision étonnante."
  ],
  "Combat": [
    "Il s'entraîne chaque matin avant le lever du soleil, sans jamais sauter une séance.",
    "Il respecte profondément les adversaires qui ne baissent jamais les bras.",
    "Ses poings frappent si vite que l'œil ne voit qu'un souffle d'air.",
    "Il médite longuement après chaque combat pour en tirer une leçon."
  ],
  "Poison": [
    "Les couleurs vives de son corps avertissent les curieux de garder leurs distances.",
    "Il se plaît dans les marais où personne n'ose s'aventurer.",
    "Une seule goutte de ce qu'il sécrète suffit à faire faner une fleur.",
    "Il est bien plus doux qu'il n'y paraît avec ceux qui gagnent sa confiance."
  ],
  "Sol": [
    "Il creuse des galeries si longues qu'elles relient parfois deux villages.",
    "Il sent les tremblements de la terre bien avant les humains.",
    "La poussière qu'il soulève forme des tourbillons visibles de loin.",
    "Il aime se rouler dans la terre chaude après une averse."
  ],
  "Vol": [
    "Il plane des heures durant en profitant des courants chauds.",
    "On le voit souvent tracer de grands cercles au-dessus des falaises.",
    "Il connaît par cœur la direction de tous les vents de sa région.",
    "Ses plumes changent légèrement de teinte au fil des saisons."
  ],
  "Psy": [
    "Il devine souvent ce que pense son Dresseur avant même qu'il ne parle.",
    "Les objets se mettent à flotter quand il se concentre trop fort.",
    "Ses rêves seraient si puissants qu'ils s'invitent dans ceux des autres.",
    "Il fixe parfois un point vide pendant des minutes, comme s'il voyait l'avenir."
  ],
  "Insecte": [
    "Il travaille sans relâche et ne gaspille jamais rien de ce qu'il trouve.",
    "Ses antennes captent la moindre vibration dans les herbes hautes.",
    "Il se cache sous les feuilles pendant la journée et sort au crépuscule.",
    "Il communique avec ses semblables par de minuscules battements d'ailes."
  ],
  "Roche": [
    "Son corps est si dur que les marteaux rebondissent dessus.",
    "Il peut rester immobile si longtemps que la mousse finit par le recouvrir.",
    "Il se nourrit des minéraux qu'il trouve au fond des grottes.",
    "Chaque éraflure sur sa carapace raconte une ancienne bataille."
  ],
  "Spectre": [
    "Il adore surprendre les promeneurs en apparaissant juste derrière eux.",
    "La température baisse brusquement dans les pièces qu'il traverse.",
    "On l'entend rire doucement dans les maisons abandonnées.",
    "Il se glisse à travers les murs comme s'ils n'existaient pas."
  ],
  "Dragon": [
    "Son rugissement fait trembler les montagnes environnantes.",
    "Il ne se montre qu'aux Dresseurs dont il juge le cœur sincère.",
    "Sa force grandit avec les années et semble ne jamais avoir de limite.",
    "Les anciens racontent qu'il veille sur les vallées cachées depuis des siècles."
  ],
  "Ténèbres": [
    "Il se fond dans l'obscurité et ne laisse briller que ses yeux.",
    "Il préfère agir la nuit, quand tout le monde dort.",
    "Rusé et joueur, il adore dérober les objets brillants.",
    "On le croit souvent méchant, alors qu'il est surtout très méfiant."
  ],
  "Acier": [
    "Son corps métallique résonne comme une cloche lorsqu'on le frappe.",
    "Il ne rouille jamais, même après des jours sous la pluie.",
    "Il polit sa carapace avec soin jusqu'à pouvoir s'y refléter.",
    "Il supporte des températures qui feraient fondre bien des armures."
  ],
  "Fée": [
    "Une poussière scintillante flotte dans l'air derrière lui.",
    "Il aime les endroits fleuris et les sourires sincères.",
    "Sa simple présence semble rendre les gens plus joyeux.",
    "On dit qu'il danse au clair de lune quand personne ne regarde."
  ],
  "Normal": [
    "Curieux de tout, il s'approche volontiers des humains.",
    "Il s'adapte à presque tous les milieux, des forêts aux grandes villes.",
    "Il passe ses journées à explorer et ses soirées à dormir profondément.",
    "Sa bonne humeur est contagieuse pour tous ceux qui l'entourent."
  ]
};

const LORE_BY_RANK = {
  mythical: [
    "Très peu de personnes peuvent affirmer l'avoir déjà vu de leurs propres yeux.",
    "Son existence a longtemps été considérée comme une simple légende.",
    "Les rares témoignages à son sujet ne se ressemblent jamais."
  ],
  legendary: [
    "Les récits anciens lui attribuent la naissance de paysages entiers.",
    "Sa puissance est telle que les plus grands Dresseurs le respectent.",
    "Il n'apparaît que lorsque l'équilibre du monde est menacé."
  ],
  pseudo: [
    "Il atteint ce stade après une très longue évolution, ce qui le rend redoutable.",
    "Les Dresseurs qui le possèdent l'ont élevé avec une patience infinie."
  ],
  fossil: [
    "Il a été ramené à la vie à partir d'un fossile vieux de plusieurs millénaires.",
    "Il vivait déjà à une époque où les continents n'avaient pas leur forme actuelle."
  ],
  special: [
    "Son origine reste un mystère que les chercheurs tentent encore d'éclaircir.",
    "Il ne ressemble à aucune autre espèce connue."
  ],
  B: [
    "Encore jeune, il découvre le monde avec beaucoup d'enthousiasme.",
    "Il grandit vite lorsqu'on lui donne beaucoup d'attention.",
    "Il est souvent le tout premier compagnon des jeunes Dresseurs."
  ],
  M: [
    "Il a déjà beaucoup appris, mais son évolution n'est pas terminée.",
    "Plus fort qu'avant, il reste parfois maladroit avec sa nouvelle taille."
  ],
  F: [
    "Arrivé au sommet de son évolution, il impose le respect par son calme.",
    "Son expérience fait de lui un allié précieux en combat.",
    "Il protège volontiers les plus jeunes de son espèce."
  ],
  S: [
    "Il n'évolue pas, mais compense largement par son caractère unique.",
    "Il a sa propre façon de faire, que personne ne peut copier."
  ]
};

const LORE_REGIONS = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unys", "Kalos", "Alola", "Galar", "Paldea"];
const LORE_REGION_LINES = [
  "On le croise surtout dans la région de {r}.",
  "Les habitants de {r} le connaissent bien.",
  "Il a été observé pour la première fois à {r}.",
  "Il fait partie des espèces emblématiques de {r}."
];

function buildLore(id, type1, type2, category, stage, gen) {
  // Petit mélange du numéro pour que les morceaux ne tournent pas tous en même temps
  const h = (id * 2654435761) >>> 0;
  const typeKey = type2 && (h % 3 === 0) ? type2 : type1;
  const typeLines = LORE_BY_TYPE[typeKey] || LORE_BY_TYPE.Normal;
  const rankLines = LORE_BY_RANK[category] || LORE_BY_RANK[stage] || LORE_BY_RANK.S;
  const parts = [typeLines[h % typeLines.length], rankLines[(h >>> 4) % rankLines.length]];
  // Une carte sur deux ajoute sa région d'origine
  if ((h >>> 8) % 2 === 0) {
    const region = LORE_REGIONS[gen - 1] || "Kanto";
    parts.push(LORE_REGION_LINES[(h >>> 10) % LORE_REGION_LINES.length].replace("{r}", region));
  }
  return parts.join(" ");
}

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
  const secondaryType = officialPair[1] && officialPair[1] !== primaryType ? officialPair[1] : null;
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

  const lore = buildLore(id, primaryType, secondaryType, category, EVO_STAGES.charAt(id - 1), genObj.gen);
  const frName = FR_POKEMON_NAMES[id - 1] || ("Pokémon #" + String(id).padStart(3, "0"));

  DEX.push({
    id,
    name: frName,
    gen: genObj.gen,
    type1: primaryType,
    type2: secondaryType,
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

// ---------- Images des Pokémon ----------
// Tout ce qui est affiché en petit ou en moyen est SUR LE SITE (img/pokemon/, fabriqué par
// outils/miniatures-pokemon.py) : 240 px en WebP, ~12 Ko, normal et Shiny, pour les 1025.
// Avant, elles passaient par un service extérieur (wsrv.nl) qui répondait « introuvable »
// pour certains Pokémon : la carte restait vide. Seules les grandes images (475 px : fiche
// d'une carte, tirage) viennent encore de l'extérieur, avec la miniature affichée dessous.
const POKE_SPRITES = "https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/";
const POKE_GITHUB = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/";
const POKE_LOCAL = new URL("img/pokemon/", document.baseURI).href;

// Grande illustration officielle (475 px)
function getSpriteUrl(id, isShiny) {
  return `${POKE_SPRITES}other/official-artwork/${isShiny ? "shiny/" : ""}${id}.png`;
}

// Rendus Pokémon HOME (style Full Art) : existent pour les 1025 Pokémon, normaux et Shinys
function getHomeSpriteUrl(id, isShiny) {
  return `${POKE_GITHUB}other/home/${isShiny ? "shiny/" : ""}${id}.png`;
}

// Petit pixel art (96 px, moins de 1 Ko) : longues listes, cartes manquantes du Classeur
function getSmallSprite(id, isShiny) {
  return `${POKE_LOCAL}mini/${isShiny ? "shiny/" : ""}${id}.webp`;
}

// Miniature (240 px). Demandée plus grande (Boutique, combats, gros avatars) : la grande image.
function getSpriteThumbUrl(id, isShiny, width = 240) {
  return width > 240 ? getSpriteUrl(id, isShiny) : `${POKE_LOCAL}${isShiny ? "shiny/" : ""}${id}.webp`;
}

// Quel Pokémon montre cette image ? (d'après son adresse, quel que soit le serveur)
function spriteFromSrc(src) {
  const m = /(?:\/img\/pokemon\/(?:mini\/)?|\/official-artwork\/|\/other\/home\/|\/sprites\/pokemon\/)(shiny\/)?(\d+)\.(?:webp|png)/.exec(src || "");
  return m ? { id: Number(m[2]), shiny: !!m[1] } : null;
}

// Une image ne vient pas : on en essaie une autre, puis on RÉESSAIE (réseau coupé une seconde,
// tunnel, wifi qui change…). Une carte ne reste jamais vide pour de bon : ce qui a échoué est
// redemandé quand le réseau revient ou quand on rouvre l'appli.
const spriteBroken = new Set();
const SPRITE_RETRY_MS = [700, 2000, 5000, 12000];

function spriteFallbackStep(img, id, isShiny) {
  const n = Number(img.dataset.fb) || 0;
  if (!img.dataset.fbFirst) img.dataset.fbFirst = img.src;
  const big = getSpriteUrl(id, isShiny), other = big.replace(POKE_SPRITES, POKE_GITHUB), thumb = getSpriteThumbUrl(id, isShiny);
  const chain = img.dataset.fbFirst === big ? [other, thumb] : img.dataset.fbFirst === thumb ? [big, other] : [thumb, big, other];
  img.dataset.fb = String(n + 1);
  if (n < chain.length) { img.src = chain[n]; return true; }
  const wait = SPRITE_RETRY_MS[n - chain.length];
  if (wait) setTimeout(() => { img.src = getSpriteThumbUrl(id, isShiny); }, wait);
  else spriteBroken.add(img);
  return true;
}

function spriteRetryBroken() {
  const list = [...spriteBroken];
  spriteBroken.clear();
  for (const img of list) {
    const p = img.isConnected && spriteFromSrc(img.src);
    if (!p) continue;
    delete img.dataset.fb;
    delete img.dataset.fbFirst;
    img.src = getSpriteThumbUrl(p.id, p.shiny);
  }
}
window.addEventListener("online", spriteRetryBroken);
document.addEventListener("visibilitychange", () => { if (!document.hidden) spriteRetryBroken(); });

// Même chose quand on ne connaît que l'adresse de l'image (secours général, js/main.js)
function spriteFallbackFromSrc(img) {
  const p = spriteFromSrc(img.getAttribute("src"));
  return p ? spriteFallbackStep(img, p.id, p.shiny) : false;
}

// À appeler sur une <img> de Pokémon créée en JS
function attachSpriteFallback(img, id, isShiny) {
  img.onerror = () => spriteFallbackStep(img, id, isShiny);
  spritePaintFix(img);
}

// iPhone et Safari : une image arrivée après coup dans un cadre découpé (coins coupés) peut
// rester invisible jusqu'au prochain dessin. On force ce dessin dès qu'elle est chargée.
const IS_WEBKIT = /applewebkit/i.test(navigator.userAgent) && !/chrome|chromium|android/i.test(navigator.userAgent);
function spritePaintFix(img) {
  if (!IS_WEBKIT) return;
  img.addEventListener("load", () => {
    img.style.opacity = "0.99";
    requestAnimationFrame(() => requestAnimationFrame(() => { img.style.opacity = ""; }));
  });
}
