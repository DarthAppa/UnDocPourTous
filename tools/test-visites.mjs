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

console.log('\n[courbes]');
{
    delete globalThis.location; // les modules suivants ne doivent rien compter
    const { graduations } = await import('../public/assets/js/courbe.js');
    t.verif(
        graduations(0).join() === '0,1' && graduations(7).join() === '0,2,4,6,8' && graduations(130).at(-1) >= 130,
        'graduations rondes et entières',
    );
}
const heure = (h) => new Date(Math.floor(Date.now() / 3600000 - h) * 3600000).toISOString();
const jour = (n) => new Date(Date.now() - n * 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const STATS = {
    depart: 142,
    totaux: [
        ['site', 58, 1234],
        ['encyclopedie', 20, 300],
    ],
    heures: [
        [heure(0), 'site', 6],
        [heure(0), 'encyclopedie', 3],
        [heure(2), 'site', 9],
    ],
    jours: [
        [jour(0), 'site', 15],
        [jour(0), 'encyclopedie', 3],
        [jour(1), 'site', 30],
        [jour(1), 'encyclopedie', 12],
        [jour(3), 'site', 13],
        [jour(3), 'encyclopedie', 5],
    ],
};
{
    const { serie } = await import('../public/assets/js/statistiques.js');
    const s = {
        heures: [],
        jours: [
            ['2026-12-30', 'site', 21],
            ['2026-12-30', 'encyclopedie', 2],
        ],
        avant: [
            ['2026-12-26', 4],
            ['2026-12-29', 77],
        ],
    };
    const le = new Date('2026-12-30T12:00:00Z');
    const j = serie(s, '7j', ['site', 'encyclopedie'], le);
    t.verif(
        j.map((x) => x.valeurs[0]).join() === ',,4,0,0,77,21' && j.map((x) => x.valeurs[1]).join() === ',,,,,,2',
        'avant le compteur : inscriptions sur la courbe du site seulement',
    );
    t.verif(
        /29 décembre \(inscriptions\)/.test(j[5].nom) && !/inscriptions/.test(j[6].nom),
        'jours d’inscriptions signalés',
    );
    t.verif(serie(s, '12m', ['site'], le).at(-1).valeurs[0] === 102, 'mois : inscriptions et connexions additionnées');
    t.verif(
        serie(s, '24h', ['site'], le).every((x) => x.valeurs[0] !== 77),
        '24 heures : pas d’inscriptions, l’heure est inconnue',
    );
}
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
        t.verif(
            (await p.textContent('#st-encyclopedie')) === '162' && (await p.textContent('#st-site')) === '200',
            'deux compteurs, départ à 142',
        );
        t.verif(
            /Aujourd’hui : 3 · hier : 12/.test(await p.textContent('#st-encyclopedie-note')),
            'aujourd’hui et hier',
        );
        const l = await p.$$eval('#st-jours tr', (x) => x.map((r) => [...r.children].map((c) => c.textContent)));
        t.verif(l.length === 3 && l[0][1] === '15' && l[1][4] === '12', 'tableau jour par jour');
        const legende = () => p.textContent('#st-legende');
        t.verif(/site : 15 .*Encyclopédie : 3 /.test(await legende()), 'courbe 24 heures');
        await p.click('[data-valeur="7j"]');
        t.verif(
            /site : 58 .*Encyclopédie : 20 /.test(await legende()) && (await p.$$('.cb-ligne')).length === 2,
            'courbe 7 jours',
        );
        await p.focus('.cb-svg');
        await p.keyboard.press('ArrowLeft');
        t.verif(/site : 30.*Encyclopédie : 12/.test(await p.textContent('.cb-bulle')), 'valeurs lisibles au clavier');
        await p.waitForTimeout(700); // fin du défilement doux
        await p.hover('.cb-svg', { position: { x: 50, y: 80 } });
        t.verif(
            /pas encore compté/.test(await p.textContent('.cb-bulle')),
            'survol : pas de faux zéro avant le début du comptage',
        );
        const d = await debordement(vp.width);
        t.verif(d.ok, texteDebordement(d));
        t.verif(!erreurs.length, `aucune erreur JS ${erreurs.join(' | ')}`);
        await p.screenshot({ path: `shots/statistiques-${vp.nom}-pleine.png`, fullPage: true });
        for (const v of ['30j', '12m', 'builder']) await p.click(`[data-valeur="${v}"]`);
        t.verif(/Builder : 0 /.test(await legende()) && !erreurs.length, 'autres périodes et pages, sans erreur');
        await p.close();
        const neuf = await ouvrir({ depart: 142, totaux: [], heures: [], jours: [] });
        await neuf.p.waitForSelector('#st-contenu:not([hidden])');
        t.verif(
            (await neuf.p.textContent('#st-site')) === '142' &&
                (await neuf.p.isVisible('#st-vide')) &&
                !neuf.erreurs.length,
            'aucune connexion encore : 142, sans erreur',
        );
        await neuf.p.close();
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
