// ============================================================
// Stellaire TCG — Réglages et utilitaires
// Constantes du jeu, petites fonctions d'aide (dates, sécurité).
// ============================================================

const STORAGE_KEY = "stellaire_tcg_save_v1";
const TOTAL_DEX = 1025;
const CARDS_PER_PAGE = 20; // 4x5 grid
const MAX_STAR_TRIES_PER_DAY = 3;

// Répartition des paliers Shiny (le reste = Shiny R)
const SHINY_TIER_ODDS = { stellaire: 0.04, ur: 0.13, sr: 0.28 };

// Difficulté des mini-jeux (assouplie) — un élément par essai du jour
const SEQ_LENGTHS = [3, 4, 5];          // Séquence Stellaire : longueur
const SEQ_STEP_MS = [850, 850, 850];    // Séquence Stellaire : délai entre deux astres
const STAR_WINDOW_MS = [1800, 1600, 1400]; // Étoile Filante : durée d'apparition
const STAR_SIZE_PX = [54, 50, 46];
const RAIN_TARGETS = 3;                 // Pluie d'Astres : étoiles à toucher
const RAIN_WINDOW_MS = [2000, 1800, 1600]; // Pluie d'Astres : temps par étoile
const RAIN_SIZE_PX = [54, 50, 46];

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

const HOURLY_BOOSTER_REFILL = 2;

function getCurrentHourKey() {
  const now = new Date();
  return `${getTodayKey()}-${String(now.getHours()).padStart(2, "0")}`;
}

function getHourlyBoosterTimerText() {
  const now = new Date();
  const minsLeft = 59 - now.getMinutes();
  const secsLeft = 59 - now.getSeconds();
  return `${String(minsLeft).padStart(2, "0")}:${String(secsLeft).padStart(2, "0")}`;
}
