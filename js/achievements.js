// ============================================================
// Stellaire TCG — Succès
// Objectifs à long terme. Chaque succès donne une récompense
// et débloque un titre à afficher sur son profil.
// ============================================================

// Ces comptes relisent toute la collection et sont demandés des dizaines de fois par
// affichage : on garde le résultat le temps d'un seul affichage.
let achMemo = null;
function achOnce(name, compute) {
  if (!achMemo) { achMemo = {}; setTimeout(() => { achMemo = null; }, 0); }
  const k = `${name}:${Object.keys(state.collection).length}`;
  if (!(k in achMemo)) achMemo[k] = compute();
  return achMemo[k];
}

function countUniquePokemon() {
  return achOnce("dex", () => {
    const ids = new Set();
    for (const k of Object.keys(state.collection)) ids.add(k.slice(0, -2));
    return ids.size;
  });
}

function countShinies() {
  return achOnce("shiny", () => Object.keys(state.collection).filter(k => k.endsWith("_S")).length);
}

// Meilleure progression sur une région, en % de ses Pokémon (version normale)
function bestRegionPercent() { return achOnce("region", bestRegionNow); }
function bestRegionNow() {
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

// ---------- Les Succès : un mur de médailles ----------
// Or = obtenue · or brillant entouré = à récupérer · gris = pas encore
// (le gris se remplit d'or doucement, à mesure qu'on avance).
const ACH_IC = {
  boost: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M12 8l1.4 2.8 3 .4-2.2 2.1.5 3L12 14.9l-2.7 1.4.5-3-2.2-2.1 3-.4z"/>',
  dex: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
  region: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  shiny: '<path d="M12 3l2 6.2 6.2 2-6.2 2L12 19.5l-2-6.3-6.2-2L10 9.2z"/>',
  spend: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 9.5h3.8a1.7 1.7 0 0 1 0 3.4h-2.6a1.7 1.7 0 0 0 0 3.4h3.8"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  win: '<path d="M14.5 17.5 3.5 6.5v-3h3l11 11M13 19l6-6M16 16l4 4"/>',
  master: '<path d="M3.5 8l4.2 4L12 5.5 16.3 12l4.2-4-2 11h-13z"/>',
  star: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>'
};
function achIcon(a) {
  const k = a.id.split("-")[1];
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ACH_IC[k] || ACH_IC.shiny}</svg>`;
}

function achMedalHTML(a, { progress, claimed, ready }, big) {
  const pct = Math.round((progress / a.target) * 100);
  const cls = claimed ? "is-won" : ready ? "is-ready" : "is-locked";
  return `<span class="ach-medal ${cls}${big ? " is-big" : ""}" style="--p:${claimed || ready ? 100 : pct}%"><span>${achIcon(a)}</span></span>`;
}

function achSub(a, r) {
  const unit = a.unit || "";
  if (r.ready) return '<small class="is-gold">À récupérer !</small>';
  if (r.claimed) return "<small>Obtenue</small>";
  return `<small>${formatNumber(r.progress)}${unit} / ${formatNumber(a.target)}${unit}</small>`;
}

function claimAchievement(a) {
  if (isAchievementClaimed(a) || getAchievementProgress(a) < a.target) return false;
  state.achievementsClaimed.push(a.id);
  giveReward(a.reward);
  saveState();
  renderAll();
  showToast(`Succès « ${a.name} » ! Nouveau titre : ${a.title}`);
  return true;
}

// Toucher une médaille : ce qu'il faut faire, ce que ça rapporte, et « Récupérer »
function openAchievement(a) {
  const r = { progress: getAchievementProgress(a), claimed: isAchievementClaimed(a) };
  r.ready = !r.claimed && r.progress >= a.target;
  const unit = a.unit || "";
  const pct = Math.round((r.progress / a.target) * 100);
  const box = document.createElement("div");
  box.className = "ach-sheet";
  box.innerHTML = `
    ${achMedalHTML(a, r, true)}
    <h3>${escapeHTML(a.name)}</h3>
    <p>${escapeHTML(a.desc)}</p>
    ${r.claimed ? "" : `<div class="ach-bar"><span><i style="width:${pct}%"></i></span><b>${formatNumber(r.progress)}${unit} / ${formatNumber(a.target)}${unit}</b></div>`}
    <div class="st-group">
      <div class="st-row"><span class="st-label">Récompense</span><em class="st-val">${describeReward(a.reward)}</em></div>
      <div class="st-row"><span class="st-label">Titre</span><em class="st-val">${escapeHTML(a.title)}</em></div>
    </div>
    ${r.ready ? '<button type="button" class="st-done" data-claim>Récupérer</button>' : r.claimed ? '<p class="ach-done">Obtenue ✓</p>' : ""}`;
  const close = openSheet({ content: box });
  const btn = box.querySelector("[data-claim]");
  if (btn) btn.addEventListener("click", () => { if (claimAchievement(a)) close(); });
}

function renderAchievements() {
  const list = document.getElementById("achievementsList");
  const countEl = document.getElementById("achievementsCount");
  if (!list) return;
  const done = ACHIEVEMENTS.filter(isAchievementClaimed).length;
  if (countEl) countEl.textContent = `${done} / ${ACHIEVEMENTS.length}`;

  // À récupérer d'abord, puis les médailles gagnées, puis les plus avancées
  const rows = ACHIEVEMENTS.map(a => {
    const progress = getAchievementProgress(a);
    const claimed = isAchievementClaimed(a);
    return { a, progress, claimed, ready: !claimed && progress >= a.target };
  });
  const order = r => (r.ready ? 0 : r.claimed ? 1 : 2);
  rows.sort((x, y) => order(x) - order(y) || (order(x) === 2 ? y.progress / y.a.target - x.progress / x.a.target : 0));

  list.className = "ach-wall";
  list.innerHTML = rows.map((r, i) => `
    <button type="button" class="ach-item${r.ready ? " is-ready" : r.claimed ? "" : " is-locked"}" data-i="${i}">
      ${achMedalHTML(r.a, r)}
      <b>${escapeHTML(r.a.name)}</b>${achSub(r.a, r)}
    </button>`).join("");
  list.querySelectorAll("[data-i]").forEach(b => b.addEventListener("click", () => openAchievement(rows[Number(b.dataset.i)].a)));
}
