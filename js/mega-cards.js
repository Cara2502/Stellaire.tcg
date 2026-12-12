// ============================================================
// Stellaire TCG — Cartes Méga-évolution
// Style « Méga » : illustration Full Art avec le halo de la Méga,
// cadre prismatique, liseré doré, gemmes aux coins coupés.
// Illustrations : img/mega/<code>.webp (M01.webp…)
// Dans le jeu : rares dans les boosters (taux dans js/config.js), rangées dans
// state.megas ({ "M02": 1 }), album « Méga » dans le Classeur. Pas de Shiny.
// ============================================================

const MEGA_TYPE_COLORS = {
  "Normal": "#c9c2a6", "Feu": "#ff7a3d", "Eau": "#4ea8ff", "Plante": "#52d67a",
  "Électrik": "#ffd93d", "Glace": "#8ce8ff", "Combat": "#e0573b", "Poison": "#b866e8",
  "Sol": "#e0b25c", "Vol": "#9db4ff", "Psy": "#ff6fb0", "Insecte": "#a8d13c",
  "Roche": "#c4a76a", "Spectre": "#8a72d8", "Dragon": "#7a6bff", "Ténèbres": "#8a7363",
  "Acier": "#a9c0d6", "Fée": "#ff9ee0"
};

const MEGA_TOTAL = 94;
// Total des 4 stats au niveau 1 (au-dessus de Mythique : 380)
const MEGA_STAT_TOTAL = 420;

// base = stats officielles de la Méga : PV, Attaque, Défense, Atq. Spé., Déf. Spé., Vitesse
const MEGA_CARDS = [
  { code: "M01", nom: "Florizarre", types: ["Plante", "Poison"], base: [80, 100, 123, 122, 120, 80],
    lore: "Sa fleur géante s'ouvre comme un trône sous le soleil. Son parfum apaise les plus féroces." },
  { code: "M02", nom: "Dracaufeu X", types: ["Feu", "Dragon"], base: [78, 130, 111, 130, 85, 100],
    lore: "Ses flammes deviennent bleues et si chaudes qu'il laisse un sillage de braises dans la nuit." },
  { code: "M03", nom: "Dracaufeu Y", types: ["Feu", "Vol"], base: [78, 104, 78, 159, 115, 100],
    lore: "Ses ailes immenses le portent au-dessus des nuages. Son souffle peut assécher un lac entier." },
  { code: "M04", nom: "Tortank", types: ["Eau"], base: [79, 103, 120, 135, 115, 78],
    lore: "Son canon géant concentre la force d'une tempête. Ses trombes d'eau percent la roche." },
  { code: "M05", nom: "Dardargnan", types: ["Insecte", "Poison"], base: [65, 150, 40, 15, 80, 145],
    lore: "Ses dards se sont allongés comme des lances. Il frappe plus vite que l'œil ne peut le suivre." },
  { code: "M06", nom: "Roucarnage", types: ["Normal", "Vol"], base: [83, 80, 80, 135, 80, 121],
    lore: "Sa longue crête flotte comme une flamme. D'un battement d'ailes, il soulève des tornades." },
  { code: "M07", nom: "Alakazam", types: ["Psy"], base: [55, 50, 65, 175, 105, 150],
    lore: "Il médite en flottant dans les airs. Cuillères, livres et pierres lévitent autour de lui." },
  { code: "M08", nom: "Flagadoss", types: ["Eau", "Psy"], base: [95, 75, 180, 130, 80, 30],
    lore: "Le Kokiyas l'avale presque en entier et devient une carapace géante. Lui reste d'un calme absolu." },
  { code: "M09", nom: "Ectoplasma", types: ["Spectre", "Poison"], base: [60, 65, 80, 170, 95, 130],
    lore: "Son troisième œil voit à travers les murs. Il se glisse dans les ombres pour surprendre ses proies." },
  { code: "M10", nom: "Kangourex", types: ["Normal"], base: [105, 125, 100, 60, 100, 100],
    lore: "Son petit sort de la poche pour se battre à ses côtés. Ensemble, ils frappent deux fois plus fort." },
  { code: "M11", nom: "Scarabrute", types: ["Insecte", "Vol"], base: [65, 155, 120, 65, 90, 105],
    lore: "Ses ailes lui permettent enfin de voler. Il fond sur ses proies et les soulève dans les airs." },
  { code: "M12", nom: "Léviator", types: ["Eau", "Ténèbres"], base: [95, 155, 109, 70, 130, 81],
    lore: "La Méga-évolution le rend encore plus furieux. Sa colère déchaîne des tempêtes sur l'océan." },
  { code: "M13", nom: "Ptéra", types: ["Roche", "Vol"], base: [80, 135, 85, 70, 95, 150],
    lore: "Des pointes de roche couvrent son corps ancien. Il fend les canyons à une vitesse folle." },
  { code: "M14", nom: "Mewtwo X", types: ["Psy", "Combat"], base: [106, 190, 100, 154, 100, 130],
    lore: "Sa force psychique gonfle ses muscles. D'un coup de poing, il brise la roche." },
  { code: "M15", nom: "Mewtwo Y", types: ["Psy"], base: [106, 150, 70, 194, 120, 140],
    lore: "Plus petit mais bien plus puissant, il libère une énergie psychique capable de plier l'espace." },
  { code: "M16", nom: "Pharamp", types: ["Électrik", "Dragon"], base: [90, 95, 105, 165, 110, 45],
    lore: "Sa crinière blanche capte la foudre. Sa lumière guide les navires perdus dans la tempête." },
  { code: "M17", nom: "Steelix", types: ["Acier", "Sol"], base: [75, 125, 230, 55, 95, 30],
    lore: "Son corps d'acier est plus dur que le diamant. Des cristaux brillent entre ses anneaux." },
  { code: "M18", nom: "Cizayox", types: ["Insecte", "Acier"], base: [70, 150, 140, 65, 100, 75],
    lore: "Ses pinces sont devenues de vraies armes. Il coupe l'acier comme une feuille de papier." },
  { code: "M19", nom: "Scarhino", types: ["Insecte", "Combat"], base: [80, 185, 115, 40, 105, 75],
    lore: "Sa corne géante peut soulever une montagne. Rien ne résiste à sa charge." },
  { code: "M20", nom: "Démolosse", types: ["Ténèbres", "Feu"], base: [75, 90, 90, 140, 90, 115],
    lore: "Ses cornes rougeoient comme des braises. Son souffle brûle tout ce qu'il touche." },
  { code: "M21", nom: "Tyranocif", types: ["Roche", "Ténèbres"], base: [100, 164, 150, 95, 120, 71],
    lore: "Sa carapace se fend sous sa propre force. À chaque pas, la terre tremble." },
  { code: "M22", nom: "Jungko", types: ["Plante", "Dragon"], base: [70, 110, 75, 145, 85, 145],
    lore: "Sa queue porte des graines explosives. Il bondit d'arbre en arbre plus vite que le vent." },
  { code: "M23", nom: "Braségali", types: ["Feu", "Combat"], base: [80, 160, 80, 130, 80, 100],
    lore: "Des flammes jaillissent de ses poignets. Plus le combat dure, plus il devient rapide." },
  { code: "M24", nom: "Laggron", types: ["Eau", "Sol"], base: [100, 150, 110, 95, 110, 70],
    lore: "Ses bras énormes soulèvent des rochers. Il nage sans effort contre les crues." },
  { code: "M25", nom: "Gardevoir", types: ["Psy", "Fée"], base: [68, 85, 65, 165, 135, 100],
    lore: "Sa robe s'ouvre comme une fleur. Elle protège son Dresseur au prix de sa vie." },
  { code: "M26", nom: "Ténéfix", types: ["Ténèbres", "Spectre"], base: [50, 85, 125, 85, 115, 20],
    lore: "Il porte un énorme joyau en guise de bouclier. Il renvoie toutes les attaques." },
  { code: "M27", nom: "Mysdibule", types: ["Acier", "Fée"], base: [50, 105, 125, 55, 95, 50],
    lore: "Ses deux mâchoires d'acier croquent tout. Son air mignon cache une force redoutable." },
  { code: "M28", nom: "Galeking", types: ["Acier"], base: [70, 140, 230, 60, 80, 50],
    lore: "Son armure de fer couvre tout son corps. Il protège sa montagne contre les intrus." },
  { code: "M29", nom: "Charmina", types: ["Combat", "Psy"], base: [60, 100, 85, 80, 85, 100],
    lore: "La méditation éveille ses pouvoirs. Ses bras psychiques frappent sans le toucher." },
  { code: "M30", nom: "Élecsprint", types: ["Électrik"], base: [70, 75, 80, 135, 80, 135],
    lore: "Sa crinière accumule l'électricité. Il court si vite qu'il laisse des éclairs derrière lui." },
  { code: "M31", nom: "Sharpedo", types: ["Eau", "Ténèbres"], base: [70, 140, 70, 110, 65, 105],
    lore: "Les cicatrices de son museau ont durci. Il fonce dans la mer comme une torpille." },
  { code: "M32", nom: "Camérupt", types: ["Feu", "Sol"], base: [70, 120, 100, 145, 105, 20],
    lore: "Le volcan de son dos est en éruption. De la lave coule sans cesse sur ses flancs." },
  { code: "M33", nom: "Altaria", types: ["Dragon", "Fée"], base: [75, 110, 110, 110, 105, 80],
    lore: "Ses ailes de coton deviennent un nuage. Son chant doux apaise même les tempêtes." },
  { code: "M34", nom: "Branette", types: ["Spectre"], base: [64, 165, 75, 93, 83, 75],
    lore: "Les fermetures éclair de son corps s'ouvrent. Toute sa rancune s'en échappe." },
  { code: "M35", nom: "Absol", types: ["Ténèbres"], base: [65, 150, 60, 115, 60, 115],
    lore: "Ses ailes ne lui servent pas à voler. Elles absorbent l'énergie de ceux qui l'entourent." },
  { code: "M36", nom: "Oniglali", types: ["Glace"], base: [80, 120, 80, 120, 80, 100],
    lore: "Sa mâchoire s'est brisée sous le froid. Il gèle tout ce qu'il croise d'un souffle." },
  { code: "M37", nom: "Drattak", types: ["Dragon", "Vol"], base: [95, 145, 130, 120, 90, 120],
    lore: "Ses ailes forment un croissant de lune. Il fend le ciel plus vite que le son." },
  { code: "M38", nom: "Métalosse", types: ["Acier", "Psy"], base: [80, 145, 150, 105, 110, 110],
    lore: "Ses quatre cerveaux unis calculent tout. Il flotte et écrase ses ennemis sans effort." },
  { code: "M39", nom: "Latias", types: ["Dragon", "Psy"], base: [80, 100, 120, 140, 150, 110],
    lore: "Son plumage de verre reflète la lumière. Elle file au-dessus des mers comme un avion." },
  { code: "M40", nom: "Latios", types: ["Dragon", "Psy"], base: [80, 130, 100, 160, 120, 110],
    lore: "Il replie ses bras pour voler plus vite. Il veille sur les villes au bord de l'eau." },
  { code: "M41", nom: "Rayquaza", types: ["Dragon", "Vol"], base: [105, 180, 100, 180, 100, 115],
    lore: "Il vit dans la couche d'ozone. Sa venue suffit à calmer les colères de la Terre." },
  { code: "M42", nom: "Lockpin", types: ["Normal", "Combat"], base: [65, 136, 94, 54, 96, 135],
    lore: "Ses oreilles sont devenues des armes. Elle enchaîne des coups de pied d'une grâce folle." },
  { code: "M43", nom: "Carchacrok", types: ["Dragon", "Sol"], base: [108, 170, 115, 120, 95, 92],
    lore: "Ses bras se changent en faux géantes. Il fonce comme un avion de chasse." },
  { code: "M44", nom: "Lucario", types: ["Combat", "Acier"], base: [70, 145, 88, 140, 70, 112],
    lore: "Son aura bleue est à son maximum. Il lit les pensées de ses adversaires." },
  { code: "M45", nom: "Blizzaroi", types: ["Plante", "Glace"], base: [90, 132, 105, 132, 105, 30],
    lore: "Il fait tomber le blizzard autour de lui. Les forêts gelées sont son territoire." },
  { code: "M46", nom: "Gallame", types: ["Psy", "Combat"], base: [68, 165, 95, 65, 115, 110],
    lore: "Ses coudes deviennent de longues lames. Il défend ceux qu'il aime jusqu'au bout." },
  { code: "M47", nom: "Nanméouïe", types: ["Normal", "Fée"], base: [103, 60, 126, 80, 126, 50],
    lore: "Ses oreilles entendent battre les cœurs. Son câlin suffit à soigner les blessures." },
  { code: "M48", nom: "Diancie", types: ["Roche", "Fée"], base: [50, 160, 110, 160, 110, 110],
    lore: "Son diamant rose est le plus beau du monde. Elle crée des joyaux d'un geste." },
  { code: "M49", nom: "Mélodelfe", types: ["Fée", "Vol"], base: [95, 80, 93, 135, 110, 70],
    lore: "Ses ailes lui permettent de flotter au clair de lune. Elle danse avec les étoiles." },
  { code: "M50", nom: "Empiflor", types: ["Plante", "Poison"], base: [80, 125, 85, 135, 95, 70],
    lore: "Sa grande bouche attire ses proies avec un doux parfum. Elle les avale en une fois." },
  { code: "M51", nom: "Staross", types: ["Eau", "Psy"], base: [60, 100, 105, 130, 105, 120],
    lore: "Son joyau central brille comme une étoile. On le voit scintiller depuis le ciel." },
  { code: "M52", nom: "Dracolosse", types: ["Dragon", "Vol"], base: [91, 124, 115, 145, 125, 100],
    lore: "Il fait le tour du monde en quelques heures. Il sauve les marins perdus en mer." },
  { code: "M53", nom: "Méganium", types: ["Plante", "Fée"], base: [80, 92, 115, 143, 115, 80],
    lore: "Sa fleur dégage un parfum qui guérit. Les plantes repoussent sur son passage." },
  { code: "M54", nom: "Aligatueur", types: ["Eau", "Dragon"], base: [85, 160, 125, 89, 93, 78],
    lore: "Ses mâchoires énormes ne lâchent jamais prise. Il remonte les cascades d'un bond." },
  { code: "M55", nom: "Airmure", types: ["Acier", "Vol"], base: [65, 140, 110, 40, 100, 110],
    lore: "Ses ailes d'acier sont tranchantes comme des épées. Il plane au-dessus des montagnes." },
  { code: "M56", nom: "Momartik", types: ["Glace", "Spectre"], base: [70, 80, 70, 140, 100, 120],
    lore: "Elle gèle les voyageurs perdus dans la neige. Son souffle glacé fige le temps." },
  { code: "M57", nom: "Roitiflam", types: ["Feu", "Combat"], base: [110, 148, 75, 110, 110, 75],
    lore: "Sa barbe de feu s'embrase. Ses poings brûlants protègent ses amis à tout prix." },
  { code: "M58", nom: "Minotaupe", types: ["Sol", "Acier"], base: [110, 165, 100, 65, 65, 103],
    lore: "Il creuse à travers la roche à toute vitesse. Ses griffes percent même l'acier." },
  { code: "M59", nom: "Brutapode", types: ["Insecte", "Poison"], base: [60, 140, 149, 75, 99, 62],
    lore: "Son corps est couvert de pointes toxiques. Il charge sans jamais ralentir." },
  { code: "M60", nom: "Baggaïd", types: ["Ténèbres", "Combat"], base: [65, 130, 135, 55, 135, 68],
    lore: "Sa peau forme une capuche géante. Il ne recule devant aucun défi." },
  { code: "M61", nom: "Ohmassacre", types: ["Électrik"], base: [85, 145, 80, 135, 90, 80],
    lore: "Il se colle aux proies et les électrocute. Ses ventouses brillent dans les eaux sombres." },
  { code: "M62", nom: "Lugulabre", types: ["Spectre", "Feu"], base: [60, 75, 110, 175, 110, 90],
    lore: "Ses flammes violettes aspirent les âmes. Il illumine les vieux manoirs abandonnés." },
  { code: "M63", nom: "Blindépique", types: ["Plante", "Combat"], base: [88, 137, 172, 74, 115, 44],
    lore: "Sa carapace d'épines est impénétrable. Il protège ses amis comme un bouclier." },
  { code: "M64", nom: "Goupelin", types: ["Feu", "Psy"], base: [75, 69, 72, 159, 125, 134],
    lore: "Elle lit l'avenir dans ses flammes. Sa baguette trace des cercles de feu magiques." },
  { code: "M65", nom: "Amphinobi", types: ["Eau", "Ténèbres"], base: [72, 125, 77, 133, 81, 142],
    lore: "Il se déplace sans un bruit dans la nuit. Ses shuriken d'eau tranchent tout." },
  { code: "M66", nom: "Némélios", types: ["Feu", "Normal"], base: [86, 88, 92, 129, 86, 126],
    lore: "Sa crinière flamboie comme un soleil. Son rugissement fait trembler la savane." },
  { code: "M67", nom: "Floette", types: ["Fée"], base: [74, 85, 87, 155, 148, 102],
    lore: "Elle tient la fleur éternelle. Son pouvoir peut faire refleurir un monde entier." },
  { code: "M68", nom: "Sepiatroce", types: ["Ténèbres", "Psy"], base: [86, 102, 88, 98, 120, 88],
    lore: "Ses lumières hypnotisent ceux qui le regardent. Il contrôle les esprits à volonté." },
  { code: "M69", nom: "Golgopathe", types: ["Roche", "Combat"], base: [72, 140, 130, 64, 106, 88],
    lore: "Ses sept têtes agissent ensemble. Il s'accroche aux rochers battus par les vagues." },
  { code: "M70", nom: "Kravarech", types: ["Poison", "Dragon"], base: [65, 85, 105, 132, 163, 44],
    lore: "Il crache un poison capable de couler un navire. Il se cache parmi les algues." },
  { code: "M71", nom: "Brutalibré", types: ["Combat", "Vol"], base: [78, 137, 100, 74, 93, 118],
    lore: "Il se bat avec panache et style. Ses prises aériennes sont impossibles à contrer." },
  { code: "M72", nom: "Zygarde", types: ["Dragon", "Sol"], base: [216, 70, 91, 216, 85, 100],
    lore: "Il protège l'équilibre de la nature. Ses cellules couvrent toute la région." },
  { code: "M73", nom: "Draïeul", types: ["Normal", "Dragon"], base: [78, 85, 110, 160, 116, 36],
    lore: "Il vit dans les montagnes et aime les enfants. Son souffle de dragon est redoutable." },
  { code: "M74", nom: "Hexadron", types: ["Combat"], base: [65, 135, 135, 70, 65, 100],
    lore: "Six soldats unis en une seule phalange. Leurs boucliers ne cèdent jamais." },
  { code: "M75", nom: "Raichu X", types: ["Électrik"], base: [60, 135, 95, 90, 95, 110],
    lore: "Sa queue charge une foudre terrible. Il frappe avec la force d'un éclair." },
  { code: "M76", nom: "Raichu Y", types: ["Électrik"], base: [60, 100, 55, 160, 80, 130],
    lore: "Il surfe sur ses propres éclairs. Ses attaques électriques sont imparables." },
  { code: "M77", nom: "Éoko", types: ["Psy", "Acier"], base: [75, 50, 110, 135, 120, 65],
    lore: "Son chant résonne comme une cloche sacrée. Il chasse les mauvais esprits." },
  { code: "M78", nom: "Absol Z", types: ["Ténèbres", "Spectre"], base: [65, 154, 60, 75, 60, 151],
    lore: "Venu d'une autre dimension, il annonce les catastrophes. Ses lames fendent l'ombre." },
  { code: "M79", nom: "Étouraptor", types: ["Combat", "Vol"], base: [85, 140, 100, 60, 90, 110],
    lore: "Il fond sur ses proies sans crainte. Ses ailes soulèvent des tempêtes de poussière." },
  { code: "M80", nom: "Carchacrok Z", types: ["Dragon"], base: [108, 130, 85, 141, 85, 151],
    lore: "Il traverse les dimensions à une vitesse folle. Le sable tourbillonne autour de lui." },
  { code: "M81", nom: "Lucario Z", types: ["Combat", "Acier"], base: [70, 100, 70, 164, 70, 151],
    lore: "Son aura venue d'ailleurs brûle d'un feu bleu. Il voit tout ce qui l'entoure." },
  { code: "M82", nom: "Heatran", types: ["Feu", "Acier"], base: [91, 120, 106, 175, 141, 67],
    lore: "Son corps est fait de lave en fusion. Il vit au cœur des volcans les plus profonds." },
  { code: "M83", nom: "Darkrai", types: ["Ténèbres"], base: [70, 120, 130, 165, 130, 85],
    lore: "Il plonge les êtres dans des cauchemars sans fin. La nuit lui obéit." },
  { code: "M84", nom: "Golemastoc", types: ["Sol", "Spectre"], base: [89, 159, 105, 70, 105, 55],
    lore: "Ce géant d'argile a été créé pour protéger. Ses runes brillent d'une force ancienne." },
  { code: "M85", nom: "Mistigrix", types: ["Psy"], base: [74, 48, 76, 143, 101, 124],
    lore: "Ses yeux libèrent une énergie psychique terrible. Il protège sa famille à tout prix." },
  { code: "M86", nom: "Crabominable", types: ["Combat", "Glace"], base: [97, 157, 122, 62, 107, 33],
    lore: "Ses poings de glace brisent la roche. Il escalade les sommets les plus gelés." },
  { code: "M87", nom: "Sarmuraï", types: ["Insecte", "Acier"], base: [75, 150, 175, 70, 120, 40],
    lore: "Ce chevalier des mers frappe vite et fort. Ses griffes tranchent comme des lames." },
  { code: "M88", nom: "Magearna", types: ["Acier", "Fée"], base: [80, 125, 115, 170, 115, 95],
    lore: "Cette poupée mécanique a un cœur artificiel. Elle comprend les sentiments des autres." },
  { code: "M89", nom: "Magearna", forme: "Couleur du Passé", types: ["Acier", "Fée"], base: [80, 125, 115, 170, 115, 95],
    lore: "Elle a les couleurs de sa toute première création. Son cœur bat depuis des siècles." },
  { code: "M90", nom: "Zeraora", types: ["Électrik"], base: [88, 157, 75, 147, 80, 153],
    lore: "Il court comme l'éclair. Ses griffes électriques fendent l'air en un instant." },
  { code: "M91", nom: "Scovilain", types: ["Plante", "Feu"], base: [65, 138, 85, 138, 85, 75],
    lore: "Ses deux têtes se disputent sans cesse. Leur piment brûle tout sur leur passage." },
  { code: "M92", nom: "Floréclat", types: ["Roche", "Poison"], base: [83, 90, 105, 150, 96, 101],
    lore: "Ses pétales de cristal brillent de mille feux. Son poison est aussi beau que mortel." },
  { code: "M93", nom: "Nigirigon", types: ["Dragon", "Eau"], base: [68, 65, 90, 135, 125, 92],
    lore: "Ses trois formes s'unissent en un seul banc. Ensemble, ils commandent comme de vrais chefs." },
  { code: "M94", nom: "Glaivodo", types: ["Dragon", "Glace"], base: [115, 175, 117, 105, 101, 87],
    lore: "Sa nageoire dorsale est une lame de glace. Il gèle tout ce qui l'entoure." }
];

function megaImage(m) { return `img/mega/${m.code}.webp`; }

function getMegaStats(m, level) {
  const [hp, atk, def, spa, spd, spe] = m.base;
  const raw = { pv: hp, atq: Math.max(atk, spa), def: Math.round((def + spd) / 2), vit: spe };
  const sum = raw.pv + raw.atq + raw.def + raw.vit;
  const bonus = typeof LEVEL_BONUS !== "undefined" ? LEVEL_BONUS : 0.12;
  const mult = 1 + bonus * ((level || 1) - 1);
  const out = {};
  for (const k of ["pv", "atq", "def", "vit"]) out[k] = Math.round((raw[k] * MEGA_STAT_TOTAL / sum) * mult);
  return out;
}

function buildMegaCard(m, options = {}) {
  const { ownedCount = 1, level = 1, locked = false } = options;
  const esc = typeof escapeHTML === "function" ? escapeHTML : (s) => String(s);
  const col = (t) => MEGA_TYPE_COLORS[t] || "#b48cff";
  const tc = col(m.types[0]);
  const tc2 = col(m.types[1] || m.types[0]);
  const types = m.types.map(t => `<b style="--c:${col(t)}">${esc(t)}</b>`).join("");
  let panel = '<div class="mg-missing">Manquante</div>';
  if (!locked) {
    const st = getMegaStats(m, level);
    const stat = (k, label) => `<div class="mg-s"><span class="k">${label}</span><span class="bar"><i style="width:${Math.min(100, Math.round(st[k] / 1.8))}%"></i></span><span class="v">${st[k]}</span></div>`;
    panel = `
      <div class="mg-row"><span class="mg-rar">Méga</span><span class="mg-types">${types}</span></div>
      <div class="mg-stats">${stat("pv", "PV")}${stat("atq", "ATQ")}${stat("def", "DÉF")}${stat("vit", "VIT")}</div>
      <p class="mg-lore">${esc(m.lore)}</p>
      <footer class="mg-foot"><span>× ${ownedCount} · Niv. ${level}</span><span>Stellaire TCG · ${m.code}/${MEGA_TOTAL}</span></footer>`;
  }
  const card = document.createElement("div");
  card.className = "tcg-card style-mega" + (locked ? " locked" : "");
  card.setAttribute("data-rarity", "Méga");
  card.style.setProperty("--tc", tc);
  card.style.setProperty("--tc2", tc2);
  card.innerHTML = `
    <div class="mg-frame"></div>
    <div class="mg-bezel"></div>
    <div class="mg-inner">
      <div class="mg-illu" role="img" aria-label="Méga-${esc(m.nom)}${m.forme ? " " + esc(m.forme) : ""}"></div>
      <div class="mg-shade" aria-hidden="true"></div>
      <div class="mg-holo" aria-hidden="true"></div>
      <div class="mg-spark" aria-hidden="true"></div>
      <header class="mg-head">
        <div class="mg-name"><small>Méga-</small>${esc(m.nom)}${m.forme ? `<em>${esc(m.forme)}</em>` : ""}</div>
      </header>
      <section class="mg-panel">${panel}</section>
    </div>
    <div class="mg-sweep" aria-hidden="true"></div>
    <i class="mg-gem tl" aria-hidden="true"></i><i class="mg-gem br" aria-hidden="true"></i>`;
  // Illustration en fond (comme le Full Art : Safari dessine mal les <img> dans un cadre découpé)
  const probe = new Image();
  probe.onload = () => {
    card.querySelector(".mg-illu").style.backgroundImage = `url("${probe.src}")`;
    card.style.filter = "none";
    requestAnimationFrame(() => requestAnimationFrame(() => { card.style.filter = ""; }));
  };
  probe.src = megaImage(m);
  return card;
}

// ============================================================
// Dans le jeu : tirage, collection, album
// ============================================================

// Pokémon de base de chaque Méga (« Dracaufeu X » → Dracaufeu) : type, région, nom
const megaBaseCache = new Map();
function megaBaseDex(m) {
  if (megaBaseCache.has(m.code)) return megaBaseCache.get(m.code);
  const norm = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const base = norm(m.nom.replace(/ [XYZ]$/, ""));
  const dex = DEX.find(d => norm(d.name) === base) || DEX[0];
  megaBaseCache.set(m.code, dex);
  return dex;
}

const megaByCode = code => MEGA_CARDS.find(m => m.code === code) || null;
const megaFullName = m => `Méga-${m.nom}${m.forme ? ` (${m.forme})` : ""}`;

// Carte Méga au format des autres cartes du jeu (révélation, classeur…)
function megaCardObj(m) {
  return { dex: megaBaseDex(m), shiny: false, rarity: "Méga", mega: m, key: m.code };
}

function megaOwned(code) {
  return (state.megas && state.megas[code]) || 0;
}

function countOwnedMegas() {
  return MEGA_CARDS.filter(m => megaOwned(m.code) > 0).length;
}

// Les Méga qu'on peut trouver dans un booster
function megaPoolFor(packId) {
  if (packId === "shiny") return [];
  if (packId === "legend") {
    return MEGA_CARDS.filter(m => ["legendary", "mythical"].includes(megaBaseDex(m).category));
  }
  const [kind, value] = String(packId || "standard").split(":");
  if (kind === "type") return MEGA_CARDS.filter(m => m.types.includes(value));
  if (kind === "region") return MEGA_CARDS.filter(m => String(megaBaseDex(m).gen) === value);
  return MEGA_CARDS;
}

// Un booster vient d'être tiré : avec un peu de chance, sa plus petite carte devient une Méga
const MEGA_LOW_FIRST = ["Commune", "Peu commune", "Rare", "Shiny R", "Ultra Rare", "Shiny SR", "Légendaire", "Shiny UR", "Mythique", "Shiny Stellaire"];
function addMegaLuck(cards, packId) {
  const chance = packId === "legend" ? MEGA_CHANCE_LEGEND : MEGA_CHANCE;
  if (!cards.length || Math.random() >= chance) return cards;
  const pool = megaPoolFor(packId);
  if (!pool.length) return cards;
  let low = 0;
  cards.forEach((c, i) => {
    if (MEGA_LOW_FIRST.indexOf(c.rarity) < MEGA_LOW_FIRST.indexOf(cards[low].rarity)) low = i;
  });
  cards[low] = megaCardObj(pool[Math.floor(Math.random() * pool.length)]);
  return cards;
}

function addMegaToCollection(code) {
  if (!state.megas) state.megas = {};
  const isNew = !state.megas[code];
  state.megas[code] = (state.megas[code] || 0) + 1;
  if (isNew) {
    updateMissionProgress("m-2", 1);
    updateMissionProgress("w-4", 1);
  }
  return isNew;
}

// Carte Méga pour l'affichage (appelée par buildCardElement)
function buildMegaCardElement(cardObj, options = {}) {
  const m = cardObj.mega;
  const count = options.ownedCount != null ? options.ownedCount : megaOwned(m.code);
  const card = buildMegaCard(m, { ownedCount: Math.max(1, count), level: 1, locked: !!options.locked });
  card.classList.add("is-mega");
  if (!options.noClick) card.addEventListener("click", () => openMegaModal(m));
  return card;
}

// Fenêtre d'une carte Méga (depuis le classeur)
function openMegaModal(m) {
  const modal = document.getElementById("cardModal");
  const owned = megaOwned(m.code);
  const base = megaBaseDex(m);
  document.getElementById("modalCardHeading").textContent = `${m.code} • ${megaFullName(m)}`;
  const preview = document.getElementById("modalCardPreview");
  preview.innerHTML = "";
  const el = buildMegaCardElement(megaCardObj(m), { ownedCount: owned, locked: owned <= 0, noClick: true });
  el.style.maxWidth = "320px";
  el.style.margin = "0 auto";
  preview.appendChild(el);
  if (typeof attachCardTilt === "function") attachCardTilt(el);
  const where = base.category === "legendary" || base.category === "mythical"
    ? "les boosters standard, ses boosters de type et de région, et plus souvent dans le Booster Légendaire"
    : "les boosters standard et ses boosters de type et de région";
  document.getElementById("modalCardDetails").innerHTML = `
    <div class="mega-sheet">
      <p class="mega-sheet-base"><img src="${getSpriteUrl(base.id, false)}" alt="" loading="lazy" />
        <span>Méga-Évolution de <b>#${String(base.id).padStart(3, "0")} ${escapeHTML(base.name)}</b></span></p>
      <p class="upgrade-note">${owned > 0
        ? `Tu as ${owned} exemplaire${owned > 1 ? "s" : ""} de cette carte Méga.`
        : `Pas encore trouvée. Elle se cache dans ${where} (environ 1 booster sur ${Math.round(1 / MEGA_CHANCE)} contient une Méga).`}</p>
    </div>`;
  modal.classList.add("open");
}

// ---------- Album Méga du Classeur ----------
let binderAlbum = "pokedex";   // "pokedex" | "mega"
let megaAlbumPage = 0;

function isMegaAlbum() {
  return binderAlbum === "mega";
}

function setBinderAlbum(album) {
  binderAlbum = album === "mega" ? "mega" : "pokedex";
  const view = document.getElementById("view-binder");
  if (view) view.classList.toggle("album-mega", isMegaAlbum());
  const search = document.getElementById("searchInput");
  if (search) {
    if (!search.dataset.ph) search.dataset.ph = search.placeholder;
    search.placeholder = isMegaAlbum() ? "Nom ou type d'une Méga…" : search.dataset.ph;
  }
  document.querySelectorAll("#binderAlbums [data-album]").forEach(b => {
    const on = b.dataset.album === binderAlbum;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  renderBinder();
}

function megaMatchesSearch(m, q) {
  if (!q) return true;
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const text = norm([m.code, "mega", m.nom, m.forme, ...m.types, megaBaseDex(m).name].join(" "));
  return norm(q).split(/\s+/).filter(Boolean).every(w => text.includes(w));
}

function renderMegaAlbum() {
  const grid = document.getElementById("binderGrid");
  const q = (document.getElementById("searchInput") || {}).value || "";
  const list = MEGA_CARDS.filter(m => megaMatchesSearch(m, q));
  const totalPages = Math.max(1, Math.ceil(list.length / CARDS_PER_PAGE));
  if (megaAlbumPage >= totalPages) megaAlbumPage = 0;
  const start = megaAlbumPage * CARDS_PER_PAGE;
  grid.innerHTML = "";
  for (const m of list.slice(start, start + CARDS_PER_PAGE)) {
    const n = megaOwned(m.code);
    grid.appendChild(buildMegaCardElement(megaCardObj(m), { ownedCount: n, locked: n <= 0 }));
  }
  document.getElementById("pageIndicator").textContent = `Page ${megaAlbumPage + 1} / ${totalPages}`;
}

// Pages précédente / suivante de l'album Méga (les boutons du classeur passent par ici)
function megaAlbumTurn(dir) {
  const q = (document.getElementById("searchInput") || {}).value || "";
  const pages = Math.max(1, Math.ceil(MEGA_CARDS.filter(m => megaMatchesSearch(m, q)).length / CARDS_PER_PAGE));
  megaAlbumPage = (megaAlbumPage + dir + pages) % pages;
  renderMegaAlbum();
}

// Nouvelle recherche dans l'album : retour à la première page (avant le rendu du classeur)
document.getElementById("searchInput").addEventListener("input", () => { megaAlbumPage = 0; }, true);

document.querySelectorAll("#binderAlbums [data-album]").forEach(b => {
  b.addEventListener("click", () => setBinderAlbum(b.dataset.album));
});
