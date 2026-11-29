// ============================================================
// Stellaire TCG — Cartes et boosters
// Tirages, affichage des cartes, révélation, classeur, missions.
// ============================================================

function addCardToCollection(dexId, isShiny) {
  const key = `${dexId}_${isShiny ? "S" : "N"}`;
  const prev = state.collection[key] || 0;
  const isNew = prev === 0;
  state.collection[key] = prev + 1;
  const totalDiscovered = Object.keys(state.collection).length;
  const shinyDiscovered = Object.keys(state.collection).filter(k => k.endsWith("_S")).length;
  updateMissionProgress("m-2", totalDiscovered, true);
  updateMissionProgress("m-5", totalDiscovered, true);
  updateMissionProgress("m-8", shinyDiscovered, true);
  if (isNew) updateMissionProgress("w-4", 1, false);
  return isNew;
}

// Missions du jour ("m-…") et quêtes de la semaine ("w-…")
function updateMissionProgress(missionId, amount, absolute = false) {
  if (missionId.indexOf("w-") === 0) ensureWeeklyReset(state);
  const list = missionId.indexOf("w-") === 0 ? state.quests : state.missions;
  const m = list.find(item => item.id === missionId);
  if (!m) return;
  m.progress = absolute ? Math.min(m.target, Math.max(m.progress, amount)) : Math.min(m.target, m.progress + amount);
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
  updateMissionProgress("m-1", 1, false);
  updateMissionProgress("m-4", 1, false);
  updateMissionProgress("w-2", 1, false);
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

function buildCardElement(cardObj, options = {}) {
  const { ownedCount = 1, locked = false, compact = false } = options;
  const card = document.createElement("div");
  card.className = "tcg-card" + (locked ? " locked" : "");
  card.setAttribute("data-rarity", cardObj.rarity);

  const foil = document.createElement("div");
  foil.className = "foil-layer";

  const top = document.createElement("div");
  top.className = "card-top";

  const dexSpan = document.createElement("span");
  dexSpan.className = "card-dex";
  dexSpan.textContent = `#${String(cardObj.dex.id).padStart(3, "0")} • ${cardObj.dex.genLabel}`;

  const rarityChip = document.createElement("span");
  rarityChip.className = "rarity-chip";
  rarityChip.textContent = cardObj.rarity;

  top.appendChild(dexSpan);
  top.appendChild(rarityChip);

  const nameRow = document.createElement("div");
  nameRow.className = "card-name-row";

  const nameEl = document.createElement("div");
  nameEl.className = "card-name";
  nameEl.textContent = cardObj.dex.name;

  const variantEl = document.createElement("span");
  variantEl.className = "card-variant";
  variantEl.textContent = cardObj.shiny ? "Shiny" : "Normal";

  nameRow.appendChild(nameEl);
  nameRow.appendChild(variantEl);

  const artBox = document.createElement("div");
  artBox.className = "card-art-box";

  const img = document.createElement("img");
  img.src = getSpriteUrl(cardObj.dex.id, cardObj.shiny);
  img.alt = cardObj.dex.name;
  img.loading = options.eager ? "eager" : "lazy";
  img.decoding = "async";
  img.onerror = function () {
    if (!this.dataset.fb) {
      this.dataset.fb = "1";
      this.src = getFallbackSprite(cardObj.dex.id);
    }
  };
  artBox.appendChild(img);

  const loreEl = document.createElement("div");
  loreEl.className = "card-lore";
  loreEl.textContent = cardObj.dex.lore;

  const bottom = document.createElement("div");
  bottom.className = "card-bottom";

  const typeBadge = document.createElement("span");
  typeBadge.className = "type-badge";
  typeBadge.textContent = cardObj.dex.type2 ? `${cardObj.dex.type1}/${cardObj.dex.type2}` : cardObj.dex.type1;

  const countSpan = document.createElement("span");
  countSpan.textContent = locked ? "Manquant" : `×${ownedCount}`;

  bottom.appendChild(typeBadge);
  bottom.appendChild(countSpan);

  card.appendChild(foil);
  card.appendChild(top);
  card.appendChild(nameRow);
  card.appendChild(artBox);
  if (!compact) {
    card.appendChild(loreEl);
  }
  card.appendChild(bottom);

  if (!options.noClick) card.addEventListener("click", () => openCardModal(cardObj, ownedCount));
  return card;
}

// Fullscreen Black Reveal Sequence
let revealTimer = null;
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
  const so = document.getElementById("shopStockBoosters"); if (so) so.textContent = totalBoosters();
  document.getElementById("statOwned").textContent = Object.keys(state.collection).length;
  document.getElementById("openBoosterBtn").disabled = totalBoosters() <= 0;
}

function startFullscreenReveal(cards, isBigPack = false) {
  revealQueue = cards;
  revealIndex = 0;
  revealActive = true;
  const myToken = ++revealToken;

  const overlay = document.getElementById("revealOverlay");
  document.body.classList.add("no-scroll");
  overlay.classList.add("open");
  document.getElementById("revealCounter").textContent = "Ouverture…";
  document.getElementById("revealStageCenter").innerHTML = '<div class="reveal-loading">Ouverture du booster…</div>';

  const drawnCards = [];
  for (const c of cards) {
    const isNew = addCardToCollection(c.dex.id, c.shiny);
    drawnCards.push(Object.assign({}, c, { isNew }));
  }
  state.lastPack = drawnCards;
  saveState();
  renderCounters(); // léger : le gros rendu attend la fin de la révélation

  preloadCardImages(cards).then(() => {
    if (!revealActive || myToken !== revealToken) return;
    showNextRevealCard();
  });
}

// Révélation au choix du joueur : chaque carte arrive face cachée,
// un appui la retourne, un deuxième passe à la suivante.
// Le bouton « Tout révéler » (en haut) saute directement au récapitulatif.
let revealFlipped = false;

function getRevealTier(item) {
  if (item.rarity === "Mythique" || item.rarity === "Shiny Stellaire") return "mythic";
  if (item.rarity === "Légendaire" || item.rarity === "Shiny UR") return "legendary";
  return "";
}

function showNextRevealCard() {
  clearTimeout(revealTimer);
  const stage = document.getElementById("revealStageCenter");
  const counter = document.getElementById("revealCounter");

  if (!revealActive || revealIndex >= revealQueue.length) {
    finishRevealToSummary();
    return;
  }

  const item = revealQueue[revealIndex];
  const tier = getRevealTier(item);
  revealFlipped = false;
  counter.textContent = `Carte ${revealIndex + 1} / ${revealQueue.length}`;
  stage.innerHTML = "";

  // Dos de carte : une lueur dorée / rose annonce une très grosse carte
  const shell = document.createElement("div");
  shell.className = "reveal-card-shell";
  const back = document.createElement("div");
  back.className = "card-back" + (tier ? ` card-back-${tier}` : "") + (item.shiny ? " card-back-shiny" : "");
  back.innerHTML = '<div class="card-back-emblem">✦</div><div class="card-back-label">Stellaire TCG</div>';
  shell.appendChild(back);

  const caption = document.createElement("div");
  caption.className = "reveal-caption";
  caption.innerHTML = '<div class="reveal-caption-sub reveal-tap-hint">Touche la carte pour la retourner</div>';

  stage.appendChild(shell);
  stage.appendChild(caption);
}

function flipCurrentRevealCard() {
  const stage = document.getElementById("revealStageCenter");
  const item = revealQueue[revealIndex];
  if (!item) return;
  const tier = getRevealTier(item);
  revealFlipped = true;
  stage.innerHTML = "";

  const shell = document.createElement("div");
  shell.className = "reveal-card-shell" + (tier ? ` tier-${tier}` : "");
  const cardEl = buildCardElement(item, { ownedCount: item.isNew ? 1 : 2, locked: false, eager: true, noClick: true });
  cardEl.style.minHeight = "285px";
  shell.appendChild(cardEl);

  const isLast = revealIndex >= revealQueue.length - 1;
  const caption = document.createElement("div");
  caption.className = "reveal-caption";
  caption.innerHTML = `
    <div class="reveal-caption-title">${escapeHTML(item.dex.name)} • <span class="rar-tag">${escapeHTML(item.rarity)}</span></div>
    <div class="reveal-caption-sub">${item.isNew ? "Nouvelle entrée au classeur !" : "Doublon ajouté"}</div>
    <div class="reveal-caption-sub reveal-tap-hint">${isLast ? "Touche pour voir le récapitulatif" : "Touche pour la carte suivante"}</div>
  `;

  stage.appendChild(shell);
  stage.appendChild(caption);
}

// Un appui n'importe où sur la scène : retourne la carte, puis passe à la suivante
document.getElementById("revealOverlay").addEventListener("click", e => {
  if (e.target.closest(".reveal-hud")) return; // boutons du haut
  if (!revealActive || revealIndex >= revealQueue.length) return;
  if (!document.querySelector("#revealStageCenter .reveal-card-shell")) return; // encore en chargement
  if (!revealFlipped) {
    flipCurrentRevealCard();
  } else {
    revealIndex += 1;
    showNextRevealCard();
  }
});

function finishRevealToSummary() {
  clearTimeout(revealTimer);
  revealActive = false;
  revealToken++;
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
    statsLine.textContent = `${totalCards} cartes révélées • ${newCount} nouvelle(s) • ${shinyCount} Shiny(s). Cliquez sur une carte pour voir ses détails.`;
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
  for (const item of state.lastPack) {
    const key = `${item.dex.id}_${item.shiny ? "S" : "N"}`;
    const count = state.collection[key] || 1;
    grid.appendChild(buildCardElement(item, { ownedCount: count, locked: false, compact: true }));
  }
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

function countDuplicates() {
  let dupes = 0;
  let value = 0;
  for (const [key, count] of Object.entries(state.collection)) {
    if (count > 1) {
      const extra = count - 1;
      dupes += extra;
      const [idStr, mode] = key.split("_");
      const d = DEX[Number(idStr) - 1];
      const isShiny = mode === "S";
      const rarity = d ? (isShiny ? getShinyRarity(d) : d.normalRarity) : "Commune";
      value += extra * Math.max(10, Math.floor(getCardValue(rarity, isShiny) * 0.5));
    }
  }
  return { dupes, value };
}
