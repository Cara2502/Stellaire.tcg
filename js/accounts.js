// ============================================================
// Stellaire TCG — Comptes
// Comptes joueurs (pseudo + mot de passe), connexion, déconnexion.
// ============================================================

const ACCOUNTS_STORAGE_KEY = "stellaire_tcg_accounts_v1";

function hashPasswordSimple(pw) {
  let h = 2166136261;
  for (let i = 0; i < pw.length; i++) {
    h ^= pw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function loadAccountsVault() {
  // Objet sans prototype : un pseudo comme "__proto__" ou "constructor" ne peut rien casser.
  const vault = Object.create(null);
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") Object.assign(vault, parsed);
  } catch (e) {}
  return vault;
}

// --- Mots de passe : PBKDF2-SHA256 salé (les anciens comptes sont migrés à la prochaine connexion) ---
const PBKDF2_ITERATIONS = 150000;
const CAN_STRONG_HASH = !!(window.crypto && window.crypto.subtle && window.TextEncoder);
const PSEUDO_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.\-]{1,23}$/u;
const loginLimiter = createLimiter(5, 30000);
let loginBusy = false;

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

function saveAccountsVault(vault) {
  try {
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(vault));
  } catch (e) {}
}

function exportPlayerSnapshot() {
  return {
    boosters: state.boosters,
    hourlyFree: state.hourlyFree,
    boosterHour: state.boosterHour,
    coins: state.coins,
    collection: Object.assign({}, state.collection),
    binderPage: state.binderPage,
    lastPack: packForStorage(state.lastPack),
    missions: state.missions.map(m => ({ id: m.id, progress: m.progress, claimed: !!m.claimed })),
    minigameDay: state.minigameDay,
    starTriesUsed: state.starTriesUsed,
    seqTriesUsed: state.seqTriesUsed,   // avant : oubliés, ce qui permettait de rejouer en se reconnectant
    rainTriesUsed: state.rainTriesUsed,
    chestOpenedIndex: state.chestOpenedIndex,
    chestRewards: state.chestRewards,
    // Nouveautés 2.0
    packs: Object.assign({}, state.packs),
    shinyPackWeek: state.shinyPackWeek,
    teams: state.teams.map(t => ({ name: t.name, members: t.members.slice() })),
    activeTeam: state.activeTeam,
    battleDay: state.battleDay,
    battlesUsed: state.battlesUsed,
    weekKey: state.weekKey,
    quests: state.quests.map(q => ({ id: q.id, progress: q.progress, claimed: !!q.claimed })),
    stats: Object.assign({}, state.stats),
    achievementsClaimed: state.achievementsClaimed.slice(),
    profile: Object.assign({}, state.profile, { favorites: state.profile.favorites.slice() }),
    starWeek: Object.assign({}, state.starWeek),
    starRewardsClaimed: state.starRewardsClaimed.slice()
  };
}

function syncActiveAccountSave() {
  if (!state.activeAccount) return;
  const vault = loadAccountsVault();
  const key = state.activeAccount.toLowerCase();
  if (vault[key]) {
    vault[key].profile = exportPlayerSnapshot();
    saveAccountsVault(vault);
  }
  syncScoreToSupabase();
  cloudPushSave();
}

function renderAccountBadge() {
  setCloudStatus();
  const badge = document.getElementById("statAccountName");
  const statusEl = document.getElementById("accountStatusText");
  if (badge) {
    badge.textContent = state.testProfile ? "🧪 Testeur" : (state.activeAccount ? state.activeAccount : "Invité");
  }
  if (statusEl) {
    if (state.activeAccount) {
      statusEl.innerHTML = `Connecté en tant que <strong style="color:var(--accent-cyan)">${escapeHTML(state.activeAccount)}</strong>. Progression enregistrée automatiquement avec votre pseudo et mot de passe.`;
    } else {
      statusEl.innerHTML = `Mode <strong>Invité</strong> (sans adresse e-mail). Choisissez un <strong>pseudo</strong> et un <strong>mot de passe</strong> pour créer ou charger votre compte.`;
    }
  }
}


document.getElementById("openAccountModalBtn").addEventListener("click", () => {
  renderAccountBadge();
  document.getElementById("accountPseudoInput").value = state.activeAccount || "";
  document.getElementById("accountPasswordInput").value = "";
  document.getElementById("accountModal").classList.add("open");
  setTimeout(() => document.getElementById("accountPseudoInput").focus(), 60);
});

document.getElementById("closeAccountModalBtn").addEventListener("click", () => {
  document.getElementById("accountModal").classList.remove("open");
});

document.getElementById("accountModal").addEventListener("click", e => {
  if (e.target.id === "accountModal") e.target.classList.remove("open");
});

// Boosters spéciaux : on garde le plus grand stock des deux (comme pour les boosters classiques)
function mergePacksMax(a, b) {
  const out = Object.assign({}, b || {});
  for (const [id, n] of Object.entries(a || {})) out[id] = Math.max(Number(out[id]) || 0, Number(n) || 0);
  return out;
}

// Charge un profil (local ou cloud) dans l'état du jeu en fusionnant avec ce que l'invité avait déjà
function loadProfileIntoState(profile, displayPseudo) {
  const clean = sanitizeState(profile || {});
  const guest = state;
  const mergedCol = Object.assign({}, guest.collection || {});
  mergeCollectionMaps(mergedCol, clean.collection || {});
  const next = sanitizeState(Object.assign({}, clean, {
    activeAccount: displayPseudo,
    boosters: Math.max(Number(guest.boosters) || 0, clean.boosters),
    coins: Math.max(Number(guest.coins) || 0, clean.coins),
    collection: mergedCol,
    packs: mergePacksMax(guest.packs, clean.packs)
  }));
  next.adminUnlocked = false; // confirmé à nouveau par Supabase (verifyAdmin)
  ensureDailyMinigameReset(next);
  // Même heure : on garde le plus bas des deux (pas de boosters gratuits en double en changeant de compte)
  if (next.boosterHour === guest.boosterHour) {
    next.hourlyFree = Math.min(next.hourlyFree, Math.max(0, Number(guest.hourlyFree) || 0));
  }
  ensureHourlyBoosterReset(next);
  state = next;
  refreshCollectionMissions();
}

document.getElementById("loginOrRegisterBtn").addEventListener("click", async () => {
  if (loginBusy) return;
  if (state.testProfile) {
    showToast("Quitte d'abord le profil de test (bouton 🧪 Démo).");
    return;
  }
  const wait = loginLimiter.secondsLeft();
  if (wait > 0) {
    showToast(`Trop d'essais. Réessayez dans ${wait} s.`);
    return;
  }

  const pseudo = (document.getElementById("accountPseudoInput").value || "").trim();
  const pw = document.getElementById("accountPasswordInput").value || "";

  if (pseudo.length < 2) {
    showToast("Entrez un pseudo (2 caractères minimum).");
    return;
  }
  if (pw.length < 1) {
    showToast("Entrez un mot de passe.");
    return;
  }

  const vault = loadAccountsVault();
  const key = pseudo.toLowerCase();
  const account = vault[key];

  // Un compte connecté doit se déconnecter avant de changer de compte
  if (state.activeAccount && state.activeAccount.toLowerCase() !== key) {
    showToast("Déconnectez-vous d'abord pour changer de compte.");
    return;
  }

  const loginBtn = document.getElementById("loginOrRegisterBtn");
  const loginLabel = loginBtn.textContent;
  loginBusy = true;
  loginBtn.disabled = true;
  loginBtn.textContent = "Un instant…";
  try {
    let cloudHash = null;
    if (CAN_STRONG_HASH) {
      try { cloudHash = await cloudDeriveHash(pseudo, pw); } catch (e) { cloudHash = null; }
    }

    if (account) {
      let ok = false;
      try {
        if (account.algo === "pbkdf2") {
          if (!CAN_STRONG_HASH) {
            showToast("Connexion impossible : ouvrez le site en HTTPS.");
            return;
          }
          const h = await derivePasswordHash(pw, String(account.salt || ""), Number(account.iter) || PBKDF2_ITERATIONS);
          ok = constantTimeEqual(h, String(account.passwordHash || ""));
        } else {
          // Ancien format : vérifié puis migré automatiquement vers PBKDF2
          ok = constantTimeEqual(hashPasswordSimple(pw), String(account.passwordHash || ""));
          if (ok && CAN_STRONG_HASH) {
            const salt = randomSaltHex();
            account.passwordHash = await derivePasswordHash(pw, salt, PBKDF2_ITERATIONS);
            account.salt = salt;
            account.iter = PBKDF2_ITERATIONS;
            account.algo = "pbkdf2";
          }
        }
      } catch (e) {
        showToast("Erreur lors de la vérification du mot de passe.");
        return;
      }

      // Mot de passe différent de celui enregistré sur cet appareil : il a peut-être été
      // changé (par un admin, via Discord ou sur un autre appareil). On demande au serveur.
      if (!ok && cloudHash) {
        const r = await cloudCall("tcg_login", { p_key: key, p_hash: cloudHash });
        if (r.ok && r.data && r.data.status === "ok") {
          ok = true;
          if (CAN_STRONG_HASH) {
            const salt = randomSaltHex();
            account.passwordHash = await derivePasswordHash(pw, salt, PBKDF2_ITERATIONS);
            account.salt = salt;
            account.iter = PBKDF2_ITERATIONS;
            account.algo = "pbkdf2";
          }
          // La sauvegarde en ligne fait foi ; on garde aussi les cartes présentes sur l'appareil
          const cloudSnap = r.data.data || {};
          const mergedCol = Object.assign({}, (account.profile && account.profile.collection) || {});
          mergeCollectionMaps(mergedCol, cloudSnap.collection || {});
          account.profile = Object.assign({}, cloudSnap, { collection: mergedCol });
        } else if (r.ok && r.data && r.data.status === "locked") {
          showToast("Trop d'essais sur ce compte. Réessayez dans quelques minutes.");
          return;
        }
      }

      if (!ok) {
        loginLimiter.fail();
        showToast("Mot de passe incorrect pour ce pseudo.");
        return;
      }
      loginLimiter.reset();

      if (cloudHash) account.cloudHash = cloudHash;
      saveAccountsVault(vault);
      cloudState.active = !!account.cloudHash;
      loadProfileIntoState(account.profile || {}, account.pseudo || pseudo);
      saveState();
      renderAll();
      document.getElementById("accountModal").classList.remove("open");
      showToast(`Bon retour, ${state.activeAccount} !`);
      cloudAfterLogin(key, account.cloudHash || null);
    } else {
      if (!PSEUDO_RE.test(pseudo)) {
        showToast("Pseudo invalide : 2 à 24 caractères (lettres, chiffres, espace, _ - .).");
        return;
      }
      if (pw.length < 6) {
        showToast("Entrez un mot de passe (6 caractères minimum).");
        return;
      }

      // Compte inconnu sur cet appareil : on regarde d'abord s'il existe en ligne (récupération après perte)
      let cloudProfile = null;
      let cloudPseudo = pseudo;
      if (cloudHash) {
        const r = await cloudCall("tcg_login", { p_key: key, p_hash: cloudHash });
        const st = r.ok && r.data ? r.data.status : null;
        if (st === "ok") {
          cloudProfile = r.data.data || {};
          cloudPseudo = r.data.pseudo || pseudo;
        } else if (st === "bad_password") {
          loginLimiter.fail();
          showToast("Ce pseudo existe déjà avec un autre mot de passe.");
          return;
        } else if (st === "locked") {
          showToast("Trop d'essais sur ce compte. Réessayez dans quelques minutes.");
          return;
        }
      }

      const record = { pseudo: cloudPseudo };
      if (CAN_STRONG_HASH) {
        const salt = randomSaltHex();
        record.passwordHash = await derivePasswordHash(pw, salt, PBKDF2_ITERATIONS);
        record.salt = salt;
        record.iter = PBKDF2_ITERATIONS;
        record.algo = "pbkdf2";
      } else {
        record.passwordHash = hashPasswordSimple(pw);
        record.algo = "fnv";
      }
      if (cloudHash) record.cloudHash = cloudHash;

      if (cloudProfile) {
        record.profile = cloudProfile;
        vault[key] = record;
        saveAccountsVault(vault);
        cloudState.active = true;
        loadProfileIntoState(cloudProfile, cloudPseudo);
        saveState();
        renderAll();
        verifyAdmin();
        document.getElementById("accountModal").classList.remove("open");
        showToast(`☁️ Compte retrouvé ! Bon retour, ${cloudPseudo} !`);
      } else {
        record.profile = exportPlayerSnapshot();
        vault[key] = record;
        saveAccountsVault(vault);
        state.activeAccount = pseudo;
        saveState();
        renderAll();
        document.getElementById("accountModal").classList.remove("open");
        showToast(`Compte créé pour ${pseudo} !`);
        if (cloudHash) {
          const r = await cloudCall("tcg_register", { p_key: key, p_pseudo: pseudo, p_hash: cloudHash, p_data: exportPlayerSnapshot() });
          if (r.ok && r.data === "ok") {
            cloudState.active = true;
            showToast("☁️ Sauvegarde en ligne activée !");
          } else if (r.ok && r.data === "exists") {
            const v2 = loadAccountsVault();
            if (v2[key]) { v2[key].cloudHash = null; saveAccountsVault(v2); }
            showToast("Ce pseudo est déjà pris en ligne : reconnectez-vous avec le bon mot de passe.");
          } else {
            showToast("Compte créé sur cet appareil (sauvegarde en ligne indisponible pour l'instant).");
          }
        }
        setCloudStatus();
      }
    }
  } finally {
    loginBusy = false;
    loginBtn.disabled = false;
    loginBtn.textContent = loginLabel;
  }
});

document.getElementById("logoutAccountBtn").addEventListener("click", () => {
  if (!state.activeAccount) {
    showToast("Vous êtes déjà en mode Invité.");
    return;
  }
  clearTimeout(accountSyncTimer);
  syncActiveAccountSave();
  // Le compte reste enregistré (appareil + en ligne) ; on repart d'un invité vide
  // pour que les cartes, boosters et pièces ne soient pas dupliqués.
  const keepFree = state.hourlyFree;
  const keepHour = state.boosterHour;
  state = createDefaultState();
  state.boosters = 0;
  state.coins = 0;
  state.hourlyFree = keepFree;
  state.boosterHour = keepHour;
  cloudState.active = false;
  saveState();
  renderAll();
  showToast("Déconnecté (mode Invité).");
});

const rescueBtn = document.getElementById("rescueCardsBtn");
if (rescueBtn) {
  rescueBtn.addEventListener("click", () => {
    const count = rescueAllLocalCards();
    saveState();
    renderAll();
    const totalCards = Object.keys(state.collection || {}).length;
    if (count > 0) {
      showToast(`${count} entrée(s) récupérée(s) (${totalCards} cartes au total) !`);
    } else {
      showToast(`Classeur vérifié : ${totalCards} carte(s) présente(s).`);
    }
  });
}
