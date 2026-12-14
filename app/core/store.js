// ============================================================
// Stellaire TCG — L'état du joueur
// Une seule source de vérité : « state ». On le modifie, puis on
// appelle commit("coins", "collection"…) : l'appareil est enregistré
// (un peu plus tard, d'un seul coup) et seuls les morceaux d'écran
// abonnés à ces sujets se mettent à jour.
// Le format de sauvegarde est le même que celui de l'ancien site.
// ============================================================
import {
  STORAGE_KEY, TOTAL_DEX, MAX_CARD_LEVEL, HOURLY_BOOSTER_REFILL, MAX_SHOP_BOOSTERS_PER_DAY,
  MAX_TRIES_PER_DAY, MAX_TEAMS, TEAM_SIZE, MAX_BATTLES_PER_DAY,
  clampInt, isValidCardKey, isValidMegaKey, getTodayKey, getWeekKey, getCurrentHourKey
} from "./config.js";
import { TYPES } from "../data/rarity.js";
import { makeCard } from "../data/dex.js";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RE = /^\d{4}-\d{2}-\d{2}-\d{2}$/;
const WEEK_RE = /^\d{4}-W\d{2}$/;

// ---- Missions du jour et quêtes de la semaine ----
export const DAILY_MISSION_DEFS = [
  { id: "m-1", label: "Ouvrir 1 booster", target: 1, rewardCoins: 30 },
  { id: "m-2", label: "Découvrir 5 nouvelles cartes", target: 5, rewardCoins: 50 },
  { id: "m-3", label: "Jouer à un mini-jeu", target: 1, rewardCoins: 30 },
  { id: "m-4", label: "Ouvrir 3 boosters", target: 3, rewardCoins: 60 },
  { id: "m-7", label: "Jouer 3 fois aux mini-jeux", target: 3, rewardCoins: 50 },
  { id: "m-9", label: "Faire un combat dans l'Arène", target: 1, rewardCoins: 40 }
];
export const QUEST_DEFS = [
  { id: "w-1", label: "Gagner 3 combats dans l'Arène", target: 3, rewardCoins: 100, rewardBoosters: 1 },
  { id: "w-2", label: "Ouvrir 20 boosters", target: 20, rewardCoins: 180 },
  { id: "w-3", label: "Attraper 5 étoiles filantes", target: 5, rewardBoosters: 1 },
  { id: "w-4", label: "Découvrir 15 nouvelles cartes", target: 15, rewardCoins: 150 },
  { id: "w-5", label: "Battre le Maître Stellaire", target: 1, rewardShinyPack: 1 }
];
const goalList = defs => defs.map(d => ({ rewardCoins: 0, rewardBoosters: 0, ...d, progress: 0, claimed: false }));

// ============================================================
// État d'un nouveau joueur
// ============================================================
export function createDefaultState() {
  const today = getTodayKey();
  const week = getWeekKey();
  return {
    // Boosters et pièces
    boosters: 0,                        // boosters gagnés ou achetés : ne disparaissent jamais
    hourlyFree: HOURLY_BOOSTER_REFILL,  // boosters gratuits, remis à 2 toutes les 2 heures
    boosterHour: getCurrentHourKey(),
    coins: 150,
    resetAt: 0,                         // date de la dernière remise à zéro par l'équipe
    packs: {},                          // boosters spéciaux : { "type:Feu": 2, "region:1": 1, "shiny": 1 }
    shinyPackWeek: null,
    legendPackWeek: null,
    // Cartes
    collection: {},                     // { "25_N": 2, "25_S": 1 } → nombre d'exemplaires
    cardLevels: {},                     // { "25_N": 3 } → niveau (absent = 1)
    megas: {},                          // { "M02": 1 }
    lastPack: [],                       // cartes du dernier tirage
    dropLog: [],                        // { k, t, s } (80 max)
    openLog: [],                        // { t, s, p, c: ["25_N", "150_S!"] } (40 max), « ! » = nouvelle
    binderPage: 0,
    // Compte
    activeAccount: null,
    adminUnlocked: false,               // jamais enregistré : confirmé par le serveur à chaque visite
    testProfile: false,                 // profil de test (site de test uniquement)
    // Missions et quêtes
    missionDay: today,
    missions: goalList(DAILY_MISSION_DEFS),
    weekKey: week,
    quests: goalList(QUEST_DEFS),
    achievementsClaimed: [],
    // Mini-jeux (limites du jour)
    minigameDay: today,
    starTriesUsed: 0,
    seqTriesUsed: 0,
    rainTriesUsed: 0,
    quizTriesUsed: 0,
    chestOpenedIndex: -1,
    chestRewards: null,
    mgMedals: { star: 0, rain: 0, seq: 0, quiz: 0 },
    mgCoinsToday: 0,
    mgBoostersToday: 0,
    mgBest: { rain: 0, seq: 0, quiz: 0 },
    // Équipes et Arène
    teams: [
      { name: "Équipe 1", members: [] },
      { name: "Équipe 2", members: [] },
      { name: "Équipe 3", members: [] }
    ],
    activeTeam: 0,
    battleDay: today,
    battlesUsed: 0,
    battlesDone: [],
    // Boutique
    shopDay: today,
    shopBuys: 0,
    // Étoile filante (classement de la semaine)
    starWeek: { week, ms: 0 },
    starRewardsClaimed: [],
    // Profil et statistiques
    profile: { avatar: null, title: null, bio: "", favorites: [], banner: null, avatarBg: null, discordLinked: false },
    stats: { boostersOpened: 0, coinsSpent: 0, battlesWon: 0, masterWins: 0, starsCaught: 0, bestStarMs: 0 }
  };
}

// ============================================================
// Remises à zéro (heure, jour, semaine)
// ============================================================
// Renvoie ce qui vient de repartir : { hour, day, week }
export function applyResets(s) {
  const out = { hour: false, day: false, week: false };
  const hour = getCurrentHourKey();
  // Comparaison de texte : si l'horloge de l'appareil recule, rien n'est redonné
  if (typeof s.boosterHour !== "string" || s.boosterHour < hour) {
    s.boosterHour = hour;
    s.hourlyFree = HOURLY_BOOSTER_REFILL;
    out.hour = true;
  }
  const today = getTodayKey();
  if (s.minigameDay !== today) {
    Object.assign(s, {
      minigameDay: today, starTriesUsed: 0, seqTriesUsed: 0, rainTriesUsed: 0, quizTriesUsed: 0,
      chestOpenedIndex: -1, chestRewards: null, mgMedals: { star: 0, rain: 0, seq: 0, quiz: 0 },
      mgCoinsToday: 0, mgBoostersToday: 0
    });
    out.day = true;
  }
  if (s.missionDay !== today) {
    s.missionDay = today;
    s.missions = goalList(DAILY_MISSION_DEFS);
    out.day = true;
  }
  if (s.shopDay !== today) {
    s.shopDay = today;
    s.shopBuys = 0;
    out.day = true;
  }
  if (s.battleDay !== today) {
    s.battleDay = today;
    s.battlesUsed = 0;
    s.battlesDone = [];
    out.day = true;
  }
  const week = getWeekKey();
  if (s.weekKey !== week) {
    s.weekKey = week;
    s.quests = goalList(QUEST_DEFS);
    out.week = true;
  }
  if (!s.starWeek || s.starWeek.week !== week) {
    s.starWeek = { week, ms: 0 };
    out.week = true;
  }
  return out;
}

// ============================================================
// Nettoyage d'une sauvegarde
// Toute sauvegarde (appareil ou compte en ligne) passe par ici : seules
// les valeurs connues et valides sont gardées.
// ============================================================
const validDay = (v, fallback) => (typeof v === "string" && DAY_RE.test(v) ? v : fallback);
const validWeek = (v, fallback) => (typeof v === "string" && WEEK_RE.test(v) ? v : fallback);
const obj = v => (v && typeof v === "object" ? v : {});

// "shiny", "legend", "type:<Type>" ou "region:<1-9>"
export function isValidPackId(id) {
  if (id === "shiny" || id === "legend") return true;
  const m = /^(type|region):(.+)$/.exec(String(id));
  if (!m) return false;
  return m[1] === "type" ? TYPES.includes(m[2]) : /^[1-9]$/.test(m[2]);
}

function cleanCounts(source, isValid) {
  const out = {};
  for (const [k, v] of Object.entries(obj(source))) {
    const n = clampInt(v, 0, 9999, 0);
    if (n > 0 && isValid(k)) out[k] = n;
  }
  return out;
}

function cleanKeyList(list, max) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const k of list) {
    if (out.length >= max) break;
    if (typeof k === "string" && isValidCardKey(k) && !out.includes(k)) out.push(k);
  }
  return out;
}

// Seuls la progression et « récupéré » sont repris : libellés et récompenses restent ceux du jeu
function mergeGoals(defs, saved) {
  const byId = new Map();
  if (Array.isArray(saved)) for (const g of saved) if (g && typeof g.id === "string") byId.set(g.id, g);
  return goalList(defs).map(goal => {
    const old = byId.get(goal.id);
    if (old) {
      goal.progress = clampInt(old.progress, 0, goal.target, 0);
      goal.claimed = old.claimed === true;
    }
    return goal;
  });
}

function cleanChestRewards(rewards) {
  if (!Array.isArray(rewards) || rewards.length !== 3) return null;
  const out = [];
  for (const it of rewards) {
    if (!it || typeof it.label !== "string") return null;
    out.push({
      type: it.type === "booster" || it.type === "shiny" ? it.type : "coins",
      amount: clampInt(it.amount, 0, 1000, 0),
      label: it.label.slice(0, 40)
    });
  }
  return out;
}

// Le dernier tirage est enregistré en { id, shiny, isNew } et relu en vraies cartes
function cleanLastPack(pack) {
  if (!Array.isArray(pack)) return [];
  const out = [];
  for (const raw of pack.slice(0, 60)) {
    const id = clampInt(raw && (raw.id || (raw.dex && raw.dex.id)), 0, TOTAL_DEX, 0);
    const card = id > 0 ? makeCard(id, !!raw.shiny) : null;
    if (card) out.push({ ...card, isNew: !!raw.isNew });
  }
  return out;
}

const logKey = k => typeof k === "string" && (isValidCardKey(k.replace(/!$/, "")) || isValidMegaKey(k.replace(/!$/, "")));

export function sanitizeState(source) {
  const src = obj(source);
  const d = createDefaultState();
  const s = createDefaultState();

  s.boosters = clampInt(src.boosters, 0, 100000, d.boosters);
  s.hourlyFree = clampInt(src.hourlyFree, 0, HOURLY_BOOSTER_REFILL, d.hourlyFree);
  s.boosterHour = typeof src.boosterHour === "string" && HOUR_RE.test(src.boosterHour) ? src.boosterHour : d.boosterHour;
  s.coins = clampInt(src.coins, 0, 10000000, d.coins);
  s.packs = cleanCounts(src.packs, isValidPackId);
  s.shinyPackWeek = validWeek(src.shinyPackWeek, null);
  s.legendPackWeek = validWeek(src.legendPackWeek, null);

  s.collection = cleanCounts(src.collection, isValidCardKey);
  s.cardLevels = {};
  for (const [k, v] of Object.entries(obj(src.cardLevels))) {
    const lvl = clampInt(v, 1, MAX_CARD_LEVEL, 1);
    if (lvl > 1 && s.collection[k] > 0) s.cardLevels[k] = lvl;
  }
  s.megas = cleanCounts(src.megas, isValidMegaKey);
  s.lastPack = cleanLastPack(src.lastPack);
  s.dropLog = Array.isArray(src.dropLog)
    ? src.dropLog
        .filter(e => e && (isValidCardKey(e.k) || isValidMegaKey(e.k)) && Number.isFinite(Number(e.t)))
        .map(e => ({ k: e.k, t: Math.floor(Number(e.t)), s: typeof e.s === "string" ? e.s.slice(0, 30) : "" }))
        .slice(-80)
    : [];
  s.openLog = Array.isArray(src.openLog)
    ? src.openLog
        .filter(o => o && Number.isFinite(Number(o.t)) && Array.isArray(o.c))
        .map(o => ({
          t: Math.floor(Number(o.t)),
          s: typeof o.s === "string" ? o.s.slice(0, 30) : "",
          p: clampInt(o.p, 1, 100, 1),
          c: o.c.filter(logKey).slice(0, 120)
        }))
        .slice(-40)
    : [];
  s.binderPage = clampInt(src.binderPage, 0, 10000, 0);
  s.resetAt = Number.isFinite(Number(src.resetAt)) && Number(src.resetAt) > 0 ? Math.floor(Number(src.resetAt)) : 0;
  s.activeAccount = typeof src.activeAccount === "string" && src.activeAccount.trim() ? src.activeAccount.trim().slice(0, 24) : null;
  s.testProfile = src.testProfile === true;

  // Sans date (très ancienne sauvegarde) : les missions repartent de zéro
  s.missionDay = validDay(src.missionDay, null);
  s.missions = mergeGoals(DAILY_MISSION_DEFS, src.missions);
  s.weekKey = validWeek(src.weekKey, d.weekKey);
  s.quests = mergeGoals(QUEST_DEFS, src.quests);
  s.achievementsClaimed = Array.isArray(src.achievementsClaimed)
    ? src.achievementsClaimed.filter(id => typeof id === "string" && /^a-[a-z0-9-]{1,30}$/.test(id)).slice(0, 200)
    : [];

  s.minigameDay = validDay(src.minigameDay, d.minigameDay);
  for (const k of ["starTriesUsed", "seqTriesUsed", "rainTriesUsed", "quizTriesUsed"]) {
    s[k] = clampInt(src[k], 0, MAX_TRIES_PER_DAY, 0);
  }
  s.chestOpenedIndex = clampInt(src.chestOpenedIndex, -1, 2, -1);
  s.chestRewards = cleanChestRewards(src.chestRewards);
  const medals = obj(src.mgMedals);
  s.mgMedals = { star: clampInt(medals.star, 0, 3, 0), rain: clampInt(medals.rain, 0, 3, 0), seq: clampInt(medals.seq, 0, 3, 0), quiz: clampInt(medals.quiz, 0, 3, 0) };
  s.mgCoinsToday = clampInt(src.mgCoinsToday, 0, 100000, 0);
  s.mgBoostersToday = clampInt(src.mgBoostersToday, 0, 100, 0);
  const best = obj(src.mgBest);
  s.mgBest = { rain: clampInt(best.rain, 0, 100000, 0), seq: clampInt(best.seq, 0, 1000, 0), quiz: clampInt(best.quiz, 0, 100, 0) };

  s.teams = [];
  for (let i = 0; i < MAX_TEAMS; i++) {
    const t = Array.isArray(src.teams) ? src.teams[i] : null;
    const name = t && typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 20) : `Équipe ${i + 1}`;
    s.teams.push({ name, members: cleanKeyList(t && t.members, TEAM_SIZE) });
  }
  s.activeTeam = clampInt(src.activeTeam, 0, MAX_TEAMS - 1, 0);
  s.battleDay = validDay(src.battleDay, d.battleDay);
  s.battlesUsed = clampInt(src.battlesUsed, 0, MAX_BATTLES_PER_DAY, 0);
  s.battlesDone = Array.isArray(src.battlesDone)
    ? [...new Set(src.battlesDone.filter(id => typeof id === "string" && /^[a-z]{1,20}$/.test(id)))].slice(0, MAX_BATTLES_PER_DAY)
    : [];
  s.shopDay = validDay(src.shopDay, d.shopDay);
  s.shopBuys = clampInt(src.shopBuys, 0, MAX_SHOP_BOOSTERS_PER_DAY, 0);
  const sw = obj(src.starWeek);
  s.starWeek = { week: validWeek(sw.week, d.starWeek.week), ms: clampInt(sw.ms, 0, 100000, 0) };
  s.starRewardsClaimed = Array.isArray(src.starRewardsClaimed)
    ? src.starRewardsClaimed.filter(w => typeof w === "string" && WEEK_RE.test(w)).slice(-12)
    : [];

  const p = obj(src.profile);
  s.profile = {
    avatar: typeof p.avatar === "string" && isValidCardKey(p.avatar) ? p.avatar : null,
    title: typeof p.title === "string" ? p.title.slice(0, 40) : null,
    bio: typeof p.bio === "string" ? p.bio.slice(0, 120) : "",
    favorites: cleanKeyList(p.favorites, 3),
    banner: typeof p.banner === "string" && /^[a-z0-9-]{1,30}$/.test(p.banner) ? p.banner : null,
    avatarBg: typeof p.avatarBg === "string" && /^#[0-9a-f]{6}$/i.test(p.avatarBg) ? p.avatarBg.toLowerCase() : null,
    discordLinked: p.discordLinked === true
  };
  const st = obj(src.stats);
  s.stats = {
    boostersOpened: clampInt(st.boostersOpened, 0, 10000000, 0),
    coinsSpent: clampInt(st.coinsSpent, 0, 1000000000, 0),
    battlesWon: clampInt(st.battlesWon, 0, 10000000, 0),
    masterWins: clampInt(st.masterWins, 0, 10000000, 0),
    starsCaught: clampInt(st.starsCaught, 0, 10000000, 0),
    bestStarMs: clampInt(st.bestStarMs, 0, 100000, 0),
    upgrades: clampInt(st.upgrades, 0, 10000000, 0)
  };

  applyResets(s);
  return s;
}

// ============================================================
// Enregistrement
// ============================================================
// Version enregistrable (le dernier tirage est réduit à ses numéros, sans les Méga)
export function toPersistable(s) {
  return {
    ...s,
    adminUnlocked: false,
    lastPack: (s.lastPack || []).filter(c => !c.mega).map(c => ({ id: c.dex.id, shiny: !!c.shiny, isNew: !!c.isNew }))
  };
}

// Ce qui part dans la sauvegarde en ligne (sans les infos propres à l'appareil)
export function exportSnapshot(s = state) {
  const snap = toPersistable(s);
  delete snap.activeAccount;
  delete snap.adminUnlocked;
  delete snap.testProfile;
  return snap;
}

function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) {}
  if (!raw) return createDefaultState();
  try {
    return sanitizeState(JSON.parse(raw));
  } catch (e) {
    // Sauvegarde illisible : mise de côté avant de repartir sur une base saine
    try { localStorage.setItem(STORAGE_KEY + "_corrupt_backup", raw); } catch (err) {}
    return createDefaultState();
  }
}

export let state = loadState();

// ---- Abonnements ----
// Sujets : coins, boosters, collection, goals, profile, account, minigames, teams, shop, social
const subscribers = new Set();
let pending = null;
let saveTimer = 0;
const afterSaveHooks = new Set();

// watch(["coins", "boosters"], fn) : fn est rappelée (une fois par image au plus) quand un de ces sujets change.
// Renvoie la fonction pour se désabonner.
export function watch(topics, fn) {
  const sub = { topics: new Set(topics), fn };
  subscribers.add(sub);
  return () => subscribers.delete(sub);
}

function flushNotify() {
  const changed = pending;
  pending = null;
  const all = changed.has("all");
  for (const sub of [...subscribers]) {
    if (!subscribers.has(sub)) continue;
    let hit = all || sub.topics.has("all");
    if (!hit) for (const t of changed) if (sub.topics.has(t)) { hit = true; break; }
    if (hit) {
      try { sub.fn(changed); } catch (e) { console.error(e); }
    }
  }
}

// Prévient les écrans sans enregistrer (ex. : état du réseau)
export function notify(...topics) {
  if (!pending) {
    pending = new Set();
    queueMicrotask(flushNotify);
  }
  for (const t of topics) pending.add(t);
}

export function persistNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersistable(state))); } catch (e) {}
}

// L'état a changé : écrans prévenus tout de suite, appareil enregistré juste après
// (plusieurs changements à la suite = une seule écriture).
export function commit(...topics) {
  notify(...(topics.length ? topics : ["all"]));
  if (!saveTimer) {
    saveTimer = setTimeout(() => {
      persistNow();
      for (const hook of afterSaveHooks) { try { hook(); } catch (e) {} }
    }, 250);
  }
}

// Appelée après chaque enregistrement (sert à la sauvegarde en ligne)
export function onSaved(hook) { afterSaveHooks.add(hook); }

// Remplace tout l'état (connexion, déconnexion, profil de test…)
export function replaceState(next) {
  // L'accès admin vient du serveur, pas de la sauvegarde : on le garde si le compte ne change pas
  const admin = state.adminUnlocked && next && next.activeAccount === state.activeAccount;
  state = sanitizeState(next);
  if (admin) state.adminUnlocked = true;
  persistNow();
  notify("all");
  return state;
}

// La page se ferme ou passe en arrière-plan : on écrit sans attendre
addEventListener("pagehide", () => { if (saveTimer) persistNow(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && saveTimer) persistNow(); });

// ---- Petites lectures utiles partout ----
export const totalBoosters = (s = state) => Math.max(0, Number(s.boosters) || 0) + Math.max(0, Number(s.hourlyFree) || 0);
export const ownedCount = key => state.collection[key] || state.megas[key] || 0;

// Ajoute à target les cartes de source en gardant le plus grand nombre d'exemplaires
export function mergeCollections(target, source) {
  let added = 0;
  for (const [k, v] of Object.entries(obj(source))) {
    if (!isValidCardKey(k)) continue;
    const n = clampInt(v, 0, 9999, 0);
    if (n > (Number(target[k]) || 0)) { target[k] = n; added += 1; }
  }
  return added;
}
