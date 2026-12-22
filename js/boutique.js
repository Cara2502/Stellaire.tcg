// ============================================================
// Stellaire TCG — Boutique « L'éventail » (choisie par Ronflex le 15/12)
// Deux onglets :
//  - Cartes du jour : 5 cartes par joueur (Commune, Peu commune, Rare, Ultra Rare + un
//    « coup de cœur » plus rare), renouvelées chaque nuit à minuit, prix selon la rareté ;
//  - Boosters rares : Légendaire et Shiny, chacun achetable une fois tous les 2 jours.
// L'éventail en haut, les cases de prix dessous, une barre d'achat en bas (sous le pouce).
// Les boosters Standard ne s'achètent plus : ils sont gratuits (2 toutes les 2 heures).
// ============================================================

// Prix d'une carte selon sa rareté (décidés par Ronflex)
const SHOP_CARD_PRICES = {
  "Commune": 100, "Peu commune": 250, "Rare": 600, "Ultra Rare": 1500,
  "Légendaire": 3500, "Mythique": 6000,
  "Shiny R": 10000, "Shiny SR": 20000, "Shiny UR": 40000, "Shiny Stellaire": 75000
};
const SHOP_CARD_SLOTS = ["Commune", "Peu commune", "Rare", "Ultra Rare"]; // + le coup de cœur
// Rareté du coup de cœur (5e carte)
const SHOP_FAV_ODDS = [
  ["Légendaire", 0.34], ["Shiny R", 0.26], ["Shiny SR", 0.15],
  ["Mythique", 0.14], ["Shiny UR", 0.09], ["Shiny Stellaire", 0.02]
];
const SHOP_HOLD_FROM = 3500;   // à partir de ce prix, on garde le doigt appuyé pour acheter
const RARE_PACK_DAYS = 2;      // Légendaire et Shiny : un de chaque tous les 2 jours
const CP_HOLD_MS = 900;
const CP_PACK_COLORS = { legend: "#ff5a3c", shiny: "#b48cff" };
const CP_CATS = ["cards", "rare"];

const cp = {
  cat: "cards",
  idx: { cards: 0, rare: 0 },
  done: null,       // { id } quand l'écran « C'est à toi ! » est affiché
  hold: null,       // appui en cours sur le bouton
  slots: [],        // les 5 emplacements de l'éventail (2 à gauche, le choisi, 2 à droite)
  offset: 0,        // décalage pendant qu'on glisse (px)
  anim: null,       // glissement automatique en cours
  els: new Map()    // cartes et boosters déjà dessinés
};

function cpEl(id) { return document.getElementById(id); }

// ---------- Règles ----------
// Nombre de jours entre une date « AAAA-MM-JJ » et aujourd'hui
function shopDaysSince(day) {
  if (typeof day !== "string") return Infinity;
  const [y, m, d] = day.split("-").map(Number);
  const [ty, tm, td] = getTodayKey().split("-").map(Number);
  return Math.round((new Date(ty, tm - 1, td) - new Date(y, m - 1, d)) / 86400000);
}

function rarePackField(id) { return id === "legend" ? "legendPackDay" : "shinyPackDay"; }

// Jours à attendre avant de pouvoir racheter ce booster (0 = disponible)
function rarePackWait(id) {
  const since = shopDaysSince(state[rarePackField(id)]);
  if (since >= RARE_PACK_DAYS) return 0;
  return since < 0 ? RARE_PACK_DAYS : RARE_PACK_DAYS - since;
}

// Les 5 cartes du jour : tirées une fois par jour et gardées dans la sauvegarde.
// On propose en priorité des cartes qui manquent au joueur.
function ensureShopCards() {
  const today = getTodayKey();
  const sc = state.shopCards;
  if (sc && sc.day === today && sc.keys.length === 5) return sc;
  const rand = seededRandom(`${today}:${state.activeAccount || "invite"}:boutique`);
  const choose = (rarity, shiny) => {
    const pool = poolOfRarity(DEX, rarity, shiny);
    const missing = pool.filter(d => !(state.collection[`${d.id}_${shiny ? "S" : "N"}`] > 0));
    const list = missing.length ? missing : pool;
    return `${list[Math.floor(rand() * list.length)].id}_${shiny ? "S" : "N"}`;
  };
  const keys = SHOP_CARD_SLOTS.map(r => choose(r, false));
  let roll = rand();
  let fav = SHOP_FAV_ODDS[0][0];
  for (const [rarity, p] of SHOP_FAV_ODDS) {
    if (roll < p) { fav = rarity; break; }
    roll -= p;
  }
  keys.push(choose(fav, fav.indexOf("Shiny") === 0));
  state.shopCards = { day: today, keys, bought: [false, false, false, false, false], seen: [false, false, false, false, false] };
  saveState();
  return state.shopCards;
}

// Temps avant minuit (« 7 h 42 » ou « 12 min »)
function cpUntilMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(1, Math.ceil((next - now) / 60000));
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h} h ${String(mins % 60).padStart(2, "0")}` : `${mins} min`;
}

// ---------- Ce qui est en vente ----------
function cpItems(cat = cp.cat) {
  return cat === "cards" ? ["c0", "c1", "c2", "c3", "c4"] : ["legend", "shiny"];
}

function cpCurrentId() {
  const items = cpItems();
  return items[((cp.idx[cp.cat] % items.length) + items.length) % items.length];
}

function cpInfo(id) {
  if (id === "legend" || id === "shiny") {
    const legend = id === "legend";
    return {
      kind: "pack", id,
      name: legend ? "Légendaire" : "Shiny",
      full: legend ? "Booster Légendaire" : "Booster Shiny",
      color: CP_PACK_COLORS[id],
      price: legend ? LEGEND_PACK_PRICE : SHINY_PACK_PRICE,
      wait: rarePackWait(id),
      sub: legend ? `${LEGEND_PACK_SIZE} cartes · 1 Légendaire garantie` : `${SHINY_PACK_SIZE} cartes · toutes Shiny`
    };
  }
  const sc = ensureShopCards();
  const i = Number(id.slice(1));
  const key = sc.keys[i];
  const card = cardKeyToCard(key);
  return {
    kind: "card", id, i, key, card,
    name: card.dex.name,
    color: COLL_RARITY_COLORS[card.rarity] || "#9b7bff",
    price: SHOP_CARD_PRICES[card.rarity] || 100,
    bought: !!sc.bought[i],
    hidden: !sc.bought[i] && !(sc.seen && sc.seen[i]), // pas encore dévoilée : floue, nom caché
    owned: (state.collection[key] || 0) > 0,
    fav: i === 4
  };
}

function cpWaitText(wait) { return wait <= 1 ? "Demain" : `Dans ${wait} j`; }

// ---------- Dessin ----------
function renderShopPacks() {
  const root = cpEl("comptoir");
  if (!root) return;
  const sc = ensureShopCards();
  // Nouvelles cartes (minuit, connexion, remise à zéro) : on redessine tout l'éventail
  const sig = `${sc.day}:${sc.keys.join(",")}`;
  if (cp.sig !== sig) { cpFinishAnim(); cpHoldEnd(false); cp.sig = sig; cp.els.clear(); cp.slots = []; }
  if (!cp.slots.length) cpBuildTrack();
  cpRenderTabs();
  cpRenderItem();
  if (!cp.anim) cpBindAll();
  cpFit();
}

// La Boutique remplit l'écran, sans défiler : la barre d'achat se pose au-dessus du menu du bas
function cpFit() {
  const root = cpEl("comptoir");
  if (!root || !root.offsetParent) return;
  const main = root.closest("main");
  const below = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
  let top = 0;
  for (let el = root; el; el = el.offsetParent) top += el.offsetTop;
  root.style.setProperty("--cp-h", `${Math.max(300, innerHeight - top - below)}px`);
  cpSize();
  cpLayout(cp.offset);
}

function cpRenderTabs() {
  document.querySelectorAll("#comptoir .cp-tab").forEach(tab => {
    const on = tab.dataset.cat === cp.cat;
    tab.classList.toggle("is-on", on);
    tab.setAttribute("aria-selected", on ? "true" : "false");
    tab.tabIndex = on ? 0 : -1;
  });
  // Point or sur « Boosters rares » quand l'un d'eux peut être acheté
  const dot = document.querySelector("#comptoir .cp-tab-dot");
  if (dot) dot.hidden = cp.cat === "rare" || (rarePackWait("legend") > 0 && rarePackWait("shiny") > 0);
  cpUpdateWhen();
}

// Petite ligne sous les onglets
function cpUpdateWhen() {
  const el = cpEl("cpWhen");
  if (!el) return;
  el.innerHTML = cp.cat === "cards"
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Nouvelles cartes dans ${cpUntilMidnight()}`
    : `Un de chaque, tous les ${RARE_PACK_DAYS} jours`;
}

// Textes, couleur, cases et bouton de l'objet choisi
function cpRenderItem() {
  const id = cpCurrentId();
  const info = cpInfo(id);
  const root = cpEl("comptoir");
  root.dataset.cat = cp.cat;
  root.style.setProperty("--cp-col", info.color);
  cpEl("cpGlow")?.style.setProperty("--cp-col", info.color);

  const top = cpEl("cpTop");
  if (info.kind === "card") {
    const rar = `<span class="cp-rar" style="color:${info.color}">${escapeHTML(info.card.rarity)}</span>`;
    const extra = info.fav
      ? `<span class="cp-fav" title="Coup de cœur">${CP_STAR}${info.card.rarity.length <= 10 ? "Coup de cœur" : ""}</span>`
      : info.bought ? "" : info.hidden ? `<span class="cp-sep"></span><span class="cp-have">Surprise</span>` : info.owned ? `<span class="cp-sep"></span><span class="cp-have">Tu l'as déjà</span>`
      : `<span class="cp-sep"></span><span class="cp-miss">Il te manque</span>`;
    top.innerHTML = rar + extra;
  } else {
    top.innerHTML = `<span class="cp-rar" style="color:${info.color}">Booster · ${info.id === "legend" ? LEGEND_PACK_SIZE : SHINY_PACK_SIZE} cartes</span>`;
  }
  cpEl("cpName").textContent = info.hidden ? "Carte mystère" : info.name;

  const items = cpItems();
  const n = items.indexOf(id);
  cpEl("cpStage").setAttribute("aria-label", `${info.kind === "card" ? (info.hidden ? "Carte mystère" : info.name) : info.full}, ${n + 1} sur ${items.length}. Glisse ou utilise les flèches du clavier pour changer.`);
  cpRenderPills(items, id);
  cpRenderBuy(info);
}

const CP_STAR = `<svg class="cp-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg>`;
const CP_CHECK = `<svg class="cp-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>`;

// Les cases de prix : une par objet, on touche pour choisir
function cpRenderPills(items, id) {
  const box = cpEl("cpPills");
  const hadFocus = box.contains(document.activeElement);
  box.dataset.n = items.length;
  box.innerHTML = items.map(it => {
    const inf = cpInfo(it);
    const on = it === id;
    let label, aria;
    if (inf.kind === "card") {
      label = inf.bought ? CP_CHECK : `${inf.fav ? CP_STAR : ""}${formatNumber(inf.price)}`;
      aria = `${inf.hidden ? "Carte mystère" : inf.name}, ${inf.card.rarity}, ${inf.bought ? "achetée" : formatNumber(inf.price) + " pièces"}`;
    } else {
      const lab = inf.wait > 0 ? cpWaitText(inf.wait) : `<i class="coin" aria-hidden="true"></i>${formatNumber(inf.price)}`;
      label = `${inf.name}<span class="cp-pill-sub">${lab}</span>`;
      aria = `${inf.full}, ${inf.wait > 0 ? "revient " + cpWaitText(inf.wait).toLowerCase() : formatNumber(inf.price) + " pièces"}`;
    }
    return `<button type="button" class="cp-pill${on ? " is-on" : ""}${inf.bought || inf.wait > 0 ? " is-done" : ""}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-id="${it}" style="--rc:${inf.color}" aria-label="${escapeHTML(aria)}"><i class="cp-pill-bar" aria-hidden="true"></i><span class="cp-pill-txt">${label}</span></button>`;
  }).join("");
  if (hadFocus) box.querySelector(".cp-pill.is-on")?.focus({ preventScroll: true });
}

function cpRenderBuy(info) {
  const btn = cpEl("cpBuy");
  const main = cpEl("cpBuyLabel");
  const sub = cpEl("cpBuySub");
  const price = info.price;
  btn.className = "cp-btn";
  btn.disabled = false;
  btn.dataset.key = info.key || ""; // la carte affichée : l'achat vérifie que c'est toujours elle
  btn.removeAttribute("aria-label");
  sub.textContent = "";
  const what = info.kind === "card" ? info.name : `le ${info.full}`;

  if (info.kind === "card" && info.hidden) {
    // D'abord on dévoile la carte (gratuit), ensuite on peut l'acheter
    btn.classList.add("is-reveal");
    main.textContent = "Dévoiler";
    btn.setAttribute("aria-label", "Dévoiler la carte mystère");
    return;
  }
  if (info.kind === "card" && info.bought) {
    btn.disabled = true;
    btn.classList.add("is-owned");
    main.innerHTML = `${CP_CHECK}Rangée`;
    return;
  }
  if (info.kind === "pack" && info.wait > 0) {
    btn.disabled = true;
    btn.classList.add("is-off");
    sub.textContent = "Revient";
    main.textContent = cpWaitText(info.wait).toLowerCase();
    return;
  }
  if (state.coins < price) {
    btn.disabled = true;
    btn.classList.add("is-off");
    sub.textContent = "Il manque";
    main.innerHTML = `<i class="coin" aria-hidden="true"></i>${formatNumber(price - state.coins)}`;
    btn.setAttribute("aria-label", `Il te manque ${formatNumber(price - state.coins)} pièces`);
    return;
  }
  main.innerHTML = `<i class="coin" aria-hidden="true"></i>${formatNumber(price)}`;
  if (info.kind === "pack" || price >= SHOP_HOLD_FROM) {
    btn.classList.add("is-hold");
    sub.textContent = "Appui long";
    btn.setAttribute("aria-label", `Acheter ${what} pour ${formatNumber(price)} pièces (garder appuyé)`);
  } else {
    btn.setAttribute("aria-label", `Acheter ${what} pour ${formatNumber(price)} pièces`);
  }
}

// ---------- L'éventail ----------
// 5 emplacements posés en arc ; celui du milieu est le choisi. Pendant qu'on glisse, tout suit
// le doigt (angle, taille, luminosité calculés selon la distance au centre).
function cpWrap(items) { return items.length >= 3; }

function cpItemAt(k) {
  const items = cpItems();
  const i = items.indexOf(cpCurrentId()) + k;
  if (cpWrap(items)) return items[((i % items.length) + items.length) % items.length];
  return i >= 0 && i < items.length ? items[i] : null;
}

// Carte ou booster d'un objet (dessiné une seule fois)
function cpArt(id) {
  const ck = id === "legend" || id === "shiny" ? id : cpInfo(id).key; // une carte : rangée sous son numéro
  if (cp.els.has(ck)) return cp.els.get(ck);
  let el;
  if (id === "legend" || id === "shiny") {
    el = document.createElement("img");
    el.className = "cp-pack";
    el.src = getPackImage(id);
    el.alt = "";
    el.decoding = "async";
    el.draggable = false;
  } else {
    const info = cpInfo(id);
    el = buildCardElement(info.card, { noClick: true, eager: true, thumbW: 440 });
    el.setAttribute("aria-hidden", "true");
  }
  cp.els.set(ck, el);
  return el;
}

function cpBindSlot(slot, id) {
  slot.dataset.id = id || "";
  slot.hidden = !id;
  if (!id) return;
  const inner = slot.firstElementChild;
  const art = cpArt(id);
  // Une seule carte (ou un seul booster) par emplacement, devant la coche et l'étoile
  for (const c of [...inner.children]) {
    if (c !== art && !c.classList.contains("cp-mark") && !c.classList.contains("cp-favdot") && !c.classList.contains("cp-veil")) c.remove();
  }
  if (inner.firstElementChild !== art) inner.prepend(art);
  const info = cpInfo(id);
  slot.classList.toggle("is-bought", info.kind === "card" && info.bought);
  slot.classList.toggle("is-wait", info.kind === "pack" && info.wait > 0);
  slot.classList.toggle("is-fav", info.kind === "card" && info.fav);
  slot.classList.toggle("is-hidden", info.kind === "card" && info.hidden);
  if (info.kind === "card" && info.hidden) cpVeil(slot, info.card);
}

// Le Pokémon réduit à 16 pixels : agrandi, il ne reste que ses couleurs
const cpBlurs = new Map();
function cpBlur(card) {
  const src = getSpriteThumbUrl(card.dex.id, card.shiny);
  if (!cpBlurs.has(src)) cpBlurs.set(src, new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 16;
      const x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      x.drawImage(img, 0, 0, 16, 16);
      res(c.toDataURL());
    };
    img.onerror = () => { cpBlurs.delete(src); res(""); };
    img.src = src;
  }));
  return cpBlurs.get(src);
}

// Le voile d'une carte mystère : les couleurs du Pokémon, floues
function cpVeil(slot, card) {
  const veil = slot.querySelector(".cp-veil"), col = t => `color-mix(in srgb, ${TYPE_GLOW_COLORS[t] || "#9fb3d1"} 46%, #14162a)`;
  cpBlur(card).then(url => { if (url) veil.style.setProperty("--veil", `url("${url}")`); });
  veil.style.setProperty("--v1", col(card.dex.type1));
  veil.style.setProperty("--v2", col(card.dex.type2 || card.dex.type1));
}

function cpBuildTrack() {
  const track = cpEl("cpTrack");
  track.innerHTML = "";
  cp.slots = [];
  for (let k = -2; k <= 2; k++) {
    const slot = document.createElement("div");
    slot.className = "cp-slot";
    slot.innerHTML = `<div class="cp-slot-in"><i class="cp-mark" aria-hidden="true">${CP_CHECK}</i><i class="cp-favdot" aria-hidden="true">${CP_STAR}</i><i class="cp-veil" aria-hidden="true"><b>?</b></i></div>`;
    track.appendChild(slot);
    cp.slots.push(slot);
  }
}

function cpBindAll() {
  cp.slots.forEach((slot, j) => cpBindSlot(slot, cpItemAt(j - 2)));
  cp.offset = 0;
  cpSize();
  cpLayout(0);
}

// Taille des cartes selon la place disponible
function cpGeom() {
  const stage = cpEl("cpStage");
  const w = stage.clientWidth || 375;
  const h = stage.clientHeight || 380;
  const pack = cp.cat === "rare";
  const ratio = pack ? 1.5 : 1.4;
  const big = w > 700 ? 1.2 : 1;
  const cw = Math.round(Math.max(110, Math.min((pack ? 180 : 210) * big, w * (pack ? 0.42 : 0.46), (h - 30) / ratio)));
  const deg = pack ? 24 : 12;
  const R = Math.max(cw * 2.4, 380);
  return { cw, ch: Math.round(cw * ratio), deg, R, gap: R * Math.sin(deg * Math.PI / 180) };
}

function cpSize() {
  const g = cpGeom();
  const stage = cpEl("cpStage");
  stage.style.setProperty("--cw", `${g.cw}px`);
  stage.style.setProperty("--ch", `${g.ch}px`);
}

function cpGap() { return cpGeom().gap; }

function cpLayout(offset) {
  const g = cp.geomLock || cpGeom();
  cp.slots.forEach((slot, j) => {
    const t = ((j - 2) * g.gap + offset) / g.gap;
    const a = Math.min(Math.abs(t), 1);
    const far = Math.min(Math.max(Math.abs(t) - 1, 0), 1.5);
    const ang = t * g.deg;
    const rad = ang * Math.PI / 180;
    const x = g.R * Math.sin(rad);
    const y = g.R * (1 - Math.cos(rad));
    const scale = 1 - 0.16 * a - 0.06 * far;
    slot.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${ang.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    // L'assombrissement (un filtre, coûteux à redessiner) ne change que quand une carte change de place :
    // une transition CSS l'adoucit, au lieu de le recalculer à chaque image du glissement
    const r = Math.abs(Math.round(t));
    const dim = (0.42 * Math.min(r, 1) + 0.12 * Math.min(Math.max(r - 1, 0), 1.5)).toFixed(2);
    if (slot.dataset.dim !== dim) { slot.dataset.dim = dim; slot.style.setProperty("--dim", dim); }
    slot.style.opacity = far > 1 ? Math.max(0, (1.5 - far) * 2).toFixed(2) : "1";
    slot.style.zIndex = String(10 - Math.round(Math.abs(t) * 3));
    slot.classList.toggle("is-center", Math.abs(t) < 0.5);
    slot.classList.toggle("is-left", t < -0.5);
  });
}

// Fait glisser l'éventail d'un cran (dir = 1 : objet suivant)
function cpSlide(dir, v = 0) {
  const items = cpItems();
  const i = items.indexOf(cpCurrentId());
  if (!dir || !cpItemAt(dir)) { cpSnapBack(); return; }
  const lock = cp.geomLock;
  cpFinishAnim();
  cp.geomLock = lock; // la géométrie du glissement reste valable pendant l'animation
  cp.idx[cp.cat] = ((i + dir) % items.length + items.length) % items.length;
  cpRenderItem();
  if (prefersReducedMotion()) { cp.geomLock = null; cpShift(dir); return; }
  const from = cp.offset;
  const to = -dir * cpGap();
  const t0 = performance.now();
  const ease = p => 1 - Math.pow(1 - p, 3);
  // Le mouvement continue à la vitesse du doigt (lancé vite = arrivée rapide), puis ralentit en douceur
  const speed = Math.abs(v) * (Math.sign(v) === Math.sign(to - from) ? 1 : 0);
  const dur = Math.max(170, Math.min(380, speed ? 3 * Math.abs(to - from) / speed : 380));
  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    cp.offset = from + (to - from) * ease(p);
    cpLayout(cp.offset);
    if (p < 1) { cp.anim.raf = requestAnimationFrame(step); return; }
    cp.anim = null;
    cp.geomLock = null;
    cpShift(dir);
  };
  cp.anim = { dir, raf: requestAnimationFrame(step) };
}

function cpFinishAnim() {
  cp.geomLock = null;
  if (!cp.anim) return;
  cancelAnimationFrame(cp.anim.raf);
  const dir = cp.anim.dir;
  cp.anim = null;
  if (dir) cpShift(dir); else { cp.offset = 0; cpLayout(0); }
}

// L'objet suivant devient celui du milieu : on fait tourner les 5 emplacements
function cpShift(dir) {
  if (dir > 0) {
    const s0 = cp.slots.shift();
    cp.slots.push(s0);
    cpBindSlot(s0, cpItemAt(2));
  } else {
    const s4 = cp.slots.pop();
    cp.slots.unshift(s4);
    cpBindSlot(s4, cpItemAt(-2));
  }
  cp.offset = 0;
  cpLayout(0);
}

function cpSnapBack() {
  const lock = cp.geomLock;
  cpFinishAnim();
  cp.geomLock = lock;
  const from = cp.offset;
  if (!from) { cp.geomLock = null; return; }
  const t0 = performance.now();
  const step = now => {
    const p = Math.min(1, (now - t0) / 260);
    cp.offset = from * Math.pow(1 - p, 3);
    cpLayout(cp.offset);
    if (p < 1) { cp.anim.raf = requestAnimationFrame(step); return; }
    cp.anim = null;
    cp.geomLock = null;
  };
  cp.anim = { dir: 0, raf: requestAnimationFrame(step) };
}

// ---------- Navigation ----------
function cpSetCat(cat) {
  if (!CP_CATS.includes(cat) || cat === cp.cat) return;
  cpFinishAnim();
  cpHoldEnd(false);
  cp.cat = cat;
  cpRenderTabs();
  cpRenderItem();
  cpBindAll();
  cpPop();
}

function cpPop() {
  if (prefersReducedMotion()) return;
  const track = cpEl("cpTrack");
  track.classList.remove("cp-pop");
  void track.offsetWidth;
  track.classList.add("cp-pop");
}

function cpStep(dir) {
  if (!cpItemAt(dir)) {
    const track = cpEl("cpTrack");
    track.classList.remove("cp-bump");
    void track.offsetWidth;
    track.classList.add("cp-bump");
    return;
  }
  cpSlide(dir);
}

function cpGoTo(id) {
  const items = cpItems();
  const i = items.indexOf(id);
  const cur = items.indexOf(cpCurrentId());
  if (i < 0 || i === cur) return;
  let d = i - cur;
  if (cpWrap(items)) { if (d > items.length / 2) d -= items.length; if (d < -items.length / 2) d += items.length; }
  if (Math.abs(d) === 1) { cpSlide(d); return; }
  cpFinishAnim();
  cp.idx[cp.cat] = i;
  cpRenderItem();
  cpBindAll();
  cpPop();
}

// ---------- Achat ----------
// key : la carte vue quand l'achat a commencé (les cartes changent à minuit)
function cpPurchase(id, key) {
  const info = cpInfo(id);
  if (info.kind === "card") {
    if (key && info.key !== key) { showToast("Les cartes du jour viennent de changer !"); return renderShopPacks(); }
    if (info.bought) { showToast("Tu as déjà acheté cette carte."); return renderShopPacks(); }
    if (!spendCoins(info.price)) { showToast("Pas assez de pièces."); return renderShopPacks(); }
    state.shopCards.bought[info.i] = true;
    addCardToCollection(info.card.dex.id, info.card.shiny);
  } else {
    if (info.wait > 0) { showToast("Ce booster revient bientôt !"); return renderShopPacks(); }
    if (!spendCoins(info.price)) { showToast("Pas assez de pièces."); return renderShopPacks(); }
    state[rarePackField(id)] = getTodayKey();
    addPacks(id, 1);
  }
  rvVibrate([18, 40, 30]);
  saveState();
  renderAll();
  cpShowDone(id);
}

function cpShowDone(id) {
  const info = cpInfo(id);
  cp.done = { id };
  const art = cpEl("cpDoneArt");
  art.innerHTML = "";
  art.dataset.kind = info.kind;
  if (info.kind === "card") {
    art.appendChild(buildCardElement(info.card, { noClick: true, eager: true, thumbW: 440 }));
    cpEl("cpDoneText").textContent = `${info.name} rejoint ton classeur`;
    cpEl("cpOpenNow").textContent = "Continuer mes achats";
    cpEl("cpContinue").textContent = "Voir mon classeur";
  } else {
    art.innerHTML = `<img src="${getPackImage(id)}" alt="" />`;
    cpEl("cpDoneText").textContent = `${info.full} rangé dans Mes boosters`;
    cpEl("cpOpenNow").textContent = "Ouvrir maintenant";
    cpEl("cpContinue").textContent = "Continuer mes achats";
  }
  cpEl("comptoir").classList.add("is-done");
  cpEl("cpDone").hidden = false;
  window.scrollTo({ top: 0 });
  // Un 2e appui trop rapide (ou Entrée gardée) ne doit rien déclencher par erreur
  cp.doneAt = performance.now();
  cpEl("cpOpenNow").focus({ preventScroll: true });
}

function cpHideDone() {
  cp.done = null;
  cpEl("comptoir").classList.remove("is-done");
  cpEl("cpDone").hidden = true;
  renderShopPacks();
}

// Bouton principal de l'écran « C'est à toi ! »
function cpDoneMain(e) {
  if (performance.now() - (cp.doneAt || 0) < 450 || (e && e.repeat)) return;
  const done = cp.done;
  cpHideDone();
  if (!done || !(done.id === "legend" || done.id === "shiny")) return;
  selectedPackId = done.id;
  switchTab("boosters");
  if (packsAvailable(done.id) > 0) setTimeout(() => openPacks(done.id, 1), 80);
}

function cpDoneSecond() {
  const done = cp.done;
  cpHideDone();
  if (done && !(done.id === "legend" || done.id === "shiny")) switchTab("binder");
}

// « Appui long » : la barre se remplit, l'achat part quand elle est pleine
function cpHoldStart(e) {
  const btn = cpEl("cpBuy");
  if (btn.disabled || !btn.classList.contains("is-hold") || cp.hold) return;
  if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault();
  try { btn.setPointerCapture(e.pointerId); } catch (_) {}
  const id = cpCurrentId();
  const key = btn.dataset.key;
  const t0 = performance.now();
  btn.classList.add("is-holding");
  rvVibrate(10);
  const tick = now => {
    if (!cp.hold) return;
    const p = Math.min(1, (now - t0) / CP_HOLD_MS);
    btn.style.setProperty("--p", p);
    if (p >= 1) {
      cpHoldEnd(true);
      cpPurchase(id, key);
      return;
    }
    cp.hold.raf = requestAnimationFrame(tick);
  };
  cp.hold = { raf: requestAnimationFrame(tick) };
}

function cpHoldEnd(done) {
  const btn = cpEl("cpBuy");
  if (!cp.hold) return;
  cancelAnimationFrame(cp.hold.raf);
  cp.hold = null;
  btn.classList.remove("is-holding");
  btn.style.setProperty("--p", done ? 1 : 0);
  if (done) setTimeout(() => btn.style.setProperty("--p", 0), 400);
}

// Dévoile une carte du jour : le flou s'en va, son nom apparaît
function cpReveal(id) {
  const info = cpInfo(id);
  if (info.kind !== "card" || !info.hidden) return;
  const sc = state.shopCards;
  if (!Array.isArray(sc.seen)) sc.seen = [false, false, false, false, false];
  sc.seen[info.i] = true;
  saveState();
  rvVibrate(12);
  const slot = cp.slots.find(sl => sl.dataset.id === id);
  if (slot) {
    slot.classList.remove("is-hidden");
    if (!prefersReducedMotion()) {
      slot.classList.remove("is-revealing");
      void slot.offsetWidth;
      slot.classList.add("is-revealing");
    }
  }
  cpRenderItem();
}

async function cpBuyClick(e) {
  const btn = cpEl("cpBuy");
  if (btn.disabled) return;
  const id = cpCurrentId();
  const info = cpInfo(id);
  if (btn.classList.contains("is-reveal")) { cpReveal(id); return; }
  if (btn.classList.contains("is-hold")) {
    // Au doigt ou à la souris, c'est l'appui long qui achète. Au clavier : une question.
    if (e.detail !== 0) {
      if (!cp.hold) showToast("Garde le doigt appuyé sur le bouton pour acheter");
      return;
    }
    const what = info.kind === "card" ? info.name : `le ${info.full}`;
    const ok = await askConfirm(`Acheter ${what} pour ${formatNumber(info.price)} pièces ?`, { confirmLabel: "Acheter" });
    if (ok) cpPurchase(id, btn.dataset.key);
    return;
  }
  cpPurchase(id, btn.dataset.key);
}

// ---------- Chances d'un booster rare (toucher le booster du milieu) ----------
function cpOpenOdds(id) {
  const info = cpInfo(id);
  const row = (name, value, color) =>
    `<div class="cp-odd"><i style="background:${color}"></i><span>${escapeHTML(name)}</span><b>${value}</b></div>`;
  let intro, rows, extra;
  if (id === "legend") {
    intro = `${LEGEND_PACK_SIZE} cartes, toujours dans cet ordre :`;
    rows = row(`Cartes 1 à ${LEGEND_PACK_SIZE - 1} : Ultra Rare`, "garanti", COLL_RARITY_COLORS["Ultra Rare"])
      + row(`Carte ${LEGEND_PACK_SIZE} : Légendaire`, "85 %", COLL_RARITY_COLORS["Légendaire"])
      + row("ou Mythique", "15 %", COLL_RARITY_COLORS["Mythique"]);
    extra = `En plus : <b>${formatRate(SHINY_CHANCE * 3)}</b> qu'une carte sorte Shiny, <b>${formatRate(MEGA_CHANCE_LEGEND)}</b> qu'une Méga se cache dans le booster.`;
  } else {
    intro = "Chances pour chaque carte :";
    const t = SHINY_TIER_ODDS;
    rows = row("Shiny R", formatRate(1 - t.stellaire - t.ur - t.sr), COLL_RARITY_COLORS["Shiny R"])
      + row("Shiny SR", formatRate(t.sr), COLL_RARITY_COLORS["Shiny SR"])
      + row("Shiny UR", formatRate(t.ur), COLL_RARITY_COLORS["Shiny UR"])
      + row("Shiny Stellaire", formatRate(t.stellaire), COLL_RARITY_COLORS["Shiny Stellaire"]);
    extra = `La ${SHINY_PACK_SIZE}e carte est toujours <b>Shiny SR ou mieux</b>.`;
  }
  const box = document.createElement("div");
  box.className = "cp-odds-sheet";
  box.innerHTML = `<p class="cp-odds-intro">${intro}</p><div class="cp-odd-list">${rows}</div><p class="cp-odds-extra">${extra}</p>`;
  openSheet({ title: `Chances · ${info.full}`, content: box });
}

// ---------- Glisser ----------
function cpInitGestures() {
  const stage = cpEl("cpStage");
  let g = null;
  let raf = 0;
  const paint = () => { raf = 0; cpLayout(cp.offset); };

  stage.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (cp.anim) cpFinishAnim();
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, drag: false, pts: [[e.clientX, performance.now()]] };
  });

  stage.addEventListener("pointermove", e => {
    if (!g || e.pointerId !== g.id) return;
    if (e.pointerType === "mouse" && !(e.buttons & 1)) { g = null; return; }
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.drag) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
      g.drag = true;
      g.x0 = e.clientX;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      stage.classList.add("is-dragging");
      cp.geomLock = cpGeom();
      return;
    }
    let off = dx;
    // Au bout de la liste : ça résiste de plus en plus, comme un élastique
    if ((off > 0 && !cpItemAt(-1)) || (off < 0 && !cpItemAt(1))) off = Math.sign(off) * 60 * (1 - Math.exp(-Math.abs(off) / 120));
    cp.offset = off;
    if (!raf) raf = requestAnimationFrame(paint);
    g.pts.push([e.clientX, performance.now()]);
    if (g.pts.length > 12) g.pts.shift();
  });

  const end = e => {
    if (!g || (e.pointerId !== undefined && e.pointerId !== g.id)) return;
    const was = g;
    g = null;
    stage.classList.remove("is-dragging");
    if (!was.drag) {
      if (e.type !== "pointerup") return;
      // Toucher une carte voisine : on va vers elle. Toucher un booster rare : ses chances.
      const center = stage.querySelector(".cp-slot.is-center");
      const r = center ? center.getBoundingClientRect() : null;
      if (r && e.clientX < r.left && cpItemAt(-1)) cpSlide(-1);
      else if (r && e.clientX > r.right && cpItemAt(1)) cpSlide(1);
      else if (r && e.clientY >= r.top && e.clientY <= r.bottom) {
        if (cp.cat === "rare") cpOpenOdds(cpCurrentId());
        else cpReveal(cpCurrentId());
      }
      return;
    }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    // Vitesse du doigt sur les ~80 dernières ms
    const pts = was.pts;
    const [x1, t1] = pts[pts.length - 1];
    let k = pts.length - 1;
    while (k > 0 && t1 - pts[k - 1][1] < 80) k--;
    const [xa, ta] = pts[k];
    const v = t1 > ta ? (x1 - xa) / (t1 - ta) : 0;
    const gap = (cp.geomLock || cpGeom()).gap;
    let dir = 0;
    if (cp.offset < -gap * 0.2 || v < -0.25) dir = 1;
    if (cp.offset > gap * 0.2 || v > 0.25) dir = -1;
    if (dir && cpItemAt(dir)) cpSlide(dir, v); else cpSnapBack();
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);
  stage.addEventListener("keydown", e => {
    if (e.key === "ArrowRight") { e.preventDefault(); cpStep(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); cpStep(-1); }
  });
}

// ---------- Branchements ----------
(function initComptoir() {
  if (!cpEl("comptoir")) return;
  document.querySelectorAll("#comptoir .cp-tab").forEach(tab => {
    tab.addEventListener("click", () => cpSetCat(tab.dataset.cat));
    tab.addEventListener("keydown", e => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const cat = CP_CATS[(CP_CATS.indexOf(cp.cat) + 1) % CP_CATS.length];
      cpSetCat(cat);
      document.querySelector(`#comptoir .cp-tab[data-cat="${cat}"]`).focus();
    });
  });
  const pills = cpEl("cpPills");
  pills.addEventListener("click", e => {
    const b = e.target.closest(".cp-pill");
    if (b) cpGoTo(b.dataset.id);
  });
  pills.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    cpStep(e.key === "ArrowRight" ? 1 : -1);
  });
  const buy = cpEl("cpBuy");
  buy.addEventListener("pointerdown", cpHoldStart);
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => buy.addEventListener(ev, () => cpHoldEnd(false)));
  buy.addEventListener("contextmenu", e => { if (buy.classList.contains("is-hold")) e.preventDefault(); });
  buy.addEventListener("click", cpBuyClick);
  cpEl("cpOpenNow").addEventListener("click", cpDoneMain);
  cpEl("cpOpenNow").addEventListener("keydown", e => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); });
  cpEl("cpContinue").addEventListener("click", cpDoneSecond);
  cpInitGestures();
  // Les petites animations ne se rejouent pas quand l'éventail tourne
  cpEl("cpTrack").addEventListener("animationend", e => {
    if (e.target === cpEl("cpTrack")) e.target.classList.remove("cp-bump");
    else cpEl("cpTrack").classList.remove("cp-pop");
    e.target.closest(".cp-slot")?.classList.remove("is-revealing");
  });
  // Un appui long ne s'achève jamais page cachée
  document.addEventListener("visibilitychange", () => { if (document.hidden) cpHoldEnd(false); });
  window.addEventListener("resize", () => { if (isTabActive("shop")) cpFit(); });
})();

// Au lancement du jeu, en douce : les 5 cartes du jour sont déjà sur le téléphone
// quand on ouvre la Boutique (au lieu d'apparaître une seconde après)
const cpWarmKeep = [];
window.addEventListener("load", () => setTimeout(() => {
  try {
    for (const id of cpItems("cards")) {
      const c = cpInfo(id).card;
      if (!c || !c.dex || typeof getSpriteThumbUrl !== "function") continue;
      const img = new Image();
      img.decoding = "async";
      img.src = getSpriteThumbUrl(c.dex.id, c.shiny, 440);
      cpWarmKeep.push(img);
    }
  } catch (e) { /* la boutique n'est pas encore prête : elle chargera ses images à l'ouverture */ }
}, 1500));
