// ============================================================
// Stellaire TCG — Page « Boosters » (repris de Kirameki)
// TOUS les boosters du jeu dans un carrousel posé sur le soleil rouge :
// Légendaire, Standard, Shiny, puis un par type et un par région.
// Celui du milieu est le choisi (on glisse pour choisir, on touche un
// voisin pour l'amener au milieu, on touche le choisi pour l'ouvrir).
// Sous le carrousel : un sceau par booster, son nom, ce qu'il contient,
// son prix, puis en bas « Ouvrir » (si on en a) ou « Acheter et ouvrir ».
// Les boosters gagnés ou achetés attendent aussi dans l'onglet Inventaire.
// ============================================================
import { html, render, on, fmt, plural } from "../core/dom.js";
import { HOURLY_BOOSTER_REFILL, MAX_SHOP_BOOSTERS_PER_DAY, MEGA_CHANCE, REDUCED_MOTION, REGIONS, getRefillTimerText, getWeekEndText } from "../core/config.js";
import { state } from "../core/store.js";
import { toast, openSheet } from "../core/ui.js";
import { sfx } from "../core/sound.js";
import { RARITY, TYPES, rarityKanji } from "../data/rarity.js";
import { packInfo, packsAvailable, packPrice, buyPack, shopBuysLeft, weeklyPackBought, oddsRows, openPacks } from "../game/packs.js";
import { packHTML } from "../ui/pack.js";
import { startReveal, revealActive } from "../ui/reveal.js";

// Légendaire à gauche du Standard : comme sur Kirameki, le booster du jour a des voisins des deux côtés
const ALL = ["legend", "standard", "shiny",
  ...[...TYPES].sort((a, b) => a.localeCompare(b, "fr")).map(t => `type:${t}`),
  ...REGIONS.map(r => `region:${r.gen}`)];
// Seuls les boosters proches du milieu sont dessinés (30 dessins d'un coup, c'est lourd)
const NEAR = 3;

let root;
let selected = "standard";
let frame = 0;
let settle = 0;
const percent = n => `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
const $ = sel => root.querySelector(sel);
const coin = n => html`<i class="coin" aria-hidden="true"></i>${fmt(n)}`;
const isWeekly = id => id === "shiny" || id === "legend";

// Peut-on acheter ce booster maintenant ? "" si oui, sinon la raison.
function blocked(id) {
  if (isWeekly(id)) { if (weeklyPackBought(id)) return `Revient dans ${getWeekEndText()}`; }
  else if (shopBuysLeft() <= 0) return "Limite d'achats du jour atteinte";
  if (state.coins < packPrice(id)) return "Pas assez de pièces";
  return "";
}

function open(id, n) {
  // Double tape sur « Ouvrir » (iPhone) : la 2e ne doit pas dépenser un booster sans l'ouvrir
  if (revealActive()) return;
  const result = openPacks(id, n);
  if (result.error) { toast(result.error, "bad"); return; }
  startReveal(result);
}

function buyAndOpen(id) {
  if (revealActive()) return;
  const result = buyPack(id);
  if (result.error) { sfx.bad(); toast(result.error, "bad"); return; }
  sfx.coin();
  open(id, 1);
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
    if (Math.abs(d) <= NEAR) fill(btn);
    if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = btn.dataset.pack; }
  }
  return best;
}
// Dessine le booster d'une case du carrousel (une seule fois)
function fill(btn) {
  const slot = btn.firstElementChild;
  if (slot.childElementCount) return;
  render(slot, packHTML(btn.dataset.pack, { still: true, eager: true }));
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

// La pastille « ×N » sur les boosters qu'on a en stock
function paintStock() {
  for (const btn of root.querySelectorAll(".op-carousel > button")) {
    const n = packsAvailable(btn.dataset.pack);
    const tag = btn.querySelector(".op-have");
    tag.hidden = n <= 0;
    tag.textContent = `×${fmt(n)}`;
  }
  for (const b of root.querySelectorAll("[data-seal]")) b.classList.toggle("has-stock", packsAvailable(b.dataset.seal) > 0);
}

function paintSeals() {
  const box = $(".op-seals");
  for (const b of box.querySelectorAll("[data-seal]")) b.setAttribute("aria-pressed", b.dataset.seal === selected);
  const on = box.querySelector('[aria-pressed="true"]');
  if (!on || !box.offsetParent || box.scrollWidth <= box.clientWidth) return;
  // Position du sceau dans le rail (offsetLeft dépend de la mise en page : téléphone ou ordinateur)
  const x = on.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
  box.scrollTo({ left: x - (box.clientWidth - on.offsetWidth) / 2, behavior: REDUCED_MOTION ? "auto" : "smooth" });
}

// ---------- Ce qu'est le booster choisi ----------
function paintDetails() {
  const id = selected;
  const info = packInfo(id);
  const have = packsAvailable(id);
  const standard = id === "standard";
  const kind = standard ? "Le booster de tous les jours" : isWeekly(id) ? "Booster de la semaine" : id.startsWith("type:") ? "Booster de type" : "Booster de région";
  const name = info.name.replace(/^Booster /, "");
  const buysLeft = shopBuysLeft();
  render($(".op-details"), html`
    <p class="op-kind kicker">${kind}</p>
    <h1 class="op-name${name.length > 9 ? " is-long" : ""}"><span>${name}</span><span class="jp" aria-hidden="true">${info.kanji}</span></h1>
    <p class="op-desc">${info.desc}</p>
    <div class="op-chips">
      ${standard ? html`<span>Gratuits <b>${state.hourlyFree}/${HOURLY_BOOSTER_REFILL}</b></span>
        <span>Recharge <b class="op-timer">${getRefillTimerText()}</b></span>` : ""}
      ${have > 0 ? html`<span class="is-on">En stock <b>${fmt(have)}</b></span>` : ""}
      <span>Prix <b>${coin(packPrice(id))}</b></span>
      ${isWeekly(id)
        ? html`<span>${weeklyPackBought(id) ? html`Revient dans <b>${getWeekEndText()}</b>` : html`<b>1</b> par semaine`}</span>`
        : html`<span>Achats du jour <b>${buysLeft}/${MAX_SHOP_BOOSTERS_PER_DAY}</b></span>`}
      <button type="button" data-odds>Taux</button>
    </div>`);

  // En bas : « Ouvrir » si on en a, sinon « Acheter et ouvrir »
  const main = $("[data-main]");
  const multi = $("[data-many]");
  const many = Math.min(10, have);
  const why = blocked(id);
  if (have > 0) {
    main.dataset.main = "open";
    main.disabled = false;
    render(main, html`<span>Ouvrir</span>`);
  } else {
    main.dataset.main = "buy";
    main.disabled = !!why;
    render(main, why
      ? html`<span>${standard && state.hourlyFree < HOURLY_BOOSTER_REFILL ? `Gratuit dans ${getRefillTimerText()}` : why}</span>`
      : html`<span>Acheter et ouvrir · ${coin(packPrice(id))}</span>`);
  }
  multi.hidden = many < 2;
  multi.textContent = `×${many}`;
  multi.setAttribute("aria-label", `Ouvrir ${plural(many, "booster")} d'un coup`);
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

function paintAll() {
  paintStock();
  paintSeals();
  paintDetails();
}

export const view = {
  topics: ["boosters", "shop", "coins"],
  mount(node) {
    root = node;
    render(root, html`
      <div class="op">
        <div class="op-scene">
          <span class="sun" aria-hidden="true"></span>
          <span class="waves" aria-hidden="true"></span>
          <div class="op-carousel">${ALL.map(id => html`
            <button type="button" data-pack="${id}" aria-label="${packInfo(id).name}"><span class="op-slot"></span><b class="op-have" hidden></b></button>`)}
          </div>
        </div>
        <div class="op-info">
          <div class="op-seals" aria-hidden="true">${ALL.map(id => {
            const info = packInfo(id);
            return html`<button type="button" data-seal="${id}" tabindex="-1">${info.kanji}<b>${info.short}</b></button>`;
          })}</div>
          <div class="op-details"></div>
          <div class="op-bar">
            <button class="btn btn-gold" type="button" data-main="open"></button>
            <button class="btn op-many" type="button" data-many hidden></button>
          </div>
        </div>
      </div>`);
    $(".op-carousel").addEventListener("scroll", onScroll, { passive: true });
    on(root, "click", ".op-carousel > button", (e, btn) => {
      const id = btn.dataset.pack;
      if (id !== selected) { choose(id, true); return; }
      if (packsAvailable(id) > 0) open(id, 1);
    });
    on(root, "click", "[data-seal]", (e, btn) => choose(btn.dataset.seal, true));
    on(root, "click", "[data-odds]", openOdds);
    on(root, "click", "[data-main]", (e, btn) => btn.dataset.main === "buy" ? buyAndOpen(selected) : open(selected, 1));
    on(root, "click", "[data-many]", () => open(selected, Math.min(10, packsAvailable(selected))));
    requestAnimationFrame(() => centre(selected, false));
  },
  update: paintAll,
  show() {
    // On peut arriver ici avec un autre booster choisi (Inventaire, récompense) : on redessine tout
    paintAll();
    requestAnimationFrame(() => centre(selected, false));
  },
  tick() {
    const timer = $(".op-timer");
    if (timer) timer.textContent = getRefillTimerText();
    if (selected === "standard" && packsAvailable("standard") <= 0) paintDetails();
  }
};

// Met un booster au milieu du carrousel depuis une autre page (Inventaire, récompense…)
export function selectPack(id) { selected = ALL.includes(id) ? id : "standard"; }
