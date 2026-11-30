// ============================================================
// Stellaire TCG — Cartes et boosters
// Tirages, affichage des cartes, révélation, classeur, missions.
// ============================================================

function addCardToCollection(dexId, isShiny) {
  const key = `${dexId}_${isShiny ? "S" : "N"}`;
  const prev = state.collection[key] || 0;
  const isNew = prev === 0;
  state.collection[key] = prev + 1;
  if (isNew) {
    updateMissionProgress("m-2", 1);
    updateMissionProgress("w-4", 1);
  }
  return isNew;
}

// Fait avancer une mission du jour ("m-…") ou une quête de la semaine ("w-…")
function updateMissionProgress(missionId, amount) {
  const isQuest = missionId.indexOf("w-") === 0;
  if (isQuest) ensureWeeklyReset(state); else ensureDailyMissionReset(state);
  const goal = (isQuest ? state.quests : state.missions).find(item => item.id === missionId);
  if (goal) goal.progress = Math.min(goal.target, goal.progress + amount);
}

function recordMinigamePlayed() {
  updateMissionProgress("m-3", 1);
  updateMissionProgress("m-7", 1);
}

// Toute dépense de pièces passe par ici (compte pour les succès)
function spendCoins(amount) {
  if (state.coins < amount) return false;
  state.coins -= amount;
  state.stats.coinsSpent += amount;
  return true;
}

// Un booster ouvert (standard ou spécial) : missions, quêtes et succès
function countBoosterOpened() {
  state.stats.boostersOpened += 1;
  updateMissionProgress("m-1", 1);
  updateMissionProgress("m-4", 1);
  updateMissionProgress("w-2", 1);
}

function rollStandardCard() {
  const r = Math.random();
  let isShiny = false;
  if (r < SHINY_CHANCE) {
    isShiny = true;
  }

  if (isShiny) {
    // On tire le palier UNE seule fois, puis un Pokémon de ce palier.
    const tierRoll = Math.random();
    let targetShiny = "Shiny R";
    if (tierRoll < SHINY_TIER_ODDS.stellaire) targetShiny = "Shiny Stellaire";
    else if (tierRoll < SHINY_TIER_ODDS.stellaire + SHINY_TIER_ODDS.ur) targetShiny = "Shiny UR";
    else if (tierRoll < SHINY_TIER_ODDS.stellaire + SHINY_TIER_ODDS.ur + SHINY_TIER_ODDS.sr) targetShiny = "Shiny SR";
    const pool = DEX.filter(d => getShinyRarity(d) === targetShiny);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || DEX[0];
    return { dex: chosen, shiny: true, rarity: getShinyRarity(chosen) };
  }

  const desiredRarity = rollNormalRarity();

  const candidates = DEX.filter(d => d.normalRarity === desiredRarity);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] || DEX[0];
  return { dex: chosen, shiny: false, rarity: chosen.normalRarity };
}

// Affiche les taux de drop sous le booster (tirés de js/config.js)
function renderOddsList() {
  const list = document.getElementById("oddsList");
  if (!list) return;
  const pct = n => `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
  const rows = [["✨ Shiny", SHINY_CHANCE]].concat(DROP_RATES.map(([r, c]) => [r, c * (1 - SHINY_CHANCE)]));
  list.innerHTML = rows.map(([label, c]) => `<li><span>${escapeHTML(label)}</span><strong>${pct(c)}</strong></li>`).join("");
}

function rollBigPackCard(index) {
  if (index % 3 === 0) {
    const mythList = DEX.filter(d => d.category === "mythical");
    const d = mythList[Math.floor(Math.random() * mythList.length)] || DEX[150];
    const shiny = index % 6 === 0;
    return { dex: d, shiny, rarity: shiny ? "Shiny Stellaire" : "Mythique" };
  }
  if (index % 2 === 0) {
    const legList = DEX.filter(d => d.category === "legendary");
    const d = legList[Math.floor(Math.random() * legList.length)] || DEX[143];
    const shiny = index % 4 === 0;
    return { dex: d, shiny, rarity: shiny ? "Shiny UR" : "Légendaire" };
  }
  const strongList = DEX.filter(d => d.normalRarity === "Ultra Rare");
  const d = strongList[Math.floor(Math.random() * strongList.length)] || DEX[148];
  return { dex: d, shiny: true, rarity: getShinyRarity(d) };
}

// Carte au style « Art Déco Royal » : cadre doré, fenêtre en arche et pierre de rareté.
// Toutes les tailles (classeur, révélation, fenêtre) sont proportionnelles à la largeur de la carte.
function buildCardElement(cardObj, options = {}) {
  const { ownedCount = 1, locked = false } = options;
  const dex = cardObj.dex;
  const key = `${dex.id}_${cardObj.shiny ? "S" : "N"}`;
  const level = options.level || getCardLevel(key);
  const upgradable = !locked && !options.noClick && (state.collection[key] || 0) > 0
    && canUpgradeCard({ dex, shiny: cardObj.shiny, rarity: cardObj.rarity, key });
  const card = document.createElement("div");
  card.className = "tcg-card" + (locked ? " locked" : "") + (cardObj.shiny ? " is-shiny" : "") + (upgradable ? " can-upgrade" : "");
  card.setAttribute("data-rarity", cardObj.rarity);

  const img = document.createElement("img");
  img.src = getSpriteUrl(dex.id, cardObj.shiny);
  img.alt = dex.name;
  img.loading = options.eager ? "eager" : "lazy";
  img.decoding = "async";
  img.onerror = function () {
    if (!this.dataset.fb) {
      this.dataset.fb = "1";
      this.src = getFallbackSprite(dex.id);
    }
  };

  // Style « Obsidienne » : verre noir, coins coupés, néon de la rareté
  const typeChips = [dex.type1, dex.type2].filter(Boolean).map(t => `<b>${escapeHTML(t)}</b>`).join("");
  let body;
  if (locked) {
    body = `<div class="ob-missing">Manquante</div>`;
  } else {
    const st = getCardStats({ dex, shiny: cardObj.shiny, rarity: cardObj.rarity, key }, level);
    const stat = (k, label) => `<div class="ob-s"><span class="k">${label}</span><span class="bar"><i style="width:${Math.min(100, Math.round(st[k] / 3))}%"></i></span><span class="v">${st[k]}</span></div>`;
    body = `
      <div class="ob-stats">${stat("pv", "PV")}${stat("atq", "ATQ")}${stat("def", "DÉF")}${stat("vit", "VIT")}</div>
      <p class="ob-lore">${escapeHTML(dex.lore)}</p>
      <footer class="ob-foot"><span class="ob-set">Stellaire//TCG • ×${ownedCount}</span><span class="ob-pow">⚔ ${getCardPower({ dex, shiny: cardObj.shiny, rarity: cardObj.rarity, key }, level)}</span></footer>`;
  }
  card.innerHTML = `
    <div class="ob-frame"></div>
    <div class="ob-inner">
      <header class="ob-head">
        <span class="ob-no">N° ${String(dex.id).padStart(3, "0")}</span>
        <span class="ob-name">${escapeHTML(dex.name)}</span>
        ${locked ? "" : `<span class="ob-lvl">LV.${level}</span>`}
      </header>
      <div class="ob-art"></div>
      <div class="ob-meta"><span class="ob-rar">${escapeHTML(cardObj.rarity)}</span><span class="ob-types">${typeChips}</span></div>
      ${body}
    </div>
    <div class="foil-layer" aria-hidden="true"></div>`;
  card.querySelector(".ob-art").prepend(img);
  if (upgradable) {
    const up = document.createElement("span");
    up.className = "upgrade-flag";
    up.textContent = "▲";
    up.title = "Amélioration possible";
    card.appendChild(up);
  }

  if (!options.noClick) card.addEventListener("click", () => openCardModal(cardObj, ownedCount));
  return card;
}

// ---------- Révélation plein écran ----------
let revealQueue = [];
let revealIndex = 0;
let revealActive = false;

let revealToken = 0;

// Précharge et décode les 10 images AVANT l'animation : fini l'image figée / les saccades sur iOS
function preloadCardImages(cards) {
  const jobs = cards.map(c => new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (img.decode) { img.decode().then(finish, finish); } else { finish(); }
    };
    img.onerror = () => {
      const fb = new Image();
      fb.onload = finish;
      fb.onerror = finish;
      fb.src = getFallbackSprite(c.dex.id);
    };
    img.src = getSpriteUrl(c.dex.id, c.shiny);
  }));
  return Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 3500))]);
}

function renderCounters() {
  document.getElementById("statBoosters").textContent = totalBoosters();
  const fe = document.getElementById("freeBoostersCount"); if (fe) fe.textContent = state.hourlyFree;
  const be = document.getElementById("bonusBoostersCount"); if (be) be.textContent = state.boosters;
  document.getElementById("statOwned").textContent = Object.keys(state.collection).length;
  document.getElementById("openBoosterBtn").disabled = totalBoosters() <= 0;
}

function startFullscreenReveal(cards, packId) {
  revealQueue = [];
  revealIndex = 0;
  revealActive = true;
  const myToken = ++revealToken;

  const overlay = document.getElementById("revealOverlay");
  document.body.classList.add("no-scroll");
  overlay.classList.add("open");
  document.getElementById("revealCounter").textContent = `${cards.length} cartes`;
  document.getElementById("revealStageCenter").innerHTML = "";

  const drawnCards = [];
  for (const c of cards) {
    const isNew = addCardToCollection(c.dex.id, c.shiny);
    drawnCards.push(Object.assign({}, c, { isNew }));
  }
  revealQueue = drawnCards; // avec « isNew » : « Doublon » seulement pour les cartes déjà possédées
  state.lastPack = drawnCards;
  saveState();
  renderCounters(); // léger : le gros rendu attend la fin de la révélation

  revealPhase = "pack";
  revealPackReady = false;
  revealPackTapped = false;
  showPackIntro(drawnCards, packId);
  preloadCardImages(cards).then(() => {
    if (!revealActive || myToken !== revealToken) return;
    revealPackReady = true;
    if (revealPackTapped) openPackIntro(); // le joueur a déjà touché : on ouvre dès que c'est prêt
  });
}

// ---------- Le booster, avant les cartes ----------
// « pack » : le booster attend qu'on le touche • « opening » : il se déchire • « cards » : les cartes
let revealPhase = "cards";
let revealPackReady = false;
let revealPackTapped = false;

function getPackAura(cards) {
  if (cards.some(c => getRevealTier(c) === "mythic")) return "mythic";
  if (cards.some(c => getRevealTier(c) === "legendary")) return "legendary";
  if (cards.some(c => c.shiny)) return "shiny";
  return "";
}

function showPackIntro(cards, packId) {
  const stage = document.getElementById("revealStageCenter");
  const aura = getPackAura(cards);
  const scene = document.createElement("div");
  scene.className = "reveal-scene pack-scene";
  scene.innerHTML = `
    <div class="reveal-fx" aria-hidden="true"></div>
    <div class="pack-wrap${aura ? ` aura-${aura}` : ""}">
      <div class="pack-top" aria-hidden="true"></div>
      <div class="pack-body">
        <div class="pack-shine" aria-hidden="true"></div>
        <div class="pack-logo">✦</div>
        <div class="pack-title">STELLAIRE</div>
        <div class="pack-sub">Booster • ${cards.length} cartes</div>
      </div>
      <div class="pack-tear" aria-hidden="true"></div>
    </div>
    <div class="reveal-caption"><div class="reveal-caption-sub reveal-tap-hint">Touche le booster pour l'ouvrir</div></div>`;
  stage.appendChild(scene);
  // Image du booster : on la pose sur les deux morceaux (bande du haut + corps) pour garder la déchirure
  const art = new Image();
  art.onload = () => {
    const wrap = scene.querySelector(".pack-wrap");
    wrap.style.setProperty("--pack-img", `url("${art.src}")`);
    wrap.classList.add("has-art");
  };
  art.src = getPackImage(packId);
}

function openPackIntro() {
  if (revealPhase !== "pack") return;
  revealPackTapped = true;
  const scene = document.querySelector("#revealStageCenter .pack-scene");
  if (!scene) return;
  if (!revealPackReady) {
    // Images pas encore prêtes : le booster tremble en attendant
    scene.querySelector(".pack-wrap").classList.add("waiting");
    scene.querySelector(".reveal-tap-hint").textContent = "Ouverture…";
    return;
  }
  revealPhase = "opening";
  const wrap = scene.querySelector(".pack-wrap");
  const fx = scene.querySelector(".reveal-fx");
  scene.querySelector(".reveal-caption").style.opacity = "0";
  wrap.classList.remove("waiting");
  wrap.classList.add("opening");
  const fast = prefersReducedMotion();
  setTimeout(() => {
    wrap.classList.add("torn");
    scene.style.setProperty("--rc", wrap.classList.contains("aura-mythic") ? "#ff8fd8"
      : wrap.classList.contains("aura-legendary") ? "#ffcf4d"
      : wrap.classList.contains("aura-shiny") ? "#bfe6ff" : "#f2d68f");
    if (!fast) {
      addFxNode(fx, "fx-star-burst", {}, 1100);
      addFxNode(fx, "fx-ring", {}, 1100);
    }
  }, fast ? 0 : 480);
  setTimeout(() => {
    revealPhase = "cards";
    showNextRevealCard(true);
    setTimeout(() => scene.remove(), 700);
  }, fast ? 150 : 1050);
}

// Révélation au choix du joueur : chaque carte arrive face cachée,
// un appui la retourne (vraie rotation 3D), un deuxième l'envoie sur le côté
// et fait entrer la suivante. Les Shinys font jaillir des étoiles,
// les Légendaires / Mythiques chargent puis explosent.
// Le bouton « Tout révéler » (en haut) saute directement au récapitulatif.
let revealFlipped = false;
let revealBusy = false; // pendant la « charge » d'une grosse carte, on ignore les appuis

const REVEAL_COLORS = {
  "Commune": "#c79a6b",
  "Peu commune": "#3ccf8e",
  "Rare": "#4d8ff0",
  "Ultra Rare": "#a56cf2",
  "Légendaire": "#ffcf4d",
  "Mythique": "#ff5f9a",
  "Shiny R": "#5fe0d0",
  "Shiny SR": "#7fd3ff",
  "Shiny UR": "#ffd36e",
  "Shiny Stellaire": "#ff8fd8"
};

function getRevealTier(item) {
  if (item.rarity === "Mythique" || item.rarity === "Shiny Stellaire") return "mythic";
  if (item.rarity === "Légendaire" || item.rarity === "Shiny UR") return "legendary";
  return "";
}

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function currentRevealScene() {
  return document.querySelector("#revealStageCenter .reveal-scene:not(.leaving):not(.pack-scene)");
}

function showNextRevealCard(fromPack) {
  const stage = document.getElementById("revealStageCenter");
  const counter = document.getElementById("revealCounter");

  if (!revealActive || revealIndex >= revealQueue.length) {
    finishRevealToSummary();
    return;
  }

  const item = revealQueue[revealIndex];
  const tier = getRevealTier(item);
  revealFlipped = false;
  revealBusy = false;
  counter.textContent = `Carte ${revealIndex + 1} / ${revealQueue.length}`;

  // L'ancienne carte part sur le côté pendant que la nouvelle arrive
  const loading = stage.querySelector(".reveal-loading");
  if (loading) loading.remove();
  const old = currentRevealScene();
  if (old && !old.classList.contains("pack-scene")) {
    old.classList.add("leaving");
    setTimeout(() => old.remove(), 450);
  }

  // Indice avant de retourner : une grosse carte brille et vibre déjà un peu
  const hint = tier ? ` hint-${tier}` : (item.shiny ? " hint-shiny" : "");
  const scene = document.createElement("div");
  scene.className = "reveal-scene" + (fromPack ? " from-pack" : "");
  scene.style.setProperty("--rc", REVEAL_COLORS[item.rarity] || "#c9a45c");
  scene.innerHTML = `
    <div class="reveal-fx" aria-hidden="true"></div>
    <div class="reveal-card-wrap${hint}">
      <div class="reveal-tilt">
        <div class="reveal-flip">
          <div class="reveal-face reveal-face-back">
            <div class="card-back"><div class="card-back-emblem">✦</div><div class="card-back-label">Stellaire TCG</div></div>
          </div>
          <div class="reveal-face reveal-face-front"><div class="reveal-glare" aria-hidden="true"></div></div>
        </div>
      </div>
    </div>
    <div class="reveal-caption"><div class="reveal-caption-sub reveal-tap-hint">Touche la carte pour la retourner</div></div>`;
  // La face avant est préparée tout de suite (image déjà chargée) : le retournement reste fluide
  scene.querySelector(".reveal-face-front").prepend(
    buildCardElement(item, { ownedCount: item.isNew ? 1 : 2, eager: true, noClick: true })
  );
  if (item.shiny || tier) scene.querySelector(".reveal-glare").classList.add("holo");
  stage.appendChild(scene);
}

function flipCurrentRevealCard() {
  const scene = currentRevealScene();
  const item = revealQueue[revealIndex];
  if (!scene || !item) return;
  const tier = getRevealTier(item);
  const wrap = scene.querySelector(".reveal-card-wrap");
  const fx = scene.querySelector(".reveal-fx");
  revealFlipped = true;

  const reveal = () => {
    wrap.classList.remove("charging");
    wrap.classList.add("flipped");
    if (tier) playExplosionFx(fx, tier);
    if (item.shiny) playStarFx(fx, tier ? 26 : 18);
    if (!tier && !item.shiny) playPulseFx(fx, item.rarity === "Ultra Rare" || item.rarity === "Rare");
    if ((tier || item.shiny) && navigator.vibrate) {
      try { navigator.vibrate(tier ? [25, 40, 70] : 30); } catch (e) {}
    }
    showRevealCaption(scene, item);
    revealBusy = false;
  };

  if (tier && !prefersReducedMotion()) {
    // La carte « charge » : elle tremble et brille de plus en plus, puis explose
    revealBusy = true;
    wrap.classList.add("charging");
    setTimeout(reveal, 650);
  } else {
    reveal();
  }
}

function showRevealCaption(scene, item) {
  const isLast = revealIndex >= revealQueue.length - 1;
  const caption = scene.querySelector(".reveal-caption");
  const badge = item.isNew
    ? '<span class="reveal-badge reveal-badge-new">✦ Nouvelle carte</span>'
    : '<span class="reveal-badge reveal-badge-dupe">Doublon</span>';
  caption.innerHTML = `
    <div class="reveal-caption-title">${escapeHTML(item.dex.name)}</div>
    <div class="reveal-caption-rarity">${escapeHTML(item.rarity)} ${badge}</div>
    <div class="reveal-caption-sub reveal-tap-hint">${isLast ? "Touche pour voir le récapitulatif" : "Touche pour la carte suivante"}</div>`;
  caption.classList.add("show");
}

// ---------- Effets ----------
function addFxNode(fx, className, vars, life) {
  const el = document.createElement("span");
  el.className = className;
  for (const [k, v] of Object.entries(vars || {})) el.style.setProperty(k, v);
  fx.appendChild(el);
  if (life) setTimeout(() => el.remove(), life);
  return el;
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

// Shiny : une étoile géante tourne derrière la carte et des étoiles jaillissent tout autour
function playStarFx(fx, count) {
  if (prefersReducedMotion()) { addFxNode(fx, "fx-star-halo"); return; }
  addFxNode(fx, "fx-star-halo");
  addFxNode(fx, "fx-star-burst", {}, 1200);
  const colors = ["#ffffff", "#fff3b0", "#ffc8f0", "#b8f0ff", "#d8c8ff"];
  for (let i = 0; i < count; i++) {
    const angle = (360 / count) * i + rand(-8, 8);
    addFxNode(fx, "fx-star", {
      "--a": `${angle}deg`,
      "--d": `${rand(120, 230)}px`,
      "--s": `${rand(10, 24)}px`,
      "--t": `${rand(0.9, 1.5)}s`,
      "--delay": `${rand(0, 0.15)}s`,
      "--c": colors[i % colors.length]
    }, 1800);
  }
  // Petites étincelles qui scintillent tant que la carte est affichée
  for (let i = 0; i < 9; i++) {
    addFxNode(fx, "fx-twinkle", {
      "--x": `${rand(-150, 150)}px`,
      "--y": `${rand(-200, 200)}px`,
      "--s": `${rand(8, 16)}px`,
      "--delay": `${rand(0.3, 2)}s`
    });
  }
}

// Légendaire / Mythique : flash, ondes de choc, rayons de lumière et éclats
function playExplosionFx(fx, tier) {
  const palette = tier === "mythic"
    ? ["#ffffff", "#ff8fd8", "#ff5f9a", "#c9a0ff", "#ffd1ef"]
    : ["#ffffff", "#ffe28a", "#ffcf4d", "#ff9d3d", "#fff3c4"];
  addFxNode(fx, "fx-rays");
  addFxNode(fx, "fx-glow");
  if (prefersReducedMotion()) return;
  addFxNode(fx, "fx-flash", {}, 700);
  addFxNode(fx, "fx-ring", {}, 1100);
  addFxNode(fx, "fx-ring fx-ring-2", {}, 1300);
  for (let i = 0; i < 34; i++) {
    const angle = rand(0, Math.PI * 2);
    const dist = rand(130, 280);
    addFxNode(fx, "fx-spark" + (i % 3 === 0 ? " fx-spark-long" : ""), {
      "--x": `${Math.cos(angle) * dist}px`,
      "--y": `${Math.sin(angle) * dist}px`,
      "--r": `${(angle * 180) / Math.PI + 90}deg`,
      "--s": `${rand(5, 11)}px`,
      "--t": `${rand(0.7, 1.3)}s`,
      "--c": palette[i % palette.length]
    }, 1500);
  }
  const overlay = document.getElementById("revealOverlay");
  overlay.classList.remove("shake");
  void overlay.offsetWidth;
  overlay.classList.add("shake");
  setTimeout(() => overlay.classList.remove("shake"), 500);
}

// Cartes classiques : une simple onde de la couleur de la rareté
function playPulseFx(fx, withSparkles) {
  if (prefersReducedMotion()) return;
  addFxNode(fx, "fx-pulse", {}, 900);
  if (!withSparkles) return;
  for (let i = 0; i < 8; i++) {
    const angle = (360 / 8) * i + rand(-10, 10);
    addFxNode(fx, "fx-star fx-star-small", {
      "--a": `${angle}deg`,
      "--d": `${rand(110, 160)}px`,
      "--s": `${rand(8, 12)}px`,
      "--t": `${rand(0.7, 1)}s`,
      "--delay": "0s",
      "--c": "var(--rc)"
    }, 1200);
  }
}

// Un appui n'importe où sur la scène : retourne la carte, puis passe à la suivante
document.getElementById("revealOverlay").addEventListener("click", e => {
  if (e.target.closest(".reveal-hud")) return; // boutons du haut
  if (!revealActive || revealBusy || revealIndex >= revealQueue.length) return;
  if (revealPhase === "pack") { openPackIntro(); return; }
  if (revealPhase !== "cards") return; // le booster est en train de s'ouvrir
  const sc = currentRevealScene();
  if (!sc || sc.classList.contains("pack-scene")) return;
  if (!revealFlipped) {
    flipCurrentRevealCard();
  } else {
    revealIndex += 1;
    showNextRevealCard();
  }
});

// ---------- La carte retournée suit le doigt (ou la souris) ----------
function tiltRevealCard(e) {
  const scene = currentRevealScene();
  const wrap = scene && scene.querySelector(".reveal-card-wrap.flipped");
  if (!wrap || prefersReducedMotion()) return;
  const r = wrap.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  const tilt = wrap.querySelector(".reveal-tilt");
  tilt.style.setProperty("--ry", `${(x - 0.5) * 22}deg`);
  tilt.style.setProperty("--rx", `${(0.5 - y) * 22}deg`);
  tilt.style.setProperty("--mx", `${x * 100}%`);
  tilt.style.setProperty("--my", `${y * 100}%`);
}

function resetRevealTilt() {
  document.querySelectorAll("#revealStageCenter .reveal-tilt").forEach(t => {
    t.style.setProperty("--rx", "0deg");
    t.style.setProperty("--ry", "0deg");
  });
}

document.getElementById("revealOverlay").addEventListener("pointermove", tiltRevealCard);
document.getElementById("revealOverlay").addEventListener("pointerleave", resetRevealTilt);
document.getElementById("revealOverlay").addEventListener("pointerup", e => {
  if (e.pointerType !== "mouse") setTimeout(resetRevealTilt, 350); // au doigt : la carte revient à plat
});

function finishRevealToSummary() {
  revealActive = false;
  revealBusy = false;
  revealPhase = "cards";
  revealToken++;
  summaryAnimate = true;
  document.getElementById("revealStageCenter").innerHTML = "";
  document.getElementById("revealOverlay").classList.remove("open");
  document.body.classList.remove("no-scroll");
  switchTab("boosters");
  renderAll();
  const wrap = document.getElementById("lastPackSummaryWrap");
  if (wrap && wrap.style.display !== "none") {
    wrap.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderLastPackSummary() {
  const wrap = document.getElementById("lastPackSummaryWrap");
  const grid = document.getElementById("lastPackSummaryGrid");
  const statsLine = document.getElementById("lastPackStatsLine");
  const badgesBox = document.getElementById("lastPackRarityBadges");
  if (!state.lastPack || state.lastPack.length === 0) {
    wrap.style.display = "none";
    return;
  }
  wrap.style.display = "block";

  const totalCards = state.lastPack.length;
  const newCount = state.lastPack.filter(c => c.isNew).length;
  const shinyCount = state.lastPack.filter(c => c.shiny).length;
  const rarityCounts = {};
  for (const c of state.lastPack) {
    rarityCounts[c.rarity] = (rarityCounts[c.rarity] || 0) + 1;
  }

  if (statsLine) {
    statsLine.textContent = `${totalCards} cartes révélées • ${newCount} nouvelle(s) • ${shinyCount} Shiny(s). Touche une carte pour voir ses détails.`;
  }

  if (badgesBox) {
    badgesBox.innerHTML = "";
    for (const [rar, cnt] of Object.entries(rarityCounts)) {
      const pill = document.createElement("span");
      pill.className = "pill";
      pill.textContent = `${rar} : ${cnt}`;
      badgesBox.appendChild(pill);
    }
  }

  grid.innerHTML = "";
  const animate = summaryAnimate;
  summaryAnimate = false;
  const sorted = state.lastPack.slice().sort((a, b) => summaryRank(b) - summaryRank(a));
  sorted.forEach((item, i) => {
    const key = `${item.dex.id}_${item.shiny ? "S" : "N"}`;
    const count = state.collection[key] || 1;
    const el = buildCardElement(item, { ownedCount: count, locked: false });
    if (item.shiny || getRevealTier(item)) el.classList.add("summary-star");
    if (item.isNew) {
      const tag = document.createElement("span");
      tag.className = "summary-new";
      tag.textContent = "Nouveau";
      el.appendChild(tag);
    }
    if (animate && !prefersReducedMotion()) {
      el.classList.add("summary-in");
      el.style.animationDelay = `${i * 70}ms`;
    }
    grid.appendChild(el);
  });
}

let summaryAnimate = false;
const SUMMARY_ORDER = ["Commune", "Peu commune", "Rare", "Shiny R", "Ultra Rare", "Shiny SR", "Légendaire", "Shiny UR", "Mythique", "Shiny Stellaire"];
function summaryRank(item) {
  return SUMMARY_ORDER.indexOf(item.rarity) * 10 + (item.isNew ? 1 : 0);
}

let binderEntriesCache = null;
function getAllBinderEntries() {
  if (binderEntriesCache) return binderEntriesCache;
  const entries = [];
  for (let i = 0; i < DEX.length; i++) {
    const d = DEX[i];
    entries.push({ dex: d, shiny: false, rarity: d.normalRarity, key: `${d.id}_N` });
    entries.push({ dex: d, shiny: true, rarity: getShinyRarity(d), key: `${d.id}_S` });
  }
  binderEntriesCache = entries;
  return entries;
}

function getFilteredBinderEntries() {
  const q = (document.getElementById("searchInput").value || "").trim().toLowerCase();
  const genVal = document.getElementById("genFilter").value;
  const varVal = document.getElementById("variantFilter").value;
  const ownVal = document.getElementById("ownedFilter").value;

  return getAllBinderEntries().filter(entry => {
    if (genVal !== "all" && String(entry.dex.gen) !== genVal) return false;
    if (varVal === "normal" && entry.shiny) return false;
    if (varVal === "shiny" && !entry.shiny) return false;

    const count = state.collection[entry.key] || 0;
    if (ownVal === "owned" && count <= 0) return false;
    if (ownVal === "missing" && count > 0) return false;
    if (ownVal === "upgrade" && !(count > 0 && canUpgradeCard(entry))) return false;

    if (q) {
      const dexStr = String(entry.dex.id);
      const padded = String(entry.dex.id).padStart(3, "0");
      const matchName = entry.dex.name.toLowerCase().includes(q);
      const matchNum = dexStr.includes(q) || padded.includes(q);
      if (!matchName && !matchNum) return false;
    }
    return true;
  });
}

function renderBinder() {
  const grid = document.getElementById("binderGrid");
  const filtered = getFilteredBinderEntries();
  const totalPages = Math.max(1, Math.ceil(filtered.length / CARDS_PER_PAGE));
  if (state.binderPage >= totalPages) state.binderPage = 0;

  const start = state.binderPage * CARDS_PER_PAGE;
  const pageItems = filtered.slice(start, start + CARDS_PER_PAGE);

  grid.innerHTML = "";
  for (const item of pageItems) {
    const count = state.collection[item.key] || 0;
    grid.appendChild(buildCardElement(item, { ownedCount: count, locked: count <= 0 }));
  }

  document.getElementById("pageIndicator").textContent = `Page ${state.binderPage + 1} / ${totalPages}`;
}

function describeReward(r) {
  const parts = [];
  if (r.rewardCoins) parts.push(`<span style="color:var(--accent-gold)">+${r.rewardCoins} pièces</span>`);
  if (r.rewardBoosters) parts.push(`<span style="color:var(--accent-cyan)">+${r.rewardBoosters} booster${r.rewardBoosters > 1 ? "s" : ""}</span>`);
  if (r.rewardShinyPack) parts.push(`<span style="color:var(--accent-violet)">+${r.rewardShinyPack} Booster Shiny</span>`);
  return parts.join(" • ");
}

function giveReward(r) {
  if (r.rewardCoins) state.coins += r.rewardCoins;
  if (r.rewardBoosters) state.boosters += r.rewardBoosters;
  if (r.rewardShinyPack) addPacks("shiny", r.rewardShinyPack);
}

// Mission prête = terminée mais pas encore récupérée (affiche un point sur l'onglet)
function isMissionReady(m) {
  return m.progress >= m.target && !m.claimed;
}

function buildMissionRow(m, onClaim) {
  const done = m.progress >= m.target;
  const ready = done && !m.claimed;
  const pct = Math.round(Math.min(1, m.progress / m.target) * 100);
  const row = document.createElement("div");
  row.className = "list-row mission-row" + (ready ? " is-ready" : "") + (m.claimed ? " is-claimed" : "");
  row.innerHTML = `
    <div class="mission-main">
      <strong><span class="status-dot ${ready ? "ready" : m.claimed ? "claimed" : ""}" aria-hidden="true"></span>${escapeHTML(m.label)}</strong>
      <div class="progress-bar"><span style="width:${pct}%"></span></div>
      <div class="panel-desc">${Math.min(m.progress, m.target)} / ${m.target} • Récompense : ${describeReward(m)}</div>
    </div>
    <button class="${ready ? "btn-primary" : "btn-secondary"}" ${ready ? "" : "disabled"}>${m.claimed ? "Réclamé ✓" : done ? "Récupérer" : "En cours"}</button>
  `;
  row.querySelector("button").addEventListener("click", () => {
    if (!(m.progress >= m.target) || m.claimed) return;
    m.claimed = true;
    giveReward(m);
    saveState();
    renderAll();
    onClaim(m);
  });
  return row;
}

function renderMissions() {
  ensureWeeklyReset(state);
  const list = document.getElementById("missionsList");
  list.innerHTML = "";
  for (const m of state.missions) {
    list.appendChild(buildMissionRow(m, () => showToast("Récompense de mission reçue !")));
  }

  const questList = document.getElementById("questsList");
  if (questList) {
    questList.innerHTML = "";
    for (const q of state.quests) {
      questList.appendChild(buildMissionRow(q, () => showToast("Récompense de quête reçue !")));
    }
  }
  const resetEl = document.getElementById("questsResetText");
  if (resetEl) resetEl.textContent = `Nouvelles quêtes dans ${getWeekEndText()}`;
}

