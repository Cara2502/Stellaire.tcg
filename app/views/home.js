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
import { packHTML } from "../ui/pack.js";
import { myAvatarHTML, displayTitle } from "../ui/avatar.js";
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
      <button class="hm-avatar" type="button" data-go="profile" aria-label="Mon profil"></button>
      <div class="hm-hello"><span></span><strong></strong><small></small></div>
      <button class="btn btn-sm btn-gold" type="button" data-login hidden>Se connecter</button>
    </header>

    <section class="hm-showcase">
      <span class="sun" aria-hidden="true"></span>
      <span class="waves" aria-hidden="true"></span>
      <div class="hm-fan"></div>
      <p class="hm-caption hint"></p>
    </section>

    <button class="hm-open" type="button" data-go="boosters">
      <span class="hm-pack">${packHTML("standard", { still: true, eager: true })}</span>
      <span class="hm-open-text"><strong></strong><small></small></span>
      <span class="btn btn-gold btn-sm">Ouvrir</span>
    </button>

    <button class="panel hm-coll" type="button" data-go="binder">
      <span class="ring hm-ring" style="--size:66px"><b></b></span>
      <span class="hm-coll-main"><strong></strong><small>Ton Pokédex</small></span>
      <span class="hm-coll-side"><b data-shiny></b><small>Shiny</small></span>
      <span class="hm-coll-side"><b data-mega></b><small>Méga</small></span>
      ${icon("next")}
    </button>

    <div class="sec-head"><h2 class="sec-title" data-jp="今日">Aujourd'hui</h2></div>
    <div class="hm-today"></div>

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

function drawOpen() {
  const all = totalBoosters() + specialPackCount();
  $(".hm-open-text strong", root).textContent = all > 0 ? `${fmt(all)} booster${all > 1 ? "s" : ""} à ouvrir` : "Plus de booster pour l'instant";
  $(".hm-open-text small", root).textContent = state.hourlyFree >= HOURLY_BOOSTER_REFILL
    ? `${state.hourlyFree} gratuits prêts`
    : `Prochains gratuits dans ${getRefillTimerText()}`;
  $(".hm-open", root).classList.toggle("is-empty", all <= 0);
}

function update() {
  const name = state.testProfile ? (state.activeAccount || "Testeur") : (state.activeAccount || "Dresseur");
  render($(".hm-avatar", root), myAvatarHTML(52));
  const hello = $(".hm-hello", root);
  hello.children[0].textContent = greeting();
  hello.children[1].textContent = name;
  hello.children[2].textContent = displayTitle() + (DEMO_MODE ? " · profil de test" : "");
  $("[data-login]", root).hidden = !!state.activeAccount;

  drawShowcase();
  drawOpen();

  const stats = collectionStats();
  const pct = (stats.unique / TOTAL_DEX) * 100;
  const ring = $(".hm-ring", root);
  ring.style.setProperty("--p", pct.toFixed(1));
  ring.firstElementChild.textContent = `${Math.floor(pct)} %`;
  $(".hm-coll-main strong", root).textContent = `${fmt(stats.unique)} / ${fmt(TOTAL_DEX)}`;
  $("[data-shiny]", root).textContent = fmt(stats.shinies);
  $("[data-mega]", root).textContent = `${stats.megas} / ${MEGA_COUNT}`;

  render($(".hm-today", root), todayItems().map(item => {
    const pct = typeof item.progress === "number" ? Math.round(Math.min(1, item.progress) * 100) : null;
    return html`<button class="row hm-task${item.ready ? " is-ready" : ""}" type="button" data-task data-page="${item.page}" data-pane="${item.pane || ""}">
      <span class="hm-task-ic">${icon(item.icon)}</span>
      <span class="row-main"><span class="row-title">${item.title}</span><span class="row-sub">${item.detail}</span></span>
      ${item.ready ? html`<span class="tag gold">À récupérer</span>`
        : pct != null ? html`<span class="ring hm-task-ring" style="--p:${pct};--size:38px"><b>${pct}%</b></span>` : icon("next")}
    </button>`;
  }));

  // Dernier booster ouvert : un rappel de ce qu'on vient de tirer
  const last = state.lastPack.slice(0, 6);
  $(".hm-last", root).hidden = !last.length;
  render($(".hm-last-row", root), last.map(card => html`<button type="button" data-card="${card.key}">${cardHTML(card, { mini: true })}</button>`));
}

export const view = {
  topics: ["collection", "boosters", "goals", "profile", "account", "teams", "battles", "social"],
  mount,
  update,
  tick() { drawOpen(); }
};
