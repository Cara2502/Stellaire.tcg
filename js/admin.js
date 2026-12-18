// ============================================================
// Stellaire TCG — Onglet Admin
// Visible seulement pour les comptes admins (cara25, ronflex), APRÈS
// confirmation par Supabase (pseudo + mot de passe). La vraie protection
// est côté base : chaque fonction admin revérifie le compte.
// Contient : l'accueil « trois portes » (Le site, Les joueurs, Boîte à
// outils), la fiche d'un joueur (colis, tirages, collection, mot de passe
// oublié, testeur) ; la maintenance est pilotée avec cloud.js.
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

// ============================================================
// Admin « les trois portes » (choisi par Ronflex le 16/12)
// Accueil : un bandeau d'alertes, puis 3 portes (Le site, Les joueurs,
// Boîte à outils). Chaque porte ouvre sa page ; le bouton retour du haut
// (#ecBack) ramène à l'accueil de l'Admin.
// ============================================================
let adminData = null;
let admPage = "home";
let admAvatars = {}; // pseudo en minuscules → icône (lue dans le classement, public)

const ADM_IC = {
  chev: '<path d="m9 6 6 6-6 6"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 9.5h3.8a1.7 1.7 0 0 1 0 3.4h-2.6a1.7 1.7 0 0 0 0 3.4h3.8"/>',
  pack: '<rect x="4" y="3" width="12" height="16" rx="2"/><path d="M8 21h10a2 2 0 0 0 2-2V7"/>',
  spark: '<path d="M12 3l2 6.2 6.2 2-6.2 2L12 19.5l-2-6.3-6.2-2L10 9.2z"/>',
  crown: '<path d="M3.5 8l4.2 4L12 5.5 16.3 12l4.2-4-2 11h-13z"/>',
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
  diam: '<path d="M6.5 3.5h11l3 5.5L12 20.5 3.5 9z"/><path d="M3.5 9h17M9.5 3.5 12 9l2.5-5.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  trash: '<path d="M4 7h16M9.5 7V4h5v3M6 7l1 13h10l1-13"/>',
  gift: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13"/><path d="M12 8C10 4 6.5 4.5 7.5 7c.6 1.2 4.5 1 4.5 1zM12 8c2-4 5.5-3.5 4.5-1-.6 1.2-4.5 1-4.5 1z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5.5h2.5a2.5 2.5 0 0 1-2.8 3.6M7 5.5H4.5a2.5 2.5 0 0 0 2.8 3.6"/>',
  reset: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  sword: '<path d="M14.5 17.5 3.5 6.5v-3h3l11 11M13 19l6-6M16 16l4 4"/>',
  inf: '<path d="M7 9a3 3 0 1 0 0 6c3 0 7-6 10-6a3 3 0 1 1 0 6c-3 0-7-6-10-6z"/>',
  sprout: '<path d="M12 21v-9M12 12c0-4-3-6.5-7.5-6.5 0 4.2 3 6.5 7.5 6.5zM12 12c0-3.2 2.2-5.5 6.5-5.5 0 3.3-2.3 5.5-6.5 5.5z"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10 9.5l4 4M14 9.5l-4 4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  cards: '<rect x="3" y="5" width="11" height="15" rx="2"/><path d="M17 4.5l3.5 1.2-4 13.5"/>',
  chart: '<path d="M4 19V5M4 19h16"/><path d="m7 15 4-4 3 3 5-6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.7-8.7M16 7l3 3M14 9l2 2"/>',
  flask: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>'
};
const admSvg = (name, cls = "st-ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ADM_IC[name] || ""}</svg>`;
const ADM_CHEV = admSvg("chev", "st-chev");

// Rond d'un joueur : son icône du classement, sinon son initiale
function admFace(pseudo, size) {
  const key = admAvatars[String(pseudo || "").toLowerCase()];
  if (key) return avatarHTML(key, size, null, true);
  return `<span class="adm-initial" style="--c:${adminInitialColor(pseudo)};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${escapeHTML(String(pseudo || "?").slice(0, 1).toUpperCase())}</span>`;
}

function adminInitialColor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 58%)`;
}

// Petites barres des visites (la dernière, aujourd'hui, en or)
function admBars(days) {
  const max = Math.max(1, ...days.map(x => Number(x.n) || 0));
  return days.map((x, i) => {
    const n = Number(x.n) || 0;
    const label = String(x.jour || "").slice(5).split("-").reverse().join("/");
    return `<i class="${i === days.length - 1 ? "is-today" : ""}" style="height:${Math.max(6, Math.round((n / max) * 100))}%" title="${escapeHTML(label)} : ${n}"></i>`;
  }).join("");
}

function admDays() {
  const d = adminData || {};
  return Array.isArray(d.visites_par_jour) ? d.visites_par_jour.slice(-14) : [];
}

// ---------- Navigation entre les pages de l'Admin ----------
function admShow(page) {
  admPage = page;
  document.querySelectorAll("#admRoot .adm-page").forEach(el => el.classList.toggle("is-on", el.dataset.page === page));
  const back = document.getElementById("ecBack");
  if (back && isTabActive("admin")) {
    back.hidden = page === "home"; // l'accueil de l'Admin s'ouvre par le bouton doré du haut
    document.getElementById("ecBackLabel").textContent = "Admin";
  }
  if (page === "site") renderAdminSite();
  else if (page === "players") renderAdminPlayers();
  else if (page === "tools") renderAdminTools();
  document.querySelectorAll("#admRoot .adm-page, #admRoot .adm-scroll, #adminPlayersList, #admTools").forEach(el => { el.scrollTop = 0; });
}

document.getElementById("admRoot").addEventListener("click", e => {
  const go = e.target.closest("[data-adm-go]");
  if (go) admShow(go.dataset.admGo);
});

// Le bouton retour du haut : d'une page de l'Admin, on revient à son accueil
document.addEventListener("click", e => {
  if (!e.target.closest("#ecBack") || !isTabActive("admin") || admPage === "home") return;
  e.stopPropagation();
  admShow("home");
}, true);

// ---------- Chargement ----------
// fromRefresh : le bouton ↻ recharge sans quitter la page ouverte
async function renderAdminTab(fromRefresh) {
  if (!state.adminUnlocked) {
    switchTab("boosters");
    return;
  }
  if (fromRefresh !== true) admShow("home");
  const btn = document.getElementById("refreshStatsBtn");
  btn.classList.add("is-busy");
  const res = await fetchAdminStats();
  btn.classList.remove("is-busy");
  if (!res.ok) {
    showToast("Statistiques indisponibles : reconnecte-toi avec ton mot de passe.");
    return;
  }
  adminData = res.data;
  adminPlayers = Array.isArray(res.data.joueurs) ? res.data.joueurs : [];
  renderAdminHome();
  if (admPage !== "home") admShow(admPage);
  loadTesters();
  loadAdminAvatars();
}

document.getElementById("refreshStatsBtn").addEventListener("click", () => renderAdminTab(true));

async function loadAdminAvatars() {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    const { data, error } = await client.from("classement").select("pseudo, avatar").limit(1000);
    if (error || !Array.isArray(data)) return;
    admAvatars = {};
    for (const r of data) if (typeof r.avatar === "string" && isValidCardKey(r.avatar)) admAvatars[String(r.pseudo || "").toLowerCase()] = r.avatar;
    renderAdminHome();
    if (admPage === "players") renderAdminPlayers();
    if (admPage === "site") renderAdminSite();
  } catch (e) {}
}

// ---------- Accueil : bandeau + 3 portes ----------
function renderAdminHome() {
  const d = adminData || {};
  const watch = adminPlayers.filter(p => Number(p.alertes) > 0);
  const band = document.getElementById("admAlertBand");
  band.hidden = !watch.length;
  if (watch.length) {
    band.innerHTML = `<span class="adm-stack">${watch.slice(0, 3).map(p => admFace(p.pseudo, 28)).join("")}</span>
      <b>${watch.length} joueur${watch.length > 1 ? "s" : ""} à regarder</b>${ADM_CHEV}`;
  }
  document.getElementById("admDoorVisits").textContent = formatNumber(Number(d.visites_jour) || 0);
  document.getElementById("admDoorBars").innerHTML = admBars(admDays());
  const sub = document.getElementById("admSiteSub");
  const nbT = adminTesters.length;
  sub.innerHTML = `<i class="adm-dot${maintenance.on ? " is-off" : ""}"></i>${maintenance.on ? "En maintenance" : "Ouvert"}${nbT ? ` · ${nbT} testeur${nbT > 1 ? "s" : ""}` : ""}`;
  document.getElementById("admDoorPlayers").textContent = formatNumber(Number(d.comptes) || adminPlayers.length);
  document.getElementById("admDoorActive").textContent = `comptes · ${formatNumber(Number(d.actifs_jour) || 0)} actifs`;
  document.getElementById("admDoorFaces").innerHTML = adminPlayers.slice(0, 5).map(p => admFace(p.pseudo, 38)).join("");
  const tools = admVisibleTools();
  document.getElementById("admDoorTools").textContent = tools.length;
  document.getElementById("admToolsSub").textContent = state.testProfile ? "Sur ton profil de test" : "Sur ton compte";
  const pick = ["coin", "pack", "book", "diam", "spark", "sun", "check", "eye"];
  document.getElementById("admDoorToolIcons").innerHTML = pick.map(ic => {
    const t = tools.find(x => x.ic === ic) || tools[0];
    return `<span class="adm-tool-ic" style="--tc:${admToolColor(t)}">${admSvg(ic, "")}</span>`;
  }).join("");
}

document.getElementById("admAlertBand").addEventListener("click", () => {
  adminPlayerSort = "alertes";
  admShow("players");
});

// ---------- Le site ----------
function renderAdminSite() {
  const d = adminData || {};
  const days = admDays();
  document.getElementById("admToday").innerHTML = `
    <div class="adm-nums">
      <div><b>${formatNumber(Number(d.visites_jour) || 0)}</b><span>visites</span></div>
      <div><b>${formatNumber(Number(d.actifs_jour) || 0)}</b><span>actifs</span></div>
      <div><b>${formatNumber(Number(d.comptes) || 0)}</b><span>comptes</span></div>
    </div>
    ${days.length ? `<div class="adm-bars adm-bars-big">${admBars(days)}</div>
      <div class="adm-bars-legend"><span>il y a ${days.length} jours</span><span>aujourd'hui</span></div>` : ""}`;
  admSyncMaint();
  const figs = [
    ["Visites sur 7 jours", d.visites_7j], ["Visites sur 30 jours", d.visites_30j], ["Actifs sur 7 jours", d.actifs_7j],
    ["Comptes liés à Discord", d.discord_lies], ["Joueurs de l'Étoile cette semaine", d.etoile_joueurs]
  ];
  document.getElementById("admFigures").innerHTML = figs.map(([l, v]) => `<div><span>${l}</span><b>${formatNumber(Number(v) || 0)}</b></div>`).join("");
  document.getElementById("admTestersCap").textContent = adminTesters.length ? `Testeurs · ${adminTesters.length}` : "Testeurs";
  document.getElementById("admTesters").innerHTML = adminTesters.length
    ? adminTesters.map(t => `<button class="st-row adm-p" type="button" data-pseudo="${escapeHTML(String(t.pseudo || ""))}">${admFace(t.pseudo, 34)}
        <span class="adm-p-main"><b>${escapeHTML(String(t.pseudo || ""))}</b>${t.ajoute_par ? `<small>nommé par ${escapeHTML(String(t.ajoute_par))}</small>` : ""}</span>${ADM_CHEV}</button>`).join("")
    : `<div class="st-row adm-empty">Personne. Nomme un testeur depuis sa fiche.</div>`;
}

// Interrupteur Ouvert / Maintenance (le vrai bouton est dans cloud.js)
function admSyncMaint() {
  const label = document.getElementById("admMaintLabel");
  if (!label) return;
  label.textContent = maintenance.on ? "Site en maintenance" : "Site ouvert";
  document.getElementById("admMaintSwitch").classList.toggle("is-on", !maintenance.on);
  const input = document.getElementById("maintMessageInput");
  if (input && document.activeElement !== input && maintenance.on) input.value = maintenance.message || "";
  if (adminData) renderAdminHome();
}

document.getElementById("admMaintRow").addEventListener("click", () => document.getElementById("maintToggleBtn").click());
document.getElementById("admTesters").addEventListener("click", e => {
  const row = e.target.closest("[data-pseudo]");
  if (row) openAdminPlayer(row.dataset.pseudo);
});

// ---------- Les joueurs ----------
let adminPlayerSort = "recent";

function renderAdminPlayers() {
  const list = document.getElementById("adminPlayersList");
  const q = (document.getElementById("adminPlayerSearch").value || "").trim().toLowerCase();
  const players = adminPlayers.filter(p => !q || String(p.pseudo || "").toLowerCase().includes(q));
  document.getElementById("adminPlayersCount").textContent = formatNumber(adminPlayers.length);

  const sorters = {
    recent: (a, b) => new Date(b.derniere_activite || 0) - new Date(a.derniere_activite || 0),
    cartes: (a, b) => (Number(b.cartes) || 0) - (Number(a.cartes) || 0),
    shinys: (a, b) => (Number(b.shinys) || 0) - (Number(a.shinys) || 0),
    alertes: (a, b) => (Number(b.alertes) || 0) - (Number(a.alertes) || 0) || new Date(b.derniere_activite || 0) - new Date(a.derniere_activite || 0),
    nom: (a, b) => String(a.pseudo).localeCompare(String(b.pseudo), "fr")
  };
  players.sort(sorters[adminPlayerSort] || sorters.recent);
  const nbAlerts = adminPlayers.filter(p => Number(p.alertes) > 0).length;
  document.querySelectorAll("#adminPlayerSort [data-sort]").forEach(b => {
    b.classList.toggle("active", b.dataset.sort === adminPlayerSort);
    if (b.dataset.sort === "alertes") b.textContent = nbAlerts ? `Alertes ${nbAlerts}` : "Alertes";
  });

  if (!players.length) {
    list.innerHTML = `<div class="st-row adm-empty">${q ? "Aucun joueur ne correspond." : "Aucun compte pour l'instant."}</div>`;
    return;
  }
  const testerKeys = new Set(adminTesters.map(t => String(t.pseudo || "").toLowerCase()));
  list.innerHTML = players.slice(0, 300).map(p => {
    const pseudo = String(p.pseudo || "");
    const key = pseudo.toLowerCase();
    const tags = [
      ADMIN_PSEUDOS.indexOf(key) !== -1 ? '<em class="adm-tag is-admin">admin</em>' : "",
      testerKeys.has(key) ? '<em class="adm-tag is-tester">testeur</em>' : "",
      p.bloque ? '<em class="adm-tag is-red">bloqué</em>' : ""
    ].join("");
    const alert = Number(p.alertes) > 0;
    return `<button class="st-row adm-p" type="button" data-pseudo="${escapeHTML(pseudo)}">${admFace(pseudo, 40)}
      <span class="adm-p-main"><b>${escapeHTML(pseudo)}${tags}</b>
      <small>${formatNumber(Number(p.cartes) || 0)} cartes · ${formatNumber(Number(p.shinys) || 0)} Shiny · ${escapeHTML(timeAgo(p.derniere_activite))}</small></span>
      ${alert ? `<i class="adm-red" title="${Number(p.alertes)} alerte(s)"></i>` : ""}${ADM_CHEV}</button>`;
  }).join("");
}

document.getElementById("adminPlayersList").addEventListener("click", e => {
  const row = e.target.closest("[data-pseudo]");
  if (row) openAdminPlayer(row.dataset.pseudo);
});
document.querySelectorAll("#adminPlayerSort [data-sort]").forEach(b => b.addEventListener("click", () => {
  adminPlayerSort = b.dataset.sort;
  renderAdminPlayers();
}));
document.getElementById("adminPlayerSearch").addEventListener("input", renderAdminPlayers);

// ---------- Testeurs du site de test ----------
// On nomme / retire un testeur depuis sa fiche (interrupteur « Testeur »).
let adminTesters = [];

async function loadTesters() {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const r = await cloudCall("admin_testeurs", { p_key: cred.key, p_hash: cred.hash });
  adminTesters = r.ok && r.data && Array.isArray(r.data.testeurs) ? r.data.testeurs : [];
  renderAdminHome();
  if (admPage === "players") renderAdminPlayers();
  if (admPage === "site") renderAdminSite();
}

async function changeTester(fn, pseudo) {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred || !pseudo) return false;
  const r = await cloudCall(fn, { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase() });
  const adding = fn === "admin_testeur_ajouter";
  const messages = {
    ok: adding ? `${pseudo} est maintenant testeur.` : `${pseudo} n'est plus testeur.`,
    not_found: `Aucun compte nommé « ${pseudo} ».`,
    denied: "Reconnecte-toi avec ton compte admin."
  };
  showToast(r.ok ? (messages[r.data] || "Échec inattendu.") : "Serveur injoignable, réessaie.");
  await loadTesters();
  return r.ok && r.data === "ok";
}

// ---------- Boîte à outils ----------
// Sur le site de test : sur ton profil de test (rien ne part sur ton vrai compte).
// Sur le site officiel : sur ton vrai compte, donc chaque outil demande d'abord.
const ADM_TOOL_CATS = [
  ["res", "Ressources", "#ffd36b"], ["cards", "Cartes", "#b98cff"], ["pulls", "Tirages", "#ff8fc8"],
  ["time", "Temps", "#6cb8ff"], ["prog", "Progrès", "#36e0a0"], ["prof", "Profil", "#c9c6d4"]
];
const ADM_TOOLS = [
  { cat: "res", label: "+10 000 pièces", ic: "coin", run: () => { state.coins += 10000; } },
  { cat: "res", label: "+50 boosters", ic: "pack", run: () => { state.boosters += 50; } },
  { cat: "res", label: "+100 essences", ic: "spark", run: () => { ESSENCES.forEach(e => addEssences(e.id, 100)); } },
  { cat: "res", label: "+5 Shiny", ic: "spark", run: () => addPacks("shiny", 5) },
  { cat: "res", label: "+3 Légendaires", ic: "crown", run: () => addPacks("legend", 3) },
  { cat: "res", label: "+3 spéciaux", ic: "map", run: () => {
    for (const t of TYPES_FR) addPacks(`type:${t}`, 3);
    for (const r of REGIONS) addPacks(`region:${r.gen}`, 3);
  } },

  { cat: "cards", label: "Tout le Pokédex", ic: "book", run: () => giveCards(DEX.map(d => `${d.id}_N`)) },
  { cat: "cards", label: "Tous les Shiny", ic: "spark", run: () => giveCards(DEX.map(d => `${d.id}_S`)) },
  { cat: "cards", label: "Toutes les Méga", ic: "diam", run: () => { for (const m of MEGA_CARDS) state.megas[m.code] = (state.megas[m.code] || 0) + 1; } },
  { cat: "cards", label: "Une carte précise", ic: "search", run: () => admGiveCardSheet(), noSave: true, noAsk: true },
  { cat: "cards", label: "Vider la collection", ic: "trash", danger: "Vider toute la collection (cartes et Méga) ?", run: () => {
    state.collection = {};
    state.megas = {};
    state.lastPack = [];
  } },

  { cat: "pulls", label: "4 Mythiques", ic: "spark", run: () => demoPack(d => d.category === "mythical", false), noSave: true, noAsk: true },
  { cat: "pulls", label: "4 Légendaires", ic: "crown", run: () => demoPack(d => d.category === "legendary", false), noSave: true, noAsk: true },
  { cat: "pulls", label: "Booster Méga", ic: "diam", run: () => {
    const cards = [];
    for (let i = 0; i < BOOSTER_SIZE - 1; i++) cards.push(rollStandardCard());
    cards.push(megaCardObj(pickRandom(MEGA_CARDS)));
    startFullscreenReveal(cards, "standard");
  }, noSave: true },
  { cat: "pulls", label: "4 Shiny Stellaire", ic: "spark", run: () => demoPack(d => getShinyRarity(d) === "Shiny Stellaire", true), noSave: true, noAsk: true },
  { cat: "pulls", label: "Grosses cartes", ic: "gift", run: () => {
    const pull = [];
    for (let i = 0; i < 10; i++) pull.push(rollBigPackCard(i));
    startFullscreenReveal(pull);
  }, noSave: true },

  { cat: "time", label: "Jour suivant", ic: "sun", run: () => {
    state.minigameDay = null; state.missionDay = null; state.battleDay = null;
    state.shopCards = null; state.legendPackDay = null; state.shinyPackDay = null;
  } },
  { cat: "time", label: "Semaine suivante", ic: "cal", run: () => { state.weekKey = null; state.starWeek = null; state.mgWeek = null; } },
  { cat: "time", label: "Boosters gratuits", ic: "timer", run: () => { state.boosterHour = null; } },

  { cat: "prog", label: "Finir les missions", ic: "check", run: () => { for (const g of state.missions.concat(state.quests)) g.progress = g.target; } },
  { cat: "prog", label: "Succès à récupérer", ic: "trophy", run: () => {
    Object.assign(state.stats, { boostersOpened: 500, coinsSpent: 50000, battlesWon: 100, masterWins: 1, bestStarMs: 300 });
    giveCards(DEX.map(d => `${d.id}_N`));
    giveCards(DEX.slice(0, 100).map(d => `${d.id}_S`));
    autoFillTeam();
  } },
  { cat: "prog", label: "Succès à zéro", ic: "reset", danger: "Remettre les succès et les statistiques à zéro ?", run: () => {
    state.achievementsClaimed = [];
    state.stats = sanitizeStats({});
  } },
  { cat: "prog", label: "Équipe la plus forte", ic: "sword", run: () => autoFillTeam() },

  { cat: "prof", label: "Tout infini", ic: "inf", testOnly: true, danger: "Remplacer ton profil de test par un profil complet (pièces et boosters infinis) ?", run: () => enterTestProfile(true), noSave: true },
  { cat: "prof", label: "Nouveau joueur", ic: "sprout", testOnly: true, danger: "Remettre ton profil de test à zéro, comme un nouveau joueur ?", run: () => enterTestProfile(false), noSave: true },
  { cat: "prof", label: "Effacer l'appareil", ic: "phone", realOnly: true, danger: "Effacer la sauvegarde de cet appareil ? Le compte en ligne n'est pas supprimé.", run: () => {
    state = createDefaultState();
    saveState();
    renderAll();
    switchTab("boosters");
  }, noSave: true },
  { cat: "prof", label: "Écran maintenance", ic: "eye", run: () => previewOverlay("maintOverlay"), noSave: true, noAsk: true }
];

function admVisibleTools() {
  const test = !!state.testProfile;
  return ADM_TOOLS.filter(t => (test || !t.testOnly) && (!test || !t.realOnly));
}

function admToolColor(t) {
  return t.danger ? "var(--red)" : (ADM_TOOL_CATS.find(c => c[0] === t.cat) || [])[2] || "var(--gold)";
}

function renderAdminTools() {
  const tools = admVisibleTools();
  document.getElementById("admToolsCount").textContent = tools.length;
  document.getElementById("admToolsWarn").hidden = !!state.testProfile;
  document.getElementById("admTools").innerHTML = ADM_TOOL_CATS.map(([id, name, col]) => {
    const list = tools.filter(t => t.cat === id);
    if (!list.length) return "";
    return `<p class="adm-cat"><i style="background:${col}"></i>${name}</p>
      <div class="adm-tool-row">${list.map(t => `<button class="adm-tool" type="button" data-tool="${ADM_TOOLS.indexOf(t)}" style="--tc:${admToolColor(t)}">
        <span class="adm-tool-ic">${admSvg(t.ic, "")}</span><b>${escapeHTML(t.label)}</b></button>`).join("")}</div>`;
  }).join("");
}

document.getElementById("admTools").addEventListener("click", e => {
  const b = e.target.closest("[data-tool]");
  if (b) admRunTool(ADM_TOOLS[Number(b.dataset.tool)]);
});

async function admRunTool(t) {
  if (!state.adminUnlocked || !t) return;
  if (t.danger) {
    if (!(await askConfirm(t.danger, { confirmLabel: t.label, danger: true }))) return;
  } else if (!state.testProfile && !t.noAsk) {
    if (!(await askConfirm(`${t.label} : sur le site officiel, ça change ton vrai compte. Continuer ?`, { confirmLabel: "Continuer" }))) return;
  }
  if ((await t.run()) === false || t.noSave) return;
  ensureAllResets(state);
  saveState();
  renderAll();
  showToast(`${t.label} : fait !`);
}

// Donner une carte précise (petite fenêtre)
function admGiveCardSheet() {
  const box = document.createElement("div");
  box.className = "adm-give";
  box.innerHTML = `
    <label class="search-field">${admSvg("search", "")}<input type="text" id="admGiveInput" placeholder="Nom ou numéro (ex. Pikachu, 150)" autocomplete="off" /></label>
    <button class="st-row adm-give-shiny" type="button" id="admGiveShiny">${admSvg("spark")}<span class="st-label">Shiny</span><span class="adm-switch"></span></button>
    <button class="st-done" type="button" id="admGiveBtn">Donner</button>`;
  const close = openSheet({ title: "Une carte précise", content: box });
  const sw = box.querySelector("#admGiveShiny");
  sw.addEventListener("click", () => sw.querySelector(".adm-switch").classList.toggle("is-on"));
  box.querySelector("#admGiveBtn").addEventListener("click", async () => {
    const dex = findPokemon(box.querySelector("#admGiveInput").value);
    if (!dex) { showToast("Pokémon introuvable."); return; }
    const shiny = sw.querySelector(".adm-switch").classList.contains("is-on");
    if (!state.testProfile && !(await askConfirm(`Ajouter ${dex.name}${shiny ? " Shiny" : ""} à ton vrai compte ?`, { confirmLabel: "Ajouter" }))) return;
    giveCards([`${dex.id}_${shiny ? "S" : "N"}`]);
    saveState();
    renderAll();
    showToast(`${dex.name}${shiny ? " Shiny" : ""} ajouté au classeur !`);
    close();
  });
  setTimeout(() => box.querySelector("#admGiveInput").focus(), 250);
}

// ============================================================
// Fiche d'un joueur (admins) : une page principale (qui il est, ses
// chiffres, ses derniers boosters, ce qu'on peut faire) et des petites
// pages dans la même feuille : Cadeau, Tirages, Collection, Chiffres,
// Alertes, Mot de passe. Les cadeaux / corrections passent par la boîte
// aux lettres (table cadeaux) et sont appliqués par le jeu du joueur.
// ============================================================
// Couleurs des raretés : les mêmes que dans le classeur (COLL_RARITY_COLORS, collection.js)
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
  return `<button type="button" class="pf-tile${c.shiny ? " is-shiny" : ""}${pfRank(c) >= 5 ? " is-big" : ""}" data-key="${k}" style="--rc:${COLL_RARITY_COLORS[c.rarity] || "#ccc"}" title="${escapeHTML(c.dex.name)} • ${escapeHTML(c.rarity)}">
    ${isNew ? '<span class="pf-new">NEW</span>' : ""}
    <img src="${getSpriteThumbUrl(c.dex.id, c.shiny)}" alt="" loading="lazy" decoding="async" />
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

async function openAdminPlayer(pseudo, page) {
  const cred = getActiveCloudCredentials();
  if (!state.adminUnlocked || !cred) return;
  const box = document.createElement("div");
  box.className = "st adm-pf";
  box.innerHTML = '<p class="adm-pf-wait">Chargement de la fiche…</p>';
  const close = openSheet({ content: box });
  const sheet = box.closest(".sheet");
  if (sheet) sheet.classList.add("st-sheet", "adm-pf-sheet");
  const r = await cloudCall("admin_joueur", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase() });
  if (!r.ok || !r.data || r.data.status !== "ok") {
    box.innerHTML = `<p class="adm-pf-wait">${r.ok && r.data && r.data.status === "not_found"
      ? "Compte introuvable."
      : "Impossible de charger la fiche. Réessaie dans un instant."}</p>`;
    return;
  }
  renderAdminPlayer(box, r.data, close, page);
}

function renderAdminPlayer(box, info, close, startPage) {
  const d = sanitizeState(info.data || {});
  const pseudo = String(info.pseudo || "");
  const isAdmin = ADMIN_PSEUDOS.indexOf(pseudo.toLowerCase()) !== -1;
  const reopen = page => { close(); setTimeout(() => openAdminPlayer(pseudo, page), 240); };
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
  const megas = Object.values(d.megas || {}).filter(n => n > 0).length;
  const level = 1 + Math.floor((cards.length + megas) / HOME_LEVEL_STEP);
  const packs = Object.entries(d.packs).filter(([, n]) => n > 0);
  const openings = pfOpenings(d);
  const pending = (info.cadeaux || []).filter(g => !g.recu);
  const received = (info.cadeaux || []).filter(g => g.recu);
  const alerts = info.alertes || [];
  const title = d.profile.title && isKnownTitle(d.profile.title) ? d.profile.title : "Dresseur";
  const back = (label) => `<div class="st-head"><button class="st-back" type="button" data-pf="main" aria-label="Retour"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button><h2>${label}</h2></div>`;
  const row = (ic, label, val = "", attrs = "", chev = true, cls = "") =>
    `<button class="st-row${cls}" type="button" ${attrs}>${admSvg(ic)}<span class="st-label">${label}</span><em class="st-val">${val}</em>${chev ? ADM_CHEV : ""}</button>`;

  // Cartes de chaque ouverture, de la plus rare à la moins rare (calculées une seule fois)
  const openCards = openings.map(o => o.c
    .map(k => ({ k, c: cardKeyToCard(k.replace(/!$/, "")) }))
    .sort((a, b) => (b.c ? pfRank(b.c) : 0) - (a.c ? pfRank(a.c) : 0)));
  const pulled = openCards.flatMap(list => list.map(x => x.c).filter(Boolean));
  const pulledShiny = pulled.filter(c => c.shiny).length;
  const pulledBig = pulled.filter(c => pfRank(c) >= 5).length;
  const best = pulled.slice().sort((a, b) => pfRank(b) - pfRank(a))[0];
  // Derniers boosters : les plus belles cartes des 3 dernières ouvertures
  const lastCards = openCards.slice(0, 3).flat().filter(x => x.c && !x.c.mega).map(x => x.c)
    .sort((a, b) => pfRank(b) - pfRank(a)).slice(0, 5);

  const chips = [
    isAdmin ? '<em class="adm-tag is-admin">admin</em>' : "",
    info.testeur ? '<em class="adm-tag is-tester">testeur</em>' : "",
    info.discord ? '<em class="adm-tag">Discord</em>' : "",
    info.bloque ? '<em class="adm-tag is-red">bloqué 10 min</em>' : ""
  ].join("");

  box.innerHTML = `
    <div class="st-page is-on" data-page="main">
      <header class="ap-hero">
        <div class="ap-ban" style="${getBannerStyle(d.profile.banner)}"></div>
        <div class="ap-id">
          <span class="ap-av">${avatarHTML(d.profile.avatar, 78)}</span>
          <div class="ap-id-txt"><h2>${escapeHTML(pseudo)}</h2><span>Niv. ${level} · vu ${escapeHTML(timeAgo(info.maj))}</span></div>
        </div>
        <p class="ap-title">${escapeHTML(title)}${d.profile.bio ? ` · « ${escapeHTML(d.profile.bio)} »` : ""}</p>
        ${chips ? `<div class="ap-chips">${chips}</div>` : ""}
      </header>
      <div class="adm-nums ap-nums">
        <div><b>${formatNumber(cards.length)}</b><span>cartes</span></div>
        <div><b>${formatNumber(shinies)}</b><span>Shiny</span></div>
        <div><b>${formatNumber(dex)}</b><span>Pokédex</span></div>
      </div>
      ${alerts.length ? `<button class="adm-alert ap-alert" type="button" data-pf="alertes">${admSvg("alert", "")}
        <b>${alerts.length} alerte${alerts.length > 1 ? "s" : ""}</b><small>${escapeHTML(timeAgo(alerts[0].quand))}</small>${ADM_CHEV}</button>` : ""}
      ${lastCards.length ? `<p class="st-cap ap-cap"><span>Derniers boosters</span><span>${escapeHTML(timeAgo(new Date(openings[0].t).toISOString()))}</span></p>
        <button class="ap-last" type="button" data-pf="tirages" id="apLast" aria-label="Voir ses tirages"></button>` : ""}
      <p class="st-cap">Agir</p>
      <div class="st-group">
        ${row("gift", "Envoyer un cadeau", pending.length ? `${pending.length} en attente` : "", 'data-pf="cadeau"')}
        ${row("history", "Ses tirages", openings.length ? formatNumber(openings.length) : "", 'data-pf="tirages"')}
        ${row("cards", "Sa collection", `${formatNumber(copies)} cartes`, 'data-pf="collection"')}
        ${row("chart", "Ses chiffres", "", 'data-pf="chiffres"')}
      </div>
      <p class="st-cap">Compte</p>
      <div class="st-group">
        ${isAdmin ? "" : `<button class="st-row" type="button" id="apTester">${admSvg("flask")}<span class="st-label">Testeur</span><span class="adm-switch${info.testeur ? " is-on" : ""}"></span></button>`}
        ${row("key", "Nouveau mot de passe", "", 'data-pf="mdp"')}
        ${row("copy", "Copier la sauvegarde", "pour un bug", 'id="apCopySave"', false)}
        ${row("trash", "Remettre à zéro", "", 'id="apReset"', false, " ap-danger")}
      </div>
    </div>

    <div class="st-page" data-page="cadeau">
      ${back("Envoyer un cadeau")}
      <div class="pf-quick">
        <button type="button" data-q='{"coins":500}'>+500 pièces</button>
        <button type="button" data-q='{"coins":2000}'>+2 000 pièces</button>
        <button type="button" data-q='{"coins":-500}'>−500 pièces</button>
        <button type="button" data-q='{"boosters":5}'>+5 boosters</button>
        <button type="button" data-q='{"boosters":-5}'>−5 boosters</button>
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
        <label class="pf-wide">Message (option) <input type="text" class="input-control" id="apMsg" maxlength="200" placeholder="Ex. : Merci d'avoir signalé le bug !" /></label>
      </div>
      <div class="pf-parcel" id="apPreview"></div>
      <button type="button" class="st-done" id="apSend">Envoyer le colis</button>
      ${pending.length ? `<p class="st-cap">En attente</p><div class="st-group">${pending.map(g => `<div class="st-row ap-line"><span class="ap-line-txt"><b>${escapeHTML(describeGift(g.contenu))}</b><small>${escapeHTML(timeAgo(g.le))} par ${escapeHTML(g.par)}${g.message ? ` · « ${escapeHTML(g.message)} »` : ""}</small></span><button type="button" class="ap-mini" data-cancel="${Number(g.id)}">Annuler</button></div>`).join("")}</div>` : ""}
      ${received.length ? `<p class="st-cap">Déjà reçus</p><div class="st-group">${received.slice(0, 10).map(g => `<div class="st-row ap-line"><span class="ap-line-txt"><b>${escapeHTML(describeGift(g.contenu))}</b><small>reçu ${escapeHTML(timeAgo(g.recu))} · par ${escapeHTML(g.par)}</small></span></div>`).join("")}</div>` : ""}
    </div>

    <div class="st-page" data-page="tirages">
      ${back("Ses tirages")}
      <div class="pf-filter" id="pfOpenFilter">
        <button type="button" data-f="all" class="active">Tout</button>
        <button type="button" data-f="big">Légendaires et +</button>
        <button type="button" data-f="shiny">Avec Shiny</button>
        <button type="button" data-f="new">Avec nouveautés</button>
      </div>
      <div class="pf-openings" id="pfOpenings"></div>
    </div>

    <div class="st-page" data-page="collection">
      ${back("Sa collection")}
      <label class="search-field adm-search">${admSvg("search", "")}<input type="search" id="pfColSearch" placeholder="Nom, numéro, type…" autocomplete="off" /></label>
      <div class="pf-filter" id="pfColSort">
        <button type="button" data-s="power" class="active">Puissance</button>
        <button type="button" data-s="rarity">Rareté</button>
        <button type="button" data-s="count">Exemplaires</button>
        <button type="button" data-s="id">N°</button>
        <button type="button" data-s="shiny">Shiny</button>
      </div>
      <p class="pf-hint" id="pfColInfo"></p>
      <div class="pf-grid" id="pfColGrid"></div>
    </div>

    <div class="st-page" data-page="chiffres">
      ${back("Ses chiffres")}
      <div class="st-group st-figures">
        ${[["Pièces", formatNumber(d.coins)], ["Boosters", formatNumber(d.boosters + d.hourlyFree)], ["Pokédex", `${formatNumber(dex)} / ${TOTAL_DEX}`],
          ["Méga", formatNumber(megas)], ["Doublons", formatNumber(copies - cards.length)], ["Cartes améliorées", formatNumber(Object.keys(d.cardLevels).length)],
          ["Boosters ouverts", formatNumber(d.stats.boostersOpened)], ["Victoires", formatNumber(d.stats.battlesWon)], ["Pièces dépensées", formatNumber(d.stats.coinsSpent)],
          ["Étoiles filantes attrapées", formatNumber(d.stats.starsCaught || 0)], ["Meilleure étoile", d.stats.bestStarMs ? `${d.stats.bestStarMs} ms` : "—"],
          ["Succès obtenus", `${d.achievementsClaimed.length} / ${ACHIEVEMENTS.length}`], ["Maître Stellaire battu", `${formatNumber(d.stats.masterWins || 0)} fois`],
          ["Compte Discord", info.discord ? "lié" : "non lié"]].map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join("")}
      </div>
      ${packs.length ? `<p class="st-cap">Boosters spéciaux en stock</p>
        <div class="pf-packs">${packs.map(([id, n]) => `<span class="pf-pack"><img src="${getPackImage(id)}" alt="" loading="lazy" /><b>×${n}</b><small>${escapeHTML(pfPackName(id).replace("Booster ", ""))}</small></span>`).join("")}</div>` : ""}
      ${pulled.length ? `<p class="st-cap">Sa chance (${openings.length} dernières ouvertures)</p>
        <div class="st-group st-figures">
          <div><span>Cartes tirées</span><b>${pulled.length}</b></div>
          <div><span>Shiny</span><b>${pulledShiny} (${Math.round((pulledShiny / pulled.length) * 1000) / 10} %)</b></div>
          <div><span>Légendaires et mieux</span><b>${pulledBig}</b></div>
          ${best ? `<div><span>Meilleur tirage</span><b style="color:${COLL_RARITY_COLORS[best.rarity]}">${escapeHTML(best.dex.name)}${best.shiny ? " Shiny" : ""}</b></div>` : ""}
        </div>` : ""}
      <p class="st-cap">Ses cartes les plus fortes</p>
      <div class="pf-best" id="pfBest"></div>
    </div>

    <div class="st-page" data-page="alertes">
      ${back("Alertes")}
      <p class="ap-note">Gros gains de cartes d'un coup, sur les 30 derniers jours.</p>
      <div class="st-group">${alerts.map(a => `<div class="st-row ap-line"><span class="ap-line-txt"><b>${a.cartes_avant} → ${a.cartes_apres} cartes</b><small>${escapeHTML(timeAgo(a.quand))} · ${a.shinys_avant} → ${a.shinys_apres} Shiny</small></span><button type="button" class="ap-mini" data-alert="${escapeHTML(String(a.quand))}">Vu</button></div>`).join("")}</div>
      ${alerts.length > 1 ? '<button type="button" class="st-done ap-ghost" data-alert-all>Tout effacer</button>' : ""}
    </div>

    <div class="st-page" data-page="mdp">
      ${back("Nouveau mot de passe")}
      <p class="ap-note">Vérifie que c'est bien ${escapeHTML(pseudo)} qui demande, puis envoie-lui le mot de passe en privé. Ses cartes ne changent pas.</p>
      <input type="text" class="input-control ap-input" id="apPwdInput" maxlength="48" placeholder="Nouveau mot de passe (6 caractères min.)" autocomplete="off" />
      <button type="button" class="st-done" id="apPwdBtn">Changer le mot de passe</button>
    </div>`;

  // ---- Pages ----
  const show = name => {
    box.querySelectorAll(".st-page").forEach(p => p.classList.toggle("is-on", p.dataset.page === name));
    const content = box.closest(".sheet-content");
    if (content) content.scrollTop = 0;
    if (name === "chiffres") fillBest();
  };
  box.addEventListener("click", e => {
    const go = e.target.closest("[data-pf]");
    if (go) show(go.dataset.pf);
  });

  // ---- Derniers boosters : de vraies cartes ----
  const last = box.querySelector("#apLast");
  if (last) for (const c of lastCards) {
    const w = document.createElement("span");
    w.className = "ap-last-card";
    w.appendChild(buildCardElement(c, { ownedCount: 1, noClick: true }));
    last.appendChild(w);
  }

  // ---- Ses cartes les plus fortes (construites à la première visite) ----
  let bestDone = false;
  const fillBest = () => {
    if (bestDone) return;
    bestDone = true;
    const bestBox = box.querySelector("#pfBest");
    const top = cards.slice().sort((a, b) => b.power - a.power).slice(0, 6);
    if (!top.length) bestBox.innerHTML = '<p class="ap-note">Aucune carte.</p>';
    for (const c of top) {
      const w = document.createElement("div");
      w.className = "pf-best-card";
      w.appendChild(buildCardElement(c, { ownedCount: c.n, level: c.lvl, noClick: true }));
      bestBox.appendChild(w);
    }
  };

  // ---- Tirages ----
  const renderOpenings = f => {
    const wrap = box.querySelector("#pfOpenings");
    const html = [];
    openings.forEach((o, i) => {
      const sorted = openCards[i];
      const cs = sorted.map(x => x.c).filter(Boolean);
      const nNew = o.c.filter(k => /!$/.test(k)).length;
      const nShiny = cs.filter(c => c.shiny).length;
      if ((f === "big" && !cs.some(c => pfRank(c) >= 5)) || (f === "shiny" && !nShiny) || (f === "new" && !nNew)) return;
      const topC = cs[0];
      const img = o.s === "outil" ? "" : `<img class="pf-open-pack" src="${getPackImage(o.s)}" alt="" loading="lazy" />`;
      html.push(`<article class="pf-open" style="--rc:${topC ? COLL_RARITY_COLORS[topC.rarity] : "#ccc"}">
        <header>
          ${img || `<span class="pf-open-pack pf-open-tool">${admSvg("flask", "")}</span>`}
          <div class="pf-open-info">
            <b>${escapeHTML(pfPackName(o.s))}${o.p > 1 ? ` <i>×${o.p}</i>` : ""}</b>
            <small>${escapeHTML(pfDate(o.t))} · ${escapeHTML(timeAgo(new Date(o.t).toISOString()))}</small>
            <span class="pf-open-tags">
              <em>${o.c.length} cartes</em>
              ${nNew ? `<em class="t-new">${nNew} nouvelle${nNew > 1 ? "s" : ""}</em>` : ""}
              ${nShiny ? `<em class="t-shiny">${nShiny} Shiny</em>` : ""}
              ${topC && pfRank(topC) >= 3 ? `<em style="color:var(--rc)">Top : ${escapeHTML(topC.rarity)}</em>` : ""}
            </span>
          </div>
        </header>
        <div class="pf-open-cards">${sorted.map(x => pfTile(x.k)).join("")}</div>
        ${o.old ? '<p class="pf-hint">Ancien format : les nouveautés ne sont pas connues.</p>' : ""}
      </article>`);
    });
    wrap.innerHTML = html.length ? html.join("")
      : `<p class="ap-note">${openings.length ? "Aucune ouverture ne correspond." : "Aucun tirage enregistré pour l'instant."}</p>`;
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
      ? `${total} carte${total > 1 ? "s" : ""}${total > 150 ? " · les 150 premières" : ""}. Touche une carte pour la donner ou la retirer.`
      : "Aucune carte ne correspond.";
    box.querySelector("#pfColGrid").innerHTML = list.map(c => pfTile(c.key, { sub: `×${c.n}${c.lvl > 1 ? ` · niv. ${c.lvl}` : ""}` })).join("");
  };
  box.querySelector("#pfColSearch").addEventListener("input", renderCollection);
  box.querySelectorAll("#pfColSort [data-s]").forEach(b => b.addEventListener("click", () => {
    colSort = b.dataset.s;
    box.querySelectorAll("#pfColSort [data-s]").forEach(x => x.classList.toggle("active", x === b));
    renderCollection();
  }));
  renderCollection();

  // Toucher une carte (tirages ou collection) prépare le colis
  box.addEventListener("click", e => {
    const tile = e.target.closest(".pf-tile");
    if (!tile) return;
    const c = cardKeyToCard(tile.dataset.key);
    if (!c) return;
    box.querySelector("#apCard").value = c.dex.name;
    box.querySelector("#apCardShiny").checked = !!c.shiny;
    box.querySelector("#apCardQty").value = "1";
    show("cadeau");
    showToast(`${c.dex.name}${c.shiny ? " Shiny" : ""} : choisis le nombre (négatif pour retirer) puis « Ajouter la carte ».`);
  });

  // ---- Cadeau : colis en préparation ----
  const parcel = { coins: 0, boosters: 0, packs: {}, cards: {}, levels: {} };
  const preview = box.querySelector("#apPreview");
  const refresh = () => {
    parcel.coins = Math.trunc(Number(box.querySelector("#apCoins").value) || 0);
    parcel.boosters = Math.trunc(Number(box.querySelector("#apBoosters").value) || 0);
    const txt = describeGift(parcel);
    preview.classList.toggle("is-empty", txt === "—");
    preview.innerHTML = txt === "—"
      ? "Colis vide : ajoute des pièces, des boosters ou des cartes. Un nombre négatif retire."
      : `<span><b>Pour ${escapeHTML(pseudo)} :</b> ${escapeHTML(txt)}</span><button type="button" class="ap-mini" id="apClear">Vider</button>`;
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
      showToast(`Colis envoyé à ${pseudo} !`);
      reopen("cadeau");
    } else {
      showToast("Envoi impossible. Réessaie.");
    }
  });
  box.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", async () => {
    const cred = getActiveCloudCredentials();
    const res = await cloudCall("admin_cadeau_annuler", { p_key: cred.key, p_hash: cred.hash, p_id: Number(b.dataset.cancel) });
    showToast(res.ok && res.data === "ok" ? "Colis annulé." : "Ce colis a déjà été reçu.");
    reopen("cadeau");
  }));

  // ---- Alertes déjà vues : effacées (une par une, ou toutes) ----
  const clearAlerts = async (b, quand) => {
    const cred = getActiveCloudCredentials();
    if (!cred) return;
    b.disabled = true;
    const res = await cloudCall("admin_alertes_effacer", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo, p_quand: quand });
    if (res.ok && res.data === "ok") { showToast(quand ? "Alerte effacée." : "Alertes effacées."); reopen(); }
    else { b.disabled = false; showToast("Impossible d'effacer : reconnecte-toi avec ton compte admin."); }
  };
  box.querySelectorAll("[data-alert]").forEach(b => b.addEventListener("click", () => clearAlerts(b, b.dataset.alert)));
  const allAlerts = box.querySelector("[data-alert-all]");
  if (allAlerts) allAlerts.addEventListener("click", async () => {
    if (await askConfirm(`Effacer les ${alerts.length} alertes de ${pseudo} ?`, { confirmLabel: "Tout effacer" })) clearAlerts(allAlerts, null);
  });

  // ---- Compte ----
  const tester = box.querySelector("#apTester");
  if (tester) tester.addEventListener("click", async () => {
    tester.disabled = true;
    const sw = tester.querySelector(".adm-switch");
    sw.classList.toggle("is-on");
    const ok = await changeTester(info.testeur ? "admin_testeur_retirer" : "admin_testeur_ajouter", pseudo);
    if (ok) info.testeur = !info.testeur;
    else sw.classList.toggle("is-on", !!info.testeur);
    tester.disabled = false;
  });
  box.querySelector("#apCopySave").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(info.data || {})); showToast("Sauvegarde copiée."); } catch (e) { showToast("Copie impossible sur cet appareil."); }
  });
  // Mot de passe oublié : le nouveau mot de passe est transformé en empreinte ICI,
  // dans le navigateur de l'admin : il n'est jamais envoyé ni enregistré en clair.
  box.querySelector("#apPwdBtn").addEventListener("click", async () => {
    const cred = getActiveCloudCredentials();
    if (!state.adminUnlocked || !cred) return;
    const pwEl = box.querySelector("#apPwdInput");
    const pw = pwEl.value || "";
    if (pw.length < 6) { showToast("Le mot de passe doit faire au moins 6 caractères."); return; }
    const btn = box.querySelector("#apPwdBtn");
    btn.disabled = true;
    try {
      const r = await cloudCall("admin_reinitialiser_mdp", {
        p_key: cred.key, p_hash: cred.hash, p_cible: pseudo.toLowerCase(), p_nouveau_hash: await cloudDeriveHash(pseudo, pw)
      });
      const messages = {
        ok: `Mot de passe de ${pseudo} changé ! Envoie-le-lui en message privé.`,
        not_found: `Aucun compte nommé « ${pseudo} ».`,
        forbidden: "Ce compte n'est pas admin.",
        auth: "Ton propre mot de passe n'est plus valide : reconnecte-toi."
      };
      showToast(r.ok ? (messages[r.data] || "Échec inattendu.") : "Serveur injoignable, réessaie.");
      if (r.ok && r.data === "ok") { pwEl.value = ""; show("main"); }
    } finally {
      btn.disabled = false;
    }
  });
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
    reopen();
  });

  refresh();
  show(startPage || "main");
}
