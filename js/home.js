// ============================================================
// Stellaire TCG — Accueil
// Premier écran du jeu, « l'orbite » : ton avatar et ton niveau au centre,
// 8 raccourcis autour (pastille quand quelque chose t'attend). Rien ne défile.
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

// ---------- Raccourcis de l'orbite (dans le sens des aiguilles d'une montre, depuis le haut) ----------
const HOME_ORBIT = [
  { tab: "binder", label: "Classeur", color: "#3ccf8e",
    icon: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v18"/>' },
  { tab: "shop", label: "Boutique", color: "#ff6fb0",
    icon: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>' },
  { tab: "missions", label: "Missions", color: "#ffa24d", count: () => countReadyRewards(),
    icon: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m4 6 1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>' },
  { tab: "battles", label: "Arène", color: "#ff5c7a",
    icon: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6M16 16l4 4M19 21l2-2"/><path d="M9.5 6.5 13 3h3v3l-3.5 3.5"/>' },
  { tab: "minigames", label: "Mini-jeux", color: "#4fd8ff",
    icon: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3M16 12h.01M18 14h.01"/>' },
  { tab: "leaderboard", label: "Classement", color: "#ffd36b", count: () => (typeof starRewardAvailable === "function" && starRewardAvailable() ? 1 : 0),
    icon: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>' },
  { tab: "friends", label: "Social", color: "#8f7cff", count: () => (typeof socialPendingCount === "function" ? socialPendingCount() : 0),
    icon: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.2 0 3.8 1.2 4.5 3.5"/>' },
  { tab: "expeditions", label: "Expéditions", color: "#5b9dff", count: () => (typeof expReadyCount === "function" ? expReadyCount() : 0),
    icon: '<path d="M3 20 9 8l4 7 3-4 5 9z"/><circle cx="17" cy="6" r="2"/>' }
];

// Niveau de dresseur : 1 niveau toutes les 25 cartes différentes (normales, Shiny et Méga).
// Calculé à partir de la collection, rien n'est enregistré.
const HOME_LEVEL_STEP = 25;
function getTrainerLevel() {
  let n = 0;
  for (const k in state.collection) if (state.collection[k] > 0) n++;
  if (typeof countOwnedMegas === "function") n += countOwnedMegas();
  return { level: 1 + Math.floor(n / HOME_LEVEL_STEP), progress: (n % HOME_LEVEL_STEP) / HOME_LEVEL_STEP };
}

// ---------- Affichage ----------
// Accueil « orbite » : bonjour, puis toi au centre (avatar + niveau) et 8 raccourcis autour.
function renderHome() {
  const view = document.getElementById("view-home");
  if (!view) return;
  const name = state.testProfile ? "Testeur" : (state.activeAccount || "Dresseur");
  document.getElementById("homeGreeting").textContent = homeGreeting();
  document.getElementById("homeName").textContent = name;
  document.getElementById("homeLoginBtn").hidden = !!state.activeAccount;
  renderHomeOrbit();
}

function renderHomeOrbit() {
  const orbit = document.getElementById("hoOrbit");
  if (!orbit) return;
  const { level, progress } = getTrainerLevel();
  // L'anneau du niveau : un cercle de rayon 46 dans une boîte de 100
  const len = 2 * Math.PI * 46;
  const sats = HOME_ORBIT.map((s, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / HOME_ORBIT.length;
    const n = s.count ? s.count() : 0;
    return `<button type="button" class="ho-sat" data-tab="${s.tab}" style="--x:${(50 + 41 * Math.cos(a)).toFixed(2)}%;--y:${(50 + 41 * Math.sin(a)).toFixed(2)}%;--c:${s.color}">`
      + `<span class="ho-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${s.icon}</svg>${n > 0 ? `<b>${n > 9 ? "9+" : n}</b>` : ""}</span>`
      + `<span class="ho-lb">${s.label}</span></button>`;
  }).join("");
  orbit.innerHTML = `<i class="ho-ring" aria-hidden="true"></i>${sats}`
    + `<button type="button" class="ho-me" data-tab="profile" aria-label="Mon profil, niveau ${level}">`
    + `<svg class="ho-lvl" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle class="on" cx="50" cy="50" r="46" stroke-dasharray="${(len * progress).toFixed(1)} ${len.toFixed(1)}"/></svg>`
    + `<span class="ho-av">${avatarHTML(state.profile.avatar, 160, state.profile.avatarBg)}</span>`
    + `<span class="ho-niv">Niv. ${level}</span></button>`;
  homeFit();
}

// L'orbite prend toute la place sous le bonjour, sans jamais faire défiler
function homeFit() {
  const root = document.getElementById("hoRoot");
  const stage = document.getElementById("hoStage");
  if (!root || !stage || !root.offsetParent) return;
  if (typeof jFit === "function") jFit(root);
  // Ordinateur : l'orbite peut être bien plus grande
  const cap = matchMedia("(min-width: 1024px)").matches ? 640 : 420;
  const s = Math.max(220, Math.floor(Math.min(stage.clientWidth, stage.clientHeight - 24, cap)));
  root.style.setProperty("--os", `${s}px`);
  // Plus haut que le milieu : un quart de la place libre au-dessus, le reste en dessous
  root.style.setProperty("--otop", `${Math.max(6, Math.floor((stage.clientHeight - s) * 0.22))}px`);
}
window.addEventListener("resize", () => { if (isTabActive("home")) homeFit(); });

// ---------- Boutons ----------
document.getElementById("hoOrbit").addEventListener("click", e => {
  const b = e.target.closest("[data-tab]");
  if (!b) return;
  if (b.dataset.tab === "missions") {
    switchTab("missions", { returnTo: "home", returnLabel: "Accueil" });
    if (typeof showMissionsPane === "function") showMissionsPane("day");
  } else switchTab(b.dataset.tab);
});
document.getElementById("homeLoginBtn").addEventListener("click", () => {
  document.getElementById("openAccountModalBtn").click();
});
