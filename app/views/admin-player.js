// ============================================================
// Stellaire TCG — Admin : fiche d'un joueur
// Une fenêtre à 5 onglets : Aperçu, Tirages, Cartes, Donner, Compte.
// La sauvegarde du joueur vient du serveur : elle est toujours nettoyée
// (sanitizeState) avant d'être lue, et rien de ce qu'elle contient n'est
// inséré tel quel dans la page.
// Les colis (cadeaux ou corrections) partent dans la boîte aux lettres du
// joueur : c'est son jeu qui les applique à sa prochaine connexion.
// ============================================================
import { html, render, on, icon, fmt, plural } from "../core/dom.js";
import { TOTAL_DEX, MAX_CARD_LEVEL, REGIONS, clampInt } from "../core/config.js";
import { sanitizeState, isValidPackId } from "../core/store.js";
import { toast, openSheet, confirmDialog, seg, setSeg, bindSeg, busy } from "../core/ui.js";
import { DEX, cardFromKey, spriteUrl } from "../data/dex.js";
import { megaFromKey, megaName, megaImage } from "../data/megas.js";
import { TYPES, rarityRank, rarityColor } from "../data/rarity.js";
import { getCardPower } from "../game/stats.js";
import { ACHIEVEMENTS } from "../game/economy.js";
import { packInfo, packImage } from "../game/packs.js";
import { cardHTML, cardName } from "../ui/card.js";
import { avatarHTML, bannerStyle, isKnownTitle } from "../ui/avatar.js";
import { normalize } from "../ui/picker.js";
import { describeGift } from "../net/gifts.js";
import {
  adminCall, statusOf, failText, timeAgo, badgesHTML, isAdminPseudo, copyText,
  adminChanged, setTester, openPasswordReset
} from "./admin-shared.js";

const COLLECTION_PAGE = 120;     // cartes affichées d'un coup dans l'onglet Cartes
const OPENINGS_PAGE = 8;         // ouvertures affichées d'un coup dans l'onglet Tirages
const TILES_PER_OPENING = 24;    // au-delà, les cartes les moins rares d'une ouverture sont résumées
// Mêmes limites que celles appliquées par le jeu du joueur (net/gifts.js)
const LIMITS = { coins: 10000000, boosters: 10000, pack: 1000, card: 999 };

const TABS = [
  { id: "apercu", label: "Aperçu" },
  { id: "tirages", label: "Tirages" },
  { id: "collection", label: "Cartes" },
  { id: "donner", label: "Donner" },
  { id: "compte", label: "Compte" }
];
const OPEN_FILTERS = [
  { id: "all", label: "Tout" },
  { id: "big", label: "Légendaires et +" },
  { id: "shiny", label: "Avec Shiny" },
  { id: "new", label: "Avec nouveautés" }
];
const CARD_SORTS = [
  { id: "power", label: "Puissance", fn: (a, b) => b.power - a.power },
  { id: "rarity", label: "Rareté", fn: (a, b) => b.rank - a.rank || b.power - a.power },
  { id: "count", label: "Exemplaires", fn: (a, b) => b.n - a.n || b.power - a.power },
  { id: "id", label: "N°", fn: (a, b) => a.order - b.order },
  { id: "shiny", label: "Shinys", fn: (a, b) => b.rank - a.rank || b.power - a.power }
];
const QUICK = [
  { label: "+500 pièces", coins: 500 },
  { label: "+2 000 pièces", coins: 2000 },
  { label: "−500 pièces", coins: -500 },
  { label: "+5 boosters", boosters: 5 },
  { label: "−5 boosters", boosters: -5 },
  { label: "+1 Booster Shiny", pack: "shiny" },
  { label: "+1 Booster Légendaire", pack: "legend" }
];
const PACK_IDS = ["shiny", "legend", ...TYPES.map(t => `type:${t}`), ...REGIONS.map(r => `region:${r.gen}`)].filter(isValidPackId);
const BIG_RANK = rarityRank("Shiny SR");      // « Légendaires et + » : à partir de Shiny SR
const TOP_RANK = rarityRank("Shiny R");       // étiquette « Top » d'une ouverture

const num = value => Math.max(0, Math.floor(Number(value)) || 0);
const clampSigned = (value, max) => Math.max(-max, Math.min(max, Math.trunc(Number(value) || 0)));
const no3 = id => String(id).padStart(3, "0");
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

function dateText(t) {
  const d = new Date(t);
  if (!Number.isFinite(d.getTime())) return "date inconnue";
  return `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

// Recherche d'un Pokémon par numéro ou par nom (sans accents)
let dexNames = null;
function findDex(query) {
  const q = normalize(query).replace("#", "").trim();
  if (!q) return null;
  const n = Number(q);
  if (Number.isInteger(n) && n >= 1 && n <= TOTAL_DEX) return DEX[n - 1];
  if (!dexNames) dexNames = DEX.map(d => normalize(d.name));
  let i = dexNames.indexOf(q);
  if (i < 0) i = dexNames.findIndex(name => name.startsWith(q));
  if (i < 0 && q.length >= 3) i = dexNames.findIndex(name => name.includes(q));
  return i >= 0 ? DEX[i] : null;
}

function giftText(content) {
  try { return describeGift(content); } catch (e) { return "—"; }
}

// ---------- Lecture prudente de la réponse du serveur ----------
function packLabel(source) {
  if (!source || source === "standard") return "Booster Standard";
  if (source === "outil") return "Outil admin / démo";
  return isValidPackId(source) ? packInfo(source).name : source;
}

// Une entrée par ouverture, la plus récente d'abord. Les anciennes sauvegardes n'ont que
// dropLog (carte par carte) : on regroupe alors les cartes tirées au même moment.
function readOpenings(d) {
  let list = d.openLog;
  let old = false;
  if (!list.length) {
    old = true;
    list = [];
    for (const x of d.dropLog) {
      const last = list[list.length - 1];
      if (last && last.t === x.t && last.s === x.s) last.c.push(x.k);
      else list.push({ t: x.t, s: x.s, p: 1, c: [x.k] });
    }
  }
  return list.slice().reverse().map(o => {
    const items = [];
    for (const raw of o.c) {
      const isNew = raw.endsWith("!");
      const key = isNew ? raw.slice(0, -1) : raw;
      const card = cardFromKey(key) || megaFromKey(key);
      if (card) items.push({ key, card, isNew, rank: rarityRank(card.rarity) });
    }
    items.sort((a, b) => b.rank - a.rank);
    const known = o.s === "standard" || !o.s || isValidPackId(o.s);
    return {
      t: o.t, p: o.p, old, items,
      name: packLabel(o.s),
      image: known ? packImage(o.s) : null,
      top: items[0] || null,
      nNew: items.filter(x => x.isNew).length,
      nShiny: items.filter(x => x.card.shiny).length,
      hasBig: items.some(x => x.rank >= BIG_RANK)
    };
  });
}

function readPlayer(info, asked) {
  const d = sanitizeState(info.data && typeof info.data === "object" ? info.data : {});
  const pseudo = text(info.pseudo, 40) || asked;

  // Ses cartes, avec SON niveau (jamais celui de l'admin)
  const cards = [];
  const dexIds = new Set();
  let shinies = 0;
  let spares = 0;
  for (const [key, n] of Object.entries(d.collection)) {
    const card = cardFromKey(key);
    if (!card) continue;
    const level = clampInt(d.cardLevels[key], 1, MAX_CARD_LEVEL, 1);
    dexIds.add(card.dex.id);
    if (card.shiny) shinies += 1;
    spares += Math.max(0, n - 1);
    cards.push({
      key, card, n, level,
      power: getCardPower(card, level),
      rank: rarityRank(card.rarity),
      order: card.dex.id * 2 + (card.shiny ? 1 : 0),
      search: normalize(`${card.dex.name} ${card.dex.id} ${card.dex.type1} ${card.dex.type2 || ""} ${card.rarity}${card.shiny ? " shiny" : ""}`)
    });
  }
  let megas = 0;
  for (const [key, n] of Object.entries(d.megas)) {
    const card = megaFromKey(key);
    if (!card) continue;
    megas += 1;
    cards.push({
      key, card, n, level: 1, mega: true,
      power: getCardPower(card),
      rank: rarityRank(card.rarity),
      order: 5000 + Number(key.slice(1)),
      search: normalize(`${megaName(card.mega)} mega ${key} ${card.mega.types.join(" ")}`)
    });
  }

  const gifts = (Array.isArray(info.cadeaux) ? info.cadeaux : [])
    .filter(g => g && typeof g === "object")
    .map(g => ({
      id: Number(g.id),
      content: g.contenu && typeof g.contenu === "object" ? g.contenu : {},
      message: text(g.message, 200),
      by: text(g.par, 40) || "?",
      sent: g.le || null,
      received: g.recu || null
    }));
  const alerts = (Array.isArray(info.alertes) ? info.alertes : [])
    .filter(a => a && typeof a === "object" && typeof a.quand === "string")
    .map(a => ({
      when: a.quand.slice(0, 48),
      cardsBefore: num(a.cartes_avant), cardsAfter: num(a.cartes_apres),
      shiniesBefore: num(a.shinys_avant), shiniesAfter: num(a.shinys_apres)
    }));

  return {
    pseudo, key: pseudo.toLowerCase(), d, cards, shinies, spares, megas,
    dexCount: dexIds.size,
    openings: readOpenings(d),
    pending: gifts.filter(g => !g.received),
    received: gifts.filter(g => g.received),
    alerts,
    rawSave: info.data,
    seen: info.maj || null,
    tester: info.testeur === true,
    discord: info.discord === true,
    locked: info.bloque === true
  };
}

// ---------- Morceaux d'affichage ----------
// Petite tuile d'une carte tirée (image légère). La toucher prépare un colis.
function tileHTML(item) {
  const { card, key, isNew } = item;
  const src = card.mega ? megaImage(card.mega) : spriteUrl(card.dex.id, card.shiny);
  return html`
    <button class="ad-pull ${card.shiny ? "is-shiny" : ""} ${item.rank >= BIG_RANK ? "is-big" : ""}" type="button" data-give="${key}" style="--rc:${rarityColor(card.rarity)}" title="${cardName(card)} · ${card.rarity}">
      ${isNew ? html`<i>Nouvelle</i>` : ""}
      <img src="${src}" alt="" width="56" height="56" loading="lazy" decoding="async" draggable="false">
      <b>${cardName(card)}</b><small>${card.rarity}</small>
    </button>`;
}

function cellHTML(c) {
  return html`<button class="ad-cell" type="button" data-give="${c.key}" aria-label="${cardName(c.card)}, ${c.n} exemplaire${c.n > 1 ? "s" : ""}">
    ${cardHTML(c.card, { mini: true, count: c.n, level: c.level, flag: c.n > 1 ? `×${c.n}` : "" })}
  </button>`;
}

// Fenêtre « écris son pseudo pour confirmer » : renvoie true si le pseudo a été tapé
function askTypedName(pseudo) {
  return new Promise(resolve => {
    const sheet = openSheet({
      title: "Remise à zéro",
      className: "ad-typed",
      onClose: result => resolve(result === true),
      body: html`
        <p>Tu vas effacer toute la progression de <b>${pseudo}</b> : cartes, boosters, pièces, missions et statistiques.</p>
        <label class="field">
          <span>Pour continuer, écris son pseudo : <b>${pseudo}</b></span>
          <input class="input" type="text" maxlength="40" autocomplete="off" autocapitalize="none" spellcheck="false">
        </label>`,
      foot: html`
        <button class="btn" type="button" data-act="no">Annuler</button>
        <button class="btn btn-danger" type="button" data-act="yes" disabled>Continuer</button>`
    });
    const field = sheet.node.querySelector("input");
    const yes = sheet.node.querySelector('[data-act="yes"]');
    const matches = () => field.value.trim().toLowerCase() === pseudo.toLowerCase();
    field.addEventListener("input", () => { yes.disabled = !matches(); });
    field.addEventListener("keydown", e => { if (e.key === "Enter" && matches()) sheet.close(true); });
    yes.addEventListener("click", () => { if (matches()) sheet.close(true); });
    sheet.node.querySelector('[data-act="no"]').addEventListener("click", () => sheet.close(false));
    field.focus({ preventScroll: true });
  });
}

// ============================================================
// La fiche
// ============================================================
export function openPlayerSheet(pseudoInput, startTab = "apercu") {
  const asked = String(pseudoInput || "").trim();
  if (!asked) return;

  let alive = true;           // faux dès que la fenêtre est fermée
  let loadId = 0;             // seule la dernière lecture compte
  let v = null;               // la fiche prête à afficher
  let tab = startTab;
  let painted = new Set();    // onglets déjà dessinés (chacun l'est à sa première ouverture)
  let searchTimer = 0;
  let cardTimer = 0;
  const ui = { filter: "all", openShown: OPENINGS_PAGE, sort: "power", query: "", cardShown: COLLECTION_PAGE };
  // Colis en préparation : gardé tant que la fenêtre reste ouverte
  let parcel = { coins: 0, boosters: 0, packs: {}, cards: {}, levels: {} };
  let message = "";

  const sheet = openSheet({
    title: asked,
    className: "wide ad-sheet",
    body: html`<div class="spinner"></div>`,
    onClose: () => {
      alive = false;
      clearTimeout(searchTimer);
      clearTimeout(cardTimer);
    }
  });
  const box = sheet.body;
  const pane = id => box.querySelector(`.ad-ppane[data-pane="${id}"]`);
  const field = name => box.querySelector(`[name="${name}"]`);

  // ---------- Lecture ----------
  async function load(nextTab = tab) {
    tab = nextTab;
    const id = ++loadId;
    render(box, html`<div class="ad-wait"><div class="spinner"></div><p class="hint">Chargement de la fiche…</p></div>`);
    const r = await adminCall("admin_joueur", { p_cible: asked.toLowerCase() });
    if (!alive || id !== loadId) return;
    const status = statusOf(r);
    if (status !== "ok") {
      v = null;
      const why = failText(status, {
        not_found: "Ce compte n'existe pas, ou plus.",
        offline: "Impossible de charger la fiche. Réessaie dans un instant."
      });
      render(box, html`
        <div class="empty">
          <h3>${status === "not_found" ? "Compte introuvable" : "Fiche indisponible"}</h3>
          <p>${why}</p>
          ${status === "not_found" ? "" : html`<button class="btn" type="button" data-act="reload">Réessayer</button>`}
        </div>`);
      toast(why, "bad");
      return;
    }
    v = readPlayer(r.data, asked);
    sheet.setTitle(v.pseudo);
    paintFrame();
    showTab(tab);
  }

  function paintFrame() {
    const profile = v.d.profile;
    const title = profile.title && isKnownTitle(profile.title) ? profile.title : "Dresseur";
    render(box, html`
      <header class="ad-hero" style="${bannerStyle(profile.banner)}">
        ${avatarHTML(profile.avatar, 60, profile.avatarBg)}
        <div class="ad-hero-id">
          <span class="ad-hero-title">${title}</span>
          <span class="ad-badges">${badgesHTML({ pseudo: v.pseudo, tester: v.tester, discord: v.discord, locked: v.locked, lockedText: "bloqué 10 min", alerts: v.alerts.length })}</span>
          <span class="ad-hero-seen">Dernière sauvegarde ${timeAgo(v.seen)}</span>
        </div>
      </header>
      ${profile.bio ? html`<p class="ad-bio">« ${profile.bio} »</p>` : ""}
      <div class="ad-ptabs">${seg(TABS.map(t => (t.id === "donner" ? { ...t, badge: v.pending.length } : t)), tab)}</div>
      ${TABS.map(t => html`<section class="ad-ppane" data-pane="${t.id}" hidden></section>`)}`);
    painted = new Set();
  }

  function showTab(id) {
    if (!v) return;
    tab = TABS.some(t => t.id === id) ? id : "apercu";
    const segEl = box.querySelector(".ad-ptabs .seg");
    if (segEl) setSeg(segEl, tab);
    for (const p of box.querySelectorAll(".ad-ppane")) p.hidden = p.dataset.pane !== tab;
    if (!painted.has(tab)) {
      painted.add(tab);
      PAINT[tab]();
    }
    box.scrollTop = 0;
  }

  // ---------- Aperçu ----------
  function paintOverview() {
    const d = v.d;
    const tiles = [
      [fmt(d.coins), "pièces"],
      [fmt(d.boosters + d.hourlyFree), "boosters"],
      [html`${fmt(v.dexCount)}<small>/${TOTAL_DEX}</small>`, "Pokédex"],
      [fmt(v.shinies), "Shinys"],
      [fmt(v.spares), "doublons"],
      [fmt(Object.keys(d.cardLevels).length), "améliorées"],
      [fmt(d.stats.boostersOpened), "ouverts"],
      [fmt(d.stats.battlesWon), "victoires"]
    ];
    const packs = Object.entries(d.packs);
    const pulled = v.openings.flatMap(o => o.items);
    const pulledShiny = pulled.filter(x => x.card.shiny).length;
    const pulledBig = pulled.filter(x => x.rank >= BIG_RANK).length;
    const best = pulled.reduce((top, x) => (!top || x.rank > top.rank ? x : top), null);
    const strongest = v.cards.slice().sort((a, b) => b.power - a.power).slice(0, 6);

    render(pane("apercu"), html`
      <div class="ad-stats">${tiles.map(([value, label]) => html`<div><b>${value}</b><span>${label}</span></div>`)}</div>

      ${packs.length ? html`
        <h3 class="ad-h">Boosters spéciaux en stock</h3>
        <div class="ad-packs">${packs.map(([id, n]) => html`
          <span class="ad-pack"><img src="${packImage(id)}" alt="" width="30" height="48" loading="lazy" decoding="async"><b>×${fmt(n)}</b><small>${packInfo(id).short}</small></span>`)}</div>` : ""}

      ${pulled.length ? html`
        <h3 class="ad-h">Chance <small>${v.openings.length > 1 ? `sur ses ${v.openings.length} dernières ouvertures` : "sur sa dernière ouverture"}</small></h3>
        <div class="ad-luck">
          <div><b>${fmt(pulled.length)}</b><span>cartes tirées</span></div>
          <div><b>${fmt(pulledShiny)}</b><span>Shinys (${(Math.round((pulledShiny / pulled.length) * 1000) / 10).toLocaleString("fr-FR")} %)</span></div>
          <div><b>${fmt(pulledBig)}</b><span>Légendaires et +</span></div>
        </div>
        ${best ? html`<p class="ad-bestpull" style="--rc:${rarityColor(best.card.rarity)}"><i></i>Meilleur tirage : <b>${cardName(best.card)}</b> (${best.card.rarity})</p>` : ""}` : ""}

      <h3 class="ad-h">Ses cartes les plus fortes</h3>
      ${strongest.length
        ? html`<div class="ad-cgrid ad-strongest">${strongest.map(cellHTML)}</div>`
        : html`<p class="hint">Aucune carte.</p>`}

      ${v.alerts.length ? html`
        <h3 class="ad-h">Alertes de sauvegarde
          ${v.alerts.length > 1 ? html`<button class="btn btn-sm" type="button" data-act="alerts-all">Tout effacer</button>` : ""}</h3>
        <p class="hint">Gros gain de cartes d'un seul coup : à vérifier, puis à effacer.</p>
        <div class="ad-rows">${v.alerts.map(a => html`
          <div class="row">
            <span class="row-main">
              <b class="row-title">${timeAgo(a.when)}</b>
              <span class="row-sub">${fmt(a.cardsBefore)} → ${fmt(a.cardsAfter)} cartes · ${fmt(a.shiniesBefore)} → ${fmt(a.shiniesAfter)} Shinys</span>
            </span>
            <button class="btn btn-sm" type="button" data-alert="${a.when}">Vu</button>
          </div>`)}</div>` : ""}`);
  }

  // ---------- Tirages ----------
  function paintOpenings() {
    const list = v.openings.filter(o =>
      ui.filter === "big" ? o.hasBig : ui.filter === "shiny" ? o.nShiny > 0 : ui.filter === "new" ? o.nNew > 0 : true);
    const visible = list.slice(0, ui.openShown);
    render(pane("tirages"), html`
      <div class="chips ad-filter" role="group" aria-label="Filtrer les tirages">${OPEN_FILTERS.map(f => html`
        <button class="chip ${f.id === ui.filter ? "active" : ""}" type="button" data-filter="${f.id}" aria-pressed="${String(f.id === ui.filter)}">${f.label}</button>`)}</div>
      ${list.length
        ? html`<p class="hint">${plural(list.length, "ouverture")}. Touche une carte pour préparer un colis.</p>`
        : html`<p class="empty">${v.openings.length
          ? "Aucune ouverture ne correspond."
          : "Aucun tirage enregistré : l'historique se remplit à chaque booster ouvert."}</p>`}
      <div class="ad-openings">${visible.map(o => html`
        <article class="ad-open" style="--rc:${o.top ? rarityColor(o.top.card.rarity) : "transparent"}">
          <header>
            ${o.image
              ? html`<img class="ad-open-pack" src="${o.image}" alt="" width="34" height="54" loading="lazy" decoding="async">`
              : html`<span class="ad-open-pack is-tool" aria-hidden="true"></span>`}
            <div class="ad-open-info">
              <b>${o.name}${o.p > 1 ? html` <i>×${o.p}</i>` : ""}</b>
              <small>${dateText(o.t)} · ${timeAgo(o.t)}</small>
              <span class="ad-open-tags">
                <em>${plural(o.items.length, "carte")}</em>
                ${o.nNew ? html`<em class="is-new">${o.nNew} nouvelle${o.nNew > 1 ? "s" : ""}</em>` : ""}
                ${o.nShiny ? html`<em class="is-shiny">${o.nShiny} Shiny</em>` : ""}
                ${o.top && o.top.rank >= TOP_RANK ? html`<em class="is-top">Top : ${o.top.card.rarity}</em>` : ""}
              </span>
            </div>
          </header>
          <div class="ad-pulls">${o.items.slice(0, TILES_PER_OPENING).map(tileHTML)}</div>
          ${o.items.length > TILES_PER_OPENING ? html`<p class="hint">+ ${o.items.length - TILES_PER_OPENING} autres cartes, moins rares.</p>` : ""}
          ${o.old ? html`<p class="hint">Ancien format : les nouveautés ne sont pas connues.</p>` : ""}
        </article>`)}</div>
      ${list.length > visible.length ? html`<button class="btn btn-block ad-more-btn" type="button" data-act="more-openings">Afficher plus (encore ${list.length - visible.length})</button>` : ""}`);
  }

  // ---------- Cartes ----------
  function paintCollection() {
    const p = pane("collection");
    // Le champ de recherche n'est posé qu'une fois : il ne perd pas le curseur quand la grille change
    if (!p.firstElementChild) {
      render(p, html`
        <label class="search">
          ${icon("search")}
          <input name="csearch" type="search" placeholder="Nom, numéro, type, rareté" autocomplete="off" enterkeyhint="search" aria-label="Chercher dans ses cartes" value="${ui.query}">
        </label>
        <div class="chips ad-csort" role="group" aria-label="Trier ses cartes">${CARD_SORTS.map(s => html`
          <button class="chip ${s.id === ui.sort ? "active" : ""}" type="button" data-csort="${s.id}" aria-pressed="${String(s.id === ui.sort)}">${s.label}</button>`)}</div>
        <p class="hint ad-cinfo" aria-live="polite"></p>
        <div class="ad-cgrid"></div>
        <button class="btn btn-block ad-more-btn" type="button" data-act="more-cards" hidden></button>`);
    }
    const words = normalize(ui.query).split(/\s+/).filter(Boolean);
    let list = words.length ? v.cards.filter(c => words.every(w => c.search.includes(w))) : v.cards.slice();
    if (ui.sort === "shiny") list = list.filter(c => c.card.shiny);
    list.sort((CARD_SORTS.find(s => s.id === ui.sort) || CARD_SORTS[0]).fn);
    const visible = list.slice(0, ui.cardShown);
    p.querySelector(".ad-cinfo").textContent = list.length
      ? `${plural(list.length, "carte")}${v.megas ? `, dont ${plural(v.megas, "Méga", "Méga")}` : ""}. Touche une carte pour la donner ou la retirer.`
      : v.cards.length ? "Aucune carte ne correspond." : "Ce joueur n'a encore aucune carte.";
    render(p.querySelector(".ad-cgrid"), visible.map(cellHTML));
    const more = p.querySelector('[data-act="more-cards"]');
    more.hidden = list.length <= visible.length;
    more.textContent = `Afficher plus (encore ${fmt(list.length - visible.length)})`;
  }

  // ---------- Donner ----------
  function parcelContent() {
    const out = {};
    if (parcel.coins) out.coins = parcel.coins;
    if (parcel.boosters) out.boosters = parcel.boosters;
    for (const group of ["packs", "cards", "levels"]) {
      const entries = Object.entries(parcel[group]).filter(([, n]) => n);
      if (entries.length) out[group] = Object.fromEntries(entries);
    }
    return out;
  }
  const takesAway = content =>
    content.coins < 0 || content.boosters < 0
    || Object.values(content.packs || {}).some(n => n < 0)
    || Object.values(content.cards || {}).some(n => n < 0);

  function paintParcel() {
    const node = box.querySelector(".ad-parcel");
    if (!node) return;
    const content = parcelContent();
    const empty = !Object.keys(content).length;
    node.classList.toggle("is-empty", empty);
    node.classList.toggle("is-minus", !empty && takesAway(content));
    render(node, empty
      ? html`<p>Colis vide : ajoute des pièces, des boosters ou des cartes.</p>`
      : html`
        <p><b>Colis pour ${v.pseudo} :</b> ${giftText(content)}${takesAway(content) ? html`<br><span class="ad-parcel-warn">Ce colis retire des choses à ${v.pseudo}.</span>` : ""}</p>
        <button class="btn btn-sm" type="button" data-act="clear">Vider</button>`);
  }

  function paintCardFound() {
    const input = field("card");
    const out = box.querySelector(".ad-card-found");
    if (!input || !out) return;
    const q = input.value.trim();
    const dex = q ? findDex(q) : null;
    out.textContent = !q ? "" : dex ? `Trouvé : n° ${no3(dex.id)} ${dex.name}` : "Aucun Pokémon ne correspond.";
  }

  function paintGive() {
    const giftRow = (g, cancel) => html`
      <div class="row">
        <span class="row-main">
          <b class="ad-gift-what">${giftText(g.content)}</b>
          <span class="row-sub">${cancel
            ? html`envoyé ${timeAgo(g.sent)} par ${g.by}`
            : html`reçu ${timeAgo(g.received)} · envoyé par ${g.by}`}${g.message ? html` · « ${g.message} »` : ""}</span>
        </span>
        ${cancel && Number.isFinite(g.id) ? html`<button class="btn btn-sm" type="button" data-cancel="${g.id}">Annuler</button>` : ""}
      </div>`;
    render(pane("donner"), html`
      <p class="hint">Mets un nombre négatif pour retirer. ${v.pseudo} reçoit le colis à sa prochaine connexion (ou dans les 5 minutes s'il est en train de jouer).</p>
      <div class="chips wrap ad-quick">${QUICK.map((q, i) => html`<button class="chip" type="button" data-quick="${i}">${q.label}</button>`)}</div>

      <div class="ad-form">
        <label class="field"><span>Pièces</span><input class="input" name="coins" type="number" step="50" placeholder="0" value="${parcel.coins || ""}"></label>
        <label class="field"><span>Boosters</span><input class="input" name="boosters" type="number" placeholder="0" value="${parcel.boosters || ""}"></label>
      </div>

      <h3 class="ad-h">Booster spécial</h3>
      <div class="ad-form">
        <label class="field ad-wide"><span>Lequel</span>
          <select class="select" name="pack">${PACK_IDS.map(id => html`<option value="${id}">${packInfo(id).name}</option>`)}</select>
        </label>
        <label class="field"><span>Nombre</span><input class="input" name="packQty" type="number" value="1"></label>
        <button class="btn" type="button" data-act="add-pack">Ajouter</button>
      </div>

      <h3 class="ad-h">Carte</h3>
      <div class="ad-form">
        <label class="field ad-wide"><span>Nom ou numéro</span><input class="input" name="card" type="text" placeholder="Ex. : Pikachu, 150" autocomplete="off" spellcheck="false"></label>
        <p class="hint ad-wide ad-card-found" aria-live="polite"></p>
        <label class="field"><span>Exemplaires</span><input class="input" name="qty" type="number" value="1"></label>
        <label class="field"><span>Niveau (option)</span><input class="input" name="level" type="number" min="1" max="${MAX_CARD_LEVEL}" placeholder="—"></label>
        <label class="ad-check"><input name="shiny" type="checkbox"> Shiny</label>
        <button class="btn" type="button" data-act="add-card">Ajouter la carte</button>
      </div>

      <label class="field ad-message"><span>Message pour le joueur (option)</span><input class="input" name="message" type="text" maxlength="200" placeholder="Ex. : Merci d'avoir signalé le bug !" value="${message}"></label>
      <div class="ad-parcel"></div>
      <button class="btn btn-gold btn-block" type="button" data-act="send">Envoyer le colis</button>

      ${v.pending.length ? html`<h3 class="ad-h">En attente</h3><div class="ad-rows">${v.pending.map(g => giftRow(g, true))}</div>` : ""}
      ${v.received.length ? html`<h3 class="ad-h">Déjà reçus</h3><div class="ad-rows">${v.received.slice(0, 10).map(g => giftRow(g, false))}</div>` : ""}`);
    paintParcel();
  }

  function addCardToParcel() {
    const dex = findDex(field("card").value);
    if (!dex) { toast("Pokémon introuvable.", "bad"); return; }
    const key = `${dex.id}_${field("shiny").checked ? "S" : "N"}`;
    const qty = clampSigned(field("qty").value, LIMITS.card);
    const level = Math.trunc(Number(field("level").value) || 0);
    if (!qty && !level) { toast("Indique un nombre d'exemplaires ou un niveau."); return; }
    if (level && (level < 1 || level > MAX_CARD_LEVEL)) { toast(`Le niveau va de 1 à ${MAX_CARD_LEVEL}.`, "bad"); return; }
    if (qty) parcel.cards[key] = clampSigned((parcel.cards[key] || 0) + qty, LIMITS.card);
    if (level) parcel.levels[key] = level;
    field("card").value = "";
    field("level").value = "";
    paintCardFound();
    paintParcel();
  }

  function addPackToParcel() {
    const id = field("pack").value;
    const qty = clampSigned(field("packQty").value, LIMITS.pack);
    if (!isValidPackId(id)) { toast("Ce booster n'existe pas.", "bad"); return; }
    if (!qty) { toast("Indique un nombre de boosters (négatif pour retirer)."); return; }
    parcel.packs[id] = clampSigned((parcel.packs[id] || 0) + qty, LIMITS.pack);
    paintParcel();
  }

  function applyQuick(q) {
    if (q.coins) {
      parcel.coins = clampSigned(parcel.coins + q.coins, LIMITS.coins);
      field("coins").value = parcel.coins || "";
    }
    if (q.boosters) {
      parcel.boosters = clampSigned(parcel.boosters + q.boosters, LIMITS.boosters);
      field("boosters").value = parcel.boosters || "";
    }
    if (q.pack) parcel.packs[q.pack] = clampSigned((parcel.packs[q.pack] || 0) + 1, LIMITS.pack);
    paintParcel();
  }

  // Toucher une carte (tirages, collection, plus fortes) prépare le formulaire « Donner »
  function prepareGift(key) {
    const card = cardFromKey(key);
    if (!card) { toast("Les cartes Méga ne passent pas par les colis."); return; }
    showTab("donner");
    field("card").value = card.dex.name;
    field("shiny").checked = card.shiny;
    field("qty").value = "1";
    paintCardFound();
    toast(`${cardName(card)} : choisis le nombre (négatif pour retirer), puis « Ajouter la carte ».`);
  }

  async function sendParcel(button) {
    const content = parcelContent();
    if (!Object.keys(content).length) { toast("Le colis est vide."); return; }
    const what = giftText(content);
    const sure = await confirmDialog(takesAway(content)
      ? { danger: true, title: `Retirer à ${v.pseudo} ?`, text: `Ce colis enlève des choses à ${v.pseudo} : ${what}. Il sera appliqué à sa prochaine connexion.`, ok: "Envoyer quand même" }
      : { title: `Envoyer à ${v.pseudo} ?`, text: what, ok: "Envoyer" });
    if (!sure || !alive) return;
    await busy(button, async () => {
      const r = await adminCall("admin_cadeau_envoyer", { p_cible: v.key, p_contenu: content, p_message: message.trim().slice(0, 200) });
      const status = statusOf(r);
      if (status !== "ok") {
        toast(failText(status, {
          invalid: "Le serveur a refusé ce colis (trop gros ou mal rempli).",
          not_found: "Ce compte n'existe plus.",
          offline: "Envoi impossible. Réessaie."
        }), "bad");
        return;
      }
      toast(`Colis envoyé à ${v.pseudo} !`, "good");
      parcel = { coins: 0, boosters: 0, packs: {}, cards: {}, levels: {} };
      message = "";
      if (alive) load("donner");
    });
  }

  function cancelGift(button) {
    busy(button, async () => {
      const r = await adminCall("admin_cadeau_annuler", { p_id: Number(button.dataset.cancel) });
      const status = statusOf(r);
      if (status === "ok") toast("Colis annulé.", "good");
      else toast(failText(status, { gone: "Trop tard : ce colis a déjà été reçu." }), "bad");
      if (alive && (status === "ok" || status === "gone")) load("donner");
    });
  }

  // ---------- Alertes ----------
  // when : la date d'une alerte, ou null pour toutes
  function clearAlerts(button, when) {
    return busy(button, async () => {
      const r = await adminCall("admin_alertes_effacer", { p_cible: v.key, p_quand: when });
      const status = statusOf(r);
      if (status !== "ok") {
        toast(failText(status, { denied: "Impossible d'effacer : reconnecte-toi avec ton compte admin." }), "bad");
        return;
      }
      toast(when ? "Alerte effacée." : "Alertes effacées.", "good");
      adminChanged("alerts", { key: v.key, all: !when });
      if (alive) load("apercu");
    });
  }

  // ---------- Compte ----------
  function paintAccount() {
    const d = v.d;
    const facts = [
      ["Compte Discord", v.discord ? "lié" : "non lié"],
      ["Dernière sauvegarde", timeAgo(v.seen)],
      ["Pièces dépensées", fmt(d.stats.coinsSpent)],
      ["Améliorations de cartes", fmt(d.stats.upgrades)],
      ["Cartes Méga", fmt(v.megas)],
      ["Étoiles filantes attrapées", fmt(d.stats.starsCaught)],
      ["Meilleure étoile", d.stats.bestStarMs ? `${fmt(d.stats.bestStarMs)} ms` : "—"],
      ["Succès obtenus", `${d.achievementsClaimed.length} / ${ACHIEVEMENTS.length}`],
      ["Maître Stellaire battu", `${fmt(d.stats.masterWins)} fois`]
    ];
    render(pane("compte"), html`
      <div class="ad-acts">
        <button class="ad-act" type="button" data-act="password"><b>Nouveau mot de passe</b><small>Pour un joueur qui l'a oublié</small></button>
        ${isAdminPseudo(v.pseudo) ? "" : html`<button class="ad-act" type="button" data-act="tester"><b>${v.tester ? "Retirer testeur" : "Nommer testeur"}</b><small>Accès au site de test</small></button>`}
        <button class="ad-act" type="button" data-act="copy-name"><b>Copier le pseudo</b><small>${v.pseudo}</small></button>
        <button class="ad-act" type="button" data-act="copy-save"><b>Copier la sauvegarde</b><small>Texte brut, pour vérifier un bug</small></button>
        <button class="ad-act" type="button" data-act="reload"><b>Actualiser la fiche</b><small>Recharge les infos</small></button>
        <button class="ad-act is-danger" type="button" data-act="reset"><b>Remettre à zéro</b><small>Cartes, boosters, pièces… comme un nouveau joueur</small></button>
      </div>
      <div class="ad-facts">${facts.map(([label, value]) => html`<div><span>${label}</span><b>${value}</b></div>`)}</div>`);
  }

  // Remise à zéro : toute la progression repart de zéro ; le compte, le mot de passe et
  // le lien Discord restent. Il faut écrire le pseudo, puis confirmer une dernière fois.
  async function resetPlayer(button) {
    const pseudo = v.pseudo;
    const key = v.key;
    if (!(await askTypedName(pseudo)) || !alive) return;
    const sure = await confirmDialog({
      danger: true,
      title: `Remettre ${pseudo} à zéro ?`,
      text: `Toutes les cartes, boosters, pièces, missions et statistiques de ${pseudo} seront effacés, comme s'il commençait le jeu. Son compte, son mot de passe et son lien Discord restent. Impossible d'annuler.`,
      ok: "Tout remettre à zéro"
    });
    if (!sure || !alive) return;
    await busy(button, async () => {
      const r = await adminCall("admin_remise_a_zero", { p_cible: key });
      const status = statusOf(r);
      if (status !== "ok") {
        toast(failText(status, { not_found: "Compte introuvable.", offline: "La remise à zéro n'est pas partie. Réessaie." }), "bad");
        return;
      }
      toast(`${pseudo} repart de zéro.`, "good");
      adminChanged("players");
      if (alive) load("apercu");
    });
  }

  const PAINT = { apercu: paintOverview, tirages: paintOpenings, collection: paintCollection, donner: paintGive, compte: paintAccount };

  // ---------- Écouteurs : posés une fois sur la fenêtre, ils survivent aux rechargements ----------
  bindSeg(box, ".ad-ptabs", showTab);

  on(box, "click", "[data-act]", async (e, button) => {
    const act = button.dataset.act;
    if (act === "reload") { load(tab); return; }
    if (!v) return;
    if (act === "more-openings") { ui.openShown += OPENINGS_PAGE; paintOpenings(); }
    else if (act === "more-cards") { ui.cardShown += COLLECTION_PAGE; paintCollection(); }
    else if (act === "add-pack") addPackToParcel();
    else if (act === "add-card") addCardToParcel();
    else if (act === "clear") {
      parcel = { coins: 0, boosters: 0, packs: {}, cards: {}, levels: {} };
      field("coins").value = "";
      field("boosters").value = "";
      paintParcel();
    }
    else if (act === "send") sendParcel(button);
    else if (act === "alerts-all") {
      const sure = await confirmDialog({
        danger: true,
        title: "Effacer toutes les alertes ?",
        text: `Les ${v.alerts.length} alertes de ${v.pseudo} seront effacées pour de bon.`,
        ok: "Tout effacer"
      });
      if (sure && alive) clearAlerts(button, null);
    }
    else if (act === "password") openPasswordReset(v.pseudo);
    else if (act === "tester") { if (await setTester(v.pseudo, !v.tester, button) && alive) load("compte"); }
    else if (act === "copy-name") copyText(v.pseudo, "Pseudo copié.");
    else if (act === "copy-save") copyText(JSON.stringify(v.rawSave && typeof v.rawSave === "object" ? v.rawSave : {}), "Sauvegarde copiée.");
    else if (act === "reset") resetPlayer(button);
  });
  on(box, "click", "[data-give]", (e, button) => { if (v) prepareGift(button.dataset.give); });
  on(box, "click", "[data-quick]", (e, button) => { if (v && QUICK[button.dataset.quick]) applyQuick(QUICK[button.dataset.quick]); });
  on(box, "click", "[data-cancel]", (e, button) => { if (v) cancelGift(button); });
  on(box, "click", "[data-alert]", (e, button) => { if (v) clearAlerts(button, button.dataset.alert); });
  on(box, "click", "[data-filter]", (e, chip) => {
    if (!v) return;
    ui.filter = chip.dataset.filter;
    ui.openShown = OPENINGS_PAGE;
    paintOpenings();
  });
  on(box, "click", "[data-csort]", (e, chip) => {
    if (!v) return;
    ui.sort = chip.dataset.csort;
    ui.cardShown = COLLECTION_PAGE;
    for (const c of box.querySelectorAll("[data-csort]")) {
      c.classList.toggle("active", c === chip);
      c.setAttribute("aria-pressed", c === chip);
    }
    paintCollection();
  });
  on(box, "input", "input", (e, input) => {
    if (!v) return;
    const name = input.name;
    if (name === "coins") { parcel.coins = clampSigned(input.value, LIMITS.coins); paintParcel(); }
    else if (name === "boosters") { parcel.boosters = clampSigned(input.value, LIMITS.boosters); paintParcel(); }
    else if (name === "message") message = input.value;
    else if (name === "card") {
      clearTimeout(cardTimer);
      cardTimer = setTimeout(paintCardFound, 150);
    } else if (name === "csearch") {
      // Recherche : on attend que l'admin ait fini de taper
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (!alive || !v) return;
        ui.query = input.value;
        ui.cardShown = COLLECTION_PAGE;
        paintCollection();
      }, 160);
    }
  });
  on(box, "keydown", '[name="card"]', e => {
    if (e.key === "Enter" && v) { e.preventDefault(); addCardToParcel(); }
  });

  load(startTab);
}
