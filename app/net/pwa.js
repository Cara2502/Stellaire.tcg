// ============================================================
// Stellaire TCG — Appli installable
// Retient la proposition d'installation du navigateur (Android / Chrome)
// pour l'offrir depuis le Profil. Sur iPhone il n'y a pas de bouton
// possible : on explique la manip dans Safari.
// ============================================================
import { notify } from "../core/store.js";
import { toast } from "../core/ui.js";

let promptEvent = null;
export const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// "button" : le navigateur peut installer ; "ios" : expliquer la manip ; "" : rien à proposer
export const installMode = () => isInstalled() ? "" : promptEvent ? "button" : isIOS() ? "ios" : "";

export async function promptInstall() {
  if (!promptEvent) return;
  promptEvent.prompt();
  try { await promptEvent.userChoice; } catch (e) {}
  promptEvent = null;
  notify("site");
}

export function initPwa() {
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptEvent = e; notify("site"); });
  addEventListener("appinstalled", () => { promptEvent = null; notify("site"); toast("Stellaire est installé sur ton écran d'accueil !", "good"); });
  // Le service worker garde le site disponible hors ligne (pas en local : on veut toujours la dernière version)
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    const register = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") register(); else addEventListener("load", register);
  }
}
