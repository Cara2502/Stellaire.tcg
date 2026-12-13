// ============================================================
// Stellaire TCG — Suite du démarrage
// Chargée juste après le premier affichage : comptes, sauvegarde en
// ligne, site de test, maintenance, colis, Discord, appli installable.
// ============================================================
import { state, watch } from "./core/store.js";
import { DEMO_MODE } from "./core/config.js";
import { html, $, render } from "./core/dom.js";
import { openSheet } from "./core/ui.js";
import { initSync, onPulled } from "./net/sync.js";
import { initSite, verifyAdmin, setAccountOpener } from "./net/site.js";
import { initDemo, setGateLogin } from "./net/demo.js";
import { initGifts, checkGifts } from "./net/gifts.js";
import { login } from "./net/session.js";
import { handleDiscordReturn } from "./net/discord.js";
import { initPwa } from "./net/pwa.js";
import { initSocial } from "./net/social.js";
import { openAccountSheet } from "./ui/account-sheet.js";
import { myAvatarHTML } from "./ui/avatar.js";

// Bouton « compte » de la barre du haut : icône du joueur, ou « Se connecter »
function paintAccountButton() {
  const button = $("#accountBtn");
  if (!button) return;
  const logged = !!state.activeAccount;
  button.classList.toggle("is-guest", !logged);
  button.setAttribute("aria-label", logged ? `Mon compte (${state.activeAccount})` : "Se connecter");
  render(button, myAvatarHTML(34));
}

// Fenêtre de bienvenue : une fois par visite, pour les invités du vrai site
function welcome() {
  let seen = false;
  try { seen = sessionStorage.getItem("stellaire_welcome_seen") === "1"; } catch (e) {}
  if (DEMO_MODE || state.activeAccount || state.testProfile || seen) return;
  const sheet = openSheet({
    title: "Bienvenue sur Stellaire TCG",
    className: "welcome-sheet",
    onClose: () => { try { sessionStorage.setItem("stellaire_welcome_seen", "1"); } catch (e) {} },
    body: html`
      <p>Ouvre des boosters, complète ton classeur des 1025 Pokémon et affronte les autres dresseurs.</p>
      <p class="hint">Crée un <strong>compte gratuit</strong> (pseudo + mot de passe, <strong>sans e-mail</strong>) pour ne jamais perdre tes cartes.</p>
      <div class="form-stack">
        <button class="btn btn-gold btn-big btn-block" type="button" data-w="account">Créer un compte / Me connecter</button>
        <button class="btn btn-block" type="button" data-w="guest">Continuer en invité</button>
      </div>
      <p class="hint welcome-note">En invité, tes cartes restent seulement sur cet appareil.</p>`
  });
  sheet.body.addEventListener("click", e => {
    const button = e.target.closest("[data-w]");
    if (!button) return;
    sheet.close();
    if (button.dataset.w === "account") openAccountSheet();
  });
}

export async function boot() {
  paintAccountButton();
  watch(["account", "profile", "all"], paintAccountButton);
  $("#accountBtn").addEventListener("click", openAccountSheet);

  setAccountOpener(openAccountSheet);
  setGateLogin(login);
  onPulled(() => { verifyAdmin(); checkGifts(); });

  initSite();     // maintenance, compteur de visites, vérification admin
  initDemo();     // site de test : écran d'accès, profil de test, boîte à outils
  initSync();     // relit la sauvegarde en ligne avant d'y écrire
  initGifts();
  initSocial();   // amis et échanges : pastille de la barre du bas
  welcome();
  handleDiscordReturn(login);

  initPwa();     // appli installable + service worker
}
