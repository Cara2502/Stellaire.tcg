// ============================================================
// Stellaire TCG — Arène « stratège »
// Tu ranges tes 3 Pokémon face à l'équipe adverse, puis le combat se joue
// tout seul (moteur et écran : js/fight.js). 6 dresseurs, 1 essai chacun par jour.
// L'autre moitié de l'Arène, les combats contre les joueurs, est dans js/colisee.js.

// Table des types (attaquant → défenseur) : fort ×1,4 • peu efficace ×0,75 • sans effet ×0,5 (typeMult dans fight.js)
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
    // Niveau 6 : battable après ~2-3 mois de jeu régulier grâce aux essences (simulé le 16/12)
    id: "master", name: "Maître Stellaire", emoji: "👑", level: 6,
    rarities: ["Mythique", "Shiny Stellaire", "Shiny UR", "Légendaire", "Mythique", "Shiny UR"],
    reward: { rewardCoins: 100, rewardShinyCard: 1 }, rewardText: "1 carte Shiny garantie et +100 pièces"
  }
];

const findOpponent = id => ARENA_OPPONENTS.find(o => o.id === id);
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
  const cards = getLineup();
  if (!cards.length) return { level: 1, rarities: ["Commune", "Commune", "Peu commune"] };
  const level = Math.max(1, Math.round(cards.reduce((s, c) => s + getCardLevel(c.key), 0) / cards.length));
  return { level, rarities: cards.map(c => c.rarity) };
}

function getOpponentTeam(opp) {
  // L'Entraînement change à chaque fois, les dresseurs gardent la même équipe toute la journée
  const rand = seededRandom(`${getTodayKey()}:${opp.id}`);
  const spec = opp.mirror ? getMirrorSpec() : { level: opp.level || 1, rarities: opp.rarities };
  const skyType = opp.typed ? getArenaSky().type : null;
  const hasType = d => !skyType || d.type1 === skyType || d.type2 === skyType;
  const used = new Set();
  return spec.rarities.slice(0, LINEUP_SIZE).map(rarity => {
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


// ============================================================
// Ton équipe : les 3 premiers Pokémon de l'équipe active
// ============================================================
const LINEUP_SIZE = 3;

function getLineup() {
  return getTeamCards(state.teams[state.activeTeam]).slice(0, LINEUP_SIZE);
}

// Tes meilleures cartes (par puissance), sans celles déjà choisies
function bestOwnedCards(exclude, n) {
  const ex = new Set(exclude || []);
  return Object.keys(state.collection)
    .filter(k => state.collection[k] > 0 && !ex.has(k))
    .map(cardKeyToCard).filter(Boolean)
    .map(c => Object.assign(c, { power: getCardPower(c) }))
    .sort((a, b) => b.power - a.power)
    .slice(0, n);
}

// Équipe incomplète : on la complète avec tes meilleures cartes
function ensureLineup() {
  const team = state.teams[state.activeTeam];
  const have = getTeamCards(team).map(c => c.key);
  if (have.length >= LINEUP_SIZE) return;
  const add = bestOwnedCards(have, LINEUP_SIZE - have.length).map(c => c.key);
  if (!add.length) return;
  team.members = have.concat(add).concat(team.members.filter(k => !have.includes(k) && !add.includes(k))).slice(0, TEAM_SIZE);
  saveState();
}

function setLineupSlot(i, key) {
  const team = state.teams[state.activeTeam];
  const keys = getLineup().map(c => c.key);
  const j = keys.indexOf(key);
  if (j >= 0) [keys[i], keys[j]] = [keys[j], keys[i]];
  else keys[i] = key;
  team.members = keys.filter(Boolean).concat(team.members.filter(k => !keys.includes(k))).slice(0, TEAM_SIZE);
  saveState();
}

const toFightMons = cards => cards.map(c => makeFightMon(c, c.level || getCardLevel(c.key)));

// ============================================================
// L'écran de l'Arène
// ============================================================
let arSel = null;   // dresseur affiché
let arSlot = -1;    // place de ton équipe sélectionnée (pour échanger)
let arMode = "joueurs"; // « joueurs » (le Colisée, js/colisee.js) ou « dresseurs »
// L'équipe qu'on est en train de ranger (le Colisée la remplace pour l'équipe de défense)
const AR_LINE = { get: getLineup, set: setLineupSlot };
let arLine = AR_LINE;
const PERFECT_BONUS = 20; // victoire sans perdre un seul Pokémon

const arOppName = opp => (opp.typed ? `Spécialiste ${getArenaSky().type}` : opp.name);
const arBg = opp => `img/arene/fond-${opp.bg || opp.id}.webp`; // décor du dresseur
const arDone = id => state.battlesDone.includes(id);

function arOppIcon(opp) {
  return opp.noImg ? `<span class="ar-emo">${opp.emoji}</span>` : `<img src="img/arene/${opp.id}.webp" alt="" />`;
}

function arRewardHTML(opp) {
  const r = opp.reward || {};
  return [
    r.rewardCoins ? `<span class="j-pill is-gold">${FT_ICONS.coin}+${r.rewardCoins}</span>` : "",
    r.rewardBoosters ? `<span class="j-pill">${FT_ICONS.booster}+${r.rewardBoosters}</span>` : "",
    r.rewardShinyCard ? `<span class="j-pill is-shiny">✦ Shiny</span>` : ""
  ].join("");
}

// ---------- Morceaux partagés avec le Colisée ----------
function arModesHTML() {
  return `<div class="ar-modes" role="tablist">${[["joueurs", "Joueurs"], ["dresseurs", "Dresseurs"]].map(([id, name]) =>
    `<button type="button" role="tab" class="ar-mode${arMode === id ? " is-on" : ""}" aria-selected="${arMode === id}" data-ar-mode="${id}">${name}</button>`).join("")}</div>`;
}

function arFoesHTML(foes) {
  return `<div class="ar-foes">${foes.map(c => `<div class="ar-foe"><div class="ar-card">${arCard(c, c.level)}</div><div class="ar-dots">${[c.dex.type1, c.dex.type2].filter(Boolean).map(t => `<i style="background:${TYPE_COLORS[t]}" title="${t}"></i>`).join("")}</div></div>`).join("")}</div>`;
}

// Tes 3 places ; foeDex : les Pokémon d'en face (pour « Fort » / « Faible »)
function arMineHTML(mine, foeDex) {
  let html = "";
  for (let i = 0; i < LINEUP_SIZE; i++) {
    const c = mine[i];
    const tag = c ? matchupTag(c.dex, foeDex) : 0;
    html += `<button type="button" class="ar-slot${arSlot === i ? " is-sel" : ""}" data-slot="${i}" aria-label="Place ${i + 1}${c ? " : " + escapeHTML(c.dex.name) : " : vide"}">
      <b class="ar-num">${i + 1}</b>
      ${c ? `<div class="ar-card">${arCard(c, getCardLevel(c.key))}${tag ? `<em class="ar-tag ${tag > 0 ? "is-up" : "is-down"}">${tag > 0 ? "▲ Fort" : "▼ Faible"}</em>` : ""}</div>` : `<div class="ar-card ar-empty">${FT_ICONS.plus}</div>`}
    </button>`;
  }
  return `<div class="ar-mine">${html}</div>`;
}

function arBenchHTML(mine) {
  const bench = bestOwnedCards(mine.map(c => c.key), 5);
  return `<div class="ar-bench"><span class="ar-swap" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 7h11l-3-3M17 17H6l3 3"/></svg></span>${bench.map(c => `<button type="button" class="ar-bn" data-key="${c.key}" aria-label="Mettre ${escapeHTML(c.dex.name)}">${ftThumb({ card: c })}</button>`).join("")
    }<button type="button" class="ar-bn ar-bn-more" data-more="1" aria-label="Choisir dans toute ma collection">${FT_ICONS.plus}</button></div>`;
}

function arChanceHTML(mine, foes) {
  const chance = mine.length ? fightChance(toFightMons(mine), toFightMons(foes)) : 0;
  const tone = chance >= 60 ? "good" : chance >= 35 ? "mid" : "bad";
  return `<div class="ar-chance is-${tone}" aria-label="Chances de gagner : ${chance} %"><b>${chance} %</b><i><s style="width:${chance}%"></s></i></div>`;
}

function renderBattles() {
  ensureDailyBattleReset(state);
  localStorage.removeItem("stellaire_tcg_combat_v1"); // ancien combat au tour par tour
  ensureLineup();
  const root = document.getElementById("arRoot");
  if (!root) return;
  if (arMode === "joueurs") { renderColisee(root); return; }
  arLine = AR_LINE;
  root.className = "ar";
  document.getElementById("clBg").dataset.page = "";
  if (!arSel || !findOpponent(arSel)) arSel = (ARENA_OPPONENTS.find(o => !arDone(o.id)) || ARENA_OPPONENTS[ARENA_OPPONENTS.length - 1]).id;
  const opp = findOpponent(arSel);
  const foes = getOpponentTeam(opp);
  const mine = getLineup();
  const done = arDone(opp.id);
  const left = ARENA_OPPONENTS.length - state.battlesDone.length;

  const opps = ARENA_OPPONENTS.map(o => `<button type="button" class="ar-opp${o.id === opp.id ? " is-on" : ""}${arDone(o.id) ? " is-done" : ""}" data-opp="${o.id}" aria-label="${escapeHTML(arOppName(o))}${arDone(o.id) ? " (déjà affronté)" : ""}">${arOppIcon(o)}${arDone(o.id) ? `<i>${FT_ICONS.check}</i>` : ""}</button>`).join("");

  let go;
  if (!mine.length) go = `<button type="button" class="j-btn" disabled>Ouvre des boosters d'abord</button>`;
  else if (done) go = `<button type="button" class="j-btn is-off" disabled>${left > 0 ? "Déjà affronté aujourd'hui" : "De retour demain"}</button>`;
  else go = `<button type="button" class="j-btn" id="arGo">Combattre</button><button type="button" class="j-sq" id="arDirect" aria-label="Résultat direct">${FT_ICONS.skip}</button>`;

  root.innerHTML = `
    ${arModesHTML()}
    <div class="ar-opps" role="tablist" aria-label="Dresseurs">${opps}</div>
    <div class="ar-head"><h1 class="ar-name">${escapeHTML(arOppName(opp))}</h1><div class="ar-rew">${arRewardHTML(opp)}</div></div>
    ${arFoesHTML(foes)}
    <div class="ar-vs"><i></i><b>VS</b><i></i></div>
    ${arMineHTML(mine, foes.map(c => c.dex))}
    ${arBenchHTML(mine)}
    ${arChanceHTML(mine, foes)}
    <div class="ar-acts">${go}</div>`;
  jFit(root);
}

function arCard(c, lvl) {
  const wrap = document.createElement("div");
  wrap.appendChild(buildCardElement(c, { noClick: true, level: lvl }));
  return wrap.innerHTML;
}

function arPickFor(i) {
  const keys = arLine.get().map(c => c.key);
  openCardPicker({
    title: `Place ${i + 1}`,
    exclude: keys.filter((k, j) => j !== i),
    sortByPower: true,
    onPick: key => { arLine.set(i, key); arSlot = -1; renderBattles(); }
  });
}

document.getElementById("arRoot").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.dataset.arMode) { arMode = b.dataset.arMode; arSlot = -1; renderBattles(); return; }
  if (b.dataset.opp) { arSel = b.dataset.opp; arSlot = -1; renderBattles(); return; }
  if (b.dataset.slot != null) {
    const i = Number(b.dataset.slot);
    const keys = arLine.get().map(c => c.key);
    if (!keys[i]) { arPickFor(i); return; }
    if (arSlot === i) { arPickFor(i); return; }              // 2e appui : toute la collection
    if (arSlot >= 0 && keys[arSlot]) { arLine.set(i, keys[arSlot]); arSlot = -1; renderBattles(); return; } // échange
    arSlot = i; renderBattles(); return;
  }
  if (b.dataset.key) {
    const keys = arLine.get().map(c => c.key);
    const i = arSlot >= 0 ? arSlot : keys.length < LINEUP_SIZE ? keys.length : LINEUP_SIZE - 1;
    arLine.set(i, b.dataset.key); arSlot = -1; renderBattles(); return;
  }
  if (b.dataset.more) { arPickFor(arSlot >= 0 ? arSlot : Math.min(arLine.get().length, LINEUP_SIZE - 1)); return; }
  if (b.id === "arGo") arFight(false);
  if (b.id === "arDirect") arFight(true);
});

// ---- Le combat ----
function arFight(direct) {
  ensureDailyBattleReset(state);
  const opp = findOpponent(arSel);
  const mine = getLineup();
  if (!opp || !mine.length || arDone(opp.id)) return;
  // L'essai du jour est compté tout de suite (et les récompenses données) : recharger ne change rien
  state.battlesDone.push(opp.id);
  state.battlesUsed = state.battlesDone.length;
  updateMissionProgress("m-9", 1);
  const me = toFightMons(mine);
  const foe = toFightMons(getOpponentTeam(opp));
  const result = simulateFight(me, foe);
  const gain = finishBattle(opp, result);
  saveState();
  renderStats();
  playFight({ title: arOppName(opp), me, foe, result, direct, bg: arBg(opp), onDone: () => arShowEnd(opp, result, gain) });
}

function finishBattle(opp, result) {
  const gain = { win: result.winner === "me", perfect: false, coins: 0, boosters: 0, card: null };
  if (!gain.win) return gain;
  state.stats.battlesWon += 1;
  updateMissionProgress("w-1", 1);
  if (opp.id === "master") {
    state.stats.masterWins += 1;
    updateMissionProgress("w-5", 1);
  }
  gain.card = giveBattleReward(opp);
  gain.coins = opp.reward.rewardCoins || 0;
  gain.boosters = opp.reward.rewardBoosters || 0;
  gain.perfect = result.me.every(m => m.hp > 0);
  if (gain.perfect) { giveReward({ rewardCoins: PERFECT_BONUS }); gain.coins += PERFECT_BONUS; }
  return gain;
}

function arShowEnd(opp, result, gain) {
  const koFoe = result.foe.filter(m => m.hp <= 0).length;
  const koMe = result.me.filter(m => m.hp <= 0).length;
  const mvp = result.me.slice().sort((a, b) => b.ko - a.ko || b.hp - a.hp)[0];
  const left = ARENA_OPPONENTS.length - state.battlesDone.length;
  const rewards = [];
  if (gain.coins) rewards.push({ icon: FT_ICONS.coin, value: `+${gain.coins}`, label: "pièces" });
  if (gain.boosters) rewards.push({ icon: FT_ICONS.booster, value: `+${gain.boosters}`, label: "booster" });
  if (gain.card) rewards.push({ icon: `<img src="${getSmallSprite(gain.card.dex.id, true)}" alt="" />`, value: escapeHTML(gain.card.dex.name), label: "Shiny" });
  rewards.push({ icon: FT_ICONS.sword, value: `${left} / ${ARENA_OPPONENTS.length}`, label: "combats" });
  ftShowResult({
    big: gain.win ? "Victoire" : "Défaite",
    tone: gain.win ? "win" : "lose",
    bg: arBg(opp),
    pills: `${gain.perfect ? `<span class="j-pill is-gold">★ Parfait</span>` : ""}<span class="j-pill">${koFoe} – ${koMe}</span>`,
    hero: mvp ? `<div class="ft-mvp"><div class="ft-card">${ftCardHTML(mvp)}</div>${mvp.ko ? `<span class="ft-mvp-tag">MVP · ${mvp.ko} K.O.</span>` : ""}</div>` : "",
    rewards,
    button: { label: "Continuer", fn: () => { arSel = null; if (isTabActive("battles")) renderBattles(); } }
  });
}
