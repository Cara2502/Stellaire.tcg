// ============================================================
// Stellaire TCG — Service worker (appli installable, jeu hors ligne)
//
// Règle d'or : la page d'accueil est toujours demandée au réseau d'abord,
// pour qu'une mise à jour du site arrive tout de suite. La copie gardée
// sur le téléphone ne sert que si le réseau ne répond pas.
//
//  - Page d'accueil : réseau d'abord (4 s max), copie si hors ligne
//  - Code et style : rangés dans /b/<empreinte>/ par outils/build.mjs.
//    L'empreinte change à chaque mise en ligne, donc une copie est toujours
//    la bonne : on la sert sans rien redemander au serveur.
//  - Images du jeu et images des Pokémon : copie d'abord
//  - Supabase (comptes, classement) et statistiques : jamais mis en copie
// ============================================================
const BUILD = "dev";   // remplacé à chaque mise en ligne (outils/build.mjs)
const PRECACHE = [];   // idem : la liste des fichiers du jeu
const SITE_CACHE = "stellaire-app-v5";
const IMAGE_CACHE = "stellaire-img-v2";
const MAX_IMAGES = 1500;
const NETWORK_TIMEOUT_MS = 4000;
const SHELL = ["/", "/manifest.webmanifest", "/favicon.svg", "/icons/icon-192.png", "/img/dos-carte.webp",
  "/fonts/nunito-400-900-latin.woff2", "/fonts/gabarito-400-900-latin.woff2"];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SITE_CACHE);
    // Un fichier absent ne bloque pas les autres ; ce qui est déjà copié n'est pas retéléchargé
    await Promise.allSettled([...SHELL, ...PRECACHE].map(async url => {
      if (url !== "/" && await cache.match(url)) return;
      await cache.add(new Request(url, { cache: "reload" }));
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    // Les copies de l'ancien site (autres noms) sont supprimées
    for (const name of await caches.keys()) {
      if (name !== SITE_CACHE && name !== IMAGE_CACHE) await caches.delete(name);
    }
    // Le code des mises en ligne précédentes aussi
    const site = await caches.open(SITE_CACHE);
    const prefix = `/b/${BUILD}/`;
    for (const request of await site.keys()) {
      const url = new URL(request.url);
      if (url.origin === self.location.origin && url.pathname.startsWith("/b/") && !url.pathname.startsWith(prefix)) await site.delete(request);
    }
    await self.clients.claim();
  })());
});

const isPokemonImage = url =>
  (url.hostname === "cdn.jsdelivr.net" && url.pathname.startsWith("/gh/PokeAPI/sprites@")) ||
  (url.hostname === "raw.githubusercontent.com" && url.pathname.startsWith("/PokeAPI/sprites/"));

// Réseau d'abord (avec un délai max), copie en secours
async function networkFirst(request) {
  const cache = await caches.open(SITE_CACHE);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NETWORK_TIMEOUT_MS))
    ]);
    if (response && response.ok) cache.put(request.mode === "navigate" ? "/" : request, response.clone());
    return response;
  } catch (e) {
    const cached = await cache.match(request.mode === "navigate" ? "/" : request);
    if (cached) return cached;
    throw e;
  }
}

// Copie d'abord ; sinon réseau, et on garde la réponse
async function cacheFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && (response.ok || response.type === "opaque")) {
    cache.put(request, response.clone());
    if (limit) trim(cache, limit);
  }
  return response;
}

// Copie tout de suite, et mise à jour en arrière-plan pour la prochaine fois
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fresh = fetch(request).then(response => {
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  });
  if (cached) { fresh.catch(() => {}); return cached; }
  return fresh;
}

let trimming = false;
async function trim(cache, limit) {
  if (trimming) return;
  trimming = true;
  try {
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
  } finally { trimming = false; }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (isPokemonImage(url)) { event.respondWith(cacheFirst(request, IMAGE_CACHE, MAX_IMAGES)); return; }
  // Le script Supabase (connexion Discord) : version fixe, donc copie d'abord
  if (url.hostname === "cdn.jsdelivr.net") { event.respondWith(cacheFirst(request, SITE_CACHE)); return; }
  if (url.origin !== self.location.origin || url.pathname.startsWith("/_vercel/")) return;

  if (request.mode === "navigate") { event.respondWith(networkFirst(request)); return; }
  if (url.pathname.startsWith("/b/")) { event.respondWith(cacheFirst(request, SITE_CACHE)); return; }
  if (/^\/(img|fonts|icons)\//.test(url.pathname)) { event.respondWith(staleWhileRevalidate(request, SITE_CACHE)); return; }
  event.respondWith(networkFirst(request));
});
