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
