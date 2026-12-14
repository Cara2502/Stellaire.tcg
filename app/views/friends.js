// ============================================================
// Stellaire TCG — Page « Amis »
// Trois onglets : mes amis, les demandes d'ami, les échanges de doublons.
// Les données et les règles sont dans app/net/social.js ; ici, seulement l'affichage.
// ============================================================
import { html, render, on, icon, fmt, plural, $ } from "../core/dom.js";
import { state } from "../core/store.js";
import { toast, openSheet, confirmDialog, seg, bindSeg, busy, haptic } from "../core/ui.js";
import { sfx } from "../core/sound.js";
import { cardFromKey } from "../data/dex.js";
import { cardHTML, cardName, attachTilt } from "../ui/card.js";
import { avatarHTML, isKnownTitle } from "../ui/avatar.js";
import { openCardPicker } from "../ui/picker.js";
import { credentials } from "../net/accounts.js";
import {
  social, refreshSocial, incomingTrades, outgoingTrades, MAX_PENDING_TRADES,
  requestFriend, friendRequestMessage, answerFriend, removeFriend, fetchFriendCards,
  proposeTrade, answerTrade, cancelTrade
} from "../net/social.js";

let root;
let tab = "friends";        // friends | requests | trades
let tabChosen = false;      // le joueur a choisi un onglet lui-même : on ne le déplace plus
let lastTabs = "";
let lastBody = "";

const DEFAULT_TITLE = "Dresseur";
const titleOf = friend => (friend.title && isKnownTitle(friend.title) ? friend.title : DEFAULT_TITLE);
const labelOf = key => { const card = cardFromKey(key); return card ? cardName(card) : "une carte"; };

// Phrases pour les réponses du serveur communes à toutes les actions
const COMMON_TEXT = {
  reseau: "Serveur injoignable pour l'instant. Réessaie dans un moment.",
  compte: "Connecte-toi pour jouer avec tes amis.",
  denied: "Ta connexion n'est plus valide : reconnecte-toi avec ton mot de passe.",
  pas_pret: "Ta sauvegarde en ligne n'est pas encore chargée. Réessaie dans un instant.",
  pas_ami: "Vous n'êtes plus amis.",
  doublon: "Il te faut un doublon de cette carte."
};
const say = (status, fallback) => toast(COMMON_TEXT[status] || fallback, "bad");

// ---------- « Vu il y a… » ----------
function seenHTML(iso) {
  const ms = iso ? Date.now() - Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "";
  const min = Math.floor(ms / 60000);
  if (min < 15) return html`<span class="fr-seen is-on"><i></i>Joue en ce moment</span>`;
  const hours = Math.floor(min / 60);
  const days = Math.floor(hours / 24);
  const when = min < 60 ? `il y a ${min} min` : hours < 24 ? `il y a ${hours} h` : days === 1 ? "hier" : `il y a ${days} jours`;
  return html`<span class="fr-seen">Vu ${when}</span>`;
}

// ---------- Morceaux d'écran ----------
function miniHTML(key) {
  const card = cardFromKey(key);
  return html`<div class="fr-mini">${card ? cardHTML(card, { mini: true }) : html`<div class="fr-nocard">?</div>`}</div>`;
}
// « Tu donnes → tu reçois »
function swapHTML(give, get, big = false) {
  return html`<div class="fr-swap${big ? " is-big" : ""}">
    <figure><figcaption>Tu donnes</figcaption>${miniHTML(give)}</figure>
    <span class="fr-arrow" aria-hidden="true">${icon("next")}</span>
    <figure><figcaption>Tu reçois</figcaption>${miniHTML(get)}</figure>
  </div>`;
}

function friendsHTML(d) {
  if (!d.friends.length) {
    return html`<div class="empty">
      <h3>Pas encore d'amis</h3>
      <p>Écris le pseudo d'un ami juste au-dessus, ou touche un joueur dans le classement pour l'ajouter.</p>
      <button class="btn" type="button" data-goto="leaderboard">Voir le classement</button>
    </div>`;
  }
  return html`
    <div class="fr-list">${d.friends.map(f => html`
      <button class="row fr-friend" type="button" data-friend="${f.pseudo}">
        ${avatarHTML(f.avatar, 46)}
        <span class="row-main">
          <span class="row-title">${f.pseudo}</span>
          <span class="row-sub">${titleOf(f)} · ${plural(f.cards, "carte")} · ${fmt(f.shinies)} ✦</span>
          ${seenHTML(f.seen)}
        </span>
        ${icon("next", "fr-chev")}
      </button>`)}</div>
    <p class="hint fr-tip">Touche un ami pour voir son classeur ou lui proposer un échange.</p>`;
}

function requestsHTML(d) {
  if (!d.requests.length && !d.sent.length) {
    return html`<div class="empty"><h3>Aucune demande en attente</h3><p>Les demandes d'ami que tu reçois et celles que tu envoies apparaissent ici.</p></div>`;
  }
  return html`
    ${d.requests.length ? html`
      <div class="sec-head"><h2 class="sec-title">Demandes reçues</h2><span class="sec-note">${d.requests.length}</span></div>
      <div class="fr-list">${d.requests.map(r => html`
        <div class="row">
          ${avatarHTML(r.avatar, 42)}
          <span class="row-main"><span class="row-title">${r.pseudo}</span><span class="row-sub">veut devenir ton ami</span></span>
          <button class="btn btn-gold btn-sm" type="button" data-act="friend-yes" data-pseudo="${r.pseudo}">Accepter</button>
          <button class="btn btn-sm fr-x" type="button" data-act="friend-no" data-pseudo="${r.pseudo}" aria-label="Refuser la demande de ${r.pseudo}">${icon("close")}</button>
        </div>`)}</div>` : ""}
    ${d.sent.length ? html`
      <div class="sec-head"><h2 class="sec-title">Demandes envoyées</h2><span class="sec-note">${d.sent.length}</span></div>
      <div class="fr-list">${d.sent.map(r => html`
        <div class="row">
          <span class="row-main"><span class="row-title">${r.pseudo}</span><span class="row-sub">en attente de sa réponse</span></span>
          <button class="btn btn-sm" type="button" data-act="unsend" data-pseudo="${r.pseudo}">Annuler</button>
        </div>`)}</div>` : ""}`;
}

function tradeHTML(t) {
  const incoming = !t.mine;
  const known = !!cardFromKey(t.give) && !!cardFromKey(t.get);
  const canAccept = incoming && known && state.collection[t.give] >= 2;
  return html`<article class="panel fr-trade">
    <header class="fr-trade-head">
      <p>${incoming ? html`<b>${t.other}</b> te propose un échange` : html`Proposé à <b>${t.other}</b>`}</p>
      <span class="tag${incoming ? " gold" : ""}">${incoming ? "À toi de répondre" : "En attente"}</span>
    </header>
    ${t.message ? html`<p class="fr-trade-msg">« ${t.message} »</p>` : ""}
    ${swapHTML(t.give, t.get)}
    ${incoming && !canAccept ? html`<p class="fr-warn">${known ? "Il te faut un doublon de cette carte pour accepter." : "Cette carte n'existe pas dans le jeu : tu peux seulement refuser."}</p>` : ""}
    <div class="fr-trade-actions">
      ${incoming ? html`
        <button class="btn btn-sm" type="button" data-act="trade-no" data-id="${t.id}">Refuser</button>
        <button class="btn btn-gold btn-sm" type="button" data-act="trade-yes" data-id="${t.id}" ${canAccept ? "" : "disabled"}>Accepter</button>`
      : html`<button class="btn btn-sm" type="button" data-act="trade-cancel" data-id="${t.id}">Annuler ma proposition</button>`}
    </div>
  </article>`;
}

const STATUS_TAG = { accepte: ["Fait", "green"], refuse: ["Refusé", "red"], annule: ["Annulé", ""], expire: ["Expiré", ""] };
function historyHTML(t) {
  const [label, tone] = STATUS_TAG[t.status] || ["Terminé", ""];
  const line = t.status === "accepte"
    ? `Tu as donné ${labelOf(t.give)} et reçu ${labelOf(t.get)}`
    : `${labelOf(t.give)} contre ${labelOf(t.get)}`;
  return html`<div class="row fr-hist">
    <span class="row-main"><span class="row-title">${t.other}</span><span class="row-sub">${line}</span></span>
    <span class="tag ${tone}">${label}</span>
  </div>`;
}

function tradesHTML(d) {
  const incoming = incomingTrades();
  const outgoing = outgoingTrades();
  const finished = d.trades.filter(t => t.status !== "attente").slice(0, 8);
  if (!incoming.length && !outgoing.length && !finished.length) {
    return html`<div class="empty">
      <h3>Aucun échange pour l'instant</h3>
      <p>Ouvre la fiche d'un ami pour lui proposer un de tes doublons contre un des siens.</p>
    </div>`;
  }
  return html`
    ${incoming.length ? html`
      <div class="sec-head"><h2 class="sec-title">À toi de répondre</h2><span class="sec-note">${incoming.length}</span></div>
      <div class="fr-trades">${incoming.map(tradeHTML)}</div>` : ""}
    ${outgoing.length ? html`
      <div class="sec-head"><h2 class="sec-title">Tes propositions</h2><span class="sec-note">${outgoing.length} / ${MAX_PENDING_TRADES}</span></div>
      <div class="fr-trades">${outgoing.map(tradeHTML)}</div>` : ""}
    ${finished.length ? html`
      <div class="sec-head"><h2 class="sec-title">Derniers échanges</h2></div>
      <div class="fr-list">${finished.map(historyHTML)}</div>` : ""}
    <p class="hint fr-tip">On n'échange que des doublons : tu gardes toujours au moins un exemplaire de chaque carte.</p>`;
}

function waitingHTML() {
  if (social.error === "denied") {
    return html`<div class="empty">
      <h3>Reconnecte-toi</h3>
      <p>Ta connexion n'est plus valide sur cet appareil. Reconnecte-toi avec ton mot de passe pour retrouver tes amis.</p>
      <button class="btn btn-gold" type="button" data-act="login">Me reconnecter</button>
    </div>`;
  }
  if (social.error === "network") {
    return html`<div class="empty">
      <h3>Serveur injoignable</h3>
      <p>Impossible de charger tes amis pour l'instant. Vérifie ta connexion.</p>
      <button class="btn" type="button" data-act="retry">Réessayer</button>
    </div>`;
  }
  // Lignes grises fixes pendant le chargement (pas d'animation)
  return html`<div class="fr-list" aria-busy="true">${[0, 1, 2].map(() => html`<div class="row fr-skel"><i></i><span><b></b><b></b></span></div>`)}</div>`;
}

// ---------- Dessin ----------
function paintTabs(d) {
  const tabs = [
    { id: "friends", label: "Amis" },
    { id: "requests", label: "Demandes", badge: d ? d.requests.length : 0 },
    { id: "trades", label: "Échanges", badge: incomingTrades().length }
  ];
  const sig = tab + "|" + tabs.map(t => t.badge || 0).join("|");
  if (sig === lastTabs) return;
  lastTabs = sig;
  render($(".fr-tabs", root), seg(tabs, tab, 'aria-label="Amis, demandes et échanges"'));
}

function paintBody() {
  const d = social.data;
  const content = !d ? waitingHTML()
    : html`
      ${social.error === "network" ? html`<p class="hint fr-stale">Serveur injoignable : cette liste n'est peut-être plus à jour.</p>` : ""}
      ${tab === "requests" ? requestsHTML(d) : tab === "trades" ? tradesHTML(d) : friendsHTML(d)}`;
  // Rien n'a changé : on ne touche pas à l'écran (les images ne clignotent pas)
  const next = String(content);
  if (next === lastBody) return;
  lastBody = next;
  render($(".fr-body", root), content);
}

function paint() {
  const logged = !!credentials();
  $(".fr-guest", root).hidden = logged;
  $(".fr-main", root).hidden = !logged;
  const count = $(".fr-count", root);
  const d = logged ? social.data : null;
  count.hidden = !d;
  if (!logged) return;
  if (d) {
    count.textContent = plural(d.friends.length, "ami");
    // Première arrivée : on ouvre l'onglet où quelque chose attend le joueur
    if (!tabChosen) {
      tabChosen = true;
      if (d.requests.length) tab = "requests";
      else if (incomingTrades().length) tab = "trades";
    }
  }
  paintTabs(d);
  paintBody();
}

function setTab(id) {
  tab = id;
  tabChosen = true;
  paintTabs(social.data);
  paintBody();
}

// ---------- Actions : amis ----------
function addFriend(form) {
  const input = form.elements.pseudo;
  const note = $(".fr-add-msg", root);
  const tell = (message, kind) => { note.textContent = message; note.className = `fr-add-msg ${kind}`; };
  const name = input.value.trim();
  if (!name) {
    tell("Écris le pseudo de ton ami.", "bad");
    input.focus();
    return;
  }
  busy(form.querySelector("button[type=submit]"), async () => {
    const status = await requestFriend(name);
    const message = friendRequestMessage(status, name);
    tell(message.text, message.kind);
    if (status === "ok" || status === "accepte") {
      input.value = "";
      sfx.good();
      if (status === "ok" && tab === "friends") setTab("requests");
    }
  });
}

function replyFriend(button, pseudo, accept) {
  busy(button, async () => {
    const status = await answerFriend(pseudo, accept);
    if (status === "ok") {
      if (accept) { sfx.good(); toast(`${pseudo} est maintenant ton ami !`, "good"); }
      else toast("Demande refusée.");
    } else if (status === "introuvable") toast("Cette demande n'existe plus.");
    else if (status !== "occupe") say(status, "Impossible pour l'instant, réessaie.");
  });
}

function unsend(button, pseudo) {
  busy(button, async () => {
    const status = await removeFriend(pseudo);
    if (status === "ok") toast("Demande annulée.");
    else if (status !== "occupe") say(status, "Impossible pour l'instant, réessaie.");
  });
}

// ---------- Fiche d'un ami ----------
function openFriend(pseudo) {
  const friend = social.data && social.data.friends.find(f => f.pseudo === pseudo);
  if (!friend) return;
  const sheet = openSheet({
    title: "Ton ami",
    className: "fr-sheet",
    body: html`
      <div class="fr-hero">
        ${avatarHTML(friend.avatar, 68)}
        <div><strong>${friend.pseudo}</strong><span>${titleOf(friend)}</span>${seenHTML(friend.seen)}</div>
      </div>
      <div class="fr-stats">
        <div><strong>${fmt(friend.cards)}</strong><span>cartes</span></div>
        <div><strong>${fmt(friend.shinies)}</strong><span>Shinys</span></div>
      </div>
      <div class="form-stack">
        <button class="btn btn-gold btn-block" type="button" data-do="trade">${icon("swap")}Proposer un échange</button>
        <button class="btn btn-block" type="button" data-do="binder">${icon("binder")}Voir son classeur</button>
        <button class="btn btn-danger btn-block" type="button" data-do="remove">Retirer des amis</button>
      </div>`
  });
  on(sheet.body, "click", "[data-do]", (e, button) => {
    const what = button.dataset.do;
    if (what === "remove") {
      confirmDialog({
        title: `Retirer ${friend.pseudo} ?`,
        text: "Vous ne serez plus amis, et vos échanges en attente seront annulés.",
        ok: "Retirer", danger: true
      }).then(sure => sure && busy(button, async () => {
        const status = await removeFriend(friend.pseudo);
        if (status === "ok") { toast(`${friend.pseudo} a été retiré de tes amis.`); sheet.close(); }
        else if (status !== "occupe") say(status, "Impossible pour l'instant, réessaie.");
      }));
      return;
    }
    // Classeur ou échange : il faut d'abord lire ses cartes
    busy(button, async () => {
      const r = await fetchFriendCards(friend.pseudo);
      if (r.status !== "ok") {
        say(r.status, "Impossible de charger son classeur. Réessaie.");
        if (r.status === "pas_ami") { refreshSocial(true); sheet.close(); }
        return;
      }
      sheet.close();
      if (what === "binder") browseBinder(friend, r.cards);
      else composeTrade(friend, r.cards);
    });
  });
}

// Classeur d'un ami : toucher une carte qu'il a en double lance un échange
async function browseBinder(friend, cards) {
  const keys = Object.keys(cards);
  const missing = keys.filter(k => !(state.collection[k] > 0));
  for (;;) {
    const key = await openCardPicker({
      title: `Classeur de ${friend.pseudo}`,
      keys,
      counts: cards,
      highlight: missing,
      note: `${plural(keys.length, "carte différente", "cartes différentes")}. Contour doré : tu ne l'as pas encore. Touche une carte pour la demander en échange.`,
      empty: `${friend.pseudo} n'a pas encore de cartes.`
    });
    if (!key) return;
    if (cards[key] >= 2) { composeTrade(friend, cards, key); return; }
    toast(`${friend.pseudo} n'a qu'un exemplaire de ${labelOf(key)} : seuls les doublons s'échangent.`);
  }
}

// ---------- Proposer un échange : 1) sa carte, 2) la mienne, 3) vérifier ----------
async function composeTrade(friend, cards, presetWant = null) {
  if (outgoingTrades().length >= MAX_PENDING_TRADES) {
    toast(`Tu as déjà ${MAX_PENDING_TRADES} échanges en attente. Attends une réponse ou annules-en un.`, "bad");
    return;
  }
  const theirDupes = Object.keys(cards).filter(k => cards[k] >= 2);
  if (!theirDupes.length) { toast(`${friend.pseudo} n'a pas encore de doublons à échanger.`); return; }
  let preset = presetWant;
  for (;;) {
    const myDupes = Object.keys(state.collection).filter(k => state.collection[k] >= 2 && cardFromKey(k));
    if (!myDupes.length) { toast("Tu n'as pas encore de doublons à échanger. Ouvre des boosters !"); return; }

    const want = preset || await openCardPicker({
      title: "1 sur 3 · La carte que tu veux",
      keys: theirDupes,
      counts: cards,
      highlight: theirDupes.filter(k => !(state.collection[k] > 0)),
      note: `Les doublons de ${friend.pseudo}. Contour doré : tu ne l'as pas encore.`,
      empty: `${friend.pseudo} n'a pas encore de doublons à échanger.`
    });
    preset = null;
    if (!want) return;

    const give = await openCardPicker({
      title: "2 sur 3 · La carte que tu donnes",
      keys: myDupes,
      exclude: [want],
      highlight: myDupes.filter(k => !(cards[k] > 0)),
      note: `Tes doublons, contre ${labelOf(want)}. Contour doré : ${friend.pseudo} ne l'a pas encore.`,
      empty: "Tu n'as pas d'autre doublon à échanger."
    });
    if (!give) return;

    const result = await confirmTrade(friend, give, want);
    if (result !== "redo") return;
  }
}

// Étape 3 : → "sent" | "redo" | null (fermé)
function confirmTrade(friend, give, want) {
  return new Promise(resolve => {
    let result = null;
    const sheet = openSheet({
      title: `Échange avec ${friend.pseudo}`,
      className: "fr-sheet",
      onClose: () => resolve(result),
      body: html`
        <p class="fr-step">3 sur 3 · Vérifie et envoie</p>
        ${swapHTML(give, want, true)}
        <label class="field"><span>Petit message (facultatif)</span>
          <input class="input" type="text" maxlength="120" placeholder="Un mot pour ton ami" autocomplete="off">
        </label>
        <p class="hint fr-rule">Ta carte est mise de côté jusqu'à sa réponse. S'il refuse, ou s'il ne répond pas en 7 jours, elle revient dans ton classeur.</p>`,
      foot: html`
        <button class="btn" type="button" data-do="redo">Recommencer</button>
        <button class="btn btn-gold" type="button" data-do="send">Envoyer</button>`
    });
    on(sheet.node, "click", "[data-do]", (e, button) => {
      if (button.dataset.do === "redo") { result = "redo"; sheet.close(); return; }
      busy(button, async () => {
        const status = await proposeTrade(friend.pseudo, give, want, sheet.body.querySelector("input").value);
        if (status === "ok") {
          result = "sent";
          sfx.good();
          toast(`Proposition envoyée à ${friend.pseudo} !`, "good");
          sheet.close();
          setTab("trades");
        } else if (status === "limite") toast(`Tu as déjà ${MAX_PENDING_TRADES} échanges en attente.`, "bad");
        else if (status === "doublon") toast("Tu n'as plus de doublon de cette carte.", "bad");
        else if (status === "invalid") toast("Cette carte ne peut pas être échangée.", "bad");
        else if (status !== "occupe") say(status, "Envoi impossible, réessaie.");
      });
    });
  });
}

// ---------- Actions : échanges ----------
function replyTrade(button, id, accept) {
  busy(button, async () => {
    const r = await answerTrade(id, accept);
    if (r.status === "ok") {
      if (accept) showReceived(r.trade);
      else toast("Échange refusé.");
    } else if (r.status === "introuvable") toast("Cet échange n'est plus disponible.", "bad");
    else if (r.status === "doublon") toast("Il te faut un doublon de cette carte pour accepter.", "bad");
    else if (r.status === "invalid") toast("Cette carte ne peut pas être échangée.", "bad");
    else if (r.status !== "occupe") say(r.status, "Impossible pour l'instant, réessaie.");
  });
}

function stopTrade(button, id) {
  busy(button, async () => {
    const status = await cancelTrade(id);
    // « ok » : la carte revient toute seule, avec son message
    if (status === "introuvable") toast("Ton ami a déjà répondu.");
    else if (status !== "ok" && status !== "occupe") say(status, "Impossible pour l'instant, réessaie.");
  });
}

// Fenêtre « Échange réussi » : la carte reçue, en grand
function showReceived(trade) {
  const card = cardFromKey(trade.get);
  if (!card) return;
  sfx.good();
  haptic(18);
  let untilt = null;
  const sheet = openSheet({
    title: "Échange réussi !",
    className: "fr-sheet",
    onClose: () => { if (untilt) untilt(); },
    body: html`
      <p class="fr-got"><b>${trade.other}</b> t'a donné :</p>
      <div class="fr-big">${cardHTML(card, { count: state.collection[card.key] || 1, eager: true })}</div>`,
    foot: html`<button class="btn btn-gold btn-block" type="button" data-close>Super !</button>`
  });
  untilt = attachTilt(sheet.body.querySelector(".card"));
  sheet.node.querySelector("[data-close]").addEventListener("click", () => sheet.close());
}

// ---------- Page ----------
export const view = {
  topics: ["social", "account", "collection"],
  mount(node) {
    root = node;
    render(root, html`
      <div class="fr-page">
        <header class="page-head">
          <h1 class="page-title" data-jp="友">Amis</h1>
          <span class="tag gold fr-count" hidden></span>
        </header>
        <div class="fr-guest" hidden>
          <div class="empty panel">
            <span class="fr-guest-ico" aria-hidden="true">${icon("people")}</span>
            <h3>Joue avec tes amis</h3>
            <p>Crée un compte (ou connecte-toi) pour ajouter des amis, voir leur classeur et échanger tes doublons.</p>
            <button class="btn btn-gold" type="button" data-act="login">Créer un compte / Me connecter</button>
          </div>
        </div>
        <div class="fr-main" hidden>
          <form class="fr-add" novalidate>
            <label class="search">
              ${icon("plus")}
              <input type="text" name="pseudo" maxlength="24" placeholder="Pseudo de ton ami" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" aria-label="Pseudo de l'ami à ajouter">
            </label>
            <button class="btn btn-gold" type="submit">Ajouter</button>
          </form>
          <p class="fr-add-msg" role="status" aria-live="polite"></p>
          <div class="fr-tabs"></div>
          <div class="fr-body"></div>
        </div>
      </div>`);

    bindSeg(root, ".fr-tabs", setTab);
    on(root, "submit", ".fr-add", (e, form) => { e.preventDefault(); addFriend(form); });
    on(root, "input", ".fr-add input", () => {
      const note = $(".fr-add-msg", root);
      if (note.textContent) { note.textContent = ""; note.className = "fr-add-msg"; }
    });
    on(root, "click", "[data-friend]", (e, button) => openFriend(button.dataset.friend));
    on(root, "click", "[data-act]", (e, button) => {
      const { act, pseudo } = button.dataset;
      const id = Number(button.dataset.id);
      if (act === "login") { const account = document.getElementById("accountBtn"); if (account) account.click(); }
      else if (act === "retry") busy(button, () => refreshSocial(true));
      else if (act === "friend-yes") replyFriend(button, pseudo, true);
      else if (act === "friend-no") replyFriend(button, pseudo, false);
      else if (act === "unsend") unsend(button, pseudo);
      else if (act === "trade-yes") replyTrade(button, id, true);
      else if (act === "trade-no") replyTrade(button, id, false);
      else if (act === "trade-cancel") stopTrade(button, id);
    });
  },
  show() {
    // Fraîcheur de 30 secondes ; après une erreur, on réessaie tout de suite
    refreshSocial(!social.data && !!social.error);
  },
  update() {
    paint();
  }
};
