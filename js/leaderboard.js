// ============================================================
// Stellaire TCG — Classement des collections
// Table Supabase « classement » (lecture publique). La fonction
// classement_soumettre vérifie le mot de passe du joueur puis RECOMPTE
// elle-même ses cartes depuis sa sauvegarde en ligne (mise à jour 2.6) :
// les chiffres envoyés ici ne servent plus qu'à éviter les envois inutiles.
// ============================================================

let leaderboardRows = [];
let leaderboardLoading = false;
let lastScoreSent = "";

function computeCurrentPlayerStats() {
  const keys = Object.keys(state.collection);
  return {
    uniqueCount: keys.length,
    shinyCount: keys.filter(k => k.endsWith("_S")).length,
    totalCopies: keys.reduce((sum, k) => sum + (Number(state.collection[k]) || 0), 0)
  };
}

// Envoie le score du joueur connecté (seulement s'il a changé)
async function syncScoreToSupabase() {
  const cred = getActiveCloudCredentials();
  if (DEMO_MODE || !cred || state.testProfile) return; // le profil de test n'écrit jamais dans la vraie base
  const stats = computeCurrentPlayerStats();
  const payload = {
    p_key: cred.key,
    p_hash: cred.hash,
    p_cartes: stats.uniqueCount,
    p_shinys: stats.shinyCount,
    p_avatar: state.profile.avatar || null,
    p_titre: getDisplayTitle()
  };
  const signature = JSON.stringify([payload.p_key, payload.p_cartes, payload.p_shinys, payload.p_avatar, payload.p_titre]);
  if (signature === lastScoreSent) return;
  const r = await cloudCall("classement_soumettre", payload);
  if (r.ok && r.data === "ok") lastScoreSent = signature;
}

let leaderboardFetchedAt = 0;
async function fetchAndRenderCloudLeaderboard(force) {
  const client = getSupabaseClient();
  if (!client || leaderboardLoading) return;
  if (!force && Date.now() - leaderboardFetchedAt < 45000) return; // classement encore frais
  leaderboardLoading = true;
  leaderboardFetchedAt = Date.now();
  try {
    const { data, error } = await client
      .from("classement")
      .select("pseudo, cartes, shinys, avatar, titre")
      .order("cartes", { ascending: false })
      .order("shinys", { ascending: false })
      .limit(50);
    if (!error && Array.isArray(data)) {
      leaderboardRows = data;
      renderLeaderboard();
    }
  } catch (e) {
  } finally {
    leaderboardLoading = false;
  }
}

function renderLeaderboard() {
  const listEl = document.getElementById("leaderboardList");
  const me = computeCurrentPlayerStats();
  const myKey = state.activeAccount ? state.activeAccount.toLowerCase() : null;

  // Joueurs du classement en ligne
  const entries = leaderboardRows.map(row => ({
    name: String(row.pseudo || "").trim(),
    uniqueCount: clampInt(row.cartes, 0, 2050, 0),
    shinyCount: clampInt(row.shinys, 0, 1025, 0),
    avatar: typeof row.avatar === "string" && isValidCardKey(row.avatar) ? row.avatar : null,
    title: typeof row.titre === "string" && isKnownTitle(row.titre) ? row.titre : null,
    isYou: false
  })).filter(e => e.name);

  // Le joueur lui-même, avec ses chiffres à jour (même s'ils ne sont pas encore envoyés)
  const mine = myKey ? entries.find(e => e.name.toLowerCase() === myKey) : null;
  if (mine) {
    Object.assign(mine, {
      uniqueCount: Math.max(mine.uniqueCount, me.uniqueCount),
      shinyCount: Math.max(mine.shinyCount, me.shinyCount),
      avatar: state.profile.avatar,
      title: getDisplayTitle(),
      isYou: true
    });
  } else {
    entries.push({
      name: state.testProfile ? "Testeur (démo)" : (state.activeAccount || "Toi (invité)"),
      uniqueCount: me.uniqueCount,
      shinyCount: me.shinyCount,
      avatar: state.profile.avatar,
      title: state.activeAccount ? getDisplayTitle() : null,
      isYou: true
    });
  }

  entries.sort((a, b) => (b.uniqueCount - a.uniqueCount) || (b.shinyCount - a.shinyCount));
  const yourIndex = entries.findIndex(e => e.isYou);
  document.getElementById("leaderboardPlayerRankPill").textContent = `Ton rang : #${yourIndex + 1} / ${entries.length}`;

  listEl.innerHTML = "";
  entries.forEach((entry, idx) => {
    const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
    const row = document.createElement("div");
    row.className = "list-row" + (entry.isYou ? " is-you" : "");
    row.innerHTML = `
      <div class="lb-player">
        ${avatarHTML(entry.avatar, 38)}
        <div>
          <strong>${medal} ${escapeHTML(entry.name)}${entry.isYou && state.activeAccount ? " <span class=\"lb-you\">(toi)</span>" : ""}</strong>
          ${entry.title ? `<div class="lb-title">${escapeHTML(entry.title)}</div>` : ""}
          <div class="panel-desc"><strong class="lb-cards">${entry.uniqueCount}</strong> cartes différentes / 2050 • <strong>${entry.shinyCount}</strong> Shinys</div>
        </div>
      </div>
      <span class="pill ${idx === 0 ? "pill-gold" : "pill-cyan"}">${entry.uniqueCount} cartes</span>
    `;
    listEl.appendChild(row);
  });
}
