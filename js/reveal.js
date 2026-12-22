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
// Vitesse : on n'attend jamais une animation. Un toucher (n'importe où) pendant qu'elle joue
// la termine tout de suite (rvRush), et la petite carte suivante se retourne toute seule :
// un toucher = une carte.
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

// L'emballage est chargé d'avance et gardé en mémoire. S'il ne vient pas, on réessaie, puis
// on dessine un emballage tout simple : il y a TOUJOURS un booster à l'écran.
const rvArts = new Map();
function rvLoadArt(packId) {
  if (!rvArts.has(packId)) rvArts.set(packId, (async () => {
    for (const src of [rvPackArt(packId), rvPackArt(packId), getPackImage(packId)]) {
      const img = new Image();
      const ok = await new Promise(res => {
        img.onload = () => res(true);
        img.onerror = () => setTimeout(res, 250, false);
        setTimeout(res, 1500, false);
        img.src = rvAbs(src);
      });
      if (ok && img.naturalWidth) return { img, url: img.src };
    }
    rvArts.delete(packId); // on retentera au prochain booster
    const c = rvCanvas(RVP.w, RVP.h), x = c.getContext("2d"), g = x.createLinearGradient(0, 0, RVP.w, RVP.h);
    g.addColorStop(0, "#3a2a72"); g.addColorStop(0.5, "#1b1440"); g.addColorStop(1, "#4a3488");
    x.fillStyle = g; x.fillRect(5, 5, 118, 182);
    x.fillStyle = "rgba(255, 255, 255, 0.35)"; x.fillRect(5, 5, 118, 17); x.fillRect(5, 170, 118, 17);
    x.fillStyle = rvPackColor(packId);
    x.beginPath(); x.moveTo(64, 56); x.lineTo(74, 86); x.lineTo(104, 96); x.lineTo(74, 106); x.lineTo(64, 136); x.lineTo(54, 106); x.lineTo(24, 96); x.lineTo(54, 86); x.fill();
    return { img: c, url: c.toDataURL() };
  })());
  return rvArts.get(packId);
}
window.addEventListener("load", () => setTimeout(() => ["standard", "legend", "shiny"].forEach(rvLoadArt), 1200));

// Image du booster pour l'ouverture : la même, rendue opaque (img/emballages/)
function rvPackArt(packId) {
  return getPackImage(packId).replace("img/boosters/", "img/emballages/");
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
// Attente que le joueur peut couper en touchant l'écran
const rvWait = ms => rvSkippable(new Promise(res => rvLater(res, ms)));
function rvSkippable(promise) {
  if (!rv) return promise;
  if (rv.rush) return Promise.resolve();
  const me = rv;
  return new Promise(res => {
    const go = () => { me.waits.delete(go); res(); };
    me.waits.add(go);
    promise.then(go);
  });
}
// Le joueur touche pendant une animation : tout ce qui attendait est terminé
function rvRush() {
  if (!rv) return;
  rv.rush = true;
  for (const go of [...rv.waits]) go();
}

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
  if (node._anim) node._anim.cancel(); // une nouvelle direction remplace l'ancienne
  return new Promise(res => {
    const k0 = { transform: from }, k1 = { transform: tf };
    if (op) { k0.opacity = op[0]; k1.opacity = op[1]; }
    const a = node.animate([k0, k1], { duration: ms, easing, fill: "forwards" });
    node._tf = tf;
    node._anim = a;
    const end = () => { if (node._anim === a) node._anim = null; res(); };
    a.oncancel = end;
    a.onfinish = () => { node.style.transform = tf; if (op) node.style.opacity = op[1]; a.cancel(); end(); };
  });
}
function rvPlace(node, tf) { if (node._anim) node._anim.cancel(); node.style.transform = tf; node._tf = tf; }
function rvPulse(node, keys, ms, easing = "ease-out") { return node.animate(keys, { duration: ms, easing, fill: "both" }); }

function rvStage() { return document.getElementById("revealStageCenter"); }
function rvSetCounter(text) { document.getElementById("revealCounter").textContent = text; }
function rvSetHint(text) {
  const h = document.getElementById("ovHint");
  h.classList.toggle("off", !text);
  if (text) h.textContent = text;
}
function rvSetSkip(on) { document.getElementById("skipToSummaryBtn").classList.toggle("on", !!on); }

// ---------- Préchargement des images ----------
// Les images décodées restent gardées en mémoire pendant l'ouverture : le navigateur
// ne les jette pas avant qu'on les affiche (gros tirages ×5 / ×10).
let rvImageKeep = [];

function rvKeep(src, priority) {
  const img = new Image();
  img.decoding = "async";
  img.fetchPriority = priority;
  img.src = src;
  rvImageKeep.push(img);
  return img.decode ? img.decode().catch(() => null) : Promise.resolve();
}

// Pour ouvrir tout de suite, on n'attend que le booster, le dos et les miniatures (~15 Ko,
// souvent déjà sur le téléphone) : la carte les montre en attendant sa grande image, qui
// arrive en même temps. 1,2 s d'attente au maximum, même avec un très mauvais réseau.
function rvPreload(cards) {
  rvImageKeep = [];
  const first = [rvAbs(RV_BACK), rvAbs(rvPackArt(rv.packId))];
  const big = [];
  for (const c of rv.deckItems) {
    first.push(c.mega ? megaThumb(c.mega) : getSpriteThumbUrl(c.dex.id, c.shiny));
    big.push(c.mega ? megaImage(c.mega) : getSpriteUrl(c.dex.id, c.shiny));
  }
  const jobs = [...new Set(first)].map(src => rvKeep(src, "high"));
  [...new Set(big)].forEach(src => rvKeep(src, "auto"));
  return Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 1200))]);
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
    if (img.decode) img.decode().catch(() => {}); // prête à être dessinée pour le récapitulatif
    rvImageKeep.push(img);
  }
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
    t0: performance.now(),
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
    waits: new Set(),            // attentes en cours (coupées par un toucher : rvRush)
    rush: false,
    ep: 0,                       // change quand on passe : arrête la révélation en cours
    queued: false,               // toucher reçu pendant une animation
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
  pack._tf = "translate3d(0,0,0) scale(0.9)";
  rvPrefetchThumbs(drawn);

  pack.style.opacity = "0"; // rien (ni halo ni reflet) tant que l'emballage n'est pas là
  rvLoadArt(rv.packId).then(art => {
    if (!rv || rv.token !== token) return;
    pack._tear.ready(art);
    rvMove(pack, "translate3d(0,0,0) scale(1)", 260, "cubic-bezier(0.2, 1.3, 0.4, 1)", [0, 1]);
    rvSetHint("Touche ou glisse pour déchirer");
  });
  const images = rvPreload(drawn);
  images.then(() => { if (rv && rv.token === token) pack.classList.add("ready"); });
  // On peut déchirer tout de suite ; seules les cartes attendent leurs images
  rvTearGesture(pack).then(async () => {
    await images;
    if (!rv || rv.token !== token) return;
    await rvDeckOut(pack);
    if (!rv || rv.token !== token) return;
    // ×5 / ×10 sans grosse carte : tout va au récapitulatif
    if (!rv.deck.length) { rvRecap(); return; }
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
// Le booster est dessiné pixel par pixel : un devant, un fond sombre (glissé derrière les
// cartes, pour qu'elles soient vraiment DANS l'emballage) et la bande du haut, qui
// s'enroule à mesure qu'on déchire. Toutes les mesures sont en pixels de l'image.
const RVP = { w: 128, h: 192, cut: 23, padX: 72, padT: 96, sw: 272, sh: 142 };

function rvCanvas(w, h, cls) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  if (cls) c.className = cls;
  return c;
}

// Bord déchiré : de petites dents irrégulières, sur la grille de pixels
function rvJagged(base) {
  const cut = [];
  let y = base;
  for (let x = 0; x < RVP.w; x++) {
    if (x % 3 === 0) y = base + Math.round(rand(-1.9, 1.9));
    cut.push(y);
  }
  return cut;
}

function rvBuildPack() {
  const ghosts = rv.multi ? '<div class="ov-pack-ghost g2"></div><div class="ov-pack-ghost"></div>' : "";
  const pack = rvEl("div", "ov-pack", `
    <div class="ov-pack-halo"></div>
    <div class="ov-pack-floor"></div>
    <div class="ov-pack-float">
      ${ghosts}
      <div class="ov-pack-flat"></div>
      <canvas class="ov-pack-body" width="${RVP.w}" height="${RVP.h}"></canvas>
      <div class="ov-pack-sheen"><i></i></div>
      <canvas class="ov-strip"></canvas>
      <div class="ov-cutline"><b></b></div>
      ${rv.multi ? `<span class="ov-pack-count">×${rv.packs}</span>` : ""}
    </div>`);
  pack.setAttribute("role", "button");
  pack.setAttribute("aria-label", "Ouvrir le booster");
  const back = rvEl("div", "ov-pack ov-pack-back", `<canvas width="${RVP.w}" height="${RVP.h}"></canvas><div class="ov-mouth"></div>`);
  rvStage().append(back, pack);
  pack._back = back;
  rvInitTear(pack);
  return pack;
}

// Prépare les dessins de la déchirure. pack._tear.draw(p, dir, lift) :
// p = avancée (0 à 1), dir = sens du doigt (1 vers la droite), lift = le doigt tire vers le haut
function rvInitTear(pack) {
  const { w, h, cut: base, padX, padT, sw, sh } = RVP;
  const body = pack.querySelector(".ov-pack-body").getContext("2d");
  const inner = pack._back.querySelector("canvas").getContext("2d");
  const strip = pack.querySelector(".ov-strip");
  const cut = rvJagged(base), rear = rvJagged(base - 5);
  const src = { "1": rvCanvas(w, base + 4), "-1": rvCanvas(w, base + 4) };
  let img = null, ctx = null, k = 1;
  const paint = () => {
    body.clearRect(0, 0, w, h);
    body.drawImage(img, 0, 0, w, h);
    // Fond de l'emballage : la même forme, dans l'ombre, un peu plus haute
    inner.clearRect(0, 0, w, h);
    inner.drawImage(img, 0, 0, w, h);
    inner.globalCompositeOperation = "source-atop";
    inner.fillStyle = "rgba(8, 6, 20, 0.74)";
    inner.fillRect(0, 0, w, h);
    inner.globalCompositeOperation = "source-over";
    rear.forEach((y, x) => inner.clearRect(x, 0, 1, y));
    // La bande du haut, et son miroir (pour déchirer dans l'autre sens)
    const a = src["1"].getContext("2d"), b = src["-1"].getContext("2d");
    a.drawImage(img, 0, 0, w, h);
    cut.forEach((y, x) => a.clearRect(x, y, 1, 99));
    b.scale(-1, 1);
    b.drawImage(src["1"], -w, 0);
  };
  const ready = art => {
    img = art.img;
    pack.style.setProperty("--pack", `url("${art.url}")`);
    paint();
  };

  const draw = (p, dir, lift = 0) => {
    if (!img) return;
    if (!ctx) {
      k = (rv.cw * 1.04 / w) * Math.min(2, window.devicePixelRatio || 1);
      strip.width = Math.round(sw * k); strip.height = Math.round(sh * k);
      ctx = strip.getContext("2d");
    }
    const X = Math.round(p * w), torn = x => (dir > 0 ? x < X : x >= w - X);
    // Devant : la partie déchirée disparaît, avec un liseré clair (le papier à vif)
    body.globalCompositeOperation = "source-over";
    body.clearRect(0, 0, w, base + 6);
    body.drawImage(img, 0, 0, w, base + 6, 0, 0, w, base + 6);
    body.globalCompositeOperation = "source-atop";
    for (let x = 0; x < w; x++) {
      if (!torn(x)) continue;
      body.clearRect(x, 0, 1, cut[x]);
      body.fillStyle = "rgba(255, 255, 255, 0.92)"; body.fillRect(x, cut[x], 1, 1);
      body.fillStyle = "rgba(255, 255, 255, 0.35)"; body.fillRect(x, cut[x] + 1, 1, 1);
    }
    // La bande déchirée : des tranches qui se courbent de plus en plus loin du point de déchirure
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, strip.width, strip.height);
    ctx.imageSmoothingEnabled = false;
    const A = Math.max(0.12, 0.3 + 0.42 * p + lift), W = 2;
    let px = X, py = base;
    for (let s = 0; s < X; s += W) {
      const t = A * (1 - Math.exp(-(s + 1) / 34)), c = Math.cos(t), n = Math.sin(t);
      px -= c * W; py -= n * W;
      if (dir > 0) ctx.setTransform(k * c, k * n, -k * n, k * c, (px + padX) * k, (py + padT) * k);
      else ctx.setTransform(-k * c, k * n, k * n, k * c, (w - px + padX) * k, (py + padT) * k);
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(src[dir], X - s - W, 0, W, base + 4, 0, -base, W + 0.5, base + 4);
      // Ombre dans le pli, puis un reflet sur la courbe
      const dark = 0.5 * Math.exp(-s / 13), light = 0.38 * Math.exp(-(((s - 27) / 10) ** 2));
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = dark > light ? `rgba(8, 4, 24, ${dark.toFixed(3)})` : `rgba(255, 255, 255, ${light.toFixed(3)})`;
      ctx.fillRect(0, -base, W, base + 4);
    }
  };
  // Rend la mémoire des dessins (l'iPhone la limite, et n'en donne plus au bout de quelques boosters)
  const free = () => { for (const c of [...pack.querySelectorAll("canvas"), ...pack._back.querySelectorAll("canvas"), src["1"], src["-1"]]) c.width = c.height = 0; };
  pack._tear = { draw, strip, ready, free };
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
    if (animate) rvMove(c, rvStackTf(k, c), 200, "cubic-bezier(0.2, 1.2, 0.4, 1)"); else rvPlace(c, rvStackTf(k, c));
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
    const { draw, strip } = pack._tear, float = pack.querySelector(".ov-pack-float"), me = rv;
    let x0 = 0, y0 = 0, t0 = 0, p = 0, dir = 0, lift = 0, down = false, done = false, lastTick = 0, run = 0;
    const show = v => { p = v; draw(p, dir || 1, lift); pack._back.style.setProperty("--tear", p.toFixed(3)); };
    // Le booster arrête de flotter et se met bien à plat, pour rester aligné avec son fond
    const settle = () => {
      if (pack.classList.contains("grab")) return;
      const now = getComputedStyle(float).transform;
      float.style.animation = "none";
      float.style.transform = now;
      void float.offsetWidth;
      pack.classList.add("grab");
      float.style.transform = "none";
    };
    const spark = n => {
      const r = strip.parentNode.getBoundingClientRect(), at = dir >= 0 ? p : 1 - p;
      rvBurst(r.left + r.width * at, r.top + r.height * 0.12, ["#ffffff", "#fff0b8", rvPackColor(me.packId)], n, { speed: [1, 4], gravity: 0.14 });
    };
    // Avance ou recule la déchirure toute seule
    const glide = (to, ms) => new Promise(res => {
      const from = p, id = ++run, start = performance.now();
      const step = now => {
        if (rv !== me || id !== run) return res();
        const t = me.rush || ms <= 0 ? 1 : Math.min(1, (now - start) / ms), e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
        show(from + (to - from) * e);
        if (to === 1 && t < 1) spark(2);
        if (t < 1) requestAnimationFrame(step); else res();
      };
      step(start);
    });
    const finish = async () => {
      if (done || rv !== me || pack._tf.indexOf("scale(1)") < 0 || performance.now() - me.t0 < 250) return;
      done = true;
      down = false;
      dir = dir || 1;
      settle();
      me.opened = true;
      rvSetHint("");
      rvSfx("sfxTear");
      await glide(1, 60 + (1 - p) * 230);
      if (rv !== me) return;
      rvVibrate(25);
      pack.classList.add("torn");
      // La bande se détache, bascule et retombe
      strip.animate([
        { transform: "none", opacity: 1 },
        { transform: `translate3d(${dir * 9}%, -13%, 0) rotate(${dir * 16}deg)`, opacity: 1, offset: 0.35, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)" },
        { transform: `translate3d(${dir * 34}%, 95%, 0) rotate(${dir * 74}deg)`, opacity: 0 }
      ], { duration: 640, easing: "cubic-bezier(0.1, 0.7, 0.4, 1)", fill: "forwards" });
      spark(16);
      resolve();
    };
    me.openNow = finish; // un toucher n'importe où sur l'écran ouvre aussi (rvOnDown)
    pack.addEventListener("pointerdown", e => {
      if (done || down || pack._tf.indexOf("scale(1)") < 0) return;
      down = true; run++; x0 = e.clientX; y0 = e.clientY; t0 = performance.now();
      if (p < 0.02) dir = 0; else x0 -= dir * p * pack.offsetWidth * 0.8; // on reprend où on en était
      try { pack.setPointerCapture(e.pointerId); } catch (err) { /* rien */ }
    });
    pack.addEventListener("pointermove", e => {
      if (!down || done) return;
      const dx = e.clientX - x0;
      if (!dir) { // le sens est choisi une fois pour toutes, dès que le doigt part
        if (Math.abs(dx) < 7) return;
        dir = dx > 0 ? 1 : -1;
        settle();
      }
      lift = Math.max(-0.15, Math.min(0.3, (y0 - e.clientY) / 320));
      const next = Math.max(0, Math.min(1, dir * dx / (pack.offsetWidth * 0.8)));
      const ahead = next > p;
      show(next);
      if (ahead) spark(1);
      if (Math.abs(p - lastTick) > 0.09) { lastTick = p; rvNoise({ dur: 0.05, from: 3800, to: 2600, q: 1.1, vol: 0.05 }); }
      if (p >= 1) finish();
    });
    const up = e => {
      if (!down || done) return;
      down = false;
      const tap = performance.now() - t0 < 300 && Math.hypot(e.clientX - x0, e.clientY - y0) < 10;
      if (p > 0.45 || (tap && e.type === "pointerup")) { finish(); return; }
      lastTick = 0;
      glide(0, 200); // pas assez loin : la bande se recolle
    };
    pack.addEventListener("pointerup", up);
    pack.addEventListener("pointercancel", up);
  });
}

// ============================================================
// 2. L'emballage glisse vers le bas et découvre les cartes, déjà à leur place
// ============================================================
async function rvDeckOut(pack) {
  const cw = rv.cw, deck = rv.deck, back = pack._back, me = rv;
  const inside = (y, sc) => `translate3d(0, ${(cw * y).toFixed(1)}px, 0) scale(${sc})`;
  deck.forEach((c, i) => { rvPlace(c, inside(0.05, 0.86)); c.style.zIndex = String(20 - i); c.classList.toggle("under", i > 0); c.style.opacity = "1"; });
  back.classList.add("open");
  // Les cartes dépassent de l'ouverture…
  rvNoise({ dur: 0.35, from: 500, to: 3200, q: 0.6, vol: 0.09 });
  deck.forEach(c => rvMove(c, inside(-0.07, 0.86), 190, "cubic-bezier(0.2, 0.8, 0.3, 1)"));
  [pack, back].forEach(n => rvMove(n, "translate3d(0, 5px, 0)", 190, "ease-out"));
  await rvWait(170);
  if (rv !== me) return;
  // … et l'emballage s'en va par le bas
  const gone = `translate3d(0, ${Math.round(window.innerHeight * 0.54 + cw * 0.9)}px, 0)`;
  [pack, back].forEach(n => rvMove(n, gone, 430, "cubic-bezier(0.55, 0.05, 0.8, 0.5)").then(() => { if (n === pack) pack._tear.free(); n.remove(); }));
  await rvWait(250);
  if (rv !== me) return;
  deck.forEach((c, i) => rvMove(c, rvStackTf(i, c), 300, "cubic-bezier(0.3, 1.5, 0.5, 1)"));
  await rvWait(130);
  if (rv !== me) return;
  rvSfx("sfxThump");
  rvVibrate(15);
  if (deck.length) rvRing("#ffffff", 0.7, 1.6, 500, 0.35);
  await rvWait(130);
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
  return rv.idx >= rv.deck.length - 1 ? "Touche pour voir ton tirage" : rv.idx === 0 ? "Touche pour la suivante" : "";
}

// La carte du dessus est prête : une petite se retourne toute seule, une grosse laisse
// fuir sa lumière et attend qu'on la touche
function rvArm() {
  const card = rv.deck[rv.idx], L = rvLevel(card._item);
  rv.rush = false;
  rvRenderDots();
  rvSetSkip(true);
  if (L >= 2) {
    rv.phase = "back";
    rv.queued = false; // on ne rate jamais une grosse carte en touchant trop vite
    card.style.setProperty("--gc", "#ffffff");
    card.classList.add("leak");
    rv.emitter = rvEmitFrom(card, "#ffffff", 0.35);
    rvSetHint("Quelque chose brille…");
  } else rvReveal(card);
}

// La carte est retournée : si le joueur a déjà touché, on passe à la suivante
function rvFront() {
  if (!rv) return;
  rv.phase = "front";
  rv.rush = false;
  rv.frontAt = performance.now();
  if (rv.queued) { rv.queued = false; rvFlick(rv.deck[rv.idx], 1); }
}

async function rvReveal(card) {
  const item = card._item, L = rvLevel(item), token = rv.token, ep = rv.ep;
  rv.phase = "busy";
  rv.rush = false;
  rvSetHint("");
  rvStopEmit();
  if (L < 2) {
    // Petite carte : retournement vif, un éclat pour les rares
    rvSfx("sfxFlip", 0.07);
    card.classList.add("flipped");
    rvMove(card, "translate3d(0,-10px,0) scale(1.05)", 130, "ease-out").then(() => { if (!card._gone && !card.classList.contains("dragging")) rvMove(card, "translate3d(0,0,0) scale(1)", 220, "cubic-bezier(0.2, 1.4, 0.4, 1)"); });
    rvCaption(item);
    await rvWait(110);
    if (!rv || rv.token !== token || rv.ep !== ep) return;
    rvSfx("sfxReveal", item);
    if (L === 1) {
      rvGlow(card, rvColor(item), 0.7);
      const b = rvCenter(card);
      rvBurst(b.x, b.y, rvPalette(item), 20, { speed: [2, 6] });
      rvRing(rvColor(item), 0.9, 1.8, 500, 0.5);
    }
    rvSetHint(rvNextHint());
    rvFront();
    return;
  }

  // Grosse carte : le suspense monte palier par palier
  const vig = document.getElementById("ovVig");
  vig.classList.add("on");
  rvHideCaption();
  await rvSkippable(rvMove(card, "translate3d(0,-14px,0) scale(1.1)", 300, "cubic-bezier(0.3, 0, 0.2, 1)"));
  if (!rv || rv.token !== token || rv.ep !== ep) return;
  const stepMs = rv.fast ? 160 : [0, 0, 340, 380, 420][L];
  const b = rvCenter(card);
  rvTone({ f: 55, to: 90, dur: (stepMs * L + 500) / 1000, type: "sawtooth", vol: 0.035 });
  rvNoise({ dur: (stepMs * L + 500) / 1000, from: 200, to: 1600, q: 0.8, vol: 0.05, type: "lowpass" });
  for (let s = 1; s <= L; s++) {
    if (rv.rush) break; // touché pendant la montée : directement l'éclair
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
    if (!rv || rv.token !== token || rv.ep !== ep) return;
  }
  await rvWait(rv.fast ? 80 : L >= 3 ? 240 : 120);
  if (!rv || rv.token !== token || rv.ep !== ep) return;
  rv.rush = false; rv.queued = false;

  // L'éclair : la carte se retourne derrière la lumière
  rvFlash(L >= 3 ? 1 : 0.85, L >= 3 ? 900 : 650);
  await new Promise(res => rvLater(res, 80));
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
  // On admire toujours la carte au moins un instant ; ensuite un toucher suffit
  await new Promise(res => rvLater(res, 380));
  await rvWait(180);
  if (!rv || rv.token !== token || rv.ep !== ep) return;
  rvCaption(item);
  if (!rv.fast) card.querySelector(".ov-tilt").classList.add("sway");
  rv.queued = false;
  rvFront();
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
  rvMove(card, `translate3d(${Math.round(dir * window.innerWidth * 1.05)}px, ${Math.round(rand(-80, -30))}px, 0) rotate(${(dir * rand(20, 32)).toFixed(1)}deg)`, fast ? 200 : 260, "cubic-bezier(0.4, 0, 0.8, 0.6)").then(() => card.remove());
  rv.idx += 1;
  rvRenderDots();
  if (rv.idx >= rv.deck.length) { rvSetSkip(false); rvLater(rvRecap, 160); return; }
  rvLayoutStack(true);
  if (!fast) rvArm();
}

// « Passer » : les petites cartes défilent d'un coup, on s'arrête avant une grosse ;
// un deuxième appui (ou ×5 / ×10) va directement au récapitulatif.
async function skipRevealToSummary() {
  if (!rv || rv.phase === "pack" || rv.phase === "recap" || rv.phase === "skip") return;
  const token = rv.token, top = rv.deck[rv.idx];
  const direct = rv.multi || !top || rvLevel(top._item) >= 2 || !rv.deck.slice(rv.idx).some(c => rvLevel(c._item) >= 2);
  if (direct) {
    rvSetSkip(false);
    rvStopEmit();
    rv.phase = "skip";
    rv.idx = Math.min(rv.idx, rv.deck.length);
    rvClearTimers(); rv.waits.clear(); rv.ep++;
    rvHideCaption(); rvHideBanner();
    document.getElementById("ovVig").classList.remove("on");
    rv.rays.classList.remove("on");
    rv.deck.forEach((c, i) => { if (i >= rv.idx) rvMove(c, `translate3d(0, ${Math.round(window.innerHeight * 0.8)}px, 0)`, 220, "cubic-bezier(0.5, 0, 0.8, 0.5)", [1, 0]); });
    rvLater(rvRecap, 160);
    return;
  }
  rvStopEmit();
  rvClearTimers(); rv.waits.clear(); rv.ep++;
  rv.phase = "skip";
  while (rv && rv.token === token && rv.idx < rv.deck.length) {
    const c = rv.deck[rv.idx];
    if (rvLevel(c._item) >= 2 && !c.classList.contains("flipped")) break;
    if (!c.classList.contains("flipped")) c.classList.add("instant", "flipped");
    rvFlick(c, 1, true);
    rv.phase = "skip";
    await new Promise(res => rvLater(res, 60));
  }
  if (rv && rv.token === token && rv.idx < rv.deck.length) rvArm();
}

// ---------- Toucher et glisser ----------
const rvPtr = { down: false, x0: 0, y0: 0, t0: 0, dx: 0, dy: 0 };

function rvOnDown(e) {
  if (!rv || e.target.closest(".ov-recap, button")) return;
  if (rv.phase === "pack") {
    if (rv.opened) { rvRush(); return; }                 // le paquet est en train de sortir
    if (rv.openNow && !e.target.closest(".ov-pack")) rv.openNow();
    return;
  }
  if (rv.phase === "busy") { rv.queued = true; rvRush(); return; }
  if (rv.idx >= rv.deck.length || (rv.phase !== "back" && rv.phase !== "front")) return;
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
    // Miniatures ici : 60 grandes images d'un coup faisaient ramer le récapitulatif
    cell.appendChild(buildCardElement(it, it.mega ? { ownedCount: count, noClick: true } : { ownedCount: count, eager: true, noClick: true, thumbW: 240 }));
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
      // On enchaîne sans repasser par la page : elle se remettra à jour à la fin
      closeReveal({ silent: true });
      openPacks(packId, n);
    }
  });

  // Les cartes viennent se ranger une à une depuis le centre
  const cx = window.innerWidth / 2, cy = window.innerHeight * 0.46;
  const step = Math.min(35, 400 / items.length);
  cells.forEach((cell, k) => {
    const r = cell.getBoundingClientRect();
    if (rv.fast || r.top > window.innerHeight) { cell.style.opacity = "1"; return; }
    const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    cell.animate([
      { transform: `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(0.6) rotate(${Math.round(rand(-12, 12))}deg)`, opacity: 0 },
      { transform: "none", opacity: 1 }
    ], { duration: 320, delay: 20 + k * step, easing: "cubic-bezier(0.2, 1.25, 0.4, 1)", fill: "both" });
    if (k < 8) rvLater(() => rvSfx("sfxFlip", 0.035), 160 + k * step);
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
  rvStage().querySelectorAll(".ov-pack").forEach(p => p._tear && p._tear.free());
  rvStage().innerHTML = "";
  document.getElementById("ovBanner").innerHTML = "";
  document.getElementById("ovDots").innerHTML = "";
  document.getElementById("ovVig").classList.remove("on");
  rvSetHint("");
  overlay.classList.remove("open");
  document.body.classList.remove("no-scroll");
  if (options.silent) return;
  switchTab("boosters");
  renderStats();
  if (typeof fondRefresh === "function") setTimeout(fondRefresh, 500);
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
