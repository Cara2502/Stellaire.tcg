// ============================================================
// Stellaire TCG — Page « Admin »
// Visible seulement quand le serveur a confirmé le compte admin.
// En haut : les chiffres du site et les visites des 14 derniers jours.
// En dessous, 4 onglets : Joueurs, Testeurs, Site (maintenance), Outils.
// Les chiffres sont lus à la première ouverture puis avec « Actualiser »,
// jamais tout seuls.
// ============================================================
import { html, render, on, icon, fmt, plural } from "../core/dom.js";
import { DEMO_MODE } from "../core/config.js";
import { state, commit, applyResets, createDefaultState, replaceState, persistNow } from "../core/store.js";
import { toast, confirmDialog, seg, bindSeg, busy } from "../core/ui.js";
import { credentials } from "../net/accounts.js";
import { maintenance, applyMaintenance } from "../net/site.js";
import { giveReward, addPacks } from "../game/economy.js";
import { openPacks } from "../game/packs.js";
import { normalize } from "../ui/picker.js";
import {
  RECONNECT, adminCall, statusOf, failText, timeAgo, initialHTML, badgesHTML,
  onAdminChange, setTester, openPasswordReset
} from "./admin-shared.js";
import { openPlayerSheet } from "./admin-player.js";

const PAGE_SIZE = 60;          // joueurs affichés d'un coup
const MAX_PLAYERS = 500;       // le serveur n'en envoie pas plus
const MESSAGE_MAX = 140;       // longueur du message de maintenance

const SECTIONS = [
  { id: "players", label: "Joueurs" },
  { id: "testers", label: "Testeurs" },
  { id: "site", label: "Site" },
  { id: "tools", label: "Outils" }
];
const SORTS = [
  { id: "recent", label: "Actifs", fn: (a, b) => b.seen - a.seen },
  { id: "cards", label: "Cartes", fn: (a, b) => b.cards - a.cards },
  { id: "shinies", label: "Shinys", fn: (a, b) => b.shinies - a.shinies },
  { id: "alerts", label: "Alertes", fn: (a, b) => b.alerts - a.alerts || b.seen - a.seen },
  { id: "name", label: "A → Z", fn: (a, b) => a.pseudo.localeCompare(b.pseudo, "fr") }
];
const TILES = [
  ["visites_jour", "Visites aujourd'hui"],
  ["visites_7j", "Visites (7 jours)"],
  ["visites_30j", "Visites (30 jours)"],
  ["comptes", "Comptes"],
  ["actifs_jour", "Actifs (24 h)"],
  ["actifs_7j", "Actifs (7 jours)"],
  ["discord_lies", "Liés à Discord"],
  ["etoile_joueurs", "Joueurs Étoile (semaine)"]
];

let root;
let stats = null;            // dernière réponse du serveur
let players = [];            // joueurs, nettoyés une fois à l'arrivée
let testers = [];
let loadedFor = null;        // compte admin pour lequel les chiffres ont été lus
let triedFor = null;         // compte pour lequel on a déjà essayé (pas de relance en boucle si ça échoue)
let loadedAt = 0;
let loading = false;
let loadError = "";
let section = "players";
let query = "";
let sort = "recent";
let shown = PAGE_SIZE;
let searchTimer = 0;
let chartRows = [];

const num = value => Math.max(0, Math.floor(Number(value)) || 0);
const $ = selector => root.querySelector(selector);

// ============================================================
// Lecture des chiffres
// ============================================================
// Les lignes du serveur sont relues prudemment : seules les valeurs attendues sont gardées
function cleanPlayers(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const p of list) {
    if (!p || typeof p.pseudo !== "string" || !p.pseudo) continue;
    const pseudo = p.pseudo.slice(0, 40);
    out.push({
      pseudo,
      key: pseudo.toLowerCase(),
      search: normalize(pseudo),
      cards: num(p.cartes),
      shinies: num(p.shinys),
      seen: p.derniere_activite ? Date.parse(p.derniere_activite) || 0 : 0,
      discord: p.discord === true,
      locked: p.bloque === true,
      alerts: num(p.alertes)
    });
    if (out.length >= MAX_PLAYERS) break;
  }
  return out;
}

// quiet : relecture discrète après une action (pas de squelette, pas de message)
async function loadStats(quiet = false) {
  if (loading) return;
  const cred = credentials();
  if (!state.adminUnlocked || !cred) {
    loadError = RECONNECT;
    paintDashboard();
    return;
  }
  loading = true;
  triedFor = cred.key;
  if (!quiet) paintDashboard();
  const r = await adminCall("admin_stats");
  loading = false;
  // Le compte a changé pendant l'appel : cette réponse n'est plus la bonne
  const now = credentials();
  if (!now || now.key !== cred.key) { ensureLoaded(); return; }
  const status = statusOf(r);
  if (status === "ok") {
    stats = r.data;
    players = cleanPlayers(r.data.joueurs);
    loadedFor = cred.key;
    loadedAt = Date.now();
    loadError = "";
  } else if (!quiet) {
    loadError = failText(status, { denied: "Statistiques indisponibles : reconnecte-toi avec ton mot de passe." });
    toast(loadError, "bad");
  }
  paintDashboard();
  paintPlayers();
  if (status === "ok") loadTesters();
}

async function loadTesters() {
  const r = await adminCall("admin_testeurs");
  if (statusOf(r) !== "ok") return;   // la liste précédente reste affichée
  const list = Array.isArray(r.data.testeurs) ? r.data.testeurs : [];
  testers = list
    .filter(t => t && typeof t.pseudo === "string" && t.pseudo)
    .map(t => ({ pseudo: t.pseudo.slice(0, 40), key: t.pseudo.toLowerCase(), by: typeof t.ajoute_par === "string" ? t.ajoute_par.slice(0, 40) : "", since: t.ajoute_le || null }));
  paintTesters();
  paintPlayers();
}

// Première ouverture, ou changement de compte admin : on lit les chiffres une fois
function ensureLoaded() {
  const cred = credentials();
  if (!cred) {
    if (loadError !== RECONNECT) { loadError = RECONNECT; paintDashboard(); }
    return;
  }
  // Le compte est revenu : on efface l'avertissement et on relit
  if (loadError === RECONNECT) { loadError = ""; triedFor = null; }
  if (loadedFor && loadedFor !== cred.key) {
    stats = null;
    players = [];
    testers = [];
    loadedFor = null;
    paintPlayers();
    paintTesters();
  }
  if (triedFor !== cred.key) loadStats();
}

// ============================================================
// Tableau de bord
// ============================================================
function dayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? { day: String(Number(m[3])), full: `${m[3]}/${m[2]}` } : { day: "?", full: "?" };
}

function paintDashboard() {
  const notice = $(".ad-notice");
  notice.hidden = !loadError;
  notice.textContent = loadError;
  $(".ad-updated").textContent = loading ? "Lecture des chiffres…"
    : loadedAt ? `Chiffres lus à ${new Date(loadedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`
    : "";

  render($(".ad-tiles"), TILES.map(([field, label]) => html`
    <div class="ad-tile ${stats ? "" : "is-wait"}"><b>${stats ? fmt(num(stats[field])) : "–"}</b><span>${label}</span></div>`));

  const days = stats && Array.isArray(stats.visites_par_jour) ? stats.visites_par_jour.slice(-14) : [];
  chartRows = days.map(x => ({ n: num(x && x.n), ...dayLabel(x && x.jour) }));
  const chart = $(".ad-chart");
  if (!chartRows.length) {
    render(chart, html`<p class="hint ad-chart-empty">${stats ? "Pas encore de visites enregistrées." : loading ? "Chargement…" : "Pas de chiffres pour l'instant."}</p>`);
    $(".ad-chart-read").textContent = "";
    $(".ad-chart-range").textContent = "";
    return;
  }
  const max = Math.max(1, ...chartRows.map(r => r.n));
  const last = chartRows.length - 1;
  // Seuls le record et aujourd'hui portent leur chiffre : les autres se lisent en touchant la barre
  const peak = chartRows.findIndex(r => r.n === max);
  render(chart, chartRows.map((r, i) => html`
    <button class="ad-bar ${i === last ? "is-today" : ""}" type="button" data-bar="${i}" style="--h:${Math.round((r.n / max) * 100)}" aria-label="${r.full} : ${plural(r.n, "visite")}">
      <span class="ad-bar-track">${i === last || i === peak ? html`<b>${fmt(r.n)}</b>` : ""}<i></i></span>
      <span class="ad-bar-day">${r.day}</span>
    </button>`));
  $(".ad-chart-range").textContent = `Du ${chartRows[0].full} au ${chartRows[last].full}. Touche une barre pour lire son chiffre.`;
  readBar(last);
}

// Le chiffre de la barre touchée s'affiche à côté du titre
function readBar(index) {
  const r = chartRows[index];
  if (!r) return;
  $(".ad-chart-read").textContent = `${index === chartRows.length - 1 ? "Aujourd'hui" : r.full} : ${plural(r.n, "visite")}`;
  for (const bar of root.querySelectorAll(".ad-bar.is-on")) bar.classList.remove("is-on");
  const bar = root.querySelector(`.ad-bar[data-bar="${index}"]`);
  if (bar) bar.classList.add("is-on");
}

// ============================================================
// Joueurs
// ============================================================
function visiblePlayers() {
  const q = normalize(query).trim();
  const list = q ? players.filter(p => p.search.includes(q)) : players.slice();
  const sorter = SORTS.find(s => s.id === sort) || SORTS[0];
  return list.sort(sorter.fn);
}

function playerRow(p, testerKeys) {
  return html`
    <button class="row ad-player" type="button" data-player="${p.pseudo}">
      ${initialHTML(p.pseudo)}
      <span class="row-main">
        <span class="ad-player-name"><b class="row-title">${p.pseudo}</b>${badgesHTML({ pseudo: p.pseudo, tester: testerKeys.has(p.key), discord: p.discord, locked: p.locked, alerts: p.alerts })}</span>
        <span class="row-sub">${plural(p.cards, "carte")} · ${plural(p.shinies, "Shiny")} · ${p.seen ? timeAgo(p.seen) : "jamais"}</span>
      </span>
      ${icon("next", "ad-go")}
    </button>`;
}

function paintPlayers() {
  if (!root) return;
  const list = visiblePlayers();
  const testerKeys = new Set(testers.map(t => t.key));
  $(".ad-count").textContent = plural(players.length, "compte");
  const box = $(".ad-list");
  if (!list.length) {
    render(box, html`<p class="empty">${!stats ? (loading ? "Chargement des joueurs…" : "La liste des joueurs n'a pas pu être lue.")
      : query.trim() ? "Aucun joueur ne correspond." : "Aucun compte pour l'instant."}</p>`);
  } else {
    render(box, list.slice(0, shown).map(p => playerRow(p, testerKeys)));
  }
  const left = list.length - Math.min(shown, list.length);
  const more = $(".ad-more");
  more.hidden = left <= 0;
  more.querySelector("button").textContent = `Afficher plus (encore ${fmt(left)})`;
  $(".ad-found").textContent = query.trim() && list.length ? `${plural(list.length, "joueur")} trouvé${list.length > 1 ? "s" : ""}` : "";
}

// ============================================================
// Testeurs
// ============================================================
function paintTesters() {
  if (!root) return;
  $(".ad-tcount").textContent = plural(testers.length, "testeur");
  render($(".ad-testers"), testers.length
    ? testers.map(t => html`
      <div class="row ad-tester">
        ${initialHTML(t.pseudo, 36)}
        <button class="row-main ad-tester-open" type="button" data-player="${t.pseudo}" aria-label="Ouvrir la fiche de ${t.pseudo}">
          <b class="row-title">${t.pseudo}</b>
          <span class="row-sub">${t.by ? `Nommé par ${t.by}` : "Testeur"}${t.since ? ` · ${timeAgo(t.since)}` : ""}</span>
        </button>
        <button class="btn btn-sm btn-danger" type="button" data-untester="${t.pseudo}">Retirer</button>
      </div>`)
    : html`<p class="empty">${stats ? "Aucun testeur pour l'instant." : "La liste arrive avec les chiffres."}</p>`);
}

// ============================================================
// Site : maintenance
// ============================================================
function paintMaintenance(resetField = false) {
  if (!root) return;
  const isOn = maintenance.on;
  const tag = $(".ad-maint-tag");
  tag.textContent = isOn ? "Site en maintenance" : "Site ouvert";
  tag.className = `tag ad-maint-tag ${isOn ? "red" : "green"}`;
  const toggle = $(".ad-switch");
  toggle.classList.toggle("is-on", isOn);
  toggle.setAttribute("aria-checked", isOn);
  $(".ad-switch-text").textContent = isOn ? "Le site est fermé aux joueurs" : "Le site est ouvert à tous";
  $('[data-act="maint-message"]').hidden = !isOn;
  // On ne touche pas au champ pendant que l'admin écrit dedans
  const field = $(".ad-maint-field");
  if (resetField || (document.activeElement !== field && !field.dataset.touched)) {
    field.value = maintenance.message || "";
    delete field.dataset.touched;
  }
  $(".ad-maint-count").textContent = `${field.value.length}/${MESSAGE_MAX}`;
}

// turnOn : true = fermer le site, false = le rouvrir, null = seulement changer le message
async function sendMaintenance(button, turnOn) {
  const next = turnOn === null ? maintenance.on : turnOn;
  const message = $(".ad-maint-field").value.trim().slice(0, MESSAGE_MAX);
  if (turnOn === true) {
    const sure = await confirmDialog({
      danger: true,
      title: "Fermer le site ?",
      text: "Le site officiel sera fermé à tous les joueurs : ils verront l'écran de maintenance. Seuls les admins connectés pourront encore jouer.",
      ok: "Fermer le site"
    });
    if (!sure) return;
  }
  await busy(button, async () => {
    const r = await adminCall("admin_maintenance", { p_on: next, p_message: message });
    const status = statusOf(r);
    if (status !== "ok") {
      toast(failText(status, { denied: "Échec : reconnecte-toi avec ton compte admin." }), "bad");
      return;
    }
    maintenance.on = next;
    maintenance.message = message;
    applyMaintenance();          // prévient aussi cette page (sujet « site »)
    paintMaintenance(true);
    toast(turnOn === null ? "Message mis à jour." : next ? "Site fermé aux joueurs." : "Site rouvert.", "good");
  });
}

// ============================================================
// Outils : agissent sur le compte de l'admin lui-même
// ============================================================
function paintTools() {
  if (!root) return;
  const who = state.activeAccount || "ton compte";
  $(".ad-own-text").textContent = DEMO_MODE
    ? `Site de test : ces outils changent seulement le profil de test de ${who}, jamais ta vraie sauvegarde.`
    : `Attention : ces outils changent la vraie sauvegarde de ${who} (cartes, pièces, classement). Pour essayer sans risque, passe plutôt par le site de test.`;
}

const TOOLS = {
  // Un Booster Légendaire offert, ouvert tout de suite avec la vraie animation
  async pack() {
    const sure = await confirmDialog({
      title: "Ouvrir un Booster Légendaire ?",
      text: `Un Booster Légendaire est offert à ${state.activeAccount || "ton compte"} et ouvert tout de suite. Ses cartes vont dans TON classeur.`,
      ok: "Ouvrir"
    });
    if (!sure) return;
    addPacks("legend", 1);
    const result = openPacks("legend", 1);
    if (result.error) { commit("boosters"); toast(result.error, "bad"); return; }
    const { startReveal } = await import("../ui/reveal.js");
    startReveal(result, {});
  },
  async grant() {
    const sure = await confirmDialog({
      title: "Ajouter des ressources ?",
      text: `+5 boosters et +1 000 pièces sur le compte de ${state.activeAccount || "cet appareil"}.`,
      ok: "Ajouter"
    });
    if (!sure) return;
    giveReward({ rewardCoins: 1000, rewardBoosters: 5 });
    commit("coins", "boosters");
    toast("+5 boosters et +1 000 pièces ajoutés.", "good");
  },
  // Fait comme si on était le lendemain : mini-jeux, missions, boutique, Arène
  async day() {
    const sure = await confirmDialog({
      title: "Relancer la journée ?",
      text: `Mini-jeux, missions du jour, achats de la boutique et combats de l'Arène repartent de zéro pour ${state.activeAccount || "cet appareil"}.`,
      ok: "Relancer"
    });
    if (!sure) return;
    state.minigameDay = null;
    state.missionDay = null;
    state.battleDay = null;
    state.shopDay = null;
    applyResets(state);
    commit("all");
    toast("Journée relancée : mini-jeux, combats et missions disponibles.", "good");
  },
  async wipe(button) {
    const who = state.activeAccount || "cet appareil";
    const sure = await confirmDialog({
      danger: true,
      title: "Effacer cet appareil ?",
      text: DEMO_MODE
        ? `Le profil de test de ${who} repart de zéro sur cet appareil, comme un nouveau joueur.`
        : `La sauvegarde de ${who} est effacée de CET appareil et tu es déconnecté. Le compte en ligne n'est pas supprimé : tu le retrouves en te reconnectant.`,
      ok: "Effacer"
    });
    if (!sure) return;
    await busy(button, async () => {
      if (DEMO_MODE) {
        // Site de test : on repart d'un profil de test vide, sans toucher à l'accès
        const { enterTestProfile } = await import("../net/demo.js");
        enterTestProfile(false);
        return;
      }
      // Vrai site : on envoie d'abord la sauvegarde en ligne (4 secondes au plus) pour ne
      // rien perdre, puis l'appareil repart d'un invité tout neuf. La page se ferme toute seule.
      const sync = await import("../net/sync.js");
      persistNow();
      sync.saveToVault();
      await Promise.race([sync.pushSave(true), new Promise(resolve => setTimeout(resolve, 4000))]);
      sync.resetCloud();
      replaceState(createDefaultState());
      applyMaintenance();
      toast("Sauvegarde de l'appareil effacée.", "good");
    });
  }
};

// ============================================================
// La page
// ============================================================
function showSection(id) {
  section = id;
  for (const pane of root.querySelectorAll(".ad-pane")) pane.hidden = pane.dataset.pane !== id;
}

export const view = {
  topics: ["account", "site"],

  mount(node) {
    root = node;
    render(root, html`
      <div class="ad">
        <header class="page-head">
          <h1 class="page-title" data-jp="管">Admin</h1>
          <button class="btn btn-sm" type="button" data-act="refresh">Actualiser</button>
        </header>
        <p class="ad-notice" role="alert" hidden></p>

        <div class="ad-top">
          <section class="ad-tiles" aria-label="Chiffres du site"></section>
          <section class="panel ad-chart-panel">
            <div class="sec-head"><h2 class="sec-title">Visites des 14 derniers jours</h2><span class="sec-note ad-chart-read" aria-live="polite"></span></div>
            <div class="ad-chart"></div>
            <p class="hint ad-chart-range"></p>
          </section>
        </div>
        <p class="hint ad-updated"></p>

        <div class="ad-tabs">${seg(SECTIONS, section)}</div>

        <section class="ad-pane" data-pane="players">
          <div class="sec-head"><h2 class="sec-title">Joueurs</h2><span class="tag ad-count"></span></div>
          <p class="hint">Touche un joueur pour ouvrir sa fiche : tirages, collection, colis, testeur, mot de passe.</p>
          <label class="search ad-search">${icon("search")}<input type="search" placeholder="Chercher un joueur" autocomplete="off" enterkeyhint="search" aria-label="Chercher un joueur"></label>
          <div class="chips ad-sort" role="group" aria-label="Trier les joueurs">${SORTS.map(s => html`<button class="chip ${s.id === sort ? "active" : ""}" type="button" data-sort="${s.id}" aria-pressed="${String(s.id === sort)}">${s.label}</button>`)}</div>
          <p class="hint ad-found" aria-live="polite"></p>
          <div class="ad-list"></div>
          <div class="ad-more" hidden><button class="btn btn-block" type="button" data-act="more">Afficher plus</button></div>
          <div class="panel ad-forgot">
            <div>
              <h3 class="sec-title">Mot de passe oublié</h3>
              <p class="hint">Donne un nouveau mot de passe à un joueur qui a perdu le sien.</p>
            </div>
            <button class="btn" type="button" data-act="password">Changer un mot de passe</button>
          </div>
        </section>

        <section class="ad-pane" data-pane="testers" hidden>
          <div class="sec-head"><h2 class="sec-title">Testeurs</h2><span class="tag ad-tcount"></span></div>
          <p class="hint">Un testeur peut entrer sur le site de test avec son compte habituel. Il y joue avec un profil à part : sa vraie collection ne bouge pas.</p>
          <div class="ad-add">
            <input class="input" type="text" maxlength="24" placeholder="Pseudo du joueur" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Pseudo du joueur à nommer testeur">
            <button class="btn btn-gold" type="button" data-act="tester-add">Ajouter</button>
          </div>
          <div class="ad-testers"></div>
        </section>

        <section class="ad-pane" data-pane="site" hidden>
          <div class="sec-head"><h2 class="sec-title">Maintenance</h2><span class="tag ad-maint-tag"></span></div>
          <div class="panel">
            <p class="hint">Ferme le site aux joueurs pendant une grosse mise à jour. Les admins connectés le voient toujours.${DEMO_MODE ? " Attention : même depuis le site de test, cet interrupteur ferme le VRAI site (le site de test, lui, reste ouvert)." : ""}</p>
            <button class="ad-switch" type="button" role="switch" aria-checked="false" data-act="maint-toggle">
              <span class="ad-switch-track" aria-hidden="true"><i></i></span>
              <span class="ad-switch-text"></span>
            </button>
            <label class="field">
              <span>Message pour les joueurs (facultatif) <b class="ad-maint-count"></b></span>
              <input class="input ad-maint-field" type="text" maxlength="${MESSAGE_MAX}" placeholder="Le site est en maintenance. On revient très vite !" autocomplete="off">
            </label>
            <button class="btn btn-block ad-maint-save" type="button" data-act="maint-message" hidden>Mettre à jour le message</button>
          </div>
        </section>

        <section class="ad-pane" data-pane="tools" hidden>
          <div class="sec-head"><h2 class="sec-title">Outils</h2><span class="tag red">Agit sur TON compte</span></div>
          <div class="panel ad-own">
            <p class="ad-own-text"></p>
            <div class="ad-acts">
              <button class="ad-act" type="button" data-tool="pack"><b>Booster Légendaire offert</b><small>Ouvert tout de suite, avec l'animation</small></button>
              <button class="ad-act" type="button" data-tool="grant"><b>+5 boosters, +1 000 pièces</b><small>Ajoutés à ta réserve</small></button>
              <button class="ad-act" type="button" data-tool="day"><b>Relancer la journée</b><small>Mini-jeux, missions, boutique, Arène</small></button>
              <button class="ad-act is-danger" type="button" data-tool="wipe"><b>Effacer cet appareil</b><small>Repart d'une sauvegarde vide ici</small></button>
            </div>
          </div>
        </section>
      </div>`);

    bindSeg(root, ".ad-tabs", showSection);

    on(root, "click", "[data-act]", (e, button) => {
      const act = button.dataset.act;
      if (act === "refresh") busy(button, () => loadStats());
      else if (act === "more") { shown += PAGE_SIZE; paintPlayers(); }
      else if (act === "password") openPasswordReset();
      else if (act === "maint-toggle") sendMaintenance(button, !maintenance.on);
      else if (act === "maint-message") sendMaintenance(button, null);
      else if (act === "tester-add") {
        const field = $(".ad-add input");
        const name = field.value.trim();
        if (name.length < 2) { toast("Entre le pseudo du joueur."); field.focus(); return; }
        setTester(name, true, button).then(done => { if (done) field.value = ""; });
      }
    });
    on(root, "keydown", ".ad-add input", e => {
      if (e.key === "Enter") { e.preventDefault(); $('[data-act="tester-add"]').click(); }
    });
    on(root, "click", "[data-untester]", (e, button) => setTester(button.dataset.untester, false, button));
    on(root, "click", "[data-player]", (e, button) => openPlayerSheet(button.dataset.player));
    on(root, "click", "[data-tool]", (e, button) => {
      if (!state.adminUnlocked) { toast(RECONNECT, "bad"); return; }
      TOOLS[button.dataset.tool](button);
    });

    // Recherche : on attend que l'admin ait fini de taper
    on(root, "input", ".ad-search input", (e, field) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        query = field.value;
        shown = PAGE_SIZE;
        paintPlayers();
      }, 160);
    });
    on(root, "click", "[data-sort]", (e, chip) => {
      sort = chip.dataset.sort;
      shown = PAGE_SIZE;
      for (const c of root.querySelectorAll("[data-sort]")) {
        c.classList.toggle("active", c === chip);
        c.setAttribute("aria-pressed", c === chip);
      }
      paintPlayers();
    });

    // Graphique : survol, toucher ou clavier → le chiffre du jour s'affiche à côté du titre
    for (const type of ["click", "pointerover", "focusin"]) {
      on(root, type, "[data-bar]", (e, bar) => readBar(Number(bar.dataset.bar)));
    }
    on(root, "input", ".ad-maint-field", (e, field) => {
      field.dataset.touched = "1";
      $(".ad-maint-count").textContent = `${field.value.length}/${MESSAGE_MAX}`;
    });

    // Une fiche de joueur a changé quelque chose : la page se met à jour sans tout relire
    onAdminChange((what, detail) => {
      if (what === "testers") loadTesters();
      else if (what === "players") loadStats(true);
      else if (what === "alerts" && detail) {
        const p = players.find(x => x.key === detail.key);
        if (p) { p.alerts = detail.all ? 0 : Math.max(0, p.alerts - 1); paintPlayers(); }
      }
    });

    paintDashboard();
    paintPlayers();
    paintTesters();
  },

  update(changed) {
    const all = changed.has("all");
    if (all || changed.has("account")) {
      ensureLoaded();
      paintTools();
    }
    if (all || changed.has("site")) paintMaintenance();
  },

  hide() {
    clearTimeout(searchTimer);
  }
};
