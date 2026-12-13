// ============================================================
// Stellaire TCG — Fenêtre « Compte »
// Invité : formulaire pseudo + mot de passe (connexion ou création).
// Connecté : fiche du joueur avec ses raccourcis et la déconnexion.
// ============================================================
import { state } from "../core/store.js";
import { DEMO_MODE } from "../core/config.js";
import { html, fmt, on } from "../core/dom.js";
import { openSheet, toast, busy, confirmDialog } from "../core/ui.js";
import { go } from "../core/router.js";
import { cardFromKey } from "../data/dex.js";
import { getCardPower, getCardLevel } from "../game/stats.js";
import { collectionStats } from "../game/economy.js";
import { myAvatarHTML, bannerStyle, displayTitle } from "./avatar.js";
import { cardName } from "./card.js";
import { login, logout } from "../net/session.js";
import { cloudStatusText } from "../net/sync.js";
import { startDiscord } from "../net/discord.js";

function loginView() {
  return html`
    <p class="hint">${DEMO_MODE
      ? "Connecte-toi avec ton compte Stellaire habituel. Seuls les admins et les testeurs peuvent entrer."
      : html`Mode <strong>Invité</strong>. Choisis un <strong>pseudo</strong> et un <strong>mot de passe</strong> (sans e-mail) pour créer ou retrouver ton compte.`}</p>
    <p class="hint acc-cloud">${cloudStatusText()}</p>
    <form class="form-stack" data-login novalidate>
      <input class="input" name="pseudo" type="text" placeholder="Pseudo" maxlength="24" autocomplete="username" autocapitalize="off" spellcheck="false">
      <input class="input" name="password" type="password" placeholder="Mot de passe (6 caractères min.)" maxlength="48" autocomplete="current-password">
      <p class="form-error" data-error hidden></p>
      <button class="btn btn-gold btn-big btn-block" type="submit">${DEMO_MODE ? "Entrer sur le site de test" : "Connexion / Créer un compte"}</button>
    </form>
    ${DEMO_MODE ? "" : html`
      <div class="panel acc-forgot">
        <strong>Mot de passe oublié ?</strong>
        <p class="hint">Si tu as lié Discord dans ton profil, tu peux en choisir un nouveau. Sinon, demande à Cara25 ou Ronflex.</p>
        <button class="btn btn-discord btn-block" type="button" data-acc="discord">Récupérer avec Discord</button>
      </div>`}`;
}

function profileView() {
  const stats = collectionStats();
  let best = null;
  let bestPower = 0;
  let upgraded = 0;
  for (const key of Object.keys(state.collection)) {
    const card = cardFromKey(key);
    if (!card) continue;
    const power = getCardPower(card);
    if (power > bestPower) { bestPower = power; best = card; }
    if (getCardLevel(key) > 1) upgraded += 1;
  }
  return html`
    <div class="acc-hero" style="${bannerStyle(state.profile.banner)}">
      ${myAvatarHTML(64)}
      <div class="acc-id">
        <strong>${state.activeAccount}</strong>
        <span>${displayTitle()}${state.adminUnlocked ? html` <b class="tag gold">Admin</b>` : ""}</span>
      </div>
    </div>
    <p class="hint acc-cloud">${state.testProfile ? "Profil de test : rien n'est envoyé sur ton vrai compte." : cloudStatusText()}</p>
    <div class="acc-stats">
      <div><strong>${fmt(stats.unique)}</strong><span>cartes</span></div>
      <div><strong>${fmt(stats.shinies)}</strong><span>Shinys</span></div>
      <div><strong>${fmt(upgraded)}</strong><span>améliorées</span></div>
      <div><strong>${fmt(state.coins)}</strong><span>pièces</span></div>
    </div>
    ${best ? html`<div class="row acc-best"><span>Ta carte la plus forte</span><strong>${cardName(best)}</strong><em>${fmt(bestPower)}</em></div>` : ""}
    <div class="form-stack">
      <button class="btn btn-gold btn-block" type="button" data-acc="profile">Voir mon profil</button>
      <button class="btn btn-block" type="button" data-acc="binder">Mon classeur</button>
      ${state.adminUnlocked ? html`<button class="btn btn-block" type="button" data-acc="admin">Espace admin</button>` : ""}
      <button class="btn btn-ghost btn-block" type="button" data-acc="logout">Se déconnecter</button>
    </div>`;
}

export function openAccountSheet() {
  const logged = !!state.activeAccount;
  const sheet = openSheet({
    title: logged ? "Mon compte" : "Connexion",
    className: "acc-sheet",
    body: logged ? profileView() : loginView()
  });
  const form = sheet.body.querySelector("[data-login]");
  if (form) {
    form.addEventListener("submit", e => {
      e.preventDefault();
      const error = form.querySelector("[data-error]");
      error.hidden = true;
      busy(form.querySelector("button[type=submit]"), async () => {
        const result = await login(form.pseudo.value, form.password.value);
        if (result.ok) {
          sheet.close();
          toast(result.message, "good");
        } else {
          error.textContent = result.message;
          error.hidden = false;
        }
      });
    });
    if (matchMedia("(hover: hover)").matches) form.pseudo.focus({ preventScroll: true });
  }
  on(sheet.body, "click", "[data-acc]", async (e, button) => {
    const what = button.dataset.acc;
    if (what === "discord") { startDiscord("recover"); return; }
    if (what === "logout") {
      const sure = await confirmDialog({
        title: "Se déconnecter ?",
        text: DEMO_MODE ? "Ton profil de test reste gardé sur cet appareil." : "Tes cartes restent sauvegardées en ligne : tu les retrouveras en te reconnectant.",
        ok: "Se déconnecter"
      });
      if (!sure) return;
      sheet.close();
      const result = await logout();
      toast(result.message);
      return;
    }
    sheet.close();
    go(what);
  });
}
