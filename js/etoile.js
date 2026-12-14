// ============================================================
// Stellaire TCG — Classement de rapidité « Étoile Filante »
// Meilleur temps de réaction de la semaine (lundi → dimanche).
// Le 1er de la semaine reçoit une récompense la semaine suivante.
// Table Supabase : classement_etoile (voir supabase/mise-a-jour-2.0.sql)
// ============================================================

const STAR_TABLE = "classement_etoile";
const STAR_MIN_VALID_MS = 200;          // en dessous : impossible pour un humain, ignoré (même limite côté serveur)
const STAR_WEEKLY_REWARD = { rewardCoins: 300, rewardShinyPack: 1 };

let starBoardRows = [];
let starBoardAvailable = null;           // false = serveur injoignable
let starPrevWinner = null;               // 1er de la semaine dernière
let leaderboardMode = "collection";

// Appelé par le mini-jeu quand une étoile est attrapée
function recordStarTime(ms) {
  ensureWeeklyReset(state);
  state.stats.starsCaught += 1;
  updateMissionProgress("w-3", 1);
  if (ms < STAR_MIN_VALID_MS) {
    saveState();
    return false;
  }
  if (!state.stats.bestStarMs || ms < state.stats.bestStarMs) state.stats.bestStarMs = ms;
  let isRecord = false;
  if (!state.starWeek.ms || ms < state.starWeek.ms) {
    state.starWeek.ms = ms;
    isRecord = true;
    submitStarTime(ms);
  }
  saveState();
  renderAll();
  return isRecord;
}

// Envoi du temps : uniquement avec un compte en ligne (le mot de passe est vérifié par Supabase)
async function submitStarTime(ms) {
  const cred = getActiveCloudCredentials();
  if (DEMO_MODE || !cred || state.testProfile) return;
  const r = await cloudCall("etoile_soumettre", { p_key: cred.key, p_hash: cred.hash, p_ms: ms, p_avatar: state.profile.avatar || null });
  if (r.ok && r.data === "ok") fetchStarBoard(true);
}

let starBoardFetchedAt = 0;
async function fetchStarBoard(force) {
  const client = getSupabaseClient();
  if (!client) return;
  if (!force && Date.now() - starBoardFetchedAt < 45000) { renderStarBoard(); return; } // encore frais
  starBoardFetchedAt = Date.now();
  try {
    const { data, error } = await client
      .from(STAR_TABLE)
      .select("pseudo_key, pseudo, meilleur_ms, avatar")
      .eq("semaine", getWeekKey())
      .order("meilleur_ms", { ascending: true })
      .limit(50);
    if (error) {
      starBoardAvailable = false;
    } else {
      starBoardAvailable = true;
      starBoardRows = Array.isArray(data) ? data : [];
      const prev = await client
        .from(STAR_TABLE)
        .select("pseudo_key, pseudo, meilleur_ms")
        .eq("semaine", getPreviousWeekKey())
        .order("meilleur_ms", { ascending: true })
        .limit(1);
      starPrevWinner = !prev.error && prev.data && prev.data[0] ? prev.data[0] : null;
    }
  } catch (e) {
    starBoardAvailable = false;
  }
  renderStarBoard();
  updateNavDots();
}

function starRewardAvailable() {
  if (!starPrevWinner || !state.activeAccount || state.testProfile) return false;
  return starPrevWinner.pseudo_key === state.activeAccount.toLowerCase()
    && state.starRewardsClaimed.indexOf(getPreviousWeekKey()) === -1;
}

function renderStarBoard() {
  const list = document.getElementById("starBoardList");
  if (!list) return;
  ensureWeeklyReset(state);
  document.getElementById("starWeekEnd").textContent = `Fin de la semaine dans ${getWeekEndText()}`;
  document.getElementById("starYourBest").textContent = state.starWeek.ms
    ? `Ton record cette semaine : ${state.starWeek.ms} ms`
    : "Pas encore de temps cette semaine";

  // Récompense du 1er de la semaine dernière
  const rewardBox = document.getElementById("starRewardBox");
  if (starRewardAvailable()) {
    rewardBox.style.display = "";
    rewardBox.innerHTML = `<div><strong>🏆 Tu étais 1er la semaine dernière (${Number(starPrevWinner.meilleur_ms) || 0} ms) !</strong><div class="panel-desc">Récompense : ${describeReward(STAR_WEEKLY_REWARD)}</div></div><button class="btn-primary" type="button">Récupérer</button>`;
    rewardBox.querySelector("button").addEventListener("click", () => {
      if (!starRewardAvailable()) return;
      state.starRewardsClaimed.push(getPreviousWeekKey());
      giveReward(STAR_WEEKLY_REWARD);
      saveState();
      renderAll();
      renderStarBoard();
      showToast("Récompense du champion de la semaine reçue !");
    });
  } else if (starPrevWinner) {
    rewardBox.style.display = "";
    rewardBox.innerHTML = `<div class="panel-desc">Champion de la semaine dernière : <strong>${escapeHTML(starPrevWinner.pseudo)}</strong> (${Number(starPrevWinner.meilleur_ms) || 0} ms)</div>`;
  } else {
    rewardBox.style.display = "none";
  }

  list.innerHTML = "";
  if (starBoardAvailable === false) {
    list.innerHTML = '<p class="panel-desc">Classement indisponible pour le moment (serveur injoignable). Ton record est quand même enregistré.</p>';
    return;
  }
  if (!state.activeAccount && !state.testProfile) {
    const hint = document.createElement("p");
    hint.className = "panel-desc";
    hint.textContent = "Connecte-toi à un compte pour apparaître dans ce classement.";
    list.appendChild(hint);
  }
  if (!starBoardRows.length) {
    const empty = document.createElement("p");
    empty.className = "panel-desc";
    empty.textContent = "Personne n'a encore attrapé d'étoile cette semaine : à toi de jouer dans les Mini-Jeux !";
    list.appendChild(empty);
    return;
  }
  const you = state.activeAccount ? state.activeAccount.toLowerCase() : null;
  starBoardRows.forEach((row, idx) => {
    const isYou = you && row.pseudo_key === you;
    const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
    const avatar = typeof row.avatar === "string" && isValidCardKey(row.avatar) ? row.avatar : null;
    const el = document.createElement("div");
    el.className = "list-row" + (isYou ? " is-you" : "");
    if (!isYou) { el.dataset.pseudo = String(row.pseudo || ""); if (avatar) el.dataset.avatar = avatar; }
    el.innerHTML = `
      <div class="lb-player">
        ${avatarHTML(avatar, 38)}
        <strong>${medal} ${escapeHTML(row.pseudo)}${isYou ? " <span style='color:var(--accent-cyan)'>(toi)</span>" : ""}</strong>
      </div>
      <span class="pill ${idx === 0 ? "pill-gold" : "pill-cyan"}">⚡ ${Number(row.meilleur_ms) || 0} ms</span>
    `;
    list.appendChild(el);
  });
}

function setLeaderboardMode(mode) {
  leaderboardMode = mode === "star" || mode === "dex" ? mode : "collection";
  document.getElementById("lbModeCollection").classList.toggle("active", leaderboardMode === "collection");
  document.getElementById("lbModeDex").classList.toggle("active", leaderboardMode === "dex");
  document.getElementById("lbModeStar").classList.toggle("active", leaderboardMode === "star");
  document.getElementById("collectionBoard").style.display = leaderboardMode === "collection" ? "" : "none";
  document.getElementById("dexBoard").style.display = leaderboardMode === "dex" ? "" : "none";
  document.getElementById("starBoard").style.display = leaderboardMode === "star" ? "" : "none";
  if (leaderboardMode === "dex") showDexBoard();
  if (leaderboardMode === "star") {
    renderStarBoard();
    fetchStarBoard();
  }
}

document.getElementById("lbModeCollection").addEventListener("click", () => setLeaderboardMode("collection"));
document.getElementById("lbModeStar").addEventListener("click", () => setLeaderboardMode("star"));
document.getElementById("lbModeDex").addEventListener("click", () => setLeaderboardMode("dex"));
