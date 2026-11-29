// ============================================================
// Stellaire TCG — Outils du site de démo
// N'existe que sur le site de démo (adresse de test Vercel ou en local) :
// un profil de test avec ressources infinies pour tout essayer.
// Le profil de test n'envoie RIEN dans Supabase (classement, sauvegarde en ligne).
// ============================================================

const DEMO_BACKUP_KEY = "stellaire_tcg_demo_backup";

function buildTestProfile() {
  const collection = {};
  // ~70 % du Pokédex en normal et ~15 % en Shiny, avec des doublons
  for (const d of DEX) {
    if (Math.random() < 0.7) collection[`${d.id}_N`] = 1 + Math.floor(Math.random() * 4);
    if (Math.random() < 0.15) collection[`${d.id}_S`] = 1 + Math.floor(Math.random() * 2);
  }
  const packs = { shiny: 10 };
  for (const t of TYPES_FR) packs[`type:${t}`] = 3;
  for (const r of REGIONS) packs[`region:${r.gen}`] = 3;
  return {
    boosters: 999,
    coins: 999999,
    collection,
    packs,
    activeAccount: null,
    testProfile: true,
    profile: { avatar: "25_S", title: null, bio: "Profil de test du site de démo.", favorites: [] },
    stats: { boostersOpened: 120, coinsSpent: 8000, battlesWon: 12, masterWins: 0, starsCaught: 9, bestStarMs: 0 }
  };
}

function loadTestProfile() {
  if (!state.testProfile) {
    try { localStorage.setItem(DEMO_BACKUP_KEY, JSON.stringify(toPersistable(state))); } catch (e) {}
  }
  state = sanitizeState(buildTestProfile());
  // Équipe 1 = les 6 cartes les plus puissantes
  const owned = Object.keys(state.collection).map(cardKeyToCard).filter(Boolean);
  owned.sort((a, b) => getCardPower(b, state.collection[b.key]) - getCardPower(a, state.collection[a.key]));
  state.teams[0].members = owned.slice(0, TEAM_SIZE).map(c => c.key);
  saveState();
  renderAll();
  renderHeaderAvatar();
  closeDemoPanel();
  showToast("🧪 Profil de test chargé : pièces et boosters infinis !");
}

function leaveTestProfile() {
  if (!state.testProfile) return;
  let restored = null;
  try {
    const raw = localStorage.getItem(DEMO_BACKUP_KEY);
    restored = raw ? JSON.parse(raw) : null;
  } catch (e) {}
  state = restored ? sanitizeState(restored) : createDefaultState();
  state.testProfile = false;
  try { localStorage.removeItem(DEMO_BACKUP_KEY); } catch (e) {}
  saveState();
  renderAll();
  renderHeaderAvatar();
  closeDemoPanel();
  showToast("Profil de test quitté.");
}

function resetDemoLimits() {
  state.minigameDay = getTodayKey();
  state.starTriesUsed = 0;
  state.seqTriesUsed = 0;
  state.rainTriesUsed = 0;
  state.chestOpenedIndex = -1;
  state.chestRewards = null;
  state.battlesUsed = 0;
  state.shinyPackWeek = null;
  state.hourlyFree = HOURLY_BOOSTER_REFILL;
  state.missions = createDefaultState().missions;
  state.quests = createDefaultQuests();
  saveState();
  renderAll();
  showToast("Limites du jour, missions et quêtes remises à zéro.");
}

function closeDemoPanel() {
  const m = document.getElementById("demoModal");
  if (m) m.classList.remove("open");
}

function renderDemoPanel() {
  const status = document.getElementById("demoStatus");
  const leave = document.getElementById("demoLeaveBtn");
  const limits = document.getElementById("demoLimitsBtn");
  status.textContent = state.testProfile
    ? "Profil de test ACTIF : rien n'est envoyé dans la vraie base de données."
    : "Tu joues avec ton profil normal.";
  leave.style.display = state.testProfile ? "" : "none";
  limits.disabled = !state.testProfile;
}

if (DEMO_MODE) {
  // Bouton flottant + fenêtre (créés ici pour ne rien ajouter au vrai site)
  const fab = document.createElement("button");
  fab.type = "button";
  fab.className = "demo-fab";
  fab.textContent = "🧪 Démo";
  document.body.appendChild(fab);

  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.id = "demoModal";
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-head">
        <strong>🧪 Outils du site de démo</strong>
        <button class="btn-secondary" type="button" id="demoCloseBtn">Fermer</button>
      </div>
      <p class="panel-desc">Ces outils n'existent <strong>que sur le site de démo</strong>, jamais sur le vrai site.</p>
      <p class="panel-desc" id="demoStatus" style="margin:10px 0;"></p>
      <div class="list-stack">
        <button class="btn-primary" type="button" id="demoLoadBtn">Charger le profil de test (ressources infinies)</button>
        <button class="btn-secondary" type="button" id="demoLimitsBtn">Remettre à zéro les limites du jour</button>
        <button class="btn-secondary" type="button" id="demoLeaveBtn">Quitter le profil de test</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  fab.addEventListener("click", () => { renderDemoPanel(); modal.classList.add("open"); });
  modal.addEventListener("click", e => { if (e.target === modal) closeDemoPanel(); });
  document.getElementById("demoCloseBtn").addEventListener("click", closeDemoPanel);
  document.getElementById("demoLoadBtn").addEventListener("click", loadTestProfile);
  document.getElementById("demoLimitsBtn").addEventListener("click", resetDemoLimits);
  document.getElementById("demoLeaveBtn").addEventListener("click", leaveTestProfile);

  // « Infini » : les pièces et boosters du profil de test se rechargent tout seuls
  setInterval(() => {
    if (!state.testProfile) return;
    let changed = false;
    if (state.coins < 900000) { state.coins = 999999; changed = true; }
    if (state.boosters < 900) { state.boosters = 999; changed = true; }
    if (changed) { saveState(); renderStats(); }
  }, 1500);
}
