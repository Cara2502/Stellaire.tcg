// ============================================================
// Stellaire TCG — Arène
// La page qui prépare les combats : ton équipe (3 équipes de 6 cartes),
// le Ciel du jour, l'entraînement libre et les 6 dresseurs (1 essai chacun
// par jour). Le combat lui-même se joue dans app/ui/combat.js, avec les
// règles de app/game/battle.js ; cette page ne fait que le lancer, le
// reprendre et donner les récompenses à la fin.
// ============================================================
import { state, commit } from "../core/store.js";
import { TEAM_SIZE, MAX_BATTLES_PER_DAY, getTodayKey } from "../core/config.js";
import { html, render, on, icon, fmt, $ } from "../core/dom.js";
import { toast } from "../core/ui.js";
import { cardFromKey, spriteUrl, fallbackUrl } from "../data/dex.js";
import { typeColor } from "../data/rarity.js";
import { getCardLevel, getCardPower } from "../game/stats.js";
import { giveReward, progressGoal, addCard } from "../game/economy.js";
import {
  BATTLE_SAVE_KEY, PERFECT_BONUS, ARENA_OPPONENTS, TRAINING_OPPONENT, findOpponent, getArenaSky,
  buildOpponentTeam, teamPower, rollShinyCard, createBattle, reviveBattle
} from "../game/battle.js";
import { openCardPicker } from "../ui/picker.js";

let root;
const STARS = n => Array.from({ length: 5 }, (_, i) => html`<i class="${i < n ? "on" : ""}"></i>`);

// ---------- Équipe ----------
const team = () => state.teams[state.activeTeam];
// Les cartes de l'équipe qu'on possède encore : [{ key, level }]
const teamList = () => team().members.filter(k => state.collection[k] > 0 && cardFromKey(k)).map(key => ({ key, level: getCardLevel(key) }));
// Niveau moyen et raretés de ton équipe : le Rival et l'Entraînement la copient
function mirrorSpec() {
  const list = teamList();
  if (!list.length) return null;
  const level = Math.max(1, Math.round(list.reduce((sum, c) => sum + c.level, 0) / list.length));
  return { level, rarities: list.map(c => cardFromKey(c.key).rarity) };
}
const foeTeam = opp => buildOpponentTeam(opp, { day: getTodayKey(), mirror: mirrorSpec() });

// ---------- Combat en cours (gardé sur l'appareil jusqu'à minuit) ----------
const ownerTag = () => `${state.activeAccount || "invite"}|${state.testProfile ? "test" : "vrai"}`;
function loadBattle() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(BATTLE_SAVE_KEY) || "null"); } catch (e) { return null; }
  return reviveBattle(saved, { owner: ownerTag(), day: getTodayKey() });
}
const saveBattle = b => { try { localStorage.setItem(BATTLE_SAVE_KEY, JSON.stringify(b)); } catch (e) {} };
const clearBattle = () => { try { localStorage.removeItem(BATTLE_SAVE_KEY); } catch (e) {} };

function newBattle(opp) {
  return createBattle({
    oppId: opp.id,
    myTeam: teamList(),
    foeTeam: foeTeam(opp).map(c => ({ key: c.key, level: c.level })),
    sky: getArenaSky(getTodayKey()).type,
    owner: ownerTag(),
    day: getTodayKey()
  });
}

// Fin d'un combat : récompenses (appelée une seule fois par combat)
function finishBattle(b) {
  const opp = findOpponent(b.opp);
  let bonusCard = null;
  let perfect = false;
  if (b.winner === "me" && opp && !opp.training) {
    state.stats.battlesWon += 1;
    progressGoal("w-1");
    if (opp.id === "master") { state.stats.masterWins += 1; progressGoal("w-5"); }
    giveReward(opp.reward);
    if (opp.reward.rewardShinyCard) { bonusCard = rollShinyCard(); addCard(bonusCard); }
    perfect = b.me.mons.every(m => !m.ko) && b.winnerReason !== "time";
    if (perfect) giveReward({ rewardCoins: PERFECT_BONUS });
  }
  commit("battles", "goals", "coins", "boosters", "collection");
  return { bonusCard, perfect };
}

async function start(oppId) {
  const { openCombat, combatOpen } = await import("../ui/combat.js");
  if (combatOpen()) return;
  const hooks = {
    save: saveBattle,
    clear: clearBattle,
    finish: finishBattle,
    // « Rejouer » : seulement à l'entraînement
    rematch() {
      if (!teamList().length) return null;
      const next = newBattle(TRAINING_OPPONENT);
      saveBattle(next);
      return next;
    },
    closed() { if (root) update(); }
  };
  // Un combat est déjà en cours : on le reprend
  const saved = loadBattle();
  if (saved) { openCombat(saved, hooks); return; }
  const opp = findOpponent(oppId);
  if (!opp) return;
  if (!teamList().length) { toast("Ajoute d'abord des Pokémon à ton équipe !", "bad"); return; }
  if (!opp.training) {
    if (state.battlesDone.includes(opp.id)) { toast(`Tu as déjà affronté ${opp.name} aujourd'hui : reviens demain !`); return; }
    // L'essai du jour est compté dès le début (pas de « recommencer » en rechargeant la page)
    state.battlesDone.push(opp.id);
    state.battlesUsed = state.battlesDone.length;
    progressGoal("m-9");
    commit("battles", "goals");
  }
  const battle = newBattle(opp);
  saveBattle(battle);
  openCombat(battle, hooks);
}

// ---------- Affichage ----------
const sprite = (card, caption) => html`<figure><img src="${spriteUrl(card.dex.id, card.shiny)}" data-fb="${fallbackUrl(card.dex.id)}" alt="${card.dex.name}" width="48" height="48" loading="lazy" decoding="async">${caption ? html`<figcaption>${caption}</figcaption>` : ""}</figure>`;

function teamHTML() {
  const t = team();
  const list = teamList();
  return html`
    <div class="chips ar-teams">${state.teams.map((x, i) => html`<button class="chip${i === state.activeTeam ? " active" : ""}" type="button" data-team="${i}">${x.name}</button>`)}</div>
    <div class="ar-slots">${Array.from({ length: TEAM_SIZE }, (_, i) => {
      const key = t.members[i];
      const card = key && state.collection[key] > 0 ? cardFromKey(key) : null;
      if (!card) return html`<button class="ar-slot" type="button" data-slot="${i}" aria-label="Ajouter un Pokémon">${icon("plus")}<small>Place ${i + 1}</small></button>`;
      return html`<div class="ar-slot is-filled" data-slot="${i}" role="button" tabindex="0" style="--tc:${typeColor(card.dex.type1)}" aria-label="Changer ${card.dex.name}">
        <img src="${spriteUrl(card.dex.id, card.shiny)}" data-fb="${fallbackUrl(card.dex.id)}" alt="" width="64" height="64" loading="lazy" decoding="async">
        <strong>${card.dex.name}${card.shiny ? " ✦" : ""}</strong>
        <small>Nv ${getCardLevel(key)} · ${getCardPower(card)}</small>
        <button class="ar-remove" type="button" data-remove="${i}" aria-label="Retirer ${card.dex.name}">${icon("close")}</button>
      </div>`;
    })}</div>
    <div class="ar-team-foot">
      <span>Puissance <b>${fmt(teamPower(list))}</b> · ${list.length} / ${TEAM_SIZE}</span>
      <button class="btn btn-sm" type="button" data-act="rename">${icon("edit")}Renommer</button>
      <button class="btn btn-sm" type="button" data-act="auto">Les plus fortes</button>
    </div>`;
}

function oppHTML(opp, ongoing, hasTeam, sky) {
  const cards = foeTeam(opp);
  const mine = !!ongoing && ongoing.opp === opp.id;
  const done = state.battlesDone.includes(opp.id);
  const level = cards.length ? cards[0].level : opp.level;
  const name = opp.typed ? `Spécialiste ${sky.type}` : opp.name;
  const extra = opp.typed ? `Son équipe est 100 % ${sky.type} et profite du Ciel du jour.`
    : opp.mirror ? "Il copie la force de ton équipe : mêmes raretés, même niveau." : "";
  const lead = cards[0];
  return html`<article class="panel ar-opp${done && !mine ? " is-done" : ""}">
    <header class="ar-opp-head">
      <span class="ar-portrait" style="background-image:url('img/arene/fond-${opp.bg || opp.id}.webp')">${opp.img
        ? html`<img src="img/arene/${opp.id}.webp" alt="" loading="lazy" decoding="async">`
        : lead ? html`<img class="is-mon" src="${spriteUrl(lead.dex.id, lead.shiny)}" data-fb="${fallbackUrl(lead.dex.id)}" alt="" loading="lazy" decoding="async">` : ""}</span>
      <div class="ar-opp-id">
        <strong>${name}</strong>
        <span class="ar-stars" aria-label="Difficulté ${opp.stars} sur 5">${STARS(opp.stars)}</span>
        <small>Niveau ${level} · Puissance <b>${fmt(teamPower(cards))}</b></small>
      </div>
    </header>
    <div class="ar-foes">${cards.map(c => sprite(c, c.dex.type1))}</div>
    ${extra ? html`<p class="hint">${extra}</p>` : ""}
    <footer class="ar-opp-foot">
      <span class="ar-reward"><small>Récompense</small>${opp.rewardText}</span>
      <button class="btn ${done && !mine ? "" : "btn-gold"}" type="button" data-fight="${opp.id}" ${!mine && (done || !hasTeam || ongoing) ? "disabled" : ""}>${mine ? "Reprendre" : done ? html`${icon("check")}Affronté` : "Combattre"}</button>
    </footer>
  </article>`;
}

function mount(node) {
  root = node;
  render(root, html`
    <header class="play-hero" style="--c1:#ff8a5c;--c2:#b8325a">
      <img src="img/icones/arene.png" alt="" width="56" height="56" decoding="async">
      <div><h1 data-jp="闘">Arène</h1><p>Monte ton équipe et défie les dresseurs du jour.</p></div>
      <span class="tag ar-left"></span>
    </header>
    <div class="ar-cols">
      <div>
        <div class="sec-head"><h2 class="sec-title">Mon équipe</h2></div>
        <section class="panel ar-team"></section>
        <div class="ar-sky"></div>
        <div class="ar-resume" hidden></div>
        <article class="panel ar-training"></article>
      </div>
      <div>
        <div class="sec-head"><h2 class="sec-title">Dresseurs du jour</h2><span class="sec-note">1 essai chacun · retour à minuit</span></div>
        <div class="ar-list"></div>
        <p class="hint ar-note">Victoire parfaite (aucun de tes Pokémon K.O.) : +${PERFECT_BONUS} pièces en plus.</p>
      </div>
    </div>`);

  // Image introuvable : on essaie l'autre serveur
  root.addEventListener("error", e => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.dataset.fb && !img.dataset.fbUsed) { img.dataset.fbUsed = "1"; img.src = img.dataset.fb; }
  }, true);

  on(root, "click", "[data-team]", (e, button) => { state.activeTeam = Number(button.dataset.team); commit("teams"); });
  on(root, "click", "[data-fight]", (e, button) => start(button.dataset.fight));
  on(root, "click", "[data-remove]", (e, button) => {
    e.stopPropagation();
    team().members.splice(Number(button.dataset.remove), 1);
    commit("teams");
  });
  on(root, "click", "[data-slot]", async (e, slot) => {
    if (e.target.closest("[data-remove]")) return;
    const i = Number(slot.dataset.slot);
    const t = team();
    const key = await openCardPicker({ title: `${t.name} · place ${i + 1}`, exclude: t.members.filter((k, idx) => idx !== i), sortByPower: true });
    if (!key) return;
    const members = t.members.slice();
    if (i < members.length) members[i] = key; else members.push(key);
    t.members = members.slice(0, TEAM_SIZE);
    commit("teams");
  });
  on(root, "click", "[data-act]", (e, button) => {
    const act = button.dataset.act;
    if (act === "auto") {
      const owned = Object.keys(state.collection).filter(k => state.collection[k] > 0).map(cardFromKey).filter(Boolean);
      if (!owned.length) { toast("Tu n'as pas encore de cartes : ouvre un booster !"); return; }
      owned.sort((a, b) => getCardPower(b) - getCardPower(a));
      team().members = owned.slice(0, TEAM_SIZE).map(c => c.key);
      commit("teams");
      toast("Tes 6 cartes les plus fortes sont dans l'équipe.", "good");
    } else if (act === "rename") {
      const box = $(".ar-rename", root);
      box.hidden = !box.hidden;
      if (!box.hidden) { const input = box.querySelector("input"); input.value = team().name; input.focus(); input.select(); }
    }
  });
  on(root, "submit", ".ar-rename", (e, form) => {
    e.preventDefault();
    const name = form.querySelector("input").value.trim().slice(0, 16);
    if (name) { team().name = name; commit("teams"); }
    form.hidden = true;
  });
}

function update() {
  const ongoing = loadBattle();
  const hasTeam = teamList().length > 0;
  const sky = getArenaSky(getTodayKey());
  const left = Math.max(0, MAX_BATTLES_PER_DAY - state.battlesDone.length);
  const status = $(".ar-left", root);
  status.textContent = left ? `${left} / ${MAX_BATTLES_PER_DAY} combats` : "Reviens demain";
  status.className = `tag ar-left ${left ? "gold" : "red"}`;

  render($(".ar-team", root), html`${teamHTML()}
    <form class="ar-rename" hidden><input class="input" type="text" maxlength="16" aria-label="Nom de l'équipe" autocomplete="off"><button class="btn btn-gold" type="submit">OK</button></form>`);

  render($(".ar-sky", root), html`<div class="ar-sky-box" style="--tc:${typeColor(sky.type)}"><i></i><div><small>Ciel du jour</small><strong>${sky.name}</strong><span>Les attaques <b>${sky.type}</b> font +20 % de dégâts.</span></div></div>`);

  const resume = $(".ar-resume", root);
  resume.hidden = !ongoing;
  if (ongoing) {
    const opp = findOpponent(ongoing.opp);
    render(resume, html`<span>Combat en cours contre <strong>${opp.typed ? `Spécialiste ${sky.type}` : opp.name}</strong> · ${ongoing.me.eclats} – ${ongoing.foe.eclats}</span><button class="btn btn-gold btn-sm" type="button" data-fight="${opp.id}">Reprendre</button>`);
  }

  const training = !!ongoing && ongoing.opp === TRAINING_OPPONENT.id;
  render($(".ar-training", root), html`
    <span class="ar-training-ic">${icon("target")}</span>
    <div><strong>Entraînement libre</strong><p class="hint">Sans limite, sans récompense, contre une équipe de ta force.</p></div>
    <button class="btn" type="button" data-fight="training" ${!hasTeam || (ongoing && !training) ? "disabled" : ""}>${training ? "Reprendre" : "S'entraîner"}</button>`);

  render($(".ar-list", root), ARENA_OPPONENTS.map(opp => oppHTML(opp, ongoing, hasTeam, sky)));
}

export const view = { topics: ["teams", "battles", "collection", "account"], mount, update };
