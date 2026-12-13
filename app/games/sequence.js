// ============================================================
// Stellaire TCG — Mini-jeu « Constellation » (mémoire)
// Les astres s'allument dans un ordre : on le refait. À chaque manche
// réussie, la suite gagne un astre. Les traits entre les astres sont
// créés une fois et réutilisés (aucun élément ajouté pendant la partie).
// ============================================================
import { html, render } from "../core/dom.js";
import { REDUCED_MOTION } from "../core/config.js";
import { haptic } from "../core/ui.js";
import { randInt, beep, chime } from "./common.js";

// Place (en % du plateau), couleur et note de chaque astre
const NODES = [
  { x: 22, y: 26, color: "#ffd166", note: 523.25 },
  { x: 52, y: 13, color: "#4fd8ff", note: 587.33 },
  { x: 81, y: 30, color: "#ff5fa8", note: 659.25 },
  { x: 74, y: 66, color: "#36e0a0", note: 783.99 },
  { x: 44, y: 84, color: "#8f7cff", note: 880.0 },
  { x: 17, y: 62, color: "#ff9f43", note: 1046.5 }
];
const START_LENGTH = 3;            // la première suite a 3 astres
const MAX_LENGTH = 12;             // au-delà, la partie est gagnée
const SHOW_LINE = "rgba(207,214,255,0.55)";

export function start(ctx) {
  const { body, scope } = ctx;
  render(body, html`
    <div class="mg-arena mg-seq-arena">
      <div class="mg-seq-board">
        <svg class="mg-seq-lines" viewBox="0 0 100 100" aria-hidden="true">${Array.from({ length: MAX_LENGTH - 1 }, () => html`<line x1="0" y1="0" x2="0" y2="0"></line>`)}</svg>
        ${NODES.map((n, i) => html`<button class="mg-seq-node" type="button" data-i="${i}" style="--x:${n.x}%;--y:${n.y}%;--c:${n.color}" aria-label="Astre ${i + 1}"><b></b><i></i></button>`)}
      </div>
      <p class="mg-seq-status"></p>
    </div>`);
  const board = body.querySelector(".mg-seq-board");
  const status = body.querySelector(".mg-seq-status");
  const nodes = [...board.querySelectorAll(".mg-seq-node")];
  const lines = [...board.querySelectorAll("line")];
  const nodeTimers = nodes.map(() => 0);

  const seq = [];
  let usedLines = 0;
  let pos = 0;
  let accepting = false;
  let completed = 0;               // longueur de la dernière suite réussie
  let over = false;

  const round = () => Math.max(1, seq.length - START_LENGTH + 1);
  const hud = () => ctx.setHud(html`
    <span class="mg-chip">Manche ${round()}</span>
    <span class="mg-chip gold">${completed} astre${completed > 1 ? "s" : ""}</span>`);
  // Un nouvel élément à chaque message : sa petite animation rejoue toute seule
  const say = (text, kind = "") => render(status, html`<b class="${kind}">${text}</b>`);

  const clearLines = () => {
    for (let i = 0; i < usedLines; i++) lines[i].classList.remove("on");
    usedLines = 0;
  };
  const drawLine = (a, b, color) => {
    if (a === b || usedLines >= lines.length) return;
    const line = lines[usedLines++];
    line.setAttribute("x1", NODES[a].x);
    line.setAttribute("y1", NODES[a].y);
    line.setAttribute("x2", NODES[b].x);
    line.setAttribute("y2", NODES[b].y);
    line.setAttribute("stroke", color);
    line.classList.add("on");
  };

  // Allume un astre pendant « ms »
  const light = (i, ms, cls = "is-lit") => {
    const node = nodes[i];
    scope.cancel(nodeTimers[i]);
    node.classList.remove("is-lit", "is-bad", "is-hint");
    node.classList.add(cls);
    nodeTimers[i] = scope.after(ms, () => node.classList.remove(cls));
  };
  // Petit rebond sous le doigt (rejoue même si on touche deux fois le même astre)
  const pulse = node => {
    if (REDUCED_MOTION || !node.animate) return;
    node.animate([{ transform: "scale(1.3)" }, { transform: "scale(1.16)" }], { duration: 200, easing: "ease-out" });
  };

  const playSequence = () => {
    accepting = false;
    board.classList.remove("is-input");
    say("Observe…");
    clearLines();
    hud();
    // De plus en plus rapide au fil des manches
    const step = Math.max(300, 620 - (seq.length - START_LENGTH) * 40);
    seq.forEach((idx, k) => scope.after(500 + k * step, () => {
      light(idx, step * 0.7);
      beep(NODES[idx].note, 0.28, "sine", 0.1);
      if (k > 0) drawLine(seq[k - 1], idx, SHOW_LINE);
    }));
    scope.after(500 + seq.length * step + 150, () => {
      clearLines();
      accepting = true;
      pos = 0;
      board.classList.add("is-input");
      say("À toi !", "go");
    });
  };

  const nextRound = () => {
    const add = seq.length ? 1 : START_LENGTH;
    for (let i = 0; i < add; i++) seq.push(randInt(NODES.length));
    playSequence();
  };

  const end = failed => {
    if (over) return;
    over = true;
    accepting = false;
    ctx.done({
      score: completed,
      label: `${completed} astre${completed > 1 ? "s" : ""}`,
      detail: completed >= MAX_LENGTH ? "Constellation parfaite !" : failed ? `Raté à la manche ${round()}` : "",
      fail: completed ? "" : "Suite ratée"
    }, 1100);
  };

  scope.listen(board, "pointerdown", e => {
    const node = e.target.closest(".mg-seq-node");
    if (!node) return;
    e.preventDefault();
    if (!accepting || over || scope.paused) return;
    const i = Number(node.dataset.i);

    if (i !== seq[pos]) {
      accepting = false;
      light(i, 700, "is-bad");
      light(seq[pos], 900, "is-hint");     // on montre celui qu'il fallait toucher
      say("Raté !", "bad");
      board.classList.add("is-shaking");
      beep(150, 0.4, "sawtooth", 0.08);
      haptic(90);
      end(true);
      return;
    }

    light(i, 260);
    pulse(node);
    beep(NODES[i].note, 0.22, "sine", 0.1);
    if (pos > 0) drawLine(seq[pos - 1], i, NODES[i].color);
    pos += 1;
    if (pos < seq.length) return;

    // Suite entière réussie
    accepting = false;
    completed = seq.length;
    hud();
    board.classList.add("is-win");
    say("Bravo !", "good");
    chime([784, 988, 1175], 0.07, "triangle", 0.07);
    scope.after(700, () => board.classList.remove("is-win"));
    if (completed >= MAX_LENGTH) { end(false); return; }
    scope.after(900, nextRound);
  });

  hud();
  say("Observe…");
  scope.after(300, nextRound);
}
