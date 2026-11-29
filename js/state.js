// ============================================================
// Stellaire TCG — Sauvegarde
// État du joueur, chargement / nettoyage / enregistrement de la sauvegarde.
// ============================================================

function createDefaultState() {
  const today = getTodayKey();
  return {
    boosters: 0,                         // boosters "bonus" (achetés / gagnés) : ne s'effacent jamais
    hourlyFree: HOURLY_BOOSTER_REFILL,   // 2 boosters gratuits, remis à 2 à CHAQUE heure pile
    boosterHour: getCurrentHourKey(),
    coins: 250,
    collection: {},
    binderPage: 0,
    lastPack: [],
    activeAccount: null,
    missions: [
      { id: "m-1", label: "Ouvrir 1 booster", progress: 0, target: 1, rewardCoins: 80, rewardBoosters: 0, claimed: false },
      { id: "m-2", label: "Découvrir 10 cartes", progress: 0, target: 10, rewardCoins: 120, rewardBoosters: 0, claimed: false },
      { id: "m-3", label: "Jouer à un mini-jeu", progress: 0, target: 1, rewardCoins: 75, rewardBoosters: 0, claimed: false },
      { id: "m-4", label: "Ouvrir 3 boosters au total", progress: 0, target: 3, rewardCoins: 180, rewardBoosters: 1, claimed: false },
      { id: "m-5", label: "Découvrir 30 cartes au total", progress: 0, target: 30, rewardCoins: 240, rewardBoosters: 0, claimed: false },
      { id: "m-7", label: "Jouer 3 fois aux mini-jeux", progress: 0, target: 3, rewardCoins: 150, rewardBoosters: 0, claimed: false },
      { id: "m-8", label: "Découvrir 1 carte Shiny", progress: 0, target: 1, rewardCoins: 300, rewardBoosters: 1, claimed: false }
    ],
    adminUnlocked: false,
    minigameDay: today,
    starTriesUsed: 0,
    seqTriesUsed: 0,
    rainTriesUsed: 0,
    chestOpenedIndex: -1, // -1 = none chosen yet today; 0, 1, or 2 = chosen chest
    chestRewards: null,

    // ---- Nouveautés 2.0 ----
    packs: {},                 // boosters spéciaux en stock : { "type:Feu": 2, "region:1": 1, "shiny": 1 }
    shinyPackWeek: null,       // semaine du dernier Booster Shiny acheté (1 par semaine)
    teams: [                   // 3 équipes de 6 Pokémon maximum (clés de cartes "25_N")
      { name: "Équipe 1", members: [] },
      { name: "Équipe 2", members: [] },
      { name: "Équipe 3", members: [] }
    ],
    activeTeam: 0,
    battleDay: today,          // combats de l'Arène : limités par jour
    battlesUsed: 0,
    weekKey: getWeekKey(),     // quêtes de la semaine (remises à zéro le lundi)
    quests: createDefaultQuests(),
    stats: {                   // compteurs utilisés par les succès
      boostersOpened: 0,
      coinsSpent: 0,
      battlesWon: 0,
      masterWins: 0,
      starsCaught: 0,
      bestStarMs: 0
    },
    achievementsClaimed: [],   // succès dont la récompense a été récupérée
    profile: { avatar: null, title: null, bio: "", favorites: [], discordLinked: false },
    starWeek: { week: getWeekKey(), ms: 0 },  // meilleur temps Étoile Filante de la semaine
    starRewardsClaimed: [],    // semaines où la récompense du 1er a été récupérée
    testProfile: false         // profil de test (site de démo uniquement)
  };
}

const MAX_TEAMS = 3;
const TEAM_SIZE = 6;
const MAX_BATTLES_PER_DAY = 1; // 1 combat d'Arène par jour

// Quêtes de la semaine (remises à zéro chaque lundi)
const QUEST_DEFS = [
  { id: "w-1", label: "Gagner 3 combats dans l'Arène", target: 3, rewardCoins: 150, rewardBoosters: 1 },
  { id: "w-2", label: "Ouvrir 20 boosters", target: 20, rewardCoins: 300, rewardBoosters: 0 },
  { id: "w-3", label: "Attraper 5 étoiles filantes", target: 5, rewardCoins: 0, rewardBoosters: 1 },
  { id: "w-4", label: "Découvrir 15 nouvelles cartes", target: 15, rewardCoins: 250, rewardBoosters: 0 },
  { id: "w-5", label: "Battre le Maître Stellaire", target: 1, rewardCoins: 0, rewardBoosters: 0, rewardShinyPack: 1 }
];

function createDefaultQuests() {
  return QUEST_DEFS.map(q => Object.assign({}, q, { progress: 0, claimed: false }));
}

function mergeQuests(saved) {
  const map = new Map();
  if (Array.isArray(saved)) {
    for (const item of saved) if (item && typeof item.id === "string") map.set(item.id, item);
  }
  return createDefaultQuests().map(q => {
    const old = map.get(q.id);
    if (!old) return q;
    return Object.assign(q, { progress: clampInt(old.progress, 0, q.target, 0), claimed: old.claimed === true });
  });
}

// Nouvelle semaine : les quêtes repartent de zéro
function ensureWeeklyReset(targetState) {
  const week = getWeekKey();
  if (targetState.weekKey !== week) {
    targetState.weekKey = week;
    targetState.quests = createDefaultQuests();
  }
  if (!targetState.starWeek || targetState.starWeek.week !== week) {
    targetState.starWeek = { week, ms: 0 };
  }
}

function ensureDailyBattleReset(targetState) {
  const today = getTodayKey();
  if (targetState.battleDay !== today) {
    targetState.battleDay = today;
    targetState.battlesUsed = 0;
  }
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

function sanitizeTeams(teams) {
  const out = [];
  for (let i = 0; i < MAX_TEAMS; i++) {
    const t = Array.isArray(teams) ? teams[i] : null;
    const name = t && typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 20) : `Équipe ${i + 1}`;
    out.push({ name, members: sanitizeCardKeyList(t && t.members, TEAM_SIZE) });
  }
  return out;
}

function sanitizePacks(packs) {
  const out = {};
  if (!packs || typeof packs !== "object") return out;
  for (const [id, n] of Object.entries(packs)) {
    if (!isValidPackId(id)) continue;
    const count = clampInt(n, 0, 9999, 0);
    if (count > 0) out[id] = count;
  }
  return out;
}

// "shiny", "type:<Type>" ou "region:<1-9>"
function isValidPackId(id) {
  if (id === "shiny") return true;
  const m = /^(type|region):(.+)$/.exec(String(id));
  if (!m) return false;
  if (m[1] === "type") return TYPES_FR.indexOf(m[2]) !== -1;
  return /^[1-9]$/.test(m[2]);
}

function sanitizeStats(stats) {
  const s = stats && typeof stats === "object" ? stats : {};
  return {
    boostersOpened: clampInt(s.boostersOpened, 0, 10000000, 0),
    coinsSpent: clampInt(s.coinsSpent, 0, 1000000000, 0),
    battlesWon: clampInt(s.battlesWon, 0, 10000000, 0),
    masterWins: clampInt(s.masterWins, 0, 10000000, 0),
    starsCaught: clampInt(s.starsCaught, 0, 10000000, 0),
    bestStarMs: clampInt(s.bestStarMs, 0, 100000, 0)
  };
}

function sanitizeProfile(profile) {
  const p = profile && typeof profile === "object" ? profile : {};
  return {
    avatar: typeof p.avatar === "string" && isValidCardKey(p.avatar) ? p.avatar : null,
    title: typeof p.title === "string" ? p.title.slice(0, 40) : null,
    bio: typeof p.bio === "string" ? p.bio.slice(0, 120) : "",
    favorites: sanitizeCardKeyList(p.favorites, 3),
    discordLinked: p.discordLinked === true   // compte Discord lié (pour la récupération)
  };
}

function sanitizeWeekList(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(w => typeof w === "string" && /^\d{4}-W\d{2}$/.test(w)).slice(-12);
}


function ensureDailyMinigameReset(targetState) {
  const today = getTodayKey();
  if (targetState.minigameDay !== today) {
    targetState.minigameDay = today;
    targetState.starTriesUsed = 0;
    targetState.seqTriesUsed = 0;
    targetState.rainTriesUsed = 0;
    targetState.chestOpenedIndex = -1;
    targetState.chestRewards = null;
  }
  if (typeof targetState.starTriesUsed !== "number") targetState.starTriesUsed = 0;
  if (typeof targetState.seqTriesUsed !== "number") targetState.seqTriesUsed = 0;
  if (typeof targetState.rainTriesUsed !== "number") targetState.rainTriesUsed = 0;
  if (typeof targetState.chestOpenedIndex !== "number") targetState.chestOpenedIndex = -1;
}

// Réinitialisation horaire : à chaque nouvelle heure (13:00, 14:00...) les boosters GRATUITS
// repassent à 2 (ils ne s'accumulent pas). Les boosters bonus (achat, coffre, missions) restent.
function ensureHourlyBoosterReset(targetState) {
  if (!targetState || typeof targetState !== "object") return false;
  const currentHour = getCurrentHourKey();
  // Comparaison de texte AAAA-MM-JJ-HH : si l'horloge de l'appareil recule, on ne redonne rien.
  if (typeof targetState.boosterHour !== "string" || targetState.boosterHour < currentHour) {
    targetState.boosterHour = currentHour;
    targetState.hourlyFree = HOURLY_BOOSTER_REFILL;
    return true;
  }
  if (typeof targetState.hourlyFree !== "number") targetState.hourlyFree = HOURLY_BOOSTER_REFILL;
  return false;
}

function totalBoosters(s) {
  const t = s || state;
  return Math.max(0, Number(t.boosters) || 0) + Math.max(0, Number(t.hourlyFree) || 0);
}


// RESCUE & SAFE MERGE FOR EXISTING CARDS IN LOCALSTORAGE
function mergeCollectionMaps(targetCol, sourceCol) {
  if (!sourceCol || typeof sourceCol !== "object") return 0;
  let restored = 0;
  for (const [k, val] of Object.entries(sourceCol)) {
    if (!isValidCardKey(k)) continue;
    const num = clampInt(val, 0, 9999, 0);
    if (num > 0) {
      const cur = Math.max(0, Number(targetCol[k]) || 0);
      if (num > cur) {
        targetCol[k] = num;
        restored += 1;
      }
    }
  }
  return restored;
}

function rescueAllLocalCards() {
  let totalRestoredKeys = 0;
  const candidates = [];

  try {
    const mainRaw = localStorage.getItem(STORAGE_KEY);
    if (mainRaw) {
      const parsedMain = JSON.parse(mainRaw);
      if (parsedMain && parsedMain.collection) {
        candidates.push(parsedMain.collection);
      }
      if (parsedMain && Array.isArray(parsedMain.lastPack)) {
        const packCol = {};
        for (const item of parsedMain.lastPack) {
          const pid = item && (item.dex ? item.dex.id : item.id);
          if (pid) {
            const k = `${pid}_${item.shiny ? "S" : "N"}`;
            if (isValidCardKey(k)) packCol[k] = Math.max(1, packCol[k] || 0);
          }
        }
        candidates.push(packCol);
      }
    }
  } catch (e) {}

  // Sécurité : on ne récupère que les cartes du compte actuellement connecté
  // (jamais celles des autres comptes enregistrés sur cet appareil).
  try {
    if (state.activeAccount) {
      const vaultRaw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
      const parsedVault = vaultRaw ? JSON.parse(vaultRaw) : null;
      const own = parsedVault && Object.prototype.hasOwnProperty.call(parsedVault, state.activeAccount.toLowerCase())
        ? parsedVault[state.activeAccount.toLowerCase()]
        : null;
      if (own && own.profile && own.profile.collection) {
        candidates.push(own.profile.collection);
      }
    }
  } catch (e) {}

  // Anciennes sauvegardes du jeu (clés "stellaire_*" uniquement), lues une par une
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key === STORAGE_KEY || key === ACCOUNTS_STORAGE_KEY) continue;
      if (key.indexOf("stellaire_tcg") !== 0) continue;
      try {
        const raw = localStorage.getItem(key);
        if (!raw || raw.length > 2000000) continue;
        const obj = JSON.parse(raw);
        if (obj && obj.collection && typeof obj.collection === "object") {
          candidates.push(obj.collection);
        }
      } catch (e) {}
    }
  } catch (e) {}

  if (!state.collection || typeof state.collection !== "object") {
    state.collection = {};
  }

  for (const col of candidates) {
    totalRestoredKeys += mergeCollectionMaps(state.collection, col);
  }

  const totalDiscovered = Object.keys(state.collection).length;
  const shinyDiscovered = Object.keys(state.collection).filter(k => k.endsWith("_S")).length;
  updateMissionProgress("m-2", totalDiscovered, true);
  updateMissionProgress("m-5", totalDiscovered, true);
  updateMissionProgress("m-8", shinyDiscovered, true);

  return totalRestoredKeys;
}

// ---- Nettoyage & validation de l'état (sauvegarde locale, comptes) ----
function pickKnown(defaults, source) {
  const out = Object.assign({}, defaults);
  if (source && typeof source === "object") {
    for (const k of Object.keys(defaults)) {
      if (Object.prototype.hasOwnProperty.call(source, k)) out[k] = source[k];
    }
  }
  return out;
}

function mergeMissions(saved) {
  const defaultMissions = createDefaultState().missions;
  const map = new Map();
  if (Array.isArray(saved)) {
    for (const item of saved) {
      if (item && typeof item.id === "string") map.set(item.id, item);
    }
  }
  return defaultMissions.map(defM => {
    const old = map.get(defM.id);
    if (!old) return defM;
    // Seuls la progression et l'état "réclamé" sont repris : libellés et récompenses restent ceux du jeu.
    return Object.assign({}, defM, {
      progress: clampInt(old.progress, 0, defM.target, 0),
      claimed: old.claimed === true
    });
  });
}

function sanitizeChestRewards(rewards) {
  if (!Array.isArray(rewards) || rewards.length !== 3) return null;
  const out = [];
  for (const it of rewards) {
    if (!it || typeof it.label !== "string") return null;
    out.push({
      type: it.type === "booster" ? "booster" : "coins",
      amount: clampInt(it.amount, 0, 1000, 0),
      label: it.label.slice(0, 40)
    });
  }
  return out;
}

function rehydratePackItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = clampInt(raw.dex && raw.dex.id != null ? raw.dex.id : raw.id, 0, TOTAL_DEX, 0);
  if (id < 1) return null;
  const dex = DEX[id - 1];
  const shiny = !!raw.shiny;
  return { dex, shiny, rarity: shiny ? getShinyRarity(dex) : dex.normalRarity, isNew: !!raw.isNew };
}

function sanitizeState(source) {
  const defaults = createDefaultState();
  const s = pickKnown(defaults, source);
  s.boosters = clampInt(s.boosters, 0, 100000, defaults.boosters);
  s.boosterHour = (typeof s.boosterHour === "string" && /^\d{4}-\d{2}-\d{2}-\d{2}$/.test(s.boosterHour)) ? s.boosterHour : defaults.boosterHour;
  const hasHourly = !!(source && typeof source === "object" && Object.prototype.hasOwnProperty.call(source, "hourlyFree"));
  if (hasHourly) {
    s.hourlyFree = clampInt(s.hourlyFree, 0, HOURLY_BOOSTER_REFILL, HOURLY_BOOSTER_REFILL);
  } else if (source && typeof source === "object") {
    // Ancienne sauvegarde (avant 1.9) : une partie du stock venait du refill horaire
    const legacy = s.boosters;
    if (s.boosterHour === getCurrentHourKey()) {
      s.hourlyFree = Math.min(HOURLY_BOOSTER_REFILL, legacy);
      s.boosters = legacy - s.hourlyFree;
    } else {
      s.hourlyFree = HOURLY_BOOSTER_REFILL;
      s.boosters = Math.max(0, legacy - HOURLY_BOOSTER_REFILL);
    }
  } else {
    s.hourlyFree = HOURLY_BOOSTER_REFILL;
  }
  s.coins = clampInt(s.coins, 0, 10000000, defaults.coins);

  const cleanCollection = {};
  if (s.collection && typeof s.collection === "object") {
    for (const [k, v] of Object.entries(s.collection)) {
      if (!isValidCardKey(k)) continue;
      const n = clampInt(v, 0, 9999, 0);
      if (n > 0) cleanCollection[k] = n;
    }
  }
  s.collection = cleanCollection;

  s.binderPage = clampInt(s.binderPage, 0, 10000, 0);
  s.lastPack = Array.isArray(s.lastPack) ? s.lastPack.slice(0, 10).map(rehydratePackItem).filter(Boolean) : [];
  s.activeAccount = (typeof s.activeAccount === "string" && s.activeAccount.trim())
    ? s.activeAccount.trim().slice(0, 24)
    : null;
  s.adminUnlocked = false; // jamais repris d'une sauvegarde
  s.missions = mergeMissions(source && source.missions);
  s.minigameDay = (typeof s.minigameDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.minigameDay)) ? s.minigameDay : defaults.minigameDay;
  s.starTriesUsed = clampInt(s.starTriesUsed, 0, MAX_STAR_TRIES_PER_DAY, 0);
  s.seqTriesUsed = clampInt(s.seqTriesUsed, 0, MAX_STAR_TRIES_PER_DAY, 0);
  s.rainTriesUsed = clampInt(s.rainTriesUsed, 0, MAX_STAR_TRIES_PER_DAY, 0);
  s.chestOpenedIndex = clampInt(s.chestOpenedIndex, -1, 2, -1);
  s.chestRewards = sanitizeChestRewards(s.chestRewards);

  // Nouveautés 2.0
  s.packs = sanitizePacks(s.packs);
  s.shinyPackWeek = typeof s.shinyPackWeek === "string" && /^\d{4}-W\d{2}$/.test(s.shinyPackWeek) ? s.shinyPackWeek : null;
  s.teams = sanitizeTeams(s.teams);
  s.activeTeam = clampInt(s.activeTeam, 0, MAX_TEAMS - 1, 0);
  s.battleDay = (typeof s.battleDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.battleDay)) ? s.battleDay : defaults.battleDay;
  s.battlesUsed = clampInt(s.battlesUsed, 0, MAX_BATTLES_PER_DAY, 0);
  s.weekKey = typeof s.weekKey === "string" && /^\d{4}-W\d{2}$/.test(s.weekKey) ? s.weekKey : defaults.weekKey;
  s.quests = mergeQuests(source && source.quests);
  s.stats = sanitizeStats(s.stats);
  s.achievementsClaimed = Array.isArray(s.achievementsClaimed)
    ? s.achievementsClaimed.filter(id => typeof id === "string" && /^a-[a-z0-9-]{1,30}$/.test(id)).slice(0, 200)
    : [];
  s.profile = sanitizeProfile(s.profile);
  const sw = s.starWeek && typeof s.starWeek === "object" ? s.starWeek : {};
  s.starWeek = {
    week: typeof sw.week === "string" && /^\d{4}-W\d{2}$/.test(sw.week) ? sw.week : defaults.starWeek.week,
    ms: clampInt(sw.ms, 0, 100000, 0)
  };
  s.starRewardsClaimed = sanitizeWeekList(s.starRewardsClaimed);
  s.testProfile = s.testProfile === true;
  ensureWeeklyReset(s);
  ensureDailyBattleReset(s);
  return s;
}

function packForStorage(pack) {
  return (Array.isArray(pack) ? pack : [])
    .filter(c => c && c.dex)
    .map(c => ({ id: c.dex.id, shiny: !!c.shiny, isNew: !!c.isNew }));
}

function toPersistable(s) {
  return Object.assign({}, s, {
    adminUnlocked: false, // le mode admin ne reste jamais enregistré
    lastPack: packForStorage(s.lastPack)
  });
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (parseErr) {
      // Sauvegarde illisible : on la met de côté avant de repartir sur une base saine
      try { localStorage.setItem(STORAGE_KEY + "_corrupt_backup", raw); } catch (e) {}
      return createDefaultState();
    }
    const clean = sanitizeState(parsed);
    ensureDailyMinigameReset(clean);
    ensureHourlyBoosterReset(clean);
    return clean;
  } catch (e) {
    return createDefaultState();
  }
}

let accountSyncTimer = null;
function scheduleAccountSync() {
  clearTimeout(accountSyncTimer);
  accountSyncTimer = setTimeout(() => { try { syncActiveAccountSave(); } catch (e) {} }, 2500);
}

// Écriture locale immédiate (légère) ; coffre-fort du compte + réseau en différé (évite les saccades sur iOS)
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersistable(state)));
  } catch (e) {}
  scheduleAccountSync();
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 2500);
}

// Chargé en dernier : toutes les fonctions et constantes ci-dessus doivent exister.
let state = loadState();
