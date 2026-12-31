// formsam – Prüfung der Lampenschirm-Geometrie (public/lampen/js/lampen-geometrie.js, Vorschau-Modul /lampen) ohne Browser:
//   A) Katalog: Kennwerte, 13 Formen mit Bereichen im Raster und im Bauraum, Oberflächen mit ihren Reglern
//   B) Grundprofil je Form an den Ecken und in der Mitte der Größenbereiche (alle Stufen-Werte, schmaler und tiefer Einzug):
//      Steigungsgrenze, Freiraum (Fassungsring, Leuchtmittel mit Luft, Lichtöffnung), Bauraum, größter Durchmesser = d,
//      Auswertung R(z)/steigung(z), profil(); die Formen bleiben unterscheidbar
//   C) cfg: standard, normalisiere (idempotent, wirft nie, Bereiche), bereiche, kodiere → dekodiere, dekodiere mit Müll
//   D) Netz: 13 Formen × alle Oberflächen (gefaltet: glatt, Rippen, Plissee, Lamellen, Düne, Ringe, Facetten; Relief: Waben, Zellen,
//      Flechtwerk; durchbrochen: Netz, Sterne, Schlitze) an den Ecken der Größen- und Reglerbereiche (Vorschauqualität) und Stichproben in Druckqualität – baueSchirm
//      wirft nie, pruefeDruck besteht; dazu eine EIGENE Messung direkt am Dreiecksnetz, die keinen Code des Moduls benutzt
//      (Kanten paarweise gegenläufig, Überhang je Dreieck, Bauraum, Maße, Loch, nichts beginnt in der Luft, Schichtprobe),
//      Dreieckszahlen und Laufzeiten; eigene Prüfungen je Bauart: Relief (Innenhaut glatte Rotationsfläche, dicke = gemessene
//      Wandstärke, 0,8–2,3 mm, fester Zufall der Zellen), Facetten (ebene Flächen), Ringe (Überhang und Welle auf 40°-Strecken),
//      Durchbrochen (Netz, Sterne, Schlitze): Messung in der Abwicklung der Außenhaut – Fußband und Randreif geschlossen, Stege
//      ≥ 2 mm, Löcher ≥ 2 mm, Lochanteil wie info.lochAnteil, Auflage Zeile für Zeile, Lochdächer ≥ 45° gegen die Waagerechte;
//      Kantenregel: eigenes Kantenmaß am Netz (Ecken, an denen zwei Flächen konvex zusammentreffen und die weiter überhängen als
//      beide Flächen – Lochrand an einer nach außen geneigten Wand) gegen pruefeDruck.kantenGrad und info.ueberhangGrad, Gegenproben
//      an selbst gebauten Körpern (gekippter Stab, glatter 44°-Kegel, gefalteter Kegel), die 13 Schirme aus dem Befund der
//      Schichtprüfung (vorher 46,1 … 50,4°) als Regression, durchbrochen × 13 Formen × Reglerecken an flachen und steilen Größen,
//      Grate gefalteter Schirme (am Fuß, an Knicken der Form, bei Drall – vorher bis 48,6°) als Regression;
//      Fassung: Vollscheibe oder Ring + Speichen + Fußflansch (Höhe, Breite, Sitz in der Wand, Haut außen, Freiraum – am Netz
//      gemessen), doppelt belegtes Volumen der Durchdringungen gerechnet gegen eine Stichprobe im Raum; Innenhaut an den
//      Graten (Plissee, Lamellen mit vielen Falten und Drall in Druckqualität: keine Spalte läuft rückwärts)
//   E) pruefeDruck erkennt absichtlich beschädigte Netze (Loch im Netz, falsch herum, schwebend, zu dünn, Überhang, Bauraum,
//      ohne Stütze …); die Abwicklungsmessung erkennt gestauchte und geschrumpfte Gitter
//   F) stlBinaer, INSPIRATIONEN (genau 12, Kennung, Name, Satz, Auswahl quer durch Formen, Familien, Größen und Farben, jede in
//      Druckqualität geprüft, keine mit begrenzter Tiefe), Werkzeug tools/lampen-stl.mjs
// Dauer ≈ 5–6 min (jede weitere Oberfläche kostet ≈ 20–30 s: 5 Ecken je Form, im Relief ≈ 135 000 Dreiecke je Netz).
// Aufruf: node tools/test-lampen-geometrie.mjs [--alles] [--protokoll=<datei>]   → Exit 0 = alles bestanden, 1 = Fehler
//   --alles       zusätzlich die große Matrix (Abschnitt D+): jede Form × jede Oberfläche × fünf Größen × JEDE Reglerecke in
//                 Vorschauqualität, jede Form × jede Oberfläche und alle Inspirationen in Druckqualität, 600 + 160 Zufalls-Schirme,
//                 Leistungstabelle je Oberfläche – dauert ≈ 35 min
//   --protokoll=  mit --alles: je Netz eine Zeile (Lauf, Kurzform, Qualität, Dreiecke, Bauzeit, Überhang, Kante, dünnste Wand, Urteil)
import { isDeepStrictEqual } from 'node:util';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from '../public/lampen/js/lampen-geometrie.js';
const { KENNWERTE: K, FORMEN, OBERFLAECHEN, standard, normalisiere, bereiche, profil, kodiere, dekodiere, grundprofil, einzugVon } = G;

let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
};
const gleich = isDeepStrictEqual;
const imRaster = (x, s = K.RASTER) => Number.isInteger(x / s);
// fester Zufall (Tests müssen wiederholbar sein)
let saat = 20261214;
const zufall = () => { saat = (saat * 1664525 + 1013904223) >>> 0; return saat / 4294967296; };

// Größenfälle einer Form: Ecken und Mitte des Bereichs (über normalisiere, weil die Höhe bei manchen Formen vom Durchmesser abhängt),
// dazu jeder Stufen-Wert
function groessenfaelle(f) {
  const roh = [];
  const dMitte = Math.round((f.d.min + f.d.max) / 2 / K.RASTER) * K.RASTER;
  for (const d of [f.d.min, dMitte, f.d.max, f.d.std]) {
    const b = bereiche({ form: f.id, d }).h;
    for (const h of [b.min, Math.round((b.min + b.max) / 2 / K.RASTER) * K.RASTER, b.max, f.h.std]) roh.push({ form: f.id, d, h });
  }
  const aus = new Map();
  for (const g of roh) {
    const stufen = f.stufen ? Array.from({ length: f.stufen.max - f.stufen.min + 1 }, (_, i) => f.stufen.min + i) : [undefined];
    for (const s of stufen) { const c = normalisiere({ ...g, stufen: s, oberflaeche: 'glatt' }); aus.set(kodiere(c), c); }
  }
  return [...aus.values()];
}

// ---------------------------------------------------------------------------
console.log('A Katalog');
check(K.LOCH_D === 41 && K.RING_AUSSEN_D === 64 && K.RING_DICKE === 3 && K.BAURAUM.d === 240 && K.BAURAUM.h === 240 && K.LINIE === 0.45 && K.WAND === 0.9
  && K.WAND_GITTER === 1.8 && K.WAND_MIN === 0.8 && K.UEBERHANG_MAX === 45 && K.DICHTE === 1.24 && K.LUFT_MIN === 20 && K.OEFFNUNG_MIN_D === 75
  && K.LEUCHTMITTEL.d === 60 && K.LEUCHTMITTEL.l === 110 && K.FASSUNG_RAGT === 45 && K.RING_FREI.d === 62 && K.RING_FREI.h === 16 && K.SPEICHE_BREITE === 8 && K.VOLLSCHEIBE_BIS === 12 && K.FLANSCH_BREITE === 3 && K.FLANSCH_FASE === 1
  && K.GRUNDFORM_MAX === 40 && K.GRUNDFORM_MAX < K.UEBERHANG_MAX && K.KANTEN_ZIEL >= 43.5 && K.KANTEN_ZIEL <= 44 && K.UEBERHANG_ZIEL <= K.KANTEN_ZIEL && Object.isFrozen(K),
  'Kennwerte wie in der Spezifikation (Abschnitt 2), eingefroren; Kanten werden auf KANTEN_ZIEL 43,5 … 44° gebaut (Reserve zu 45°)');
const SOLL_FORMEN = ['kegel', 'kuppel', 'glocke', 'kugel', 'tropfen', 'trommel', 'stapel', 'stufen', 'laterne', 'taille', 'tulpe', 'pilz', 'zwiebel'];
check(gleich(FORMEN.map((f) => f.id), SOLL_FORMEN), '13 Formen in fester Reihenfolge', FORMEN.map((f) => f.id));
{
  const schlecht = FORMEN.filter((f) => !(typeof f.name === 'string' && f.name.length >= 3 && typeof f.satz === 'string' && f.satz.length >= 20 && f.satz.length <= 110
    && [f.d, f.h].every((b) => imRaster(b.min) && imRaster(b.max) && imRaster(b.std) && b.min < b.max && b.std >= b.min && b.std <= b.max)
    && f.d.max <= K.BAURAUM.d && f.h.max <= K.BAURAUM.h && f.d.min >= 2 * (K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN) + 20
    && (!f.stufen || (Number.isInteger(f.stufen.min) && f.stufen.min >= 2 && f.stufen.max > f.stufen.min && f.stufen.std >= f.stufen.min && f.stufen.std <= f.stufen.max))));
  check(schlecht.length === 0, 'jede Form: Name, Satz, Bereiche im 5-mm-Raster und im Bauraum, Standard im Bereich', schlecht.map((f) => f.id));
  check(new Set(FORMEN.map((f) => f.name)).size === FORMEN.length && FORMEN.filter((f) => f.stufen).map((f) => f.id).join() === 'stapel,stufen', 'Namen eindeutig; „Stufen“-Regler bei stapel und stufen');
}
{
  // Höhe hängt bei manchen Formen vom Durchmesser ab: für JEDEN Durchmesser ein gültiger, nicht leerer Höhenbereich, Standardgröße bleibt Standard
  const schlecht = [];
  for (const f of FORMEN) {
    for (let d = f.d.min; d <= f.d.max; d += K.RASTER) {
      const b = bereiche({ form: f.id, d });
      if (!(b.d.min === f.d.min && b.d.max === f.d.max && imRaster(b.h.min) && imRaster(b.h.max) && b.h.min <= b.h.max && b.h.min >= f.h.min && b.h.max <= f.h.max)) schlecht.push([f.id, d, b.h]);
    }
    const s = normalisiere({ form: f.id });
    if (s.d !== f.d.std || s.h !== f.h.std || (f.stufen && s.stufen !== f.stufen.std)) schlecht.push([f.id, 'std', s]);
  }
  check(schlecht.length === 0, 'bereiche: für jeden Durchmesser ein gültiger Höhenbereich; die Standardgröße jeder Form ist erlaubt', schlecht.slice(0, 5));
}
check(OBERFLAECHEN.length >= 10 && ['glatt', 'rippen', 'plissee', 'lamellen', 'duene', 'ringe', 'facetten', 'waben', 'zellen', 'flechtwerk'].every((id) => OBERFLAECHEN.some((o) => o.id === id))
  && OBERFLAECHEN.every((o) => typeof o.name === 'string' && typeof o.satz === 'string' && ['gefaltet', 'relief', 'durchbrochen'].includes(o.familie)
    && Object.entries(o.regler).every(([k, r]) => ['anzahl', 'tiefe', 'drall', 'dichte'].includes(k) && r.min < r.max && r.schritt > 0 && r.std >= r.min && r.std <= r.max
      && typeof r.name === 'string' && Number.isInteger(Math.round((r.max - r.min) / r.schritt * 1e6) / 1e6) && Number.isInteger(Math.round((r.std - r.min) / r.schritt * 1e6) / 1e6))),
  `Oberflächen ${OBERFLAECHEN.map((o) => o.id).join(', ')}: Familie, Regler mit min < max, Schritt, Standard im Raster, Name`);
check(OBERFLAECHEN.every((o) => !o.regler.tiefe || K.WAND + o.regler.tiefe.max <= Math.min(...FORMEN.map((f) => f.d.min)) / 2 - (K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN)),
  'die tiefste Oberfläche passt auch beim kleinsten Durchmesser neben das Leuchtmittel');

// ---------------------------------------------------------------------------
console.log('B Grundprofil');
const TAN_MAX = Math.tan(K.GRUNDFORM_MAX * Math.PI / 180);
const EINZUG_TIEF = Math.max(K.WAND_GITTER, ...OBERFLAECHEN.map((o) => K.WAND + (o.regler.tiefe ? o.regler.tiefe.max : 0)));
// Eigene Rechnung aus den Stützstellen (nicht über g.unter): was muss innen frei sein?
function profilFehler(c, einzug) {
  const g = grundprofil(c, einzug), f = [], lampeEnde = K.FASSUNG_RAGT + K.LEUCHTMITTEL.l;
  if (g.einzug !== einzug) f.push(`Einzug ${g.einzug} statt ${einzug}`);
  if (g.r.length !== g.n + 1 || g.h !== c.h || g.d !== c.d || Math.abs(g.dz * g.n - c.h) > 1e-9) f.push('Abtastung');
  let rMax = 0, steil = 0;
  for (let i = 0; i <= g.n; i++) {
    const z = i * g.dz, r = g.r[i], innen = r - einzug;
    if (!Number.isFinite(r)) { f.push(`r(${z}) keine Zahl`); break; }
    if (r > rMax) rMax = r;
    if (i && Math.abs(r - g.r[i - 1]) / g.dz > steil) steil = Math.abs(r - g.r[i - 1]) / g.dz;
    if (z <= K.RING_FREI.h && (innen < K.RING_FREI.d / 2 - 1e-9 || r < K.RING_AUSSEN_D / 2 - 1e-9)) { f.push(`Fassungsring: z ${z.toFixed(1)} r ${r.toFixed(2)}`); break; }
    if (z >= K.FASSUNG_RAGT && z <= lampeEnde && innen < K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN - 1e-9) { f.push(`Leuchtmittel: z ${z.toFixed(1)} innen ${innen.toFixed(2)}`); break; }
  }
  if (g.r[g.n] - einzug < K.OEFFNUNG_MIN_D / 2 - 1e-9) f.push(`Öffnung innen Ø ${(2 * (g.r[g.n] - einzug)).toFixed(1)}`);
  if (steil > TAN_MAX + 1e-9) f.push(`Steigung ${(Math.atan(steil) * 180 / Math.PI).toFixed(2)}°`);
  if (Math.abs(2 * rMax - c.d) > 1e-9) f.push(`größter Ø ${(2 * rMax).toFixed(2)} statt ${c.d}`);
  if (2 * rMax > K.BAURAUM.d + 1e-9 || c.h > K.BAURAUM.h) f.push('Bauraum');
  if (g.r0 !== g.r[0] || g.rOeffnung !== g.r[g.n] || Math.abs(g.R(g.zMax) - rMax) > 1e-9) f.push('r0/rOeffnung/zMax');
  // Auswertung zwischen den Stützstellen: linear, Steigung passt dazu, außerhalb der Randwert
  for (const z of [0, 0.37 * c.h, 0.5 * c.h, c.h - 0.01, c.h]) {
    const e = 1e-4, zz = Math.min(c.h - 2 * e, Math.max(e, z)), s = (g.R(zz + e) - g.R(zz - e)) / (2 * e);
    if (Math.abs(g.steigung(zz)) > TAN_MAX + 1e-9 || (Math.abs(s - g.steigung(zz)) > 1e-3 && Math.abs((zz / g.dz) % 1 - 0.5) < 0.49 - 2 * e / g.dz)) { f.push(`steigung(${zz.toFixed(2)})`); break; }
  }
  if (g.R(-5) !== g.r[0] || g.R(c.h + 5) !== g.r[g.n]) f.push('R außerhalb');
  return f;
}
const alleFaelle = new Map();
for (const f of FORMEN) {
  const faelle = groessenfaelle(f), schlecht = [];
  alleFaelle.set(f.id, faelle);
  for (const c of faelle) for (const ez of [K.WAND, K.WAND_GITTER, EINZUG_TIEF]) { const p = profilFehler(c, ez); if (p.length) schlecht.push([kodiere(c), ez, ...p]); }
  const g = grundprofil(normalisiere({ form: f.id, oberflaeche: 'glatt' }));
  check(schlecht.length === 0, `${f.id}: ${faelle.length} Größen × 3 Einzüge — Steigung ≤ ${K.GRUNDFORM_MAX}°, Freiraum, größter Ø = d, Bauraum (Standard ${f.d.std} × ${f.h.std}: Fuß Ø ${(2 * g.r0).toFixed(1)}, Öffnung Ø ${(2 * g.rOeffnung).toFixed(1)})`, schlecht.slice(0, 4));
}
{
  // Der Einzug wird nur begrenzt, wenn er neben dem Leuchtmittel nicht mehr in den Durchmesser passt — der wirksame Wert steht im Ergebnis
  const c = normalisiere({ form: 'trommel', d: 130, h: 100, oberflaeche: 'glatt' }), g = grundprofil(c, 40);
  check(g.einzug === G.einzugMax(130) && g.einzug === 130 / 2 - (K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN) && grundprofil(c).einzug === K.WAND && grundprofil(c) === grundprofil(c, K.WAND),
    'Einzug: Standard = Wandstärke, zu großer Wert wird auf einzugMax(d) begrenzt; gleiche Eingaben → dasselbe Ergebnis (Ablage)');
}
{
  // profil(): öffentliche Kontur = Grundprofil mit dem Einzug der Oberfläche
  const schlecht = [];
  for (const f of FORMEN) for (const o of OBERFLAECHEN) {
    const c = normalisiere({ form: f.id, oberflaeche: o.id }), p = profil(c), g = grundprofil(c, einzugVon(c)), p7 = profil(c, 7);
    if (!(p.length === 97 && p7.length === 8 && p[0].z === 0 && Math.abs(p[96].z - c.h) < 1e-9 && p[0].r === g.r0 && Math.abs(p[96].r - g.rOeffnung) < 1e-9
      && p.every((q) => q.r > 0 && q.r <= c.d / 2 + 1e-9 && Math.abs(q.r - g.R(q.z)) < 1e-9) && Math.max(...profil(c, 400).map((q) => q.r)) === c.d / 2)) schlecht.push([f.id, o.id]);
  }
  check(schlecht.length === 0, 'profil(cfg, n): n + 1 Punkte von z = 0 bis h, Radius ≤ d / 2, mit dem Einzug der Oberfläche (einzugVon)', schlecht.slice(0, 6));
  const tief = OBERFLAECHEN.find((o) => o.regler.tiefe);
  // radialer Platz der Wand: WAND · √(2 · (1 + flanke²)) — die Haut ist in z höchstens 45° und rundum höchstens „flanke“ steil
  const platz = (o) => K.WAND * Math.sqrt(2 * (1 + (o.flanke || 0) ** 2));
  check(Math.abs(einzugVon(normalisiere({ oberflaeche: 'glatt' })) - K.WAND * Math.SQRT2) < 1e-12
    && Math.abs(einzugVon(normalisiere({ oberflaeche: tief.id, tiefe: tief.regler.tiefe.max })) - platz(tief) - tief.regler.tiefe.max) < 1e-12,
    'einzugVon: radialer Platz der schräg geschnittenen Wand (glatt: Wand · √2), gefaltet dazu die Tiefe');
}
{
  // Die Formen bleiben unterscheidbar: Standardprofile, auf Höhe 1 und Radius 1 gebracht, liegen paarweise auseinander
  const norm = FORMEN.map((f) => { const c = normalisiere({ form: f.id, oberflaeche: 'glatt' }); return profil(c, 60).map((q) => q.r / (c.d / 2)); });
  let eng = [9, '', ''];
  for (let a = 0; a < norm.length; a++) for (let b = a + 1; b < norm.length; b++) {
    const abw = Math.sqrt(norm[a].reduce((s, x, i) => s + (x - norm[b][i]) ** 2, 0) / norm[a].length);
    if (abw < eng[0]) eng = [abw, FORMEN[a].id, FORMEN[b].id];
  }
  check(eng[0] > 0.06, `Formen unterscheidbar: ähnlichstes Paar ${eng[1]} / ${eng[2]} weicht im Mittel um ${(100 * eng[0]).toFixed(1)} % des Radius ab (> 6 %)`, eng);
  // … und die Stufen-Werte ändern die Form wirklich
  const versch = ['stapel', 'stufen'].every((id) => { const f = FORMEN.find((x) => x.id === id), s = new Set();
    for (let n = f.stufen.min; n <= f.stufen.max; n++) s.add(profil({ form: id, d: f.d.max, h: f.h.max, stufen: n, oberflaeche: 'glatt' }, 80).map((q) => q.r.toFixed(1)).join());
    return s.size === f.stufen.max - f.stufen.min + 1; });
  check(versch, 'stapel und stufen: jeder Stufen-Wert ergibt ein anderes Profil');
}
{
  // Formmerkmale in Drucklage (z = 0 Fassung): Kegel gerade, Trommel senkrecht, Tropfen-Bauch nahe der Öffnung, Zwiebel-Bauch nahe der Fassung …
  const g = (id, extra = {}) => { const c = normalisiere({ form: id, oberflaeche: 'glatt', ...extra }); return [grundprofil(c), c]; };
  const [ke, kc] = g('kegel'), [tr] = g('trommel'), [tp, tc] = g('tropfen'), [zw, zc] = g('zwiebel'), [ta, tac] = g('taille'), [la, lc] = g('laterne'), [pi, pc] = g('pilz');
  const gerade = Math.max(...Array.from(ke.r, (r, i) => Math.abs(r - (ke.r0 + (ke.rOeffnung - ke.r0) * i / ke.n))));
  check(gerade < 1e-6 && ke.rOeffnung === kc.d / 2 && ke.r0 < K.RING_AUSSEN_D / 2 + 3, `Kegel: gerade Flanke vom Ring (Fuß Ø ${(2 * ke.r0).toFixed(1)}) zum Rand`, gerade);
  check(tr.r.every((r) => r === tr.r0) && tr.r0 > K.SPEICHEN_VIER_AB, 'Trommel: senkrechte Wand, großer Fuß (Speichen)');
  check(tp.zMax > 0.6 * tc.h && tp.r0 < 36 && tp.rOeffnung < 0.8 * tc.d / 2, 'Tropfen: schmaler Hals an der Fassung, Bauch nahe der Öffnung, Rand zieht ein');
  check(zw.zMax < 0.45 * zc.h && zw.rOeffnung < 0.5 * zc.d / 2 && zw.rOeffnung < zw.r0, 'Zwiebel: Bauch nahe der Fassung, enge Öffnung');
  const mitte = Math.min(...ta.r);
  check(mitte < 0.7 * tac.d / 2 && ta.r0 > mitte + 15 && ta.rOeffnung > mitte + 15, 'Taille: in der Mitte deutlich schmaler als an beiden Enden');
  check(la.zMax > 0.4 * lc.h && la.zMax < 0.7 * lc.h && la.r0 < 0.6 * lc.d / 2 && la.rOeffnung < 0.6 * lc.d / 2, 'Laterne: Bauch in der Mitte, beide Enden schmal');
  check(pc.h <= 0.5 * pc.d && pi.r0 > 0.55 * pc.d / 2 && pi.rOeffnung < pc.d / 2, 'Pilz: flach und weit, Rand zieht leicht ein');
}

// ---------------------------------------------------------------------------
console.log('C Konfiguration und Kurzform');
const std = standard();
check(gleich(std, normalisiere(std)) && gleich(std, normalisiere({})) && std !== standard() && FORMEN.some((f) => f.id === std.form) && OBERFLAECHEN.some((o) => o.id === std.oberflaeche)
  && typeof std.farbe === 'string', 'standard(): gültig, schon normalisiert, jedes Mal ein neues Objekt', std);
{
  // normalisiere: wirft nie, liefert immer eine vollständige cfg in den Bereichen, zweimal angewandt dasselbe
  const muell = [undefined, null, 0, 7, NaN, '', 'kegel', [], [1, 2], () => 1, Symbol('x'), new Date(), { form: null }, { form: 'gibtsnicht' }, { form: 'kegel', d: 'breit', h: {} },
    { form: 'kegel', d: -5, h: 1e9 }, { form: 'kegel', d: Infinity, h: -Infinity }, { form: 'stufen', stufen: 99 }, { form: 'stufen', stufen: 'viele' }, { form: 'kegel', stufen: 4 },
    { oberflaeche: 'gibtsnicht' }, { oberflaeche: 'rippen', anzahl: 1e6, tiefe: -3, drall: 'links' }, { oberflaeche: 'glatt', anzahl: 12, tiefe: 3 }, { farbe: '<script>' }, { farbe: 'Ä' },
    { farbe: 'x'.repeat(200) }, { farbe: 42 }, { __proto__: { form: 'kugel' } }, Object.create(null), { form: 'kugel', d: '200', h: '160' }, { form: { toString() { throw new Error('nein'); } } },
    { d: { valueOf() { throw new Error('nein'); } } }, { form: 'tropfen', d: 220, h: 150 }, { form: 'pilz', d: 180, h: 120 }, { toJSON() { throw new Error('nein'); } }];
  const gueltig = (c) => {
    const f = FORMEN.find((x) => x.id === c.form), o = OBERFLAECHEN.find((x) => x.id === c.oberflaeche);
    if (!f || !o) return false;
    const b = bereiche(c);
    return c.d >= b.d.min && c.d <= b.d.max && imRaster(c.d) && c.h >= b.h.min && c.h <= b.h.max && imRaster(c.h)
      && (f.stufen ? Number.isInteger(c.stufen) && c.stufen >= b.stufen.min && c.stufen <= b.stufen.max : !('stufen' in c))
      && Object.keys(o.regler).every((k) => typeof c[k] === 'number' && c[k] >= b.regler[k].min && c[k] <= b.regler[k].max)
      && ['anzahl', 'tiefe', 'drall', 'dichte'].every((k) => k in o.regler || !(k in c)) && /^[a-z0-9-]{1,24}$/.test(c.farbe)
      && Object.keys(c).every((k) => ['form', 'd', 'h', 'stufen', 'oberflaeche', 'anzahl', 'tiefe', 'drall', 'dichte', 'farbe'].includes(k));
  };
  let wurf = 0; const schlecht = [];
  muell.forEach((m, i) => { try { const c = normalisiere(m); if (!gueltig(c) || !gleich(c, normalisiere(c))) schlecht.push([i, c]); } catch (e) { wurf++; schlecht.push([i, String(e)]); } });
  check(wurf === 0 && schlecht.length === 0, `normalisiere: ${muell.length} unsinnige Eingaben — keine Ausnahme, immer eine gültige cfg, idempotent`, schlecht.slice(0, 4));
  check(gleich(normalisiere({ form: 'kugel', d: '200', h: '160' }), normalisiere({ form: 'kugel', d: 200, h: 160 })) && normalisiere({ form: 'kugel', d: 203, h: 158 }).d === 205
    && normalisiere({ form: 'kugel', d: 203, h: 158 }).h === 160 && normalisiere({ farbe: 'salbei-2' }).farbe === 'salbei-2' && normalisiere({ farbe: 'Salbei!' }).farbe === 'elfenbein'
    && normalisiere({ oberflaeche: 'rippen', tiefe: 2.74 }).tiefe === 2.5 && normalisiere({ oberflaeche: 'rippen', drall: -43 }).drall === -45 && !('tiefe' in normalisiere({ oberflaeche: 'glatt', tiefe: 3 })),
    'normalisiere: Zahlen aus Text, Größe auf 5 mm, Regler auf ihren Schritt, fremde Regler entfallen, Farbe nur [a-z0-9-] (sonst elfenbein)');
  const eingabe = { form: 'kegel', d: 1, h: 999, oberflaeche: 'rippen' }, kopie = JSON.stringify(eingabe); normalisiere(eingabe);
  check(JSON.stringify(eingabe) === kopie, 'normalisiere verändert die Eingabe nicht');

  // … und auf dem ganzen Raum: zufällige, auch schiefe Werte
  let n = 0; const mies = [];
  const wert = (b) => (zufall() < 0.15 ? [b.min, b.max, b.min - 7, b.max + 7][Math.floor(zufall() * 4)] : b.min + zufall() * (b.max - b.min));
  for (let i = 0; i < 1500; i++) {
    const f = FORMEN[Math.floor(zufall() * FORMEN.length)], o = OBERFLAECHEN[Math.floor(zufall() * OBERFLAECHEN.length)];
    const roh = { form: f.id, d: wert(f.d), h: wert(f.h), oberflaeche: o.id, farbe: ['elfenbein', 'salbei', 'x1', 'UNGÜLTIG'][Math.floor(zufall() * 4)] };
    if (zufall() < 0.7) roh.stufen = Math.round(zufall() * 8);
    for (const [k, r] of Object.entries(o.regler)) if (zufall() < 0.8) roh[k] = wert(r);
    const c = normalisiere(roh), kode = kodiere(c), zurueck = dekodiere(kode);
    n++;
    if (!gueltig(c) || !gleich(c, normalisiere(c)) || !gleich(zurueck, c) || !/^[a-z0-9.-]+$/.test(kode) || kode.length > 80 || kodiere(roh) !== kode || profilFehler(c, einzugVon(c)).length) mies.push([roh, c, kode]);
  }
  check(mies.length === 0, `${n} zufällige Konfigurationen: gültig, idempotent, kodiere → dekodiere ergibt dieselbe cfg, Kurzform nur [a-z0-9.-] und ≤ 80 Zeichen, Profil hält alle Grenzen`, mies.slice(0, 2));
}
{
  // bereiche: Auskunft für die Regler der Seite
  const b = bereiche(std), o = OBERFLAECHEN.find((x) => x.id === std.oberflaeche);
  check(b.d.schritt === K.RASTER && b.h.schritt === K.RASTER && gleich(Object.keys(b.regler), Object.keys(o.regler)) && Object.values(b.regler).every((r) => r.min < r.max && r.schritt > 0)
    && !('stufen' in b) && bereiche({ form: 'stufen' }).stufen.schritt === 1 && gleich(Object.keys(bereiche({ oberflaeche: 'glatt' }).regler), []),
    'bereiche: d und h mit Schritt 5, Regler der Oberfläche, stufen nur bei Formen mit Stufen', b);
  let wurf = 0; for (const m of [undefined, null, 5, 'x', { form: 7 }, []]) { try { const x = bereiche(m); if (!(x.d.min < x.d.max)) wurf++; } catch { wurf++; } }
  check(wurf === 0, 'bereiche: auch mit unsinniger Eingabe eine Auskunft (für die Standard-cfg)');
  const f = FORMEN.find((x) => x.id === 'stufen');
  check(bereiche({ form: 'stufen', d: f.d.max, h: f.h.min }).stufen.max < f.stufen.max && bereiche({ form: 'stufen', d: f.d.max, h: f.h.max }).stufen.max === f.stufen.max
    && normalisiere({ form: 'stufen', d: f.d.max, h: f.h.min, stufen: f.stufen.max }).stufen === bereiche({ form: 'stufen', d: f.d.max, h: f.h.min }).stufen.max,
    'stufen: bei geringer Höhe sind weniger Stufen erlaubt (jede braucht Platz), normalisiere hält sich daran');
}
{
  // Kurzform: Aufbau, Beispiele, Müll
  const kode = kodiere(std);
  check(typeof kode === 'string' && kode.startsWith(`${std.form}.${std.d}x${std.h}.`) && kode.endsWith(`.${std.farbe}`) && gleich(dekodiere(kode), std), `kodiere(standard()) = „${kode}“ und zurück`, dekodiere(kode));
  const bsp = normalisiere({ form: 'stufen', d: 230, h: 150, stufen: 4, oberflaeche: 'rippen', anzahl: 30, tiefe: 2.5, drall: -45, farbe: 'salbei-2' });
  check(kodiere(bsp) === 'stufen.230x150.s4.rippen.a30.t2k5.d-45.salbei-2' && gleich(dekodiere('stufen.230x150.s4.rippen.a30.t2k5.d-45.salbei-2'), bsp),
    'Kurzform mit Stufen, Komma („k“) und negativem Drall: stufen.230x150.s4.rippen.a30.t2k5.d-45.salbei-2', kodiere(bsp));
  check(gleich(dekodiere('kugel.200x160.glatt.salbei'), normalisiere({ form: 'kugel', d: 200, h: 160, oberflaeche: 'glatt', farbe: 'salbei' }))
    && gleich(dekodiere('kugel.200x160.rippen.salbei'), normalisiere({ form: 'kugel', d: 200, h: 160, oberflaeche: 'rippen', farbe: 'salbei' }))
    && gleich(dekodiere('kugel.999x999.rippen.a999.salbei'), normalisiere({ form: 'kugel', d: 999, h: 999, oberflaeche: 'rippen', anzahl: 999, farbe: 'salbei' })),
    'dekodiere: fehlende Regler = Standard, Werte außerhalb der Bereiche werden hineingeholt');
  const muell = [undefined, null, 0, 42, NaN, {}, [], true, () => 'kegel', '', ' ', 'kegel', 'kegel.', '....', 'kegel.220x150', 'kegel.220x150.glatt', '.220x150.glatt.elfenbein', 'kegel..glatt.elfenbein',
    'gibtsnicht.220x150.glatt.elfenbein', 'kegel.220x150.gibtsnicht.elfenbein', 'kegel.220.glatt.elfenbein', 'kegel.220x.glatt.elfenbein', 'kegel.x150.glatt.elfenbein', 'kegel.220x150x3.glatt.elfenbein',
    'kegel.2e2x150.glatt.elfenbein', 'kegel.-220x150.glatt.elfenbein', 'kegel.220x150.glatt.elfenbein.', 'kegel.220x150.glatt.', 'Kegel.220x150.glatt.elfenbein', 'kegel.220x150.glatt.Elfenbein',
    'kegel.220x150.glatt.elfen bein', 'kegel.220x150.glatt.elfenbein\n', 'kegel.220x150.glatt.elfen_bein', 'kegel.220x150.glatt.weiß', 'kegel.220x150.glatt.<b>', 'kegel.220x150.glatt.a12.elfenbein',
    'kegel.220x150.s3.glatt.elfenbein', 'stufen.230x150.sx.glatt.elfenbein', 'stufen.230x150.s3.s4.glatt.elfenbein', 'kegel.220x150.rippen.a12.a13.elfenbein', 'kegel.220x150.rippen.a.elfenbein',
    'kegel.220x150.rippen.a1k.elfenbein', 'kegel.220x150.rippen.a--3.elfenbein', 'kegel.220x150.rippen.a1e3.elfenbein', 'kegel.220x150.rippen.t3,5.elfenbein', 'kegel.220x150.rippen.q5.elfenbein',
    'kegel.220x150.rippen.z5.elfenbein', 'kegel.220x150.rippen.a12.t3.d0.q1.x.y.elfenbein', 'kegel/220x150/glatt/elfenbein', 'kegel.220x150.glatt.elfenbein?x=1', '%6begel.220x150.glatt.elfenbein',
    '__proto__.220x150.glatt.elfenbein', 'constructor.220x150.glatt.elfenbein', 'kegel.220x150.toString.elfenbein', 'kegel.220x150.glatt.' + 'a'.repeat(25), 'kegel.220x150.glatt.elfenbein' + '.x'.repeat(60),
    'a'.repeat(5000), '.'.repeat(200), 'kegel.220x150.glatt.elfenbein\u0000', '🙂.220x150.glatt.elfenbein'];
  let wurf = 0; const durch = [];
  for (const m of muell) { try { const c = dekodiere(m); if (c !== null) durch.push([m, c]); } catch (e) { wurf++; durch.push([String(m).slice(0, 40), String(e)]); } }
  check(wurf === 0 && durch.length === 0, `dekodiere: ${muell.length}-mal Unsinn (leer, überlang, Sonderzeichen, falsche Zahlen, fremde Regler) → null, keine Ausnahme`, durch.slice(0, 4));
  let wurf2 = 0; for (const m of [undefined, null, 7, 'x', {}, { form: 'gibtsnicht' }]) { try { if (dekodiere(kodiere(m)) === null) wurf2++; } catch { wurf2++; } }
  check(wurf2 === 0, 'kodiere: auch mit unsinniger Eingabe eine gültige Kurzform (der normalisierten cfg)');
}

// ---------------------------------------------------------------------------
// D) Netz. Eigene Messung DIREKT am Dreiecksnetz — benutzt keinen Code des Moduls (nur die Zahlen aus KENNWERTE):
//    kanten     gerichtete Kanten, die nicht genau einmal vorkommen oder deren Gegenkante fehlt (0 = jeder Körper dicht und orientiert)
//    ueberhang  größter Winkel (Grad gegen die Senkrechte) aller nach unten zeigenden Dreiecke, die nicht auf dem Bett liegen
//    inDerLuft  Punkte über dem Bett, von denen keine Kante abwärts führt — auch nicht über waagerecht verbundene Nachbarn
//               (von unten nach oben gedruckt, finge dort etwas in der Luft an)
//    rMax, zMin, zMax, rMin; lochPunkte = Punkte auf dem Lochkreis in der Bettebene; volumen (mm³, Summe der Körper)
function netzMessung(pos, idx) {
  const nP = pos.length / 3, nK = idx.length, hin = new Float64Array(nK), her = new Float64Array(nK);
  const gruppe = new Int32Array(nP), tiefer = new Uint8Array(nP), benutzt = new Uint8Array(nP);
  for (let i = 0; i < nP; i++) gruppe[i] = i;
  const wurzel = (i) => { while (gruppe[i] !== i) { gruppe[i] = gruppe[gruppe[i]]; i = gruppe[i]; } return i; };
  let sinMax = 0, vol6 = 0, entartet = 0;
  for (let t = 0; t < nK; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = idx[t + e], b = idx[t + (e + 1) % 3], za = pos[3 * a + 2], zb = pos[3 * b + 2];
      hin[t + e] = a * nP + b; her[t + e] = b * nP + a; benutzt[a] = 1;
      if (zb < za - 1e-6) tiefer[a] = 1; else if (za < zb - 1e-6) tiefer[b] = 1; else { const x = wurzel(a), y = wurzel(b); if (x !== y) gruppe[x] = y; }
    }
    const a = 3 * idx[t], b = 3 * idx[t + 1], c = 3 * idx[t + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    vol6 += pos[a] * nx + pos[a + 1] * ny + pos[a + 2] * nz;
    if (!(l > 1e-12)) { entartet++; continue; }
    if (nz < 0 && Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) > 1e-6) sinMax = Math.max(sinMax, -nz / l);
  }
  hin.sort(); her.sort();
  let kanten = 0;
  for (let k = 0, j = 0; k < nK; k++) {           // beide Listen sortiert: Gegenkante suchen, doppelte Kanten zählen
    while (j < nK && her[j] < hin[k]) j++;
    if (!(j < nK && her[j] === hin[k]) || (k > 0 && hin[k] === hin[k - 1])) kanten++;
  }
  const gruppeTiefer = new Uint8Array(nP);
  for (let i = 0; i < nP; i++) if (tiefer[i]) gruppeTiefer[wurzel(i)] = 1;
  let inDerLuft = 0, lose = 0, rMax = 0, rMin = Infinity, zMin = Infinity, zMax = -Infinity, lochPunkte = 0;
  for (let i = 0; i < nP; i++) {
    if (!benutzt[i]) { lose++; continue; }
    const r = Math.hypot(pos[3 * i], pos[3 * i + 1]), z = pos[3 * i + 2];
    if (z > 1e-6 && !gruppeTiefer[wurzel(i)]) inDerLuft++;
    rMax = Math.max(rMax, r); rMin = Math.min(rMin, r); zMin = Math.min(zMin, z); zMax = Math.max(zMax, z);
    if (Math.abs(z) < 1e-6 && Math.abs(r - K.LOCH_D / 2) < 1e-4) lochPunkte++;
  }
  return { kanten, entartet, lose, ueberhang: Math.asin(Math.min(1, sinMax)) * 180 / Math.PI, inDerLuft, rMax, rMin, zMin, zMax, lochPunkte, volumen: vol6 / 6 };
}

// Eigenes Kantenmaß (benutzt keinen Code des Moduls): Schicht für Schicht wandert eine Netzkante a → b mit der Höhe waagerecht um
// p = (b − a)_xy / (b − a)_z je Millimeter. Ist die Kante konvex – (n1 × n2) · (b − a) > 0 für die Außennormalen n1 des Dreiecks mit
// a → b und n2 des Nachbarn mit b → a –, ist der Querschnitt dort eine Ecke. Liegt p zwischen den waagerechten Normalen w1, w2
// beider Flächen (gleiches Vorzeichen von w1 × p, p × w2 und w1 × w2), ragt die Ecke je Schicht um |p| über die darunter → atan(|p|).
// Nicht gezählt: Kanten auf dem Bett, fast waagerechte Kanten (|Δz| < 2 % der Länge), fast waagerechte Flächen (|w| < 0,001).
// → { grad, bei: [r, z], flaeche } (flaeche = größter Überhang der Dreiecke, wie netzMessung)
// pruefeDruck und die eigene Messung einig? Verglichen wird das Größere aus Fläche und Kante: Eine Kante zwischen zwei fast gleich
// geneigten Dreiecken zählt das eine Maß knapp als Ecke, das andere als eben – sie ist dann so steil wie die Fläche daneben.
const kantenEinig = (p, mk) => Math.abs(Math.max(p.kantenGrad, p.ueberhangGrad) - Math.max(mk.grad, mk.flaeche)) <= 0.05;
function kantenMessung(pos, idx) {
  const nP = pos.length / 3, nT = idx.length / 3, n = new Float64Array(3 * nT);
  let sinMax = 0;
  for (let t = 0; t < nT; t++) {
    const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
    const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0], l = Math.hypot(x, y, z) || 1;
    n[3 * t] = x / l; n[3 * t + 1] = y / l; n[3 * t + 2] = z / l;
    if (z < 0 && Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) > 1e-6) sinMax = Math.max(sinMax, -z / l);
  }
  // gerichtete Kanten nach ihrem Anfangspunkt (Zählsortierung): Kante e = 3 · t + k läuft von idx[e] nach idx[3 · t + (k + 1) % 3]
  const ab = new Int32Array(nP + 1), kante = new Int32Array(3 * nT);
  for (let e = 0; e < 3 * nT; e++) ab[idx[e] + 1]++;
  for (let i = 0; i < nP; i++) ab[i + 1] += ab[i];
  const frei = ab.slice();
  for (let e = 0; e < 3 * nT; e++) kante[frei[idx[e]]++] = e;
  const ende = (e) => idx[3 * Math.floor(e / 3) + (e % 3 + 1) % 3];
  let best = 0, bei = null;
  for (let e = 0; e < 3 * nT; e++) {
    const a = idx[e], b = ende(e), t = Math.floor(e / 3);
    if (!(a < b)) continue;                                                    // jede Kante einmal (vom kleineren Punkt aus)
    let g = -1;
    for (let k = ab[b]; k < ab[b + 1]; k++) if (ende(kante[k]) === a) { g = Math.floor(kante[k] / 3); break; }
    if (g < 0) continue;
    const d = [pos[3 * b] - pos[3 * a], pos[3 * b + 1] - pos[3 * a + 1], pos[3 * b + 2] - pos[3 * a + 2]];
    if (pos[3 * a + 2] < 1e-4 && pos[3 * b + 2] < 1e-4) continue;
    if (Math.abs(d[2]) < 0.02 * Math.hypot(...d)) continue;
    const n1 = [n[3 * t], n[3 * t + 1], n[3 * t + 2]], n2 = [n[3 * g], n[3 * g + 1], n[3 * g + 2]];
    const kx = n1[1] * n2[2] - n1[2] * n2[1], ky = n1[2] * n2[0] - n1[0] * n2[2], kz = n1[0] * n2[1] - n1[1] * n2[0];
    if (!(kx * d[0] + ky * d[1] + kz * d[2] > 1e-6 * Math.hypot(...d))) continue;   // Kehle oder eben
    const s = d[2] > 0 ? 1 : -1, px = s * d[0] / Math.abs(d[2]), py = s * d[1] / Math.abs(d[2]);
    const l1 = Math.hypot(n1[0], n1[1]), l2 = Math.hypot(n2[0], n2[1]);
    if (l1 < 1e-3 || l2 < 1e-3) continue;
    const w1 = [n1[0] / l1, n1[1] / l1], w2 = [n2[0] / l2, n2[1] / l2], q = w1[0] * w2[1] - w1[1] * w2[0];
    if (Math.abs(q) < 1e-9) continue;
    const c1 = w1[0] * py - w1[1] * px, c2 = px * w2[1] - py * w2[0];
    if (c1 * q < 0 || c2 * q < 0) continue;
    const tn = Math.hypot(px, py);
    if (tn > best) { best = tn; const unten = pos[3 * a + 2] < pos[3 * b + 2] ? a : b; bei = [Math.hypot(pos[3 * unten], pos[3 * unten + 1]), pos[3 * unten + 2]]; }
  }
  return { grad: Math.atan(best) * 180 / Math.PI, bei, flaeche: Math.asin(Math.min(1, sinMax)) * 180 / Math.PI };
}

// Schichtprobe (langsam, nur für einzelne Netze): Schnitt alle 1 mm (ab einer krummen Höhe, damit kein Netzpunkt genau in der
// Schnittebene liegt), die Schnittlinien in ein Polarraster (0,5° × 0,5 mm) getragen.
// Jede belegte Zelle einer Schicht braucht in der Schicht darunter eine belegte Zelle in der Nähe (45° Überhang je Schicht +
// Rastermaß) — sonst hinge dort etwas in der Luft. → Anzahl der Zellen ohne Auflage
function schichtProbe(pos, idx, zMax) {
  const NT = 720, NR = 260, SCHRITT = 1, AB = 0.4871, schichten = Math.floor((zMax - AB) / SCHRITT) + 1, raster = [];
  for (let s = 0; s < schichten; s++) raster.push(new Uint8Array(NT * NR));
  for (let t = 0; t < idx.length; t += 3) {
    const P = [idx[t], idx[t + 1], idx[t + 2]].map((i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]);
    const lo = Math.min(P[0][2], P[1][2], P[2][2]), hi = Math.max(P[0][2], P[1][2], P[2][2]);
    for (let s = Math.max(0, Math.ceil((lo - AB) / SCHRITT)); s < schichten && AB + s * SCHRITT <= hi; s++) {
      const z = AB + s * SCHRITT, schnitt = [];
      for (let e = 0; e < 3; e++) {
        const a = P[e], b = P[(e + 1) % 3];
        if ((a[2] - z) * (b[2] - z) < 0) { const w = (z - a[2]) / (b[2] - a[2]); schnitt.push([a[0] + w * (b[0] - a[0]), a[1] + w * (b[1] - a[1])]); }
      }
      if (schnitt.length !== 2) continue;
      const [p, q] = schnitt, n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.2));
      for (let k = 0; k <= n; k++) {
        const x = p[0] + (q[0] - p[0]) * k / n, y = p[1] + (q[1] - p[1]) * k / n;
        const it = Math.floor((Math.atan2(y, x) + Math.PI) / (2 * Math.PI) * NT) % NT, ir = Math.min(NR - 1, Math.floor(Math.hypot(x, y) / 0.5));
        raster[s][it * NR + ir] = 1;
      }
    }
  }
  let ohne = 0;
  for (let s = 1; s < schichten; s++) {
    const oben = raster[s], unten = raster[s - 1];
    for (let it = 0; it < NT; it++) for (let ir = 0; ir < NR; ir++) {
      if (!oben[it * NR + ir]) continue;
      const dt = Math.min(40, Math.ceil(1.6 / Math.max(0.5, ir * 0.5) / (2 * Math.PI / NT)));   // 1,6 mm Bogen in Zellen
      let auflage = false;
      for (let a = -dt; a <= dt && !auflage; a++) { const jt = (it + a + NT) % NT; for (let b = -3; b <= 3; b++) { const jr = ir + b; if (jr >= 0 && jr < NR && unten[jt * NR + jr]) { auflage = true; break; } } }
      if (!auflage) ohne++;
    }
  }
  return ohne;
}

// Durchbrochene Schirme — eigene Messung in der ABWICKLUNG der Außenhaut (Winkel × Höhe; Zellen 0,3 mm hoch und am größten
// Umfang 0,3 mm breit, weiter innen schmaler). Alle Wand-Dreiecke, deren Normale nach außen zeigt, werden ins Raster getragen;
// was frei bleibt, ist Loch. Benutzt keinen Code des Moduls. Gemessen wird:
//    fussMm, randMm   so hoch ist die Wand unten und oben rundum geschlossen
//    lochAnteil       offene Fläche / Mantelfläche (Zellen mit ihrem Umfang und der Länge entlang der Wand gewichtet)
//    loecher          Anzahl der Löcher (zusammenhängende freie Gebiete); lochZuKlein = Löcher, in die keine Scheibe Ø 2 mm passt
//    stegRest         Zellen mit Material, die keine Scheibe Ø 2 mm aus Material überdeckt (0 = jeder Steg ist ≥ 2 mm breit);
//                     Abstände als Kettenmaß über die 8 Nachbarn (≤ 8 % zu groß), deshalb wird mit Ø 2,2 mm gemessen
//    ohneAuflage      Zellen mit Material, unter denen in der Zeile darunter (45° + eine Zelle) nichts ist
//    dachFlach        Zellen mit Material, unter denen 2,1 mm tiefer im 45°-Kegel (+ eine Zelle) nichts ist — der obere Rand eines
//                     Lochs stiege dort flacher als 45° gegen die Waagerechte
function gitterMessung(n, h) {
  const { pos, idx, teil } = n, ZELLE = 0.3, RADIUS = 1.1;
  let rMax = 0;
  for (let i = 0; i < teil.length; i++) if (teil[i] === 0) rMax = Math.max(rMax, Math.hypot(pos[3 * i], pos[3 * i + 1]));
  const NT = Math.ceil(2 * Math.PI * rMax / ZELLE), NZ = Math.floor(h / ZELLE), dT = 2 * Math.PI / NT, voll = new Uint8Array(NT * NZ), rad = new Float32Array(NZ);
  for (let t = 0; t < idx.length; t += 3) {
    if (teil[idx[t]] !== 0) continue;
    const P = [0, 1, 2].map((e) => [pos[3 * idx[t + e]], pos[3 * idx[t + e] + 1], pos[3 * idx[t + e] + 2]]);
    const nx = (P[1][1] - P[0][1]) * (P[2][2] - P[0][2]) - (P[1][2] - P[0][2]) * (P[2][1] - P[0][1]), ny = (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]);
    const nz = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]), mx = P[0][0] + P[1][0] + P[2][0], my = P[0][1] + P[1][1] + P[2][1];
    if (!(nx * mx + ny * my > 0.3 * Math.hypot(nx, ny, nz) * Math.hypot(mx, my))) continue;      // nur die Außenhaut
    const w0 = Math.atan2(P[0][1], P[0][0]), u = [w0 / dT], v = P.map((p) => p[2] / ZELLE), r = P.map((p) => Math.hypot(p[0], p[1]));
    for (let e = 1; e < 3; e++) { let d = Math.atan2(P[e][1], P[e][0]) - w0; if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; u.push((w0 + d) / dT); }
    const det = (u[1] - u[0]) * (v[2] - v[0]) - (u[2] - u[0]) * (v[1] - v[0]);
    if (Math.abs(det) < 1e-12) continue;
    const k1 = Math.min(NZ - 1, Math.floor(Math.max(...v) - 0.5)), j1 = Math.floor(Math.max(...u) - 0.5);
    for (let k = Math.max(0, Math.ceil(Math.min(...v) - 0.5)); k <= k1; k++) {
      for (let j = Math.ceil(Math.min(...u) - 0.5); j <= j1; j++) {
        const px = j + 0.5 - u[0], py = k + 0.5 - v[0], a = (px * (v[2] - v[0]) - (u[2] - u[0]) * py) / det, b = ((u[1] - u[0]) * py - px * (v[1] - v[0])) / det;
        if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue;
        voll[k * NT + ((j % NT) + NT) % NT] = 1;
        rad[k] = Math.max(rad[k], r[0] + a * (r[1] - r[0]) + b * (r[2] - r[0]));
      }
    }
  }
  // Fußband, Randreif, Lochanteil
  const frei = new Int32Array(NZ);
  for (let k = 0; k < NZ; k++) { let f = 0; for (let j = 0; j < NT; j++) if (!voll[k * NT + j]) f++; frei[k] = f; }
  let fuss = 0, rand = 0, offen = 0, mantel = 0;
  while (fuss < NZ && !frei[fuss]) fuss++;
  while (rand < NZ && !frei[NZ - 1 - rand]) rand++;
  for (let k = 0; k < NZ; k++) { const ds = Math.hypot(ZELLE, 0.5 * (rad[Math.min(NZ - 1, k + 1)] - rad[Math.max(0, k - 1)])); offen += frei[k] * rad[k] * ds; mantel += NT * rad[k] * ds; }
  // Abstand jeder Zelle zur nächsten Quelle (Kettenmaß: waagerecht Bogen der Zeile, senkrecht ZELLE, schräg die Diagonale), rundum geschlossen
  const abstand = (quelle) => {
    const D = new Float32Array(NT * NZ);
    for (let i = 0; i < D.length; i++) D[i] = quelle(i) ? 0 : 1e9;
    const lauf = (k, richtung) => {   // +1: Zeilen von unten nach oben, Zellen nach rechts; −1: umgekehrt
      const b = rad[k] * dT, d = Math.hypot(b, ZELLE), o = k * NT, kn = k - richtung, q = kn * NT, nachbar = kn >= 0 && kn < NZ;
      for (let s = 0; s < NT + 32; s++) {
        const j = richtung > 0 ? s % NT : NT - 1 - s % NT;
        let x = Math.min(D[o + j], D[o + (j - richtung + NT) % NT] + b);
        if (nachbar) x = Math.min(x, D[q + j] + ZELLE, D[q + (j + 1) % NT] + d, D[q + (j + NT - 1) % NT] + d);
        D[o + j] = x;
      }
    };
    for (let k = 0; k < NZ; k++) lauf(k, 1);
    for (let k = NZ - 1; k >= 0; k--) lauf(k, -1);
    return D;
  };
  const zumLoch = abstand((i) => !voll[i]), zumKern = abstand((i) => voll[i] && zumLoch[i] >= RADIUS), zumStoff = abstand((i) => voll[i]);
  let stegRest = 0;
  for (let i = 0; i < voll.length; i++) if (voll[i] && zumKern[i] > RADIUS + ZELLE) stegRest++;
  // Löcher zählen, je Loch die größte Scheibe. Als ein Loch gilt, was höchstens zwei Zellen (0,6 mm) auseinanderliegt: die schräge Spitze
  // eines geneigten Schlitzes ist schmaler als eine Zelle und zerfiele sonst in Splitter; Stege (≥ 2 mm, eigens gemessen) trennen weiterhin
  const marke = new Uint8Array(NT * NZ), stapel = [];
  let loecher = 0, lochZuKlein = 0;
  for (let i0 = 0; i0 < voll.length; i0++) {
    if (voll[i0] || marke[i0]) continue;
    let weit = 0;
    marke[i0] = 1; stapel.push(i0);
    while (stapel.length) {
      const i = stapel.pop(), k = Math.floor(i / NT), j = i - k * NT;
      if (zumStoff[i] > weit) weit = zumStoff[i];
      for (let dk = -2; dk <= 2; dk++) {
        if (k + dk < 0 || k + dk >= NZ) continue;
        for (let dj = -2; dj <= 2; dj++) { const m = (k + dk) * NT + (j + dj + NT) % NT; if (!voll[m] && !marke[m]) { marke[m] = 1; stapel.push(m); } }
      }
    }
    loecher++;
    if (weit < RADIUS) lochZuKlein++;
  }
  // Auflage: Zeile für Zeile, und das Dach über 7 Zeilen (2,1 mm)
  const summe = [];
  let ohneAuflage = 0, dachFlach = 0;
  for (let k = 0; k < NZ; k++) {
    const S = new Int32Array(NT + 1);
    for (let j = 0; j < NT; j++) S[j + 1] = S[j] + voll[k * NT + j];
    summe.push(S);
    const a = rad[k] * dT, stoffIn = (T, j, w) => { const lo = j - w, hi = j + w + 1; return w >= NT / 2 ? T[NT] : (T[Math.min(NT, hi)] - T[Math.max(0, lo)]) + (lo < 0 ? T[NT] - T[NT + lo] : 0) + (hi > NT ? T[hi - NT] : 0); };
    for (let j = 0; j < NT && k > 0; j++) {
      if (!voll[k * NT + j]) continue;
      if (!stoffIn(summe[k - 1], j, Math.ceil(ZELLE / a) + 1)) ohneAuflage++;
      if (k >= 7 && !stoffIn(summe[k - 7], j, Math.floor(7 * ZELLE / a) + 1)) dachFlach++;
    }
  }
  return { fussMm: fuss * ZELLE, randMm: rand * ZELLE, lochAnteil: offen / mantel, loecher, lochZuKlein, stegRest, ohneAuflage, dachFlach, zellen: NT * NZ };
}

// Fußflansch (letzter Körper, nur mit Speichen), direkt am Netz: Höhe, Breite am Bett (innen senkrecht, außen folgt er der Wand – bei
// einer Wand, die sich nach oben verjüngt, ist er unten bis ≈ 4 mm breiter), Abstand zum Freiraum und Sitz in der Wand – die Wand
// wird dazu knapp über dem Bett, knapp unter der Ringoberkante und knapp unter dem Ende der Fase waagerecht geschnitten
function flanschMessung(n) {
  const { pos, idx, koerper } = n, fl = koerper.at(-1), w = koerper[0], zF = K.RING_DICKE + K.FLANSCH_FASE, hoehen = [0, K.RING_DICKE, zF], aussen = [0, 0, 0];
  let innen = Infinity, zMax = 0, fremd = 0, imFreiraum = 0;
  for (let e = 3 * fl.von; e < 3 * fl.bis; e++) {
    const i = idx[e], r = Math.hypot(pos[3 * i], pos[3 * i + 1]), z = pos[3 * i + 2], k = hoehen.findIndex((h) => Math.abs(h - z) < 1e-4);
    if (k < 0 || n.teil[i] !== 1) fremd++; else aussen[k] = Math.max(aussen[k], r);
    innen = Math.min(innen, r); zMax = Math.max(zMax, z);
    if (z > K.RING_DICKE + 1e-4 && r < K.RING_FREI.d / 2) imFreiraum++;
  }
  const flanschBei = (z) => (z <= K.RING_DICKE ? aussen[0] + (aussen[1] - aussen[0]) * z / K.RING_DICKE : aussen[1] + (aussen[2] - aussen[1]) * (z - K.RING_DICKE) / K.FLANSCH_FASE);
  let eindringen = Infinity, haut = Infinity;
  for (const z0 of [0.02, K.RING_DICKE - 0.02, zF - 0.02]) {
    const rs = [];
    for (let e = 3 * w.von; e < 3 * w.bis; e += 3) for (let k = 0; k < 3; k++) {
      const a = 3 * idx[e + k], b = 3 * idx[e + (k + 1) % 3];
      if ((pos[a + 2] - z0) * (pos[b + 2] - z0) < 0) { const u = (z0 - pos[a + 2]) / (pos[b + 2] - pos[a + 2]); rs.push(Math.hypot(pos[a] + u * (pos[b] - pos[a]), pos[a + 1] + u * (pos[b + 1] - pos[a + 1]))); }
    }
    let lo = Infinity, hi = 0; for (const r of rs) { if (r < lo) lo = r; if (r > hi) hi = r; }
    const mitte = (lo + hi) / 2; let innenMax = 0, aussenMin = Infinity;
    for (const r of rs) { if (r < mitte) innenMax = Math.max(innenMax, r); else aussenMin = Math.min(aussenMin, r); }
    eindringen = Math.min(eindringen, flanschBei(z0) - innenMax); haut = Math.min(haut, aussenMin - flanschBei(z0));
  }
  return { hoehe: zMax, breite: aussen[0] - innen, innenR: innen, fremd, imFreiraum, eindringen, haut };
}
// Doppelt belegtes Volumen (mm³), unabhängig gemessen: Stichprobe senkrechter Säulen durch den Fußbereich, je Säule die Strecken,
// auf denen mehr als ein Körper liegt (Windungszahl ≥ 2). Vergleich mit Summe der Körper − info.volumenMm3.
function doppeltBelegt(n, proben = 150000) {
  const { pos, idx } = n; let rMax = 0;
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 2] < 6) rMax = Math.max(rMax, Math.hypot(pos[i], pos[i + 1]));
  const N = Math.ceil(2 * rMax) + 2, off = rMax + 1, zellen = Array.from({ length: N * N }, () => []);
  for (let e = 0; e < idx.length; e += 3) {
    const a = 3 * idx[e], b = 3 * idx[e + 1], c = 3 * idx[e + 2];
    const x0 = Math.min(pos[a], pos[b], pos[c]), x1 = Math.max(pos[a], pos[b], pos[c]), y0 = Math.min(pos[a + 1], pos[b + 1], pos[c + 1]), y1 = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]);
    if (x1 < -rMax || x0 > rMax || y1 < -rMax || y0 > rMax) continue;
    for (let i = Math.max(0, Math.floor(x0 + off)); i <= Math.min(N - 1, Math.floor(x1 + off)); i++) for (let j = Math.max(0, Math.floor(y0 + off)); j <= Math.min(N - 1, Math.floor(y1 + off)); j++) zellen[i * N + j].push(e);
  }
  let saat = 12345, summe = 0; const zufall = () => (saat = (saat * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let p = 0; p < proben; p++) {
    const x = (2 * zufall() - 1) * rMax, y = (2 * zufall() - 1) * rMax, schnitte = [];
    for (const e of zellen[Math.floor(x + off) * N + Math.floor(y + off)]) {
      const a = 3 * idx[e], b = 3 * idx[e + 1], c = 3 * idx[e + 2];
      const fl = (pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (pos[b + 1] - pos[a + 1]); if (Math.abs(fl) < 1e-12) continue;
      const w0 = ((pos[b] - x) * (pos[c + 1] - y) - (pos[c] - x) * (pos[b + 1] - y)) / fl, w1 = ((pos[c] - x) * (pos[a + 1] - y) - (pos[a] - x) * (pos[c + 1] - y)) / fl, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      schnitte.push([w0 * pos[a + 2] + w1 * pos[b + 2] + w2 * pos[c + 2], fl > 0 ? -1 : 1]);   // Normale nach oben: Austritt
    }
    schnitte.sort((p1, p2) => p1[0] - p2[0] || p2[1] - p1[1]);
    let w = 0, zv = 0;
    for (const [z, d] of schnitte) { if (w >= 2) summe += (w - 1) * (z - zv); w += d; zv = z; }
  }
  return summe / proben * 4 * rMax * rMax;
}

console.log('D Netz');
const { baueSchirm, pruefeDruck, stlBinaer, INSPIRATIONEN } = G;
// Ecken: je Form die vier Ecken des Größenbereichs und die Standardgröße; glatt je einmal, Rippen und Plissee je Größe an zwei
// von acht Reglerecken (Anzahl min/max × Tiefe min/max × Drall −max/+max, reihum — über die Größen kommt jede Ecke vor);
// an der Standardgröße größte Tiefe ohne Drall mit kleinster und größter Anzahl.
// Alle weiteren Oberflächen: jeder Regler, den sie haben (auch „dichte“), steht an jeder Ecke auf min oder max — je Größe EINE
// Ecke, über Größen und Formen reihum jede Kombination; an der Standardgröße abwechselnd größte Tiefe mit kleinster Anzahl oder
// alles am Anschlag, ohne Drall (Laufzeit: die Prüfung je Netz kostet ≈ 0,1–0,4 s — fünf Ecken je Form und Oberfläche)
const ecken = [];
const ALT = ['glatt', 'rippen', 'plissee'], ECKBIT = { anzahl: 1, tiefe: 2, drall: 4, dichte: 8 };
for (const [fi, f] of FORMEN.entries()) {
  const groessen = [[f.d.min, 'min'], [f.d.min, 'max'], [f.d.max, 'min'], [f.d.max, 'max'], [f.d.std, null]]
    .map(([d, w], i) => ({ form: f.id, d, h: w ? bereiche({ form: f.id, d }).h[w] : f.h.std, ...(f.stufen ? { stufen: i % 2 ? f.stufen.max : f.stufen.min } : {}) }));
  for (const o of OBERFLAECHEN) {
    groessen.forEach((g, i) => {
      const regler = Object.keys(o.regler);
      if (!regler.length) { ecken.push(normalisiere({ ...g, oberflaeche: o.id })); return; }
      const b = bereiche({ ...g, oberflaeche: o.id }).regler;
      const ks = i === 4 ? (ALT.includes(o.id) ? [2, 3 + 8] : [(fi + OBERFLAECHEN.indexOf(o)) % 2 ? 2 : 3 + 8]) : ALT.includes(o.id) ? [(2 * i) % 8, (2 * i + 5) % 8] : [(2 * i + 5 * ((fi + i) % 2)) % 8 + 8 * (((fi >> 1) + i) % 2)];
      for (const k of ks) {
        const c = { ...g, oberflaeche: o.id };
        for (const r of regler) c[r] = r === 'drall' && i === 4 ? 0 : k & ECKBIT[r] ? b[r].max : b[r].min;
        ecken.push(normalisiere(c));
      }
    });
  }
}
const INFO_FELDER = ['d', 'h', 'r0', 'oeffnungD', 'wand', 'lochAnteil', 'tiefe', 'tiefeBegrenzt', 'dreiecke', 'volumenMm3', 'gewichtG', 'ueberhangGrad', 'druckbar', 'leuchtmittelSchautHeraus', 'speichen', 'flansch', 'hinweise'];
const vorschau = new Map();   // kode → { info, volumen } für den Vergleich mit der Druckqualität
const FAMILIE = new Map(OBERFLAECHEN.map((o) => [o.id, o.familie]));
// Dreiecke höchstens: das Relief hat ein eigenes, feineres Raster (Julian, 16.12.2026: „die textur muss feiner sein“) – Vorschau ≈ 1,3 mm,
// Druck höchstens 0,54 mm, große Schirme also mit mehr Punkten (240 × 240 ≈ 2,6 Mio. Dreiecke); Vorschau 80 000 Punkte, mit Fuß, Rand und
// Fassung bis ≈ 321 000 Dreiecke (Waben a40, weil die Spalten ein Vielfaches der Waben sind); alle anderen Familien wie bisher
const DREIECKE_MAX = (oberflaeche, qualitaet) => (FAMILIE.get(oberflaeche) === 'relief' ? (qualitaet === 'druck' ? 2700000 : 330000) : (qualitaet === 'druck' ? 700000 : 150000));
// Durchbrochen: Urteil über eine Abwicklungsmessung (null = in Ordnung, sonst die Messwerte)
const gitterUrteil = (a, info) => (a.fussMm >= K.FUSS_GLATT - 0.3 && a.randMm >= 4 && a.loecher >= 6 && a.lochZuKlein === 0 && a.stegRest === 0 && a.ohneAuflage === 0 && a.dachFlach === 0
  && Math.abs(a.lochAnteil - info.lochAnteil) <= 0.02 && info.lochAnteil >= 0.05 && info.lochAnteil <= 0.8 ? null : { ...a, info: info.lochAnteil });
{
  baueSchirm(standard());     // Anlauf (JIT), zählt nicht zur Laufzeit
  const wurf = [], aufbau = [], pruefung = [], eigene = [], masse = [], loch = [], einig = [], budget = [], begrenzt = [], zeiten = [], zeitenPruef = [], gitter = [], gitterAnteil = [], zeitenGitter = [], flansch = [], kantenUneins = [];
  let mitFlansch = 0, flanschSitz = 9, flanschHaut = 9, flanschFrei = 99, meiste = 0, flachste = 90, duennste = 9, anzahlBegrenzt = 0, wenigsteLoecher = Infinity, kanteOffen = 0, kanteZu = 0;
  for (const c of ecken) {
    const kode = kodiere(c);
    let n, t0 = performance.now();
    try { n = baueSchirm(c); } catch (e) { wurf.push([kode, String(e)]); continue; }
    zeiten.push(performance.now() - t0);
    const { pos, idx, dicke, teil, info } = n, nP = pos.length / 3;
    t0 = performance.now(); const p = pruefeDruck(n); zeitenPruef.push(performance.now() - t0);
    const m = netzMessung(pos, idx), offen = FAMILIE.get(c.oberflaeche) === 'durchbrochen', mk = kantenMessung(pos, idx);
    if (offen) kanteOffen = Math.max(kanteOffen, mk.grad); else kanteZu = Math.max(kanteZu, mk.grad);
    // Kanten: pruefeDruck misst wie die eigene Messung; info.ueberhangGrad = größter Überhang aus Flächen UND Kanten (geschlossene
    // Wände: info nur aus den Flächen – ihre Grate liegen unter UEBERHANG_MAX, hier mitgeprüft)
    if (!(kantenEinig(p, mk) && mk.grad <= K.UEBERHANG_MAX
      && Math.abs(info.ueberhangGrad - Math.max(m.ueberhang, offen ? mk.grad : 0)) <= (offen ? 0.15 : 0.06))) kantenUneins.push([kode, p.kantenGrad, mk.grad, m.ueberhang, info.ueberhangGrad]);
    if (offen) {
      t0 = performance.now(); const a = gitterMessung(n, c.h), urteil = gitterUrteil(a, info); zeitenGitter.push(performance.now() - t0);
      if (urteil || info.hinweise.some((h) => /Durchbrüche/.test(h))) gitter.push([kode, urteil, info.hinweise]);
      gitterAnteil.push(info.lochAnteil); wenigsteLoecher = Math.min(wenigsteLoecher, a.loecher);
    }
    let dickeOk = dicke.length === nP && teil.length === nP;
    for (let i = 0; i < nP && dickeOk; i++) dickeOk = teil[i] === 1 ? dicke[i] === 99 : teil[i] === 0 && dicke[i] >= K.WAND_MIN && dicke[i] <= 3;
    if (!(pos instanceof Float32Array && idx instanceof Uint32Array && dicke instanceof Float32Array && teil instanceof Uint8Array && idx.length % 3 === 0 && dickeOk
      && INFO_FELDER.every((k) => k in info) && info.druckbar === true && info.wand === (offen ? K.WAND_GITTER : K.WAND) && (offen || info.lochAnteil === 0) && info.dreiecke === idx.length / 3 && Array.isArray(info.hinweise)
      && Math.abs(info.gewichtG - info.volumenMm3 / 1000 * K.DICHTE) <= 1 && info.gewichtG > 20 && info.gewichtG < 450 && [0, 3, 4].includes(info.speichen) && info.flansch === (info.speichen > 0) && n.koerper.length === (info.speichen ? info.speichen + 3 : 2))) aufbau.push(kode);
    if (!(p.ok && p.dicht && p.zusammenhaengend && p.bauraumOk && p.fehler.length === 0 && p.minWand >= K.WAND_MIN)) pruefung.push([kode, p.fehler, p.minWand]);
    if (info.speichen) {
      const f = flanschMessung(n);
      mitFlansch++; flanschSitz = Math.min(flanschSitz, f.eindringen); flanschHaut = Math.min(flanschHaut, f.haut); flanschFrei = Math.min(flanschFrei, f.innenR - K.RING_FREI.d / 2);
      if (!(f.fremd === 0 && f.imFreiraum === 0 && Math.abs(f.hoehe - K.RING_DICKE - K.FLANSCH_FASE) < 1e-4 && f.breite >= K.FLANSCH_BREITE - 1e-3 && f.breite <= K.FLANSCH_BREITE + 4.2
        && f.eindringen >= K.DURCHDRINGUNG && f.haut >= 0.15 && f.innenR >= K.RING_AUSSEN_D / 2 + K.VOLLSCHEIBE_BIS - K.FLANSCH_BREITE - 1e-3)) flansch.push([kode, f]);
    }
    if (m.kanten || m.entartet || m.lose || m.inDerLuft || m.ueberhang > K.UEBERHANG_MAX + 0.01) eigene.push([kode, m.kanten, m.entartet, m.lose, m.inDerLuft, m.ueberhang]);
    if (!(Math.abs(2 * m.rMax - c.d) <= 0.02 && Math.abs(m.zMax - c.h) < 1e-3 && m.zMin === 0 && 2 * m.rMax <= K.BAURAUM.d + 0.02 && m.zMax <= K.BAURAUM.h + 1e-3
      && Math.abs(info.d - c.d) <= 0.05 && info.h === c.h && info.oeffnungD >= K.OEFFNUNG_MIN_D)) masse.push([kode, 2 * m.rMax, m.zMax, m.zMin, info.oeffnungD]);
    if (!(Math.abs(m.rMin - K.LOCH_D / 2) < 1e-4 && m.lochPunkte >= K.LOCH_SEGMENTE)) loch.push([kode, 2 * m.rMin, m.lochPunkte]);
    if (!(Math.abs(p.ueberhangGrad - m.ueberhang) < 0.02 && Math.abs(m.volumen - info.volumenMm3) < 0.035 * m.volumen && info.volumenMm3 <= m.volumen + 1)) einig.push([kode, p.ueberhangGrad, info.ueberhangGrad, m.ueberhang, info.volumenMm3, m.volumen]);
    if (info.dreiecke > DREIECKE_MAX(c.oberflaeche, 'vorschau')) budget.push([kode, info.dreiecke]);
    const hatHinweis = info.hinweise.some((h) => /^(Tiefe|Relief) /.test(h));
    if (info.tiefeBegrenzt === null ? hatHinweis : !(info.tiefeBegrenzt >= 0 && info.tiefeBegrenzt < info.tiefe && hatHinweis)) begrenzt.push([kode, info.tiefe, info.tiefeBegrenzt, info.hinweise]);
    if (info.tiefeBegrenzt !== null) anzahlBegrenzt++;
    meiste = Math.max(meiste, info.dreiecke); flachste = Math.min(flachste, 90 - m.ueberhang); duennste = Math.min(duennste, p.minWand);
    vorschau.set(kode, { info, volumen: m.volumen });
  }
  const mittel = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), ms = (x) => `${Math.round(x)} ms`;
  check(wurf.length === 0 && ecken.length >= 300, `baueSchirm wirft nie: ${ecken.length} Ecken (13 Formen × ${OBERFLAECHEN.length} Oberflächen; Größen- und Reglerecken) in Vorschauqualität`, wurf.slice(0, 3));
  check(aufbau.length === 0, 'Rückgabe: pos/idx/dicke/teil mit den vereinbarten Typen, dicke = 99 an Ring und Speichen, info vollständig, druckbar', aufbau.slice(0, 5));
  {   // Darstellung: die Relief-Wand bringt einen eigenen Knickwinkel mit (lampen-3d zeichnet ihre Stegflanken weich), sonst niemand
    const kw = (kode) => baueSchirm(dekodiere(kode)).koerper.map((k) => k.knick ?? null);
    const rel = ['stapel.180x210.s3.zellen.t1k3.q3.elfenbein', 'tropfen.180x220.waben.a16.t1k3.senf', 'trommel.200x160.flechtwerk.a14.t1k3.d45.mokka'].map(kw);
    const sonst = ['kuppel.220x160.plissee.a48.t4.d0.elfenbein', 'kuppel.220x160.netz.a24.q3.elfenbein', 'tulpe.180x200.facetten.a10.q4.salbei', 'kuppel.220x160.glatt.elfenbein'].map(kw);
    check(rel.every((l) => l[0] === 60 && l.slice(1).every((x) => x === null)) && sonst.every((l) => l.every((x) => x === null)),
      'Darstellung: nur die Relief-Wand hat koerper[0].knick = 60 (Fassung und alle anderen Familien ohne)', { rel, sonst });
  }
  check(pruefung.length === 0, `pruefeDruck: alle Ecken ok — dicht, ein Teil, im Bauraum, Wand ≥ ${K.WAND_MIN} mm (dünnste Stelle ${duennste.toFixed(3)} mm)`, pruefung.slice(0, 4));
  check(eigene.length === 0, `eigene Messung am Netz: jede Kante hat genau eine Gegenkante, nichts entartet, kein Punkt in der Luft, Überhang ≤ ${K.UEBERHANG_MAX}° (steilste Stelle ${(90 - flachste).toFixed(2)}°)`, eigene.slice(0, 4));
  check(masse.length === 0, 'Maße am Netz: größter Durchmesser = d (± 0,02 mm), Höhe = h, steht auf z = 0, im Bauraum, Lichtöffnung ≥ OEFFNUNG_MIN_D', masse.slice(0, 4));
  check(loch.length === 0, `Loch der Fassung: kleinster Radius im ganzen Netz = LOCH_D / 2 = ${K.LOCH_D / 2} mm, Kreis mit ≥ ${K.LOCH_SEGMENTE} Punkten`, loch.slice(0, 4));
  check(einig.length === 0, 'info und pruefeDruck stimmen mit der eigenen Messung überein (Überhang; Volumen höchstens 3,5 % unter der Summe der Körper – so viel belegen Ring, Speichen, Flansch und Wand bei kleinen Schirmen doppelt, unten nachgemessen)', einig.slice(0, 3));
  check(kantenUneins.length === 0 && kanteOffen > 40, `Kanten: pruefeDruck.kantenGrad = eigenes Kantenmaß (± 0,05°), höchstens ${K.UEBERHANG_MAX}° – durchbrochen steilste Ecke ${kanteOffen.toFixed(2)}°, geschlossen ${kanteZu.toFixed(2)}°; info.ueberhangGrad = Maximum aus Flächen und Kanten`, kantenUneins.slice(0, 4));
  check(flansch.length === 0 && mitFlansch > 300 && mitFlansch < ecken.length - 100, `Fußflansch an allen ${mitFlansch} Ecken mit Speichen (ohne: ${ecken.length - mitFlansch} Vollscheiben): ${K.RING_DICKE} + ${K.FLANSCH_FASE} mm hoch, ≥ ${K.FLANSCH_BREITE} mm breit, sitzt ≥ ${flanschSitz.toFixed(2)} mm in der Wand, außen bleiben ≥ ${flanschHaut.toFixed(2)} mm Haut, ≥ ${flanschFrei.toFixed(1)} mm außerhalb des Freiraums`, flansch.slice(0, 3));
  check(begrenzt.length === 0 && anzahlBegrenzt > 20, `Tiefenbegrenzung: tiefeBegrenzt < tiefe immer mit Hinweis, sonst null (${anzahlBegrenzt} Ecken begrenzt)`, begrenzt.slice(0, 3));
  check(budget.length === 0, `Vorschau höchstens 150 000 Dreiecke, Relief 330 000 (meiste: ${meiste})`, budget.slice(0, 3));
  check(gitter.length === 0 && gitterAnteil.length >= 150, `Durchbrochen (Netz, Sterne, Schlitze), ${gitterAnteil.length} Ecken in der Abwicklung gemessen: Fußband ≥ ${K.FUSS_GLATT} mm und Randreif ≥ 4 mm geschlossen, jeder Steg ≥ ${K.STEG_MIN} mm, jedes Loch ≥ ${K.DURCHBRUCH_MIN} mm, Auflage Zeile für Zeile, Lochdächer ≥ 45°, mindestens ${wenigsteLoecher} Löcher, Lochanteil ${Math.min(...gitterAnteil)} … ${Math.max(...gitterAnteil)} wie gemessen (± 0,02); kein Schirm musste Durchbrüche kürzen (Messung im Mittel ${ms(mittel(zeitenGitter))})`, gitter.slice(0, 4));
  check(mittel(zeiten) < 60 && Math.max(...zeiten) < 300, `Laufzeit Vorschau: im Mittel ${ms(mittel(zeiten))}, längstens ${ms(Math.max(...zeiten))} (Ziel: deutlich unter 150 ms); pruefeDruck im Mittel ${ms(mittel(zeitenPruef))}, längstens ${ms(Math.max(...zeitenPruef))}`);
}

{
  // Durchdringungen: Ring, Speichen und Flansch stecken ineinander und in der Wand. info.volumenMm3 zieht das doppelt belegte Volumen
  // ab – hier per Säulen-Stichprobe unabhängig nachgemessen (Vollscheibe, drei und vier Speichen, glatte und runde Innenhaut am Fuß)
  const schlecht = [], werte = [];
  for (const kode of ['trommel.130x80.glatt.x', 'kuppel.220x160.waben.x', 'zwiebel.190x210.sterne.x', 'pilz.240x110.netz.a20.q3.x', 'stapel.240x110.s2.schlitze.x', 'kegel.160x100.facetten.a6.q1.x']) {
    const n = baueSchirm(dekodiere(kode)), summe = netzMessung(n.pos, n.idx).volumen, gerechnet = summe - n.info.volumenMm3, gemessen = doppeltBelegt(n);
    werte.push(`${Math.round(gerechnet)}/${Math.round(gemessen)}`);
    if (!(gemessen > 100 && Math.abs(gerechnet - gemessen) <= 0.12 * gemessen + 30)) schlecht.push([kode, n.info.speichen, gerechnet, gemessen]);
  }
  check(schlecht.length === 0, `doppelt belegtes Volumen an 6 Schirmen nachgemessen (gerechnet/gemessen mm³: ${werte.join(', ')}; höchstens 12 % + 30 mm³ auseinander)`, schlecht);
}
{
  // Durchbrochen am Standard: jede der drei Oberflächen auf jeder Form mit ihren Standardreglern — genug offen für ein Schattenspiel,
  // ohne Hinweis zum Muster; eine glatte Wand hat in derselben Messung kein einziges Loch
  const schlecht = [], anteile = [];
  for (const f of FORMEN) for (const o of OBERFLAECHEN.filter((x) => x.familie === 'durchbrochen')) {
    const n = baueSchirm({ form: f.id, oberflaeche: o.id }), i = n.info;
    anteile.push(i.lochAnteil);
    if (!(i.lochAnteil > 0.1 && i.lochAnteil <= 0.8 && i.druckbar && i.wand === K.WAND_GITTER && i.hinweise.length === (i.leuchtmittelSchautHeraus ? 1 : 0))) schlecht.push([i.kode, i.lochAnteil, i.hinweise]);
  }
  const glatt = baueSchirm({ form: 'kuppel', oberflaeche: 'glatt' }), ag = gitterMessung(glatt, glatt.info.h);
  check(schlecht.length === 0 && anteile.length === 39, `Durchbrochen am Standard: auf allen 13 Formen Lochanteil ${Math.min(...anteile)} … ${Math.max(...anteile)} (> 0,1), kein Hinweis zum Muster`, schlecht.slice(0, 4));
  check(ag.loecher === 0 && ag.lochAnteil === 0 && ag.stegRest === 0 && ag.ohneAuflage === 0 && ag.dachFlach === 0 && Math.abs(ag.fussMm + 0.3 - glatt.info.h) < 0.61, 'Abwicklungsmessung an einer glatten Kuppel: kein Loch, alles geschlossen', ag);
}
{
  // Kantenregel. a) Gegenproben an selbst gebauten Körpern mit bekannter Kantenneigung: Prisma aus zwei Vielecken (unten auf dem
  // Bett, oben in der Höhe H, je Ecke ein Punkt, Deckel als Fächer um die Mitte – auch sternförmige Vielecke sind so geschlossen).
  const prisma = (unten, oben, z0, z1) => {
    const n = unten.length, pos = [], idx = [];
    for (const [x, y] of unten) pos.push(x, y, z0);
    for (const [x, y] of oben) pos.push(x, y, z1);
    const mu = unten.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]), mo = oben.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
    pos.push(mu[0], mu[1], z0, mo[0], mo[1], z1);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, j, n + j, i, n + j, n + i, 2 * n, j, i, 2 * n + 1, n + i, n + j); }
    return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
  };
  const tan = (g) => Math.tan(g * Math.PI / 180), H = 20, Z0 = 0;
  // gekippter Vierkantstab 3 × 3 mm, diagonal geneigt: die vordere Kante hängt um φ über, die Flächen nur um atan(tan φ / √2)
  const stab = (phi) => { const o = tan(phi) * H / Math.SQRT2, q = [[1.5, -1.5], [1.5, 1.5], [-1.5, 1.5], [-1.5, -1.5]]; return prisma(q, q.map(([x, y]) => [x + o, y + o]), Z0, Z0 + H); };
  // Kegelstumpf aus Vielecken (rund: 96 Ecken; gefaltet: 16 Grate, Täler bei 85 % des Radius), Grate bzw. Mantellinien mit Neigung φ
  const kegel = (phi, falten) => {
    const ecken = falten ? 2 * falten : 96, ring = (z) => Array.from({ length: ecken }, (_, i) => { const w = 2 * Math.PI * i / ecken, r = (30 + tan(phi) * z) * (falten && i % 2 ? 0.85 : 1); return [r * Math.cos(w), r * Math.sin(w)]; });
    return prisma(ring(0), ring(H), Z0, Z0 + H);
  };
  const proben = [['Stab 50°', stab(50), 50, true], ['Stab 40°', stab(40), 40, false], ['glatter Kegel 44°', kegel(44, 0), 44, false], ['gefalteter Kegel, Grate 47°', kegel(47, 16), 47, true], ['gefalteter Kegel, Grate 44°', kegel(44, 16), 44, false]];
  const schlecht = [], werte = [];
  for (const [name, n, soll, meldet] of proben) {
    const p = pruefeDruck(n), m = kantenMessung(n.pos, n.idx), gemeldet = p.fehler.some((f) => /^Kante hängt/.test(f));
    werte.push(`${name}: ${p.kantenGrad}° (Flächen ${p.ueberhangGrad}°)`);
    if (!(Math.abs(p.kantenGrad - soll) < 0.05 && Math.abs(m.grad - soll) < 0.05 && gemeldet === meldet && p.ueberhangGrad <= K.UEBERHANG_MAX && (!meldet || (p.kanteBei && p.kanteBei.z >= Z0 - 0.01 && p.kanteBei.z <= Z0 + H)))) schlecht.push([name, p.kantenGrad, m.grad, p.ueberhangGrad, p.fehler]);
  }
  check(schlecht.length === 0, `Kantenmaß, Gegenproben (Flächen überall ≤ 45°): ${werte.join('; ')} – gemeldet nur Stab 50° und Grate 47°`, schlecht);

  // b) die 13 Schirme aus dem Befund der Schichtprüfung (vorher gemessen 46,1 … 50,4°) in Druckqualität: jetzt druckbar mit Reserve
  const BEFUND = [['netzkuppel', 46.5], ['sternenhimmel', 46.3], ['taille.220x150.schlitze.a12.d0.q3.elfenbein', 50.4], ['glocke.240x150.schlitze.a12.d0.q3.elfenbein', 49.8],
    ['kugel.240x150.schlitze.a60.d-25.q1.elfenbein', 48.5], ['kuppel.240x120.netz.a10.q5.elfenbein', 49.9], ['tulpe.200x240.netz.a10.q5.elfenbein', 49.8], ['pilz.240x80.netz.a40.q5.elfenbein', 48.7],
    ['stapel.240x110.s5.netz.a30.q5.elfenbein', 48.6], ['kugel.150x110.netz.a30.q5.elfenbein', 47.9], ['kuppel.240x120.sterne.a72.q5.elfenbein', 46.2], ['kugel.240x220.sterne.a72.q3.elfenbein', 46.2],
    ['stufen.240x110.s3.sterne.a16.q5.elfenbein', 46.1]];
  const befund = [], zahlen = [];
  for (const [name, vorher] of BEFUND) {
    const c = INSPIRATIONEN.find((i) => i.id === name)?.cfg || dekodiere(name), n = baueSchirm(c, { qualitaet: 'druck' }), p = pruefeDruck(n), m = kantenMessung(n.pos, n.idx);
    zahlen.push(`${name.split('.').slice(0, 3).join('.')} ${vorher} → ${p.kantenGrad}`);
    if (!(c && p.ok && p.kantenGrad <= K.KANTEN_ZIEL + 0.5 && Math.abs(m.grad - p.kantenGrad) <= 0.05 && Math.abs(n.info.ueberhangGrad - Math.max(p.ueberhangGrad, p.kantenGrad)) <= 0.15 && n.info.druckbar
      && n.info.lochAnteil >= 0.05 && !n.info.hinweise.some((h) => /Durchbrüche/.test(h)))) befund.push([name, p.fehler, p.kantenGrad, m.grad, n.info.ueberhangGrad, n.info.lochAnteil, n.info.hinweise]);
  }
  check(befund.length === 0, `Befund der Schichtprüfung als Regression, Druckqualität (Kante vorher → jetzt, Grad): ${zahlen.join('; ')} – alle ≤ ${K.KANTEN_ZIEL + 0.5}°, pruefeDruck ok, mit Löchern, ohne Hinweis`, befund.slice(0, 4));

  // c) durchbrochen × 13 Formen × Regler an allen Anschlägen, an der flachsten (Ø max, Höhe min, wenige Stufen), der schlanksten
  // (Ø min, Höhe max, viele Stufen) und der Standardgröße – Kanten mit Reserve, an jedem Anschlag ein Muster mit Löchern
  const faelle = new Map();
  for (const f of FORMEN) {
    const flach = { form: f.id, d: f.d.max, h: bereiche({ form: f.id, d: f.d.max }).h.min, stufen: f.stufen?.min }, schlank = { form: f.id, d: f.d.min, h: bereiche({ form: f.id, d: f.d.min }).h.max, stufen: f.stufen?.max };
    for (const g of [flach, schlank, { form: f.id }]) for (const o of OBERFLAECHEN.filter((x) => x.familie === 'durchbrochen')) {
      const r = bereiche({ ...g, oberflaeche: o.id }).regler, namen = Object.keys(r);
      for (let k = 0; k < 1 << namen.length; k++) { const c = normalisiere({ ...g, oberflaeche: o.id, ...Object.fromEntries(namen.map((x, i) => [x, k & (1 << i) ? r[x].max : r[x].min])) }); faelle.set(kodiere(c), c); }
    }
  }
  const t0 = performance.now(), durch = [];
  let steilKante = 0, steilFlaeche = 0, wenigLoch = 1;
  for (const c of faelle.values()) {
    const n = baueSchirm(c), m = kantenMessung(n.pos, n.idx);
    steilKante = Math.max(steilKante, m.grad); steilFlaeche = Math.max(steilFlaeche, m.flaeche); wenigLoch = Math.min(wenigLoch, n.info.lochAnteil);
    if (!(m.grad <= K.KANTEN_ZIEL + 0.5 && m.flaeche <= K.UEBERHANG_MAX && Math.abs(n.info.ueberhangGrad - Math.max(m.flaeche, m.grad)) <= 0.15 && n.info.druckbar
      && n.info.lochAnteil >= 0.05 && !n.info.hinweise.some((h) => /Durchbrüche/.test(h)))) durch.push([kodiere(c), m.grad, m.flaeche, n.info.ueberhangGrad, n.info.lochAnteil, n.info.hinweise]);
  }
  // d) Grate gefalteter Schirme: Das Kantenmaß fand auch dort Ecken über 45° (Schichtprüfung bestätigt 46,5° an den ersten beiden) –
  // am Fuß, wo die Falten einlaufen, an einem Knick der Form über dem Freiraum und bei Drall (Grat als Wendel über schräger Wand).
  // faltWand repariert mit dem mildesten Mittel: längere Blende am Fuß (Tiefe bleibt), weniger Drall (mit Hinweis), flacher.
  const GRATE = [['taille.180x210.plissee.a96.t8.d0.elfenbein', 46.5, 'blende'], ['kuppel.155x110.plissee.a46.t5.d-40.elfenbein', 46.45, 'blende'], ['taille.160x150.plissee.a96.t8.d0.elfenbein', 47.35],
    ['kuppel.150x120.plissee.a12.t8.d60.elfenbein', 48.55], ['laterne.170x220.plissee.a96.t8.d100.elfenbein', 46.26], ['stapel.130x240.s5.rippen.a72.t6.d145.elfenbein', 46.62], ['tulpe.160x190.plissee.a96.t8.d95.elfenbein', 44.93, 'drall']];
  const grate = [], gratZahlen = [];
  for (const [kode, vorher, mittel] of GRATE) {
    const c = dekodiere(kode), n = baueSchirm(c, { qualitaet: 'druck' }), p = pruefeDruck(n), m = kantenMessung(n.pos, n.idx), i = n.info;
    gratZahlen.push(`${kode.split('.').slice(0, 3).join('.')} ${vorher} → ${p.kantenGrad}`);
    const blende = mittel !== 'blende' || (i.tiefeBegrenzt === null || i.hinweise.some((h) => /bei dieser Anzahl/.test(h))), drall = mittel !== 'drall' || i.hinweise.some((h) => /^Drall hier \d+° statt 95°/.test(h));
    if (!(p.ok && p.kantenGrad <= K.UEBERHANG_MAX - 0.2 && Math.abs(m.grad - p.kantenGrad) <= 0.05 && blende && drall)) grate.push([kode, p.fehler, p.kantenGrad, i.tiefeBegrenzt, i.hinweise]);
  }
  check(grate.length === 0, `Grate gefalteter Schirme, Druckqualität (vorher → jetzt, Grad): ${gratZahlen.join('; ')} – alle ≤ ${K.UEBERHANG_MAX - 0.2}°; am Fuß bleibt die Tiefe (längere Blende), bei Drall der Hinweis „Drall hier …“`, grate.slice(0, 4));

  check(durch.length === 0 && faelle.size >= 500,`Durchbrochen × 13 Formen × Reglerecken (flachste, schlankste und Standardgröße), ${faelle.size} Schirme: steilste Kante ${steilKante.toFixed(2)}° (≤ ${K.KANTEN_ZIEL + 0.5}°), steilste Fläche ${steilFlaeche.toFixed(2)}°, Lochanteil ≥ ${wenigLoch} (≥ 0,05), nirgends das Sicherheitsnetz (${Math.round((performance.now() - t0) / 1000)} s)`, durch.slice(0, 4));
}
{
  // Druckqualität: Stichproben (jede Form einmal, jede Oberfläche mindestens zweimal — eine Ecke und die Inspiration) — dieselben Messungen,
  // dazu die Schichtprobe und der Vergleich mit der Vorschau (gleiche wirksame Tiefe, gleiche Maße, fast gleiches Gewicht)
  const proben = FORMEN.map((f, i) => { const l = ecken.filter((c) => c.form === f.id && c.oberflaeche === ['plissee', 'rippen', 'glatt'][i % 3]); return l[[1, 3, 6, 8][i % 4] % l.length]; })
    .concat(ecken.filter((c) => c.form === 'kegel' && c.oberflaeche === 'plissee').slice(-1), INSPIRATIONEN.map((i) => i.cfg),
      OBERFLAECHEN.filter((o) => !ALT.includes(o.id)).map((o, i) => { const l = ecken.filter((c) => c.oberflaeche === o.id); return l[(11 * i + 5) * 7 % l.length]; }));
  const schlecht = [], ungleich = [], schichten = [], zeiten = [], gitter = [];
  let meiste = 0, duennste = 9, steilste = 0, steilKante = 0, offene = 0;
  for (const c of proben) {
    const kode = kodiere(c), t0 = performance.now(), n = baueSchirm(c, { qualitaet: 'druck' }), dauer = performance.now() - t0;
    const p = pruefeDruck(n), m = netzMessung(n.pos, n.idx), mk = kantenMessung(n.pos, n.idx), v = vorschau.get(kode) || (() => { const w = baueSchirm(c); return { info: w.info, volumen: netzMessung(w.pos, w.idx).volumen }; })();
    zeiten.push(dauer); meiste = Math.max(meiste, n.info.dreiecke); duennste = Math.min(duennste, p.minWand); steilste = Math.max(steilste, m.ueberhang); steilKante = Math.max(steilKante, mk.grad);
    if (!(p.ok && kantenEinig(p, mk) && mk.grad <= (FAMILIE.get(c.oberflaeche) === 'durchbrochen' ? K.KANTEN_ZIEL + 0.5 : K.UEBERHANG_MAX) && p.minWand >= K.WAND_MIN && !m.kanten && !m.entartet && !m.lose && !m.inDerLuft && m.ueberhang <= K.UEBERHANG_MAX + 0.01 && n.info.dreiecke <= DREIECKE_MAX(c.oberflaeche, 'druck') && n.info.qualitaet === 'druck'
      && Math.abs(2 * m.rMax - c.d) <= 0.02 && Math.abs(m.zMax - c.h) < 1e-3 && m.zMin === 0 && Math.abs(m.rMin - K.LOCH_D / 2) < 1e-4 && m.lochPunkte >= K.LOCH_SEGMENTE)) schlecht.push([kode, p.fehler, p.minWand, m]);
    if (!(n.info.tiefeBegrenzt === v.info.tiefeBegrenzt && n.info.d === v.info.d && n.info.speichen === v.info.speichen && Math.abs(n.info.oeffnungD - v.info.oeffnungD) <= 0.2
      && Math.abs(m.volumen - v.volumen) < 0.03 * m.volumen)) ungleich.push([kode, n.info.tiefeBegrenzt, v.info.tiefeBegrenzt, n.info.oeffnungD, v.info.oeffnungD, m.volumen, v.volumen]);
    const ohne = schichtProbe(n.pos, n.idx, m.zMax);
    if (ohne) schichten.push([kode, ohne]);
    if (FAMILIE.get(c.oberflaeche) === 'durchbrochen') { offene++; const urteil = gitterUrteil(gitterMessung(n, c.h), n.info); if (urteil || Math.abs(n.info.lochAnteil - v.info.lochAnteil) > 0.01) gitter.push([kode, urteil, n.info.lochAnteil, v.info.lochAnteil]); }
  }
  check(schlecht.length === 0 && proben.length >= 16 && proben.every(Boolean), `Druckqualität: ${proben.length} Stichproben bestehen pruefeDruck und die eigene Messung (dünnste Wand ${duennste.toFixed(3)} mm, steilste Fläche ${steilste.toFixed(2)}°, steilste Kante ${steilKante.toFixed(2)}°, meiste Dreiecke ${meiste} ≤ 700 000, Relief 2 700 000)`, schlecht.slice(0, 3));
  check(ungleich.length === 0, 'Vorschau und Druck: gleiche wirksame Tiefe, gleiche Maße und Fassung, Volumen höchstens 3 % auseinander', ungleich.slice(0, 3));
  check(schichten.length === 0, 'Schichtprobe (Schnitt alle 1 mm): jede Schicht liegt auf der darunter auf — nichts beginnt in der Luft', schichten.slice(0, 5));
  check(gitter.length === 0 && offene >= 6, `Durchbrochen in Druckqualität: ${offene} Stichproben bestehen die Abwicklungsmessung, Lochanteil wie in der Vorschau (± 0,01)`, gitter.slice(0, 3));
  const laengste = Math.max(...zeiten);
  check(laengste < 1500, `Laufzeit Druckqualität: im Mittel ${Math.round(zeiten.reduce((a, b) => a + b, 0) / zeiten.length)} ms, längstens ${Math.round(laengste)} ms`);
}
{
  // unsinnige Eingaben: baueSchirm normalisiert selbst und liefert immer ein druckbares Netz
  const unsinn = [undefined, null, {}, 'kegel', 42, { form: 'gibtsnicht' }, { form: 'kegel', d: -5, h: 1e9 }, { form: 'kugel', d: NaN, h: 'x', oberflaeche: 'plissee', anzahl: 1e6, tiefe: -3, drall: Infinity },
    { form: 'tulpe', oberflaeche: 'rippen', anzahl: 0, tiefe: 99, drall: -1e5 }, { oberflaeche: 'nix', farbe: 7 }];
  const schlecht = [];
  for (const u of unsinn) {
    try { const n = baueSchirm(u), p = pruefeDruck(n); if (!(p.ok && n.info.druckbar && n.info.kode === kodiere(normalisiere(u)))) schlecht.push([u, p.fehler]); } catch (e) { schlecht.push([u, String(e)]); }
  }
  let wirft = false;
  try { baueSchirm(standard(), { qualitaet: 'gibtsnicht' }); baueSchirm(standard(), {}); baueSchirm(standard(), undefined); } catch { wirft = true; }
  check(schlecht.length === 0 && !wirft, 'unsinnige Eingaben (nichts, Text, fremde Form, NaN, Werte weit außerhalb, unbekannte Qualität): kein Wurf, Netz der normalisierten Konfiguration, druckbar', schlecht);
  const a = baueSchirm({ form: 'tulpe', oberflaeche: 'plissee', drall: 40 }), b = baueSchirm({ form: 'tulpe', oberflaeche: 'plissee', drall: 40 });
  check(a.pos !== b.pos && gleich(Array.from(a.pos.subarray(0, 3000)), Array.from(b.pos.subarray(0, 3000))) && a.idx.length === b.idx.length && a.info.gewichtG === b.info.gewichtG,
    'baueSchirm ist rein: gleiche Eingabe → gleiches Netz, jedes Mal eigene Felder');
}
{
  // Eigene Prüfungen der Oberflächen aus Teil 3 — wieder direkt am Netz. Aufbau der Wand (Teil 0): erst die Außenhaut, dann
  // Punkt für Punkt dieselbe Innenhaut (wird hier nachgeprüft, nicht vorausgesetzt).
  const wandPunkte = (n) => { let w = 0; while (w < n.teil.length && n.teil[w] === 0) w++; return w; };
  const radius = (pos, i) => Math.hypot(pos[3 * i], pos[3 * i + 1]);

  // Relief: Innenhaut = Rotationsfläche ohne Muster; „dicke“ = Abstand des Außenpunkts zur Innenhaut (hier als Abstand zum
  // Streckenzug der Innenhaut in der Meridianebene gemessen); Stärke zwischen 0,8 und 2,3 mm; Fuß und Rand ohne Muster
  function reliefMessung(n) {
    const { pos, dicke } = n, nW = wandPunkte(n), halb = nW / 2, zeilen = new Map(), aus = { paar: 0, unrund: 0, abweichung: 0, min: 9, max: 0, duenn: 0, dick: 0, fuss: 0, rand: 0, steil: 0 };
    for (let i = 0; i < halb; i++) {
      const j = i + halb, z = Math.round(pos[3 * i + 2] * 1e3) / 1e3;
      if (!(Math.abs(pos[3 * j + 2] - pos[3 * i + 2]) < 1e-4 && radius(pos, j) < radius(pos, i) - 0.5 && Math.abs(pos[3 * i] * pos[3 * j + 1] - pos[3 * i + 1] * pos[3 * j]) < 1e-3 * radius(pos, i) && dicke[j] === dicke[i])) aus.paar++;
      if (!zeilen.has(z)) zeilen.set(z, []);
      zeilen.get(z).push(i);
    }
    const zs = [...zeilen.keys()].sort((a, b) => a - b), ri = zs.map((z) => { let lo = Infinity, hi = 0; for (const i of zeilen.get(z)) { const r = radius(pos, i + halb); lo = Math.min(lo, r); hi = Math.max(hi, r); } if (hi - lo > 2e-3) aus.unrund++; return (lo + hi) / 2; });
    for (let k = 1; k < zs.length; k++) aus.steil = Math.max(aus.steil, Math.abs(Math.atan2(ri[k] - ri[k - 1], zs[k] - zs[k - 1])) * 180 / Math.PI);
    const weit = Math.ceil(4 / (zs[zs.length - 1] / (zs.length - 1))) + 1, tief = 0.9 + 0.7 * n.info.tiefe;
    for (let k = 0; k < zs.length; k++) {
      let lo = Infinity, hi = 0;
      for (const i of zeilen.get(zs[k])) {
        const r = radius(pos, i), z = zs[k];
        let d = Infinity;
        for (let m = Math.max(1, k - weit); m <= Math.min(zs.length - 1, k + weit); m++) {
          const ar = ri[m - 1], az = zs[m - 1], br = ri[m], bz = zs[m], t = Math.max(0, Math.min(1, ((r - ar) * (br - ar) + (z - az) * (bz - az)) / ((br - ar) ** 2 + (bz - az) ** 2)));
          d = Math.min(d, Math.hypot(r - ar - t * (br - ar), z - az - t * (bz - az)));
        }
        aus.abweichung = Math.max(aus.abweichung, Math.abs(d - dicke[i])); aus.min = Math.min(aus.min, d, dicke[i]); aus.max = Math.max(aus.max, d, dicke[i]);
        if (dicke[i] <= 1.05) aus.duenn++; else if (dicke[i] >= tief) aus.dick++;
        lo = Math.min(lo, dicke[i]); hi = Math.max(hi, dicke[i]);
      }
      if (zs[k] <= K.FUSS_GLATT - 0.5) aus.fuss = Math.max(aus.fuss, hi);
      if (k === zs.length - 1) aus.rand = hi - lo;
    }
    aus.duenn /= halb; aus.dick /= halb; aus.zeilen = zs.length;
    return aus;
  }
  const reliefs = ['tropfen.180x220.waben.a16.t1k3.x', 'kegel.240x100.waben.a40.t1k3.x', 'stufen.200x180.s4.waben.a20.t0k5.x', 'laterne.200x190.zellen.t1k3.q3.x', 'kugel.140x120.zellen.t1k3.q5.x',
    'pilz.240x160.zellen.t0k9.q1.x', 'trommel.200x160.flechtwerk.a14.t1k3.d45.x', 'zwiebel.240x260.flechtwerk.a8.t1k3.d30.x', 'stapel.200x200.s3.flechtwerk.a20.t1k3.d55.x'];
  const schlecht = [], blass = [];
  let abweichung = 0, duennste = 9, dickste = 0;
  for (const [nr, kode] of reliefs.entries()) for (const qualitaet of nr % 3 ? ['vorschau'] : ['vorschau', 'druck']) {
    const n = baueSchirm(dekodiere(kode), { qualitaet }), m = reliefMessung(n);
    abweichung = Math.max(abweichung, m.abweichung); duennste = Math.min(duennste, m.min); dickste = Math.max(dickste, m.max);
    if (!(m.paar === 0 && m.unrund === 0 && m.steil <= 40.5 && m.abweichung <= 0.1 && m.min >= 0.8 && m.max <= 2.3 && m.fuss <= 1.0 && m.rand <= 0.05 && m.zeilen > 50)) schlecht.push([kode, qualitaet, m]);
    if (n.info.tiefeBegrenzt === null && !(m.duenn >= 0.1 && m.dick >= 0.1 && m.max >= 0.9 + n.info.tiefe - 0.15)) blass.push([kode, qualitaet, m.duenn, m.dick, m.max]);
  }
  check(schlecht.length === 0, `Relief (Waben, Zellen, Flechtwerk; ${reliefs.length} Schirme, drei davon auch in Druckqualität): Innenhaut ist eine glatte Rotationsfläche (je Höhe ein Radius, Neigung ≤ 40°), `
    + `dicke = gemessene Wandstärke (größte Abweichung ${abweichung.toFixed(3)} mm ≤ 0,1), Stärke ${duennste.toFixed(2)}–${dickste.toFixed(2)} mm in [0,8; 2,3], Fußband ohne Muster, Rand gleichmäßig`, schlecht.slice(0, 2));
  check(blass.length === 0, 'Relief: ohne Begrenzung erreicht das Muster die gewählte Höhe; mindestens je ein Zehntel der Fläche ist dünn (leuchtet) und dick (Muster)', blass);
  {
    // Zellen: fester Zufall — gleiche Konfiguration gleiches Netz, die Farbe ändert nichts, die Reliefhöhe verschiebt keine Zelle
    const c = dekodiere('laterne.200x190.zellen.t1k3.q3.x'), a = baueSchirm(c), b = baueSchirm({ ...c, farbe: 'salbei' }), flach = baueSchirm({ ...c, tiefe: 0.9 }), anders = baueSchirm({ ...c, d: 210 });
    const nW = wandPunkte(a) / 2, hell = (n, i) => n.dicke[i] <= 1.0;
    let gleicheZellen = 0, andereZellen = 0;
    for (let i = 0; i < nW; i++) { if (hell(a, i) === hell(flach, i)) gleicheZellen++; if (anders.pos.length === a.pos.length && hell(a, i) === hell(anders, i)) andereZellen++; }
    check(gleich(a.pos, b.pos) && gleich(a.dicke, b.dicke) && wandPunkte(flach) === 2 * nW && gleicheZellen >= 0.97 * nW && andereZellen < 0.9 * nW,
      `Zellen: fester Zufall aus Form, Größe und Dichte — Farbe ändert das Netz nicht, andere Reliefhöhe lässt die Zellen stehen (${(100 * gleicheZellen / nW).toFixed(1)} % der Punkte gleich hell), anderer Durchmesser gibt ein anderes Muster`,
      [gleicheZellen / nW, andereZellen / nW]);
  }

  // Facetten: ebene Flächen. Benachbarte Dreiecke der Außenhaut mit gleicher Normale (< 0,26°) zu Flächen verbinden — über der
  // untersten Lage (Übergang vom runden Fuß) besteht der Schirm aus 2 · Ecken · (Lagen − 1) ebenen Dreiecken
  function ebeneFlaechen(n, zAb) {
    const { pos, idx, teil } = n, nT = idx.length / 3, nP = pos.length / 3, nor = new Float64Array(3 * nT), fl = new Float64Array(nT), gruppe = new Int32Array(nT), kante = new Map(), summe = new Map();
    const wurzel = (i) => { while (gruppe[i] !== i) { gruppe[i] = gruppe[gruppe[i]]; i = gruppe[i]; } return i; };
    let gesamt = 0;
    for (let t = 0; t < nT; t++) {
      gruppe[t] = t;
      const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
      if (teil[idx[3 * t]] !== 0) continue;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (!(l > 1e-9) || nx * (pos[a] + pos[b] + pos[c]) + ny * (pos[a + 1] + pos[b + 1] + pos[c + 1]) <= 0 || Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) < zAb) continue;   // nur Außenhaut ab zAb
      nor[3 * t] = nx / l; nor[3 * t + 1] = ny / l; nor[3 * t + 2] = nz / l; fl[t] = l / 2; gesamt += l / 2;
    }
    for (let t = 0; t < nT; t++) if (fl[t]) for (let e = 0; e < 3; e++) {
      const a = idx[3 * t + e], b = idx[3 * t + (e + 1) % 3], u = kante.get(b * nP + a);
      if (u === undefined) kante.set(a * nP + b, t);
      else if (nor[3 * t] * nor[3 * u] + nor[3 * t + 1] * nor[3 * u + 1] + nor[3 * t + 2] * nor[3 * u + 2] > 0.99999) { const x = wurzel(t), y = wurzel(u); if (x !== y) gruppe[x] = y; }
    }
    for (let t = 0; t < nT; t++) if (fl[t]) { const w = wurzel(t); summe.set(w, (summe.get(w) || 0) + fl[t]); }
    const gross = [...summe.values()].filter((f) => f >= 40);
    return { zahl: gross.length, anteil: gross.reduce((x, y) => x + y, 0) / gesamt };
  }
  const kantig = [];
  for (const [kode, genau] of [['trommel.200x150.facetten.a24.q8.x', true], ['kugel.200x160.facetten.a10.q4.x'], ['stufen.200x180.s3.facetten.a16.q6.x'], ['tulpe.160x190.facetten.a12.q3.x']]) {
    const c = dekodiere(kode), n = baueSchirm(c), e = ebeneFlaechen(n, 4), soll = 2 * c.anzahl * (c.dichte - 1);
    if (!(n.info.hinweise.every((h) => !/Lagen/.test(h)) && (genau ? e.zahl === soll : e.zahl >= soll) && e.anteil >= 0.6)) kantig.push([kode, e, soll]);
  }
  const rund = ['kugel.200x160.rippen.a10.t3.d0.x', 'kugel.200x160.glatt.x'].map((k) => ebeneFlaechen(baueSchirm(dekodiere(k)), 4).anteil);
  check(kantig.length === 0 && Math.max(...rund) < 0.3, `Facetten: ebene Flächen — mindestens 2 · Ecken · (Lagen − 1) Flächen ≥ 40 mm² aus Dreiecken gleicher Normale, zusammen ≥ 60 % der Außenhaut (Gegenprobe Rippen/glatt: ${rund.map((x) => Math.round(100 * x)).join(' und ')} %)`, [kantig, rund]);

  // Ringe: auf 40°-Strecken (Kegel, Pilz, Kuppel) bleibt der Überhang unter 45°, und die Ringe sind noch da — Welle der Außenhaut
  // (größter Radius je Höhe, vom gleitenden Mittel über eine Ringhöhe befreit): Zahl der Nulldurchgänge und Hub
  function ringWelle(n, h, anzahl) {
    const { pos } = n, halb = wandPunkte(n) / 2, zeilen = new Map();
    for (let i = 0; i < halb; i++) { const z = Math.round(pos[3 * i + 2] * 1e3) / 1e3, r = radius(pos, i); if (!(zeilen.get(z) >= r)) zeilen.set(z, r); }
    const zs = [...zeilen.keys()].sort((a, b) => a - b), bei = (z) => { let k = 1; while (k < zs.length - 1 && zs[k] < z) k++; const t = (z - zs[k - 1]) / (zs[k] - zs[k - 1]); return zeilen.get(zs[k - 1]) * (1 - t) + zeilen.get(zs[k]) * t; };
    const P = h / anzahl;
    let wechsel = 0, hub = 0, vor = 0;
    for (let z = 12 + P / 2; z <= h - 6 - P / 2; z += 0.25) {
      let mittelwert = 0;
      for (let s = 0; s < 40; s++) mittelwert += bei(z - P / 2 + (s + 0.5) * P / 40) / 40;
      const w = bei(z) - mittelwert;
      hub = Math.max(hub, Math.abs(w));
      if (Math.abs(w) > 0.03) { if (vor && Math.sign(w) !== vor) wechsel++; vor = Math.sign(w); }
    }
    return { wechsel, hub };
  }
  const ringFehler = [];
  let steilste = 0, flachsterHub = 9;
  for (const kode of ['kegel.240x100.ringe.a12.t3.x', 'kegel.240x100.ringe.a6.t3.x', 'pilz.240x160.ringe.a10.t3.x', 'kuppel.240x180.ringe.a14.t3.x', 'glocke.200x180.ringe.a12.t3.x', 'trommel.200x150.ringe.a8.t2.x']) {
    const c = dekodiere(kode), n = baueSchirm(c), m = netzMessung(n.pos, n.idx), w = ringWelle(n, c.h, c.anzahl), wirksam = n.info.tiefeBegrenzt ?? n.info.tiefe;
    steilste = Math.max(steilste, m.ueberhang); flachsterHub = Math.min(flachsterHub, w.hub);
    if (!(m.ueberhang <= K.UEBERHANG_MAX + 0.01 && w.wechsel >= c.anzahl && w.hub >= 0.15 && w.hub >= 0.4 * wirksam && w.hub <= 0.75 * wirksam + 0.1)) ringFehler.push([kode, m.ueberhang, w, wirksam]);
  }
  const glatterKegel = baueSchirm(dekodiere('kegel.240x100.glatt.x'));
  check(ringFehler.length === 0 && ringWelle(glatterKegel, 100, 12).hub < 0.02, `Ringe auf 40°-Strecken: Überhang am Netz höchstens ${steilste.toFixed(2)}° ≤ ${K.UEBERHANG_MAX}°, die Ringe bleiben sichtbar (mindestens „Ringe“ Nulldurchgänge, Hub ≥ ${flachsterHub.toFixed(2)} mm ≈ halbe wirksame Tiefe; Gegenprobe glatter Kegel ohne Welle)`, ringFehler.slice(0, 3));
}

{
  // Innenhaut an den Graten: Schirme, bei denen sich die Innenhaut im feinen Drucknetz früher überschlug (viele Falten, Drall, im
  // Auslauf am Fuß – gefunden von den Zufallsläufen der großen Matrix: Wand stellenweise 0,00 mm). Eigene Messung am Netz: In jeder
  // Zeile der Innenhaut wächst der Winkel von Spalte zu Spalte (Punkte der Wand: erst die Außenhaut zeilenweise, dann die Innenhaut).
  const schlecht = [];
  let duennste = 9;
  for (const kode of ['glocke.180x180.lamellen.a42.t8.d80.x', 'kuppel.155x110.plissee.a46.t5.d-40.x', 'kuppel.185x115.plissee.a90.t8.d45.x', 'glocke.195x155.plissee.a91.t5k5.d60.x',
    'tropfen.150x150.plissee.a88.t3.d60.x', 'kuppel.180x120.plissee.a93.t2k5.d45.x', 'tulpe.150x185.plissee.a84.t5.d-80.x', 'kuppel.175x115.plissee.a90.t3.d-50.x']) {
    const n = baueSchirm(dekodiere(kode), { qualitaet: 'druck' }), pr = pruefeDruck(n), m = netzMessung(n.pos, n.idx), { pos } = n, wand = n.koerper[0];
    let punkte = 0, spalten = 1, rueck = 0;
    for (let t = 3 * wand.von; t < 3 * wand.bis; t++) punkte = Math.max(punkte, n.idx[t] + 1);
    while (pos[3 * spalten + 2] === pos[2]) spalten++;
    for (let a = punkte / 2; a < punkte; a += spalten) {
      for (let j = 0; j < spalten; j++) { const u = 3 * (a + j), v = 3 * (a + (j + 1) % spalten); if (pos[u] * pos[v + 1] - pos[u + 1] * pos[v] <= 0) rueck++; }
    }
    duennste = Math.min(duennste, pr.minWand);
    if (!(pr.ok && pr.minWand >= K.WAND_MIN && rueck === 0 && punkte % (2 * spalten) === 0 && !m.kanten && !m.entartet && m.ueberhang <= K.UEBERHANG_MAX + 0.01)) schlecht.push([kode, pr.fehler.join('; '), pr.minWand, rueck, m.kanten, m.entartet, m.ueberhang]);
  }
  check(schlecht.length === 0, `Innenhaut an den Graten (Plissee, Lamellen mit vielen Falten und Drall, Druckqualität): 8 frühere Ausreißer bestehen pruefeDruck, keine Spalte der Innenhaut läuft rückwärts (dünnste Wand ${duennste.toFixed(3)} mm)`, schlecht.slice(0, 3));
}

// ---------------------------------------------------------------------------
// Große Matrix, nur mit --alles (≈ 35 min): jede Form × jede Oberfläche × fünf Größen (vier Ecken, Standard) × JEDE Reglerecke
// in Vorschauqualität, Druckqualität an jeder Form × Oberfläche (Standard) und an allen Inspirationen, dazu Zufallsläufe –
// jedes Netz durch pruefeDruck UND die eigene Messung; am Ende die Leistungstabelle je Oberfläche.
// --protokoll=<datei> schreibt je Netz eine Zeile (Kurzform, Qualität, Dreiecke, ms, Überhang, Kante, dünnste Wand, Urteil).
if (process.argv.includes('--alles')) {
  console.log('D+ Große Matrix (--alles)');
  const protokollPfad = (process.argv.find((a) => a.startsWith('--protokoll=')) || '').slice(12), protokoll = [];
  const leistung = new Map(OBERFLAECHEN.map((o) => [o.id, { vorschau: { n: 0, dreiecke: 0, dreieckeMax: 0, ms: 0, msMax: 0 }, druck: { n: 0, dreiecke: 0, dreieckeMax: 0, ms: 0, msMax: 0 } }]));
  const urteil = (c, qualitaet, lauf, mitSchichten = false) => {
    const kode = kodiere(c), maengel = [];
    let n; const t0 = performance.now();
    try { n = baueSchirm(c, { qualitaet }); } catch (e) { protokoll.push(`${lauf}\t${kode}\t${qualitaet}\tWURF ${e}`); return { kode, maengel: [`Wurf: ${e}`] }; }
    const ms = performance.now() - t0, { pos, idx, info } = n, p = pruefeDruck(n), m = netzMessung(pos, idx), offen = FAMILIE.get(c.oberflaeche) === 'durchbrochen', mk = kantenMessung(pos, idx);
    if (!(p.ok && p.dicht && p.zusammenhaengend && p.bauraumOk && p.fehler.length === 0 && p.minWand >= K.WAND_MIN && info.druckbar === true && info.qualitaet === qualitaet)) maengel.push(`pruefeDruck: ${p.fehler.join('; ')} (dünnste Wand ${p.minWand})`);
    if (m.kanten || m.entartet || m.lose || m.inDerLuft || m.ueberhang > K.UEBERHANG_MAX + 0.01) maengel.push(`Netz: Kanten ${m.kanten}, entartet ${m.entartet}, lose ${m.lose}, in der Luft ${m.inDerLuft}, Überhang ${m.ueberhang.toFixed(2)}°`);
    if (!(Math.abs(2 * m.rMax - c.d) <= 0.02 && Math.abs(m.zMax - c.h) < 1e-3 && m.zMin === 0 && Math.abs(m.rMin - K.LOCH_D / 2) < 1e-4 && m.lochPunkte >= K.LOCH_SEGMENTE && info.oeffnungD >= K.OEFFNUNG_MIN_D))
      maengel.push(`Maße: Ø ${2 * m.rMax} × ${m.zMax} ab ${m.zMin}, Loch ${2 * m.rMin}, Lichtöffnung ${info.oeffnungD}`);
    if (!(Math.abs(p.ueberhangGrad - m.ueberhang) < 0.02 && Math.abs(m.volumen - info.volumenMm3) < 0.035 * m.volumen && info.volumenMm3 <= m.volumen + 1)) maengel.push(`info uneins: Überhang ${p.ueberhangGrad}/${m.ueberhang}, Volumen ${info.volumenMm3}/${m.volumen}`);
    // Kantenregel: durchbrochen mit Reserve (KANTEN_ZIEL + 0,5°), sonst höchstens UEBERHANG_MAX; pruefeDruck misst wie die eigene Messung
    if (!(kantenEinig(p, mk) && mk.grad <= (offen ? K.KANTEN_ZIEL + 0.5 : K.UEBERHANG_MAX)
      && Math.abs(info.ueberhangGrad - Math.max(m.ueberhang, offen ? mk.grad : 0)) <= (offen ? 0.15 : 0.06))) maengel.push(`Kante: pruefeDruck ${p.kantenGrad}°, eigene Messung ${mk.grad.toFixed(2)}°, info ${info.ueberhangGrad}°`);
    if (info.dreiecke > DREIECKE_MAX(c.oberflaeche, qualitaet)) maengel.push(`${info.dreiecke} Dreiecke`);
    if (info.speichen) {
      const f = flanschMessung(n);
      if (!(f.fremd === 0 && f.imFreiraum === 0 && Math.abs(f.hoehe - K.RING_DICKE - K.FLANSCH_FASE) < 1e-4 && f.breite >= K.FLANSCH_BREITE - 1e-3 && f.breite <= K.FLANSCH_BREITE + 4.2 && f.eindringen >= K.DURCHDRINGUNG && f.haut >= 0.15)) maengel.push(`Flansch: ${JSON.stringify(f)}`);
    }
    const zu = info.hinweise.some((h) => /ohne Durchbrüche/.test(h));
    if (offen && !zu) { const u = gitterUrteil(gitterMessung(n, c.h), info); if (u) maengel.push(`Gitter: ${JSON.stringify(u)}`); }
    if (offen && zu && info.lochAnteil !== 0) maengel.push('ohne Durchbrüche gemeldet, aber Lochanteil > 0');
    if (mitSchichten) { const ohne = schichtProbe(pos, idx, m.zMax); if (ohne) maengel.push(`Schichtprobe: ${ohne} Zellen ohne Auflage`); }
    const L = leistung.get(c.oberflaeche)[qualitaet];
    L.n++; L.dreiecke += info.dreiecke; L.dreieckeMax = Math.max(L.dreieckeMax, info.dreiecke); L.ms += ms; L.msMax = Math.max(L.msMax, ms);
    protokoll.push(`${lauf}\t${kode}\t${qualitaet}\t${info.dreiecke}\t${ms.toFixed(0)} ms\t${m.ueberhang.toFixed(2)}°\tKante ${mk.grad.toFixed(2)}°\t${p.minWand.toFixed(3)} mm\t${info.tiefeBegrenzt === null ? '' : `Tiefe ${info.tiefe} → ${info.tiefeBegrenzt}`}\t${maengel.length ? `MANGEL ${maengel.join(' | ')}` : 'ok'}`);
    return { kode, maengel, info, ueberhang: m.ueberhang, kante: mk.grad, wand: p.minWand, zu };
  };
  const lauf = (name, faelle, qualitaet, mitSchichten) => {
    const schlecht = []; let steilste = 0, steilsteKante = 0, duennste = 9, begrenzt = 0, zu = 0; const t0 = performance.now();
    for (const c of faelle) {
      const u = urteil(c, qualitaet, name, mitSchichten && mitSchichten(c));
      if (u.maengel.length) schlecht.push([u.kode, ...u.maengel]); else { steilste = Math.max(steilste, u.ueberhang); steilsteKante = Math.max(steilsteKante, u.kante); duennste = Math.min(duennste, u.wand); if (u.info.tiefeBegrenzt !== null) begrenzt++; if (u.zu) zu++; }
    }
    check(schlecht.length === 0, `${name}: ${faelle.length} Netze (${qualitaet}) bestehen pruefeDruck und die eigene Messung – steilste Fläche ${steilste.toFixed(2)}°, steilste Kante ${steilsteKante.toFixed(2)}°, dünnste Wand ${duennste.toFixed(3)} mm, ${begrenzt}-mal Tiefe begrenzt, ${zu}-mal ohne Durchbrüche gebaut (${Math.round((performance.now() - t0) / 1000)} s)`, schlecht.slice(0, 4));
    if (schlecht.length) console.log(`    ${schlecht.length} Netze mit Mängeln, die ersten: ${schlecht.slice(0, 12).map((x) => x[0]).join(' ')}`);
  };
  // 1) Matrix
  const matrix = new Map();
  for (const f of FORMEN) {
    const groessen = [[f.d.min, 'min'], [f.d.min, 'max'], [f.d.max, 'min'], [f.d.max, 'max'], [f.d.std, null]]
      .map(([d, w], i) => ({ form: f.id, d, h: w ? bereiche({ form: f.id, d }).h[w] : f.h.std, ...(f.stufen ? { stufen: i % 2 ? f.stufen.max : f.stufen.min } : {}) }));
    for (const o of OBERFLAECHEN) for (const g of groessen) {
      const regler = Object.keys(o.regler), b = bereiche({ ...g, oberflaeche: o.id }).regler;
      for (let k = 0; k < 1 << regler.length; k++) {
        const c = { ...g, oberflaeche: o.id };
        regler.forEach((r, i) => { c[r] = k & (1 << i) ? b[r].max : b[r].min; });
        const n = normalisiere(c); matrix.set(kodiere(n), n);
      }
    }
  }
  lauf('Matrix 13 Formen × 13 Oberflächen × 5 Größen × alle Reglerecken', [...matrix.values()], 'vorschau');
  // 2) Druckqualität: jede Form × jede Oberfläche in Standardgröße mit Standardreglern, alle Inspirationen (mit Schichtprobe)
  const ideen = new Set(INSPIRATIONEN.map((i) => kodiere(i.cfg)));
  lauf('Druckqualität, jede Form × jede Oberfläche am Standard und alle Inspirationen', FORMEN.flatMap((f) => OBERFLAECHEN.map((o) => normalisiere({ form: f.id, oberflaeche: o.id }))).concat(INSPIRATIONEN.map((i) => i.cfg)), 'druck', (c) => ideen.has(kodiere(c)));
  // 3) Zufall: Form, Oberfläche, Größe und Regler gewürfelt (jeder sechste Wert am Anschlag), fester Startwert
  let saat2 = 4488; const w2 = () => { saat2 = (saat2 * 1664525 + 1013904223) >>> 0; return saat2 / 4294967296; };
  const wuerfle = (anzahl) => Array.from({ length: anzahl }, () => {
    const f = FORMEN[Math.floor(w2() * FORMEN.length)], o = OBERFLAECHEN[Math.floor(w2() * OBERFLAECHEN.length)], wert = (b) => (w2() < 1 / 6 ? (w2() < 0.5 ? b.min : b.max) : b.min + w2() * (b.max - b.min));
    const c = { form: f.id, d: wert(f.d), oberflaeche: o.id };
    c.h = wert(bereiche(c).h); if (f.stufen) c.stufen = f.stufen.min + Math.floor(w2() * (f.stufen.max - f.stufen.min + 1));
    for (const [k, r] of Object.entries(bereiche(c).regler)) c[k] = wert(r);
    return normalisiere(c);
  });
  lauf('Zufall Vorschau', wuerfle(600), 'vorschau');
  lauf('Zufall Druckqualität', wuerfle(160), 'druck');
  // 4) Leistung je Oberfläche
  console.log('    Leistung je Oberfläche (Dreiecke Mittel/Maximum, Bauzeit Mittel/Maximum):');
  const budget = [];
  for (const [id, L] of leistung) {
    const z = (q) => `${String(L[q].n).padStart(4)} Netze  ${String(Math.round(L[q].dreiecke / L[q].n)).padStart(7)} / ${String(L[q].dreieckeMax).padStart(7)} Dreiecke  ${String(Math.round(L[q].ms / L[q].n)).padStart(4)} / ${String(Math.round(L[q].msMax)).padStart(4)} ms`;
    console.log(`    ${id.padEnd(11)} Vorschau ${z('vorschau')}   |   Druck ${z('druck')}`);
    if (!(L.vorschau.dreieckeMax <= DREIECKE_MAX(id, 'vorschau') && L.vorschau.ms / L.vorschau.n < 150 && L.druck.dreieckeMax <= DREIECKE_MAX(id, 'druck'))) budget.push(id);
  }
  check(budget.length === 0, 'Leistung: je Oberfläche Vorschau ≤ 150 000 Dreiecke (Relief 330 000) und im Mittel < 150 ms, Druck ≤ 700 000 Dreiecke (Relief 2 700 000)', budget);
  if (protokollPfad) { mkdirSync(dirname(protokollPfad), { recursive: true }); writeFileSync(protokollPfad, `${protokoll.join('\n')}\n`); console.log(`    Protokoll: ${protokollPfad} (${protokoll.length} Zeilen)`); }
}

// ---------------------------------------------------------------------------
console.log('E Druckprüfung erkennt Fehler');
{
  // Absichtlich beschädigte Netze: pruefeDruck UND die eigene Messung müssen sie erkennen (sonst wären die grünen Haken oben wertlos)
  const gut = baueSchirm({ form: 'kuppel', d: 200, h: 130, oberflaeche: 'plissee', anzahl: 24, tiefe: 3 }), nP = gut.pos.length / 3, hoehe = gut.info.h;
  const kopie = () => ({ pos: gut.pos.slice(), idx: gut.idx.slice(), dicke: gut.dicke.slice(), teil: gut.teil.slice() });
  // kleiner geschlossener Körper (Tetraeder, Kante ≈ 4 mm) mit der Grundfläche in Höhe z um (x, 0), nach außen orientiert
  const mitKlotz = (x, z) => {
    const n = kopie(), pos = new Float32Array(n.pos.length + 12), idx = new Uint32Array(n.idx.length + 12), anhang = (a) => { const b = new a.constructor(a.length + 4); b.set(a); return b; };
    pos.set(n.pos); pos.set([x, 0, z, x + 4, 0, z, x, 4, z, x, 0, z + 4], n.pos.length);
    idx.set(n.idx); idx.set([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3].map((i) => i + nP), n.idx.length);
    return { pos, idx, dicke: anhang(n.dicke).fill(99, nP), teil: anhang(n.teil).fill(1, nP) };
  };
  const pGut = pruefeDruck(gut), mGut = netzMessung(gut.pos, gut.idx);
  check(pGut.ok && !mGut.kanten && !mGut.inDerLuft && schichtProbe(gut.pos, gut.idx, hoehe) === 0, 'Ausgangsnetz (Kuppel mit Plissee) ist in Ordnung');
  {
    const n = kopie(); n.idx = n.idx.slice(0, n.idx.length - 3);
    const p = pruefeDruck(n);
    check(!p.ok && !p.dicht && netzMessung(n.pos, n.idx).kanten === 3, 'ein Dreieck fehlt → nicht dicht (eigene Messung: 3 Kanten ohne Gegenkante)', p.fehler);
  }
  {
    const n = kopie(), t = 3 * Math.floor(n.idx.length / 6); [n.idx[t], n.idx[t + 1]] = [n.idx[t + 1], n.idx[t]];
    const p = pruefeDruck(n);
    check(!p.ok && !p.dicht && netzMessung(n.pos, n.idx).kanten > 0, 'ein Dreieck falsch herum → nicht dicht', p.fehler);
  }
  {
    const n = mitKlotz(60, hoehe / 2), p = pruefeDruck(n), m = netzMessung(n.pos, n.idx);
    check(!p.ok && !p.zusammenhaengend && p.inDerLuft > 0 && p.dicht && m.inDerLuft === 3 && m.kanten === 0 && schichtProbe(n.pos, n.idx, hoehe) > 0,
      'schwebender Klotz im Schirm → beginnt in der Luft, hängt nicht zusammen (eigene Messung und Schichtprobe schlagen ebenfalls an)', [p.fehler, m.inDerLuft]);
  }
  {
    const n = mitKlotz(5, 0), p = pruefeDruck(n);
    check(!p.ok && p.lochFrei === false, 'Klotz im Loch der Fassung → Loch nicht frei', p.fehler);
  }
  {
    const n = mitKlotz(40, K.FASSUNG_RAGT + 20), p = pruefeDruck(n);
    check(!p.ok && p.leuchtmittelFrei === false, 'Klotz neben dem Leuchtmittel → zu wenig Luft', p.fehler);
  }
  {
    // Innenhaut stellenweise nach außen geschoben: die Wandpunkte liegen als Paare (außen, innen) im Abstand der halben Wand-Punktzahl
    const n = kopie(); let nW = 0; while (nW < nP && n.teil[nW] === 0) nW++;
    const halb = nW / 2, radius = (i) => Math.hypot(n.pos[3 * i], n.pos[3 * i + 1]);
    let geschoben = 0;
    for (let i = halb; i < nW; i++) {
      const z = n.pos[3 * i + 2]; if (z < 0.45 * hoehe || z > 0.55 * hoehe || !(radius(i) < radius(i - halb))) continue;
      const f = (radius(i) + 0.3) / radius(i); n.pos[3 * i] *= f; n.pos[3 * i + 1] *= f; geschoben++;
    }
    const p = pruefeDruck(n);
    check(geschoben > 500 && !p.ok && p.minWand < K.WAND_MIN - 0.05 && p.minWand > 0.4 && p.minWandBei.z > 0.4 * hoehe && p.minWandBei.z < 0.6 * hoehe,
      `Innenhaut in einem Band 0,3 mm nach außen → Wand zu dünn (gemessen ${p.minWand} mm bei z = ${p.minWandBei && p.minWandBei.z})`, [geschoben, p.fehler, p.minWand]);
  }
  {
    const n = kopie();
    for (let i = 0; i < nP; i++) if (n.pos[3 * i + 2] > hoehe - 1e-3) { n.pos[3 * i] *= 1.06; n.pos[3 * i + 1] *= 1.06; }
    const p = pruefeDruck(n), m = netzMessung(n.pos, n.idx);
    check(!p.ok && p.ueberhangGrad > K.UEBERHANG_MAX + 5 && m.ueberhang > K.UEBERHANG_MAX + 5 && Math.abs(p.ueberhangGrad - m.ueberhang) < 0.02, `Rand nach außen gezogen → Überhang ${p.ueberhangGrad}° erkannt`, p.fehler);
  }
  {
    const n = kopie(); for (let i = 0; i < nP; i++) { n.pos[3 * i] *= 1.25; n.pos[3 * i + 1] *= 1.25; }
    const p = pruefeDruck(n), n2 = kopie(); for (let i = 0; i < nP; i++) n2.pos[3 * i + 2] -= 0.5;
    const p2 = pruefeDruck(n2);
    check(!p.ok && !p.bauraumOk && !p2.ok && !p2.bauraumOk, 'größer als der Bauraum oder unter dem Bett → bauraumOk = false', [p.fehler, p2.fehler]);
  }
  {
    // Stützprüfung im Raster: Drehkörper aus einem geschlossenen Profilzug (r, z), nach außen orientiert. Ein flacher Ring auf dem
    // Bett trägt nichts — darüber schwebt ein Ring mit Rautenquerschnitt, dessen Dreiecke einzeln harmlos sind (37° Überhang)
    const dreh = (profil, seiten = 72) => {
      const pos = [], idx = [], m = profil.length;
      for (let s = 0; s < seiten; s++) for (const [r, z] of profil) pos.push(r * Math.cos(2 * Math.PI * s / seiten), r * Math.sin(2 * Math.PI * s / seiten), z);
      for (let s = 0; s < seiten; s++) for (let e = 0; e < m; e++) { const a = s * m + e, b = s * m + (e + 1) % m, c = ((s + 1) % seiten) * m + e, d = ((s + 1) % seiten) * m + (e + 1) % m; idx.push(a, c, b, b, c, d); }
      return { pos, idx };
    };
    const zusammen = (...teile) => { const pos = [], idx = []; for (const t of teile) { const ab = pos.length / 3; pos.push(...t.pos); idx.push(...t.idx.map((i) => i + ab)); } return { pos: new Float32Array(pos), idx: new Uint32Array(idx) }; };
    const sockel = dreh([[30, 0], [50, 0], [50, 3], [30, 3]]), raute = dreh([[40, 10], [41.5, 12], [40, 14], [38.5, 12]]), aufSockel = dreh([[40, 2.5], [41.5, 4.5], [40, 6.5], [38.5, 4.5]]);
    const schwebt = pruefeDruck(zusammen(sockel, raute)), steht = pruefeDruck(zusammen(sockel, aufSockel)), ms = netzMessung(zusammen(sockel, raute).pos, zusammen(sockel, raute).idx);
    check(schwebt.dicht && schwebt.ueberhangGrad < 40 && schwebt.ohneStuetze > 0 && schwebt.fehler.some((f) => /ohne Material darunter/.test(f)) && ms.inDerLuft > 0 && schichtProbe(zusammen(sockel, raute).pos, zusammen(sockel, raute).idx, 14) > 0
      && steht.ohneStuetze === 0 && steht.dicht && pGut.ohneStuetze === 0,
      `Stützprüfung: schwebender Ring (Dreiecke einzeln nur ${schwebt.ueberhangGrad}° Überhang) → ${schwebt.ohneStuetze} Stellen ohne Material darunter; derselbe Ring auf dem Sockel und das Ausgangsnetz → 0`, [schwebt.fehler, steht.ohneStuetze]);
    // flaches Dach: ein Netz-Schirm auf 55 % Höhe gestaucht — die Lochränder steigen danach flacher als 45°
    const netz = baueSchirm({ form: 'kegel', d: 200, h: 160, oberflaeche: 'netz', anzahl: 16, dichte: 5 }), flach = { pos: netz.pos.slice(), idx: netz.idx, teil: netz.teil, dicke: netz.dicke };
    for (let i = 2; i < flach.pos.length; i += 3) flach.pos[i] *= 0.55;
    const pf = pruefeDruck(flach), af = gitterMessung(flach, 0.55 * netz.info.h), an = gitterMessung(netz, netz.info.h);
    check(!pf.ok && pf.ueberhangGrad > K.UEBERHANG_MAX && af.dachFlach > 0 && an.dachFlach === 0 && an.stegRest === 0, `gestauchter Netz-Schirm → Überhang ${pf.ueberhangGrad}° und ${af.dachFlach} Zellen unter zu flachen Lochdächern erkannt (ungestaucht: 0)`, [pf.fehler, af, an]);
    // schmale Stege: derselbe Schirm in der Breite auf 60 % geschrumpft — aus 2,6 mm Steg werden ≈ 1,6 mm
    const schmal = { pos: netz.pos.slice(), idx: netz.idx, teil: netz.teil, dicke: netz.dicke };
    for (let i = 0; i < schmal.pos.length; i += 3) { schmal.pos[i] *= 0.6; schmal.pos[i + 1] *= 0.6; }
    const as = gitterMessung(schmal, netz.info.h);
    check(as.stegRest > 0, `auf 60 % Breite geschrumpfter Netz-Schirm → ${as.stegRest} Zellen in Stegen unter 2 mm erkannt`, as);
  }
}

// ---------------------------------------------------------------------------
console.log('F STL, Inspirationen, Werkzeug');
{
  const n = baueSchirm({ form: 'trommel', d: 200, h: 120, oberflaeche: 'rippen', anzahl: 16, tiefe: 3 }), nT = n.idx.length / 3;
  const stl = stlBinaer(n, 'Prüfstück äöü'), sicht = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const kopf = String.fromCharCode(...stl.subarray(0, 80)).replace(/\0+$/, '');
  check(stl instanceof Uint8Array && stl.length === 84 + 50 * nT && sicht.getUint32(80, true) === nT, `stlBinaer: Uint8Array, Größe 84 + 50 × Dreiecke (${nT} Dreiecke → ${stl.length} Bytes)`, stl.length);
  check(kopf.startsWith('formsam Lampenschirm Pr') && !/^solid/i.test(kopf) && /^[\x20-\x7e]+$/.test(kopf), 'STL-Kopf „formsam Lampenschirm <Name>“, nur ASCII, beginnt nicht mit „solid“', kopf);
  // zurücklesen: Normalen haben Länge 1 und zeigen wie die Punktfolge, Punkte = Netz (float32), Attributfeld 0; Ausdehnung = Maße
  let schlecht = 0, rMax = 0, zMin = Infinity, zMax = -Infinity, vol6 = 0;
  for (let t = 0, o = 84; t < nT; t++, o += 50) {
    const N = [0, 4, 8].map((k) => sicht.getFloat32(o + k, true)), P = [0, 1, 2].map((e) => [0, 4, 8].map((k) => sicht.getFloat32(o + 12 + 12 * e + k, true)));
    const u = P[1].map((x, k) => x - P[0][k]), v = P[2].map((x, k) => x - P[0][k]), kreuz = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...kreuz);
    if (!(Math.abs(Math.hypot(...N) - 1) < 1e-4 && (N[0] * kreuz[0] + N[1] * kreuz[1] + N[2] * kreuz[2]) / l > 0.999 && sicht.getUint16(o + 48, true) === 0
      && [0, 1, 2].every((e) => [0, 1, 2].every((k) => P[e][k] === n.pos[3 * n.idx[3 * t + e] + k])))) schlecht++;
    vol6 += P[0][0] * kreuz[0] + P[0][1] * kreuz[1] + P[0][2] * kreuz[2];
    for (const q of P) { rMax = Math.max(rMax, Math.hypot(q[0], q[1])); zMin = Math.min(zMin, q[2]); zMax = Math.max(zMax, q[2]); }
  }
  check(schlecht === 0 && Math.abs(2 * rMax - 200) < 0.02 && zMin === 0 && Math.abs(zMax - 120) < 1e-3 && vol6 > 0,
    'STL zurückgelesen: Normalen Länge 1 und nach außen, Punkte wie im Netz, Ausdehnung Ø 200 × 120 mm ab z = 0', [schlecht, 2 * rMax, zMin, zMax]);
  check(stlBinaer(n).length === stl.length && stlBinaer(n, 'x'.repeat(300)).length === stl.length, 'STL: ohne Namen und mit überlangem Namen gleiche Größe (Kopf bleibt 80 Bytes)');
}
{
  const FARBEN = ['elfenbein', 'graphit', 'salbei', 'terrakotta', 'mokka', 'sand', 'staubblau', 'senf', 'lavendel', 'kirschrot', 'gold', 'silber', 'kupfer', 'perlmutt', 'feuerrot', 'tiefschwarz'];
  const schlecht = INSPIRATIONEN.filter((i) => !(typeof i.id === 'string' && /^[a-z]+(-[a-z]+)*$/.test(i.id) && i.id.length >= 3 && i.id.length <= 40 && typeof i.name === 'string' && /^[A-ZÄÖÜ][a-zäöüß]+( [A-ZÄÖÜa-zäöüß]+)?$/.test(i.name) && i.name.length <= 30
    && typeof i.satz === 'string' && i.satz.length >= 20 && i.satz.length <= 110 && !/—|sicher|geprüft|zertifiz/i.test(i.satz) && /\.$/.test(i.satz) && gleich(normalisiere(i.cfg), { ...i.cfg }) && FARBEN.includes(i.cfg.farbe) && dekodiere(kodiere(i.cfg)) && gleich(dekodiere(kodiere(i.cfg)), { ...i.cfg })
    && Object.isFrozen(i) && Object.isFrozen(i.cfg))).map((i) => i.id);
  check(Array.isArray(INSPIRATIONEN) && INSPIRATIONEN.length === 12 && schlecht.length === 0 && Object.isFrozen(INSPIRATIONEN),
    'INSPIRATIONEN: genau 12 Einträge { id, name, satz, cfg }; Kennung nur a–z und Bindestrich, Name ein oder zwei Wörter, Satz ohne „—“; cfg normalisiert, Farbe aus der Shop-Palette, Kurzform hin und zurück gleich, eingefroren', schlecht);
  check(new Set(INSPIRATIONEN.map((i) => i.id)).size === INSPIRATIONEN.length && new Set(INSPIRATIONEN.map((i) => i.name)).size === INSPIRATIONEN.length
    && new Set(INSPIRATIONEN.map((i) => kodiere(i.cfg))).size === INSPIRATIONEN.length, 'Inspirationen: Kennungen, Namen und Schirme eindeutig');
  // Auswahl: mindestens 9 Formen, jede Familie mindestens dreimal, alle drei durchbrochenen und mindestens zwei Relief-Muster,
  // mit und ohne Drall, groß und klein, mindestens 8 Farben – helle und dunkle bzw. metallische
  const je = (f) => new Set(INSPIRATIONEN.map(f)), fam = (id) => INSPIRATIONEN.filter((i) => FAMILIE.get(i.cfg.oberflaeche) === id), muster = (id) => new Set(fam(id).map((i) => i.cfg.oberflaeche)).size;
  const drall = INSPIRATIONEN.filter((i) => 'drall' in i.cfg && i.cfg.drall !== 0).length, ohneDrall = INSPIRATIONEN.filter((i) => i.cfg.drall === 0).length, ds = INSPIRATIONEN.map((i) => i.cfg.d);
  const dunkel = ['graphit', 'tiefschwarz', 'gold', 'silber', 'kupfer', 'mokka'];
  check(je((i) => i.cfg.form).size >= 9 && ['gefaltet', 'relief', 'durchbrochen'].every((f) => fam(f).length >= 3) && muster('durchbrochen') === 3 && muster('relief') >= 2 && muster('gefaltet') >= 4
    && drall >= 2 && ohneDrall >= 2 && Math.min(...ds) <= 170 && Math.max(...ds) >= 230 && je((i) => i.cfg.farbe).size >= 8
    && fam('durchbrochen').some((i) => dunkel.includes(i.cfg.farbe)) && fam('relief').some((i) => !dunkel.includes(i.cfg.farbe)),
    `Inspirationen, Auswahl: ${je((i) => i.cfg.form).size} Formen, ${je((i) => i.cfg.oberflaeche).size} Oberflächen (gefaltet ${fam('gefaltet').length}, Relief ${fam('relief').length}, durchbrochen ${fam('durchbrochen').length}), ${drall} mit Drall oder Neigung, Ø ${Math.min(...ds)} … ${Math.max(...ds)} mm, ${je((i) => i.cfg.farbe).size} Farben`);
  const infos = INSPIRATIONEN.map((i) => [i.id, baueSchirm(i.cfg).info]);
  const begrenzt = infos.filter(([, info]) => info.tiefeBegrenzt !== null || info.hinweise.some((h) => !/Leuchtmittel/.test(h))).map(([id]) => id), sichtbar = infos.filter(([, info]) => info.leuchtmittelSchautHeraus).map(([id]) => id);
  check(begrenzt.length === 0 && sichtbar.length <= 1, `Inspirationen: keine läuft in die Tiefenbegrenzung oder trägt einen Hinweis zum Muster; das Leuchtmittel schaut bei ${sichtbar.length ? sichtbar.join(', ') : 'keiner'} heraus (höchstens bei einer, bewusst flachen; in Druckqualität oben geprüft)`, [begrenzt, sichtbar]);
  const kleinste = INSPIRATIONEN.find((i) => /kleinster/.test(i.satz));
  check(!kleinste || INSPIRATIONEN.every((i) => i === kleinste || i.cfg.d > kleinste.cfg.d), 'Inspirationen: wer sich „kleinster Vorschlag“ nennt, hat den kleinsten Durchmesser', kleinste && kleinste.id);
}
{
  // Werkzeug tools/lampen-stl.mjs: schreibt in einen eigenen Ordner unter tmp-tests/lampen/kern/, der danach wieder verschwindet
  const hier = dirname(fileURLToPath(import.meta.url)), werkzeug = join(hier, 'lampen-stl.mjs'), ziel = join(hier, '..', 'tmp-tests', 'lampen', 'kern', `stl-test-${process.pid}`);
  const lauf = (...args) => spawnSync(process.execPath, [werkzeug, ...args], { encoding: 'utf8', timeout: 120000 });
  try {
    const idee = INSPIRATIONEN[0], a = lauf(idee.id, ziel), datei = join(ziel, `${idee.id}.stl`);
    const dreiecke = existsSync(datei) ? new DataView(readFileSync(datei).buffer).getUint32(80, true) : -1;
    check(a.status === 0 && dreiecke > 50000 && dreiecke <= 700000 && statSync(datei).size === 84 + 50 * dreiecke
      && ['Maße', 'Dreiecke', 'Gewicht', 'Überhang', 'Kanten höchstens', 'Prüfung     bestanden'].every((w) => a.stdout.includes(w)) && a.stdout.includes(kodiere(idee.cfg)),
      `Werkzeug: Inspiration „${idee.id}“ → STL in Druckqualität (${dreiecke} Dreiecke), Ausgabe mit Maßen, Dreiecken, Gewicht, Überhang (Flächen und Kanten), Prüfung; Exit 0`, [a.status, a.stdout, a.stderr]);
    const kode = 'trommel.150x100.rippen.a12.t2.d0.sand', b = lauf(kode, ziel);
    check(b.status === 0 && existsSync(join(ziel, `${kode}.stl`)) && b.stdout.includes('Speichen'), 'Werkzeug: Kurzform → Datei <kurzform>.stl, Exit 0', [b.status, b.stdout, b.stderr]);
    const c = lauf('das-gibt-es-nicht', ziel), d = lauf();
    check(c.status === 2 && d.status === 2 && c.stderr.includes('Aufruf:') && readdirSync(ziel).length === 2, 'Werkzeug: unverständliche oder fehlende Eingabe → Aufrufhilfe, Exit 2, keine Datei', [c.status, d.status, c.stderr]);
  } finally {
    rmSync(ziel, { recursive: true, force: true });
  }
}

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
