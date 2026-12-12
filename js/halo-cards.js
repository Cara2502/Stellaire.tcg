// ============================================================
// Stellaire TCG — Cartes « Halo » (le style de toutes les cartes du jeu)
// Même famille que les cartes Méga : cadre en métal (selon la rareté),
// liseré, gemmes aux coins coupés, grand halo de la couleur des types
// derrière le Pokémon, nom en grand en haut, panneau de verre en bas.
//   Commune : bronze • Peu commune : argent vert • Rare : acier bleu
//   Ultra Rare : améthyste • Légendaire : or • Mythique : or rose
//   Shiny : nacre irisée (de plus en plus riche jusqu'au Shiny Stellaire)
//   Méga : son propre style (js/mega-cards.js), au sommet de la famille.
// Tout ce qui est DANS la carte est en « cqw » (% de la largeur de la carte).
// ============================================================

const HALO_TYPE_COLORS = {
  "Normal": "#c9c2a6", "Feu": "#ff7a3d", "Eau": "#4ea8ff", "Plante": "#52d67a",
  "Électrik": "#ffd93d", "Glace": "#8ce8ff", "Combat": "#e0573b", "Poison": "#b866e8",
  "Sol": "#e0b25c", "Vol": "#9db4ff", "Psy": "#ff6fb0", "Insecte": "#a8d13c",
  "Roche": "#c4a76a", "Spectre": "#8a72d8", "Dragon": "#7a6bff", "Ténèbres": "#8a7363",
  "Acier": "#a9c0d6", "Fée": "#ff9ee0"
};

const haloTypeColor = t => HALO_TYPE_COLORS[t] || "#9fb3d1";

function buildHaloCard(cardObj, options = {}) {
  const { ownedCount = 1, locked = false } = options;
  const dex = cardObj.dex;
  const key = `${dex.id}_${cardObj.shiny ? "S" : "N"}`;
  const level = options.level || getCardLevel(key);
  const full = { dex, shiny: cardObj.shiny, rarity: cardObj.rarity, key };
  const upgradable = !locked && !options.noClick && (state.collection[key] || 0) > 0 && canUpgradeCard(full);

  const card = document.createElement("div");
  card.className = "tcg-card style-halo" + (locked ? " locked" : "") + (cardObj.shiny ? " is-shiny" : "") + (upgradable ? " can-upgrade" : "");
  card.setAttribute("data-rarity", cardObj.rarity);
  card.style.setProperty("--tc", haloTypeColor(dex.type1));
  card.style.setProperty("--tc2", haloTypeColor(dex.type2 || dex.type1));

  const types = [dex.type1, dex.type2].filter(Boolean)
    .map(t => `<b style="--c:${haloTypeColor(t)}">${escapeHTML(t)}</b>`).join("");
  let panel;
  if (locked) {
    panel = `<div class="hl-missing">Manquante</div>`;
  } else {
    const st = getCardStats(full, level);
    const stat = (k, label) => `<div class="hl-s"><span class="k">${label}</span><span class="bar"><i style="width:${Math.min(100, Math.round(st[k] / 1.8))}%"></i></span><span class="v">${st[k]}</span></div>`;
    panel = `
      <div class="hl-row"><span class="hl-rar">${escapeHTML(cardObj.rarity)}</span><span class="hl-types">${types}</span></div>
      <div class="hl-stats">${stat("pv", "PV")}${stat("atq", "ATQ")}${stat("def", "DÉF")}${stat("vit", "VIT")}</div>
      <p class="hl-lore">${escapeHTML(dex.lore)}</p>
      <footer class="hl-foot"><span>× ${ownedCount} · Niv. ${level}</span><span>Stellaire TCG · ${String(dex.id).padStart(3, "0")}/${TOTAL_DEX}</span></footer>`;
  }

  card.innerHTML = `
    <div class="hl-frame"></div>
    <div class="hl-bezel"></div>
    <div class="hl-inner">
      <div class="hl-sky" aria-hidden="true"></div>
      <div class="hl-ring" aria-hidden="true"></div>
      <div class="hl-ground" aria-hidden="true"></div>
      <div class="hl-art"></div>
      <div class="hl-holo" aria-hidden="true"></div>
      <header class="hl-head">
        <div class="hl-name"><small>N°${String(dex.id).padStart(3, "0")}</small>${escapeHTML(dex.name)}</div>
      </header>
      <section class="hl-panel">${panel}</section>
    </div>
    <div class="hl-sweep" aria-hidden="true"></div>
    <i class="hl-gem tl" aria-hidden="true"></i><i class="hl-gem br" aria-hidden="true"></i>`;

  const img = document.createElement("img");
  img.src = getSpriteUrl(dex.id, cardObj.shiny);
  img.alt = dex.name;
  img.loading = options.eager ? "eager" : "lazy";
  img.decoding = "async";
  img.onerror = function () {
    if (!this.dataset.fb) {
      this.dataset.fb = "1";
      this.src = getFallbackSprite(dex.id);
    }
  };
  card.querySelector(".hl-art").appendChild(img);

  if (upgradable) {
    const up = document.createElement("span");
    up.className = "upgrade-flag";
    up.textContent = "▲";
    up.title = "Amélioration possible";
    card.appendChild(up);
  }
  if (!options.noClick) card.addEventListener("click", () => openCardModal(cardObj, ownedCount));
  return card;
}

// ---------- Carte qu'on incline du doigt (fiche d'une carte) ----------
// La carte suit le doigt (ou la souris) en 3D, avec un reflet de lumière qui glisse dessus.
// Sans contact, elle se balance doucement toute seule.
function attachCardTilt(card) {
  if (!card || card.dataset.tilt) return;
  card.dataset.tilt = "1";
  card.classList.add("can-tilt");
  const glare = document.createElement("span");
  glare.className = "card-glare";
  glare.setAttribute("aria-hidden", "true");
  card.appendChild(glare);
  let raf = 0;
  const move = e => {
    const r = card.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      card.classList.add("is-tilting");
      card.style.setProperty("--ry", `${(x - 0.5) * 26}deg`);
      card.style.setProperty("--rx", `${(0.5 - y) * 22}deg`);
      card.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    });
  };
  const leave = () => {
    cancelAnimationFrame(raf);
    card.classList.remove("is-tilting");
    card.style.setProperty("--rx", "0deg");
    card.style.setProperty("--ry", "0deg");
  };
  card.addEventListener("pointerdown", move);
  card.addEventListener("pointermove", move);
  card.addEventListener("pointerup", leave);
  card.addEventListener("pointercancel", leave);
  card.addEventListener("pointerleave", leave);
}
