// ============================================================
// Stellaire TCG — Combats de l'Arène (moteur + écran de combat)
//
// Inspiré des jeux de cartes à collectionner, avec nos propres règles :
//  - ton équipe de 6 : 1 Pokémon ACTIF devant, les autres sur le BANC ;
//  - à chaque tour tu poses 1 ASTRE (l'énergie) sur le Pokémon de ton choix ;
//  - chaque Pokémon a 2 attaques : une petite (1 Astre) et une grosse
//    (2 ou 3 Astres) avec un effet qui dépend de son type ;
//  - tu pioches des OBJETS (Potion, Repli…) ;
//  - le premier qui met 3 Pokémon K.O. gagne 3 ÉCLATS et remporte le combat.
//
// Le moteur (en haut) ne touche jamais à la page : il modifie l'objet
// « combat » et note chaque événement. L'écran (en bas) rejoue ces
// événements avec les animations.
// ============================================================

const BATTLE_SAVE_KEY = "stellaire_tcg_combat_v1";
const ECLATS_TO_WIN = 3;
const HAND_MAX = 5;
const START_HAND = 2;
const MAX_ASTRES = 6;
const MAX_HALF_TURNS = 90; // sécurité : au-delà, on compte les Éclats

// Couleur de chaque type (effets, attaques, socles)
const TYPE_COLORS = {
  "Normal": "#c9c2a6", "Feu": "#ff7a3d", "Eau": "#4ea8ff", "Plante": "#52d67a",
  "Électrik": "#ffd93d", "Glace": "#8ce8ff", "Combat": "#e0573b", "Poison": "#b866e8",
  "Sol": "#e0b25c", "Vol": "#9db4ff", "Psy": "#ff6fb0", "Insecte": "#a8d13c",
  "Roche": "#c4a76a", "Spectre": "#8a72d8", "Dragon": "#7a6bff", "Ténèbres": "#8a7363",
  "Acier": "#a9c0d6", "Fée": "#ff9ee0"
};

// Noms d'attaques (inventés) et effet de la grosse attaque, par type
const MOVE_BOOK = {
  "Feu":      { light: ["Braise vive", "Étincelle ardente"], heavy: ["Brasier stellaire", "Fournaise"], fx: "burn" },
  "Eau":      { light: ["Jet d'écume", "Bulles d'écume"], heavy: ["Raz-de-marée", "Torrent céleste"], fx: "surge" },
  "Plante":   { light: ["Fouet de lierre", "Graine piquante"], heavy: ["Sève vitale", "Floraison"], fx: "drain" },
  "Électrik": { light: ["Décharge", "Étincelle bleue"], heavy: ["Foudre stellaire", "Orage magnétique"], fx: "par" },
  "Glace":    { light: ["Grêlon", "Souffle froid"], heavy: ["Bise polaire", "Prison de givre"], fx: "chill" },
  "Combat":   { light: ["Coup de paume", "Balayette"], heavy: ["Poing météore", "Uppercut tonnerre"], fx: "fist" },
  "Poison":   { light: ["Aiguillon", "Crachat acide"], heavy: ["Nuage toxique", "Venin noir"], fx: "psn" },
  "Sol":      { light: ["Jet de sable", "Coup de talon"], heavy: ["Grande faille", "Secousse"], fx: "quake" },
  "Vol":      { light: ["Bourrasque", "Coup d'aile"], heavy: ["Piqué céleste", "Tornade"], fx: "dodge" },
  "Psy":      { light: ["Onde mentale", "Choc psychique"], heavy: ["Mirage", "Distorsion"], fx: "conf" },
  "Insecte":  { light: ["Mandibules", "Piqûre"], heavy: ["Essaim", "Nuée vrombissante"], fx: "swarm" },
  "Roche":    { light: ["Jet de pierres", "Caillasse"], heavy: ["Rempart", "Éboulis"], fx: "shield" },
  "Spectre":  { light: ["Ombre furtive", "Frisson"], heavy: ["Hantise", "Voile spectral"], fx: "hex" },
  "Dragon":   { light: ["Écaille tranchante", "Souffle draconique"], heavy: ["Colère du dragon", "Comète draconique"], fx: "dragon" },
  "Ténèbres": { light: ["Morsure sombre", "Coup en traître"], heavy: ["Nuit noire", "Embuscade"], fx: "dark" },
  "Acier":    { light: ["Griffe d'acier", "Tête de fer"], heavy: ["Lame perçante", "Canon d'acier"], fx: "pierce" },
  "Fée":      { light: ["Câlin", "Poudre féerique"], heavy: ["Aurore", "Bénédiction"], fx: "fairy" },
  "Normal":   { light: ["Élan", "Coup de tête"], heavy: ["Assaut total", "Cri du cœur"], fx: "draw" }
};

// Effet de la grosse attaque : texte + puissance (les effets forts tapent un peu moins)
const MOVE_FX = {
  burn:   { power: 0.85, text: "Brûle la cible : elle perd des PV pendant 3 tours." },
  psn:    { power: 0.85, text: "Empoisonne la cible : elle perd 10 % de ses PV à chaque tour." },
  par:    { power: 0.85, text: "Pile : la cible est paralysée (ni attaque ni retraite à son prochain tour)." },
  conf:   { power: 0.85, text: "La cible devient confuse : pile ou face à chaque attaque." },
  drain:  { power: 0.9,  text: "Soigne ton Pokémon de la moitié des dégâts infligés." },
  surge:  { power: 0.9,  text: "+15 % de dégâts par Astre en plus du coût (jusqu'à +30 %)." },
  chill:  { power: 0.85, text: "Givre : la prochaine attaque de la cible fait 40 % de dégâts en moins." },
  fist:   { power: 0.85, text: "Pile : +50 % de dégâts." },
  quake:  { power: 0.9,  text: "Touche aussi chaque Pokémon du banc adverse (20 % des dégâts)." },
  dodge:  { power: 0.9,  text: "Pile : ton Pokémon esquive la prochaine attaque." },
  swarm:  { power: 0.8,  text: "Lance 2 pièces : +35 % de dégâts par pile." },
  shield: { power: 0.9,  text: "Ton Pokémon subit 40 % de dégâts en moins au prochain tour." },
  pierce: { power: 1,    text: "Ignore la moitié de la Défense de la cible." },
  hex:    { power: 0.9,  text: "Retire 1 Astre au Pokémon adverse." },
  dragon: { power: 1.25, text: "Surpuissant, mais ton Pokémon défausse 1 Astre." },
  dark:   { power: 0.85, text: "+40 % de dégâts si la cible est déjà blessée." },
  fairy:  { power: 0.85, text: "Soigne 15 % des PV de toute ton équipe." },
  draw:   { power: 0.9,  text: "Pioche 2 Objets." }
};

// Objets qu'on pioche (1 par tour)
const ITEM_DEFS = {
  potion: { name: "Potion", icon: "🧪", target: "own", weight: 30, text: "Soigne 30 % des PV d'un de tes Pokémon." },
  astre:  { name: "Astre filant", icon: "🌠", target: "own", weight: 22, text: "Pose un Astre en plus sur un de tes Pokémon." },
  switch: { name: "Repli", icon: "🔄", target: "bench", weight: 16, text: "Échange ton Pokémon actif avec un Pokémon du banc, sans payer." },
  boost:  { name: "Poudre d'étoile", icon: "✨", target: "none", weight: 18, text: "+30 % de dégâts pour ton attaque de ce tour." },
  cure:   { name: "Antidote stellaire", icon: "💠", target: "own", weight: 14, text: "Guérit les statuts (poison, brûlure…) et soigne 10 % des PV." }
};

const STATUS_LABELS = {
  psn: { label: "Poison", icon: "☠" }, brn: { label: "Brûlure", icon: "🔥" }, par: { label: "Paralysie", icon: "⚡" },
  conf: { label: "Confusion", icon: "💫" }, chill: { label: "Givre", icon: "❄" }, shield: { label: "Protégé", icon: "🛡" },
  dodge: { label: "Esquive", icon: "💨" }
};

// Plus le dresseur est fort, plus il joue bien
const AI_SMART = { novice: 0.35, ranger: 0.6, specialist: 0.75, champion: 0.85, rival: 0.9, master: 1, training: 0.6 };

// Jauge Stellaire : elle se remplit quand ton Pokémon frappe ou encaisse.
// Pleine (100), elle débloque la FRAPPE STELLAIRE : gratuite (0 Astre), très puissante, jamais « peu efficace ».
const ULT_MAX = 100;
const ULT_MOVE_INDEX = 2;
function ultMove(info) {
  return { name: "Frappe Stellaire", type: info.card.dex.type1, cost: 0, power: 1.45, fx: "ult", text: "Gratuite et jamais « peu efficace ». Vide la Jauge Stellaire.", ult: true };
}
// Attaque n° mi d'un Pokémon (0 = petite, 1 = grosse, 2 = Frappe Stellaire)
function cbMove(info, mi) {
  return mi === ULT_MOVE_INDEX ? ultMove(info) : info.moves[mi];
}
function addCharge(b, side, n, ev) {
  const s = b[side];
  if (!Number.isFinite(s.charge)) s.charge = 0;
  const before = s.charge;
  s.charge = Math.min(ULT_MAX, s.charge + Math.max(0, Math.round(n)));
  if (before < ULT_MAX && s.charge >= ULT_MAX && ev) emit(b, ev, { t: "ultready", side });
}

const BIG_RARITIES = new Set(["Ultra Rare", "Légendaire", "Mythique", "Shiny SR", "Shiny UR", "Shiny Stellaire"]);

const cbRound10 = n => Math.round(n / 10) * 10;
const cbOther = side => (side === "me" ? "foe" : "me");
const cbCoin = () => Math.random() < 0.5;

// ---------- Fiche de combat d'une carte ----------
const fighterInfoCache = new Map();

function moveTypeMult(type, defDex) {
  const chart = TYPE_CHART[type];
  if (!chart) return 1;
  let m = 1;
  for (const d of [defDex.type1, defDex.type2].filter(Boolean)) {
    if (chart.strong.indexOf(d) !== -1) m *= 1.4;
    else if (chart.weak.indexOf(d) !== -1) m *= 0.75;
    else if (chart.immune.indexOf(d) !== -1) m *= 0.5;
  }
  return Math.max(0.4, Math.min(2, m));
}

function buildMoves(card) {
  const t1 = card.dex.type1;
  const t2 = card.dex.type2 || t1;
  const bookH = MOVE_BOOK[t1] || MOVE_BOOK.Normal;
  const bookL = MOVE_BOOK[t2] || MOVE_BOOK.Normal;
  const id = card.dex.id;
  const stage = EVO_STAGES.charAt(id - 1);
  const heavyCost = BIG_RARITIES.has(card.rarity) || stage === "F" ? 3 : 2;
  const fx = bookH.fx;
  return [
    { name: bookL.light[id % 2], type: t2, cost: 1, power: 0.5, fx: null, text: "" },
    { name: bookH.heavy[(id >> 1) % 2], type: t1, cost: heavyCost, power: (heavyCost === 3 ? 1.25 : 1.1) * MOVE_FX[fx].power, fx, text: MOVE_FX[fx].text }
  ];
}

function getFighterInfo(key, lvl) {
  const ck = `${key}@${lvl}`;
  if (fighterInfoCache.has(ck)) return fighterInfoCache.get(ck);
  const card = cardKeyToCard(key);
  const stats = getCardStats(card, lvl);
  const avg = (stats.pv + stats.atq + stats.def + stats.vit) / 4;
  const info = {
    card,
    stats,
    moves: buildMoves(card),
    retreat: stats.vit >= avg * 1.12 ? 0 : stats.vit >= avg * 0.9 ? 1 : 2,
    maxHp: Math.max(80, cbRound10(stats.pv * 3.2)),
    color: TYPE_COLORS[card.dex.type1] || "#c9c2a6"
  };
  fighterInfoCache.set(ck, info);
  return info;
}

const cbInfo = m => getFighterInfo(m.key, m.lvl);
const cbActive = (b, side) => b[side].mons[b[side].active];
const cbAlive = (b, side) => b[side].mons.filter(m => !m.ko).length;
const cbBenchIdx = (b, side) => b[side].mons.map((m, i) => i).filter(i => i !== b[side].active && !b[side].mons[i].ko);

function makeFighter(key, lvl) {
  return { key, lvl, hp: getFighterInfo(key, lvl).maxHp, astres: 0, st: {}, ko: false };
}

function battleOwnerTag() {
  return `${state.activeAccount || "invite"}|${state.testProfile ? "test" : "vrai"}`;
}

function createBattle(opp, myCards, oppCards) {
  return {
    v: 1,
    sky: typeof getArenaSky === "function" ? getArenaSky().type : null,
    stat: { me: { dmg: 0, ko: 0, best: {} }, foe: { dmg: 0, ko: 0, best: {} } },
    owner: battleOwnerTag(),
    day: getTodayKey(),
    opp: opp.id,
    phase: "setup",           // setup → coin → play (↔ choose) → over
    current: "me",
    first: "me",
    half: 0,                  // nombre de demi-tours joués
    flags: { astre: false, retreat: false, boost: false },
    me: { mons: myCards.map(c => makeFighter(c.key, getCardLevel(c.key))), active: -1, eclats: 0, hand: [], charge: 0 },
    foe: { mons: oppCards.map(c => makeFighter(c.key, c.level || 1)), active: -1, eclats: 0, hand: [], charge: 0 },
    choose: null,             // { next: "startTurn" | "play" } quand tu dois remplacer ton Pokémon K.O.
    winner: null,
    rewarded: false
  };
}

// ---------- Événements (rejoués par l'écran) ----------
function cbSnapshot(b) {
  return JSON.parse(JSON.stringify({ me: b.me, foe: b.foe, current: b.current, half: b.half, flags: b.flags, phase: b.phase }));
}
function emit(b, ev, e) {
  e.after = cbSnapshot(b);
  ev.push(e);
}

// ---------- Dégâts ----------
function computeDamage(b, side, mi, opts = {}) {
  const atk = cbActive(b, side);
  const def = cbActive(b, cbOther(side));
  const ai = cbInfo(atk);
  const di = cbInfo(def);
  const mv = cbMove(ai, mi);
  const A = ai.stats.atq;
  const D = mv.fx === "pierce" ? di.stats.def * 0.5 : di.stats.def;
  const f = Math.max(0.45, Math.min(1.9, Math.pow((A + 30) / (D + 30), 0.6)));
  let mult = moveTypeMult(mv.type, di.card.dex);
  if (mv.ult) mult = Math.max(1, mult);
  let dmg = mv.power * A * f * mult;
  if (b.sky && mv.type === b.sky) dmg *= SKY_BONUS;
  if (b.flags.boost && b.current === side) dmg *= 1.3;
  if (atk.st.chill) dmg *= 0.6;
  if (def.st.shield) dmg *= 0.6;
  if (mv.fx === "surge") dmg *= 1 + 0.15 * Math.min(2, Math.max(0, atk.astres - mv.cost));
  if (mv.fx === "dark" && def.hp < di.maxHp) dmg *= 1.4;
  if (opts.extra) dmg *= opts.extra;
  return { dmg: Math.max(10, cbRound10(dmg)), mult };
}

function canAttack(b, side, mi) {
  if (b.phase !== "play" || b.current !== side) return { ok: false, why: "" };
  const m = cbActive(b, side);
  const mv = cbMove(cbInfo(m), mi);
  if (!mv) return { ok: false, why: "" };
  if (b.half === 1) return { ok: false, why: "Celui qui commence ne peut pas attaquer au tout premier tour." };
  if (m.st.par) return { ok: false, why: "Ton Pokémon est paralysé ce tour-ci." };
  if (mv.ult) return (b[side].charge || 0) >= ULT_MAX ? { ok: true } : { ok: false, why: "La Jauge Stellaire n'est pas pleine." };
  if (m.astres < mv.cost) return { ok: false, why: `Il faut ${mv.cost} Astre${mv.cost > 1 ? "s" : ""} sur ton Pokémon.` };
  return { ok: true };
}

function canRetreat(b, side) {
  if (b.phase !== "play" || b.current !== side) return false;
  const m = cbActive(b, side);
  return !b.flags.retreat && !m.st.par && m.astres >= cbInfo(m).retreat && cbBenchIdx(b, side).length > 0;
}

function canUseItem(b, side, item, target) {
  if (b.phase !== "play" || b.current !== side) return false;
  const s = b[side];
  if (item === "boost") return !b.flags.boost;
  if (item === "switch") return target != null && cbBenchIdx(b, side).includes(target);
  const m = s.mons[target];
  if (!m || m.ko) return false;
  if (item === "potion") return m.hp < cbInfo(m).maxHp;
  if (item === "astre") return m.astres < MAX_ASTRES;
  if (item === "cure") return m.hp < cbInfo(m).maxHp || ["psn", "brn", "par", "conf", "chill"].some(k => m.st[k]);
  return false;
}

// Inflige des dégâts ; renvoie true si le Pokémon est K.O.
function hurt(b, side, idx, amount, ev, extra) {
  const m = b[side].mons[idx];
  const real = Math.min(m.hp, amount);
  m.hp = Math.max(0, m.hp - amount);
  emit(b, ev, Object.assign({ t: "damage", side, idx, amount, hp: m.hp }, extra || {}));
  const x = extra || {};
  if (!x.tick && !x.self) {
    // Statistiques de fin de combat (dégâts et meilleur Pokémon de l'attaquant)
    const os = cbOther(side);
    if (b.stat && b.stat[os]) {
      b.stat[os].dmg += real;
      const k = String(b[os].active);
      b.stat[os].best[k] = (b.stat[os].best[k] || 0) + real;
    }
    // Jauge Stellaire : celui qui encaisse charge plus que celui qui frappe
    const pct = real / cbInfo(m).maxHp;
    if (!x.ult) addCharge(b, os, pct * 30, ev);
    addCharge(b, side, pct * 40, ev);
  }
  return m.hp <= 0;
}

function heal(b, side, idx, amount, ev) {
  const m = b[side].mons[idx];
  const max = cbInfo(m).maxHp;
  const real = Math.min(max - m.hp, Math.max(0, amount));
  if (real <= 0) return;
  m.hp += real;
  emit(b, ev, { t: "heal", side, idx, amount: real, hp: m.hp });
}

function endBattle(b, winner, ev, reason) {
  b.phase = "over";
  b.winner = winner;
  b.winnerReason = reason || "";
  emit(b, ev, { t: "over", winner, reason: reason || "" });
}

// K.O. : l'autre camp gagne un Éclat. Renvoie "over", "choose" (à toi de remplacer) ou "ok".
function knockOut(b, side, idx, ev) {
  const m = b[side].mons[idx];
  m.ko = true;
  m.hp = 0;
  m.astres = 0;
  m.st = {};
  emit(b, ev, { t: "ko", side, idx });
  const o = cbOther(side);
  b[o].eclats += 1;
  if (b.stat && b.stat[o]) b.stat[o].ko += 1;
  addCharge(b, side, 15, ev); // perdre un Pokémon donne un coup de pouce
  emit(b, ev, { t: "eclat", side: o, n: b[o].eclats });
  if (b[o].eclats >= ECLATS_TO_WIN || cbAlive(b, side) === 0) {
    endBattle(b, o, ev);
    return "over";
  }
  if (idx !== b[side].active) return "ok"; // Pokémon du banc
  if (side === "foe") {
    const next = aiPickActive(b);
    b.foe.active = next;
    emit(b, ev, { t: "switch", side: "foe", idx: next, reason: "ko" });
    return "ok";
  }
  return "choose";
}

function drawItem(b, side, ev) {
  const s = b[side];
  if (s.hand.length >= HAND_MAX) return;
  const ids = Object.keys(ITEM_DEFS);
  let r = Math.random() * ids.reduce((a, k) => a + ITEM_DEFS[k].weight, 0);
  let pick = ids[0];
  for (const k of ids) {
    r -= ITEM_DEFS[k].weight;
    if (r < 0) { pick = k; break; }
  }
  s.hand.push(pick);
  emit(b, ev, { t: "draw", side, item: pick });
}

// ---------- Déroulement ----------
function chooseStarter(b, idx, ev) {
  b.me.active = idx;
  b.foe.active = aiPickActive(b, true);
  b.phase = "coin";
  for (let i = 0; i < START_HAND; i++) { drawItem(b, "me", []); drawItem(b, "foe", []); }
  emit(b, ev, { t: "reveal" });
}

function flipForStart(b, ev) {
  const heads = cbCoin();
  emit(b, ev, { t: "coin", heads, why: "start" });
  b.first = heads ? "me" : "foe";
  b.current = b.first;
  startTurn(b, ev);
}

function startTurn(b, ev) {
  const s = b.current;
  b.half += 1;
  b.phase = "play";
  b.flags = { astre: false, retreat: false, boost: false };
  // Les protections posées au tour précédent s'arrêtent
  for (const m of b[s].mons) { delete m.st.shield; delete m.st.dodge; }
  if (b.half > MAX_HALF_TURNS) {
    const me = b.me.eclats, foe = b.foe.eclats;
    endBattle(b, me > foe ? "me" : "foe", ev, "time");
    return;
  }
  emit(b, ev, { t: "turn", side: s });
  // Poison et brûlure
  const m = cbActive(b, s);
  const max = cbInfo(m).maxHp;
  let tick = 0;
  let kind = null;
  if (m.st.psn) { tick += Math.max(10, cbRound10(max * 0.1)); kind = "psn"; }
  if (m.st.brn) {
    tick += Math.max(10, cbRound10(max * 0.08));
    kind = kind || "brn";
    m.st.brn -= 1;
    if (m.st.brn <= 0) delete m.st.brn;
  }
  if (tick > 0) {
    if (hurt(b, s, b[s].active, tick, ev, { tick: kind })) {
      const r = knockOut(b, s, b[s].active, ev);
      if (r === "over") return;
      if (r === "choose") {
        drawItem(b, s, ev);
        b.phase = "choose";
        b.choose = { next: "play" };
        return;
      }
    }
  }
  drawItem(b, s, ev);
}

function endTurn(b, ev) {
  const s = b.current;
  for (const m of b[s].mons) { delete m.st.par; delete m.st.chill; }
  b.flags = { astre: false, retreat: false, boost: false };
  b.current = cbOther(s);
  if (b.me.mons[b.me.active].ko) {
    b.phase = "choose";
    b.choose = { next: "startTurn" };
    return;
  }
  startTurn(b, ev);
}

function chooseNewActive(b, idx, ev) {
  if (b.phase !== "choose" || !cbBenchIdx(b, "me").includes(idx)) return;
  b.me.active = idx;
  emit(b, ev, { t: "switch", side: "me", idx, reason: "ko" });
  const next = b.choose ? b.choose.next : "play";
  b.choose = null;
  if (next === "startTurn") startTurn(b, ev);
  else b.phase = "play";
}

function doAttach(b, side, idx, ev, fromItem) {
  const m = b[side].mons[idx];
  if (!m || m.ko || m.astres >= MAX_ASTRES) return false;
  if (!fromItem) {
    if (b.flags.astre) return false;
    b.flags.astre = true;
  }
  m.astres += 1;
  emit(b, ev, { t: "astre", side, idx });
  return true;
}

function doRetreat(b, side, to, ev, free) {
  const s = b[side];
  const from = s.active;
  const m = s.mons[from];
  if (!free) {
    m.astres -= cbInfo(m).retreat;
    b.flags.retreat = true;
  }
  m.st = {};
  s.active = to;
  emit(b, ev, { t: "switch", side, idx: to, from, reason: free ? "item" : "retreat" });
}

function doItem(b, side, handIdx, target, ev) {
  const s = b[side];
  const item = s.hand[handIdx];
  if (!item || !canUseItem(b, side, item, target)) return false;
  s.hand.splice(handIdx, 1);
  emit(b, ev, { t: "item", side, item, idx: target });
  const m = s.mons[target];
  if (item === "potion") heal(b, side, target, Math.max(10, cbRound10(cbInfo(m).maxHp * 0.3)), ev);
  else if (item === "astre") doAttach(b, side, target, ev, true);
  else if (item === "switch") doRetreat(b, side, target, ev, true);
  else if (item === "boost") { b.flags.boost = true; emit(b, ev, { t: "boost", side }); }
  else if (item === "cure") {
    ["psn", "brn", "par", "conf", "chill"].forEach(k => delete m.st[k]);
    emit(b, ev, { t: "status", side, idx: target, status: "cure" });
    heal(b, side, target, Math.max(10, cbRound10(cbInfo(m).maxHp * 0.1)), ev);
  }
  return true;
}

function doAttack(b, side, mi, ev) {
  if (!canAttack(b, side, mi).ok) return false;
  const os = cbOther(side);
  const atkIdx = b[side].active;
  const defIdx = b[os].active;
  const atk = b[side].mons[atkIdx];
  const def = b[os].mons[defIdx];
  const ai = cbInfo(atk);
  const mv = cbMove(ai, mi);
  if (mv.ult) b[side].charge = 0;
  emit(b, ev, { t: "attack", side, idx: atkIdx, move: mi });

  const results = []; // K.O. à traiter
  let hitTarget = true;

  // Confusion : pile ou face
  if (atk.st.conf) {
    const heads = cbCoin();
    emit(b, ev, { t: "coin", heads, why: "conf" });
    if (!heads) {
      hitTarget = false;
      emit(b, ev, { t: "text", side, text: "Confus ! Il se blesse…" });
      if (hurt(b, side, atkIdx, Math.max(10, cbRound10(ai.maxHp * 0.1)), ev, { self: true })) results.push([side, atkIdx]);
    }
  }
  if (hitTarget && def.st.dodge) {
    hitTarget = false;
    delete def.st.dodge;
    emit(b, ev, { t: "text", side: os, text: "Esquivé !" });
  }

  if (hitTarget) {
    let extra = 1;
    if (mv.fx === "fist") {
      const h = cbCoin();
      emit(b, ev, { t: "coin", heads: h, why: "fx" });
      if (h) extra = 1.5;
    }
    if (mv.fx === "swarm") {
      for (let i = 0; i < 2; i++) {
        const h = cbCoin();
        emit(b, ev, { t: "coin", heads: h, why: "fx" });
        if (h) extra += 0.35;
      }
    }
    // Coup critique : plus fréquent quand l'attaquant est plus rapide (8 % à 25 %)
    const speedGap = Math.max(0, ai.stats.vit - cbInfo(def).stats.vit);
    const crit = Math.random() < Math.min(0.25, 0.08 + speedGap / 600);
    if (crit) extra *= 1.5;
    const { dmg, mult } = computeDamage(b, side, mi, { extra });
    const ko = hurt(b, os, defIdx, dmg, ev, { mult, heavy: mi >= 1, ult: !!mv.ult, type: mv.type, big: dmg >= cbInfo(def).maxHp * 0.4, crit, sky: !!(b.sky && mv.type === b.sky) });
    if (ko) results.push([os, defIdx]);

    // Effets de la grosse attaque
    const alive = !ko;
    const fx = mv.fx;
    const addStatus = (k, v) => { def.st[k] = v; emit(b, ev, { t: "status", side: os, idx: defIdx, status: k }); };
    if (fx === "burn" && alive) addStatus("brn", 3);
    else if (fx === "psn" && alive) addStatus("psn", true);
    else if (fx === "conf" && alive) addStatus("conf", true);
    else if (fx === "chill" && alive) addStatus("chill", true);
    else if (fx === "par" && alive) {
      const h = cbCoin();
      emit(b, ev, { t: "coin", heads: h, why: "fx" });
      if (h) addStatus("par", true);
    } else if (fx === "drain") heal(b, side, atkIdx, cbRound10(dmg / 2), ev);
    else if (fx === "quake") {
      const splash = Math.max(10, cbRound10(dmg * 0.2));
      for (const i of cbBenchIdx(b, os)) if (hurt(b, os, i, splash, ev, { splash: true })) results.push([os, i]);
    } else if (fx === "dodge") {
      const h = cbCoin();
      emit(b, ev, { t: "coin", heads: h, why: "fx" });
      if (h) { atk.st.dodge = true; emit(b, ev, { t: "status", side, idx: atkIdx, status: "dodge" }); }
    } else if (fx === "shield") { atk.st.shield = true; emit(b, ev, { t: "status", side, idx: atkIdx, status: "shield" }); }
    else if (fx === "hex" && alive && def.astres > 0) { def.astres -= 1; emit(b, ev, { t: "discard", side: os, idx: defIdx }); }
    else if (fx === "dragon" && atk.astres > 0) { atk.astres -= 1; emit(b, ev, { t: "discard", side, idx: atkIdx }); }
    else if (fx === "fairy") b[side].mons.forEach((m, i) => { if (!m.ko) heal(b, side, i, Math.max(10, cbRound10(cbInfo(m).maxHp * 0.15)), ev); });
    else if (fx === "draw") { drawItem(b, side, ev); drawItem(b, side, ev); }
  }
  delete atk.st.chill;
  b.flags.boost = false;

  // K.O. : d'abord la cible, puis le reste
  for (const [s, i] of results) {
    if (b[s].mons[i].ko) continue;
    if (knockOut(b, s, i, ev) === "over") return true;
  }
  // Si ton Pokémon actif est K.O., endTurn te demandera de le remplacer
  endTurn(b, ev);
  return true;
}

function applyAction(b, side, a, ev) {
  if (!a || b.phase !== "play" || b.current !== side) return false;
  if (a.type === "attach") return doAttach(b, side, a.idx, ev, false);
  if (a.type === "item") return doItem(b, side, a.hand, a.target, ev);
  if (a.type === "retreat") {
    if (!canRetreat(b, side) || !cbBenchIdx(b, side).includes(a.to)) return false;
    doRetreat(b, side, a.to, ev, false);
    return true;
  }
  if (a.type === "attack") return doAttack(b, side, a.move, ev);
  if (a.type === "end") { endTurn(b, ev); return true; }
  return false;
}

// ---------- Adversaire (IA) ----------
function aiScoreVs(b, m, target) {
  const mi = cbInfo(m);
  const ti = cbInfo(target);
  const A = mi.stats.atq;
  const f = Math.max(0.45, Math.min(1.9, Math.pow((A + 30) / (ti.stats.def + 30), 0.6)));
  const best = Math.max(...mi.moves.map(mv => mv.power * moveTypeMult(mv.type, ti.card.dex)));
  return A * f * best * (0.4 + 0.6 * m.hp / mi.maxHp);
}

function aiPickActive(b, atStart) {
  const bench = b.foe.mons.map((m, i) => i).filter(i => !b.foe.mons[i].ko && (atStart || i !== b.foe.active));
  const target = !atStart && b.me.active >= 0 ? cbActive(b, "me") : null;
  const smart = AI_SMART[b.opp] || 0.5;
  let best = bench[0];
  let bestScore = -1;
  for (const i of bench) {
    const m = b.foe.mons[i];
    let score = target ? aiScoreVs(b, m, target) : getCardPower(cbInfo(m).card, m.lvl);
    score *= 1 + (Math.random() - 0.5) * (1 - smart);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

function aiNextAction(b) {
  const s = b.foe;
  const m = cbActive(b, "foe");
  const inf = cbInfo(m);
  const target = cbActive(b, "me");
  const smart = AI_SMART[b.opp] || 0.5;
  const handIdx = k => s.hand.indexOf(k);
  const roll = () => Math.random() < smart;

  // 1. Soins
  if (handIdx("cure") >= 0 && (m.st.psn || m.st.brn || m.st.conf || m.st.par) && roll()) return { type: "item", hand: handIdx("cure"), target: s.active };
  if (handIdx("potion") >= 0 && m.hp / inf.maxHp < 0.45) return { type: "item", hand: handIdx("potion"), target: s.active };

  // 2. Changer de Pokémon si un autre est bien plus adapté
  const bench = cbBenchIdx(b, "foe");
  if (bench.length && roll()) {
    const cur = aiScoreVs(b, m, target);
    let bestI = -1;
    let bestS = cur * 1.6;
    for (const i of bench) {
      const sc = aiScoreVs(b, s.mons[i], target) * (s.mons[i].astres > 0 ? 1.15 : 1);
      if (sc > bestS) { bestS = sc; bestI = i; }
    }
    if (bestI >= 0) {
      if (handIdx("switch") >= 0) return { type: "item", hand: handIdx("switch"), target: bestI };
      if (canRetreat(b, "foe") && m.astres - inf.retreat >= 0 && inf.retreat <= 1) return { type: "retreat", to: bestI };
    }
  }

  // 3. Poser l'Astre du tour
  const needsAstre = i => {
    const x = s.mons[i];
    return !x.ko && x.astres < cbInfo(x).moves[1].cost;
  };
  const astreTarget = () => {
    if (needsAstre(s.active)) return s.active;
    const cands = bench.filter(needsAstre).sort((a, c) => getCardPower(cbInfo(s.mons[c]).card, s.mons[c].lvl) - getCardPower(cbInfo(s.mons[a]).card, s.mons[a].lvl));
    if (cands.length) return cands[0];
    return s.active;
  };
  if (!b.flags.astre && m.astres < MAX_ASTRES) return { type: "attach", idx: astreTarget() };
  if (handIdx("astre") >= 0 && roll()) {
    const t = astreTarget();
    if (needsAstre(t) || (t === s.active && inf.moves[1].fx === "surge" && m.astres < 4)) return { type: "item", hand: handIdx("astre"), target: t };
  }

  // 4. Attaque (avec Poudre d'étoile si ça permet un K.O.)
  if (canAttack(b, "foe", ULT_MOVE_INDEX).ok) {
    const ult = computeDamage(b, "foe", ULT_MOVE_INDEX).dmg;
    const normal = Math.max(0, ...[0, 1].filter(mi => canAttack(b, "foe", mi).ok).map(mi => computeDamage(b, "foe", mi).dmg));
    // Le dresseur garde sa Frappe pour un K.O. ou quand elle fait bien plus mal
    if ((ult >= target.hp && normal < target.hp) || ult >= normal * 1.4 || !roll()) return { type: "attack", move: ULT_MOVE_INDEX };
  }
  const options = [0, 1].filter(mi => canAttack(b, "foe", mi).ok).map(mi => ({ mi, dmg: computeDamage(b, "foe", mi).dmg }));
  if (options.length) {
    options.sort((x, y) => Math.min(y.dmg, target.hp) - Math.min(x.dmg, target.hp) || y.mi - x.mi);
    const best = options[0];
    if (!b.flags.boost && handIdx("boost") >= 0 && best.dmg < target.hp && best.dmg * 1.3 >= target.hp - 5 && roll()) {
      return { type: "item", hand: handIdx("boost"), target: null };
    }
    return { type: "attack", move: best.mi };
  }
  return { type: "end" };
}

// ---------- Sauvegarde du combat en cours (reprise après rechargement) ----------
function saveBattleProgress(b) {
  try { localStorage.setItem(BATTLE_SAVE_KEY, JSON.stringify(b)); } catch (e) {}
}

function clearBattleProgress() {
  try { localStorage.removeItem(BATTLE_SAVE_KEY); } catch (e) {}
}

function loadBattleProgress() {
  let b = null;
  try { b = JSON.parse(localStorage.getItem(BATTLE_SAVE_KEY) || "null"); } catch (e) { return null; }
  if (!b || b.v !== 1 || b.owner !== battleOwnerTag() || b.day !== getTodayKey()) return null;
  if (!findOpponent(b.opp) || b.rewarded) return null;
  if (!["setup", "coin", "play", "choose", "over"].includes(b.phase)) return null;
  const okSide = s => s && Array.isArray(s.mons) && s.mons.length >= 1 && s.mons.length <= TEAM_SIZE
    && s.mons.every(m => m && isValidCardKey(m.key) && cardKeyToCard(m.key) && Number.isInteger(m.lvl) && m.lvl >= 1 && m.lvl <= MAX_CARD_LEVEL
      && Number.isFinite(m.hp) && Number.isFinite(m.astres) && m.st && typeof m.st === "object")
    && Array.isArray(s.hand) && s.hand.every(k => ITEM_DEFS[k]) && Number.isInteger(s.active) && s.active >= -1 && s.active < s.mons.length;
  if (!okSide(b.me) || !okSide(b.foe)) return null;
  for (const s of [b.me, b.foe]) {
    for (const m of s.mons) m.hp = Math.max(0, Math.min(getFighterInfo(m.key, m.lvl).maxHp, m.hp));
    s.charge = Number.isFinite(s.charge) ? Math.max(0, Math.min(ULT_MAX, s.charge)) : 0;
  }
  if (b.sky && !ARENA_SKIES[b.sky]) b.sky = null;
  if (!b.stat || !b.stat.me || !b.stat.foe) b.stat = { me: { dmg: 0, ko: 0, best: {} }, foe: { dmg: 0, ko: 0, best: {} } };
  return b;
}

// ============================================================
// Écran de combat
// ============================================================
let cb = null;            // combat affiché
let cbBusy = false;       // animation en cours : on ignore les appuis
let cbMode = null;        // { kind: "astre" | "retreat" | "item", hand }
let cbOnFinish = null;    // appelé à la fin (récompenses)
let cbSpeed = 1;
try { cbSpeed = localStorage.getItem("stellaire_tcg_combat_speed") === "2" ? 2 : 1; } catch (e) {}

const cbReduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const cbWait = ms => new Promise(r => setTimeout(r, ms / cbSpeed / (cbReduced() ? 2 : 1)));
const cbEl = sel => document.querySelector(`#combatOverlay ${sel}`);
const cbOpp = () => findOpponent(cb.opp);
const cbOppName = () => (cbOpp().typed && cb.sky ? `Spécialiste ${cb.sky}` : cbOpp().name);

function monSprite(m, cls) {
  const c = cbInfo(m).card;
  return `<img class="${cls || ""}" src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="${escapeHTML(c.dex.name)}" draggable="false" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${getFallbackSprite(c.dex.id)}'}" />`;
}

function hpClass(p) {
  return p > 0.5 ? "hp-high" : p > 0.2 ? "hp-mid" : "hp-low";
}

function astrePips(m) {
  const need = cbInfo(m).moves[1].cost;
  const total = Math.max(need, m.astres);
  let html = "";
  for (let i = 0; i < total; i++) html += `<i class="${i < m.astres ? "on" : ""}"></i>`;
  return html;
}

function statusBadges(m) {
  return Object.keys(STATUS_LABELS).filter(k => m.st[k]).map(k => `<span class="cb-st cb-st-${k}" title="${STATUS_LABELS[k].label}">${STATUS_LABELS[k].icon} ${STATUS_LABELS[k].label}</span>`).join("");
}

function openCombatScreen(battle, onFinish) {
  cb = battle;
  cbOnFinish = onFinish;
  cbMode = null;
  cbBusy = false;
  const ov = document.getElementById("combatOverlay");
  const opp = cbOpp();
  ov.innerHTML = `
    <div class="cb-screen cb2" data-turn="${cb.current}">
      <div class="cb-bg" aria-hidden="true"><img class="cb-arena" src="img/arene/fond-${opp.bg || opp.id}.webp" alt="" onerror="this.remove()" /><div class="cb-floor"></div></div>
      <header class="cb-top">
        <button type="button" class="cb-icon-btn" data-act="quit" aria-label="Abandonner">✕</button>
        <div class="cb-turn"></div>
        <button type="button" class="cb-icon-btn" data-act="rules" aria-label="Comment jouer">?</button>
      </header>
      <div class="cb-score">
        <span class="cb-score-side"><small>Toi</small><span class="cb-eclats" data-side="me"></span></span>
        <span class="cb-score-mid">${cb.sky ? `<span class="cb-sky" style="--tc:${TYPE_COLORS[cb.sky] || "#ffd166"}">${typeEmoji(cb.sky)} ${escapeHTML(cb.sky)} +20 %</span>` : "3 K.O. pour gagner"}</span>
        <span class="cb-score-side is-foe"><span class="cb-eclats" data-side="foe"></span><small>${escapeHTML(cbOppName())}</small></span>
        <span class="cb-foe-hand" hidden></span>
      </div>
      <div class="cb-gauges">
        <span class="cb-gauge" data-side="me" title="Jauge Stellaire"><i></i><b>🌟</b></span>
        <span class="cb-gauge is-foe" data-side="foe" title="Jauge Stellaire adverse"><i></i><b>🌟</b></span>
      </div>
      <div class="cb-bench" data-side="foe"></div>
      <div class="cb-field">
        <div class="cb-spot cb-spot-foe" data-side="foe"></div>
        <div class="cb-spot cb-spot-me" data-side="me"></div>
        <div class="cb-banner" aria-live="polite"></div>
        <div class="cb-fx" aria-hidden="true"></div>
      </div>
      <div class="cb-bench" data-side="me"></div>
      <div class="cb-dock">
        <div class="cb-hint" aria-live="polite"></div>
        <div class="cb-controls"></div>
      </div>
      <div class="cb-layer"></div>
    </div>`;
  ov.classList.add("open");
  document.body.classList.add("no-scroll");
  ov.onclick = onCombatClick;
  CBFX.mount(cbEl(".cb-fx"));
  cbRender(cb);
  cbAfter(true);
}

function closeCombatScreen() {
  const ov = document.getElementById("combatOverlay");
  CBFX.clear();
  ov.classList.remove("open");
  ov.innerHTML = "";
  document.body.classList.remove("no-scroll");
  cb = null;
}

function cbRenderSpeed() {
  const b = cbEl('[data-act="speed"]');
  if (b) b.textContent = cbSpeed === 2 ? "⏩×2" : "▶×1";
}

// Affiche l'état « v » (le combat ou une photo prise pendant les animations)
function cbRender(v) {
  if (!cb) return;
  const scr = cbEl(".cb-screen");
  if (!scr) return;
  scr.dataset.turn = v.current;
  for (const side of ["me", "foe"]) {
    cbRenderSpot(v, side);
    cbRenderBench(v, side);
    const ec = cbEl(`.cb-eclats[data-side="${side}"]`);
    let html = "";
    for (let i = 0; i < ECLATS_TO_WIN; i++) html += `<i class="${i < v[side].eclats ? "on" : ""}">✦</i>`;
    ec.innerHTML = html;
  }
  for (const side of ["me", "foe"]) {
    const g = cbEl(`.cb-gauge[data-side="${side}"]`);
    if (!g) continue;
    const c = Math.max(0, Math.min(ULT_MAX, v[side].charge || 0));
    g.querySelector("i").style.width = `${c}%`;
    g.classList.toggle("is-full", c >= ULT_MAX);
  }
  const n = v.foe.hand.length;
  cbEl(".cb-foe-hand").textContent = `🎒 ${n} objet${n > 1 ? "s" : ""}`;
  const turn = cbEl(".cb-turn");
  if (turn) {
    const round = Math.max(1, Math.ceil((v.half || 1) / 2));
    const mine = v.current === "me";
    turn.className = `cb-turn ${mine ? "is-me" : "is-foe"}`;
    turn.innerHTML = cb.phase === "play" || cb.phase === "choose"
      ? `<b>${mine ? "À toi de jouer" : "Tour adverse"}</b><small>Tour ${round}</small>`
      : "";
  }
  cbRenderControls(v);
}

function cbRenderSpot(v, side) {
  const spot = cbEl(`.cb-spot[data-side="${side}"]`);
  const s = v[side];
  const m = s.mons[s.active];
  if (!m || m.ko || s.active < 0) {
    spot.innerHTML = "";
    spot.dataset.key = "";
    return;
  }
  const inf = cbInfo(m);
  const pct = m.hp / inf.maxHp;
  const id = `${s.active}:${m.key}`;
  spot.style.setProperty("--tc", inf.color);
  if (spot.dataset.key !== id) {
    spot.dataset.key = id;
    const c = inf.card;
    spot.innerHTML = `
      <div class="cb-hud">
        <div class="cb-hud-top">
          <strong>${escapeHTML(c.dex.name)}${c.shiny ? " ✨" : ""}</strong>
          <span class="cb-lv">Nv ${m.lvl}</span>
        </div>
        <div class="cb-hpbar"><i></i></div>
        <div class="cb-hud-row"><span class="cb-hp"></span><span class="cb-pips" title="Astres posés"></span></div>
        <div class="cb-sts"></div>
      </div>
      <button type="button" class="cb-mon" data-side="${side}" data-idx="${s.active}" aria-label="Voir la fiche de ${escapeHTML(c.dex.name)}">
        <span class="cb-plat"></span><span class="cb-aura"></span><span class="cb-card"></span>
      </button>`;
    // C'est la vraie carte du joueur qui combat (son design, son niveau, ses stats)
    spot.querySelector(".cb-card").appendChild(buildCardElement(c, { ownedCount: 1, level: m.lvl, eager: true, noClick: true }));
    const mon = spot.querySelector(".cb-mon");
    mon.classList.add("cb-enter");
    setTimeout(() => mon.classList.remove("cb-enter"), 700);
  }
  const bar = spot.querySelector(".cb-hpbar i");
  bar.style.width = `${Math.max(0, pct * 100)}%`;
  bar.className = hpClass(pct);
  spot.querySelector(".cb-hp").innerHTML = `<b>${m.hp}</b><span>/ ${inf.maxHp} PV</span>`;
  spot.querySelector(".cb-pips").innerHTML = astrePips(m);
  spot.querySelector(".cb-sts").innerHTML = statusBadges(m);
  spot.classList.toggle("is-par", !!m.st.par);
  spot.classList.toggle("is-shield", !!m.st.shield);
}

function cbRenderBench(v, side) {
  const box = cbEl(`.cb-bench[data-side="${side}"]`);
  const s = v[side];
  const html = s.mons.map((m, i) => {
    if (i === s.active) return "";
    const inf = cbInfo(m);
    const pct = m.hp / inf.maxHp;
    return `<button type="button" class="cb-bslot${m.ko ? " is-ko" : ""}" data-side="${side}" data-idx="${i}" style="--tc:${inf.color}">
      ${monSprite(m)}
      <span class="cb-bhp"><i class="${hpClass(pct)}" style="width:${pct * 100}%"></i></span>
      ${m.astres ? `<span class="cb-bast">✦${m.astres}</span>` : ""}
      ${m.ko ? '<span class="cb-bko">K.O.</span>' : ""}
    </button>`;
  }).join("");
  box.innerHTML = html;
}

function cbRenderControls(v) {
  const box = cbEl(".cb-controls");
  const myTurn = cb.phase === "play" && cb.current === "me" && v === cb && !cbBusy;
  const me = cb.me;
  const m = me.mons[me.active];
  const scr = cbEl(".cb-screen");
  if (scr) scr.classList.toggle("is-my-turn", myTurn);
  if (!m || m.ko || cb.phase === "setup") {
    box.innerHTML = "";
    cbUpdateHint();
    return;
  }
  const inf = cbInfo(m);
  const foe = cb.foe.mons[cb.foe.active];
  const moves = inf.moves.map((mv, mi) => {
    const chk = canAttack(cb, "me", mi);
    let dmgTxt = "—";
    let eff = "";
    if (foe && !foe.ko) {
      const est = computeDamage(cb, "me", mi);
      dmgTxt = String(est.dmg);
      if (est.mult > 1.01) eff = '<em class="cb-eff up">Super efficace</em>';
      else if (est.mult < 0.99) eff = '<em class="cb-eff down">Peu efficace</em>';
    }
    const pips = Array.from({ length: mv.cost }, (_, i) => `<i class="${i < m.astres ? "on" : ""}"></i>`).join("");
    const missing = Math.max(0, mv.cost - m.astres);
    let state = "";
    if (cb.current === "me" && cb.phase === "play") {
      if (chk.ok) state = '<span class="cb-move-state ok">Prête !</span>';
      else if (missing > 0) state = `<span class="cb-move-state">Manque ${missing} ✦</span>`;
      else if (chk.why) state = `<span class="cb-move-state">${cb.half === 1 ? "Pas au 1er tour" : "Bloquée"}</span>`;
    }
    const effTxt = eff ? (eff.includes("up") ? '<em class="cb-eff up">Super efficace</em>' : '<em class="cb-eff down">Peu efficace</em>') : "";
    return `<button type="button" class="cb-move${chk.ok && myTurn ? " is-ready" : ""}" data-act="attack" data-move="${mi}" style="--tc:${TYPE_COLORS[mv.type] || "#ccc"}" ${myTurn && chk.ok ? "" : "disabled"}>
      <strong>${escapeHTML(mv.name)}</strong>
      <span class="cb-move-foot"><span class="cb-move-cost" aria-label="Coût : ${mv.cost} Astre${mv.cost > 1 ? "s" : ""}">${pips}</span>${effTxt}<b class="cb-move-dmg">${dmgTxt}</b></span>
    </button>`;
  }).join("");
  const charge = me.charge || 0;
  let ultBtn = "";
  if (charge >= ULT_MAX) {
    const chk = canAttack(cb, "me", ULT_MOVE_INDEX);
    const umv = ultMove(inf);
    const est = foe && !foe.ko ? computeDamage(cb, "me", ULT_MOVE_INDEX).dmg : "—";
    ultBtn = `<button type="button" class="cb-move cb-ult${chk.ok && myTurn ? " is-ready" : ""}" data-act="attack" data-move="${ULT_MOVE_INDEX}" style="--tc:${TYPE_COLORS[umv.type] || "#ffd166"}" ${myTurn && chk.ok ? "" : "disabled"}>
      <strong>🌟 ${escapeHTML(umv.name)}</strong>
      <span class="cb-move-foot"><span class="cb-move-state ok">Gratuite</span><b class="cb-move-dmg">${est}</b></span>
    </button>`;
  }
  const canAstre = myTurn && !cb.flags.astre;
  const canRet = myTurn && canRetreat(cb, "me");
  const hand = me.hand.map((k, i) => {
    const it = ITEM_DEFS[k];
    const sel = cbMode && cbMode.kind === "item" && cbMode.hand === i;
    return `<button type="button" class="cb-item${sel ? " is-sel" : ""}" data-act="item" data-hand="${i}" ${myTurn ? "" : "disabled"} aria-label="${escapeHTML(it.name)}">${it.icon}</button>`;
  }).join("");
  const retCost = inf.retreat ? `${inf.retreat} ✦` : "gratuite";
  box.innerHTML = `
    <div class="cb-moves">${moves}${ultBtn}</div>
    <div class="cb-actions">
      <button type="button" class="cb-act cb-act-astre${cbMode && cbMode.kind === "astre" ? " is-sel" : ""}${canAstre ? " is-todo" : ""}" data-act="astre" ${canAstre ? "" : "disabled"}>${cb.flags.astre ? "Astre posé ✓" : "✦ Poser l'Astre"}</button>
      <button type="button" class="cb-act${cbMode && cbMode.kind === "retreat" ? " is-sel" : ""}" data-act="retreat" ${canRet ? "" : "disabled"}>Retraite</button>
      <button type="button" class="cb-act cb-act-end" data-act="end" ${myTurn ? "" : "disabled"}>Passer</button>
    </div>
    ${hand ? `<div class="cb-hand">${hand}</div>` : ""}`;
  cbUpdateHint();
  cbMarkTargets();
}


function cbUpdateHint() {
  const h = cbEl(".cb-hint");
  if (!h) return;
  let txt = "";
  if (cb.phase === "play" && cb.current === "me" && !cbBusy) {
    const m = cbActive(cb, "me");
    const canHit = m && [0, 1].some(i => canAttack(cb, "me", i).ok);
    if (cbMode && cbMode.kind === "astre") txt = "Touche le Pokémon qui reçoit l'Astre.";
    else if (cbMode && cbMode.kind === "retreat") txt = "Touche le Pokémon du banc qui le remplace.";
    else if (cbMode && cbMode.kind === "item") {
      const it = ITEM_DEFS[cb.me.hand[cbMode.hand]];
      txt = it ? `${it.icon} ${it.name} : ${it.text} Touche ${it.target === "bench" ? "un Pokémon du banc" : "un de tes Pokémon"}.` : "";
    } else if (cb.half === 1 && !cb.flags.astre) txt = "Pose ton Astre ✦ sur un Pokémon. (Pas d'attaque au 1er tour.)";
    else if (cb.half === 1) txt = "Pas d'attaque au 1er tour : touche « Passer ».";
    else if (!cb.flags.astre) txt = canHit ? "Pose ton Astre ✦, puis attaque." : "Pose ton Astre ✦ pour charger une attaque.";
    else if (canHit) txt = "Choisis ton attaque.";
    else txt = "Pas assez d'Astres : touche « Passer ».";
  } else if (cb.phase === "play" && cb.current === "foe") {
    txt = `${cbOppName()} joue…`;
  }
  h.textContent = txt;
  h.classList.toggle("is-mode", !!cbMode);
}

function cbMarkTargets() {
  document.querySelectorAll("#combatOverlay .is-target").forEach(el => el.classList.remove("is-target"));
  if (!cbMode) return;
  const benchOnly = cbMode.kind === "retreat" || (cbMode.kind === "item" && ITEM_DEFS[cb.me.hand[cbMode.hand]] && ITEM_DEFS[cb.me.hand[cbMode.hand]].target === "bench");
  document.querySelectorAll('#combatOverlay .cb-bslot[data-side="me"]:not(.is-ko)').forEach(el => el.classList.add("is-target"));
  if (!benchOnly) {
    const mon = cbEl('.cb-spot-me .cb-mon');
    if (mon) mon.classList.add("is-target");
  }
}

// ---------- Appuis ----------
function onCombatClick(e) {
  if (!cb) return;
  const btn = e.target.closest("button");
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === "speed") {
    cbSpeed = cbSpeed === 2 ? 1 : 2;
    try { localStorage.setItem("stellaire_tcg_combat_speed", String(cbSpeed)); } catch (err) {}
    cbRenderSpeed();
    btn.textContent = `Animations : ${cbSpeed === 2 ? "rapides ⏩" : "normales ▶"}`;
    return;
  }
  if (act === "quit") return cbAskQuit();
  if (act === "rules") return cbShowRules();
  if (act === "close") return cbClose(btn);
  if (act === "again") { closeCombatScreen(); renderAll(); return startBattle("training"); }
  if (act === "starter") return cbPickStarter(Number(btn.dataset.idx));
  if (act === "replace") return cbPickReplacement(Number(btn.dataset.idx));
  if (act === "sheet-close") { cbEl(".cb-layer").innerHTML = ""; return; }
  if (cbBusy || cb.phase !== "play" || cb.current !== "me") {
    if (btn.dataset.side) cbShowMonSheet(btn.dataset.side, Number(btn.dataset.idx));
    return;
  }
  if (act === "attack") {
    cbMode = null;
    return cbDo(ev => doAttack(cb, "me", Number(btn.dataset.move), ev));
  }
  if (act === "end") {
    cbMode = null;
    return cbDo(ev => endTurn(cb, ev));
  }
  if (act === "astre") { cbMode = cbMode && cbMode.kind === "astre" ? null : { kind: "astre" }; return cbRenderControls(cb); }
  if (act === "retreat") { cbMode = cbMode && cbMode.kind === "retreat" ? null : { kind: "retreat" }; return cbRenderControls(cb); }
  if (act === "item") {
    const hi = Number(btn.dataset.hand);
    const item = cb.me.hand[hi];
    if (!item) return;
    if (cbMode && cbMode.kind === "item" && cbMode.hand === hi) { cbMode = null; return cbRenderControls(cb); }
    if (ITEM_DEFS[item].target === "none") {
      if (!canUseItem(cb, "me", item, null)) return cbFlashHint("Déjà utilisée ce tour-ci.");
      cbMode = null;
      return cbDo(ev => doItem(cb, "me", hi, null, ev));
    }
    if (item === "switch" && !cbBenchIdx(cb, "me").length) return cbFlashHint("Aucun Pokémon sur ton banc.");
    cbMode = { kind: "item", hand: hi };
    return cbRenderControls(cb);
  }
  // Un Pokémon a été touché
  if (btn.dataset.side) {
    const side = btn.dataset.side;
    const idx = Number(btn.dataset.idx);
    if (cbMode && side === "me") {
      const mode = cbMode;
      if (mode.kind === "astre") {
        cbMode = null;
        return cbDo(ev => doAttach(cb, "me", idx, ev, false));
      }
      if (mode.kind === "retreat") {
        if (idx === cb.me.active || cb.me.mons[idx].ko) return;
        cbMode = null;
        return cbDo(ev => applyAction(cb, "me", { type: "retreat", to: idx }, ev));
      }
      if (mode.kind === "item") {
        const item = cb.me.hand[mode.hand];
        if (!canUseItem(cb, "me", item, idx)) return cbFlashHint(item === "potion" ? "Ce Pokémon a déjà tous ses PV." : "Impossible sur ce Pokémon.");
        cbMode = null;
        return cbDo(ev => doItem(cb, "me", mode.hand, idx, ev));
      }
    }
    cbShowMonSheet(side, idx);
  }
}

function cbFlashHint(txt) {
  const h = cbEl(".cb-hint");
  if (!h) return;
  h.textContent = txt;
  h.classList.remove("is-warn");
  void h.offsetWidth;
  h.classList.add("is-warn");
}

async function cbDo(fn) {
  if (cbBusy || !cb) return;
  cbBusy = true;
  const ev = [];
  try { fn(ev); } catch (err) { console.error(err); }
  saveBattleProgress(cb);
  cbRenderControls(cb);
  await cbPlay(ev);
  cbBusy = false;
  if (!cb) return;
  cbRender(cb);
  await cbAfter(false);
}

async function cbAfter(first) {
  if (!cb) return;
  if (cb.phase === "setup") return cbShowIntro();
  if (cb.phase === "coin") {
    cbBusy = true;
    const ev = [];
    flipForStart(cb, ev);
    saveBattleProgress(cb);
    await cbPlay(ev);
    cbBusy = false;
    cbRender(cb);
    return cbAfter(false);
  }
  if (cb.phase === "over") return cbShowEnd();
  if (cb.phase === "choose") return cbShowReplace();
  if (cb.phase === "play" && cb.current === "foe") return cbRunAI();
  if (first && cb.phase === "play") cbBanner("Combat repris : à toi !", "me");
}

async function cbRunAI() {
  cbBusy = true;
  cbRenderControls(cb);
  let guard = 0;
  while (cb && cb.phase === "play" && cb.current === "foe") {
    await cbWait(650);
    if (!cb) return;
    const ev = [];
    let a = guard++ < 14 ? aiNextAction(cb) : { type: "end" };
    if (!applyAction(cb, "foe", a, ev)) applyAction(cb, "foe", { type: "end" }, ev);
    saveBattleProgress(cb);
    await cbPlay(ev);
    if (!cb) return;
  }
  cbBusy = false;
  cbRender(cb);
  await cbAfter(false);
}

// ---------- Rejouer les événements ----------
function cbSpotRect(side, idx, snap) {
  const s = snap[side];
  const field = cbEl(".cb-field").getBoundingClientRect();
  let el = idx === s.active ? cbEl(`.cb-spot[data-side="${side}"] .cb-mon`) : cbEl(`.cb-bslot[data-side="${side}"][data-idx="${idx}"]`);
  if (!el) el = cbEl(`.cb-spot[data-side="${side}"]`);
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2 - field.left, y: r.top + r.height / 2 - field.top, w: r.width, h: r.height };
}

function cbFx(html, x, y, cls, life) {
  const fx = cbEl(".cb-fx");
  if (!fx) return null;
  const n = document.createElement("div");
  n.className = cls;
  n.innerHTML = html;
  n.style.left = `${x}px`;
  n.style.top = `${y}px`;
  fx.appendChild(n);
  setTimeout(() => n.remove(), (life || 1200) / cbSpeed);
  return n;
}

function cbBurst(x, y, color, count, spread) {
  CBFX.burst(x, y, color, count, spread);
}

function cbFloatText(side, idx, snap, text, cls) {
  const r = cbSpotRect(side, idx, snap);
  cbFx(text, r.x, r.y - r.h * 0.25, `cb-float ${cls || ""}`, 1300);
}

function cbBanner(text, side, big) {
  const b = cbEl(".cb-banner");
  if (!b) return;
  b.className = `cb-banner show ${side ? "side-" + side : ""} ${big ? "is-big" : ""}`;
  b.innerHTML = `<span>${text}</span>`;
  clearTimeout(cbBanner.t);
  cbBanner.t = setTimeout(() => b.classList.remove("show"), 1300 / cbSpeed);
}

function cbShake(strong) {
  const scr = cbEl(".cb-field");
  if (!scr || cbReduced()) return;
  scr.classList.remove("cb-shake", "cb-shake-big");
  void scr.offsetWidth;
  scr.classList.add(strong ? "cb-shake-big" : "cb-shake");
}

function cbFlash(color) {
  const fx = cbEl(".cb-fx");
  if (!fx) return;
  const f = document.createElement("div");
  f.className = "cb-flash";
  f.style.background = `radial-gradient(circle at 50% 50%, ${color}, transparent 70%)`;
  fx.appendChild(f);
  setTimeout(() => f.remove(), 600 / cbSpeed);
}

// Étoile dorée qui vole (Astre posé, Éclat gagné)
// Ambiance de l'élément : le terrain se teinte un instant (feu, nuit, orage…)
function cbMood(type, ms) {
  const f = cbEl(".cb-field");
  if (!f) return;
  const col = type === "ult" ? "#ffd166" : TYPE_COLORS[type] || "#ffffff";
  const dark = type === "ult" || type === "Spectre" || type === "Ténèbres" || type === "Psy" || type === "Dragon";
  f.style.setProperty("--mood", col);
  f.classList.remove("cb-mood", "cb-mood-dark");
  void f.offsetWidth;
  f.classList.add("cb-mood");
  if (dark) f.classList.add("cb-mood-dark");
  clearTimeout(cbMood.t);
  cbMood.t = setTimeout(() => f.classList.remove("cb-mood", "cb-mood-dark"), ms / cbSpeed);
}

// Petit « zoom » de l'image sur un coup critique
function cbZoom() {
  const f = cbEl(".cb-field");
  if (!f || cbReduced()) return;
  f.classList.remove("cb-zoom");
  void f.offsetWidth;
  f.classList.add("cb-zoom");
  setTimeout(() => f.classList.remove("cb-zoom"), 420 / cbSpeed);
}

async function cbProjectile(from, to, color, heavy) {
  await CBFX.star(from, to, color, heavy);
}

async function cbCoinAnim(heads, why) {
  const layer = cbEl(".cb-layer");
  const wrap = document.createElement("div");
  wrap.className = "cb-coin-wrap";
  const label = why === "start" ? "Pile ou face : qui commence ?" : why === "conf" ? "Confusion : pile ou face…" : "Pile ou face…";
  wrap.innerHTML = `<div class="cb-coin-label">${label}</div><div class="cb-coin ${heads ? "is-heads" : "is-tails"}"><span class="face f-heads">★</span><span class="face f-tails">☾</span></div><div class="cb-coin-res"></div>`;
  layer.appendChild(wrap);
  await cbWait(why === "start" ? 1500 : 1100);
  wrap.querySelector(".cb-coin-res").textContent = why === "start"
    ? (heads ? "Pile ★ : tu commences !" : "Face ☾ : l'adversaire commence.")
    : (heads ? "Pile ★ !" : "Face ☾…");
  wrap.classList.add("done");
  await cbWait(why === "start" ? 1000 : 600);
  wrap.classList.add("out");
  await cbWait(250);
  wrap.remove();
}

async function cbPlay(events) {
  for (const e of events) {
    if (!cb) return;
    const snap = e.after;
    const side = e.side;
    switch (e.t) {
      case "reveal":
        cbRender(snap);
        cbBanner("Que le combat commence !", null, true);
        await cbWait(1000);
        break;
      case "turn": {
        cbRender(snap);
        const opp = cbOpp();
        cbBanner(side === "me" ? "À toi de jouer !" : `Tour de ${escapeHTML(cbOppName())}`, side, true);
        await cbWait(1000);
        break;
      }
      case "coin":
        await cbCoinAnim(e.heads, e.why);
        break;
      case "draw":
        cbRender(snap);
        if (side === "me") {
          const items = document.querySelectorAll("#combatOverlay .cb-item");
          const last = items[items.length - 1];
          if (last) last.classList.add("cb-drawn");
        } else {
          const h = cbEl(".cb-foe-hand");
          if (h) { h.classList.remove("cb-pop"); void h.offsetWidth; h.classList.add("cb-pop"); }
        }
        await cbWait(side === "me" ? 380 : 200);
        break;
      case "astre": {
        const field = cbEl(".cb-field").getBoundingClientRect();
        const to = cbSpotRect(side, e.idx, snap);
        const from = side === "me" ? { x: field.width / 2, y: field.height + 20 } : { x: field.width - 30, y: -10 };
        await cbProjectile(from, to, "#ffd166", false);
        cbRender(snap);
        cbBurst(to.x, to.y, "#ffd166", 14, 46);
        cbFloatText(side, e.idx, snap, "+1 ✦", "is-astre");
        await cbWait(380);
        break;
      }
      case "item": {
        const it = ITEM_DEFS[e.item];
        const layer = cbEl(".cb-layer");
        const card = document.createElement("div");
        card.className = `cb-item-show side-${side}`;
        card.innerHTML = `<span class="cb-item-ic">${it.icon}</span><strong>${escapeHTML(it.name)}</strong><small>${escapeHTML(it.text)}</small>`;
        layer.appendChild(card);
        cbRender(snap);
        await cbWait(950);
        card.classList.add("out");
        setTimeout(() => card.remove(), 300);
        break;
      }
      case "boost":
        cbBanner("✨ Poudre d'étoile : +30 % de dégâts !", side);
        await cbWait(500);
        break;
      case "attack": {
        const m = snap[side].mons[e.idx];
        const inf = cbInfo(m);
        const mv = cbMove(inf, e.move);
        const color = TYPE_COLORS[mv.type] || "#fff";
        const os = cbOther(side);
        const from = cbSpotRect(side, e.idx, snap);
        const to = cbSpotRect(os, snap[os].active, snap);
        const mon = cbEl(`.cb-spot[data-side="${side}"] .cb-mon`);
        if (mon) mon.style.setProperty("--tc", color);
        if (mv.ult) {
          // Frappe Stellaire : écran assombri, l'énergie converge, puis un rayon géant
          cbBanner(`🌟 <b style="color:#ffd166">FRAPPE STELLAIRE</b> de ${escapeHTML(inf.card.dex.name)} !`, side, true);
          cbMood("ult", 1900);
          if (mon) { mon.classList.remove("cb-lunge", "cb-charge", "cb-ultcharge"); void mon.offsetWidth; mon.classList.add("cb-ultcharge"); }
          cbRender(snap);
          await CBFX.ultimate(mv.type, from, to);
          if (mon) mon.classList.remove("cb-ultcharge");
          cbFlash("#ffd166");
          cbShake(true);
          break;
        }
        cbBanner(`${escapeHTML(inf.card.dex.name)} utilise <b style="color:${color}">${escapeHTML(mv.name)}</b> !`, side);
        const heavy = e.move >= 1;
        if (heavy) {
          // Grosse attaque : l'énergie de l'élément se concentre d'abord sur le Pokémon
          cbMood(mv.type, 1300);
          if (mon) { mon.classList.remove("cb-lunge", "cb-charge"); void mon.offsetWidth; mon.classList.add("cb-charge"); setTimeout(() => mon.classList.remove("cb-charge"), 900 / cbSpeed); }
          await CBFX.charge(mv.type, from, 460);
          cbFlash(color);
        } else {
          if (mon) { mon.classList.remove("cb-lunge", "cb-charge"); void mon.offsetWidth; mon.classList.add("cb-lunge"); setTimeout(() => mon.classList.remove("cb-lunge"), 500 / cbSpeed); }
          await cbWait(120);
        }
        await CBFX.attack(mv.type, cbSpotRect(side, e.idx, snap), to, heavy);
        break;
      }
      case "damage": {
        const r = cbSpotRect(side, e.idx, snap);
        const isActive = snap[side].active === e.idx;
        const el = isActive ? cbEl(`.cb-spot[data-side="${side}"] .cb-mon`) : cbEl(`.cb-bslot[data-side="${side}"][data-idx="${e.idx}"]`);
        if (el) { el.classList.remove("cb-hit"); void el.offsetWidth; el.classList.add("cb-hit"); }
        const color = e.tick === "psn" ? "#b866e8" : e.tick === "brn" ? "#ff7a3d" : e.type ? TYPE_COLORS[e.type] : "#ffffff";
        if (el) el.style.setProperty("--hc", color);
        if (e.tick) CBFX.status(e.tick, r.x, r.y);
        else if (e.splash) CBFX.impact(e.type || "Sol", r.x, r.y, 0.6);
        else if (e.self) CBFX.status("conf", r.x, r.y);
        else CBFX.impact(e.type || "Normal", r.x, r.y, e.ult ? 2.2 : e.crit ? 2 : e.heavy ? 1.5 : 1);
        if (e.crit) {
          cbFlash("#ffffff");
          cbShake(true);
          cbZoom();
          cbBanner('<b class="cb-crit-txt">COUP CRITIQUE !</b>', null, true);
        } else if (e.big || e.heavy) cbShake(e.big);
        if (e.type === "Psy" && el && !e.splash) { el.classList.remove("cb-psywave"); void el.offsetWidth; el.classList.add("cb-psywave"); }
        if (e.type === "Glace" && el && !e.splash) { el.classList.remove("cb-frozen"); void el.offsetWidth; el.classList.add("cb-frozen"); }
        cbRender(snap);
        let label = `-${e.amount}`;
        let cls = "is-dmg" + (e.crit ? " is-crit" : "");
        if (e.mult > 1.01) { label += '<small>Super efficace !</small>'; cls += " is-super"; }
        else if (e.mult < 0.99) { label += '<small>Peu efficace…</small>'; cls += " is-weak"; }
        if (e.tick) label += `<small>${e.tick === "psn" ? "Poison" : "Brûlure"}</small>`;
        else if (e.sky && !e.splash) label += "<small>Ciel du jour</small>";
        if (e.self) label += "<small>Confusion</small>";
        cbFloatText(side, e.idx, snap, label, cls);
        await cbWait(e.splash ? 250 : 650);
        break;
      }
      case "heal": {
        cbRender(snap);
        const r = cbSpotRect(side, e.idx, snap);
        CBFX.heal(r.x, r.y);
        cbFloatText(side, e.idx, snap, `+${e.amount}`, "is-heal");
        await cbWait(550);
        break;
      }
      case "status": {
        cbRender(snap);
        const st = e.status === "cure" ? { icon: "💠", label: "Soigné" } : STATUS_LABELS[e.status];
        const rs = cbSpotRect(side, e.idx, snap);
        CBFX.status(e.status, rs.x, rs.y);
        cbFloatText(side, e.idx, snap, `${st.icon} ${st.label}`, `is-status st-${e.status}`);
        await cbWait(600);
        break;
      }
      case "discard":
        cbRender(snap);
        cbFloatText(side, e.idx, snap, "-1 ✦", "is-discard");
        await cbWait(450);
        break;
      case "text": {
        const r = cbSpotRect(side, snap[side].active, snap);
        cbFx(e.text, r.x, r.y - r.h * 0.5, "cb-float is-status", 1300);
        await cbWait(650);
        break;
      }
      case "ko": {
        const isActive = cb && snap[side].active === e.idx;
        const el = isActive ? cbEl(`.cb-spot[data-side="${side}"] .cb-mon`) : cbEl(`.cb-bslot[data-side="${side}"][data-idx="${e.idx}"]`);
        const r = cbSpotRect(side, e.idx, snap);
        if (el) el.classList.add("cb-ko");
        CBFX.ko(r.x, r.y, cbInfo(snap[side].mons[e.idx]).color);
        cbFlash("#ffffff");
        cbShake(true);
        cbBanner(`${escapeHTML(cbInfo(snap[side].mons[e.idx]).card.dex.name)} est K.O. !`, side, true);
        await cbWait(1000);
        cbRender(snap);
        break;
      }
      case "eclat": {
        const ec = cbEl(`.cb-eclats[data-side="${side}"]`);
        const field = cbEl(".cb-field").getBoundingClientRect();
        if (ec) {
          const r = ec.getBoundingClientRect();
          await cbProjectile({ x: field.width / 2, y: field.height / 2 }, { x: r.left + r.width / 2 - field.left, y: r.top + r.height / 2 - field.top }, "#ffd166", true);
        }
        cbRender(snap);
        if (ec) { ec.classList.remove("cb-pop"); void ec.offsetWidth; ec.classList.add("cb-pop"); }
        await cbWait(400);
        break;
      }
      case "switch": {
        if (e.reason !== "ko") {
          const mon = cbEl(`.cb-spot[data-side="${side}"] .cb-mon`);
          if (mon) mon.classList.add("cb-leave");
          await cbWait(380);
        }
        cbRender(snap);
        const m = snap[side].mons[e.idx];
        const name = escapeHTML(cbInfo(m).card.dex.name);
        cbBanner(side === "me" ? `En avant, ${name} !` : `${escapeHTML(cbOppName())} envoie ${name} !`, side);
        await cbWait(700);
        break;
      }
      case "ultready": {
        cbRender(snap);
        const g = cbEl(`.cb-gauge[data-side="${side}"]`);
        if (g) { g.classList.remove("cb-pop"); void g.offsetWidth; g.classList.add("cb-pop"); }
        cbBanner(side === "me" ? "🌟 Jauge Stellaire pleine : Frappe Stellaire prête !" : "🌟 La Jauge Stellaire adverse est pleine !", side);
        await cbWait(side === "me" ? 800 : 500);
        break;
      }
      case "over":
        await cbWait(300);
        break;
      default:
        break;
    }
  }
}


// ---------- « Comment jouer » ----------
const CB_RULES_SEEN = "stellaire_tcg_combat_regles_vues";

function cbShowRules() {
  const layer = cbEl(".cb-layer");
  if (!layer) return;
  try { localStorage.setItem(CB_RULES_SEEN, "1"); } catch (e) {}
  const items = Object.values(ITEM_DEFS).map(it => `<li><span>${it.icon}</span><div><b>${escapeHTML(it.name)}</b><p>${escapeHTML(it.text)}</p></div></li>`).join("");
  const sts = [
    ["☠", "Poison", "perd 10 % de ses PV à chaque tour"],
    ["🔥", "Brûlure", "perd des PV pendant 3 tours"],
    ["⚡", "Paralysie", "ne peut ni attaquer ni battre en retraite au prochain tour"],
    ["💫", "Confusion", "pile ou face à chaque attaque (face : il se blesse)"],
    ["❄", "Givre", "sa prochaine attaque fait 40 % de dégâts en moins"],
    ["🛡", "Protégé", "subit 40 % de dégâts en moins"],
    ["💨", "Esquive", "évite la prochaine attaque"]
  ].map(([i, n, t]) => `<li><span>${i}</span><div><b>${n}</b><p>${t}</p></div></li>`).join("");
  const prev = layer.innerHTML;
  const wrap = document.createElement("div");
  wrap.className = "cb-panel cb-rules-sheet";
  wrap.innerHTML = `
    <h3>Comment jouer</h3>
    <section class="cb-rule-goal"><b>🏆 But :</b> mets <b>3 Pokémon adverses K.O.</b> Chaque K.O. te donne 1 Éclat ✦ (en haut de l'écran).</section>
    <section>
      <h4>Ton tour, en 3 étapes</h4>
      <ol class="cb-rule-steps">
        <li><b>Pose ton Astre ✦</b> (1 par tour) sur ton Pokémon du terrain ou du banc. Les Astres restent posés.</li>
        <li><b>Objets et retraite</b> (facultatif) : tu pioches 1 objet par tour. La retraite échange ton Pokémon avec un du banc (elle coûte parfois des Astres).</li>
        <li><b>Attaque</b> : il faut assez d'Astres sur ton Pokémon. Attaquer termine ton tour. Pas envie ? Touche « Passer ».</li>
      </ol>
    </section>
    <section>
      <h4>Les 2 attaques</h4>
      <p>La <b>petite</b> coûte 1 Astre. La <b>grosse</b> coûte 2 ou 3 Astres et a un effet en plus (écrit sur le bouton). Le chiffre à droite = les dégâts prévus.</p>
      <p><b class="up">Super efficace</b> : le type de l'attaque est fort contre la cible (plus de dégâts). <b class="down">Peu efficace</b> : l'inverse.</p>
    </section>
    <section>
      <h4>🌟 Jauge Stellaire</h4>
      <p>Elle se remplit quand ton Pokémon frappe et surtout quand il encaisse des coups. Pleine, elle débloque la <b>Frappe Stellaire</b> : gratuite (0 Astre), très puissante et jamais « peu efficace ». Garde-la pour finir un Pokémon ou retourner un combat !</p>
    </section>
    <section>
      <h4>☀️ Ciel du jour</h4>
      <p>Chaque jour, un type est à l'honneur : ses attaques font <b>+20 %</b> de dégâts, pour toi comme pour les dresseurs. Il est affiché en haut du combat.</p>
    </section>
    <section><h4>Objets</h4><ul class="cb-rule-list">${items}</ul></section>
    <section><h4>Effets</h4><ul class="cb-rule-list">${sts}</ul></section>
    <section><p>💡 Touche un Pokémon (terrain ou banc) pour voir sa fiche complète. Les cartes améliorées (niveau) sont plus fortes en combat.</p></section>
    <section><h4>Fiche des attaques</h4><p>Touche ton Pokémon pour voir l'effet de ses attaques et ses statistiques.</p></section>
    <button type="button" class="btn-secondary btn-block" data-act="speed">Animations : ${cbSpeed === 2 ? "rapides ⏩" : "normales ▶"}</button>
    <button type="button" class="btn-primary btn-block" data-act="rules-close">J'ai compris</button>`;
  wrap.dataset.prev = "1";
  layer.innerHTML = "";
  layer.appendChild(wrap);
  wrap.querySelector('[data-act="rules-close"]').addEventListener("click", e => {
    e.stopPropagation();
    layer.innerHTML = prev;
  });
}

// ---------- Écrans : intro, choix, fin, fiche ----------
function cbShowIntro() {
  const opp = cbOpp();
  const layer = cbEl(".cb-layer");
  const mons = cb.me.mons.map((m, i) => {
    const inf = cbInfo(m);
    return `<button type="button" class="cb-pick" data-act="starter" data-idx="${i}" style="--tc:${inf.color}">
      ${monSprite(m)}
      <strong>${escapeHTML(inf.card.dex.name)}</strong>
      <span>${inf.maxHp} PV • N.${m.lvl}</span>
      <span class="cb-pick-types">${[inf.card.dex.type1, inf.card.dex.type2].filter(Boolean).map(t => `<b style="--tc:${TYPE_COLORS[t]}">${escapeHTML(t)}</b>`).join("")}</span>
    </button>`;
  }).join("");
  const foePreview = cb.foe.mons.map(m => `<span style="--tc:${cbInfo(m).color}">${monSprite(m)}</span>`).join("");
  layer.innerHTML = `
    <div class="cb-panel cb-intro">
      <div class="cb-vs">
        <span class="cb-vs-trainer">${opp.noImg ? opp.emoji : `<img src="img/arene/${opp.id}.webp" alt="" onerror="this.replaceWith('${opp.emoji}')" />`}</span>
        <div><small>${opp.training ? "Combat d'entraînement" : "Défi de l'Arène"}</small><strong>${escapeHTML(cbOppName())}</strong><span>Récompense : ${escapeHTML(opp.rewardText)}</span></div>
      </div>
      ${cb.sky ? `<div class="cb-intro-sky" style="--tc:${TYPE_COLORS[cb.sky] || "#ffd166"}">${typeEmoji(cb.sky)} <b>${escapeHTML(ARENA_SKIES[cb.sky])}</b> : attaques ${escapeHTML(cb.sky)} +20 %</div>` : ""}
      <div class="cb-foe-preview">${foePreview}</div>
      <h3>Choisis ton Pokémon de départ</h3>
      <p class="cb-rules">Pose 1 <b>Astre ✦</b> par tour pour charger tes attaques, utilise tes <b>objets</b>, et mets <b>3 Pokémon K.O.</b> pour gagner.</p>
      <button type="button" class="cb-rules-btn" data-act="rules">📖 Comment jouer ?</button>
      <div class="cb-pick-grid">${mons}</div>
    </div>`;
  // Première fois : on explique les règles avant de choisir
  let seen = false;
  try { seen = localStorage.getItem(CB_RULES_SEEN) === "1"; } catch (e) {}
  if (!seen) cbShowRules();
}

function cbPickStarter(idx) {
  if (!cb || cb.phase !== "setup" || !cb.me.mons[idx]) return;
  cbEl(".cb-layer").innerHTML = "";
  cbDo(ev => chooseStarter(cb, idx, ev));
}

function cbShowReplace() {
  const layer = cbEl(".cb-layer");
  const opts = cbBenchIdx(cb, "me").map(i => {
    const m = cb.me.mons[i];
    const inf = cbInfo(m);
    return `<button type="button" class="cb-pick" data-act="replace" data-idx="${i}" style="--tc:${inf.color}">
      ${monSprite(m)}<strong>${escapeHTML(inf.card.dex.name)}</strong><span>${m.hp} / ${inf.maxHp} PV${m.astres ? ` • ✦${m.astres}` : ""}</span></button>`;
  }).join("");
  layer.innerHTML = `<div class="cb-panel cb-replace"><h3>Ton Pokémon est K.O. !</h3><p class="cb-rules">Choisis qui entre sur le terrain.</p><div class="cb-pick-grid">${opts}</div></div>`;
}

function cbPickReplacement(idx) {
  if (!cb || cb.phase !== "choose") return;
  cbEl(".cb-layer").innerHTML = "";
  cbDo(ev => chooseNewActive(cb, idx, ev));
}

function cbShowMonSheet(side, idx) {
  const s = cb[side];
  const m = s.mons[idx];
  if (!m) return;
  const inf = cbInfo(m);
  const layer = cbEl(".cb-layer");
  const card = buildCardElement(inf.card, { noClick: true, level: m.lvl, eager: true, ownedCount: side === "me" ? state.collection[m.key] || 1 : 1 });
  const moves = inf.moves.map(mv => `<li style="--tc:${TYPE_COLORS[mv.type]}"><span class="cb-move-cost">${"<i class='on'></i>".repeat(mv.cost)}</span><div><strong>${escapeHTML(mv.name)}</strong> <small>${escapeHTML(mv.type)}</small>${mv.text ? `<p>${escapeHTML(mv.text)}</p>` : ""}</div></li>`).join("");
  const wrap = document.createElement("div");
  wrap.className = "cb-panel cb-sheet";
  wrap.innerHTML = `
    <div class="cb-sheet-card"></div>
    <div class="cb-sheet-info">
      <div class="cb-sheet-hp"><b>${m.hp}</b> / ${inf.maxHp} PV • ✦ ${m.astres} Astre${m.astres > 1 ? "s" : ""} • Retraite : ${inf.retreat ? "✦".repeat(inf.retreat) : "gratuite"}</div>
      <div class="cb-sts">${statusBadges(m)}</div>
      <ul class="cb-sheet-moves">${moves}</ul>
      <button type="button" class="btn-secondary btn-block" data-act="sheet-close">Fermer</button>
    </div>`;
  wrap.querySelector(".cb-sheet-card").appendChild(card);
  layer.innerHTML = "";
  layer.appendChild(wrap);
  wrap.addEventListener("click", e => { if (e.target === wrap) layer.innerHTML = ""; });
}

async function cbAskQuit() {
  if (!cb) return;
  if (cb.phase === "over") return;
  const msg = cbOpp().training ? "Arrêter l'entraînement ?" : "Abandonner le combat ? Il comptera comme une défaite (ton essai du jour est utilisé).";
  const ok = await askConfirm(msg, { confirmLabel: cbOpp().training ? "Arrêter" : "Abandonner", danger: true });
  if (!ok || !cb || cb.phase === "over") return;
  cbMode = null;
  const ev = [];
  endBattle(cb, "foe", ev, "quit");
  saveBattleProgress(cb);
  cbEl(".cb-layer").innerHTML = "";
  cbShowEnd();
}

function cbShowEnd() {
  if (!cb) return;
  const win = cb.winner === "me";
  let rewardHTML = "";
  if (!cb.rewarded) {
    cb.rewarded = true;
    clearBattleProgress();
    const res = cbOnFinish ? cbOnFinish(cb) : null;
    cb.rewardResult = res;
  }
  const res = cb.rewardResult || {};
  const opp = cbOpp();
  if (win && !opp.training) {
    rewardHTML = `<div class="cb-reward"><span>Récompense</span><strong>${escapeHTML(opp.rewardText)}</strong>${res.perfect ? `<em class="cb-perfect">💎 Victoire parfaite : +${PERFECT_BONUS} pièces</em>` : ""}${res.bonusCard ? `<em>Carte gagnée : ${escapeHTML(res.bonusCard.dex.name)} ✨ (${escapeHTML(res.bonusCard.rarity)})</em>` : ""}</div>`;
  }
  // Bilan : dégâts, K.O. et meilleur Pokémon de chaque camp
  const st = cb.stat || { me: { dmg: 0, ko: 0, best: {} }, foe: { dmg: 0, ko: 0, best: {} } };
  const mvpOf = side => {
    let bi = -1, bv = 0;
    for (const [k, v] of Object.entries(st[side].best || {})) if (v > bv) { bv = v; bi = Number(k); }
    const m = cb[side].mons[bi];
    return m ? { m, v: bv } : null;
  };
  const mvp = mvpOf("me");
  const statsHTML = `
    <div class="cb-end-stats">
      <div><b>${formatNumber(st.me.dmg)}</b><span>dégâts infligés</span></div>
      <div><b>${formatNumber(st.foe.dmg)}</b><span>dégâts reçus</span></div>
      <div><b>${cb.me.mons.filter(m => !m.ko).length} / ${cb.me.mons.length}</b><span>Pokémon debout</span></div>
    </div>
    ${mvp ? `<div class="cb-mvp" style="--tc:${cbInfo(mvp.m).color}">${monSprite(mvp.m)}<div><small>⭐ Meilleur Pokémon</small><strong>${escapeHTML(cbInfo(mvp.m).card.dex.name)}</strong><span>${formatNumber(mvp.v)} dégâts</span></div></div>` : ""}`;
  const reason = cb.winnerReason;
  const loseTxt = reason === "quit" ? (opp.training ? "Entraînement arrêté." : "Tu as abandonné le combat.")
    : opp.training ? "Pas grave, c'était pour s'entraîner : change ton équipe et recommence !"
    : "Améliore tes cartes et joue avec les types pour prendre ta revanche demain !";
  const layer = cbEl(".cb-layer");
  layer.innerHTML = `
    <div class="cb-panel cb-end ${win ? "is-win" : "is-lose"}">
      <div class="cb-end-rays" aria-hidden="true"></div>
      <div class="cb-end-title">${win ? "Victoire !" : "Défaite"}</div>
      <div class="cb-end-score"><span>${cb.me.eclats}</span> ✦ <span>${cb.foe.eclats}</span></div>
      <p>${win ? `Tu as battu ${escapeHTML(cbOppName())} !` : loseTxt}</p>
      ${rewardHTML}
      ${statsHTML}
      ${opp.training ? '<button type="button" class="btn-secondary btn-block" data-act="again">🎯 Rejouer</button>' : ""}
      <button type="button" class="btn-primary btn-block" data-act="close">Continuer</button>
    </div>`;
  if (win && !cbReduced()) {
    const field = cbEl(".cb-field").getBoundingClientRect();
    const colors = ["#ffd166", "#ff5fa8", "#4fd8ff", "#36e0a0", "#8f7cff"];
    for (let i = 0; i < 5; i++) setTimeout(() => cbBurst(field.width * (0.2 + Math.random() * 0.6), field.height * (0.2 + Math.random() * 0.5), colors[i], 22, 120), i * 220);
  }
}

function cbClose() {
  closeCombatScreen();
  renderAll();
}
