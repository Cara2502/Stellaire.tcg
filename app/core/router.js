// ============================================================
// Stellaire TCG — Navigation
// 6 sections (barre du bas sur téléphone, menu sur ordinateur), chacune
// avec ses pages. Le code d'une page n'est chargé que la première fois
// qu'on l'ouvre, et une page ne se redessine que si elle est affichée.
//
// Une page est un module qui exporte « view » :
//   { topics: ["coins"…], mount(root), show(), hide(), update(changed), tick() }
// - mount : une seule fois, pose le squelette et les écouteurs
// - update : redessine (appelée à l'ouverture puis quand un sujet change)
// - tick : chaque seconde tant que la page est affichée (facultatif)
// ============================================================
import { html, render, el, icon, on, $, $$ } from "./dom.js";
import { state, watch } from "./store.js";
import { seg, setSeg } from "./ui.js";

const css = name => new URL(`../../styles/${name}.css`, import.meta.url).href;

// id → page. « load » n'est appelé qu'à la première visite.
const PAGES = {
  home:        { group: "home",     label: "Accueil",    load: () => import("../views/home.js") },
  boosters:    { group: "boosters", label: "Ouvrir",     load: () => import("../views/open.js") },
  shop:        { group: "boosters", label: "Boutique",   load: () => import("../views/shop.js") },
  binder:      { group: "binder",   label: "Classeur",   load: () => import("../views/binder.js") },
  minigames:   { group: "play",     label: "Mini-jeux",  load: () => import("../views/minigames.js"), css: ["play"] },
  battles:     { group: "play",     label: "Arène",      load: () => import("../views/arena.js"), css: ["arena"] },
  missions:    { group: "play",     label: "Missions",   load: () => import("../views/missions.js") },
  leaderboard: { group: "social",   label: "Classement", load: () => import("../views/leaderboard.js"), css: ["social"] },
  friends:     { group: "social",   label: "Amis",       load: () => import("../views/friends.js"), css: ["social"] },
  profile:     { group: "me",       label: "Mon profil", load: () => import("../views/profile.js") },
  admin:       { group: "me",       label: "Admin",      load: () => import("../views/admin.js"), css: ["admin"], adminOnly: true }
};
const GROUPS = [
  { id: "home",     label: "Accueil",   icon: "home" },
  { id: "binder",   label: "Classeur",  icon: "binder" },
  { id: "boosters", label: "Boosters",  icon: "pack", main: true },
  { id: "play",     label: "Jouer",     icon: "play" },
  { id: "social",   label: "Dresseurs", icon: "people" },
  { id: "me",       label: "Profil",    icon: "user", desktopOnly: true }
];
// Ordre du menu d'ordinateur (Boosters en deuxième, comme avant)
const SIDE_ORDER = ["home", "boosters", "binder", "play", "social", "me"];

const pagesOf = group => Object.keys(PAGES).filter(id => PAGES[id].group === group && (!PAGES[id].adminOnly || state.adminUnlocked));

let current = null;                 // id de la page affichée
const lastOfGroup = {};             // dernière page ouverte dans chaque section
const scrollOf = {};                // position de défilement de chaque page
const badges = {};                  // id de page → nombre affiché dans la pastille rouge
let container, subnav, tickTimer = 0;

// ---------- Feuilles de style à la demande ----------
const loadedCss = new Map();
export function loadCss(name) {
  if (!loadedCss.has(name)) {
    loadedCss.set(name, new Promise(resolve => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = css(name);
      link.onload = link.onerror = () => resolve();
      document.head.append(link);
    }));
  }
  return loadedCss.get(name);
}

// ---------- Construction du menu ----------
function buildChrome() {
  const side = $(".side-nav");
  render(side, SIDE_ORDER.map(id => {
    const g = GROUPS.find(x => x.id === id);
    return html`
      <button class="side-link" type="button" data-group="${g.id}">${icon(g.icon)}<span>${g.label}</span><b class="badge" hidden></b></button>
      <div class="side-subs" data-group="${g.id}"></div>`;
  }));
  render($(".bottom-nav"), GROUPS.filter(g => !g.desktopOnly).map(g => html`
    <button class="nav-btn ${g.main ? "nav-main" : ""}" type="button" data-group="${g.id}" aria-label="${g.label}">${icon(g.icon)}<span>${g.label}</span><b class="badge" hidden></b></button>`));

  on(document, "click", "[data-group]", (e, btn) => {
    if (!btn.matches(".side-link, .nav-btn")) return;
    const group = btn.dataset.group;
    const pages = pagesOf(group);
    let target = lastOfGroup[group] && pages.includes(lastOfGroup[group]) ? lastOfGroup[group] : pages[0];
    // Retoucher la section déjà ouverte : retour en haut de la page
    if (PAGES[current] && PAGES[current].group === group) {
      if (scrollY > 40) { scrollTo({ top: 0, behavior: "smooth" }); return; }
      target = pages[0];
    }
    go(target);
  });
  on(document, "click", "[data-goto]", (e, btn) => go(btn.dataset.goto));
  on(subnav, "click", ".seg-btn", (e, btn) => go(btn.dataset.seg));
  on(side, "click", ".side-sub", (e, btn) => go(btn.dataset.page));
}

function paintChrome() {
  const page = PAGES[current];
  const group = page.group;
  for (const b of $$(".side-link, .nav-btn")) b.classList.toggle("active", b.dataset.group === group);

  // Sous-onglets : téléphone (barre) et ordinateur (menu)
  const pages = pagesOf(group);
  if (pages.length > 1) {
    render(subnav, seg(pages.map(id => ({ id, label: id === "profile" ? "Profil" : PAGES[id].label, badge: id === "boosters" ? 0 : badges[id] || 0 })), current));
    subnav.hidden = false;
  } else {
    subnav.hidden = true;
    subnav.textContent = "";
  }
  for (const box of $$(".side-subs")) {
    const list = pagesOf(box.dataset.group);
    const open = box.dataset.group === group && list.length > 1;
    box.classList.toggle("open", open);
    if (open) {
      render(box, list.map(id => html`<button class="side-sub ${id === current ? "active" : ""}" type="button" data-page="${id}">${PAGES[id].label}${badges[id] ? html`<b class="badge">${badges[id]}</b>` : ""}</button>`));
    }
  }
  const g = GROUPS.find(x => x.id === group);
  render($("#appbarTitle"), html`<span>${g.label}</span>${pages.length > 1 ? html`<b>${page.label}</b>` : ""}`);
  paintBadges();
}

function paintBadges() {
  const perGroup = {};
  for (const [id, n] of Object.entries(badges)) {
    if (n > 0 && PAGES[id]) perGroup[PAGES[id].group] = (perGroup[PAGES[id].group] || 0) + n;
  }
  for (const b of $$(".side-link, .nav-btn")) {
    const n = perGroup[b.dataset.group] || 0;
    const dot = b.querySelector(".badge");
    dot.hidden = n <= 0;
    dot.textContent = n > 99 ? "99+" : n;
  }
}

// Pastilles rouges : setBadges({ missions: 3, boosters: 12 })
export function setBadges(values) {
  let changed = false;
  for (const [id, n] of Object.entries(values)) {
    if ((badges[id] || 0) !== n) { badges[id] = n; changed = true; }
  }
  if (changed && current) paintChrome();
}

// ---------- Changer de page ----------
export const currentPage = () => current;

export async function go(id) {
  if (!PAGES[id] || (PAGES[id].adminOnly && !state.adminUnlocked)) id = "boosters";
  if (id === current) return;
  const page = PAGES[id];
  const previous = PAGES[current];

  if (previous) {
    scrollOf[current] = scrollY;
    previous.root.classList.remove("active");
    if (previous.view && previous.view.hide) previous.view.hide();
  }
  current = id;
  lastOfGroup[page.group] = id;

  if (!page.root) {
    page.root = el(html`<section class="view" id="view-${id}"><div class="view-loading"><div class="spinner"></div></div></section>`);
    container.append(page.root);
  }
  page.root.classList.add("active");
  paintChrome();
  scrollTo(0, scrollOf[id] || 0);

  if (!page.view) {
    try {
      const [module] = await Promise.all([page.load(), ...(page.css || []).map(loadCss)]);
      page.root.textContent = "";
      page.view = module.view;
      page.view.mount(page.root);
      page.dirty = true;
      if (page.view.topics) {
        watch(page.view.topics, changed => {
          if (current === id) page.view.update(changed);
          else page.dirty = true;
        });
      }
    } catch (error) {
      console.error(error);
      render(page.root, html`<div class="empty"><h3>Cette page n'a pas pu se charger</h3><p>Vérifie ta connexion, puis réessaie.</p><button class="btn" type="button" data-reload>Recharger</button></div>`);
      return;
    }
    if (current !== id) return;   // on a changé de page pendant le chargement
  }
  if (page.view.show) page.view.show();
  if (page.dirty !== false) {
    page.dirty = false;
    page.view.update(new Set(["all"]));
  }
}

// Redessine la page affichée (ex. : retour d'une fenêtre qui a tout changé)
export function refresh() {
  const page = PAGES[current];
  if (page && page.view) page.view.update(new Set(["all"]));
}

export function initRouter() {
  container = $("#pages");
  subnav = $("#subnav");
  buildChrome();
  // Onglet Admin : apparaît ou disparaît quand le serveur confirme le compte
  watch(["account"], () => {
    if (current === "admin" && !state.adminUnlocked) go("profile");
    else if (current) paintChrome();
  });
  // Une seule minuterie pour tout le site, à l'arrêt quand la page est cachée
  clearInterval(tickTimer);
  tickTimer = setInterval(() => {
    if (document.hidden) return;
    const page = PAGES[current];
    if (page && page.view && page.view.tick) page.view.tick();
  }, 1000);
}
