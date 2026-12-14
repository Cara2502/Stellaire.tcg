// ============================================================
// Stellaire TCG — Interface
// Compteurs, onglets, boutique, classeur, fenêtre de carte.
// ============================================================

function renderStats() {
  renderAccountBadge();
  if (isTabActive("leaderboard")) renderLeaderboard();

  document.getElementById("statBoosters").textContent = totalBoosters();
  document.getElementById("statCoins").textContent = state.coins;
  document.getElementById("statOwned").textContent = Object.keys(state.collection).length;
  document.getElementById("freeBoostersCount").textContent = state.hourlyFree;
  document.getElementById("bonusBoostersCount").textContent = state.boosters;
  document.getElementById("hourlyBoosterTimer").textContent = getHourlyBoosterTimerText();
  if (typeof renderBinderProgress === "function") renderBinderProgress();
  if (typeof renderOpenButtons === "function") renderOpenButtons();
  document.getElementById("buyBoosterBtn").disabled = state.coins < STANDARD_BOOSTER_PRICE || (Number(state.shopBuys) || 0) >= MAX_SHOP_BOOSTERS_PER_DAY;
  document.querySelectorAll(".admin-only").forEach(el => { el.style.display = state.adminUnlocked ? "" : "none"; });
  // Nombre de boosters à ouvrir sur le bouton central (téléphone) et dans le menu (ordinateur)
  const packCount = totalBoosters() + Object.values(state.packs || {}).reduce((n, v) => n + (Number(v) || 0), 0);
  ["dockBoosterCount", "sideBoosterCount"].forEach(id => {
    const el = document.getElementById(id);
    el.textContent = packCount > 99 ? "99+" : packCount;
    el.dataset.n = packCount;
  });
  updateSegBars();
  if (!state.adminUnlocked && isTabActive("admin")) switchTab("boosters");
  updateNavDots();
  // Avatar de la barre du haut : redessiné seulement s'il a changé
  const avatarKey = `${state.profile.avatar}|${state.profile.avatarBg}`;
  if (avatarKey !== renderStats.avatarKey) {
    renderStats.avatarKey = avatarKey;
    renderHeaderAvatar();
  }
}

// ---------- Navigation ----------
// 5 sections (barre du bas sur téléphone, menu sur le côté sur ordinateur) ;
// certaines ont des sous-onglets (Ouvrir / Boutique…)
// Interface « Écrin » : 5 entrées (Accueil, Classeur, Booster, Jouer, Profil).
// Jouer et Profil sont des sommaires : leurs pages ont un bouton « retour » au lieu d'onglets.
const NAV_GROUPS = {
  home: ["home"],
  boosters: ["boosters", "shop"],
  binder: ["binder"],
  play: ["play", "missions", "minigames", "battles", "leaderboard"],
  me: ["profile", "friends", "admin"]
};
const HUB_GROUPS = { play: "play", me: "profile" };

// Fil d'Ariane affiché en haut de la page (ordinateur)
const GROUP_TITLES = { home: "Accueil", boosters: "Boosters", binder: "Classeur", play: "Jouer", me: "Profil" };
const TAB_TITLES = {
  home: "", boosters: "Ouvrir", shop: "Boutique", binder: "", play: "",
  missions: "Missions", minigames: "Mini-jeux", battles: "Arène", leaderboard: "Classement",
  profile: "Mon profil", friends: "Amis", admin: "Admin"
};
const lastTabOfGroup = {};

// Affiche les sous-onglets de la section active (seulement s'il y a au moins 2 choix)
function updateSegBars(group = groupOfTab(document.querySelector(".view.active").id.replace("view-", ""))) {
  document.querySelectorAll(".seg[data-group]").forEach(seg => {
    const visible = Array.from(seg.querySelectorAll(".seg-btn")).filter(b => b.style.display !== "none");
    seg.hidden = seg.dataset.group !== group || visible.length < 2;
    // La pilule dorée glisse sous l'onglet actif
    const i = visible.findIndex(b => b.classList.contains("active"));
    seg.style.setProperty("--n", visible.length || 1);
    if (i >= 0) { seg.style.setProperty("--i", i); seg.dataset.active = ""; } else delete seg.dataset.active;
  });
  // Dans Jouer et Profil : un bouton pour revenir au sommaire
  const back = document.getElementById("ecBack");
  const tab = document.querySelector(".view.active").id.replace("view-", "");
  const hub = HUB_GROUPS[group];
  if (back) {
    back.hidden = !hub || tab === hub;
    back.dataset.tab = hub || "";
    document.getElementById("ecBackLabel").textContent = GROUP_TITLES[group] || "Retour";
  }
  const wrap = document.querySelector(".seg-wrap");
  if (wrap) wrap.hidden = !wrap.querySelector(".seg:not([hidden])") && (!back || back.hidden);
}

function groupOfTab(tab) {
  return Object.keys(NAV_GROUPS).find(g => NAV_GROUPS[g].indexOf(tab) !== -1) || "home";
}

// Petit point rouge quand une récompense attend d'être récupérée
function updateNavDots() {
  ensureWeeklyReset(state);
  // Nombre de choses à récupérer par onglet (affiché dans la pastille rouge du menu)
  const counts = {
    missions: countReadyRewards(),
    leaderboard: starRewardAvailable() ? 1 : 0,
    friends: socialPendingCount()
  };
  const groupDots = {};
  for (const [tab, n] of Object.entries(counts)) {
    document.querySelectorAll(`.seg-btn[data-tab="${tab}"], .nav-sub[data-tab="${tab}"]`).forEach(b => b.classList.toggle("has-dot", n > 0));
    if (n > 0) groupDots[groupOfTab(tab)] = (groupDots[groupOfTab(tab)] || 0) + n;
  }
  // Le cadeau de la barre du haut : les récompenses à récupérer (missions, quêtes, succès)
  const n = counts.missions;
  document.getElementById("appbarGift").hidden = n <= 0;
  document.getElementById("appbarGiftCount").textContent = n > 9 ? "9+" : String(n);
  document.getElementById("claimAllBtn").hidden = n < 2;
  document.querySelectorAll(".bnav-btn, .side-link").forEach(b => {
    const n = groupDots[b.dataset.group] || 0;
    b.classList.toggle("has-dot", n > 0);
    if (n > 0) b.dataset.dot = n > 9 ? "9+" : String(n); else delete b.dataset.dot;
  });
}

function renderPlayHub() {
  const tag = (id, text) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || "";
  };
  const ready = countReadyRewards();
  tag("playTagMissions", ready ? `${ready} à récupérer` : "");
  const left = (typeof MAX_BATTLES_PER_DAY === "number" && Array.isArray(state.battlesDone))
    ? Math.max(0, MAX_BATTLES_PER_DAY - state.battlesDone.length) : 0;
  tag("playTagArena", left ? `${left} combat${left > 1 ? "s" : ""} aujourd'hui` : "");
  tag("playTagRank", typeof starRewardAvailable === "function" && starRewardAvailable() ? "Récompense à récupérer" : "");
  tag("playTagGames", "");
}

function countReadyRewards() {
  return state.missions.filter(isMissionReady).length
    + state.quests.filter(isMissionReady).length
    + countClaimableAchievements();
}

function isTabActive(name) {
  const v = document.getElementById(`view-${name}`);
  return !!(v && v.classList.contains("active"));
}

// On ne reconstruit que ce qui est visible (gros gain de fluidité sur mobile)
function renderAll() {
  renderStats();
  if (isTabActive("home") && typeof renderHome === "function") renderHome();
  if (isTabActive("play")) renderPlayHub();
  if (isTabActive("binder")) renderBinder();
  if (isTabActive("missions")) renderMissions();
  if (isTabActive("minigames")) renderMinigames();
  if (isTabActive("boosters")) renderPackInventory();
  if (isTabActive("shop")) renderShopPacks();
  if (isTabActive("battles")) renderBattles();
  if (isTabActive("profile")) renderProfile();
  if (isTabActive("friends") && typeof renderFriends === "function") renderFriends();
}

function switchTab(tabName) {
  const group = groupOfTab(tabName);
  lastTabOfGroup[group] = tabName;
  document.querySelectorAll(".bnav-btn, .side-link").forEach(btn => btn.classList.toggle("active", btn.dataset.group === group));
  document.querySelectorAll(".seg-btn[data-tab], .nav-sub[data-tab]").forEach(btn => btn.classList.toggle("active", btn.dataset.tab === tabName));
  document.querySelectorAll(".side-subs").forEach(el => {
    const shown = Array.from(el.children).filter(b => b.style.display !== "none").length;
    el.classList.toggle("open", el.dataset.group === group && shown > 1);
  });
  const titleEl = document.getElementById("appbarTitle");
  if (titleEl) {
    const sub = TAB_TITLES[tabName];
    titleEl.innerHTML = `<span>${GROUP_TITLES[group] || ""}</span>${sub ? `<b>${sub}</b>` : ""}`;
  }
  document.querySelectorAll(".view").forEach(v => {
    v.classList.toggle("active", v.id === `view-${tabName}`);
  });
  updateSegBars(group);
  if (tabName === "home") {
    if (typeof renderHome === "function") renderHome();
  } else if (tabName === "play") {
    renderPlayHub();
  } else if (tabName === "leaderboard") {
    renderLeaderboard();
    fetchAndRenderCloudLeaderboard();
    setLeaderboardMode(leaderboardMode);
  } else if (tabName === "friends") {
    renderFriends();
    fetchSocial();
  } else if (tabName === "binder") {
    renderBinder();
  } else if (tabName === "missions") {
    renderMissions();
  } else if (tabName === "minigames") {
    renderMinigames();
  } else if (tabName === "boosters") {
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
  window.scrollTo({ top: 0, behavior: "instant" });
}

function openCardModal(cardObj, ownedCount) {
  const modal = document.getElementById("cardModal");
  document.getElementById("modalCardHeading").textContent =
    `#${String(cardObj.dex.id).padStart(3, "0")} • ${cardObj.dex.name}`;
  const preview = document.getElementById("modalCardPreview");
  preview.innerHTML = "";
  const el = buildCardElement(cardObj, { ownedCount, locked: ownedCount <= 0, big: true });
  el.style.maxWidth = "320px";
  el.style.margin = "0 auto";
  preview.appendChild(el);
  if (typeof attachCardTilt === "function") attachCardTilt(el);

  renderCardSheet(cardObj, ownedCount);
  modal.classList.add("open");
}

// Sous la carte : seulement l'amélioration (niveau, stats et description sont sur la carte)
function renderCardSheet(cardObj, ownedCount) {
  const box = document.getElementById("modalCardDetails");
  const card = cardKeyToCard(`${cardObj.dex.id}_${cardObj.shiny ? "S" : "N"}`);
  const owned = ownedCount > 0;
  const level = owned ? getCardLevel(card.key) : 1;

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
        <p class="upgrade-gain">Niveau ${level} → ${level + 1} : <strong>+${Math.round(LEVEL_BONUS * 100)} %</strong> sur toutes les stats</p>
        <div class="upgrade-costs">
          <span class="upgrade-cost ${enoughCopies ? "ok" : "missing"}">${cost.copies} doublon${cost.copies > 1 ? "s" : ""} <small>(tu en as ${spare})</small></span>
          <span class="upgrade-cost ${enoughCoins ? "ok" : "missing"}"><i class="coin" aria-hidden="true"></i> ${cost.coins}</span>
        </div>
        <button class="btn-primary btn-block" type="button" id="upgradeCardBtn" ${enoughCopies && enoughCoins ? "" : "disabled"}>
          Améliorer au niveau ${level + 1}
        </button>
      </div>`;
  }

  // Tout (niveau, stats, description) est déjà sur la carte : ici, seulement l'amélioration
  box.innerHTML = upgradeHTML + (owned ? cardSellHTML(card) : "");
  if (owned) bindCardSell(card, cardObj);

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
document.querySelectorAll(".bnav-btn, .side-link").forEach(btn => {
  // Revient sur le dernier sous-onglet ouvert de la section
  btn.addEventListener("click", () => {
    const group = btn.dataset.group;
    // Jouer et Profil rouvrent toujours leur sommaire
    let tab = HUB_GROUPS[group] || lastTabOfGroup[group] || NAV_GROUPS[group][0];
    if (tab === "admin" && !state.adminUnlocked) tab = "profile";
    switchTab(tab);
  });
});
document.querySelectorAll(".seg-btn[data-tab], .nav-sub[data-tab]").forEach(btn => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});
document.getElementById("ecBack").addEventListener("click", e => switchTab(e.currentTarget.dataset.tab || "home"));
document.querySelectorAll("[data-goto-tab]").forEach(btn => {
  btn.addEventListener("click", () => switchTab(btn.dataset.gotoTab));
});
// « Tout récupérer » : touche une à une toutes les récompenses prêtes (missions, quêtes, succès)
document.getElementById("claimAllBtn").addEventListener("click", () => {
  const coins0 = state.coins;
  const boosters0 = totalBoosters();
  let n = 0;
  for (let guard = 0; guard < 80; guard++) {
    const btn = document.querySelector("#view-missions .mission-row.is-ready > button");
    if (!btn) break;
    btn.click();
    n += 1;
  }
  if (!n) return;
  const coins = state.coins - coins0;
  const boosters = totalBoosters() - boosters0;
  const parts = [];
  if (coins > 0) parts.push(`+${formatNumber(coins)} pièces`);
  if (boosters > 0) parts.push(`+${boosters} booster${boosters > 1 ? "s" : ""}`);
  showToast(`${n} récompense${n > 1 ? "s" : ""} récupérée${n > 1 ? "s" : ""}${parts.length ? " : " + parts.join(", ") : " !"}`);
});

document.getElementById("appbarGift").addEventListener("click", () => {
  switchTab("missions");
  if (typeof showMissionsPane === "function") {
    const pane = state.missions.some(isMissionReady) ? "day" : state.quests.some(isMissionReady) ? "week" : "ach";
    showMissionsPane(pane);
  }
});
// Pièces et boosters de la barre du haut : raccourcis vers la boutique et l'ouverture
document.querySelectorAll("[data-goto]").forEach(btn => {
  btn.addEventListener("click", () => switchTab(btn.dataset.goto));
});

// Boutons « Ouvrir ×1 / ×5 / ×10 » : voir js/reveal.js

document.getElementById("buyBoosterBtn").addEventListener("click", () => {
  if (!useShopBuy()) return;
  if (!spendCoins(STANDARD_BOOSTER_PRICE)) { state.shopBuys -= 1; return; }
  state.boosters += 1;
  saveState();
  renderAll();
  showToast("1 Booster ajouté à ton stock !");
});

// Atelier de la boutique : amélioration automatique (voir js/collection.js)
document.getElementById("goUpgradeBtn").addEventListener("click", () => openAtelier("upgrade"));

// ---------- Fenêtres de révélation et de carte ----------
document.getElementById("closeCardModalBtn").addEventListener("click", () => {
  document.getElementById("cardModal").classList.remove("open");
});
document.getElementById("cardModal").addEventListener("click", e => {
  if (e.target.id === "cardModal") e.target.classList.remove("open");
});

// Adresse du site affichée en bas de page
document.getElementById("footerDomain").textContent = window.location.hostname || "stellairetcg.vercel.app";

// ---------- Fluidité : les animations décoratives hors de l'écran sont mises en pause ----------
// (tuiles des mini-jeux, dont l'icône flotte sans arrêt)
(function pauseOffscreenAnimations() {
  const grid = document.getElementById("mgGrid");
  if (!grid || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => e.target.classList.toggle("anim-paused", !e.isIntersecting));
  }, { rootMargin: "120px 0px" });
  // Les tuiles sont recréées à chaque affichage des mini-jeux : on surveille les nouvelles
  const watch = () => {
    io.disconnect();
    grid.querySelectorAll(".mg-tile").forEach(el => io.observe(el));
  };
  watch();
  new MutationObserver(watch).observe(grid, { childList: true });
})();
