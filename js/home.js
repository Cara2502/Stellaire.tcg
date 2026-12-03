// ============================================================
// Stellaire TCG — Accueil
// Premier écran du jeu : un coup d'œil sur tout ce qui compte
// (boosters prêts, collection, choses à faire aujourd'hui, dernier tirage)
// et des raccourcis vers chaque partie du jeu.
// Ne fait qu'afficher : tous les boutons renvoient vers les vrais onglets.
// ============================================================

const HOME_RARITY_COLORS = {
  "Commune": "#c79a6b",
  "Peu commune": "#3ccf8e",
  "Rare": "#4d8ff0",
  "Ultra Rare": "#b07cff",
  "Légendaire": "#ffcf4d",
  "Mythique": "#ff5f9a",
  "Shiny R": "#5fe0d0",
  "Shiny SR": "#7fd3ff",
  "Shiny UR": "#ffd36e",
  "Shiny Stellaire": "#ff8fd8"
};

// Petites icônes (même style que la barre du bas)
const HOME_ICONS = {
  binder: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v16H7.5A2.5 2.5 0 0 0 5 20.5z"/><path d="M5 20.5A1.5 1.5 0 0 0 6.5 22H20"/><path d="M9 7h7"/>',
  missions: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 9 1.5 1.5L12 8M8 15l1.5 1.5L12 14M14.5 9.5H17M14.5 15.5H17"/>',
  quests: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  games: '<rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="18" cy="14" r="1"/>',
  arena: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6M16 16l4 4M19 21l2-2"/><path d="M9.5 6.5 14 2h3v3l-4.5 4.5"/><path d="M5 14l-2 2 2 2 2-2"/>',
  ranking: '<path d="M8 3h8v6a4 4 0 0 1-8 0z"/><path d="M8 5H5a3 3 0 0 0 3 4.5M16 5h3a3 3 0 0 1-3 4.5"/><path d="M12 13v4M8 21h8M9.5 17h5"/>',
  shop: '<path d="M4 8h16l-1.2 11.2A2 2 0 0 1 16.8 21H7.2a2 2 0 0 1-2-1.8z"/><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  trophy: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-2.5 5 2.5-1.5-7"/>',
  star: '<path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.5 2.5M16.5 16.5 19 19M5 19l2.5-2.5M16.5 7.5 19 5"/><circle cx="12" cy="12" r="2.5"/>',
  upgrade: '<path d="M12 19V5M6 11l6-6 6 6"/><path d="M5 21h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>'
};

function homeIcon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${HOME_ICONS[name] || ""}</svg>`;
}

function homeGreeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "Bonjour";
  if (h >= 12 && h < 18) return "Bon après-midi";
  return "Bonsoir";
}

function homePlural(n, word, plural) {
  return `${n} ${n > 1 ? (plural || word + "s") : word}`;
}

// ---------- Les chiffres affichés ----------
function getHomeCollectionStats() {
  const keys = Object.keys(state.collection).filter(k => state.collection[k] > 0);
  const dexOwned = new Set();
  let normal = 0;
  let shiny = 0;
  for (const k of keys) {
    const [id, variant] = k.split("_");
    dexOwned.add(id);
    if (variant === "S") shiny += 1; else normal += 1;
  }
  let upgradable = 0;
  try { upgradable = typeof countUpgradableCards === "function" ? countUpgradableCards() : 0; } catch (e) { upgradable = 0; }
  return { dex: dexOwned.size, normal, shiny, upgradable };
}

function getHomeTodayItems() {
  const items = [];

  const missions = state.missions || [];
  const mDone = missions.filter(m => m.progress >= m.target).length;
  const mReady = missions.filter(isMissionReady).length;
  items.push({
    id: "missions", icon: "missions", tab: "missions", title: "Missions du jour",
    detail: mReady ? `${homePlural(mReady, "récompense")} à récupérer` : `${mDone} / ${missions.length} terminées`,
    progress: missions.length ? mDone / missions.length : 0, ready: mReady > 0
  });

  const quests = state.quests || [];
  const qDone = quests.filter(q => q.progress >= q.target).length;
  const qReady = quests.filter(isMissionReady).length;
  items.push({
    id: "quests", icon: "quests", tab: "missions", title: "Quêtes de la semaine",
    detail: qReady ? `${homePlural(qReady, "récompense")} à récupérer` : `${qDone} / ${quests.length} terminées`,
    progress: quests.length ? qDone / quests.length : 0, ready: qReady > 0
  });

  if (typeof MAX_BATTLES_PER_DAY === "number" && Array.isArray(state.battlesDone)) {
    const left = Math.max(0, MAX_BATTLES_PER_DAY - state.battlesDone.length);
    items.push({
      id: "arena", icon: "arena", tab: "battles", title: "Arène",
      detail: left ? `${homePlural(left, "dresseur")} à affronter aujourd'hui` : "Tous les dresseurs battus, reviens demain",
      progress: (MAX_BATTLES_PER_DAY - left) / MAX_BATTLES_PER_DAY, ready: false, done: left === 0
    });
  }

  if (typeof countClaimableAchievements === "function") {
    const n = countClaimableAchievements();
    if (n > 0) {
      items.push({ id: "achievements", icon: "trophy", tab: "profile", title: "Succès débloqués",
        detail: `${homePlural(n, "succès", "succès")} à récupérer`, ready: true });
    }
  }

  if (typeof starRewardAvailable === "function" && starRewardAvailable()) {
    items.push({ id: "star", icon: "star", tab: "leaderboard", title: "Champion de la semaine",
      detail: "Ta récompense t'attend dans le classement", ready: true });
  }

  return items;
}

// ---------- Affichage ----------
function renderHome() {
  const view = document.getElementById("view-home");
  if (!view) return;

  // Bonjour + profil
  const name = state.testProfile ? "Testeur" : (state.activeAccount || "Dresseur");
  document.getElementById("homeGreeting").textContent = homeGreeting();
  document.getElementById("homeName").textContent = name;
  document.getElementById("homeAvatar").innerHTML = avatarHTML(state.profile.avatar, 56);
  document.getElementById("homeTitle").textContent =
    typeof getDisplayTitle === "function" ? getDisplayTitle() : "Dresseur";
  const loginBtn = document.getElementById("homeLoginBtn");
  loginBtn.hidden = !!state.activeAccount;

  renderHomeHero();
  renderHomeCollection();
  renderHomeToday();
  renderHomeLastPull();
}

function renderHomeHero() {
  const total = totalBoosters();
  const hero = document.getElementById("homeHero");
  hero.classList.toggle("is-empty", total <= 0);

  document.getElementById("homeHeroKicker").textContent = total > 0 ? "Prêt à ouvrir" : "Boosters gratuits";
  document.getElementById("homeHeroTitle").textContent = total > 0
    ? `${homePlural(total, "booster")} à ouvrir`
    : "Plus de booster pour l'instant";
  document.getElementById("homeFreeCount").textContent = `${state.hourlyFree} / ${HOURLY_BOOSTER_REFILL}`;
  document.getElementById("homeBonusCount").textContent = state.boosters;
  updateHomeTimer();

  const openBtn = document.getElementById("homeOpenBtn");
  const shopBtn = document.getElementById("homeShopBtn");
  openBtn.hidden = total <= 0;
  shopBtn.classList.toggle("btn-primary", total <= 0);
  shopBtn.classList.toggle("btn-big", total <= 0);
  shopBtn.classList.toggle("btn-secondary", total > 0);

  // Boosters spéciaux en stock (type, région, Shiny, Légendaire)
  const special = Object.keys(state.packs || {}).reduce((sum, id) => sum + (state.packs[id] > 0 ? state.packs[id] : 0), 0);
  const specialBtn = document.getElementById("homeSpecialBtn");
  specialBtn.hidden = special <= 0;
  specialBtn.querySelector("strong").textContent = homePlural(special, "booster spécial", "boosters spéciaux");
}

function updateHomeTimer() {
  const el = document.getElementById("homeTimer");
  if (el) el.textContent = getHourlyBoosterTimerText();
}

function renderHomeCollection() {
  const s = getHomeCollectionStats();
  const pct = TOTAL_DEX ? s.dex / TOTAL_DEX : 0;
  const ring = document.getElementById("homeRing");
  ring.style.setProperty("--p", (pct * 100).toFixed(2));
  document.getElementById("homeRingPct").textContent = `${Math.floor(pct * 100)} %`;
  document.getElementById("homeDexCount").textContent = `${s.dex} / ${TOTAL_DEX}`;
  document.getElementById("homeNormalCount").textContent = s.normal;
  document.getElementById("homeShinyCount").textContent = s.shiny;
  document.getElementById("homeUpgradeText").innerHTML = s.upgradable > 0
    ? `<strong>${s.upgradable}</strong> carte${s.upgradable > 1 ? "s" : ""} prête${s.upgradable > 1 ? "s" : ""} à être améliorée${s.upgradable > 1 ? "s" : ""}`
    : "Aucune carte à améliorer pour l'instant";
  document.getElementById("homeUpgradeBtn").classList.toggle("is-ready", s.upgradable > 0);
}

function renderHomeToday() {
  const list = document.getElementById("homeTodayList");
  list.innerHTML = "";
  for (const it of getHomeTodayItems()) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "home-task" + (it.ready ? " is-ready" : "") + (it.done ? " is-done" : "");
    const bar = typeof it.progress === "number"
      ? `<span class="home-task-bar"><span style="width:${Math.round(Math.min(1, it.progress) * 100)}%"></span></span>`
      : "";
    row.innerHTML = `
      <span class="home-task-icon">${homeIcon(it.icon)}</span>
      <span class="home-task-body">
        <strong>${escapeHTML(it.title)}</strong>
        <small>${escapeHTML(it.detail)}</small>
        ${bar}
      </span>
      ${it.ready ? '<span class="home-task-badge">À récupérer</span>' : `<span class="home-task-go">${homeIcon("chevron")}</span>`}`;
    row.addEventListener("click", () => switchTab(it.tab));
    list.appendChild(row);
  }
}

function renderHomeLastPull() {
  const wrap = document.getElementById("homeLastPull");
  const strip = document.getElementById("homeLastPullStrip");
  const pack = Array.isArray(state.lastPack) ? state.lastPack : [];
  wrap.hidden = pack.length === 0;
  if (!pack.length) return;
  strip.innerHTML = "";
  const order = typeof summaryRank === "function" ? (a, b) => summaryRank(b) - summaryRank(a) : () => 0;
  pack.slice().sort(order).forEach(item => {
    const key = `${item.dex.id}_${item.shiny ? "S" : "N"}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "home-pull" + (item.shiny ? " is-shiny" : "");
    btn.style.setProperty("--rc", HOME_RARITY_COLORS[item.rarity] || "#c79a6b");
    btn.title = `${item.dex.name} • ${item.rarity}`;
    btn.innerHTML = `
      <span class="home-pull-art"><img src="${getSpriteUrl(item.dex.id, item.shiny)}" alt="" loading="lazy" decoding="async" /></span>
      <span class="home-pull-name">${escapeHTML(item.dex.name)}</span>
      <span class="home-pull-rar">${escapeHTML(item.rarity)}</span>
      ${item.isNew ? '<span class="home-pull-new">Nouveau</span>' : ""}`;
    btn.addEventListener("click", () => openCardModal(item, state.collection[key] || 1));
    strip.appendChild(btn);
  });
}

// ---------- Boutons ----------
function homeGoToUpgrades() {
  const filter = document.getElementById("ownedFilter");
  if (filter && Array.from(filter.options || []).some(o => o.value === "upgrade")) {
    filter.value = "upgrade";
    filter.dispatchEvent(new Event("change"));
  }
  state.binderPage = 0;
  switchTab("binder");
}

document.getElementById("homeOpenBtn").addEventListener("click", () => {
  switchTab("boosters");
  selectPack("standard");
  const btn = document.getElementById("openBoosterBtn");
  if (btn && !btn.disabled) btn.click();
});
document.getElementById("homeShopBtn").addEventListener("click", () => switchTab("shop"));
document.getElementById("homeSpecialBtn").addEventListener("click", () => switchTab("boosters"));
document.getElementById("homeBinderBtn").addEventListener("click", () => switchTab("binder"));
document.getElementById("homeUpgradeBtn").addEventListener("click", homeGoToUpgrades);
document.getElementById("homeLastPullBtn").addEventListener("click", () => switchTab("boosters"));
document.getElementById("homeLoginBtn").addEventListener("click", () => {
  document.getElementById("openAccountModalBtn").click();
});
document.getElementById("homeAvatarBtn").addEventListener("click", () => switchTab("profile"));
document.querySelectorAll("#view-home [data-home-tab]").forEach(btn => {
  btn.addEventListener("click", () => switchTab(btn.dataset.homeTab));
});

// Le compte à rebours des boosters gratuits avance chaque seconde (seulement si l'accueil est affiché)
setInterval(() => {
  if (isTabActive("home")) updateHomeTimer();
}, 1000);
