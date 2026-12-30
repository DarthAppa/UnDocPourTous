// Calculs de la page « Mes combats » (pts-combats.html). Aucun accès à la page ni au réseau : testé par tools/test-pts-combats.mjs.
// Un combat = une ligne de la fonction SQL mes_combats (PTS Companion, supabase/v0.4_mes_combats.sql).

import { t } from './langue.js';

export const PEU = 10; // en dessous : trop peu de combats pour afficher une tendance
const Z = 1.96; // intervalle à 95 %

/** Taux de victoire (un nul compte pour une demi-victoire) avec l'intervalle de Wilson à 95 % */
export function taux(combats) {
    const n = combats.length;
    const v = combats.filter((c) => c.res === 'victoire').length;
    const nuls = combats.filter((c) => c.res === 'nul').length;
    if (!n) return { n, v, d: 0, nuls, p: null, bas: 0, haut: 1 };
    const p = (v + nuls / 2) / n;
    const q = 1 + (Z * Z) / n;
    const centre = (p + (Z * Z) / (2 * n)) / q;
    const marge = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / q;
    return { n, v, d: n - v - nuls, nuls, p, bas: Math.max(0, centre - marge), haut: Math.min(1, centre + marge) };
}

/** Écart entre deux taux, en nombre d'erreurs types (au-delà de 1,96 : peu de chances que ce soit le hasard) */
export function ecart(a, b) {
    if (!a.n || !b.n) return 0;
    const p = (a.p * a.n + b.p * b.n) / (a.n + b.n);
    const e = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
    return e ? (a.p - b.p) / e : 0;
}

const armesDe = (c) => c.cartes.map((x) => `${x[1]}:${x[2]}`).sort();
function differences(a, b) {
    const reste = [...b];
    let n = 0;
    for (const x of a) {
        const i = reste.indexOf(x);
        if (i < 0) n++;
        else reste.splice(i, 1);
    }
    return n;
}

/** Regroupe les combats par compo : même style, et 3 armes changées au plus depuis sa dernière version */
export function compos(combats) {
    const groupes = [];
    for (const c of [...combats].sort((a, b) => (a.le < b.le ? -1 : 1))) {
        const armes = armesDe(c);
        let choix = null;
        let min = 4;
        for (const g of groupes) {
            const d = g.style === c.moi.style ? differences(armes, g.armes) : 99;
            if (d < min || (d === min && choix && g.fin > choix.fin)) {
                min = d;
                choix = g;
            }
        }
        if (!choix) groupes.push((choix = { style: c.moi.style, combats: [], debut: c.le }));
        choix.combats.push(c);
        choix.armes = armes;
        choix.fin = c.le;
    }
    for (const g of groupes) {
        const n = {};
        for (const a of g.armes) if (a.startsWith('dps:')) n[a.slice(4)] = (n[a.slice(4)] || 0) + 1;
        g.dps = Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    }
    return groupes.sort((a, b) => (a.fin < b.fin ? 1 : -1));
}

/** Taux avec et sans chaque arme (rôle compris), plus dégâts, soins et kills moyens */
export function mesArmes(combats) {
    const m = new Map();
    for (const c of combats) {
        const vues = new Set();
        for (const [, role, arme, degats, soins, kills] of c.cartes) {
            const cle = `${role}:${arme}`;
            const x = m.get(cle) || { role, arme, combats: [], cartes: 0, degats: 0, soins: 0, kills: 0 };
            m.set(cle, x);
            x.cartes++;
            x.degats += Number(degats) || 0;
            x.soins += Number(soins) || 0;
            x.kills += Number(kills) || 0;
            if (!vues.has(cle)) x.combats.push(c);
            vues.add(cle);
        }
    }
    return [...m.values()]
        .map((x) => {
            const avec = new Set(x.combats);
            const moyenne = (v) => v / x.cartes;
            return {
                role: x.role,
                arme: x.arme,
                avec: taux(x.combats),
                sans: taux(combats.filter((c) => !avec.has(c))),
                degats: moyenne(x.degats),
                soins: moyenne(x.soins),
                kills: moyenne(x.kills),
            };
        })
        .sort((a, b) => b.avec.n - a.avec.n);
}

/** Taux de victoire quand l'adversaire joue une arme */
export function armesAdverses(combats, mini = 15) {
    const m = new Map();
    for (const c of combats)
        for (const cle of new Set(c.adverses.map((x) => `${x[0]}:${x[1]}`))) m.set(cle, [...(m.get(cle) || []), c]);
    return [...m]
        .map(([cle, l]) => ({ role: cle.split(':')[0], arme: cle.split(':')[1], t: taux(l) }))
        .filter((x) => x.t.n >= mini)
        .sort((a, b) => a.t.p - b.t.p);
}

/** Comparaisons utiles : [{ cle, a: {nom, t}, b: {nom, t}, z, net }], les plus nettes d'abord */
export function constats(combats) {
    const out = [];
    const comparer = (cle, nomA, listeA, nomB, listeB) => {
        const a = { nom: nomA, t: taux(listeA) };
        const b = { nom: nomB, t: taux(listeB) };
        if (a.t.n < PEU || b.t.n < PEU) return;
        const z = ecart(a.t, b.t);
        out.push({ cle, a, b, z, net: Math.abs(z) >= Z });
    };
    const f = (garder) => combats.filter(garder);
    comparer(
        'mort',
        t`Premier mort chez lui`,
        f((c) => c.premier_mort === 'lui'),
        t`Premier mort chez toi`,
        f((c) => c.premier_mort === 'moi'),
    );
    comparer(
        'defense',
        t`Personne ne meurt sur son premier engage`,
        f((c) => c.engage_lui && c.engage_lui.morts === 0),
        t`Au moins un mort sur son premier engage`,
        f((c) => c.engage_lui && c.engage_lui.morts > 0),
    );
    comparer(
        'attaque',
        t`Ton premier engage tue`,
        f((c) => c.engage_moi && c.engage_moi.morts > 0),
        t`Ton premier engage ne tue personne`,
        f((c) => c.engage_moi && c.engage_moi.morts === 0),
    );
    comparer(
        'premier',
        t`Tu engages en premier`,
        f((c) => c.engage_moi && c.engage_lui && c.engage_moi.t < c.engage_lui.t),
        t`Il engage en premier`,
        f((c) => c.engage_moi && c.engage_lui && c.engage_lui.t < c.engage_moi.t),
    );
    comparer(
        'style',
        t`Contre un Brawl`,
        f((c) => c.lui.style === 'brawl'),
        t`Contre un Clap`,
        f((c) => c.lui.style === 'clap'),
    );
    comparer(
        'note',
        t`Ton équipe est mieux notée`,
        f((c) => c.moi.note > c.lui.note),
        t`Son équipe est mieux notée`,
        f((c) => c.moi.note < c.lui.note),
    );
    return out.sort((x, y) => Math.abs(y.z) - Math.abs(x.z));
}
