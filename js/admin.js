// ============================================================
// Stellaire TCG — Admin
// Accès créateur caché (5 appuis sur « Gemini » + code PIN).
// ============================================================

// HIDDEN ADMIN ACCESS ON FOOTER (5 TAPS) + PIN vérifié par empreinte (jamais écrit en clair, jamais enregistré)
let geminiClicks = 0;
let geminiClickResetTimer = null;

["geminiAdminTrigger", "geminiAdminTrigger2"].forEach(trigId => document.getElementById(trigId).addEventListener("click", () => {
  geminiClicks += 1;
  clearTimeout(geminiClickResetTimer);
  geminiClickResetTimer = setTimeout(() => {
    geminiClicks = 0;
  }, 2500);

  if (geminiClicks >= 5) {
    geminiClicks = 0;
    if (state.adminUnlocked) {
      switchTab("admin");
    } else {
      document.getElementById("pinInput").value = "";
      document.getElementById("pinModal").classList.add("open");
      setTimeout(() => document.getElementById("pinInput").focus(), 60);
    }
  }
}));

document.getElementById("closePinModalBtn").addEventListener("click", () => {
  document.getElementById("pinModal").classList.remove("open");
});

// --- Vérification du PIN par empreinte SHA-256 (le code n'apparaît plus en clair) ---
const ADMIN_PIN_SALT = "stellaire-admin-v1:";
const ADMIN_PIN_HASH = "9ae1bc594819f75394b92de262fe73782aa501414edc46f99c80e667f548c1e1";
const pinLimiter = createLimiter(5, 60000);

function sha256Hex(message) {
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const bytes = new TextEncoder().encode(message);
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((len * 8) / 0x100000000), false);
  view.setUint32(padded.length - 4, (len * 8) >>> 0, false);
  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H, x => x.toString(16).padStart(8, "0")).join("");
}

document.getElementById("submitPinBtn").addEventListener("click", () => {
  const wait = pinLimiter.secondsLeft();
  if (wait > 0) {
    showToast(`Trop d'essais. Réessayez dans ${wait} s.`);
    return;
  }
  const code = document.getElementById("pinInput").value.trim();
  if (/^\d{4}$/.test(code) && sha256Hex(ADMIN_PIN_SALT + code) === ADMIN_PIN_HASH) {
    pinLimiter.reset();
    state.adminUnlocked = true; // valable pour cette session uniquement (non enregistré)
    applyMaintenance();
    document.getElementById("pinModal").classList.remove("open");
    renderStats();
    switchTab("admin");
    showToast("Contrôle administrateur déverrouillé.");
  } else {
    pinLimiter.fail();
    showToast("Code PIN incorrect.");
  }
});

document.getElementById("pinInput").addEventListener("keydown", e => {
  if (e.key === "Enter") {
    document.getElementById("submitPinBtn").click();
  }
});

document.getElementById("adminBigPackBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  const bigPull = [];
  for (let i = 0; i < 10; i++) {
    bigPull.push(rollBigPackCard(i));
  }
  startFullscreenReveal(bigPull, true);
});

document.getElementById("adminGrantBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  state.boosters += 5;
  state.coins += 1000;
  saveState();
  renderAll();
  showToast("+5 Boosters et +1 000 Pièces ajoutés.");
});

document.getElementById("adminResetMinigamesBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  state.minigameDay = getTodayKey();
  state.starTriesUsed = 0;
  state.seqTriesUsed = 0;
  state.rainTriesUsed = 0;
  state.chestOpenedIndex = -1;
  state.chestRewards = null;
  saveState();
  renderMinigames();
  showToast("Mini-jeux du jour réactivés.");
});

document.getElementById("adminResetBtn").addEventListener("click", () => {
  if (!state.adminUnlocked) return;
  state = createDefaultState();
  saveState();
  renderAll();
  switchTab("boosters");
  showToast("Progression réinitialisée.");
});

document.getElementById("skipToSummaryBtn").addEventListener("click", finishRevealToSummary);
document.getElementById("closeRevealBtn").addEventListener("click", finishRevealToSummary);
document.getElementById("closeCardModalBtn").addEventListener("click", () => {
  document.getElementById("cardModal").classList.remove("open");
});

document.getElementById("cardModal").addEventListener("click", e => {
  if (e.target.id === "cardModal") e.target.classList.remove("open");
});

document.getElementById("pinModal").addEventListener("click", e => {
  if (e.target.id === "pinModal") e.target.classList.remove("open");
});

// Dynamic domain display
const hostName = window.location.hostname;
if (hostName) {
  document.getElementById("footerDomain").textContent = hostName;
}
