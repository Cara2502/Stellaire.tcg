// ============================================================
// Stellaire TCG — Page « Mini-jeux »
// L'accueil (une tuile par jeu, les gains du jour, le coffre) et
// l'écran plein où l'on joue : règles → partie → résultat.
//
//  - Étoile Filante     : réflexes, compte pour le classement de la semaine
//  - Pluie de Météores  : 30 secondes d'arcade, combos
//  - Constellation      : mémoire, la suite s'allonge
//  - Silhouette Mystère : « Quel est ce Pokémon ? »
//  - Coffre Astral      : 1 coffre par jour
//
// Une médaille par partie (Bronze, Argent, Or) qui rapporte des pièces.
// La 1re médaille d'Or du jour dans un jeu offre aussi un booster et une
// carte qui manque. L'essai est compté dès que la partie démarre ;
// quitter en cours de partie ne rapporte rien.
// Le code de chaque jeu (app/games/) n'est chargé que quand on l'ouvre.
// ============================================================
import { html, render, on, icon, fmt } from "../core/dom.js";
import {
  MAX_TRIES_PER_DAY, MG_MEDAL_COINS, MG_GOLD_BONUS_BOOSTERS, MG_STAR_MS, MG_RAIN_SCORE,
  MG_SEQ_LENGTH, MG_QUIZ_RIGHT, REDUCED_MOTION
} from "../core/config.js";
import { state, commit } from "../core/store.js";
import { toast, openStage, confirmDialog, bump, busy, haptic } from "../core/ui.js";
import { sfx, soundOn, toggleSound } from "../core/sound.js";
import { DEX, makeCard } from "../data/dex.js";
import { giveReward, recordMinigamePlayed, addCard } from "../game/economy.js";
import { recordStarTime } from "../net/star.js";
import { cardHTML } from "../ui/card.js";
import {
  createScope, chime, medalHTML, MEDAL_NAMES, timeToMidnight, randInt,
  RAIN_DURATION_MS, RAIN_LIVES, RAIN_MAX_MULT, QUIZ_QUESTIONS, QUIZ_CHOICES, QUIZ_TIME_MS
} from "../games/common.js";

// tiers = seuils Bronze, Argent, Or ; lowerIsBetter : un petit score est meilleur (temps de réaction)
const GAMES = [
  {
    id: "star", name: "Étoile Filante", tagline: "Réflexes · classement de la semaine",
    icon: "img/icones/etoile-filante.png", color: "#ffd166", tries: "starTriesUsed",
    tiers: MG_STAR_MS, lowerIsBetter: true, unit: " ms",
    best: () => state.stats.bestStarMs,
    rules: [
      "Une étoile apparaît au hasard : touche-la le plus vite possible.",
      "Ne touche pas le ciel avant qu'elle n'apparaisse : faux départ !",
      `Or en moins de ${MG_STAR_MS[2]} ms, Argent en moins de ${MG_STAR_MS[1]} ms, Bronze en moins de ${MG_STAR_MS[0]} ms.`
    ],
    load: () => import("../games/star.js")
  },
  {
    id: "rain", name: "Pluie de Météores", tagline: `${RAIN_DURATION_MS / 1000} secondes d'arcade · combos`,
    icon: "img/icones/pluie.png", color: "#4fd8ff", tries: "rainTriesUsed",
    tiers: MG_RAIN_SCORE, unit: " pts",
    best: () => state.mgBest.rain,
    rules: [
      "Touche les étoiles dorées (+1) et les comètes bleues (+3).",
      `Évite les météores rouges : ${RAIN_LIVES} touchés et c'est fini.`,
      `Enchaîne sans rater pour multiplier tes points (jusqu'à ×${RAIN_MAX_MULT}).`,
      `Or à ${MG_RAIN_SCORE[2]} pts, Argent à ${MG_RAIN_SCORE[1]}, Bronze à ${MG_RAIN_SCORE[0]}.`
    ],
    load: () => import("../games/rain.js")
  },
  {
    id: "seq", name: "Constellation", tagline: "Mémoire · la suite s'allonge",
    icon: "img/icones/sequence.png", color: "#8f7cff", tries: "seqTriesUsed",
    tiers: MG_SEQ_LENGTH, unit: " astres",
    best: () => state.mgBest.seq,
    rules: [
      "Regarde les astres s'allumer, puis touche-les dans le même ordre.",
      "À chaque manche réussie, la suite s'allonge d'un astre.",
      `Or à ${MG_SEQ_LENGTH[2]} astres, Argent à ${MG_SEQ_LENGTH[1]}, Bronze à ${MG_SEQ_LENGTH[0]}.`
    ],
    load: () => import("../games/sequence.js")
  },
  {
    id: "quiz", name: "Silhouette Mystère", tagline: "Quel est ce Pokémon ?",
    icon: null, color: "#ff5fa8", tries: "quizTriesUsed",
    tiers: MG_QUIZ_RIGHT, unit: ` / ${QUIZ_QUESTIONS}`,
    best: () => state.mgBest.quiz,
    rules: [
      `${QUIZ_QUESTIONS} silhouettes de Pokémon : trouve le bon nom parmi ${QUIZ_CHOICES}.`,
      `Tu as ${QUIZ_TIME_MS / 1000} secondes par silhouette.`,
      `Or à ${MG_QUIZ_RIGHT[2]} bonnes réponses, Argent à ${MG_QUIZ_RIGHT[1]}, Bronze à ${MG_QUIZ_RIGHT[0]}.`
    ],
    load: () => import("../games/quiz.js")
  }
];
const CHEST = {
  id: "chest", name: "Coffre Astral", tagline: "1 coffre par jour",
  icon: "img/icones/coffre.png", color: "#36e0a0", tries: null,
  load: () => import("../games/chest.js")
};

// La carte offerte avec la 1re médaille d'Or du jour : le plus souvent Commune ou
// Peu commune, parfois Rare, rarement Ultra Rare.
const GIFT_RARITY_ODDS = [["Commune", 0.5], ["Peu commune", 0.3], ["Rare", 0.15], ["Ultra Rare", 0.05]];
const RESULT_COUNT_DELAY_MS = 450;   // le compteur de pièces démarre après la médaille
const RESULT_COUNT_MS = 700;
const NO_TRIES = "Plus d'essais aujourd'hui : reviens demain !";
const LOAD_ERROR = "Le jeu n'a pas pu se charger. Vérifie ta connexion, puis réessaie.";

let root = null;
let session = null;                  // l'écran de jeu ouvert (un seul à la fois)

const triesLeft = game => Math.max(0, MAX_TRIES_PER_DAY - (Number(state[game.tries]) || 0));
const chestOpened = () => state.chestOpenedIndex >= 0 && Array.isArray(state.chestRewards);
const triesText = n => `${n} essai${n > 1 ? "s" : ""}`;
const medalOf = game => Number(state.mgMedals[game.id]) || 0;

// Chaque mini-jeu a son sceau : un kanji dans un cercle de sa couleur
const GAME_KANJI = { star: "流", rain: "雨", seq: "順", quiz: "影", chest: "宝" };
const iconHTML = (game, size) => html`<b class="seal mg-seal" style="--size:${size}px;--c:${game.color}" aria-hidden="true">${GAME_KANJI[game.id] || "遊"}</b>`;

// ============================================================
// Accueil des mini-jeux
// ============================================================
function bestText(game) {
  const best = Number(game.best()) || 0;
  return best ? `Record : ${fmt(best)}${game.unit}` : "Pas encore de record";
}

function tileHTML(game) {
  const left = triesLeft(game);
  return html`
    <button class="mg-tile ${left <= 0 ? "is-spent" : ""}" type="button" data-game="${game.id}" style="--game-c:${game.color}">
      <span class="mg-tile-icon">${iconHTML(game, 44)}</span>
      <span class="mg-tile-text">
        <b class="mg-tile-name">${game.name}</b>
        <span class="mg-tile-tag">${game.tagline}</span>
        <span class="mg-tile-best">${bestText(game)}</span>
      </span>
      <span class="mg-tile-side">
        ${medalHTML(medalOf(game), "sm")}
        <span class="mg-pips" role="img" aria-label="${triesText(left)} sur ${MAX_TRIES_PER_DAY}">${Array.from({ length: MAX_TRIES_PER_DAY }, (_, i) => html`<i class="${i < left ? "on" : ""}"></i>`)}</span>
        <span class="mg-tile-status">${left > 0 ? triesText(left) : "Reviens demain"}</span>
      </span>
    </button>`;
}

function chestTileHTML() {
  const opened = chestOpened();
  const won = opened ? state.chestRewards[state.chestOpenedIndex] : null;
  return html`
    <button class="mg-tile mg-tile-chest ${opened ? "is-spent" : ""}" type="button" data-game="chest" style="--game-c:${CHEST.color}">
      <span class="mg-tile-icon">${iconHTML(CHEST, 44)}</span>
      <span class="mg-tile-text">
        <b class="mg-tile-name">${CHEST.name}</b>
        <span class="mg-tile-tag">${CHEST.tagline}</span>
        <span class="mg-tile-best">${won ? `Aujourd'hui : ${won.label}` : "Un trésor t'attend…"}</span>
      </span>
      <span class="mg-tile-side">
        <span class="mg-pips" aria-hidden="true"><i class="${opened ? "" : "on"}"></i></span>
        <span class="mg-tile-status">${opened ? "Ouvert" : "Disponible"}</span>
      </span>
    </button>`;
}

function paintHub() {
  const coins = Number(state.mgCoinsToday) || 0;
  const boosters = Number(state.mgBoostersToday) || 0;
  render(root.querySelector(".mg-hub"), html`
    <section class="panel mg-today">
      <div class="mg-today-main">
        <span class="mg-label">Gains du jour</span>
        <span class="mg-today-value"><b>${fmt(coins)}</b> pièce${coins > 1 ? "s" : ""} · <b>${boosters}</b> booster${boosters > 1 ? "s" : ""}</span>
      </div>
      <div class="mg-today-gold">
        <span class="mg-label">Défis Or</span>
        <span class="mg-gold-dots">${GAMES.map(g => html`<span title="${g.name}">${medalHTML(medalOf(g) >= 3 ? 3 : 0, "md")}</span>`)}</span>
      </div>
    </section>
    <p class="hint mg-rules">Bronze <b>+${MG_MEDAL_COINS[1]}</b> · Argent <b>+${MG_MEDAL_COINS[2]}</b> · Or <b>+${MG_MEDAL_COINS[3]}</b> pièces. Ta 1<sup>re</sup> médaille d'Or du jour dans un jeu rapporte aussi <b>+${MG_GOLD_BONUS_BOOSTERS} booster</b> et <b>une carte qui te manque</b>.</p>
    <div class="mg-grid">
      ${GAMES.map(tileHTML)}
      ${chestTileHTML()}
    </div>`);
}

// Le même réglage du son partout : bouton de la page et bouton de l'écran de jeu
function paintSound() {
  const buttons = [
    root && root.querySelector('[data-act="sound"]'),
    session && session.node.querySelector('[data-act="sound"]')
  ];
  for (const btn of buttons) {
    if (!btn) continue;
    render(btn, icon(soundOn() ? "sound" : "mute"));
    btn.setAttribute("aria-label", soundOn() ? "Couper le son" : "Activer le son");
    btn.classList.toggle("is-off", !soundOn());
  }
}

// ============================================================
// Écran de jeu (plein écran)
// ============================================================
function openGame(id) {
  if (session) return;
  const game = id === "chest" ? CHEST : GAMES.find(g => g.id === id);
  if (!game) return;
  if (game.tries && triesLeft(game) <= 0) { toast(NO_TRIES); return; }
  sfx.tap();

  const s = session = {
    game,
    phase: "",                 // intro → play → ending → result (ou « chest »)
    scope: null,               // chrono de la partie en cours
    timer: 0,
    raf: 0,
    pauses: new Set(),         // raisons de la pause : onglet caché, question « Quitter ? »
    force: false,              // fermer sans poser de question
    asking: false
  };
  s.stage = openStage({ className: "mg-stage", canClose: () => canClose(s), onClose: () => endSession(s) });
  s.node = s.stage.node;
  s.node.style.setProperty("--c", game.color);
  render(s.node, html`
    <div class="mg-stage-in">
      <header class="stage-top mg-top">
        <button class="sheet-close" type="button" data-act="close" aria-label="Quitter">${icon("close")}</button>
        <b class="mg-top-title">${game.name}</b>
        <div class="mg-hud"></div>
        <button class="sheet-close mg-top-sound" type="button" data-act="sound"></button>
      </header>
      <div class="mg-body"></div>
    </div>`);
  s.body = s.node.querySelector(".mg-body");
  s.hud = s.node.querySelector(".mg-hud");
  paintSound();

  on(s.node, "click", "[data-act]", (e, btn) => {
    const act = btn.dataset.act;
    if (act === "close") s.stage.close();
    else if (act === "sound") { toggleSound(); paintSound(); }
    else if (act === "play") busy(btn, () => launch(s));
  });
  // Onglet caché ou téléphone verrouillé : la partie s'arrête et reprend au retour
  s.onVisibility = () => (document.hidden ? pause(s, "hidden") : resume(s, "hidden"));
  document.addEventListener("visibilitychange", s.onVisibility);

  if (game === CHEST) openChest(s);
  else showIntro(s);
}

function setPhase(s, phase) {
  s.phase = phase;
  s.node.dataset.phase = phase;
}
function setHud(s, content) {
  render(s.hud, content);
  return s.hud;
}
function stopRun(s) {
  if (s.scope) s.scope.stop();
  s.scope = null;
  clearTimeout(s.timer);
  cancelAnimationFrame(s.raf);
  s.timer = s.raf = 0;
}

function pause(s, reason) {
  s.pauses.add(reason);
  s.node.classList.add("is-paused");
  if (s.scope) s.scope.pause();
}
function resume(s, reason) {
  s.pauses.delete(reason);
  if (s.pauses.size) return;
  s.node.classList.remove("is-paused");
  if (s.scope) s.scope.resume();
}

// « Retour », « Échap » ou la croix pendant une partie : on demande avant de quitter
function canClose(s) {
  if (s.force || s.phase !== "play") return true;
  if (!s.asking) {
    s.asking = true;
    pause(s, "quit");
    confirmDialog({
      title: "Quitter la partie ?",
      text: "Ton essai est déjà compté : la partie compte pour les missions, mais tu ne gagneras rien.",
      ok: "Quitter",
      cancel: "Continuer",
      danger: true
    }).then(yes => {
      s.asking = false;
      if (session !== s) return;
      if (yes) {
        recordMinigamePlayed();
        commit("goals");
        s.force = true;
        s.stage.close();
      }
      else resume(s, "quit");
    });
  }
  return false;
}

function endSession(s) {
  stopRun(s);
  document.removeEventListener("visibilitychange", s.onVisibility);
  if (session === s) session = null;
  paintSound();
}

// ---------- Règles du jeu et bouton « Jouer » ----------
function showIntro(s) {
  const game = s.game;
  const medal = medalOf(game);
  setPhase(s, "intro");
  setHud(s, "");
  render(s.body, html`
    <div class="mg-intro">
      <div class="mg-intro-icon">${iconHTML(game, 84)}</div>
      <h2 class="mg-intro-name">${game.name}</h2>
      <ul class="mg-intro-rules">${game.rules.map(rule => html`<li>${rule}</li>`)}</ul>
      <p class="mg-intro-medal">Médaille du jour : ${medalHTML(medal, "sm")} <b>${MEDAL_NAMES[medal]}</b></p>
      ${medal >= 3 ? "" : html`<p class="mg-intro-bonus">1<sup>re</sup> médaille d'Or du jour : +${MG_GOLD_BONUS_BOOSTERS} booster et 1 carte qui te manque</p>`}
      <button class="btn btn-gold btn-big btn-block" type="button" data-act="play">Jouer (${triesText(triesLeft(game))})</button>
      <p class="hint">L'essai est compté dès que tu lances la partie.</p>
    </div>`);
  // Le code du jeu se charge pendant qu'on lit les règles
  game.load().catch(() => {});
}

// ---------- Lancer une partie ----------
async function launch(s) {
  const game = s.game;
  if (session !== s || s.phase === "play" || s.phase === "ending") return;
  let module = null;
  try { module = await game.load(); } catch (e) {}
  if (session !== s) return;                       // écran fermé pendant le chargement
  if (!module) { toast(LOAD_ERROR, "bad"); return; }
  if (triesLeft(game) <= 0) {
    toast(NO_TRIES);
    s.stage.close();
    return;
  }

  // L'essai est compté maintenant (impossible de relancer en boucle)
  state[game.tries] = (Number(state[game.tries]) || 0) + 1;
  commit("minigames");
  sfx.tap();

  stopRun(s);
  const scope = s.scope = createScope();
  if (s.pauses.size) scope.pause();
  setPhase(s, "play");
  setHud(s, "");
  render(s.body, "");
  module.start({
    body: s.body,
    scope,
    tryNo: state[game.tries],
    setHud: content => setHud(s, content),
    // Fin de partie : result = { score, label, detail, fail }, affiché après « delay » ms
    done: (result, delay) => finish(s, scope, result, delay),
    // Partie impossible (pas d'images…) : l'essai est rendu
    refund: message => refund(s, scope, message)
  });
}

function refund(s, scope, message) {
  if (session !== s || s.scope !== scope) return;
  const key = s.game.tries;
  state[key] = Math.max(0, (Number(state[key]) || 0) - 1);
  commit("minigames");
  toast(message, "bad");
  s.force = true;
  s.stage.close();
}

// ---------- Fin de partie : médaille, gains, records ----------
function medalFor(game, score) {
  if (!score) return 0;
  const [bronze, silver, gold] = game.tiers;
  if (game.lowerIsBetter) return score <= gold ? 3 : score <= silver ? 2 : score <= bronze ? 1 : 0;
  return score >= gold ? 3 : score >= silver ? 2 : score >= bronze ? 1 : 0;
}
const tierText = (game, level) => `${game.lowerIsBetter ? "≤ " : ""}${game.tiers[level - 1]}${game.unit}`;

function pickMissingCard() {
  const missing = DEX.filter(d => !(state.collection[`${d.id}_N`] > 0));
  if (!missing.length) return null;
  let roll = Math.random();
  let wanted = GIFT_RARITY_ODDS[0][0];
  for (const [rarity, chance] of GIFT_RARITY_ODDS) {
    if (roll < chance) { wanted = rarity; break; }
    roll -= chance;
  }
  // Cette rareté est déjà complète : on descend, puis on monte, jusqu'à trouver une carte manquante
  const order = GIFT_RARITY_ODDS.map(r => r[0]);
  const at = order.indexOf(wanted);
  for (const rarity of [...order.slice(0, at + 1).reverse(), ...order.slice(at + 1)]) {
    const pool = missing.filter(d => d.normalRarity === rarity);
    if (pool.length) return pool[randInt(pool.length)];
  }
  return missing[randInt(missing.length)];
}

// Donne tout de suite ce que la partie rapporte (fermer l'écran ensuite ne fait rien perdre)
function applyResult(game, result) {
  const topics = ["minigames", "goals"];

  // Records
  let record = false;
  let recordText = "";
  if (game.id === "star") {
    if (result.score) {
      // Compte l'étoile attrapée, garde le meilleur temps et l'envoie au classement de la semaine
      record = recordStarTime(result.score);
      recordText = record ? "Nouveau record de la semaine !" : state.starWeek.ms ? `Record de la semaine : ${state.starWeek.ms} ms` : "";
    }
  } else {
    if (result.score > (Number(state.mgBest[game.id]) || 0)) {
      state.mgBest[game.id] = result.score;
      record = true;
    }
    const best = Number(state.mgBest[game.id]) || 0;
    recordText = record ? "Nouveau record !" : best ? `Record : ${fmt(best)}${game.unit}` : "";
  }

  // Médaille et gains
  const medal = medalFor(game, result.score);
  const coins = MG_MEDAL_COINS[medal] || 0;
  const firstGold = medal >= 3 && medalOf(game) < 3;
  const boosters = firstGold ? MG_GOLD_BONUS_BOOSTERS : 0;
  state.mgMedals[game.id] = Math.max(medalOf(game), medal);
  giveReward({ rewardCoins: coins, rewardBoosters: boosters });
  state.mgCoinsToday += coins;
  state.mgBoostersToday += boosters;
  if (coins) topics.push("coins");
  if (boosters) topics.push("boosters");

  let gift = null;
  if (firstGold) {
    const dex = pickMissingCard();
    if (dex) {
      gift = makeCard(dex.id, false);
      addCard(gift);
      topics.push("collection");
    }
  }

  recordMinigamePlayed();
  commit(...topics);
  return { medal, coins, boosters, gift, record, recordText };
}

function finish(s, scope, result, delay = 0) {
  if (session !== s || s.scope !== scope || s.phase !== "play") return;
  setPhase(s, "ending");
  const gains = applyResult(s.game, result);
  s.timer = setTimeout(() => {
    s.timer = 0;
    if (session === s) showResult(s, result, gains);
  }, delay);
}

function showResult(s, result, gains) {
  const game = s.game;
  const left = triesLeft(game);
  stopRun(s);
  setPhase(s, "result");
  setHud(s, "");
  render(s.body, html`
    <div class="mg-result m${gains.medal}">
      <span class="mg-result-rays" aria-hidden="true"></span>
      <div class="mg-result-medal">${medalHTML(gains.medal, "xl")}</div>
      <p class="mg-result-title">${gains.medal ? `Médaille ${MEDAL_NAMES[gains.medal]}` : result.fail || "Pas de médaille cette fois"}</p>
      <p class="mg-result-score">${result.label}</p>
      ${result.detail ? html`<p class="mg-result-detail">${result.detail}</p>` : ""}
      <div class="mg-tiers">${[1, 2, 3].map(level => html`<span class="mg-tier ${gains.medal >= level ? "hit" : ""}">${medalHTML(level, "xs")}${tierText(game, level)}</span>`)}</div>
      <div class="mg-gains">
        <span class="mg-gain ${gains.coins ? "" : "zero"}"><i class="coin" aria-hidden="true"></i>+<b class="mg-gain-n">0</b> pièces</span>
        ${gains.boosters ? html`<span class="mg-gain booster"><i class="pack-ico" aria-hidden="true"></i>+${gains.boosters} booster <em>Défi Or</em></span>` : ""}
      </div>
      ${gains.gift ? html`
      <div class="mg-gift">
        <span class="mg-gift-label">Nouvelle carte pour ton classeur</span>
        <div class="mg-gift-slot">${cardHTML(gains.gift, { mini: true, eager: true })}</div>
      </div>` : ""}
      ${gains.recordText ? html`<p class="mg-record ${gains.record ? "new" : ""}">${gains.record ? icon("trophy") : ""}${gains.recordText}</p>` : ""}
      <div class="mg-result-actions">
        <button class="btn" type="button" data-act="close">Terminer</button>
        ${left > 0 ? html`<button class="btn btn-gold" type="button" data-act="play">Rejouer (${left})</button>` : ""}
      </div>
      <p class="hint">${left > 0 ? `Il te reste ${triesText(left)} aujourd'hui pour ce jeu.` : "Plus d'essais pour ce jeu : reviens demain !"}</p>
    </div>`);

  // Les pièces gagnées défilent jusqu'au total
  const counter = s.body.querySelector(".mg-gain-n");
  if (!gains.coins || REDUCED_MOTION) {
    counter.textContent = gains.coins;
  } else {
    s.timer = setTimeout(() => {
      s.timer = 0;
      const t0 = performance.now();
      const step = now => {
        s.raf = 0;
        if (session !== s || !counter.isConnected) return;
        const p = Math.min(1, (now - t0) / RESULT_COUNT_MS);
        counter.textContent = Math.round(gains.coins * (1 - Math.pow(1 - p, 3)));
        if (p < 1) s.raf = requestAnimationFrame(step);
        else bump(counter.parentElement);
      };
      s.raf = requestAnimationFrame(step);
    }, RESULT_COUNT_DELAY_MS);
  }

  if (gains.medal >= 3) chime([523, 659, 784, 1047], 0.1);
  else if (gains.medal === 2) chime([523, 659, 784], 0.1);
  else if (gains.medal === 1) chime([523, 659], 0.12);
  else chime([392, 330], 0.14, "sine", 0.07);
  if (gains.medal) haptic(40);
}

// ---------- Coffre du jour ----------
async function openChest(s) {
  setPhase(s, "chest");
  setHud(s, "");
  render(s.body, html`<div class="spinner"></div>`);
  let module = null;
  try { module = await CHEST.load(); } catch (e) {}
  if (session !== s) return;
  if (!module) {
    toast(LOAD_ERROR, "bad");
    s.stage.close();
    return;
  }
  s.scope = createScope();
  if (s.pauses.size) s.scope.pause();
  module.start({ body: s.body, scope: s.scope });
}

// ============================================================
// La page
// ============================================================
export const view = {
  topics: ["minigames", "coins"],
  mount(node) {
    root = node;
    render(root, html`
      <div class="page-head">
        <h1 class="page-title" data-jp="遊">Mini-jeux</h1>
        <button class="btn btn-icon mg-sound" type="button" data-act="sound"></button>
      </div>
      <div class="mg-hub"></div>
      <p class="hint mg-reset">Nouveaux essais et nouveau coffre dans <b class="mg-reset-time">${timeToMidnight()}</b>.</p>`);
    on(root, "click", "[data-game]", (e, tile) => openGame(tile.dataset.game));
    on(root, "click", '[data-act="sound"]', () => {
      toggleSound();
      paintSound();
    });
  },
  update() {
    paintHub();
  },
  show() {
    paintSound();     // le son a pu être coupé depuis un autre écran
  },
  hide() {
    // On quitte la page avec un jeu ouvert (changement de compte…) : tout s'arrête proprement
    if (session) {
      session.force = true;
      session.stage.close();
    }
  },
  tick() {
    const time = root.querySelector(".mg-reset-time");
    const text = timeToMidnight();
    if (time.textContent !== text) time.textContent = text;
  }
};
