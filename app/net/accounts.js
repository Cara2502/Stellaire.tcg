// ============================================================
// Stellaire TCG — Comptes enregistrés sur l'appareil
// Un compte = un pseudo + un mot de passe (sans e-mail). Le mot de passe
// ne quitte jamais l'appareil : on en calcule une empreinte, et c'est
// cette empreinte que Supabase vérifie à chaque appel.
//
// Ne pas changer le calcul des empreintes ni la clé de stockage :
// tous les joueurs déjà connectés seraient déconnectés.
// ============================================================
import { state } from "../core/store.js";
import { DEMO_MODE, createLimiter } from "../core/config.js";

const VAULT_KEY = "stellaire_tcg_accounts_v1";
const LOCAL_ITERATIONS = 150000;   // empreinte gardée sur l'appareil (sel aléatoire)
const CLOUD_ITERATIONS = 120000;   // empreinte envoyée à Supabase (sel = pseudo)

export const PSEUDO_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.\-]{1,23}$/u;
export const CAN_HASH = !!(globalThis.crypto && crypto.subtle && globalThis.TextEncoder);
export const loginLimiter = createLimiter(5, 30000); // 5 erreurs → 30 s d'attente

// Doit correspondre à la liste de la fonction Supabase est_admin
export const ADMIN_PSEUDOS = ["cara25", "ronflex"];
export const isAdminAccount = () =>
  !!state.activeAccount && (DEMO_MODE || !state.testProfile) && ADMIN_PSEUDOS.includes(state.activeAccount.toLowerCase());

// ---------- Coffre : { [pseudo en minuscules]: { pseudo, cloudHash, salt, iter, passwordHash, profile } } ----------
export function loadVault() {
  // Objet sans prototype : un pseudo comme « __proto__ » ne peut rien casser
  const vault = Object.create(null);
  try {
    const parsed = JSON.parse(localStorage.getItem(VAULT_KEY) || "{}");
    if (parsed && typeof parsed === "object") Object.assign(vault, parsed);
  } catch (e) {}
  return vault;
}
// Renvoie false si l'appareil refuse l'écriture (stockage plein, navigation privée)
export function saveVault(vault) {
  try { localStorage.setItem(VAULT_KEY, JSON.stringify(vault)); return true; } catch (e) { return false; }
}

// Preuve du compte connecté pour les appels à Supabase : { key, hash }, ou null
export function credentials() {
  if (!state.activeAccount) return null;
  const key = state.activeAccount.toLowerCase();
  const record = loadVault()[key];
  return record && record.cloudHash ? { key, hash: record.cloudHash } : null;
}
export function forgetCloudHash(key) {
  const vault = loadVault();
  if (!vault[key]) return;
  vault[key].cloudHash = null;
  saveVault(vault);
}

// ---------- Empreintes (PBKDF2-SHA256) ----------
const toHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
function fromHex(hex) {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
async function derive(password, saltBytes, iterations) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations }, material, 256);
  return toHex(new Uint8Array(bits));
}
function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Empreinte envoyée à Supabase : 64 caractères, calculée à partir du pseudo et du mot de passe
export const cloudHash = (pseudo, password) =>
  derive(password, new TextEncoder().encode("stellaire-cloud-v1:" + pseudo.trim().toLowerCase()), CLOUD_ITERATIONS);

// Empreinte locale : sert seulement à revérifier le mot de passe sur l'appareil
export async function setLocalPassword(record, password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  record.salt = toHex(salt);
  record.iter = LOCAL_ITERATIONS;
  record.passwordHash = await derive(password, salt, LOCAL_ITERATIONS);
}
export async function checkLocalPassword(record, password) {
  if (!record.salt || !record.passwordHash) return false;
  const hash = await derive(password, fromHex(String(record.salt)), Number(record.iter) || LOCAL_ITERATIONS);
  return sameText(hash, String(record.passwordHash));
}
