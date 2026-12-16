// ============================================================
// Stellaire TCG — Classeur « pochettes »
// 3 albums (Pokédex = cartes normales, Shiny, Méga). Les cartes sont rangées
// dans des pages de 9 pochettes, région par région ; on tourne les pages
// (glisser, flèches, clavier). L'écran tient en entier : rien ne défile.
// Le tri et la recherche avancée sont dans js/collection.js (filterAndSortBinder).
// ============================================================

let binderAlbum = "pokedex"; // "pokedex" | "shiny" | "mega"
function isMegaAlbum() { return binderAlbum === "mega"; }

// 9 pochettes par page (3 × 3). Sur ordinateur, le classeur est ouvert : deux pages
// côte à côte, donc 18 pochettes à chaque fois (css/bureau.css).
const BX_DESK = matchMedia("(min-width: 1024px)");
const bxSpread = () => BX_DESK.matches;
const bxPer = () => bxSpread() ? 18 : 9;
const bxCols = () => 3;
// items : les cartes dans l'ordre ; pages : { title, range, k, n, from, to } ; page : la page affichée
let bx = { items: [], pages: [], page: 0, sig: "", regions: [] };

const bxEl = id => document.getElementById(id);
const bxSearch = () => ((bxEl("searchInput") || {}).value || "").trim();
const bxPad = n => String(n).padStart(3, "0");

const BX_SORTS = [
  ["id", "N° du Pokédex"], ["rarity", "Les plus rares"], ["power", "Les plus fortes"],
  ["level", "Niveau"], ["count", "Exemplaires"], ["name", "Nom"],
  ["pv", "PV"], ["atq", "Attaque"], ["def", "Défense"], ["vit", "Vitesse"]
];
const BX_OWN = [["all", "Toutes"], ["owned", "Mes cartes"], ["missing", "Manquantes"], ["upgrade", "À améliorer"], ["dupes", "Doublons"]];
const BX_RARITIES = {
  pokedex: [["Commune", "#c98a5a"], ["Peu commune", "#8fd6b4"], ["Rare", "#6fb8ff"], ["Ultra Rare", "#c48cff"], ["Légendaire", "#ffd45a"], ["Mythique", "#ff8fd0"]],
  shiny: [["Shiny R", "#bfe9ff"], ["Shiny SR", "#ffd1f0"], ["Shiny UR", "#d9c8ff"], ["Shiny Stellaire", "#fff1c4"]]
};
const PC_ICON_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

function bxTypeColor(t) {
  if (TYPE_GLOW_COLORS[t]) return TYPE_GLOW_COLORS[t];
  return (typeof TYPE_STYLE !== "undefined" && TYPE_STYLE[t]) ? TYPE_STYLE[t][1] : "#9fb3d1";
}
function bxRegionName(gen) {
  const r = (typeof REGIONS !== "undefined" ? REGIONS : []).find(x => x.gen === Number(gen));
  return r ? r.name : `Génération ${gen}`;
}

// ---------- Comptes ----------
function bxOwnedCount(end) {
  let n = 0;
  for (const k in state.collection) if (state.collection[k] > 0 && k.endsWith(end)) n++;
  return n;
}

// Cartes possédées / total de chaque région, pour l'album affiché
function bxRegionStats() {
  const end = binderAlbum === "shiny" ? "_S" : "_N";
  const stats = [];
  for (let g = 1; g <= 9; g++) stats.push({ gen: g, name: bxRegionName(g), n: 0, total: 0 });
  for (const d of DEX) {
    const s = stats[d.gen - 1];
    if (!s) continue;
    s.total++;
    if ((state.collection[`${d.id}${end}`] || 0) > 0) s.n++;
  }
  return stats;
}

// Nombre de cartes de chaque album, sur les onglets (appelé aussi par renderStats, js/ui.js)
function renderBinderProgress() {
  const setText = (id, v) => { const el = bxEl(id); if (el) el.textContent = v; };
  setText("bxCountDex", formatNumber(bxOwnedCount("_N")));
  setText("bxCountShiny", formatNumber(bxOwnedCount("_S")));
  setText("bxCountMega", formatNumber(typeof countOwnedMegas === "function" ? countOwnedMegas() : 0));
}

function bxFilterCount() {
  let n = 0;
  if (binderFilter.ownedFilter !== "all") n++;
  if (!isMegaAlbum()) {
    if (binderFilter.genFilter !== "all") n++;
    if (binderFilter.typeFilter !== "all") n++;
    if (binderFilter.rarityFilter !== "all") n++;
    if (collectionPrefs.sort !== "id") n++;
  }
  return n;
}

function bxClearAll() {
  Object.assign(binderFilter, { genFilter: "all", typeFilter: "all", rarityFilter: "all", ownedFilter: "all" });
  collectionPrefs.sort = "id";
  saveCollectionPrefs();
  const input = bxEl("searchInput");
  if (input) input.value = "";
  bxCloseSearch();
  renderBinder();
}

// Referme le champ de recherche (vide)
function bxCloseSearch() {
  const box = bxEl("bxSearchBox");
  const btn = bxEl("bxSearchBtn");
  if (box) box.hidden = true;
  if (btn) { btn.setAttribute("aria-expanded", "false"); btn.classList.remove("on"); }
}

// ---------- Les pages ----------
function bxBuildPages(items, grouped) {
  const pages = [];
  const push = (from, to, title, k, n) => {
    let range = "";
    const a = items[from], b = items[to - 1];
    if (a.mega) range = `${a.mega.code} – ${b.mega.code}`;
    else if (grouped) range = `${bxPad(a.dex.id)} – ${bxPad(b.dex.id)}`;
    pages.push({ from, to, title, range, k, n, gen: grouped ? a.dex.gen : 0 });
  };
  if (grouped) {
    let i = 0;
    while (i < items.length) {
      const gen = items[i].dex.gen;
      let j = i;
      while (j < items.length && items[j].dex.gen === gen) j++;
      const n = Math.ceil((j - i) / bxPer());
      for (let k = 0; k < n; k++) {
        const from = i + k * bxPer();
        push(from, Math.min(j, from + bxPer()), bxRegionName(gen), k + 1, n);
      }
      i = j;
    }
  } else {
    let title = "Méga";
    if (bxSearch()) title = "Recherche";
    else if (!isMegaAlbum()) title = (BX_SORTS.find(s => s[0] === collectionPrefs.sort) || ["", "Cartes"])[1];
    const n = Math.ceil(items.length / bxPer());
    for (let k = 0; k < n; k++) {
      const from = k * bxPer();
      push(from, Math.min(items.length, from + bxPer()), title, k + 1, n);
    }
  }
  return pages;
}

function bxPageOf(i) {
  const p = bx.pages.findIndex(pg => i >= pg.from && i < pg.to);
  return p < 0 ? 0 : p;
}

// ---------- Rendu ----------
function renderBinder() {
  renderBinderProgress();
  const view = bxEl("view-binder");
  if (!view) return;
  view.dataset.album = binderAlbum;
  view.classList.toggle("album-mega", isMegaAlbum());
  const q = bxSearch();

  let items, grouped = false;
  if (isMegaAlbum()) {
    const own = binderFilter.ownedFilter;
    items = MEGA_CARDS.filter(m => {
      if (!megaMatchesSearch(m, q)) return false;
      const n = megaOwned(m.code);
      if (own === "owned") return n > 0;
      if (own === "missing") return n <= 0;
      return true;
    }).map(m => ({ mega: m }));
  } else {
    items = getFilteredBinderEntries();
    grouped = collectionPrefs.sort === "id" && !q;
  }

  bx.regions = isMegaAlbum() ? [] : bxRegionStats();
  const sig = [binderAlbum, q, collectionPrefs.sort,
    binderFilter.genFilter, binderFilter.ownedFilter, binderFilter.rarityFilter, binderFilter.typeFilter].join("|");
  const keep = sig === bx.sig ? bx.page : 0;
  bx.items = items;
  bx.pages = items.length ? bxBuildPages(items, grouped) : [];
  bx.page = Math.min(keep, Math.max(0, bx.pages.length - 1));
  bx.sig = sig;

  const fc = bxEl("bxFilterCount");
  const nf = bxFilterCount();
  if (fc) { fc.textContent = nf; fc.hidden = !nf; }
  const search = bxEl("searchInput");
  if (search) search.placeholder = isMegaAlbum() ? "Chercher une Méga" : "Chercher un Pokémon, un type…";
  const clear = bxEl("bxSearchClear");
  if (clear) clear.hidden = !q;
  const empty = bxEl("bxEmpty");
  if (empty) empty.hidden = items.length > 0;

  if (typeof renderAtelierBar === "function") renderAtelierBar();
  bxPaintPage(0);
  pcFit(); // après le titre de la page : la place restante dépend de lui
}

// Dessine la page affichée ; dir = -1 / 1 pour la faire glisser depuis le côté
function bxPaintPage(dir) {
  const grid = bxEl("binderGrid");
  const head = bxEl("pcHead");
  const pg = bx.pages[bx.page];
  if (!grid || !head) return;

  grid.innerHTML = "";
  grid.hidden = !pg;
  const spread = bxSpread();
  grid.classList.toggle("is-spread", spread);
  const book = bxEl("pcBook");
  if (book) {
    book.classList.toggle("is-spread", spread);
    if (spread && !book.querySelector(".pc-spine")) book.insertAdjacentHTML("afterbegin", '<i class="pc-spine" aria-hidden="true"></i>');
  }
  if (pg) {
    // Ordinateur : deux pages (9 + 9) ; téléphone : une seule
    const leaves = spread ? [0, 1].map(() => {
      const leaf = document.createElement("div");
      leaf.className = "pc-leaf";
      grid.appendChild(leaf);
      return leaf;
    }) : [grid];
    for (let i = pg.from; i < pg.to; i++) {
      const sleeve = document.createElement("div");
      sleeve.className = "pc-sleeve";
      const el = bxBuild(bx.items[i]);
      el.dataset.bxi = i;
      // La page est à l'écran : ses images se chargent tout de suite, pas « quand elles seront visibles »
      el.querySelectorAll("img").forEach(img => { img.loading = "eager"; });
      sleeve.appendChild(el);
      leaves[spread && i - pg.from >= 9 ? 1 : 0].appendChild(sleeve);
    }
    for (let i = pg.to - pg.from; i < bxPer(); i++) {
      leaves[spread && i >= 9 ? 1 : 0].insertAdjacentHTML("beforeend", '<div class="pc-sleeve is-blank" aria-hidden="true"></div>');
    }
    grid.classList.remove("pc-in-l", "pc-in-r");
    if (dir) { void grid.offsetWidth; grid.classList.add(dir > 0 ? "pc-in-r" : "pc-in-l"); }
  }

  // Titre de la page : région (ou tri / recherche), numéros, cartes possédées sur la page
  if (pg) {
    let own = 0;
    for (let i = pg.from; i < pg.to; i++) {
      const it = bx.items[i];
      if (it.mega ? megaOwned(it.mega.code) > 0 : (state.collection[it.key] || 0) > 0) own++;
    }
    const canJump = pg.gen && bx.pages.some(p => p.gen !== pg.gen);
    head.disabled = !canJump;
    head.innerHTML = `<span class="pc-head-l"><small>Page ${pg.k} / ${pg.n}</small>`
      + `<b>${escapeHTML(pg.title)}${pg.range ? ` <span>${escapeHTML(pg.range)}</span>` : ""}${canJump ? PC_ICON_DOWN : ""}</b></span>`
      + `<span class="pc-own${own === pg.to - pg.from ? " is-full" : ""}">${own} / ${pg.to - pg.from}</span>`;
    head.setAttribute("aria-label", canJump ? `${pg.title}, page ${pg.k} sur ${pg.n} : changer de région` : `${pg.title}, page ${pg.k} sur ${pg.n}`);
  } else {
    head.disabled = true;
    head.innerHTML = "";
  }

  // Points : où l'on est dans la région (7 au plus)
  const dots = bxEl("pcDots");
  if (dots) {
    const n = pg ? Math.min(7, pg.n) : 0;
    const at = pg ? (pg.n <= 7 ? pg.k - 1 : Math.round((pg.k - 1) / (pg.n - 1) * 6)) : -1;
    dots.innerHTML = Array.from({ length: n }, (_, i) => `<i${i === at ? ' class="on"' : ""}></i>`).join("");
  }
  const prev = bxEl("pcPrev"), next = bxEl("pcNext");
  if (prev) prev.disabled = bx.page <= 0;
  if (next) next.disabled = bx.page >= bx.pages.length - 1;
  const nav = document.querySelector("#pcFoot .pc-nav");
  if (nav) nav.style.visibility = bx.pages.length > 1 ? "" : "hidden";
  bxPrefetch();
}

// ---------- Images chargées à l'avance : les 2 pages suivantes et la précédente ----------
const bxFetched = new Set();
function bxImageOf(it) {
  if (it.mega) return "";
  if ((state.collection[it.key] || 0) > 0) return getSpriteThumbUrl(it.dex.id, it.shiny);
  return getSmallSprite(it.dex.id, false);
}
function bxWarm(urls) {
  for (const url of urls) {
    if (!url || bxFetched.has(url)) continue;
    bxFetched.add(url);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
  }
}
function bxPrefetch() {
  const run = () => {
    const urls = [];
    for (const p of [bx.page + 1, bx.page + 2, bx.page - 1]) {
      const pg = bx.pages[p];
      if (pg) for (let i = pg.from; i < pg.to; i++) urls.push(bxImageOf(bx.items[i]));
    }
    bxWarm(urls);
  };
  if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 600 });
  else setTimeout(run, 120);
}

// Au lancement du jeu, en douce : la première page du Pokédex est prête avant d'ouvrir le Classeur
window.addEventListener("load", () => setTimeout(() => {
  if (typeof DEX === "undefined" || !state || !state.collection) return;
  bxWarm(DEX.slice(0, 18).map(d => bxImageOf({ dex: d, shiny: false, key: `${d.id}_N` })));
}, 2500));

function bxGo(p) {
  if (p < 0 || p >= bx.pages.length || p === bx.page) return false;
  const dir = p > bx.page ? 1 : -1;
  bx.page = p;
  bxPaintPage(dir);
  return true;
}

function bxBuild(it) {
  if (it.mega) {
    const n = megaOwned(it.mega.code);
    return buildMegaCardElement(megaCardObj(it.mega), { ownedCount: n, locked: n <= 0 });
  }
  const count = state.collection[it.key] || 0;
  if (count > 0) return buildCardElement(it, { ownedCount: count, locked: false });
  return bxSlot(it);
}

// Carte manquante : une pochette vide avec l'ombre du Pokémon, son numéro et son nom
function bxSlot(it) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "bx-slot" + (it.shiny ? " is-shiny" : "");
  b.setAttribute("aria-label", `${it.dex.name} : carte manquante`);
  b.innerHTML = `<span class="bx-slot-n">${bxPad(it.dex.id)}</span><span class="bx-slot-art"><img src="${getSmallSprite(it.dex.id, false)}" alt="" decoding="async" /></span><span class="bx-slot-name">${escapeHTML(it.dex.name)}</span>`;
  b.addEventListener("click", () => openCardModal(it, 0));
  return b;
}

// ---------- Taille : l'écran entier, les pochettes aussi grandes que possible ----------
function pcFit() {
  const root = bxEl("pcRoot");
  if (!root || !root.offsetParent) return;
  if (typeof jFit === "function") jFit(root);
  const book = bxEl("pcBook");
  if (!book) return;
  const cs = getComputedStyle(book);
  // La largeur vient de la page entière : le classeur se resserre ensuite autour des pochettes
  const bleed = parseFloat(getComputedStyle(root).getPropertyValue("--bleed")) || 0;
  const w = root.clientWidth + 2 * bleed - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h = book.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const gap = 4, pad = 4; // écart entre pochettes, bord de la pochette autour de la carte
  const n = bxCols();
  // Ordinateur : 2 pages de 3 colonnes, séparées par la reliure
  const spine = bxSpread() ? Math.round(Math.max(36, Math.min(56, w * 0.035))) : 0;
  const cols = bxSpread() ? 2 * n : n;
  const byW = (w - spine - (cols - (bxSpread() ? 2 : 1)) * gap) / cols;
  const byH = ((h - (n - 1) * gap) / n - pad) / 1.4 + pad;
  root.style.setProperty("--cols", cols);
  root.style.setProperty("--spine", `${spine}px`);
  root.style.setProperty("--sw", `${Math.max(40, Math.floor(Math.min(byW, byH)))}px`);
}

window.addEventListener("resize", () => { if (isTabActive("binder")) pcFit(); });
// Passage téléphone ↔ ordinateur : les pages n'ont plus la même taille (9 ou 18), on les refait
// en restant sur la même carte.
BX_DESK.addEventListener("change", () => {
  if (!bx.items.length) return;
  const first = (bx.pages[bx.page] || {}).from || 0;
  bx.pages = bxBuildPages(bx.items, bx.pages.some(p => p.gen));
  bx.page = bxPageOf(first);
  bxPaintPage(0);
  pcFit();
});

// ---------- Choisir une région ----------
function bxOpenRegions() {
  if (isMegaAlbum()) return;
  const box = document.createElement("div");
  box.className = "pc-regions";
  const firstOf = gen => bx.pages.findIndex(p => p.gen === gen);
  const cur = (bx.pages[bx.page] || {}).gen;
  box.innerHTML = bx.regions.map(r => {
    const at = firstOf(r.gen);
    const pct = r.total ? r.n / r.total * 100 : 0;
    return `<button type="button" data-p="${at}"${at < 0 ? " disabled" : ""}${r.gen === cur ? ' class="on"' : ""}>`
      + `<span class="pc-reg-name">${escapeHTML(r.name)}</span>`
      + `<span class="pc-reg-n">${r.n === r.total ? '<b class="pc-reg-done">✓</b>' : ""}${r.n} / ${r.total}</span>`
      + `<span class="pc-reg-bar"><i style="width:${pct.toFixed(1)}%"></i></span></button>`;
  }).join("");
  const close = openSheet({ title: "Régions", content: box });
  box.addEventListener("click", e => {
    const b = e.target.closest("button[data-p]");
    if (!b || b.disabled) return;
    const p = Number(b.dataset.p);
    close();
    if (p !== bx.page) { bx.page = p; bxPaintPage(0); }
  });
}

// ---------- Améliorer / Recycler ----------
function bxOpenMore() {
  const up = planAutoUpgrade({ rarities: COLL_RARITIES, budget: state.coins });
  let dupes = 0;
  for (const k of Object.keys(state.collection)) dupes += getSpareCopies(k);
  const box = document.createElement("div");
  box.className = "pc-more";
  box.innerHTML = `
    <button type="button" data-a="upgrade"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6 11l6-6 6 6"/></svg><span>Améliorer</span>${up.levels > 0 ? `<b>${formatNumber(up.levels)}</b>` : ""}</button>
    <button type="button" data-a="sell">${essenceIcon("violette")}<span>Recycler</span>${dupes > 0 ? `<b>${formatNumber(dupes)}</b>` : ""}</button>
    ${essenceRowHTML()}`;
  const close = openSheet({ title: "Doublons", content: box });
  box.addEventListener("click", e => {
    const b = e.target.closest("button[data-a]");
    if (!b) return;
    close();
    setTimeout(() => openAtelier(b.dataset.a), 230);
  });
}

// ---------- Fiche « Filtres et tri » ----------
function bxOpenFilters() {
  const box = document.createElement("div");
  box.className = "bx-sheet";
  const chip = (group, value, label, on) =>
    `<button type="button" class="bx-chip${on ? " on" : ""}" data-g="${group}" data-v="${escapeHTML(value)}">${label}</button>`;
  const paint = () => {
    const mega = isMegaAlbum();
    const rar = BX_RARITIES[binderAlbum] || BX_RARITIES.pokedex;
    const own = mega ? BX_OWN.slice(0, 3) : BX_OWN;
    const count = bx.items.length;
    box.innerHTML = `
      <section><h3>Afficher</h3><div class="bx-chips">
        ${own.map(([v, l]) => chip("ownedFilter", v, mega && v === "owned" ? "Mes Méga" : l, binderFilter.ownedFilter === v)).join("")}
      </div></section>
      ${mega ? "" : `
      <section><h3>Trier par</h3><div class="bx-chips">
        ${BX_SORTS.slice(0, 6).map(([v, l]) => chip("sort", v, l, collectionPrefs.sort === v)).join("")}
      </div><div class="bx-chips bx-chips-sm">
        ${BX_SORTS.slice(6).map(([v, l]) => chip("sort", v, l, collectionPrefs.sort === v)).join("")}
      </div></section>
      <section><h3>Rareté</h3><div class="bx-chips">
        ${rar.map(([r, c]) => chip("rarityFilter", r, `<i style="--c:${c}"></i>${escapeHTML(r)}`, binderFilter.rarityFilter === r)).join("")}
      </div></section>
      <section><h3>Type</h3><div class="bx-chips">
        ${TYPES_FR.slice().sort((a, b) => a.localeCompare(b, "fr")).map(t => chip("typeFilter", t, `<i style="--c:${bxTypeColor(t)}"></i>${escapeHTML(t)}`, binderFilter.typeFilter === t)).join("")}
      </div></section>
      <section><h3>Région</h3><div class="bx-chips">
        ${bx.regions.map(r => chip("genFilter", String(r.gen), `${escapeHTML(r.name)}<small>${r.n}/${r.total}</small>`, binderFilter.genFilter === String(r.gen))).join("")}
      </div></section>`}
      <footer class="bx-sheet-foot">
        <button type="button" class="bx-sheet-clear" data-act="clear">Tout effacer</button>
        <button type="button" class="bx-sheet-go" data-act="go">${count ? `Voir ${formatNumber(count)} carte${count > 1 ? "s" : ""}` : "Aucune carte"}</button>
      </footer>`;
  };
  paint();
  const close = openSheet({ title: "Filtres et tri", content: box });
  box.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.act === "go") { close(); return; }
    if (b.dataset.act === "clear") {
      Object.assign(binderFilter, { genFilter: "all", typeFilter: "all", rarityFilter: "all", ownedFilter: "all" });
      collectionPrefs.sort = "id";
      saveCollectionPrefs();
    } else if (b.dataset.g === "sort") {
      collectionPrefs.sort = b.dataset.v;
      saveCollectionPrefs();
    } else if (b.dataset.g === "ownedFilter") {
      binderFilter.ownedFilter = b.dataset.v;
    } else if (b.dataset.g) {
      binderFilter[b.dataset.g] = binderFilter[b.dataset.g] === b.dataset.v ? "all" : b.dataset.v;
    } else return;
    const scroll = box.closest(".sheet-content");
    const y = scroll ? scroll.scrollTop : 0;
    renderBinder();
    paint();
    if (scroll) scroll.scrollTop = y;
  });
}

// ---------- Fiche d'une carte : passer à la carte voisine (flèches, glisser, clavier) ----------
let bxNav = { on: false, i: -1 };

function bxNavOpen(i) {
  const it = bx.items[i];
  if (!it) return;
  bxNav = { on: true, i };
  if (it.mega) openMegaModal(it.mega);
  else openCardModal(it, state.collection[it.key] || 0);
  // La page du classeur suit, pour retrouver la carte en refermant
  const p = bxPageOf(i);
  if (p !== bx.page) { bx.page = p; bxPaintPage(0); }
  bxNavPaint();
}

function bxNavStep(dir) {
  if (!bxNav.on) return;
  if (bx.items[bxNav.i + dir]) bxNavOpen(bxNav.i + dir);
}

function bxNavPaint() {
  const box = document.querySelector("#cardModal .modal-box");
  if (!box) return;
  let prev = box.querySelector(".bx-nav.prev");
  if (!prev) {
    box.insertAdjacentHTML("beforeend",
      '<button type="button" class="bx-nav prev" aria-label="Carte précédente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>'
      + '<button type="button" class="bx-nav next" aria-label="Carte suivante"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>');
    prev = box.querySelector(".bx-nav.prev");
    prev.addEventListener("click", () => bxNavStep(-1));
    box.querySelector(".bx-nav.next").addEventListener("click", () => bxNavStep(1));
  }
  prev.hidden = !(bxNav.on && bx.items[bxNav.i - 1]);
  box.querySelector(".bx-nav.next").hidden = !(bxNav.on && bx.items[bxNav.i + 1]);
}

(function initCardNav() {
  const modal = bxEl("cardModal");
  const grid = bxEl("binderGrid");
  if (!modal || !grid) return;
  // Un appui sur une carte du classeur : on retient sa place dans la liste
  grid.addEventListener("click", e => {
    const el = e.target.closest("[data-bxi]");
    if (el) bxNav = { on: true, i: Number(el.dataset.bxi) };
  }, true);
  const off = () => { bxNav.on = false; };
  const closeBtn = bxEl("closeCardModalBtn");
  if (closeBtn) closeBtn.addEventListener("click", off);
  modal.addEventListener("click", e => { if (e.target === modal) off(); });
  new MutationObserver(() => {
    if (!modal.classList.contains("open")) bxNav.on = false;
    bxNavPaint();
  }).observe(modal, { attributes: true, attributeFilter: ["class"] });
  // Glisser la carte vers la gauche ou la droite
  const preview = bxEl("modalCardPreview");
  let x0 = 0, y0 = 0, t0 = 0;
  if (preview) {
    preview.addEventListener("pointerdown", e => { x0 = e.clientX; y0 = e.clientY; t0 = Date.now(); });
    preview.addEventListener("pointerup", e => {
      const dx = e.clientX - x0, dy = e.clientY - y0;
      if (bxNav.on && Math.abs(dx) > 60 && Math.abs(dy) < 60 && Date.now() - t0 < 700) bxNavStep(dx < 0 ? 1 : -1);
    });
  }
  document.addEventListener("keydown", e => {
    if (!bxNav.on || !modal.classList.contains("open")) return;
    if (e.key === "ArrowRight") bxNavStep(1);
    if (e.key === "ArrowLeft") bxNavStep(-1);
  });
})();

// ---------- Albums ----------
function setBinderAlbum(album) {
  binderAlbum = album === "mega" || album === "shiny" ? album : "pokedex";
  binderFilter.variantFilter = binderAlbum === "shiny" ? "shiny" : "normal";
  const rar = (BX_RARITIES[binderAlbum] || []).map(r => r[0]);
  if (!rar.includes(binderFilter.rarityFilter)) binderFilter.rarityFilter = "all";
  if (binderAlbum === "mega" && ["upgrade", "dupes"].includes(binderFilter.ownedFilter)) binderFilter.ownedFilter = "all";
  document.querySelectorAll("#binderAlbums [data-album]").forEach(b => {
    const on = b.dataset.album === binderAlbum;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  bx.sig = "";
  renderBinder();
}

// ---------- Tourner les pages : glisser au doigt ----------
function pcInitSwipe() {
  const book = bxEl("pcBook");
  const grid = bxEl("binderGrid");
  if (!book || !grid) return;
  let g = null;
  let raf = 0;
  let leaving = false;
  // Une seule mise à jour par image affichée (un téléphone envoie jusqu'à 120 mouvements par seconde)
  const paint = () => {
    raf = 0;
    if (!g) return;
    grid.style.transform = `translate3d(${g.dx}px, 0, 0)`;
    grid.style.opacity = String(1 - Math.min(0.4, Math.abs(g.dx) / 800));
  };
  book.addEventListener("pointerdown", e => {
    if (e.button !== 0 || bx.pages.length < 2 || leaving) return;
    g = { x: e.clientX, y: e.clientY, dx: 0, drag: false, id: e.pointerId, pts: [[e.clientX, performance.now()]] };
  });
  book.addEventListener("pointermove", e => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.drag) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      g.drag = true;
      g.x = e.clientX; // la page part de là où est le doigt, sans petit saut
      try { book.setPointerCapture(e.pointerId); } catch (_) {}
      grid.classList.remove("pc-in-l", "pc-in-r");
      grid.style.transition = "none";
      return;
    }
    // Première ou dernière page : ça résiste de plus en plus, comme un élastique
    const edge = (dx > 0 && bx.page <= 0) || (dx < 0 && bx.page >= bx.pages.length - 1);
    g.dx = edge ? Math.sign(dx) * 70 * (1 - Math.exp(-Math.abs(dx) / 140)) : dx;
    g.edge = edge;
    g.pts.push([e.clientX, performance.now()]);
    if (g.pts.length > 12) g.pts.shift();
    if (!raf) raf = requestAnimationFrame(paint);
  });
  const end = e => {
    if (!g || e.pointerId !== g.id) return;
    const was = g;
    g = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!was.drag) return;
    swiped = Date.now();
    // Vitesse du doigt sur ses ~80 dernières ms
    const pts = was.pts;
    const [x1, t1] = pts[pts.length - 1];
    let k = pts.length - 1;
    while (k > 0 && t1 - pts[k - 1][1] < 80) k--;
    const v = t1 > pts[k][1] ? (x1 - pts[k][0]) / (t1 - pts[k][1]) : 0;
    const w = book.clientWidth || 360;
    const flick = Math.abs(v) > 0.3 && Math.sign(v) === Math.sign(was.dx);
    const go = !was.edge && (Math.abs(was.dx) > w * 0.2 || flick);
    if (!go) {
      // Retour en douceur à sa place
      grid.style.transition = "transform 0.3s var(--ease), opacity 0.3s var(--ease)";
      grid.style.transform = "";
      grid.style.opacity = "";
      return;
    }
    // La page continue dans le sens du geste, à la vitesse du doigt…
    const dir = was.dx < 0 ? 1 : -1;
    const rest = w * 0.55 - Math.abs(was.dx);
    const dur = Math.round(Math.max(90, Math.min(200, Math.abs(v) > 0.1 ? 2 * Math.max(rest, 0) / Math.abs(v) : 200)));
    leaving = true;
    grid.style.transition = `transform ${dur}ms cubic-bezier(.3,.6,.5,1), opacity ${dur}ms linear`;
    grid.style.transform = `translate3d(${-dir * w * 0.55}px, 0, 0)`;
    grid.style.opacity = "0";
    setTimeout(() => {
      // … puis la suivante arrive du côté opposé
      grid.style.transition = "none";
      grid.style.transform = "";
      grid.style.opacity = "";
      bxGo(bx.page + dir);
      void grid.offsetWidth;
      grid.style.transition = "";
      leaving = false;
    }, dur);
  };
  // Un glissement n'ouvre pas la carte sous le doigt
  let swiped = 0;
  book.addEventListener("click", ev => {
    if (Date.now() - swiped < 400) { ev.stopPropagation(); ev.preventDefault(); }
  }, true);
  book.addEventListener("pointerup", end);
  book.addEventListener("pointercancel", end);
}

// ---------- Branchements ----------
(function initClasseur() {
  document.querySelectorAll("#binderAlbums [data-album]").forEach(b => {
    b.addEventListener("click", () => { if (b.dataset.album !== binderAlbum) setBinderAlbum(b.dataset.album); });
  });
  const input = bxEl("searchInput");
  let t = 0;
  if (input) input.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(renderBinder, 140);
    const clear = bxEl("bxSearchClear");
    if (clear) clear.hidden = !input.value;
  });
  const clear = bxEl("bxSearchClear");
  if (clear) clear.addEventListener("click", e => {
    e.preventDefault();
    input.value = "";
    renderBinder();
    input.focus();
  });
  const sbtn = bxEl("bxSearchBtn");
  const sbox = bxEl("bxSearchBox");
  if (sbtn && sbox) sbtn.addEventListener("click", () => {
    const open = sbox.hidden;
    if (!open && input && input.value) { input.focus(); return; }
    sbox.hidden = !open;
    sbtn.setAttribute("aria-expanded", open ? "true" : "false");
    sbtn.classList.toggle("on", open);
    if (open && input) input.focus();
  });
  // Toucher la loupe ne doit pas d'abord retirer le curseur du champ (sinon il se referme puis se rouvre)
  if (sbtn && sbox) sbtn.addEventListener("pointerdown", e => { if (!sbox.hidden) e.preventDefault(); });
  if (input && sbox) input.addEventListener("blur", e => {
    if (!input.value && e.relatedTarget !== sbtn) bxCloseSearch();
  });
  const fbtn = bxEl("bxFilterBtn");
  if (fbtn) fbtn.addEventListener("click", bxOpenFilters);
  const mbtn = bxEl("bxMoreBtn");
  if (mbtn) mbtn.addEventListener("click", bxOpenMore);
  const head = bxEl("pcHead");
  if (head) head.addEventListener("click", bxOpenRegions);
  const prev = bxEl("pcPrev"), next = bxEl("pcNext");
  if (prev) prev.addEventListener("click", () => bxGo(bx.page - 1));
  if (next) next.addEventListener("click", () => bxGo(bx.page + 1));
  const emptyClear = bxEl("bxEmptyClear");
  if (emptyClear) emptyClear.addEventListener("click", bxClearAll);
  // Flèches du clavier (ordinateur), hors fiche de carte et hors champ de texte
  document.addEventListener("keydown", e => {
    if (!isTabActive("binder") || bxNav.on || document.body.classList.contains("no-scroll")) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowRight") bxGo(bx.page + 1);
    if (e.key === "ArrowLeft") bxGo(bx.page - 1);
  });
  pcInitSwipe();
})();
