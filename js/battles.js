// ============================================================
// Stellaire TCG — Équipes et Arène
// Le joueur compose jusqu'à 3 équipes de 6 Pokémon (parmi ses cartes)
// et affronte les dresseurs de l'Arène (1 essai par dresseur et par jour).
// Le combat lui-même (règles, IA, écran animé) est dans combat.js.
// ============================================================

// Table des types (attaquant → défenseur) : fort ×1,35 • peu efficace ×0,8 • sans effet ×0,6
const TYPE_CHART = {
  "Normal":   { strong: [], weak: ["Roche", "Acier"], immune: ["Spectre"] },
  "Feu":      { strong: ["Plante", "Glace", "Insecte", "Acier"], weak: ["Feu", "Eau", "Roche", "Dragon"], immune: [] },
  "Eau":      { strong: ["Feu", "Sol", "Roche"], weak: ["Eau", "Plante", "Dragon"], immune: [] },
  "Plante":   { strong: ["Eau", "Sol", "Roche"], weak: ["Feu", "Plante", "Poison", "Vol", "Insecte", "Dragon", "Acier"], immune: [] },
  "Électrik": { strong: ["Eau", "Vol"], weak: ["Électrik", "Plante", "Dragon"], immune: ["Sol"] },
  "Glace":    { strong: ["Plante", "Sol", "Vol", "Dragon"], weak: ["Feu", "Eau", "Glace", "Acier"], immune: [] },
  "Combat":   { strong: ["Normal", "Glace", "Roche", "Ténèbres", "Acier"], weak: ["Poison", "Vol", "Psy", "Insecte", "Fée"], immune: ["Spectre"] },
  "Poison":   { strong: ["Plante", "Fée"], weak: ["Poison", "Sol", "Roche", "Spectre"], immune: ["Acier"] },
  "Sol":      { strong: ["Feu", "Électrik", "Poison", "Roche", "Acier"], weak: ["Plante", "Insecte"], immune: ["Vol"] },
  "Vol":      { strong: ["Plante", "Combat", "Insecte"], weak: ["Électrik", "Roche", "Acier"], immune: [] },
  "Psy":      { strong: ["Combat", "Poison"], weak: ["Psy", "Acier"], immune: ["Ténèbres"] },
  "Insecte":  { strong: ["Plante", "Psy", "Ténèbres"], weak: ["Feu", "Combat", "Poison", "Vol", "Spectre", "Acier", "Fée"], immune: [] },
  "Roche":    { strong: ["Feu", "Glace", "Vol", "Insecte"], weak: ["Combat", "Sol", "Acier"], immune: [] },
  "Spectre":  { strong: ["Psy", "Spectre"], weak: ["Ténèbres"], immune: ["Normal"] },
  "Dragon":   { strong: ["Dragon"], weak: ["Acier"], immune: ["Fée"] },
  "Ténèbres": { strong: ["Psy", "Spectre"], weak: ["Combat", "Ténèbres", "Fée"], immune: [] },
  "Acier":    { strong: ["Glace", "Roche", "Fée"], weak: ["Feu", "Eau", "Électrik", "Acier"], immune: [] },
  "Fée":      { strong: ["Combat", "Dragon", "Ténèbres"], weak: ["Feu", "Poison", "Acier"], immune: [] }
};

// Les 4 dresseurs de l'Arène, du plus facile au plus dur
const ARENA_OPPONENTS = [
  {
    id: "novice", name: "Dresseur Débutant", emoji: "🧢", level: 1,
    rarities: ["Commune", "Commune", "Peu commune", "Peu commune", "Commune", "Peu commune"],
    reward: { rewardCoins: 25 }, rewardText: "+25 pièces"
  },
  {
    id: "ranger", name: "Ranger Céleste", emoji: "🌲", level: 3,
    rarities: ["Peu commune", "Rare", "Rare", "Peu commune", "Rare", "Ultra Rare"],
    reward: { rewardCoins: 60 }, rewardText: "+60 pièces"
  },
  {
    id: "champion", name: "Champion d'Arène", emoji: "🏅", level: 5,
    rarities: ["Rare", "Ultra Rare", "Ultra Rare", "Rare", "Légendaire", "Ultra Rare"],
    reward: { rewardBoosters: 1, rewardCoins: 40 }, rewardText: "+1 Booster et +40 pièces"
  },
  {
    id: "master", name: "Maître Stellaire", emoji: "👑", level: 8,
    rarities: ["Mythique", "Shiny Stellaire", "Shiny UR", "Légendaire", "Mythique", "Shiny UR"],
    reward: { rewardCoins: 100, rewardShinyCard: 1 }, rewardText: "1 carte Shiny garantie et +100 pièces"
  }
];

// Générateur aléatoire « fixe » : l'équipe adverse est la même toute la journée
function seededRandom(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function getOpponentTeam(opp) {
  const rand = seededRandom(`${getTodayKey()}:${opp.id}`);
  const used = new Set();
  return opp.rarities.map(rarity => {
    const shiny = rarity.indexOf("Shiny") === 0;
    const all = shiny ? DEX.filter(d => getShinyRarity(d) === rarity) : DEX.filter(d => d.normalRarity === rarity);
    const pool = all.filter(d => !used.has(d.id)); // jamais deux fois le même Pokémon
    const list = pool.length ? pool : all;
    const dex = list[Math.floor(rand() * list.length)] || DEX[0];
    used.add(dex.id);
    return { dex, shiny, rarity, key: `${dex.id}_${shiny ? "S" : "N"}`, level: opp.level || 1 };
  });
}

function getTeamCards(team) {
  return team.members
    .filter(k => (state.collection[k] || 0) > 0)
    .map(cardKeyToCard)
    .filter(Boolean);
}

function getTeamPower(cards, isPlayer) {
  return cards.reduce((sum, c) => sum + getCardPower(c, isPlayer ? getCardLevel(c.key) : c.level || 1), 0);
}

function giveBattleReward(opp) {
  const r = opp.reward;
  giveReward(r);
  let bonusCard = null;
  if (r.rewardShinyCard) {
    bonusCard = rollShinyFromPool(DEX, false);
    addCardToCollection(bonusCard.dex.id, true);
  }
  return bonusCard;
}

// ---- Lancer un combat (le moteur et l'écran sont dans combat.js) ----
function startBattle(oppIndex) {
  if (cb) return;
  ensureDailyBattleReset(state);
  const opp = ARENA_OPPONENTS[oppIndex];
  const saved = loadBattleProgress();
  if (saved) {
    // Un combat est déjà en cours : on le reprend
    openCombatScreen(saved, finishBattle);
    return;
  }
  const team = state.teams[state.activeTeam];
  const myCards = getTeamCards(team);
  if (!myCards.length) {
    showToast("Ajoute d'abord des Pokémon à ton équipe !");
    return;
  }
  if (state.battlesDone.includes(opp.id)) {
    showToast(`Tu as déjà affronté ${opp.name} aujourd'hui : reviens demain !`);
    return;
  }
  // L'essai du jour est compté dès le début (pas de « recommencer » en rechargeant)
  state.battlesDone.push(opp.id);
  state.battlesUsed = state.battlesDone.length;
  updateMissionProgress("m-9", 1);
  saveState();
  const battle = createBattle(oppIndex, myCards, getOpponentTeam(opp));
  saveBattleProgress(battle);
  openCombatScreen(battle, finishBattle);
  renderArena();
}

// Fin du combat : récompenses (appelé une seule fois par combat)
function finishBattle(b) {
  const opp = ARENA_OPPONENTS.find(o => o.id === b.opp);
  let bonusCard = null;
  if (b.winner === "me" && opp) {
    state.stats.battlesWon += 1;
    updateMissionProgress("w-1", 1);
    if (opp.id === "master") {
      state.stats.masterWins += 1;
      updateMissionProgress("w-5", 1);
    }
    bonusCard = giveBattleReward(opp);
  }
  saveState();
  return { bonusCard };
}

// ---- Affichage de l'onglet Combats ----
function renderBattles() {
  ensureDailyBattleReset(state);
  renderTeamEditor();
  renderArena();
}

function renderTeamEditor() {
  const tabs = document.getElementById("teamTabs");
  const slots = document.getElementById("teamSlots");
  const nameInput = document.getElementById("teamNameInput");
  const powerEl = document.getElementById("teamPower");
  const team = state.teams[state.activeTeam];

  tabs.innerHTML = "";
  state.teams.forEach((t, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip-btn" + (i === state.activeTeam ? " active" : "");
    b.textContent = t.name;
    b.addEventListener("click", () => {
      state.activeTeam = i;
      saveState();
      renderBattles();
    });
    tabs.appendChild(b);
  });

  if (document.activeElement !== nameInput) nameInput.value = team.name;

  const cards = getTeamCards(team);
  slots.innerHTML = "";
  for (let i = 0; i < TEAM_SIZE; i++) {
    const key = team.members[i];
    const card = key && (state.collection[key] || 0) > 0 ? cardKeyToCard(key) : null;
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = "team-slot" + (card ? " filled" : "");
    if (card) {
      slot.setAttribute("data-rarity", card.rarity);
      slot.innerHTML = `
        <img src="${getSpriteUrl(card.dex.id, card.shiny)}" alt="" loading="lazy" />
        <span class="team-slot-name">${escapeHTML(card.dex.name)}${card.shiny ? " ✨" : ""}</span>
        <span class="team-slot-power">⚔ ${getCardPower(card)}</span>
        <span class="team-slot-remove" aria-label="Retirer">✕</span>`;
    } else {
      slot.innerHTML = `<span class="team-slot-plus">+</span><span class="team-slot-name">Place ${i + 1}</span>`;
    }
    slot.addEventListener("click", e => {
      if (card && e.target.classList.contains("team-slot-remove")) {
        team.members.splice(i, 1);
        saveState();
        renderBattles();
        return;
      }
      openCardPicker({
        title: `${team.name} • place ${i + 1}`,
        exclude: team.members.filter((k, idx) => idx !== i),
        sortByPower: true,
        onPick: pickedKey => {
          const members = team.members.slice();
          if (i < members.length) members[i] = pickedKey; else members.push(pickedKey);
          team.members = members.slice(0, TEAM_SIZE);
          saveState();
          renderBattles();
          renderStats();
        }
      });
    });
    slots.appendChild(slot);
  }
  powerEl.textContent = `Puissance : ${getTeamPower(cards, true)} • ${cards.length} / ${TEAM_SIZE} Pokémon`;
}

function renderArena() {
  const list = document.getElementById("arenaList");
  const status = document.getElementById("battleStatus");
  const total = ARENA_OPPONENTS.length;
  const left = Math.max(0, total - state.battlesDone.length);
  status.textContent = `${left} / ${total} combat${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""} aujourd'hui`;
  status.className = "pill " + (left > 0 ? "pill-gold" : "pill-red");

  const teamCards = getTeamCards(state.teams[state.activeTeam]);
  const ongoing = loadBattleProgress();
  list.innerHTML = "";
  if (ongoing) {
    const o = ARENA_OPPONENTS.find(x => x.id === ongoing.opp);
    const banner = document.createElement("div");
    banner.className = "arena-resume";
    banner.innerHTML = `<span>⚔️ Combat en cours contre <strong>${escapeHTML(o.name)}</strong> (${ongoing.me.eclats} ✦ ${ongoing.foe.eclats})</span><button class="btn-primary" type="button">Reprendre</button>`;
    banner.querySelector("button").addEventListener("click", () => startBattle(ARENA_OPPONENTS.indexOf(o)));
    list.appendChild(banner);
  }
  ARENA_OPPONENTS.forEach((opp, idx) => {
    const oppCards = getOpponentTeam(opp);
    const isOngoing = !!ongoing && ongoing.opp === opp.id;
    const card = document.createElement("div");
    card.className = "arena-card";
    card.innerHTML = `
      <div class="arena-head">
        <span class="arena-emoji"><img src="img/arene/${opp.id}.webp" alt="" loading="lazy" onerror="this.replaceWith('${opp.emoji}')" /></span>
        <div>
          <strong>${escapeHTML(opp.name)}</strong>
          <div class="panel-desc">Pokémon niveau ${opp.level} • Puissance ${getTeamPower(oppCards, false)} • Récompense : ${escapeHTML(opp.rewardText)}</div>
        </div>
      </div>
      <div class="arena-team">${oppCards.map(c => `<figure><img src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="${escapeHTML(c.dex.name)}" loading="lazy" /><figcaption>${escapeHTML(c.dex.type1)}</figcaption></figure>`).join("")}</div>
      <p class="panel-desc">Types de l'équipe : ${[...new Set(oppCards.map(c => c.dex.type1))].map(t => escapeHTML(t)).join(", ")}. Prépare des Pokémon qui ont l'avantage !</p>
      <button class="btn-primary" type="button">${isOngoing ? "Reprendre le combat" : state.battlesDone.includes(opp.id) ? "Déjà affronté aujourd'hui" : "Combattre"}</button>
    `;
    const btn = card.querySelector("button");
    btn.disabled = !isOngoing && (state.battlesDone.includes(opp.id) || !teamCards.length || !!ongoing);
    btn.addEventListener("click", () => startBattle(idx));
    list.appendChild(card);
  });
}

document.getElementById("teamNameInput").addEventListener("input", e => {
  const name = e.target.value.trim().slice(0, 20);
  if (!name) return;
  state.teams[state.activeTeam].name = name;
  saveState();
  const active = document.querySelector("#teamTabs .chip-btn.active");
  if (active) active.textContent = name;
});

document.getElementById("autoTeamBtn").addEventListener("click", () => {
  const owned = Object.keys(state.collection).filter(k => state.collection[k] > 0).map(cardKeyToCard).filter(Boolean);
  if (!owned.length) {
    showToast("Ouvre d'abord quelques boosters !");
    return;
  }
  owned.sort((a, b) => getCardPower(b) - getCardPower(a));
  state.teams[state.activeTeam].members = owned.slice(0, TEAM_SIZE).map(c => c.key);
  saveState();
  renderBattles();
  renderStats();
  showToast("Équipe remplie avec tes 6 Pokémon les plus puissants !");
});
