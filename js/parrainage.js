// ============================================================
// Stellaire TCG — Parrainage (inviter des amis)
// Fonctions Supabase de la mise à jour 3.4 (parrain_lier, parrain_etat, parrain_recuperer).
//
//  - Chaque joueur partage son lien : https://stellairetcg.vercel.app/?parrain=SonPseudo
//  - Le nouveau joueur qui arrive par ce lien est lié à son parrain dès qu'il a un compte
//    (ils deviennent amis). On peut aussi écrire le pseudo du parrain à la main, tant qu'on débute.
//  - Quand le filleul atteint le niveau 5, chacun récupère 1 Booster Shiny (une seule fois).
//  - Site de test : les récompenses sont notées sur le profil de test, pas dans la vraie base.
// ============================================================

const PARRAIN_LEVEL = 5;
const PARRAIN_REWARD = { rewardShinyPack: 1 };
const PARRAIN_STORE = "stellaire_parrain";
const PARRAIN_FRESH_MS = 60000;
const parrainage = { data: null, at: 0, busy: false };

// ---------- Le lien d'invitation ----------
function parrainLink() {
  return `https://${OFFICIAL_HOST}/?parrain=${encodeURIComponent(state.activeAccount || "")}`;
}

function storedParrain() {
  try { return localStorage.getItem(PARRAIN_STORE) || ""; } catch (e) { return ""; }
}

function forgetParrain() {
  try { localStorage.removeItem(PARRAIN_STORE); } catch (e) { /* stockage bloqué */ }
}

// Arrivée par un lien d'invitation : on retient le pseudo du parrain, puis on nettoie l'adresse
(function catchParrainLink() {
  const url = new URL(window.location.href);
  const name = (url.searchParams.get("parrain") || "").trim();
  if (!name) return;
  url.searchParams.delete("parrain");
  history.replaceState(null, "", url.pathname + url.search + url.hash);
  if (!/^[^<>&"'`\u0000-\u001f]{2,24}$/.test(name)) return;
  if (state.activeAccount && state.activeAccount.toLowerCase() === name.toLowerCase()) return;
  try { localStorage.setItem(PARRAIN_STORE, name); } catch (e) { /* stockage bloqué */ }
  if (!state.activeAccount) {
    setTimeout(() => showToast(`${name} t'invite ! Crée ton compte : au niveau ${PARRAIN_LEVEL}, vous gagnez chacun un Booster Shiny.`), 1200);
  }
})();

// ---------- Ce que dit le serveur ----------
async function fetchParrainage(force) {
  const cred = getActiveCloudCredentials();
  if (!cred || parrainage.busy) return;
  if (!force && parrainage.data && Date.now() - parrainage.at < PARRAIN_FRESH_MS) return;
  parrainage.busy = true;
  try {
    const r = await cloudCall("parrain_etat", { p_key: cred.key, p_hash: cred.hash });
    if (r.ok && r.data && r.data.status === "ok") {
      parrainage.data = {
        niveau: Number(r.data.mon_niveau) || 1,
        debutant: !!r.data.debutant,
        parrain: r.data.parrain || null,
        filleuls: Array.isArray(r.data.filleuls) ? r.data.filleuls : []
      };
      parrainage.at = Date.now();
    }
  } finally {
    parrainage.busy = false;
  }
  // Venu par un lien : on fait le lien tout seul dès que le compte existe
  const pending = storedParrain();
  if (pending && parrainage.data) {
    if (!parrainage.data.parrain && parrainage.data.debutant) await linkParrain(pending, true);
    else forgetParrain();
  }
  if (isTabActive("friends") && typeof renderFriends === "function") renderFriends();
  updateNavDots();
}

async function linkParrain(name, auto) {
  const cred = getActiveCloudCredentials();
  const who = String(name || "").trim();
  if (!cred) { showToast("Connecte-toi d'abord."); return false; }
  if (!who) { showToast("Écris le pseudo de ton parrain."); return false; }
  const r = await cloudCall("parrain_lier", { p_key: cred.key, p_hash: cred.hash, p_parrain: who });
  const code = r.ok ? r.data : "";
  if (code !== "introuvable" || auto) forgetParrain();
  const msg = {
    ok: `🎉 ${who} est ton parrain ! Vous êtes maintenant amis.`,
    soi: "Tu ne peux pas être ton propre parrain 😄",
    introuvable: `Aucun joueur « ${who} ».`,
    deja: "Tu as déjà un parrain.",
    trop_tard: "Le parrainage est réservé aux nouveaux joueurs.",
    plein: `${who} a déjà parrainé 20 joueurs.`
  }[code];
  if (!auto || code === "ok") showToast(msg || "Impossible pour l'instant, réessaie.");
  if (code === "ok") {
    await fetchParrainage(true);
    if (typeof fetchSocial === "function") fetchSocial(true);
  }
  return code === "ok";
}

// ---------- Récompenses ----------
function parrainClaimed(id, serverFlag) {
  return !!serverFlag || (DEMO_MODE && state.parrainRecus.indexOf(id) !== -1);
}

// Récompenses prêtes à récupérer (pastille du Social)
function parrainReadyCount() {
  const d = parrainage.data;
  if (!d) return 0;
  let n = 0;
  if (d.parrain && d.niveau >= PARRAIN_LEVEL && !parrainClaimed("moi", d.parrain.recu)) n++;
  for (const f of d.filleuls) if (Number(f.niveau) >= PARRAIN_LEVEL && !parrainClaimed(String(f.pseudo).toLowerCase(), f.recu)) n++;
  return n;
}

async function claimParrainReward(filleul) {
  const cred = getActiveCloudCredentials();
  if (!cred) return false;
  const id = filleul ? String(filleul).toLowerCase() : "moi";
  if (DEMO_MODE) {
    // Site de test : la vraie récompense reste intacte pour le vrai site
    if (state.parrainRecus.indexOf(id) !== -1) return false;
    state.parrainRecus.push(id);
  } else {
    const r = await cloudCall("parrain_recuperer", { p_key: cred.key, p_hash: cred.hash, p_filleul: filleul || null });
    if (!r.ok || r.data !== "ok") {
      showToast(r.ok && r.data === "trop_tot" ? `Il faut atteindre le niveau ${PARRAIN_LEVEL}.` : r.ok && r.data === "deja" ? "Déjà récupéré." : "Impossible pour l'instant, réessaie.");
      fetchParrainage(true);
      return false;
    }
  }
  giveReward(PARRAIN_REWARD);
  saveState();
  renderAll();
  showToast("Booster Shiny reçu ! Ouvre-le dans Boosters.");
  await fetchParrainage(true);
  return true;
}

// ---------- Le panneau « Inviter des amis » ----------
function parrainRowHTML(name, niveau, claimed, id) {
  const lv = Math.min(niveau, PARRAIN_LEVEL);
  const ready = niveau >= PARRAIN_LEVEL;
  const right = claimed
    ? '<span class="pr-done">Reçu ✓</span>'
    : ready
      ? `<button type="button" class="pr-claim" data-claim="${escapeHTML(id)}">Récupérer</button>`
      : `<span class="pr-lv">Niv. ${niveau} / ${PARRAIN_LEVEL}</span>`;
  return `<div class="st-row pr-row">
      <span class="fr-main"><b>${escapeHTML(name)}</b>
        <span class="pr-bar" aria-hidden="true"><i style="width:${(lv / PARRAIN_LEVEL) * 100}%"></i></span></span>
      ${right}
    </div>`;
}

function openParrainage() {
  const box = document.createElement("div");
  box.className = "fr-sheet pr-sheet";
  const close = openSheet({ title: "Inviter des amis", content: box, onClose: () => { if (isTabActive("friends")) renderFriends(); } });

  const render = () => {
    const d = parrainage.data;
    const link = parrainLink();
    const myRow = d && d.parrain
      ? `<p class="fr-cap"><span>Ton parrain</span></p>
         <div class="st-group">${parrainRowHTML(d.parrain.pseudo, d.niveau, parrainClaimed("moi", d.parrain.recu), "")}</div>`
      : d && d.debutant
        ? `<p class="fr-cap"><span>Un ami t'a invité ?</span></p>
           <form class="fr-addform pr-form">
             <label class="fr-field">${frIc("user")}<input type="text" maxlength="24" placeholder="Pseudo de ton parrain" autocomplete="off" autocapitalize="off" enterkeyhint="send" /></label>
             <button type="submit" class="st-done">Valider</button>
           </form>`
        : "";
    const kids = d ? d.filleuls : [];
    box.innerHTML = `
      <div class="pr-gift">
        <img src="img/boosters/shiny.webp" alt="" onerror="this.src='img/boosters/standard.webp'" />
        <p>Quand ton ami atteint le <b>niveau ${PARRAIN_LEVEL}</b>, vous gagnez <b>chacun 1 Booster Shiny</b>.</p>
      </div>
      <div class="pr-link"><span>${escapeHTML(link.replace(/^https:\/\//, ""))}</span></div>
      <button type="button" class="st-done" data-share>Partager mon lien</button>
      ${kids.length ? `<p class="fr-cap"><span>Tes filleuls</span><span>${kids.length}</span></p>
        <div class="st-group">${kids.map(f => parrainRowHTML(f.pseudo, Number(f.niveau) || 1, parrainClaimed(String(f.pseudo).toLowerCase(), f.recu), f.pseudo)).join("")}</div>` : ""}
      ${myRow}
      ${d ? "" : '<p class="fr-tip">Chargement…</p>'}`;

    box.querySelector("[data-share]").addEventListener("click", () => shareParrainLink(link));
    box.querySelectorAll("[data-claim]").forEach(b => b.addEventListener("click", async () => {
      b.disabled = true;
      await claimParrainReward(b.dataset.claim || null);
      if (box.isConnected) render();
    }));
    const form = box.querySelector(".pr-form");
    if (form) form.addEventListener("submit", async e => {
      e.preventDefault();
      const ok = await linkParrain(form.querySelector("input").value, false);
      if (ok && box.isConnected) render();
    });
  };
  render();
  fetchParrainage(true).then(() => { if (box.isConnected) render(); });
  return close;
}

async function shareParrainLink(link) {
  const text = `Viens collectionner des cartes Pokémon avec moi sur Stellaire TCG ! Avec mon lien, on gagne chacun un Booster Shiny.`;
  if (navigator.share) {
    try { await navigator.share({ title: "Stellaire TCG", text, url: link }); return; } catch (e) { if (e && e.name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${link}`);
    showToast("Lien copié : colle-le à tes amis !");
  } catch (e) {
    showToast(link);
  }
}

setTimeout(() => fetchParrainage(), 5000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") fetchParrainage(); });
