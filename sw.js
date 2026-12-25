// ============================================================
// Stellaire TCG — Service worker (appli installable / PWA)
//
// Règle d'or : TOUJOURS essayer d'abord la version en ligne, pour qu'une
// mise à jour du site arrive tout de suite. La copie gardée sur le
// téléphone ne sert que si le réseau ne répond pas (métro, avion…).
//
//  - Page d'accueil et fichiers sans version : réseau d'abord, copie si hors ligne
//  - Code et style avec « ?v=… » (ajouté par outils/versionner.mjs à chaque mise
//    en ligne) : copie d'abord. Le « ?v= » change dès que le fichier change, donc
//    la copie est toujours la bonne et le téléphone ne redemande rien au serveur.
//  - Images des Pokémon (img/pokemon/ et les grandes de jsDelivr) : copie d'abord (elles ne changent jamais)
//  - Images du site (img/, polices, icônes) : la copie s'affiche tout de suite, et elle est
//    remise à jour en arrière-plan. Gardées dans leur propre copie, qui survit aux mises à jour.
//  - Supabase (comptes, classement) et statistiques : jamais mis en copie
// ============================================================

const BUILD = "dev"; // remplacé à chaque mise en ligne (outils/versionner.mjs)
const SITE_CACHE = "stellaire-site-v42";
const IMAGE_CACHE = "stellaire-images-v2";
const UI_CACHE = "stellaire-ui-v1";
// Images de l'interface copiées en avance (rempli par outils/versionner.mjs à la mise en ligne)
const UI_IMAGES = [];
const MAX_IMAGES = 3000; // surtout des miniatures (~15 Ko) : de quoi garder tout le classeur
const NETWORK_TIMEOUT_MS = 4000;

// Copiés dès l'installation pour que le jeu s'ouvre même hors ligne
const SITE_FILES = [
  "/",
  "/manifest.webmanifest", "/favicon.svg", "/icons/icon-192.png",
  "/css/style.css", "/css/mega-cards.css", "/css/refonte.css", "/css/classeur.css", "/css/ecrin.css", "/css/boutique.css", "/css/ouvrir.css", "/css/jouer.css", "/css/colisee.css", "/css/accueil.css", "/css/minijeux.css", "/css/profil.css", "/css/admin.css", "/css/cadre.css", "/css/salon.css", "/css/bureau.css", "/css/ouverture.css",
  "/fonts/nunito-400-900-latin.woff2", "/fonts/nunito-italic-400-800-latin.woff2", "/fonts/gabarito-400-900-latin.woff2",
  // Même ordre que dans index.html
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.min.js",
  "/js/config.js", "/js/pokemon-data.js", "/js/pokedex.js", "/js/stats.js", "/js/state.js", "/js/cards.js",
  "/js/mega-cards.js", "/js/reveal.js", "/js/minigames.js", "/js/sons.js", "/js/ui.js", "/js/ui-kit.js",
  "/js/collection.js", "/js/admin.js", "/js/accounts.js", "/js/cloud.js", "/js/gifts.js", "/js/leaderboard.js",
  "/js/packs.js", "/js/boutique.js", "/js/ouvrir.js", "/js/classeur.js", "/js/fight.js", "/js/battles.js", "/js/colisee.js", "/js/tower.js", "/js/expeditions.js", "/js/jouer.js", "/js/achievements.js",
  "/js/avatar-heads.js", "/js/profile.js", "/js/etoile.js", "/js/social.js", "/js/marche.js", "/js/messages.js", "/js/parrainage.js", "/js/bureau.js", "/js/discord.js", "/js/demo.js", "/js/home.js", "/js/fond.js",
  "/js/pwa.js", "/js/main.js"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SITE_CACHE);
    // Un fichier absent ne bloque pas les autres. Ce qui est déjà copié (même
    // version) n'est pas retéléchargé : seule la page d'accueil est relue.
    await Promise.allSettled(SITE_FILES.map(async url => {
      if (url !== "/" && await cache.match(url)) return;
      await cache.add(new Request(url, { cache: "reload" }));
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keep = [SITE_CACHE, IMAGE_CACHE, UI_CACHE];
    for (const name of await caches.keys()) {
      if (keep.indexOf(name) === -1) await caches.delete(name);
    }
    // Anciennes versions du code et du style (plus dans la liste) : supprimées
    const site = await caches.open(SITE_CACHE);
    const current = new Set(SITE_FILES.map(u => new URL(u, self.location.origin).href));
    for (const req of await site.keys()) {
      const u = new URL(req.url);
      if (u.origin === self.location.origin && /^\/(js|css)\//.test(u.pathname) && !current.has(u.href)) await site.delete(req);
    }
    await self.clients.claim();
  })());
});

function isPokemonImage(url) {
  if (url.hostname === "cdn.jsdelivr.net") return url.pathname.indexOf("/gh/PokeAPI/sprites@") === 0;
  if (url.origin === self.location.origin) return url.pathname.indexOf("/img/pokemon/") === 0;
  return url.hostname === "raw.githubusercontent.com" && url.pathname.indexOf("/PokeAPI/sprites/") === 0;
}

function isUiAsset(url) {
  return url.origin === self.location.origin && /^\/(img|fonts|icons)\//.test(url.pathname);
}

function isSiteFile(url) {
  if (url.origin === self.location.origin) return url.pathname.indexOf("/_vercel/") !== 0;
  return url.hostname === "cdn.jsdelivr.net";
}

// Réseau d'abord (avec un délai max), copie en secours
async function networkFirst(request) {
  const cache = await caches.open(SITE_CACHE);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NETWORK_TIMEOUT_MS))
    ]);
    if (response && response.ok && response.type !== "opaque") cache.put(request, response.clone());
    return response;
  } catch (e) {
    const cached = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const home = await cache.match("/");
      if (home) return home;
    }
    throw e;
  }
}

// Code et style versionnés (« ?v=… ») : la copie est forcément à jour
async function versionedFirst(request) {
  const cache = await caches.open(SITE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

// Copie d'abord (images qui ne changent jamais)
async function cacheFirst(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  // Lecture « normale » (le serveur des images l'autorise) : bien plus léger à
  // garder sur le téléphone qu'une réponse « opaque »
  const get = url => fetch(url, { mode: "cors", credentials: "omit" }).catch(() => null);
  let response = await get(request.url);
  // Refusée ou coupée : la même image sur GitHub (grandes images), sinon un second essai
  if (!response || !response.ok) {
    const other = request.url.replace("https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/", "https://raw.githubusercontent.com/PokeAPI/sprites/master/");
    if (other === request.url) await new Promise(r => setTimeout(r, 350));
    response = await get(other) || response;
  }
  if (!response) return fetch(request);
  if (response && response.ok) {
    // Copie en arrière-plan : l'image s'affiche sans attendre l'enregistrement
    cache.put(request.url, response.clone()).then(() => trimImageCache(cache), () => {});
  }
  return response;
}

// Garde au plus MAX_IMAGES images (les plus anciennes partent en premier).
// Relire toute la liste est lent sur iPhone : on ne le fait qu'une fois toutes les 30 s,
// pas après chaque image (sinon les images suivantes attendaient leur tour).
let trimAt = 0;
async function trimImageCache(cache) {
  const now = Date.now();
  if (now - trimAt < 30000) return;
  trimAt = now;
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_IMAGES; i++) await cache.delete(keys[i]);
}

// Images du site : la copie tout de suite, la version en ligne pour la prochaine fois
async function uiFirst(event) {
  const request = event.request;
  const cache = await caches.open(UI_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  const update = fetch(request).then(response => {
    if (response && response.ok && response.type === "basic") cache.put(request, response.clone()).catch(() => {});
    return response;
  });
  if (cached) {
    event.waitUntil(update.catch(() => {}));
    return cached;
  }
  return update;
}

// Copie en avance des images de l'interface (demandé par la page une fois ouverte)
async function warmUi() {
  const cache = await caches.open(UI_CACHE);
  for (const url of UI_IMAGES) {
    try {
      if (await cache.match(url)) continue;
      const response = await fetch(url);
      if (response.ok) await cache.put(url, response);
    } catch (e) { /* hors ligne : ce sera pour la prochaine fois */ }
  }
}

self.addEventListener("message", event => {
  if (event.data === "warm-ui") event.waitUntil(warmUi());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (isPokemonImage(url)) {
    event.respondWith(cacheFirst(request));
  } else if (isUiAsset(url) && !url.searchParams.has("v")) {
    event.respondWith(uiFirst(event));
  } else if (url.origin === self.location.origin && url.searchParams.has("v")) {
    event.respondWith(versionedFirst(request));
  } else if (isSiteFile(url)) {
    event.respondWith(networkFirst(request));
  }
  // Tout le reste (Supabase, statistiques…) passe normalement, sans copie
});
