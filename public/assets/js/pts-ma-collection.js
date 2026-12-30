// Builder V3 (pts-builder.html) : charge la collection DU JOUEUR CONNECTÉ, puis lance le builder.
// La collection est envoyée dans Supabase par l'extension PTS Companion 0.3 (table collections, lisible seulement
// par son propriétaire grâce à la RLS). Rien n'est écrit dans la page publique.
// Format en base : roster = cartes possédées, telles que le jeu les décrit ; meta = { _format: 3, <id> : { niveau, note, stats } }.
// Le builder lui-même (balisage, données, code) est chargé par pts-outil.js : on attend qu'il soit affiché.
import { etat, maCollection } from './pts-auth.js';
import { pret } from './pts-outil.js';
import { t, LOCALE, RACINE } from './langue.js';

const EXTENSION = `${RACINE}telechargements/pts-companion-0.3.0.zip`;
const FORMAT = 3;

const nombre = (x) => typeof x === 'number' && Number.isFinite(x);
const STATS = ['vision', 'reactivite', 'mecaniques', 'constance'];

// Ligne de la table collections → { compte, cards, enchants } attendu par le builder ; null si elle date de la Saison 1
export function preparer(col) {
    if (col?.meta?._format !== FORMAT || !Array.isArray(col.roster)) return null;
    const cards = col.roster
        .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && nombre(c.overall))
        .filter((c) => STATS.every((s) => nombre(c.card?.stats?.[s])))
        .map((c) => ({ ...c, fill: c.fill ?? {}, guilds: Array.isArray(c.guilds) ? c.guilds.map(String) : [] }));
    const enchants = {};
    for (const c of cards) {
        const e = col.meta[c.id];
        if (
            e &&
            nombre(e.niveau) &&
            nombre(e.note) &&
            Array.isArray(e.stats) &&
            e.stats.length === 4 &&
            e.stats.every(nombre)
        )
            enchants[c.id] = e;
    }
    return { compte: String(col.player_id ?? ''), cards, enchants };
}

const dateLisible = (d) => {
    const x = new Date(d);
    return Number.isNaN(x.getTime())
        ? ''
        : x.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};

function lien(texte, href) {
    const a = document.createElement('a');
    a.href = href;
    a.textContent = texte;
    if (/^https?:/.test(href)) {
        a.target = '_blank';
        a.rel = 'noopener';
    }
    return a;
}

async function demarrer() {
    if (!(await pret)) return; // pas membre (renvoi vers pts.html) ou outil indisponible (message affiché)
    const statut = document.getElementById('pts-coll-etat');
    const zone = document.getElementById('builder');
    if (!statut || !zone) return;
    const dire = (...morceaux) => statut.replaceChildren(...morceaux);
    const suite = [
        t`, connecte-la à ton compte, puis ouvre `,
        lien('packtasmall.fr', 'https://www.packtasmall.fr'),
        t` : tes cartes arrivent ici en moins d’une minute. Recharge ensuite cette page.`,
    ];
    try {
        const e = await etat();
        if (!e.debloque) return; // la garde de la page renvoie déjà vers pts.html
        const col = await maCollection();
        if (!col?.roster?.length) {
            dire(
                t`Ta collection n’est pas encore là. `,
                lien(t`Télécharge l’extension PTS Companion`, EXTENSION),
                ...suite,
            );
            return;
        }
        const donnees = preparer(col);
        if (!donnees) {
            dire(
                t`Ta collection date de la Saison 1 ou vient d’une ancienne version de l’extension. `,
                lien(t`Télécharge PTS Companion 0.3`, EXTENSION),
                ...suite,
            );
            return;
        }
        if (!donnees.cards.length) {
            dire(t`Ta collection a été reçue, mais aucune carte n’a été reconnue. Préviens-nous sur le Discord.`);
            return;
        }
        document.getElementById('pts-coll').textContent = JSON.stringify(donnees);
        if (typeof window.__ptsLancer !== 'function') throw new Error('builder absent');
        window.__ptsLancer();
        zone.style.display = '';
        const maj = dateLisible(col.updated_at);
        const n = donnees.cards.length;
        dire(maj ? t`Ta collection : ${n} cartes, à jour du ${maj}.` : t`Ta collection : ${n} cartes.`);
    } catch {
        zone.style.display = 'none';
        dire(t`Impossible de charger ta collection pour le moment. Recharge la page dans un instant.`);
    }
}

if (typeof document !== 'undefined') demarrer();
