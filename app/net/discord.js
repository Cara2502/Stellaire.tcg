// ============================================================
// Stellaire TCG — Discord (récupération de compte)
// 1. Dans son profil, le joueur lie son compte Discord à son compte du jeu.
// 2. S'il oublie son mot de passe : « Récupérer avec Discord », il se connecte
//    à Discord et choisit un nouveau mot de passe.
// Discord sert UNIQUEMENT à prouver « c'est bien moi » : la session Discord est
// fermée juste après. La bibliothèque Supabase n'est chargée que pour ça.
// ============================================================
import { state, commit } from "../core/store.js";
import { html } from "../core/dom.js";
import { toast, openSheet, confirmDialog, busy } from "../core/ui.js";
import { SUPABASE_URL, SUPABASE_KEY, call } from "./api.js";
import { credentials, cloudHash, CAN_HASH } from "./accounts.js";

const ACTION_KEY = "stellaire_discord_action";
// Version figée + empreinte : si le fichier du CDN était modifié, le navigateur refuserait de l'exécuter
const LIB_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.min.js";
const LIB_SRI = "sha384-UagCvVPT5XXA0Hx+nJYUAGBFseHT9zBgpJMSebsAxl9lciTwbT+39j5VfRjdP5Tp";

let clientPromise = null;
function getClient() {
  if (!clientPromise) {
    clientPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = LIB_URL;
      script.integrity = LIB_SRI;
      script.crossOrigin = "anonymous";
      script.referrerPolicy = "no-referrer";
      script.onload = () => resolve(window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true }
      }));
      script.onerror = () => { clientPromise = null; reject(new Error("supabase-js")); };
      document.head.append(script);
    }).catch(() => null);
  }
  return clientPromise;
}
// Appel d'une fonction qui a besoin de la session Discord
async function sessionCall(client, fn, params = {}) {
  try {
    const { data, error } = await client.rpc(fn, params);
    return error ? { ok: false } : { ok: true, data };
  } catch (e) { return { ok: false }; }
}
async function endSession(client) {
  try { if (client) await client.auth.signOut(); } catch (e) {}
}
async function isEnabled() {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const json = await res.json();
    return !!(json && json.external && json.external.discord);
  } catch (e) { return false; }
}

// Part sur la page Discord ("link" ou "recover"). Au retour, handleDiscordReturn() termine.
export async function startDiscord(action) {
  if (!(await isEnabled())) { toast("La connexion Discord n'est pas encore activée sur le site."); return; }
  const client = await getClient();
  if (!client) { toast("Impossible d'ouvrir Discord pour l'instant.", "bad"); return; }
  try { sessionStorage.setItem(ACTION_KEY, action); } catch (e) {}
  const { error } = await client.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: location.origin + location.pathname, scopes: "identify" }
  });
  if (error) {
    try { sessionStorage.removeItem(ACTION_KEY); } catch (e) {}
    toast("Impossible d'ouvrir Discord pour l'instant.", "bad");
  }
}

async function finishLink(client) {
  const cred = credentials();
  if (!cred) { toast("Connecte-toi à ton compte du jeu (avec ton mot de passe) avant de lier Discord."); return; }
  const r = await sessionCall(client, "discord_lier", { p_key: cred.key, p_hash: cred.hash });
  if (!r.ok) { toast("Liaison impossible pour l'instant.", "bad"); return; }
  const messages = {
    ok: "Compte Discord lié ! Tu pourras récupérer ton compte si tu oublies ton mot de passe.",
    deja_lie_ailleurs: "Ce compte Discord est déjà lié à un autre compte du jeu.",
    auth: "Reconnecte-toi avec ton mot de passe, puis réessaie.",
    no_session: "Connexion Discord expirée, réessaie."
  };
  if (r.data === "ok") {
    state.profile.discordLinked = true;
    commit("profile");
  }
  toast(messages[r.data] || "Liaison impossible.", r.data === "ok" ? "good" : "bad");
}

export async function unlinkDiscord() {
  const cred = credentials();
  if (!cred) { toast("Reconnecte-toi une fois avec ton mot de passe, puis réessaie."); return; }
  if (!(await confirmDialog({ title: "Délier ton compte Discord ?", text: "Tu ne pourras plus t'en servir pour récupérer ton compte.", ok: "Délier", danger: true }))) return;
  const r = await call("discord_delier", { p_key: cred.key, p_hash: cred.hash });
  if (r.ok && r.data === "ok") {
    state.profile.discordLinked = false;
    commit("profile");
    toast("Compte Discord délié.");
  } else toast("Impossible de délier pour l'instant.", "bad");
}

// Compte retrouvé grâce à Discord : choix d'un nouveau mot de passe
async function recover(client, login) {
  const r = await sessionCall(client, "discord_mon_compte");
  const data = r.ok ? r.data : null;
  if (!data || data.status !== "ok") {
    await endSession(client);
    toast(data && data.status === "not_linked"
      ? "Aucun compte du jeu n'est lié à ce Discord. Contacte Cara25 ou Ronflex."
      : "Récupération impossible pour l'instant.", "bad");
    return;
  }
  const sheet = openSheet({
    title: "Nouveau mot de passe",
    onClose: () => endSession(client),
    body: html`
      <p class="hint">Compte retrouvé grâce à Discord : <strong>${data.pseudo}</strong>. Choisis un nouveau mot de passe (tes cartes ne changent pas).</p>
      <form class="form-stack" novalidate>
        <input class="input" name="a" type="password" maxlength="48" placeholder="Nouveau mot de passe (6 caractères min.)" autocomplete="new-password">
        <input class="input" name="b" type="password" maxlength="48" placeholder="Répète le mot de passe" autocomplete="new-password">
        <p class="form-error" data-error hidden></p>
        <button class="btn btn-gold btn-block" type="submit">Valider</button>
      </form>`
  });
  const form = sheet.body.querySelector("form");
  const error = form.querySelector("[data-error]");
  const fail = text => { error.textContent = text; error.hidden = false; };
  form.addEventListener("submit", e => {
    e.preventDefault();
    const pw = form.a.value;
    if (pw.length < 6) return fail("Le mot de passe doit faire au moins 6 caractères.");
    if (pw !== form.b.value) return fail("Les deux mots de passe ne sont pas identiques.");
    if (!CAN_HASH) return fail("Ouvre le site en HTTPS pour changer ton mot de passe.");
    busy(form.querySelector("button"), async () => {
      const hash = await cloudHash(data.pseudo, pw);
      const res = await sessionCall(client, "discord_recuperer", { p_key: data.pseudo_key, p_nouveau_hash: hash });
      if (!res.ok || res.data !== "ok") return fail("Échec de la récupération, réessaie.");
      sheet.close();
      if (state.activeAccount && state.activeAccount.toLowerCase() !== data.pseudo_key) {
        toast(`Mot de passe changé ! Déconnecte-toi puis connecte-toi à « ${data.pseudo} ».`, "good");
        return;
      }
      const result = await login(data.pseudo, pw);
      toast(result.ok ? "Mot de passe changé ! " + result.message : result.message, result.ok ? "good" : "bad");
    });
  });
}

// Au chargement de la page : sommes-nous de retour de Discord ?
// login : fonction de connexion (fournie par boot.js)
export async function handleDiscordReturn(login) {
  let action = null;
  try { action = sessionStorage.getItem(ACTION_KEY); } catch (e) {}
  const params = new URLSearchParams(location.search);
  const cameBack = params.has("code") || params.has("error");
  if (!action) {
    if (cameBack) history.replaceState(history.state, "", location.pathname);
    return;
  }
  try { sessionStorage.removeItem(ACTION_KEY); } catch (e) {}
  const client = await getClient();
  if (!client) return;
  let session = null;
  try { session = (await client.auth.getSession()).data.session; } catch (e) {}
  history.replaceState(history.state, "", location.pathname);
  if (!session) { toast("Connexion Discord annulée."); return; }
  if (action === "link") { await finishLink(client); await endSession(client); }
  else if (action === "recover") await recover(client, login);
  else await endSession(client);
}
