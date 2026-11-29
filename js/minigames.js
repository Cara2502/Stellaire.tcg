// ============================================================
// Stellaire TCG — Mini-jeux
// Séquence Stellaire, Pluie d'Astres, Étoile Filante, Coffre Astral.
// ============================================================

let seqTarget = [];
let seqInput = [];
let seqAcceptingInput = false;
let seqPlayingDemo = false;

function flashSeqPad(idx, labelText) {
  const pad = document.getElementById(`seqPad${idx}`);
  const sub = document.getElementById(`seqSub${idx}`);
  if (!pad) return;
  pad.classList.add("chosen");
  if (sub && labelText) sub.textContent = labelText;
  setTimeout(() => {
    pad.classList.remove("chosen");
    if (sub) sub.textContent = `Touche ${idx + 1}`;
  }, 420);
}

function startSeqGame() {
  ensureDailyMinigameReset(state);
  if (seqPlayingDemo) return;
  if ((state.seqTriesUsed || 0) >= MAX_STAR_TRIES_PER_DAY) {
    showToast("Limite atteinte : 3 essais par jour.");
    renderMinigames();
    return;
  }
  if (seqAcceptingInput) return;
  state.seqTriesUsed = (state.seqTriesUsed || 0) + 1;
  seqPlayingDemo = true;
  seqAcceptingInput = false;
  seqInput = [];
  const seqAttemptIdx = Math.min(SEQ_LENGTHS.length - 1, Math.max(0, (state.seqTriesUsed || 1) - 1));
  const seqLength = SEQ_LENGTHS[seqAttemptIdx];
  const seqStepInterval = SEQ_STEP_MS[seqAttemptIdx];
  seqTarget = [];
  for (let s = 0; s < seqLength; s++) {
    seqTarget.push(Math.floor(Math.random() * 3));
  }
  saveState();
  renderMinigames();
  showToast(`Observez bien les ${seqLength} astres...`);

  seqTarget.forEach((padIdx, step) => {
    setTimeout(() => {
      flashSeqPad(padIdx, `Étape ${step + 1}`);
    }, 900 + step * seqStepInterval);
  });

  setTimeout(() => {
    seqPlayingDemo = false;
    seqAcceptingInput = true;
    renderMinigames();
    showToast(`À vous ! Répétez les ${seqLength} astres.`);
  }, 900 + seqTarget.length * seqStepInterval + 250);
}

[0, 1, 2].forEach(idx => {
  const pad = document.getElementById(`seqPad${idx}`);
  if (!pad) return;
  pad.addEventListener("click", () => {
    if (!seqAcceptingInput) return;
    flashSeqPad(idx, "Validé");
    seqInput.push(idx);
    const pos = seqInput.length - 1;
    if (seqInput[pos] !== seqTarget[pos]) {
      seqAcceptingInput = false;
      updateMissionProgress("m-3", 1, false);
      updateMissionProgress("m-7", 1, false);
      saveState();
      renderAll();
      showToast("Mauvais astre ! Séquence ratée.");
      return;
    }
    if (seqInput.length === seqTarget.length) {
      seqAcceptingInput = false;
      state.boosters += 1;
      updateMissionProgress("m-3", 1, false);
      updateMissionProgress("m-7", 1, false);
      saveState();
      renderAll();
      showToast("Séquence réussie ! +1 Booster gagné !");
    }
  });
});

const playSeqBtn = document.getElementById("playSeqGameBtn");
if (playSeqBtn) playSeqBtn.addEventListener("click", startSeqGame);

let rainActive = false;
let rainCaught = 0;
let rainTimer = null;

function cleanupRainArena() {
  clearTimeout(rainTimer);
  rainActive = false;
  const arena = document.getElementById("rainArena");
  if (arena) {
    arena.querySelectorAll(".shooting-star-target").forEach(el => el.remove());
  }
}

function spawnRainStar() {
  if (!rainActive) return;
  const arena = document.getElementById("rainArena");
  const hint = document.getElementById("rainArenaHint");
  if (!arena) return;
  arena.querySelectorAll(".shooting-star-target").forEach(el => el.remove());

  const rainAttemptIdx = Math.min(RAIN_WINDOW_MS.length - 1, Math.max(0, (state.rainTriesUsed || 1) - 1));
  const rainTargetCount = RAIN_TARGETS;
  const rainWindowMs = RAIN_WINDOW_MS[rainAttemptIdx];
  const rainStarPx = RAIN_SIZE_PX[rainAttemptIdx];

  if (rainCaught >= rainTargetCount) {
    cleanupRainArena();
    state.boosters += 1;
    updateMissionProgress("m-3", 1, false);
    updateMissionProgress("m-7", 1, false);
    saveState();
    renderAll();
    showToast(`Pluie d'Astres réussie (${rainTargetCount}/${rainTargetCount}) ! +1 Booster !`);
    return;
  }

  if (hint) hint.textContent = `Étoiles touchées : ${rainCaught} / ${rainTargetCount}`;

  const star = document.createElement("button");
  star.type = "button";
  star.className = "shooting-star-target";
  star.textContent = "✦";
  star.style.width = `${rainStarPx}px`;
  star.style.height = `${rainStarPx}px`;
  star.style.fontSize = `${Math.max(15, Math.round(rainStarPx * 0.48))}px`;

  const maxLeft = Math.max(12, arena.clientWidth - (rainStarPx + 10));
  const maxTop = Math.max(12, arena.clientHeight - (rainStarPx + 10));
  star.style.left = `${10 + Math.floor(Math.random() * maxLeft)}px`;
  star.style.top = `${10 + Math.floor(Math.random() * maxTop)}px`;

  let hit = false;
  star.addEventListener("click", () => {
    if (hit || !rainActive) return;
    hit = true;
    clearTimeout(rainTimer);
    rainCaught += 1;
    star.remove();
    spawnRainStar();
  });

  arena.appendChild(star);

  rainTimer = setTimeout(() => {
    if (hit || !rainActive) return;
    cleanupRainArena();
    updateMissionProgress("m-3", 1, false);
    updateMissionProgress("m-7", 1, false);
    saveState();
    renderAll();
    showToast(`Pluie d'Astres terminée (${rainCaught}/${rainTargetCount} touchées).`);
  }, rainWindowMs);
}

const playRainBtn = document.getElementById("playRainGameBtn");
if (playRainBtn) {
  playRainBtn.addEventListener("click", () => {
    ensureDailyMinigameReset(state);
    if (rainActive) return;
    if ((state.rainTriesUsed || 0) >= MAX_STAR_TRIES_PER_DAY) {
      showToast("Limite atteinte : 3 essais par jour.");
      renderMinigames();
      return;
    }
    state.rainTriesUsed = (state.rainTriesUsed || 0) + 1;
    rainActive = true;
    rainCaught = 0;
    saveState();
    renderMinigames();
    spawnRainStar();
  });
}

// MINI-GAMES RENDERING & ANTI-SPAM LOGIC
let starRoundRunning = false;
let starTimeoutId = null;

function renderMinigames() {
  ensureDailyMinigameReset(state);
  const triesLeft = Math.max(0, MAX_STAR_TRIES_PER_DAY - state.starTriesUsed);
  const starStatus = document.getElementById("starGameStatus");
  const starBtn = document.getElementById("playStarGameBtn");
  const starHint = document.getElementById("starArenaHint");

  starStatus.textContent = `${triesLeft} / ${MAX_STAR_TRIES_PER_DAY} essais`;
  starBtn.disabled = starRoundRunning || triesLeft <= 0;

  if (!starRoundRunning) {
    if (triesLeft <= 0) {
      starHint.textContent = "Limite quotidienne atteinte (3 essais). Revenez demain !";
    } else {
      starHint.textContent = "Appuyez sur « Lancer » puis touchez vite l'étoile dorée !";
    }
  }

  // Chest game: ONLY 1 chest can be opened per day
  const chestStatus = document.getElementById("chestGameStatus");
  const alreadyPicked = state.chestOpenedIndex >= 0 && state.chestOpenedIndex <= 2;

  if (!alreadyPicked) {
    chestStatus.textContent = "1 choix disponible";
    for (let i = 0; i < 3; i++) {
      const btn = document.getElementById(`pickChest${i}Btn`);
      const sub = document.getElementById(`chestSub${i}`);
      btn.disabled = false;
      btn.classList.remove("chosen");
      btn.querySelector(".chest-icon").textContent = "🧰";
      sub.textContent = "Scellé";
    }
  } else {
    chestStatus.textContent = "Coffre ouvert aujourd'hui";
    const rewards = Array.isArray(state.chestRewards) ? state.chestRewards : [
      { label: "+45 pièces" },
      { label: "+1 Booster" },
      { label: "+30 pièces" }
    ];
    for (let i = 0; i < 3; i++) {
      const btn = document.getElementById(`pickChest${i}Btn`);
      const sub = document.getElementById(`chestSub${i}`);
      btn.disabled = true;
      if (i === state.chestOpenedIndex) {
        btn.classList.add("chosen");
        btn.querySelector(".chest-icon").textContent = "✨";
        sub.textContent = `Ouvert : ${rewards[i].label}`;
      } else {
        btn.classList.remove("chosen");
        btn.querySelector(".chest-icon").textContent = "🔒";
        sub.textContent = `Verrouillé (${rewards[i].label})`;
      }
    }
  }

  const seqTriesLeft = Math.max(0, MAX_STAR_TRIES_PER_DAY - (state.seqTriesUsed || 0));
  const seqStatus = document.getElementById("seqGameStatus");
  const seqBtn = document.getElementById("playSeqGameBtn");
  if (seqStatus) seqStatus.textContent = `${seqTriesLeft} / ${MAX_STAR_TRIES_PER_DAY} essais`;
  if (seqBtn && !seqPlayingDemo) seqBtn.disabled = seqTriesLeft <= 0;

  const rainTriesLeft = Math.max(0, MAX_STAR_TRIES_PER_DAY - (state.rainTriesUsed || 0));
  const rainStatus = document.getElementById("rainGameStatus");
  const rainBtn = document.getElementById("playRainGameBtn");
  const rainHint = document.getElementById("rainArenaHint");
  if (rainStatus) rainStatus.textContent = `${rainTriesLeft} / ${MAX_STAR_TRIES_PER_DAY} essais`;
  if (rainBtn && !rainActive) rainBtn.disabled = rainTriesLeft <= 0;
  if (rainHint && !rainActive) {
    rainHint.textContent = rainTriesLeft <= 0
      ? "Limite quotidienne atteinte (3 essais). Revenez demain !"
      : "Appuyez sur « Lancer » pour démarrer la pluie d'astres.";
  }
}


// ÉTOILE FILANTE REFLEX MINI-GAME (NO INFINITE SPAM)
const playStarBtn = document.getElementById("playStarGameBtn");
const freshStarBtn = playStarBtn.cloneNode(true);
playStarBtn.parentNode.replaceChild(freshStarBtn, playStarBtn);
freshStarBtn.addEventListener("click", () => {
  ensureDailyMinigameReset(state);
  if (starRoundRunning) return;
  if (state.starTriesUsed >= MAX_STAR_TRIES_PER_DAY) {
    showToast("Limite atteinte : 3 essais par jour.");
    renderMinigames();
    return;
  }

  // Consume 1 daily try immediately upon launch so spamming "Lancer" is impossible
  state.starTriesUsed += 1;
  starRoundRunning = true;
  saveState();
  renderMinigames();

  const arena = document.getElementById("starArena");
  const hint = document.getElementById("starArenaHint");
  hint.textContent = "Prépare-toi...";

  const oldTarget = arena.querySelector(".shooting-star-target");
  if (oldTarget) oldTarget.remove();

  const starAttemptIdx = Math.min(STAR_WINDOW_MS.length - 1, Math.max(0, (state.starTriesUsed || 1) - 1));
  const starWindowMs = STAR_WINDOW_MS[starAttemptIdx];
  const starSizePx = STAR_SIZE_PX[starAttemptIdx];
  const spawnDelay = 500 + Math.floor(Math.random() * 850);
  starTimeoutId = setTimeout(() => {
    if (!starRoundRunning) return;
    hint.textContent = "";

    const target = document.createElement("button");
    target.type = "button";
    target.className = "shooting-star-target";
    target.textContent = "★";
    target.style.width = `${starSizePx}px`;
    target.style.height = `${starSizePx}px`;
    target.style.fontSize = `${Math.max(15, Math.round(starSizePx * 0.48))}px`;

    const maxLeft = Math.max(12, arena.clientWidth - (starSizePx + 10));
    const maxTop = Math.max(12, arena.clientHeight - (starSizePx + 10));
    target.style.left = `${10 + Math.floor(Math.random() * maxLeft)}px`;
    target.style.top = `${10 + Math.floor(Math.random() * maxTop)}px`;

    const appearedAt = Date.now();
    let caught = false;

    target.addEventListener("click", () => {
      if (caught || !starRoundRunning) return;
      caught = true;
      clearTimeout(starTimeoutId);
      starRoundRunning = false;
      target.remove();

      const reactionMs = Date.now() - appearedAt;
      const gain = reactionMs < 600 ? 45 : reactionMs < 1000 ? 35 : 25;
      state.coins += gain;
      updateMissionProgress("m-3", 1, false);
      updateMissionProgress("m-7", 1, false);
      saveState();
      renderAll();
      const isRecord = recordStarTime(reactionMs); // classement de rapidité (js/etoile.js)
      showToast(`Étoile attrapée (${reactionMs} ms) : +${gain} pièces !${isRecord ? " Nouveau record de la semaine !" : ""}`);
    });

    arena.appendChild(target);

    // L'étoile disparaît un peu plus vite à chaque essai du jour
    starTimeoutId = setTimeout(() => {
      if (caught) return;
      starRoundRunning = false;
      target.remove();
      updateMissionProgress("m-3", 1, false);
      updateMissionProgress("m-7", 1, false);
      saveState();
      renderAll();
      showToast("Trop tard ! L'étoile filante a disparu.");
    }, starWindowMs);
  }, spawnDelay);
});

// COFFRE ASTRAL (ONLY 1 CHEST PICKABLE PER DAY)
[0, 1, 2].forEach(chestIdx => {
  document.getElementById(`pickChest${chestIdx}Btn`).addEventListener("click", () => {
    ensureDailyMinigameReset(state);
    if (state.chestOpenedIndex >= 0) {
      showToast("Tu as déjà ouvert ton coffre aujourd'hui !");
      renderMinigames();
      return;
    }

    // Generate 3 distinct chest contents and lock the choice immediately
    const pool = [
      { type: "booster", amount: 1, label: "+1 Booster" },
      { type: "coins", amount: 45, label: "+45 pièces" },
      { type: "coins", amount: 20, label: "+20 pièces" }
    ];
    // Shuffle pool
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    state.chestRewards = pool;
    state.chestOpenedIndex = chestIdx;
    const won = pool[chestIdx];

    if (won.type === "booster") {
      state.boosters += won.amount;
    } else {
      state.coins += won.amount;
    }

    updateMissionProgress("m-3", 1, false);
    updateMissionProgress("m-7", 1, false);
    saveState();
    renderAll();
    showToast(`Coffre ${chestIdx + 1} ouvert : ${won.label} !`);
  });
});
