// ============================================================
// Stellaire TCG — Messages (Social › Messages) : discuter entre amis
// Fonctions Supabase de la mise à jour 3.2 (message_envoyer,
// messages_fil, messages_liste). On n'écrit qu'à ses amis.
// Un message peut porter une vente du Marché (bulle épinglée).
// ============================================================

// open / pane / attach : sur ordinateur, la discussion ouverte dans la colonne de droite
const msgs = { fils: null, at: 0, busy: false, open: null, pane: null, attach: null };
const MSG_DESK = matchMedia("(min-width: 1024px)");
const MSG_FRESH_MS = 20000;
const MSG_POLL_MS = 6000;

function msgUnread() {
  return msgs.fils ? msgs.fils.reduce((n, f) => n + (Number(f.non_lus) || 0), 0) : 0;
}

async function fetchMessages(force) {
  const cred = socialCred();
  if (!cred || msgs.busy) return;
  if (!force && msgs.fils && Date.now() - msgs.at < MSG_FRESH_MS) return;
  msgs.busy = true;
  try {
    const r = await cloudCall("messages_liste", { p_key: cred.key, p_hash: cred.hash });
    if (r.ok && r.data && r.data.status === "ok") {
      msgs.fils = Array.isArray(r.data.fils) ? r.data.fils : [];
      msgs.at = Date.now();
    } else if (!msgs.fils) {
      msgs.fils = [];
    }
  } finally {
    msgs.busy = false;
  }
  updateNavDots();
  if (isTabActive("friends") && socialView === "messages") renderFriends();
}

// « 14:32 », « hier », « lun. », « 12/11 »
function msgWhen(iso) {
  const d = new Date(iso);
  const now = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff <= 0) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (diff === 1) return "hier";
  if (diff < 7) return d.toLocaleDateString("fr-FR", { weekday: "short" });
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

// ---------- La liste des discussions ----------
function renderMessages(root) {
  if (!msgs.fils) {
    root.innerHTML = socialTabsHTML() + '<p class="fr-loading">Ouverture des messages…</p>';
    bindSocialTabs(root);
    fetchMessages(true);
    return;
  }
  const amis = social.data ? social.data.amis : [];
  const byKey = new Map(msgs.fils.map(f => [String(f.ami).toLowerCase(), f]));
  // Les discussions d'abord (la plus récente en haut), puis les autres amis
  const withMsg = msgs.fils.map(f => ({ f, a: socialFriend(f.ami) || { pseudo: f.ami } }));
  const others = amis.filter(a => !byKey.has(a.pseudo.toLowerCase()))
    .sort((x, y) => (socialIsOnline(y.vu) - socialIsOnline(x.vu)) || String(x.pseudo).localeCompare(y.pseudo));

  const row = (a, f) => {
    const unread = f ? Number(f.non_lus) || 0 : 0;
    const on = socialIsOnline(a.vu);
    const sub = f ? `${f.moi ? "Toi : " : ""}${escapeHTML(f.texte)}` : on ? '<span class="is-ok">Joue en ce moment</span>' : "Dis-lui bonjour";
    return `<button type="button" class="ms-row${unread ? " is-unread" : ""}" data-chat="${escapeHTML(a.pseudo)}">
      <span class="ms-av${on ? " is-on" : ""}">${avatarHTML(a.avatar || null, 48)}</span>
      <span class="fr-main"><b>${escapeHTML(a.pseudo)}</b><small>${sub}</small></span>
      <span class="ms-side">${f ? `<small>${msgWhen(f.le)}</small>` : ""}${unread ? `<i>${unread > 9 ? "9+" : unread}</i>` : ""}</span>
    </button>`;
  };

  let body;
  if (!amis.length && !withMsg.length) {
    body = `<div class="fr-post fr-calm"><b>Pas encore d'amis</b><small>Ajoute un ami dans l'onglet Amis pour discuter avec lui.</small></div>`;
  } else if (MSG_DESK.matches) {
    // Ordinateur : la liste à gauche, la discussion ouverte à droite
    if (!msgs.open || !socialFriend(msgs.open)) msgs.open = withMsg.length ? withMsg[0].a.pseudo : (others[0] || {}).pseudo || null;
    body = `<div class="ms-split"><div class="ms-split-list">
      ${withMsg.length ? `<div class="ms-list">${withMsg.map(x => row(x.a, x.f)).join("")}</div>` : ""}
      ${others.length ? `<p class="fr-cap"><span>${withMsg.length ? "Tes autres amis" : "Écris à un ami"}</span></p><div class="ms-list">${others.map(a => row(a, null)).join("")}</div>` : ""}
    </div></div>`;
  } else {
    body = `${withMsg.length ? `<div class="ms-list">${withMsg.map(x => row(x.a, x.f)).join("")}</div>` : ""}
      ${others.length ? `<p class="fr-cap"><span>${withMsg.length ? "Tes autres amis" : "Écris à un ami"}</span></p><div class="ms-list">${others.map(a => row(a, null)).join("")}</div>` : ""}`;
  }
  // La discussion déjà ouverte à droite est gardée telle quelle (texte en cours compris)
  const keep = msgs.pane && msgs.pane.el && msgs.pane.pseudo === msgs.open ? msgs.pane.el : null;
  root.innerHTML = socialTabsHTML() + body;
  bindSocialTabs(root);
  const split = root.querySelector(".ms-split");
  root.classList.toggle("is-split", !!split);
  if (split) {
    root.querySelectorAll("[data-chat]").forEach(b => b.classList.toggle("is-open", b.dataset.chat === msgs.open));
    let pane = keep;
    if (!pane) {
      pane = document.createElement("div");
      pane.className = "ms-split-pane";
      if (msgs.open) openChat(msgs.open, { host: pane, vente: msgs.attach });
      else pane.innerHTML = '<p class="ms-split-empty">Choisis une discussion</p>';
      msgs.attach = null;
      msgs.pane = { pseudo: msgs.open, el: pane };
    }
    split.appendChild(pane);
    root.querySelectorAll("[data-chat]").forEach(b => b.addEventListener("click", () => {
      if (b.dataset.chat === msgs.open) return;
      msgs.open = b.dataset.chat;
      msgs.pane = null;
      renderFriends();
    }));
    return;
  }
  root.querySelectorAll("[data-chat]").forEach(b => b.addEventListener("click", () => openChat(b.dataset.chat)));
}

// ---------- Une discussion ----------
function msgVenteHTML(v) {
  if (!v) return "";
  const open = v.statut === "ouverte" && new Date(v.fin).getTime() > Date.now();
  const sub = open ? `${marcheCoin(true)} ${formatNumber(v.prix)} · ${marcheLeft(v.fin).txt}`
    : v.statut === "vendue" ? `Vendue ${formatNumber(v.prix)}` : "Vente terminée";
  return `<button type="button" class="ms-attach${open ? "" : " is-done"}" data-vente-msg="${Number(v.id)}">${socialThumb(v.carte)}
    <span class="fr-main"><b>${escapeHTML(socialCardLabel(v.carte))}</b><small>${sub}</small></span></button>`;
}

function msgBubbleHTML(m) {
  return `<div class="ms-msg${m.moi ? " me" : ""}" data-id="${Number(m.id)}">
    ${m.vente ? msgVenteHTML(m.vente) : ""}
    <p>${escapeHTML(m.texte)}</p>
    <small>${msgWhen(m.le)}</small>
  </div>`;
}

function openChat(pseudo, opts = {}) {
  const cred = socialCred();
  if (!cred) { showToast("Connecte-toi pour discuter."); return; }
  const a = socialFriend(pseudo);
  if (!a) { showToast(`${pseudo} n'est pas dans tes amis.`); return; }
  // Ordinateur : pas de fenêtre par-dessus, on ouvre Social › Messages sur cette discussion
  if (!opts.host && MSG_DESK.matches) {
    socialView = "messages";
    msgs.open = a.pseudo;
    msgs.pane = null;
    msgs.attach = opts.vente || null;
    if (!isTabActive("friends")) switchTab("friends");
    renderFriends();
    if (!msgs.fils) fetchMessages(true);
    return;
  }
  let attach = opts.vente || null; // une vente du Marché à joindre au prochain message
  let lastId = 0;
  let timer = null;
  let sending = false;

  const box = document.createElement("div");
  box.className = "ms-chat";
  const on = socialIsOnline(a.vu);
  box.innerHTML = `
    <div class="ms-head">${avatarHTML(a.avatar || null, 40)}
      <span class="fr-main"><b>${escapeHTML(a.pseudo)}</b><small class="${on ? "is-ok" : ""}">${on ? "Joue en ce moment" : a.vu ? `Vu ${timeAgo(a.vu)}` : ""}</small></span>
    </div>
    <div class="ms-scroll"><p class="fr-loading">Chargement…</p></div>
    <div class="ms-pin" hidden></div>
    <form class="ms-input" autocomplete="off">
      <input type="text" maxlength="500" placeholder="Écris un message…" enterkeyhint="send" aria-label="Ton message">
      <button type="submit" aria-label="Envoyer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg></button>
    </form>`;
  const scroller = box.querySelector(".ms-scroll");
  const input = box.querySelector("input");
  const pin = box.querySelector(".ms-pin");

  let close;
  if (opts.host) {
    opts.host.innerHTML = "";
    opts.host.appendChild(box);
    close = () => { clearInterval(timer); };
  } else {
    close = openSheet({ content: box, onClose: () => { clearInterval(timer); fetchMessages(true); } });
  }

  const paintPin = () => {
    pin.hidden = !attach;
    if (!attach) { pin.innerHTML = ""; return; }
    pin.innerHTML = `${msgVenteHTML(attach)}<button type="button" class="ms-unpin" aria-label="Retirer la vente">${frIc("x")}</button>`;
    pin.querySelector(".ms-unpin").addEventListener("click", () => { attach = null; paintPin(); });
  };
  paintPin();

  const bindVentes = scope => scope.querySelectorAll("[data-vente-msg]").forEach(b => {
    if (b.dataset.bound) return;
    b.dataset.bound = "1";
    b.addEventListener("click", () => {
      const id = Number(b.dataset.venteMsg);
      if (marche.data && marche.data.ventes.some(v => Number(v.id) === id)) { if (!opts.host) close(); openMarcheVente(id); }
      else showToast("Cette vente est terminée.");
    });
  });

  const append = (list, first) => {
    if (first) scroller.innerHTML = list.length ? "" : `<p class="ms-hello">Dis bonjour à ${escapeHTML(a.pseudo)} 👋</p>`;
    if (!list.length) return;
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
    scroller.querySelector(".ms-hello")?.remove();
    for (const m of list) {
      if (scroller.querySelector(`[data-id="${Number(m.id)}"]`)) continue;
      scroller.insertAdjacentHTML("beforeend", msgBubbleHTML(m));
      lastId = Math.max(lastId, Number(m.id) || 0);
    }
    bindVentes(scroller);
    if (first || nearBottom) scroller.scrollTop = scroller.scrollHeight;
  };

  const load = async first => {
    const r = await cloudCall("messages_fil", { p_key: cred.key, p_hash: cred.hash, p_ami: a.pseudo, p_apres: first ? 0 : lastId });
    if (!box.isConnected) return;
    const res = r.ok && r.data ? r.data : {};
    if (res.status === "ok") append(Array.isArray(res.messages) ? res.messages : [], first);
    else if (first) scroller.innerHTML = `<p class="ms-hello">${res.status === "pas_ami" ? "Vous n'êtes plus amis." : "Les messages ne répondent pas, réessaie."}</p>`;
  };
  load(true).then(() => {
    // La discussion est lue : on enlève sa pastille tout de suite
    const f = msgs.fils && msgs.fils.find(x => String(x.ami).toLowerCase() === a.pseudo.toLowerCase());
    if (f && f.non_lus) {
      f.non_lus = 0;
      updateNavDots();
      if (opts.host) {
        // Colonne de droite : on enlève juste la pastille de la ligne (sans tout redessiner)
        const r = document.querySelector(`.ms-row[data-chat="${CSS.escape(a.pseudo)}"]`);
        if (r) { r.classList.remove("is-unread"); r.querySelector(".ms-side i")?.remove(); }
        const dot = document.querySelector('.so-tabs [data-so="messages"] i');
        if (dot && !msgUnread()) dot.remove();
      } else if (isTabActive("friends") && socialView === "messages") renderFriends();
    }
  });
  timer = setInterval(() => {
    if (!box.isConnected) { clearInterval(timer); return; } // discussion fermée ou remplacée
    if (!document.hidden) load(false);
  }, MSG_POLL_MS);

  box.querySelector("form").addEventListener("submit", async e => {
    e.preventDefault();
    const texte = input.value.trim();
    if (!texte || sending) return;
    sending = true;
    const r = await cloudCall("message_envoyer", { p_key: cred.key, p_hash: cred.hash, p_ami: a.pseudo, p_texte: texte, p_vente: attach ? Number(attach.id) : null });
    sending = false;
    const res = r.ok && r.data ? r.data : {};
    if (res.status === "ok") {
      append([{ id: res.id, moi: true, texte: texte.slice(0, 500), le: res.le || new Date().toISOString(), vente: attach }], false);
      scroller.scrollTop = scroller.scrollHeight;
      input.value = "";
      attach = null;
      paintPin();
    } else {
      showToast({ trop_vite: "Doucement ! Attends quelques secondes.", pas_ami: "Vous n'êtes plus amis.", vide: "Ton message est vide." }[res.status] || "Message non envoyé, réessaie.");
    }
    input.focus();
  });
  if (!matchMedia("(pointer: coarse)").matches) setTimeout(() => input.focus(), 250);
}
