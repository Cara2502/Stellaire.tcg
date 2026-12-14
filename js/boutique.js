// ============================================================
// Stellaire TCG — Boutique « Comptoir »
// Un booster à la fois : on change de rayon avec les onglets, de booster en glissant
// ou avec les pastilles de couleur. Un seul bouton pour acheter.
// Les règles (prix, 3 achats par jour, Légendaire et Shiny 1 par semaine) sont dans packs.js.
// ============================================================

// Couleur de chaque booster : elle teinte tout l'écran
const CP_TYPE_COLORS = {
  "Normal": "#c9c2a6", "Feu": "#ff7a3d", "Eau": "#4ea8ff", "Plante": "#52d67a",
  "Électrik": "#ffd93d", "Glace": "#8ce8ff", "Combat": "#e0573b", "Poison": "#b866e8",
  "Sol": "#e0b25c", "Vol": "#9db4ff", "Psy": "#ff6fb0", "Insecte": "#a8d13c",
  "Roche": "#c4a76a", "Spectre": "#8a72d8", "Dragon": "#7a6bff", "Ténèbres": "#8a7363",
  "Acier": "#a9c0d6", "Fée": "#ff9ee0"
};
// Une couleur par région, prise dans le dessin de son booster
const CP_REGION_COLORS = ["#5fcf86", "#f0a03c", "#ff8a7a", "#6fb6ff", "#9a8cff", "#ff8fc8", "#ffb070", "#4fd1c5", "#ffc46b"];
const CP_COLORS = { standard: "#9b7bff", legend: "#ff5a3c", shiny: "#b48cff" };

const CP_CATS = ["week", "standard", "type", "region"];
const CP_HOLD_MS = 900; // Légendaire et Shiny : on garde le doigt appuyé ce temps-là

const cp = {
  cat: null,                                   // rayon affiché
  idx: { week: 0, standard: 0, type: 0, region: 0 },
  qty: 1,
  done: null,                                  // { id, qty } quand l'écran « C'est à toi ! » est affiché
  shownId: null,                               // booster à l'écran (pour animer seulement s'il change)
  hold: null,                                  // appui en cours sur le bouton « Maintiens pour acheter »
  slots: [],                                   // les 5 boosters du carrousel (2 à gauche, le choisi, 2 à droite)
  offset: 0,                                   // décalage du carrousel pendant qu'on glisse (px)
  anim: null                                   // glissement automatique en cours
};

function cpEl(id) { return document.getElementById(id); }

function cpItems(cat) {
  if (cat === "week") return ["legend", "shiny"];
  if (cat === "standard") return ["standard"];
  if (cat === "type") return TYPES_FR.map(t => `type:${t}`);
  return REGIONS.map(r => `region:${r.gen}`);
}

function cpCurrentId() {
  const items = cpItems(cp.cat);
  return items[((cp.idx[cp.cat] % items.length) + items.length) % items.length];
}

function cpIsWeekly(id) { return id === "legend" || id === "shiny"; }

function cpWeeklyBought(id) {
  const week = getWeekKey();
  return id === "legend" ? state.legendPackWeek === week : id === "shiny" ? state.shinyPackWeek === week : false;
}

function cpPrice(id) {
  return id === "standard" ? STANDARD_BOOSTER_PRICE : id === "shiny" ? SHINY_PACK_PRICE : id === "legend" ? LEGEND_PACK_PRICE : SPECIAL_PACK_PRICE;
}

// Pokémon de ce booster déjà dans le classeur (cartes normales)
function cpOwnedIn(pool) {
  let n = 0;
  for (const d of pool) if (state.collection[`${d.id}_N`] > 0) n += 1;
  return n;
}

function cpInfo(id) {
  if (id === "standard") {
    const owned = cpOwnedIn(DEX);
    return { name: "Booster Standard", short: "Standard", word: "STELLAIRE", color: CP_COLORS.standard,
      sub: `${BOOSTER_SIZE} cartes · ${formatNumber(owned)} / ${formatNumber(DEX.length)} dans ton classeur` };
  }
  if (id === "legend") return { name: "Booster Légendaire", short: "Légendaire", word: "LÉGENDE", color: CP_COLORS.legend, sub: `${LEGEND_PACK_SIZE} cartes · 1 Légendaire garantie` };
  if (id === "shiny") return { name: "Booster Shiny", short: "Shiny", word: "SHINY", color: CP_COLORS.shiny, sub: `${SHINY_PACK_SIZE} cartes · toutes Shiny` };
  const [kind, value] = id.split(":");
  const pool = getPackPool(id);
  const owned = cpOwnedIn(pool);
  const missing = pool.length - owned;
  const sub = `${BOOSTER_SIZE} cartes · ` + (missing <= 0 ? "tout est dans ton classeur"
    : missing <= 15 ? `plus que ${missing} à trouver` : `${owned} / ${pool.length} dans ton classeur`);
  if (kind === "type") {
    return { name: `Booster ${value}`, short: value, word: value.toUpperCase(), color: CP_TYPE_COLORS[value] || "#9b7bff", sub };
  }
  const region = REGIONS.find(r => String(r.gen) === value) || REGIONS[0];
  return { name: `Booster ${region.name}`, short: region.name, word: region.name.toUpperCase(), color: CP_REGION_COLORS[region.gen - 1], sub };
}

// ---------- Dessin ----------
function renderShopPacks() {
  const root = cpEl("comptoir");
  if (!root) return;
  if (!cp.cat) cp.cat = cpWeeklyBought("legend") && cpWeeklyBought("shiny") ? "standard" : "week";
  if (!cp.slots.length) { cpBuildTrack(); }
  cpRenderTabs();
  cpRenderItem();
  if (!cp.anim) cpBindAll();
  cpFit();
}

// Le Comptoir remplit l'écran, sans défiler : le bouton d'achat se pose au-dessus du menu du bas
function cpFit() {
  const root = cpEl("comptoir");
  if (!root || !root.offsetParent) return;
  const main = root.closest("main");
  const below = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
  let top = 0; // position dans la page, sans compter l'animation d'arrivée
  for (let el = root; el; el = el.offsetParent) top += el.offsetTop;
  root.style.setProperty("--cp-h", `${Math.max(500, innerHeight - top - below)}px`);
  cpLayout(cp.offset);
}

function cpRenderTabs() {
  document.querySelectorAll("#comptoir .cp-tab").forEach(tab => {
    const on = tab.dataset.cat === cp.cat;
    tab.classList.toggle("is-on", on);
    tab.setAttribute("aria-selected", on ? "true" : "false");
    tab.tabIndex = on ? 0 : -1;
  });
  // Point or sur « Semaine » tant qu'un booster de la semaine attend
  const dot = document.querySelector("#comptoir .cp-tab-dot");
  if (dot) dot.hidden = cpWeeklyBought("legend") && cpWeeklyBought("shiny");
}

// Textes, couleur et bouton du booster choisi
function cpRenderItem() {
  const id = cpCurrentId();
  const info = cpInfo(id);
  const items = cpItems(cp.cat);
  const root = cpEl("comptoir");
  root.dataset.cat = cp.cat;
  root.style.setProperty("--cp-col", info.color);
  cpEl("cpGlow")?.style.setProperty("--cp-col", info.color);
  if (cp.shownId !== id) {
    const word = cpEl("cpWord");
    word.textContent = info.word;
    word.classList.toggle("is-long", info.word.length > 6);
    if (cp.shownId && !prefersReducedMotion()) { word.classList.remove("cp-fade"); void word.offsetWidth; word.classList.add("cp-fade"); }
  }
  const name = cpEl("cpName");
  name.textContent = info.name;
  name.classList.toggle("is-long", info.name.length > 15);
  cpEl("cpSub").textContent = info.sub;
  const i = items.indexOf(id);
  cpEl("cpStage").setAttribute("aria-label", items.length > 1
    ? `${info.name}, ${i + 1} sur ${items.length}. Glisse ou utilise les flèches du clavier pour changer.` : info.name);
  cp.shownId = id;
  cpRenderDots(items, id);
  cpRenderBuy(id, info);
}

// ---------- Carrousel ----------
// 5 boosters posés côte à côte ; celui du milieu est le choisi. Pendant qu'on glisse, tout suit
// le doigt (taille, inclinaison, transparence calculées selon la distance au centre).
function cpWrap(items) { return items.length >= 3; }

function cpItemAt(k) {
  const items = cpItems(cp.cat);
  const i = items.indexOf(cpCurrentId()) + k;
  if (cpWrap(items)) return items[((i % items.length) + items.length) % items.length];
  return i >= 0 && i < items.length ? items[i] : null;
}

function cpBindSlot(slot, id) {
  slot.dataset.id = id || "";
  slot.hidden = !id;
  if (!id) return;
  const img = slot.querySelector("img");
  const src = getPackImage(id);
  if (img.getAttribute("src") !== src) {
    img.src = src;
    slot.querySelector(".cp-sheen").style.setProperty("--mask", `url("${new URL(src, location.href).href}")`);
  }
}

function cpBuildTrack() {
  const track = cpEl("cpTrack");
  track.innerHTML = "";
  cp.slots = [];
  for (let k = -2; k <= 2; k++) {
    const slot = document.createElement("div");
    slot.className = "cp-slot";
    slot.innerHTML = `<div class="cp-slot-in"><img alt="" decoding="async" draggable="false" /><i class="cp-sheen" aria-hidden="true"></i></div>`;
    track.appendChild(slot);
    cp.slots.push(slot);
  }
}

function cpBindAll() {
  cp.slots.forEach((slot, j) => cpBindSlot(slot, cpItemAt(j - 2)));
  cp.offset = 0;
  cpLayout(0);
}

function cpGap() {
  const w = cpEl("cpStage").clientWidth || 375;
  return Math.min(250, Math.max(170, w * 0.54));
}

function cpLayout(offset) {
  const gap = cpGap();
  cp.slots.forEach((slot, j) => {
    const x = (j - 2) * gap + offset;
    const t = x / gap;
    const a = Math.min(Math.abs(t), 1);
    const far = Math.min(Math.max(Math.abs(t) - 1, 0), 1);
    const scale = 1 - 0.5 * a;
    const rot = Math.sign(t) * 8 * a;
    slot.style.transform = `translate3d(${x.toFixed(1)}px, ${(a * 6).toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
    slot.style.opacity = (a < 1 ? 1 - 0.84 * a : 0.16 * (1 - far)).toFixed(3);
    slot.style.zIndex = String(10 - Math.round(Math.abs(t) * 3));
    slot.classList.toggle("is-center", Math.abs(t) < 0.5);
  });
}

// Fait glisser le carrousel d'un cran (dir = 1 : booster suivant), puis range les boosters
function cpSlide(dir) {
  const items = cpItems(cp.cat);
  const i = items.indexOf(cpCurrentId());
  if (!dir || !cpItemAt(dir)) { cpSnapBack(); return; }
  cpFinishAnim();
  cp.idx[cp.cat] = ((i + dir) % items.length + items.length) % items.length;
  cpRenderItem();
  if (prefersReducedMotion()) { cpShift(dir); cpLayout(0); return; }
  const from = cp.offset;
  const to = -dir * cpGap();
  const t0 = performance.now();
  const dur = 380;
  const ease = p => 1 - Math.pow(1 - p, 3);
  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    cp.offset = from + (to - from) * ease(p);
    cpLayout(cp.offset);
    if (p < 1) { cp.anim.raf = requestAnimationFrame(step); return; }
    cp.anim = null;
    cpShift(dir);
  };
  cp.anim = { dir, raf: requestAnimationFrame(step) };
}

// Fin immédiate d'un glissement en cours (on peut relancer sans attendre)
function cpFinishAnim() {
  if (!cp.anim) return;
  cancelAnimationFrame(cp.anim.raf);
  const dir = cp.anim.dir;
  cp.anim = null;
  if (dir) cpShift(dir); else { cp.offset = 0; cpLayout(0); }
}

// Le booster suivant devient celui du milieu : on fait tourner les 5 emplacements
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
  // garde l'ordre des éléments dans la page (lecteurs d'écran)
  cp.slots.forEach(sl => cpEl("cpTrack").appendChild(sl));
  cp.offset = 0;
  cpLayout(0);
  cpPreload();
}

function cpSnapBack() {
  cpFinishAnim();
  const from = cp.offset;
  if (!from) return;
  const t0 = performance.now();
  const step = now => {
    const p = Math.min(1, (now - t0) / 260);
    cp.offset = from * Math.pow(1 - p, 3);
    cpLayout(cp.offset);
    if (p < 1) { cp.anim.raf = requestAnimationFrame(step); return; }
    cp.anim = null;
  };
  cp.anim = { dir: 0, raf: requestAnimationFrame(step) };
}

// Pastilles de couleur, une par booster du rayon (pas pour le Standard, seul de son rayon)
function cpRenderDots(items, id) {
  const box = cpEl("cpDots");
  box.hidden = items.length <= 1;
  if (box.hidden) { box.innerHTML = ""; delete box.dataset.cat; return; }
  if (box.dataset.cat !== cp.cat) {
    box.dataset.cat = cp.cat;
    delete box.dataset.on;
    box.innerHTML = items.map(it => {
      const inf = cpInfo(it);
      return `<button type="button" class="cp-dot" role="radio" data-id="${it}" style="--dc:${inf.color}" aria-label="${escapeHTML(inf.short)}" title="${escapeHTML(inf.short)}"></button>`;
    }).join("");
  }
  let current = null;
  box.querySelectorAll(".cp-dot").forEach(b => {
    const on = b.dataset.id === id;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-checked", on ? "true" : "false");
    b.tabIndex = on ? 0 : -1;
    if (on) current = b;
  });
  // La pastille choisie revient au milieu de la rangée (seulement quand elle change)
  if (current && box.dataset.on !== id && box.scrollWidth > box.clientWidth) {
    const left = current.offsetLeft - (box.clientWidth - current.offsetWidth) / 2;
    box.scrollTo({ left, behavior: prefersReducedMotion() || !box.dataset.on ? "auto" : "smooth" });
  }
  box.dataset.on = id;
}

function cpRenderBuy(id, info) {
  const btn = cpEl("cpBuy");
  const label = cpEl("cpBuyLabel");
  const qtyBtn = cpEl("cpQty");
  const note = cpEl("cpNote");
  const price = cpPrice(id);
  const weekly = cpIsWeekly(id);
  btn.classList.toggle("is-hold", weekly);
  cpEl("comptoir").classList.toggle("is-sold", weekly && cpWeeklyBought(id));
  btn.classList.remove("is-off");
  btn.disabled = false;
  qtyBtn.hidden = weekly;

  const off = (text, why) => {
    btn.disabled = true;
    btn.classList.add("is-off");
    label.textContent = text;
    note.textContent = why;
  };

  if (weekly) {
    if (cpWeeklyBought(id)) return off(`Revient dans ${getWeekEndText()}`, "Déjà acheté cette semaine");
    if (state.coins < price) return off("Pas assez de pièces", `Il te manque ${formatNumber(price - state.coins)} pièces`);
    label.textContent = `Maintiens pour acheter · ${formatNumber(price)}`;
    btn.setAttribute("aria-label", `Acheter le ${info.name} pour ${formatNumber(price)} pièces (garder appuyé)`);
    note.textContent = `Se termine dans ${getWeekEndText()} · 1 seul par semaine`;
    return;
  }

  btn.removeAttribute("aria-label");
  const left = shopBuysLeft();
  const affordable = Math.floor(state.coins / price);
  const max = Math.min(3, left, affordable);
  if (left <= 0) {
    qtyBtn.disabled = true;
    qtyBtn.textContent = "×1";
    return off("Reviens demain", `${MAX_SHOP_BOOSTERS_PER_DAY} boosters achetés aujourd'hui, c'est le maximum`);
  }
  if (affordable <= 0) {
    qtyBtn.disabled = true;
    qtyBtn.textContent = "×1";
    return off("Pas assez de pièces", `Il te manque ${formatNumber(price - state.coins)} pièces`);
  }
  cp.qty = Math.max(1, Math.min(cp.qty, max));
  qtyBtn.disabled = max <= 1;
  qtyBtn.textContent = `×${cp.qty}`;
  qtyBtn.setAttribute("aria-label", `${cp.qty} booster${cp.qty > 1 ? "s" : ""}${max > 1 ? " : toucher pour changer" : ""}`);
  label.textContent = `Acheter · ${formatNumber(price * cp.qty)}`;
  const after = left - cp.qty;
  note.textContent = after <= 0 ? "Ton dernier achat de la journée"
    : `Encore ${after} achat${after > 1 ? "s" : ""} aujourd'hui après celui-ci`;
}

// Charge à l'avance les boosters juste derrière ceux du carrousel
function cpPreload() {
  [3, -3].forEach(k => {
    const id = cpItemAt(k);
    if (!id) return;
    const im = new Image();
    im.decoding = "async";
    im.src = getPackImage(id);
  });
}

// ---------- Navigation ----------
function cpSetCat(cat) {
  if (!CP_CATS.includes(cat) || cat === cp.cat) return;
  cpFinishAnim();
  cp.cat = cat;
  cp.qty = 1;
  cpRenderTabs();
  cpRenderItem();
  cpBindAll();
  cpPop();
}

// Le booster du milieu apparaît en douceur (changement de rayon, saut vers une pastille lointaine)
function cpPop() {
  if (prefersReducedMotion()) return;
  const track = cpEl("cpTrack");
  track.classList.remove("cp-pop");
  void track.offsetWidth;
  track.classList.add("cp-pop");
}

function cpStep(dir) {
  if (cpItems(cp.cat).length <= 1 || !cpItemAt(dir)) {
    const track = cpEl("cpTrack");
    track.classList.remove("cp-bump");
    void track.offsetWidth;
    track.classList.add("cp-bump");
    return;
  }
  cpSlide(dir);
}

function cpGoTo(id) {
  const items = cpItems(cp.cat);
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
function cpPurchase(id, qty) {
  const price = cpPrice(id);
  if (cpIsWeekly(id)) {
    if (cpWeeklyBought(id)) { showToast("Déjà acheté cette semaine !"); return renderShopPacks(); }
    if (!spendCoins(price)) { showToast("Pas assez de pièces."); return renderShopPacks(); }
    if (id === "legend") state.legendPackWeek = getWeekKey();
    else state.shinyPackWeek = getWeekKey();
    addPacks(id, 1);
    qty = 1;
  } else {
    if (shopBuysLeft() < qty) { showToast(`Limite du jour : ${MAX_SHOP_BOOSTERS_PER_DAY} boosters.`); return renderShopPacks(); }
    if (!spendCoins(price * qty)) { showToast("Pas assez de pièces."); return renderShopPacks(); }
    state.shopBuys = (Number(state.shopBuys) || 0) + qty;
    if (id === "standard") state.boosters += qty;
    else addPacks(id, qty);
  }
  rvVibrate([18, 40, 30]);
  saveState();
  renderAll();
  cpShowDone(id, qty);
}

function cpShowDone(id, qty) {
  const info = cpInfo(id);
  cp.done = { id, qty };
  const src = getPackImage(id);
  cpEl("cpDonePacks").innerHTML = Array.from({ length: qty }, (_, i) =>
    `<img src="${src}" alt="" style="--i:${i - (qty - 1) / 2}" />`).join("");
  cpEl("cpDonePacks").dataset.n = qty;
  cpEl("cpDoneText").textContent = qty === 1
    ? `${info.name} rangé dans Mes boosters`
    : `${qty} boosters ${info.short} rangés dans Mes boosters`;
  cpEl("cpOpenNow").textContent = qty === 1 ? "Ouvrir maintenant" : `Ouvrir les ${qty} maintenant`;
  const root = cpEl("comptoir");
  root.classList.add("is-done");
  cpEl("cpDone").hidden = false;
  window.scrollTo({ top: 0 });
  // Un 2e appui trop rapide (ou Entrée gardée) ne doit pas ouvrir les boosters par erreur
  cp.doneAt = performance.now();
  cpEl("cpOpenNow").focus({ preventScroll: true });
}

function cpHideDone() {
  cp.done = null;
  cpEl("comptoir").classList.remove("is-done");
  cpEl("cpDone").hidden = true;
  renderShopPacks();
}

function cpOpenNow(e) {
  if (performance.now() - (cp.doneAt || 0) < 450 || (e && e.repeat)) return;
  const done = cp.done;
  cpHideDone();
  if (!done) return;
  const id = done.id;
  selectedPackId = id;
  switchTab("boosters");
  const n = Math.min(done.qty, packsAvailable(id));
  if (n > 0) setTimeout(() => openPacks(id, n), 80);
}

// « Maintiens pour acheter » : la barre se remplit, l'achat part quand elle est pleine
function cpHoldStart(e) {
  const btn = cpEl("cpBuy");
  if (btn.disabled || !btn.classList.contains("is-hold") || cp.hold) return;
  if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault();
  try { btn.setPointerCapture(e.pointerId); } catch (_) {}
  const id = cpCurrentId();
  const t0 = performance.now();
  btn.classList.add("is-holding");
  rvVibrate(10);
  const tick = now => {
    if (!cp.hold) return;
    const p = Math.min(1, (now - t0) / CP_HOLD_MS);
    btn.style.setProperty("--p", p);
    if (p >= 1) {
      cpHoldEnd(true);
      cpPurchase(id, 1);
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

async function cpBuyClick(e) {
  const id = cpCurrentId();
  const btn = cpEl("cpBuy");
  if (btn.disabled) return;
  if (cpIsWeekly(id)) {
    // Au doigt ou à la souris, c'est l'appui long qui achète. Au clavier : une question.
    if (e.detail !== 0) {
      if (!cp.hold) showToast("Garde le doigt appuyé sur le bouton pour acheter");
      return;
    }
    const info = cpInfo(id);
    const ok = await askConfirm(`Acheter le ${info.name} pour ${formatNumber(cpPrice(id))} pièces ?`, { confirmLabel: "Acheter" });
    if (ok) cpPurchase(id, 1);
    return;
  }
  cpPurchase(id, cp.qty);
}

// ---------- Chances ----------
// Chances réelles d'une carte normale, comme le tirage (rollStandardCard / rollPoolCard) :
// le Shiny passe d'abord ; si une rareté manque dans un booster de type ou de région,
// sa part va à la rareté que le tirage prend à la place.
function cpPoolOdds(id) {
  const odds = {};
  const pool = id === "standard" ? null : getPackPool(id);
  for (const [rarity, chance] of DROP_RATES) {
    let target = rarity;
    if (pool) {
      const start = RARITY_ORDER.indexOf(rarity);
      const order = RARITY_ORDER.slice(start).concat(RARITY_ORDER.slice(0, start).reverse());
      target = order.find(r => poolOfRarity(pool, r, false).length) || rarity;
    }
    odds[target] = (odds[target] || 0) + chance * (1 - SHINY_CHANCE);
  }
  return odds;
}

function cpOpenOdds() {
  const id = cpCurrentId();
  const info = cpInfo(id);
  const row = (name, value, color) =>
    `<div class="cp-odd"><i style="background:${color}"></i><span>${escapeHTML(name)}</span><b>${value}</b></div>`;
  let intro, rows, extra;
  if (id === "legend") {
    intro = "3 cartes, toujours dans cet ordre :";
    rows = row("Cartes 1 et 2 : Ultra Rare", "garanti", COLL_RARITY_COLORS["Ultra Rare"])
      + row("Carte 3 : Légendaire", "85 %", COLL_RARITY_COLORS["Légendaire"])
      + row("ou Mythique", "15 %", COLL_RARITY_COLORS["Mythique"]);
    extra = `En plus : <b>${formatRate(SHINY_CHANCE * 3)}</b> qu'une carte sorte Shiny, <b>${formatRate(MEGA_CHANCE_LEGEND)}</b> qu'une Méga se cache dans le booster.`;
  } else if (id === "shiny") {
    intro = "Chances pour chaque carte :";
    const t = SHINY_TIER_ODDS;
    rows = row("Shiny R", formatRate(1 - t.stellaire - t.ur - t.sr), COLL_RARITY_COLORS["Shiny R"])
      + row("Shiny SR", formatRate(t.sr), COLL_RARITY_COLORS["Shiny SR"])
      + row("Shiny UR", formatRate(t.ur), COLL_RARITY_COLORS["Shiny UR"])
      + row("Shiny Stellaire", formatRate(t.stellaire), COLL_RARITY_COLORS["Shiny Stellaire"]);
    extra = "La 3e carte est toujours <b>Shiny SR ou mieux</b>.";
  } else {
    const [kind, value] = id.split(":");
    intro = id === "standard" ? "Chances pour chaque carte :"
      : `Chances pour chaque carte, parmi les Pokémon ${kind === "type" ? `de type ${escapeHTML(value)}` : `de ${escapeHTML(info.short)}`} :`;
    const odds = cpPoolOdds(id);
    rows = RARITY_ORDER.slice().reverse().filter(r => odds[r] > 0)
      .map(r => row(r, formatRate(odds[r]), COLL_RARITY_COLORS[r])).join("")
      + row("Shiny", formatRate(SHINY_CHANCE), COLL_RARITY_COLORS["Shiny SR"]);
    const mega = megaPoolFor(id).length > 0;
    extra = mega ? `En plus : <b>${formatRate(MEGA_CHANCE)}</b> qu'une Méga se cache dans le booster.` : "";
  }
  const box = document.createElement("div");
  box.className = "cp-odds-sheet";
  box.innerHTML = `<p class="cp-odds-intro">${intro}</p><div class="cp-odd-list">${rows}</div>${extra ? `<p class="cp-odds-extra">${extra}</p>` : ""}`;
  openSheet({ title: `Chances · ${info.name}`, content: box });
}

// ---------- Glisser, incliner ----------
function cpInitGestures() {
  const stage = cpEl("cpStage");
  let g = null; // geste en cours

  const tiltReset = () => {
    const c = stage.querySelector(".cp-slot.is-center .cp-slot-in");
    if (c) { c.style.transform = ""; c.style.removeProperty("--sx"); }
  };

  stage.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Un glissement automatique en cours : on le termine et on repart du doigt
    if (cp.anim) cpFinishAnim();
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, drag: false, pts: [[e.clientX, performance.now()]] };
  });

  stage.addEventListener("pointermove", e => {
    if (!g) {
      // Souris au-dessus du booster : il s'incline vers elle
      if (e.pointerType === "mouse" && !prefersReducedMotion()) {
        const c = stage.querySelector(".cp-slot.is-center .cp-slot-in");
        if (!c) return;
        const r = stage.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        c.style.transform = `perspective(700px) rotateY(${(nx * 18).toFixed(2)}deg) rotateX(${(-ny * 12).toFixed(2)}deg)`;
        c.style.setProperty("--sx", `${(50 + nx * 90).toFixed(1)}%`);
      }
      return;
    }
    if (e.pointerId !== g.id) return;
    if (e.pointerType === "mouse" && !(e.buttons & 1)) { g = null; return; }
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.drag) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
      g.drag = true;
      g.x0 = e.clientX; // pas de saut au démarrage
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      stage.classList.add("is-dragging");
      tiltReset();
      return;
    }
    let off = dx;
    // Au bout de la rangée (Semaine) : ça résiste
    if ((off > 0 && !cpItemAt(-1)) || (off < 0 && !cpItemAt(1))) off *= 0.3;
    cp.offset = off;
    cpLayout(off);
    g.pts.push([e.clientX, performance.now()]);
    if (g.pts.length > 6) g.pts.shift();
  });

  const end = e => {
    if (!g || (e.pointerId !== undefined && e.pointerId !== g.id)) return;
    const was = g;
    g = null;
    stage.classList.remove("is-dragging");
    if (!was.drag) {
      // Simple toucher sur un booster voisin : on va vers lui
      if (e.type === "pointerup") {
        const r = stage.getBoundingClientRect();
        const side = (e.clientX - r.left) / r.width;
        if (side < 0.2 && cpItemAt(-1)) cpSlide(-1);
        else if (side > 0.8 && cpItemAt(1)) cpSlide(1);
      }
      return;
    }
    // Vitesse du doigt sur les dernières images : un petit coup rapide suffit
    const pts = was.pts;
    const [x1, t1] = pts[pts.length - 1];
    const [xa, ta] = pts[0];
    const v = t1 > ta ? (x1 - xa) / (t1 - ta) : 0; // px par ms
    const gap = cpGap();
    let dir = 0;
    if (cp.offset < -gap * 0.2 || v < -0.35) dir = 1;
    if (cp.offset > gap * 0.2 || v > 0.35) dir = -1;
    if (dir && cpItemAt(dir)) cpSlide(dir); else cpSnapBack();
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);
  stage.addEventListener("pointerleave", e => { if (e.pointerType === "mouse" && !g) tiltReset(); });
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
      const i = CP_CATS.indexOf(cp.cat) + (e.key === "ArrowRight" ? 1 : -1);
      const cat = CP_CATS[(i + CP_CATS.length) % CP_CATS.length];
      cpSetCat(cat);
      document.querySelector(`#comptoir .cp-tab[data-cat="${cat}"]`).focus();
    });
  });
  const dots = cpEl("cpDots");
  dots.addEventListener("click", e => {
    const b = e.target.closest(".cp-dot");
    if (b) cpGoTo(b.dataset.id);
  });
  dots.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    cpStep(e.key === "ArrowRight" ? 1 : -1);
    dots.querySelector(".cp-dot.is-on")?.focus();
  });
  cpEl("cpQty").addEventListener("click", () => {
    const left = shopBuysLeft();
    const max = Math.min(3, left, Math.floor(state.coins / cpPrice(cpCurrentId())));
    cp.qty = cp.qty >= max ? 1 : cp.qty + 1;
    cpRenderBuy(cpCurrentId(), cpInfo(cpCurrentId()));
  });
  const buy = cpEl("cpBuy");
  buy.addEventListener("pointerdown", cpHoldStart);
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => buy.addEventListener(ev, () => cpHoldEnd(false)));
  buy.addEventListener("contextmenu", e => { if (buy.classList.contains("is-hold")) e.preventDefault(); });
  buy.addEventListener("click", cpBuyClick);
  cpEl("cpOdds").addEventListener("click", cpOpenOdds);
  cpEl("cpOpenNow").addEventListener("click", cpOpenNow);
  cpEl("cpOpenNow").addEventListener("keydown", e => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); });
  cpEl("cpContinue").addEventListener("click", cpHideDone);
  cpInitGestures();
  window.addEventListener("resize", () => { if (isTabActive("shop")) cpFit(); });
})();
