// ============================================================
// Stellaire TCG — Page « Classement »
// Trois classements : Collection (cartes différentes), Pokédex (tout ou
// une région) et Étoile filante (meilleur réflexe de la semaine).
// Les 3 premiers montent sur le podium, les autres suivent en liste.
// Le joueur est toujours replacé avec ses chiffres du moment, même s'ils
// ne sont pas encore partis en ligne.
// ============================================================
import { html, render, on, icon, fmt, $ } from "../core/dom.js";
import { DEMO_MODE, REGIONS, TOTAL_DEX, clampInt, isValidCardKey, getWeekKey, getWeekEndText } from "../core/config.js";
import { state } from "../core/store.js";
import { toast, openSheet, seg, setSeg, bindSeg, busy, flyText } from "../core/ui.js";
import { go } from "../core/router.js";
import { sfx } from "../core/sound.js";
import { rewardText, collectionStats } from "../game/economy.js";
import { avatarHTML, myAvatarHTML, displayTitle, isKnownTitle } from "../ui/avatar.js";
import { call, selectRows } from "../net/api.js";
import { credentials } from "../net/accounts.js";
import { starBoard, fetchStarBoard, starRewardAvailable, claimStarReward, STAR_WEEKLY_REWARD } from "../net/star.js";
import { social, requestFriend, friendRequestMessage } from "../net/social.js";

const MODES = [
  { id: "collection", label: "Collection" },
  { id: "dex", label: "Pokédex" },
  { id: "star", label: "Étoile filante" }
];
const COLLECTION_FRESH_MS = 45000;   // on ne relit pas le classement plus souvent
const DEX_FRESH_MS = 120000;         // chaque région est gardée 2 minutes
const TOP = 50;                      // le serveur renvoie les 50 premiers
const DEFAULT_TITLE = "Dresseur";
const ALL_DEX = { gen: 0, name: "Tout", start: 1, end: TOTAL_DEX };

let root;
let mode = "collection";
let gen = 0;                 // 0 = tout le Pokédex, sinon numéro de région
let shown = [];              // joueurs affichés (pour retrouver celui qu'on touche)
let lastList = "";
let lastPodium = "";
let lastPodiumSig = "";
let lastReward = "";

// rows : null tant que rien n'a été lu ; failed : le dernier essai a échoué
const newBoard = () => ({ rows: null, at: 0, loading: false, failed: false });
const boards = { collection: newBoard(), dex: {} };

const rangeOf = g => REGIONS.find(r => r.gen === g) || ALL_DEX;
const text = v => String(v == null ? "" : v).trim().slice(0, 40);
const avatarKey = v => (typeof v === "string" && isValidCardKey(v) ? v : null);
// Titre d'un autre joueur : seulement s'il existe dans le jeu, sinon « Dresseur »
const knownTitle = v => (typeof v === "string" && isKnownTitle(v) ? v : DEFAULT_TITLE);

// ---------- Lecture des classements ----------
function currentBoard() {
  if (mode === "collection") return boards.collection;
  if (mode === "dex") return boards.dex[gen] || (boards.dex[gen] = newBoard());
  // Étoile filante : les données sont tenues par app/net/star.js
  const failed = starBoard.available === false;
  const empty = starBoard.available === null || (failed && !starBoard.rows.length);
  return { rows: empty ? null : starBoard.rows, loading: starBoard.available === null, failed };
}

async function loadBoard(board, freshMs, fetchRows, force) {
  if (board.loading || (!force && board.at && Date.now() - board.at < freshMs)) return;
  board.loading = true;
  if (!board.rows) paint();
  const r = await fetchRows();
  board.loading = false;
  if (r.ok && Array.isArray(r.data)) {
    board.rows = r.data;
    board.at = Date.now();
    board.failed = false;
  } else {
    board.failed = true;
    board.at = 0;   // nouvel essai à la prochaine visite de la page
  }
  paint();
}

function load(force = false) {
  if (mode === "collection") {
    return loadBoard(boards.collection, COLLECTION_FRESH_MS,
      () => selectRows("classement", "select=pseudo,cartes,shinys,avatar,titre&order=cartes.desc,shinys.desc&limit=50"), force);
  }
  if (mode === "dex") {
    const range = rangeOf(gen);
    return loadBoard(currentBoard(), DEX_FRESH_MS,
      () => call("classement_pokedex", { p_debut: range.start, p_fin: range.end }), force);
  }
  return fetchStarBoard(force);   // prévient le sujet « social » à l'arrivée → update()
}

// ---------- Les joueurs à afficher ----------
function myDexCount(range) {
  let n = 0;
  for (let id = range.start; id <= range.end; id++) {
    if (state.collection[`${id}_N`] > 0 || state.collection[`${id}_S`] > 0) n += 1;
  }
  return n;
}

// Chaque joueur : { name, avatar, title, value, shinies, you, rank } ; rank = null → au-delà du top 50
function buildEntries(rows) {
  // Le profil de test n'est pas classé : on ne le mélange pas aux vrais comptes
  const ranked = !state.testProfile;
  const myKey = ranked && state.activeAccount ? state.activeAccount.toLowerCase() : null;

  if (mode === "star") {
    // Déjà triés par le serveur, meilleur temps d'abord
    return rows.map(row => ({
      name: text(row.pseudo),
      avatar: avatarKey(row.avatar),
      title: null,
      value: clampInt(row.meilleur_ms, 0, 99999, 0),
      you: !!myKey && row.pseudo_key === myKey
    })).filter(e => e.name).map((e, i) => ({ ...e, rank: i + 1 }));
  }

  const range = rangeOf(gen);
  const total = range.end - range.start + 1;
  const dex = mode === "dex";
  const entries = rows.map(row => ({
    name: text(row.pseudo),
    avatar: avatarKey(row.avatar),
    title: knownTitle(row.titre),
    value: dex ? clampInt(row.n, 0, total, 0) : clampInt(row.cartes, 0, 2 * TOTAL_DEX, 0),
    shinies: dex ? 0 : clampInt(row.shinys, 0, TOTAL_DEX, 0),
    you: false
  })).filter(e => e.name);

  let local = null;
  if (ranked) {
    const stats = collectionStats();
    const mine = { value: dex ? myDexCount(range) : stats.normals + stats.shinies, shinies: dex ? 0 : stats.shinies };
    const found = myKey ? entries.find(e => e.name.toLowerCase() === myKey) : null;
    if (found) {
      Object.assign(found, {
        value: Math.max(found.value, mine.value),
        shinies: Math.max(found.shinies, mine.shinies),
        title: displayTitle(),
        you: true
      });
    } else {
      local = {
        name: state.activeAccount || "Toi (invité)", avatar: null,
        title: state.activeAccount ? displayTitle() : "Invité",
        value: mine.value, shinies: mine.shinies, you: true
      };
      entries.push(local);
    }
  }
  entries.sort((a, b) => (b.value - a.value) || (b.shinies - a.shinies));
  entries.forEach((e, i) => { e.rank = i + 1; });
  // Pas dans les 50 premiers du serveur et derrière eux tous : la vraie place est inconnue
  if (local && rows.length >= TOP && entries[entries.length - 1] === local) local.rank = null;
  return entries;
}

function scoreOf(e) {
  if (mode === "star") return { main: fmt(e.value), unit: "ms", line: `${fmt(e.value)} ms` };
  if (mode === "dex") {
    const range = rangeOf(gen);
    const total = range.end - range.start + 1;
    return { main: fmt(e.value), unit: `/ ${fmt(total)}`, line: `${fmt(e.value)} / ${fmt(total)}`, percent: Math.round((e.value / total) * 100) };
  }
  return { main: fmt(e.value), unit: e.value > 1 ? "cartes" : "carte", line: `${fmt(e.value)} carte${e.value > 1 ? "s" : ""}` };
}

// ---------- Morceaux d'écran ----------
const faceHTML = (e, size) => (e.you ? myAvatarHTML(size) : avatarHTML(e.avatar, size));

function podHTML(e, index) {
  const place = index + 1;
  const inner = html`
    ${place === 1 ? html`<span class="lb-crown" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg></span>` : ""}
    <span class="lb-pod-av">${faceHTML(e, place === 1 ? 74 : 58)}</span>
    <strong class="lb-pod-name">${e.name}</strong>
    <span class="lb-pod-val">${scoreOf(e).line}</span>
    <span class="lb-pod-step"><b>${place}</b></span>`;
  return e.you
    ? html`<div class="lb-pod p${place} is-you">${inner}</div>`
    : html`<button class="lb-pod p${place}" type="button" data-player="${index}" aria-label="${e.name}, place ${place}">${inner}</button>`;
}
// Ordre à l'écran : 2e, 1er, 3e
const podiumHTML = entries => [1, 0, 2].map(i => podHTML(entries[i], i));

function rowHTML(e, index) {
  const score = scoreOf(e);
  const sub = mode === "collection" ? `${e.title} · ${fmt(e.shinies)} ✦` : e.title;
  const inner = html`
    <span class="lb-rank">${e.rank || `${TOP}+`}</span>
    ${faceHTML(e, 40)}
    <span class="lb-who">
      <span class="lb-name"><span>${e.name}</span>${e.you && state.activeAccount ? html`<em>toi</em>` : ""}</span>
      ${sub ? html`<span class="lb-sub">${sub}</span>` : ""}
      ${score.percent != null ? html`<span class="bar" style="--p:${score.percent}"><i></i></span>` : ""}
    </span>
    <span class="lb-score"><b>${score.main}</b><small>${score.unit}</small></span>`;
  return e.you
    ? html`<div class="lb-row is-you">${inner}</div>`
    : html`<button class="lb-row" type="button" data-player="${index}">${inner}</button>`;
}

// Lignes grises fixes pendant le chargement (pas d'animation)
const skeletonHTML = () => html`<div class="lb-rows" aria-busy="true">${[0, 1, 2, 3, 4, 5].map(() => html`
  <div class="lb-row lb-skel"><i class="lb-skel-av"></i><span><b></b><b></b></span><i class="lb-skel-sc"></i></div>`)}</div>`;

const errorHTML = () => html`<div class="empty">
  <h3>Classement indisponible pour le moment</h3>
  <p>Le serveur est injoignable. ${mode === "star" ? "Ton record est quand même enregistré." : "Tes cartes ne risquent rien."}</p>
  <button class="btn" type="button" data-act="retry">Réessayer</button>
</div>`;

const emptyHTML = () => (mode === "star"
  ? html`<div class="empty">
      <h3>Personne n'a encore attrapé d'étoile cette semaine</h3>
      <p>À toi de jouer : attrape une étoile filante dans les Mini-jeux pour prendre la première place.</p>
      <button class="btn btn-gold" type="button" data-goto="minigames">Jouer aux mini-jeux</button>
    </div>`
  : html`<div class="empty"><h3>Personne dans ce classement pour l'instant</h3><p>Reviens un peu plus tard.</p></div>`);

function noteText(board) {
  const parts = [];
  if (mode === "collection") parts.push("Cartes différentes, puis Shinys.");
  if (mode === "dex") {
    const range = rangeOf(gen);
    const total = range.end - range.start + 1;
    parts.push(gen ? `${range.name} : Pokémon différents sur ${total}.` : `Pokémon différents (normal ou Shiny) sur ${fmt(total)}.`);
  }
  if (!state.activeAccount && !state.testProfile) {
    parts.push(mode === "star" ? "Connecte-toi à un compte pour apparaître dans ce classement." : "Tu joues en invité : connecte-toi pour que les autres te voient ici.");
  }
  if (board.failed && board.rows) parts.push("Serveur injoignable : ce classement n'est peut-être plus à jour.");
  return parts.join(" ");
}

// ---------- Dessin ----------
// Bandeau du champion : la récompense à prendre (visible partout), sinon le nom du champion (onglet Étoile)
function paintReward() {
  const box = $(".lb-reward", root);
  const winner = starBoard.prevWinner;
  const ms = winner ? clampInt(winner.meilleur_ms, 0, 99999, 0) : 0;
  let content = "";
  if (starRewardAvailable()) {
    content = html`<div class="panel lb-win">
      ${icon("trophy")}
      <div><strong>Tu étais 1er la semaine dernière (${ms} ms) !</strong><span>Récompense : ${rewardText(STAR_WEEKLY_REWARD)}</span></div>
      <button class="btn btn-gold btn-sm" type="button" data-act="claim">Récupérer</button>
    </div>`;
  } else if (mode === "star" && winner) {
    content = html`<p class="hint lb-champion">${icon("trophy")}<span>Champion de la semaine dernière : <b>${text(winner.pseudo)}</b> (${ms} ms)</span></p>`;
  }
  const next = String(content);
  box.hidden = !next;
  if (next === lastReward) return;
  lastReward = next;
  render(box, content);
}

function paintStarInfo() {
  const ms = state.starWeek && state.starWeek.week === getWeekKey() ? clampInt(state.starWeek.ms, 0, 99999, 0) : 0;
  $(".lb-week-end", root).textContent = getWeekEndText();
  $(".lb-best", root).textContent = ms > 0 ? `Ton record cette semaine : ${ms} ms` : "Pas encore de temps cette semaine";
}

function paint() {
  if (!root) return;
  const board = currentBoard();
  $(".lb-regions", root).hidden = mode !== "dex";
  $(".lb-star", root).hidden = mode !== "star";
  if (mode === "star") paintStarInfo();
  paintReward();
  const note = $(".lb-note", root);
  note.textContent = noteText(board);
  note.hidden = !note.textContent;
  $(".lb-demo", root).hidden = !(DEMO_MODE || state.testProfile);

  let podium = "";
  let listing;
  let you = null;
  if (!board.rows) {
    shown = [];
    listing = board.failed && !board.loading ? errorHTML() : skeletonHTML();
  } else {
    shown = buildEntries(board.rows);
    you = shown.find(e => e.you) || null;
    if (!shown.length) listing = emptyHTML();
    else {
      const first = shown.length >= 3 ? 3 : 0;
      if (first) podium = podiumHTML(shown);
      listing = html`<div class="lb-rows">${shown.slice(first).map((e, i) => rowHTML(e, i + first))}</div>`;
    }
  }

  const place = $(".lb-place", root);
  place.hidden = !you;
  if (you) place.textContent = you.rank ? `Ta place : ${you.rank}` : `Ta place : au-delà du top ${TOP}`;

  // Le podium ne rejoue son entrée que si ses occupants ont changé
  const pod = $(".lb-podium", root);
  const podText = String(html`${podium}`);
  const sig = podium ? `${mode}|${gen}|${shown.slice(0, 3).map(e => e.name).join("|")}` : "";
  pod.hidden = !podium;
  if (podText !== lastPodium) {
    pod.classList.toggle("is-fresh", sig !== lastPodiumSig);
    lastPodium = podText;
    lastPodiumSig = sig;
    render(pod, podium);
  }
  const listText = String(listing);
  if (listText !== lastList) {
    lastList = listText;
    render($(".lb-list", root), listing);
  }
}

function paintRegions() {
  for (const chip of root.querySelectorAll(".lb-regions .chip")) {
    const active = Number(chip.dataset.gen) === gen;
    chip.classList.toggle("active", active);
    chip.setAttribute("aria-pressed", String(active));
  }
}

// ---------- Fiche rapide d'un joueur (pour l'ajouter en ami) ----------
function openPlayer(player) {
  if (!player || player.you) return;
  const lower = player.name.toLowerCase();
  // Sur le site de test, la ligne de son vrai compte n'ouvre rien
  if (state.activeAccount && state.activeAccount.toLowerCase() === lower) return;
  const logged = !!credentials();
  const d = social.data;
  const isFriend = !!d && d.friends.some(f => f.pseudo.toLowerCase() === lower);
  const asked = !!d && d.sent.some(f => f.pseudo.toLowerCase() === lower);
  const score = scoreOf(player);
  const sheet = openSheet({
    title: "Dresseur",
    className: "lb-sheet",
    body: html`
      <div class="lb-hero">
        ${avatarHTML(player.avatar, 68)}
        <div><strong>${player.name}</strong><span>${player.title || DEFAULT_TITLE}</span></div>
      </div>
      <div class="lb-stats">
        <div><strong>${player.rank}${player.rank === 1 ? "er" : "e"}</strong><span>place</span></div>
        <div><strong>${score.main}</strong><span>${score.unit}</span></div>
      </div>
      ${isFriend ? html`<p class="hint lb-sheet-note">Vous êtes déjà amis.</p><button class="btn btn-gold btn-block" type="button" data-do="friends">Voir mes amis</button>`
        : asked ? html`<p class="hint lb-sheet-note">Demande d'ami déjà envoyée. Il ne reste plus qu'à attendre sa réponse.</p>`
        : logged ? html`<button class="btn btn-gold btn-block" type="button" data-do="add">${icon("plus")}Ajouter en ami</button>`
        : html`<p class="hint lb-sheet-note">Connecte-toi pour ajouter des amis.</p><button class="btn btn-gold btn-block" type="button" data-do="login">Créer un compte / Me connecter</button>`}`
  });
  on(sheet.body, "click", "[data-do]", (e, button) => {
    const what = button.dataset.do;
    if (what === "friends") { sheet.close(); go("friends"); return; }
    if (what === "login") {
      sheet.close();
      const account = document.getElementById("accountBtn");
      if (account) account.click();
      return;
    }
    busy(button, async () => {
      const status = await requestFriend(player.name);
      if (status === "occupe") return;
      const message = friendRequestMessage(status, player.name);
      toast(message.text, message.kind);
      if (status === "ok" || status === "accepte") sfx.good();
      if (status === "ok" || status === "accepte" || status === "deja") sheet.close();
    });
  });
}

// ---------- Page ----------
export const view = {
  topics: ["social", "account", "collection"],
  mount(node) {
    root = node;
    render(root, html`
      <div class="lb-page">
        <header class="page-head">
          <h1 class="page-title">Classement</h1>
          <span class="tag gold lb-place" hidden></span>
        </header>
        <div class="lb-reward" hidden></div>
        <div class="lb-modes">${seg(MODES, mode, 'aria-label="Type de classement"')}</div>
        <div class="chips lb-regions" hidden>
          ${[ALL_DEX, ...REGIONS].map(r => html`<button class="chip${r.gen === gen ? " active" : ""}" type="button" data-gen="${r.gen}" aria-pressed="${String(r.gen === gen)}">${r.name}</button>`)}
        </div>
        <div class="panel lb-star" hidden>
          <img src="img/icones/etoile-filante.png" alt="" width="48" height="48" loading="lazy" decoding="async">
          <div>
            <p>Les réflexes les plus rapides de la semaine. Le 1er gagne <b>${rewardText(STAR_WEEKLY_REWARD)}</b>.</p>
            <div class="lb-star-tags">
              <span class="tag gold">Fin dans <span class="lb-week-end"></span></span>
              <span class="tag lb-best"></span>
            </div>
          </div>
        </div>
        <p class="hint lb-note" hidden></p>
        <p class="hint lb-demo" hidden>Site de test : ton profil de test n'est pas classé. Tu vois ici le classement du vrai site.</p>
        <div class="lb-podium" hidden></div>
        <div class="lb-list"></div>
      </div>`);

    bindSeg(root, ".lb-modes", id => { mode = id; paint(); load(); });
    on(root, "click", ".lb-regions .chip", (e, chip) => {
      gen = Number(chip.dataset.gen) || 0;
      paintRegions();
      paint();
      load();
    });
    on(root, "click", "[data-player]", (e, node) => openPlayer(shown[Number(node.dataset.player)]));
    on(root, "click", "[data-act]", (e, button) => {
      if (button.dataset.act === "retry") {
        if (mode === "star") busy(button, () => fetchStarBoard(true));
        else load(true);
      } else if (button.dataset.act === "claim") {
        if (!claimStarReward()) return;
        sfx.coin();
        flyText(button, `+${STAR_WEEKLY_REWARD.rewardCoins}`);
        toast("Récompense du champion de la semaine reçue !", "good");
      }
    });
  },
  show() {
    load();   // ne relit le serveur que si le classement affiché n'est plus frais
  },
  update() {
    paint();
  },
  tick() {
    if (mode !== "star") return;
    const node = $(".lb-week-end", root);
    const value = getWeekEndText();
    if (node.textContent !== value) node.textContent = value;
  }
};

// Ouvre le classement sur un onglet précis depuis une autre page (ex. : récompense du champion)
export function setLeaderboardMode(next) {
  mode = MODES.some(m => m.id === next) ? next : "collection";
  if (!root) return;
  setSeg($(".lb-modes .seg", root), mode);
  paint();
  load();
}
