// Teste le compteur de visites (visites.js) et la page privée « Statistiques ».
// Usage : npm run test:visites   (sur dist/)
import { chromium } from 'playwright';
import { demarrer } from './serveur.mjs';
import { preparer, SESSION, compteur, VUES, texteDebordement } from './faux-supabase.mjs';

const t = compteur();
console.log('\n[compteur]');
{
    const envois = [];
    const stock = new Map();
    const decor = (o) => {
        for (const [k, value] of Object.entries(o))
            Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
    };
    const lieu = (hostname, pathname = '/autre') => decor({ location: { hostname, pathname } });
    const stockage = { getItem: (k) => stock.get(k) ?? null, setItem: (k, v) => stock.set(k, String(v)) };
    decor({
        navigator: { webdriver: false },
        localStorage: stockage,
        fetch: async (url, o) => envois.push({ url, corps: JSON.parse(o.body), entetes: o.headers }),
    });
    lieu('undocpourtous.com', '/pts.html');
    const { compter, CLE_IGNORER } = await import('../public/assets/js/visites.js');
    t.verif(
        envois.length === 1 && envois[0].corps.p_page === 'pts' && envois[0].corps.p_connexion_site,
        'page publique comptée toute seule',
    );
    compter('builder');
    compter('builder');
    t.verif(
        envois[1].corps.p_connexion_page && !envois[1].corps.p_connexion_site && !envois[2].corps.p_connexion_page,
        'recharger ajoute une ouverture, pas une connexion',
    );
    t.verif(
        Object.keys(envois[1].corps).length === 3 && !envois[1].entetes.Authorization,
        'rien sur la personne n’est envoyé',
    );
    t.verif(
        [...stock.values()].every((v) => /^\{("\w+":\d+,?)+\}$/.test(v)),
        'le navigateur ne garde que des heures de visite',
    );
    const vrai = Date.now;
    Date.now = () => vrai() + 31 * 60000;
    compter('builder');
    Date.now = vrai;
    t.verif(
        envois[3].corps.p_connexion_page && envois[3].corps.p_connexion_site,
        'retour après 31 minutes : nouvelle connexion',
    );
    stock.clear();
    const n = envois.length;
    lieu('localhost');
    compter('builder');
    lieu('undocpourtous.com');
    decor({ navigator: { webdriver: true } });
    compter('builder');
    decor({ navigator: { webdriver: false } });
    stock.set(CLE_IGNORER, '1');
    compter('builder');
    t.verif(envois.length === n, 'ni en local, ni pour un robot, ni pour l’administrateur');
    decor({
        localStorage: {
            getItem() {
                throw new Error('refus');
            },
            setItem() {},
        },
    });
    compter('builder');
    t.verif(
        envois.length === n + 1 && !envois[n].corps.p_connexion_page,
        'stockage coupé : ouverture comptée, sans erreur',
    );
    decor({
        fetch: () => {
            throw new Error('panne');
        },
    });
    compter('builder');
    t.verif(true, 'panne réseau : la page continue');
}

const STATS = {
    depart: 142,
    connexions: 8,
    ouvertures: 1234,
    visites: [
        ['2026-12-30', 'site', 20, 6],
        ['2026-12-30', 'builder', 5, 3],
        ['2026-12-29', 'site', 4, 2],
    ],
};
const serveur = await demarrer();
const browser = await chromium.launch();
try {
    for (const vp of VUES) {
        console.log(`\n[${vp.nom}]`);
        const ouvrir = async (stats, session = SESSION) => {
            const p = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            p.setDefaultTimeout(15000);
            const erreurs = [];
            p.on('pageerror', (e) => erreurs.push(e.message));
            const outils = await preparer(p, {
                serveurUrl: serveur.url,
                faux: { session, rpc: { mes_statistiques: stats } },
            });
            await p.goto(serveur.url + 'statistiques.html');
            return { p, erreurs, ...outils };
        };
        const { p, erreurs, debordement } = await ouvrir(STATS);
        await p.waitForSelector('#st-contenu:not([hidden])');
        t.verif((await p.textContent('#st-total')) === '150', 'compteur : 142 + 8 connexions');
        const l = await p.$$eval('#st-jours tr', (x) => x.map((r) => [...r.children].map((c) => c.textContent)));
        t.verif(
            l.length === 2 && l[0][1] === '6' && l[0][5] === '3' && l[1][1] === '2' && l[1][5] === '—',
            'tableau jour par jour',
        );
        const d = await debordement(vp.width);
        t.verif(d.ok, texteDebordement(d));
        t.verif(!erreurs.length, `aucune erreur JS ${erreurs.join(' | ')}`);
        await p.screenshot({ path: `shots/statistiques-${vp.nom}-pleine.png`, fullPage: true });
        await p.close();
        for (const [nom, session] of [
            ['autre compte', SESSION],
            ['visiteur', null],
        ]) {
            const x = await ouvrir(null, session);
            await x.p.waitForFunction(() => document.getElementById('st-statut').textContent.includes('réservée'));
            t.verif(
                !(await x.p.isVisible('#st-contenu')) && !x.erreurs.length,
                `${nom} : page réservée, rien d’affiché`,
            );
            await x.p.close();
        }
    }
} catch (e) {
    t.verif(false, `test interrompu : ${e.message.split('\n')[0]}`);
} finally {
    await browser.close();
    serveur.fermer();
}
console.log(t.echecs ? `\n${t.echecs} test(s) en échec.` : '\nTous les tests passent.');
process.exit(t.echecs ? 1 : 0);
