// ============================================================
// Stellaire TCG — Icône de joueur, bannière et titre
// L'icône ronde montre une carte du joueur sur un fond de la couleur
// de son type (ou d'une couleur choisie), avec un contour selon la rareté.
// ============================================================
import { html } from "../core/dom.js";
import { state } from "../core/store.js";
import { cardFromKey, artUrl } from "../data/dex.js";
import { typeColor, rarityTier } from "../data/rarity.js";
import { DEFAULT_TITLE, unlockedTitles } from "../game/economy.js";

// key : clé de carte (« 25_N ») ou null ; size en pixels ; bg : couleur choisie (sinon celles du type)
export function avatarHTML(key, size = 44, bg = null) {
  const card = key ? cardFromKey(key) : null;
  if (!card) return html`<span class="avatar is-empty" style="--size:${size}px"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></span>`;
  const t1 = bg || typeColor(card.dex.type1);
  const t2 = bg || typeColor(card.dex.type2 || card.dex.type1);
  const tier = rarityTier(card.rarity);
  return html`<span class="avatar tier-${tier}${card.shiny ? " is-shiny" : ""}" style="--size:${size}px;--t1:${t1};--t2:${t2}"><img src="${artUrl(card.dex.id, card.shiny)}" alt="" loading="lazy" decoding="async" draggable="false"></span>`;
}
export const myAvatarHTML = (size = 44) => avatarHTML(state.profile.avatar, size, state.profile.avatarBg);

// ---------- Bannières de profil (img/bannieres/<id>.webp) ----------
export const BANNERS = [
  { id: "nuit-etoilee", name: "Nuit étoilée" }, { id: "galaxie", name: "Galaxie" },
  { id: "aurore", name: "Aurore boréale" }, { id: "foret", name: "Forêt" },
  { id: "cerisiers", name: "Cerisiers" }, { id: "ocean", name: "Plage" },
  { id: "recif", name: "Récif" }, { id: "montagnes", name: "Montagnes" },
  { id: "desert", name: "Désert" }, { id: "volcan", name: "Volcan" },
  { id: "orage", name: "Orage" }, { id: "ville-neon", name: "Ville néon" },
  { id: "lagon", name: "Lagon" }, { id: "chateau", name: "Château" },
  { id: "temple", name: "Temple" }, { id: "cosmos", name: "Cosmos" },
  { id: "neige", name: "Neige" }, { id: "prairie", name: "Prairie" },
  { id: "lune", name: "Pleine lune" }, { id: "sakura-nuit", name: "Sakura de nuit" },
  { id: "foret-automne", name: "Forêt d'automne" }, { id: "abysses", name: "Abysses" },
  { id: "cristaux", name: "Grotte de cristal" }, { id: "coucher", name: "Coucher de soleil" }
];
export const DEFAULT_BANNER = "nuit-etoilee";
export const bannerId = id => BANNERS.some(b => b.id === id) ? id : DEFAULT_BANNER;
// Valeur à poser dans style="…" pour afficher une bannière
export const bannerStyle = id => `background-image:url('img/bannieres/${bannerId(id)}.webp')`;

// Titre affiché : celui choisi s'il est débloqué, sinon « Dresseur »
export function displayTitle() {
  const title = state.profile.title;
  return title && unlockedTitles().includes(title) ? title : DEFAULT_TITLE;
}
// Titre d'un autre joueur (venu du serveur) : on n'affiche que les titres qui existent dans le jeu
export { isKnownTitle } from "../game/economy.js";
