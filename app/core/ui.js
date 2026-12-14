// ============================================================
// Stellaire TCG — Composants d'interface
// Messages, fenêtres, écrans pleins, onglets. Toutes les fenêtres
// passent par une seule pile : « Retour » (téléphone) et « Échap »
// ferment toujours celle du dessus.
// ============================================================
import { html, raw, render, el, icon, on } from "./dom.js";

// ---------- Messages ----------
let toastBox = null;
// kind : "" | "good" | "bad"
export function toast(message, kind = "") {
  if (!toastBox) {
    toastBox = el(html`<div class="toasts" role="status" aria-live="polite"></div>`);
    document.body.append(toastBox);
  }
  // Même message déjà affiché : on ne l'empile pas
  for (const t of toastBox.children) if (t.textContent === message && !t.classList.contains("out")) return;
  while (toastBox.children.length >= 3) toastBox.firstElementChild.remove();
  const node = el(html`<div class="toast ${kind}">${message}</div>`);
  toastBox.append(node);
  setTimeout(() => {
    node.classList.add("out");
    setTimeout(() => node.remove(), 260);
  }, 2600 + Math.min(2000, String(message).length * 25));
}

// ---------- Pile des fenêtres ----------
const layers = [];

function removeLayer(layer, result) {
  const i = layers.indexOf(layer);
  if (i === -1) return;
  layers.splice(i, 1);
  layer.node.classList.add("closing");
  setTimeout(() => layer.node.remove(), 190);
  if (!layers.length) document.documentElement.style.overflow = "";
  if (layer.restoreFocus && layer.restoreFocus.isConnected) layer.restoreFocus.focus({ preventScroll: true });
  if (layer.onClose) layer.onClose(result);
}

function closeLayer(layer, result) {
  if (!layers.includes(layer)) return;
  if (layer.canClose && layer.canClose() === false) return;
  removeLayer(layer, result);
  // On retire aussi son entrée dans l'historique : le « popstate » qui suit ne ferme rien
  // de plus, car il ne reste déjà plus que les fenêtres que cette entrée compte
  history.back();
}

// Retour du téléphone : on ferme les fenêtres en trop, du haut vers le bas
addEventListener("popstate", () => {
  const keep = (history.state && history.state.layers) || 0;
  while (layers.length > keep) {
    const top = layers[layers.length - 1];
    if (top.canClose && top.canClose() === false) {
      // Fenêtre qu'on ne peut pas quitter maintenant : on remet son entrée
      history.pushState({ layers: layers.length }, "");
      return;
    }
    removeLayer(top);
  }
});

addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const top = layers[layers.length - 1];
  if (top) { e.preventDefault(); closeLayer(top); }
});

function pushLayer(node, options) {
  const layer = {
    node,
    onClose: options.onClose,
    canClose: options.canClose,
    restoreFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null
  };
  layers.push(layer);
  history.pushState({ layers: layers.length }, "");
  document.documentElement.style.overflow = "hidden";
  document.body.append(node);
  layer.close = result => closeLayer(layer, result);
  return layer;
}

export const hasOpenLayer = () => layers.length > 0;
export function closeAllLayers() {
  while (layers.length) {
    const top = layers[layers.length - 1];
    top.canClose = null;
    closeLayer(top);
  }
}

// ---------- Fenêtre ----------
// openSheet({ title, body, foot, className, onClose }) → { node, body, close(result), setTitle(text) }
export function openSheet(options = {}) {
  const node = el(html`
    <div class="sheet-layer">
      <section class="sheet ${options.className || ""}" role="dialog" aria-modal="true" aria-label="${options.title || "Fenêtre"}">
        <header class="sheet-head">
          <h2>${options.title || ""}</h2>
          <button class="sheet-close" type="button" aria-label="Fermer">${icon("close")}</button>
        </header>
        <div class="sheet-body"></div>
      </section>
    </div>`);
  const body = node.querySelector(".sheet-body");
  if (options.body instanceof Node) body.append(options.body);
  else if (options.body) render(body, options.body);
  if (options.foot) {
    const foot = el(html`<footer class="sheet-foot"></footer>`);
    render(foot, options.foot);
    node.querySelector(".sheet").append(foot);
  }
  const layer = pushLayer(node, options);
  node.addEventListener("pointerdown", e => { if (e.target === node) layer.close(); });
  node.querySelector(".sheet-close").addEventListener("click", () => layer.close());
  return {
    node,
    body,
    close: layer.close,
    setTitle(text) { node.querySelector(".sheet-head h2").textContent = text; }
  };
}

// ---------- Question ----------
// confirmDialog({ title, text, ok, cancel, danger }) → Promise<boolean>
export function confirmDialog(options) {
  return new Promise(resolve => {
    const node = el(html`
      <div class="sheet-layer">
        <section class="sheet dialog" role="alertdialog" aria-modal="true" aria-label="${options.title}">
          <div class="sheet-body"><h2>${options.title}</h2><p>${options.text || ""}</p></div>
          <footer class="sheet-foot">
            ${options.cancel === false ? "" : html`<button class="btn" type="button" data-act="no">${options.cancel || "Annuler"}</button>`}
            <button class="btn ${options.danger ? "btn-danger" : "btn-gold"}" type="button" data-act="yes">${options.ok || "Confirmer"}</button>
          </footer>
        </section>
      </div>`);
    const layer = pushLayer(node, { onClose: result => resolve(result === true) });
    on(node, "click", "[data-act]", (e, btn) => layer.close(btn.dataset.act === "yes"));
    node.addEventListener("pointerdown", e => { if (e.target === node) layer.close(false); });
    node.querySelector('[data-act="yes"]').focus({ preventScroll: true });
  });
}
export const alertDialog = (title, text, ok = "D'accord") => confirmDialog({ title, text, ok, cancel: false });

// ---------- Écran plein (ouverture de booster, mini-jeu, combat) ----------
// openStage({ className, canClose, onClose }) → { node, close }
export function openStage(options = {}) {
  const node = el(html`<div class="stage ${options.className || ""}" role="dialog" aria-modal="true"></div>`);
  const layer = pushLayer(node, options);
  return { node, close: layer.close };
}

// ---------- Onglets ----------
// tabs = [{ id, label, badge?, small? }] ; renvoie un html`…` ; brancher avec bindSeg()
export function seg(tabs, activeId, attrs = "") {
  const index = Math.max(0, tabs.findIndex(t => t.id === activeId));
  return html`<div class="seg" role="tablist" style="--n:${tabs.length};--i:${index}" ${raw(attrs)}>${tabs.map(t => html`
    <button class="seg-btn ${t.id === activeId ? "active" : ""}" type="button" role="tab" aria-selected="${String(t.id === activeId)}" data-seg="${t.id}">${t.label}${t.small != null ? html`<small>${t.small}</small>` : ""}${t.badge ? html`<b class="badge">${t.badge}</b>` : ""}</button>`)}</div>`;
}
export function setSeg(segEl, id) {
  const buttons = [...segEl.querySelectorAll(".seg-btn")];
  buttons.forEach((b, i) => {
    const active = b.dataset.seg === id;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active);
    if (active) segEl.style.setProperty("--i", i);
  });
}
export function bindSeg(root, selector, onChange) {
  return on(root, "click", `${selector} .seg-btn`, (e, btn) => {
    if (btn.classList.contains("active")) return;
    setSeg(btn.parentElement, btn.dataset.seg);
    onChange(btn.dataset.seg);
  });
}

// ---------- Petits effets ----------
// « +50 » qui s'envole à partir d'un élément
export function flyText(from, text) {
  if (!from || !from.isConnected) return;
  const r = from.getBoundingClientRect();
  const node = el(html`<span class="fly" style="left:${r.left + r.width / 2 - 20}px;top:${r.top - 6}px">${text}</span>`);
  document.body.append(node);
  setTimeout(() => node.remove(), 950);
}
export function bump(node) {
  if (!node) return;
  node.classList.remove("bump");
  void node.offsetWidth;
  node.classList.add("bump");
}

// Bouton occupé pendant une action réseau
export async function busy(button, task) {
  if (!button || button.classList.contains("is-busy")) return undefined;
  button.classList.add("is-busy");
  button.disabled = true;
  try {
    return await task();
  } finally {
    button.classList.remove("is-busy");
    button.disabled = false;
  }
}

// Vibration légère (téléphones qui la gèrent)
export function haptic(pattern = 10) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
}
