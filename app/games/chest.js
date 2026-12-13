// ============================================================
// Stellaire TCG — « Coffre Astral » (1 coffre par jour)
// Trois coffres, un seul choix. Le contenu des trois est tiré au moment
// du choix et le gain est donné tout de suite : fermer l'écran pendant
// l'animation ne fait rien perdre.
// ============================================================
import { html, render, icon } from "../core/dom.js";
import { MG_CHEST_TABLE } from "../core/config.js";
import { state, commit } from "../core/store.js";
import { haptic } from "../core/ui.js";
import { giveReward, recordMinigamePlayed } from "../game/economy.js";
import { packImage } from "../game/packs.js";
import { rand, beep, chime, timeToMidnight } from "./common.js";

const CHESTS = 3;
const OPEN_AT_MS = 900;            // le coffre choisi tremble, puis s'ouvre
const REVEAL_AT_MS = 2100;         // puis les deux autres montrent ce qu'ils cachaient

// Tire le contenu d'un coffre selon les chances de MG_CHEST_TABLE
function rollReward() {
  const total = MG_CHEST_TABLE.reduce((sum, row) => sum + row.weight, 0);
  let roll = Math.random() * total;
  let row = MG_CHEST_TABLE[0];
  for (const r of MG_CHEST_TABLE) {
    if (roll < r.weight) { row = r; break; }
    roll -= r.weight;
  }
  if (row.type === "coins") {
    const amount = Math.round(rand(row.min, row.max) / 5) * 5;
    return { type: "coins", amount, label: `+${amount} pièces` };
  }
  if (row.type === "shiny") return { type: "shiny", amount: 1, label: "Booster Shiny !" };
  return { type: "booster", amount: row.amount, label: `+${row.amount} booster${row.amount > 1 ? "s" : ""}` };
}

function prizeHTML(reward) {
  if (reward.type === "shiny") return html`<img src="${packImage("shiny")}" alt="" draggable="false">`;
  if (reward.type === "booster") return html`<img src="${packImage("standard")}" alt="" draggable="false">${reward.amount > 1 ? html`<b>×${reward.amount}</b>` : ""}`;
  return html`<i class="coin mg-chest-coin" aria-hidden="true"></i>`;
}

// Les chances affichées sont calculées à partir du tableau : toujours justes
function oddsHTML() {
  const total = MG_CHEST_TABLE.reduce((sum, row) => sum + row.weight, 0);
  return MG_CHEST_TABLE.map(row => {
    const chance = html`<em>${Math.round((row.weight / total) * 100)} %</em>`;
    if (row.type === "coins") return html`<span><i class="coin" aria-hidden="true"></i> ${row.min === row.max ? row.min : `${row.min}–${row.max}`} ${chance}</span>`;
    if (row.type === "shiny") return html`<span>Booster Shiny ${chance}</span>`;
    return html`<span>${row.amount} booster${row.amount > 1 ? "s" : ""} ${chance}</span>`;
  });
}

const isOpened = () => state.chestOpenedIndex >= 0 && Array.isArray(state.chestRewards);

export function start(ctx) {
  const { body, scope } = ctx;
  const opened = isOpened();
  render(body, html`
    <div class="mg-chest-scene ${opened ? "is-done" : ""}">
      <h2 class="mg-chest-title">${opened ? "Coffre du jour déjà ouvert" : "Choisis un coffre"}</h2>
      <p class="mg-chest-sub">${opened ? `Reviens dans ${timeToMidnight()} pour un nouveau coffre.` : "Un seul choix par jour. Le gros lot est caché quelque part…"}</p>
      <div class="mg-chests">
        ${Array.from({ length: CHESTS }, (_, i) => html`
          <button class="mg-chest" type="button" data-i="${i}" style="--d:${i * 0.25}s" aria-label="Coffre ${i + 1}">
            <span class="mg-chest-rays" aria-hidden="true"></span>
            <img class="mg-chest-img" src="img/icones/coffre.png" alt="" width="96" height="96" draggable="false">
            <span class="mg-chest-lock" aria-hidden="true">${icon("lock")}</span>
            <span class="mg-chest-prize"></span>
            <span class="mg-chest-label"></span>
          </button>`)}
      </div>
      <div class="mg-chest-odds">${oddsHTML()}</div>
      <button class="btn btn-block" type="button" data-act="close">Retour</button>
    </div>`);
  const scene = body.querySelector(".mg-chest-scene");
  const chests = [...scene.querySelectorAll(".mg-chest")];
  const title = scene.querySelector(".mg-chest-title");
  const sub = scene.querySelector(".mg-chest-sub");

  const fill = (chest, reward) => {
    render(chest.querySelector(".mg-chest-prize"), prizeHTML(reward));
    chest.querySelector(".mg-chest-label").textContent = reward.label;
    if (reward.type === "shiny") chest.classList.add("is-jackpot");
  };
  // Montre le contenu des trois coffres
  const reveal = (rewards, chosen, instant) => {
    chests.forEach((chest, i) => {
      // Le coffre choisi est peut-être déjà ouvert : on ne rejoue pas son animation
      if (!chest.classList.contains("is-open")) fill(chest, rewards[i]);
      chest.classList.add(i === chosen ? "is-open" : "is-other");
      chest.classList.toggle("is-instant", instant);
      chest.disabled = true;
    });
  };

  if (opened) {
    reveal(state.chestRewards, state.chestOpenedIndex, true);
    return;
  }

  let picked = false;
  scope.listen(scene, "click", e => {
    const chest = e.target.closest(".mg-chest");
    if (!chest || picked || scope.paused) return;
    // Déjà ouvert entre-temps : on montre simplement le résultat du jour
    if (isOpened()) { picked = true; reveal(state.chestRewards, state.chestOpenedIndex, true); return; }
    picked = true;
    const index = Number(chest.dataset.i);

    const rewards = Array.from({ length: CHESTS }, rollReward);
    const won = rewards[index];
    state.chestRewards = rewards;
    state.chestOpenedIndex = index;
    if (won.type === "booster") {
      giveReward({ rewardBoosters: won.amount });
      state.mgBoostersToday += won.amount;
    } else if (won.type === "shiny") {
      giveReward({ rewardShinyPack: 1 });
    } else {
      giveReward({ rewardCoins: won.amount });
      state.mgCoinsToday += won.amount;
    }
    recordMinigamePlayed();
    commit("minigames", "goals", won.type === "coins" ? "coins" : "boosters");

    // Le coffre tremble, s'ouvre, puis les autres se dévoilent
    scene.classList.add("is-picking");
    chest.classList.add("is-chosen");
    for (const other of chests) if (other !== chest) other.disabled = true;
    [0, 260, 520].forEach((t, k) => scope.after(t, () => {
      beep(300 + k * 80, 0.08, "square", 0.045);
      haptic(15);
    }));
    scope.after(OPEN_AT_MS, () => {
      fill(chest, won);
      chest.classList.add("is-open");
      title.textContent = won.type === "shiny" ? "Gros lot !" : "Coffre ouvert !";
      sub.textContent = won.type === "shiny" ? "Tu gagnes un Booster Shiny." : `Tu gagnes ${won.label.replace(/^\+/, "")}.`;
      if (won.type === "shiny") chime([523, 659, 784, 1047, 1319], 0.09);
      else if (won.type === "booster") chime([523, 659, 784, 1047], 0.08);
      else chime([659, 880], 0.08);
      haptic(50);
    });
    scope.after(REVEAL_AT_MS, () => {
      reveal(rewards, index, false);
      scene.classList.add("is-done");
    });
  });
}
