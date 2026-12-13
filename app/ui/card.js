// ============================================================
// Stellaire TCG — La carte
// Le seul endroit du site qui fabrique une carte. Tout ce qui est DANS
// la carte est mesuré en « cqw » (% de sa largeur) : même rendu dans le
// classeur, à l'ouverture et dans la fiche. Les détails affichés
// s'adaptent tout seuls à la taille (voir styles/card.css).
// ============================================================
import { html, raw, el } from "../core/dom.js";
import { REDUCED_MOTION } from "../core/config.js";
import { RARITY, typeColor } from "../data/rarity.js";
import { artUrl } from "../data/dex.js";
import { megaName, megaImage, megaBaseDex } from "../data/megas.js";
import { getCardStats, getCardPower, getCardLevel, STAT_KEYS, STAT_LABELS } from "../game/stats.js";

const no3 = id => String(id).padStart(3, "0");

function statsHTML(stats) {
  return html`<div class="card-stats">${STAT_KEYS.map(k => html`<div><span>${STAT_LABELS[k]}</span><b>${stats[k]}</b><i style="--w:${Math.min(100, Math.round(stats[k] / 2.6))}%"></i></div>`)}</div>`;
}

// Options :
//   count   nombre d'exemplaires (affiché « ×3 »)
//   level   niveau à afficher (sinon celui du joueur)
//   locked  carte pas encore obtenue (silhouette)
//   mini    version légère pour les grilles : nom, image, rareté
//   eager   image chargée tout de suite (ouverture de booster)
//   flag    petit texte en coin (« NOUVEAU », « ▲ »…)
//   attrs   attributs en plus sur la carte (data-…)
export function cardHTML(card, options = {}) {
  return card.mega ? megaHTML(card, options) : normalHTML(card, options);
}

function normalHTML(card, o) {
  const { dex, shiny, rarity } = card;
  const r = RARITY[rarity];
  const level = o.level || getCardLevel(card.key);
  const classes = `card r-${r.slug}${shiny ? " is-shiny" : ""}${o.locked ? " is-locked" : ""}${o.mini ? " is-mini" : ""}`;
  const img = html`<img src="${artUrl(dex.id, shiny)}" alt="" width="475" height="475" loading="${o.eager ? "eager" : "lazy"}" decoding="async" draggable="false">`;
  const head = html`
    <header class="card-head">
      <span class="card-no">${no3(dex.id)}</span>
      <span class="card-name">${dex.name}</span>
      ${o.locked ? "" : html`<span class="card-lv" data-lv="${level}">Nv.${level}</span>`}
    </header>`;
  const flag = o.flag ? html`<b class="card-flag">${o.flag}</b>` : "";

  if (o.mini) {
    return html`<article class="${classes}" style="--rc:${r.color};--tc:${typeColor(dex.type1)}" data-key="${card.key}" ${raw(o.attrs || "")}>
      <div class="card-face"><div class="card-in">
        ${head}
        <div class="card-art">${img}</div>
        <footer class="card-foot"><span class="card-rar">${o.locked ? "Manquante" : rarity}</span>${o.locked ? "" : html`<span class="card-pow">${getCardPower(card, level)}</span>`}</footer>
      </div></div>${shiny ? html`<b class="card-seal">Shiny</b>` : ""}${flag}
    </article>`;
  }

  const body = o.locked
    ? html`<p class="card-missing">Pas encore obtenue</p>`
    : html`
      ${statsHTML(getCardStats(card, level))}
      <p class="card-lore">${dex.lore}</p>
      <footer class="card-foot"><span class="card-set">Stellaire//TCG${o.count > 0 ? html` · ×${o.count}` : ""}</span><span class="card-pow">${getCardPower(card, level)}</span></footer>`;
  return html`<article class="${classes}" style="--rc:${r.color};--tc:${typeColor(dex.type1)}" data-key="${card.key}" ${raw(o.attrs || "")}>
    <div class="card-face"><div class="card-in">
      ${head}
      <div class="card-art">${img}</div>
      <div class="card-meta">
        <span class="card-rar">${rarity}</span>
        <span class="card-types">${[dex.type1, dex.type2].filter(Boolean).map(t => html`<b style="--c:${typeColor(t)}">${t}</b>`)}</span>
      </div>
      ${body}
    </div></div>${shiny ? html`<b class="card-seal">Shiny</b>` : ""}${flag}
  </article>`;
}

function megaHTML(card, o) {
  const m = card.mega;
  const stats = getCardStats(card);
  const tc = typeColor(m.types[0]);
  const tc2 = typeColor(m.types[1] || m.types[0]);
  const classes = `card is-mega${o.locked ? " is-locked" : ""}${o.mini ? " is-mini" : ""}`;
  return html`<article class="${classes}" style="--rc:${RARITY["Méga"].color};--tc:${tc};--tc2:${tc2}" data-key="${card.key}" ${raw(o.attrs || "")}>
    <div class="card-face"><div class="card-in">
      <img class="mega-illu" src="${megaImage(m)}" alt="" width="864" height="1216" loading="${o.eager ? "eager" : "lazy"}" decoding="async" draggable="false">
      <header class="card-head">
        <span class="card-no">${m.code}</span>
        <span class="card-name"><small>Méga</small>${m.nom}</span>
      </header>
      ${o.mini ? "" : html`
      <div class="mega-panel">
        <div class="card-meta">
          <span class="card-rar">${m.forme || "Méga-Évolution"}</span>
          <span class="card-types">${m.types.map(t => html`<b style="--c:${typeColor(t)}">${t}</b>`)}</span>
        </div>
        ${o.locked ? html`<p class="card-missing">Pas encore obtenue</p>` : html`
        ${statsHTML(stats)}
        <p class="card-lore">${m.lore}</p>
        <footer class="card-foot"><span class="card-set">Stellaire//TCG${o.count > 0 ? html` · ×${o.count}` : ""}</span><span class="card-pow">${getCardPower(card)}</span></footer>`}
      </div>`}
    </div></div>${o.flag ? html`<b class="card-flag">${o.flag}</b>` : ""}
  </article>`;
}

export const cardEl = (card, options) => el(cardHTML(card, options));

// Nom complet et numéro d'une carte (titres de fenêtres, messages)
export const cardName = card => card.mega ? megaName(card.mega) : card.dex.name + (card.shiny ? " ✦" : "");
export const cardNumber = card => card.mega ? card.mega.code : "#" + no3(card.dex.id);
export const cardBaseDex = card => card.mega ? megaBaseDex(card.mega) : card.dex;

// Dos de carte (ouverture de booster)
export const cardBackHTML = () => html`<div class="card-back" aria-hidden="true"><img src="img/dos-carte.webp" alt="" draggable="false"></div>`;

// ---------- Carte qui s'incline sous le doigt ----------
// Utilisé là où une seule carte est mise en valeur (fiche, révélation).
// Renvoie la fonction qui retire l'effet.
export function attachTilt(node) {
  if (REDUCED_MOTION) return () => {};
  node.classList.add("is-live");
  let frame = 0;
  let px = 0.5;
  let py = 0.5;
  const apply = () => {
    frame = 0;
    node.style.setProperty("--rx", `${(0.5 - py) * 16}deg`);
    node.style.setProperty("--ry", `${(px - 0.5) * 18}deg`);
    node.style.setProperty("--gx", `${px * 100}%`);
    node.style.setProperty("--gy", `${py * 100}%`);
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
