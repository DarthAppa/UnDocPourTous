// Version anglaise du site : fabrique dist/en/<page>.html à partir des pages françaises construites (dist/).
// - Une seule source : la page française. Chaque phrase est cherchée dans src/i18n/en.json (« français » : « English »).
//   Les balises d'une phrase sont numérotées : « Lis les <1>conditions</1>. » Une phrase sans traduction, ou une
//   traduction qui ne sert plus, arrête la construction.
// - Les textes des scripts sont traduits dans le navigateur (public/assets/js/langue.js + textes-en.js), contrôlés ici.
// - Remplit le choix de langue de l'en-tête et ajoute les liens hreflang dans les deux versions.
// Usage : node tools/traduire.mjs            (lancé par npm run build, avant la CSP)
//         node tools/traduire.mjs --manque   (liste les phrases sans traduction, au format du dictionnaire)
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { parse } from 'parse5';
import { SITE } from '../src/site.js';
import { SANS_ANGLAIS } from '../public/assets/js/langue.js';

const DIST = 'dist';
const DICO = 'src/i18n/en.json';
const ATTRIBUTS = new Set(['alt', 'title', 'aria-label', 'placeholder', 'data-hint-ouvert']);
const METAS = new Set(['description', 'og:title', 'og:description']);
const SUFFIXE = ` — ${SITE.nom}`;
const aLettres = (t) => t.split(/<[^>]*>|&\w+;/).some((bout) => /\p{L}/u.test(bout)); // hors balises et entités
const net = (t) => t.replace(/[ \t\r\n]+/g, ' ').trim();
const att = (n, nom) => n.attrs?.find((a) => a.name === nom)?.value;

/** Remplace les phrases d'une page. `traduire(cle)` renvoie le texte anglais. */
export function transformer(html, traduire) {
    const doc = parse(html, { sourceCodeLocationInfo: true, scriptingEnabled: false });
    const coupes = []; // [début, fin, nouveau texte], sans chevauchement
    const attribut = (n, nom, valeur) => {
        const l = n.sourceCodeLocation?.attrs?.[nom] ?? n.sourceCodeLocation?.startTag?.attrs?.[nom];
        if (l) coupes.push([l.startOffset, l.endOffset, `${nom}="${valeur.replace(/"/g, '&quot;')}"`]);
    };
    const lireAttributs = (n) => {
        for (const { name, value } of n.attrs ?? []) {
            const voulu =
                ATTRIBUTS.has(name) ||
                (name === 'content' && METAS.has(att(n, 'name') ?? att(n, 'property'))) ||
                (name === 'value' && att(n, 'type') === 'radio');
            if (!voulu || !aLettres(value)) continue;
            const titre = value.endsWith(SUFFIXE);
            const cle = net(titre ? value.slice(0, -SUFFIXE.length) : value);
            attribut(n, name, traduire(cle) + (titre ? SUFFIXE : ''));
        }
    };
    // Phrase : contenu d'un élément qui a du texte directement dedans ; ses balises deviennent <1>, <2>…
    const phrase = (n) => {
        const balises = [];
        const morceaux = [];
        const lire = (x) => {
            if (x.nodeName === '#text') {
                morceaux.push(html.slice(x.sourceCodeLocation.startOffset, x.sourceCodeLocation.endOffset));
                return;
            }
            if (!x.tagName) return; // commentaire
            lireAttributs(x);
            const l = x.sourceCodeLocation;
            const i = balises.push(x);
            if (!l.endTag) morceaux.push(`<${i}/>`);
            else {
                morceaux.push(`<${i}>`);
                x.childNodes.forEach(lire);
                morceaux.push(`</${i}>`);
            }
        };
        n.childNodes.forEach(lire);
        const brut = morceaux.join('');
        if (!aLettres(brut)) return;
        const traduit = traduire(net(brut));
        const vues = [...traduit.matchAll(/<(\d+)\/?>/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
        if (vues.join() !== balises.map((_, i) => i + 1).join())
            throw new Error(`balises différentes dans la traduction de « ${net(brut)} »`);
        // Les attributs traduits des balises internes sont appliqués en découpant leur balise ouvrante
        const ouvrante = (x) => {
            const l = x.sourceCodeLocation.startTag ?? x.sourceCodeLocation;
            let t = html.slice(l.startOffset, l.endOffset);
            const dedans = coupes
                .filter(([a, b]) => a >= l.startOffset && b <= l.endOffset)
                .sort((a, b) => b[0] - a[0]);
            for (const c of dedans) {
                t = t.slice(0, c[0] - l.startOffset) + c[2] + t.slice(c[1] - l.startOffset);
                coupes.splice(coupes.indexOf(c), 1);
            }
            return t;
        };
        const ouvertes = balises.map(ouvrante);
        const texte = traduit
            .replace(/<(\d+)\/?>/g, (_, i) => ouvertes[i - 1])
            .replace(/<\/(\d+)>/g, (_, i) => `</${balises[i - 1].tagName}>`);
        const l = n.sourceCodeLocation;
        const debut = l.startTag.endOffset;
        const fin = l.endTag.startOffset;
        const dedans = html.slice(debut, fin);
        coupes.push([debut, fin, dedans.match(/^\s*/)[0] + texte + dedans.match(/\s*$/)[0]]);
    };
    const parcourir = (n) => {
        if (n.tagName) {
            if (n.tagName === 'script' || n.tagName === 'style' || att(n, 'translate') === 'no') return;
            lireAttributs(n);
            if (n.tagName === 'title') {
                const t = net(n.childNodes[0]?.value ?? '');
                const l = n.sourceCodeLocation;
                const sujet = t.endsWith(SUFFIXE) ? t.slice(0, -SUFFIXE.length) : t;
                coupes.push([
                    l.startTag.endOffset,
                    l.endTag.startOffset,
                    traduire(sujet) + (sujet === t ? '' : SUFFIXE),
                ]);
                return;
            }
            if (n.childNodes.some((x) => x.nodeName === '#text' && aLettres(x.value))) {
                phrase(n);
                return;
            }
        }
        n.childNodes?.forEach(parcourir);
    };
    parcourir(doc);
    let sortie = html;
    for (const [a, b, t] of coupes.sort((x, y) => y[0] - x[0])) sortie = sortie.slice(0, a) + t + sortie.slice(b);
    return sortie;
}

const adresse = (page, en) =>
    `${SITE.url}/${en ? 'en/' : ''}${page === 'index.html' ? '' : page.replace(/\.html$/, '')}`;

/** Ajoute les liens hreflang et remplit le choix de langue de l'en-tête */
function langues(html, page, en) {
    const liens = [
        ['fr', adresse(page, false)],
        ['en', adresse(page, true)],
        ['x-default', adresse(page, false)],
    ].map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${u}" />`);
    return html
        .replace('<link rel="preconnect"', `${liens.join('\n        ')}\n        <link rel="preconnect"`)
        .replaceAll('href="#langue-fr"', `href="${en ? '../' : ''}${page}"${en ? '' : ' aria-current="true"'}`)
        .replaceAll('href="#langue-en"', `href="${en ? '' : 'en/'}${page}"${en ? ' aria-current="true"' : ''}`);
}

/** Une page de /en/ : fichiers du site un dossier plus haut, pages sans version anglaise aussi */
function chemins(html) {
    return html
        .replace(/\b(src|href|data-outil)="(assets|telechargements|\.well-known)\//g, '$1="../$2/')
        .replace(/\b(href|data-outil)="([\w-]+\.html)/g, (m, a, p) => (SANS_ANGLAIS.has(p) ? `${a}="../${p}` : m));
}

/** Textes des scripts : clés des t`…` (les ${…} deviennent {0}, {1}…) */
export function clesScripts(code) {
    const cles = [];
    for (const m of code.matchAll(/(?<![\w$.])t`((?:[^`\\]|\\.)*)`/g)) {
        let i = 0;
        cles.push(m[1].replace(/\$\{[^}]*\}/g, () => `{${i++}}`));
    }
    return cles;
}

if (process.argv[1]?.endsWith('traduire.mjs')) {
    const lister = process.argv.includes('--manque');
    const dico = JSON.parse(readFileSync(DICO, 'utf8'));
    const utilisees = new Set();
    const manque = new Map();
    let page;
    const traduire = (cle) => {
        utilisees.add(cle);
        if (typeof dico[cle] === 'string') return dico[cle];
        if (!manque.has(cle)) manque.set(cle, page);
        return cle;
    };
    const toutes = readdirSync(DIST).filter((f) => f.endsWith('.html'));
    // Outils dont la version anglaise est fabriquée à part (public/en/, npm run import:pts) : liens de langue seulement
    const aPart = toutes.filter((f) => existsSync(`public/en/${f}`));
    const pages = toutes.filter((f) => !SANS_ANGLAIS.has(f) && !aPart.includes(f));
    rmSync(`${DIST}/en`, { recursive: true, force: true });
    mkdirSync(`${DIST}/en`, { recursive: true });
    for (const p of aPart) {
        writeFileSync(`${DIST}/en/${p}`, langues(readFileSync(`public/en/${p}`, 'utf8'), p, true));
        writeFileSync(`${DIST}/${p}`, langues(readFileSync(`public/${p}`, 'utf8'), p, false));
    }
    for (page of pages) {
        const html = readFileSync(`${DIST}/${page}`, 'utf8');
        const en = transformer(html, traduire)
            .replace(/<html lang="fr"/, '<html lang="en"')
            .replace(`content="${SITE.locale}"`, 'content="en_GB"');
        writeFileSync(`${DIST}/en/${page}`, chemins(langues(en, page, true)));
        writeFileSync(`${DIST}/${page}`, langues(html, page, false));
    }
    // Pages en français seulement : pas de choix de langue
    for (const p of toutes.filter((f) => SANS_ANGLAIS.has(f))) {
        const html = readFileSync(`${DIST}/${p}`, 'utf8');
        writeFileSync(`${DIST}/${p}`, html.replace(/[ \t]*<(nav|div)\b[^>]*data-langues[\s\S]*?<\/\1>\n?/g, ''));
    }

    const JS = 'public/assets/js';
    const { default: textes } = await import('../public/assets/js/textes-en.js');
    const scripts = new Map();
    for (const f of readdirSync(JS).filter((x) => x.endsWith('.js') && x !== 'textes-en.js'))
        for (const c of clesScripts(readFileSync(`${JS}/${f}`, 'utf8'))) scripts.set(c, f);
    const manqueJs = [...scripts].filter(([c]) => typeof textes[c] !== 'string');

    if (lister) {
        console.log(JSON.stringify(Object.fromEntries([...manque.keys()].map((c) => [c, ''])), null, 2));
        console.log(JSON.stringify(Object.fromEntries(manqueJs.map(([c]) => [c, ''])), null, 2));
        process.exit(0);
    }
    const erreurs = [
        ...[...manque].map(([c, p]) => `${p} : « ${c} » n'a pas de traduction (${DICO})`),
        ...Object.keys(dico)
            .filter((c) => !utilisees.has(c))
            .map((c) => `${DICO} : « ${c} » ne sert plus, à retirer`),
        ...manqueJs.map(([c, f]) => `${f} : « ${c} » n'a pas de traduction (${JS}/textes-en.js)`),
        ...Object.keys(textes)
            .filter((c) => !scripts.has(c))
            .map((c) => `textes-en.js : « ${c} » ne sert plus, à retirer`),
    ];
    for (const e of erreurs) console.error(`✗ ${e}`);
    if (erreurs.length) {
        console.error(`\nVersion anglaise : ${erreurs.length} problème(s). Voir tools/traduire.mjs.`);
        process.exit(1);
    }
    console.log(`Version anglaise : ${pages.length} pages dans ${DIST}/en/, ${utilisees.size + scripts.size} textes.`);
}
