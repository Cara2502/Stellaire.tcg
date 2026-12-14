# ============================================================
# Stellaire TCG — Miniatures des cartes Méga
#
# Les illustrations img/mega/Mxx.webp font 864×1216 (~190 Ko chacune).
# Dans l'album du Classeur et les listes, une petite version suffit :
# ce script fabrique img/mega/mini/Mxx.webp (320 px de large, WebP).
# js/mega-cards.js (megaThumb) les utilise ; la fiche d'une carte et
# l'ouverture des boosters gardent la grande image.
#
# À relancer après avoir ajouté ou changé une illustration Méga :
#   python3 outils/miniatures-mega.py
# (option --tout : refait toutes les miniatures, même celles à jour)
# Besoin de Python 3 + Pillow (pip install pillow).
# ============================================================
import sys
from pathlib import Path

from PIL import Image

LARGEUR = 320
QUALITE = 78

racine = Path(__file__).resolve().parent.parent
source = racine / "img" / "mega"
dest = source / "mini"
dest.mkdir(exist_ok=True)
tout = "--tout" in sys.argv

faites = 0
avant = apres = 0
for fichier in sorted(source.glob("M*.webp")):
    sortie = dest / fichier.name
    avant += fichier.stat().st_size
    if not tout and sortie.exists() and sortie.stat().st_mtime >= fichier.stat().st_mtime:
        apres += sortie.stat().st_size
        continue
    with Image.open(fichier) as im:
        im.load()
        hauteur = round(im.height * LARGEUR / im.width)
        petit = im.resize((LARGEUR, hauteur), Image.LANCZOS)
        petit.save(sortie, "WEBP", quality=QUALITE, method=6)
    apres += sortie.stat().st_size
    faites += 1

print(f"{faites} miniature(s) créée(s) dans {dest.relative_to(racine)}")
print(f"Poids : {avant / 1e6:.1f} Mo (grandes) → {apres / 1e6:.1f} Mo (miniatures)")
