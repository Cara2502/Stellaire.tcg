// ============================================================
// Stellaire TCG — Connexion Discord (récupération de compte)
//
// 1. Dans son profil, le joueur lie son compte Discord à son compte du jeu.
// 2. S'il oublie son mot de passe : « Récupérer avec Discord » → il se connecte
//    à Discord, et choisit un nouveau mot de passe.
//
// Discord sert UNIQUEMENT à prouver « c'est bien moi ». Le jeu continue de
// fonctionner avec pseudo + mot de passe. La session Discord est fermée juste après.
// À activer dans Supabase : Authentication → Providers → Discord.
// Fonctions Supabase : supabase/mise-a-jour-2.3-comptes.sql
// ============================================================

const DISCORD_ACTION_KEY = "stellaire_discord_action";
let discordRecoverAccount = null; // { pseudo_key, pseudo } pendant la récupération

// Vérifie que la connexion Discord est activée côté Supabase (sinon on évite une page d'erreur)
async function isDiscordEnabled() {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const json = await res.json();
    return !!(json && json.external && json.external.discord);
  } catch (e) {
    return false;
  }
}

// Part sur la page Discord. Au retour, handleDiscordReturn() termine l'action.
async function startDiscord(action) {
  const client = getSupabaseClient();
  if (!client) return;
  if (!(await isDiscordEnabled())) {
    showToast("La connexion Discord n'est pas encore activée sur le site.");
    return;
  }
  try { sessionStorage.setItem(DISCORD_ACTION_KEY, action); } catch (e) {}
  const { error } = await client.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: window.location.origin + window.location.pathname, scopes: "identify" }
  });
  if (error) {
    try { sessionStorage.removeItem(DISCORD_ACTION_KEY); } catch (e) {}
    showToast("Impossible d'ouvrir Discord pour l'instant.");
  }
}

async function endDiscordSession() {
  const client = getSupabaseClient();
  try { if (client) await client.auth.signOut(); } catch (e) {}
}

// Au chargement de la page : sommes-nous de retour de Discord ?
async function handleDiscordReturn() {
  let action = null;
  try { action = sessionStorage.getItem(DISCORD_ACTION_KEY); } catch (e) {}
  const params = new URLSearchParams(window.location.search);
  const cameBack = params.has("code") || params.has("error");
  if (!action) {
    if (cameBack) window.history.replaceState(null, "", window.location.pathname);
    return;
  }
  try { sessionStorage.removeItem(DISCORD_ACTION_KEY); } catch (e) {}

  const client = getSupabaseClient();
  if (!client) return;
  let session = null;
  try {
    const { data } = await client.auth.getSession(); // lit automatiquement le retour de Discord
    session = data && data.session;
  } catch (e) {}
  window.history.replaceState(null, "", window.location.pathname);

  if (!session) {
    showToast("Connexion Discord annulée.");
    return;
  }
  if (action === "link") {
    await finishDiscordLink();
    await endDiscordSession();
  } else if (action === "recover") {
    await startDiscordRecovery(); // la session est fermée à la fin de la récupération
  } else {
    await endDiscordSession();
  }
}

// ---- Lier ----
async function finishDiscordLink() {
  if (!state.activeAccount) {
    showToast("Connecte-toi à ton compte du jeu avant de lier Discord.");
    return;
  }
  const key = state.activeAccount.toLowerCase();
  const rec = loadAccountsVault()[key];
  if (!rec || !rec.cloudHash) {
    showToast("Reconnecte-toi une fois avec ton mot de passe, puis réessaie.");
    return;
  }
  const { data, error } = await getSupabaseClient().rpc("discord_lier", { p_key: key, p_hash: rec.cloudHash });
  if (error) {
    showToast("Liaison impossible pour l'instant.");
    return;
  }
  const messages = {
    ok: "✅ Compte Discord lié ! Tu pourras récupérer ton compte si tu oublies ton mot de passe.",
    deja_lie_ailleurs: "Ce compte Discord est déjà lié à un autre compte du jeu.",
    auth: "Reconnecte-toi avec ton mot de passe, puis réessaie.",
    no_session: "Connexion Discord expirée, réessaie."
  };
  if (data === "ok") {
    state.profile.discordLinked = true;
    saveState();
    renderAll();
  }
  showToast(messages[data] || "Liaison impossible.");
}

async function unlinkDiscord() {
  if (!state.activeAccount) return;
  if (!window.confirm("Délier ton compte Discord ? Tu ne pourras plus t'en servir pour récupérer ton compte.")) return;
  const key = state.activeAccount.toLowerCase();
  const rec = loadAccountsVault()[key];
  if (!rec || !rec.cloudHash) {
    showToast("Reconnecte-toi une fois avec ton mot de passe, puis réessaie.");
    return;
  }
  const { data, error } = await getSupabaseClient().rpc("discord_delier", { p_key: key, p_hash: rec.cloudHash });
  if (!error && data === "ok") {
    state.profile.discordLinked = false;
    saveState();
    renderAll();
    showToast("Compte Discord délié.");
  } else {
    showToast("Impossible de délier pour l'instant.");
  }
}

// ---- Récupérer ----
async function startDiscordRecovery() {
  const { data, error } = await getSupabaseClient().rpc("discord_mon_compte");
  const status = data && data.status;
  if (error || status !== "ok") {
    await endDiscordSession();
    showToast(status === "not_linked"
      ? "Aucun compte du jeu n'est lié à ce Discord. Contacte Cara25 ou Ronflex."
      : "Récupération impossible pour l'instant.");
    return;
  }
  discordRecoverAccount = { pseudo_key: data.pseudo_key, pseudo: data.pseudo };
  document.getElementById("recoverPseudo").textContent = data.pseudo;
  document.getElementById("recoverPassword").value = "";
  document.getElementById("recoverPassword2").value = "";
  document.getElementById("recoverModal").classList.add("open");
}

async function closeRecovery() {
  discordRecoverAccount = null;
  document.getElementById("recoverModal").classList.remove("open");
  await endDiscordSession();
}

document.getElementById("recoverSubmitBtn").addEventListener("click", async () => {
  if (!discordRecoverAccount) return;
  const pw = document.getElementById("recoverPassword").value || "";
  const pw2 = document.getElementById("recoverPassword2").value || "";
  if (pw.length < 6) { showToast("Le mot de passe doit faire au moins 6 caractères."); return; }
  if (pw !== pw2) { showToast("Les deux mots de passe ne sont pas identiques."); return; }
  if (!CAN_STRONG_HASH) { showToast("Ouvre le site en HTTPS pour changer ton mot de passe."); return; }

  const btn = document.getElementById("recoverSubmitBtn");
  btn.disabled = true;
  try {
    const { pseudo_key, pseudo } = discordRecoverAccount;
    const newHash = await cloudDeriveHash(pseudo, pw);
    const { data, error } = await getSupabaseClient().rpc("discord_recuperer", { p_key: pseudo_key, p_nouveau_hash: newHash });
    if (error || data !== "ok") {
      showToast("Échec de la récupération, réessaie.");
      return;
    }
    await closeRecovery();
    // Connexion automatique avec le nouveau mot de passe
    if (state.activeAccount && state.activeAccount.toLowerCase() !== pseudo_key) {
      showToast(`Mot de passe changé ! Déconnecte-toi puis connecte-toi à « ${pseudo} ».`);
      return;
    }
    document.getElementById("accountPseudoInput").value = pseudo;
    document.getElementById("accountPasswordInput").value = pw;
    showToast("Mot de passe changé ! Connexion…");
    document.getElementById("loginOrRegisterBtn").click();
  } finally {
    btn.disabled = false;
  }
});

document.getElementById("recoverCancelBtn").addEventListener("click", closeRecovery);
document.getElementById("discordRecoverBtn").addEventListener("click", () => startDiscord("recover"));

// ---- Encadré « Sécurité du compte » dans le profil ----
function renderDiscordBox() {
  const box = document.getElementById("discordBox");
  if (!box) return;
  if (!state.activeAccount || state.testProfile) {
    box.innerHTML = '<p class="panel-desc">Crée un compte (bouton « Compte » en haut) pour pouvoir le lier à Discord.</p>';
    return;
  }
  if (state.profile.discordLinked) {
    box.innerHTML = `
      <div class="discord-status ok">✅ Discord lié : tu pourras récupérer ton compte si tu oublies ton mot de passe.</div>
      <button class="btn-secondary" type="button" id="discordUnlinkBtn">Délier Discord</button>`;
    document.getElementById("discordUnlinkBtn").addEventListener("click", unlinkDiscord);
  } else {
    box.innerHTML = `
      <div class="discord-status warn">⚠️ Si tu oublies ton mot de passe, tu perds ton compte. Lie ton Discord pour pouvoir le récupérer.</div>
      <button class="btn-discord" type="button" id="discordLinkBtn">Lier mon compte Discord</button>`;
    document.getElementById("discordLinkBtn").addEventListener("click", () => startDiscord("link"));
  }
}
