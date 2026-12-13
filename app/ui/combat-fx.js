// ============================================================
// Stellaire TCG — Effets visuels des combats (moteur de particules)
//
// Tous les effets (attaques par type, impacts, soins, statuts, K.O.,
// Frappe Stellaire) sont dessinés sur UN SEUL <canvas> posé sur le
// terrain. C'est beaucoup plus fluide que des centaines de petits
// éléments HTML : une seule image redessinée à chaque rafraîchissement
// d'écran, et le moteur s'arrête tout seul dès qu'il n'y a plus rien
// à animer (aucune batterie consommée entre deux attaques).
//
// Les coordonnées sont celles du terrain (.cb-field) : le canvas
// déborde un peu au-dessus pour les effets qui montent vers le score.
// ============================================================
import { REDUCED_MOTION } from "../core/config.js";

// host : l'élément qui reçoit le canvas ; getSpeed : () => 1 ou 2 (vitesse choisie par le joueur)
export function createCombatFx(host, getSpeed = () => 1) {
  const OFF_TOP = 170;    // le canvas dépasse de 170 px au-dessus du terrain
  const OFF_BOTTOM = 40;
  const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 2;
  const timers = new Set();
  const MAX_PARTS = lowEnd ? 260 : 460;
  const TAU = Math.PI * 2;
  const SCALE = 1.45;

  let cv = null;
  let ctx = null;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let raf = 0;
  let inFrame = false;
  let last = 0;
  let ro = null;
  const parts = [];
  const tasks = [];
  const glowCache = new Map();
  const softCache = new Map();

  const R = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  const speed = () => Math.max(0.5, Number(getSpeed()) || 1);
  // Moins de particules si l'utilisateur préfère moins d'animations ou si le téléphone est modeste
  const density = () => (REDUCED_MOTION ? 0.3 : lowEnd ? 0.7 : 1);

  // Couleurs de chaque élément (foncée, principale, claire)
  const PAL = {
    "Feu": ["#ff3d1f", "#ff8a2b", "#ffd166"],
    "Eau": ["#1f6bff", "#4ea8ff", "#b5e6ff"],
    "Plante": ["#27b350", "#52d67a", "#c4f57a"],
    "Électrik": ["#ffcf1f", "#fff27a", "#8fdcff"],
    "Glace": ["#4cc3ff", "#8ce8ff", "#ecfdff"],
    "Combat": ["#e0473b", "#ff9a4a", "#fff1d6"],
    "Poison": ["#8a2fd0", "#b866e8", "#e0a8ff"],
    "Sol": ["#8a5e2a", "#d19a4a", "#f0d08a"],
    "Vol": ["#7f9cff", "#c8d8ff", "#ffffff"],
    "Psy": ["#ff2f8f", "#ff6fb0", "#ffc2e2"],
    "Insecte": ["#7fb515", "#a8d13c", "#e8ff8a"],
    "Roche": ["#6e5636", "#b08f5c", "#e0c895"],
    "Spectre": ["#4a2fa8", "#8a72d8", "#d4c6ff"],
    "Dragon": ["#4b3bff", "#8a6bff", "#ff6b9a"],
    "Ténèbres": ["#2a1838", "#6a3f6a", "#ff4f6a"],
    "Acier": ["#8fa8c2", "#d4e2f2", "#ffffff"],
    "Fée": ["#ff6ec7", "#ffa6e4", "#fff3b0"],
    "Normal": ["#c9c2a6", "#f2eedc", "#ffffff"]
  };
  const pal = type => PAL[type] || PAL.Normal;

  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // Halo lumineux pré-dessiné (bien plus rapide que les ombres floues du canvas)
  function glowSprite(color) {
    let s = glowCache.get(color);
    if (s) return s;
    s = document.createElement("canvas");
    s.width = s.height = 64;
    const g = s.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.16, rgba(color, 1));
    grd.addColorStop(0.42, rgba(color, 0.42));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    glowCache.set(color, s);
    return s;
  }
  // Nuage doux (fumée, poussière, ombre) sans cœur blanc
  function softSprite(color) {
    let s = softCache.get(color);
    if (s) return s;
    s = document.createElement("canvas");
    s.width = s.height = 64;
    const g = s.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, rgba(color, 0.9));
    grd.addColorStop(0.5, rgba(color, 0.45));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    softCache.set(color, s);
    return s;
  }

  // ---------- Canvas ----------
  // Minuterie suivie : annulée d'un coup quand le combat se ferme
  function later(fn, ms) {
    const id = setTimeout(() => { timers.delete(id); if (cv) fn(); }, ms);
    timers.add(id);
  }
  function resize() {
    if (!cv) return;
    dpr = Math.min(devicePixelRatio || 1, lowEnd ? 1.5 : 2);
    W = cv.clientWidth;
    H = cv.clientHeight;
    cv.width = Math.max(1, Math.round(W * dpr));
    cv.height = Math.max(1, Math.round(H * dpr));
  }
  // Fermeture du combat : plus aucune image, minuterie ni particule
  function destroy() {
    parts.length = 0;
    const waiting = tasks.splice(0);
    for (const t of waiting) t.done();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (ro) { ro.disconnect(); ro = null; }
    if (cv) cv.remove();
    cv = null;
    ctx = null;
    glowCache.clear();
    softCache.clear();
  }

  // ---------- Particules ----------
  function add(o) {
    if (!cv) return null;
    const p = Object.assign({
      kind: "glow", x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, drag: 0, age: 0, life: 0.5,
      size: 6, size1: null, color: "#ffffff", alpha: 1, add: true, rot: 0, vr: 0, w: 2,
      fadeIn: 0, fadeAt: 0.4, swirl: 0, sf: 10, ph: Math.random() * TAU
    }, o);
    if (p.size1 == null) p.size1 = p.size * 0.3;
    // Tout est un peu plus grand sur grand écran, et toujours bien visible sur téléphone
    p.size *= SCALE;
    p.size1 *= SCALE;
    p.w *= SCALE;
    if (parts.length >= MAX_PARTS) parts[(Math.random() * parts.length) | 0] = p;
    else parts.push(p);
    kick();
    return p;
  }
  // Tâche animée (durée en ms à vitesse normale) ; renvoie une promesse
  function run(ms, fn) {
    if (!cv) return Promise.resolve();
    return new Promise(done => {
      tasks.push({ el: 0, dur: Math.max(1, ms), fn, done });
      kick();
    });
  }
  // Nombre de particules à créer cette image (indépendant du nombre d'images par seconde)
  const rate = (perSec, dt) => {
    const n = perSec * density() * dt;
    return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
  };

  function kick() {
    if (!raf && !inFrame && cv) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  function frame(t) {
    raf = 0;
    if (!cv || !cv.isConnected) {
      // Le terrain a disparu : on libère ceux qui attendaient la fin d'un effet
      parts.length = 0;
      for (const k of tasks.splice(0)) k.done();
      return;
    }
    inFrame = true;
    const dt = last ? Math.min(0.05, (t - last) / 1000) * speed() : 0;
    last = t;
    for (let i = tasks.length - 1; i >= 0; i--) {
      const k = tasks[i];
      k.el += dt * 1000;
      const p = Math.min(1, k.el / k.dur);
      try { k.fn(p, dt); } catch (e) { k.el = k.dur; }
      if (k.el >= k.dur) { tasks.splice(i, 1); k.done(); }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.translate(0, OFF_TOP);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        parts[i] = parts[parts.length - 1];
        parts.pop();
        continue;
      }
      if (p.swirl) {
        p.vx += Math.cos(p.age * p.sf + p.ph) * p.swirl * dt;
        p.vy += Math.sin(p.age * p.sf + p.ph) * p.swirl * dt;
      }
      p.vx += p.ax * dt;
      p.vy += p.ay * dt;
      if (p.drag) {
        const d = Math.pow(p.drag, dt);
        p.vx *= d;
        p.vy *= d;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      draw(p, p.age / p.life);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    inFrame = false;
    if (parts.length || tasks.length) raf = requestAnimationFrame(frame);
    else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
    }
  }

  function draw(p, k) {
    let a = p.alpha;
    if (p.fadeIn && k < p.fadeIn) a *= k / p.fadeIn;
    if (k > p.fadeAt) a *= 1 - (k - p.fadeAt) / (1 - p.fadeAt);
    if (a <= 0.01) return;
    const s = p.size + (p.size1 - p.size) * k;
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = p.add ? "lighter" : "source-over";
    switch (p.kind) {
      case "glow":
        ctx.drawImage(glowSprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
        break;
      case "soft":
        ctx.drawImage(softSprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
        break;
      case "spark": {
        const L = p.len || 0.05;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.5, p.w * (1 - k * 0.7));
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * L, p.y - p.vy * L);
        ctx.stroke();
        break;
      }
      case "ring":
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.5, p.w * (1 - k));
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, s), 0, TAU);
        ctx.stroke();
        break;
      case "leaf":
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(p.age * 9 + p.ph))); // la feuille tourne sur elle-même
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.quadraticCurveTo(0, -s * 0.7, s, 0);
        ctx.quadraticCurveTo(0, s * 0.7, -s, 0);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-s * 0.8, 0);
        ctx.lineTo(s * 0.8, 0);
        ctx.stroke();
        ctx.restore();
        break;
      case "shard":
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.32, 0);
        ctx.lineTo(0, s * 0.7);
        ctx.lineTo(-s * 0.32, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.85);
        ctx.lineTo(s * 0.12, 0);
        ctx.lineTo(-s * 0.08, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        break;
      case "rock": {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const pts = p.pts || (p.pts = Array.from({ length: 6 }, () => R(0.7, 1.1)));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        pts.forEach((r, i) => {
          const an = (i / pts.length) * TAU;
          if (i === 0) ctx.moveTo(Math.cos(an) * s * r, Math.sin(an) * s * r);
          else ctx.lineTo(Math.cos(an) * s * r, Math.sin(an) * s * r);
        });
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.beginPath();
        ctx.arc(-s * 0.25, -s * 0.25, s * 0.35, 0, TAU);
        ctx.fill();
        ctx.restore();
        break;
      }
      case "star": {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? s : s * 0.28;
          const an = (i / 8) * TAU;
          if (i === 0) ctx.moveTo(Math.cos(an) * r, Math.sin(an) * r);
          else ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        break;
      }
      case "bubble":
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.beginPath();
        ctx.arc(p.x - s * 0.35, p.y - s * 0.35, Math.max(0.6, s * 0.22), 0, TAU);
        ctx.fill();
        break;
      case "plus":
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, s * 0.35);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.x - s, p.y);
        ctx.lineTo(p.x + s, p.y);
        ctx.moveTo(p.x, p.y - s);
        ctx.lineTo(p.x, p.y + s);
        ctx.stroke();
        break;
      case "bolt": {
        // Éclair en zigzag, redessiné au hasard à chaque image : il crépite
        const dx = p.x2 - p.x;
        const dy = p.y2 - p.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const n = Math.max(5, Math.round(len / 16));
        const jit = p.jit || 14;
        const pts = [[p.x, p.y]];
        for (let i = 1; i < n; i++) {
          const o = (Math.random() - 0.5) * 2 * jit;
          pts.push([p.x + (dx * i) / n + nx * o, p.y + (dy * i) / n + ny * o]);
        }
        pts.push([p.x2, p.y2]);
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        for (const [wid, col, al] of [[p.w * 3.2, p.color, 0.35], [p.w, p.color, 0.9], [p.w * 0.4, "#ffffff", 1]]) {
          ctx.globalAlpha = a * al;
          ctx.strokeStyle = col;
          ctx.lineWidth = wid;
          ctx.beginPath();
          pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        }
        break;
      }
      case "slash": {
        // Coup de griffe : un croissant qui se trace très vite
        const span = p.span || 2.2;
        const grow = Math.min(1, k * 3);
        ctx.strokeStyle = p.color;
        ctx.lineCap = "round";
        ctx.lineWidth = Math.max(1, p.w * (1 - k));
        const ccw = span < 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, p.rot, p.rot + span * grow, ccw);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(0.5, p.w * 0.35 * (1 - k));
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, p.rot + span * grow * 0.2, p.rot + span * grow * 0.9, ccw);
        ctx.stroke();
        break;
      }
      case "beam": {
        const pulse = Math.sin(Math.PI * Math.min(1, k * 1.4));
        ctx.lineCap = "round";
        for (const [wid, col, al] of [[p.w * 1.8, p.color, 0.35], [p.w, p.color, 0.85], [p.w * 0.35, "#ffffff", 1]]) {
          ctx.globalAlpha = a * al;
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(0.5, wid * pulse);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x2, p.y2);
          ctx.stroke();
        }
        break;
      }
      default:
        break;
    }
  }

  // ---------- Briques d'effets ----------
  const ease = p => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
  const arcPoint = (from, to, t, h) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - h * 4 * t * (1 - t) });

  // Explosion de particules autour d'un point
  function burst(x, y, o) {
    const n = Math.max(1, Math.round((o.n || 12) * density()));
    for (let i = 0; i < n; i++) {
      const an = o.angle != null ? o.angle + R(-1, 1) * (o.cone || Math.PI) : R(0, TAU);
      const sp = R(o.speed * 0.35, o.speed);
      add({
        kind: o.kind || "glow", x: x + R(-1, 1) * (o.jitter || 0), y: y + R(-1, 1) * (o.jitter || 0),
        vx: Math.cos(an) * sp, vy: Math.sin(an) * sp + (o.up ? -R(0, o.up) : 0),
        ay: o.grav || 0, drag: o.drag == null ? 0.08 : o.drag,
        life: R(o.life * 0.6, o.life), size: R(o.size * 0.5, o.size), size1: o.size1,
        color: Array.isArray(o.color) ? pick(o.color) : o.color, add: o.add !== false,
        rot: R(0, TAU), vr: o.spin ? R(-o.spin, o.spin) : 0, w: o.w || 2, len: o.len,
        fadeAt: o.fadeAt == null ? 0.4 : o.fadeAt, alpha: o.alpha == null ? 1 : o.alpha, swirl: o.swirl || 0
      });
    }
  }

  // Onde de choc
  function ring(x, y, color, r0, r1, life, w) {
    add({ kind: "ring", x, y, size: r0, size1: r1, color, life: life || 0.4, w: w || 4, fadeAt: 0.2 });
  }

  // Salve : des projectiles partent l'un après l'autre et arrivent tous sur la cible à la fin
  function volley(ms, from, to, count, make, opts = {}) {
    const n = Math.max(2, Math.round(count * density()));
    let launched = 0;
    const until = opts.until || 0.65;
    return run(ms, p => {
      while (launched < n * Math.min(1, p / until) && launched < n) {
        launched++;
        const remain = Math.max(0.06, (ms * (1 - p)) / 1000);
        const sx = (opts.start ? opts.start.x : from.x) + R(-1, 1) * (opts.spreadFrom || 10);
        const sy = (opts.start ? opts.start.y : from.y) + R(-1, 1) * (opts.spreadFrom || 10);
        const tx = to.x + R(-1, 1) * (opts.spreadTo || 14);
        const ty = to.y + R(-1, 1) * (opts.spreadTo || 14);
        const q = make();
        q.x = sx;
        q.y = sy;
        q.vx = (tx - sx) / remain;
        q.vy = (ty - sy) / remain;
        q.life = remain + 0.02;
        q.fadeAt = 0.92;
        if (q.align) q.rot = Math.atan2(q.vy, q.vx) + Math.PI / 2;
        add(q);
      }
    });
  }

  // Charge avant une grosse attaque : l'énergie converge vers le Pokémon
  function charge(type, at, ms) {
    const c = pal(type);
    const dur = ms || 480;
    ring(at.x, at.y, c[1], 70, 8, dur / 1000, 3);
    return run(dur, (p, dt) => {
      for (let i = rate(70, dt); i > 0; i--) {
        const an = R(0, TAU);
        const r = R(55, 95);
        const t = R(0.25, 0.4);
        add({ x: at.x + Math.cos(an) * r, y: at.y + Math.sin(an) * r, vx: -Math.cos(an) * r / t, vy: -Math.sin(an) * r / t, life: t, size: R(3, 6), size1: 1, color: pick(c), fadeIn: 0.3, fadeAt: 0.7 });
      }
      if (Math.random() < dt * 6) add({ x: at.x, y: at.y, size: 18 + 26 * p, size1: 30 + 30 * p, color: c[1], life: 0.18, alpha: 0.55 });
    });
  }

  // Comète : une boule d'énergie avec une traînée lumineuse
  function comet(ms, from, to, h, color, size, trail) {
    return run(ms, (p, dt) => {
      const pt = arcPoint(from, to, ease(p), h);
      add({ x: pt.x, y: pt.y, size, size1: size * 0.8, color, life: 0.06 });
      for (let i = rate(110, dt); i > 0; i--) add({ x: pt.x + R(-3, 3), y: pt.y + R(-3, 3), size: size * 0.6, size1: 0.5, color: trail || color, life: 0.28, fadeAt: 0.1, alpha: 0.6 });
    });
  }

  // ---------- Attaques, une mise en scène par type ----------
  function attack(type, from, to, heavy) {
    const c = pal(type);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const travel = (ms, h, step) => run(ms, (p, dt) => {
      const e = ease(p);
      const pt = arcPoint(from, to, e, h);
      step(pt.x, pt.y, p, dt);
    });

    switch (type) {
      case "Feu":
        return travel(heavy ? 560 : 400, heavy ? 55 : 35, (x, y, p, dt) => {
          add({ x, y, size: heavy ? 26 : 17, size1: heavy ? 22 : 14, color: c[1], life: 0.06, fadeAt: 0.5 });
          if (heavy) for (const sgn of [1, -1]) {
            const o = Math.sin(p * 18) * 14 * sgn;
            add({ x: x + nx * o, y: y + ny * o, size: 10, size1: 3, color: c[0], life: 0.25 });
          }
          for (let i = rate(heavy ? 200 : 120, dt); i > 0; i--) add({ x: x + R(-6, 6), y: y + R(-6, 6), vx: -ux * R(20, 80) + R(-30, 30), vy: -uy * R(20, 80) - R(20, 70), ay: -80, life: R(0.3, 0.6), size: R(3, 8), size1: 0.5, color: pick(c) });
          for (let i = rate(heavy ? 30 : 16, dt); i > 0; i--) add({ kind: "soft", add: false, x, y, vx: R(-15, 15), vy: -R(20, 50), life: R(0.5, 0.8), size: R(6, 10), size1: 20, color: "#2a1a18", alpha: 0.35 });
        });

      case "Eau":
        return travel(heavy ? 520 : 380, 12, (x, y, p, dt) => {
          const streams = heavy ? [-14, 0, 14] : [0];
          for (const off of streams) {
            const o = off + Math.sin(p * 20 + off) * (heavy ? 6 : 3);
            const px = x + nx * o;
            const py = y + ny * o;
            add({ x: px, y: py, size: heavy ? 13 : 11, size1: 8, color: c[1], life: 0.06 });
            for (let i = rate(heavy ? 90 : 140, dt); i > 0; i--) add({ x: px, y: py, vx: ux * R(-40, 60) + R(-35, 35), vy: uy * R(-40, 60) + R(-35, 35), ay: 120, life: R(0.25, 0.45), size: R(2.5, 6), size1: 1, color: pick(c) });
          }
          for (let i = rate(18, dt); i > 0; i--) add({ kind: "bubble", add: false, x: x + R(-10, 10), y: y + R(-10, 10), vy: -R(20, 50), vx: R(-10, 10), life: R(0.4, 0.7), size: R(2, 4.5), size1: 3, color: c[2], alpha: 0.85 });
        });

      case "Plante":
        run(heavy ? 600 : 420, (p, dt) => {
          for (let i = rate(40, dt); i > 0; i--) add({ x: from.x + R(-20, 20), y: from.y + R(-20, 20), vx: R(-20, 20), vy: -R(10, 40), life: R(0.5, 0.9), size: R(2, 4), size1: 1, color: c[2] });
        });
        comet(heavy ? 600 : 420, from, to, 20, c[1], heavy ? 12 : 8, c[0]);
        return volley(heavy ? 600 : 420, from, to, heavy ? 22 : 12, () => ({ kind: "leaf", add: false, size: R(5, 8), size1: 5, color: pick([c[0], c[1], c[1], c[2]]), vr: R(-14, 14), swirl: heavy ? 220 : 120, sf: R(8, 14) }), { spreadFrom: 18, spreadTo: 18 });

      case "Électrik": {
        const ms = heavy ? 560 : 380;
        burst(from.x, from.y, { n: 10, speed: 160, life: 0.35, size: 4, kind: "spark", color: c, w: 2, len: 0.05 });
        return run(ms, (p, dt) => {
          if (p > 0.25 && Math.random() < dt * 30) {
            add({ kind: "bolt", x: from.x, y: from.y, x2: to.x + R(-8, 8), y2: to.y + R(-8, 8), w: heavy ? 4 : 3, jit: heavy ? 20 : 13, color: c[0], life: 0.08, fadeAt: 0.6 });
            if (heavy) add({ kind: "bolt", x: to.x + R(-40, 40), y: -OFF_TOP + 10, x2: to.x + R(-6, 6), y2: to.y, w: 4.5, jit: 26, color: c[2], life: 0.08, fadeAt: 0.6 });
          }
          for (let i = rate(heavy ? 70 : 40, dt); i > 0; i--) {
            const t = Math.random();
            add({ kind: "spark", x: from.x + dx * t, y: from.y + dy * t, vx: R(-200, 200), vy: R(-200, 200), life: R(0.1, 0.25), w: 1.8, len: 0.04, color: pick(c) });
          }
        });
      }

      case "Glace":
        run(heavy ? 560 : 400, (p, dt) => {
          for (let i = rate(heavy ? 60 : 35, dt); i > 0; i--) {
            const pt = arcPoint(from, to, Math.random() * ease(p), 10);
            add({ x: pt.x + R(-12, 12), y: pt.y + R(-12, 12), vx: R(-15, 15), vy: R(5, 25), life: R(0.5, 0.9), size: R(2, 4), size1: 1, color: c[2] });
          }
        });
        comet(heavy ? 560 : 400, from, to, 10, c[1], heavy ? 13 : 9, c[0]);
        return volley(heavy ? 560 : 400, from, to, heavy ? 18 : 10, () => ({ kind: "shard", add: true, size: R(6, heavy ? 12 : 9), size1: 6, color: pick(c), align: true }), { spreadFrom: 14, spreadTo: 16 });

      case "Combat":
        ring(from.x, from.y, c[1], 10, 46, 0.3, 4);
        return travel(heavy ? 400 : 280, 0, (x, y, p, dt) => {
          add({ x, y, size: heavy ? 24 : 16, size1: 14, color: c[1], life: 0.05 });
          for (let i = rate(160, dt); i > 0; i--) add({ kind: "spark", x: x + nx * R(-14, 14), y: y + ny * R(-14, 14), vx: ux * R(500, 900), vy: uy * R(500, 900), life: R(0.08, 0.16), w: 2, len: 0.03, color: pick(c) });
          if (heavy && Math.random() < dt * 14) ring(x, y, c[2], 6, 28, 0.25, 3);
        });

      case "Poison":
        return travel(heavy ? 600 : 440, heavy ? 95 : 70, (x, y, p, dt) => {
          add({ x, y, size: heavy ? 22 : 15, size1: 12, color: c[1], life: 0.06 });
          add({ kind: "soft", add: false, x, y, size: heavy ? 14 : 10, size1: 8, color: c[0], life: 0.06, alpha: 0.7 });
          for (let i = rate(heavy ? 50 : 30, dt); i > 0; i--) add({ kind: "bubble", add: false, x: x + R(-8, 8), y: y + R(-6, 6), vx: R(-20, 20), vy: R(20, 60), ay: 300, life: R(0.4, 0.6), size: R(2, 5), size1: 2, color: pick(c) });
          for (let i = rate(25, dt); i > 0; i--) add({ kind: "soft", x, y, vx: R(-20, 20), vy: R(-20, 10), life: R(0.4, 0.7), size: 8, size1: 18, color: c[0], alpha: 0.45 });
        });

      case "Sol": {
        const ms = heavy ? 560 : 420;
        const gy = Math.max(from.y, to.y);
        add({ kind: "beam", x: from.x, y: gy + 20, x2: to.x, y2: to.y + 20, w: heavy ? 7 : 4, color: c[1], life: ms / 1000 + 0.2, fadeAt: 0.6, alpha: 0.7 });
        return run(ms, (p, dt) => {
          const x = from.x + dx * p;
          const y = from.y + (gy - from.y) * Math.min(1, p * 2) + (to.y - gy) * Math.max(0, p * 2 - 1);
          for (let i = rate(heavy ? 50 : 30, dt); i > 0; i--) add({ kind: "rock", add: false, x: x + R(-10, 10), y: y + R(-4, 8), vx: R(-60, 60), vy: -R(120, heavy ? 300 : 220), ay: 800, life: R(0.45, 0.7), size: R(3.5, heavy ? 9 : 6.5), size1: 2.5, color: pick([c[0], c[1], "#5a4128"]), vr: R(-10, 10), fadeAt: 0.7 });
          for (let i = rate(40, dt); i > 0; i--) add({ kind: "soft", add: false, x: x + R(-12, 12), y: y + R(-4, 6), vx: R(-20, 20), vy: -R(10, 40), life: R(0.5, 0.8), size: R(6, 10), size1: 22, color: c[1], alpha: 0.4 });
        });
      }

      case "Vol": {
        const ms = heavy ? 520 : 380;
        run(ms, (p, dt) => {
          for (let i = rate(heavy ? 150 : 90, dt); i > 0; i--) {
            const t = R(0, 0.3);
            add({ kind: "spark", add: true, x: from.x + dx * t + nx * R(-40, 40), y: from.y + dy * t + ny * R(-40, 40), vx: ux * R(500, 800), vy: uy * R(500, 800), life: R(0.15, 0.3), w: R(1, 2.2), len: 0.06, color: pick([c[1], c[2]]), alpha: 0.7 });
          }
        });
        comet(ms, from, to, 30, c[2], heavy ? 10 : 7, c[0]);
        return volley(ms, from, to, heavy ? 8 : 4, () => ({ kind: "leaf", add: false, size: R(4, 7), size1: 5, color: pick(["#ffffff", c[2], c[1]]), vr: R(-10, 10), swirl: 160 }), { spreadFrom: 20, spreadTo: 22 });
      }

      case "Psy":
        return travel(heavy ? 600 : 440, 20, (x, y, p, dt) => {
          const pulse = 1 + Math.sin(p * 30) * 0.25;
          add({ x, y, size: (heavy ? 20 : 14) * pulse, size1: 12, color: c[1], life: 0.06 });
          if (Math.random() < dt * (heavy ? 22 : 14)) ring(x, y, pick([c[1], c[2]]), 6, heavy ? 34 : 24, 0.45, 3);
          for (let i = rate(40, dt); i > 0; i--) add({ x: x + R(-14, 14), y: y + R(-14, 14), vx: R(-30, 30), vy: R(-30, 30), life: R(0.3, 0.5), size: R(2, 4), size1: 1, color: c[2], swirl: 300 });
        });

      case "Insecte":
        comet(heavy ? 560 : 420, from, to, 25, c[1], heavy ? 9 : 6, c[0]);
        return volley(heavy ? 560 : 420, from, to, heavy ? 34 : 20, () => ({ kind: "glow", size: R(3.5, 6), size1: 4, color: pick(c), swirl: R(500, 900), sf: R(18, 30) }), { spreadFrom: 16, spreadTo: 20, until: 0.5 });

      case "Roche": {
        burst(from.x, from.y + 20, { n: 8, kind: "soft", add: false, speed: 40, life: 0.6, size: 12, size1: 20, color: c[1], alpha: 0.4 });
        const start = { x: to.x, y: to.y - 230 };
        return volley(heavy ? 560 : 420, from, to, heavy ? 9 : 5, () => ({ kind: "rock", add: false, size: R(6, heavy ? 13 : 10), size1: 6, color: pick([c[0], c[1], c[1]]), vr: R(-8, 8) }), { start, spreadFrom: 60, spreadTo: 16, until: 0.6 });
      }

      case "Spectre":
        return travel(heavy ? 640 : 480, 30, (x, y, p, dt) => {
          const w = Math.sin(p * 16) * 18;
          const px = x + nx * w;
          const py = y + ny * w;
          add({ kind: "soft", add: false, x: px, y: py, size: heavy ? 22 : 16, size1: 14, color: "#140c2a", life: 0.07, alpha: 0.6 });
          add({ x: px, y: py, size: heavy ? 16 : 11, size1: 8, color: c[1], life: 0.06 });
          for (let i = rate(heavy ? 60 : 36, dt); i > 0; i--) add({ x: px, y: py, vx: R(-25, 25), vy: -R(10, 50), life: R(0.5, 0.9), size: R(3, 7), size1: 1, color: pick(c), swirl: 140, alpha: 0.8 });
        });

      case "Dragon": {
        const ms = heavy ? 600 : 440;
        later(() => add({ kind: "beam", x: from.x, y: from.y, x2: to.x, y2: to.y, w: heavy ? 20 : 9, color: c[1], life: 0.3, fadeAt: 0.5 }), (ms * 0.6) / speed());
        return travel(ms, 15, (x, y, p, dt) => {
          for (const [sgn, col] of [[1, c[0]], [-1, c[2]]]) {
            const o = Math.sin(p * 22) * 16 * sgn;
            const px = x + nx * o;
            const py = y + ny * o;
            add({ x: px, y: py, size: heavy ? 16 : 12, size1: 9, color: col, life: 0.05 });
            for (let i = rate(110, dt); i > 0; i--) add({ x: px, y: py, vx: R(-25, 25), vy: R(-25, 25), life: R(0.3, 0.5), size: R(3.5, 7), size1: 0.5, color: col });
          }
        });
      }

      case "Ténèbres":
        return travel(heavy ? 560 : 420, 25, (x, y, p, dt) => {
          add({ x, y, size: heavy ? 30 : 22, size1: 20, color: "#7a2a8a", life: 0.06, alpha: 0.8 });
          add({ kind: "soft", add: false, x, y, size: heavy ? 18 : 13, size1: 12, color: "#0a0410", life: 0.07, alpha: 0.9 });
          add({ x, y, size: heavy ? 8 : 6, size1: 4, color: c[2], life: 0.05 });
          for (let i = rate(heavy ? 90 : 60, dt); i > 0; i--) add({ kind: "spark", x, y, vx: R(-160, 160), vy: R(-160, 160), life: R(0.15, 0.3), w: 1.6, len: 0.05, color: pick(["#ff4f6a", "#b04fff"]) });
          for (let i = rate(heavy ? 60 : 40, dt); i > 0; i--) add({ kind: "soft", add: false, x: x + R(-8, 8), y: y + R(-8, 8), vx: R(-20, 20), vy: R(-30, 10), life: R(0.4, 0.7), size: R(5, 9), size1: 16, color: pick(["#120818", c[0]]), alpha: 0.5 });
        });

      case "Acier":
        run(heavy ? 520 : 380, (p, dt) => {
          for (let i = rate(60, dt); i > 0; i--) add({ kind: "spark", x: from.x + dx * ease(p), y: from.y + dy * ease(p), vx: R(-250, 250), vy: R(-250, 100), ay: 600, life: R(0.2, 0.4), w: 1.6, len: 0.03, color: pick(["#ffffff", "#fff2b0", c[1]]) });
        });
        comet(heavy ? 520 : 380, from, to, 8, "#ffffff", heavy ? 11 : 8, c[0]);
        return volley(heavy ? 520 : 380, from, to, heavy ? 12 : 7, () => ({ kind: "shard", add: false, size: R(7, 12), size1: 6, color: pick([c[0], c[1], c[2]]), vr: R(18, 30) }), { spreadFrom: 10, spreadTo: 12 });

      case "Fée":
        run(heavy ? 560 : 420, (p, dt) => {
          for (let i = rate(heavy ? 110 : 70, dt); i > 0; i--) {
            const pt = arcPoint(from, to, Math.random() * ease(p), 40);
            add({ x: pt.x + R(-14, 14), y: pt.y + R(-14, 14), vx: R(-15, 15), vy: R(-20, 10), life: R(0.4, 0.8), size: R(1.5, 3.5), size1: 0.5, color: pick(c) });
          }
        });
        comet(heavy ? 560 : 420, from, to, 40, c[1], heavy ? 11 : 8, c[0]);
        return volley(heavy ? 560 : 420, from, to, heavy ? 16 : 9, () => ({ kind: "star", add: true, size: R(4, 8), size1: 5, color: pick(c), vr: R(-8, 8), swirl: 200 }), { spreadFrom: 14, spreadTo: 18 });

      default: // Normal
        ring(from.x, from.y, c[2], 8, 36, 0.3, 3);
        return travel(heavy ? 440 : 320, 10, (x, y, p, dt) => {
          add({ x, y, size: heavy ? 20 : 14, size1: 12, color: c[2], life: 0.05 });
          for (let i = rate(110, dt); i > 0; i--) add({ kind: "spark", x: x + nx * R(-10, 10), y: y + ny * R(-10, 10), vx: -ux * R(200, 400), vy: -uy * R(200, 400), life: R(0.1, 0.2), w: 1.8, len: 0.04, color: pick(c) });
        });
    }
  }

  // ---------- Impact sur la cible ----------
  function impact(type, x, y, power) {
    const c = pal(type);
    const P = power || 1;
    add({ x, y, size: 34 * P, size1: 50 * P, color: c[1], life: 0.22, fadeAt: 0.1 });
    ring(x, y, c[2], 8, 50 * P, 0.35, 5);
    if (P > 1.4) ring(x, y, c[1], 4, 80 * P, 0.5, 3);
    const n = k => Math.round(k * (0.7 + P * 0.4));
    switch (type) {
      case "Feu":
        burst(x, y, { n: n(26), speed: 160 * P, life: 0.7, size: 8, size1: 0.5, color: c, up: 120, grav: -160 });
        burst(x, y, { n: n(10), kind: "soft", add: false, speed: 50, life: 0.9, size: 10, size1: 24, color: "#2a1a18", alpha: 0.4, grav: -60 });
        break;
      case "Eau":
        burst(x, y, { n: n(28), speed: 220 * P, life: 0.6, size: 6, size1: 1, color: c, up: 160, grav: 600 });
        burst(x, y, { n: n(8), kind: "bubble", add: false, speed: 60, life: 0.8, size: 4, size1: 3, color: c[2], grav: -80 });
        break;
      case "Plante":
        burst(x, y, { n: n(14), kind: "leaf", add: false, speed: 180, life: 0.8, size: 7, size1: 4, color: c, spin: 12, grav: 120, swirl: 120 });
        burst(x, y, { n: n(12), speed: 100, life: 0.6, size: 4, color: c[2] });
        break;
      case "Électrik":
        for (let i = 0; i < Math.round(4 * P * density()) + 1; i++) {
          const an = R(0, TAU);
          const r = R(30, 60) * P;
          add({ kind: "bolt", x, y, x2: x + Math.cos(an) * r, y2: y + Math.sin(an) * r, w: 2.2, jit: 8, color: pick(c), life: R(0.12, 0.25) });
        }
        burst(x, y, { n: n(20), kind: "spark", speed: 380, life: 0.3, w: 2, len: 0.04, color: c });
        break;
      case "Glace":
        burst(x, y, { n: n(16), kind: "shard", speed: 220 * P, life: 0.6, size: 9, size1: 3, color: c, spin: 6 });
        ring(x, y, "#ecfdff", 20, 64 * P, 0.6, 2);
        burst(x, y, { n: n(14), speed: 60, life: 1, size: 3, color: c[2], grav: 40 });
        break;
      case "Combat":
        add({ kind: "star", x, y, size: 26 * P, size1: 40 * P, color: c[2], life: 0.2, rot: R(0, 1) });
        burst(x, y, { n: n(22), kind: "spark", speed: 520, life: 0.25, w: 3, len: 0.04, color: c });
        ring(x, y, c[1], 14, 70 * P, 0.4, 6);
        break;
      case "Poison":
        burst(x, y, { n: n(18), kind: "bubble", add: false, speed: 90, life: 0.9, size: 5, size1: 3, color: c, grav: -100 });
        burst(x, y, { n: n(10), kind: "soft", speed: 50, life: 0.9, size: 12, size1: 26, color: c[0], alpha: 0.5 });
        break;
      case "Sol":
      case "Roche":
        burst(x, y, { n: n(16), kind: "rock", add: false, speed: 240 * P, life: 0.8, size: 6, size1: 3, color: c, up: 150, grav: 900, spin: 10, fadeAt: 0.7 });
        burst(x, y + 10, { n: n(10), kind: "soft", add: false, speed: 70, life: 0.9, size: 14, size1: 30, color: c[1], alpha: 0.45 });
        break;
      case "Vol":
        for (let i = 0; i < 2 + (P > 1.4 ? 1 : 0); i++) add({ kind: "slash", x: x + R(-10, 10), y: y + R(-10, 10), size: R(26, 38), size1: 30, rot: R(0, TAU), span: 2.4, w: 5, color: c[2], life: 0.35, fadeAt: 0.3 });
        burst(x, y, { n: n(14), kind: "leaf", add: false, speed: 160, life: 0.9, size: 6, size1: 4, color: ["#ffffff", c[2]], spin: 10, grav: 80, swirl: 140 });
        break;
      case "Psy":
        for (let i = 0; i < 3; i++) later(() => ring(x, y, pick([c[0], c[1], c[2]]), 6, 60 * P, 0.5, 3), (i * 90) / speed());
        burst(x, y, { n: n(18), speed: 140, life: 0.6, size: 4, color: c, swirl: 400 });
        break;
      case "Insecte":
        burst(x, y, { n: n(26), speed: 200, life: 0.6, size: 3.5, color: c, swirl: 500 });
        break;
      case "Spectre":
        burst(x, y, { n: n(10), kind: "soft", add: false, speed: 60, life: 1, size: 14, size1: 30, color: "#140c2a", alpha: 0.6 });
        burst(x, y, { n: n(18), speed: 70, life: 1.1, size: 6, size1: 1, color: c, grav: -90, swirl: 160 });
        break;
      case "Dragon":
        burst(x, y, { n: n(30), speed: 260 * P, life: 0.6, size: 6, size1: 0.5, color: c });
        ring(x, y, c[2], 10, 90 * P, 0.5, 4);
        break;
      case "Ténèbres":
        add({ kind: "slash", x: x - 8, y: y - 8, size: 34, size1: 34, rot: -2.4, span: 1.6, w: 6, color: c[2], life: 0.4, fadeAt: 0.4 });
        add({ kind: "slash", x: x + 8, y: y - 8, size: 34, size1: 34, rot: -0.7, span: -1.6, w: 6, color: c[2], life: 0.4, fadeAt: 0.4 });
        burst(x, y, { n: n(12), kind: "soft", add: false, speed: 60, life: 0.9, size: 14, size1: 28, color: "#0a0410", alpha: 0.6 });
        break;
      case "Acier":
        add({ kind: "slash", x, y, size: 36, size1: 36, rot: -2.2, span: 2, w: 5, color: "#ffffff", life: 0.3, fadeAt: 0.3 });
        burst(x, y, { n: n(26), kind: "spark", speed: 420, life: 0.45, w: 1.8, len: 0.03, color: ["#ffffff", "#fff2b0", c[1]], grav: 900 });
        break;
      case "Fée":
        burst(x, y, { n: n(16), kind: "star", speed: 170, life: 0.8, size: 7, size1: 2, color: c, spin: 8 });
        burst(x, y, { n: n(20), speed: 90, life: 0.9, size: 3, color: c[2], grav: 40 });
        break;
      default:
        add({ kind: "star", x, y, size: 22 * P, size1: 34 * P, color: "#ffffff", life: 0.18 });
        burst(x, y, { n: n(18), kind: "spark", speed: 360, life: 0.25, w: 2, len: 0.04, color: c });
    }
  }

  // ---------- Autres effets ----------
  function heal(x, y) {
    burst(x, y + 20, { n: 14, kind: "plus", add: true, speed: 40, life: 1, size: 5, size1: 3, color: ["#36e0a0", "#9dffcf"], grav: -110, jitter: 26 });
    burst(x, y + 20, { n: 18, speed: 30, life: 0.9, size: 4, size1: 1, color: ["#36e0a0", "#c8ffe4"], grav: -140, jitter: 30 });
    ring(x, y, "#7dffb8", 50, 14, 0.5, 3);
  }

  function status(kind, x, y) {
    const S = {
      psn: () => burst(x, y, { n: 14, kind: "bubble", add: false, speed: 40, life: 1, size: 4, size1: 3, color: PAL.Poison, grav: -90, jitter: 20 }),
      brn: () => burst(x, y + 10, { n: 22, speed: 40, life: 0.8, size: 6, size1: 0.5, color: PAL.Feu, grav: -170, jitter: 22 }),
      par: () => {
        for (let i = 0; i < 4; i++) {
          const an = R(0, TAU);
          add({ kind: "bolt", x: x + Math.cos(an) * 14, y: y + Math.sin(an) * 14, x2: x + Math.cos(an) * 46, y2: y + Math.sin(an) * 46, w: 2, jit: 7, color: PAL["Électrik"][0], life: 0.35 });
        }
      },
      conf: () => {
        for (let i = 0; i < 5; i++) {
          const ph = (i / 5) * TAU;
          run(900, p => {
            if (Math.random() < 0.5) add({ kind: "star", x: x + Math.cos(ph + p * 10) * 30, y: y - 40 + Math.sin(ph + p * 10) * 9, size: 4, size1: 2, color: "#ffe27a", life: 0.12 });
          });
        }
      },
      chill: () => { burst(x, y, { n: 12, kind: "shard", speed: 90, life: 0.8, size: 6, size1: 3, color: PAL.Glace, spin: 4 }); ring(x, y, "#ecfdff", 12, 56, 0.7, 2); },
      shield: () => { ring(x, y, "#8ce8ff", 64, 52, 0.8, 4); ring(x, y, "#ffffff", 40, 60, 0.6, 2); },
      dodge: () => burst(x, y, { n: 18, kind: "spark", speed: 300, life: 0.3, w: 1.6, len: 0.06, color: PAL.Vol, angle: 0, cone: 0.4 }),
      cure: () => burst(x, y, { n: 18, kind: "star", speed: 90, life: 0.8, size: 5, size1: 1, color: ["#7fe7ff", "#ffffff"], grav: -60 })
    };
    (S[kind] || (() => {}))();
  }

  function ko(x, y, color) {
    add({ x, y, size: 60, size1: 90, color: "#ffffff", life: 0.25, fadeAt: 0.1 });
    ring(x, y, "#ffffff", 10, 120, 0.6, 6);
    ring(x, y, color, 6, 90, 0.7, 4);
    burst(x, y, { n: 34, speed: 280, life: 0.8, size: 6, size1: 0.5, color: [color, "#ffffff"] });
    // L'énergie du Pokémon s'envole doucement
    later(() => burst(x, y, { n: 16, speed: 30, life: 1.6, size: 6, size1: 1, color: [color, "#ffffff"], grav: -70, jitter: 24, swirl: 90, fadeAt: 0.5 }), 250 / speed());
  }

  // Étoile dorée qui vole (Astre posé, Éclat gagné)
  function star(from, to, color, heavy) {
    const ms = heavy ? 520 : 380;
    return run(ms, (p, dt) => {
      const pt = arcPoint(from, to, ease(p), 40);
      add({ kind: "star", x: pt.x, y: pt.y, size: heavy ? 11 : 8, size1: 8, color: "#fff3b0", life: 0.05, rot: p * 8 });
      add({ x: pt.x, y: pt.y, size: heavy ? 16 : 12, size1: 8, color, life: 0.06 });
      for (let i = rate(70, dt); i > 0; i--) add({ x: pt.x, y: pt.y, vx: R(-30, 30), vy: R(-30, 30), life: R(0.3, 0.5), size: R(1.5, 3.5), size1: 0.5, color: pick([color, "#ffffff"]) });
    });
  }

  // Frappe Stellaire : l'énergie du cosmos converge, puis un rayon géant
  async function ultimate(type, from, to) {
    const c = pal(type);
    await run(700, (p, dt) => {
      for (let i = rate(120, dt); i > 0; i--) {
        const an = R(0, TAU);
        const r = R(90, 170);
        const t = R(0.3, 0.5);
        add({ kind: Math.random() < 0.3 ? "star" : "glow", x: from.x + Math.cos(an) * r, y: from.y + Math.sin(an) * r, vx: -Math.cos(an) * r / t, vy: -Math.sin(an) * r / t, life: t, size: R(2.5, 6), size1: 1, color: pick(["#ffd166", "#fff3b0", c[1]]), fadeIn: 0.3, fadeAt: 0.75 });
      }
      add({ x: from.x, y: from.y, size: 16 + 40 * p, size1: 20 + 40 * p, color: "#ffd166", life: 0.05, alpha: 0.8 });
    });
    add({ kind: "beam", x: from.x, y: from.y, x2: to.x, y2: to.y, w: 34, color: c[1], life: 0.5, fadeAt: 0.5 });
    add({ kind: "beam", x: from.x, y: from.y, x2: to.x, y2: to.y, w: 16, color: "#ffd166", life: 0.45, fadeAt: 0.5 });
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    await run(320, (p, dt) => {
      for (let i = rate(160, dt); i > 0; i--) {
        const t = Math.random();
        add({ kind: Math.random() < 0.3 ? "star" : "glow", x: from.x + dx * t + R(-14, 14), y: from.y + dy * t + R(-14, 14), vx: R(-60, 60), vy: R(-60, 60), life: R(0.3, 0.6), size: R(2, 5), size1: 0.5, color: pick(["#ffd166", "#ffffff", c[1], c[2]]) });
      }
    });
    impact(type, to.x, to.y, 2.4);
    burst(to.x, to.y, { n: 24, kind: "star", speed: 300, life: 0.9, size: 7, size1: 2, color: ["#ffd166", "#fff3b0"], spin: 8 });
  }

  // Gerbe simple (Astre posé, confettis de victoire)
  function simpleBurst(x, y, color, count, spread) {
    burst(x, y, { n: count, speed: spread * 2.6, life: 0.8, size: 5, size1: 0.8, color });
  }

  // Création du canvas (une fois par combat)
  cv = document.createElement("canvas");
  cv.className = "cb-canvas";
  cv.setAttribute("aria-hidden", "true");
  cv.style.top = `-${OFF_TOP}px`;
  cv.style.height = `calc(100% + ${OFF_TOP + OFF_BOTTOM}px)`;
  host.appendChild(cv);
  ctx = cv.getContext("2d");
  resize();
  if (typeof ResizeObserver === "function") {
    ro = new ResizeObserver(resize);
    ro.observe(cv);
  }

  return { destroy, attack, charge, impact, heal, status, ko, star, ultimate, burst: simpleBurst };
}
