// ============================================================
// Stellaire TCG — Page d'essai : 5 façons d'ouvrir un booster (ouverture.html)
// Site de test seulement : rien n'est ajouté à la collection.
//
// Règles communes aux 5 :
//  - les images des cartes sont téléchargées ET décodées avant qu'on puisse ouvrir
//    le booster (il « respire » plus fort quand il est prêt) : rien ne se fige ;
//  - on n'anime que transform et opacity ;
//  - la meilleure carte est toujours la dernière, et chaque direction a son « indice »
//    qui fait monter le suspense avant les grosses cartes ;
//  - le dos des cartes reprend l'image du booster ouvert (img/dos/<booster>.png).
// ============================================================
(() => {
  const $ = id => document.getElementById(id);
  const ap = $("ap"), stage = $("apStage"), hintEl = $("apHint"), countEl = $("apCount");
  const tintEl = $("apTint"), bannerEl = $("apBanner");

  const COLORS = {
    "Commune": "#c79a6b", "Peu commune": "#3ccf8e", "Rare": "#4d8ff0", "Ultra Rare": "#a56cf2",
    "Légendaire": "#ffcf4d", "Mythique": "#ff5f9a", "Shiny R": "#5fe0d0", "Shiny SR": "#7fd3ff",
    "Shiny UR": "#ffd36e", "Shiny Stellaire": "#ff8fd8", "Méga": "#c79bff"
  };
  // Échelle de la « montée » : blanc, bleu, violet, or, prisme
  const LADDER = ["#ffffff", "#4d8ff0", "#a56cf2", "#ffcf4d", "#ff8fd8"];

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

  const DIRS = [
    { id: 1, name: "La Pile", pitch: "Rapide et nerveux. Avant une grosse carte, la tranche s'allume et la carte tremble.", run: dirPile },
    { id: 2, name: "L'Éventail", pitch: "Tu choisis l'ordre. Les étincelles sur les dos trahissent les grosses cartes.", run: dirFan },
    { id: 3, name: "Le Ciel", pitch: "Le booster devient une constellation. Plus l'étoile brille, plus la carte est rare.", run: dirSky },
    { id: 4, name: "La Charge", pitch: "Maintiens la carte : la lumière monte blanc, bleu, violet, or… jusqu'où ?", run: dirCharge },
    { id: 5, name: "Le Grattage", pitch: "Gratte le dos au doigt. La poussière prend la couleur de la rareté.", run: dirScratch }
  ];
  const DRAWS = [
    { name: "Légendaire", pack: "legend", recipe: ["Commune", "Commune", "Peu commune", "Peu commune", "Rare", "Légendaire"] },
    { name: "Shiny", pack: "shiny", recipe: ["Commune", "Commune", "Peu commune", "Rare", "Ultra Rare", "Shiny UR"] },
    { name: "Méga", pack: "standard", recipe: ["Commune", "Peu commune", "Peu commune", "Rare", "Rare", "Méga"] },
    { name: "Ordinaire", pack: "standard", recipe: ["Commune", "Commune", "Peu commune", "Peu commune", "Rare", "Ultra Rare"] }
  ];
  const LABELS = { "Mythique": "MYTHIQUE", "Légendaire": "LÉGENDAIRE", "Ultra Rare": "ULTRA RARE", "Shiny SR": "SHINY", "Shiny UR": "SHINY UR", "Shiny Stellaire": "SHINY STELLAIRE", "Méga": "MÉGA" };

  const params = new URLSearchParams(location.search);
  let dirIndex = Math.max(0, Math.min(4, (Number(params.get("d")) || 1) - 1));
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
  const setHint = (t) => { hintEl.classList.toggle("off", !t); if (t) hintEl.textContent = t; };
  const setCount = (t) => { countEl.textContent = t || ""; };
  const abs = path => new URL(path, location.href).href;
  const nameOf = item => (item.mega ? megaFullName(item.mega) : item.dex.name);

  // Déplace un élément (transform seulement), joué par la carte graphique
  function moveTo(node, tf, ms = 450, easing = "cubic-bezier(0.2, 0.9, 0.25, 1)", extra) {
    const from = node._tf || "translate3d(0,0,0)";
    return new Promise(res => {
      if (!node.animate) { node.style.transform = tf; node._tf = tf; res(); return; }
      const a = node.animate([Object.assign({ transform: from }, extra && extra[0]), Object.assign({ transform: tf }, extra && extra[1])], { duration: ms, easing, fill: "forwards" });
      node._anim = a;
      const done = () => { node.style.transform = tf; node._tf = tf; if (extra && extra[1] && extra[1].opacity != null) node.style.opacity = extra[1].opacity; a.cancel(); res(); };
      a.onfinish = done;
    });
  }
  function place(node, tf) { node.style.transform = tf; node._tf = tf; }

  // ---------- Tirage ----------
  function pick(rarity) {
    if (rarity === "Méga") {
      const m = MEGA_CARDS[Math.floor(Math.random() * MEGA_CARDS.length)];
      return megaCardObj(m);
    }
    const shiny = rarity.startsWith("Shiny");
    const pool = poolOfRarity(DEX, rarity, shiny);
    const dex = pool[Math.floor(Math.random() * pool.length)] || DEX[0];
    return { dex, shiny, rarity };
  }
  function makeDraw() {
    const d = DRAWS[drawIndex];
    const seen = new Set();
    const items = d.recipe.map(r => {
      let it; let n = 0;
      do { it = pick(r); n++; } while (seen.has(it.dex.id) && n < 20);
      seen.add(it.dex.id);
      it.isNew = Math.random() < 0.5 || level(it) >= 3;
      return it;
    });
    return items; // déjà de la plus petite à la plus grosse
  }

  // ---------- Une carte ----------
  function buildCard(item) {
    const c = el("div", "ap-card");
    c.style.setProperty("--rc", COLORS[item.rarity] || "#fff");
    c.style.setProperty("--back", `url("${abs(`img/dos/${run.pack}.png`)}")`);
    c.innerHTML = `
      <div class="ap-aura"></div>
      <div class="ap-edge"></div>
      <div class="ap-shadow"></div>
      <div class="ap-card-in">
        <div class="ap-face ap-back"><div class="ap-sheen"></div><div class="ap-spark"></div><div class="ap-fill"><i></i></div></div>
        <div class="ap-face ap-front"></div>
      </div>`;
    c.querySelector(".ap-front").appendChild(buildCardElement(item, { ownedCount: 1, eager: true, noClick: true }));
    c._item = item;
    return c;
  }

  // Images téléchargées et décodées avant de pouvoir ouvrir (au plus 6 s d'attente)
  function decodeAll(cards) {
    const imgs = cards.flatMap(c => Array.from(c.querySelectorAll("img")));
    const back = new Image(); back.src = `img/dos/${run.pack}.png`; imgs.push(back);
    const one = img => (img.decode ? img.decode().catch(() => null) : Promise.resolve());
    return Promise.race([Promise.all(imgs.map(one)), new Promise(r => setTimeout(r, 6000))]);
  }

  function flip(card, slow) {
    card.classList.toggle("slow", !!slow);
    card.classList.add("flipped");
    if (typeof sfxFlip === "function") sfxFlip(0.06);
  }

  // ---------- Effets ----------
  const fx = { cv: $("apFx"), ctx: null, parts: [], on: false, dpr: 1 };
  function fxResize() {
    fx.dpr = Math.min(2, window.devicePixelRatio || 1);
    fx.cv.width = innerWidth * fx.dpr; fx.cv.height = innerHeight * fx.dpr;
    fx.ctx = fx.cv.getContext("2d");
    fx.ctx.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
  }
  function burst(x, y, colors, n = 40, o = {}) {
    const sp = o.speed || [2, 8];
    for (let i = 0; i < n; i++) {
      const a = o.angle != null ? o.angle + rnd(-o.spread / 2, o.spread / 2) : Math.random() * Math.PI * 2;
      const v = rnd(sp[0], sp[1]);
      fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: rnd(0.012, 0.028), size: rnd(1.5, o.big ? 5 : 3.5), c: colors[i % colors.length], star: Math.random() < 0.35, g: o.gravity == null ? 0.06 : o.gravity });
    }
    if (!fx.on) { fx.on = true; requestAnimationFrame(fxLoop); }
  }
  function fxLoop() {
    const ctx = fx.ctx;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    fx.parts = fx.parts.filter(p => p.life > 0);
    for (const p of fx.parts) {
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.985; p.life -= p.decay;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.c;
      if (p.star) {
        const s = p.size * 1.8;
        ctx.fillRect(p.x - s, p.y - 0.6, s * 2, 1.2);
        ctx.fillRect(p.x - 0.6, p.y - s, 1.2, s * 2);
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (fx.parts.length) requestAnimationFrame(fxLoop); else { fx.on = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  function tint(color, strength = 0.5, ms = 900) {
    tintEl.style.setProperty("--tc", color);
    tintEl.style.opacity = String(strength);
    if (ms) later(() => { tintEl.style.opacity = "0"; }, ms);
  }
  function banner(item) {
    const label = LABELS[item.rarity];
    if (!label) return;
    bannerEl.className = "ap-banner";
    bannerEl.style.setProperty("--rc", COLORS[item.rarity]);
    bannerEl.innerHTML = `<b>${escapeHTML(label)}</b>${item.isNew ? "<small>Nouvelle carte !</small>" : ""}`;
    later(() => bannerEl.classList.add("out"), level(item) >= 3 ? 2200 : 1500);
  }
  function palette(item) {
    const L = level(item), rc = COLORS[item.rarity];
    if (item.shiny) return ["#ffffff", "#bfe6ff", "#ffc8f0", "#fff3b0", rc];
    if (L >= 4) return ["#ffffff", "#ff8fd8", "#c9a0ff", "#8fe3ff", "#ffe28a"];
    if (L === 3) return ["#ffffff", "#ffe28a", "#ffcf4d", "#ff9d3d"];
    return ["#ffffff", rc, rc];
  }
  // Le moment de la révélation : plus c'est rare, plus c'est fort
  function celebrate(item, card) {
    const L = level(item);
    if (typeof sfxReveal === "function") sfxReveal(item);
    if (L >= 1) card.classList.add("lit");
    const { x, y } = center(card);
    if (L >= 2) {
      tint(COLORS[item.rarity], L >= 3 ? 0.7 : 0.4, L >= 3 ? 1400 : 800);
      burst(x, y, palette(item), 30 + L * 22, { speed: [2, 6 + L * 1.5], big: L >= 3 });
      banner(item);
      vibrate(L >= 3 ? [30, 40, 60] : 25);
    } else if (L === 1) {
      burst(x, y, palette(item), 14, { speed: [1.5, 4] });
    }
    if (L >= 3) {
      card.classList.add("blaze");
      later(() => card.classList.remove("blaze"), 1400);
      later(() => burst(x, y - 20, palette(item), 50, { speed: [4, 11], big: true, gravity: 0.1 }), 180);
    }
  }
  function caption(item, card) {
    let cap = stage.querySelector(".ap-cap");
    if (!cap) { cap = el("div", "ap-cap"); stage.appendChild(cap); }
    const r = card.querySelector(".ap-card-in").getBoundingClientRect();
    cap.style.top = `${Math.min(innerHeight - 110, r.bottom + 12)}px`;
    cap.style.setProperty("--rc", COLORS[item.rarity]);
    cap.innerHTML = `<b>${escapeHTML(nameOf(item))}</b><span>${escapeHTML(item.rarity)}</span>${item.isNew ? "<em>✦ Nouvelle</em>" : ""}`;
    cap.classList.remove("show"); void cap.offsetWidth; cap.classList.add("show");
  }
  function hideCaption() { const c = stage.querySelector(".ap-cap"); if (c) c.classList.remove("show"); }

  // Petite pile des cartes vues, en bas
  function buildPile(n) {
    const p = el("div", "ap-pile");
    p.innerHTML = "<i></i>".repeat(n);
    stage.appendChild(p);
    return p;
  }
  async function toPile(card, i) {
    const slot = stage.querySelector(`.ap-pile i:nth-child(${i + 1})`);
    hideCaption();
    if (typeof sfxFlip === "function") sfxFlip(0.04);
    if (!slot) { card.remove(); return; }
    const a = center(card.querySelector(".ap-card-in")), b = center(slot);
    const s = b.r.width / a.r.width;
    card.style.zIndex = "40";
    await moveTo(card, `translate3d(${(b.x - a.x).toFixed(1)}px, ${(b.y - a.y).toFixed(1)}px, 0) scale(${s.toFixed(3)})`, 420, "cubic-bezier(0.5, 0, 0.2, 1)", [{ opacity: 1 }, { opacity: 0.2 }]);
    slot.style.setProperty("--rc", COLORS[card._item.rarity]);
    slot.classList.add("on");
    card.remove();
  }

  // ---------- Le booster ----------
  function jagged() {
    const line = 12, n = 30, pts = [];
    let drift = 0;
    for (let i = 0; i <= n; i++) {
      let x = (i / n) * 100;
      if (i > 0 && i < n) x += (Math.random() - 0.5) * 2;
      drift = Math.max(-1, Math.min(1, drift + (Math.random() - 0.5) * 0.6));
      const tooth = (i % 2 ? 1 : -1) * (0.3 + Math.random() * 0.7);
      pts.push([x, i === 0 || i === n ? line : line + drift + tooth]);
    }
    const p = ([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`;
    return {
      top: `polygon(0 0, 100% 0, ${pts.slice().reverse().map(p).join(", ")})`,
      body: `polygon(${pts.map(p).join(", ")}, 100% 100%, 0 100%)`
    };
  }
  function buildPack() {
    const pack = el("div", "ap-pack idle", `
      <div class="ap-pack-glow"></div>
      <div class="ap-pack-part ap-pack-body"></div>
      <div class="ap-pack-part ap-pack-top"></div>
      <div class="ap-pack-seam"></div>`);
    const j = jagged();
    pack.style.setProperty("--pack", `url("${abs(`img/boosters/${run.pack}.webp`)}")`);
    pack.style.setProperty("--clip-top", j.top);
    pack.style.setProperty("--clip-body", j.body);
    stage.appendChild(pack);
    pack._tf = "translate(-50%, -50%)";
    return pack;
  }

  // Déchirer : glisser le doigt à travers le booster (ou le toucher)
  function tearGesture(pack) {
    return new Promise(resolve => {
      const top = pack.querySelector(".ap-pack-top"), seam = pack.querySelector(".ap-pack-seam");
      let x0 = 0, t0 = 0, p = 0, dir = 1, down = false, done = false;
      const finish = async () => {
        if (done) return; done = true;
        pack.classList.remove("idle");
        if (typeof sfxTear === "function") sfxTear();
        vibrate(18);
        const r = pack.getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + r.height * 0.12, ["#ffffff", "#fff3c4", "#ffe28a"], 46, { angle: -Math.PI / 2, spread: Math.PI * 0.9, speed: [3, 9] });
        seam.style.transition = "opacity 0.15s ease"; seam.style.opacity = "1";
        top.style.transformOrigin = dir > 0 ? "0% 12%" : "100% 12%";
        await moveTo(top, `translate3d(${dir * r.width * 0.9}px, ${-r.height * 0.35}px, 0) rotate(${dir * 38}deg)`, 480, "cubic-bezier(0.3, 0, 0.6, 1)", [{ opacity: 1 }, { opacity: 0 }]);
        resolve(pack);
      };
      pack.addEventListener("pointerdown", e => {
        if (!pack.classList.contains("ready") || done) return;
        down = true; x0 = e.clientX; t0 = performance.now(); p = 0;
        pack.classList.remove("idle");
        pack.setPointerCapture(e.pointerId);
      });
      pack.addEventListener("pointermove", e => {
        if (!down || done) return;
        const dx = e.clientX - x0;
        dir = dx >= 0 ? 1 : -1;
        p = Math.min(1, Math.abs(dx) / (pack.offsetWidth * 0.75));
        top.style.transformOrigin = dir > 0 ? "0% 12%" : "100% 12%";
        place(top, `translate3d(${dir * p * 10}px, ${-p * 8}px, 0) rotate(${dir * p * 10}deg)`);
        seam.style.opacity = String(p);
        if (p >= 1) { down = false; finish(); }
      });
      const up = () => {
        if (!down || done) return;
        down = false;
        const quick = performance.now() - t0 < 260 && p < 0.08;
        if (p > 0.4 || quick) finish();
        else { moveTo(top, "translate3d(0,0,0)", 250); seam.style.opacity = "0"; }
      };
      pack.addEventListener("pointerup", up);
      pack.addEventListener("pointercancel", up);
    });
  }

  // Le paquet de cartes sort par l'ouverture, puis le booster tombe
  async function riseDeck(pack, cards) {
    const ph = pack.offsetHeight;
    cards.forEach((c, i) => { c.style.zIndex = String(18 - i); place(c, `translate3d(0, ${ph * 0.12}px, 0) scale(0.9)`); c.style.opacity = "1"; });
    pack.style.zIndex = "20";
    await Promise.all(cards.map((c, i) => moveTo(c, `translate3d(0, ${-ph * 0.38}px, 0) scale(0.9)`, 520, "cubic-bezier(0.3, 0, 0.3, 1)")));
    if (typeof sfxThump === "function") sfxThump();
    moveTo(pack, `translate(-50%, ${innerHeight * 0.75}px)`, 520, "cubic-bezier(0.5, 0, 0.8, 0.4)", [{ opacity: 1 }, { opacity: 0 }]).then(() => pack.remove());
    await Promise.all(cards.map((c, i) => moveTo(c, `translate3d(0, ${i * 3}px, 0) scale(1)`, 460, "cubic-bezier(0.2, 1.25, 0.4, 1)")));
  }

  // ---------- Démarrage commun ----------
  async function start() {
    if (run) { run.timers.forEach(clearTimeout); run.dead = true; }
    fx.parts = [];
    stage.innerHTML = "";
    tintEl.style.opacity = "0";
    bannerEl.innerHTML = "";
    const cw = Math.round(Math.min(250, innerWidth * 0.64, (innerHeight - 250) * 5 / 7));
    ap.style.setProperty("--cw", `${cw}px`);
    run = { timers: [], pack: DRAWS[drawIndex].pack, items: null, dead: false };
    run.items = makeDraw();
    renderTop();
    const dim = el("div", "ap-dim"); stage.appendChild(dim); run.dim = dim;
    run.cards = run.items.map(it => { const c = buildCard(it); c.style.opacity = "0"; stage.appendChild(c); return c; });
    setCount("");
    const r = run;
    const pack = buildPack();
    setHint("Préparation des cartes…");
    await decodeAll(run.cards);
    if (run !== r) return;
    pack.classList.add("ready");
    DIRS[dirIndex].run(pack);
  }

  // ============================================================
  // 1. La Pile
  // ============================================================
  async function dirPile(pack) {
    setHint("Glisse ton doigt sur le booster pour le déchirer");
    await tearGesture(pack);
    setHint("");
    await riseDeck(pack, run.cards);
    buildPile(run.cards.length);
    let i = 0;
    const r = run;
    const arm = () => {
      if (run !== r) return;
      const card = run.cards[i], item = card._item, L = level(item);
      setCount(`Carte ${i + 1} / ${run.cards.length}`);
      setHint(L >= 2 ? "Quelque chose brille…" : "Touche la carte");
      if (L >= 2) later(() => card.classList.add("edge"), 250);
      if (L >= 3) later(() => { card.classList.add("shake"); vibrate([10, 50, 10]); }, 700);
      let state = "back";
      const onTap = async () => {
        if (run !== r) return;
        if (state === "back") {
          state = "busy";
          if (L >= 2) {
            run.dim.classList.add("on");
            if (typeof sfxCharge === "function") sfxCharge(L >= 3 ? 900 : 500);
            card.classList.add("blaze");
            await wait(L >= 3 ? 900 : 450);
            card.classList.remove("blaze", "shake", "edge");
          }
          flip(card, L >= 2);
          await wait(L >= 2 ? 520 : 160);
          celebrate(item, card);
          caption(item, card);
          run.dim.classList.remove("on");
          setHint(i < run.cards.length - 1 ? "Touche ou glisse pour la suivante" : "Touche pour le récapitulatif");
          await wait(L >= 2 ? 600 : 120);
          state = "front";
        } else if (state === "front") {
          state = "gone";
          card.removeEventListener("pointerup", onTap);
          toPile(card, i);
          i += 1;
          if (i < run.cards.length) later(arm, 60); else later(recap, 600);
        }
      };
      card.addEventListener("pointerup", onTap);
    };
    arm();
  }

  // ============================================================
  // 2. L'Éventail
  // ============================================================
  async function dirFan(pack) {
    setHint("Glisse ton doigt sur le booster pour le déchirer");
    await tearGesture(pack);
    setHint("");
    await riseDeck(pack, run.cards);
    const n = run.cards.length;
    // Les cartes sont mélangées dans l'éventail : il faut trouver la grosse
    const order = run.cards.slice().sort(() => Math.random() - 0.5);
    const cw = parseFloat(getComputedStyle(ap).getPropertyValue("--cw"));
    const scale = Math.min(0.56, (innerWidth - 16) / (cw * ((n - 1) * 0.44 + 1.3)));
    const slot = k => {
      const t = k / (n - 1) - 0.5;
      const x = t * cw * scale * 0.44 * (n - 1);
      const y = innerHeight * 0.05 + (t * t) * cw * scale * 0.9;
      return `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${(t * 26).toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    };
    if (typeof sfxFlip === "function") sfxFlip(0.05);
    await Promise.all(order.map((c, k) => { c.style.zIndex = String(10 + k); return moveTo(c, slot(k), 520 + k * 50, "cubic-bezier(0.2, 1.2, 0.4, 1)"); }));
    // Les indices : étincelles et cartes qui flottent
    order.forEach(c => {
      const L = level(c._item);
      if (L === 1) c.classList.add("sp1");
      if (L >= 2) c.classList.add("sp2");
      if (L >= 3) c.classList.add("float");
    });
    setHint("Touche une carte pour la retourner");
    run.dim.style.zIndex = "50";
    let left = n, busy = false, focus = null;
    const r = run;
    const smallBtn = el("button", "ap-btn", "Retourner les petites");
    smallBtn.type = "button";
    stage.appendChild(smallBtn);
    smallBtn.addEventListener("click", () => {
      if (busy || focus) return;
      order.forEach(c => { if (!c._seen && level(c._item) === 0) { c._seen = true; left--; flip(c); } });
      smallBtn.remove();
      if (left === 0) later(recap, 900);
    });
    const back = async () => {
      const c = focus; focus = null;
      hideCaption();
      run.dim.classList.remove("on");
      smallBtn.style.opacity = "";
      await moveTo(c, slot(order.indexOf(c)), 420, "cubic-bezier(0.4, 0, 0.2, 1)");
      c.style.zIndex = String(10 + order.indexOf(c));
      busy = false;
      if (left === 0) later(recap, 500);
    };
    order.forEach((c, k) => c.addEventListener("pointerup", async () => {
      if (run !== r) return;
      if (focus) { if (!busy) { busy = true; back(); } return; }
      if (busy || c._seen) return;
      busy = true; c._seen = true; left--;
      focus = c;
      const item = c._item, L = level(item);
      c.classList.remove("float", "sp1", "sp2");
      c.style.zIndex = "60";
      run.dim.classList.add("on");
      smallBtn.style.opacity = "0";
      setCount(`${n - left} / ${n}`);
      await moveTo(c, "translate3d(0, -10px, 0) rotate(0deg) scale(1)", 420, "cubic-bezier(0.2, 1.1, 0.3, 1)");
      if (L >= 2) {
        c.classList.add("shake", "edge");
        if (typeof sfxCharge === "function") sfxCharge(L >= 3 ? 900 : 450);
        await wait(L >= 3 ? 900 : 420);
        c.classList.remove("shake", "edge");
      }
      flip(c, L >= 2);
      await wait(L >= 2 ? 520 : 160);
      celebrate(item, c);
      caption(item, c);
      setHint("Touche pour la reposer");
      await wait(300);
      busy = false;
    }));
  }

  // ============================================================
  // 3. Le Ciel
  // ============================================================
  const SKY_POINTS = [[22, 34], [50, 26], [78, 36], [70, 58], [36, 62], [52, 46]];
  async function dirSky(pack) {
    setHint("Maintiens le booster appuyé");
    await holdGesture(pack, 800);
    setHint("");
    // Le booster se résorbe en un point de lumière… puis le ciel s'ouvre
    const r0 = pack.getBoundingClientRect();
    if (typeof sfxCharge === "function") sfxCharge(400);
    await moveTo(pack, "translate(-50%, -50%) scale(0.05) rotate(120deg)", 380, "cubic-bezier(0.6, 0, 0.9, 0.5)", [{ opacity: 1 }, { opacity: 0.6 }]);
    pack.remove();
    tint("#ffffff", 0.9, 250);
    vibrate(30);
    burst(r0.left + r0.width / 2, r0.top + r0.height / 2, ["#ffffff", "#fff3c4", "#bfe6ff", "#c9a0ff"], 90, { speed: [3, 12], gravity: 0 });
    if (typeof sfxThump === "function") sfxThump();
    const sky = el("div", "ap-sky");
    const pts = SKY_POINTS.map(([x, y]) => [x, 24 + (y - 26) / 36 * 44]);
    sky.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${[[0, 1], [1, 2], [2, 3], [3, 5], [5, 4], [4, 0], [5, 1]].map(([a, b]) => `<line x1="${pts[a][0]}" y1="${pts[a][1]}" x2="${pts[b][0]}" y2="${pts[b][1]}" vector-effect="non-scaling-stroke" />`).join("")}</svg>`;
    stage.appendChild(sky);
    requestAnimationFrame(() => sky.classList.add("on"));
    // On répartit les cartes au hasard sur les étoiles
    const spots = run.cards.map((c, i) => i).sort(() => Math.random() - 0.5);
    const stars = run.cards.map((c, i) => {
      const L = level(c._item);
      const [x, y] = pts[spots[i]];
      const st = el("button", "ap-star");
      st.type = "button";
      st.style.left = `${x}%`; st.style.top = `${y}%`;
      st.style.setProperty("--rc", L === 0 ? "#dfe6ff" : LADDER[L]);
      st.style.setProperty("--s", [0.55, 0.72, 0.9, 1.12, 1.35][L]);
      st.style.setProperty("--rays", [0.15, 0.3, 0.5, 0.8, 1][L]);
      st.style.setProperty("--tw", `${[3, 2.4, 1.8, 1.3, 1][L]}s`);
      st.setAttribute("aria-label", "Étoile");
      sky.appendChild(st);
      c._star = st;
      return st;
    });
    for (let k = 0; k < stars.length; k++) {
      later(() => { stars[k].classList.add("in"); if (typeof sfxTone === "function") sfxTone({ f: 880 + k * 120, dur: 0.25, type: "sine", vol: 0.03 }); }, 300 + k * 140);
    }
    await wait(300 + stars.length * 140 + 200);
    setHint("Touche une étoile");
    let busy = false, focus = null, left = stars.length;
    const r = run;
    const putBack = async () => {
      const c = focus; focus = null;
      hideCaption();
      run.dim.classList.remove("on");
      const a = center(c.querySelector(".ap-card-in")), b = center(c._star);
      const s = 40 / a.r.width;
      await moveTo(c, `translate3d(${(b.x - a.x).toFixed(1)}px, ${(b.y - a.y - 6).toFixed(1)}px, 0) scale(${s.toFixed(3)})`, 460, "cubic-bezier(0.5, 0, 0.2, 1)");
      c.style.zIndex = "13";
      busy = false;
      if (left === 0) { setHint(""); later(recap, 700); } else setHint("Touche une autre étoile");
    };
    stage.addEventListener("pointerup", e => {
      if (run !== r || !focus || busy) return;
      if (e.target.closest(".ap-star")) return;
      busy = true; putBack();
    });
    run.cards.forEach(c => c._star.addEventListener("click", async () => {
      if (run !== r || busy) return;
      if (focus) { busy = true; await putBack(); return; }
      busy = true; left--;
      focus = c;
      const item = c._item, L = level(item);
      const st = c._star;
      st.classList.add("done");
      setCount(`${stars.length - left} / ${stars.length}`);
      setHint("");
      // L'étoile se gonfle (plus longtemps si elle est rare), puis la carte en jaillit
      if (L >= 2) {
        run.dim.classList.add("on");
        tint(LADDER[L], 0.35, 0);
        if (typeof sfxCharge === "function") sfxCharge(L >= 3 ? 1000 : 550);
        await moveTo(st, `scale(${L >= 3 ? 2.6 : 1.9})`, L >= 3 ? 1000 : 550, "cubic-bezier(0.5, 0, 0.9, 0.6)");
        tintEl.style.opacity = "0";
      }
      const b = center(st);
      c.classList.add("flipped"); c.querySelector(".ap-card-in").style.transition = "none";
      c.style.opacity = "1";
      c.style.zIndex = "60";
      const a0 = center(c.querySelector(".ap-card-in"));
      const s0 = 0.06;
      place(c, `translate3d(${(b.x - a0.x).toFixed(1)}px, ${(b.y - a0.y).toFixed(1)}px, 0) scale(${s0})`);
      void c.offsetWidth;
      st.style.opacity = "0.15";
      burst(b.x, b.y, palette(item), 20 + L * 10, { speed: [2, 6] });
      await moveTo(c, "translate3d(0, -10px, 0) scale(1)", 520, "cubic-bezier(0.2, 1.3, 0.35, 1)");
      celebrate(item, c);
      caption(item, c);
      setHint("Touche pour la ranger dans le ciel");
      await wait(L >= 2 ? 500 : 150);
      busy = false;
    }));
  }

  function holdGesture(pack, ms) {
    return new Promise(resolve => {
      let t = null, done = false;
      const parts = pack.querySelectorAll(".ap-pack-part");
      const startHold = e => {
        if (done || !pack.classList.contains("ready")) return;
        pack.setPointerCapture(e.pointerId);
        pack.classList.remove("idle");
        parts.forEach(p => { p.style.transition = `transform ${ms}ms cubic-bezier(0.4, 0, 1, 1)`; p.style.transform = "scale(0.88)"; });
        pack.querySelector(".ap-pack-glow").style.transition = `transform ${ms}ms ease`;
        pack.querySelector(".ap-pack-glow").style.transform = "scale(1.4)";
        vibrate(10);
        t = setTimeout(() => { done = true; resolve(); }, ms);
      };
      const stop = () => {
        if (done) return;
        clearTimeout(t);
        parts.forEach(p => { p.style.transition = "transform 0.25s ease"; p.style.transform = ""; });
        pack.querySelector(".ap-pack-glow").style.transform = "";
      };
      pack.addEventListener("pointerdown", startHold);
      pack.addEventListener("pointerup", stop);
      pack.addEventListener("pointercancel", stop);
    });
  }

  // ============================================================
  // 4. La Charge
  // ============================================================
  async function dirCharge(pack) {
    // On tire le booster vers le bas : il glisse et laisse le paquet
    setHint("Tire le booster vers le bas");
    run.cards.forEach((c, i) => { c.style.opacity = "1"; c.style.zIndex = String(18 - i); place(c, `translate3d(0, ${i * 3}px, 0)`); });
    await pullGesture(pack);
    setHint("");
    buildPile(run.cards.length);
    const gauge = el("div", "ap-gauge", LADDER.map(() => "<i></i>").join(""));
    stage.appendChild(gauge);
    const card0 = run.cards[0].querySelector(".ap-card-in").getBoundingClientRect();
    gauge.style.top = `${card0.bottom + 34}px`;
    let i = 0;
    const r = run;
    const arm = () => {
      if (run !== r) return;
      const card = run.cards[i], item = card._item, L = level(item);
      const fill = card.querySelector(".ap-fill");
      gauge.style.opacity = "1";
      gauge.querySelectorAll("i").forEach(g => g.classList.remove("on"));
      setCount(`Carte ${i + 1} / ${run.cards.length}`);
      setHint("Maintiens la carte appuyée");
      let step = 0, f = 0, holding = false, last = 0, state = "back", raf = 0;
      const STEP_MS = [380, 620, 720, 820, 900];
      const setStep = s => {
        fill.style.setProperty("--fc", LADDER[s]);
        const g = gauge.children[s];
        g.style.setProperty("--gc", LADDER[s]);
        g.classList.add("on");
      };
      setStep(0);
      const tick = now => {
        if (run !== r || state !== "back") return;
        const dt = Math.min(50, now - last); last = now;
        if (holding) f += dt / STEP_MS[step];
        else f = Math.max(step === 0 ? 0 : 0.0, f - dt / 1600);
        if (f >= 1) {
          if (step < L) {
            // On monte d'un cran : ding, la couleur change, ça tremble un peu plus
            step += 1; f = 0;
            setStep(step);
            if (typeof sfxTone === "function") sfxTone({ f: 660 * Math.pow(1.26, step), dur: 0.3, type: "triangle", vol: 0.07 });
            vibrate(12 + step * 6);
            card.classList.add("shake");
            if (step >= 2) { tint(LADDER[step], 0.2 + step * 0.08, 500); run.dim.classList.add("on"); }
            const { x, y } = center(card);
            burst(x, y + card.offsetHeight * 0.3, [LADDER[step], "#ffffff"], 10 + step * 6, { speed: [1, 4], gravity: -0.02 });
          } else {
            state = "busy";
            fill.style.setProperty("--f", "1");
            reveal();
            return;
          }
        }
        fill.style.setProperty("--f", f.toFixed(3));
        raf = requestAnimationFrame(tick);
      };
      const reveal = async () => {
        card.classList.remove("shake");
        holding = false;
        flip(card, L >= 2);
        await wait(L >= 2 ? 520 : 170);
        fill.style.setProperty("--f", "0");
        celebrate(item, card);
        caption(item, card);
        run.dim.classList.remove("on");
        gauge.style.opacity = "0";
        setHint(i < run.cards.length - 1 ? "Touche pour la suivante" : "Touche pour le récapitulatif");
        await wait(L >= 2 ? 600 : 150);
        state = "front";
      };
      const down = e => {
        if (run !== r) return;
        if (state === "back") { holding = true; last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); card.setPointerCapture(e.pointerId); }
      };
      const up = () => {
        if (run !== r) return;
        if (state === "back") {
          holding = false;
          // Carte ordinaire : un simple toucher suffit
          if (L === 0 && step === 0) { f = 1; }
        } else if (state === "front") {
          state = "gone";
          card.removeEventListener("pointerdown", down);
          card.removeEventListener("pointerup", up);
          toPile(card, i);
          i += 1;
          if (i < run.cards.length) later(arm, 60); else { gauge.remove(); later(recap, 600); }
        }
      };
      card.addEventListener("pointerdown", down);
      card.addEventListener("pointerup", up);
      card.addEventListener("pointercancel", () => { holding = false; });
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    arm();
  }

  function pullGesture(pack) {
    return new Promise(resolve => {
      let y0 = 0, dy = 0, down = false, done = false;
      const go = async () => {
        if (done) return; done = true;
        if (typeof sfxTear === "function") sfxNoise({ dur: 0.35, from: 900, to: 3600, q: 0.6, vol: 0.12 });
        vibrate(15);
        pack.classList.remove("idle");
        await moveTo(pack, `translate(-50%, ${innerHeight * 0.7}px)`, 460, "cubic-bezier(0.5, 0, 0.8, 0.5)", [{ opacity: 1 }, { opacity: 0 }]);
        pack.remove();
        if (typeof sfxThump === "function") sfxThump();
        resolve();
      };
      pack.addEventListener("pointerdown", e => { if (!pack.classList.contains("ready") || done) return; down = true; y0 = e.clientY; dy = 0; pack.setPointerCapture(e.pointerId); pack.classList.remove("idle"); });
      pack.addEventListener("pointermove", e => {
        if (!down || done) return;
        dy = Math.max(0, e.clientY - y0);
        place(pack, `translate(-50%, calc(-50% + ${dy.toFixed(1)}px))`);
        if (dy > pack.offsetHeight * 0.45) { down = false; pack._tf = `translate(-50%, calc(-50% + ${dy.toFixed(1)}px))`; go(); }
      });
      const up = () => {
        if (!down || done) return;
        down = false;
        if (dy > pack.offsetHeight * 0.22 || dy < 6) { pack._tf = `translate(-50%, calc(-50% + ${dy.toFixed(1)}px))`; go(); }
        else moveTo(pack, "translate(-50%, -50%)", 260, "cubic-bezier(0.2, 1.3, 0.4, 1)");
      };
      pack.addEventListener("pointerup", up);
      pack.addEventListener("pointercancel", up);
    });
  }

  // ============================================================
  // 5. Le Grattage
  // ============================================================
  async function dirScratch(pack) {
    setHint("Glisse ton doigt sur le booster pour le déchirer");
    await tearGesture(pack);
    setHint("");
    await riseDeck(pack, run.cards);
    buildPile(run.cards.length);
    const backImg = new Image(); backImg.src = `img/dos/${run.pack}.png`;
    try { await backImg.decode(); } catch (e) { /* rien */ }
    let i = 0;
    const r = run;
    const btn = el("button", "ap-btn", "Tout gratter");
    btn.type = "button";
    stage.appendChild(btn);
    const arm = () => {
      if (run !== r) return;
      const card = run.cards[i], item = card._item, L = level(item);
      setCount(`Carte ${i + 1} / ${run.cards.length}`);
      setHint("Gratte la carte avec ton doigt");
      btn.style.display = "";
      // La carte est face visible… sous une couche à gratter (le dos)
      const inner = card.querySelector(".ap-card-in");
      inner.style.transition = "none";
      card.classList.add("flipped");
      const front = card.querySelector(".ap-front");
      const cv = el("canvas", "ap-scratch");
      const w = front.offsetWidth, h = front.offsetHeight, d = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * d); cv.height = Math.round(h * d);
      front.appendChild(cv);
      const ctx = cv.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(backImg, 0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.lineWidth = w * 0.2 * d;
      let px = null, moves = 0, state = "scratch";
      const dust = L === 0 ? ["#ffffff", "#d8d2c2"] : [LADDER[L], "#ffffff", LADDER[L]];
      const cleared = () => {
        const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let clear = 0, n = 0;
        for (let k = 3; k < data.length; k += 4 * 37) { n++; if (data[k] < 40) clear++; }
        return clear / n;
      };
      const done = async () => {
        if (state !== "scratch") return;
        state = "busy";
        btn.style.display = "none";
        cv.classList.add("gone");
        await wait(L >= 2 ? 200 : 80);
        celebrate(item, card);
        caption(item, card);
        setHint(i < run.cards.length - 1 ? "Touche pour la suivante" : "Touche pour le récapitulatif");
        await wait(L >= 2 ? 600 : 150);
        state = "front";
      };
      const pos = e => { const rr = cv.getBoundingClientRect(); return [(e.clientX - rr.left) * d, (e.clientY - rr.top) * d, e.clientX, e.clientY]; };
      cv.addEventListener("pointerdown", e => { if (state !== "scratch") return; cv.setPointerCapture(e.pointerId); px = pos(e); ctx.beginPath(); ctx.arc(px[0], px[1], ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); });
      cv.addEventListener("pointermove", e => {
        if (!px || state !== "scratch") return;
        const p = pos(e);
        ctx.beginPath(); ctx.moveTo(px[0], px[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
        if (Math.random() < 0.5) burst(p[2], p[3], dust, L >= 2 ? 3 : 2, { speed: [0.5, 2.5], gravity: 0.12 });
        if (Math.random() < 0.08 && typeof sfxNoise === "function") sfxNoise({ dur: 0.06, from: 2500, to: 4000, q: 1, vol: 0.025 });
        px = p;
        if (++moves % 10 === 0 && cleared() > 0.5) done();
      });
      const stopScratch = () => { px = null; };
      cv.addEventListener("pointerup", stopScratch);
      cv.addEventListener("pointercancel", stopScratch);
      btn.onclick = () => { if (run === r && state === "scratch") done(); };
      card.addEventListener("pointerup", () => {
        if (run !== r || state !== "front") return;
        state = "gone";
        toPile(card, i);
        i += 1;
        if (i < run.cards.length) later(arm, 60); else { btn.remove(); later(recap, 600); }
      });
    };
    arm();
  }

  // ============================================================
  // Récapitulatif
  // ============================================================
  function recap() {
    hideCaption();
    setHint(""); setCount("");
    run.dim.classList.remove("on");
    stage.querySelectorAll(".ap-card, .ap-pile, .ap-sky, .ap-btn, .ap-gauge").forEach(n => { n.style.transition = "opacity 0.3s ease"; n.style.opacity = "0"; });
    later(() => {
      stage.querySelectorAll(".ap-card, .ap-pile, .ap-sky, .ap-btn, .ap-gauge").forEach(n => n.remove());
      const box = el("div", "ap-recap");
      const items = run.items.slice().reverse();
      box.innerHTML = `<h2>Ton booster</h2><div class="ap-recap-grid"></div>
        <div class="ap-recap-actions"><button type="button" class="ghost" data-a="next">Direction suivante</button><button type="button" class="gold" data-a="again">Rejouer</button></div>`;
      const grid = box.querySelector(".ap-recap-grid");
      items.forEach((it, k) => {
        const cell = el("div");
        cell.style.animationDelay = `${k * 70}ms`;
        if (it.isNew) cell.appendChild(el("em", "", "Nouvelle"));
        cell.appendChild(buildCardElement(it, { ownedCount: 1, eager: true, noClick: true }));
        grid.appendChild(cell);
      });
      stage.appendChild(box);
      box.querySelector('[data-a="again"]').addEventListener("click", start);
      box.querySelector('[data-a="next"]').addEventListener("click", () => { dirIndex = (dirIndex + 1) % DIRS.length; start(); });
    }, 320);
  }

  // ---------- En-tête ----------
  function renderTop() {
    $("apDirs").innerHTML = DIRS.map((d, k) => `<button type="button" class="${k === dirIndex ? "on" : ""}" data-k="${k}"><b>${d.id}</b>${escapeHTML(d.name)}</button>`).join("");
    $("apPitch").textContent = DIRS[dirIndex].pitch;
    $("apDraw").textContent = `Tirage : ${DRAWS[drawIndex].name} ↻`;
    const on = $("apDirs").querySelector(".on");
    if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }
  $("apDirs").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    dirIndex = Number(b.dataset.k);
    start();
  });
  $("apDraw").addEventListener("click", () => { drawIndex = (drawIndex + 1) % DRAWS.length; start(); });

  fxResize();
  window.addEventListener("resize", fxResize);
  // Le son ne peut démarrer qu'après un premier geste
  document.addEventListener("pointerdown", () => { try { sfxCtx(); } catch (e) { /* rien */ } }, { once: true });
  start();
})();
