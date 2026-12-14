// ============================================================
// Stellaire TCG — Raretés et types
// La seule table du jeu pour : l'ordre des raretés, leurs couleurs,
// leurs prix, et la couleur de chaque type.
// ============================================================

// De la plus petite à la plus grande valeur (sert aux tris et au « Méga remplace la plus petite »)
export const RARITY_ORDER = [
  "Commune", "Peu commune", "Rare", "Shiny R", "Ultra Rare", "Shiny SR",
  "Légendaire", "Shiny UR", "Mythique", "Shiny Stellaire", "Méga"
];
export const NORMAL_RARITIES = ["Commune", "Peu commune", "Rare", "Ultra Rare", "Légendaire", "Mythique"];
export const SHINY_RARITIES = ["Shiny R", "Shiny SR", "Shiny UR", "Shiny Stellaire"];

// slug : classe CSS (.r-<slug>) ; color : néon de la carte ; tier : mise en scène à l'ouverture
// total : somme des 4 stats au niveau 1 ; up : pièces d'une amélioration (× niveau actuel) ; sell : revente d'un doublon
export const RARITY = {
  "Commune":         { slug: "c",   color: "#c79a6b", tier: "common", total: 160, up: 20,  sell: 3 },
  "Peu commune":     { slug: "pc",  color: "#3ccf8e", tier: "common", total: 200, up: 30,  sell: 6 },
  "Rare":            { slug: "r",   color: "#4d8ff0", tier: "rare",   total: 250, up: 50,  sell: 15 },
  "Ultra Rare":      { slug: "ur",  color: "#b07cff", tier: "epic",   total: 300, up: 80,  sell: 40 },
  "Légendaire":      { slug: "l",   color: "#ffcf4d", tier: "legend", total: 360, up: 150, sell: 100 },
  "Mythique":        { slug: "m",   color: "#ff5f9a", tier: "mythic", total: 380, up: 200, sell: 160 },
  "Shiny R":         { slug: "sr1", color: "#5fe0d0", tier: "epic",   total: 230, up: 60,  sell: 30 },
  "Shiny SR":        { slug: "sr2", color: "#7fd3ff", tier: "epic",   total: 280, up: 100, sell: 60 },
  "Shiny UR":        { slug: "sr3", color: "#ffd36e", tier: "legend", total: 380, up: 180, sell: 120 },
  "Shiny Stellaire": { slug: "sr4", color: "#ff8fd8", tier: "mythic", total: 400, up: 250, sell: 200 },
  "Méga":            { slug: "mg",  color: "#ff8a3d", tier: "mythic", total: 420, up: 0,   sell: 0 }
};

// Le sceau de chaque rareté (en haut à droite de la carte) et son nom court
export const RARITY_KANJI = {
  "Commune": "並", "Peu commune": "良", "Rare": "希", "Ultra Rare": "極", "Légendaire": "伝",
  "Mythique": "幻", "Shiny R": "色", "Shiny SR": "彩", "Shiny UR": "耀", "Shiny Stellaire": "星", "Méga": "進"
};
export const rarityKanji = rarity => RARITY_KANJI[rarity] || "並";

export const rarityRank = rarity => RARITY_ORDER.indexOf(rarity);
export const rarityColor = rarity => (RARITY[rarity] || RARITY["Commune"]).color;
export const raritySlug = rarity => (RARITY[rarity] || RARITY["Commune"]).slug;
export const rarityTier = rarity => (RARITY[rarity] || RARITY["Commune"]).tier;

// ---- Types ----
export const TYPES = [
  "Plante", "Feu", "Eau", "Électrik", "Glace", "Combat", "Poison", "Sol", "Vol",
  "Psy", "Insecte", "Roche", "Spectre", "Dragon", "Ténèbres", "Acier", "Fée", "Normal"
];

// color : couleur du type ; bias : la stat que le type favorise
export const TYPE = {
  "Plante":   { color: "#52d67a", bias: "pv" },
  "Feu":      { color: "#ff7a3d", bias: "atq" },
  "Eau":      { color: "#4ea8ff", bias: "pv" },
  "Électrik": { color: "#ffd93d", bias: "vit" },
  "Glace":    { color: "#8ce8ff", bias: "def" },
  "Combat":   { color: "#e0573b", bias: "atq" },
  "Poison":   { color: "#b866e8", bias: "def" },
  "Sol":      { color: "#e0b25c", bias: "atq" },
  "Vol":      { color: "#9db4ff", bias: "vit" },
  "Psy":      { color: "#ff6fb0", bias: "vit" },
  "Insecte":  { color: "#a8d13c", bias: "vit" },
  "Roche":    { color: "#c4a76a", bias: "def" },
  "Spectre":  { color: "#8a72d8", bias: "vit" },
  "Dragon":   { color: "#7a6bff", bias: "atq" },
  "Ténèbres": { color: "#8a7363", bias: "atq" },
  "Acier":    { color: "#a9c0d6", bias: "def" },
  "Fée":      { color: "#ff9ee0", bias: "pv" },
  "Normal":   { color: "#c9c2a6", bias: "pv" }
};
// Le kanji de chaque type (sceaux, boosters, filtres)
export const TYPE_KANJI = {
  "Plante": "草", "Feu": "炎", "Eau": "水", "Électrik": "雷", "Glace": "氷", "Combat": "闘",
  "Poison": "毒", "Sol": "地", "Vol": "飛", "Psy": "念", "Insecte": "虫", "Roche": "岩",
  "Spectre": "霊", "Dragon": "竜", "Ténèbres": "悪", "Acier": "鋼", "Fée": "妖", "Normal": "普"
};
export const typeKanji = type => TYPE_KANJI[type] || "普";
// Le kanji de chaque région (numéro de génération 1 à 9)
export const REGION_KANJI = ["関", "城", "豊", "神", "一", "華", "島", "剣", "宝"];

export const typeColor = type => (TYPE[type] || TYPE["Normal"]).color;

// « Électrik » → « electrik » (noms de fichiers, recherche sans accents)
export const slugify = text => String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
