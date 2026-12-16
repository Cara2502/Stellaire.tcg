// ============================================================
// Stellaire TCG — Tampon de version des fichiers (lancé par Vercel)
//
// Vercel lance ce script à chaque mise en ligne (voir vercel.json,
// « buildCommand »). Il ajoute « ?v=<empreinte> » derrière chaque fichier
// JS/CSS dans index.html et sw.js. L'empreinte change dès que le fichier
// change : les téléphones gardent donc les fichiers en mémoire (aucune
// requête au serveur) jusqu'à la prochaine vraie modification.
//
// Le site prêt à publier est copié dans « public/ » (c'est ce dossier que
// Vercel met en ligne). Les fichiers de travail (outils, supabase, notes .md…)
// ne sont donc plus publiés. Rien à faire à la main : le dépôt GitHub garde
// les liens sans « ?v= ».
//
// Dans public/ seulement, chaque fichier js/*.js et css/*.css est aussi compacté
// (esbuild : espaces et commentaires retirés, noms internes raccourcis). Un fichier
// reste un fichier (pas de regroupement) et les noms partagés entre les scripts
// (fonctions, constantes du niveau principal) ne changent jamais. Les fichiers de
// js/ et css/ du dépôt restent lisibles. Sans esbuild (npm install pas lancé),
// le site est publié tel quel, sans compactage.
// Test en local : npm install, puis node outils/versionner.mjs (crée public/, ignoré par git)
// ============================================================
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync, mkdirSync, cpSync } from "node:fs";

// 1) Copie du site dans public/ (tout sauf les fichiers de travail)
const PAS_PUBLIE = new Set([".git", ".github", ".gitignore", ".vercel", ".claude", "outils", "supabase", "public", "node_modules", "vercel.json", "package.json", "package-lock.json"]);
rmSync("public", { recursive: true, force: true });
mkdirSync("public");
for (const nom of readdirSync(".")) {
  if (PAS_PUBLIE.has(nom) || nom.endsWith(".md")) continue;
  cpSync(nom, "public/" + nom, { recursive: true });
}
process.chdir("public");

// 2) Compactage de chaque fichier JS et CSS (avant le calcul des empreintes)
let esbuild = null;
try {
  esbuild = await import("esbuild");
} catch (e) {
  console.warn("esbuild absent (lancer « npm install ») : fichiers publiés sans compactage.");
}
if (esbuild) {
  let avant = 0, apres = 0, n = 0;
  for (const dossier of ["js", "css"]) {
    for (const nom of readdirSync(dossier)) {
      const ext = nom.endsWith(".js") ? "js" : nom.endsWith(".css") ? "css" : null;
      if (!ext) continue;
      const chemin = `${dossier}/${nom}`;
      const code = readFileSync(chemin, "utf8");
      // Script classique (pas de « format ») : esbuild garde tels quels les noms du
      // niveau principal, que les autres fichiers et index.html utilisent.
      let compact = code;
      try {
        compact = esbuild.transformSync(code, {
          loader: ext,
          minify: true,
          charset: "utf8",
          legalComments: "none",
          sourcefile: chemin,
          logLevel: "silent"
        }).code;
        n++;
      } catch (e) {
        // Fichier qu'esbuild ne sait pas lire : publié tel quel plutôt que cassé
        console.warn(`${chemin} publié sans compactage : ${e.message.split("\n")[0]}`);
      }
      writeFileSync(chemin, compact);
      avant += Buffer.byteLength(code);
      apres += Buffer.byteLength(compact);
    }
  }
  console.log(`Compactage : ${n} fichiers JS/CSS, ${Math.round(avant / 1024)} Ko → ${Math.round(apres / 1024)} Ko.`);
}

const empreinte = chemin => createHash("sha1").update(readFileSync(chemin)).digest("hex").slice(0, 10);
let total = 0;
// avant = ce qui précède le lien (gardé tel quel), puis js/… ou css/… (+ ancien ?v= éventuel)
const versionner = (texte, avant) => texte.replace(
  new RegExp(`(${avant})((?:js|css)/[\\w.-]+\\.(?:js|css))(?:\\?v=\\w+)?`, "g"),
  (tout, debut, chemin) => {
    if (!existsSync(chemin)) return tout;
    total++;
    return `${debut}${chemin}?v=${empreinte(chemin)}`;
  });

// 3) index.html : src="js/…" et href="css/…"
let html = readFileSync("index.html", "utf8");
html = versionner(html, '(?:src|href)="');
writeFileSync("index.html", html);

// 4) sw.js : liste des fichiers copiés à l'installation ("/js/…")
let sw = readFileSync("sw.js", "utf8");
sw = versionner(sw, '"/');
// Le service worker change dès qu'un fichier change : la mise à jour arrive tout de suite
sw = sw.replace(/const BUILD = "[^"]*";/, `const BUILD = "${empreinte("index.html")}";`);
// Images de l'interface (petites) copiées en avance par le service worker. Pas les Full Art ni
// les Méga (trop lourdes) : elles sont gardées au fur et à mesure qu'on les voit.
const imagesUi = [];
for (const dossier of ["arene", "bannieres", "boosters", "icones", "jouer", "lieux", "minijeux"]) {
  if (!existsSync(`img/${dossier}`)) continue;
  for (const nom of readdirSync(`img/${dossier}`)) {
    if (/\.(webp|png|jpe?g|svg)$/i.test(nom)) imagesUi.push(`/img/${dossier}/${nom}`);
  }
}
sw = sw.replace(/const UI_IMAGES = \[\];/, `const UI_IMAGES = ${JSON.stringify(imagesUi)};`);
writeFileSync("sw.js", sw);
console.log(`${imagesUi.length} images de l'interface copiées en avance.`);

console.log(`Tampon de version ajouté à ${total} liens.`);
