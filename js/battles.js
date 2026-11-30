// ============================================================
// Stellaire TCG — Équipes et Arène
// Le joueur compose jusqu'à 3 équipes de 6 Pokémon (parmi ses cartes)
// et affronte les dresseurs de l'Arène (1 essai par dresseur et par jour).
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

function typeMultiplier(attacker, defender) {
  const atkTypes = [attacker.dex.type1, attacker.dex.type2].filter(Boolean);
  const defTypes = [defender.dex.type1, defender.dex.type2].filter(Boolean);
  let best = 0.6;
  for (const atk of atkTypes) {
    const chart = TYPE_CHART[atk];
    let m = 1;
    if (chart) {
      for (const def of defTypes) {
        if (chart.strong.indexOf(def) !== -1) m *= 1.35;
        else if (chart.weak.indexOf(def) !== -1) m *= 0.8;
        else if (chart.immune.indexOf(def) !== -1) m *= 0.6;
      }
    }
    best = Math.max(best, m);
  }
  return Math.min(1.8, best);
}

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

// ---- Combat : 6 duels, ton Pokémon n°1 contre le n°1 adverse, etc. ----
// Chaque duel se joue au tour par tour avec les stats des cartes :
// le plus rapide frappe en premier, l'Attaque (× avantage de type) est
// réduite par la Défense adverse, le premier à 0 PV perd.
function fightDuel(mine, theirs) {
  const a = getCardStats(mine, getCardLevel(mine.key));
  const b = getCardStats(theirs, theirs.level || 1);
  const multA = typeMultiplier(mine, theirs);
  const multB = typeMultiplier(theirs, mine);
  const hpMaxA = a.pv * 2;
  const hpMaxB = b.pv * 2;
  let hpA = hpMaxA;
  let hpB = hpMaxB;
  const hit = (atk, mult, def) => Math.max(1, atk * mult * (60 / (60 + def))) * (0.85 + Math.random() * 0.3);
  const firstA = a.vit > b.vit || (a.vit === b.vit && Math.random() < 0.5);
  let aTurn = firstA;
  for (let t = 0; t < 40 && hpA > 0 && hpB > 0; t++) {
    if (aTurn) hpB -= hit(a.atq, multA, b.def);
    else hpA -= hit(b.atq, multB, a.def);
    aTurn = !aTurn;
  }
  const leftA = Math.max(0, hpA) / hpMaxA;
  const leftB = Math.max(0, hpB) / hpMaxB;
  const win = hpB <= 0 ? true : hpA <= 0 ? false : leftA >= leftB;
  return { win, leftA, leftB, firstA, advantage: multA };
}

function simulateBattle(myCards, oppCards) {
  const duels = [];
  let myWins = 0;
  let mySum = 0;
  let oppSum = 0;
  for (let i = 0; i < TEAM_SIZE; i++) {
    const mine = myCards[i] || null;
    const theirs = oppCards[i];
    if (!mine) {
      duels.push({ mine: null, theirs, win: false });
      continue;
    }
    const d = fightDuel(mine, theirs);
    if (d.win) myWins += 1;
    mySum += d.leftA;
    oppSum += d.leftB;
    duels.push({ mine, theirs, win: d.win, advantage: d.advantage, hpLeft: Math.round((d.win ? d.leftA : d.leftB) * 100), firstA: d.firstA });
  }
  const victory = myWins > 3 || (myWins === 3 && mySum >= oppSum);
  return { duels, myWins, victory };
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

let battleRunning = false;

function startBattle(oppIndex) {
  if (battleRunning) return;
  ensureDailyBattleReset(state);
  const opp = ARENA_OPPONENTS[oppIndex];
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
  state.battlesDone.push(opp.id);
  state.battlesUsed = state.battlesDone.length;
  updateMissionProgress("m-9", 1);
  battleRunning = true;
  const oppCards = getOpponentTeam(opp);
  const result = simulateBattle(myCards, oppCards);

  let bonusCard = null;
  if (result.victory) {
    state.stats.battlesWon += 1;
    updateMissionProgress("w-1", 1);
    if (opp.id === "master") {
      state.stats.masterWins += 1;
      updateMissionProgress("w-5", 1);
    }
    bonusCard = giveBattleReward(opp);
  }
  saveState();
  showBattleAnimation(opp, team, result, bonusCard);
}

function showBattleAnimation(opp, team, result, bonusCard) {
  const modal = document.getElementById("battleModal");
  const title = document.getElementById("battleTitle");
  const list = document.getElementById("battleDuels");
  const outcome = document.getElementById("battleOutcome");
  const closeBtn = document.getElementById("closeBattleBtn");
  title.textContent = `${team.name} contre ${opp.emoji} ${opp.name}`;
  list.innerHTML = "";
  outcome.innerHTML = "";
  outcome.className = "battle-outcome";
  closeBtn.disabled = true;
  modal.classList.add("open");

  let score = 0;
  result.duels.forEach((d, i) => {
    setTimeout(() => {
      if (d.win) score += 1;
      const row = document.createElement("div");
      row.className = "duel-row " + (d.win ? "duel-win" : "duel-lose");
      const side = (c, label) => c
        ? `<div class="duel-side"><img src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="" loading="eager" /><div><strong>${escapeHTML(c.dex.name)}${c.shiny ? " ✨" : ""}</strong><span>Niv. ${c.level || getCardLevel(c.key)} • ⚔ ${getCardPower(c, c.level || getCardLevel(c.key))}</span></div></div>`
        : `<div class="duel-side duel-empty"><div class="duel-placeholder">?</div><div><strong>${label}</strong><span>Place vide</span></div></div>`;
      const hint = d.mine
        ? (d.advantage > 1 ? '<span class="duel-hint">Super efficace !</span>' : `<span class="duel-hint duel-hp">${d.hpLeft}% PV</span>`)
        : "";
      row.innerHTML = `${side(d.mine, "Personne")}<div class="duel-vs">${d.win ? "✔" : "✖"}${hint}</div>${side(d.theirs, "")}`;
      list.appendChild(row);
      document.getElementById("battleScore").textContent = `${score} / ${i + 1}`;
    }, 450 + i * 650);
  });

  setTimeout(() => {
    battleRunning = false;
    closeBtn.disabled = false;
    outcome.classList.add(result.victory ? "is-win" : "is-lose");
    const extra = bonusCard ? `<div class="panel-desc">Carte gagnée : <strong>${escapeHTML(bonusCard.dex.name)} ✨ (${escapeHTML(bonusCard.rarity)})</strong></div>` : "";
    outcome.innerHTML = result.victory
      ? `<strong>Victoire ${result.myWins} – ${TEAM_SIZE - result.myWins} !</strong><div class="panel-desc">Récompense : ${escapeHTML(opp.rewardText)}</div>${extra}`
      : `<strong>Défaite ${result.myWins} – ${TEAM_SIZE - result.myWins}</strong><div class="panel-desc">Renforce ton équipe ou choisis des types plus efficaces.</div>`;
    renderAll();
  }, 450 + result.duels.length * 650 + 200);
}

document.getElementById("closeBattleBtn").addEventListener("click", () => {
  if (battleRunning) return;
  document.getElementById("battleModal").classList.remove("open");
});
document.getElementById("battleScore").textContent = "0 / 0";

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
  list.innerHTML = "";
  ARENA_OPPONENTS.forEach((opp, idx) => {
    const oppCards = getOpponentTeam(opp);
    const card = document.createElement("div");
    card.className = "arena-card";
    card.innerHTML = `
      <div class="arena-head">
        <span class="arena-emoji"><img src="img/arene/${opp.id}.png" alt="" loading="lazy" onerror="this.replaceWith('${opp.emoji}')" /></span>
        <div>
          <strong>${escapeHTML(opp.name)}</strong>
          <div class="panel-desc">Pokémon niveau ${opp.level} • Puissance ${getTeamPower(oppCards, false)} • Récompense : ${escapeHTML(opp.rewardText)}</div>
        </div>
      </div>
      <div class="arena-team">${oppCards.map(c => `<figure><img src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="${escapeHTML(c.dex.name)}" loading="lazy" /><figcaption>${escapeHTML(c.dex.type1)}</figcaption></figure>`).join("")}</div>
      <p class="panel-desc">Astuce : place tes Pokémon dans l'ordre pour qu'ils aient l'avantage de type sur leur adversaire.</p>
      <button class="btn-primary" type="button">${state.battlesDone.includes(opp.id) ? "Déjà affronté aujourd'hui" : "Combattre"}</button>
    `;
    const btn = card.querySelector("button");
    btn.disabled = state.battlesDone.includes(opp.id) || !teamCards.length;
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
