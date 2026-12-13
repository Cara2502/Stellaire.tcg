// ============================================================
// Stellaire TCG — Moteur des combats de l'Arène
//
// Les règles, et rien d'autre : ce fichier ne touche jamais à la page.
//  - ton équipe de 6 : 1 Pokémon ACTIF devant, les autres sur le BANC ;
//  - à chaque tour tu poses 1 ASTRE (l'énergie) sur le Pokémon de ton choix ;
//  - chaque Pokémon a 2 attaques : une petite (1 Astre) et une grosse
//    (2 ou 3 Astres) avec un effet qui dépend de son type ;
//  - tu pioches des OBJETS (Potion, Repli…) ;
//  - le premier qui met 3 Pokémon K.O. gagne 3 ÉCLATS et remporte le combat.
//
// Comment ça marche : step(combat, camp, action) modifie l'objet « combat »
// et renvoie la liste de ce qui vient de se passer (les « événements »).
// L'écran de combat rejoue ces événements un par un avec ses animations.
// Le hasard vient toujours du « rng » qu'on lui donne : même hasard,
// même combat (pratique pour tester avec Node).
// ============================================================
import { TEAM_SIZE, MAX_CARD_LEVEL, SHINY_TIER_ODDS, isValidCardKey } from "../core/config.js";
import { DEX, cardFromKey, getShinyRarity, makeCard } from "../data/dex.js";
import { typeColor } from "../data/rarity.js";
import { getCardStats, getCardPower } from "./stats.js";

// Même clé que l'ancien site : un combat en cours doit pouvoir être repris
export const BATTLE_SAVE_KEY = "stellaire_tcg_combat_v1";
export const ECLATS_TO_WIN = 3;
export const HAND_MAX = 5;
export const START_HAND = 2;
export const MAX_ASTRES = 6;
export const MAX_HALF_TURNS = 90;   // sécurité : au-delà, on compte les Éclats
export const ULT_MAX = 100;         // Jauge Stellaire pleine
export const ULT_MOVE = 2;          // n° de la Frappe Stellaire (0 = petite attaque, 1 = grosse)
export const SKY_BONUS = 1.2;       // Ciel du jour : +20 % pour les attaques du type à l'honneur
export const PERFECT_BONUS = 20;    // pièces en plus si aucun de tes Pokémon n'est K.O.

// ============================================================
// Les dresseurs de l'Arène
// ============================================================
// Table des types (attaquant → défenseur)
export const TYPE_CHART = {
  "Normal":   { strong: [], weak: ["Roche", "Acier"], immune: ["Spectre"] },
  "Feu":      { strong: ["Plante", "Glace", "Insecte", "Acier"], weak: ["Feu", "Eau", "Roche", "Dragon"], immune: [] },
  "Eau":      { strong: ["Feu", "Sol", "Roche"], weak: ["Eau", "Plante", "Dragon"], immune: [] },
  "Plante":   { strong: ["Eau", "Sol", "Roche"], weak: ["Feu", "Plante", "Poison", "Vol", "Insecte", "Dragon", "Acier"], immune: [] },
  "Électrik": { strong: ["Eau", "Vol"], weak: ["Électrik", "Plante", "Dragon"], immune: ["Sol"] },
  "Glace":    { strong: ["Plante", "Sol", "Vol", "Dragon"], weak: ["Feu", "Eau", "Glace", "Acier"], immune: [] },
  "Combat":   { strong: ["Normal", "Glace", "Roche", "Ténèbres", "Acier"], weak: ["Poison", "Vol", "Psy", "Insecte", "Fée"], immune: ["Spectre"] },
  "Poison":   { strong: ["Plante", "Fée"], weak: ["Poison", "Sol", "Roche", "Spectre"], immune: ["Acier"] },
  "Sol":      { strong: ["Feu", "Électrik", "Poison", "Roche", "Acier"], weak: ["Plante", "Insecte"], immune: ["Vol"] },
  "Vol":      { strong: ["Plante", "Combat", "Insecte"], weak: ["Électrik", "Roche", "Acier"], immune: [] },
  "Psy":      { strong: ["Combat", "Poison"], weak: ["Psy", "Acier"], immune: ["Ténèbres"] },
  "Insecte":  { strong: ["Plante", "Psy", "Ténèbres"], weak: ["Feu", "Combat", "Poison", "Vol", "Spectre", "Acier", "Fée"], immune: [] },
  "Roche":    { strong: ["Feu", "Glace", "Vol", "Insecte"], weak: ["Combat", "Sol", "Acier"], immune: [] },
  "Spectre":  { strong: ["Psy", "Spectre"], weak: ["Ténèbres"], immune: ["Normal"] },
  "Dragon":   { strong: ["Dragon"], weak: ["Acier"], immune: ["Fée"] },
  "Ténèbres": { strong: ["Psy", "Spectre"], weak: ["Combat", "Ténèbres", "Fée"], immune: [] },
  "Acier":    { strong: ["Glace", "Roche", "Fée"], weak: ["Feu", "Eau", "Électrik", "Acier"], immune: [] },
  "Fée":      { strong: ["Combat", "Dragon", "Ténèbres"], weak: ["Feu", "Poison", "Acier"], immune: [] }
};

// Du plus facile au plus dur (1 essai chacun par jour)
//  - img : le dresseur a son portrait (img/arene/<id>.webp)
//  - bg : décor de l'arène (fond-<bg>.webp) si le dresseur n'a pas le sien
//  - typed : l'équipe est du type du « Ciel du jour »
//  - mirror : l'équipe copie les raretés et le niveau de TON équipe
//  - stars : difficulté affichée (1 à 5)
export const ARENA_OPPONENTS = [
  {
    id: "novice", name: "Dresseur Débutant", level: 1, img: true, stars: 1,
    rarities: ["Commune", "Commune", "Peu commune", "Peu commune", "Commune", "Peu commune"],
    reward: { rewardCoins: 25 }, rewardText: "+25 pièces"
  },
  {
    id: "ranger", name: "Ranger Céleste", level: 3, img: true, stars: 2,
    rarities: ["Peu commune", "Rare", "Rare", "Peu commune", "Rare", "Ultra Rare"],
    reward: { rewardCoins: 60 }, rewardText: "+60 pièces"
  },
  {
    id: "specialist", name: "Spécialiste du Ciel", level: 4, bg: "ranger", typed: true, stars: 3,
    rarities: ["Rare", "Rare", "Ultra Rare", "Peu commune", "Rare", "Ultra Rare"],
    reward: { rewardBoosters: 1, rewardCoins: 30 }, rewardText: "+1 Booster et +30 pièces"
  },
  {
    id: "champion", name: "Champion d'Arène", level: 5, img: true, stars: 4,
    rarities: ["Rare", "Ultra Rare", "Ultra Rare", "Rare", "Légendaire", "Ultra Rare"],
    reward: { rewardBoosters: 1, rewardCoins: 40 }, rewardText: "+1 Booster et +40 pièces"
  },
  {
    id: "rival", name: "Rival Stellaire", level: 1, bg: "champion", mirror: true, stars: 4,
    rarities: [],
    reward: { rewardCoins: 90 }, rewardText: "+90 pièces"
  },
  {
    id: "master", name: "Maître Stellaire", level: 8, img: true, stars: 5,
    rarities: ["Mythique", "Shiny Stellaire", "Shiny UR", "Légendaire", "Mythique", "Shiny UR"],
    reward: { rewardCoins: 100, rewardShinyCard: 1 }, rewardText: "1 carte Shiny garantie et +100 pièces"
  }
];

// Entraînement : sans limite et sans récompense, contre une équipe aussi forte que la tienne
export const TRAINING_OPPONENT = {
  id: "training", name: "Entraînement", level: 1, bg: "novice", mirror: true, training: true, stars: 0,
  rarities: [], reward: {}, rewardText: "Aucune (combat pour s'entraîner)"
};

export const findOpponent = id => (id === TRAINING_OPPONENT.id ? TRAINING_OPPONENT : ARENA_OPPONENTS.find(o => o.id === id)) || null;

// Ciel du jour : un type est mis à l'honneur, ses attaques font +20 % de dégâts.
// (L'ordre de cette liste compte : il décide du ciel tiré chaque jour.)
export const ARENA_SKIES = {
  "Normal": "Ciel paisible", "Feu": "Ciel ardent", "Eau": "Pluie d'étoiles", "Plante": "Ciel fleuri",
  "Électrik": "Ciel orageux", "Glace": "Ciel givré", "Combat": "Ciel de bataille", "Poison": "Brume toxique",
  "Sol": "Tempête de sable", "Vol": "Grand vent", "Psy": "Aurore psychique", "Insecte": "Ciel bourdonnant",
  "Roche": "Pluie de météores", "Spectre": "Nuit hantée", "Dragon": "Ciel draconique", "Ténèbres": "Éclipse",
  "Acier": "Ciel métallique", "Fée": "Ciel féerique"
};

// Hasard « fixe » : le même texte donne toujours la même suite de nombres
// (l'équipe d'un dresseur est donc la même toute la journée, pour tout le monde)
export function seededRandom(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export function getArenaSky(dayKey) {
  const types = Object.keys(ARENA_SKIES);
  const rand = seededRandom(`${dayKey}:ciel`);
  const type = types[Math.floor(rand() * types.length)] || "Normal";
  return { type, name: ARENA_SKIES[type] };
}

// Si ton équipe est vide, le Rival et l'Entraînement prennent cette petite équipe
const EMPTY_MIRROR = { level: 1, rarities: ["Commune", "Commune", "Peu commune"] };

// Équipe d'un dresseur : [{ key, dex, shiny, rarity, level }]
//   day    : « 2026-12-13 » (les dresseurs gardent la même équipe toute la journée)
//   mirror : { level, rarities } de TON équipe (Rival et Entraînement)
//   rng    : hasard de l'Entraînement, qui change à chaque combat
export function buildOpponentTeam(opp, { day, mirror, rng = Math.random } = {}) {
  const rand = opp.training ? rng : seededRandom(`${day}:${opp.id}`);
  const spec = opp.mirror
    ? (mirror && mirror.rarities && mirror.rarities.length ? mirror : EMPTY_MIRROR)
    : { level: opp.level || 1, rarities: opp.rarities };
  const skyType = opp.typed ? getArenaSky(day).type : null;
  const hasType = d => !skyType || d.type1 === skyType || d.type2 === skyType;
  const used = new Set();
  return spec.rarities.map(rarity => {
    const shiny = rarity.indexOf("Shiny") === 0;
    let all = shiny ? DEX.filter(d => getShinyRarity(d) === rarity) : DEX.filter(d => d.normalRarity === rarity);
    if (skyType) {
      // Spécialiste : uniquement des Pokémon du type du jour (rareté proche si besoin)
      const typed = all.filter(hasType);
      all = typed.length ? typed : DEX.filter(hasType);
    }
    const pool = all.filter(d => !used.has(d.id)); // jamais deux fois le même Pokémon
    const list = pool.length ? pool : all;
    const dex = list[Math.floor(rand() * list.length)] || DEX[0];
    used.add(dex.id);
    return { dex, shiny, rarity, key: `${dex.id}_${shiny ? "S" : "N"}`, level: spec.level };
  });
}

// Puissance d'une équipe : liste de { key, level }
export function teamPower(list) {
  let sum = 0;
  for (const it of list) {
    const card = cardFromKey(it.key);
    if (card) sum += getCardPower(card, it.level || 1);
  }
  return sum;
}

// Carte Shiny offerte par le Maître : mêmes chances de palier que dans un booster
export function rollShinyCard(rng = Math.random) {
  const TIERS = ["Shiny Stellaire", "Shiny UR", "Shiny SR", "Shiny R"];
  const r = rng();
  const { stellaire, ur, sr } = SHINY_TIER_ODDS;
  const target = r < stellaire ? TIERS[0] : r < stellaire + ur ? TIERS[1] : r < stellaire + ur + sr ? TIERS[2] : TIERS[3];
  const start = TIERS.indexOf(target);
  const order = TIERS.slice(start).concat(TIERS.slice(0, start).reverse());
  for (const tier of order) {
    const list = DEX.filter(d => getShinyRarity(d) === tier);
    if (list.length) return makeCard(list[Math.floor(rng() * list.length)].id, true);
  }
  return makeCard(DEX[Math.floor(rng() * DEX.length)].id, true);
}

// ============================================================
// Attaques, objets, statuts
// ============================================================
// Noms d'attaques (inventés) et effet de la grosse attaque, par type
const MOVE_BOOK = {
  "Feu":      { light: ["Braise vive", "Étincelle ardente"], heavy: ["Brasier stellaire", "Fournaise"], fx: "burn" },
  "Eau":      { light: ["Jet d'écume", "Bulles d'écume"], heavy: ["Raz-de-marée", "Torrent céleste"], fx: "surge" },
  "Plante":   { light: ["Fouet de lierre", "Graine piquante"], heavy: ["Sève vitale", "Floraison"], fx: "drain" },
  "Électrik": { light: ["Décharge", "Étincelle bleue"], heavy: ["Foudre stellaire", "Orage magnétique"], fx: "par" },
  "Glace":    { light: ["Grêlon", "Souffle froid"], heavy: ["Bise polaire", "Prison de givre"], fx: "chill" },
  "Combat":   { light: ["Coup de paume", "Balayette"], heavy: ["Poing météore", "Uppercut tonnerre"], fx: "fist" },
  "Poison":   { light: ["Aiguillon", "Crachat acide"], heavy: ["Nuage toxique", "Venin noir"], fx: "psn" },
  "Sol":      { light: ["Jet de sable", "Coup de talon"], heavy: ["Grande faille", "Secousse"], fx: "quake" },
  "Vol":      { light: ["Bourrasque", "Coup d'aile"], heavy: ["Piqué céleste", "Tornade"], fx: "dodge" },
  "Psy":      { light: ["Onde mentale", "Choc psychique"], heavy: ["Mirage", "Distorsion"], fx: "conf" },
  "Insecte":  { light: ["Mandibules", "Piqûre"], heavy: ["Essaim", "Nuée vrombissante"], fx: "swarm" },
  "Roche":    { light: ["Jet de pierres", "Caillasse"], heavy: ["Rempart", "Éboulis"], fx: "shield" },
  "Spectre":  { light: ["Ombre furtive", "Frisson"], heavy: ["Hantise", "Voile spectral"], fx: "hex" },
  "Dragon":   { light: ["Écaille tranchante", "Souffle draconique"], heavy: ["Colère du dragon", "Comète draconique"], fx: "dragon" },
  "Ténèbres": { light: ["Morsure sombre", "Coup en traître"], heavy: ["Nuit noire", "Embuscade"], fx: "dark" },
  "Acier":    { light: ["Griffe d'acier", "Tête de fer"], heavy: ["Lame perçante", "Canon d'acier"], fx: "pierce" },
  "Fée":      { light: ["Câlin", "Poudre féerique"], heavy: ["Aurore", "Bénédiction"], fx: "fairy" },
  "Normal":   { light: ["Élan", "Coup de tête"], heavy: ["Assaut total", "Cri du cœur"], fx: "draw" }
};

// Effet de la grosse attaque : texte + puissance (les effets forts tapent un peu moins)
export const MOVE_FX = {
  burn:   { power: 0.85, text: "Brûle la cible : elle perd des PV pendant 3 tours." },
  psn:    { power: 0.85, text: "Empoisonne la cible : elle perd 10 % de ses PV à chaque tour." },
  par:    { power: 0.85, text: "Pile : la cible est paralysée (ni attaque ni retraite à son prochain tour)." },
  conf:   { power: 0.85, text: "La cible devient confuse : pile ou face à chaque attaque." },
  drain:  { power: 0.9,  text: "Soigne ton Pokémon de la moitié des dégâts infligés." },
  surge:  { power: 0.9,  text: "+15 % de dégâts par Astre en plus du coût (jusqu'à +30 %)." },
  chill:  { power: 0.85, text: "Givre : la prochaine attaque de la cible fait 40 % de dégâts en moins." },
  fist:   { power: 0.85, text: "Pile : +50 % de dégâts." },
  quake:  { power: 0.9,  text: "Touche aussi chaque Pokémon du banc adverse (20 % des dégâts)." },
  dodge:  { power: 0.9,  text: "Pile : ton Pokémon esquive la prochaine attaque." },
  swarm:  { power: 0.8,  text: "Lance 2 pièces : +35 % de dégâts par pile." },
  shield: { power: 0.9,  text: "Ton Pokémon subit 40 % de dégâts en moins au prochain tour." },
  pierce: { power: 1,    text: "Ignore la moitié de la Défense de la cible." },
  hex:    { power: 0.9,  text: "Retire 1 Astre au Pokémon adverse." },
  dragon: { power: 1.25, text: "Surpuissant, mais ton Pokémon défausse 1 Astre." },
  dark:   { power: 0.85, text: "+40 % de dégâts si la cible est déjà blessée." },
  fairy:  { power: 0.85, text: "Soigne 15 % des PV de toute ton équipe." },
  draw:   { power: 0.9,  text: "Pioche 2 Objets." }
};

// Objets qu'on pioche (1 par tour). target : "own" = un de tes Pokémon, "bench" = ton banc, "none" = personne
export const ITEM_DEFS = {
  potion: { name: "Potion", target: "own", weight: 30, text: "Soigne 30 % des PV d'un de tes Pokémon." },
  astre:  { name: "Astre filant", target: "own", weight: 22, text: "Pose un Astre en plus sur un de tes Pokémon." },
  switch: { name: "Repli", target: "bench", weight: 16, text: "Échange ton Pokémon actif avec un Pokémon du banc, sans payer." },
  boost:  { name: "Poudre d'étoile", target: "none", weight: 18, text: "+30 % de dégâts pour ton attaque de ce tour." },
  cure:   { name: "Antidote stellaire", target: "own", weight: 14, text: "Guérit les statuts (poison, brûlure…) et soigne 10 % des PV." }
};

export const STATUS_LABELS = {
  psn: "Poison", brn: "Brûlure", par: "Paralysie", conf: "Confusion", chill: "Givre", shield: "Protégé", dodge: "Esquive"
};
const CURABLE = ["psn", "brn", "par", "conf", "chill"];

// Plus le dresseur est fort, plus il joue bien
const AI_SMART = { novice: 0.35, ranger: 0.6, specialist: 0.75, champion: 0.85, rival: 0.9, master: 1, training: 0.6 };

const BIG_RARITIES = new Set(["Ultra Rare", "Légendaire", "Mythique", "Shiny SR", "Shiny UR", "Shiny Stellaire"]);

const round10 = n => Math.round(n / 10) * 10;
export const otherSide = side => (side === "me" ? "foe" : "me");

// ============================================================
// Fiche de combat d'une carte
// ============================================================
export function typeMult(type, defDex) {
  const chart = TYPE_CHART[type];
  if (!chart) return 1;
  let m = 1;
  for (const d of [defDex.type1, defDex.type2]) {
    if (!d) continue;
    if (chart.strong.includes(d)) m *= 1.4;
    else if (chart.weak.includes(d)) m *= 0.75;
    else if (chart.immune.includes(d)) m *= 0.5;
  }
  return Math.max(0.4, Math.min(2, m));
}

function buildMoves(card) {
  const t1 = card.dex.type1;
  const t2 = card.dex.type2 || t1;
  const bookH = MOVE_BOOK[t1] || MOVE_BOOK.Normal;
  const bookL = MOVE_BOOK[t2] || MOVE_BOOK.Normal;
  const id = card.dex.id;
  // Les cartes rares et les formes finales ont une grosse attaque à 3 Astres
  const heavyCost = BIG_RARITIES.has(card.rarity) || card.dex.stage === "F" ? 3 : 2;
  const fx = bookH.fx;
  return [
    { name: bookL.light[id % 2], type: t2, cost: 1, power: 0.5, fx: null, text: "" },
    { name: bookH.heavy[(id >> 1) % 2], type: t1, cost: heavyCost, power: (heavyCost === 3 ? 1.25 : 1.1) * MOVE_FX[fx].power, fx, text: MOVE_FX[fx].text }
  ];
}

const infoCache = new Map();
// { card, stats, moves, retreat (Astres à payer), maxHp, color }
export function fighterInfo(key, lvl) {
  const ck = `${key}@${lvl}`;
  let info = infoCache.get(ck);
  if (info) return info;
  const card = cardFromKey(key);
  const stats = getCardStats(card, lvl);
  const avg = (stats.pv + stats.atq + stats.def + stats.vit) / 4;
  info = {
    card,
    stats,
    moves: buildMoves(card),
    // Les Pokémon rapides battent en retraite gratuitement
    retreat: stats.vit >= avg * 1.12 ? 0 : stats.vit >= avg * 0.9 ? 1 : 2,
    maxHp: Math.max(80, round10(stats.pv * 3.2)),
    color: typeColor(card.dex.type1)
  };
  infoCache.set(ck, info);
  return info;
}
export const infoOf = m => fighterInfo(m.key, m.lvl);

// Frappe Stellaire : gratuite (0 Astre), très puissante, jamais « peu efficace ».
// Disponible quand la Jauge Stellaire est pleine (elle se remplit en frappant et en encaissant).
const ultMove = info => ({
  name: "Frappe Stellaire", type: info.card.dex.type1, cost: 0, power: 1.45, fx: "ult",
  text: "Gratuite et jamais « peu efficace ». Vide la Jauge Stellaire.", ult: true
});
// Attaque n° mi d'un Pokémon (0 = petite, 1 = grosse, 2 = Frappe Stellaire)
export const moveOf = (info, mi) => (mi === ULT_MOVE ? ultMove(info) : info.moves[mi]);

export const activeOf = (b, side) => b[side].mons[b[side].active];
export const aliveCount = (b, side) => b[side].mons.filter(m => !m.ko).length;
export const benchIdx = (b, side) => {
  const s = b[side];
  const out = [];
  for (let i = 0; i < s.mons.length; i++) if (i !== s.active && !s.mons[i].ko) out.push(i);
  return out;
};

// ============================================================
// Création d'un combat
// ============================================================
const makeFighter = (key, lvl) => ({ key, lvl, hp: fighterInfo(key, lvl).maxHp, astres: 0, st: {}, ko: false });
const emptyStat = () => ({ me: { dmg: 0, ko: 0, best: {} }, foe: { dmg: 0, ko: 0, best: {} } });

// myTeam / foeTeam : [{ key, level }] ; owner : à qui appartient ce combat (compte + profil)
// L'objet renvoyé est celui qui est enregistré sur l'appareil : sa forme ne doit pas changer.
export function createBattle({ oppId, myTeam, foeTeam, sky = null, owner = "", day = "" }) {
  const side = team => ({ mons: team.map(c => makeFighter(c.key, c.level || 1)), active: -1, eclats: 0, hand: [], charge: 0 });
  return {
    v: 1,
    sky,
    stat: emptyStat(),
    owner,
    day,
    opp: oppId,
    phase: "setup",           // setup → coin → play (↔ choose) → over
    current: "me",
    first: "me",
    half: 0,                  // nombre de demi-tours joués
    flags: { astre: false, retreat: false, boost: false },
    me: side(myTeam),
    foe: side(foeTeam),
    choose: null,             // { next: "startTurn" | "play" } quand tu dois remplacer ton Pokémon K.O.
    winner: null,
    rewarded: false
  };
}

// ============================================================
// Événements
// Chaque événement emporte une « photo » du combat juste après lui :
// l'écran peut ainsi montrer chaque étape au bon moment.
// ============================================================
const cloneMon = m => ({ key: m.key, lvl: m.lvl, hp: m.hp, astres: m.astres, st: { ...m.st }, ko: m.ko });
const cloneSide = s => ({ mons: s.mons.map(cloneMon), active: s.active, eclats: s.eclats, hand: s.hand.slice(), charge: s.charge });
export const snapshot = b => ({ me: cloneSide(b.me), foe: cloneSide(b.foe), current: b.current, half: b.half, flags: { ...b.flags }, phase: b.phase });

function emit(b, x, e) {
  e.after = snapshot(b);
  x.ev.push(e);
}
const coin = x => x.rng() < 0.5;

function addCharge(b, side, n, x) {
  const s = b[side];
  if (!Number.isFinite(s.charge)) s.charge = 0;
  const before = s.charge;
  s.charge = Math.min(ULT_MAX, s.charge + Math.max(0, Math.round(n)));
  if (before < ULT_MAX && s.charge >= ULT_MAX) emit(b, x, { t: "ultready", side });
}

// ============================================================
// Dégâts
// ============================================================
// Dégâts prévus de l'attaque n° mi du Pokémon actif de « side » : { dmg, mult }
export function computeDamage(b, side, mi, extra = 1) {
  const atk = activeOf(b, side);
  const def = activeOf(b, otherSide(side));
  const ai = infoOf(atk);
  const di = infoOf(def);
  const mv = moveOf(ai, mi);
  const A = ai.stats.atq;
  const D = mv.fx === "pierce" ? di.stats.def * 0.5 : di.stats.def;
  const f = Math.max(0.45, Math.min(1.9, Math.pow((A + 30) / (D + 30), 0.6)));
  let mult = typeMult(mv.type, di.card.dex);
  if (mv.ult) mult = Math.max(1, mult);
  let dmg = mv.power * A * f * mult;
  if (b.sky && mv.type === b.sky) dmg *= SKY_BONUS;
  if (b.flags.boost && b.current === side) dmg *= 1.3;
  if (atk.st.chill) dmg *= 0.6;
  if (def.st.shield) dmg *= 0.6;
  if (mv.fx === "surge") dmg *= 1 + 0.15 * Math.min(2, Math.max(0, atk.astres - mv.cost));
  if (mv.fx === "dark" && def.hp < di.maxHp) dmg *= 1.4;
  dmg *= extra;
  return { dmg: Math.max(10, round10(dmg)), mult };
}

// { ok } ou { ok: false, why: "explication" }
export function canAttack(b, side, mi) {
  if (b.phase !== "play" || b.current !== side) return { ok: false, why: "" };
  const m = activeOf(b, side);
  const mv = m && moveOf(infoOf(m), mi);
  if (!mv) return { ok: false, why: "" };
  if (b.half === 1) return { ok: false, why: "Celui qui commence ne peut pas attaquer au tout premier tour." };
  if (m.st.par) return { ok: false, why: "Ton Pokémon est paralysé ce tour-ci." };
  if (mv.ult) return (b[side].charge || 0) >= ULT_MAX ? { ok: true } : { ok: false, why: "La Jauge Stellaire n'est pas pleine." };
  if (m.astres < mv.cost) return { ok: false, why: `Il faut ${mv.cost} Astre${mv.cost > 1 ? "s" : ""} sur ton Pokémon.` };
  return { ok: true };
}

export function canRetreat(b, side) {
  if (b.phase !== "play" || b.current !== side) return false;
  const m = activeOf(b, side);
  return !b.flags.retreat && !m.st.par && m.astres >= infoOf(m).retreat && benchIdx(b, side).length > 0;
}

export function canUseItem(b, side, item, target) {
  if (b.phase !== "play" || b.current !== side) return false;
  if (item === "boost") return !b.flags.boost;
  if (item === "switch") return target != null && benchIdx(b, side).includes(target);
  const m = b[side].mons[target];
  if (!m || m.ko) return false;
  if (item === "potion") return m.hp < infoOf(m).maxHp;
  if (item === "astre") return m.astres < MAX_ASTRES;
  if (item === "cure") return m.hp < infoOf(m).maxHp || CURABLE.some(k => m.st[k]);
  return false;
}

// Inflige des dégâts ; renvoie true si le Pokémon n'a plus de PV
function hurt(b, side, idx, amount, x, extra = {}) {
  const m = b[side].mons[idx];
  const real = Math.min(m.hp, amount);
  m.hp = Math.max(0, m.hp - amount);
  emit(b, x, { t: "damage", side, idx, amount, hp: m.hp, ...extra });
  if (!extra.tick && !extra.self) {
    // Bilan de fin de combat (dégâts et meilleur Pokémon de l'attaquant)
    const os = otherSide(side);
    if (b.stat && b.stat[os]) {
      b.stat[os].dmg += real;
      const k = String(b[os].active);
      b.stat[os].best[k] = (b.stat[os].best[k] || 0) + real;
    }
    // Jauge Stellaire : celui qui encaisse charge plus que celui qui frappe
    const pct = real / infoOf(m).maxHp;
    if (!extra.ult) addCharge(b, os, pct * 30, x);
    addCharge(b, side, pct * 40, x);
  }
  return m.hp <= 0;
}

function heal(b, side, idx, amount, x) {
  const m = b[side].mons[idx];
  const real = Math.min(infoOf(m).maxHp - m.hp, Math.max(0, amount));
  if (real <= 0) return;
  m.hp += real;
  emit(b, x, { t: "heal", side, idx, amount: real, hp: m.hp });
}

function endBattle(b, winner, x, reason = "") {
  b.phase = "over";
  b.winner = winner;
  b.winnerReason = reason;
  emit(b, x, { t: "over", winner, reason });
}

// K.O. : l'autre camp gagne un Éclat. Renvoie "over", "choose" (à toi de remplacer) ou "ok".
function knockOut(b, side, idx, x) {
  const m = b[side].mons[idx];
  m.ko = true;
  m.hp = 0;
  m.astres = 0;
  m.st = {};
  emit(b, x, { t: "ko", side, idx });
  const o = otherSide(side);
  b[o].eclats += 1;
  if (b.stat && b.stat[o]) b.stat[o].ko += 1;
  addCharge(b, side, 15, x); // perdre un Pokémon donne un coup de pouce
  emit(b, x, { t: "eclat", side: o, n: b[o].eclats });
  if (b[o].eclats >= ECLATS_TO_WIN || aliveCount(b, side) === 0) {
    endBattle(b, o, x);
    return "over";
  }
  if (idx !== b[side].active) return "ok"; // Pokémon du banc
  if (side === "foe") {
    // Le dresseur envoie tout de suite son remplaçant
    const next = aiPickActive(b, "foe", false, x.rng);
    b.foe.active = next;
    emit(b, x, { t: "switch", side: "foe", idx: next, reason: "ko" });
    return "ok";
  }
  return "choose";
}

function drawItem(b, side, x) {
  const s = b[side];
  if (s.hand.length >= HAND_MAX) return;
  const ids = Object.keys(ITEM_DEFS);
  let r = x.rng() * ids.reduce((a, k) => a + ITEM_DEFS[k].weight, 0);
  let pick = ids[0];
  for (const k of ids) {
    r -= ITEM_DEFS[k].weight;
    if (r < 0) { pick = k; break; }
  }
  s.hand.push(pick);
  emit(b, x, { t: "draw", side, item: pick });
}

// ============================================================
// Déroulement
// ============================================================
function chooseStarter(b, idx, x) {
  if (!Number.isInteger(idx) || !b.me.mons[idx]) return false;
  b.me.active = idx;
  b.foe.active = aiPickActive(b, "foe", true, x.rng);
  b.phase = "coin";
  // Main de départ : piochée sans animation
  const quiet = { ev: [], rng: x.rng };
  for (let i = 0; i < START_HAND; i++) { drawItem(b, "me", quiet); drawItem(b, "foe", quiet); }
  emit(b, x, { t: "reveal" });
  return true;
}

function flipForStart(b, x) {
  const heads = coin(x);
  emit(b, x, { t: "coin", heads, why: "start" });
  b.first = heads ? "me" : "foe";
  b.current = b.first;
  startTurn(b, x);
}

function startTurn(b, x) {
  const s = b.current;
  b.half += 1;
  b.phase = "play";
  b.flags = { astre: false, retreat: false, boost: false };
  // Les protections posées au tour précédent s'arrêtent
  for (const m of b[s].mons) { delete m.st.shield; delete m.st.dodge; }
  if (b.half > MAX_HALF_TURNS) {
    endBattle(b, b.me.eclats > b.foe.eclats ? "me" : "foe", x, "time");
    return;
  }
  emit(b, x, { t: "turn", side: s });
  // Poison et brûlure
  const m = activeOf(b, s);
  const max = infoOf(m).maxHp;
  let tick = 0;
  let kind = null;
  if (m.st.psn) { tick += Math.max(10, round10(max * 0.1)); kind = "psn"; }
  if (m.st.brn) {
    tick += Math.max(10, round10(max * 0.08));
    kind = kind || "brn";
    m.st.brn -= 1;
    if (!(m.st.brn > 0)) delete m.st.brn;
  }
  if (tick > 0 && hurt(b, s, b[s].active, tick, x, { tick: kind })) {
    const r = knockOut(b, s, b[s].active, x);
    if (r === "over") return;
    if (r === "choose") {
      drawItem(b, s, x);
      b.phase = "choose";
      b.choose = { next: "play" };
      return;
    }
  }
  drawItem(b, s, x);
}

function endTurn(b, x) {
  const s = b.current;
  for (const m of b[s].mons) { delete m.st.par; delete m.st.chill; }
  b.flags = { astre: false, retreat: false, boost: false };
  b.current = otherSide(s);
  if (b.me.mons[b.me.active].ko) {
    // Ton Pokémon actif est K.O. : tu choisis d'abord son remplaçant
    b.phase = "choose";
    b.choose = { next: "startTurn" };
    return;
  }
  startTurn(b, x);
}

function chooseNewActive(b, idx, x) {
  if (b.phase !== "choose" || !benchIdx(b, "me").includes(idx)) return false;
  b.me.active = idx;
  emit(b, x, { t: "switch", side: "me", idx, reason: "ko" });
  const next = b.choose ? b.choose.next : "play";
  b.choose = null;
  if (next === "startTurn") startTurn(b, x);
  else b.phase = "play";
  return true;
}

function doAttach(b, side, idx, x, fromItem) {
  const m = b[side].mons[idx];
  if (!m || m.ko || m.astres >= MAX_ASTRES) return false;
  if (!fromItem) {
    if (b.flags.astre) return false;
    b.flags.astre = true;
  }
  m.astres += 1;
  emit(b, x, { t: "astre", side, idx });
  return true;
}

function doRetreat(b, side, to, x, free) {
  const s = b[side];
  const from = s.active;
  const m = s.mons[from];
  if (!free) {
    m.astres -= infoOf(m).retreat;
    b.flags.retreat = true;
  }
  m.st = {};
  s.active = to;
  emit(b, x, { t: "switch", side, idx: to, from, reason: free ? "item" : "retreat" });
}

function doItem(b, side, handIdx, target, x) {
  const s = b[side];
  const item = s.hand[handIdx];
  if (!item || !canUseItem(b, side, item, target)) return false;
  s.hand.splice(handIdx, 1);
  emit(b, x, { t: "item", side, item, idx: target });
  const m = s.mons[target];
  if (item === "potion") heal(b, side, target, Math.max(10, round10(infoOf(m).maxHp * 0.3)), x);
  else if (item === "astre") doAttach(b, side, target, x, true);
  else if (item === "switch") doRetreat(b, side, target, x, true);
  else if (item === "boost") { b.flags.boost = true; emit(b, x, { t: "boost", side }); }
  else if (item === "cure") {
    for (const k of CURABLE) delete m.st[k];
    emit(b, x, { t: "status", side, idx: target, status: "cure" });
    heal(b, side, target, Math.max(10, round10(infoOf(m).maxHp * 0.1)), x);
  }
  return true;
}

function doAttack(b, side, mi, x) {
  if (!canAttack(b, side, mi).ok) return false;
  const os = otherSide(side);
  const atkIdx = b[side].active;
  const defIdx = b[os].active;
  const atk = b[side].mons[atkIdx];
  const def = b[os].mons[defIdx];
  const ai = infoOf(atk);
  const mv = moveOf(ai, mi);
  if (mv.ult) b[side].charge = 0;
  emit(b, x, { t: "attack", side, idx: atkIdx, move: mi });

  const results = []; // K.O. à traiter
  let hitTarget = true;

  // Confusion : pile ou face
  if (atk.st.conf) {
    const heads = coin(x);
    emit(b, x, { t: "coin", heads, why: "conf" });
    if (!heads) {
      hitTarget = false;
      emit(b, x, { t: "text", side, text: "Confus ! Il se blesse…" });
      if (hurt(b, side, atkIdx, Math.max(10, round10(ai.maxHp * 0.1)), x, { self: true })) results.push([side, atkIdx]);
    }
  }
  if (hitTarget && def.st.dodge) {
    hitTarget = false;
    delete def.st.dodge;
    emit(b, x, { t: "text", side: os, text: "Esquivé !" });
  }

  if (hitTarget) {
    let extra = 1;
    if (mv.fx === "fist") {
      const h = coin(x);
      emit(b, x, { t: "coin", heads: h, why: "fx" });
      if (h) extra = 1.5;
    }
    if (mv.fx === "swarm") {
      for (let i = 0; i < 2; i++) {
        const h = coin(x);
        emit(b, x, { t: "coin", heads: h, why: "fx" });
        if (h) extra += 0.35;
      }
    }
    // Coup critique : plus fréquent quand l'attaquant est plus rapide (8 % à 25 %)
    const speedGap = Math.max(0, ai.stats.vit - infoOf(def).stats.vit);
    const crit = x.rng() < Math.min(0.25, 0.08 + speedGap / 600);
    if (crit) extra *= 1.5;
    const { dmg, mult } = computeDamage(b, side, mi, extra);
    const ko = hurt(b, os, defIdx, dmg, x, {
      mult, heavy: mi >= 1, ult: !!mv.ult, type: mv.type, big: dmg >= infoOf(def).maxHp * 0.4, crit, sky: !!(b.sky && mv.type === b.sky)
    });
    if (ko) results.push([os, defIdx]);

    // Effets de la grosse attaque
    const alive = !ko;
    const fx = mv.fx;
    const addStatus = (k, v) => { def.st[k] = v; emit(b, x, { t: "status", side: os, idx: defIdx, status: k }); };
    if (fx === "burn" && alive) addStatus("brn", 3);
    else if (fx === "psn" && alive) addStatus("psn", true);
    else if (fx === "conf" && alive) addStatus("conf", true);
    else if (fx === "chill" && alive) addStatus("chill", true);
    else if (fx === "par" && alive) {
      const h = coin(x);
      emit(b, x, { t: "coin", heads: h, why: "fx" });
      if (h) addStatus("par", true);
    } else if (fx === "drain") heal(b, side, atkIdx, round10(dmg / 2), x);
    else if (fx === "quake") {
      const splash = Math.max(10, round10(dmg * 0.2));
      for (const i of benchIdx(b, os)) if (hurt(b, os, i, splash, x, { splash: true })) results.push([os, i]);
    } else if (fx === "dodge") {
      const h = coin(x);
      emit(b, x, { t: "coin", heads: h, why: "fx" });
      if (h) { atk.st.dodge = true; emit(b, x, { t: "status", side, idx: atkIdx, status: "dodge" }); }
    } else if (fx === "shield") { atk.st.shield = true; emit(b, x, { t: "status", side, idx: atkIdx, status: "shield" }); }
    else if (fx === "hex" && alive && def.astres > 0) { def.astres -= 1; emit(b, x, { t: "discard", side: os, idx: defIdx }); }
    else if (fx === "dragon" && atk.astres > 0) { atk.astres -= 1; emit(b, x, { t: "discard", side, idx: atkIdx }); }
    else if (fx === "fairy") b[side].mons.forEach((m, i) => { if (!m.ko) heal(b, side, i, Math.max(10, round10(infoOf(m).maxHp * 0.15)), x); });
    else if (fx === "draw") { drawItem(b, side, x); drawItem(b, side, x); }
  }
  delete atk.st.chill;
  b.flags.boost = false;

  // K.O. : d'abord la cible, puis le reste
  for (const [s, i] of results) {
    if (b[s].mons[i].ko) continue;
    if (knockOut(b, s, i, x) === "over") return true;
  }
  // Si ton Pokémon actif est K.O., endTurn te demandera de le remplacer
  endTurn(b, x);
  return true;
}

// ============================================================
// Jouer une action
// ============================================================
// Actions possibles (side = "me" ou "foe") :
//   { type: "starter", idx }          choisir son premier Pokémon (toi seulement)
//   { type: "coin" }                  pile ou face : qui commence
//   { type: "attach", idx }           poser l'Astre du tour
//   { type: "item", hand, target }    utiliser l'objet n° hand de sa main
//   { type: "retreat", to }           battre en retraite
//   { type: "attack", move }          attaquer (termine le tour)
//   { type: "end" }                   passer
//   { type: "replace", idx }          remplacer ton Pokémon K.O.
//   { type: "forfeit" }               abandonner
// Renvoie { ok, events } ; rien ne change si l'action est refusée.
export function step(b, side, action, rng = Math.random) {
  const x = { ev: [], rng };
  return { ok: apply(b, side, action, x), events: x.ev };
}

function apply(b, side, a, x) {
  if (!a || b.phase === "over") return false;
  if (a.type === "forfeit") {
    if (side !== "me") return false;
    endBattle(b, "foe", x, "quit");
    return true;
  }
  if (b.phase === "setup") return a.type === "starter" && side === "me" && chooseStarter(b, a.idx, x);
  if (b.phase === "coin") {
    if (a.type !== "coin") return false;
    flipForStart(b, x);
    return true;
  }
  if (b.phase === "choose") return a.type === "replace" && side === "me" && chooseNewActive(b, a.idx, x);
  if (b.phase !== "play" || b.current !== side) return false;
  if (a.type === "attach") return doAttach(b, side, a.idx, x, false);
  if (a.type === "item") return doItem(b, side, a.hand, a.target, x);
  if (a.type === "retreat") {
    if (!canRetreat(b, side) || !benchIdx(b, side).includes(a.to)) return false;
    doRetreat(b, side, a.to, x, false);
    return true;
  }
  if (a.type === "attack") return doAttack(b, side, a.move, x);
  if (a.type === "end") { endTurn(b, x); return true; }
  return false;
}

// ============================================================
// Adversaire (IA) — écrit pour les deux camps : on peut faire
// jouer un combat entier tout seul pour tester les règles.
// ============================================================
function aiScoreVs(m, target) {
  const mi = infoOf(m);
  const ti = infoOf(target);
  const A = mi.stats.atq;
  const f = Math.max(0.45, Math.min(1.9, Math.pow((A + 30) / (ti.stats.def + 30), 0.6)));
  const best = Math.max(...mi.moves.map(mv => mv.power * typeMult(mv.type, ti.card.dex)));
  return A * f * best * (0.4 + 0.6 * m.hp / mi.maxHp);
}
const powerOf = m => getCardPower(infoOf(m).card, m.lvl);

// Quel Pokémon envoyer ? (atStart : tout premier Pokémon, on ne connaît pas encore l'adversaire)
export function aiPickActive(b, side, atStart, rng = Math.random) {
  const s = b[side];
  const o = b[otherSide(side)];
  const target = !atStart && o.active >= 0 ? o.mons[o.active] : null;
  const smart = AI_SMART[b.opp] || 0.5;
  let best = -1;
  let bestScore = -1;
  for (let i = 0; i < s.mons.length; i++) {
    const m = s.mons[i];
    if (m.ko || (!atStart && i === s.active)) continue;
    let score = target ? aiScoreVs(m, target) : powerOf(m);
    score *= 1 + (rng() - 0.5) * (1 - smart);
    if (best < 0 || score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

// Prochaine action du camp « side » pendant son tour
export function aiAction(b, side = "foe", rng = Math.random) {
  const s = b[side];
  const m = activeOf(b, side);
  const inf = infoOf(m);
  const target = activeOf(b, otherSide(side));
  const smart = AI_SMART[b.opp] || 0.5;
  const handIdx = k => s.hand.indexOf(k);
  const roll = () => rng() < smart;

  // 1. Soins
  if (handIdx("cure") >= 0 && (m.st.psn || m.st.brn || m.st.conf || m.st.par) && roll()) return { type: "item", hand: handIdx("cure"), target: s.active };
  if (handIdx("potion") >= 0 && m.hp / inf.maxHp < 0.45) return { type: "item", hand: handIdx("potion"), target: s.active };

  // 2. Changer de Pokémon si un autre est bien plus adapté
  const bench = benchIdx(b, side);
  if (bench.length && roll()) {
    let bestI = -1;
    let bestS = aiScoreVs(m, target) * 1.6;
    for (const i of bench) {
      const sc = aiScoreVs(s.mons[i], target) * (s.mons[i].astres > 0 ? 1.15 : 1);
      if (sc > bestS) { bestS = sc; bestI = i; }
    }
    if (bestI >= 0) {
      if (handIdx("switch") >= 0) return { type: "item", hand: handIdx("switch"), target: bestI };
      if (canRetreat(b, side) && inf.retreat <= 1) return { type: "retreat", to: bestI };
    }
  }

  // 3. Poser l'Astre du tour
  const needsAstre = i => {
    const y = s.mons[i];
    return !y.ko && y.astres < infoOf(y).moves[1].cost;
  };
  const astreTarget = () => {
    if (needsAstre(s.active)) return s.active;
    const cands = bench.filter(needsAstre).sort((a, c) => powerOf(s.mons[c]) - powerOf(s.mons[a]));
    return cands.length ? cands[0] : s.active;
  };
  if (!b.flags.astre && m.astres < MAX_ASTRES) return { type: "attach", idx: astreTarget() };
  if (handIdx("astre") >= 0 && roll()) {
    const t = astreTarget();
    if (needsAstre(t) || (t === s.active && inf.moves[1].fx === "surge" && m.astres < 4)) return { type: "item", hand: handIdx("astre"), target: t };
  }

  // 4. Attaque (avec Poudre d'étoile si ça permet un K.O.)
  const ready = [0, 1].filter(mi => canAttack(b, side, mi).ok).map(mi => ({ mi, dmg: computeDamage(b, side, mi).dmg }));
  if (canAttack(b, side, ULT_MOVE).ok) {
    const ult = computeDamage(b, side, ULT_MOVE).dmg;
    const normal = Math.max(0, ...ready.map(o => o.dmg));
    // Le dresseur garde sa Frappe pour un K.O. ou quand elle fait bien plus mal
    if ((ult >= target.hp && normal < target.hp) || ult >= normal * 1.4 || !roll()) return { type: "attack", move: ULT_MOVE };
  }
  if (ready.length) {
    ready.sort((p, q) => Math.min(q.dmg, target.hp) - Math.min(p.dmg, target.hp) || q.mi - p.mi);
    const best = ready[0];
    if (!b.flags.boost && handIdx("boost") >= 0 && best.dmg < target.hp && best.dmg * 1.3 >= target.hp - 5 && roll()) {
      return { type: "item", hand: handIdx("boost"), target: null };
    }
    return { type: "attack", move: best.mi };
  }
  return { type: "end" };
}

// ============================================================
// Reprise d'un combat enregistré
// Renvoie le combat prêt à être repris, ou null si la sauvegarde
// n'est pas la bonne (autre joueur, autre jour) ou si elle est abîmée.
// ============================================================
const PHASES = ["setup", "coin", "play", "choose", "over"];

function validSide(s) {
  return !!s && Array.isArray(s.mons) && s.mons.length >= 1 && s.mons.length <= TEAM_SIZE
    && s.mons.every(m => m && typeof m === "object" && isValidCardKey(m.key) && cardFromKey(m.key)
      && Number.isInteger(m.lvl) && m.lvl >= 1 && m.lvl <= MAX_CARD_LEVEL
      && Number.isFinite(m.hp) && Number.isFinite(m.astres) && m.st && typeof m.st === "object")
    && Array.isArray(s.hand) && s.hand.every(k => typeof k === "string" && Object.prototype.hasOwnProperty.call(ITEM_DEFS, k))
    && Number.isInteger(s.active) && s.active >= -1 && s.active < s.mons.length;
}

export function reviveBattle(saved, { owner, day }) {
  try {
    const b = saved;
    if (!b || typeof b !== "object" || b.v !== 1 || b.owner !== owner || b.day !== day) return null;
    if (!findOpponent(b.opp) || b.rewarded) return null;
    if (!PHASES.includes(b.phase)) return null;
    if (!validSide(b.me) || !validSide(b.foe)) return null;
    if (b.current !== "me" && b.current !== "foe") return null;
    for (const s of [b.me, b.foe]) {
      for (const m of s.mons) {
        m.ko = m.ko === true;
        m.hp = m.ko ? 0 : Math.max(0, Math.min(infoOf(m).maxHp, Math.round(m.hp)));
        m.astres = Math.max(0, Math.min(MAX_ASTRES, Math.round(m.astres)));
      }
      s.hand = s.hand.slice(0, HAND_MAX);
      s.charge = Number.isFinite(s.charge) ? Math.max(0, Math.min(ULT_MAX, s.charge)) : 0;
      s.eclats = Number.isFinite(s.eclats) ? Math.max(0, Math.min(ECLATS_TO_WIN, Math.round(s.eclats))) : 0;
    }
    b.half = Number.isFinite(b.half) ? Math.max(0, Math.round(b.half)) : 0;
    const f = b.flags && typeof b.flags === "object" ? b.flags : {};
    b.flags = { astre: f.astre === true, retreat: f.retreat === true, boost: f.boost === true };
    if (b.first !== "me" && b.first !== "foe") b.first = "me";
    if (b.sky && !ARENA_SKIES[b.sky]) b.sky = null;
    if (!b.stat || !b.stat.me || !b.stat.foe) b.stat = emptyStat();
    for (const side of ["me", "foe"]) {
      const st = b.stat[side];
      st.dmg = Number(st.dmg) || 0;
      st.ko = Number(st.ko) || 0;
      if (!st.best || typeof st.best !== "object") st.best = {};
    }
    // Un combat commencé doit avoir ses deux Pokémon sur le terrain, sinon on ne peut pas le reprendre
    if (b.phase === "coin" || b.phase === "play" || b.phase === "choose") {
      if (b.me.active < 0 || b.foe.active < 0) return null;
      if (b.foe.mons[b.foe.active].ko) return null;
      const myKo = b.me.mons[b.me.active].ko;
      if (b.phase === "choose" ? (!myKo || !benchIdx(b, "me").length) : myKo) return null;
      if (b.phase === "choose") b.choose = { next: b.choose && b.choose.next === "startTurn" ? "startTurn" : "play" };
    }
    if (b.phase === "over" && b.winner !== "me" && b.winner !== "foe") return null;
    return b;
  } catch (e) {
    return null;
  }
}
