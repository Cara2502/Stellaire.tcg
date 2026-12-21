// ============================================================
// Stellaire TCG — La Tour
// 10 étages de combats automatiques avec tes 3 Pokémon (leur vie ne
// remonte qu'un peu d'un étage à l'autre). Après chaque victoire : 1 bonus
// parmi 3. Tu peux encaisser quand tu veux ; si toute l'équipe tombe,
// tu gardes la moitié des pièces. 1 montée par jour.
// ============================================================

const TOWER_FLOORS = 10;
const TOWER_TRIES_PER_DAY = 1;

// Raretés de l'équipe adverse à chaque étage
const TOWER_RARITIES = [
  ["Commune", "Commune", "Peu commune"], ["Commune", "Peu commune", "Peu commune"],
  ["Peu commune", "Peu commune", "Rare"], ["Peu commune", "Rare", "Rare"],
  ["Rare", "Rare", "Ultra Rare"], ["Rare", "Ultra Rare", "Ultra Rare"],
  ["Ultra Rare", "Ultra Rare", "Légendaire"], ["Ultra Rare", "Légendaire", "Légendaire"],
  ["Légendaire", "Mythique", "Légendaire"], ["Mythique", "Shiny UR", "Mythique"]
];
// Paliers : 3 → +100 pièces dans la cagnotte, 6 → 1 booster, 10 → 1 booster Légendaire
const TOWER_MILESTONES = { 3: { coins: 100 }, 6: { boosters: 1 }, 10: { legend: 1 } };
// Un monde par étage : de la prairie jusqu'à l'espace (bannières du site)
const TOWER_WORLDS = ["prairie", "foret", "cerisiers", "lagon", "desert", "neige", "aurore", "cristaux", "galaxie", "cosmos"];
const towerWorld = f => decorImg(TOWER_WORLDS[Math.max(1, Math.min(TOWER_FLOORS, f)) - 1]);
let towerJustUp = false; // on vient de choisir un bonus : l'étage gagné s'allume
const towerFloorCoins = f => 15 + f * 10;

const TOWER_BONUSES = {
  heal:   { name: "Soin", value: "100 %", icon: "heart", col: "#36e0a0" },
  shield: { name: "Bouclier", value: "−20 %", icon: "shield", col: "#4ea8ff" },
  speed:  { name: "Vitesse", value: "+20 %", icon: "wind", col: "#9db4ff" },
  coins:  { name: "Pièces ×2", value: "3 étages", icon: "coins", col: "#ffd36b" },
  power:  { name: "Attaque", value: "+15 %", icon: "bolt", col: "#ff6fb0" }
};
function towerBonusInfo(id) {
  if (id.indexOf("type:") === 0) {
    const t = id.slice(5);
    return { name: `Attaque ${t}`, value: "+30 %", icon: "flame", col: TYPE_COLORS[t] || "#ff7a3d" };
  }
  return TOWER_BONUSES[id] || TOWER_BONUSES.power;
}

function ensureTowerReset(s = state) {
  if (!s.tower) s.tower = { day: getTodayKey(), tries: 0, best: 0, run: null };
  if (s.tower.day !== getTodayKey()) { s.tower.day = getTodayKey(); s.tower.tries = 0; }
}

function towerTriesLeft() {
  ensureTowerReset();
  return Math.max(0, TOWER_TRIES_PER_DAY - state.tower.tries);
}

// L'équipe d'un étage (la même pour tout le monde, toute la journée)
function towerFoes(floor) {
  const rand = seededRandom(`${getTodayKey()}:tour:${floor}`);
  const level = 1 + Math.floor((floor - 1) / 2); // niveaux 1,1,2,2,3,3,4,4,5,5
  const used = new Set();
  return TOWER_RARITIES[floor - 1].map(rarity => {
    const shiny = rarity.indexOf("Shiny") === 0;
    const all = shiny ? DEX.filter(d => getShinyRarity(d) === rarity) : DEX.filter(d => d.normalRarity === rarity);
    const pool = all.filter(d => !used.has(d.id));
    const list = pool.length ? pool : all;
    const dex = list[Math.floor(rand() * list.length)] || DEX[0];
    used.add(dex.id);
    return { dex, shiny, rarity, key: `${dex.id}_${shiny ? "S" : "N"}`, level };
  });
}

function towerMyMons(run) {
  return run.keys.map(cardKeyToCard).filter(Boolean)
    .map((c, i) => makeFightMon(c, getCardLevel(c.key), run.hp ? run.hp[i] : null));
}

function towerMods(run) {
  const b = run.bonuses;
  const types = b.filter(x => x.indexOf("type:") === 0).map(x => x.slice(5));
  return {
    me: {
      atk: m => (b.includes("power") ? 1.15 : 1) * (types.some(t => t === m.card.dex.type1 || t === m.card.dex.type2) ? 1.3 : 1),
      vit: b.includes("speed") ? 1.2 : 1
    },
    foe: { atk: () => (b.includes("shield") ? 0.8 : 1) }
  };
}

function towerChoices(run) {
  const mons = towerMyMons(run);
  const hurt = mons.some(m => m.hp < m.maxHp);
  const types = [...new Set(mons.flatMap(m => [m.card.dex.type1, m.card.dex.type2].filter(Boolean)))]
    .filter(t => !run.bonuses.includes(`type:${t}`));
  const pool = ["coins"];
  if (hurt) pool.push("heal", "heal"); // plus souvent proposé quand l'équipe est blessée
  ["shield", "speed", "power"].forEach(id => { if (!run.bonuses.includes(id)) pool.push(id); });
  if (types.length) pool.push(`type:${types[Math.floor(Math.random() * types.length)]}`);
  const out = [];
  while (out.length < 3 && pool.length) {
    const id = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

// ---- Actions ----
function towerStart() {
  ensureTowerReset();
  const keys = getLineup().map(c => c.key);
  if (!keys.length || towerTriesLeft() <= 0 || state.tower.run) return;
  state.tower.tries += 1;
  state.tower.run = { floor: 1, keys, hp: null, bonuses: [], pot: 0, double: 0, choices: null, boosters: 0, legend: 0 };
  saveState();
  renderTower();
}

function towerFight(direct) {
  const run = state.tower.run;
  if (!run || run.choices) return;
  const floor = run.floor;
  const me = towerMyMons(run);
  const foe = toFightMons(towerFoes(floor));
  const result = simulateFight(me, foe, { mods: towerMods(run) });
  const win = result.winner === "me";
  let end = null;
  if (win) {
    run.pot += towerFloorCoins(floor) * (run.double > 0 ? 2 : 1);
    if (run.double > 0) run.double -= 1;
    const ms = TOWER_MILESTONES[floor];
    if (ms && ms.coins) run.pot += ms.coins;
    if (ms && ms.boosters) { state.boosters += ms.boosters; run.boosters += ms.boosters; }
    if (ms && ms.legend) { addPacks("legend", ms.legend); run.legend += ms.legend; }
    // Entre deux étages, ceux qui sont debout récupèrent un quart de leur vie
    run.hp = result.me.map(m => (m.hp > 0 ? Math.min(m.maxHp, m.hp + Math.round(m.maxHp * 0.25)) : 0));
    if (floor >= TOWER_FLOORS) end = towerEnd(floor, run.pot, false);
    else { run.floor = floor + 1; run.choices = towerChoices(run); }
  } else {
    run.hp = result.me.map(m => m.hp);
    end = towerEnd(floor - 1, Math.floor(run.pot / 2), true);
  }
  saveState();
  renderStats();
  playFight({
    title: `Étage ${floor}`, me, foe, result, direct, bg: towerWorld(floor),
    onDone: () => { if (end) towerShowEnd(end); else { ftClose(); renderTower(); } }
  });
}

function towerChoose(id) {
  const run = state.tower.run;
  if (!run || !run.choices || !run.choices.includes(id)) return;
  if (id === "heal") run.hp = null;
  else if (id === "coins") run.double += 3;
  else run.bonuses.push(id);
  run.choices = null;
  towerJustUp = true;
  saveState();
  renderTower();
}

function towerCash() {
  const run = state.tower.run;
  if (!run || run.floor <= 1) return; // rien encore gagné
  towerShowEnd(towerEnd(run.floor - 1, run.pot, false));
  saveState();
  renderStats();
}

// Fin de la montée : on paie et on retient le record
function towerEnd(reached, coins, fell) {
  const run = state.tower.run;
  const record = reached > (state.tower.best || 0);
  state.tower.best = Math.max(state.tower.best || 0, reached);
  state.coins += coins;
  state.tower.run = null;
  return { reached, coins, fell, record, boosters: run.boosters, legend: run.legend, run };
}

function towerShowEnd(end) {
  const rewards = [];
  if (end.coins) rewards.push({ icon: FT_ICONS.coin, value: `+${end.coins}`, label: end.fell ? "la moitié" : "pièces" });
  if (end.boosters) rewards.push({ icon: FT_ICONS.booster, value: `+${end.boosters}`, label: "booster" });
  if (end.legend) rewards.push({ icon: FT_ICONS.legend, value: `+${end.legend}`, label: "Légendaire" });
  ftShowResult({
    big: `<small>Étage</small>${end.reached}`,
    hero: `<div class="tw-team tw-team-end">${towerMyMons(end.run).map(m => `<div class="tw-mon${m.hp <= 0 ? " is-ko" : ""}">${ftThumb(m)}<i><s style="width:${Math.round(m.hp / m.maxHp * 100)}%"></s></i></div>`).join("")}</div>`,
    tone: end.fell ? "lose" : "win",
    bg: towerWorld(end.reached),
    pills: end.record ? `<span class="j-pill is-gold">★ Nouveau record</span>` : `<span class="j-pill">${FT_ICONS.trophy} ${state.tower.best}</span>`,
    rewards,
    button: { label: "Récupérer", fn: () => { if (isTabActive("tower")) renderTower(); } }
  });
}

// ---- Écran ----
function towerArt(cards, ko = []) {
  return `<div class="tw-foes">${cards.map((c, i) => `<img src="${getSpriteThumbUrl(c.dex.id, c.shiny)}" alt="${escapeHTML(c.dex.name)}" class="${ko[i] ? "is-ko" : ""}" decoding="async" onerror="spriteFallbackStep(this, ${c.dex.id}, ${!!c.shiny})" />`).join("")}</div>`;
}

function renderTower() {
  ensureTowerReset();
  ensureLineup();
  const root = document.getElementById("twRoot");
  if (!root) return;
  const t = state.tower, run = t.run;
  root.classList.remove("is-up");

  if (run && run.choices) {
    const mons = towerMyMons(run), won = run.floor - 1;
    root.innerHTML = `
      <div class="tw-won" style="background-image:url('${towerWorld(won)}')">
        <h1>Étage ${won} gagné</h1><span class="j-pill is-gold">${FT_ICONS.coin}${run.pot}</span>
        ${towerArt(mons.map(m => m.card), mons.map(m => m.hp <= 0))}
      </div>
      ${towerSquadHTML(mons)}
      <h2 class="tw-sub">Choisis un bonus</h2>
      <div class="tw-bonus">${run.choices.map(id => { const b = towerBonusInfo(id); return `<button type="button" class="tw-b" data-bonus="${id}" style="--bc:${b.col}"><span class="tw-b-ic">${FT_ICONS[b.icon]}</span><b>${escapeHTML(b.name)}</b><strong>${b.value}</strong></button>`; }).join("")}</div>`;
    jFit(root);
    return;
  }

  const canStart = !run && towerTriesLeft() > 0 && getLineup().length > 0;
  const cur = run ? run.floor : canStart ? 1 : 0;      // l'étage en grand, avec l'équipe à battre
  const lit = run ? run.floor - 1 : canStart ? 0 : t.best; // étages allumés
  let floors = "";
  for (let f = TOWER_FLOORS; f >= 1; f--) {
    const done = f <= lit, now = f === cur, ms = TOWER_MILESTONES[f];
    const gain = !ms ? "" : done && run ? FT_ICONS.check : ms.coins ? `${FT_ICONS.coin}${ms.coins}` : ms.boosters ? FT_ICONS.booster : FT_ICONS.legend;
    floors += `<div class="tw-f${done ? " is-done" : ""}${now ? " is-now" : ""}${f === lit ? " is-last" : ""}" style="background-image:url('${towerWorld(f)}')">
      <b class="tw-n">${f}</b>
      ${now ? towerArt(towerFoes(f)) : ""}
      ${!run && f === t.best && !now ? `<span class="tw-best" aria-label="Ton record">${FT_ICONS.trophy}</span>` : ""}
      ${gain ? `<span class="tw-ms">${gain}</span>` : ""}</div>`;
  }
  const buffs = run ? run.bonuses.map(id => { const b = towerBonusInfo(id); return `<span class="tw-bi" role="img" style="--bc:${b.col}" aria-label="${escapeHTML(b.name)} ${b.value}" title="${escapeHTML(b.name)} ${b.value}">${FT_ICONS[b.icon]}</span>`; }).join("")
    + (run.double > 0 ? `<span class="tw-bi" role="img" style="--bc:#ffd36b" aria-label="Pièces ×2, encore ${run.double} étages" title="Pièces ×2">${FT_ICONS.coins}<b>${run.double}</b></span>` : "") : "";

  let acts;
  if (run) acts = `<button type="button" class="j-btn" id="twGo">Étage ${cur}</button><button type="button" class="j-sq" id="twDirect" aria-label="Résultat direct">${FT_ICONS.skip}</button><button type="button" class="j-btn2" id="twCash"${run.pot ? "" : " disabled"}>Encaisser<span>${FT_ICONS.coin}${run.pot}</span></button>`;
  else if (!getLineup().length) acts = `<button type="button" class="j-btn" disabled>Ouvre des boosters d'abord</button>`;
  else if (canStart) acts = `<button type="button" class="j-btn" id="twStart">Monter</button>`;
  else acts = `<button type="button" class="j-btn is-off" disabled>De retour demain</button>`;

  root.innerHTML = `
    <div class="tw-head"><h1 class="j-title">La Tour</h1><svg class="tw-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/></svg><div class="tw-buffs">${buffs}</div></div>
    <svg class="tw-roof" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0L54 34 100 100H0L46 34Z"/></svg>
    <div class="tw-floors">${floors}</div>
    ${run ? towerSquadHTML(towerMyMons(run)) : ""}
    <div class="j-acts">${acts}</div>`;
  jFit(root);
  if (towerJustUp) { towerJustUp = false; root.classList.add("is-up"); }
}

// Tes 3 Pokémon et leur vie
function towerSquadHTML(mons) {
  return `<div class="tw-squad">${mons.map(m => {
    const pct = Math.round(m.hp / m.maxHp * 100);
    return `<div class="tw-sq${pct <= 35 ? " is-low" : ""}">${ftThumb(m, m.hp <= 0 ? "is-ko" : "")}<i role="img" aria-label="Vie : ${pct} %"><s style="width:${pct}%"></s></i></div>`;
  }).join("")}</div>`;
}

document.getElementById("twRoot").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.dataset.bonus) return towerChoose(b.dataset.bonus);
  if (b.id === "twStart") towerStart();
  else if (b.id === "twGo") towerFight(false);
  else if (b.id === "twDirect") towerFight(true);
  else if (b.id === "twCash") towerCash();
});
