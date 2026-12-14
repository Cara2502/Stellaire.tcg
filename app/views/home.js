// ============================================================
// Stellaire TCG — Accueil
// Le premier coup d'œil : ta vitrine (tes plus belles cartes), les boosters
// à ouvrir, où en est ta collection, et ce qu'il reste à faire aujourd'hui.
// Tout renvoie vers les vraies pages : l'accueil ne fait qu'afficher.
// ============================================================
import { state, totalBoosters } from "../core/store.js";
import { TOTAL_DEX, MEGA_COUNT, HOURLY_BOOSTER_REFILL, MAX_BATTLES_PER_DAY, DEMO_MODE, getRefillTimerText } from "../core/config.js";
import { html, render, on, icon, fmt, plural, $ } from "../core/dom.js";
import { go } from "../core/router.js";
import { cardFromKey } from "../data/dex.js";
import { MEGA_CARDS, makeMega } from "../data/megas.js";
import { getCardPower } from "../game/stats.js";
import { collectionStats, specialPackCount, isGoalReady, ACHIEVEMENTS, isAchievementReady, countUpgradable } from "../game/economy.js";
import { cardHTML, cardBackHTML } from "../ui/card.js";
import { displayTitle } from "../ui/avatar.js";
import { starRewardAvailable } from "../net/star.js";

let root;
let showcaseSig = "";

function greeting() {
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? "Bonjour" : h >= 12 && h < 18 ? "Bon après-midi" : "Bonsoir";
}

// La vitrine : les 3 cartes favorites du profil, sinon tes Méga puis tes cartes les plus fortes
function showcase() {
  const out = [];
  const seen = new Set();
  const add = card => { if (card && !seen.has(card.key) && out.length < 3) { seen.add(card.key); out.push(card); } };
  for (const key of state.profile.favorites) if (state.collection[key] > 0) add(cardFromKey(key));
  const chosen = out.length;
  if (out.length < 3) for (const m of MEGA_CARDS) if (state.megas[m.code] > 0) add(makeMega(m));
  if (out.length < 3) {
    Object.keys(state.collection).filter(k => state.collection[k] > 0).map(cardFromKey).filter(Boolean)
      .map(card => ({ card, power: getCardPower(card) })).sort((a, b) => b.power - a.power).slice(0, 3).forEach(x => add(x.card));
  }
  return { cards: out, chosen };
}

function drawShowcase() {
  const { cards, chosen } = showcase();
  const sig = cards.map(c => c.key + ":" + (state.cardLevels[c.key] || 1)).join(",") + "|" + chosen;
  if (sig === showcaseSig) return;
  showcaseSig = sig;
  const fan = $(".hm-fan", root);
  const caption = $(".hm-caption", root);
  if (!cards.length) {
    // Vitrine vide : 3 dos de cartes en éventail, qui mènent à l'ouverture
    render(fan, [-1, 0, 1].map(i => html`<button class="hm-slot" type="button" style="--i:${i}" data-go="boosters" aria-label="Ouvrir un booster">${cardBackHTML()}</button>`));
    caption.textContent = "Ouvre ton premier booster pour remplir ta vitrine";
    return;
  }
  // La plus belle au centre, les deux autres de chaque côté
  const order = cards.length === 3 ? [cards[1], cards[0], cards[2]] : cards;
  const offset = i => cards.length === 3 ? i - 1 : cards.length === 2 ? (i ? 0.55 : -0.55) : 0;
  render(fan, order.map((card, i) => html`<button class="hm-slot" type="button" style="--i:${offset(i)}" data-card="${card.key}" aria-label="Voir la carte">${cardHTML(card, { eager: true, count: state.collection[card.key] || state.megas[card.key] || 0 })}</button>`));
  caption.textContent = chosen ? "Ta vitrine" : "Tes plus belles cartes · choisis ta vitrine dans ton profil";
}

function todayItems() {
  const items = [];
  const goals = (list, id, title, paneId, iconName) => {
    const done = list.filter(g => g.progress >= g.target).length;
    const ready = list.filter(isGoalReady).length;
    items.push({
      icon: iconName, title, page: "missions", pane: paneId, ready: ready > 0,
      detail: ready ? `${plural(ready, "récompense")} à récupérer` : `${done} / ${list.length} terminées`,
      progress: list.length ? done / list.length : 0
    });
  };
  goals(state.missions, "missions", "Missions du jour", "day", "check");
  goals(state.quests, "quests", "Quêtes de la semaine", "week", "star");
  const left = Math.max(0, MAX_BATTLES_PER_DAY - state.battlesDone.length);
  items.push({
    icon: "bolt", title: "Arène", page: "battles",
    detail: left ? `${plural(left, "dresseur")} à affronter aujourd'hui` : "Tous les dresseurs affrontés, reviens demain",
    progress: (MAX_BATTLES_PER_DAY - left) / MAX_BATTLES_PER_DAY
  });
  const ach = ACHIEVEMENTS.filter(isAchievementReady).length;
  if (ach) items.push({ icon: "trophy", title: "Succès débloqués", page: "missions", pane: "ach", ready: true, detail: `${ach} succès à récupérer` });
  const up = countUpgradable();
  if (up) items.push({ icon: "up", title: "Cartes à améliorer", page: "atelier", detail: `${plural(up, "carte")} peu${up > 1 ? "vent" : "t"} monter de niveau`, go: true });
  if (starRewardAvailable()) items.push({ icon: "trophy", title: "Champion de la semaine", page: "leaderboard", ready: true, detail: "Ta récompense t'attend dans le classement" });
  return items;
}

function mount(node) {
  root = node;
  render(root, html`
    <header class="hm-head">
      <div class="hm-hello"><p class="kicker" data-date></p><h1><span data-greet></span> <em data-name></em></h1><small data-title></small></div>
      <button class="btn btn-sm btn-gold" type="button" data-login hidden>Se connecter</button>
    </header>

    <section class="hm-showcase">
      <span class="sun" aria-hidden="true"></span>
      <span class="waves" aria-hidden="true"></span>
      <div class="hm-fan"></div>
      <p class="hm-caption hint"></p>
    </section>

    <div class="hm-list"></div>

    <div class="hm-last" hidden>
      <div class="sec-head"><h2 class="sec-title" data-jp="開">Ton dernier booster</h2><button class="sec-note" type="button" data-go="binder">Voir le classeur</button></div>
      <div class="hm-last-row"></div>
    </div>`);

  on(root, "click", "[data-go]", (e, button) => go(button.dataset.go));
  on(root, "click", "[data-login]", () => $("#accountBtn").click());
  on(root, "click", "[data-card]", async (e, button) => (await import("../ui/card-sheet.js")).openCardSheet(button.dataset.card));
  on(root, "click", "[data-task]", async (e, button) => {
    const { page, pane } = button.dataset;
    if (page === "atelier") { (await import("../ui/atelier.js")).openAtelier("upgrade"); return; }
    if (page === "missions" && pane) (await import("./missions.js")).showPane(pane);
    go(page);
  });
}

// La ligne des boosters : son texte change chaque seconde (compte à rebours)
function openSub() {
  return state.hourlyFree >= HOURLY_BOOSTER_REFILL ? `${state.hourlyFree} gratuits prêts` : `Prochains gratuits dans ${getRefillTimerText()}`;
}
function drawOpen() {
  const sub = $("[data-open-sub]", root);
  if (sub) sub.textContent = openSub();
}

const KANJI_NUM = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
const DATE = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function update() {
  const name = state.testProfile ? (state.activeAccount || "Testeur") : (state.activeAccount || "Dresseur");
  const date = DATE.format(new Date());
  $("[data-date]", root).textContent = date.charAt(0).toUpperCase() + date.slice(1);
  $("[data-greet]", root).textContent = greeting();
  $("[data-name]", root).textContent = name;
  $("[data-title]", root).textContent = displayTitle() + (DEMO_MODE ? " · profil de test" : "");
  $("[data-login]", root).hidden = !!state.activeAccount;

  drawShowcase();

  // Comme l'accueil de Kirameki : des lignes numérotées 一 二 三…, séparées d'un filet.
  // Le sceau d'une ligne qui a une récompense à prendre est frappé en vermillon.
  const all = totalBoosters() + specialPackCount();
  const stats = collectionStats();
  const rows = [
    { page: "boosters", ready: all > 0, title: all > 0 ? `${fmt(all)} booster${all > 1 ? "s" : ""} à ouvrir` : "Plus de booster", sub: openSub(), action: "Ouvrir", openRow: true },
    { page: "binder", title: `${fmt(stats.unique)} / ${fmt(TOTAL_DEX)} Pokémon`, sub: `${fmt(stats.shinies)} Shiny · ${stats.megas} / ${MEGA_COUNT} Méga`, action: "Classeur" },
    ...todayItems().map(item => ({ ...item, task: true, sub: item.detail, action: item.ready ? "Récupérer" : "Voir" }))
  ];
  render($(".hm-list", root), rows.map((row, i) => html`<button class="hm-row${row.ready ? " is-ready" : ""}" type="button" ${row.task ? html`data-task data-page="${row.page}" data-pane="${row.pane || ""}"` : html`data-go="${row.page}"`}>
      <span class="seal hm-num" aria-hidden="true">${KANJI_NUM[i] || "・"}</span>
      <span class="hm-row-main"><strong>${row.title}</strong><small ${row.openRow ? html`data-open-sub` : ""}>${row.sub}</small></span>
      <span class="hm-row-go">${row.action}${icon("next")}</span>
    </button>`));

  // Dernier booster ouvert : un rappel de ce qu'on vient de tirer
  const last = state.lastPack.slice(0, 6);
  $(".hm-last", root).hidden = !last.length;
  render($(".hm-last-row", root), last.map(card => html`<button type="button" data-card="${card.key}">${cardHTML(card, { mini: true })}</button>`));
}

export const view = {
  topics: ["collection", "boosters", "goals", "profile", "account", "teams", "battles", "social", "coins", "shop"],
  mount,
  update,
  tick() { drawOpen(); }
};
