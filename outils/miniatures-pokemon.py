"""Fabrique les images des Pokémon du site : img/pokemon/ (240 px) et img/pokemon/mini/ (pixel art 96 px),
normales et Shiny. À relancer seulement si de nouveaux Pokémon arrivent : ce qui existe est gardé.

    python3 outils/miniatures-pokemon.py 1025        (numéro du dernier Pokémon)
"""
import io, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

SOURCE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/"
DOSSIER = "img/pokemon/"

def lire(chemin):
    for essai in range(4):
        try:
            with urllib.request.urlopen(SOURCE + chemin, timeout=20) as r:
                return Image.open(io.BytesIO(r.read())).convert("RGBA")
        except Exception as e:
            erreur = e
            time.sleep(1 + essai)
    print("manquant :", chemin, erreur)

def pokemon(n):
    for shiny in ("", "shiny/"):
        grande, petite = f"{DOSSIER}{shiny}{n}.webp", f"{DOSSIER}mini/{shiny}{n}.webp"
        if not os.path.exists(grande) and (im := lire(f"other/official-artwork/{shiny}{n}.png")):
            im.resize((240, 240), Image.LANCZOS).save(grande, quality=80, method=6)
        if not os.path.exists(petite) and (im := lire(f"{shiny}{n}.png")):
            im.save(petite, lossless=True)

os.makedirs(DOSSIER + "shiny", exist_ok=True)
os.makedirs(DOSSIER + "mini/shiny", exist_ok=True)
with ThreadPoolExecutor(8) as file:
    list(file.map(pokemon, range(1, int(sys.argv[1]) + 1)))
