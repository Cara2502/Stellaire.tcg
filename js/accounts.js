// ============================================================
// Stellaire TCG — Comptes
// Comptes joueurs (pseudo + mot de passe, sans e-mail) : création,
// connexion, déconnexion. Chaque compte est sauvegardé en ligne
// (Supabase, fonctions tcg_*) ; l'appareil en garde une copie.
// ============================================================

const ACCOUNTS_STORAGE_KEY = "stellaire_tcg_accounts_v1";
const PBKDF2_ITERATIONS = 150000;
const CAN_STRONG_HASH = !!(window.crypto && window.crypto.subtle && window.TextEncoder);
const PSEUDO_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.\-]{1,23}$/u;
const loginLimiter = createLimiter(5, 30000);
let loginBusy = false;

// ---------- Comptes enregistrés sur cet appareil ----------
function loadAccountsVault() {
  // Objet sans prototype : un pseudo comme "__proto__" ou "constructor" ne peut rien casser
  const vault = Object.create(null);
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_STORAGE_KEY) || "{}");
    if (parsed && typeof parsed === "object") Object.assign(vault, parsed);
  } catch (e) {}
  return vault;
}

function saveAccountsVault(vault) {
  try { localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(vault)); } catch (e) {}
}

// Empreinte du compte connecté (sert à prouver le mot de passe à Supabase), ou null
function getActiveCloudCredentials() {
  if (!state.activeAccount) return null;
  const key = state.activeAccount.toLowerCase();
  const rec = loadAccountsVault()[key];
  return rec && rec.cloudHash ? { key, hash: rec.cloudHash } : null;
}

// ---------- Mots de passe (PBKDF2-SHA256 salé, jamais stockés en clair) ----------
function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function randomSaltHex() {
  const b = new Uint8Array(16);
  window.crypto.getRandomValues(b);
  return bytesToHex(b);
}

async function derivePasswordHash(password, saltHex, iterations) {
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
  );
  const bits = await window.crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: hexToBytes(saltHex), iterations },
    keyMaterial, 256
  );
  return bytesToHex(new Uint8Array(bits));
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Empreinte locale (vérification sur l'appareil)
async function setLocalPassword(record, password) {
  record.salt = randomSaltHex();
  record.iter = PBKDF2_ITERATIONS;
  record.passwordHash = await derivePasswordHash(password, record.salt, PBKDF2_ITERATIONS);
}

async function checkLocalPassword(record, password) {
  if (!record.salt || !record.passwordHash) return false;
  const h = await derivePasswordHash(password, String(record.salt), Number(record.iter) || PBKDF2_ITERATIONS);
  return constantTimeEqual(h, String(record.passwordHash));
}

// ---------- Synchronisation ----------
function syncActiveAccountSave() {
  if (DEMO_MODE || !state.activeAccount) return; // la démo garde sa progression à part
  const vault = loadAccountsVault();
  const key = state.activeAccount.toLowerCase();
  if (vault[key]) {
    vault[key].profile = exportPlayerSnapshot();
    saveAccountsVault(vault);
  }
  cloudPushSave(); // le score du classement est envoyé juste après (voir cloud.js)
}

// Charge la sauvegarde d'un compte, en gardant ce que l'invité avait déjà gagné
function loadProfileIntoState(profile, displayPseudo) {
  const guest = state;
  const saved = sanitizeState(profile);
  const collection = Object.assign({}, guest.collection);
  mergeCollectionMaps(collection, saved.collection);
  const packs = Object.assign({}, saved.packs);
  for (const [id, n] of Object.entries(guest.packs)) packs[id] = Math.max(packs[id] || 0, n);

  const next = sanitizeState(Object.assign(toPersistable(saved), {
    activeAccount: displayPseudo,
    boosters: Math.max(guest.boosters, saved.boosters),
    coins: Math.max(guest.coins, saved.coins),
    collection,
    packs
  }));
  // Même heure : pas de boosters gratuits en double en changeant de compte
  if (next.boosterHour === guest.boosterHour) next.hourlyFree = Math.min(next.hourlyFree, guest.hourlyFree);
  state = next;
}

// ---------- Affichage ----------
function renderAccountBadge() {
  setCloudStatus();
  const nameEl = document.getElementById("statAccountName");
  nameEl.textContent = state.activeAccount || "Se connecter";
  document.getElementById("openAccountModalBtn").classList.toggle("is-guest", !state.activeAccount);
  document.getElementById("openAccountModalBtn").setAttribute("aria-label", state.activeAccount ? `Mon compte (${state.activeAccount})` : "Se connecter");
  document.getElementById("accountStatusText").innerHTML = DEMO_MODE
    ? (state.activeAccount
      ? `Connecté au site de test en tant que <strong style="color:var(--accent-cyan)">${escapeHTML(state.activeAccount)}</strong>. Tu joues avec un <strong>profil de test</strong> : ta vraie progression n'est jamais touchée.`
      : "Connecte-toi avec ton compte Stellaire habituel. Seuls les admins et les testeurs peuvent entrer.")
    : state.activeAccount
    ? `Connecté en tant que <strong style="color:var(--accent-cyan)">${escapeHTML(state.activeAccount)}</strong>. Ta progression est enregistrée automatiquement.`
    : "Mode <strong>Invité</strong>. Choisis un <strong>pseudo</strong> et un <strong>mot de passe</strong> (sans e-mail) pour créer ou retrouver ton compte.";
}

function closeAccountModal() {
  document.getElementById("accountModal").classList.remove("open");
}

// Connecté : une fiche joueur (et plus le formulaire de connexion)
function renderAccountProfile() {
  const box = document.getElementById("accountProfileView");
  const keys = Object.keys(state.collection).filter(k => state.collection[k] > 0);
  const shinies = keys.filter(k => k.endsWith("_S")).length;
  let best = null;
  let bestPower = 0;
  let upgraded = 0;
  for (const k of keys) {
    const c = cardKeyToCard(k);
    if (!c) continue;
    const p = getCardPower(c);
    if (p > bestPower) { bestPower = p; best = c; }
    if (getCardLevel(k) > 1) upgraded += 1;
  }
  const title = getDisplayTitle();
  const isAdmin = !!state.adminUnlocked;
  const cloud = DEMO_MODE
    ? "🧪 Profil de test : rien n'est envoyé sur ton vrai compte."
    : (cloudState.active ? "☁️ Sauvegarde en ligne active" : "☁️ Sauvegarde en ligne en attente");
  box.innerHTML = `
    <div class="acc-hero" style="${getBannerStyle(state.profile && state.profile.banner)}">
      <div class="acc-avatar">${avatarHTML(state.profile && state.profile.avatar, 64, state.profile && state.profile.avatarBg)}</div>
      <div class="acc-id">
        <strong>${escapeHTML(state.activeAccount || "")}</strong>
        <span class="acc-title">${escapeHTML(title)}${isAdmin ? ' <b class="acc-admin">ADMIN</b>' : ""}</span>
        <span class="acc-cloud">${escapeHTML(cloud)}</span>
      </div>
    </div>
    <div class="acc-stats">
      <div><strong>${formatNumber(keys.length)}</strong><span>cartes</span></div>
      <div><strong>${formatNumber(shinies)}</strong><span>Shinys</span></div>
      <div><strong>${formatNumber(upgraded)}</strong><span>améliorées</span></div>
      <div><strong>${formatNumber(state.coins)}</strong><span>pièces</span></div>
    </div>
    ${best ? `<div class="acc-best"><span>Ta carte la plus forte</span><strong>${escapeHTML(best.dex.name)}${best.shiny ? " ✨" : ""}</strong><em>⚔ ${bestPower}</em></div>` : ""}
    <div class="acc-actions">
      <button class="btn-primary btn-block" type="button" data-acc="profile">Voir mon profil</button>
      <div class="acc-row">
        <button class="btn-secondary" type="button" data-acc="binder">Mon classeur</button>
        <button class="btn-secondary" type="button" data-acc="avatar">Changer d'icône</button>
      </div>
      ${isAdmin ? '<button class="btn-secondary btn-block acc-admin-btn" type="button" data-acc="admin">🛡️ Espace admin</button>' : ""}
      <button class="btn-ghost btn-block acc-logout" type="button" data-acc="logout">Se déconnecter</button>
    </div>`;
  box.querySelectorAll("[data-acc]").forEach(b => b.addEventListener("click", () => {
    const what = b.dataset.acc;
    closeAccountModal();
    if (what === "logout") { document.getElementById("logoutAccountBtn").click(); return; }
    if (what === "avatar") { switchTab("profile"); setTimeout(() => { const a = document.getElementById("profileAvatarBtn"); if (a) a.click(); }, 120); return; }
    switchTab(what);
  }));
}

document.getElementById("openAccountModalBtn").addEventListener("click", () => {
  renderAccountBadge();
  const logged = !!state.activeAccount;
  document.getElementById("accountModalTitle").textContent = logged ? "Mon compte" : "Connexion";
  document.getElementById("accountProfileView").hidden = !logged;
  document.getElementById("accountLoginView").hidden = logged;
  if (logged) {
    renderAccountProfile();
  } else {
    document.getElementById("accountPseudoInput").value = "";
    document.getElementById("accountPasswordInput").value = "";
  }
  document.getElementById("accountModal").classList.add("open");
  if (!logged) setTimeout(() => document.getElementById("accountPseudoInput").focus(), 60);
});

document.getElementById("closeAccountModalBtn").addEventListener("click", closeAccountModal);
document.getElementById("accountModal").addEventListener("click", e => {
  if (e.target.id === "accountModal") closeAccountModal();
});

// ---------- Connexion / création ----------
function finishLogin(key, record, profile, message) {
  const vault = loadAccountsVault();
  vault[key] = record;
  saveAccountsVault(vault);
  cloudState.active = !!record.cloudHash;
  loadProfileIntoState(profile, record.pseudo);
  saveState();
  renderAll();
  closeAccountModal();
  showToast(message);
  if (DEMO_MODE) checkDemoAccess(); // site de démo : réservé aux testeurs
}

// Compte déjà présent sur cet appareil
async function loginKnownAccount(key, record, pw, cloudHash) {
  let ok = await checkLocalPassword(record, pw);
  let profile = record.profile || {};

  // Mot de passe différent de celui de l'appareil : il a peut-être été changé
  // (par un admin, via Discord ou sur un autre appareil). On demande au serveur.
  if (!ok) {
    const r = await cloudCall("tcg_login", { p_key: key, p_hash: cloudHash });
    const status = r.ok && r.data ? r.data.status : null;
    if (status === "locked") {
      showToast("Trop d'essais sur ce compte. Réessaie dans quelques minutes.");
      return;
    }
    if (status === "ok") {
      ok = true;
      await setLocalPassword(record, pw);
      // La sauvegarde en ligne fait foi ; on garde aussi les cartes présentes sur l'appareil
      const cloudSnap = r.data.data || {};
      const collection = Object.assign({}, profile.collection);
      mergeCollectionMaps(collection, cloudSnap.collection);
      profile = Object.assign({}, cloudSnap, { collection });
    }
  }

  if (!ok) {
    loginLimiter.fail();
    showToast("Mot de passe incorrect pour ce pseudo.");
    return;
  }
  loginLimiter.reset();
  record.cloudHash = cloudHash;
  finishLogin(key, record, profile, `Bon retour, ${record.pseudo} !`);
  cloudAfterLogin(key, cloudHash); // récupère les cartes du compte en ligne et vérifie l'accès admin
}

// Compte inconnu sur cet appareil : on le retrouve en ligne, sinon on le crée
async function loginOrCreateOnline(key, pseudo, pw, cloudHash) {
  const r = await cloudCall("tcg_login", { p_key: key, p_hash: cloudHash });
  const status = r.ok && r.data ? r.data.status : null;

  if (status === "ok") {
    const record = { pseudo: r.data.pseudo || pseudo, cloudHash };
    await setLocalPassword(record, pw);
    finishLogin(key, record, r.data.data || {}, `☁️ Compte retrouvé ! Bon retour, ${record.pseudo} !`);
    verifyAdmin();
    return;
  }
  if (status === "bad_password") {
    loginLimiter.fail();
    showToast("Ce pseudo existe déjà avec un autre mot de passe.");
    return;
  }
  if (status === "locked") {
    showToast("Trop d'essais sur ce compte. Réessaie dans quelques minutes.");
    return;
  }
  if (status !== "not_found") {
    // Pas de compte « seulement sur l'appareil » : il serait perdu en changeant de téléphone
    showToast("Connexion au serveur impossible. Vérifie ta connexion internet et réessaie.");
    return;
  }

  // Nouveau compte
  if (!PSEUDO_RE.test(pseudo)) {
    showToast("Pseudo invalide : 2 à 24 caractères (lettres, chiffres, espace, _ - .).");
    return;
  }
  if (pw.length < 6) {
    showToast("Le mot de passe doit faire au moins 6 caractères.");
    return;
  }
  const reg = await cloudCall("tcg_register", { p_key: key, p_pseudo: pseudo, p_hash: cloudHash, p_data: exportPlayerSnapshot() });
  if (!reg.ok || reg.data !== "ok") {
    showToast(reg.ok && reg.data === "exists"
      ? "Ce pseudo vient d'être pris, choisis-en un autre."
      : "Création du compte impossible pour l'instant. Réessaie dans un moment.");
    return;
  }
  const record = { pseudo, cloudHash };
  await setLocalPassword(record, pw);
  finishLogin(key, record, exportPlayerSnapshot(), `Compte créé pour ${pseudo} ! ☁️ Sauvegarde en ligne activée.`);
}

document.getElementById("loginOrRegisterBtn").addEventListener("click", async () => {
  if (loginBusy) return;
  if (DEMO_MODE) { demoLogin(); return; } // site de test : connexion séparée (voir demo.js)
  if (state.testProfile) {
    showToast("Quitte d'abord le profil de test (bouton 🧪 Démo).");
    return;
  }
  const wait = loginLimiter.secondsLeft();
  if (wait > 0) {
    showToast(`Trop d'essais. Réessaie dans ${wait} s.`);
    return;
  }
  if (!CAN_STRONG_HASH) {
    showToast("Connexion impossible : ouvre le site en HTTPS.");
    return;
  }

  const pseudo = (document.getElementById("accountPseudoInput").value || "").trim();
  const pw = document.getElementById("accountPasswordInput").value || "";
  if (pseudo.length < 2) { showToast("Entre un pseudo (2 caractères minimum)."); return; }
  if (!pw) { showToast("Entre ton mot de passe."); return; }

  const key = pseudo.toLowerCase();
  if (state.activeAccount && state.activeAccount.toLowerCase() !== key) {
    showToast("Déconnecte-toi d'abord pour changer de compte.");
    return;
  }

  const loginBtn = document.getElementById("loginOrRegisterBtn");
  const label = loginBtn.textContent;
  loginBusy = true;
  loginBtn.disabled = true;
  loginBtn.textContent = "Un instant…";
  try {
    const cloudHash = await cloudDeriveHash(pseudo, pw);
    const record = loadAccountsVault()[key];
    if (record) await loginKnownAccount(key, record, pw, cloudHash);
    else await loginOrCreateOnline(key, pseudo, pw, cloudHash);
  } catch (e) {
    showToast("Erreur pendant la connexion, réessaie.");
  } finally {
    loginBusy = false;
    loginBtn.disabled = false;
    loginBtn.textContent = label;
  }
});

// ---------- Déconnexion ----------
document.getElementById("logoutAccountBtn").addEventListener("click", () => {
  if (DEMO_MODE) { demoLogout(); return; }
  if (!state.activeAccount) {
    showToast("Tu es déjà en mode Invité.");
    return;
  }
  clearTimeout(accountSyncTimer);
  syncActiveAccountSave();
  // Le compte reste enregistré (appareil + en ligne) ; on repart d'un invité vide
  // pour que les cartes, boosters et pièces ne soient pas dupliqués.
  const keepFree = state.hourlyFree;
  const keepHour = state.boosterHour;
  state = createDefaultState();
  state.coins = 0;
  state.hourlyFree = keepFree;
  state.boosterHour = keepHour;
  cloudState.active = false;
  cloudState.pulled = false;
  saveState();
  renderAll();
  showToast("Déconnecté (mode Invité).");
});
