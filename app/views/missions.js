// ============================================================
// Stellaire TCG — Missions et succès
// Trois onglets : missions du jour, quêtes de la semaine, succès.
// Chaque ligne montre sa progression dans un anneau ; quand il est plein,
// un bouton « Récupérer » apparaît. « Tout récupérer » prend tout d'un coup.
// ============================================================
import { state, commit } from "../core/store.js";
import { getWeekEndText } from "../core/config.js";
import { html, render, on, icon, fmt, $ } from "../core/dom.js";
import { seg, bindSeg, toast, flyText, bump } from "../core/ui.js";
import { sfx } from "../core/sound.js";
import { ACHIEVEMENTS, achievementProgress, isAchievementClaimed, isAchievementReady, claimAchievement, isGoalReady, claimGoal, rewardText } from "../game/economy.js";

let root;
let pane = "day";
export function showPane(id) { pane = ["day", "week", "ach"].includes(id) ? id : "day"; if (root) update(); }

const NOTES = {
  day: () => "Remises à zéro chaque jour à minuit.",
  week: () => `Nouvelles quêtes dans ${getWeekEndText()}.`,
  ach: () => "Chaque succès donne une récompense et un titre pour ton profil."
};

function row({ id, kind, label, sub, value, target, unit, ready, claimed }) {
  const pct = Math.min(100, Math.round((value / target) * 100));
  return html`<div class="row ms-row${ready ? " is-ready" : ""}${claimed ? " is-done" : ""}">
    <span class="ring ms-ring" style="--p:${claimed ? 100 : pct};--size:46px">${claimed || ready ? icon("check") : html`<b>${pct}%</b>`}</span>
    <div class="row-main">
      <p class="row-title">${label}</p>
      <p class="row-sub">${sub}${claimed || ready ? "" : html` · ${fmt(value)} / ${fmt(target)}${unit || ""}`}</p>
    </div>
    ${ready ? html`<button class="btn btn-gold btn-sm" type="button" data-claim="${kind}:${id}">Récupérer</button>`
      : claimed ? html`<span class="tag green">Reçue</span>` : ""}
  </div>`;
}
const goalRow = (g, kind) => row({ id: g.id, kind, label: g.label, sub: rewardText(g), value: g.progress, target: g.target, ready: isGoalReady(g), claimed: g.claimed });
const achRow = a => row({
  id: a.id, kind: "ach", label: a.name, sub: `${a.desc} · ${rewardText(a.reward)} · titre « ${a.title} »`,
  value: achievementProgress(a), target: a.target, unit: a.unit ? " " + a.unit : "", ready: isAchievementReady(a), claimed: isAchievementClaimed(a)
});

function mount(node) {
  root = node;
  render(root, html`
    <header class="play-hero" style="--c1:#4fe3a8;--c2:#1f8f73">
      <img src="img/icones/missions.png" alt="" width="56" height="56" decoding="async">
      <div><h1 data-jp="務">Missions</h1><p>Des récompenses chaque jour, chaque semaine… et pour toujours.</p></div>
      <button class="btn btn-gold btn-sm" type="button" data-all hidden>Tout récupérer</button>
    </header>
    <div class="ms-tabs"></div>
    <p class="hint ms-note"></p>
    <div class="ms-list"></div>`);
  bindSeg(root, ".ms-tabs", id => { pane = id; update(); });
  on(root, "click", "[data-claim]", (e, button) => {
    const [kind, id] = button.dataset.claim.split(":");
    const item = kind === "ach" ? ACHIEVEMENTS.find(a => a.id === id) : (kind === "week" ? state.quests : state.missions).find(g => g.id === id);
    if (!item) return;
    const ok = kind === "ach" ? claimAchievement(item) : claimGoal(item);
    if (!ok) return;
    const reward = kind === "ach" ? item.reward : item;
    sfx.coin();
    flyText(button, rewardText(reward).split(" · ")[0]);
    bump($("#statCoins"));
    commit("goals", "coins", "boosters", "profile");
    if (kind === "ach") toast(`Succès « ${item.name} » : titre « ${item.title} » débloqué !`, "good");
  });
  on(root, "click", "[data-all]", () => {
    let n = 0;
    const total = { rewardCoins: 0, rewardBoosters: 0, rewardShinyPack: 0 };
    const add = r => { for (const k of Object.keys(total)) total[k] += r[k] || 0; n += 1; };
    for (const g of [...state.missions, ...state.quests]) if (claimGoal(g)) add(g);
    for (const a of ACHIEVEMENTS) if (claimAchievement(a)) add(a.reward);
    if (!n) return;
    sfx.coin();
    commit("goals", "coins", "boosters", "profile");
    toast(`${n} récompense${n > 1 ? "s" : ""} récupérée${n > 1 ? "s" : ""} : ${rewardText(total)}`, "good");
  });
}

function update() {
  const day = state.missions, week = state.quests;
  const count = list => `${list.filter(g => g.progress >= g.target).length} / ${list.length}`;
  const readyAch = ACHIEVEMENTS.filter(isAchievementReady).length;
  const ready = { day: day.filter(isGoalReady).length, week: week.filter(isGoalReady).length, ach: readyAch };
  render($(".ms-tabs", root), seg([
    { id: "day", label: "Du jour", small: count(day), badge: ready.day },
    { id: "week", label: "Semaine", small: count(week), badge: ready.week },
    { id: "ach", label: "Succès", small: `${state.achievementsClaimed.length} / ${ACHIEVEMENTS.length}`, badge: ready.ach }
  ], pane));
  $("[data-all]", root).hidden = ready.day + ready.week + ready.ach < 2;
  $(".ms-note", root).textContent = NOTES[pane]();
  // Succès : ceux à récupérer d'abord, puis ceux en cours, puis ceux déjà pris
  const rank = a => isAchievementReady(a) ? 0 : isAchievementClaimed(a) ? 2 : 1;
  render($(".ms-list", root), pane === "ach"
    ? [...ACHIEVEMENTS].sort((a, b) => rank(a) - rank(b)).map(achRow)
    : (pane === "week" ? week : day).map(g => goalRow(g, pane)));
}

export const view = { topics: ["goals", "collection", "coins", "teams"], mount, update };
