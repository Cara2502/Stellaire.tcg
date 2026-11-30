// ============================================================
// Stellaire TCG — Interface
// Compteurs, onglets, boutique, classeur, fenêtre de carte.
// ============================================================

function renderStats() {
  renderAccountBadge();
  if (isTabActive("leaderboard")) renderLeaderboard();
  const ownedKeys = Object.keys(state.collection);
  const shinyOwned = ownedKeys.filter(k => k.endsWith("_S")).length;

  document.getElementById("statBoosters").textContent = totalBoosters();
  const coinEl = document.getElementById("statCoins"); if (coinEl) coinEl.textContent = state.coins;
  document.getElementById("statOwned").textContent = ownedKeys.length;
  const freeEl = document.getElementById("freeBoostersCount"); if (freeEl) freeEl.textContent = state.hourlyFree;
  const bonusEl = document.getElementById("bonusBoostersCount"); if (bonusEl) bonusEl.textContent = state.boosters;
  const shopCoinsEl = document.getElementById("shopCoins"); if (shopCoinsEl) shopCoinsEl.textContent = state.coins;
  const timerEl = document.getElementById("hourlyBoosterTimer");
  if (timerEl) timerEl.textContent = getHourlyBoosterTimerText();
  document.getElementById("binderProgressText").textContent =
    `${ownedKeys.length} / 2050 cartes découvertes • ${shinyOwned} / 1025 Shinys`;
  document.getElementById("openBoosterBtn").disabled = totalBoosters() <= 0;
  document.getElementById("buyBoosterBtn").disabled = state.coins < STANDARD_BOOSTER_PRICE || (Number(state.shopBuys) || 0) >= MAX_SHOP_BOOSTERS_PER_DAY;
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

  renderCardSheet(cardObj, ownedCount);
  modal.classList.add("open");
}

// Fiche de la carte : niveau, stats et bouton d'amélioration
function renderCardSheet(cardObj, ownedCount) {
  const box = document.getElementById("modalCardDetails");
  const card = cardKeyToCard(`${cardObj.dex.id}_${cardObj.shiny ? "S" : "N"}`);
  const typeStr = card.dex.type2 ? `${card.dex.type1} / ${card.dex.type2}` : card.dex.type1;
  const owned = ownedCount > 0;
  const level = owned ? getCardLevel(card.key) : 1;
  const stats = getCardStats(card, level);
  const nextStats = level < MAX_CARD_LEVEL ? getCardStats(card, level + 1) : null;

  const rows = STAT_KEYS.map(k => {
    const pct = Math.min(100, Math.round((stats[k] / 300) * 100));
    const gain = owned && nextStats ? `<span class="stat-gain">+${nextStats[k] - stats[k]}</span>` : "";
    return `<div class="stat-row stat-${k}">
      <span class="stat-label">${STAT_LABELS[k]}</span>
      <span class="stat-bar"><span style="width:${pct}%"></span></span>
      <span class="stat-value">${stats[k]}${gain}</span>
    </div>`;
  }).join("");

  let upgradeHTML = "";
  if (!owned) {
    upgradeHTML = '<p class="upgrade-note">Obtiens cette carte dans un booster pour pouvoir l\'améliorer.</p>';
  } else if (level >= MAX_CARD_LEVEL) {
    upgradeHTML = '<p class="upgrade-note upgrade-max">★ Niveau maximum atteint !</p>';
  } else {
    const cost = getUpgradeCost(card);
    const spare = getSpareCopies(card.key);
    const enoughCopies = spare >= cost.copies;
    const enoughCoins = state.coins >= cost.coins;
    upgradeHTML = `
      <div class="upgrade-box">
        <div class="upgrade-costs">
          <span class="upgrade-cost ${enoughCopies ? "ok" : "missing"}">🃏 ${cost.copies} doublon${cost.copies > 1 ? "s" : ""} <small>(tu en as ${spare})</small></span>
          <span class="upgrade-cost ${enoughCoins ? "ok" : "missing"}">🪙 ${cost.coins}</span>
        </div>
        <button class="btn-primary btn-block" type="button" id="upgradeCardBtn" ${enoughCopies && enoughCoins ? "" : "disabled"}>
          Améliorer au niveau ${level + 1}
        </button>
      </div>`;
  }

  box.innerHTML = `
    <div class="sheet-level">
      <span class="level-pill">Niveau ${level} / ${MAX_CARD_LEVEL}</span>
      <span class="power-pill">⚔ ${getCardPower(card, level)}</span>
    </div>
    <div class="stat-list">${rows}</div>
    ${upgradeHTML}
    <p class="sheet-meta">${escapeHTML(card.rarity)} • ${card.shiny ? "Shiny" : "Normale"} • ${escapeHTML(typeStr)}</p>`;

  const btn = document.getElementById("upgradeCardBtn");
  if (btn) {
    btn.addEventListener("click", () => {
      if (!upgradeCard(card)) return;
      const preview = document.getElementById("modalCardPreview");
      openCardModal(cardObj, state.collection[card.key] || 1);
      preview.classList.remove("level-up");
      void preview.offsetWidth;
      preview.classList.add("level-up");
      showToast(`⬆️ ${card.dex.name} passe au niveau ${getCardLevel(card.key)} !`);
      renderAll();
    });
  }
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
  for (let i = 0; i < BOOSTER_SIZE; i++) {
    pull.push(rollStandardCard());
  }
  if (state.hourlyFree > 0) state.hourlyFree -= 1; else state.boosters -= 1;
  countBoosterOpened();
  startFullscreenReveal(pull, "standard");
});

document.getElementById("buyBoosterBtn").addEventListener("click", () => {
  if (!useShopBuy()) return;
  if (!spendCoins(STANDARD_BOOSTER_PRICE)) { state.shopBuys -= 1; return; }
  state.boosters += 1;
  saveState();
  renderAll();
  showToast("1 Booster ajouté à ton stock !");
});

// Atelier de la boutique : ouvre le classeur filtré sur les cartes améliorables
document.getElementById("goUpgradeBtn").addEventListener("click", () => {
  document.getElementById("ownedFilter").value = "upgrade";
  state.binderPage = 0;
  switchTab("binder");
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
