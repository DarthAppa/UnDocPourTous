// Page « Mes combats » (pts-combats.html) : ce qui marche pour le joueur connecté, d'après ses combats classés V3.
// Les combats sont envoyés par l'extension PTS Companion et lus par la fonction SQL mes_combats : la base ne rend
// que les combats du compte connecté (RLS). Tout est écrit en texte (jamais innerHTML) : les noms viennent du jeu.
import { etat, mesDonnees, mesCombats, surveillerInactivite } from './pts-auth.js';
import { PEU, taux, compos, constats, mesArmes, armesAdverses } from './pts-combats-calcul.js';
import { compter } from './visites.js';
import { t, ANGLAIS, LOCALE, RACINE } from './langue.js';

const $ = (id) => document.getElementById(id);
const statut = $('mc-statut');
const ROLES = { caller: 'Caller', tank: 'Tank', support: 'Support', heal: 'Heal', dps: 'DPS' };
const STYLES = { clap: 'Clap', brawl: 'Brawl' };
const RESULTATS = { victoire: t`Victoire`, defaite: t`Défaite`, nul: t`Nul` };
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
    halberd: t`Hallebarde`,
    hammer_1h: '1H Hammer',
    heavy_mace: 'Heavy Mace',
    hellfire: 'Hellfire',
    hoj: 'HOJ',
    icicle: 'Icicle',
    ifb: 'IFB',
    incubus: 'Incubus',
    infernal: 'Infernal',
    infernal_scythe: t`Faux infernale`,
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
const pct = (p) => `${Math.round(p * 100)}${ANGLAIS ? '%' : ' %'}`;
const nb = (v, d = 0) => v.toLocaleString(LOCALE, { maximumFractionDigits: d });
const pluriel = (n, un, plusieurs) => `${nb(n)} ${n > 1 || (ANGLAIS && n !== 1) ? plusieurs : un}`;
const combats = (n) => pluriel(n, t`combat`, t`combats`);
const date = (d, o = { day: 'numeric', month: 'long' }) => new Date(d).toLocaleDateString(LOCALE, o);

// ---------- Une ligne de taux : nom, repère visuel (0 à 100 %, trait à 50 %), chiffres ----------
function ligne(nom, tx, precision) {
    const tr = el('tr', tx.n < PEU ? 'mc-peu' : '');
    const th = el('th', '', nom);
    th.scope = 'row';
    if (precision) th.append(el('small', '', precision));
    const piste = el('div', 'mc-piste');
    piste.setAttribute('aria-hidden', 'true');
    if (tx.n >= PEU) {
        const barre = el('i', 'mc-marge');
        barre.style.left = `${tx.bas * 100}%`;
        barre.style.width = `${(tx.haut - tx.bas) * 100}%`;
        const point = el('i', 'mc-point');
        point.style.left = `${tx.p * 100}%`;
        piste.append(barre, point);
    }
    const chiffre =
        tx.n < PEU
            ? [el('b', '', '—'), el('small', '', tx.n ? t`${combats(tx.n)}, trop peu` : t`aucun combat`)]
            : [
                  el('b', '', pct(tx.p)),
                  el('small', '', combats(tx.n)),
                  el('small', '', t`marge : ${Math.round(tx.bas * 100)} à ${pct(tx.haut)}`),
              ];
    tr.append(th, el('td', 'mc-vis', piste), el('td', 'mc-chiffre', ...chiffre));
    return tr;
}
function tableau(legende, lignes) {
    const c = el('caption', 'sr-only', legende);
    const tete = el(
        'tr',
        '',
        ...[t`Cas`, t`Repère`, t`Taux de victoire`].map((x) => Object.assign(el('th', '', x), { scope: 'col' })),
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
    const tx = taux(L);
    $('mc-taux').textContent = pct(tx.p);
    const bilan = [pluriel(tx.v, t`victoire`, t`victoires`), pluriel(tx.d, t`défaite`, t`défaites`)];
    if (tx.nuls) bilan.push(pluriel(tx.nuls, t`nul`, t`nuls`));
    $('mc-detail').textContent =
        t`${bilan.join(', ')} sur ${combats(tx.n)}, du ${date(L.at(-1).le)} au ${date(L[0].le)}.`;
    const duels = [];
    for (const m of ['clap', 'brawl'])
        for (const a of ['clap', 'brawl']) {
            const l = L.filter((c) => c.moi.style === m && c.lui.style === a);
            if (l.length) duels.push(ligne(t`${STYLES[m]} contre ${STYLES[a]}`, taux(l)));
        }
    remplir('mc-duels', tableau(t`Taux de victoire selon les styles`, duels));

    // 2. Ce qui ressort
    const C = constats(L);
    const nets = C.filter((c) => c.net);
    remplir(
        'mc-constats',
        ...nets.map((c) =>
            el(
                'div',
                'mc-constat',
                tableau(t`${c.a.nom} ou ${c.b.nom}`, [ligne(c.a.nom, c.a.t), ligne(c.b.nom, c.b.t)]),
            ),
        ),
    );
    const flous = C.filter((c) => !c.net).map(
        (c) => t`${c.a.nom.toLowerCase()} (${pct(c.a.t.p)}) ou ${c.b.nom.toLowerCase()} (${pct(c.b.t.p)})`,
    );
    $('mc-flou').textContent = !C.length
        ? t`Il faut au moins ${PEU} combats dans chaque cas pour comparer. Continue à jouer, ça viendra.`
        : (nets.length ? '' : t`Aucun écart net pour l’instant. `) +
          (flous.length ? t`Écart trop faible pour conclure : ${flous.join(ANGLAIS ? '; ' : ' ; ')}.` : '');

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
            const lignes = [ligne(t`En tout`, taux(g.combats))];
            if (!filtre.style)
                lignes.push(ligne(t`Contre un Brawl`, contre('brawl')), ligne(t`Contre un Clap`, contre('clap')));
            const d = date(g.debut);
            const fin = date(g.fin);
            return el(
                'article',
                'mc-compo',
                el('h3', '', `${base}${n > 1 ? ` (${n})` : ''}`),
                el(
                    'p',
                    'mc-note',
                    `${STYLES[g.style]} · ${d === fin ? t`le ${d}` : t`du ${d} au ${fin}`}${i === 0 ? t` · ta dernière compo` : ''}`,
                ),
                el('ul', 'flex flex-wrap gap-2', ...puces),
                tableau(t`Taux de victoire de la compo ${base}`, lignes),
            );
        }),
    );
    const restes = G.length - gardees.length;
    const note = [t`Deux combats comptent pour la même compo si 3 armes au plus ont changé.`];
    if (restes === 1) note.push(t`1 autre compo avec trop peu de combats est masquée.`);
    if (restes > 1) note.push(t`${restes} autres compos avec trop peu de combats sont masquées.`);
    $('mc-compos-note').textContent = note.join(' ');

    // 4. Armes
    const A = mesArmes(L).filter((x) => x.avec.n >= PEU);
    remplir(
        'mc-armes',
        ...['dps', 'tank', 'support', 'heal', 'caller']
            .map((r) => [r, A.filter((x) => x.role === r).sort((x, y) => y.avec.p - x.avec.p)])
            .filter(([, l]) => l.length)
            .map(([r, l], i) => {
                const d = el(
                    'details',
                    'mc-role',
                    el('summary', '', `${ROLES[r]} · ${pluriel(l.length, t`arme`, t`armes`)}`),
                );
                d.open = i === 0;
                d.append(
                    tableau(
                        t`Taux de victoire avec chaque arme, ${ROLES[r]}`,
                        l.map((x) => {
                            const sans = x.sans.n >= PEU ? t`sans elle : ${pct(x.sans.p)}` : t`presque toujours jouée`;
                            const force =
                                r === 'heal'
                                    ? t`${nb(x.soins)} soins`
                                    : r === 'dps'
                                      ? t`${nb(x.degats)} dégâts, ${nb(x.kills, 1)} kill`
                                      : '';
                            return ligne(arme(x.arme), x.avec, [sans, force].filter(Boolean).join(' · '));
                        }),
                    ),
                );
                return d;
            }),
    );
    if (!A.length) remplir('mc-armes', el('p', 'mc-note', t`Trop peu de combats pour comparer les armes.`));
    const V = armesAdverses(L);
    const adv = (l) => l.map((x) => ligne(arme(x.arme), x.t, ROLES[x.role] || ''));
    if (V.length >= 6) {
        remplir('mc-dures', tableau(t`Armes adverses les plus difficiles`, adv(V.slice(0, 5))));
        remplir('mc-faciles', tableau(t`Armes adverses les plus faciles`, adv(V.slice(-5).reverse())));
    }
    $('mc-adverses').hidden = V.length < 6;

    // 5. Derniers combats
    remplir(
        'mc-derniers',
        ...L.slice(0, 10).map((c) => {
            const kills = (l) => l.reduce((s, x) => s + (Number(x[5]) || 0), 0);
            const rival = c.lui.nom || t`adversaire`;
            const morts = c.cartes.reduce((s, x) => s + (Number(x[6]) || 0), 0);
            return el(
                'li',
                `mc-combat mc-${c.res}`,
                el('b', '', RESULTATS[c.res] || c.res),
                el('span', '', t`${STYLES[c.moi.style] || ''} contre ${rival} (${STYLES[c.lui.style] || '?'})`),
                el(
                    'small',
                    '',
                    `${pluriel(kills(c.cartes), 'kill', 'kills')}, ${pluriel(morts, t`mort`, t`morts`)} · ${date(c.le, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`,
                ),
            );
        }),
    );
}

// ---------- Chargement ----------
async function charger(compte) {
    statut.textContent = t`Lecture de tes combats…`;
    tous = (await mesCombats(compte)).filter(
        (c) => c && Array.isArray(c.cartes) && Array.isArray(c.adverses) && c.moi && c.lui,
    );
    if (!tous.length) {
        $('mc-contenu').hidden = true;
        const a = el('a', 'pts-link', 'PTS Companion 0.3');
        a.href = `${RACINE}telechargements/pts-companion-0.3.0.zip`;
        const jeu = el('a', 'pts-link', 'packtasmall.fr');
        jeu.href = 'https://www.packtasmall.fr';
        jeu.target = '_blank';
        jeu.rel = 'noopener';
        statut.replaceChildren(
            t`Pas encore de combat ici. Installe l’extension `,
            a,
            t`, connecte-la à ton compte, puis laisse `,
            jeu,
            t` ouvert : tes combats classés arrivent par paquets de 20 toutes les 3 minutes.`,
        );
        return;
    }
    const dernier = date(tous[0].le, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const classes = pluriel(tous.length, t`combat classé`, t`combats classés`);
    statut.textContent = t`${classes} V3, le dernier le ${dernier}.`;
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
            (statut.textContent = t`Impossible de lire tes combats pour le moment. Recharge la page dans un instant.`);
        choix.addEventListener('change', () => charger(choix.value).catch(echec));
        await charger(comptes[0]?.player_id);
    } catch {
        $('mc-contenu').hidden = true;
        statut.textContent = t`Impossible de lire tes combats pour le moment. Recharge la page dans un instant.`;
    }
}
demarrer();
