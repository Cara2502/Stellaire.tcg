// ============================================================
// Stellaire TCG — Page « Ouvrir »
// Le booster en vitrine, les boutons d'ouverture (×1, ×5, ×10)
// et la réserve de boosters du joueur.
// ============================================================
import { html, render, on, icon, fmt, plural } from "../core/dom.js";
import { HOURLY_BOOSTER_REFILL, MEGA_CHANCE, getRefillTimerText } from "../core/config.js";
import { state, totalBoosters } from "../core/store.js";
import { toast } from "../core/ui.js";
import { specialPackCount } from "../game/economy.js";
import { packInfo, packImage, packsAvailable, ownedPackIds, oddsRows, openPacks } from "../game/packs.js";
import { startReveal } from "../ui/reveal.js";

let root;
let selected = "standard";
const percent = n => `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;

function open(n) {
  const result = openPacks(selected, n);
  if (result.error) { toast(result.error, "bad"); return; }
  startReveal(result);
}

function paintHero() {
  if (selected !== "standard" && packsAvailable(selected) <= 0) selected = "standard";
  const info = packInfo(selected);
  const have = packsAvailable(selected);
  const standard = selected === "standard";
  const hero = root.querySelector(".op-hero");
  hero.style.setProperty("--c", info.color);
  hero.classList.toggle("is-empty", have <= 0);
  const img = hero.querySelector(".op-pack img");
  if (img.getAttribute("src") !== packImage(selected)) img.src = packImage(selected);
  hero.querySelector(".op-name").textContent = info.name;
  hero.querySelector(".op-desc").textContent = info.desc;
  render(hero.querySelector(".op-chips"), standard
    ? html`
      <span title="Boosters gratuits">${icon("gift")}<b>${state.hourlyFree}</b>/${HOURLY_BOOSTER_REFILL} gratuits</span>
      <span title="Boosters gagnés ou achetés">${icon("plus")}<b>${fmt(state.boosters)}</b> bonus</span>
      <span title="Prochains boosters gratuits">${icon("clock")}<b class="op-timer">${getRefillTimerText()}</b></span>`
    : html`<span><b>×${fmt(have)}</b> en réserve</span>`);
  const main = hero.querySelector('[data-open="1"]');
  main.disabled = have <= 0;
  main.textContent = have > 0 ? "Ouvrir un booster" : standard ? "Plus de booster" : "Plus de ce booster";
  for (const n of [5, 10]) hero.querySelector(`[data-open="${n}"]`).disabled = have < n;
  hero.querySelector(".op-tap").hidden = have <= 0;
}

function paintInventory() {
  const owned = ownedPackIds();
  const total = totalBoosters() + specialPackCount();
  root.querySelector(".op-total").textContent = plural(total, "booster");
  const tiles = [{ id: "standard", n: totalBoosters() }, ...owned.map(id => ({ id, n: state.packs[id] }))];
  render(root.querySelector(".op-grid"), html`
    ${tiles.map(t => {
      const info = packInfo(t.id);
      return html`<button class="op-tile ${t.id === selected ? "is-on" : ""} ${t.n <= 0 ? "is-empty" : ""}" type="button" data-pack="${t.id}" style="--c:${info.color}" aria-label="${info.name} : ${t.n}" aria-pressed="${t.id === selected}">
        <img src="${packImage(t.id)}" alt="" loading="lazy" width="80" height="128">
        <b>×${fmt(t.n)}</b>
        <span>${info.short}</span>
      </button>`;
    })}
    ${owned.length ? "" : html`<p class="hint op-grid-hint">Tes boosters de type, de région, Shiny et Légendaires apparaîtront ici. Achète-les dans la <b>Boutique</b> ou gagne-les dans l'<b>Arène</b> et les <b>quêtes</b>.</p>`}`);
}

export const view = {
  topics: ["boosters", "shop"],
  mount(node) {
    root = node;
    render(root, html`
      <div class="op-layout">
        <section class="op-hero">
          <button class="op-pack" type="button" data-open="tap" aria-label="Ouvrir un booster">
            <span class="op-rays" aria-hidden="true"></span>
            <img src="img/boosters/standard.webp" alt="" width="250" height="400">
            <span class="op-tap">Touche pour ouvrir</span>
          </button>
          <h1 class="op-name"></h1>
          <p class="op-desc"></p>
          <div class="op-chips"></div>
          <div class="op-row">
            <button class="btn btn-gold btn-big" type="button" data-open="1"></button>
            <button class="btn btn-big op-multi" type="button" data-open="5" aria-label="Ouvrir 5 boosters">×5</button>
            <button class="btn btn-big op-multi" type="button" data-open="10" aria-label="Ouvrir 10 boosters">×10</button>
          </div>
          <details class="op-odds">
            <summary>Probabilités par carte ${icon("down")}</summary>
            <ul>
              ${oddsRows().map(([label, chance]) => html`<li><span>${label}</span><b>${percent(chance)}</b></li>`)}
              <li class="mega"><span>Méga (par booster)</span><b>${percent(MEGA_CHANCE)}</b></li>
            </ul>
          </details>
        </section>
        <section class="op-side">
          <div class="sec-head"><h2 class="sec-title">Mes boosters</h2><span class="tag op-total"></span></div>
          <p class="hint">Touche un booster pour le mettre en vitrine et l'ouvrir.</p>
          <div class="op-grid"></div>
        </section>
      </div>`);
    on(root, "click", "[data-open]", (e, btn) => open(btn.dataset.open === "tap" ? 1 : Number(btn.dataset.open)));
    on(root, "click", "[data-pack]", (e, btn) => {
      selected = btn.dataset.pack;
      paintHero();
      for (const tile of root.querySelectorAll(".op-tile")) {
        const active = tile.dataset.pack === selected;
        tile.classList.toggle("is-on", active);
        tile.setAttribute("aria-pressed", active);
      }
      if (matchMedia("(max-width: 1023px)").matches) scrollTo({ top: 0, behavior: "smooth" });
    });
  },
  update() {
    paintHero();
    paintInventory();
  },
  tick() {
    const timer = root.querySelector(".op-timer");
    if (timer) timer.textContent = getRefillTimerText();
  }
};

// Met un booster en vitrine depuis une autre page (boutique, récompense…)
export function selectPack(id) { selected = id; }
