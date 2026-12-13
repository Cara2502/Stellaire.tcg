// ============================================================
// Stellaire TCG — Écran de combat (plein écran)
//
// Le moteur (app/game/battle.js) décide de tout et renvoie une liste
// d'« événements ». Cet écran les rejoue un par un : un projectile, des
// dégâts qui s'affichent, une barre de PV qui descend…
// Le combat est enregistré AVANT chaque animation : fermer l'écran à
// n'importe quel moment ne fait rien perdre, on le reprend depuis l'Arène.
// Les animations ne touchent qu'à « transform » et « opacity » (fluide
// même sur un petit téléphone) et tout s'arrête quand l'écran se ferme.
// ============================================================
import { html, render, el, on, icon, fmt } from "../core/dom.js";
import { REDUCED_MOTION } from "../core/config.js";
import { openStage, openSheet, confirmDialog, haptic } from "../core/ui.js";
import { sfx, tone, noise } from "../core/sound.js";
import { artUrl, spriteUrl, fallbackUrl } from "../data/dex.js";
import { typeColor } from "../data/rarity.js";
import { cardHTML } from "./card.js";
import {
  ECLATS_TO_WIN, HAND_MAX, ULT_MAX, ULT_MOVE, PERFECT_BONUS, ARENA_SKIES, ITEM_DEFS, STATUS_LABELS,
  findOpponent, infoOf, moveOf, activeOf, benchIdx, otherSide, snapshot,
  computeDamage, canAttack, canRetreat, canUseItem, step, aiAction
} from "../game/battle.js";
import { createCombatFx } from "./combat-fx.js";

// Mêmes clés que l'ancien site : le réglage du joueur est gardé
const SPEED_KEY = "stellaire_tcg_combat_speed";
const RULES_SEEN_KEY = "stellaire_tcg_combat_regles_vues";
const readPref = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const writePref = (key, value) => { try { localStorage.setItem(key, value); } catch (e) {} };

const SIDES = ["me", "foe"];
const GOLD = "#ffd36b";
// Apparence des objets et des statuts (icônes au trait du site, pas d'émojis)
const ITEM_LOOK = {
  potion: { icon: "plus", color: "#36e0a0", short: "Potion" },
  astre: { icon: "star", color: GOLD, short: "Astre" },
  switch: { icon: "swap", color: "#4fd8ff", short: "Repli" },
  boost: { icon: "bolt", color: "#ff8fd8", short: "Poudre" },
  cure: { icon: "check", color: "#8ce8ff", short: "Antidote" }
};
const STATUS_COLOR = { psn: "#b866e8", brn: "#ff7a3d", par: "#ffd93d", conf: "#ff6fb0", chill: "#8ce8ff", shield: "#a9c0d6", dodge: "#9db4ff", cure: "#7fe7ff" };

let cb = null;   // le combat affiché (un seul à la fois)
export const combatOpen = () => !!cb;

// ---------- Petites aides ----------
// N'écrit dans la page que si le contenu a changé (pas de travail inutile)
function setHTML(node, content) {
  const s = String(content);
  if (node.__h !== s) { node.__h = s; node.innerHTML = s; }
}
function setText(node, text) {
  if (node.__t !== text) { node.__t = text; node.textContent = text; }
}
const ok = (c, token) => cb === c && c.alive && c.token === token;
const oppName = c => (c.opp.typed && c.b.sky ? `Spécialiste ${c.b.sky}` : c.opp.name);
const monName = m => infoOf(m).card.dex.name;
const hpClass = p => (p > 0.5 ? "hp-high" : p > 0.2 ? "hp-mid" : "hp-low");
const astres = n => `${n} Astre${n > 1 ? "s" : ""}`;

// Attente qui suit la vitesse choisie ; annulée d'un coup à la fermeture
function wait(c, ms) {
  return new Promise(resolve => {
    if (!c.alive) { resolve(); return; }
    const t = { id: 0, resolve };
    t.id = setTimeout(() => { c.timers.delete(t); resolve(); }, ms / c.speed / (REDUCED_MOTION ? 2 : 1));
    c.timers.add(t);
  });
}
function flushWaits(c) {
  for (const t of c.timers) { clearTimeout(t.id); t.resolve(); }
  c.timers.clear();
}
// Un effet du canvas ne doit jamais bloquer le combat (onglet en arrière-plan, etc.)
const settle = (c, promise, maxMs) => Promise.race([promise, wait(c, maxMs)]);

// Animation courte d'un élément (transform / opacity uniquement)
function anim(c, node, frames, ms, options = {}) {
  if (!node || !node.animate) return null;
  return node.animate(frames, { duration: Math.max(60, ms / c.speed), easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", ...options });
}
const pop = (c, node) => anim(c, node, [{ transform: "scale(1)" }, { transform: "scale(1.45)", offset: 0.4 }, { transform: "scale(1)" }], 450);

function sprite(m, cls = "") {
  const card = infoOf(m).card;
  return html`<img class="${cls}" src="${spriteUrl(card.dex.id, card.shiny)}" data-fb="${fallbackUrl(card.dex.id)}" alt="${card.dex.name}" width="96" height="96" decoding="async" draggable="false">`;
}
function portrait(c, size = "") {
  const opp = c.opp;
  const lead = c.b.foe.mons[0] ? infoOf(c.b.foe.mons[0]).card : null;
  const inner = opp.img ? html`<img src="img/arene/${opp.id}.webp" alt="" data-opt="1" decoding="async">`
    : opp.training || !lead ? icon("target")
    : html`<img class="is-mon" src="${artUrl(lead.dex.id, lead.shiny)}" alt="" data-opt="1" decoding="async">`;
  return html`<span class="ar-portrait ${size}" style="background-image:url('img/arene/fond-${opp.bg || opp.id}.webp')">${inner}</span>`;
}
const typeChips = card => html`<span class="cb-types">${[card.dex.type1, card.dex.type2].filter(Boolean).map(t => html`<b style="--tc:${typeColor(t)}">${t}</b>`)}</span>`;
const pips = (cost, have) => Array.from({ length: cost }, (_, i) => html`<i class="${i < have ? "on" : ""}"></i>`);
function statusChips(m) {
  return Object.keys(STATUS_LABELS).filter(k => m.st[k]).map(k => html`<b style="--sc:${STATUS_COLOR[k]}">${STATUS_LABELS[k]}</b>`);
}

// ============================================================
// Ouverture et fermeture
// ============================================================
// hooks : { save(b), clear(), finish(b) → { bonusCard, perfect }, rematch() → combat | null, closed(info) }
export function openCombat(battle, hooks = {}) {
  if (cb) return false;
  const opp = findOpponent(battle.opp);
  if (!opp) return false;
  const c = {
    b: battle, opp, hooks,
    alive: true, busy: false, mode: null, token: 0,
    speed: readPref(SPEED_KEY) === "2" ? 2 : 1,
    timers: new Set(), sheet: null, result: null, bench: { me: [], foe: [] }
  };
  const stage = openStage({ className: "cb", onClose: () => teardown(c) });
  c.stage = stage;
  c.node = stage.node;
  render(stage.node, html`
    <div class="cb-bg" aria-hidden="true"><img src="img/arene/fond-${opp.bg || opp.id}.webp" alt="" data-opt="1" decoding="async"></div>
    <div class="cb-frame" data-turn="${battle.current}">
      <header class="cb-top">
        <button class="cb-ib" type="button" data-act="quit" aria-label="Quitter le combat">${icon("close")}</button>
        <div class="cb-turn" aria-live="polite"><b></b><small></small></div>
        <button class="cb-ib cb-speed" type="button" data-act="speed"></button>
        <button class="cb-ib" type="button" data-act="rules" aria-label="Comment jouer">?</button>
      </header>
      <div class="cb-score">
        <div class="cb-who"><small>Toi</small><span class="cb-eclats" data-side="me"></span></div>
        <div class="cb-mid"></div>
        <div class="cb-who is-foe"><span class="cb-eclats" data-side="foe"></span><small class="cb-foe-name"></small></div>
      </div>
      <div class="cb-benchrow is-foe"><div class="cb-bench" data-side="foe"></div><span class="cb-foe-hand"></span></div>
      <div class="cb-field">
        <div class="cb-spot" data-side="me"></div>
        <div class="cb-spot" data-side="foe"></div>
        <div class="cb-mood" aria-hidden="true"></div>
        <div class="cb-flash" aria-hidden="true"></div>
        <div class="cb-fx" aria-hidden="true"></div>
        <div class="cb-floats" aria-hidden="true"></div>
        <div class="cb-banner" aria-live="polite"></div>
      </div>
      <div class="cb-benchrow"><div class="cb-bench" data-side="me"></div></div>
      <div class="cb-dock">
        <p class="cb-log" aria-live="polite"></p>
        <div class="cb-moves"></div>
        <div class="cb-acts"></div>
        <div class="cb-hand"></div>
      </div>
    </div>
    <div class="cb-layer" hidden></div>
    <div class="cb-layer cb-over" hidden></div>`);
  const q = sel => stage.node.querySelector(sel);
  c.$ = {
    frame: q(".cb-frame"), turn: q(".cb-turn"), speed: q(".cb-speed"), mid: q(".cb-mid"), foeName: q(".cb-foe-name"),
    foeHand: q(".cb-foe-hand"), field: q(".cb-field"), mood: q(".cb-mood"), flash: q(".cb-flash"), floats: q(".cb-floats"),
    banner: q(".cb-banner"), log: q(".cb-log"), moves: q(".cb-moves"), acts: q(".cb-acts"), hand: q(".cb-hand"),
    layer: q(".cb-layer"), over: q(".cb-over"),
    spot: { me: q('.cb-spot[data-side="me"]'), foe: q('.cb-spot[data-side="foe"]') },
    benchBox: { me: q('.cb-bench[data-side="me"]'), foe: q('.cb-bench[data-side="foe"]') },
    eclats: { me: q('.cb-eclats[data-side="me"]'), foe: q('.cb-eclats[data-side="foe"]') }
  };
  cb = c;
  c.fx = createCombatFx(q(".cb-fx"), () => c.speed);
  on(stage.node, "click", "button", (e, btn) => onClick(c, btn));
  // Image introuvable : on essaie l'autre serveur, sinon on la retire (jamais d'image cassée)
  stage.node.addEventListener("error", e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.dataset.fb && !img.dataset.fbUsed) { img.dataset.fbUsed = "1"; img.src = img.dataset.fb; }
    else if (img.dataset.opt) img.remove();
  }, true);
  begin(c);
  return true;
}

// (Re)met l'écran à zéro pour le combat c.b : première ouverture ou « Rejouer »
function begin(c) {
  c.token += 1;
  flushWaits(c);
  c.busy = false;
  c.mode = null;
  c.result = null;
  hidePanel(c, c.$.layer);
  hidePanel(c, c.$.over);
  c.$.floats.replaceChildren();
  for (const side of SIDES) {
    c.$.spot[side].replaceChildren();
    c.$.spot[side].__key = "";
    buildBench(c, side);
  }
  const b = c.b;
  setText(c.$.foeName, oppName(c));
  setHTML(c.$.mid, b.sky
    ? html`<span class="cb-sky" style="--tc:${typeColor(b.sky)}" title="Ciel du jour : ${ARENA_SKIES[b.sky] || ""}"><i></i>${b.sky} +20 %</span>`
    : html`<span class="cb-goal">${ECLATS_TO_WIN} K.O. pour gagner</span>`);
  paintSpeed(c);
  paint(c, b);
  advance(c, true);
}

function teardown(c) {
  if (!c.alive) return;
  c.alive = false;
  flushWaits(c);
  c.fx.destroy();
  if (cb === c) cb = null;
  // Combat terminé mais écran fermé avant le bilan : les récompenses sont quand même données
  let settled = null;
  if (c.b.phase === "over" && !c.b.rewarded) {
    settle2(c);
    settled = { win: c.b.winner === "me", result: c.result };
  }
  if (c.hooks.closed) c.hooks.closed({ battle: c.b, paused: c.b.phase !== "over", settled });
}

// Fin du combat : récompenses données une seule fois, sauvegarde du combat effacée
function settle2(c) {
  const b = c.b;
  if (b.rewarded) return;
  b.rewarded = true;
  if (c.hooks.clear) c.hooks.clear();
  try { c.result = c.hooks.finish ? c.hooks.finish(b) : null; } catch (e) { console.error(e); c.result = null; }
}

function save(c) {
  if (c.hooks.save) c.hooks.save(c.b);
}

// ============================================================
// Affichage
// v = le combat, ou une « photo » prise par le moteur pendant les animations
// ============================================================
function paint(c, v) {
  const b = c.b;
  if (c.$.frame.dataset.turn !== v.current) c.$.frame.dataset.turn = v.current;
  for (const side of SIDES) {
    paintSpot(c, v, side);
    paintBench(c, v, side);
    setHTML(c.$.eclats[side], Array.from({ length: ECLATS_TO_WIN }, (_, i) => `<i class="${i < v[side].eclats ? "on" : ""}"></i>`).join(""));
  }
  const n = v.foe.hand.length;
  setText(c.$.foeHand, `${n} objet${n > 1 ? "s" : ""}`);
  const playing = b.phase === "play" || b.phase === "choose";
  const mine = v.current === "me";
  c.$.turn.classList.toggle("is-foe", playing && !mine);
  setText(c.$.turn.firstElementChild, playing ? (mine ? "À toi de jouer" : "Tour adverse") : b.phase === "over" ? "Combat terminé" : "Préparation");
  setText(c.$.turn.lastElementChild, playing ? `Tour ${Math.max(1, Math.ceil((v.half || 1) / 2))}` : "");
  paintControls(c, v);
}

function paintSpeed(c) {
  setText(c.$.speed, `×${c.speed}`);
  c.$.speed.setAttribute("aria-label", c.speed === 2 ? "Animations rapides : toucher pour ralentir" : "Animations normales : toucher pour accélérer");
  c.$.speed.classList.toggle("is-on", c.speed === 2);
}

// Pokémon actif : la vraie carte (son niveau, sa rareté) + ses PV, ses Astres, sa Jauge
function paintSpot(c, v, side) {
  const spot = c.$.spot[side];
  const s = v[side];
  const m = s.active >= 0 ? s.mons[s.active] : null;
  if (!m || m.ko) {
    if (spot.__key !== "") { spot.__key = ""; spot.__r = null; spot.replaceChildren(); }
    return;
  }
  const inf = infoOf(m);
  const id = `${s.active}:${m.key}`;
  if (spot.__key !== id) {
    spot.__key = id;
    const card = inf.card;
    render(spot, html`
      <div class="cb-hud">
        <div class="cb-hud-top"><strong>${card.dex.name}${card.shiny ? " ✦" : ""}</strong><span class="cb-lv">Nv ${m.lvl}</span></div>
        <div class="cb-hp"><i></i></div>
        <div class="cb-hud-row"><span class="cb-hpn"><b></b> / ${inf.maxHp} PV</span><span class="cb-pips" title="Astres posés"></span></div>
        <div class="cb-gauge" title="Jauge Stellaire"><i></i></div>
      </div>
      <button class="cb-mon" type="button" data-side="${side}" data-idx="${s.active}" aria-label="Voir la fiche de ${card.dex.name}">
        <span class="cb-plate"></span>
        <span class="cb-card">${cardHTML(card, { mini: true, level: m.lvl, eager: true })}</span>
        <span class="cb-sts"></span>
      </button>`);
    spot.style.setProperty("--tc", inf.color);
    spot.__r = {
      mon: spot.querySelector(".cb-mon"), bar: spot.querySelector(".cb-hp i"), hp: spot.querySelector(".cb-hpn b"),
      pips: spot.querySelector(".cb-pips"), sts: spot.querySelector(".cb-sts"), gauge: spot.querySelector(".cb-gauge")
    };
    // Entrée sur le terrain
    const dir = side === "me" ? -1 : 1;
    anim(c, spot.__r.mon, [{ opacity: 0, transform: `translateX(${dir * 34}px) scale(0.9)` }, { opacity: 1, transform: "translateX(0) scale(1)" }], 380);
  }
  const r = spot.__r;
  const pct = Math.max(0, Math.min(1, m.hp / inf.maxHp));
  r.bar.style.transform = `scaleX(${pct})`;
  const cls = hpClass(pct);
  if (r.bar.className !== cls) r.bar.className = cls;
  setText(r.hp, String(m.hp));
  const need = inf.moves[1].cost;
  setHTML(r.pips, html`${pips(Math.max(need, m.astres), m.astres)}`);
  setHTML(r.sts, html`${statusChips(m)}`);
  const charge = Math.max(0, Math.min(ULT_MAX, s.charge || 0));
  r.gauge.firstElementChild.style.transform = `scaleX(${charge / ULT_MAX})`;
  r.gauge.classList.toggle("is-full", charge >= ULT_MAX);
  r.mon.classList.toggle("is-par", !!m.st.par);
  r.mon.classList.toggle("is-shield", !!m.st.shield);
}

// Le banc est fabriqué une fois : ensuite on ne change que ce qui bouge (PV, Astres, K.O.)
function buildBench(c, side) {
  const box = c.$.benchBox[side];
  render(box, c.b[side].mons.map((m, i) => html`
    <button class="cb-bslot" type="button" data-side="${side}" data-idx="${i}" style="--tc:${infoOf(m).color}" aria-label="${monName(m)}">
      ${sprite(m)}
      <span class="cb-bhp"><i></i></span>
      <b class="cb-bast" hidden></b>
      <em class="cb-bko" hidden>K.O.</em>
    </button>`));
  c.bench[side] = [...box.children].map(root => ({
    root, bar: root.querySelector(".cb-bhp i"), ast: root.querySelector(".cb-bast"), ko: root.querySelector(".cb-bko")
  }));
}
function paintBench(c, v, side) {
  const s = v[side];
  const slots = c.bench[side];
  for (let i = 0; i < slots.length; i++) {
    const m = s.mons[i];
    const slot = slots[i];
    if (!m) continue;
    // Le Pokémon actif est sur le terrain, pas sur le banc
    const active = i === s.active && !m.ko;
    if (slot.root.hidden !== active) slot.root.hidden = active;
    if (active) continue;
    const pct = Math.max(0, Math.min(1, m.hp / infoOf(m).maxHp));
    slot.bar.style.transform = `scaleX(${pct})`;
    const cls = hpClass(pct);
    if (slot.bar.className !== cls) slot.bar.className = cls;
    slot.root.classList.toggle("is-ko", m.ko);
    slot.ko.hidden = !m.ko;
    slot.ast.hidden = !m.astres;
    setText(slot.ast, m.astres ? `✦${m.astres}` : "");
  }
}

// Boutons du bas : attaques, Astre, retraite, objets + la ligne de texte
function paintControls(c, v = c.b) {
  const b = c.b;
  const live = v === b && !c.busy;
  // Les calculs (dégâts prévus, attaque possible…) se font sur ce qui est affiché
  const view = v === b ? b : { ...v, sky: b.sky };
  const myTurn = live && b.phase === "play" && b.current === "me";
  c.$.frame.classList.toggle("is-my-turn", myTurn);
  const me = view.me;
  const m = me.active >= 0 ? me.mons[me.active] : null;
  if (!m || m.ko || b.phase === "setup") {
    setHTML(c.$.moves, "");
    setHTML(c.$.acts, "");
    setHTML(c.$.hand, "");
    paintHint(c);
    markTargets(c);
    return;
  }
  const inf = infoOf(m);
  const foe = view.foe.active >= 0 ? view.foe.mons[view.foe.active] : null;
  const fight = foe && !foe.ko;
  const turnMine = view.phase === "play" && view.current === "me";

  const moveBtn = mi => {
    const mv = moveOf(inf, mi);
    const chk = canAttack(view, "me", mi);
    const est = fight ? computeDamage(view, "me", mi) : null;
    const eff = !est ? "" : est.mult > 1.01 ? "up" : est.mult < 0.99 ? "down" : "";
    const missing = Math.max(0, mv.cost - m.astres);
    let note = eff === "up" ? "Super efficace" : eff === "down" ? "Peu efficace" : "";
    let noteCls = eff;
    if (turnMine && !chk.ok) {
      note = missing > 0 ? `Manque ${missing} ✦` : view.half === 1 ? "Pas au 1er tour" : "Bloquée";
      noteCls = "";
    } else if (turnMine && !note) { note = "Prête !"; noteCls = "ok"; }
    const ready = myTurn && chk.ok;
    return html`<button class="cb-move${ready ? " is-ready" : ""}" type="button" data-act="attack" data-move="${mi}" style="--tc:${typeColor(mv.type)}" aria-disabled="${!ready}" aria-label="${mv.name}, ${astres(mv.cost)}${est ? `, ${est.dmg} dégâts` : ""}">
      <strong>${mv.name}</strong>
      <small class="${noteCls}">${note}</small>
      <span class="cb-move-foot"><span class="cb-pips">${pips(mv.cost, m.astres)}</span><b class="cb-dmg ${eff}">${est ? est.dmg : "—"}</b></span>
    </button>`;
  };
  const charge = Math.max(0, Math.min(ULT_MAX, me.charge || 0));
  const full = charge >= ULT_MAX;
  const ultOk = myTurn && canAttack(view, "me", ULT_MOVE).ok;
  const ultEst = full && fight ? computeDamage(view, "me", ULT_MOVE).dmg : null;
  setHTML(c.$.moves, html`
    ${moveBtn(0)}${moveBtn(1)}
    <button class="cb-move cb-ult${full ? " is-full" : ""}${ultOk ? " is-ready" : ""}" type="button" data-act="attack" data-move="${ULT_MOVE}" style="--tc:${typeColor(inf.card.dex.type1)};--p:${charge / ULT_MAX}" aria-disabled="${!ultOk}" aria-label="Frappe Stellaire, jauge à ${Math.round(charge)} %">
      <i class="cb-ult-fill"></i>
      <strong>Frappe Stellaire</strong>
      <small class="${full ? "ok" : ""}">${full ? "Gratuite" : `Jauge ${Math.round(charge)} %`}</small>
      <span class="cb-move-foot"><span></span><b class="cb-dmg">${ultEst == null ? "" : ultEst}</b></span>
    </button>`);

  const canAstre = myTurn && !b.flags.astre;
  const canRet = myTurn && canRetreat(b, "me");
  const mode = c.mode;
  setHTML(c.$.acts, html`
    <button class="cb-act is-astre${mode && mode.kind === "astre" ? " is-sel" : ""}${canAstre ? " is-todo" : ""}" type="button" data-act="astre" ${canAstre ? "" : "disabled"}>${view.flags.astre && turnMine ? html`Astre posé ${icon("check")}` : "✦ Poser l'Astre"}</button>
    <button class="cb-act${mode && mode.kind === "retreat" ? " is-sel" : ""}" type="button" data-act="retreat" ${canRet ? "" : "disabled"}>Retraite<small>${inf.retreat ? `${inf.retreat} ✦` : "gratuite"}</small></button>
    <button class="cb-act is-end" type="button" data-act="end" ${myTurn ? "" : "disabled"}>Passer</button>`);

  setHTML(c.$.hand, html`${Array.from({ length: HAND_MAX }, (_, i) => {
    const k = me.hand[i];
    const look = ITEM_LOOK[k];
    if (!look) return html`<span class="cb-item is-empty"></span>`;
    const sel = mode && mode.kind === "item" && mode.hand === i;
    return html`<button class="cb-item${sel ? " is-sel" : ""}" type="button" data-act="item" data-hand="${i}" style="--ic:${look.color}" ${myTurn ? "" : "disabled"} aria-label="${ITEM_DEFS[k].name} : ${ITEM_DEFS[k].text}">${icon(look.icon)}<span>${look.short}</span></button>`;
  })}`);
  paintHint(c);
  markTargets(c);
}

// La ligne de texte : quoi faire maintenant (ou ce qui vient de se passer)
function paintHint(c) {
  const b = c.b;
  let text = null;
  if (b.phase === "play" && b.current === "me" && !c.busy) {
    const m = activeOf(b, "me");
    const canHit = m && [0, 1, ULT_MOVE].some(i => canAttack(b, "me", i).ok);
    const mode = c.mode;
    if (mode && mode.kind === "astre") text = "Touche le Pokémon qui reçoit l'Astre.";
    else if (mode && mode.kind === "retreat") text = "Touche le Pokémon du banc qui le remplace.";
    else if (mode && mode.kind === "item") {
      const it = ITEM_DEFS[b.me.hand[mode.hand]];
      text = it ? `${it.name} : ${it.text} Touche ${it.target === "bench" ? "un Pokémon du banc" : "un de tes Pokémon"}.` : "";
    } else if (b.half === 1 && !b.flags.astre) text = "Pose ton Astre ✦ sur un Pokémon. (Pas d'attaque au 1er tour.)";
    else if (b.half === 1) text = "Pas d'attaque au 1er tour : touche « Passer ».";
    else if (!b.flags.astre) text = canHit ? "Pose ton Astre ✦, puis attaque." : "Pose ton Astre ✦ pour charger une attaque.";
    else if (canHit) text = "Choisis ton attaque.";
    else text = "Pas assez d'Astres : touche « Passer ».";
    c.$.log.classList.toggle("is-mode", !!mode);
  } else {
    c.$.log.classList.remove("is-mode");
  }
  if (text != null) say(c, text);
}
function say(c, text) {
  setText(c.$.log, text);
}
// Petit rappel quand un appui est refusé
function warn(c, text) {
  say(c, text);
  anim(c, c.$.log, [{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(0)" }], 260);
  haptic(8);
}

// Pokémon qu'on peut toucher pendant un choix (Astre, retraite, objet)
function markTargets(c) {
  const b = c.b;
  const mode = c.busy ? null : c.mode;
  const item = mode && mode.kind === "item" ? ITEM_DEFS[b.me.hand[mode.hand]] : null;
  const benchOnly = !!mode && (mode.kind === "retreat" || (item && item.target === "bench"));
  c.bench.me.forEach((slot, i) => slot.root.classList.toggle("is-target", !!mode && !b.me.mons[i].ko && i !== b.me.active));
  const mon = c.$.spot.me.__r && c.$.spot.me.__r.mon;
  if (mon) mon.classList.toggle("is-target", !!mode && !benchOnly);
}

// ============================================================
// Appuis
// ============================================================
function onClick(c, btn) {
  if (cb !== c || !c.alive) return;
  const b = c.b;
  const act = btn.dataset.act;
  if (act === "speed") {
    c.speed = c.speed === 2 ? 1 : 2;
    writePref(SPEED_KEY, String(c.speed));
    paintSpeed(c);
    sfx.tap();
    return;
  }
  if (act === "quit") { b.phase === "over" ? c.stage.close() : showQuit(c); return; }
  if (act === "rules") { showRules(c); return; }
  if (act === "resume") { hidePanel(c, c.$.over); return; }
  if (act === "pause" || act === "close") { c.stage.close(); return; }
  if (act === "forfeit") { forfeit(c); return; }
  if (act === "again") { rematch(c); return; }
  if (act === "starter") { pickStarter(c, Number(btn.dataset.idx)); return; }
  if (act === "replace") { pickReplacement(c, Number(btn.dataset.idx)); return; }

  const side = btn.dataset.side;
  if (c.busy || b.phase !== "play" || b.current !== "me") {
    if (side) showMonSheet(c, side, Number(btn.dataset.idx));
    return;
  }
  if (act === "attack") {
    const mi = Number(btn.dataset.move);
    const chk = canAttack(b, "me", mi);
    if (!chk.ok) { warn(c, chk.why || "Cette attaque n'est pas prête."); return; }
    run(c, { type: "attack", move: mi });
    return;
  }
  if (act === "end") { run(c, { type: "end" }); return; }
  if (act === "astre" || act === "retreat") {
    c.mode = c.mode && c.mode.kind === act ? null : { kind: act };
    paintControls(c);
    return;
  }
  if (act === "item") {
    const hi = Number(btn.dataset.hand);
    const item = b.me.hand[hi];
    if (!item) return;
    if (c.mode && c.mode.kind === "item" && c.mode.hand === hi) { c.mode = null; paintControls(c); return; }
    if (ITEM_DEFS[item].target === "none") {
      if (!canUseItem(b, "me", item, null)) { warn(c, "Déjà utilisée ce tour-ci."); return; }
      run(c, { type: "item", hand: hi, target: null });
      return;
    }
    if (item === "switch" && !benchIdx(b, "me").length) { warn(c, "Aucun Pokémon sur ton banc."); return; }
    c.mode = { kind: "item", hand: hi };
    paintControls(c);
    return;
  }
  // Un Pokémon a été touché
  if (side) {
    const idx = Number(btn.dataset.idx);
    const mode = c.mode;
    if (mode && side === "me") {
      if (mode.kind === "astre") { run(c, { type: "attach", idx }); return; }
      if (mode.kind === "retreat") {
        if (idx === b.me.active || b.me.mons[idx].ko) return;
        run(c, { type: "retreat", to: idx });
        return;
      }
      if (mode.kind === "item") {
        const item = b.me.hand[mode.hand];
        if (!canUseItem(b, "me", item, idx)) {
          warn(c, item === "potion" ? "Ce Pokémon a déjà tous ses PV." : "Impossible sur ce Pokémon.");
          return;
        }
        run(c, { type: "item", hand: mode.hand, target: idx });
        return;
      }
    }
    showMonSheet(c, side, idx);
  }
}

// ============================================================
// Déroulement
// ============================================================
// Joue une action du joueur, puis laisse la suite se dérouler (tour adverse, fin…)
async function run(c, action) {
  if (c.busy || !c.alive) return;
  const token = c.token;
  const before = snapshot(c.b);
  c.busy = true;
  c.mode = null;
  let res = { ok: false, events: [] };
  try { res = step(c.b, "me", action); } catch (e) { console.error(e); }
  if (res.ok) save(c);
  paintControls(c, before);   // les boutons se grisent tout de suite
  await play(c, res.events, token);
  if (!ok(c, token)) return;
  c.busy = false;
  paint(c, c.b);
  advance(c, false);
}

// Que faut-il faire maintenant ? (appelée après chaque action, et à la reprise d'un combat)
async function advance(c, first) {
  const token = c.token;
  const b = c.b;
  if (b.phase === "setup") { showIntro(c); return; }
  if (b.phase === "coin") {
    c.busy = true;
    let res = { ok: false, events: [] };
    try { res = step(b, "me", { type: "coin" }); } catch (e) { console.error(e); }
    save(c);
    await play(c, res.events, token);
    if (!ok(c, token)) return;
    c.busy = false;
    paint(c, b);
    if (res.ok) advance(c, false);
    return;
  }
  if (b.phase === "over") { showEnd(c); return; }
  if (b.phase === "choose") { showReplace(c); return; }
  if (b.phase === "play" && b.current === "foe") { runAI(c); return; }
  if (first && b.phase === "play") banner(c, "Combat repris : à toi !", "me");
}

// Tour du dresseur adverse : il enchaîne ses actions, avec un petit temps de réflexion
async function runAI(c) {
  const token = c.token;
  const b = c.b;
  c.busy = true;
  paintControls(c);
  say(c, `${oppName(c)} joue…`);
  let guard = 0;
  while (b.phase === "play" && b.current === "foe") {
    await wait(c, 480);
    if (!ok(c, token)) return;
    let res = { ok: false, events: [] };
    try {
      res = step(b, "foe", guard++ < 14 ? aiAction(b, "foe") : { type: "end" });
      if (!res.ok) res = step(b, "foe", { type: "end" });
    } catch (e) {
      console.error(e);
      try { res = step(b, "foe", { type: "end" }); } catch (err) { break; }
    }
    if (!res.ok) break;
    save(c);
    await play(c, res.events, token);
    if (!ok(c, token)) return;
  }
  c.busy = false;
  paint(c, b);
  // Sécurité : si le tour adverse n'a pas pu se terminer, on ne relance pas en boucle
  if (!(b.phase === "play" && b.current === "foe")) advance(c, false);
}

// ============================================================
// Rejouer les événements du moteur
// ============================================================
// Centre d'un Pokémon (actif ou sur le banc), mesuré par rapport au terrain
function place(c, side, idx, v) {
  const s = v[side];
  const r = c.$.spot[side].__r;
  const node = (idx === s.active && r ? r.mon : null) || (c.bench[side][idx] && !c.bench[side][idx].root.hidden ? c.bench[side][idx].root : null) || c.$.spot[side];
  const box = node.getBoundingClientRect();
  const field = c.$.field.getBoundingClientRect();
  return { x: box.left + box.width / 2 - field.left, y: box.top + box.height / 2 - field.top, w: box.width, h: box.height, node };
}

// Texte qui s'envole au-dessus d'un Pokémon (« -120 », « +1 ✦ », « Poison »…)
function float(c, p, content, cls = "") {
  const node = el(html`<div class="cb-float ${cls}" style="left:${Math.round(p.x)}px;top:${Math.round(p.y - p.h * 0.2)}px">${content}</div>`);
  c.$.floats.append(node);
  const a = anim(c, node, [
    { opacity: 0, transform: "translate(-50%, -20%) scale(0.6)" },
    { opacity: 1, transform: "translate(-50%, -60%) scale(1.1)", offset: 0.16 },
    { opacity: 1, transform: "translate(-50%, -100%) scale(1)", offset: 0.7 },
    { opacity: 0, transform: "translate(-50%, -150%) scale(1)" }
  ], 1250, { easing: "ease-out", fill: "forwards" });
  if (a) a.onfinish = () => node.remove(); else node.remove();
}

function banner(c, content, side, big) {
  const node = c.$.banner;
  node.className = `cb-banner${side ? ` side-${side}` : ""}${big ? " is-big" : ""}`;
  render(node, html`<span>${content}</span>`);
  if (c.bannerAnim) c.bannerAnim.cancel();
  c.bannerAnim = anim(c, node, [
    { opacity: 0, transform: "translateY(8px) scale(0.94)" },
    { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.12 },
    { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.8 },
    { opacity: 0, transform: "translateY(-6px) scale(1)" }
  ], big ? 1250 : 1100, { easing: "ease-out" });
}

function shake(c, strong) {
  if (REDUCED_MOTION) return;
  const d = strong ? 9 : 4;
  anim(c, c.$.field, [
    { transform: "translate(0, 0)" }, { transform: `translate(${-d}px, ${d / 2}px)` }, { transform: `translate(${d}px, ${-d / 2}px)` },
    { transform: `translate(${-d / 2}px, ${d / 3}px)` }, { transform: "translate(0, 0)" }
  ], strong ? 380 : 260, { easing: "linear" });
}
function zoom(c) {
  if (REDUCED_MOTION) return;
  anim(c, c.$.field, [{ transform: "scale(1)" }, { transform: "scale(1.05)", offset: 0.3 }, { transform: "scale(1)" }], 400);
}
function flash(c, color) {
  c.$.flash.style.setProperty("--fc", color);
  anim(c, c.$.flash, [{ opacity: 0 }, { opacity: REDUCED_MOTION ? 0.25 : 0.6, offset: 0.15 }, { opacity: 0 }], 520, { easing: "ease-out" });
}
// Ambiance de l'élément : le terrain se teinte un instant (feu, nuit, orage…)
function mood(c, type, ms) {
  const dark = type === "ult" || type === "Spectre" || type === "Ténèbres" || type === "Psy" || type === "Dragon";
  c.$.mood.style.setProperty("--fc", type === "ult" ? GOLD : typeColor(type));
  c.$.mood.classList.toggle("is-dark", dark);
  anim(c, c.$.mood, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], ms, { easing: "ease-in-out" });
}

async function coinFlip(c, heads, why) {
  const start = why === "start";
  const label = start ? "Pile ou face : qui commence ?" : why === "conf" ? "Confusion : pile ou face…" : "Pile ou face…";
  const node = el(html`<div class="cb-coinbox"><p>${label}</p><div class="cb-coin"><span>★</span><span class="is-tails">☾</span></div><p class="cb-coin-res"></p></div>`);
  c.$.floats.append(node);
  anim(c, node, [{ opacity: 0 }, { opacity: 1 }], 160);
  // Pile : la pièce s'arrête côté étoile ; face : côté lune (un demi-tour de plus)
  const end = (start ? 5 : 3) * 360 + (heads ? 0 : 180);
  anim(c, node.querySelector(".cb-coin"), [
    { transform: "translateY(0) rotateY(0deg)" },
    { transform: `translateY(-44px) rotateY(${end / 2}deg)`, offset: 0.5 },
    { transform: `translateY(0) rotateY(${end}deg)` }
  ], start ? 1100 : 780, { easing: "cubic-bezier(0.3, 0.6, 0.4, 1)", fill: "forwards" });
  sfx.tap();
  await wait(c, start ? 1150 : 820);
  node.querySelector(".cb-coin-res").textContent = start
    ? (heads ? "Pile ★ : tu commences !" : "Face ☾ : l'adversaire commence.")
    : (heads ? "Pile ★ !" : "Face ☾…");
  say(c, start ? (heads ? "Pile : tu commences !" : "Face : l'adversaire commence.") : (heads ? "Pile !" : "Face…"));
  await wait(c, start ? 800 : 480);
  anim(c, node, [{ opacity: 1 }, { opacity: 0 }], 200, { fill: "forwards" });
  await wait(c, 200);
  node.remove();
}

async function play(c, events, token) {
  for (const e of events) {
    if (!ok(c, token)) return;
    try {
      await playOne(c, e);
    } catch (err) {
      // Un souci d'animation ne doit jamais bloquer le combat : on affiche l'état et on continue
      console.error(err);
      if (ok(c, token)) paint(c, e.after);
    }
  }
}

async function playOne(c, e) {
  const v = e.after;
  const side = e.side;
  switch (e.t) {
    case "reveal":
      paint(c, v);
      banner(c, "Que le combat commence !", null, true);
      say(c, "Que le combat commence !");
      await wait(c, 850);
      break;
    case "turn": {
      paint(c, v);
      const text = side === "me" ? "À toi de jouer !" : `Tour de ${oppName(c)}`;
      banner(c, text, side, true);
      say(c, side === "me" ? text : `${oppName(c)} joue…`);
      await wait(c, 800);
      break;
    }
    case "coin":
      await coinFlip(c, e.heads, e.why);
      break;
    case "draw":
      paint(c, v);
      if (side === "me") {
        const items = c.$.hand.querySelectorAll("button.cb-item");
        pop(c, items[items.length - 1]);
        say(c, `Tu pioches : ${ITEM_DEFS[e.item].name}.`);
      } else pop(c, c.$.foeHand);
      await wait(c, side === "me" ? 330 : 170);
      break;
    case "astre": {
      const to = place(c, side, e.idx, v);
      const field = c.$.field.getBoundingClientRect();
      const from = side === "me" ? { x: field.width / 2, y: field.height + 20 } : { x: field.width - 30, y: -10 };
      await settle(c, c.fx.star(from, to, "#ffd166", false), 900);
      paint(c, v);
      c.fx.burst(to.x, to.y, "#ffd166", 14, 46);
      float(c, to, "+1 ✦", "is-astre");
      tone({ f: 1180, to: 1570, dur: 0.12, vol: 0.05 });
      say(c, `${side === "me" ? "Tu poses" : `${oppName(c)} pose`} un Astre sur ${monName(v[side].mons[e.idx])}.`);
      await wait(c, 320);
      break;
    }
    case "item": {
      const def = ITEM_DEFS[e.item];
      const look = ITEM_LOOK[e.item];
      const node = el(html`<div class="cb-itemshow side-${side}" style="--ic:${look.color}">${icon(look.icon)}<strong>${def.name}</strong><small>${def.text}</small></div>`);
      c.$.floats.append(node);
      anim(c, node, [{ opacity: 0, transform: "translate(-50%, -40%) scale(0.85)" }, { opacity: 1, transform: "translate(-50%, -50%) scale(1)" }], 220);
      paint(c, v);
      say(c, `${side === "me" ? "Tu utilises" : `${oppName(c)} utilise`} ${def.name}.`);
      sfx.tap();
      await wait(c, 880);
      anim(c, node, [{ opacity: 1 }, { opacity: 0 }], 200, { fill: "forwards" });
      await wait(c, 180);
      node.remove();
      break;
    }
    case "boost":
      banner(c, "Poudre d'étoile : +30 % de dégâts !", side);
      await wait(c, 450);
      break;
    case "attack": {
      const m = v[side].mons[e.idx];
      const inf = infoOf(m);
      const mv = moveOf(inf, e.move);
      const color = typeColor(mv.type);
      const os = otherSide(side);
      const from = place(c, side, e.idx, v);
      const to = place(c, os, v[os].active, v);
      const mon = from.node;
      const dir = side === "me" ? 1 : -1;
      if (mv.ult) {
        // Frappe Stellaire : écran assombri, l'énergie converge, puis un rayon géant
        banner(c, html`<b class="cb-gold">FRAPPE STELLAIRE</b> de ${inf.card.dex.name} !`, side, true);
        say(c, `${inf.card.dex.name} lance sa Frappe Stellaire !`);
        mood(c, "ult", 1900);
        anim(c, mon, [{ transform: "scale(1)" }, { transform: "scale(1.14) translateY(-6px)", offset: 0.7 }, { transform: "scale(1)" }], 1050);
        tone({ f: 180, to: 900, dur: 0.9 / c.speed, type: "sawtooth", vol: 0.03 });
        paint(c, v);
        await settle(c, c.fx.ultimate(mv.type, from, to), 2400);
        flash(c, GOLD);
        shake(c, true);
        break;
      }
      banner(c, html`${inf.card.dex.name} utilise <b style="color:${color}">${mv.name}</b> !`, side);
      say(c, `${inf.card.dex.name} utilise ${mv.name} !`);
      const heavy = e.move >= 1;
      if (heavy) {
        // Grosse attaque : l'énergie de l'élément se concentre d'abord sur le Pokémon
        mood(c, mv.type, 1300);
        anim(c, mon, [{ transform: "scale(1)" }, { transform: "scale(1.1)", offset: 0.6 }, { transform: "scale(1)" }], 800);
        await settle(c, c.fx.charge(mv.type, from, 460), 900);
        flash(c, color);
      } else {
        anim(c, mon, [{ transform: "translateX(0)" }, { transform: `translateX(${dir * 26}px) scale(1.05)`, offset: 0.4 }, { transform: "translateX(0)" }], 400);
        await wait(c, 120);
      }
      noise({ dur: 0.14, from: heavy ? 700 : 1800, to: heavy ? 2600 : 900, vol: 0.05 });
      await settle(c, c.fx.attack(mv.type, from, to, heavy), 1200);
      break;
    }
    case "damage": {
      const p = place(c, side, e.idx, v);
      const dir = side === "me" ? -1 : 1;
      anim(c, p.node, [
        { transform: "translateX(0)", opacity: 1 }, { transform: `translateX(${dir * 12}px) rotate(${dir * 3}deg)`, opacity: 0.55, offset: 0.2 },
        { transform: `translateX(${-dir * 6}px)`, opacity: 1, offset: 0.5 }, { transform: "translateX(0)", opacity: 1 }
      ], 380);
      if (e.tick) c.fx.status(e.tick, p.x, p.y);
      else if (e.splash) c.fx.impact(e.type || "Sol", p.x, p.y, 0.6);
      else if (e.self) c.fx.status("conf", p.x, p.y);
      else c.fx.impact(e.type || "Normal", p.x, p.y, e.ult ? 2.2 : e.crit ? 2 : e.heavy ? 1.5 : 1);
      if (e.crit) {
        flash(c, "#ffffff");
        shake(c, true);
        zoom(c);
        banner(c, html`<b class="cb-crit">COUP CRITIQUE !</b>`, null, true);
        tone({ f: 900, to: 300, dur: 0.2, type: "square", vol: 0.04 });
      } else if (e.big || e.heavy) shake(c, e.big);
      noise({ dur: e.big || e.crit ? 0.22 : 0.12, from: 900, to: 160, vol: e.splash || e.tick ? 0.05 : 0.1 });
      if (!e.splash && !e.tick) haptic(e.big || e.crit ? [12, 30, 12] : 8);
      paint(c, v);
      const name = monName(v[side].mons[e.idx]);
      let extra = "";
      let cls = "is-dmg" + (e.crit ? " is-crit" : "");
      if (e.mult > 1.01) { extra = "Super efficace !"; cls += " is-super"; }
      else if (e.mult < 0.99) { extra = "Peu efficace…"; cls += " is-weak"; }
      else if (e.tick) extra = e.tick === "psn" ? "Poison" : "Brûlure";
      else if (e.self) extra = "Confusion";
      else if (e.sky && !e.splash) extra = "Ciel du jour";
      float(c, p, html`-${e.amount}${extra ? html`<small>${extra}</small>` : ""}`, cls);
      if (!e.splash) say(c, `${name} perd ${e.amount} PV.${extra ? ` ${extra}` : ""}`);
      await wait(c, e.splash ? 220 : 600);
      break;
    }
    case "heal": {
      paint(c, v);
      const p = place(c, side, e.idx, v);
      c.fx.heal(p.x, p.y);
      float(c, p, `+${e.amount}`, "is-heal");
      tone({ f: 520, to: 880, dur: 0.18, vol: 0.05 });
      say(c, `${monName(v[side].mons[e.idx])} récupère ${e.amount} PV.`);
      await wait(c, 480);
      break;
    }
    case "status": {
      paint(c, v);
      const label = e.status === "cure" ? "Soigné" : STATUS_LABELS[e.status];
      const p = place(c, side, e.idx, v);
      c.fx.status(e.status, p.x, p.y);
      float(c, p, html`<span style="color:${STATUS_COLOR[e.status] || "#fff"}">${label}</span>`, "is-status");
      say(c, `${monName(v[side].mons[e.idx])} : ${label}.`);
      await wait(c, 520);
      break;
    }
    case "discard":
      paint(c, v);
      float(c, place(c, side, e.idx, v), "-1 ✦", "is-discard");
      await wait(c, 400);
      break;
    case "text": {
      const p = place(c, side, v[side].active, v);
      float(c, { ...p, y: p.y - p.h * 0.25 }, e.text, "is-status");
      say(c, e.text);
      await wait(c, 560);
      break;
    }
    case "ko": {
      const p = place(c, side, e.idx, v);
      const m = v[side].mons[e.idx];
      anim(c, p.node, [{ opacity: 1, transform: "translateY(0) scale(1)" }, { opacity: 0, transform: "translateY(26px) scale(0.82)" }], 620, { fill: "forwards", easing: "ease-in" });
      c.fx.ko(p.x, p.y, infoOf(m).color);
      flash(c, "#ffffff");
      shake(c, true);
      banner(c, `${monName(m)} est K.O. !`, side, true);
      say(c, `${monName(m)} est K.O. !`);
      tone({ f: 320, to: 60, dur: 0.45, type: "sawtooth", vol: 0.05 });
      haptic([20, 40, 20]);
      await wait(c, 880);
      // Les bancs gardent leur place : on annule le fondu avant de les griser
      for (const a of p.node.getAnimations ? p.node.getAnimations() : []) a.cancel();
      paint(c, v);
      break;
    }
    case "eclat": {
      const target = c.$.eclats[side];
      const r = target.getBoundingClientRect();
      const field = c.$.field.getBoundingClientRect();
      await settle(c, c.fx.star({ x: field.width / 2, y: field.height / 2 }, { x: r.left + r.width / 2 - field.left, y: r.top + r.height / 2 - field.top }, "#ffd166", true), 1000);
      paint(c, v);
      pop(c, target);
      sfx.coin();
      await wait(c, 360);
      break;
    }
    case "switch": {
      if (e.reason !== "ko") {
        const r = c.$.spot[side].__r;
        const dir = side === "me" ? -1 : 1;
        if (r) anim(c, r.mon, [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: `translateX(${dir * 34}px)` }], 300, { fill: "forwards" });
        await wait(c, 320);
      }
      paint(c, v);
      const name = monName(v[side].mons[e.idx]);
      const text = side === "me" ? `En avant, ${name} !` : `${oppName(c)} envoie ${name} !`;
      banner(c, text, side);
      say(c, text);
      await wait(c, 620);
      break;
    }
    case "ultready": {
      paint(c, v);
      const r = c.$.spot[side].__r;
      if (r) pop(c, r.gauge);
      const text = side === "me" ? "Jauge Stellaire pleine : Frappe Stellaire prête !" : "La Jauge Stellaire adverse est pleine !";
      banner(c, text, side);
      say(c, text);
      if (side === "me") sfx.good();
      await wait(c, side === "me" ? 720 : 460);
      break;
    }
    case "over":
      await wait(c, 300);
      break;
    default:
      break;
  }
}

// ============================================================
// Panneaux : départ, remplacement, fin, quitter
// ============================================================
function showPanel(c, layer, content) {
  render(layer, content);
  layer.__h = null;
  layer.hidden = false;
  layer.scrollTop = 0;
  anim(c, layer.firstElementChild, [{ opacity: 0, transform: "translateY(14px) scale(0.97)" }, { opacity: 1, transform: "translateY(0) scale(1)" }], 240);
}
function hidePanel(c, layer) {
  layer.hidden = true;
  layer.replaceChildren();
}

const pickBtn = (m, i, act, sub) => {
  const inf = infoOf(m);
  return html`<button class="cb-pick" type="button" data-act="${act}" data-idx="${i}" style="--tc:${inf.color}">
    ${sprite(m)}
    <strong>${inf.card.dex.name}</strong>
    <span>${sub}</span>
    ${typeChips(inf.card)}
  </button>`;
};

function showIntro(c) {
  const b = c.b;
  const opp = c.opp;
  showPanel(c, c.$.layer, html`
    <div class="cb-panel cb-intro">
      <div class="cb-vs">
        ${portrait(c, "is-big")}
        <div><small>${opp.training ? "Combat d'entraînement" : "Défi de l'Arène"}</small><strong>${oppName(c)}</strong><span>Récompense : ${opp.rewardText}</span></div>
      </div>
      ${b.sky ? html`<p class="cb-intro-sky" style="--tc:${typeColor(b.sky)}"><i></i><b>${ARENA_SKIES[b.sky]}</b> : attaques ${b.sky} +20 %</p>` : ""}
      <div class="cb-foe-preview" aria-label="L'équipe adverse">${b.foe.mons.map(m => html`<span style="--tc:${infoOf(m).color}">${sprite(m)}</span>`)}</div>
      <h3>Choisis ton Pokémon de départ</h3>
      <p class="cb-panel-text">Pose 1 <b>Astre ✦</b> par tour pour charger tes attaques, utilise tes <b>objets</b>, et mets <b>${ECLATS_TO_WIN} Pokémon K.O.</b> pour gagner.</p>
      <div class="cb-pick-grid">${b.me.mons.map((m, i) => pickBtn(m, i, "starter", `${infoOf(m).maxHp} PV · Nv ${m.lvl}`))}</div>
      <button class="btn btn-sm btn-ghost" type="button" data-act="rules">Comment jouer ?</button>
    </div>`);
  say(c, "Choisis ton Pokémon de départ.");
  // Première fois : on explique les règles avant de choisir
  if (readPref(RULES_SEEN_KEY) !== "1") showRules(c);
}

function pickStarter(c, idx) {
  if (c.busy || c.b.phase !== "setup" || !c.b.me.mons[idx]) return;
  hidePanel(c, c.$.layer);
  run(c, { type: "starter", idx });
}

function showReplace(c) {
  const b = c.b;
  showPanel(c, c.$.layer, html`
    <div class="cb-panel cb-replace">
      <h3>Ton Pokémon est K.O. !</h3>
      <p class="cb-panel-text">Choisis qui entre sur le terrain.</p>
      <div class="cb-pick-grid">${benchIdx(b, "me").map(i => {
        const m = b.me.mons[i];
        return pickBtn(m, i, "replace", `${m.hp} / ${infoOf(m).maxHp} PV${m.astres ? ` · ✦${m.astres}` : ""}`);
      })}</div>
    </div>`);
  say(c, "Choisis qui entre sur le terrain.");
}

function pickReplacement(c, idx) {
  if (c.busy || c.b.phase !== "choose") return;
  hidePanel(c, c.$.layer);
  run(c, { type: "replace", idx });
}

function showQuit(c) {
  const training = c.opp.training;
  showPanel(c, c.$.over, html`
    <div class="cb-panel cb-quit">
      <h3>Quitter le combat ?</h3>
      <button class="btn btn-gold btn-block" type="button" data-act="resume">Continuer le combat</button>
      <button class="btn btn-block" type="button" data-act="pause">Reprendre plus tard</button>
      <p class="hint">Le combat est gardé jusqu'à minuit : tu le retrouves dans l'Arène.</p>
      <button class="btn btn-danger btn-block" type="button" data-act="forfeit">${training ? "Arrêter l'entraînement" : "Abandonner"}</button>
      ${training ? "" : html`<p class="hint">Abandonner compte comme une défaite : ton essai du jour est utilisé.</p>`}
    </div>`);
}

async function forfeit(c) {
  const training = c.opp.training;
  const yes = await confirmDialog({
    title: training ? "Arrêter l'entraînement ?" : "Abandonner le combat ?",
    text: training ? "Tu pourras en relancer un quand tu veux." : "Il comptera comme une défaite (ton essai du jour est utilisé).",
    ok: training ? "Arrêter" : "Abandonner",
    danger: true
  });
  if (!yes || cb !== c || !c.alive || c.b.phase === "over") return;
  // On arrête net les animations en cours avant d'afficher le bilan
  c.token += 1;
  flushWaits(c);
  c.mode = null;
  c.busy = true;
  try { step(c.b, "me", { type: "forfeit" }); } catch (e) { console.error(e); }
  save(c);
  hidePanel(c, c.$.over);
  paint(c, c.b);
  showEnd(c);
}

function showEnd(c) {
  const b = c.b;
  const opp = c.opp;
  const win = b.winner === "me";
  c.busy = true;
  settle2(c);
  const res = c.result || {};
  const st = b.stat || { me: { dmg: 0, best: {} }, foe: { dmg: 0, best: {} } };
  // Meilleur Pokémon : celui qui a infligé le plus de dégâts
  let mvp = null;
  let mvpDmg = 0;
  for (const [k, dmg] of Object.entries(st.me.best || {})) {
    if (dmg > mvpDmg && b.me.mons[Number(k)]) { mvpDmg = dmg; mvp = b.me.mons[Number(k)]; }
  }
  const reason = b.winnerReason;
  const loseText = reason === "quit" ? (opp.training ? "Entraînement arrêté." : "Tu as abandonné le combat.")
    : opp.training ? "Pas grave, c'était pour s'entraîner : change ton équipe et recommence !"
    : "Améliore tes cartes et joue avec les types pour prendre ta revanche demain !";
  const bonus = res.bonusCard;
  hidePanel(c, c.$.over);
  showPanel(c, c.$.layer, html`
    <div class="cb-panel cb-end ${win ? "is-win" : "is-lose"}">
      <div class="cb-end-title">${win ? "Victoire !" : "Défaite"}</div>
      <div class="cb-end-score"><b>${b.me.eclats}</b><i></i><b>${b.foe.eclats}</b></div>
      <p class="cb-panel-text">${win ? `Tu as battu ${oppName(c)} !` : loseText}${reason === "time" ? " (Combat trop long : on a compté les Éclats.)" : ""}</p>
      ${win && !opp.training ? html`
        <div class="cb-reward">
          <small>Récompense</small>
          <strong>${opp.rewardText}</strong>
          ${res.perfect ? html`<em>Victoire parfaite : +${PERFECT_BONUS} pièces</em>` : ""}
          ${bonus ? html`<em>Carte gagnée : ${bonus.dex.name} ✦ (${bonus.rarity})</em><div class="cb-reward-card">${cardHTML(bonus, { mini: true, eager: true })}</div>` : ""}
        </div>` : ""}
      <div class="cb-end-stats">
        <div><b>${fmt(st.me.dmg)}</b><span>dégâts infligés</span></div>
        <div><b>${fmt(st.foe.dmg)}</b><span>dégâts reçus</span></div>
        <div><b>${b.me.mons.filter(m => !m.ko).length} / ${b.me.mons.length}</b><span>Pokémon debout</span></div>
      </div>
      ${mvp ? html`<div class="cb-mvp" style="--tc:${infoOf(mvp).color}">${sprite(mvp)}<div><small>Meilleur Pokémon</small><strong>${monName(mvp)}</strong><span>${fmt(mvpDmg)} dégâts</span></div></div>` : ""}
      ${opp.training ? html`<button class="btn btn-block" type="button" data-act="again">Rejouer</button>` : ""}
      <button class="btn btn-gold btn-block" type="button" data-act="close">Continuer</button>
    </div>`);
  say(c, win ? "Victoire !" : "Défaite.");
  if (win) sfx.good(); else sfx.bad();
  if (win && !REDUCED_MOTION) {
    // Quelques gerbes de couleur pour fêter ça
    const token = c.token;
    const field = c.$.field.getBoundingClientRect();
    const colors = ["#ffd166", "#ff5fa8", "#4fd8ff", "#36e0a0", "#8f7cff"];
    (async () => {
      for (const color of colors) {
        if (!ok(c, token)) return;
        c.fx.burst(field.width * (0.2 + Math.random() * 0.6), field.height * (0.15 + Math.random() * 0.5), color, 22, 120);
        await wait(c, 220);
      }
    })();
  }
}

// Entraînement : on relance un combat dans le même écran
function rematch(c) {
  if (!c.hooks.rematch) return;
  const next = c.hooks.rematch();
  if (!next) { c.stage.close(); return; }
  c.b = next;
  c.opp = findOpponent(next.opp) || c.opp;
  begin(c);
}

// ============================================================
// Fenêtres : « Comment jouer » et fiche d'un Pokémon
// ============================================================
function showRules(c) {
  if (c.sheet) return;
  writePref(RULES_SEEN_KEY, "1");
  const row = (color, name, text) => html`<li><i style="--c:${color}"></i><div><b>${name}</b><p>${text}</p></div></li>`;
  c.sheet = openSheet({
    title: "Comment jouer",
    className: "cb-rules",
    onClose: () => { c.sheet = null; },
    body: html`
      <p class="cb-rule-goal"><b>But :</b> mets <b>${ECLATS_TO_WIN} Pokémon adverses K.O.</b> Chaque K.O. te donne 1 Éclat ✦ (en haut de l'écran).</p>
      <h4>Ton tour, en 3 étapes</h4>
      <ol>
        <li><b>Pose ton Astre ✦</b> (1 par tour) sur ton Pokémon du terrain ou du banc. Les Astres restent posés.</li>
        <li><b>Objets et retraite</b> (facultatif) : tu pioches 1 objet par tour. La retraite échange ton Pokémon avec un du banc (elle coûte parfois des Astres).</li>
        <li><b>Attaque</b> : il faut assez d'Astres sur ton Pokémon. Attaquer termine ton tour. Pas envie ? Touche « Passer ».</li>
      </ol>
      <h4>Les 2 attaques</h4>
      <p>La <b>petite</b> coûte 1 Astre. La <b>grosse</b> coûte 2 ou 3 Astres et a un effet en plus (touche ton Pokémon pour le lire). Le chiffre à droite du bouton = les dégâts prévus.</p>
      <p><b class="up">Super efficace</b> : le type de l'attaque est fort contre la cible (plus de dégâts). <b class="down">Peu efficace</b> : l'inverse.</p>
      <h4>Jauge Stellaire</h4>
      <p>Elle se remplit quand ton Pokémon frappe et surtout quand il encaisse des coups. Pleine, elle débloque la <b>Frappe Stellaire</b> : gratuite (0 Astre), très puissante et jamais « peu efficace ». Garde-la pour finir un Pokémon ou retourner un combat !</p>
      <h4>Ciel du jour</h4>
      <p>Chaque jour, un type est à l'honneur : ses attaques font <b>+20 %</b> de dégâts, pour toi comme pour les dresseurs. Il est affiché en haut du combat.</p>
      <h4>Objets</h4>
      <ul class="cb-rule-list">${Object.keys(ITEM_DEFS).map(k => row(ITEM_LOOK[k].color, ITEM_DEFS[k].name, ITEM_DEFS[k].text))}</ul>
      <h4>Effets</h4>
      <ul class="cb-rule-list">
        ${row(STATUS_COLOR.psn, "Poison", "perd 10 % de ses PV à chaque tour")}
        ${row(STATUS_COLOR.brn, "Brûlure", "perd des PV pendant 3 tours")}
        ${row(STATUS_COLOR.par, "Paralysie", "ne peut ni attaquer ni battre en retraite au prochain tour")}
        ${row(STATUS_COLOR.conf, "Confusion", "pile ou face à chaque attaque (face : il se blesse)")}
        ${row(STATUS_COLOR.chill, "Givre", "sa prochaine attaque fait 40 % de dégâts en moins")}
        ${row(STATUS_COLOR.shield, "Protégé", "subit 40 % de dégâts en moins")}
        ${row(STATUS_COLOR.dodge, "Esquive", "évite la prochaine attaque")}
      </ul>
      <h4>Bon à savoir</h4>
      <p>Touche un Pokémon (terrain ou banc) pour voir sa fiche et l'effet de ses attaques. Les cartes améliorées (niveau) sont plus fortes en combat.</p>
      <p>Le bouton <b>×1 / ×2</b> en haut accélère les animations. Tu peux fermer le combat et le reprendre plus tard dans la journée.</p>`,
    foot: html`<button class="btn btn-gold" type="button" data-act="rules-ok">J'ai compris</button>`
  });
  on(c.sheet.node, "click", '[data-act="rules-ok"]', () => { if (c.sheet) c.sheet.close(); });
}

function showMonSheet(c, side, idx) {
  if (c.sheet) return;
  const m = c.b[side].mons[idx];
  if (!m) return;
  const inf = infoOf(m);
  const moves = [inf.moves[0], inf.moves[1], moveOf(inf, ULT_MOVE)];
  c.sheet = openSheet({
    title: `${inf.card.dex.name}${side === "foe" ? " (adverse)" : ""}`,
    className: "cb-monsheet",
    onClose: () => { c.sheet = null; },
    body: html`
      <div class="cb-ms">
        <div class="cb-ms-card">${cardHTML(inf.card, { level: m.lvl, eager: true })}</div>
        <div class="cb-ms-info">
          <p class="cb-ms-line"><b>${m.ko ? "K.O." : `${m.hp} / ${inf.maxHp} PV`}</b> · ${astres(m.astres)} · Retraite : ${inf.retreat ? astres(inf.retreat) : "gratuite"}</p>
          <div class="cb-sts is-static">${statusChips(m)}</div>
          <ul class="cb-ms-moves">${moves.map(mv => html`
            <li style="--tc:${typeColor(mv.type)}">
              <span class="cb-pips">${mv.ult ? html`<em>Jauge</em>` : pips(mv.cost, mv.cost)}</span>
              <div><strong>${mv.name}</strong> <small>${mv.type}</small>${mv.text ? html`<p>${mv.text}</p>` : ""}</div>
            </li>`)}</ul>
        </div>
      </div>`
  });
}
