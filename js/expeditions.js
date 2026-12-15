// ============================================================
// Stellaire TCG — Expéditions
// Tu envoies 3 Pokémon dans un lieu pour 1, 4 ou 8 heures. Ils combattent
// tout seuls et reviennent avec des pièces, des boosters, parfois une Méga.
// 3 expéditions en même temps au plus, une par lieu.
// Le résultat est tiré au retour, mais toujours le même pour une expédition
// donnée (recharger la page ne change rien).
// ============================================================

const EXP_MAX = 3;
const EXP_DURATIONS = [1, 4, 8];             // heures
const EXP_FIGHTS = { 1: 2, 4: 4, 8: 6 };     // combats pendant l'expédition
const EXP_COINS = { 1: 40, 4: 130, 8: 230 }; // pièces si tout est gagné (avant le bonus du lieu)
const EXP_MEGA = { 1: 0, 4: 0.02, 8: 0.04 }; // chance de ramener une Méga
const EXP_RUINS_CARDS = 150;                 // cartes à avoir pour ouvrir les Ruines

// up : types avantagés dans ce lieu · down : type désavantagé · req : puissance conseillée (3 Pokémon)
//  pos : place sur la carte (% de la largeur, % de la hauteur)
const EXP_PLACES = [
  { id: "foret", name: "Forêt de Jade", col: "#3ccf8e", up: ["Feu", "Vol"], down: "Eau", req: 110, pos: [24, 12] },
  { id: "grotte", name: "Grotte Azurée", col: "#4ea8ff", up: ["Plante", "Combat"], down: "Feu", req: 150, pos: [70, 30] },
  { id: "volcan", name: "Volcan Pourpre", col: "#ff7a3d", up: ["Eau", "Sol"], down: "Plante", req: 190, pos: [27, 50] },
  { id: "pic", name: "Pic Céleste", col: "#9db4ff", up: ["Roche", "Électrik"], down: "Sol", req: 230, pos: [70, 68] },
  { id: "ruines", name: "Ruines Oubliées", col: "#b8a6ff", up: ["Spectre", "Ténèbres"], down: "Psy", req: 270, pos: [30, 87], cards: EXP_RUINS_CARDS }
];
const expPlace = id => EXP_PLACES.find(p => p.id === id);
const expImg = p => `img/lieux/${p.id}.webp`;
const expList = () => (Array.isArray(state.expeditions) ? state.expeditions : (state.expeditions = []));
const expOf = id => expList().find(e => e.place === id);
const expEnd = e => e.start + e.dur * 3600000;
const expIsReady = e => Date.now() >= expEnd(e);
const expReadyCount = () => expList().filter(expIsReady).length;
const expBusyKeys = () => expList().flatMap(e => e.keys);
const expLocked = p => !!p.cards && Object.keys(state.collection).length < p.cards;

function expFmt(ms) {
  const min = Math.max(0, Math.ceil(ms / 60000));
  if (min >= 60) { const h = Math.floor(min / 60), m = min % 60; return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; }
  return min > 0 ? `${min} min` : "moins d'1 min";
}

// Force d'une équipe dans un lieu : puissance des cartes ± 15 % par type avantagé / désavantagé
function expPower(keys, p) {
  return Math.round(keys.map(cardKeyToCard).filter(Boolean).reduce((sum, c) => {
    const types = [c.dex.type1, c.dex.type2].filter(Boolean);
    const k = 1 + (types.some(t => p.up.includes(t)) ? 0.15 : 0) - (types.includes(p.down) ? 0.15 : 0);
    return sum + getCardPower(c) * k;
  }, 0));
}

const expPlaceMult = p => 1 + EXP_PLACES.indexOf(p) * 0.15;
const expWinChance = (power, p) => Math.max(0.1, Math.min(0.95, 0.5 + (power / p.req - 1) * 1.2));

// Ce que l'expédition rapporte (toujours le même tirage pour une même expédition)
function expResult(e) {
  const p = expPlace(e.place);
  const rand = seededRandom(`exp:${e.start}:${e.place}:${e.keys.join(",")}`);
  const n = EXP_FIGHTS[e.dur] || 2;
  const chance = expWinChance(e.power || expPower(e.keys, p), p);
  const fights = Array.from({ length: n }, () => rand() < chance);
  const wins = fights.filter(Boolean).length;
  const coins = Math.round(EXP_COINS[e.dur] * expPlaceMult(p) * (0.4 + 0.6 * wins / n) * (0.9 + rand() * 0.2));
  let boosters = 0;
  if (e.dur === 1) boosters = wins === n && rand() < 0.3 ? 1 : 0;
  else if (e.dur === 4) boosters = wins >= 3 ? 1 : 0;
  else boosters = (wins >= 4 ? 1 : 0) + (wins >= 6 ? 1 : 0);
  let mega = null;
  const megaChance = (EXP_MEGA[e.dur] || 0) * (p.id === "ruines" ? 2 : 1);
  if (wins >= n / 2 && rand() < megaChance) mega = MEGA_CARDS[Math.floor(rand() * MEGA_CARDS.length)];
  return { fights, wins, coins, boosters, mega };
}

// Ce qu'on peut espérer (affiché avant le départ)
function expLoot(p, dur) {
  const lo = Math.round(EXP_COINS[dur] * expPlaceMult(p) * 0.4);
  const hi = Math.round(EXP_COINS[dur] * expPlaceMult(p));
  const boosters = dur === 1 ? "0–1" : dur === 4 ? "0–1" : "0–2";
  const mega = Math.round((EXP_MEGA[dur] || 0) * (p.id === "ruines" ? 2 : 1) * 100);
  return { coins: `${lo}–${hi}`, boosters, mega };
}

// ---- État de l'écran ----
let expSel = null;   // lieu ouvert (null = la carte)
let expDur = 4;
let expTeam = [];    // 3 clés de cartes

function expBestTeam(p) {
  const busy = new Set(expBusyKeys());
  return Object.keys(state.collection)
    .filter(k => state.collection[k] > 0 && !busy.has(k))
    .map(k => ({ k, v: expPower([k], p) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 3).map(x => x.k);
}

function expOpen(id) {
  const p = expPlace(id);
  if (!p || expLocked(p)) return;
  const e = expOf(id);
  if (e && expIsReady(e)) return expClaim(id);
  expSel = id;
  if (!e) expTeam = expBestTeam(p);
  // Le bouton « retour » du haut ramène à la carte
  ecReturnTo = { tab: "expeditions", to: "expeditions", label: "Expéditions" };
  updateSegBars();
  renderExpeditions();
}

function expSend() {
  const p = expPlace(expSel);
  const keys = expTeam.filter(k => (state.collection[k] || 0) > 0);
  if (!p || !keys.length || expOf(p.id) || expList().length >= EXP_MAX) return;
  expList().push({ place: p.id, dur: expDur, keys, start: Date.now(), power: expPower(keys, p) });
  saveState();
  switchTab("expeditions");
  showToast(`Équipe partie : ${p.name}`);
}

function expClaim(id) {
  const list = expList();
  const i = list.findIndex(e => e.place === id);
  if (i < 0 || !expIsReady(list[i])) return;
  const e = list[i];
  const p = expPlace(id);
  const r = expResult(e);
  // Récompenses données tout de suite, l'expédition est retirée
  state.coins += r.coins;
  state.boosters += r.boosters;
  if (r.mega) addMegaToCollection(r.mega.code);
  list.splice(i, 1);
  saveState();
  renderStats();
  const rewards = [{ icon: FT_ICONS.coin, value: `+${r.coins}`, label: "pièces" }];
  if (r.boosters) rewards.push({ icon: FT_ICONS.booster, value: `+${r.boosters}`, label: r.boosters > 1 ? "boosters" : "booster" });
  const dots = r.fights.map(ok => `<span class="ex-fd ${ok ? "is-win" : "is-loss"}">${ok ? FT_ICONS.check : FT_ICONS.cross}</span>`).join("<i></i>");
  const team = e.keys.map(cardKeyToCard).filter(Boolean).map(c => `<div class="ft-card">${ftCardHTML({ card: c, lvl: getCardLevel(c.key) })}</div>`).join("");
  const mega = r.mega ? `<div class="ex-mega"><img src="${megaThumb(r.mega)}" alt="" /><div><small>Trouvée en chemin</small><b>Méga-${escapeHTML(r.mega.nom)}</b></div></div>` : "";
  ftShowResult({
    big: r.wins ? "De retour !" : "Rentrés bredouilles",
    tone: r.wins ? "win" : "lose",
    bg: expImg(p),
    pills: `<div class="ex-fights">${dots}</div>`,
    hero: `<div class="ex-team">${team}</div>`,
    rewards,
    extra: mega,
    button: { label: "Récupérer", fn: () => { if (isTabActive("expeditions")) renderExpeditions(); } }
  });
}

// ---- Écran ----
function renderExpeditions() {
  const root = document.getElementById("exRoot");
  if (!root) return;
  const p = expSel && expPlace(expSel);
  if (p) renderExpPlace(root, p);
  else renderExpMap(root);
  jFit(root);
}

function renderExpMap(root) {
  const list = expList();
  const path = EXP_PLACES.map((p, i) => `${i ? "L" : "M"}${p.pos[0]} ${p.pos[1]}`).join(" ");
  const nodes = EXP_PLACES.map(p => {
    const e = expOf(p.id);
    const locked = expLocked(p);
    let tag = "";
    if (locked) tag = `<span class="ex-tag is-lock">${FT_ICONS.lock}${p.cards} cartes</span>`;
    else if (e && expIsReady(e)) tag = `<span class="ex-tag is-ready">${FT_ICONS.check}Prête</span>`;
    else if (e) tag = `<span class="ex-tag">${FT_ICONS.timer}<span data-end="${expEnd(e)}">${expFmt(expEnd(e) - Date.now())}</span></span>`;
    const ready = e && expIsReady(e);
    return `<button type="button" class="ex-node${locked ? " is-locked" : ""}${ready ? " is-ready" : ""}${e && !ready ? " is-away" : ""}" data-place="${p.id}" style="left:${p.pos[0]}%;top:${p.pos[1]}%;--pc:${p.col}" ${locked ? "disabled" : ""}>
      <span class="ex-ring"><img src="${expImg(p)}" alt="" /></span><b>${escapeHTML(p.name)}</b>${tag}</button>`;
  }).join("");
  root.innerHTML = `
    <div class="j-head"><h1 class="j-title">Expéditions</h1><span class="j-pill">${list.length} / ${EXP_MAX}</span></div>
    <div class="ex-map">
      <svg class="ex-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" /></svg>
      ${nodes}
    </div>`;
}

function renderExpPlace(root, p) {
  const e = expOf(p.id);
  const keys = e ? e.keys : expTeam;
  const chips = p.up.map(t => `<span class="j-pill"><i class="ex-dot" style="background:${TYPE_COLORS[t]}"></i>${t} ▲</span>`).join("")
    + `<span class="j-pill is-dim"><i class="ex-dot" style="background:${TYPE_COLORS[p.down]}"></i>${p.down} ▼</span>`;
  const slots = [0, 1, 2].map(i => {
    const c = keys[i] && cardKeyToCard(keys[i]);
    return `<button type="button" class="ex-slot" data-slot="${i}" ${e ? "disabled" : ""} aria-label="Place ${i + 1}">${c ? `<div class="ar-card">${arCard(c, getCardLevel(c.key))}</div>` : `<div class="ar-card ar-empty">${FT_ICONS.plus}</div>`}</button>`;
  }).join("");
  let body;
  if (e) {
    const left = expEnd(e) - Date.now();
    const pct = Math.min(100, Math.round((1 - left / (e.dur * 3600000)) * 100));
    body = `
      <div class="ex-team-row">${slots}</div>
      <div class="ex-progress"><i><s style="width:${pct}%"></s></i></div>
      <div class="j-acts"><button type="button" class="j-btn is-off" disabled>${FT_ICONS.timer}<span data-end="${expEnd(e)}">${expFmt(left)}</span></button></div>`;
  } else {
    const loot = expLoot(p, expDur);
    const power = expPower(keys, p);
    const max = p.req * 1.6;
    const full = expList().length >= EXP_MAX;
    body = `
      <div class="ex-durs" role="group" aria-label="Durée">${EXP_DURATIONS.map(d => `<button type="button" data-dur="${d}" class="${d === expDur ? "is-on" : ""}">${d} h</button>`).join("")}</div>
      <div class="ex-loot">
        <div>${FT_ICONS.coin}<b>${loot.coins}</b></div>
        <div>${FT_ICONS.booster}<b>${loot.boosters}</b></div>
        <div class="${loot.mega ? "" : "is-dim"}"><span class="ex-bolt">${FT_ICONS.bolt}</span><b>Méga</b><small>${loot.mega} %</small></div>
      </div>
      <div class="ex-team-row">${slots}</div>
      <div class="ex-power${power >= p.req ? " is-ok" : ""}" aria-label="Force de l'équipe : ${power}, conseillé ${p.req}"><span class="ex-bolt">${FT_ICONS.bolt}</span><i><s style="width:${Math.min(100, power / max * 100)}%"></s><u style="left:${p.req / max * 100}%"></u></i><b>${power}</b></div>
      <div class="j-acts"><button type="button" class="j-btn" id="exSend" ${!keys.length || full ? "disabled" : ""}>${full ? "3 expéditions en cours" : `Envoyer · ${expDur} h`}</button></div>`;
  }
  root.innerHTML = `
    <div class="ex-banner" style="--pc:${p.col}"><img src="${expImg(p)}" alt="" /><div class="ex-banner-txt"><h1 class="j-title">${escapeHTML(p.name)}</h1><div class="ex-chips">${chips}</div></div></div>
    ${body}`;
}

function expPickFor(i) {
  const p = expPlace(expSel);
  openCardPicker({
    title: `${p.name} · place ${i + 1}`,
    exclude: expBusyKeys().concat(expTeam.filter((k, j) => j !== i)),
    sortByPower: true,
    onPick: key => {
      const t = expTeam.slice();
      t[i] = key;
      expTeam = t.filter(Boolean);
      renderExpeditions();
    }
  });
}

// Les minutes qui restent (appelé chaque seconde par main.js)
function expTick() {
  let ready = false;
  document.querySelectorAll("#exRoot [data-end]").forEach(el => {
    const left = Number(el.dataset.end) - Date.now();
    if (left <= 0) ready = true;
    el.textContent = expFmt(left);
  });
  if (ready) { renderExpeditions(); updateNavDots(); }
}

document.getElementById("exRoot").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.dataset.place) return expOpen(b.dataset.place);
  if (b.dataset.dur) { expDur = Number(b.dataset.dur); return renderExpeditions(); }
  if (b.dataset.slot != null) return expPickFor(Number(b.dataset.slot));
  if (b.id === "exSend") expSend();
});
