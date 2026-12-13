// ============================================================
// Stellaire TCG — Sons
// Tout est fabriqué par le navigateur (Web Audio) : aucun fichier à
// télécharger. Un seul réglage pour tout le site (bouton haut-parleur).
// ============================================================
import { rarityTier } from "../data/rarity.js";

const PREF_KEY = "stellaire_mg_sound";
let enabled = true;
try { enabled = localStorage.getItem(PREF_KEY) !== "off"; } catch (e) {}
let audio = null;
let noiseBuffer = null;

export const soundOn = () => enabled;
export function toggleSound() {
  enabled = !enabled;
  try { localStorage.setItem(PREF_KEY, enabled ? "on" : "off"); } catch (e) {}
  if (enabled) tone({ f: 880, dur: 0.12 });
  return enabled;
}

function ctx() {
  if (!enabled) return null;
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    return audio;
  } catch (e) { return null; }
}

// Note douce (avec une glissade de fréquence possible)
export function tone({ f = 440, to = null, dur = 0.3, type = "sine", vol = 0.08, delay = 0 } = {}) {
  const c = ctx();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

// Souffle filtré : déchirure, retournement, glissement
export function noise({ dur = 0.2, from = 2000, to = 2000, q = 0.8, vol = 0.12, delay = 0, type = "bandpass" } = {}) {
  const c = ctx();
  if (!c) return;
  if (!noiseBuffer || noiseBuffer.sampleRate !== c.sampleRate) {
    const length = Math.floor(c.sampleRate * 1.2);
    noiseBuffer = c.createBuffer(1, length, c.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

const chord = (notes, step, vol, type = "triangle", dur = 0.6) =>
  notes.forEach((f, i) => tone({ f, dur, type, vol, delay: 0.04 + i * step }));

export const sfx = {
  tap() { tone({ f: 660, dur: 0.07, vol: 0.04 }); },
  good() { chord([784, 988, 1319], 0.06, 0.05, "sine", 0.35); },
  bad() { tone({ f: 220, to: 140, dur: 0.25, type: "sawtooth", vol: 0.05 }); },
  coin() { tone({ f: 1318, dur: 0.09, vol: 0.05 }); tone({ f: 1760, dur: 0.16, vol: 0.05, delay: 0.07 }); },
  // Le papier du booster se déchire
  tear() {
    noise({ dur: 0.22, from: 5200, to: 1800, q: 0.7, vol: 0.16 });
    noise({ dur: 0.12, from: 3000, to: 900, q: 1.2, vol: 0.08, delay: 0.05 });
  },
  // Le paquet de cartes se pose au centre
  thump() {
    tone({ f: 150, to: 70, dur: 0.22, vol: 0.16 });
    noise({ dur: 0.14, from: 900, to: 300, q: 0.6, vol: 0.05, type: "lowpass" });
    [1568, 2093].forEach((f, i) => tone({ f, dur: 0.35, type: "triangle", vol: 0.025, delay: 0.06 + i * 0.05 }));
  },
  // Une carte qu'on retourne ou qu'on range
  flip(vol = 0.07) { noise({ dur: 0.09, from: 2600, to: 5200, q: 0.9, vol }); },
  // La carte se « charge » avant une grosse révélation
  charge(ms) {
    const s = Math.max(0.3, ms / 1000);
    tone({ f: 180, to: 720, dur: s, type: "sawtooth", vol: 0.025 });
    tone({ f: 360, to: 1440, dur: s, type: "sine", vol: 0.04 });
    noise({ dur: s, from: 400, to: 4000, q: 1.5, vol: 0.04 });
  },
  // Carte révélée : plus elle est rare, plus le carillon est riche
  reveal(card, small = false) {
    const v = small ? 0.5 : 1;
    const tier = rarityTier(card.rarity);
    this.flip(0.06 * v);
    if (card.mega) {
      tone({ f: 110, to: 55, dur: 0.6, vol: 0.18 * v });
      chord([523, 659, 784, 1047, 1319, 1568], 0.06, 0.06 * v, "triangle", 0.9);
      noise({ dur: 0.7, from: 6000, to: 1500, q: 0.5, vol: 0.06 * v });
    } else if (tier === "mythic") {
      tone({ f: 98, to: 49, dur: 0.6, vol: 0.16 * v });
      chord([587, 740, 880, 1175, 1480, 1760], 0.07, 0.06 * v, "triangle", 0.9);
    } else if (tier === "legend") {
      tone({ f: 110, to: 55, dur: 0.55, vol: 0.16 * v });
      chord([523, 659, 784, 1047, 1319], 0.07, 0.065 * v, "triangle", 0.85);
    } else if (tier === "epic") {
      chord([659, 831, 988, 1319], 0.06, 0.05 * v);
    } else if (tier === "rare") {
      chord([784, 988, 1175], 0.06, 0.04 * v, "sine", 0.45);
    } else if (!small) {
      tone({ f: 1046, dur: 0.18, type: "sine", vol: 0.025 });
    }
    if (card.shiny) {
      [2093, 2637, 3136, 2637, 3520].forEach((f, i) => tone({ f, dur: 0.22, type: "sine", vol: 0.025 * v, delay: 0.12 + i * 0.05 }));
    }
  }
};
