// ============================================================
// Stellaire TCG — Connexion et déconnexion
// login() renvoie toujours { ok, message } : c'est l'écran qui affiche le message.
// ============================================================
import { state, createDefaultState, sanitizeState, toPersistable, exportSnapshot, replaceState, persistNow, notify, mergeCollections } from "../core/store.js";
import { DEMO_MODE } from "../core/config.js";
import { call } from "./api.js";
import { loadVault, saveVault, cloudHash, setLocalPassword, checkLocalPassword, loginLimiter, PSEUDO_RE, CAN_HASH } from "./accounts.js";
import { cloud, pullSave, pushSave, saveToVault, resetCloud } from "./sync.js";
import { verifyAdmin } from "./site.js";
import { demoLogin, demoLogout } from "./demo.js";

const fail = message => ({ ok: false, message });
const done = message => ({ ok: true, message });
const SERVER_BUSY = "Trop d'essais sur ce compte. Réessaie dans quelques minutes.";
let busy = false;

// Charge la sauvegarde d'un compte en gardant ce que l'invité avait déjà gagné
function enterAccount(key, record, profile) {
  const vault = loadVault();
  vault[key] = record;
  saveVault(vault);
  const guest = state;
  const saved = sanitizeState(profile);
  const collection = { ...guest.collection };
  mergeCollections(collection, saved.collection);
  const packs = { ...saved.packs };
  for (const [id, n] of Object.entries(guest.packs)) packs[id] = Math.max(packs[id] || 0, n);
  const megas = { ...saved.megas };
  for (const [code, n] of Object.entries(guest.megas)) megas[code] = Math.max(megas[code] || 0, n);
  const next = sanitizeState({
    ...toPersistable(saved),
    activeAccount: record.pseudo,
    boosters: Math.max(guest.boosters, saved.boosters),
    coins: Math.max(guest.coins, saved.coins),
    collection, packs, megas
  });
  // Même créneau horaire : pas de boosters gratuits en double en changeant de compte
  if (next.boosterHour === guest.boosterHour) next.hourlyFree = Math.min(next.hourlyFree, guest.hourlyFree);
  resetCloud();
  cloud.active = !!record.cloudHash;
  replaceState(next);
}

// Compte déjà présent sur cet appareil
async function loginKnown(key, record, password, hash) {
  let ok = await checkLocalPassword(record, password);
  let profile = record.profile || {};
  if (!ok) {
    // Mot de passe différent de celui de l'appareil : il a peut-être été changé
    // (par un admin, via Discord ou sur un autre appareil). On demande au serveur.
    const r = await call("tcg_login", { p_key: key, p_hash: hash });
    const status = r.ok && r.data ? r.data.status : null;
    if (status === "locked") return fail(SERVER_BUSY);
    if (status === "ok") {
      ok = true;
      await setLocalPassword(record, password);
      const remote = r.data.data || {};
      const collection = { ...(profile.collection || {}) };
      mergeCollections(collection, remote.collection);
      profile = { ...remote, collection };
    }
  }
  if (!ok) {
    loginLimiter.fail();
    return fail("Mot de passe incorrect pour ce pseudo.");
  }
  loginLimiter.reset();
  record.cloudHash = hash;
  enterAccount(key, record, profile);
  pullSave(); // récupère les cartes du compte en ligne, puis colis et accès admin
  return done(`Bon retour, ${record.pseudo} !`);
}

// Compte inconnu sur cet appareil : on le retrouve en ligne, sinon on le crée
async function loginOrCreate(key, pseudo, password, hash) {
  const r = await call("tcg_login", { p_key: key, p_hash: hash });
  const status = r.ok && r.data ? r.data.status : null;
  if (status === "ok") {
    const record = { pseudo: r.data.pseudo || pseudo, cloudHash: hash };
    await setLocalPassword(record, password);
    enterAccount(key, record, r.data.data || {});
    pullSave();
    return done(`Compte retrouvé ! Bon retour, ${record.pseudo} !`);
  }
  if (status === "bad_password") {
    loginLimiter.fail();
    return fail("Ce pseudo existe déjà avec un autre mot de passe.");
  }
  if (status === "locked") return fail(SERVER_BUSY);
  // Pas de compte « seulement sur l'appareil » : il serait perdu en changeant de téléphone
  if (status !== "not_found") return fail("Connexion au serveur impossible. Vérifie ta connexion internet et réessaie.");
  if (!PSEUDO_RE.test(pseudo)) return fail("Pseudo invalide : 2 à 24 caractères (lettres, chiffres, espace, _ - .).");
  if (password.length < 6) return fail("Le mot de passe doit faire au moins 6 caractères.");
  const snapshot = exportSnapshot();
  const reg = await call("tcg_register", { p_key: key, p_pseudo: pseudo, p_hash: hash, p_data: snapshot });
  if (!reg.ok || reg.data !== "ok") {
    return fail(reg.ok && reg.data === "exists"
      ? "Ce pseudo vient d'être pris, choisis-en un autre."
      : "Création du compte impossible pour l'instant. Réessaie dans un moment.");
  }
  const record = { pseudo, cloudHash: hash };
  await setLocalPassword(record, password);
  enterAccount(key, record, snapshot);
  cloud.pulled = true; // le compte vient d'être créé avec cette sauvegarde : rien à relire
  verifyAdmin();
  return done(`Compte créé pour ${pseudo} ! Sauvegarde en ligne activée.`);
}

export async function login(pseudoInput, password) {
  if (busy) return fail("Un instant…");
  const wait = loginLimiter.secondsLeft();
  if (wait > 0) return fail(`Trop d'essais. Réessaie dans ${wait} s.`);
  if (!CAN_HASH) return fail("Connexion impossible : ouvre le site en HTTPS.");
  const pseudo = String(pseudoInput || "").trim();
  if (pseudo.length < 2) return fail("Entre un pseudo (2 caractères minimum).");
  if (!password) return fail("Entre ton mot de passe.");
  const key = pseudo.toLowerCase();
  if (state.activeAccount && state.activeAccount.toLowerCase() !== key) return fail("Déconnecte-toi d'abord pour changer de compte.");
  busy = true;
  try {
    const hash = await cloudHash(pseudo, password);
    if (DEMO_MODE) return await demoLogin(key, pseudo, hash);
    const record = loadVault()[key];
    return record ? await loginKnown(key, record, password, hash) : await loginOrCreate(key, pseudo, password, hash);
  } catch (e) {
    console.error(e);
    return fail("Erreur pendant la connexion, réessaie.");
  } finally {
    busy = false;
  }
}

export async function logout() {
  if (DEMO_MODE) { demoLogout(); return done("Déconnecté du site de test."); }
  if (!state.activeAccount) return fail("Tu es déjà en mode Invité.");
  // On envoie d'abord la sauvegarde (4 secondes au plus), puis on vide l'appareil
  persistNow();
  saveToVault();
  const flush = async () => {
    while (cloud.busy) await new Promise(resolve => setTimeout(resolve, 100));
    await pushSave(true);
  };
  await Promise.race([flush(), new Promise(resolve => setTimeout(resolve, 4000))]);
  // Le compte reste enregistré (appareil + en ligne) ; on repart d'un invité vide
  // pour que cartes, boosters et pièces ne soient pas dupliqués.
  const guest = createDefaultState();
  guest.coins = 0;
  guest.hourlyFree = state.hourlyFree;
  guest.boosterHour = state.boosterHour;
  resetCloud();
  replaceState(guest);
  notify("account");
  return done("Déconnecté (mode Invité).");
}
