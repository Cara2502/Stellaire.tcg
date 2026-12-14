// ============================================================
// Stellaire TCG — L'emballage d'un booster (repris de Kirameki)
// Une bande dentelée en haut (celle qu'on déchire), l'illustration
// façon page de manga (trois cases en biais, un Pokémon en grand dans
// chacune, le héros au milieu devant les deux autres, lignes de
// vitesse et trame), la bande de papier crème (l'« obi ») avec le
// kanji et le nom, et le sceau rouge 星 au bout.
// L'illustration est un petit dessin SVG : les images des Pokémon
// restent chargées depuis PokeAPI, rien n'est copié dans le dépôt.
// Le même emballage sert partout : page Boosters, boutique, ouverture.
// ============================================================
import { html, raw } from "../core/dom.js";
import { packInfo } from "../game/packs.js";
import { artUrl } from "../data/dex.js";
import { TYPES_BY_ID } from "../data/names.js";
import { typeColor } from "../data/rarity.js";

// Les trois Pokémon imprimés sur chaque booster : [gauche, milieu, droite]
const TYPE_ART = {
  "Plante": [254, 3, 470], "Feu": [59, 6, 257], "Eau": [134, 130, 9], "Électrik": [135, 25, 405],
  "Glace": [131, 144, 471], "Combat": [68, 448, 107], "Poison": [24, 34, 110], "Sol": [51, 445, 112],
  "Vol": [142, 18, 398], "Psy": [196, 65, 150], "Insecte": [123, 214, 212], "Roche": [76, 248, 142],
  "Spectre": [92, 94, 609], "Dragon": [373, 149, 384], "Ténèbres": [229, 197, 491], "Acier": [208, 376, 212],
  "Fée": [35, 700, 282], "Normal": [133, 143, 128]
};
// Les trois starters de chaque région, le Feu au milieu
const REGION_ART = [[1, 4, 7], [152, 155, 158], [252, 255, 258], [387, 390, 393], [495, 498, 501], [650, 653, 656], [722, 725, 728], [810, 813, 816], [906, 909, 912]];

function artOf(id) {
  if (!id || id === "standard") return { ids: [9, 25, 6] };
  if (id === "shiny") return { ids: [130, 6, 94], shiny: true };
  if (id === "legend") return { ids: [249, 150, 250] };
  const [kind, value] = id.split(":");
  if (kind === "type") return { ids: TYPE_ART[value] || TYPE_ART.Normal };
  const [a, b, c] = REGION_ART[(Number(value) || 1) - 1] || REGION_ART[0];
  return { ids: [a, b, c] };
}

// L'illustration est dessinée sur une grille de 600 × 900 (celle de Kirameki).
// Les cases s'arrêtent derrière l'obi ; en dessous, l'emballage est uni.
// img : où poser l'image du Pokémon (x, y, taille) pour qu'il remplisse sa case
const PANELS = [
  { pts: "-12,44 252,44 187,693 -12,693", img: [-150, 170, 480], dim: 0.32 },   // gauche, derrière
  { pts: "415,74 612,74 612,693 352,693", img: [262, 190, 470], dim: 0.32 },    // droite, derrière
  { pts: "220,-12 532,-12 392,697 80,697", img: [44, 104, 524], dim: 0 }         // milieu, le héros
];
// Lignes de vitesse autour du point (0, 0), posées ensuite au centre de chaque case
const SPEED = (() => {
  let d = "";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 + (i % 3) * 0.013;
    const r0 = 120 + (i % 5) * 24;
    const w = 0.012 + (i % 4) * 0.006;
    const p = (r, da) => `${(r * Math.cos(a + da)).toFixed(1)},${(r * Math.sin(a + da)).toFixed(1)}`;
    d += `M${p(r0, 0)}L${p(800, -w)}L${p(800, w)}Z`;
  }
  return d;
})();
let uid = 0;

function artSVG(ids, shiny) {
  const u = `pk${++uid}`;
  // Ordre des cases : gauche, droite, puis le héros (dessiné en dernier, devant)
  const order = [ids[0], ids[2], ids[1]];
  const panels = PANELS.map((p, k) => {
    const id = order[k];
    const tint = typeColor((TYPES_BY_ID[id - 1] || ["Normal"])[0]);
    const [x, y, size] = p.img;
    const [cx, cy] = [x + size / 2, y + size * 0.42];
    return `
      <clipPath id="${u}c${k}"><polygon points="${p.pts}"/></clipPath>
      ${k === 2 ? `<polygon points="${p.pts}" transform="translate(9 14)" fill="#000" opacity="0.5"/>` : ""}
      <g clip-path="url(#${u}c${k})">
        <rect width="600" height="900" fill="${tint}"/>
        <rect width="600" height="900" fill="url(#${u}g)"/>
        <rect width="600" height="900" fill="url(#${u}d)" opacity="0.22"/>
        <path d="${SPEED}" transform="translate(${cx} ${cy})" fill="#f3eadc" opacity="0.3"/>
        <image href="${artUrl(id, shiny)}" x="${x}" y="${y}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>
        ${p.dim ? `<rect width="600" height="900" fill="#0f0d10" opacity="${p.dim}"/>` : ""}
      </g>
      <polygon points="${p.pts}" fill="none" stroke="#15100f" stroke-width="${k === 2 ? 13 : 10.5}" stroke-linejoin="miter"/>
      <polygon points="${p.pts}" fill="none" stroke="#f3eadc" stroke-width="${k === 2 ? 7.5 : 5.5}" stroke-linejoin="miter"/>`;
  }).join("");
  return raw(`<svg class="pack-svg" viewBox="0 0 600 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="${u}g" cx="0.5" cy="0.32" r="0.7"><stop offset="0" stop-color="#fff" stop-opacity="0.45"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></radialGradient>
      <pattern id="${u}d" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4" cy="4" r="1.6" fill="#0f0d10"/></pattern>
    </defs>
    ${panels}
  </svg>`);
}

// Options :
//   still   aucune animation (plusieurs boosters à l'écran)
//   line    phrase imprimée sous la bande (sinon la description du booster)
//   badge   pastille crème en haut (« ×3 », « Gratuit »…)
export function packHTML(id, options = {}) {
  const info = packInfo(id);
  const { ids, shiny } = artOf(id);
  const name = info.short;
  return html`<div class="pack${options.still ? " is-still" : ""}" style="--c:${info.color}" data-pack-art="${info.id}">
    <div class="pack-body">
      <div class="pack-art">${artSVG(ids, shiny)}</div>
      ${options.badge ? html`<span class="pack-badge">${options.badge}</span>` : ""}
      <div class="pack-label">
        <span class="pack-kanji" aria-hidden="true">${info.kanji}</span>
        <span class="pack-name"${name.length > 9 ? raw(" data-long") : ""}>${name}</span>
      </div>
      <p class="pack-line">${options.line ?? info.desc}</p>
      <i class="pack-seam"></i>
      <i class="pack-gloss"></i>
      <i class="pack-foil"></i>
    </div>
    <div class="pack-strip"><i class="pack-tear"></i></div>
  </div>`;
}

// L'emballage suit le doigt (ordinateur) : il s'incline et la lumière glisse dessus
export function attachPackTilt(node) {
  if (!node) return () => {};
  const move = e => {
    if (e.pointerType === "touch") return;
    const r = node.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    node.style.setProperty("--mx", x.toFixed(3));
    node.style.setProperty("--my", y.toFixed(3));
    node.style.setProperty("--tx", `${((0.5 - y) * 14).toFixed(2)}deg`);
    node.style.setProperty("--ty", `${((x - 0.5) * 18).toFixed(2)}deg`);
    node.dataset.hover = "";
  };
  const leave = () => {
    node.style.setProperty("--tx", "0deg");
    node.style.setProperty("--ty", "0deg");
    delete node.dataset.hover;
  };
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerleave", leave);
  return () => {
    node.removeEventListener("pointermove", move);
    node.removeEventListener("pointerleave", leave);
  };
}
