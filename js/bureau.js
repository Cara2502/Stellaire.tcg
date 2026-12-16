// ============================================================
// Stellaire TCG — l'interface sur ordinateur (≥ 1024 px), avec css/bureau.css
// Pas de barre du haut : tout est dans le menu de gauche. En haut, ta carte de
// dresseur ; en bas, tes pièces, tes boosters, les cadeaux et ton compte.
// Les mêmes boutons que sur téléphone sont DÉPLACÉS (pas copiés) : leurs
// identifiants et leurs actions restent les mêmes. Retour en arrière si
// la fenêtre redevient étroite.
// ============================================================

const DESK = matchMedia("(min-width: 1024px)");

(function deskShell() {
  const side = document.querySelector(".sidebar");
  const card = document.getElementById("trainerCard");
  const right = document.querySelector(".appbar-right");
  if (!side || !card || !right) return;
  const cardHome = card.parentElement;
  const rightHome = right.parentElement;

  const me = document.createElement("div");
  me.className = "side-me";
  const foot = document.createElement("div");
  foot.className = "side-wallet";

  const place = () => {
    if (DESK.matches) {
      if (!me.isConnected) side.insertBefore(me, side.querySelector(".side-nav"));
      if (!foot.isConnected) side.appendChild(foot);
      me.appendChild(card);
      foot.appendChild(right);
    } else {
      cardHome.appendChild(card);
      rightHome.appendChild(right);
      me.remove();
      foot.remove();
    }
  };
  place();
  DESK.addEventListener("change", () => {
    place();
    if (typeof renderHeaderAvatar === "function") renderHeaderAvatar();
    // Les pages qui calculent leur taille se recalent
    window.dispatchEvent(new Event("resize"));
  });
})();
