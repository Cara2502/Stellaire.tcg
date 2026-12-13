// ============================================================
// Stellaire TCG — Site de test
// N'existe QUE sur le site de test (toute adresse autre que le site officiel).
// On s'y connecte avec son compte habituel, mais seulement pour vérifier
// qu'on est admin ou testeur. On joue ensuite avec un profil de test séparé,
// gardé sur l'appareil : rien n'est envoyé sur le vrai compte ni au classement.
// ============================================================
import { state, createDefaultState, sanitizeState, toPersistable, replaceState, commit, onSaved } from "../core/store.js";
import { DEMO_MODE, REGIONS, TEAM_SIZE, OFFICIAL_HOST } from "../core/config.js";
import { html, el, on } from "../core/dom.js";
import { toast, busy } from "../core/ui.js";
import { DEX, cardFromKey } from "../data/dex.js";
import { TYPES } from "../data/rarity.js";
import { getCardPower } from "../game/stats.js";
import { call } from "./api.js";
import { loadVault, saveVault, credentials, loginLimiter } from "./accounts.js";
import { verifyAdmin, applyMaintenance } from "./site.js";

const ACCESS_KEY = "stellaire_demo_acces";      // accès vérifié, retenu 7 jours
const ACCESS_DAYS = 7;
const INFINITE_KEY = "stellaire_tcg_demo_infinite";
const SAVE_PREFIX = "stellaire_tcg_demo_profil_";

// ---------- Profil de test ----------
export const isInfiniteProfile = () => {
  try { return state.testProfile && localStorage.getItem(INFINITE_KEY) === "1"; } catch (e) { return false; }
};
function buildTestProfile(full) {
  const collection = {};
  const packs = {};
  if (full) {
    // Environ 70 % du Pokédex en normal et 15 % en Shiny, avec des doublons
    for (const d of DEX) {
      if (Math.random() < 0.7) collection[`${d.id}_N`] = 1 + Math.floor(Math.random() * 4);
      if (Math.random() < 0.15) collection[`${d.id}_S`] = 1 + Math.floor(Math.random() * 2);
    }
    packs.shiny = 10;
    packs.legend = 5;
    for (const t of TYPES) packs[`type:${t}`] = 3;
    for (const r of REGIONS) packs[`region:${r.gen}`] = 3;
  }
  return {
    boosters: full ? 999 : 0,
    coins: full ? 999999 : 250,
    collection, packs,
    testProfile: true,
    profile: { avatar: full ? "25_S" : null, bio: "Profil de test du site de démo." },
    stats: full ? { boostersOpened: 120, coinsSpent: 8000, battlesWon: 12, starsCaught: 9 } : {}
  };
}
// Met dans l'équipe active les 6 cartes les plus fortes
export function autoFillTeam() {
  const owned = Object.keys(state.collection).map(cardFromKey).filter(Boolean);
  owned.sort((a, b) => getCardPower(b) - getCardPower(a));
  state.teams[state.activeTeam].members = owned.slice(0, TEAM_SIZE).map(c => c.key);
}
// Repart d'un profil de test neuf (complet ou vide) en restant connecté
export function enterTestProfile(full) {
  const account = state.activeAccount;
  try { localStorage.setItem(INFINITE_KEY, full ? "1" : "0"); } catch (e) {}
  replaceState({ ...buildTestProfile(full), activeAccount: account });
  if (full) { autoFillTeam(); commit("all"); }
  verifyAdmin();
  toast(full ? "Profil de test complet : pièces et boosters infinis !" : "Profil de test vide : comme un nouveau joueur.", "good");
}
function saveProgress() {
  if (!state.activeAccount || !state.testProfile) return;
  try { localStorage.setItem(SAVE_PREFIX + state.activeAccount.toLowerCase(), JSON.stringify(toPersistable(state))); } catch (e) {}
}
function loadProgress(key, pseudo) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVE_PREFIX + key) || "null"); } catch (e) {}
  const next = sanitizeState(saved || buildTestProfile(false));
  next.testProfile = true;
  next.activeAccount = pseudo;
  return next;
}

// ---------- Accès retenu sur l'appareil ----------
function getAccess() {
  try {
    const a = JSON.parse(localStorage.getItem(ACCESS_KEY) || "null");
    return a && a.until > Date.now() ? a : null;
  } catch (e) { return null; }
}
function setAccess(pseudo) {
  try { localStorage.setItem(ACCESS_KEY, JSON.stringify({ pseudo, until: Date.now() + ACCESS_DAYS * 86400000 })); } catch (e) {}
}
function clearAccess() {
  try { localStorage.removeItem(ACCESS_KEY); } catch (e) {}
}

// ---------- Écran d'accès ----------
let gate = null;
let doLogin = async () => ({ ok: false, message: "" });
// session.js fournit la fonction de connexion (évite une dépendance en boucle au chargement)
export function setGateLogin(fn) { doLogin = fn; }

const GATE_TEXT = {
  checking: "Vérification de ton accès…",
  login: "Ce site de test est réservé aux admins et aux testeurs. Connecte-toi avec ton compte Stellaire habituel : ici tu joueras avec un profil de test séparé, ta vraie progression n'est jamais touchée.",
  denied: () => `Ton compte « ${state.activeAccount || ""} » n'est pas testeur. Demande à Cara25 ou Ronflex de te nommer testeur.`,
  offline: "Impossible de vérifier ton accès pour le moment (pas de réseau). Réessaie dans un instant."
};
function showGate(reason) {
  if (!gate) {
    gate = el(html`
      <div class="gate gate-demo" role="dialog" aria-label="Site de test">
        <img class="gate-logo" src="icons/icon-192.png" alt="" width="76" height="76">
        <h2>Site de test</h2>
        <p data-msg></p>
        <form class="gate-form" data-form novalidate>
          <input class="input" name="pseudo" type="text" placeholder="Pseudo" maxlength="24" autocomplete="username" autocapitalize="off" spellcheck="false">
          <input class="input" name="password" type="password" placeholder="Mot de passe de ton compte" maxlength="48" autocomplete="current-password">
          <p class="form-error" data-error hidden></p>
          <button class="btn btn-gold btn-big btn-block" type="submit">Entrer sur le site de test</button>
        </form>
        <div class="gate-actions" data-denied hidden>
          <button class="btn btn-block" type="button" data-logout>Se déconnecter</button>
        </div>
        <a class="gate-link" href="https://${OFFICIAL_HOST}">Aller sur le vrai site</a>
      </div>`);
    document.body.append(gate);
    gate.querySelector("form").addEventListener("submit", e => {
      e.preventDefault();
      const form = e.currentTarget;
      const error = form.querySelector("[data-error]");
      error.hidden = true;
      busy(form.querySelector("button[type=submit]"), async () => {
        const result = await doLogin(form.pseudo.value, form.password.value);
        form.password.value = "";
        if (result.ok) { toast(result.message, "good"); return; }
        error.textContent = result.message;
        error.hidden = false;
      });
    });
    on(gate, "click", "[data-logout]", () => demoLogout());
  }
  const text = GATE_TEXT[reason] || GATE_TEXT.login;
  gate.querySelector("[data-msg]").textContent = typeof text === "function" ? text() : text;
  gate.querySelector("[data-form]").hidden = !(reason === "login" || reason === "offline");
  gate.querySelector("[data-denied]").hidden = reason !== "denied";
  gate.hidden = false;
  document.body.classList.add("has-gate");
}
function hideGate() {
  if (gate) gate.hidden = true;
  applyMaintenance(); // remet à jour body.has-gate
}

// Vérifie (au démarrage et après chaque connexion) que le compte a le droit d'être ici
export async function checkDemoAccess() {
  if (!DEMO_MODE) return;
  // Ancienne version de la démo : on jouait avec la vraie progression.
  // On la remplace par un profil de test (la vraie sauvegarde en ligne n'est pas touchée).
  if (state.activeAccount && !state.testProfile) {
    replaceState(loadProgress(state.activeAccount.toLowerCase(), state.activeAccount));
  }
  const cred = credentials();
  if (!cred) {
    if (state.testProfile || state.activeAccount) replaceState(createDefaultState());
    showGate("login");
    return;
  }
  if (!getAccess()) showGate("checking");
  const r = await call("acces_demo", { p_key: cred.key, p_hash: cred.hash });
  if (r.ok && r.data === "ok") {
    setAccess(cred.key);
    hideGate();
  } else if (r.ok) {
    clearAccess();
    showGate("denied");
  } else if (getAccess()) {
    hideGate(); // serveur injoignable : on garde l'accès déjà vérifié
  } else {
    showGate("offline");
  }
}

// ---------- Connexion / déconnexion du site de test ----------
export async function demoLogin(key, pseudo, hash) {
  const r = await call("acces_demo", { p_key: key, p_hash: hash });
  if (!r.ok) return { ok: false, message: "Serveur injoignable, réessaie dans un instant." };
  if (r.data === "auth") {
    loginLimiter.fail();
    return { ok: false, message: "Pseudo ou mot de passe incorrect." };
  }
  if (r.data !== "ok") return { ok: false, message: "Ce compte n'est pas testeur. Demande à Cara25 ou Ronflex de te nommer testeur." };
  loginLimiter.reset();
  // Seule l'empreinte du mot de passe est gardée (onglet Admin et vérification d'accès)
  const vault = loadVault();
  vault[key] = { pseudo, cloudHash: hash };
  saveVault(vault);
  replaceState(loadProgress(key, pseudo));
  setAccess(key);
  hideGate();
  verifyAdmin();
  return { ok: true, message: `Bienvenue sur le site de test, ${pseudo} ! Ta vraie progression n'est pas touchée.` };
}
export function demoLogout() {
  if (state.activeAccount) {
    saveProgress();
    const vault = loadVault();
    delete vault[state.activeAccount.toLowerCase()];
    saveVault(vault);
  }
  clearAccess();
  replaceState(createDefaultState());
  checkDemoAccess();
}

// ---------- Démarrage ----------
export function initDemo() {
  if (!DEMO_MODE) return;
  document.documentElement.classList.add("is-demo");
  onSaved(saveProgress);
  checkDemoAccess();
  // Bouton flottant → boîte à outils (chargée seulement quand on l'ouvre)
  const fab = el(html`<button class="demo-fab" type="button">Démo</button>`);
  fab.addEventListener("click", () => import("../ui/demo-tools.js").then(m => m.openDemoTools()));
  document.body.append(fab);
  // Profil « infini » : pièces et boosters se rechargent tout seuls
  setInterval(() => {
    if (!isInfiniteProfile()) return;
    let changed = false;
    if (state.coins < 900000) { state.coins = 999999; changed = true; }
    if (state.boosters < 900) { state.boosters = 999; changed = true; }
    if (changed) commit("coins", "boosters");
  }, 1500);
}
