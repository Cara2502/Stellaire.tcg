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

// Les dresseurs de l'Arène, du plus facile au plus dur (1 essai chacun par jour)
//  - bg : image de fond de l'arène (fond-<bg>.webp) si le dresseur n'a pas la sienne
//  - typed : l'équipe est du type du « Ciel du jour »
//  - mirror : l'équipe copie les raretés et le niveau de TON équipe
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
    id: "specialist", name: "Spécialiste du Ciel", emoji: "🌤️", level: 4, bg: "ranger", typed: true, noImg: true,
    rarities: ["Rare", "Rare", "Ultra Rare", "Peu commune", "Rare", "Ultra Rare"],
    reward: { rewardBoosters: 1, rewardCoins: 30 }, rewardText: "+1 Booster et +30 pièces"
  },
  {
    id: "champion", name: "Champion d'Arène", emoji: "🏅", level: 5,
    rarities: ["Rare", "Ultra Rare", "Ultra Rare", "Rare", "Légendaire", "Ultra Rare"],
    reward: { rewardBoosters: 1, rewardCoins: 40 }, rewardText: "+1 Booster et +40 pièces"
  },
  {
    id: "rival", name: "Rival Stellaire", emoji: "😼", level: 1, bg: "champion", mirror: true, noImg: true,
    rarities: [],
    reward: { rewardCoins: 90 }, rewardText: "+90 pièces"
  },
  {
    id: "master", name: "Maître Stellaire", emoji: "👑", level: 8,
    rarities: ["Mythique", "Shiny Stellaire", "Shiny UR", "Légendaire", "Mythique", "Shiny UR"],
    reward: { rewardCoins: 100, rewardShinyCard: 1 }, rewardText: "1 carte Shiny garantie et +100 pièces"
  }
];

// Entraînement : sans limite et sans récompense, contre une équipe aussi forte que la tienne
const TRAINING_OPPONENT = {
  id: "training", name: "Entraînement", emoji: "🎯", level: 1, bg: "novice", mirror: true, noImg: true, training: true,
  rarities: [], reward: {}, rewardText: "Aucune (combat pour s'entraîner)"
};

const findOpponent = id => (id === TRAINING_OPPONENT.id ? TRAINING_OPPONENT : ARENA_OPPONENTS.find(o => o.id === id));

// Ciel du jour : un type est mis à l'honneur, ses attaques font +20 % de dégâts
const ARENA_SKIES = {
  "Normal": "Ciel paisible", "Feu": "Ciel ardent", "Eau": "Pluie d'étoiles", "Plante": "Ciel fleuri",
  "Électrik": "Ciel orageux", "Glace": "Ciel givré", "Combat": "Ciel de bataille", "Poison": "Brume toxique",
  "Sol": "Tempête de sable", "Vol": "Grand vent", "Psy": "Aurore psychique", "Insecte": "Ciel bourdonnant",
  "Roche": "Pluie de météores", "Spectre": "Nuit hantée", "Dragon": "Ciel draconique", "Ténèbres": "Éclipse",
  "Acier": "Ciel métallique", "Fée": "Ciel féerique"
};
const SKY_BONUS = 1.2;

function getArenaSky(dayKey) {
  const types = Object.keys(ARENA_SKIES);
  const rand = seededRandom(`${dayKey || getTodayKey()}:ciel`);
  const type = types[Math.floor(rand() * types.length)] || "Normal";
  return { type, name: ARENA_SKIES[type] };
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

// Niveau moyen et raretés de l'équipe du joueur (pour le Rival et l'Entraînement)
function getMirrorSpec() {
  const cards = getTeamCards(state.teams[state.activeTeam]);
  if (!cards.length) return { level: 1, rarities: ["Commune", "Commune", "Peu commune"] };
  const level = Math.max(1, Math.round(cards.reduce((s, c) => s + getCardLevel(c.key), 0) / cards.length));
  return { level, rarities: cards.map(c => c.rarity) };
}

function getOpponentTeam(opp) {
  // L'Entraînement change à chaque fois, les dresseurs gardent la même équipe toute la journée
  const rand = opp.training ? Math.random : seededRandom(`${getTodayKey()}:${opp.id}`);
  const spec = opp.mirror ? getMirrorSpec() : { level: opp.level || 1, rarities: opp.rarities };
  const skyType = opp.typed ? getArenaSky().type : null;
  const hasType = d => !skyType || d.type1 === skyType || d.type2 === skyType;
  const used = new Set();
  return spec.rarities.map(rarity => {
    const shiny = rarity.indexOf("Shiny") === 0;
    let all = shiny ? DEX.filter(d => getShinyRarity(d) === rarity) : DEX.filter(d => d.normalRarity === rarity);
    if (skyType) {
      // Spécialiste : uniquement des Pokémon du type du jour (rareté proche si besoin)
      const typed = all.filter(hasType);
      all = typed.length ? typed : DEX.filter(hasType);
    }
    const pool = all.filter(d => !used.has(d.id)); // jamais deux fois le même Pokémon
    const list = pool.length ? pool : all;
    const dex = list[Math.floor(rand() * list.length)] || DEX[0];
    used.add(dex.id);
    return { dex, shiny, rarity, key: `${dex.id}_${shiny ? "S" : "N"}`, level: spec.level };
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
function startBattle(oppId) {
  if (cb) return;
  ensureDailyBattleReset(state);
  const opp = findOpponent(oppId);
  const saved = loadBattleProgress();
  if (saved) {
    // Un combat est déjà en cours : on le reprend
    openCombatScreen(saved, finishBattle);
    return;
  }
  if (!opp) return;
  const team = state.teams[state.activeTeam];
  const myCards = getTeamCards(team);
  if (!myCards.length) {
    showToast("Ajoute d'abord des Pokémon à ton équipe !");
    return;
  }
  if (!opp.training) {
    if (state.battlesDone.includes(opp.id)) {
      showToast(`Tu as déjà affronté ${opp.name} aujourd'hui : reviens demain !`);
      return;
    }
    // L'essai du jour est compté dès le début (pas de « recommencer » en rechargeant)
    state.battlesDone.push(opp.id);
    state.battlesUsed = state.battlesDone.length;
    updateMissionProgress("m-9", 1);
    saveState();
  }
  const battle = createBattle(opp, myCards, getOpponentTeam(opp));
  saveBattleProgress(battle);
  openCombatScreen(battle, finishBattle);
  renderArena();
}

// Victoire parfaite : aucun de tes Pokémon K.O.
const PERFECT_BONUS = 20;

// Fin du combat : récompenses (appelé une seule fois par combat)
function finishBattle(b) {
  const opp = findOpponent(b.opp);
  let bonusCard = null;
  let perfect = false;
  if (b.winner === "me" && opp && !opp.training) {
    state.stats.battlesWon += 1;
    updateMissionProgress("w-1", 1);
    if (opp.id === "master") {
      state.stats.masterWins += 1;
      updateMissionProgress("w-5", 1);
    }
    bonusCard = giveBattleReward(opp);
    perfect = b.me.mons.every(m => !m.ko) && b.winnerReason !== "time";
    if (perfect) giveReward({ rewardCoins: PERFECT_BONUS });
  }
  saveState();
  return { bonusCard, perfect };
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
  const sky = getArenaSky();
  const skyColor = (typeof TYPE_COLORS !== "undefined" && TYPE_COLORS[sky.type]) || "#ffd166";
  list.innerHTML = "";

  // Ciel du jour
  const skyBox = document.createElement("div");
  skyBox.className = "arena-sky";
  skyBox.style.setProperty("--tc", skyColor);
  skyBox.innerHTML = `<span class="arena-sky-ic">${typeEmoji(sky.type)}</span><div><small>Ciel du jour</small><strong>${escapeHTML(sky.name)}</strong><span>Les attaques <b>${escapeHTML(sky.type)}</b> font +20 % de dégâts aujourd'hui (pour toi et pour les dresseurs).</span></div>`;
  list.appendChild(skyBox);

  if (ongoing) {
    const o = findOpponent(ongoing.opp);
    const banner = document.createElement("div");
    banner.className = "arena-resume";
    banner.innerHTML = `<span>⚔️ Combat en cours contre <strong>${escapeHTML(o.name)}</strong> (${ongoing.me.eclats} ✦ ${ongoing.foe.eclats})</span><button class="btn-primary" type="button">Reprendre</button>`;
    banner.querySelector("button").addEventListener("click", () => startBattle(o.id));
    list.appendChild(banner);
  }

  // Entraînement libre
  const tr = document.createElement("div");
  tr.className = "arena-card arena-training";
  tr.innerHTML = `
    <div class="arena-head">
      <span class="arena-emoji">${TRAINING_OPPONENT.emoji}</span>
      <div>
        <strong>Entraînement libre</strong>
        <div class="panel-desc">Sans limite et sans récompense, contre une équipe aussi forte que la tienne. Idéal pour tester une équipe ou apprendre les règles.</div>
      </div>
    </div>
    <button class="btn-secondary" type="button">${ongoing && ongoing.opp === "training" ? "Reprendre l'entraînement" : "S'entraîner"}</button>`;
  const trBtn = tr.querySelector("button");
  trBtn.disabled = !teamCards.length || (!!ongoing && ongoing.opp !== "training");
  trBtn.addEventListener("click", () => startBattle("training"));
  list.appendChild(tr);

  ARENA_OPPONENTS.forEach(opp => {
    const oppCards = getOpponentTeam(opp);
    const isOngoing = !!ongoing && ongoing.opp === opp.id;
    const done = state.battlesDone.includes(opp.id);
    const lvl = oppCards.length ? oppCards[0].level : opp.level;
    const name = opp.typed ? `Spécialiste ${sky.type}` : opp.name;
    const extra = opp.typed ? `Son équipe est 100 % ${escapeHTML(sky.type)} et profite du Ciel du jour.`
      : opp.mirror ? "Il copie la force de ton équipe : mêmes raretés, même niveau."
      : "";
    const icon = opp.noImg ? opp.emoji : `<img src="img/arene/${opp.id}.webp" alt="" loading="lazy" onerror="this.replaceWith('${opp.emoji}')" />`;
    const card = document.createElement("div");
    card.className = "arena-card" + (done && !isOngoing ? " is-done" : "");
    if (opp.typed) card.style.setProperty("--tc", skyColor);
    card.innerHTML = `
      <div class="arena-head">
        <span class="arena-emoji">${icon}</span>
        <div>
          <strong>${escapeHTML(name)}</strong>${opp.mirror || opp.typed ? ' <span class="arena-new">Nouveau</span>' : ""}
          <div class="panel-desc">Pokémon niveau ${lvl} • Puissance ${getTeamPower(oppCards, false)} • Récompense : ${escapeHTML(opp.rewardText)}</div>
        </div>
      </div>
      <div class="arena-team">${oppCards.map(c => `<figure><img src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="${escapeHTML(c.dex.name)}" loading="lazy" /><figcaption>${escapeHTML(c.dex.type1)}</figcaption></figure>`).join("")}</div>
      <p class="panel-desc">${extra ? extra + " " : ""}Types de l'équipe : ${[...new Set(oppCards.map(c => c.dex.type1))].map(t => escapeHTML(t)).join(", ")}. Prépare des Pokémon qui ont l'avantage !</p>
      <button class="btn-primary" type="button">${isOngoing ? "Reprendre le combat" : done ? "Déjà affronté aujourd'hui ✓" : "Combattre"}</button>
    `;
    const btn = card.querySelector("button");
    btn.disabled = !isOngoing && (done || !teamCards.length || !!ongoing);
    btn.addEventListener("click", () => startBattle(opp.id));
    list.appendChild(card);
  });
  const bonus = document.createElement("p");
  bonus.className = "hint";
  bonus.textContent = `💎 Victoire parfaite (aucun de tes Pokémon K.O.) : +${PERFECT_BONUS} pièces en plus.`;
  list.appendChild(bonus);
}

// Petit symbole pour chaque type (Ciel du jour)
function typeEmoji(t) {
  return ({ "Normal": "☁️", "Feu": "🔥", "Eau": "💧", "Plante": "🌿", "Électrik": "⚡", "Glace": "❄️", "Combat": "🥊", "Poison": "☠️",
    "Sol": "🏜️", "Vol": "🌪️", "Psy": "🔮", "Insecte": "🐞", "Roche": "☄️", "Spectre": "👻", "Dragon": "🐉", "Ténèbres": "🌑",
    "Acier": "⚙️", "Fée": "✨" })[t] || "🌤️";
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
