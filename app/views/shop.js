// ============================================================
// Stellaire TCG — Boutique
// Trois rayons : les deux boosters de la semaine (Légendaire et Shiny, 1 de
// chaque par semaine), le booster standard, puis les boosters par type et
// par région (3 achats par jour en tout pour ces trois-là).
// Un appui sur un booster ouvre sa fiche : on voit ce qu'il contient avant d'acheter.
// ============================================================
import { state } from "../core/store.js";
import { REGIONS, MAX_SHOP_BOOSTERS_PER_DAY, STANDARD_BOOSTER_PRICE, SPECIAL_PACK_PRICE, SHINY_PACK_PRICE, LEGEND_PACK_PRICE, getWeekEndText } from "../core/config.js";
import { html, render, on, fmt, $ } from "../core/dom.js";
import { openSheet, toast, flyText, bump } from "../core/ui.js";
import { go } from "../core/router.js";
import { sfx } from "../core/sound.js";
import { TYPES } from "../data/rarity.js";
import { packHTML } from "../ui/pack.js";
import { packInfo, packPrice, packsAvailable, buyPack, shopBuysLeft, weeklyPackBought } from "../game/packs.js";
import { countUpgradable, countSpareCopies } from "../game/economy.js";

let root;
const price = n => html`<i class="coin" aria-hidden="true"></i>${fmt(n)}`;
const TYPE_IDS = [...TYPES].sort((a, b) => a.localeCompare(b, "fr")).map(t => `type:${t}`);
const REGION_IDS = REGIONS.map(r => `region:${r.gen}`);
const isWeekly = id => id === "shiny" || id === "legend";

// Peut-on acheter ce booster maintenant ? Renvoie "" si oui, sinon la raison.
function blocked(id) {
  if (isWeekly(id)) {
    if (weeklyPackBought(id)) return `Revient dans ${getWeekEndText()}`;
  } else if (shopBuysLeft() <= 0) return "Limite du jour atteinte";
  if (state.coins < packPrice(id)) return "Pas assez de pièces";
  return "";
}

function buy(id, from) {
  const result = buyPack(id);
  if (result.error) { sfx.bad(); toast(result.error, "bad"); return false; }
  sfx.coin();
  if (from) flyText(from, `−${fmt(packPrice(id))}`);
  bump($("#statBoosters"));
  return true;
}

// ---------- Fiche d'un booster ----------
function openPackSheet(id) {
  const info = packInfo(id);
  const facts = id === "standard"
    ? ["6 cartes de tout le Pokédex", "Un Shiny ou une Méga peut s'y cacher", `${MAX_SHOP_BOOSTERS_PER_DAY} achats de booster par jour`]
    : id === "shiny" ? ["3 cartes, toutes Shiny", "1 seul par semaine", "Aussi offert au champion de l'Étoile filante"]
    : id === "legend" ? ["3 cartes, dont 1 Légendaire garantie", "Chance de Mythique, de Shiny et de Méga", "1 seul par semaine"]
    : id.startsWith("type:") ? [`6 cartes, toutes de type ${info.short}`, "Idéal pour finir un type", "Un Shiny ou une Méga peut s'y cacher"]
    : [`6 Pokémon de ${info.short} uniquement`, "Idéal pour finir une région", "Un Shiny ou une Méga peut s'y cacher"];
  const body = () => {
    const owned = packsAvailable(id);
    const why = blocked(id);
    return html`
      <div class="sh-sheet-art"><span class="sh-pack">${packHTML(id, { eager: true })}</span></div>
      <ul class="sh-facts">${facts.map(f => html`<li>${f}</li>`)}</ul>
      <p class="hint sh-owned">${owned > 0 ? `Tu en as ${fmt(owned)} à ouvrir.` : "Tu n'en as pas encore."}</p>
      <div class="form-stack">
        <button class="btn btn-gold btn-big btn-block" type="button" data-buy ${why ? "disabled" : ""}>${why || html`Acheter · ${price(packPrice(id))}`}</button>
        ${owned > 0 ? html`<button class="btn btn-block" type="button" data-open>L'ouvrir maintenant</button>` : ""}
      </div>`;
  };
  const sheet = openSheet({ title: info.name, className: "sh-sheet", body: body() });
  on(sheet.body, "click", "[data-buy]", (e, button) => {
    if (buy(id, button)) render(sheet.body, body());
  });
  on(sheet.body, "click", "[data-open]", async () => {
    sheet.close();
    const open = await import("./open.js");
    open.selectPack(id);
    go("boosters");
  });
}

// ---------- Page ----------
function tile(id) {
  const info = packInfo(id);
  const owned = packsAvailable(id);
  return html`<button class="sh-tile" type="button" data-pack="${id}" style="--c:${info.color}" aria-label="${info.name}">
    <span class="sh-pack">${packHTML(id, { still: true })}</span>
    <span>${info.short}</span>
    ${owned > 0 ? html`<b>×${owned}</b>` : ""}
  </button>`;
}
function feature(id, title, text, cls) {
  return html`<article class="sh-feat ${cls}" data-pack="${id}" data-feat="${id}">
    <span class="sh-pack">${packHTML(id, { still: true, eager: true })}</span>
    <h3>${title}</h3>
    <p>${text}</p>
    <span class="tag" data-status></span>
    <button class="btn btn-gold btn-block" type="button" data-quick="${id}">${price(packPrice(id))}</button>
  </article>`;
}

function mount(node) {
  root = node;
  render(root, html`
    <button class="sh-back" type="button" data-goto="boosters">‹ Boosters</button>
    <header class="page-head sh-head">
      <h1 class="page-title" data-jp="市">Boutique</h1>
      <div class="sh-limit" title="Achats de boosters du jour"><span class="sh-dots" aria-hidden="true"></span><span data-limit></span></div>
    </header>

    <div class="sec-head"><h2 class="sec-title">Cette semaine</h2><span class="sec-note">1 de chaque · retour lundi</span></div>
    <div class="sh-week">
      ${feature("legend", "Légendaire", html`3 cartes, dont <b>1 Légendaire garantie</b>`, "is-legend")}
      ${feature("shiny", "Shiny", html`3 cartes, <b>toutes Shiny</b>`, "is-shiny")}
    </div>

    <article class="panel sh-standard" data-pack="standard">
      <span class="sh-pack">${packHTML("standard", { still: true, eager: true })}</span>
      <div><h3>Booster Standard</h3><p class="hint">6 cartes de tout le Pokédex. Un Shiny ou une Méga peut s'y cacher.</p></div>
      <button class="btn btn-gold" type="button" data-quick="standard">${price(STANDARD_BOOSTER_PRICE)}</button>
    </article>

    <div class="sec-head"><h2 class="sec-title">Par type</h2><span class="sec-note">6 cartes d'un seul type · ${price(SPECIAL_PACK_PRICE)}</span></div>
    <div class="sh-grid">${TYPE_IDS.map(tile)}</div>

    <div class="sec-head"><h2 class="sec-title">Par région</h2><span class="sec-note">6 Pokémon d'une région · ${price(SPECIAL_PACK_PRICE)}</span></div>
    <div class="sh-grid">${REGION_IDS.map(tile)}</div>

    <div class="panel sh-workshop">
      <span>Trop de doublons ?</span>
      <button class="btn btn-sm" type="button" data-atelier="upgrade">Améliorer<b hidden></b></button>
      <button class="btn btn-sm" type="button" data-atelier="sell">Revendre<b hidden></b></button>
    </div>`);

  // Bouton de prix : achat direct. Le reste de la tuile : la fiche du booster.
  on(root, "click", "[data-quick]", (e, button) => { e.stopPropagation(); buy(button.dataset.quick, button); });
  on(root, "click", "[data-pack]", (e, node) => { if (!e.target.closest("[data-quick]")) openPackSheet(node.dataset.pack); });
  on(root, "click", "[data-atelier]", (e, button) => import("../ui/atelier.js").then(m => m.openAtelier(button.dataset.atelier)));
}

function update() {
  const left = shopBuysLeft();
  $("[data-limit]", root).textContent = left > 0
    ? `${left} achat${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""} aujourd'hui`
    : "Limite du jour atteinte · reviens demain";
  render($(".sh-dots", root), Array.from({ length: MAX_SHOP_BOOSTERS_PER_DAY }, (_, i) => html`<i class="${i < left ? "on" : ""}"></i>`));

  for (const id of ["legend", "shiny"]) {
    const card = $(`[data-feat="${id}"]`, root);
    const bought = weeklyPackBought(id);
    card.classList.toggle("is-bought", bought);
    const status = $("[data-status]", card);
    status.textContent = bought ? `Revient dans ${getWeekEndText()}` : "1 disponible";
    status.className = "tag " + (bought ? "" : "green");
    $("[data-quick]", card).disabled = !!blocked(id);
  }
  $('[data-quick="standard"]', root).disabled = !!blocked("standard");

  // Nombre possédé sur chaque tuile
  for (const node of root.querySelectorAll(".sh-tile")) {
    const owned = packsAvailable(node.dataset.pack);
    let badge = node.querySelector("b");
    if (owned > 0) {
      if (!badge) { badge = document.createElement("b"); node.append(badge); }
      badge.textContent = `×${owned}`;
    } else if (badge) badge.remove();
    node.classList.toggle("is-off", left <= 0);
  }

  const set = (name, n) => {
    const b = $(`[data-atelier="${name}"] b`, root);
    b.hidden = !n;
    b.textContent = fmt(n);
  };
  set("upgrade", countUpgradable());
  set("sell", countSpareCopies());
}

export const view = { topics: ["coins", "boosters", "shop", "collection"], mount, update };
