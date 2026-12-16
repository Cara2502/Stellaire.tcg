// ============================================================
// Stellaire TCG — Appli installable (PWA)
// Enregistre le service worker (sw.js) et affiche, dans le Profil,
// comment installer le jeu sur l'écran d'accueil du téléphone.
// ============================================================

let installPromptEvent = null;

function isInstalledApp() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function renderInstallPanel() {
  const panel = document.getElementById("installPanel");
  const btn = document.getElementById("installAppBtn");
  const text = document.getElementById("installText");
  if (!panel) return;
  if (isInstalledApp()) {
    panel.style.display = "none";
  } else if (installPromptEvent) {
    // Android / Chrome : le navigateur peut installer directement
    panel.style.display = "";
    btn.style.display = "";
    text.textContent = "Ajoute Stellaire sur ton écran d'accueil : il s'ouvrira en plein écran, comme une vraie appli.";
  } else if (isIOS()) {
    // iPhone : pas de bouton possible, on explique la manip dans Safari
    panel.style.display = "";
    btn.style.display = "none";
    text.textContent = "Sur iPhone : dans Safari, touche le bouton Partager (carré avec une flèche), puis « Sur l'écran d'accueil ».";
  } else {
    panel.style.display = "none";
  }
}

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  installPromptEvent = e;
  renderInstallPanel();
});

window.addEventListener("appinstalled", () => {
  installPromptEvent = null;
  renderInstallPanel();
  showToast("📲 Stellaire est installé sur ton écran d'accueil !");
});

document.getElementById("installAppBtn").addEventListener("click", async () => {
  if (!installPromptEvent) return;
  installPromptEvent.prompt();
  await installPromptEvent.userChoice;
  installPromptEvent = null;
  renderInstallPanel();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    // Une fois le jeu affiché : le téléphone garde en avance les images de l'interface
    // (boosters, bannières, décors…), pour qu'elles s'affichent sans attendre
    navigator.serviceWorker.ready.then(reg => {
      setTimeout(() => { if (reg.active) reg.active.postMessage("warm-ui"); }, 2500);
    }).catch(() => {});
  });
}
