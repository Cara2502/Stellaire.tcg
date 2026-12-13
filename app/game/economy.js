// ============================================================
// Stellaire TCG — Pièces, récompenses, missions, succès
// Les fonctions modifient « state » ; c'est à l'appelant de faire
// commit(…) une fois toutes ses modifications terminées.
// ============================================================
import { REGIONS, TEAM_SIZE, MAX_CARD_LEVEL } from "../core/config.js";
import { state, watch, isValidPackId } from "../core/store.js";
import { fmt } from "../core/dom.js";
import { cardFromKey } from "../data/dex.js";
import { megaFromKey } from "../data/megas.js";
import { getCardLevel, getUpgradeCost, getSpareCopies, canUpgrade, sellPrice } from "./stats.js";

// ---------- Pièces et boosters ----------
export function spendCoins(amount) {
  if (state.coins < amount) return false;
  state.coins -= amount;
  state.stats.coinsSpent += amount;
  return true;
}
export function addPacks(id, n) {
  if (isValidPackId(id)) state.packs[id] = (state.packs[id] || 0) + n;
}
export const specialPackCount = () => Object.values(state.packs).reduce((n, v) => n + (Number(v) || 0), 0);

// ---------- Récompenses ----------
// r = { rewardCoins, rewardBoosters, rewardShinyPack }
export function giveReward(r) {
  if (r.rewardCoins) state.coins += r.rewardCoins;
  if (r.rewardBoosters) state.boosters += r.rewardBoosters;
  if (r.rewardShinyPack) addPacks("shiny", r.rewardShinyPack);
}
export function rewardText(r) {
  const parts = [];
  if (r.rewardCoins) parts.push(`+${fmt(r.rewardCoins)} pièces`);
  if (r.rewardBoosters) parts.push(`+${r.rewardBoosters} booster${r.rewardBoosters > 1 ? "s" : ""}`);
  if (r.rewardShinyPack) parts.push(`+${r.rewardShinyPack} Booster Shiny`);
  return parts.join(" · ");
}

// ---------- Missions et quêtes ----------
export function progressGoal(id, amount = 1) {
  const list = id.startsWith("w-") ? state.quests : state.missions;
  const goal = list.find(g => g.id === id);
  if (goal) goal.progress = Math.min(goal.target, goal.progress + amount);
}
export const isGoalReady = g => g.progress >= g.target && !g.claimed;
export function claimGoal(goal) {
  if (!isGoalReady(goal)) return false;
  goal.claimed = true;
  giveReward(goal);
  return true;
}
export function recordMinigamePlayed() {
  progressGoal("m-3");
  progressGoal("m-7");
}
export function countBoosterOpened() {
  state.stats.boostersOpened += 1;
  progressGoal("m-1");
  progressGoal("m-4");
  progressGoal("w-2");
}

// ---------- Collection ----------
// Ajoute une carte (normale, Shiny ou Méga) ; renvoie true si elle est nouvelle
export function addCard(card) {
  const bag = card.mega ? state.megas : state.collection;
  const isNew = !bag[card.key];
  bag[card.key] = (bag[card.key] || 0) + 1;
  statsCache = null;
  if (isNew) {
    progressGoal("m-2");
    progressGoal("w-4");
  }
  return isNew;
}
export const anyCardFromKey = key => cardFromKey(key) || megaFromKey(key);

// Chiffres de la collection, recalculés seulement quand elle change
let statsCache = null;
let statsFor = null;
watch(["collection"], () => { statsCache = null; });
export function collectionStats() {
  if (statsCache && statsFor === state.collection) return statsCache;
  const unique = new Set();
  let shinies = 0;
  let normals = 0;
  let copies = 0;
  const perRegion = REGIONS.map(() => 0);
  for (const [key, n] of Object.entries(state.collection)) {
    const id = parseInt(key, 10);
    unique.add(id);
    copies += n;
    if (key.endsWith("_S")) shinies += 1;
    else {
      normals += 1;
      perRegion[REGIONS.findIndex(r => id <= r.end)] += 1;
    }
  }
  const megas = Object.keys(state.megas).length;
  statsFor = state.collection;
  statsCache = { unique: unique.size, shinies, normals, megas, copies, perRegion };
  return statsCache;
}
// À appeler dès qu'on modifie state.collection ou state.megas à la main
export function touchCollection() { statsCache = null; }

export function bestRegionPercent() {
  const { perRegion } = collectionStats();
  return Math.max(...REGIONS.map((r, i) => Math.floor((perRegion[i] / (r.end - r.start + 1)) * 100)));
}

// ---------- Amélioration et revente ----------
export function upgradeCard(card) {
  const cost = getUpgradeCost(card);
  if (!cost) return "max";
  if (getSpareCopies(card.key) < cost.copies) return "copies";
  if (!spendCoins(cost.coins)) return "coins";
  state.collection[card.key] -= cost.copies;
  state.cardLevels[card.key] = getCardLevel(card.key) + 1;
  state.stats.upgrades = (Number(state.stats.upgrades) || 0) + 1;
  touchCollection();
  return "ok";
}
export function countUpgradable() {
  let n = 0;
  for (const key of Object.keys(state.collection)) {
    const card = cardFromKey(key);
    if (card && canUpgrade(card)) n += 1;
  }
  return n;
}
export function countSpareCopies() {
  let n = 0;
  for (const v of Object.values(state.collection)) n += Math.max(0, v - 1);
  return n;
}
// Vend n doublons d'une carte (on garde toujours 1 exemplaire) ; renvoie les pièces gagnées
export function sellCopies(card, n) {
  const count = Math.min(Math.max(0, Math.floor(n)), getSpareCopies(card.key));
  if (card.mega || count <= 0) return 0;
  const gain = count * sellPrice(card);
  state.collection[card.key] -= count;
  state.coins += gain;
  touchCollection();
  return gain;
}

// Cartes à ne jamais vendre automatiquement : équipes, favorites, avatar
export function protectedKeys() {
  const keys = new Set();
  for (const team of state.teams) for (const k of team.members) keys.add(k);
  for (const k of state.profile.favorites) keys.add(k);
  if (state.profile.avatar) keys.add(state.profile.avatar);
  return keys;
}
// Doublons dont une carte aura encore besoin pour atteindre le niveau maximum
export function copiesNeededToMax(card) {
  let need = 0;
  for (let lvl = getCardLevel(card.key); lvl < MAX_CARD_LEVEL; lvl++) need += getUpgradeCost(card, lvl).copies;
  return need;
}

// ---------- Succès ----------
export const DEFAULT_TITLE = "Dresseur";
const teamBest = () => Math.max(...state.teams.map(t => t.members.filter(k => state.collection[k] > 0).length));
export const ACHIEVEMENTS = [
  { id: "a-boost-1", name: "Premier booster", desc: "Ouvrir 1 booster", target: 1, value: () => state.stats.boostersOpened, reward: { rewardCoins: 50 }, title: "Apprenti" },
  { id: "a-boost-100", name: "Collectionneur", desc: "Ouvrir 100 boosters", target: 100, value: () => state.stats.boostersOpened, reward: { rewardCoins: 1000 }, title: "Collectionneur" },
  { id: "a-boost-500", name: "Accro aux boosters", desc: "Ouvrir 500 boosters", target: 500, value: () => state.stats.boostersOpened, reward: { rewardCoins: 3000, rewardShinyPack: 1 }, title: "Accro aux boosters" },
  { id: "a-dex-151", name: "Explorateur", desc: "Avoir 151 Pokémon différents", target: 151, value: () => collectionStats().unique, reward: { rewardCoins: 500 }, title: "Explorateur" },
  { id: "a-dex-500", name: "Chercheur", desc: "Avoir 500 Pokémon différents", target: 500, value: () => collectionStats().unique, reward: { rewardCoins: 1500 }, title: "Chercheur" },
  { id: "a-dex-1025", name: "Pokédex complet", desc: "Avoir les 1025 Pokémon", target: 1025, value: () => collectionStats().unique, reward: { rewardCoins: 10000, rewardShinyPack: 3 }, title: "Maître du Pokédex" },
  { id: "a-region", name: "Gardien de région", desc: "Compléter une région entière (cartes normales)", target: 100, unit: "%", value: bestRegionPercent, reward: { rewardCoins: 1500 }, title: "Gardien de région" },
  { id: "a-shiny-10", name: "Chasseur de Shinys", desc: "Avoir 10 Shinys différents", target: 10, value: () => collectionStats().shinies, reward: { rewardCoins: 800 }, title: "Chasseur de Shinys" },
  { id: "a-shiny-100", name: "Étoile brillante", desc: "Avoir 100 Shinys différents", target: 100, value: () => collectionStats().shinies, reward: { rewardCoins: 5000 }, title: "Étoile brillante" },
  { id: "a-spend-5k", name: "Dépensier", desc: "Dépenser 5 000 pièces", target: 5000, value: () => state.stats.coinsSpent, reward: { rewardCoins: 300 }, title: "Dépensier" },
  { id: "a-spend-50k", name: "Magnat", desc: "Dépenser 50 000 pièces", target: 50000, value: () => state.stats.coinsSpent, reward: { rewardCoins: 2000 }, title: "Magnat" },
  { id: "a-team", name: "Stratège", desc: "Former une équipe complète de 6 Pokémon", target: TEAM_SIZE, value: teamBest, reward: { rewardCoins: 200 }, title: "Stratège" },
  { id: "a-win-10", name: "Combattant", desc: "Gagner 10 combats dans l'Arène", target: 10, value: () => state.stats.battlesWon, reward: { rewardCoins: 500 }, title: "Combattant" },
  { id: "a-win-100", name: "Champion", desc: "Gagner 50 combats dans l'Arène", target: 50, value: () => state.stats.battlesWon, reward: { rewardCoins: 3000 }, title: "Champion" },
  { id: "a-master", name: "Le Maître est tombé", desc: "Battre le Maître Stellaire", target: 1, value: () => state.stats.masterWins, reward: { rewardCoins: 1000 }, title: "Maître Stellaire" },
  { id: "a-star-400", name: "Réflexes d'acier", desc: "Attraper une étoile filante en moins de 400 ms", target: 1, value: () => (state.stats.bestStarMs > 0 && state.stats.bestStarMs < 400 ? 1 : 0), reward: { rewardCoins: 400 }, title: "Éclair" }
];
export function achievementProgress(a) {
  let v = 0;
  try { v = Number(a.value()) || 0; } catch (e) {}
  return Math.min(a.target, Math.max(0, v));
}
export const isAchievementClaimed = a => state.achievementsClaimed.includes(a.id);
export const isAchievementReady = a => !isAchievementClaimed(a) && achievementProgress(a) >= a.target;
export function claimAchievement(a) {
  if (!isAchievementReady(a)) return false;
  state.achievementsClaimed.push(a.id);
  giveReward(a.reward);
  return true;
}
export const unlockedTitles = () => [DEFAULT_TITLE, ...ACHIEVEMENTS.filter(isAchievementClaimed).map(a => a.title)];

// Nombre de récompenses à récupérer (missions, quêtes, succès)
export function countReadyRewards() {
  return state.missions.filter(isGoalReady).length + state.quests.filter(isGoalReady).length + ACHIEVEMENTS.filter(isAchievementReady).length;
}
export const isKnownTitle = title => title === DEFAULT_TITLE || ACHIEVEMENTS.some(a => a.title === title);
