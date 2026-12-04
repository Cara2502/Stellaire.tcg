// ============================================================
// Stellaire TCG — Tampon de version des fichiers (lancé par Vercel)
//
// Vercel lance ce script à chaque mise en ligne (voir vercel.json,
// « buildCommand »). Il ajoute « ?v=<empreinte> » derrière chaque fichier
// JS/CSS dans index.html et sw.js. L'empreinte change dès que le fichier
// change : les téléphones gardent donc les fichiers en mémoire (aucune
// requête au serveur) jusqu'à la prochaine vraie modification.
//
// Rien à faire à la main : le dépôt GitHub garde les liens sans « ?v= ».
// Test en local : node outils/versionner.mjs (puis git checkout index.html sw.js)
// ============================================================
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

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

// index.html : src="js/…" et href="css/…"
let html = readFileSync("index.html", "utf8");
html = versionner(html, '(?:src|href)="');
writeFileSync("index.html", html);

// sw.js : liste des fichiers copiés à l'installation ("/js/…")
let sw = readFileSync("sw.js", "utf8");
sw = versionner(sw, '"/');
// Le service worker change dès qu'un fichier change : la mise à jour arrive tout de suite
sw = sw.replace(/const BUILD = "[^"]*";/, `const BUILD = "${empreinte("index.html")}";`);
writeFileSync("sw.js", sw);

console.log(`Tampon de version ajouté à ${total} liens.`);
