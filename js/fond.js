// ============================================================
// Stellaire TCG — Fond de l'appli : le classeur géant
// Derrière tout le site, un immense classeur penché : des emplacements de cartes
// à coins coupés. Les Pokémon qu'on possède sont bordés de la couleur de leur
// rareté (cadre d'or pour les Légendaires et Mythiques) ; ceux qui manquent
// sont des emplacements vides avec leur ombre et leur numéro. Le fond se
// remplit au fil de la collection. Tout est immobile (zéro lag).
// CSS : « Fond » dans css/ecrin.css
// ============================================================

const FOND_COLS = 12;
const FOND_ROWS = 12;
const FOND_UNIQUE = 64; // images différentes chargées (les autres cases les répètent)

function fondOwned() {
  const owned = new Set();
  try { for (const key of Object.keys(state.collection || {})) owned.add(Number(key.split("_")[0])); } catch (e) { /* rien */ }
  return owned;
}

const fondShuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Les Pokémon du classeur : un peu moins de la moitié parmi ceux qu'on a, le reste au hasard
function fondIds(n, owned) {
  const ids = fondShuffle(Array.from(owned).filter(id => id >= 1 && id <= TOTAL_DEX)).slice(0, Math.round(n * 0.45));
  const used = new Set(ids);
  while (ids.length < n) {
    const id = 1 + Math.floor(Math.random() * TOTAL_DEX);
    if (used.has(id)) continue;
    used.add(id);
    ids.push(id);
  }
  return fondShuffle(ids);
}

const fondIsStar = id => { const r = DEX[id - 1].normalRarity; return r === "Légendaire" || r === "Mythique"; };
const fondRarityColor = id => (typeof REVEAL_COLORS !== "undefined" && REVEAL_COLORS[DEX[id - 1].normalRarity]) || "#c9a45c";

function fondEl(tag, cls) {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
}

// Une image qui apparaît en fondu une fois chargée
function fondImg(src) {
  const img = new Image();
  img.className = "fd-img";
  img.alt = "";
  img.decoding = "async";
  img.fetchPriority = "low";
  img.onload = () => img.classList.add("on");
  img.onerror = () => img.remove();
  img.src = src;
  return img;
}

function fondSlot(id, owned) {
  const own = owned.has(id);
  const slot = fondEl("div", `fd-slot${own ? " own" : ""}${own && fondIsStar(id) ? " star" : ""}`);
  if (own) slot.style.setProperty("--rc", fondRarityColor(id));
  slot.appendChild(fondImg(getSpriteThumbUrl(id, false, 140)));
  if (!own) {
    const n = fondEl("span", "fd-num");
    n.textContent = String(id).padStart(3, "0");
    slot.appendChild(n);
  }
  return slot;
}

function renderGhostBg() {
  const bg = document.querySelector(".space-bg");
  if (!bg || typeof DEX === "undefined") return;
  bg.querySelectorAll(".fd-layer").forEach(n => n.remove());
  const owned = fondOwned();
  const ids = fondIds(FOND_UNIQUE, owned);
  const layer = fondEl("div", "fd-layer");
  layer.setAttribute("aria-hidden", "true"); // décor : rien à lire pour un lecteur d'écran
  const wall = fondEl("div", "fd-wall");
  const grid = fondEl("div", "fd-grid");
  grid.style.setProperty("--cols", FOND_COLS);
  // Chaque rangée reprend les images avec un décalage : les répétitions ne se voient pas
  for (let k = 0; k < FOND_COLS * FOND_ROWS; k++) {
    const row = Math.floor(k / FOND_COLS);
    grid.appendChild(fondSlot(ids[(k + row * 5) % ids.length], owned));
  }
  wall.appendChild(grid);
  layer.appendChild(wall);
  layer.appendChild(fondEl("div", "fd-grain"));
  bg.appendChild(layer);
}

// Une fois la page prête (et la sauvegarde lue), sans retarder l'affichage
if (document.readyState === "complete") setTimeout(renderGhostBg, 300);
else window.addEventListener("load", () => setTimeout(renderGhostBg, 300), { once: true });
