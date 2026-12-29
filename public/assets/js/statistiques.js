// Page privée « Statistiques » : totaux anonymes de connexions. La base refuse tout compte qui n'est
// pas dans la table administrateurs (fonction mes_statistiques) : cette page n'accorde aucun droit elle-même.
import { mesStatistiques, surveillerInactivite } from './pts-auth.js';
import { CLE_IGNORER } from './visites.js';

const $ = (id) => document.getElementById(id);
const nb = (v) => (Number(v) || 0).toLocaleString('fr-FR');
const PAGES = [
    ['accueil', 'Accueil'],
    ['pts', 'Pack ta Small'],
    ['encyclopedie', 'Encyclopédie'],
    ['builder', 'Builder'],
    ['combats', 'Mes combats'],
];
const el = (balise, classe, ...enfants) => {
    const e = document.createElement(balise);
    if (classe) e.className = classe;
    e.append(...enfants);
    return e;
};

function rendre(s) {
    $('st-total').textContent = nb(Number(s.depart) + Number(s.connexions));
    $('st-total-note').textContent = `connexions : départ à ${nb(s.depart)}, plus ${nb(s.connexions)} comptées depuis.`;
    $('st-ouvertures').textContent = nb(s.ouvertures);

    const jours = new Map();
    const jour = (j) => jours.get(j) || (jours.set(j, { visites: {} }), jours.get(j));
    for (const [j, page, ouvertures, connexions] of s.visites) jour(j).visites[page] = { ouvertures, connexions };
    const lignes = [...jours].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 30);
    $('st-jours').replaceChildren(
        ...lignes.map(([j, d]) => {
            const th = el(
                'th',
                '',
                new Date(`${j}T12:00:00`).toLocaleDateString('fr-FR', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                }),
            );
            th.scope = 'row';
            const site = d.visites.site;
            const case_ = (x) => (x ? nb(x.connexions) : '—');
            return el(
                'tr',
                '',
                th,
                el('td', '', el('b', '', case_(site))),
                ...PAGES.map(([p]) => el('td', '', case_(d.visites[p]))),
            );
        }),
    );
}

async function demarrer() {
    const statut = $('st-statut');
    statut.textContent = 'Lecture des statistiques…';
    try {
        const s = await mesStatistiques();
        if (!s) {
            statut.textContent = 'Page réservée à l’éditeur du site.';
            return;
        }
        surveillerInactivite();
        rendre(s);
        try {
            localStorage.setItem(CLE_IGNORER, '1');
        } catch {
            /* stockage coupé */
        }
        statut.textContent = 'Tes propres visites depuis ce navigateur ne sont plus comptées.';
        $('st-contenu').hidden = false;
    } catch {
        statut.textContent = 'Impossible de lire les statistiques pour le moment. Recharge la page dans un instant.';
    }
}
demarrer();
