// ============================================================
// Stellaire TCG — Mini-jeux
// Page d'accueil des mini-jeux (tuiles) + scène plein écran où l'on joue.
//
//  - Étoile Filante     : réflexes
//  - Pluie de Météores  : 45 s d'arcade en 3 niveaux, étoiles / comètes / météores, combos
//  - Constellation      : mémoire, la suite s'allonge sans limite (6, puis 8, puis 10 astres)
// Chaque semaine, l'un des trois premiers compte pour le classement (js/etoile.js).
//  - Silhouette Mystère : « Quel est ce Pokémon ? », 6 questions
//  - Coffre Astral      : 1 coffre par jour
//
// Gains : une médaille par partie (Bronze / Argent / Or, voir MG_* dans js/config.js).
// La 1re médaille d'Or du jour dans un jeu rapporte aussi un booster et une carte qui manque.
// Un essai est compté dès le lancement (impossible de relancer en boucle).
// ============================================================

const MG_GAMES = [
  { id: "star", name: "Étoile Filante", tagline: "Réflexes • une étoile, un temps", icon: "img/icones/etoile-filante.png", emoji: "🌠", tries: "starTriesUsed", color: "#ffd166" },
  { id: "rain", name: "Pluie de Météores", tagline: "45 secondes d'arcade • 3 niveaux", icon: "img/icones/pluie.png", emoji: "☄️", tries: "rainTriesUsed", color: "#4fd8ff" },
  { id: "seq", name: "Constellation", tagline: "Mémoire • sans limite", icon: "img/icones/sequence.png", emoji: "✨", tries: "seqTriesUsed", color: "#8f7cff" },
  { id: "quiz", name: "Silhouette Mystère", tagline: "Quel est ce Pokémon ?", icon: null, emoji: "❔", tries: "quizTriesUsed", color: "#ff5fa8" },
  { id: "chest", name: "Coffre Astral", tagline: "1 coffre par jour", icon: "img/icones/coffre.png", emoji: "🧰", tries: null, color: "#36e0a0" }
];

// Décor de chaque jeu, vu dans une boule de cristal (onglet Mini-jeux et écran de lancement)
const MG_SCENES = { star: "img/minijeux/star.webp", rain: "img/minijeux/rain.webp", seq: "img/minijeux/seq.webp", quiz: "img/minijeux/quiz.webp", chest: "img/minijeux/chest.webp" };

const MG_MEDAL_NAMES = ["Aucune médaille", "Bronze", "Argent", "Or"];

function mgGame(id) {
  return MG_GAMES.find(g => g.id === id);
}

function mgTriesLeft(game) {
  if (!game.tries) return state.chestOpenedIndex >= 0 ? 0 : 1;
  return Math.max(0, MAX_STAR_TRIES_PER_DAY - (Number(state[game.tries]) || 0));
}

function mgRand(min, max) {
  return min + Math.random() * (max - min);
}

function mgShuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ---------- Son et vibrations ----------
let mgSoundOn = true;
try { mgSoundOn = localStorage.getItem("stellaire_mg_sound") !== "off"; } catch (e) { /* stockage bloqué */ }
let mgAudio = null;

function mgTone(freq, duration = 0.18, type = "sine", volume = 0.12, delay = 0) {
  if (!mgSoundOn) return;
  try {
    if (!mgAudio) mgAudio = new (window.AudioContext || window.webkitAudioContext)();
    if (mgAudio.state === "suspended") mgAudio.resume();
    const t = mgAudio.currentTime + delay;
    const osc = mgAudio.createOscillator();
    const gain = mgAudio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(mgAudio.destination);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  } catch (e) { /* pas de son sur cet appareil */ }
}

function mgChime(notes, step = 0.09, type = "triangle", volume = 0.1) {
  notes.forEach((f, i) => mgTone(f, 0.25, type, volume, i * step));
}

function mgBuzz(ms = 25) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* rien */ }
}

function updateSoundButton() {
  const btn = document.getElementById("mgSoundBtn");
  if (!btn) return;
  btn.innerHTML = mgSoundOn
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>';
  btn.setAttribute("aria-label", mgSoundOn ? "Couper le son" : "Activer le son");
  btn.classList.toggle("off", !mgSoundOn);
}

function toggleMgSound() {
  mgSoundOn = !mgSoundOn;
  try { localStorage.setItem("stellaire_mg_sound", mgSoundOn ? "on" : "off"); } catch (e) { /* rien */ }
  updateSoundButton();
  if (mgSoundOn) mgTone(880, 0.12);
}

// ============================================================
// Page d'accueil des mini-jeux
// ============================================================
function mgMedalHTML(level, size = "") {
  if (!level) return `<span class="mg-medal m0 ${size}" aria-label="Aucune médaille"></span>`;
  return `<span class="mg-medal m${level} ${size}" aria-label="Médaille ${MG_MEDAL_NAMES[level]}">★</span>`;
}

function mgBestText(game) {
  if (game.id === "star") return state.stats.bestStarMs ? `Record : ${state.stats.bestStarMs} ms` : "Pas encore de record";
  if (game.id === "rain") return state.mgBest.rain ? `Record : ${state.mgBest.rain} pts` : "Pas encore de record";
  if (game.id === "seq") return state.mgBest.seq ? `Record : ${state.mgBest.seq} astres` : "Pas encore de record";
  if (game.id === "quiz") return state.mgBest.quiz ? `Record : ${state.mgBest.quiz} / 6` : "Pas encore de record";
  if (state.chestOpenedIndex >= 0 && state.chestRewards) return `Aujourd'hui : ${state.chestRewards[state.chestOpenedIndex].label}`;
  return "Un trésor t'attend…";
}

function mgTimeToMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const ms = next - now;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

function renderMinigames() {
  ensureDailyMinigameReset(state);
  const grid = document.getElementById("mgGrid");
  const chestSlot = document.getElementById("mjChest");
  if (!grid || !chestSlot) return;

  // Les 4 jeux : une boule de cristal, le nom, une seule info (les essais qui restent)
  grid.innerHTML = MG_GAMES.filter(g => g.tries).map(game => {
    const left = mgTriesLeft(game);
    const info = left > 0 ? `${left} essai${left > 1 ? "s" : ""}` : "Demain";
    const weekly = game.id === getWeeklyGame();
    return `
      <button class="mj-orb${left <= 0 ? " spent" : ""}${weekly ? " weekly" : ""}" type="button" data-game="${game.id}" style="--c:${game.color}"
        aria-label="${escapeHTML(game.name)} : ${info}${weekly ? ", jeu du classement de la semaine" : ""}">
        ${weekly ? '<span class="mj-week" aria-hidden="true">🏆 Classement</span>' : ""}
        <span class="mj-ball"><img src="${MG_SCENES[game.id]}" alt="" decoding="async" /></span>
        <b class="mj-name">${escapeHTML(game.name)}</b>
        <span class="mj-info">${info}</span>
      </button>`;
  }).join("");

  // Le coffre du jour
  const chest = mgGame("chest");
  const open = mgTriesLeft(chest) > 0;
  chestSlot.innerHTML = `
    <button class="mj-chest${open ? "" : " spent"}" type="button" data-game="chest">
      <span class="mj-chest-ball"><img src="${MG_SCENES.chest}" alt="" decoding="async" /></span>
      <b>${escapeHTML(chest.name)}</b>
      <span class="mj-chest-btn">${open ? "Ouvrir" : `Dans ${mgTimeToMidnight()}`}</span>
    </button>`;

  updateSoundButton();
  mjFit();
}

// Les boules prennent toute la place libre, sans faire défiler l'écran
function mjFit() {
  const root = document.getElementById("mjRoot");
  const grid = document.getElementById("mgGrid");
  if (!root || !grid || !root.offsetParent) return;
  if (typeof jFit === "function") jFit(root);
  const w = grid.clientWidth, h = grid.clientHeight;
  // Hauteur du nom et de l'info sous une boule (plus petite sur les écrans courts)
  const orb = grid.querySelector(".mj-orb"), ball = orb && orb.querySelector(".mj-ball");
  const label = orb && ball ? orb.offsetHeight - ball.offsetHeight : 50;
  const gs = getComputedStyle(grid);
  const gap = parseFloat(gs.rowGap) || 14;
  // 2 × 2 sur téléphone, 4 sur une ligne sur ordinateur (css/bureau.css)
  const cols = Math.max(1, gs.gridTemplateColumns.split(" ").length);
  const rows = Math.ceil(4 / cols);
  const cap = cols >= 4 ? 250 : 200;
  const d = Math.floor(Math.min((w - gap * (cols - 1)) / cols - 8, (h - gap * (rows - 1)) / rows - label, cap));
  root.style.setProperty("--orb", `${Math.max(56, d)}px`);
}

window.addEventListener("resize", () => { if (isTabActive("minigames")) mjFit(); });

(function bindMinigameHub() {
  const root = document.getElementById("mjRoot");
  if (root) {
    root.addEventListener("click", e => {
      const tile = e.target.closest("[data-game]");
      if (tile) openMinigame(tile.dataset.game);
    });
  }
  const soundBtn = document.getElementById("mgSoundBtn");
  if (soundBtn) soundBtn.addEventListener("click", toggleMgSound);
})();

// ============================================================
// Scène plein écran
// ============================================================
let mgStageEl = null;
let mgCurrent = null;       // { game, api } pendant une partie
let mgSkyRaf = 0;

function buildStage() {
  if (mgStageEl) return mgStageEl;
  const el = document.createElement("div");
  el.className = "mg-stage";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.innerHTML = `
    <canvas class="mg-sky" aria-hidden="true"></canvas>
    <div class="mg-stage-inner">
      <header class="mg-stage-top">
        <button class="mg-close" type="button" aria-label="Quitter">✕</button>
        <div class="mg-stage-title"></div>
        <div class="mg-hud"></div>
      </header>
      <div class="mg-stage-body"></div>
    </div>`;
  document.body.appendChild(el);
  el.querySelector(".mg-close").addEventListener("click", requestCloseStage);
  mgStageEl = el;
  return el;
}

// Ciel étoilé animé derrière chaque jeu
function startSky() {
  stopSky(); // jamais deux boucles ni deux écouteurs à la fois
  const canvas = mgStageEl.querySelector(".mg-sky");
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let w = 0, h = 0, stars = [];
  const resize = () => {
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round((w * h) / 2600);
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: Math.random() < 0.1 ? mgRand(1.2, 1.9) : mgRand(0.4, 1.1),
      tw: mgRand(0.6, 2.2), ph: Math.random() * 6.3, sp: mgRand(0.004, 0.018)
    }));
  };
  resize();
  canvas._resize = resize;
  window.addEventListener("resize", resize);
  const loop = t => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    for (const s of stars) {
      s.y += s.sp;
      if (s.y > h) s.y = 0;
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(s.ph + t / 1000 * s.tw));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    mgSkyRaf = requestAnimationFrame(loop);
  };
  mgSkyRaf = requestAnimationFrame(loop);
}

function stopSky() {
  cancelAnimationFrame(mgSkyRaf);
  mgSkyRaf = 0;
  if (mgStageEl) {
    const canvas = mgStageEl.querySelector(".mg-sky");
    if (canvas._resize) window.removeEventListener("resize", canvas._resize);
    canvas._resize = null;
  }
}

function setStageHUD(html) {
  if (mgStageEl) mgStageEl.querySelector(".mg-hud").innerHTML = html;
}

function stageBody() {
  return mgStageEl.querySelector(".mg-stage-body");
}

function openMinigame(gameId) {
  ensureDailyMinigameReset(state);
  const game = mgGame(gameId);
  if (!game) return;
  if (game.tries && mgTriesLeft(game) <= 0) {
    showToast("Plus d'essais aujourd'hui : reviens demain !");
    return;
  }
  buildStage();
  mgStageEl.style.setProperty("--mg-color", game.color);
  mgStageEl.dataset.game = game.id;
  mgStageEl.querySelector(".mg-stage-title").innerHTML =
    `<span class="mg-stage-name">${escapeHTML(game.name)}</span><span class="mg-stage-tag">${escapeHTML(game.id === getWeeklyGame() ? "🏆 Jeu du classement de la semaine" : game.tagline)}</span>`;
  setStageHUD("");
  document.body.classList.add("no-scroll");
  mgStageEl.classList.add("open");
  startSky();
  if (game.id === "chest") startChest();
  else showIntro(game);
}

// Pluie de Météores : 3 niveaux de 15 secondes : tout tombe plus vite et plus souvent à chaque niveau.
// fall : temps de chute d'une étoile (ms) · comet : idem pour une comète · every : une chute toutes les … ms
const RAIN_LEVELS = [
  { fall: 2400, comet: 1100, every: 600, meteor: 0.2 },
  { fall: 1800, comet: 900, every: 470, meteor: 0.27 },
  { fall: 1350, comet: 750, every: 360, meteor: 0.33 }
];
const RAIN_LEVEL_MS = 15000;
const RAIN_POINTS = { star: 2, comet: 5 };
const RAIN_MISS_PENALTY = 1;        // toucher le ciel vide : −1 point et le combo repart à zéro

// Écran d'accueil d'un jeu : règles + bouton « Jouer »
const MG_RULES = {
  star: [
    "Une étoile apparaît au hasard : touche-la le plus vite possible.",
    "Ne touche pas le ciel avant qu'elle n'apparaisse : faux départ !",
    `Or en moins de ${MG_STAR_MS[2]} ms, Argent en moins de ${MG_STAR_MS[1]} ms, Bronze en moins de ${MG_STAR_MS[0]} ms.`
  ],
  rain: [
    `Touche les étoiles dorées (+${RAIN_POINTS.star}) et les comètes bleues (+${RAIN_POINTS.comet}).`,
    "3 niveaux de 15 secondes : ça tombe de plus en plus vite.",
    `Évite les météores rouges (3 touchés et c'est fini) et ne tape pas dans le vide (−${RAIN_MISS_PENALTY}).`,
    "Enchaîne sans rater pour multiplier tes points (jusqu'à ×3).",
    `Or à ${MG_RAIN_SCORE[2]} pts, Argent à ${MG_RAIN_SCORE[1]}, Bronze à ${MG_RAIN_SCORE[0]}.`
  ],
  seq: [
    "Regarde les astres s'allumer, puis touche-les dans le même ordre.",
    "À chaque manche réussie, la suite s'allonge d'un astre, sans limite.",
    "Niveau 2 à 6 astres de suite (8 sur le plateau), niveau 3 à 9 (10 sur le plateau).",
    `Or à ${MG_SEQ_LENGTH[2]} astres, Argent à ${MG_SEQ_LENGTH[1]}, Bronze à ${MG_SEQ_LENGTH[0]}.`
  ],
  quiz: [
    "6 silhouettes de Pokémon : trouve le bon nom parmi 4.",
    "Tu as 8 secondes par silhouette.",
    `Or à ${MG_QUIZ_RIGHT[2]} bonnes réponses, Argent à ${MG_QUIZ_RIGHT[1]}, Bronze à ${MG_QUIZ_RIGHT[0]}.`
  ]
};

function showIntro(game) {
  const left = mgTriesLeft(game);
  const body = stageBody();
  body.innerHTML = `
    <div class="mg-intro">
      <span class="mj-ball mg-intro-ball" style="--c:${game.color}"><img src="${MG_SCENES[game.id]}" alt="" /></span>
      <h2 class="mg-intro-name">${escapeHTML(game.name)}</h2>
      <p class="mg-intro-best">${escapeHTML(mgBestText(game))}</p>
      <ul class="mg-intro-rules">${MG_RULES[game.id].map(r => `<li>${escapeHTML(r)}</li>`).join("")}<li>Bronze +${MG_MEDAL_COINS[1]}, Argent +${MG_MEDAL_COINS[2]}, Or +${MG_MEDAL_COINS[3]} pièces.</li></ul>
      <div class="mg-intro-medal">Médaille du jour : ${mgMedalHTML(state.mgMedals[game.id], "sm")} <span>${MG_MEDAL_NAMES[state.mgMedals[game.id]]}</span>${state.mgMedals[game.id] >= 3 ? "" : ` <em>Or = +${MG_GOLD_BONUS_BOOSTERS} booster et 1 carte qui te manque</em>`}</div>
      <button class="btn-primary btn-block mg-play" type="button">Jouer (${left} essai${left > 1 ? "s" : ""})</button>
      <p class="mg-intro-note">L'essai est compté dès que tu lances la partie.</p>
    </div>`;
  body.querySelector(".mg-play").addEventListener("click", () => launchGame(game));
}

function launchGame(game) {
  ensureDailyMinigameReset(state);
  if (mgTriesLeft(game) <= 0) {
    showToast("Plus d'essais aujourd'hui : reviens demain !");
    closeStage();
    return;
  }
  state[game.tries] = (Number(state[game.tries]) || 0) + 1;
  saveState();
  renderMinigames();
  mgTone(660, 0.1, "triangle");
  const body = stageBody();
  body.innerHTML = "";
  const starters = { star: startStarGame, rain: startRainGame, seq: startSeqGame, quiz: startQuizGame };
  mgCurrent = { game, api: null, finished: false };
  mgCurrent.api = starters[game.id](body, result => finishGame(game, result));
}

async function requestCloseStage() {
  if (mgCurrent && !mgCurrent.finished && mgCurrent.api) {
    // Le jeu s'arrête pendant la question, pour ne rien perdre en hésitant
    const api = mgCurrent.api;
    if (api.pause) api.pause();
    const ok = await askConfirm("Quitter la partie ? L'essai est déjà compté, tu garderas ton score actuel.", { confirmLabel: "Quitter" });
    if (!ok) { if (api.resume && mgCurrent && mgCurrent.api === api) api.resume(); return; }
    if (mgCurrent && !mgCurrent.finished && mgCurrent.api) mgCurrent.api.quit();
    return;
  }
  closeStage();
}

function closeStage() {
  if (!mgStageEl) return;
  if (mgCurrent && mgCurrent.api && mgCurrent.api.cleanup) mgCurrent.api.cleanup();
  if (chestCleanup) chestCleanup();
  mgCurrent = null;
  mgStageEl.classList.remove("open");
  document.body.classList.remove("no-scroll");
  stopSky();
  stageBody().innerHTML = "";
  renderAll();
}

// ---------- Fin de partie : médaille, gains, records ----------
function medalFor(gameId, score) {
  if (gameId === "star") {
    if (!score) return 0;
    if (score <= MG_STAR_MS[2]) return 3;
    if (score <= MG_STAR_MS[1]) return 2;
    if (score <= MG_STAR_MS[0]) return 1;
    return 0;
  }
  const tiers = gameId === "rain" ? MG_RAIN_SCORE : gameId === "seq" ? MG_SEQ_LENGTH : MG_QUIZ_RIGHT;
  if (score >= tiers[2]) return 3;
  if (score >= tiers[1]) return 2;
  if (score >= tiers[0]) return 1;
  return 0;
}

// La 1re médaille d'Or du jour dans un jeu offre aussi une carte qui manque au classeur
// (le plus souvent Commune ou Peu commune, parfois Rare, rarement Ultra Rare).
const MG_GIFT_RARITY_ODDS = [["Commune", 0.5], ["Peu commune", 0.3], ["Rare", 0.15], ["Ultra Rare", 0.05]];

function pickMissingCardForMinigame() {
  const missing = DEX.filter(d => !(state.collection[`${d.id}_N`] > 0));
  if (!missing.length) return null;
  let roll = Math.random();
  let wanted = MG_GIFT_RARITY_ODDS[0][0];
  for (const [rarity, p] of MG_GIFT_RARITY_ODDS) {
    if (roll < p) { wanted = rarity; break; }
    roll -= p;
  }
  // Si cette rareté est déjà complète, on descend (puis on monte) jusqu'à trouver une carte manquante
  const order = MG_GIFT_RARITY_ODDS.map(r => r[0]);
  const start = order.indexOf(wanted);
  const tries = [...order.slice(0, start + 1).reverse(), ...order.slice(start + 1)];
  for (const rarity of tries) {
    const pool = missing.filter(d => d.normalRarity === rarity);
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
  }
  return missing[Math.floor(Math.random() * missing.length)];
}

// result = { score, label, detail, starMs? }
function finishGame(game, result) {
  if (!mgCurrent || mgCurrent.finished) return;
  mgCurrent.finished = true;
  if (mgCurrent.api && mgCurrent.api.cleanup) mgCurrent.api.cleanup();
  ensureDailyMinigameReset(state);

  const medal = medalFor(game.id, result.score);
  const coins = MG_MEDAL_COINS[medal] || 0;
  const firstGold = medal >= 3 && state.mgMedals[game.id] < 3;
  const boosters = firstGold ? MG_GOLD_BONUS_BOOSTERS : 0;
  state.mgMedals[game.id] = Math.max(state.mgMedals[game.id], medal);
  state.coins += coins;
  state.boosters += boosters;
  state.mgCoinsToday += coins;
  state.mgBoostersToday += boosters;
  let giftCard = null;
  if (firstGold) {
    const dex = pickMissingCardForMinigame();
    if (dex) {
      addCardToCollection(dex.id, false);
      giftCard = { dex, shiny: false, rarity: dex.normalRarity, key: `${dex.id}_N` };
    }
  }

  // Records : de tous les temps, et de la semaine si c'est le jeu du classement (js/etoile.js)
  let record = false;
  let recordText = "";
  const weekly = game.id === getWeeklyGame();
  let weekRecord = false;
  if (game.id === "star") {
    if (result.score) {
      const prevBest = state.stats.bestStarMs;
      weekRecord = recordStarTime(result.score);
      record = weekRecord || !prevBest || result.score < prevBest;
      if (!weekly) recordText = record ? "Nouveau record !" : `Record : ${state.stats.bestStarMs} ms`;
    }
  } else {
    if (result.score > (state.mgBest[game.id] || 0)) {
      state.mgBest[game.id] = result.score;
      record = true;
    }
    if (weekly) weekRecord = recordWeeklyScore(game.id, result.score);
    else recordText = record ? "Nouveau record !" : `Record : ${state.mgBest[game.id]}`;
  }
  if (weekly && !recordText) {
    const mine = myWeeklyScore();
    recordText = weekRecord ? "Nouveau record de la semaine !" : (mine ? `Record de la semaine : ${weeklyScoreText(game.id, mine)}` : "");
    record = record || weekRecord;
  }

  recordMinigamePlayed();
  saveState();
  renderAll();
  showResult(game, result, { medal, coins, boosters, record, recordText, giftCard });
}

function showResult(game, result, gains) {
  const left = mgTriesLeft(game);
  const tiers = game.id === "star" ? MG_STAR_MS : game.id === "rain" ? MG_RAIN_SCORE : game.id === "seq" ? MG_SEQ_LENGTH : MG_QUIZ_RIGHT;
  const unit = game.id === "star" ? " ms" : game.id === "rain" ? " pts" : game.id === "seq" ? "" : " / 6";
  const body = stageBody();
  setStageHUD("");
  body.innerHTML = `
    <div class="mg-result m${gains.medal}">
      <div class="mg-result-rays" aria-hidden="true"></div>
      <div class="mg-result-medal">${mgMedalHTML(gains.medal, "xl")}</div>
      <div class="mg-result-medal-name">${gains.medal ? `Médaille ${MG_MEDAL_NAMES[gains.medal]}` : escapeHTML(result.fail || "Pas de médaille cette fois")}</div>
      <div class="mg-result-score">${escapeHTML(result.label)}</div>
      ${result.detail ? `<div class="mg-result-detail">${escapeHTML(result.detail)}</div>` : ""}
      <div class="mg-tiers">
        ${[1, 2, 3].map(i => `<span class="mg-tier ${gains.medal >= i ? "hit" : ""}">${mgMedalHTML(i, "xs")} ${game.id === "star" ? "≤ " : ""}${tiers[i - 1]}${unit}</span>`).join("")}
      </div>
      <div class="mg-gains">
        <span class="mg-gain coins ${gains.coins ? "" : "zero"}">+<b data-count="${gains.coins}">0</b> pièces</span>
        ${gains.boosters ? `<span class="mg-gain booster"><img src="img/boosters/standard.webp" alt="" /> +${gains.boosters} booster <em>Défi Or</em></span>` : ""}
      </div>
      ${gains.giftCard ? `<div class="mg-gift-card"><span class="mg-gift-label">Nouvelle carte pour ton classeur</span><div class="mg-gift-slot"></div></div>` : ""}
      ${gains.recordText ? `<div class="mg-record ${gains.record ? "new" : ""}">${gains.record ? "🏆 " : ""}${escapeHTML(gains.recordText)}</div>` : ""}
      <div class="mg-result-actions">
        <button class="btn-secondary" type="button" data-act="back">Retour</button>
        <button class="btn-primary" type="button" data-act="again" ${left <= 0 ? "disabled" : ""}>${left > 0 ? `Rejouer (${left})` : "Plus d'essais"}</button>
      </div>
    </div>`;

  if (gains.giftCard) {
    body.querySelector(".mg-gift-slot").appendChild(buildCardElement(gains.giftCard, { ownedCount: 1, noClick: true, eager: true }));
  }

  // Compteur de pièces qui défile
  const counter = body.querySelector("[data-count]");
  const target = gains.coins;
  const t0 = performance.now();
  const tick = now => {
    const p = Math.min(1, (now - t0) / 700);
    counter.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1 && counter.isConnected) requestAnimationFrame(tick);
  };
  setTimeout(() => requestAnimationFrame(tick), 450);

  if (gains.medal >= 3) mgChime([523, 659, 784, 1047], 0.1);
  else if (gains.medal === 2) mgChime([523, 659, 784], 0.1);
  else if (gains.medal === 1) mgChime([523, 659], 0.12);
  else mgChime([392, 330], 0.14, "sine", 0.08);
  if (gains.medal) mgBuzz(40);

  body.querySelector('[data-act="back"]').addEventListener("click", closeStage);
  body.querySelector('[data-act="again"]').addEventListener("click", () => {
    mgCurrent = null;
    showIntro(game);
  });
}

// ============================================================
// 1. Étoile Filante (réflexes)
// ============================================================
function startStarGame(body, done) {
  const STAR_VISIBLE_MS = 1500;
  let phase = "wait";       // wait → live → over
  let appearedAt = 0;
  const timers = [];
  body.innerHTML = `
    <div class="mg-arena mg-star-arena">
      <div class="mg-arena-msg"><span class="mg-arena-big">Prépare-toi…</span><span>Touche l'étoile dès qu'elle apparaît</span></div>
    </div>`;
  const arena = body.querySelector(".mg-arena");
  const msg = arena.querySelector(".mg-arena-msg");
  setStageHUD(`<span class="mg-hud-chip">Essai ${state.starTriesUsed} / ${MAX_STAR_TRIES_PER_DAY}</span>`);

  const end = result => {
    if (phase === "over") return;
    phase = "over";
    timers.forEach(clearTimeout);
    timers.push(setTimeout(() => done(result), result.score ? 650 : 900));
  };

  // Faux départ : toucher le ciel avant l'étoile
  arena.addEventListener("pointerdown", e => {
    if (phase !== "wait" || e.target.closest(".mg-star")) return;
    arena.classList.add("shake");
    msg.innerHTML = `<span class="mg-arena-big bad">Faux départ !</span><span>Il fallait attendre l'étoile.</span>`;
    mgTone(180, 0.3, "sawtooth", 0.08);
    mgBuzz(80);
    end({ score: 0, label: "Faux départ !", detail: "Attends que l'étoile apparaisse." });
  });

  timers.push(setTimeout(() => {
    if (phase !== "wait") return;
    msg.innerHTML = `<span class="mg-arena-big">Attends…</span>`;
  }, 700));

  const delay = 1500 + Math.random() * 2200;
  timers.push(setTimeout(() => {
    if (phase !== "wait") return;
    msg.innerHTML = "";
    const size = 74;
    const w = arena.clientWidth, h = arena.clientHeight;
    const x = mgRand(size * 0.7, Math.max(size * 0.7 + 1, w - size * 0.7));
    const y = mgRand(size * 0.7, Math.max(size * 0.7 + 1, h - size * 0.7));
    const star = document.createElement("button");
    star.type = "button";
    star.className = "mg-star";
    star.setAttribute("aria-label", "Étoile");
    star.style.left = `${x}px`;
    star.style.top = `${y}px`;
    star.innerHTML = `<span class="mg-star-ring"></span><svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="mgStarG" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#fffbe6"/><stop offset=".55" stop-color="#ffd93b"/><stop offset="1" stop-color="#ff9a2e"/></radialGradient></defs><path d="M50 4l12.6 28.2 30.8 3.1-23 20.7 6.6 30.2L50 70.6 23 86.2l6.6-30.2-23-20.7 30.8-3.1z" fill="url(#mgStarG)" stroke="#fff6c9" stroke-width="3" stroke-linejoin="round"/></svg>`;
    arena.appendChild(star);
    phase = "live";
    appearedAt = performance.now();
    mgTone(1320, 0.08, "square", 0.05);

    star.addEventListener("pointerdown", e => {
      e.stopPropagation();
      if (phase !== "live") return;
      const ms = Math.round(performance.now() - appearedAt);
      star.classList.add("caught");
      // Traînée d'étoile filante au départ de l'étoile attrapée
      const trail = document.createElement("span");
      trail.className = "mg-star-trail";
      trail.style.left = `${x}px`;
      trail.style.top = `${y}px`;
      arena.appendChild(trail);
      msg.innerHTML = `<span class="mg-arena-big good">${ms} ms</span>`;
      mgChime([880, 1175, 1568], 0.06, "triangle", 0.09);
      mgBuzz(30);
      end({ score: ms, starMs: ms, label: `${ms} ms`, detail: ms < 250 ? "Réflexes surhumains !" : ms < 400 ? "Éclair !" : ms < 600 ? "Bien joué !" : "Un peu lent…" });
    });

    timers.push(setTimeout(() => {
      if (phase !== "live") return;
      star.classList.add("gone");
      msg.innerHTML = `<span class="mg-arena-big bad">Trop tard !</span><span>L'étoile filante a disparu.</span>`;
      mgTone(220, 0.35, "sine", 0.08);
      end({ score: 0, label: "Trop tard !", detail: "L'étoile filante a disparu." });
    }, STAR_VISIBLE_MS));
  }, delay));

  return {
    quit() { end({ score: 0, label: "Partie quittée" }); },
    cleanup() { timers.forEach(clearTimeout); }
  };
}

// ============================================================
// 2. Pluie de Météores (arcade, canvas)
// ============================================================
function makeSprite(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  return c;
}

function starPath(ctx, cx, cy, outer, inner, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

let rainSprites = null;
function getRainSprites() {
  if (rainSprites) return rainSprites;
  const S = 128;
  rainSprites = {
    star: makeSprite(S, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(255,220,120,0.55)"); g.addColorStop(1, "rgba(255,180,60,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
      const f = ctx.createRadialGradient(s / 2, s * 0.44, 2, s / 2, s / 2, s * 0.3);
      f.addColorStop(0, "#fffbe6"); f.addColorStop(0.55, "#ffd93b"); f.addColorStop(1, "#ff9a2e");
      starPath(ctx, s / 2, s / 2, s * 0.3, s * 0.13);
      ctx.fillStyle = f; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = "#fff6c9"; ctx.stroke();
    }),
    comet: makeSprite(S, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(120,230,255,0.7)"); g.addColorStop(1, "rgba(80,180,255,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
      const f = ctx.createRadialGradient(s * 0.45, s * 0.42, 2, s / 2, s / 2, s * 0.22);
      f.addColorStop(0, "#ffffff"); f.addColorStop(0.5, "#9ff0ff"); f.addColorStop(1, "#3aa8ff");
      ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.2, 0, Math.PI * 2);
      ctx.fillStyle = f; ctx.fill();
      starPath(ctx, s / 2, s / 2, s * 0.36, s * 0.05, 4);
      ctx.fillStyle = "rgba(220,250,255,0.85)"; ctx.fill();
    }),
    meteor: makeSprite(S, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(255,80,60,0.55)"); g.addColorStop(1, "rgba(255,40,40,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
      ctx.beginPath();
      const n = 11;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = s * (0.24 + ((i * 37) % 7) / 100);
        ctx.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
      }
      ctx.closePath();
      const f = ctx.createRadialGradient(s * 0.42, s * 0.4, 2, s / 2, s / 2, s * 0.3);
      f.addColorStop(0, "#ffb08a"); f.addColorStop(0.45, "#e2442f"); f.addColorStop(1, "#5a1010");
      ctx.fillStyle = f; ctx.fill();
      ctx.fillStyle = "rgba(60,10,10,0.55)";
      [[0.42, 0.44, 0.05], [0.58, 0.56, 0.04], [0.5, 0.36, 0.03]].forEach(([x, y, r]) => {
        ctx.beginPath(); ctx.arc(s * x, s * y, s * r, 0, Math.PI * 2); ctx.fill();
      });
    })
  };
  return rainSprites;
}

function startRainGame(body, done) {
  const DURATION = RAIN_LEVEL_MS * RAIN_LEVELS.length;
  const LIVES = 3;
  body.innerHTML = `
    <div class="mg-arena mg-rain-arena">
      <canvas class="mg-rain-canvas"></canvas>
      <div class="mg-rain-time"><i></i></div>
      <div class="mg-arena-msg"><span class="mg-arena-big">3</span></div>
    </div>`;
  const arena = body.querySelector(".mg-arena");
  const canvas = arena.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const timeBar = arena.querySelector(".mg-rain-time i");
  const msg = arena.querySelector(".mg-arena-msg");
  const sprites = getRainSprites();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let W = 0, H = 0;
  const resize = () => {
    W = arena.clientWidth; H = arena.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener("resize", resize);

  let objects = [], particles = [], floaters = [];
  let score = 0, lives = LIVES, streak = 0, bestStreak = 0, caught = 0;
  let started = 0, last = 0, nextSpawn = 0, raf = 0, over = false, running = false, shake = 0, flash = 0;
  let level = 0, missed = 0;
  const timers = [];

  const mult = () => Math.min(3, 1 + Math.floor(streak / 5));
  const hud = () => setStageHUD(
    `<span class="mg-hud-chip">Niv. ${level + 1}</span>` +
    `<span class="mg-hud-chip gold">${score} pts</span>` +
    (mult() > 1 ? `<span class="mg-hud-chip hot">×${mult()}</span>` : "") +
    `<span class="mg-hud-chip lives">${"♥".repeat(lives)}<s>${"♥".repeat(LIVES - lives)}</s></span>`
  );
  hud();

  const spawn = () => {
    const L = RAIN_LEVELS[level];
    const r = Math.random();
    const type = r < 0.08 ? "comet" : r < 0.08 + L.meteor ? "meteor" : "star";
    const size = type === "meteor" ? mgRand(50, 62) : type === "comet" ? 46 : mgRand(46, 54);
    const fallMs = (type === "comet" ? L.comet : L.fall) * mgRand(0.9, 1.1);
    const x = mgRand(size * 0.6, W - size * 0.6);
    const vx = type === "comet" ? (x < W / 2 ? 1 : -1) * mgRand(0.04, 0.09) : mgRand(-0.015, 0.015);
    objects.push({ type, x, y: -size, size, vy: (H + size * 2) / fallMs, vx, rot: Math.random() * 6.3, vr: mgRand(-0.003, 0.003), hit: false });
  };

  const burst = (x, y, color, n = 14) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = mgRand(0.08, 0.32);
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color, r: mgRand(1.5, 3.5) });
    }
  };

  const loop = now => {
    if (over) return;
    const dt = Math.min(50, now - last);
    last = now;
    const elapsed = now - started;
    if (elapsed >= DURATION) { finish(); return; }
    timeBar.style.transform = `scaleX(${1 - elapsed / DURATION})`;
    arena.classList.toggle("hurry", DURATION - elapsed < 5000);

    // Passage au niveau suivant toutes les 15 secondes
    const lv = Math.min(RAIN_LEVELS.length - 1, Math.floor(elapsed / RAIN_LEVEL_MS));
    if (lv !== level) {
      level = lv;
      floaters.push({ x: W / 2, y: H * 0.42, text: `Niveau ${level + 1} !`, color: "#9ff0ff", life: 1.6 });
      mgChime([659, 880, 1175], 0.08, "triangle", 0.08);
      hud();
    }

    if (now >= nextSpawn) {
      spawn();
      nextSpawn = now + RAIN_LEVELS[level].every * mgRand(0.75, 1.25);
    }

    for (const o of objects) {
      o.y += o.vy * dt; o.x += o.vx * dt; o.rot += o.vr * dt;
      if (o.type === "comet" && (o.x < -40 || o.x > W + 40)) o.gone = true;
      if (o.y - o.size > H) {
        o.gone = true;
        if (o.type === "star" && !o.hit) { streak = 0; hud(); }
      }
    }
    objects = objects.filter(o => !o.gone && !o.hit);

    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.0004 * dt; p.life -= dt / 600; }
    particles = particles.filter(p => p.life > 0);
    for (const f of floaters) { f.y -= 0.05 * dt; f.life -= dt / 800; }
    floaters = floaters.filter(f => f.life > 0);

    // Dessin
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (shake > 0) { ctx.translate(mgRand(-shake, shake), mgRand(-shake, shake)); shake = Math.max(0, shake - dt / 25); }
    for (const o of objects) {
      if (o.type !== "star") {
        // traînée
        const len = o.type === "comet" ? 70 : 44;
        const ang = Math.atan2(o.vy, o.vx);
        const tx = o.x - Math.cos(ang) * len, ty = o.y - Math.sin(ang) * len;
        const g = ctx.createLinearGradient(o.x, o.y, tx, ty);
        g.addColorStop(0, o.type === "comet" ? "rgba(150,235,255,0.7)" : "rgba(255,110,70,0.6)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.strokeStyle = g; ctx.lineWidth = o.size * 0.32; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(tx, ty); ctx.stroke();
      }
      const s = o.size * 2.1;
      ctx.save();
      ctx.translate(o.x, o.y); ctx.rotate(o.rot);
      ctx.drawImage(sprites[o.type], -s / 2, -s / 2, s, s);
      ctx.restore();
    }
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    ctx.font = "900 20px ui-rounded, system-ui, sans-serif";
    for (const f of floaters) {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,60,80,${flash * 0.35})`;
      ctx.fillRect(0, 0, W, H);
      flash = Math.max(0, flash - dt / 300);
    }
    raf = requestAnimationFrame(loop);
  };

  const onTap = e => {
    if (!running || over) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    // On cherche l'objet le plus proche ; les bons objets passent avant les météores
    let best = null, bestD = Infinity;
    for (const o of objects) {
      const d = Math.hypot(o.x - x, o.y - y);
      const reach = o.size * 0.62 + 16;
      if (d > reach) continue;
      const score2 = d + (o.type === "meteor" ? 30 : 0);
      if (score2 < bestD) { bestD = score2; best = o; }
    }
    if (!best) {
      // Ciel vide : petite pénalité, pour qu'on ne puisse pas taper partout au hasard
      missed += 1;
      score = Math.max(0, score - RAIN_MISS_PENALTY);
      if (streak) streak = 0;
      floaters.push({ x, y, text: `−${RAIN_MISS_PENALTY}`, color: "#8d93b8", life: 0.8 });
      mgTone(180, 0.08, "sine", 0.05);
      hud();
      return;
    }
    best.hit = true;
    if (best.type === "meteor") {
      lives -= 1; streak = 0; shake = 9; flash = 1;
      burst(best.x, best.y, "#ff6a4a", 22);
      floaters.push({ x: best.x, y: best.y, text: "−♥", color: "#ff6a7a", life: 1 });
      mgTone(110, 0.35, "sawtooth", 0.1);
      mgBuzz(90);
      hud();
      if (lives <= 0) finish();
      return;
    }
    const m = mult();
    const pts = RAIN_POINTS[best.type] * m;
    score += pts; streak += 1; caught += 1;
    bestStreak = Math.max(bestStreak, streak);
    burst(best.x, best.y, best.type === "comet" ? "#9ff0ff" : "#ffd93b");
    floaters.push({ x: best.x, y: best.y - 10, text: `+${pts}`, color: best.type === "comet" ? "#9ff0ff" : "#ffe07a", life: 1 });
    mgTone(best.type === "comet" ? 1400 : 700 + Math.min(streak, 15) * 40, 0.09, "triangle", 0.07);
    if (streak > 0 && streak % 5 === 0 && m < 3) {
      floaters.push({ x: W / 2, y: H / 2, text: `Combo ×${mult()} !`, color: "#ff9fd0", life: 1.4 });
      mgChime([784, 988], 0.07);
    }
    hud();
  };
  canvas.addEventListener("pointerdown", onTap);

  const finish = () => {
    if (over) return;
    over = true; running = false;
    cancelAnimationFrame(raf);
    msg.innerHTML = `<span class="mg-arena-big">${lives <= 0 ? "Touché !" : "Terminé !"}</span>`;
    msg.classList.add("show");
    timers.push(setTimeout(() => done({
      score,
      label: `${score} pt${score > 1 ? "s" : ""}`,
      detail: `Niveau ${level + 1} • ${caught} attrapées • meilleur combo ${bestStreak}${missed ? ` • ${missed} dans le vide` : ""}${lives <= 0 ? " • plus de vies" : ""}`
    }), 900));
  };

  // Compte à rebours 3, 2, 1
  msg.classList.add("show");
  [3, 2, 1].forEach((n, i) => timers.push(setTimeout(() => {
    msg.innerHTML = `<span class="mg-arena-big count">${n}</span>`;
    mgTone(520, 0.1, "triangle", 0.07);
  }, i * 700)));
  timers.push(setTimeout(() => {
    msg.innerHTML = `<span class="mg-arena-big count">Go !</span>`;
    mgTone(1040, 0.15, "triangle", 0.08);
    running = true;
    started = last = performance.now();
    nextSpawn = started + 200;
    raf = requestAnimationFrame(loop);
    timers.push(setTimeout(() => msg.classList.remove("show"), 500));
  }, 2100));

  let pausedAt = 0;
  return {
    quit() { if (running) finish(); else { over = true; done({ score: 0, label: "Partie quittée" }); } },
    pause() {
      if (!running || over || pausedAt) return;
      pausedAt = performance.now();
      cancelAnimationFrame(raf);
    },
    resume() {
      if (!pausedAt || over) { pausedAt = 0; return; }
      const gap = performance.now() - pausedAt;
      pausedAt = 0;
      started += gap;
      nextSpawn += gap;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    },
    cleanup() {
      over = true;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", resize);
    }
  };
}

// ============================================================
// 3. Constellation (mémoire)
// ============================================================
// Astres possibles (couleur et note) ; le plateau en montre 6, puis 8, puis 10.
const SEQ_COLORS = ["#ffd166", "#4fd8ff", "#ff5fa8", "#36e0a0", "#8f7cff", "#ff9f43", "#f4f1ff", "#4a6bff", "#c6f53d", "#ff4d5e"];
const SEQ_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
// Niveaux à l'intérieur d'une même partie : plus la suite est longue, plus il y a d'astres sur le plateau
const SEQ_LEVELS = [
  { from: 3, size: 22, spots: [[22, 26], [52, 13], [81, 30], [74, 66], [44, 84], [17, 62]] },
  { from: 6, size: 20, spots: [[20, 24], [50, 11], [80, 26], [89, 52], [74, 79], [47, 88], [19, 74], [11, 48]] },
  { from: 9, size: 18, spots: [[20, 22], [50, 10], [80, 24], [90, 52], [75, 80], [47, 90], [18, 76], [10, 48], [38, 46], [64, 55]] }
];
const SEQ_START = 3;

function startSeqGame(body, done) {
  body.innerHTML = `
    <div class="mg-arena mg-seq-arena">
      <div class="mg-seq-board">
        <svg class="mg-seq-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
      </div>
      <div class="mg-seq-status">Observe…</div>
    </div>`;
  const board = body.querySelector(".mg-seq-board");
  const lines = body.querySelector(".mg-seq-lines");
  const status = body.querySelector(".mg-seq-status");
  const timers = [];
  let nodes = [];
  let level = -1;
  let seq = [];
  let pos = 0;
  let accepting = false;
  let completed = 0;
  let over = false;

  const spots = () => SEQ_LEVELS[level].spots;
  const levelFor = len => SEQ_LEVELS.reduce((lv, L, i) => (len >= L.from ? i : lv), 0);

  const hud = () => setStageHUD(
    `<span class="mg-hud-chip">Niv. ${level + 1}</span><span class="mg-hud-chip gold">${completed} astre${completed > 1 ? "s" : ""}</span>`
  );

  // Pose les astres du niveau sur le plateau
  const buildNodes = () => {
    nodes.forEach(n => n.remove());
    const L = SEQ_LEVELS[level];
    nodes = L.spots.map(([x, y], i) => {
      const n = document.createElement("button");
      n.className = "mg-seq-node appear";
      n.type = "button";
      n.dataset.i = i;
      n.style.cssText = `left:${x}%;top:${y}%;--c:${SEQ_COLORS[i]};--s:${L.size}%;animation-delay:${i * 40}ms`;
      n.setAttribute("aria-label", `Astre ${i + 1}`);
      n.innerHTML = "<i></i>";
      n.addEventListener("pointerdown", onNode);
      board.appendChild(n);
      return n;
    });
  };

  const clearLines = () => { lines.innerHTML = ""; };
  const drawLine = (a, b, color) => {
    const A = spots()[a], B = spots()[b];
    if (a === b) return;
    const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
    l.setAttribute("x1", A[0]); l.setAttribute("y1", A[1]);
    l.setAttribute("x2", B[0]); l.setAttribute("y2", B[1]);
    l.setAttribute("stroke", color || "#cfd6ff");
    l.setAttribute("vector-effect", "non-scaling-stroke");
    lines.appendChild(l);
  };

  const light = (i, ms = 380, cls = "lit") => {
    const n = nodes[i];
    n.classList.remove("lit", "bad", "hint", "appear");
    void n.offsetWidth;
    n.classList.add(cls);
    timers.push(setTimeout(() => n.classList.remove(cls), ms));
  };

  const playSequence = (delay = 500) => {
    accepting = false;
    board.classList.remove("input");
    if (delay <= 500) { status.textContent = "Observe…"; status.className = "mg-seq-status"; }
    clearLines();
    hud();
    // Plus la suite est longue, plus elle défile vite
    const step = Math.max(260, 620 - (seq.length - SEQ_START) * 30);
    seq.forEach((idx, k) => {
      timers.push(setTimeout(() => {
        if (k === 0) { status.textContent = "Observe…"; status.className = "mg-seq-status"; }
        light(idx, step * 0.7);
        mgTone(SEQ_NOTES[idx], 0.28, "sine", 0.12);
        if (k > 0) drawLine(seq[k - 1], idx, "rgba(207,214,255,0.55)");
      }, delay + k * step));
    });
    timers.push(setTimeout(() => {
      clearLines();
      accepting = true;
      pos = 0;
      board.classList.add("input");
      status.textContent = "À toi !";
      status.className = "mg-seq-status go";
    }, delay + seq.length * step + 150));
  };

  const nextRound = () => {
    const len = Math.max(SEQ_START, seq.length + 1);
    const lv = levelFor(len);
    if (lv !== level) {
      // Nouveau niveau : plus d'astres, et une nouvelle suite de la même longueur
      const first = level < 0;
      level = lv;
      buildNodes();
      seq = [];
      for (let i = 0; i < len; i++) seq.push(Math.floor(Math.random() * spots().length));
      if (!first) {
        status.textContent = `Niveau ${level + 1} : ${spots().length} astres !`;
        status.className = "mg-seq-status good";
        mgChime([659, 880, 1175], 0.08, "triangle", 0.08);
        playSequence(1400);
        return;
      }
    } else {
      seq.push(Math.floor(Math.random() * spots().length));
    }
    playSequence();
  };

  const end = (fail) => {
    if (over) return;
    over = true;
    accepting = false;
    timers.push(setTimeout(() => done({
      score: completed,
      label: `${completed} astre${completed > 1 ? "s" : ""}`,
      detail: fail ? `Niveau ${level + 1} • raté sur une suite de ${seq.length}` : `Niveau ${level + 1}`,
      fail: completed ? "" : "Suite ratée"
    }), 1100));
  };

  function onNode(e) {
    e.preventDefault();
    if (!accepting || over) return;
    const i = Number(e.currentTarget.dataset.i);
    if (i !== seq[pos]) {
      accepting = false;
      light(i, 700, "bad");
      light(seq[pos], 900, "hint");
      status.textContent = "Raté !";
      status.className = "mg-seq-status bad";
      board.classList.add("shake");
      timers.push(setTimeout(() => board.classList.remove("shake"), 500));
      mgTone(150, 0.4, "sawtooth", 0.09);
      mgBuzz(90);
      end(true);
      return;
    }
    light(i, 260);
    mgTone(SEQ_NOTES[i], 0.22, "sine", 0.12);
    if (pos > 0) drawLine(seq[pos - 1], i, SEQ_COLORS[i]);
    pos += 1;
    if (pos === seq.length) {
      accepting = false;
      completed = seq.length;
      hud();
      board.classList.add("win");
      status.textContent = "Bravo !";
      status.className = "mg-seq-status good";
      mgChime([784, 988, 1175], 0.07, "triangle", 0.08);
      timers.push(setTimeout(() => board.classList.remove("win"), 700));
      timers.push(setTimeout(nextRound, 900));
    }
  }

  timers.push(setTimeout(nextRound, 300));

  return {
    quit() { end(false); },
    cleanup() { over = true; timers.forEach(clearTimeout); }
  };
}

// ============================================================
// 4. Silhouette Mystère (quiz)
// ============================================================
const QUIZ_QUESTIONS = 6;
const QUIZ_TIME_MS = 8000;

// Supposition : on pioche surtout dans les premières générations (plus connues)
function quizPickId(exclude) {
  for (let tries = 0; tries < 50; tries++) {
    const r = Math.random();
    const id = r < 0.55 ? 1 + Math.floor(Math.random() * 251)
      : r < 0.8 ? 252 + Math.floor(Math.random() * 242)
      : 494 + Math.floor(Math.random() * (TOTAL_DEX - 493));
    if (!exclude.has(id)) return id;
  }
  return 1 + Math.floor(Math.random() * TOTAL_DEX);
}

function quizName(id) {
  return FR_POKEMON_NAMES[id - 1] || `Pokémon n° ${id}`;
}

function loadImage(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const t = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); reject(new Error("load")); };
    img.src = url;
  });
}

function startQuizGame(body, done) {
  body.innerHTML = `
    <div class="mg-arena mg-quiz-arena">
      <div class="mg-quiz-steps">${Array.from({ length: QUIZ_QUESTIONS }, () => "<i></i>").join("")}</div>
      <div class="mg-quiz-stage">
        <div class="mg-quiz-halo" aria-hidden="true"></div>
        <canvas class="mg-quiz-sil" aria-label="Silhouette mystère"></canvas>
        <img class="mg-quiz-img" alt="" />
        <div class="mg-quiz-name"></div>
        <div class="mg-quiz-loading">Chargement…</div>
      </div>
      <div class="mg-quiz-timer"><i></i></div>
      <div class="mg-quiz-answers"></div>
    </div>`;
  const stage = body.querySelector(".mg-quiz-stage");
  const imgEl = body.querySelector(".mg-quiz-img");
  const silEl = body.querySelector(".mg-quiz-sil");
  // La silhouette est dessinée en noir dans un canvas : la vraie image n'est
  // mise dans la page qu'au moment de la réponse, donc impossible de l'apercevoir.
  const drawSilhouette = img => {
    const w = img.naturalWidth || 96, h = img.naturalHeight || 96;
    silEl.width = w; silEl.height = h;
    const ctx = silEl.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(img, 0, 0, w, h);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
  };
  const nameEl = body.querySelector(".mg-quiz-name");
  const loading = body.querySelector(".mg-quiz-loading");
  const timerBar = body.querySelector(".mg-quiz-timer i");
  const answers = body.querySelector(".mg-quiz-answers");
  const steps = [...body.querySelectorAll(".mg-quiz-steps i")];
  const used = new Set();
  const timers = [];
  let q = 0, right = 0, over = false, answering = false, loadFails = 0, raf = 0, quizSrc = "";

  const hud = () => setStageHUD(`<span class="mg-hud-chip">${Math.min(q + 1, QUIZ_QUESTIONS)} / ${QUIZ_QUESTIONS}</span><span class="mg-hud-chip gold">✓ ${right}</span>`);

  const end = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    timers.push(setTimeout(() => done({
      score: right,
      label: `${right} / ${QUIZ_QUESTIONS}`,
      detail: right === QUIZ_QUESTIONS ? "Sans faute, vrai Maître Pokémon !" : right >= 4 ? "Belle culture Pokémon !" : "",
      fail: right ? "" : "Aucune bonne réponse"
    }), 600));
  };

  const ask = async () => {
    if (over) return;
    if (q >= QUIZ_QUESTIONS) { end(); return; }
    hud();
    answering = false;
    stage.classList.remove("revealed", "right", "wrong");
    nameEl.textContent = "";
    answers.innerHTML = "";
    timerBar.style.transform = "scaleX(1)";
    loading.classList.add("show");
    imgEl.classList.remove("show");
    imgEl.removeAttribute("src");
    silEl.classList.remove("show");

    const id = quizPickId(used);
    used.add(id);
    let loaded;
    try {
      // La grande image, ou la miniature du site si elle tarde
      loaded = await loadImage(getSpriteUrl(id, false), 2500).catch(() => loadImage(getSpriteThumbUrl(id, false)));
    } catch (e) {
      loadFails += 1;
      if (loadFails >= 4) {
        // Images impossibles à charger (hors ligne ?) : l'essai est rendu
        over = true;
        state.quizTriesUsed = Math.max(0, (state.quizTriesUsed || 0) - 1);
        saveState();
        showToast("Images indisponibles (connexion ?). Ton essai t'est rendu.");
        closeStage();
        return;
      }
      ask();
      return;
    }
    if (over) return;
    quizSrc = loaded.src;
    drawSilhouette(loaded);
    loading.classList.remove("show");
    silEl.classList.add("show");

    // 4 choix : la bonne réponse + 3 autres noms différents
    const choices = new Set([id]);
    while (choices.size < 4) {
      const other = quizPickId(choices);
      if (quizName(other) !== quizName(id)) choices.add(other);
    }
    const list = mgShuffle([...choices]);
    answers.innerHTML = list.map(c => `<button class="mg-quiz-btn" type="button" data-id="${c}">${escapeHTML(quizName(c))}</button>`).join("");
    answering = true;

    qT0 = performance.now();
    const tick = now => {
      if (!answering || over || qPausedAt) return;
      const p = (now - qT0) / QUIZ_TIME_MS;
      timerBar.style.transform = `scaleX(${Math.max(0, 1 - p)})`;
      timerBar.parentNode.classList.toggle("hurry", p > 0.7);
      if (p >= 1) { answer(null, id); return; }
      raf = requestAnimationFrame(tick);
    };
    qTick = tick;
    raf = requestAnimationFrame(tick);

    answers.querySelectorAll(".mg-quiz-btn").forEach(btn => {
      btn.addEventListener("click", () => answer(btn, id));
    });
  };

  const answer = (btn, id) => {
    if (!answering || over) return;
    answering = false;
    cancelAnimationFrame(raf);
    const ok = !!btn && Number(btn.dataset.id) === id;
    answers.querySelectorAll(".mg-quiz-btn").forEach(b => {
      b.disabled = true;
      if (Number(b.dataset.id) === id) b.classList.add("right");
    });
    if (btn && !ok) btn.classList.add("wrong");
    imgEl.src = quizSrc;
    imgEl.classList.add("show");
    stage.classList.add("revealed", ok ? "right" : "wrong");
    nameEl.textContent = quizName(id);
    steps[q].classList.add(ok ? "ok" : "ko");
    if (ok) { right += 1; mgChime([660, 880], 0.07, "triangle", 0.09); mgBuzz(20); }
    else { mgTone(200, 0.3, "sawtooth", 0.07); if (!btn) nameEl.textContent = `Temps écoulé : ${quizName(id)}`; }
    q += 1;
    hud();
    timers.push(setTimeout(ask, 1400));
  };

  // Pause pendant la question « Quitter ? » : le temps de la silhouette s'arrête
  let qT0 = 0, qTick = null, qPausedAt = 0;
  hud();
  ask();

  return {
    quit() { end(); },
    pause() { if (answering && !over && !qPausedAt) { qPausedAt = performance.now(); cancelAnimationFrame(raf); } },
    resume() {
      if (!qPausedAt) return;
      qT0 += performance.now() - qPausedAt;
      qPausedAt = 0;
      if (answering && !over && qTick) raf = requestAnimationFrame(qTick);
    },
    cleanup() { over = true; cancelAnimationFrame(raf); timers.forEach(clearTimeout); }
  };
}

// ============================================================
// 5. Coffre Astral (1 par jour)
// ============================================================
let chestCleanup = null;

function rollChestReward() {
  const total = MG_CHEST_TABLE.reduce((sum, r) => sum + r.weight, 0);
  let roll = Math.random() * total;
  let row = MG_CHEST_TABLE[0];
  for (const r of MG_CHEST_TABLE) {
    if (roll < r.weight) { row = r; break; }
    roll -= r.weight;
  }
  if (row.type === "coins") {
    const amount = Math.round(mgRand(row.min, row.max) / 5) * 5;
    return { type: "coins", amount, label: `+${amount} pièces` };
  }
  if (row.type === "shiny") return { type: "shiny", amount: 1, label: "Booster Shiny !" };
  return { type: "booster", amount: row.amount, label: `+${row.amount} booster${row.amount > 1 ? "s" : ""}` };
}

function chestRewardVisual(r) {
  if (r.type === "shiny") return `<img src="img/boosters/shiny.webp" alt="" />`;
  if (r.type === "booster") return `<img src="img/boosters/standard.webp" alt="" />${r.amount > 1 ? `<b>×${r.amount}</b>` : ""}`;
  return `<span class="mg-coin"><i class="coin" aria-hidden="true"></i></span>`;
}

function startChest() {
  const body = stageBody();
  const opened = state.chestOpenedIndex >= 0 && Array.isArray(state.chestRewards);
  setStageHUD("");
  body.innerHTML = `
    <div class="mg-chest-scene ${opened ? "done" : ""}">
      <p class="mg-chest-title">${opened ? "Coffre du jour déjà ouvert" : "Choisis un coffre"}</p>
      <p class="mg-chest-sub">${opened ? `Reviens dans ${mgTimeToMidnight()} pour un nouveau coffre.` : "Un seul choix par jour. Le gros lot est caché quelque part…"}</p>
      <div class="mg-chests">
        ${[0, 1, 2].map(i => `
          <button class="mg-chest" type="button" data-i="${i}" style="--d:${i * 0.25}s">
            <span class="mg-chest-rays" aria-hidden="true"></span>
            <img class="mg-chest-img" src="img/icones/coffre.png" alt="Coffre ${i + 1}" />
            <span class="mg-chest-lock" aria-hidden="true">🔒</span>
            <span class="mg-chest-prize"></span>
            <span class="mg-chest-label"></span>
          </button>`).join("")}
      </div>
      <div class="mg-chest-odds">
        <span><i class="coin" aria-hidden="true"></i> 30–60 <em>50 %</em></span><span>1 booster <em>30 %</em></span><span><i class="coin" aria-hidden="true"></i> 120 <em>15 %</em></span><span>2 boosters <em>4 %</em></span><span>Booster Shiny <em>1 %</em></span>
      </div>
      <button class="btn-secondary btn-block mg-chest-back" type="button">Retour</button>
    </div>`;
  const scene = body.querySelector(".mg-chest-scene");
  const chests = [...scene.querySelectorAll(".mg-chest")];
  const timers = [];
  chestCleanup = () => { timers.forEach(clearTimeout); chestCleanup = null; };
  scene.querySelector(".mg-chest-back").addEventListener("click", closeStage);

  const reveal = (rewards, chosen, instant) => {
    chests.forEach((c, i) => {
      const r = rewards[i];
      c.querySelector(".mg-chest-prize").innerHTML = chestRewardVisual(r);
      c.querySelector(".mg-chest-label").textContent = r.label;
      c.classList.add(i === chosen ? "open" : "other");
      if (r.type === "shiny") c.classList.add("jackpot");
      c.disabled = true;
      if (instant) c.classList.add("instant");
    });
  };

  if (opened) {
    reveal(state.chestRewards, state.chestOpenedIndex, true);
    return;
  }

  let picked = false;
  chests.forEach((chest, idx) => chest.addEventListener("click", () => {
    if (picked) return;
    ensureDailyMinigameReset(state);
    if (state.chestOpenedIndex >= 0) { startChest(); return; }
    picked = true;

    // Contenu des 3 coffres, tiré au moment du choix
    const rewards = [rollChestReward(), rollChestReward(), rollChestReward()];
    const won = rewards[idx];
    state.chestRewards = rewards;
    state.chestOpenedIndex = idx;
    if (won.type === "booster") { state.boosters += won.amount; state.mgBoostersToday += won.amount; }
    else if (won.type === "shiny") addPacks("shiny", 1);
    else { state.coins += won.amount; state.mgCoinsToday += won.amount; }
    recordMinigamePlayed();
    saveState();
    renderMinigames();

    // Animation : le coffre tremble, s'ouvre, puis les autres se dévoilent
    scene.classList.add("picking");
    chest.classList.add("chosen");
    chests.forEach(c => { if (c !== chest) c.disabled = true; });
    [0, 260, 520].forEach((t, k) => timers.push(setTimeout(() => { mgTone(300 + k * 80, 0.08, "square", 0.05); mgBuzz(15); }, t)));
    timers.push(setTimeout(() => {
      chest.querySelector(".mg-chest-prize").innerHTML = chestRewardVisual(won);
      chest.querySelector(".mg-chest-label").textContent = won.label;
      chest.classList.add("open");
      if (won.type === "shiny") chest.classList.add("jackpot");
      scene.querySelector(".mg-chest-title").textContent = won.type === "shiny" ? "GROS LOT !" : "Coffre ouvert !";
      scene.querySelector(".mg-chest-sub").textContent = `Tu gagnes ${won.label.replace(/ !$/, "")}.`;
      if (won.type === "shiny") mgChime([523, 659, 784, 1047, 1319], 0.09);
      else if (won.type === "booster") mgChime([523, 659, 784, 1047], 0.08);
      else mgChime([659, 880], 0.08);
      mgBuzz(50);
    }, 900));
    timers.push(setTimeout(() => {
      reveal(rewards, idx, false);
      scene.classList.add("done");
      renderAll();
    }, 2100));
  }));
}
