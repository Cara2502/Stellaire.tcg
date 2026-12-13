// ============================================================
// Stellaire TCG — Fenêtre « choisis une carte »
// Utilisée partout : icône de profil, favoris, équipe, échanges, colis admin.
// openCardPicker({ title, keys, counts, exclude, sortByPower, highlight, empty, note })
//   → Promise<clé de la carte choisie | null>
//   keys   : liste de clés à proposer (par défaut : toutes les cartes du joueur)
//   counts : { clé: nombre } à afficher sur les cartes (par défaut : exemplaires du joueur)
// ============================================================
import { state } from "../core/store.js";
import { html, render, on, fmt } from "../core/dom.js";
import { openSheet } from "../core/ui.js";
import { cardFromKey } from "../data/dex.js";
import { megaFromKey } from "../data/megas.js";
import { getCardPower } from "../game/stats.js";
import { cardHTML } from "./card.js";

const MAX_SHOWN = 90;
export const normalize = text => String(text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function openCardPicker(options = {}) {
  return new Promise(resolve => {
    const exclude = new Set(options.exclude || []);
    const highlight = new Set(options.highlight || []);
    const source = options.keys || Object.keys(state.collection).filter(k => state.collection[k] > 0);
    const cards = source.filter(k => !exclude.has(k)).map(k => cardFromKey(k) || megaFromKey(k)).filter(Boolean);
    if (options.sortByPower) cards.sort((a, b) => getCardPower(b) - getCardPower(a));
    else cards.sort((a, b) => (a.mega ? 2000 : a.dex.id) - (b.mega ? 2000 : b.dex.id) || (a.shiny ? 1 : -1));
    const haystack = new Map(cards.map(c => [c, normalize(c.mega
      ? `${c.mega.nom} mega ${c.mega.code}`
      : `${c.dex.name} ${c.dex.id} ${c.dex.type1} ${c.dex.type2 || ""} ${c.rarity}${c.shiny ? " shiny" : ""}`)]));

    let picked = null;
    const sheet = openSheet({
      title: options.title || "Choisis une carte",
      className: "picker-sheet",
      onClose: () => resolve(picked),
      body: html`
        ${options.note ? html`<p class="hint">${options.note}</p>` : ""}
        <label class="search"><input type="search" placeholder="Nom, numéro ou type" autocomplete="off" enterkeyhint="search"></label>
        <p class="hint picker-info"></p>
        <div class="picker-grid"></div>`
    });
    const grid = sheet.body.querySelector(".picker-grid");
    const info = sheet.body.querySelector(".picker-info");
    const input = sheet.body.querySelector("input");

    function paint() {
      const words = normalize(input.value).split(/\s+/).filter(Boolean);
      const found = words.length ? cards.filter(c => words.every(w => haystack.get(c).includes(w))) : cards;
      if (!found.length) {
        info.textContent = cards.length ? "Aucune carte ne correspond à ta recherche." : (options.empty || "Tu n'as pas encore de cartes : ouvre un booster !");
        grid.replaceChildren();
        return;
      }
      info.textContent = found.length > MAX_SHOWN
        ? `${fmt(found.length)} cartes • les ${MAX_SHOWN} premières sont affichées, utilise la recherche.`
        : `${fmt(found.length)} carte${found.length > 1 ? "s" : ""}`;
      render(grid, found.slice(0, MAX_SHOWN).map(card => html`
        <button class="picker-cell${highlight.has(card.key) ? " is-on" : ""}" type="button" data-key="${card.key}">
          ${cardHTML(card, { mini: true, count: options.counts ? options.counts[card.key] : (state.collection[card.key] || state.megas[card.key] || 0) })}
        </button>`));
    }
    let timer = 0;
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(paint, 120); });
    on(grid, "click", ".picker-cell", (e, cell) => { picked = cell.dataset.key; sheet.close(); });
    paint();
  });
}
