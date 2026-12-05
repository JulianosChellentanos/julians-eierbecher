// formsam — Prüfung Größenvergleich (Chip „Größe“ im Konfigurator, js/groessenvergleich.js; Julian 05.12.2026: „Es reicht ein
// Front Bild in dem die Person einfach als Skizze die Silhouette der aktuellen Vase in der Handfläche stehen hat“) ohne Browser:
//   A) Silhouette aus dem echten Modell (geometry.js buildModel/buildSaucer, wie die Bühne): Höhe und größter Ø = Anzeige im Konfigurator,
//      Profil = jeder Eckpunkt in seinem Höhenband (Becher mit Versatz im Untersetzer)
//   B) Zeichnung: gültiges SVG mit Namen (nur <title>), Beschriftung („1,70 m“, „17,5 cm“, „Ø 9,2 cm“), Fuß auf der Handfläche, Vase und
//      Maßlinien maßstäblich (Höhe der Vase, Maßlinie = Höhe, Person bis zum Scheitel), gleiche Eingaben → gleicher Text, fester Bildrahmen
//      über alle Vasen mit Kopf, Vase und Beschriftung im Bild, Schrift ≥ 11 px auf den Bühnen, Kontur ≥ 3:1 gegen den CSS-Grund, Rückfall
//   C) Einbau am Quelltext: Markup in der Bühne, Chip hinter den Szenen, an/aus, Styles (nur eine Regel je Fläche), Chip-Zeile, Handy
//   D) Aufnahmen am Quelltext: Warenkorb-Bild, Galerie-Bild, Szenenbilder (je Bild 1200 × 900) und Produktfotos zeichnen selbst; im
//      Vergleich frisch und danach mit dem Studio darunter
// Das Verhalten im Browser (Rahmen, Chip-Zeile, Aufnahmen) ist von Hand geprüft — dieser Test läuft ohne Browser.
// Aufruf: node tools/test-groessenvergleich.mjs   → Exit 0 = alles bestanden, 1 = Fehler
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel, buildSaucer, DEFAULTS } from '../public/js/geometry.js';
import { STUDIO_DESIGNS } from '../public/js/studio-designs.js';
import { groessenSkizze, huelle, vergleichsText, konturFarbe, kontrast, cmText, handLage, FARBEN, HAND } from '../public/js/groessenvergleich.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};
const pos = (g) => g.attributes.position.array;

// ---------------------------------------------------------------------------
console.log('A Silhouette aus dem echten Modell');
const faelle = [
  ['Flasche 15 cm (Standard)', {}],
  ...STUDIO_DESIGNS.filter((d) => ['Twist', 'Orbit', 'Drop', 'Column', 'Voronoi'].includes(d.name)).map((d) => [`${d.name} (${d.config.height / 10} cm)`, d.config]),
  ['Kugel 9 cm, Vorschau-Qualität Handy', { preset: 'kugel', height: 90, quality: 0.55 }],
  ['Kurve 22 cm, 115 %, Lamellen 4 mm', { preset: 'kurve', height: 220, width: 1.15, pattern: 'lamellen', depth: 4 }],
];
const modelle = [];
for (const [name, cfg] of faelle) {
  const { geometry, info } = buildModel({ ...DEFAULTS, product: 'vase', quality: 1, ...cfg });
  const h = huelle([{ pos: pos(geometry), dy: 0 }]);
  const ok = h && h.profil.length === 141 && h.profil[0][0] === 0 && Math.abs(h.hoehe - info.height) < 0.05 && Math.abs(h.breite - info.maxDiameter) < 0.05
    && h.profil.every(([y, r], i) => Number.isFinite(y) && Number.isFinite(r) && r >= 0 && (!i || y > h.profil[i - 1][0]));
  check(ok, `${name}: Höhe ${h?.hoehe} mm = ${info.height} mm, Ø ${h?.breite} mm = maxDiameter ${info.maxDiameter.toFixed(2)} mm, 141 Bänder ab y = 0`, h && { hoehe: h.hoehe, breite: h.breite });
  modelle.push({ name, h, info, farbe: cfg.color });
  geometry.dispose();
}
{
  // Eierbecher im Untersetzer: Becher um die Sitzhöhe angehoben (app.js saucerLift) — die Skizze zeigt beides, so wie es auf der Hand steht
  const p = { ...DEFAULTS, product: 'eierbecher', preset: 'kelch', height: 58, quality: 1 };
  const becher = buildModel(p), unter = buildSaucer(p), lift = unter.info.seatHeight;
  const h = huelle([{ pos: pos(becher.geometry), dy: lift }, { pos: pos(unter.geometry), dy: 0 }]);
  // Ø des Untersetzers samt Rand-Muster (rOut + Rippen) — größter Abstand seiner Eckpunkte von der Achse
  const pu = pos(unter.geometry); let r2 = 0; for (let i = 0; i < pu.length; i += 3) r2 = Math.max(r2, pu[i] * pu[i] + pu[i + 2] * pu[i + 2]);
  const fuss = Math.max(...h.profil.filter(([y]) => y < 8).map(([, r]) => r));
  check(Math.abs(h.hoehe - (58 + lift)) < 0.05 && Math.abs(h.breite - 2 * Math.sqrt(r2)) < 0.05 && Math.abs(fuss - Math.sqrt(r2)) < 0.1 && h.breite >= 2 * unter.info.outerRadius,
    `Eierbecher mit Untersetzer: Höhe ${h.hoehe} mm (58 + Sitz ${lift}), Ø ${h.breite} mm = Untersetzer samt Rand`, { h: h.hoehe, b: h.breite, fuss });
  // Profil unabhängig nachgerechnet: jeder Eckpunkt in dem Höhenband, in dem er auf der Bühne steht (Becher um die Sitzhöhe angehoben)
  {
    const y0 = 0, k = 140 / h.hoehe, r2 = new Float64Array(141).fill(-1);
    for (const [p, dy] of [[pos(becher.geometry), lift], [pos(unter.geometry), 0]]) for (let i = 0; i < p.length; i += 3) {
      const b = Math.round((p[i + 1] + dy - y0) * k), q = p[i] * p[i] + p[i + 2] * p[i + 2];
      if (b >= 0 && b <= 140 && q > r2[b]) r2[b] = q;
    }
    const ab = [...r2].map((q, b) => (q < 0 ? 0 : Math.abs(Math.sqrt(q) - h.profil[b][1])));
    const oben = h.profil.filter(([y]) => y > lift + 50).map(([, r]) => r), rand = Math.max(...[...r2].slice(Math.round((lift + 50) * k)).map((q) => Math.sqrt(Math.max(q, 0))));
    check(Math.max(...ab) < 0.06 && Math.abs(Math.max(...oben) - rand) < 0.06,
      `Eierbecher mit Untersetzer: Profil = größter Abstand je Höhenband (Becher mit Versatz ${lift} mm), oben der Becherrand (${rand.toFixed(1)} mm)`, { ab: Math.max(...ab) });
  }
  const ohne = huelle([{ pos: pos(becher.geometry), dy: 0 }]);
  check(Math.abs(ohne.breite - becher.info.maxDiameter) < 0.05, `Eierbecher ohne Untersetzer: Ø ${ohne.breite} mm = maxDiameter`);
  modelle.push({ name: 'Eierbecher mit Untersetzer', h, info: becher.info, untersetzer: true });
}
check(huelle([]) === null && huelle([{ pos: new Float32Array(0) }]) === null && huelle([{ pos: new Float32Array([1, 5, 0, 2, 5, 0]) }]) === null,
  'ohne Punkte bzw. ohne Höhe: null (keine Zeichnung, kein Fehler)');
{
  // Bänder ohne Eckpunkt werden zwischen den Nachbarn ergänzt (grobes Netz)
  const h = huelle([{ pos: new Float32Array([10, 0, 0, 20, 100, 0]) }], 10);
  check(h.profil.length === 11 && Math.abs(h.profil[5][1] - 15) < 0.05 && h.breite === 40, 'leere Bänder linear ergänzt (10 → 20 mm über 100 mm: Mitte 15 mm)', h.profil);
}

// ---------------------------------------------------------------------------
console.log('B Zeichnung');
const prof = (H, f) => Array.from({ length: 141 }, (_, i) => [+(i / 140 * H).toFixed(1), +f(i / 140).toFixed(1)]);
const vasen = [
  ...modelle.map((m) => ({ name: m.name, profil: m.h.profil, hoehe: m.h.hoehe, breite: m.untersetzer ? m.h.breite : m.info.maxDiameter, oeffnung: m.info.openingDiameter || m.info.cavityDiameter, farbe: '#9caf88', produkt: m.info.product, untersetzer: !!m.untersetzer })),
  { name: 'Eierbecher 3,5 cm', profil: prof(35, (t) => 18 + 4 * Math.sin(t * Math.PI)), hoehe: 35, breite: 45, farbe: '#d9c7a7', produkt: 'eierbecher' },
  { name: 'Schale Ø 14 cm, Fuß 9 cm', profil: prof(150, (t) => 45 + 25 * Math.sin(Math.min(1, t * 1.4) * Math.PI / 2)), hoehe: 150, breite: 140, farbe: '#ece6da' },
  { name: '17,5 cm', profil: prof(175, () => 40), hoehe: 175, breite: 80, farbe: '#3a3b3c' },
];
const BUEHNEN = [['Desktop', { w: 600, h: 544 }, 13], ['1100 px', { w: 446, h: 368 }, 13], ['Handy', { w: 318, h: 244 }, 12], ['Handy angedockt', { w: 318, h: 160 }, 12],
  ['390 × 460', { w: 390, h: 460 }, 12], ['360 × 420', { w: 360, h: 420 }, 12], ['Handy Vollbild', { w: 366, h: 732 }, 12]];
const vbVon = (svg) => svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
/** Tags ausgeglichen (einfacher Parser: jedes geöffnete Element wird in der richtigen Reihenfolge geschlossen) */
function wohlgeformt(svg) {
  const stapel = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)\b[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) { if (stapel.pop() !== m[2]) return false; } else stapel.push(m[2]);
  }
  return !stapel.length && !/[<>]\s*[<>]/.test(svg.replace(/></g, '')) ;
}
const punkteIn = (d) => [...d.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map((m) => [+m[1], +m[2]]);
/** Umriss der Vase: M/L-Punkte, beim Bogen (A rx ry 0 0 0 x y) nur der Endpunkt */
const umriss = (svg) => svg.match(/<path d="([^"]+)"[^>]*data-gv="vase"/)[1].split(/(?=[MLAZ])/).filter((t) => /^[MLA]/.test(t)).map((t) => t.slice(1).trim().split(/[ ,]+/).map(Number).slice(-2));
for (const v of vasen) {
  const svg = groessenSkizze({ ...v, box: { w: 390, h: 460 } });
  const name = vergleichsText({ hoehe: v.hoehe, breite: v.breite, produkt: v.produkt, untersetzer: v.untersetzer });
  const texte = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  check(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && wohlgeformt(svg) && !/NaN|undefined|Infinity/.test(svg)
    && /^<svg [^>]*role="img"[^>]*><title>/.test(svg) && !svg.includes('aria-label') && svg.includes(`<title>${name}</title>`)
    && texte[0] === '1,70 m' && texte[1] === cmText(v.hoehe) && texte[2] === `Ø ${cmText(v.breite)}`,
  `${v.name}: gültiges SVG, role="img", Name nur als <title> „${name.slice(17, 80)}…“, Beschriftung ${texte.join(' · ')}`, texte);
  // Fuß auf der Handfläche: unterster Punkt der Vase = Handfläche, Mitte über dem Ballen; die flache Handfläche liegt unter dem Fuß
  const L = handLage(), pv = umriss(svg);
  const unten = Math.max(...pv.map((p) => p[1])), xs = pv.filter((p) => Math.abs(p[1] - unten) < 0.05).map((p) => p[0]);
  const mitte = (Math.min(...xs) + Math.max(...xs)) / 2, rFuss = (Math.max(...xs) - Math.min(...xs)) / 2;
  const hand = svg.match(/<g data-gv="hand">([\s\S]*?)<\/g>/)[1];
  // flacher Teil der Handfläche unter dem Fuß (ab 492 mm; links davon steigt das Handgelenk an, der Fuß schwebt dort ≤ 5 mm darüber)
  const palm = [...hand.matchAll(/d="([^"]+)"/g)].flatMap((m) => punkteIn(m[1])).filter(([x, y]) => x > Math.max(mitte - rFuss, 492) + 2 && x < mitte + rFuss - 2 && Math.abs(y - L.y) < 3);
  check(Math.abs(unten - L.y) < 0.05 && Math.abs(mitte - L.xc) < 0.2 && palm.length >= 2 && palm.every(([, y]) => Math.abs(y - L.y) <= 0.6),
    `${v.name}: Fuß (Ø ${(2 * rFuss).toFixed(0)} mm) steht auf der Handfläche (y ${unten} = ${L.y}), Handfläche darunter flach (${palm.length} Punkte ±0,6 mm)`, { unten, mitte, palm: palm.slice(0, 4) });
  // maßstäblich (s = 1, alles in mm): Oberkante der Vase = Handfläche + Höhe; Maßlinie der Vase von der Handfläche bis zur Oberkante,
  // Maßlinie der Person bis zum Scheitel (1700 mm), im Ausschnitt „ganz“ vom Boden
  const oben = Math.min(...pv.map((p) => p[1]));
  // senkrechte Striche der Maßlinie (M x y V y2; die waagrechten Endstriche M … H … zählen nicht)
  const ys = (gv) => [...svg.match(new RegExp(`<path d="([^"]+)"[^>]*data-gv="${gv}"`))[1].matchAll(/M-?[\d.]+ (-?[\d.]+)V(-?[\d.]+)/g)].flatMap((m) => [+m[1], +m[2]]);
  const mv = ys('massV'), mp = ys('massP'), ganz = svg.includes('data-ausschnitt="ganz"');
  check(Math.abs(oben - (L.y - v.hoehe)) < 0.15 && Math.abs(Math.max(...mv) - L.y) < 0.15 && Math.abs(Math.max(...mv) - Math.min(...mv) - v.hoehe) < 0.15
    && Math.abs(Math.min(...mp) + 1700) < 0.15 && (!ganz || Math.abs(Math.max(...mp)) < 0.15),
  `${v.name}: Vase ${cmText(L.y - oben)} hoch gezeichnet, Maßlinie ${cmText(Math.max(...mv) - Math.min(...mv))}, Person bis ${-Math.min(...mp)} mm`, { oben, mv, mp });
}
{
  const v = vasen[0], a = groessenSkizze({ ...v, box: { w: 600, h: 544 } }), b = groessenSkizze({ ...v, box: { w: 600, h: 544 } });
  check(a === b, `gleiche Eingaben → gleicher Text (${(a.length / 1024).toFixed(0)} KB, fester Zufall)`);
  check(a !== groessenSkizze({ ...v, farbe: '#c86f4a', box: { w: 600, h: 544 } }) && (a.match(/ id="(gv[0-9a-z]+)"/) || [])[1] !== (groessenSkizze({ ...v, farbe: '#c86f4a', box: { w: 600, h: 544 } }).match(/ id="(gv[0-9a-z]+)"/) || [])[1],
    'andere Farbe → andere Zeichnung und eigene IDs (mehrere Skizzen auf einer Seite stören sich nicht)');
}
for (const [name, box, schrift] of BUEHNEN) {
  const svgs = vasen.map((v) => groessenSkizze({ ...v, box, schrift }));
  const vbs = svgs.map(vbVon), vb = vbs[0], m = Math.min(box.w / vb[2], box.h / vb[3]);
  const px = svgs.flatMap((s) => [...s.matchAll(/font-size="([\d.]+)"/g)].map((x) => +x[1] * m));
  const ausschnitt = [...new Set(svgs.map((s) => s.match(/data-ausschnitt="(\w+)"/)[1]))];
  check(vbs.every((x) => x.join() === vb.join()) && ausschnitt.length === 1,
    `${name} (${box.w} × ${box.h}): fester Bildrahmen für alle ${vasen.length} Vasen (Person springt nicht), Ausschnitt „${ausschnitt.join()}“`,
    vasen.filter((v, i) => vbs[i].join() !== vb.join()).map((v) => v.name));
  check(Math.min(...px) >= 11 && Math.min(...px) >= schrift - 0.2, `${name}: Beschriftung ${Math.min(...px).toFixed(1)}–${Math.max(...px).toFixed(1)} px (≥ 11 px)`);
  // im Rahmen: Scheitel (1700 mm), Vase samt Maßlinie, jede Beschriftung (Breite grob 0,55 em je Zeichen, Höhe 0,8 em über der Grundlinie)
  const raus = [];
  svgs.forEach((svg, i) => {
    const [x0, y0, w, h] = vbVon(svg), rein = (x, y) => x >= x0 - 0.05 && x <= x0 + w + 0.05 && y >= y0 - 0.05 && y <= y0 + h + 0.05;
    const gfs = +svg.match(/<g font-family="inherit" font-size="([\d.]+)"/)[1];
    if (y0 > -1700) raus.push(`${vasen[i].name}: Kopf`);
    const vp = umriss(svg).concat(punkteIn(svg.match(/<path d="([^"]+)"[^>]*data-gv="massV"/)[1]));
    if (!vp.every(([x, y]) => rein(x, y))) raus.push(`${vasen[i].name}: Vase`);
    for (const m of svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"([^>]*)>([^<]*)<\/text>/g)) {
      const fs = +(m[3].match(/font-size="([\d.]+)"/)?.[1] ?? gfs), b = [...m[4]].length * 0.55 * fs, x = +m[1] - (/text-anchor="middle"/.test(m[3]) ? b / 2 : 0);
      if (!rein(x, +m[2] - 0.8 * fs) || !rein(x + b, +m[2] + 0.2 * fs)) raus.push(`${vasen[i].name}: „${m[4]}“`);
    }
  });
  check(!raus.length, `${name}: Scheitel, Vase samt Maßlinie und Beschriftung liegen bei allen Vasen im Bildrahmen`, raus.slice(0, 6));
}
check(groessenSkizze({ ...vasen[0], box: { w: 600, h: 544 } }).includes('data-ausschnitt="ganz"') && groessenSkizze({ ...vasen[0], box: { w: 318, h: 244 } }).includes('data-ausschnitt="halb"')
  && groessenSkizze({ ...vasen[0], box: { w: 318, h: 244 }, ausschnitt: 'ganz' }).includes('data-ausschnitt="ganz"'),
  'Ausschnitt: ganze Person auf großer Fläche, bis zur Hüfte (ausgeblendet) auf der niedrigen Handy-Bühne; erzwingbar');
check(/mask="url\(#gv[0-9a-z]+m\)"/.test(groessenSkizze({ ...vasen[0], box: { w: 318, h: 244 } })) && !/<mask/.test(groessenSkizze({ ...vasen[0], box: { w: 600, h: 544 } })),
  'Ausschnitt „halb“: Person und Maßlinie laufen nach unten aus (Maske), „ganz“ ohne Maske');
check(cmText(150) === '15 cm' && cmText(175) === '17,5 cm' && cmText(92.06) === '9,2 cm' && cmText(100.4) === '10 cm' && cmText(35) === '3,5 cm',
  'cm mit Komma, eine Nachkommastelle nur wenn nötig (150 → 15 cm, 175 → 17,5 cm, 92,06 → 9,2 cm)');
check(vergleichsText({ hoehe: 180, breite: 100 }) === 'Größenvergleich: Eine 1,70 m große Person hält deine Vase (18 cm hoch, Ø 10 cm) auf der Handfläche.'
  && vergleichsText({ hoehe: 60.6, breite: 88.8, produkt: 'eierbecher', untersetzer: true }).includes('hält deinen Eierbecher samt Untersetzer (6,1 cm hoch, Ø 8,9 cm)'),
  'Name: „Größenvergleich: Eine 1,70 m große Person hält deine Vase (18 cm hoch, Ø 10 cm) auf der Handfläche.“');
// Grund der Prüfung = Verlauf der Zeichenfläche in style.css: hell der 55-%-Stopp (zur Mitte, wo die Vase steht, nur hellere — die Kontur
// wird dunkel gemischt), dunkel der hellste Stopp (die Kontur wird hell gemischt); Beschriftung und Striche gegen jeden Stopp
const stile = lies('public/css/style.css');
const stopps = (sel) => [...(stile.match(new RegExp(`^${sel.replace(/\./g, '\\.')} \\{ [^}]*?background: radial-gradient\\(([^)]*)\\)`, 'm'))?.[1] || '').matchAll(/(#[0-9a-f]{6}) (\d+)%/gi)].map((m) => [m[1].toLowerCase(), +m[2]]);
const sHell = stopps('.stage-vergleich'), sDunkel = stopps('.dark .stage-vergleich'), iH = sHell.findIndex(([c]) => c === FARBEN.hell.grund);
check(iH >= 0 && sHell.slice(0, iH).every(([c]) => kontrast(c, '#000000') > kontrast(FARBEN.hell.grund, '#000000'))
  && sDunkel.length >= 2 && FARBEN.dunkel.grund === sDunkel.reduce((a, b) => (kontrast(b[0], '#000000') > kontrast(a[0], '#000000') ? b : a))[0],
  `Grund der Prüfung steht so im CSS: hell ${FARBEN.hell.grund} (${sHell[iH]?.[1]} %, zur Mitte heller), dunkel ${FARBEN.dunkel.grund} (hellster Stopp)`, { sHell, sDunkel });
// Kontur ≥ 3:1 gegen den Grund — alle Shop-Farben (content.json + Admin-Farben wie Perlmutt/Tiefschwarz), hell und dunkel
const farben = [...JSON.parse(lies('public/content.json')).colors.map((c) => c.hex), '#ece6d6', '#ece6da', '#f1efe8', '#ffffff', '#1a1a1c', '#2f2f2f', '#000000', '#d4af37', '#c7c9cc'];
const schwach = [false, true].flatMap((dk) => farben.filter((f) => kontrast(konturFarbe(f, dk), FARBEN[dk ? 'dunkel' : 'hell'].grund) < 3).map((f) => `${f}${dk ? ' dunkel' : ''}`));
check(!schwach.length, `Kontur der Vase ≥ 3:1 gegen den Grund für ${farben.length} Farben hell und dunkel (Elfenbein auf Hell, Graphit auf Dunkel)`, schwach);
check([[FARBEN.hell, sHell], [FARBEN.dunkel, sDunkel]].every(([T, st]) => [T.grund, ...st.map(([c]) => c)].every((g) => kontrast(T.schrift, g) >= 7 && kontrast(T.schrift2, g) >= 4.5 && kontrast(T.tinte, g) >= 4.5)),
  'Beschriftung in voller Tinte: Höhe ≥ 7:1, „Ø“ und „1,70 m“ ≥ 4,5:1, Striche ≥ 4,5:1 gegen jeden Stopp des Grunds (hell und dunkel)');
{
  const roh = [groessenSkizze({ hoehe: 150, breite: 80 }), groessenSkizze({ profil: [], hoehe: 120 }), groessenSkizze({ profil: [[0, 30]], breite: 60 }),
    groessenSkizze({ profil: [[0, NaN], ['x', 3]] }), groessenSkizze(), groessenSkizze({ ...vasen[0], farbe: 'rot' }), groessenSkizze({ ...vasen[0], person: 1850, box: { w: 0, h: -5 } })];
  check(roh.every((s) => wohlgeformt(s) && !/NaN|undefined|Infinity/.test(s) && /data-gv="vase"/.test(s)) && roh[0].includes('>15 cm<') && roh[0].includes('>Ø 8 cm<')
    && roh[5].includes('#a3b18a') && roh[6].includes('>1,85 m<'),
  'ohne/mit kaputtem Profil, ohne Angaben, ungültige Farbe, andere Körpergröße, Fläche 0: Zylinder-Rückfall, kein Fehler, kein NaN', roh.map((s) => s.length));
}
{
  const src = lies('public/js/groessenvergleich.js');
  check(!/^\s*import\b/m.test(src) && !/\b(document|window|THREE)\./.test(src), 'groessenvergleich.js ohne Importe, ohne DOM und ohne three.js (keine neue Abhängigkeit)');
  check(/const PERSON = Object\.freeze\(/.test(src) && !/PERSON\[[^\]]+\]\s*=/.test(src) && !/SCHRAFFUR\.push/.test(src), 'Linien der Person als feste Werte (bein() hängt nichts an gemeinsame Listen)');
  check(/vector-effect="non-scaling-stroke"/.test(src) && HAND === 1146, 'Bleistiftstriche in CSS-px (vector-effect), Handfläche bei 1146 mm');
}

// ---------------------------------------------------------------------------
console.log('C Einbau (Quelltext): Markup, Chip, an/aus, Styles');
const html = lies('public/index.html'), app = lies('public/js/app.js');
const css = lies('public/css/style.css'), ssk = lies('public/css/startseite-konfigurator.css'), sk = lies('public/js/ss-konfigurator.js');
const stage = html.slice(html.indexOf('<div class="stage">'), html.indexOf('<aside class="panel">'));
check(/<canvas id="viewer"[^>]*><\/canvas>\s*<!--[^>]*-->\s*<div class="stage-vergleich" id="stage-vergleich" hidden><div class="gv-bild"><\/div><\/div>/.test(stage),
  'Bühne: #stage-vergleich (verborgen) mit Zeichenfläche .gv-bild direkt über dem Canvas');
check(/import \{ groessenSkizze, huelle \} from '\.\/groessenvergleich\.js';/.test(app)
  && /\+ \(renderer \? '<button class="scene-chip" data-vergleich title="Größenvergleich: [^"]*">Größe<\/button>' : ''\)/.test(app)
  && /\$\$\('\.scene-chip\[data-scene\]'\)\.forEach\(\(b\) => b\.addEventListener\('click', \(\) => \{ vergleichAus\(\); applyScene\(b\.dataset\.scene\); \}\)\);/.test(app)
  && /\$\('\.scene-chip\[data-vergleich\]'\)\?\.addEventListener\('click', vergleichAn\);/.test(app),
  'Chip „Größe“ (Titel „Größenvergleich: …“) als letzter Szenen-Chip (nur mit WebGL); jeder andere Chip verlässt den Vergleich und setzt seine Szene');
check(/aktiv\(c, vergleich \? 'vergleich' in c\.dataset : c\.dataset\.scene === key\)/.test(app),
  'Chip-Zustand: im Vergleich bleibt „Größe“ markiert (aria-pressed), auch wenn Aufnahmen die Szene wechseln');
const an = app.slice(app.indexOf('function vergleichAn()'), app.indexOf('function vergleichAus()'));
check(/vergleich = true;/.test(an) && /el\.hidden = false;/.test(an) && /classList\.add\('vergleich-an'\)/.test(an) && /canvas\.setAttribute\('aria-hidden', 'true'\)/.test(an) && /applyScene\('studio'\);/.test(an)
  && an.indexOf('vergleich = true;') < an.indexOf("applyScene('studio');") && an.indexOf("applyScene('studio');") < an.indexOf('vergleichZeichnen();'),
  'Vergleich an: Skizze sichtbar, Bühne .vergleich-an, 3D-Fläche für Screenreader verborgen, darunter Studio (erst vergleich = true, dann die Szene → Chip „Größe“ markiert)');
const aus = app.slice(app.indexOf('function vergleichAus()'), app.indexOf('function modellHuelle()'));
check(/if \(!vergleich\) return;/.test(aus) && /vergleich = false;/.test(aus) && /el\.hidden = true;/.test(aus) && /classList\.remove\('vergleich-an'\)/.test(aus) && /canvas\.removeAttribute\('aria-hidden'\)/.test(aus),
  'Vergleich aus: Skizze verborgen, .vergleich-an weg, 3D-Fläche wieder mit Namen, animate zeichnet wieder (vergleich = false)');
const zeichnen = app.slice(app.indexOf('function vergleichZeichnen()'), app.indexOf('function vergleichPlanen()'));
const vorSkizze = zeichnen.slice(0, zeichnen.indexOf('groessenSkizze('));
check((vorSkizze.match(/\breturn\b/g) || []).length === 2 && /if \(!box \|\| !h\) return;/.test(vorSkizze) && /if \(w < 40 \|\| hh < 40\) return;/.test(vorSkizze)
  && /farbe: state\.colorHex/.test(zeichnen) && /schrift: IS_PHONE \? 12 : 13/.test(zeichnen) && /box: \{ w, h: hh \}/.test(zeichnen) && /box\.innerHTML = groessenSkizze\(/.test(zeichnen),
  'Skizze zeichnen: nur ohne Fläche/Modell oder unter 40 px nicht; Farbe der Vase, Schrift 13 px (Handy 12 px), Größe der Fläche');
check(/vergleichHuelle = null; \/\/ Größenvergleich: Hülle des neuen Modells\n\s*vergleichPlanen\(\);\n\}/.test(app) && /vergleichPlanen\(\); \/\/ Größenvergleich: Vase in der neuen Farbe/.test(app)
  && /new ResizeObserver\(vergleichPlanen\)\.observe\(vergleichBox\)/.test(app),
  'live: jeder Neuaufbau (Höhe, Form, Muster), jede Farbe und jede neue Flächengröße zeichnen die Skizze neu');
check(/if \(saucerMesh\) teile\.push\(\{ pos: saucerMesh\.geometry\.attributes\.position\.array, dy: saucerMesh\.position\.y \}\);/.test(app)
  && /const teile = \[\{ pos: cupMesh\.geometry\.attributes\.position\.array, dy: cupMesh\.position\.y \}\];/.test(app)
  && /breite: mitUntersetzer \? h\.breite : \(info\.maxDiameter \|\| h\.breite\)/.test(app),
  'Silhouette aus dem Modell auf der Bühne (Becher mit seinem Versatz, Untersetzer), Ø wie im Konfigurator');
// Regeln, die .stage-vergleich treffen: in style.css genau Fläche, dunkler Grund, Zeichnung, SVG; sonst nur die Lage der Zeichnung
const regeln = (t) => [...t.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]).filter(([sel]) => sel.includes('stage-vergleich'));
const zIndex = (sel) => +(css.match(new RegExp(`^${sel.replace(/\./g, '\\.')} \\{[^}]*?z-index: (\\d+)`, 'm')) || [])[1];
check(regeln(css).map(([sel]) => sel).join(' | ') === '.stage-vergleich | .dark .stage-vergleich | .stage-vergleich .gv-bild | .stage-vergleich .gv-svg'
  && /\.stage-vergleich \{ position: absolute; inset: 0; z-index: 2; background: radial-gradient/.test(css) && /\.stage\.vergleich-an \.stage-hint \{ display: none !important; \}/.test(css)
  && zIndex('.stage-vergleich') > 1 && zIndex('.stage-vergleich') < Math.min(zIndex('.scene-chips'), zIndex('.stage-foto'), zIndex('.stage-badge, .stage-color'))
  && regeln(ssk).every(([sel, k]) => /\.gv-bild$/.test(sel) && !/z-index|background/.test(k)),
  `Styles: Skizze deckend über der 3D-Fläche (z ${zIndex('.stage-vergleich')}, unter Chips/Badges z ${zIndex('.scene-chips')}), Dreh-Hinweis aus, dunkler Grund; die Startseite setzt nur die Lage der Zeichnung`);
check(/body\.ss #konfigurator \.stage-vergleich \.gv-bild \{\s*top: calc\(var\(--ss-k-szenen-h, 36px\) \+ 82px\); bottom: calc\(var\(--ss-k-info-h, 56px\) \+ 28px\);/.test(ssk)
  && /\.stage:has\(\.stage-openwarn:not\(\[hidden\]\)\) \.stage-vergleich \.gv-bild \{ top: calc\(var\(--ss-k-szenen-h, 36px\) \+ 92px \+ var\(--ss-k-warn-h, 40px\)\); \}/.test(ssk),
  'Desktop: Zeichnung unter Chips, Ampel/Szenenbildern (bzw. Öffnungs-Warnung) und über der Infoleiste');
const handy = ssk.slice(ssk.indexOf('@media (max-width: 700px) {'));
check(/\.stage-vergleich \.gv-bild \{ top: 52px; bottom: 58px; left: 12px; right: 60px; \}/.test(handy) && /\.stage\.vergleich-an \.ss-k-info \{ display: none; \}/.test(handy)
  && /\.stage\.stage-full \.stage-vergleich \.gv-bild \{/.test(handy)
  && /\.stage\.stage-full:has\(\.stage-openwarn:not\(\[hidden\]\)\) \.stage-vergleich \.gv-bild \{ top: calc\(60px \+ var\(--ss-k-warn-h, 40px\) \+ env\(safe-area-inset-top, 0px\)\); \}/.test(handy),
  'Handy: Zeichnung unter der Ampel, neben der Symbol-Spalte, über den Szenen; Infozeile weicht; Vollbild mit eigener Fläche');
{
  // Chip-Zeile: sechs Chips (mit „Größe“ 363 px) brauchen neben „Live-Vorschau“ (100 % − 210 px) 573 px Bühne — darunter weicht die Beschriftung
  const q = ssk.match(/@container ss-k-buehne \(max-width: (\d+)px\) \{\s*body\.ss #konfigurator \.ss-k-live \{ display: none; \}\s*body\.ss #konfigurator \.stage \.scene-chips \{ left: 24px; right: auto; max-width: calc\(100% - 48px\); \}/g) || [];
  const grenzen = q.map((t) => +t.match(/max-width: (\d+)px/)[1]);
  check(/\.stage \.scene-chip \{\s*min-height: 30px; padding: 0 8px;/.test(ssk) && /max-width: calc\(100% - 210px\)/.test(ssk) && /@container ss-k-buehne \(max-width: 559px\) \{\s*body\.ss #konfigurator \.ss-k-live \{ display: none; \}/.test(ssk) && grenzen.some((g) => g >= 573 && g <= 600),
    `Desktop: sechs Chips (8 px innen) in einer Zeile — neben „Live-Vorschau“ ab 573 px Bühne, bis ${Math.max(...grenzen)} px Bühne ohne die Beschriftung, Chips links`, grenzen);
  check(/@container ss-k-buehne \(max-width: 410px\) \{\s*body\.ss #konfigurator \.stage:not\(\.ss-k-klein\) \.scene-chip \{ padding: 0 6px; \}\s*\}/.test(ssk),
    'niedrige Desktop-Fenster (Bühne bis 410 px): Chips 6 px innen (339 px) — eine Zeile ab 363 px Bühne; Tablet und Handy behalten ihre Regeln');
}
{
  // Niedrige Fenster ab 701 px (Handy quer, Tablet-Vollbild quer): die Infoleiste weicht im Vergleich — nach der Regel „unter 400 px“
  const i = ssk.lastIndexOf('@media (min-width: 701px) and (max-height: 500px) {'), block = ssk.slice(i, ssk.indexOf('\n}', i));
  check(i > ssk.indexOf('@container ss-k-buehne (max-width: 399px)') && /\.stage\.vergleich-an \.ss-k-info \{ display: none; \}/.test(block) && /\.stage\.vergleich-an \.stage-vergleich \.gv-bild \{ bottom: 16px; \}/.test(block),
    'niedrige Fenster (ab 701 px, bis 500 px hoch): im Vergleich weicht die Infoleiste, die Zeichnung reicht bis 16 px über den Rand');
}
{
  // Handy: der aktive Chip bleibt in der wischbaren Zeile sichtbar (Andocken, Vollbild ändern die Breite der Chips)
  const hk = lies('public/js/ss-handy-konfigurator.js'), b = hk.slice(hk.indexOf('function buehne()'), hk.indexOf('\n}\n', hk.indexOf('function buehne()'))).replace(/\/\/.*$/gm, '');
  check(/chips\.scrollLeft = Math\.min\(Math\.max\(chips\.scrollLeft, a\.offsetLeft \+ a\.offsetWidth \+ 24 - chips\.clientWidth\), a\.offsetLeft\);/.test(b)
    && /ro\.observe\(c, \{ box: 'border-box' \}\)/.test(b) && /new MutationObserver\([\s\S]*?\.observe\(chips, \{ childList: true, subtree: true, attributeFilter: \['class'\] \}\)/.test(b) && !/scrollIntoView/.test(b),
    'Handy: aktiver Chip bleibt in der Zeile frei vom Verlauf (scrollLeft; Chips mit border-box beobachtet, Wechsel der Klasse)');
}
check(/vergleichRahmen\(\$\('\.stage', sek\)\);/.test(sk) && /\[\$\('\.ss-k-info', stage\), '--ss-k-info-h'\], \[\$\('#open-warn', stage\), '--ss-k-warn-h'\]/.test(sk),
  'ss-konfigurator.js misst Infoleiste und Öffnungs-Warnung (--ss-k-info-h, --ss-k-warn-h)');

// ---------------------------------------------------------------------------
console.log('D Aufnahmen (Quelltext)');
check(/if \(!stageVisible \|\| document\.hidden \|\| vergleich\) return;/.test(app), 'im Vergleich pausiert die 3D-Bühne (animate zeichnet nicht)');
check(/const zeichne = \(\) => \{\n\s*if \(!renderer\) return;\n\s*if \(vergleich\) \{ resize\(\); controls\.update\(\); \}\n\s*renderer\.render\(scene, camera\);/.test(app),
  'zeichne(): im Vergleich vorher Größe und Kamera nachziehen (sonst veralteter Ausschnitt im Warenkorb-Bild)');
const aufrufe = [...app.matchAll(/captureThumb\(\)/g)].map((m) => m.index).filter((i) => !app.slice(i - 9, i).includes('function'));
check(aufrufe.length >= 5 && aufrufe.every((i) => app.slice(Math.max(0, i - 700), i).includes('zeichne();')),
  `alle ${aufrufe.length} Aufrufe von captureThumb() zeichnen vorher frisch (zeichne())`);
const fn = (name) => { const i = app.indexOf(`function ${name}(`); return app.slice(i, app.indexOf('\n}\n', i)).replace(/\/\/.*$/gm, ''); };   // ohne Kommentare
check(['captureThumb', 'galerieFoto', 'fotoShooting', 'productShot'].every((f) => !/vergleich/.test(fn(f)))
  && /renderer\.render\(scene, camera\);/.test(fn('galerieFoto')) && /renderer\.render\(scene, camera\);/.test(fn('fotoShooting')) && /renderer\.render\(scene, camera\);/.test(fn('productShot'))
  && /await shotRestore\(saved\);/.test(fn('fotoShooting')) && /await shotRestore\(saved\);/.test(fn('galerieFoto')) && /await shotRestore\(saved\);/.test(fn('productShot'))
  && /await applyScene\(vergleich \? 'studio' : saved\.scene\);/.test(fn('shotRestore')) && (fn('shotRestore').match(/vergleich/g) || []).length === 1,
  'Galerie-Bild, Szenenbilder und Produktfotos rendern selbst und stellen danach die Szene wieder her — im Vergleich das Studio, auch wenn er erst während der Aufnahme kam');
{
  // Szenenbilder: je Bild nach dem Warten (Umgebungslicht) 1200 × 900 — animate (resize) stellt den Renderer im Studio sonst auf die Bühne zurück
  const f = fn('fotoShooting'), schleife = f.slice(f.indexOf('for (const [n, s] of setups.entries())'));
  const i = [schleife.indexOf('await applyScene(s.scene);'), schleife.indexOf('shotSetup(1200, 900);'), schleife.indexOf('placeCamera(s.zoom);'), schleife.indexOf('renderer.render(scene, camera);')];
  check(i.every((x, k) => x > 0 && (!k || x > i[k - 1])) && (f.match(/shotSetup\(/g) || []).length === 1,
    'Szenenbilder: je Bild nach dem Laden der Szene 1200 × 900 eingestellt, dann Kamera und Bild (gleich aus Studio und Vergleich)');
}

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
