// Teste la page « Mes combats » (pts-combats.html) : calculs (taux, marges, compos, armes, constats), accès réservé,
// affichage avec des combats inventés, filtres, plusieurs comptes, noms piégés, absence de combats.
// Usage : npm run test:combats   (captures dans shots/)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { demarrer } from './serveur.mjs';
import { preparer, SESSION, compteur, VUES, texteDebordement } from './faux-supabase.mjs';
import { taux, ecart, compos, constats, mesArmes, armesAdverses } from '../public/assets/js/pts-combats-calcul.js';

const t = compteur();
const PIEGE = '<img src=x onerror=window.__xss=1>';

// ---------- Combats inventés ----------
const BASE = [
    'caller:hoj',
    'tank:ga',
    'tank:ga',
    'tank:hoj',
    'tank:mace_1h',
    'support:locus',
    'support:ent',
    'support:oaths',
    'support:bedrock',
    'heal:sancti',
    'heal:sancti',
    'heal:blight',
    'heal:fallen',
];
const VIEUX = ['dps:perma', 'dps:perma', 'dps:hellfire', 'dps:hellfire', 'dps:spiked', 'dps:realm', 'dps:realm'];
const NEUF = ['dps:brim', 'dps:brim', 'dps:brim', 'dps:longbow', 'dps:longbow', 'dps:longbow', 'dps:spiked'];
const combat = (i, { res, style = 'clap', dps = NEUF, mort = res === 'victoire' ? 'lui' : 'moi', moi = 'clap' }) => ({
    id: `c${i}`,
    le: new Date(Date.UTC(2026, 11, 27, 10, i * 10)).toISOString(),
    res,
    duree: 120,
    moi: { nom: 'Moi', style: moi, note: 78 },
    lui: { nom: i % 7 ? `Rival ${i}` : PIEGE, style, note: 77 },
    cartes: [...BASE, ...dps].map((x, k) => [
        `J${k}`,
        ...x.split(':'),
        1000,
        x.startsWith('heal') ? 9000 : 0,
        k % 3 ? 0 : 1,
        0,
    ]),
    adverses: [
        'caller:golem',
        'tank:ga',
        `dps:${style === 'clap' ? 'brim' : 'galatines'}`,
        'heal:sancti',
        'support:ent',
        'dps:arme_du_futur',
        'tank:sob',
    ].map((x) => x.split(':')),
    premier_mort: mort,
    engage_moi: { t: 10, morts: 0, touches: 4 },
    engage_lui: { t: i % 4 < 2 ? 8 : 12, morts: res === 'victoire' ? 0 : 2, touches: 5 },
});
// 20 combats d'une vieille compo (10 victoires), puis 40 de la nouvelle : 18/20 contre Brawl, 6/20 contre Clap, et 1 nul
const COMBATS = [];
for (let i = 0; i < 20; i++)
    COMBATS.push(combat(i, { res: i % 2 ? 'victoire' : 'defaite', dps: VIEUX, style: i % 4 < 2 ? 'clap' : 'brawl' }));
for (let i = 0; i < 20; i++) COMBATS.push(combat(20 + i, { res: i < 18 ? 'victoire' : 'defaite', style: 'brawl' }));
for (let i = 0; i < 20; i++)
    COMBATS.push(
        combat(40 + i, {
            res: i < 6 ? 'victoire' : 'defaite',
            dps: i === 3 ? [...NEUF.slice(0, 6), 'dps:realm'] : NEUF,
        }),
    );
COMBATS.push(combat(60, { res: 'nul', mort: null }));
COMBATS.reverse();

console.log('\n[calculs]');
{
    const x = taux(COMBATS.filter((c) => c.res !== 'nul').slice(0, 20));
    t.verif(
        x.n === 20 &&
            x.v === 6 &&
            Math.abs(x.p - 0.3) < 1e-9 &&
            Math.abs(x.bas - 0.1455) < 1e-3 &&
            Math.abs(x.haut - 0.519) < 1e-3,
        'taux 6 sur 20 : 30 %, marge 15 à 52 % (Wilson)',
    );
    const v = (n, k) => taux([...Array(n)].map((_, i) => ({ res: i < k ? 'victoire' : 'defaite' })));
    t.verif(
        taux([]).p === null && v(3, 3).haut === 1 && v(3, 3).bas < 0.5,
        'aucun combat, 3 sur 3 : pas de fausse certitude',
    );
    t.verif(taux([{ res: 'nul' }, { res: 'nul' }]).p === 0.5, 'un nul compte pour une demi-victoire');
    t.verif(
        Math.abs(ecart(v(100, 60), v(100, 40))) > 1.96 &&
            Math.abs(ecart(v(20, 11), v(20, 9))) < 1.96 &&
            ecart(v(5, 0), v(5, 0)) === 0,
        'écart : 60/40 sur 100 est net, 55/45 sur 20 ne l’est pas',
    );
    const g = compos(COMBATS);
    t.verif(
        g.length === 2 && g[0].combats.length === 41 && g[1].combats.length === 20,
        'compos : 2 groupes, une seule arme changée reste dans le même',
    );
    t.verif(g[0].dps[0].join() === 'brim,3', 'compos : la plus récente d’abord, armes DPS comptées');
    const k = constats(COMBATS);
    t.verif(
        k[0].cle === 'mort' && k[0].net && k.find((x2) => x2.cle === 'style')?.net,
        'constats : premier mort et style adverse nets',
    );
    t.verif(
        k.find((x2) => x2.cle === 'premier') && !k.find((x2) => x2.cle === 'premier').net,
        'constats : engager en premier, pas d’écart net',
    );
    t.verif(constats(COMBATS.slice(0, 8)).length === 0, 'constats : rien avec 8 combats');
    const a = mesArmes(COMBATS).find((x2) => x2.arme === 'brim');
    t.verif(
        a.avec.n === 41 && a.sans.n === 20 && Math.round(a.degats) === 1000,
        'armes : avec, sans, dégâts moyens par carte',
    );
    t.verif(armesAdverses(COMBATS)[0].arme === 'brim', 'armes adverses : la plus difficile en premier');
}

const serveur = await demarrer();
const browser = await chromium.launch();
mkdirSync('shots', { recursive: true });
const MEMBRE = { user_id: 'u1', membre: true, verifie_le: new Date().toISOString() };
const COMPTES = [
    { player_id: '1', username: 'principal', last_sync: '2026-12-29T20:00:00Z' },
    { player_id: '2', username: 'second', last_sync: '2026-12-28T20:00:00Z' },
];
const ouvrir = async (vp, tables, combats, session = SESSION, page = 'pts-combats.html') => {
    const p = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    p.setDefaultTimeout(15000);
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const outils = await preparer(p, {
        serveurUrl: serveur.url,
        faux: { session, tables, rpc: { mes_combats: combats } },
    });
    await p.goto(serveur.url + page);
    return { p, erreurs, ...outils };
};
try {
    console.log('\n[accès]');
    for (const [nom, session, tables] of [
        ['visiteur', null, {}],
        ['connecté mais pas membre', SESSION, {}],
    ]) {
        const { p } = await ouvrir(VUES[0], tables, COMBATS, session);
        await p.waitForURL(/pts\.html\?verrou=1|\/pts\?verrou=1/).catch(() => {});
        t.verif(/verrou=1/.test(p.url()), `${nom} : renvoi vers la page Pack ta Small`);
        await p.close();
    }
    for (const vp of VUES) {
        console.log(`\n[${vp.nom}]`);
        const { p, erreurs, debordement } = await ouvrir(vp, { membres_pts: MEMBRE, pts_accounts: COMPTES }, COMBATS);
        await p.waitForSelector('#mc-contenu:not([hidden])');
        t.verif(
            (await p.textContent('#mc-detail')).startsWith('34 victoires, 26 défaites, 1 nul sur 61 combats'),
            'bilan : victoires, défaites, nuls',
        );
        t.verif(
            (await p.$$('#mc-compos .mc-compo')).length === 2 &&
                (await p.textContent('#mc-compos h3')) === 'Brim + Longbow',
            'compos : deux cartes, nommées par leurs armes',
        );
        const duels = await p.textContent('#mc-compos .mc-compo');
        t.verif(
            /Contre un Brawl90 %/.test(duels) && /Contre un Clap31 %/.test(duels),
            'compo : taux contre Brawl et contre Clap',
        );
        t.verif((await p.textContent('#mc-constats')).includes('Premier mort chez lui'), 'constats affichés');
        const d = await debordement(vp.width);
        t.verif(d.ok, texteDebordement(d));
        await p.screenshot({ path: `shots/pts-combats-${vp.nom}.png`, fullPage: true });
        await p.click('[data-filtre="style"][data-valeur="brawl"]');
        await p.click('[data-filtre="nombre"][data-valeur="50"]');
        t.verif(
            /sur 25 combats/.test(await p.textContent('#mc-detail')) &&
                (await p.getAttribute('[data-valeur="brawl"]', 'aria-pressed')) === 'true',
            'filtres : style adverse et nombre de combats',
        );
        await p.selectOption('#mc-compte', '2');
        await p.waitForFunction(() => window.__APPELS__.filter((a) => a.nom === 'mes_combats').length === 2);
        t.verif(true, 'deux comptes de jeu : on peut passer de l’un à l’autre');
        t.verif(
            !(await p.evaluate(() => window.__xss)) && !erreurs.length,
            `nom piégé affiché en texte, aucune erreur JS ${erreurs.join(' | ')}`,
        );
        await p.close();

        // Version anglaise : mêmes chiffres, aucun texte français oublié
        const FR = /[àâçèêëîïôùûœ«]|\b(les|des|une|pour|avec|dans|sur|contre|combats?|armes?|taux|du|au|le)\b/i;
        const compte = { membres_pts: MEMBRE, pts_accounts: COMPTES };
        const en = await ouvrir(vp, compte, COMBATS, SESSION, 'en/pts-combats.html');
        await en.p.waitForSelector('#mc-contenu:not([hidden])');
        t.verif(
            (await en.p.textContent('#mc-detail')).startsWith(
                '34 wins, 26 losses, 1 draw out of 61 fights, from 27 December',
            ),
            `EN : bilan « ${await en.p.textContent('#mc-detail')} »`,
        );
        const texte = await en.p.evaluate(() => {
            document.querySelectorAll('details').forEach((x) => (x.open = true));
            return document.querySelector('main').innerText;
        });
        const oublis = texte.split('\n').filter((l) => FR.test(l));
        t.verif(!oublis.length, `EN : aucun texte français ${oublis.slice(0, 5).join(' | ')}`);
        t.verif((await en.debordement(vp.width)).ok && !en.erreurs.length, 'EN : rien ne dépasse, aucune erreur JS');
        await en.p.screenshot({ path: `shots/en_pts-combats-${vp.nom}.png`, fullPage: true });
        await en.p.close();
        const enVide = await ouvrir(vp, compte, [], SESSION, 'en/pts-combats.html');
        await enVide.p.waitForFunction(() =>
            document.getElementById('mc-statut').textContent.includes('PTS Companion'),
        );
        const zip = await enVide.p.getAttribute('#mc-statut a', 'href');
        t.verif(
            !FR.test(await enVide.p.textContent('#mc-statut')) && zip.startsWith('../telechargements/'),
            'EN, sans combat : explication en anglais, lien vers l’extension',
        );
        await enVide.p.close();

        const vide = await ouvrir(vp, { membres_pts: MEMBRE, pts_accounts: [COMPTES[0]] }, []);
        await vide.p.waitForFunction(() => document.getElementById('mc-statut').textContent.includes('PTS Companion'));
        t.verif(
            !(await vide.p.isVisible('#mc-contenu')) && !vide.erreurs.length,
            'sans combat : explication et lien vers l’extension',
        );
        await vide.p.close();
    }
} catch (e) {
    t.verif(false, `test interrompu : ${e.message.split('\n')[0]}`);
} finally {
    await browser.close();
    serveur.fermer();
}
console.log(t.echecs ? `\n${t.echecs} test(s) en échec.` : '\nTous les tests passent.');
process.exit(t.echecs ? 1 : 0);
