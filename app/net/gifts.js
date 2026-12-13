// ============================================================
// Stellaire TCG — Colis envoyés par l'équipe
// Contenu d'un colis : { coins, boosters, packs: { shiny: 1, "type:Feu": 2 },
//   cards: { "25_N": 1 }, levels: { "6_N": 5 } }. Les quantités peuvent être négatives.
// Le serveur marque le colis « reçu » dès qu'il le donne : on l'applique et on
// renvoie aussitôt la sauvegarde.
// ============================================================
import { state, commit, isValidPackId, persistNow } from "../core/store.js";
import { DEMO_MODE, MAX_CARD_LEVEL, isValidCardKey } from "../core/config.js";
import { html, fmt } from "../core/dom.js";
import { openSheet } from "../core/ui.js";
import { cardFromKey } from "../data/dex.js";
import { packInfo } from "../game/packs.js";
import { progressGoal, touchCollection } from "../game/economy.js";
import { call } from "./api.js";
import { credentials } from "./accounts.js";
import { cloud, pushSave, saveToVault } from "./sync.js";

const LIMITS = { coins: 10000000, boosters: 10000, pack: 1000, card: 999 };
const clampGift = (n, max) => Math.max(-max, Math.min(max, Math.trunc(Number(n) || 0)));
const signed = n => (n > 0 ? "+" : "") + fmt(n);
const label = card => card.dex.name + (card.shiny ? " ✦" : "");

// Applique un colis au joueur. Renvoie la liste lisible de ce qui a changé.
export function applyGift(content) {
  const lines = [];
  if (!content || typeof content !== "object") return lines;
  const coins = clampGift(content.coins, LIMITS.coins);
  if (coins) {
    state.coins = Math.max(0, state.coins + coins);
    lines.push(`${signed(coins)} pièces`);
  }
  const boosters = clampGift(content.boosters, LIMITS.boosters);
  if (boosters) {
    state.boosters = Math.max(0, state.boosters + boosters);
    lines.push(`${signed(boosters)} booster${Math.abs(boosters) > 1 ? "s" : ""}`);
  }
  for (const [id, n] of Object.entries(content.packs && typeof content.packs === "object" ? content.packs : {})) {
    const q = clampGift(n, LIMITS.pack);
    if (!q || !isValidPackId(id)) continue;
    const next = Math.max(0, (state.packs[id] || 0) + q);
    if (next > 0) state.packs[id] = next; else delete state.packs[id];
    lines.push(`${signed(q)} ${packInfo(id).name}`);
  }
  for (const [key, n] of Object.entries(content.cards && typeof content.cards === "object" ? content.cards : {})) {
    const q = clampGift(n, LIMITS.card);
    const card = isValidCardKey(key) ? cardFromKey(key) : null;
    if (!q || !card) continue;
    const before = state.collection[key] || 0;
    const after = Math.max(0, before + q);
    if (after > 0) state.collection[key] = after;
    else { delete state.collection[key]; delete state.cardLevels[key]; }
    if (before === 0 && after > 0) progressGoal("m-2", 1);
    lines.push(`${signed(q)} ${label(card)}`);
  }
  for (const [key, level] of Object.entries(content.levels && typeof content.levels === "object" ? content.levels : {})) {
    const card = isValidCardKey(key) ? cardFromKey(key) : null;
    if (!card || !(state.collection[key] > 0)) continue;
    const v = Math.max(1, Math.min(MAX_CARD_LEVEL, Math.trunc(Number(level) || 1)));
    if (v > 1) state.cardLevels[key] = v; else delete state.cardLevels[key];
    lines.push(`${label(card)} niveau ${v}`);
  }
  touchCollection();
  return lines;
}

// Texte court d'un colis (fiche admin, historique)
export function describeGift(content) {
  if (!content || typeof content !== "object") return "—";
  const parts = [];
  if (Number(content.coins)) parts.push(`${signed(Number(content.coins))} pièces`);
  if (Number(content.boosters)) parts.push(`${signed(Number(content.boosters))} boosters`);
  for (const [id, n] of Object.entries(content.packs || {})) if (Number(n) && isValidPackId(id)) parts.push(`${signed(Number(n))} ${packInfo(id).name}`);
  for (const [k, n] of Object.entries(content.cards || {})) {
    const card = isValidCardKey(k) ? cardFromKey(k) : null;
    if (card && Number(n)) parts.push(`${signed(Number(n))} ${label(card)}`);
  }
  for (const [k, level] of Object.entries(content.levels || {})) {
    const card = isValidCardKey(k) ? cardFromKey(k) : null;
    if (card) parts.push(`${label(card)} niv. ${level}`);
  }
  return parts.join(" • ") || "—";
}

function showReceived(received) {
  const sheet = openSheet({
    title: received.length > 1 ? `${received.length} colis de l'équipe` : "Un colis de l'équipe !",
    className: "gift-sheet",
    body: html`
      ${received.map(g => html`
        <div class="panel gift-item">
          ${g.message ? html`<p class="gift-msg">« ${g.message} »${g.by ? html` <span>— ${g.by}</span>` : ""}</p>` : ""}
          <ul>${g.lines.length ? g.lines.map(l => html`<li>${l}</li>`) : html`<li>Rien à appliquer</li>`}</ul>
        </div>`)}`,
    foot: html`<button class="btn btn-gold btn-block" type="button" data-close>Super, merci !</button>`
  });
  sheet.node.querySelector("[data-close]").addEventListener("click", () => sheet.close());
}

let checking = false;
let lastCheck = 0;
// Récupère les colis en attente (vrai site uniquement, sauvegarde en ligne déjà relue)
export async function checkGifts() {
  const cred = credentials();
  if (DEMO_MODE || checking || !state.activeAccount || state.testProfile || !cred || !cloud.pulled) return;
  checking = true;
  lastCheck = Date.now();
  try {
    const r = await call("tcg_cadeaux", { p_key: cred.key, p_hash: cred.hash });
    const list = r.ok && r.data && r.data.status === "ok" && Array.isArray(r.data.cadeaux) ? r.data.cadeaux : [];
    if (!list.length) return;
    const received = list.map(g => ({ lines: applyGift(g.contenu), message: g.message || "", by: g.par || "" }));
    commit("all");
    persistNow();
    saveToVault();
    pushSave(true); // la sauvegarde en ligne contient tout de suite le colis
    showReceived(received);
  } finally {
    checking = false;
  }
}

// Toutes les 5 minutes (page affichée) et au retour sur la page (une fois par minute au plus)
export function initGifts() {
  const soon = () => { if (!document.hidden && Date.now() - lastCheck > 60000) checkGifts(); };
  setInterval(soon, 300000);
  document.addEventListener("visibilitychange", soon);
}
