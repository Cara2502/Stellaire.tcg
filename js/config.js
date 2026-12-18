// ============================================================
// Stellaire TCG — Réglages et utilitaires
// Constantes du jeu, petites fonctions d'aide (dates, sécurité).
// ============================================================

const STORAGE_KEY = "stellaire_tcg_save_v1";
const TOTAL_DEX = 1025;
const MAX_STAR_TRIES_PER_DAY = 3;

// ---- Taux de drop (par carte, boosters standard et boosters de type / région) ----
// Pour changer les chances, il suffit de modifier les nombres ci-dessous.
// Avec ces taux : environ 1 booster sur 17 contient un Shiny, 1 sur 36 un Légendaire ou un Mythique.
// Réglés (16/12) pour qu'un Pokémon précis soit toujours plus dur à trouver quand sa rareté monte :
// il y a 71 Légendaires mais seulement 23 Mythiques, d'où l'écart entre leurs chances.
const SHINY_CHANCE = 0.01; // 1 % de chances qu'une carte soit Shiny

const DROP_RATES = [       // chances pour une carte normale (le total fait 100 %)
  ["Mythique", 0.0008],    // 0,08 %
  ["Légendaire", 0.004],   // 0,4 %
  ["Ultra Rare", 0.03],    // 3 %
  ["Rare", 0.12],          // 12 %
  ["Peu commune", 0.30],   // 30 %
  ["Commune", 0.5452]      // 54,52 %
];

function rollNormalRarity() {
  let r = Math.random();
  for (const [rarity, chance] of DROP_RATES) {
    if (r < chance) return rarity;
    r -= chance;
  }
  return "Commune";
}

// ---- Cartes Méga (94 cartes, voir js/mega-cards.js) ----
// Au plus 1 Méga par booster : elle remplace la plus petite carte du booster.
const MEGA_COUNT = 94;
const MEGA_CHANCE = 0.02;         // 2 % : environ 1 booster sur 50 (standard, type, région)
const MEGA_CHANCE_LEGEND = 0.10;  // 10 % dans le Booster Légendaire (une Méga de Légendaire ou de Mythique)

// Répartition des paliers Shiny (le reste = Shiny R, 64 %). Même règle que les raretés : un Shiny
// Stellaire précis (23 Pokémon) est plus dur à trouver qu'un Shiny UR précis (112), etc.
const SHINY_TIER_ODDS = { stellaire: 0.01, ur: 0.06, sr: 0.29 };

// ---- Mini-jeux : gains (voir js/minigames.js) ----
// Chaque partie donne une médaille selon le score. La 1re médaille d'Or du jour
// dans un jeu rapporte en plus MG_GOLD_BONUS_BOOSTERS booster(s).
const MG_MEDAL_COINS = [0, 10, 25, 40];   // aucune, Bronze, Argent, Or
const MG_GOLD_BONUS_BOOSTERS = 1;
// Paliers Bronze / Argent / Or de chaque jeu
const MG_STAR_MS = [800, 500, 350];       // Étoile Filante : temps de réaction (ms), plus petit = mieux
const MG_RAIN_SCORE = [45, 105, 185];     // Pluie de Météores : points en 45 s (3 niveaux)
const MG_SEQ_LENGTH = [4, 6, 8];          // Constellation : plus longue suite réussie
const MG_QUIZ_RIGHT = [2, 4, 6];          // Silhouette Mystère : bonnes réponses sur 6
// Coffre Astral (1 par jour) : chances de chaque contenu (le total fait 100)
const MG_CHEST_TABLE = [
  { weight: 50, type: "coins", min: 30, max: 60 },
  { weight: 30, type: "booster", amount: 1 },
  { weight: 15, type: "coins", min: 120, max: 120 },
  { weight: 4, type: "booster", amount: 2 },
  { weight: 1, type: "shiny", amount: 1 }
];

// ---- Utilitaires de sécurité ----
const CARD_KEY_RE = /^(\d{1,4})_([NS])$/;

function escapeHTML(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, ch => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

function clampInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function isValidCardKey(key) {
  const m = CARD_KEY_RE.exec(String(key));
  if (!m) return false;
  const id = Number(m[1]);
  return id >= 1 && id <= TOTAL_DEX;
}

// Carte Méga : « M01 » … « M94 »
const MEGA_KEY_RE = /^M(\d{2})$/;
function isValidMegaKey(key) {
  const m = MEGA_KEY_RE.exec(String(key));
  return !!m && Number(m[1]) >= 1 && Number(m[1]) <= MEGA_COUNT;
}

function createLimiter(maxFails, lockMs) {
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

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

// Semaine ISO (lundi → dimanche), au format "2026-W48" : le même que côté Supabase
function getWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function getPreviousWeekKey() {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  return getWeekKey(d);
}

// Temps restant avant lundi 00:00 (fin de la semaine)
function getWeekEndText() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  next.setDate(next.getDate() + (((8 - (next.getDay() || 7)) % 7) || 7));
  const ms = next - now;
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  return days > 0 ? `${days} j ${hours} h` : `${hours} h ${Math.floor((ms % 3600000) / 60000)} min`;
}

// Site de démo : partout SAUF à l'adresse officielle. Les adresses Vercel de chaque
// déploiement (« stellairetcg-abc123-… .vercel.app ») sont donc aussi des sites de test :
// elles ne peuvent jamais écrire dans les vraies sauvegardes.
const OFFICIAL_HOST = "stellairetcg.vercel.app";
const DEMO_MODE = window.location.hostname !== OFFICIAL_HOST;

const HOURLY_BOOSTER_REFILL = 2;
const BOOSTER_REFILL_HOURS = 2;      // boosters gratuits rendus toutes les 2 heures (0h, 2h, 4h…)
const FREE_BOOSTER_CAP = 6;          // ils s'accumulent jusqu'à 6 (3 créneaux manqués)
const BOOSTER_SIZE = 6;               // cartes par booster (standard, type, région)

// Clé du créneau en cours : « AAAA-MM-JJ-HH » avec HH = début du créneau de 2 h (00, 02, 04…)
function getCurrentHourKey() {
  const now = new Date();
  const slot = Math.floor(now.getHours() / BOOSTER_REFILL_HOURS) * BOOSTER_REFILL_HOURS;
  return `${getTodayKey()}-${String(slot).padStart(2, "0")}`;
}

// Temps restant avant le prochain créneau (« 1:23:45 » ou « 23:45 »)
function getHourlyBoosterTimerText() {
  const now = new Date();
  const hoursLeft = BOOSTER_REFILL_HOURS - 1 - (now.getHours() % BOOSTER_REFILL_HOURS);
  const minsLeft = 59 - now.getMinutes();
  const secsLeft = 59 - now.getSeconds();
  const mmss = `${String(minsLeft).padStart(2, "0")}:${String(secsLeft).padStart(2, "0")}`;
  return hoursLeft > 0 ? `${hoursLeft}:${mmss}` : mmss;
}
