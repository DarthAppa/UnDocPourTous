// Teste les 2 outils Pack ta Small publiés (pages générées par npm run import:pts) :
// - Sécurité : les pages publiques sont des coquilles vides (aucun texte, donnée ou code réservé) ;
//   le contenu vient de la table contenus et seul le code dont le hachage est dans la CSP s'exécute.
// - Encyclopédie V3 : toutes les fiches, explorateur et cartes qui marchent, aucune donnée de l’auteur, aucune erreur JS.
// - Builder V3 : lancé avec la collection DU JOUEUR (lue dans Supabase), jamais celle de l'auteur ;
//   sans collection, ou avec une collection de la Saison 1, un message explique comment l'envoyer (PTS Companion 0.3).
// Usage : npm run test:outils   (captures dans shots/)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { demarrer } from './serveur.mjs';
import { preparer, SESSION, compteur, VUES, texteDebordement, contenusPts } from './faux-supabase.mjs';

const serveur = await demarrer();
const browser = await chromium.launch();
mkdirSync('shots', { recursive: true });
const t = compteur();

const maintenant = new Date().toISOString();
const MEMBRE = { user_id: 'u1', membre: true, verifie_le: maintenant };
// Collection inventée, au format envoyé par PTS Companion 0.3 (30 joueurs, les deux styles)
const ARMES = {
    clap: { Tank: 'heavy_mace', Support: 'locus', Heal: 'sancti', DPS: 'realm', Caller: 'hoj' },
    brawl: { Tank: 'mace_1h', Support: 'ent', Heal: 'redemption', DPS: 'galatines', Caller: 'golem' },
};
const carte = (style, role, i, plus = {}) => ({
    id: `${style}-${role}-${i}`.toLowerCase(),
    name: `TEST ${style} ${role} ${i}`.toUpperCase(),
    overall: 70 + i,
    role,
    variant: 'base',
    fightStyle: style,
    weapon: ARMES[style][role],
    exemplaires: 1,
    fill: { tank: 50, support: 50, heal: 50, dps: 50 },
    guilds: [`Guilde ${i % 3}`],
    card: { stats: { vision: 70 + i, reactivite: 71, mecaniques: 72, constance: 73 } },
    ...plus,
});
const CARTES = ['clap', 'brawl'].flatMap((style) => [
    ...[...Array(5).keys()].map((i) => carte(style, 'Tank', i)),
    ...[...Array(5).keys()].map((i) => carte(style, 'Support', i)),
    ...[...Array(5).keys()].map((i) => carte(style, 'Heal', i)),
    ...[...Array(9).keys()].map((i) => carte(style, 'DPS', i, i ? {} : { weapon: 'arme-du-futur' })),
    carte(style, 'Caller', 9, { variant: 'caller', callerStats: { macro: 80, micro: 80, mental: 80, motivation: 80 } }),
]);
const COLLECTION = {
    player_id: '123456',
    updated_at: '2026-12-29T20:00:00Z',
    meta: { _format: 3, 'clap-tank-4': { niveau: 2, note: 79, stats: [80, 81, 82, 83] } },
    // Une carte illisible et un nom piégé : ignorée pour l'une, affiché en texte pour l'autre
    roster: [
        ...CARTES,
        { id: 'cassee', name: 'CASSEE', overall: 'x' },
        carte('clap', 'Tank', 8, { name: '<img src=x onerror=window.__xss=1>' }),
    ],
};
const COLLECTION_S1 = {
    player_id: '123456',
    updated_at: '2026-10-14T08:00:00Z',
    meta: {},
    roster: [{ id: 'fannch', role: 'dps', weapon1: 'brim', overall: 87 }],
};

// Contenu réservé préparé par npm run import:pts (contenus-prives/, absent en CI : tests fonctionnels ignorés)
const CONTENUS = contenusPts();
const coquille = (page) => {
    const html = readFileSync(`dist/${page}`, 'utf8');
    const m = html.match(/<div id="pts-outil" data-slug="([^"]+)" data-parts="(\d+)" data-csp-scripts="([^"]*)">/);
    return { html, slug: m?.[1], parts: Number(m?.[2]), hachages: m?.[3].split(' ').filter(Boolean) ?? [] };
};
const charge = (c) => {
    const lignes = Array.from({ length: c.parts }, (_, i) => CONTENUS.find((x) => x.slug === `${c.slug}-${i + 1}`));
    return lignes.every(Boolean) ? JSON.parse(lignes.map((l) => l.html).join('')) : null;
};

try {
    console.log('\n[pages publiques : aucun contenu réservé]');
    for (const page of [
        'pts-encyclopedie.html',
        'en/pts-encyclopedie.html',
        'pts-builder.html',
        'en/pts-builder.html',
    ]) {
        const c = coquille(page);
        t.verif(
            Boolean(c.slug && c.parts >= 1),
            `${page} : coquille avec slug versionné (${c.slug}, ${c.parts} partie(s))`,
        );
        t.verif(c.html.length < 120_000, `${page} : page légère (${Math.round(c.html.length / 1024)} Ko)`);
        t.verif(!/type="application\/json"/.test(c.html), `${page} : aucun bloc de données dans la page`);
        const corps = c.html.slice(c.html.indexOf('<body>'));
        t.verif(!/<script/i.test(corps), `${page} : aucun script dans le corps de la page`);
        t.verif(
            !/SEBASTIEN|FANNCH|7V3N|AHOUAHOU|Maths des combats|Meta Recruteur/.test(c.html),
            `${page} : aucun nom de carte, compo ou chapitre`,
        );
        const csp = c.html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
        t.verif(
            c.hachages.length > 0 && c.hachages.every((h) => csp.includes(`'${h}'`)),
            `${page} : le code autorisé (${c.hachages.length} script(s)) est dans la CSP`,
        );
        t.verif(
            !/script-src[^;]*unsafe-(inline|eval)/.test(csp),
            `${page} : CSP sans unsafe-inline ni unsafe-eval pour les scripts`,
        );
    }

    const avecContenu = CONTENUS.length > 0;
    if (!avecContenu) console.log('  - contenu réservé absent (CI) : tests fonctionnels des outils ignorés');
    const encyclo = charge(coquille('pts-encyclopedie.html'));
    const builder = charge(coquille('pts-builder.html'));
    if (avecContenu) {
        console.log('\n[contenu réservé (contenus-prives/pts)]');
        t.verif(
            Boolean(encyclo && builder),
            'contenu réservé à jour pour les deux pages (même version que les coquilles)',
        );
        const e = JSON.stringify(encyclo ?? {});
        t.verif(/Encyclopédie V3/.test(e) && !/Partie 1/.test(e), 'encyclopédie : version V3');
        t.verif(
            Object.keys(encyclo?.donnees ?? {})
                .sort()
                .join() === 'pts-cartes,pts-ex,pts-img',
            'encyclopédie : seulement les données utiles à la page',
        );
        t.verif(
            !/245624651600887808|playId|AHOUAHOU|Meta Recruteur|cdn\.discordapp/.test(e),
            'encyclopédie : ni compte, ni compos de l’auteur',
        );
        const b = JSON.stringify(builder ?? {});
        t.verif(/Builder V3/.test(b) && !/Saison 1|udpt-ancien/.test(b), 'builder : version V3, sans bandeau');
        t.verif(
            builder?.donnees?.['pts-coll'] === '{"cards":[]}' && !/245624651600887808|callerStats\\":\{/.test(b),
            'collection de l’auteur absente',
        );
    }

    console.log('\n[accès]');
    {
        // Membre vérifié mais contenu modifié dans la base avec du code non prévu : rien ne s'exécute
        const c = coquille('pts-encyclopedie.html');
        const piege = JSON.stringify({
            v: 1,
            balisage: '<p id="piege">x</p>',
            donnees: {},
            scripts: ['window.__pirate=1'],
        });
        const p = await browser.newPage();
        p.setDefaultTimeout(15000);
        await preparer(p, {
            serveurUrl: serveur.url,
            faux: {
                session: SESSION,
                tables: {
                    membres_pts: MEMBRE,
                    contenus: Array.from({ length: c.parts }, (_, i) => ({
                        slug: `${c.slug}-${i + 1}`,
                        html: i ? '' : piege,
                    })),
                },
            },
        });
        await p.goto(serveur.url + 'pts-encyclopedie.html', { waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('pts-outil-etat').textContent.includes('Impossible'));
        t.verif(
            !(await p.evaluate(() => window.__pirate)) && !(await p.$('#piege')),
            'code absent de la CSP refusé : rien n’est exécuté ni affiché',
        );
        await p.close();
    }
    {
        // Connecté, membre « périmé » côté navigateur mais la base ne renvoie rien : renvoi vers pts.html
        const p = await browser.newPage();
        await preparer(p, { serveurUrl: serveur.url, faux: { session: SESSION, tables: { membres_pts: MEMBRE } } });
        await p.goto(serveur.url + 'pts-builder.html');
        await p.waitForURL(/pts\.html\?verrou=1/, { timeout: 10000 }).catch(() => {});
        t.verif(p.url().endsWith('pts.html?verrou=1'), 'base sans contenu pour ce compte : renvoi vers pts.html');
        await p.close();
    }

    if (!avecContenu) throw new Error('FIN');

    for (const vp of VUES) {
        console.log(`\n[${vp.nom}]`);
        const ouvrir = async (page, tables) => {
            const p = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            p.setDefaultTimeout(15000);
            const erreurs = [];
            p.on('pageerror', (e) => erreurs.push(e.message));
            const outils = await preparer(p, {
                serveurUrl: serveur.url,
                faux: { session: SESSION, tables: { contenus: CONTENUS, ...tables } },
            });
            await p.goto(serveur.url + page, { waitUntil: 'networkidle' });
            return { p, erreurs, ...outils };
        };

        // Encyclopédie, membre vérifié
        {
            const { p, erreurs, debordement } = await ouvrir('pts-encyclopedie.html', { membres_pts: MEMBRE });
            await p.waitForFunction(() => document.querySelector('#pts-outil .p1'));
            t.verif(p.url().endsWith('pts-encyclopedie.html'), 'encyclopédie ouverte pour un membre vérifié');
            t.verif((await p.$$('#armes article.wf')).length === 78, 'encyclopédie : 78 fiches d’armes');
            await p.fill('#q', 'anti-heal');
            await p.click('#styles [data-t="brawl"]');
            const n = await p.textContent('#count');
            t.verif(/^[1-9]\d* fiches?$/.test(n), `encyclopédie : explorateur filtré (${n})`);
            await p.click('#reset');
            await p.fill('#ccq', 'karjen');
            t.verif((await p.$$('#ccg .cc')).length === 1, 'encyclopédie : recherche de carte');
            const d = await debordement(vp.width);
            t.verif(d.ok, `encyclopédie : ${texteDebordement(d)}`);
            t.verif(!erreurs.length, `encyclopédie : aucune erreur JS ${erreurs.join(' | ')}`);
            await p.screenshot({ path: `shots/pts-encyclopedie-${vp.nom}.png` });
            await p.close();
        }

        // Encyclopédie en anglais : mêmes fiches, aucun texte français oublié, choix de langue
        {
            const { p, erreurs, debordement } = await ouvrir('en/pts-encyclopedie.html', { membres_pts: MEMBRE });
            await p.waitForFunction(() => document.querySelector('#pts-outil .p1'));
            t.verif((await p.$$('#armes article.wf')).length === 78, 'encyclopédie EN : 78 fiches d’armes');
            await p.fill('#q', 'pulse shock');
            const n = await p.textContent('#count');
            t.verif(/^[1-9]\d* sheets?$/.test(n), `encyclopédie EN : sort trouvé par son nom officiel (${n})`);
            const oublis = await p.evaluate(() =>
                document
                    .querySelector('#pts-outil')
                    .innerText.split('\n')
                    .filter((l) =>
                        /[àâçèêëîïôùûœ«]|\b(les|des|une|pour|avec|dans|sur|joueurs?|pendant|recharge)\b/i.test(l),
                    ),
            );
            t.verif(!oublis.length, `encyclopédie EN : aucun texte français ${oublis.slice(0, 3).join(' | ')}`);
            const liens = await p.$$eval('[data-langue]', (a) => a.map((x) => x.getAttribute('href')).join());
            t.verif(liens === '../pts-encyclopedie.html,pts-encyclopedie.html', `encyclopédie EN : FR / EN (${liens})`);
            const d = await debordement(vp.width);
            t.verif(d.ok, `encyclopédie EN : ${texteDebordement(d)}`);
            t.verif(!erreurs.length, `encyclopédie EN : aucune erreur JS ${erreurs.join(' | ')}`);
            await p.screenshot({ path: `shots/en_pts-encyclopedie-${vp.nom}.png` });
            for (const id of ['armes', 'ch13', 'ch14', 'explorer']) {
                await p.evaluate((i) => document.getElementById(i).scrollIntoView({ behavior: 'instant' }), id);
                await p.waitForTimeout(150);
                await p.screenshot({ path: `shots/en_encyclo-${id}-${vp.nom}.png` });
            }
            await p.close();
        }

        // Builder avec la collection du joueur
        {
            const { p, erreurs, debordement } = await ouvrir('pts-builder.html', {
                membres_pts: MEMBRE,
                collections: COLLECTION,
            });
            await p.waitForFunction(() =>
                document.getElementById('pts-coll-etat').textContent.includes('Ta collection'),
            );
            const etat = await p.textContent('#pts-coll-etat');
            t.verif(
                etat.includes(`${CARTES.length + 1} cartes`) && /29 décembre/.test(etat),
                `builder : collection du joueur chargée, carte illisible ignorée — « ${etat.trim()} »`,
            );
            t.verif(await p.isVisible('#builder'), 'builder : affiché une fois la collection chargée');
            await p.click('#opti');
            await p.waitForFunction(() => document.querySelectorAll('#props .prop').length === 3, null, {
                timeout: 60000,
            });
            t.verif(true, 'builder : l’optimiseur propose 3 compos avec la collection du joueur');
            await p.screenshot({ path: `shots/pts-builder-${vp.nom}-compos.png`, fullPage: true });
            await p.click('#props .prop button');
            t.verif(
                (await p.$$('#terrain .pl:not(.vide)')).length === 20,
                'builder : compo de 20 posée sur le terrain',
            );
            await p.click('#style [data-s="brawl"]');
            await p.click('#trous');
            await p.waitForFunction(() => document.querySelectorAll('#terrain .pl:not(.vide)').length === 20, null, {
                timeout: 60000,
            });
            t.verif(true, 'builder : Brawl, « Compléter » remplit les 20 places');
            await p.reload({ waitUntil: 'networkidle' });
            await p.waitForFunction(() => document.querySelectorAll('#terrain .pl:not(.vide)').length === 20);
            const memoire = await p.evaluate(() =>
                Object.keys(localStorage).filter((k) => k.startsWith('pts-builder-v3')),
            );
            t.verif(
                memoire.join() === 'pts-builder-v3-123456',
                'builder : compo gardée après rechargement, par compte de jeu',
            );
            t.verif(!(await p.evaluate(() => window.__xss)), 'builder : un nom piégé reste du texte');
            const d = await debordement(vp.width);
            t.verif(d.ok, `builder : ${texteDebordement(d)}`);
            t.verif(!erreurs.length, `builder : aucune erreur JS ${erreurs.join(' | ')}`);
            await p.screenshot({ path: `shots/pts-builder-${vp.nom}.png`, fullPage: false });
            await p.close();
        }

        // Builder en anglais : même déroulé, aucun texte français oublié (messages, fenêtres, propositions, copie)
        {
            const { p, erreurs, debordement } = await ouvrir('en/pts-builder.html', {
                membres_pts: MEMBRE,
                collections: COLLECTION,
            });
            await p.waitForFunction(() =>
                document.getElementById('pts-coll-etat').textContent.startsWith('Your collection:'),
            );
            const FR =
                /[àâçèêëîïôùûœ«]|\b(les|des|une|pour|avec|dans|sur|joueurs?|cartes?|étoiles?|équipe|arme|manque|places?)\b/i;
            const vus = new Set();
            const lire = async () => {
                const textes = await p.evaluate(() => [
                    document.getElementById('pts-coll-etat').textContent,
                    document.getElementById('pts-outil').innerText,
                    ...[...document.querySelectorAll('#pts-outil :is([aria-label], [title], [placeholder])')].flatMap(
                        (e) => ['aria-label', 'title', 'placeholder'].map((a) => e.getAttribute(a) ?? ''),
                    ),
                ]);
                textes
                    .join('\n')
                    .split('\n')
                    .forEach((l) => vus.add(l));
            };
            const plein = () => document.querySelectorAll('#terrain .pl:not(.vide)').length === 20;
            await lire();
            await p.click('#opti');
            await p.waitForFunction(() => document.querySelectorAll('#props .prop').length === 3, null, {
                timeout: 60000,
            });
            await lire();
            await p.click('#props .prop button');
            await lire();
            await p.click('#terrain .pl:not(.vide) .plb');
            await lire();
            await p.screenshot({ path: `shots/en_pts-builder-fenetre-${vp.nom}.png` });
            await p.click('#fenC .fh button');
            await p.click('#terrain .pl:not(.vide) .plx button:last-child');
            await lire();
            await p.click('#copier');
            await p.waitForTimeout(200);
            await lire();
            if (await p.isVisible('#fenC textarea')) await p.click('#fenC .fh button');
            await p.click('#style [data-s="brawl"]');
            await p.click('#trous');
            await p.waitForFunction(plein, null, { timeout: 60000 });
            await lire();
            const oublis = [...vus].filter((l) => FR.test(l.replace(/Français/g, '')));
            t.verif(!oublis.length, `builder EN : aucun texte français ${oublis.slice(0, 5).join(' | ')}`);
            t.verif(!(await p.evaluate(() => window.__xss)), 'builder EN : un nom piégé reste du texte');
            const d = await debordement(vp.width);
            t.verif(d.ok, `builder EN : ${texteDebordement(d)}`);
            t.verif(!erreurs.length, `builder EN : aucune erreur JS ${erreurs.join(' | ')}`);
            await p.screenshot({ path: `shots/en_pts-builder-${vp.nom}.png`, fullPage: true });
            await p.close();
        }

        // Builder sans collection, ou avec une collection de la Saison 1
        for (const [nom, tables, attendu] of [
            ['sans collection', {}, 'pas encore là'],
            ['collection de la Saison 1', { collections: COLLECTION_S1 }, 'Saison 1'],
        ]) {
            const { p, erreurs } = await ouvrir('pts-builder.html', { membres_pts: MEMBRE, ...tables });
            await p.waitForFunction(() =>
                document.getElementById('pts-coll-etat').textContent.includes('PTS Companion'),
            );
            const etat = await p.textContent('#pts-coll-etat');
            const zip = await p.getAttribute('#pts-coll-etat a', 'href');
            t.verif(
                !(await p.isVisible('#builder')) && etat.includes(attendu) && zip.endsWith('pts-companion-0.3.0.zip'),
                `${nom} : builder masqué, lien vers PTS Companion 0.3`,
            );
            t.verif(!erreurs.length, `${nom} : aucune erreur JS ${erreurs.join(' | ')}`);
            await p.close();
        }
    }
} catch (e) {
    if (e.message !== 'FIN') t.verif(false, `test interrompu : ${e.message.split('\n')[0]}`);
} finally {
    await browser.close();
    serveur.fermer();
}
console.log(t.echecs ? `\n${t.echecs} test(s) en échec.` : '\nTous les tests passent.');
process.exit(t.echecs ? 1 : 0);
