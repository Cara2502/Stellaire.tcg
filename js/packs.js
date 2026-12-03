// ============================================================
// Stellaire TCG — Boosters spéciaux
// Boosters par type (élément), par région, et Booster Shiny (1 par semaine).
// ============================================================

const SPECIAL_PACK_PRICE = 250;   // booster de type ou de région
const SHINY_PACK_PRICE = 1500;    // Booster Shiny, 1 achat par semaine
const SHINY_PACK_SIZE = 3;        // 3 cartes, toutes Shiny
const LEGEND_PACK_PRICE = 4000;   // Booster Légendaire, 1 achat par semaine
const LEGEND_PACK_SIZE = 3;       // 3 cartes : 2 Ultra Rare ou mieux + 1 Légendaire / Mythique garantie

const REGIONS = [
  { gen: 1, name: "Kanto" }, { gen: 2, name: "Johto" }, { gen: 3, name: "Hoenn" },
  { gen: 4, name: "Sinnoh" }, { gen: 5, name: "Unys" }, { gen: 6, name: "Kalos" },
  { gen: 7, name: "Alola" }, { gen: 8, name: "Galar" }, { gen: 9, name: "Paldea" }
];

// Couleur + emoji de chaque type (pour le visuel des boosters)
const TYPE_STYLE = {
  "Plante": ["#7ccf5a", "#3f9d3a", "🌿"], "Feu": ["#ffb15c", "#e8452a", "🔥"],
  "Eau": ["#6fb6ff", "#2f6fd8", "💧"], "Électrik": ["#ffe25c", "#f0a500", "⚡"],
  "Glace": ["#a8eef5", "#4fb8d8", "❄️"], "Combat": ["#f08a6a", "#b8321f", "🥊"],
  "Poison": ["#c98ae8", "#8a3cb8", "☠️"], "Sol": ["#e8c878", "#b08a3a", "⛰️"],
  "Vol": ["#b8c8ff", "#6f86e8", "🪶"], "Psy": ["#ff8ab8", "#e0407a", "🔮"],
  "Insecte": ["#c8dc5a", "#8aa81e", "🐛"], "Roche": ["#d8c88a", "#9a8440", "🪨"],
  "Spectre": ["#9a8ad0", "#5a4a9a", "👻"], "Dragon": ["#9a7aff", "#5a32e0", "🐉"],
  "Ténèbres": ["#8a7a70", "#3f342c", "🌑"], "Acier": ["#c8d2dc", "#7f8c9a", "⚙️"],
  "Fée": ["#ffc2e0", "#e07ab0", "🧚"], "Normal": ["#d8d8b8", "#9a9a70", "⭐"]
};

const RARITY_ORDER = ["Mythique", "Légendaire", "Ultra Rare", "Rare", "Peu commune", "Commune"];

function getPackInfo(id) {
  if (id === "shiny") {
    return { name: "Booster Shiny", emoji: "✨", colors: ["#ffd6f5", "#9a63f0"], desc: `${SHINY_PACK_SIZE} cartes, toutes Shiny` };
  }
  if (id === "legend") {
    return { name: "Booster Légendaire", emoji: "👑", colors: ["#fff1b8", "#d98a1c"], desc: `${LEGEND_PACK_SIZE} cartes, 1 Légendaire garantie` };
  }
  const [kind, value] = id.split(":");
  if (kind === "type") {
    const st = TYPE_STYLE[value] || ["#ddd", "#999", "★"];
    return { name: `Booster ${value}`, emoji: st[2], colors: [st[0], st[1]], desc: `${BOOSTER_SIZE} cartes de type ${value}` };
  }
  const region = REGIONS.find(r => String(r.gen) === value) || REGIONS[0];
  const hue = (region.gen * 40) % 360;
  return {
    name: `Booster ${region.name}`, emoji: "🗺️",
    colors: [`hsl(${hue}, 85%, 72%)`, `hsl(${(hue + 40) % 360}, 70%, 48%)`],
    desc: `${BOOSTER_SIZE} Pokémon de ${region.name}`
  };
}

// Image du booster (générée, dans img/boosters/) : standard, shiny, legend, type-…, region-…
function getPackImage(id) {
  if (!id || id === "standard") return "img/boosters/standard.png";
  if (id === "shiny" || id === "legend") return `img/boosters/${id}.png`;
  const [kind, value] = String(id).split(":");
  if (kind === "region") return `img/boosters/region-${value}.png`;
  const slug = String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return `img/boosters/type-${slug}.png`;
}

function packVisualStyle(info) {
  return `background: radial-gradient(circle at 25% 25%, rgba(255,255,255,0.55), transparent 55%), linear-gradient(135deg, ${info.colors[0]}, ${info.colors[1]});`;
}

function addPacks(id, n) {
  if (!isValidPackId(id)) return;
  state.packs[id] = (state.packs[id] || 0) + n;
}

// ---- Tirages ----
const packPoolCache = new Map();

function getPackPool(id) {
  if (packPoolCache.has(id)) return packPoolCache.get(id);
  const [kind, value] = id.split(":");
  const pool = kind === "type"
    ? DEX.filter(d => d.type1 === value || d.type2 === value)
    : DEX.filter(d => String(d.gen) === value);
  packPoolCache.set(id, pool);
  return pool;
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// Même chances qu'un booster standard, mais uniquement parmi les Pokémon du booster.
// Si une rareté n'existe pas dans ce type / cette région, on prend la rareté juste en dessous.
function rollPoolCard(pool) {
  if (Math.random() < SHINY_CHANCE) {
    return rollShinyFromPool(pool, false);
  }
  const desired = rollNormalRarity();

  const start = RARITY_ORDER.indexOf(desired);
  const order = RARITY_ORDER.slice(start).concat(RARITY_ORDER.slice(0, start).reverse());
  for (const rarity of order) {
    const candidates = pool.filter(d => d.normalRarity === rarity);
    if (candidates.length) {
      const chosen = pickRandom(candidates);
      return { dex: chosen, shiny: false, rarity: chosen.normalRarity };
    }
  }
  const chosen = pickRandom(pool) || DEX[0];
  return { dex: chosen, shiny: false, rarity: chosen.normalRarity };
}

const SHINY_TIERS = ["Shiny Stellaire", "Shiny UR", "Shiny SR", "Shiny R"];

function rollShinyFromPool(pool, atLeastSR) {
  const tierRoll = Math.random();
  let target = "Shiny R";
  if (tierRoll < SHINY_TIER_ODDS.stellaire) target = "Shiny Stellaire";
  else if (tierRoll < SHINY_TIER_ODDS.stellaire + SHINY_TIER_ODDS.ur) target = "Shiny UR";
  else if (tierRoll < SHINY_TIER_ODDS.stellaire + SHINY_TIER_ODDS.ur + SHINY_TIER_ODDS.sr) target = "Shiny SR";
  if (atLeastSR && target === "Shiny R") target = "Shiny SR";

  const start = SHINY_TIERS.indexOf(target);
  const order = SHINY_TIERS.slice(start).concat(SHINY_TIERS.slice(0, start).reverse());
  for (const tier of order) {
    const candidates = pool.filter(d => getShinyRarity(d) === tier);
    if (candidates.length) {
      const chosen = pickRandom(candidates);
      return { dex: chosen, shiny: true, rarity: tier };
    }
  }
  const chosen = pickRandom(pool) || DEX[0];
  return { dex: chosen, shiny: true, rarity: getShinyRarity(chosen) };
}

// Booster Légendaire : 2 cartes Ultra Rare (ou mieux) puis une Légendaire / Mythique garantie
function rollLegendPack() {
  const ultra = DEX.filter(d => d.normalRarity === "Ultra Rare");
  const legends = DEX.filter(d => d.category === "legendary");
  const mythics = DEX.filter(d => d.category === "mythical");
  const cards = [];
  for (let i = 0; i < LEGEND_PACK_SIZE; i++) {
    const last = i === LEGEND_PACK_SIZE - 1;
    const pool = last ? (Math.random() < 0.15 ? mythics : legends) : ultra;
    const dex = pickRandom(pool);
    const shiny = Math.random() < SHINY_CHANCE * 3;
    cards.push({ dex, shiny, rarity: shiny ? getShinyRarity(dex) : dex.normalRarity });
  }
  return cards;
}

function rollPackCards(id) {
  if (id === "legend") return rollLegendPack();
  if (id === "shiny") {
    const cards = [];
    for (let i = 0; i < SHINY_PACK_SIZE; i++) {
      cards.push(rollShinyFromPool(DEX, i === SHINY_PACK_SIZE - 1)); // la dernière : Shiny SR ou mieux
    }
    return cards;
  }
  const pool = getPackPool(id);
  const cards = [];
  for (let i = 0; i < BOOSTER_SIZE; i++) cards.push(rollPoolCard(pool));
  return cards;
}

// Ouvre 1, 5 ou 10 boosters spéciaux du même genre (voir openPacks dans js/reveal.js)
function openSpecialPack(id, n = 1) {
  return openPacks(id, n);
}

// ---- Affichage : stock (onglet Boosters) ----
function packSortRank(id) {
  return id === "legend" ? 0 : id === "shiny" ? 1 : 2;
}

// Booster mis en vitrine dans l'onglet Ouvrir ("standard" ou un booster spécial)
var selectedPackId = "standard"; // « var » : lisible sans erreur même par les fichiers chargés avant celui-ci

function selectPack(id) {
  selectedPackId = id;
  renderPackInventory();
  const hero = document.querySelector("#view-boosters .pack-hero");
  if (hero && window.innerWidth < 1024) hero.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Grille « Mes boosters » : le Standard (toujours là) + chaque booster spécial possédé
function renderPackInventory() {
  const grid = document.getElementById("packInventoryGrid");
  const owned = Object.keys(state.packs).filter(id => state.packs[id] > 0)
    .sort((a, b) => packSortRank(a) - packSortRank(b) || a.localeCompare(b));
  if (selectedPackId !== "standard" && !owned.includes(selectedPackId)) selectedPackId = "standard";
  if (typeof renderBoosterHero === "function") renderBoosterHero();
  if (!grid) return;

  const total = totalBoosters() + owned.reduce((n, id) => n + state.packs[id], 0);
  const countEl = document.getElementById("packInventoryCount");
  if (countEl) countEl.textContent = `${total} booster${total > 1 ? "s" : ""}`;

  const tiles = [{ id: "standard", n: totalBoosters(), name: "Standard" }]
    .concat(owned.map(id => ({ id, n: state.packs[id], name: getPackInfo(id).name.replace(/^Booster /, "") })));
  grid.innerHTML = "";
  for (const t of tiles) {
    const info = t.id === "standard" ? { colors: ["#8f6cff", "#1b1440"], emoji: "✦" } : getPackInfo(t.id);
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "pack-tile" + (t.id === selectedPackId ? " is-on" : "") + (t.n <= 0 ? " is-empty" : "")
      + (t.id === "legend" ? " is-legend" : t.id === "shiny" ? " is-shiny" : "");
    tile.style.setProperty("--c1", info.colors[0]);
    tile.style.setProperty("--c2", info.colors[1]);
    tile.innerHTML = `
      <span class="pack-tile-art"><img src="${getPackImage(t.id)}" alt="" loading="lazy" onerror="this.replaceWith('${info.emoji}')" /></span>
      <span class="pack-tile-count">×${t.n}</span>
      <span class="pack-tile-name">${escapeHTML(t.name)}</span>`;
    tile.setAttribute("aria-label", `${t.id === "standard" ? "Booster Standard" : getPackInfo(t.id).name} : ${t.n}`);
    tile.addEventListener("click", () => selectPack(t.id));
    grid.appendChild(tile);
  }
  if (!owned.length) {
    const hint = document.createElement("p");
    hint.className = "pack-grid-hint";
    hint.innerHTML = "Tes boosters de type, de région, Shiny et Légendaires apparaîtront ici. Achète-les dans la <strong>Boutique</strong> ou gagne-les dans l'<strong>Arène</strong> et les <strong>quêtes</strong>.";
    grid.appendChild(hint);
  }
}

// ---- Affichage : boutique ----
function renderShopPacks() {
  const typeSel = document.getElementById("typePackSelect");
  const regionSel = document.getElementById("regionPackSelect");
  if (typeSel && !typeSel.options.length) {
    for (const t of TYPES_FR.slice().sort((a, b) => a.localeCompare(b))) {
      typeSel.add(new Option(`${TYPE_STYLE[t][2]} ${t}`, t));
    }
    typeSel.value = "Feu";
  }
  if (regionSel && !regionSel.options.length) {
    for (const r of REGIONS) regionSel.add(new Option(`${r.name} (Gen ${r.gen})`, String(r.gen)));
  }
  if (typeSel) buildPackStrip("typePackStrip", typeSel, v => `type:${v}`, opt => opt.value);
  if (regionSel) buildPackStrip("regionPackStrip", regionSel, v => `region:${v}`, opt => (REGIONS.find(r => String(r.gen) === opt.value) || {}).name || opt.value);
  updateShopPackVisuals();

  const left = renderShopLimit();
  const price = (id, n) => { const b = document.getElementById(id); if (b) b.textContent = `🪙 ${formatNumber(n)}`; };
  price("buyBoosterBtn", STANDARD_BOOSTER_PRICE);
  price("buyTypePackBtn", SPECIAL_PACK_PRICE);
  price("buyRegionPackBtn", SPECIAL_PACK_PRICE);
  price("buyShinyPackBtn", SHINY_PACK_PRICE);
  price("buyLegendPackBtn", LEGEND_PACK_PRICE);
  renderWorkshop();
  document.querySelectorAll(".showcase[data-pack]").forEach(box => setShowcase(box, getPackImage(box.dataset.pack)));
  const canAfford = state.coins >= SPECIAL_PACK_PRICE && left > 0;
  document.getElementById("buyTypePackBtn").disabled = !canAfford;
  document.getElementById("buyRegionPackBtn").disabled = !canAfford;

  const week = getWeekKey();
  const boughtThisWeek = state.shinyPackWeek === week;
  const shinyBtn = document.getElementById("buyShinyPackBtn");
  const shinyStatus = document.getElementById("shinyPackStatus");
  shinyBtn.disabled = boughtThisWeek || state.coins < SHINY_PACK_PRICE;
  shinyStatus.textContent = boughtThisWeek
    ? `Déjà acheté • revient dans ${getWeekEndText()}`
    : "1 disponible cette semaine";
  shinyStatus.className = "shop-status " + (boughtThisWeek ? "off" : "ok");

  const legendBought = state.legendPackWeek === week;
  const legendBtn = document.getElementById("buyLegendPackBtn");
  const legendStatus = document.getElementById("legendPackStatus");
  if (legendBtn && legendStatus) {
    legendBtn.disabled = legendBought || state.coins < LEGEND_PACK_PRICE;
    legendStatus.textContent = legendBought
      ? `Déjà acheté • revient dans ${getWeekEndText()}`
      : "1 disponible cette semaine";
    legendStatus.className = "shop-status " + (legendBought ? "off" : "ok");
  }
}

// Vitrine d'un booster : grande image + reflet qui suit la forme du booster.
// Si l'image manque, l'emoji de secours reste affiché.
function setShowcase(box, src) {
  let img = box.querySelector(".sc-img");
  if (!img) {
    img = document.createElement("img");
    img.className = "sc-img";
    img.alt = "";
    img.decoding = "async";
    img.addEventListener("load", () => box.classList.add("has-art"));
    img.addEventListener("error", () => box.classList.remove("has-art"));
    const shine = document.createElement("span");
    shine.className = "sc-shine";
    shine.setAttribute("aria-hidden", "true");
    box.append(img, shine);
  }
  if (img.getAttribute("src") === src) return;
  img.src = src;
  box.style.setProperty("--img", `url("${img.src}")`); // adresse complète : sinon le CSS la chercherait dans css/
  box.classList.remove("swap");
  void box.offsetWidth;
  box.classList.add("swap");
}

// Bande d'images pour choisir le type / la région (remplace le menu déroulant)
function buildPackStrip(stripId, select, toPackId, label) {
  const strip = document.getElementById(stripId);
  if (!strip || strip.childElementCount) return;
  for (const opt of select.options) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pick";
    btn.dataset.value = opt.value;
    btn.setAttribute("role", "option");
    btn.innerHTML = `<img src="${getPackImage(toPackId(opt.value))}" alt="" loading="lazy" /><span>${escapeHTML(label(opt))}</span>`;
    btn.addEventListener("click", () => {
      if (select.value === opt.value) return;
      select.value = opt.value;
      select.dispatchEvent(new Event("change"));
      btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    });
    strip.appendChild(btn);
  }
}

function markPackStrip(stripId, value) {
  document.querySelectorAll(`#${stripId} .pick`).forEach(b => {
    const on = b.dataset.value === value;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
}

function updateShopPackVisuals() {
  const typeSel = document.getElementById("typePackSelect");
  const regionSel = document.getElementById("regionPackSelect");
  if (typeSel && typeSel.value) {
    const info = getPackInfo(`type:${typeSel.value}`);
    const v = document.getElementById("typePackVisual");
    const box = v.closest(".pack-picker");
    box.style.setProperty("--c1", info.colors[0]);
    box.style.setProperty("--c2", info.colors[1]);
    setShowcase(v, getPackImage(`type:${typeSel.value}`));
    document.getElementById("typePackEmoji").textContent = info.emoji;
    document.getElementById("typePackName").textContent = `Booster ${typeSel.value}`;
    markPackStrip("typePackStrip", typeSel.value);
  }
  if (regionSel && regionSel.value) {
    const info = getPackInfo(`region:${regionSel.value}`);
    const v = document.getElementById("regionPackVisual");
    const box = v.closest(".pack-picker");
    box.style.setProperty("--c1", info.colors[0]);
    box.style.setProperty("--c2", info.colors[1]);
    setShowcase(v, getPackImage(`region:${regionSel.value}`));
    document.getElementById("regionPackName").textContent = info.name;
    markPackStrip("regionPackStrip", regionSel.value);
  }
}

// ---------- Atelier (doublons → niveaux) ----------
function renderWorkshop() {
  let spare = 0;
  for (const k of Object.keys(state.collection)) spare += getSpareCopies(k);
  const ready = countUpgradableCards();
  const s = document.getElementById("shopSpareCount"); if (s) s.textContent = formatNumber(spare);
  const u = document.getElementById("shopUpgradeCount"); if (u) u.textContent = formatNumber(ready);
  const b = document.getElementById("goUpgradeBtn"); if (b) b.disabled = ready <= 0;
}

// ---------- Limite d'achats de boosters par jour ----------
function shopBuysLeft() {
  ensureAllResets(state);
  return Math.max(0, MAX_SHOP_BOOSTERS_PER_DAY - (Number(state.shopBuys) || 0));
}

// Réserve un achat (renvoie false et prévient le joueur si la limite est atteinte)
function useShopBuy() {
  if (shopBuysLeft() <= 0) {
    showToast(`Limite atteinte : ${MAX_SHOP_BOOSTERS_PER_DAY} boosters achetés aujourd'hui. Reviens demain !`);
    renderAll();
    return false;
  }
  state.shopBuys = (Number(state.shopBuys) || 0) + 1;
  return true;
}

function renderShopLimit() {
  const left = shopBuysLeft();
  const el = document.getElementById("shopLimitStatus");
  if (el) {
    el.textContent = left > 0
      ? `${left} achat${left > 1 ? "s" : ""} de booster restant${left > 1 ? "s" : ""} aujourd'hui`
      : "Limite du jour atteinte • reviens demain";
  }
  const dots = document.getElementById("shopLimitDots");
  if (dots) {
    dots.innerHTML = Array.from({ length: MAX_SHOP_BOOSTERS_PER_DAY }, (_, i) =>
      `<span class="${i < left ? "on" : ""}"></span>`).join("");
  }
  const buyBtn = document.getElementById("buyBoosterBtn");
  if (buyBtn) buyBtn.disabled = left <= 0 || state.coins < STANDARD_BOOSTER_PRICE;
  return left;
}

function buySpecialPack(id) {
  if (!isValidPackId(id)) return;
  const weekly = id === "shiny" || id === "legend"; // 1 par semaine, hors limite du jour
  const price = id === "shiny" ? SHINY_PACK_PRICE : id === "legend" ? LEGEND_PACK_PRICE : SPECIAL_PACK_PRICE;
  if (id === "shiny" && state.shinyPackWeek === getWeekKey()) {
    showToast("Tu as déjà acheté ton Booster Shiny cette semaine !");
    return;
  }
  if (id === "legend" && state.legendPackWeek === getWeekKey()) {
    showToast("Tu as déjà acheté ton Booster Légendaire cette semaine !");
    return;
  }
  if (!weekly && !useShopBuy()) return;
  if (!spendCoins(price)) {
    if (!weekly) state.shopBuys -= 1;
    showToast("Pas assez de pièces.");
    return;
  }
  if (id === "shiny") state.shinyPackWeek = getWeekKey();
  if (id === "legend") state.legendPackWeek = getWeekKey();
  addPacks(id, 1);
  saveState();
  renderAll();
  showToast(`${getPackInfo(id).name} ajouté ! Ouvre-le depuis l'onglet Boosters.`);
}

document.getElementById("typePackSelect").addEventListener("change", updateShopPackVisuals);
document.getElementById("regionPackSelect").addEventListener("change", updateShopPackVisuals);
document.getElementById("buyTypePackBtn").addEventListener("click", () => {
  buySpecialPack(`type:${document.getElementById("typePackSelect").value}`);
});
document.getElementById("buyRegionPackBtn").addEventListener("click", () => {
  buySpecialPack(`region:${document.getElementById("regionPackSelect").value}`);
});
document.getElementById("buyShinyPackBtn").addEventListener("click", () => buySpecialPack("shiny"));
document.getElementById("buyLegendPackBtn").addEventListener("click", () => buySpecialPack("legend"));
