// ============================================================
// Stellaire TCG — Démarrage
// Fenêtre de bienvenue, lancement du jeu et minuteries.
// ============================================================

// ---- Fenêtre de bienvenue (compte = sauvegarde des cartes) ----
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

try {
  if (state.activeAccount) {
    const rec = loadAccountsVault()[state.activeAccount.toLowerCase()];
    cloudState.active = !!(rec && rec.cloudHash);
  }
} catch (e) {}

rescueAllLocalCards();
ensureHourlyBoosterReset(state);
saveState();
renderAll();
applyMaintenance();
if (!state.activeAccount && !welcomeSeen()) {
  document.getElementById("welcomeModal").classList.add("open");
}
pollMaintenance();
fetchAndRenderCloudLeaderboard();
fetchStarBoard();   // pour savoir si une récompense « champion de la semaine » attend
countVisit();
renderOddsList();
handleDiscordReturn(); // retour de la page Discord (lier / récupérer un compte)
verifyAdmin();      // affiche l'onglet Admin si Supabase confirme le compte admin

// Image de secours : si une illustration n'existe pas (certains Shinys), on prend le petit sprite
document.addEventListener("error", e => {
  const img = e.target;
  if (!img || img.tagName !== "IMG" || img.dataset.fb) return;
  const m = /\/(\d+)\.png$/.exec(img.src || "");
  if (!m || img.src.indexOf("official-artwork") === -1) return;
  img.dataset.fb = "1";
  img.src = getFallbackSprite(m[1]);
}, true);

// Réinitialisation horaire : vérifiée chaque seconde + au retour sur la page (iOS met les timers en pause)
function hourlyTick() {
  if (!revealActive && ensureHourlyBoosterReset(state)) {
    saveState();
    renderAll();
    showToast("Nouvelle heure : tes 2 boosters gratuits sont de retour !");
  } else {
    const timerEl = document.getElementById("hourlyBoosterTimer");
    if (timerEl) timerEl.textContent = getHourlyBoosterTimerText();
  }
}
setInterval(hourlyTick, 1000);
setInterval(pollMaintenance, 20000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    hourlyTick();
    pollMaintenance();
  } else {
    clearTimeout(accountSyncTimer);
    try { syncActiveAccountSave(); } catch (e) {}
  }
});
window.addEventListener("pageshow", hourlyTick);
window.addEventListener("pagehide", () => {
  clearTimeout(accountSyncTimer);
  try { syncActiveAccountSave(); } catch (e) {}
});
