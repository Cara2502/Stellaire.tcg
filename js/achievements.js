// ============================================================
// Stellaire TCG — Succès
// Objectifs à long terme. Chaque succès donne une récompense
// et débloque un titre à afficher sur son profil.
// ============================================================

function countUniquePokemon() {
  const ids = new Set();
  for (const k of Object.keys(state.collection)) ids.add(k.split("_")[0]);
  return ids.size;
}

function countShinies() {
  return Object.keys(state.collection).filter(k => k.endsWith("_S")).length;
}

// Meilleure progression sur une région, en % de ses Pokémon (version normale)
function bestRegionPercent() {
  let best = 0;
  for (const g of GEN_RANGES) {
    let owned = 0;
    for (let id = g.start; id <= g.end; id++) if (state.collection[`${id}_N`]) owned += 1;
    best = Math.max(best, Math.floor((owned / (g.end - g.start + 1)) * 100));
  }
  return best;
}

const ACHIEVEMENTS = [
  { id: "a-boost-1", name: "Premier booster", desc: "Ouvrir 1 booster", target: 1, value: () => state.stats.boostersOpened, reward: { rewardCoins: 50 }, title: "Apprenti" },
  { id: "a-boost-100", name: "Collectionneur", desc: "Ouvrir 100 boosters", target: 100, value: () => state.stats.boostersOpened, reward: { rewardCoins: 1000 }, title: "Collectionneur" },
  { id: "a-boost-500", name: "Accro aux boosters", desc: "Ouvrir 500 boosters", target: 500, value: () => state.stats.boostersOpened, reward: { rewardCoins: 3000, rewardShinyPack: 1 }, title: "Accro aux boosters" },
  { id: "a-dex-151", name: "Explorateur", desc: "Avoir 151 Pokémon différents", target: 151, value: countUniquePokemon, reward: { rewardCoins: 500 }, title: "Explorateur" },
  { id: "a-dex-500", name: "Chercheur", desc: "Avoir 500 Pokémon différents", target: 500, value: countUniquePokemon, reward: { rewardCoins: 1500 }, title: "Chercheur" },
  { id: "a-dex-1025", name: "Pokédex complet", desc: "Avoir les 1025 Pokémon", target: 1025, value: countUniquePokemon, reward: { rewardCoins: 10000, rewardShinyPack: 3 }, title: "Maître du Pokédex" },
  { id: "a-region", name: "Gardien de région", desc: "Compléter une région entière (cartes normales)", target: 100, unit: "%", value: bestRegionPercent, reward: { rewardCoins: 1500 }, title: "Gardien de région" },
  { id: "a-shiny-10", name: "Chasseur de Shinys", desc: "Avoir 10 Shinys différents", target: 10, value: countShinies, reward: { rewardCoins: 800 }, title: "Chasseur de Shinys" },
  { id: "a-shiny-100", name: "Étoile brillante", desc: "Avoir 100 Shinys différents", target: 100, value: countShinies, reward: { rewardCoins: 5000 }, title: "Étoile brillante" },
  { id: "a-spend-5k", name: "Dépensier", desc: "Dépenser 5 000 pièces", target: 5000, value: () => state.stats.coinsSpent, reward: { rewardCoins: 300 }, title: "Dépensier" },
  { id: "a-spend-50k", name: "Magnat", desc: "Dépenser 50 000 pièces", target: 50000, value: () => state.stats.coinsSpent, reward: { rewardCoins: 2000 }, title: "Magnat" },
  { id: "a-team", name: "Stratège", desc: "Former une équipe complète de 3 Pokémon pour l'Arène", target: 3, value: () => Math.min(3, Math.max(...state.teams.map(t => getTeamCards(t).length))), reward: { rewardCoins: 200 }, title: "Stratège" },
  { id: "a-win-10", name: "Combattant", desc: "Gagner 10 combats dans l'Arène", target: 10, value: () => state.stats.battlesWon, reward: { rewardCoins: 500 }, title: "Combattant" },
  { id: "a-win-100", name: "Champion", desc: "Gagner 50 combats dans l'Arène", target: 50, value: () => state.stats.battlesWon, reward: { rewardCoins: 3000 }, title: "Champion" },
  { id: "a-master", name: "Le Maître est tombé", desc: "Battre le Maître Stellaire", target: 1, value: () => state.stats.masterWins, reward: { rewardCoins: 1000 }, title: "Maître Stellaire" },
  { id: "a-star-400", name: "Réflexes d'acier", desc: "Attraper une étoile filante en moins de 400 ms", target: 1, value: () => (state.stats.bestStarMs > 0 && state.stats.bestStarMs < 400 ? 1 : 0), reward: { rewardCoins: 400 }, title: "Éclair" }
];

const DEFAULT_TITLE = "Dresseur";

function getAchievementProgress(a) {
  let v = 0;
  try { v = Number(a.value()) || 0; } catch (e) { v = 0; }
  return Math.min(a.target, Math.max(0, v));
}

function isAchievementClaimed(a) {
  return state.achievementsClaimed.indexOf(a.id) !== -1;
}

function countClaimableAchievements() {
  return ACHIEVEMENTS.filter(a => !isAchievementClaimed(a) && getAchievementProgress(a) >= a.target).length;
}

// Titres disponibles = « Dresseur » + ceux des succès récupérés
function getUnlockedTitles() {
  return [DEFAULT_TITLE].concat(ACHIEVEMENTS.filter(isAchievementClaimed).map(a => a.title));
}

function isKnownTitle(title) {
  return title === DEFAULT_TITLE || ACHIEVEMENTS.some(a => a.title === title);
}

function formatNumber(n) {
  return Number(n).toLocaleString("fr-FR");
}

function renderAchievements() {
  const list = document.getElementById("achievementsList");
  const countEl = document.getElementById("achievementsCount");
  if (!list) return;
  const done = ACHIEVEMENTS.filter(isAchievementClaimed).length;
  if (countEl) countEl.textContent = `${done} / ${ACHIEVEMENTS.length}`;

  // Prêts à récupérer d'abord, puis en cours, puis terminés (progression calculée une fois par succès)
  const rows = ACHIEVEMENTS.map(a => {
    const progress = getAchievementProgress(a);
    const claimed = isAchievementClaimed(a);
    return { a, progress, claimed, ready: !claimed && progress >= a.target };
  });
  const order = r => (r.claimed ? 2 : r.ready ? 0 : 1);
  rows.sort((x, y) => order(x) - order(y));

  list.innerHTML = "";
  for (const { a, progress, claimed, ready } of rows) {
    const pct = Math.round((progress / a.target) * 100);
    const unit = a.unit || "";
    const row = document.createElement("div");
    row.className = "list-row mission-row" + (ready ? " is-ready" : "") + (claimed ? " is-claimed" : "");
    row.innerHTML = `
      <span class="ms-ic ms-ic-ach" aria-hidden="true" style="--p:${Math.min(100, pct)}">${claimed ? '<svg viewBox="0 0 24 24"><path d="M8 3h8v6a4 4 0 0 1-8 0z"/><path d="M8 5H5a3 3 0 0 0 3 4.5M16 5h3a3 3 0 0 1-3 4.5"/><path d="M12 13v4M8 21h8M9.5 17h5"/></svg>' : ready ? '<svg viewBox="0 0 24 24"><rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v7.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V12M12 8v13"/><path d="M12 8C10.5 4 7 3.5 6.5 5.5S9.5 8 12 8Zm0 0c1.5-4 5-4.5 5.5-2.5S14.5 8 12 8Z"/></svg>' : `<b>${Math.min(100, pct)}%</b>`}</span>
      <div class="mission-main">
        <strong>${escapeHTML(a.name)}</strong>
        <div class="panel-desc">${escapeHTML(a.desc)} • Titre : <em>${escapeHTML(a.title)}</em></div>
        <div class="progress-bar"><span style="width:${pct}%"></span></div>
        <div class="panel-desc">${formatNumber(progress)}${unit} / ${formatNumber(a.target)}${unit} • ${describeReward(a.reward)}</div>
      </div>
      <button class="${ready ? "btn-primary" : "btn-secondary"}" ${ready ? "" : "disabled"}>${claimed ? "Obtenu ✓" : ready ? "Récupérer" : "En cours"}</button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      if (isAchievementClaimed(a) || getAchievementProgress(a) < a.target) return;
      state.achievementsClaimed.push(a.id);
      giveReward(a.reward);
      saveState();
      renderAll();
      showToast(`Succès « ${a.name} » ! Nouveau titre : ${a.title}`);
    });
    list.appendChild(row);
  }
}
