// ============================================================
// Stellaire TCG — Profil
// Icône de profil, titre, bio, Pokémon favoris, statistiques et succès.
// Contient aussi la fenêtre « choisir une carte » utilisée partout.
// ============================================================

function getAvatarUrl(key) {
  const card = key ? cardKeyToCard(key) : null;
  return card ? getSpriteUrl(card.dex.id, card.shiny) : null;
}

// Petite icône ronde (en-tête, classement)
function avatarHTML(key, size = 28) {
  const url = getAvatarUrl(key);
  return url
    ? `<span class="avatar" style="width:${size}px;height:${size}px"><img src="${url}" alt="" loading="lazy" /></span>`
    : `<span class="avatar avatar-empty" style="width:${size}px;height:${size}px">✦</span>`;
}

// ---------- Bannières de profil (images dans img/bannieres/) ----------
const PROFILE_BANNERS = [
  { id: "nuit-etoilee", name: "Nuit étoilée" }, { id: "galaxie", name: "Galaxie" },
  { id: "aurore", name: "Aurore boréale" }, { id: "foret", name: "Forêt" },
  { id: "cerisiers", name: "Cerisiers" }, { id: "ocean", name: "Plage" },
  { id: "recif", name: "Récif" }, { id: "montagnes", name: "Montagnes" },
  { id: "desert", name: "Désert" }, { id: "volcan", name: "Volcan" },
  { id: "orage", name: "Orage" }, { id: "ville-neon", name: "Ville néon" },
  { id: "lagon", name: "Lagon" }, { id: "chateau", name: "Château" },
  { id: "temple", name: "Temple" }, { id: "cosmos", name: "Cosmos" },
  { id: "neige", name: "Neige" }, { id: "prairie", name: "Prairie" },
  { id: "lune", name: "Pleine lune" }, { id: "sakura-nuit", name: "Sakura de nuit" },
  { id: "foret-automne", name: "Forêt d'automne" }, { id: "abysses", name: "Abysses" },
  { id: "cristaux", name: "Grotte de cristal" }, { id: "coucher", name: "Coucher de soleil" }
];
const DEFAULT_BANNER = "nuit-etoilee";

function getBannerId(id) {
  return PROFILE_BANNERS.some(b => b.id === id) ? id : DEFAULT_BANNER;
}

// Style à poser sur un bloc pour afficher la bannière
function getBannerStyle(id) {
  return `background-image:url('img/bannieres/${getBannerId(id)}.png')`;
}

function openBannerPicker() {
  const box = document.createElement("div");
  box.className = "banner-picker";
  const current = getBannerId(state.profile.banner);
  box.innerHTML = PROFILE_BANNERS.map(b => `
    <button type="button" class="banner-opt${b.id === current ? " active" : ""}" data-id="${b.id}">
      <span class="banner-opt-img" style="${getBannerStyle(b.id)}"></span>
      <span class="banner-opt-name">${escapeHTML(b.name)}</span>
    </button>`).join("");
  const close = openSheet({ title: "Choisis ta bannière", content: box });
  box.querySelectorAll(".banner-opt").forEach(btn => btn.addEventListener("click", () => {
    state.profile.banner = btn.dataset.id;
    saveState();
    renderProfile();
    close();
    showToast("Bannière mise à jour !");
  }));
}

function getDisplayTitle() {
  const t = state.profile.title;
  return t && getUnlockedTitles().indexOf(t) !== -1 ? t : DEFAULT_TITLE;
}

function renderHeaderAvatar() {
  const el = document.getElementById("headerAvatar");
  if (el) el.innerHTML = avatarHTML(state.profile.avatar, 30);
}

function renderProfile() {
  const p = state.profile;
  document.getElementById("profileAvatar").innerHTML = avatarHTML(p.avatar, 88);
  document.getElementById("profileName").textContent =
    state.testProfile ? "Testeur (démo)" : (state.activeAccount || "Invité");
  document.getElementById("profileTitleText").textContent = getDisplayTitle();

  const select = document.getElementById("profileTitleSelect");
  select.innerHTML = "";
  for (const t of getUnlockedTitles()) select.add(new Option(t, t));
  select.value = getDisplayTitle();

  const bio = document.getElementById("profileBio");
  if (document.activeElement !== bio) bio.value = p.bio || "";
  document.getElementById("profileBioCount").textContent = `${(p.bio || "").length} / 120`;

  // Bannière + bio
  document.getElementById("profileBanner").setAttribute("style", getBannerStyle(p.banner));
  const bioView = document.getElementById("profileBioView");
  bioView.textContent = p.bio || "";
  bioView.hidden = !p.bio;

  // Vitrine : 3 cartes favorites, affichées en vraies cartes
  const favRow = document.getElementById("favoritesRow");
  favRow.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const key = p.favorites[i];
    const card = key && state.collection[key] ? cardKeyToCard(key) : null;
    const slot = document.createElement("div");
    slot.className = "pr-fav" + (card ? " filled" : "");
    if (card) {
      slot.appendChild(buildCardElement(Object.assign(card, { key }), { ownedCount: state.collection[key] || 1, noClick: true }));
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "pr-fav-remove";
      rm.setAttribute("aria-label", "Retirer de la vitrine");
      rm.textContent = "✕";
      rm.addEventListener("click", e => {
        e.stopPropagation();
        p.favorites.splice(i, 1);
        saveState();
        renderProfile();
      });
      slot.appendChild(rm);
    } else {
      slot.innerHTML = '<span class="pr-fav-plus">+</span><span class="pr-fav-label">Ajouter une carte</span>';
    }
    slot.addEventListener("click", () => {
      openCardPicker({
        title: `Carte de vitrine n°${i + 1}`,
        sortByPower: true,
        exclude: p.favorites.filter((k, idx) => idx !== i),
        onPick: picked => {
          const favs = p.favorites.slice();
          if (i < favs.length) favs[i] = picked; else favs.push(picked);
          p.favorites = favs.slice(0, 3);
          saveState();
          renderProfile();
        }
      });
    });
    favRow.appendChild(slot);
  }

  // Statistiques
  const best = state.stats.bestStarMs;
  const stats = [
    ["📦", "Boosters ouverts", formatNumber(state.stats.boostersOpened)],
    ["📖", "Pokédex", `${countUniquePokemon()} / ${TOTAL_DEX}`],
    ["✨", "Shinys", formatNumber(countShinies())],
    ["🏆", "Succès", `${state.achievementsClaimed.length} / ${ACHIEVEMENTS.length}`],
    ["⚔️", "Combats gagnés", formatNumber(state.stats.battlesWon)],
    ["⭐", "Meilleure étoile", best ? `${best} ms` : "—"]
  ];
  document.getElementById("profileStats").innerHTML = stats
    .map(([icon, label, value]) => `<div class="stat-tile pr-stat"><span class="pr-stat-ic">${icon}</span><strong>${escapeHTML(String(value))}</strong><span>${escapeHTML(label)}</span></div>`)
    .join("");

  renderDiscordBox();
  renderInstallPanel();
}

document.getElementById("profileBannerBtn").addEventListener("click", openBannerPicker);

document.getElementById("profileAvatarBtn").addEventListener("click", () => {
  openCardPicker({
    title: "Choisis ton icône de profil",
    onPick: key => {
      state.profile.avatar = key;
      saveState();
      renderProfile();
      renderHeaderAvatar();
      showToast("Icône de profil mise à jour !");
    }
  });
});

document.getElementById("profileTitleSelect").addEventListener("change", e => {
  const t = e.target.value;
  if (getUnlockedTitles().indexOf(t) === -1) return;
  state.profile.title = t;
  saveState();
  renderProfile();
});

document.getElementById("profileBio").addEventListener("input", e => {
  state.profile.bio = e.target.value.slice(0, 120);
  document.getElementById("profileBioCount").textContent = `${state.profile.bio.length} / 120`;
  const bioView = document.getElementById("profileBioView");
  bioView.textContent = state.profile.bio;
  bioView.hidden = !state.profile.bio;
  saveState();
});

// ============================================================
// Fenêtre « choisir une carte » (équipes, favoris, icône)
// ============================================================
let pickerOptions = null;

function openCardPicker(options) {
  pickerOptions = options;
  document.getElementById("pickerTitle").textContent = options.title || "Choisis une carte";
  document.getElementById("pickerSearch").value = "";
  document.getElementById("pickerModal").classList.add("open");
  renderPickerGrid();
}

function closeCardPicker() {
  pickerOptions = null;
  document.getElementById("pickerModal").classList.remove("open");
}

const PICKER_MAX_RESULTS = 90;

function renderPickerGrid() {
  if (!pickerOptions) return;
  const grid = document.getElementById("pickerGrid");
  const info = document.getElementById("pickerInfo");
  const q = (document.getElementById("pickerSearch").value || "").trim().toLowerCase();
  const exclude = new Set(pickerOptions.exclude || []);

  let cards = Object.keys(state.collection)
    .filter(k => state.collection[k] > 0 && !exclude.has(k))
    .map(cardKeyToCard)
    .filter(Boolean)
    .filter(c => !q || c.dex.name.toLowerCase().includes(q) || String(c.dex.id).includes(q) || c.dex.type1.toLowerCase().includes(q) || (c.dex.type2 || "").toLowerCase().includes(q));

  if (pickerOptions.sortByPower) {
    cards.sort((a, b) => getCardPower(b) - getCardPower(a));
  } else {
    cards.sort((a, b) => a.dex.id - b.dex.id || (a.shiny ? 1 : -1));
  }

  const total = cards.length;
  cards = cards.slice(0, PICKER_MAX_RESULTS);
  grid.innerHTML = "";
  if (!total) {
    info.textContent = Object.keys(state.collection).length
      ? "Aucune carte ne correspond à ta recherche."
      : "Tu n'as pas encore de cartes : ouvre un booster !";
    return;
  }
  info.textContent = total > PICKER_MAX_RESULTS
    ? `${total} cartes • les ${PICKER_MAX_RESULTS} premières sont affichées, utilise la recherche (nom, numéro ou type).`
    : `${total} carte(s)`;

  for (const c of cards) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "picker-item";
    b.setAttribute("data-rarity", c.rarity);
    const power = pickerOptions.sortByPower ? `<span class="picker-power">⚔ ${getCardPower(c)}</span>` : "";
    b.innerHTML = `<img src="${getSpriteUrl(c.dex.id, c.shiny)}" alt="" loading="lazy" /><span class="picker-name">${escapeHTML(c.dex.name)}${c.shiny ? " ✨" : ""}</span><span class="picker-rarity">${escapeHTML(c.rarity)}</span>${power}`;
    b.addEventListener("click", () => {
      const cb = pickerOptions && pickerOptions.onPick;
      closeCardPicker();
      if (cb) cb(c.key);
    });
    grid.appendChild(b);
  }
}

document.getElementById("pickerSearch").addEventListener("input", renderPickerGrid);
document.getElementById("closePickerBtn").addEventListener("click", closeCardPicker);
document.getElementById("pickerModal").addEventListener("click", e => {
  if (e.target.id === "pickerModal") closeCardPicker();
});
