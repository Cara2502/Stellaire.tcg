// ============================================================
// Stellaire TCG — Classement de la semaine (mini-jeux)
// Chaque semaine (lundi → dimanche), le classement porte sur UN mini-jeu, à tour de rôle :
// Étoile filante (meilleur temps) → Pluie de météores (meilleur score) → Constellation (plus longue suite).
// Le 1er de la semaine reçoit une récompense la semaine suivante.
// Table Supabase : classement_semaine (voir supabase/mise-a-jour-3.3-classement-semaine.sql)
// ============================================================

const WEEK_TABLE = "classement_semaine";
const STAR_MIN_VALID_MS = 200;          // en dessous : impossible pour un humain, ignoré (même limite côté serveur)
const STAR_WEEKLY_REWARD = { rewardCoins: 300, rewardShinyPack: 1 };
// Ordre des jeux ; le lundi 14 décembre 2026 ouvre une semaine Étoile filante (même calcul côté serveur)
const WEEKLY_GAMES = ["star", "rain", "seq"];
const WEEKLY_REF_MONDAY = Date.UTC(2026, 11, 14);

let starBoardRows = [];
let starBoardAvailable = null;           // false = serveur injoignable
let starPrevWinner = null;               // 1er de la semaine dernière
let leaderboardMode = "collection";

function getWeeklyGame(date = new Date()) {
  const d = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const monday = d - ((new Date(d).getUTCDay() || 7) - 1) * 86400000;
  const n = Math.round((monday - WEEKLY_REF_MONDAY) / (7 * 86400000));
  return WEEKLY_GAMES[((n % 3) + 3) % 3];
}

function getWeeklyGameAt(weeksFromNow) {
  const d = new Date();
  d.setDate(d.getDate() + 7 * weeksFromNow);
  return getWeeklyGame(d);
}

// Le score d'un jeu, tel qu'on l'affiche (« 231 ms », « 182 pts », « 14 astres »)
function weeklyScoreText(game, score) {
  const n = Number(score) || 0;
  if (game === "star") return `${n} ms`;
  if (game === "rain") return `${n} pt${n > 1 ? "s" : ""}`;
  return `${n} astre${n > 1 ? "s" : ""}`;
}

// Mon meilleur score de la semaine dans le jeu de la semaine (0 = rien encore)
function myWeeklyScore() {
  ensureWeeklyReset(state);
  return getWeeklyGame() === "star" ? state.starWeek.ms : state.mgWeek.score;
}

// Appelé par le mini-jeu quand une étoile est attrapée. Renvoie true si c'est un record de la semaine.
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
    if (getWeeklyGame() === "star") submitWeeklyScore("star", ms);
  }
  saveState();
  renderAll();
  return isRecord && getWeeklyGame() === "star";
}

// Pluie de météores et Constellation : seulement pendant leur semaine
function recordWeeklyScore(game, score) {
  ensureWeeklyReset(state);
  if (game !== getWeeklyGame() || !(score > 0)) return false;
  if (score <= state.mgWeek.score) return false;
  state.mgWeek.score = score;
  submitWeeklyScore(game, score);
  saveState();
  return true;
}

// Envoi du score : uniquement avec un compte en ligne (le mot de passe est vérifié par Supabase)
async function submitWeeklyScore(game, score) {
  const cred = getActiveCloudCredentials();
  if (DEMO_MODE || !cred || state.testProfile) return;
  const r = await cloudCall("semaine_soumettre", { p_key: cred.key, p_hash: cred.hash, p_jeu: game, p_score: score, p_avatar: state.profile.avatar || null });
  if (r.ok && r.data === "ok") fetchStarBoard(true);
}

let starBoardFetchedAt = 0;
async function fetchStarBoard(force) {
  const client = getSupabaseClient();
  if (!client) return;
  if (!force && Date.now() - starBoardFetchedAt < 45000) { renderStarBoard(); return; } // encore frais
  starBoardFetchedAt = Date.now();
  try {
    // Étoile filante : le plus petit temps gagne ; les autres jeux : le plus grand score
    const game = getWeeklyGame();
    const { data, error } = await client
      .from(WEEK_TABLE)
      .select("pseudo_key, pseudo, score, avatar")
      .eq("semaine", getWeekKey())
      .order("score", { ascending: game === "star" })
      .limit(50);
    if (error) {
      starBoardAvailable = false;
    } else {
      starBoardAvailable = true;
      starBoardRows = Array.isArray(data) ? data : [];
      const prevGame = getWeeklyGameAt(-1);
      const prev = await client
        .from(WEEK_TABLE)
        .select("pseudo_key, pseudo, score, jeu")
        .eq("semaine", getPreviousWeekKey())
        .order("score", { ascending: prevGame === "star" })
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
  const game = getWeeklyGame();
  const info = mgGame(game);
  const next = mgGame(getWeeklyGameAt(1));
  const mine = myWeeklyScore();
  document.getElementById("weekGameBall").innerHTML = `<img src="${MG_SCENES[game]}" alt="" />`;
  document.getElementById("weekGameBall").style.setProperty("--c", info.color);
  document.getElementById("weekGameName").textContent = info.name;
  document.getElementById("starWeekEnd").textContent = `Fin dans ${getWeekEndText()}`;
  document.getElementById("starYourBest").textContent = mine ? `Ton record : ${weeklyScoreText(game, mine)}` : "Pas encore de score";
  document.getElementById("weekGameNext").textContent = `Semaine prochaine : ${next.name}`;

  // Récompense du 1er de la semaine dernière
  const rewardBox = document.getElementById("starRewardBox");
  const prevText = starPrevWinner ? weeklyScoreText(starPrevWinner.jeu, starPrevWinner.score) : "";
  if (starRewardAvailable()) {
    rewardBox.style.display = "";
    rewardBox.innerHTML = `<div><strong>🏆 Tu étais 1er la semaine dernière (${escapeHTML(prevText)}) !</strong><div class="panel-desc">Récompense : ${describeReward(STAR_WEEKLY_REWARD)}</div></div><button class="btn-primary" type="button">Récupérer</button>`;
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
    rewardBox.innerHTML = `<div class="panel-desc">Champion de la semaine dernière : <strong>${escapeHTML(starPrevWinner.pseudo)}</strong> (${escapeHTML(prevText)})</div>`;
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
    empty.textContent = `Personne n'a encore joué cette semaine : lance ${info.name} dans les Mini-jeux !`;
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
      <span class="pill ${idx === 0 ? "pill-gold" : "pill-cyan"}">${escapeHTML(weeklyScoreText(game, row.score))}</span>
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
