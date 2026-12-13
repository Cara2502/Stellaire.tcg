// ============================================================
// Stellaire TCG — Admin : outils communs
// Ce qui sert à la fois à la page Admin et à la fiche d'un joueur :
// l'appel au serveur (avec la preuve du compte admin), les messages
// d'erreur, les étiquettes d'un joueur, le changement de mot de passe
// et le rôle de testeur.
// La vraie protection est côté serveur : chaque fonction admin revérifie
// le pseudo et l'empreinte du mot de passe.
// ============================================================
import { state } from "../core/store.js";
import { html } from "../core/dom.js";
import { toast, openSheet, confirmDialog, busy } from "../core/ui.js";
import { call } from "../net/api.js";
import { credentials, cloudHash, ADMIN_PSEUDOS, CAN_HASH } from "../net/accounts.js";

export const RECONNECT = "Reconnecte-toi avec ton compte admin.";

// Appelle une fonction admin. Sans compte admin connecté, rien ne part : { refused: true }.
export async function adminCall(fn, params = {}) {
  const cred = credentials();
  if (!state.adminUnlocked || !cred) return { ok: false, data: null, refused: true };
  return call(fn, { p_key: cred.key, p_hash: cred.hash, ...params });
}

// Résume une réponse en un mot : "ok", "denied", "offline", ou le mot renvoyé par le serveur
export function statusOf(r) {
  if (!r || r.refused) return "denied";
  if (!r.ok) return "offline";
  if (typeof r.data === "string") return r.data;
  if (r.data && typeof r.data.status === "string") return r.data.status;
  return "unknown";
}

const COMMON_ERRORS = {
  denied: RECONNECT,
  auth: "Ton mot de passe n'est plus valide : reconnecte-toi.",
  forbidden: "Ce compte n'est pas admin.",
  offline: "Le serveur ne répond pas. Réessaie dans un instant."
};
// Phrase à afficher pour une réponse qui n'est pas « ok »
export const failText = (status, messages = {}) => messages[status] || COMMON_ERRORS[status] || "Ça n'a pas marché. Réessaie.";

// ---------- Petites aides d'affichage ----------
export function timeAgo(when) {
  if (when == null || when === "") return "jamais";
  const ms = Date.now() - new Date(when).getTime();
  if (!Number.isFinite(ms)) return "jamais";
  const min = Math.floor(ms / 60000);
  if (min < 2) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "hier" : `il y a ${d} jours`;
}

export const isAdminPseudo = pseudo => ADMIN_PSEUDOS.includes(String(pseudo || "").toLowerCase());

// Pastille ronde avec l'initiale du joueur (couleur tirée de son pseudo)
export function initialHTML(pseudo, size = 40) {
  const text = String(pseudo || "?");
  let hue = 0;
  for (const ch of text) hue = (hue * 31 + ch.codePointAt(0)) % 360;
  return html`<span class="avatar ad-initial" style="--size:${size}px;--bgc:hsl(${hue} 46% 34%)" aria-hidden="true">${([...text][0] || "?").toUpperCase()}</span>`;
}

// Étiquettes d'un joueur : admin, testeur, Discord, bloqué, alertes
export function badgesHTML({ pseudo, tester, discord, locked, lockedText, alerts }) {
  return html`
    ${isAdminPseudo(pseudo) ? html`<span class="tag gold">admin</span>` : ""}
    ${tester ? html`<span class="tag ad-tag-test">testeur</span>` : ""}
    ${discord ? html`<span class="tag ad-tag-discord">Discord</span>` : ""}
    ${locked ? html`<span class="tag red">${lockedText || "bloqué"}</span>` : ""}
    ${alerts > 0 ? html`<span class="tag red" title="Gros gain de cartes d'un coup : à vérifier">${alerts} alerte${alerts > 1 ? "s" : ""}</span>` : ""}`;
}

export async function copyText(text, okMessage) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMessage, "good");
  } catch (e) {
    toast("Copie impossible sur cet appareil.", "bad");
  }
}

// ---------- Prévenir la page Admin qu'une fiche a changé quelque chose ----------
// what : "testers" (liste des testeurs), "players" (relire les chiffres), "alerts" (detail : { key, all })
const listeners = new Set();
export function onAdminChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function adminChanged(what, detail) {
  for (const fn of listeners) {
    try { fn(what, detail); } catch (e) { console.error(e); }
  }
}

// ---------- Testeurs ----------
// Retirer un testeur demande une confirmation. Renvoie true si le changement est fait.
export async function setTester(pseudo, add, button) {
  if (!add) {
    const sure = await confirmDialog({
      danger: true,
      title: "Retirer ce testeur ?",
      text: `${pseudo} ne pourra plus entrer sur le site de test. Son vrai compte ne change pas.`,
      ok: "Retirer"
    });
    if (!sure) return false;
  }
  const done = await busy(button, async () => {
    const r = await adminCall(add ? "admin_testeur_ajouter" : "admin_testeur_retirer", { p_cible: pseudo.toLowerCase() });
    const status = statusOf(r);
    if (status !== "ok") {
      toast(failText(status, { not_found: `Aucun compte nommé « ${pseudo} ».` }), "bad");
      return false;
    }
    toast(add ? `${pseudo} est maintenant testeur.` : `${pseudo} n'est plus testeur.`, "good");
    adminChanged("testers");
    return true;
  });
  return done === true;
}

// ---------- Mot de passe oublié d'un joueur ----------
// Le nouveau mot de passe est transformé en empreinte ICI, dans le navigateur de l'admin
// (même calcul qu'à la connexion) : seul ce résultat part au serveur. Rien n'est gardé ni affiché.
export function openPasswordReset(pseudo = "") {
  const sheet = openSheet({
    title: "Nouveau mot de passe",
    className: "ad-pwd",
    body: html`
      <p class="hint">Vérifie que c'est bien le joueur qui demande, puis envoie-lui le nouveau mot de passe en privé. Ses cartes ne changent pas.</p>
      <label class="field">
        <span>Pseudo du joueur</span>
        <input class="input" name="target" type="text" maxlength="24" autocomplete="off" autocapitalize="none" spellcheck="false" value="${pseudo}">
      </label>
      <div class="field">
        <span>Nouveau mot de passe (6 caractères minimum)</span>
        <div class="ad-pwd-row">
          <input class="input" name="secret" type="password" maxlength="48" autocomplete="new-password" aria-label="Nouveau mot de passe">
          <button class="btn" type="button" data-act="see" aria-pressed="false">Voir</button>
        </div>
      </div>
      <p class="form-error" role="alert"></p>`,
    foot: html`<button class="btn btn-gold btn-block" type="button" data-act="save">Changer le mot de passe</button>`
  });
  const node = sheet.node;
  const target = node.querySelector('[name="target"]');
  const secret = node.querySelector('[name="secret"]');
  const error = node.querySelector(".form-error");
  const save = node.querySelector('[data-act="save"]');
  const see = node.querySelector('[data-act="see"]');

  see.addEventListener("click", () => {
    const visible = secret.type === "password";
    secret.type = visible ? "text" : "password";
    see.textContent = visible ? "Cacher" : "Voir";
    see.setAttribute("aria-pressed", visible);
  });

  async function submit() {
    const name = target.value.trim();
    const password = secret.value;
    error.textContent = "";
    if (name.length < 2) { error.textContent = "Entre le pseudo du joueur."; target.focus(); return; }
    if (password.length < 6) { error.textContent = "Le mot de passe doit faire au moins 6 caractères."; secret.focus(); return; }
    if (!CAN_HASH) { error.textContent = "Impossible ici : ouvre le site en HTTPS."; return; }
    const sure = await confirmDialog({
      title: "Changer ce mot de passe ?",
      text: `L'ancien mot de passe de ${name} ne marchera plus.`,
      ok: "Changer"
    });
    if (!sure) return;
    await busy(save, async () => {
      let hash;
      try { hash = await cloudHash(name, password); } catch (e) { hash = null; }
      if (!hash) { error.textContent = "Calcul impossible sur cet appareil."; return; }
      const r = await adminCall("admin_reinitialiser_mdp", { p_cible: name.toLowerCase(), p_nouveau_hash: hash });
      const status = statusOf(r);
      if (status !== "ok") {
        const text = failText(status, {
          not_found: `Aucun compte nommé « ${name} ».`,
          invalid: "Le serveur a refusé ce mot de passe. Réessaie.",
          auth: "Ton propre mot de passe n'est plus valide : reconnecte-toi."
        });
        error.textContent = text;
        toast(text, "bad");
        return;
      }
      secret.value = "";
      toast(`Mot de passe de « ${name} » changé ! Envoie-le-lui en message privé.`, "good");
      sheet.close();
    });
  }
  save.addEventListener("click", submit);
  secret.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
  (pseudo ? secret : target).focus({ preventScroll: true });
}
