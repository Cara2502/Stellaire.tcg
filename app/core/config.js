// ============================================================
// Stellaire TCG — Réglages du jeu
// Toutes les constantes (taux, prix, limites) sont ici, et seulement ici.
// Pour changer une chance ou un prix, il suffit de modifier le nombre.
// ============================================================

// ---- Appareil et site ----
export const STORAGE_KEY = "stellaire_tcg_save_v1";
export const OFFICIAL_HOST = "stellairetcg.vercel.app";
// Site de test : partout SAUF à l'adresse officielle (adresses Vercel de branche, ordinateur…).
// Un site de test ne peut jamais écrire dans les vraies sauvegardes.
export const DEMO_MODE = location.hostname !== OFFICIAL_HOST;

// ---- Collection ----
export const TOTAL_DEX = 1025;
export const MEGA_COUNT = 94;
export const MAX_CARD_LEVEL = 10;
export const LEVEL_BONUS = 0.12;                 // +12 % de stats par niveau
export const UPGRADE_COPIES = [0, 1, 1, 2, 2, 3, 3, 4, 5, 6]; // doublons pour passer au niveau suivant (index = niveau actuel)

// ---- Boosters ----
export const BOOSTER_SIZE = 6;                   // cartes par booster (standard, type, région)
export const HOURLY_BOOSTER_REFILL = 2;          // boosters gratuits rendus à chaque créneau
export const BOOSTER_REFILL_HOURS = 2;           // un créneau = 2 heures (0 h, 2 h, 4 h…)
export const STANDARD_BOOSTER_PRICE = 150;
export const SPECIAL_PACK_PRICE = 250;           // booster de type ou de région
export const SHINY_PACK_PRICE = 1500;            // 1 achat par semaine
export const SHINY_PACK_SIZE = 3;
export const LEGEND_PACK_PRICE = 4000;           // 1 achat par semaine
export const LEGEND_PACK_SIZE = 3;
export const MAX_SHOP_BOOSTERS_PER_DAY = 3;      // standard + type + région

// ---- Chances (par carte) ----
export const SHINY_CHANCE = 0.01;                // 1 % : environ 1 booster sur 17 contient un Shiny
export const DROP_RATES = [                      // carte normale, le total fait 100 %
  ["Mythique", 0.0015],
  ["Légendaire", 0.0035],
  ["Ultra Rare", 0.03],
  ["Rare", 0.12],
  ["Peu commune", 0.30],
  ["Commune", 0.545]
];
export const SHINY_TIER_ODDS = { stellaire: 0.04, ur: 0.13, sr: 0.28 }; // le reste = Shiny R
export const LEGEND_PACK_SHINY_CHANCE = 0.03;
export const LEGEND_PACK_MYTHIC_CHANCE = 0.15;
// Méga : au plus 1 par booster, à la place de la plus petite carte
export const MEGA_CHANCE = 0.02;
export const MEGA_CHANCE_LEGEND = 0.10;

// ---- Mini-jeux ----
export const MAX_TRIES_PER_DAY = 3;              // essais par jour et par jeu
export const MG_MEDAL_COINS = [0, 10, 25, 40];   // aucune, Bronze, Argent, Or
export const MG_GOLD_BONUS_BOOSTERS = 1;
export const MG_STAR_MS = [800, 500, 350];
export const MG_RAIN_SCORE = [20, 45, 80];
export const MG_SEQ_LENGTH = [4, 6, 8];
export const MG_QUIZ_RIGHT = [2, 4, 6];
export const MG_CHEST_TABLE = [
  { weight: 50, type: "coins", min: 30, max: 60 },
  { weight: 30, type: "booster", amount: 1 },
  { weight: 15, type: "coins", min: 120, max: 120 },
  { weight: 4, type: "booster", amount: 2 },
  { weight: 1, type: "shiny", amount: 1 }
];

// ---- Arène ----
export const MAX_TEAMS = 3;
export const TEAM_SIZE = 6;
export const MAX_BATTLES_PER_DAY = 6;            // 1 essai par dresseur et par jour

// ---- Régions ----
export const REGIONS = [
  { gen: 1, name: "Kanto", start: 1, end: 151, label: "Gen I" },
  { gen: 2, name: "Johto", start: 152, end: 251, label: "Gen II" },
  { gen: 3, name: "Hoenn", start: 252, end: 386, label: "Gen III" },
  { gen: 4, name: "Sinnoh", start: 387, end: 493, label: "Gen IV" },
  { gen: 5, name: "Unys", start: 494, end: 649, label: "Gen V" },
  { gen: 6, name: "Kalos", start: 650, end: 721, label: "Gen VI" },
  { gen: 7, name: "Alola", start: 722, end: 809, label: "Gen VII" },
  { gen: 8, name: "Galar", start: 810, end: 905, label: "Gen VIII" },
  { gen: 9, name: "Paldea", start: 906, end: 1025, label: "Gen IX" }
];

// ============================================================
// Petites aides sans dépendance
// ============================================================
export function clampInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// Clés de cartes : « 25_N » (normale), « 25_S » (Shiny), « M02 » (Méga)
export const CARD_KEY_RE = /^(\d{1,4})_([NS])$/;
export const MEGA_KEY_RE = /^M(\d{2})$/;
export function isValidCardKey(key) {
  const m = CARD_KEY_RE.exec(String(key));
  if (!m) return false;
  const id = Number(m[1]);
  return id >= 1 && id <= TOTAL_DEX;
}
export function isValidMegaKey(key) {
  const m = MEGA_KEY_RE.exec(String(key));
  return !!m && Number(m[1]) >= 1 && Number(m[1]) <= MEGA_COUNT;
}

const pad2 = n => String(n).padStart(2, "0");

// « 2026-12-13 » (heure de l'appareil)
export function getTodayKey(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

// Semaine ISO, lundi → dimanche : « 2026-W50 » (même format que côté serveur)
export function getWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad2(week)}`;
}
export function getPreviousWeekKey() {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  return getWeekKey(d);
}

// Temps restant avant lundi 00:00
export function getWeekEndText() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  next.setDate(next.getDate() + (((8 - (next.getDay() || 7)) % 7) || 7));
  const ms = next - now;
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  return days > 0 ? `${days} j ${hours} h` : `${hours} h ${Math.floor((ms % 3600000) / 60000)} min`;
}

// Créneau des boosters gratuits : « AAAA-MM-JJ-HH », HH = début du créneau de 2 h
export function getCurrentHourKey(now = new Date()) {
  const slot = Math.floor(now.getHours() / BOOSTER_REFILL_HOURS) * BOOSTER_REFILL_HOURS;
  return `${getTodayKey(now)}-${pad2(slot)}`;
}

// Temps avant le prochain créneau : « 1:23:45 » ou « 23:45 »
export function getRefillTimerText(now = new Date()) {
  const hoursLeft = BOOSTER_REFILL_HOURS - 1 - (now.getHours() % BOOSTER_REFILL_HOURS);
  const mmss = `${pad2(59 - now.getMinutes())}:${pad2(59 - now.getSeconds())}`;
  return hoursLeft > 0 ? `${hoursLeft}:${mmss}` : mmss;
}

// Limiteur d'essais (connexion) : bloque un moment après trop d'échecs
export function createLimiter(maxFails, lockMs) {
  let fails = 0;
  let lockedUntil = 0;
  return {
    secondsLeft() {
      const left = lockedUntil - Date.now();
      return left > 0 ? Math.ceil(left / 1000) : 0;
    },
    fail() {
      fails += 1;
      if (fails >= maxFails) { lockedUntil = Date.now() + lockMs; fails = 0; }
    },
    reset() { fails = 0; lockedUntil = 0; }
  };
}

export const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;
