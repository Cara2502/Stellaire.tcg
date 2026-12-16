// ============================================================
// Stellaire TCG — Combat automatique (Arène et Tour)
// Le combat se calcule d'un coup (simulateFight), puis l'écran le rejoue
// à la vitesse choisie (×1, ×2, ×4) ou saute directement au résultat.
// 3 Pokémon contre 3 : le premier de chaque équipe se bat, le suivant
// entre quand il tombe K.O. Les types comptent (Eau bat Feu…).
// ============================================================

// Couleur de chaque type (aussi utilisée par les cartes)
const TYPE_COLORS = {
  "Normal": "#c9c2a6", "Feu": "#ff7a3d", "Eau": "#4ea8ff", "Plante": "#52d67a",
  "Électrik": "#ffd93d", "Glace": "#8ce8ff", "Combat": "#e0573b", "Poison": "#b866e8",
  "Sol": "#e0b25c", "Vol": "#9db4ff", "Psy": "#ff6fb0", "Insecte": "#a8d13c",
  "Roche": "#c4a76a", "Spectre": "#8a72d8", "Dragon": "#7a6bff", "Ténèbres": "#8a7363",
  "Acier": "#a9c0d6", "Fée": "#ff9ee0"
};

// Noms d'attaques (inventés) : [petite attaque, grosse attaque] par type
const FIGHT_MOVES = {
  "Feu": ["Braise vive", "Brasier stellaire"], "Eau": ["Jet d'écume", "Raz-de-marée"],
  "Plante": ["Fouet de lierre", "Floraison"], "Électrik": ["Décharge", "Foudre stellaire"],
  "Glace": ["Grêlon", "Bise polaire"], "Combat": ["Coup de paume", "Poing météore"],
  "Poison": ["Aiguillon", "Nuage toxique"], "Sol": ["Jet de sable", "Grande faille"],
  "Vol": ["Bourrasque", "Piqué céleste"], "Psy": ["Onde mentale", "Distorsion"],
  "Insecte": ["Piqûre", "Essaim"], "Roche": ["Jet de pierres", "Éboulis"],
  "Spectre": ["Ombre furtive", "Hantise"], "Dragon": ["Souffle draconique", "Comète draconique"],
  "Ténèbres": ["Morsure sombre", "Nuit noire"], "Acier": ["Griffe d'acier", "Canon d'acier"],
  "Fée": ["Poudre féerique", "Aurore"], "Normal": ["Coup de tête", "Assaut total"]
};

const FIGHT_MAX_ACTIONS = 300; // sécurité : au-delà, la vie restante départage
// Réglages : vie = PV × hp ; chaque coup varie de ±spread ; crit % de coups critiques (× critMul)
const FIGHT_TUNE = { hp: 2, spread: 0.25, crit: 0.1, critMul: 1.6 };

// Efficacité d'une attaque d'un type contre un Pokémon (1,4 fort · 0,75 faible · 0,5 sans effet)
function typeMult(type, dex) {
  const chart = TYPE_CHART[type];
  if (!chart) return 1;
  let m = 1;
  for (const d of [dex.type1, dex.type2].filter(Boolean)) {
    if (chart.strong.indexOf(d) !== -1) m *= 1.4;
    else if (chart.weak.indexOf(d) !== -1) m *= 0.75;
    else if (chart.immune.indexOf(d) !== -1) m *= 0.5;
  }
  return Math.max(0.4, Math.min(2, m));
}

// Meilleure attaque d'un Pokémon contre un autre (le plus efficace de ses deux types)
function bestTypeMult(atkDex, defDex) {
  return Math.max(typeMult(atkDex.type1, defDex), atkDex.type2 ? typeMult(atkDex.type2, defDex) : 0);
}

// Un combattant à partir d'une carte et de son niveau
function makeFightMon(card, lvl, hp) {
  const s = getCardStats(card, lvl);
  const maxHp = Math.max(40, Math.round(s.pv * FIGHT_TUNE.hp));
  return {
    key: card.key || `${card.dex.id}_${card.shiny ? "S" : "N"}`,
    card, lvl, atq: s.atq, def: s.def, vit: s.vit, maxHp,
    hp: hp == null ? maxHp : Math.max(0, Math.min(maxHp, hp)),
    n: 0, ko: 0
  };
}

// Calcule tout le combat. mods = { me: { atk(mon), def, vit }, foe: {...} }
function simulateFight(meMons, foeMons, opts = {}) {
  const rand = opts.rand || Math.random;
  const mods = opts.mods || {};
  const sides = {
    me: meMons.map(m => Object.assign({}, m, { n: 0, ko: 0 })),
    foe: foeMons.map(m => Object.assign({}, m, { n: 0, ko: 0 }))
  };
  const nextAlive = side => sides[side].findIndex(m => m.hp > 0);
  const act = { me: nextAlive("me"), foe: nextAlive("foe") };
  const events = [];
  const atkMod = (side, m) => (mods[side] && mods[side].atk ? mods[side].atk(m) : 1);
  const defMod = side => (mods[side] && mods[side].def) || 1;
  const vitMod = side => (mods[side] && mods[side].vit) || 1;

  let guard = 0;
  while (act.me >= 0 && act.foe >= 0 && guard < FIGHT_MAX_ACTIONS) {
    const a = sides.me[act.me], b = sides.foe[act.foe];
    const sa = a.vit * vitMod("me") * (0.9 + rand() * 0.2);
    const sb = b.vit * vitMod("foe") * (0.9 + rand() * 0.2);
    const order = sa >= sb ? ["me", "foe"] : ["foe", "me"];
    for (const side of order) {
      guard++;
      const other = side === "me" ? "foe" : "me";
      const att = sides[side][act[side]], def = sides[other][act[other]];
      if (!att || !def || att.hp <= 0 || def.hp <= 0) continue;
      att.n++;
      const heavy = att.n % 3 === 0; // une grosse attaque toutes les 3
      const t1 = att.card.dex.type1, t2 = att.card.dex.type2 || t1;
      const type = heavy ? t1 : t2;
      const mult = typeMult(type, def.card.dex);
      const crit = rand() < FIGHT_TUNE.crit;
      const raw = att.atq * (heavy ? 1.6 : 1) * atkMod(side, att) * (100 / (100 + def.def * defMod(other)))
        * mult * (crit ? FIGHT_TUNE.critMul : 1) * (1 - FIGHT_TUNE.spread + rand() * FIGHT_TUNE.spread * 2) * 0.9;
      const dmg = Math.max(1, Math.round(raw));
      def.hp = Math.max(0, def.hp - dmg);
      const names = FIGHT_MOVES[type] || FIGHT_MOVES.Normal;
      events.push({ t: "hit", side, ai: act[side], di: act[other], dmg, mult, crit, heavy, type, move: names[heavy ? 1 : 0], hp: def.hp });
      if (def.hp <= 0) {
        att.ko++;
        events.push({ t: "ko", side: other, i: act[other] });
        act[other] = nextAlive(other);
        if (act[other] < 0) break;
        events.push({ t: "enter", side: other, i: act[other] });
      }
    }
  }
  let winner;
  if (act.foe < 0) winner = "me";
  else if (act.me < 0) winner = "foe";
  else {
    const left = side => sides[side].reduce((s, m) => s + m.hp / m.maxHp, 0);
    winner = left("me") >= left("foe") ? "me" : "foe";
  }
  events.push({ t: "end", winner });
  return { winner, events, me: sides.me, foe: sides.foe };
}

// Chances de gagner (en %), en rejouant le combat plusieurs fois
function fightChance(meMons, foeMons, opts = {}, tries = 40) {
  if (!meMons.length || !foeMons.length) return 0;
  let wins = 0;
  for (let i = 0; i < tries; i++) if (simulateFight(meMons, foeMons, opts).winner === "me") wins++;
  return Math.round((wins / tries) * 100);
}

// « ▲ Fort » / « ▼ Faible » : ce Pokémon face à l'équipe adverse (types seulement)
function matchupTag(dex, foeDexes) {
  if (!foeDexes.length) return 0;
  let score = 0;
  for (const f of foeDexes) score += bestTypeMult(dex, f) / bestTypeMult(f, dex);
  score /= foeDexes.length;
  return score >= 1.15 ? 1 : score <= 0.87 ? -1 : 0;
}

// ============================================================
// Écran de combat (plein écran, ne défile pas)
// ============================================================
let ftPlay = null; // { result, speed, skip, onDone }
const ftReduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function ftOverlay() {
  let el = document.getElementById("fightOverlay");
  if (!el) {
    el = document.createElement("div");
    el.id = "fightOverlay";
    el.className = "ft";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    document.body.appendChild(el);
  }
  return el;
}

function ftOpen() {
  const el = ftOverlay();
  el.classList.add("open");
  document.body.classList.add("no-scroll");
  return el;
}

function ftClose() {
  const el = document.getElementById("fightOverlay");
  if (el) { el.classList.remove("open"); el.innerHTML = ""; }
  document.body.classList.remove("no-scroll");
  ftPlay = null;
}

// Petite carte du jeu (le vrai style des cartes), largeur fixée par le CSS
function ftCardHTML(mon) {
  const wrap = document.createElement("div");
  wrap.appendChild(buildCardElement(mon.card, { noClick: true, eager: true, level: mon.lvl }));
  return wrap.innerHTML;
}

function ftThumb(mon, cls = "") {
  const c = mon.card;
  return `<span class="ft-mini ${cls}" style="--tc:${TYPE_COLORS[c.dex.type1] || "#999"}"><img src="${getSmallSprite(c.dex.id, c.shiny)}" alt="${escapeHTML(c.dex.name)}" loading="lazy" decoding="async" /></span>`;
}

function ftHpHTML(mon) {
  const pct = Math.round((mon.hp / mon.maxHp) * 100);
  return `<div class="ft-hp${pct <= 30 ? " is-low" : ""}"><div class="ft-hp-top"><span>${escapeHTML(mon.card.dex.name)}</span><b>${pct} %</b></div><i><s style="width:${pct}%"></s></i></div>`;
}

// Lance l'écran : rejoue « result » (calculé par simulateFight). onDone(result) à la fin.
function playFight({ title, me, foe, result, direct, onDone }) {
  const el = ftOpen();
  const speed = Number(localStorage.getItem("stellaire_fight_speed")) || 2;
  ftPlay = { result, speed: [1, 2, 4].includes(speed) ? speed : 2, skip: !!direct, onDone, me: me.map(m => Object.assign({}, m)), foe: foe.map(m => Object.assign({}, m)), act: { me: me.findIndex(m => m.hp > 0), foe: foe.findIndex(m => m.hp > 0) } };
  el.innerHTML = `
    <div class="ft-stage">
      <div class="ft-head"><b class="ft-title">${escapeHTML(title)}</b></div>
      <div class="ft-side ft-foe"><div class="ft-row" data-row="foe"></div><div class="ft-bar" data-bar="foe"></div></div>
      <div class="ft-spot ft-spot-foe" data-spot="foe"></div>
      <div class="ft-line" id="ftLine" aria-live="polite"></div>
      <div class="ft-spot ft-spot-me" data-spot="me"></div>
      <div class="ft-side ft-me"><div class="ft-bar" data-bar="me"></div><div class="ft-row" data-row="me"></div></div>
      <div class="ft-ctrl">
        <div class="ft-speed" role="group" aria-label="Vitesse">${[1, 2, 4].map(s => `<button type="button" data-speed="${s}" class="${s === ftPlay.speed ? "is-on" : ""}">×${s}</button>`).join("")}</div>
        <button type="button" class="ft-skip" id="ftSkip" aria-label="Aller au résultat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l9 7-9 7z"/><path d="M19 5v14"/></svg></button>
      </div>
    </div>`;
  el.querySelectorAll("[data-speed]").forEach(b => b.addEventListener("click", () => {
    ftPlay.speed = Number(b.dataset.speed);
    localStorage.setItem("stellaire_fight_speed", String(ftPlay.speed));
    el.querySelectorAll("[data-speed]").forEach(x => x.classList.toggle("is-on", x === b));
  }));
  el.querySelector("#ftSkip").addEventListener("click", () => { if (ftPlay) ftPlay.skip = true; });
  ["me", "foe"].forEach(s => { ftRenderSide(s); ftRenderSpot(s); });
  ftRun();
}

function ftRenderSide(side) {
  const p = ftPlay, el = ftOverlay();
  const row = el.querySelector(`[data-row="${side}"]`);
  const bar = el.querySelector(`[data-bar="${side}"]`);
  if (row) row.innerHTML = p[side].map((m, i) => ftThumb(m, (m.hp <= 0 ? "is-ko" : "") + (i === p.act[side] ? " is-on" : ""))).join("");
  const cur = p[side][p.act[side]] || p[side][p[side].length - 1];
  if (bar && cur) bar.innerHTML = ftHpHTML(cur);
}

function ftRenderSpot(side) {
  const p = ftPlay, el = ftOverlay();
  const spot = el.querySelector(`[data-spot="${side}"]`);
  const cur = p[side][p.act[side]];
  if (spot) spot.innerHTML = cur ? `<div class="ft-card">${ftCardHTML(cur)}</div>` : "";
}

const ftWait = ms => new Promise(r => setTimeout(r, ftPlay && ftPlay.skip ? 0 : ms / (ftPlay ? ftPlay.speed : 1) / (ftReduced() ? 2 : 1)));

async function ftRun() {
  const p = ftPlay;
  const el = ftOverlay();
  const line = el.querySelector("#ftLine");
  await ftWait(700);
  for (const ev of p.result.events) {
    if (!ftPlay || ftPlay !== p) return;
    if (p.skip) break;
    if (ev.t === "hit") {
      const other = ev.side === "me" ? "foe" : "me";
      const att = p[ev.side][ev.ai];
      p[other][ev.di].hp = ev.hp;
      const tag = ev.crit ? "Coup critique" : ev.mult >= 1.3 ? "Super efficace" : ev.mult <= 0.8 ? "Pas très efficace" : "";
      line.innerHTML = `<span style="--tc:${TYPE_COLORS[ev.type] || "#fff"}"><b>${escapeHTML(att.card.dex.name)}</b> · ${escapeHTML(ev.move)}${tag ? ` <em>${tag}</em>` : ""}</span>`;
      const spotA = el.querySelector(`[data-spot="${ev.side}"] .ft-card`);
      const spotD = el.querySelector(`[data-spot="${other}"] .ft-card`);
      if (spotA) { spotA.classList.remove("is-hit-" + ev.side); void spotA.offsetWidth; spotA.classList.add("is-lunge-" + ev.side); }
      await ftWait(260);
      if (spotD) {
        spotD.classList.remove("is-hurt"); void spotD.offsetWidth; spotD.classList.add("is-hurt");
        const n = document.createElement("b");
        n.className = "ft-dmg" + (ev.heavy || ev.crit ? " is-big" : "") + (ev.mult >= 1.3 ? " is-super" : "");
        n.textContent = `−${ev.dmg}`;
        spotD.appendChild(n);
        setTimeout(() => n.remove(), 1100);
      }
      if (spotA) spotA.classList.remove("is-lunge-" + ev.side);
      ftRenderSide(other);
      await ftWait(ev.heavy ? 820 : 620);
    } else if (ev.t === "ko") {
      const spot = el.querySelector(`[data-spot="${ev.side}"] .ft-card`);
      if (spot) spot.classList.add("is-ko");
      line.innerHTML = `<span><b>${escapeHTML(p[ev.side][ev.i].card.dex.name)}</b> est K.O.</span>`;
      await ftWait(900);
    } else if (ev.t === "enter") {
      p.act[ev.side] = ev.i;
      ftRenderSpot(ev.side);
      ftRenderSide(ev.side);
      const spot = el.querySelector(`[data-spot="${ev.side}"] .ft-card`);
      if (spot) spot.classList.add("is-in");
      await ftWait(650);
    }
  }
  if (!ftPlay || ftPlay !== p) return;
  // Fin (ou saut direct) : état final
  p.me = p.result.me; p.foe = p.result.foe;
  if (p.onDone) p.onDone(p.result);
}

// Écran de fin (combat, tour, expédition)
//  big : titre ; pills : HTML ; hero : HTML (carte, chiffre…) ; rewards : [{ icon, value, label }]
//  extra : HTML sous les récompenses ; button : { label, fn } ; tone : "win" | "lose" ; bg : image de fond
function ftShowResult({ big, pills = "", hero = "", rewards = [], extra = "", button, tone = "win", bg = "" }) {
  const el = ftOpen();
  el.innerHTML = `
    <div class="ft-end is-${tone}">
      ${bg ? `<div class="ft-end-bg"><img src="${bg}" alt="" /></div>` : ""}
      <div class="ft-end-top"><h2 class="ft-end-title">${big}</h2>${pills ? `<div class="ft-pills">${pills}</div>` : ""}</div>
      ${hero ? `<div class="ft-end-hero">${hero}</div>` : ""}
      ${rewards.length ? `<div class="ft-rewards">${rewards.map(r => `<div class="ft-reward"><span class="ft-reward-ic">${r.icon}</span><b>${r.value}</b>${r.label ? `<small>${r.label}</small>` : ""}</div>`).join("")}</div>` : ""}
      ${extra}
      <button type="button" class="ft-btn" id="ftEndBtn">${escapeHTML(button.label)}</button>
    </div>`;
  el.querySelector("#ftEndBtn").addEventListener("click", () => { ftClose(); button.fn(); });
  el.querySelector("#ftEndBtn").focus({ preventScroll: true });
}

// Petites icônes partagées par l'Arène, la Tour et les Expéditions
const FT_ICONS = {
  coin: '<span class="ft-coin" aria-hidden="true"></span>',
  booster: '<img class="ft-pack" src="img/boosters/standard.webp" alt="" />',
  legend: '<img class="ft-pack" src="img/boosters/legend.webp" alt="" />',
  shiny: '<img class="ft-pack" src="img/boosters/shiny.webp" alt="" />',
  sword: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6M16 16l4 4M19 21l2-2"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  timer: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l9 7-9 7z"/><path d="M19 5v14"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c2 4 6 5 6 10a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 3 3 5 1-3 1-5 1-8z"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>',
  wind: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"/></svg>',
  coins: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/></svg>'
};
