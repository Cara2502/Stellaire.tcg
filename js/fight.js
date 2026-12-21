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
// Écran de combat : le duel (plein écran, ne défile pas)
// L'écran est coupé en deux par une ligne de lumière : l'adversaire d'un côté,
// ton Pokémon de l'autre, chacun dans son décor. Rien ne bouge sauf pendant une
// attaque, et seulement en transform / opacity.
// ============================================================
let ftPlay = null; // { result, speed, skip, onDone, me, foe, act, bg, wake }
const ftReduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Décor (bannières du site) selon le type du Pokémon
const TYPE_DECORS = {
  "Normal": "prairie", "Feu": "volcan", "Eau": "abysses", "Plante": "foret", "Électrik": "orage", "Glace": "neige",
  "Combat": "temple", "Poison": "cristaux", "Sol": "desert", "Vol": "montagnes", "Psy": "galaxie", "Insecte": "foret-automne",
  "Roche": "coucher", "Spectre": "lune", "Dragon": "cosmos", "Ténèbres": "ville-neon", "Acier": "aurore", "Fée": "cerisiers"
};
const decorImg = name => `img/bannieres/${name}.webp`;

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

// Grande image d'un Pokémon : la miniature tout de suite, la version nette dès qu'elle est là
function ftArt(card) {
  const img = new Image();
  img.alt = "";
  img.decoding = "async";
  img.onerror = () => spriteFallbackStep(img, card.dex.id, card.shiny);
  img.src = getSpriteThumbUrl(card.dex.id, card.shiny);
  const big = new Image();
  big.src = getSpriteThumbUrl(card.dex.id, card.shiny, 440);
  if (big.decode) big.decode().then(() => { img.onerror = null; img.src = big.src; }).catch(() => {});
  return img;
}

// Lance l'écran : rejoue « result » (calculé par simulateFight). onDone(result) à la fin.
//  bg : décor du côté adverse (sinon celui de son type) ; direct : résultat sans l'animation
function playFight({ title, me, foe, result, direct, bg = "", onDone }) {
  const el = ftOpen();
  if (direct) { if (onDone) onDone(result); return; }
  const saved = Number(localStorage.getItem("stellaire_fight_speed"));
  const p = ftPlay = {
    result, onDone, bg, skip: false, wake: null, speed: [1, 2, 4].includes(saved) ? saved : 2,
    me: me.map(m => Object.assign({}, m)), foe: foe.map(m => Object.assign({}, m)),
    act: { me: me.findIndex(m => m.hp > 0), foe: foe.findIndex(m => m.hp > 0) }
  };
  const hud = side => `<div class="du-hud du-hud-${side}"><div class="du-top"><b class="du-name"></b><span class="du-team"></span></div><div class="du-hp"><u></u><s></s></div></div>`;
  const line = (cls, pts) => `<svg class="du-slash ${cls}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${["a", "b", "c"].map(k => `<path class="${k}" d="${pts}"/>`).join("")}</svg>`;
  el.innerHTML = `
    <div class="du">
      <div class="du-half du-foe"><div class="du-bgs"></div><div class="du-spot" data-spot="foe"></div></div>
      <div class="du-half du-me">
        <div class="du-clip"><div class="du-bgs"></div><div class="du-spot" data-spot="me"></div></div>
        ${line("is-tall", "M-5 56.6L105 43.4")}${line("is-wide", "M56.6 -5L43.4 105")}
      </div>
      <div class="du-fx"></div>
      <div class="du-shade" aria-hidden="true"></div>
      ${hud("foe")}${hud("me")}
      <div class="du-dmgs du-dmgs-foe"></div><div class="du-dmgs du-dmgs-me"></div>
      <div class="du-mid"><b class="du-title">${escapeHTML(title)}</b></div>
      <div class="du-ctrl">
        <button type="button" id="ftSpeed"></button>
        <button type="button" id="ftSkip">Passer</button>
      </div>
      <p class="du-say" id="ftLine" aria-live="polite"></p>
    </div>`;
  const speedBtn = el.querySelector("#ftSpeed");
  const showSpeed = () => { speedBtn.textContent = `×${p.speed}`; speedBtn.setAttribute("aria-label", `Vitesse ×${p.speed}`); };
  showSpeed();
  speedBtn.addEventListener("click", () => {
    p.speed = p.speed === 4 ? 1 : p.speed * 2;
    localStorage.setItem("stellaire_fight_speed", String(p.speed));
    showSpeed();
  });
  el.querySelector("#ftSkip").addEventListener("click", () => { p.skip = true; if (p.wake) p.wake(); });
  duEnter("foe"); duEnter("me");
  ftRun();
}

// Attente (selon la vitesse), coupée net par « Passer »
function ftWait(ms) {
  return new Promise(res => {
    const p = ftPlay;
    if (!p || p.skip) return res();
    const done = () => { clearTimeout(t); p.wake = null; res(); };
    const t = setTimeout(done, ms / p.speed);
    p.wake = done;
  });
}

// Animation à la vitesse du combat (transform / opacity seulement)
function duAnim(node, frames, ms, easing = "ease-out", keep = false) {
  if (!node || !ftPlay || ftReduced()) return null;
  return node.animate(frames, { duration: ms / ftPlay.speed, easing, fill: keep ? "forwards" : "none" });
}
// Élément passager : joué puis retiré
function duFx(cls, style, frames, ms, easing) {
  const host = document.querySelector("#fightOverlay .du-fx");
  if (!host || ftReduced()) return;
  const n = document.createElement("i");
  n.className = cls;
  n.style.cssText = style;
  host.appendChild(n);
  const a = duAnim(n, frames, ms, easing, true);
  if (a) a.onfinish = () => n.remove(); else n.remove();
}

const duEl = (side, sel) => document.querySelector(`#fightOverlay .du-${side} ${sel}`);
const duWide = () => innerWidth > innerHeight;

// Un Pokémon arrive : son image, son décor, son nom et sa vie
function duEnter(side, animate) {
  const p = ftPlay, i = p.act[side], mon = p[side][i];
  if (!mon) return;
  const { dex } = mon.card;
  const other = p[side === "me" ? "foe" : "me"][p.act[side === "me" ? "foe" : "me"]];
  let decor = side === "foe" && p.bg ? p.bg : decorImg(TYPE_DECORS[dex.type1] || "prairie");
  // Deux fois le même décor : on prend celui du second type, ou la nuit étoilée
  if (side === "me" && other && decor === (p.bg || decorImg(TYPE_DECORS[other.card.dex.type1]))) decor = decorImg(TYPE_DECORS[dex.type2] || "nuit-etoilee");
  const bgs = duEl(side, ".du-bgs");
  if (bgs.dataset.src !== decor) {
    bgs.dataset.src = decor;
    const old = bgs.lastElementChild, bg = document.createElement("div");
    bg.className = "du-bg";
    bg.style.backgroundImage = `url("${decor}")`;
    bgs.appendChild(bg);
    const a = old && duAnim(bg, [{ opacity: 0 }, { opacity: 1 }], 350);
    if (a) a.onfinish = () => old.remove(); else if (old) old.remove();
  }
  const spot = duEl(side, ".du-spot"), node = document.createElement("div");
  node.className = "du-mon";
  node.appendChild(ftArt(mon.card));
  spot.replaceChildren(node);
  if (animate) duAnim(node, [{ transform: `translate3d(${side === "me" ? -70 : 70}%, 0, 0)`, opacity: 0 }, { transform: "none", opacity: 1 }], 380, "cubic-bezier(0.2, 0.9, 0.3, 1.1)");
  duHud(side);
}

function duHud(side) {
  const p = ftPlay, hud = document.querySelector(`#fightOverlay .du-hud-${side}`);
  const mon = p[side][p.act[side]];
  hud.querySelector(".du-name").textContent = mon.card.dex.name;
  hud.querySelector(".du-team").innerHTML = p[side].map((m, k) => ftThumb(m, (m.hp <= 0 ? "is-ko" : "") + (k === p.act[side] ? " is-on" : ""))).join("");
  const hp = hud.querySelector(".du-hp");
  hp.classList.add("is-still"); // nouveau Pokémon : la barre se pose sans glisser
  duHp(side);
  void hp.offsetWidth;
  hp.classList.remove("is-still");
}

function duHp(side) {
  const mon = ftPlay[side][ftPlay.act[side]], r = mon.hp / mon.maxHp;
  const hp = document.querySelector(`#fightOverlay .du-hud-${side} .du-hp`);
  hp.classList.toggle("is-low", r <= 0.35);
  hp.style.setProperty("--hp", r.toFixed(3));
}

const duCenter = side => { const r = duEl(side, ".du-spot").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

// L'attaque part : une boule de la couleur du type, ou un grand rayon pour les grosses attaques
async function duAttack(ev) {
  const foe = ev.side === "me" ? "foe" : "me", col = TYPE_COLORS[ev.type] || "#fff";
  const a = duCenter(ev.side), b = duCenter(foe), dx = b.x - a.x, dy = b.y - a.y;
  const ang = Math.atan2(dy, dx), len = Math.hypot(dx, dy), mon = duEl(ev.side, ".du-mon");
  const ux = Math.cos(ang), uy = Math.sin(ang), k = ev.heavy ? 26 : 16;
  duAnim(mon, [{ transform: "none" }, { transform: `translate3d(${-ux * k}px, ${-uy * k}px, 0)`, offset: 0.45 }, { transform: `translate3d(${ux * k * 1.6}px, ${uy * k * 1.6}px, 0)`, offset: 0.7 }, { transform: "none" }], ev.heavy ? 640 : 440, "ease-in-out");
  if (ev.heavy) {
    duMove(ev, col);
    await ftWait(320);
    duFx("du-beam", `--tc:${col};left:${a.x}px;top:${a.y}px;width:${len}px;`, [
      { transform: `rotate(${ang}rad) scale(0, 0.5)`, opacity: 1 }, { transform: `rotate(${ang}rad) scale(1, 1)`, opacity: 1, offset: 0.35 },
      { transform: `rotate(${ang}rad) scale(1, 1.15)`, opacity: 1, offset: 0.7 }, { transform: `rotate(${ang}rad) scale(1, 0)`, opacity: 0 }], 520, "ease-out");
    await ftWait(170);
  } else {
    await ftWait(190);
    const at = t => `translate3d(${a.x + dx * t}px, ${a.y + dy * t}px, 0) rotate(${ang}rad)`;
    duFx("du-orb", `--tc:${col}`, [{ transform: `${at(0.12)} scale(0.4)`, opacity: 0.4 }, { transform: `${at(0.4)} scale(1)`, opacity: 1, offset: 0.35 }, { transform: `${at(1)} scale(1)`, opacity: 1 }], 230, "ease-in");
    await ftWait(225);
  }
}

// Nom de la grosse attaque, posé le long de la ligne de lumière
function duMove(ev, col) {
  const mid = document.querySelector("#fightOverlay .du-mid");
  const ang = duWide() ? 0 : -Math.atan2(innerHeight * 0.12, innerWidth);
  const n = document.createElement("b");
  n.className = "du-move";
  n.style.setProperty("--tc", col);
  n.textContent = ev.move;
  mid.replaceChildren(n);
  const base = `rotate(${ang}rad)`, from = ev.side === "me" ? -40 : 40;
  const a = duAnim(n, [{ transform: `${base} translateX(${from}px)`, opacity: 0 }, { transform: base, opacity: 1, offset: 0.2 }, { transform: base, opacity: 1, offset: 0.75 }, { transform: `${base} translateX(${-from}px)`, opacity: 0 }], 1000, "ease-out");
  if (a) a.onfinish = () => n.remove(); else setTimeout(() => n.remove(), 700);
}

// Le coup touche : éclat, secousse, chiffre, et la ligne de lumière recule du côté touché
function duImpact(ev) {
  const side = ev.side === "me" ? "foe" : "me", col = TYPE_COLORS[ev.type] || "#fff";
  const c = duCenter(side), strong = ev.heavy || ev.crit || ev.mult >= 1.3, z = strong ? 1.5 : 1;
  duFx("du-boom", `--tc:${col};left:${c.x}px;top:${c.y}px`, [{ transform: "scale(0.3)", opacity: 1 }, { transform: `scale(${z})`, opacity: 0.9, offset: 0.4 }, { transform: `scale(${z * 1.25})`, opacity: 0 }], 420);
  duFx("du-ring", `--tc:${col};left:${c.x}px;top:${c.y}px`, [{ transform: "scale(0.25)", opacity: 1 }, { transform: `scale(${z * 1.5})`, opacity: 0 }], 520);
  if (strong) {
    for (let i = 0; i < 9; i++) {
      const g = (i / 9) * Math.PI * 2 + Math.random() * 0.5, d = 110 + Math.random() * 110;
      duFx("du-shard", `--tc:${i % 3 ? col : "#fff"};left:${c.x}px;top:${c.y}px`, [{ transform: `rotate(${g}rad) translateX(20px) scale(1)`, opacity: 1 }, { transform: `rotate(${g}rad) translateX(${d}px) scale(0.3)`, opacity: 0 }], 480 + Math.random() * 200, "cubic-bezier(0.1, 0.7, 0.3, 1)");
    }
    duFx("du-flash", "", [{ opacity: 0.42 }, { opacity: 0 }], 260);
  }
  const s = strong ? 16 : 9;
  duAnim(duEl(side, ".du-mon"), [{ transform: "none" }, { transform: `translate3d(${-s}px, ${s * 0.4}px, 0)` }, { transform: `translate3d(${s}px, 0, 0)` }, { transform: `translate3d(${-s * 0.5}px, 0, 0)` }, { transform: "none" }], 340, "linear");
  duPush(side, strong ? 30 : 14, 420);
  // Le chiffre
  const box = document.querySelector(`#fightOverlay .du-dmgs-${side}`), n = document.createElement("b");
  const tag = ev.crit ? "Critique" : ev.mult >= 1.3 ? "Super efficace" : "";
  n.className = "du-dmg" + (strong ? " is-big" : "") + (ev.mult >= 1.3 || ev.crit ? " is-super" : ev.mult <= 0.8 ? " is-weak" : "");
  n.innerHTML = `${ev.dmg}${tag ? `<small>${tag}</small>` : ""}`;
  box.replaceChildren(n);
  const a = duAnim(n, [{ transform: "rotate(-7deg) scale(0.4)", opacity: 0 }, { transform: "rotate(-7deg) scale(1.15)", opacity: 1, offset: 0.15 }, { transform: "rotate(-7deg) scale(1)", opacity: 1, offset: 0.25 }, { transform: "rotate(-7deg) scale(1)", opacity: 1, offset: 0.75 }, { transform: "rotate(-7deg) translateY(-26px) scale(1)", opacity: 0 }], 900);
  if (a) a.onfinish = () => n.remove(); else setTimeout(() => n.remove(), 700);
}

// Pousse la ligne de lumière vers un côté (keep : elle y reste, à la fin du combat)
function duPush(side, px, ms, keep) {
  const d = side === "foe" ? 1 : -1;
  const tf = duWide() ? `translate3d(${d * px}px, 0, 0)` : `translate3d(0, ${-d * px}px, 0)`;
  duAnim(document.querySelector("#fightOverlay .du-me"), keep ? [{ transform: "none" }, { transform: tf }] : [{ transform: "none" }, { transform: tf, offset: 0.25 }, { transform: "none" }], ms, "cubic-bezier(0.2, 0.8, 0.3, 1)", keep);
}

async function ftRun() {
  const p = ftPlay, el = ftOverlay();
  const line = el.querySelector("#ftLine"), mid = el.querySelector(".du-mid"), title = el.querySelector(".du-title");
  // Les deux moitiés se rejoignent, l'éclair part, le titre claque
  const wide = duWide(), off = k => (wide ? `translate3d(${k}%, 0, 0)` : `translate3d(0, ${-k}%, 0)`);
  duAnim(el.querySelector(".du-foe"), [{ transform: off(60) }, { transform: "none" }], 420, "cubic-bezier(0.6, 0, 0.3, 1)");
  duAnim(el.querySelector(".du-me"), [{ transform: off(-60) }, { transform: "none" }], 420, "cubic-bezier(0.6, 0, 0.3, 1)");
  duAnim(title, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.3 }, { transform: "scale(1)", opacity: 1, offset: 0.8 }, { transform: "scale(0.94)", opacity: 0 }], 1150, "ease-out");
  await ftWait(390);
  duFx("du-flash", "", [{ opacity: 0.55 }, { opacity: 0 }], 380);
  await ftWait(760);
  if (mid.isConnected) mid.replaceChildren();
  for (const ev of p.result.events) {
    if (ftPlay !== p) return;
    if (p.skip) break;
    if (ev.t === "hit") {
      const other = ev.side === "me" ? "foe" : "me";
      const tag = ev.crit ? "Coup critique" : ev.mult >= 1.3 ? "Super efficace" : "";
      line.textContent = `${p[ev.side][ev.ai].card.dex.name} : ${ev.move}, ${ev.dmg}. ${tag}`;
      await duAttack(ev);
      if (ftPlay !== p) return;
      if (p.skip) break;
      p[other][ev.di].hp = ev.hp;
      duImpact(ev);
      duHp(other);
      await ftWait(ev.heavy ? 720 : 520);
    } else if (ev.t === "ko") {
      line.textContent = `${p[ev.side][ev.i].card.dex.name} est K.O.`;
      const mon = duEl(ev.side, ".du-mon");
      if (!duAnim(mon, [{ transform: "none", opacity: 1 }, { transform: "translate3d(0, 6%, 0) scale(0.97)", opacity: 0.9, offset: 0.35 }, { transform: "translate3d(0, 34%, 0) scale(0.86)", opacity: 0 }], 620, "ease-in", true)) mon.style.opacity = "0";
      await ftWait(680);
    } else if (ev.t === "enter") {
      p.act[ev.side] = ev.i;
      duEnter(ev.side, true);
      await ftWait(480);
    }
  }
  if (ftPlay !== p) return;
  if (!p.skip) {
    // Le vainqueur prend l'écran
    const win = p.result.winner;
    duPush(win === "me" ? "foe" : "me", Math.round((duWide() ? innerWidth : innerHeight) * 0.09), 520, true);
    duAnim(duEl(win, ".du-mon"), [{ transform: "none" }, { transform: "scale(1.08)" }], 520, "cubic-bezier(0.2, 0.8, 0.3, 1)", true);
    await ftWait(750);
    if (ftPlay !== p) return;
  }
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
