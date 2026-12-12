// ============================================================
// Stellaire TCG — Accueil
// Premier écran du jeu : un coup d'œil sur tout ce qui compte
// (raccourcis vers chaque partie du jeu, collection, choses à faire aujourd'hui).
// Ne fait qu'afficher : tous les boutons renvoient vers les vrais onglets.
// ============================================================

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
  pack: '<path d="M6 3h12l-1 3 1 3v9l-1 3H7l-1-3V9l1-3z"/><path d="m12 9 1.2 2.6 2.8.4-2 2 .5 2.8-2.5-1.4-2.5 1.4.5-2.8-2-2 2.8-.4z"/>',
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
      items.push({ id: "achievements", icon: "trophy", tab: "missions", pane: "ach", title: "Succès débloqués",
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
  document.getElementById("homeAvatar").innerHTML = avatarHTML(state.profile.avatar, 48, state.profile.avatarBg);
  document.getElementById("homeTitle").textContent =
    typeof getDisplayTitle === "function" ? getDisplayTitle() : "Dresseur";
  document.getElementById("homeLoginBtn").hidden = !!state.activeAccount;

  renderHomeShowcase();
  renderHomeOpen();
  renderHomeCollection();
  renderHomeToday();
}

// La vitrine : les 3 cartes favorites du profil, sinon tes Méga puis tes cartes les plus fortes
function getHomeShowcaseCards() {
  const out = [];
  const seen = new Set();
  const add = c => { if (c && !seen.has(c.key) && out.length < 3) { seen.add(c.key); out.push(c); } };
  for (const key of (state.profile.favorites || [])) {
    if (state.collection[key] > 0) { const c = cardKeyToCard(key); if (c) add(Object.assign(c, { key })); }
  }
  const favCount = out.length;
  if (typeof MEGA_CARDS !== "undefined") {
    MEGA_CARDS.filter(m => megaOwned(m.code) > 0).slice(0, 3).forEach(m => add(megaCardObj(m)));
  }
  Object.keys(state.collection).filter(k => state.collection[k] > 0)
    .map(k => { const c = cardKeyToCard(k); return c ? Object.assign(c, { key: k, p: getCardPower(c) }) : null; })
    .filter(Boolean).sort((a, b) => b.p - a.p).slice(0, 3).forEach(add);
  return { cards: out, favCount };
}

function renderHomeShowcase() {
  const box = document.getElementById("homeBestCards");
  const cap = document.getElementById("homeShowcaseCap");
  if (!box) return;
  const { cards, favCount } = getHomeShowcaseCards();
  box.innerHTML = "";
  box.dataset.n = cards.length;
  if (!cards.length) {
    // Vitrine vide : 3 dos de cartes en éventail, qui mènent à l'ouverture
    box.dataset.n = 3;
    [-1, 0, 1].forEach(i => {
      const slot = document.createElement("button");
      slot.type = "button";
      slot.className = "hm-slot hm-slot-back";
      slot.style.setProperty("--i", i);
      slot.setAttribute("aria-label", "Ouvrir un booster");
      slot.innerHTML = `<div class="hm-back rv-back">${typeof RV_BACK_HTML === "string" ? RV_BACK_HTML : ""}</div>`;
      slot.addEventListener("click", () => switchTab("boosters"));
      box.appendChild(slot);
    });
    cap.textContent = "Ouvre ton premier booster pour remplir ta vitrine";
    return;
  }
  // La plus belle au centre, les deux autres de chaque côté
  const order = cards.length === 3 ? [cards[1], cards[0], cards[2]] : cards;
  order.forEach((c, i) => {
    const slot = document.createElement("div");
    slot.className = "hm-slot";
    slot.style.setProperty("--i", cards.length === 3 ? i - 1 : cards.length === 2 ? (i ? 0.5 : -0.5) : 0);
    slot.appendChild(buildCardElement(c, { ownedCount: c.mega ? megaOwned(c.mega.code) : state.collection[c.key], eager: true }));
    box.appendChild(slot);
  });
  cap.textContent = favCount ? "Ta vitrine" : "Tes plus belles cartes · choisis ta vitrine dans ton profil";
}

function renderHomeOpen() {
  const n = totalBoosters();
  const special = Object.values(state.packs || {}).reduce((t, v) => t + (Number(v) || 0), 0);
  const all = n + special;
  document.getElementById("homeOpenTitle").textContent = all > 0
    ? `${all} booster${all > 1 ? "s" : ""} à ouvrir`
    : "Plus de booster pour l'instant";
  document.getElementById("homeOpenSub").textContent = state.hourlyFree >= HOURLY_BOOSTER_REFILL
    ? `${state.hourlyFree} gratuits prêts`
    : `Prochains gratuits dans ${getHourlyBoosterTimerText()}`;
  document.getElementById("homeOpenBtn").classList.toggle("is-empty", all <= 0);
}

function renderHomeCollection() {
  const s = getHomeCollectionStats();
  const pct = TOTAL_DEX ? s.dex / TOTAL_DEX : 0;
  document.getElementById("homeRing").style.setProperty("--p", (pct * 100).toFixed(2));
  document.getElementById("homeRingPct").textContent = `${Math.floor(pct * 100)} %`;
  document.getElementById("homeDexCount").textContent = `${s.dex} / ${TOTAL_DEX} Pokémon`;
  document.getElementById("homeShinyCount").textContent = s.shiny;
  document.getElementById("homeMegaCount").textContent = typeof countOwnedMegas === "function" ? countOwnedMegas() : 0;
}

function renderHomeToday() {
  const list = document.getElementById("homeTodayList");
  list.innerHTML = "";
  for (const it of getHomeTodayItems()) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "hm-task" + (it.ready ? " is-ready" : "") + (it.done ? " is-done" : "");
    const pct = typeof it.progress === "number" ? Math.round(Math.min(1, it.progress) * 100) : null;
    row.innerHTML = `
      <span class="hm-task-ic">${homeIcon(it.icon)}</span>
      <span class="hm-task-body"><strong>${escapeHTML(it.title)}</strong><small>${escapeHTML(it.detail)}</small></span>
      ${it.ready ? '<span class="hm-task-badge">À récupérer</span>'
        : pct != null ? `<span class="hm-task-pct" style="--p:${pct}"><b>${pct}%</b></span>` : `<span class="hm-task-go">${homeIcon("chevron")}</span>`}`;
    row.addEventListener("click", () => {
      switchTab(it.tab);
      if (it.tab === "missions" && typeof showMissionsPane === "function") showMissionsPane(it.pane || (it.id === "quests" ? "week" : "day"));
    });
    list.appendChild(row);
  }
}

// ---------- Boutons ----------
document.getElementById("homeBinderBtn").addEventListener("click", () => switchTab("binder"));
document.getElementById("homeOpenBtn").addEventListener("click", () => switchTab("boosters"));
document.getElementById("homeLoginBtn").addEventListener("click", () => {
  document.getElementById("openAccountModalBtn").click();
});
document.getElementById("homeAvatarBtn").addEventListener("click", () => switchTab("profile"));

// ---------- Rappel des missions ----------
// À l'ouverture du jeu (et au retour sur la page), au plus une fois toutes les
// 3 heures : un petit bandeau rappelle les récompenses à récupérer, ou les
// missions du jour pas finies quand la journée se termine bientôt.
const REMINDER_KEY = "stellaire_rappel";
const REMINDER_EVERY_MS = 3 * 60 * 60 * 1000;

function getMissionReminder() {
  const ready = countReadyRewards();
  if (ready > 0) {
    return { icon: "🎁", text: `${homePlural(ready, "récompense")} à récupérer`, sub: "Missions, quêtes et succès", pane: null };
  }
  const missions = state.missions || [];
  const left = missions.filter(m => m.progress < m.target).length;
  const end = new Date(); end.setHours(24, 0, 0, 0);
  const hours = (end - Date.now()) / 3600000;
  if (left > 0 && hours <= 4) {
    const h = Math.max(1, Math.round(hours));
    return { icon: "⏳", text: `${homePlural(left, "mission")} du jour à finir`, sub: `Elles se renouvellent dans ${h} h`, pane: "day" };
  }
  return null;
}

function showMissionReminder(force) {
  if (revealActive || document.hidden) return;
  if (!force && document.querySelector(".modal-backdrop.open, .sheet-backdrop, #demoGate.open")) return;
  let last = 0;
  try { last = Number(localStorage.getItem(REMINDER_KEY)) || 0; } catch (e) {}
  if (!force && Date.now() - last < REMINDER_EVERY_MS) return;
  const r = getMissionReminder();
  if (!r || isTabActive("missions")) return;
  try { localStorage.setItem(REMINDER_KEY, String(Date.now())); } catch (e) {}
  document.querySelectorAll(".mission-reminder").forEach(el => el.remove());
  const el = document.createElement("button");
  el.type = "button";
  el.className = "mission-reminder";
  el.innerHTML = `<span class="mr-icon">${r.icon}</span><span class="mr-text"><strong>${escapeHTML(r.text)}</strong><small>${escapeHTML(r.sub)}</small></span><span class="mr-go">Voir</span>`;
  const hide = () => { el.classList.remove("show"); setTimeout(() => el.remove(), 400); };
  el.addEventListener("click", () => {
    hide();
    switchTab("missions");
    if (r.pane && typeof showMissionsPane === "function") showMissionsPane(r.pane);
  });
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(hide, 7000);
}

// Plus de bandeau qui surgit : le cadeau de la barre du haut montre les récompenses en attente.

