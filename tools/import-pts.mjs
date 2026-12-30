// Importe les outils Pack ta Small (Encyclopédie, Builder Ma collection) dans le site.
// Les sources sont des pages autonomes dans ../1_PTS/Encyclopedie_V3.
// Usage : npm run import:pts   (ou node tools/import-pts.mjs [dossier_source])
// Relancer après chaque mise à jour des sources : les pages du site sont régénérées dans public/
// (copiées telles quelles par Astro ; la CSP finale est recalculée sur dist/ par npm run build).
//
// - SÉCURITÉ : les pages publiques (public/pts-*.html, dépôt PUBLIC) ne contiennent AUCUN contenu réservé.
//   Le texte, les données et le code de chaque outil vont dans contenus-prives/pts/ (ignoré par git), puis dans
//   la table Supabase « contenus » (niveau pts : lisible seulement par un membre vérifié du serveur, RLS) avec
//   npm run publier:pts. La page publique n'est qu'une coquille : public/assets/js/pts-outil.js lit le contenu
//   après la connexion et n'exécute le code que si son hachage figure dans la CSP de la page (data-csp-scripts).
//   Le slug contient une empreinte du contenu : publier une nouvelle version ne casse pas la page en ligne.
//   Après chaque import : npm run publier:pts AVANT de fusionner la pull request.
// - Encyclopédie V3 : construite par outils/construire.py (rien à retirer ici).
// - Builder V3 : construit au même endroit par outils/construire_builder.py. La collection de l'auteur est retirée :
//   chaque membre voit SES cartes, lues dans Supabase (envoyées par l'extension PTS Companion) par
//   pts-ma-collection.js, qui lance ensuite le builder.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliquerCsp, gestionnairesInline, urlSupabase } from './csp.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, process.argv[2] || '../1_PTS/Encyclopedie_V3');
const SITE = { nom: 'UnDocPourTous' };
const PRIVE = resolve(ROOT, 'contenus-prives', 'pts'); // ignoré par git (contenus-prives/)
const TAILLE_PART = 1_000_000; // caractères par ligne de la table contenus (publier-contenu.mjs : 2 Mo max)

const OUTILS = [
    {
        source: 'Encyclopedie_PTS_V3.html',
        cible: 'public/pts-encyclopedie.html',
        slug: 'pts-encyclopedie',
        nom: 'Encyclopédie',
        titre: 'Encyclopédie Pack ta Small',
        description:
            'Encyclopédie de Pack ta Small V3 : règles en clair, armes Clap et Brawl avec leurs chiffres, équipement, synergies, cartes spéciales, Callers, coffres, factions, guildes et tournois.',
        transformer: encyclopedieV3,
    },
    {
        source: 'Encyclopedie_PTS_V3_en.html', // construite par outils/construire.py --en
        cible: 'public/en/pts-encyclopedie.html',
        langue: 'en',
        slug: 'pts-encyclopedie-en',
        nom: 'Encyclopedia',
        titre: 'Pack ta Small Encyclopedia',
        description:
            'Pack ta Small V3 encyclopedia: the rules in plain words, Clap and Brawl weapons with their numbers, gear, synergies, special cards, Callers, chests, factions, guilds and tournaments.',
        transformer: encyclopedieV3,
    },
    {
        source: 'Builder_PTS_V3.html',
        cible: 'public/pts-builder.html',
        slug: 'pts-builder',
        nom: 'Builder Ma collection',
        titre: 'Builder V3 Pack ta Small',
        description:
            'Builder Pack ta Small V3 avec ta propre collection : équipe de 20 en Clap ou en Brawl, règles vérifiées en direct, étoiles, équipement et 3 compos proposées.',
        transformer: builderV3,
        scripts: ['assets/js/pts-ma-collection.js'],
    },
    {
        source: 'Builder_PTS_V3_en.html', // construite par outils/construire_builder.py --en
        cible: 'public/en/pts-builder.html',
        langue: 'en',
        slug: 'pts-builder-en',
        nom: 'My collection builder',
        titre: 'Pack ta Small V3 Builder',
        description:
            'Pack ta Small V3 builder with your own collection: a team of 20 in Clap or Brawl, rules checked live, stars, gear and 3 suggested comps.',
        transformer: builderV3,
        scripts: ['../assets/js/pts-ma-collection.js'],
    },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Remplace exactement une occurrence (sinon arrête l'import : la source a changé, il faut revoir ce script)
function remplacer(t, avant, apres, quoi) {
    const n =
        typeof avant === 'string' ? t.split(avant).length - 1 : (t.match(new RegExp(avant.source, 'g')) || []).length;
    if (n !== 1)
        throw new Error(
            `${quoi} : ${n} occurrence(s) trouvée(s) au lieu d'une. La source a changé : revoir tools/import-pts.mjs.`,
        );
    return t.replace(avant, apres);
}

// Pages V3 : déjà prêtes pour le site, on retire l'en-tête du fichier autonome
function sansEnTete(t, repere) {
    if (!t.includes(repere)) throw new Error(`« ${repere} » introuvable : ce n'est pas la bonne source`);
    return remplacer(
        t,
        /^<!DOCTYPE html>\n<html lang="(?:fr|en)">\n<meta charset="utf-8">\n<meta name="viewport"[^>]*>\n/,
        '',
        'en-tête du fichier',
    );
}

function encyclopedieV3(t) {
    return sansEnTete(t, t.includes('<html lang="en">') ? 'V3 Encyclopedia' : 'Encyclopédie V3');
}

function builderV3(t) {
    const en = t.includes('<html lang="en">');
    t = sansEnTete(t, en ? 'V3 Builder' : 'Builder V3');
    // Collection de l'auteur retirée : remplie par pts-ma-collection.js pour le joueur connecté
    t = remplacer(
        t,
        /<script type="application\/json" id="pts-coll">[\s\S]*?<\/script>/,
        '<script type="application/json" id="pts-coll">{"cards":[]}</script>',
        'collection de l’auteur',
    );
    // Le builder attend la collection : affiché et lancé par pts-ma-collection.js
    t = remplacer(
        t,
        '<section id="builder" class="builder">',
        `<p id="pts-coll-etat" role="status" aria-live="polite">${en ? 'Loading your collection…' : 'Chargement de ta collection…'}</p>\n<section id="builder" class="builder" style="display:none">`,
        'zone du builder',
    );
    t = remplacer(t, '<script>\n', '<script>window.__ptsLancer=function(){\n', 'début du code');
    const fin = t.lastIndexOf('</script>');
    return `${t.slice(0, fin)}};${t.slice(fin)}`;
}

// Sépare le corps de la page : balisage, blocs de données (JSON) et code (scripts inline)
function separer(corps) {
    const donnees = {};
    const scripts = [];
    // Lecture balise par balise, sans tenir compte de la casse : rien n'est retiré à l'aveugle
    const bas = corps.toLowerCase();
    const morceaux = [];
    let pos = 0;
    for (let d = bas.indexOf('<script'); d >= 0; d = bas.indexOf('<script', pos)) {
        const finOuvrante = bas.indexOf('>', d);
        const fermante = bas.indexOf('</script', finOuvrante);
        const finFermante = bas.indexOf('>', fermante);
        if (finOuvrante < 0 || fermante < 0 || finFermante < 0) throw new Error('script non fermé dans la page');
        const attrs = corps.slice(d + '<script'.length, finOuvrante);
        const code = corps.slice(finOuvrante + 1, fermante);
        const json = attrs.match(/^\s*type="application\/json"\s+id="(pts-[a-z]+)"\s*$/);
        if (json) {
            if (json[1] in donnees) throw new Error(`bloc de données ${json[1]} en double`);
            donnees[json[1]] = code;
        } else if (attrs.trim() === '') scripts.push(code);
        else throw new Error(`script inattendu dans la page : ${attrs}`);
        morceaux.push(corps.slice(pos, d));
        pos = finFermante + 1;
        if (corps[pos] === '\n') pos++;
    }
    const balisage = morceaux.join('') + corps.slice(pos);
    if (/<script/i.test(balisage)) throw new Error('script restant dans le balisage');
    return { balisage: balisage.trim(), donnees, scripts };
}

const sha256 = (texte, format) => createHash('sha256').update(texte, 'utf8').digest(format);

// Outil traduit : choix FR / EN dans la barre (liens remplis par tools/traduire.mjs)
const TRADUITS = new Set(OUTILS.filter((o) => o.langue === 'en').map((o) => o.cible.split('/').pop()));
const choixLangue = (outil) =>
    TRADUITS.has(outil.cible.split('/').pop())
        ? `
<div class="udpt-langues" data-langues role="group" aria-label="${outil.langue === 'en' ? 'Site language' : 'Langue du site'}">
  <a href="#langue-fr" lang="fr" hreflang="fr" data-langue="fr" title="Français">FR</a>
  <a href="#langue-en" lang="en" hreflang="en" data-langue="en" title="English">EN</a>
</div>`
        : '';

function barreSite(outil) {
    return `<div class="udpt-tete"><nav class="udpt-bar" aria-label="${outil.langue === 'en' ? 'Breadcrumb' : 'Fil d’Ariane'}">
  <a href="index.html" class="udpt-home">${SITE.nom}</a><span aria-hidden="true">/</span>
  <a href="albion.html">Albion Online</a><span aria-hidden="true">/</span>
  <a href="pts.html">Pack ta Small</a><span aria-hidden="true">/</span>
  <span aria-current="page">${outil.nom}</span>
</nav>${choixLangue(outil)}</div>`;
}

const CSS_BARRE = `
/* Barre UnDocPourTous (ajoutée par tools/import-pts.mjs) */
.udpt-tete{max-width:1180px;margin:0 auto;padding:14px 0 0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 16px}
.udpt-langues{display:flex;gap:4px;font:600 13px/1.4 var(--mono)}
.udpt-langues a{padding:6px 8px;color:var(--muted);text-decoration:none;text-underline-offset:5px}
.udpt-langues a:hover,.udpt-langues a[aria-current]{color:var(--ink)}
.udpt-langues a[aria-current]{text-decoration:underline;text-decoration-thickness:2px}
.udpt-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font:500 13px/1.4 var(--mono);color:var(--muted)}
.udpt-bar a{color:var(--muted);text-decoration:none}
.udpt-bar a:hover,.udpt-bar a:focus-visible{color:var(--ink);text-decoration:underline}
.udpt-bar .udpt-home{font-weight:700;color:var(--ink)}
.udpt-bar [aria-current]{color:var(--ink)}
#pts-coll-etat a{color:var(--ink);text-decoration:underline}
/* Coquille publique (contenu chargé après la connexion par pts-outil.js) */
#pts-outil{display:contents}
.udpt-etat{max-width:1180px;margin:24px auto;padding:0 16px;font:500 15px/1.5 var(--body);color:var(--muted)}
.udpt-etat:empty{display:none}
.udpt-etat a{color:var(--ink);text-decoration:underline}
`;

// Règle du site : aucun outil publié sans sa version anglaise
for (const o of OUTILS.filter((x) => x.langue !== 'en'))
    if (!TRADUITS.has(o.cible.split('/').pop()))
        throw new Error(`${o.source} : version anglaise manquante dans OUTILS`);

rmSync(PRIVE, { recursive: true, force: true });
mkdirSync(PRIVE, { recursive: true });
const manifeste = [];

for (const outil of OUTILS) {
    let t = readFileSync(resolve(SRC, outil.source), 'utf8').replace(/\r\n/g, '\n');

    // 1. Titre d'origine retiré (remplacé dans le <head>)
    t = t.replace(/<title>[\s\S]*?<\/title>\s*/, '');

    // 2. Retouches propres à l'outil (navigation claude.ai, chapitres retirés…)
    t = outil.transformer(t);
    if (/claude\.ai\/artifact/.test(t)) throw new Error(`lien claude.ai restant dans ${outil.source}`);

    // 3. Séparation <head> / <body> : tout jusqu'à la fin du <style> va dans le <head> (mise en page seulement)
    const fin = t.indexOf('</style>') + '</style>'.length;
    const tete = t.slice(0, fin).replace('</style>', CSS_BARRE + '</style>');
    if (/<script/i.test(tete)) throw new Error(`script dans le <head> de ${outil.source}`);

    // 4. Corps réservé : balisage + données + code, écrits dans contenus-prives/pts/ (jamais dans la page publique)
    const { balisage, donnees, scripts } = separer(t.slice(fin));
    const charge = JSON.stringify({ v: 1, balisage, donnees, scripts });
    const version = sha256(charge, 'hex').slice(0, 12);
    const slug = `${outil.slug}-${version}`;
    const parts = Math.ceil(charge.length / TAILLE_PART);
    for (let i = 0; i < parts; i++) {
        const fichier = `${slug}-${i + 1}.json`;
        writeFileSync(resolve(PRIVE, fichier), charge.slice(i * TAILLE_PART, (i + 1) * TAILLE_PART));
        manifeste.push({ slug: `${slug}-${i + 1}`, fichier, titre: `${outil.titre} (${i + 1}/${parts})` });
    }
    // Hachages du code, ajoutés à la CSP de la page par tools/csp.mjs (seul ce code-là pourra s'exécuter)
    const hachages = scripts.map((c) => `sha256-${sha256(c, 'base64')}`).join(' ');

    const extra = (outil.scripts || []).map((s) => `<script type="module" src="${s}"></script>\n`).join('');
    const titre = `${outil.titre} — ${SITE.nom}`;
    const en = outil.langue === 'en';
    const racine = en ? '../' : ''; // public/en/ : fichiers du site un dossier plus haut
    const page = `<!DOCTYPE html>
<html lang="${en ? 'en' : 'fr'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titre)}</title>
<meta name="description" content="${esc(outil.description)}">
<meta property="og:site_name" content="${SITE.nom}">
<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(outil.description)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="${en ? 'en_GB' : 'fr_FR'}">
<meta name="robots" content="noindex">
<!-- Généré par tools/import-pts.mjs depuis ${outil.source} : ne pas modifier à la main -->
<!-- Page vide : le contenu est réservé aux membres vérifiés du serveur Pack ta Small (table contenus, RLS) -->
<script src="${racine}assets/js/adresse.js"></script>
<script type="module" src="${racine}assets/js/entete.js"></script>
<script type="module" src="${racine}assets/js/pts-outil.js"></script>
${extra}${tete}
<!-- Après les liens hreflang, ajoutés par tools/traduire.mjs -->
<script src="${racine}assets/js/langue-auto.js"></script>
</head>
<body>
${barreSite(outil)}
<p id="pts-outil-etat" class="udpt-etat" role="status" aria-live="polite">${en ? 'Loading the tool…' : 'Chargement de l’outil…'}</p>
<noscript><p class="udpt-etat">${
        en
            ? 'This tool is reserved for members of the Pack ta Small server: turn on JavaScript, then <a href="pts.html">log in with Discord</a>.'
            : 'Cet outil est réservé aux membres du serveur Pack ta Small : active JavaScript, puis <a href="pts.html">connecte-toi avec Discord</a>.'
    }</p></noscript>
<div id="pts-outil" data-slug="${slug}" data-parts="${parts}" data-csp-scripts="${hachages}"></div>
</body>
</html>
`;
    // CSP : scripts inline autorisés par hachage, rien d'autre (voir tools/csp.mjs)
    for (const g of gestionnairesInline(page + balisage))
        console.warn(`  ! ${outil.source} : ${g} → bloqué par la CSP, à réécrire en addEventListener`);
    mkdirSync(dirname(resolve(ROOT, outil.cible)), { recursive: true });
    writeFileSync(resolve(ROOT, outil.cible), appliquerCsp(page, urlSupabase(ROOT)));
    console.log(
        `${outil.source} -> ${outil.cible} (${Math.round(page.length / 1024)} Ko publics) + ${slug} ` +
            `(${Math.round(charge.length / 1024)} Ko réservés, ${parts} partie(s))`,
    );
}
writeFileSync(resolve(PRIVE, 'manifeste.json'), JSON.stringify(manifeste, null, 2));
const restants = readdirSync(PRIVE).length - 1;
console.log(`\n${restants} fichier(s) réservé(s) dans contenus-prives/pts/ → npm run publier:pts avant de fusionner.`);
