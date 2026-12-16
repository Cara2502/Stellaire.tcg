// ============================================================
// Stellaire TCG — Stats et niveaux des cartes
// Chaque carte a 4 stats (PV, Attaque, Défense, Vitesse) qui dépendent
// de sa rareté et de ses types. On monte une carte de niveau (1 → 10)
// en sacrifiant des doublons + des pièces : chaque niveau donne +12 %.
// Les stats servent dans l'Arène.
// ============================================================

const MAX_CARD_LEVEL = 10;
const LEVEL_BONUS = 0.12; // +12 % de stats par niveau

// Total des 4 stats au niveau 1, selon la rareté
const RARITY_STAT_TOTAL = {
  "Commune": 160, "Peu commune": 200, "Rare": 250, "Ultra Rare": 300,
  "Légendaire": 360, "Mythique": 380,
  "Shiny R": 230, "Shiny SR": 280, "Shiny UR": 380, "Shiny Stellaire": 400
};

// Coût en pièces d'une amélioration (multiplié par le niveau actuel)
const RARITY_UPGRADE_COINS = {
  "Commune": 20, "Peu commune": 30, "Rare": 50, "Ultra Rare": 80,
  "Légendaire": 150, "Mythique": 200,
  "Shiny R": 60, "Shiny SR": 100, "Shiny UR": 180, "Shiny Stellaire": 250
};

// Doublons nécessaires pour passer au niveau suivant (index = niveau actuel)
const UPGRADE_COPIES = [0, 1, 1, 2, 2, 3, 3, 4, 5, 6];

// ---------- Essences ----------
// Un doublon recyclé donne des essences de la couleur de sa rareté. Pour monter une carte, chaque
// « doublon » demandé peut être un doublon de cette carte OU des essences de sa couleur : n'importe
// quelle Commune aide donc à monter n'importe quelle Commune.
const ESSENCES = [
  { id: "grise", name: "grise", plural: "grises", col: "#b8bfd8" },
  { id: "verte", name: "verte", plural: "vertes", col: "#3ccf8e" },
  { id: "bleue", name: "bleue", plural: "bleues", col: "#4d8ff0" },
  { id: "violette", name: "violette", plural: "violettes", col: "#b07cff" },
  { id: "doree", name: "dorée", plural: "dorées", col: "#ffcf4d" }
];
// Rareté → [couleur, essences pour 1 doublon (= valeur d'un « doublon » demandé)]
const RARITY_ESSENCE = {
  "Commune": ["grise", 1], "Peu commune": ["verte", 1], "Rare": ["bleue", 1], "Ultra Rare": ["violette", 1],
  "Légendaire": ["doree", 1], "Mythique": ["doree", 2],
  "Shiny R": ["bleue", 2], "Shiny SR": ["violette", 2], "Shiny UR": ["doree", 2], "Shiny Stellaire": ["doree", 3]
};
const essenceOf = rarity => RARITY_ESSENCE[rarity] || ["grise", 1];
const essenceInfo = id => ESSENCES.find(e => e.id === id) || ESSENCES[0];
function getEssences(id) {
  return Math.max(0, Number(state.essences && state.essences[id]) || 0);
}
function addEssences(id, n) {
  if (!state.essences) state.essences = {};
  state.essences[id] = getEssences(id) + n;
}
// « 3 essences vertes »
function essenceText(id, n) {
  const e = essenceInfo(id);
  return `${formatNumber(n)} essence${n > 1 ? "s" : ""} ${n > 1 ? e.plural : e.name}`;
}
// Petite icône (provisoire : un cristal dessiné ; remplacée par les images img/icones/essence-*.webp)
function essenceIcon(id, cls = "") {
  const e = essenceInfo(id);
  return `<i class="ess-ic ${cls}" style="--ess:${e.col}" aria-hidden="true"></i>`;
}

// Ce que chaque type favorise
const TYPE_STAT_BIAS = {
  "Plante": "pv", "Feu": "atq", "Eau": "pv", "Électrik": "vit", "Glace": "def",
  "Combat": "atq", "Poison": "def", "Sol": "atq", "Vol": "vit", "Psy": "vit",
  "Insecte": "vit", "Roche": "def", "Spectre": "vit", "Dragon": "atq",
  "Ténèbres": "atq", "Acier": "def", "Fée": "pv", "Normal": "pv"
};

const STAT_KEYS = ["pv", "atq", "def", "vit"];
const baseStatsCache = new Map();

// Stats au niveau 1 (toujours les mêmes pour un Pokémon donné)
function getBaseStats(card) {
  const cacheKey = `${card.dex.id}_${card.shiny ? "S" : "N"}`;
  if (baseStatsCache.has(cacheKey)) return baseStatsCache.get(cacheKey);
  let h = (card.dex.id * 2654435761) >>> 0;
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const weights = { pv: 1, atq: 1, def: 1, vit: 1 };
  for (const k of STAT_KEYS) weights[k] += next() * 0.5;
  const t1 = TYPE_STAT_BIAS[card.dex.type1];
  const t2 = card.dex.type2 ? TYPE_STAT_BIAS[card.dex.type2] : null;
  if (t1) weights[t1] += 0.4;
  if (t2) weights[t2] += 0.2;
  // Les formes finales sont un peu plus robustes, les bébés un peu plus rapides
  const stage = EVO_STAGES.charAt(card.dex.id - 1);
  if (stage === "F") weights.pv += 0.15;
  if (stage === "B") weights.vit += 0.15;

  const sum = STAT_KEYS.reduce((acc, k) => acc + weights[k], 0);
  let total = RARITY_STAT_TOTAL[card.rarity] || 160;
  // Un Shiny est toujours au moins 10 % plus fort que sa version normale
  if (card.shiny) total = Math.max(total, Math.round((RARITY_STAT_TOTAL[card.dex.normalRarity] || 160) * 1.1));
  const stats = {};
  for (const k of STAT_KEYS) stats[k] = Math.round((total * weights[k]) / sum);
  baseStatsCache.set(cacheKey, stats);
  return stats;
}

function getCardLevel(key) {
  const lvl = Number(state.cardLevels && state.cardLevels[key]) || 1;
  return Math.min(MAX_CARD_LEVEL, Math.max(1, Math.floor(lvl)));
}

function getCardStats(card, level) {
  const lvl = level || 1;
  const base = getBaseStats(card);
  const mult = 1 + LEVEL_BONUS * (lvl - 1);
  const out = {};
  for (const k of STAT_KEYS) out[k] = Math.round(base[k] * mult);
  return out;
}

// Puissance affichée (résumé des 4 stats). Sans niveau : celui du joueur.
function getCardPower(card, level) {
  const lvl = level || (card.key ? getCardLevel(card.key) : 1);
  const s = getCardStats(card, lvl);
  return Math.round((s.pv + s.atq * 1.3 + s.def + s.vit) / 4);
}

// ---------- Amélioration ----------
function getUpgradeCost(card) {
  const lvl = getCardLevel(card.key);
  if (lvl >= MAX_CARD_LEVEL) return null;
  const [ess, per] = essenceOf(card.rarity);
  const copies = UPGRADE_COPIES[lvl];
  // On prend d'abord les doublons de la carte, le reste en essences de sa couleur
  const own = Math.min(getSpareCopies(card.key), copies);
  const need = (copies - own) * per;
  return {
    copies, own, ess, need,
    okCopies: getEssences(ess) >= need,
    coins: (RARITY_UPGRADE_COINS[card.rarity] || 20) * lvl
  };
}

// Doublons disponibles = exemplaires en plus du premier
function getSpareCopies(key) {
  return Math.max(0, (state.collection[key] || 0) - 1);
}

function canUpgradeCard(card) {
  const cost = getUpgradeCost(card);
  return !!cost && cost.okCopies && state.coins >= cost.coins;
}

function upgradeCard(card) {
  const cost = getUpgradeCost(card);
  if (!cost) { showToast("Cette carte est déjà au niveau maximum !"); return false; }
  if (!cost.okCopies) {
    showToast(`Il te manque ${essenceText(cost.ess, cost.need - getEssences(cost.ess))}. Recycle des doublons !`);
    return false;
  }
  if (!spendCoins(cost.coins)) { showToast("Pas assez de pièces."); return false; }
  state.collection[card.key] -= cost.own;
  if (cost.need) addEssences(cost.ess, -cost.need);
  state.cardLevels[card.key] = getCardLevel(card.key) + 1;
  state.stats.upgrades = (Number(state.stats.upgrades) || 0) + 1;
  saveState();
  return true;
}

// Carte d'un numéro de collection (« 25_N ») avec sa rareté
function cardKeyToCard(key) {
  const m = CARD_KEY_RE.exec(String(key));
  if (!m) return null;
  const dex = DEX[Number(m[1]) - 1];
  if (!dex) return null;
  const shiny = m[2] === "S";
  return { dex, shiny, rarity: shiny ? getShinyRarity(dex) : dex.normalRarity, key };
}
