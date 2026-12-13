// ============================================================
// Stellaire TCG — Sauvegarde en ligne
// Règle d'or : on relit toujours la sauvegarde en ligne avant d'y écrire
// (cloud.pulled), sinon un vieil appareil écraserait les cartes gagnées
// ailleurs. Le site de test et les profils de test n'écrivent jamais.
// ============================================================
import { state, exportSnapshot, sanitizeState, toPersistable, replaceState, commit, notify, onSaved, mergeCollections } from "../core/store.js";
import { DEMO_MODE } from "../core/config.js";
import { toast } from "../core/ui.js";
import { call, network } from "./api.js";
import { credentials, forgetCloudHash, loadVault, saveVault } from "./accounts.js";
import { DEFAULT_TITLE, unlockedTitles, touchCollection } from "../game/economy.js";

const PUSH_EVERY_MS = 12000;   // au plus un envoi toutes les 12 secondes
const RETRY_MS = 30000;        // nouvel essai après un échec réseau
const AFTER_SAVE_MS = 2500;    // délai entre l'enregistrement local et l'envoi

// active : la sauvegarde en ligne fonctionne pour ce compte
// pulled : elle a été relue sur cet appareil depuis la connexion
export const cloud = { active: false, pulled: false, lastPush: 0, lastSig: "", busy: false, again: false, timer: 0, pullTimer: 0 };
const afterPullHooks = new Set();
// Appelée une fois la sauvegarde en ligne relue (colis à récupérer, vérification admin…)
export function onPulled(hook) { afterPullHooks.add(hook); }

const canSync = () => !DEMO_MODE && !state.testProfile && !!state.activeAccount;

export function cloudStatusText() {
  if (DEMO_MODE) return "Site de test : rien n'est sauvegardé sur ton vrai compte ni envoyé au classement.";
  if (!state.activeAccount) return "Avec un compte, tes cartes sont sauvegardées en ligne : tu les retrouves après une mise à jour ou sur un autre appareil.";
  if (network.available === false) return "Sauvegarde en ligne injoignable pour l'instant : tes cartes sont gardées sur l'appareil en attendant.";
  if (cloud.active) return "Sauvegarde en ligne active : tes cartes sont protégées.";
  return "Reconnecte-toi une fois avec ton mot de passe pour activer la sauvegarde en ligne.";
}

// ---------- Copie sur l'appareil (sert à se reconnecter sans réseau) ----------
export function saveToVault() {
  if (!canSync()) return;
  const vault = loadVault();
  const key = state.activeAccount.toLowerCase();
  if (!vault[key]) return;
  vault[key].profile = exportSnapshot();
  saveVault(vault);
}

// ---------- Classement : envoyé seulement après une sauvegarde réussie ----------
let lastScore = "";
async function submitScore(cred) {
  const keys = Object.keys(state.collection);
  const title = state.profile.title && unlockedTitles().includes(state.profile.title) ? state.profile.title : DEFAULT_TITLE;
  const payload = {
    p_key: cred.key, p_hash: cred.hash,
    p_cartes: keys.length,
    p_shinys: keys.filter(k => k.endsWith("_S")).length,
    p_avatar: state.profile.avatar || null,
    p_titre: title
  };
  const sig = JSON.stringify([payload.p_key, payload.p_cartes, payload.p_shinys, payload.p_avatar, payload.p_titre]);
  if (sig === lastScore) return;
  const r = await call("classement_soumettre", payload);
  if (r.ok && r.data === "ok") lastScore = sig;
}

// ---------- Envoi ----------
function schedulePush(delay) {
  clearTimeout(cloud.timer);
  cloud.timer = setTimeout(() => pushSave(), delay);
}

// now : envoi immédiat. leaving : la page se ferme, la requête doit lui survivre.
export async function pushSave(now = false, leaving = false) {
  const cred = credentials();
  if (!canSync() || !cred || !cloud.pulled) return;
  if (cloud.busy) { cloud.again = true; return; }
  const snap = exportSnapshot();
  const sig = JSON.stringify(snap);
  if (sig === cloud.lastSig) return;
  const wait = now ? 0 : PUSH_EVERY_MS - (Date.now() - cloud.lastPush);
  if (wait > 0) { schedulePush(wait); return; }
  clearTimeout(cloud.timer);
  cloud.busy = true;
  cloud.again = false;
  const pseudo = state.activeAccount;
  try {
    let r = await call("tcg_save", { p_key: cred.key, p_hash: cred.hash, p_data: snap }, { keepalive: leaving });
    if (r.ok && r.data === "not_found") {
      r = await call("tcg_register", { p_key: cred.key, p_pseudo: pseudo, p_hash: cred.hash, p_data: snap });
    }
    cloud.lastPush = Date.now();
    if (!r.ok || r.data === "locked") {
      // Pas de réseau, ou compte bloqué quelques minutes : on réessaiera
      if (!leaving) schedulePush(r.ok ? 5 * 60000 : RETRY_MS);
    } else if (r.data === "ok") {
      cloud.lastSig = sig;
      cloud.active = true;
      if (!leaving) submitScore(cred);
    } else if (r.data === "reset") {
      // Compte remis à zéro par l'équipe entre-temps : on relit la sauvegarde en ligne
      cloud.pulled = false;
      pullSave();
    } else if (r.data === "bad_password" || r.data === "exists") {
      forgetCloudHash(cred.key);
      cloud.active = false;
      toast("Ce pseudo est pris en ligne avec un autre mot de passe : sauvegarde en ligne désactivée.", "bad");
    }
  } finally {
    cloud.busy = false;
    notify("account");
    if (cloud.again && !leaving) pushSave();
  }
}

// ---------- Fusion ----------
// On garde toutes les cartes des deux côtés et le meilleur niveau de chacune.
// Si l'autre appareil a joué davantage (plus de boosters ouverts), ses pièces,
// boosters, statistiques, profil et équipes font foi.
// Renvoie le nombre de cartes récupérées, ou -1 si le compte a été remis à zéro.
export function mergeCloudSave(remote) {
  const local = state;
  if ((remote.resetAt || 0) > (local.resetAt || 0)) {
    replaceState({ ...toPersistable(remote), activeAccount: local.activeAccount });
    return -1;
  }
  const added = mergeCollections(local.collection, remote.collection);
  for (const [k, level] of Object.entries(remote.cardLevels || {})) {
    local.cardLevels[k] = Math.max(local.cardLevels[k] || 1, level);
  }
  for (const [code, n] of Object.entries(remote.megas || {})) {
    local.megas[code] = Math.max(local.megas[code] || 0, n);
  }
  // Un succès ou une récompense déjà pris ailleurs ne se reprend pas ici
  local.achievementsClaimed = [...new Set([...local.achievementsClaimed, ...(remote.achievementsClaimed || [])])];
  local.starRewardsClaimed = [...new Set([...local.starRewardsClaimed, ...(remote.starRewardsClaimed || [])])].slice(-60);
  if ((remote.stats.boostersOpened || 0) > (local.stats.boostersOpened || 0)) {
    local.coins = remote.coins;
    local.boosters = remote.boosters;
    local.packs = { ...remote.packs };
    local.stats = { ...remote.stats };
    local.profile = remote.profile;
    local.teams = remote.teams;
    local.activeTeam = remote.activeTeam;
  }
  touchCollection();
  return added;
}

// ---------- Relecture (au démarrage et juste après la connexion) ----------
export async function pullSave() {
  const cred = credentials();
  if (!canSync() || !cred) return;
  clearTimeout(cloud.pullTimer);
  const pseudo = state.activeAccount;
  const r = await call("tcg_login", { p_key: cred.key, p_hash: cred.hash });
  // Le joueur a changé de compte pendant l'appel : on laisse tomber
  if (state.activeAccount !== pseudo) return;
  const status = r.ok && r.data ? r.data.status : null;
  if (status === "ok") {
    cloud.active = true;
    const added = mergeCloudSave(sanitizeState(r.data.data));
    cloud.pulled = true;
    cloud.lastSig = "";
    commit("all");
    if (added < 0) toast("Ton compte a été remis à zéro par l'équipe : nouveau départ !");
    else if (added > 0) toast(`${added} carte${added > 1 ? "s" : ""} récupérée${added > 1 ? "s" : ""} depuis ta sauvegarde en ligne !`, "good");
    pushSave();
    for (const hook of afterPullHooks) { try { hook(); } catch (e) { console.error(e); } }
  } else if (status === "not_found") {
    // Ancien compte jamais envoyé en ligne : on le crée maintenant
    const reg = await call("tcg_register", { p_key: cred.key, p_pseudo: pseudo, p_hash: cred.hash, p_data: exportSnapshot() });
    cloud.active = reg.ok && reg.data === "ok";
    cloud.pulled = cloud.active;
  } else if (status === "bad_password") {
    forgetCloudHash(cred.key);
    cloud.active = false;
    toast("Ce pseudo existe déjà en ligne avec un autre mot de passe : sauvegarde en ligne non activée.", "bad");
  } else {
    // Pas de réseau ou compte bloqué quelques minutes : on réessaie plus tard,
    // sinon rien ne serait envoyé de toute la visite
    cloud.pullTimer = setTimeout(pullSave, status === "locked" ? 5 * 60000 : RETRY_MS * 2);
  }
  notify("account");
}

// Déconnexion, changement de compte : on repart de zéro
export function resetCloud() {
  clearTimeout(cloud.timer);
  clearTimeout(cloud.pullTimer);
  clearTimeout(afterSaveTimer);
  Object.assign(cloud, { active: false, pulled: false, lastPush: 0, lastSig: "", again: false });
  lastScore = "";
}

// ---------- Branchements ----------
let afterSaveTimer = 0;
export function initSync() {
  cloud.active = !!credentials() && canSync();
  // Chaque enregistrement local est suivi, un peu plus tard, d'un envoi en ligne
  onSaved(() => {
    if (!canSync()) return;
    clearTimeout(afterSaveTimer);
    afterSaveTimer = setTimeout(() => { saveToVault(); pushSave(); }, AFTER_SAVE_MS);
  });
  // La page se ferme ou passe en arrière-plan : envoi immédiat
  const leave = () => {
    if (!canSync()) return;
    clearTimeout(afterSaveTimer);
    saveToVault();
    pushSave(true, true);
  };
  addEventListener("pagehide", leave);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) leave();
    else if (canSync() && credentials() && !cloud.pulled) pullSave();
  });
  if (cloud.active) pullSave();
}
