// Choix de la langue, avant l'affichage (script classique dans le <head>, avant adresse.js).
// - Clic sur FR / EN : le choix est retenu dans ce navigateur et appliqué aux visites suivantes.
// - Sans choix : une personne dont le navigateur n'est pas en français arrive sur la version anglaise.
// Seulement sur les pages qui existent dans les deux langues (liens hreflang), et jamais pendant un retour de
// connexion (?code=…), ni pour un robot : les moteurs de recherche doivent voir les deux versions.
(function () {
    'use strict';
    const CLE = 'udpt-langue';
    const anglais = document.documentElement.lang === 'en';

    document.addEventListener('click', function (e) {
        const lien = e.target.closest && e.target.closest('a[data-langue]');
        if (!lien) return;
        const q = new URLSearchParams(location.search);
        if (q.has('retour')) lien.search = location.search; // page demandée avant la connexion
        try {
            localStorage.setItem(CLE, lien.dataset.langue);
        } catch {
            /* stockage coupé : le lien marche quand même */
        }
    });

    if (!document.querySelector('link[hreflang="en"]')) return;
    const p = new URLSearchParams(location.search);
    if (p.has('code') || p.has('error') || p.has('error_description') || /access_token|error=/.test(location.hash))
        return;
    let choix = null;
    try {
        choix = localStorage.getItem(CLE);
    } catch {
        /* stockage coupé */
    }
    if (choix !== 'fr' && choix !== 'en') {
        if (anglais || navigator.webdriver || /bot|crawl|spider|slurp|preview|lighthouse/i.test(navigator.userAgent))
            return;
        const premiere = (navigator.languages && navigator.languages[0]) || navigator.language || 'fr';
        choix = premiere.toLowerCase().indexOf('fr') === 0 ? 'fr' : 'en';
    }
    if ((choix === 'en') === anglais) return;
    const chemin = anglais ? location.pathname.replace(/^\/en\//, '/') : '/en' + location.pathname;
    location.replace(chemin + location.search + location.hash);
})();
