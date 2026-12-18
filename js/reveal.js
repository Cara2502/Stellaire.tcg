// ============================================================
// Stellaire TCG — Ouverture des boosters (CSS : css/ouverture.css)
// Déroulé classique :
//  1. on déchire le booster au doigt (ou d'un toucher), la lumière jaillit ;
//  2. le paquet sort du booster et se pose au centre ;
//  3. on retourne les cartes une à une (la meilleure en dernier) et on les lance
//     sur le côté. Une grosse carte se trahit (lumière qui fuit par ses bords) ;
//     quand on la touche, la tension monte palier par palier (blanc, bleu, violet,
//     or, prisme) jusqu'à sa vraie rareté, puis éclair, rayons, onde, bannière ;
//  4. récapitulatif, avec « Ouvrir encore » et « Terminer ».
// ×5 / ×10 : seules les grosses cartes passent une à une, le reste va au récapitulatif.
// Fluidité : images téléchargées ET décodées avant de pouvoir ouvrir ; on n'anime
// que transform et opacity ; une seule toile pour les particules, vide au repos.
// ============================================================

let revealActive = false;
let revealToken = 0;
let rv = null;            // l'ouverture en cours (null quand l'écran est fermé)

const REVEAL_COLORS = {
  "Commune": "#c79a6b",
  "Peu commune": "#3ccf8e",
  "Rare": "#4d8ff0",
  "Ultra Rare": "#a56cf2",
  "Légendaire": "#ffcf4d",
  "Mythique": "#ff5f9a",
  "Shiny R": "#5fe0d0",
  "Shiny SR": "#7fd3ff",
  "Shiny UR": "#ffd36e",
  "Shiny Stellaire": "#ff8fd8",
  "Méga": "#c79bff"
};

// De la plus petite à la plus grosse rareté
const SUMMARY_ORDER = RARITY_LOW_TO_HIGH.concat("Méga");

// Palier d'effets : "mythic" > "legendary" > "epic" > "rare" > "" (aussi utilisé par js/sons.js)
function rvTier(item) {
  return ["", "rare", "epic", "legendary", "mythic"][rvLevel(item)];
}
function rvLevel(item) {
  switch (item.rarity) {
    case "Mythique": case "Shiny Stellaire": case "Méga": return 4;
    case "Légendaire": case "Shiny UR": return 3;
    case "Ultra Rare": case "Shiny SR": return 2;
    case "Rare": case "Shiny R": return 1;
    default: return 0;
  }
}

// Paliers de la montée : blanc, bleu, violet, or, prisme
const RV_LADDER = ["#ffffff", "#5b9dff", "#b07bff", "#ffcf4d", "#ff8fd8"];
const RV_LABELS = { "Mythique": "MYTHIQUE", "Légendaire": "LÉGENDAIRE", "Ultra Rare": "ULTRA RARE", "Shiny SR": "SHINY", "Shiny UR": "SHINY UR", "Shiny Stellaire": "SHINY STELLAIRE", "Méga": "MÉGA" };
const RV_BACK = "img/dos/stellaire.png";

// Téléphones et petites machines : un peu moins de particules
const RV_LOW = (navigator.hardwareConcurrency || 4) <= 4;

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function rvColor(item) {
  return REVEAL_COLORS[item.rarity] || "#c9a45c";
}

function rvCardKey(item) {
  if (item.mega) return item.mega.code;
  return `${item.dex.id}_${item.shiny ? "S" : "N"}`;
}

function rvPackName(packId) {
  if (!packId || packId === "standard") return "Booster Standard";
  try { return getPackInfo(packId).name; } catch (e) { return "Booster"; }
}

// Couleur de la lumière du booster
function rvPackColor(packId) {
  if (!packId || packId === "standard") return "#ffcf6b";
  if (packId === "shiny") return "#8fdcff";
  if (packId === "legend") return "#ffb347";
  const [kind, value] = String(packId).split(":");
  if (kind === "type" && typeof TYPE_GLOW_COLORS !== "undefined" && TYPE_GLOW_COLORS[value]) return TYPE_GLOW_COLORS[value];
  return "#ffcf6b";
}

// Image du booster pour l'ouverture : la même, rendue opaque (img/ouverture/)
function rvPackArt(packId) {
  return getPackImage(packId).replace("img/boosters/", "img/ouverture/");
}

function rvVibrate(pattern) {
  if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) {} }
}

// ---------- Petits outils de l'ouverture ----------
// Minuterie liée à l'ouverture en cours : ignorée si l'écran a été fermé entre-temps
function rvLater(fn, ms) {
  if (!rv) return;
  const token = rv.token;
  const id = setTimeout(() => {
    if (rv && rv.token === token && revealActive) fn();
  }, ms);
  rv.timers.push(id);
}
const rvWait = ms => new Promise(res => rvLater(res, ms));

function rvClearTimers() {
  if (rv) rv.timers.forEach(clearTimeout);
}

function rvEl(tag, className, html) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (html != null) el.innerHTML = html;
  return el;
}

const rvAbs = path => new URL(path, location.href).href;
const rvCenter = node => { const r = node.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
const rvSfx = (name, ...args) => { try { if (typeof window[name] === "function") window[name](...args); } catch (e) { /* rien */ } };
const rvTone = o => rvSfx("sfxTone", o);
const rvNoise = o => rvSfx("sfxNoise", o);

// Déplace un élément (transform seulement), joué par la carte graphique
function rvMove(node, tf, ms = 450, easing = "cubic-bezier(0.2, 0.9, 0.25, 1)", op) {
  const from = node._tf || "translate3d(0,0,0)";
  return new Promise(res => {
    const k0 = { transform: from }, k1 = { transform: tf };
    if (op) { k0.opacity = op[0]; k1.opacity = op[1]; }
    const a = node.animate([k0, k1], { duration: ms, easing, fill: "forwards" });
    node._tf = tf;
    a.onfinish = () => { node.style.transform = tf; if (op) node.style.opacity = op[1]; a.cancel(); res(); };
  });
}
function rvPlace(node, tf) { node.style.transform = tf; node._tf = tf; }
function rvPulse(node, keys, ms, easing = "ease-out") { return node.animate(keys, { duration: ms, easing, fill: "both" }); }

function rvStage() { return document.getElementById("revealStageCenter"); }
function rvSetCounter(text) { document.getElementById("revealCounter").textContent = text; }
function rvSetHint(text) {
  const h = document.getElementById("ovHint");
  h.classList.toggle("off", !text);
  if (text) h.textContent = text;
}
function rvSetSkip(on) { document.getElementById("skipToSummaryBtn").classList.toggle("on", !!on); }

// ---------- Préchargement des images (fini les cartes sans Pokémon) ----------
// Les images décodées restent gardées en mémoire pendant l'ouverture : le navigateur
// ne les jette pas avant qu'on les affiche (gros tirages ×5 / ×10).
let rvImageKeep = [];

function preloadCardImages(cards, onProgress) {
  const seen = new Set();
  const jobs = [];
  rvImageKeep = [];
  let loaded = 0;
  const extra = [rvAbs(RV_BACK)];
  if (rv) extra.push(rvAbs(rvPackArt(rv.packId)));
  for (const src of extra) {
    const img = new Image();
    img.src = src;
    rvImageKeep.push(img);
    jobs.push(img.decode ? img.decode().catch(() => null) : Promise.resolve());
  }
  for (const c of cards) {
    const src = c.mega ? megaImage(c.mega) : getSpriteUrl(c.dex.id, c.shiny);
    if (seen.has(src)) continue;
    seen.add(src);
    jobs.push(new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        loaded += 1;
        if (onProgress) onProgress(loaded, seen.size);
        resolve();
      };
      const img = new Image();
      img.decoding = "async";
      img.fetchPriority = "high";
      img.onload = () => { if (img.decode) img.decode().then(finish, finish); else finish(); };
      img.onerror = () => {
        const fb = new Image();
        fb.onload = finish;
        fb.onerror = finish;
        fb.src = getFallbackSprite(c.dex.id);
        rvImageKeep.push(fb);
      };
      img.src = src;
      rvImageKeep.push(img);
    }));
  }
  // On attend toutes les images (15 s au maximum si le réseau est vraiment lent)
  return Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 15000))]);
}

// Miniatures des cartes tirées (celles du classeur et de l'accueil), en tâche de fond
// pendant l'animation : elles s'affichent tout de suite une fois l'ouverture finie.
function rvPrefetchThumbs(cards) {
  const seen = new Set();
  for (const c of cards) {
    const src = c.mega ? megaThumb(c.mega) : getSpriteThumbUrl(c.dex.id, c.shiny);
    if (seen.has(src)) continue;
    seen.add(src);
    const img = new Image();
    img.fetchPriority = "low";
    img.decoding = "async";
    img.src = src;
    rvImageKeep.push(img);
  }
}

// Décode les images des cartes déjà construites (cachées sous leur dos) : sans ça,
// le téléphone décode l'image du Pokémon au moment même du retournement (saccade).
function rvDecodeImages(root) {
  const jobs = Array.from(root.querySelectorAll("img")).map(img => (img.decode ? img.decode().catch(() => null) : null));
  return Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 4000))]);
}

function renderCounters() {
  document.getElementById("statBoosters").textContent = totalBoosters();
  document.getElementById("statOwned").textContent = Object.keys(state.collection).length;
  if (typeof renderOpenButtons === "function") renderOpenButtons();
}

// ============================================================
// Ouvrir 1, 5 ou 10 boosters
// ============================================================
function packsAvailable(packId) {
  if (!packId || packId === "standard") return totalBoosters();
  return Math.max(0, Number(state.packs[packId]) || 0);
}

function openPacks(packId, n) {
  if (revealActive) return false; // évite le double appui sur iPhone
  packId = packId || "standard";
  n = Math.max(1, Math.min(10, Math.floor(Number(n)) || 1));

  if (packId === "standard") {
    if (ensureAllResets(state)) { saveState(); renderAll(); }
    const have = totalBoosters();
    if (have <= 0) {
      showToast("Plus de booster ! Ils reviennent toutes les 2 heures.");
      return false;
    }
    if (have < n) {
      showToast(`Il te faut ${n} boosters pour ça (tu en as ${have}).`);
      return false;
    }
    const cards = [];
    for (let p = 0; p < n; p++) {
      const pack = [];
      for (let i = 0; i < BOOSTER_SIZE; i++) pack.push(rollStandardCard());
      cards.push(...addMegaLuck(pack, "standard"));
      if (state.hourlyFree > 0) state.hourlyFree -= 1; else state.boosters -= 1;
      countBoosterOpened();
    }
    startFullscreenReveal(cards, "standard", { packs: n });
    return true;
  }

  if (!isValidPackId(packId)) return false;
  const have = packsAvailable(packId);
  if (have < n) {
    showToast(have > 0 ? `Tu n'as que ${have} ${rvPackName(packId)}.` : "Tu n'as plus ce booster.");
    return false;
  }
  state.packs[packId] = have - n;
  if (state.packs[packId] <= 0) delete state.packs[packId];
  const cards = [];
  for (let p = 0; p < n; p++) {
    cards.push(...addMegaLuck(rollPackCards(packId), packId));
    countBoosterOpened();
  }
  startFullscreenReveal(cards, packId, { packs: n });
  return true;
}

// L'affichage de l'onglet Ouvrir (booster choisi, boutons) est dans js/ouvrir.js

// ============================================================
// Lancement
// ============================================================
function startFullscreenReveal(cards, packId, opts = {}) {
  if (rv) rvClearTimers();
  revealActive = true;
  if (typeof sfxUpdateRevealButton === "function") sfxUpdateRevealButton();
  const token = ++revealToken;
  const packs = Math.max(1, Number(opts.packs) || 1);

  const drawn = cards.map(c => Object.assign({}, c, { isNew: c.mega ? addMegaToCollection(c.mega.code) : addCardToCollection(c.dex.id, c.shiny) }));
  state.lastPack = drawn;
  // Historique des tirages (visible par les admins dans la fiche du joueur)
  const now = Date.now();
  for (const c of drawn) state.dropLog.push({ k: rvCardKey(c), t: now, s: packId || "outil" });
  if (state.dropLog.length > 80) state.dropLog = state.dropLog.slice(-80);
  // Une ligne par ouverture (booster + cartes obtenues), pour la fiche admin
  state.openLog.push({ t: now, s: packId || "outil", p: packs, c: drawn.map(c => `${rvCardKey(c)}${c.isNew ? "!" : ""}`) });
  if (state.openLog.length > 40) state.openLog = state.openLog.slice(-40);
  saveState();
  renderCounters(); // léger : le gros rendu attend la fin

  const byRank = dir => drawn
    .map((c, i) => ({ c, i }))
    .sort((a, b) => dir * (SUMMARY_ORDER.indexOf(a.c.rarity) - SUMMARY_ORDER.indexOf(b.c.rarity)) || a.i - b.i)
    .map(x => x.c);
  const ascending = byRank(1);

  rv = {
    token,
    cards: drawn,
    packId: packId || "standard",
    fromPack: !!packId,          // ouverture « normale » (sinon : outils admin / démo)
    packs,
    multi: packs > 1,
    // Le paquet qu'on retourne une à une (la meilleure en dernier). ×5 / ×10 : les grosses seulement.
    deckItems: packs > 1 ? ascending.filter(c => rvLevel(c) >= 2) : ascending,
    gridOrder: byRank(-1),       // récapitulatif : les meilleures en premier
    phase: "pack",
    timers: [],
    idx: 0,
    emitter: null,
    fast: prefersReducedMotion()
  };

  const overlay = document.getElementById("revealOverlay");
  document.body.classList.add("no-scroll");
  overlay.classList.add("open");
  overlay.scrollTo(0, 0);
  overlay.style.setProperty("--pc", rvPackColor(rv.packId));
  const cw = Math.round(Math.min(280, window.innerWidth * 0.7, (window.innerHeight - 300) * 5 / 7));
  overlay.style.setProperty("--cw", `${Math.max(180, cw)}px`);
  rv.cw = Math.max(180, cw);
  rvFxResize();
  rvFx.parts = []; rvFx.emitters = [];
  document.getElementById("ovVig").classList.remove("on");
  document.getElementById("ovBanner").innerHTML = "";
  document.getElementById("ovDots").innerHTML = "";
  rvSetSkip(false);
  rvSetHint("");
  rvSetCounter(packs > 1 ? `${packs} boosters · ${drawn.length} cartes` : rvPackName(rv.packId).replace(/^Booster /, ""));

  const stage = rvStage();
  stage.innerHTML = "";
  rv.rays = rvEl("div", "ov-rays", "<i></i><i></i>");
  rv.ring = rvEl("div", "ov-ring");
  rv.cap = rvEl("div", "ov-cap");
  stage.append(rv.rays, rv.ring, rv.cap);
  rv.deck = rv.deckItems.map(it => { const c = rvBuildCard(it); c.style.opacity = "0"; stage.appendChild(c); return c; });
  const pack = rvBuildPack();
  rvPrefetchThumbs(drawn);

  // Le booster ne s'ouvre qu'une fois toutes les images prêtes (rien ne se fige ensuite)
  const preload = preloadCardImages(drawn, (n, total) => {
    if (!rv || rv.token !== token || pack.classList.contains("ready")) return;
    if (total > 6) rvSetHint(`Préparation des cartes… ${n} / ${total}`);
  });
  Promise.all([preload, rvDecodeImages(stage)]).then(async () => {
    if (!rv || rv.token !== token) return;
    pack.classList.add("ready");
    rvSetHint("Glisse ton doigt le long du haut pour l'ouvrir");
    await rvTearGesture(pack);
    if (!rv || rv.token !== token) return;
    rvSetHint("");
    if (!rv.deck.length) {
      // ×5 / ×10 sans grosse carte : tout va au récapitulatif
      rvMove(pack, `translate3d(0, ${Math.round(window.innerHeight * 0.7)}px, 0)`, 650, "cubic-bezier(0.55, 0, 0.85, 0.4)", [1, 0]).then(() => pack.remove());
      rvLater(rvRecap, 350);
      return;
    }
    await rvDeckOut(pack);
    if (!rv || rv.token !== token) return;
    if (rv.multi) rvSetCounter(`${rv.deck.length} carte${rv.deck.length > 1 ? "s" : ""} spéciale${rv.deck.length > 1 ? "s" : ""} !`);
    rvLayoutStack(false);
    rvArm();
  });
}

// ============================================================
// Particules (une seule toile, qui ne tourne que quand il y a quelque chose)
// ============================================================
const rvFx = { cv: null, ctx: null, parts: [], emitters: [], on: false };
const rvQ = n => Math.round(n * (RV_LOW ? 0.6 : 1));

function rvFxResize() {
  rvFx.cv = document.getElementById("revealCanvas");
  const d = Math.min(2, window.devicePixelRatio || 1);
  rvFx.cv.width = window.innerWidth * d;
  rvFx.cv.height = window.innerHeight * d;
  rvFx.ctx = rvFx.cv.getContext("2d");
  rvFx.ctx.setTransform(d, 0, 0, d, 0, 0);
}
function rvFxWake() { if (!rvFx.on) { rvFx.on = true; requestAnimationFrame(rvFxLoop); } }

// Éclats qui partent d'un point
function rvBurst(x, y, colors, n, o = {}) {
  if (rv && rv.fast) n = Math.min(n, 12);
  const sp = o.speed || [2, 8];
  for (let i = 0; i < rvQ(n); i++) {
    const a = o.angle != null ? o.angle + rand(-o.spread / 2, o.spread / 2) : Math.random() * Math.PI * 2;
    const v = rand(sp[0], sp[1]);
    rvFx.parts.push({ k: Math.random() < 0.3 ? "star" : "dot", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: rand(0.012, 0.026), size: rand(1.2, o.big ? 4.2 : 3), c: colors[i % colors.length], g: o.gravity == null ? 0.07 : o.gravity });
  }
  rvFxWake();
}
// Lumière aspirée vers un point (la carte se charge)
function rvConverge(x, y, color, n, radius) {
  for (let i = 0; i < rvQ(n); i++) {
    const a = Math.random() * Math.PI * 2, r = rand(radius * 0.7, radius * 1.3);
    rvFx.parts.push({ k: "conv", sx: x + Math.cos(a) * r, sy: y + Math.sin(a) * r, tx: x + rand(-20, 20), ty: y + rand(-30, 30), t: -rand(0, 0.35), dur: rand(0.45, 0.7), size: rand(1.2, 2.6), c: color });
  }
  rvFxWake();
}
// Confettis qui tombent du haut
function rvConfetti(colors, n) {
  if (rv && rv.fast) return;
  for (let i = 0; i < rvQ(n); i++) {
    rvFx.parts.push({ k: "flake", x: rand(0, window.innerWidth), y: rand(-120, -10), vx: rand(-0.6, 0.6), vy: rand(1.6, 3.4), rot: rand(0, 6.3), vr: rand(-0.2, 0.2), w: rand(4, 8), h: rand(6, 11), c: colors[i % colors.length], life: 1, decay: rand(0.003, 0.006), ph: rand(0, 6.3) });
  }
  rvFxWake();
}
function rvFxLoop() {
  const ctx = rvFx.ctx, W = window.innerWidth, H = window.innerHeight;
  if (!revealActive) { rvFx.on = false; rvFx.parts = []; rvFx.emitters = []; ctx.clearRect(0, 0, W, H); return; }
  ctx.clearRect(0, 0, W, H);
  for (const e of rvFx.emitters) {
    if (Math.random() < e.rate) {
      const side = Math.random();
      const x = side < 0.5 ? e.x + (Math.random() < 0.5 ? 0 : e.w) : e.x + Math.random() * e.w;
      const y = side < 0.5 ? e.y + Math.random() * e.h : e.y + (Math.random() < 0.7 ? 0 : e.h);
      rvFx.parts.push({ k: Math.random() < 0.35 ? "star" : "dot", x, y, vx: rand(-0.3, 0.3), vy: rand(-1.4, -0.5), life: 1, decay: rand(0.012, 0.022), size: rand(1, 2.4), c: e.color, g: -0.005 });
    }
  }
  rvFx.parts = rvFx.parts.filter(p => (p.k === "conv" ? p.t < 1 : p.life > 0 && p.y < H + 40));
  for (const p of rvFx.parts) {
    if (p.k === "conv") {
      p.t += 1 / 60 / p.dur;
      if (p.t < 0) continue;
      const e = p.t * p.t * p.t;
      ctx.globalAlpha = Math.min(1, p.t * 3);
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.sx + (p.tx - p.sx) * e, p.sy + (p.ty - p.sy) * e, p.size, 0, 6.283); ctx.fill();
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
  if (rvFx.parts.length || rvFx.emitters.length) requestAnimationFrame(rvFxLoop);
  else { rvFx.on = false; ctx.clearRect(0, 0, W, H); }
}
function rvEmitFrom(card, color, rate) {
  const r = card.querySelector(".ov-flip").getBoundingClientRect();
  const e = { x: r.left, y: r.top, w: r.width, h: r.height, color, rate };
  rvFx.emitters.push(e);
  rvFxWake();
  return e;
}
function rvStopEmit() {
  if (rv && rv.emitter) { rvFx.emitters = rvFx.emitters.filter(x => x !== rv.emitter); rv.emitter = null; }
}

// ============================================================
// Les éléments de la scène
// ============================================================
function rvBuildCard(item) {
  const c = rvEl("div", "ov-card");
  c.style.setProperty("--rc", rvColor(item));
  c.style.setProperty("--back", `url("${rvAbs(RV_BACK)}")`);
  c.innerHTML = `
    <div class="ov-glow"></div>
    <div class="ov-shadow"></div>
    <div class="ov-tilt"><div class="ov-shake"><div class="ov-flip">
      <div class="ov-face ov-back"><div class="ov-leak"></div></div>
      <div class="ov-face ov-front"></div>
    </div></div></div>`;
  const front = c.querySelector(".ov-front");
  const count = (item.mega ? megaOwned(item.mega.code) : state.collection[rvCardKey(item)]) || 1;
  front.appendChild(buildCardElement(item, { ownedCount: count, eager: true, noClick: true }));
  front.appendChild(rvEl("div", "ov-holo", "<i></i>"));
  c._item = item;
  c._rot = rand(-2.2, 2.2);
  c._dx = rand(-2, 2);
  return c;
}

// Bord déchiré en dents de scie, différent à chaque booster
function rvJagged() {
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

function rvBuildPack() {
  const ghosts = rv.multi ? '<div class="ov-pack-ghost g2"></div><div class="ov-pack-ghost"></div>' : "";
  const pack = rvEl("div", "ov-pack", `
    <div class="ov-pack-halo"></div>
    <div class="ov-pack-floor"></div>
    <div class="ov-pack-float">
      ${ghosts}
      <div class="ov-beam"></div>
      <div class="ov-pack-part ov-pack-body"></div>
      <div class="ov-pack-part ov-pack-top"></div>
      <div class="ov-pack-sheen"><i></i></div>
      <div class="ov-slit"></div>
      <div class="ov-cutline"><b></b></div>
      ${rv.multi ? `<span class="ov-pack-count">×${rv.packs}</span>` : ""}
    </div>`);
  pack.setAttribute("role", "button");
  pack.setAttribute("aria-label", "Ouvrir le booster");
  const j = rvJagged();
  pack.style.setProperty("--pack", `url("${rvAbs(rvPackArt(rv.packId))}")`);
  pack.style.setProperty("--clip-top", j.top);
  pack.style.setProperty("--clip-body", j.body);
  rvStage().appendChild(pack);
  return pack;
}

function rvStackTf(k, c) {
  return k <= 0 ? "translate3d(0,0,0)" : `translate3d(${(c._dx * k).toFixed(1)}px, ${(k * 3).toFixed(1)}px, 0) rotate(${c._rot.toFixed(2)}deg)`;
}
function rvLayoutStack(animate) {
  rv.deck.forEach((c, i) => {
    if (c._gone) return;
    const k = i - rv.idx;
    c.style.zIndex = String(20 - k);
    c.classList.toggle("under", k > 0);
    if (animate) rvMove(c, rvStackTf(k, c), 320, "cubic-bezier(0.2, 1.2, 0.4, 1)"); else rvPlace(c, rvStackTf(k, c));
  });
}
function rvRenderDots() {
  document.getElementById("ovDots").innerHTML = rv.deck.length > 1
    ? rv.deck.map((c, i) => `<i class="${i < rv.idx ? "on" : ""}${i === rv.idx ? " cur" : ""}" style="--rc:${rvColor(c._item)}"></i>`).join("")
    : "";
}

// ============================================================
// 1. Déchirer le booster
// ============================================================
function rvTearGesture(pack) {
  return new Promise(resolve => {
    const top = pack.querySelector(".ov-pack-top"), slit = pack.querySelector(".ov-slit");
    let x0 = 0, y0 = 0, t0 = 0, p = 0, dir = 1, down = false, done = false, lastTick = 0;
    const finish = async () => {
      if (done) return;
      done = true;
      pack.classList.add("torn");
      rvSfx("sfxTear");
      rvVibrate(25);
      const r = pack.getBoundingClientRect(), ty = r.top + r.height * 0.114;
      slit.style.transformOrigin = dir > 0 ? "0 50%" : "100% 50%";
      slit.style.transform = "scaleX(1)";
      rvBurst(r.left + r.width / 2, ty, ["#ffffff", "#fff3c4", rvPackColor(rv.packId)], 60, { angle: -Math.PI / 2, spread: Math.PI * 1.1, speed: [3, 10] });
      top.style.transformOrigin = dir > 0 ? "0% 11%" : "100% 11%";
      rvMove(top, `translate3d(${dir * r.width * 0.85}px, ${-r.height * 0.5}px, 0) rotate(${dir * 42}deg)`, 620, "cubic-bezier(0.25, 0.6, 0.4, 1)", [1, 0]);
      rvPulse(slit, [{ opacity: 1 }, { opacity: 0 }], 500);
      rvPulse(pack.querySelector(".ov-beam"), [{ transform: "scaleY(0)", opacity: 0 }, { transform: "scaleY(1)", opacity: 1, offset: 0.25 }, { transform: "scaleY(1.1)", opacity: 0 }], 1300, "ease-out");
      await rvWait(260);
      resolve();
    };
    pack.addEventListener("pointerdown", e => {
      if (!pack.classList.contains("ready") || done) return;
      down = true; x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); p = 0;
      pack.classList.add("grab");
      try { pack.setPointerCapture(e.pointerId); } catch (err) { /* rien */ }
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
      rvPlace(top, `translate3d(0, ${(-p * 5).toFixed(1)}px, 0) rotate(${(-dir * p * 3).toFixed(2)}deg)`);
      const r = pack.getBoundingClientRect();
      const fxX = Math.max(r.left + r.width * 0.05, Math.min(r.right - r.width * 0.05, e.clientX));
      rvBurst(fxX, r.top + r.height * 0.114, ["#ffffff", "#fff0b8"], 2, { speed: [1, 3.5], gravity: 0.12 });
      if (p - lastTick > 0.09) { lastTick = p; rvNoise({ dur: 0.05, from: 3800, to: 2600, q: 1.1, vol: 0.05 }); }
      if (p >= 1) { down = false; finish(); }
    });
    const up = e => {
      if (!down || done) return;
      down = false;
      pack.classList.remove("grab");
      const tap = performance.now() - t0 < 300 && Math.hypot(e.clientX - x0, e.clientY - y0) < 10;
      if (p > 0.55 || tap) { finish(); return; }
      lastTick = 0;
      slit.style.transform = "scaleX(0)";
      rvMove(top, "translate3d(0,0,0)", 250);
    };
    pack.addEventListener("pointerup", up);
    pack.addEventListener("pointercancel", up);
  });
}

// ============================================================
// 2. Le paquet sort du booster et se pose
// ============================================================
async function rvDeckOut(pack) {
  const cw = rv.cw, deck = rv.deck;
  pack.style.zIndex = "40";
  deck.forEach((c, i) => { rvPlace(c, `translate3d(0, ${(cw * 0.12).toFixed(1)}px, 0) scale(0.86)`); c.style.zIndex = String(20 - i); c.style.opacity = "1"; });
  rvNoise({ dur: 0.55, from: 500, to: 3200, q: 0.6, vol: 0.09 });
  await Promise.all(deck.map((c, i) => rvMove(c, `translate3d(0, ${(-cw * (0.7 + (deck.length - i) * 0.012)).toFixed(1)}px, 0) scale(0.86)`, 640 + i * 25, "cubic-bezier(0.2, 0.75, 0.3, 1)")));
  // Le booster vide tombe, le paquet descend se poser au centre
  rvMove(pack, `translate3d(0, ${Math.round(window.innerHeight * 0.7)}px, 0) rotate(${rand(-10, 10).toFixed(1)}deg)`, 700, "cubic-bezier(0.55, 0, 0.85, 0.4)", [1, 0]).then(() => pack.remove());
  await rvWait(90);
  deck.forEach((c, i) => rvMove(c, rvStackTf(i, c), 560, "cubic-bezier(0.25, 1.35, 0.45, 1)"));
  await rvWait(330);
  rvSfx("sfxThump");
  rvVibrate(15);
  const b = rvCenter(deck[0].querySelector(".ov-flip"));
  rvBurst(b.r.left + 10, b.r.bottom - 4, ["#cfc8ff", "#ffffff"], 10, { angle: Math.PI, spread: 0.9, speed: [1, 3], gravity: -0.01 });
  rvBurst(b.r.right - 10, b.r.bottom - 4, ["#cfc8ff", "#ffffff"], 10, { angle: 0, spread: 0.9, speed: [1, 3], gravity: -0.01 });
  rvRing("#ffffff", 0.7, 1.6, 600, 0.35);
  await rvWait(250);
}

// ============================================================
// 3. Les révélations
// ============================================================
function rvRing(color, s0, s1, ms, op = 0.9) {
  rv.ring.style.setProperty("--rc", color);
  rvPulse(rv.ring, [{ transform: `scale(${s0})`, opacity: op }, { transform: `scale(${s1})`, opacity: 0 }], ms, "cubic-bezier(0.2, 0.8, 0.3, 1)");
}
function rvFlash(peak, ms) {
  rvPulse(document.getElementById("ovFlash"), [{ opacity: 0 }, { opacity: peak, offset: 0.12 }, { opacity: 0 }], ms, "ease-out");
}
function rvBanner(item) {
  const label = RV_LABELS[item.rarity];
  if (!label) return;
  const b = document.getElementById("ovBanner");
  b.className = "ov-banner";
  b.style.setProperty("--rc", rvColor(item));
  const letters = [...label].map((ch, i) => `<span style="animation-delay:${i * 35}ms">${ch === " " ? "&nbsp;" : escapeHTML(ch)}</span>`).join("");
  const sub = item.mega ? "✦ MÉGA-ÉVOLUTION ✦" : item.isNew ? "✦ NOUVELLE CARTE ✦" : "";
  b.innerHTML = `<div class="t">${letters}</div>${sub ? `<small>${sub}</small>` : ""}`;
}
function rvHideBanner() { document.getElementById("ovBanner").classList.add("out"); }
function rvCaption(item) {
  const cap = rv.cap;
  cap.style.setProperty("--rc", rvColor(item));
  cap.innerHTML = `<b>${escapeHTML(item.mega ? megaFullName(item.mega) : item.dex.name)}</b><span>${escapeHTML(item.rarity)}</span>${item.isNew ? "<em>✦ Nouvelle</em>" : ""}`;
  cap.classList.remove("show");
  void cap.offsetWidth;
  cap.classList.add("show");
}
function rvHideCaption() { if (rv && rv.cap) rv.cap.classList.remove("show"); }
function rvGlow(card, color, op, prism) {
  const g = card.querySelector(".ov-glow");
  card.style.setProperty("--gc", color);
  g.classList.toggle("prism", !!prism);
  g.style.opacity = String(op);
}
function rvPalette(item) {
  const L = rvLevel(item), rc = rvColor(item);
  if (L >= 4) return ["#ffffff", "#ff8fd8", "#c9a0ff", "#8fe3ff", "#ffe28a", "#7dffb5"];
  if (item.shiny) return ["#ffffff", "#bfe6ff", "#ffc8f0", "#fff3b0", rc];
  if (L === 3) return ["#ffffff", "#ffe28a", "#ffcf4d", "#ffb13d"];
  return ["#ffffff", rc, rc];
}
function rvNextHint() {
  const last = rv.idx >= rv.deck.length - 1;
  return last ? "Touche pour voir ton tirage" : "Touche ou glisse pour la suivante";
}

// La carte du dessus est prête : une grosse carte laisse fuir sa lumière
function rvArm() {
  const card = rv.deck[rv.idx], L = rvLevel(card._item);
  rv.phase = "back";
  rvRenderDots();
  rvSetSkip(rv.multi || rv.deck.slice(rv.idx).some(c => rvLevel(c._item) < 2));
  if (L >= 2) {
    card.style.setProperty("--gc", "#ffffff");
    card.classList.add("leak");
    rv.emitter = rvEmitFrom(card, "#ffffff", 0.35);
    rvSetHint("Quelque chose brille…");
  } else {
    rvSetHint(rv.idx === 0 ? "Touche le paquet pour retourner" : "");
  }
}

async function rvReveal(card) {
  const item = card._item, L = rvLevel(item), token = rv.token;
  rv.phase = "busy";
  rvSetHint("");
  rvStopEmit();
  if (L < 2) {
    // Petite carte : retournement vif, un éclat pour les rares
    rvSfx("sfxFlip", 0.07);
    card.classList.add("flipped");
    rvMove(card, "translate3d(0,-10px,0) scale(1.05)", 220, "ease-out").then(() => rvMove(card, "translate3d(0,0,0) scale(1)", 300, "cubic-bezier(0.2, 1.4, 0.4, 1)"));
    await rvWait(200);
    rvSfx("sfxReveal", item);
    if (L === 1) {
      rvGlow(card, rvColor(item), 0.7);
      const b = rvCenter(card);
      rvBurst(b.x, b.y, rvPalette(item), 26, { speed: [2, 6] });
      rvRing(rvColor(item), 0.9, 1.8, 600, 0.5);
    }
    rvCaption(item);
    await rvWait(L === 1 ? 260 : 120);
    rv.phase = "front";
    rvSetHint(rvNextHint());
    return;
  }

  // Grosse carte : le suspense monte palier par palier
  const vig = document.getElementById("ovVig");
  rvSetSkip(false);
  vig.classList.add("on");
  rvHideCaption();
  await rvMove(card, "translate3d(0,-14px,0) scale(1.1)", 520, "cubic-bezier(0.3, 0, 0.2, 1)");
  if (!rv || rv.token !== token) return;
  const stepMs = rv.fast ? 160 : [0, 0, 560, 600, 640][L];
  const b = rvCenter(card);
  rvTone({ f: 55, to: 90, dur: (stepMs * L + 500) / 1000, type: "sawtooth", vol: 0.035 });
  rvNoise({ dur: (stepMs * L + 500) / 1000, from: 200, to: 1600, q: 0.8, vol: 0.05, type: "lowpass" });
  for (let s = 1; s <= L; s++) {
    const col = RV_LADDER[s];
    card.style.setProperty("--gc", col);
    rvGlow(card, col, 0.55 + s * 0.1, s === 4);
    if (!rv.fast) card.dataset.shake = String(s);
    rvRing(col, 0.8, 1.9 + s * 0.2, 650, 0.8);
    rvConverge(b.x, b.y, col, 18 + s * 10, Math.max(window.innerWidth, window.innerHeight) * 0.42);
    rvTone({ f: [0, 523, 659, 784, 1047][s], dur: 0.38, type: "triangle", vol: 0.09 });
    rvTone({ f: [0, 1046, 1318, 1568, 2093][s], dur: 0.3, type: "sine", vol: 0.035, delay: 0.03 });
    rvVibrate(10 + s * 8);
    await rvWait(stepMs);
  }
  await rvWait(rv.fast ? 80 : L >= 3 ? 380 : 200);

  // L'éclair : la carte se retourne derrière la lumière
  rvFlash(L >= 3 ? 1 : 0.85, L >= 3 ? 900 : 650);
  await rvWait(80);
  card.dataset.shake = "0";
  card.classList.remove("leak");
  card.classList.add("instant", "flipped", "holo");
  void card.offsetWidth;
  card.classList.remove("instant");
  rvPlace(card, "translate3d(0,-10px,0) scale(1.22)");
  rvMove(card, "translate3d(0,0,0) scale(1)", 700, "cubic-bezier(0.2, 1.35, 0.35, 1)");
  const rc = rvColor(item);
  rv.rays.style.setProperty("--rc", rc);
  rv.rays.classList.toggle("prism", L >= 4);
  rv.rays.classList.add("on");
  rvGlow(card, rc, 0.95, L >= 4);
  rvRing(rc, 0.6, 3.2, 900, 1);
  rvLater(() => rvRing("#ffffff", 0.6, 2.4, 700, 0.7), 120);
  rvBurst(b.x, b.y, rvPalette(item), 70 + L * 20, { speed: [3, 9 + L], big: true, gravity: 0.05 });
  if (L >= 3) {
    rvLater(() => rvBurst(b.x, b.y, rvPalette(item), 60, { speed: [6, 14], big: true, gravity: 0.1 }), 160);
    rvLater(() => rvConfetti(rvPalette(item), L >= 4 ? 110 : 80), 250);
  }
  rvSfx("sfxReveal", item);
  rvVibrate(L >= 3 ? [40, 50, 80] : [30, 40]);
  rvBanner(item);
  await rvWait(650);
  rvCaption(item);
  if (!rv.fast) card.querySelector(".ov-tilt").classList.add("sway");
  await rvWait(450);
  rv.phase = "front";
  rvSetHint(rv.idx < rv.deck.length - 1 ? "Incline la carte, glisse pour la suivante" : "Glisse pour voir ton tirage");
}

// La carte vue s'envole sur le côté ; la suivante est dessous
async function rvFlick(card, dir, fast) {
  rv.phase = "busy";
  card._gone = true;
  rvHideCaption();
  rvHideBanner();
  document.getElementById("ovVig").classList.remove("on");
  rv.rays.classList.remove("on");
  rvGlow(card, "#fff", 0);
  rvNoise({ dur: 0.16, from: 2200, to: 700, q: 0.7, vol: 0.05 });
  card.style.zIndex = "30";
  const tilt = card.querySelector(".ov-tilt");
  tilt.classList.remove("sway", "drag");
  tilt.style.transform = "";
  rvMove(card, `translate3d(${Math.round(dir * window.innerWidth * 1.05)}px, ${Math.round(rand(-80, -30))}px, 0) rotate(${(dir * rand(20, 32)).toFixed(1)}deg)`, fast ? 260 : 420, "cubic-bezier(0.5, 0, 0.75, 0.4)").then(() => card.remove());
  rv.idx += 1;
  rvRenderDots();
  if (rv.idx >= rv.deck.length) { rvSetSkip(false); rvLater(rvRecap, 420); return; }
  rvLayoutStack(true);
  await rvWait(fast ? 60 : 160);
  if (!fast) rvArm();
}

// « Passer » : les petites cartes défilent d'un coup, on s'arrête avant une grosse.
// ×5 / ×10 : on va directement au récapitulatif.
async function skipRevealToSummary() {
  if (!rv || rv.phase === "busy" || rv.phase === "pack" || rv.phase === "recap") return;
  rvSetSkip(false);
  rvStopEmit();
  if (rv.multi) {
    rv.phase = "busy";
    rvHideCaption(); rvHideBanner();
    document.getElementById("ovVig").classList.remove("on");
    rv.rays.classList.remove("on");
    rv.deck.forEach((c, i) => { if (i >= rv.idx) rvMove(c, `translate3d(0, ${Math.round(window.innerHeight * 0.8)}px, 0)`, 380, "cubic-bezier(0.5, 0, 0.8, 0.5)", [1, 0]); });
    rvLater(rvRecap, 300);
    return;
  }
  while (rv && rv.idx < rv.deck.length) {
    const c = rv.deck[rv.idx];
    if (rvLevel(c._item) >= 2 && !c.classList.contains("flipped")) break;
    if (!c.classList.contains("flipped")) c.classList.add("instant", "flipped");
    await rvFlick(c, 1, true);
    await rvWait(70);
  }
  if (rv && rv.idx < rv.deck.length) rvArm();
}

// ---------- Toucher et glisser ----------
const rvPtr = { down: false, x0: 0, y0: 0, t0: 0, dx: 0, dy: 0 };

function rvOnDown(e) {
  if (!rv || rv.idx >= rv.deck.length || (rv.phase !== "back" && rv.phase !== "front")) return;
  if (e.target.closest(".ov-recap, .ov-pack, button")) return;
  Object.assign(rvPtr, { down: true, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, dy: 0 });
  if (rv.phase === "front") {
    const card = rv.deck[rv.idx];
    const tilt = card.querySelector(".ov-tilt");
    tilt.classList.remove("sway");
    tilt.classList.add("drag");
    card.classList.add("dragging");
  }
}
function rvOnMove(e) {
  if (!rvPtr.down || !rv || rv.phase !== "front") return;
  rvPtr.dx = e.clientX - rvPtr.x0; rvPtr.dy = e.clientY - rvPtr.y0;
  const card = rv.deck[rv.idx];
  const ry = Math.max(-24, Math.min(24, rvPtr.dx * 0.14)), rx = Math.max(-18, Math.min(18, -rvPtr.dy * 0.14));
  card.querySelector(".ov-tilt").style.transform = `rotateY(${ry.toFixed(1)}deg) rotateX(${rx.toFixed(1)}deg)`;
  card.querySelector(".ov-holo i").style.transform = `translate(${(-ry * 2.2).toFixed(1)}%, ${(rx * 2.2).toFixed(1)}%)`;
  rvPlace(card, `translate3d(${(rvPtr.dx * 0.45).toFixed(1)}px, ${(rvPtr.dy * 0.12).toFixed(1)}px, 0) rotate(${(rvPtr.dx * 0.03).toFixed(2)}deg)`);
}
function rvOnUp(e) {
  if (!rvPtr.down || !rv) return;
  rvPtr.down = false;
  if (rv.idx >= rv.deck.length) return;
  const card = rv.deck[rv.idx];
  const dist = Math.hypot(e.clientX - rvPtr.x0, e.clientY - rvPtr.y0);
  const dt = performance.now() - rvPtr.t0;
  if (rv.phase === "back") { if (dist < 24) rvReveal(card); return; }
  if (rv.phase !== "front") return;
  card.classList.remove("dragging");
  const tilt = card.querySelector(".ov-tilt");
  tilt.classList.remove("drag");
  const fling = Math.abs(rvPtr.dx) > 70 || (Math.abs(rvPtr.dx) > 30 && dt < 220);
  if (fling) { rvFlick(card, rvPtr.dx > 0 ? 1 : -1); return; }
  if (dist < 12 && dt < 350) { rvFlick(card, 1); return; }
  // Relâchée sans la lancer : elle revient doucement
  tilt.style.transform = "";
  card.querySelector(".ov-holo i").style.transform = "";
  rvMove(card, "translate3d(0,0,0)", 380, "cubic-bezier(0.2, 1.3, 0.4, 1)");
  if (rvLevel(card._item) >= 2 && !rv.fast) rvLater(() => { if (rv.phase === "front" && !rvPtr.down) tilt.classList.add("sway"); }, 600);
}
function rvOnCancel() {
  if (!rvPtr.down || !rv) return;
  rvPtr.down = false;
  const card = rv.deck[rv.idx];
  if (!card || rv.phase !== "front") return;
  card.classList.remove("dragging");
  const tilt = card.querySelector(".ov-tilt");
  tilt.classList.remove("drag");
  tilt.style.transform = "";
  rvMove(card, "translate3d(0,0,0)", 380, "cubic-bezier(0.2, 1.3, 0.4, 1)");
}

// ============================================================
// 4. Récapitulatif
// ============================================================
function rvGridCols(n) {
  const wide = window.innerWidth >= 700;
  if (n <= 6) return 3;
  if (n <= 12) return 4;
  if (n <= 30) return wide ? 6 : 5;
  return wide ? 8 : 6;
}

function rvRecap() {
  if (!rv) return;
  rv.phase = "recap";
  rvSetHint("");
  rvSetSkip(false);
  rvStopEmit();
  document.getElementById("ovDots").innerHTML = "";
  rvHideBanner();
  rvHideCaption();
  document.getElementById("ovVig").classList.remove("on");
  rv.rays.classList.remove("on");
  rvStage().querySelectorAll(".ov-card, .ov-pack").forEach(n => n.remove());
  rvSetCounter(rv.multi ? `${rv.packs} boosters` : rvPackName(rv.packId).replace(/^Booster /, ""));

  const items = rv.gridOrder;
  const fresh = items.filter(i => i.isNew).length;
  const cols = rvGridCols(items.length);
  const counts = {};
  for (const c of items) counts[c.rarity] = (counts[c.rarity] || 0) + 1;
  const chips = rv.multi
    ? `<div class="ov-recap-chips">${SUMMARY_ORDER.slice().reverse().filter(r => counts[r]).map(r => `<span style="--rc:${REVEAL_COLORS[r]}">${escapeHTML(r)} ${counts[r]}</span>`).join("")}</div>`
    : "";

  let again = "";
  if (rv.fromPack) {
    const have = packsAvailable(rv.packId);
    const n = have >= rv.packs ? rv.packs : have >= 1 ? 1 : 0;
    if (n > 0) again = `<button type="button" class="ghost" data-act="again" data-n="${n}">Ouvrir encore${n > 1 ? ` ×${n}` : ""}</button>`;
  }
  const box = rvEl("div", "ov-recap");
  box.innerHTML = `<h2>${rv.multi ? "Tes boosters" : "Ton booster"}</h2>
    <p>${fresh ? `<b>${fresh}</b> nouvelle${fresh > 1 ? "s" : ""} carte${fresh > 1 ? "s" : ""} pour ta collection` : "Que des doublons cette fois"}</p>
    ${chips}
    <div class="ov-recap-grid${cols >= 5 ? " dense" : ""}"></div>
    <div class="ov-recap-actions">${again}<button type="button" class="gold" data-act="done">Terminer</button></div>`;
  const grid = box.querySelector(".ov-recap-grid");
  grid.style.setProperty("--cols", cols);
  grid.style.setProperty("--gw", `${Math.min(cols * 124, 900)}px`);
  const cells = items.map(it => {
    const cell = rvEl("div", rvLevel(it) >= 2 ? "hit" : "");
    cell.style.setProperty("--rc", rvColor(it));
    const count = (it.mega ? megaOwned(it.mega.code) : state.collection[rvCardKey(it)]) || 1;
    cell.appendChild(buildCardElement(it, { ownedCount: count, eager: true, noClick: true }));
    if (it.isNew) cell.appendChild(rvEl("em", "", "Nouvelle"));
    grid.appendChild(cell);
    return cell;
  });
  rvStage().appendChild(box);
  box.addEventListener("click", e => {
    const btn = e.target.closest("button[data-act]");
    if (!btn || !rv) return;
    if (btn.dataset.act === "done") closeReveal();
    else if (btn.dataset.act === "again") {
      const packId = rv.packId;
      const n = Number(btn.dataset.n) || 1;
      closeReveal({ silent: true });
      renderAll();
      openPacks(packId, n);
    }
  });

  // Les cartes viennent se ranger une à une depuis le centre
  const cx = window.innerWidth / 2, cy = window.innerHeight * 0.46;
  const step = Math.min(85, 900 / items.length);
  cells.forEach((cell, k) => {
    const r = cell.getBoundingClientRect();
    if (rv.fast || r.top > window.innerHeight) { cell.style.opacity = "1"; return; }
    const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    cell.animate([
      { transform: `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(0.6) rotate(${Math.round(rand(-12, 12))}deg)`, opacity: 0 },
      { transform: "none", opacity: 1 }
    ], { duration: 560, delay: 80 + k * step, easing: "cubic-bezier(0.2, 1.25, 0.4, 1)", fill: "both" });
    if (k < 8) rvLater(() => rvSfx("sfxFlip", 0.035), 380 + k * step);
  });
  rvLater(() => {
    const first = cells[0];
    if (first && rvLevel(items[0]) >= 1) { const c = rvCenter(first); rvBurst(c.x, c.y, rvPalette(items[0]), 30, { speed: [1.5, 5] }); }
  }, 500);
}

// ============================================================
// Fermer
// ============================================================
function closeReveal(options = {}) {
  rvImageKeep = [];
  if (rv) rvClearTimers();
  rv = null;
  rvPtr.down = false;
  revealActive = false;
  revealToken++;
  rvFx.parts = [];
  rvFx.emitters = [];
  const overlay = document.getElementById("revealOverlay");
  rvStage().innerHTML = "";
  document.getElementById("ovBanner").innerHTML = "";
  document.getElementById("ovDots").innerHTML = "";
  document.getElementById("ovVig").classList.remove("on");
  rvSetHint("");
  overlay.classList.remove("open");
  document.body.classList.remove("no-scroll");
  if (options.silent) return;
  switchTab("boosters");
  renderAll();
}

// ============================================================
// Branchements
// ============================================================
(function initReveal() {
  const overlay = document.getElementById("revealOverlay");
  const stage = rvStage();
  stage.addEventListener("pointerdown", rvOnDown);
  // Un téléphone envoie jusqu'à 120 mouvements du doigt par seconde : on n'en traite
  // qu'un par image affichée (le dernier).
  let moveEvt = null, moveFrame = 0;
  const flushMove = () => {
    if (moveFrame) cancelAnimationFrame(moveFrame);
    moveFrame = 0;
    const e = moveEvt;
    moveEvt = null;
    if (e) rvOnMove(e);
  };
  window.addEventListener("pointermove", e => {
    if (!rvPtr.down) return;
    moveEvt = e;
    if (!moveFrame) moveFrame = requestAnimationFrame(flushMove);
  });
  window.addEventListener("pointerup", e => { if (!rvPtr.down) return; flushMove(); rvOnUp(e); });
  window.addEventListener("pointercancel", () => { flushMove(); rvOnCancel(); });
  // À la souris : sans ça, le navigateur « attrape » l'image du Pokémon
  overlay.addEventListener("dragstart", e => e.preventDefault());
  // L'écran ne doit jamais défiler (un navigateur peut le décaler pour montrer un élément)
  overlay.addEventListener("scroll", () => { if (overlay.scrollTop || overlay.scrollLeft) overlay.scrollTo(0, 0); });
  // iPhone : sans ça, le moindre mouvement du doigt fait glisser la page derrière.
  // Seul le récapitulatif défile.
  overlay.addEventListener("touchmove", e => {
    if (!rv) return;
    if (e.target.closest && e.target.closest(".ov-recap")) return;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  document.getElementById("skipToSummaryBtn").addEventListener("click", e => { e.stopPropagation(); skipRevealToSummary(); });
  document.getElementById("closeRevealBtn").addEventListener("click", e => { e.stopPropagation(); closeReveal(); });
  window.addEventListener("resize", () => { if (revealActive) rvFxResize(); });
  // Le son ne peut démarrer qu'après un premier geste
  overlay.addEventListener("pointerdown", () => rvSfx("sfxCtx"));
})();
