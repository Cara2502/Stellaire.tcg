// ============================================================
// Stellaire TCG — Amis et échanges de cartes (les données)
// Fonctions Supabase : ami_*, echange_*, social_etat.
//
// Règles :
//  - il faut un compte en ligne (pas en invité) ;
//  - on n'échange que des DOUBLONS : chacun garde toujours au moins un
//    exemplaire de chaque carte ;
//  - la carte proposée est mise de côté dès l'envoi ; si l'ami refuse,
//    annule ou ne répond pas en 7 jours, elle revient toute seule ;
//  - site de test : échanges marqués « test », séparés du vrai site.
//
// Le serveur ne touche jamais aux cartes : il tient seulement le registre
// des échanges. C'est ce fichier qui retire et ajoute les cartes, et
// TOUJOURS après que le serveur a répondu « ok ».
// ============================================================
import { state, commit, notify, watch } from "../core/store.js";
import { DEMO_MODE, isValidCardKey, clampInt } from "../core/config.js";
import { toast } from "../core/ui.js";
import { setBadges } from "../core/router.js";
import { cardFromKey } from "../data/dex.js";
import { touchCollection } from "../game/economy.js";
import { call } from "./api.js";
import { credentials } from "./accounts.js";
import { cloud, pushSave, onPulled } from "./sync.js";
import { starBoard, fetchStarBoard, starRewardAvailable } from "./star.js";

const FRESH_MS = 30000;             // en dessous, on ne redemande pas l'état au serveur
const FIRST_FETCH_MS = 4000;        // première lecture après le chargement du site
const EVERY_MS = 5 * 60000;         // puis toutes les 5 minutes (page affichée)
const STAR_CHECK_MS = 30 * 60000;   // champion de la semaine : un coup d'œil de temps en temps suffit
export const MAX_PENDING_TRADES = 10;

// data : null tant que rien n'a été lu. error : "network" | "denied" | null.
// data = {
//   friends:  [{ pseudo, avatar, title, cards, shinies, seen }],
//   requests: [{ pseudo, avatar }]           demandes reçues
//   sent:     [{ pseudo }]                   demandes envoyées
//   trades:   [{ id, other, mine, give, get, message, status, collected }]
// }
// Un échange est décrit du point de vue du joueur : « give » = ce que JE donne,
// « get » = ce que JE reçois, « mine » = c'est moi qui l'ai proposé.
// status : attente | accepte | refuse | annule | expire (mots du serveur).
export const social = { data: null, at: 0, loading: false, error: null, owner: null };

const accountKey = () => (state.activeAccount ? state.activeAccount.toLowerCase() : null);
const stillHere = cred => accountKey() === cred.key;

// Vrai site : tant que la sauvegarde en ligne n'a pas été relue, on ne touche pas aux
// cartes (sinon la fusion des deux sauvegardes déferait l'échange).
export const cardsReady = () => DEMO_MODE || state.testProfile || cloud.pulled;

// ---------- Lecture propre de ce que renvoie le serveur ----------
const obj = v => (v && typeof v === "object" ? v : {});
const list = v => (Array.isArray(v) ? v : []);
const text = (v, max = 40) => String(v == null ? "" : v).trim().slice(0, max);
const avatarKey = v => (typeof v === "string" && isValidCardKey(v) ? v : null);

function cleanTrade(raw) {
  const e = obj(raw);
  const id = Number(e.id);
  if (!Number.isSafeInteger(id)) return null;
  const mine = e.moi_de === true;
  return {
    id,
    mine,
    other: text(mine ? e.vers : e.de),
    give: String((mine ? e.donne : e.demande) || ""),
    get: String((mine ? e.demande : e.donne) || ""),
    message: text(e.message, 120),
    status: String(e.statut || ""),
    collected: e.recu === true
  };
}

function cleanState(raw) {
  const d = obj(raw);
  return {
    friends: list(d.amis).map(obj).map(a => ({
      pseudo: text(a.pseudo),
      avatar: avatarKey(a.avatar),
      title: typeof a.titre === "string" ? a.titre : null,
      cards: clampInt(a.cartes, 0, 2050, 0),
      shinies: clampInt(a.shinys, 0, 1025, 0),
      seen: typeof a.vu === "string" ? a.vu : null
    })).filter(a => a.pseudo),
    requests: list(d.recues).map(obj).map(a => ({ pseudo: text(a.pseudo), avatar: avatarKey(a.avatar) })).filter(a => a.pseudo),
    sent: list(d.envoyees).map(obj).map(a => ({ pseudo: text(a.pseudo) })).filter(a => a.pseudo),
    trades: list(d.echanges).map(cleanTrade).filter(Boolean)
  };
}

// ---------- Petites lectures pour les écrans ----------
export const findTrade = id => (social.data ? social.data.trades.find(t => t.id === id) || null : null);
export const incomingTrades = () => (social.data ? social.data.trades.filter(t => !t.mine && t.status === "attente") : []);
export const outgoingTrades = () => (social.data ? social.data.trades.filter(t => t.mine && t.status === "attente") : []);
// Nombre de choses qui attendent une réponse du joueur (pastille rouge de l'onglet Amis)
export const pendingCount = () => (social.data ? social.data.requests.length + incomingTrades().length : 0);

function paintBadges() {
  setBadges({ friends: pendingCount(), leaderboard: starRewardAvailable() ? 1 : 0 });
}

// ---------- Cartes ----------
function cardLabel(key) {
  const card = cardFromKey(key);
  return card ? card.dex.name + (card.shiny ? " ✦" : "") : "une carte";
}

// Ajoute ou retire des exemplaires, sans jamais descendre sous zéro
function adjustCard(key, delta) {
  if (!isValidCardKey(key)) return;
  const n = Math.max(0, clampInt(state.collection[key], 0, 9999, 0) + delta);
  if (n > 0) state.collection[key] = n;
  else { delete state.collection[key]; delete state.cardLevels[key]; }
}

// Les cartes ont bougé : écrans prévenus, appareil enregistré, sauvegarde en ligne envoyée tout de suite
function saveCards() {
  touchCollection();
  commit("collection", "social");
  pushSave(true);
}

// Mémoire de la visite : chaque mouvement de cartes d'un échange n'est fait qu'une fois.
// what : "prop" (carte mise de côté), "rep" (échange accepté par moi), "recu" (résultat récupéré)
const applied = new Set();
const tagOf = (owner, what, id) => `${owner}\n${what}\n${id}`;
function once(owner, what, id) {
  const tag = tagOf(owner, what, id);
  if (applied.has(tag)) return false;
  applied.add(tag);
  return true;
}

// J'accepte l'échange : je donne 1 « give » et je reçois 1 « get »
function applyAccept(owner, trade) {
  if (!once(owner, "rep", trade.id)) return false;
  adjustCard(trade.give, -1);
  adjustCard(trade.get, 1);
  return true;
}

// ---------- Réponses perdues ----------
// Si le réseau coupe pendant un appel, on ne sait pas si le serveur l'a reçu.
// On garde la question en mémoire : la prochaine lecture de l'état y répond.
const unsureAnswers = [];     // { owner, id, looks }
const unsureProposals = [];   // { owner, friend, give, want, known, looks }
const drop = (array, item) => { const i = array.indexOf(item); if (i !== -1) array.splice(i, 1); };

function resolveUnsure(owner) {
  let changed = false;
  for (const u of [...unsureAnswers]) {
    if (u.owner !== owner) continue;
    const trade = social.data.trades.find(t => t.id === u.id && !t.mine);
    if (trade && trade.status === "accepte") {
      drop(unsureAnswers, u);
      if (applyAccept(owner, trade)) {
        changed = true;
        toast(`Échange avec ${trade.other} réussi : tu reçois ${cardLabel(trade.get)} !`, "good");
      }
    } else if (!trade || trade.status !== "attente" || ++u.looks >= 2) {
      drop(unsureAnswers, u);
    }
  }
  for (const u of [...unsureProposals]) {
    if (u.owner !== owner) continue;
    const trade = social.data.trades.find(t => t.mine && !t.collected && !u.known.has(t.id)
      && !applied.has(tagOf(owner, "prop", t.id))
      && t.other.toLowerCase() === u.friend && t.give === u.give && t.get === u.want);
    if (trade) {
      drop(unsureProposals, u);
      once(owner, "prop", trade.id);
      adjustCard(trade.give, -1);
      changed = true;
      toast(`Ta proposition à ${trade.other} est bien partie : ${cardLabel(trade.give)} est mise de côté.`);
    } else if (++u.looks >= 2) {
      drop(unsureProposals, u);
    }
  }
  return changed;
}

// ---------- Résultats des échanges que J'AI proposés ----------
// Le serveur ne donne le résultat qu'une seule fois (echange_recu) : on applique aussitôt.
async function collectResults(cred) {
  const done = social.data.trades.filter(t => t.mine && t.status !== "attente" && !t.collected);
  let changed = false;
  for (const trade of done) {
    if (applied.has(tagOf(cred.key, "recu", trade.id))) { trade.collected = true; continue; }
    const r = await call("echange_recu", { p_key: cred.key, p_hash: cred.hash, p_id: trade.id });
    if (!stillHere(cred)) break;   // le joueur a changé de compte pendant l'appel
    if (!r.ok) continue;
    if (r.data === "accepte") {
      trade.collected = true;
      if (!once(cred.key, "recu", trade.id)) continue;
      adjustCard(trade.get, 1);
      changed = true;
      toast(`${trade.other} a accepté l'échange : tu reçois ${cardLabel(trade.get)} !`, "good");
    } else if (r.data === "refuse" || r.data === "annule" || r.data === "expire") {
      trade.collected = true;
      if (!once(cred.key, "recu", trade.id)) continue;
      adjustCard(trade.give, 1);   // la carte mise de côté revient
      changed = true;
      const why = r.data === "refuse" ? `${trade.other} a refusé l'échange`
        : r.data === "expire" ? "Échange sans réponse depuis 7 jours" : "Échange annulé";
      toast(`${why} : ${cardLabel(trade.give)} est revenue dans ton classeur.`);
    }
    // « deja », « denied » ou réponse inconnue : rien à appliquer
  }
  return changed;
}

// ---------- Lecture de l'état (amis, demandes, échanges) ----------
async function loadOnce() {
  const cred = credentials();
  if (!cred) return;
  social.loading = true;
  const r = await call("social_etat", { p_key: cred.key, p_hash: cred.hash, p_test: DEMO_MODE });
  social.loading = false;
  if (!stillHere(cred)) return;
  if (r.ok && r.data && r.data.status === "ok") {
    social.data = cleanState(r.data);
    social.at = Date.now();
    social.error = null;
    social.owner = cred.key;
    notify("social");
    if (cardsReady()) {
      if (resolveUnsure(cred.key)) saveCards();
      if (await collectResults(cred)) saveCards();
    }
  } else {
    social.error = r.ok ? "denied" : "network";
  }
  notify("social");
}

let inflight = null;
let again = false;
// Relit l'état si celui en mémoire a plus de 30 secondes (ou tout de suite avec force).
// Un seul appel à la fois : une demande « force » pendant un appel en relance un juste après.
export function refreshSocial(force = false) {
  if (inflight) {
    if (force) again = true;
    return inflight;
  }
  if (!state.activeAccount) return Promise.resolve();
  if (!force && social.data && Date.now() - social.at < FRESH_MS) return Promise.resolve();
  inflight = (async () => {
    try {
      do {
        again = false;
        await loadOnce();
      } while (again);
    } finally {
      social.loading = false;
      inflight = null;
      again = false;
    }
  })();
  return inflight;
}

// ---------- Appels ----------
// Renvoie toujours { status } : la réponse du serveur, ou "compte" (pas connecté) / "reseau" (injoignable)
async function rpc(name, params) {
  const cred = credentials();
  if (!cred) return { status: "compte", cred: null };
  const r = await call(name, { p_key: cred.key, p_hash: cred.hash, ...params });
  if (!r.ok) return { status: "reseau", cred };
  const status = typeof r.data === "string" ? r.data : r.data && typeof r.data.status === "string" ? r.data.status : "erreur";
  return { status, data: r.data, cred };
}
const reached = status => status !== "reseau" && status !== "compte";

// Une action à la fois par bouton logique (double clic, deux boutons de la même ligne)
const running = new Set();
async function exclusive(tag, task, busyValue) {
  if (running.has(tag)) return busyValue;
  running.add(tag);
  try { return await task(); } finally { running.delete(tag); }
}

// ---------- Amis ----------
// → ok | accepte | deja | soi | introuvable | limite | denied | vide | compte | reseau
export function requestFriend(pseudo) {
  const name = text(pseudo, 24);
  if (!name) return Promise.resolve("vide");
  return exclusive("ami:" + name.toLowerCase(), async () => {
    const r = await rpc("ami_demander", { p_cible: name });
    if (r.status === "ok" || r.status === "accepte") refreshSocial(true);
    return r.status;
  }, "occupe");
}

// Phrase à afficher pour chaque réponse de requestFriend : { text, kind }
export function friendRequestMessage(status, pseudo) {
  const name = text(pseudo, 24);
  switch (status) {
    case "ok": return { text: `Demande envoyée à ${name} !`, kind: "good" };
    case "accepte": return { text: `${name} t'avait déjà demandé : vous êtes maintenant amis !`, kind: "good" };
    case "deja": return { text: `${name} est déjà ton ami.`, kind: "" };
    case "soi": return { text: "C'est ton propre pseudo ! Écris celui d'un ami.", kind: "bad" };
    case "introuvable": return { text: `Aucun joueur ne s'appelle « ${name} ». Vérifie l'orthographe.`, kind: "bad" };
    case "limite": return { text: "Tu as atteint la limite : 100 amis, ou 30 demandes en attente.", kind: "bad" };
    case "denied": return { text: "Ta connexion n'est plus valide : reconnecte-toi avec ton mot de passe.", kind: "bad" };
    case "vide": return { text: "Écris le pseudo de ton ami.", kind: "bad" };
    case "compte": return { text: "Connecte-toi pour ajouter des amis.", kind: "bad" };
    case "occupe": return { text: "Un instant…", kind: "" };
    case "reseau": return { text: "Serveur injoignable pour l'instant. Réessaie dans un moment.", kind: "bad" };
    default: return { text: "Impossible pour l'instant, réessaie.", kind: "bad" };
  }
}

// → ok | introuvable | denied | compte | reseau
export function answerFriend(pseudo, accept) {
  return exclusive("rep:" + pseudo.toLowerCase(), async () => {
    const r = await rpc("ami_repondre", { p_cible: pseudo, p_ok: !!accept });
    if (social.data && (r.status === "ok" || r.status === "introuvable")) {
      social.data.requests = social.data.requests.filter(x => x.pseudo !== pseudo);
      notify("social");
    }
    if (reached(r.status)) refreshSocial(true);
    return r.status;
  }, "occupe");
}

// Retire un ami, ou annule une demande envoyée. Les échanges en attente avec lui sont annulés
// par le serveur : la carte mise de côté revient à la lecture suivante.
// → ok | denied | compte | reseau
export function removeFriend(pseudo) {
  return exclusive("ret:" + pseudo.toLowerCase(), async () => {
    const r = await rpc("ami_retirer", { p_cible: pseudo });
    if (r.status === "ok" && social.data) {
      social.data.friends = social.data.friends.filter(x => x.pseudo !== pseudo);
      social.data.sent = social.data.sent.filter(x => x.pseudo !== pseudo);
      notify("social");
    }
    if (reached(r.status)) refreshSocial(true);
    return r.status;
  }, "occupe");
}

// Les cartes d'un ami : { status: ok | pas_ami | denied | compte | reseau, cards: { clé: nombre } | null }
export async function fetchFriendCards(pseudo) {
  const r = await rpc("ami_classeur", { p_ami: pseudo });
  if (r.status !== "ok") return { status: r.status, cards: null };
  const cards = {};
  for (const [key, value] of Object.entries(obj(r.data.collection))) {
    const n = clampInt(value, 0, 9999, 0);
    if (n > 0 && isValidCardKey(key)) cards[key] = n;
  }
  return { status: "ok", cards };
}

// ---------- Échanges ----------
// Propose « give » (un de mes doublons) contre « want » (un doublon de l'ami).
// → ok | limite | pas_ami | invalid | denied | doublon | pas_pret | compte | reseau | occupe
export function proposeTrade(friend, give, want, message) {
  return exclusive("prop", async () => {
    if (!cardsReady()) return "pas_pret";
    if (!cardFromKey(give) || !cardFromKey(want) || give === want) return "invalid";
    if (!(state.collection[give] >= 2)) return "doublon";
    const known = new Set(social.data ? social.data.trades.map(t => t.id) : []);
    const r = await rpc("echange_proposer", {
      p_ami: friend, p_donne: give, p_demande: want, p_message: text(message, 120), p_test: DEMO_MODE
    });
    if (r.status === "reseau") {
      // On ne sait pas si la proposition est partie : la prochaine lecture le dira
      unsureProposals.push({ owner: r.cred.key, friend: friend.toLowerCase(), give, want, known, looks: 0 });
      refreshSocial(true);
      return "reseau";
    }
    if (r.status !== "ok") {
      if (r.status === "pas_ami") refreshSocial(true);
      return r.status;
    }
    if (!stillHere(r.cred)) return "compte";
    // Le serveur a enregistré la proposition : la carte est mise de côté
    const id = Number(obj(r.data).id);
    if (!Number.isSafeInteger(id) || once(r.cred.key, "prop", id)) {
      adjustCard(give, -1);
      saveCards();
    }
    refreshSocial(true);
    return "ok";
  }, "occupe");
}

// Accepte ou refuse une proposition reçue.
// → { status: ok | introuvable | denied | doublon | invalid | pas_pret | compte | reseau | occupe, trade }
export function answerTrade(id, accept) {
  return exclusive("ech:" + id, async () => {
    const trade = findTrade(id);
    if (!trade || trade.mine || trade.status !== "attente") return { status: "introuvable", trade };
    if (accept) {
      if (!cardsReady()) return { status: "pas_pret", trade };
      if (!cardFromKey(trade.give) || !cardFromKey(trade.get)) return { status: "invalid", trade };
      if (!(state.collection[trade.give] >= 2)) return { status: "doublon", trade };
    }
    const r = await rpc("echange_repondre", { p_id: id, p_ok: !!accept });
    const unsure = r.cred ? unsureAnswers.find(u => u.owner === r.cred.key && u.id === id) : null;
    if (r.status === "reseau") {
      // Réponse perdue en route : si le serveur l'a reçue, la prochaine lecture finira l'échange
      if (accept && !unsure) unsureAnswers.push({ owner: r.cred.key, id, looks: 0 });
      refreshSocial(true);
      return { status: "reseau", trade };
    }
    if (r.status === "ok") {
      if (!stillHere(r.cred)) return { status: "compte", trade };
      if (unsure) drop(unsureAnswers, unsure);
      trade.status = accept ? "accepte" : "refuse";
      if (accept && applyAccept(r.cred.key, trade)) saveCards();
      else notify("social");
      refreshSocial(true);
      return { status: "ok", trade };
    }
    if (r.status === "introuvable" && unsure) {
      // Un premier essai était peut-être bien arrivé : on vérifie avant de dire que c'est raté
      await refreshSocial(true);
      return { status: applied.has(tagOf(r.cred.key, "rep", id)) ? "ok" : "introuvable", trade };
    }
    if (reached(r.status)) refreshSocial(true);
    return { status: r.status, trade };
  }, { status: "occupe", trade: null });
}

// Annule une proposition envoyée (tant que l'ami n'a pas répondu). La carte revient
// avec la lecture qui suit, comme pour un refus.
// → ok | introuvable | denied | compte | reseau | occupe
export function cancelTrade(id) {
  return exclusive("ech:" + id, async () => {
    const r = await rpc("echange_annuler", { p_id: id });
    if (reached(r.status)) await refreshSocial(true);
    return r.status;
  }, "occupe");
}

// ---------- Branchements (appelé une fois au démarrage) ----------
function background() {
  if (document.hidden) return;
  refreshSocial();
  // Récompense du champion de la semaine : seulement pour un vrai compte
  if (state.activeAccount && !state.testProfile && Date.now() - starBoard.fetchedAt > STAR_CHECK_MS) fetchStarBoard();
}

let started = false;
export function initSocial() {
  if (started) return;
  started = true;
  social.owner = accountKey();
  setTimeout(background, FIRST_FETCH_MS);
  setInterval(background, EVERY_MS);
  document.addEventListener("visibilitychange", background);
  // Sauvegarde en ligne relue : les résultats d'échanges peuvent être appliqués
  onPulled(() => { refreshSocial(true); });
  watch(["social", "account"], () => {
    const key = accountKey();
    if (key !== social.owner) {
      // Connexion, déconnexion ou autre compte : on oublie les amis du précédent
      Object.assign(social, { data: null, at: 0, error: null, owner: key });
      notify("social");
      if (key) refreshSocial(true);
    }
    paintBadges();
  });
  paintBadges();
}
