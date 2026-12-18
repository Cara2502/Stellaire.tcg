// ============================================================
// Stellaire TCG — Amis et échanges de cartes
// Fonctions Supabase de la mise à jour 3.0 (ami_*, echange_*, social_etat).
//
// Règles :
//  - il faut un compte en ligne (pas en invité) ;
//  - on n'échange que des DOUBLONS : chacun garde toujours au moins un
//    exemplaire de chaque carte ;
//  - la carte proposée est mise de côté dès l'envoi ; si l'ami refuse,
//    annule ou ne répond pas en 7 jours, elle revient automatiquement.
//  - Site de test : échanges marqués « test », séparés du vrai site.
// ============================================================

const social = { data: null, at: 0, busy: false };
const SOCIAL_FRESH_MS = 30000;

function socialCred() {
  return getActiveCloudCredentials();
}

function socialNeedsAccount() {
  return !socialCred();
}

// Nombre de choses qui attendent le joueur (pastille rouge de l'onglet Amis)
function socialPendingCount() {
  const d = social.data;
  if (!d) return 0;
  // + les enchères du Marché où quelqu'un t'a dépassé
  const outbid = typeof marche !== "undefined" && marche.data ? marche.data.ventes.filter(v => v.j_ai && !v.en_tete && !v.moi).length : 0;
  const unread = typeof msgUnread === "function" ? msgUnread() : 0; // + les messages non lus
  const gifts = typeof parrainReadyCount === "function" ? parrainReadyCount() : 0; // + les Boosters Shiny de parrainage
  return d.recues.length + d.echanges.filter(e => !e.moi_de && e.statut === "attente").length + outbid + unread + gifts;
}

async function fetchSocial(force) {
  const cred = socialCred();
  if (!cred || social.busy) return;
  if (!force && social.data && Date.now() - social.at < SOCIAL_FRESH_MS) return;
  social.busy = true;
  try {
    const r = await cloudCall("social_etat", { p_key: cred.key, p_hash: cred.hash, p_test: DEMO_MODE });
    if (r.ok && r.data && r.data.status === "ok") {
      social.data = {
        amis: Array.isArray(r.data.amis) ? r.data.amis : [],
        recues: Array.isArray(r.data.recues) ? r.data.recues : [],
        envoyees: Array.isArray(r.data.envoyees) ? r.data.envoyees : [],
        echanges: Array.isArray(r.data.echanges) ? r.data.echanges : []
      };
      social.at = Date.now();
      await collectTradeResults(cred);
      if (typeof marcheCollect === "function") await marcheCollect(); // pièces remboursées, ventes conclues
      if (typeof fetchMessages === "function") fetchMessages(force); // pastille des messages non lus
    }
  } finally {
    social.busy = false;
  }
  if (isTabActive("friends")) renderFriends();
  updateNavDots();
}

// ---------- Cartes : petits outils ----------
function socialCardLabel(key) {
  const c = cardKeyToCard(key);
  return c ? `${c.dex.name}${c.shiny ? " ✨" : ""}` : key;
}

function socialAdjustCard(key, delta) {
  const n = (Number(state.collection[key]) || 0) + delta;
  if (n > 0) state.collection[key] = n;
  else { delete state.collection[key]; delete state.cardLevels[key]; }
}

function socialTile(key, count, extra = "") {
  const c = cardKeyToCard(key);
  if (!c) return "";
  return `<button type="button" class="sc-tile${c.shiny ? " is-shiny" : ""}" data-key="${key}" style="--rc:${COLL_RARITY_COLORS[c.rarity] || "#b8bfd8"}" ${extra}>
    <img src="${getSmallSprite(c.dex.id, c.shiny)}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${getSpriteUrl(c.dex.id, c.shiny)}'" />
    <span class="sc-name">${escapeHTML(c.dex.name)}${c.shiny ? " ✨" : ""}</span>
    <span class="sc-rar">${escapeHTML(c.rarity)}</span>
    ${count > 1 ? `<b class="sc-count">×${count}</b>` : ""}
  </button>`;
}

// ---------- Résultats des échanges que J'AI proposés ----------
async function collectTradeResults(cred) {
  const done = social.data.echanges.filter(e => e.moi_de && e.statut !== "attente" && !e.recu);
  let changed = false;
  for (const e of done) {
    const r = await cloudCall("echange_recu", { p_key: cred.key, p_hash: cred.hash, p_id: Number(e.id) });
    if (!r.ok || r.data === "deja" || r.data === "denied") continue;
    e.recu = true;
    changed = true;
    if (r.data === "accepte") {
      socialAdjustCard(e.demande, 1);
      showToast(`🎉 ${tradeWho(e, "vers")} a accepté l'échange : tu reçois ${socialCardLabel(e.demande)} !`);
    } else {
      socialAdjustCard(e.donne, 1); // la carte mise de côté revient
      const why = r.data === "refuse" ? `${tradeWho(e, "vers")} a refusé l'échange` : r.data === "expire" ? "Échange sans réponse depuis 7 jours" : "Échange annulé";
      showToast(`${why} : ${socialCardLabel(e.donne)} est revenue dans ton classeur.`);
    }
  }
  if (changed) { saveState(); renderAll(); }
}

// ============================================================
// Onglet « Amis » : le salon
//  - en haut, tes amis en ronds (vert = joue en ce moment,
//    or = il t'attend : échange proposé) ; le « + » pour en ajouter ;
//  - « Pour toi » : les échanges reçus en grand, avec les vraies
//    cartes, puis les demandes d'amis ;
//  - « Récemment » : tes propositions en attente et les derniers échanges.
// ============================================================
const FR_IC = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
  chat: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
  trash: '<path d="M4 7h16M9.5 7V4h5v3M6 7l1 13h10l1-13"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  gift: '<rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M2.5 9h19v-3.5h-19zM12 5.5V20.5M12 5.5C10.5 2.5 6.5 2.5 7 5c.3 1 2.5.5 5 .5zM12 5.5c1.5-3 5.5-3 5-.5-.3 1-2.5.5-5 .5z"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>'
};
function frIc(name, cls = "fr-ic") {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${FR_IC[name]}</svg>`;
}

function socialIsOnline(iso) {
  return !!iso && Date.now() - new Date(iso).getTime() < 15 * 60000;
}

// Pseudo affiché d'un échange (« de » / « vers » peuvent être des clés en minuscules)
function tradeWho(e, side) {
  return e[side + "_pseudo"] || e[side];
}

function socialFriend(name) {
  const d = social.data;
  const k = String(name || "").toLowerCase();
  return d ? d.amis.find(a => a.pseudo.toLowerCase() === k || a.pseudo_key === k) : null;
}

// Petite vignette ronde d'une carte (sprite + couleur de rareté)
function socialThumb(key) {
  const c = cardKeyToCard(key);
  if (!c) return "";
  return `<span class="fr-th" style="--rc:${COLL_RARITY_COLORS[c.rarity] || "#b8bfd8"}"><img src="${getSmallSprite(c.dex.id, c.shiny)}" alt="" loading="lazy" decoding="async" /></span>`;
}

function renderFriends() {
  const root = document.getElementById("friendsRoot");
  if (!root) return;
  root.classList.remove("is-split"); // Messages en deux colonnes (ordinateur) : remis par renderMessages
  root.dataset.view = socialNeedsAccount() ? "" : socialView;
  if (socialNeedsAccount()) {
    root.innerHTML = `
      <div class="fr-empty">
        <span class="fr-empty-ic">${frIc("people", "")}</span>
        <b>Joue avec tes amis</b>
        <p>Connecte-toi pour ajouter des amis, voir leur classeur et échanger tes doublons.</p>
        <button type="button" class="st-done" id="scLogin">Me connecter</button>
      </div>`;
    root.querySelector("#scLogin").addEventListener("click", () => {
      document.getElementById("openAccountModalBtn").click();
    });
    return;
  }
  const d = social.data;
  if (!d) {
    root.innerHTML = '<p class="fr-loading">Chargement de tes amis…</p>';
    fetchSocial(true);
    return;
  }
  if (socialView === "marche") { renderMarche(root); return; }
  if (socialView === "messages") { renderMessages(root); return; }
  const incoming = d.echanges.filter(e => !e.moi_de && e.statut === "attente");
  const outgoing = d.echanges.filter(e => e.moi_de && e.statut === "attente");
  const finished = d.echanges.filter(e => e.statut !== "attente").slice(0, 8);
  const waiting = new Set(incoming.map(e => String(tradeWho(e, "de")).toLowerCase()));

  // Rangée d'amis : ceux qui t'attendent, puis ceux qui jouent, puis les plus récemment vus
  const rank = a => (waiting.has(a.pseudo.toLowerCase()) || waiting.has(a.pseudo_key) ? 0 : socialIsOnline(a.vu) ? 1 : 2);
  const friends = d.amis.slice().sort((a, b) => rank(a) - rank(b) || new Date(b.vu || 0) - new Date(a.vu || 0));
  const strip = `<div class="fr-strip">
    <button type="button" class="fr-story" data-add-friend>
      <span class="fr-ring fr-ring-add">${frIc("plus")}${d.envoyees.length ? `<i class="fr-badge">${d.envoyees.length}</i>` : ""}</span><b>Ajouter</b>
    </button>
    <button type="button" class="fr-story" data-invite>
      <span class="fr-ring fr-ring-invite">${frIc("gift")}${typeof parrainReadyCount === "function" && parrainReadyCount() ? `<i class="fr-badge is-gold">${parrainReadyCount()}</i>` : ""}</span><b>Inviter</b>
    </button>
    ${friends.map(a => {
      const r = rank(a);
      return `<button type="button" class="fr-story" data-friend="${escapeHTML(a.pseudo)}">
        <span class="fr-ring${r === 0 ? " is-new" : r === 1 ? " is-on" : ""}">${avatarHTML(a.avatar, 56)}</span><b>${escapeHTML(a.pseudo)}</b>
      </button>`;
    }).join("")}
  </div>`;

  const forYou = incoming.length + d.recues.length;
  const feed = forYou ? incoming.map(tradePostHTML).join("") + d.recues.map(r => `
    <div class="fr-post fr-req">
      ${avatarHTML(r.avatar, 44)}
      <span class="fr-main"><b>${escapeHTML(r.pseudo)}</b><small>veut devenir ton ami</small></span>
      <button type="button" class="fr-round" data-refuse="${escapeHTML(r.pseudo)}" aria-label="Refuser">${frIc("x")}</button>
      <button type="button" class="fr-round is-gold" data-accept="${escapeHTML(r.pseudo)}" aria-label="Accepter">${frIc("check")}</button>
    </div>`).join("")
    : `<div class="fr-post fr-calm"><b>Rien de neuf pour l'instant</b><small>${d.amis.length ? "Touche un ami en haut pour lui proposer un échange." : "Touche le + pour ajouter ton premier ami."}</small></div>`;

  const recent = outgoing.map(e => `
      <div class="st-row fr-line">
        <span class="fr-pair">${socialThumb(e.donne)}${socialThumb(e.demande)}</span>
        <span class="fr-main"><b>${escapeHTML(tradeWho(e, "vers"))}</b><small>Proposé · en attente</small></span>
        <button type="button" class="fr-link" data-trade-cancel="${Number(e.id)}">Annuler</button>
      </div>`).join("") + finished.map(e => {
    const other = e.moi_de ? tradeWho(e, "vers") : tradeWho(e, "de");
    const gave = e.moi_de ? e.donne : e.demande;
    const got = e.moi_de ? e.demande : e.donne;
    const [label, cls] = { accepte: ["Fait", " is-ok"], refuse: ["Refusé", ""], annule: ["Annulé", ""], expire: ["Expiré", ""] }[e.statut] || [e.statut, ""];
    return `<div class="st-row fr-line">
        <span class="fr-pair">${socialThumb(gave)}${socialThumb(got)}</span>
        <span class="fr-main"><b>${escapeHTML(other)}</b><small>${escapeHTML(socialCardLabel(gave))} contre ${escapeHTML(socialCardLabel(got))}</small></span>
        <em class="st-val${cls}">${label}</em>
      </div>`;
  }).join("");

  root.innerHTML = `${socialTabsHTML()}${strip}
    <p class="fr-cap"><span>Pour toi</span>${forYou ? `<span>${forYou}</span>` : ""}</p>
    ${feed}
    ${recent ? `<p class="fr-cap"><span>Récemment</span></p><div class="st-group">${recent}</div>` : ""}`;

  // Les vraies cartes des échanges reçus
  root.querySelectorAll("[data-card]").forEach(slot => {
    const c = cardKeyToCard(slot.dataset.card);
    if (c) slot.prepend(buildCardElement(c, { ownedCount: 1, noClick: true }));
  });

  bindSocialTabs(root);
  root.querySelector("[data-add-friend]").addEventListener("click", openAddFriend);
  root.querySelector("[data-invite]").addEventListener("click", openParrainage);
  root.querySelectorAll("[data-accept]").forEach(b => b.addEventListener("click", () => answerFriend(b, b.dataset.accept, true)));
  root.querySelectorAll("[data-refuse]").forEach(b => b.addEventListener("click", () => answerFriend(b, b.dataset.refuse, false)));
  root.querySelectorAll("[data-friend]").forEach(b => b.addEventListener("click", () => openFriend(b.dataset.friend)));
  root.querySelectorAll("[data-trade-ok]").forEach(b => b.addEventListener("click", () => answerTrade(b, Number(b.dataset.tradeOk), true)));
  root.querySelectorAll("[data-trade-no]").forEach(b => b.addEventListener("click", () => answerTrade(b, Number(b.dataset.tradeNo), false)));
  root.querySelectorAll("[data-trade-cancel]").forEach(b => b.addEventListener("click", () => cancelTrade(b, Number(b.dataset.tradeCancel))));
}

// Un échange reçu, en grand : qui, son petit mot, les 2 cartes, Refuser / Accepter
function tradePostHTML(e) {
  const who = tradeWho(e, "de");
  const f = socialFriend(who);
  const have = Number(state.collection[e.demande]) || 0;
  const canAccept = have >= 2;
  const isNew = !(Number(state.collection[e.donne]) > 0);
  return `<article class="fr-post">
    <header class="fr-post-h">
      <button type="button" class="fr-who${f && socialIsOnline(f.vu) ? " is-on" : ""}" data-friend="${escapeHTML(f ? f.pseudo : who)}">${avatarHTML(f ? f.avatar : null, 38)}</button>
      <span class="fr-main"><b>${escapeHTML(who)} te propose un échange</b><small>${e.le ? timeAgo(e.le) : ""}</small></span>
    </header>
    ${e.message ? `<p class="fr-bubble">${escapeHTML(e.message)}</p>` : ""}
    <div class="fr-duo">
      <figure data-card="${escapeHTML(e.demande)}"><figcaption>Tu donnes</figcaption></figure>
      <span class="fr-swap">${frIc("swap")}</span>
      <figure data-card="${escapeHTML(e.donne)}">${isNew ? '<i class="fr-new">Nouvelle !</i>' : ""}<figcaption>Tu reçois</figcaption></figure>
    </div>
    ${canAccept ? "" : '<p class="fr-warn">Il te faut un doublon de ta carte pour accepter.</p>'}
    <div class="fr-btns">
      <button type="button" class="fr-btn" data-trade-no="${Number(e.id)}">Refuser</button>
      <button type="button" class="fr-btn is-gold" data-trade-ok="${Number(e.id)}"${canAccept ? "" : " disabled"}>Accepter</button>
    </div>
  </article>`;
}

// Le « + » : ajouter un ami (et revoir les demandes envoyées)
function openAddFriend() {
  const d = social.data;
  const box = document.createElement("div");
  box.className = "fr-sheet";
  box.innerHTML = `
    <form class="fr-addform">
      <label class="fr-field">${frIc("user")}<input type="text" maxlength="24" placeholder="Pseudo de ton ami" autocomplete="off" autocapitalize="off" enterkeyhint="send" /></label>
      <button type="submit" class="st-done">Envoyer la demande</button>
    </form>
    <p class="fr-tip">Tu peux aussi toucher un joueur dans le Classement.</p>
    ${d && d.envoyees.length ? `<p class="fr-cap"><span>Demandes envoyées</span><span>${d.envoyees.length}</span></p>
      <div class="st-group">${d.envoyees.map(r => `
        <div class="st-row fr-line">${avatarHTML(r.avatar || null, 36)}
          <span class="fr-main"><b>${escapeHTML(r.pseudo)}</b><small>en attente de réponse</small></span>
          <button type="button" class="fr-link" data-unsend="${escapeHTML(r.pseudo)}">Annuler</button></div>`).join("")}</div>` : ""}`;
  const close = openSheet({ title: "Ajouter un ami", content: box });
  const input = box.querySelector("input");
  box.querySelector("form").addEventListener("submit", e => {
    e.preventDefault();
    addFriend(input.value, close);
  });
  box.querySelectorAll("[data-unsend]").forEach(b => b.addEventListener("click", () => {
    b.disabled = true;
    b.closest(".fr-line").remove();
    removeFriend(b.dataset.unsend, true);
  }));
}

// ---------- Amis : actions ----------
async function addFriend(pseudo, onDone) {
  const cred = socialCred();
  const name = String(pseudo || "").trim();
  if (!cred) { showToast("Connecte-toi pour ajouter des amis."); return; }
  if (!name) { showToast("Écris le pseudo de ton ami."); return; }
  const r = await cloudCall("ami_demander", { p_key: cred.key, p_hash: cred.hash, p_cible: name });
  const msg = {
    ok: `Demande envoyée à ${name} !`, accepte: `🎉 ${name} et toi êtes maintenant amis !`,
    deja: `${name} est déjà ton ami.`, soi: "C'est toi ! 😄", introuvable: `Aucun joueur « ${name} ».`,
    limite: "Tu as atteint la limite (100 amis, 30 demandes en attente)."
  }[r.ok ? r.data : ""] || "Impossible pour l'instant, réessaie.";
  showToast(msg);
  if (r.ok && (r.data === "ok" || r.data === "accepte")) { if (onDone) onDone(); fetchSocial(true); }
}

async function answerFriend(btn, pseudo, ok) {
  const cred = socialCred();
  if (!cred) return;
  btn.disabled = true;
  const r = await cloudCall("ami_repondre", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo, p_ok: ok });
  if (r.ok && r.data === "ok") showToast(ok ? `🎉 ${pseudo} est maintenant ton ami !` : "Demande refusée.");
  fetchSocial(true);
}

async function removeFriend(pseudo, onlyRequest) {
  const cred = socialCred();
  if (!cred) return false;
  if (!onlyRequest && !(await askConfirm(`Retirer ${pseudo} de tes amis ? Vos échanges en attente seront annulés.`, { confirmLabel: "Retirer", danger: true }))) return false;
  const r = await cloudCall("ami_retirer", { p_key: cred.key, p_hash: cred.hash, p_cible: pseudo });
  if (r.ok && r.data === "ok") showToast(onlyRequest ? "Demande annulée." : `${pseudo} a été retiré de tes amis.`);
  fetchSocial(true);
  return true;
}

// ---------- Fiche d'un ami ----------
function openFriend(pseudo) {
  const a = socialFriend(pseudo);
  if (!a) return;
  const box = document.createElement("div");
  box.className = "fr-sheet";
  box.innerHTML = `
    <div class="fr-id">${avatarHTML(a.avatar, 84)}
      <h3>${escapeHTML(a.pseudo)}</h3>
      <small>${escapeHTML(a.titre || DEFAULT_TITLE)}</small>
      ${a.vu ? `<small class="${socialIsOnline(a.vu) ? "is-on" : ""}">${socialIsOnline(a.vu) ? "● Joue en ce moment" : `Vu ${timeAgo(a.vu)}`}</small>` : ""}
    </div>
    <div class="fr-nums">
      <div><b>${formatNumber(Number(a.cartes) || 0)}</b><span>cartes</span></div>
      <div><b>${formatNumber(Number(a.shinys) || 0)}</b><span>Shiny</span></div>
      <div><b class="is-gold" data-missing>…</b><span>que tu n'as pas</span></div>
    </div>
    <button type="button" class="st-done fr-go" data-act="trade">${frIc("swap")}Proposer un échange</button>
    <div class="st-group">
      <button type="button" class="st-row" data-act="chat">${frIc("chat", "st-ic")}<span class="st-label">Envoyer un message</span><em class="st-val"></em><svg class="st-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
      <button type="button" class="st-row" data-act="binder">${frIc("book", "st-ic")}<span class="st-label">Voir son classeur</span><em class="st-val"></em><svg class="st-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
      <button type="button" class="st-row fr-danger" data-act="remove">${frIc("trash", "st-ic")}<span class="st-label">Retirer des amis</span></button>
    </div>`;
  const close = openSheet({ content: box });
  box.querySelector('[data-act="trade"]').addEventListener("click", () => { close(); openTradeComposer(a.pseudo); });
  box.querySelector('[data-act="chat"]').addEventListener("click", () => { close(); openChat(a.pseudo); });
  box.querySelector('[data-act="binder"]').addEventListener("click", () => { close(); openFriendBinder(a.pseudo); });
  box.querySelector('[data-act="remove"]').addEventListener("click", async () => { if (await removeFriend(a.pseudo)) close(); });
  // Combien de ses cartes te manquent (chargé à part, la fiche s'ouvre tout de suite)
  loadFriendCollection(a.pseudo).then(col => {
    const el = box.querySelector("[data-missing]");
    if (el) el.textContent = col ? formatNumber(Object.keys(col).filter(k => !(state.collection[k] > 0)).length) : "–";
  });
}

async function loadFriendCollection(pseudo) {
  const cred = socialCred();
  if (!cred) return null;
  const r = await cloudCall("ami_classeur", { p_key: cred.key, p_hash: cred.hash, p_ami: pseudo });
  if (!r.ok || !r.data || r.data.status !== "ok") return null;
  const col = r.data.collection && typeof r.data.collection === "object" ? r.data.collection : {};
  const out = {};
  for (const [k, v] of Object.entries(col)) {
    const n = Number(v) || 0;
    if (n > 0 && isValidCardKey(k)) out[k] = Math.min(n, 9999);
  }
  return out;
}

// Par numéro, la version normale avant la Shiny (« 25_N » avant « 25_S »)
function sortCardKeys(keys) {
  return keys.sort((a, b) => (parseInt(a, 10) - parseInt(b, 10)) || (a.endsWith("_S") - b.endsWith("_S")));
}

// Grille filtrable de cartes (classeur d'un ami, choix pour un échange)
function mountCardGrid(host, collection, { onlyDupes, onPick, emptyText, highlight }) {
  host.innerHTML = `
    <label class="search-field sc-search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input type="search" placeholder="Nom ou numéro…" autocomplete="off" />
    </label>
    <div class="sc-grid"></div>
    <p class="panel-desc sc-grid-more" hidden></p>`;
  const grid = host.querySelector(".sc-grid");
  const more = host.querySelector(".sc-grid-more");
  const all = sortCardKeys(Object.keys(collection).filter(k => collection[k] >= (onlyDupes ? 2 : 1) && cardKeyToCard(k)));
  // Nom en minuscules de chaque carte, calculé une seule fois (et pas à chaque lettre tapée)
  const names = new Map(all.map(k => [k, cardKeyToCard(k).dex.name.toLowerCase()]));
  const draw = q => {
    const t = q.trim().toLowerCase();
    const num = t.replace(/^#?0*/, "");
    const list = t ? all.filter(k => names.get(k).includes(t) || String(parseInt(k, 10)) === num) : all;
    const shown = list.slice(0, 150);
    grid.innerHTML = shown.length ? shown.map(k => socialTile(k, collection[k], highlight && highlight(k) ? 'data-mark="1"' : "")).join("") : `<p class="panel-desc">${emptyText}</p>`;
    more.hidden = list.length <= shown.length;
    more.textContent = `+ ${list.length - shown.length} autres : affine ta recherche.`;
  };
  host.querySelector("input").addEventListener("input", e => draw(e.target.value));
  if (onPick) grid.addEventListener("click", e => { const b = e.target.closest(".sc-tile"); if (b) onPick(b.dataset.key); });
  draw("");
}

async function openFriendBinder(pseudo) {
  const box = document.createElement("div");
  box.className = "sc-sheet";
  box.innerHTML = `<h3 class="sc-sheet-title">Classeur de ${escapeHTML(pseudo)}</h3><div class="sc-grid-host"><p class="panel-desc">Chargement…</p></div>`;
  openSheet({ content: box });
  const col = await loadFriendCollection(pseudo);
  const host = box.querySelector(".sc-grid-host");
  if (!col) { host.innerHTML = '<p class="panel-desc">Impossible de charger son classeur.</p>'; return; }
  const n = Object.keys(col).length;
  box.querySelector(".sc-sheet-title").insertAdjacentHTML("afterend",
    `<p class="panel-desc">${n} cartes différentes. <span class="sc-mark-legend">Bordure dorée</span> = tu ne l'as pas encore.</p>`);
  mountCardGrid(host, col, { onlyDupes: false, emptyText: "Aucune carte.", highlight: k => !(state.collection[k] > 0) });
}

// ---------- Proposer un échange ----------
async function openTradeComposer(pseudo) {
  const box = document.createElement("div");
  box.className = "sc-sheet";
  box.innerHTML = `<h3 class="sc-sheet-title">Échange avec ${escapeHTML(pseudo)}</h3><div class="sc-step"><p class="panel-desc">Chargement de son classeur…</p></div>`;
  const close = openSheet({ content: box });
  const theirs = await loadFriendCollection(pseudo);
  const step = box.querySelector(".sc-step");
  if (!theirs) { step.innerHTML = '<p class="panel-desc">Impossible de charger son classeur.</p>'; return; }
  const pick = { want: null, give: null };

  const stepWant = () => {
    step.innerHTML = `<p class="sc-step-title"><b>1</b> Choisis la carte que tu veux <small>(ses doublons)</small></p><div class="sc-grid-host"></div>`;
    mountCardGrid(step.querySelector(".sc-grid-host"), theirs, {
      onlyDupes: true, emptyText: `${pseudo} n'a pas encore de doublons à échanger.`,
      highlight: k => !(state.collection[k] > 0),
      onPick: k => { pick.want = k; stepGive(); }
    });
  };
  const stepGive = () => {
    step.innerHTML = `<p class="sc-step-title"><b>2</b> Choisis ce que tu donnes <small>(tes doublons)</small></p>
      <button type="button" class="sc-back">‹ Changer la carte voulue (${escapeHTML(socialCardLabel(pick.want))})</button>
      <div class="sc-grid-host"></div>`;
    step.querySelector(".sc-back").addEventListener("click", stepWant);
    mountCardGrid(step.querySelector(".sc-grid-host"), state.collection, {
      onlyDupes: true, emptyText: "Tu n'as pas encore de doublons à échanger.",
      highlight: k => !(theirs[k] > 0),
      onPick: k => { pick.give = k; stepConfirm(); }
    });
  };
  const stepConfirm = () => {
    step.innerHTML = `<p class="sc-step-title"><b>3</b> Vérifie et envoie</p>
      <div class="sc-trade-cards big">
        <div><small>Tu donnes</small><div class="sc-big" data-k="give"></div></div>
        <span class="sc-trade-arrow">⇄</span>
        <div><small>Tu reçois</small><div class="sc-big" data-k="want"></div></div>
      </div>
      <input type="text" class="input-control" maxlength="120" placeholder="Petit message (facultatif)" />
      <p class="panel-desc">Ta carte est mise de côté jusqu'à sa réponse. S'il refuse (ou ne répond pas en 7 jours), elle revient.</p>
      <button type="button" class="btn-primary btn-block" data-send>Envoyer la proposition</button>
      <button type="button" class="btn-ghost btn-block" data-redo>Recommencer</button>`;
    for (const [slot, key] of [["give", pick.give], ["want", pick.want]]) {
      const c = cardKeyToCard(key);
      step.querySelector(`[data-k="${slot}"]`).appendChild(buildCardElement(c, { ownedCount: 1, noClick: true }));
    }
    step.querySelector("[data-redo]").addEventListener("click", stepWant);
    step.querySelector("[data-send]").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!(state.collection[pick.give] >= 2)) { showToast("Tu n'as plus de doublon de cette carte."); return; }
      const cred = socialCred();
      if (!cred) return;
      btn.disabled = true;
      const r = await cloudCall("echange_proposer", {
        p_key: cred.key, p_hash: cred.hash, p_ami: pseudo, p_donne: pick.give, p_demande: pick.want,
        p_message: step.querySelector("input").value, p_test: DEMO_MODE
      });
      const status = r.ok && r.data ? r.data.status : null;
      if (status === "ok") {
        socialAdjustCard(pick.give, -1); // mise de côté
        saveState();
        renderAll();
        showToast(`Proposition envoyée à ${pseudo} !`);
        close();
        fetchSocial(true);
      } else {
        btn.disabled = false;
        showToast(status === "limite" ? "Tu as déjà 10 échanges en attente." : status === "pas_ami" ? "Vous n'êtes plus amis." : "Envoi impossible, réessaie.");
      }
    });
  };
  stepWant();
}

async function answerTrade(btn, id, ok) {
  const cred = socialCred();
  const e = social.data && social.data.echanges.find(x => Number(x.id) === id);
  if (!cred || !e) return;
  if (ok && !(state.collection[e.demande] >= 2)) { showToast("Il te faut un doublon de cette carte pour accepter."); return; }
  btn.disabled = true;
  const r = await cloudCall("echange_repondre", { p_key: cred.key, p_hash: cred.hash, p_id: id, p_ok: ok });
  if (r.ok && r.data === "ok") {
    if (ok) {
      socialAdjustCard(e.demande, -1);
      socialAdjustCard(e.donne, 1);
      saveState();
      renderAll();
      showTradeReceived(e.donne, tradeWho(e, "de"));
    } else {
      showToast("Échange refusé.");
    }
  } else {
    showToast("Cet échange n'est plus disponible.");
  }
  fetchSocial(true);
}

async function cancelTrade(btn, id) {
  const cred = socialCred();
  if (!cred) return;
  btn.disabled = true;
  const r = await cloudCall("echange_annuler", { p_key: cred.key, p_hash: cred.hash, p_id: id });
  if (!(r.ok && r.data === "ok")) showToast("Ton ami a déjà répondu.");
  social.at = 0;
  fetchSocial(true); // la carte revient via collectTradeResults
}

function showTradeReceived(key, from) {
  const c = cardKeyToCard(key);
  if (!c) return;
  const box = document.createElement("div");
  box.className = "sc-sheet sc-received";
  box.innerHTML = `<h3 class="sc-sheet-title">🎉 Échange réussi !</h3><p class="panel-desc">${escapeHTML(from)} t'a donné :</p><div class="sc-big"></div>
    <button type="button" class="btn-primary btn-block" data-close>Super !</button>`;
  box.querySelector(".sc-big").appendChild(buildCardElement(c, { ownedCount: state.collection[key] || 1, noClick: true, big: true }));
  const close = openSheet({ content: box });
  box.querySelector("[data-close]").addEventListener("click", close);
}

// ---------- Ajouter un joueur depuis le classement ----------
function openPlayerQuick(pseudo, avatar) {
  if (!pseudo) return;
  const me = state.activeAccount ? state.activeAccount.toLowerCase() : "";
  if (pseudo.toLowerCase() === me) return;
  const d = social.data;
  const isFriend = d && d.amis.some(a => a.pseudo.toLowerCase() === pseudo.toLowerCase());
  const sent = d && d.envoyees.some(a => a.pseudo.toLowerCase() === pseudo.toLowerCase());
  const box = document.createElement("div");
  box.className = "sc-sheet";
  box.innerHTML = `
    <div class="sc-friend-hero">${avatarHTML(avatar, 56)}<div><h3>${escapeHTML(pseudo)}</h3></div></div>
    ${isFriend ? '<p class="panel-desc">Vous êtes déjà amis.</p><button type="button" class="btn-primary btn-block" data-go>Voir mes amis</button>'
      : sent ? '<p class="panel-desc">Demande d\'ami déjà envoyée.</p>'
      : '<button type="button" class="btn-primary btn-block" data-add>➕ Ajouter en ami</button>'}`;
  const close = openSheet({ content: box });
  const add = box.querySelector("[data-add]");
  if (add) add.addEventListener("click", () => {
    if (socialNeedsAccount()) { showToast("Connecte-toi pour ajouter des amis."); return; }
    add.disabled = true;
    addFriend(pseudo, close);
  });
  const go = box.querySelector("[data-go]");
  if (go) go.addEventListener("click", () => { close(); switchTab("friends"); });
}

["leaderboardList", "dexBoardList", "starBoardList"].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("click", e => {
    const row = e.target.closest("[data-pseudo]");
    if (row) openPlayerQuick(row.dataset.pseudo, row.dataset.avatar || null);
  });
});

// Vérifie de temps en temps (avec les colis : toutes les 5 min, page affichée)
setTimeout(() => fetchSocial(), 4000);
setInterval(() => { if (!document.hidden) fetchSocial(); }, 300000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") fetchSocial(); });
