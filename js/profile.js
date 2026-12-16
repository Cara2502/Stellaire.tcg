// ============================================================
// Stellaire TCG — Profil
// Icône de profil, titre, bio, Pokémon favoris, statistiques et succès.
// Contient aussi la fenêtre « choisir une carte » utilisée partout.
// ============================================================

// Couleurs de fond d'un avatar : celles du type du Pokémon
const AVATAR_TYPE_COLORS = {
  "Normal": "#b9b29a", "Feu": "#ff7a3d", "Eau": "#4ea8ff", "Plante": "#52d67a",
  "Électrik": "#ffd93d", "Glace": "#8ce8ff", "Combat": "#e0573b", "Poison": "#b866e8",
  "Sol": "#e0b25c", "Vol": "#9db4ff", "Psy": "#ff6fb0", "Insecte": "#a8d13c",
  "Roche": "#c4a76a", "Spectre": "#8a72d8", "Dragon": "#7a6bff", "Ténèbres": "#8a7363",
  "Acier": "#a9c0d6", "Fée": "#ff9ee0"
};

function avatarTier(card) {
  const r = card.rarity;
  if (r === "Mythique" || r === "Shiny Stellaire") return "mythic";
  if (r === "Légendaire" || r === "Shiny UR") return "legend";
  if (r === "Ultra Rare" || r === "Shiny SR") return "epic";
  return "";
}

// Icône ronde (en-tête, profil, classement) : le Pokémon en buste sur un fond
// aux couleurs de son type, avec un contour selon sa rareté
// bg : couleur de fond choisie par le joueur (sinon les couleurs du type)
function avatarHTML(key, size = 28, bg = null, fast = false) {
  const card = key ? cardKeyToCard(key) : null;
  const ring = Math.max(1.5, Math.round(size * 0.055 * 10) / 10);
  if (!card) return `<span class="avatar avatar-empty" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">✦</span>`;
  const t1 = bg || AVATAR_TYPE_COLORS[card.dex.type1] || "#8f7cff";
  const t2 = bg || AVATAR_TYPE_COLORS[card.dex.type2] || t1;
  const tier = avatarTier(card);
  // La tête du Pokémon, placée au centre du rond (js/avatar-heads.js)
  const h = avatarHead(card.dex.id);
  // fast : la miniature déjà vue dans le classeur (sur le téléphone : tout de suite là).
  // Sinon une image plus grande, plus nette ; en attendant, la miniature est affichée à sa place.
  const src = fast ? getSpriteThumbUrl(card.dex.id, card.shiny) : avatarImageUrl(card, size);
  const thumb = getSpriteThumbUrl(card.dex.id, card.shiny);
  const ph = src !== thumb ? `background:url('${thumb}') center/100% 100% no-repeat;` : "";
  const imgStyle = h || ph ? ` style="${ph}${h ? `width:${h.w}%;left:${h.l}%;top:${h.t}%` : ""}"` : "";
  const onload = ph ? ` onload="this.style.background=''"` : "";
  return `<span class="avatar avatar-pk${h ? " has-head" : ""}${tier ? " tier-" + tier : ""}${card.shiny ? " is-shiny" : ""}" style="width:${size}px;height:${size}px;--t1:${t1};--t2:${t2};--rw:${ring}px" data-t1="${AVATAR_TYPE_COLORS[card.dex.type1] || "#8f7cff"}" data-t2="${AVATAR_TYPE_COLORS[card.dex.type2] || AVATAR_TYPE_COLORS[card.dex.type1] || "#8f7cff"}"><img src="${src}" alt="" loading="lazy" decoding="async"${imgStyle}${onload} /></span>`;
}

// Où est la tête d'un Pokémon sur son illustration (placée à la main pour les 1025, voir
// js/avatar-heads.js : x, y = centre de la tête, d = sa taille, sur une grille de 0 à 100).
// On cadre un rond de 1,9 fois la tête, un peu sous son centre (on voit le cou).
// Renvoie la taille et la place de l'image dans le rond, en % ; null si inconnu.
const avatarHeadCache = {};
function avatarHead(id) {
  if (id in avatarHeadCache) return avatarHeadCache[id];
  let r = null;
  const H = typeof AVATAR_HEADS !== "undefined" ? AVATAR_HEADS : null;
  if (H && id >= 1 && (id - 1) * 3 + 2 < H.length) {
    const x = H[(id - 1) * 3] / 100, y = H[(id - 1) * 3 + 1] / 100, d = H[(id - 1) * 3 + 2] / 100;
    if (d > 0) {
      const s = Math.max(d * 1.9, 0.22);          // part de l'image vue dans le rond
      const cy = y + s * 0.07;
      const w = 100 / s;
      r = { w: +w.toFixed(1), l: +(50 - x * w).toFixed(1), t: +(50 - cy * w).toFixed(1), zoom: 1 / s };
    }
  }
  avatarHeadCache[id] = r;
  return r;
}

// Image d'une icône ronde : assez grande pour rester nette une fois zoomée
// (un écran de téléphone a jusqu'à 3 pixels par point ; l'illustration fait 475 px)
function avatarImageUrl(card, size) {
  const h = avatarHead(card.dex.id);
  const need = size * 3 * (h ? h.zoom : 1.32);
  const w = [120, 240, 360].find(v => v >= need) || 475;
  return getSpriteThumbUrl(card.dex.id, card.shiny, w);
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
  return `background-image:url('img/bannieres/${getBannerId(id)}.webp')`;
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
  if (el) el.innerHTML = avatarHTML(state.profile.avatar, 30, state.profile.avatarBg);
  const tc = document.getElementById("tcAvatar");
  // Sur ordinateur, la carte est en haut du menu de gauche : avatar plus grand
  if (tc) tc.innerHTML = avatarHTML(state.profile.avatar, matchMedia("(min-width: 1024px)").matches ? 48 : 34, state.profile.avatarBg);
}

// Carte de dresseur de la barre du haut (téléphone) : pseudo + niveau et sa barre.
// Invité : « Se connecter » à la place du niveau.
function renderTrainerCard() {
  const card = document.getElementById("trainerCard");
  if (!card) return;
  const logged = !!state.activeAccount;
  const name = state.testProfile ? "Testeur" : (state.activeAccount || "Invité");
  const lvEl = document.getElementById("tcLevel");
  document.getElementById("tcName").textContent = name;
  card.classList.toggle("is-guest", !logged);
  card.setAttribute("aria-label", logged ? `Mon profil (${name})` : "Se connecter");
  if (!logged) { lvEl.textContent = "Se connecter"; lvEl.dataset.k = ""; return; }
  const lv = typeof getTrainerLevel === "function" ? getTrainerLevel() : { level: 1, progress: 0 };
  const pct = Math.round(lv.progress * 100);
  if (lvEl.dataset.k === `${lv.level}|${pct}`) return;
  lvEl.dataset.k = `${lv.level}|${pct}`;
  lvEl.innerHTML = `Niv. ${lv.level}<span class="tc-bar"><i style="width:${Math.max(6, pct)}%"></i></span>`;
}
document.getElementById("trainerCard").addEventListener("click", () => {
  if (state.activeAccount) switchTab("profile");
  else document.getElementById("openAccountModalBtn").click();
});

function renderProfile() {
  const p = state.profile;
  document.getElementById("profileAvatar").innerHTML = avatarHTML(p.avatar, 64, p.avatarBg);
  document.getElementById("profileName").textContent =
    state.testProfile ? "Testeur (démo)" : (state.activeAccount || "Invité");
  document.getElementById("profileTitleText").textContent = getDisplayTitle();
  const lv = typeof getTrainerLevel === "function" ? getTrainerLevel().level : 1;
  document.getElementById("profileLevel").textContent = `Niv. ${lv}`;

  const select = document.getElementById("profileTitleSelect");
  select.innerHTML = "";
  for (const t of getUnlockedTitles()) select.add(new Option(t, t));
  select.value = getDisplayTitle();

  const bio = document.getElementById("profileBio");
  if (document.activeElement !== bio) bio.value = p.bio || "";
  document.getElementById("profileBioCount").textContent = `${(p.bio || "").length} / 120`;

  // Le décor : la bannière choisie par le joueur
  const bannerId = getBannerId(p.banner);
  document.getElementById("profileBanner").setAttribute("style", getBannerStyle(bannerId));
  document.getElementById("profileBanner").dataset.banner = bannerId;
  document.getElementById("profileBannerThumb").setAttribute("style", getBannerStyle(bannerId));

  renderProfileStage();

  // Les 3 grands chiffres
  const megas = typeof countOwnedMegas === "function" ? countOwnedMegas() : 0;
  const ownedCards = Object.keys(state.collection).filter(k => state.collection[k] > 0).length + megas;
  document.getElementById("profileBig").innerHTML = [
    [formatNumber(ownedCards), ownedCards > 1 ? "cartes" : "carte"],
    [formatNumber(countShinies()), "Shiny"],
    [formatNumber(megas), "Méga"]
  ].map(([v, k]) => `<div><b>${escapeHTML(String(v))}</b><span>${k}</span></div>`).join("");

  // Amis : demandes en attente
  const pending = typeof socialPendingCount === "function" ? socialPendingCount() : 0;
  const fn = document.getElementById("profileFriendsNote");
  fn.textContent = pending ? String(pending) : "";
  fn.hidden = !pending;
  document.getElementById("profileAccountNote").textContent = state.activeAccount ? "Connecté" : "Se connecter";
  renderProfileSettings();

  // Tes chiffres (dans Réglages) : une liste calme
  const best = state.stats.bestStarMs;
  const stats = [
    ["Boosters ouverts", formatNumber(state.stats.boostersOpened)],
    ["Pokédex", `${countUniquePokemon()} / ${TOTAL_DEX}`],
    ["Succès", `${state.achievementsClaimed.length} / ${ACHIEVEMENTS.length}`],
    ["Combats gagnés", formatNumber(state.stats.battlesWon)],
    ["Meilleure étoile", best ? `${best} ms` : "—"]
  ];
  document.getElementById("profileStats").innerHTML = stats
    .map(([label, value]) => `<div><span>${escapeHTML(label)}</span><b>${escapeHTML(String(value))}</b></div>`)
    .join("");

  renderDiscordBox();
  renderInstallPanel();
  stSyncRows();
  psFit();
}

// ---------- Réglages : ce que montrent les lignes (aperçus à droite) ----------
function renderProfileSettings() {
  const p = state.profile;
  document.getElementById("profileIconThumb").innerHTML = avatarHTML(p.avatar, 30, p.avatarBg);
  const title = getDisplayTitle();
  document.getElementById("profileTitleNote").textContent = title;
  document.getElementById("profileBioNote").textContent = p.bio ? p.bio : "Aucune";
  document.getElementById("profileBioNote").classList.toggle("is-empty", !p.bio);
  document.getElementById("profileTitleList").innerHTML = getUnlockedTitles().map(t =>
    `<button class="st-choice${t === title ? " is-on" : ""}" type="button" data-title="${escapeHTML(t)}">`
    + `<span>${escapeHTML(t)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>`
  ).join("");
  const dn = document.getElementById("profileDiscordNote");
  const linked = !DEMO_MODE && state.activeAccount && !state.testProfile && p.discordLinked;
  dn.textContent = linked ? "Lié" : (DEMO_MODE || !state.activeAccount || state.testProfile ? "—" : "À lier");
  dn.className = "st-val" + (linked ? " is-ok" : (dn.textContent === "À lier" ? " is-warn" : ""));
}

// Installer : la ligne n'apparaît que si le téléphone peut installer l'appli
function stSyncRows() {
  const panel = document.getElementById("installPanel");
  const row = document.getElementById("profileInstallRow");
  if (panel && row) row.hidden = panel.style.display === "none";
}

// ---------- La scène : les 3 cartes de la vitrine, debout dans le décor ----------
// favorites[0] = la carte vedette (au milieu), [1] à gauche, [2] à droite
const PS_SLOTS = [{ i: 1, pos: "l" }, { i: 0, pos: "c" }, { i: 2, pos: "r" }];

function psPickFavorite(i) {
  const p = state.profile;
  openCardPicker({
    title: i === 0 ? "Ta carte vedette" : "Carte de ta vitrine",
    sortByPower: true,
    cards: true,
    exclude: p.favorites.filter((k, idx) => idx !== i),
    onPick: picked => {
      const favs = p.favorites.slice();
      if (i < favs.length) favs[i] = picked;
      else favs.push(picked);
      p.favorites = favs.slice(0, 3);
      saveState();
      renderProfile();
    }
  });
}

function renderProfileStage() {
  const p = state.profile;
  const stage = document.getElementById("favoritesRow");
  // Rien n'a changé : on ne reconstruit pas les cartes (ni leurs images)
  const sig = p.favorites.map(k => `${k}:${k && state.collection[k] ? 1 : 0}`).join("|");
  if (stage.dataset.sig === sig && stage.children.length) return;
  stage.dataset.sig = sig;
  stage.innerHTML = "";
  for (const { i, pos } of PS_SLOTS) {
    const key = p.favorites[i];
    const card = key && state.collection[key] ? cardKeyToCard(key) : null;
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = `ps-slot ps-${pos}` + (card ? "" : " is-empty");
    slot.setAttribute("aria-label", card ? `${card.dex.name} : changer cette carte` : "Ajouter une carte à ta vitrine");
    if (card) {
      const make = () => buildCardElement(Object.assign({}, card, { key }), { ownedCount: state.collection[key] || 1, noClick: true });
      const front = make();
      front.classList.add("ps-card");
      slot.appendChild(front);
      // Le reflet dans le sol (la même carte, retournée et effacée vers le bas)
      const refl = document.createElement("span");
      refl.className = "ps-refl";
      refl.setAttribute("aria-hidden", "true");
      refl.appendChild(make());
      slot.appendChild(refl);
    } else {
      slot.innerHTML = '<span class="ps-empty"><span class="ps-plus">+</span></span>';
    }
    slot.addEventListener("click", () => psPickFavorite(i));
    stage.appendChild(slot);
  }
}

// Taille des cartes selon la place disponible : la page ne défile jamais
function psFit() {
  const root = document.getElementById("psRoot");
  const stage = document.getElementById("favoritesRow");
  if (!root || !stage || !root.offsetParent) return;
  if (typeof jFit === "function") jFit(root);
  const w = stage.clientWidth, h = stage.clientHeight;
  // carte du milieu : sa hauteur + ~22 % de reflet visible doivent tenir ; les côtés à 77 %
  const cw = Math.floor(Math.max(70, Math.min(h / (1.4 * 1.2), w * 0.44, matchMedia("(min-width: 1024px)").matches ? 300 : 240)));
  root.style.setProperty("--ps-cw", `${cw}px`);
  // Le décor s'arrête sous le reflet des cartes, au-dessus des chiffres
  root.style.setProperty("--ps-sky-b", `${Math.max(0, root.clientHeight - stage.offsetTop - h)}px`);
}

window.addEventListener("resize", () => { if (isTabActive("profile")) psFit(); });

// ---------- Réglages : une feuille qui reprend titre, bio, bannière, compte… ----------
function stShow(page) {
  const box = document.getElementById("profileSettings");
  box.querySelectorAll(".st-page").forEach(el => el.classList.toggle("is-on", el.dataset.page === page));
  const sc = box.closest(".sheet-content");
  if (sc) sc.scrollTop = 0;
  if (page === "bio") setTimeout(() => document.getElementById("profileBio").focus(), 60);
}

function openProfileSettings() {
  const box = document.getElementById("profileSettings");
  const home = document.querySelector(".ps-settings-home");
  if (!box || !home) return;
  renderProfileSettings();
  renderInstallPanel();
  stSyncRows();
  stShow("main");
  const close = openSheet({
    content: box,
    onClose: () => {
      box._close = null;
      setTimeout(() => { if (!box.closest(".sheet-backdrop.open")) home.appendChild(box); }, 240);
    }
  });
  box._close = close;
  const sheet = box.closest(".sheet");
  if (sheet) sheet.classList.add("st-sheet");
}

document.getElementById("profileSettings").addEventListener("click", e => {
  const box = document.getElementById("profileSettings");
  const go = e.target.closest("[data-st]");
  if (go) { stShow(go.dataset.st); return; }
  const t = e.target.closest("[data-title]");
  if (t) {
    const sel = document.getElementById("profileTitleSelect");
    sel.innerHTML = "";
    sel.add(new Option(t.dataset.title, t.dataset.title));
    sel.value = t.dataset.title;
    sel.dispatchEvent(new Event("change"));
    setTimeout(() => stShow("main"), 180);
    return;
  }
  // Aller vers une autre page (Admin) : on ferme d'abord la feuille
  if (e.target.closest("[data-goto-tab]") && box._close) box._close();
});

document.getElementById("profileSettingsBtn").addEventListener("click", openProfileSettings);
document.getElementById("profileVitrineBtn").addEventListener("click", () => psPickFavorite(0));
document.getElementById("profileBannerBtn").addEventListener("click", () => {
  const box = document.getElementById("profileSettings");
  if (box._close) box._close();
  setTimeout(openBannerPicker, 260);
});
document.getElementById("profileIconBtn").addEventListener("click", () => {
  const box = document.getElementById("profileSettings");
  if (box._close) box._close();
  setTimeout(() => document.getElementById("profileAvatarBtn").click(), 260);
});
document.getElementById("profileAccountBtn").addEventListener("click", () => {
  const box = document.getElementById("profileSettings");
  if (box._close) box._close();
  document.getElementById("openAccountModalBtn").click();
});
document.getElementById("profileAchBtn").addEventListener("click", () => {
  switchTab("missions", { returnTo: "profile", returnLabel: "Profil" });
  if (typeof showMissionsPane === "function") showMissionsPane("ach");
});

document.getElementById("profileAvatarBtn").addEventListener("click", () => {
  openCardPicker({
    title: "Choisis ton icône de profil",
    avatars: true,
    extra: renderAvatarBgPicker,
    onPick: key => {
      state.profile.avatar = key;
      saveState();
      // On attend que l'image soit là (3 s max) : pas d'icône vide
      const card = cardKeyToCard(key);
      const show = () => {
        document.getElementById("profileAvatar").innerHTML = avatarHTML(key, 64, state.profile.avatarBg);
        renderHeaderAvatar();
      };
      if (!card) { show(); return; }
      const img = new Image();
      const t = setTimeout(show, 3000);
      img.onload = img.onerror = () => { clearTimeout(t); show(); };
      img.src = avatarImageUrl(card, 64);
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
  saveState();
  renderProfileSettings();
});

// ============================================================
// Fenêtre « choisir une carte » (équipes, favoris, icône)
// ============================================================
let pickerOptions = null;

// Mes icônes affichées (en-tête, profil, compte) : on change juste leurs couleurs
function paintMyAvatarBg() {
  const card = state.profile.avatar ? cardKeyToCard(state.profile.avatar) : null;
  if (!card) return;
  const bg = state.profile.avatarBg;
  const t1 = bg || AVATAR_TYPE_COLORS[card.dex.type1] || "#8f7cff";
  const t2 = bg || AVATAR_TYPE_COLORS[card.dex.type2] || t1;
  document.querySelectorAll("#headerAvatar .avatar-pk, #tcAvatar .avatar-pk, #profileAvatar .avatar-pk, .acc2-av .avatar-pk").forEach(el => {
    el.style.setProperty("--t1", t1);
    el.style.setProperty("--t2", t2);
  });
  // Les icônes proposées dans le choix prennent la couleur choisie (ou celle de leur type)
  document.querySelectorAll("#pickerGrid .avatar-pk").forEach(el => {
    el.style.setProperty("--t1", bg || el.dataset.t1);
    el.style.setProperty("--t2", bg || el.dataset.t2);
  });
}

// Couleur de fond de l'icône : « Auto » (type du Pokémon), une couleur prête ou au choix
const AVATAR_BG_COLORS = ["#8f7cff", "#4ea8ff", "#3fd0c9", "#52d67a", "#ffd93d", "#ff9d3d", "#ff5f6d", "#ff6fb0", "#c9a0ff", "#a9c0d6", "#2a2f4a", "#f6e7c1"];

function renderAvatarBgPicker(box) {
  const cur = state.profile.avatarBg;
  box.innerHTML = `
    <div class="avbg">
      <span class="avbg-label">Couleur du fond</span>
      <div class="avbg-row">
        <button type="button" class="avbg-sw avbg-auto${cur ? "" : " on"}" data-bg="" title="Couleur du type">Auto</button>
        ${AVATAR_BG_COLORS.map(c => `<button type="button" class="avbg-sw${cur === c ? " on" : ""}" data-bg="${c}" style="--c:${c}" aria-label="Couleur ${c}"></button>`).join("")}
        <label class="avbg-sw avbg-custom${cur && AVATAR_BG_COLORS.indexOf(cur) === -1 ? " on" : ""}" style="--c:${cur || "#8f7cff"}" title="Autre couleur">
          <input type="color" value="${cur || "#8f7cff"}" aria-label="Choisir une autre couleur" />
        </label>
      </div>
    </div>`;
  const mark = bg => {
    box.querySelectorAll(".avbg-sw").forEach(el => {
      const v = el.dataset.bg;
      el.classList.toggle("on", el.classList.contains("avbg-custom") ? !!bg && AVATAR_BG_COLORS.indexOf(bg) === -1 : (v || "") === (bg || ""));
    });
  };
  const apply = bg => {
    state.profile.avatarBg = bg || null;
    saveState();
    paintMyAvatarBg();
    mark(bg);
  };
  box.querySelectorAll("button.avbg-sw").forEach(b => b.addEventListener("click", () => apply(b.dataset.bg)));
  const input = box.querySelector("input[type=color]");
  // Pendant qu'on fait glisser la couleur : on ne change que la teinte (rien n'est reconstruit)
  input.addEventListener("input", () => {
    box.querySelector(".avbg-custom").style.setProperty("--c", input.value);
    state.profile.avatarBg = input.value.toLowerCase();
    paintMyAvatarBg();
  });
  input.addEventListener("change", () => apply(input.value.toLowerCase()));
}

function openCardPicker(options) {
  pickerOptions = options;
  const extra = document.getElementById("pickerExtra");
  if (extra) {
    extra.innerHTML = "";
    if (options.extra) options.extra(extra);
  }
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

  // Même liste qu'à la dernière ouverture : on garde les cases (et leurs images) telles quelles
  const sig = [q, [...exclude].join(","), !!pickerOptions.sortByPower, !!pickerOptions.cards, !!pickerOptions.avatars, state.profile.avatar, Object.keys(state.collection).length].join("|");
  if (!pickerOptions.sortByPower && grid.dataset.sig === sig && grid.childElementCount) return;
  grid.dataset.sig = sig;

  let cards = Object.keys(state.collection)
    .filter(k => state.collection[k] > 0 && !exclude.has(k))
    .map(cardKeyToCard)
    .filter(Boolean)
    .filter(c => !q || c.dex.name.toLowerCase().includes(q) || String(c.dex.id).includes(q) || c.dex.type1.toLowerCase().includes(q) || (c.dex.type2 || "").toLowerCase().includes(q));

  if (pickerOptions.sortByPower) {
    // Puissance calculée une fois par carte (et non à chaque comparaison du tri)
    cards.forEach(c => { c.power = getCardPower(c); });
    cards.sort((a, b) => b.power - a.power);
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

  // Icône de profil : chaque Pokémon montré comme il sera dans le rond
  grid.classList.toggle("is-avatars", !!pickerOptions.avatars);
  if (pickerOptions.avatars) {
    const bg = state.profile.avatarBg;
    for (const c of cards) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "picker-av" + (c.key === state.profile.avatar ? " is-on" : "");
      b.innerHTML = avatarHTML(c.key, 76, bg, true) + `<span class="picker-av-name">${escapeHTML(c.dex.name)}</span>`;
      b.addEventListener("click", () => {
        const cb = pickerOptions && pickerOptions.onPick;
        closeCardPicker();
        if (cb) cb(c.key);
      });
      grid.appendChild(b);
    }
    return;
  }

  // Vitrine : on choisit parmi les vraies cartes (comme dans le classeur)
  grid.classList.toggle("is-cards", !!pickerOptions.cards);
  if (pickerOptions.cards) {
    for (const c of cards) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "picker-card";
      b.setAttribute("aria-label", c.dex.name + (c.shiny ? " Shiny" : ""));
      b.appendChild(buildCardElement(c, { ownedCount: state.collection[c.key] || 1, noClick: true }));
      b.addEventListener("click", () => {
        const cb = pickerOptions && pickerOptions.onPick;
        closeCardPicker();
        if (cb) cb(c.key);
      });
      grid.appendChild(b);
    }
    return;
  }

  for (const c of cards) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "picker-item";
    b.setAttribute("data-rarity", c.rarity);
    const power = pickerOptions.sortByPower ? `<span class="picker-power">⚔ ${c.power}</span>` : "";
    // Petites images (quelques Ko) : la liste s'affiche tout de suite
    b.innerHTML = `<img src="${getSmallSprite(c.dex.id, c.shiny)}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${getSpriteUrl(c.dex.id, c.shiny)}'" /><span class="picker-name">${escapeHTML(c.dex.name)}${c.shiny ? " ✨" : ""}</span><span class="picker-rarity">${escapeHTML(c.rarity)}</span>${power}`;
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
