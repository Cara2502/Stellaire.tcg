// ============================================================
// Stellaire TCG — Démarrage
// Branche la barre du haut, la navigation, les remises à zéro
// (heure / jour / semaine) puis ouvre la page « Ouvrir ».
// Tout le reste (comptes, classement, mini-jeux…) se charge à la demande.
// ============================================================
import { on, $, fmt } from "./core/dom.js";
import { state, watch, commit, applyResets, totalBoosters } from "./core/store.js";
import { initRouter, go, setBadges } from "./core/router.js";
import { toast, bump, hasOpenLayer } from "./core/ui.js";
import { fallbackUrl } from "./data/dex.js";
import { countReadyRewards } from "./game/economy.js";
import { HOURLY_BOOSTER_REFILL, getRefillTimerText } from "./core/config.js";

// ---------- Barre du haut ----------
let shown = { coins: null, boosters: null };
function paintCounters() {
  const coins = state.coins;
  const boosters = totalBoosters();
  if (coins !== shown.coins) {
    $("#statCoins").textContent = fmt(coins);
    if (shown.coins !== null && coins > shown.coins) bump($("#statCoins").parentElement);
    shown.coins = coins;
  }
  if (boosters !== shown.boosters) {
    $("#statBoosters").textContent = fmt(boosters);
    if (shown.boosters !== null && boosters > shown.boosters) bump($("#statBoosters").parentElement);
    shown.boosters = boosters;
  }
  // L'anneau se remplit avec les boosters gratuits du créneau
  $("#stockRing").style.setProperty("--p", Math.round(Math.min(1, state.hourlyFree / HOURLY_BOOSTER_REFILL) * 100));
}
function paintTimer() {
  const full = state.hourlyFree >= HOURLY_BOOSTER_REFILL;
  $("#stockTimer").textContent = full ? "plein" : getRefillTimerText();
}
function paintBadges() {
  const rewards = countReadyRewards();
  $("#giftBtn").hidden = rewards <= 0;
  $("#giftCount").textContent = rewards > 9 ? "9+" : rewards;
  // Inventaire : les boosters gagnés ou achetés qui attendent d'être ouverts
  const stock = state.boosters + Object.values(state.packs).reduce((a, n) => a + n, 0);
  setBadges({ missions: rewards, inventory: stock });
}

// ---------- Remises à zéro ----------
function checkResets() {
  if (document.hidden) return;
  const reset = applyResets(state);
  if (!reset.hour && !reset.day && !reset.week) return;
  commit("boosters", "goals", "minigames", "shop", "teams");
  // Pas de message par-dessus une ouverture de booster ou un mini-jeu
  if (hasOpenLayer()) return;
  toast(reset.day
    ? "Nouveau jour : missions, mini-jeux, combats et boutique sont de retour !"
    : reset.hour ? "Tes 2 boosters gratuits sont de retour !" : "Nouvelle semaine : les quêtes repartent de zéro !", "good");
}

// ---------- Lancement ----------
function start() {
  // Illustration introuvable (certains Shinys) : on prend le petit sprite de secours
  document.addEventListener("error", e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.fallback) return;
    const m = /official-artwork\/(?:shiny\/)?(\d+)\.png$/.exec(img.src || "");
    if (!m) return;
    img.dataset.fallback = "1";
    img.src = fallbackUrl(m[1]);
  }, true);
  on(document, "click", "[data-reload]", () => location.reload());

  initRouter();
  watch(["coins", "boosters"], paintCounters);
  watch(["coins", "boosters", "goals", "collection", "teams", "minigames"], paintBadges);
  paintCounters();
  paintBadges();

  paintTimer();
  setInterval(() => { checkResets(); paintTimer(); }, 1000);
  document.addEventListener("visibilitychange", checkResets);
  addEventListener("pageshow", checkResets);

  go("boosters");
  import("./boot.js").then(m => m.boot()).catch(error => console.error(error));
}

start();
