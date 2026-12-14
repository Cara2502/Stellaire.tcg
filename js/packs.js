// ============================================================
// Stellaire TCG — Boosters spéciaux
// Boosters par type (élément), par région, Shiny et Légendaire (1 par semaine chacun),
// stock « Mes boosters ». La boutique est dans boutique.js.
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
  if (!id || id === "standard") return "img/boosters/standard.webp";
  if (id === "shiny" || id === "legend") return `img/boosters/${id}.webp`;
  const [kind, value] = String(id).split(":");
  if (kind === "region") return `img/boosters/region-${value}.webp`;
  const slug = String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return `img/boosters/type-${slug}.webp`;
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
    const candidates = poolOfRarity(pool, rarity, false);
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
    const candidates = poolOfRarity(pool, tier, true);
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

// ---- Affichage : stock (onglet Boosters) ----
function packSortRank(id) {
  return id === "legend" ? 0 : id === "shiny" ? 1 : 2;
}

// Booster mis en vitrine dans l'onglet Ouvrir ("standard" ou un booster spécial)
var selectedPackId = "standard"; // « var » : lisible sans erreur même par les fichiers chargés avant celui-ci

function selectPack(id) {
  selectedPackId = id;
  // La page reste là où on est (on ne remonte plus vers la vitrine)
  const y = window.scrollY;
  renderPackInventory();
  if (window.scrollY !== y) window.scrollTo(0, y);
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

// ---------- Limite d'achats de boosters par jour ----------
function shopBuysLeft() {
  ensureAllResets(state);
  return Math.max(0, MAX_SHOP_BOOSTERS_PER_DAY - (Number(state.shopBuys) || 0));
}
