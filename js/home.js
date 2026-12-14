// ============================================================
// Stellaire TCG — Accueil
// Premier écran du jeu : un coup d'œil sur tout ce qui compte
// (raccourcis vers chaque partie du jeu, collection, choses à faire aujourd'hui).
// Ne fait qu'afficher : tous les boutons renvoient vers les vrais onglets.
// ============================================================

// Petites icônes (même style que la barre du bas), utilisées aussi par le profil (js/profile.js)
const HOME_ICONS = {
  binder: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v16H7.5A2.5 2.5 0 0 0 5 20.5z"/><path d="M5 20.5A1.5 1.5 0 0 0 6.5 22H20"/><path d="M9 7h7"/>',
  missions: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 9 1.5 1.5L12 8M8 15l1.5 1.5L12 14M14.5 9.5H17M14.5 15.5H17"/>',
  quests: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  arena: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6M16 16l4 4M19 21l2-2"/><path d="M9.5 6.5 14 2h3v3l-4.5 4.5"/><path d="M5 14l-2 2 2 2 2-2"/>',
  trophy: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-2.5 5 2.5-1.5-7"/>',
  star: '<path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.5 2.5M16.5 16.5 19 19M5 19l2.5-2.5M16.5 7.5 19 5"/><circle cx="12" cy="12" r="2.5"/>',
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
  const dexOwned = new Set();
  let shiny = 0;
  for (const k in state.collection) {
    if (!(state.collection[k] > 0)) continue;
    const [id, variant] = k.split("_");
    dexOwned.add(id);
    if (variant === "S") shiny += 1;
  }
  return { dex: dexOwned.size, shiny };
}

// ---------- Affichage ----------
// Accueil « Écrin » : bonjour, le booster à ouvrir (seul gros bouton), la collection,
// un rappel s'il y a des récompenses, puis la vitrine.
function renderHome() {
  const view = document.getElementById("view-home");
  if (!view) return;

  const name = state.testProfile ? "Testeur" : (state.activeAccount || "Dresseur");
  document.getElementById("homeGreeting").textContent = homeGreeting();
  document.getElementById("homeName").textContent = name;
  document.getElementById("homeAvatar").innerHTML = avatarHTML(state.profile.avatar, 44, state.profile.avatarBg);
  document.getElementById("homeLoginBtn").hidden = !!state.activeAccount;

  renderHomeOpen();
  renderHomeCollection();
  renderHomeTodo();
  renderHomeShowcase();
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
  if (!box) return;
  const { cards, favCount } = getHomeShowcaseCards();
  box.innerHTML = "";
  document.getElementById("homeShowTitle").textContent = favCount ? "Ta vitrine" : "Tes plus belles cartes";
  if (!cards.length) {
    // Rien encore : 3 emplacements vides qui mènent à l'ouverture
    for (let i = 0; i < 3; i++) {
      const slot = document.createElement("button");
      slot.type = "button";
      slot.className = "ec-empty-slot";
      slot.setAttribute("aria-label", "Ouvrir un booster");
      slot.innerHTML = "<span>?</span>";
      slot.addEventListener("click", () => switchTab("boosters"));
      box.appendChild(slot);
    }
    return;
  }
  for (const c of cards) {
    const slot = document.createElement("div");
    slot.className = "ec-slot";
    slot.appendChild(c.mega
      ? buildMegaCardElement(c, { ownedCount: megaOwned(c.mega.code) })
      : buildCardElement(c, { ownedCount: state.collection[c.key] }));
    box.appendChild(slot);
  }
}

function renderHomeOpen() {
  const n = totalBoosters();
  const special = Object.values(state.packs || {}).reduce((t, v) => t + (Number(v) || 0), 0);
  const all = n + special;
  document.getElementById("homeOpenTitle").textContent = all > 0
    ? (all > 1 ? `${all} boosters t'attendent` : "1 booster t'attend")
    : "Plus de booster pour l'instant";
  const full = state.hourlyFree >= HOURLY_BOOSTER_REFILL;
  document.getElementById("homeOpenSub").textContent = full
    ? `${BOOSTER_SIZE} cartes chacun. Les gratuits sont tous là.`
    : `${BOOSTER_SIZE} cartes chacun. Prochains gratuits dans ${getHourlyBoosterTimerText()}.`;
  const btn = document.getElementById("homeOpenBtn");
  btn.textContent = all > 0 ? "Ouvrir un booster" : "Voir la boutique";
  document.getElementById("homeOpen").classList.toggle("is-empty", all <= 0);
}

function renderHomeCollection() {
  const s = getHomeCollectionStats();
  const pct = TOTAL_DEX ? s.dex / TOTAL_DEX : 0;
  setCount(document.getElementById("homeDexN"), s.dex);
  document.getElementById("homeDexTotal").textContent = TOTAL_DEX;
  document.getElementById("homeDexBar").style.width = `${(pct * 100).toFixed(1)}%`;
  const megas = typeof countOwnedMegas === "function" ? countOwnedMegas() : 0;
  const bits = [];
  if (s.shiny) bits.push(`${s.shiny} shiny`);
  if (megas) bits.push(`${megas} Méga`);
  document.getElementById("homeCollHint").textContent = s.dex
    ? `Pokédex rempli à ${Math.floor(pct * 100)} %${bits.length ? " · " + bits.join(" · ") : ""}`
    : "Ouvre des boosters pour remplir ton classeur";
}

// Un seul rappel, seulement quand il y a vraiment quelque chose à récupérer
function renderHomeTodo() {
  const n = typeof countReadyRewards === "function" ? countReadyRewards() : 0;
  const el = document.getElementById("homeTodo");
  el.hidden = n <= 0;
  document.getElementById("homeTodoN").textContent = n;
  document.getElementById("homeTodoText").textContent = n > 1 ? "récompenses à récupérer" : "récompense à récupérer";
}

// ---------- Boutons ----------
document.getElementById("homeBinderBtn").addEventListener("click", () => switchTab("binder"));
document.getElementById("homeShowAll").addEventListener("click", () => switchTab("binder"));
document.getElementById("homeOpenBtn").addEventListener("click", () => {
  const all = totalBoosters() + Object.values(state.packs || {}).reduce((t, v) => t + (Number(v) || 0), 0);
  switchTab(all > 0 ? "boosters" : "shop");
});
document.getElementById("homeTodo").addEventListener("click", () => {
  switchTab("missions", { returnTo: "home", returnLabel: "Accueil" });
  if (typeof showMissionsPane === "function") showMissionsPane("day");
});
document.getElementById("homeLoginBtn").addEventListener("click", () => {
  document.getElementById("openAccountModalBtn").click();
});
document.getElementById("homeAvatarBtn").addEventListener("click", () => switchTab("profile"));
