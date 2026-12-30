// Teste la version anglaise (dist/en/) et le choix de la langue (langue-auto.js, langue.js) :
// bouton FR / EN, langue du navigateur à la première visite, choix retenu, retours de connexion jamais redirigés,
// aucune page anglaise avec du français oublié, fichier manquant ou débordement à 360 / 390 / 1280 px.
// Usage : npm run test:langue   (après npm run build)
import { readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { demarrer } from './serveur.mjs';
import { preparer, SESSION, compteur, cleSession } from './faux-supabase.mjs';

const serveur = await demarrer();
const browser = await chromium.launch();
const t = compteur();
const PAGES = readdirSync('dist/en').filter((f) => f.endsWith('.html'));

// `humain` : navigator.webdriver éteint, comme chez un vrai visiteur (sinon pas de redirection automatique)
async function ouvrir({ locale = 'fr-FR', humain = true, largeur = 1280, faux = {} } = {}) {
    const contexte = await browser.newContext({ locale, viewport: { width: largeur, height: 900 } });
    if (humain) await contexte.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
    const p = await contexte.newPage();
    p.setDefaultTimeout(15000);
    const soucis = [];
    p.on('pageerror', (e) => soucis.push(e.message));
    p.on('response', (r) => {
        if (r.status() >= 400 && r.url().startsWith(serveur.url)) soucis.push(`${r.status()} ${r.url()}`);
    });
    await preparer(p, { serveurUrl: serveur.url, faux });
    const aller = async (chemin) => {
        await p.goto(`${serveur.url}${chemin}`, { waitUntil: 'networkidle' }).catch(() => {});
        await p.waitForLoadState('networkidle');
        return chemin2();
    };
    const chemin2 = () => p.evaluate(() => location.pathname + location.search);
    return { p, contexte, soucis, aller, chemin: chemin2 };
}

console.log('\n[première visite]');
for (const [locale, attendu] of [
    ['fr-FR', '/albion.html?a=1'],
    ['fr-CA', '/albion.html?a=1'],
    ['en-US', '/en/albion.html?a=1'],
    ['de-DE', '/en/albion.html?a=1'],
]) {
    const { contexte, aller } = await ouvrir({ locale });
    const ici = await aller('albion.html?a=1');
    t.verif(ici === attendu, `navigateur ${locale} → ${ici}`);
    await contexte.close();
}
{
    const { contexte, aller } = await ouvrir({ locale: 'fr-FR' });
    t.verif((await aller('en/pts.html')) === '/en/pts.html', 'lien anglais partagé : reste en anglais');
    await contexte.close();
}
{
    const { contexte, aller } = await ouvrir({ locale: 'en-US' });
    for (const q of ['?code=abc', '?error=access_denied'])
        t.verif((await aller(`connexion-pts.html${q}`)).startsWith('/connexion-pts.html'), `retour de connexion ${q}`);
    t.verif((await aller('statistiques.html')).startsWith('/statistiques'), 'page sans version anglaise : en place');
    await contexte.close();
}

console.log('\n[bouton FR / EN]');
{
    const { p, contexte, aller, chemin } = await ouvrir({ locale: 'fr-FR' });
    await aller('albion.html');
    await p.click('[data-langue="en"]');
    await p.waitForURL('**/en/albion.html');
    t.verif((await p.getAttribute('html', 'lang')) === 'en', 'EN : même page, en anglais');
    t.verif((await p.locator('[data-langue="en"]').getAttribute('aria-current')) === 'true', 'EN marqué comme actif');
    t.verif((await aller('pts.html')) === '/en/pts.html', 'choix EN retenu sur une autre page');
    await p.click('[data-langue="fr"]');
    await p.waitForURL((u) => u.pathname === '/pts.html');
    t.verif((await aller('en/index.html')) === '/index.html', 'choix FR retenu, même sur un lien anglais');
    await aller('connexion-pts.html?retour=profil.html');
    await p.click('[data-langue="en"]');
    await p.waitForURL('**/en/connexion-pts.html**');
    t.verif((await chemin()).endsWith('?retour=profil.html'), 'page demandée avant la connexion gardée');
    await contexte.close();
}

console.log('\n[pages anglaises]');
const FRANCAIS = /[àâçèêëîïôùûœ«]|\b(les|des|une|pour|avec|dans|ton|votre|vous|joueurs?|outils?|jeux)\b/i;
for (const largeur of [360, 390, 1280]) {
    const { p, contexte, soucis, aller } = await ouvrir({ humain: false, largeur });
    for (const page of PAGES) {
        await aller(`en/${page}`);
        const r = await p.evaluate(() => ({
            texte: [document.title, document.body.innerText.replace(/Français/gi, '')].join('\n'),
            large: document.documentElement.scrollWidth - innerWidth,
            choix: document.querySelector('[data-langues]')?.getBoundingClientRect().right <= innerWidth,
            images: [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src),
        }));
        const oubli = r.texte.split('\n').find((l) => FRANCAIS.test(l));
        t.verif(!oubli, `${page} (${largeur}px) : tout en anglais${oubli ? ` — reste « ${oubli} »` : ''}`);
        t.verif(
            r.large <= 0 && r.choix && !r.images.length,
            `${page} (${largeur}px) : bouton visible, rien ne dépasse`,
        );
    }
    t.verif(!soucis.length, `aucune erreur ni fichier manquant (${largeur}px) ${soucis.join(' ')}`);
    await contexte.close();
}

console.log('\n[messages des scripts]');
{
    const { p, contexte, aller } = await ouvrir({ humain: false });
    await aller('en/index.html');
    await p.click('.btn-login');
    const texte = await p.locator('dialog').innerText();
    t.verif(/Log in/.test(texte) && !FRANCAIS.test(texte), 'fenêtre de connexion en anglais');
    await contexte.close();
}
{
    const membre = { user_id: 'u1', membre: true, verifie_le: new Date().toISOString() };
    const { p, contexte, aller } = await ouvrir({
        humain: false,
        faux: { session: SESSION, tables: { membres_pts: [membre] } },
    });
    // Session enregistrée, comme après une vraie connexion : l'en-tête la lit dans le navigateur
    await contexte.addInitScript((c) => localStorage.setItem(c, '{}'), cleSession());
    await aller('en/profil.html');
    await p.waitForTimeout(500);
    const texte = (await p.locator('main').innerText()).replace(/Français|\S+@\S+/gi, '');
    t.verif(/My profile/.test(await p.locator('header').innerText()), 'connecté : « My profile » dans l’en-tête');
    t.verif(!FRANCAIS.test(texte), `profil en anglais ${texte.split('\n').find((l) => FRANCAIS.test(l)) ?? ''}`);
    await p.click('#btn-suppression');
    await p.fill('#champ-confirmation', 'SUPPRIMER');
    const bloque = await p.isDisabled('#btn-confirmer-suppression');
    await p.fill('#champ-confirmation', 'DELETE');
    t.verif(bloque && !(await p.isDisabled('#btn-confirmer-suppression')), 'suppression du compte : taper « DELETE »');
    await aller('en/pts.html');
    await p.waitForTimeout(500);
    const pts = await p.locator('main').innerText();
    t.verif(/UNLOCKED/.test(pts) && !FRANCAIS.test(pts), 'page PTS débloquée, en anglais');
    const outils = await p.$$eval('a.card-link', (l) => l.map((a) => a.getAttribute('href')));
    t.verif(
        ['pts-encyclopedie.html', 'pts-builder.html', 'pts-combats.html'].every((h) => outils.includes(h)),
        `les trois outils s’ouvrent en anglais (${outils.join(' ')})`,
    );
    await contexte.close();
}

await browser.close();
serveur.fermer();
console.log(t.echecs ? `\n${t.echecs} échec(s).` : '\nTous les tests passent.');
process.exit(t.echecs ? 1 : 0);
