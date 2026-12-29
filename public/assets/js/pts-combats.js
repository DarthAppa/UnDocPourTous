// Page « Mes combats » (pts-combats.html) : ce qui marche pour le joueur connecté, d'après ses combats classés V3.
// Les combats sont envoyés par l'extension PTS Companion et lus par la fonction SQL mes_combats : la base ne rend
// que les combats du compte connecté (RLS). Tout est écrit en texte (jamais innerHTML) : les noms viennent du jeu.
import { etat, mesDonnees, mesCombats, surveillerInactivite } from './pts-auth.js';
import { PEU, taux, compos, constats, mesArmes, armesAdverses } from './pts-combats-calcul.js';
import { compter } from './visites.js';

const $ = (id) => document.getElementById(id);
const statut = $('mc-statut');
const ROLES = { caller: 'Caller', tank: 'Tank', support: 'Support', heal: 'Heal', dps: 'DPS' };
const STYLES = { clap: 'Clap', brawl: 'Brawl' };
const RESULTATS = { victoire: 'Victoire', defaite: 'Défaite', nul: 'Nul' };
const ARMES = {
    arcane_1h: '1H Arcane',
    aria: 'Dawnsong',
    astral: 'Astral',
    bearpaws: 'Bearpaws',
    bedrock: 'Bedrock',
    blight: 'Blight',
    bloodletter: 'Bloodletter',
    bms: 'BMS',
    brim: 'Brim',
    carrioncaller: 'Carrioncaller',
    carving: 'Carving',
    damnation: 'Damnation',
    demonfang: 'Demonfang',
    enigmatic: 'Enigmatic',
    ent: 'Rootbound',
    evensong: 'Evensong',
    exalted: 'Exalted',
    fallen: 'Fallen',
    ga: 'GA',
    galatines: 'Galatines',
    golem: 'Golem',
    greathammer: 'Greathammer',
    halberd: 'Hallebarde',
    hammer_1h: '1H Hammer',
    heavy_mace: 'Heavy Mace',
    hellfire: 'Hellfire',
    hoj: 'HOJ',
    icicle: 'Icicle',
    ifb: 'IFB',
    incubus: 'Incubus',
    infernal: 'Infernal',
    infernal_scythe: 'Faux infernale',
    kingmaker: 'Kingmaker',
    lifecurse: 'Lifecurse',
    lightcaller: 'Lightcaller',
    locus: 'Locus',
    longbow: 'Longbow',
    mace_1h: '1H Mace',
    monarch: 'Monarch',
    oaths: 'Oaths',
    occult: 'Occult',
    perma: 'Perma',
    polehammer: 'Polehammer',
    primal: 'Primal',
    rampant: 'Rampant',
    realm: 'Realm',
    redemption: 'Redemption',
    rift: 'Rift',
    rotcaller: 'Rotcaller',
    sancti: 'Sancti',
    sob: 'SOB',
    soulscythe: 'Soulscythe',
    spiked: 'Spiked',
    spirit: 'Spirit',
    ursines: 'Ursines',
    wailing: 'Wailing',
    wildfire: 'Wildfire',
    wildstaff: 'Wildstaff',
    witchwork: 'Witchwork',
};

const el = (balise, classe, ...enfants) => {
    const e = document.createElement(balise);
    if (classe) e.className = classe;
    e.append(...enfants.filter((x) => x !== null && x !== undefined));
    return e;
};
const arme = (a) => ARMES[a] || String(a);
const pct = (p) => `${Math.round(p * 100)} %`;
const nb = (v, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
const pluriel = (n, mot) => `${nb(n)} ${mot}${n > 1 ? 's' : ''}`;
const date = (d, o = { day: 'numeric', month: 'long' }) => new Date(d).toLocaleDateString('fr-FR', o);

// ---------- Une ligne de taux : nom, repère visuel (0 à 100 %, trait à 50 %), chiffres ----------
function ligne(nom, t, precision) {
    const tr = el('tr', t.n < PEU ? 'mc-peu' : '');
    const th = el('th', '', nom);
    th.scope = 'row';
    if (precision) th.append(el('small', '', precision));
    const piste = el('div', 'mc-piste');
    piste.setAttribute('aria-hidden', 'true');
    if (t.n >= PEU) {
        const barre = el('i', 'mc-marge');
        barre.style.left = `${t.bas * 100}%`;
        barre.style.width = `${(t.haut - t.bas) * 100}%`;
        const point = el('i', 'mc-point');
        point.style.left = `${t.p * 100}%`;
        piste.append(barre, point);
    }
    const chiffre =
        t.n < PEU
            ? [el('b', '', '—'), el('small', '', t.n ? `${pluriel(t.n, 'combat')}, trop peu` : 'aucun combat')]
            : [
                  el('b', '', pct(t.p)),
                  el('small', '', pluriel(t.n, 'combat')),
                  el('small', '', `marge : ${Math.round(t.bas * 100)} à ${pct(t.haut)}`),
              ];
    tr.append(th, el('td', 'mc-vis', piste), el('td', 'mc-chiffre', ...chiffre));
    return tr;
}
function tableau(legende, lignes) {
    const c = el('caption', 'sr-only', legende);
    const tete = el(
        'tr',
        '',
        ...['Cas', 'Repère', 'Taux de victoire'].map((x) => Object.assign(el('th', '', x), { scope: 'col' })),
    );
    return el('table', 'mc-table', c, el('thead', 'sr-only', tete), el('tbody', '', ...lignes));
}
const remplir = (id, ...enfants) => $(id).replaceChildren(...enfants);

// ---------- Rendu ----------
let tous = [];
const filtre = { style: '', nombre: 0 };

function rendre() {
    const recents = filtre.nombre ? tous.slice(0, filtre.nombre) : tous;
    const L = filtre.style ? recents.filter((c) => c.lui.style === filtre.style) : recents;
    document
        .querySelectorAll('[data-filtre]')
        .forEach((b) => b.setAttribute('aria-pressed', String(String(filtre[b.dataset.filtre]) === b.dataset.valeur)));
    $('mc-vide').hidden = L.length > 0;
    $('mc-corps').hidden = L.length === 0;
    if (!L.length) return;

    // 1. Bilan
    const t = taux(L);
    $('mc-taux').textContent = pct(t.p);
    $('mc-detail').textContent =
        `${pluriel(t.v, 'victoire')}, ${pluriel(t.d, 'défaite')}${t.nuls ? `, ${pluriel(t.nuls, 'nul')}` : ''} sur ${pluriel(t.n, 'combat')}, du ${date(L.at(-1).le)} au ${date(L[0].le)}.`;
    const duels = [];
    for (const m of ['clap', 'brawl'])
        for (const a of ['clap', 'brawl']) {
            const l = L.filter((c) => c.moi.style === m && c.lui.style === a);
            if (l.length) duels.push(ligne(`${STYLES[m]} contre ${STYLES[a]}`, taux(l)));
        }
    remplir('mc-duels', tableau('Taux de victoire selon les styles', duels));

    // 2. Ce qui ressort
    const C = constats(L);
    const nets = C.filter((c) => c.net);
    remplir(
        'mc-constats',
        ...nets.map((c) =>
            el(
                'div',
                'mc-constat',
                tableau(`${c.a.nom} ou ${c.b.nom}`, [ligne(c.a.nom, c.a.t), ligne(c.b.nom, c.b.t)]),
            ),
        ),
    );
    const flous = C.filter((c) => !c.net).map(
        (c) => `${c.a.nom.toLowerCase()} (${pct(c.a.t.p)}) ou ${c.b.nom.toLowerCase()} (${pct(c.b.t.p)})`,
    );
    $('mc-flou').textContent = !C.length
        ? `Il faut au moins ${PEU} combats dans chaque cas pour comparer. Continue à jouer, ça viendra.`
        : (nets.length ? '' : 'Aucun écart net pour l’instant. ') +
          (flous.length ? `Écart trop faible pour conclure : ${flous.join(' ; ')}.` : '');

    // 3. Compos (toujours calculées sur les deux styles adverses, le détail est dans la carte)
    const G = compos(L);
    const gardees = G.filter((g, i) => i === 0 || g.combats.length >= PEU).slice(0, 8);
    const noms = new Map();
    remplir(
        'mc-compos',
        ...gardees.map((g, i) => {
            const base =
                g.dps
                    .slice(0, 2)
                    .map((x) => arme(x[0]))
                    .join(' + ') || STYLES[g.style];
            noms.set(base, (noms.get(base) || 0) + 1);
            const n = noms.get(base);
            const puces = g.dps.map(([a, k]) => el('li', 'chip chip-pts', `${k > 1 ? `${k} ` : ''}${arme(a)}`));
            const contre = (s) => taux(g.combats.filter((c) => c.lui.style === s));
            const lignes = [ligne('En tout', taux(g.combats))];
            if (!filtre.style)
                lignes.push(ligne('Contre un Brawl', contre('brawl')), ligne('Contre un Clap', contre('clap')));
            const d = date(g.debut);
            const fin = date(g.fin);
            return el(
                'article',
                'mc-compo',
                el('h3', '', `${base}${n > 1 ? ` (${n})` : ''}`),
                el(
                    'p',
                    'mc-note',
                    `${STYLES[g.style]} · ${d === fin ? `le ${d}` : `du ${d} au ${fin}`}${i === 0 ? ' · ta dernière compo' : ''}`,
                ),
                el('ul', 'flex flex-wrap gap-2', ...puces),
                tableau(`Taux de victoire de la compo ${base}`, lignes),
            );
        }),
    );
    const restes = G.length - gardees.length;
    $('mc-compos-note').textContent =
        'Deux combats comptent pour la même compo si 3 armes au plus ont changé.' +
        (restes
            ? ` ${pluriel(restes, 'autre')} compo${restes > 1 ? 's' : ''} avec trop peu de combats ${restes > 1 ? 'sont masquées' : 'est masquée'}.`
            : '');

    // 4. Armes
    const A = mesArmes(L).filter((x) => x.avec.n >= PEU);
    remplir(
        'mc-armes',
        ...['dps', 'tank', 'support', 'heal', 'caller']
            .map((r) => [r, A.filter((x) => x.role === r).sort((x, y) => y.avec.p - x.avec.p)])
            .filter(([, l]) => l.length)
            .map(([r, l], i) => {
                const d = el('details', 'mc-role', el('summary', '', `${ROLES[r]} · ${pluriel(l.length, 'arme')}`));
                d.open = i === 0;
                d.append(
                    tableau(
                        `Taux de victoire avec chaque arme, ${ROLES[r]}`,
                        l.map((x) => {
                            const sans = x.sans.n >= PEU ? `sans elle : ${pct(x.sans.p)}` : 'presque toujours jouée';
                            const force =
                                r === 'heal'
                                    ? `${nb(x.soins)} soins`
                                    : r === 'dps'
                                      ? `${nb(x.degats)} dégâts, ${nb(x.kills, 1)} kill`
                                      : '';
                            return ligne(arme(x.arme), x.avec, [sans, force].filter(Boolean).join(' · '));
                        }),
                    ),
                );
                return d;
            }),
    );
    if (!A.length) remplir('mc-armes', el('p', 'mc-note', 'Trop peu de combats pour comparer les armes.'));
    const V = armesAdverses(L);
    const adv = (l) => l.map((x) => ligne(arme(x.arme), x.t, ROLES[x.role] || ''));
    if (V.length >= 6) {
        remplir('mc-dures', tableau('Armes adverses les plus difficiles', adv(V.slice(0, 5))));
        remplir('mc-faciles', tableau('Armes adverses les plus faciles', adv(V.slice(-5).reverse())));
    }
    $('mc-adverses').hidden = V.length < 6;

    // 5. Derniers combats
    remplir(
        'mc-derniers',
        ...L.slice(0, 10).map((c) => {
            const kills = (l) => l.reduce((s, x) => s + (Number(x[5]) || 0), 0);
            const morts = c.cartes.reduce((s, x) => s + (Number(x[6]) || 0), 0);
            return el(
                'li',
                `mc-combat mc-${c.res}`,
                el('b', '', RESULTATS[c.res] || c.res),
                el(
                    'span',
                    '',
                    `${STYLES[c.moi.style] || ''} contre ${c.lui.nom || 'adversaire'} (${STYLES[c.lui.style] || '?'})`,
                ),
                el(
                    'small',
                    '',
                    `${pluriel(kills(c.cartes), 'kill')}, ${pluriel(morts, 'mort')} · ${date(c.le, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`,
                ),
            );
        }),
    );
}

// ---------- Chargement ----------
async function charger(compte) {
    statut.textContent = 'Lecture de tes combats…';
    tous = (await mesCombats(compte)).filter(
        (c) => c && Array.isArray(c.cartes) && Array.isArray(c.adverses) && c.moi && c.lui,
    );
    if (!tous.length) {
        $('mc-contenu').hidden = true;
        const a = el('a', 'pts-link', 'PTS Companion 0.3');
        a.href = 'telechargements/pts-companion-0.3.0.zip';
        const jeu = el('a', 'pts-link', 'packtasmall.fr');
        jeu.href = 'https://www.packtasmall.fr';
        jeu.target = '_blank';
        jeu.rel = 'noopener';
        statut.replaceChildren(
            'Pas encore de combat ici. Installe l’extension ',
            a,
            ', connecte-la à ton compte, puis laisse ',
            jeu,
            ' ouvert : tes combats classés arrivent par paquets de 20 toutes les 3 minutes.',
        );
        return;
    }
    statut.textContent = `${pluriel(tous.length, 'combat')} classé${tous.length > 1 ? 's' : ''} V3, le dernier le ${date(tous[0].le, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`;
    $('mc-contenu').hidden = false;
    rendre();
}

async function demarrer() {
    try {
        const e = await etat();
        if (!e.debloque) {
            location.replace('pts.html?verrou=1');
            return;
        }
        surveillerInactivite();
        compter('combats');
        const d = await mesDonnees();
        const comptes = [...(d?.comptes || [])].sort((a, b) => ((a.last_sync || '') < (b.last_sync || '') ? 1 : -1));
        document.querySelectorAll('[data-filtre]').forEach((b) =>
            b.addEventListener('click', () => {
                filtre[b.dataset.filtre] = b.dataset.filtre === 'nombre' ? Number(b.dataset.valeur) : b.dataset.valeur;
                rendre();
            }),
        );
        const choix = $('mc-compte');
        choix.append(
            ...comptes.map((c) => Object.assign(el('option', '', c.username || c.player_id), { value: c.player_id })),
        );
        $('mc-comptes').hidden = comptes.length < 2;
        const echec = () =>
            (statut.textContent = 'Impossible de lire tes combats pour le moment. Recharge la page dans un instant.');
        choix.addEventListener('change', () => charger(choix.value).catch(echec));
        await charger(comptes[0]?.player_id);
    } catch {
        $('mc-contenu').hidden = true;
        statut.textContent = 'Impossible de lire tes combats pour le moment. Recharge la page dans un instant.';
    }
}
demarrer();
