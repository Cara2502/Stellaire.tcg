// ============================================================
// Stellaire TCG — Statistiques (réservé aux admins)
// L'onglet « Stats » n'apparaît que pour les comptes admins.
// La vraie protection est côté Supabase : la fonction admin_stats
// vérifie le mot de passe ET que le compte fait partie des admins.
// ============================================================

// Pseudos admins (en minuscules). Doit correspondre à la liste dans supabase/mise-a-jour-2.0.sql.
const ADMIN_PSEUDOS = ["cara25", "ronflex"];

function isAdminAccount() {
  return !!(state.activeAccount && ADMIN_PSEUDOS.indexOf(state.activeAccount.toLowerCase()) !== -1 && !state.testProfile);
}

function updateStatsTabVisibility() {
  const btn = document.getElementById("statsTabBtn");
  if (btn) btn.style.display = isAdminAccount() ? "inline-flex" : "none";
}

// Compte une visite par navigateur et par jour (jamais sur le site de démo)
function countVisit() {
  if (DEMO_MODE) return;
  const today = getTodayKey();
  try {
    if (localStorage.getItem("stellaire_visit_day") === today) return;
    localStorage.setItem("stellaire_visit_day", today);
  } catch (e) { return; }
  const client = getSupabaseClient();
  if (!client) return;
  client.rpc("compter_visite").then(() => {}, () => {});
}

async function renderAdminStats() {
  const box = document.getElementById("adminStatsBox");
  if (!box) return;
  if (!isAdminAccount()) {
    box.innerHTML = '<p class="panel-desc">Réservé aux admins.</p>';
    return;
  }
  const key = state.activeAccount.toLowerCase();
  const rec = loadAccountsVault()[key];
  const client = getSupabaseClient();
  if (!client || !rec || !rec.cloudHash) {
    box.innerHTML = '<p class="panel-desc">Reconnecte-toi avec ton mot de passe pour voir les statistiques.</p>';
    return;
  }
  box.innerHTML = '<p class="panel-desc">Chargement…</p>';
  let res;
  try {
    res = await client.rpc("admin_stats", { p_key: key, p_hash: rec.cloudHash });
  } catch (e) {
    res = { error: e };
  }
  if (res.error) {
    box.innerHTML = '<p class="panel-desc">Statistiques indisponibles : la mise à jour Supabase (supabase/mise-a-jour-2.0.sql) n\'a pas encore été faite.</p>';
    return;
  }
  const d = res.data || {};
  if (d.status && d.status !== "ok") {
    box.innerHTML = '<p class="panel-desc">Accès refusé par la base de données.</p>';
    return;
  }

  const tiles = [
    ["Visites aujourd'hui", d.visites_jour],
    ["Visites (7 jours)", d.visites_7j],
    ["Visites (30 jours)", d.visites_30j],
    ["Joueurs au classement", d.joueurs],
    ["Joueurs Étoile cette semaine", d.etoile_joueurs],
    ["Moyenne de cartes / joueur", d.cartes_moyenne]
  ];

  // Petit graphique des visites des 14 derniers jours
  const days = Array.isArray(d.visites_par_jour) ? d.visites_par_jour.slice(-14) : [];
  const max = Math.max(1, ...days.map(x => Number(x.n) || 0));
  const bars = days.map(x => {
    const n = Number(x.n) || 0;
    const label = String(x.jour || "").slice(5).split("-").reverse().join("/");
    return `<div class="visit-bar" title="${escapeHTML(label)} : ${n} visite(s)"><span class="visit-bar-value">${n}</span><span class="visit-bar-fill" style="height:${Math.round((n / max) * 100)}%"></span><span class="visit-bar-label">${escapeHTML(label)}</span></div>`;
  }).join("");

  const top = Array.isArray(d.top) ? d.top : [];
  box.innerHTML = `
    <div class="stats-grid">${tiles.map(([label, v]) => `<div class="stat-tile"><strong>${escapeHTML(formatNumber(Number(v) || 0))}</strong><span>${escapeHTML(label)}</span></div>`).join("")}</div>
    <h3 class="panel-subtitle">Visites des 14 derniers jours</h3>
    ${days.length ? `<div class="visit-chart">${bars}</div>` : '<p class="panel-desc">Pas encore de visites enregistrées.</p>'}
    <h3 class="panel-subtitle">Top 5 collection</h3>
    <div class="list-stack">${top.map((p, i) => `<div class="list-row"><strong>#${i + 1} ${escapeHTML(p.pseudo)}</strong><span class="pill pill-cyan">${Number(p.cartes) || 0} cartes • ${Number(p.shinys) || 0} Shinys</span></div>`).join("") || '<p class="panel-desc">Aucun joueur.</p>'}</div>
    <p class="panel-desc" style="margin-top:10px;">Une visite = un navigateur différent par jour. Pour plus de détails (pays, appareils), regarde l'onglet Analytics de Vercel.</p>
  `;
}

document.getElementById("refreshStatsBtn").addEventListener("click", renderAdminStats);
