// ============================================================
// Stellaire TCG — Page « Boosters » (repris de Kirameki)
// Tous les boosters du joueur dans un carrousel posé sur le soleil
// rouge : celui du milieu est le choisi (on glisse pour choisir, on
// touche un voisin pour l'amener au milieu, on touche le choisi pour
// l'ouvrir). Sous le carrousel : un sceau par booster, son nom, ce
// qu'il contient, puis « Ouvrir » et « ×N » en bas de l'écran.
// ============================================================
import { html, render, on, fmt, plural } from "../core/dom.js";
import { HOURLY_BOOSTER_REFILL, MEGA_CHANCE, REDUCED_MOTION, getRefillTimerText } from "../core/config.js";
import { state, totalBoosters } from "../core/store.js";
import { toast, openSheet } from "../core/ui.js";
import { RARITY, rarityKanji } from "../data/rarity.js";
import { packInfo, packsAvailable, ownedPackIds, oddsRows, openPacks } from "../game/packs.js";
import { packHTML } from "../ui/pack.js";
import { startReveal, revealActive } from "../ui/reveal.js";

let root;
let selected = "standard";
let ids = [];
let frame = 0;
let settle = 0;
const percent = n => `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
const $ = sel => root.querySelector(sel);

function open(n) {
  // Double tape sur « Ouvrir » (iPhone) : la 2e ne doit pas dépenser un booster sans l'ouvrir
  if (revealActive()) return;
  const result = openPacks(selected, n);
  if (result.error) { toast(result.error, "bad"); return; }
  startReveal(result);
}

function openOdds() {
  openSheet({
    title: "Les chances, carte par carte",
    body: html`
      <ul class="op-odds">
        ${oddsRows().map(([label, chance]) => {
          const r = RARITY[label] || RARITY["Shiny R"];
          return html`<li style="--rc:${r.color}"><span><i>${rarityKanji(RARITY[label] ? label : "Shiny R")}</i>${label}</span><b>${percent(chance)}</b></li>`;
        })}
        <li style="--rc:${RARITY["Méga"].color}"><span><i>${rarityKanji("Méga")}</i>Méga (par booster)</span><b>${percent(MEGA_CHANCE)}</b></li>
      </ul>
      <p class="hint" style="margin-top:12px">Les boosters de type et de région suivent les mêmes chances, avec les Pokémon de leur type ou de leur région.</p>`
  });
}

// ---------- Le carrousel ----------
// Chaque booster reçoit sa distance au milieu : il se penche et rapetisse en s'éloignant
function paintScroll() {
  frame = 0;
  const rail = $(".op-carousel");
  if (!rail) return null;
  const mid = rail.scrollLeft + rail.clientWidth / 2;
  let best = null;
  let bestD = Infinity;
  for (const btn of rail.children) {
    const centre = btn.offsetLeft + btn.offsetWidth / 2;
    const d = (centre - mid) / (btn.offsetWidth + 4);
    const k = Math.min(1, Math.abs(d));
    btn.style.setProperty("--k", k.toFixed(3));
    btn.style.setProperty("--s", Math.max(-1, Math.min(1, d)).toFixed(3));
    btn.toggleAttribute("data-near", k < 0.5);
    if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = btn.dataset.pack; }
  }
  return best;
}
function centre(id, smooth) {
  const rail = $(".op-carousel");
  const btn = rail && rail.querySelector(`[data-pack="${CSS.escape(id)}"]`);
  if (!btn) return;
  rail.scrollTo({ left: btn.offsetLeft - (rail.clientWidth - btn.offsetWidth) / 2, behavior: smooth && !REDUCED_MOTION ? "smooth" : "auto" });
  paintScroll();
}
function onScroll() {
  if (!frame) frame = requestAnimationFrame(paintScroll);
  clearTimeout(settle);
  // Quand le carrousel s'arrête, le booster du milieu devient le choisi
  settle = setTimeout(() => {
    const id = paintScroll();
    if (id && id !== selected) choose(id, false);
  }, 110);
}

function paintCarousel() {
  const list = ["standard", ...ownedPackIds()];
  if (!list.includes(selected)) selected = "standard";
  const same = list.length === ids.length && list.every((id, i) => id === ids[i]);
  ids = list;
  if (!same) {
    render($(".op-carousel"), list.map((id, i) => html`<button type="button" data-pack="${id}" aria-label="${packInfo(id).name}"><span class="op-slot">${packHTML(id, { still: true, eager: i < 3 })}</span></button>`));
    render($(".op-seals"), list.map(id => {
      const info = packInfo(id);
      return html`<button type="button" data-seal="${id}" tabindex="-1">${info.kanji}<b>${info.short}</b></button>`;
    }).concat(html`<button type="button" class="op-shop" data-goto="shop">市<b>Boutique</b></button>`));
    requestAnimationFrame(() => centre(selected, false));
  }
  for (const btn of root.querySelectorAll(".op-carousel > button")) btn.classList.toggle("is-empty", packsAvailable(btn.dataset.pack) <= 0);
}

function paintSeals() {
  const box = $(".op-seals");
  for (const b of box.querySelectorAll("[data-seal]")) b.setAttribute("aria-pressed", b.dataset.seal === selected);
  const on = box.querySelector('[aria-pressed="true"]');
  if (on && box.offsetParent && box.scrollWidth > box.clientWidth) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: REDUCED_MOTION ? "auto" : "smooth" });
}

// ---------- Ce qu'est le booster choisi ----------
function paintDetails() {
  const info = packInfo(selected);
  const have = packsAvailable(selected);
  const standard = selected === "standard";
  const kind = standard ? "Le booster de tous les jours" : selected === "shiny" || selected === "legend" ? "Booster rare" : selected.startsWith("type:") ? "Booster de type" : "Booster de région";
  const name = info.name.replace(/^Booster /, "");
  render($(".op-details"), html`
    <p class="op-kind kicker">${kind}</p>
    <h1 class="op-name${name.length > 9 ? " is-long" : ""}"><span>${name}</span><span class="jp" aria-hidden="true">${info.kanji}</span></h1>
    <p class="op-desc">${info.desc}</p>
    <div class="op-chips">
      ${standard
        ? html`<span>Gratuits <b>${state.hourlyFree}/${HOURLY_BOOSTER_REFILL}</b></span>
          ${state.boosters > 0 ? html`<span>Bonus <b>${fmt(state.boosters)}</b></span>` : ""}
          <span>Recharge <b class="op-timer">${getRefillTimerText()}</b></span>`
        : html`<span class="${have > 0 ? "" : "is-gold"}">En réserve <b>${fmt(have)}</b></span>`}
      <button type="button" data-odds>Taux</button>
    </div>`);

  const many = Math.min(10, have);
  const main = $('[data-open="1"]');
  main.disabled = have <= 0;
  render(main, html`<span>${have > 0 ? "Ouvrir" : standard ? `Prochain booster dans ${getRefillTimerText()}` : "Plus de ce booster"}</span>`);
  const multi = $('[data-open="many"]');
  multi.disabled = many < 2;
  multi.hidden = many < 2;
  multi.textContent = `×${Math.max(2, many)}`;
  multi.setAttribute("aria-label", `Ouvrir ${plural(Math.max(2, many), "booster")} d'un coup`);
}

function choose(id, scroll) {
  selected = id;
  paintSeals();
  paintDetails();
  // Le nom et la description arrivent en glissant
  const box = $(".op-details");
  box.style.animation = "none";
  void box.offsetWidth;
  box.style.animation = "";
  if (scroll) centre(id, true);
}

export const view = {
  topics: ["boosters", "shop"],
  mount(node) {
    root = node;
    ids = [];
    render(root, html`
      <div class="op">
        <div class="op-scene">
          <span class="sun" aria-hidden="true"></span>
          <span class="waves" aria-hidden="true"></span>
          <div class="op-carousel"></div>
        </div>
        <div class="op-info">
          <div class="op-seals" aria-hidden="true"></div>
          <div class="op-details"></div>
          <div class="op-bar">
            <button class="btn btn-gold" type="button" data-open="1"></button>
            <button class="btn op-many" type="button" data-open="many"></button>
          </div>
        </div>
      </div>`);
    $(".op-carousel").addEventListener("scroll", onScroll, { passive: true });
    on(root, "click", ".op-carousel > button", (e, btn) => {
      const id = btn.dataset.pack;
      if (id !== selected) { choose(id, true); return; }
      if (packsAvailable(id) > 0) open(1);
    });
    on(root, "click", "[data-seal]", (e, btn) => choose(btn.dataset.seal, true));
    on(root, "click", "[data-odds]", openOdds);
    on(root, "click", "[data-open]", (e, btn) => open(btn.dataset.open === "many" ? Math.min(10, packsAvailable(selected)) : 1));
  },
  update() {
    paintCarousel();
    paintSeals();
    paintDetails();
  },
  show() {
    // On peut arriver ici avec un autre booster choisi (boutique, récompense) : on redessine tout
    paintCarousel();
    paintSeals();
    paintDetails();
    requestAnimationFrame(() => centre(selected, false));
  },
  tick() {
    const timer = $(".op-timer");
    if (timer) timer.textContent = getRefillTimerText();
    const wait = $('[data-open="1"]:disabled span');
    if (wait && selected === "standard" && totalBoosters() <= 0) wait.textContent = `Prochain booster dans ${getRefillTimerText()}`;
  }
};

// Met un booster au milieu du carrousel depuis une autre page (boutique, récompense…)
export function selectPack(id) { selected = id; }
