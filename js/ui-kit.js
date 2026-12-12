// ============================================================
// Stellaire TCG — Composants d'interface sur mesure
// Remplacent les éléments « natifs » du téléphone (menus déroulants iOS /
// Android, fenêtres de confirmation grises) par nos propres panneaux.
//
//  - enhanceSelect(select) : le <select> reste dans la page (caché) et garde
//    toute la logique du jeu ; on affiche à la place un bouton + un panneau.
//  - askConfirm(message)   : fenêtre de confirmation, renvoie true / false.
// ============================================================

// ---------- Panneau qui monte du bas (« sheet ») ----------
function openSheet({ title, content, onClose }) {
  const backdrop = document.createElement("div");
  backdrop.className = "sheet-backdrop";
  backdrop.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-handle" aria-hidden="true"></div>
      ${title ? `<div class="sheet-title">${escapeHTML(title)}</div>` : ""}
      <div class="sheet-content"></div>
    </div>`;
  backdrop.querySelector(".sheet-content").appendChild(content);
  document.body.appendChild(backdrop);
  document.body.classList.add("no-scroll");
  requestAnimationFrame(() => backdrop.classList.add("open"));

  const close = () => {
    if (!backdrop.isConnected) return;
    backdrop.classList.remove("open");
    document.body.classList.remove("no-scroll");
    setTimeout(() => backdrop.remove(), 220);
    if (onClose) onClose();
  };
  backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
  return close;
}

// ---------- Menus déroulants ----------
function enhanceSelect(select) {
  if (select.dataset.enhanced) return;
  select.dataset.enhanced = "1";
  select.classList.add("native-hidden");

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cselect";
  btn.innerHTML = '<span class="cselect-label"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  select.insertAdjacentElement("afterend", btn);

  const refresh = () => {
    const opt = select.options[select.selectedIndex];
    btn.querySelector(".cselect-label").textContent = opt ? (opt.dataset.short || opt.textContent) : "—";
    btn.classList.toggle("is-set", select.selectedIndex > 0);
  };

  // Le jeu change parfois la valeur par le code (select.value = …) : on garde le bouton à jour
  const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  Object.defineProperty(select, "value", {
    get() { return proto.get.call(this); },
    set(v) { proto.set.call(this, v); refresh(); }
  });
  new MutationObserver(refresh).observe(select, { childList: true });
  select.addEventListener("change", refresh);

  btn.addEventListener("click", () => {
    const list = document.createElement("div");
    list.className = "option-list";
    let close = null;
    Array.from(select.options).forEach((opt, i) => {
      if (opt.hidden) return;
      const item = document.createElement("button");
      item.type = "button";
      item.className = "option-item" + (i === select.selectedIndex ? " selected" : "");
      item.innerHTML = `<span>${escapeHTML(opt.textContent)}</span><span class="option-check" aria-hidden="true">✓</span>`;
      item.addEventListener("click", () => {
        select.value = opt.value;
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
        close();
      });
      list.appendChild(item);
    });
    close = openSheet({ title: select.getAttribute("aria-label") || "Choisir", content: list });
    const selected = list.querySelector(".selected");
    if (selected) setTimeout(() => selected.scrollIntoView({ block: "center" }), 60);
  });

  refresh();
}

function enhanceAllSelects() {
  document.querySelectorAll("select.select-control").forEach(enhanceSelect);
}

// ---------- Confirmation ----------
function askConfirm(message, { confirmLabel = "Confirmer", danger = false } = {}) {
  return new Promise(resolve => {
    const box = document.createElement("div");
    box.className = "confirm-box";
    box.innerHTML = `
      <p class="confirm-text">${escapeHTML(message)}</p>
      <div class="form-stack">
        <button type="button" class="${danger ? "btn-danger" : "btn-primary"} btn-block" data-answer="yes">${escapeHTML(confirmLabel)}</button>
        <button type="button" class="btn-secondary btn-block" data-answer="no">Annuler</button>
      </div>`;
    let answered = false;
    const close = openSheet({ content: box, onClose: () => { if (!answered) resolve(false); } });
    box.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
      answered = true;
      resolve(b.dataset.answer === "yes");
      close();
    }));
  });
}
