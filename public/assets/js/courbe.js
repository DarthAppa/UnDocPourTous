// Courbe SVG simple, sans bibliothèque : une ou deux séries sur une seule échelle, repère et bulle au survol,
// au toucher et au clavier (flèches). Utilisée par la page « Statistiques ».
const SVG = 'http://www.w3.org/2000/svg';
const s = (balise, attributs, ...enfants) => {
    const e = document.createElementNS(SVG, balise);
    for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v);
    e.append(...enfants);
    return e;
};
const nb = (v) => v.toLocaleString('fr-FR');

/** Graduations rondes, de 0 au-dessus du maximum (nombres entiers seulement) */
export function graduations(max) {
    const brut = Math.max(max, 4) / 4;
    const p = 10 ** Math.floor(Math.log10(brut));
    const pas = Math.max(
        1,
        [1, 2, 5, 10].map((x) => x * p).find((x) => x >= brut),
    );
    const out = [0];
    while (out.at(-1) < max || out.length < 2) out.push(out.at(-1) + pas);
    return out;
}

/** points : [{ nom, court, valeurs: [nombre ou null] }] ; series : [{ nom, classe }] */
export function tracer(zone, { titre, points, series }) {
    const L = Math.max(280, zone.clientWidth);
    const H = 260;
    const m = { h: 16, d: 16, b: 30, g: 44 };
    const toutes = points.flatMap((p) => p.valeurs).filter((v) => v !== null);
    const grad = graduations(Math.max(0, ...toutes));
    const x = (i) => m.g + (L - m.g - m.d) * (points.length < 2 ? 0.5 : i / (points.length - 1));
    const y = (v) => H - m.b - ((H - m.h - m.b) * v) / grad.at(-1);

    const svg = s('svg', {
        viewBox: `0 0 ${L} ${H}`,
        width: L,
        height: H,
        class: 'cb-svg',
        role: 'img',
        tabindex: '0',
        'aria-label': titre,
    });
    for (const g of grad)
        svg.append(
            s('line', { x1: m.g, x2: L - m.d, y1: y(g), y2: y(g), class: g ? 'cb-grille' : 'cb-axe' }),
            s('text', { x: m.g - 10, y: y(g) + 4, class: 'cb-texte', 'text-anchor': 'end' }, nb(g)),
        );
    const pas = Math.ceil(points.length / Math.max(2, Math.floor((L - m.g) / 76)));
    points.forEach((p, i) => {
        const depuisFin = points.length - 1 - i;
        if (depuisFin % pas) return;
        const ancre = depuisFin === 0 && points.length > 1 ? 'end' : 'middle';
        svg.append(
            s(
                'text',
                { x: ancre === 'end' ? L - m.d + 6 : x(i), y: H - 8, class: 'cb-texte', 'text-anchor': ancre },
                p.court,
            ),
        );
    });
    series.forEach((serie, k) => {
        let d = '';
        let leve = true;
        points.forEach((p, i) => {
            const v = p.valeurs[k];
            if (v === null) leve = true;
            else {
                d += `${leve ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
                leve = false;
            }
        });
        if (d) svg.append(s('path', { d, class: `cb-ligne ${serie.classe}` }));
        const fin = points.length - 1;
        if (fin >= 0 && points[fin].valeurs[k] !== null)
            svg.append(
                s('circle', { cx: x(fin), cy: y(points[fin].valeurs[k]), r: 4, class: `cb-point ${serie.classe}` }),
            );
    });

    // Repère, points survolés et bulle
    const repere = s('line', { y1: m.h, y2: H - m.b, class: 'cb-repere', visibility: 'hidden' });
    const ronds = series.map((serie) => s('circle', { r: 5, class: `cb-point ${serie.classe}`, visibility: 'hidden' }));
    svg.append(repere, ...ronds);
    const bulle = document.createElement('div');
    bulle.className = 'cb-bulle';
    bulle.hidden = true;
    bulle.setAttribute('aria-live', 'polite');
    let actif = -1;
    const montrer = (i) => {
        actif = i;
        const cache = i < 0;
        repere.setAttribute('visibility', cache ? 'hidden' : 'visible');
        bulle.hidden = cache;
        ronds.forEach((r, k) =>
            r.setAttribute('visibility', cache || points[i].valeurs[k] === null ? 'hidden' : 'visible'),
        );
        if (cache) return;
        repere.setAttribute('x1', x(i));
        repere.setAttribute('x2', x(i));
        ronds.forEach((r, k) => {
            r.setAttribute('cx', x(i));
            r.setAttribute('cy', y(points[i].valeurs[k] ?? 0));
        });
        const nom = document.createElement('b');
        nom.textContent = points[i].nom;
        const lignes = series.map((serie, k) => {
            const l = document.createElement('span');
            const puce = document.createElement('i');
            puce.className = `cb-cle ${serie.classe}`;
            const v = points[i].valeurs[k];
            l.append(puce, `${serie.nom} : ${v === null ? 'pas encore compté' : nb(v)}`);
            return l;
        });
        bulle.replaceChildren(nom, ...lignes);
        const large = bulle.offsetWidth;
        bulle.style.left = `${Math.min(Math.max(0, x(i) + (x(i) > L / 2 ? -large - 14 : 14)), L - large)}px`;
    };
    const viser = (e) => {
        const px = ((e.clientX - svg.getBoundingClientRect().left) * L) / svg.getBoundingClientRect().width;
        const i = Math.round(((px - m.g) / (L - m.g - m.d)) * (points.length - 1));
        montrer(Math.min(Math.max(0, i || 0), points.length - 1));
    };
    svg.addEventListener('pointermove', viser);
    svg.addEventListener('pointerdown', viser);
    svg.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && montrer(-1));
    svg.addEventListener('focus', () => actif < 0 && montrer(points.length - 1));
    svg.addEventListener('blur', () => montrer(-1));
    svg.addEventListener('keydown', (e) => {
        const pasClavier = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!pasClavier) return;
        e.preventDefault();
        montrer(Math.min(Math.max(0, actif + pasClavier), points.length - 1));
    });
    zone.replaceChildren(svg, bulle);
}
