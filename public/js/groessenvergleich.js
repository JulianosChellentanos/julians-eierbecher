// formsam — Größenvergleich im Konfigurator (Chip „Größe“ auf der Bühne, app.js). Julian (05.12.2026): „Es reicht ein Front Bild
// in dem die Person einfach als Skizze die Silhouette der aktuellen Vase in der Handfläche stehen hat.“ — also 2D statt 3D: eine ruhige
// Bleistift-Skizze einer 1,70 m großen Person (Vorderansicht, gesichtslos), die die aktuelle Vase im Maßstab 1:1 auf der flachen Hand hält.
// Alles in Millimetern: die Person ist für 1700 mm gezeichnet (Füße bei y = 0, x = 0 Körpermitte, y nach oben) und wird mit person/1700
// skaliert; die Vase ist die echte Außenhülle r(y) des aktuellen Modells (huelle) und wird nie skaliert. Ihr Fuß steht genau auf der
// Handfläche (HAND), die Finger krümmen sich erst neben dem breitesten Fuß.
// Reine Funktionen ohne DOM und ohne three.js (in node prüfbar: tools/test-groessenvergleich.mjs):
//   huelle(teile)           radiale Hüllkurve r(y) je Höhenband aus den Eckpunkten der Meshes (Becher, ggf. Untersetzer mit y-Versatz)
//   groessenSkizze(opts)    SVG-Text (role="img", deutscher Name als <title>, gleiche Eingaben → gleicher Text: fester Zufall je Linie)
//   vergleichsText(opts)    Name der Zeichnung für Screenreader
// Bildfläche: app.js übergibt die Größe der Zeichenfläche (box, CSS-px) — daraus folgen Ausschnitt (ganze Person oder bis zur Hüfte, wenn
// die Fläche dafür zu niedrig ist), Schriftgröße (schrift px, auch am Handy ≥ 11 px) und der feste Bildrahmen: Er hält Platz für die
// größte Vase und die längste Beschriftung frei, damit die Person beim Wechsel der Vase nicht springt.
// Herkunft: Prototyp „Bleistift-Skizze“ (Variante b des Entwurfs vom 05.12.2026) mit den Verbesserungen aus dem Vergleich der drei
// Entwürfe: gleich dicke Striche (vector-effect), Beschriftung in voller Tinte, Öffnung der Vase als Ellipse, Kontur mit ≥ 3:1 gegen den
// Grund, Glättung der Hülle (Median + Binomial), Rückfall auf einen Zylinder ohne Profil, etwas schmalere Schultern, schlankere Hand.

const n1 = (v) => Math.round(v * 10) / 10;
const klemme = (v, a, b) => Math.min(b, Math.max(a, v));
const weich = (a, b, v) => { const t = klemme((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------
// Person (1700 mm): Linien als Punktfolgen x,y. z: geschlossen, j: Zitterstärke (mm), o: Deckkraft
// ---------------------------------------------------------------------------
const L = (z, j, o, ...p) => ({ z, j, o, p });
const Lp = (z, j, o, q) => ({ z, j, o, p: q.flat() });
export const PERSON_MM = 1700;
export const HAND = 1146;             // Höhe der Handfläche (Standfläche der Vase) bei 1700 mm
const HG = 466;                       // Handgelenk (x, oben)
const SCHMAL = 10;                    // Schultern je Seite schmaler als im Prototyp (≈ 370 statt 390 mm)

const KOERPER = {
  kopf: L(1, 1.2, 1, 0, 1700, 40, 1694, 63, 1675, 73, 1645, 75, 1612, 72, 1578, 66, 1550, 56, 1524, 41, 1503, 22, 1490, 0, 1487, -22, 1490, -41, 1503,
    -56, 1524, -66, 1550, -72, 1578, -75, 1612, -73, 1645, -63, 1675, -40, 1694),
  ohrL: L(0, 0.6, 0.6, -72, 1596, -80, 1588, -81, 1568, -73, 1556),
  ohrR: L(0, 0.6, 0.6, 72, 1596, 80, 1588, 81, 1568, 73, 1556),
  // Hals → Schulter → Ärmel außen
  schulterL: L(0, 1.2, 1, -34, 1502, -37, 1478, -41, 1454, -56, 1436, -96, 1421, -142, 1408, -182, 1395, -210, 1381, -228, 1360, -237, 1330, -242, 1290, -245, 1255, -247, 1232),
  schulterR: L(0, 1.2, 1, 34, 1502, 37, 1478, 41, 1454, 56, 1436, 96, 1421, 142, 1408, 182, 1395, 212, 1381, 232, 1360, 245, 1330, 254, 1295, 261, 1265, 267, 1240),
  kragen: L(0, 0.8, 0.8, -46, 1440, -26, 1421, 0, 1415, 26, 1421, 46, 1440),
  saumArmL: L(0, 0.8, 0.9, -247, 1232, -198, 1226, -149, 1222),
  aermelL: L(0, 0.8, 0.8, -149, 1222, -149, 1246, -154, 1264),
  saumArmR: L(0, 0.8, 0.9, 267, 1240, 218, 1227, 169, 1214),
  aermelR: L(0, 0.8, 0.8, 169, 1214, 165, 1240, 158, 1260),
  // T-Shirt-Seiten (kommen unter den Armen hervor), Saum; sparsame Falten an Shirt und Hose
  seiteL: L(0, 1.2, 0.95, -151, 1196, -148, 1130, -145, 1062, -148, 1000, -154, 940, -158, 876),
  seiteR: L(0, 1.2, 0.95, 157, 1256, 152, 1196, 148, 1130, 145, 1066, 150, 1000, 160, 940, 173, 892),
  saum: L(0, 1, 0.95, -159, 874, -100, 872, 0, 877, 100, 885, 174, 891),
  falteR: L(0, 0.6, 0.45, 136, 1222, 112, 1196, 94, 1182),
  falteSaum: L(0, 0.6, 0.4, -146, 914, -126, 906, -112, 904),
  falteTaille: L(0, 0.6, 0.4, 150, 1006, 134, 996, 118, 998),
  falteSchritt: L(0, 0.6, 0.38, 16, 752, 38, 786, 58, 810),
  falteKnie1: L(0, 0.5, 0.35, -42, 544, -32, 534, -20, 528),
  falteKnie2: L(0, 0.5, 0.3, -46, 474, -36, 466, -24, 462),
  bruchL: L(0, 0.5, 0.35, -132, 122, -110, 113, -86, 119),
  bruchR: L(0, 0.5, 0.35, 16, 120, 40, 112, 64, 119),
  // Hängender Arm, Daumenseite zum Betrachter: schlanke Hand, Fingerspitzen leicht zum Oberschenkel gekrümmt
  armL: L(0, 1.2, 1, -239, 1228, -241, 1180, -240, 1132, -237, 1090, -240, 1050, -246, 1005, -246, 955, -241, 905, -236, 864, -239, 836, -241, 806, -240, 776,
    -236, 748, -229, 724, -220, 706, -210, 696, -202, 698, -198, 708, -197, 740, -196, 772, -197, 806, -198, 836, -197, 862, -196, 898, -191, 946, -184, 996,
    -176, 1046, -171, 1086, -166, 1124, -158, 1172, -150, 1220),
  // Daumen: eigene kurze Linie vorn auf der Hand (statt der Innenstriche, die die Hand wie einen Fäustling wirken ließen)
  daumenL: L(0, 0.4, 0.65, -198, 846, -204, 824, -209, 802, -212, 786, -210, 777, -205, 776),
};
const SCHRAFFUR_KOERPER = [[-30, 1462, 16, 4, 13, 3], [124, 1176, 22, 8, 1, -26], [296, 1038, 12, 5, 26, 10]];

// Beine (Hose) aus der Achse Hüfte → Knie → Saum: rechts Standbein unter dem Körper, links locker und etwas nach außen gestellt.
// Rein: gibt Linien, Schraffur und die Innenkante zurück (nichts wird beim Laden an gemeinsame Listen gehängt)
const BREITE = [[0, 76], [0.25, 72], [0.45, 63], [0.52, 60], [0.7, 57], [0.88, 54], [1, 53]];
function bein(name, H, K, F, aussen, dreh) {
  const A = (t) => (t < 0.5 ? [H[0] + (K[0] - H[0]) * t * 2, H[1] + (K[1] - H[1]) * t * 2] : [K[0] + (F[0] - K[0]) * (t * 2 - 1), K[1] + (F[1] - K[1]) * (t * 2 - 1)]);
  const w = (t) => { const i = Math.max(1, BREITE.findIndex((b) => b[0] >= t)), [t0, w0] = BREITE[i - 1], [t1, w1] = BREITE[i]; return w0 + (w1 - w0) * (t - t0) / (t1 - t0); };
  const rand = (t, se) => { const a = A(Math.max(0, t - 0.04)), b = A(Math.min(1, t + 0.04)), l = Math.hypot(b[0] - a[0], b[1] - a[1]), p = A(t); return [p[0] + (a[1] - b[1]) / l * w(t) * se, p[1] + (b[0] - a[0]) / l * w(t) * se]; };
  const f = A(1), v = (x, y) => [f[0] + x + dreh * (1 - y / 76), y];
  return {
    linien: {
      ['bein' + name]: Lp(0, 1.4, 1, [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 1].map((t) => rand(t, aussen))),
      ['saum' + name]: Lp(0, 0.8, 0.9, [rand(1, aussen), [f[0], f[1] - 5], rand(1, -aussen)]),
      // Schuh von vorn: oben schmal (Zunge), unten breit mit runder Kappe — keine Zehenkappen-Linie mehr (wirkte wie ein Holzschuh)
      ['schuh' + name]: Lp(0, 0.8, 0.9, [[-44, 76], [-51, 56], [-57, 34], [-60, 17], [-57, 6], [-47, 1], [-4, 0], [40, 1], [50, 6], [54, 17], [52, 34], [46, 56], [40, 76]].map((q) => v(...q))),
      ['sohle' + name]: Lp(0, 0.5, 0.3, [[-58, 12], [-3, 10], [52, 12]].map((q) => v(...q))),
    },
    schraffur: [0.27, 0.32, 0.37, 0.42].map((t) => { const e = rand(t, 1); return [e[0] - 20, e[1] - 16, 16, 1, 0, 0]; }),
    innen: [0.24, 0.38, 0.5, 0.62, 0.75, 0.88, 1].map((t) => rand(t, -aussen)),
  };
}
const BEIN_L = bein('L', [-78, 876], [-76, 486], [-106, 84], -1, -10), BEIN_R = bein('R', [98, 888], [68, 484], [42, 82], 1, 3);

// Formkorrektur (einmal beim Laden, rein): Schultern und Oberkörper je Seite um SCHMAL schmaler — die Taille setzt sich dadurch leicht
// ab, Kopf und Beine bleiben. Gilt für alle Linien, die Schraffur und den haltenden Arm samt Hand (gleiche Verschiebung → die Vase bleibt
// auf der Hand)
function form(x, y) {
  const f = weich(900, 1050, y) * (1 - weich(1470, 1500, y)) * klemme((Math.abs(x) - 45) / 90, 0, 1);
  return [x - Math.sign(x) * SCHMAL * f, y];
}
const geformt = (l) => { const p = []; for (let i = 0; i < l.p.length; i += 2) p.push(...form(l.p[i], l.p[i + 1])); return { ...l, p }; };
const PERSON = Object.freeze(Object.fromEntries(Object.entries({
  ...KOERPER, ...BEIN_L.linien, ...BEIN_R.linien,
  schritt: Lp(0, 1.2, 1, [...BEIN_L.innen.slice().reverse(), [-2, 762], [3, 772], [9, 764], ...BEIN_R.innen]),
}).map(([k, l]) => [k, geformt(l)])));
const SCHRAFFUR = Object.freeze([...SCHRAFFUR_KOERPER, ...BEIN_L.schraffur, ...BEIN_R.schraffur].map(([x, y, ...r]) => [...form(x, y), ...r]));

// Haltender Arm: Oberarm 10° abgespreizt, Unterarm steigend, Handgelenk abgeknickt → Handfläche waagrecht (Kleinfingerseite vorn).
// xs = Stelle (Personen-mm, vor der Formkorrektur), ab der sich die Finger krümmen — dort endet die flache Standfläche
const armR = (xs) => [
  L(0, 1.2, 1, 255, 1233, 256, 1183, 262, 1133, 266, 1112, 270, 1105, 300, 1111, 332, 1117, 400, 1131, 440, 1137, HG, 1141, 478, 1144.4, 492, HAND),
  L(0, 1.2, 1, 159, 1216, 170, 1167, 181, 1119, 191, 1080, 196, 1052, 207, 1031, 228, 1018, 256, 1016, 284, 1027, 349, 1052, 415, 1077, 473, 1098),
  // Hand: Ballen flach bis xs (dort steht die Vase, kaum Zittern), dann hochgebogene Finger, Handrücken unten
  L(0, 0.15, 1, 492, HAND, 520, HAND, xs - 20, HAND, xs, HAND + 0.5, xs + 22, HAND + 3, xs + 40, HAND + 11, xs + 53, HAND + 22, xs + 60, HAND + 30, xs + 67, HAND + 27,
    xs + 69, HAND + 18, xs + 64, HAND + 10, xs + 57, HAND + 4.5, xs + 51, HAND + 1, xs + 48, HAND - 4, xs + 40, HAND - 10, xs + 22, HAND - 19, xs + 4, HAND - 26,
    xs - 12, HAND - 30, 540, HAND - 32, 510, HAND - 36, 492, HAND - 40, 481, HAND - 45, 473, 1098),
  L(0, 0.4, 0.5, 477, 1139, 480, 1129, 481, 1119),
  L(0, 0.5, 0.55, xs - 6, HAND - 14, xs + 18, HAND - 8, xs + 34, HAND - 1, xs + 45, HAND + 4, xs + 50, HAND + 1),
].map(geformt);
const XC0 = HG + 60;                  // Vasenmitte über dem Handballen (Personen-mm, vor der Formkorrektur)
const FINGER = 69;                    // Fingerspitze: so weit rechts von xs

// Zufall mit festem Startwert (mulberry32) — gleiche Ausgabe bei jedem Aufruf
const zufall = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const saat = (txt) => [...String(txt)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

// Glatte Kurve (Catmull-Rom → Bézier) durch Punkte [[x,y],…]
function kurve(p, zu) {
  const n = p.length, P = (i) => (zu ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${n1(p[0][0])} ${n1(p[0][1])}`;
  for (let i = 0; i < (zu ? n : n - 1); i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), e = P(i + 2);
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return zu ? d + 'Z' : d;
}

// Bleistift: Hauptzug (offene Linien als zwei überlappende Züge — Mitte satter, Enden heller) + feiner, versetzter Nachzug über einen Teil
// der Linie, der leicht über die Enden schießt. Strichstärken in CSS-px (vector-effect: gleich dick auf jeder Bühnengröße).
const VE = ' vector-effect="non-scaling-stroke"';
const STRICH = 1.1;
function zug(linie, name, xy) {
  const r = zufall(saat(name)), j = linie.j, pts = [];
  for (let i = 0; i < linie.p.length; i += 2) pts.push([linie.p[i], linie.p[i + 1]]);
  const wackel = (q, k, dx, dy) => q.map(([x, y]) => xy(x + dx + (r() - 0.5) * 2 * j * k, y + dy + (r() - 0.5) * 2 * j * k));
  const n = pts.length, von = linie.z || n < 4 ? 0 : Math.floor(r() * n * 0.3), bis = linie.z || n < 4 ? n : n - Math.floor(r() * n * 0.3);
  const teil = pts.slice(von, bis);
  if (!linie.z) for (const [i, k] of [[0, 1], [teil.length - 1, teil.length - 2]]) {
    const [x0, y0] = teil[i], [x1, y1] = teil[k], l = Math.hypot(x0 - x1, y0 - y1) || 1, e = 2 + r() * 4;
    teil[i] = [x0 + (x0 - x1) / l * e, y0 + (y0 - y1) / l * e];
  }
  const a = wackel(pts, 1, 0, 0), b = wackel(teil, 1.5, (r() - 0.5) * 3 * j, (r() - 0.5) * 3 * j);
  const sw = `stroke-width="${n1(STRICH * (0.9 + r() * 0.2) * 100) / 100}"`, o = linie.o * (0.74 + r() * 0.16);
  const haupt = linie.z || n < 5 ? `<path d="${kurve(a, linie.z)}" ${sw} opacity="${n1(o * 100) / 100}"${VE}/>`
    : [a.slice(0, Math.ceil(n * 0.72)), a.slice(Math.floor(n * 0.28))].map((q) => `<path d="${kurve(q)}" ${sw} opacity="${n1(o * 62) / 100}"${VE}/>`).join('');
  return haupt + `<path d="${kurve(b, linie.z)}" stroke-width="${n1(STRICH * 5) / 10}" opacity="${n1(linie.o * (0.36 + r() * 0.14) * 100) / 100}"${VE}/>`;
}

// Personen-mm → SVG (y nach unten), Kopf leicht zur Vase geneigt (um den Halsansatz)
const abb = (s) => {
  const P = (x, y) => [x * s, -y * s];
  const Pk = (x, y) => { const t = klemme((y - 1450) / 40, 0, 1) * -0.05, yy = y - 1460; return P(x * Math.cos(t) - yy * Math.sin(t), 1460 + x * Math.sin(t) + yy * Math.cos(t)); };
  return { P, Pk };
};
const punkte = (l) => { const q = []; for (let i = 0; i < l.p.length; i += 2) q.push([l.p[i], l.p[i + 1]]); return q; };

// Die Striche der Person ändern sich nur mit der Größe (person) — die Hand zusätzlich mit xs. Beides gemerkt (ein Regler-Zug baut sonst
// jedes Mal ≈ 30 KB Pfade neu); kleine Ablage, die sich selbst leert
const ABLAGE = new Map();
const gemerkt = (key, f) => { if (!ABLAGE.has(key)) { if (ABLAGE.size > 40) ABLAGE.clear(); ABLAGE.set(key, f()); } return ABLAGE.get(key); };

function personStriche(s) {
  return gemerkt(`p${s}`, () => {
    const { P, Pk } = abb(s);
    let striche = '';
    for (const [name, l] of Object.entries(PERSON)) striche += zug(l, name, /kopf|ohr|schulter/.test(name) ? Pk : P);
    // Haar: steile Schraffur oberhalb eines weichen Haaransatzes, auf den Kopf beschnitten (kurz, ungescheitelt)
    let haar = '';
    const rh = zufall(5), ansatz = (x) => 1598 + 40 * (1 - ((x - 12) / 82) ** 2), dx = Math.cos(1), dy = Math.sin(1);
    for (let c = -170; c < 80; c += 9.5) {
      let px = c, py = 1560;
      for (let k = rh() * 6; k < 400 && py < ansatz(px); k++) { px = c + k * dx; py = 1560 + k * dy; }
      const len = 90 + rh() * 140, [a0, b0] = Pk(px, py), [a1, b1] = Pk(px + dx * len, py + dy * len);
      haar += `M${n1(a0)} ${n1(b0)}L${n1(a1)} ${n1(b1)}`;
    }
    const kopf = kurve(punkte(PERSON.kopf).map(([x, y]) => Pk(x, y)), true);
    let schraffur = '';
    SCHRAFFUR.forEach(([x, y, len, n, ax, ay], k) => {
      const r = zufall(k + 11);
      for (let i = 0; i < n; i++) {
        const f = len * (0.8 + r() * 0.4), [x0, y0] = P(x + i * ax + (r() - 0.5) * 3, y + i * ay), [x1, y1] = P(x + i * ax + f, y + i * ay + f);
        schraffur += `M${n1(x0)} ${n1(y0)}L${n1(x1)} ${n1(y1)}`;
      }
    });
    return { striche, haar, kopf, schraffur };
  });
}
function handStriche(s, xs) {
  return gemerkt(`h${s}|${xs}`, () => {
    const { P, Pk } = abb(s), arm = armR(xs);
    const striche = arm.map((l, i) => zug(l, 'armR' + i, P)).join('');
    // Zarte Lasur: Teilflächen deckend in einer Gruppe mit Deckkraft → gleichmäßige Fläche ohne Überlappungen
    const [arm0, arm1, hand] = arm;
    const flaechen = [
      [...punkte(PERSON.schulterL), ...punkte(PERSON.saumArmL), ...punkte(PERSON.seiteL), ...punkte(PERSON.saum), ...punkte(PERSON.seiteR).reverse(), ...punkte(PERSON.saumArmR).reverse(), ...punkte(PERSON.schulterR).reverse()],
      punkte(PERSON.armL), [...punkte(arm0), ...punkte(hand), ...punkte(arm1).reverse()], [...punkte(PERSON.beinL), ...punkte(PERSON.schritt), ...punkte(PERSON.beinR).reverse()], punkte(PERSON.schuhL), punkte(PERSON.schuhR),
    ].map((q) => `<path d="M${q.map(([x, y]) => Pk(x, y).map(n1).join(' ')).join('L')}Z"/>`).join('') + `<path d="${personStriche(s).kopf}"/>`;
    return { striche, flaechen };
  });
}

// ---------------------------------------------------------------------------
// Farben (WCAG-Luminanz) und Texte
// ---------------------------------------------------------------------------
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((v) => Math.round(klemme(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Grund = ungünstigster Ton der Zeichenfläche dort, wo die Vase steht (css: Verlauf von .stage-vergleich bzw. .dark .stage-vergleich) —
// hell der 55-%-Stopp (zur Mitte hin heller, die Kontur wird dunkel gemischt), dunkel die Mitte, der hellste Stopp (die Kontur wird hell
// gemischt); Tinte der Striche, Schrift der Beschriftung (voll, ≥ 7:1 gegen jeden Stopp)
export const FARBEN = {
  hell: { grund: '#f4efe7', tinte: '#4b463f', schrift: '#1c1b19', schrift2: '#3a3834', lasur: '#fffdf8', lasurO: 0.6, ziel: '#2a2620' },
  dunkel: { grund: '#535747', tinte: '#dce1cd', schrift: '#fafaf5', schrift2: '#dce1cd', lasur: '#e4e8d6', lasurO: 0.05, ziel: '#f4f6ec' },
};
/** Kontur der Vase: aus der Vasenfarbe zum Dunklen (heller Grund) bzw. Hellen (dunkler Grund) gemischt, bis sie ≥ 3:1 gegen den Grund hat */
export function konturFarbe(farbe, dunkel = false) {
  const T = FARBEN[dunkel ? 'dunkel' : 'hell'];
  for (const t of [0.3, 0.45, 0.6, 0.75, 0.9]) { const c = mix(farbe, T.ziel, t); if (kontrast(c, T.grund) >= 3) return c; }
  return T.ziel;
}
/** „18 cm“, „17,5 cm“ — eine Nachkommastelle nur, wenn nötig (auf ganze mm gerundet) */
export const cmText = (mm) => `${String(Math.round(mm) / 10).replace('.', ',')} cm`;
const personText = (mm) => `${(mm / 1000).toFixed(2).replace('.', ',')} m`;
// grobe Textbreite (Inter/Systemschrift) in em — reicht, um Platz für die Beschriftung freizuhalten (mit Zugabe)
const breiteText = (t, fs) => [...t].reduce((s, c) => s + (/[0-9]/.test(c) ? 0.62 : { ',': 0.28, ' ': 0.27, m: 0.87, c: 0.53, 'Ø': 0.8 }[c] ?? 0.6), 0) * fs * 1.06;
const DING = { vase: ['deine Vase', 'Vase'], eierbecher: ['deinen Eierbecher', 'Eierbecher'] };

/** Name der Zeichnung, nur als <title> (ein gleiches aria-label daneben läse der Screenreader doppelt, als Name und als Beschreibung):
 *  „Größenvergleich: Eine 1,70 m große Person hält deine Vase (18 cm hoch, Ø 10 cm) auf der Handfläche.“ */
export function vergleichsText({ hoehe, breite, person = PERSON_MM, produkt = 'vase', untersetzer = false } = {}) {
  const ding = (DING[produkt] || DING.vase)[0] + (untersetzer ? ' samt Untersetzer' : '');
  const masse = [hoehe > 0 ? `${cmText(hoehe)} hoch` : '', breite > 0 ? `Ø ${cmText(breite)}` : ''].filter(Boolean).join(', ');
  return `Größenvergleich: Eine ${personText(person)} große Person hält ${ding}${masse ? ` (${masse})` : ''} auf der Handfläche.`;
}

// ---------------------------------------------------------------------------
// Silhouette aus dem Modell
// ---------------------------------------------------------------------------
/**
 * Radiale Hüllkurve: je Höhenband der größte Abstand eines Eckpunkts von der Drehachse (wie „Ø“ im Konfigurator: geometry.js maxDiameter).
 * teile = [{ pos: Float32Array (x,y,z …), dy: Versatz in y }] — der Becher steht im Konfigurator um saucerLift() angehoben im Untersetzer.
 * Bänder ohne Eckpunkt (grobes Netz) werden zwischen den Nachbarn ergänzt. Rückgabe { profil: [[y, r] …] ab y = 0, hoehe, breite } (mm)
 * oder null ohne Punkte. Für gedrehte und gerippte Formen ist die Hülle etwas breiter als die echte Vorderansicht (die Rippen stehen
 * nicht alle am Rand) — für einen Größenvergleich passt genau das Maß, das auch der Konfigurator als „Ø“ nennt.
 */
export function huelle(teile, baender = 140) {
  let y0 = Infinity, y1 = -Infinity;
  for (const { pos, dy = 0 } of teile || []) for (let i = 1; i < (pos?.length || 0); i += 3) { const y = pos[i] + dy; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!(y1 > y0)) return null;
  const n = Math.max(2, Math.round(baender)), k = n / (y1 - y0), r2 = new Float64Array(n + 1).fill(-1);
  for (const { pos, dy = 0 } of teile) {
    for (let i = 0; i < pos.length; i += 3) {
      const b = Math.round((pos[i + 1] + dy - y0) * k), q = pos[i] * pos[i] + pos[i + 2] * pos[i + 2];
      if (q > r2[b]) r2[b] = q;
    }
  }
  const r = [...r2].map((q) => (q < 0 ? NaN : Math.sqrt(q)));
  for (let b = 0; b <= n; b++) {
    if (!Number.isNaN(r[b])) continue;
    let a = b - 1, c = b + 1;
    while (a >= 0 && Number.isNaN(r[a])) a--;
    while (c <= n && Number.isNaN(r[c])) c++;
    r[b] = a < 0 ? r[c] : c > n ? r[a] : r[a] + (r[c] - r[a]) * (b - a) / (c - a);
  }
  const rMax = Math.max(...r);
  return { profil: r.map((v, b) => [n1(b / k), n1(v)]), hoehe: n1(y1 - y0), breite: Math.round(rMax * 200) / 100 };
}

/** Profil für die Zeichnung: geprüft, auf die Höhe gestreckt, Median aus 3 (einzelne Einbrüche) + Binomial ±3 (Treppen); Fuß- und
 *  Randradius bleiben exakt. Ohne brauchbares Profil (< 2 Punkte): schlichter Zylinder aus Höhe und Breite */
function vasenProfil(profil, hoehe, breite) {
  let pr = (Array.isArray(profil) ? profil : []).filter((q) => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1]) && +q[1] >= 0)
    .map((q) => [+q[0], +q[1]]).sort((a, b) => a[0] - b[0]);
  if (pr.length < 2 || !(pr[pr.length - 1][0] > pr[0][0])) {
    const h = hoehe > 0 ? hoehe : 150, rr = (breite > 0 ? breite : 80) / 2;
    pr = [[0, rr * 0.94], [h * 0.25, rr], [h * 0.75, rr], [h, rr * 0.97]];
  }
  const yA = pr[0][0], yN = pr[pr.length - 1][0] - yA, H = hoehe > 0 ? hoehe : yN, sy = H / yN, n = pr.length;
  const R = (i) => pr[klemme(i, 0, n - 1)][1];
  const med = pr.map((q, i) => [R(i - 1), q[1], R(i + 1)].sort((a, b) => a - b)[1]), M = (i) => med[klemme(i, 0, n - 1)];
  const g = [1, 6, 15, 20, 15, 6, 1];
  return pr.map(([y, r], i) => [(y - yA) * sy, i && i < n - 1 ? g.reduce((s, w, j) => s + w * M(i + j - 3), 0) / 64 : r]);
}

// ---------------------------------------------------------------------------
// Zeichnung
// ---------------------------------------------------------------------------
const UNTEN = 780;                    // Ausschnitt „halb“: Bild endet hier (mm), darüber blendet die Person aus (ab UNTEN + 200)
const MASS_X = -330;                  // Maßlinie der Person (Ausschnitt „halb“ und Mindestabstand)
const RESERVE = { r: 80, fuss: 60, h: 225 };   // freigehaltener Platz: größte Vase (Ø 16 cm, Fuß Ø 12 cm, 22,5 cm hoch)

/**
 * Größenvergleich als SVG-Text.
 *   profil   [[y, r] …] Außenhülle in mm (huelle); fehlt sie, zeichnet die Funktion einen Zylinder aus hoehe und breite
 *   hoehe    Höhe in mm (Beschriftung und Zeichnung; ohne: aus dem Profil)       breite   größter Ø in mm (Beschriftung „Ø …“)
 *   oeffnung Ø der Öffnung in mm (Ellipse oben; ohne: Rand minus Wand)           farbe    Vasenfarbe #rrggbb
 *   person   Körpergröße in mm (1700)            dunkel   Farben für den dunklen Grund
 *   box      { w, h } Zeichenfläche in CSS-px (Schrift, Ausschnitt, Bildrahmen)  schrift  Schriftgröße in CSS-px (12)
 *   ausschnitt 'auto' | 'ganz' | 'halb'          produkt 'vase' | 'eierbecher', untersetzer — nur für den Namen
 */
export function groessenSkizze(opts = {}) {
  const { profil, hoehe, breite, oeffnung, person = PERSON_MM, dunkel = false, produkt = 'vase', untersetzer = false } = opts;
  let { farbe = '#a3b18a', box, schrift = 12, ausschnitt = 'auto' } = opts;
  const T = FARBEN[dunkel ? 'dunkel' : 'hell'];
  farbe = /^#[0-9a-f]{6}$/i.test(farbe || '') ? farbe.toLowerCase() : /^#[0-9a-f]{3}$/i.test(farbe || '') ? farbe.replace(/[0-9a-f]/gi, '$&$&').toLowerCase() : '#a3b18a';
  const s = klemme(+person || PERSON_MM, 1000, 2300) / PERSON_MM, groesse = s * PERSON_MM;
  const bw = klemme(+box?.w || 390, 60, 5000), bh = klemme(+box?.h || 460, 60, 5000);
  schrift = klemme(+schrift || 12, 9, 24);

  // Vase: Profil, Fuß, Rand
  const pr = vasenProfil(profil, hoehe, breite), H = pr[pr.length - 1][0];
  const rMax = Math.max(...pr.map((q) => q[1])), rFuss = Math.max(...pr.filter((q) => q[0] <= Math.min(20, H * 0.25)).map((q) => q[1]));
  const D = breite > 0 ? breite : 2 * rMax;
  const boden = HAND * s, xc = form(XC0, HAND)[0] * s;
  // Finger krümmen sich erst neben dem breitesten Fuß (+ 4 mm); xs in Personen-mm vor der Formkorrektur, auf 0,5 mm (Ablage)
  const xsFuer = (rf) => Math.round(Math.max(HG + 100, (xc + rf + 4) / s + SCHMAL) * 2) / 2;
  const xs = xsFuer(rFuss), spitze = (x) => (x - SCHMAL + FINGER) * s;

  // Texte; Platz für die längsten freihalten (feste Bildfläche)
  const tP = personText(groesse), tH = cmText(H), tD = `Ø ${cmText(D)}`;
  const tHres = cmText(RESERVE.h), tDres = `Ø ${cmText(2 * RESERVE.r + 5)}`;   // „22,5 cm“, „Ø 16,5 cm“

  // Bildrahmen je Ausschnitt; Schriftgröße fs (mm) so, dass sie auf der Fläche schrift px groß wird (u = mm je px); 4 Runden genügen
  const rahmen = (modus, fs, u) => {
    // Maßlinie der Person: „ganz“ mit der Zahl in einer Lücke (≥ 10 px vor dem hängenden Arm), „halb“ mit der Zahl rechts neben dem
    // oberen Ende (≥ 8 px vor dem Kopf) — rückt bei großer Schrift auf kleiner Fläche weiter nach links
    const mx = modus === 'ganz' ? Math.min(MASS_X * s, -252 * s - 10 * u - breiteText(tP, fs) / 2) : Math.min(MASS_X * s, -84 * s - 14 * u - breiteText(tP, fs));
    const vxR = Math.max(xc + Math.max(RESERVE.r, rMax) + 12 * u, spitze(xsFuer(Math.max(RESERVE.fuss, rFuss))) + 10 * u);
    const rechts = vxR + 9 * u + Math.max(breiteText(tHres, fs * 1.05), breiteText(tDres, fs), breiteText(tH, fs * 1.05), breiteText(tD, fs)) + 8 * u;
    const links = (modus === 'ganz' ? mx - breiteText(tP, fs) / 2 : mx - 6 * u) - 8 * u;
    const oben = -(Math.max(1700 * s, boden + H + 7) + 10 * u);
    const unten = modus === 'ganz' ? 16 * s + 8 * u : -UNTEN * s;
    return { mx, x0: links, y0: oben, w: rechts - links, h: unten - oben };
  };
  const passe = (modus) => {
    let fs = schrift * 4, u = 4, r = null, m = 0.25;
    for (let i = 0; i < 4; i++) { r = rahmen(modus, fs, u); m = Math.min(bw / r.w, bh / r.h); u = 1 / m; fs = schrift * u; }
    return { ...rahmen(modus, fs, u), fs, u, m, modus };
  };
  let F;
  if (ausschnitt === 'ganz' || ausschnitt === 'halb') F = passe(ausschnitt);
  else {
    // ganze Person, wenn sie groß genug bleibt (Hand ≥ ≈ 50 px) oder kaum kleiner wird als der Ausschnitt bis zur Hüfte
    const ganz = passe('ganz'), halb = passe('halb');
    F = ganz.m * s >= 0.27 || ganz.m >= 0.8 * halb.m ? ganz : halb;
  }
  const { fs, u, mx, modus } = F, vb = [F.x0, F.y0, F.w, F.h].map(n1);
  const id = 'gv' + (saat(JSON.stringify([pr.length, pr[0], pr[pr.length >> 1], H, D, rMax, farbe, groesse, dunkel, vb, schrift, oeffnung])) >>> 0).toString(36);

  // Person (gemerkt) und Hand
  const P0 = personStriche(s), HA = handStriche(s, xs);
  const halb = modus === 'halb';
  const maske = halb ? ` mask="url(#${id}m)"` : '';

  // Vase: gespiegelter Umriss auf der Handfläche, oben die Öffnung als flache Ellipse (wirkt als offenes Gefäß statt Dose)
  const rTop = pr[pr.length - 1][1], ry = Math.min(rTop * 0.2, 6);
  const rIn = klemme(oeffnung > 0 ? oeffnung / 2 : rTop - Math.max(1.5, rTop * 0.07), 0, Math.max(0, rTop - 0.6));
  const yv = (y) => n1(-(boden + y));
  const seiteR = pr.map(([y, r]) => `${n1(xc + r)} ${yv(y)}`).join('L'), seiteL = pr.map(([y, r]) => `${n1(xc - r)} ${yv(y)}`).reverse().join('L');
  const vase = `M${seiteR}A${n1(rTop)} ${n1(ry)} 0 0 0 ${seiteL}Z`;
  const kontur = konturFarbe(farbe, dunkel);
  const oeff = rIn > 0.8 ? `<ellipse cx="${n1(xc)}" cy="${yv(H)}" rx="${n1(rIn)}" ry="${n1(ry * rIn / Math.max(rTop, 0.1))}" fill="${mix(farbe, '#000000', 0.34)}" stroke="${kontur}" stroke-width=".7"${VE}/>` : '';

  // Maßlinien und Beschriftung (Linien in CSS-px gleich dick; Abstände in px über u)
  const vx = Math.max(xc + rMax + 12 * u, spitze(xs) + 10 * u), vm = boden + H / 2, t = 5 * u;
  const tick = (x, y) => `M${n1(x - t)} ${n1(-y)}H${n1(x + t)}`;
  const lp = halb ? `M${n1(mx)} ${n1(-1700 * s)}V${n1(UNTEN * s)}${tick(mx, 1700 * s)}`
    : `M${n1(mx)} 0V${n1(-(850 * s - 0.9 * fs))}M${n1(mx)} ${n1(-(850 * s + 0.9 * fs))}V${n1(-1700 * s)}${tick(mx, 0)}${tick(mx, 1700 * s)}`;
  const lv = `M${n1(vx)} ${n1(-boden)}V${n1(-boden - H)}${tick(vx, boden)}${tick(vx, boden + H)}`;
  const strichel = `stroke-width="${n1(0.8 * u * 100) / 100}" stroke-dasharray="${n1(3 * u)} ${n1(4 * u)}"`;
  const hilfeP = `M${n1(mx + t)} ${n1(-1700 * s)}H${n1(-34 * s)}` + (halb ? '' : `M${n1(mx + t)} 0H${n1(150 * s)}`);
  const hilfeV = `M${n1(xc + rTop + 3 * u)} ${n1(-boden - H)}H${n1(vx - t)}`;
  const text = (x, y, txt, extra = '') => `<text x="${n1(x)}" y="${n1(y)}"${extra}>${txt}</text>`;
  const textP = halb ? text(mx + 6 * u, -1700 * s + 4 * u + 0.95 * fs, tP, ` fill="${T.schrift2}"`)
    : text(mx, -850 * s + 0.36 * fs, tP, ` text-anchor="middle" fill="${T.schrift2}"`);
  // Beschriftung 4 px hinter den Strichen der Maßlinie (bei kleinen Vasen steht die Höhe neben dem oberen Strich)
  const textV = text(vx + 9 * u, -vm - 0.2 * fs, tH, ` font-weight="600" font-size="${n1(fs * 1.05)}" fill="${T.schrift}" data-gv="hoehe"`)
    + text(vx + 9 * u, -vm + 1.0 * fs, tD, ` fill="${T.schrift2}" data-gv="breite"`);
  const name = vergleichsText({ hoehe: H, breite: D, person: groesse, produkt, untersetzer });

  const defs = `<linearGradient id="${id}v" x1="0" x2="1"><stop offset="0" stop-color="${mix(farbe, '#ffffff', 0.16)}"/><stop offset=".45" stop-color="${farbe}"/><stop offset="1" stop-color="${mix(farbe, '#000000', 0.2)}"/></linearGradient>`
    + `<clipPath id="${id}k"><path d="${P0.kopf}"/></clipPath>`
    + (halb ? `<linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="0" y1="${n1(-(UNTEN + 200) * s)}" x2="0" y2="${n1(-UNTEN * s)}"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>`
      + `<mask id="${id}m" maskUnits="userSpaceOnUse" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}"><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="url(#${id}f)"/></mask>` : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="gv-svg" id="${id}" viewBox="${vb.join(' ')}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" role="img" focusable="false" data-ausschnitt="${modus}">`
    + `<title>${name}</title><defs>${defs}</defs>`
    + (halb ? '' : `<ellipse cx="${n1(-30 * s)}" cy="0" rx="${n1(175 * s)}" ry="${n1(14 * s)}" fill="${T.tinte}" opacity=".1"/>`)
    + `<g${maske}>`
    + `<g fill="${T.lasur}" opacity="${T.lasurO}">${HA.flaechen}</g>`
    + `<g fill="none" stroke="${T.tinte}" stroke-linecap="round" stroke-linejoin="round">`
    + `<path d="${P0.haar}" clip-path="url(#${id}k)" stroke-width=".6" opacity=".34"${VE}/>`
    + `<path d="${P0.schraffur}" stroke-width=".6" opacity=".32"${VE}/>${P0.striche}<g data-gv="hand">${HA.striche}</g>`
    + `<path d="${hilfeP}" ${strichel} opacity=".5"/><path d="${lp}" stroke-width=".9" opacity=".62" data-gv="massP"${VE}/></g></g>`
    + `<g fill="none" stroke="${T.tinte}" stroke-linecap="round"><path d="${hilfeV}" ${strichel} opacity=".5"/><path d="${lv}" stroke-width=".9" opacity=".62" data-gv="massV"${VE}/></g>`
    + `<path d="${vase}" fill="url(#${id}v)" stroke="${kontur}" stroke-width="1.1" stroke-linejoin="round" data-gv="vase"${VE}/>${oeff}`
    + `<g font-family="inherit" font-size="${n1(fs)}">${textP}${textV}</g></svg>`;
}

/** Für Prüfungen: Lage der Handfläche und der Vasenmitte in SVG-Koordinaten (mm) bei einer Körpergröße */
export const handLage = (person = PERSON_MM) => { const s = person / PERSON_MM; return { y: -HAND * s, xc: form(XC0, HAND)[0] * s }; };
