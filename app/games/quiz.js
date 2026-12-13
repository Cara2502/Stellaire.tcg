// ============================================================
// Stellaire TCG — Mini-jeu « Silhouette Mystère » (quiz)
// 6 silhouettes, 4 noms proposés, 8 secondes par question.
// La silhouette est la vraie illustration, passée en noir par le style.
// L'image en couleurs n'est posée dans la page qu'au moment de la
// réponse. Les 6 images sont demandées dès le début de la partie,
// pour ne pas attendre entre deux questions.
// ============================================================
import { html, render, icon } from "../core/dom.js";
import { TOTAL_DEX } from "../core/config.js";
import { haptic } from "../core/ui.js";
import { DEX, artUrl, fallbackUrl } from "../data/dex.js";
import { randInt, shuffle, beep, chime, QUIZ_QUESTIONS as QUESTIONS, QUIZ_CHOICES as CHOICES, QUIZ_TIME_MS as TIME_MS } from "./common.js";

const NEXT_DELAY_MS = 1400;        // pause sur la réponse avant la question suivante
const HURRY_AT = 0.7;              // la barre du temps devient rouge
const IMAGE_TIMEOUT_MS = 5000;
const MAX_LOAD_FAILS = 4;          // au-delà : pas de réseau, l'essai est rendu

// On pioche surtout dans les premières générations (les plus connues)
function pickId(exclude) {
  for (let tries = 0; tries < 50; tries++) {
    const r = Math.random();
    const id = r < 0.55 ? 1 + randInt(251)
      : r < 0.8 ? 252 + randInt(242)
      : 494 + randInt(TOTAL_DEX - 493);
    if (!exclude.has(id)) return id;
  }
  return 1 + randInt(TOTAL_DEX);
}
const nameOf = id => DEX[id - 1].name;

// « keep » garde les images en mémoire jusqu'à la fin de la partie (affichage immédiat)
function loadImage(url, keep) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    keep.push(img);
    const timer = setTimeout(() => reject(new Error("timeout")), IMAGE_TIMEOUT_MS);
    img.onload = () => { clearTimeout(timer); resolve(url); };
    img.onerror = () => { clearTimeout(timer); reject(new Error("load")); };
    img.src = url;
  });
}
// Renvoie l'adresse qui a marché (illustration, sinon image de secours), ou null
const loadArt = (id, keep) => loadImage(artUrl(id, false), keep).catch(() => loadImage(fallbackUrl(id), keep)).catch(() => null);

export function start(ctx) {
  const { body, scope } = ctx;
  render(body, html`
    <div class="mg-arena mg-quiz-arena">
      <div class="mg-quiz-steps">${Array.from({ length: QUESTIONS }, () => html`<i></i>`)}</div>
      <div class="mg-quiz-stage">
        <span class="mg-quiz-halo" aria-hidden="true"></span>
        <img class="mg-quiz-sil" alt="Silhouette mystère" draggable="false">
        <img class="mg-quiz-art" alt="" draggable="false">
        <b class="mg-quiz-name"></b>
        <span class="mg-quiz-loading">Chargement…</span>
      </div>
      <div class="mg-timebar mg-quiz-timer"><i></i></div>
      <div class="mg-quiz-answers"></div>
    </div>`);
  const stage = body.querySelector(".mg-quiz-stage");
  const sil = body.querySelector(".mg-quiz-sil");
  const art = body.querySelector(".mg-quiz-art");
  const nameEl = body.querySelector(".mg-quiz-name");
  const loading = body.querySelector(".mg-quiz-loading");
  const timer = body.querySelector(".mg-quiz-timer");
  const timerBar = timer.firstElementChild;
  const answers = body.querySelector(".mg-quiz-answers");
  const steps = [...body.querySelectorAll(".mg-quiz-steps i")];

  const used = new Set();
  const images = [];
  const prepare = () => {
    const id = pickId(used);
    used.add(id);
    return { id, ready: loadArt(id, images) };
  };
  const queue = Array.from({ length: QUESTIONS }, prepare);

  let q = 0;
  let right = 0;
  let fails = 0;
  let over = false;
  let answering = false;
  let current = null;              // { id, url } de la question affichée

  const hud = () => ctx.setHud(html`
    <span class="mg-chip">${Math.min(q + 1, QUESTIONS)} / ${QUESTIONS}</span>
    <span class="mg-chip gold">${icon("check")}${right}</span>`);

  const end = () => {
    if (over) return;
    over = true;
    scope.stopLoop();
    ctx.done({
      score: right,
      label: `${right} / ${QUESTIONS}`,
      detail: right === QUESTIONS ? "Sans faute, vrai Maître Pokémon !" : right >= 4 ? "Belle culture Pokémon !" : "",
      fail: right ? "" : "Aucune bonne réponse"
    }, 600);
  };

  async function ask() {
    if (over || scope.stopped) return;
    if (q >= QUESTIONS) { end(); return; }
    hud();
    answering = false;
    stage.classList.remove("is-revealed", "is-right", "is-wrong");
    sil.classList.remove("is-on");
    art.removeAttribute("src");
    nameEl.textContent = "";
    render(answers, "");
    timerBar.style.transform = "scaleX(1)";
    timer.classList.remove("is-hurry");
    loading.classList.add("is-on");

    // L'image de cette question (déjà demandée) ; si elle ne vient pas, on change de Pokémon
    let item = queue[q];
    let url = await item.ready;
    while (!url) {
      if (over || scope.stopped) return;
      fails += 1;
      if (fails >= MAX_LOAD_FAILS) {
        over = true;
        ctx.refund("Images indisponibles (connexion ?). Ton essai t'est rendu.");
        return;
      }
      item = prepare();
      url = await item.ready;
    }
    if (over || scope.stopped) return;
    sil.src = url;
    // On attend que l'image soit prête à s'afficher : pas d'ancienne silhouette qui traîne
    if (sil.decode) await sil.decode().catch(() => {});
    if (over || scope.stopped) return;
    current = { id: item.id, url };
    loading.classList.remove("is-on");
    sil.classList.add("is-on");

    // 4 choix : la bonne réponse et 3 autres noms
    const choices = new Set([item.id]);
    while (choices.size < CHOICES) {
      const other = pickId(choices);
      if (nameOf(other) !== nameOf(item.id)) choices.add(other);
    }
    render(answers, shuffle([...choices]).map(id => html`<button class="mg-quiz-btn" type="button" data-id="${id}">${nameOf(id)}</button>`));
    answering = true;

    const t0 = scope.now();
    let hurry = false;
    scope.frame(now => {
      const p = (now - t0) / TIME_MS;
      timerBar.style.transform = `scaleX(${Math.max(0, 1 - p)})`;
      if (!hurry && p > HURRY_AT) { hurry = true; timer.classList.add("is-hurry"); }
      if (p >= 1) answer(null);
    });
  }

  // btn = le bouton touché, ou null si le temps est écoulé
  function answer(btn) {
    if (!answering || over) return;
    answering = false;
    scope.stopLoop();
    const { id, url } = current;
    const ok = !!btn && Number(btn.dataset.id) === id;
    for (const b of answers.children) {
      b.disabled = true;
      if (Number(b.dataset.id) === id) b.classList.add("is-right");
    }
    if (btn && !ok) btn.classList.add("is-wrong");
    art.src = url;
    stage.classList.add("is-revealed", ok ? "is-right" : "is-wrong");
    nameEl.textContent = btn ? nameOf(id) : `Temps écoulé : ${nameOf(id)}`;
    steps[q].classList.add(ok ? "ok" : "ko");
    if (ok) {
      right += 1;
      chime([660, 880], 0.07, "triangle", 0.08);
      haptic(20);
    } else {
      beep(200, 0.3, "sawtooth", 0.06);
    }
    q += 1;
    hud();
    scope.after(NEXT_DELAY_MS, ask);
  }

  scope.listen(answers, "click", e => {
    const btn = e.target.closest(".mg-quiz-btn");
    if (btn && !scope.paused) answer(btn);
  });

  hud();
  ask();
}
