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
  return d.recues.length + d.echanges.filter(e => !e.moi_de && e.statut === "attente").length;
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
      showToast(`🎉 ${e.vers} a accepté l'échange : tu reçois ${socialCardLabel(e.demande)} !`);
    } else {
      socialAdjustCard(e.donne, 1); // la carte mise de côté revient
      const why = r.data === "refuse" ? `${e.vers} a refusé l'échange` : r.data === "expire" ? "Échange sans réponse depuis 7 jours" : "Échange annulé";
      showToast(`${why} : ${socialCardLabel(e.donne)} est revenue dans ton classeur.`);
    }
  }
  if (changed) { saveState(); renderAll(); }
}

// ============================================================
// Onglet « Amis »
// ============================================================
function renderFriends() {
  const root = document.getElementById("friendsRoot");
  if (!root) return;
  if (socialNeedsAccount()) {
    root.innerHTML = `
      <section class="block sc-empty">
        <div class="sc-empty-ic">👥</div>
        <h3 class="block-title">Joue avec tes amis</h3>
        <p class="panel-desc">Crée un compte (ou connecte-toi) pour ajouter des amis, voir leur classeur et échanger tes doublons.</p>
        <button type="button" class="btn-primary" id="scLogin">Créer un compte / Me connecter</button>
      </section>`;
    root.querySelector("#scLogin").addEventListener("click", () => {
      document.getElementById("openAccountModalBtn").click();
    });
    return;
  }
  const d = social.data;
  if (!d) {
    root.innerHTML = '<p class="panel-desc sc-loading">Chargement de tes amis…</p>';
    fetchSocial(true);
    return;
  }
  const incoming = d.echanges.filter(e => !e.moi_de && e.statut === "attente");
  const outgoing = d.echanges.filter(e => e.moi_de && e.statut === "attente");
  const finished = d.echanges.filter(e => e.statut !== "attente").slice(0, 8);

  root.innerHTML = `
    <section class="block sc-add">
      <div class="block-head"><h3 class="block-title">Ajouter un ami</h3><span class="tag">${d.amis.length} ami${d.amis.length > 1 ? "s" : ""}</span></div>
      <form class="sc-add-row" id="scAddForm">
        <input type="text" class="input-control" id="scAddInput" maxlength="24" placeholder="Pseudo de ton ami" autocomplete="off" autocapitalize="off" />
        <button type="submit" class="btn-primary">Ajouter</button>
      </form>
      <p class="panel-desc">Astuce : touche un joueur dans le classement pour l'ajouter.</p>
    </section>

    ${d.recues.length ? `<section class="block">
      <h3 class="block-title">Demandes reçues</h3>
      <div class="sc-list">${d.recues.map(r => `
        <div class="sc-row">
          ${avatarHTML(r.avatar, 40)}
          <span class="sc-row-text"><strong>${escapeHTML(r.pseudo)}</strong><small>veut devenir ton ami</small></span>
          <button type="button" class="btn-primary btn-small" data-accept="${escapeHTML(r.pseudo)}">Accepter</button>
          <button type="button" class="btn-ghost btn-small" data-refuse="${escapeHTML(r.pseudo)}" aria-label="Refuser">✕</button>
        </div>`).join("")}</div>
    </section>` : ""}

    ${incoming.length || outgoing.length ? `<section class="block">
      <h3 class="block-title">Échanges en cours</h3>
      <div class="sc-trades">
        ${incoming.map(e => tradeCardHTML(e, "in")).join("")}
        ${outgoing.map(e => tradeCardHTML(e, "out")).join("")}
      </div>
    </section>` : ""}

    <section class="block">
      <h3 class="block-title">Mes amis</h3>
      ${d.amis.length ? `<div class="sc-list">${d.amis.map(a => `
        <button type="button" class="sc-row sc-friend" data-friend="${escapeHTML(a.pseudo)}">
          ${avatarHTML(a.avatar, 44)}
          <span class="sc-row-text">
            <strong>${escapeHTML(a.pseudo)}</strong>
            <small>${a.titre ? `${escapeHTML(a.titre)} • ` : ""}${Number(a.cartes) || 0} cartes • ${Number(a.shinys) || 0} ✨</small>
            <small class="sc-seen">${socialSeen(a.vu)}</small>
          </span>
          <span class="sc-chev">›</span>
        </button>`).join("")}</div>`
      : '<p class="panel-desc">Pas encore d\'amis. Ajoute un pseudo ci-dessus, ou touche un joueur dans le classement.</p>'}
    </section>

    ${d.envoyees.length ? `<section class="block">
      <h3 class="block-title">Demandes envoyées</h3>
      <div class="sc-list">${d.envoyees.map(r => `
        <div class="sc-row">
          <span class="sc-row-text"><strong>${escapeHTML(r.pseudo)}</strong><small>en attente de réponse</small></span>
          <button type="button" class="btn-ghost btn-small" data-unsend="${escapeHTML(r.pseudo)}">Annuler</button>
        </div>`).join("")}</div>
    </section>` : ""}

    ${finished.length ? `<section class="block">
      <h3 class="block-title">Derniers échanges</h3>
      <div class="sc-list">${finished.map(e => {
        const other = e.moi_de ? e.vers : e.de;
        const gave = e.moi_de ? e.donne : e.demande;
        const got = e.moi_de ? e.demande : e.donne;
        const label = { accepte: "✅ Fait", refuse: "❌ Refusé", annule: "Annulé", expire: "⏳ Expiré" }[e.statut] || e.statut;
        return `<div class="sc-row sc-hist">
          <span class="sc-row-text"><strong>${escapeHTML(other)}</strong>
          <small>${e.statut === "accepte" ? `Tu as donné ${escapeHTML(socialCardLabel(gave))}, reçu ${escapeHTML(socialCardLabel(got))}` : `${escapeHTML(socialCardLabel(gave))} ↔ ${escapeHTML(socialCardLabel(got))}`}</small></span>
          <span class="tag">${label}</span>
        </div>`;
      }).join("")}</div>
    </section>` : ""}`;

  root.querySelector("#scAddForm").addEventListener("submit", e => {
    e.preventDefault();
    const input = root.querySelector("#scAddInput");
    addFriend(input.value, () => { input.value = ""; });
  });
  root.querySelectorAll("[data-accept]").forEach(b => b.addEventListener("click", () => answerFriend(b, b.dataset.accept, true)));
  root.querySelectorAll("[data-refuse]").forEach(b => b.addEventListener("click", () => answerFriend(b, b.dataset.refuse, false)));
  root.querySelectorAll("[data-unsend]").forEach(b => b.addEventListener("click", () => removeFriend(b.dataset.unsend, true)));
  root.querySelectorAll("[data-friend]").forEach(b => b.addEventListener("click", () => openFriend(b.dataset.friend)));
  root.querySelectorAll("[data-trade-ok]").forEach(b => b.addEventListener("click", () => answerTrade(b, Number(b.dataset.tradeOk), true)));
  root.querySelectorAll("[data-trade-no]").forEach(b => b.addEventListener("click", () => answerTrade(b, Number(b.dataset.tradeNo), false)));
  root.querySelectorAll("[data-trade-cancel]").forEach(b => b.addEventListener("click", () => cancelTrade(b, Number(b.dataset.tradeCancel))));
}

function socialSeen(iso) {
  if (!iso) return "";
  const min = (Date.now() - new Date(iso).getTime()) / 60000;
  if (min < 15) return '<i class="sc-online"></i> Joue en ce moment';
  return `Vu ${timeAgo(iso)}`;
}

function tradeCardHTML(e, dir) {
  const mine = dir === "in" ? e.demande : e.donne; // ce que JE donne
  const theirs = dir === "in" ? e.donne : e.demande; // ce que je reçois
  const who = dir === "in" ? e.de : e.vers;
  const have = Number(state.collection[e.demande]) || 0;
  const canAccept = dir === "in" && have >= 2;
  return `<div class="sc-trade">
    <div class="sc-trade-head">${dir === "in"
      ? `<strong>${escapeHTML(who)}</strong> te propose un échange`
      : `Proposé à <strong>${escapeHTML(who)}</strong>`}</div>
    ${e.message ? `<p class="sc-trade-msg">« ${escapeHTML(e.message)} »</p>` : ""}
    <div class="sc-trade-cards">
      <div><small>Tu donnes</small>${socialTile(mine, 0, "disabled")}</div>
      <span class="sc-trade-arrow">⇄</span>
      <div><small>Tu reçois</small>${socialTile(theirs, 0, "disabled")}</div>
    </div>
    ${dir === "in"
      ? `${canAccept ? "" : '<p class="sc-trade-warn">Il te faut un doublon de cette carte pour accepter.</p>'}
         <div class="sc-trade-actions">
           <button type="button" class="btn-primary btn-small" data-trade-ok="${Number(e.id)}"${canAccept ? "" : " disabled"}>Accepter</button>
           <button type="button" class="btn-ghost btn-small" data-trade-no="${Number(e.id)}">Refuser</button>
         </div>`
      : `<div class="sc-trade-actions"><span class="sc-trade-wait">En attente…</span>
           <button type="button" class="btn-ghost btn-small" data-trade-cancel="${Number(e.id)}">Annuler</button></div>`}
  </div>`;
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
  const d = social.data;
  const a = d && d.amis.find(x => x.pseudo === pseudo);
  if (!a) return;
  const box = document.createElement("div");
  box.className = "sc-sheet";
  box.innerHTML = `
    <div class="sc-friend-hero">
      ${avatarHTML(a.avatar, 64)}
      <div><h3>${escapeHTML(a.pseudo)}</h3>
        <span class="sc-friend-title">${escapeHTML(a.titre || "Dresseur")}</span>
        <small class="sc-seen">${socialSeen(a.vu)}</small></div>
    </div>
    <div class="sc-friend-stats">
      <div><strong>${Number(a.cartes) || 0}</strong><span>cartes</span></div>
      <div><strong>${Number(a.shinys) || 0}</strong><span>Shinys</span></div>
    </div>
    <button type="button" class="btn-primary btn-block" data-act="trade">🔁 Proposer un échange</button>
    <button type="button" class="btn-ghost btn-block" data-act="binder">📖 Voir son classeur</button>
    <button type="button" class="btn-ghost btn-block sc-danger" data-act="remove">Retirer des amis</button>`;
  const close = openSheet({ content: box });
  box.querySelector('[data-act="trade"]').addEventListener("click", () => { close(); openTradeComposer(a.pseudo); });
  box.querySelector('[data-act="binder"]').addEventListener("click", () => { close(); openFriendBinder(a.pseudo); });
  box.querySelector('[data-act="remove"]').addEventListener("click", async () => { if (await removeFriend(a.pseudo)) close(); });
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
      showTradeReceived(e.donne, e.de);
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
