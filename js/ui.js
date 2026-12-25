// ============================================================
// Stellaire TCG — Interface
// Compteurs, onglets, boutique, classeur, fenêtre de carte.
// ============================================================

const ecReducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

// Un chiffre qui change défile jusqu'à sa nouvelle valeur (pièces, collection).
// La première fois, ou si l'élément n'est pas à l'écran, il s'affiche directement.
function setCount(el, to, fmt = formatNumber) {
  if (!el) return;
  const from = Number(el.dataset.n);
  el.dataset.n = to;
  cancelAnimationFrame(el._cu);
  if (!Number.isFinite(from) || from === to || ecReducedMotion.matches || document.hidden || !el.offsetParent) {
    el.textContent = fmt(to);
    return;
  }
  const t0 = performance.now();
  const dur = Math.min(900, 380 + Math.abs(to - from) * 3);
  const step = now => {
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) el._cu = requestAnimationFrame(step);
  };
  el._cu = requestAnimationFrame(step);
  if (to > from) {
    el.classList.remove("ec-bump");
    void el.offsetWidth;
    el.classList.add("ec-bump");
  }
}

function renderStats() {
  renderAccountBadge();
  if (isTabActive("leaderboard")) renderLeaderboard();

  document.getElementById("statBoosters").textContent = totalBoosters();
  setCount(document.getElementById("statCoins"), state.coins);
  document.getElementById("statOwned").textContent = Object.keys(state.collection).length;
  if (typeof renderBinderProgress === "function") renderBinderProgress();
  if (typeof renderOpenButtons === "function") renderOpenButtons();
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
  renderTrainerCard();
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
  play: ["play", "missions", "minigames", "battles", "expeditions", "tower", "leaderboard"],
  social: ["friends"],
  me: ["profile"],
  admin: ["admin"]
};
// Profil : s'ouvre par la carte de dresseur (en haut) ; Admin : par le bouton doré du haut
const HUB_GROUPS = { play: "play", me: "profile", admin: "admin" };

// Fil d'Ariane affiché en haut de la page (ordinateur)
const GROUP_TITLES = { home: "Accueil", boosters: "Boosters", binder: "Classeur", play: "Jouer", social: "Social", me: "Profil", admin: "Admin" };
const TAB_TITLES = {
  home: "", boosters: "Ouvrir", shop: "Boutique", binder: "", play: "",
  missions: "Missions", minigames: "Mini-jeux", battles: "Arène", expeditions: "Expéditions", tower: "La Tour", leaderboard: "Classement",
  profile: "", friends: "", admin: ""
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
    // Page ouverte depuis une autre section (ex. Succès depuis le Profil) : on y revient
    const from = ecReturnTo && ecReturnTo.tab === tab ? ecReturnTo : null;
    back.hidden = from ? false : (!hub || tab === hub);
    back.dataset.tab = from ? from.to : (hub || "");
    document.getElementById("ecBackLabel").textContent = from ? from.label
      : tab === "admin" && typeof admPage === "string" && admPage !== "home" ? "Admin" // dans une page de l'Admin
      : tab === "battles" && clPage !== "home" ? "Arène" // dans une page du Colisée
      : (GROUP_TITLES[group] || "Retour");
  }
  const wrap = document.querySelector(".seg-wrap");
  if (wrap) wrap.hidden = !wrap.querySelector(".seg:not([hidden])"); // le bouton retour est dans la barre du haut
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
    friends: socialPendingCount(),
    expeditions: typeof expReadyCount === "function" ? expReadyCount() : 0,
    battles: typeof clNews === "function" ? clNews() : 0 // on t'a attaqué, ou une récompense de saison t'attend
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

// L'onglet Jouer est dans js/jouer.js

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
  if (isTabActive("tower")) renderTower();
  if (isTabActive("expeditions")) renderExpeditions();
  if (isTabActive("profile")) renderProfile();
  if (isTabActive("friends") && typeof renderFriends === "function") renderFriends();
}

// Retour vers la page d'où l'on vient, quand ce n'est pas le sommaire de la section
let ecReturnTo = null; // { tab, to, label }

// iPhone : quand l'appli s'ouvre directement sur une page qui ne défile pas, Safari garde
// parfois une mauvaise hauteur d'écran et la barre du bas flotte trop haut (passer par
// Profil, qui défile, la remettait en place). On refait ce passage en silence : la page
// peut défiler le temps de deux images, puis on la bloque à nouveau.
// Sur iPhone, la barre du bas ne se met à sa vraie place qu'après un vrai défilement
// de la page. Les pages sans défilement n'en font jamais : on en fait un d'un pixel,
// invisible, sur une page rallongée un instant, puis on remet tout comme avant.
// Seulement sur les écrans tactiles : sur ordinateur, la page rallongée faisait apparaître
// la barre de défilement, la largeur changeait, ce qui relançait le recalage… en boucle
// (tout le site tremblait sans arrêt).
// iPhone et iPad seulement : ce recalage redessine toute la page deux fois, inutile ailleurs.
const VP_TOUCH = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function vpSettle() {
  if (!VP_TOUCH) return;
  const html = document.documentElement;
  const y = window.scrollY;
  let pad = document.getElementById("vpPad");
  if (!pad) {
    pad = document.createElement("div");
    pad.id = "vpPad";
    pad.setAttribute("aria-hidden", "true");
    pad.style.cssText = "height:120vh;width:1px;pointer-events:none;visibility:hidden";
  }
  document.body.appendChild(pad);
  html.classList.add("vp-free");
  void html.offsetHeight;
  window.scrollTo({ top: y + 1, behavior: "instant" });
  // On remet en place après deux images (ou 120 ms si l'écran est en pause)
  let done = false;
  const back = () => {
    if (done) return;
    done = true;
    window.scrollTo({ top: NO_SCROLL_TABS.includes(document.body.dataset.tab) ? 0 : y, behavior: "instant" });
    pad.remove();
    html.classList.remove("vp-free");
  };
  requestAnimationFrame(() => requestAnimationFrame(back));
  setTimeout(back, 120);
}
window.addEventListener("load", () => { vpSettle(); setTimeout(vpSettle, 500); setTimeout(vpSettle, 1500); });
window.addEventListener("pageshow", e => { if (e.persisted) vpSettle(); });
window.addEventListener("orientationchange", () => setTimeout(vpSettle, 300));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(vpSettle, 100); });
// La taille visible de l'écran change (barre de Safari, clavier…) : on recale aussi
if (window.visualViewport) {
  let vpT = 0;
  let vpH = visualViewport.height;
  visualViewport.addEventListener("resize", () => {
    // Seule la hauteur compte (barre de Safari) : un changement de largeur ne relance rien
    if (Math.abs(visualViewport.height - vpH) < 1) return;
    vpH = visualViewport.height;
    // Seulement sur les pages qui ne défilent pas, et jamais pendant qu'on écrit (clavier)
    if (!NO_SCROLL_TABS.includes(document.body.dataset.tab)) return;
    if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    clearTimeout(vpT);
    vpT = setTimeout(vpSettle, 150);
  });
}

// La page entière ne défile jamais : ces pages tiennent dans l'écran, et les pages à liste
// (Admin, Amis, Missions, Classement) ont un haut fixe et une seule zone qui défile (css/cadre.css)
const NO_SCROLL_TABS = ["home", "shop", "boosters", "binder", "play", "minigames", "battles", "tower", "expeditions", "profile",
  "admin", "friends", "missions", "leaderboard"];

function switchTab(tabName, opts = {}) {
  document.body.dataset.tab = tabName; // la page affichée (la Boutique colore tout l'écran)
  if (tabName !== "shop" && typeof cpHoldEnd === "function") cpHoldEnd(false); // pas d'achat hors de la Boutique
  ecReturnTo = opts.returnTo ? { tab: tabName, to: opts.returnTo, label: opts.returnLabel || "Retour" } : null;
  const group = groupOfTab(tabName);
  lastTabOfGroup[group] = tabName;
  document.querySelectorAll(".bnav-btn, .side-link").forEach(btn => btn.classList.toggle("active", btn.dataset.group === group));
  document.getElementById("appbarAdmin").classList.toggle("active", tabName === "admin");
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
    const on = v.id === `view-${tabName}`;
    // Nouvelle page : ses blocs arrivent en cascade (pendant 0,45 s seulement,
    // pour que les listes redessinées plus tard ne clignotent pas)
    if (on && !v.classList.contains("active")) {
      v.classList.add("ec-enter");
      clearTimeout(v._enterT);
      v._enterT = setTimeout(() => v.classList.remove("ec-enter"), 450);
    }
    v.classList.toggle("active", on);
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
    arSlot = -1;
    clOpen();
  } else if (tabName === "tower") {
    renderTower();
  } else if (tabName === "expeditions") {
    expSel = null; // on revient toujours sur la carte
    renderExpeditions();
  } else if (tabName === "profile") {
    renderProfile();
  } else if (tabName === "admin") {
    renderAdminTab();
  }
  // Remise en haut à l'image suivante : la page est déjà mise en place, ça ne coûte plus rien
  requestAnimationFrame(() => { if (window.scrollY) window.scrollTo({ top: 0, behavior: "instant" }); });
  // Changer de page recale aussi la barre du bas, une fois l'arrivée de la page finie
  clearTimeout(vpTabT);
  vpTabT = setTimeout(vpSettle, 450);
}
let vpTabT = 0;

function openCardModal(cardObj, ownedCount) {
  const modal = document.getElementById("cardModal");
  const dex = cardObj.dex;
  const region = typeof bxRegionName === "function" ? bxRegionName(dex.gen) : "";
  document.getElementById("modalCardHeading").textContent =
    `N° ${String(dex.id).padStart(3, "0")}${region ? " · " + region : ""}`;
  const preview = document.getElementById("modalCardPreview");
  preview.innerHTML = "";
  const el = buildCardElement(cardObj, { ownedCount, locked: ownedCount <= 0, big: true, noClick: true });
  preview.appendChild(el);
  if (typeof attachCardTilt === "function") attachCardTilt(el);
  setCardAmbient(getSpriteThumbUrl(dex.id, cardObj.shiny), el.dataset.rarity);
  renderCardFav(cardObj, ownedCount);
  renderCardSheet(cardObj, ownedCount);
  if (!modal.classList.contains("open")) modal.querySelector(".modal-box").scrollTop = 0;
  modal.classList.add("open");
}

// Fond de la fiche : l'image de la carte, très floue, et la couleur de sa rareté
function setCardAmbient(src, rarity) {
  const amb = document.getElementById("cardAmbient");
  if (!amb) return;
  amb.style.backgroundImage = src ? `url("${src}")` : "none";
  document.getElementById("cardModal").dataset.rarity = rarity || "";
}

// Étoile : met la carte dans la vitrine du profil (3 cartes au plus), ou l'en retire
function renderCardFav(cardObj, ownedCount) {
  const btn = document.getElementById("cardFavBtn");
  if (!btn) return;
  const key = cardObj.mega ? "" : `${cardObj.dex.id}_${cardObj.shiny ? "S" : "N"}`;
  btn.hidden = !key || ownedCount <= 0;
  const favs = state.profile.favorites || [];
  const on = favs.includes(key);
  btn.classList.toggle("on", on);
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.setAttribute("aria-label", on ? "Retirer de ma vitrine" : "Mettre dans ma vitrine");
  btn.onclick = () => {
    const list = (state.profile.favorites || []).slice();
    const i = list.indexOf(key);
    if (i >= 0) {
      list.splice(i, 1);
      showToast("Retirée de ta vitrine");
    } else if (list.length >= 3) {
      showToast("Ta vitrine est pleine : retire d'abord une carte (Profil)");
      return;
    } else {
      list.push(key);
      showToast("Ajoutée à ta vitrine ✦");
    }
    state.profile.favorites = list;
    saveState();
    renderCardFav(cardObj, ownedCount);
    if (isTabActive("home") && typeof renderHome === "function") renderHome();
    if (isTabActive("profile")) renderProfile();
  };
}

function renderCardSheet(cardObj, ownedCount) {
  const box = document.getElementById("modalCardDetails");
  const card = cardKeyToCard(`${cardObj.dex.id}_${cardObj.shiny ? "S" : "N"}`);
  const owned = ownedCount > 0;
  const level = owned ? getCardLevel(card.key) : 1;
  const st = getCardStats(card, level);
  const canGrow = owned && level < MAX_CARD_LEVEL;
  const next = canGrow ? getCardStats(card, level + 1) : null;
  const statsHTML = [["PV", "pv"], ["ATQ", "atq"], ["DÉF", "def"], ["VIT", "vit"]].map(([label, k]) =>
    `<div><span>${label}</span><b>${st[k]}</b>${next ? `<small>→ ${next[k]}</small>` : ""}</div>`).join("");

  // Ligne d'état : niveau et exemplaires, ou « pas encore trouvée »
  const status = owned
    ? `Niveau ${level}${level >= MAX_CARD_LEVEL ? " (max)" : ""} · ${ownedCount} exemplaire${ownedCount > 1 ? "s" : ""}`
    : "Pas encore dans ton classeur";

  let action = "";
  if (!owned) {
    const row = Array.isArray(DROP_RATES) ? DROP_RATES.find(r => r[0] === card.rarity) : null;
    const hint = card.shiny
      ? ` : environ ${formatRate(SHINY_CHANCE)} des cartes sont Shiny`
      : row ? ` : environ ${formatRate(row[1])} des cartes de booster sont de cette rareté` : "";
    action = `<p class="cs-note">Carte ${escapeHTML(card.rarity)}${hint}. Ouvre des boosters pour la trouver.</p>`;
  } else if (level >= MAX_CARD_LEVEL) {
    action = '<p class="cs-note cs-max">Niveau maximum atteint. Bravo !</p>';
  } else {
    const cost = getUpgradeCost(card);
    const okCopies = cost.okCopies;
    const okCoins = state.coins >= cost.coins;
    const why = !okCopies
      ? `Il te manque ${essenceText(cost.ess, cost.need - getEssences(cost.ess))} (tu en as ${formatNumber(getEssences(cost.ess))})`
      : !okCoins ? `Il te manque ${formatNumber(cost.coins - state.coins)} pièces` : "";
    // Ce qu'il faut : ses doublons d'abord, le reste en essences de sa couleur
    const parts = [];
    if (cost.own) parts.push(`${cost.own} doublon${cost.own > 1 ? "s" : ""}`);
    if (cost.need) parts.push(`${cost.need} ${essenceIcon(cost.ess)}`);
    parts.push(`${formatNumber(cost.coins)} <i class="coin" aria-hidden="true"></i>`);
    action = `
      <button class="ec-btn cs-up" type="button" id="upgradeCardBtn" ${okCopies && okCoins ? "" : "disabled"}>
        Améliorer au niveau ${level + 1}
        <small>${parts.join(" + ")} · +${Math.round(LEVEL_BONUS * 100)} % sur toutes les stats</small>
      </button>
      ${why ? `<p class="cs-why">${why}</p>` : ""}`;
  }

  box.innerHTML = `
    <p class="cs-status">${status}</p>
    <div class="cs-stats">${statsHTML}</div>
    ${action}
    <p class="cs-lore">${escapeHTML(card.dex.lore || "")}</p>
    ${owned ? cardSellHTML(card) : ""}`;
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
      if (typeof rvVibrate === "function") rvVibrate(30);
      showToast(`${card.dex.name} passe au niveau ${getCardLevel(card.key)} !`);
      renderAll();
    });
  }
}

// 0.035 → « 3,5 % »
function formatRate(r) {
  const p = r * 100;
  return `${p < 1 ? p.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : p.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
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
    if (tab === "admin" && !state.adminUnlocked) tab = "home";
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
  for (const a of ACHIEVEMENTS) {
    if (isAchievementClaimed(a) || getAchievementProgress(a) < a.target) continue;
    state.achievementsClaimed.push(a.id);
    giveReward(a.reward);
    n += 1;
  }
  if (!n) return;
  saveState();
  renderAll();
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


// ---------- Fenêtres de révélation et de carte ----------
document.getElementById("closeCardModalBtn").addEventListener("click", () => {
  document.getElementById("cardModal").classList.remove("open");
});
document.getElementById("cardModal").addEventListener("click", e => {
  if (e.target.id === "cardModal") e.target.classList.remove("open");
});

// Touche Échap : ferme le volet ou la fenêtre du dessus ; la fiche d'une carte rend
// ensuite la main à la carte d'où on l'a ouverte (navigation au clavier)
let ecCardOpener = null;
document.addEventListener("focusin", e => {
  const card = e.target.closest && e.target.closest(".tcg-card[role=button], .bx-slot");
  if (card) ecCardOpener = card;
});
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const sheet = [...document.querySelectorAll(".sheet-backdrop.open")].pop();
  if (sheet) { sheet.dispatchEvent(new MouseEvent("click", { bubbles: true })); return; }
  const modal = [...document.querySelectorAll(".modal-backdrop.open")].pop();
  if (!modal) return;
  const close = modal.querySelector(".close-btn");
  if (!close) return; // fenêtre qui attend un choix (bienvenue, mot de passe) : Échap ne la ferme pas
  close.click();
  if (modal.id === "cardModal" && ecCardOpener && document.contains(ecCardOpener)) ecCardOpener.focus();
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
