// ============================================================
// Stellaire Reborn — maquette Carbone
// Mini-appli de démonstration : rien n'est sauvegardé, aucun compte.
// Les cartes viennent des données du jeu actuel (js/pokedex.js,
// js/stats.js, js/mega-cards.js) : mêmes noms, raretés, stats, images.
// ============================================================
(() => {
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const esc = escapeHTML;
const TCOL = MEGA_TYPE_COLORS;
const pad3 = n => String(n).padStart(3, "0");
const xlc = t => t.length >= 10 ? "xlong" : t.length >= 8 ? "long" : "";
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z"/></svg>';

// Rareté -> classe CSS, couleur, ordre de valeur
const RK = { "Commune": "c", "Peu commune": "pc", "Rare": "r", "Ultra Rare": "ur", "Légendaire": "l", "Mythique": "m",
  "Shiny R": "s", "Shiny SR": "s", "Shiny UR": "s", "Shiny Stellaire": "s", "Méga": "mg" };
const RCOL = { c: "#8d95a8", pc: "#2fbf86", r: "#4795ff", ur: "#a970ff", l: "#f1b939", m: "#ff9ad5", s: "#8fe9ff", mg: "#ff6a1f" };
const RANK = ["Commune", "Peu commune", "Rare", "Shiny R", "Ultra Rare", "Shiny SR", "Légendaire", "Shiny UR", "Mythique", "Shiny Stellaire", "Méga"];
const rank = c => RANK.indexOf(c.rarity);

// ---------- Cartes ----------
const mkCard = (id, shiny) => {
  const dex = DEX[id - 1];
  return { key: `${id}_${shiny ? "S" : "N"}`, dex, shiny: !!shiny, rarity: shiny ? getShinyRarity(dex) : dex.normalRarity };
};
const mkMega = m => ({ key: m.code, mega: m, rarity: "Méga" });
const byKey = key => {
  if (key[0] === "M") return mkMega(megaByCode(key));
  const m = /^(\d+)_([NS])$/.exec(key);
  return mkCard(Number(m[1]), m[2] === "S");
};
const statsOf = (c, lv) => c.mega ? getMegaStats(c.mega, lv || 1) : getCardStats(c, lv || 1);
const nameOf = c => c.mega ? megaFullName(c.mega) : c.dex.name;
const nameClass = n => n.length <= 7 ? "" : n.length <= 10 ? "n-b" : n.length <= 13 ? "n-c" : "n-d";

const typesHTML = list => `<div class="cd-types">${list.filter(Boolean).map(t => `<span style="--c:${TCOL[t] || "#c9c2a6"}">${esc(t)}</span>`).join("")}</div>`;
const statsHTML = s => `<dl class="cd-st"><div><dt>PV</dt><dd>${s.pv}</dd></div><div><dt>ATQ</dt><dd>${s.atq}</dd></div><div><dt>DÉF</dt><dd>${s.def}</dd></div><div><dt>VIT</dt><dd>${s.vit}</dd></div></dl>`;

function cardHTML(c, o = {}) {
  const lazy = o.eager ? "" : ' loading="lazy"';
  const s = statsOf(c, o.lv);
  const name = nameOf(c);
  if (c.mega) {
    const m = c.mega;
    return `<article class="cd r-mg" data-key="${m.code}"><div class="cd-in"><div class="cd-face fa">
      <img class="cd-full" src="../img/mega/${m.code}.webp" alt=""${lazy} decoding="async">
      <span class="cd-tag">Méga</span>
      <div class="cd-meta"><div class="cd-row"><span class="cd-rar">Méga-évolution</span><span class="cd-no">${m.code}</span></div>
      <h3 class="cd-name ${nameClass(name)}">${esc(name)}</h3>${typesHTML(m.types)}${statsHTML(s)}</div>
      <i class="cd-foil"></i></div></div></article>`;
  }
  const d = c.dex;
  const t2 = d.type2 ? `;--t2:${TCOL[d.type2]}` : "";
  return `<article class="cd r-${RK[c.rarity]}" style="--t:${TCOL[d.type1]}${t2}" data-key="${c.key}"><div class="cd-in"><div class="cd-face">
    <div class="cd-art"><span class="cd-num">${pad3(d.id)}</span>
      <img class="cd-img" src="${getSpriteUrl(d.id, c.shiny)}" data-id="${d.id}" alt=""${lazy} decoding="async"></div>
    <div class="cd-meta"><div class="cd-row"><span class="cd-rar">${esc(c.rarity)}</span><span class="cd-no">N° ${pad3(d.id)}</span></div>
    <h3 class="cd-name ${nameClass(name)}">${esc(name)}</h3>${typesHTML([d.type1, d.type2])}${statsHTML(s)}</div>
    <i class="cd-foil"></i></div></div></article>`;
}
const backHTML = () => `<div class="cb"><div class="cb-in"><div class="cb-face">${STAR}<b>Stellaire</b></div></div></div>`;

// Image introuvable : on essaie l'adresse de secours du jeu, une seule fois
document.addEventListener("error", e => {
  const img = e.target;
  if (img.tagName !== "IMG" || !img.dataset.id || img.dataset.retry) return;
  img.dataset.retry = "1";
  img.src = getFallbackSprite(img.dataset.id);
}, true);

// ---------- Collection de démonstration (tirée au hasard, toujours la même) ----------
let seed = 20261212;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const own = Object.create(null);
const lvl = Object.create(null);
const HAVE = { "Commune": .95, "Peu commune": .88, "Rare": .72, "Ultra Rare": .42, "Légendaire": .2, "Mythique": .1 };
for (const d of DEX) {
  const f = d.gen === 1 ? 1 : d.gen <= 3 ? .78 : .5;
  if (rnd() < HAVE[d.normalRarity] * f) {
    own[d.id + "_N"] = 1 + Math.floor(rnd() * rnd() * 6);
    if (own[d.id + "_N"] >= 3 && rnd() < .5) lvl[d.id + "_N"] = 2 + Math.floor(rnd() * 2);
  }
  if (rnd() < .03) own[d.id + "_S"] = 1;
}
["M09", "M12", "M14", "M25", "M41", "M44"].forEach(k => { own[k] = 1; });
["6_N", "150_N", "130_S", "M02"].forEach(k => { delete own[k]; delete lvl[k]; });
own["94_N"] = 4; lvl["94_N"] = 2;
let coins = 1240, freePacks = 2;

// ---------- Boosters ----------
const PACKS = [
  { id: "standard", name: "Standard", sub: "6 cartes, toutes régions confondues", col: "#ff6a1f", pool: () => true },
  { id: "feu", name: "Feu", sub: "6 cartes de type Feu", col: TCOL["Feu"], price: 250, pool: d => d.type1 === "Feu" || d.type2 === "Feu" },
  { id: "eau", name: "Eau", sub: "6 cartes de type Eau", col: TCOL["Eau"], price: 250, pool: d => d.type1 === "Eau" || d.type2 === "Eau" },
  { id: "kanto", name: "Kanto", sub: "6 cartes de la région de Kanto", col: "#2fbf86", price: 250, pool: d => d.gen === 1 },
  { id: "legend", name: "Légendaire", sub: "3 cartes, dont 1 Légendaire garantie", col: "#f1b939", price: 4000, size: 3, pool: () => true }
];
let pack = PACKS[0];
// Les deux premiers boosters Standard sont mis en scène pour montrer les belles révélations ;
// les suivants suivent les vraies chances du jeu.
const SCRIPT = [["43_N", "58_N", "5_N", "38_N", "6_N", "150_N"], ["10_N", "60_N", "30_N", "78_N", "130_S", "M02"]];

const pickDex = (pool, rar) => {
  const l = DEX.filter(d => d.normalRarity === rar && pool(d));
  return l.length ? l[Math.floor(Math.random() * l.length)] : null;
};
function drawPack(p) {
  let cards;
  if (p.id === "standard" && SCRIPT.length) {
    cards = SCRIPT.shift().map(byKey);
  } else if (p.id === "legend") {
    cards = ["Ultra Rare", "Ultra Rare", Math.random() < .25 ? "Mythique" : "Légendaire"].map(r => mkCard(pickDex(p.pool, r).id, false));
  } else {
    cards = [];
    for (let i = 0; i < (p.size || BOOSTER_SIZE); i++) {
      const d = pickDex(p.pool, rollNormalRarity()) || pickDex(p.pool, "Commune") || pickDex(() => true, "Commune");
      cards.push(mkCard(d.id, Math.random() < SHINY_CHANCE));
    }
    if (Math.random() < MEGA_CHANCE) {
      cards.sort((a, b) => rank(a) - rank(b));
      cards[0] = mkMega(MEGA_CARDS[Math.floor(Math.random() * MEGA_CARDS.length)]);
    }
  }
  cards.sort((a, b) => rank(a) - rank(b));
  for (const c of cards) {
    c.isNew = !own[c.key];
    own[c.key] = (own[c.key] || 0) + 1;
    c.count = own[c.key];
  }
  return cards;
}

const packHTML = (p, cls = "") => `<div class="pack ${cls}" style="--pc:${p.col}">
  <div class="pack-top"></div>
  <div class="pack-body"><span class="pack-brand">Stellaire</span>
    <svg class="pack-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z"/></svg>
    <span class="pack-name">${esc(p.name)}<small>${p.size || BOOSTER_SIZE} CARTES</small></span></div>
  <i class="tear-line"></i></div>`;

// ============================================================
// Écrans
// ============================================================
const view = $("#view"), ov = $("#ov"), sh = $("#sh");
const fmt = n => n.toLocaleString("fr-FR").replace(/ /g, " ");
function wallet() { $("#wCoins").textContent = fmt(coins); $("#wPacks").textContent = freePacks; }

const NAV = [
  ["ouvrir", "Ouvrir", '<path d="M6 3h12v18H6zM6 7.5h12M12 11l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z"/>'],
  ["classeur", "Classeur", '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>'],
  ["jouer", "Jouer", '<path d="M13 2 5 14h6l-1 8 9-12h-6z"/>'],
  ["dresseurs", "Dresseurs", '<path d="M3 21v-8h6v8M9 21V6h6v15M15 21v-5h6v5"/>']
];
function nav(cur) {
  $("#nav").innerHTML = NAV.map(([id, label, ico]) =>
    `<a href="#${id}" class="${id === cur ? "on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true">${ico}</svg>${label}</a>`).join("");
}

// ---------- Ouvrir ----------
function vOpen() {
  const p = pack, std = p.id === "standard";
  const i = PACKS.indexOf(p), prev = PACKS[(i + PACKS.length - 1) % PACKS.length], next = PACKS[(i + 1) % PACKS.length];
  const facts = std
    ? `<div><b>${freePacks}</b><span>boosters gratuits</span></div><div><b>01:26</b><span>avant les 2 prochains</span></div>`
    : `<div><b>${fmt(p.price)}</b><span>pièces le booster</span></div><div><b>${p.id === "legend" ? "1" : "3"}</b><span>${p.id === "legend" ? "achat par semaine" : "achats par jour"}</span></div>`;
  view.innerHTML = `<section class="v">
    <div class="demo"><span>Maquette : rien n'est enregistré.</span><a href="#cartes">Voir toutes les cartes</a></div>
    <div class="tabs" id="pkTabs">${PACKS.map(x => `<button class="${x === p ? "on" : ""}" data-p="${x.id}">${esc(x.name)}</button>`).join("")}</div>
    <p class="kick" style="margin-top:22px">Booster</p>
    <h1 class="xl ${xlc(p.name)}">${esc(p.name)}</h1>
    <p class="sub" style="margin-top:10px">${esc(p.sub)}</p>
    <div class="stage" style="--pc:${p.col}">
      ${packHTML(prev, "side l")}${packHTML(next, "side r")}
      <button id="pkGo" aria-label="Ouvrir le booster ${esc(p.name)}">${packHTML(p)}</button>
    </div>
    <div class="facts">${facts}</div>
    <button class="btn" id="go">${std ? "Ouvrir" : `Acheter et ouvrir`}</button>
    ${std ? `<div class="multi"><button class="btn ghost" data-x="5">× 5</button><button class="btn ghost" data-x="10">× 10</button></div>` : ""}
    <h2 class="h2">Tes chances par carte</h2>
    <div class="odds">${DROP_RATES.slice().reverse().map(([r, ch]) =>
      `<div><i style="--c:${RCOL[RK[r]]}"></i>${r}<b>${String(Math.round(ch * 10000) / 100).replace(".", ",")} %</b></div>`).join("")}
      <div><i style="--c:${RCOL.s}"></i>Shiny<b>${SHINY_CHANCE * 100} %</b></div>
      <div><i style="--c:${RCOL.mg}"></i>Méga (par booster)<b>${MEGA_CHANCE * 100} %</b></div></div>
  </section>`;
  $("#pkTabs").onclick = e => { const b = e.target.closest("[data-p]"); if (b) { pack = PACKS.find(x => x.id === b.dataset.p); vOpen(); } };
  const start = () => {
    if (std) { if (freePacks > 0) freePacks--; } else coins = Math.max(0, coins - p.price);
    wallet(); openPack(p);
  };
  $("#go").onclick = start; $("#pkGo").onclick = start;
  view.querySelectorAll("[data-x]").forEach(b => { b.onclick = start; });
}

// ---------- Ouverture ----------
function openPack(p) {
  const cards = drawPack(p);
  document.body.style.overflow = "hidden";
  ov.classList.add("on");
  ov.innerHTML = `<div class="ov-in tear" style="--pc:${p.col}"><button class="ov-x">Passer</button>${packHTML(p)}
    <p class="tear-hint"><b>Déchire le booster</b>glisse le doigt, ou touche-le</p></div>`;
  const root = ov.firstElementChild, pk = $(".pack", root);
  let x0 = null, done = false;
  const tear = () => {
    if (done) return; done = true;
    root.classList.add("go");
    setTimeout(() => reveal(p, cards), 760);
  };
  $(".ov-x", root).onclick = () => { done = true; recap(p, cards); };
  pk.onpointerdown = e => { x0 = e.clientX; pk.setPointerCapture(e.pointerId); };
  pk.onpointermove = e => {
    if (x0 === null || done) return;
    const pr = Math.min(1, Math.abs(e.clientX - x0) / (pk.offsetWidth * .8));
    pk.style.setProperty("--p", pr.toFixed(3));
    if (pr >= 1) tear();
  };
  pk.onpointerup = pk.onpointercancel = () => {
    if (done) return;
    const pr = Number(pk.style.getPropertyValue("--p")) || 0;
    if (pr < .12 || pr > .55) tear(); else pk.style.setProperty("--p", 0);
    x0 = null;
  };
}

const WORD = { "Ultra Rare": "Ultra rare", "Légendaire": "Légendaire", "Mythique": "Mythique", "Méga": "Méga" };
function reveal(p, cards) {
  const n = cards.length;
  ov.innerHTML = `<div class="ov-in rv"><button class="ov-x">Passer</button>
    <div class="rv-word"></div>
    <div class="rv-zone"><div class="rv-glow"></div><div class="rv-rays"></div>
      ${cards.map((c, i) => `<div class="rv-card" style="--i:${i};z-index:${n - i}"><div class="bk">${backHTML()}</div><div class="ft">${cardHTML(c, { eager: true })}</div></div>`).join("")}
    </div>
    <div class="rv-info"></div>
    <div class="rv-pips">${cards.map(() => "<i></i>").join("")}</div>
    <p class="rv-hint">Touche la carte pour la retourner</p></div>`;
  const root = ov.firstElementChild;
  const els = [...root.querySelectorAll(".rv-card")], pips = [...root.querySelectorAll(".rv-pips i")];
  const word = $(".rv-word", root), glow = $(".rv-glow", root), rays = $(".rv-rays", root), info = $(".rv-info", root), hint = $(".rv-hint", root);
  let idx = 0, front = false, busy = false;
  $(".ov-x", root).onclick = () => recap(p, cards);

  const show = c => {
    const w = c.shiny ? "Shiny" : WORD[c.rarity];
    if (w) {
      word.textContent = w;
      word.style.fontSize = Math.min(104, root.clientWidth * .94 / w.length) + "px";
      word.classList.add("on");
    }
    info.innerHTML = `<b>${esc(c.rarity)}</b><span class="${c.isNew ? "new" : ""}">${c.isNew ? "Nouvelle carte" : `Déjà dans ton classeur, tu en as ${c.count}`}</span>`;
    info.classList.add("on");
    pips[idx].style.background = RCOL[RK[c.rarity]];
    hint.textContent = idx === n - 1 ? "Touche pour voir le bilan" : "Touche pour passer à la suivante";
  };
  const step = () => {
    if (busy) return;
    const el = els[idx], c = cards[idx];
    if (!front) {
      busy = true;
      const strong = rank(c) >= 2, top = rank(c) >= 4 || c.shiny;
      ov.style.setProperty("--r", RCOL[RK[c.rarity]]);
      if (strong) { el.classList.add("charge"); glow.classList.add("on"); }
      setTimeout(() => {
        el.classList.remove("charge"); el.classList.add("flip");
        if (top) { glow.classList.add("big"); rays.classList.remove("on"); void rays.offsetWidth; rays.classList.add("on"); }
        setTimeout(() => { show(c); front = true; busy = false; }, 330);
      }, strong ? 420 : 0);
    } else {
      el.classList.add("out");
      word.classList.remove("on"); info.classList.remove("on"); glow.classList.remove("on", "big"); rays.classList.remove("on");
      idx++; front = false;
      if (idx >= n) { busy = true; setTimeout(() => recap(p, cards), 320); return; }
      els.forEach((e, j) => { if (j >= idx) e.style.setProperty("--i", j - idx); });
      hint.textContent = "Touche la carte pour la retourner";
    }
  };
  $(".rv-zone", root).onclick = step;
}

function recap(p, cards) {
  const best = cards[cards.length - 1], news = cards.filter(c => c.isNew).length;
  const g1 = DEX.filter(d => d.gen === 1 && own[d.id + "_N"]).length;
  ov.style.setProperty("--r", RCOL[RK[best.rarity]]);
  ov.innerHTML = `<div class="ov-in rc">
    <p class="kick">Booster ${esc(p.name)}</p>
    <h2 class="xl">Bilan</h2>
    <div class="rc-best">${cardHTML(best, { eager: true })}
      <p><span class="kick" style="color:var(--r)">Plus belle carte</span><b>${esc(nameOf(best))}</b>
      ${news ? `${news} nouvelle${news > 1 ? "s" : ""} carte${news > 1 ? "s" : ""} sur ${cards.length}.` : `Que des doublons : ils servent à améliorer tes cartes.`}<br>Kanto : ${g1} / 151.</p></div>
    <div class="rc-grid">${cards.map((c, i) => `<div class="rc-it" style="--d:${i}">${cardHTML(c, { eager: true })}<p class="${c.isNew ? "new" : ""}">${c.isNew ? "Nouvelle" : "× " + c.count}</p></div>`).join("")}</div>
    <div class="rc-foot"><button class="btn" id="again">Ouvrir encore</button><button class="btn ghost" id="close">Voir mon classeur</button></div>
  </div>`;
  $("#again").onclick = () => openPack(p);
  $("#close").onclick = () => { closeOv(); location.hash = "classeur"; route(); };
  ov.firstElementChild.addEventListener("click", e => {
    const el = e.target.closest(".cd"); if (el) openSheet(el.dataset.key);
  });
}
function closeOv() { ov.classList.remove("on"); ov.innerHTML = ""; document.body.style.overflow = ""; }

// ---------- Classeur ----------
const B = { album: "dex", gen: 1, filter: "all" };
function vBinder() {
  let all;
  if (B.album === "mega") all = MEGA_CARDS.map(mkMega);
  else all = DEX.filter(d => d.gen === B.gen).map(d => mkCard(d.id, B.album === "shiny"));
  const have = all.filter(c => own[c.key]).length, pct = Math.round(have / all.length * 100);
  const list = B.filter === "mine" ? all.filter(c => own[c.key]) : B.filter === "miss" ? all.filter(c => !own[c.key]) : all;
  const region = REGION_NAMES[B.gen - 1];
  const title = B.album === "mega" ? "Méga" : region;
  const nextStep = [25, 50, 75, 100].find(s => pct < s);
  view.innerHTML = `<section class="v">
    <div class="tabs" id="alb">${[["dex", "Pokédex"], ["shiny", "Shiny"], ["mega", "Méga"]].map(([id, l]) => `<button class="${B.album === id ? "on" : ""}" data-a="${id}">${l}</button>`).join("")}</div>
    ${B.album === "mega" ? "" : `<div class="chips" id="reg">${REGION_NAMES.map((r, i) => `<button class="${B.gen === i + 1 ? "on" : ""}" data-g="${i + 1}">${r}</button>`).join("")}</div>`}
    <div class="count"><b class="num">${have}<i>/ ${all.length}</i></b><span><em>${esc(title)}</em>${pct} % ${B.album === "shiny" ? "des Shiny" : "de l'album"}</span></div>
    <div class="bar"><i style="width:${pct}%"></i><u style="left:25%"></u><u style="left:50%"></u><u style="left:75%"></u></div>
    <div class="bar-l"><span>${nextStep ? `Prochaine récompense à <b>${nextStep} %</b>` : "<b>Album terminé</b>"}</span><span>25 · 50 · 75 · 100</span></div>
    <div class="tabs" id="flt" style="margin-top:18px">${[["all", "Toutes"], ["mine", "Mes cartes"], ["miss", "Manquantes"]].map(([id, l]) => `<button class="${B.filter === id ? "on" : ""}" data-f="${id}">${l}</button>`).join("")}</div>
    ${list.length ? `<div class="grid" id="grid">${list.map(c => own[c.key] ? cardHTML(c, { lv: lvl[c.key] }) : slotHTML(c)).join("")}</div>` : `<p class="empty">Aucune carte ici pour l'instant.</p>`}
  </section>`;
  $("#alb").onclick = e => { const b = e.target.closest("[data-a]"); if (b) { B.album = b.dataset.a; B.filter = "all"; vBinder(); } };
  if ($("#reg")) $("#reg").onclick = e => { const b = e.target.closest("[data-g]"); if (b) { B.gen = Number(b.dataset.g); vBinder(); } };
  $("#flt").onclick = e => { const b = e.target.closest("[data-f]"); if (b) { B.filter = b.dataset.f; vBinder(); } };
  if ($("#grid")) $("#grid").onclick = e => { const el = e.target.closest("[data-key]"); if (el) openSheet(el.dataset.key); };
  const on = $("#reg .on"); if (on) on.scrollIntoView({ block: "nearest", inline: "center" });
}
const REGION_NAMES = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unys", "Kalos", "Alola", "Galar", "Paldea"];
const slotHTML = c => c.mega
  ? `<div class="slot" data-key="${c.key}"><b style="bottom:auto">${c.key}</b></div>`
  : `<div class="slot" data-key="${c.key}"><img src="${getSpriteUrl(c.dex.id, false)}" data-id="${c.dex.id}" alt="" loading="lazy" decoding="async"><b>${pad3(c.dex.id)}</b></div>`;

// ---------- Fiche d'une carte ----------
function openSheet(key) {
  const c = byKey(key), n = own[key] || 0, lv = lvl[key] || 1;
  const s = statsOf(c, lv), k = RK[c.rarity], name = nameOf(c);
  const lore = c.mega ? c.mega.lore : c.dex.lore;
  let up = "";
  if (!c.mega && n) {
    if (lv >= MAX_CARD_LEVEL) up = `<button class="btn" disabled>Niveau maximum</button>`;
    else {
      const need = UPGRADE_COPIES[lv], cost = (RARITY_UPGRADE_COINS[c.rarity] || 20) * lv, ok = n - 1 >= need && coins >= cost;
      up = `<button class="btn" id="up" ${ok ? "" : "disabled"}>Améliorer <small>${need} doublon${need > 1 ? "s" : ""} et ${cost} pièces</small></button>`;
    }
  }
  const seg = c.mega ? "" : `<div class="seg" id="seg"><button class="${c.shiny ? "" : "on"}" data-s="N">Normale</button><button class="${c.shiny ? "on" : ""}" data-s="S">Shiny</button></div>`;
  sh.style.setProperty("--r", RCOL[k]);
  sh.innerHTML = `<div class="sh-in">
    <div class="sh-top"><span>${c.mega ? c.mega.code : "N° " + pad3(c.dex.id) + " · " + REGION_NAMES[c.dex.gen - 1]}</span><button class="sh-x">Fermer</button></div>
    <div class="sh-stage"><div class="tilt" id="tilt">${cardHTML(c, { eager: true, lv })}</div></div>
    ${seg}
    <div class="sh-h"><div><p>${esc(c.rarity)}</p><h2>${esc(name)}</h2></div><div class="sh-lv"><b>${lv}</b>niveau sur ${MAX_CARD_LEVEL}</div></div>
    <div class="sh-st">${[["PV", s.pv], ["ATQ", s.atq], ["DÉF", s.def], ["VIT", s.vit]].map(([l, v]) => `<div>${l}<u><i style="width:${Math.min(100, Math.round(v / 3))}%"></i></u><b>${v}</b></div>`).join("")}</div>
    <p class="sh-lore">${esc(lore)}</p>
    <div class="sh-facts"><div><b>${n ? "× " + n : "Aucune"}</b><span>${n ? "dans ton classeur" : "pas encore obtenue"}</span></div>
      <div><b>${Math.max(0, n - 1)}</b><span>doublon${n - 1 > 1 ? "s" : ""}</span></div>
      <div><b>${c.mega ? "—" : getCardPower(c, lv)}</b><span>puissance</span></div></div>
    ${up}
  </div>`;
  sh.classList.add("on"); sh.scrollTop = 0;
  document.body.style.overflow = "hidden";
  $(".sh-x", sh).onclick = closeSheet;
  if ($("#seg")) $("#seg").onclick = e => { const b = e.target.closest("[data-s]"); if (b) openSheet(`${c.dex.id}_${b.dataset.s}`); };
  if ($("#up")) $("#up").onclick = () => {
    own[key] -= UPGRADE_COPIES[lv]; coins -= (RARITY_UPGRADE_COINS[c.rarity] || 20) * lv; lvl[key] = lv + 1;
    wallet(); openSheet(key);
  };
  const t = $("#tilt");
  t.onpointermove = e => {
    const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    t.style.setProperty("--rx", ((.5 - y) * 16).toFixed(1) + "deg");
    t.style.setProperty("--ry2", ((x - .5) * 20).toFixed(1) + "deg");
    t.style.setProperty("--mx", (100 - x * 100).toFixed(0) + "%");
    t.style.setProperty("--my", (100 - y * 100).toFixed(0) + "%");
  };
  t.onpointerleave = t.onpointercancel = () => { ["--rx", "--ry2"].forEach(v => t.style.removeProperty(v)); };
}
function closeSheet() {
  sh.classList.remove("on"); sh.innerHTML = "";
  if (!ov.classList.contains("on")) { document.body.style.overflow = ""; if (cur === "classeur") { const y = scrollY; vBinder(); scrollTo(0, y); } }
}
sh.addEventListener("click", e => { if (e.target === sh) closeSheet(); });

// ---------- Les cartes (toutes les raretés) ----------
function vCards() {
  const chance = r => { const d = DROP_RATES.find(x => x[0] === r); return d ? String(Math.round(d[1] * 10000) / 100).replace(".", ",") + " % des cartes" : ""; };
  const SHOW = [["7_N"], ["2_N"], ["38_N"], ["94_N"], ["150_N"], ["151_N"],
    ["52_S", "1 carte sur 100 est Shiny"], ["25_S", "Shiny d'une carte rare"], ["149_S", "Shiny d'une légende"], ["151_S", "le Shiny le plus rare"],
    ["M02", "2 % des boosters"], ["M41", "illustration plein cadre"]];
  view.innerHTML = `<section class="v">
    <p class="kick">Maquette Carbone</p>
    <h1 class="xl">Les cartes</h1>
    <p class="lead">Le cadre prend la couleur de la rareté, le fond celle du type. Plus la carte est rare, plus le fond est vif. À partir de Rare, un reflet glisse sur la carte.</p>
    <div class="sh-stage" style="--r:${RCOL.ur}"><div class="tilt" id="tilt">${cardHTML(byKey("6_N"), { eager: true })}</div></div>
    <p class="sub" style="text-align:center">Passe le doigt sur la carte pour l'incliner.</p>
    <h2 class="h2">Toutes les raretés</h2>
    <div class="gal" id="gal">${SHOW.map(([k, txt]) => { const c = byKey(k); return `<figure style="--r:${RCOL[RK[c.rarity]]}" data-key="${k}">${cardHTML(c)}<figcaption><b>${esc(c.rarity)}</b>${txt || chance(c.rarity)}</figcaption></figure>`; }).join("")}</div>
    <h2 class="h2">La même carte, en trois tailles</h2>
    <div class="sizes">${cardHTML(byKey("9_N"))}${cardHTML(byKey("9_N"))}${cardHTML(byKey("9_N"))}</div>
    <p class="sub" style="margin-top:10px">Fiche, liste, classeur : en petit, il ne reste que l'image, le nom et la couleur de rareté.</p>
    <h2 class="h2">Le dos</h2>
    <div class="backs">${backHTML()}<p>Toutes les cartes ont le même dos. C'est lui qu'on retourne à l'ouverture d'un booster.</p></div>
  </section>`;
  $("#gal").onclick = e => { const el = e.target.closest("[data-key]"); if (el) openSheet(el.dataset.key); };
  const t = $("#tilt");
  t.onpointermove = e => {
    const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    t.style.setProperty("--rx", ((.5 - y) * 16).toFixed(1) + "deg"); t.style.setProperty("--ry2", ((x - .5) * 20).toFixed(1) + "deg");
    t.style.setProperty("--mx", (100 - x * 100).toFixed(0) + "%"); t.style.setProperty("--my", (100 - y * 100).toFixed(0) + "%");
  };
  t.onpointerleave = () => { ["--rx", "--ry2"].forEach(v => t.style.removeProperty(v)); };
}

// ---------- Jouer ----------
function vPlay() {
  view.innerHTML = `<section class="v">
    <p class="kick">Aujourd'hui</p>
    <h1 class="xl">Jouer</h1>
    <h2 class="h2">Missions du jour</h2>
    <div class="rows">
      <div class="rw"><b>Obtenir une carte Rare</b><p>Terminée, récompense à prendre</p><div class="bar"><i style="width:100%"></i></div><button class="go">+ 50 pièces</button></div>
      <div class="rw"><b>Ouvrir 3 boosters</b><p>2 sur 3</p><div class="bar"><i style="width:66%"></i></div><span class="go off">+ 1 booster</span></div>
      <div class="rw"><b>Jouer à un mini-jeu</b><p>0 sur 1</p><div class="bar"><i style="width:0"></i></div><span class="go off">+ 25</span></div>
    </div>
    <h2 class="h2">Mini-jeux</h2>
    <div class="tiles">
      <div class="tile"><i>01</i><b>Étoile filante</b><span class="gold">Médaille d'or</span></div>
      <div class="tile"><i>02</i><b>Pluie de météores</b><span>Médaille d'argent</span></div>
      <div class="tile"><i>03</i><b>Constellation</b><span>Pas encore jouée</span></div>
      <div class="tile"><i>04</i><b>Silhouette mystère</b><span>Médaille de bronze</span></div>
    </div>
    <h2 class="h2">Arène</h2>
    <div class="rows"><div class="rw"><b>Combats de dresseurs</b><p>En pause : elle reviendra une fois le reste refait.</p></div></div>
  </section>`;
}

// ---------- Dresseurs ----------
function vPeople() {
  const total = Object.keys(own).length;
  const pd = (cls, r, name, n) => `<div class="pd ${cls}"><div class="av">${name[0]}</div><b>${name}</b><span>${fmt(n)} cartes</span><div class="st">${r}</div></div>`;
  const rows = [["4", "Orage", 742], ["5", "Mimosa", 698], ["6", "Kaito", 655], ["7", "Luneth", 611]];
  view.innerHTML = `<section class="v">
    <p class="kick">Cette semaine</p>
    <h1 class="xl xlong">Classement</h1>
    <div class="podium">${pd("p2", 2, "Solène", 861)}${pd("p1", 1, "Nyx", 903)}${pd("p3", 3, "Pixou", 790)}</div>
    <div style="margin-top:20px">${rows.map(([r, nm, n]) => `<div class="lb"><i>${r}</i><b>${nm}</b><span>${n}</span></div>`).join("")}
      <div class="lb me"><i>12</i><b>Toi</b><span>${total}</span></div></div>
    <p class="sub" style="margin-top:14px">Pseudos inventés pour la maquette.</p>
  </section>`;
}

// ---------- Navigation ----------
let cur = "";
const VIEWS = { ouvrir: vOpen, classeur: vBinder, jouer: vPlay, dresseurs: vPeople, cartes: vCards };
function route() {
  const id = location.hash.slice(1);
  cur = VIEWS[id] ? id : "ouvrir";
  nav(cur === "cartes" ? "" : cur);
  VIEWS[cur]();
  scrollTo(0, 0);
}
addEventListener("hashchange", () => { if (sh.classList.contains("on")) { sh.classList.remove("on"); sh.innerHTML = ""; document.body.style.overflow = ""; } route(); });
wallet(); route();
})();
