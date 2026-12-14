// ============================================================
// Stellaire TCG — Fiche d'une carte
// La carte en grand (elle s'incline sous le doigt), puis ce qu'on peut
// en faire : l'améliorer, revendre ses doublons.
// openCardSheet(clé, { list }) : « list » = les clés voisines, pour
// passer à la carte précédente / suivante avec les flèches.
// ============================================================
import { html, render, on, icon, fmt, plural } from "../core/dom.js";
import { MAX_CARD_LEVEL, LEVEL_BONUS, MEGA_CHANCE } from "../core/config.js";
import { state, commit, ownedCount } from "../core/store.js";
import { openSheet, toast, confirmDialog, bump, haptic } from "../core/ui.js";
import { sfx } from "../core/sound.js";
import { megaBaseDex } from "../data/megas.js";
import { getCardLevel, getUpgradeCost, getSpareCopies, sellPrice } from "../game/stats.js";
import { anyCardFromKey, upgradeCard, sellCopies } from "../game/economy.js";
import { cardHTML, cardDetailsHTML, cardName, cardNumber, attachTilt } from "./card.js";

export function openCardSheet(key, options = {}) {
  let card = anyCardFromKey(key);
  if (!card) return;
  const list = options.list && options.list.length > 1 ? options.list : null;
  let untilt = null;
  let unkeys = null;

  const sheet = openSheet({
    title: "",
    className: "card-sheet",
    body: html`
      <div class="cs-stage">
        ${list ? html`<button class="cs-nav prev" type="button" data-step="-1" aria-label="Carte précédente">${icon("back")}</button>` : ""}
        <div class="cs-card"></div>
        ${list ? html`<button class="cs-nav next" type="button" data-step="1" aria-label="Carte suivante">${icon("next")}</button>` : ""}
      </div>
      <div class="cs-details"></div>
      <div class="cs-actions"></div>`,
    onClose: () => {
      if (untilt) untilt();
      if (unkeys) unkeys();
    }
  });
  const holder = sheet.body.querySelector(".cs-card");
  const details = sheet.body.querySelector(".cs-details");
  const actions = sheet.body.querySelector(".cs-actions");

  function paintCard() {
    const count = ownedCount(card.key);
    sheet.setTitle(`${cardNumber(card)} · ${cardName(card)}`);
    if (untilt) untilt();
    render(holder, cardHTML(card, { count, locked: count <= 0, eager: true }));
    untilt = attachTilt(holder.firstElementChild);
    render(details, count > 0 ? cardDetailsHTML(card) : "");
  }

  function paintActions() {
    const count = ownedCount(card.key);
    if (card.mega) {
      const base = megaBaseDex(card.mega);
      const legendary = base.category === "legendary" || base.category === "mythical";
      render(actions, html`
        <div class="panel cs-note">
          <p>Méga-Évolution de <b>#${String(base.id).padStart(3, "0")} ${base.name}</b></p>
          <p class="hint">${count > 0
            ? `Tu as ${plural(count, "exemplaire")} de cette carte Méga.`
            : `Pas encore trouvée. Elle se cache dans les boosters standard et ses boosters de type et de région${legendary ? ", et plus souvent dans le Booster Légendaire" : ""} (environ 1 booster sur ${Math.round(1 / MEGA_CHANCE)} contient une Méga).`}</p>
        </div>`);
      return;
    }
    if (count <= 0) {
      render(actions, html`<div class="panel cs-note"><p class="hint">Obtiens cette carte dans un booster pour pouvoir l'améliorer.</p></div>`);
      return;
    }
    const level = getCardLevel(card.key);
    const spare = getSpareCopies(card.key);
    const cost = getUpgradeCost(card);
    const price = sellPrice(card);
    render(actions, html`
      ${cost ? html`
        <div class="panel cs-up">
          <p class="cs-up-title">Niveau ${level} <span>→</span> ${level + 1} <b>+${Math.round(LEVEL_BONUS * 100)} % sur toutes les stats</b></p>
          <div class="cs-costs">
            <span class="tag ${spare >= cost.copies ? "green" : "red"}">${plural(cost.copies, "doublon")} <small>(tu en as ${fmt(spare)})</small></span>
            <span class="tag ${state.coins >= cost.coins ? "green" : "red"}"><i class="coin"></i> ${fmt(cost.coins)}</span>
          </div>
          <button class="btn btn-gold btn-block" type="button" data-act="upgrade" ${spare >= cost.copies && state.coins >= cost.coins ? "" : "disabled"}>Améliorer au niveau ${level + 1}</button>
        </div>`
        : html`<div class="panel cs-note"><p class="cs-max">Niveau maximum atteint (${MAX_CARD_LEVEL})</p></div>`}
      ${spare > 0 ? html`
        <div class="panel cs-sell">
          <div class="cs-sell-head"><b>Revendre</b><span class="hint">${plural(spare, "doublon")} · ${plural(price, "pièce")} l'unité</span></div>
          <div class="cs-sell-btns">
            <button class="btn btn-sm" type="button" data-act="sell1">1 doublon (+${fmt(price)})</button>
            ${spare > 1 ? html`<button class="btn btn-sm" type="button" data-act="sellAll">Les ${fmt(spare)} (+${fmt(spare * price)})</button>` : ""}
          </div>
        </div>` : ""}`);
  }

  on(sheet.body, "click", "[data-step]", (e, btn) => {
    const i = list.indexOf(card.key);
    const next = anyCardFromKey(list[(i + Number(btn.dataset.step) + list.length) % list.length]);
    if (!next) return;
    card = next;
    paintCard();
    paintActions();
  });
  on(sheet.body, "click", "[data-act]", async (e, btn) => {
    const act = btn.dataset.act;
    if (act === "upgrade") {
      const result = upgradeCard(card);
      if (result !== "ok") {
        toast(result === "coins" ? "Pas assez de pièces." : result === "copies" ? "Il te manque des doublons. Ouvre des boosters !" : "Cette carte est déjà au niveau maximum.", "bad");
        return;
      }
      commit("coins", "collection");
      sfx.good();
      haptic(20);
      paintCard();
      paintActions();
      holder.firstElementChild.classList.add("level-up");
      toast(`${card.dex.name} passe au niveau ${getCardLevel(card.key)} !`, "good");
    } else if (act === "sell1" || act === "sellAll") {
      const spare = getSpareCopies(card.key);
      const n = act === "sell1" ? 1 : spare;
      if (n > 1) {
        const ok = await confirmDialog({
          title: `Revendre ${fmt(n)} doublons ?`,
          text: `Tu gardes 1 exemplaire de ${card.dex.name}.`,
          ok: `Revendre (+${fmt(n * sellPrice(card))})`
        });
        if (!ok) return;
      }
      const gain = sellCopies(card, n);
      if (!gain) return;
      commit("coins", "collection");
      sfx.coin();
      toast(`+${fmt(gain)} pièces`, "good");
      bump(document.getElementById("statCoins"));
      paintCard();
      paintActions();
    }
  });

  // Flèches du clavier (ordinateur)
  if (list) {
    const keys = e => {
      if (e.key === "ArrowLeft") sheet.body.querySelector(".cs-nav.prev").click();
      if (e.key === "ArrowRight") sheet.body.querySelector(".cs-nav.next").click();
    };
    addEventListener("keydown", keys);
    unkeys = () => removeEventListener("keydown", keys);
    // Téléphone : glisser la carte vers la gauche ou la droite
    let x0 = null, y0 = 0;
    holder.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    holder.addEventListener("touchend", e => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      const dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) sheet.body.querySelector(dx < 0 ? ".cs-nav.next" : ".cs-nav.prev").click();
    }, { passive: true });
  }

  paintCard();
  paintActions();
  return sheet;
}
