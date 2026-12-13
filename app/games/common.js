// ============================================================
// Stellaire TCG — Outils communs aux mini-jeux
// Hasard, petites mélodies, médailles, et surtout le « chrono » d'une
// partie : il regroupe ses minuteries et son animation pour pouvoir
// tout mettre en pause (onglet caché) ou tout arrêter d'un coup
// (écran fermé), sans rien oublier derrière.
// ============================================================
import { html, icon } from "../core/dom.js";
import { tone } from "../core/sound.js";

// Réglages affichés aussi dans les règles (page Mini-jeux) : un seul endroit pour les changer
export const RAIN_DURATION_MS = 30000;   // Pluie de Météores : durée d'une partie
export const RAIN_LIVES = 3;             // météores touchés avant la fin
export const RAIN_MAX_MULT = 3;          // combo : ×2 à 5 d'affilée, ×3 à 10
export const QUIZ_QUESTIONS = 6;         // Silhouette Mystère : nombre de silhouettes
export const QUIZ_CHOICES = 4;           // noms proposés
export const QUIZ_TIME_MS = 8000;        // temps pour répondre

export const rand = (min, max) => min + Math.random() * (max - min);
export const randInt = n => Math.floor(Math.random() * n);
export function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Temps avant minuit (nouveaux essais, nouveau coffre) : « 5 h 07 » ou « 12 min »
export function timeToMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const ms = next - now;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

// ---------- Sons ----------
export const beep = (f, dur = 0.18, type = "sine", vol = 0.1) => tone({ f, dur, type, vol });
// Suite de notes jouées l'une après l'autre
export function chime(notes, step = 0.09, type = "triangle", vol = 0.09) {
  notes.forEach((f, i) => tone({ f, dur: 0.25, type, vol, delay: i * step }));
}

// ---------- Médailles ----------
export const MEDAL_NAMES = ["Aucune médaille", "Bronze", "Argent", "Or"];
// level : 0 (aucune) à 3 (Or) ; size : "xs", "sm", "" ou "xl"
export function medalHTML(level, size = "") {
  if (!level) return html`<span class="mg-medal m0 ${size}" role="img" aria-label="Aucune médaille"></span>`;
  return html`<span class="mg-medal m${level} ${size}" role="img" aria-label="Médaille ${MEDAL_NAMES[level]}">${icon("star")}</span>`;
}

// ---------- Le chrono d'une partie ----------
// after(ms, fn)  : minuterie (se met en pause avec la partie)
// frame(fn)      : fn(maintenant, écart) à chaque image ; stopLoop() l'arrête
// now()          : temps de jeu écoulé, sans compter les pauses
// listen(…)      : écouteur retiré tout seul à la fin
// pause() / resume() / stop()
export function createScope() {
  const timers = new Map();      // id → { fn, due, handle }
  const cleanups = [];
  let nextId = 0;
  let pausedAt = 0;              // heure du début de la pause (0 = la partie tourne)
  let pausedTotal = 0;
  let stopped = false;
  let rafId = 0;
  let loopFn = null;
  let lastFrame = 0;

  const now = () => (pausedAt || performance.now()) - pausedTotal;

  function arm(id, timer, ms) {
    timer.handle = setTimeout(() => {
      timers.delete(id);
      timer.fn();
    }, Math.max(0, ms));
  }
  function after(ms, fn) {
    if (stopped) return 0;
    const id = ++nextId;
    const timer = { fn, due: now() + ms, handle: 0 };
    timers.set(id, timer);
    if (!pausedAt) arm(id, timer, ms);
    return id;
  }
  function cancel(id) {
    const timer = timers.get(id);
    if (!timer) return;
    clearTimeout(timer.handle);
    timers.delete(id);
  }

  function step() {
    rafId = 0;
    if (stopped || pausedAt || !loopFn) return;
    const t = now();
    // Écart plafonné : après un à-coup, les objets ne « sautent » pas
    const dt = Math.min(50, t - lastFrame);
    lastFrame = t;
    rafId = requestAnimationFrame(step);
    loopFn(t, dt);
  }
  function frame(fn) {
    if (stopped) return;
    loopFn = fn;
    lastFrame = now();
    if (!pausedAt && !rafId) rafId = requestAnimationFrame(step);
  }
  function stopLoop() {
    loopFn = null;
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function pause() {
    if (stopped || pausedAt) return;
    pausedAt = performance.now();
    for (const timer of timers.values()) clearTimeout(timer.handle);
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  function resume() {
    if (stopped || !pausedAt) return;
    pausedTotal += performance.now() - pausedAt;
    pausedAt = 0;
    const t = now();
    for (const [id, timer] of timers) arm(id, timer, timer.due - t);
    if (loopFn) {
      lastFrame = t;
      rafId = requestAnimationFrame(step);
    }
  }

  function listen(target, type, handler, options) {
    if (stopped) return;
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    for (const timer of timers.values()) clearTimeout(timer.handle);
    timers.clear();
    stopLoop();
    for (const clean of cleanups.splice(0)) clean();
  }

  return {
    after, cancel, frame, stopLoop, now, listen, pause, resume, stop,
    get stopped() { return stopped; },
    get paused() { return pausedAt > 0; }
  };
}
