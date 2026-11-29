// ============================================================
// Stellaire TCG — Boîte à outils du site de démo
// N'existe QUE sur le site de démo (adresse de test Vercel « -git- » ou en local),
// jamais sur le vrai site.
//
// Le profil de test n'envoie RIEN dans Supabase (ni classement, ni sauvegarde).
// C'est pour ça que les outils qui modifient la partie ne marchent qu'avec lui :
// sur un vrai compte, les triches partiraient dans la vraie base.
// ============================================================

const DEMO_BACKUP_KEY = "stellaire_tcg_demo_backup";
const DEMO_INFINITE_KEY = "stellaire_tcg_demo_infinite";

// ---------- Profil de test ----------
function isInfiniteTestProfile() {
  try { return state.testProfile && localStorage.getItem(DEMO_INFINITE_KEY) === "1"; } catch (e) { return false; }
}

function buildTestProfile(full) {
  const collection = {};
  const packs = {};
  if (full) {
    // ~70 % du Pokédex en normal et ~15 % en Shiny, avec des doublons
    for (const d of DEX) {
      if (Math.random() < 0.7) collection[`${d.id}_N`] = 1 + Math.floor(Math.random() * 4);
      if (Math.random() < 0.15) collection[`${d.id}_S`] = 1 + Math.floor(Math.random() * 2);
    }
    packs.shiny = 10;
    for (const t of TYPES_FR) packs[`type:${t}`] = 3;
    for (const r of REGIONS) packs[`region:${r.gen}`] = 3;
  }
  return {
    boosters: full ? 999 : 0,
    coins: full ? 999999 : 250,
    collection,
    packs,
    testProfile: true,
    profile: { avatar: full ? "25_S" : null, bio: "Profil de test du site de démo." },
    stats: full ? { boostersOpened: 120, coinsSpent: 8000, battlesWon: 12, starsCaught: 9 } : {}
  };
}

function enterTestProfile(full) {
  if (state.activeAccount) {
    // On enregistre le vrai compte avant de passer au profil de test (il revient en quittant)
    clearTimeout(accountSyncTimer);
    syncActiveAccountSave();
  }
  if (!state.testProfile) {
    try { localStorage.setItem(DEMO_BACKUP_KEY, JSON.stringify(toPersistable(state))); } catch (e) {}
  }
  try { localStorage.setItem(DEMO_INFINITE_KEY, full ? "1" : "0"); } catch (e) {}
  state = sanitizeState(buildTestProfile(full));
  if (full) autoFillTeam();
  saveState();
  renderAll();
  showToast(full ? "🧪 Profil de test chargé : pièces et boosters infinis !" : "🧪 Profil de test vide : comme un nouveau joueur.");
}

function leaveTestProfile() {
  if (!state.testProfile) return;
  let restored = null;
  try { restored = JSON.parse(localStorage.getItem(DEMO_BACKUP_KEY) || "null"); } catch (e) {}
  state = restored ? sanitizeState(restored) : createDefaultState();
  state.testProfile = false;
  try {
    localStorage.removeItem(DEMO_BACKUP_KEY);
    localStorage.removeItem(DEMO_INFINITE_KEY);
  } catch (e) {}
  saveState();
  renderAll();
  showToast("Profil de test quitté.");
}

function autoFillTeam() {
  const owned = Object.keys(state.collection).map(cardKeyToCard).filter(Boolean);
  owned.sort((a, b) => getCardPower(b, state.collection[b.key]) - getCardPower(a, state.collection[a.key]));
  state.teams[state.activeTeam].members = owned.slice(0, TEAM_SIZE).map(c => c.key);
}

// ---------- Outils ----------
function giveCards(keys) {
  for (const k of keys) state.collection[k] = (state.collection[k] || 0) + 1;
}

function findPokemon(query) {
  const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  const q = norm(query).replace("#", "");
  if (!q) return null;
  const num = Number(q);
  if (Number.isInteger(num) && num >= 1 && num <= TOTAL_DEX) return DEX[num - 1];
  return DEX.find(d => norm(d.name) === q) || DEX.find(d => norm(d.name).startsWith(q)) || null;
}

function demoPack(filter, shiny) {
  const pool = DEX.filter(filter);
  const cards = [];
  for (let i = 0; i < 10; i++) {
    const dex = pickRandom(pool);
    cards.push({ dex, shiny, rarity: shiny ? getShinyRarity(dex) : dex.normalRarity });
  }
  startFullscreenReveal(cards);
}

function previewOverlay(id) {
  const el = document.getElementById(id);
  el.classList.add("open");
  showToast("Aperçu : touche l'écran pour fermer.");
  setTimeout(() => el.addEventListener("click", () => { el.classList.remove("open"); applyMaintenance(); }, { once: true }), 300);
}

// Chaque outil : section, libellé, action. « free » = utilisable sans le profil de test.
const DEMO_TOOLS = [
  { section: "Profil", label: "🧪 Profil de test complet (tout infini)", run: () => enterTestProfile(true), free: true, noSave: true },
  { section: "Profil", label: "🐣 Profil de test vide (nouveau joueur)", run: () => enterTestProfile(false), free: true, noSave: true },
  { section: "Profil", label: "↩️ Quitter le profil de test", run: leaveTestProfile, noSave: true },

  { section: "Ressources", label: "💰 +10 000 pièces", run: () => { state.coins += 10000; } },
  { section: "Ressources", label: "🎴 +50 boosters", run: () => { state.boosters += 50; } },
  { section: "Ressources", label: "✨ +5 Boosters Shiny", run: () => addPacks("shiny", 5) },
  { section: "Ressources", label: "🗺️ +3 de chaque booster spécial", run: () => {
    for (const t of TYPES_FR) addPacks(`type:${t}`, 3);
    for (const r of REGIONS) addPacks(`region:${r.gen}`, 3);
  } },

  { section: "Cartes", label: "📖 Tout le Pokédex (normal)", run: () => giveCards(DEX.map(d => `${d.id}_N`)) },
  { section: "Cartes", label: "✨ Tous les Shinys", run: () => giveCards(DEX.map(d => `${d.id}_S`)) },
  { section: "Cartes", label: "🗑️ Vider la collection", run: async () => {
    if (!(await askConfirm("Vider toute la collection du profil de test ?", { confirmLabel: "Vider", danger: true }))) return false;
    state.collection = {};
    state.lastPack = [];
  } },

  { section: "Tirages (animations)", label: "🌟 Pack 10 Mythiques", run: () => demoPack(d => d.category === "mythical", false), noSave: true },
  { section: "Tirages (animations)", label: "👑 Pack 10 Légendaires", run: () => demoPack(d => d.category === "legendary", false), noSave: true },
  { section: "Tirages (animations)", label: "💖 Pack 10 Shiny Stellaire", run: () => demoPack(d => getShinyRarity(d) === "Shiny Stellaire", true), noSave: true },

  { section: "Temps", label: "🌅 Passer au jour suivant", run: () => { state.minigameDay = null; state.missionDay = null; state.battleDay = null; } },
  { section: "Temps", label: "📅 Passer à la semaine suivante", run: () => { state.weekKey = null; state.shinyPackWeek = null; state.starWeek = null; } },
  { section: "Temps", label: "⏱️ Recharger les boosters gratuits", run: () => { state.boosterHour = null; } },

  { section: "Progression", label: "✅ Finir missions et quêtes", run: () => {
    for (const g of state.missions.concat(state.quests)) g.progress = g.target;
  } },
  { section: "Progression", label: "🏆 Rendre tous les succès récupérables", run: () => {
    Object.assign(state.stats, { boostersOpened: 500, coinsSpent: 50000, battlesWon: 100, masterWins: 1, bestStarMs: 300 });
    giveCards(DEX.map(d => `${d.id}_N`));
    giveCards(DEX.slice(0, 100).map(d => `${d.id}_S`));
    autoFillTeam();
  } },
  { section: "Progression", label: "♻️ Succès et statistiques à zéro", run: () => {
    state.achievementsClaimed = [];
    state.stats = sanitizeStats({});
  } },
  { section: "Progression", label: "⚔️ Équipe avec les plus forts", run: autoFillTeam },

  { section: "Aperçus", label: "🛠️ Écran de maintenance", run: () => previewOverlay("maintOverlay"), free: true, noSave: true },
  { section: "Aperçus", label: "👋 Fenêtre de bienvenue", run: () => document.getElementById("welcomeModal").classList.add("open"), free: true, noSave: true }
];

async function runDemoTool(tool) {
  if (!tool.free && !state.testProfile) {
    showToast("Charge d'abord un profil de test (en haut de la liste).");
    return;
  }
  closeDemoPanel();
  if ((await tool.run()) === false || tool.noSave) return;
  ensureAllResets(state);
  saveState();
  renderAll();
  showToast(`🧪 ${tool.label.replace(/^\S+\s/, "")} : fait !`);
}

function closeDemoPanel() {
  const m = document.getElementById("demoModal");
  if (m) m.classList.remove("open");
}

function renderDemoPanel() {
  document.getElementById("demoStatus").textContent = state.testProfile
    ? "✅ Profil de test actif : rien n'est envoyé dans la vraie base de données."
    : "Tu n'es pas sur le profil de test : charge-le pour débloquer les outils.";
  const box = document.getElementById("demoTools");
  box.innerHTML = "";
  let section = null;
  let grid = null;
  for (const tool of DEMO_TOOLS) {
    if (tool.section !== section) {
      section = tool.section;
      const h = document.createElement("h3");
      h.className = "panel-subtitle";
      h.textContent = section;
      grid = document.createElement("div");
      grid.className = "demo-grid";
      box.append(h, grid);
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn-secondary";
    b.textContent = tool.label;
    b.disabled = !tool.free && !state.testProfile;
    b.addEventListener("click", () => runDemoTool(tool));
    grid.appendChild(b);
  }

  // Donner une carte précise
  const give = document.createElement("div");
  give.innerHTML = `
    <h3 class="panel-subtitle">Donner une carte précise</h3>
    <div class="demo-give">
      <input type="text" class="input-control" id="demoCardInput" placeholder="Nom ou numéro (ex. Pikachu, 150)" />
      <label class="demo-check"><input type="checkbox" id="demoCardShiny" /> Shiny</label>
      <button class="btn-primary" type="button" id="demoGiveBtn">Donner</button>
    </div>`;
  box.appendChild(give);
  const giveBtn = document.getElementById("demoGiveBtn");
  giveBtn.disabled = !state.testProfile;
  giveBtn.addEventListener("click", () => {
    const dex = findPokemon(document.getElementById("demoCardInput").value);
    if (!dex) { showToast("Pokémon introuvable."); return; }
    const shiny = document.getElementById("demoCardShiny").checked;
    giveCards([`${dex.id}_${shiny ? "S" : "N"}`]);
    saveState();
    renderAll();
    showToast(`${dex.name}${shiny ? " ✨" : ""} ajouté au classeur !`);
  });
}

// ============================================================
// Accès réservé aux testeurs
// Le site de démo demande de se connecter ; seuls les comptes nommés
// testeurs dans l'onglet Admin (et les admins) peuvent entrer.
// L'accès vérifié est retenu 7 jours sur l'appareil, pour pouvoir
// ensuite passer au profil de test sans compte.
// ============================================================
const DEMO_ACCESS_KEY = "stellaire_demo_acces";
const DEMO_ACCESS_DAYS = 7;

function getDemoAccess() {
  try {
    const a = JSON.parse(localStorage.getItem(DEMO_ACCESS_KEY) || "null");
    return a && a.until > Date.now() ? a : null;
  } catch (e) { return null; }
}

function setDemoAccess(pseudo) {
  try { localStorage.setItem(DEMO_ACCESS_KEY, JSON.stringify({ pseudo, until: Date.now() + DEMO_ACCESS_DAYS * 86400000 })); } catch (e) {}
}

function clearDemoAccess() {
  try { localStorage.removeItem(DEMO_ACCESS_KEY); } catch (e) {}
}

function showDemoGate(reason) {
  const gate = document.getElementById("demoGate");
  const text = document.getElementById("demoGateText");
  const login = document.getElementById("demoGateLogin");
  const logout = document.getElementById("demoGateLogout");
  const messages = {
    checking: "Vérification de ton accès…",
    login: "Ce site de test est réservé aux testeurs de Stellaire. Connecte-toi avec ton compte pour entrer.",
    denied: `Ton compte « ${state.activeAccount || ""} » n'est pas testeur. Demande à Cara25 ou Ronflex de te nommer testeur.`,
    offline: "Impossible de vérifier ton accès pour le moment (pas de réseau). Réessaie dans un instant."
  };
  text.textContent = messages[reason] || messages.login;
  login.style.display = reason === "login" || reason === "offline" ? "" : "none";
  logout.style.display = reason === "denied" ? "" : "none";
  gate.classList.add("open");
  document.body.classList.add("no-scroll");
}

function hideDemoGate() {
  document.getElementById("demoGate").classList.remove("open");
  document.body.classList.remove("no-scroll");
}

async function checkDemoAccess() {
  if (!DEMO_MODE) return;
  const cred = getActiveCloudCredentials();
  if (cred) {
    if (!getDemoAccess()) showDemoGate("checking");
    const r = await cloudCall("acces_demo", { p_key: cred.key, p_hash: cred.hash });
    if (r.ok && r.data === "ok") {
      setDemoAccess(cred.key);
      hideDemoGate();
    } else if (r.ok) {
      clearDemoAccess();
      showDemoGate("denied");
    } else if (getDemoAccess()) {
      hideDemoGate(); // serveur injoignable : on garde l'accès déjà vérifié
    } else {
      showDemoGate("offline");
    }
    return;
  }
  if (getDemoAccess()) hideDemoGate(); else showDemoGate("login");
}

if (DEMO_MODE) {
  // Écran d'accès (styles inclus ici pour fonctionner avec n'importe quel design)
  const style = document.createElement("style");
  style.textContent = `
    .demo-gate { position: fixed; inset: 0; z-index: 155; display: none; flex-direction: column; align-items: center; justify-content: center;
      gap: 14px; padding: 24px; text-align: center; color: #f2f4ff;
      background: radial-gradient(circle at 50% 30%, rgba(143,124,255,0.4), transparent 60%), #0b0d26; }
    .demo-gate.open { display: flex; }
    .demo-gate-logo { width: 76px; height: 76px; border-radius: 22px; display: grid; place-items: center; font-size: 38px;
      background: linear-gradient(135deg, #7a5cff, #ff5fa8); box-shadow: 0 10px 30px rgba(122,92,255,0.5); }
    .demo-gate h2 { margin: 0; font-size: 26px; font-weight: 900; }
    .demo-gate p { margin: 0; max-width: 380px; font-size: 15px; line-height: 1.5; color: #a0a8d4; }
    .demo-gate .demo-gate-actions { display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 320px; margin-top: 6px; }
    .demo-gate a { color: #a0a8d4; font-size: 13px; }`;
  document.head.appendChild(style);

  const gate = document.createElement("div");
  gate.className = "demo-gate";
  gate.id = "demoGate";
  gate.innerHTML = `
    <div class="demo-gate-logo">🧪</div>
    <h2>Site de test</h2>
    <p id="demoGateText"></p>
    <div class="demo-gate-actions">
      <button class="btn-primary btn-big" type="button" id="demoGateLogin">Se connecter</button>
      <button class="btn-secondary" type="button" id="demoGateLogout">Se déconnecter</button>
    </div>
    <a href="https://stellairetcg.vercel.app">Aller sur le vrai site</a>`;
  document.body.appendChild(gate);
  document.getElementById("demoGateLogin").addEventListener("click", () => document.getElementById("openAccountModalBtn").click());
  document.getElementById("demoGateLogout").addEventListener("click", () => {
    document.getElementById("logoutAccountBtn").click();
    checkDemoAccess();
  });
  checkDemoAccess();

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
    <div class="modal-box demo-box">
      <div class="modal-head">
        <strong>🧪 Boîte à outils de la démo</strong>
        <button class="btn-secondary" type="button" id="demoCloseBtn">Fermer</button>
      </div>
      <p class="panel-desc">Ces outils n'existent <strong>que sur le site de démo</strong>, jamais sur le vrai site.</p>
      <p class="demo-status" id="demoStatus"></p>
      <div id="demoTools"></div>
    </div>`;
  document.body.appendChild(modal);

  fab.addEventListener("click", () => { renderDemoPanel(); modal.classList.add("open"); });
  modal.addEventListener("click", e => { if (e.target === modal) closeDemoPanel(); });
  document.getElementById("demoCloseBtn").addEventListener("click", closeDemoPanel);

  // « Infini » : pièces et boosters du profil de test complet se rechargent tout seuls
  setInterval(() => {
    if (!isInfiniteTestProfile()) return;
    let changed = false;
    if (state.coins < 900000) { state.coins = 999999; changed = true; }
    if (state.boosters < 900) { state.boosters = 999; changed = true; }
    if (changed) { saveState(); renderStats(); }
  }, 1500);
}
