// Compteur de visites anonyme : ajoute 1 au total du jour dans Supabase (fonction compter_visite).
// Une « connexion » = une arrivée, ou un retour après 30 minutes ; recharger la page n'ajoute qu'une « ouverture ».
// Rien sur la personne n'est envoyé : le navigateur retient seulement l'heure de sa dernière visite. Une panne ne gêne jamais la page.
import { PTS_CONFIG } from './pts-config.js';

const CLE = 'udpt-visites'; // { page: heure de la dernière ouverture }
const PAUSE = 30 * 60000;
export const CLE_IGNORER = 'udpt-visites-ignorer'; // posée par la page Statistiques : l'admin n'est pas compté

export function compter(page) {
    try {
        const enLigne = /^(www\.)?undocpourtous\.com$/.test(location.hostname);
        if (!enLigne || navigator.webdriver) return; // ni tests, ni serveur local, ni robots
        let vus = {};
        let memoire = true;
        try {
            if (localStorage.getItem(CLE_IGNORER)) return;
            vus = JSON.parse(localStorage.getItem(CLE) || '{}') || {};
        } catch {
            memoire = false; // stockage coupé : on compte l'ouverture, pas une connexion
        }
        const maintenant = Date.now();
        const nouveau = (cle) => memoire && !(maintenant - vus[cle] < PAUSE);
        const corps = { p_page: page, p_connexion_page: nouveau(page), p_connexion_site: nouveau('site') };
        if (memoire) localStorage.setItem(CLE, JSON.stringify({ ...vus, [page]: maintenant, site: maintenant }));
        fetch(`${PTS_CONFIG.SUPABASE_URL}/rest/v1/rpc/compter_visite`, {
            method: 'POST',
            keepalive: true,
            headers: { apikey: PTS_CONFIG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify(corps),
        }).catch(() => {});
    } catch {
        /* jamais bloquant */
    }
}

// Pages publiques : comptées à l'ouverture. Les outils réservés le sont une fois affichés (pts-outil.js, pts-combats.js).
const PAGES = { '/': 'accueil', '/index': 'accueil', '/pts': 'pts' };
if (typeof location !== 'undefined') {
    const page = PAGES[location.pathname.replace(/^\/en\//, '/').replace(/\.html$/, '')];
    if (page) compter(page);
}
