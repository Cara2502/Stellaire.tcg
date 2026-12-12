// ============================================================
// Stellaire TCG — Sons de l'ouverture des boosters
// Tout est fabriqué par le navigateur (Web Audio) : aucun fichier à télécharger.
// Même réglage que les mini-jeux (mgSoundOn, bouton 🔊), et même « AudioContext ».
// ============================================================

function sfxCtx() {
  if (typeof mgSoundOn !== "undefined" && !mgSoundOn) return null;
  try {
    if (!mgAudio) mgAudio = new (window.AudioContext || window.webkitAudioContext)();
    if (mgAudio.state === "suspended") mgAudio.resume();
    return mgAudio;
  } catch (e) { return null; }
}

let sfxNoiseBuffer = null;
function sfxNoiseBuf(ctx) {
  if (sfxNoiseBuffer && sfxNoiseBuffer.sampleRate === ctx.sampleRate) return sfxNoiseBuffer;
  const len = Math.floor(ctx.sampleRate * 1.2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  sfxNoiseBuffer = buf;
  return buf;
}

// Souffle filtré : déchirure, retournement, glissement
function sfxNoise({ dur = 0.2, from = 2000, to = 2000, q = 0.8, vol = 0.12, delay = 0, type = "bandpass" } = {}) {
  const ctx = sfxCtx();
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = sfxNoiseBuf(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

// Note douce (avec une glissade de fréquence possible)
function sfxTone({ f = 440, to = null, dur = 0.3, type = "sine", vol = 0.08, delay = 0 } = {}) {
  const ctx = sfxCtx();
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

// Le papier du booster se déchire
function sfxTear() {
  sfxNoise({ dur: 0.22, from: 5200, to: 1800, q: 0.7, vol: 0.16 });
  sfxNoise({ dur: 0.12, from: 3000, to: 900, q: 1.2, vol: 0.08, delay: 0.05 });
}

// Le paquet de cartes se pose au centre
function sfxThump() {
  sfxTone({ f: 150, to: 70, dur: 0.22, vol: 0.16 });
  sfxNoise({ dur: 0.14, from: 900, to: 300, q: 0.6, vol: 0.05, type: "lowpass" });
  [1568, 2093].forEach((f, i) => sfxTone({ f, dur: 0.35, type: "triangle", vol: 0.025, delay: 0.06 + i * 0.05 }));
}

// Une carte qu'on retourne ou qu'on range
function sfxFlip(vol = 0.07) {
  sfxNoise({ dur: 0.09, from: 2600, to: 5200, q: 0.9, vol });
}

// La carte se « charge » avant une grosse révélation (son qui monte)
function sfxCharge(ms) {
  const s = Math.max(0.3, ms / 1000);
  sfxTone({ f: 180, to: 720, dur: s, type: "sawtooth", vol: 0.025 });
  sfxTone({ f: 360, to: 1440, dur: s, type: "sine", vol: 0.04 });
  sfxNoise({ dur: s, from: 400, to: 4000, q: 1.5, vol: 0.04 });
}

// La carte est révélée : plus elle est rare, plus le carillon est riche
function sfxReveal(item, small) {
  const tier = typeof rvTier === "function" ? rvTier(item) : "";
  const v = small ? 0.5 : 1;
  sfxFlip(0.06 * v);
  const chord = (notes, step, vol, type = "triangle", dur = 0.6) =>
    notes.forEach((f, i) => sfxTone({ f, dur, type, vol: vol * v, delay: 0.04 + i * step }));
  if (item.mega) {
    sfxTone({ f: 110, to: 55, dur: 0.6, vol: 0.18 * v });
    chord([523, 659, 784, 1047, 1319, 1568], 0.06, 0.06, "triangle", 0.9);
    sfxNoise({ dur: 0.7, from: 6000, to: 1500, q: 0.5, vol: 0.06 * v });
  } else if (tier === "mythic") {
    sfxTone({ f: 98, to: 49, dur: 0.6, vol: 0.16 * v });
    chord([587, 740, 880, 1175, 1480, 1760], 0.07, 0.06, "triangle", 0.9);
  } else if (tier === "legendary") {
    sfxTone({ f: 110, to: 55, dur: 0.55, vol: 0.16 * v });
    chord([523, 659, 784, 1047, 1319], 0.07, 0.065, "triangle", 0.85);
  } else if (tier === "epic") {
    chord([659, 831, 988, 1319], 0.06, 0.05);
  } else if (tier === "rare") {
    chord([784, 988, 1175], 0.06, 0.04, "sine", 0.45);
  } else if (!small) {
    sfxTone({ f: 1046, dur: 0.18, type: "sine", vol: 0.025 });
  }
  if (item.shiny) {
    [2093, 2637, 3136, 2637, 3520].forEach((f, i) => sfxTone({ f, dur: 0.22, type: "sine", vol: 0.025 * v, delay: 0.12 + i * 0.05 }));
  }
}

// Bouton 🔊 de l'écran d'ouverture (même réglage que les mini-jeux)
function sfxUpdateRevealButton() {
  const btn = document.getElementById("rvSoundBtn");
  if (!btn) return;
  const on = typeof mgSoundOn === "undefined" || mgSoundOn;
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>${on
    ? '<path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'
    : '<path d="m16 9.5 5 5M21 9.5l-5 5"/>'}</svg>`;
  btn.setAttribute("aria-label", on ? "Couper le son" : "Activer le son");
  btn.classList.toggle("off", !on);
}

(function bindRevealSound() {
  const btn = document.getElementById("rvSoundBtn");
  if (!btn) return;
  btn.addEventListener("click", e => {
    e.stopPropagation();
    if (typeof toggleMgSound === "function") toggleMgSound();
    sfxUpdateRevealButton();
  });
  sfxUpdateRevealButton();
})();
