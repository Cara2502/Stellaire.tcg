// ============================================================
// Stellaire TCG — Stats et niveaux des cartes
// 4 stats (PV, Attaque, Défense, Vitesse) qui dépendent de la rareté
// et des types. Niveaux 1 → 10 : +12 % par niveau.
// ============================================================
import { MAX_CARD_LEVEL, LEVEL_BONUS, UPGRADE_COPIES } from "../core/config.js";
import { RARITY, TYPE } from "../data/rarity.js";
import { getMegaStats } from "../data/megas.js";
import { state } from "../core/store.js";

export const STAT_KEYS = ["pv", "atq", "def", "vit"];
export const STAT_LABELS = { pv: "PV", atq: "ATQ", def: "DÉF", vit: "VIT" };

const baseCache = new Map();

// Stats au niveau 1 : toujours les mêmes pour une carte donnée
export function getBaseStats(card) {
  let stats = baseCache.get(card.key);
  if (stats) return stats;
  const dex = card.dex;
  let h = (dex.id * 2654435761) >>> 0;
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const weights = { pv: 1, atq: 1, def: 1, vit: 1 };
  for (const k of STAT_KEYS) weights[k] += next() * 0.5;
  weights[TYPE[dex.type1].bias] += 0.4;
  if (dex.type2) weights[TYPE[dex.type2].bias] += 0.2;
  // Les formes finales sont un peu plus robustes, les premiers stades un peu plus rapides
  if (dex.stage === "F") weights.pv += 0.15;
  if (dex.stage === "B") weights.vit += 0.15;

  const sum = STAT_KEYS.reduce((acc, k) => acc + weights[k], 0);
  let total = RARITY[card.rarity].total;
  // Un Shiny est toujours au moins 10 % plus fort que sa version normale
  if (card.shiny) total = Math.max(total, Math.round(RARITY[dex.normalRarity].total * 1.1));
  stats = {};
  for (const k of STAT_KEYS) stats[k] = Math.round((total * weights[k]) / sum);
  baseCache.set(card.key, stats);
  return stats;
}

// Niveau d'une carte du joueur (1 si jamais améliorée)
export function getCardLevel(key) {
  const lvl = Number(state.cardLevels[key]) || 1;
  return Math.min(MAX_CARD_LEVEL, Math.max(1, Math.floor(lvl)));
}

// Stats d'une carte à un niveau donné (sans niveau : celui du joueur)
export function getCardStats(card, level) {
  if (card.mega) return getMegaStats(card.mega);
  const lvl = level || getCardLevel(card.key);
  const base = getBaseStats(card);
  if (lvl === 1) return base;
  const mult = 1 + LEVEL_BONUS * (lvl - 1);
  const out = {};
  for (const k of STAT_KEYS) out[k] = Math.round(base[k] * mult);
  return out;
}

// Puissance : le résumé des 4 stats affiché sur les cartes
export function getCardPower(card, level) {
  const s = getCardStats(card, level);
  return Math.round((s.pv + s.atq * 1.3 + s.def + s.vit) / 4);
}

// ---- Amélioration ----
// Doublons = exemplaires en plus du premier (on en garde toujours un)
export const getSpareCopies = key => Math.max(0, (state.collection[key] || 0) - 1);

// Coût du prochain niveau : { copies, coins }, ou null au niveau maximum
export function getUpgradeCost(card, level = getCardLevel(card.key)) {
  if (card.mega || level >= MAX_CARD_LEVEL) return null;
  return { copies: UPGRADE_COPIES[level], coins: RARITY[card.rarity].up * level };
}

export function canUpgrade(card) {
  const cost = getUpgradeCost(card);
  return !!cost && getSpareCopies(card.key) >= cost.copies && state.coins >= cost.coins;
}

export const sellPrice = card => RARITY[card.rarity].sell;
