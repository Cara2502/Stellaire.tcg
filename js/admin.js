// ============================================================
// Stellaire TCG — Onglet Admin
// Visible seulement pour les comptes admins (cara25, ronflex), APRÈS
// confirmation par Supabase (pseudo + mot de passe). La vraie protection
// est côté base : chaque fonction admin revérifie le compte.
// Contient : statistiques, liste des joueurs, mot de passe oublié,
// maintenance (voir cloud.js) et outils de test.
// ============================================================

// Doit correspondre à la liste dans la fonction Supabase est_admin
const ADMIN_PSEUDOS = ["cara25", "ronflex"];

let adminCheckBusy = false;
let adminPlayers = [];

function isAdminAccount() {
  return !!(state.activeAccount && !state.testProfile && ADMIN_PSEUDOS.indexOf(state.activeAccount.toLowerCase()) !== -1);
}

// Demande les statistiques à Supabase : { ok: true, data } seulement pour un admin confirmé
async function fetchAdminStats() {
  const cred = getActiveCloudCredentials();
  if (!isAdminAccount() || !cred) return { ok: false };
  const r = await cloudCall("admin_stats", { p_key: cred.key, p_hash: cred.hash });
  return r.ok && r.data && r.data.status === "ok" ? { ok: true, data: r.data } : { ok: false };
}

// Affiche l'onglet Admin si Supabase confirme que le compte connecté est admin
async function verifyAdmin() {
  if (adminCheckBusy) return;
  if (!isAdminAccount()) {
    setAdminUnlocked(false);
    return;
  }
  adminCheckBusy = true;
  try {
    setAdminUnlocked((await fetchAdminStats()).ok);
  } finally {
    adminCheckBusy = false;
  }
}

function setAdminUnlocked(on) {
  if (!!state.adminUnlocked === !!on) return;
  state.adminUnlocked = !!on; // jamais enregistré dans la sauvegarde
  applyMaintenance();
  renderStats();
}

// Compte une visite par navigateur et par jour (jamais sur le site de démo)
function countVisit() {
  if (DEMO_MODE) return;
  const today = getTodayKey();
  try {
    if (localStorage.getItem("stellaire_visit_day") === today) return;
    localStorage.setItem("stellaire_visit_day", today);
  } catch (e) { return; }
  cloudCall("compter_visite", {});
}

// ---------- Statistiques ----------
function timeAgo(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "jamais";
  const min = Math.floor(ms / 60000);
  if (min < 2) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "hier" : `il y a ${d} jours`;
}

async function renderAdminTab() {
  if (!state.adminUnlocked) {
    switchTab("boosters");
    return;
  }
  const box = document.getElementById("adminStatsBox");
  box.innerHTML = '<p class="panel-desc">Chargement…</p>';
  const res = await fetchAdminStats();
  if (!res.ok) {
    box.innerHTML = '<p class="panel-desc">Statistiques indisponibles : reconnecte-toi avec ton mot de passe.</p>';
    return;
  }
  const d = res.data;
  const tiles = [
    ["Visites aujourd'hui", d.visites_jour],
    ["Visites (7 jours)", d.visites_7j],
    ["Visites (30 jours)", d.visites_30j],
    ["Comptes", d.comptes],
    ["Actifs (24 h)", d.actifs_jour],
    ["Actifs (7 jours)", d.actifs_7j],
    ["Comptes liés à Discord", d.discord_lies],
    ["Joueurs Étoile (semaine)", d.etoile_joueurs]
  ];

  // Petit graphique des visites des 14 derniers jours
  const days = Array.isArray(d.visites_par_jour) ? d.visites_par_jour.slice(-14) : [];
  const max = Math.max(1, ...days.map(x => Number(x.n) || 0));
  const bars = days.map(x => {
    const n = Number(x.n) || 0;
    const label = String(x.jour || "").slice(5).split("-").reverse().join("/");
    return `<div class="visit-bar" title="${escapeHTML(label)} : ${n} visite(s)"><span class="visit-bar-value">${n}</span><span class="visit-bar-fill" style="height:${Math.round((n / max) * 100)}%"></span><span class="visit-bar-label">${escapeHTML(label)}</span></div>`;
  }).join("");

  box.innerHTML = `
    <div class="stats-grid">${tiles.map(([label, v]) => `<div class="stat-tile"><strong>${formatNumber(Number(v) || 0)}</strong><span>${escapeHTML(label)}</span></div>`).join("")}</div>
    <h3 class="panel-subtitle">Visites des 14 derniers jours</h3>
    ${days.length ? `<div class="visit-chart">${bars}</div>` : '<p class="panel-desc">Pas encore de visites enregistrées.</p>'}
    <p class="panel-desc" style="margin-top:10px;">Plus de détails (pays, appareils) : onglet Analytics du projet sur Vercel.</p>
  `;

  adminPlayers = Array.isArray(d.joueurs) ? d.joueurs : [];
  renderAdminPlayers();
  loadTesters();
}

function renderAdminPlayers() {
  const list = document.getElementById("adminPlayersList");
  const q = (document.getElementById("adminPlayerSearch").value || "").trim().toLowerCase();
  const players = adminPlayers.filter(p => !q || String(p.pseudo || "").toLowerCase().includes(q));
  document.getElementById("adminPlayersCount").textContent = `${adminPlayers.length} compte${adminPlayers.length > 1 ? "s" : ""}`;

  list.innerHTML = "";
  if (!players.length) {
    list.innerHTML = `<p class="panel-desc">${q ? "Aucun joueur ne correspond." : "Aucun compte pour l'instant."}</p>`;
    return;
  }
  for (const p of players) {
    const pseudo = String(p.pseudo || "");
    const badges = [
      ADMIN_PSEUDOS.indexOf(pseudo.toLowerCase()) !== -1 ? '<span class="player-badge admin">admin</span>' : "",
      p.discord ? '<span class="player-badge">Discord</span>' : "",
      p.bloque ? '<span class="player-badge locked">bloqué 10 min</span>' : ""
    ].join("");
    const row = document.createElement("div");
    row.className = "list-row player-row";
    row.innerHTML = `
      <div>
        <strong>${escapeHTML(pseudo)}</strong><span class="player-badges">${badges}</span>
        <div class="panel-desc">${Number(p.cartes) || 0} cartes • ${Number(p.shinys) || 0} Shinys • actif ${escapeHTML(timeAgo(p.derniere_activite))}</div>
      </div>
      <button class="btn-secondary icon-btn" type="button" title="Nouveau mot de passe" aria-label="Nouveau mot de passe pour ${escapeHTML(pseudo)}">🔑</button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      document.getElementById("adminResetPseudo").value = pseudo;
      const pw = document.getElementById("adminResetPassword");
      pw.focus();
      pw.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    list.appendChild(row);
  }
}

document.getElementById("refreshStatsBtn").addEventListener("click", renderAdminTab);
document.getElementById("adminPlayerSearch").addEventListener("input", renderAdminPlayers);

// ---------- Testeurs du site de démo ----------
let adminTesters = [];

async function loadTesters() {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const r = await cloudCall("admin_testeurs", { p_key: cred.key, p_hash: cred.hash });
  adminTesters = r.ok && r.data && Array.isArray(r.data.testeurs) ? r.data.testeurs : [];
  renderTesters();
}

function renderTesters() {
  const list = document.getElementById("adminTestersList");
  document.getElementById("adminTestersCount").textContent = `${adminTesters.length} testeur${adminTesters.length > 1 ? "s" : ""}`;
  list.innerHTML = "";
  if (!adminTesters.length) {
    list.innerHTML = '<p class="panel-desc">Aucun testeur pour l\'instant : seuls les admins peuvent entrer sur la démo.</p>';
    return;
  }
  for (const t of adminTesters) {
    const pseudo = String(t.pseudo || "");
    const row = document.createElement("div");
    row.className = "list-row player-row";
    row.innerHTML = `
      <div>
        <strong>🧪 ${escapeHTML(pseudo)}</strong>
        <div class="panel-desc">Nommé par ${escapeHTML(String(t.ajoute_par || "?"))} • ${escapeHTML(timeAgo(t.ajoute_le))}</div>
      </div>
      <button class="btn-secondary" type="button">Retirer</button>
    `;
    row.querySelector("button").addEventListener("click", () => changeTester("admin_testeur_retirer", pseudo));
    list.appendChild(row);
  }
}

async function changeTester(fn, pseudo) {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred || !pseudo) return;
  const r = await cloudCall(fn, { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase() });
  const adding = fn === "admin_testeur_ajouter";
  const messages = {
    ok: adding ? `🧪 ${pseudo} est maintenant testeur.` : `${pseudo} n'est plus testeur.`,
    not_found: `Aucun compte nommé « ${pseudo} » (il doit d'abord créer son compte).`,
    denied: "Reconnecte-toi avec ton compte admin."
  };
  showToast(r.ok ? (messages[r.data] || "Échec inattendu.") : "Serveur injoignable, réessaie.");
  if (r.ok && r.data === "ok") {
    if (adding) document.getElementById("adminTesterPseudo").value = "";
    loadTesters();
  }
}

document.getElementById("adminTesterAddBtn").addEventListener("click", () => {
  const pseudo = (document.getElementById("adminTesterPseudo").value || "").trim();
  if (pseudo.length < 2) { showToast("Entre le pseudo du joueur."); return; }
  changeTester("admin_testeur_ajouter", pseudo);
});

// ---------- Mot de passe oublié d'un joueur ----------
// Le nouveau mot de passe est transformé en empreinte ICI, dans le navigateur de l'admin :
// il n'est jamais envoyé ni enregistré en clair.
document.getElementById("adminResetPwdBtn").addEventListener("click", async () => {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const cible = (document.getElementById("adminResetPseudo").value || "").trim();
  const pwEl = document.getElementById("adminResetPassword");
  const pw = pwEl.value || "";
  if (cible.length < 2) { showToast("Entre le pseudo du joueur."); return; }
  if (pw.length < 6) { showToast("Le mot de passe doit faire au moins 6 caractères."); return; }

  const btn = document.getElementById("adminResetPwdBtn");
  btn.disabled = true;
  try {
    const r = await cloudCall("admin_reinitialiser_mdp", {
      p_key: cred.key, p_hash: cred.hash, p_cible: cible.toLowerCase(), p_nouveau_hash: await cloudDeriveHash(cible, pw)
    });
    const messages = {
      ok: `Mot de passe de « ${cible} » changé ! Envoie-le-lui en message privé.`,
      not_found: `Aucun compte nommé « ${cible} ».`,
      forbidden: "Ce compte n'est pas admin.",
      auth: "Ton propre mot de passe n'est plus valide : reconnecte-toi."
    };
    showToast(r.ok ? (messages[r.data] || "Échec inattendu.") : "Serveur injoignable, réessaie.");
    if (r.ok && r.data === "ok") pwEl.value = "";
  } finally {
    btn.disabled = false;
  }
});

// ---------- Outils de test (sur le compte de l'admin) ----------
document.getElementById("adminBigPackBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  const pull = [];
  for (let i = 0; i < 10; i++) pull.push(rollBigPackCard(i));
  startFullscreenReveal(pull);
});

document.getElementById("adminGrantBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  state.boosters += 5;
  state.coins += 1000;
  saveState();
  renderAll();
  showToast("+5 boosters et +1 000 pièces ajoutés.");
});

// Fait comme si on était le lendemain (mini-jeux, coffre, combat, missions)
function resetDailyLimits() {
  state.minigameDay = null;
  state.missionDay = null;
  state.battleDay = null;
  state.shopDay = null;
  ensureAllResets(state);
  saveState();
  renderAll();
}

document.getElementById("adminResetMinigamesBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  resetDailyLimits();
  showToast("Journée relancée : mini-jeux, combat et missions disponibles.");
});

document.getElementById("adminResetBtn").addEventListener("click", async () => {
  if (!state.adminUnlocked) return;
  if (!(await askConfirm("Effacer la sauvegarde de cet appareil ? Le compte en ligne n'est pas supprimé.", { confirmLabel: "Effacer", danger: true }))) return;
  state = createDefaultState();
  saveState();
  renderAll();
  switchTab("boosters");
  showToast("Sauvegarde de l'appareil effacée.");
});
