// ============================================================
// Stellaire TCG — Atelier
// Deux onglets : « Améliorer » (monter toutes ses cartes d'un coup avec
// ses doublons) et « Revendre » (échanger des doublons contre des pièces).
// Rien ne change tant qu'on n'a pas appuyé sur le gros bouton : on voit
// d'abord ce qui va se passer.
// ============================================================
import { state, commit } from "../core/store.js";
import { html, render, on, fmt } from "../core/dom.js";
import { openSheet, seg, bindSeg, toast, confirmDialog } from "../core/ui.js";
import { sfx } from "../core/sound.js";
import { RARITY, rarityColor } from "../data/rarity.js";
import { cardName } from "./card.js";
import { ALL_RARITIES, prefs, savePrefs, planUpgrade, applyUpgrade, planSale, applySale } from "../game/collection.js";

const LOW = ["Commune", "Peu commune"];
const s = n => n > 1 ? "s" : "";

function rarityChips(selected, counts) {
  return html`<div class="chips wrap at-rar">${ALL_RARITIES.map(r => html`
    <button class="chip${selected.includes(r) ? " active" : ""}" type="button" data-rarity="${r}">
      <i style="--c:${rarityColor(r)}"></i>${r}${counts[r] ? html`<small>${fmt(counts[r])}</small>` : ""}
    </button>`)}</div>`;
}
const toggle = (name, checked, label) => html`<label class="at-toggle"><input type="checkbox" data-opt="${name}" ${checked ? "checked" : ""}><span>${label}</span></label>`;

function upgradeView() {
  const budget = Math.floor(state.coins * prefs.upBudget);
  const plan = planUpgrade({ rarities: prefs.upRarities, budget, teamOnly: prefs.upTeamOnly });
  // Niveaux possibles pour chaque rareté prise seule (pour guider le choix)
  const counts = {};
  for (const r of ALL_RARITIES) counts[r] = planUpgrade({ rarities: [r], budget, teamOnly: prefs.upTeamOnly }).levels;
  const rest = plan.steps.length - 6;
  return html`
    <p class="hint">Monte toutes tes cartes d'un coup avec tes doublons. Ton équipe et tes favoris passent en premier, puis les cartes les plus rares.</p>
    <h3 class="at-label">Raretés à améliorer</h3>
    ${rarityChips(prefs.upRarities, counts)}
    <div class="at-quick">
      <button type="button" data-quick="all">Toutes</button>
      <button type="button" data-quick="rare">Rares et plus</button>
      <button type="button" data-quick="none">Aucune</button>
    </div>
    <h3 class="at-label">Pièces à utiliser</h3>
    <div class="chips wrap">
      ${[[1, "Toutes"], [0.5, "La moitié"], [0.25, "Un quart"]].map(([v, l]) => html`<button class="chip${prefs.upBudget === v ? " active" : ""}" type="button" data-budget="${v}">${l}</button>`)}
    </div>
    ${toggle("upTeamOnly", prefs.upTeamOnly, "Seulement mes équipes et favoris")}
    <div class="panel at-summary${plan.levels ? "" : " is-empty"}">
      ${plan.levels ? html`
        <p class="at-big">+${fmt(plan.levels)} niveau${plan.levels > 1 ? "x" : ""}</p>
        <p class="hint">${fmt(plan.steps.length)} carte${s(plan.steps.length)} · ${fmt(plan.copies)} doublon${s(plan.copies)} · <i class="coin" aria-hidden="true"></i> ${fmt(plan.coins)}</p>
        <ul class="at-preview">
          ${plan.steps.slice(0, 6).map(step => html`<li><i style="--c:${rarityColor(step.card.rarity)}"></i><span>${cardName(step.card)}</span><em>Nv.${step.from} → <b>Nv.${step.to}</b></em></li>`)}
          ${rest > 0 ? html`<li class="at-more">+ ${fmt(rest)} autre${s(rest)} carte${s(rest)}</li>` : ""}
        </ul>`
      : html`<p class="hint">${state.coins <= 0 ? "Plus de pièces pour l'instant." : "Rien à améliorer avec ces réglages. Ouvre des boosters pour avoir des doublons !"}</p>`}
    </div>
    <button class="btn btn-gold btn-big btn-block" type="button" data-run="upgrade" ${plan.levels ? "" : "disabled"}>
      ${plan.levels ? `Tout améliorer (${fmt(plan.coins)} pièces)` : "Tout améliorer"}
    </button>`;
}

function sellView() {
  const plan = planSale({ rarities: prefs.sellRarities, protect: prefs.sellProtect, keepNext: prefs.sellKeepNext });
  const counts = {};
  for (const r of ALL_RARITIES) counts[r] = plan.byRarity[r].copies;
  return html`
    <p class="hint">Revends les doublons qui ne te servent pas. Tu gardes <strong>toujours 1 exemplaire</strong> de chaque carte.</p>
    <h3 class="at-label">Raretés à revendre</h3>
    ${rarityChips(prefs.sellRarities, counts)}
    <div class="at-quick">
      <button type="button" data-quick="low">Communes et peu communes</button>
      <button type="button" data-quick="all">Toutes</button>
      <button type="button" data-quick="none">Aucune</button>
    </div>
    ${toggle("sellProtect", prefs.sellProtect, "Garder les doublons de mes équipes et favoris")}
    ${toggle("sellKeepNext", prefs.sellKeepNext, "Garder assez de doublons pour le prochain niveau")}
    <div class="panel at-summary${plan.copies ? "" : " is-empty"}">
      ${plan.copies ? html`
        <p class="at-big">+${fmt(plan.coins)} <i class="coin" aria-hidden="true"></i></p>
        <p class="hint">${fmt(plan.copies)} doublon${s(plan.copies)} revendu${s(plan.copies)} (${fmt(plan.items.length)} carte${s(plan.items.length)})</p>`
      : html`<p class="hint">Aucun doublon à revendre avec ces réglages.</p>`}
    </div>
    <button class="btn btn-gold btn-big btn-block" type="button" data-run="sell" ${plan.copies ? "" : "disabled"}>
      ${plan.copies ? `Revendre ${fmt(plan.copies)} doublon${s(plan.copies)}` : "Revendre"}
    </button>
    <details class="at-prices"><summary>Prix de rachat d'un doublon</summary>
      <div>${ALL_RARITIES.map(r => html`<span><i style="--c:${rarityColor(r)}"></i>${r} <b>${RARITY[r].sell}</b></span>`)}</div>
    </details>`;
}

export function openAtelier(tab = "upgrade") {
  let current = tab === "sell" ? "sell" : "upgrade";
  const sheet = openSheet({
    title: "Atelier",
    className: "at-sheet",
    body: html`${seg([{ id: "upgrade", label: "Améliorer" }, { id: "sell", label: "Revendre" }], current, 'data-tabs="atelier"')}<div class="at-body"></div>`
  });
  const body = sheet.body.querySelector(".at-body");
  const paint = () => {
    const y = sheet.body.scrollTop;
    render(body, current === "sell" ? sellView() : upgradeView());
    sheet.body.scrollTop = y;
  };
  const listKey = () => current === "sell" ? "sellRarities" : "upRarities";
  bindSeg(sheet.body, '[data-tabs="atelier"]', id => { current = id; paint(); });

  on(body, "click", "[data-rarity]", (e, chip) => {
    const list = prefs[listKey()];
    const i = list.indexOf(chip.dataset.rarity);
    if (i === -1) list.push(chip.dataset.rarity); else list.splice(i, 1);
    savePrefs(); paint();
  });
  on(body, "click", "[data-quick]", (e, button) => {
    const q = button.dataset.quick;
    prefs[listKey()] = q === "all" ? ALL_RARITIES.slice() : q === "none" ? [] : q === "low" ? LOW.slice() : ALL_RARITIES.filter(r => !LOW.includes(r));
    savePrefs(); paint();
  });
  on(body, "click", "[data-budget]", (e, button) => { prefs.upBudget = Number(button.dataset.budget); savePrefs(); paint(); });
  on(body, "change", "[data-opt]", (e, input) => { prefs[input.dataset.opt] = input.checked; savePrefs(); paint(); });

  on(body, "click", "[data-run]", async (e, button) => {
    if (button.dataset.run === "upgrade") {
      // Le plan est refait au dernier moment : les pièces ont pu changer entre-temps
      const plan = planUpgrade({ rarities: prefs.upRarities, budget: Math.floor(state.coins * prefs.upBudget), teamOnly: prefs.upTeamOnly });
      if (!plan.levels) return;
      const done = applyUpgrade(plan);
      commit("collection", "coins");
      sfx.good();
      paint();
      toast(`${fmt(done)} niveau${done > 1 ? "x" : ""} gagné${s(done)} sur ${fmt(plan.steps.length)} carte${s(plan.steps.length)} !`, "good");
      return;
    }
    const plan = planSale({ rarities: prefs.sellRarities, protect: prefs.sellProtect, keepNext: prefs.sellKeepNext });
    if (!plan.copies) return;
    const sure = await confirmDialog({
      title: `Revendre ${fmt(plan.copies)} doublon${s(plan.copies)} ?`,
      text: `Tu recevras ${fmt(plan.coins)} pièces.` + (plan.precious ? " Attention : il y a des cartes rares dedans, elles pourraient servir à les améliorer." : ""),
      ok: `Revendre (+${fmt(plan.coins)} pièces)`,
      danger: plan.precious
    });
    if (!sure) return;
    const result = applySale(plan);
    commit("collection", "coins");
    sfx.coin();
    paint();
    toast(`${fmt(result.sold)} doublon${s(result.sold)} revendu${s(result.sold)} : +${fmt(result.gained)} pièces !`, "good");
  });
  paint();
}
