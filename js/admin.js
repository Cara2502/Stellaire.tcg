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
  const nbTesters = adminTesters.length;
  document.getElementById("adminPlayersCount").textContent = `${adminPlayers.length} compte${adminPlayers.length > 1 ? "s" : ""}`
    + (nbTesters ? ` • ${nbTesters} testeur${nbTesters > 1 ? "s" : ""}` : "");

  list.innerHTML = "";
  if (!players.length) {
    list.innerHTML = `<p class="panel-desc">${q ? "Aucun joueur ne correspond." : "Aucun compte pour l'instant."}</p>`;
    return;
  }
  const testerKeys = new Set(adminTesters.map(t => String(t.pseudo || "").toLowerCase()));
  for (const p of players) {
    const pseudo = String(p.pseudo || "");
    const isAdmin = ADMIN_PSEUDOS.indexOf(pseudo.toLowerCase()) !== -1;
    const isTester = testerKeys.has(pseudo.toLowerCase());
    const badges = [
      ADMIN_PSEUDOS.indexOf(pseudo.toLowerCase()) !== -1 ? '<span class="player-badge admin">admin</span>' : "",
      p.discord ? '<span class="player-badge">Discord</span>' : "",
      p.bloque ? '<span class="player-badge locked">bloqué 10 min</span>' : "",
      Number(p.alertes) > 0 ? `<span class="player-badge locked" title="Gros gain de cartes d'un coup dans une sauvegarde (30 derniers jours) : à vérifier">⚠️ ${Number(p.alertes)} alerte${Number(p.alertes) > 1 ? "s" : ""}</span>` : "",
      isTester ? '<span class="player-badge tester">🧪 testeur</span>' : ""
    ].join("");
    const row = document.createElement("div");
    row.className = "list-row player-row";
    row.innerHTML = `
      <div>
        <strong>${escapeHTML(pseudo)}</strong><span class="player-badges">${badges}</span>
        <div class="panel-desc">${Number(p.cartes) || 0} cartes • ${Number(p.shinys) || 0} Shinys • actif ${escapeHTML(timeAgo(p.derniere_activite))}</div>
      </div>
      <div class="player-actions">
        ${isAdmin ? "" : `<button class="btn-secondary btn-small" type="button" data-act="tester">${isTester ? "Retirer testeur" : "🧪 Testeur"}</button>`}
        <button class="btn-primary btn-small" type="button" data-act="view">👁 Fiche</button>
        <button class="btn-secondary icon-btn" type="button" data-act="pwd" title="Nouveau mot de passe" aria-label="Nouveau mot de passe pour ${escapeHTML(pseudo)}">🔑</button>
      </div>
    `;
    row.querySelector('[data-act="view"]').addEventListener("click", () => openAdminPlayer(pseudo));
    const testerBtn = row.querySelector('[data-act="tester"]');
    if (testerBtn) {
      testerBtn.addEventListener("click", () => {
        testerBtn.disabled = true;
        changeTester(isTester ? "admin_testeur_retirer" : "admin_testeur_ajouter", pseudo);
      });
    }
    row.querySelector('[data-act="pwd"]').addEventListener("click", () => {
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
// Fiche d'un joueur : inventaire, derniers tirages, alertes,
// cadeaux / corrections envoyés par la boîte aux lettres.
// ============================================================
const ADMIN_RARITY_COLORS = {
  "Commune": "#b8bfd8", "Peu commune": "#3ccf8e", "Rare": "#4d8ff0", "Ultra Rare": "#b07cff",
  "Légendaire": "#ffcf4d", "Mythique": "#ff5f9a", "Shiny R": "#5fe0d0", "Shiny SR": "#7fd3ff",
  "Shiny UR": "#ffd36e", "Shiny Stellaire": "#ff8fd8"
};

function adminCardChip(key, extra) {
  const c = cardKeyToCard(key);
  if (!c) return "";
  return `<span class="ap-chip" style="--rc:${ADMIN_RARITY_COLORS[c.rarity] || "#ccc"}">
    <img src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="" loading="lazy" />
    <b>${escapeHTML(c.dex.name)}${c.shiny ? " ✨" : ""}</b>${extra ? `<em>${extra}</em>` : ""}</span>`;
}

async function openAdminPlayer(pseudo) {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const box = document.createElement("div");
  box.className = "ap";
  box.innerHTML = '<p class="panel-desc">Chargement de la fiche…</p>';
  const close = openSheet({ title: `Joueur : ${pseudo}`, content: box });
  const r = await cloudCall("admin_joueur", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase() });
  if (!r.ok || !r.data || r.data.status !== "ok") {
    box.innerHTML = `<p class="panel-desc">${r.ok && r.data && r.data.status === "not_found"
      ? "Compte introuvable."
      : "Impossible de charger la fiche. La mise à jour 2.7 de la base (fichier supabase/mise-a-jour-2.7-joueurs.sql) est-elle installée ?"}</p>`;
    return;
  }
  renderAdminPlayer(box, r.data, close);
}

function renderAdminPlayer(box, info, close) {
  const d = sanitizeState(info.data || {});
  const keys = Object.keys(d.collection).filter(k => d.collection[k] > 0);
  const shinies = keys.filter(k => k.endsWith("_S")).length;
  const copies = keys.reduce((n, k) => n + d.collection[k], 0);
  const packs = Object.entries(d.packs).filter(([, n]) => n > 0);
  const strongest = keys.map(k => {
    const c = cardKeyToCard(k);
    return c ? { k, p: getCardPower(c, Math.min(MAX_CARD_LEVEL, Math.max(1, d.cardLevels[k] || 1))) } : null;
  }).filter(Boolean).sort((a, b) => b.p - a.p).slice(0, 12);
  const drops = (d.dropLog || []).slice().reverse().slice(0, 30);
  const pending = (info.cadeaux || []).filter(g => !g.recu);
  const done = (info.cadeaux || []).filter(g => g.recu);

  box.innerHTML = `
    <div class="ap-head">
      <div class="ap-badges">
        ${info.testeur ? '<span class="player-badge tester">🧪 testeur</span>' : ""}
        ${info.discord ? '<span class="player-badge">Discord</span>' : ""}
        ${info.bloque ? '<span class="player-badge locked">bloqué 10 min</span>' : ""}
        <span class="ap-seen">Dernière sauvegarde ${escapeHTML(timeAgo(info.maj))}</span>
      </div>
      <div class="ap-stats">
        <div><strong>${formatNumber(d.coins)}</strong><span>pièces</span></div>
        <div><strong>${formatNumber(d.boosters)}</strong><span>boosters</span></div>
        <div><strong>${formatNumber(keys.length)}</strong><span>cartes</span></div>
        <div><strong>${formatNumber(shinies)}</strong><span>Shinys</span></div>
        <div><strong>${formatNumber(copies - keys.length)}</strong><span>doublons</span></div>
        <div><strong>${formatNumber(d.stats.boostersOpened)}</strong><span>ouverts</span></div>
        <div><strong>${formatNumber(d.stats.battlesWon)}</strong><span>victoires</span></div>
        <div><strong>${formatNumber(Object.keys(d.cardLevels).length)}</strong><span>améliorées</span></div>
      </div>
      ${packs.length ? `<p class="ap-packs">Boosters spéciaux : ${packs.map(([id, n]) => `${escapeHTML(getPackInfo(id).name)} ×${n}`).join(" • ")}</p>` : ""}
    </div>

    <h4 class="ap-h">🎴 Derniers tirages</h4>
    <div class="ap-chips">${drops.length
      ? drops.map(x => adminCardChip(x.k, escapeHTML(timeAgo(new Date(x.t).toISOString())))).join("")
      : (d.lastPack.length ? d.lastPack.map(c => adminCardChip(`${c.dex.id}_${c.shiny ? "S" : "N"}`)).join("") : '<p class="panel-desc">Aucun tirage enregistré (l\'historique existe depuis cette mise à jour).</p>')}</div>

    <h4 class="ap-h">💪 Cartes les plus fortes</h4>
    <div class="ap-chips">${strongest.map(x => adminCardChip(x.k, `⚔ ${x.p}${d.cardLevels[x.k] ? ` • niv. ${d.cardLevels[x.k]}` : ""} • ×${d.collection[x.k]}`)).join("") || '<p class="panel-desc">Aucune carte.</p>'}</div>

    ${(info.alertes || []).length ? `<h4 class="ap-h">⚠️ Alertes de sauvegarde</h4>
      <ul class="ap-list">${info.alertes.map(a => `<li>${escapeHTML(timeAgo(a.quand))} : ${a.cartes_avant} → ${a.cartes_apres} cartes, ${a.shinys_avant} → ${a.shinys_apres} Shinys</li>`).join("")}</ul>` : ""}

    <h4 class="ap-h">🎁 Donner ou retirer</h4>
    <p class="panel-desc">Mets un nombre négatif pour retirer. Le joueur reçoit le colis à sa prochaine connexion (ou dans les 2 minutes s'il joue).</p>
    <div class="ap-quick">
      <button type="button" class="btn-secondary btn-small" data-q='{"coins":500}'>+500 pièces</button>
      <button type="button" class="btn-secondary btn-small" data-q='{"coins":2000}'>+2 000 pièces</button>
      <button type="button" class="btn-secondary btn-small" data-q='{"boosters":5}'>+5 boosters</button>
      <button type="button" class="btn-secondary btn-small" data-q='{"packs":{"shiny":1}}'>+1 Booster Shiny</button>
      <button type="button" class="btn-secondary btn-small" data-q='{"packs":{"legend":1}}'>+1 Booster Légendaire</button>
    </div>
    <div class="ap-form">
      <label>Pièces <input type="number" class="input-control" id="apCoins" step="50" placeholder="0" /></label>
      <label>Boosters <input type="number" class="input-control" id="apBoosters" placeholder="0" /></label>
      <label class="ap-wide">Carte <input type="text" class="input-control" id="apCard" placeholder="Nom ou numéro (ex. Pikachu, 150)" autocomplete="off" /></label>
      <label>Exemplaires <input type="number" class="input-control" id="apCardQty" value="1" /></label>
      <label>Niveau (option) <input type="number" class="input-control" id="apCardLvl" min="1" max="10" placeholder="—" /></label>
      <label class="ap-check"><input type="checkbox" id="apCardShiny" /> Shiny</label>
      <button type="button" class="btn-secondary btn-small ap-wide" id="apAddCard">+ Ajouter la carte au colis</button>
      <label class="ap-wide">Message pour le joueur (option) <input type="text" class="input-control" id="apMsg" maxlength="200" placeholder="Ex. : Merci d'avoir signalé le bug !" /></label>
    </div>
    <div class="ap-preview" id="apPreview"></div>
    <button type="button" class="btn-primary btn-block" id="apSend">Envoyer le colis</button>

    ${pending.length ? `<h4 class="ap-h">📬 En attente</h4><ul class="ap-list">${pending.map(g => `<li>${escapeHTML(describeGift(g.contenu))}<small> — ${escapeHTML(timeAgo(g.le))} par ${escapeHTML(g.par)}</small> <button type="button" class="btn-ghost btn-small" data-cancel="${Number(g.id)}">Annuler</button></li>`).join("")}</ul>` : ""}
    ${done.length ? `<h4 class="ap-h">✅ Déjà reçus</h4><ul class="ap-list">${done.slice(0, 8).map(g => `<li>${escapeHTML(describeGift(g.contenu))}<small> — reçu ${escapeHTML(timeAgo(g.recu))}</small></li>`).join("")}</ul>` : ""}

    <h4 class="ap-h">🔐 Compte</h4>
    <div class="ap-quick">
      <button type="button" class="btn-secondary btn-small" id="apPwd">🔑 Nouveau mot de passe</button>
      ${ADMIN_PSEUDOS.indexOf(String(info.pseudo).toLowerCase()) === -1 ? `<button type="button" class="btn-secondary btn-small" id="apTester">${info.testeur ? "Retirer testeur" : "🧪 Nommer testeur"}</button>` : ""}
    </div>`;

  // Colis en préparation
  const parcel = { coins: 0, boosters: 0, packs: {}, cards: {}, levels: {} };
  const preview = box.querySelector("#apPreview");
  const refresh = () => {
    parcel.coins = Math.trunc(Number(box.querySelector("#apCoins").value) || 0);
    parcel.boosters = Math.trunc(Number(box.querySelector("#apBoosters").value) || 0);
    const txt = describeGift(parcel);
    preview.innerHTML = txt === "—" ? '<span class="panel-desc">Colis vide.</span>' : `<strong>Colis :</strong> ${escapeHTML(txt)} <button type="button" class="btn-ghost btn-small" id="apClear">Vider</button>`;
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
    const dex = findPokemon(box.querySelector("#apCard").value);
    if (!dex) { showToast("Pokémon introuvable."); return; }
    const key = `${dex.id}_${box.querySelector("#apCardShiny").checked ? "S" : "N"}`;
    const qty = Math.trunc(Number(box.querySelector("#apCardQty").value) || 0);
    const lvl = Math.trunc(Number(box.querySelector("#apCardLvl").value) || 0);
    if (qty) parcel.cards[key] = (parcel.cards[key] || 0) + qty;
    if (lvl >= 1 && lvl <= MAX_CARD_LEVEL) parcel.levels[key] = lvl;
    if (!qty && !lvl) { showToast("Indique un nombre d'exemplaires ou un niveau."); return; }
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
    if (!(await askConfirm(`Envoyer à ${info.pseudo} : ${describeGift(clean)} ?`, { confirmLabel: "Envoyer" }))) return;
    const cred = getActiveCloudCredentials();
    const res = await cloudCall("admin_cadeau_envoyer", {
      p_key: cred.key, p_hash: cred.hash, p_cible: String(info.pseudo).toLowerCase(),
      p_contenu: clean, p_message: (box.querySelector("#apMsg").value || "").trim()
    });
    if (res.ok && res.data === "ok") {
      showToast(`🎁 Colis envoyé à ${info.pseudo} !`);
      close();
      openAdminPlayer(info.pseudo);
    } else {
      showToast("Envoi impossible. Réessaie.");
    }
  });
  box.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", async () => {
    const cred = getActiveCloudCredentials();
    const res = await cloudCall("admin_cadeau_annuler", { p_key: cred.key, p_hash: cred.hash, p_id: Number(b.dataset.cancel) });
    showToast(res.ok && res.data === "ok" ? "Colis annulé." : "Ce colis a déjà été reçu.");
    close();
    openAdminPlayer(info.pseudo);
  }));
  box.querySelector("#apPwd").addEventListener("click", () => {
    close();
    document.getElementById("adminResetPseudo").value = info.pseudo;
    const pw = document.getElementById("adminResetPassword");
    pw.focus();
    pw.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  const tester = box.querySelector("#apTester");
  if (tester) tester.addEventListener("click", async () => {
    tester.disabled = true;
    await changeTester(info.testeur ? "admin_testeur_retirer" : "admin_testeur_ajouter", info.pseudo);
    close();
    openAdminPlayer(info.pseudo);
  });
  refresh();
}
