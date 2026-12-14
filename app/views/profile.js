// ============================================================
// Stellaire TCG — Mon profil
// Bannière, icône, titre et bio ; la vitrine (3 cartes favorites, aussi
// montrée à l'Accueil) ; les statistiques ; puis les réglages : son,
// installation de l'appli, sécurité du compte (Discord).
// ============================================================
import { state, commit } from "../core/store.js";
import { TOTAL_DEX, DEMO_MODE } from "../core/config.js";
import { html, render, on, icon, fmt, $ } from "../core/dom.js";
import { openSheet, toast } from "../core/ui.js";
import { soundOn, toggleSound } from "../core/sound.js";
import { cardFromKey } from "../data/dex.js";
import { ACHIEVEMENTS, collectionStats, unlockedTitles } from "../game/economy.js";
import { cardHTML, cardBackHTML } from "../ui/card.js";
import { myAvatarHTML, BANNERS, bannerId, bannerStyle, displayTitle } from "../ui/avatar.js";
import { openCardPicker } from "../ui/picker.js";
import { installMode, promptInstall } from "../net/pwa.js";
import { startDiscord, unlinkDiscord } from "../net/discord.js";
import { cloudStatusText } from "../net/sync.js";

let root;
const BG_COLORS = ["#8f7cff", "#4ea8ff", "#3fd0c9", "#52d67a", "#ffd93d", "#ff9d3d", "#ff5f6d", "#ff6fb0", "#c9a0ff", "#a9c0d6", "#2a2f55", "#f3f4ff"];

function openBannerPicker() {
  const current = bannerId(state.profile.banner);
  const sheet = openSheet({
    title: "Choisis ta bannière",
    className: "pr-banner-sheet",
    body: html`<div class="pr-banners">${BANNERS.map(b => html`
      <button class="pr-banner-opt${b.id === current ? " active" : ""}" type="button" data-id="${b.id}">
        <span style="${bannerStyle(b.id)}"></span><small>${b.name}</small>
      </button>`)}</div>`
  });
  on(sheet.body, "click", "[data-id]", (e, button) => {
    state.profile.banner = button.dataset.id;
    commit("profile");
    sheet.close();
    toast("Bannière mise à jour !", "good");
  });
}

// Icône : on choisit la couleur de fond, puis la carte
function openAvatarPicker() {
  const sheet = openSheet({
    title: "Couleur de fond de ton icône",
    body: html`
      <div class="pr-bg-preview">${myAvatarHTML(88)}</div>
      <div class="pr-bg-row">
        <button class="pr-bg${state.profile.avatarBg ? "" : " active"}" type="button" data-bg="" aria-label="Couleurs du type">Auto</button>
        ${BG_COLORS.map(c => html`<button class="pr-bg${state.profile.avatarBg === c ? " active" : ""}" type="button" data-bg="${c}" style="--c:${c}" aria-label="Couleur ${c}"></button>`)}
      </div>
      <div class="form-stack">
        <button class="btn btn-gold btn-block" type="button" data-pick>Choisir une carte comme icône</button>
        <button class="btn btn-block" type="button" data-done>Terminer</button>
      </div>`
  });
  on(sheet.body, "click", "[data-bg]", (e, button) => {
    state.profile.avatarBg = button.dataset.bg || null;
    commit("profile");
    for (const b of sheet.body.querySelectorAll(".pr-bg")) b.classList.toggle("active", b === button);
    render(sheet.body.querySelector(".pr-bg-preview"), myAvatarHTML(88));
  });
  on(sheet.body, "click", "[data-done]", () => sheet.close());
  on(sheet.body, "click", "[data-pick]", async () => {
    sheet.close();
    const key = await openCardPicker({ title: "Choisis ton icône de profil", highlight: [state.profile.avatar] });
    if (!key) return;
    state.profile.avatar = key;
    commit("profile");
    toast("Icône de profil mise à jour !", "good");
  });
}

async function pickFavorite(index) {
  const favorites = state.profile.favorites;
  const key = await openCardPicker({
    title: `Carte de vitrine n°${index + 1}`,
    sortByPower: true,
    exclude: favorites.filter((k, i) => i !== index)
  });
  if (!key) return;
  const next = favorites.slice();
  if (index < next.length) next[index] = key; else next.push(key);
  state.profile.favorites = next.slice(0, 3);
  commit("profile");
}

function mount(node) {
  root = node;
  render(root, html`
    <div class="pr-cols">
      <div>
        <section class="pr-hero">
          <div class="pr-banner"><button class="btn btn-sm" type="button" data-act="banner">${icon("edit")}Bannière</button></div>
          <div class="pr-id">
            <button class="pr-avatar" type="button" data-act="avatar" aria-label="Changer d'icône de profil"><span data-avatar></span><i>${icon("edit")}</i></button>
            <div><h1 class="pr-name"></h1><p class="pr-title"></p></div>
          </div>
          <p class="pr-bio" hidden></p>
        </section>

        <div class="sec-head"><h2 class="sec-title">Ma vitrine</h2><span class="sec-note">3 cartes favorites, montrées à l'Accueil</span></div>
        <div class="pr-favs"></div>

        <div class="pr-stats"></div>
      </div>

      <div>
        <div class="sec-head"><h2 class="sec-title">Personnaliser</h2></div>
        <section class="panel form-stack">
          <label class="field"><span>Titre affiché</span><select class="select" data-title></select></label>
          <label class="field"><span>Bio <em data-bio-count></em></span>
            <textarea class="input" data-bio maxlength="120" rows="2" placeholder="Quelques mots sur toi…"></textarea></label>
        </section>

        <div class="sec-head"><h2 class="sec-title">Réglages</h2></div>
        <section class="panel pr-settings">
          <button class="row" type="button" data-act="sound"><span data-sound-ic></span><span class="row-main"><span class="row-title">Sons du jeu</span><span class="row-sub" data-sound></span></span></button>
          <div class="row pr-install" hidden>
            <span class="row-main"><span class="row-title">Installer l'appli</span><span class="row-sub" data-install-text></span></span>
            <button class="btn btn-gold btn-sm" type="button" data-act="install">Installer</button>
          </div>
        </section>

        <div class="sec-head"><h2 class="sec-title">Sécurité du compte</h2></div>
        <section class="panel pr-security"></section>
      </div>
    </div>`);

  on(root, "click", "[data-act]", (e, button) => {
    const act = button.dataset.act;
    if (act === "banner") openBannerPicker();
    else if (act === "avatar") openAvatarPicker();
    else if (act === "sound") { toggleSound(); update(); }
    else if (act === "install") promptInstall();
    else if (act === "login") $("#accountBtn").click();
    else if (act === "discord-link") startDiscord("link");
    else if (act === "discord-unlink") unlinkDiscord();
  });
  on(root, "click", "[data-fav]", (e, slot) => {
    if (e.target.closest("[data-unfav]")) return;
    pickFavorite(Number(slot.dataset.fav));
  });
  on(root, "click", "[data-unfav]", (e, button) => {
    state.profile.favorites.splice(Number(button.dataset.unfav), 1);
    commit("profile");
  });
  $("[data-title]", root).addEventListener("change", e => {
    if (!unlockedTitles().includes(e.target.value)) return;
    state.profile.title = e.target.value;
    commit("profile");
  });
  $("[data-bio]", root).addEventListener("input", e => {
    state.profile.bio = e.target.value.slice(0, 120);
    $("[data-bio-count]", root).textContent = `${state.profile.bio.length} / 120`;
    const view = $(".pr-bio", root);
    view.textContent = state.profile.bio;
    view.hidden = !state.profile.bio;
    commit("profile-bio"); // enregistre sans redessiner la page pendant qu'on écrit
  });
}

function securityHTML() {
  if (DEMO_MODE) return html`<p class="hint">Discord n'est pas disponible sur le site de test.</p>`;
  if (!state.activeAccount) {
    return html`<p class="hint">${cloudStatusText()}</p><button class="btn btn-gold btn-block" type="button" data-act="login">Créer un compte / Me connecter</button>`;
  }
  if (state.profile.discordLinked) {
    return html`<p class="pr-safe ok">Discord lié : tu pourras récupérer ton compte si tu oublies ton mot de passe.</p>
      <button class="btn btn-block" type="button" data-act="discord-unlink">Délier Discord</button>`;
  }
  return html`<p class="pr-safe warn">Si tu oublies ton mot de passe, tu perds ton compte. Lie ton Discord pour pouvoir le récupérer.</p>
    <button class="btn btn-discord btn-block" type="button" data-act="discord-link">Lier mon compte Discord</button>`;
}

function update() {
  const p = state.profile;
  $(".pr-banner", root).style.cssText = bannerStyle(p.banner);
  render($("[data-avatar]", root), myAvatarHTML(88));
  $(".pr-name", root).textContent = state.activeAccount || "Invité";
  $(".pr-title", root).textContent = displayTitle() + (state.testProfile ? " · profil de test" : "");
  const bioView = $(".pr-bio", root);
  bioView.textContent = p.bio || "";
  bioView.hidden = !p.bio;

  // Vitrine : 3 emplacements
  render($(".pr-favs", root), [0, 1, 2].map(i => {
    const key = p.favorites[i];
    const card = key && state.collection[key] > 0 ? cardFromKey(key) : null;
    return card
      ? html`<div class="pr-fav is-filled" data-fav="${i}" role="button" tabindex="0" aria-label="Changer cette carte">
          ${cardHTML(card, { mini: true, count: state.collection[key] })}
          <button class="pr-unfav" type="button" data-unfav="${i}" aria-label="Retirer de la vitrine">${icon("close")}</button>
        </div>`
      : html`<button class="pr-fav" type="button" data-fav="${i}">${cardBackHTML()}<span>${icon("plus")}Ajouter</span></button>`;
  }));

  const stats = collectionStats();
  const best = state.stats.bestStarMs;
  render($(".pr-stats", root), [
    ["Boosters ouverts", fmt(state.stats.boostersOpened)],
    ["Pokédex", `${fmt(stats.unique)} / ${fmt(TOTAL_DEX)}`],
    ["Shinys", fmt(stats.shinies)],
    ["Succès", `${state.achievementsClaimed.length} / ${ACHIEVEMENTS.length}`],
    ["Combats gagnés", fmt(state.stats.battlesWon)],
    ["Meilleure étoile", best ? `${best} ms` : "—"]
  ].map(([label, value]) => html`<div class="pr-stat"><strong>${value}</strong><span>${label}</span></div>`));

  const select = $("[data-title]", root);
  render(select, unlockedTitles().map(t => html`<option value="${t}">${t}</option>`));
  select.value = displayTitle();
  const bio = $("[data-bio]", root);
  if (document.activeElement !== bio) bio.value = p.bio || "";
  $("[data-bio-count]", root).textContent = `${(p.bio || "").length} / 120`;

  const on_ = soundOn();
  render($("[data-sound-ic]", root), icon(on_ ? "sound" : "mute"));
  $("[data-sound]", root).textContent = on_ ? "Activés · touche pour couper" : "Coupés · touche pour remettre";
  const mode = installMode();
  $(".pr-install", root).hidden = !mode;
  $('[data-act="install"]', root).hidden = mode !== "button";
  $("[data-install-text]", root).textContent = mode === "ios"
    ? "Sur iPhone : dans Safari, touche Partager (le carré avec une flèche), puis « Sur l'écran d'accueil »."
    : "Ajoute Stellaire sur ton écran d'accueil : il s'ouvrira en plein écran, comme une vraie appli.";

  render($(".pr-security", root), securityHTML());
}

export const view = { topics: ["profile", "account", "collection", "goals", "site", "battles", "minigames"], mount, update };
