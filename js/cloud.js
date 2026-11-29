// ============================================================
// Stellaire TCG — Supabase
// Classement en ligne, sauvegarde en ligne, mode maintenance.
// ============================================================

// SUPABASE LEADERBOARD INTEGRATION (table: classement, cols: pseudo, cartes, shinys)
const SUPABASE_URL = "https://fswqpmseixnhsncgvkhx.supabase.co";
const SUPABASE_KEY = "sb_publishable_DcQRqgrPLANC1svMbtCJow_VF67KV3x";
const SUPABASE_TABLE = "classement";
let supabaseClient = null;
let cloudLeaderboardRows = [];
let isSyncingLeaderboard = false;

// Échappe % _ \ pour que le pseudo soit comparé tel quel (et ne puisse pas viser la ligne d'un autre joueur)
function escapeLikePattern(value) {
  return String(value).replace(/[\\%_]/g, ch => "\\" + ch);
}

function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  if (window.supabase && typeof window.supabase.createClient === "function") {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  }
  return supabaseClient;
}

function computeCurrentPlayerStats() {
  const keys = Object.keys(state.collection || {});
  const uniqueCount = keys.length;
  const totalCopies = keys.reduce((acc, k) => acc + Math.max(0, Number(state.collection[k]) || 0), 0);
  const shinyCount = keys.filter(k => k.endsWith("_S")).length;
  const pseudo = (state.activeAccount && String(state.activeAccount).trim())
    ? String(state.activeAccount).trim()
    : "Invité";
  return { pseudo, uniqueCount, totalCopies, shinyCount };
}

// Icône + titre visibles dans le classement. Les colonnes « avatar » et « titre » n'existent
// qu'après la mise à jour Supabase (supabase/mise-a-jour-2.0.sql) : avant, on ne les envoie pas.
let profileColumnsSupported = null;

function getPublicProfileFields() {
  if (profileColumnsSupported !== true) return {};
  return { avatar: state.profile.avatar || null, titre: getDisplayTitle() };
}

async function syncScoreToSupabase(forceStats = null) {
  const client = getSupabaseClient();
  if (!client || state.testProfile) return; // le profil de test (démo) n'écrit jamais dans la vraie base
  const stats = forceStats || computeCurrentPlayerStats();
  const pseudo = String(stats.pseudo || "").trim();
  if (!pseudo || pseudo === "Invité") return;
  if (pseudo.indexOf("*") !== -1) return; // "*" agit comme joker côté PostgREST : on évite de cibler d'autres lignes

  const cartesVal = Math.max(0, Number(stats.uniqueCount) || 0);
  const shinysVal = Math.max(0, Number(stats.shinyCount) || 0);

  try {
    const { data: existing, error: selErr } = await client
      .from(SUPABASE_TABLE)
      .select("id, pseudo, cartes, shinys")
      .ilike("pseudo", escapeLikePattern(pseudo))
      .limit(1);

    if (selErr) {
      console.warn("Supabase select error:", selErr.message);
      return;
    }

    if (existing && existing.length > 0) {
      const row = existing[0];
      const nextCartes = Math.max(Number(row.cartes) || 0, cartesVal);
      const nextShinys = Math.max(Number(row.shinys) || 0, shinysVal);
      const { error: updErr } = await client
        .from(SUPABASE_TABLE)
        .update(Object.assign({ cartes: nextCartes, shinys: nextShinys }, getPublicProfileFields()))
        .eq("id", row.id);
      if (updErr) console.warn("Supabase update error:", updErr.message);
    } else {
      const { error: insErr } = await client
        .from(SUPABASE_TABLE)
        .insert([Object.assign({ pseudo, cartes: cartesVal, shinys: shinysVal }, getPublicProfileFields())]);
      if (insErr) console.warn("Supabase insert error:", insErr.message);
    }
  } catch (err) {
    console.warn("Supabase sync exception:", err);
  }
}

// ============ SAUVEGARDE EN LIGNE DES COMPTES (Supabase : fonctions tcg_*, voir supabase-setup.sql) ============
const CLOUD_ITER = 120000;
const cloudState = { available: null, active: false, lastPush: 0, busy: false, retry: null };

async function cloudDeriveHash(pseudo, password) {
  const saltHex = bytesToHex(new TextEncoder().encode("stellaire-cloud-v1:" + pseudo.trim().toLowerCase()));
  return derivePasswordHash(password, saltHex, CLOUD_ITER);
}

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

function setCloudStatus() {
  const el = document.getElementById("cloudStatusText");
  if (!el) return;
  if (!state.activeAccount) {
    el.textContent = "☁️ Avec un compte, tes cartes sont aussi sauvegardées en ligne : tu les retrouves même après une mise à jour ou sur un autre appareil.";
  } else if (cloudState.available === false) {
    el.textContent = "☁️ Sauvegarde en ligne indisponible pour l'instant (compte enregistré sur cet appareil seulement).";
  } else if (cloudState.active) {
    el.textContent = "☁️ Sauvegarde en ligne active : tes cartes sont protégées.";
  } else {
    el.textContent = "☁️ Reconnecte-toi une fois avec ton mot de passe pour activer la sauvegarde en ligne.";
  }
}

function refreshCollectionMissions() {
  const keys = Object.keys(state.collection || {});
  updateMissionProgress("m-2", keys.length, true);
  updateMissionProgress("m-5", keys.length, true);
  updateMissionProgress("m-8", keys.filter(k => k.endsWith("_S")).length, true);
}

async function cloudPushSave() {
  if (!state.activeAccount || cloudState.busy || state.testProfile) return;
  const wait = 8000 - (Date.now() - cloudState.lastPush);
  if (wait > 0) {
    clearTimeout(cloudState.retry);
    cloudState.retry = setTimeout(cloudPushSave, wait);
    return;
  }
  const key = state.activeAccount.toLowerCase();
  const rec = loadAccountsVault()[key];
  if (!rec || !rec.cloudHash) return;
  cloudState.busy = true;
  try {
    const snap = exportPlayerSnapshot();
    let r = await cloudCall("tcg_save", { p_key: key, p_hash: rec.cloudHash, p_data: snap });
    if (r.ok && r.data === "not_found") {
      r = await cloudCall("tcg_register", { p_key: key, p_pseudo: state.activeAccount, p_hash: rec.cloudHash, p_data: snap });
    }
    cloudState.lastPush = Date.now();
    if (r.ok && (r.data === "bad_password" || r.data === "exists")) {
      const v2 = loadAccountsVault();
      if (v2[key]) { v2[key].cloudHash = null; saveAccountsVault(v2); }
      cloudState.active = false;
      showToast("Ce pseudo est déjà pris en ligne avec un autre mot de passe : sauvegarde en ligne désactivée.");
    }
  } finally {
    cloudState.busy = false;
    setCloudStatus();
  }
}

// Après une connexion sur un compte déjà présent sur l'appareil : récupère les cartes manquantes du cloud
async function cloudAfterLogin(key, hash) {
  if (!hash) return;
  const r = await cloudCall("tcg_login", { p_key: key, p_hash: hash });
  if (!r.ok) { setCloudStatus(); return; }
  const status = r.data && r.data.status;
  if (status === "ok") {
    cloudState.active = true;
    const clean = sanitizeState(r.data.data || {});
    let added = 0;
    for (const [k, n] of Object.entries(clean.collection)) {
      if (!state.collection[k]) { state.collection[k] = n; added += 1; }
    }
    if (added > 0) {
      refreshCollectionMissions();
      saveState();
      renderAll();
      showToast(`☁️ ${added} carte(s) récupérée(s) depuis ta sauvegarde en ligne !`);
    }
  } else if (status === "not_found") {
    cloudState.active = true;
    await cloudCall("tcg_register", { p_key: key, p_pseudo: state.activeAccount, p_hash: hash, p_data: exportPlayerSnapshot() });
  } else if (status === "bad_password") {
    const v = loadAccountsVault();
    if (v[key]) { v[key].cloudHash = null; saveAccountsVault(v); }
    cloudState.active = false;
    showToast("Ce pseudo existe déjà en ligne avec un autre mot de passe : sauvegarde en ligne non activée.");
  }
  setCloudStatus();
}

// ============ MODE MAINTENANCE (table site_config, piloté depuis l'onglet Admin) ============
const DEFAULT_MAINT_MSG = "Le site est en maintenance. On revient très vite !";
let maintenance = { on: false, message: "" };

function applyMaintenance() {
  const overlay = document.getElementById("maintOverlay");
  const banner = document.getElementById("maintBanner");
  const msgEl = document.getElementById("maintMessageText");
  const blocking = maintenance.on && !state.adminUnlocked;
  if (overlay) overlay.classList.toggle("open", blocking);
  if (banner) banner.classList.toggle("open", maintenance.on && !!state.adminUnlocked);
  if (msgEl) msgEl.textContent = maintenance.message || DEFAULT_MAINT_MSG;

  const pill = document.getElementById("maintStatusPill");
  const btn = document.getElementById("maintToggleBtn");
  if (pill) {
    pill.textContent = maintenance.on ? "Site en maintenance" : "Site ouvert";
    pill.className = "pill " + (maintenance.on ? "pill-red" : "pill-green");
  }
  if (btn) btn.textContent = maintenance.on ? "Désactiver la maintenance" : "Activer la maintenance";
}

async function pollMaintenance() {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    const { data, error } = await client.from("site_config").select("value").eq("key", "maintenance").maybeSingle();
    if (error || !data) return;
    const v = data.value || {};
    maintenance = { on: v.on === true, message: typeof v.message === "string" ? v.message.slice(0, 200) : "" };
    applyMaintenance();
  } catch (e) {}
}

document.getElementById("maintToggleBtn").addEventListener("click", async () => {
  if (!state.adminUnlocked) return;
  const client = getSupabaseClient();
  if (!client) { showToast("Connexion à la base impossible."); return; }
  const secret = document.getElementById("maintSecretInput").value || "";
  if (!secret) { showToast("Entre le mot de passe maintenance."); return; }
  const turnOn = !maintenance.on;
  const msg = (document.getElementById("maintMessageInput").value || "").trim().slice(0, 140);
  const btn = document.getElementById("maintToggleBtn");
  btn.disabled = true;
  try {
    const { data, error } = await client.rpc("set_maintenance", { p_secret: secret, p_on: turnOn, p_message: msg });
    if (error) { showToast("Échec : exécute d'abord supabase-setup.sql dans Supabase."); return; }
    if (data !== "ok") {
      showToast(data === "locked" ? "Trop d'essais, réessaie dans 10 minutes." : "Mot de passe maintenance refusé.");
      return;
    }
    maintenance = { on: turnOn, message: msg };
    applyMaintenance();
    showToast(turnOn ? "Maintenance ACTIVÉE : le site est fermé aux joueurs." : "Maintenance désactivée : le site est rouvert.");
  } finally {
    btn.disabled = false;
  }
});

async function fetchAndRenderCloudLeaderboard() {
  const client = getSupabaseClient();
  if (!client || isSyncingLeaderboard) return;
  isSyncingLeaderboard = true;
  try {
    const query = cols => client
      .from(SUPABASE_TABLE)
      .select(cols)
      .order("cartes", { ascending: false })
      .order("shinys", { ascending: false })
      .limit(50);

    // Avec icône et titre si la base est à jour, sinon comme avant
    let { data, error } = await query("id, pseudo, cartes, shinys, avatar, titre");
    if (error) {
      profileColumnsSupported = false;
      ({ data, error } = await query("id, pseudo, cartes, shinys"));
    } else {
      profileColumnsSupported = true;
    }

    if (!error && Array.isArray(data)) {
      cloudLeaderboardRows = data;
      renderLeaderboard();
    }
  } catch (err) {
    console.warn("Supabase fetch error:", err);
  } finally {
    isSyncingLeaderboard = false;
  }
}

function renderLeaderboard() {
  const listEl = document.getElementById("leaderboardList");
  const rankPill = document.getElementById("leaderboardPlayerRankPill");
  if (!listEl) return;

  const curStats = computeCurrentPlayerStats();
  const currentLabel = state.activeAccount || "Vous (Invité)";
  const entriesMap = new Map();

  // Populate from local vault first as fallback
  const vault = loadAccountsVault();
  for (const [lowerKey, accObj] of Object.entries(vault)) {
    const prof = (accObj && accObj.profile) || {};
    const col = prof.collection && typeof prof.collection === "object" ? prof.collection : {};
    const displayPseudo = (accObj && accObj.pseudo) || lowerKey;
    const keys = Object.keys(col);
    const uCount = keys.length;
    const tCopies = keys.reduce((acc, k) => acc + Math.max(0, Number(col[k]) || 0), 0);
    const sCount = keys.filter(k => k.endsWith("_S")).length;
    entriesMap.set(displayPseudo.toLowerCase(), {
      name: displayPseudo,
      uniqueCount: uCount,
      totalCopies: tCopies,
      shinyCount: sCount,
      isYou: !!(state.activeAccount && displayPseudo.toLowerCase() === state.activeAccount.toLowerCase())
    });
  }

  // Merge cloud rows from Supabase table `classement`
  if (Array.isArray(cloudLeaderboardRows)) {
    for (const row of cloudLeaderboardRows) {
      const pName = String(row.pseudo || "").trim();
      if (!pName) continue;
      const keyLower = pName.toLowerCase();
      const isYou = !!(state.activeAccount && keyLower === state.activeAccount.toLowerCase());
      const prev = entriesMap.get(keyLower);
      entriesMap.set(keyLower, {
        name: pName,
        uniqueCount: isYou ? Math.max(curStats.uniqueCount, Number(row.cartes) || 0) : Number(row.cartes) || 0,
        totalCopies: isYou ? curStats.totalCopies : (prev ? prev.totalCopies : 0),
        shinyCount: isYou ? Math.max(curStats.shinyCount, Number(row.shinys) || 0) : Number(row.shinys) || 0,
        avatar: typeof row.avatar === "string" && isValidCardKey(row.avatar) ? row.avatar : null,
        title: typeof row.titre === "string" && isKnownTitle(row.titre) ? row.titre : null,
        isYou
      });
    }
  }

  // Ensure current player is always represented
  const curKeyLower = state.activeAccount ? state.activeAccount.toLowerCase() : "__guest__";
  if (state.activeAccount) {
    const existingYou = entriesMap.get(curKeyLower);
    entriesMap.set(curKeyLower, {
      name: state.activeAccount,
      uniqueCount: Math.max(curStats.uniqueCount, existingYou ? existingYou.uniqueCount : 0),
      totalCopies: curStats.totalCopies,
      shinyCount: Math.max(curStats.shinyCount, existingYou ? existingYou.shinyCount : 0),
      avatar: state.profile.avatar,
      title: getDisplayTitle(),
      isYou: true
    });
  } else {
    entriesMap.set(curKeyLower, {
      name: currentLabel,
      uniqueCount: curStats.uniqueCount,
      totalCopies: curStats.totalCopies,
      shinyCount: curStats.shinyCount,
      avatar: state.profile.avatar,
      title: null,
      isYou: true
    });
  }

  const entries = Array.from(entriesMap.values());
  for (const e of entries) {
    e.uniqueCount = clampInt(e.uniqueCount, 0, 2050, 0);
    e.shinyCount = clampInt(e.shinyCount, 0, 1025, 0);
    e.totalCopies = clampInt(e.totalCopies, 0, 1000000, 0);
  }
  entries.sort((a, b) => {
    if (b.uniqueCount !== a.uniqueCount) return b.uniqueCount - a.uniqueCount;
    if (b.shinyCount !== a.shinyCount) return b.shinyCount - a.shinyCount;
    return b.totalCopies - a.totalCopies;
  });

  const yourIndex = entries.findIndex(e => e.isYou);
  if (rankPill) {
    rankPill.textContent = `Votre rang : #${yourIndex >= 0 ? yourIndex + 1 : 1} / ${entries.length}`;
  }

  listEl.innerHTML = "";
  entries.forEach((entry, idx) => {
    const row = document.createElement("div");
    row.className = "list-row";
    const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
    const copiesText = entry.totalCopies > 0
      ? ` • <strong>${entry.totalCopies}</strong> exemplaires au total`
      : "";
    row.innerHTML = `
      <div class="lb-player">
        ${avatarHTML(entry.avatar, 38)}
        <div>
        <strong>${medal} ${escapeHTML(entry.name)}${entry.isYou ? " <span style='color:var(--accent-cyan)'>(Vous)</span>" : ""}</strong>
        ${entry.title ? `<div class="lb-title">${escapeHTML(entry.title)}</div>` : ""}
        <div class="panel-desc">
          <strong style="color:var(--accent-gold)">${entry.uniqueCount}</strong> cartes différentes / 2050 •
          <strong>${entry.shinyCount}</strong> Shinys${copiesText}
        </div>
        </div>
      </div>
      <span class="pill ${idx === 0 ? "pill-gold" : "pill-cyan"}">${entry.uniqueCount} cartes</span>
    `;
    listEl.appendChild(row);
  });
}
