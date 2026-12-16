// ============================================================
// Stellaire TCG — Supabase
// Connexion à la base, sauvegarde en ligne des comptes (fonctions tcg_*)
// et mode maintenance.
// ============================================================

const SUPABASE_URL = "https://fswqpmseixnhsncgvkhx.supabase.co";
const SUPABASE_KEY = "sb_publishable_DcQRqgrPLANC1svMbtCJow_VF67KV3x"; // clé publique (normal qu'elle soit visible)
let supabaseClient = null;

function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  if (window.supabase && typeof window.supabase.createClient === "function") {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      // Connexion Discord : méthode « PKCE » (la plus sûre pour un site sans serveur)
      auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true }
    });
  }
  return supabaseClient;
}

// Appel d'une fonction Supabase : renvoie toujours { ok, data } (jamais d'erreur levée)
async function cloudCall(fn, args) {
  const client = getSupabaseClient();
  if (!client) { cloudState.available = false; return { ok: false }; }
  try {
    const { data, error } = await client.rpc(fn, args);
    if (error) { cloudState.available = false; return { ok: false, error: error.message }; }
    cloudState.available = true;
    return { ok: true, data };
  } catch (e) {
    cloudState.available = false;
    return { ok: false, error: String(e) };
  }
}

// ============================================================
// Sauvegarde en ligne
// ============================================================
const CLOUD_ITER = 120000;
// pulled : la sauvegarde en ligne a été relue sur cet appareil. Tant que ce n'est pas fait,
// on n'envoie rien, sinon un vieil appareil écraserait les cartes gagnées ailleurs.
const cloudState = { available: null, active: false, pulled: false, lastPush: 0, lastSig: "", busy: false, retry: null };

// Empreinte envoyée à Supabase : calculée à partir du pseudo et du mot de passe,
// le mot de passe lui-même ne quitte jamais l'appareil
async function cloudDeriveHash(pseudo, password) {
  const saltHex = bytesToHex(new TextEncoder().encode("stellaire-cloud-v1:" + pseudo.trim().toLowerCase()));
  return derivePasswordHash(password, saltHex, CLOUD_ITER);
}

function setCloudStatus() {
  const el = document.getElementById("cloudStatusText");
  if (DEMO_MODE) {
    el.textContent = "🧪 Site de test : rien n'est sauvegardé sur ton vrai compte ni envoyé au classement.";
  } else if (!state.activeAccount) {
    el.textContent = "☁️ Avec un compte, tes cartes sont sauvegardées en ligne : tu les retrouves après une mise à jour ou sur un autre appareil.";
  } else if (cloudState.available === false) {
    el.textContent = "☁️ Sauvegarde en ligne injoignable pour l'instant : tes cartes sont gardées sur l'appareil en attendant.";
  } else if (cloudState.active) {
    el.textContent = "☁️ Sauvegarde en ligne active : tes cartes sont protégées.";
  } else {
    el.textContent = "☁️ Reconnecte-toi une fois avec ton mot de passe pour activer la sauvegarde en ligne.";
  }
}

// Envoie la sauvegarde (au plus une fois toutes les 12 secondes)
// now = true : envoi immédiat (le joueur quitte la page)
async function cloudPushSave(now) {
  const cred = getActiveCloudCredentials();
  if (DEMO_MODE || !cred || cloudState.busy || state.testProfile) return; // la démo n'écrit jamais dans la vraie base
  if (!cloudState.pulled) return; // on relit d'abord la sauvegarde en ligne (voir cloudAfterLogin)
  const snap = exportPlayerSnapshot();
  const sig = JSON.stringify(snap);
  if (sig === cloudState.lastSig) return; // rien n'a changé depuis le dernier envoi
  const wait = now ? 0 : 12000 - (Date.now() - cloudState.lastPush);
  clearTimeout(cloudState.retry);
  if (wait > 0) {
    cloudState.retry = setTimeout(cloudPushSave, wait);
    return;
  }
  cloudState.busy = true;
  try {
    let r = await cloudCall("tcg_save", { p_key: cred.key, p_hash: cred.hash, p_data: snap });
    if (r.ok && r.data === "not_found") {
      r = await cloudCall("tcg_register", { p_key: cred.key, p_pseudo: state.activeAccount, p_hash: cred.hash, p_data: snap });
    }
    cloudState.lastPush = Date.now();
    if (r.ok && r.data === "ok") {
      cloudState.lastSig = sig;
      // Le serveur recompte le classement depuis la sauvegarde en ligne :
      // on envoie donc le score seulement une fois la sauvegarde enregistrée.
      syncScoreToSupabase();
    }
    // Le compte a été remis à zéro entre-temps : on relit la sauvegarde en ligne
    if (r.ok && r.data === "reset") {
      cloudState.pulled = false;
      cloudAfterLogin(cred.key, cred.hash);
    }
    if (r.ok && (r.data === "bad_password" || r.data === "exists")) {
      forgetCloudHash(cred.key);
      showToast("Ce pseudo est déjà pris en ligne avec un autre mot de passe : sauvegarde en ligne désactivée.");
    }
  } finally {
    cloudState.busy = false;
    setCloudStatus();
  }
}

function forgetCloudHash(key) {
  const vault = loadAccountsVault();
  if (vault[key]) {
    vault[key].cloudHash = null;
    saveAccountsVault(vault);
  }
  cloudState.active = false;
}

// Fusionne la sauvegarde en ligne dans celle de l'appareil : on garde toutes les cartes
// des deux côtés et le meilleur niveau de chaque carte. Si l'autre appareil a joué plus
// (plus de boosters ouverts), ses pièces, boosters et statistiques font foi.
function mergeCloudSave(cloud) {
  // Compte remis à zéro par l'équipe : la sauvegarde en ligne remplace tout
  if ((cloud.resetAt || 0) > (state.resetAt || 0)) {
    const account = state.activeAccount;
    state = sanitizeState(toPersistable(cloud));
    state.activeAccount = account;
    showToast("Ton compte a été remis à zéro par l'équipe : nouveau départ !");
    return 0;
  }
  const added = mergeCollectionMaps(state.collection, cloud.collection);
  for (const [k, lvl] of Object.entries(cloud.cardLevels || {})) {
    state.cardLevels[k] = Math.max(state.cardLevels[k] || 1, lvl);
  }
  if ((cloud.stats.boostersOpened || 0) > (state.stats.boostersOpened || 0)) {
    state.coins = cloud.coins;
    state.essences = Object.assign({}, cloud.essences);
    state.boosters = cloud.boosters;
    state.packs = Object.assign({}, cloud.packs);
    state.stats = Object.assign({}, cloud.stats);
    state.profile = cloud.profile;
    state.teams = cloud.teams;
    state.activeTeam = cloud.activeTeam;
    state.tower = cloud.tower;
    state.expeditions = cloud.expeditions;
  }
  state.tower.best = Math.max(state.tower.best || 0, (cloud.tower && cloud.tower.best) || 0);
  return added;
}

// Juste après la connexion : récupère les cartes du compte en ligne absentes de l'appareil
async function cloudAfterLogin(key, hash) {
  if (DEMO_MODE) return;
  const r = await cloudCall("tcg_login", { p_key: key, p_hash: hash });
  const status = r.ok && r.data ? r.data.status : null;
  if (status === "ok") {
    cloudState.active = true;
    const added = mergeCloudSave(sanitizeState(r.data.data));
    cloudState.pulled = true;
    cloudState.lastSig = "";
    saveState();
    renderAll();
    if (added > 0) showToast(`☁️ ${added} carte(s) récupérée(s) depuis ta sauvegarde en ligne !`);
    cloudPushSave();
    verifyAdmin();
    checkGifts(); // cadeaux envoyés par l'équipe pendant l'absence du joueur
  } else if (status === "not_found") {
    // Ancien compte jamais envoyé en ligne : on le crée maintenant
    const reg = await cloudCall("tcg_register", { p_key: key, p_pseudo: state.activeAccount, p_hash: hash, p_data: exportPlayerSnapshot() });
    cloudState.active = reg.ok && reg.data === "ok";
    cloudState.pulled = cloudState.active;
  } else if (status === "bad_password") {
    forgetCloudHash(key);
    showToast("Ce pseudo existe déjà en ligne avec un autre mot de passe : sauvegarde en ligne non activée.");
  }
  setCloudStatus();
}

// ============================================================
// Mode maintenance (table site_config, piloté depuis l'onglet Admin)
// Pendant la maintenance, les joueurs voient un écran d'attente ;
// les admins connectés continuent d'utiliser le site normalement.
// ============================================================
const DEFAULT_MAINT_MSG = "Le site est en maintenance. On revient très vite !";
let maintenance = { on: false, message: "" };

function applyMaintenance() {
  // Le site de test reste toujours ouvert : la maintenance ne ferme que le site officiel
  const blocking = maintenance.on && !state.adminUnlocked && !DEMO_MODE;
  document.getElementById("maintOverlay").classList.toggle("open", blocking);
  const banner = document.getElementById("maintBanner");
  banner.classList.toggle("open", maintenance.on && (state.adminUnlocked || DEMO_MODE));
  if (DEMO_MODE) banner.textContent = "🛠️ Le site officiel est en maintenance. Le site de test, lui, reste ouvert.";
  document.getElementById("maintMessageText").textContent = maintenance.message || DEFAULT_MAINT_MSG;

  const pill = document.getElementById("maintStatusPill");
  pill.textContent = maintenance.on ? "Site en maintenance" : "Site ouvert";
  pill.className = "pill " + (maintenance.on ? "pill-red" : "pill-green");
  document.getElementById("maintToggleBtn").textContent = maintenance.on ? "Rouvrir le site" : "Fermer le site (maintenance)";
  if (typeof admSyncMaint === "function") admSyncMaint(); // interrupteur de l'Admin
}

let lastMaintenancePoll = 0;
async function pollMaintenance(onReturn) {
  const client = getSupabaseClient();
  if (!client) return;
  // Au retour sur la page : pas plus d'une lecture par minute
  if (onReturn && Date.now() - lastMaintenancePoll < 60000) return;
  lastMaintenancePoll = Date.now();
  try {
    const { data, error } = await client.from("site_config").select("value").eq("key", "maintenance").maybeSingle();
    if (error || !data) return;
    const v = data.value || {};
    maintenance = { on: v.on === true, message: typeof v.message === "string" ? v.message.slice(0, 200) : "" };
    applyMaintenance();
  } catch (e) {}
}

// Plus besoin de mot de passe séparé : Supabase vérifie que c'est bien un compte admin
document.getElementById("maintToggleBtn").addEventListener("click", async () => {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const turnOn = !maintenance.on;
  const msg = (document.getElementById("maintMessageInput").value || "").trim().slice(0, 140);
  if (turnOn && !(await askConfirm("Fermer le site à tous les joueurs ?", { confirmLabel: "Fermer le site", danger: true }))) return;
  const btn = document.getElementById("maintToggleBtn");
  btn.disabled = true;
  try {
    const r = await cloudCall("admin_maintenance", { p_key: cred.key, p_hash: cred.hash, p_on: turnOn, p_message: msg });
    if (!r.ok || r.data !== "ok") {
      showToast("Échec : reconnecte-toi avec ton compte admin.");
      return;
    }
    maintenance = { on: turnOn, message: msg };
    applyMaintenance();
    showToast(turnOn ? "🛠️ Site fermé aux joueurs." : "✅ Site rouvert.");
  } finally {
    btn.disabled = false;
  }
});

// Sur l'écran de maintenance : un admin peut quand même se connecter
document.getElementById("maintAdminLoginBtn").addEventListener("click", () => {
  document.getElementById("openAccountModalBtn").click();
});
