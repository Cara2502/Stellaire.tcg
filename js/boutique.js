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
  hold: null                                   // appui en cours sur le bouton « Maintiens pour acheter »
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
  cpRenderTabs();
  cpRenderItem(false);
  cpFit();
}

// Le Comptoir remplit l'écran : le bouton d'achat se pose juste au-dessus du menu du bas
function cpFit() {
  const root = cpEl("comptoir");
  if (!root || !root.offsetParent) return;
  const nav = document.querySelector(".bottom-nav");
  // Le bouton central du menu dépasse un peu au-dessus de la barre
  const navTop = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().top : innerHeight;
  const navH = navTop < innerHeight ? innerHeight - navTop + 16 : 0;
  let top = 0; // position dans la page, sans compter l'animation d'arrivée
  for (let el = root; el; el = el.offsetParent) top += el.offsetTop;
  root.style.setProperty("--cp-h", `${Math.max(520, innerHeight - top - navH - 4)}px`);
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

function cpRenderItem(animate, dir = 1) {
  const id = cpCurrentId();
  const info = cpInfo(id);
  const items = cpItems(cp.cat);
  const root = cpEl("comptoir");
  root.style.setProperty("--cp-col", info.color);
  root.dataset.cat = cp.cat;

  const apply = () => {
    const img = cpEl("cpPackImg");
    const src = getPackImage(id);
    if (img.getAttribute("src") !== src) img.src = src;
    img.alt = info.name;
    cpEl("cpSheen").style.webkitMaskImage = cpEl("cpSheen").style.maskImage = `url("${new URL(src, location.href).href}")`;
    const word = cpEl("cpWord");
    word.textContent = info.word;
    word.classList.toggle("is-long", info.word.length > 6);
    const name = cpEl("cpName");
    name.textContent = info.name;
    name.classList.toggle("is-long", info.name.length > 15);
    cpEl("cpSub").textContent = info.sub;
    const many = items.length > 1;
    const i = items.indexOf(id);
    // À deux (Légendaire / Shiny), on ne montre que l'autre booster, du bon côté
    cpEl("cpPrevImg").hidden = !many || (items.length === 2 && i === 0);
    cpEl("cpNextImg").hidden = !many || (items.length === 2 && i === 1);
    if (many) {
      cpEl("cpPrevImg").src = getPackImage(items[(i - 1 + items.length) % items.length]);
      cpEl("cpNextImg").src = getPackImage(items[(i + 1) % items.length]);
    }
    cpEl("cpStage").setAttribute("aria-label", many ? `${info.name}, ${i + 1} sur ${items.length}. Glisse ou utilise les flèches du clavier pour changer.` : info.name);
  };

  const pack = cpEl("cpPack");
  if (animate && cp.shownId !== id && !prefersReducedMotion()) {
    pack.classList.remove("cp-in-l", "cp-in-r");
    pack.classList.add(dir > 0 ? "cp-out-l" : "cp-out-r");
    clearTimeout(cp._swapT);
    cp._swapT = setTimeout(() => {
      apply();
      pack.classList.remove("cp-out-l", "cp-out-r");
      void pack.offsetWidth;
      pack.classList.add(dir > 0 ? "cp-in-r" : "cp-in-l");
    }, 150);
  } else {
    apply();
  }
  cp.shownId = id;

  cpRenderDots(items, id);
  cpRenderBuy(id, info);
  cpPreload(items, items.indexOf(id));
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

// Charge à l'avance les boosters voisins (le changement est instantané)
function cpPreload(items, i) {
  if (items.length <= 1) return;
  [items[(i + 1) % items.length], items[(i - 1 + items.length) % items.length]].forEach(it => {
    const im = new Image();
    im.decoding = "async";
    im.src = getPackImage(it);
  });
}

// ---------- Navigation ----------
function cpSetCat(cat) {
  if (!CP_CATS.includes(cat) || cat === cp.cat) return;
  const dir = CP_CATS.indexOf(cat) > CP_CATS.indexOf(cp.cat) ? 1 : -1;
  cp.cat = cat;
  cp.qty = 1;
  cpRenderTabs();
  cpRenderItem(true, dir);
}

function cpStep(dir) {
  const items = cpItems(cp.cat);
  if (items.length <= 1) {
    const pack = cpEl("cpPack");
    pack.classList.remove("cp-bump");
    void pack.offsetWidth;
    pack.classList.add("cp-bump");
    return;
  }
  cp.idx[cp.cat] = ((cp.idx[cp.cat] + dir) % items.length + items.length) % items.length;
  cpRenderItem(true, dir);
}

function cpGoTo(id) {
  const items = cpItems(cp.cat);
  const i = items.indexOf(id);
  const cur = items.indexOf(cpCurrentId());
  if (i < 0 || i === cur) return;
  cp.idx[cp.cat] = i;
  cpRenderItem(true, i > cur ? 1 : -1);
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
  const pack = cpEl("cpPack");
  const tilt = cpEl("cpPackTilt");
  let start = null;

  stage.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, drag: false };
  });
  stage.addEventListener("pointermove", e => {
    // Souris : le booster s'incline vers le pointeur
    if (!start && e.pointerType === "mouse" && !prefersReducedMotion()) {
      const r = stage.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      tilt.style.transform = `rotateY(${nx * 16}deg) rotateX(${-ny * 12}deg)`;
      tilt.style.setProperty("--sx", `${50 + nx * 80}%`);
      return;
    }
    if (!start || e.pointerId !== start.id) return;
    // Bouton de la souris relâché ailleurs : on oublie ce début de geste
    if (e.pointerType === "mouse" && !(e.buttons & 1)) { start = null; return; }
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.drag) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      start.drag = true;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      pack.classList.add("is-dragging");
    }
    pack.style.transform = `translateX(${dx * 0.7}px) rotate(${dx * 0.03}deg)`;
  });
  const end = e => {
    if (!start || (e.pointerId !== undefined && e.pointerId !== start.id)) return;
    const dx = e.clientX - start.x;
    const dragged = start.drag;
    start = null;
    pack.classList.remove("is-dragging");
    pack.style.transform = "";
    if (dragged && Math.abs(dx) > 50) cpStep(dx < 0 ? 1 : -1);
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);
  stage.addEventListener("pointerleave", e => {
    if (e.pointerType === "mouse") { tilt.style.transform = ""; tilt.style.removeProperty("--sx"); }
  });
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
