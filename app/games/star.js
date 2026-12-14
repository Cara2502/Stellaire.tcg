// ============================================================
// Stellaire TCG — Mini-jeu « Étoile Filante » (réflexes)
// Une étoile apparaît au hasard : on la touche le plus vite possible.
// Toucher le ciel avant qu'elle n'apparaisse = faux départ.
// L'étoile est déjà posée (invisible) à sa place dès le début : au
// moment d'apparaître, il n'y a plus rien à calculer, donc aucun retard.
// ============================================================
import { html, render, raw } from "../core/dom.js";
import { MAX_TRIES_PER_DAY } from "../core/config.js";
import { haptic } from "../core/ui.js";
import { rand, beep, chime } from "./common.js";

const STAR_VISIBLE_MS = 1500;      // temps avant que l'étoile ne disparaisse
const STAR_SIZE = 74;
const WAIT_MIN_MS = 1500;          // attente avant l'étoile : entre 1,5 s et 3,7 s
const WAIT_EXTRA_MS = 2200;

// Une étoile dorée à 5 branches (dessin vectoriel)
const STAR_SVG = raw(`<svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="mgStarFill" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#fffbe6"/><stop offset=".55" stop-color="#ffd93b"/><stop offset="1" stop-color="#ff9a2e"/></radialGradient></defs><path d="M50 4l12.6 28.2 30.8 3.1-23 20.7 6.6 30.2L50 70.6 23 86.2l6.6-30.2-23-20.7 30.8-3.1z" fill="url(#mgStarFill)" stroke="#fff6c9" stroke-width="3" stroke-linejoin="round"/></svg>`);

function comment(ms) {
  if (ms < 250) return "Réflexes surhumains !";
  if (ms < 400) return "Éclair !";
  if (ms < 600) return "Bien joué !";
  return "Un peu lent…";
}

export function start(ctx) {
  const { body, scope } = ctx;
  render(body, html`
    <div class="mg-arena mg-star-arena">
      <span class="mg-star-trail" aria-hidden="true"></span>
      <button class="mg-star" type="button" aria-label="Étoile" tabindex="-1"><span class="mg-star-ring"></span>${STAR_SVG}</button>
      <div class="mg-msg"><b class="mg-msg-big">Prépare-toi…</b><span>Touche l'étoile dès qu'elle apparaît</span></div>
    </div>`);
  const arena = body.querySelector(".mg-arena");
  const star = arena.querySelector(".mg-star");
  const trail = arena.querySelector(".mg-star-trail");
  const msg = arena.querySelector(".mg-msg");
  ctx.setHud(html`<span class="mg-chip">Essai ${ctx.tryNo} / ${MAX_TRIES_PER_DAY}</span>`);

  // Place de l'étoile : choisie et appliquée tout de suite (une seule mesure de la zone)
  const margin = STAR_SIZE * 0.7;
  const x = rand(margin, Math.max(margin + 1, arena.clientWidth - margin));
  const y = rand(margin, Math.max(margin + 1, arena.clientHeight - margin));
  arena.style.setProperty("--x", `${Math.round(x)}px`);
  arena.style.setProperty("--y", `${Math.round(y)}px`);

  let phase = "wait";            // wait → live → over
  let appearedAt = 0;
  const startedAt = performance.now();

  const say = (big, small = "", kind = "") => {
    msg.classList.remove("is-off");
    render(msg, html`<b class="mg-msg-big ${kind}">${big}</b>${small ? html`<span>${small}</span>` : ""}`);
  };
  const end = (result, delay) => {
    if (phase === "over") return;
    phase = "over";
    ctx.done(result, delay);
  };

  scope.listen(arena, "pointerdown", e => {
    e.preventDefault();
    if (scope.paused || phase === "over") return;
    const onStar = !!e.target.closest(".mg-star");
    if (phase === "wait") {
      // La 2e tape d'un double appui sur « Jouer » n'est pas un faux départ
      if (performance.now() - startedAt < 350) return;
      // Faux départ : le ciel a été touché avant l'étoile
      arena.classList.add("is-shaking");
      say("Faux départ !", "Il fallait attendre l'étoile.", "bad");
      beep(180, 0.3, "sawtooth", 0.07);
      haptic(80);
      end({ score: 0, label: "Faux départ !", detail: "Attends que l'étoile apparaisse." }, 900);
      return;
    }
    if (!onStar) return;
    // Le temps est celui de l'horloge réelle : une pause ne peut pas le raccourcir
    const ms = Math.max(1, Math.round(performance.now() - appearedAt));
    star.classList.add("is-caught");
    trail.classList.add("is-on");
    say(`${ms} ms`, "", "good");
    chime([880, 1175, 1568], 0.06, "triangle", 0.08);
    haptic(30);
    end({ score: ms, label: `${ms} ms`, detail: comment(ms) }, 650);
  });

  scope.after(700, () => { if (phase === "wait") say("Attends…"); });
  scope.after(WAIT_MIN_MS + Math.random() * WAIT_EXTRA_MS, () => {
    if (phase !== "wait") return;
    msg.classList.add("is-off");
    star.classList.add("is-on");
    phase = "live";
    appearedAt = performance.now();
    beep(1320, 0.08, "square", 0.045);
    scope.after(STAR_VISIBLE_MS, () => {
      if (phase !== "live") return;
      star.classList.add("is-gone");
      say("Trop tard !", "L'étoile filante a disparu.", "bad");
      beep(220, 0.35, "sine", 0.07);
      end({ score: 0, label: "Trop tard !", detail: "L'étoile filante a disparu." }, 900);
    });
  });
}
