// ============================================================
// Stellaire TCG — le Marché (Social › Marché), « la vitrine »
// Fonctions Supabase de la mise à jour 3.1 (marche_*).
//
// Règles (les mêmes que dans supabase/mise-a-jour-3.1-marche.sql) :
//  - il faut un compte en ligne ; on ne vend que ses DOUBLONS ;
//  - la carte vendue est mise de côté dès la mise en vente ;
//  - les pièces de celui qui est en tête sont mises de côté ; dépassé,
//    il les récupère (marcheCollect) ;
//  - à la fin : le gagnant reçoit la carte, le vendeur le prix moins 5 % ;
//    personne n'a enchéri : la carte revient au vendeur.
//  - Site de test : ventes marquées « test », séparées du vrai site.
// ============================================================

const marche = { data: null, at: 0, busy: false, filtre: "tout", collecting: false };
let socialView = "amis"; // Social : « amis » ou « marche »
const MARCHE_FRESH_MS = 20000;
const MARCHE_DUREES = [[1, "1 h"], [6, "6 h"], [24, "24 h"], [72, "3 j"]];

function marcheCoin(small) {
  return `<i class="mq-coin${small ? " is-s" : ""}" aria-hidden="true"></i>`;
}

// Prochaine enchère minimum (le même calcul que marche_minimum côté base)
function marcheMin(v) {
  return v.nb ? v.prix + Math.max(10, Math.ceil(v.prix * 0.005) * 10) : v.depart;
}
// Le pas des boutons − / + : des montants ronds
function marchePas(prix) {
  return prix < 500 ? 10 : prix < 2000 ? 50 : prix < 10000 ? 100 : prix < 50000 ? 500 : 1000;
}

// « 18 min », « 5 h », « 2 j » ; urgent = moins d'une heure
function marcheLeft(fin) {
  const ms = new Date(fin).getTime() - Date.now();
  if (ms <= 0) return { txt: "Terminé", hot: true };
  const min = Math.ceil(ms / 60000);
  if (min < 60) return { txt: `${min} min`, hot: true };
  const h = Math.floor(min / 60);
  if (h < 24) return { txt: `${h} h`, hot: false };
  return { txt: `${Math.floor(h / 24)} j`, hot: false };
}
const MQ_CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
function marcheTime(fin, label) {
  const l = marcheLeft(fin);
  return `<span class="mq-time${l.hot ? " is-hot" : ""}">${MQ_CLOCK}${label ? `${label} ` : ""}${l.txt}</span>`;
}

async function fetchMarche(force) {
  const cred = socialCred();
  if (!cred || marche.busy) return;
  if (!force && marche.data && Date.now() - marche.at < MARCHE_FRESH_MS) return;
  marche.busy = true;
  try {
    const r = await cloudCall("marche_etat", { p_key: cred.key, p_hash: cred.hash, p_test: DEMO_MODE });
    if (r.ok && r.data && r.data.status === "ok") {
      marche.data = {
        ventes: Array.isArray(r.data.ventes) ? r.data.ventes : [],
        mesVentes: Array.isArray(r.data.mes_ventes) ? r.data.mes_ventes : [],
        mesEncheres: Array.isArray(r.data.mes_encheres) ? r.data.mes_encheres : []
      };
      marche.at = Date.now();
    } else if (!marche.data) {
      marche.data = { ventes: [], mesVentes: [], mesEncheres: [], error: true };
    }
  } finally {
    marche.busy = false;
  }
  await marcheCollect();
  if (isTabActive("friends") && socialView === "marche") renderFriends();
}

// Ce qui revient au joueur : pièces remboursées, ventes conclues, cartes gagnées
async function marcheCollect() {
  const cred = socialCred();
  if (!cred || marche.collecting) return;
  marche.collecting = true;
  try {
    const r = await cloudCall("marche_recu", { p_key: cred.key, p_hash: cred.hash, p_test: DEMO_MODE });
    const list = r.ok && r.data && r.data.status === "ok" && Array.isArray(r.data.recu) ? r.data.recu : [];
    if (!list.length) return;
    let won = null;
    for (const e of list) {
      const name = socialCardLabel(e.carte);
      const n = Math.max(0, Number(e.montant) || 0);
      if (e.type === "rembourse") {
        state.coins += n;
        showToast(`On t'a dépassé sur ${name} : tes ${formatNumber(n)} pièces te reviennent.`);
      } else if (e.type === "vendue") {
        state.coins += n;
        showToast(`🎉 ${name} vendue${e.qui ? ` à ${e.qui}` : ""} : +${formatNumber(n)} pièces !`);
      } else if (e.type === "invendue" || e.type === "annulee") {
        socialAdjustCard(e.carte, 1);
        if (e.type === "invendue") showToast(`Personne n'a enchéri : ${name} est revenue dans ton classeur.`);
      } else if (e.type === "gagnee") {
        socialAdjustCard(e.carte, 1);
        won = e;
      }
    }
    saveState();
    renderAll();
    if (won) showTradeReceived(won.carte, won.qui || "Le Marché");
  } finally {
    marche.collecting = false;
  }
}

// ---------- Les pastilles du haut de Social ----------
function socialTabsHTML() {
  return `<div class="so-tabs">
    <button type="button" class="${socialView === "amis" ? "on" : ""}" data-so="amis">Amis</button>
    <button type="button" class="${socialView === "marche" ? "on" : ""}" data-so="marche">Marché</button>
    <button type="button" class="${socialView === "messages" ? "on" : ""}" data-so="messages">Messages${typeof msgUnread === "function" && msgUnread() ? "<i></i>" : ""}</button>
    <span></span>
    ${socialView === "marche" ? `<button type="button" class="so-sell" data-sell>${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'}Vendre</button>` : ""}
  </div>`;
}
function bindSocialTabs(root) {
  root.querySelectorAll("[data-so]").forEach(b => b.addEventListener("click", () => {
    if (socialView === b.dataset.so) return;
    socialView = b.dataset.so;
    root.scrollTop = 0;
    renderFriends();
    if (socialView === "marche") fetchMarche();
    if (socialView === "messages") fetchMessages();
  }));
  const sell = root.querySelector("[data-sell]");
  if (sell) sell.addEventListener("click", openMarcheVendre);
}

// ---------- La vitrine ----------
function renderMarche(root) {
  const d = marche.data;
  if (!d) {
    root.innerHTML = socialTabsHTML() + '<p class="fr-loading">Ouverture du marché…</p>';
    bindSocialTabs(root);
    fetchMarche(true);
    return;
  }
  const mineOpen = d.ventes.filter(v => v.moi);
  const bidOpen = d.ventes.filter(v => v.j_ai && !v.moi);
  const FILTRES = [
    ["tout", "Tout"], ["shiny", "Shiny"], ["legende", "Légendaires"], ["bientot", "Bientôt fini"],
    ["encheres", `Mes enchères${bidOpen.length ? ` ${bidOpen.length}` : ""}`],
    ["ventes", `Mes ventes${mineOpen.length ? ` ${mineOpen.length}` : ""}`]
  ];
  const f = marche.filtre;
  const chips = `<div class="mq-filters">${FILTRES.map(([k, l]) => `<button type="button" class="${f === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}</div>`;

  let body;
  if (f === "encheres" || f === "ventes") {
    body = marcheMesHTML(f, bidOpen, mineOpen);
  } else {
    const list = d.ventes.filter(v => {
      const c = cardKeyToCard(v.carte);
      if (!c) return false;
      if (f === "shiny") return c.shiny;
      if (f === "legende") return c.rarity === "Légendaire" || c.rarity === "Mythique" || /Shiny (UR|Stellaire)/.test(c.rarity);
      if (f === "bientot") return new Date(v.fin).getTime() - Date.now() < 3600000;
      return true;
    }).slice(0, 60);
    body = list.length ? `<div class="mq-grid">${list.map(marcheCellHTML).join("")}</div>`
      : `<div class="fr-post fr-calm"><b>${d.error ? "Le marché ne répond pas" : f === "tout" ? "Rien en vente pour l'instant" : "Rien ici pour l'instant"}</b>
         <small>${d.error ? "Réessaie dans un instant." : "Touche « Vendre » pour mettre un de tes doublons aux enchères."}</small></div>`;
  }
  root.innerHTML = socialTabsHTML() + chips + body;
  const strip = root.querySelector(".mq-filters"), on = strip.querySelector(".on");
  if (on) strip.scrollLeft = Math.max(0, on.offsetLeft - strip.offsetLeft - 16);

  // Les vraies cartes
  root.querySelectorAll("[data-card]").forEach(slot => {
    const c = cardKeyToCard(slot.dataset.card);
    if (c) slot.prepend(buildCardElement(c, { ownedCount: 1, noClick: true }));
  });
  bindSocialTabs(root);
  root.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { marche.filtre = b.dataset.f; renderFriends(); }));
  root.querySelectorAll("[data-vente]").forEach(b => b.addEventListener("click", () => openMarcheVente(Number(b.dataset.vente))));
  root.querySelectorAll("[data-mq-cancel]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); marcheAnnuler(b, Number(b.dataset.mqCancel)); }));
}

function marcheCellHTML(v) {
  const isNew = !v.moi && !(Number(state.collection[v.carte]) > 0);
  const tag = v.moi ? '<span class="mq-tag">Ta vente</span>'
    : v.en_tete ? '<span class="mq-tag is-ok">● Tu es en tête</span>'
    : v.j_ai ? '<span class="mq-tag is-out">● On t\'a dépassé</span>' : "";
  return `<button type="button" class="mq-cell" data-vente="${Number(v.id)}">
    <span class="mq-cw" data-card="${escapeHTML(v.carte)}">${isNew ? '<i class="fr-new">Nouvelle !</i>' : ""}</span>
    <span class="mq-row"><b>${marcheCoin(true)}${formatNumber(v.prix)}</b>${marcheTime(v.fin)}</span>${tag}
  </button>`;
}

function marcheMesHTML(f, bidOpen, mineOpen) {
  const d = marche.data;
  const row = (k, title, sub, right, id) => `<div class="st-row fr-line"${id ? ` data-vente="${id}"` : ""}>${socialThumb(k)}
    <span class="fr-main"><b>${escapeHTML(title)}</b><small>${sub}</small></span>${right}</div>`;
  if (f === "encheres") {
    const open = bidOpen.map(v => row(v.carte, socialCardLabel(v.carte),
      v.en_tete ? `<span class="is-ok">Tu es en tête · ${formatNumber(v.prix)}</span>` : `<span class="is-out">Dépassé · ${formatNumber(v.prix)}</span>`,
      v.en_tete ? marcheTime(v.fin) : '<span class="mq-mini-btn">Surenchérir</span>', v.id)).join("");
    const done = d.mesEncheres.map(v => row(v.carte, socialCardLabel(v.carte),
      v.gagne ? `Gagnée · ${formatNumber(v.prix)} pièces` : `Partie à ${formatNumber(v.prix)}`,
      `<em class="st-val${v.gagne ? " is-ok" : ""}">${v.gagne ? "À toi" : "Perdue"}</em>`)).join("");
    return open || done ? `${open ? `<p class="fr-cap"><span>En cours</span></p><div class="st-group">${open}</div>` : ""}
      ${done ? `<p class="fr-cap"><span>Terminées</span></p><div class="st-group">${done}</div>` : ""}`
      : '<div class="fr-post fr-calm"><b>Aucune enchère</b><small>Touche une carte de la vitrine pour enchérir.</small></div>';
  }
  const open = mineOpen.map(v => row(v.carte, socialCardLabel(v.carte),
    v.nb ? `${v.nb} enchère${v.nb > 1 ? "s" : ""} · ${marcheCoin(true)} ${formatNumber(v.prix)}` : `Personne pour l'instant · ${marcheCoin(true)} ${formatNumber(v.prix)}`,
    v.nb ? marcheTime(v.fin) : `<button type="button" class="fr-link" data-mq-cancel="${Number(v.id)}">Retirer</button>`, v.id)).join("");
  const done = d.mesVentes.map(v => row(v.carte, socialCardLabel(v.carte),
    v.statut === "vendue" ? `Vendue${v.acheteur ? ` à ${escapeHTML(v.acheteur)}` : ""}` : v.statut === "annulee" ? "Retirée de la vente" : "Personne n'a enchéri",
    v.statut === "vendue" ? `<em class="st-val is-ok">+ ${formatNumber(Math.floor(v.prix * 0.95))}</em>` : '<em class="st-val">Revenue</em>')).join("");
  return open || done ? `${open ? `<p class="fr-cap"><span>En vente</span></p><div class="st-group">${open}</div>` : ""}
    ${done ? `<p class="fr-cap"><span>Terminées</span></p><div class="st-group">${done}</div>` : ""}`
    : '<div class="fr-post fr-calm"><b>Aucune vente</b><small>Touche « Vendre » pour mettre un doublon aux enchères.</small></div>';
}

// ---------- Une vente : les enchères et « Enchérir » ----------
function openMarcheVente(id) {
  const v = marche.data && marche.data.ventes.find(x => Number(x.id) === id);
  if (!v) return;
  const box = document.createElement("div");
  box.className = "mq-sheet";
  const min = marcheMin(v);
  let amount = min;
  box.innerHTML = `
    <div class="mq-det">
      <span class="mq-det-card"></span>
      <div class="mq-det-info">
        <span class="mq-seller">${avatarHTML(v.avatar || null, 28)}<b>${escapeHTML(v.vendeur)}</b></span>
        <small>${v.nb ? "Enchère actuelle" : "Prix de départ"}</small>
        <b class="mq-p">${marcheCoin()}${formatNumber(v.prix)}</b>
        ${marcheTime(v.fin, "se termine dans")}
      </div>
    </div>
    <p class="fr-cap"><span>Dernières enchères</span>${v.nb ? `<span>${v.nb}</span>` : ""}</p>
    <div class="st-group mq-bids">${v.nb ? '<div class="st-row"><span class="st-label">Chargement…</span></div>' : '<div class="st-row"><span class="st-label mq-muted">Personne pour l\'instant : lance-toi !</span></div>'}</div>
    ${v.moi ? `<p class="mq-note">C'est ta vente.${v.nb ? " Elle ne peut plus être retirée : quelqu'un a enchéri." : ""}</p>
      ${v.nb ? "" : `<button type="button" class="st-done mq-ghost" data-cancel>Retirer de la vente</button>`}`
    : v.en_tete ? '<p class="mq-note mq-lead">Tu es en tête ! Si quelqu\'un te dépasse, tes pièces te reviennent tout de suite.</p>'
    : `<p class="fr-cap"><span>Ton enchère</span><span>Tu as ${marcheCoin(true)} ${formatNumber(state.coins)}</span></p>
      <div class="mq-stepper"><button type="button" data-step="-1" aria-label="Moins">−</button><b data-amount></b><button type="button" data-step="1" aria-label="Plus">+</button></div>
      <button type="button" class="st-done" data-bid></button>
      <p class="mq-note">Tes pièces sont mises de côté tant que tu es en tête. Si quelqu'un te dépasse, elles te reviennent.</p>`}
    ${!v.moi && socialFriend(v.vendeur) ? `<button type="button" class="st-done mq-ghost" data-write>Écrire à ${escapeHTML(v.vendeur)}</button>` : ""}`;
  box.querySelector(".mq-det-card").appendChild(buildCardElement(cardKeyToCard(v.carte), { ownedCount: 1, noClick: true }));
  const close = openSheet({ content: box });

  const paint = () => {
    const a = box.querySelector("[data-amount]");
    if (!a) return;
    a.innerHTML = `${marcheCoin()}${formatNumber(amount)}`;
    const btn = box.querySelector("[data-bid]");
    const short = amount > state.coins;
    btn.textContent = short ? `Il te manque ${formatNumber(amount - state.coins)} pièces` : `Enchérir ${formatNumber(amount)}`;
    btn.disabled = short;
    box.querySelector('[data-step="-1"]').disabled = amount <= min;
  };
  paint();
  box.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => {
    const pas = marchePas(amount);
    amount = Number(b.dataset.step) > 0 ? Math.floor(amount / pas) * pas + pas : Math.max(min, Math.ceil(amount / pas) * pas - pas);
    paint();
  }));
  const bid = box.querySelector("[data-bid]");
  if (bid) bid.addEventListener("click", async () => {
    if (amount > state.coins) return;
    const cred = socialCred();
    if (!cred) return;
    bid.disabled = true;
    const r = await cloudCall("marche_encherir", { p_key: cred.key, p_hash: cred.hash, p_id: id, p_montant: amount });
    const res = r.ok && r.data ? r.data : {};
    if (res.status === "ok") {
      state.coins -= amount; // mises de côté jusqu'à la fin (ou remboursées si dépassé)
      saveState();
      renderAll();
      showToast(`Tu es en tête sur ${socialCardLabel(v.carte)} !`);
      close();
      fetchMarche(true);
    } else if (res.status === "trop_bas") {
      showToast(`Quelqu'un a enchéri avant toi : il faut au moins ${formatNumber(res.min)} pièces.`);
      close();
      fetchMarche(true);
    } else {
      showToast({ fini: "Cette vente est terminée.", deja: "Tu es déjà en tête.", soi: "C'est ta vente !", limite: "Tu as déjà 20 enchères en cours." }[res.status] || "Enchère impossible, réessaie.");
      paint();
    }
  });
  const write = box.querySelector("[data-write]");
  if (write) write.addEventListener("click", () => { close(); openChat(v.vendeur, { vente: { id: v.id, carte: v.carte, prix: v.prix, fin: v.fin, statut: "ouverte" } }); });
  const cancel = box.querySelector("[data-cancel]");
  if (cancel) cancel.addEventListener("click", async () => { if (await marcheAnnuler(cancel, id)) close(); });

  // Les dernières enchères
  if (v.nb) {
    const cred = socialCred();
    cloudCall("marche_vente", { p_key: cred.key, p_hash: cred.hash, p_id: id }).then(r => {
      const list = r.ok && r.data && Array.isArray(r.data.encheres) ? r.data.encheres.slice(0, 4) : [];
      const host = box.querySelector(".mq-bids");
      if (!host) return;
      host.innerHTML = list.length ? list.map((e, i) => `<div class="st-row">${avatarHTML(e.avatar || null, 30)}<span class="st-label">${escapeHTML(e.pseudo)}</span>
        <em class="st-val${i ? "" : " mq-gold"}">${formatNumber(e.montant)}</em></div>`).join("")
        : '<div class="st-row"><span class="st-label mq-muted">Impossible de charger les enchères.</span></div>';
    });
  }
}

async function marcheAnnuler(btn, id) {
  const cred = socialCred();
  if (!cred) return false;
  btn.disabled = true;
  const r = await cloudCall("marche_annuler", { p_key: cred.key, p_hash: cred.hash, p_id: id });
  if (r.ok && r.data === "ok") {
    showToast("Vente retirée : ta carte revient dans ton classeur.");
    await fetchMarche(true); // la carte revient via marcheCollect
    return true;
  }
  showToast("Impossible : quelqu'un a déjà enchéri.");
  btn.disabled = false;
  return false;
}

// ---------- Vendre une carte ----------
function openMarcheVendre() {
  if (socialNeedsAccount()) { showToast("Connecte-toi pour vendre."); return; }
  const box = document.createElement("div");
  box.className = "mq-sheet";
  const pick = { carte: null, prix: 100, heures: 24 };
  const close = openSheet({ title: "Vendre une carte", content: box });

  const stepCard = () => {
    box.innerHTML = `<p class="fr-cap mq-cap0"><span>1 · Choisis un doublon</span></p><div class="sc-grid-host"></div>`;
    mountCardGrid(box.querySelector(".sc-grid-host"), state.collection, {
      onlyDupes: true, emptyText: "Tu n'as pas encore de doublon à vendre.",
      onPick: k => { pick.carte = k; stepPrice(); }
    });
  };
  const stepPrice = () => {
    const c = cardKeyToCard(pick.carte);
    box.innerHTML = `
      <button type="button" class="mq-picked" data-back>${socialThumb(pick.carte)}<span class="fr-main"><b>${escapeHTML(socialCardLabel(pick.carte))}</b><small>${escapeHTML(c ? c.rarity : "")} · tu en as ${state.collection[pick.carte] || 0}</small></span><em>Changer</em></button>
      <p class="fr-cap"><span>2 · Prix de départ</span></p>
      <div class="mq-stepper"><button type="button" data-step="-1" aria-label="Moins">−</button><b data-amount></b><button type="button" data-step="1" aria-label="Plus">+</button></div>
      <p class="fr-cap"><span>3 · Durée</span></p>
      <div class="mq-seg">${MARCHE_DUREES.map(([h, l]) => `<button type="button" data-h="${h}" class="${pick.heures === h ? "on" : ""}">${l}</button>`).join("")}</div>
      <button type="button" class="st-done" data-send>Mettre en vente</button>
      <p class="mq-note">Ta carte est mise de côté pendant la vente. Personne n'enchérit ? Elle revient dans ton classeur. Le marché garde 5&nbsp;% du prix.</p>`;
    const paint = () => {
      box.querySelector("[data-amount]").innerHTML = `${marcheCoin()}${formatNumber(pick.prix)}`;
      box.querySelector('[data-step="-1"]').disabled = pick.prix <= 10;
    };
    paint();
    box.querySelector("[data-back]").addEventListener("click", stepCard);
    box.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => {
      const dir = Number(b.dataset.step);
      const pas = marchePas(dir > 0 ? pick.prix : pick.prix - 1);
      pick.prix = Math.min(1000000, Math.max(10, pick.prix + dir * pas));
      paint();
    }));
    box.querySelectorAll("[data-h]").forEach(b => b.addEventListener("click", () => {
      pick.heures = Number(b.dataset.h);
      box.querySelectorAll("[data-h]").forEach(x => x.classList.toggle("on", x === b));
    }));
    box.querySelector("[data-send]").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!(state.collection[pick.carte] >= 2)) { showToast("Tu n'as plus de doublon de cette carte."); return; }
      const cred = socialCred();
      if (!cred) return;
      btn.disabled = true;
      const r = await cloudCall("marche_vendre", { p_key: cred.key, p_hash: cred.hash, p_carte: pick.carte, p_prix: pick.prix, p_heures: pick.heures, p_test: DEMO_MODE });
      const status = r.ok && r.data ? r.data.status : null;
      if (status === "ok") {
        socialAdjustCard(pick.carte, -1); // mise de côté
        saveState();
        renderAll();
        showToast(`${socialCardLabel(pick.carte)} est en vente !`);
        close();
        marche.filtre = "ventes";
        fetchMarche(true);
      } else {
        btn.disabled = false;
        showToast(status === "limite" ? "Tu as déjà 10 ventes en cours." : "Mise en vente impossible, réessaie.");
      }
    });
  };
  stepCard();
}
