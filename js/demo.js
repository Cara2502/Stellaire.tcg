// ============================================================
// Stellaire TCG — Site de test (démo)
// N'existe QUE sur le site de test (adresse de test Vercel « -git- » ou en local),
// jamais sur le vrai site.
//
// On s'y connecte avec son compte habituel, mais SEULEMENT pour vérifier
// qu'on est admin ou testeur. On joue ensuite avec un profil de test séparé :
// rien n'est envoyé sur le vrai compte, ni dans le classement.
// La progression de test reste sur l'appareil (une par compte).
// ============================================================

const DEMO_INFINITE_KEY = "stellaire_tcg_demo_infinite";
const DEMO_SAVE_PREFIX = "stellaire_tcg_demo_profil_";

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
    packs.legend = 5;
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

// Repart d'un profil de test neuf (complet ou vide) en restant connecté
function enterTestProfile(full) {
  const account = state.activeAccount;
  try { localStorage.setItem(DEMO_INFINITE_KEY, full ? "1" : "0"); } catch (e) {}
  state = sanitizeState(buildTestProfile(full));
  state.activeAccount = account;
  if (full) autoFillTeam();
  saveState();
  verifyAdmin();
  renderAll();
  showToast(full ? "🧪 Profil de test complet : pièces et boosters infinis !" : "🧪 Profil de test vide : comme un nouveau joueur.");
}

// Progression de test d'un compte, gardée sur l'appareil quand on se déconnecte
function saveDemoProgress() {
  if (!state.activeAccount || !state.testProfile) return;
  try { localStorage.setItem(DEMO_SAVE_PREFIX + state.activeAccount.toLowerCase(), JSON.stringify(toPersistable(state))); } catch (e) {}
}

function loadDemoProgress(key, pseudo) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(DEMO_SAVE_PREFIX + key) || "null"); } catch (e) {}
  const next = sanitizeState(saved || buildTestProfile(false));
  next.testProfile = true;
  next.activeAccount = pseudo;
  return next;
}

// ---------- Connexion au site de test ----------
async function demoLogin() {
  if (loginBusy) return;
  const wait = loginLimiter.secondsLeft();
  if (wait > 0) { showToast(`Trop d'essais. Réessaie dans ${wait} s.`); return; }
  if (!CAN_STRONG_HASH) { showToast("Connexion impossible : ouvre le site en HTTPS."); return; }

  const pseudo = (document.getElementById("accountPseudoInput").value || "").trim();
  const pw = document.getElementById("accountPasswordInput").value || "";
  if (pseudo.length < 2) { showToast("Entre ton pseudo."); return; }
  if (!pw) { showToast("Entre ton mot de passe."); return; }
  const key = pseudo.toLowerCase();
  if (state.activeAccount && state.activeAccount.toLowerCase() !== key) {
    showToast("Déconnecte-toi d'abord pour changer de compte.");
    return;
  }

  const btn = document.getElementById("loginOrRegisterBtn");
  const label = btn.textContent;
  loginBusy = true;
  btn.disabled = true;
  btn.textContent = "Un instant…";
  try {
    const cloudHash = await cloudDeriveHash(pseudo, pw);
    const r = await cloudCall("acces_demo", { p_key: key, p_hash: cloudHash });
    if (!r.ok) { showToast("Serveur injoignable, réessaie dans un instant."); return; }
    if (r.data === "auth") {
      loginLimiter.fail();
      showToast("Pseudo ou mot de passe incorrect.");
      return;
    }
    if (r.data !== "ok") {
      showToast("Ce compte n'est pas testeur. Demande à Cara25 ou Ronflex de te nommer testeur.");
      return;
    }
    loginLimiter.reset();
    // Seule l'empreinte du mot de passe est gardée (pour l'onglet Admin et la vérification d'accès)
    const vault = loadAccountsVault();
    vault[key] = { pseudo, cloudHash };
    saveAccountsVault(vault);
    state = loadDemoProgress(key, pseudo);
    saveState();
    setDemoAccess(key);
    hideDemoGate();
    closeAccountModal();
    renderAll();
    verifyAdmin();
    showToast(`🧪 Bienvenue sur le site de test, ${pseudo} ! Ta vraie progression n'est pas touchée.`);
  } catch (e) {
    showToast("Erreur pendant la connexion, réessaie.");
  } finally {
    loginBusy = false;
    btn.disabled = false;
    btn.textContent = label;
  }
}

function demoLogout() {
  if (state.activeAccount) {
    saveDemoProgress();
    const vault = loadAccountsVault();
    delete vault[state.activeAccount.toLowerCase()];
    saveAccountsVault(vault);
  }
  state = createDefaultState();
  saveState();
  clearDemoAccess();
  closeAccountModal();
  renderAll();
  checkDemoAccess();
}

function autoFillTeam() {
  const owned = Object.keys(state.collection).map(cardKeyToCard).filter(Boolean);
  owned.sort((a, b) => getCardPower(b) - getCardPower(a));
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
  for (let i = 0; i < 4; i++) {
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
  { section: "Profil", label: "🧪 Recommencer avec tout infini", run: async () => {
    if (!(await askConfirm("Remplacer ton profil de test par un profil complet (pièces et boosters infinis) ?", { confirmLabel: "Recommencer" }))) return;
    enterTestProfile(true);
  }, noSave: true },
  { section: "Profil", label: "🐣 Recommencer à zéro (nouveau joueur)", run: async () => {
    if (!(await askConfirm("Remettre ton profil de test à zéro, comme un nouveau joueur ?", { confirmLabel: "Recommencer", danger: true }))) return;
    enterTestProfile(false);
  }, noSave: true },

  { section: "Ressources", label: "💰 +10 000 pièces", run: () => { state.coins += 10000; } },
  { section: "Ressources", label: "🎴 +50 boosters", run: () => { state.boosters += 50; } },
  { section: "Ressources", label: "✨ +5 Boosters Shiny", run: () => addPacks("shiny", 5) },
  { section: "Ressources", label: "👑 +3 Boosters Légendaires", run: () => addPacks("legend", 3) },
  { section: "Ressources", label: "🗺️ +3 de chaque booster spécial", run: () => {
    for (const t of TYPES_FR) addPacks(`type:${t}`, 3);
    for (const r of REGIONS) addPacks(`region:${r.gen}`, 3);
  } },

  { section: "Cartes", label: "📖 Tout le Pokédex (normal)", run: () => giveCards(DEX.map(d => `${d.id}_N`)) },
  { section: "Cartes", label: "✨ Tous les Shinys", run: () => giveCards(DEX.map(d => `${d.id}_S`)) },
  { section: "Cartes", label: "🗑️ Vider la collection", run: async () => {
    if (!(await askConfirm("Vider toute la collection du profil de test ?", { confirmLabel: "Vider", danger: true }))) return false;
    state.collection = {};
    state.megas = {};
    state.lastPack = [];
  } },
  { section: "Cartes", label: "💎 Toutes les cartes Méga", run: () => { for (const m of MEGA_CARDS) state.megas[m.code] = (state.megas[m.code] || 0) + 1; } },

  { section: "Tirages (animations)", label: "🌟 Pack 4 Mythiques", run: () => demoPack(d => d.category === "mythical", false), noSave: true },
  { section: "Tirages (animations)", label: "👑 Pack 4 Légendaires", run: () => demoPack(d => d.category === "legendary", false), noSave: true },
  { section: "Tirages (animations)", label: "💎 Booster avec une Méga", run: () => {
    const cards = [];
    for (let i = 0; i < BOOSTER_SIZE - 1; i++) cards.push(rollStandardCard());
    cards.push(megaCardObj(pickRandom(MEGA_CARDS)));
    startFullscreenReveal(cards, "standard");
  } },
  { section: "Tirages (animations)", label: "💖 Pack 4 Shiny Stellaire", run: () => demoPack(d => getShinyRarity(d) === "Shiny Stellaire", true), noSave: true },

  { section: "Temps", label: "🌅 Passer au jour suivant", run: () => { state.minigameDay = null; state.missionDay = null; state.battleDay = null; state.shopCards = null; state.legendPackDay = null; state.shinyPackDay = null; } },
  { section: "Temps", label: "📅 Passer à la semaine suivante", run: () => { state.weekKey = null; state.starWeek = null; state.mgWeek = null; } },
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

  { section: "Aperçus", label: "🛠️ Écran de maintenance", run: () => previewOverlay("maintOverlay"), free: true, noSave: true }
];

async function runDemoTool(tool) {
  if (!tool.free && !state.testProfile) {
    showToast("Connecte-toi d'abord au site de test.");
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
    ? `✅ Profil de test de ${state.activeAccount || "?"} : rien n'est envoyé sur ton vrai compte ni dans le classement.`
    : "Connecte-toi au site de test pour débloquer les outils.";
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
// Il faut être connecté avec un compte admin ou testeur (vérifié par Supabase).
// L'accès vérifié est retenu 7 jours sur l'appareil, pour continuer à jouer
// si le serveur est momentanément injoignable.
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
    login: "Ce site de test est réservé aux admins et aux testeurs. Connecte-toi avec ton compte Stellaire habituel : ici tu joueras avec un profil de test séparé, ta vraie progression n'est jamais touchée.",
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
  // Ancienne version de la démo : on jouait avec la vraie progression.
  // On la remplace par un profil de test (la vraie sauvegarde en ligne n'est pas touchée).
  if (state.activeAccount && !state.testProfile) {
    const pseudo = state.activeAccount;
    state = loadDemoProgress(pseudo.toLowerCase(), pseudo);
    saveState();
    renderAll();
  }
  const cred = getActiveCloudCredentials();
  if (!cred) {
    if (state.testProfile) { state = createDefaultState(); saveState(); renderAll(); }
    showDemoGate("login");
    return;
  }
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
    .demo-gate a { color: #a0a8d4; font-size: 13px; }
    #accountModal { z-index: 160; } /* la fenêtre de connexion passe au-dessus de l'écran d'accès */`;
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
  document.getElementById("demoGateLogout").addEventListener("click", demoLogout);

  // Fenêtre de connexion adaptée au site de test (pas de création de compte, pas de Discord)
  document.getElementById("loginOrRegisterBtn").textContent = "Entrer sur le site de test";
  document.getElementById("accountPasswordInput").placeholder = "Mot de passe de ton compte";
  const forgot = document.querySelector("#accountModal .forgot-box");
  if (forgot) forgot.style.display = "none";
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
    if (document.hidden || !isInfiniteTestProfile()) return;
    let changed = false;
    if (state.coins < 900000) { state.coins = 999999; changed = true; }
    if (state.boosters < 900) { state.boosters = 999; changed = true; }
    if (changed) { saveState(); renderStats(); }
  }, 1500);
}
