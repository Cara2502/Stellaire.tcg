// ============================================================
// Stellaire TCG — Classement « Étoile filante »
// Meilleur temps de réaction de la semaine (lundi → dimanche).
// Le premier de la semaine reçoit une récompense la semaine suivante.
// Table Supabase : classement_etoile.
// ============================================================
import { state, commit, notify, applyResets } from "../core/store.js";
import { DEMO_MODE, getWeekKey, getPreviousWeekKey } from "../core/config.js";
import { progressGoal, giveReward } from "../game/economy.js";
import { call, selectRows } from "./api.js";
import { credentials } from "./accounts.js";

export const STAR_MIN_VALID_MS = 200;   // en dessous : impossible pour un humain (même limite côté serveur)
export const STAR_WEEKLY_REWARD = { rewardCoins: 300, rewardShinyPack: 1 };

// rows : classement de la semaine ; available : false = serveur injoignable ; prevWinner : 1er de la semaine dernière
export const starBoard = { rows: [], available: null, prevWinner: null, fetchedAt: 0 };

// Appelé par le mini-jeu quand une étoile est attrapée. Renvoie true si c'est le record de la semaine du joueur.
export function recordStarTime(ms) {
  applyResets(state);
  state.stats.starsCaught += 1;
  progressGoal("w-3", 1);
  let isRecord = false;
  if (ms >= STAR_MIN_VALID_MS) {
    if (!state.stats.bestStarMs || ms < state.stats.bestStarMs) state.stats.bestStarMs = ms;
    if (!state.starWeek.ms || ms < state.starWeek.ms) {
      state.starWeek.ms = ms;
      isRecord = true;
      submitStarTime(ms);
    }
  }
  commit("minigames", "goals");
  return isRecord;
}

// Envoi du temps : seulement avec un vrai compte (jamais le site de test)
async function submitStarTime(ms) {
  const cred = credentials();
  if (DEMO_MODE || !cred || state.testProfile) return;
  const r = await call("etoile_soumettre", { p_key: cred.key, p_hash: cred.hash, p_ms: ms, p_avatar: state.profile.avatar || null });
  if (r.ok && r.data === "ok") fetchStarBoard(true);
}

// Lit le classement de la semaine (gardé 45 secondes). Prévient le sujet « social » quand il arrive.
export async function fetchStarBoard(force = false) {
  if (!force && Date.now() - starBoard.fetchedAt < 45000) return starBoard;
  starBoard.fetchedAt = Date.now();
  const now = await selectRows("classement_etoile",
    `select=pseudo_key,pseudo,meilleur_ms,avatar&semaine=eq.${getWeekKey()}&order=meilleur_ms.asc&limit=50`);
  if (!now.ok) {
    starBoard.available = false;
  } else {
    starBoard.available = true;
    starBoard.rows = Array.isArray(now.data) ? now.data : [];
    const prev = await selectRows("classement_etoile",
      `select=pseudo_key,pseudo,meilleur_ms&semaine=eq.${getPreviousWeekKey()}&order=meilleur_ms.asc&limit=1`);
    starBoard.prevWinner = prev.ok && Array.isArray(prev.data) && prev.data[0] ? prev.data[0] : null;
  }
  notify("social");
  return starBoard;
}

// Le joueur était premier la semaine dernière et n'a pas encore pris sa récompense
export function starRewardAvailable() {
  const winner = starBoard.prevWinner;
  if (!winner || !state.activeAccount || state.testProfile) return false;
  return winner.pseudo_key === state.activeAccount.toLowerCase() && !state.starRewardsClaimed.includes(getPreviousWeekKey());
}
export function claimStarReward() {
  if (!starRewardAvailable()) return false;
  state.starRewardsClaimed.push(getPreviousWeekKey());
  giveReward(STAR_WEEKLY_REWARD);
  commit("coins", "boosters", "social");
  return true;
}
