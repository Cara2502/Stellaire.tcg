// ============================================================
// Stellaire TCG — Ouverture des boosters
// Le booster se déchire (au doigt ou d'un appui), puis :
//  • 1 booster  : les cartes forment un paquet, on les retourne une à une
//                 (la meilleure en dernier), on les balaie sur le côté ;
//  • 5 ou 10    : toutes les cartes se posent en grille et se retournent en cascade,
//                 les grosses cartes restent cachées et brillent : on les révèle soi-même.
// Les effets (étincelles, étoiles, rayons) dépendent de la rareté.
// Tout finit sur un récapitulatif avec « Ouvrir encore » et « Terminer ».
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

// Palier d'effets : "mythic" > "legendary" > "epic" > "rare" > ""
function rvTier(item) {
  switch (item.rarity) {
    case "Mythique": case "Shiny Stellaire": case "Méga": return "mythic";
    case "Légendaire": case "Shiny UR": return "legendary";
    case "Ultra Rare": case "Shiny SR": return "epic";
    case "Rare": case "Shiny R": return "rare";
    default: return "";
  }
}

// Une « grosse » carte : on la laisse cachée dans la grille pour que le joueur la révèle
function rvIsHit(item) {
  return item.shiny || SUMMARY_ORDER.indexOf(item.rarity) >= SUMMARY_ORDER.indexOf("Ultra Rare");
}

// Téléphones et petites machines : moins de particules, toile moins définie
const RV_LOW = (navigator.hardwareConcurrency || 4) <= 4
  || !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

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

// Minuterie liée à l'ouverture en cours : ignorée si l'écran a été fermé entre-temps
function rvLater(fn, ms) {
  if (!rv) return;
  const token = rv.token;
  const id = setTimeout(() => {
    if (rv && rv.token === token && revealActive) fn();
  }, ms);
  rv.timers.push(id);
}

function rvClearTimers() {
  if (rv) rv.timers.forEach(clearTimeout);
  document.querySelectorAll(".rv-mega-evo").forEach(el => el.remove());
}

function rvEl(tag, className, html) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (html != null) el.innerHTML = html;
  return el;
}

function rvVibrate(pattern) {
  if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) {} }
}

// ---------- Préchargement des images (fini les cartes sans Pokémon) ----------
// Les images décodées restent gardées en mémoire pendant l'ouverture : le navigateur
// ne les jette pas avant qu'on les affiche (gros tirages ×5 / ×10).
let rvImageKeep = [];

function preloadCardImages(cards, onProgress) {
  const seen = new Set();
  const jobs = [];
  rvImageKeep = [];
  let loaded = 0;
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
      if (c.mega) {
        // Le Pokémon de base, montré pendant la Méga-Évolution
        const base = new Image();
        base.src = getSpriteUrl(c.dex.id, false);
        rvImageKeep.push(base);
      }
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

// Décode à l'avance les images des cartes déjà construites (cachées sous leur dos) :
// sans ça, le téléphone décode l'image du Pokémon au moment même du retournement (saccade).
function rvDecodeImages(root) {
  if (!root) return;
  root.querySelectorAll(".tcg-card img").forEach(img => {
    if (img.decode) img.decode().catch(() => {});
  });
}

function renderCounters() {
  document.getElementById("statBoosters").textContent = totalBoosters();
  const fe = document.getElementById("freeBoostersCount"); if (fe) fe.textContent = state.hourlyFree;
  const be = document.getElementById("bonusBoostersCount"); if (be) be.textContent = state.boosters;
  document.getElementById("statOwned").textContent = Object.keys(state.collection).length;
  renderOpenButtons();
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
      showToast("Plus de booster ! Ils reviennent toutes les 2 heures, ou passe par la boutique.");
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

// Boutons « Ouvrir ×1 / ×5 / ×10 » : pour le booster mis en vitrine
function renderOpenButtons() {
  const id = typeof selectedPackId === "string" ? selectedPackId : "standard";
  const have = packsAvailable(id);
  const main = document.getElementById("openBoosterBtn");
  if (main) {
    // Plus de booster : le bouton mène à la Boutique au lieu de rester grisé
    main.disabled = false;
    main.classList.toggle("is-empty", have <= 0);
    main.textContent = have > 0 ? "Ouvrir un booster" : "Obtenir des boosters";
  }
  [5, 10].forEach(n => {
    const b = document.getElementById(`openBooster${n}Btn`);
    if (b) {
      b.disabled = have < n;
      b.title = have < n ? `Il faut ${n} boosters` : `Ouvrir ${n} boosters d'un coup`;
    }
  });
}

// La vitrine de l'onglet Ouvrir montre le booster choisi dans « Mes boosters »
function renderBoosterHero() {
  const id = typeof selectedPackId === "string" ? selectedPackId : "standard";
  const isStd = id === "standard";
  const info = isStd ? null : getPackInfo(id);
  const stage = document.getElementById("openStage");
  if (stage) {
    stage.style.setProperty("--c1", isStd ? "#8f6cff" : info.colors[0]);
    stage.style.setProperty("--c2", isStd ? "#2a1a6e" : info.colors[1]);
  }
  const img = document.getElementById("heroPackImg");
  if (img && img.getAttribute("src") !== getPackImage(id)) img.src = getPackImage(id);
  const name = document.getElementById("heroPackName");
  const desc = document.getElementById("heroPackDesc");
  const stock = document.getElementById("heroPackStock");
  const std = document.getElementById("heroStandardStats");
  if (name) name.textContent = isStd ? "Booster Standard" : info.name;
  if (desc) desc.textContent = isStd ? "6 cartes • 2 gratuits toutes les 2 heures" : info.desc;
  if (stock) {
    stock.hidden = isStd;
    if (!isStd) stock.innerHTML = `<span><b>×${packsAvailable(id)}</b> en stock</span>`;
  }
  if (std) std.hidden = !isStd;
  if (stage) stage.classList.toggle("is-empty", packsAvailable(id) <= 0);
  renderOpenButtons();
}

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

  const byRank = (dir) => drawn
    .map((c, i) => ({ c, i }))
    .sort((a, b) => dir * (SUMMARY_ORDER.indexOf(a.c.rarity) - SUMMARY_ORDER.indexOf(b.c.rarity)) || a.i - b.i)
    .map(x => x.c);

  rv = {
    token,
    cards: drawn,
    packId: packId || "standard",
    fromPack: !!packId,          // ouverture « normale » (sinon : outils admin / démo)
    packs,
    multi: packs > 1,
    deckOrder: byRank(1),        // paquet : la meilleure carte en dernier
    gridOrder: byRank(-1),       // grille : les meilleures en haut
    phase: "pack",
    ready: false,
    wantOpen: false,
    timers: [],
    index: 0,
    flipped: false,
    busy: false,
    lockUntil: 0,
    tear: 0,
    hitsLeft: 0,
    spot: null
  };

  // Téléchargement des images lancé tout de suite, avant même d'afficher le booster
  const preload = preloadCardImages(drawn, (n, total) => {
    // Si le joueur a déjà ouvert le booster, il voit où en est le chargement
    if (!rv || rv.token !== token || !rv.wantOpen) return;
    const hint = rvStage().querySelector(".rv-hint");
    if (hint) hint.innerHTML = `<strong>Préparation des cartes… ${n} / ${total}</strong>`;
  });

  const overlay = document.getElementById("revealOverlay");
  document.body.classList.add("no-scroll");
  overlay.classList.add("open");
  overlay.dataset.mode = "pack";
  overlay.style.removeProperty("--bgc");
  document.getElementById("revealStageCenter").innerHTML = "";
  rvSetDock("");
  rvSetSkip(true);
  rvFxResize();
  rvSetCounter(packs > 1 ? `${packs} boosters · ${drawn.length} cartes` : rvPackName(rv.packId).replace(/^Booster /, ""));

  rvShowPack();
  preload.then(() => {
    if (!rv || rv.token !== token) return;
    rv.ready = true;
    if (rv.wantOpen) rvTearPack();
  });
}

function rvSetCounter(text) {
  document.getElementById("revealCounter").textContent = text;
}

function rvSetSkip(visible) {
  const b = document.getElementById("skipToSummaryBtn");
  if (b) b.hidden = !visible;
}

function rvStage() {
  return document.getElementById("revealStageCenter");
}

function rvSetMode(mode) {
  document.getElementById("revealOverlay").dataset.mode = mode;
}

function rvTint(color) {
  const overlay = document.getElementById("revealOverlay");
  if (color) overlay.style.setProperty("--bgc", color);
  else overlay.style.removeProperty("--bgc");
}

// ============================================================
// 1. Le booster
// ============================================================
function rvPackAura(cards) {
  const tiers = cards.map(rvTier);
  if (tiers.includes("mythic")) return "mythic";
  if (tiers.includes("legendary")) return "legendary";
  if (cards.some(c => c.shiny)) return "shiny";
  if (tiers.includes("epic")) return "epic";
  return "";
}

function rvShowPack() {
  const aura = rvPackAura(rv.cards);
  const scene = rvEl("div", "rv-scene rv-pack-scene");
  const ghosts = rv.multi
    ? '<div class="rv-pack-ghost g2" aria-hidden="true"></div><div class="rv-pack-ghost g1" aria-hidden="true"></div>'
    : "";
  scene.innerHTML = `
    <div class="rv-pack-rays${aura ? ` aura-${aura}` : ""}" aria-hidden="true"></div>
    <div class="rv-pack-halo${aura ? ` aura-${aura}` : ""}" aria-hidden="true"></div>
    <div class="rv-pack${aura ? ` aura-${aura}` : ""}${rv.multi ? " is-multi" : ""}" role="button" aria-label="Ouvrir le booster">
      ${ghosts}
      <div class="rv-pack-top" aria-hidden="true"></div>
      <div class="rv-pack-body" aria-hidden="true">
        <div class="rv-pack-fallback"><span>✦</span><b>STELLAIRE</b></div>
        <span class="rv-pack-shine"></span>
      </div>
      <div class="rv-pack-tear" aria-hidden="true"><i></i></div>
      <div class="rv-pack-beam" aria-hidden="true"></div>
      ${rv.multi ? `<span class="rv-pack-count">×${rv.packs}</span>` : ""}
    </div>
    <div class="rv-hint">
      <div class="rv-hint-swipe" aria-hidden="true"><i></i></div>
      <strong>Glisse ton doigt sur le booster pour le déchirer</strong>
      <span>ou touche-le</span>
    </div>`;
  rvStage().appendChild(scene);
  rvApplyTearShape(scene.querySelector(".rv-pack"));

  const art = new Image();
  art.onload = () => {
    const pack = scene.querySelector(".rv-pack");
    if (!pack) return;
    pack.style.setProperty("--pack-img", `url("${art.src}")`);
    pack.classList.add("has-art");
  };
  art.src = getPackImage(rv.packId);

  // On prépare les cartes pendant que le booster attend : l'ouverture ne fige plus l'écran
  const token = rv.token;
  setTimeout(() => {
    if (!rv || rv.token !== token || rv.phase !== "pack") return;
    if (rv.multi) rvBuildGridScene(true);
    else rvBuildDeck(scene);
  }, 450);
}

// Bord déchiré en dents de scie (différent à chaque booster). Le haut et le bas
// du booster sont deux découpes complémentaires de la même image : la couture
// est invisible tant que le booster n'est pas ouvert.
function rvApplyTearShape(pack) {
  if (!pack) return;
  const line = 13; // hauteur de la déchirure, en % du booster
  const n = 30 + Math.floor(Math.random() * 10);
  const pts = [];
  let drift = 0;
  for (let i = 0; i <= n; i++) {
    let x = (i / n) * 100;
    if (i > 0 && i < n) x += (Math.random() - 0.5) * (70 / n);
    // petites dents irrégulières + une légère dérive, comme un vrai papier alu déchiré
    drift = Math.max(-1, Math.min(1, drift + (Math.random() - 0.5) * 0.6));
    const tooth = (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.75);
    const y = i === 0 || i === n ? line : line + drift + tooth;
    pts.push([x, y]);
  }
  const pt = (x, y) => `${x.toFixed(2)}% ${y.toFixed(2)}%`;
  const fwd = pts.map(([x, y]) => pt(x, y));
  const back = pts.slice().reverse().map(([x, y]) => pt(x, y));
  pack.style.setProperty("--clip-top", `polygon(0 0, 100% 0, ${back.join(", ")})`);
  pack.style.setProperty("--clip-body", `polygon(${fwd.join(", ")}, 100% 100%, 0 100%)`);
  const lipTop = pts.map(([x, y]) => pt(x, y - 0.05));
  const lipBot = pts.slice().reverse().map(([x, y]) => pt(x, y + 0.55));
  pack.style.setProperty("--clip-lip", `polygon(${lipTop.join(", ")}, ${lipBot.join(", ")})`);
}

function rvPackEl() {
  return rvStage().querySelector(".rv-pack");
}

// Déchirure qui suit le doigt (0 → 1)
function rvTearProgress(dx) {
  const pack = rvPackEl();
  if (!pack || rv.phase !== "pack") return;
  const rect = (rvPointer && rvPointer.packRect) || pack.getBoundingClientRect();
  const w = rect.width || 200;
  rv.tear = Math.max(0, Math.min(1, Math.abs(dx) / (w * 0.85)));
  pack.classList.add("tearing");
  pack.style.setProperty("--tear", rv.tear.toFixed(3));
  pack.style.setProperty("--tear-dir", dx >= 0 ? "1" : "-1");
  pack.style.setProperty("--hinge", dx >= 0 ? "right" : "left");
  pack.style.setProperty("--tear-grad", dx >= 0 ? "to right" : "to left");
  if (rv.tear > 0.08 && Math.random() < 0.35) {
    const r = rect;
    const x = dx >= 0 ? r.left + r.width * rv.tear : r.right - r.width * rv.tear;
    rvFxBurst(x, r.top + r.height * 0.13, { count: 3, colors: ["#fff", "#ffe9a8"], speed: [1, 3], size: [1, 2.5], life: [18, 30], gravity: 0.08 });
  }
}

function rvTearCancel() {
  const pack = rvPackEl();
  if (!pack) return;
  rv.tear = 0;
  pack.classList.remove("tearing");
  pack.style.setProperty("--tear", "0");
}

function rvTearPack() {
  if (!rv || rv.phase !== "pack") return;
  const pack = rvPackEl();
  const scene = rvStage().querySelector(".rv-pack-scene");
  if (!pack || !scene) return;
  if (!rv.ready) {
    // Images pas encore prêtes : le booster tremble en attendant, il s'ouvrira tout seul
    rv.wantOpen = true;
    pack.classList.add("waiting");
    scene.querySelector(".rv-hint").innerHTML = "<strong>Préparation des cartes…</strong>";
    return;
  }
  rv.phase = "opening";
  const fast = prefersReducedMotion();
  const fromSwipe = rv.tear > 0.3;
  pack.classList.remove("waiting", "tearing");
  pack.classList.add("opening");
  if (fromSwipe) pack.classList.add("from-swipe");
  // La déchirure finit de courir jusqu'au bout (animée via @property --tear)
  requestAnimationFrame(() => pack.style.setProperty("--tear", "1"));
  scene.querySelector(".rv-hint").classList.add("gone");
  const aura = rvPackAura(rv.cards);
  const auraColors = {
    mythic: ["#ffffff", "#ff8fd8", "#ff5f9a", "#c9a0ff"],
    legendary: ["#ffffff", "#ffe28a", "#ffcf4d", "#ff9d3d"],
    shiny: ["#ffffff", "#bfe6ff", "#ffc8f0", "#fff3b0"],
    epic: ["#ffffff", "#d7b8ff", "#a56cf2"],
    "": ["#ffffff", "#fff3c4", "#f2d68f"]
  }[aura];

  // Le paquet de cartes est déjà là, caché dans le booster
  if (!rv.multi && !scene.querySelector(".rv-deck")) rvBuildDeck(scene);
  // Pendant la déchirure : on s'assure que les images des cartes sont prêtes à s'afficher
  rvDecodeImages(rvStage());
  // … et on télécharge déjà leurs miniatures (classeur, accueil, profil après l'ouverture)
  rvPrefetchThumbs(rv.cards);

  const tearAt = fast ? 0 : fromSwipe ? 120 : 340;
  rvLater(() => {
    pack.classList.add("torn");
    rvVibrate(18);
    if (typeof sfxTear === "function") sfxTear();
    if (!fast) {
      const r = pack.getBoundingClientRect();
      // Éclair et onde de choc à la déchirure (plus forts si une grosse carte attend)
      rvFlash(auraColors[1], !aura);
      rvRing(r.left + r.width / 2, r.top + r.height * 0.13, auraColors[2] || auraColors[1], aura === "legendary" || aura === "mythic" ? 2 : 1);
      rvFxBurst(r.left + r.width / 2, r.top + r.height * 0.13, {
        count: aura ? 70 : 45, colors: auraColors, speed: [3, 9], size: [1.5, 4], life: [35, 70],
        gravity: 0.12, angle: -Math.PI / 2, spread: Math.PI * 0.9, shape: "mix"
      });
    }
  }, tearAt);

  if (!rv.multi && !fast) {
    rvLater(() => rvExtractDeck(scene, pack), tearAt + 140);
  } else if (!rv.multi) {
    rvLater(() => scene.classList.add("deck-rise"), tearAt);
    rvLater(() => scene.classList.add("pack-drop"), tearAt + 50);
    rvLater(() => rvDeckReady(scene), tearAt + 100);
  } else {
    rvLater(() => scene.classList.add("pack-drop"), tearAt + (fast ? 0 : 450));
    rvLater(() => rvShowGrid({ deal: !fast, summary: false }), tearAt + (fast ? 50 : 700));
  }
}

function rvDeckReady(scene) {
  scene.classList.add("deck-ready");
  rv.phase = "deck";
  rvSetMode("deck");
  rvDeckFaceUp(); // place aussi le paquet (rvLayoutDeck)
}

// Le paquet se retourne d'un coup : toutes les cartes sont face visible, dans l'ordre
// (la meilleure en dernier). On les fait ensuite défiler une par une.
function rvDeckFaceUp() {
  if (!rv || rv.phase !== "deck") return;
  rv.faceUp = true;
  rvLayoutDeck();
  rvFlipTop();
}

// La carte vue va se poser à sa place dans la rangée du bas (une seule animation
// fluide, jouée par la carte graphique ; elle passe au-dessus des autres animations)
function rvPlaceAside(card, item, i, dir) {
  if (typeof sfxFlip === "function") sfxFlip(0.045);
  const slot = rvStage().querySelector(`.rv-trail > i:nth-child(${i + 1})`);
  const move = card.querySelector(".rv-move");
  card.classList.add("gone", "flying");
  const done = () => {
    if (slot) slot.classList.add("filled");
    card.remove();
  };
  if (!slot || !move.animate || prefersReducedMotion()) { done(); return; }
  const r = card.getBoundingClientRect();
  const b = slot.getBoundingClientRect();
  const dx = b.left + b.width / 2 - (r.left + r.width / 2);
  const dy = b.top + b.height / 2 - (r.top + r.height / 2);
  const sc = b.width / r.width;
  const d = dir || -1;
  const start = move.style.transform || "translate3d(0, 0, 0) scale(1) rotate(0deg)";
  const dragged = !!move.style.transform;
  move.style.transition = "none";
  card.style.zIndex = "300";
  const frames = dragged
    ? [{ transform: start }]
    : [
        { transform: start, easing: "cubic-bezier(0.3, 0, 0.5, 1)" },
        { transform: `translate3d(${d * 16}px, -24px, 0) scale(1.03) rotate(${d * 3}deg)`, offset: 0.2 }
      ];
  frames[frames.length - 1].easing = "cubic-bezier(0.45, 0, 0.15, 1)";
  frames.push({ transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sc.toFixed(4)}) rotate(0deg)` });
  const anim = move.animate(frames, { duration: dragged ? 420 : 560, fill: "forwards" });
  anim.onfinish = done;
  anim.oncancel = done;
}

// Les cartes sortent PAR l'ouverture (rien ne dépasse derrière le booster) pendant
// que le booster glisse vers le bas ; puis le paquet vient au premier plan.
function rvExtractDeck(scene, pack) {
  const deck = scene.querySelector(".rv-deck");
  if (!deck || !deck.animate) { scene.classList.add("pack-drop"); rvDeckReady(scene); return; }
  const token = rv.token;
  const pr = pack.getBoundingClientRect();
  const sr = scene.getBoundingClientRect();
  const W = deck.offsetWidth, H = deck.offsetHeight;
  const fx = sr.left + deck.offsetLeft, fy = sr.top + deck.offsetTop; // centre final du paquet
  const s = Math.min(1, (pr.width * 0.8) / W);
  const sh = s * H;
  const slit0 = pr.top + pr.height * 0.13;
  const total = sh + 20;
  const packDrop = total * 0.4, deckRise = total * 0.6;
  const tx = (pr.left + pr.width / 2 - fx).toFixed(1);
  const y0 = slit0 + 14 + sh / 2 - fy;
  const RISE = 720, POP = 580;
  // Tout est joué par la carte graphique (aucun calcul image par image) : fluide même
  // si le téléphone est occupé. Le paquet reste derrière le booster tant qu'il sort.
  deck.style.transition = "none";
  deck.style.opacity = "1";
  deck.classList.add("extracting");
  scene.classList.add("deck-ready");
  pack.animate(
    [{ translate: "0 0", easing: "cubic-bezier(0.65, 0, 0.35, 1)" }, { translate: `0 ${packDrop.toFixed(1)}px` }],
    { duration: RISE, fill: "forwards" }
  );
  const anim = deck.animate([
    { transform: `translate(${tx}px, ${y0.toFixed(1)}px) scale(${s.toFixed(4)})`, easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
    { transform: `translate(${tx}px, ${(y0 - deckRise).toFixed(1)}px) scale(${s.toFixed(4)})`, offset: RISE / (RISE + POP), easing: "cubic-bezier(0.25, 0.85, 0.3, 1.06)" },
    { transform: "translate(0px, 0px) scale(1)" }
  ], { duration: RISE + POP, fill: "forwards" });
  rvLater(() => {
    scene.classList.add("pack-drop", "deck-pop");
    rvVibrate(10);
  }, RISE);
  // Le paquet se pose au centre : une onde douce et quelques étincelles
  rvLater(() => {
    if (!rv || rv.token !== token) return;
    const r = deck.getBoundingClientRect();
    if (typeof sfxThump === "function") sfxThump();
    rvRing(r.left + r.width / 2, r.top + r.height / 2, "#ffe9a8", 0);
    rvFxBurst(r.left + r.width / 2, r.top + r.height / 2, { count: 26, colors: ["#ffffff", "#fff3c4", "#f2d68f"], speed: [2, 6], size: [1, 3], life: [25, 50], gravity: 0.02, shape: "mix" });
  }, RISE + POP - 120);
  anim.onfinish = () => {
    if (!rv || rv.token !== token) return;
    anim.cancel();
    deck.style.transform = "";
    deck.style.transition = "";
    deck.classList.remove("extracting");
    rv.phase = "deck";
    rvSetMode("deck");
    rvLayoutDeck();
    rvLater(rvDeckFaceUp, 60);
  };
}

// ============================================================
// 2. Le paquet de cartes (1 booster)
// ============================================================
// Dos de carte « Halo » : métal doré, ciel de nuit, un anneau et l'étoile Stellaire
const RV_BACK_HTML = `
  <div class="rv-back-art">
    <span class="rb-ring"></span>
    <span class="rb-star"></span>
    <span class="rb-name">STELLAIRE</span>
  </div>
  <span class="rv-back-sheen"></span>`;

function rvBuildCard(item, className) {
  const tier = rvTier(item);
  const el = rvEl("div", `${className}${tier ? ` t-${tier}` : ""}${item.shiny ? " t-shiny" : ""}${item.mega ? " t-mega" : ""}`);
  el.style.setProperty("--rc", rvColor(item));
  el.innerHTML = `
    <div class="rv-move">
      <div class="rv-tilt">
        <div class="rv-flip">
          <div class="rv-face rv-back">${RV_BACK_HTML}</div>
          <div class="rv-face rv-front"><div class="rv-glare${item.shiny || tier === "legendary" || tier === "mythic" ? " holo" : ""}" aria-hidden="true"></div></div>
        </div>
      </div>
    </div>`;
  const count = (item.mega ? megaOwned(item.mega.code) : state.collection[rvCardKey(item)]) || 1;
  el.querySelector(".rv-front").prepend(buildCardElement(item, { ownedCount: count, eager: true, noClick: true }));
  return el;
}

function rvBuildDeck(scene) {
  const deck = rvEl("div", "rv-deck");
  deck.innerHTML = `
    <div class="rv-deck-fx" aria-hidden="true"><span class="rv-rays"></span><span class="rv-halo"></span></div>`;
  rv.deckOrder.forEach((item, i) => {
    const card = rvBuildCard(item, "rv-card");
    card.dataset.i = i;
    deck.appendChild(card);
  });
  const caption = rvEl("div", "rv-caption");
  scene.appendChild(deck);
  scene.appendChild(caption);
  // Jauge : une pierre par carte, qui prend la couleur de la rareté une fois révélée
  const trail = rvEl("div", "rv-trail");
  trail.setAttribute("aria-hidden", "true");
  trail.style.setProperty("--n", rv.deckOrder.length);
  trail.innerHTML = rv.deckOrder.map(() => "<i></i>").join("");
  // Petites cartes préparées à l'avance (cachées) : rien à construire pendant l'animation
  rv.deckOrder.forEach((item, i) => {
    trail.children[i].appendChild(buildCardElement(item, { noClick: true, eager: true }));
  });
  scene.appendChild(trail);
  rvLayoutDeck();
  rvDecodeImages(scene);
}

function rvTrailMark(i, item) {
  const gem = rvStage().querySelector(`.rv-trail > i:nth-child(${i + 1})`);
  if (!gem) return;
  const tier = rvTier(item);
  gem.style.setProperty("--rc", rvColor(item));
  gem.className = "on" + (tier ? ` t-${tier}` : "") + (item.shiny ? " t-shiny" : "");
}

// Grande bannière animée pour les grosses cartes : RARE ! / LÉGENDAIRE ! / ✦ SHINY ✦
function rvBanner(item) {
  if (!rv) return;
  const tier = rvTier(item);
  if (!tier && !item.shiny) return;
  const labels = { mythic: "MYTHIQUE", legendary: "LÉGENDAIRE", epic: "ULTRA RARE", rare: "RARE" };
  const main = item.mega ? "MÉGA" : item.shiny ? (tier === "mythic" || tier === "legendary" ? `SHINY ${labels[tier]}` : "SHINY") : labels[tier];
  const overlay = document.getElementById("revealOverlay");
  overlay.querySelectorAll(".rv-banner").forEach(b => b.remove());
  const b = rvEl("div", `rv-banner${tier ? ` t-${tier}` : ""}${item.shiny ? " t-shiny" : ""}${item.mega ? " t-mega" : ""}`);
  b.style.setProperty("--rc", rvColor(item));
  const letters = Array.from(main).map((ch, i) => `<span style="--i:${i}">${ch === " " ? "&nbsp;" : escapeHTML(ch)}</span>`).join("");
  b.innerHTML = `
    <div class="rv-banner-band"></div>
    <div class="rv-banner-text">${item.shiny ? '<em class="rv-banner-star">✦</em>' : ""}${letters}${item.shiny ? '<em class="rv-banner-star">✦</em>' : ""}</div>
    ${item.isNew ? '<div class="rv-banner-new">Nouvelle carte !</div>' : ""}`;
  overlay.appendChild(b);
  const life = tier === "mythic" ? 2600 : tier === "legendary" ? 2300 : 1700;
  setTimeout(() => b.classList.add("out"), life);
  setTimeout(() => b.remove(), life + 500);
}

function rvDeckCards() {
  return Array.from(rvStage().querySelectorAll(".rv-deck .rv-card:not(.gone)"));
}

function rvTopCard() {
  return rvStage().querySelector(`.rv-deck .rv-card[data-i="${rv.index}"]`);
}

// Place les cartes en pile : la carte du dessus devant, les autres un peu en dessous
function rvLayoutDeck() {
  if (!rv) return;
  for (const card of rvDeckCards()) {
    const d = Number(card.dataset.i) - rv.index;
    card.style.setProperty("--d", Math.min(d, 4));
    card.style.zIndex = String(100 - d);
    card.classList.toggle("is-top", d === 0);
    card.classList.toggle("is-deep", d > 3);
    // Paquet face visible : on retourne seulement les cartes visibles sous celle du dessus
    if (rv.faceUp && d > 0 && d <= 3) card.classList.add("flipped", "no-anim");
  }
  if (rv.phase === "deck") {
    rvSetCounter(`Carte ${rv.index + 1} / ${rv.deckOrder.length}`);
    const caption = rvStage().querySelector(".rv-caption");
    if (caption) caption.classList.remove("show", "hint-only");
    const top = rvTopCard();
    const item = rv.deckOrder[rv.index];
    // Indice avant de la retourner : le dos d'une grosse carte brille déjà
    if (top && item && (rvTier(item) === "legendary" || rvTier(item) === "mythic")) rvTint(rvColor(item));
    else rvTint("");
  }
}

// Garantit que l'image du Pokémon est bien affichée sur la carte qu'on retourne.
// Si elle n'est pas arrivée (réseau lent, erreur), on la redemande puis on passe à
// l'image de secours ; et on force le téléphone à la redessiner (sur iPhone, une image
// décodée tard dans une carte en 3D peut rester invisible).
function rvEnsureCardImage(holder, item) {
  const img = holder && holder.querySelector(".rv-front .tcg-card img:not(.fa-bg)");
  if (!img || img.dataset.ensured) return;
  img.dataset.ensured = "1";
  const good = () => img.complete && img.naturalWidth > 0;
  const repaint = () => {
    img.style.transform = "translateZ(0)";
    requestAnimationFrame(() => requestAnimationFrame(() => { img.style.transform = ""; }));
  };
  const onReady = () => { if (img.decode) img.decode().then(repaint, repaint); else repaint(); };
  img.addEventListener("load", onReady);
  if (good()) onReady();
  // Toujours rien (requête bloquée ou en échec) : on redemande l'image, puis l'image de secours
  let tries = 0;
  const watch = () => {
    if (!rv || !img.isConnected || good() || tries >= 2) return;
    tries += 1;
    img.src = tries === 1 ? `${getSpriteUrl(item.dex.id, item.shiny)}?r=${Date.now()}` : getFallbackSprite(item.dex.id);
    setTimeout(watch, 4000);
  };
  setTimeout(watch, img.complete ? 0 : 4000);
}

function rvFlipTop() {
  const card = rvTopCard();
  const item = rv.deckOrder[rv.index];
  if (!card || !item || rv.flipped) return;
  rv.flipped = true;
  rvEnsureCardImage(card, item);
  const tier = rvTier(item);
  const fast = prefersReducedMotion();
  const reveal = () => {
    card.classList.remove("charging", "charging-soft");
    card.classList.add("flipped");
    if (typeof sfxReveal === "function") sfxReveal(item);
    rvLater(() => rvRevealFx(card, item, rvStage().querySelector(".rv-deck")), fast ? 0 : 160);
    rvLater(() => rvBanner(item), fast ? 0 : 220);
    rvTrailMark(rv.index, item);
    rvCaption(item);
    rv.busy = false;
    rv.lockUntil = Date.now() + 150; // évite seulement un double appui accidentel
  };
  if (item.mega && !fast) {
    // Carte Méga : le Pokémon de base apparaît et méga-évolue avant le retournement
    rv.busy = true;
    card.classList.add("charging");
    rvTint(rvColor(item));
    rvVibrate([12, 60, 12, 60, 12, 60, 40]);
    if (typeof sfxCharge === "function") sfxCharge(2200);
    rvMegaEvolve(item, reveal);
  } else if ((tier === "legendary" || tier === "mythic") && !fast) {
    rv.busy = true;
    card.classList.add("charging");
    rvTint(rvColor(item));
    rvVibrate([12, 60, 12, 60, 12]);
    if (typeof sfxCharge === "function") sfxCharge(tier === "mythic" ? 1150 : 950);
    rvLater(reveal, tier === "mythic" ? 1150 : 950);
  } else if ((tier === "epic" || item.shiny) && !fast) {
    rv.busy = true;
    card.classList.add("charging-soft");
    rvLater(reveal, 300);
  } else {
    reveal();
  }
}

// Méga-Évolution : le Pokémon de base brille, devient une silhouette de lumière,
// un éclair blanc… et la carte Méga se retourne dessous
function rvMegaEvolve(item, done) {
  const overlay = document.getElementById("revealOverlay");
  overlay.querySelectorAll(".rv-mega-evo").forEach(el => el.remove());
  const m = item.mega;
  const col = t => (typeof MEGA_TYPE_COLORS !== "undefined" && MEGA_TYPE_COLORS[t]) || "#c79bff";
  const evo = rvEl("div", "rv-mega-evo");
  evo.setAttribute("aria-hidden", "true");
  evo.style.setProperty("--tc", col(m.types[0]));
  evo.style.setProperty("--tc2", col(m.types[1] || m.types[0]));
  evo.innerHTML = `
    <div class="rv-me-veil"></div>
    <div class="rv-me-ring"></div>
    <div class="rv-me-ring r2"></div>
    <img class="rv-me-mon" src="${getSpriteUrl(item.dex.id, false)}" alt="" />
    <div class="rv-me-text"><small>Quelque chose se passe…</small><b>${escapeHTML(item.dex.name)} méga-évolue !</b></div>
    <div class="rv-me-flash"></div>`;
  overlay.appendChild(evo);
  rvLater(() => evo.classList.add("glow"), 900);
  rvLater(() => { evo.classList.add("burst"); rvVibrate([40]); }, 2100);
  rvLater(done, 2250);
  rvLater(() => evo.classList.add("out"), 2350);
  setTimeout(() => evo.remove(), 3200);
}

function rvCaption(item) {
  const caption = rvStage().querySelector(".rv-caption");
  if (!caption) return;
  const isLast = rv.index >= rv.deckOrder.length - 1;
  const badge = item.isNew
    ? '<span class="rv-badge rv-badge-new">✦ Nouvelle</span>'
    : '<span class="rv-badge rv-badge-dupe">Doublon</span>';
  caption.classList.remove("show", "hint-only");
  caption.innerHTML = `
    <div class="rv-cap-name">${escapeHTML(item.mega ? megaFullName(item.mega) : item.dex.name)}</div>
    <div class="rv-cap-rar"><span class="rv-rar-pill" style="--rc:${rvColor(item)}">${escapeHTML(item.rarity)}</span>${badge}</div>
    <div class="rv-cap-hint">${isLast ? "Touche pour voir le récapitulatif" : "Touche pour la carte suivante"}</div>`;
  void caption.offsetWidth;
  caption.classList.add("show");
}

// La carte vue part se poser dans la rangée du bas, la suivante apparaît
function rvNextCard(dir) {
  const card = rvTopCard();
  if (card) rvPlaceAside(card, rv.deckOrder[rv.index], rv.index, dir);
  const fx = rvStage().querySelector(".rv-deck-fx");
  if (fx) fx.className = "rv-deck-fx";
  rv.index += 1;
  rv.flipped = false;
  if (rv.index >= rv.deckOrder.length) {
    rvTint("");
    const caption = rvStage().querySelector(".rv-caption");
    if (caption) caption.classList.remove("show");
    rv.busy = true;
    rvLater(() => { rv.busy = false; rvShowGrid({ deal: false, summary: true }); }, 1100);
    return;
  }
  rvLayoutDeck();
  rvLater(rvFlipTop, 40); // carte suivante retournée presque tout de suite
}

// Glisser la carte retournée au doigt
function rvDragCard(dx, dy) {
  const card = rvTopCard();
  if (!card) return;
  const move = card.querySelector(".rv-move");
  move.style.transition = "none";
  move.style.transform = `translate3d(${dx}px, ${dy * 0.35}px, 0) rotate(${dx / 16}deg)`;
}

function rvDragCancel() {
  const card = rvTopCard();
  if (!card) return;
  const move = card.querySelector(".rv-move");
  move.style.transition = "transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.3)";
  move.style.transform = "";
}

// ============================================================
// 3. La grille (5 / 10 boosters) et le récapitulatif
// ============================================================
function rvGridCols(n) {
  const wide = window.innerWidth >= 700;
  if (n <= 6) return 3;
  if (n <= 12) return 4;
  if (n <= 30) return wide ? 6 : 5;
  return wide ? 8 : 6;
}

// Construit la grille (sans l'afficher) : fait pendant que le booster attend, pour ne pas figer l'écran
function rvBuildGridScene(chunked) {
  const list = rv.gridOrder;
  const dense = rvGridCols(list.length) >= 5;
  const scene = rvEl("div", "rv-scene rv-grid-scene is-prebuilt" + (list.length <= 12 ? " few" : "") + (dense ? " dense" : ""));
  scene.innerHTML = `<h2 class="rv-grid-title">Tes cartes</h2>`;
  const grid = rvEl("div", "rv-grid");
  grid.style.setProperty("--cols", rvGridCols(list.length));
  // Un seul écouteur pour toute la grille
  grid.addEventListener("click", e => {
    const cell = e.target.closest(".rv-cell");
    if (!cell || !rv) return;
    e.stopPropagation();
    rvCellTap(cell, rv.gridOrder[Number(cell.dataset.i)]);
  });
  scene.appendChild(grid);
  rvStage().appendChild(scene);
  rv.gridScene = scene;

  let next = 0;
  const addCells = max => {
    const frag = document.createDocumentFragment();
    const end = Math.min(list.length, next + max);
    for (; next < end; next++) {
      const item = list[next];
      const cell = rvBuildCard(item, "rv-cell");
      cell.dataset.i = next;
      if (item.isNew) cell.appendChild(rvEl("span", "rv-new-tag", "Nouveau"));
      frag.appendChild(cell);
    }
    rvDecodeImages(frag);
    grid.appendChild(frag);
  };
  // Construite par petits morceaux (6 cartes par image) pour que le booster reste fluide
  rv.gridFinish = () => { addCells(list.length); rv.gridFinish = null; };
  if (chunked) {
    const token = rv.token;
    const pump = () => {
      if (!rv || rv.token !== token || !rv.gridFinish) return;
      addCells(6);
      if (next < list.length) requestAnimationFrame(pump);
      else rv.gridFinish = null;
    };
    requestAnimationFrame(pump);
  } else {
    rv.gridFinish();
  }
  return scene;
}

function rvShowGrid({ deal, summary }) {
  if (!rv) return;
  const stage = rvStage();
  const list = rv.gridOrder;
  rv.phase = summary ? "summary" : "grid";
  rvSetMode("grid");
  rvTint("");

  const packEl = stage.querySelector(".rv-pack-scene .rv-pack");
  const packRect = packEl ? packEl.getBoundingClientRect() : null;
  stage.querySelectorAll(".rv-scene:not(.rv-grid-scene)").forEach(s => {
    s.classList.add("leaving");
    setTimeout(() => s.remove(), 450);
  });

  const scene = rv.gridScene && rv.gridScene.isConnected ? rv.gridScene : rvBuildGridScene(false);
  if (rv.gridFinish) rv.gridFinish();
  const grid = scene.querySelector(".rv-grid");
  const cells = Array.from(grid.children);
  scene.querySelector(".rv-grid-title").textContent = summary ? "Ton tirage" : "Tes cartes";
  rv.hitsLeft = 0;
  cells.forEach(cell => {
    cell.classList.remove("deal-in", "pop-in", "glowing");
    cell.style.animationDelay = "";
    if (summary) {
      cell.classList.remove("is-hit");
      if (!cell.classList.contains("revealed")) cell.classList.add("flipped", "revealed", "no-anim");
    }
    else if (rvIsHit(list[Number(cell.dataset.i)]) && !cell.classList.contains("revealed")) { cell.classList.add("is-hit"); rv.hitsLeft += 1; }
  });
  scene.classList.remove("is-prebuilt");
  stage.scrollTop = 0;

  const fast = prefersReducedMotion();

  if (summary) {
    rvSetCounter("Récapitulatif");
    rvSetSkip(false);
    if (!fast) cells.forEach((c, i) => { c.classList.add("pop-in"); c.style.animationDelay = `${Math.min(i * 30, 700)}ms`; });
    rvShowSummaryDock();
    rvLater(() => rvSummaryFx(grid), fast ? 0 : 350);
    return;
  }

  // Les cartes sont distribuées depuis le booster (on lit toutes les positions d'abord, puis on écrit)
  rvSetCounter(`${list.length} cartes`);
  const step = Math.min(28, 900 / list.length);
  if (deal && packRect) {
    const cx = packRect.left + packRect.width / 2;
    const cy = packRect.top + packRect.height / 2;
    const rects = cells.map(c => c.getBoundingClientRect());
    cells.forEach((c, i) => {
      const r = rects[i];
      c.style.setProperty("--fx", `${Math.round(cx - (r.left + r.width / 2))}px`);
      c.style.setProperty("--fy", `${Math.round(cy - (r.top + r.height / 2))}px`);
      c.style.setProperty("--fr", `${Math.round(rand(-30, 30))}deg`);
      c.style.animationDelay = `${Math.round(i * step)}ms`;
      c.classList.add("deal-in");
    });
  }
  const dealTime = deal ? list.length * step + 500 : 100;
  rvSetDock(`<div class="rv-dock-line">Les cartes se retournent…</div>`);

  // Retournement en cascade des cartes « normales », par petits groupes (moins de travail par image)
  const normal = cells.filter(c => !c.classList.contains("is-hit") && !c.classList.contains("revealed"));
  const group = list.length > 12 ? 3 : 1;
  const flipStep = fast ? 0 : Math.min(60, 1100 / Math.max(1, Math.ceil(normal.length / group)));
  for (let k = 0; k < normal.length; k += group) {
    const batch = normal.slice(k, k + group);
    rvLater(() => {
      for (const c of batch) {
        if (c.classList.contains("revealed")) continue;
        c.classList.add("flipped", "revealed");
        const item = list[Number(c.dataset.i)];
        if (!fast && !RV_LOW && (rvTier(item) === "rare" || rvTier(item) === "epic")) rvRevealFxSmall(c, item);
      }
    }, dealTime + (k / group) * flipStep);
  }
  rvLater(() => {
    cells.filter(c => c.classList.contains("is-hit")).forEach(c => c.classList.add("glowing"));
    rvAfterCascade();
  }, dealTime + Math.ceil(normal.length / group) * flipStep + 250);
}

function rvAfterCascade() {
  if (!rv || rv.phase !== "grid") return;
  if (rv.hitsLeft > 0) {
    const plural = rv.hitsLeft > 1;
    rvSetCounter(`✨ ${rv.hitsLeft} à révéler`);
    rvSetDock(`
      <div class="rv-dock-line"><b>✨ ${rv.hitsLeft} carte${plural ? "s" : ""} spéciale${plural ? "s" : ""} !</b> Touche celles qui brillent pour les révéler.</div>
      <div class="rv-dock-btns"><button class="btn-secondary" type="button" data-act="reveal-all">Tout révéler d'un coup</button></div>`);
  } else {
    rvToSummary();
  }
}

function rvToSummary() {
  if (!rv) return;
  rv.phase = "summary";
  rvSetCounter("Récapitulatif");
  rvSetSkip(false);
  rvStage().querySelectorAll(".rv-cell").forEach(c => c.classList.add("flipped", "revealed"));
  const title = rvStage().querySelector(".rv-grid-title");
  if (title) title.textContent = "Ton tirage";
  rvShowSummaryDock();
}

function rvCellTap(cell, item) {
  if (!rv || rv.spot) return;
  if (rv.phase === "grid" && !cell.classList.contains("revealed")) {
    if (cell.classList.contains("is-hit")) {
      rvOpenSpot(cell, item, true);
      return;
    }
    cell.classList.add("flipped", "revealed");
    return;
  }
  if (cell.classList.contains("revealed")) rvOpenSpot(cell, item, false);
}

// Une carte de la grille s'agrandit au centre de l'écran (pour la révéler ou l'admirer)
function rvOpenSpot(cell, item, toReveal) {
  const overlay = document.getElementById("revealOverlay");
  const spot = rvEl("div", "rv-spot");
  spot.innerHTML = `<div class="rv-spot-fx" aria-hidden="true"><span class="rv-rays"></span><span class="rv-halo"></span></div>`;
  const card = rvBuildCard(item, "rv-card rv-spot-card is-top");
  if (!toReveal) card.classList.add("flipped", "no-anim");
  spot.appendChild(card);
  const caption = rvEl("div", "rv-caption");
  spot.appendChild(caption);
  overlay.appendChild(spot);
  rv.spot = { el: spot, card, cell, item, toReveal, revealed: !toReveal, busy: false };

  // Animation : la carte part de sa case pour venir au centre
  const from = cell.getBoundingClientRect();
  const move = card.querySelector(".rv-move");
  const to = move.getBoundingClientRect();
  if (!prefersReducedMotion() && to.width) {
    const s = from.width / to.width;
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    move.style.transition = "none";
    move.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${s})`;
    void move.offsetWidth;
    move.style.transition = "transform 0.5s cubic-bezier(0.2, 0.9, 0.25, 1.1)";
    move.style.transform = "";
  }
  cell.classList.add("in-spot");
  overlay.classList.add("spotting");
  requestAnimationFrame(() => spot.classList.add("open"));

  if (toReveal) {
    caption.innerHTML = `<div class="rv-cap-hint">Touche pour la retourner</div>`;
    caption.classList.add("show", "hint-only");
    if (rvTier(item) === "legendary" || rvTier(item) === "mythic") rvTint(rvColor(item));
  } else {
    rvSpotCaption(item, caption, false);
  }
}

function rvSpotCaption(item, caption, justRevealed) {
  const badge = item.isNew
    ? '<span class="rv-badge rv-badge-new">✦ Nouvelle</span>'
    : '<span class="rv-badge rv-badge-dupe">Doublon</span>';
  caption.classList.remove("show", "hint-only");
  caption.innerHTML = `
    <div class="rv-cap-name">${escapeHTML(item.mega ? megaFullName(item.mega) : item.dex.name)}</div>
    <div class="rv-cap-rar"><span class="rv-rar-pill" style="--rc:${rvColor(item)}">${escapeHTML(item.rarity)}</span>${badge}</div>
    <div class="rv-cap-hint">${justRevealed ? "Touche pour continuer" : "Touche pour fermer"}</div>`;
  void caption.offsetWidth;
  caption.classList.add("show");
}

function rvSpotTap() {
  const s = rv && rv.spot;
  if (!s || s.busy || Date.now() < rv.lockUntil) return;
  if (!s.revealed) {
    rvEnsureCardImage(s.card, s.item);
    const tier = rvTier(s.item);
    const fast = prefersReducedMotion();
    const reveal = () => {
      s.card.classList.remove("charging", "charging-soft");
      s.card.classList.add("flipped");
      s.revealed = true;
      s.busy = false;
      rv.lockUntil = Date.now() + 400;
      rvLater(() => rvRevealFx(s.card, s.item, s.el), fast ? 0 : 160);
      rvLater(() => rvBanner(s.item), fast ? 0 : 220);
      rvSpotCaption(s.item, s.el.querySelector(".rv-caption"), true);
    };
    if ((tier === "legendary" || tier === "mythic") && !fast) {
      s.busy = true;
      s.card.classList.add("charging");
      rvVibrate([12, 60, 12, 60, 12]);
      rvLater(reveal, tier === "mythic" ? 1150 : 950);
    } else if (!fast) {
      s.busy = true;
      s.card.classList.add("charging-soft");
      rvLater(reveal, 300);
    } else reveal();
    return;
  }
  rvCloseSpot();
}

function rvCloseSpot() {
  const s = rv && rv.spot;
  if (!s) return;
  rv.spot = null;
  rvTint("");
  const { el, card, cell } = s;
  const move = card.querySelector(".rv-move");
  const from = move.getBoundingClientRect();
  const to = cell.getBoundingClientRect();
  if (!prefersReducedMotion() && from.width) {
    const sc = to.width / from.width;
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    move.style.transition = "transform 0.42s cubic-bezier(0.5, 0, 0.3, 1)";
    move.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sc})`;
  }
  el.classList.remove("open");
  el.classList.add("closing");
  document.getElementById("revealOverlay").classList.remove("spotting");
  setTimeout(() => {
    el.remove();
    cell.classList.remove("in-spot");
  }, 430);
  if (s.toReveal && !cell.classList.contains("revealed")) {
    cell.classList.remove("glowing", "is-hit");
    cell.classList.add("flipped", "revealed", "no-anim");
    rv.hitsLeft = Math.max(0, rv.hitsLeft - 1);
    if (rv.phase === "grid") {
      if (rv.hitsLeft === 0) rvLater(rvToSummary, 450);
      else rvAfterCascade();
    }
  }
}

function rvShowSummaryDock() {
  const cards = rv.cards;
  const newCount = cards.filter(c => c.isNew).length;
  const shinyCount = cards.filter(c => c.shiny).length;
  const counts = {};
  for (const c of cards) counts[c.rarity] = (counts[c.rarity] || 0) + 1;
  const chips = SUMMARY_ORDER.slice().reverse().filter(r => counts[r])
    .map(r => `<span class="rv-chip" style="--rc:${REVEAL_COLORS[r]}">${escapeHTML(r)} <b>${counts[r]}</b></span>`).join("");

  let again = "";
  if (rv.fromPack) {
    const have = packsAvailable(rv.packId);
    const n = have >= rv.packs ? rv.packs : have >= 1 ? 1 : 0;
    if (n > 0) again = `<button class="btn-secondary" type="button" data-act="again" data-n="${n}">Ouvrir encore${n > 1 ? ` ×${n}` : ""}</button>`;
  }
  rvSetDock(`
    <div class="rv-dock-line"><b>${cards.length}</b> cartes • <b class="c-new">${newCount}</b> nouvelle${newCount > 1 ? "s" : ""}${shinyCount ? ` • <b class="c-shiny">${shinyCount}</b> Shiny` : ""}</div>
    <div class="rv-chips">${chips}</div>
    <div class="rv-dock-btns">${again}<button class="btn-primary" type="button" data-act="done">Terminer</button></div>`);
}

// Petite pluie d'étincelles au-dessus des meilleures cartes du récapitulatif
function rvSummaryFx(grid) {
  if (prefersReducedMotion()) return;
  const best = Array.from(grid.children).filter(c => rvIsHit(rv.gridOrder[Number(c.dataset.i)])).slice(0, 6);
  best.forEach((c, k) => rvLater(() => rvRevealFxSmall(c, rv.gridOrder[Number(c.dataset.i)]), k * 120));
}

function rvSetDock(html) {
  const dock = document.getElementById("revealDock");
  if (!dock) return;
  dock.innerHTML = html;
  dock.classList.toggle("show", !!html);
}

// ============================================================
// Effets visuels
// ============================================================
const RV_PALETTES = {
  mythic: ["#ffffff", "#ff8fd8", "#ff5f9a", "#c9a0ff", "#8fd8ff", "#fff3b0"],
  legendary: ["#ffffff", "#ffe28a", "#ffcf4d", "#ff9d3d", "#fff3c4"],
  epic: ["#ffffff", "#d7b8ff", "#a56cf2", "#7fd3ff"],
  rare: ["#ffffff", "#9cc4ff", "#4d8ff0"],
  shiny: ["#ffffff", "#fff3b0", "#ffc8f0", "#b8f0ff", "#d8c8ff"],
  "": ["#ffffff", "#f2d68f"]
};

// Grand effet quand une carte se retourne. holder : élément qui reçoit les rayons / halo.
function rvRevealFx(cardEl, item, holder) {
  const tier = rvTier(item);
  const fast = prefersReducedMotion();
  const fxBox = holder && holder.querySelector(".rv-deck-fx, .rv-spot-fx");
  if (fxBox) {
    fxBox.style.setProperty("--rc", rvColor(item));
    fxBox.className = fxBox.className.split(" ")[0] + (tier ? ` fx-${tier}` : "") + (item.shiny ? " fx-shiny" : "");
  }
  const r = cardEl.querySelector(".rv-move").getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  rvRing(cx, cy, rvColor(item), tier === "legendary" || tier === "mythic" ? 2 : tier ? 1 : 0);
  if (fast) return;

  const pal = item.shiny && !tier ? RV_PALETTES.shiny : RV_PALETTES[tier];
  if (tier === "mythic" || tier === "legendary") {
    rvFlash(rvColor(item));
    rvShake();
    rvVibrate(tier === "mythic" ? [30, 50, 90] : [25, 40, 70]);
    rvFxBurst(cx, cy, { count: tier === "mythic" ? 150 : 110, colors: pal, speed: [4, 15], size: [1.5, 4.5], life: [50, 110], gravity: 0.05, drag: 0.955, shape: "mix" });
    rvLater(() => rvFxBurst(cx, cy, { count: 50, colors: pal, speed: [1, 6], size: [2, 6], life: [70, 130], gravity: -0.02, drag: 0.97, shape: "star" }), 220);
    if (tier === "mythic") rvLater(() => rvFxRain(pal, 70), 300);
  } else if (tier === "epic") {
    rvFxBurst(cx, cy, { count: 60, colors: pal, speed: [3, 10], size: [1.5, 3.5], life: [40, 80], gravity: 0.06, shape: "mix" });
  } else if (tier === "rare") {
    rvFxBurst(cx, cy, { count: 26, colors: pal, speed: [2, 7], size: [1.2, 3], life: [30, 60], gravity: 0.05, shape: "spark" });
  } else {
    rvFxBurst(cx, cy, { count: 12, colors: ["#ffffff", rvColor(item)], speed: [1, 4], size: [1, 2.5], life: [25, 45], gravity: 0.03, shape: "dot" });
  }
  if (item.shiny) {
    rvFxBurst(cx, cy, { count: tier ? 30 : 40, colors: RV_PALETTES.shiny, speed: [2, 8], size: [3, 7], life: [55, 95], gravity: 0.015, drag: 0.96, shape: "star" });
  }
}

// Petit effet dans la grille (cartes rares qui se retournent)
function rvRevealFxSmall(cell, item) {
  const r = cell.getBoundingClientRect();
  const tier = rvTier(item);
  if (typeof sfxReveal === "function") sfxReveal(item, true);
  const pal = item.shiny && !tier ? RV_PALETTES.shiny : RV_PALETTES[tier];
  rvFxBurst(r.left + r.width / 2, r.top + r.height / 2, {
    count: tier === "mythic" || tier === "legendary" ? 30 : tier === "epic" ? 16 : 8,
    colors: pal, speed: [1, 4], size: [1, 3], life: [25, 50], gravity: 0.04, shape: item.shiny ? "star" : "spark"
  });
}

function rvRing(x, y, color, strength) {
  const overlay = document.getElementById("revealOverlay");
  const count = strength >= 2 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const ring = rvEl("span", "rv-ring" + (strength ? " strong" : ""));
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.style.setProperty("--rc", color);
    ring.style.animationDelay = `${i * 140}ms`;
    overlay.appendChild(ring);
    setTimeout(() => ring.remove(), 1300);
  }
}

function rvFlash(color, soft) {
  const overlay = document.getElementById("revealOverlay");
  const f = rvEl("span", "rv-flash" + (soft ? " soft" : ""));
  f.style.setProperty("--rc", color);
  overlay.appendChild(f);
  setTimeout(() => f.remove(), 800);
}

function rvShake() {
  const stage = rvStage();
  stage.classList.remove("shake");
  void stage.offsetWidth;
  stage.classList.add("shake");
  setTimeout(() => stage.classList.remove("shake"), 520);
}

// ---------- Particules (une toile qui couvre l'écran) ----------
const rvFx = { canvas: null, ctx: null, parts: [], running: false, dpr: 1, last: 0 };

function rvFxResize() {
  const canvas = document.getElementById("revealCanvas");
  if (!canvas) return;
  rvFx.canvas = canvas;
  rvFx.ctx = canvas.getContext("2d");
  rvFx.dpr = Math.min(RV_LOW ? 1.25 : 2, window.devicePixelRatio || 1);
  const w = Math.round(window.innerWidth * rvFx.dpr);
  const h = Math.round(window.innerHeight * rvFx.dpr);
  // Changer la taille d'une toile la réalloue : seulement si elle a vraiment changé
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

function rvFxBurst(x, y, o) {
  if (!rvFx.ctx || prefersReducedMotion()) return;
  const count = Math.max(1, Math.round(Math.min(o.count || 20, 220) * (RV_LOW ? 0.5 : 1)));
  const spread = o.spread != null ? o.spread : Math.PI * 2;
  const base = o.angle != null ? o.angle : 0;
  for (let i = 0; i < count; i++) {
    const a = spread >= Math.PI * 2 ? rand(0, Math.PI * 2) : base + rand(-spread / 2, spread / 2);
    const sp = rand(o.speed[0], o.speed[1]);
    const life = rand(o.life[0], o.life[1]);
    let shape = o.shape || "spark";
    if (shape === "mix") shape = i % 4 === 0 ? "star" : i % 3 === 0 ? "dot" : "spark";
    rvFx.parts.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      g: o.gravity != null ? o.gravity : 0.05,
      drag: o.drag || 0.965,
      life, max: life,
      size: rand(o.size[0], o.size[1]),
      color: o.colors[i % o.colors.length],
      shape,
      rot: rand(0, Math.PI),
      vr: rand(-0.15, 0.15)
    });
  }
  const maxParts = RV_LOW ? 260 : 700;
  if (rvFx.parts.length > maxParts) rvFx.parts.splice(0, rvFx.parts.length - maxParts);
  if (!rvFx.running) {
    rvFx.running = true;
    rvFx.last = performance.now();
    requestAnimationFrame(rvFxLoop);
  }
}

// Pluie d'étoiles depuis le haut (Mythique)
function rvFxRain(colors, count) {
  const w = window.innerWidth;
  for (let i = 0; i < count; i++) {
    rvFxBurst(rand(0, w), rand(-40, 0), {
      count: 1, colors: [colors[i % colors.length]], speed: [1, 3], size: [2, 5], life: [90, 150],
      gravity: 0.04, drag: 0.99, angle: Math.PI / 2, spread: 0.6, shape: i % 2 ? "star" : "dot"
    });
  }
}

function rvDrawStar(ctx, size) {
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const rr = k % 2 === 0 ? size : size * 0.28;
    const a = (Math.PI / 4) * k;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function rvFxLoop(now) {
  const { ctx, canvas, dpr } = rvFx;
  if (!ctx) { rvFx.running = false; return; }
  const dt = Math.min(3, (now - rvFx.last) / 16.67 || 1);
  rvFx.last = now;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const parts = rvFx.parts;
  // Les particules finies sont retirées en tassant le tableau en un seul passage
  // (un « splice » par particule recopiait tout le tableau à chaque fois)
  let alive = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const dragF = Math.pow(p.drag, dt);
    p.vx *= dragF;
    p.vy = p.vy * dragF + p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    p.life -= dt;
    if (p.life <= 0) continue;
    parts[alive++] = p;
    const t = p.life / p.max;
    ctx.globalAlpha = Math.min(1, t * 1.6);
    if (p.shape === "spark") {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 2.4, p.y - p.vy * 2.4);
      ctx.stroke();
    } else if (p.shape === "star") {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      rvDrawStar(ctx, p.size * (0.6 + 0.4 * Math.sin(t * Math.PI)));
      ctx.restore();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + t * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  parts.length = alive;
  ctx.globalAlpha = 1;
  if (parts.length) requestAnimationFrame(rvFxLoop);
  else {
    rvFx.running = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

// ============================================================
// Gestes : appui, glisser, inclinaison
// ============================================================
let rvPointer = null;

function rvOnDown(e) {
  if (!rv || e.button > 0) return;
  if (e.target.closest(".reveal-hud, .rv-dock")) return;
  if (rv.phase === "grid" || rv.phase === "summary") {
    if (!rv.spot) return; // la grille gère ses appuis elle-même (et peut défiler)
  }
  rvPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, type: e.pointerType };
  if (rv.phase === "pack") {
    const pack = rvPackEl();
    if (pack) rvPointer.packRect = pack.getBoundingClientRect();
  }
}

function rvOnMove(e) {
  if (!rv) return;
  if (rvPointer && e.pointerId === rvPointer.id) {
    const dx = e.clientX - rvPointer.x;
    const dy = e.clientY - rvPointer.y;
    if (!rvPointer.moved && Math.hypot(dx, dy) > 10) rvPointer.moved = true;
    if (!rvPointer.moved) return;
    if (rv.phase === "pack") rvTearProgress(dx);
    else if (rv.phase === "deck" && rv.flipped && !rv.busy && !rv.spot) rvDragCard(dx, dy);
    return;
  }
  if (e.pointerType === "mouse") rvTilt(e);
}

// Le booster s'incline vers le doigt / la souris pendant qu'il attend d'être ouvert
function rvPackTilt(e) {
  if (!rv || rv.phase !== "pack" || prefersReducedMotion()) return;
  const pack = rvPackEl();
  if (!pack) return;
  const r = pack.getBoundingClientRect();
  const x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 1.5)));
  const y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height * 1.5)));
  // « rotate » à part : ne gêne pas les animations du booster (qui utilisent « transform »)
  const angle = Math.min(18, Math.hypot(x, y) * 18);
  pack.style.rotate = angle > 0.5 ? `${-y} ${x} 0 ${angle.toFixed(1)}deg` : "";
  pack.style.setProperty("--pmx", `${50 + x * 40}%`);
}

function rvOnUp(e) {
  if (!rv || !rvPointer || e.pointerId !== rvPointer.id) return;
  const p = rvPointer;
  rvPointer = null;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  if (rv.spot) { if (!p.moved) rvSpotTap(); return; }
  if (rv.phase === "pack") {
    if (!p.moved) { rvTearPack(); return; }
    if (rv.tear >= 0.55) rvTearPack();
    else rvTearCancel();
    return;
  }
  if (rv.phase === "deck") {
    if (rv.busy) return;
    if (p.moved && rv.flipped) {
      if (Math.abs(dx) > 80) { rvNextCard(Math.sign(dx)); return; }
      rvDragCancel();
      return;
    }
    if (p.moved) return;
    if (Date.now() < rv.lockUntil) return;
    if (!rv.flipped) rvFlipTop();
    else rvNextCard(-1);
  }
}

function rvOnCancel() {
  if (!rv || !rvPointer) return;
  rvPointer = null;
  if (rv.phase === "pack") rvTearCancel();
  if (rv.phase === "deck") rvDragCancel();
}

// À la souris, la carte retournée suit le curseur
function rvTilt(e) {
  const target = rv.spot ? rv.spot.card : (rv.phase === "deck" && rv.flipped ? rvTopCard() : null);
  if (!target || prefersReducedMotion()) return;
  const r = target.querySelector(".rv-move").getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  const tilt = target.querySelector(".rv-tilt");
  tilt.style.setProperty("--ry", `${(x - 0.5) * 20}deg`);
  tilt.style.setProperty("--rx", `${(0.5 - y) * 20}deg`);
  tilt.style.setProperty("--mx", `${x * 100}%`);
  tilt.style.setProperty("--my", `${y * 100}%`);
}

// ============================================================
// Fermer / tout révéler
// ============================================================
function skipRevealToSummary() {
  if (!rv) return;
  if (rv.phase === "summary") return;
  if (rv.spot) rvCloseSpot();
  rvClearTimers();
  rv.timers = [];
  rv.busy = false;
  rvShowGrid({ deal: false, summary: true });
}

function closeReveal(options = {}) {
  rvImageKeep = [];
  if (rv) rvClearTimers();
  rv = null;
  rvPointer = null;
  revealActive = false;
  revealToken++;
  const overlay = document.getElementById("revealOverlay");
  overlay.querySelectorAll(".rv-spot, .rv-ring, .rv-flash, .rv-banner").forEach(n => n.remove());
  overlay.classList.remove("spotting");
  rvStage().innerHTML = "";
  rvSetDock("");
  rvTint("");
  rvFx.parts = [];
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
  overlay.addEventListener("pointerdown", rvOnDown);
  // Un téléphone envoie jusqu'à 120 mouvements du doigt par seconde : on n'en traite
  // qu'un par image affichée (le dernier), sinon l'écran recalcule pour rien.
  let moveEvt = null;
  let moveFrame = 0;
  const flushMove = () => {
    if (moveFrame) cancelAnimationFrame(moveFrame);
    moveFrame = 0;
    const e = moveEvt;
    moveEvt = null;
    if (!e) return;
    rvOnMove(e);
    rvPackTilt(e);
  };
  overlay.addEventListener("pointermove", e => {
    moveEvt = e;
    if (!moveFrame) moveFrame = requestAnimationFrame(flushMove);
  });
  // Le dernier mouvement est toujours pris en compte avant de lâcher le doigt
  overlay.addEventListener("pointerup", e => { flushMove(); rvOnUp(e); });
  overlay.addEventListener("pointercancel", () => { flushMove(); rvOnCancel(); });
  // À la souris : sans ça, le navigateur « attrape » l'image du Pokémon au lieu de
  // laisser glisser la carte vers la suivante
  overlay.addEventListener("dragstart", e => e.preventDefault());
  // iPhone : sans ça, le moindre mouvement du doigt pendant un appui fait glisser la page
  // derrière et tout l'écran « saute ». Seules la grille et le récapitulatif défilent.
  overlay.addEventListener("touchmove", e => {
    if (!rv) return;
    if ((rv.phase === "grid" || rv.phase === "summary") && !rv.spot) return;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  overlay.addEventListener("pointerleave", e => {
    if (e.pointerType !== "mouse" || !rv) return;
    overlay.querySelectorAll(".rv-tilt").forEach(t => { t.style.setProperty("--rx", "0deg"); t.style.setProperty("--ry", "0deg"); });
  });

  document.getElementById("skipToSummaryBtn").addEventListener("click", e => { e.stopPropagation(); skipRevealToSummary(); });
  document.getElementById("closeRevealBtn").addEventListener("click", e => { e.stopPropagation(); closeReveal(); });

  document.getElementById("revealDock").addEventListener("click", e => {
    const btn = e.target.closest("button[data-act]");
    if (!btn || !rv) return;
    const act = btn.dataset.act;
    if (act === "done") closeReveal();
    else if (act === "reveal-all") rvToSummary();
    else if (act === "again") {
      const packId = rv.packId;
      const n = Number(btn.dataset.n) || 1;
      closeReveal({ silent: true });
      renderAll();
      openPacks(packId, n);
    }
  });

  // Ouvre le booster mis en vitrine dans « Mes boosters »
  const pick = () => (typeof selectedPackId === "string" ? selectedPackId : "standard");
  document.getElementById("openBoosterBtn").addEventListener("click", () => {
    if (packsAvailable(pick()) <= 0) switchTab("shop");
    else openPacks(pick(), 1);
  });
  // Toucher le booster de la vitrine l'ouvre aussi
  document.getElementById("heroPackBtn").addEventListener("click", () => {
    if (packsAvailable(pick()) > 0) openPacks(pick(), 1);
  });
  [5, 10].forEach(n => {
    const b = document.getElementById(`openBooster${n}Btn`);
    if (b) b.addEventListener("click", () => openPacks(pick(), n));
  });

  window.addEventListener("resize", () => { if (revealActive) rvFxResize(); });
  // Hors de la grille, la molette ne doit pas faire défiler la scène
  rvStage().addEventListener("wheel", e => {
    if (rv && rv.phase !== "grid" && rv.phase !== "summary") e.preventDefault();
  }, { passive: false });
})();
