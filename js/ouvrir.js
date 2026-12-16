// ============================================================
// Onglet Ouvrir « Épuré » : un booster, la double barre des gratuits, un bouton
// Trois boosters : Standard (gratuit, 2 toutes les 2 heures + bonus),
// Légendaire et Shiny (achetés en Boutique). Les anciens boosters de type
// ou de région qu'un joueur possède encore sont rangés dans « Autres ».
// ============================================================
const OP_MAIN = ["standard", "legend", "shiny"];
const OP_QTYS = [1, 5, 10];
let opQty = 1;

function opEl(id) { return document.getElementById(id); }

// Les boosters de type ou de région encore en stock
function opOtherPacks() {
  return Object.keys(state.packs || {})
    .filter(id => !OP_MAIN.includes(id) && state.packs[id] > 0 && isValidPackId(id))
    .sort((a, b) => a.localeCompare(b));
}

function opShortName(id) {
  if (id === "standard") return "Standard";
  return getPackInfo(id).name.replace(/^Booster /, "");
}

function opColor(id) {
  return id === "standard" ? "#9b7bff" : getPackInfo(id).colors[1];
}

// « 1 h 46 », « 12 min » : temps avant que les gratuits soient remis à 2
function opRefillText() {
  const now = new Date();
  const h = BOOSTER_REFILL_HOURS - 1 - (now.getHours() % BOOSTER_REFILL_HOURS);
  const m = 59 - now.getMinutes();
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")}`;
  return m > 0 ? `${m} min` : "moins d'1 min";
}

function opPlural(n, word) { return `${n} ${word}${n > 1 ? "s" : ""}`; }

// Garde un choix valable (un booster « Autres » vidé revient au Standard)
function opCheckSelection() {
  const id = selectedPackId;
  if (OP_MAIN.includes(id)) return;
  if (!isValidPackId(id) || packsAvailable(id) <= 0) selectedPackId = "standard";
}

function selectPack(id) {
  if (id === selectedPackId) return;
  selectedPackId = id;
  renderPackInventory();
  const img = opEl("heroPackImg");
  if (img && !prefersReducedMotion()) {
    img.classList.remove("op-in");
    void img.offsetWidth;
    img.classList.add("op-in");
  }
}

// Le nom est gardé : tout le site l'appelle pour rafraîchir l'onglet Ouvrir
function renderPackInventory() {
  if (!opEl("opRoot")) return;
  opCheckSelection();
  opRenderTabs();
  renderBoosterHero();
  opFit();
}

// La page prend pile la hauteur libre entre l'en-tête et la barre du bas (pas de défilement)
function opFit() {
  const root = opEl("opRoot");
  if (!root || !root.offsetParent) return;
  const main = root.closest("main");
  const below = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
  let top = 0;
  for (let el = root; el; el = el.offsetParent) top += el.offsetTop;
  root.style.setProperty("--op-h", `${Math.max(300, innerHeight - top - below)}px`);
}

function opRenderTabs() {
  const tabs = opEl("opTabs");
  const others = opOtherPacks();
  const otherCount = others.reduce((n, id) => n + state.packs[id], 0);
  const onOther = !OP_MAIN.includes(selectedPackId);
  const list = OP_MAIN.map(id => ({ id, label: opShortName(id), n: packsAvailable(id), on: id === selectedPackId }));
  if (others.length) list.push({ id: onOther ? selectedPackId : others[0], label: "Autres", n: otherCount, on: onOther, other: true });

  tabs.innerHTML = "";
  for (const t of list) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "op-tab" + (t.on ? " is-on" : "") + (t.n <= 0 ? " is-empty" : "");
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", t.on ? "true" : "false");
    b.tabIndex = t.on ? 0 : -1;
    b.style.setProperty("--op-tab", t.other ? "#cfd3e6" : opColor(t.id));
    b.innerHTML = `${escapeHTML(t.label)}<sup>${t.n}</sup>`;
    b.setAttribute("aria-label", `${t.label} : ${t.n}`);
    b.addEventListener("click", () => selectPack(t.id));
    tabs.appendChild(b);
  }

  // Sous « Autres » : une petite rangée pour choisir lequel
  const row = opEl("opOthers");
  row.hidden = !(onOther && others.length > 1);
  if (!row.hidden) {
    row.innerHTML = "";
    for (const id of others) {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "op-chip" + (id === selectedPackId ? " is-on" : "");
      c.textContent = `${opShortName(id)} ×${state.packs[id]}`;
      c.addEventListener("click", () => selectPack(id));
      row.appendChild(c);
    }
  }
}

// Le booster choisi : image, lueur, nombre, double barre, ligne d'info
function renderBoosterHero() {
  const root = opEl("opRoot");
  if (!root) return;
  const id = selectedPackId;
  root.style.setProperty("--op-col", opColor(id));
  const img = opEl("heroPackImg");
  if (img.getAttribute("src") !== getPackImage(id)) img.src = getPackImage(id);
  const have = packsAvailable(id);
  root.classList.toggle("is-empty", have <= 0);
  opEl("heroPackBtn").setAttribute("aria-label", have > 0 ? `Ouvrir un booster ${opShortName(id)}` : `Plus de booster ${opShortName(id)}`);
  opEl("opCount").textContent = opPlural(have, "booster");
  opEl("opGauge").hidden = id !== "standard";
  opEl("opGauge").querySelectorAll("i").forEach((bar, i) => bar.classList.toggle("is-on", i < state.hourlyFree));
  const hasOdds = id === "standard" || id === "legend" || id === "shiny";
  opEl("opOddsBtn").hidden = !hasOdds;
  opEl("opOddsDot").hidden = !hasOdds;
  opUpdateSub();
  renderOpenButtons();
}

// La petite ligne sous le nombre (mise à jour chaque seconde pour le Standard)
function opUpdateSub() {
  const sub = opEl("opSub");
  if (!sub) return;
  const id = selectedPackId;
  let text;
  if (id === "standard") {
    const free = state.hourlyFree;
    text = free >= FREE_BOOSTER_CAP
      ? `${opPlural(free, "gratuit")} · réserve pleine`
      : free > 0
        ? `${opPlural(free, "gratuit")} · +2 dans ${opRefillText()}`
        : `2 gratuits dans ${opRefillText()}`;
  } else {
    text = getPackInfo(id).desc;
  }
  if (sub.textContent !== text) sub.textContent = text;
  if (id === "standard" && totalBoosters() <= 0) renderOpenButtons();
}

// Le grand bouton et ×1 / ×5 / ×10
function renderOpenButtons() {
  const btn = opEl("openBoosterBtn");
  if (!btn) return;
  const id = selectedPackId;
  const have = packsAvailable(id);
  if (opQty > have) opQty = OP_QTYS.slice().reverse().find(n => n <= have) || 1;

  btn.classList.remove("is-shop", "is-off");
  btn.disabled = false;
  if (have > 0) {
    btn.textContent = opQty > 1 ? `Ouvrir ${opQty} boosters` : "Ouvrir";
  } else if (id === "legend" || id === "shiny") {
    btn.textContent = "Acheter en Boutique";
    btn.classList.add("is-shop");
  } else {
    btn.textContent = id === "standard" ? `De retour dans ${opRefillText()}` : "Plus de booster";
    btn.classList.add("is-off");
    btn.disabled = true;
  }

  opEl("opQty").querySelectorAll("button").forEach(b => {
    const n = Number(b.dataset.n);
    const on = n === opQty && have > 0;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-checked", on ? "true" : "false");
    b.disabled = have < n;
    b.title = have < n ? `Il te faut ${n} boosters` : `Ouvrir ${n} d'un coup`;
  });
}

function opOpen() {
  const id = selectedPackId;
  const have = packsAvailable(id);
  if (have <= 0) {
    if (id === "legend" || id === "shiny") opGoShop(id);
    return;
  }
  openPacks(id, Math.min(opQty, have));
}

// Plus de Légendaire / Shiny : on file au bon rayon de la Boutique
function opGoShop(id) {
  switchTab("shop");
  if (typeof cpSetCat === "function") {
    cpSetCat("rare");
    cpGoTo(id);
  }
}

// Chances : les feuilles de la Boutique pour les rares, une liste pour le Standard
function opOpenOdds() {
  const id = selectedPackId;
  if (id === "legend" || id === "shiny") return cpOpenOdds(id);
  if (id !== "standard") return;
  const row = (name, value, color) =>
    `<div class="cp-odd"><i style="background:${color}"></i><span>${escapeHTML(name)}</span><b>${value}</b></div>`;
  const rows = DROP_RATES.slice().reverse()
    .map(([r, c]) => row(r, formatRate(c * (1 - SHINY_CHANCE)), COLL_RARITY_COLORS[r] || "#b8bfd8")).join("")
    + row("Shiny", formatRate(SHINY_CHANCE), COLL_RARITY_COLORS["Shiny Stellaire"]);
  const box = document.createElement("div");
  box.className = "cp-odds-sheet";
  box.innerHTML = `<p class="cp-odds-intro">${BOOSTER_SIZE} cartes. Chances pour chaque carte :</p><div class="cp-odd-list">${rows}</div>`
    + `<p class="cp-odds-extra">En plus : <b>${formatRate(MEGA_CHANCE)}</b> qu'une Méga se cache dans le booster.</p>`;
  openSheet({ title: "Chances · Booster Standard", content: box });
}

(function initOuvrir() {
  if (!opEl("opRoot")) return;
  opEl("openBoosterBtn").addEventListener("click", opOpen);
  // Toucher le booster l'ouvre aussi
  opEl("heroPackBtn").addEventListener("click", () => {
    if (packsAvailable(selectedPackId) > 0) opOpen();
  });
  opEl("opOddsBtn").addEventListener("click", opOpenOdds);
  opEl("opQty").addEventListener("click", e => {
    const b = e.target.closest("button[data-n]");
    if (!b || b.disabled) return;
    opQty = Number(b.dataset.n) || 1;
    renderOpenButtons();
  });
  // Flèches gauche / droite dans les onglets
  opEl("opTabs").addEventListener("keydown", e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const tabs = [...opEl("opTabs").children];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    next.click();
    const again = [...opEl("opTabs").children][tabs.indexOf(next)];
    if (again) again.focus();
    e.preventDefault();
  });
  window.addEventListener("resize", () => { if (isTabActive("boosters")) opFit(); });
  opEl("heroPackImg").addEventListener("animationend", e => e.target.classList.remove("op-in"));
})();
