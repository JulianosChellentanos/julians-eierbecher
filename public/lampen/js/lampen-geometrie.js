// formsam – Lampenschirme aus dem 3D-Drucker: reine Geometrie (Vorschau-Modul /lampen, nur Testsystem)
// Katalog der Formen und Oberflächen, Grundprofil, Kodierung für die Adresse, Dreiecksnetz, Druckprüfung, STL – ohne DOM,
// ohne three.js, ohne Importe: läuft in Node (Tests, STL-Werkzeug), im Browser und im Web Worker.
//
// Koordinaten: Millimeter, DRUCKLAGE. z = 0 ist das Druckbett = die Fassungsebene (der Fassungsring liegt flach auf dem Bett),
// der Schirm wächst nach oben, die Lichtöffnung liegt bei z = H. Rotationsachse = z-Achse. Hängend dreht die Bühne den Schirm um
// (Fassung oben, Öffnung unten) – Namen und Sätze der Formen beschreiben deshalb die HÄNGENDE Sicht.
//
// Ein Schirm = Rotationsprofil R(z) (Außenradius der Grundform) + Oberfläche + Einheitsfassung. Die Oberfläche geht von R(z) nach
// INNEN: d bleibt der echte größte Außendurchmesser, und was das Muster an Platz braucht, steht dem Profil als „einzug“ zur
// Verfügung (siehe grundprofil). Gedruckt wird ohne Stützen – deshalb begrenzt der Kern Steigung, Mustertiefe und Lochform selbst
// und sagt es in info.hinweise, statt etwas Undruckbares zu liefern: baueSchirm gibt IMMER ein Netz zurück, das pruefeDruck besteht.
// Die Regel „nichts hängt mehr als 45° über“ gilt für Flächen UND Kanten: Wo zwei überhängende Flächen in einer Ecke zusammentreffen
// (Lochrand an einer nach außen geneigten Wand, Grat einer Falte), hängt die Ecke weiter über als jede Fläche für sich – die
// Kantenregel in 6c baut die Löcher so, dass auch diese Ecken höchstens KANTEN_ZIEL überhängen, faltWand prüft die Grate der
// gefalteten Wand mit (planKante), und pruefeDruck misst alle Ecken am Netz nach (kantenGrad).
//
// Aufbau der Datei:
//   1. KENNWERTE          alle Maße an EINER Stelle
//   2. FORMEN             13 Grundformen mit Größenbereichen und Standardgröße; die Wunschkurven stehen in KURVEN
//   3. Grundprofil        Wunschkurve → Freiraum für Fassung und Leuchtmittel → Steigungsgrenze (druckbar ohne Stützen)
//   4. OBERFLAECHEN       13 Oberflächen in drei Familien, jede mit ihren Reglern (anzahl, tiefe, drall, dichte)
//   5. cfg                standard, normalisiere, bereiche, profil (Kontur mit der wirksamen Tiefe), kodiere, dekodiere
//   6. Wand               WANDBAU[familie] baut die Wand als EINEN geschlossenen Körper:
//                         6a 'gefaltet'      Wand überall gleich dick, Außen- und Innenhaut gemeinsam versetzt – glatt, Rippen,
//                                            Plissee, Lamellen, Düne, Ringe; Facetten mit eigenem Aufbau (o.bau)
//                         6b 'relief'        Innenhaut glatt, Wand 0,9 … 2,25 mm dick – Waben, Zellen, Flechtwerk
//                         6c 'durchbrochen'  echte Löcher in einer 1,8-mm-Wand, jedes mit eigenem Dach – Netz, Sterne, Schlitze;
//                                            Kantenregel: Lochränder örtlich so steil, dass auch die Ecken ≤ KANTEN_ZIEL bleiben
//   7. Einheitsfassung    Ring mit Loch; steht die Wand dicht am Ring, eine Vollscheibe bis in die Wand, sonst Speichen und innen am
//                         Wandfuß ein umlaufender Flansch – eigene geschlossene Körper, die einander und die Wand durchdringen
//   8. baueSchirm         Wand + Fassung in einem Netz, Maße, Gewicht, Hinweise; Sicherheitsnetz: hängt trotz der Vorab-
//                         Begrenzung ein Dreieck oder eine Ecke am Lochrand zu weit über, wird das Muster schrittweise flacher
//                         gebaut (zuletzt glatt); info.ueberhangGrad = größter Überhang aus Flächen und Kanten
//   9. pruefeDruck        misst nur am Dreiecksnetz: dicht, Überhang der Flächen und der Kanten (Ecken), Bauraum, Wandstärke,
//                         ein Teil, Loch und Freiraum frei, nichts beginnt in der Luft, Stützprüfung im Raster
//  10. stlBinaer          STL-Datei
//  11. INSPIRATIONEN      12 kuratierte Schirme
//
// Einhängepunkte:
//   neue Form             Eintrag in FORMEN (Bereiche, Standard, Sätze) + Wunschkurve in KURVEN – Freiraum und Steigungsgrenze
//                         legt grundprofil selbst darüber
//   neue Oberfläche       Eintrag in OBERFLAECHEN mit familie und Reglern; die Familie wählt den Wandbauer. Der Eintrag trägt nur
//                         Funktionen (Welle, Relief-Höhe, Lochplan, bereiche, einzug – siehe Abschnitt 4), kein eigenes Netz;
//                         nur wer gar nicht in eine Familie passt, bringt wie die Facetten einen eigenen Aufbau o.bau mit
//   neue Familie          Wandbauer in WANDBAU: (cfg, oberflaeche, qualitaet, faktor) → Körper mit fuss(z) → [außen, innen] für die
//                         Fassung; die Fassung, die Maße und die Prüfung kommen ohne weiteres Zutun dazu
//   Seite, Bühne, Worker  benutzen nur die Exporte: KENNWERTE, FORMEN, OBERFLAECHEN, INSPIRATIONEN, standard, normalisiere,
//                         bereiche, profil, kodiere, dekodiere, baueSchirm, pruefeDruck, stlBinaer (dazu für Tests grundprofil,
//                         einzugVon, einzugMax, untergrenze)
//
// Kennwerte und ihre Herkunft: Fassung und Leuchtmittel (Loch 41 mm für E27-Fassungen mit Außengewinde und Schraubring, Hüllkörper
// A60 mit 20 mm Luft, Lampenende ≈ 155 mm) und die Druckwerte (Bauraum 240 mm, Linie 0,45 mm, Wand 2 Linien, Überhang höchstens
// 45°, gebaut wird auf 43,5°; Kanten auf 44°) stammen aus der Recherche in tmp-tests/lampen/recherche.md. Ringbreite, Speichen, Flansch und die
// Schwelle zur Vollscheibe sind am Bildschirm und mit der Druckprüfung abgestimmt, noch NICHT an einem Probedruck – Julian
// ändert sie nach dem ersten Druck an einer echten Fassung hier und nur hier.

// ---------------------------------------------------------------------------
// 1. Kennwerte (Herleitung und Quellen: tmp-tests/lampen/recherche.md). Nichts davon steht an zweiter Stelle im Code.
// ---------------------------------------------------------------------------
export const KENNWERTE = Object.freeze({
  // Einheitsfassung: flacher Ring auf dem Druckbett, glattes Loch für E27-Fassungen mit Außengewinde (≈ 40 mm) und Schraubring
  LOCH_D: 41,
  LOCH_SEGMENTE: 96,           // Kreis des Lochs mindestens so fein
  RING_AUSSEN_D: 64,           // ebene, musterfreie Klemmfläche
  RING_DICKE: 3,
  RING_FREI: Object.freeze({ d: 62, h: 16 }), // darüber bleibt innen frei: Platz für Schraubring und Finger
  SPEICHE_BREITE: 8,           // Speichen vom Ring zur Wand, so dick wie der Ring
  SPEICHE_RUND: 4,             // Ausrundung der Speichen-Enden (Radius)
  SPEICHEN: 3,                 // Anzahl; ab Fußradius > SPEICHEN_VIER_AB sind es 4
  SPEICHEN_VIER_AB: 90,
  FUSS_GLATT: 8,               // unterste Millimeter der Wand: sauberer Kreis, Muster ausgeblendet, keine Durchbrüche
  RAND_GLATT: 3,               // oberste Millimeter: das Muster läuft in einen sauberen Kreis aus
  VOLLSCHEIBE_BIS: 12,         // liegt die Wand höchstens so weit außerhalb des Rings, wird der Ring zur Vollscheibe (sonst Speichen)
  FLANSCH_BREITE: 3,           // Fußflansch innen am Wandfuß (nur mit Speichen): so breit, so hoch wie der Ring …
  FLANSCH_FASE: 1,             // … und darauf eine 45°-Fase dieser Höhe, die in die Wand ausläuft
  DURCHDRINGUNG: 0.4,          // so weit reichen Ring und Speichen mindestens in die Wand
  // Drucker
  BAURAUM: Object.freeze({ d: 240, h: 240 }),
  LINIE: 0.45,
  WAND: 0.9,                   // normale Wand = 2 Linien
  WAND_GITTER: 1.8,            // durchbrochene Oberflächen
  WAND_MIN: 0.8,               // wird nirgends unterschritten
  RELIEF_MIN: 0.9,
  RELIEF_MAX: 2.25,
  STEG_MIN: 2.0,               // Stege durchbrochener Muster
  DURCHBRUCH_MIN: 2.0,
  UEBERHANG_MAX: 45,           // Grad gegen die Senkrechte – hart
  GRUNDFORM_MAX: 40,           // Grad: so steil darf die Grundform höchstens sein, damit das Muster Reserve hat
  UEBERHANG_ZIEL: 43.5,        // Grad: darauf wird die Mustertiefe vorab begrenzt (1,5° Reserve für das feinere oder gröbere Netz)
  KANTEN_ZIEL: 44,             // Grad: so weit darf eine KANTE überhängen, an der zwei überhängende Flächen zusammentreffen (Lochrand an
                               // nach außen geneigter Wand, Grat einer Falte) – darauf werden die Löcher durchbrochener Muster gebaut
                               // (Abschnitt 6c) und Grate gefalteter Muster repariert, die über UEBERHANG_MAX − 0,2° kämen (faltWand)
  DICHTE: 1.24,                // g/cm³ (PLA als Rechenwert; Gewicht nur als „ca.“ ausgeben)
  // Leuchtmittel: Hüllkörper A60
  LEUCHTMITTEL: Object.freeze({ d: 60, l: 110 }),
  FASSUNG_RAGT: 45,            // so weit ragt die Fassung (vorsichtig gerechnet) in den Schirm → Lampenende ≈ 155 mm ab Ringebene
  LUFT_MIN: 20,                // Luft rund ums Leuchtmittel
  OEFFNUNG_MIN_D: 75,          // lichte Weite der Lichtöffnung (Leuchtmittel wechseln)
  RASTER: 5,                   // Größen in 5-mm-Schritten
});
const K = KENNWERTE;
const GRAD = Math.PI / 180;
const STEIGUNG_MAX = Math.tan(K.GRUNDFORM_MAX * GRAD); // |dR/dz| der Grundform höchstens (≈ 0,839)

// kleine Helfer
const klemme = (x, a, b) => Math.min(b, Math.max(a, x));
const mische = (a, b, t) => a + (b - a) * t;
const weich = (t) => { const u = klemme(t, 0, 1); return u * u * (3 - 2 * u); };      // Smoothstep 0 → 1
const raste = (x, schritt) => Math.round(x / schritt) * schritt;
const zahl = (x, ersatz) => { const v = typeof x === 'string' && x.trim() !== '' ? Number(x) : x; return typeof v === 'number' && Number.isFinite(v) ? v : ersatz; };

// ---------------------------------------------------------------------------
// 2. Formen. Größen in mm (Raster 5), d = größter Außendurchmesser, h = Höhe. Sätze in hängender Sicht.
//    hd (wo vorhanden): kleinstes und größtes Verhältnis h / d – zu flach bleibt von mancher Kurve nur ein Kegel, zu schlank drückt
//    das Leuchtmittel die Form zum Rohr. bereiche(cfg).h hängt dann von d ab; normalisiere klemmt erst d, dann h.
//    stufen.hoehe (wo vorhanden): so viel Höhe braucht jede Stufe mindestens – niedrige Schirme bekommen weniger Stufen.
// ---------------------------------------------------------------------------
export const FORMEN = Object.freeze([
  { id: 'kegel', name: 'Kegel', satz: 'Der klassische Pendelschirm: oben schmal, unten weit, gerade Flanken.',
    d: { min: 160, max: 240, std: 220 }, h: { min: 100, max: 215, std: 160 }, hd: { max: 0.9 } },
  { id: 'kuppel', name: 'Kuppel', satz: 'Eine runde Schale, nach unten weit offen.',
    d: { min: 150, max: 240, std: 220 }, h: { min: 100, max: 180, std: 160 }, hd: { min: 0.5, max: 0.8 } },
  { id: 'glocke', name: 'Glocke', satz: 'Runde Schulter, schlanke Flanke und ein Rand, der weit ausschwingt.',
    d: { min: 180, max: 240, std: 200 }, h: { min: 110, max: 220, std: 180 }, hd: { min: 0.62, max: 1.1 } },
  { id: 'kugel', name: 'Kugel', satz: 'Eine Kugel, oben und unten gekappt – rund von jeder Seite.',
    d: { min: 150, max: 240, std: 200 }, h: { min: 110, max: 220, std: 160 }, hd: { min: 0.62, max: 1 } },
  { id: 'tropfen', name: 'Tropfen', satz: 'Schmaler Hals, der Bauch sitzt tief – wie ein Tropfen kurz vor dem Fallen.',
    d: { min: 150, max: 220, std: 170 }, h: { min: 150, max: 240, std: 210 }, hd: { min: 0.95, max: 1.5 } },
  { id: 'trommel', name: 'Trommel', satz: 'Ein gerader Zylinder. Oben trägt ihn ein Speichenstern.',
    d: { min: 130, max: 240, std: 220 }, h: { min: 80, max: 220, std: 160 } },
  { id: 'stapel', name: 'Stapel', satz: 'Runde Wülste, aufeinandergestapelt – weich und verspielt.',
    d: { min: 130, max: 240, std: 180 }, h: { min: 110, max: 240, std: 170 }, stufen: { min: 2, max: 5, std: 3 } },
  { id: 'stufen', name: 'Stufen', satz: 'Terrassen, die nach unten Stufe für Stufe breiter werden.',
    d: { min: 160, max: 240, std: 230 }, h: { min: 110, max: 220, std: 160 }, stufen: { min: 2, max: 5, std: 3, hoehe: 30 } },
  { id: 'laterne', name: 'Laterne', satz: 'Zwei Kegel, die sich am Bauch treffen – mit klarer Kante in der Mitte.',
    d: { min: 170, max: 240, std: 200 }, h: { min: 130, max: 240, std: 190 }, hd: { min: 0.7, max: 1.3 } },
  { id: 'taille', name: 'Taille', satz: 'In der Mitte schmal, oben und unten weit – eine Sanduhr aus Licht.',
    d: { min: 160, max: 220, std: 180 }, h: { min: 150, max: 240, std: 210 }, hd: { max: 1.4 } },
  { id: 'tulpe', name: 'Tulpe', satz: 'Ein hoher Kelch mit rundem Bauch und leicht geöffnetem Rand.',
    d: { min: 140, max: 200, std: 160 }, h: { min: 140, max: 240, std: 190 }, hd: { min: 1, max: 1.5 } },
  { id: 'pilz', name: 'Pilz', satz: 'Flach und weit, mit runder Schulter – für die Lampe über dem Tisch.',
    d: { min: 180, max: 240, std: 240 }, h: { min: 80, max: 120, std: 110 }, hd: { max: 0.5 } },
  { id: 'zwiebel', name: 'Zwiebel', satz: 'Der Bauch sitzt oben, nach unten zieht sich die Form zur engen Öffnung zusammen.',
    d: { min: 160, max: 230, std: 190 }, h: { min: 190, max: 240, std: 210 }, hd: { min: 0.95, max: 1.4 } },
].map((f) => Object.freeze({ ...f, d: Object.freeze(f.d), h: Object.freeze(f.h), ...(f.stufen ? { stufen: Object.freeze(f.stufen) } : {}), ...(f.hd ? { hd: Object.freeze(f.hd) } : {}) })));
const FORM = new Map(FORMEN.map((f) => [f.id, f]));

// Wunschkurven der Formen in DRUCKLAGE: KURVEN[form](p) → S(t), t = z / H (0 = Fassung, 1 = Lichtöffnung), S = Außenradius in mm.
// p = { R: d / 2, H, n: stufen, hals: kleinster Radius an der Fassung, lampe: kleinster Radius auf Höhe des Leuchtmittels,
//       oeffnung: kleinster Radius an der Lichtöffnung, tl: t am Beginn des Leuchtmittels, te: t an seinem Ende (kann über 1 liegen) }.
// Die Kurven dürfen steiler sein, als der Drucker kann – das Grundprofil legt danach die Steigungsgrenze darüber (Abschnitt 3)
// und streckt jede Kurve so, dass ihr größter Radius genau R ist. Wo es geht, weichen die Kurven dem Leuchtmittel von selbst aus
// (p.lampe + UEBERGANG), damit die Untergrenze die Form nicht verbiegt.
const UEBERGANG = 4;   // mm: liegt die Wunschkurve näher als so an der Untergrenze, wird der Übergang ausgerundet (hebt um höchstens ein Viertel davon an)

// Weicher Kurvenzug durch Stützpunkte [[t, wert], …] (kubische Hermite-Stücke, Tangenten aus den Nachbarn – wie von Hand gestrakt).
function kurvenzug(punkte) {
  const n = punkte.length, m = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = punkte[Math.max(0, i - 1)], b = punkte[Math.min(n - 1, i + 1)];
    m[i] = (b[1] - a[1]) / (b[0] - a[0]);
  }
  return (t) => {
    if (t <= punkte[0][0]) return punkte[0][1];
    if (t >= punkte[n - 1][0]) return punkte[n - 1][1];
    let i = 0;
    while (t > punkte[i + 1][0]) i++;
    const [t0, v0] = punkte[i], [t1, v1] = punkte[i + 1], w = t1 - t0, u = (t - t0) / w, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * w * m[i] + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * w * m[i + 1];
  };
}
const TULPE = kurvenzug([[0, 0.42], [0.15, 0.80], [0.32, 0.97], [0.45, 1], [0.62, 0.95], [0.80, 0.87], [0.92, 0.86], [1, 0.91]]); // Anteil von R
const PILZ = kurvenzug([[0, 0.60], [0.20, 0.80], [0.45, 0.94], [0.72, 1], [0.90, 0.985], [1, 0.95]]);

const KURVEN = {
  // gerade Flanke vom Hals zum Rand; bei kleinen Schirmen beginnt sie etwas weiter, damit sie am Leuchtmittel vorbeikommt
  kegel: (p) => {
    const start = Math.min(p.R, Math.max(p.hals, p.tl < 0.9 ? (p.lampe + UEBERGANG - p.R * p.tl) / (1 - p.tl) : 0));
    return (t) => mische(start, p.R, t);
  },
  // Viertelellipse: am Rand senkrecht
  kuppel: (p) => (t) => p.R * Math.sqrt(1 - (1 - t) ** 2),
  // runde Schulter (Sinusbogen, beginnt steil und läuft flach aus), dann eine hohle Flanke, die zum Rand hin immer weiter
  // ausschwingt (Potenzkurve). Beide Stücke schließen ohne Knick an und bleiben unter der Steigungsgrenze: die Schulter
  // beginnt mit dem 1,4-Fachen ihrer mittleren Steigung, die Flanke endet genau an der Grenze.
  glocke: (p) => {
    const rund = 0.7, voll = 0.7 * STEIGUNG_MAX * p.H; // mittlere Steigung der Schulter: 70 % der Grenze
    const rs = Math.min(p.R, Math.max(p.lampe + UEBERGANG, Math.min(mische(p.hals, p.R, 0.5), p.hals + 0.42 * voll)));
    const ts = klemme((rs - p.hals) / voll, 0.16, 0.5), hf = (1 - ts) * p.H;
    const k = (p.R - rs) / (hf * STEIGUNG_MAX);                                    // mittlere Steigung der Flanke, Anteil der Grenze
    const gerade = k > 0 ? klemme((1 - rund) * (rs - p.hals) / (ts * p.H) / (k * STEIGUNG_MAX), 0, 0.6) : 0; // Anschluss an die Schulter
    const e = klemme((1 / Math.max(k, 0.01) - gerade) / (1 - gerade), 1, 3);
    return (t) => {
      if (t < ts) { const u = t / ts; return mische(p.hals, rs, (1 - rund) * u + rund * Math.sin(0.5 * Math.PI * u)); }
      const x = (t - ts) / (1 - ts);
      return mische(rs, p.R, gerade * x + (1 - gerade) * x ** e);
    };
  },
  // Kugelzone, an beiden Enden gekappt: Ränder bei 60 % von R, nie enger, als das Leuchtmittel braucht
  kugel: (p) => {
    const c = Math.min(0.8, Math.sqrt(Math.max(0, 1 - Math.min(1, (p.lampe + 1) / p.R) ** 2)));
    return (t) => p.R * Math.sqrt(1 - (c * (2 * t - 1)) ** 2);
  },
  // Bauch bei 70 % der Höhe (hängend: unten); der Hals öffnet sich gleich – bei schlanken Tropfen schneller –, damit das Leuchtmittel Luft hat
  tropfen: (p) => {
    const tm = 0.7, eng = Math.max(0.74 * p.R, Math.min(p.R, p.lampe + 1));
    const g = (p.lampe + UEBERGANG - p.hals) / Math.max(1, p.R - p.hals), sl = Math.sin(0.5 * Math.PI * Math.min(1, p.tl / tm));
    const e = g > 0 && g < 1 && sl > 0 && sl < 1 ? klemme(Math.log(g) / Math.log(sl), 0.45, 1.2) : 1.2;
    return (t) => (t < tm ? mische(p.hals, p.R, Math.sin(0.5 * Math.PI * t / tm) ** e) : mische(p.R, eng, 1 - Math.cos(0.5 * Math.PI * (t - tm) / (1 - tm))));
  },
  trommel: (p) => () => p.R,
  // n Wülste (Ellipsenbögen), dazwischen Kehlen
  stapel: (p) => {
    const c = 0.92, tal = Math.min(0.2 * p.R, 0.32 * p.H / p.n) / (1 - Math.sqrt(1 - c * c));
    return (t) => {
      const u = 2 * (t * p.n - Math.floor(Math.min(t * p.n, p.n - 1e-9))) - 1;  // −1 … 1 innerhalb eines Wulstes
      return p.R - tal * (1 - Math.sqrt(1 - (c * u) ** 2));
    };
  },
  // waagrechte Absätze – die Steigungsgrenze macht daraus druckbare Schrägen. Der oberste Absatz ist so weit, dass die Schrägen
  // höchstens gut die Hälfte der Höhe brauchen (sonst verschwinden die Stufen).
  stufen: (p) => {
    const erster = Math.min(p.R, Math.max(p.lampe + 1, 0.42 * p.R, p.R - 0.55 * STEIGUNG_MAX * p.H * (p.n - 1) / p.n));
    return (t) => mische(erster, p.R, Math.min(p.n - 1, Math.floor(t * p.n)) / Math.max(1, p.n - 1));
  },
  // Doppelkegel, Bauch etwas unter der Mitte (hängend), Kante leicht gebrochen
  laterne: (p) => {
    const eng = Math.min(p.R, Math.max(0.5 * p.R, p.lampe + 1)), tb = 0.56;
    return (t) => mische(eng, p.R, 1 - Math.sqrt(((t - tb) / (t < tb ? tb : 1 - tb)) ** 2 + 0.004));
  },
  // Hyperboloid, engste Stelle etwas über der Mitte (hängend)
  taille: (p) => {
    const w = Math.min(1, Math.max(0.6, (p.lampe + 1) / p.R));
    return (t) => { const u = (t - 0.46) / 0.54; return p.R * Math.sqrt(w * w + (1 - w * w) * u * u); };
  },
  tulpe: (p) => (t) => p.R * TULPE(t),
  pilz: (p) => (t) => p.R * PILZ(t),
  // Bauch bei 36 % der Höhe, danach Einzug zur Öffnung als S-Bogen; bei kurzen Schirmen setzt er später ein, damit er erst
  // unter dem Leuchtmittel eng wird
  zwiebel: (p) => {
    const tm = 0.36, eng = Math.min(p.R, Math.max(0.46 * p.R, p.oeffnung + UEBERGANG)), vl = (p.te - tm) / (1 - tm);
    let q = 1;
    if (vl > 0 && vl < 1 && p.R > eng) {
      const g = klemme((p.R - p.lampe - UEBERGANG) / (p.R - eng), 0.02, 1), u = 0.5 - Math.sin(Math.asin(1 - 2 * g) / 3); // weich(u) = g
      q = klemme(Math.log(u) / Math.log(vl), 1, 4);
    }
    return (t) => { const v = (t - tm) / (1 - tm); return t < tm ? p.R * Math.sqrt(1 - (0.86 * v * (1 - tm) / tm) ** 2) : mische(p.R, eng, weich(v ** q)); };
  },
};

// ---------------------------------------------------------------------------
// 3. Grundprofil in Drucklage: fein abgetasteter Außenradius R(z), 0 ≤ z ≤ H.
//    a) Wunschkurve S(z) der Form
//    b) Untergrenze U(z): was innen frei bleiben muss (Fassungsring, Leuchtmittel mit Luft, Lichtöffnung) plus „einzug“ –
//       so viel braucht die Oberfläche von der Außenkontur nach innen (Wandstärke + Mustertiefe)
//    c) R0 = max(S, U) – mit ausgerundetem Übergang (UEBERGANG) –, nie über d / 2
//    d) Steigungsgrenze als obere Hüllkurve: R(z) = max über z' von R0(z') − tan(GRUNDFORM_MAX) · |z − z'|.
//       Das hebt nur an (der Freiraum bleibt), der größte Durchmesser bleibt d, und |R'| ≤ tan(GRUNDFORM_MAX) gilt überall.
//       Der Fußradius r0 = R(0) ergibt sich daraus: flache, weite Formen bekommen einen großen Fuß mit Speichen.
// ---------------------------------------------------------------------------
const PROFIL_N = 400; // Abschnitte der Abtastung (PROFIL_N + 1 Stützstellen)

// Größter Einzug, den eine Größe verträgt, ohne dass die Untergrenze über d / 2 hinauswächst.
export function einzugMax(d) {
  return Math.max(0, d / 2 - (K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN));
}

// Untergrenze U(z) des AUSSENradius. Stufenförmig – die Hüllkurve in grundprofil macht daraus druckbare Schrägen.
export function untergrenze(z, h, einzug) {
  let u = 0;
  if (z <= K.RING_FREI.h) u = Math.max(K.RING_AUSSEN_D / 2, K.RING_FREI.d / 2 + einzug);
  if (z >= K.FASSUNG_RAGT && z <= K.FASSUNG_RAGT + K.LEUCHTMITTEL.l) u = Math.max(u, K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN + einzug);
  if (z >= h - 1e-9) u = Math.max(u, K.OEFFNUNG_MIN_D / 2 + einzug);
  return u;
}

const profilSpeicher = new Map(); // kleine Ablage: dieselbe cfg wird beim Netzaufbau mehrfach gefragt

// grundprofil(cfg, einzug = WAND) → { d, h, n, dz, r: Float64Array(n + 1), r0, rOeffnung, zMax, einzug, R(z), steigung(z), unter(z) }
//   cfg     normalisierte cfg (form, d, h, stufen)
//   einzug  mm, die die Oberfläche von R(z) nach innen braucht (Wandstärke + Mustertiefe); wird auf einzugMax(d) begrenzt,
//           der wirksame Wert steht im Ergebnis
//   R(z)        Außenradius, linear zwischen den Stützstellen; außerhalb von 0 … h der Randwert
//   steigung(z) dR/dz des Abschnitts, in dem z liegt (|…| ≤ tan(GRUNDFORM_MAX))
//   unter(z)    Untergrenze U(z) zu diesem Einzug (für Prüfungen)
export function grundprofil(cfg, einzug = K.WAND) {
  const form = FORM.get(cfg.form) || FORMEN[0];
  const d = cfg.d, h = cfg.h, n = PROFIL_N, dz = h / n, rMax = d / 2;
  const ez = klemme(zahl(einzug, K.WAND), 0, einzugMax(d));
  const schluessel = `${form.id}|${d}|${h}|${cfg.stufen || 0}|${ez.toFixed(3)}`;
  const fertig = profilSpeicher.get(schluessel);
  if (fertig) return fertig;

  const p = { R: rMax, H: h, n: cfg.stufen || (form.stufen ? form.stufen.std : 1),
    hals: Math.max(K.RING_AUSSEN_D / 2, K.RING_FREI.d / 2 + ez), lampe: K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN + ez,
    oeffnung: K.OEFFNUNG_MIN_D / 2 + ez, tl: K.FASSUNG_RAGT / h, te: (K.FASSUNG_RAGT + K.LEUCHTMITTEL.l) / h };
  const kurve = KURVEN[form.id](p);
  const r = new Float64Array(n + 1);
  let sMax = 0;
  for (let i = 0; i <= n; i++) { const s = kurve(i / n); r[i] = Number.isFinite(s) ? Math.max(0, s) : 0; if (r[i] > sMax) sMax = r[i]; }
  const strecke = sMax > 0 ? rMax / sMax : 1;
  const fall = STEIGUNG_MAX * dz;
  const huelle = (a) => {
    for (let i = 1; i <= n; i++) if (a[i] < a[i - 1] - fall) a[i] = a[i - 1] - fall;      // Hüllkurve, von unten her
    for (let i = n - 1; i >= 0; i--) if (a[i] < a[i + 1] - fall) a[i] = a[i + 1] - fall;   // … und von oben her
  };
  // Untergrenze erst für sich druckbar machen (Stufen → Schrägen), dann WEICH mit der Wunschkurve verbinden: wo die Form an die
  // Untergrenze stößt, entsteht ein Bogen statt eines Knicks. Das weiche Maximum liegt nie unter dem harten und ist gleich der
  // Wunschkurve, sobald die um UEBERGANG über der Untergrenze liegt.
  const u = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) u[i] = untergrenze(i * dz, h, ez);
  huelle(u);
  let iMax = 0;
  for (let i = 0; i <= n; i++) {
    const s = r[i] * strecke, w = UEBERGANG * weich((i * dz - K.RING_FREI.h) / K.RING_FREI.h), ab = s - u[i]; // am Fuß hart: r0 bleibt genau
    r[i] = Math.min(rMax, ab >= w ? s : ab <= -w ? u[i] : u[i] + (ab + w) ** 2 / (4 * w));
    if (r[i] > r[iMax]) iMax = i;
  }
  r[iMax] = rMax; // der größte Durchmesser ist genau d
  huelle(r);

  const abschnitt = (z) => klemme(Math.floor(z / dz), 0, n - 1);
  const ergebnis = Object.freeze({
    d, h, n, dz, r, r0: r[0], rOeffnung: r[n], zMax: iMax * dz, einzug: ez,
    R: (z) => { if (!(z > 0)) return r[0]; if (z >= h) return r[n]; const i = abschnitt(z); return r[i] + (r[i + 1] - r[i]) * (z / dz - i); },
    steigung: (z) => { const i = abschnitt(z > 0 ? z : 0); return (r[i + 1] - r[i]) / dz; },
    unter: (z) => untergrenze(z, h, ez),
  });
  if (profilSpeicher.size > 24) profilSpeicher.delete(profilSpeicher.keys().next().value);
  profilSpeicher.set(schluessel, ergebnis);
  return ergebnis;
}

// ---------------------------------------------------------------------------
// 4. Oberflächen. Jede nennt ihre Regler selbst: { min, max, schritt, std, name }. Familien:
//    'gefaltet' (Wand gleich dick, Außen- und Innenhaut versetzt) · 'relief' (Innenhaut glatt, Wand unterschiedlich dick) ·
//    'durchbrochen' (echte Löcher, Wand WAND_GITTER).
//    Ein Eintrag darf neben den Daten Funktionen tragen (der Netzaufbau hängt sie an), bisher ausgewertet:
//      bereiche(cfg, regler) → regler   engt die Reglerbereiche für DIESE Form und Größe ein (z. B. Stegbreite bei kleinem Ø)
//      einzug(cfg) → mm                 so viel braucht die Oberfläche von der Außenkontur nach innen (sonst: Wand + Tiefe)
//      loecher(cfg, g, zU, zO, faktor)  nur 'durchbrochen': die Löcher als Ringe gleicher Löcher rundum (Abschnitt 6c)
// ---------------------------------------------------------------------------
const DRALL = Object.freeze({ min: -180, max: 180, schritt: 5, std: 0, name: 'Drall' });
// Größter Drall (Grad über die ganze Höhe), bei dem die Wendel am weitesten Radius höchstens DRALL_NEIGUNG gegen die Senkrechte
// geneigt ist – steiler hängen Faltenflanken über, und die Tiefe müsste fast auf null (siehe faltWand).
const DRALL_NEIGUNG = 35;
// Ringe: glatt bis RING_UNTEN über dem Bett und RING_OBEN unter dem Rand, kein Ring flacher als RING_MIN; Haut höchstens 42° geneigt
const RING_UNTEN = 4.5, RING_OBEN = 2, RING_MIN = 5, RING_STEIGUNG = Math.tan(42 * Math.PI / 180);
// Düne: Der Schwung neigt die Rippe am weitesten Umfang um höchstens tan = 0,45 (≈ 24°), der Drall um weitere 15° – zusammen bleibt
// sie unter DRALL_NEIGUNG.
const DUENE_NEIGUNG = 0.45, DUENE_DRALL = 15;
// Relief: „tiefe“ = Höhe der Stege über der dünnen Wand (WAND + 1,3 = 2,2 ≤ RELIEF_MAX)
const ZELLEN_MASS = [26, 21, 17, 14, 11.5];   // Zellgröße in mm je Stufe von „dichte“
const RELIEF_TIEFE = Object.freeze({ min: 0.5, max: 1.3, schritt: 0.2, std: 1.3, name: 'Relief' });
function drallBereich(cfg, regler, neigung = DRALL_NEIGUNG) {
  if (!regler.drall) return regler;
  const grenze = Math.tan(neigung * GRAD) * cfg.h / (cfg.d / 2) / GRAD, s = regler.drall.schritt;
  const max = klemme(Math.floor(grenze / s + 1e-9) * s, s, regler.drall.max);
  return { ...regler, drall: { ...regler.drall, min: -max, max } };
}
// Familie 'gefaltet' – Felder für den Wandaufbau (Abschnitt 6):
//   muster(u, v, cfg) → 0 … 1   Anteil der Tiefe, um den die Haut nach innen geht; u = Lage in der Wiederholung rundum (0 … 1, der
//                               Drall ist schon abgezogen), v = z / H. 0 = außen auf der Grundform, 1 = ganz innen.
//   knicke                      so viele Gitterspalten braucht eine Wiederholung mindestens UND als Teiler (Knicke bei u = i / knicke
//                               liegen dann auf Spalten); weiche Muster: 1
//   spalten                     Gitterspalten je Wiederholung für eine glatte Kurve (weiche Muster; Vorschau nimmt weniger)
//   tiefeMax(r, cfg) → mm       größte Tiefe, die das Muster beim Radius r verträgt (Flanken nicht zu steil, Kämme nicht zu spitz)
//   wandert                     true: das Muster hängt auch von v ab (nicht nur von u) – die Wand braucht dann genug Zeilen
//   teilung(cfg) → n            Wiederholungen rundum, wenn das nicht „anzahl“ ist
//   hoehenprofil(cfg, g, t, M) → Float64Array(M + 1): Muster, das NUR von der Höhe abhängt – Tiefe nach innen (0 … t) in den Höhen
//                               i · h / M. Ersetzt muster/tiefeMax; die Wand bleibt rotationssymmetrisch (siehe hoehenPlan).
//   flanke                      größte Flankensteigung (radial je Bogenlänge), die tiefeMax zulässt – bestimmt, wie viel Platz die
//                               schräg geschnittene Wand radial braucht (einzugVon)
//   bereiche(cfg, regler) → regler   Reglerbereiche, die von Form und Größe abhängen (z. B. größte Anzahl am engsten Umfang)
//   einzug(cfg) → mm            Platz, den die Oberfläche von der Grundform nach innen braucht, wenn es nicht WAND + Tiefe ist
//   bau(cfg, o, qualitaet, faktor)   eigener Wandaufbau statt WANDBAU[familie] (Facetten: Flächen statt Muster auf der Grundform)
// Familie 'relief' (Abschnitt 6b) – glatte Innenhaut, das Muster ist die Wandstärke:
//   feld(cfg, tafel, a) → m(θ, η, r) → 0 … 1   Anteil der Reliefhöhe; θ rundum, η = winkeltreu abgewickelte Höhe (dη = ds / r, in
//                               tafel.eta je Höhe), r = Radius an der Stelle; a = Gitterweite in mm (Flanken nie schmaler als ≈ a)
//   masche(cfg, r) → mm         Größe einer Zelle beim Radius r (bestimmt, wie breit die Rampen an steilen Stellen sein dürfen)
//   teilung(cfg) → n            Wiederholungen rundum (Spaltenzahl wird ein Vielfaches); ohne: Muster ohne Teilung (Zellen)
//   Regler „tiefe“ = Höhe des Reliefs über der dünnen Wand; info.tiefeBegrenzt = kleinste Höhe an den schrägen Stellen der Form
export const OBERFLAECHEN = Object.freeze([
  { id: 'glatt', name: 'Glatt', satz: 'Eine ruhige, glatte Wand – die Form spricht für sich.', familie: 'gefaltet',
    regler: {},
    muster: () => 0, knicke: 1, spalten: 1, flanke: 0, tiefeMax: () => 0 },
  { id: 'rippen', name: 'Rippen', satz: 'Weiche Wellen rundum, die das Licht in Streifen legen.', familie: 'gefaltet',
    regler: { anzahl: { min: 8, max: 72, schritt: 1, std: 28, name: 'Rippen' }, tiefe: { min: 1, max: 6, schritt: 0.5, std: 3, name: 'Tiefe' }, drall: DRALL },
    bereiche: drallBereich,
    muster: (u) => 0.5 - 0.5 * Math.cos(2 * Math.PI * u), knicke: 1, spalten: 12, flanke: 1.1,
    // Flanke: Tiefe · anzahl / (2 r) ≤ flanke; Kamm: Krümmung Tiefe / 2 · (anzahl / r)² ≤ 1 / (1,25 · WAND) – die Innenhaut ist die
    // Parallelfläche im Abstand WAND; wäre der Kamm enger gekrümmt, überschlüge sie sich
    tiefeMax: (r, c) => Math.min(1.1 * 2 * r / c.anzahl, 1.6 / K.WAND * (r / c.anzahl) ** 2) },
  { id: 'plissee', name: 'Plissee', satz: 'Scharfe Falten wie bei einem gefalteten Papierschirm.', familie: 'gefaltet',
    regler: { anzahl: { min: 12, max: 96, schritt: 1, std: 48, name: 'Falten' }, tiefe: { min: 1, max: 8, schritt: 0.5, std: 4, name: 'Tiefe' }, drall: DRALL },
    bereiche: drallBereich,
    muster: (u) => { const w = u - Math.floor(u); return w < 0.5 ? 2 * w : 2 - 2 * w; }, knicke: 2, spalten: 2, flanke: 1.6,
    tiefeMax: (r, c) => 1.6 * Math.PI * r / c.anzahl },   // Flanke: Tiefe · anzahl / (π r) ≤ flanke (Faltenwinkel am Grat ≥ ≈ 64°)
  // Lamellen: Sägezahn – drei Viertel der Teilung flach nach innen, ein Viertel steil zurück (von oben wie ein Lüfterrad)
  { id: 'lamellen', name: 'Lamellen', satz: 'Schräge Flügel rundum, wie ein Lüfterrad – mit Drall besonders lebendig.', familie: 'gefaltet',
    regler: { anzahl: { min: 10, max: 64, schritt: 1, std: 30, name: 'Lamellen' }, tiefe: { min: 1, max: 8, schritt: 0.5, std: 4.5, name: 'Tiefe' }, drall: { ...DRALL, std: 30 } },
    bereiche: drallBereich,
    muster: (u) => { const w = u - Math.floor(u); return w < 0.75 ? w / 0.75 : (1 - w) / 0.25; }, knicke: 4, spalten: 4, flanke: 2,
    // steile Flanke: Tiefe · anzahl / (0,25 · 2π r) ≤ flanke; unter ≈ 5 mm Teilung flacher (die Zähne wären sonst schmaler als die Wand)
    tiefeMax: (r, c) => { const p = 2 * Math.PI * r / c.anzahl; return Math.max(0, Math.min(0.5 * p, 1.2 * (p - 3))); } },
  // Düne: weiche Rippen, die über die Höhe hin- und herschwingen („dichte“ = Schwünge über die Höhe) und dabei im Wechsel
  // schlanker und breiter werden. Rundum nahtlos: Der Schwung verschiebt nur die Lage u, gleich für alle Rippen.
  { id: 'duene', name: 'Düne', satz: 'Weiche Wellen, die in sich schwingen – wie Sand, den der Wind geformt hat.', familie: 'gefaltet',
    regler: { anzahl: { min: 6, max: 40, schritt: 1, std: 18, name: 'Wellen' }, tiefe: { min: 1, max: 6, schritt: 0.5, std: 3.5, name: 'Tiefe' }, drall: DRALL,
      dichte: { min: 1, max: 4, schritt: 0.5, std: 2, name: 'Schwünge' } },
    bereiche: (c, r) => drallBereich(c, r, DUENE_DRALL), wandert: true,
    muster: (u, v, c, vWeit = 0) => {
      const k = c.dichte || 2, ph = 2 * Math.PI * k * (v - vWeit);
      // Ausschlag in Teilungen: höchstens 0,3 und so, dass die Rippe am weitesten Umfang nie flacher als ≈ 60° gegen die Waagrechte läuft
      const A = Math.min(0.3, DUENE_NEIGUNG * c.h * c.anzahl / (Math.PI * c.d * 2 * Math.PI * k));
      const w = 2 * Math.PI * (u + A * Math.sin(ph)), s = 0.5 + 0.5 * Math.cos(w + 0.28 * Math.cos(ph) * Math.sin(w));
      return 1 - s * Math.sqrt(s);   // Kämme (außen) schlanker als die Täler, wie Sandrippel
    }, knicke: 1, spalten: 14, flanke: 1.1,
    tiefeMax: (r, c) => Math.min(0.7 * 2 * r / c.anzahl, 0.45 / K.WAND * (r / c.anzahl) ** 2) },
  // Ringe: waagrechte Wellen über die Höhe („anzahl“ = Ringe). Das Muster hängt nur von der Höhe ab (hoehenprofil, Abschnitt 6):
  // Jede Welle wird so geformt, dass ihre Unterseite zusammen mit der Neigung der Grundform druckbar bleibt – auf steilen Strecken
  // wird aus der weichen Welle eine flache Schuppe statt gar keinem Muster.
  { id: 'ringe', name: 'Ringe', satz: 'Waagrechte Wellen wie gestapelte Reifen – ruhig und klar.', familie: 'gefaltet',
    regler: { anzahl: { min: 3, max: 40, schritt: 1, std: 12, name: 'Ringe' }, tiefe: { min: 1, max: 5, schritt: 0.5, std: 3, name: 'Tiefe' } },
    // kein Ring flacher als RING_MIN mm
    bereiche: (c, r) => { const max = klemme(Math.floor((c.h - RING_UNTEN - RING_OBEN) / RING_MIN), r.anzahl.min, r.anzahl.max); return { ...r, anzahl: { ...r.anzahl, max, std: Math.min(r.anzahl.std, max) } }; },
    muster: () => 0, knicke: 1, spalten: 1, flanke: 0, tiefeMax: () => 0, wandert: true, teilung: () => 24,
    hoehenprofil: (c, g, t, M) => {
      const h = g.h, dz = h / M, D = new Float64Array(M + 1), z1 = h - RING_OBEN, L = (z1 - RING_UNTEN) / c.anzahl;
      for (let i = 0; i <= M; i++) { const z = i * dz; D[i] = z <= RING_UNTEN || z >= z1 ? 0 : t * (0.5 - 0.5 * Math.cos(2 * Math.PI * (z - RING_UNTEN) / L)); }
      // Hüllkurve von unten: D darf je Höhe nur so schnell wachsen bzw. fallen, dass die Haut (R − D) höchstens RING_STEIGUNG geneigt ist
      for (let i = 1; i <= M; i++) D[i] = Math.min(D[i], D[i - 1] + Math.max(0, RING_STEIGUNG + (g.R(i * dz) - g.R((i - 1) * dz)) / dz) * dz);
      for (let i = M - 1; i >= 0; i--) D[i] = Math.min(D[i], D[i + 1] + Math.max(0, RING_STEIGUNG - (g.R((i + 1) * dz) - g.R(i * dz)) / dz) * dz);
      return D;
    } },
  // Facetten: eigener Aufbau (bau, Abschnitt 6: baueFacetten) – „anzahl“ Ecken, „dichte“ Lagen
  { id: 'facetten', name: 'Facetten', satz: 'Kantige Rauten wie geschliffen – jede Fläche fängt das Licht anders.', familie: 'gefaltet',
    regler: { anzahl: { min: 6, max: 24, schritt: 1, std: 10, name: 'Ecken' }, dichte: { min: 1, max: 8, schritt: 1, std: 4, name: 'Lagen' } },
    bereiche: (c, r) => facBereiche(c, r), einzug: (c) => facEinzug(c, { flanke: 0.8 }), bau: (c, o, q, f) => baueFacetten(c, o, q, f),
    muster: () => 0, knicke: 1, spalten: 1, flanke: 0.8, tiefeMax: () => 0, wandert: true },
  // Familie 'relief' (Abschnitt 6b): glatte Innenhaut, die Wandstärke zeichnet das Muster
  { id: 'waben', name: 'Waben', satz: 'Sechsecke mit dünner Wand – im Licht leuchtet jede Wabe für sich.', familie: 'relief',
    regler: { anzahl: { min: 8, max: 40, schritt: 1, std: 20, name: 'Waben rundum' }, tiefe: RELIEF_TIEFE },
    bereiche: (c, r) => reliefBereiche(c, r, 7.5, 1), einzug: () => REL_EINZUG, teilung: (c) => c.anzahl, masche: (c, r) => 2 * Math.PI * r / c.anzahl,
    feld: (c, T, a) => {
      const N = c.anzahl, RH = Math.sqrt(3) / 2, yOben = T.eta[T.M] * N / (2 * Math.PI), reihen = Math.max(1, Math.round(yOben / RH));
      const sy = reihen * RH / yOben * N / (2 * Math.PI), sx = N / (2 * Math.PI);   // der Rand liegt auf einer Reihenmitte
      return (theta, eta, r) => {
        const x = theta * sx, y = eta * sy, k0 = Math.floor(y / RH), P = 2 * Math.PI * r / N;
        let hd = 9;
        for (let k = k0; k <= k0 + 1; k++) {
          const v = k & 1 ? 0.5 : 0, dx = Math.abs(x - v - Math.round(x - v)), dy = Math.abs(y - k * RH);
          hd = Math.min(hd, Math.max(dx, 0.5 * dx + RH * dy));
        }
        const f = klemme(0.1 * P, 1.3, 2);
            return stegUm((0.5 - hd) * P, klemme(0.05 * P, 0.5, 1) + f / 2, Math.max(f, 1.1 * a));
      };
    } },
  { id: 'zellen', name: 'Zellen', satz: 'Unregelmäßige Zellen wie Schaum oder Blattadern – keine gleicht der anderen.', familie: 'relief',
    regler: { tiefe: RELIEF_TIEFE, dichte: { min: 1, max: 5, schritt: 1, std: 3, name: 'Dichte' } },
    einzug: () => REL_EINZUG, masche: (c) => ZELLEN_MASS[c.dichte - 1] || 17,
    feld: (c, T, a) => {
      const zelle = ZELLEN_MASS[c.dichte - 1] || 17, zufall = zufallAus(`${c.form}|${c.d}|${c.h}|${c.stufen}|${c.dichte}`), reihen = [], etaOben = T.eta[T.M];
      // Keime reihenweise: Abstand „zelle“ in mm rundum und nach oben, jeder Keim um bis zu ±0,35 Zellen verschoben
      for (let eta = T.eta[Math.round(2 / T.dz)], k = 0; ;) {
        while (k < T.M && T.eta[k] < eta) k++;
        const r = T.I[k] + 1, n = Math.max(6, Math.round(2 * Math.PI * r / zelle)), schritt = 0.866 * zelle / r, w = 2 * Math.PI / n, phase = zufall() * w;
        const th = new Float64Array(n), et = new Float64Array(n);
        for (let j = 0; j < n; j++) { th[j] = phase + (j + 0.5 + 0.7 * (zufall() - 0.5)) * w; et[j] = eta + 0.7 * (zufall() - 0.5) * schritt; }
        reihen.push({ eta, n, w, phase, th, et });
        if (eta > etaOben + schritt) break;
        eta += schritt;
      }
      const f = Math.max(1.5, 1.1 * a), PI2 = 2 * Math.PI, kx = new Float64Array(32), ky = new Float64Array(32), kd = new Float64Array(32);
      return (theta, eta, r) => {
        let lo = 0, hi = reihen.length - 1;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (reihen[m].eta <= eta) lo = m; else hi = m - 1; }
        let d1 = Infinity, x1 = 0, y1 = 0, nK = 0;
        for (let k = Math.max(0, lo - 2); k <= Math.min(reihen.length - 1, lo + 3); k++) {
          const R = reihen[k], j0 = Math.floor((theta - R.phase) / R.w);
          for (let e = -2; e <= 2; e++) {
            const j = ((j0 + e) % R.n + R.n) % R.n;
            let dx = R.th[j] - theta; dx -= PI2 * Math.round(dx / PI2);
            const dy = R.et[j] - eta, d = dx * dx + dy * dy;
            kx[nK] = dx; ky[nK] = dy; kd[nK++] = d;
            if (d < d1) { d1 = d; x1 = dx; y1 = dy; }
          }
        }
        // Abstand zum Zellrand: die nächste Mittelsenkrechte zwischen dem nächsten Keim und einem der anderen
        let e = Infinity;
        for (let k = 0; k < nK; k++) { if (kd[k] > d1) e = Math.min(e, (kd[k] - d1) / (2 * Math.hypot(kx[k] - x1, ky[k] - y1))); }
        return stegUm(e * r, 1.5, f);
      };
    } },
  { id: 'flechtwerk', name: 'Flechtwerk', satz: 'Gekreuzte Bänder, mal oben, mal unten – wie ein geflochtener Korb.', familie: 'relief',
    regler: { anzahl: { min: 8, max: 32, schritt: 2, std: 14, name: 'Bänder' }, tiefe: RELIEF_TIEFE, drall: { min: 30, max: 55, schritt: 5, std: 45, name: 'Neigung' } },
    bereiche: (c, r) => reliefBereiche(c, r, 10.5, 2), einzug: () => REL_EINZUG, teilung: (c) => c.anzahl,
    masche: (c, r) => 2 * Math.PI * r / c.anzahl * Math.cos(c.drall * GRAD),
    feld: (c, T, a) => {
      const N = c.anzahl, sx = N / (2 * Math.PI), tn = Math.tan(c.drall * GRAD), co = Math.cos(c.drall * GRAD), UNTEN = 0.3;
      return (theta, eta, r) => {
        const x = theta * sx, y = eta * sx * tn, u = x - y, v = x + y, i = Math.round(u), j = Math.round(v), ab = 2 * Math.PI * r / N * co;   // ab: Abstand der Bänder
        const f0 = klemme(0.12 * ab, 1.2, 1.8), B = 0.33 * ab - f0 / 2, f = Math.max(f0, 1.1 * a);   // B: halbe Bandbreite bis zur Mitte der Flanke
        const pA = stegUm(Math.abs(u - i) * ab, B, f), pB = stegUm(Math.abs(v - j) * ab, B, f);
        const hA = 0.5 + 0.5 * Math.cos(Math.PI * v) * (i & 1 ? -1 : 1), hB = 0.5 - 0.5 * Math.cos(Math.PI * u) * (j & 1 ? -1 : 1);
        return Math.max(pA * (UNTEN + (1 - UNTEN) * hA), pB * (UNTEN + (1 - UNTEN) * hB));
      };
    } },
  { id: 'netz', name: 'Netz', satz: 'Zwei gegenläufige Wendeln kreuzen sich zu einem Rautengitter – das Licht fällt als Netz in den Raum.', familie: 'durchbrochen',
    regler: { anzahl: { min: 10, max: 40, schritt: 2, std: 24, name: 'Stege' }, dichte: { min: 1, max: 5, schritt: 1, std: 3, name: 'Dichte' } },
    bereiche: (c, r) => netzBereiche(c, r), einzug: () => GIT_EINZUG, loecher: (c, g, zU, zO, f) => netzLoecher(c, g, zU, zO, f) },
  { id: 'sterne', name: 'Sterne', satz: 'Kleine Funken, zur Öffnung hin größer – wie ein Sternenhimmel an Wand und Decke.', familie: 'durchbrochen',
    regler: { anzahl: { min: 16, max: 72, schritt: 2, std: 36, name: 'Sterne' }, dichte: { min: 1, max: 5, schritt: 1, std: 3, name: 'Größe' } },
    bereiche: (c, r) => sternBereiche(c, r), einzug: () => GIT_EINZUG, loecher: (c, g, zU, zO, f) => sternLoecher(c, g, zU, zO, f) },
  { id: 'schlitze', name: 'Schlitze', satz: 'Lange, schmale Schlitze mit spitzem Dach – das Licht fällt in Streifen in den Raum.', familie: 'durchbrochen',
    regler: { anzahl: { min: 12, max: 60, schritt: 2, std: 28, name: 'Schlitze' }, drall: { min: -25, max: 25, schritt: 5, std: 0, name: 'Neigung' }, dichte: { min: 1, max: 3, schritt: 1, std: 2, name: 'Reihen' } },
    bereiche: (c, r) => schlitzBereiche(c, r), einzug: () => GIT_EINZUG, loecher: (c, g, zU, zO, f) => schlitzLoecher(c, g, zU, zO, f) },
].map((o) => Object.freeze({ ...o, regler: Object.freeze(Object.fromEntries(Object.entries(o.regler).map(([k, v]) => [k, Object.freeze({ ...v })]))) })));
const OBERFLAECHE = new Map(OBERFLAECHEN.map((o) => [o.id, o]));
const REGLER = ['anzahl', 'tiefe', 'drall', 'dichte'];                       // feste Reihenfolge in cfg und Kodierung
const REGLER_KUERZEL = { anzahl: 'a', tiefe: 't', drall: 'd', dichte: 'q' };

// Facetten: Lagen höchstens so viele, dass jede mindestens FAC_LAGE_MIN hoch ist; Ecken mindestens so viele, dass wenigstens die
// kleinste Lagenzahl druckbar ist (wenige Ecken = großer Stich = steile Facetten). Ablage je Form und Größe.
const facSpeicher = new Map();
// Relief: „anzahl“ höchstens so groß, dass die Masche an der engsten Stelle über dem Fuß noch „kleinste“ mm misst
const relSpeicher = new Map();
function reliefBereiche(c, r, kleinste, schritt) {
  const schluessel = `${c.form}|${c.d}|${c.h}|${c.stufen}`;
  let rMin = relSpeicher.get(schluessel);
  if (rMin === undefined) {
    const g = grundprofil(c, REL_EINZUG);
    rMin = Infinity;
    for (let z = K.FUSS_GLATT; z <= g.h; z += 2) rMin = Math.min(rMin, g.R(z) - 2);
    if (relSpeicher.size > 60) relSpeicher.delete(relSpeicher.keys().next().value);
    relSpeicher.set(schluessel, rMin);
  }
  if (!r.anzahl) return r;
  const max = klemme(Math.floor(2 * Math.PI * rMin / kleinste / schritt) * schritt, r.anzahl.min, r.anzahl.max);
  return { ...r, anzahl: { ...r.anzahl, max, std: Math.min(r.anzahl.std, max) } };
}
function facBereiche(c, r) {
  const schluessel = `${c.form}|${c.d}|${c.h}|${c.stufen}`;
  let b = facSpeicher.get(schluessel);
  if (!b) {
    const o = OBERFLAECHE.get('facetten');
    let min = r.anzahl.min;
    let lmin = 1;
    for (; min <= r.anzahl.max; min++) { const cc = { ...c, anzahl: min }, g = grundprofil(cc, facEinzug(cc, o)); lmin = facLagenMin(g); if (min === r.anzahl.max || facWahl(g, min, 1).ok) break; }
    b = { min, lmin, lagen: klemme(Math.floor((c.h - FAC_FUSS) / FAC_LAGE_MIN), lmin, r.dichte.max) };
    if (facSpeicher.size > 60) facSpeicher.delete(facSpeicher.keys().next().value);
    facSpeicher.set(schluessel, b);
  }
  return { ...r, anzahl: { ...r.anzahl, min: b.min, std: Math.max(r.anzahl.std, b.min) }, dichte: { ...r.dichte, min: b.lmin, max: b.lagen, std: klemme(r.dichte.std, b.lmin, b.lagen) } };
}

// So viel braucht die Oberfläche von der Außenkontur R(z) nach innen – der „einzug“ für grundprofil.
export function einzugVon(cfg) {
  const o = OBERFLAECHE.get(cfg && cfg.oberflaeche) || OBERFLAECHEN[0];
  if (typeof o.einzug === 'function') return o.einzug(cfg);
  if (o.familie === 'durchbrochen') return GIT_EINZUG;
  return wandRadial(o) + (o.regler.tiefe ? zahl(cfg.tiefe, o.regler.tiefe.std) : 0);
}
// Radialer Platz einer WAND starken Wand im ungünstigsten Fall: Die Haut ist in z höchstens 45° geneigt (auf die Flanke bezogen)
// und rundum höchstens „flanke“ steil → Wand / cos … = WAND · √(2 · (1 + flanke²)).
function wandRadial(o) {
  return K.WAND * Math.sqrt(2 * (1 + (o.flanke || 0) ** 2));
}

// ---------------------------------------------------------------------------
// 5. cfg = { form, d, h, stufen?, oberflaeche, anzahl?, tiefe?, drall?, dichte?, farbe }
//    farbe ist die Farb-ID des Shops; die Geometrie ignoriert sie, die Kodierung nimmt sie mit.
// ---------------------------------------------------------------------------
const FARBE_STD = 'elfenbein';
const FARBE_MUSTER = /^[a-z0-9-]{1,24}$/;
const STANDARD = Object.freeze({ form: 'kuppel', d: 220, h: 160, oberflaeche: 'plissee', anzahl: 48, tiefe: 4, drall: 0, farbe: FARBE_STD });

// cfg der Startansicht (jedes Mal ein neues Objekt)
export function standard() {
  return normalisiere(STANDARD);
}

const aufRaster = (x, b) => { // klemmt in { min, max } und rastet auf schritt (ab min); ohne Rundungsreste
  const s = b.schritt || 1, v = b.min + Math.round((klemme(x, b.min, b.max) - b.min) / s) * s;
  return Math.round(klemme(v, b.min, b.max) * 1000) / 1000;
};
// kleinste und größte Höhe einer Form beim Durchmesser d (Verhältnis hd, im Raster nach innen gerundet)
const hMin = (form, d) => (form.hd && form.hd.min ? klemme(Math.ceil(form.hd.min * d / K.RASTER - 1e-9) * K.RASTER, form.h.min, form.h.max) : form.h.min);
const hMax = (form, d) => Math.max(hMin(form, d), form.hd && form.hd.max ? klemme(Math.floor(form.hd.max * d / K.RASTER + 1e-9) * K.RASTER, form.h.min, form.h.max) : form.h.max);
// größte Stufenzahl einer Form bei der Höhe h
const stufenMax = (form, h) => (form.stufen.hoehe ? klemme(Math.floor(h / form.stufen.hoehe + 1e-9), form.stufen.min, form.stufen.max) : form.stufen.max);

function bereicheVon(form, ofl, cfg) {
  let regler = {};
  for (const k of REGLER) if (ofl.regler[k]) regler[k] = { ...ofl.regler[k] };
  if (typeof ofl.bereiche === 'function') regler = ofl.bereiche(cfg, regler) || regler;
  const aus = { d: { min: form.d.min, max: form.d.max, schritt: K.RASTER }, h: { min: hMin(form, cfg.d), max: hMax(form, cfg.d), schritt: K.RASTER } };
  if (form.stufen) aus.stufen = { min: form.stufen.min, max: stufenMax(form, cfg.h), schritt: 1 };
  aus.regler = regler;
  return aus;
}

// → gültige cfg: unbekannte Kennungen → Standard, Größen ins Raster und in die Bereiche der Form, Regler in die Bereiche der
// Oberfläche; Felder, die Form oder Oberfläche nicht kennen, fallen weg. Idempotent, wirft nie.
export function normalisiere(cfg) {
  try {
    const c = cfg && typeof cfg === 'object' ? cfg : {};
    const form = FORM.get(c.form) || FORM.get(STANDARD.form);
    const ofl = OBERFLAECHE.get(c.oberflaeche) || OBERFLAECHE.get(STANDARD.oberflaeche);
    const aus = { form: form.id };
    aus.d = aufRaster(zahl(c.d, form.d.std), { ...form.d, schritt: K.RASTER });
    aus.h = aufRaster(zahl(c.h, form.h.std), { min: hMin(form, aus.d), max: hMax(form, aus.d), schritt: K.RASTER });
    if (form.stufen) aus.stufen = aufRaster(zahl(c.stufen, form.stufen.std), { min: form.stufen.min, max: stufenMax(form, aus.h), schritt: 1 });
    aus.oberflaeche = ofl.id;
    const b = bereicheVon(form, ofl, aus).regler; // hängt höchstens von Form und Größe ab
    for (const k of REGLER) if (b[k]) aus[k] = aufRaster(zahl(c[k], b[k].std), b[k]);
    aus.farbe = typeof c.farbe === 'string' && FARBE_MUSTER.test(c.farbe) ? c.farbe : FARBE_STD;
    return aus;
  } catch {
    return { ...STANDARD };
  }
}

// → { d: {min,max,schritt}, h: {…}, stufen?: {…}, regler: { anzahl?: {min,max,schritt,std,name}, … } } für die Regler bei DIESER cfg.
// h.min hängt bei manchen Formen von d ab (FORMEN[i].hd), stufen.max bei „stufen“ von h – nach jeder Änderung der Größe neu abfragen.
export function bereiche(cfg) {
  const c = normalisiere(cfg);
  return bereicheVon(FORM.get(c.form), OBERFLAECHE.get(c.oberflaeche), c);
}

// → [{ z, r }] Außenkontur des Schirms in Drucklage (z = 0 Fassung, z = h Lichtöffnung), n Abschnitte.
// Für Kachel-Silhouetten und Maßskizze; hängend zeichnet man z nach unten. Wie gebaut: Begrenzt eine gefaltete Oberfläche die
// Tiefe, gilt die Kontur der wirksamen Tiefe (Plan aus der Ablage von faltWand, kein Netzaufbau).
export function profil(cfg, n = 96) {
  const c = normalisiere(cfg), g = wirksamesProfil(c), m = klemme(Math.round(zahl(n, 96)), 2, 2000), aus = [];
  for (let i = 0; i <= m; i++) { const z = g.h * i / m; aus.push({ z, r: g.R(z) }); }
  return aus;
}

function wirksamesProfil(c) {
  const o = OBERFLAECHE.get(c.oberflaeche);
  try { if (o.familie === 'gefaltet' && !o.bau && o.regler.tiefe) return faltWand(c, o).g; } catch { /* dann die Kontur der gewünschten Tiefe */ }
  return grundprofil(c, einzugVon(c));
}

// Kodierung für die Adresse (?s=…): Teile mit Punkt getrennt, nur [a-z0-9.-]
//   form . DxH [. s<stufen>] . oberflaeche [. a<anzahl>] [. t<tiefe>] [. d<drall>] [. q<dichte>] . farbe
//   z. B. „kuppel.220x140.plissee.a48.t4.d0.elfenbein“ · Dezimalstellen mit „k“ für das Komma (t4k5 = 4,5 mm), Minus als „-“ (d-45)
const KODE_MAX = 120;
const zahlText = (x) => String(Math.round(x * 100) / 100).replace('.', 'k');
export function kodiere(cfg) {
  const c = normalisiere(cfg), teile = [c.form, `${c.d}x${c.h}`];
  if (c.stufen !== undefined) teile.push(`s${c.stufen}`);
  teile.push(c.oberflaeche);
  for (const k of REGLER) if (c[k] !== undefined) teile.push(REGLER_KUERZEL[k] + zahlText(c[k]));
  teile.push(c.farbe);
  return teile.join('.');
}

// → normalisierte cfg oder null (bei allem, was keine Schirm-Kodierung ist); wirft nie.
// Zahlen außerhalb der Bereiche werden geklemmt, fehlende Regler bekommen ihren Standardwert.
export function dekodiere(text) {
  try {
    if (typeof text !== 'string' || text.length < 5 || text.length > KODE_MAX || !/^[a-z0-9.-]+$/.test(text)) return null;
    const teile = text.split('.');
    if (teile.length < 4 || teile.length > 9 || teile.some((x) => x === '')) return null;
    const form = FORM.get(teile[0]), mass = /^(\d{2,3})x(\d{2,3})$/.exec(teile[1]);
    if (!form || !mass) return null;
    const roh = { form: form.id, d: Number(mass[1]), h: Number(mass[2]) };
    let i = 2;
    const st = /^s(\d)$/.exec(teile[i]);
    if (st) { if (!form.stufen) return null; roh.stufen = Number(st[1]); i++; }
    const ofl = OBERFLAECHE.get(teile[i++]);
    if (!ofl) return null;
    roh.oberflaeche = ofl.id;
    for (; i < teile.length - 1; i++) {
      const m = /^([atdq])(-?\d{1,3}(?:k\d{1,2})?)$/.exec(teile[i]);
      const k = m && REGLER.find((x) => REGLER_KUERZEL[x] === m[1]);
      if (!k || !ofl.regler[k] || roh[k] !== undefined) return null;
      roh[k] = Number(m[2].replace('k', '.'));
    }
    if (i !== teile.length - 1 || !FARBE_MUSTER.test(teile[i])) return null;
    roh.farbe = teile[i];
    return normalisiere(roh);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 6. Wand. Die FAMILIE der Oberfläche wählt den Aufbau (WANDBAU), die Oberfläche selbst liefert nur Funktionen (Abschnitt 4).
//    Familie 'gefaltet': Außenhaut r_a(θ, z) = R(z) + zugabe − Tiefe(z) · [ziel · (1 − B(z)) + muster(u, v) · B(z)]
//      Tiefe(z)  = min(wirksame Tiefe, tiefeMax beim Radius R(z))
//      B(z)      Blende 0 … 1: am Fuß (bis RING_DICKE + 1 mm glatt, dann weich bis ≈ FUSS_GLATT) und am Rand (oberste ≈ RAND_GLATT mm)
//                läuft das Muster in einen sauberen Kreis aus. Der Kreis liegt nicht ganz außen, sondern beim Anteil „ziel“ der
//                Tiefe – so gewählt, dass Grate und Täler gleich steil zu ihm hinlaufen (sonst hinge eine der beiden Seiten über).
//      zugabe    gleicht aus, was die Blende am weitesten Radius wegnimmt: der größte Außendurchmesser ist genau d.
//      u         = anzahl · (θ − drall · z / H) / 2π – Lage in der Wiederholung; die Gitterspalten laufen mit dem Drall mit.
//    Die Innenhaut liegt auf demselben Gitter, senkrecht zur Fläche gemessen WAND entfernt (siehe hautPunkt); an den Graten von
//    Plissee und Lamellen rückt entwirre() Flankenpunkte zurecht, die sonst auf oder hinter der Gehrung landeten. Fuß und Rand
//    schließen je ein Ringband – die Wand ist EIN geschlossener, orientierter Körper.
// ---------------------------------------------------------------------------
const ZIEL_STEIGUNG = Math.tan(K.UEBERHANG_ZIEL * GRAD);

// Plan der gefalteten Wand zur Tiefe t: → { ra(θ, z), tiefeBei(z), tiefeMax, … }. Billig (ein Durchgang über das Profil).
// Kantenregel (faltWand): dehnung ≥ 1 macht die Blende am Fuß länger – dort laufen die Grate ein und wandern dabei schnell nach
// außen; drehung ≤ 1 mindert den Drall – ein Grat, der als Wendel über eine schräge Wand läuft, hängt mit √(R'² + (τ · R)²) über.
function faltPlan(c, o, g, t, dehnung = 1, drehung = 1) {
  if (o.hoehenprofil) return hoehenPlan(c, o, g, t);
  const h = g.h, anzahl = c.anzahl || 1, tau = (c.drall || 0) * GRAD / h * drehung, proU = anzahl / (2 * Math.PI);
  const tiefeBei = (z) => (t > 0 ? Math.max(0, Math.min(t, o.tiefeMax(g.R(z), c))) : 0);
  // Blenden: Länge wächst mit der Tiefe (sonst würde der Auslauf steiler als druckbar)
  const zf = K.RING_DICKE + 1, lf = Math.max(K.FUSS_GLATT - zf, 1.1 * tiefeBei(K.FUSS_GLATT)) * dehnung, lr = Math.max(K.RAND_GLATT, 1.1 * tiefeBei(h - K.RAND_GLATT));
  const sf = (g.R(zf + lf) - g.R(zf)) / lf, sr = (g.R(h) - g.R(h - lr)) / lr;          // mittlere Steigung der Grundform in den Blenden
  const zielF = klemme((ZIEL_STEIGUNG - sf) / (2 * ZIEL_STEIGUNG), 0, 1), zielR = klemme((ZIEL_STEIGUNG + sr) / (2 * ZIEL_STEIGUNG), 0, 1);
  const mitte = 0.5 * (zf + lf + h - lr);
  const blende = (z) => (z < mitte ? weich((z - zf) / lf) : weich((h - z) / lr));
  // Zugabe: größter Radius der Grate (muster = 0) gegenüber d / 2
  const grat = (z) => g.R(z) - tiefeBei(z) * (z < mitte ? zielF : zielR) * (1 - blende(z));
  let rMax = 0, zBei = 0;
  for (let i = 0; i <= g.n; i++) { const r = grat(i * g.dz); if (r > rMax) { rMax = r; zBei = i * g.dz; } }
  for (let k = -32, z0 = zBei; k <= 32; k++) { const z = klemme(z0 + k * g.dz / 32, 0, h), r = grat(z); if (r > rMax) { rMax = r; zBei = z; } }   // zwischen den Stützstellen nachsehen
  const zugabe = t > 0 ? Math.max(0, g.d / 2 - rMax) : 0;
  let tMax = 0;
  for (let i = 0; i <= g.n; i++) tMax = Math.max(tMax, tiefeBei(i * g.dz));
  // r_a(θ, z) = sockel(z) − hub(z) · muster: beide Teile hängen nur von z ab (aus[e] = Sockel, aus[e + 1] = Hub)
  const teile = (z, aus, e) => {
    const a = tiefeBei(z), b = a > 0 ? blende(z) : 0;
    aus[e] = g.R(z) + zugabe - a * (z < mitte ? zielF : zielR) * (1 - b); aus[e + 1] = a * b;
  };
  const vWeit = zBei / h;   // viertes Argument: Höhe der weitesten Stelle – Muster, die über die Höhe wandern, legen dort einen Grat auf eine Gitterspalte
  const musterBei = (theta, z) => o.muster((theta - tau * z) * proU, z / h, c, vWeit);
  const zwei = [0, 0];
  const ra = (theta, z) => { teile(z, zwei, 0); return zwei[1] > 0 ? zwei[0] - zwei[1] * musterBei(theta, z) : zwei[0]; };
  return { t, ra, teile, musterBei, tiefeBei, tiefeMax: tMax, zugabe, zWeit: zBei, tau, anzahl, zf, lf, lr, zielF, zielR, periode: 2 * Math.PI / anzahl, wandert: !!o.wandert, drehung };
}

// Plan für Muster, die nur von der Höhe abhängen (o.hoehenprofil): Das ganze Muster steckt im Sockel, der Hub ist 0 – die Wand ist
// eine Drehfläche, die Innenhaut entsteht wie bei Kanten der Grundform über das Fenster in z (hautPunkt). Felder wie faltPlan.
function hoehenPlan(c, o, g, t) {
  const h = g.h, M = 4 * g.n, dz = h / M, D = t > 0 ? o.hoehenprofil(c, g, t, M) : new Float64Array(M + 1);
  let tMax = 0, rMax = 0, zBei = 0;
  for (let i = 0; i <= M; i++) { if (D[i] > tMax) tMax = D[i]; const r = g.R(i * dz) - D[i]; if (r > rMax) { rMax = r; zBei = i * dz; } }
  const zugabe = t > 0 ? Math.max(0, g.d / 2 - rMax) : 0;
  const tiefeBei = (z) => { const x = klemme(z / dz, 0, M), i = Math.min(M - 1, Math.floor(x)); return D[i] + (D[i + 1] - D[i]) * (x - i); };
  const teile = (z, aus, e) => { aus[e] = g.R(z) + zugabe - tiefeBei(z); aus[e + 1] = 0; };
  const ra = (theta, z) => g.R(z) + zugabe - tiefeBei(z), anzahl = o.teilung ? o.teilung(c) : 1;
  return { t, ra, teile, musterBei: () => 0, tiefeBei, tiefeMax: tMax, zugabe, zWeit: zBei, tau: 0, anzahl, zf: K.RING_DICKE + 1, lf: 1, lr: 1, zielF: 0, zielR: 0,
    periode: 2 * Math.PI / anzahl, wandert: true };
}

// Innenhaut. Sie liegt auf demselben Gitter wie die Außenhaut, Zeile für Zeile in DERSELBEN Höhe, und ist die Fläche, die von
// der Außenhaut überall mindestens WAND entfernt ist (Parallelfläche) – gemessen an den DREIECKEN, die gedruckt werden, nicht an
// der gedachten glatten Fläche (sonst wäre die Wand bei wenigen Spalten je Falte um den Sehnenfehler zu dünn). Je Punkt:
//   rundum   Zur Nachbarspalte links und rechts läuft die Haut als Sehne (Neigung gm, gp = Δr / Bogenlänge). Die um das nötige
//            Maß nach innen verschobene Sehne heißt x = g · s + c (s Bogenlänge rundum, x radial, c < 0). Der Innenpunkt sitzt im
//            Schnitt beider Geraden (GEHRUNG: beide Flanken sind WAND stark), bei gerader Haut am Fußpunkt des Lots.
//   in z     c ist nicht einfach −WAND · √(1 + g²): Auch die Haut ein Stück höher und tiefer muss WAND entfernt bleiben. Ein
//            FENSTER von Höhen z + o (|o| < WAND) wird abgefragt, jede verlangt c ≤ r(z + o) − r(z) − √(1 + g²) · √(WAND² − o²).
//            Das kleinste c gilt. Bei gerader Wand ergibt das genau die schräg gemessene Wandstärke, an Kanten der Grundform
//            (Stufen, Stapel) eine Rundung bzw. Gehrung, im Auslauf der Falten eine Innenhaut, die nicht steiler überhängt als
//            die Außenhaut – ohne dass Zeilen der Innenhaut einander überholen können. Wo die Haut in z hohl ist (Taille, Tal
//            einer Falte im Auslauf), gilt stattdessen die verschobene Tangentialebene mit der steileren der beiden Steigungen
//            über und unter der Zeile (Gehrung statt Rundung): Wenige Zeilen schnitten die Rundung sonst ab, die Wand würde dünn.
const FENSTER = [0, -0.95, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 0.95].map((o) => [o * K.WAND, K.WAND * Math.sqrt(1 - o * o)]);
const NAH_UNTEN = 4 * 4, NAH_OBEN = 4 * 5;   // die beiden Fensterhöhen direkt unter und über der Zeile
// Tafel einer Zeile: je Fensterhöhe [z, fehlendes Stück (−1 = außerhalb der Wand), Sockel, Hub]
// dahinter die beiden Nachbarzeilen des Gitters (z − dz, z + dz), gleich aufgebaut
const TAFEL = 4 * (FENSTER.length + 2);
function zeilenTafel(plan, z, h, T, dzUnten, dzOben) {
  for (let k = 0; k < FENSTER.length + 2; k++) {
    const zz = z + (k < FENSTER.length ? FENSTER[k][0] : k === FENSTER.length ? -dzUnten : dzOben), e = 4 * k;
    T[e] = zz; T[e + 1] = zz < -1e-9 || zz > h + 1e-9 ? -1 : k < FENSTER.length ? FENSTER[k][1] : 0;
    if (T[e + 1] >= 0) plan.teile(zz, T, e + 2);
  }
}
// Punkt zur Tafel T beim Winkel θ: aus[0] = r außen, aus[1] = s, aus[2] = x (Innenpunkt = Außenpunkt + s rundum + x radial)
// dTheta = Winkelabstand der Gitterspalten
function hautPunkt(plan, T, theta, dTheta, aus) {
  const W = K.WAND;
  let r = 0, gp = 0, gm = 0, sp = 0, sm = 0, cp = 0, cm = 0, qq = 0, qp = 0, qm = 0;
  for (let e = 0; e < 4 * FENSTER.length; e += 4) {
    const w = T[e + 1], hub = T[e + 3];
    if (w < 0) continue;
    let r2 = T[e + 2], g2p = 0, g2m = 0;
    if (hub > 0) {
      const m = plan.musterBei(theta, T[e]);
      r2 -= hub * m;
      g2p = -hub * (plan.musterBei(theta + dTheta, T[e]) - m) / (dTheta * r2); g2m = -hub * (m - plan.musterBei(theta - dTheta, T[e])) / (dTheta * r2);
    }
    const n2p = Math.sqrt(1 + g2p * g2p), n2m = Math.sqrt(1 + g2m * g2m);
    if (e === 0) { r = r2; gp = g2p; gm = g2m; sp = W * gp / n2p; sm = W * gm / n2m; cp = -W * n2p; cm = -W * n2m; continue; }
    const kp = r2 - r + (g2p - gp) * sp - n2p * w, km = r2 - r + (g2m - gm) * sm - n2m * w;
    if (kp < cp) cp = kp;
    if (km < cm) cm = km;
    if (e === NAH_UNTEN || e === NAH_OBEN) { const q = (r2 - r) / FENSTER[e / 4][0]; if (q * q > qq) qq = q * q; }   // Steigung in z, je Seite
  }
  // Ebene statt Kugel, wo das tiefer liegt (die Haut in z hohl ist): Dort schnitten grobe Zeilen sonst die Rundung der Innenhaut ab
  // … und die Ebenen der DREIECKE: aufgespannt von der Sehne zur Nachbarspalte (gp, gm) und der zur Nachbarzeile derselben Spalte
  for (let e = 4 * FENSTER.length; e < TAFEL; e += 4) {
    if (T[e + 1] < 0) continue;
    const o = T[e] - T[0], hub = T[e + 3], rho = (T[e + 2] - (hub > 0 ? hub * plan.musterBei(theta + plan.tau * o, T[e]) : 0) - r) / o, quer = r * plan.tau;
    qp = Math.max(qp, (rho - gp * quer) ** 2); qm = Math.max(qm, (rho - gm * quer) ** 2);
  }
  const ep = -W * Math.sqrt(1 + gp * gp + Math.max(qq, qp)), em = -W * Math.sqrt(1 + gm * gm + Math.max(qq, qm));
  if (ep < cp) cp = ep;
  if (em < cm) cm = em;
  aus[0] = r;
  if (Math.abs(gp - gm) > 1e-6) {
    // Muster, die über die Höhe wandern: An fast geraden Stellen (gp ≈ gm) können cp und cm trotzdem verschieden sein (Ebenen zur
    // Nachbarzeile) – die Gehrung spränge dann seitlich weg. Dort zählt nur ein echter Knick; x bleibt hinter BEIDEN Geraden.
    const sMax = plan.wandert ? W * Math.min(1, 0.5 * Math.abs(gp - gm)) : W, s = klemme((cm - cp) / (gp - gm), -sMax, sMax);
    aus[1] = s; aus[2] = Math.min(gp * s + cp, gm * s + cm);
  } else {
    const g = 0.5 * (gp + gm), c = 0.5 * (cp + cm);
    aus[1] = -g * c / (1 + g * g); aus[2] = c / (1 + g * g);
  }
}

// Höhen der Gitterzeilen: gleichmäßig, solange „zeilen“ Zeilen für den Abstand „zeile“ reichen. Sonst (hohe Schirme mit vielen
// Spalten) bekommen die Zonen, in denen das Muster ausläuft (Fuß, Rand), zuerst ihre feinen Zeilen, die Mitte den Rest.
function faltZeilen(plan, h, zeilen, zeile) {
  const zs = new Float64Array(zeilen + 1);
  const zA = Math.min(h / 3, plan.zf + plan.lf + 1), zB = Math.max(2 * h / 3, h - plan.lr - 1);
  const nA = Math.ceil(zA / zeile), nB = Math.ceil((h - zB) / zeile), nM = zeilen - nA - nB;
  const gleich = plan.tiefeMax <= 0 || h / zeilen <= zeile * 1.05 || nA + nB > zeilen / 2;
  for (let i = 0; i <= zeilen; i++) zs[i] = gleich ? h * i / zeilen : i <= nA ? zA * i / nA : i <= nA + nM ? zA + (zB - zA) * (i - nA) / nM : zB + (h - zB) * (i - nA - nM) / nB;
  zs[zeilen] = h;
  // die Zeile, die der weitesten Stelle am nächsten liegt, genau dorthin: der größte Durchmesser des Netzes ist dann d, nicht knapp darunter
  let nah = 1;
  for (let i = 2; i < zeilen; i++) if (Math.abs(zs[i] - plan.zWeit) < Math.abs(zs[nah] - plan.zWeit)) nah = i;
  if (plan.zWeit > zs[nah - 1] + 0.05 && plan.zWeit < zs[nah + 1] - 0.05) zs[nah] = plan.zWeit;
  return zs;
}

// Innenhaut einer Zeile entwirren. Auf einer geraden Flanke (Plissee, Lamellen) sitzt der Innenpunkt am Fußpunkt des Lots – zum
// Grat hin versetzt. Liegt eine Spalte näher am Grat als dieser Versatz (feines Drucknetz, viele Falten, dazu Drall im Auslauf
// am Fuß), landet ihr Innenpunkt dicht an der Gehrung des Grats oder HINTER ihr: Die Innenhaut bekäme dort einen hauchdünnen
// Steg oder überschlüge sich (umgedrehte Dreiecke, Wandstärke null). Ein solcher Punkt rückt auf SEINER verschobenen Flanke
// (quer zum Lot, also weiter genau WAND von der Außenflanke entfernt) so weit von seinem Nachbarn weg, bis beide entlang der
// Flanke wieder ENTWIRR_ANTEIL des Spaltenabstands trennt; die Wand wird dabei nirgends dünner. Zwei Läufe: aufwärts bleibt der
// linke Punkt eines Paares stehen, abwärts der rechte – so schieben sich auch mehrere Flankenpunkte hintereinander zurecht.
// Es rücken nur Punkte auf geraden Stücken (keine Knicke, keine runden Muster: deren Innenpunkte sind Gehrungen).
// a, b: Zeiger auf den ersten Punkt der Zeile (außen, innen); rundum = die Zeile schließt sich zum Kreis (sonst ein Streifen)
const ENTWIRR_ANTEIL = 0.3;   // mit der Druckprüfung abgestimmt (Zufallsläufe); kleiner ließe an steilen Graten wieder dünne Stege stehen
function entwirre(pos, a, b, spalten, rundum) {
  const paare = rundum ? spalten : spalten - 1, per = paare;
  const ra = (j) => { const q = 3 * (a + ((j % per) + per) % per); return Math.hypot(pos[q], pos[q + 1]); };
  const knick = (j) => Math.abs(ra(j - 1) - 2 * ra(j) + ra(j + 1));
  for (let lauf = 0; lauf < 2; lauf++) {
    for (let k = 0; k < paare; k++) {
      const j = lauf ? paare - 1 - k : k, j1 = j + 1 === spalten ? 0 : j + 1, fest = lauf ? j1 : j, rueckt = lauf ? j : j1;
      const m = 3 * (b + fest), f = 3 * (b + rueckt), A = 3 * (a + rueckt), B = 3 * (a + fest);
      // Richtung der Flanke am rückenden Punkt: quer zum Lot (Innenpunkt − Außenpunkt), vom festen Punkt weg
      let dx = pos[f + 1] - pos[A + 1], dy = pos[A] - pos[f];
      const l = Math.hypot(dx, dy);
      if (l < 1e-9) continue;
      if ((dx * -pos[f + 1] + dy * pos[f] < 0) !== (lauf === 1)) { dx = -dx; dy = -dy; }
      dx /= l; dy /= l;
      const weit = (pos[f] - pos[m]) * dx + (pos[f + 1] - pos[m + 1]) * dy, soll = ENTWIRR_ANTEIL * Math.hypot(pos[A] - pos[B], pos[A + 1] - pos[B + 1]);
      if (weit >= soll || knick(rueckt) > 1e-9 + 0.05 * knick(fest)) continue;
      pos[f] += (soll - weit) * dx; pos[f + 1] += (soll - weit) * dy;
    }
  }
}

// Punkte eines Ausschnitts der gefalteten Wand: Zeilen in den Höhen zs (0 … h), „spalten“ Spalten im Winkelabstand „schritt“, die
// erste bei −vor · schritt (der Drall verschiebt jede Zeile). Schreibt Außen- und Innenpunkt je Gitterpunkt nach pos (xyz) ab den
// Punktnummern aussen bzw. innen. Die fertige Wand und die Prüfung des Plans (planUeberhang) bauen beide hiermit;
// jede Zeile mit Muster läuft zum Schluss durch entwirre().
function faltPunkte(plan, zs, spalten, schritt, pos, aussen, innen, vor = 0) {
  const T = new Float64Array(TAFEL), w = [0, 0, 0], zeilen = zs.length - 1, h = zs[zeilen], rundum = Math.abs(spalten * schritt - 2 * Math.PI) < 1e-9;
  for (let i = 0, p = 0; i <= zeilen; i++) {
    const z = zs[i], dreh = plan.tau * z;
    zeilenTafel(plan, z, h, T, i > 0 ? z - zs[i - 1] : 1, i < zeilen ? zs[i + 1] - z : 1);
    for (let j = 0; j < spalten; j++, p++) {
      const th = (j - vor) * schritt + dreh;
      hautPunkt(plan, T, th, schritt, w);
      const r = w[0], ri = r + w[2], thi = th + w[1] / r, a = 3 * (aussen + p), b = 3 * (innen + p);
      pos[a] = r * Math.cos(th); pos[a + 1] = r * Math.sin(th); pos[a + 2] = z;
      pos[b] = ri * Math.cos(thi); pos[b + 1] = ri * Math.sin(thi); pos[b + 2] = z;
    }
    if (plan.tiefeMax > 0) entwirre(pos, aussen + p - spalten, innen + p - spalten, spalten, rundum);
  }
}

// größter Überhang (Sinus) des Plans: EINE Wiederholung des Musters als kleines Netz, aufgebaut wie die fertige Wand (gleiche
// Punkte, gleiche Dreiecke, Spalten wie im Drucknetz, Zeilen alle ≈ 1 mm) – gemessen wird also, was später wirklich gedruckt
// wird, samt der Innenhaut und der verwundenen Flanken im Auslauf am Fuß und am Rand.
function planUeberhang(plan, g, je) {
  const zeilen = Math.max(60, Math.ceil(g.h / 1.0)), stellen = plan.tiefeMax > 0 ? je : 1, breite = stellen + 1, innen = breite * (zeilen + 1);
  const P = new Float64Array(6 * innen), zs = new Float64Array(zeilen + 1);
  for (let i = 0; i <= zeilen; i++) zs[i] = g.h * i / zeilen;
  faltPunkte(plan, zs, breite, plan.periode / stellen, P, 0, innen);
  let schlimm = 0;
  const pruefe = (a, b, c) => {   // Dreieck a, b, c (Zeiger in P): Sinus des Überhangs, wenn es nach unten zeigt
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nz = ux * vy - uy * vx;
    if (nz >= 0) return;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, sinus = -nz / Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (sinus > schlimm) schlimm = sinus;
  };
  for (let i = 0; i < zeilen; i++) {
    for (let k = 0; k < stellen; k++) {
      const a = 3 * (i * breite + k), b = a + 3, cc = a + 3 * breite, d = cc + 3, v = 3 * innen;
      pruefe(a, b, d); pruefe(a, d, cc); pruefe(v + a, v + d, v + b); pruefe(v + a, v + cc, v + d);
    }
  }
  return schlimm;
}

// steilste ECKE (Grad) des Plans: Grate von Plissee, Lamellen und Düne hängen weiter über als die Flächen daneben, wo das Muster am
// Fuß einläuft oder der Drall den Grat seitlich mitnimmt (Kantenregel, siehe kantenTafel). Gemessen wie in pruefeDruck
// (kantenUeberhang) an einem Streifen aus einer Wiederholung samt Nachbarspalten, Spalten und ZEILEN wie im Netz der Qualität
// (gemessen stimmt er mit dem fertigen Netz überein). Der Streifen ist offen (entwirre arbeitet an seinen Enden anders als rundum): Je RAND Spalten
// links und rechts stehen nur als Nachbarn da, vernäht und gemessen wird dazwischen eine Wiederholung samt beider Grenzspalten.
const PLAN_RAND = 3;
function planKante(c, o, plan, g, qualitaet) {
  if (!(plan.tiefeMax > 0)) return 0;
  const { zeilen, je } = faltGitter(c, o, g.h, qualitaet), zs = faltZeilen(plan, g.h, zeilen, RASTER_NETZ[qualitaet].zeile), breite = je + 2 * PLAN_RAND + 1, innen = breite * (zeilen + 1);
  const P = new Float64Array(6 * innen), idx = new Uint32Array(12 * zeilen * (je + 2));
  faltPunkte(plan, zs, breite, plan.periode / je, P, 0, innen, PLAN_RAND);
  let k = 0;
  for (let i = 0; i < zeilen; i++) {
    for (let j = PLAN_RAND - 1; j < PLAN_RAND + je + 1; j++) {
      const a = i * breite + j, b = a + 1, cc = a + breite, d = cc + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = cc;
      idx[k++] = innen + a; idx[k++] = innen + d; idx[k++] = innen + b; idx[k++] = innen + a; idx[k++] = innen + cc; idx[k++] = innen + d;
    }
  }
  const N = new Float64Array(idx.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = 3 * idx[t], b = 3 * idx[t + 1], d = 3 * idx[t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l > 1e-12) { N[t] = nx / l; N[t + 1] = ny / l; N[t + 2] = nz / l; }
  }
  const e = kantenUeberhang(P, idx, N, 1e-4);
  planKante.z = e.bei ? e.bei[1] : 0;   // Höhe der steilsten Ecke (faltWand: liegt sie am Fuß, hilft eine längere Blende)
  return e.grad;
}

// Wirksame Tiefe und Profil der gefalteten Wand: Die Tiefe wird so weit verkleinert, bis die Haut nirgends steiler als
// UEBERHANG_ZIEL überhängt und kein Grat steiler als KANTEN_ZIEL (Abtastung, kein Netzaufbau). Das Profil bekommt als Einzug, was
// die Wand radial braucht, plus die WIRKSAME Tiefe. → { g, plan, tiefe } ; kleine Ablage, weil Seite und Bühne dieselbe cfg
// mehrfach fragen.
const planSpeicher = new Map(), FUSS_DEHNUNG = [1.5, 2, 3];
function faltWand(c, o, faktor = 1) {
  const schluessel = `${kodiere({ ...c, farbe: FARBE_STD })}|${faktor}`;
  const fertig = planSpeicher.get(schluessel);
  if (fertig) return fertig;
  const grenze = Math.sin(K.UEBERHANG_ZIEL * GRAD) + 1e-9, wunsch = o.regler.tiefe ? c.tiefe * faktor : 0;
  const { je } = faltGitter(c, o, c.h, 'druck');
  let gekuerzt = faktor < 1;
  const finde = (g, bis) => {   // größte Tiefe ≤ bis, die die Grenze hält
    const plan = faltPlan(c, o, g, bis);
    if (bis <= 0 || planUeberhang(plan, g, je) <= grenze) return plan;
    gekuerzt = true;
    let lo = 0, hi = bis;
    for (let i = 0; i < 7; i++) { const m = 0.5 * (lo + hi); if (planUeberhang(faltPlan(c, o, g, m), g, je) <= grenze) lo = m; else hi = m; }
    return faltPlan(c, o, g, Math.floor(lo * 20) / 20);
  };
  let g = grundprofil(c, wandRadial(o) + wunsch), plan = finde(g, wunsch);
  if (plan.tiefeMax < wunsch - 1e-6 && !o.hoehenprofil) {   // schmaleres Profil für die wirksame Tiefe; dort noch einmal prüfen
    g = grundprofil(c, wandRadial(o) + plan.tiefeMax);
    plan = finde(g, plan.tiefeMax);
  }
  // Kantenregel für die Grate (planKante, im Druck- UND im Vorschaugitter; gemessen stimmt der Streifen mit dem fertigen Netz
  // überein). Ausgelöst wird wie beim Sicherheitsnetz der Flächen erst über UEBERHANG_MAX − 0,2°, gebaut wird dann auf KANTEN_ZIEL –
  // mit dem mildesten Mittel zuerst: (1) längere Blende am Fuß bei voller Tiefe (dort laufen die Grate ein), (2) bei Drall weniger
  // Drall (80 %, 60 %; Grat als Wendel über schräger Wand), (3) Schritt für Schritt flacher (je 12 %, mit und ohne längere Blende) – von oben
  // her, weil Flächen und Grate nicht in jeder Tiefe gleichmäßig steiler werden (eine Bisektion fiele dort weit unter die nötige
  // Tiefe). Schirme, deren Grate halten, bleiben genau wie ohne diese Prüfung.
  // Beide Gitter: Das gröbere Vorschaugitter sagt nichts über das feinere Drucknetz – an Knicken der Form (z. B. über dem Freiraum
  // des Fassungsrings) lag das Drucknetz bis 4° darüber, sonst oft umgekehrt.
  const grate = (p, bis) => planKante(c, o, p, g, 'vorschau') <= bis && planKante(c, o, p, g, 'druck') <= bis;
  if (plan.tiefeMax > 0 && !grate(plan, K.UEBERHANG_MAX - 0.2)) {
    const gut = (p) => planUeberhang(p, g, je) <= grenze && grate(p, K.KANTEN_ZIEL), amFuss = planKante.z <= plan.zf + 3 * plan.lf + 2;
    let neu = null;
    for (const dehnung of amFuss ? FUSS_DEHNUNG : []) { const p = faltPlan(c, o, g, plan.t, dehnung); if (gut(p)) { neu = p; break; } }
    for (const f of c.drall ? [0.8, 0.6] : []) for (const dehnung of [1, 2]) { if (neu) break; const p = faltPlan(c, o, g, plan.t, dehnung, f); if (gut(p)) neu = p; }
    for (let t = Math.floor(plan.t * 0.88 * 20) / 20; !neu && t >= 0.05; t = Math.floor(t * 0.88 * 20) / 20) {
      for (const dehnung of [1, 2]) { if (neu) break; const p = faltPlan(c, o, g, t, dehnung); if (gut(p)) neu = p; }
    }
    if (!neu || neu.tiefeMax < plan.tiefeMax - 1e-6) gekuerzt = true;
    plan = neu || faltPlan(c, o, g, 0);
  }
  // grund: warum die Tiefe kleiner ist als gewünscht – 'ueberhang' (sonst nicht ohne Stützen druckbar) oder 'muster' (tiefeMax)
  const aus = { g, plan, tiefe: plan.tiefeMax, grund: gekuerzt || (o.hoehenprofil && plan.tiefeMax < wunsch - 1e-6) ? 'ueberhang' : plan.tiefeMax < wunsch - 1e-6 ? 'muster' : null };
  if (planSpeicher.size > 40) planSpeicher.delete(planSpeicher.keys().next().value);
  planSpeicher.set(schluessel, aus);
  return aus;
}

// Gitter der gefalteten Wand: Spalten je Wiederholung (Vielfaches von „knicke“) und Zeilen, passend zur Qualität.
// Druck: 165 000 Punkte ≈ 660 000 Dreiecke, die STL-Datei hat dann ≈ 33 MB – höher nicht ohne Not.
const RASTER_NETZ = Object.freeze({
  vorschau: { rundum: 96, spaltenMax: 480, zeile: 1.0, punkte: 35000, fein: 0.67 },
  druck: { rundum: 192, spaltenMax: 960, zeile: 0.4, punkte: 165000, fein: 1 },
});
const ZEILE_WANDERT = 1.6;
function faltGitter(c, o, h, qualitaet) {
  const q = RASTER_NETZ[qualitaet], anzahl = o.teilung ? o.teilung(c) : c.anzahl || 1, kn = o.knicke || 1;
  let je = Math.max(kn, Math.ceil(Math.max((o.spalten || 1) * q.fein, q.rundum / anzahl) / kn) * kn);
  if (je * anzahl > q.spaltenMax) je = Math.max(kn, Math.floor(q.spaltenMax / anzahl / kn) * kn);
  // Muster, die über die Höhe wandern, brauchen Zeilen höchstens ZEILE_WANDERT · zeile hoch – dafür notfalls weniger Spalten
  if (o.wandert) { const noetig = Math.ceil(h / (ZEILE_WANDERT * q.zeile)); if (je * anzahl * noetig > q.punkte) je = Math.max(kn, Math.floor(q.punkte / noetig / anzahl / kn) * kn); }
  const spalten = je * anzahl, zeilen = Math.max(24, Math.min(Math.ceil(h / q.zeile), Math.floor(q.punkte / spalten)));
  return { spalten, zeilen, je };
}

// Wand der Familie 'gefaltet'. Jeder Wandaufbau (WANDBAU) liefert:
//   pos, idx       EIN geschlossener, orientierter Körper (Float32Array xyz, Uint32Array)
//   dicke          Float32Array je Punkt: Wandstärke dort
//   tiefe, grund   wirksame Mustertiefe und, falls sie kleiner ist als gewünscht, warum ('ueberhang' | 'muster')
//   fuss(z)        → [Außenradius, Innenradius] der Wand in der Höhe z (0 … RING_DICKE; dort ist die Wand rotationssymmetrisch)
//   rOeffnung      lichter Radius der Lichtöffnung
function baueFaltwand(c, o, qualitaet, faktor = 1) {
  const { g, plan, tiefe, grund } = faltWand(c, o, faktor), h = g.h, { spalten, zeilen, je } = faltGitter(c, o, h, qualitaet);
  const zs = faltZeilen(plan, h, zeilen, RASTER_NETZ[qualitaet].zeile);
  // Kantenregel: Drall gemindert (faltWand) → Hinweis mit dem gebauten Drall
  const hinweis = plan.drehung < 1 ? `Drall hier ${Math.round(Math.abs(c.drall) * plan.drehung / 5) * 5}° statt ${Math.abs(c.drall)}° – stärker gedreht ließe sich der Schirm nicht ohne Stützen drucken.` : null;
  return { ...wandNetz(plan, h, zs, spalten), g, plan, tiefe, grund, spalten, zeilen, zs, hinweis };
}
// Netz einer Wand auf dem Gitter (Zeilen in den Höhen zs, „spalten“ Spalten rundum): Außenhaut, Innenhaut, Band auf dem Bett, Rand.
// quer(i, j) → true: das Viereck (Zeile i, Spalte j) wird über die ANDERE Diagonale geteilt (Facetten: Kanten laufen in beide Richtungen)
function wandNetz(plan, h, zs, spalten, quer = null) {
  const zeilen = zs.length - 1;
  const np = 2 * spalten * (zeilen + 1), pos = new Float32Array(3 * np), dicke = new Float32Array(np).fill(K.WAND);
  const innen = spalten * (zeilen + 1), oben = zeilen * spalten;
  faltPunkte(plan, zs, spalten, 2 * Math.PI / spalten, pos, 0, innen);
  const idx = gitterIdx(spalten, zeilen, quer);
  // Fuß (Muster ausgeblendet → rotationssymmetrisch): Radien für Ring und Speichen
  const T = new Float64Array(TAFEL), v = [0, 0, 0];
  const fuss = (z) => { zeilenTafel(plan, z, h, T, 0.4, 0.4); hautPunkt(plan, T, 0, plan.periode / 8, v); return [v[0], v[0] + v[2]]; };
  let rOeffnung = Infinity;   // lichte Weite der Lichtöffnung: kleinster Innenradius der obersten Zeile
  for (let j = 0; j < spalten; j++) { const q = 3 * (innen + oben + j); rOeffnung = Math.min(rOeffnung, Math.hypot(pos[q], pos[q + 1])); }
  return { pos, idx, dicke, fuss, rOeffnung };
}
// Dreiecke zweier Häute auf demselben Gitter (Punkte: erst die Außenhaut zeilenweise, dann die Innenhaut), unten und oben je ein Band
function gitterIdx(spalten, zeilen, quer = null) {
  const idx = new Uint32Array(3 * (4 * spalten * zeilen + 4 * spalten)), innen = spalten * (zeilen + 1);
  let k = 0;
  for (let i = 0; i < zeilen; i++) {
    for (let j = 0; j < spalten; j++) {
      const j1 = j + 1 === spalten ? 0 : j + 1, a = i * spalten + j, b = i * spalten + j1, cc = a + spalten, d = b + spalten;
      if (quer && quer(i, j)) {
        idx[k++] = a; idx[k++] = b; idx[k++] = cc; idx[k++] = b; idx[k++] = d; idx[k++] = cc;
        idx[k++] = innen + a; idx[k++] = innen + cc; idx[k++] = innen + b; idx[k++] = innen + b; idx[k++] = innen + cc; idx[k++] = innen + d;
        continue;
      }
      idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = cc;                               // außen
      idx[k++] = innen + a; idx[k++] = innen + d; idx[k++] = innen + b; idx[k++] = innen + a; idx[k++] = innen + cc; idx[k++] = innen + d; // innen
    }
  }
  const oben = zeilen * spalten;
  for (let j = 0; j < spalten; j++) {
    const j1 = j + 1 === spalten ? 0 : j + 1;
    idx[k++] = j; idx[k++] = innen + j; idx[k++] = innen + j1; idx[k++] = j; idx[k++] = innen + j1; idx[k++] = j1;                           // Band auf dem Bett
    idx[k++] = oben + j; idx[k++] = innen + oben + j1; idx[k++] = innen + oben + j; idx[k++] = oben + j; idx[k++] = oben + j1; idx[k++] = innen + oben + j1; // Rand
  }
  return idx;
}

// Facetten (Low-Poly): „anzahl“ Ecken rundum, „dichte“ Lagen über die Höhe, jede Lage um eine halbe Teilung versetzt; dazwischen
// ebene Dreiecke. Die Ecken liegen auf der Grundform, die Flächen schneiden nach innen (rundum um den Stich der Sehne).
//   Gitter      Spalten im Winkelabstand (halbe Teilung) / m, Zeilen je Lage so gelegt, dass jede Kante genau durch Gitterpunkte
//               läuft (die Kante ist im Raum gerade, ihr Winkel wächst nicht gleichmäßig mit der Höhe) – jedes Gitterdreieck liegt
//               ganz in EINER Facette, die Kanten sind scharf. Vierecke an Kanten nach links oben werden „quer“ geteilt.
//   Fuß         bis FAC_FUSS rund (Ring, Speichen), in der untersten Lage geht der Kreis weich in das Vieleck über
//   Rand        die oberste Lage: ein ebenes Vieleck
//   Überhang    eine Facette hängt um Stich / Lagenhöhe weiter über als die Grundform – wo das nicht reicht, gibt es weniger Lagen
const FAC_FUSS = K.RING_DICKE + 1, FAC_LAGE_MIN = 14, FAC_STEIGUNG = Math.tan(42.5 * GRAD);
const facRadial = (o) => wandRadial(o) + 0.6;   // Wand an den Kanten (Gehrung über die steilere Nachbarfläche)
// Höhen der Lagen: gleichmäßig, eine innere Lage genau in der weitesten Höhe (dort liegt der größte Durchmesser auf den Ecken)
function facLagen(g, L) {
  const z = new Float64Array(L + 1), h = g.h;
  for (let k = 0; k <= L; k++) z[k] = FAC_FUSS + (h - FAC_FUSS) * k / L;
  if (L >= 2 && g.zMax > FAC_FUSS + 6 && g.zMax < h - 6) {
    const m = klemme(Math.round((g.zMax - FAC_FUSS) / (h - FAC_FUSS) * L), 1, L - 1);
    for (let k = 0; k <= L; k++) z[k] = k <= m ? FAC_FUSS + (g.zMax - FAC_FUSS) * k / m : g.zMax + (h - g.zMax) * (k - m) / (L - m);
  }
  return z;
}
// Liegt die weiteste Stelle mitten in der Höhe, braucht es dort eine Lage – also mindestens zwei
const facLagenMin = (g) => g.zMax > FAC_FUSS + 6 && g.zMax < g.h - 6 ? 2 : 1;
// Lagen zur Wunschzahl: so viele, wie druckbar sind → { z, rho, L, zugabe, ok }
function facWahl(g, N, wunsch) {
  const cosA = Math.cos(Math.PI / N), Lmin = facLagenMin(g);
  let best = null;
  for (let L = Math.max(Lmin, wunsch); L >= Lmin; L--) {
    const z = facLagen(g, L), rho = new Float64Array(L + 1);
    let rMax = g.R(0), ok = true;
    for (let k = 0; k <= L; k++) rMax = Math.max(rMax, g.R(z[k]));
    const zugabe = Math.max(0, g.d / 2 - rMax);
    for (let k = 0; k <= L; k++) rho[k] = g.R(z[k]) + zugabe;
    for (let k = 0; k < L && ok; k++) {
      const dz = z[k + 1] - z[k], f = k === 0 ? 1.6 : 1;   // unterste Lage: der Übergang vom Kreis kommt dazu
      if ((rho[k + 1] - rho[k] + f * rho[k] * (1 - cosA)) / dz > FAC_STEIGUNG || (rho[k + 1] - rho[k] - f * rho[k + 1] * (1 - cosA)) / dz < -FAC_STEIGUNG) ok = false;
    }
    best = { z, rho, L, zugabe, ok };
    if (ok) break;
  }
  return best;
}
// Plan wie faltPlan, aber als freie Fläche: sockel = 0, hub = 1, musterBei = −Radius
function facPlan(g, N, wahl) {
  const { z, rho, L, zugabe } = wahl, h = g.h, al = Math.PI / N, cosA = Math.cos(al), sinA = Math.sin(al);
  const radius = (theta, zz) => {
    if (zz <= z[0]) return g.R(zz) + zugabe;
    let k = 0;
    while (k < L - 1 && zz > z[k + 1]) k++;
    const t = klemme((zz - z[k]) / (z[k + 1] - z[k]), 0, 1), xP = (1 - t) * rho[k] + t * rho[k + 1] * cosA, yP = t * rho[k + 1] * sinA;
    let ph = (theta - k * al) % (2 * al);
    if (ph < 0) ph += 2 * al;
    if (ph > al) ph = 2 * al - ph;
    const r = ph <= Math.atan2(yP, xP) ? xP / Math.cos(ph) : (xP * cosA + yP * sinA) / Math.cos(al - ph);
    if (k > 0) return r;
    const w = weich(t);
    return (1 - w) * (g.R(zz) + zugabe) + w * r;
  };
  return { t: 1, ra: radius, teile: (zz, aus, e) => { aus[e] = 0; aus[e + 1] = 1; }, musterBei: (theta, zz) => -radius(theta, zz), tiefeBei: () => 0, tiefeMax: 1,
    zugabe, zWeit: g.zMax, tau: 0, anzahl: N, zf: FAC_FUSS, lf: 1, lr: 1, zielF: 0, zielR: 0, periode: 2 * Math.PI / N, wandert: true };
}
const facEinzug = (c, o) => facRadial(o) + c.d / 2 * (1 - Math.cos(Math.PI / c.anzahl));
function baueFacetten(c, o, qualitaet, faktor = 1) {
  if (faktor === 0) return baueFaltwand(c, OBERFLAECHEN[0], qualitaet, 1);
  const N = c.anzahl, wunsch = Math.max(1, Math.floor(c.dichte * faktor + 1e-9));
  // Die Sehnen zwischen den Lagen schneiden eine bauchige Grundform an – um dieses Maß rückt das Profil zusätzlich nach außen
  let g = grundprofil(c, facEinzug(c, o)), wahl = facWahl(g, N, wunsch);
  const sehne = (gg, w) => { let m = 0; for (let k = 0; k < w.L; k++) for (let i = 1; i < 8; i++) { const zz = w.z[k] + (w.z[k + 1] - w.z[k]) * i / 8; m = Math.max(m, gg.R(zz) + w.zugabe - (w.rho[k] + (w.rho[k + 1] - w.rho[k]) * i / 8)); } return m; };
  const innen0 = sehne(g, wahl);
  if (innen0 > 0.05) { g = grundprofil(c, facEinzug(c, o) + innen0 + 0.3); wahl = facWahl(g, N, wunsch); }
  const plan = facPlan(g, N, wahl), { z, rho, L } = wahl, al = Math.PI / N, q = RASTER_NETZ[qualitaet];
  // m Spalten je halbe Teilung und m Zeilen je Lage: Maschen ≈ 2,2 mm (Vorschau) bzw. 1,1 mm, begrenzt durch die Punktzahl
  const m = Math.round(klemme(Math.min(al * c.d / 2 / (qualitaet === 'druck' ? 1.1 : 2.2), Math.sqrt(q.punkte / (2 * N * (L + 0.5)))), 2, 64));
  const fussZeilen = [0, 1.5, 3], zs = new Float64Array(fussZeilen.length + L * m + 1);
  let n = 0;
  for (const zz of fussZeilen) zs[n++] = zz;
  for (let k = 0; k < L; k++) {
    for (let i = 0; i < m; i++) {   // Höhe, in der die Kante den Winkel i · al / m erreicht
      const tn = Math.tan(i * al / m), t = rho[k] * tn / (rho[k + 1] * Math.sin(al) - tn * (rho[k + 1] * Math.cos(al) - rho[k]));
      zs[n++] = z[k] + (z[k + 1] - z[k]) * t;
    }
  }
  zs[n] = g.h;
  const z0 = fussZeilen.length, spalten = 2 * m * N;
  const quer = (i, j) => { if (i < z0) return false; const k = Math.floor((i - z0) / m), il = (i - z0) % m; return (j + 1 + il - k * m) % (2 * m) === 0; };
  const netz = wandNetz(plan, g.h, zs, spalten, quer);
  const hinweis = L < c.dichte ? `Hier sind höchstens ${L} ${L === 1 ? 'Lage' : 'Lagen'} möglich – mit mehr Lagen ließe sich der Schirm nicht ohne Stützen drucken.` : null;
  return { ...netz, g, plan, tiefe: 0, grund: null, spalten, zeilen: zs.length - 1, zs, hinweis, lagen: L };
}

// ---------------------------------------------------------------------------
// 6b. Familie 'relief': Die Innenhaut ist GLATT (Drehfläche), die Wand unterschiedlich stark – dünn (WAND) in den Zellen, dick
//     (bis WAND + tiefe ≤ RELIEF_MAX) an den Stegen. Im Durchlicht leuchten die Zellen, die Stege bleiben dunkler.
//       Innenhaut   I(z) = geglättete Grundform − REL_RADIAL (Kanten der Form sind auf ≈ REL_GLATT gerundet, damit die Wand überall
//                   einen eindeutigen Abstand hat) + zugabe
//       Außenhaut   I(z) + w(z) · (WAND + H(z) · m(θ, z)), w = √(1 + I′²) rechnet die Stärke von „senkrecht zur Wand“ auf radial um
//       m           Muster 0 … 1 der Oberfläche (feld), gezeichnet in der winkeltreuen Abwicklung (θ, η) mit dη = ds / r – dort sind
//                   Zellen überall unverzerrt, nur mit dem Radius größer oder kleiner
//       H(z)        Höhe des Reliefs: „tiefe“, an nach außen geneigten Stellen weniger – die Unterseite jedes Stegs ist eine
//                   Rampe, und je schräger die Form, desto länger würde sie (höchstens ≈ 0,35 Maschen, 3 bis 6 mm)
//       Begrenzer   Spalte für Spalte von unten nach oben: die Außenhaut wächst je Höhenschritt höchstens um tan 43,5° · dz –
//                   kein Dreieck hängt weiter über; nach oben darf die Stärke beliebig fallen
//       Fuß, Rand   bis REL_FUSS rotationssymmetrisch dünn (Ring, Speichen), oben ein gleichmäßiger Randwulst
//       zugabe      schiebt alles radial so, dass der größte Außendurchmesser genau d ist
//     dicke je Punkt = echter Abstand des Außenpunkts von der Innenhaut.
//     Felder der Oberfläche: feld(cfg, tafel, a) → m(θ, η, r), masche(cfg, r) → Zellgröße in mm beim Radius r, teilung(cfg)
// ---------------------------------------------------------------------------
const REL_RADIAL = K.RELIEF_MAX * Math.SQRT2, REL_EINZUG = REL_RADIAL + 0.6;   // + 0,6: das Runden der Kanten
const REL_FUSS = K.FUSS_GLATT, REL_TAFEL = 800, REL_GLATT = 2.5, REL_RAND = 0.6;
// Tafeln über die Höhe (REL_TAFEL Schritte, unabhängig von der Netzfeinheit – Vorschau und Druck sehen dasselbe Muster)
function reliefTafel(c, o, faktor) {
  const g = grundprofil(c, REL_EINZUG), h = g.h, M = REL_TAFEL, dz = h / M, t = c.tiefe * faktor;
  let I = new Float64Array(M + 1);
  for (let k = 0; k <= M; k++) I[k] = g.R(k * dz) - REL_RADIAL;
  const nG = Math.max(1, Math.round(REL_GLATT / dz));
  for (let lauf = 0; lauf < 2; lauf++) {   // zweimal gleitendes Mittel; über die Enden hinaus punktgespiegelt (die Neigung bleibt)
    const J = new Float64Array(M + 1), bei = (k) => (k < 0 ? 2 * I[0] - I[Math.min(M, -k)] : k > M ? 2 * I[M] - I[Math.max(0, 2 * M - k)] : I[k]);
    for (let k = 0; k <= M; k++) { let sum = 0; for (let e = -nG; e <= nG; e++) sum += bei(k + e); J[k] = sum / (2 * nG + 1); }
    I = J;
  }
  const w = new Float64Array(M + 1), st = new Float64Array(M + 1), eta = new Float64Array(M + 1), H = new Float64Array(M + 1);
  for (let k = 0; k <= M; k++) { st[k] = (I[Math.min(M, k + 1)] - I[Math.max(0, k - 1)]) / ((Math.min(M, k + 1) - Math.max(0, k - 1)) * dz); w[k] = Math.sqrt(1 + st[k] * st[k]); }
  for (let k = 1; k <= M; k++) eta[k] = eta[k - 1] + Math.hypot(dz, I[k] - I[k - 1]) / (0.5 * (I[k] + I[k - 1]) + 1);
  // Höhe des Reliefs: steilste Auswärtsneigung im Umkreis einer Rampe, dann geglättet
  let tiefe = t;
  const roh = new Float64Array(M + 1);
  for (let k = 0; k <= M; k++) {
    const rampe = klemme(0.35 * o.masche(c, I[k]), 3, 6), n = Math.round(rampe / dz);
    let sMax = 0;
    for (let e = Math.max(0, k - n); e <= Math.min(M, k + n); e += 2) sMax = Math.max(sMax, st[e]);
    roh[k] = Math.min(t, Math.max(0, ZIEL_STEIGUNG - sMax) * rampe);
  }
  const nH = Math.round(2 / dz);
  for (let k = 0; k <= M; k++) {
    let sum = 0;
    for (let e = -nH; e <= nH; e++) sum += roh[klemme(k + e, 0, M)];
    H[k] = sum / (2 * nH + 1);
    if (k * dz > REL_FUSS + 4 && k * dz < h - 4) tiefe = Math.min(tiefe, H[k]);
  }
  const bei = (T, z) => { const x = klemme(z / dz, 0, M), k = Math.min(M - 1, Math.floor(x)); return T[k] + (T[k + 1] - T[k]) * (x - k); };
  return { g, h, M, dz, I, w, eta, H, tiefe, bei };
}
// fester Zufall (mulberry32) aus einer Zeichenkette
function zufallAus(text) {
  let a = 2166136261;
  for (let i = 0; i < text.length; i++) { a ^= text.charCodeAt(i); a = Math.imul(a, 16777619); }
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Steg im Querschnitt: 1 auf der Mitte (halbe Breite b), dann eine weiche Rampe der Länge f auf 0. e = Abstand von der Stegmitte in mm
const steg = (e, b, f) => 1 - weich((e - b) / f);
// Steg, dessen Flanke um „mitte“ liegt: Vorschau (breitere Flanke fürs grobe Raster) und Druck haben so gleich viel Material
const stegUm = (e, mitte, f) => { const g = Math.min(f, 2 * mitte); return 1 - weich((e - mitte + g / 2) / g); };
// Raster des Reliefs, feiner als bei der gefalteten Wand: Die Stege laufen schräg über das Gitter, und bei ≈ 2 mm (Vorschau) bzw.
// ≈ 0,9 mm (Druck) Punktabstand wurden ihre Kanten treppig – im Bild wie in der STL. Jetzt ≈ 1,3 mm bzw. ≈ 0,6 mm (bei 0,4-mm-Düse
// bringt feiner nichts mehr); Druck-STL ≈ 1,5 Mio. Dreiecke, ≈ 75 MB.
// Druck: höchstens „abstand“ mm Punktabstand – große Schirme bekommen mehr Punkte (240 × 240 ≈ 650 000, ≈ 2,6 Mio. Dreiecke,
// ≈ 130 MB), sonst wären ihre Stegkanten in der STL 1,6-mal so treppig wie bei 220 × 160 (Messung 17.12.2026).
// schritt: Überhang-Grenze in Zwischenschritten von höchstens so vielen mm. Zeile für Zeile gerechnet setzte die 43,5°-Rampe unter
// einem Steg je nach Lage der Zeilen bis zu eine halbe Zeile zu früh an (radial bis 0,3 mm, von Spalte zu Spalte verschieden) –
// senkrechte Kammstreifen auf den Rampen, in Vorschau und STL. Jetzt folgt jeder Knoten der stetig gerechneten Grenze (Druck: Knoten
// über 0,05 mm zu dick −99 %, höchstens ≈ 0,08 mm gegen ganz fein gerechnet; Vorschau gröber, dort zählt die Rechenzeit).
// toleranz: im Druck auch Zwischenschritte, wo die Stärke von Zeile zu Zeile gleich bleibt, aber dazwischen einbricht (Zellenecken,
// Kreuzungen im Flechtwerk) – fehlt sonst bis 0,23 mm; übersprungen wird nur, wo die Zielstärke höchstens so viel über der Mindestwand liegt.
const RASTER_RELIEF = Object.freeze({ vorschau: { punkte: 80000, schritt: 0.3, toleranz: Infinity }, druck: { punkte: 400000, abstand: 0.54, schritt: 0.15, toleranz: 0.02 } });
function baueRelief(c, o, qualitaet, faktor = 1) {
  const T = reliefTafel(c, o, faktor), { g, h } = T, q = RASTER_RELIEF[qualitaet];
  const punkte = Math.max(q.punkte, q.abstand ? Math.round(Math.PI * c.d * h / (0.95 * q.abstand ** 2)) : 0);
  const a = Math.sqrt(Math.PI * c.d * h / (0.95 * punkte)), n = o.teilung ? o.teilung(c) : 1;
  const spalten = Math.max(3 * n, Math.round(Math.PI * c.d / a / n) * n);
  let zeilen = Math.max(8, Math.round(h / a));
  while (spalten * (zeilen + 1) > punkte && zeilen > 8) zeilen--;
  const S = spalten, dzr = h / zeilen, feld = faktor > 0 ? o.feld(c, T, a) : () => 0;
  const Ii = new Float64Array(zeilen + 1), R = new Float32Array((zeilen + 1) * S);   // R: radiale Stärke
  // Zwischenschritte der Überhang-Grenze: je Schritt Innenhaut, Mindestwand und Feldwerte wie in einer Zeile
  const nU = Math.max(1, Math.ceil(dzr / q.schritt)), du = dzr / nU, stufe = ZIEL_STEIGUNG * du;
  const zeileBei = (z) => {
    const w = T.bei(T.w, z);
    return { I: T.bei(T.I, z), w, H: T.bei(T.H, z), eta: T.bei(T.eta, z), blende: weich((z - REL_FUSS) / 4), rand: weich((z - (h - K.RAND_GLATT - 1.5)) / 2), duenn: w * K.WAND };
  };
  const ziel = (Z, theta) => { let m = Z.blende > 0 && Z.rand < 1 ? feld(theta, Z.eta, Z.I + 1) * Z.blende : 0; m = m + (REL_RAND - m) * Z.rand; return Z.duenn + Z.w * Z.H * m; };
  let rMax = 0;
  for (let i = 0; i <= zeilen; i++) {
    const Z = zeileBei(i * dzr), { I, duenn } = Z, zw = [];
    Ii[i] = I;
    if (i > 0) for (let k = 1; k < nU; k++) zw.push(zeileBei((i - 1) * dzr + k * du));
    for (let j = 0; j < S; j++) {
      const theta = j * 2 * Math.PI / S;
      let r = ziel(Z, theta);
      if (i > 0) {
        // Außenradius der Hülle von Zeile i−1 aus in Schritten du hochführen – nur wo die Stärke bis Zeile i deutlich wächst
        // (Stegflanke oder laufende Rampe; gemessen am Spielraum, den die Grundform der Grenze lässt) oder, im Druck, wo überhaupt
        // Relief ist (toleranz); sonst greift sie dazwischen nicht
        let aussen = R[(i - 1) * S + j] + Ii[i - 1];
        const fein = zw.length && (r - duenn > q.toleranz || r - R[(i - 1) * S + j] > 0.25 * (ZIEL_STEIGUNG * dzr - I + Ii[i - 1]));
        if (fein) for (const U of zw) aussen = Math.max(Math.min(U.I + ziel(U, theta), aussen + stufe), U.I + U.duenn);
        const grenze = aussen + (fein ? stufe : ZIEL_STEIGUNG * dzr) - I;
        if (r > grenze) r = Math.max(grenze, duenn);
      }
      R[i * S + j] = r;
      if (I + r > rMax) rMax = I + r;
    }
  }
  const zugabe = c.d / 2 - rMax, np = 2 * S * (zeilen + 1), innen = S * (zeilen + 1);
  const pos = new Float32Array(3 * np), dicke = new Float32Array(np), nah = Math.ceil(3.4 / dzr) + 1;
  const cs = new Float64Array(2 * S);
  for (let j = 0; j < S; j++) { cs[2 * j] = Math.cos(j * 2 * Math.PI / S); cs[2 * j + 1] = Math.sin(j * 2 * Math.PI / S); }
  for (let i = 0; i <= zeilen; i++) {
    const z = i === zeilen ? h : i * dzr, ri = Ii[i] + zugabe, k0 = Math.max(0, i - nah), k1 = Math.min(zeilen - 1, i + nah - 1);
    for (let j = 0; j < S; j++) {
      const r = R[i * S + j], pr = Ii[i] + r, a3 = 3 * (i * S + j), b3 = 3 * (innen + i * S + j);
      pos[a3] = (ri + r) * cs[2 * j]; pos[a3 + 1] = (ri + r) * cs[2 * j + 1]; pos[a3 + 2] = z;
      pos[b3] = ri * cs[2 * j]; pos[b3 + 1] = ri * cs[2 * j + 1]; pos[b3 + 2] = z;
      // echter Abstand von der Innenhaut (Strecken der Nachbarzeilen im Meridianschnitt)
      let d2 = r * r;
      for (let k = k0; k <= k1; k++) {
        const ex = Ii[k + 1] - Ii[k], px = pr - Ii[k], pz = (i - k) * dzr, tt = klemme((px * ex + pz * dzr) / (ex * ex + dzr * dzr), 0, 1), qx = px - tt * ex, qz = pz - tt * dzr;
        if (qx * qx + qz * qz < d2) d2 = qx * qx + qz * qz;
      }
      dicke[i * S + j] = dicke[innen + i * S + j] = Math.sqrt(d2);
    }
  }
  const fuss = (z) => { const I = T.bei(T.I, z) + zugabe; return [I + T.bei(T.w, z) * K.WAND, I]; };
  const wunsch = c.tiefe;
  // Jedes Viereck über die Diagonale teilen, an deren Enden die Stärke ähnlicher ist – schräge Stege bekommen gerade Kanten statt Treppen
  const quer = (i, j) => { const j1 = j + 1 === S ? 0 : j + 1, u = i * S, o2 = u + S; return Math.abs(R[u + j] - R[o2 + j1]) > Math.abs(R[u + j1] - R[o2 + j]); };
  // knick: Darstellung (lampen-3d) – die Flanken der Stege knicken von Dreieck zu Dreieck um 30° bis 50°; mit dem üblichen
  // Knickwinkel (28°) blieben diese Kanten scharf und das Raster zeichnete sich als Treppe ab. Bis 60° gemeint weich.
  return { pos, idx: gitterIdx(S, zeilen, quer), dicke, g, tiefe: faktor > 0 ? T.tiefe : 0, grund: 'ueberhang', fuss, rOeffnung: Ii[zeilen] + zugabe, spalten: S, zeilen, knick: 60,
    hinweisTiefe: (x) => `Relief an den schrägen Stellen nur ${mm(x)} statt ${mm(wunsch)} mm hoch – höher ließe es sich dort nicht ohne Stützen drucken.` };
}
// ---------------------------------------------------------------------------
// 6c. Familie 'durchbrochen': echte Löcher in einer WAND_GITTER starken Wand – das Licht fällt als Muster in den Raum.
//       Außenhaut   genau die Grundform R(z); Innenhaut I(z) = Grundform, um eine Scheibe mit Radius WAND_GITTER abgetragen
//                   (überall senkrecht gemessen WAND_GITTER stark, auch an Knicken der Form; radial höchstens GIT_RADIAL)
//       Löcher      werden NICHT gerastert, sondern direkt gebaut: Jede Oberfläche nennt „Ringe“ aus n gleichen Löchern rundum
//                   (loecher → { ringe: [{ n, zB, zT, knoten, kante(z, aus) }] }). Ein Loch reicht von seiner unteren Spitze zB
//                   bis zur oberen Spitze zT; kante schreibt den linken und rechten Rand (Winkel) von Loch 0 in der Höhe z.
//                   Oben läuft jedes Loch als DACH spitz zu: seine Ränder nähern sich je Millimeter Höhe um höchstens GIT_DACH
//                   Millimeter Bogen (≥ 45° gegen die Waagerechte, in der Abwicklung gemessen) – keine Brücken, nichts beginnt
//                   in der Luft. Unten ebenfalls eine Spitze (kein Boden nötig).
//       Kanten      Die Regel gilt auch für die ECKEN, an denen eine überhängende Haut auf eine hängende Lochflanke trifft
//                   (Kantenregel, siehe kantenTafel): Jeder hängende Lochrand hält in jeder Höhe s² + R'² ≤ tan²(KANTEN_ZIEL)
//                   ein (s = Bogen je Höhe, R' = Neigung der dort überhängenden Haut). Netz: Wendeln stehen örtlich steiler;
//                   Sterne: längere obere Spitze oder schmalerer Stern; Schlitze: höheres Dach, Neigung örtlich gemindert.
//                   baueGitterwand misst an den gebauten Randpunkten nach (kanteGrad) – greift das Sicherheitsnetz von
//                   baueSchirm, nennt der Hinweis die steiler geschnittenen Durchbrüche.
//       Netz        Zeilen in festen Höhen: alle Spitzen und Ecken der Löcher (knoten), der weiteste Durchmesser, dazwischen
//                   gleichmäßig. Je Zeile die Lochränder als Punkte, dazwischen Füllpunkte; zwischen zwei Zeilen wird jedes
//                   Stück Wand zwischen zwei Löchern als Band vernäht. Innenhaut = dieselben Punkte auf I(z); die Lochränder
//                   sind Seitenflächen zwischen beiden Häuten (radial, waagerecht) – EIN geschlossener, orientierter Körper.
//       Fuß, Rand   bis FUSS_GLATT ein geschlossenes Fußband (Ring, Speichen), oben GIT_RAND mm ein geschlossener Reif
// ---------------------------------------------------------------------------
const GIT_RAND = 5, GIT_RADIAL = K.WAND_GITTER / Math.cos(K.GRUNDFORM_MAX * GRAD), GIT_EINZUG = GIT_RADIAL + 0.1;
const GIT_DACH = Math.tan(41 * GRAD);          // Dachränder: Bogen je Höhe höchstens (Reserve für Sehnen und wandernde Stegbreite)
const GIT_STEG = 2.6, GIT_LOCH = 4.5;          // Stegbreite (am engsten Umfang); kleinste lichte Weite eines Lochs, damit es als Lichtpunkt wirkt
const RASTER_GITTER = Object.freeze({ vorschau: { rundum: 144, zeile: 1.2, dreiecke: 115000 }, druck: { rundum: 240, zeile: 0.5, dreiecke: 560000 } });
const PI2 = 2 * Math.PI, um = (t) => t - PI2 * Math.floor(t / PI2);

// Innenhaut: kleinster Abstand WAND_GITTER zur Grundform (Scheibe entlang des Profils geführt)
function gitterInnen(g, z) {
  let m = Infinity;
  for (let i = -8; i <= 8; i++) { const a = i * Math.PI / 16, v = g.R(z + K.WAND_GITTER * Math.sin(a)) - K.WAND_GITTER * Math.cos(a); if (v < m) m = v; }
  return m;
}
// Abwicklung zwischen Fußband und Randreif: J(z) = ∫ dz / R – eine Linie mit dθ/dz = k / R steigt überall gleich steil
// (k mm Bogen je mm Höhe). → { J(z), z(J), ges, rMin }
function gitterTafel(g, zU, zO) {
  const M = 320, dz = (zO - zU) / M, J = new Float64Array(M + 1);
  let rMin = g.R(zU);
  for (let i = 1; i <= M; i++) { const a = g.R(zU + (i - 1) * dz), b = g.R(zU + i * dz); J[i] = J[i - 1] + dz * 2 / (a + b); if (b < rMin) rMin = b; }
  return { ges: J[M], rMin,
    J: (z) => { const x = klemme((z - zU) / dz, 0, M), i = Math.min(M - 1, Math.floor(x)); return J[i] + (J[i + 1] - J[i]) * (x - i); },
    z: (j) => { let lo = 0, hi = M; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (J[m] <= j) lo = m; else hi = m; } return zU + dz * (lo + klemme((j - J[lo]) / (J[hi] - J[lo]), 0, 1)); } };
}
const gitSpeicher = new Map();
function gitterMasse(c) {   // je Form und Größe: engster Radius und Abwicklungslänge des Musterbereichs
  const schluessel = `${c.form}|${c.d}|${c.h}|${c.stufen}`;
  let m = gitSpeicher.get(schluessel);
  if (!m) {
    const g = grundprofil(c, GIT_EINZUG), zO = g.h - GIT_RAND, T = gitterTafel(g, K.FUSS_GLATT, zO);
    // netz: Abwicklung der Wendeln bei der flachsten Netz-Steigung, mit dem Deckel der Kantenregel (Ĵ(zO), siehe netzLoecher)
    m = { rMin: T.rMin, ges: T.ges, rMax: c.d / 2, netz: netzWendel(g, K.FUSS_GLATT, zO, T.rMin, 1).tot(NETZ_K[4]) };
    if (gitSpeicher.size > 60) gitSpeicher.delete(gitSpeicher.keys().next().value);
    gitSpeicher.set(schluessel, m);
  }
  return m;
}
// Nullstelle einer stetigen Funktion zwischen a und b (f(a) und f(b) mit verschiedenem Vorzeichen)
function nullstelle(f, a, b) {
  let fa = f(a);
  for (let i = 0; i < 44; i++) { const m = 0.5 * (a + b), fm = f(m); if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; }
  return 0.5 * (a + b);
}

// Kantenregel. Wo eine überhängende Haut (außen bei R' > 0, innen bei I' < 0) auf die hängende Flanke eines Lochs trifft – die
// Flanke hängt dort, wo der Steg mit der Höhe ins Loch hineinwächst (Dach, die obere Seite geneigter Stege und Schlitze) –, läuft
// die Ecke in Richtung (R', s, 1) mit s = R · |dθ/dz| des Lochrands (Bogen je Höhe). Sie hängt um atan(√(R'² + s²)) über, also
// weiter als jede der beiden Flächen für sich: 40° Wand und 41° Flanke ergäben 50,4°. Je Schicht wandert die Ecke um
// dz · √(R'² + s²) über die vorige hinaus. Deshalb gilt für jeden hängenden Lochrand in jeder Höhe
//   s ≤ sGrenze(z) = min(GIT_DACH, √(tan²(KANTEN_ZIEL) − R'(z)²)),   R' = Neigung der dort überhängenden Haut.
// kantenTafel(g, zU, zO, fenster, abzug) tastet R' und I' im Abstand der Profil-Stützstellen ab, zieht abzug(z) ab (Netz: die
// mit dem Umfang wachsende Stegbreite neigt den Rand zusätzlich), nimmt über ± fenster mm das Kleinste und mittelt danach über
// dieselbe Breite: Das Mittel bleibt überall unter der Grenze (jeder Wert, über den es mittelt, ist ein Minimum über ein Fenster,
// das z enthält) und verläuft weich – keine Knicke in Wendeln, Dächern und Spitzen. Zwischen zwei Netzzeilen gilt die Regel
// auch für die Sehne: Das Mittel von Punkten (R', s) in der Kreisscheibe tan(KANTEN_ZIEL) liegt wieder darin.
// → (z) → sGrenze (linear zwischen den Abtastungen, außerhalb der Randwert)
const KANTEN_STEIGUNG = Math.tan(K.KANTEN_ZIEL * GRAD);
function kantenTafel(g, zU, zO, fenster, abzug = null) {
  const dz = Math.min(0.25, g.dz), w = Math.max(1, Math.round(fenster / dz)), a = zU - fenster - dz, M = Math.ceil((zO - zU + 2 * fenster + 2 * dz) / dz);
  const roh = new Float64Array(M + 1), tief = new Float64Array(M + 1), aus = new Float64Array(M + 1), innen = new Float64Array(M + 3);
  for (let i = 0; i <= M + 2; i++) innen[i] = gitterInnen(g, a + (i - 1) * dz);
  for (let i = 0; i <= M; i++) {
    // außen: steilste Abschnittssteigung bei z ± dz / 2 (jeder Abschnitt des Profils kommt vor); innen: −I' als Differenz
    const z = a + i * dz, rp = Math.max(g.steigung(z - 0.5 * dz), g.steigung(z), g.steigung(z + 0.5 * dz));
    const ueber = Math.max(0, rp, (innen[i] - innen[i + 1]) / dz, (innen[i + 1] - innen[i + 2]) / dz);
    roh[i] = Math.min(GIT_DACH, Math.sqrt(Math.max(0, KANTEN_STEIGUNG ** 2 - ueber * ueber))) - (abzug ? abzug(z) : 0);
  }
  for (let i = 0; i <= M; i++) { let m = Infinity; for (let j = Math.max(0, i - w); j <= Math.min(M, i + w); j++) if (roh[j] < m) m = roh[j]; tief[i] = m; }
  for (let i = 0; i <= M; i++) { let s = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(M, i + w); j++) { s += tief[j]; n++; } aus[i] = s / n; }
  return (z) => { const x = klemme((z - a) / dz, 0, M), i = Math.min(M - 1, Math.floor(x)); return aus[i] + (aus[i + 1] - aus[i]) * (x - i); };
}

// Netz: zwei gegenläufige Wendelscharen mit je „anzahl“ Stegen. Eine Wendel steigt mit κ(z) mm Bogen je mm Höhe; ihre Abwicklung
// ist Ĵ(z) = ∫ κ / R dz (θ = ± Ĵ + const). Knotenreihen in den Höhen mit Ĵ(z) = π · m / N; es gibt nur ganze Rauten (an Fuß und
// Rand bleiben volle Zacken stehen): Ĵ(zO) = π · M / N. Die Stege sind waagerecht gemessen 2 · st · steg(R) breit (st aus dem
// flachsten κ = k, steg wächst mit dem Umfang: GIT_STEG am engsten, höchstens NETZ_STEG_MAX) – wo die Wendel steiler steht, sind
// sie quer gemessen etwas breiter. Halbe Lochbreite w(z) = π / N − |Ĵ(z) − π · m / N| − st · steg(R) / R.
// Kantenregel: Über jedem Knoten hängen beide Ränder des Lochs (der Steg wächst ins Loch), ihr Bogen je Höhe ist
// s = κ + R · d(st · steg / R)/dz. Deshalb κ(z) = min(k, Deckel(z)) mit Deckel = sGrenze − |Steg-Anteil| (kantenTafel, weich über
// ± NETZ_FENSTER): Wo die Wand stark auslädt, stehen die Wendeln steiler und die Rauten werden höher; überall sonst ist κ = k
// wie gewünscht. k folgt aus der Zahl M der Rautenreihen (Bisektion, Ĵ wächst mit k).
const NETZ_K = [0.42, 0.52, 0.63, 0.74, 0.85], NETZ_STEG_MAX = 4.6, NETZ_FENSTER = 4, NETZ_ST = Math.sqrt(1 + GIT_DACH ** 2) / 2;
const netzSteg = (r, rMin) => Math.min(NETZ_STEG_MAX, GIT_STEG * Math.sqrt(r / rMin));   // Stege wachsen mit dem Umfang
// → { tot(k) = Ĵ(zO) bei der Wunschsteigung k, tafel(k) → { J(z), z(j) } }; faktor < 1 (Sicherheitsnetz) senkt auch den Deckel
function netzWendel(g, zU, zO, rMin, faktor) {
  const M = 320, dz = (zO - zU) / M, deckel = kantenTafel(g, zU, zO, NETZ_FENSTER, (z) => {
    const r = g.R(z), st = netzSteg(r, rMin), rp = Math.max(Math.abs(g.steigung(z - 0.5 * dz)), Math.abs(g.steigung(z + 0.5 * dz)));
    return NETZ_ST * rp * st / r * (st < NETZ_STEG_MAX ? 0.5 : 1);   // |R · d(st · steg / R)/dz|: steg ∝ √R bzw. fest
  });
  const cap = new Float64Array(M), gew = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    const z0 = zU + i * dz;
    cap[i] = faktor * Math.min(deckel(z0), deckel(z0 + 0.5 * dz), deckel(z0 + dz));
    gew[i] = dz * 2 / (g.R(z0) + g.R(z0 + dz));
  }
  const tot = (k) => { let j = 0; for (let i = 0; i < M; i++) j += Math.min(k, cap[i]) * gew[i]; return j; };
  const tafel = (k) => {
    const J = new Float64Array(M + 1);
    for (let i = 0; i < M; i++) J[i + 1] = J[i] + Math.min(k, cap[i]) * gew[i];
    return { J: (z) => { const x = klemme((z - zU) / dz, 0, M), i = Math.min(M - 1, Math.floor(x)); return J[i] + (J[i + 1] - J[i]) * (x - i); },
      z: (j) => { let lo = 0, hi = M; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (J[m] <= j) lo = m; else hi = m; } return zU + dz * (lo + klemme((j - J[lo]) / (J[hi] - J[lo]), 0, 1)); } };
  };
  return { tot, tafel };
}
function netzLoecher(c, g, zU, zO, faktor) {
  const N = c.anzahl, rMin = gitterTafel(g, zU, zO).rMin, W = netzWendel(g, zU, zO, rMin, faktor), wunsch = NETZ_K[klemme(c.dichte, 1, 5) - 1] * faktor;
  let M = Math.max(2, Math.round(N * W.tot(wunsch) / Math.PI));
  while (M > 2 && N * W.tot(NETZ_K[4] + 0.01) / Math.PI < M) M--;
  const ziel = Math.PI * M / N, ringe = [];
  if (W.tot(GIT_DACH) < ziel) return { ringe };
  let lo = 0, hi = GIT_DACH;
  for (let i = 0; i < 50; i++) { const m = 0.5 * (lo + hi); if (W.tot(m) < ziel) lo = m; else hi = m; }
  const k = hi, T = W.tafel(k), st = Math.sqrt(1 + k * k) / 2, steg = (r) => netzSteg(r, rMin);
  for (let m = 1; m < M; m++) {
    const fm = Math.PI * m / N, w = (z) => Math.PI / N - Math.abs(T.J(z) - fm) - st * steg(g.R(z)) / g.R(z);
    const zK = T.z(fm), mitte = Math.PI * (m + 1) / N;
    if (!(w(zK) * g.R(zK) * 2 >= K.DURCHBRUCH_MIN + 1)) continue;
    ringe.push({ n: N, zB: nullstelle(w, T.z(fm - Math.PI / N), zK), zT: nullstelle(w, T.z(fm + Math.PI / N), zK), knoten: [zK],
      kante: (z, aus) => { const b = w(z); aus[0] = mitte - b; aus[1] = mitte + b; } });
  }
  return { ringe };
}
function netzBereiche(c, r) {
  const m = gitterMasse(c), s = r.anzahl.schritt;
  const min = klemme(Math.ceil(3 * Math.PI / m.netz / s) * s, r.anzahl.min, r.anzahl.max);
  const max = klemme(Math.floor(PI2 * m.rMin / ((GIT_STEG + GIT_LOCH) * Math.sqrt(1 + NETZ_K[4] ** 2)) / s) * s, min, r.anzahl.max);
  return { ...r, anzahl: { ...r.anzahl, min, max, std: klemme(r.anzahl.std, min, max) } };
}

// Sterne: Ringe aus kleinen vierzackigen Funken (✦ – oben eine lange Spitze als Dach, alle Kanten leicht nach innen gebogen), von
// Ring zu Ring versetzt. „anzahl“ = Sterne rundum am weitesten Umfang; die Teilung in mm bleibt überall etwa gleich (engere Ringe
// haben weniger Sterne – ein gleichmäßiger Himmel), zur Lichtöffnung hin werden die Sterne größer. „dichte“ = Größe.
// Rand der oberen Spitze: w(z) = halb · (1 − u)^STERN_BOGEN, u = (z − zK) / L. Er hängt (der Stern wird nach oben schmaler) mit
// s = R · halb · STERN_BOGEN · (1 − u)^(STERN_BOGEN − 1) / L – Kantenregel: s ≤ sGrenze. Wo die Wand auslädt, wird die obere
// Spitze länger als STERN_OBEN · b (höchstens ≈ 1,3-mal), die Ringe rücken entsprechend. Kostete das einen ganzen Ring (wenige,
// große Sterne auf niedrigen Schirmen), bleibt die Spitze bei STERN_OBEN · b und der Stern wird dort schmaler (s ∝ halb).
const STERN_FUELLE = [0.46, 0.55, 0.64, 0.72, 0.8], STERN_UNTEN = 0.6, STERN_OBEN = 1, STERN_BOGEN = 1.25, STERN_FENSTER = 1.5;
function sternLoecher(c, g, zU, zO, faktor) {
  const teilung = Math.PI * c.d / c.anzahl, fuelle = STERN_FUELLE[klemme(c.dichte, 1, 5) - 1], a = zU + 1.5, e = zO - 1;
  const breite = (z) => klemme(teilung * fuelle * mische(0.62, 1, (z - zU) / (zO - zU)), GIT_LOCH, teilung - GIT_STEG);
  const grenze = kantenTafel(g, zU, zO, STERN_FENSTER), luecke = (b) => Math.max(GIT_STEG + 0.2, 0.3 * b);
  // ein Stern mit unterer Spitze bei z: Breite, Sterne im Ring, halbe Breite (Winkel), Länge der oberen Spitze
  // nötige Länge der oberen Spitze für die halbe Breite halb bei der Länge L (linear in halb)
  const noetig = (zK, halb, L) => {
    let m = 0;
    for (let k = 0; k < 12; k++) { const u = k / 12, zz = zK + u * L; m = Math.max(m, g.R(zz) * halb * STERN_BOGEN * (1 - u) ** (STERN_BOGEN - 1) / grenze(zz)); }
    return m;
  };
  const stern = (z, schmal) => {
    let b = breite(z);
    b = breite(z + STERN_UNTEN * b);
    const zK = z + STERN_UNTEN * b, rK = g.R(zK);
    let n = Math.max(3, Math.round(PI2 * rK / teilung));
    while (n > 3 && PI2 * rK / n < b + GIT_STEG) n--;
    let halb = faktor * Math.min(b / 2, (PI2 * rK / n - GIT_STEG) / 2) / rK, L = STERN_OBEN * b;   // faktor < 1 (Sicherheitsnetz): schmaler
    if (schmal) { const nt = noetig(zK, halb, L); if (nt > L) halb *= L / (1.002 * nt); }
    else for (let schritt = 0; schritt < 6; schritt++) { const nt = noetig(zK, halb, L); if (nt <= L) break; L = 1.002 * nt; }
    return { zB: z, zK, zT: zK + L, b, n, halb };
  };
  // Ringe von unten nach oben; „frei“ verteilt die übrige Höhe gleichmäßig (halb unten und oben, sonst in jede Lücke)
  const lege = (frei, schmal) => {
    const liste = [];
    for (let z = a + frei / 2; ;) { const s = stern(z, schmal); if (s.zT > e - frei / 2) break; liste.push(s); z = s.zT + luecke(s.b) + frei; }
    return liste;
  };
  let liste = lege(0, false);
  const schmal = lege(0, true).length > liste.length;
  if (schmal) liste = lege(0, true);
  if (!liste.length) return { ringe: [] };
  let lo = 0, hi = e - a;
  for (let i = 0; i < 30; i++) { const m = 0.5 * (lo + hi); if (lege(m, schmal).length >= liste.length) lo = m; else hi = m; }
  liste = lege(lo, schmal).slice(0, liste.length);
  return { ringe: liste.map(({ zB, zK, zT, n, halb }, i) => {
    const mitte = (i % 2) * Math.PI / n;
    if (!(2 * halb * g.R(zK) >= K.DURCHBRUCH_MIN + 0.5)) return null;
    return { n, zB, zT, knoten: [zK],
      kante: (zz, aus) => { const w = halb * Math.max(0, 1 - (zz < zK ? (zK - zz) / (zK - zB) : (zz - zK) / (zT - zK))) ** STERN_BOGEN; aus[0] = mitte - w; aus[1] = mitte + w; } };
  }).filter(Boolean) };
}
function sternBereiche(c, r) {
  const s = r.anzahl.schritt, max = klemme(Math.floor(Math.PI * c.d / (GIT_LOCH + GIT_STEG + 1) / s) * s, r.anzahl.min, r.anzahl.max);
  return { ...r, anzahl: { ...r.anzahl, max, std: Math.min(r.anzahl.std, max) } };
}

// Schlitze: lange schmale Schlitze entlang der Höhe, oben ein spitzes Dach, unten eine Spitze; „dichte“ = Reihen übereinander
// (versetzt, dazwischen ein geschlossener Reif). Ein Schlitz ist halb so breit wie die Teilung, höchstens SCHLITZ_BREIT.
// „drall“ neigt die Schlitze: Die Mitte läuft mit λ(z) mm Bogen je mm Höhe (θ = mitte + ∫ λ / R dz), die obere Längsseite hängt
// dann mit s = |λ|. Kantenregel: |λ| ≤ sGrenze − SCHLITZ_DACH_MIN – wo die Wand stark auslädt, richtet sich der Schlitz dort
// weich auf (weich über ± SCHLITZ_FENSTER), sonst bleibt die gewünschte Neigung. Das Dach wird von der Spitze nach unten gebaut:
// Seine Ränder laufen je Höhe um R · |w'| = sGrenze − |λ| zusammen, die steilere Seite hängt also genau mit sGrenze – über einer
// stark ausladenden Wand wird das Dach höher.
const SCHLITZ_BREIT = 9, SCHLITZ_REIF = 5, SCHLITZ_REIHE_MIN = 30, SCHLITZ_DACH_MIN = 0.25, SCHLITZ_FENSTER = 3, SCHLITZ_SCHRITT = 0.1;
function schlitzLoecher(c, g, zU, zO, faktor) {
  const n = c.anzahl, reihen = klemme(c.dichte || 1, 1, 3), lam0 = Math.tan((c.drall || 0) * GRAD) * faktor, ring = [];
  const grenze = kantenTafel(g, zU, zO, SCHLITZ_FENSTER), sG = (z) => faktor * grenze(z);
  const lam = (z) => Math.sign(lam0) * Math.max(0, Math.min(Math.abs(lam0), sG(z) - SCHLITZ_DACH_MIN));
  // Lage der Mitte: Λ(z) = ∫ λ / R dz ab zU (Tafel im Schritt SCHLITZ_SCHRITT)
  const M = Math.ceil((zO - zU) / SCHLITZ_SCHRITT), dz = (zO - zU) / M, Lam = new Float64Array(M + 1);
  for (let i = 0; i < M; i++) { const zm = zU + (i + 0.5) * dz; Lam[i + 1] = Lam[i] + dz * lam(zm) / g.R(zm); }
  const lage = (z) => { const x = klemme((z - zU) / dz, 0, M), i = Math.min(M - 1, Math.floor(x)); return Lam[i] + (Lam[i + 1] - Lam[i]) * (x - i); };
  const a = zU + 1.5, e = zO - 1, hoch = (e - a - (reihen - 1) * SCHLITZ_REIF) / reihen;
  for (let i = 0; i < reihen; i++) {
    const zB = a + i * (hoch + SCHLITZ_REIF), zT = zB + hoch;
    let rMin = Infinity, rMax = 0;
    for (let k = 0; k <= 24; k++) { const r = g.R(zB + (zT - zB) * k / 24); if (r < rMin) rMin = r; if (r > rMax) rMax = r; }
    const halb = Math.min(Math.PI / (2 * n), SCHLITZ_BREIT / 2 / rMax, (PI2 * rMin / n - GIT_STEG) / 2 / rMin);
    if (!(2 * halb * rMin >= K.DURCHBRUCH_MIN + 0.5)) continue;
    // Dach von der Spitze abwärts: dach[j] = halbe Breite bei zT − j · SCHLITZ_SCHRITT, bis sie „halb“ erreicht
    const dach = [0];
    for (let z = zT; dach[dach.length - 1] < halb && z > zB;) {
      const zm = z - 0.5 * SCHLITZ_SCHRITT, rate = Math.max(0, sG(zm) - Math.abs(lam(zm)));
      dach.push(Math.min(halb, dach[dach.length - 1] + SCHLITZ_SCHRITT * rate / g.R(zm)));
      z -= SCHLITZ_SCHRITT;
    }
    const hO = (dach.length - 1) * SCHLITZ_SCHRITT, hU = Math.min(rMax * halb / 0.5, 0.25 * hoch), z1 = zB + hU, z2 = zT - hO;
    if (!(dach[dach.length - 1] >= halb) || !(z2 - z1 >= 2)) continue;
    const jM = lage(0.5 * (zB + zT)), mitte = (i % 2) * Math.PI / n;
    const breit = (z) => {
      if (z <= z1) return halb * klemme((z - zB) / hU, 0, 1);
      if (z < z2) return halb;
      const x = klemme((zT - z) / SCHLITZ_SCHRITT, 0, dach.length - 1), j = Math.min(dach.length - 2, Math.floor(x));
      return dach[j] + (dach[j + 1] - dach[j]) * (x - j);
    };
    ring.push({ n, zB, zT, knoten: [z1, z2], kante: (z, aus) => { const w = breit(z), m = mitte + lage(z) - jM; aus[0] = m - w; aus[1] = m + w; } });
  }
  return { ringe: ring };
}
function schlitzBereiche(c, r) {
  const m = gitterMasse(c), s = r.anzahl.schritt, hoehe = c.h - K.FUSS_GLATT - GIT_RAND - 2.5;
  const max = klemme(Math.floor(PI2 * m.rMin / (2 * GIT_STEG + 1) / s) * s, r.anzahl.min, r.anzahl.max);
  const reihen = klemme(Math.floor((hoehe + SCHLITZ_REIF) / (SCHLITZ_REIHE_MIN + SCHLITZ_REIF)), 1, r.dichte.max);
  return { ...r, anzahl: { ...r.anzahl, max, std: Math.min(r.anzahl.std, max) }, dichte: { ...r.dichte, max: reihen, std: Math.min(r.dichte.std, reihen) } };
}

// Wand der Familie 'durchbrochen' (Rückgabe wie baueFaltwand, dazu wand = WAND_GITTER, lochAnteil = offener Anteil der Mantelfläche
// und kanteGrad = steilste Ecke an den Lochrändern, an den gebauten Punkten gemessen – baueSchirm rechnet sie ins Sicherheitsnetz).
// faktor 0 (Sicherheitsnetz von baueSchirm): geschlossene Wand ohne Löcher.
function baueGitterwand(c, o, qualitaet, faktor = 1) {
  const g = grundprofil(c, GIT_EINZUG), h = g.h, q = RASTER_GITTER[qualitaet], zU = K.FUSS_GLATT, zO = h - GIT_RAND;
  const plan = faktor > 0 && o.loecher ? o.loecher(c, g, zU, zO, faktor) : { ringe: [] };
  // --- Zeilen: Pflichthöhen (Spitzen, Ecken, weitester Durchmesser), dazwischen gleichmäßig; Zeilenhöhe nach dem Dreiecksbudget
  let pflicht = [zU, zO, h], jeZeile = q.rundum;
  for (const r of plan.ringe) { pflicht.push(r.zB, r.zT, ...r.knoten); jeZeile += 2 * r.n * (r.zT - r.zB) / h; }
  pflicht.sort((a, b) => a - b);
  // der weiteste Durchmesser braucht eine eigene Zeile, wenn keine Pflichthöhe dicht daneben schon denselben Radius trifft
  if (!pflicht.some((z) => Math.abs(z - g.zMax) < 0.5 && Math.abs(g.R(z) - c.d / 2) < 0.004)) { pflicht.push(g.zMax); pflicht.sort((a, b) => a - b); }
  const zeile = Math.max(q.zeile, h * 4.6 * jeZeile / q.dreiecke), zs = [0];
  for (const z of pflicht) {
    const a = zs[zs.length - 1];
    if (z - a < 1e-5) continue;
    const n = Math.max(1, Math.round((z - a) / zeile));
    for (let i = 1; i <= n; i++) zs.push(i === n ? z : a + (z - a) * i / n);
  }
  const nZ = zs.length, zeileVon = (z) => { let lo = 0, hi = nZ - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (zs[m] < z - 1e-6) lo = m + 1; else hi = m; } return lo; };
  const ringe = plan.ringe.map((r) => ({ ...r, iB: zeileVon(r.zB), iT: zeileVon(r.zT) })).filter((r) => r.iT - r.iB >= 2);
  for (const r of ringe) r.lage = new Int32Array(2 * r.n * (r.iT - r.iB + 1));       // Platz der Randpunkte in ihrer Zeile: [links, rechts] je Loch
  // --- Punkte je Zeile: Lochränder (nach Winkel sortiert), dazwischen Füllpunkte höchstens „schritt“ auseinander
  const schritt = PI2 / q.rundum, winkel = [], basis = new Int32Array(nZ + 1), aktiv = [], kk = [0, 0];
  for (let i = 0; i < nZ; i++) {
    const rand = [], akt = [];
    for (const r of ringe) {
      if (i < r.iB || i > r.iT) continue;
      r.kante(zs[i], kk);
      const spitze = i === r.iB || i === r.iT || !(kk[1] - kk[0] > 1e-6), mitte = 0.5 * (kk[0] + kk[1]);
      for (let j = 0; j < r.n; j++) {
        const dj = j * PI2 / r.n;
        if (spitze) rand.push({ t: um(mitte + dj), r, j, s: 2 }); else rand.push({ t: um(kk[0] + dj), r, j, s: 0 }, { t: um(kk[1] + dj), r, j, s: 1 });
      }
    }
    rand.sort((a, b) => a.t - b.t);
    const von = winkel.length;
    basis[i] = von;
    if (!rand.length) for (let k = 0; k < q.rundum; k++) winkel.push(k * schritt);
    for (let e = 0; e < rand.length; e++) {
      const a = rand[e], p = 2 * (a.j + a.r.n * (i - a.r.iB)), ort = winkel.length - von;
      if (a.s !== 1) a.r.lage[p] = ort;
      if (a.s !== 0) a.r.lage[p + 1] = ort;
      if (a.s !== 1 && a.r.iT > i) akt.push(a.r, a.j);                                // Loch ist im Band über dieser Zeile offen
      winkel.push(a.t);
      if (a.s === 0) continue;                                                        // links → rechts: dazwischen ist das Loch
      const weite = e + 1 < rand.length ? rand[e + 1].t - a.t : rand[0].t + PI2 - a.t, nF = Math.ceil(weite / schritt - 1e-9);
      for (let k = 1; k < nF; k++) winkel.push(a.t + weite * k / nF);
    }
    aktiv.push(akt);
  }
  basis[nZ] = winkel.length;
  const nV = winkel.length, pos = new Float32Array(6 * nV), dicke = new Float32Array(2 * nV).fill(K.WAND_GITTER), rA = new Float64Array(nZ), rI = new Float64Array(nZ);
  for (let i = 0; i < nZ; i++) {
    rA[i] = g.R(zs[i]); rI[i] = gitterInnen(g, zs[i]);
    for (let v = basis[i]; v < basis[i + 1]; v++) {
      const co = Math.cos(winkel[v]), si = Math.sin(winkel[v]);
      pos[3 * v] = rA[i] * co; pos[3 * v + 1] = rA[i] * si; pos[3 * v + 2] = zs[i];
      pos[3 * (nV + v)] = rI[i] * co; pos[3 * (nV + v) + 1] = rI[i] * si; pos[3 * (nV + v) + 2] = zs[i];
    }
  }
  // --- Dreiecke: je Band zwischen zwei Zeilen die Wandstücke zwischen den offenen Löchern vernähen, dazu die Lochränder
  let nI = 12 * q.rundum;
  for (let i = 0; i < nZ - 1; i++) nI += 6 * (basis[i + 2] - basis[i]) + 6 * aktiv[i].length;
  const idx = new Uint32Array(nI), ua = [], ub = [];
  let k = 0, offen = 0, mantel = 0;
  const naehen = (i, a0, m, b0, n) => {   // unten ab Platz a0 m Schritte, oben ab b0 n Schritte (rundum zählend)
    const va = basis[i], ca = basis[i + 1] - va, vb = basis[i + 1], cb = basis[i + 2] - vb;
    ua[0] = 0; ub[0] = winkel[vb + b0] - winkel[va + a0]; ub[0] -= PI2 * Math.round(ub[0] / PI2);
    for (let e = 0; e < m; e++) ua[e + 1] = ua[e] + (um(winkel[va + (a0 + e + 1) % ca] - winkel[va + (a0 + e) % ca]) || PI2);
    for (let e = 0; e < n; e++) ub[e + 1] = ub[e] + (um(winkel[vb + (b0 + e + 1) % cb] - winkel[vb + (b0 + e) % cb]) || PI2);
    for (let x = 0, y = 0; x < m || y < n;) {
      const A = va + (a0 + x) % ca, B = vb + (b0 + y) % cb;
      if (y === n || (x < m && ua[x] + ua[x + 1] <= ub[y] + ub[y + 1])) { const A1 = va + (a0 + x + 1) % ca; idx[k++] = A; idx[k++] = A1; idx[k++] = B; idx[k++] = nV + A; idx[k++] = nV + B; idx[k++] = nV + A1; x++; }
      else { const B1 = vb + (b0 + y + 1) % cb; idx[k++] = A; idx[k++] = B1; idx[k++] = B; idx[k++] = nV + A; idx[k++] = nV + B; idx[k++] = nV + B1; y++; }
    }
  };
  for (let i = 0; i < nZ - 1; i++) {
    const akt = aktiv[i], H = akt.length / 2, ca = basis[i + 1] - basis[i], cb = basis[i + 2] - basis[i + 1];
    const ds = Math.hypot(zs[i + 1] - zs[i], rA[i + 1] - rA[i]);
    mantel += Math.PI * (rA[i] + rA[i + 1]) * ds;
    if (!H) {   // ganzer Umlauf: oben bei dem Punkt beginnen, der dem ersten unteren am nächsten liegt
      let b0 = 0, nah = Infinity;
      for (let e = 0; e < cb; e++) { const ab = Math.abs(winkel[basis[i + 1] + e] - winkel[basis[i]] - PI2 * Math.round((winkel[basis[i + 1] + e] - winkel[basis[i]]) / PI2)); if (ab < nah) { nah = ab; b0 = e; } }
      naehen(i, 0, ca, b0, cb);
      continue;
    }
    for (let e = 0; e < H; e++) {
      const r = akt[2 * e], j = akt[2 * e + 1], r2 = akt[2 * ((e + 1) % H)], j2 = akt[2 * ((e + 1) % H) + 1];
      const p = 2 * (j + r.n * (i - r.iB)), p2 = 2 * (j2 + r2.n * (i - r2.iB));
      const uL = r.lage[p], uR = r.lage[p + 1], oL = r.lage[p + 2 * r.n], oR = r.lage[p + 2 * r.n + 1];
      // Wandstück vom rechten Rand dieses Lochs bis zum linken Rand des nächsten
      const m = (r2.lage[p2] - uR + ca) % ca || (H === 1 ? ca : 0), n = (r2.lage[p2 + 2 * r2.n] - oR + cb) % cb || (H === 1 ? cb : 0);
      naehen(i, uR, m, oR, n);
      // Seitenflächen des Lochs: links zeigt die Fläche in Richtung +θ (ins Loch), rechts in Richtung −θ
      const A = basis[i] + uL, B = basis[i + 1] + oL, C = basis[i] + uR, D = basis[i + 1] + oR;
      idx[k++] = A; idx[k++] = nV + A; idx[k++] = B; idx[k++] = nV + A; idx[k++] = nV + B; idx[k++] = B;
      idx[k++] = C; idx[k++] = D; idx[k++] = nV + C; idx[k++] = nV + C; idx[k++] = D; idx[k++] = nV + D;
      offen += 0.5 * (um(winkel[C] - winkel[A]) * rA[i] + um(winkel[D] - winkel[B]) * rA[i + 1]) * ds;
    }
  }
  // --- Kantenregel nachmessen (billig, direkt an den gebauten Randpunkten): je Ring Loch 0 (die anderen sind Drehungen davon),
  // jede Randsehne zwischen zwei Zeilen außen und innen. Waagerechter Versatz je Höhe p = (radial, rundum); die Ecke hängt, wenn
  // p von der Haut weg (außen nach außen, innen nach innen) UND von der Flanke weg zeigt (linker Rand: +θ, rechter: −θ) –
  // dann um atan(|p|). Sonst hängt höchstens eine der beiden Flächen, und die misst netzMasse.
  let kanteTan = 0;
  for (const r of ringe) {
    for (let i = r.iB; i < r.iT; i++) {
      for (let seite = 0; seite < 2; seite++) {
        const A = basis[i] + r.lage[2 * r.n * (i - r.iB) + seite], B = basis[i + 1] + r.lage[2 * r.n * (i + 1 - r.iB) + seite], dz = zs[i + 1] - zs[i];
        let dw = winkel[B] - winkel[A]; dw -= PI2 * Math.round(dw / PI2);
        const phi = winkel[A] + 0.5 * dw, co = Math.cos(phi), si = Math.sin(phi);
        for (const [a, b, aussen] of [[A, B, true], [nV + A, nV + B, false]]) {
          const dx = (pos[3 * b] - pos[3 * a]) / dz, dy = (pos[3 * b + 1] - pos[3 * a + 1]) / dz, pr = dx * co + dy * si, pt = dy * co - dx * si;
          if ((aussen ? pr : -pr) >= 0 && (seite ? -pt : pt) >= 0) kanteTan = Math.max(kanteTan, Math.hypot(pr, pt));
        }
      }
    }
  }
  const oben = basis[nZ - 1];
  for (let j = 0; j < q.rundum; j++) {   // Band auf dem Bett, Rand (unterste und oberste Zeile sind immer geschlossen)
    const j1 = (j + 1) % q.rundum;
    idx[k++] = j; idx[k++] = nV + j; idx[k++] = nV + j1; idx[k++] = j; idx[k++] = nV + j1; idx[k++] = j1;
    idx[k++] = oben + j; idx[k++] = nV + oben + j1; idx[k++] = nV + oben + j; idx[k++] = oben + j; idx[k++] = oben + j1; idx[k++] = nV + oben + j1;
  }
  return { pos, idx: idx.slice(0, k), dicke, g, tiefe: 0, grund: null, fuss: (z) => [g.R(z), gitterInnen(g, z)], rOeffnung: rI[nZ - 1],
    wand: K.WAND_GITTER, lochAnteil: offen / mantel, zeilen: nZ - 1, zs, kanteGrad: Math.atan(kanteTan) / GRAD,
    hinweis: plan.hinweis || (faktor >= 1 ? null : faktor > 0 ? 'Die Durchbrüche sind hier etwas steiler geschnitten – flacher ließe sich der Schirm nicht ohne Stützen drucken.'
      : 'Hier ohne Durchbrüche gebaut – das Muster ließe sich auf dieser Form nicht ohne Stützen drucken.') };
}
const WANDBAU = { gefaltet: baueFaltwand, relief: baueRelief, durchbrochen: baueGitterwand };

// ---------------------------------------------------------------------------
// 7. Einheitsfassung: flacher Ring auf dem Bett (z = 0 … RING_DICKE) mit Loch LOCH_D – bei jedem Schirm gleich.
//    Steht die Wand höchstens VOLLSCHEIBE_BIS außerhalb des Rings, wird er zur Vollscheibe bis in die Wand (schmale Speichen-
//    Stummel wären dort nur Flickwerk). Sonst tragen Speichen, und innen am Wandfuß läuft ein Flansch um: FLANSCH_BREITE breit,
//    so hoch wie der Ring, obenauf eine 45°-Fase (FLANSCH_FASE), die in die Wand ausläuft – er gibt der dünnen Wand am Bett
//    Halt und den Speichen eine saubere Anbindung. Die Fase ist nur 1 mm hoch, weil die Wand nur bis RING_DICKE + 1 mm sicher
//    rotationssymmetrisch ist (darüber beginnt bei manchen Bauarten das Muster).
//    Ring, Scheibe, jede Speiche und der Flansch sind EIGENE geschlossene Körper, die einander durchdringen (der Slicer vereint
//    sie): die Speichen enden EINDRINGEN tief im Flansch, Flansch bzw. Vollscheibe reichen EINDRINGEN hinter die Innenhaut der
//    Wand – nie bis zur Außenhaut; der Rand folgt dabei der Neigung der Wand.
// ---------------------------------------------------------------------------
const EINDRINGEN = K.DURCHDRINGUNG + 0.15;   // mm hinter die Innenhaut (die Wand ist radial mindestens WAND stark)
const RING_UEBERLAPP = 1;                    // mm, die eine Speiche in den Ring reicht

// kleiner Sammler für Körper aus Punkten und Dreiecken
function sammler() {
  const p = [], t = [];
  return { p, t, punkt(x, y, z) { p.push(x, y, z); return p.length / 3 - 1; }, dreieck(a, b, c) { t.push(a, b, c); } };
}

// Ringscheibe: Loch rLoch, außen unten rU und oben rO (kegeliger Rand, wenn die Wand geneigt ist), n Segmente
function baueScheibe(rLoch, rU, rO, n) {
  const s = sammler(), dicke = K.RING_DICKE;
  for (let j = 0; j < n; j++) {
    const co = Math.cos(2 * Math.PI * j / n), si = Math.sin(2 * Math.PI * j / n);
    s.punkt(rLoch * co, rLoch * si, 0); s.punkt(rLoch * co, rLoch * si, dicke); s.punkt(rU * co, rU * si, 0); s.punkt(rO * co, rO * si, dicke);
  }
  for (let j = 0; j < n; j++) {
    const a = 4 * j, b = 4 * ((j + 1) % n); // +0 Loch unten, +1 Loch oben, +2 außen unten, +3 außen oben
    s.dreieck(a + 2, a, b); s.dreieck(a + 2, b, b + 2);                 // Unterseite (auf dem Bett)
    s.dreieck(a + 3, b + 1, a + 1); s.dreieck(a + 3, b + 3, b + 1);     // Oberseite
    s.dreieck(a, a + 1, b + 1); s.dreieck(a, b + 1, b);                 // Lochwand (zeigt zur Achse)
    s.dreieck(a + 2, b + 2, b + 3); s.dreieck(a + 2, b + 3, a + 3);     // Außenrand
  }
  return s;
}

// Umriss einer Speiche (halbe Seite, y ≥ 0, Achse = x) in einer Höhe: Stationen mit wachsendem x.
//   rWand = Innenradius der Wand dort, rEnde = so weit reicht die Speiche in die Wand.
//   Ring-Ende: Ausrundung SPEICHE_RUND zwischen Ringkreis und Speichenkante; Wand-Ende: dasselbe gegen die Innenhaut.
function speichenUmriss(rWand, rEnde, bogen) {
  const hw = K.SPEICHE_BREITE / 2, f = K.SPEICHE_RUND, rr = K.RING_AUSSEN_D / 2, yc = hw + f, st = [];
  const x1 = Math.sqrt((rr + f) ** 2 - yc * yc), x2 = Math.sqrt((rWand - f) ** 2 - yc * yc);
  const tx = x1 * rr / (rr + f), ty = yc * rr / (rr + f), k = (rr - RING_UEBERLAPP) / rr;
  st.push([tx * k, ty * k], [tx, ty]);                                   // im Ring, Berührpunkt am Ringkreis
  const w0 = Math.atan2(-yc, -x1);                                        // Ausrundung am Ring: vom Berührpunkt bis zur Speichenkante
  for (let i = 1; i <= bogen; i++) { const w = w0 + (-Math.PI / 2 - w0) * i / bogen; st.push([x1 + f * Math.cos(w), yc + f * Math.sin(w)]); }
  for (let i = 0; i <= bogen; i++) { const w = -Math.PI / 2 * (1 - i / bogen); st.push([x2 + f * Math.cos(w), yc + f * Math.sin(w)]); } // Ausrundung an der Wand
  for (let i = 0; i <= bogen; i++) { const y = yc * (1 - i / bogen); st.push([Math.sqrt(rEnde * rEnde - y * y), y]); }                // Ende in der Wand (Kreisbogen)
  return st;
}

// Eine Speiche unter dem Winkel alpha; unten (z = 0) und oben (z = RING_DICKE) je eigener Umriss
function baueSpeiche(alpha, unten, oben) {
  const s = sammler(), n = unten.length - 1, co = Math.cos(alpha), si = Math.sin(alpha), dicke = K.RING_DICKE;
  const P = [], Q = [], PO = [], QO = [];
  const setze = (x, y, z) => s.punkt(x * co - y * si, x * si + y * co, z);
  for (let i = 0; i <= n; i++) {
    P.push(setze(unten[i][0], unten[i][1], 0)); PO.push(setze(oben[i][0], oben[i][1], dicke));
    if (i < n) { Q.push(setze(unten[i][0], -unten[i][1], 0)); QO.push(setze(oben[i][0], -oben[i][1], dicke)); } else { Q.push(P[n]); QO.push(PO[n]); } // Spitze: ein Punkt
  }
  for (let i = 0; i < n; i++) {
    s.dreieck(QO[i], QO[i + 1], PO[i + 1]); s.dreieck(QO[i], PO[i + 1], PO[i]);          // Oberseite
    s.dreieck(Q[i], P[i + 1], Q[i + 1]); s.dreieck(Q[i], P[i], P[i + 1]);                                      // Unterseite
    s.dreieck(P[i + 1], P[i], PO[i]); s.dreieck(P[i + 1], PO[i], PO[i + 1]);                                   // Seite +y
    s.dreieck(Q[i], Q[i + 1], QO[i + 1]); s.dreieck(Q[i], QO[i + 1], QO[i]);                                   // Seite −y
  }
  s.dreieck(P[0], Q[0], QO[0]); s.dreieck(P[0], QO[0], PO[0]);                                                 // Stirn im Ring
  // an der Spitze fallen P und Q zusammen: entartete Dreiecke streichen
  const t = [];
  for (let i = 0; i < s.t.length; i += 3) if (s.t[i] !== s.t[i + 1] && s.t[i + 1] !== s.t[i + 2] && s.t[i] !== s.t[i + 2]) t.push(s.t[i], s.t[i + 1], s.t[i + 2]);
  s.t.length = 0; s.t.push(...t);
  return s;
}

// Drehkörper aus einem geschlossenen Profilzug [[r, z], …] (in der (r, z)-Ebene gegen den Uhrzeigersinn → Normalen nach außen)
function baueDrehkoerper(profil, n) {
  const s = sammler(), m = profil.length;
  for (let j = 0; j < n; j++) { const co = Math.cos(2 * Math.PI * j / n), si = Math.sin(2 * Math.PI * j / n); for (const [r, z] of profil) s.punkt(r * co, r * si, z); }
  for (let j = 0; j < n; j++) {
    for (let e = 0; e < m; e++) { const a = j * m + e, b = j * m + (e + 1) % m, c = ((j + 1) % n) * m + e, d = ((j + 1) % n) * m + (e + 1) % m; s.dreieck(a, c, b); s.dreieck(b, c, d); }
  }
  return s;
}

// Fassung zur Wand: fuss(z) → [Außenradius, Innenradius] der Wand am Fuß. → { koerper: [sammler], speichen, flansch, ueberlappMm3 }
//   Vollscheibe, wenn die Wand höchstens VOLLSCHEIBE_BIS außerhalb des Rings steht. Sonst Ring, Speichen und ein FUSSFLANSCH:
//   ein umlaufender Körper innen am Wandfuß (FLANSCH_BREITE breit, so hoch wie der Ring, darauf eine 45°-Fase in die Wand) –
//   die Speichen stoßen so nicht stumpf auf die dünne Wand, und der Fuß bleibt rund. Die Fase endet in der Höhe
//   RING_DICKE + FLANSCH_FASE: bis dorthin ist jede Wand rotationssymmetrisch (darüber beginnt das Muster).
function baueFassung(fuss, qualitaet) {
  const n = Math.max(K.LOCH_SEGMENTE, qualitaet === 'druck' ? 192 : 96), rLoch = K.LOCH_D / 2, rr = K.RING_AUSSEN_D / 2, dicke = K.RING_DICKE, zF = dicke + K.FLANSCH_FASE;
  const [aU, iU] = fuss(0), [aO, iO] = fuss(dicke), [aF, iF] = fuss(zF);
  const eU = Math.min(iU + EINDRINGEN, aU - 0.15), eO = Math.min(iO + EINDRINGEN, aO - 0.15), eF = Math.min(iF + EINDRINGEN, aF - 0.15);   // Ende von Scheibe/Speichen/Flansch in der Wand
  // doppelt belegt in der Wand: Kreisring zwischen Innenhaut und Ende, über die Ringhöhe nach Simpson (die Innenhaut kann am Fuß rund sein)
  const ringflaeche = (a, b) => Math.PI * (b * b - a * a), iM = fuss(dicke / 2)[1];
  const inWand = (ringflaeche(iU, eU) + 4 * ringflaeche(Math.min(iM, (eU + eO) / 2), (eU + eO) / 2) + ringflaeche(iO, eO)) * dicke / 6;
  if (Math.min(iU, iO, iF) - rr <= K.VOLLSCHEIBE_BIS) {
    return { koerper: [baueScheibe(rLoch, eU, eO, n)], speichen: 0, flansch: false, ueberlappMm3: inWand };
  }
  const anzahl = aU > K.SPEICHEN_VIER_AB ? K.SPEICHEN + 1 : K.SPEICHEN, bogen = qualitaet === 'druck' ? 12 : 8;
  // Flansch: Innenkante senkrecht bei rI, oben eben bis zur Fase, Fase 45° bis an die Innenhaut, in der Wand wie die Speichen
  const rI = Math.min(iU, iO, iF) - K.FLANSCH_BREITE;
  const flansch = baueDrehkoerper([[rI, 0], [eU, 0], [eO, dicke], [eF, zF], [iF, zF], [iF - K.FLANSCH_FASE, dicke], [rI, dicke]], n);
  // Speichen: Ausrundung gegen die Innenkante des Flanschs, Ende im Flansch (der trägt sie weiter in die Wand)
  const rS = rI + EINDRINGEN, umriss = speichenUmriss(rI, rS, bogen), koerper = [baueScheibe(rLoch, rr, rr, n)];
  for (let k = 0; k < anzahl; k++) koerper.push(baueSpeiche(Math.PI / 2 + 2 * Math.PI * k / anzahl, umriss, umriss));
  koerper.push(flansch);
  // doppelt belegt: Speichenanfang im Ring (Trapez + Kreisabschnitt bis zum Ringkreis), Speichenende im Flansch (Kreisringstück
  // über die Breite samt Ausrundung) und der Flansch in der Wand
  const [p0, p1] = umriss, beta = Math.asin(p1[1] / rr), imRing = (p0[1] + p1[1]) * (p1[0] - p0[0]) + 0.5 * rr * rr * (2 * beta - Math.sin(2 * beta));
  const imFlansch = (rS * rS - rI * rI) * Math.asin((K.SPEICHE_BREITE / 2 + K.SPEICHE_RUND) / rI);
  const inWandFase = 0.5 * (ringflaeche(iO, eO) + ringflaeche(iF, eF)) * K.FLANSCH_FASE;
  return { koerper, speichen: anzahl, flansch: true, ueberlappMm3: anzahl * (imRing + imFlansch) * dicke + inWand + inWandFase };
}

// ---------------------------------------------------------------------------
// 8. Schirm = Wand + Fassung in EINEM Netz (mehrere geschlossene Körper).
// ---------------------------------------------------------------------------
// Maße eines Dreiecksnetzes: größter Überhang (Grad) aller nach unten zeigenden Dreiecke außer denen auf dem Bett, Volumen (mm³,
// Summe der Körper – Durchdringungen zählen doppelt), größter Radius, größte Höhe.
function netzMasse(pos, idx) {
  let sinMax = 0, vol6 = 0, r2 = 0, zMax = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = 3 * idx[t], b = 3 * idx[t + 1], c = 3 * idx[t + 2];
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    vol6 += ax * nx + ay * ny + az * nz;
    if (nz < 0 && (az > 1e-6 || pos[b + 2] > 1e-6 || pos[c + 2] > 1e-6)) { const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l > 0 && -nz / l > sinMax) sinMax = -nz / l; }
  }
  for (let i = 0; i < pos.length; i += 3) { const q = pos[i] * pos[i] + pos[i + 1] * pos[i + 1]; if (q > r2) r2 = q; if (pos[i + 2] > zMax) zMax = pos[i + 2]; }
  return { ueberhangGrad: Math.asin(Math.min(1, sinMax)) / GRAD, volumenMm3: vol6 / 6, rMax: Math.sqrt(r2), zMax };
}

const mm = (x) => String(Math.round(x * 100) / 100).replace('.', ',');   // 3,65 · 4 · 2,5

// baueSchirm(cfg, { qualitaet = 'vorschau' | 'druck' }) → { pos, idx, dicke, teil, koerper, info }
//   pos     Float32Array xyz … (Drucklage, mm)            idx   Uint32Array, je Dreieck 3 Punkte (außen gegen den Uhrzeigersinn)
//   dicke   Float32Array je Punkt: Wandstärke dort (mm); Fassung (Ring, Speichen, Fußflansch): 99
//   teil    Uint8Array je Punkt: 0 = Wand, 1 = Fassung
//   koerper [{ teil, von, bis }] – Dreiecke von … bis (ausschließlich) bilden je einen geschlossenen Körper; der erste ist die Wand,
//           dann Ring bzw. Vollscheibe, die Speichen und – nur mit Speichen – als letzter der Fußflansch
//   info    { d, h, r0, oeffnungD, wand, lochAnteil, tiefe, tiefeBegrenzt, dreiecke, volumenMm3, gewichtG, ueberhangGrad, druckbar,
//             leuchtmittelSchautHeraus, speichen, flansch, hinweise, qualitaet, kode }
//           d = größter Außendurchmesser (gemessen), r0 = Außenradius der Wand am Fuß, oeffnungD = lichte Weite der Lichtöffnung,
//           wand = Wandstärke der Bauart (WAND, 'durchbrochen': WAND_GITTER), lochAnteil = offener Anteil der Mantelfläche
//           (0 … 0,8; 0 bei allen geschlossenen Oberflächen),
//           tiefe = gewünschte Mustertiefe (0 ohne Regler), tiefeBegrenzt = null oder die kleinere WIRKSAME Tiefe,
//           speichen = Anzahl (0 = Vollscheibe), flansch = true genau dann, wenn es Speichen gibt,
//           volumenMm3 ohne die doppelt belegten Durchdringungen (Näherung, im Test auf wenige Prozent der Durchdringung nachgemessen),
//           ueberhangGrad = größter Überhang aus Flächen (alle Dreiecke) UND Kanten (Ecken an den Lochrändern durchbrochener Wände),
//           druckbar = ueberhangGrad ≤ UEBERHANG_MAX
// Wirft nie; cfg wird normalisiert.
export function baueSchirm(cfg, { qualitaet = 'vorschau' } = {}) {
  const c = normalisiere(cfg), o = OBERFLAECHE.get(c.oberflaeche), q = qualitaet === 'druck' ? 'druck' : 'vorschau';
  const bau = o.bau || WANDBAU[o.familie] || baueFaltwand;
  let wand, masse, faktor = 1;
  for (let versuch = 0; ; versuch++) {
    wand = bau(c, o, q, faktor);
    masse = netzMasse(wand.pos, wand.idx);
    // Sicherheitsnetz: hängt ein Dreieck – oder bei durchbrochenen Wänden eine Ecke am Lochrand (wand.kanteGrad) – trotz der
    // Vorab-Begrenzung zu weit über, noch einmal flacher bauen (zuletzt glatt)
    if (Math.max(masse.ueberhangGrad, wand.kanteGrad || 0) <= K.UEBERHANG_MAX - 0.2 || faktor === 0) break;
    // flacher heißt: 80 % der zuletzt WIRKSAMEN Tiefe – hat der Wandaufbau den Wunsch schon selbst gekürzt, änderte ein kleinerer
    // Wunsch sonst nichts, und der Schirm würde am Ende grundlos glatt
    faktor = versuch >= 4 ? 0 : 0.8 * (c.tiefe > 0 && wand.tiefe > 0 ? Math.min(faktor, wand.tiefe / c.tiefe) : faktor);
  }
  const fassung = baueFassung(wand.fuss, q);
  let np = wand.pos.length / 3, nt = wand.idx.length;
  for (const k of fassung.koerper) { np += k.p.length / 3; nt += k.t.length; }
  const pos = new Float32Array(3 * np), idx = new Uint32Array(nt), dicke = new Float32Array(np), teil = new Uint8Array(np);
  pos.set(wand.pos); idx.set(wand.idx); dicke.set(wand.dicke);
  const koerper = [{ teil: 0, von: 0, bis: wand.idx.length / 3, ...(wand.knick ? { knick: wand.knick } : {}) }];   // knick: eigener Knickwinkel der Darstellung
  let ip = wand.pos.length / 3, it = wand.idx.length, volumen = masse.volumenMm3;
  for (const k of fassung.koerper) {
    pos.set(k.p, 3 * ip);
    for (let i = 0; i < k.t.length; i++) idx[it + i] = k.t[i] + ip;
    dicke.fill(99, ip, ip + k.p.length / 3); teil.fill(1, ip, ip + k.p.length / 3);
    koerper.push({ teil: 1, von: it / 3, bis: (it + k.t.length) / 3 });
    volumen += netzMasse(pos.subarray(3 * ip, 3 * ip + k.p.length), k.t).volumenMm3;
    ip += k.p.length / 3; it += k.t.length;
  }
  volumen -= fassung.ueberlappMm3;
  const gesamt = netzMasse(pos, idx), [r0] = wand.fuss(0), tiefe = o.regler.tiefe ? c.tiefe : 0, ueberhang = Math.max(gesamt.ueberhangGrad, wand.kanteGrad || 0);
  const begrenzt = tiefe > 0 && wand.tiefe < tiefe - 0.049 ? Math.round(wand.tiefe * 100) / 100 : null;
  const lampenEnde = K.FASSUNG_RAGT + K.LEUCHTMITTEL.l, hinweise = [];
  if (begrenzt !== null) {
    hinweise.push(wand.hinweisTiefe ? wand.hinweisTiefe(begrenzt) : wand.grund === 'muster'
      ? `Tiefe hier höchstens ${mm(begrenzt)} mm – bei dieser Anzahl würde das Muster sonst zu eng.`
      : `Tiefe auf ${mm(begrenzt)} mm begrenzt – tiefer ließe sich der Schirm nicht ohne Stützen drucken.`);
  }
  if (wand.hinweis) hinweise.push(wand.hinweis);
  if (c.h < lampenEnde) hinweise.push(`Ein Leuchtmittel in der üblichen Birnenform schaut etwa ${Math.round(lampenEnde - c.h)} mm aus dem Schirm heraus.`);
  const info = {
    d: Math.round(2 * gesamt.rMax * 10) / 10, h: Math.round(gesamt.zMax * 10) / 10, r0: Math.round(r0 * 10) / 10, oeffnungD: Math.round(2 * wand.rOeffnung * 10) / 10,
    wand: wand.wand || K.WAND, lochAnteil: Math.round(klemme(wand.lochAnteil || 0, 0, 0.8) * 1000) / 1000, tiefe, tiefeBegrenzt: begrenzt, dreiecke: idx.length / 3,
    volumenMm3: Math.round(volumen), gewichtG: Math.round(volumen / 1000 * K.DICHTE), ueberhangGrad: Math.round(ueberhang * 10) / 10,
    druckbar: ueberhang <= K.UEBERHANG_MAX, leuchtmittelSchautHeraus: c.h < lampenEnde, speichen: fassung.speichen, flansch: fassung.flansch, hinweise, qualitaet: q, kode: kodiere(c),
  };
  return { pos, idx, dicke, teil, koerper, info };
}

// ---------------------------------------------------------------------------
// 9. Druckprüfung. Misst NUR am Dreiecksnetz (pos, idx), nicht an der Bauvorschrift – sie findet also auch Fehler des Aufbaus.
//    Darf Sekunden dauern (Werkzeug, Tests, vor dem Herunterladen), nicht für jede Reglerbewegung gedacht.
// ---------------------------------------------------------------------------
// pruefeDruck(netz) → { ok, ueberhangGrad, kantenGrad, kanteBei: { r, z }, bauraumOk, dicht, zusammenhaengend, minWand,
//                       fehler: [Sätze], koerper, lochFrei, leuchtmittelFrei, inDerLuft, ohneStuetze, minWandBei: { r, z } }
//   dicht              jeder Körper geschlossen und einheitlich orientiert (jede Kante genau zweimal, gegenläufig), Volumen > 0,
//                      keine entarteten Dreiecke
//   bauraumOk          z ≥ 0, innerhalb BAURAUM
//   ueberhangGrad      größter Überhang der nach unten zeigenden Dreiecke, die nicht auf dem Bett liegen (≤ UEBERHANG_MAX)
//   kantenGrad         größter Überhang einer ECKE: Kante, an der zwei Flächen konvex zusammentreffen und die mit der Höhe weiter
//                      hinausläuft als beide Flächen (siehe kantenUeberhang; ≤ UEBERHANG_MAX + KANTE_TOLERANZ), kanteBei = Ort
//   minWand            kleinste Wandstärke (mm), senkrecht zur Haut an Stichproben gemessen (≥ WAND_MIN); null ohne Wand
//   zusammenhaengend   alle Körper stehen auf dem Bett und durchdringen einander zu EINEM Teil
//   lochFrei           im Loch (LOCH_D) und im Freiraum darüber (RING_FREI) liegt nichts
//   leuchtmittelFrei   LUFT_MIN rund ums Leuchtmittel, Lichtöffnung ≥ OEFFNUNG_MIN_D
//   inDerLuft          Punkte, unter denen nichts ist (tiefster Punkt seiner Umgebung bzw. ebene Fläche ohne tieferen Nachbarn, nicht auf dem Bett)
//   ohneStuetze        Stellen, die in waagerechten Schnitten (alle 1 mm) kein Material im 45°-Kegel unter sich haben – fängt
//                      flache Lochdächer, Brücken und frei beginnende Stege auch dann, wenn die Dreiecke einzeln harmlos aussehen
export function pruefeDruck(netz) {
  const { pos, idx } = netz, nP = pos.length / 3, nT = idx.length / 3, fehler = [], EPS = 1e-4;
  const teil = netz.teil || new Uint8Array(nP);
  // --- Körper: Punkte, die über Dreiecke verbunden sind
  const vater = new Int32Array(nP).map((_, i) => i);
  const wurzel = (i) => { while (vater[i] !== i) { vater[i] = vater[vater[i]]; i = vater[i]; } return i; };
  for (let t = 0; t < idx.length; t += 3) { const a = wurzel(idx[t]), b = wurzel(idx[t + 1]), c = wurzel(idx[t + 2]); if (b !== a) vater[b] = a; if (c !== a) vater[c] = a; }
  const nummer = new Map(), koerperVon = new Int32Array(nT), koerper = [];
  for (let t = 0; t < nT; t++) {
    const w = wurzel(idx[3 * t]);
    if (!nummer.has(w)) { nummer.set(w, koerper.length); koerper.push({ teil: teil[idx[3 * t]], dreiecke: [], vol: 0, zMin: Infinity, min: [Infinity, Infinity], max: [-Infinity, -Infinity], zMax: -Infinity }); }
    koerperVon[t] = nummer.get(w); koerper[koerperVon[t]].dreiecke.push(t);
  }
  // --- Dreiecke: Normale, Überhang, Volumen, Ausdehnung
  const N = new Float32Array(3 * nT);
  let sinMax = 0, entartet = 0, zMin = Infinity, zMax = -Infinity, r2Max = 0;
  for (let t = 0; t < nT; t++) {
    const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2], k = koerper[koerperVon[t]];
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    k.vol += (ax * nx + ay * ny + az * nz) / 6;
    if (!(l > 1e-7)) { entartet++; continue; }
    N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l;
    if (nz < 0 && (az > EPS || pos[b + 2] > EPS || pos[c + 2] > EPS) && -nz / l > sinMax) sinMax = -nz / l;
    for (const p of [a, b, c]) {
      const x = pos[p], y = pos[p + 1], z = pos[p + 2];
      if (z < k.zMin) k.zMin = z; if (z > k.zMax) k.zMax = z;
      if (x < k.min[0]) k.min[0] = x; if (x > k.max[0]) k.max[0] = x; if (y < k.min[1]) k.min[1] = y; if (y > k.max[1]) k.max[1] = y;
    }
  }
  for (let i = 0; i < pos.length; i += 3) { const q = pos[i] * pos[i] + pos[i + 1] * pos[i + 1]; if (q > r2Max) r2Max = q; if (pos[i + 2] < zMin) zMin = pos[i + 2]; if (pos[i + 2] > zMax) zMax = pos[i + 2]; }
  const ueberhangGrad = Math.asin(Math.min(1, sinMax)) / GRAD;
  if (entartet) fehler.push(`${entartet} entartete Dreiecke`);
  if (ueberhangGrad > K.UEBERHANG_MAX + 0.01) fehler.push(`Überhang ${ueberhangGrad.toFixed(1)}° (erlaubt ${K.UEBERHANG_MAX}°)`);
  // --- Kanten: Ecken, die weiter überhängen als die Flächen daneben (Lochrand an einer nach außen geneigten Wand)
  const kante = kantenUeberhang(pos, idx, N, EPS);
  if (kante.grad > K.UEBERHANG_MAX + KANTE_TOLERANZ) {
    fehler.push(`Kante hängt ${kante.grad.toFixed(1)}° über (erlaubt ${K.UEBERHANG_MAX}°, bei r ${kante.bei[0].toFixed(1)}, z ${kante.bei[1].toFixed(1)} mm)`);
  }
  // --- geschlossen und orientiert: jede Kante einmal in jeder Richtung (Schlüssel sortieren, Paare vergleichen)
  const kanten = new Float64Array(3 * nT);
  for (let t = 0, e = 0; t < idx.length; t += 3) {
    for (let s = 0; s < 3; s++, e++) { const a = idx[t + s], b = idx[t + (s + 1) % 3]; kanten[e] = a < b ? (a * nP + b) * 2 : (b * nP + a) * 2 + 1; }
  }
  kanten.sort();
  let offen = 0;
  for (let e = 0; e < kanten.length;) {
    if (e + 1 < kanten.length && kanten[e] % 2 === 0 && kanten[e + 1] === kanten[e] + 1 && (e + 2 >= kanten.length || Math.floor(kanten[e + 2] / 2) !== kanten[e] / 2)) e += 2;
    else { offen++; const m = Math.floor(kanten[e] / 2); while (e < kanten.length && Math.floor(kanten[e] / 2) === m) e++; }
  }
  if (offen) fehler.push(`${offen} Kanten sind offen oder falsch orientiert`);
  const verkehrt = koerper.filter((k) => !(k.vol > 0)).length;
  if (verkehrt) fehler.push(`${verkehrt} Körper ohne positives Volumen (falsch herum)`);
  const dicht = !offen && !entartet && !verkehrt;
  // --- Bauraum
  const bauraumOk = zMin >= -EPS && zMax <= K.BAURAUM.h + 0.01 && Math.sqrt(r2Max) <= K.BAURAUM.d / 2 + 0.01;
  if (zMin < -EPS) fehler.push(`reicht ${(-zMin).toFixed(2)} mm unter das Druckbett`);
  if (!bauraumOk && zMin >= -EPS) fehler.push(`passt nicht in den Bauraum (Ø ${(2 * Math.sqrt(r2Max)).toFixed(1)} mm, Höhe ${zMax.toFixed(1)} mm)`);
  // --- nichts beginnt in der Luft: jeder Punkt über dem Bett hat einen tieferen Nachbarn – oder liegt auf einer ebenen Fläche
  // (über Kanten gleicher Höhe verbunden), von der ein Punkt einen tieferen Nachbarn hat (z. B. die Oberseite des Fußflanschs)
  const tiefer = new Uint8Array(nP), eben = new Uint32Array(nP);
  for (let i = 0; i < nP; i++) eben[i] = i;
  const ebene = (i) => { while (eben[i] !== i) { eben[i] = eben[eben[i]]; i = eben[i]; } return i; };
  for (let t = 0; t < idx.length; t += 3) {
    for (let s = 0; s < 3; s++) {
      const a = idx[t + s], b = idx[t + (s + 1) % 3], za = pos[3 * a + 2], zb = pos[3 * b + 2];
      if (zb < za) tiefer[a] = 1; else if (za < zb) tiefer[b] = 1; else { const ea = ebene(a), eb = ebene(b); if (ea !== eb) eben[ea] = eb; }
    }
  }
  const getragen = new Uint8Array(nP);
  for (let i = 0; i < nP; i++) if (tiefer[i]) getragen[ebene(i)] = 1;
  let inDerLuft = 0;
  for (let i = 0; i < nP; i++) if (!getragen[ebene(i)] && pos[3 * i + 2] > EPS) inDerLuft++;
  if (inDerLuft) fehler.push(`${inDerLuft} Punkte beginnen in der Luft`);
  // --- alles steht auf etwas: Stützprüfung im Raster (Schicht für Schicht)
  const stuetze = stuetzProbe(pos, idx, N, zMax);
  if (stuetze.ohne) fehler.push(`${stuetze.ohne} Stellen ohne Material darunter (zuerst bei r ${stuetze.bei[0].toFixed(1)}, z ${stuetze.bei[1].toFixed(1)} mm)`);
  // --- Loch, Freiraum über dem Ring, Leuchtmittel, Lichtöffnung
  let lochFrei = true, leuchtmittelFrei = true, rOben = Infinity;
  const rLoch2 = (K.LOCH_D / 2 - 0.02) ** 2, rFrei2 = (K.RING_FREI.d / 2 - 0.02) ** 2, rLampe2 = (K.LEUCHTMITTEL.d / 2 + K.LUFT_MIN - 0.02) ** 2, zLampe = K.FASSUNG_RAGT + K.LEUCHTMITTEL.l;
  for (let i = 0; i < pos.length; i += 3) {
    const q = pos[i] * pos[i] + pos[i + 1] * pos[i + 1], z = pos[i + 2];
    if (q < rLoch2 || (z > K.RING_DICKE + EPS && z <= K.RING_FREI.h && q < rFrei2)) lochFrei = false;
    if (z >= K.FASSUNG_RAGT && z <= zLampe && q < rLampe2) leuchtmittelFrei = false;
    if (z > zMax - 0.01 && q < rOben) rOben = q;
  }
  if (!lochFrei) fehler.push('im Loch oder im Freiraum über dem Fassungsring liegt Material');
  if (!leuchtmittelFrei) fehler.push(`weniger als ${K.LUFT_MIN} mm Luft ums Leuchtmittel`);
  if (2 * Math.sqrt(rOben) < K.OEFFNUNG_MIN_D - 0.05) { leuchtmittelFrei = false; fehler.push(`Lichtöffnung nur ${(2 * Math.sqrt(rOben)).toFixed(1)} mm weit`); }
  // --- Wandstärke: Strahl von der Mitte eines Wand-Dreiecks senkrecht ins Material bis zur gegenüberliegenden Haut
  const duenn = wandstaerke(pos, idx, N, koerper, koerperVon, zMax), minWand = duenn ? duenn.mm : null;
  if (minWand !== null && minWand < K.WAND_MIN - 0.005) fehler.push(`Wand stellenweise nur ${minWand.toFixed(2)} mm stark (Minimum ${K.WAND_MIN} mm)`);
  // --- ein Teil: alle Körper stehen auf dem Bett und durchdringen einander
  const zusammenhaengend = koerper.every((k) => k.zMin <= EPS) && einTeil(pos, idx, N, koerper);
  if (!zusammenhaengend) fehler.push('die Körper hängen nicht zu einem Teil zusammen');
  return { ok: fehler.length === 0, ueberhangGrad: Math.round(ueberhangGrad * 100) / 100,
    kantenGrad: Math.round(kante.grad * 100) / 100, kanteBei: kante.bei ? { r: Math.round(kante.bei[0] * 10) / 10, z: Math.round(kante.bei[1] * 10) / 10 } : null,
    bauraumOk, dicht, zusammenhaengend,
    minWand: minWand === null ? null : Math.round(minWand * 1000) / 1000, fehler, koerper: koerper.length, lochFrei, leuchtmittelFrei, inDerLuft, ohneStuetze: stuetze.ohne,
    minWandBei: duenn ? { r: Math.round(Math.hypot(duenn.bei[0], duenn.bei[1]) * 10) / 10, z: Math.round(duenn.bei[2] * 10) / 10 } : null };
}

// Kantenmaß: größter Überhang einer ECKE (Grad). Schicht für Schicht gedacht wandert eine Netzkante mit der Höhe waagerecht um p je
// Millimeter (Richtung auf e_z = 1 normiert). Treffen an ihr zwei Dreiecke KONVEX zusammen (Material im Keil), ist der Querschnitt
// dort eine Ecke mit den waagerechten Außennormalen n1, n2 der beiden Flächen. Liegt p im Kegel zwischen n1 und n2 (p = a · n1 +
// b · n2 mit a, b ≥ 0), ragt die Ecke der nächsten Schicht um |p| · dz über die Ecke darunter hinaus → atan(|p|); sonst ist ihr
// nächster Punkt darunter eine der beiden Flächen, und es gilt deren Überhang p · n (den die Dreiecke schon messen) – kein Fund.
// Glatte Flächen melden so nichts (fast gleiche Normalen: der Kegel ist schmal, |p| ≈ p · n), Kehlen (konkav) und Kanten auf dem
// Bett zählen nicht, fast waagerechte Kanten (|e_z| < KANTE_FLACH · Länge) auch nicht – sie liegen in einer Schicht, dort
// entscheiden die Flächen. Gemessen wird an jeder Kante, die an mindestens einem nach unten zeigenden Dreieck liegt (an einer Ecke
// mit zwei nach oben zeigenden Flächen kann p nicht im Kegel liegen). → { grad, bei: [r, z] | null }
const KANTE_TOLERANZ = 0.05, KANTE_FLACH = 0.02;
function kantenUeberhang(pos, idx, N, EPS) {
  const nP = pos.length / 3, nT = idx.length / 3, start = new Uint32Array(nP + 1);
  for (let e = 0; e < idx.length; e++) start[idx[e] + 1]++;
  for (let i = 0; i < nP; i++) start[i + 1] += start[i];
  const fuell = start.slice(0, nP), liste = new Uint32Array(idx.length);   // je Punkt die Dreiecke daran
  for (let e = 0; e < idx.length; e++) liste[fuell[idx[e]]++] = (e / 3) | 0;
  let tanMax = 0, bei = null;
  for (let t = 0; t < nT; t++) {
    if (!(N[3 * t + 2] < -1e-9)) continue;
    for (let s = 0; s < 3; s++) {
      const a = idx[3 * t + s], b = idx[3 * t + (s + 1) % 3];
      let u = -1, c = -1;                       // Nachbardreieck mit der Gegenkante b → a, c = sein dritter Punkt
      for (let e = start[a]; e < start[a + 1] && u < 0; e++) {
        const w = liste[e];
        if (w === t) continue;
        for (let r = 0; r < 3; r++) if (idx[3 * w + r] === b && idx[3 * w + (r + 1) % 3] === a) { u = w; c = idx[3 * w + (r + 2) % 3]; }
      }
      if (u < 0 || (N[3 * u + 2] < -1e-9 && u < t)) continue;   // zwei nach unten zeigende Nachbarn: einmal genügt
      const za = pos[3 * a + 2], zb = pos[3 * b + 2];
      if (za <= EPS && zb <= EPS) continue;
      let ex = pos[3 * b] - pos[3 * a], ey = pos[3 * b + 1] - pos[3 * a + 1], ez = zb - za;
      const el = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (!(Math.abs(ez) >= KANTE_FLACH * el)) continue;
      const qx = pos[3 * c] - pos[3 * a], qy = pos[3 * c + 1] - pos[3 * a + 1], qz = pos[3 * c + 2] - za;
      if (!(qx * N[3 * t] + qy * N[3 * t + 1] + qz * N[3 * t + 2] < -1e-6 * Math.sqrt(qx * qx + qy * qy + qz * qz))) continue;   // nicht konvex
      if (ez < 0) { ex = -ex; ey = -ey; ez = -ez; }
      const px = ex / ez, py = ey / ez, l1 = Math.hypot(N[3 * t], N[3 * t + 1]), l2 = Math.hypot(N[3 * u], N[3 * u + 1]);
      if (!(l1 > 1e-3 && l2 > 1e-3)) continue;
      const h1x = N[3 * t] / l1, h1y = N[3 * t + 1] / l1, h2x = N[3 * u] / l2, h2y = N[3 * u + 1] / l2, det = h1x * h2y - h1y * h2x;
      if (Math.abs(det) < 1e-9) continue;
      if ((px * h2y - py * h2x) / det < 0 || (h1x * py - h1y * px) / det < 0) continue;   // p außerhalb des Kegels
      const tn = Math.hypot(px, py);
      if (tn > tanMax) { tanMax = tn; const p = za < zb ? a : b; bei = [Math.hypot(pos[3 * p], pos[3 * p + 1]), Math.min(za, zb)]; }
    }
  }
  return { grad: Math.atan(tanMax) / GRAD, bei };
}

// Strahl (Start p, Richtung d, Länge 1) gegen Dreieck t → Abstand oder Infinity (Möller–Trumbore)
function strahlTrifft(pos, idx, t, px, py, pz, dx, dy, dz) {
  const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
  const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2], e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) < 1e-12) return Infinity;
  const sx = px - pos[a], sy = py - pos[a + 1], sz = pz - pos[a + 2], u = (sx * hx + sy * hy + sz * hz) / det;
  if (u < -1e-6 || u > 1 + 1e-6) return Infinity;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) / det;
  if (v < -1e-6 || u + v > 1 + 1e-6) return Infinity;
  const w = (e2x * qx + e2y * qy + e2z * qz) / det;
  return w > 1e-4 ? w : Infinity;
}

// kleinste Wandstärke der Wand-Körper (teil 0) an höchstens ≈ 40 000 Stichproben; Fächer in (Winkel, Höhe) beschleunigen die Suche
function wandstaerke(pos, idx, N, koerper, koerperVon, zMax) {
  const nT = idx.length / 3, FW = 360, FZ = Math.max(1, Math.ceil(zMax / 1.5)), WEIT = 4;
  const fach = (x, y, z) => ((Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * FW) % FW) + FW * klemme(Math.floor(z / zMax * FZ), 0, FZ - 1));
  let klein = Infinity, wandDa = false, bei = null;
  koerper.forEach((k, nr) => {
    if (k.teil !== 0) return;
    wandDa = true;
    // Dreiecke in Fächer legen (nach Mittelpunkt; gesucht wird in den Nachbarfächern mit)
    const zahlJe = new Uint32Array(FW * FZ + 1), mitte = new Float32Array(3 * k.dreiecke.length), fachVon = new Uint32Array(k.dreiecke.length);
    k.dreiecke.forEach((t, i) => {
      const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
      mitte[3 * i] = (pos[a] + pos[b] + pos[c]) / 3; mitte[3 * i + 1] = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3; mitte[3 * i + 2] = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      fachVon[i] = fach(mitte[3 * i], mitte[3 * i + 1], mitte[3 * i + 2]); zahlJe[fachVon[i] + 1]++;
    });
    for (let f = 0; f < FW * FZ; f++) zahlJe[f + 1] += zahlJe[f];
    const inhalt = new Uint32Array(k.dreiecke.length), voll = zahlJe.slice(0, FW * FZ);
    k.dreiecke.forEach((t, i) => { inhalt[voll[fachVon[i]]++] = t; });
    const schritt = Math.max(1, Math.floor(k.dreiecke.length / 40000));
    for (let i = 0; i < k.dreiecke.length; i += schritt) {
      const t = k.dreiecke[i], px = mitte[3 * i], py = mitte[3 * i + 1], pz = mitte[3 * i + 2];
      if (pz < 1.5 || pz > zMax - 1.5 || Math.abs(N[3 * t + 2]) > 0.9) continue;     // Bänder am Bett und am Rand: keine Wandfläche
      // nächster Treffer eines Strahls (Länge WEIT): Fächer entlang des Strahls (Anfang, Mitte, Ende) samt Nachbarn.
      // streifend > 0: Flächen, die der Strahl flacher trifft als dieser Kosinus, zählen nicht
      const strahl = (dx, dy, dz, streifend) => {
        let nah = Infinity; const gesehen = new Set();
        for (const anteil of [0, 0.5, 1]) {
          const f = fach(px + dx * anteil, py + dy * anteil, pz + dz * anteil), fw = f % FW, fz = (f - fw) / FW;
          for (let az = Math.max(0, fz - 1); az <= Math.min(FZ - 1, fz + 1); az++) {
            for (let aw = -2; aw <= 2; aw++) {
              const g = (fw + aw + FW) % FW + FW * az;
              if (gesehen.has(g)) continue;
              gesehen.add(g);
              for (let e = zahlJe[g]; e < zahlJe[g + 1]; e++) {
                const u = inhalt[e];
                if (u === t || (streifend && Math.abs(N[3 * u] * dx + N[3 * u + 1] * dy + N[3 * u + 2] * dz) < streifend * WEIT)) continue;
                const w = strahlTrifft(pos, idx, u, px, py, pz, dx, dy, dz); if (w < nah) nah = w;
              }
            }
          }
        }
        return nah * WEIT;
      };
      let stark = strahl(-N[3 * t] * WEIT, -N[3 * t + 1] * WEIT, -N[3 * t + 2] * WEIT, 0);
      // Geneigte Wand am Rand eines Durchbruchs: der Strahl senkrecht zur Haut tritt seitlich durch die Lochwand aus, obwohl die
      // Wand dort voll stark ist. Dann zählt die Stärke in der Druckschicht (waagerecht gemessen, auf „senkrecht zur Haut“
      // umgerechnet – bei einer ebenen Wand dasselbe Maß).
      const nw = Math.hypot(N[3 * t], N[3 * t + 1]);
      if (stark < klein && nw > 0.3 && nw < 0.9995) stark = Math.max(stark, nw * strahl(-N[3 * t] / nw * WEIT, -N[3 * t + 1] / nw * WEIT, 0, 0.3));
      if (stark < klein) { klein = stark; bei = [px, py, pz]; }
    }
  });
  return wandDa && Number.isFinite(klein) ? { mm: klein, bei } : null;
}

// Liegt p im Körper? Strahl senkrecht nach unten, Durchstöße zählen (nur Dreiecke aus „liste“).
// Stützprüfung im Raster: waagerechte Schnitte alle STUETZ_DZ. Je Winkelfach liefert ein Strahl von der Achse nach außen die
// Materialstrecken (Durchstoßpunkte der Haut, nach Richtung gezählt – so stören einander durchdringende Körper nicht). Jede
// Stelle mit Material braucht in der Schicht darunter Material im 45°-Kegel (seitlich höchstens STUETZ_DZ + Rasterspiel).
// → { ohne: Stellen ohne Stütze, bei: [r, z] der ersten }
const STUETZ_DZ = 1, STUETZ_Z0 = 0.3137, STUETZ_FACH = 1080, STUETZ_SPIEL = 0.3;
function stuetzProbe(pos, idx, N, zMax) {
  const nT = idx.length / 3, nA = STUETZ_FACH, dA = PI2 / nA, lagen = Math.max(0, Math.floor((zMax - STUETZ_Z0) / STUETZ_DZ) + 1), C = 24, M = 8;
  const co = new Float64Array(nA), si = new Float64Array(nA);
  for (let j = 0; j < nA; j++) { co[j] = Math.cos((j + 0.5) * dA); si[j] = Math.sin((j + 0.5) * dA); }
  // Dreiecke je Schicht (zMin ≤ Schnitthöhe < zMax)
  const von = new Int32Array(lagen + 1), lage = (z) => Math.ceil((z - STUETZ_Z0) / STUETZ_DZ);
  const spanne = (t, f) => {
    const a = pos[3 * idx[3 * t] + 2], b = pos[3 * idx[3 * t + 1] + 2], c = pos[3 * idx[3 * t + 2] + 2];
    const k1 = Math.min(lagen, lage(Math.max(a, b, c)));
    for (let k = Math.max(0, lage(Math.min(a, b, c))); k < k1; k++) f(k);
  };
  for (let t = 0; t < nT; t++) spanne(t, (k) => { von[k + 1]++; });
  for (let k = 0; k < lagen; k++) von[k + 1] += von[k];
  const liste = new Int32Array(von[lagen]), frei = von.slice(0, lagen);
  for (let t = 0; t < nT; t++) spanne(t, (k) => { liste[frei[k]++] = t; });
  const anz = new Uint8Array(nA), rr = new Float32Array(nA * C), vz = new Int8Array(nA * C);
  let iv = new Float32Array(nA * 2 * M), ivN = new Uint8Array(nA), alt = new Float32Array(nA * 2 * M), altN = new Uint8Array(nA);
  const P = [0, 0, 0, 0];
  let ohne = 0, bei = null;
  for (let k = 0; k < lagen; k++) {
    const zp = STUETZ_Z0 + k * STUETZ_DZ;
    anz.fill(0);
    for (let e = von[k]; e < von[k + 1]; e++) {
      const t = liste[e];
      let m = 0;
      for (let s = 0; s < 3 && m < 4; s++) {          // die beiden Kanten, die die Schnittebene kreuzen: immer von unten nach oben teilen
        let a = 3 * idx[3 * t + s], b = 3 * idx[3 * t + (s + 1) % 3];
        if ((pos[a + 2] > zp) === (pos[b + 2] > zp)) continue;
        if (pos[a + 2] > zp) { const x = a; a = b; b = x; }
        const u = (zp - pos[a + 2]) / (pos[b + 2] - pos[a + 2]);
        P[m++] = pos[a] + (pos[b] - pos[a]) * u; P[m++] = pos[a + 1] + (pos[b + 1] - pos[a + 1]) * u;
      }
      if (m < 4) continue;
      const ex = P[2] - P[0], ey = P[3] - P[1], w0 = Math.atan2(P[1], P[0]);
      let dw = Math.atan2(P[3], P[2]) - w0;
      if (dw > Math.PI) dw -= PI2; else if (dw < -Math.PI) dw += PI2;
      const j0 = Math.floor(Math.min(w0, w0 + dw) / dA) - 1, j1 = Math.floor(Math.max(w0, w0 + dw) / dA) + 1;
      for (let jj = j0; jj <= j1; jj++) {
        const j = ((jj % nA) + nA) % nA, c = co[j], s = si[j], D = s * ex - c * ey;
        if ((c * P[1] - s * P[0] < 0) === (c * P[3] - s * P[2] < 0) || D === 0) continue;
        const rho = (ex * P[1] - ey * P[0]) / D;
        if (!(rho > 0) || anz[j] >= C) continue;
        rr[j * C + anz[j]] = rho; vz[j * C + anz[j]++] = N[3 * t] * c + N[3 * t + 1] * s > 0 ? -1 : 1;
      }
    }
    for (let j = 0; j < nA; j++) {                     // Strecken je Fach: Durchstoßpunkte nach Radius ordnen, Material = Zähler > 0
      const o = j * C, n = anz[j];
      for (let a = 1; a < n; a++) { const r = rr[o + a], v = vz[o + a]; let b = a - 1; for (; b >= 0 && rr[o + b] > r; b--) { rr[o + b + 1] = rr[o + b]; vz[o + b + 1] = vz[o + b]; } rr[o + b + 1] = r; vz[o + b + 1] = v; }
      let drin = 0, m = 0;
      for (let a = 0; a < n && m < M; a++) {
        if (vz[o + a] > 0) { if (drin++ === 0) iv[(j * M + m) * 2] = rr[o + a]; } else if (drin > 0 && --drin === 0) { iv[(j * M + m) * 2 + 1] = rr[o + a]; m++; }
      }
      ivN[j] = m;
    }
    if (k > 0) {
      for (let j = 0; j < nA; j++) {
        for (let m = 0; m < ivN[j]; m++) {
          const r1 = iv[(j * M + m) * 2], r2 = iv[(j * M + m) * 2 + 1], teile = Math.max(1, Math.ceil((r2 - r1) / 0.75));
          for (let q = 0; q < teile; q++) {
            const r = r1 + (r2 - r1) * (q + 0.5) / teile, S = STUETZ_DZ + STUETZ_SPIEL + 0.5 * r * dA, weit = Math.max(1, Math.floor(S / (r * dA)));
            let gut = false;
            for (let d = 0; d <= weit && !gut; d++) {
              const quer = d * r * dA, rad = quer >= S ? 0 : Math.sqrt(S * S - quer * quer);
              for (let seite = d ? -1 : 1; seite <= 1 && !gut; seite += 2) {
                const jn = (j + seite * d + nA) % nA;
                for (let x = 0; x < altN[jn]; x++) if (r >= alt[(jn * M + x) * 2] - rad && r <= alt[(jn * M + x) * 2 + 1] + rad) { gut = true; break; }
              }
            }
            if (!gut) { ohne++; if (!bei) bei = [r, zp]; }
          }
        }
      }
    }
    const x = alt; alt = iv; iv = x; const y = altN; altN = ivN; ivN = y;
  }
  return { ohne, bei };
}

function imKoerper(pos, idx, liste, px, py, pz) {
  let treffer = 0;
  for (const t of liste) {
    const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
    const d1 = (px - pos[b]) * (pos[a + 1] - pos[b + 1]) - (pos[a] - pos[b]) * (py - pos[b + 1]);
    const d2 = (px - pos[c]) * (pos[b + 1] - pos[c + 1]) - (pos[b] - pos[c]) * (py - pos[c + 1]);
    const d3 = (px - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (py - pos[a + 1]);
    if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue;       // (x, y) außerhalb des Dreiecks
    const fl = d1 + d2 + d3;
    if (Math.abs(fl) < 1e-12) continue;                                                // senkrechtes Dreieck
    const z = (d2 * pos[a + 2] + d3 * pos[b + 2] + d1 * pos[c + 2]) / fl;
    if (z < pz) treffer++;
  }
  return treffer % 2 === 1;
}

// Durchdringen die Körper einander zu einem Teil? Probe: Punkte 0,3 mm unter der Oberfläche von A, die auch in B liegen.
function einTeil(pos, idx, N, koerper) {
  const n = koerper.length, gruppe = koerper.map((_, i) => i), finde = (i) => (gruppe[i] === i ? i : (gruppe[i] = finde(gruppe[i])));
  for (let ia = 0; ia < n; ia++) {
    for (let ib = 0; ib < n; ib++) {
      if (ia === ib || finde(ia) === finde(ib)) continue;
      const A = koerper[ia], B = koerper[ib];
      if (A.dreiecke.length > B.dreiecke.length) continue;                              // der kleinere Körper liefert die Probepunkte
      if (A.min[0] > B.max[0] || B.min[0] > A.max[0] || A.min[1] > B.max[1] || B.min[1] > A.max[1]) continue;
      // nur Dreiecke von B, die unter der Oberkante von A beginnen und A in der Draufsicht berühren
      const liste = B.dreiecke.filter((t) => {
        const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
        return Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) <= A.zMax && Math.max(pos[a], pos[b], pos[c]) >= A.min[0] && Math.min(pos[a], pos[b], pos[c]) <= A.max[0]
          && Math.max(pos[a + 1], pos[b + 1], pos[c + 1]) >= A.min[1] && Math.min(pos[a + 1], pos[b + 1], pos[c + 1]) <= A.max[1];
      });
      const schritt = Math.max(1, Math.floor(A.dreiecke.length / 600));
      for (let i = 0; i < A.dreiecke.length; i += schritt) {
        const t = A.dreiecke[i], a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
        const px = (pos[a] + pos[b] + pos[c]) / 3 - 0.3 * N[3 * t] + 1.3e-4, py = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - 0.3 * N[3 * t + 1] + 0.7e-4, pz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - 0.3 * N[3 * t + 2];
        if (imKoerper(pos, idx, A.dreiecke, px, py, pz) && imKoerper(pos, idx, liste, px, py, pz)) { gruppe[finde(ia)] = finde(ib); break; }
      }
    }
  }
  return koerper.every((_, i) => finde(i) === finde(0));
}

// ---------------------------------------------------------------------------
// 10. STL (binär, Millimeter, Drucklage): 80 Byte Kopf, Anzahl, je Dreieck Normale + 3 Punkte + 2 Byte → 84 + 50 · Dreiecke
// ---------------------------------------------------------------------------
export function stlBinaer(netz, name = '') {
  const { pos, idx } = netz, nT = idx.length / 3, aus = new Uint8Array(84 + 50 * nT), sicht = new DataView(aus.buffer);
  const kopf = `formsam Lampenschirm ${String(name).replace(/[^\x20-\x7e]/g, '?')}`.slice(0, 79);
  for (let i = 0; i < kopf.length; i++) aus[i] = kopf.charCodeAt(i);
  sicht.setUint32(80, nT, true);
  for (let t = 0, o = 84; t < nT; t++, o += 50) {
    const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    sicht.setFloat32(o, nx / l, true); sicht.setFloat32(o + 4, ny / l, true); sicht.setFloat32(o + 8, nz / l, true);
    for (let k = 0; k < 3; k++) { const p = 3 * idx[3 * t + k]; sicht.setFloat32(o + 12 + 12 * k, pos[p], true); sicht.setFloat32(o + 16 + 12 * k, pos[p + 1], true); sicht.setFloat32(o + 20 + 12 * k, pos[p + 2], true); }
  }
  return aus;
}

// ---------------------------------------------------------------------------
// 11. Inspirationen: 12 kuratierte Schirme für die Seite – [{ id, name, satz, cfg }], cfg normalisiert, Farb-ID aus der
//     Standard-Palette des Shops. Die Kennung (a–z und Bindestrich) ist Teil der Bild-Dateinamen: wer eine Idee ändert, lässt
//     danach tools/lampen-bilder.mjs laufen. Auswahl: 11 Formen, alle drei Familien (6 gefaltet, 3 Relief, 3 durchbrochen),
//     mit und ohne Drall, Ø 160 … 240 mm, zwölf Farben (hell fürs Relief, dunkel und metallisch für die durchbrochenen).
//     Maße so gewählt, dass ein Leuchtmittel in üblicher Größe nicht herausschaut und die Tiefe nicht begrenzt wird (Test F).
// ---------------------------------------------------------------------------
export const INSPIRATIONEN = Object.freeze([
  { id: 'faltenkegel', name: 'Faltenkegel', satz: 'Der klassische Kegel mit scharfen Plisseefalten.',
    cfg: { form: 'kegel', d: 220, h: 160, oberflaeche: 'plissee', anzahl: 48, tiefe: 4, drall: 0, farbe: 'salbei' } },
  { id: 'wellenglocke', name: 'Wellenglocke', satz: 'Eine Glocke mit weichen Rippen, die von der Fassung bis zum Rand laufen.',
    cfg: { form: 'glocke', d: 200, h: 180, oberflaeche: 'rippen', anzahl: 20, tiefe: 3, drall: 0, farbe: 'kirschrot' } },
  { id: 'windrad', name: 'Windrad', satz: 'Schräge Lamellen drehen sich um den bauchigen Schirm – wie die Flügel eines Windrads.',
    cfg: { form: 'zwiebel', d: 190, h: 210, oberflaeche: 'lamellen', anzahl: 32, tiefe: 4, drall: 30, farbe: 'terrakotta' } },
  { id: 'duenenkugel', name: 'Dünenkugel', satz: 'Weiche Wellen schwingen über die Kugel, wie vom Wind geformt.',
    cfg: { form: 'kugel', d: 200, h: 170, oberflaeche: 'duene', anzahl: 18, tiefe: 3.5, drall: 0, dichte: 3, farbe: 'sand' } },
  { id: 'sanduhr', name: 'Sanduhr', satz: 'Eine schlanke Taille, rundum mit ruhigen, waagrechten Ringen.',
    cfg: { form: 'taille', d: 180, h: 210, oberflaeche: 'ringe', anzahl: 14, tiefe: 3, farbe: 'staubblau' } },
  { id: 'kristall', name: 'Kristall', satz: 'Kantige Facetten wie bei einem geschliffenen Stein – unser kleinster Vorschlag.',
    cfg: { form: 'tulpe', d: 160, h: 190, oberflaeche: 'facetten', anzahl: 8, dichte: 4, farbe: 'lavendel' } },
  { id: 'honigwabe', name: 'Honigwabe', satz: 'Sechsecke wie in einem Bienenstock, als feines Relief rund um den Tropfen.',
    cfg: { form: 'tropfen', d: 180, h: 220, oberflaeche: 'waben', anzahl: 16, tiefe: 1.3, farbe: 'senf' } },
  { id: 'zellenlaterne', name: 'Zellenlaterne', satz: 'Unregelmäßige Zellen wie Blattadern überziehen die Laterne – keine gleicht der anderen.',
    cfg: { form: 'laterne', d: 200, h: 190, oberflaeche: 'zellen', tiefe: 1.3, dichte: 3, farbe: 'elfenbein' } },
  { id: 'korbtrommel', name: 'Korbtrommel', satz: 'Breite Bänder, gekreuzt wie bei einem geflochtenen Korb.',
    cfg: { form: 'trommel', d: 200, h: 160, oberflaeche: 'flechtwerk', anzahl: 14, tiefe: 1.3, drall: 45, farbe: 'mokka' } },
  { id: 'netzkuppel', name: 'Netzkuppel', satz: 'Ein offenes Rautennetz aus zwei gegenläufigen Wendeln – du siehst durch den Schirm hindurch.',
    cfg: { form: 'kuppel', d: 240, h: 170, oberflaeche: 'netz', anzahl: 20, dichte: 3, farbe: 'graphit' } },
  { id: 'sternenhimmel', name: 'Sternenhimmel', satz: 'Kleine Funken in versetzten Reihen, zur Öffnung hin größer, verteilt über drei Stufen.',
    cfg: { form: 'stufen', d: 230, h: 160, stufen: 3, oberflaeche: 'sterne', anzahl: 40, dichte: 3, farbe: 'graphit' } },   // Graphit statt Tiefschwarz: das gibt es auf Prod nicht (Dez. 2026)
  { id: 'lichtstreifen', name: 'Lichtstreifen', satz: 'Schlanke, leicht geneigte Schlitze in zwei Reihen öffnen den Schirm rundum.',
    cfg: { form: 'tulpe', d: 200, h: 200, oberflaeche: 'schlitze', anzahl: 28, drall: 15, dichte: 2, farbe: 'kupfer' } },
].map((i) => Object.freeze({ ...i, cfg: Object.freeze(normalisiere(i.cfg)) })));
