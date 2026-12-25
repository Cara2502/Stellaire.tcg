// ============================================================
// Stellaire TCG — Onglet Jouer
// Une liste illustrée de 6 lignes : Arène, Expéditions, La Tour,
// puis Missions, Mini-jeux, Classement. Une seule info par ligne ;
// en doré quand quelque chose t'attend. Tout tient sur l'écran.
// ============================================================

const JOUER_ROWS = [
  { tab: "battles", name: "Arène", img: "img/jouer/arene.webp", pos: "62% 62%" },
  { tab: "expeditions", name: "Expéditions", img: "img/lieux/foret.webp", pos: "50% 45%" },
  { tab: "tower", name: "La Tour", img: "img/jouer/tour.webp", pos: "62% 45%" },
  { tab: "missions", name: "Missions", img: "img/jouer/missions.webp", pos: "70% 55%" },
  { tab: "minigames", name: "Mini-jeux", img: "img/jouer/minijeux.webp", pos: "60% 55%" },
  { tab: "leaderboard", name: "Classement", img: "img/jouer/classement.webp", pos: "70% 38%" }
];

const jPlural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

// L'info d'une ligne : [texte, à récupérer ?]
function jouerInfo(tab) {
  if (tab === "battles") {
    ensureDailyBattleReset(state);
    const news = clHubInfo(); // le Colisée : attaques reçues, récompense de saison
    if (news) return news;
    const left = Math.max(0, MAX_BATTLES_PER_DAY - state.battlesDone.length) + (cl.data ? cl.data.restants : 0);
    return [left ? jPlural(left, "combat") : "De retour demain", false];
  }
  if (tab === "expeditions") {
    const list = expList();
    const ready = expReadyCount();
    if (ready) return [`${ready} prête${ready > 1 ? "s" : ""}`, true];
    if (list.length) {
      const next = Math.min(...list.map(expEnd));
      return [`Retour dans ${expFmt(next - Date.now())}`, false];
    }
    return [`${EXP_MAX} équipes libres`, false];
  }
  if (tab === "tower") {
    ensureTowerReset();
    if (state.tower.run) return [`Étage ${state.tower.run.floor} en cours`, true];
    if (towerTriesLeft() <= 0) return ["De retour demain", false];
    return [state.tower.best ? `Record : étage ${state.tower.best}` : `${TOWER_FLOORS} étages`, false];
  }
  if (tab === "missions") {
    const ready = countReadyRewards();
    if (ready) return [`${ready} à récupérer`, true];
    const done = state.missions.filter(m => m.progress >= m.target).length;
    return [`${done} / ${state.missions.length} aujourd'hui`, false];
  }
  if (tab === "minigames") {
    const used = ["starTriesUsed", "rainTriesUsed", "seqTriesUsed", "quizTriesUsed"].reduce((n, k) => n + (state[k] || 0), 0);
    const left = Math.max(0, 4 * MAX_STAR_TRIES_PER_DAY - used) + (state.chestOpenedIndex === -1 ? 1 : 0);
    return [left ? jPlural(left, "essai") : "De retour demain", false];
  }
  if (tab === "leaderboard") {
    if (typeof starRewardAvailable === "function" && starRewardAvailable()) return ["Récompense à récupérer", true];
    return [jPlural(Object.keys(state.collection).length, "carte"), false];
  }
  return ["", false];
}

function renderPlayHub() {
  const root = document.getElementById("jhRoot");
  if (!root) return;
  root.innerHTML = `<h1 class="j-title">Jouer</h1><div class="jh-list">${JOUER_ROWS.map((r, i) => {
    const [txt, hot] = jouerInfo(r.tab);
    return `<button type="button" class="jh-row${hot ? " is-hot" : ""}${i === 3 ? " is-group" : ""}" data-goto-tab="${r.tab}">
      <img src="${r.img}" alt="" style="object-position:${r.pos}" decoding="async" />
      <span class="jh-txt"><b>${r.name}</b><small>${hot ? "<i></i>" : ""}${escapeHTML(txt)}</small></span>
      <span class="jh-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg></span>
    </button>`;
  }).join("")}</div>`;
  jFit(root);
}

document.getElementById("jhRoot").addEventListener("click", e => {
  const b = e.target.closest("[data-goto-tab]");
  if (b) switchTab(b.dataset.gotoTab);
});

// Ces pages tiennent pile dans l'écran : on leur donne la hauteur restante
function jFit(root) {
  if (!root || !root.offsetParent) return;
  const main = root.closest("main");
  const below = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
  let top = 0;
  for (let el = root; el; el = el.offsetParent) top += el.offsetTop;
  root.style.setProperty("--fit-h", `${Math.max(300, innerHeight - top - below)}px`);
}

window.addEventListener("resize", () => {
  ["jhRoot", "arRoot", "twRoot", "exRoot"].forEach(id => jFit(document.getElementById(id)));
});
