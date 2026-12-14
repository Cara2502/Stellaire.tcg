// ============================================================
// Stellaire TCG — Outils du classeur
// Réglages gardés sur l'appareil, recherche « intelligente », filtres,
// tris, puis les deux gros boutons de l'atelier : tout améliorer et
// revendre les doublons (on prépare un plan, puis on l'applique).
// ============================================================
import { state } from "../core/store.js";
import { MAX_CARD_LEVEL, UPGRADE_COPIES } from "../core/config.js";
import { DEX, makeCard, cardFromKey } from "../data/dex.js";
import { MEGA_CARDS, megaName } from "../data/megas.js";
import { RARITY, NORMAL_RARITIES, SHINY_RARITIES, TYPES, rarityRank, slugify } from "../data/rarity.js";
import { getCardLevel, getCardStats, getCardPower, getSpareCopies, getUpgradeCost, canUpgrade, sellPrice } from "./stats.js";
import { spendCoins, protectedKeys, touchCollection } from "./economy.js";

export const ALL_RARITIES = [...NORMAL_RARITIES, ...SHINY_RARITIES];

// ---------- Réglages (même clé qu'avant : les joueurs gardent les leurs) ----------
const PREFS_KEY = "stellaire_collection_prefs_v1";
function loadPrefs() {
  const def = {
    sort: "id", desc: false,
    upRarities: ALL_RARITIES.slice(), upBudget: 1, upTeamOnly: false,
    sellRarities: ["Commune", "Peu commune"], sellProtect: true, sellKeepNext: false,
    filtersOpen: false, dense: false, cols: 3
  };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (!saved || typeof saved !== "object") return def;
    const list = (v, fallback) => Array.isArray(v) ? v.filter(r => ALL_RARITIES.includes(r)) : fallback;
    return {
      ...def,
      sort: SORTS.some(s => s[0] === saved.sort) ? saved.sort : "id",
      desc: saved.desc === true,
      upRarities: list(saved.upRarities, def.upRarities),
      upBudget: [1, 0.5, 0.25].includes(saved.upBudget) ? saved.upBudget : 1,
      upTeamOnly: saved.upTeamOnly === true,
      sellRarities: list(saved.sellRarities, def.sellRarities),
      sellProtect: saved.sellProtect !== false,
      sellKeepNext: saved.sellKeepNext === true,
      cols: saved.cols === 2 ? 2 : 3
    };
  } catch (e) { return def; }
}
export const SORTS = [
  ["id", "N° du Pokédex"], ["rarity", "Les plus rares"], ["power", "Les plus fortes"],
  ["level", "Niveau"], ["count", "Exemplaires"], ["name", "Nom"],
  ["pv", "PV"], ["atq", "Attaque"], ["def", "Défense"], ["vit", "Vitesse"]
];
export const prefs = loadPrefs();
export function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
}

// ---------- Recherche ----------
// « feu rare », « kanto shiny », « atq>90 », « doublons », « #025 »… chaque mot devient une condition.
const TYPE_WORDS = Object.fromEntries(TYPES.map(t => [slugify(t), t]));
Object.assign(TYPE_WORDS, { electrique: "Électrik", elec: "Électrik", tenebre: "Ténèbres", fees: "Fée" });
const RARITY_PHRASES = [
  ["shiny stellaire", "§shinystellaire"], ["shiny ur", "§shinyur"], ["shiny sr", "§shinysr"], ["shiny r", "§shinyr"],
  ["peu communes", "§peucommune"], ["peu commune", "§peucommune"], ["ultra rares", "§ultrarare"], ["ultra rare", "§ultrarare"]
];
const RARITY_WORDS = {
  "§shinystellaire": "Shiny Stellaire", "§shinyur": "Shiny UR", "§shinysr": "Shiny SR", "§shinyr": "Shiny R",
  "§peucommune": "Peu commune", "§ultrarare": "Ultra Rare", ur: "Ultra Rare",
  commune: "Commune", communes: "Commune", rare: "Rare", rares: "Rare",
  legendaire: "Légendaire", legendaires: "Légendaire", legende: "Légendaire", leg: "Légendaire",
  mythique: "Mythique", mythiques: "Mythique", stellaire: "Shiny Stellaire"
};
const REGION_WORDS = { kanto: 1, johto: 2, hoenn: 3, sinnoh: 4, unys: 5, kalos: 6, alola: 7, galar: 8, paldea: 9 };
const STAT_WORDS = {
  pv: "pv", hp: "pv", vie: "pv",
  atq: "atq", att: "atq", attaque: "atq", atk: "atq",
  def: "def", defense: "def",
  vit: "vit", vitesse: "vit", vite: "vit",
  puissance: "power", pui: "power", force: "power", power: "power",
  niv: "level", niveau: "level", lv: "level", lvl: "level",
  nb: "count", ex: "count", exemplaires: "count", copies: "count", x: "count",
  no: "id", num: "id", numero: "id", n: "id"
};
const STAT_NAMES = { pv: "PV", atq: "ATQ", def: "DÉF", vit: "VIT", power: "Puissance", level: "Niveau", count: "Exemplaires", id: "N°" };

const compare = (a, op, b) => op === ">" ? a > b : op === "<" ? a < b : op === ">=" ? a >= b : op === "<=" ? a <= b : a === b;

// Valeur d'une carte pour le tri et la recherche
function valueOf(card, stat) {
  const owned = state.collection[card.key] || 0;
  if (stat === "count") return owned;
  if (stat === "id") return card.dex.id;
  const level = owned > 0 ? getCardLevel(card.key) : 1;
  if (stat === "level") return owned > 0 ? level : 0;
  if (stat === "power") return getCardPower(card, level);
  return getCardStats(card, level)[stat] || 0;
}

// Renvoie { full, tests, labels } : labels = ce que la recherche a compris (affiché au joueur)
export function parseQuery(text) {
  let q = slugify(text).trim().replace(/\s*(>=|<=|>|<|=|:)\s*/g, "$1").replace(/\s+/g, " ");
  if (!q) return null;
  const full = q;
  for (const [phrase, token] of RARITY_PHRASES) q = q.split(phrase).join(token);
  const tests = [];
  const labels = [];
  let teamKeys = null;
  for (const tok of q.split(" ")) {
    if (!tok) continue;
    const cmp = /^([a-z]+)(>=|<=|>|<|=|:)(\d+)$/.exec(tok);
    if (cmp && STAT_WORDS[cmp[1]]) {
      const stat = STAT_WORDS[cmp[1]];
      const op = cmp[2] === ":" ? "=" : cmp[2];
      const n = Number(cmp[3]);
      tests.push(c => compare(valueOf(c, stat), op, n));
      labels.push(`${STAT_NAMES[stat]} ${op.replace(">=", "≥").replace("<=", "≤")} ${n}`);
    } else if (TYPE_WORDS[tok]) {
      const t = TYPE_WORDS[tok];
      tests.push(c => c.dex.type1 === t || c.dex.type2 === t);
      labels.push(`Type ${t}`);
    } else if (RARITY_WORDS[tok]) {
      const r = RARITY_WORDS[tok];
      tests.push(c => c.rarity === r);
      labels.push(r);
    } else if (REGION_WORDS[tok] || /^gen[1-9]$/.test(tok)) {
      const g = REGION_WORDS[tok] || Number(tok.slice(3));
      tests.push(c => c.dex.gen === g);
      labels.push(REGION_WORDS[tok] ? `Région ${tok.charAt(0).toUpperCase()}${tok.slice(1)}` : `Génération ${g}`);
    } else if (/^(doublons?|doubles?|dupes?)$/.test(tok)) {
      tests.push(c => (state.collection[c.key] || 0) > 1); labels.push("Avec doublons");
    } else if (/^(manquantes?|manque)$/.test(tok)) {
      tests.push(c => !(state.collection[c.key] > 0)); labels.push("Manquantes");
    } else if (/^(possedees?|possede|obtenues?)$/.test(tok)) {
      tests.push(c => state.collection[c.key] > 0); labels.push("Possédées");
    } else if (/^(ameliorables?|upgrade)$/.test(tok)) {
      tests.push(c => state.collection[c.key] > 0 && canUpgrade(c)); labels.push("Améliorables");
    } else if (/^(shinys?|chromatiques?)$/.test(tok)) {
      tests.push(c => !!c.shiny); labels.push("Shiny");
    } else if (/^normales?$/.test(tok)) {
      tests.push(c => !c.shiny); labels.push("Normales");
    } else if (tok === "max") {
      tests.push(c => state.collection[c.key] > 0 && getCardLevel(c.key) >= MAX_CARD_LEVEL); labels.push("Niveau max");
    } else if (/^(equipe|team|favoris?)$/.test(tok)) {
      tests.push(c => (teamKeys || (teamKeys = protectedKeys())).has(c.key)); labels.push("Équipe / favoris");
    } else {
      // Sinon : un morceau du nom ou du numéro
      const word = tok.replace(/^#/, "");
      if (/^\d+$/.test(word)) tests.push(c => String(c.dex.id).padStart(3, "0").includes(word));
      else tests.push(c => c.search.includes(word));
    }
  }
  return { full, tests, labels };
}

// ---------- Listes ----------
// Les 1 025 cartes d'un album (normales ou Shiny), fabriquées une seule fois, avec le nom prêt pour la recherche
const albumCache = {};
export function albumCards(shiny) {
  const id = shiny ? "shiny" : "pokedex";
  if (!albumCache[id]) {
    albumCache[id] = DEX.map(d => {
      const card = cardFromKey(`${d.id}_${shiny ? "S" : "N"}`) || makeCard(d.id, shiny);
      if (!card.search) card.search = slugify(d.name);
      return card;
    });
  }
  return albumCache[id];
}

// filters : { album, own, gen, rarity, type, query } ; own = all | owned | missing | upgrade | dupes
export function binderList(filters) {
  const parsed = parseQuery(filters.query);
  const { own, gen, rarity, type } = filters;
  const list = albumCards(filters.album === "shiny").filter(card => {
    if (gen && card.dex.gen !== gen) return false;
    if (rarity && card.rarity !== rarity) return false;
    if (type && card.dex.type1 !== type && card.dex.type2 !== type) return false;
    const count = state.collection[card.key] || 0;
    if (own === "owned" && count <= 0) return false;
    if (own === "missing" && count > 0) return false;
    if (own === "upgrade" && !(count > 0 && canUpgrade(card))) return false;
    if (own === "dupes" && count <= 1) return false;
    if (!parsed) return true;
    // Le nom complet tapé tel quel (ex. « M. Mime ») marche toujours
    return card.search.includes(parsed.full) || parsed.tests.every(test => test(card));
  });
  return { cards: sortCards(list, prefs.sort, prefs.desc), labels: parsed ? parsed.labels : [] };
}

// Sens « naturel » de chaque tri : pour les stats, les plus fortes d'abord
const DESC_FIRST = new Set(["power", "atq", "def", "pv", "vit", "rarity", "level", "count"]);
export function sortCards(list, sort, reversed) {
  const byId = (a, b) => a.dex.id - b.dex.id;
  if (sort === "id") return reversed ? list.slice().reverse() : list;
  const dir = DESC_FIRST.has(sort) !== !!reversed ? -1 : 1;
  const ownedFirst = sort !== "name" && sort !== "rarity";
  // La valeur de tri est calculée une seule fois par carte
  const keyed = list.map(card => ({
    card,
    v: sort === "name" ? card.search : sort === "rarity" ? rarityRank(card.rarity) : valueOf(card, sort),
    owned: (state.collection[card.key] || 0) > 0
  }));
  keyed.sort((a, b) => {
    if (ownedFirst && a.owned !== b.owned) return a.owned ? -1 : 1;
    const c = typeof a.v === "string" ? a.v.localeCompare(b.v, "fr") : a.v - b.v;
    return c ? c * dir : byId(a.card, b.card);
  });
  return keyed.map(k => k.card);
}

// Méga : recherche par nom ou code, et possédées / manquantes
export function megaList(filters) {
  const q = slugify(filters.query).trim();
  return MEGA_CARDS.filter(m => {
    const n = state.megas[m.code] || 0;
    if (filters.own === "owned" && n <= 0) return false;
    if (filters.own === "missing" && n > 0) return false;
    return !q || slugify(`${megaName(m)} ${m.code} ${m.types.join(" ")}`).includes(q);
  });
}

// ============================================================
// Tout améliorer
// ============================================================
// Prépare la liste sans rien changer. Ordre : équipes et favoris d'abord, puis les
// plus rares, puis les plus fortes. Chaque carte monte le plus haut possible.
export function planUpgrade({ rarities, budget, teamOnly = false }) {
  const allowed = new Set(rarities);
  const team = protectedKeys();
  const cards = [];
  for (const key of Object.keys(state.collection)) {
    if (!(state.collection[key] > 1)) continue;
    const card = cardFromKey(key);
    if (!card || !allowed.has(card.rarity)) continue;
    if (teamOnly && !team.has(key)) continue;
    if (getCardLevel(key) >= MAX_CARD_LEVEL) continue;
    cards.push({ card, team: team.has(key) ? 1 : 0, rank: rarityRank(card.rarity), power: getCardPower(card) });
  }
  cards.sort((a, b) => (b.team - a.team) || (b.rank - a.rank) || (b.power - a.power) || (a.card.dex.id - b.card.dex.id));
  let coinsLeft = Math.max(0, Math.floor(budget));
  const steps = [];
  let levels = 0, coins = 0, copies = 0;
  for (const { card } of cards) {
    let level = getCardLevel(card.key);
    let spare = getSpareCopies(card.key);
    const from = level;
    let spent = 0, used = 0;
    while (level < MAX_CARD_LEVEL) {
      const needCopies = UPGRADE_COPIES[level];
      const needCoins = RARITY[card.rarity].up * level;
      if (spare < needCopies || coinsLeft < needCoins) break;
      spare -= needCopies; coinsLeft -= needCoins;
      spent += needCoins; used += needCopies;
      level += 1;
    }
    if (level > from) {
      steps.push({ card, from, to: level, coins: spent, copies: used });
      levels += level - from; coins += spent; copies += used;
    }
  }
  return { steps, levels, coins, copies };
}
// Applique un plan. Renvoie le nombre de niveaux gagnés. (L'appelant fait le commit.)
export function applyUpgrade(plan) {
  let done = 0;
  for (const step of plan.steps) {
    for (let level = step.from; level < step.to; level++) {
      const cost = getUpgradeCost(step.card);
      if (!cost || getSpareCopies(step.card.key) < cost.copies || !spendCoins(cost.coins)) break;
      state.collection[step.card.key] -= cost.copies;
      state.cardLevels[step.card.key] = getCardLevel(step.card.key) + 1;
      done += 1;
    }
  }
  state.stats.upgrades = (Number(state.stats.upgrades) || 0) + done;
  touchCollection();
  return done;
}

// ============================================================
// Revendre les doublons
// ============================================================
function sellable(key, { protect, keepNext }, team) {
  let spare = getSpareCopies(key);
  if (spare <= 0 || (protect && team.has(key))) return 0;
  if (keepNext) {
    const level = getCardLevel(key);
    if (level < MAX_CARD_LEVEL) spare -= Math.min(spare, UPGRADE_COPIES[level]);
  }
  return spare;
}
// byRarity : ce que chaque rareté rapporterait (pour guider le choix), que la rareté soit cochée ou non
export function planSale({ rarities, protect, keepNext }) {
  const allowed = new Set(rarities);
  const team = protectedKeys();
  const byRarity = Object.fromEntries(ALL_RARITIES.map(r => [r, { copies: 0, coins: 0, cards: 0 }]));
  const items = [];
  let copies = 0, coins = 0, precious = false;
  for (const key of Object.keys(state.collection)) {
    const card = cardFromKey(key);
    if (!card) continue;
    const n = sellable(key, { protect, keepNext }, team);
    if (n <= 0) continue;
    const value = n * sellPrice(card);
    const slot = byRarity[card.rarity];
    slot.copies += n; slot.coins += value; slot.cards += 1;
    if (!allowed.has(card.rarity)) continue;
    items.push({ key, n, value });
    copies += n; coins += value;
    if (rarityRank(card.rarity) >= rarityRank("Ultra Rare")) precious = true;
  }
  return { items, copies, coins, byRarity, precious };
}
// Applique un plan. Renvoie { sold, gained }. (L'appelant fait le commit.)
export function applySale(plan) {
  let gained = 0, sold = 0;
  for (const item of plan.items) {
    const card = cardFromKey(item.key);
    const n = Math.min(item.n, getSpareCopies(item.key));
    if (!card || n <= 0) continue;
    state.collection[item.key] -= n;
    gained += n * sellPrice(card);
    sold += n;
  }
  state.coins += gained;
  touchCollection();
  return { sold, gained };
}
