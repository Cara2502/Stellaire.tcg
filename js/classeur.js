// ============================================================
// Stellaire TCG — Classeur
// 3 albums (Pokédex = cartes normales, Shiny, Méga), un résumé de l'album
// (progression, prochain objectif, Améliorer / Revendre), la recherche,
// 5 choix rapides, une fiche « Filtres et tri », puis les cartes rangées
// par région, avec une barre des régions qui suit le défilement.
// Les cartes arrivent au fil du défilement (jamais 2 050 d'un coup).
// Le tri et la recherche avancée sont dans js/collection.js (filterAndSortBinder).
// ============================================================

let binderAlbum = "pokedex"; // "pokedex" | "shiny" | "mega"
function isMegaAlbum() { return binderAlbum === "mega"; }

const BX_CHUNK = 30;
let bx = { items: [], shown: 0, sig: "", grid: null, regions: [] };
let bxObserver = null;
let bxActiveGen = 0;

const bxEl = id => document.getElementById(id);
const bxSearch = () => ((bxEl("searchInput") || {}).value || "").trim();
const bxPad = n => String(n).padStart(3, "0");
const BX_ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

const BX_SORTS = [
  ["id", "N° du Pokédex"], ["rarity", "Les plus rares"], ["power", "Les plus fortes"],
  ["level", "Niveau"], ["count", "Exemplaires"], ["name", "Nom"],
  ["pv", "PV"], ["atq", "Attaque"], ["def", "Défense"], ["vit", "Vitesse"]
];
const BX_RARITIES = {
  pokedex: [["Commune", "#c98a5a"], ["Peu commune", "#8fd6b4"], ["Rare", "#6fb8ff"], ["Ultra Rare", "#c48cff"], ["Légendaire", "#ffd45a"], ["Mythique", "#ff8fd0"]],
  shiny: [["Shiny R", "#bfe9ff"], ["Shiny SR", "#ffd1f0"], ["Shiny UR", "#d9c8ff"], ["Shiny Stellaire", "#fff1c4"]]
};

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

// ---------- Résumé de l'album (appelé aussi par renderStats, js/ui.js) ----------
// Renvoie les comptes par région quand il a dû les calculer (renderBinder les réutilise)
function renderBinderProgress() {
  const dexN = bxOwnedCount("_N");
  const shinyN = bxOwnedCount("_S");
  const megaN = typeof countOwnedMegas === "function" ? countOwnedMegas() : 0;
  const setText = (id, v) => { const el = bxEl(id); if (el) el.textContent = v; };
  setText("bxCountDex", formatNumber(dexN));
  setText("bxCountShiny", formatNumber(shinyN));
  setText("bxCountMega", formatNumber(megaN));

  let n, total, label;
  if (binderAlbum === "mega") { n = megaN; total = MEGA_TOTAL; label = "cartes Méga trouvées"; }
  else if (binderAlbum === "shiny") { n = shinyN; total = TOTAL_DEX; label = "Pokémon Shiny trouvés"; }
  else { n = dexN; total = TOTAL_DEX; label = "Pokémon dans ton Pokédex"; }
  const pct = total ? n / total * 100 : 0;
  setText("bxOwnedN", formatNumber(n));
  setText("bxTotalN", formatNumber(total));
  setText("bxHeroLabel", label);
  setText("bxPct", `${Math.floor(pct)} %`);
  const bar = bxEl("bxBar");
  if (bar) bar.style.width = `${pct.toFixed(1)}%`;

  // Prochain objectif : la région la plus avancée qui n'est pas finie
  const goal = bxEl("bxGoal");
  if (!goal) return null;
  let text = "", act = null, stats = null;
  if (!dexN && !shinyN && !megaN) {
    text = "Ouvre ton premier booster";
    act = () => switchTab("boosters");
  } else if (binderAlbum === "mega") {
    const left = MEGA_TOTAL - megaN;
    if (left > 0) {
      text = `Encore ${left} Méga à trouver`;
      act = () => bxApply({ ownedFilter: "missing" });
    }
  } else {
    stats = bxRegionStats();
    const open = stats.filter(s => s.n < s.total);
    const best = open.filter(s => s.n > 0).sort((a, b) => b.n / b.total - a.n / a.total)[0] || open[0];
    if (best) {
      const left = best.total - best.n;
      text = `${best.name} : encore ${left} carte${left > 1 ? "s" : ""}`;
      act = () => bxApply({ genFilter: String(best.gen), ownedFilter: "missing" });
    }
  }
  goal.hidden = !text;
  goal.innerHTML = text
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg><span>${escapeHTML(text)}</span><svg class="bx-goal-go" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`
    : "";
  goal.onclick = act;
  return stats;
}

// Applique des filtres d'un coup (objectif, effacer…) puis remonte vers les cartes
function bxApply(changes, scroll = true) {
  Object.assign(binderFilter, changes);
  renderBinder();
  const anchor = document.querySelector("#view-binder .bx-search");
  if (scroll && anchor && anchor.offsetParent) {
    const top = anchor.getBoundingClientRect().top + window.scrollY - bxStickyTop() - 10;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }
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

function bxStickyTop() {
  const bar = document.querySelector(".appbar");
  return bar && getComputedStyle(bar).position !== "static" ? bar.getBoundingClientRect().height : 0;
}

// ---------- Rendu ----------
function renderBinder() {
  const regionStats = renderBinderProgress();
  const view = bxEl("view-binder");
  if (!view) return;
  view.dataset.album = binderAlbum;
  view.classList.toggle("album-mega", isMegaAlbum());
  const q = bxSearch();

  let items, count, grouped = false;
  if (isMegaAlbum()) {
    const own = binderFilter.ownedFilter;
    const list = MEGA_CARDS.filter(m => {
      if (!megaMatchesSearch(m, q)) return false;
      const n = megaOwned(m.code);
      if (own === "owned") return n > 0;
      if (own === "missing") return n <= 0;
      return true;
    });
    items = list.map(m => ({ mega: m }));
    count = list.length;
  } else {
    const list = getFilteredBinderEntries();
    count = list.length;
    grouped = collectionPrefs.sort === "id";
    if (grouped) {
      items = [];
      let gen = 0;
      for (const e of list) {
        if (e.dex.gen !== gen) { gen = e.dex.gen; items.push({ head: gen }); }
        items.push(e);
      }
    } else {
      items = list;
    }
  }

  bx.regions = isMegaAlbum() ? [] : (regionStats || bxRegionStats());
  bxRenderControls(count, grouped, items);
  const sig = [binderAlbum, q, collectionPrefs.sort, bxCols(),
    binderFilter.genFilter, binderFilter.ownedFilter, binderFilter.rarityFilter, binderFilter.typeFilter].join("|");
  bxFeedStart(items, sig);
  if (typeof renderAtelierBar === "function") renderAtelierBar();
  bxSpy(true);
}

function bxCols() { return collectionPrefs.cols === 2 ? 2 : 3; }

// Puces « Toutes / Mes cartes… », filtres posés, barre des régions, nombre de cartes
function bxRenderControls(count, grouped, items) {
  const own = binderFilter.ownedFilter;
  document.querySelectorAll("#binderOwnChips [data-own]").forEach(b => {
    b.classList.toggle("active", b.dataset.own === own);
    if (b.dataset.own === "owned") b.textContent = isMegaAlbum() ? "Mes Méga" : "Mes cartes";
  });

  // Filtres posés (on les retire d'un appui)
  const active = [];
  if (!isMegaAlbum()) {
    if (binderFilter.genFilter !== "all") active.push(["genFilter", bxRegionName(binderFilter.genFilter)]);
    if (binderFilter.typeFilter !== "all") active.push(["typeFilter", binderFilter.typeFilter]);
    if (binderFilter.rarityFilter !== "all") active.push(["rarityFilter", binderFilter.rarityFilter]);
    if (collectionPrefs.sort !== "id") active.push(["sort", `Tri : ${(BX_SORTS.find(s => s[0] === collectionPrefs.sort) || ["", ""])[1]}`]);
  }
  const box = bxEl("bxActive");
  if (box) {
    box.hidden = !active.length;
    box.innerHTML = active.map(([k, label]) => `<button type="button" data-k="${k}">${escapeHTML(label)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button>`).join("")
      + (active.length > 1 ? '<button type="button" class="bx-active-all" data-k="all">Tout effacer</button>' : "");
  }
  const fc = bxEl("bxFilterCount");
  if (fc) { fc.textContent = active.length; fc.hidden = !active.length; }

  // Barre des régions : seulement quand les cartes sont rangées par région
  const bar = bxEl("bxRegions");
  if (bar) {
    const heads = new Set(items.filter(i => i.head).map(i => i.head));
    const show = grouped && heads.size > 1;
    bar.hidden = !show;
    if (show) {
      bar.innerHTML = bx.regions.map(r => `<button type="button" data-gen="${r.gen}"${heads.has(r.gen) ? "" : " disabled"}>${escapeHTML(r.name)}<small>${r.n === r.total ? "✓" : Math.floor(r.n / r.total * 100) + " %"}</small></button>`).join("");
      bxActiveGen = 0;
    }
  }

  const cnt = bxEl("binderCount");
  if (cnt) {
    cnt.textContent = `${formatNumber(count)} carte${count > 1 ? "s" : ""}${isMegaAlbum() ? " Méga" : ""}`;
  }
  const size = bxEl("binderDensityBtn");
  if (size) {
    const three = bxCols() === 3;
    size.innerHTML = three
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="5" height="7" rx="1"/><rect x="9.5" y="3" width="5" height="7" rx="1"/><rect x="16" y="3" width="5" height="7" rx="1"/><rect x="3" y="14" width="5" height="7" rx="1"/><rect x="9.5" y="14" width="5" height="7" rx="1"/><rect x="16" y="14" width="5" height="7" rx="1"/></svg><span>3 par ligne</span>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="18" rx="1.5"/><rect x="13" y="3" width="8" height="18" rx="1.5"/></svg><span>2 par ligne</span>';
    size.setAttribute("aria-label", three ? "Afficher 2 cartes par ligne" : "Afficher 3 cartes par ligne");
  }
  const empty = bxEl("bxEmpty");
  if (empty) empty.hidden = count > 0;
  const search = bxEl("searchInput");
  if (search) search.placeholder = isMegaAlbum() ? "Chercher une Méga" : "Chercher un Pokémon, un type…";
  const clear = bxEl("bxSearchClear");
  if (clear) clear.hidden = !bxSearch();
  // Pendant une recherche, le résumé de l'album s'efface : les résultats remontent
  const view = bxEl("view-binder");
  if (view) view.classList.toggle("is-searching", !!bxSearch());
}

// ---------- Cartes au fil du défilement ----------
function bxFeedStart(items, sig) {
  const list = bxEl("binderGrid");
  if (!list) return;
  const keep = sig === bx.sig ? bx.shown : 0;
  // Autre filtre, autre tri : on repart du haut de la liste
  if (!keep && bx.sig && list.offsetParent) {
    const top = list.getBoundingClientRect().top + window.scrollY - bxStickyTop() - 160;
    if (window.scrollY > top) window.scrollTo(0, Math.max(0, top));
  }
  list.innerHTML = "";
  list.dataset.cols = bxCols();
  // Le fondu d'arrivée ne rejoue que pour un autre filtre ou tri, pas pour un simple rafraîchissement
  const fresh = sig !== bx.sig;
  bx = Object.assign(bx, { items, shown: 0, sig, grid: null, fresh });
  bxFeedMore(Math.max(BX_CHUNK, keep));
  const more = bxEl("binderMore");
  if (more && !bxObserver && "IntersectionObserver" in window) {
    bxObserver = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) bxFeedMore(BX_CHUNK);
    }, { rootMargin: "0px 0px 1000px 0px" });
    bxObserver.observe(more);
  }
}

function bxFeedMore(n) {
  const list = bxEl("binderGrid");
  if (!list || bx.shown >= bx.items.length) return;
  const end = Math.min(bx.items.length, bx.shown + n);
  const animate = bx.fresh || bx.shown > 0;
  for (let i = bx.shown; i < end; i++) {
    const it = bx.items[i];
    if (it.head) {
      const sec = bxSection(it.head);
      list.appendChild(sec);
      bx.grid = sec.querySelector(".bx-grid");
      continue;
    }
    if (!bx.grid) {
      bx.grid = document.createElement("div");
      bx.grid.className = "bx-grid";
      list.appendChild(bx.grid);
    }
    const el = bxBuild(it);
    el.dataset.bxi = i;
    const k = i - bx.shown;
    if (animate && k < 12) { el.classList.add("bx-in"); el.style.setProperty("--d", `${k * 28}ms`); }
    bx.grid.appendChild(el);
  }
  bx.shown = end;
  // Le bas de la liste est encore à l'écran : on continue (l'observateur ne se redéclenche pas tout seul)
  requestAnimationFrame(() => {
    const m = bxEl("binderMore");
    if (!m || !m.offsetParent || bx.shown >= bx.items.length) return;
    if (m.getBoundingClientRect().top < window.innerHeight + 1000) bxFeedMore(BX_CHUNK);
  });
}

function bxSection(gen) {
  const r = bx.regions[gen - 1] || { name: bxRegionName(gen), n: 0, total: 0 };
  const pct = r.total ? r.n / r.total * 100 : 0;
  const done = r.total && r.n === r.total;
  const sec = document.createElement("section");
  sec.className = "bx-sec" + (done ? " is-done" : "");
  sec.id = `bx-sec-${gen}`;
  sec.dataset.gen = gen;
  sec.innerHTML = `
    <header class="bx-sec-head">
      <img class="bx-sec-pack" src="img/boosters/region-${gen}.webp" alt="" loading="lazy" decoding="async" />
      <div class="bx-sec-title"><h2>${escapeHTML(r.name)}</h2><small>Génération ${BX_ROMAN[gen] || gen}</small></div>
      <div class="bx-sec-n">${done ? '<span class="bx-done" aria-label="Complet">✓</span>' : ""}<b>${r.n}</b><span>/ ${r.total}</span></div>
      <span class="bx-sec-bar"><i style="width:${pct.toFixed(1)}%"></i></span>
    </header>
    <div class="bx-grid"></div>`;
  return sec;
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

// Carte manquante : un emplacement vide avec l'ombre du Pokémon (petite image, légère à charger)
function bxSlot(it) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "bx-slot" + (it.shiny ? " is-shiny" : "");
  b.setAttribute("aria-label", `${it.dex.name} : carte manquante`);
  b.innerHTML = `<span class="bx-slot-n">${bxPad(it.dex.id)}</span><span class="bx-slot-art"><img src="${getSmallSprite(it.dex.id, false)}" alt="" loading="lazy" decoding="async" /></span><span class="bx-slot-name">${escapeHTML(it.dex.name)}</span>`;
  b.addEventListener("click", () => openCardModal(it, 0));
  return b;
}

// ---------- Barre des régions : suit le défilement, un appui y emmène ----------
function bxSpy(force) {
  const bar = bxEl("bxRegions");
  if (!bar || bar.hidden || !bar.offsetParent) return;
  const line = bar.getBoundingClientRect().bottom + 24;
  const secs = document.querySelectorAll("#binderGrid .bx-sec");
  let cur = secs.length ? Number(secs[0].dataset.gen) : 0;
  for (const sec of secs) {
    if (sec.getBoundingClientRect().top <= line) cur = Number(sec.dataset.gen);
    else break;
  }
  if (cur === bxActiveGen && !force) return;
  bxActiveGen = cur;
  bar.querySelectorAll("button").forEach(b => {
    const on = Number(b.dataset.gen) === cur;
    b.classList.toggle("active", on);
    if (on) {
      const left = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
      bar.scrollTo({ left: Math.max(0, left), behavior: force ? "auto" : "smooth" });
    }
  });
}

function bxJump(gen) {
  const idx = bx.items.findIndex(it => it.head === gen);
  if (idx < 0) return;
  if (idx >= bx.shown) bxFeedMore(idx - bx.shown + BX_CHUNK);
  const sec = bxEl(`bx-sec-${gen}`);
  if (!sec) return;
  const bar = bxEl("bxRegions");
  const off = bxStickyTop() + (bar ? bar.getBoundingClientRect().height : 0) + 4;
  window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - off, behavior: "smooth" });
}

// ---------- Fiche « Filtres et tri » ----------
function bxOpenFilters() {
  if (isMegaAlbum()) return;
  const box = document.createElement("div");
  box.className = "bx-sheet";
  const chip = (group, value, label, on, extra = "") =>
    `<button type="button" class="bx-chip${on ? " on" : ""}" data-g="${group}" data-v="${escapeHTML(value)}"${extra}>${label}</button>`;
  const paint = () => {
    const rar = BX_RARITIES[binderAlbum] || BX_RARITIES.pokedex;
    const count = bx.items.filter(i => !i.head).length;
    box.innerHTML = `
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
      </div></section>
      <section><h3>Taille des cartes</h3><div class="bx-chips">
        ${chip("cols", "3", "3 par ligne", bxCols() === 3)}${chip("cols", "2", "2 par ligne, plus grandes", bxCols() === 2)}
      </div></section>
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
      Object.assign(binderFilter, { genFilter: "all", typeFilter: "all", rarityFilter: "all" });
      collectionPrefs.sort = "id";
      saveCollectionPrefs();
    } else if (b.dataset.g === "sort") {
      collectionPrefs.sort = b.dataset.v;
      saveCollectionPrefs();
    } else if (b.dataset.g === "cols") {
      collectionPrefs.cols = Number(b.dataset.v) === 2 ? 2 : 3;
      saveCollectionPrefs();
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
  if (!it || it.head) return;
  bxNav = { on: true, i };
  if (it.mega) openMegaModal(it.mega);
  else openCardModal(it, state.collection[it.key] || 0);
  bxNavPaint();
}

function bxNavStep(dir) {
  if (!bxNav.on) return;
  let j = bxNav.i + dir;
  while (bx.items[j] && bx.items[j].head) j += dir;
  if (bx.items[j]) bxNavOpen(j);
}

function bxNavHas(dir) {
  let j = bxNav.i + dir;
  while (bx.items[j] && bx.items[j].head) j += dir;
  return !!bx.items[j];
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
  prev.hidden = !(bxNav.on && bxNavHas(-1));
  box.querySelector(".bx-nav.next").hidden = !(bxNav.on && bxNavHas(1));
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
  const view = bxEl("view-binder");
  if (view && view.offsetParent) {
    const top = view.getBoundingClientRect().top + window.scrollY - bxStickyTop();
    if (window.scrollY > top) window.scrollTo(0, Math.max(0, top));
  }
  renderBinder();
}

// ---------- Branchements ----------
(function initClasseur() {
  document.querySelectorAll("#binderAlbums [data-album]").forEach(b => {
    b.addEventListener("click", () => { if (b.dataset.album !== binderAlbum) setBinderAlbum(b.dataset.album); });
  });
  document.querySelectorAll("#binderOwnChips [data-own]").forEach(b => {
    b.addEventListener("click", () => {
      binderFilter.ownedFilter = b.dataset.own;
      b.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      renderBinder();
    });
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
  const act = bxEl("bxActive");
  if (act) act.addEventListener("click", e => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    const k = b.dataset.k;
    if (k === "all") { bxClearAll(); return; }
    if (k === "sort") { collectionPrefs.sort = "id"; saveCollectionPrefs(); }
    else binderFilter[k] = "all";
    renderBinder();
  });
  const bar = bxEl("bxRegions");
  if (bar) bar.addEventListener("click", e => {
    const b = e.target.closest("button[data-gen]");
    if (b && !b.disabled) bxJump(Number(b.dataset.gen));
  });
  const size = bxEl("binderDensityBtn");
  if (size) size.addEventListener("click", () => {
    collectionPrefs.cols = bxCols() === 3 ? 2 : 3;
    saveCollectionPrefs();
    renderBinder();
  });
  const emptyClear = bxEl("bxEmptyClear");
  if (emptyClear) emptyClear.addEventListener("click", bxClearAll);

  let raf = 0;
  window.addEventListener("scroll", () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; bxSpy(false); });
  }, { passive: true });
})();
