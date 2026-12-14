// ============================================================
// Stellaire TCG — La carte (style « Estampe », repris de Kirameki)
// Le seul endroit du site qui fabrique une carte.
// L'illustration remplit la carte : le Pokémon se tient devant un soleil
// de la couleur de son type, au-dessus d'une mer de vagues. La rareté se
// lit d'un coup d'œil : un ou deux tubes de néon autour de l'image, et
// son kanji dans le sceau en haut à droite. Les coins restent coupés.
// Tout ce qui est DANS la carte est mesuré en « cqw » (% de sa largeur) :
// même rendu dans le classeur, à l'ouverture et dans la fiche.
// ============================================================
import { html, raw, el } from "../core/dom.js";
import { REDUCED_MOTION, REGIONS } from "../core/config.js";
import { RARITY, typeColor, rarityKanji } from "../data/rarity.js";
import { artUrl } from "../data/dex.js";
import { megaName, megaImage, megaBaseDex } from "../data/megas.js";
import { getCardStats, getCardPower, getCardLevel, STAT_KEYS, STAT_LABELS } from "../game/stats.js";

const no3 = id => String(id).padStart(3, "0");
const regionOf = id => (REGIONS.find(r => id >= r.start && id <= r.end) || REGIONS[0]).name;

// Options :
//   count   nombre d'exemplaires (affiché « ×3 » au pied de la carte)
//   level   niveau à afficher (sinon celui du joueur)
//   locked  carte pas encore obtenue (silhouette)
//   mini    version des grilles : nom, image, sceau, néon
//   eager   image chargée tout de suite (ouverture de booster)
//   flag    pastille vermillon en coin (« Nouveau », « ×3 »…)
//   attrs   attributs en plus sur la carte (data-…)
export function cardHTML(card, options = {}) {
  return card.mega ? megaHTML(card, options) : normalHTML(card, options);
}

// Les couches communes : néon, reflets (seulement sous le doigt), sceau, pastille
const tubeHTML = () => raw('<div class="card-glow" aria-hidden="true"><i class="card-tube"></i></div>');
const shineHTML = () => raw('<i class="card-foil" aria-hidden="true"></i><i class="card-glare" aria-hidden="true"></i>');
const flagHTML = o => o.flag ? html`<b class="card-flag">${o.flag === "NEW" ? "Nouveau" : o.flag}</b>` : "";

function normalHTML(card, o) {
  const { dex, shiny, rarity } = card;
  const r = RARITY[rarity];
  const level = o.level || getCardLevel(card.key);
  const types = [dex.type1, dex.type2].filter(Boolean);
  const classes = `card r-${r.slug}${shiny ? " is-shiny" : ""}${o.locked ? " is-locked" : ""}${o.mini ? " is-mini" : ""}`;
  const kind = o.locked ? "Pas encore obtenue" : (shiny ? ["Shiny", ...types] : types).join(" · ");
  const power = o.locked ? 0 : getCardPower(card, level);
  return html`<article class="${classes}" style="--tc:${typeColor(dex.type1)};--tc2:${typeColor(dex.type2 || dex.type1)};--rc:${r.color}" data-key="${card.key}" ${raw(o.attrs || "")}>
    <div class="card-body"><div class="card-face">
      <div class="card-art">
        <i class="card-sun" aria-hidden="true"></i>
        <i class="card-sea" aria-hidden="true"></i>
        <img src="${artUrl(dex.id, shiny)}" alt="" width="475" height="475" loading="${o.eager ? "eager" : "lazy"}" decoding="async" draggable="false">
      </div>
      ${tubeHTML()}
      <header class="card-head">
        <p class="card-kind">${kind}</p>
        <h3 class="card-name">${dex.name}${shiny ? html`<small> ✦</small>` : ""}</h3>
      </header>
      <span class="card-seal" aria-hidden="true">${rarityKanji(rarity)}</span>
      <div class="card-bottom">
        <div class="card-meta">
          ${o.locked ? html`<span></span>` : html`<span class="card-lv" data-lv="${level}">Nv ${level}<i> · ✦ ${power}</i></span>`}
          <span class="card-rar">${rarity}</span>
        </div>
        <footer class="card-foot"><span>${regionOf(dex.id)}${o.count > 1 ? html` · ×${o.count}` : ""}</span><span>#${no3(dex.id)}</span></footer>
      </div>
      ${shineHTML()}
    </div></div>${flagHTML(o)}
  </article>`;
}

function megaHTML(card, o) {
  const m = card.mega;
  const classes = `card r-mg is-mega${o.locked ? " is-locked" : ""}${o.mini ? " is-mini" : ""}`;
  return html`<article class="${classes}" style="--tc:${typeColor(m.types[0])};--tc2:${typeColor(m.types[1] || m.types[0])};--rc:${RARITY["Méga"].color}" data-key="${card.key}" ${raw(o.attrs || "")}>
    <div class="card-body"><div class="card-face">
      <div class="card-art">
        <img class="mega-illu" src="${megaImage(m)}" alt="" width="864" height="1216" loading="${o.eager ? "eager" : "lazy"}" decoding="async" draggable="false">
      </div>
      ${tubeHTML()}
      <header class="card-head">
        <p class="card-kind">${o.locked ? "Pas encore obtenue" : m.forme || "Méga-Évolution"}</p>
        <h3 class="card-name"><small>Méga-</small>${m.nom}</h3>
      </header>
      <span class="card-seal" aria-hidden="true">${rarityKanji("Méga")}</span>
      <div class="card-bottom">
        <div class="card-meta">
          ${o.locked ? html`<span></span>` : html`<span class="card-lv">✦ ${getCardPower(card)}</span>`}
          <span class="card-rar">Méga</span>
        </div>
        <footer class="card-foot"><span>${m.types.join(" · ")}${o.count > 1 ? html` · ×${o.count}` : ""}</span><span>${m.code}</span></footer>
      </div>
      ${shineHTML()}
    </div></div>${flagHTML(o)}
  </article>`;
}

export const cardEl = (card, options) => el(cardHTML(card, options));

// Ce qui n'est plus écrit sur la carte (stats, description) : sous la carte, dans sa fiche
export function cardDetailsHTML(card, level) {
  const stats = getCardStats(card, card.mega ? undefined : level);
  const lore = card.mega ? card.mega.lore : card.dex.lore;
  return html`<div class="card-details">
    <div class="cd-stats">${STAT_KEYS.map(k => html`<div><span>${STAT_LABELS[k]}</span><b>${stats[k]}</b><i style="--w:${Math.min(100, Math.round(stats[k] / 2.6))}%"></i></div>`)}</div>
    ${lore ? html`<p class="cd-lore">${lore}</p>` : ""}
  </div>`;
}

// Nom complet et numéro d'une carte (titres de fenêtres, messages)
export const cardName = card => card.mega ? megaName(card.mega) : card.dex.name + (card.shiny ? " ✦" : "");
export const cardNumber = card => card.mega ? card.mega.code : "#" + no3(card.dex.id);
export const cardBaseDex = card => card.mega ? megaBaseDex(card.mega) : card.dex;

// Dos de carte : l'encre, la mer de vagues et le soleil frappé de 星
export const cardBackHTML = () => raw('<div class="card-back" aria-hidden="true"><i class="back-sun">星</i></div>');

// ---------- Carte qui s'incline sous le doigt ----------
// Utilisé là où une seule carte est mise en valeur (fiche, révélation).
// Les reflets n'existent que pendant qu'on la touche. Renvoie la fonction qui retire l'effet.
export function attachTilt(node) {
  if (REDUCED_MOTION || !node) return () => {};
  node.classList.add("is-live");
  let frame = 0;
  let px = 0.5;
  let py = 0.5;
  const apply = () => {
    frame = 0;
    node.style.setProperty("--rx", `${(0.5 - py) * 18}deg`);
    node.style.setProperty("--ry", `${(px - 0.5) * 20}deg`);
    node.style.setProperty("--gx", `${px * 100}%`);
    node.style.setProperty("--gy", `${py * 100}%`);
    node.style.setProperty("--hyp", Math.min(1, Math.hypot(px - 0.5, py - 0.5) * 2).toFixed(3));
  };
  const move = e => {
    const r = node.getBoundingClientRect();
    px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    node.classList.add("is-tilting");
    if (!frame) frame = requestAnimationFrame(apply);
  };
  const leave = () => {
    node.classList.remove("is-tilting");
    px = py = 0.5;
    if (!frame) frame = requestAnimationFrame(apply);
  };
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerleave", leave);
  node.addEventListener("pointercancel", leave);
  node.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") leave(); });
  return () => {
    node.removeEventListener("pointermove", move);
    node.removeEventListener("pointerleave", leave);
    node.classList.remove("is-live", "is-tilting");
  };
}
