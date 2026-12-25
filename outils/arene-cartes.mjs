// ============================================================
// Stellaire TCG — Recopie les stats des cartes et la table des types dans
// supabase/mise-a-jour-3.5-arene.sql (le serveur calcule les combats entre joueurs).
// À relancer si les raretés, les stats ou les types changent, puis relancer
// ce morceau du fichier dans Supabase :  node outils/arene-cartes.mjs
// ============================================================
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const FICHIER = "supabase/mise-a-jour-3.5-arene.sql";
const boite = { console, URL, localStorage: { getItem: () => null, setItem() {} }, location: { hostname: "x", search: "" }, document: { baseURI: "http://x/", addEventListener() {} }, navigator: {}, addEventListener() {}, setTimeout() {} };
boite.window = boite;
vm.createContext(boite);
const lire = f => readFileSync(`js/${f}.js`, "utf8");
const types = lire("battles").match(/const TYPE_CHART = \{[\s\S]*?\n\};/)[0];
vm.runInContext([lire("config"), lire("pokemon-data"), lire("pokedex"), lire("stats"), types, "this.J = { DEX, getBaseStats, getShinyRarity, TYPE_CHART };"].join("\n"), boite);
const { DEX, getBaseStats, getShinyRarity, TYPE_CHART } = boite.J;

const noms = Object.keys(TYPE_CHART);
const lignes = [];
for (const dex of DEX) {
  for (const shiny of [false, true]) {
    const s = getBaseStats({ dex, shiny, rarity: shiny ? getShinyRarity(dex) : dex.normalRarity });
    lignes.push([`${dex.id}_${shiny ? "S" : "N"}`, s.pv, s.atq, s.def, s.vit, noms.indexOf(dex.type1) + 1, dex.type2 ? noms.indexOf(dex.type2) + 1 : ""].join(","));
  }
}
const paires = [];
for (const [att, c] of Object.entries(TYPE_CHART)) {
  c.strong.forEach(d => paires.push([att, d, 1.4]));
  c.weak.forEach(d => paires.push([att, d, 0.75]));
  c.immune.forEach(d => paires.push([att, d, 0.5]));
}
const blocs = [];
for (let i = 0; i < lignes.length; i += 10) blocs.push(lignes.slice(i, i + 10).join(";"));

const sql = `insert into public.arene_types (att, def, mult) values
${paires.map(p => `('${p[0]}','${p[1]}',${p[2]})`).join(",\n")}
on conflict (att, def) do update set mult = excluded.mult;

-- carte, PV, attaque, défense, vitesse, type 1, type 2 (numéros dans la liste des types)
insert into public.arene_cartes (carte, pv, atq, def, vit, t1, t2)
select v[1], v[2]::int, v[3]::int, v[4]::int, v[5]::int, n.l[v[6]::int], n.l[nullif(v[7], '')::int]
from (select string_to_array(l, ',') as v from regexp_split_to_table(replace($cartes$${blocs.join(";\n")}$cartes$, E'\\n', ''), ';') as l) c,
     (select array[${noms.map(n => `'${n}'`).join(",")}] as l) n
on conflict (carte) do update set pv = excluded.pv, atq = excluded.atq, def = excluded.def, vit = excluded.vit, t1 = excluded.t1, t2 = excluded.t2;
`;
const texte = readFileSync(FICHIER, "utf8");
const neuf = texte.replace(/(-- >>> données[^\n]*\n)[\s\S]*?(-- <<< fin des données)/, (_, a, b) => a + sql + b);
writeFileSync(FICHIER, neuf);
console.log(`${lignes.length} cartes, ${paires.length} liens entre types, fichier de ${Math.round(neuf.length / 1024)} Ko`);
