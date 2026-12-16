// ============================================================
// Stellaire TCG — Cartes
// Tirages, affichage des cartes (Obsidienne, Full Art), missions.
// L'ouverture des boosters est dans js/reveal.js, le classeur dans js/classeur.js.
// ============================================================

// Toutes les raretés, de la plus petite à la plus grosse (Shiny comprises)
const RARITY_LOW_TO_HIGH = ["Commune", "Peu commune", "Rare", "Shiny R", "Ultra Rare", "Shiny SR", "Légendaire", "Shiny UR", "Mythique", "Shiny Stellaire"];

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

// Pokémon d'une rareté dans une liste (DEX ou la liste d'un booster), triés une seule fois :
// DEX ne change plus après le chargement, inutile de refiltrer 1 025 Pokémon à chaque carte
const rarityPoolCache = new WeakMap();
function poolOfRarity(pool, rarity, shiny) {
  let byRarity = rarityPoolCache.get(pool);
  if (!byRarity) { byRarity = new Map(); rarityPoolCache.set(pool, byRarity); }
  const k = (shiny ? "S:" : "N:") + rarity;
  let list = byRarity.get(k);
  if (!list) {
    list = pool.filter(d => (shiny ? getShinyRarity(d) : d.normalRarity) === rarity);
    byRarity.set(k, list);
  }
  return list;
}

function rollStandardCard() {
  if (Math.random() < SHINY_CHANCE) {
    // On tire le palier UNE seule fois, puis un Pokémon de ce palier.
    const tierRoll = Math.random();
    let targetShiny = "Shiny R";
    if (tierRoll < SHINY_TIER_ODDS.stellaire) targetShiny = "Shiny Stellaire";
    else if (tierRoll < SHINY_TIER_ODDS.stellaire + SHINY_TIER_ODDS.ur) targetShiny = "Shiny UR";
    else if (tierRoll < SHINY_TIER_ODDS.stellaire + SHINY_TIER_ODDS.ur + SHINY_TIER_ODDS.sr) targetShiny = "Shiny SR";
    const pool = poolOfRarity(DEX, targetShiny, true);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || DEX[0];
    return { dex: chosen, shiny: true, rarity: getShinyRarity(chosen) };
  }

  const candidates = poolOfRarity(DEX, rollNormalRarity(), false);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] || DEX[0];
  return { dex: chosen, shiny: false, rarity: chosen.normalRarity };
}

// Affiche les taux de drop sous le booster (tirés de js/config.js)
function renderOddsList() {
  const list = document.getElementById("oddsList");
  if (!list) return;
  const pct = n => `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
  const rows = [["✨ Shiny", SHINY_CHANCE]].concat(DROP_RATES.map(([r, c]) => [r, c * (1 - SHINY_CHANCE)]));
  list.innerHTML = rows.map(([label, c]) => `<li><span>${escapeHTML(label)}</span><strong>${pct(c)}</strong></li>`).join("")
    + `<li class="odds-mega"><span>Méga (par booster)</span><strong>${pct(MEGA_CHANCE)}</strong></li>`;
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

// Textes d'une carte qui ne dépendent que du Pokémon (numéro, nom, types, description) :
// préparés une seule fois, le Classeur construit des centaines de cartes d'affilée
const cardTextCache = new Map();
function cardTexts(dex) {
  let t = cardTextCache.get(dex.id);
  if (!t) {
    t = {
      no: String(dex.id).padStart(3, "0"),
      name: escapeHTML(dex.name),
      types: [dex.type1, dex.type2].filter(Boolean).map(x => `<b>${escapeHTML(x)}</b>`).join(""),
      lore: escapeHTML(dex.lore)
    };
    cardTextCache.set(dex.id, t);
  }
  return t;
}

// Une carte qu'on peut ouvrir : au doigt, à la souris, et au clavier (Tab puis Entrée)
function makeCardClickable(card, label, open) {
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", label);
  card.addEventListener("click", open);
  card.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
  });
}

// Carte au style « Obsidienne » : verre noir, coins coupés, néon de la couleur de la rareté.
// Toutes les tailles (classeur, révélation, fenêtre) sont proportionnelles à la largeur de la carte.
function buildCardElement(cardObj, options = {}) {
  // Carte Méga : son propre style (js/mega-cards.js)
  if (cardObj.mega) return buildMegaCardElement(cardObj, options);
  const { ownedCount = 1, locked = false } = options;
  const dex = cardObj.dex;
  const key = `${dex.id}_${cardObj.shiny ? "S" : "N"}`;
  const level = options.level || getCardLevel(key);
  const statCard = { dex, shiny: cardObj.shiny, rarity: cardObj.rarity, key };
  const upgradable = !locked && !options.noClick && (state.collection[key] || 0) > 0 && canUpgradeCard(statCard);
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

  // Autres styles de cartes (ressorties spéciales) : voir buildFullArtInner
  const style = options.style || cardObj.style || "";
  if (style === "fullart") {
    card.classList.add("style-fullart");
    card.innerHTML = buildFullArtInner(cardObj, { locked, level, ownedCount, key });
    // Autre illustration que l'Obsidienne : les rendus Pokémon HOME (les 1025, Shinys compris)
    img.src = getHomeSpriteUrl(dex.id, cardObj.shiny);
    img.onerror = function () {
      if (this.dataset.fb) return;
      this.dataset.fb = "1";
      this.src = getSpriteUrl(dex.id, cardObj.shiny);
    };
    card.querySelector(".fa-art").prepend(img);
    // Couleur du type sur la carte elle-même (le cadre et le panneau en dépendent)
    card.style.setProperty("--tc", card.querySelector(".fa-inner").style.getPropertyValue("--tc"));
    if (!options.noClick) makeCardClickable(card, dex.name, () => openCardModal(cardObj, ownedCount));
    return card;
  }

  // Style « Vitrine » (style actuel) : l'illustration remplit toute la carte
  const tx = cardTexts(dex);
  if (style !== "obsidienne") {
    card.classList.add("style-vitrine");
    const tc = (t) => TYPE_GLOW_COLORS[t] || "#9fb3d1";
    card.style.setProperty("--t1", tc(dex.type1));
    card.style.setProperty("--t2", tc(dex.type2 || dex.type1));
    // Petite image (miniature) dans les listes, grande image au tirage et dans la fiche
    if (options.thumbW && typeof getSpriteThumbUrl === "function") {
      // Miniature plus grande (Boutique) : nette, mais ~4 fois plus légère que l'image d'origine
      img.src = getSpriteThumbUrl(dex.id, cardObj.shiny, options.thumbW);
      if (typeof attachSpriteFallback === "function") attachSpriteFallback(img, dex.id, cardObj.shiny);
    } else if (!options.eager && !options.big && typeof getSpriteThumbUrl === "function") {
      img.src = getSpriteThumbUrl(dex.id, cardObj.shiny);
      if (typeof attachSpriteFallback === "function") attachSpriteFallback(img, dex.id, cardObj.shiny);
    } else if (typeof getSpriteThumbUrl === "function") {
      // Grande image (fiche d'une carte, tirage) : pendant qu'elle arrive, la miniature
      // (souvent déjà sur le téléphone) est montrée à sa place, au lieu d'un trou
      img.style.background = `url("${getSpriteThumbUrl(dex.id, cardObj.shiny)}") center / contain no-repeat`;
      const clear = () => { img.style.background = ""; };
      img.addEventListener("load", clear, { once: true });
      img.addEventListener("error", clear, { once: true });
    }
    card.innerHTML = buildVitrineInner(cardObj, { locked, level, ownedCount, statCard, tx, upgradable });
    card.querySelector(".vt-art").append(img);
    if (!options.noClick) makeCardClickable(card, dex.name, () => openCardModal(cardObj, ownedCount));
    return card;
  }

  // Style « Obsidienne » (ancien) : verre noir, coins coupés, néon de la rareté
  let body;
  if (locked) {
    body = `<div class="ob-missing">Manquante</div>`;
  } else {
    const st = getCardStats(statCard, level);
    const stat = (k, label) => `<div class="ob-s"><span class="k">${label}</span><span class="bar"><i style="width:${Math.min(100, Math.round(st[k] / 3))}%"></i></span><span class="v">${st[k]}</span></div>`;
    body = `
      <div class="ob-stats">${stat("pv", "PV")}${stat("atq", "ATQ")}${stat("def", "DÉF")}${stat("vit", "VIT")}</div>
      <p class="ob-lore">${tx.lore}</p>
      <footer class="ob-foot"><span class="ob-set">Stellaire//TCG • ×${ownedCount}</span><span class="ob-pow">⚔ ${getCardPower(statCard, level)}</span></footer>`;
  }
  card.innerHTML = `
    <div class="ob-frame"></div>
    <div class="ob-inner">
      <header class="ob-head">
        <span class="ob-no">N° ${tx.no}</span>
        <span class="ob-name">${tx.name}</span>
        ${locked ? "" : `<span class="ob-lvl">LV.${level}</span>`}
      </header>
      <div class="ob-art"></div>
      <div class="ob-meta"><span class="ob-rar">${escapeHTML(cardObj.rarity)}</span><span class="ob-types">${tx.types}</span></div>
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

  if (!options.noClick) makeCardClickable(card, dex.name, () => openCardModal(cardObj, ownedCount));
  return card;
}

// ---------- Style « Vitrine » ----------
// Le Pokémon est posé sur un décor dessiné en CSS aux couleurs de ses types (--t1, --t2) :
// aucune illustration à fabriquer, ça marche pour les 1025. Nom, types, rareté et stats
// sur un bandeau sombre en bas ; la rareté se lit au cadre (--rf) et à sa couleur (--ra).
function buildVitrineInner(cardObj, o) {
  const dex = cardObj.dex;
  const typeDots = [dex.type1, dex.type2].filter(Boolean)
    .map(t => `<i style="background:${TYPE_GLOW_COLORS[t] || "#9fb3d1"}"></i>`).join("");
  const typeText = [dex.type1, dex.type2].filter(Boolean).map(escapeHTML).join(" · ");
  let chips = `<span class="vt-chip">N° ${o.tx.no}</span>`;
  let band;
  if (o.locked) {
    band = `<span class="vt-name">${o.tx.name}</span><span class="vt-missing">À trouver</span>`;
  } else {
    const st = getCardStats(o.statCard, o.level);
    if (o.level > 1) chips += `<span class="vt-chip">Niv. ${o.level}</span>`;
    if (o.ownedCount > 1) chips += `<span class="vt-chip">×${o.ownedCount}</span>`;
    chips += `<span class="vt-chip vt-pv">PV ${st.pv}</span>`;
    if (o.upgradable) chips += '<span class="vt-up" title="Amélioration possible" aria-label="Amélioration possible"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6 11l6-6 6 6"/></svg></span>';
    band = `
      <span class="vt-name">${o.tx.name}</span>
      <div class="vt-row"><span class="vt-types">${typeDots}<em>${typeText}</em></span><span class="vt-rar">${escapeHTML(cardObj.rarity)}</span></div>
      <div class="vt-stats"><span>ATQ <b>${st.atq}</b></span><span>DÉF <b>${st.def}</b></span><span>VIT <b>${st.vit}</b></span></div>`;
  }
  return `
    <div class="vt-frame"></div>
    <div class="vt-inner">
      <div class="vt-art"></div>
      <div class="vt-top">${chips}</div>
      <div class="vt-band">${band}</div>
    </div>`;
}

// ---------- Style « Full Art » ----------
// L'illustration remplit toute la carte (décor du type derrière le Pokémon),
// les infos sont posées sur un panneau de verre flouté. Coins coupés comme l'Obsidienne.
// Prévu pour les ressorties de cartes : options.style = "fullart" (ou cardObj.style).
function fullArtSlug(type) {
  return String(type || "normal").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Plusieurs décors par catégorie : chaque Pokémon garde toujours le même (choisi par son numéro)
function fullArtBackground(cardObj) {
  const id = cardObj.dex.id;
  const pick = (names) => names[id % names.length];
  if (cardObj.shiny) return pick(["shiny", "shiny-2", "shiny-3", "shiny-4"]);
  if (cardObj.rarity === "Mythique") return pick(["mythique-1", "mythique-2", "mythique-3"]);
  if (cardObj.rarity === "Légendaire") return pick(["legendaire-1", "legendaire-2", "legendaire-3"]);
  const t = fullArtSlug(cardObj.dex.type1);
  return pick([t, t + "-2", t + "-3", t + "-4"]);
}

function buildFullArtInner(cardObj, o) {
  const dex = cardObj.dex;
  const tc = (typeof TYPE_COLORS !== "undefined" && TYPE_COLORS[dex.type1]) || "#9fb3d1";
  const bg = fullArtBackground(cardObj);
  const types = [dex.type1, dex.type2].filter(Boolean).map(t => `<b>${escapeHTML(t)}</b>`).join("");
  let panel = '<div class="fa-missing">Manquante</div>';
  if (!o.locked) {
    const c = { dex, shiny: cardObj.shiny, rarity: cardObj.rarity, key: o.key };
    const st = getCardStats(c, o.level);
    const stat = (k, label) => `<div class="fa-s"><span class="k">${label}</span><span class="bar"><i style="width:${Math.min(100, Math.round(st[k] / 3))}%"></i></span><span class="v">${st[k]}</span></div>`;
    panel = `
      <div class="fa-row"><span class="fa-rar">${escapeHTML(cardObj.rarity)}</span><span class="fa-types">${types}</span></div>
      <div class="fa-stats">${stat("pv", "PV")}${stat("atq", "ATQ")}${stat("def", "DÉF")}${stat("vit", "VIT")}</div>
      <p class="fa-lore">${escapeHTML(dex.lore)}</p>
      <footer class="fa-foot"><span>× ${o.ownedCount}</span><span>Stellaire TCG</span></footer>`;
  }
  return `
    <div class="fa-frame" style="--tc:${tc}"></div>
    <div class="fa-inner" style="--tc:${tc}">
      <img class="fa-bg" src="img/fullart/${bg}.png" alt="" loading="lazy" decoding="async" />
      <div class="fa-art"></div>
      <div class="fa-spark" aria-hidden="true"></div>
      <header class="fa-head">
        <span class="fa-name">${escapeHTML(dex.name)}</span>
        <span class="fa-pills">${o.locked ? "" : `<i>Niv. ${o.level}</i>`}<i>N° ${String(dex.id).padStart(3, "0")}</i></span>
      </header>
      <section class="fa-panel">${panel}</section>
    </div>
    <div class="foil-layer" aria-hidden="true"></div>`;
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

// Filtres, recherche avancée et tri : voir js/collection.js
function getFilteredBinderEntries() {
  return filterAndSortBinder(getAllBinderEntries());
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
    <span class="ms-ic" aria-hidden="true" style="--p:${pct}">${m.claimed ? "✓" : ready ? '<svg viewBox="0 0 24 24"><rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v7.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V12M12 8v13"/><path d="M12 8C10.5 4 7 3.5 6.5 5.5S9.5 8 12 8Zm0 0c1.5-4 5-4.5 5.5-2.5S14.5 8 12 8Z"/></svg>' : `<b>${pct}%</b>`}</span>
    <div class="mission-main">
      <strong>${escapeHTML(m.label)}</strong>
      <div class="progress-bar"><span style="width:${pct}%"></span></div>
      <div class="panel-desc">${Math.min(m.progress, m.target)} / ${m.target} • ${describeReward(m)}</div>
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
  if (resetEl) resetEl.textContent = `Nouvelles quêtes dans ${getWeekEndText()}.`;

  // Succès (regroupés ici avec les missions)
  renderAchievements();

  // Compteurs des 3 onglets + point vert quand une récompense attend
  const count = (list, id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = `${list.filter(m => m.progress >= m.target).length} / ${list.length}`;
  };
  count(state.missions, "msDayCount");
  count(state.quests, "msWeekCount");
  const dots = {
    day: state.missions.some(isMissionReady),
    week: state.quests.some(isMissionReady),
    ach: countClaimableAchievements() > 0
  };
  document.querySelectorAll("#missionsTabs [data-ms]").forEach(b => {
    const dot = b.querySelector(".ms-dot");
    if (dot) dot.hidden = !dots[b.dataset.ms];
  });
}

function showMissionsPane(name) {
  document.querySelectorAll("#missionsTabs [data-ms]").forEach(b => b.classList.toggle("active", b.dataset.ms === name));
  document.querySelectorAll("#view-missions .ms-pane").forEach(p => { p.hidden = p.dataset.ms !== name; });
}

document.querySelectorAll("#missionsTabs [data-ms]").forEach(b => b.addEventListener("click", () => showMissionsPane(b.dataset.ms)));

// ---------- Couleurs vives des types (lueurs du Classeur) ----------
const TYPE_GLOW_COLORS = {
  "Normal": "#c9c2a6", "Feu": "#ff7a3d", "Eau": "#4ea8ff", "Plante": "#52d67a",
  "Électrik": "#ffd93d", "Glace": "#8ce8ff", "Combat": "#e0573b", "Poison": "#b866e8",
  "Sol": "#e0b25c", "Vol": "#9db4ff", "Psy": "#ff6fb0", "Insecte": "#a8d13c",
  "Roche": "#c4a76a", "Spectre": "#8a72d8", "Dragon": "#7a6bff", "Ténèbres": "#8a7363",
  "Acier": "#a9c0d6", "Fée": "#ff9ee0"
};

// ---------- Carte qu'on incline du doigt (fiche d'une carte) ----------
// La carte suit le doigt (ou la souris) en 3D, avec un reflet de lumière qui glisse dessus.
// Sans contact, elle se balance doucement toute seule.
function attachCardTilt(card) {
  if (!card || card.dataset.tilt) return;
  card.dataset.tilt = "1";
  card.classList.add("can-tilt");
  const glare = document.createElement("span");
  glare.className = "card-glare";
  glare.setAttribute("aria-hidden", "true");
  card.appendChild(glare);
  let raf = 0;
  // La taille de la carte AU REPOS : mesurer la carte déjà penchée la faisait trembler
  // (elle change de forme en penchant, donc la position de la souris aussi, etc.)
  let rest = null;
  const move = e => {
    if (!rest) {
      card.classList.add("tilt-measure");
      rest = card.getBoundingClientRect();
      card.classList.remove("tilt-measure");
    }
    const r = rest;
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      card.classList.add("is-tilting");
      card.style.setProperty("--ry", `${(x - 0.5) * 26}deg`);
      card.style.setProperty("--rx", `${(0.5 - y) * 22}deg`);
      card.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    });
  };
  const leave = () => {
    rest = null;
    cancelAnimationFrame(raf);
    card.classList.remove("is-tilting");
    card.style.setProperty("--rx", "0deg");
    card.style.setProperty("--ry", "0deg");
  };
  card.addEventListener("pointerdown", move);
  card.addEventListener("pointermove", move);
  card.addEventListener("pointerup", leave);
  card.addEventListener("pointercancel", leave);
  card.addEventListener("pointerleave", leave);
}
