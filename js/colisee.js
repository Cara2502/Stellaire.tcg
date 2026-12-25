// ============================================================
// Stellaire TCG — Le Colisée : l'Arène entre joueurs
// Base de données : supabase/mise-a-jour-3.5-arene.sql (fonctions arene_*).
//
//  - Chaque joueur a une équipe de défense (3 cartes). On attaque l'équipe d'un joueur de son
//    niveau, même s'il n'est pas là : le SERVEUR calcule le combat, l'écran le rejoue (js/fight.js).
//  - 5 combats par jour. Gagner donne des trophées, perdre en retire quelques-uns.
//  - 6 ligues ; une saison par mois, avec une récompense selon la ligue.
//  - Pas assez de joueurs : des dresseurs du jeu complètent la liste (portraits de img/arene/).
//
// Pages : home (l'adversaire), prep (ranger son équipe), rank (classement),
// def (équipe de défense), log (qui m'a attaqué, revanches).
// ============================================================

// Seuils : les mêmes que arene_ligue (SQL)
const CL_LEAGUES = [
  { id: "bronze", name: "Bronze", min: 0, col: ["#f0b98a", "#b8703c", "#6d3a1a"], reward: { rewardCoins: 300 } },
  { id: "argent", name: "Argent", min: 200, col: ["#ffffff", "#aeb8cc", "#5d6780"], reward: { rewardCoins: 600 } },
  { id: "or", name: "Or", min: 500, col: ["#fff0b8", "#f0bb47", "#8f5f10"], reward: { rewardCoins: 1000, rewardBoosters: 2 } },
  { id: "platine", name: "Platine", min: 900, col: ["#e6fffb", "#66d3c6", "#1f6f6b"], reward: { rewardCoins: 1000, rewardShinyPack: 1 } },
  { id: "diamant", name: "Diamant", min: 1400, col: ["#eaf6ff", "#6db4ff", "#2650a8"], reward: { rewardCoins: 1500, legend: 1 } },
  { id: "stellaire", name: "Stellaire", min: 2000, col: ["#ffe3fa", "#b18bff", "#4b2a9e"], reward: { rewardCoins: 3000, legend: 1, rewardShinyPack: 1 } }
];
const CL_FIGHTS = 5; // combats par jour (compté par le serveur)
const CL_FRESH_MS = 60000;

const cl = { data: null, at: 0, busy: false, error: "", rank: null };
let clPage = "home";
let clFoe = 0;        // adversaire affiché
let clTarget = null;  // adversaire qu'on prépare : { foe, combat } (combat : revanche)
let clDef = null;     // équipe de défense en cours de changement (clés des 3 cartes)

const clLeagueOf = t => CL_LEAGUES.reduce((k, l, i) => (t >= l.min ? i : k), 0);
const clCred = () => getActiveCloudCredentials();
const clTest = () => !!(DEMO_MODE || state.testProfile); // le site de test a sa propre arène
const clTeamPayload = cards => cards.slice(0, LINEUP_SIZE).map(c => ({ c: c.key, n: getCardLevel(c.key) }));
// Une équipe reçue du serveur → les cartes du jeu
const clCards = team => (team || []).map(e => {
  const c = cardKeyToCard(e.c);
  return c && Object.assign(c, { level: Math.min(MAX_CARD_LEVEL, Math.max(1, Number(e.n) || 1)) });
}).filter(Boolean);

const CL_CUP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v2h3v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13 15.900V18h4v3H7v-3h4v-2.100A6 6 0 0 1 7.600 13 5 5 0 0 1 3 8V5h3zm0 4H5v1a3 3 0 0 0 1.300 2.500A8 8 0 0 1 6 9zm12 0v2a8 8 0 0 1-.3 1.500A3 3 0 0 0 19 8V7z"/></svg>';
const CL_ICONS = {
  rank: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20v-8M12 20V5M19 20v-9"/></svg>',
  log: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.600-5.900L4 8.500M4 4v4.500h4.500"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'
};
// Retour, sur ordinateur (pas de barre du haut)
const clBack = () => `<button type="button" class="cl-ic cl-bk" data-cl="back" aria-label="Retour">${CL_ICONS.prev}</button>`;
const clCup = n => `<span class="cl-cup">${CL_CUP}${formatNumber(n)}</span>`;

// L'emblème d'une ligue (dessiné, coins coupés comme les cartes)
let clGrad = 0;
function clEmblem(i, size) {
  const [a, b, c] = CL_LEAGUES[i].col, id = `clg${++clGrad}`;
  return `<svg class="cl-emblem" width="${size}" height="${Math.round(size * 1.12)}" viewBox="0 0 100 112" role="img" aria-label="Ligue ${CL_LEAGUES[i].name}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><path d="M22 4H88L96 14V66L50 108L4 66V24Z" fill="url(#${id})"/><path d="M26 13H83L87 19V62L50 96L13 62V27Z" fill="${c}"/><path d="M26 13H83L87 19V62L50 96Z" opacity=".16"/><path d="M50 20L58 44L82 52L58 60L50 86L42 60L18 52L42 44Z" fill="url(#${id})"/><path d="M50 20L58 44L82 52L50 52ZM50 52L42 60L50 86ZM18 52L42 44L50 52Z" fill="#fff" opacity=".28"/></svg>`;
}

const clAvatar = (p, size) => (p.dresseur ? `<span class="cl-npc" style="width:${size}px;height:${size}px"><img src="img/arene/${p.dresseur}.webp" alt="" /></span>` : avatarHTML(p.avatar, size));

// Avancée dans la ligue, de 0 à 100
function clProgress(t) {
  const i = clLeagueOf(t), next = CL_LEAGUES[i + 1];
  return next ? Math.round(((t - CL_LEAGUES[i].min) / (next.min - CL_LEAGUES[i].min)) * 100) : 100;
}

// ============================================================
// Le serveur
// ============================================================
async function clCall(fn, args = {}) {
  const cred = clCred();
  if (!cred) return { status: "invite" };
  const r = await cloudCall(fn, Object.assign({ p_key: cred.key, p_hash: cred.hash, p_test: clTest() }, args));
  if (r.ok) return r.data;
  // Fonction pas encore installée dans la base : la sauvegarde en ligne, elle, marche toujours
  if (/could not find the function|does not exist/i.test(r.error || "")) { cloudState.available = true; return { status: "bientot" }; }
  return { status: "reseau" };
}

function clStore(d) {
  cl.data = d;
  cl.at = Date.now();
  cl.error = "";
  if (clFoe >= d.adversaires.length) clFoe = 0;
  updateNavDots();
}

// open : le joueur est dans l'arène (il y entre avec son équipe du moment). Sinon, on regarde
// seulement si quelque chose l'attend : ça n'inscrit personne.
async function clFetch(open, force) {
  if (cl.busy || !clCred()) return;
  if (!force && cl.data && Date.now() - cl.at < CL_FRESH_MS) return;
  cl.busy = true;
  try {
    if (open) await cloudPushSave(true); // le serveur lit les cartes dans la sauvegarde en ligne
    const d = await clCall("arene_etat", { p_equipe: open ? clTeamPayload(getLineup()) : null });
    if (d && d.status === "ok") clStore(d);
    else if (open) cl.error = (d && d.status) || "reseau";
  } finally {
    cl.busy = false;
  }
  if (isTabActive("battles") && arMode === "joueurs") {
    renderBattles();
    if (open) clSeasonReward();
  } else if (isTabActive("play")) renderPlayHub();
}

const clUnseen = () => (cl.data && clCred() ? cl.data.attaques.filter(a => !a.vu).length : 0);
const clNews = () => clUnseen() + (cl.data && clCred() && cl.data.recompenses.length ? 1 : 0);

// L'info de la ligne « Arène » dans Jouer (rien de neuf : null)
function clHubInfo() {
  if (!cl.data || !clCred()) return null;
  if (cl.data.recompenses.length) return ["Récompense de saison", true];
  const n = clUnseen();
  return n ? [`${n} attaque${n > 1 ? "s" : ""} reçue${n > 1 ? "s" : ""}`, true] : null;
}

// ============================================================
// Navigation
// ============================================================
// On arrive dans l'Arène
function clOpen() {
  clPage = "home";
  clTarget = null;
  arMode = clCred() ? "joueurs" : "dresseurs"; // sans compte : les dresseurs du jeu
  renderBattles();
  updateSegBars(); // le bouton retour redevient « Jouer »
  if (arMode === "joueurs") clFetch(true);
}

function clShow(page) {
  clPage = page;
  arSlot = -1;
  renderBattles();
  updateSegBars();
}

// Le bouton retour du haut : d'une page du Colisée, on revient à l'adversaire
document.addEventListener("click", e => {
  if (!e.target.closest("#ecBack") || !isTabActive("battles") || clPage === "home") return;
  e.stopPropagation();
  clGoBack();
}, true);
function clGoBack() {
  clShow(clPage === "prep" && clTarget && clTarget.combat ? "log" : "home"); // une revanche vient de la liste des attaques
}

// ============================================================
// Les écrans
// ============================================================
function renderColisee(root) {
  root.className = `ar cl is-${clPage}`;
  document.getElementById("clBg").dataset.page = clPage;
  arLine = clPage === "def" ? CL_DEF_LINE : AR_LINE;
  if (!cl.data || !clCred()) root.innerHTML = clWaitHTML();
  else if (clPage === "prep" && clTarget) root.innerHTML = clPrepHTML();
  else if (clPage === "rank") root.innerHTML = clRankHTML();
  else if (clPage === "def") root.innerHTML = clDefHTML();
  else if (clPage === "log") root.innerHTML = clLogHTML();
  else root.innerHTML = clHomeHTML();
  jFit(root);
}

// Pas encore de données : ça charge, ou il manque quelque chose
function clWaitHTML() {
  let msg = "", btn = "";
  if (!clCred()) [msg, btn] = ["Il faut un compte pour affronter les joueurs", '<button type="button" class="j-btn" data-cl="login">Se connecter</button>'];
  else if (cl.error === "equipe") [msg, btn] = getLineup().length < LINEUP_SIZE
    ? ["Il te faut 3 cartes pour entrer", '<button type="button" class="j-btn" data-cl="boosters">Ouvrir un booster</button>']
    : ["Ta sauvegarde n'est pas encore à jour", '<button type="button" class="j-btn" data-cl="retry">Réessayer</button>'];
  else if (cl.error === "bientot") msg = "Le Colisée ouvre bientôt";
  else if (cl.error === "denied") msg = "Reconnecte-toi avec ton mot de passe";
  else if (cl.error) [msg, btn] = ["Pas de connexion", '<button type="button" class="j-btn" data-cl="retry">Réessayer</button>'];
  const back = '<div class="cl-back"><img src="img/dos/stellaire.png" alt="" /></div>';
  return `${arModesHTML()}
    <div class="cl-mid"><div class="cl-fan${msg ? "" : " is-wait"}">${back.repeat(3)}</div>${msg ? `<p class="cl-msg">${msg}</p>` : ""}</div>
    <div class="cl-acts">${btn}</div><div class="cl-tries"></div>`;
}

function clHomeHTML() {
  const d = cl.data, foe = d.adversaires[clFoe], i = clLeagueOf(d.trophees), n = clUnseen();
  const cards = clCards(foe.equipe);
  // La plus forte devant, les deux autres derrière
  const order = cards.slice().sort((a, b) => getCardPower(a, a.level) - getCardPower(b, b.level));
  const stars = Array.from({ length: CL_FIGHTS }, (_, k) => `<svg class="${k < d.restants ? "on" : ""}" viewBox="0 0 24 24"><path d="M12 1l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/></svg>`).join("");
  return `${arModesHTML()}
    <div class="cl-top">
      <button type="button" class="cl-league" data-cl="leagues" aria-label="Voir les ligues">${clEmblem(i, 54)}<span><b>Ligue ${CL_LEAGUES[i].name}${clCup(d.trophees)}</b><i class="cl-bar"><s style="width:${clProgress(d.trophees)}%"></s></i></span></button>
      <button type="button" class="cl-ic" data-cl="rank" aria-label="Classement">${CL_ICONS.rank}</button>
    </div>
    <div class="cl-mid" id="clMid">
      <div class="cl-who">
        <button type="button" class="cl-ic" data-cl="prev" aria-label="Adversaire précédent">${CL_ICONS.prev}</button>
        <div class="cl-id">${clAvatar(foe, 52)}<span><b>${escapeHTML(foe.pseudo)}</b>${clCup(foe.trophees)}</span></div>
        <button type="button" class="cl-ic" data-cl="next" aria-label="Adversaire suivant">${CL_ICONS.next}</button>
      </div>
      <div class="cl-fan">${order.map(c => `<div>${arCard(c, c.level)}</div>`).join("")}</div>
    </div>
    <div class="cl-acts">
      <button type="button" class="j-sq cl-sq" data-cl="def" aria-label="Mon équipe de défense">${FT_ICONS.shield}</button>
      ${d.restants > 0 ? '<button type="button" class="j-btn" data-cl="prep">Combattre</button>' : '<button type="button" class="j-btn is-off" disabled>De retour demain</button>'}
      <button type="button" class="j-sq cl-sq" data-cl="log" aria-label="Attaques reçues${n ? ` : ${n} nouvelles` : ""}">${CL_ICONS.log}${n ? `<em>${n}</em>` : ""}</button>
    </div>
    <div class="cl-tries" role="img" aria-label="${d.restants} combats restants sur ${CL_FIGHTS}">${stars}</div>`;
}

// Ce que rapporte une victoire (même calcul que arene_attaquer)
const clWinGain = (foeT, meT) => Math.min(45, Math.max(15, 30 + Math.round((foeT - meT) / 15)));

function clPrepHTML() {
  const { foe } = clTarget, foes = clCards(foe.equipe), mine = getLineup();
  return `
    <div class="cl-head">${clBack()}${clAvatar(foe, 46)}<span class="cl-id-txt"><b>${escapeHTML(foe.pseudo)}</b>${clCup(foe.trophees)}</span><span class="j-pill is-gold cl-win">+${clWinGain(foe.trophees, cl.data.trophees)}${CL_CUP}</span></div>
    ${arFoesHTML(foes)}
    <div class="ar-vs"><i></i><b>VS</b><i></i></div>
    ${arMineHTML(mine, foes.map(c => c.dex))}
    ${arBenchHTML(mine)}
    ${arChanceHTML(mine, foes)}
    <div class="ar-acts">${cl.data.restants > 0
      ? `<button type="button" class="j-btn" data-cl="go">Combattre</button><button type="button" class="j-sq" data-cl="direct" aria-label="Résultat direct">${FT_ICONS.skip}</button>`
      : '<button type="button" class="j-btn is-off" disabled>De retour demain</button>'}</div>`;
}

// ---------- Équipe de défense ----------
const CL_DEF_LINE = {
  get: () => (clDef || []).map(cardKeyToCard).filter(Boolean),
  set(i, key) {
    const j = clDef.indexOf(key);
    if (j >= 0) [clDef[i], clDef[j]] = [clDef[j], clDef[i]];
    else clDef[i] = key;
  }
};

function clDefHTML() {
  const mine = CL_DEF_LINE.get();
  const same = cl.data.defense.map(e => e.c).join() === clDef.join();
  return `
    <div class="cl-head">${clBack()}<h1>Ta défense</h1></div>
    <div class="cl-mid">${arMineHTML(mine, [])}${arBenchHTML(mine)}</div>
    <div class="ar-acts"><button type="button" class="j-btn${same ? " is-off" : ""}" data-cl="saveDef"${same ? " disabled" : ""}>${same ? "Équipe en place" : "Enregistrer"}</button></div>`;
}

// ---------- Attaques reçues ----------
function clLogHTML() {
  const list = cl.data.attaques;
  const rows = list.map((a, k) => `<div class="cl-row">${avatarHTML(a.avatar, 42)}
      <span class="cl-row-txt"><b>${escapeHTML(a.pseudo)}</b><small>${a.perdu ? "T'a battu" : "Tu as tenu"} · ${timeAgo(a.le)}</small></span>
      ${a.revanche ? `<button type="button" class="cl-rev" data-cl="revenge" data-i="${k}">Revanche</button>` : `<span class="cl-delta ${a.gain < 0 ? "is-down" : "is-up"}">${a.gain > 0 ? "+" : ""}${a.gain}${CL_CUP}</span>`}</div>`).join("");
  return `<div class="cl-head">${clBack()}<h1>Attaques reçues</h1></div>
    ${list.length ? `<div class="cl-list">${rows}</div>` : `<div class="cl-mid"><p class="cl-msg">Personne ne t'a encore attaqué</p></div>`}`;
}

// ---------- Classement de la saison ----------
function clRankHTML() {
  const d = cl.data, r = cl.rank, days = Math.max(1, Math.ceil((Date.parse(d.fin) - Date.now()) / 86400000));
  const line = (p, cls = "") => `<div class="cl-row ${cls}"><em>${p.rang || "–"}</em>${avatarHTML(p.avatar, 38)}<b>${escapeHTML(p.pseudo)}</b><span class="cl-cup">${clEmblem(clLeagueOf(p.trophees), 17)}${formatNumber(p.trophees)}</span></div>`;
  let body = "";
  if (r) {
    const step = k => { const p = r.joueurs[k]; return p ? `<div class="is-${k + 1}">${avatarHTML(p.avatar, k ? 58 : 72)}<b>${escapeHTML(p.pseudo)}</b><span class="cl-cup">${clEmblem(clLeagueOf(p.trophees), 17)}${formatNumber(p.trophees)}</span><u>${k + 1}</u></div>` : `<div class="is-${k + 1} is-empty"><u>${k + 1}</u></div>`; };
    body = `<div class="cl-podium">${step(1)}${step(0)}${step(2)}</div><div class="cl-list">${r.joueurs.slice(3).map(p => line(p, p.moi ? "is-you" : "")).join("")}</div>`;
  }
  return `<div class="cl-head">${clBack()}${clEmblem(clLeagueOf(d.trophees), 38)}<h1>Ligue ${CL_LEAGUES[clLeagueOf(d.trophees)].name}</h1><small>Fin dans ${days} j</small></div>
    ${body || '<div class="cl-mid"></div>'}
    ${line({ rang: r && r.rang, avatar: state.profile.avatar, pseudo: state.activeAccount || "Toi", trophees: d.trophees }, "cl-me")}`;
}

async function clFetchRank() {
  const r = await clCall("arene_classement");
  if (r && r.status === "ok") cl.rank = r;
  if (isTabActive("battles") && clPage === "rank") renderBattles();
}

// ---------- Les 6 ligues ----------
function clRewardHTML(r) {
  return [r.rewardCoins ? `${FT_ICONS.coin}${formatNumber(r.rewardCoins)}` : "", r.rewardBoosters ? `${FT_ICONS.booster}×${r.rewardBoosters}` : "",
    r.rewardShinyPack ? `${FT_ICONS.shiny}×${r.rewardShinyPack}` : "", r.legend ? `${FT_ICONS.legend}×${r.legend}` : ""].filter(Boolean).map(x => `<span>${x}</span>`).join("");
}

function clLeaguesSheet() {
  const box = document.createElement("div"), me = clLeagueOf(cl.data.trophees);
  box.className = "cl-leagues";
  box.innerHTML = CL_LEAGUES.map((l, i) => `<div class="cl-lg${i === me ? " is-me" : ""}">${clEmblem(i, 38)}<span><b>${l.name}</b>${clCup(l.min)}</span><div>${clRewardHTML(l.reward)}</div></div>`).reverse().join("");
  openSheet({ title: "Récompenses de fin de saison", content: box });
}

// ============================================================
// Le combat
// ============================================================
let clFighting = false;
async function clFight(direct) {
  const mine = getLineup();
  if (clFighting || !clTarget) return;
  if (mine.length < LINEUP_SIZE) { showToast("Il te faut 3 Pokémon."); return; }
  clFighting = true;
  document.querySelectorAll('#arRoot [data-cl="go"], #arRoot [data-cl="direct"]').forEach(b => { b.disabled = true; });
  const { foe, combat } = clTarget;
  let r;
  try {
    await cloudPushSave(true); // les niveaux montés à l'instant comptent
    r = await clCall("arene_attaquer", { p_equipe: clTeamPayload(mine), p_cible: combat ? null : foe.id, p_combat: combat || null });
  } finally {
    clFighting = false;
  }
  if (!r || r.status !== "ok") {
    const msg = { limite: "Tes 5 combats du jour sont faits.", fini: "Cet adversaire n'est plus disponible.", equipe: "Ta sauvegarde n'est pas encore à jour, réessaie dans quelques secondes." }[r && r.status];
    showToast(msg || "Pas de connexion, réessaie.");
    if (r && (r.status === "limite" || r.status === "fini")) { clShow("home"); clFetch(true, true); } else renderBattles();
    return;
  }
  updateMissionProgress("m-9", 1);
  if (r.gagne) { state.stats.battlesWon += 1; updateMissionProgress("w-1", 1); }
  saveState();
  clStore(r.etat);
  clFoe = 0;
  const me = toFightMons(clCards(r.moi)), them = toFightMons(clCards(r.lui));
  playFight({ title: foe.pseudo, me, foe: them, result: clResult(r.combat, me, them), direct, bg: "img/arene/fond-champion.webp", onDone: res => clShowEnd(r, res) });
}

// Le combat calculé par le serveur, mis dans la forme attendue par l'écran (js/fight.js)
function clResult(combat, me, foe) {
  const end = { me: me.map(m => Object.assign({}, m)), foe: foe.map(m => Object.assign({}, m)) };
  const events = combat.events.map(ev => {
    if (ev.t !== "hit") return ev;
    const hit = end[ev.side === "me" ? "foe" : "me"][ev.di];
    hit.hp = ev.hp;
    if (ev.hp <= 0) end[ev.side][ev.ai].ko++;
    return Object.assign({}, ev, { move: (FIGHT_MOVES[ev.type] || FIGHT_MOVES.Normal)[ev.heavy ? 1 : 0] });
  });
  return { winner: combat.winner, events, me: end.me, foe: end.foe };
}

// Fin du combat : les trophées montent (ou descendent) sous l'emblème de la ligue
function clShowEnd(r, res) {
  const after = r.avant + r.gain, from = clLeagueOf(r.avant), to = clLeagueOf(after);
  const up = to > from, ko = list => list.filter(m => m.hp <= 0).length;
  ftShowResult({
    big: up ? `Ligue ${CL_LEAGUES[to].name}` : r.gagne ? "Victoire" : "Défaite",
    tone: r.gagne ? "win" : "lose",
    bg: "img/jouer/arene.webp",
    pills: `<span class="j-pill">${ko(res.foe)} – ${ko(res.me)}</span>`,
    hero: `<div class="cl-end${up ? " is-up" : ""}">${up ? '<i class="cl-rays"></i>' : ""}<div class="cl-end-em">${clEmblem(to, 150)}</div><b class="cl-end-n">${CL_CUP}<span id="clCount">${formatNumber(r.avant)}</span></b><i class="cl-bar"><s style="width:${up ? 0 : clProgress(r.avant)}%"></s></i></div>`,
    rewards: [
      { icon: CL_CUP, value: `${r.gain >= 0 ? "+" : ""}${r.gain}`, label: "trophées" },
      { icon: FT_ICONS.sword, value: `${cl.data.restants} / ${CL_FIGHTS}`, label: "combats" }
    ],
    button: { label: "Continuer", fn: () => { clTarget = null; if (isTabActive("battles")) clShow("home"); } }
  });
  const count = document.getElementById("clCount"), bar = document.querySelector("#fightOverlay .cl-bar s");
  const t0 = performance.now() + 450, ms = ftReduced() ? 1 : 900;
  requestAnimationFrame(function tick(t) {
    if (!count.isConnected) return;
    const k = Math.min(1, Math.max(0, (t - t0) / ms)), e = 1 - Math.pow(1 - k, 3);
    count.textContent = formatNumber(Math.round(r.avant + r.gain * e));
    if (k < 1) requestAnimationFrame(tick);
  });
  setTimeout(() => { if (bar.isConnected) bar.style.width = `${clProgress(after)}%`; }, 450);
  // Si l'écran est en pause (téléphone verrouillé), le bon chiffre est quand même posé
  setTimeout(() => { if (count.isConnected) count.textContent = formatNumber(after); }, 1700);
}

// ---------- Récompense de fin de saison ----------
let clRewarding = false;
function clSeasonReward() {
  if (!cl.data || !cl.data.recompenses.length || clRewarding || document.querySelector("#fightOverlay.open")) return;
  clRewarding = true;
  const best = Math.max(...cl.data.recompenses), l = CL_LEAGUES[best];
  ftShowResult({
    big: "Saison terminée",
    bg: "img/jouer/classement.webp",
    hero: `<div class="cl-end is-up"><i class="cl-rays"></i><div class="cl-end-em">${clEmblem(best, 160)}</div><b class="cl-end-n">Ligue ${l.name}</b></div>`,
    extra: `<div class="cl-gifts">${cl.data.recompenses.map(k => clRewardHTML(CL_LEAGUES[k].reward)).join("")}</div>`,
    button: { label: "Récupérer", fn: clClaim }
  });
}

async function clClaim() {
  const r = await clCall("arene_recompense");
  clRewarding = false;
  if (r && (r.status === "ok" || r.status === "deja")) cl.data.recompenses = [];
  if (!r || r.status !== "ok") { if (!r || r.status !== "deja") showToast("Pas de connexion, réessaie."); return; }
  r.ligues.forEach(k => {
    const w = CL_LEAGUES[k].reward;
    giveReward(w);
    if (w.legend) addPacks("legend", w.legend);
  });
  saveState();
  renderAll();
  updateNavDots();
  showToast("Récompense de saison reçue !");
}

// ============================================================
// Les boutons
// ============================================================
function clSwipe(d) {
  const n = cl.data.adversaires.length;
  clFoe = (clFoe + d + n) % n;
  renderBattles();
  const mid = document.getElementById("clMid");
  if (mid && !ftReduced()) mid.animate([{ transform: `translate3d(${d * 34}px, 0, 0)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" });
}

document.getElementById("arRoot").addEventListener("click", async e => {
  const b = e.target.closest("[data-cl]");
  if (!b || b.disabled) return;
  const act = b.dataset.cl;
  if (act === "login") document.getElementById("openAccountModalBtn").click();
  else if (act === "boosters") switchTab("boosters");
  else if (act === "retry") { cl.error = ""; renderBattles(); clFetch(true, true); }
  else if (act === "back") clGoBack();
  else if (act === "leagues") clLeaguesSheet();
  else if (act === "prev" || act === "next") clSwipe(act === "next" ? 1 : -1);
  else if (act === "prep") { clTarget = { foe: cl.data.adversaires[clFoe], combat: null }; clShow("prep"); }
  else if (act === "go" || act === "direct") clFight(act === "direct");
  else if (act === "rank") { clShow("rank"); clFetchRank(); }
  else if (act === "def") { clDef = cl.data.defense.map(x => x.c); clShow("def"); }
  else if (act === "saveDef") {
    b.disabled = true;
    await cloudPushSave(true);
    const r = await clCall("arene_defense", { p_equipe: clTeamPayload(CL_DEF_LINE.get()) });
    if (r && r.status === "ok") { clStore(r); showToast("Ton équipe défend l'arène !"); clShow("home"); }
    else { b.disabled = false; showToast(r && r.status === "equipe" ? "Ta sauvegarde n'est pas encore à jour, réessaie dans quelques secondes." : "Pas de connexion, réessaie."); }
  } else if (act === "log") {
    clShow("log");
    if (clUnseen()) { cl.data.attaques.forEach(a => { a.vu = true; }); updateNavDots(); clCall("arene_vu"); }
  } else if (act === "revenge") {
    const a = cl.data.attaques[Number(b.dataset.i)];
    clTarget = { foe: a, combat: a.id };
    clShow("prep");
  }
});

// Glisser d'un adversaire à l'autre
(() => {
  let x0 = null, y0 = 0;
  const root = document.getElementById("arRoot");
  root.addEventListener("touchstart", e => {
    x0 = arMode === "joueurs" && clPage === "home" && cl.data && e.target.closest("#clMid") ? e.touches[0].clientX : null;
    y0 = e.touches[0].clientY;
  }, { passive: true });
  root.addEventListener("touchend", e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) clSwipe(dx < 0 ? 1 : -1);
  }, { passive: true });
})();

// Quelqu'un m'a attaqué ? (pastille de Jouer) Regardé au lancement puis de temps en temps
setTimeout(() => clFetch(false), 6000);
setInterval(() => { if (!document.hidden) clFetch(false); }, 300000);
