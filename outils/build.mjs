// ============================================================
// Stellaire TCG — Préparation du site pour la mise en ligne (lancé par Vercel)
//
// Vercel lance ce script à chaque mise en ligne (voir vercel.json,
// « buildCommand »). Il fabrique le dossier « public/ », qui est le site publié :
//
//  1. Seuls les fichiers du jeu sont copiés (pas les outils, ni supabase/, ni les notes).
//  2. Le code (app/) et le style (styles/) sont rangés dans public/b/<empreinte>/.
//     L'empreinte change dès qu'un seul fichier change : les téléphones gardent
//     donc tout en mémoire sans rien redemander, jusqu'à la prochaine mise en ligne.
//  3. index.html et sw.js sont mis à jour pour pointer vers ce dossier.
//
// Rien à faire à la main. Test en local : node outils/build.mjs
// (crée public/, ignoré par git).
// ============================================================
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync, cpSync, statSync } from "node:fs";
import { join } from "node:path";

const PUBLISHED = ["index.html", "sw.js", "manifest.webmanifest", "favicon.svg", "apple-touch-icon.png", "fonts", "icons", "img"];
const CODE = ["app", "styles"];

// Tous les fichiers d'un dossier (chemins relatifs, triés)
function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path));
    else if (!name.startsWith(".")) out.push(path);
  }
  return out;
}

// 1) L'empreinte du code
const hash = createHash("sha1");
const codeFiles = CODE.flatMap(listFiles);
for (const file of codeFiles) hash.update(file).update(readFileSync(file));
const build = hash.digest("hex").slice(0, 10);

// 2) La copie
rmSync("public", { recursive: true, force: true });
mkdirSync(`public/b/${build}`, { recursive: true });
for (const name of PUBLISHED) cpSync(name, `public/${name}`, { recursive: true });
for (const name of CODE) cpSync(name, `public/b/${build}/${name}`, { recursive: true });

// 3) index.html : app/… et styles/… deviennent /b/<empreinte>/app/… et /b/<empreinte>/styles/…
let page = readFileSync("public/index.html", "utf8");
let links = 0;
page = page.replace(/((?:src|href)=")((?:app|styles)\/)/g, (all, attr, dir) => { links++; return `${attr}/b/${build}/${dir}`; });
writeFileSync("public/index.html", page);

// 4) sw.js : numéro de version + liste des fichiers gardés pour jouer hors ligne
let sw = readFileSync("public/sw.js", "utf8");
const precache = codeFiles.map(file => `/b/${build}/${file.split("\\").join("/")}`);
sw = sw.replace(/const BUILD = "[^"]*";/, `const BUILD = "${build}";`)
  .replace(/const PRECACHE = \[\];/, `const PRECACHE = ${JSON.stringify(precache)};`);
if (!sw.includes(`const BUILD = "${build}"`) || !sw.includes(precache[0])) throw new Error("sw.js : version non remplacée");
writeFileSync("public/sw.js", sw);

console.log(`Site prêt : version ${build}, ${codeFiles.length} fichiers de code, ${links} liens mis à jour.`);
