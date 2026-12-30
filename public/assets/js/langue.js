// Langue de la page : les pages anglaises sont dans /en/ (fabriquées par tools/traduire.mjs, <html lang="en">).
// Textes des scripts : gabarit étiqueté t ; la traduction est dans textes-en.js, les valeurs insérées y sont notées {0}, {1}…
// Une clé sans traduction arrête la construction du site.
import TEXTES from './textes-en.js';

export const ANGLAIS = typeof document !== 'undefined' && document.documentElement.lang === 'en';
export const RACINE = ANGLAIS ? '../' : ''; // chemin vers assets/ et telechargements/
// Pages qui n'existent qu'en français (lu aussi par tools/traduire.mjs) : depuis /en/, elles sont un dossier plus haut
export const SANS_ANGLAIS = new Set([
    'pts-encyclopedie.html',
    'pts-builder.html',
    'pts-combats.html',
    'statistiques.html',
]);
export const versPage = (page) => (SANS_ANGLAIS.has(page) ? RACINE + page : page);
export const LOCALE = ANGLAIS ? 'en-GB' : 'fr-FR'; // dates et nombres

export function t(morceaux, ...valeurs) {
    const cle = morceaux.reduce((a, m, i) => `${a}{${i - 1}}${m}`);
    const modele = (ANGLAIS && TEXTES[cle]) || cle;
    return modele.replace(/\{(\d+)\}/g, (_, i) => String(valeurs[i]));
}
