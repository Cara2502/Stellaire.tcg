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
    if (!entry.isYou) { row.dataset.pseudo = entry.name; if (entry.avatar) row.dataset.avatar = entry.avatar; }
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

// ============================================================
// Classement par Pokédex (tout, ou une région) — fonction Supabase
// classement_pokedex (mise à jour 2.9). Chaque région est gardée
// 2 minutes en mémoire : on ne relit pas Supabase à chaque clic.
// ============================================================
let dexRegion = 0; // 0 = tout le Pokédex, sinon n° de génération
const dexBoardCache = {};

function dexRange(gen) {
  if (!gen) return { start: 1, end: TOTAL_DEX, name: "Tout" };
  const g = GEN_RANGES[gen - 1];
  return { start: g.start, end: g.end, name: (REGIONS[gen - 1] || {}).name || g.label };
}

function countOwnedDex(start, end) {
  let n = 0;
  for (let id = start; id <= end; id++) {
    if (state.collection[`${id}_N`] > 0 || state.collection[`${id}_S`] > 0) n += 1;
  }
  return n;
}

function renderDexRegionChips() {
  const box = document.getElementById("dexRegionChips");
  if (box.childElementCount) {
    box.querySelectorAll("button").forEach(b => b.classList.toggle("active", Number(b.dataset.gen) === dexRegion));
    return;
  }
  const gens = [0].concat(GEN_RANGES.map(g => g.gen));
  box.innerHTML = gens.map(gen => `<button type="button" class="chip-btn${gen === dexRegion ? " active" : ""}" data-gen="${gen}">${escapeHTML(dexRange(gen).name)}</button>`).join("");
  box.addEventListener("click", e => {
    const b = e.target.closest("button[data-gen]");
    if (!b) return;
    dexRegion = Number(b.dataset.gen) || 0;
    showDexBoard();
  });
}

function showDexBoard() {
  renderDexRegionChips();
  renderDexBoard();
  fetchDexBoard(dexRegion);
}

async function fetchDexBoard(gen) {
  const cached = dexBoardCache[gen];
  if (cached && (cached.loading || Date.now() - cached.at < 120000)) return;
  const client = getSupabaseClient();
  if (!client) return;
  const r = dexRange(gen);
  dexBoardCache[gen] = { rows: cached ? cached.rows : null, at: Date.now(), loading: true };
  try {
    const { data, error } = await client.rpc("classement_pokedex", { p_debut: r.start, p_fin: r.end });
    dexBoardCache[gen] = { rows: !error && Array.isArray(data) ? data : (cached ? cached.rows : []), at: Date.now(), loading: false };
  } catch (e) {
    dexBoardCache[gen] = { rows: cached ? cached.rows : [], at: 0, loading: false };
  }
  if (gen === dexRegion && leaderboardMode === "dex") renderDexBoard();
}

function renderDexBoard() {
  const list = document.getElementById("dexBoardList");
  const r = dexRange(dexRegion);
  const total = r.end - r.start + 1;
  const cached = dexBoardCache[dexRegion];
  document.getElementById("dexBoardHint").textContent = dexRegion ? `${r.name} : Pokémon différents / ${total}` : `Pokémon différents / ${total}`;
  if (!cached || !cached.rows) {
    list.innerHTML = '<p class="panel-desc">Chargement du classement…</p>';
    return;
  }
  const myKey = state.activeAccount ? state.activeAccount.toLowerCase() : null;
  const mine = countOwnedDex(r.start, r.end);
  const entries = cached.rows.map(row => ({
    name: String(row.pseudo || "").trim(),
    n: clampInt(row.n, 0, total, 0),
    avatar: typeof row.avatar === "string" && isValidCardKey(row.avatar) ? row.avatar : null,
    title: typeof row.titre === "string" && isKnownTitle(row.titre) ? row.titre : null,
    isYou: false
  })).filter(e => e.name);
  const me = myKey ? entries.find(e => e.name.toLowerCase() === myKey) : null;
  if (me) Object.assign(me, { n: Math.max(me.n, mine), avatar: state.profile.avatar, isYou: true });
  else entries.push({ name: state.testProfile ? "Testeur (démo)" : (state.activeAccount || "Toi (invité)"), n: mine, avatar: state.profile.avatar, title: null, isYou: true });
  entries.sort((a, b) => b.n - a.n);
  const you = entries.findIndex(e => e.isYou);
  document.getElementById("dexRankPill").textContent = `Ton rang : #${you + 1} / ${entries.length}`;
  list.innerHTML = entries.map((e, idx) => {
    const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
    const pct = Math.round((e.n / total) * 100);
    return `<div class="list-row${e.isYou ? " is-you" : ""}"${e.isYou ? "" : ` data-pseudo="${escapeHTML(e.name)}"${e.avatar ? ` data-avatar="${e.avatar}"` : ""}`}>
      <div class="lb-player">
        ${avatarHTML(e.avatar, 38)}
        <div>
          <strong>${medal} ${escapeHTML(e.name)}${e.isYou && state.activeAccount ? ' <span class="lb-you">(toi)</span>' : ""}</strong>
          ${e.title ? `<div class="lb-title">${escapeHTML(e.title)}</div>` : ""}
          <div class="panel-desc"><strong class="lb-cards">${e.n}</strong> / ${total} Pokémon • ${pct} %</div>
          <span class="dex-bar"><i style="width:${pct}%"></i></span>
        </div>
      </div>
      <span class="pill ${idx === 0 ? "pill-gold" : "pill-cyan"}">${e.n} / ${total}</span>
    </div>`;
  }).join("");
}


// ============================================================
// Podium : les 3 premiers de chaque classement (Collection, Pokédex, Étoile)
// sont montés sur un podium au-dessus de la liste. Construit à partir des lignes
// déjà affichées, chaque fois qu'une liste est redessinée.
// ============================================================
function lbBuildPodium(list) {
  if (!list || list.querySelector(":scope > .lb-podium")) return;
  const rows = Array.from(list.querySelectorAll(":scope > .list-row"));
  if (rows.length < 3) return;
  const top = rows.slice(0, 3).map((r, i) => {
    const strong = r.querySelector(".lb-player strong");
    const name = (strong ? strong.textContent : "").replace(/^\s*(🥇|🥈|🥉)\s*/u, "").replace(/\s*\(toi\)\s*$/, "").trim();
    const pill = r.querySelector(".pill");
    const val = pill ? pill.textContent.replace(/^\s*⚡\s*/u, "").trim() : "";
    const you = r.classList.contains("is-you");
    return { r, i, name, val, you, avatar: you ? state.profile.avatar : (r.dataset.avatar || null) };
  });
  const pod = document.createElement("div");
  pod.className = "lb-podium";
  pod.innerHTML = [top[1], top[0], top[2]].map(t => `
    <div class="lb-pod p${t.i + 1}${t.you ? " is-you" : ""}"${t.you ? "" : ` data-pseudo="${escapeHTML(t.r.dataset.pseudo || t.name)}"${t.avatar ? ` data-avatar="${t.avatar}"` : ""}`}>
      ${t.i === 0 ? '<span class="lb-crown" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg></span>' : ""}
      <span class="lb-pod-av">${avatarHTML(t.avatar, t.i === 0 ? 72 : 58)}</span>
      <strong class="lb-pod-name">${escapeHTML(t.name)}</strong>
      <span class="lb-pod-val">${escapeHTML(t.val)}</span>
      <span class="lb-pod-step"><b>${t.i + 1}</b></span>
    </div>`).join("");
  top.forEach(t => t.r.classList.add("in-podium"));
  list.prepend(pod);
}

["leaderboardList", "dexBoardList", "starBoardList"].forEach(id => {
  const list = document.getElementById(id);
  if (!list) return;
  new MutationObserver(() => lbBuildPodium(list)).observe(list, { childList: true });
  lbBuildPodium(list);
});
