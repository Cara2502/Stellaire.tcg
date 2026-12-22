// ============================================================
// Stellaire TCG — Démarrage
// Fenêtre de bienvenue, lancement du jeu et minuteries.
// Chargé en dernier : tous les autres fichiers sont prêts.
// ============================================================

// ---------- Fenêtre de bienvenue (une fois par visite, pour les invités) ----------
function welcomeSeen() {
  try { return sessionStorage.getItem("stellaire_welcome_seen") === "1"; } catch (e) { return false; }
}

function closeWelcome() {
  try { sessionStorage.setItem("stellaire_welcome_seen", "1"); } catch (e) {}
  document.getElementById("welcomeModal").classList.remove("open");
}

document.getElementById("welcomeGuestBtn").addEventListener("click", closeWelcome);
document.getElementById("welcomeCreateBtn").addEventListener("click", () => {
  closeWelcome();
  document.getElementById("openAccountModalBtn").click();
});

// ---------- Image de secours ----------
// Si une illustration n'existe pas (certains Shinys) ou si la miniature ne vient pas :
// une autre image du même Pokémon, puis de nouveaux essais (spriteFallbackStep, pokedex.js).
// Une image qui a son propre secours (onerror) s'en occupe elle-même.
document.addEventListener("error", e => {
  const img = e.target;
  if (!img || img.tagName !== "IMG" || img.onerror) return;
  spriteFallbackFromSrc(img);
}, true);

// ---------- Lancement ----------
enhanceAllSelects();    // menus déroulants sur mesure (à la place de ceux du téléphone)
const launchCred = getActiveCloudCredentials();
cloudState.active = !!launchCred;
// Déjà connecté sur cet appareil : on relit la sauvegarde en ligne avant d'y écrire
// (les cartes gagnées sur un autre appareil ne sont plus jamais écrasées).
if (!DEMO_MODE && launchCred && !state.testProfile) cloudAfterLogin(launchCred.key, launchCred.hash);
saveState();
renderAll();
switchTab("home");  // au lancement : l'accueil Écrin, avec le gros bouton « Ouvrir un booster »
renderOddsList();
applyMaintenance();
// Sur la démo, l'écran d'accès (testeurs) remplace la fenêtre de bienvenue
if (!DEMO_MODE && !state.activeAccount && !state.testProfile && !welcomeSeen()) {
  document.getElementById("welcomeModal").classList.add("open");
}

pollMaintenance();
fetchAndRenderCloudLeaderboard();
fetchStarBoard();       // pour savoir si une récompense « champion de la semaine » attend
countVisit();
handleDiscordReturn();  // retour de la page Discord (lier / récupérer un compte)
verifyAdmin();          // affiche l'onglet Admin si Supabase confirme le compte admin

// ---------- Minuteries ----------
// Vérifiée chaque seconde + au retour sur la page (l'iPhone met les minuteries en pause)
function tick() {
  if (revealActive || document.hidden) return;
  const today = state.missionDay;
  if (ensureAllResets(state)) {
    saveState();
    renderAll();
    showToast(today !== state.missionDay
      ? "Nouveau jour : missions, mini-jeux, combat et boutique sont de retour !"
      : "Tes 2 boosters gratuits sont de retour !");
  } else {
    if (isTabActive("boosters")) opUpdateSub();
    if (isTabActive("expeditions")) expTick();
    if (isTabActive("shop")) cpUpdateWhen();
  }
}

function syncBeforeLeaving() {
  clearTimeout(accountSyncTimer);
  try { syncActiveAccountSave(); cloudPushSave(true); } catch (e) {}
}

setInterval(tick, 1000);
// Maintenance : relue toutes les 3 minutes, seulement quand la page est affichée
// (version gratuite de Supabase : on évite les lectures inutiles)
setInterval(() => { if (!document.hidden) pollMaintenance(); }, 180000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    tick();
    pollMaintenance(true);
  } else {
    syncBeforeLeaving();
  }
});
window.addEventListener("pageshow", tick);
window.addEventListener("pagehide", syncBeforeLeaving);
