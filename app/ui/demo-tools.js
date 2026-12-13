// ============================================================
// Stellaire TCG — Boîte à outils du site de test
// Chargée seulement quand on touche le bouton « Démo ». Ces outils
// n'existent que sur le site de test et n'agissent que sur le profil de test.
// ============================================================
import { state, commit, applyResets, createDefaultState } from "../core/store.js";
import { BOOSTER_SIZE, REGIONS, TOTAL_DEX } from "../core/config.js";
import { html, on } from "../core/dom.js";
import { openSheet, toast, confirmDialog, closeAllLayers } from "../core/ui.js";
import { DEX, makeCard, getShinyRarity } from "../data/dex.js";
import { MEGA_CARDS, makeMega } from "../data/megas.js";
import { TYPES } from "../data/rarity.js";
import { addPacks, touchCollection } from "../game/economy.js";
import { enterTestProfile, autoFillTeam } from "../net/demo.js";
import { maintenance, applyMaintenance } from "../net/site.js";
import { normalize } from "./picker.js";

const pick = list => list[Math.floor(Math.random() * list.length)];
const give = keys => { for (const k of keys) state.collection[k] = (state.collection[k] || 0) + 1; };

// Montre l'animation d'ouverture avec des cartes choisies (rien n'est ajouté au classeur)
async function previewReveal(cards, packId = "standard") {
  const { startReveal } = await import("./reveal.js");
  closeAllLayers();
  startReveal({ cards: cards.map(c => ({ ...c, isNew: false })), packId, packs: 1 }, {});
}
const packOf = (filter, shiny) => previewReveal(Array.from({ length: 4 }, () => makeCard(pick(DEX.filter(filter)).id, shiny)), shiny ? "shiny" : "legend");

export function findPokemon(query) {
  const q = normalize(query).replace("#", "").trim();
  if (!q) return null;
  const n = Number(q);
  if (Number.isInteger(n) && n >= 1 && n <= TOTAL_DEX) return DEX[n - 1];
  return DEX.find(d => normalize(d.name) === q) || DEX.find(d => normalize(d.name).startsWith(q)) || null;
}

// keep : l'outil ne change pas la sauvegarde (aperçu). run renvoie false pour annuler.
const TOOLS = [
  ["Profil", "Recommencer avec tout infini", async () => {
    if (await confirmDialog({ title: "Profil complet ?", text: "Ton profil de test est remplacé par un profil complet (pièces et boosters infinis).", ok: "Recommencer" })) enterTestProfile(true);
  }, "keep"],
  ["Profil", "Recommencer à zéro (nouveau joueur)", async () => {
    if (await confirmDialog({ title: "Repartir de zéro ?", text: "Ton profil de test est remis à zéro, comme un nouveau joueur.", ok: "Recommencer", danger: true })) enterTestProfile(false);
  }, "keep"],
  ["Ressources", "+10 000 pièces", () => { state.coins += 10000; }],
  ["Ressources", "+50 boosters", () => { state.boosters += 50; }],
  ["Ressources", "+5 Boosters Shiny", () => addPacks("shiny", 5)],
  ["Ressources", "+3 Boosters Légendaires", () => addPacks("legend", 3)],
  ["Ressources", "+3 de chaque booster spécial", () => {
    for (const t of TYPES) addPacks(`type:${t}`, 3);
    for (const r of REGIONS) addPacks(`region:${r.gen}`, 3);
  }],
  ["Cartes", "Tout le Pokédex (normal)", () => give(DEX.map(d => `${d.id}_N`))],
  ["Cartes", "Tous les Shinys", () => give(DEX.map(d => `${d.id}_S`))],
  ["Cartes", "Toutes les cartes Méga", () => { for (const m of MEGA_CARDS) state.megas[m.code] = (state.megas[m.code] || 0) + 1; }],
  ["Cartes", "Vider la collection", async () => {
    if (!(await confirmDialog({ title: "Vider la collection ?", text: "Toutes les cartes du profil de test sont retirées.", ok: "Vider", danger: true }))) return false;
    state.collection = {};
    state.cardLevels = {};
    state.megas = {};
    state.lastPack = [];
  }],
  ["Animations d'ouverture", "Pack 4 Mythiques", () => packOf(d => d.category === "mythical", false), "keep"],
  ["Animations d'ouverture", "Pack 4 Légendaires", () => packOf(d => d.category === "legendary", false), "keep"],
  ["Animations d'ouverture", "Pack 4 Shiny Stellaire", () => packOf(d => getShinyRarity(d) === "Shiny Stellaire", true), "keep"],
  ["Animations d'ouverture", "Booster avec une Méga", () => {
    const cards = Array.from({ length: BOOSTER_SIZE - 1 }, () => makeCard(pick(DEX).id, false));
    cards.push(makeMega(pick(MEGA_CARDS)));
    return previewReveal(cards);
  }, "keep"],
  ["Temps", "Passer au jour suivant", () => { state.minigameDay = null; state.missionDay = null; state.battleDay = null; state.shopDay = null; }],
  ["Temps", "Passer à la semaine suivante", () => { state.weekKey = null; state.shinyPackWeek = null; state.legendPackWeek = null; state.starWeek = { week: null, ms: 0 }; }],
  ["Temps", "Recharger les boosters gratuits", () => { state.boosterHour = null; }],
  ["Progression", "Finir missions et quêtes", () => { for (const g of [...state.missions, ...state.quests]) g.progress = g.target; }],
  ["Progression", "Rendre tous les succès récupérables", () => {
    Object.assign(state.stats, { boostersOpened: 500, coinsSpent: 50000, battlesWon: 100, masterWins: 1, bestStarMs: 300 });
    give(DEX.map(d => `${d.id}_N`));
    give(DEX.slice(0, 100).map(d => `${d.id}_S`));
    autoFillTeam();
  }],
  ["Progression", "Succès et statistiques à zéro", () => {
    state.achievementsClaimed = [];
    state.stats = createDefaultState().stats;
  }],
  ["Progression", "Équipe avec les plus forts", () => autoFillTeam()],
  ["Aperçus", "Bandeau de maintenance", () => {
    maintenance.on = !maintenance.on;
    applyMaintenance();
    toast(maintenance.on ? "Aperçu du bandeau affiché (touche à nouveau pour l'enlever)." : "Bandeau retiré.");
  }, "keep"]
];

export function openDemoTools() {
  const sections = [...new Set(TOOLS.map(t => t[0]))];
  const sheet = openSheet({
    title: "Boîte à outils du site de test",
    className: "demo-sheet",
    body: html`
      <p class="hint">${state.testProfile
        ? `Profil de test de ${state.activeAccount || "?"} : rien n'est envoyé sur ton vrai compte ni dans le classement.`
        : "Connecte-toi au site de test pour débloquer les outils."}</p>
      ${sections.map(section => html`
        <h3 class="sec-title">${section}</h3>
        <div class="demo-grid">${TOOLS.map((t, i) => t[0] === section ? html`<button class="btn btn-sm" type="button" data-tool="${i}">${t[1]}</button>` : "")}</div>`)}
      <h3 class="sec-title">Donner une carte précise</h3>
      <form class="demo-give" novalidate>
        <input class="input" name="q" type="text" placeholder="Nom ou numéro (ex. Pikachu, 150)" autocomplete="off">
        <label class="demo-check"><input name="shiny" type="checkbox"> Shiny</label>
        <button class="btn btn-gold" type="submit">Donner</button>
      </form>`
  });
  on(sheet.body, "click", "[data-tool]", async (e, button) => {
    if (!state.testProfile) { toast("Connecte-toi d'abord au site de test."); return; }
    const [, label, run, keep] = TOOLS[Number(button.dataset.tool)];
    sheet.close();
    if ((await run()) === false || keep) return;
    applyResets(state);
    touchCollection();
    commit("all");
    toast(`${label} : fait !`, "good");
  });
  sheet.body.querySelector(".demo-give").addEventListener("submit", e => {
    e.preventDefault();
    if (!state.testProfile) { toast("Connecte-toi d'abord au site de test."); return; }
    const form = e.currentTarget;
    const dex = findPokemon(form.q.value);
    if (!dex) { toast("Pokémon introuvable.", "bad"); return; }
    give([`${dex.id}_${form.shiny.checked ? "S" : "N"}`]);
    touchCollection();
    commit("collection");
    toast(`${dex.name}${form.shiny.checked ? " ✦" : ""} ajouté au classeur !`, "good");
  });
}
