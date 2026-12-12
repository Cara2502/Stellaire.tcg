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
  // Sur la démo, on joue toujours avec un profil de test : l'admin garde son onglet
  return !!(state.activeAccount && (DEMO_MODE || !state.testProfile) && ADMIN_PSEUDOS.indexOf(state.activeAccount.toLowerCase()) !== -1);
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
  if (!document.querySelector('#view-admin .adm-pane[data-adm="styles"]').hidden) renderStyleLab();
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

let adminPlayerSort = "recent";

function adminInitialColor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 62%)`;
}

function renderAdminPlayers() {
  const list = document.getElementById("adminPlayersList");
  const q = (document.getElementById("adminPlayerSearch").value || "").trim().toLowerCase();
  const players = adminPlayers.filter(p => !q || String(p.pseudo || "").toLowerCase().includes(q));
  const nbTesters = adminTesters.length;
  document.getElementById("adminPlayersCount").textContent = `${adminPlayers.length} compte${adminPlayers.length > 1 ? "s" : ""}`
    + (nbTesters ? ` • ${nbTesters} testeur${nbTesters > 1 ? "s" : ""}` : "");

  const sorters = {
    recent: (a, b) => new Date(b.derniere_activite || 0) - new Date(a.derniere_activite || 0),
    cartes: (a, b) => (Number(b.cartes) || 0) - (Number(a.cartes) || 0),
    shinys: (a, b) => (Number(b.shinys) || 0) - (Number(a.shinys) || 0),
    alertes: (a, b) => (Number(b.alertes) || 0) - (Number(a.alertes) || 0),
    nom: (a, b) => String(a.pseudo).localeCompare(String(b.pseudo), "fr")
  };
  players.sort(sorters[adminPlayerSort] || sorters.recent);
  document.querySelectorAll("#adminPlayerSort [data-sort]").forEach(b => b.classList.toggle("active", b.dataset.sort === adminPlayerSort));

  list.innerHTML = "";
  if (!players.length) {
    list.innerHTML = `<p class="panel-desc">${q ? "Aucun joueur ne correspond." : "Aucun compte pour l'instant."}</p>`;
    return;
  }
  const testerKeys = new Set(adminTesters.map(t => String(t.pseudo || "").toLowerCase()));
  for (const p of players) {
    const pseudo = String(p.pseudo || "");
    const isTester = testerKeys.has(pseudo.toLowerCase());
    const badges = [
      ADMIN_PSEUDOS.indexOf(pseudo.toLowerCase()) !== -1 ? '<span class="player-badge admin">admin</span>' : "",
      isTester ? '<span class="player-badge tester">🧪 testeur</span>' : "",
      p.discord ? '<span class="player-badge">Discord</span>' : "",
      p.bloque ? '<span class="player-badge locked">bloqué</span>' : "",
      Number(p.alertes) > 0 ? `<span class="player-badge locked" title="Gros gain de cartes d'un coup (30 derniers jours) : à vérifier">⚠️ ${Number(p.alertes)}</span>` : ""
    ].join("");
    const row = document.createElement("button");
    row.type = "button";
    row.className = "adm-player";
    row.innerHTML = `
      <span class="adm-player-av" style="--c:${adminInitialColor(pseudo)}">${escapeHTML(pseudo.slice(0, 1).toUpperCase())}</span>
      <span class="adm-player-main">
        <span class="adm-player-name"><strong>${escapeHTML(pseudo)}</strong>${badges}</span>
        <small>🃏 ${formatNumber(Number(p.cartes) || 0)} • ✨ ${formatNumber(Number(p.shinys) || 0)} • ${escapeHTML(timeAgo(p.derniere_activite))}</small>
      </span>
      <span class="adm-player-go" aria-hidden="true">›</span>`;
    row.addEventListener("click", () => openAdminPlayer(pseudo));
    list.appendChild(row);
  }
}

document.querySelectorAll("#adminPlayerSort [data-sort]").forEach(b => b.addEventListener("click", () => {
  adminPlayerSort = b.dataset.sort;
  renderAdminPlayers();
}));

document.getElementById("refreshStatsBtn").addEventListener("click", renderAdminTab);
document.getElementById("adminPlayerSearch").addEventListener("input", renderAdminPlayers);

// ---------- Sous-onglets de l'Admin ----------
function showAdminPane(name) {
  document.querySelectorAll("#adminTabs [data-adm]").forEach(b => b.classList.toggle("active", b.dataset.adm === name));
  document.querySelectorAll("#view-admin .adm-pane").forEach(p => { p.hidden = p.dataset.adm !== name; });
  if (name === "styles") renderStyleLab();
}

document.querySelectorAll("#adminTabs [data-adm]").forEach(b => b.addEventListener("click", () => showAdminPane(b.dataset.adm)));

// ---------- Atelier des styles (ressorties futures) ----------
const STYLE_LAB = { id: 25, shiny: false, level: 1, gallery: "fullart" };
const STYLE_GALLERY_IDS = [1, 4, 7, 25, 38, 94, 130, 143, 150, 197, 249, 282, 384, 448, 658, 778];

function styleLabCard(id, shiny) {
  const d = DEX.find(x => x.id === id);
  if (!d) return null;
  return { dex: d, shiny, rarity: shiny ? getShinyRarity(d) : d.normalRarity, key: `${id}_${shiny ? "S" : "N"}` };
}

function renderStyleLab() {
  const box = document.getElementById("styleLabCompare");
  if (!box) return;
  const card = styleLabCard(STYLE_LAB.id, STYLE_LAB.shiny);
  box.innerHTML = "";
  if (card) {
    for (const [style, label] of [["", "Halo (actuel)"], ["obsidienne", "Obsidienne (ancien)"], ["fullart", "Full Art"]]) {
      const col = document.createElement("figure");
      col.className = "style-lab-col";
      col.appendChild(buildCardElement(card, { ownedCount: 1, level: STYLE_LAB.level, noClick: true, eager: true, style }));
      const cap = document.createElement("figcaption");
      cap.textContent = label;
      col.appendChild(cap);
      box.appendChild(col);
    }
  }
  renderStylePreview();
}

function renderStylePreview() {
  const box = document.getElementById("stylePreview");
  if (!box) return;
  box.innerHTML = "";
  STYLE_GALLERY_IDS.forEach((id, i) => {
    const card = styleLabCard(id, i % 5 === 3);
    if (!card) return;
    const el = buildCardElement(card, { ownedCount: 1, level: 1 + (i % 6), noClick: true, style: STYLE_LAB.gallery });
    el.addEventListener("click", () => {
      STYLE_LAB.id = id;
      STYLE_LAB.shiny = card.shiny;
      document.getElementById("styleLabShiny").checked = card.shiny;
      renderStyleLab();
      document.querySelector(".style-lab").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    box.appendChild(el);
  });
  document.querySelectorAll("#stylePreviewTabs [data-style]").forEach(b => b.classList.toggle("active", b.dataset.style === STYLE_LAB.gallery));
}

document.querySelectorAll("#stylePreviewTabs [data-style]").forEach(b => b.addEventListener("click", () => {
  STYLE_LAB.gallery = b.dataset.style;
  renderStylePreview();
}));
document.getElementById("styleLabSearch").addEventListener("change", e => {
  const d = findPokemon(e.target.value);
  if (!d) { showToast("Pokémon introuvable."); return; }
  STYLE_LAB.id = d.id;
  e.target.value = "";
  renderStyleLab();
});
document.getElementById("styleLabRandom").addEventListener("click", () => {
  STYLE_LAB.id = DEX[Math.floor(Math.random() * DEX.length)].id;
  renderStyleLab();
});
document.getElementById("styleLabShiny").addEventListener("change", e => {
  STYLE_LAB.shiny = e.target.checked;
  renderStyleLab();
});
document.getElementById("styleLabLevel").addEventListener("input", e => {
  STYLE_LAB.level = Number(e.target.value) || 1;
  document.getElementById("styleLabLevelVal").textContent = STYLE_LAB.level;
  renderStyleLab();
});

// ---------- Testeurs du site de démo ----------
// On nomme / retire un testeur directement depuis la liste des joueurs (badge « 🧪 testeur »).
let adminTesters = [];

async function loadTesters() {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const r = await cloudCall("admin_testeurs", { p_key: cred.key, p_hash: cred.hash });
  adminTesters = r.ok && r.data && Array.isArray(r.data.testeurs) ? r.data.testeurs : [];
  renderAdminPlayers();
}

async function changeTester(fn, pseudo) {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred || !pseudo) return;
  const r = await cloudCall(fn, { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase() });
  const adding = fn === "admin_testeur_ajouter";
  const messages = {
    ok: adding ? `🧪 ${pseudo} est maintenant testeur.` : `${pseudo} n'est plus testeur.`,
    not_found: `Aucun compte nommé « ${pseudo} ».`,
    denied: "Reconnecte-toi avec ton compte admin."
  };
  showToast(r.ok ? (messages[r.data] || "Échec inattendu.") : "Serveur injoignable, réessaie.");
  await loadTesters();
}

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

// ============================================================
// Fiche d'un joueur (admins) : onglets Aperçu, Tirages, Collection,
// Donner, Compte. Les cadeaux / corrections passent par la boîte
// aux lettres (table cadeaux) et sont appliqués par le jeu du joueur.
// ============================================================
const ADMIN_RARITY_COLORS = {
  "Commune": "#b8bfd8", "Peu commune": "#3ccf8e", "Rare": "#4d8ff0", "Ultra Rare": "#b07cff",
  "Légendaire": "#ffcf4d", "Mythique": "#ff5f9a", "Shiny R": "#5fe0d0", "Shiny SR": "#7fd3ff",
  "Shiny UR": "#ffd36e", "Shiny Stellaire": "#ff8fd8"
};
// Plus le rang est grand, plus la carte est rare
const PF_RANK = ["Commune", "Peu commune", "Rare", "Ultra Rare", "Shiny R", "Légendaire", "Shiny SR", "Mythique", "Shiny UR", "Shiny Stellaire"];
const pfRank = c => Math.max(0, PF_RANK.indexOf(c.rarity)) + (c.shiny ? 0.5 : 0);

function pfDate(t) {
  const d = new Date(t);
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function pfPackName(id) {
  if (!id || id === "standard") return "Booster Standard";
  if (id === "outil") return "Outil admin / démo";
  try { return getPackInfo(id).name; } catch (e) { return id; }
}

// Petite tuile d'une carte (sprite + couleur de rareté)
function pfTile(key, opts = {}) {
  const isNew = /!$/.test(key);
  const k = key.replace(/!$/, "");
  const c = cardKeyToCard(k);
  if (!c) return "";
  const sub = opts.sub != null ? `<em>${opts.sub}</em>` : "";
  return `<button type="button" class="pf-tile${c.shiny ? " is-shiny" : ""}${pfRank(c) >= 5 ? " is-big" : ""}" data-key="${k}" style="--rc:${ADMIN_RARITY_COLORS[c.rarity] || "#ccc"}" title="${escapeHTML(c.dex.name)} • ${escapeHTML(c.rarity)}">
    ${isNew ? '<span class="pf-new">NEW</span>' : ""}
    <img src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="" loading="lazy" decoding="async" />
    <b>${escapeHTML(c.dex.name)}</b><small>${escapeHTML(c.rarity)}</small>${sub}</button>`;
}

// Historique : une entrée par ouverture. Les anciennes sauvegardes n'ont que dropLog (carte par carte) :
// on regroupe alors les cartes tirées au même moment.
function pfOpenings(d) {
  if (d.openLog && d.openLog.length) return d.openLog.slice().reverse();
  const groups = [];
  for (const x of (d.dropLog || [])) {
    const g = groups[groups.length - 1];
    if (g && g.t === x.t && g.s === x.s) g.c.push(x.k);
    else groups.push({ t: x.t, s: x.s, p: 1, c: [x.k], old: true });
  }
  return groups.reverse();
}

async function openAdminPlayer(pseudo, tab) {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const box = document.createElement("div");
  box.className = "pf";
  box.innerHTML = '<p class="panel-desc pf-loading">Chargement de la fiche…</p>';
  const close = openSheet({ content: box });
  const r = await cloudCall("admin_joueur", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase() });
  if (!r.ok || !r.data || r.data.status !== "ok") {
    box.innerHTML = `<p class="panel-desc pf-loading">${r.ok && r.data && r.data.status === "not_found"
      ? "Compte introuvable."
      : "Impossible de charger la fiche. Réessaie dans un instant."}</p>`;
    return;
  }
  renderAdminPlayer(box, r.data, close, tab);
}

function renderAdminPlayer(box, info, close, startTab) {
  const d = sanitizeState(info.data || {});
  const pseudo = String(info.pseudo || "");
  const reopen = tab => { close(); openAdminPlayer(pseudo, tab); };
  const keys = Object.keys(d.collection).filter(k => d.collection[k] > 0);
  const cards = keys.map(k => {
    const c = cardKeyToCard(k);
    if (!c) return null;
    const lvl = Math.min(MAX_CARD_LEVEL, Math.max(1, d.cardLevels[k] || 1));
    return Object.assign(c, { key: k, n: d.collection[k], lvl, power: getCardPower(c, lvl) });
  }).filter(Boolean);
  const shinies = cards.filter(c => c.shiny).length;
  const copies = cards.reduce((n, c) => n + c.n, 0);
  const dex = new Set(cards.map(c => c.dex.id)).size;
  const packs = Object.entries(d.packs).filter(([, n]) => n > 0);
  const openings = pfOpenings(d);
  const pending = (info.cadeaux || []).filter(g => !g.recu);
  const received = (info.cadeaux || []).filter(g => g.recu);
  const alerts = info.alertes || [];
  const banner = typeof getBannerStyle === "function" ? getBannerStyle(d.profile.banner) : "";
  const avatar = d.profile.avatar && cardKeyToCard(d.profile.avatar);
  const title = d.profile.title && (typeof isKnownTitle !== "function" || isKnownTitle(d.profile.title)) ? d.profile.title : "Dresseur";

  // Chance sur les dernières ouvertures
  const pulled = openings.flatMap(o => o.c.map(k => cardKeyToCard(k.replace(/!$/, ""))).filter(Boolean));
  const pulledShiny = pulled.filter(c => c.shiny).length;
  const pulledBig = pulled.filter(c => pfRank(c) >= 5).length;
  const best = pulled.slice().sort((a, b) => pfRank(b) - pfRank(a))[0];

  const badges = [
    ADMIN_PSEUDOS.indexOf(pseudo.toLowerCase()) !== -1 ? '<span class="player-badge admin">admin</span>' : "",
    info.testeur ? '<span class="player-badge tester">🧪 testeur</span>' : "",
    info.discord ? '<span class="player-badge">Discord</span>' : "",
    info.bloque ? '<span class="player-badge locked">bloqué 10 min</span>' : "",
    alerts.length ? `<span class="player-badge locked">⚠️ ${alerts.length} alerte${alerts.length > 1 ? "s" : ""}</span>` : ""
  ].join("");

  box.innerHTML = `
    <header class="pf-hero">
      <div class="pf-banner" style="${banner}"></div>
      <button type="button" class="pf-close" aria-label="Fermer">✕</button>
      <div class="pf-id">
        <span class="pf-avatar">${avatar ? `<img src="${getSpriteUrl(avatar.dex.id, avatar.shiny)}" alt="" />` : escapeHTML(pseudo.slice(0, 1).toUpperCase())}</span>
        <div class="pf-id-text">
          <h2>${escapeHTML(pseudo)}</h2>
          <span class="pf-title">${escapeHTML(title)}</span>
          <span class="pf-badges">${badges}</span>
        </div>
      </div>
      <p class="pf-seen">Dernière sauvegarde ${escapeHTML(timeAgo(info.maj))}${d.profile.bio ? ` • « ${escapeHTML(d.profile.bio)} »` : ""}</p>
    </header>

    <nav class="pf-tabs" role="tablist">
      <button type="button" data-tab="apercu">Aperçu</button>
      <button type="button" data-tab="tirages">Tirages <i>${openings.length}</i></button>
      <button type="button" data-tab="collection">Collection</button>
      <button type="button" data-tab="donner">Donner${pending.length ? ` <i>${pending.length}</i>` : ""}</button>
      <button type="button" data-tab="compte">Compte</button>
    </nav>

    <section class="pf-pane" data-pane="apercu">
      <div class="pf-stats">
        <div><strong>${formatNumber(d.coins)}</strong><span>🪙 pièces</span></div>
        <div><strong>${formatNumber(d.boosters + d.hourlyFree)}</strong><span>📦 boosters</span></div>
        <div><strong>${formatNumber(dex)}<small>/${TOTAL_DEX}</small></strong><span>Pokédex</span></div>
        <div><strong>${formatNumber(shinies)}</strong><span>✨ Shinys</span></div>
        <div><strong>${formatNumber(copies - cards.length)}</strong><span>doublons</span></div>
        <div><strong>${formatNumber(Object.keys(d.cardLevels).length)}</strong><span>améliorées</span></div>
        <div><strong>${formatNumber(d.stats.boostersOpened)}</strong><span>ouverts</span></div>
        <div><strong>${formatNumber(d.stats.battlesWon)}</strong><span>⚔ victoires</span></div>
      </div>
      ${packs.length ? `<h4 class="pf-h">Boosters spéciaux en stock</h4>
        <div class="pf-packs">${packs.map(([id, n]) => `<span class="pf-pack"><img src="${getPackImage(id)}" alt="" loading="lazy" /><b>×${n}</b><small>${escapeHTML(pfPackName(id).replace("Booster ", ""))}</small></span>`).join("")}</div>` : ""}
      ${pulled.length ? `<h4 class="pf-h">Chance (${openings.length} dernières ouvertures)</h4>
        <div class="pf-luck">
          <div><strong>${pulled.length}</strong><span>cartes tirées</span></div>
          <div><strong>${pulledShiny}</strong><span>Shinys (${Math.round((pulledShiny / pulled.length) * 1000) / 10} %)</span></div>
          <div><strong>${pulledBig}</strong><span>Légendaires et +</span></div>
          ${best ? `<div class="pf-luck-best" style="--rc:${ADMIN_RARITY_COLORS[best.rarity]}"><img src="${getSpriteUrl(best.dex.id, best.shiny)}" alt="" /><span>Meilleur tirage<br /><b>${escapeHTML(best.dex.name)}${best.shiny ? " ✨" : ""}</b></span></div>` : ""}
        </div>` : ""}
      <h4 class="pf-h">Ses cartes les plus fortes</h4>
      <div class="pf-best" id="pfBest"></div>
      ${alerts.length ? `<h4 class="pf-h">⚠️ Alertes de sauvegarde${alerts.length > 1 ? ` <button type="button" class="btn-ghost btn-small pf-h-btn" data-alert-all>Tout effacer</button>` : ""}</h4>
        <ul class="pf-list">${alerts.map(a => `<li><span><b>${escapeHTML(timeAgo(a.quand))}</b> : ${a.cartes_avant} → ${a.cartes_apres} cartes, ${a.shinys_avant} → ${a.shinys_apres} Shinys</span><button type="button" class="btn-ghost btn-small" data-alert="${escapeHTML(String(a.quand))}" aria-label="Effacer cette alerte">Vu ✓</button></li>`).join("")}</ul>` : ""}
    </section>

    <section class="pf-pane" data-pane="tirages" hidden>
      <div class="pf-filter" id="pfOpenFilter">
        <button type="button" data-f="all" class="active">Tout</button>
        <button type="button" data-f="big">Légendaires et +</button>
        <button type="button" data-f="shiny">Avec Shiny</button>
        <button type="button" data-f="new">Avec nouveautés</button>
      </div>
      <div class="pf-openings" id="pfOpenings"></div>
    </section>

    <section class="pf-pane" data-pane="collection" hidden>
      <label class="search-field pf-search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" id="pfColSearch" placeholder="Nom, numéro, type…" autocomplete="off" />
      </label>
      <div class="pf-filter" id="pfColSort">
        <button type="button" data-s="power" class="active">Puissance</button>
        <button type="button" data-s="rarity">Rareté</button>
        <button type="button" data-s="count">Exemplaires</button>
        <button type="button" data-s="id">N°</button>
        <button type="button" data-s="shiny">Shinys</button>
      </div>
      <p class="pf-hint" id="pfColInfo"></p>
      <div class="pf-grid" id="pfColGrid"></div>
    </section>

    <section class="pf-pane" data-pane="donner" hidden>
      <p class="pf-hint">Mets un nombre négatif pour retirer. Le joueur reçoit le colis à sa prochaine connexion (ou dans les 2 minutes s'il joue).</p>
      <div class="pf-quick">
        <button type="button" data-q='{"coins":500}'>🪙 +500</button>
        <button type="button" data-q='{"coins":2000}'>🪙 +2 000</button>
        <button type="button" data-q='{"coins":-500}'>🪙 −500</button>
        <button type="button" data-q='{"boosters":5}'>📦 +5</button>
        <button type="button" data-q='{"boosters":-5}'>📦 −5</button>
        <button type="button" data-q='{"packs":{"shiny":1}}'><img src="img/boosters/shiny.webp" alt="" /> +1 Shiny</button>
        <button type="button" data-q='{"packs":{"legend":1}}'><img src="img/boosters/legend.webp" alt="" /> +1 Légendaire</button>
      </div>
      <div class="pf-form">
        <label>Pièces <input type="number" class="input-control" id="apCoins" step="50" placeholder="0" /></label>
        <label>Boosters <input type="number" class="input-control" id="apBoosters" placeholder="0" /></label>
        <label class="pf-wide">Carte <input type="text" class="input-control" id="apCard" placeholder="Nom ou numéro (ex. Pikachu, 150)" autocomplete="off" /></label>
        <label>Exemplaires <input type="number" class="input-control" id="apCardQty" value="1" /></label>
        <label>Niveau (option) <input type="number" class="input-control" id="apCardLvl" min="1" max="${MAX_CARD_LEVEL}" placeholder="—" /></label>
        <label class="pf-check"><input type="checkbox" id="apCardShiny" /> Shiny</label>
        <button type="button" class="btn-secondary btn-small" id="apAddCard">+ Ajouter la carte</button>
        <label class="pf-wide">Message pour le joueur (option) <input type="text" class="input-control" id="apMsg" maxlength="200" placeholder="Ex. : Merci d'avoir signalé le bug !" /></label>
      </div>
      <div class="pf-parcel" id="apPreview"></div>
      <button type="button" class="btn-primary btn-block" id="apSend">🎁 Envoyer le colis</button>
      ${pending.length ? `<h4 class="pf-h">📬 En attente</h4><ul class="pf-list">${pending.map(g => `<li><span>${escapeHTML(describeGift(g.contenu))}<small>${escapeHTML(timeAgo(g.le))} par ${escapeHTML(g.par)}${g.message ? ` • « ${escapeHTML(g.message)} »` : ""}</small></span><button type="button" class="btn-ghost btn-small" data-cancel="${Number(g.id)}">Annuler</button></li>`).join("")}</ul>` : ""}
      ${received.length ? `<h4 class="pf-h">✅ Déjà reçus</h4><ul class="pf-list">${received.slice(0, 10).map(g => `<li><span>${escapeHTML(describeGift(g.contenu))}<small>reçu ${escapeHTML(timeAgo(g.recu))} • envoyé par ${escapeHTML(g.par)}</small></span></li>`).join("")}</ul>` : ""}
    </section>

    <section class="pf-pane" data-pane="compte" hidden>
      <div class="pf-actions">
        <button type="button" id="apPwd"><span>🔑</span><b>Nouveau mot de passe</b><small>Pour un joueur qui l'a oublié</small></button>
        ${ADMIN_PSEUDOS.indexOf(pseudo.toLowerCase()) === -1 ? `<button type="button" id="apTester"><span>🧪</span><b>${info.testeur ? "Retirer testeur" : "Nommer testeur"}</b><small>Accès au site de test</small></button>` : ""}
        <button type="button" id="apCopyName"><span>📋</span><b>Copier le pseudo</b><small>${escapeHTML(pseudo)}</small></button>
        <button type="button" id="apCopySave"><span>💾</span><b>Copier la sauvegarde</b><small>Texte brut, pour vérifier un bug</small></button>
        <button type="button" id="apRefresh"><span>↻</span><b>Actualiser la fiche</b><small>Recharge les infos</small></button>
        <button type="button" id="apReset" class="pf-danger"><span>🗑️</span><b>Remettre à zéro</b><small>Cartes, boosters, pièces… comme un nouveau joueur</small></button>
      </div>
      <ul class="pf-list pf-facts">
        <li><span>Compte Discord</span><b>${info.discord ? "lié" : "non lié"}</b></li>
        <li><span>Pièces dépensées</span><b>${formatNumber(d.stats.coinsSpent)}</b></li>
        <li><span>Étoiles filantes attrapées</span><b>${formatNumber(d.stats.starsCaught || 0)}</b></li>
        <li><span>Meilleure étoile</span><b>${d.stats.bestStarMs ? `${d.stats.bestStarMs} ms` : "—"}</b></li>
        <li><span>Succès obtenus</span><b>${d.achievementsClaimed.length} / ${typeof ACHIEVEMENTS !== "undefined" ? ACHIEVEMENTS.length : "?"}</b></li>
        <li><span>Maître Stellaire battu</span><b>${formatNumber(d.stats.masterWins || 0)} fois</b></li>
      </ul>
    </section>`;

  // ---- Onglets ----
  const showTab = name => {
    box.querySelectorAll(".pf-tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
    box.querySelectorAll(".pf-pane").forEach(p => { p.hidden = p.dataset.pane !== name; });
    const content = box.closest(".sheet-content");
    if (content) content.scrollTop = 0;
  };
  box.querySelectorAll(".pf-tabs button").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));
  box.querySelector(".pf-close").addEventListener("click", close);

  // ---- Aperçu : vraies cartes ----
  const bestBox = box.querySelector("#pfBest");
  const top = cards.slice().sort((a, b) => b.power - a.power).slice(0, 6);
  if (!top.length) bestBox.innerHTML = '<p class="panel-desc">Aucune carte.</p>';
  for (const c of top) {
    const w = document.createElement("div");
    w.className = "pf-best-card";
    w.appendChild(buildCardElement(c, { ownedCount: c.n, level: c.lvl, noClick: true }));
    bestBox.appendChild(w);
  }

  // ---- Tirages ----
  const renderOpenings = f => {
    const wrap = box.querySelector("#pfOpenings");
    const list = openings.filter(o => {
      if (f === "all") return true;
      const cs = o.c.map(k => cardKeyToCard(k.replace(/!$/, ""))).filter(Boolean);
      if (f === "big") return cs.some(c => pfRank(c) >= 5);
      if (f === "shiny") return cs.some(c => c.shiny);
      if (f === "new") return o.c.some(k => /!$/.test(k));
      return true;
    });
    if (!list.length) {
      wrap.innerHTML = `<p class="panel-desc">${openings.length ? "Aucune ouverture ne correspond." : "Aucun tirage enregistré : l'historique se remplit à chaque booster ouvert depuis la dernière mise à jour du site."}</p>`;
      return;
    }
    wrap.innerHTML = list.map(o => {
      const sorted = o.c.slice().sort((a, b) => {
        const ca = cardKeyToCard(a.replace(/!$/, "")), cb = cardKeyToCard(b.replace(/!$/, ""));
        return (cb ? pfRank(cb) : 0) - (ca ? pfRank(ca) : 0);
      });
      const cs = sorted.map(k => cardKeyToCard(k.replace(/!$/, ""))).filter(Boolean);
      const topC = cs[0];
      const nNew = o.c.filter(k => /!$/.test(k)).length;
      const nShiny = cs.filter(c => c.shiny).length;
      const img = o.s === "outil" ? "" : `<img class="pf-open-pack" src="${getPackImage(o.s)}" alt="" loading="lazy" />`;
      return `<article class="pf-open" style="--rc:${topC ? ADMIN_RARITY_COLORS[topC.rarity] : "#ccc"}">
        <header>
          ${img || '<span class="pf-open-pack pf-open-tool">🛠️</span>'}
          <div class="pf-open-info">
            <b>${escapeHTML(pfPackName(o.s))}${o.p > 1 ? ` <i>×${o.p}</i>` : ""}</b>
            <small>${escapeHTML(pfDate(o.t))} • ${escapeHTML(timeAgo(new Date(o.t).toISOString()))}</small>
            <span class="pf-open-tags">
              <em>${o.c.length} cartes</em>
              ${nNew ? `<em class="t-new">${nNew} nouvelle${nNew > 1 ? "s" : ""}</em>` : ""}
              ${nShiny ? `<em class="t-shiny">✨ ${nShiny} Shiny</em>` : ""}
              ${topC && pfRank(topC) >= 3 ? `<em style="color:var(--rc)">Top : ${escapeHTML(topC.rarity)}</em>` : ""}
            </span>
          </div>
        </header>
        <div class="pf-open-cards">${sorted.map(k => pfTile(k)).join("")}</div>
        ${o.old ? '<p class="pf-hint">Ancien format : les nouveautés ne sont pas connues.</p>' : ""}
      </article>`;
    }).join("");
  };
  box.querySelectorAll("#pfOpenFilter [data-f]").forEach(b => b.addEventListener("click", () => {
    box.querySelectorAll("#pfOpenFilter [data-f]").forEach(x => x.classList.toggle("active", x === b));
    renderOpenings(b.dataset.f);
  }));
  renderOpenings("all");

  // ---- Collection ----
  let colSort = "power";
  const renderCollection = () => {
    const q = (box.querySelector("#pfColSearch").value || "").trim().toLowerCase();
    let list = cards.filter(c => !q || c.dex.name.toLowerCase().includes(q) || String(c.dex.id) === q.replace(/^#/, "")
      || c.dex.type1.toLowerCase().includes(q) || (c.dex.type2 || "").toLowerCase().includes(q) || c.rarity.toLowerCase().includes(q));
    if (colSort === "shiny") list = list.filter(c => c.shiny);
    const sorters = {
      power: (a, b) => b.power - a.power,
      rarity: (a, b) => pfRank(b) - pfRank(a) || b.power - a.power,
      count: (a, b) => b.n - a.n,
      id: (a, b) => a.dex.id - b.dex.id || (a.shiny ? 1 : -1),
      shiny: (a, b) => pfRank(b) - pfRank(a)
    };
    list.sort(sorters[colSort]);
    const total = list.length;
    list = list.slice(0, 150);
    box.querySelector("#pfColInfo").textContent = total
      ? `${total} carte${total > 1 ? "s" : ""}${total > 150 ? " • les 150 premières (affine la recherche)" : ""}. Touche une carte pour la donner ou la retirer.`
      : "Aucune carte ne correspond.";
    box.querySelector("#pfColGrid").innerHTML = list.map(c => pfTile(c.key, { sub: `×${c.n}${c.lvl > 1 ? ` • niv. ${c.lvl}` : ""}` })).join("");
  };
  box.querySelector("#pfColSearch").addEventListener("input", renderCollection);
  box.querySelectorAll("#pfColSort [data-s]").forEach(b => b.addEventListener("click", () => {
    colSort = b.dataset.s;
    box.querySelectorAll("#pfColSort [data-s]").forEach(x => x.classList.toggle("active", x === b));
    renderCollection();
  }));
  renderCollection();

  // Toucher une carte (tirages ou collection) prépare le formulaire « Donner »
  box.addEventListener("click", e => {
    const tile = e.target.closest(".pf-tile");
    if (!tile) return;
    const c = cardKeyToCard(tile.dataset.key);
    if (!c) return;
    box.querySelector("#apCard").value = c.dex.name;
    box.querySelector("#apCardShiny").checked = !!c.shiny;
    box.querySelector("#apCardQty").value = "1";
    showTab("donner");
    showToast(`${c.dex.name}${c.shiny ? " ✨" : ""} : choisis le nombre (négatif pour retirer) puis « Ajouter la carte ».`);
  });

  // ---- Donner : colis en préparation ----
  const parcel = { coins: 0, boosters: 0, packs: {}, cards: {}, levels: {} };
  const preview = box.querySelector("#apPreview");
  const refresh = () => {
    parcel.coins = Math.trunc(Number(box.querySelector("#apCoins").value) || 0);
    parcel.boosters = Math.trunc(Number(box.querySelector("#apBoosters").value) || 0);
    const txt = describeGift(parcel);
    preview.classList.toggle("is-empty", txt === "—");
    preview.innerHTML = txt === "—"
      ? "📦 Colis vide : ajoute des pièces, des boosters ou des cartes."
      : `<span><b>Colis pour ${escapeHTML(pseudo)} :</b> ${escapeHTML(txt)}</span><button type="button" class="btn-ghost btn-small" id="apClear">Vider</button>`;
    const clear = preview.querySelector("#apClear");
    if (clear) clear.addEventListener("click", () => {
      parcel.packs = {}; parcel.cards = {}; parcel.levels = {};
      box.querySelector("#apCoins").value = ""; box.querySelector("#apBoosters").value = "";
      refresh();
    });
  };
  box.querySelector("#apCoins").addEventListener("input", refresh);
  box.querySelector("#apBoosters").addEventListener("input", refresh);
  box.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => {
    const q = JSON.parse(b.dataset.q);
    if (q.coins) box.querySelector("#apCoins").value = (Number(box.querySelector("#apCoins").value) || 0) + q.coins;
    if (q.boosters) box.querySelector("#apBoosters").value = (Number(box.querySelector("#apBoosters").value) || 0) + q.boosters;
    for (const [id, n] of Object.entries(q.packs || {})) parcel.packs[id] = (parcel.packs[id] || 0) + n;
    refresh();
  }));
  box.querySelector("#apAddCard").addEventListener("click", () => {
    const found = findPokemon(box.querySelector("#apCard").value);
    if (!found) { showToast("Pokémon introuvable."); return; }
    const key = `${found.id}_${box.querySelector("#apCardShiny").checked ? "S" : "N"}`;
    const qty = Math.trunc(Number(box.querySelector("#apCardQty").value) || 0);
    const lvl = Math.trunc(Number(box.querySelector("#apCardLvl").value) || 0);
    if (!qty && !lvl) { showToast("Indique un nombre d'exemplaires ou un niveau."); return; }
    if (qty) parcel.cards[key] = (parcel.cards[key] || 0) + qty;
    if (lvl >= 1 && lvl <= MAX_CARD_LEVEL) parcel.levels[key] = lvl;
    box.querySelector("#apCard").value = "";
    box.querySelector("#apCardLvl").value = "";
    refresh();
  });
  box.querySelector("#apSend").addEventListener("click", async () => {
    refresh();
    const clean = {};
    if (parcel.coins) clean.coins = parcel.coins;
    if (parcel.boosters) clean.boosters = parcel.boosters;
    if (Object.keys(parcel.packs).length) clean.packs = parcel.packs;
    if (Object.keys(parcel.cards).length) clean.cards = parcel.cards;
    if (Object.keys(parcel.levels).length) clean.levels = parcel.levels;
    if (!Object.keys(clean).length) { showToast("Le colis est vide."); return; }
    if (!(await askConfirm(`Envoyer à ${pseudo} : ${describeGift(clean)} ?`, { confirmLabel: "Envoyer" }))) return;
    const cred = getActiveCloudCredentials();
    const res = await cloudCall("admin_cadeau_envoyer", {
      p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase(),
      p_contenu: clean, p_message: (box.querySelector("#apMsg").value || "").trim()
    });
    if (res.ok && res.data === "ok") {
      showToast(`🎁 Colis envoyé à ${pseudo} !`);
      reopen("donner");
    } else {
      showToast("Envoi impossible. Réessaie.");
    }
  });
  // ---- Alertes déjà vues : effacées (une par une, ou toutes) ----
  const clearAlerts = async (b, quand) => {
    const cred = getActiveCloudCredentials();
    if (!cred) return;
    b.disabled = true;
    const res = await cloudCall("admin_alertes_effacer", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo, p_quand: quand });
    if (res.ok && res.data === "ok") { showToast(quand ? "Alerte effacée." : "Alertes effacées."); reopen("apercu"); }
    else { b.disabled = false; showToast("Impossible d'effacer : reconnecte-toi avec ton compte admin."); }
  };
  box.querySelectorAll("[data-alert]").forEach(b => b.addEventListener("click", () => clearAlerts(b, b.dataset.alert)));
  const allAlerts = box.querySelector("[data-alert-all]");
  if (allAlerts) allAlerts.addEventListener("click", async () => {
    if (await askConfirm(`Effacer les ${alerts.length} alertes de ${pseudo} ?`, { confirmLabel: "Tout effacer" })) clearAlerts(allAlerts, null);
  });

  box.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", async () => {
    const cred = getActiveCloudCredentials();
    const res = await cloudCall("admin_cadeau_annuler", { p_key: cred.key, p_hash: cred.hash, p_id: Number(b.dataset.cancel) });
    showToast(res.ok && res.data === "ok" ? "Colis annulé." : "Ce colis a déjà été reçu.");
    reopen("donner");
  }));

  // ---- Compte ----
  box.querySelector("#apPwd").addEventListener("click", () => {
    close();
    showAdminPane("players");
    document.getElementById("adminResetPseudo").value = pseudo;
    const pw = document.getElementById("adminResetPassword");
    pw.focus();
    pw.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  const tester = box.querySelector("#apTester");
  if (tester) tester.addEventListener("click", async () => {
    tester.disabled = true;
    await changeTester(info.testeur ? "admin_testeur_retirer" : "admin_testeur_ajouter", pseudo);
    reopen("compte");
  });
  const copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); showToast(msg); } catch (e) { showToast("Copie impossible sur cet appareil."); }
  };
  box.querySelector("#apCopyName").addEventListener("click", () => copy(pseudo, "Pseudo copié."));
  box.querySelector("#apCopySave").addEventListener("click", () => copy(JSON.stringify(info.data || {}), "Sauvegarde copiée."));
  box.querySelector("#apRefresh").addEventListener("click", () => reopen("apercu"));
  // Remise à zéro : toute la progression repart de zéro ; le compte, le mot de passe
  // et le lien Discord restent. Ses autres appareils ne peuvent pas remettre les anciennes cartes.
  box.querySelector("#apReset").addEventListener("click", async () => {
    const cred = getActiveCloudCredentials();
    if (!cred) return;
    const ok = await askConfirm(`Remettre ${pseudo} à zéro ? Toutes ses cartes, boosters, pièces, missions et statistiques seront effacés, comme s'il commençait le jeu. Son compte, son mot de passe et son lien Discord restent. Impossible d'annuler.`, { confirmLabel: "Tout remettre à zéro", danger: true });
    if (!ok) return;
    const r = await cloudCall("admin_remise_a_zero", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase() });
    if (!r.ok || r.data !== "ok") {
      showToast(r.ok && r.data === "not_found" ? "Compte introuvable." : "Échec de la remise à zéro. Réessaie.");
      return;
    }
    showToast(`${pseudo} repart de zéro.`);
    reopen("apercu");
  });

  refresh();
  showTab(startTab || "apercu");
}
