// ============================================================
// Stellaire TCG — Interface
// Compteurs, onglets, boutique, classeur, fenêtre de carte.
// ============================================================

function renderStats() {
  renderAccountBadge();
  if (isTabActive("leaderboard")) renderLeaderboard();
  const ownedKeys = Object.keys(state.collection);
  const shinyOwned = ownedKeys.filter(k => k.endsWith("_S")).length;
  const { dupes, value } = countDuplicates();

  document.getElementById("statBoosters").textContent = totalBoosters();
  const coinEl = document.getElementById("statCoins"); if (coinEl) coinEl.textContent = state.coins;
  document.getElementById("statOwned").textContent = ownedKeys.length;
  const freeEl = document.getElementById("freeBoostersCount"); if (freeEl) freeEl.textContent = state.hourlyFree;
  const bonusEl = document.getElementById("bonusBoostersCount"); if (bonusEl) bonusEl.textContent = state.boosters;
  const shopCoinsEl = document.getElementById("shopCoins"); if (shopCoinsEl) shopCoinsEl.textContent = state.coins;
  const timerEl = document.getElementById("hourlyBoosterTimer");
  if (timerEl) timerEl.textContent = getHourlyBoosterTimerText();
  document.getElementById("shopDuplicatesCount").textContent = `${dupes} (+${value})`;
  document.getElementById("binderProgressText").textContent =
    `${ownedKeys.length} / 2050 cartes découvertes • ${shinyOwned} / 1025 Shinys`;
  document.getElementById("openBoosterBtn").disabled = totalBoosters() <= 0;
  document.getElementById("buyBoosterBtn").disabled = state.coins < 100 || (Number(state.shopBuys) || 0) >= MAX_SHOP_BOOSTERS_PER_DAY;
  document.getElementById("sellDuplicatesBtn").disabled = dupes <= 0;
  document.getElementById("adminTabBtn").style.display = state.adminUnlocked ? "" : "none";
  updateSegBars();
  if (!state.adminUnlocked && isTabActive("admin")) switchTab("boosters");
  updateNavDots();
  renderHeaderAvatar();
}

// ---------- Navigation ----------
// Barre du bas = 5 sections ; certaines ont des sous-onglets (Ouvrir / Boutique…)
const NAV_GROUPS = {
  boosters: ["boosters", "shop"],
  binder: ["binder"],
  play: ["missions", "minigames", "battles"],
  ranking: ["leaderboard"],
  me: ["profile", "admin"]
};
const lastTabOfGroup = {};

// Affiche les sous-onglets de la section active (seulement s'il y a au moins 2 choix)
function updateSegBars(group = groupOfTab(document.querySelector(".view.active").id.replace("view-", ""))) {
  document.querySelectorAll(".seg[data-group]").forEach(seg => {
    const visible = Array.from(seg.querySelectorAll(".seg-btn")).filter(b => b.style.display !== "none");
    seg.hidden = seg.dataset.group !== group || visible.length < 2;
  });
}

function groupOfTab(tab) {
  return Object.keys(NAV_GROUPS).find(g => NAV_GROUPS[g].indexOf(tab) !== -1) || "boosters";
}

// Petit point rouge quand une récompense attend d'être récupérée
function updateNavDots() {
  ensureWeeklyReset(state);
  const dots = {
    missions: state.missions.some(isMissionReady) || state.quests.some(isMissionReady),
    profile: countClaimableAchievements() > 0,
    leaderboard: starRewardAvailable()
  };
  const groupDots = {};
  for (const [tab, on] of Object.entries(dots)) {
    const seg = document.querySelector(`.seg-btn[data-tab="${tab}"]`);
    if (seg) seg.classList.toggle("has-dot", on);
    if (on) groupDots[groupOfTab(tab)] = true;
  }
  document.querySelectorAll(".bnav-btn").forEach(b => b.classList.toggle("has-dot", !!groupDots[b.dataset.group]));
}

function isTabActive(name) {
  const v = document.getElementById(`view-${name}`);
  return !!(v && v.classList.contains("active"));
}

// On ne reconstruit que ce qui est visible (gros gain de fluidité sur mobile)
function renderAll() {
  renderStats();
  if (isTabActive("binder")) renderBinder();
  if (isTabActive("missions")) renderMissions();
  if (isTabActive("minigames")) renderMinigames();
  if (isTabActive("boosters")) { renderLastPackSummary(); renderPackInventory(); }
  if (isTabActive("shop")) renderShopPacks();
  if (isTabActive("battles")) renderBattles();
  if (isTabActive("profile")) renderProfile();
}

function switchTab(tabName) {
  const group = groupOfTab(tabName);
  lastTabOfGroup[group] = tabName;
  document.querySelectorAll(".bnav-btn").forEach(btn => btn.classList.toggle("active", btn.dataset.group === group));
  updateSegBars(group);
  document.querySelectorAll(".seg-btn[data-tab]").forEach(btn => btn.classList.toggle("active", btn.dataset.tab === tabName));
  document.querySelectorAll(".view").forEach(v => {
    v.classList.toggle("active", v.id === `view-${tabName}`);
  });
  if (tabName === "leaderboard") {
    renderLeaderboard();
    fetchAndRenderCloudLeaderboard();
    setLeaderboardMode(leaderboardMode);
  } else if (tabName === "binder") {
    renderBinder();
  } else if (tabName === "missions") {
    renderMissions();
  } else if (tabName === "minigames") {
    renderMinigames();
  } else if (tabName === "boosters") {
    renderLastPackSummary();
    renderPackInventory();
  } else if (tabName === "shop") {
    renderShopPacks();
  } else if (tabName === "battles") {
    renderBattles();
  } else if (tabName === "profile") {
    renderProfile();
  } else if (tabName === "admin") {
    renderAdminTab();
  }
  window.scrollTo(0, 0);
}

function openCardModal(cardObj, ownedCount) {
  const modal = document.getElementById("cardModal");
  document.getElementById("modalCardHeading").textContent =
    `#${String(cardObj.dex.id).padStart(3, "0")} • ${cardObj.dex.name}`;
  const preview = document.getElementById("modalCardPreview");
  preview.innerHTML = "";
  const el = buildCardElement(cardObj, { ownedCount, locked: ownedCount <= 0 });
  el.style.maxWidth = "250px";
  el.style.margin = "0 auto";
  preview.appendChild(el);

  const val = getCardValue(cardObj.rarity, cardObj.shiny);
  const typeStr = cardObj.dex.type2 ? `${cardObj.dex.type1} / ${cardObj.dex.type2}` : cardObj.dex.type1;
  document.getElementById("modalCardDetails").innerHTML =
    `<strong>Rareté :</strong> ${cardObj.rarity} • <strong>Variante :</strong> ${cardObj.shiny ? "Shiny" : "Normale"}<br>` +
    `<strong>Types :</strong> ${typeStr} • <strong>Valeur estimée :</strong> ${val} pièces<br>` +
    `<strong>Description :</strong> ${cardObj.dex.lore}`;
  modal.classList.add("open");
}

// Petit message en bas de l'écran
function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => el.classList.remove("show"), 2500);
}

// ---------- Boutons ----------
document.querySelectorAll(".bnav-btn").forEach(btn => {
  // Revient sur le dernier sous-onglet ouvert de la section
  btn.addEventListener("click", () => {
    let tab = lastTabOfGroup[btn.dataset.group] || NAV_GROUPS[btn.dataset.group][0];
    if (tab === "admin" && !state.adminUnlocked) tab = "profile";
    switchTab(tab);
  });
});
document.querySelectorAll(".seg-btn[data-tab]").forEach(btn => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.getElementById("openBoosterBtn").addEventListener("click", () => {
  if (revealActive) return; // évite le double-tap sur iOS
  if (ensureAllResets(state)) {
    saveState();
    renderAll();
  }
  if (totalBoosters() <= 0) {
    showToast("Plus de booster ! Ils reviennent toutes les 2 heures, ou passe par la boutique.");
    return;
  }
  const pull = [];
  for (let i = 0; i < 10; i++) {
    pull.push(rollStandardCard());
  }
  if (state.hourlyFree > 0) state.hourlyFree -= 1; else state.boosters -= 1;
  countBoosterOpened();
  startFullscreenReveal(pull);
});

document.getElementById("buyBoosterBtn").addEventListener("click", () => {
  if (!useShopBuy()) return;
  if (!spendCoins(100)) { state.shopBuys -= 1; return; }
  state.boosters += 1;
  saveState();
  renderAll();
  showToast("1 Booster ajouté à ton stock !");
});

document.getElementById("sellDuplicatesBtn").addEventListener("click", () => {
  const { dupes, value } = countDuplicates();
  if (dupes <= 0) return;
  for (const key of Object.keys(state.collection)) {
    if (state.collection[key] > 1) {
      state.collection[key] = 1;
    }
  }
  state.coins += value;
  saveState();
  renderAll();
  showToast(`${dupes} doublon(s) vendu(s) pour +${value} pièces !`);
});

document.getElementById("prevPageBtn").addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(getFilteredBinderEntries().length / CARDS_PER_PAGE));
  state.binderPage = (state.binderPage - 1 + totalPages) % totalPages;
  saveState();
  renderBinder();
});

document.getElementById("nextPageBtn").addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(getFilteredBinderEntries().length / CARDS_PER_PAGE));
  state.binderPage = (state.binderPage + 1) % totalPages;
  saveState();
  renderBinder();
});

["searchInput", "genFilter", "variantFilter", "ownedFilter"].forEach(id => {
  document.getElementById(id).addEventListener("input", () => {
    state.binderPage = 0;
    renderBinder();
  });
  document.getElementById(id).addEventListener("change", () => {
    state.binderPage = 0;
    renderBinder();
  });
});

// ---------- Fenêtres de révélation et de carte ----------
document.getElementById("skipToSummaryBtn").addEventListener("click", finishRevealToSummary);
document.getElementById("closeRevealBtn").addEventListener("click", finishRevealToSummary);
document.getElementById("closeCardModalBtn").addEventListener("click", () => {
  document.getElementById("cardModal").classList.remove("open");
});
document.getElementById("cardModal").addEventListener("click", e => {
  if (e.target.id === "cardModal") e.target.classList.remove("open");
});

// Adresse du site affichée en bas de page
document.getElementById("footerDomain").textContent = window.location.hostname || "stellairetcg.vercel.app";
