// ============================================================
// Stellaire TCG — Classeur
// 3 albums (Pokédex, Shiny, Méga). En haut : la progression et le prochain
// objectif. Puis la recherche, 5 choix rapides, et les cartes rangées par région.
//
// Fluidité : la page ne garde à l'écran que les cartes proches de ce qu'on
// regarde. Chaque bloc (une région, ou 60 cartes) réserve sa hauteur et ne
// se remplit que lorsqu'on s'en approche ; il se vide quand on s'éloigne.
// ============================================================
import { state } from "../core/store.js";
import { REGIONS, TOTAL_DEX, MEGA_COUNT } from "../core/config.js";
import { html, render, on, icon, fmt, $ } from "../core/dom.js";
import { seg, setSeg, bindSeg, openSheet } from "../core/ui.js";
import { go } from "../core/router.js";
import { spriteUrl } from "../data/dex.js";
import { makeMega } from "../data/megas.js";
import { NORMAL_RARITIES, SHINY_RARITIES, TYPES, REGION_KANJI, rarityColor, typeColor } from "../data/rarity.js";
import { collectionStats, countUpgradable, countSpareCopies } from "../game/economy.js";
import { prefs, savePrefs, SORTS, binderList, megaList } from "../game/collection.js";
import { cardHTML } from "../ui/card.js";
import { canUpgrade } from "../game/stats.js";
import { openCardSheet } from "../ui/card-sheet.js";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
const CHUNK = 60;                 // cartes par bloc quand elles ne sont pas rangées par région
const CARD_RATIO = 1.4;           // hauteur / largeur d'une carte
const OWN_CHOICES = [["all", "Toutes"], ["owned", "Mes cartes"], ["missing", "Manquantes"], ["upgrade", "À améliorer"], ["dupes", "Doublons"]];

// Filtres de la visite (pas gardés d'une visite à l'autre, sauf le tri et la taille)
const filters = { album: "pokedex", own: "all", gen: 0, rarity: "", type: "", query: "" };
let root, feed, blocks = [], keys = [], observer = null, cols = 3, cellW = 100, gap = 10;
let activeGen = 0, spyQueued = false, lastSig = "";

const isMega = () => filters.album === "mega";
const regionName = gen => (REGIONS.find(r => r.gen === gen) || {}).name || `Génération ${gen}`;

// ---------- Squelette ----------
function mount(node) {
  root = node;
  render(root, html`
    <header class="page-head">
      <h1 class="page-title" data-jp="集">Classeur</h1>
      <button class="btn btn-icon bx-filter-btn" type="button" data-act="filters" aria-label="Filtres et tri">${icon("filter")}<b class="badge" hidden></b></button>
    </header>
    <div class="bx-albums"></div>
    <section class="panel bx-hero">
      <div class="ring bx-ring"><b></b></div>
      <div class="bx-hero-main">
        <p class="bx-hero-n"><strong></strong> / <span></span></p>
        <p class="bx-hero-label"></p>
        <button class="bx-goal" type="button" data-act="goal" hidden>${icon("target")}<span></span>${icon("next")}</button>
      </div>
      <div class="bx-hero-actions">
        <button class="btn btn-sm" type="button" data-act="upgrade">${icon("up")}Améliorer<b hidden></b></button>
        <button class="btn btn-sm" type="button" data-act="sell"><i class="coin" aria-hidden="true"></i>Revendre<b hidden></b></button>
      </div>
    </section>
    <label class="search bx-search">
      ${icon("search")}
      <input type="search" placeholder="Chercher un Pokémon, un type…" autocomplete="off" enterkeyhint="search" aria-label="Chercher dans le classeur">
      <button class="bx-search-clear" type="button" data-act="clear-search" aria-label="Effacer la recherche" hidden>${icon("close")}</button>
    </label>
    <div class="bx-understood" hidden></div>
    <div class="chips bx-own"></div>
    <div class="bx-active" hidden></div>
    <nav class="bx-regions" aria-label="Régions" hidden></nav>
    <div class="bx-count"><span></span><button class="bx-size" type="button" data-act="size"></button></div>
    <div class="bx-feed"></div>
    <div class="empty bx-empty" hidden>
      <p><strong>Aucune carte ici</strong></p>
      <p class="hint">Essaie un autre mot, ou retire un filtre.</p>
      <button class="btn" type="button" data-act="reset">Tout afficher</button>
    </div>`);
  feed = $(".bx-feed", root);

  on(root, "click", "[data-act]", (e, button) => act(button.dataset.act, button));
  on(root, "click", "[data-own]", (e, chip) => { filters.own = chip.dataset.own; draw(); });
  on(root, "click", "[data-drop]", (e, chip) => { dropFilter(chip.dataset.drop); draw(); });
  on(root, "click", "[data-jump]", (e, chip) => jump(Number(chip.dataset.jump)));
  on(feed, "click", "[data-key]", (e, cell) => openCardSheet(cell.dataset.key, { list: keys }));

  let timer = 0;
  const input = $(".bx-search input", root);
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { filters.query = input.value; draw(); }, 160);
  });

  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const block = blocks[Number(entry.target.dataset.block)];
      if (!block) continue;
      if (entry.isIntersecting) fill(block);
      else empty(block);
    }
  }, { rootMargin: "1400px 0px 1400px 0px" });

  // La largeur change (téléphone tourné, fenêtre redimensionnée) : les hauteurs réservées aussi
  let lastWidth = 0;
  new ResizeObserver(() => {
    const width = feed.clientWidth;
    if (!width || Math.abs(width - lastWidth) < 2) return;
    lastWidth = width;
    measure();
    for (const block of blocks) reserve(block);
  }).observe(feed);
}

// ---------- Actions ----------
function act(name, button) {
  if (name === "filters") openFilters();
  else if (name === "goal") { if (goalAction) goalAction(); }
  else if (name === "upgrade" || name === "sell") import("../ui/atelier.js").then(m => m.openAtelier(name));
  else if (name === "clear-search") { $(".bx-search input", root).value = ""; filters.query = ""; draw(); }
  else if (name === "size") { prefs.cols = prefs.cols === 2 ? 3 : 2; savePrefs(); lastSig = ""; draw(); }
  else if (name === "reset") resetAll();
  else if (name === "open-pack") go("boosters");
}
function dropFilter(name) {
  if (name === "all") { filters.gen = 0; filters.rarity = ""; filters.type = ""; prefs.sort = "id"; prefs.desc = false; savePrefs(); }
  else if (name === "sort") { prefs.sort = "id"; prefs.desc = false; savePrefs(); }
  else filters[name] = name === "gen" ? 0 : "";
}
function resetAll() {
  Object.assign(filters, { own: "all", gen: 0, rarity: "", type: "", query: "" });
  prefs.sort = "id"; prefs.desc = false; savePrefs();
  $(".bx-search input", root).value = "";
  draw();
}
function setAlbum(album) {
  filters.album = album;
  const list = album === "shiny" ? SHINY_RARITIES : NORMAL_RARITIES;
  if (!list.includes(filters.rarity)) filters.rarity = "";
  if (album === "mega" && (filters.own === "upgrade" || filters.own === "dupes")) filters.own = "all";
  scrollTo({ top: 0 });
  draw();
}

// ---------- Dessin ----------
let goalAction = null;

function regionStats() {
  const end = filters.album === "shiny" ? "_S" : "_N";
  return REGIONS.map(r => {
    let n = 0;
    for (let id = r.start; id <= r.end; id++) if (state.collection[id + end] > 0) n += 1;
    return { gen: r.gen, name: r.name, n, total: r.end - r.start + 1 };
  });
}

function drawHero(stats, regions) {
  const album = filters.album;
  const n = album === "mega" ? stats.megas : album === "shiny" ? stats.shinies : stats.normals;
  const total = album === "mega" ? MEGA_COUNT : TOTAL_DEX;
  const pct = total ? (n / total) * 100 : 0;
  const ring = $(".bx-ring", root);
  ring.style.setProperty("--p", pct.toFixed(1));
  ring.firstElementChild.textContent = `${Math.floor(pct)} %`;
  $(".bx-hero-n strong", root).textContent = fmt(n);
  $(".bx-hero-n span", root).textContent = fmt(total);
  $(".bx-hero-label", root).textContent = album === "mega" ? "cartes Méga trouvées" : album === "shiny" ? "Pokémon Shiny trouvés" : "Pokémon dans ton Pokédex";

  // Prochain objectif : la région la plus avancée qui n'est pas finie
  let text = "";
  goalAction = null;
  if (!stats.unique && !stats.megas) {
    text = "Ouvre ton premier booster";
    goalAction = () => go("boosters");
  } else if (album === "mega") {
    const left = MEGA_COUNT - stats.megas;
    if (left > 0) { text = `Encore ${left} Méga à trouver`; goalAction = () => { filters.own = "missing"; draw(); toCards(); }; }
  } else {
    const open = regions.filter(r => r.n < r.total);
    const best = open.filter(r => r.n > 0).sort((a, b) => b.n / b.total - a.n / a.total)[0] || open[0];
    if (best) {
      const left = best.total - best.n;
      text = `${best.name} : encore ${fmt(left)} carte${left > 1 ? "s" : ""}`;
      goalAction = () => { filters.gen = best.gen; filters.own = "missing"; draw(); toCards(); };
    }
  }
  const goal = $(".bx-goal", root);
  goal.hidden = !text;
  goal.children[1].textContent = text;

  const up = countUpgradable();
  const spare = countSpareCopies();
  const badge = (act, value) => {
    const b = $(`[data-act="${act}"] b`, root);
    b.hidden = !value;
    b.textContent = fmt(value);
  };
  badge("upgrade", up);
  badge("sell", spare);
  $(".bx-hero-actions", root).hidden = album === "mega";
}

function draw() {
  const stats = collectionStats();
  const regions = regionStats();
  root.dataset.album = filters.album;

  // Albums : les onglets sont posés une fois, puis seuls les nombres changent
  const albums = $(".bx-albums", root);
  const counts = { pokedex: stats.normals, shiny: stats.shinies, mega: stats.megas };
  if (!albums.firstElementChild) {
    render(albums, seg([
      { id: "pokedex", label: "Pokédex", small: "0" },
      { id: "shiny", label: "Shiny", small: "0" },
      { id: "mega", label: "Méga", small: "0" }
    ], filters.album, 'data-tabs="album"'));
  }
  setSeg(albums.firstElementChild, filters.album);
  for (const button of albums.querySelectorAll(".seg-btn")) button.querySelector("small").textContent = fmt(counts[button.dataset.seg]);
  drawHero(stats, regions);

  // Liste
  let cards, labels = [];
  if (isMega()) cards = megaList(filters).map(makeMega);
  else ({ cards, labels } = binderList(filters));
  const grouped = !isMega() && prefs.sort === "id" && !prefs.desc;
  keys = cards.map(c => c.key);

  // Choix rapides
  render($(".bx-own", root), OWN_CHOICES
    .filter(([id]) => !isMega() || id === "all" || id === "owned" || id === "missing")
    .map(([id, label]) => html`<button class="chip${filters.own === id ? " active" : ""}" type="button" data-own="${id}">${id === "owned" && isMega() ? "Mes Méga" : label}</button>`));

  // Ce que la recherche a compris
  const understood = $(".bx-understood", root);
  understood.hidden = !labels.length;
  render(understood, labels.length ? html`<span>Compris :</span>${labels.map(l => html`<b class="tag">${l}</b>`)}` : "");
  $(".bx-search-clear", root).hidden = !filters.query;
  $(".bx-search input", root).placeholder = isMega() ? "Chercher une Méga" : "Chercher un Pokémon, un type…";

  // Filtres posés (un appui les retire)
  const active = [];
  if (!isMega()) {
    if (filters.gen) active.push(["gen", regionName(filters.gen)]);
    if (filters.type) active.push(["type", filters.type]);
    if (filters.rarity) active.push(["rarity", filters.rarity]);
    if (prefs.sort !== "id" || prefs.desc) active.push(["sort", `Tri : ${(SORTS.find(s => s[0] === prefs.sort) || ["", ""])[1]}${prefs.desc ? " (inversé)" : ""}`]);
  }
  const activeBox = $(".bx-active", root);
  activeBox.hidden = !active.length;
  render(activeBox, html`${active.map(([k, label]) => html`<button class="chip active" type="button" data-drop="${k}">${label}${icon("close")}</button>`)}${active.length > 1 ? html`<button class="chip" type="button" data-drop="all">Tout effacer</button>` : ""}`);
  const badge = $(".bx-filter-btn .badge", root);
  badge.hidden = !active.length;
  badge.textContent = active.length;
  $(".bx-filter-btn", root).hidden = isMega();

  // Barre des régions (seulement quand les cartes sont rangées par région)
  const gens = new Set(cards.map(c => c.dex && c.dex.gen));
  const bar = $(".bx-regions", root);
  const showBar = grouped && gens.size > 1;
  bar.hidden = !showBar;
  if (showBar) {
    render(bar, regions.map(r => html`<button type="button" data-jump="${r.gen}" ${gens.has(r.gen) ? "" : "disabled"}>${r.name}<small>${r.n === r.total ? "Complet" : Math.floor((r.n / r.total) * 100) + " %"}</small></button>`));
    activeGen = 0;
  }

  // Nombre de cartes et taille
  $(".bx-count span", root).textContent = `${fmt(cards.length)} carte${cards.length > 1 ? "s" : ""}${isMega() ? " Méga" : ""}`;
  const three = prefs.cols !== 2;
  render($(".bx-size", root), html`${icon("grid")}<span>${three ? "Petites cartes" : "Grandes cartes"}</span>`);
  $(".bx-size", root).setAttribute("aria-label", three ? "Afficher de grandes cartes" : "Afficher de petites cartes");
  $(".bx-empty", root).hidden = cards.length > 0;

  // Cartes : on ne reconstruit les blocs que si la liste a changé ; sinon on rafraîchit ceux à l'écran
  const sig = [filters.album, filters.own, filters.gen, filters.rarity, filters.type, filters.query, prefs.sort, prefs.desc, prefs.cols, keys.join()].join("|");
  if (sig !== lastSig) {
    lastSig = sig;
    build(cards, grouped, regions);
  } else {
    for (const block of blocks) {
      if (block.filled) { block.filled = false; fill(block); }
    }
    for (const r of regions) paintSectionHead(r);
  }
  spy(true);
}

// ---------- Blocs ----------
function measure() {
  const width = feed.clientWidth || root.clientWidth || 340;
  gap = width < 500 ? 8 : 12;
  const min = prefs.cols === 2 ? (width < 500 ? 150 : 210) : (width < 500 ? 100 : 140);
  cols = Math.max(prefs.cols === 2 ? 2 : 3, Math.floor((width + gap) / (min + gap)));
  cellW = (width - gap * (cols - 1)) / cols;
  feed.style.setProperty("--cols", cols);
  feed.style.setProperty("--gap", gap + "px");
  feed.classList.toggle("is-big", cellW >= 150);
}
function reserve(block) {
  const rows = Math.ceil(block.cards.length / cols);
  block.grid.style.minHeight = Math.round(rows * (cellW * CARD_RATIO + gap) - gap) + "px";
}

function sectionHead(r) {
  const done = r.n === r.total;
  return html`
    <header class="bx-sec-head" data-gen="${r.gen}">
      <span class="seal bx-sec-seal" aria-hidden="true">${REGION_KANJI[r.gen - 1]}</span>
      <div class="bx-sec-title"><h2>${r.name}</h2><small>Génération ${ROMAN[r.gen] || r.gen}</small></div>
      <div class="bx-sec-n">${done ? html`<b class="tag gold">Complet</b>` : ""}<strong>${r.n}</strong> / ${r.total}</div>
      <span class="bar"><i style="--p:${((r.n / r.total) * 100).toFixed(1)}"></i></span>
    </header>`;
}
function paintSectionHead(r) {
  const head = feed.querySelector(`.bx-sec-head[data-gen="${r.gen}"]`);
  if (head) head.outerHTML = String(sectionHead(r));
}

function build(cards, grouped, regions) {
  observer.disconnect();
  blocks = [];
  const groups = [];
  if (grouped) {
    for (const card of cards) {
      const last = groups[groups.length - 1];
      if (last && last.gen === card.dex.gen) last.cards.push(card);
      else groups.push({ gen: card.dex.gen, cards: [card] });
    }
  } else {
    for (let i = 0; i < cards.length; i += CHUNK) groups.push({ gen: 0, cards: cards.slice(i, i + CHUNK) });
  }
  render(feed, groups.map((g, i) => html`
    <section class="bx-sec" ${g.gen ? html`id="bx-sec-${g.gen}" data-gen="${g.gen}"` : ""}>
      ${g.gen ? sectionHead(regions[g.gen - 1]) : ""}
      <div class="bx-grid" data-block="${i}"></div>
    </section>`));
  measure();
  feed.querySelectorAll(".bx-grid").forEach((grid, i) => {
    const block = { grid, cards: groups[i].cards, filled: false };
    blocks.push(block);
    reserve(block);
    observer.observe(grid);
  });
}

// Emplacement d'une carte manquante : numéro, ombre du Pokémon (petite image légère), nom
function slotHTML(card) {
  return html`<button class="bx-slot${card.shiny ? " is-shiny" : ""}" type="button" data-key="${card.key}" aria-label="${card.dex.name} : carte manquante">
    <span class="bx-slot-n">${String(card.dex.id).padStart(3, "0")}</span>
    <img src="${spriteUrl(card.dex.id, false)}" alt="" width="96" height="96" loading="lazy" decoding="async" draggable="false">
    <span class="bx-slot-name">${card.dex.name}</span>
  </button>`;
}
function fill(block) {
  if (block.filled) return;
  block.filled = true;
  const big = cellW >= 150;
  render(block.grid, block.cards.map(card => {
    if (card.mega) {
      const n = state.megas[card.key] || 0;
      return cardHTML(card, { mini: !big, count: n, locked: n <= 0 });
    }
    const n = state.collection[card.key] || 0;
    if (n <= 0) return slotHTML(card);
    // ▲ : la carte peut monter de niveau tout de suite (assez de doubles et de pièces)
    return cardHTML(card, { mini: !big, count: n, flag: n > 1 ? `${canUpgrade(card) ? "▲ " : ""}×${n}` : "" });
  }));
}
function empty(block) {
  if (!block.filled) return;
  block.filled = false;
  block.grid.replaceChildren();
}

// ---------- Barre des régions : suit le défilement, un appui y emmène ----------
const stickyTop = () => (document.querySelector(".appbar") || { offsetHeight: 0 }).offsetHeight;
function spy(force) {
  const bar = $(".bx-regions", root);
  if (!bar || bar.hidden) return;
  const line = bar.getBoundingClientRect().bottom + 24;
  let current = 0;
  for (const sec of feed.querySelectorAll(".bx-sec[data-gen]")) {
    if (!current) current = Number(sec.dataset.gen);
    if (sec.getBoundingClientRect().top <= line) current = Number(sec.dataset.gen);
    else break;
  }
  if (current === activeGen && !force) return;
  activeGen = current;
  for (const button of bar.children) {
    const on = Number(button.dataset.jump) === current;
    button.classList.toggle("is-on", on);
    if (on) bar.scrollTo({ left: Math.max(0, button.offsetLeft - (bar.clientWidth - button.offsetWidth) / 2), behavior: force ? "auto" : "smooth" });
  }
}
function onScroll() {
  if (spyQueued) return;
  spyQueued = true;
  requestAnimationFrame(() => { spyQueued = false; spy(false); });
}
function jump(gen) {
  const sec = document.getElementById(`bx-sec-${gen}`);
  if (!sec) return;
  const bar = $(".bx-regions", root);
  const offset = stickyTop() + (bar ? bar.offsetHeight : 0) + 6;
  scrollTo({ top: sec.getBoundingClientRect().top + scrollY - offset, behavior: "smooth" });
}
function toCards() {
  const anchor = $(".bx-search", root);
  scrollTo({ top: Math.max(0, anchor.getBoundingClientRect().top + scrollY - stickyTop() - 10), behavior: "smooth" });
}

// ---------- Fenêtre « Filtres et tri » ----------
function openFilters() {
  const chip = (group, value, label, onNow) => html`<button class="chip${onNow ? " active" : ""}" type="button" data-g="${group}" data-v="${value}">${label}</button>`;
  const dot = color => html`<i style="--c:${color}"></i>`;
  const body = () => {
    const rarities = filters.album === "shiny" ? SHINY_RARITIES : NORMAL_RARITIES;
    const regions = regionStats();
    return html`
      <h3 class="sec-title">Trier par</h3>
      <div class="chips wrap">${SORTS.map(([v, l]) => chip("sort", v, l, prefs.sort === v))}</div>
      <label class="bx-toggle"><input type="checkbox" data-g="desc" ${prefs.desc ? "checked" : ""}> Inverser le sens du tri</label>
      <h3 class="sec-title">Rareté</h3>
      <div class="chips wrap">${rarities.map(r => chip("rarity", r, html`${dot(rarityColor(r))}${r}`, filters.rarity === r))}</div>
      <h3 class="sec-title">Type</h3>
      <div class="chips wrap">${[...TYPES].sort((a, b) => a.localeCompare(b, "fr")).map(t => chip("type", t, html`${dot(typeColor(t))}${t}`, filters.type === t))}</div>
      <h3 class="sec-title">Région</h3>
      <div class="chips wrap">${regions.map(r => chip("gen", r.gen, html`${r.name}<small>${r.n}/${r.total}</small>`, filters.gen === r.gen))}</div>`;
  };
  const foot = () => html`
    <button class="btn" type="button" data-f="clear">Tout effacer</button>
    <button class="btn btn-gold" type="button" data-f="go">${keys.length ? `Voir ${fmt(keys.length)} carte${keys.length > 1 ? "s" : ""}` : "Aucune carte"}</button>`;
  const sheet = openSheet({ title: "Filtres et tri", className: "bx-sheet", body: body(), foot: foot() });
  const footEl = sheet.node.querySelector(".sheet-foot");
  const repaint = () => {
    draw();
    const y = sheet.body.scrollTop;
    render(sheet.body, body());
    render(footEl, foot());
    sheet.body.scrollTop = y;
  };
  on(sheet.body, "click", "[data-g][data-v]", (e, button) => {
    const { g, v } = button.dataset;
    if (g === "sort") { prefs.sort = v; savePrefs(); }
    else if (g === "gen") filters.gen = filters.gen === Number(v) ? 0 : Number(v);
    else filters[g] = filters[g] === v ? "" : v;
    repaint();
  });
  on(sheet.body, "change", 'input[data-g="desc"]', (e, input) => { prefs.desc = input.checked; savePrefs(); repaint(); });
  on(footEl, "click", "[data-f]", (e, button) => {
    if (button.dataset.f === "go") { sheet.close(); return; }
    dropFilter("all");
    repaint();
  });
}

export const view = {
  topics: ["collection", "coins"],
  mount(node) {
    mount(node);
    bindSeg(root, '[data-tabs="album"]', setAlbum);
  },
  show() { addEventListener("scroll", onScroll, { passive: true }); },
  hide() { removeEventListener("scroll", onScroll); },
  update() { draw(); }
};
