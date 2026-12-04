// ============================================================
// Stellaire TCG — Cadeaux et corrections de l'équipe
// Les admins déposent un « colis » dans la boîte aux lettres d'un joueur
// (Supabase, table cadeaux) ; le jeu du joueur le récupère et l'applique.
// Un colis peut AJOUTER ou RETIRER : pièces, boosters, boosters spéciaux,
// cartes (exemplaires), niveaux de cartes.
//
// Format d'un colis :
//   { coins: 500, boosters: 3, packs: { "legend": 1 }, cards: { "25_S": 1, "1_N": -2 },
//     levels: { "6_N": 5 } }
// ============================================================

const GIFT_LIMITS = { coins: 10000000, boosters: 10000, pack: 1000, card: 999 };
let giftCheckBusy = false;

function clampGift(n, max) {
  const v = Math.trunc(Number(n) || 0);
  return Math.max(-max, Math.min(max, v));
}

// Applique un colis à l'état du joueur. Renvoie la liste lisible de ce qui a changé.
function applyGift(contenu) {
  const lines = [];
  if (!contenu || typeof contenu !== "object") return lines;

  const coins = clampGift(contenu.coins, GIFT_LIMITS.coins);
  if (coins) {
    state.coins = Math.max(0, state.coins + coins);
    lines.push(`${coins > 0 ? "+" : ""}${formatNumber(coins)} pièces`);
  }
  const boosters = clampGift(contenu.boosters, GIFT_LIMITS.boosters);
  if (boosters) {
    state.boosters = Math.max(0, state.boosters + boosters);
    lines.push(`${boosters > 0 ? "+" : ""}${boosters} booster${Math.abs(boosters) > 1 ? "s" : ""}`);
  }
  if (contenu.packs && typeof contenu.packs === "object") {
    for (const [id, n] of Object.entries(contenu.packs)) {
      const q = clampGift(n, GIFT_LIMITS.pack);
      if (!q || !isValidPackId(id)) continue;
      const next = Math.max(0, (state.packs[id] || 0) + q);
      if (next > 0) state.packs[id] = next; else delete state.packs[id];
      lines.push(`${q > 0 ? "+" : ""}${q} ${getPackInfo(id).name}`);
    }
  }
  if (contenu.cards && typeof contenu.cards === "object") {
    for (const [key, n] of Object.entries(contenu.cards)) {
      const q = clampGift(n, GIFT_LIMITS.card);
      const card = isValidCardKey(key) ? cardKeyToCard(key) : null;
      if (!q || !card) continue;
      const before = state.collection[key] || 0;
      const after = Math.max(0, before + q);
      if (after > 0) state.collection[key] = after;
      else { delete state.collection[key]; delete state.cardLevels[key]; }
      if (before === 0 && after > 0) updateMissionProgress("m-2", 1);
      lines.push(`${q > 0 ? "+" : ""}${q} ${card.dex.name}${card.shiny ? " ✨" : ""}`);
    }
  }
  if (contenu.levels && typeof contenu.levels === "object") {
    for (const [key, lvl] of Object.entries(contenu.levels)) {
      const card = isValidCardKey(key) ? cardKeyToCard(key) : null;
      if (!card || !(state.collection[key] > 0)) continue;
      const v = Math.max(1, Math.min(MAX_CARD_LEVEL, Math.trunc(Number(lvl) || 1)));
      if (v > 1) state.cardLevels[key] = v; else delete state.cardLevels[key];
      lines.push(`${card.dex.name}${card.shiny ? " ✨" : ""} niveau ${v}`);
    }
  }
  return lines;
}

// Texte court d'un colis (fiche admin, historique)
function describeGift(contenu) {
  if (!contenu || typeof contenu !== "object") return "—";
  const parts = [];
  const sign = n => (n > 0 ? "+" : "") + formatNumber(n);
  if (Number(contenu.coins)) parts.push(`${sign(Number(contenu.coins))} pièces`);
  if (Number(contenu.boosters)) parts.push(`${sign(Number(contenu.boosters))} boosters`);
  for (const [id, n] of Object.entries(contenu.packs || {})) if (Number(n) && isValidPackId(id)) parts.push(`${sign(Number(n))} ${getPackInfo(id).name}`);
  for (const [k, n] of Object.entries(contenu.cards || {})) {
    const c = isValidCardKey(k) ? cardKeyToCard(k) : null;
    if (c && Number(n)) parts.push(`${sign(Number(n))} ${c.dex.name}${c.shiny ? " ✨" : ""}`);
  }
  for (const [k, v] of Object.entries(contenu.levels || {})) {
    const c = isValidCardKey(k) ? cardKeyToCard(k) : null;
    if (c) parts.push(`${c.dex.name}${c.shiny ? " ✨" : ""} → niv. ${v}`);
  }
  return parts.join(" • ") || "—";
}

// Récupère les colis en attente (sur le vrai site uniquement : la démo n'a pas de vraie progression)
async function checkGifts() {
  if (DEMO_MODE || giftCheckBusy || !state.activeAccount) return;
  const cred = getActiveCloudCredentials();
  if (!cred || !cloudState.pulled) return; // d'abord relire la sauvegarde en ligne
  giftCheckBusy = true;
  try {
    const r = await cloudCall("tcg_cadeaux", { p_key: cred.key, p_hash: cred.hash });
    const list = r.ok && r.data && r.data.status === "ok" && Array.isArray(r.data.cadeaux) ? r.data.cadeaux : [];
    if (!list.length) return;
    const received = list.map(g => ({ lines: applyGift(g.contenu), message: g.message || "", par: g.par || "" }));
    saveState();
    clearTimeout(accountSyncTimer);
    syncActiveAccountSave(); // la sauvegarde en ligne contient tout de suite le cadeau
    renderAll();
    showGiftsReceived(received);
  } finally {
    giftCheckBusy = false;
  }
}

function showGiftsReceived(received) {
  const box = document.createElement("div");
  box.className = "gift-box";
  box.innerHTML = `
    <div class="gift-hero" aria-hidden="true"><span class="gift-icon">🎁</span></div>
    <h3 class="gift-title">${received.length > 1 ? `${received.length} colis de l'équipe` : "Un colis de l'équipe !"}</h3>
    ${received.map(g => `
      <div class="gift-item">
        ${g.message ? `<p class="gift-msg">« ${escapeHTML(g.message)} »${g.par ? ` <span>— ${escapeHTML(g.par)}</span>` : ""}</p>` : ""}
        <ul>${g.lines.map(l => `<li>${escapeHTML(l)}</li>`).join("") || "<li>Rien à appliquer</li>"}</ul>
      </div>`).join("")}
    <button type="button" class="btn-primary btn-block" data-close>Super, merci !</button>`;
  const close = openSheet({ content: box });
  box.querySelector("[data-close]").addEventListener("click", close);
}

// Vérifie de temps en temps (toutes les 5 minutes, page affichée) et au retour
// sur la page (au plus une fois par minute) : moins de lectures Supabase
let lastGiftCheck = 0;
function checkGiftsSoon() {
  if (document.hidden || Date.now() - lastGiftCheck < 60000) return;
  lastGiftCheck = Date.now();
  checkGifts();
}
setInterval(checkGiftsSoon, 300000);
document.addEventListener("visibilitychange", checkGiftsSoon);
