// ============================================================
// Stellaire TCG — Mini-jeu « Pluie de Météores » (arcade, 30 secondes)
// Étoiles dorées +1, comètes bleues +3, météores rouges = une vie en moins.
// Tout est dessiné dans un seul canevas. Les astres et leurs traînées
// sont dessinés une fois pour toutes dans de petites images, puis
// simplement recopiés à chaque image : c'est ce qui garde le jeu fluide.
// ============================================================
import { html, render } from "../core/dom.js";
import { REDUCED_MOTION } from "../core/config.js";
import { haptic, bump } from "../core/ui.js";
import { rand, beep, chime, RAIN_DURATION_MS as DURATION_MS, RAIN_LIVES as LIVES, RAIN_MAX_MULT as MAX_MULT } from "./common.js";

const HURRY_MS = 5000;             // la barre du temps devient rouge
const COUNTDOWN_STEP_MS = 700;     // 3, 2, 1, Go !
const MAX_PARTICLES = 140;
const SPRITE_PX = 128;
const TEXT_FONT = '800 20px "Bricolage Grotesque", system-ui, sans-serif';

// ---------- Images préparées (une seule fois pour toutes les parties) ----------
function makeSprite(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  return canvas;
}
function starPath(c, cx, cy, outer, inner, points = 5) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  c.closePath();
}
function glow(c, s, inner, outer) {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
}
// Traînée : pleine à gauche (la tête), transparente à droite
function trailSprite(color) {
  return makeSprite(128, 32, (c, w, h) => {
    const g = c.createLinearGradient(h / 2, 0, w - h / 2, 0);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.strokeStyle = g;
    c.lineWidth = h;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(h / 2, h / 2);
    c.lineTo(w - h / 2, h / 2);
    c.stroke();
  });
}

let sprites = null;
function getSprites() {
  if (sprites) return sprites;
  const S = SPRITE_PX;
  sprites = {
    star: makeSprite(S, S, (c, s) => {
      glow(c, s, "rgba(255,220,120,0.55)", "rgba(255,180,60,0)");
      const f = c.createRadialGradient(s / 2, s * 0.44, 2, s / 2, s / 2, s * 0.3);
      f.addColorStop(0, "#fffbe6"); f.addColorStop(0.55, "#ffd93b"); f.addColorStop(1, "#ff9a2e");
      starPath(c, s / 2, s / 2, s * 0.3, s * 0.13);
      c.fillStyle = f; c.fill();
      c.lineWidth = 3; c.strokeStyle = "#fff6c9"; c.stroke();
    }),
    comet: makeSprite(S, S, (c, s) => {
      glow(c, s, "rgba(120,230,255,0.7)", "rgba(80,180,255,0)");
      const f = c.createRadialGradient(s * 0.45, s * 0.42, 2, s / 2, s / 2, s * 0.22);
      f.addColorStop(0, "#ffffff"); f.addColorStop(0.5, "#9ff0ff"); f.addColorStop(1, "#3aa8ff");
      c.beginPath(); c.arc(s / 2, s / 2, s * 0.2, 0, Math.PI * 2);
      c.fillStyle = f; c.fill();
      starPath(c, s / 2, s / 2, s * 0.36, s * 0.05, 4);
      c.fillStyle = "rgba(220,250,255,0.85)"; c.fill();
    }),
    meteor: makeSprite(S, S, (c, s) => {
      glow(c, s, "rgba(255,80,60,0.55)", "rgba(255,40,40,0)");
      c.beginPath();
      const n = 11;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = s * (0.24 + ((i * 37) % 7) / 100);
        c.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
      }
      c.closePath();
      const f = c.createRadialGradient(s * 0.42, s * 0.4, 2, s / 2, s / 2, s * 0.3);
      f.addColorStop(0, "#ffb08a"); f.addColorStop(0.45, "#e2442f"); f.addColorStop(1, "#5a1010");
      c.fillStyle = f; c.fill();
      c.fillStyle = "rgba(60,10,10,0.55)";
      for (const [x, y, r] of [[0.42, 0.44, 0.05], [0.58, 0.56, 0.04], [0.5, 0.36, 0.03]]) {
        c.beginPath(); c.arc(s * x, s * y, s * r, 0, Math.PI * 2); c.fill();
      }
    }),
    cometTrail: trailSprite("rgba(150,235,255,0.7)"),
    meteorTrail: trailSprite("rgba(255,110,70,0.6)")
  };
  return sprites;
}

// Retire d'une liste les éléments finis, sans fabriquer de nouvelle liste à chaque image
function compact(list, keep) {
  let n = 0;
  for (let i = 0; i < list.length; i++) if (keep(list[i])) list[n++] = list[i];
  list.length = n;
}
const notDone = o => !o.done;
const alive = p => p.life > 0;

export function start(ctx) {
  const { body, scope } = ctx;
  render(body, html`
    <div class="mg-arena mg-rain-arena">
      <canvas class="mg-rain-canvas"></canvas>
      <div class="mg-timebar mg-rain-time"><i></i></div>
      <div class="mg-msg"><b class="mg-msg-big count">3</b></div>
    </div>`);
  const arena = body.querySelector(".mg-arena");
  const canvas = arena.querySelector("canvas");
  const c = canvas.getContext("2d");
  const timeBar = arena.querySelector(".mg-rain-time i");
  const msg = arena.querySelector(".mg-msg");
  const art = getSprites();
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  // Taille et position de la zone : mesurées au début et si l'écran change, jamais pendant le jeu
  let W = 0;
  let H = 0;
  let rect = null;
  const resize = () => {
    rect = arena.getBoundingClientRect();
    W = arena.clientWidth;
    H = arena.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  };
  resize();
  scope.listen(window, "resize", resize);

  const objects = [];
  const particles = [];
  const floaters = [];
  let score = 0;
  let lives = LIVES;
  let streak = 0;
  let bestStreak = 0;
  let caught = 0;
  let started = 0;
  let nextSpawn = 0;
  let running = false;
  let over = false;
  let hurry = false;
  let shake = 0;
  let flash = 0;

  const mult = () => Math.min(MAX_MULT, 1 + Math.floor(streak / 5));

  // ---- Compteurs en haut de l'écran : seuls les textes changent ----
  const hud = ctx.setHud(html`
    <span class="mg-chip gold"><b class="mg-rain-score">0</b> pts</span>
    <span class="mg-chip mg-rain-mult">×1</span>
    <span class="mg-chip mg-lives" role="img">${Array.from({ length: LIVES }, () => html`<i class="on"></i>`)}</span>`);
  const scoreEl = hud.querySelector(".mg-rain-score");
  const multEl = hud.querySelector(".mg-rain-mult");
  const livesEl = hud.querySelector(".mg-lives");
  let shownMult = 1;
  const paintHud = () => {
    scoreEl.textContent = score;
    const m = mult();
    if (m !== shownMult) {
      multEl.textContent = `×${m}`;
      multEl.classList.toggle("hot", m > 1);
      if (m > shownMult) bump(multEl);
      shownMult = m;
    }
    [...livesEl.children].forEach((dot, i) => dot.classList.toggle("on", i < lives));
    livesEl.setAttribute("aria-label", `${lives} vie${lives > 1 ? "s" : ""}`);
  };
  paintHud();

  // ---- Apparitions : de plus en plus vite, de plus en plus de météores ----
  const spawn = elapsed => {
    const p = elapsed / DURATION_MS;
    const r = Math.random();
    const meteorChance = 0.2 + p * 0.12;
    const type = r < 0.08 ? "comet" : r < 0.08 + meteorChance ? "meteor" : "star";
    const size = type === "meteor" ? rand(50, 62) : type === "comet" ? 46 : rand(46, 54);
    const fallMs = (type === "comet" ? 1250 : 2700 - p * 1000) * rand(0.9, 1.1);
    const x = rand(size * 0.6, W - size * 0.6);
    const vx = type === "comet" ? (x < W / 2 ? 1 : -1) * rand(0.04, 0.09) : rand(-0.015, 0.015);
    const vy = (H + size * 2) / fallMs;
    objects.push({
      type, x, y: -size, size, vx, vy,
      rot: Math.random() * 6.3,
      vr: rand(-0.003, 0.003),
      // La traînée part à l'opposé du déplacement
      trail: type === "comet" ? art.cometTrail : type === "meteor" ? art.meteorTrail : null,
      trailAngle: Math.atan2(-vy, -vx),
      trailLen: type === "comet" ? 70 : 44,
      done: false
    });
  };

  const burst = (x, y, color, n = 14) => {
    if (REDUCED_MOTION) return;
    for (let i = 0; i < n && particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = rand(0.08, 0.32);
      particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 1, color, r: rand(1.5, 3.5) });
    }
  };
  const float = (x, y, text, color, life = 1) => floaters.push({ x, y, text, color, life });

  // ---- Une image du jeu ----
  const loop = (now, dt) => {
    const elapsed = now - started;
    if (elapsed >= DURATION_MS) { finish(); return; }
    timeBar.style.transform = `scaleX(${1 - elapsed / DURATION_MS})`;
    if (!hurry && DURATION_MS - elapsed < HURRY_MS) {
      hurry = true;
      arena.classList.add("is-hurry");
    }
    if (now >= nextSpawn) {
      spawn(elapsed);
      nextSpawn = now + (650 - (elapsed / DURATION_MS) * 330) * rand(0.75, 1.25);
    }

    // Déplacements
    let missed = false;
    for (const o of objects) {
      o.y += o.vy * dt;
      o.x += o.vx * dt;
      o.rot += o.vr * dt;
      if (o.type === "comet" && (o.x < -40 || o.x > W + 40)) o.done = true;
      if (o.y - o.size > H) {
        o.done = true;
        if (o.type === "star") missed = true;    // une étoile ratée casse le combo
      }
    }
    compact(objects, notDone);
    if (missed && streak > 0) { streak = 0; paintHud(); }
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.0004 * dt;
      p.life -= dt / 600;
    }
    compact(particles, alive);
    for (const f of floaters) {
      f.y -= 0.05 * dt;
      f.life -= dt / 800;
    }
    compact(floaters, alive);

    // Dessin
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (shake > 0) {
      c.translate(rand(-shake, shake), rand(-shake, shake));
      shake = Math.max(0, shake - dt / 25);
    }
    for (const o of objects) {
      c.save();
      c.translate(o.x, o.y);
      if (o.trail) {
        const w = o.size * 0.32;
        c.rotate(o.trailAngle);
        c.drawImage(o.trail, -w / 2, -w / 2, o.trailLen + w, w);
        c.rotate(o.rot - o.trailAngle);
      } else {
        c.rotate(o.rot);
      }
      const s = o.size * 2.1;
      c.drawImage(art[o.type], -s / 2, -s / 2, s, s);
      c.restore();
    }
    for (const p of particles) {
      c.globalAlpha = Math.max(0, p.life);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    }
    if (floaters.length) {
      c.textAlign = "center";
      c.font = TEXT_FONT;
      for (const f of floaters) {
        c.globalAlpha = Math.max(0, Math.min(1, f.life));
        c.fillStyle = f.color;
        c.fillText(f.text, f.x, f.y);
      }
    }
    c.globalAlpha = 1;
    if (flash > 0) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = `rgba(255,60,80,${flash * 0.35})`;
      c.fillRect(0, 0, W, H);
      flash = Math.max(0, flash - dt / 300);
    }
  };

  // ---- Un toucher ----
  scope.listen(canvas, "pointerdown", e => {
    e.preventDefault();
    if (!running || over || scope.paused) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // L'astre le plus proche du doigt ; à distance égale, une étoile passe avant un météore
    let best = null;
    let bestD = Infinity;
    for (const o of objects) {
      const d = Math.hypot(o.x - x, o.y - y);
      if (d > o.size * 0.62 + 16) continue;
      const weighted = d + (o.type === "meteor" ? 30 : 0);
      if (weighted < bestD) { bestD = weighted; best = o; }
    }
    if (!best) return;
    best.done = true;

    if (best.type === "meteor") {
      lives -= 1;
      streak = 0;
      if (!REDUCED_MOTION) { shake = 9; flash = 1; }
      burst(best.x, best.y, "#ff6a4a", 22);
      float(best.x, best.y, "−1 vie", "#ff6a7a");
      beep(110, 0.35, "sawtooth", 0.09);
      haptic(90);
      paintHud();
      if (lives <= 0) finish();
      return;
    }
    const m = mult();
    const comet = best.type === "comet";
    const points = (comet ? 3 : 1) * m;
    score += points;
    streak += 1;
    caught += 1;
    bestStreak = Math.max(bestStreak, streak);
    burst(best.x, best.y, comet ? "#9ff0ff" : "#ffd93b");
    float(best.x, best.y - 10, `+${points}`, comet ? "#9ff0ff" : "#ffe07a");
    beep(comet ? 1400 : 700 + Math.min(streak, 15) * 40, 0.09, "triangle", 0.06);
    if (streak % 5 === 0 && m < MAX_MULT) {
      float(W / 2, H / 2, `Combo ×${mult()} !`, "#ff9fd0", 1.4);
      chime([784, 988], 0.07);
    }
    paintHud();
  });

  function finish() {
    if (over) return;
    over = true;
    running = false;
    scope.stopLoop();
    render(msg, html`<b class="mg-msg-big">${lives <= 0 ? "Touché !" : "Terminé !"}</b>`);
    msg.classList.remove("is-off");
    ctx.done({
      score,
      label: `${score} pt${score > 1 ? "s" : ""}`,
      detail: `${caught} attrapée${caught > 1 ? "s" : ""} · meilleur combo ${bestStreak}${lives <= 0 ? " · plus de vies" : ""}`
    }, 900);
  }

  // ---- Compte à rebours, puis c'est parti ----
  [3, 2, 1].forEach((n, i) => scope.after(i * COUNTDOWN_STEP_MS, () => {
    render(msg, html`<b class="mg-msg-big count">${n}</b>`);
    beep(520, 0.1, "triangle", 0.06);
  }));
  scope.after(3 * COUNTDOWN_STEP_MS, () => {
    render(msg, html`<b class="mg-msg-big count">Go !</b>`);
    beep(1040, 0.15, "triangle", 0.07);
    running = true;
    started = scope.now();
    nextSpawn = started + 200;
    scope.frame(loop);
    scope.after(500, () => { if (!over) msg.classList.add("is-off"); });
  });
}
