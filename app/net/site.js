// ============================================================
// Stellaire TCG — État du site
// Maintenance (pilotée depuis l'onglet Admin), vérification du compte
// admin et compteur de visites.
// Pendant une maintenance, les joueurs voient un écran d'attente ; les
// admins connectés et le site de test continuent normalement.
// ============================================================
import { state, notify } from "../core/store.js";
import { DEMO_MODE, getTodayKey } from "../core/config.js";
import { html, el, $ } from "../core/dom.js";
import { call, selectRows } from "./api.js";
import { credentials, isAdminAccount } from "./accounts.js";

const DEFAULT_MESSAGE = "Le site est en maintenance. On revient très vite !";
export const maintenance = { on: false, message: "" };
let overlay = null;
let openAccount = () => {};
// L'écran de maintenance propose « Connexion admin » : main.js fournit la fenêtre de connexion
export function setAccountOpener(fn) { openAccount = fn; }

export function applyMaintenance() {
  const privileged = state.adminUnlocked || DEMO_MODE;
  const blocking = maintenance.on && !privileged;
  if (blocking && !overlay) {
    overlay = el(html`
      <div class="gate" role="alertdialog" aria-label="Maintenance en cours">
        <img class="gate-logo" src="icons/icon-192.png" alt="" width="76" height="76">
        <h2>Maintenance en cours</h2>
        <p data-msg></p>
        <div class="gate-actions"><button class="btn btn-ghost" type="button">Connexion admin</button></div>
        <p class="gate-note">Développé par <strong>Cara25</strong> et <strong>Ronflex</strong></p>
      </div>`);
    overlay.querySelector("button").addEventListener("click", () => openAccount());
    document.body.append(overlay);
  }
  if (overlay) {
    overlay.hidden = !blocking;
    overlay.querySelector("[data-msg]").textContent = maintenance.message || DEFAULT_MESSAGE;
  }
  document.body.classList.toggle("has-gate", !!document.querySelector(".gate:not([hidden])"));
  const banner = $("#maintBanner");
  if (banner) {
    banner.hidden = !(maintenance.on && privileged);
    banner.textContent = DEMO_MODE
      ? "Le site officiel est en maintenance. Le site de test, lui, reste ouvert."
      : "Maintenance en cours : seuls les admins voient le site.";
  }
  notify("site");
}

let lastPoll = 0;
// onReturn : retour sur la page → pas plus d'une lecture par minute
export async function pollMaintenance(onReturn = false) {
  if (onReturn && Date.now() - lastPoll < 60000) return;
  lastPoll = Date.now();
  const r = await selectRows("site_config", "select=value&key=eq.maintenance&limit=1");
  if (!r.ok || !Array.isArray(r.data) || !r.data[0]) return;
  const value = r.data[0].value || {};
  maintenance.on = value.on === true;
  maintenance.message = typeof value.message === "string" ? value.message.slice(0, 200) : "";
  applyMaintenance();
}

// ---------- Compte admin : confirmé par Supabase, jamais enregistré ----------
let checkingAdmin = false;
function setAdmin(on) {
  if (!!state.adminUnlocked === !!on) return;
  state.adminUnlocked = !!on;
  applyMaintenance();
  notify("account");
}
export async function verifyAdmin() {
  if (checkingAdmin) return;
  const cred = credentials();
  if (!isAdminAccount() || !cred) { setAdmin(false); return; }
  checkingAdmin = true;
  try {
    const r = await call("admin_stats", { p_key: cred.key, p_hash: cred.hash });
    setAdmin(r.ok && !!r.data && r.data.status === "ok");
  } finally {
    checkingAdmin = false;
  }
}

// Une visite par navigateur et par jour (jamais sur le site de test)
export function countVisit() {
  if (DEMO_MODE) return;
  const today = getTodayKey();
  try {
    if (localStorage.getItem("stellaire_visit_day") === today) return;
    localStorage.setItem("stellaire_visit_day", today);
  } catch (e) { return; }
  call("compter_visite", {});
}

// Maintenance relue toutes les 3 minutes, seulement quand la page est affichée
export function initSite() {
  applyMaintenance();
  pollMaintenance();
  setInterval(() => { if (!document.hidden) pollMaintenance(); }, 180000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pollMaintenance(true); });
  countVisit();
  verifyAdmin();
}
