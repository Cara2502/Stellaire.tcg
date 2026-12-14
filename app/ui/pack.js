// ============================================================
// Stellaire TCG — L'emballage d'un booster (repris de Kirameki)
// Tout en CSS : une bande dentelée en haut (celle qu'on déchire),
// l'illustration (trois Pokémon du booster devant un soleil de sa
// couleur, au-dessus de la mer), la bande de papier crème (l'« obi »)
// avec le kanji et le nom, et le sceau rouge 星 au bout.
// Le même emballage sert partout : page Boosters, boutique, ouverture.
// ============================================================
import { html } from "../core/dom.js";
import { packInfo } from "../game/packs.js";
import { artUrl } from "../data/dex.js";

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

// Options :
//   still   aucune animation (plusieurs boosters à l'écran)
//   eager   images chargées tout de suite
//   line    phrase imprimée sous la bande (sinon la description du booster)
//   badge   pastille crème en haut (« ×3 », « Gratuit »…)
export function packHTML(id, options = {}) {
  const info = packInfo(id);
  const { ids, shiny } = artOf(id);
  const load = options.eager ? "eager" : "lazy";
  const name = info.short;
  return html`<div class="pack${options.still ? " is-still" : ""}" style="--c:${info.color}" data-pack-art="${info.id}">
    <div class="pack-body">
      <div class="pack-art" aria-hidden="true">
        <i class="pack-sun"></i>
        <i class="pack-sea"></i>
        ${ids.map((n, i) => html`<img class="pack-mon p${i}" src="${artUrl(n, shiny)}" alt="" width="475" height="475" loading="${load}" decoding="async" draggable="false">`)}
      </div>
      ${options.badge ? html`<span class="pack-badge">${options.badge}</span>` : ""}
      <div class="pack-label">
        <span class="pack-kanji" aria-hidden="true">${info.kanji}</span>
        <span class="pack-name"${name.length > 9 ? ' data-long' : ""}>${name}</span>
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
