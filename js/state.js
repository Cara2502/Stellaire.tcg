// ============================================================
// Stellaire TCG — Sauvegarde du joueur
// L'état du joueur (« state »), ses valeurs par défaut, les remises à
// zéro (heure / jour / semaine), le nettoyage des sauvegardes et
// l'enregistrement sur l'appareil.
// ============================================================

// ---------- Limites et définitions ----------
const MAX_TEAMS = 3;
const TEAM_SIZE = 6;
const MAX_BATTLES_PER_DAY = 6; // combats d'Arène par jour : 1 essai par dresseur (6 dresseurs)

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RE = /^\d{4}-\d{2}-\d{2}-\d{2}$/;
const WEEK_RE = /^\d{4}-W\d{2}$/;

// Missions du jour (remises à zéro chaque jour)
const DAILY_MISSION_DEFS = [
  { id: "m-1", label: "Ouvrir 1 booster", target: 1, rewardCoins: 30 },
  { id: "m-2", label: "Découvrir 5 nouvelles cartes", target: 5, rewardCoins: 50 },
  { id: "m-3", label: "Jouer à un mini-jeu", target: 1, rewardCoins: 30 },
  { id: "m-4", label: "Ouvrir 3 boosters", target: 3, rewardCoins: 60 },
  { id: "m-7", label: "Jouer 3 fois aux mini-jeux", target: 3, rewardCoins: 50 },
  { id: "m-9", label: "Faire un combat dans l'Arène", target: 1, rewardCoins: 40 }
];

// Quêtes de la semaine (remises à zéro chaque lundi)
const QUEST_DEFS = [
  { id: "w-1", label: "Gagner 3 combats dans l'Arène", target: 3, rewardCoins: 100, rewardBoosters: 1 },
  { id: "w-2", label: "Ouvrir 20 boosters", target: 20, rewardCoins: 180 },
  { id: "w-3", label: "Attraper 5 étoiles filantes", target: 5, rewardBoosters: 1 },
  { id: "w-4", label: "Découvrir 15 nouvelles cartes", target: 15, rewardCoins: 150 },
  { id: "w-5", label: "Battre le Maître Stellaire", target: 1, rewardShinyPack: 1 }
];

function createGoalList(defs) {
  return defs.map(d => Object.assign({ rewardCoins: 0, rewardBoosters: 0 }, d, { progress: 0, claimed: false }));
}

// ---------- État par défaut d'un nouveau joueur ----------
function createDefaultState() {
  const today = getTodayKey();
  const week = getWeekKey();
  return {
    // Boosters et pièces
    boosters: 0,                        // boosters « bonus » (achetés / gagnés) : ne disparaissent jamais
    hourlyFree: HOURLY_BOOSTER_REFILL,  // boosters gratuits : +2 toutes les 2 heures, jusqu'à 6
    boosterHour: getCurrentHourKey(),
    coins: 150,
    essences: { grise: 0, verte: 0, bleue: 0, violette: 0, doree: 0 }, // doublons recyclés (stats.js)
    resetAt: 0,                         // date de la dernière remise à zéro par l'équipe
    packs: {},                          // boosters spéciaux : { "type:Feu": 2, "region:1": 1, "shiny": 1 }
    shinyPackDay: null,                 // jour du dernier Booster Shiny acheté (1 tous les 2 jours)
    legendPackDay: null,                // jour du dernier Booster Légendaire acheté (1 tous les 2 jours)
    shopCards: null,                    // cartes du jour de la boutique : { day, keys: ["25_N"…] ×5, bought: [false…] ×5, seen: dévoilées }

    // Cartes
    collection: {},                     // { "25_N": 2, "25_S": 1 } = numéro + Normal/Shiny → nombre d'exemplaires
    cardLevels: {},                     // { "25_N": 3 } = niveau des cartes améliorées (1 par défaut)
    megas: {},                          // cartes Méga : { "M02": 1 } → nombre d'exemplaires
    lastPack: [],
    dropLog: [],                        // derniers tirages { k: "25_N", t: horodatage, s: booster } (80 max)
    openLog: [],                        // dernières ouvertures { t, s: booster, p: nb de boosters, c: ["25_N", "150_S!" (! = nouvelle)] } (40 max)
    binderPage: 0,

    // Compte
    activeAccount: null,
    adminUnlocked: false,               // jamais enregistré, confirmé par Supabase à chaque visite
    testProfile: false,                 // profil de test (site de démo uniquement)

    // Missions et quêtes
    missionDay: today,
    missions: createGoalList(DAILY_MISSION_DEFS),
    weekKey: week,
    quests: createGoalList(QUEST_DEFS),
    achievementsClaimed: [],

    // Mini-jeux (limites du jour)
    minigameDay: today,
    starTriesUsed: 0,
    seqTriesUsed: 0,
    rainTriesUsed: 0,
    quizTriesUsed: 0,
    chestOpenedIndex: -1,               // -1 = pas encore de coffre ouvert aujourd'hui
    chestRewards: null,
    mgMedals: { star: 0, rain: 0, seq: 0, quiz: 0 }, // meilleure médaille du jour (0 = aucune, 1 Bronze, 2 Argent, 3 Or)
    mgCoinsToday: 0,                    // pièces gagnées aux mini-jeux aujourd'hui
    mgBoostersToday: 0,                 // boosters gagnés aux mini-jeux aujourd'hui
    mgBest: { rain: 0, seq: 0, quiz: 0 }, // records de tous les temps

    // Équipes et Arène
    teams: [
      { name: "Équipe 1", members: [] },
      { name: "Équipe 2", members: [] },
      { name: "Équipe 3", members: [] }
    ],
    activeTeam: 0,
    battleDay: today,
    battlesUsed: 0,
    battlesDone: [],                    // dresseurs déjà affrontés aujourd'hui (1 essai chacun)
    tower: { day: today, tries: 0, best: 0, run: null }, // La Tour : montée en cours, record (js/tower.js)
    expeditions: [],                    // { place, dur (h), keys: [3 cartes], start, power } (js/expeditions.js)

    // Étoile filante (classement de la semaine)
    starWeek: { week, ms: 0 },
    mgWeek: { week, score: 0 },             // Pluie de météores / Constellation, pendant leur semaine
    starRewardsClaimed: [],
    parrainRecus: [],                        // site de test : récompenses de parrainage déjà prises (« moi » ou pseudo du filleul)

    // Profil et statistiques
    profile: { avatar: null, title: null, bio: "", favorites: [], banner: null, avatarBg: null, discordLinked: false },
    stats: { boostersOpened: 0, coinsSpent: 0, battlesWon: 0, masterWins: 0, starsCaught: 0, bestStarMs: 0 }
  };
}

// ---------- Remises à zéro ----------
// Boosters gratuits : +2 à chaque créneau de 2 heures, gardés jusqu'à 6 (FREE_BOOSTER_CAP).
// Comparaison de texte AAAA-MM-JJ-HH : si l'horloge de l'appareil recule, rien n'est redonné.
function hourKeyTime(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})$/.exec(key || "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4]).getTime() : NaN;
}
function ensureHourlyBoosterReset(s) {
  const currentHour = getCurrentHourKey();
  if (typeof s.boosterHour !== "string" || s.boosterHour < currentHour) {
    // Nombre de créneaux passés depuis la dernière fois (au moins 1 ; heure d'été comprise)
    const gap = Math.round((hourKeyTime(currentHour) - hourKeyTime(s.boosterHour)) / (BOOSTER_REFILL_HOURS * 3600000));
    const slots = Number.isFinite(gap) && gap >= 1 ? gap : FREE_BOOSTER_CAP;
    s.boosterHour = currentHour;
    s.hourlyFree = Math.min(FREE_BOOSTER_CAP, (Number(s.hourlyFree) || 0) + slots * HOURLY_BOOSTER_REFILL);
    return true;
  }
  return false;
}

function ensureDailyMinigameReset(s) {
  const today = getTodayKey();
  if (s.minigameDay !== today) {
    s.minigameDay = today;
    s.starTriesUsed = 0;
    s.seqTriesUsed = 0;
    s.rainTriesUsed = 0;
    s.quizTriesUsed = 0;
    s.chestOpenedIndex = -1;
    s.chestRewards = null;
    s.mgMedals = { star: 0, rain: 0, seq: 0, quiz: 0 };
    s.mgCoinsToday = 0;
    s.mgBoostersToday = 0;
  }
}

function ensureDailyMissionReset(s) {
  const today = getTodayKey();
  if (s.missionDay !== today) {
    s.missionDay = today;
    s.missions = createGoalList(DAILY_MISSION_DEFS);
  }
}

function ensureDailyBattleReset(s) {
  const today = getTodayKey();
  if (s.battleDay !== today) {
    s.battleDay = today;
    s.battlesUsed = 0;
    s.battlesDone = [];
  }
}

function ensureWeeklyReset(s) {
  const week = getWeekKey();
  if (s.weekKey !== week) {
    s.weekKey = week;
    s.quests = createGoalList(QUEST_DEFS);
  }
  if (!s.starWeek || s.starWeek.week !== week) {
    s.starWeek = { week, ms: 0 };
  }
  if (!s.mgWeek || s.mgWeek.week !== week) {
    s.mgWeek = { week, score: 0 };
  }
}

// Toutes les remises à zéro d'un coup (au chargement, au retour sur la page…)
function ensureAllResets(s) {
  const hourChanged = ensureHourlyBoosterReset(s);
  ensureDailyMinigameReset(s);
  ensureDailyMissionReset(s);
  ensureDailyBattleReset(s);
  if (s.tower && s.tower.day !== getTodayKey()) { s.tower.day = getTodayKey(); s.tower.tries = 0; }
  ensureWeeklyReset(s);
  return hourChanged;
}

// ---------- Petites aides ----------
function totalBoosters(s = state) {
  return Math.max(0, Number(s.boosters) || 0) + Math.max(0, Number(s.hourlyFree) || 0);
}

// Ajoute à targetCol les cartes de sourceCol (en gardant le plus grand nombre d'exemplaires)
function mergeCollectionMaps(targetCol, sourceCol) {
  if (!sourceCol || typeof sourceCol !== "object") return 0;
  let added = 0;
  for (const [k, val] of Object.entries(sourceCol)) {
    if (!isValidCardKey(k)) continue;
    const num = clampInt(val, 0, 9999, 0);
    if (num > (Number(targetCol[k]) || 0)) {
      targetCol[k] = num;
      added += 1;
    }
  }
  return added;
}

// "shiny", "type:<Type>" ou "region:<1-9>"
function isValidPackId(id) {
  if (id === "shiny" || id === "legend") return true;
  const m = /^(type|region):(.+)$/.exec(String(id));
  if (!m) return false;
  if (m[1] === "type") return TYPES_FR.indexOf(m[2]) !== -1;
  return /^[1-9]$/.test(m[2]);
}

// ---------- Nettoyage d'une sauvegarde ----------
// Toute sauvegarde (appareil, compte en ligne) passe par sanitizeState : seules les
// valeurs connues et valides sont gardées, les autres reprennent leur valeur par défaut.
const validDay = (v, fallback) => (typeof v === "string" && DAY_RE.test(v) ? v : fallback);
const validWeek = (v, fallback) => (typeof v === "string" && WEEK_RE.test(v) ? v : fallback);

function sanitizeCollection(col) {
  const out = {};
  if (col && typeof col === "object") {
    for (const [k, v] of Object.entries(col)) {
      const n = clampInt(v, 0, 9999, 0);
      if (isValidCardKey(k) && n > 0) out[k] = n;
    }
  }
  return out;
}

function sanitizeMegas(col) {
  const out = {};
  if (col && typeof col === "object") {
    for (const [k, v] of Object.entries(col)) {
      const n = clampInt(v, 0, 9999, 0);
      if (isValidMegaKey(k) && n > 0) out[k] = n;
    }
  }
  return out;
}

function sanitizeCardKeyList(list, max) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const k of list) {
    if (out.length >= max) break;
    if (typeof k === "string" && isValidCardKey(k) && out.indexOf(k) === -1) out.push(k);
  }
  return out;
}

// Seuls la progression et « récupéré » sont repris : libellés et récompenses restent ceux du jeu
function mergeGoals(defs, saved) {
  const byId = new Map();
  if (Array.isArray(saved)) {
    for (const item of saved) if (item && typeof item.id === "string") byId.set(item.id, item);
  }
  return createGoalList(defs).map(goal => {
    const old = byId.get(goal.id);
    if (!old) return goal;
    return Object.assign(goal, { progress: clampInt(old.progress, 0, goal.target, 0), claimed: old.claimed === true });
  });
}

function sanitizeChestRewards(rewards) {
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

function sanitizeLastPack(pack) {
  if (!Array.isArray(pack)) return [];
  return pack.slice(0, 60).map(raw => { // jusqu'à 10 boosters ouverts d'un coup
    const id = clampInt(raw && raw.id, 0, TOTAL_DEX, 0);
    if (id < 1) return null;
    const dex = DEX[id - 1];
    const shiny = !!raw.shiny;
    return { dex, shiny, rarity: shiny ? getShinyRarity(dex) : dex.normalRarity, isNew: !!raw.isNew };
  }).filter(Boolean);
}

function sanitizePacks(packs) {
  const out = {};
  if (!packs || typeof packs !== "object") return out;
  for (const [id, n] of Object.entries(packs)) {
    const count = clampInt(n, 0, 9999, 0);
    if (isValidPackId(id) && count > 0) out[id] = count;
  }
  return out;
}

// Cartes du jour de la boutique : 5 numéros de cartes existants + ce qui a été acheté
function sanitizeShopCards(sc) {
  if (!sc || typeof sc !== "object" || !Array.isArray(sc.keys) || sc.keys.length !== 5) return null;
  const day = validDay(sc.day, null);
  if (!day) return null;
  const keys = sc.keys.map(k => {
    const m = CARD_KEY_RE.exec(String(k));
    return m && DEX[Number(m[1]) - 1] ? String(k) : null;
  });
  if (keys.includes(null)) return null;
  const bought = keys.map((_, i) => Array.isArray(sc.bought) && sc.bought[i] === true);
  const seen = keys.map((_, i) => Array.isArray(sc.seen) && sc.seen[i] === true);
  return { day, keys, bought, seen };
}

function sanitizeTeams(teams) {
  const out = [];
  for (let i = 0; i < MAX_TEAMS; i++) {
    const t = Array.isArray(teams) ? teams[i] : null;
    const name = t && typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 20) : `Équipe ${i + 1}`;
    out.push({ name, members: sanitizeCardKeyList(t && t.members, TEAM_SIZE) });
  }
  return out;
}

// La Tour : la montée en cours garde ses 3 Pokémon, leur vie, ses bonus et sa cagnotte
const TOWER_BONUS_RE = /^(heal|shield|speed|coins|power|type:[A-Za-zÀ-ÿ]{2,12})$/;
function sanitizeTower(t, today) {
  const src = t && typeof t === "object" ? t : {};
  const out = { day: validDay(src.day, today), tries: clampInt(src.tries, 0, 5, 0), best: clampInt(src.best, 0, 10, 0), run: null };
  const r = src.run && typeof src.run === "object" ? src.run : null;
  const keys = r ? sanitizeCardKeyList(r.keys, 3) : [];
  if (r && keys.length) {
    const bonusList = (list, max) => (Array.isArray(list) ? list.filter(b => typeof b === "string" && TOWER_BONUS_RE.test(b)).slice(0, max) : []);
    const choices = bonusList(r.choices, 3);
    out.run = {
      floor: clampInt(r.floor, 1, 10, 1),
      keys,
      hp: Array.isArray(r.hp) ? keys.map((_, i) => clampInt(r.hp[i], 0, 100000, 0)) : null,
      bonuses: bonusList(r.bonuses, 12),
      pot: clampInt(r.pot, 0, 100000, 0),
      double: clampInt(r.double, 0, 30, 0),
      choices: choices.length ? choices : null,
      boosters: clampInt(r.boosters, 0, 10, 0),
      legend: clampInt(r.legend, 0, 10, 0)
    };
  }
  return out;
}

// Expéditions en cours (3 au plus, une par lieu)
function sanitizeExpeditions(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const e of list) {
    if (!e || typeof e !== "object" || !/^(foret|grotte|volcan|pic|ruines)$/.test(e.place)) continue;
    if (out.some(x => x.place === e.place) || ![1, 4, 8].includes(e.dur)) continue;
    const keys = sanitizeCardKeyList(e.keys, 3);
    const start = Number(e.start);
    if (!keys.length || !Number.isFinite(start) || start <= 0 || start > Date.now() + 600000) continue;
    out.push({ place: e.place, dur: e.dur, keys, start: Math.round(start), power: clampInt(e.power, 0, 100000, 0) });
    if (out.length >= 3) break;
  }
  return out;
}

function sanitizeProfile(profile) {
  const p = profile && typeof profile === "object" ? profile : {};
  return {
    avatar: typeof p.avatar === "string" && isValidCardKey(p.avatar) ? p.avatar : null,
    title: typeof p.title === "string" ? p.title.slice(0, 40) : null,
    bio: typeof p.bio === "string" ? p.bio.slice(0, 120) : "",
    favorites: sanitizeCardKeyList(p.favorites, 3),
    banner: typeof p.banner === "string" && /^[a-z0-9-]{1,30}$/.test(p.banner) ? p.banner : null,
    avatarBg: typeof p.avatarBg === "string" && /^#[0-9a-f]{6}$/i.test(p.avatarBg) ? p.avatarBg.toLowerCase() : null,
    discordLinked: p.discordLinked === true
  };
}

function sanitizeStats(stats) {
  const s = stats && typeof stats === "object" ? stats : {};
  return {
    boostersOpened: clampInt(s.boostersOpened, 0, 10000000, 0),
    coinsSpent: clampInt(s.coinsSpent, 0, 1000000000, 0),
    battlesWon: clampInt(s.battlesWon, 0, 10000000, 0),
    masterWins: clampInt(s.masterWins, 0, 10000000, 0),
    starsCaught: clampInt(s.starsCaught, 0, 10000000, 0),
    bestStarMs: clampInt(s.bestStarMs, 0, 100000, 0),
    upgrades: clampInt(s.upgrades, 0, 10000000, 0)
  };
}

function sanitizeState(source) {
  const src = source && typeof source === "object" ? source : {};
  const d = createDefaultState();
  const s = createDefaultState();

  s.boosters = clampInt(src.boosters, 0, 100000, d.boosters);
  s.hourlyFree = clampInt(src.hourlyFree, 0, FREE_BOOSTER_CAP, d.hourlyFree);
  s.boosterHour = typeof src.boosterHour === "string" && HOUR_RE.test(src.boosterHour) ? src.boosterHour : d.boosterHour;
  s.coins = clampInt(src.coins, 0, 10000000, d.coins);
  const ess = src.essences && typeof src.essences === "object" ? src.essences : {};
  for (const id of Object.keys(d.essences)) s.essences[id] = clampInt(ess[id], 0, 10000000, 0);
  s.packs = sanitizePacks(src.packs);
  s.shinyPackDay = validDay(src.shinyPackDay, null);
  s.legendPackDay = validDay(src.legendPackDay, null);
  s.shopCards = sanitizeShopCards(src.shopCards);

  s.collection = sanitizeCollection(src.collection);
  s.cardLevels = {};
  if (src.cardLevels && typeof src.cardLevels === "object") {
    for (const [k, v] of Object.entries(src.cardLevels)) {
      const lvl = clampInt(v, 1, MAX_CARD_LEVEL, 1);
      if (isValidCardKey(k) && lvl > 1 && s.collection[k] > 0) s.cardLevels[k] = lvl;
    }
  }
  s.megas = sanitizeMegas(src.megas);
  s.lastPack = sanitizeLastPack(src.lastPack);
  s.dropLog = Array.isArray(src.dropLog)
    ? src.dropLog.filter(d => d && (isValidCardKey(d.k) || isValidMegaKey(d.k)) && Number.isFinite(Number(d.t)))
        .map(d => ({ k: d.k, t: Math.floor(Number(d.t)), s: typeof d.s === "string" ? d.s.slice(0, 30) : "" }))
        .slice(-80)
    : [];
  s.openLog = Array.isArray(src.openLog)
    ? src.openLog.filter(o => o && Number.isFinite(Number(o.t)) && Array.isArray(o.c))
        .map(o => ({
          t: Math.floor(Number(o.t)),
          s: typeof o.s === "string" ? o.s.slice(0, 30) : "",
          p: clampInt(o.p, 1, 100, 1),
          c: o.c.filter(k => typeof k === "string" && (isValidCardKey(k.replace(/!$/, "")) || isValidMegaKey(k.replace(/!$/, "")))).slice(0, 120)
        }))
        .slice(-40)
    : [];
  s.binderPage = clampInt(src.binderPage, 0, 10000, 0);
  s.resetAt = Number.isFinite(Number(src.resetAt)) && Number(src.resetAt) > 0 ? Math.floor(Number(src.resetAt)) : 0;

  s.activeAccount = typeof src.activeAccount === "string" && src.activeAccount.trim() ? src.activeAccount.trim().slice(0, 24) : null;
  s.testProfile = src.testProfile === true;

  // Sans date (ancienne sauvegarde) : les missions repartent de zéro
  s.missionDay = validDay(src.missionDay, null);
  s.missions = mergeGoals(DAILY_MISSION_DEFS, src.missions);
  s.weekKey = validWeek(src.weekKey, d.weekKey);
  s.quests = mergeGoals(QUEST_DEFS, src.quests);
  s.achievementsClaimed = Array.isArray(src.achievementsClaimed)
    ? src.achievementsClaimed.filter(id => typeof id === "string" && /^a-[a-z0-9-]{1,30}$/.test(id)).slice(0, 200)
    : [];

  s.minigameDay = validDay(src.minigameDay, d.minigameDay);
  s.starTriesUsed = clampInt(src.starTriesUsed, 0, MAX_STAR_TRIES_PER_DAY, 0);
  s.seqTriesUsed = clampInt(src.seqTriesUsed, 0, MAX_STAR_TRIES_PER_DAY, 0);
  s.rainTriesUsed = clampInt(src.rainTriesUsed, 0, MAX_STAR_TRIES_PER_DAY, 0);
  s.chestOpenedIndex = clampInt(src.chestOpenedIndex, -1, 2, -1);
  s.quizTriesUsed = clampInt(src.quizTriesUsed, 0, MAX_STAR_TRIES_PER_DAY, 0);
  s.chestRewards = sanitizeChestRewards(src.chestRewards);
  const medals = src.mgMedals && typeof src.mgMedals === "object" ? src.mgMedals : {};
  s.mgMedals = { star: clampInt(medals.star, 0, 3, 0), rain: clampInt(medals.rain, 0, 3, 0), seq: clampInt(medals.seq, 0, 3, 0), quiz: clampInt(medals.quiz, 0, 3, 0) };
  s.mgCoinsToday = clampInt(src.mgCoinsToday, 0, 100000, 0);
  s.mgBoostersToday = clampInt(src.mgBoostersToday, 0, 100, 0);
  const best = src.mgBest && typeof src.mgBest === "object" ? src.mgBest : {};
  s.mgBest = { rain: clampInt(best.rain, 0, 100000, 0), seq: clampInt(best.seq, 0, 1000, 0), quiz: clampInt(best.quiz, 0, 100, 0) };

  s.teams = sanitizeTeams(src.teams);
  s.activeTeam = clampInt(src.activeTeam, 0, MAX_TEAMS - 1, 0);
  s.battleDay = validDay(src.battleDay, d.battleDay);
  s.battlesUsed = clampInt(src.battlesUsed, 0, MAX_BATTLES_PER_DAY, 0);
  s.battlesDone = Array.isArray(src.battlesDone)
    ? [...new Set(src.battlesDone.filter(id => typeof id === "string" && /^[a-z]{1,20}$/.test(id)))].slice(0, MAX_BATTLES_PER_DAY)
    : [];

  s.tower = sanitizeTower(src.tower, d.tower.day);
  s.expeditions = sanitizeExpeditions(src.expeditions);

  const sw = src.starWeek && typeof src.starWeek === "object" ? src.starWeek : {};
  s.starWeek = { week: validWeek(sw.week, d.starWeek.week), ms: clampInt(sw.ms, 0, 100000, 0) };
  const mw = src.mgWeek && typeof src.mgWeek === "object" ? src.mgWeek : {};
  s.mgWeek = { week: validWeek(mw.week, d.mgWeek.week), score: clampInt(mw.score, 0, 100000, 0) };
  s.starRewardsClaimed = Array.isArray(src.starRewardsClaimed)
    ? src.starRewardsClaimed.filter(w => typeof w === "string" && WEEK_RE.test(w)).slice(-12)
    : [];

  s.parrainRecus = Array.isArray(src.parrainRecus)
    ? src.parrainRecus.filter(w => typeof w === "string" && w.length <= 24).slice(-40)
    : [];

  s.profile = sanitizeProfile(src.profile);
  s.stats = sanitizeStats(src.stats);

  ensureAllResets(s);
  return s;
}

// ---------- Enregistrement ----------
// Version enregistrable de l'état (les cartes du dernier tirage sont réduites à leur numéro)
function toPersistable(s) {
  return Object.assign({}, s, {
    adminUnlocked: false,
    lastPack: (s.lastPack || []).filter(c => !c.mega).map(c => ({ id: c.dex.id, shiny: !!c.shiny, isNew: !!c.isNew }))
  });
}

// Ce qui part dans la sauvegarde en ligne du compte (sans les infos propres à l'appareil)
function exportPlayerSnapshot() {
  const snap = toPersistable(state);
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
    // Sauvegarde illisible : on la met de côté avant de repartir sur une base saine
    try { localStorage.setItem(STORAGE_KEY + "_corrupt_backup", raw); } catch (err) {}
    return createDefaultState();
  }
}

let accountSyncTimer = null;

// Écriture sur l'appareil tout de suite ; compte en ligne un peu après (évite les saccades sur iPhone)
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersistable(state)));
  } catch (e) {}
  clearTimeout(accountSyncTimer);
  accountSyncTimer = setTimeout(() => { try { syncActiveAccountSave(); } catch (e) {} }, 2500);
}

// Chargé en dernier : toutes les fonctions et constantes ci-dessus doivent exister.
let state = loadState();
