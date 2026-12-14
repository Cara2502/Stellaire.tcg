// ============================================================
// Stellaire TCG — Ouverture d'un booster (plein écran)
// 1. Le booster : on le déchire en glissant le doigt (ou en touchant).
// 2. Un seul booster : les cartes arrivent une à une, la meilleure en
//    dernier. Comme sur Kirameki, les cartes ordinaires arrivent déjà
//    face visible (une tape et on passe) ; seules les belles arrivent de
//    dos et se retournent, en deux temps (le dos pivote sur la tranche,
//    la face arrive de l'autre côté). Pas de vraie 3D : c'est fluide.
//    Plusieurs boosters : grille, les belles cartes restent cachées
//    jusqu'à ce qu'on les touche.
// 3. Le récapitulatif, avec « Encore un ».
// Les cartes sont déjà dans la collection quand cet écran s'ouvre :
// le fermer à n'importe quel moment ne fait rien perdre.
// ============================================================
import { html, render, el, on, icon, plural } from "../core/dom.js";
import { REDUCED_MOTION } from "../core/config.js";
import { openStage, toast, haptic } from "../core/ui.js";
import { sfx, soundOn, toggleSound } from "../core/sound.js";
import { RARITY, rarityRank, rarityTier, rarityKanji } from "../data/rarity.js";
import { artUrl } from "../data/dex.js";
import { megaImage } from "../data/megas.js";
import { packInfo, packsAvailable, openPacks } from "../game/packs.js";
import { cardHTML, cardBackHTML, cardName, attachTilt } from "./card.js";
import { packHTML } from "./pack.js";

const POWER = { common: 0, rare: 1, epic: 2, legend: 3, mythic: 4, mega: 5 };
const tierOf = card => card.mega ? "mega" : rarityTier(card.rarity);
const powerOf = card => POWER[tierOf(card)];
const isHit = card => powerOf(card) >= 2;
const colorOf = card => RARITY[card.rarity].color;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

let active = null;   // l'ouverture en cours
export const revealActive = () => !!active;

// result = { cards, packId, packs } renvoyé par openPacks()
export function startReveal(result, options = {}) {
  if (active) return;
  const stage = openStage({ className: "rv", onClose: () => finish() });
  render(stage.node, html`
    <canvas class="rv-fx" aria-hidden="true"></canvas>
    <div class="rv-flash" aria-hidden="true"></div>
    <header class="stage-top">
      <span class="rv-count"></span>
      <span class="rv-tools">
        <button class="btn btn-sm" type="button" data-act="skip">Tout voir</button>
        <button class="sheet-close" type="button" data-act="sound" aria-label="Son"></button>
      </span>
    </header>
    <div class="rv-center"></div>
    <footer class="rv-dock"></footer>`);

  const rv = active = {
    stage,
    node: stage.node,
    center: stage.node.querySelector(".rv-center"),
    dock: stage.node.querySelector(".rv-dock"),
    fx: makeFx(stage.node.querySelector(".rv-fx")),
    options,
    alive: true,
    untilt: null
  };
  paintSound(rv);
  on(rv.node, "click", "[data-act]", (e, btn) => {
    e.stopPropagation();
    const act = btn.dataset.act;
    if (act === "sound") { toggleSound(); paintSound(rv); }
    else if (act === "skip") showRecap(rv);
    else if (act === "close") stage.close();
    else if (act === "again") again(rv, Number(btn.dataset.n) || 1);
    else if (act === "all") revealAllHits(rv);
  });
  // Un seul écouteur pour les cartes, quel que soit le moment de l'ouverture
  on(rv.center, "click", ".rv-deck", () => deckTap(rv));
  on(rv.center, "click", ".rv-cell", async (e, cell) => {
    if (rv.phase === "grid") cellTap(rv, cell);
    else if (rv.phase === "recap") {
      // Dans le récapitulatif, toucher une carte ouvre sa fiche
      const { openCardSheet } = await import("./card-sheet.js");
      openCardSheet(cell.dataset.key);
    }
  });
  begin(rv, result);

  function finish() {
    rv.alive = false;
    rv.fx.stop();
    if (rv.untilt) rv.untilt();
    active = null;
    if (options.onClose) options.onClose();
  }
}

function paintSound(rv) {
  const btn = rv.node.querySelector('[data-act="sound"]');
  render(btn, icon(soundOn() ? "sound" : "mute"));
  btn.setAttribute("aria-label", soundOn() ? "Couper le son" : "Activer le son");
}

function setPhase(rv, phase) {
  rv.phase = phase;
  rv.node.dataset.phase = phase;
  rv.node.querySelector('[data-act="skip"]').hidden = phase === "recap";
}
// En haut à gauche : « 3/6 », puis le kanji et le nom du booster
const setCount = (rv, count) => {
  const info = packInfo(rv.packId);
  render(rv.node.querySelector(".rv-count"), html`${count ? html`<b>${count}</b>` : ""}<span><i>${info.kanji}</i>${rv.packs > 1 ? `${rv.packs} × ${info.short}` : info.short}</span>`);
};
const setTint = (rv, color) => rv.node.style.setProperty("--tint", color || "transparent");

// ---------- 1. Le booster ----------
function begin(rv, result) {
  rv.cards = result.cards;
  rv.packId = result.packId;
  rv.packs = result.packs || 1;
  rv.token = (rv.token || 0) + 1;
  // Paquet : la meilleure carte en dernier. Récapitulatif : les meilleures en haut.
  rv.order = result.cards.map((card, i) => ({ card, i })).sort((a, b) => rarityRank(a.card.rarity) - rarityRank(b.card.rarity) || a.i - b.i).map(x => x.card);
  rv.ready = preload(rv.cards);
  setPhase(rv, "pack");
  setTint(rv, "");
  render(rv.dock, "");
  setCount(rv, "");

  // La couleur de la plus belle carte se devine derrière le booster
  const best = rv.order[rv.order.length - 1];
  render(rv.center, html`
    <div class="rv-scene" aria-hidden="true"><span class="sun"></span><span class="waves"></span></div>
    <div class="rv-pack" style="--aura:${isHit(best) ? colorOf(best) : "transparent"}">
      <div class="rv-pack-aura"></div>
      ${packHTML(rv.packId, { eager: true, badge: rv.packs > 1 ? `×${rv.packs}` : "" })}
    </div>
    <p class="rv-hint">Glisse sur le booster pour le déchirer</p>`);

  const pack = rv.center.querySelector(".rv-pack");
  const token = rv.token;
  let startX = null;
  let progress = 0;
  let done = false;
  const setProgress = p => {
    progress = Math.max(0, Math.min(1, p));
    pack.style.setProperty("--tear", progress);
  };
  const tear = async () => {
    if (done) return;
    done = true;
    pack.classList.add("is-torn");
    sfx.tear();
    haptic(18);
    const hint = rv.center.querySelector(".rv-hint");
    const slow = setTimeout(() => { if (hint.isConnected) hint.textContent = "Préparation des cartes…"; }, 700);
    await Promise.all([rv.ready, wait(REDUCED_MOTION ? 0 : 520)]);
    clearTimeout(slow);
    if (!rv.alive || rv.token !== token || rv.phase !== "pack") return;
    if (rv.packs > 1) showGrid(rv); else showDeck(rv);
  };
  pack.addEventListener("pointerdown", e => {
    if (done) return;
    startX = e.clientX;
    pack.setPointerCapture(e.pointerId);
    pack.classList.add("is-held");
  });
  pack.addEventListener("pointermove", e => {
    if (startX === null || done) return;
    setProgress(Math.abs(e.clientX - startX) / (pack.offsetWidth * 0.7));
    if (progress >= 1) tear();
  });
  const release = () => {
    if (startX === null || done) return;
    startX = null;
    pack.classList.remove("is-held");
    // Un simple appui, ou une déchirure bien entamée : on ouvre
    if (progress < 0.06 || progress > 0.45) tear();
    else setProgress(0);
  };
  pack.addEventListener("pointerup", release);
  pack.addEventListener("pointercancel", () => { startX = null; pack.classList.remove("is-held"); setProgress(0); });
}

// Les images sont téléchargées et décodées pendant qu'on déchire le booster :
// quand une carte se retourne, son Pokémon est déjà prêt (plus d'image qui saute).
// On garde les images du dernier booster pour que le navigateur ne les jette pas.
let kept = [];
function preload(cards) {
  const urls = [...new Set(cards.map(c => c.mega ? megaImage(c.mega) : artUrl(c.dex.id, c.shiny)))];
  kept = urls.map(url => {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    return img;
  });
  const loads = kept.map(img => img.decode().catch(() => {}));
  return Promise.race([Promise.all(loads), wait(3000)]);
}

// ---------- 2a. Un booster : carte par carte ----------
function showDeck(rv) {
  setPhase(rv, "deck");
  sfx.thump();
  rv.index = 0;
  render(rv.center, html`
    <div class="rv-deck">
      <div class="rv-slot"></div>
    </div>
    <div class="rv-caption" aria-live="polite"></div>
    <div class="rv-trail">${rv.order.map(() => html`<i></i>`)}</div>`);
  dealCard(rv);
}

function dealCard(rv) {
  const card = rv.order[rv.index];
  const slot = rv.center.querySelector(".rv-slot");
  const left = rv.order.length - rv.index - 1;
  setCount(rv, `${rv.index + 1}/${rv.order.length}`);
  setTint(rv, "");
  render(rv.center.querySelector(".rv-caption"), html`<span class="rv-tap">Touche la carte pour la retourner</span>`);
  const faceUp = !isHit(card);
  render(slot, html`
    ${left > 0 ? html`<div class="rv-under" style="--n:${Math.min(3, left)}">${cardBackHTML()}</div>` : ""}
    <div class="rv-flip ${faceUp ? "" : "is-down is-hot"}" style="--rc:${colorOf(card)}">${faceUp ? cardHTML(card, { eager: true, count: 0 }) : cardBackHTML()}</div>`);
  rv.flipped = faceUp;
  rv.busy = false;
  if (faceUp) shown(rv, card, slot.querySelector(".rv-flip"));
}

// Une carte face visible : son trait dans la frise, sa légende, le reflet au doigt
function shown(rv, card, flip) {
  const dot = rv.center.querySelectorAll(".rv-trail i")[rv.index];
  if (dot) { dot.classList.add("on"); dot.style.setProperty("--c", colorOf(card)); }
  render(rv.center.querySelector(".rv-caption"), html`${captionHTML(card)}<span class="rv-tap">Touche pour continuer</span>`);
  if (!isHit(card)) sfx.reveal(card, true);
  if (rv.untilt) rv.untilt();
  rv.untilt = attachTilt(flip.querySelector(".card"));
}

async function deckTap(rv) {
  if (rv.busy || rv.phase !== "deck") return;
  const card = rv.order[rv.index];
  const flip = rv.center.querySelector(".rv-flip");
  if (!rv.flipped) {
    rv.busy = true;
    await revealCard(rv, flip, card);
    if (!rv.alive || rv.phase !== "deck") return;
    rv.flipped = true;
    rv.busy = false;
    shown(rv, card, flip);
    return;
  }
  // Carte déjà vue : elle part, la suivante arrive
  rv.busy = true;
  if (rv.untilt) { rv.untilt(); rv.untilt = null; }
  sfx.flip(0.05);
  flip.classList.add("is-leaving");
  await wait(REDUCED_MOTION ? 0 : 200);
  if (!rv.alive || rv.phase !== "deck") return;
  rv.index += 1;
  if (rv.index >= rv.order.length) showRecap(rv);
  else dealCard(rv);
}

// Sous la carte retournée : sa rareté en lettres espacées, son nom, « Nouveau »
const captionHTML = card => html`
  <span class="rv-rar" style="--rc:${colorOf(card)}"><i>${rarityKanji(card.rarity)}</i>${card.rarity}</span>
  <strong>${cardName(card)}${card.isNew ? html` <b class="rv-new">Nouveau</b>` : ""}</strong>`;

// Retourne une carte, avec une mise en scène selon sa rareté
async function revealCard(rv, flip, card, small = false) {
  const power = powerOf(card);
  const color = colorOf(card);
  if (power >= 3 && !REDUCED_MOTION) {
    // Grosse carte : elle se « charge » avant de se retourner
    const ms = power >= 5 ? 1100 : power === 4 ? 950 : 750;
    flip.classList.add("is-charging");
    sfx.charge(ms);
    haptic([20, 60, 20, 60, 30]);
    setTint(rv, color);
    await wait(ms);
    flip.classList.remove("is-charging");
    if (!rv.alive) return;
  }
  // 1. le dos pivote sur la tranche ; 2. la face arrive de l'autre côté et se pose
  if (!REDUCED_MOTION) {
    flip.classList.add("is-turning");
    sfx.flip(0.05);
    await wait(170);
    if (!rv.alive) return;
  }
  render(flip, cardHTML(card, { eager: true, count: 0 }));
  flip.classList.remove("is-turning", "is-down", "is-hot");
  flip.classList.add("is-landing");
  sfx.reveal(card, small);
  if (power >= 1) {
    const r = flip.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    setTint(rv, color);
    if (power >= 2) {
      flash(rv, color, power >= 3);
      haptic(power >= 3 ? [30, 40, 60] : 25);
    }
    if (!REDUCED_MOTION) {
      const colors = card.mega ? ["#ff9ad5", "#ffd98a", "#9effc9", "#7fd8ff", "#b48cff"] : card.shiny ? [color, "#fff3b0", "#ffffff"] : [color, "#ffffff"];
      rv.fx.burst(x, y, { colors, count: small ? 8 + power * 5 : [0, 12, 28, 54, 76, 96][power], speed: 3 + power * 1.6 });
      if (power >= 3) rv.node.classList.add("is-shaking");
      if (power >= 4) rv.fx.rain(colors, power >= 5 ? 70 : 46);
    }
  }
  await wait(REDUCED_MOTION ? 0 : 420);
  rv.node.classList.remove("is-shaking");
}

function flash(rv, color, strong) {
  const node = rv.node.querySelector(".rv-flash");
  node.style.setProperty("--c", color);
  node.classList.remove("on", "strong");
  void node.offsetWidth;
  node.classList.add("on");
  node.classList.toggle("strong", strong);
}

// ---------- 2b. Plusieurs boosters : la grille ----------
function showGrid(rv) {
  setPhase(rv, "grid");
  sfx.thump();
  const best = [...rv.order].reverse();
  rv.hitsLeft = best.filter(isHit).length;
  render(rv.center, html`
    <div class="rv-grid" style="--cols:${gridCols(best.length)}">${best.map((card, i) => html`
      <button class="rv-cell ${isHit(card) ? "is-hot" : ""}" type="button" data-i="${i}" style="--rc:${colorOf(card)}" aria-label="Carte cachée">${cardBackHTML()}</button>`)}
    </div>`);
  rv.gridCards = best;
  setCount(rv, `${best.length}`);
  paintGridDock(rv);

  // Les cartes ordinaires se retournent toutes seules, en cascade (les plus belles attendent)
  const cells = [...rv.center.querySelectorAll(".rv-cell")];
  const token = rv.token;
  const step = REDUCED_MOTION ? 0 : Math.max(18, Math.min(70, 1800 / cells.length));
  let delay = 350;
  for (let i = cells.length - 1; i >= 0; i--) {
    if (isHit(best[i])) continue;
    const cell = cells[i];
    setTimeout(() => {
      if (!rv.alive || rv.token !== token || rv.phase !== "grid") return;
      showCell(cell, best[i]);
      if ((i % 4) === 0) sfx.flip(0.03);
    }, delay);
    delay += step;
  }
  setTimeout(() => {
    if (rv.alive && rv.token === token && rv.phase === "grid" && rv.hitsLeft <= 0) showRecap(rv);
  }, delay + 500);
}

const gridCols = n => n <= 9 ? 3 : n <= 16 ? 4 : n <= 30 ? 5 : 6;

function showCell(cell, card) {
  if (cell.classList.contains("is-open")) return;
  cell.classList.add("is-open");
  cell.setAttribute("aria-label", cardName(card));
  render(cell, cardHTML(card, { mini: true, eager: true, flag: card.isNew ? "NEW" : "" }));
}

function paintGridDock(rv) {
  render(rv.dock, rv.hitsLeft > 0
    ? html`<p class="rv-dock-note">${plural(rv.hitsLeft, "belle carte cachée", "belles cartes cachées")} : touche-les</p>
           <button class="btn btn-gold" type="button" data-act="all"><span>Tout retourner</span></button>`
    : "");
}

// Une belle carte : elle s'ouvre en grand au centre
async function cellTap(rv, cell) {
  const card = rv.gridCards[Number(cell.dataset.i)];
  if (rv.busy || rv.phase !== "grid" || !card) return;
  if (cell.classList.contains("is-open")) return;
  // Une carte ordinaire se retourne sur place (elle ne compte pas parmi les belles cartes cachées)
  if (!isHit(card)) { showCell(cell, card); return; }
  rv.busy = true;
  const spot = el(html`
    <div class="rv-spot">
      <div class="rv-flip is-down is-hot" style="--rc:${colorOf(card)}">${cardBackHTML()}</div>
      <div class="rv-caption"></div>
    </div>`);
  rv.node.append(spot);
  await wait(REDUCED_MOTION ? 0 : 260);
  if (!rv.alive) return;
  await revealCard(rv, spot.querySelector(".rv-flip"), card);
  if (!rv.alive) return;
  render(spot.querySelector(".rv-caption"), html`${captionHTML(card)}<span class="rv-tap">Touche pour continuer</span>`);
  showCell(cell, card);
  rv.hitsLeft -= 1;
  spot.addEventListener("click", () => {
    spot.remove();
    setTint(rv, "");
    rv.busy = false;
    if (rv.phase !== "grid") return;
    if (rv.hitsLeft <= 0) showRecap(rv); else paintGridDock(rv);
  }, { once: true });
}

async function revealAllHits(rv) {
  if (rv.busy || rv.phase !== "grid") return;
  rv.busy = true;
  const cells = [...rv.center.querySelectorAll(".rv-cell:not(.is-open)")].reverse();
  for (const cell of cells) {
    if (!rv.alive || rv.phase !== "grid") return;
    const card = rv.gridCards[Number(cell.dataset.i)];
    showCell(cell, card);
    sfx.reveal(card, true);
    const r = cell.getBoundingClientRect();
    if (!REDUCED_MOTION) rv.fx.burst(r.left + r.width / 2, r.top + r.height / 2, { colors: [colorOf(card), "#fff"], count: 16, speed: 4 });
    await wait(REDUCED_MOTION ? 0 : 160);
  }
  rv.busy = false;
  rv.hitsLeft = 0;
  if (rv.alive && rv.phase === "grid") showRecap(rv);
}

// ---------- 3. Le récapitulatif ----------
function showRecap(rv) {
  if (rv.phase === "recap") return;
  if (rv.untilt) { rv.untilt(); rv.untilt = null; }
  rv.node.querySelectorAll(".rv-spot").forEach(n => n.remove());
  rv.busy = false;
  setPhase(rv, "recap");
  setTint(rv, "");
  const best = [...rv.order].reverse();
  const fresh = best.filter(c => c.isNew).length;
  const [top, ...rest] = best;
  setCount(rv, "");
  render(rv.center, html`
    <div class="rv-recap">
      <p class="kicker">Meilleure carte · ${top.rarity}</p>
      <h2>${fresh > 0 ? html`${plural(fresh, "nouvelle carte", "nouvelles cartes")}<em>&nbsp;!</em>` : html`Que des doublons<em>.</em>`}</h2>
      ${fresh > 0 ? "" : html`<p class="hint">Ils servent à améliorer tes cartes ou à gagner des pièces.</p>`}
      <button class="rv-cell rv-best is-open" type="button" data-key="${top.key}" aria-label="${cardName(top)}">${cardHTML(top, { eager: true, flag: top.isNew ? "NEW" : "" })}</button>
      ${rest.length ? html`<div class="rv-grid is-recap" style="--cols:${Math.min(5, rest.length)}">${rest.map(card => html`
        <button class="rv-cell is-open" type="button" data-key="${card.key}" aria-label="${cardName(card)}">${cardHTML(card, { mini: true, eager: true, flag: card.isNew ? "NEW" : "" })}</button>`)}
      </div>` : ""}
    </div>`);
  const have = packsAvailable(rv.packId);
  const n = Math.min(rv.packs, have);
  const many = Math.min(10, have);
  const info = packInfo(rv.packId);
  render(rv.dock, html`
    <button class="btn" type="button" data-act="close">Retour</button>
    ${have > 0 ? html`
      <button class="btn btn-gold" type="button" data-act="again" data-n="${n}"><span>Rouvrir${n > 1 ? ` ×${n}` : ""}</span></button>
      ${many > n ? html`<button class="btn rv-many" type="button" data-act="again" data-n="${many}">×${many}</button>` : ""}`
    : ""}`);
}

function again(rv, n) {
  const result = openPacks(rv.packId, n);
  if (result.error) { toast(result.error, "bad"); return; }
  begin(rv, result);
}

// ---------- Particules (un seul canevas, à l'arrêt quand il est vide) ----------
function makeFx(canvas) {
  const ctx = canvas.getContext("2d");
  const ratio = Math.min(1.5, devicePixelRatio || 1);
  let particles = [];
  let frame = 0;
  let width = 0;
  let height = 0;
  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
  };
  const loop = () => {
    frame = 0;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    particles = particles.filter(p => p.life > 0 && p.y < height + 30);
    for (const p of particles) {
      p.vy += p.g;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
      ctx.fillStyle = p.color;
      const s = p.size * (0.6 + p.life * 0.4);
      // Petite étoile à 4 branches
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s);
      ctx.quadraticCurveTo(p.x, p.y, p.x + s, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
      ctx.quadraticCurveTo(p.x, p.y, p.x - s, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (particles.length) frame = requestAnimationFrame(loop);
  };
  const kick = () => {
    if (!width || canvas.clientWidth !== width) resize();
    if (!frame) frame = requestAnimationFrame(loop);
  };
  return {
    burst(x, y, { colors, count, speed }) {
      for (let i = 0; i < Math.min(count, 160); i++) {
        const angle = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random());
        particles.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 1, g: 0.09, size: 2 + Math.random() * 5, life: 1, decay: 0.012 + Math.random() * 0.014, color: colors[i % colors.length] });
      }
      kick();
    },
    rain(colors, count) {
      kick();
      for (let i = 0; i < count; i++) {
        particles.push({ x: Math.random() * width, y: -20 - Math.random() * height * 0.6, vx: (Math.random() - 0.5) * 0.8, vy: 2 + Math.random() * 3, g: 0.02, size: 2 + Math.random() * 4, life: 1, decay: 0.004 + Math.random() * 0.004, color: colors[i % colors.length] });
      }
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      particles = [];
    }
  };
}
