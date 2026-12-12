// ============================================================
// Stellaire TCG — Gestion de la collection
// Recherche avancée et tri du classeur, revente des doublons,
// amélioration automatique (« Tout améliorer »).
// ============================================================

// ---------- Réglages ----------
// Pièces gagnées pour 1 doublon revendu (on garde toujours 1 exemplaire).
// Volontairement bas : un booster standard coûte 150 pièces.
const SELL_VALUE = {
  "Commune": 3, "Peu commune": 6, "Rare": 15, "Ultra Rare": 40,
  "Légendaire": 100, "Mythique": 160,
  "Shiny R": 30, "Shiny SR": 60, "Shiny UR": 120, "Shiny Stellaire": 200
};

// De la plus commune à la plus rare
const COLL_RARITY_ORDER = ["Commune", "Peu commune", "Rare", "Shiny R", "Ultra Rare", "Shiny SR", "Légendaire", "Shiny UR", "Mythique", "Shiny Stellaire"];
const COLL_RARITIES = ["Commune", "Peu commune", "Rare", "Ultra Rare", "Légendaire", "Mythique", "Shiny R", "Shiny SR", "Shiny UR", "Shiny Stellaire"];
const COLL_RARITY_COLORS = {
  "Commune": "#b8bfd8", "Peu commune": "#3ccf8e", "Rare": "#4d8ff0", "Ultra Rare": "#b07cff",
  "Légendaire": "#ffcf4d", "Mythique": "#ff5f9a", "Shiny R": "#5fe0d0", "Shiny SR": "#7fd3ff",
  "Shiny UR": "#ffd36e", "Shiny Stellaire": "#ff8fd8"
};

function collRarityRank(rarity) {
  const i = COLL_RARITY_ORDER.indexOf(rarity);
  return i === -1 ? 0 : i;
}

function getSellValue(rarity) {
  return SELL_VALUE[rarity] || 3;
}

// ---------- Préférences du classeur (gardées sur l'appareil) ----------
const COLLECTION_PREFS_KEY = "stellaire_collection_prefs_v1";
const collectionPrefs = (() => {
  const def = {
    sort: "id", desc: false,
    upRarities: COLL_RARITIES.slice(), upBudget: 1, upTeamOnly: false,
    sellRarities: ["Commune", "Peu commune"], sellProtect: true, sellKeepNext: false,
    filtersOpen: false, dense: false
  };
  try {
    const raw = JSON.parse(localStorage.getItem(COLLECTION_PREFS_KEY) || "null");
    if (!raw || typeof raw !== "object") return def;
    const pickList = (v, fb) => Array.isArray(v) ? v.filter(r => COLL_RARITIES.indexOf(r) !== -1) : fb;
    return {
      sort: typeof raw.sort === "string" ? raw.sort : def.sort,
      desc: raw.desc === true,
      upRarities: pickList(raw.upRarities, def.upRarities),
      upBudget: [1, 0.5, 0.25].indexOf(raw.upBudget) !== -1 ? raw.upBudget : 1,
      upTeamOnly: raw.upTeamOnly === true,
      sellRarities: pickList(raw.sellRarities, def.sellRarities),
      sellProtect: raw.sellProtect !== false,
      sellKeepNext: raw.sellKeepNext === true,
      filtersOpen: raw.filtersOpen === true,
      dense: raw.dense === true
    };
  } catch (e) {
    return def;
  }
})();

function saveCollectionPrefs() {
  try { localStorage.setItem(COLLECTION_PREFS_KEY, JSON.stringify(collectionPrefs)); } catch (e) {}
}

// Cartes « protégées » : dans une équipe ou en favori
function getProtectedKeys() {
  const out = new Set();
  const teams = Array.isArray(state.teams) ? state.teams : [];
  for (const t of teams) {
    if (t && Array.isArray(t.members)) t.members.forEach(k => out.add(k));
  }
  const favs = state.profile && Array.isArray(state.profile.favorites) ? state.profile.favorites : [];
  favs.forEach(k => out.add(k));
  return out;
}

// ============================================================
// Recherche avancée
// ============================================================
function collNorm(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

const COLL_TYPE_WORDS = {};
TYPES_FR.forEach(t => { COLL_TYPE_WORDS[collNorm(t)] = t; });
COLL_TYPE_WORDS.electrique = "Électrik";
COLL_TYPE_WORDS.elec = "Électrik";
COLL_TYPE_WORDS.tenebre = "Ténèbres";
COLL_TYPE_WORDS.fees = "Fée";

// Raretés en plusieurs mots : on les colle avant de découper la recherche
const COLL_RARITY_PHRASES = [
  ["shiny stellaire", "§shinystellaire"], ["shiny ur", "§shinyur"], ["shiny sr", "§shinysr"], ["shiny r", "§shinyr"],
  ["peu communes", "§peucommune"], ["peu commune", "§peucommune"], ["ultra rares", "§ultrarare"], ["ultra rare", "§ultrarare"]
];
const COLL_RARITY_WORDS = {
  "§shinystellaire": "Shiny Stellaire", "§shinyur": "Shiny UR", "§shinysr": "Shiny SR", "§shinyr": "Shiny R",
  "§peucommune": "Peu commune", "§ultrarare": "Ultra Rare", "ur": "Ultra Rare",
  commune: "Commune", communes: "Commune", rare: "Rare", rares: "Rare",
  legendaire: "Légendaire", legendaires: "Légendaire", legende: "Légendaire", leg: "Légendaire",
  mythique: "Mythique", mythiques: "Mythique", stellaire: "Shiny Stellaire"
};
const COLL_REGION_WORDS = {
  kanto: 1, johto: 2, hoenn: 3, sinnoh: 4, unys: 5, kalos: 6, alola: 7, galar: 8, paldea: 9
};
const COLL_STAT_WORDS = {
  pv: "pv", hp: "pv", vie: "pv",
  atq: "atq", att: "atq", attaque: "atq", atk: "atq",
  def: "def", defense: "def",
  vit: "vit", vitesse: "vit", vite: "vit",
  puissance: "power", pui: "power", force: "power", power: "power",
  niv: "level", niveau: "level", lv: "level", lvl: "level",
  nb: "count", ex: "count", exemplaires: "count", copies: "count", x: "count",
  no: "id", num: "id", numero: "id", n: "id"
};
const COLL_STAT_NAMES = { pv: "PV", atq: "ATQ", def: "DÉF", vit: "VIT", power: "Puissance", level: "Niveau", count: "Exemplaires", id: "N°" };

// Transforme le texte tapé en une liste de conditions
function parseCollectionQuery(raw) {
  let q = collNorm(raw).trim().replace(/\s*(>=|<=|>|<|=|:)\s*/g, "$1").replace(/\s+/g, " ");
  if (!q) return null;
  const full = q;
  for (const [phrase, token] of COLL_RARITY_PHRASES) q = q.split(phrase).join(token);
  const tests = [];
  const labels = [];
  for (const tok of q.split(" ")) {
    if (!tok) continue;
    const cmp = /^([a-z]+)(>=|<=|>|<|=|:)(\d+)$/.exec(tok);
    if (cmp && COLL_STAT_WORDS[cmp[1]]) {
      const stat = COLL_STAT_WORDS[cmp[1]];
      const op = cmp[2] === ":" ? "=" : cmp[2];
      const n = Number(cmp[3]);
      tests.push(e => collCompare(collStatOf(e, stat), op, n));
      labels.push(`${COLL_STAT_NAMES[stat]} ${op.replace(">=", "≥").replace("<=", "≤")} ${n}`);
      continue;
    }
    if (COLL_TYPE_WORDS[tok]) {
      const t = COLL_TYPE_WORDS[tok];
      tests.push(e => e.dex.type1 === t || e.dex.type2 === t);
      labels.push(`Type ${t}`);
      continue;
    }
    if (COLL_RARITY_WORDS[tok]) {
      const r = COLL_RARITY_WORDS[tok];
      tests.push(e => e.rarity === r);
      labels.push(r);
      continue;
    }
    if (COLL_REGION_WORDS[tok]) {
      const g = COLL_REGION_WORDS[tok];
      tests.push(e => e.dex.gen === g);
      labels.push(`Région ${tok.charAt(0).toUpperCase()}${tok.slice(1)}`);
      continue;
    }
    const gen = /^gen([1-9])$/.exec(tok);
    if (gen) {
      const g = Number(gen[1]);
      tests.push(e => e.dex.gen === g);
      labels.push(`Gen ${g}`);
      continue;
    }
    if (tok === "shiny" || tok === "shinys" || tok === "shinies" || tok === "chromatique") {
      tests.push(e => e.shiny); labels.push("Shiny"); continue;
    }
    if (tok === "normale" || tok === "normales") {
      tests.push(e => !e.shiny); labels.push("Normales"); continue;
    }
    if (/^(doublons?|doubles?|dupes?)$/.test(tok)) {
      tests.push(e => (state.collection[e.key] || 0) > 1); labels.push("Avec doublons"); continue;
    }
    if (/^(manquantes?|manque)$/.test(tok)) {
      tests.push(e => !(state.collection[e.key] > 0)); labels.push("Manquantes"); continue;
    }
    if (/^(possedees?|possede|obtenues?)$/.test(tok)) {
      tests.push(e => state.collection[e.key] > 0); labels.push("Possédées"); continue;
    }
    if (/^(ameliorables?|upgrade)$/.test(tok)) {
      tests.push(e => state.collection[e.key] > 0 && canUpgradeCard(e)); labels.push("Améliorables"); continue;
    }
    if (tok === "max") {
      tests.push(e => state.collection[e.key] > 0 && getCardLevel(e.key) >= MAX_CARD_LEVEL); labels.push("Niveau max"); continue;
    }
    if (/^(equipe|team)$/.test(tok)) {
      tests.push(e => getProtectedKeys().has(e.key)); labels.push("Équipe / favoris"); continue;
    }
    // Sinon : morceau du nom ou du numéro
    const word = tok.replace(/^#/, "");
    if (/^\d+$/.test(word)) {
      tests.push(e => String(e.dex.id).includes(word) || String(e.dex.id).padStart(3, "0").includes(word));
    } else {
      tests.push(e => collNorm(e.dex.name).includes(word));
    }
  }
  return { full, tests, labels };
}

function collCompare(a, op, b) {
  if (op === ">") return a > b;
  if (op === "<") return a < b;
  if (op === ">=") return a >= b;
  if (op === "<=") return a <= b;
  return a === b;
}

// Valeur d'une carte pour le tri et la recherche
function collStatOf(entry, stat) {
  const owned = state.collection[entry.key] || 0;
  if (stat === "count") return owned;
  if (stat === "id") return entry.dex.id;
  const level = owned > 0 ? getCardLevel(entry.key) : 1;
  if (stat === "level") return owned > 0 ? level : 0;
  if (stat === "power") return getCardPower(entry, level);
  return getCardStats(entry, level)[stat] || 0;
}

function entryMatchesQuery(entry, parsed) {
  if (!parsed) return true;
  // Le nom complet tapé tel quel (ex. « M. Mime ») marche toujours
  if (collNorm(entry.dex.name).includes(parsed.full)) return true;
  return parsed.tests.every(t => t(entry));
}

// ============================================================
// Filtres et tri du classeur
// ============================================================
function collectionSelectValue(id) {
  const el = document.getElementById(id);
  return el ? el.value : "all";
}

function filterAndSortBinder(entries) {
  const parsed = parseCollectionQuery(document.getElementById("searchInput").value || "");
  const genVal = collectionSelectValue("genFilter");
  const varVal = collectionSelectValue("variantFilter");
  const ownVal = collectionSelectValue("ownedFilter");
  const rarVal = collectionSelectValue("rarityFilter");
  const typeVal = collectionSelectValue("typeFilter");

  const list = entries.filter(entry => {
    if (genVal !== "all" && String(entry.dex.gen) !== genVal) return false;
    if (varVal === "normal" && entry.shiny) return false;
    if (varVal === "shiny" && !entry.shiny) return false;
    if (rarVal !== "all" && entry.rarity !== rarVal) return false;
    if (typeVal !== "all" && entry.dex.type1 !== typeVal && entry.dex.type2 !== typeVal) return false;

    const count = state.collection[entry.key] || 0;
    if (ownVal === "owned" && count <= 0) return false;
    if (ownVal === "missing" && count > 0) return false;
    if (ownVal === "upgrade" && !(count > 0 && canUpgradeCard(entry))) return false;
    if (ownVal === "dupes" && count <= 1) return false;
    return entryMatchesQuery(entry, parsed);
  });

  renderSearchUnderstood(parsed);
  return sortBinderEntries(list, collectionPrefs.sort, collectionPrefs.desc);
}

// Sens « naturel » de chaque tri (les stats : les plus fortes d'abord)
const COLL_SORT_DESC = { power: true, atq: true, def: true, pv: true, vit: true, rarity: true, level: true, count: true };

function sortBinderEntries(list, sort, reversed) {
  const desc = !!COLL_SORT_DESC[sort] !== !!reversed;
  const dir = desc ? -1 : 1;
  const byId = (a, b) => (a.dex.id - b.dex.id) || ((a.shiny ? 1 : 0) - (b.shiny ? 1 : 0));
  if (sort === "id") return reversed ? list.slice().sort((a, b) => -byId(a, b)) : list;

  // Calculé une seule fois par carte (plus rapide sur téléphone)
  const keyed = list.map(e => {
    let v;
    if (sort === "name") v = collNorm(e.dex.name);
    else if (sort === "rarity") v = collRarityRank(e.rarity);
    else if (sort === "type") v = TYPES_FR.indexOf(e.dex.type1) * 100 + (e.dex.type2 ? TYPES_FR.indexOf(e.dex.type2) + 1 : 0);
    else v = collStatOf(e, sort);
    return { e, v, owned: (state.collection[e.key] || 0) > 0 };
  });
  const statSort = sort !== "name" && sort !== "type" && sort !== "rarity";
  keyed.sort((a, b) => {
    // Pour les stats, les cartes possédées passent avant les manquantes
    if (statSort && a.owned !== b.owned) return a.owned ? -1 : 1;
    let c;
    if (typeof a.v === "string") c = a.v.localeCompare(b.v, "fr");
    else c = a.v - b.v;
    if (c !== 0) return c * dir;
    return byId(a.e, b.e);
  });
  return keyed.map(k => k.e);
}

// Petites étiquettes « ce que la recherche a compris »
function renderSearchUnderstood(parsed) {
  const box = document.getElementById("searchUnderstood");
  if (!box) return;
  if (!parsed || !parsed.labels.length) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  box.innerHTML = `<span class="su-label">Filtre :</span>` + parsed.labels.map(l => `<span class="su-chip">${escapeHTML(l)}</span>`).join("");
}

function updateSortDirButton() {
  const btn = document.getElementById("sortDirBtn");
  if (!btn) return;
  const desc = !!COLL_SORT_DESC[collectionPrefs.sort] !== collectionPrefs.desc;
  btn.textContent = desc ? "↓" : "↑";
  btn.title = desc ? "Ordre décroissant" : "Ordre croissant";
  btn.classList.toggle("is-set", collectionPrefs.desc);
}

// Progression de l'album affiché (Pokédex, Shiny ou Méga)
function renderBinderProgress() {
  const box = document.getElementById("binderProgressText");
  if (!box) return;
  const album = typeof binderAlbum === "string" ? binderAlbum : "pokedex";
  let n, total;
  if (album === "mega") { n = countOwnedMegas(); total = MEGA_TOTAL; }
  else {
    const end = album === "shiny" ? "_S" : "_N";
    n = Object.keys(state.collection).filter(k => k.endsWith(end) && state.collection[k] > 0).length;
    total = TOTAL_DEX;
  }
  const pct = total ? Math.floor(n / total * 100) : 0;
  box.innerHTML = `<span class="bd-prog-n"><b>${formatNumber(n)}</b> / ${formatNumber(total)}</span>`
    + `<span class="bd-prog-track"><i style="width:${(n / total * 100).toFixed(1)}%"></i></span><span class="bd-prog-p">${pct} %</span>`;
  box.dataset.album = album;
}

// Boutons du classeur : choix actif, filtres posés, bouton « Effacer »
function renderBinderFilterState() {
  const own = collectionSelectValue("ownedFilter");
  document.querySelectorAll("#binderOwnChips [data-own]").forEach(b => b.classList.toggle("active", b.dataset.own === own));
  let set = own !== "all";
  ["genFilter", "typeFilter", "rarityFilter", "sortSelect"].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const on = id === "sortSelect" ? el.value !== "id" : el.value !== "all";
    if (on) set = true;
    el.closest(".bd-pill")?.classList.toggle("is-set", on);
  });
  const q = (document.getElementById("searchInput") || {}).value || "";
  const clear = document.getElementById("binderClearBtn");
  if (clear) clear.hidden = !(set || q.trim());
}

// Barre « Tout améliorer / Revendre » sous les filtres
function renderAtelierBar(filteredCount) {
  const countEl = document.getElementById("binderCount");
  if (countEl && typeof filteredCount === "number") {
    countEl.textContent = `${formatNumber(filteredCount)} carte${filteredCount > 1 ? "s" : ""}`;
  }
  const up = planAutoUpgrade({ rarities: COLL_RARITIES, budget: state.coins });
  const upHint = document.getElementById("autoUpgradeHint");
  if (upHint) upHint.textContent = up.levels > 0 ? formatNumber(up.levels) : "";
  const upBtn = document.getElementById("autoUpgradeBtn");
  if (upBtn) upBtn.classList.toggle("has-work", up.levels > 0);

  let dupes = 0;
  for (const k of Object.keys(state.collection)) dupes += getSpareCopies(k);
  const sellHint = document.getElementById("sellHint");
  if (sellHint) sellHint.textContent = dupes > 0 ? formatNumber(dupes) : "";
  const sellBtn = document.getElementById("openSellBtn");
  if (sellBtn) sellBtn.classList.toggle("has-work", dupes > 0);
}

// ============================================================
// Amélioration automatique
// ============================================================
// Prépare la liste des améliorations sans rien changer.
// Ordre : cartes d'équipe / favorites d'abord, puis les plus rares,
// puis les plus fortes. Chaque carte monte le plus haut possible.
function planAutoUpgrade({ rarities, budget, teamOnly = false }) {
  const allowed = new Set(rarities);
  const prot = getProtectedKeys();
  const cards = [];
  for (const key of Object.keys(state.collection)) {
    if (!(state.collection[key] > 1)) continue;
    const card = cardKeyToCard(key);
    if (!card || !allowed.has(card.rarity)) continue;
    if (teamOnly && !prot.has(key)) continue;
    if (getCardLevel(key) >= MAX_CARD_LEVEL) continue;
    cards.push({ card, prot: prot.has(key), rank: collRarityRank(card.rarity), power: getCardPower(card) });
  }
  cards.sort((a, b) => (b.prot - a.prot) || (b.rank - a.rank) || (b.power - a.power) || (a.card.dex.id - b.card.dex.id));

  let coinsLeft = Math.max(0, Math.floor(budget));
  const steps = [];
  let levels = 0, coins = 0, copies = 0;
  for (const { card } of cards) {
    let lvl = getCardLevel(card.key);
    let spare = getSpareCopies(card.key);
    const from = lvl;
    let spentHere = 0, copiesHere = 0;
    while (lvl < MAX_CARD_LEVEL) {
      const needCopies = UPGRADE_COPIES[lvl];
      const needCoins = (RARITY_UPGRADE_COINS[card.rarity] || 20) * lvl;
      if (spare < needCopies || coinsLeft < needCoins) break;
      spare -= needCopies; coinsLeft -= needCoins;
      spentHere += needCoins; copiesHere += needCopies;
      lvl += 1;
    }
    if (lvl > from) {
      steps.push({ card, from, to: lvl, coins: spentHere, copies: copiesHere });
      levels += lvl - from; coins += spentHere; copies += copiesHere;
    }
  }
  return { steps, levels, coins, copies };
}

function applyAutoUpgrade(plan) {
  let done = 0;
  for (const step of plan.steps) {
    for (let lvl = step.from; lvl < step.to; lvl++) {
      const cost = getUpgradeCost(step.card);
      if (!cost || getSpareCopies(step.card.key) < cost.copies || state.coins < cost.coins) break;
      spendCoins(cost.coins);
      state.collection[step.card.key] -= cost.copies;
      state.cardLevels[step.card.key] = getCardLevel(step.card.key) + 1;
      done += 1;
    }
  }
  state.stats.upgrades = (Number(state.stats.upgrades) || 0) + done;
  saveState();
  return done;
}

// ============================================================
// Revente des doublons
// ============================================================
// Combien de doublons de cette carte on peut revendre avec ces options
function sellableCopies(key, { protect, keepNext, protectedKeys }) {
  let spare = getSpareCopies(key);
  if (spare <= 0) return 0;
  if (protect && protectedKeys.has(key)) return 0;
  if (keepNext) {
    const lvl = getCardLevel(key);
    if (lvl < MAX_CARD_LEVEL) spare -= Math.min(spare, UPGRADE_COPIES[lvl]);
  }
  return spare;
}

function planSale({ rarities, protect, keepNext }) {
  const allowed = new Set(rarities);
  const protectedKeys = getProtectedKeys();
  const byRarity = {};
  COLL_RARITIES.forEach(r => { byRarity[r] = { copies: 0, coins: 0, cards: 0 }; });
  const items = [];
  let copies = 0, coins = 0;
  for (const key of Object.keys(state.collection)) {
    const card = cardKeyToCard(key);
    if (!card) continue;
    const n = sellableCopies(key, { protect, keepNext, protectedKeys });
    if (n <= 0) continue;
    const value = n * getSellValue(card.rarity);
    const slot = byRarity[card.rarity];
    if (slot) { slot.copies += n; slot.coins += value; slot.cards += 1; }
    if (!allowed.has(card.rarity)) continue;
    items.push({ key, n, value });
    copies += n; coins += value;
  }
  return { items, copies, coins, byRarity };
}

function applySale(plan) {
  let gained = 0, sold = 0;
  for (const it of plan.items) {
    const card = cardKeyToCard(it.key);
    const n = Math.min(it.n, getSpareCopies(it.key));
    if (!card || n <= 0) continue;
    state.collection[it.key] -= n;
    gained += n * getSellValue(card.rarity);
    sold += n;
  }
  state.coins += gained;
  saveState();
  return { sold, gained };
}

// Revente depuis la fenêtre d'une carte
function sellCopiesOfCard(card, n) {
  const count = Math.min(n, getSpareCopies(card.key));
  if (count <= 0) return 0;
  const gained = count * getSellValue(card.rarity);
  state.collection[card.key] -= count;
  state.coins += gained;
  saveState();
  return gained;
}

// ============================================================
// Fenêtre « Atelier » (Améliorer / Revendre)
// ============================================================
function rarityChipsHTML(selected, counts, kind) {
  return COLL_RARITIES.map(r => {
    const c = counts[r] || 0;
    const on = selected.indexOf(r) !== -1;
    return `<button type="button" class="rar-chip${on ? " on" : ""}${c ? "" : " empty"}" data-rarity="${escapeHTML(r)}" aria-pressed="${on}" style="--dot:${COLL_RARITY_COLORS[r]}">
      <span class="rar-dot"></span><span class="rar-name">${escapeHTML(r)}</span><span class="rar-count">${c ? (kind === "sell" ? `${formatNumber(c)}` : `+${c}`) : "0"}</span>
    </button>`;
  }).join("");
}

function openAtelier(tab = "upgrade") {
  const box = document.createElement("div");
  box.className = "atelier";
  let current = tab;
  let close = null;

  const render = () => {
    box.innerHTML = `
      <div class="atelier-head">
        <span class="atelier-coins"><i class="coin" aria-hidden="true"></i> <strong>${formatNumber(state.coins)}</strong></span>
      </div>
      <div class="atelier-tabs" role="tablist">
        <button type="button" role="tab" class="atelier-tab${current === "upgrade" ? " active" : ""}" data-tab="upgrade" aria-selected="${current === "upgrade"}">▲ Améliorer</button>
        <button type="button" role="tab" class="atelier-tab${current === "sell" ? " active" : ""}" data-tab="sell" aria-selected="${current === "sell"}">Revendre</button>
      </div>
      <div class="atelier-body"></div>`;
    box.querySelectorAll(".atelier-tab").forEach(b => b.addEventListener("click", () => {
      current = b.dataset.tab; render();
    }));
    const body = box.querySelector(".atelier-body");
    if (current === "upgrade") renderUpgradePanel(body, render);
    else renderSellPanel(body, render);
  };

  render();
  close = openSheet({ title: "Atelier", content: box });
  return close;
}

function renderUpgradePanel(body, rerender) {
  const p = collectionPrefs;
  const budget = Math.floor(state.coins * p.upBudget);
  const plan = planAutoUpgrade({ rarities: p.upRarities, budget, teamOnly: p.upTeamOnly });
  // Niveaux possibles pour chaque rareté prise seule (pour guider le choix)
  const counts = {};
  COLL_RARITIES.forEach(r => { counts[r] = planAutoUpgrade({ rarities: [r], budget, teamOnly: p.upTeamOnly }).levels; });

  const preview = plan.steps.slice(0, 6).map(s => `
    <li><span class="ap-dot" style="--dot:${COLL_RARITY_COLORS[s.card.rarity]}"></span>
      <span class="ap-name">${escapeHTML(s.card.dex.name)}${s.card.shiny ? " ✨" : ""}</span>
      <span class="ap-lv">LV.${s.from} → <b>LV.${s.to}</b></span></li>`).join("");
  const more = plan.steps.length > 6 ? `<li class="ap-more">+ ${plan.steps.length - 6} autre${plan.steps.length - 6 > 1 ? "s" : ""} carte${plan.steps.length - 6 > 1 ? "s" : ""}</li>` : "";

  body.innerHTML = `
    <p class="atelier-intro">Monte toutes tes cartes d'un coup avec tes doublons. Ton équipe et tes favoris passent en premier, puis les cartes les plus rares.</p>
    <div class="atelier-label">Raretés à améliorer</div>
    <div class="rar-chips">${rarityChipsHTML(p.upRarities, counts, "up")}</div>
    <div class="atelier-quick">
      <button type="button" data-quick="all">Toutes</button>
      <button type="button" data-quick="rare">Rares et +</button>
      <button type="button" data-quick="none">Aucune</button>
    </div>
    <div class="atelier-label">Pièces à utiliser</div>
    <div class="seg-mini">
      <button type="button" data-budget="1" class="${p.upBudget === 1 ? "active" : ""}">Toutes</button>
      <button type="button" data-budget="0.5" class="${p.upBudget === 0.5 ? "active" : ""}">La moitié</button>
      <button type="button" data-budget="0.25" class="${p.upBudget === 0.25 ? "active" : ""}">Un quart</button>
    </div>
    <label class="atelier-toggle"><input type="checkbox" id="upTeamOnly" ${p.upTeamOnly ? "checked" : ""} /><span>Seulement mes équipes et favoris</span></label>
    <div class="atelier-summary ${plan.levels ? "" : "is-empty"}">
      ${plan.levels ? `
        <div class="as-big">+${plan.levels} niveau${plan.levels > 1 ? "x" : ""}</div>
        <div class="as-line">${plan.steps.length} carte${plan.steps.length > 1 ? "s" : ""} · ${formatNumber(plan.copies)} doublon${plan.copies > 1 ? "s" : ""} · <i class="coin" aria-hidden="true"></i> ${formatNumber(plan.coins)}</div>
        <ul class="atelier-preview">${preview}${more}</ul>`
      : `<div class="as-line">${state.coins <= 0 ? "Plus de pièces pour l'instant." : "Rien à améliorer avec ces réglages. Ouvre des boosters pour avoir des doublons !"}</div>`}
    </div>
    <button type="button" class="btn-primary btn-block" id="runAutoUpgradeBtn" ${plan.levels ? "" : "disabled"}>
      ${plan.levels ? `Tout améliorer (${formatNumber(plan.coins)} pièces)` : "Tout améliorer"}
    </button>`;

  body.querySelectorAll(".rar-chip").forEach(b => b.addEventListener("click", () => {
    const r = b.dataset.rarity;
    const i = p.upRarities.indexOf(r);
    if (i === -1) p.upRarities.push(r); else p.upRarities.splice(i, 1);
    saveCollectionPrefs(); rerender();
  }));
  body.querySelectorAll("[data-quick]").forEach(b => b.addEventListener("click", () => {
    const q = b.dataset.quick;
    p.upRarities = q === "all" ? COLL_RARITIES.slice() : q === "none" ? [] : COLL_RARITIES.filter(r => r !== "Commune" && r !== "Peu commune");
    saveCollectionPrefs(); rerender();
  }));
  body.querySelectorAll("[data-budget]").forEach(b => b.addEventListener("click", () => {
    p.upBudget = Number(b.dataset.budget);
    saveCollectionPrefs(); rerender();
  }));
  body.querySelector("#upTeamOnly").addEventListener("change", e => {
    p.upTeamOnly = e.target.checked;
    saveCollectionPrefs(); rerender();
  });
  body.querySelector("#runAutoUpgradeBtn").addEventListener("click", () => {
    const fresh = planAutoUpgrade({ rarities: p.upRarities, budget: Math.floor(state.coins * p.upBudget), teamOnly: p.upTeamOnly });
    if (!fresh.levels) return;
    const done = applyAutoUpgrade(fresh);
    renderAll();
    rerender();
    const box = body.closest(".atelier");
    if (box) { box.classList.remove("flash-up"); void box.offsetWidth; box.classList.add("flash-up"); }
    showToast(`⬆️ ${done} niveau${done > 1 ? "x" : ""} gagné${done > 1 ? "s" : ""} sur ${fresh.steps.length} carte${fresh.steps.length > 1 ? "s" : ""} !`);
  });
}

function renderSellPanel(body, rerender) {
  const p = collectionPrefs;
  const plan = planSale({ rarities: p.sellRarities, protect: p.sellProtect, keepNext: p.sellKeepNext });
  const counts = {};
  COLL_RARITIES.forEach(r => { counts[r] = plan.byRarity[r].copies; });
  const values = COLL_RARITIES.map(r => `<span><i style="--dot:${COLL_RARITY_COLORS[r]}"></i>${escapeHTML(r)} <b>${SELL_VALUE[r]}</b></span>`).join("");

  body.innerHTML = `
    <p class="atelier-intro">Revends les doublons qui ne te servent pas. Tu gardes <b>toujours 1 exemplaire</b> de chaque carte.</p>
    <div class="atelier-label">Raretés à revendre</div>
    <div class="rar-chips">${rarityChipsHTML(p.sellRarities, counts, "sell")}</div>
    <div class="atelier-quick">
      <button type="button" data-quick="low">Communes et peu communes</button>
      <button type="button" data-quick="all">Toutes</button>
      <button type="button" data-quick="none">Aucune</button>
    </div>
    <label class="atelier-toggle"><input type="checkbox" id="sellProtect" ${p.sellProtect ? "checked" : ""} /><span>Garder les doublons de mes équipes et favoris</span></label>
    <label class="atelier-toggle"><input type="checkbox" id="sellKeepNext" ${p.sellKeepNext ? "checked" : ""} /><span>Garder assez de doublons pour le prochain niveau</span></label>
    <div class="atelier-summary sell ${plan.copies ? "" : "is-empty"}">
      ${plan.copies ? `
        <div class="as-big">+${formatNumber(plan.coins)} <i class="coin" aria-hidden="true"></i></div>
        <div class="as-line">${formatNumber(plan.copies)} doublon${plan.copies > 1 ? "s" : ""} revendu${plan.copies > 1 ? "s" : ""} (${plan.items.length} carte${plan.items.length > 1 ? "s" : ""})</div>`
      : `<div class="as-line">Aucun doublon à revendre avec ces réglages.</div>`}
    </div>
    <button type="button" class="btn-primary btn-block" id="runSellBtn" ${plan.copies ? "" : "disabled"}>
      ${plan.copies ? `Revendre ${formatNumber(plan.copies)} doublon${plan.copies > 1 ? "s" : ""}` : "Revendre"}
    </button>
    <details class="sell-values"><summary>Prix de rachat d'un doublon</summary><div>${values}</div></details>`;

  body.querySelectorAll(".rar-chip").forEach(b => b.addEventListener("click", () => {
    const r = b.dataset.rarity;
    const i = p.sellRarities.indexOf(r);
    if (i === -1) p.sellRarities.push(r); else p.sellRarities.splice(i, 1);
    saveCollectionPrefs(); rerender();
  }));
  body.querySelectorAll("[data-quick]").forEach(b => b.addEventListener("click", () => {
    const q = b.dataset.quick;
    p.sellRarities = q === "all" ? COLL_RARITIES.slice() : q === "none" ? [] : ["Commune", "Peu commune"];
    saveCollectionPrefs(); rerender();
  }));
  body.querySelector("#sellProtect").addEventListener("change", e => { p.sellProtect = e.target.checked; saveCollectionPrefs(); rerender(); });
  body.querySelector("#sellKeepNext").addEventListener("change", e => { p.sellKeepNext = e.target.checked; saveCollectionPrefs(); rerender(); });
  body.querySelector("#runSellBtn").addEventListener("click", async () => {
    const fresh = planSale({ rarities: p.sellRarities, protect: p.sellProtect, keepNext: p.sellKeepNext });
    if (!fresh.copies) return;
    const rare = fresh.items.some(it => { const c = cardKeyToCard(it.key); return c && collRarityRank(c.rarity) >= collRarityRank("Ultra Rare"); });
    const ok = await askConfirm(
      `Revendre ${formatNumber(fresh.copies)} doublon${fresh.copies > 1 ? "s" : ""} pour ${formatNumber(fresh.coins)} pièces ?` +
      (rare ? " Attention : il y a des cartes rares dedans, elles pourraient servir à les améliorer." : ""),
      { confirmLabel: `Revendre (+${formatNumber(fresh.coins)} pièces)`, danger: rare });
    if (!ok) return;
    const res = applySale(fresh);
    renderAll();
    rerender();
    showToast(`${formatNumber(res.sold)} doublon${res.sold > 1 ? "s" : ""} revendu${res.sold > 1 ? "s" : ""} : +${formatNumber(res.gained)} pièces !`);
  });
}

// ---------- Bloc « Revendre » dans la fenêtre d'une carte ----------
function cardSellHTML(card) {
  const spare = getSpareCopies(card.key);
  if (spare <= 0) return "";
  const v = getSellValue(card.rarity);
  return `
    <div class="sell-box">
      <div class="sell-box-head"><span>Revendre</span><small>${formatNumber(spare)} doublon${spare > 1 ? "s" : ""} • ${v} pièce${v > 1 ? "s" : ""} l'unité</small></div>
      <div class="sell-box-actions">
        <button type="button" class="btn-secondary" id="sellOneBtn">1 doublon (+${v})</button>
        ${spare > 1 ? `<button type="button" class="btn-secondary" id="sellAllBtn">Les ${formatNumber(spare)} (+${formatNumber(spare * v)})</button>` : ""}
      </div>
    </div>`;
}

function bindCardSell(card, cardObj) {
  const refresh = () => {
    renderAll();
    openCardModal(cardObj, state.collection[card.key] || 0);
  };
  const one = document.getElementById("sellOneBtn");
  if (one) one.addEventListener("click", () => {
    const g = sellCopiesOfCard(card, 1);
    if (g) { showToast(`+${g} pièces`); refresh(); }
  });
  const all = document.getElementById("sellAllBtn");
  if (all) all.addEventListener("click", async () => {
    const spare = getSpareCopies(card.key);
    const ok = await askConfirm(`Revendre les ${spare} doublons de ${card.dex.name} ? Tu gardes 1 exemplaire.`, { confirmLabel: `Revendre (+${formatNumber(spare * getSellValue(card.rarity))} pièces)` });
    if (!ok) return;
    const g = sellCopiesOfCard(card, spare);
    if (g) { showToast(`+${formatNumber(g)} pièces`); refresh(); }
  });
}

// ============================================================
// Branchements
// ============================================================
(function initCollectionUI() {
  const typeSel = document.getElementById("typeFilter");
  if (typeSel && typeSel.options.length <= 1) {
    TYPES_FR.forEach(t => {
      const o = document.createElement("option");
      o.value = t; o.textContent = t;
      typeSel.appendChild(o);
    });
  }

  const sortSel = document.getElementById("sortSelect");
  if (sortSel) {
    if (Array.from(sortSel.options).some(o => o.value === collectionPrefs.sort)) sortSel.value = collectionPrefs.sort;
    else collectionPrefs.sort = "id";
    sortSel.addEventListener("change", () => {
      collectionPrefs.sort = sortSel.value;
      collectionPrefs.desc = false;
      saveCollectionPrefs();
      updateSortDirButton();
      state.binderPage = 0;
      renderBinder();
    });
  }
  const dirBtn = document.getElementById("sortDirBtn");
  if (dirBtn) dirBtn.addEventListener("click", () => {
    collectionPrefs.desc = !collectionPrefs.desc;
    saveCollectionPrefs();
    updateSortDirButton();
    state.binderPage = 0;
    renderBinder();
  });
  updateSortDirButton();

  ["rarityFilter", "typeFilter"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", () => { state.binderPage = 0; renderBinder(); });
  });

  // Aide de la recherche
  const helpBtn = document.getElementById("searchHelpBtn");
  const help = document.getElementById("searchHelp");
  if (helpBtn && help) {
    helpBtn.addEventListener("click", e => {
      e.preventDefault();
      help.hidden = !help.hidden;
      helpBtn.setAttribute("aria-expanded", String(!help.hidden));
      helpBtn.classList.toggle("active", !help.hidden);
    });
    help.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => {
      const input = document.getElementById("searchInput");
      input.value = b.dataset.q;
      state.binderPage = 0;
      renderBinder();
    }));
  }

  // Filtres repliables + taille des cartes (2 ou 3 par ligne sur téléphone)
  const filtersBtn = document.getElementById("binderFiltersBtn");
  const filtersBox = document.getElementById("binderFilters");
  const applyFiltersOpen = () => {
    if (!filtersBtn || !filtersBox) return;
    filtersBox.hidden = !collectionPrefs.filtersOpen;
    filtersBtn.setAttribute("aria-expanded", String(collectionPrefs.filtersOpen));
    filtersBtn.classList.toggle("active", collectionPrefs.filtersOpen);
  };
  if (filtersBtn) filtersBtn.addEventListener("click", () => {
    collectionPrefs.filtersOpen = !collectionPrefs.filtersOpen;
    saveCollectionPrefs();
    applyFiltersOpen();
  });
  applyFiltersOpen();
  const densityBtn = document.getElementById("binderDensityBtn");
  const applyDensity = () => {
    const grid = document.getElementById("binderGrid");
    if (grid) grid.classList.toggle("is-dense", collectionPrefs.dense);
    if (densityBtn) densityBtn.innerHTML = collectionPrefs.dense
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="9.5" y="3" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="3" y="9.5" width="5" height="5" rx="1"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><rect x="16" y="9.5" width="5" height="5" rx="1"/><rect x="3" y="16" width="5" height="5" rx="1"/><rect x="9.5" y="16" width="5" height="5" rx="1"/><rect x="16" y="16" width="5" height="5" rx="1"/></svg>';
    if (densityBtn) densityBtn.setAttribute("aria-label", collectionPrefs.dense ? "Cartes plus grandes" : "Cartes plus petites");
  };
  if (densityBtn) densityBtn.addEventListener("click", () => {
    collectionPrefs.dense = !collectionPrefs.dense;
    saveCollectionPrefs();
    applyDensity();
  });
  applyDensity();

  // Le sens du tri n'est plus réglable : chaque tri a son sens naturel
  collectionPrefs.desc = false;

  // Toutes / Mes cartes / Manquantes / À améliorer / Doublons
  const ownSel = document.getElementById("ownedFilter");
  document.querySelectorAll("#binderOwnChips [data-own]").forEach(b => b.addEventListener("click", () => {
    if (!ownSel) return;
    ownSel.value = b.dataset.own;
    renderBinder();
  }));
  const clearBtn = document.getElementById("binderClearBtn");
  if (clearBtn) clearBtn.addEventListener("click", () => {
    ["genFilter", "typeFilter", "rarityFilter", "ownedFilter"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = "all";
    });
    const input = document.getElementById("searchInput");
    if (input) input.value = "";
    if (sortSel) sortSel.value = "id";
    collectionPrefs.sort = "id";
    saveCollectionPrefs();
    renderBinder();
  });

  const autoBtn = document.getElementById("autoUpgradeBtn");
  if (autoBtn) autoBtn.addEventListener("click", () => openAtelier("upgrade"));
  const sellBtn = document.getElementById("openSellBtn");
  if (sellBtn) sellBtn.addEventListener("click", () => openAtelier("sell"));
  const shopSell = document.getElementById("goSellBtn");
  if (shopSell) shopSell.addEventListener("click", () => openAtelier("sell"));
})();
