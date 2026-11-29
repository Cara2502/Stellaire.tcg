// ============================================================
// Stellaire TCG — Admin
// L'onglet « Admin » n'apparaît que pour les comptes admins (cara25, ronflex),
// APRÈS confirmation par Supabase (fonction admin_stats : pseudo + mot de passe).
// Il regroupe les statistiques du site et les outils créateur.
// ============================================================

let adminCheckBusy = false;

// Demande à Supabase si le compte connecté est bien admin
async function verifyAdmin() {
  if (adminCheckBusy) return;
  if (!isAdminAccount()) {
    setAdminUnlocked(false);
    return;
  }
  adminCheckBusy = true;
  try {
    const res = await fetchAdminStats();
    setAdminUnlocked(!!(res && res.ok));
  } finally {
    adminCheckBusy = false;
  }
}

function setAdminUnlocked(on) {
  const changed = !!state.adminUnlocked !== !!on;
  state.adminUnlocked = !!on; // jamais enregistré dans la sauvegarde
  if (!changed) return;
  applyMaintenance();
  renderStats();
  if (!on && isTabActive("admin")) switchTab("boosters");
}

function renderAdminTab() {
  if (!state.adminUnlocked) {
    switchTab("boosters");
    return;
  }
  renderAdminStats();
}

// ---- Outils créateur (agissent seulement sur le compte de l'admin) ----
document.getElementById("adminBigPackBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  const bigPull = [];
  for (let i = 0; i < 10; i++) {
    bigPull.push(rollBigPackCard(i));
  }
  startFullscreenReveal(bigPull, true);
});

document.getElementById("adminGrantBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  state.boosters += 5;
  state.coins += 1000;
  saveState();
  renderAll();
  showToast("+5 Boosters et +1 000 Pièces ajoutés.");
});

document.getElementById("adminResetMinigamesBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  state.minigameDay = getTodayKey();
  state.starTriesUsed = 0;
  state.seqTriesUsed = 0;
  state.rainTriesUsed = 0;
  state.chestOpenedIndex = -1;
  state.chestRewards = null;
  state.battlesUsed = 0;
  saveState();
  renderAll();
  showToast("Mini-jeux et combats du jour réactivés.");
});

document.getElementById("adminResetBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  if (!window.confirm("Effacer la sauvegarde de CET appareil ? (le compte en ligne n'est pas supprimé)")) return;
  state = createDefaultState();
  saveState();
  renderAll();
  switchTab("boosters");
  showToast("Sauvegarde de l'appareil réinitialisée.");
});

// ---- Fenêtres de révélation et de carte ----
document.getElementById("skipToSummaryBtn").addEventListener("click", finishRevealToSummary);
document.getElementById("closeRevealBtn").addEventListener("click", finishRevealToSummary);
document.getElementById("closeCardModalBtn").addEventListener("click", () => {
  document.getElementById("cardModal").classList.remove("open");
});

document.getElementById("cardModal").addEventListener("click", e => {
  if (e.target.id === "cardModal") e.target.classList.remove("open");
});

// Adresse du site affichée en bas de page
const hostName = window.location.hostname;
if (hostName) {
  document.getElementById("footerDomain").textContent = hostName;
}
