// ============================================================
// Stellaire TCG — Nouvelle ouverture des boosters (page d'essai ouverture.html)
// Site de test seulement : rien n'est ajouté à la collection.
//
// Déroulé classique : on déchire le booster au doigt, la lumière jaillit, le paquet
// sort et se pose, puis on retourne les cartes une à une (la meilleure en dernier).
// Les petites cartes passent vite. Une grosse carte se trahit (lumière qui fuit par
// ses bords) ; quand on la touche, la tension monte palier par palier (blanc, bleu,
// violet, or, prisme) jusqu'à sa vraie rareté, puis éclair, rayons, onde, bannière.
//
// Fluidité : images téléchargées ET décodées avant de pouvoir ouvrir ; on n'anime
// que transform et opacity ; une seule toile pour les particules, vide au repos.
// ============================================================
(() => {
  const $ = id => document.getElementById(id);
  const ap = $("ap"), stage = $("apStage"), hintEl = $("apHint"), dotsEl = $("apDots");
  const vig = $("apVig"), flashEl = $("apFlash"), bannerEl = $("apBanner"), skipBtn = $("apSkip");

  const COLORS = {
    "Commune": "#c79a6b", "Peu commune": "#3ccf8e", "Rare": "#4d8ff0", "Ultra Rare": "#a56cf2",
    "Légendaire": "#ffcf4d", "Mythique": "#ff5f9a", "Shiny R": "#5fe0d0", "Shiny SR": "#7fd3ff",
    "Shiny UR": "#ffd36e", "Shiny Stellaire": "#ff8fd8", "Méga": "#c79bff"
  };
  // Paliers de la montée : blanc, bleu, violet, or, prisme
  const LADDER = ["#ffffff", "#5b9dff", "#b07bff", "#ffcf4d", "#ff8fd8"];
  const LABELS = { "Mythique": "MYTHIQUE", "Légendaire": "LÉGENDAIRE", "Ultra Rare": "ULTRA RARE", "Shiny SR": "SHINY", "Shiny UR": "SHINY UR", "Shiny Stellaire": "SHINY STELLAIRE", "Méga": "MÉGA" };
  const DRAWS = [
    { name: "Légendaire", pack: "legend", pc: "#ffb347", recipe: ["Commune", "Commune", "Peu commune", "Peu commune", "Rare", "Légendaire"] },
    { name: "Shiny", pack: "shiny", pc: "#8fdcff", recipe: ["Commune", "Commune", "Peu commune", "Rare", "Ultra Rare", "Shiny UR"] },
    { name: "Méga", pack: "standard", pc: "#ffcf6b", recipe: ["Commune", "Peu commune", "Peu commune", "Rare", "Ultra Rare", "Méga"] },
    { name: "Ordinaire", pack: "standard", pc: "#ffcf6b", recipe: ["Commune", "Commune", "Peu commune", "Peu commune", "Rare", "Ultra Rare"] }
  ];

  function level(item) {
    switch (item.rarity) {
      case "Mythique": case "Shiny Stellaire": case "Méga": return 4;
      case "Légendaire": case "Shiny UR": return 3;
      case "Ultra Rare": case "Shiny SR": return 2;
      case "Rare": case "Shiny R": return 1;
      default: return 0;
    }
  }
  // Utilisé par js/sons.js pour choisir le carillon
  window.rvTier = item => ["", "rare", "epic", "legendary", "mythic"][level(item)];

  let drawIndex = 0;
  let run = null;

  // ---------- Petits outils ----------
  function later(fn, ms) {
    const r = run;
    const t = setTimeout(() => { if (run === r) fn(); }, ms);
    r.timers.push(t);
    return t;
  }
  const wait = ms => new Promise(res => later(res, ms));
  const vibrate = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* rien */ } };
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const center = node => { const r = node.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
  const abs = path => new URL(path, location.href).href;
  const nameOf = item => (item.mega ? megaFullName(item.mega) : item.dex.name);
  const sfx = (fn, ...a) => { try { if (typeof window[fn] === "function") window[fn](...a); } catch (e) { /* rien */ } };
  const tone = o => sfx("sfxTone", o);
  const noise = o => sfx("sfxNoise", o);
  function setHint(t) { hintEl.classList.toggle("off", !t); if (t) hintEl.textContent = t; }

  // Déplace un élément (transform seulement), joué par la carte graphique
  function moveTo(node, tf, ms = 450, easing = "cubic-bezier(0.2, 0.9, 0.25, 1)", op) {
    const from = node._tf || "translate3d(0,0,0)";
    return new Promise(res => {
      const k0 = { transform: from }, k1 = { transform: tf };
      if (op) { k0.opacity = op[0]; k1.opacity = op[1]; }
      const a = node.animate([k0, k1], { duration: ms, easing, fill: "forwards" });
      node._tf = tf;
      a.onfinish = () => { node.style.transform = tf; if (op) node.style.opacity = op[1]; a.cancel(); res(); };
    });
  }
  function place(node, tf) { node.style.transform = tf; node._tf = tf; }
  function pulse(node, keys, ms, easing = "ease-out") { return node.animate(keys, { duration: ms, easing, fill: "both" }); }

  // ---------- Tirage d'essai ----------
  function pick(rarity) {
    if (rarity === "Méga") return megaCardObj(MEGA_CARDS[Math.floor(Math.random() * MEGA_CARDS.length)]);
    const shiny = rarity.startsWith("Shiny");
    const pool = poolOfRarity(DEX, rarity, shiny);
    return { dex: pool[Math.floor(Math.random() * pool.length)] || DEX[0], shiny, rarity };
  }
  function makeDraw() {
    const seen = new Set();
    return DRAWS[drawIndex].recipe.map(r => {
      let it, n = 0;
      do { it = pick(r); n++; } while (seen.has(it.dex.id) && n < 20);
      seen.add(it.dex.id);
      it.isNew = Math.random() < 0.45 || level(it) >= 3;
      return it;
    });
  }

  // ============================================================
  // Particules (une seule toile, qui ne tourne que quand il y a quelque chose)
  // ============================================================
  const fx = { cv: $("apFx"), ctx: null, parts: [], emitters: [], on: false };
  function fxResize() {
    const d = Math.min(2, window.devicePixelRatio || 1);
    fx.cv.width = innerWidth * d; fx.cv.height = innerHeight * d;
    fx.ctx = fx.cv.getContext("2d");
    fx.ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  function fxWake() { if (!fx.on) { fx.on = true; requestAnimationFrame(fxLoop); } }
  // Éclats qui partent d'un point
  function burst(x, y, colors, n, o = {}) {
    const sp = o.speed || [2, 8];
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + rnd(-o.spread / 2, o.spread / 2) : Math.random() * Math.PI * 2;
      const v = rnd(sp[0], sp[1]);
      fx.parts.push({ k: Math.random() < 0.3 ? "star" : "dot", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: rnd(0.012, 0.026), size: rnd(1.2, o.big ? 4.2 : 3), c: colors[i % colors.length], g: o.gravity == null ? 0.07 : o.gravity });
    }
    fxWake();
  }
  // Lumière aspirée vers un point (la carte se charge)
  function converge(x, y, color, n, radius) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(radius * 0.7, radius * 1.3);
      fx.parts.push({ k: "conv", sx: x + Math.cos(a) * r, sy: y + Math.sin(a) * r, tx: x + rnd(-20, 20), ty: y + rnd(-30, 30), t: -rnd(0, 0.35), dur: rnd(0.45, 0.7), size: rnd(1.2, 2.6), c: color });
    }
    fxWake();
  }
  // Confettis d'or qui tombent du haut
  function confetti(colors, n) {
    for (let i = 0; i < n; i++) {
      fx.parts.push({ k: "flake", x: rnd(0, innerWidth), y: rnd(-120, -10), vx: rnd(-0.6, 0.6), vy: rnd(1.6, 3.4), rot: rnd(0, 6.3), vr: rnd(-0.2, 0.2), w: rnd(4, 8), h: rnd(6, 11), c: colors[i % colors.length], life: 1, decay: rnd(0.003, 0.006), ph: rnd(0, 6.3) });
    }
    fxWake();
  }
  function fxLoop() {
    const ctx = fx.ctx, W = innerWidth, H = innerHeight;
    ctx.clearRect(0, 0, W, H);
    for (const e of fx.emitters) {
      if (Math.random() < e.rate) {
        const side = Math.random();
        const x = side < 0.5 ? e.x + (Math.random() < 0.5 ? 0 : e.w) : e.x + Math.random() * e.w;
        const y = side < 0.5 ? e.y + Math.random() * e.h : e.y + (Math.random() < 0.7 ? 0 : e.h);
        fx.parts.push({ k: Math.random() < 0.35 ? "star" : "dot", x, y, vx: rnd(-0.3, 0.3), vy: rnd(-1.4, -0.5), life: 1, decay: rnd(0.012, 0.022), size: rnd(1, 2.4), c: e.color, g: -0.005 });
      }
    }
    fx.parts = fx.parts.filter(p => (p.k === "conv" ? p.t < 1 : p.life > 0 && p.y < H + 40));
    for (const p of fx.parts) {
      if (p.k === "conv") {
        p.t += 1 / 60 / p.dur;
        if (p.t < 0) continue;
        const e = p.t * p.t * p.t;
        const x = p.sx + (p.tx - p.sx) * e, y = p.sy + (p.ty - p.sy) * e;
        ctx.globalAlpha = Math.min(1, p.t * 3);
        ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.arc(x, y, p.size, 0, 6.283); ctx.fill();
        continue;
      }
      if (p.k === "flake") {
        p.x += p.vx + Math.sin(p.ph += 0.05) * 0.6; p.y += p.vy; p.rot += p.vr; p.life -= p.decay;
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.fillStyle = p.c;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        const sx = Math.cos(p.ph * 2);
        ctx.fillRect(-p.w / 2 * sx, -p.h / 2, p.w * sx, p.h);
        ctx.restore();
        continue;
      }
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.985; p.life -= p.decay;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.c;
      if (p.k === "star") {
        const s = p.size * 2;
        ctx.fillRect(p.x - s, p.y - 0.6, s * 2, 1.2);
        ctx.fillRect(p.x - 0.6, p.y - s, 1.2, s * 2);
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.283); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (fx.parts.length || fx.emitters.length) requestAnimationFrame(fxLoop);
    else { fx.on = false; ctx.clearRect(0, 0, W, H); }
  }
  function emitFrom(card, color, rate) {
    const r = card.querySelector(".ap-flip").getBoundingClientRect();
    const e = { x: r.left, y: r.top, w: r.width, h: r.height, color, rate };
    fx.emitters.push(e); fxWake();
    return e;
  }
  const stopEmit = e => { fx.emitters = fx.emitters.filter(x => x !== e); };

  // ============================================================
  // Les éléments de la scène
  // ============================================================
  function buildCard(item) {
    const c = el("div", "ap-card");
    c.style.setProperty("--rc", COLORS[item.rarity] || "#fff");
    c.style.setProperty("--back", `url("${abs("img/dos/stellaire.png")}")`);
    c.innerHTML = `
      <div class="ap-glow"></div>
      <div class="ap-shadow"></div>
      <div class="ap-tilt"><div class="ap-shake"><div class="ap-flip">
        <div class="ap-face ap-back"><div class="ap-leak"></div></div>
        <div class="ap-face ap-front"></div>
      </div></div></div>`;
    const front = c.querySelector(".ap-front");
    front.appendChild(buildCardElement(item, { ownedCount: 1, eager: true, noClick: true }));
    front.appendChild(el("div", "ap-holo", "<i></i>"));
    c._item = item;
    c._rot = rnd(-2.2, 2.2);
    c._dx = rnd(-2, 2);
    return c;
  }
  function decodeAll(cards) {
    const imgs = cards.flatMap(c => Array.from(c.querySelectorAll("img")));
    [abs("img/dos/stellaire.png"), abs(`img/ouverture/${run.draw.pack}.webp`)].forEach(src => { const i = new Image(); i.src = src; imgs.push(i); });
    const one = img => (img.decode ? img.decode().catch(() => null) : Promise.resolve());
    return Promise.race([Promise.all(imgs.map(one)), new Promise(r => setTimeout(r, 6000))]);
  }
  function jagged() {
    const line = 11.4, n = 28, pts = [];
    let drift = 0;
    for (let i = 0; i <= n; i++) {
      let x = (i / n) * 100;
      if (i > 0 && i < n) x += (Math.random() - 0.5) * 2;
      drift = Math.max(-0.8, Math.min(0.8, drift + (Math.random() - 0.5) * 0.5));
      const tooth = (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.55);
      pts.push([x, i === 0 || i === n ? line : line + drift + tooth]);
    }
    const p = ([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`;
    return { top: `polygon(0 0, 100% 0, ${pts.slice().reverse().map(p).join(", ")})`, body: `polygon(${pts.map(p).join(", ")}, 100% 100%, 0 100%)` };
  }
  function buildPack() {
    const pack = el("div", "ap-pack", `
      <div class="ap-pack-halo"></div>
      <div class="ap-pack-floor"></div>
      <div class="ap-pack-float">
        <div class="ap-beam"></div>
        <div class="ap-pack-part ap-pack-body"></div>
        <div class="ap-pack-part ap-pack-top"></div>
        <div class="ap-pack-sheen"><i></i></div>
        <div class="ap-slit"></div>
        <div class="ap-cutline"><b></b></div>
      </div>`);
    const j = jagged();
    pack.style.setProperty("--pack", `url("${abs(`img/ouverture/${run.draw.pack}.webp`)}")`);
    pack.style.setProperty("--clip-top", j.top);
    pack.style.setProperty("--clip-body", j.body);
    stage.appendChild(pack);
    return pack;
  }
  function stackTf(k, c) {
    return k <= 0 ? "translate3d(0,0,0)" : `translate3d(${(c._dx * k).toFixed(1)}px, ${(k * 3).toFixed(1)}px, 0) rotate(${c._rot.toFixed(2)}deg)`;
  }
  function layoutStack(animate) {
    run.cards.forEach((c, i) => {
      if (c._gone) return;
      const k = i - run.idx;
      c.style.zIndex = String(20 - k);
      c.classList.toggle("under", k > 0);
      if (animate) moveTo(c, stackTf(k, c), 320, "cubic-bezier(0.2, 1.2, 0.4, 1)"); else place(c, stackTf(k, c));
    });
  }
  function renderDots() {
    dotsEl.innerHTML = run.cards.map((c, i) => `<i class="${i < run.idx ? "on" : ""}${i === run.idx ? " cur" : ""}" style="--rc:${COLORS[c._item.rarity]}"></i>`).join("");
  }

  // ============================================================
  // 1. Déchirer le booster
  // ============================================================
  function tearGesture(pack) {
    return new Promise(resolve => {
      const top = pack.querySelector(".ap-pack-top"), slit = pack.querySelector(".ap-slit");
      let x0 = 0, y0 = 0, t0 = 0, p = 0, dir = 1, down = false, done = false, lastTick = 0;
      const finish = async () => {
        if (done) return; done = true;
        pack.classList.add("torn");
        sfx("sfxTear");
        vibrate(25);
        const r = pack.getBoundingClientRect(), ty = r.top + r.height * 0.114;
        slit.style.transformOrigin = dir > 0 ? "0 50%" : "100% 50%";
        slit.style.transform = "scaleX(1)";
        burst(r.left + r.width / 2, ty, ["#ffffff", "#fff3c4", run.draw.pc], 60, { angle: -Math.PI / 2, spread: Math.PI * 1.1, speed: [3, 10] });
        top.style.transformOrigin = dir > 0 ? "0% 11%" : "100% 11%";
        moveTo(top, `translate3d(${dir * r.width * 0.85}px, ${-r.height * 0.5}px, 0) rotate(${dir * 42}deg)`, 620, "cubic-bezier(0.25, 0.6, 0.4, 1)", [1, 0]);
        pulse(slit, [{ opacity: 1 }, { opacity: 0 }], 500);
        const beam = pack.querySelector(".ap-beam");
        pulse(beam, [{ transform: "scaleY(0)", opacity: 0 }, { transform: "scaleY(1)", opacity: 1, offset: 0.25 }, { transform: "scaleY(1.1)", opacity: 0 }], 1300, "ease-out");
        await wait(260);
        resolve();
      };
      pack.addEventListener("pointerdown", e => {
        if (!pack.classList.contains("ready") || done) return;
        down = true; x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); p = 0;
        pack.classList.add("grab");
        pack.setPointerCapture(e.pointerId);
      });
      pack.addEventListener("pointermove", e => {
        if (!down || done) return;
        const dx = e.clientX - x0;
        if (Math.abs(dx) < 4) return;
        dir = dx > 0 ? 1 : -1;
        p = Math.min(1, Math.abs(dx) / (pack.offsetWidth * 0.72));
        slit.style.transformOrigin = dir > 0 ? "0 50%" : "100% 50%";
        slit.style.transform = `scaleX(${p.toFixed(3)})`;
        top.style.transformOrigin = dir > 0 ? "0% 11%" : "100% 11%";
        place(top, `translate3d(0, ${(-p * 5).toFixed(1)}px, 0) rotate(${(-dir * p * 3).toFixed(2)}deg)`);
        const r = pack.getBoundingClientRect();
        const fxX = Math.max(r.left + r.width * 0.05, Math.min(r.right - r.width * 0.05, e.clientX));
        burst(fxX, r.top + r.height * 0.114, ["#ffffff", "#fff0b8"], 2, { speed: [1, 3.5], gravity: 0.12 });
        if (p - lastTick > 0.09) { lastTick = p; noise({ dur: 0.05, from: 3800, to: 2600, q: 1.1, vol: 0.05 }); }
        if (p >= 1) { down = false; finish(); }
      });
      const up = e => {
        if (!down || done) return;
        down = false;
        pack.classList.remove("grab");
        const tap = performance.now() - t0 < 280 && Math.hypot(e.clientX - x0, e.clientY - y0) < 8;
        if (p > 0.55 || tap) { finish(); return; }
        lastTick = 0;
        slit.style.transform = "scaleX(0)";
        moveTo(top, "translate3d(0,0,0)", 250);
      };
      pack.addEventListener("pointerup", up);
      pack.addEventListener("pointercancel", up);
    });
  }

  // ============================================================
  // 2. Le paquet sort du booster et se pose
  // ============================================================
  async function deckOut(pack) {
    const cw = run.cw;
    pack.style.zIndex = "40";
    run.cards.forEach((c, i) => { place(c, `translate3d(0, ${(cw * 0.12).toFixed(1)}px, 0) scale(0.86)`); c.style.zIndex = String(20 - i); c.style.opacity = "1"; });
    noise({ dur: 0.55, from: 500, to: 3200, q: 0.6, vol: 0.09 });
    await Promise.all(run.cards.map((c, i) => moveTo(c, `translate3d(0, ${(-cw * (0.7 + (run.cards.length - i) * 0.012)).toFixed(1)}px, 0) scale(0.86)`, 640 + i * 25, "cubic-bezier(0.2, 0.75, 0.3, 1)")));
    // Le booster vide tombe, le paquet descend se poser au centre
    moveTo(pack, `translate3d(0, ${(innerHeight * 0.7).toFixed(0)}px, 0) rotate(${rnd(-10, 10).toFixed(1)}deg)`, 700, "cubic-bezier(0.55, 0, 0.85, 0.4)", [1, 0]).then(() => pack.remove());
    await wait(90);
    run.cards.forEach((c, i) => moveTo(c, stackTf(i, c), 560, "cubic-bezier(0.25, 1.35, 0.45, 1)"));
    await wait(330);
    sfx("sfxThump");
    vibrate(15);
    const b = center(run.cards[0].querySelector(".ap-flip"));
    burst(b.r.left + 10, b.r.bottom - 4, ["#cfc8ff", "#ffffff"], 10, { angle: Math.PI, spread: 0.9, speed: [1, 3], gravity: -0.01 });
    burst(b.r.right - 10, b.r.bottom - 4, ["#cfc8ff", "#ffffff"], 10, { angle: 0, spread: 0.9, speed: [1, 3], gravity: -0.01 });
    ring("#ffffff", 0.7, 1.6, 600, 0.35);
    await wait(250);
  }

  // ============================================================
  // 3. Les révélations
  // ============================================================
  function ring(color, s0, s1, ms, op = 0.9) {
    const r = run.ring;
    r.style.setProperty("--rc", color);
    pulse(r, [{ transform: `scale(${s0})`, opacity: op }, { transform: `scale(${s1})`, opacity: 0 }], ms, "cubic-bezier(0.2, 0.8, 0.3, 1)");
  }
  function flash(peak = 1, ms = 650) {
    return pulse(flashEl, [{ opacity: 0 }, { opacity: peak, offset: 0.12 }, { opacity: 0 }], ms, "ease-out");
  }
  function banner(item) {
    const label = LABELS[item.rarity];
    if (!label) return;
    bannerEl.className = "ap-banner";
    bannerEl.style.setProperty("--rc", COLORS[item.rarity]);
    const letters = [...label].map((ch, i) => `<span style="animation-delay:${i * 35}ms">${ch === " " ? "&nbsp;" : escapeHTML(ch)}</span>`).join("");
    bannerEl.innerHTML = `<div class="t">${letters}</div>${item.isNew ? "<small>✦ NOUVELLE CARTE ✦</small>" : ""}`;
  }
  function hideBanner() { bannerEl.classList.add("out"); }
  function caption(item) {
    const cap = run.cap;
    cap.style.setProperty("--rc", COLORS[item.rarity]);
    cap.innerHTML = `<b>${escapeHTML(nameOf(item))}</b><span>${escapeHTML(item.rarity)}</span>${item.isNew ? "<em>✦ Nouvelle</em>" : ""}`;
    cap.classList.remove("show"); void cap.offsetWidth; cap.classList.add("show");
  }
  function glow(card, color, op, prism) {
    const g = card.querySelector(".ap-glow");
    card.style.setProperty("--gc", color);
    g.classList.toggle("prism", !!prism);
    g.style.opacity = String(op);
  }
  function palette(item) {
    const L = level(item), rc = COLORS[item.rarity];
    if (L >= 4) return ["#ffffff", "#ff8fd8", "#c9a0ff", "#8fe3ff", "#ffe28a", "#7dffb5"];
    if (item.shiny) return ["#ffffff", "#bfe6ff", "#ffc8f0", "#fff3b0", rc];
    if (L === 3) return ["#ffffff", "#ffe28a", "#ffcf4d", "#ffb13d"];
    return ["#ffffff", rc, rc];
  }

  // La carte du dessus est prête : une grosse carte laisse fuir sa lumière
  function arm() {
    const card = run.cards[run.idx], L = level(card._item);
    run.phase = "back";
    renderDots();
    skipBtn.classList.toggle("on", run.cards.slice(run.idx).some(c => level(c._item) < 2));
    if (L >= 2) {
      card.style.setProperty("--gc", "#ffffff");
      card.classList.add("leak");
      run.emitter = emitFrom(card, "#ffffff", 0.35);
      setHint("Quelque chose brille…");
    } else {
      setHint(run.idx === 0 ? "Touche le paquet pour retourner" : "");
    }
  }

  async function reveal(card) {
    const item = card._item, L = level(item);
    run.phase = "busy";
    setHint("");
    if (run.emitter) { stopEmit(run.emitter); run.emitter = null; }
    if (L < 2) {
      // Petite carte : retournement vif, un éclat pour les rares
      sfx("sfxFlip", 0.07);
      card.classList.add("flipped");
      moveTo(card, "translate3d(0,-10px,0) scale(1.05)", 220, "ease-out").then(() => moveTo(card, "translate3d(0,0,0) scale(1)", 300, "cubic-bezier(0.2, 1.4, 0.4, 1)"));
      await wait(200);
      sfx("sfxReveal", item);
      if (L === 1) {
        glow(card, COLORS[item.rarity], 0.7);
        const b = center(card);
        burst(b.x, b.y, palette(item), 26, { speed: [2, 6] });
        ring(COLORS[item.rarity], 0.9, 1.8, 600, 0.5);
      }
      caption(item);
      await wait(L === 1 ? 260 : 120);
      run.phase = "front";
      setHint(run.idx < run.cards.length - 1 ? "Touche ou glisse pour la suivante" : "Touche pour voir ton booster");
      return;
    }

    // Grosse carte : le suspense monte palier par palier
    skipBtn.classList.remove("on");
    vig.classList.add("on");
    hideCaptionNow();
    await moveTo(card, "translate3d(0,-14px,0) scale(1.1)", 520, "cubic-bezier(0.3, 0, 0.2, 1)");
    const stepMs = [0, 0, 560, 600, 640][L];
    const b = center(card);
    tone({ f: 55, to: 90, dur: (stepMs * L + 500) / 1000, type: "sawtooth", vol: 0.035 });
    noise({ dur: (stepMs * L + 500) / 1000, from: 200, to: 1600, q: 0.8, vol: 0.05, type: "lowpass" });
    for (let s = 1; s <= L; s++) {
      const col = LADDER[s];
      card.style.setProperty("--gc", col);
      glow(card, col, 0.55 + s * 0.1, s === 4);
      card.dataset.shake = String(s);
      ring(col, 0.8, 1.9 + s * 0.2, 650, 0.8);
      converge(b.x, b.y, col, 18 + s * 10, Math.max(innerWidth, innerHeight) * 0.42);
      tone({ f: [0, 523, 659, 784, 1047][s], dur: 0.38, type: "triangle", vol: 0.09 });
      tone({ f: [0, 1046, 1318, 1568, 2093][s], dur: 0.3, type: "sine", vol: 0.035, delay: 0.03 });
      vibrate(10 + s * 8);
      await wait(stepMs);
    }
    await wait(L >= 3 ? 380 : 200);

    // L'éclair : la carte se retourne derrière la lumière
    flash(L >= 3 ? 1 : 0.85, L >= 3 ? 900 : 650);
    await wait(80);
    card.dataset.shake = "0";
    card.classList.remove("leak");
    card.classList.add("instant", "flipped", "holo");
    void card.offsetWidth;
    card.classList.remove("instant");
    place(card, "translate3d(0,-10px,0) scale(1.22)");
    moveTo(card, "translate3d(0,0,0) scale(1)", 700, "cubic-bezier(0.2, 1.35, 0.35, 1)");
    const rc = COLORS[item.rarity];
    run.rays.style.setProperty("--rc", rc);
    run.rays.classList.toggle("prism", L >= 4);
    run.rays.classList.add("on");
    glow(card, rc, 0.95, L >= 4);
    ring(rc, 0.6, 3.2, 900, 1);
    later(() => ring("#ffffff", 0.6, 2.4, 700, 0.7), 120);
    burst(b.x, b.y, palette(item), 70 + L * 20, { speed: [3, 9 + L], big: true, gravity: 0.05 });
    if (L >= 3) {
      later(() => burst(b.x, b.y, palette(item), 60, { speed: [6, 14], big: true, gravity: 0.1 }), 160);
      later(() => confetti(palette(item), L >= 4 ? 110 : 80), 250);
    }
    sfx("sfxReveal", item);
    vibrate(L >= 3 ? [40, 50, 80] : [30, 40]);
    banner(item);
    await wait(650);
    caption(item);
    card.querySelector(".ap-tilt").classList.add("sway");
    await wait(450);
    run.phase = "front";
    setHint(run.idx < run.cards.length - 1 ? "Incline la carte, glisse pour la suivante" : "Glisse pour voir ton booster");
  }
  function hideCaptionNow() { run.cap.classList.remove("show"); }

  // La carte révélée s'envole sur le côté ; la suivante est dessous
  async function flick(card, dir, fast) {
    run.phase = "busy";
    card._gone = true;
    hideCaptionNow();
    hideBanner();
    vig.classList.remove("on");
    run.rays.classList.remove("on");
    glow(card, "#fff", 0);
    noise({ dur: 0.16, from: 2200, to: 700, q: 0.7, vol: 0.05 });
    card.style.zIndex = "30";
    const tilt = card.querySelector(".ap-tilt");
    tilt.classList.remove("sway", "drag");
    tilt.style.transform = "";
    moveTo(card, `translate3d(${(dir * innerWidth * 1.05).toFixed(0)}px, ${rnd(-80, -30).toFixed(0)}px, 0) rotate(${dir * rnd(20, 32)}deg)`, fast ? 260 : 420, "cubic-bezier(0.5, 0, 0.75, 0.4)").then(() => card.remove());
    run.idx += 1;
    renderDots();
    if (run.idx >= run.cards.length) { skipBtn.classList.remove("on"); later(recap, 420); return; }
    layoutStack(true);
    await wait(fast ? 60 : 160);
    if (!fast) arm();
  }

  // « Passer » : les petites cartes défilent d'un coup, on s'arrête avant une grosse
  async function skipAhead() {
    if (!run || run.phase === "busy" || run.phase === "pack") return;
    skipBtn.classList.remove("on");
    if (run.emitter) { stopEmit(run.emitter); run.emitter = null; }
    while (run.idx < run.cards.length) {
      const c = run.cards[run.idx];
      const isHit = level(c._item) >= 2 && !c.classList.contains("flipped");
      if (isHit) break;
      if (!c.classList.contains("flipped")) { c.classList.add("instant", "flipped"); }
      await flick(c, 1, true);
      await wait(70);
    }
    if (run.idx < run.cards.length) arm();
  }

  // ---------- Toucher et glisser ----------
  const ptr = { down: false, x0: 0, y0: 0, t0: 0, dx: 0, dy: 0 };
  stage.addEventListener("pointerdown", e => {
    if (!run || !run.cards || run.idx >= run.cards.length || (run.phase !== "back" && run.phase !== "front")) return;
    if (e.target.closest(".ap-recap, .ap-pack")) return;
    Object.assign(ptr, { down: true, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, dy: 0 });
    const card = run.cards[run.idx];
    if (run.phase === "front") {
      const tilt = card.querySelector(".ap-tilt");
      tilt.classList.remove("sway");
      tilt.classList.add("drag");
      card.classList.add("dragging");
    }
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* rien */ }
  });
  stage.addEventListener("pointermove", e => {
    if (!ptr.down || !run || run.phase !== "front") return;
    ptr.dx = e.clientX - ptr.x0; ptr.dy = e.clientY - ptr.y0;
    const card = run.cards[run.idx];
    const ry = Math.max(-24, Math.min(24, ptr.dx * 0.14)), rx = Math.max(-18, Math.min(18, -ptr.dy * 0.14));
    card.querySelector(".ap-tilt").style.transform = `rotateY(${ry.toFixed(1)}deg) rotateX(${rx.toFixed(1)}deg)`;
    card.style.setProperty("--hx", `${(-ry * 2.2).toFixed(1)}%`);
    card.style.setProperty("--hy", `${(rx * 2.2).toFixed(1)}%`);
    card.querySelector(".ap-holo i").style.transform = `translate(${(-ry * 2.2).toFixed(1)}%, ${(rx * 2.2).toFixed(1)}%)`;
    place(card, `translate3d(${(ptr.dx * 0.45).toFixed(1)}px, ${(ptr.dy * 0.12).toFixed(1)}px, 0) rotate(${(ptr.dx * 0.03).toFixed(2)}deg)`);
  });
  const release = e => {
    if (!ptr.down || !run) return;
    ptr.down = false;
    if (run.idx >= run.cards.length) return;
    const card = run.cards[run.idx];
    const dist = Math.hypot(e.clientX - ptr.x0, e.clientY - ptr.y0);
    const dt = performance.now() - ptr.t0;
    if (run.phase === "back") { if (dist < 24) reveal(card); return; }
    if (run.phase !== "front") return;
    card.classList.remove("dragging");
    const tilt = card.querySelector(".ap-tilt");
    tilt.classList.remove("drag");
    const fling = Math.abs(ptr.dx) > 70 || (Math.abs(ptr.dx) > 30 && dt < 220);
    if (fling) { flick(card, ptr.dx > 0 ? 1 : -1); return; }
    if (dist < 12 && dt < 350) { flick(card, 1); return; }
    // Relâchée sans la lancer : elle revient doucement
    tilt.style.transform = "";
    card.querySelector(".ap-holo i").style.transform = "";
    moveTo(card, "translate3d(0,0,0)", 380, "cubic-bezier(0.2, 1.3, 0.4, 1)");
    if (level(card._item) >= 2) later(() => { if (run.phase === "front" && !ptr.down) tilt.classList.add("sway"); }, 600);
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);

  // ============================================================
  // 4. Récapitulatif
  // ============================================================
  function recap() {
    run.phase = "recap";
    setHint(""); dotsEl.innerHTML = "";
    hideBanner();
    vig.classList.remove("on");
    run.rays.classList.remove("on");
    const items = run.items.slice().reverse();
    const fresh = items.filter(i => i.isNew).length;
    const box = el("div", "ap-recap");
    box.innerHTML = `<h2>Ton booster</h2><p>${fresh ? `<b>${fresh}</b> nouvelle${fresh > 1 ? "s" : ""} carte${fresh > 1 ? "s" : ""} pour ta collection` : "Que des doublons cette fois"}</p>
      <div class="ap-recap-grid"></div>
      <div class="ap-recap-actions"><button type="button" class="ghost" data-a="draw">Changer de tirage</button><button type="button" class="gold" data-a="again">Ouvrir un autre</button></div>`;
    const grid = box.querySelector(".ap-recap-grid");
    const cells = items.map(it => {
      const cell = el("div", level(it) >= 2 ? "hit" : "");
      cell.style.setProperty("--rc", COLORS[it.rarity]);
      cell.appendChild(buildCardElement(it, { ownedCount: 1, eager: true, noClick: true }));
      if (it.isNew) cell.appendChild(el("em", "", "Nouvelle"));
      grid.appendChild(cell);
      return cell;
    });
    stage.appendChild(box);
    const cx = innerWidth / 2, cy = innerHeight * 0.46;
    cells.forEach((cell, k) => {
      const r = cell.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      cell.animate([
        { transform: `translate(${dx.toFixed(0)}px, ${dy.toFixed(0)}px) scale(0.6) rotate(${rnd(-12, 12).toFixed(0)}deg)`, opacity: 0 },
        { transform: "none", opacity: 1 }
      ], { duration: 560, delay: 80 + k * 85, easing: "cubic-bezier(0.2, 1.25, 0.4, 1)", fill: "both" });
      later(() => { sfx("sfxFlip", 0.035); if (k === 0) { const c = center(cell); burst(c.x, c.y, palette(items[0]), 30, { speed: [1.5, 5] }); } }, 380 + k * 85);
    });
    box.querySelector('[data-a="again"]').addEventListener("click", start);
    box.querySelector('[data-a="draw"]').addEventListener("click", () => { drawIndex = (drawIndex + 1) % DRAWS.length; start(); });
  }

  // ============================================================
  // Démarrage
  // ============================================================
  async function start() {
    if (run) { run.timers.forEach(clearTimeout); run.dead = true; }
    fx.parts = []; fx.emitters = [];
    stage.innerHTML = "";
    bannerEl.innerHTML = "";
    vig.classList.remove("on");
    skipBtn.classList.remove("on");
    dotsEl.innerHTML = "";
    const cw = Math.round(Math.min(270, innerWidth * 0.7, (innerHeight - 300) * 5 / 7));
    ap.style.setProperty("--cw", `${cw}px`);
    const draw = DRAWS[drawIndex];
    ap.style.setProperty("--pc", draw.pc);
    $("apDraw").textContent = `Tirage : ${draw.name} ↻`;
    run = { timers: [], draw, cw, idx: 0, phase: "pack", items: makeDraw(), emitter: null, dead: false };
    run.rays = el("div", "ap-rays", "<i></i><i></i>");
    run.ring = el("div", "ap-ring");
    run.cap = el("div", "ap-cap");
    stage.append(run.rays, run.ring, run.cap);
    run.cards = run.items.map(it => { const c = buildCard(it); c.style.opacity = "0"; stage.appendChild(c); return c; });
    const r = run;
    const pack = buildPack();
    setHint("");
    await decodeAll(run.cards);
    if (run !== r) return;
    pack.classList.add("ready");
    setHint("Glisse ton doigt le long du haut pour l'ouvrir");
    await tearGesture(pack);
    if (run !== r) return;
    setHint("");
    await deckOut(pack);
    if (run !== r) return;
    layoutStack(false);
    arm();
  }

  $("apDraw").addEventListener("click", () => { drawIndex = (drawIndex + 1) % DRAWS.length; start(); });
  skipBtn.addEventListener("click", skipAhead);
  fxResize();
  window.addEventListener("resize", fxResize);
  // Le son ne peut démarrer qu'après un premier geste
  document.addEventListener("pointerdown", () => sfx("sfxCtx"), { once: true });
  start();
})();
