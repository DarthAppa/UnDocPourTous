// Page privée « Statistiques » : totaux anonymes de connexions et courbes de trafic. La base refuse tout compte qui
// n'est pas dans la table administrateurs (fonction mes_statistiques) : cette page n'accorde aucun droit elle-même.
import { mesStatistiques, surveillerInactivite } from './pts-auth.js';
import { CLE_IGNORER } from './visites.js';
import { tracer } from './courbe.js';

const $ = (id) => document.getElementById(id);
const nb = (v) => (Number(v) || 0).toLocaleString('fr-FR');
const PAGES = {
    site: 'Tout le site',
    accueil: 'Accueil',
    pts: 'Pack ta Small',
    encyclopedie: 'Encyclopédie',
    builder: 'Builder',
    combats: 'Mes combats',
};
const PARIS = 'Europe/Paris';
const HEURE = 3600000;
const cleJour = (d) => d.toLocaleDateString('sv-SE', { timeZone: PARIS }); // AAAA-MM-JJ
const fr = (d, o) => d.toLocaleString('fr-FR', { timeZone: PARIS, ...o });

/**
 * Points de la courbe : un par heure, jour ou mois ; null avant le tout premier comptage de la page.
 * stats.avant : inscriptions des jours d'avant le compteur, ajoutées à la seule courbe « Tout le site ».
 */
export function serie(stats, periode, pages, maintenant = new Date()) {
    const cases = [];
    const total = new Map();
    const ajouter = (cle, page, n) => total.set(`${cle}|${page}`, (total.get(`${cle}|${page}`) || 0) + Number(n));
    const parHeure = periode === '24h';
    const parMois = periode === '12m';
    const avant = stats.avant || [];
    if (parHeure) {
        for (const [h, page, n] of stats.heures) ajouter(new Date(h).getTime(), page, n);
        const h0 = Math.floor(maintenant.getTime() / HEURE) * HEURE;
        for (let i = 23; i >= 0; i--) {
            const d = new Date(h0 - i * HEURE);
            const h = fr(d, { hour: '2-digit' }).replace(/\D/g, '');
            cases.push({
                cle: d.getTime(),
                nom: `${fr(d, { weekday: 'long' })}, ${h} h à ${fr(new Date(d.getTime() + HEURE), { hour: '2-digit' }).replace(/\D/g, '')} h`,
                court: `${h} h`,
            });
        }
    } else {
        for (const [j, page, n] of stats.jours) ajouter(parMois ? j.slice(0, 7) : j, page, n);
        for (const [j, n] of avant) ajouter(parMois ? j.slice(0, 7) : j, 'site', n);
        const [a, mo, jo] = cleJour(maintenant).split('-').map(Number);
        for (let i = (parMois ? 12 : periode === '7j' ? 7 : 30) - 1; i >= 0; i--) {
            const d = new Date(Date.UTC(a, mo - 1 - (parMois ? i : 0), parMois ? 1 : jo - i, 12));
            cases.push(
                parMois
                    ? {
                          cle: cleJour(d).slice(0, 7),
                          nom: fr(d, { month: 'long', year: 'numeric' }),
                          court: fr(d, { month: 'short' }),
                      }
                    : {
                          cle: cleJour(d),
                          nom: fr(d, { weekday: 'long', day: 'numeric', month: 'long' }),
                          court: fr(d, { day: 'numeric', month: 'short' }),
                      },
            );
        }
    }
    const debut = parHeure
        ? Math.min(
              ...stats.heures.map((x) => new Date(x[0]).getTime()),
              ...(stats.jours.some((x) => x[0] < cleJour(new Date(cases[0].cle))) ? [0] : []),
          )
        : stats.jours.map((x) => (parMois ? x[0].slice(0, 7) : x[0])).sort()[0];
    const relevees = new Set(parHeure ? [] : avant.map((x) => (parMois ? x[0].slice(0, 7) : x[0])));
    const debutDe = (p) =>
        p === 'site' && relevees.size ? [...relevees, ...(debut === undefined ? [] : [debut])].sort()[0] : debut;
    return cases.map((c) => ({
        nom: relevees.has(c.cle) ? `${c.nom} (${parMois ? 'inscriptions comprises' : 'inscriptions'})` : c.nom,
        court: c.court,
        valeurs: pages.map((p) =>
            debutDe(p) === undefined || c.cle < debutDe(p) ? null : total.get(`${c.cle}|${p}`) || 0,
        ),
    }));
}

let stats = null;
const choix = { periode: '24h', page: 'encyclopedie' };

function dessiner() {
    document
        .querySelectorAll('[data-choix]')
        .forEach((b) => b.setAttribute('aria-pressed', String(choix[b.dataset.choix] === b.dataset.valeur)));
    const series = [
        { nom: PAGES.site, classe: 'cb-a' },
        { nom: PAGES[choix.page], classe: 'cb-b' },
    ];
    const points = serie(stats, choix.periode, ['site', choix.page]);
    $('st-legende').replaceChildren(
        ...series.map((x, k) => {
            const l = document.createElement('span');
            const puce = document.createElement('i');
            puce.className = `cb-cle ${x.classe}`;
            const somme = points.reduce((n, p) => n + (p.valeurs[k] || 0), 0);
            l.append(puce, `${x.nom} : ${nb(somme)} sur la période`);
            return l;
        }),
    );
    tracer($('st-courbe'), {
        titre: `Connexions, ${PAGES.site} et ${PAGES[choix.page]}. Flèches gauche et droite pour lire chaque valeur.`,
        points,
        series,
    });
}

function rendre() {
    const depart = Number(stats.depart) || 0;
    const totaux = Object.fromEntries(
        stats.totaux.map(([p, connexions, ouvertures]) => [
            p,
            { connexions: Number(connexions), ouvertures: Number(ouvertures) },
        ]),
    );
    const hier = cleJour(new Date(Date.now() - 24 * HEURE));
    const duJour = (page, j) =>
        stats.jours.filter((x) => x[0] === j && x[1] === page).reduce((n, x) => n + Number(x[2]), 0);
    for (const page of ['encyclopedie', 'site']) {
        const n = totaux[page]?.connexions || 0;
        $(`st-${page}`).textContent = nb(depart + n);
        $(`st-${page}-note`).textContent =
            `Aujourd’hui : ${nb(duJour(page, cleJour(new Date())))} · hier : ${nb(duJour(page, hier))}. Départ à ${nb(depart)}, plus ${nb(n)} depuis.`;
    }
    $('st-ouvertures').textContent =
        `Pages ouvertes depuis le début, rechargements compris : ${nb(totaux.site?.ouvertures)}.`;

    const jours = [...new Set(stats.jours.map((x) => x[0]))].sort().reverse().slice(0, 30);
    $('st-jours').replaceChildren(
        ...jours.map((j) => {
            const tr = document.createElement('tr');
            const th = document.createElement('th');
            th.scope = 'row';
            th.textContent = fr(new Date(`${j}T12:00:00Z`), { weekday: 'short', day: 'numeric', month: 'short' });
            tr.append(
                th,
                ...Object.keys(PAGES).map((p) =>
                    Object.assign(document.createElement('td'), { textContent: nb(duJour(p, j)) }),
                ),
            );
            return tr;
        }),
    );
    $('st-vide').hidden = jours.length > 0;
    dessiner();
}

async function demarrer() {
    const statut = $('st-statut');
    statut.textContent = 'Lecture des statistiques…';
    try {
        stats = await mesStatistiques();
        if (!stats) {
            statut.textContent = 'Page réservée à l’éditeur du site.';
            return;
        }
        surveillerInactivite();
        try {
            localStorage.setItem(CLE_IGNORER, '1');
        } catch {
            /* stockage coupé */
        }
        statut.textContent = 'Tes propres visites depuis ce navigateur ne sont plus comptées.';
        $('st-contenu').hidden = false; // avant la courbe : elle a besoin de sa largeur
        rendre();
        document.querySelectorAll('[data-choix]').forEach((b) =>
            b.addEventListener('click', () => {
                choix[b.dataset.choix] = b.dataset.valeur;
                dessiner();
            }),
        );
        let largeur = $('st-courbe').clientWidth;
        new ResizeObserver(() => {
            if ($('st-courbe').clientWidth === largeur) return;
            largeur = $('st-courbe').clientWidth;
            dessiner();
        }).observe($('st-courbe'));
    } catch {
        $('st-contenu').hidden = true;
        statut.textContent = 'Impossible de lire les statistiques pour le moment. Recharge la page dans un instant.';
    }
}
if (typeof document !== 'undefined') demarrer();
