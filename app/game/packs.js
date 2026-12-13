// ============================================================
// Stellaire TCG — Boosters
// Les sortes de boosters, le tirage des cartes et l'ouverture.
// Les chances sont dans core/config.js.
// ============================================================
import {
  BOOSTER_SIZE, SHINY_CHANCE, DROP_RATES, SHINY_TIER_ODDS, SHINY_PACK_SIZE, LEGEND_PACK_SIZE,
  LEGEND_PACK_SHINY_CHANCE, LEGEND_PACK_MYTHIC_CHANCE, MEGA_CHANCE, MEGA_CHANCE_LEGEND,
  SPECIAL_PACK_PRICE, SHINY_PACK_PRICE, LEGEND_PACK_PRICE, STANDARD_BOOSTER_PRICE,
  MAX_SHOP_BOOSTERS_PER_DAY, REGIONS, getWeekKey
} from "../core/config.js";
import { state, commit, applyResets, totalBoosters, isValidPackId } from "../core/store.js";
import { DEX, makeCard, getShinyRarity } from "../data/dex.js";
import { megaPoolFor, makeMega } from "../data/megas.js";
import { NORMAL_RARITIES, SHINY_RARITIES, rarityRank, typeColor, slugify } from "../data/rarity.js";
import { addCard, addPacks, countBoosterOpened, spendCoins } from "./economy.js";

// ---------- Les sortes de boosters ----------
// id : "standard", "shiny", "legend", "type:<Type>", "region:<1-9>"
export function packInfo(id) {
  if (!id || id === "standard") return { id: "standard", name: "Booster Standard", short: "Standard", size: BOOSTER_SIZE, color: "#8f6cff", desc: "6 cartes · 2 gratuits toutes les 2 heures" };
  if (id === "shiny") return { id, name: "Booster Shiny", short: "Shiny", size: SHINY_PACK_SIZE, color: "#c08cff", desc: `${SHINY_PACK_SIZE} cartes, toutes Shiny` };
  if (id === "legend") return { id, name: "Booster Légendaire", short: "Légendaire", size: LEGEND_PACK_SIZE, color: "#ffcf4d", desc: `${LEGEND_PACK_SIZE} cartes, 1 Légendaire garantie` };
  const [kind, value] = id.split(":");
  if (kind === "type") return { id, name: `Booster ${value}`, short: value, size: BOOSTER_SIZE, color: typeColor(value), desc: `${BOOSTER_SIZE} cartes de type ${value}` };
  const region = REGIONS.find(r => String(r.gen) === value) || REGIONS[0];
  return { id, name: `Booster ${region.name}`, short: region.name, size: BOOSTER_SIZE, color: `hsl(${(region.gen * 40) % 360} 80% 66%)`, desc: `${BOOSTER_SIZE} Pokémon de ${region.name}` };
}
export function packImage(id) {
  if (!id || id === "standard") return "img/boosters/standard.webp";
  if (id === "shiny" || id === "legend") return `img/boosters/${id}.webp`;
  const [kind, value] = id.split(":");
  return kind === "region" ? `img/boosters/region-${value}.webp` : `img/boosters/type-${slugify(value)}.webp`;
}
export const packPrice = id => id === "standard" ? STANDARD_BOOSTER_PRICE : id === "shiny" ? SHINY_PACK_PRICE : id === "legend" ? LEGEND_PACK_PRICE : SPECIAL_PACK_PRICE;
export const packsAvailable = id => !id || id === "standard" ? totalBoosters() : Math.max(0, Number(state.packs[id]) || 0);

// Boosters possédés, les plus précieux d'abord
export function ownedPackIds() {
  const rank = id => id === "legend" ? 0 : id === "shiny" ? 1 : 2;
  return Object.keys(state.packs).filter(id => state.packs[id] > 0).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "fr"));
}

// Chances affichées au joueur : [libellé, chance]
export function oddsRows() {
  return [["Shiny", SHINY_CHANCE], ...DROP_RATES.map(([rarity, chance]) => [rarity, chance * (1 - SHINY_CHANCE)])];
}

// ---------- Tirage ----------
const pick = list => list[Math.floor(Math.random() * list.length)];

function rollNormalRarity() {
  const r = Math.random();
  let acc = 0;
  for (const [rarity, chance] of DROP_RATES) {
    acc += chance;
    if (r < acc) return rarity;
  }
  return "Commune";
}
function rollShinyTier(atLeastSR) {
  const r = Math.random();
  const { stellaire, ur, sr } = SHINY_TIER_ODDS;
  if (r < stellaire) return "Shiny Stellaire";
  if (r < stellaire + ur) return "Shiny UR";
  if (r < stellaire + ur + sr || atLeastSR) return "Shiny SR";
  return "Shiny R";
}

// Un « bassin » = les Pokémon d'un booster, rangés par rareté une fois pour toutes
const poolCache = new Map();
function getPool(id) {
  let pool = poolCache.get(id);
  if (pool) return pool;
  const [kind, value] = String(id).split(":");
  const list = kind === "type" ? DEX.filter(d => d.type1 === value || d.type2 === value)
    : kind === "region" ? DEX.filter(d => String(d.gen) === value)
    : DEX;
  pool = { all: list, normal: {}, shiny: {} };
  for (const d of list) {
    (pool.normal[d.normalRarity] ||= []).push(d);
    (pool.shiny[getShinyRarity(d)] ||= []).push(d);
  }
  poolCache.set(id, pool);
  return pool;
}

// Rareté voulue en premier ; si le bassin n'en a pas, on descend vers les plus communes,
// puis on remonte vers les plus rares.
function pickByRarity(byRarity, order, wanted) {
  const start = order.indexOf(wanted);
  const tryOrder = order.slice(start).concat(order.slice(0, start).reverse());
  for (const rarity of tryOrder) {
    if (byRarity[rarity] && byRarity[rarity].length) return pick(byRarity[rarity]);
  }
  return null;
}
const NORMAL_HIGH_FIRST = [...NORMAL_RARITIES].reverse();
const SHINY_HIGH_FIRST = [...SHINY_RARITIES].reverse();

function rollShiny(pool, atLeastSR) {
  const dex = pickByRarity(pool.shiny, SHINY_HIGH_FIRST, rollShinyTier(atLeastSR)) || pick(pool.all) || DEX[0];
  return makeCard(dex.id, true);
}
function rollCard(pool) {
  if (Math.random() < SHINY_CHANCE) return rollShiny(pool, false);
  const dex = pickByRarity(pool.normal, NORMAL_HIGH_FIRST, rollNormalRarity()) || pick(pool.all) || DEX[0];
  return makeCard(dex.id, false);
}

function rollPack(id) {
  const cards = [];
  if (id === "legend") {
    // 2 Ultra Rare + 1 Légendaire (ou Mythique, 15 %) ; chaque carte a 3 % d'être Shiny
    const all = getPool("standard");
    const legends = DEX.filter(d => d.category === "legendary");
    const mythics = DEX.filter(d => d.category === "mythical");
    for (let i = 0; i < LEGEND_PACK_SIZE; i++) {
      const last = i === LEGEND_PACK_SIZE - 1;
      const list = !last ? all.normal["Ultra Rare"] : Math.random() < LEGEND_PACK_MYTHIC_CHANCE ? mythics : legends;
      cards.push(makeCard(pick(list).id, Math.random() < LEGEND_PACK_SHINY_CHANCE));
    }
  } else if (id === "shiny") {
    // 3 Shinys, la dernière au moins Shiny SR
    const all = getPool("standard");
    for (let i = 0; i < SHINY_PACK_SIZE; i++) cards.push(rollShiny(all, i === SHINY_PACK_SIZE - 1));
  } else {
    const pool = getPool(id);
    for (let i = 0; i < BOOSTER_SIZE; i++) cards.push(rollCard(pool));
  }
  // Méga : au plus une par booster, à la place de la plus petite carte
  if (Math.random() < (id === "legend" ? MEGA_CHANCE_LEGEND : MEGA_CHANCE)) {
    const megas = megaPoolFor(id);
    if (megas.length) {
      let low = 0;
      cards.forEach((c, i) => { if (rarityRank(c.rarity) < rarityRank(cards[low].rarity)) low = i; });
      cards[low] = makeMega(pick(megas));
    }
  }
  return cards;
}

// ---------- Ouverture ----------
// Ouvre n boosters : les cartes sont ajoutées à la collection tout de suite (rien n'est
// perdu si la page se ferme pendant l'animation). Renvoie { cards } ou { error }.
export function openPacks(packId = "standard", n = 1) {
  n = Math.max(1, Math.min(10, Math.floor(Number(n)) || 1));
  const info = packInfo(packId);
  if (packId === "standard") {
    applyResets(state);
    const have = totalBoosters();
    if (have <= 0) return { error: "Plus de booster ! Ils reviennent toutes les 2 heures, ou passe par la boutique." };
    if (have < n) return { error: `Il te faut ${n} boosters pour ça (tu en as ${have}).` };
  } else {
    if (!isValidPackId(packId)) return { error: "Ce booster n'existe pas." };
    const have = packsAvailable(packId);
    if (have < n) return { error: have > 0 ? `Tu n'as que ${have} ${info.name}.` : "Tu n'as plus ce booster." };
  }

  const drawn = [];
  for (let p = 0; p < n; p++) {
    if (packId === "standard") {
      if (state.hourlyFree > 0) state.hourlyFree -= 1; else state.boosters -= 1;
    } else {
      state.packs[packId] -= 1;
      if (state.packs[packId] <= 0) delete state.packs[packId];
    }
    countBoosterOpened();
    for (const card of rollPack(packId)) drawn.push({ ...card, isNew: addCard(card) });
  }
  recordOpening(drawn, packId, n);
  commit("boosters", "collection", "goals");
  return { cards: drawn, packId, packs: n };
}

// Historique (visible par les admins dans la fiche du joueur)
export function recordOpening(drawn, source, packs = 1) {
  state.lastPack = drawn;
  const now = Date.now();
  for (const c of drawn) state.dropLog.push({ k: c.key, t: now, s: source });
  if (state.dropLog.length > 80) state.dropLog = state.dropLog.slice(-80);
  state.openLog.push({ t: now, s: source, p: packs, c: drawn.map(c => c.key + (c.isNew ? "!" : "")) });
  if (state.openLog.length > 40) state.openLog = state.openLog.slice(-40);
}

// ---------- Boutique ----------
export const shopBuysLeft = () => Math.max(0, MAX_SHOP_BOOSTERS_PER_DAY - (Number(state.shopBuys) || 0));
export const weeklyPackBought = id => (id === "shiny" ? state.shinyPackWeek : state.legendPackWeek) === getWeekKey();

// Achète un booster ; renvoie { ok } ou { error }
export function buyPack(id) {
  applyResets(state);
  const weekly = id === "shiny" || id === "legend";   // 1 par semaine, hors limite du jour
  if (id !== "standard" && !isValidPackId(id)) return { error: "Ce booster n'existe pas." };
  if (weekly && weeklyPackBought(id)) return { error: `Tu as déjà acheté ton ${packInfo(id).name} cette semaine !` };
  if (!weekly && shopBuysLeft() <= 0) return { error: `Limite atteinte : ${MAX_SHOP_BOOSTERS_PER_DAY} boosters achetés aujourd'hui. Reviens demain !` };
  if (!spendCoins(packPrice(id))) return { error: "Pas assez de pièces." };
  if (weekly) state[id === "shiny" ? "shinyPackWeek" : "legendPackWeek"] = getWeekKey();
  else state.shopBuys += 1;
  if (id === "standard") state.boosters += 1; else addPacks(id, 1);
  commit("coins", "boosters", "shop");
  return { ok: true };
}
