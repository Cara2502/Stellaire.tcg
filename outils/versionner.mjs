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
// Test en local : node outils/versionner.mjs (crée public/, ignoré par git)
// ============================================================
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync, mkdirSync, cpSync } from "node:fs";

// 1) Copie du site dans public/ (tout sauf les fichiers de travail)
const PAS_PUBLIE = new Set([".git", ".github", ".gitignore", ".vercel", "outils", "supabase", "public", "node_modules", "vercel.json"]);
rmSync("public", { recursive: true, force: true });
mkdirSync("public");
for (const nom of readdirSync(".")) {
  if (PAS_PUBLIE.has(nom) || nom.endsWith(".md")) continue;
  cpSync(nom, "public/" + nom, { recursive: true });
}
process.chdir("public");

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

// 2) index.html : src="js/…" et href="css/…"
let html = readFileSync("index.html", "utf8");
html = versionner(html, '(?:src|href)="');
writeFileSync("index.html", html);

// 3) sw.js : liste des fichiers copiés à l'installation ("/js/…")
let sw = readFileSync("sw.js", "utf8");
sw = versionner(sw, '"/');
// Le service worker change dès qu'un fichier change : la mise à jour arrive tout de suite
sw = sw.replace(/const BUILD = "[^"]*";/, `const BUILD = "${empreinte("index.html")}";`);
writeFileSync("sw.js", sw);

console.log(`Tampon de version ajouté à ${total} liens.`);
