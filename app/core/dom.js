// ============================================================
// Stellaire TCG — Aides pour l'affichage
// html`…` fabrique du HTML sûr : tout ce qu'on y insère est échappé,
// sauf un autre html`…`, un raw(…) ou une liste de ceux-ci.
// ============================================================

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ESC[ch]);

class Safe {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

// HTML écrit par le code du jeu (jamais un texte venu d'un joueur ou du réseau)
export const raw = text => new Safe(String(text == null ? "" : text));

function part(value) {
  if (value instanceof Safe) return value.text;
  if (Array.isArray(value)) return value.map(part).join("");
  if (value == null || value === false || value === true) return "";
  return esc(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += part(values[i]) + strings[i + 1];
  return new Safe(out);
}

// Remplace le contenu d'un élément
export function render(el, content) {
  el.innerHTML = part(content);
  return el;
}

// Fabrique un élément à partir d'un html`…` (le premier de la chaîne)
export function el(content) {
  const t = document.createElement("template");
  t.innerHTML = part(content).trim();
  return t.content.firstElementChild;
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

// Un seul écouteur sur le parent pour tous les enfants qui correspondent au sélecteur.
// Renvoie la fonction qui retire l'écouteur.
export function on(root, type, selector, handler, options) {
  const listener = selector
    ? event => {
        const target = event.target.closest ? event.target.closest(selector) : null;
        if (target && root.contains(target)) handler(event, target);
      }
    : handler;
  root.addEventListener(type, listener, options);
  return () => root.removeEventListener(type, listener, options);
}

// 12 345 → « 12 345 »
const NUMBER = new Intl.NumberFormat("fr-FR");
export const fmt = n => NUMBER.format(Number(n) || 0).replace(/[  ]/g, " ");
export const plural = (n, one, many) => `${fmt(n)} ${n > 1 ? (many || one + "s") : one}`;

// Icônes au trait (viewBox 24) : un seul jeu pour tout le site
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 8.5V20a1 1 0 0 0 1 1H10v-6h4v6h3.5a1 1 0 0 0 1-1V8.5"/>',
  pack: '<path d="M6 3h12l-1 2 1 2v12l-1 2H7l-1-2V7l1-2z"/><path d="m12 8.5 1.2 2.6 2.8.3-2.1 1.9.6 2.8L12 14.7l-2.5 1.4.6-2.8L8 11.4l2.8-.3z"/>',
  binder: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v16H7.5A2.5 2.5 0 0 0 5 20.5z"/><path d="M5 20.5A1.5 1.5 0 0 0 6.5 22H20"/><path d="M9 7h7"/>',
  play: '<rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="18" cy="14" r="1"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  gift: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v7.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V12M12 8v13M12 8c-1.5-4-6-4-5.500-1.500C7 8 9.500 8 12 8zm0 0c1.500-4 6-4 5.500-1.500C17 8 14.500 8 12 8z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.200-4.200"/>',
  filter: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  clock: '<circle cx="12" cy="13" r="7.500"/><path d="M12 9v4l2.500 2M9.500 2.500h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>',
  star: '<path d="M12 1.500c.5 4.900 2.600 8.200 9.500 10.500-6.900 2.300-9 5.600-9.500 10.500-.5-4.900-2.600-8.200-9.500-10.500C9.400 9.700 11.500 6.400 12 1.500z"/>',
  sound: '<path d="M4 9.500h3l5-4v13l-5-4H4zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500h3l5-4v13l-5-4H4zM16 9.500l5 5M21 9.500l-5 5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  swap: '<path d="M4 8h14l-3.500-3.500M20 16H6l3.500 3.500"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.500a3.500 3.500 0 0 0 3.500 4M16 6h3.500a3.500 3.500 0 0 1-3.500 4M12 13v4M8.500 20.500h7M10 17h4v3.500h-4z"/>',
  bolt: '<path d="M13 2 5 14h6l-1 8 9-12h-6z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4"/>',
  logout: '<path d="M10 4H6a1.500 1.500 0 0 0-1.500 1.500v13A1.500 1.500 0 0 0 6 20h4M15 8l4 4-4 4M19 12H9"/>'
};
export const icon = (name, cls = "") =>
  raw(`<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`);
