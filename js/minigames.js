// ============================================================
// Stellaire TCG — Mini-jeux
// Étoile Filante (réflexes, avec leurres), Coffre Astral (bonneteau),
// Séquence Stellaire (mémoire, 4 astres), Pluie d'Astres (étoiles qui
// tombent + météores). La difficulté monte à chaque essai du jour.
// ============================================================

function triesLeft(field) {
  return Math.max(0, MAX_STAR_TRIES_PER_DAY - (Number(state[field]) || 0));
}

// Réserve un essai (false si la limite du jour est atteinte)
function useTry(field) {
  ensureDailyMinigameReset(state);
  if (triesLeft(field) <= 0) {
    showToast("Limite atteinte : 3 essais par jour. Reviens demain !");
    renderMinigames();
    return false;
  }
  state[field] = (Number(state[field]) || 0) + 1;
  saveState();
  return true;
}

function attemptIndex(field) {
  return Math.min(2, Math.max(0, (Number(state[field]) || 1) - 1));
}

function finishGame(message) {
  recordMinigamePlayed();
  saveState();
  renderAll();
  showToast(message);
}

function setHint(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

// Petites étincelles à l'endroit touché
function burstAt(arena, x, y, color) {
  for (let i = 0; i < 8; i++) {
    const p = document.createElement("span");
    p.className = "mg-spark";
    const a = (Math.PI * 2 * i) / 8;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.style.setProperty("--x", `${Math.cos(a) * 34}px`);
    p.style.setProperty("--y", `${Math.sin(a) * 34}px`);
    p.style.setProperty("--c", color);
    arena.appendChild(p);
    setTimeout(() => p.remove(), 600);
  }
}

function randomSpot(arena, size) {
  return {
    left: 8 + Math.random() * Math.max(10, arena.clientWidth - size - 16),
    top: 8 + Math.random() * Math.max(10, arena.clientHeight - size - 16)
  };
}

// ============================================================
// 1. Étoile Filante : attrape l'étoile dorée, évite les leurres
// ============================================================
let starRoundRunning = false;
let starWaiting = false;
let starTimers = [];

function clearStarTimers() {
  starTimers.forEach(clearTimeout);
  starTimers = [];
}

function endStarRound(message) {
  clearStarTimers();
  starRoundRunning = false;
  starWaiting = false;
  const arena = document.getElementById("starArena");
  arena.classList.remove("is-armed");
  arena.querySelectorAll(".mg-target").forEach(el => el.remove());
  finishGame(message);
}

document.getElementById("playStarGameBtn").addEventListener("click", () => {
  if (starRoundRunning || !useTry("starTriesUsed")) return;
  starRoundRunning = true;
  starWaiting = true;
  renderMinigames();

  const arena = document.getElementById("starArena");
  arena.classList.add("is-armed");
  setHint("starArenaHint", "Attends l'étoile dorée… ne touche rien avant !");

  const idx = attemptIndex("starTriesUsed");
  const size = STAR_SIZE_PX[idx];
  const windowMs = STAR_WINDOW_MS[idx];
  const decoys = 2 + idx; // 2, 3 puis 4 leurres

  starTimers.push(setTimeout(() => {
    if (!starRoundRunning) return;
    starWaiting = false;
    setHint("starArenaHint", "");

    // Leurres (étoiles rouges) : les toucher fait perdre
    for (let i = 0; i < decoys; i++) {
      const d = document.createElement("button");
      d.type = "button";
      d.className = "mg-target mg-decoy";
      d.textContent = "★";
      const spot = randomSpot(arena, size);
      Object.assign(d.style, { left: `${spot.left}px`, top: `${spot.top}px`, width: `${size}px`, height: `${size}px` });
      d.style.setProperty("--dx", `${(Math.random() - 0.5) * 80}px`);
      d.style.setProperty("--dy", `${(Math.random() - 0.5) * 60}px`);
      d.addEventListener("click", e => {
        e.stopPropagation();
        if (!starRoundRunning) return;
        endStarRound("Raté : c'était un leurre ! Seule l'étoile dorée compte.");
      });
      arena.appendChild(d);
    }

    // La vraie étoile dorée, qui file en travers de l'écran
    const target = document.createElement("button");
    target.type = "button";
    target.className = "mg-target mg-gold";
    target.textContent = "★";
    const spot = randomSpot(arena, size);
    Object.assign(target.style, { left: `${spot.left}px`, top: `${spot.top}px`, width: `${size}px`, height: `${size}px` });
    const dx = (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 50);
    const dy = (Math.random() - 0.5) * 50;
    target.style.setProperty("--dx", `${dx}px`);
    target.style.setProperty("--dy", `${dy}px`);
    target.style.setProperty("--trail", `${(Math.atan2(dy, dx) * 180) / Math.PI}deg`);
    target.style.setProperty("--t", `${windowMs}ms`);
    const appearedAt = performance.now();

    target.addEventListener("click", e => {
      e.stopPropagation();
      if (!starRoundRunning) return;
      const reactionMs = Math.round(performance.now() - appearedAt);
      const r = target.getBoundingClientRect();
      const a = arena.getBoundingClientRect();
      burstAt(arena, r.left - a.left + r.width / 2, r.top - a.top + r.height / 2, "#ffd166");
      const gain = reactionMs < 450 ? 30 : reactionMs < 700 ? 20 : 12;
      state.coins += gain;
      const isRecord = recordStarTime(reactionMs); // classement de rapidité (js/etoile.js)
      endStarRound(`Étoile attrapée en ${reactionMs} ms : +${gain} pièces !${isRecord ? " Nouveau record de la semaine !" : ""}`);
    });
    arena.appendChild(target);

    starTimers.push(setTimeout(() => {
      if (starRoundRunning) endStarRound("Trop tard ! L'étoile filante a disparu.");
    }, windowMs));
  }, 900 + Math.random() * 1800));
});

// Toucher le ciel avant l'apparition = essai perdu
document.getElementById("starArena").addEventListener("click", e => {
  if (!starRoundRunning || !starWaiting || e.target.closest(".mg-target")) return;
  endStarRound("Trop tôt ! Attends que l'étoile apparaisse.");
});

// ============================================================
// 2. Coffre Astral : le booster est dans le coffre doré… suis-le !
// ============================================================
let shellRunning = false;
let shellPicking = false;
let shellSlots = [0, 1, 2];   // shellSlots[coffre] = position (0, 1, 2)
let shellPrizes = null;

function placeChests() {
  for (let c = 0; c < 3; c++) {
    const el = document.getElementById(`pickChest${c}Btn`);
    el.style.setProperty("--slot", shellSlots[c]);
  }
}

function setChestFace(c, icon, label, open) {
  const el = document.getElementById(`pickChest${c}Btn`);
  el.querySelector(".chest-icon").textContent = icon;
  el.querySelector(".chest-sub").textContent = label;
  el.classList.toggle("is-open", !!open);
}

document.getElementById("playChestGameBtn").addEventListener("click", () => {
  ensureDailyMinigameReset(state);
  if (shellRunning) return;
  if (state.chestOpenedIndex >= 0) {
    showToast("Tu as déjà ouvert ton coffre aujourd'hui !");
    return;
  }
  shellRunning = true;
  shellSlots = [0, 1, 2];
  // Le coffre 0 contient toujours le booster au départ, on le montre puis on mélange
  shellPrizes = [
    { type: "booster", amount: 1, label: "+1 Booster" },
    { type: "coins", amount: 20, label: "+20 pièces" },
    { type: "coins", amount: 10, label: "+10 pièces" }
  ];
  const start = Math.floor(Math.random() * 3);
  shellSlots = [start, (start + 1) % 3, (start + 2) % 3];
  placeChests();
  for (let c = 0; c < 3; c++) {
    const el = document.getElementById(`pickChest${c}Btn`);
    el.classList.remove("chosen", "is-prize");
    el.disabled = true;
    setChestFace(c, c === 0 ? "🎴" : "🪙", shellPrizes[c].label, true);
  }
  document.getElementById(`pickChest0Btn`).classList.add("is-prize");
  document.getElementById("playChestGameBtn").disabled = true;
  setHint("chestHint", "Retiens où est le booster…");

  setTimeout(() => {
    for (let c = 0; c < 3; c++) setChestFace(c, "🧰", "?", false);
    document.getElementById("pickChest0Btn").classList.remove("is-prize");
    setHint("chestHint", "Suis le coffre des yeux !");
    let n = 0;
    const swap = () => {
      if (n >= SHELL_SWAPS) {
        shellPicking = true;
        for (let c = 0; c < 3; c++) document.getElementById(`pickChest${c}Btn`).disabled = false;
        setHint("chestHint", "Où est le booster ? Choisis un coffre.");
        return;
      }
      const a = Math.floor(Math.random() * 3);
      const b = (a + 1 + Math.floor(Math.random() * 2)) % 3;
      [shellSlots[a], shellSlots[b]] = [shellSlots[b], shellSlots[a]];
      placeChests();
      n += 1;
      setTimeout(swap, Math.max(230, 470 - n * 28)); // de plus en plus vite
    };
    setTimeout(swap, 400);
  }, 1400);
});

[0, 1, 2].forEach(c => {
  document.getElementById(`pickChest${c}Btn`).addEventListener("click", () => {
    if (!shellPicking) return;
    shellPicking = false;
    shellRunning = false;
    // On enregistre les récompenses dans l'ordre d'affichage (positions)
    const bySlot = [null, null, null];
    for (let k = 0; k < 3; k++) bySlot[shellSlots[k]] = shellPrizes[k];
    state.chestRewards = bySlot;
    state.chestOpenedIndex = shellSlots[c];
    const won = shellPrizes[c];
    if (won.type === "booster") state.boosters += won.amount;
    else state.coins += won.amount;
    for (let k = 0; k < 3; k++) {
      document.getElementById(`pickChest${k}Btn`).disabled = true;
      setChestFace(k, k === 0 ? "🎴" : "🪙", shellPrizes[k].label, true);
    }
    document.getElementById(`pickChest${c}Btn`).classList.add("chosen");
    document.getElementById("pickChest0Btn").classList.add("is-prize");
    finishGame(won.type === "booster" ? "Bien suivi ! +1 Booster !" : `Raté… le booster était ailleurs. ${won.label}.`);
  });
});

// ============================================================
// 3. Séquence Stellaire : retiens l'ordre des 4 astres
// ============================================================
let seqTarget = [];
let seqInput = [];
let seqAcceptingInput = false;
let seqPlayingDemo = false;

function flashSeqPad(idx, ok = true) {
  const pad = document.getElementById(`seqPad${idx}`);
  if (!pad) return;
  pad.classList.remove("lit", "wrong");
  void pad.offsetWidth;
  pad.classList.add(ok ? "lit" : "wrong");
  setTimeout(() => pad.classList.remove("lit", "wrong"), 380);
}

function renderSeqProgress() {
  const box = document.getElementById("seqProgress");
  if (!box) return;
  box.innerHTML = seqTarget.map((_, i) => `<span class="${i < seqInput.length ? "done" : ""}"></span>`).join("");
}

document.getElementById("playSeqGameBtn").addEventListener("click", () => {
  if (seqPlayingDemo || seqAcceptingInput || !useTry("seqTriesUsed")) return;
  const idx = attemptIndex("seqTriesUsed");
  const length = SEQ_LENGTHS[idx];
  const step = SEQ_STEP_MS[idx];
  seqPlayingDemo = true;
  seqInput = [];
  seqTarget = [];
  for (let s = 0; s < length; s++) {
    // Jamais 3 fois le même astre d'affilée
    let p;
    do { p = Math.floor(Math.random() * 4); } while (s >= 2 && p === seqTarget[s - 1] && p === seqTarget[s - 2]);
    seqTarget.push(p);
  }
  renderMinigames();
  renderSeqProgress();
  setHint("seqHint", `Observe les ${length} astres…`);
  seqTarget.forEach((padIdx, i) => setTimeout(() => flashSeqPad(padIdx), 700 + i * step));
  setTimeout(() => {
    seqPlayingDemo = false;
    seqAcceptingInput = true;
    renderMinigames();
    setHint("seqHint", "À toi ! Répète la séquence.");
  }, 700 + length * step + 200);
});

[0, 1, 2, 3].forEach(idx => {
  document.getElementById(`seqPad${idx}`).addEventListener("click", () => {
    if (!seqAcceptingInput) return;
    seqInput.push(idx);
    const pos = seqInput.length - 1;
    if (seqInput[pos] !== seqTarget[pos]) {
      flashSeqPad(idx, false);
      seqAcceptingInput = false;
      setHint("seqHint", "Mauvais astre !");
      finishGame(`Séquence ratée (${pos} / ${seqTarget.length}).`);
      return;
    }
    flashSeqPad(idx);
    renderSeqProgress();
    if (seqInput.length === seqTarget.length) {
      seqAcceptingInput = false;
      state.boosters += 1;
      setHint("seqHint", "Parfait !");
      finishGame("Séquence parfaite ! +1 Booster gagné !");
    }
  });
});

// ============================================================
// 4. Pluie d'Astres : attrape les étoiles, évite les météores
// ============================================================
let rainActive = false;
let rainCaught = 0;
let rainLives = 0;
let rainSpawnTimer = null;

function renderRainHud() {
  const hud = document.getElementById("rainHud");
  if (!hud) return;
  hud.innerHTML = `<span class="rain-lives">${"❤️".repeat(rainLives)}${"🖤".repeat(Math.max(0, RAIN_LIVES - rainLives))}</span>
    <span class="rain-score">✦ ${rainCaught} / ${RAIN_GOAL}</span>`;
}

function stopRain(message) {
  rainActive = false;
  clearTimeout(rainSpawnTimer);
  const arena = document.getElementById("rainArena");
  arena.querySelectorAll(".rain-drop").forEach(el => el.remove());
  arena.classList.remove("is-armed");
  finishGame(message);
}

function loseRainLife() {
  if (!rainActive) return;
  rainLives -= 1;
  renderRainHud();
  const arena = document.getElementById("rainArena");
  arena.classList.remove("hurt");
  void arena.offsetWidth;
  arena.classList.add("hurt");
  if (rainLives <= 0) stopRain(`Pluie d'Astres perdue (${rainCaught} / ${RAIN_GOAL} étoiles).`);
}

function spawnRainDrop() {
  if (!rainActive) return;
  const arena = document.getElementById("rainArena");
  const idx = attemptIndex("rainTriesUsed");
  const fall = RAIN_FALL_MS[idx] * (0.85 + Math.random() * 0.3);
  const meteor = Math.random() < 0.28 + idx * 0.05;
  const size = meteor ? 46 : 44;
  const drop = document.createElement("button");
  drop.type = "button";
  drop.className = "rain-drop " + (meteor ? "is-meteor" : "is-star");
  drop.textContent = meteor ? "☄️" : "✦";
  drop.style.left = `${6 + Math.random() * Math.max(10, arena.clientWidth - size - 12)}px`;
  drop.style.width = `${size}px`;
  drop.style.height = `${size}px`;
  drop.style.setProperty("--fall", `${fall}ms`);
  drop.style.setProperty("--h", `${arena.clientHeight + 60}px`);

  drop.addEventListener("click", e => {
    e.stopPropagation();
    if (!rainActive || drop.dataset.done) return;
    drop.dataset.done = "1";
    const r = drop.getBoundingClientRect();
    const a = arena.getBoundingClientRect();
    burstAt(arena, r.left - a.left + r.width / 2, r.top - a.top + r.height / 2, meteor ? "#ff5c7a" : "#bfe6ff");
    drop.remove();
    if (meteor) { loseRainLife(); return; }
    rainCaught += 1;
    renderRainHud();
    if (rainCaught >= RAIN_GOAL) {
      state.boosters += 1;
      stopRain(`Pluie d'Astres réussie (${RAIN_GOAL} étoiles) ! +1 Booster !`);
    }
  });
  // Une étoile qui touche le sol = une vie perdue (les météores, eux, peuvent tomber)
  drop.addEventListener("animationend", () => {
    if (drop.dataset.done) return;
    drop.dataset.done = "1";
    drop.remove();
    if (!meteor) loseRainLife();
  });
  arena.appendChild(drop);

  const gap = Math.max(380, 820 - rainCaught * 30 - idx * 90); // de plus en plus dense
  rainSpawnTimer = setTimeout(spawnRainDrop, gap);
}

document.getElementById("playRainGameBtn").addEventListener("click", () => {
  if (rainActive || !useTry("rainTriesUsed")) return;
  rainActive = true;
  rainCaught = 0;
  rainLives = RAIN_LIVES;
  document.getElementById("rainArena").classList.add("is-armed");
  setHint("rainArenaHint", "");
  renderMinigames();
  renderRainHud();
  rainSpawnTimer = setTimeout(spawnRainDrop, 500);
});

// ============================================================
// Affichage
// ============================================================
function renderTryDots(id, field) {
  const el = document.getElementById(id);
  if (!el) return;
  const left = triesLeft(field);
  el.innerHTML = Array.from({ length: MAX_STAR_TRIES_PER_DAY }, (_, i) => `<span class="${i < left ? "on" : ""}"></span>`).join("");
  el.setAttribute("aria-label", `${left} essai${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""}`);
}

function renderMinigames() {
  ensureDailyMinigameReset(state);

  // Étoile Filante
  renderTryDots("starGameStatus", "starTriesUsed");
  document.getElementById("playStarGameBtn").disabled = starRoundRunning || triesLeft("starTriesUsed") <= 0;
  if (!starRoundRunning) {
    setHint("starArenaHint", triesLeft("starTriesUsed") <= 0
      ? "Reviens demain pour de nouveaux essais !"
      : "Touche l'étoile dorée dès qu'elle apparaît. Attention aux leurres rouges !");
  }

  // Coffre Astral
  const picked = state.chestOpenedIndex >= 0 && state.chestOpenedIndex <= 2;
  const chestStatus = document.getElementById("chestGameStatus");
  chestStatus.innerHTML = `<span class="${picked ? "" : "on"}"></span>`;
  document.getElementById("playChestGameBtn").disabled = picked || shellRunning;
  if (!shellRunning) {
    if (picked && Array.isArray(state.chestRewards)) {
      for (let c = 0; c < 3; c++) {
        const el = document.getElementById(`pickChest${c}Btn`);
        el.style.setProperty("--slot", c);
        el.disabled = true;
        el.classList.toggle("chosen", c === state.chestOpenedIndex);
        el.classList.toggle("is-prize", state.chestRewards[c].type === "booster");
        setChestFace(c, state.chestRewards[c].type === "booster" ? "🎴" : "🪙", state.chestRewards[c].label, true);
      }
      setHint("chestHint", "Coffre ouvert aujourd'hui. Reviens demain !");
    } else if (!picked) {
      for (let c = 0; c < 3; c++) {
        const el = document.getElementById(`pickChest${c}Btn`);
        el.style.setProperty("--slot", c);
        el.disabled = true;
        el.classList.remove("chosen", "is-prize");
        setChestFace(c, "🧰", "?", false);
      }
      setHint("chestHint", "Le booster est caché dans un coffre, puis les coffres sont mélangés.");
    }
  }

  // Séquence Stellaire
  renderTryDots("seqGameStatus", "seqTriesUsed");
  document.getElementById("playSeqGameBtn").disabled = seqPlayingDemo || seqAcceptingInput || triesLeft("seqTriesUsed") <= 0;
  const seqIdx = Math.min(2, Number(state.seqTriesUsed) || 0);
  if (!seqPlayingDemo && !seqAcceptingInput) {
    setHint("seqHint", triesLeft("seqTriesUsed") <= 0
      ? "Reviens demain pour de nouveaux essais !"
      : `Prochain essai : ${SEQ_LENGTHS[seqIdx]} astres à retenir.`);
  }

  // Pluie d'Astres
  renderTryDots("rainGameStatus", "rainTriesUsed");
  document.getElementById("playRainGameBtn").disabled = rainActive || triesLeft("rainTriesUsed") <= 0;
  if (!rainActive) {
    setHint("rainArenaHint", triesLeft("rainTriesUsed") <= 0
      ? "Reviens demain pour de nouveaux essais !"
      : `Attrape ${RAIN_GOAL} étoiles ✦ sans en laisser tomber 3. Ne touche pas les météores ☄️ !`);
    const hud = document.getElementById("rainHud");
    if (hud) hud.innerHTML = "";
  }
}
