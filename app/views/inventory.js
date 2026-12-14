// ============================================================
// Stellaire TCG — Page « Inventaire » (onglet de Boosters)
// Les boosters qu'on possède : gagnés en quête, en mission, en mini-jeu,
// reçus en cadeau ou achetés. On touche un booster pour l'ouvrir ;
// « ×N » en ouvre plusieurs d'un coup.
// Les boosters gratuits de l'heure restent dans le carrousel de Boosters.
// ============================================================
import { html, render, on, fmt, plural } from "../core/dom.js";
import { state } from "../core/store.js";
import { toast } from "../core/ui.js";
import { go } from "../core/router.js";
import { packInfo, ownedPackIds, openPacks } from "../game/packs.js";
import { packHTML } from "../ui/pack.js";
import { startReveal, revealActive } from "../ui/reveal.js";
import { selectPack } from "./open.js";

let root;

// Le Standard bonus d'abord (state.boosters), puis les boosters spéciaux
function stock() {
  const list = [];
  if (state.boosters > 0) list.push({ id: "standard", n: state.boosters });
  for (const id of ownedPackIds()) list.push({ id, n: state.packs[id] });
  return list;
}

function open(id, n) {
  if (revealActive()) return;
  const result = openPacks(id, n);
  if (result.error) { toast(result.error, "bad"); return; }
  startReveal(result);
}

function paint() {
  const list = stock();
  const total = list.reduce((a, p) => a + p.n, 0);
  render(root, html`
    <header class="page-head">
      <h1 class="page-title" data-jp="蔵">Inventaire</h1>
    </header>
    ${list.length ? html`
      <p class="iv-sum">${plural(total, "booster")} à ouvrir</p>
      <div class="iv-grid">${list.map(({ id, n }) => {
        const info = packInfo(id);
        const many = Math.min(10, n);
        return html`
          <article class="iv-item" style="--c:${info.color}">
            <button class="iv-pack" type="button" data-open="${id}" data-n="1" aria-label="Ouvrir ${info.name}">
              ${packHTML(id, { still: true })}
              <b class="iv-count">×${fmt(n)}</b>
            </button>
            <h3>${info.short}</h3>
            <p>${id === "standard" ? "Gagnés en jouant" : info.desc}</p>
            <div class="iv-acts">
              <button class="btn btn-gold btn-sm" type="button" data-open="${id}" data-n="1"><span>Ouvrir</span></button>
              ${many > 1 ? html`<button class="btn btn-sm" type="button" data-open="${id}" data-n="${many}">×${many}</button>` : ""}
            </div>
          </article>`;
      })}</div>`
    : html`
      <div class="empty iv-empty">
        <span class="iv-seal" aria-hidden="true">蔵</span>
        <h3>Aucun booster en réserve</h3>
        <p>Les quêtes, les missions, les mini-jeux et les cadeaux te donnent des boosters : ils t'attendront ici.</p>
        <button class="btn btn-gold" type="button" data-shop><span>Voir tous les boosters</span></button>
      </div>`}`);
}

export const view = {
  topics: ["boosters"],
  mount(node) {
    root = node;
    on(root, "click", "[data-open]", (e, btn) => open(btn.dataset.open, Number(btn.dataset.n) || 1));
    on(root, "click", "[data-shop]", () => { selectPack("standard"); go("boosters"); });
  },
  update: paint
};
