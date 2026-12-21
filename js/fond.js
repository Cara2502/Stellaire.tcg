// ============================================================
// Stellaire TCG — Fond de l'appli : le classeur géant
// Derrière tout le site, un immense classeur penché qui défile lentement : des
// emplacements de cartes à coins coupés. Les Pokémon qu'on possède sont bordés de la
// couleur de leur rareté (or pour les Légendaires et Mythiques) ; ceux qui manquent
// sont des emplacements vides avec leur ombre et leur numéro.
// Fluidité : tout est dessiné UNE fois dans une image (canvas), posée deux fois l'une
// sous l'autre ; ensuite seule cette image glisse (transform), sans rien redessiner.
// CSS : « Fond » dans css/ecrin.css
// ============================================================

const FOND_ANGLE = 14;      // inclinaison, en degrés
const FOND_SPEED = 16;      // pixels par seconde
const fond = { ids: [], owned: null, pics: new Map(), w: 0, h: 0, run: 0 };

function fondOwned() {
  const owned = new Set();
  try { for (const key of Object.keys(state.collection || {})) owned.add(Number(key.split("_")[0])); } catch (e) { /* rien */ }
  return owned;
}

const fondShuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Les Pokémon du classeur : un peu moins de la moitié parmi ceux qu'on a, le reste au hasard
function fondIds(n, owned) {
  const ids = fondShuffle(Array.from(owned).filter(id => id >= 1 && id <= TOTAL_DEX)).slice(0, Math.round(n * 0.45));
  const used = new Set(ids);
  while (ids.length < n) {
    const id = 1 + Math.floor(Math.random() * TOTAL_DEX);
    if (used.has(id)) continue;
    used.add(id);
    ids.push(id);
  }
  return fondShuffle(ids);
}

const fondIsStar = id => { const r = DEX[id - 1].normalRarity; return r === "Légendaire" || r === "Mythique"; };
const fondRarityColor = id => (typeof REVEAL_COLORS !== "undefined" && REVEAL_COLORS[DEX[id - 1].normalRarity]) || "#c9a45c";

function fondLoad(id) {
  if (fond.pics.has(id)) return Promise.resolve();
  return new Promise(res => {
    const img = new Image();
    img.decoding = "async";
    img.fetchPriority = "low";
    img.onload = () => { fond.pics.set(id, img); res(); };
    img.onerror = () => res();
    img.src = getSpriteThumbUrl(id, false, 140);
  });
}

// Taille du classeur : assez grand pour couvrir l'écran une fois penché
function fondGeometry() {
  const W = window.innerWidth, H = window.innerHeight + 90; // marge : la barre de Safari qui se replie
  const a = FOND_ANGLE * Math.PI / 180;
  const needW = W * Math.cos(a) + H * Math.sin(a), needH = W * Math.sin(a) + H * Math.cos(a);
  const big = Math.max(W, H);
  const cw = Math.round(big * 0.112), gap = Math.round(big * 0.011), ch = Math.round(cw * 1.4);
  const cols = Math.ceil(needW / (cw + gap)), rows = Math.ceil(needH / (ch + gap));
  return { cw, ch, gap, cols, rows, w: cols * (cw + gap), h: rows * (ch + gap) };
}

// Une case du classeur, à coins coupés
function fondSlotPath(c, x, y, w, h) {
  c.beginPath();
  c.moveTo(x + w * 0.09, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h * 0.93); c.lineTo(x + w * 0.91, y + h);
  c.lineTo(x, y + h); c.lineTo(x, y + h * 0.07);
  c.closePath();
}

function fondDraw(cv, g) {
  const scale = Math.min(1.5, window.devicePixelRatio || 1);
  cv.width = Math.round(g.w * scale); cv.height = Math.round(g.h * scale);
  const c = cv.getContext("2d", { alpha: false });
  c.scale(cv.width / g.w, cv.height / g.h);
  c.fillStyle = "#0a0b12";
  c.fillRect(0, 0, g.w, g.h);
  // Petite toile pour changer un Pokémon en ombre
  const sh = document.createElement("canvas"), s = Math.round(g.cw * 0.82 * scale);
  sh.width = sh.height = s;
  const sc = sh.getContext("2d");
  const pad = Math.max(1, g.cw * 0.012);
  fond.ids.forEach((id, k) => {
    const x = (k % g.cols) * (g.cw + g.gap), y = Math.floor(k / g.cols) * (g.ch + g.gap), w = g.cw, h = g.ch;
    const own = fond.owned.has(id), star = own && fondIsStar(id), rc = fondRarityColor(id);
    // Le cadre
    c.globalAlpha = star ? 0.62 : own ? 0.3 : 0.05;
    if (star) {
      const gold = c.createLinearGradient(x, y, x + w, y + h);
      gold.addColorStop(0, "#fff1c4"); gold.addColorStop(0.45, "#e2a93f"); gold.addColorStop(1, "#8a5a14");
      c.fillStyle = gold;
    } else c.fillStyle = own ? rc : "#ffffff";
    fondSlotPath(c, x, y, w, h); c.fill();
    // L'intérieur
    c.globalAlpha = 1;
    c.fillStyle = "#0a0b13";
    fondSlotPath(c, x + pad, y + pad, w - 2 * pad, h - 2 * pad); c.fill();
    if (own) {
      const lg = c.createLinearGradient(x, y, x + w * 0.4, y + h * 0.75);
      lg.addColorStop(0, rc); lg.addColorStop(1, "rgba(10,11,19,0)");
      c.globalAlpha = 0.14; c.fillStyle = lg; c.fill();
    }
    // Le Pokémon
    const pic = fond.pics.get(id), pw = w * 0.82, px = x + (w - pw) / 2, py = y + (h - pw) / 2;
    if (pic) {
      if (own) { c.globalAlpha = star ? 0.36 : 0.25; c.drawImage(pic, px, py, pw, pw); }
      else {
        sc.globalCompositeOperation = "source-over"; sc.clearRect(0, 0, s, s); sc.drawImage(pic, 0, 0, s, s);
        sc.globalCompositeOperation = "source-in"; sc.fillStyle = "#fff"; sc.fillRect(0, 0, s, s);
        c.globalAlpha = 0.045; c.drawImage(sh, px, py, pw, pw);
      }
    }
    if (!own) {
      c.globalAlpha = 0.09; c.fillStyle = "#fff"; c.textAlign = "center";
      c.font = `800 ${Math.round(w * 0.09)}px Gabarito, sans-serif`;
      c.fillText(String(id).padStart(3, "0"), x + w / 2, y + h * 0.93);
    }
  });
  c.globalAlpha = 1;
}

function renderGhostBg() {
  const bg = document.querySelector(".space-bg");
  if (!bg || typeof DEX === "undefined") return;
  const g = fondGeometry(), n = g.cols * g.rows, run = ++fond.run;
  fond.w = window.innerWidth; fond.h = window.innerHeight;
  fond.owned = fondOwned();
  if (fond.ids.length < n) fond.ids = fondIds(n, fond.owned); else fond.ids.length = n;
  const wait = Promise.all(fond.ids.map(fondLoad));
  Promise.race([wait, new Promise(r => setTimeout(r, 6000))]).then(() => {
    if (run !== fond.run) return;
    const layer = document.createElement("div");
    layer.className = "fd-layer";
    layer.setAttribute("aria-hidden", "true"); // décor : rien à lire pour un lecteur d'écran
    layer.innerHTML = '<div class="fd-wall"><div class="fd-track"><canvas></canvas><canvas></canvas></div></div><div class="fd-veil"></div>';
    const wall = layer.firstChild, [a, b] = layer.querySelectorAll("canvas");
    wall.style.cssText = `width:${g.w}px;height:${g.h}px;margin:${-g.h / 2}px 0 0 ${-g.w / 2}px`;
    wall.firstChild.style.animationDuration = `${Math.round(g.h / FOND_SPEED)}s`;
    fondDraw(a, g);
    b.width = a.width; b.height = a.height;
    b.getContext("2d", { alpha: false }).drawImage(a, 0, 0);
    const old = bg.querySelectorAll(".fd-layer");
    bg.appendChild(layer);
    requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add("on")));
    setTimeout(() => old.forEach(o => o.remove()), 900);
  });
}

// Après une ouverture : si un Pokémon du fond vient d'être obtenu, sa case prend sa couleur
function fondRefresh() {
  if (!fond.owned) return;
  const now = fondOwned();
  if (!fond.ids.some(id => now.has(id) !== fond.owned.has(id))) return;
  fond.owned = now;
  const cvs = document.querySelectorAll(".fd-layer.on canvas");
  if (cvs.length !== 2) return;
  fondDraw(cvs[0], fondGeometry());
  cvs[1].getContext("2d", { alpha: false }).drawImage(cvs[0], 0, 0);
}

let fondResizeT = 0;
window.addEventListener("resize", () => {
  // La barre de Safari qui se replie ne compte pas : seulement un vrai changement de taille
  if (Math.abs(window.innerWidth - fond.w) < 2 && Math.abs(window.innerHeight - fond.h) < 160) return;
  clearTimeout(fondResizeT);
  fondResizeT = setTimeout(renderGhostBg, 400);
});

// Une fois la page prête (et la sauvegarde lue), sans retarder l'affichage
if (document.readyState === "complete") setTimeout(renderGhostBg, 300);
else window.addEventListener("load", () => setTimeout(renderGhostBg, 300), { once: true });
