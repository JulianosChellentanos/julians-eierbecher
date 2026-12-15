// formsam – Schichtprüfung für Lampenschirme: unabhängige Gegenprüfung von „ohne Stützen druckbar“ allein an der STL-Datei.
// Geht vor wie ein Slicer und glaubt dem Geometrie-Modul nichts: importiert NICHTS aus public/lampen/js/, kennt keine Bauvorschrift.
//
// Aufruf: node tools/lampen-schichten.mjs <datei.stl> … [--schicht=0.2] [--zelle=0.15] [--bild=<ordner>] [--bilder=3]
//                                         [--protokoll=<datei.jsonl>] [--fassung=aus] [--loecher=aus] [--leise]
//   --schicht     Schichthöhe in mm (Standard 0,2); geschnitten wird in Schichtmitte
//   --zelle       Zeilenabstand des Rasters in mm (Standard 0,15)
//   --bild        Ordner für PNG-Bilder der auffälligen Schichten (Stelle markiert); --bilder = höchstens so viele je Art
//   --protokoll   hängt je Datei eine JSON-Zeile mit allen Zahlen an
//   --fassung=aus keine Prüfung von Loch, Klemmfläche und Freiraum (für Gegenproben, die keine Schirme sind)
//   --loecher=aus keine Auswertung der Durchbrüche (für Gegenproben, die die Achse nicht umschließen)
// Ausgabe: eine Zeile je Datei (bestanden / AUFFÄLLIG, Zahlen), darunter eingerückt jede Auffälligkeit. Exit 0 = alle bestanden,
// 1 = mindestens eine Datei auffällig, 2 = Eingabe nicht verstanden.
//
// Verfahren je Datei
//   a) Netz       Binär-STL lesen, Punkte bitgenau verschmelzen, Körper = über gemeinsame Punkte zusammenhängende Dreiecke (zwei
//                 Körper, die sich in Punkten berühren, zählen hier als einer). Je Körper: jede gerichtete Kante kommt so oft vor
//                 wie ihre Gegenkante (geschlossen, einheitlich orientiert), Volumen > 0. Maße gegen den Bauraum.
//   b) Schichten  Schnitt in Schichtmitte, Dreieck für Dreieck → gerichtete Strecken (Material links). Gefüllt ist, wo die
//                 Windungszahl ALLER Strecken zusammen ≠ 0 ist – so vereinigt auch ein Slicer die sich durchdringenden Körper.
//                 Raster: waagerechte Zeilen (und senkrechte Spalten) im Abstand „zelle“; die Enden der gefüllten Abschnitte
//                 stehen in voller Rechengenauigkeit, nur der Zeilenabstand rastert.
//   c) Auflage    Regel: Jeder Punkt der Schicht n hat Material der Schicht n−1 in höchstens Schichthöhe · tan 45° Abstand.
//                 – Rand: Punkte auf dem Umriss von n (alle ≤ 0,2 mm), Abstand zum Material von n−1 genau (Strecke für Strecke).
//                 – Fläche: Zellmitten in „n ohne n−1“, Abstand ebenfalls genau, aber nur an den Zellmitten.
//                 Inseln = zusammenhängende Flächen von n ohne jede Berührung mit n−1 (beginnt in der Luft). Brücke = Stelle
//                 ohne Auflage, hinter der in Verlängerung wieder getragenes Material liegt; sonst Überhang (freies Ende).
//                 Kante = nur die Ecke zwischen zwei schrägen Flächen liegt über der Regel (senkrecht zu jeder Fläche gemessen
//                 bleibt der Versatz darunter, höchstens 4 Zellen Fläche): Der Versatz zweier Flächen addiert sich an ihrer
//                 gemeinsamen Kante geometrisch – ein Maß je Fläche sieht das nicht.
//   d) Wand       Von jedem Eckpunkt und jeder Streckenmitte des Umrisses der kleinste Abstand durchs Material zur gegenüberliegenden
//                 Fläche in der Schichtebene (was der Slicer als Bahnbreite sieht; nur zwischen nahezu gegenüberliegenden Flächen,
//                 ≤ 30° von gegenläufig – Kanten und Grate sind keine Wand – und nur am Umriss der Vereinigung). Die Regel
//                 ≥ 0,8 mm meint „senkrecht zur Haut“: geschätzt als Abstand zur Ebene der Gegenfläche; ist die Schätzung
//                 auffällig (unter der Regel oder neuer Kleinstwert), wird im Raum nachgemessen – Punkt → nächstes Dreieck der
//                 Gegenseite (≤ 35° von gegenläufig, nicht waagerecht, dahinter Luft, dazwischen Material). Nur dieses Maß gilt.
//                 Durchbrochene Schirme: Stegbreite = dasselbe Maß zwischen zwei Lochflanken (bis 5 mm); Lochweite = freies
//                 Winkelfenster um die Achse, als Bogen am inneren Rand der Wand (über die Schichten zu Löchern verbunden, je
//                 Loch die größte Weite). Löcher, die bis zur obersten Schicht reichen, sind Kerben am Rand.
//   e) Fassung    Loch frei, Klemmfläche am Bett eben und voll, Freiraum über dem Ring und ums Leuchtmittel, Lichtöffnung.
//
// Messunschärfe (bei Schicht 0,2 und Zelle 0,15)
//   Rand-Abstand      genau bis auf die Rechengenauigkeit der STL (float32, ≈ 0,00001 mm); gewertet wird ab 0,002 mm über der Regel
//                     (entspricht 45,3° statt 45,0°).
//   Flächen-Abstand   an Zellmitten genau; zwischen den Zellmitten kann ein Abstand um bis zu 0,106 mm (halbe Zelldiagonale) größer
//                     sein. Eine Brücke oder ein Lochdach wird also sicher erkannt ab ≈ 0,61 mm freier Spannweite (Regel: 0,4 mm).
//   Wandstärke        in der Schichtebene genau für das Vieleck des Schnitts (float32); im Raum genau für den Messpunkt. Gemessen
//                     wird an Ecken und Streckenmitten jeder Schicht, nicht dazwischen; im Raum höchstens 30 000 Stellen je Datei
//                     (danach nur noch neue Kleinstwerte, der Rest wird als „nur geschätzt“ gezählt). Gewertet ab 0,03 mm unter
//                     der Regel. Stege: bei gewendelten Flanken liest das Maß 1–2 % zu klein.
//   Lochweite         Bogen am inneren Rand, liest bis ≈ 0,3 mm (≈ 2 %) zu klein (Winkelraster 0,025°, Zeilenabstand, Sehnen);
//                     gewertet wird ab 0,2 mm unter der Regel.
//   Flächen (mm²)     Zellmitten · Zelle² bzw. Abschnittslänge · Zelle: ± Umfang · Zelle / 2 im ungünstigsten Fall.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { deflateSync } from 'node:zlib';

// Regeln. Die Maße der Fassung und des Freiraums sind aus dem Kopf von public/lampen/js/lampen-geometrie.js ABGELESEN (KENNWERTE),
// nicht importiert – ändert sie dort jemand, muss er sie hier nachziehen.
const REGEL = Object.freeze({
  bauraumD: 240, bauraumH: 240,
  ueberhangGrad: 45,
  wandMin: 0.8, stegMin: 2.0, lochMin: 2.0,
  lochD: 41, ringD: 64, ringDicke: 3,
  ringFreiD: 62, ringFreiH: 16,          // über dem Ring bleibt bis hierher Ø 62 frei
  lampeVon: 45, lampeBis: 155, lampeR: 50, // Leuchtmittel Ø 60 + 20 mm Luft, von 45 bis 155 mm über der Ringebene
  oeffnungD: 75,
});
const TOL = Object.freeze({ abstand: 0.002, wand: 0.03, steg: 0.05, loch: 0.2, mass: 0.05, flaeche: 0.05 });
const GRAD = Math.PI / 180;

// ---------------------------------------------------------------------------
// a) Netz: Binär-STL lesen, Punkte verschmelzen, Körper finden und prüfen
// ---------------------------------------------------------------------------
function liesStl(pfad) {
  const buf = readFileSync(pfad);
  if (buf.length < 84) throw new Error('Datei zu kurz für eine Binär-STL');
  const nT = buf.readUInt32LE(80);
  if (buf.length !== 84 + 50 * nT) throw new Error(`keine Binär-STL (Länge ${buf.length}, laut Kopf ${84 + 50 * nT})`);
  if (!nT) throw new Error('keine Dreiecke');
  // Punkte bitgenau verschmelzen (−0 → 0): offene Streutabelle über die drei float32-Bitmuster
  let kap = 1024; while (kap < nT * 4) kap *= 2;
  const tafel = new Int32Array(kap).fill(-1), maske = kap - 1;
  const bits = new Int32Array(9 * nT), pos = new Float32Array(9 * nT), tri = new Int32Array(3 * nT);
  let nP = 0;
  for (let t = 0, o = 84 + 12; t < nT; t++, o += 50) {
    for (let k = 0; k < 3; k++) {
      const q = o + 12 * k;
      let a = buf.readInt32LE(q), b = buf.readInt32LE(q + 4), c = buf.readInt32LE(q + 8);
      if (a === -2147483648) a = 0; if (b === -2147483648) b = 0; if (c === -2147483648) c = 0;
      let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & maske, p;
      for (;;) {
        p = tafel[h];
        if (p < 0) {
          p = nP++; tafel[h] = p; bits[3 * p] = a; bits[3 * p + 1] = b; bits[3 * p + 2] = c;
          pos[3 * p] = buf.readFloatLE(q); pos[3 * p + 1] = buf.readFloatLE(q + 4); pos[3 * p + 2] = buf.readFloatLE(q + 8);
          if (a === 0) pos[3 * p] = 0; if (b === 0) pos[3 * p + 1] = 0; if (c === 0) pos[3 * p + 2] = 0;
          break;
        }
        if (bits[3 * p] === a && bits[3 * p + 1] === b && bits[3 * p + 2] === c) break;
        h = (h + 1) & maske;
      }
      tri[3 * t + k] = p;
    }
  }
  for (let i = 0; i < 3 * nP; i++) if (!Number.isFinite(pos[i])) throw new Error('STL enthält ungültige Zahlen');
  return { nT, nP, pos: pos.subarray(0, 3 * nP), tri, name: buf.toString('latin1', 0, 80).replace(/\0.*$/s, '').trim() };
}

// Körper (über gemeinsame Punkte zusammenhängende Dreiecke), Kanten, Volumen, Normalen, Ausdehnung
function pruefeNetz(netz) {
  const { nT, nP, pos, tri } = netz;
  const vater = new Int32Array(nP); for (let i = 0; i < nP; i++) vater[i] = i;
  const wurzel = (i) => { while (vater[i] !== i) { vater[i] = vater[vater[i]]; i = vater[i]; } return i; };
  for (let t = 0; t < 3 * nT; t += 3) { const a = wurzel(tri[t]), b = wurzel(tri[t + 1]), c = wurzel(tri[t + 2]); if (b !== a) vater[b] = a; const c2 = wurzel(c); if (c2 !== a) vater[c2] = a; }
  const nummer = new Map(), koerperVon = new Int32Array(nT), koerper = [];
  const norm = new Float32Array(3 * nT);
  let entartet = 0, zMin = Infinity, zMax = -Infinity, rMax = 0, xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  let bettFlaeche = 0, bettKlemm = 0;
  for (let t = 0; t < nT; t++) {
    const w = wurzel(tri[3 * t]);
    let k = nummer.get(w);
    if (k === undefined) { k = koerper.length; nummer.set(w, k); koerper.push({ dreiecke: 0, vol: 0, zMin: Infinity, zMax: -Infinity, rMax: 0, offen: 0, mehrfach: 0 }); }
    koerperVon[t] = k;
    const K = koerper[k]; K.dreiecke++;
    const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2];
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    K.vol += (ax * nx + ay * ny + az * nz) / 6;
    if (!(l > 1e-9)) entartet++; else { norm[3 * t] = nx / l; norm[3 * t + 1] = ny / l; norm[3 * t + 2] = nz / l; }
    for (const p of [a, b, c]) {
      const x = pos[p], y = pos[p + 1], z = pos[p + 2], r = Math.hypot(x, y);
      if (z < K.zMin) K.zMin = z; if (z > K.zMax) K.zMax = z; if (r > K.rMax) K.rMax = r;
      if (x < xMin) xMin = x; if (x > xMax) xMax = x; if (y < yMin) yMin = y; if (y > yMax) yMax = y;
    }
    // ebene Unterseite auf dem Bett: nach unten zeigende Dreiecke bei z = 0
    if (l > 1e-9 && nz / l < -0.999999 && Math.abs(az) < 1e-5 && Math.abs(pos[b + 2]) < 1e-5 && Math.abs(pos[c + 2]) < 1e-5) {
      const f = l / 2, sr = Math.hypot((ax + pos[b] + pos[c]) / 3, (ay + pos[b + 1] + pos[c + 1]) / 3);
      bettFlaeche += f; if (sr >= REGEL.lochD / 2 && sr <= REGEL.ringD / 2) bettKlemm += f;
    }
  }
  for (const K of koerper) { if (K.zMin < zMin) zMin = K.zMin; if (K.zMax > zMax) zMax = K.zMax; if (K.rMax > rMax) rMax = K.rMax; }
  // Kanten: gerichtete Kante (a → b) als Zahl a · nP + b; sortiert → doppelte nebeneinander, Gegenkante per Suche
  const kanten = new Float64Array(3 * nT);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) kanten[3 * t + k] = tri[3 * t + k] * nP + tri[3 * t + (k + 1) % 3];
  kanten.sort();
  const hat = (schluessel) => { let lo = 0, hi = kanten.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (kanten[m] < schluessel) lo = m + 1; else if (kanten[m] > schluessel) hi = m - 1; else return m; } return -1; };
  const koerperVonPunkt = (p) => nummer.get(wurzel(p));
  // geschlossen und einheitlich orientiert = jede gerichtete Kante kommt so oft vor wie ihre Gegenkante. Im Regelfall je einmal;
  // öfter, wo sich zwei Körper genau an einer Kante berühren (zählt als „mehrfach“, ist für den Schnitt aber kein Fehler).
  const wieOft = (schluessel) => { let m = hat(schluessel); if (m < 0) return 0; let c = 1; for (let q = m - 1; q >= 0 && kanten[q] === schluessel; q--) c++; for (let q = m + 1; q < kanten.length && kanten[q] === schluessel; q++) c++; return c; };
  for (let i = 0; i < kanten.length; i++) {
    const e = kanten[i]; if (i > 0 && kanten[i - 1] === e) continue;
    const a = Math.floor(e / nP), b = e - a * nP, K = koerper[koerperVonPunkt(a)];
    if (a === b) continue;
    let c = 1; while (i + c < kanten.length && kanten[i + c] === e) c++;
    const g = wieOft(b * nP + a);
    if (c > g) K.offen += c - g;
    if (c > 1 && a < b) K.mehrfach++;
  }
  for (const K of koerper) K.geschlossen = K.offen === 0;
  return { koerper, koerperVon, norm, entartet, zMin, zMax, rMax, xMin, xMax, yMin, yMax, bettFlaeche, bettKlemm };
}

// ---------------------------------------------------------------------------
// b) Schichten: Dreiecke je Schicht, Schnitt → gerichtete Strecken, Zeilenraster, Suchgitter
// ---------------------------------------------------------------------------
// Schicht n liegt zwischen n·h und (n+1)·h, geschnitten wird bei zVon(n). Ein Punkt genau auf der Schnitthöhe zählt als „oben“.
function planeSchichten(netz, h) {
  const { nT, pos, tri } = netz, zVon = (n) => (n + 0.5) * h;
  let zMax = -Infinity; for (let i = 2; i < pos.length; i += 3) if (pos[i] > zMax) zMax = pos[i];
  let N = Math.max(1, Math.ceil(zMax / h - 0.5)); while (N > 1 && zVon(N - 1) > zMax) N--;
  const anzahl = new Int32Array(N + 1);
  const bereich = (t, f) => {
    const za = pos[3 * tri[3 * t] + 2], zb = pos[3 * tri[3 * t + 1] + 2], zc = pos[3 * tri[3 * t + 2] + 2];
    const lo = Math.min(za, zb, zc), hi = Math.max(za, zb, zc);
    if (lo === hi) return;
    const n0 = Math.max(0, Math.floor(lo / h - 0.5) - 1), n1 = Math.min(N - 1, Math.ceil(hi / h - 0.5) + 1);
    for (let n = n0; n <= n1; n++) { const z = zVon(n); if (lo < z && hi >= z) f(n, t); }
  };
  for (let t = 0; t < nT; t++) bereich(t, (n) => { anzahl[n + 1]++; });
  for (let n = 0; n < N; n++) anzahl[n + 1] += anzahl[n];
  const liste = new Int32Array(anzahl[N]), lauf = anzahl.slice(0, N);
  for (let t = 0; t < nT; t++) bereich(t, (n, tt) => { liste[lauf[n]++] = tt; });
  let meiste = 0; for (let n = 0; n < N; n++) meiste = Math.max(meiste, anzahl[n + 1] - anzahl[n]);
  return { N, h, zVon, start: anzahl, liste, meiste };
}

// Strecken-Speicher: x1,y1 → x2,y2 (Material links), ux,uy = Normale nach außen in der Schichtebene (Einheit),
// vx,vy = x/y-Anteil der räumlichen Einheitsnormalen des Dreiecks, k = Körper, t = Dreieck
function neuerSpeicher(kap) {
  return { n: 0, kap, x1: new Float64Array(kap), y1: new Float64Array(kap), x2: new Float64Array(kap), y2: new Float64Array(kap),
    ux: new Float32Array(kap), uy: new Float32Array(kap), vx: new Float32Array(kap), vy: new Float32Array(kap), k: new Int16Array(kap), t: new Int32Array(kap) };
}

// n ≥ 0: Schicht n aus dem Plan; n < 0: freie Höhe zFrei über ALLE Dreiecke (langsam, nur für Einzelschnitte)
function schneide(netz, pruef, plan, n, S, zFrei = 0) {
  const { pos, tri } = netz, { norm, koerperVon } = pruef, z = n >= 0 ? plan.zVon(n) : zFrei;
  const von = n >= 0 ? plan.start[n] : 0, bis = n >= 0 ? plan.start[n + 1] : netz.nT;
  if (S.kap < bis - von) throw new Error('Strecken-Speicher zu klein');
  let m = 0;
  // Schnittpunkt einer Kante immer vom Punkt mit der kleineren Nummer aus rechnen: Nachbardreiecke bekommen bitgleiche Punkte
  const sx = (i, j) => { if (i > j) { const q = i; i = j; j = q; } const zi = pos[3 * i + 2], t = (z - zi) / (pos[3 * j + 2] - zi); return pos[3 * i] + t * (pos[3 * j] - pos[3 * i]); };
  const sy = (i, j) => { if (i > j) { const q = i; i = j; j = q; } const zi = pos[3 * i + 2], t = (z - zi) / (pos[3 * j + 2] - zi); return pos[3 * i + 1] + t * (pos[3 * j + 1] - pos[3 * i + 1]); };
  for (let q = von; q < bis; q++) {
    const t = n >= 0 ? plan.liste[q] : q, a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2];
    const oa = pos[3 * a + 2] >= z, ob = pos[3 * b + 2] >= z, oc = pos[3 * c + 2] >= z;
    let e, f, g; // e allein auf seiner Seite
    if (oa !== ob && oa !== oc) { e = a; f = b; g = c; } else if (ob !== oa && ob !== oc) { e = b; f = c; g = a; } else if (oc !== oa && oc !== ob) { e = c; f = a; g = b; } else continue;
    let px = sx(e, f), py = sy(e, f), qx = sx(e, g), qy = sy(e, g);
    const nx = norm[3 * t], ny = norm[3 * t + 1];
    if ((qx - px) * -ny + (qy - py) * nx < 0) { let w = px; px = qx; qx = w; w = py; py = qy; qy = w; } // Richtung = ẑ × Normale: Material links
    const dx = qx - px, dy = qy - py, l = Math.sqrt(dx * dx + dy * dy);
    if (!(l > 1e-9)) continue;
    S.x1[m] = px; S.y1[m] = py; S.x2[m] = qx; S.y2[m] = qy; S.ux[m] = dy / l; S.uy[m] = -dx / l; S.vx[m] = nx; S.vy[m] = ny; S.k[m] = koerperVon[t]; S.t[m] = t;
    m++;
  }
  S.n = m;
  return S;
}

// Zeilenraster: Zeile j liegt bei v = v0 + (j + 0,5) · dv. quer = false: Zeilen (v = y, Abschnitte entlang x); quer = true: Spalten.
// Je Zeile die sortierten Schnittstellen (Ort, Richtung ±1, Strecke) und daraus die gefüllten Abschnitte [a, b] (Windung ≠ 0)
// mit der Strecke am Anfang und am Ende. nach[] = Windungszahl rechts von jeder Schnittstelle … siehe windung().
function neueZeilen(nv, nK) {
  return { nv, v0: 0, dv: 1, start: new Int32Array(nv + 1), kap: 0, cx: null, cd: null, cs: null, ab: null,
    aStart: new Int32Array(nv + 1), aKap: 0, a: null, b: null, sa: null, sb: null, nA: 0, lauf: new Int32Array(nv), wk: new Int16Array(Math.max(1, nK)),
    selbst: 0, selbstBei: null, offen: 0 };
}
function baueZeilen(S, quer, v0, dv, Z) {
  const nv = Z.nv, U1 = quer ? S.y1 : S.x1, V1 = quer ? S.x1 : S.y1, U2 = quer ? S.y2 : S.x2, V2 = quer ? S.x2 : S.y2, start = Z.start;
  Z.v0 = v0; Z.dv = dv; Z.selbst = 0; Z.selbstBei = null; Z.offen = 0;
  start.fill(0);
  for (let s = 0; s < S.n; s++) {
    const va = V1[s], vb = V2[s], lo = va < vb ? va : vb, hi = va < vb ? vb : va;
    let j0 = Math.floor((lo - v0) / dv - 0.5), j1 = Math.floor((hi - v0) / dv - 0.5) + 1;
    if (j0 < 0) j0 = 0; if (j1 > nv - 1) j1 = nv - 1;
    for (let j = j0; j <= j1; j++) { const v = v0 + (j + 0.5) * dv; if ((va < v) !== (vb < v)) start[j + 1]++; }
  }
  for (let j = 0; j < nv; j++) start[j + 1] += start[j];
  const gesamt = start[nv];
  if (gesamt > Z.kap) { Z.kap = Math.ceil(gesamt * 1.5) + 64; Z.cx = new Float64Array(Z.kap); Z.cd = new Int8Array(Z.kap); Z.cs = new Int32Array(Z.kap); Z.ab = new Int16Array(Z.kap + 1); }
  const cx = Z.cx, cd = Z.cd, cs = Z.cs, lauf = Z.lauf;
  for (let j = 0; j < nv; j++) lauf[j] = start[j];
  for (let s = 0; s < S.n; s++) {
    const va = V1[s], vb = V2[s], lo = va < vb ? va : vb, hi = va < vb ? vb : va;
    let j0 = Math.floor((lo - v0) / dv - 0.5), j1 = Math.floor((hi - v0) / dv - 0.5) + 1;
    if (j0 < 0) j0 = 0; if (j1 > nv - 1) j1 = nv - 1;
    for (let j = j0; j <= j1; j++) {
      const v = v0 + (j + 0.5) * dv;
      if ((va < v) === (vb < v)) continue;
      const q = lauf[j]++;
      cx[q] = U1[s] + (v - va) / (vb - va) * (U2[s] - U1[s]);
      // Zeilen: Strecke läuft nach oben (+y) → rechts davon liegt … Material links der Strecke. Für Spalten dreht sich der Sinn.
      cd[q] = (vb > va) === !quer ? 1 : -1; cs[q] = s;
    }
  }
  // je Zeile sortieren (Einfügen – die Zeilen sind kurz), Abschnitte bilden
  if (2 * gesamt + 8 > Z.aKap) { Z.aKap = 2 * gesamt + 64; Z.a = new Float64Array(Z.aKap); Z.b = new Float64Array(Z.aKap); Z.sa = new Int32Array(Z.aKap); Z.sb = new Int32Array(Z.aKap); }
  const A = Z.a, B = Z.b, SA = Z.sa, SB = Z.sb, wk = Z.wk, ab = Z.ab;
  let nA = 0;
  for (let j = 0; j < nv; j++) {
    const p0 = start[j], p1 = start[j + 1];
    Z.aStart[j] = nA;
    for (let i = p0 + 1; i < p1; i++) {
      const x = cx[i], d = cd[i], s = cs[i]; let k = i - 1;
      while (k >= p0 && cx[k] > x) { cx[k + 1] = cx[k]; cd[k + 1] = cd[k]; cs[k + 1] = cs[k]; k--; }
      cx[k + 1] = x; cd[k + 1] = d; cs[k + 1] = s;
    }
    // Zeilen: von links kommend erhöht eine nach UNTEN laufende Strecke die Windung? Material liegt links der Strecke; beim
    // Gang nach +x über eine Strecke mit Richtung (dx, dy) wechselt man von rechts nach links, wenn dy < 0 … also −cd.
    let w = 0;
    for (let i = p0; i < p1; i++) {
      const vor = w; w -= cd[i];
      const k = S.k[cs[i]], eigen = (wk[k] -= cd[i]);
      if (eigen < 0 || eigen > 1) { Z.selbst++; if (!Z.selbstBei) Z.selbstBei = quer ? [v0 + (j + 0.5) * dv, cx[i]] : [cx[i], v0 + (j + 0.5) * dv]; }
      if (vor === 0 && w !== 0) { A[nA] = cx[i]; SA[nA] = cs[i]; } else if (vor !== 0 && w === 0) { B[nA] = cx[i]; SB[nA] = cs[i]; if (B[nA] > A[nA]) nA++; }
    }
    if (w !== 0) { Z.offen++; wk.fill(0); }
    // ab[i] = Windung unmittelbar links der Schnittstelle i (für windung()): von rechts außen (0) nach links aufsummiert
    let r = 0; for (let i = p1 - 1; i >= p0; i--) { r += cd[i]; ab[i] = r; }
  }
  Z.aStart[nv] = nA; Z.nA = nA;
  return Z;
}

// Suchgitter über die Strecken einer Schicht (Kästchen g): jede Strecke steht in allen Kästchen ihres umschließenden Rechtecks
function neuesGitter(x0, y0, breite, hoehe, g) {
  const nx = Math.ceil(breite / g) + 1, ny = Math.ceil(hoehe / g) + 1;
  return { x0, y0, g, nx, ny, start: new Int32Array(nx * ny + 1), lauf: new Int32Array(nx * ny), kap: 0, inhalt: null, marke: null, zaehler: 0 };
}
function baueGitter(S, G) {
  const { x0, y0, g, nx, ny, start } = G;
  start.fill(0);
  const zelle = (v, v0, nn) => { const i = Math.floor((v - v0) / g); return i < 0 ? 0 : i >= nn ? nn - 1 : i; };
  for (let durch = 0; durch < 2; durch++) {
    for (let s = 0; s < S.n; s++) {
      const ax = zelle(Math.min(S.x1[s], S.x2[s]), x0, nx), bx = zelle(Math.max(S.x1[s], S.x2[s]), x0, nx);
      const ay = zelle(Math.min(S.y1[s], S.y2[s]), y0, ny), by = zelle(Math.max(S.y1[s], S.y2[s]), y0, ny);
      for (let j = ay; j <= by; j++) for (let i = ax; i <= bx; i++) { if (durch === 0) start[j * nx + i + 1]++; else G.inhalt[G.lauf[j * nx + i]++] = s; }
    }
    if (durch === 0) {
      for (let i = 0; i < nx * ny; i++) start[i + 1] += start[i];
      if (start[nx * ny] > G.kap) { G.kap = Math.ceil(start[nx * ny] * 1.5) + 64; G.inhalt = new Int32Array(G.kap); }
      for (let i = 0; i < nx * ny; i++) G.lauf[i] = start[i];
    }
  }
  if (!G.marke || G.marke.length < S.kap) G.marke = new Int32Array(S.kap);
  G.marke.fill(0); G.zaehler = 0; G.S = S;
  return G;
}

// Nächste Strecke zu (px, py): → AUS.d (Abstand), AUS.s (Strecke), AUS.qx/qy (nächster Punkt). Sucht ringweise bis „weit“ mm,
// findet sich nichts, ist d = WEIT_WEG.
const AUS = { d: 0, s: -1, qx: 0, qy: 0 };
const WEIT_WEG = 99;
function naechste(G, px, py, weit = 12) {
  const S = G.S, { x0, y0, g, nx, ny, start, inhalt } = G, cx = Math.floor((px - x0) / g), cy = Math.floor((py - y0) / g);
  let best = Infinity, bs = -1, bqx = 0, bqy = 0;
  const kMax = Math.ceil(weit / g);
  for (let k = 1; k <= kMax; k++) {
    for (let j = cy - k; j <= cy + k; j++) {
      if (j < 0 || j >= ny) continue;
      const rand = j === cy - k || j === cy + k;
      for (let i = cx - k; i <= cx + k; i += (rand || k === 1 ? 1 : 2 * k)) {
        if (i < 0 || i >= nx) continue;
        for (let q = start[j * nx + i], e = start[j * nx + i + 1]; q < e; q++) {
          const s = inhalt[q], ax = S.x1[s], ay = S.y1[s], dx = S.x2[s] - ax, dy = S.y2[s] - ay;
          let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy); if (t < 0) t = 0; else if (t > 1) t = 1;
          const fx = ax + t * dx, fy = ay + t * dy, d2 = (px - fx) * (px - fx) + (py - fy) * (py - fy);
          if (d2 < best) { best = d2; bs = s; bqx = fx; bqy = fy; }
        }
      }
    }
    if (best <= k * g * k * g) break; // alles im Umkreis k · g ist abgesucht
  }
  if (bs < 0 || best > weit * weit) { AUS.d = WEIT_WEG; AUS.s = -1; AUS.qx = px; AUS.qy = py; return WEIT_WEG; }
  AUS.d = Math.sqrt(best); AUS.s = bs; AUS.qx = bqx; AUS.qy = bqy;
  return AUS.d;
}

// Windungszahl an einem beliebigen Punkt, genau: Wert in der Zeilenmitte (aus den sortierten Schnittstellen) plus die Strecken,
// die der senkrechte Weg von der Zeilenmitte zum Punkt kreuzt (aus dem Suchgitter). Z = Zeilen (nicht Spalten) derselben Schicht.
function windung(Z, G, px, py) {
  const S = G.S;
  let j = Math.floor((py - Z.v0) / Z.dv); if (j < 0) j = 0; else if (j >= Z.nv) j = Z.nv - 1;
  const vj = Z.v0 + (j + 0.5) * Z.dv, p0 = Z.start[j], p1 = Z.start[j + 1], cx = Z.cx;
  let lo = p0, hi = p1; while (lo < hi) { const m = (lo + hi) >> 1; if (cx[m] > px) hi = m; else lo = m + 1; }
  let w = lo < p1 ? Z.ab[lo] : 0;
  if (py === vj) return w;
  const auf = py > vj, ya = auf ? vj : py, yb = auf ? py : vj;
  const { x0, y0, g, nx, ny, start, inhalt, marke } = G, i = Math.floor((px - x0) / g);
  if (i < 0 || i >= nx) return w;
  let j0 = Math.floor((ya - y0) / g), j1 = Math.floor((yb - y0) / g); if (j0 < 0) j0 = 0; if (j1 >= ny) j1 = ny - 1;
  const z = ++G.zaehler;
  for (let jj = j0; jj <= j1; jj++) for (let q = start[jj * nx + i], e = start[jj * nx + i + 1]; q < e; q++) {
    const s = inhalt[q]; if (marke[s] === z) continue; marke[s] = z;
    const ax = S.x1[s], bx = S.x2[s];
    if ((ax <= px) === (bx <= px)) continue;
    const ys = S.y1[s] + (px - ax) / (bx - ax) * (S.y2[s] - S.y1[s]);
    if (ys > ya && ys <= yb) w += (bx > ax) === auf ? 1 : -1;
  }
  return w;
}

// ---------------------------------------------------------------------------
// c) bis e) Bausteine der Schichtprüfung
// ---------------------------------------------------------------------------
// Zusammenhängende Flächen einer Schicht aus den Abschnitten der Zeilen (Abschnitte benachbarter Zeilen, die sich überlappen).
// → wurzel[i] je Abschnitt (kleinster Abschnitt der Fläche), Anzahl Flächen
function flaechenVon(Z, wurzel) {
  const { a, b, aStart, nv, nA } = Z;
  for (let i = 0; i < nA; i++) wurzel[i] = i;
  const w = (i) => { while (wurzel[i] !== i) { wurzel[i] = wurzel[wurzel[i]]; i = wurzel[i]; } return i; };
  for (let j = 1; j < nv; j++) {
    let p = aStart[j - 1], q = aStart[j]; const pe = aStart[j], qe = aStart[j + 1];
    while (p < pe && q < qe) {
      if (Math.min(b[p], b[q]) > Math.max(a[p], a[q])) { const x = w(p), y = w(q); if (x !== y) { if (x < y) wurzel[y] = x; else wurzel[x] = y; } }
      if (b[p] < b[q]) p++; else q++;
    }
  }
  // gezählt wird ab TOL.flaeche mm²: an spitzen Faltenenden bleibt sonst ein einzelner, hundertstel Millimeter kurzer Abschnitt
  // ohne Überlappung mit der Nachbarzeile als eigene „Fläche“ stehen (Rasterfolge, kein Material)
  const summe = new Float64Array(nA); let anzahl = 0, groesste = 0;
  for (let i = 0; i < nA; i++) { wurzel[i] = w(i); summe[wurzel[i]] += (b[i] - a[i]) * Z.dv; }
  for (let i = 0; i < nA; i++) if (wurzel[i] === i) { if (summe[i] >= TOL.flaeche) anzahl++; if (summe[i] > groesste) groesste = summe[i]; }
  return anzahl || (groesste > 0 ? 1 : 0);
}

// Abschnitt der Zeilen Z, in dem (x, y) liegt (mit etwas Spiel, auch in den Nachbarzeilen) → Nummer oder −1
function abschnittBei(Z, x, y, spiel) {
  const j = Math.floor((y - Z.v0) / Z.dv);
  for (const jj of [j, j - 1, j + 1]) {
    if (jj < 0 || jj >= Z.nv) continue;
    for (let i = Z.aStart[jj]; i < Z.aStart[jj + 1]; i++) if (x >= Z.a[i] - spiel && x <= Z.b[i] + spiel) return i;
  }
  return -1;
}

// Stellen ohne Auflage zu zusammenhängenden Ballen bündeln (Nachbarschaft über Rasterkästchen der Weite „zelle“)
function ballen(px, py, pd, pf, x0, y0, zelle) {
  const n = px.length, vater = new Int32Array(n), ort = new Map(), BREIT = 1 << 20;
  for (let i = 0; i < n; i++) vater[i] = i;
  const w = (i) => { while (vater[i] !== i) { vater[i] = vater[vater[i]]; i = vater[i]; } return i; };
  const kx = new Int32Array(n), ky = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    kx[i] = Math.floor((px[i] - x0) / zelle); ky[i] = Math.floor((py[i] - y0) / zelle);
    const s = ky[i] * BREIT + kx[i], v = ort.get(s);
    if (v === undefined) ort.set(s, i); else vater[w(i)] = w(v);
  }
  for (const [s, i] of ort) {
    for (let dy = 0; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dy === 0 && dx <= 0) continue;
      const v = ort.get(s + dy * BREIT + dx);
      if (v !== undefined) { const a = w(i), b = w(v); if (a !== b) vater[a] = b; }
    }
  }
  const liste = new Map();
  for (let i = 0; i < n; i++) {
    const r = w(i); let B = liste.get(r);
    if (!B) { B = { punkte: 0, zellen: 0, flaeche: 0, d: 0, x: 0, y: 0 }; liste.set(r, B); }
    B.punkte++; if (pf[i] === 1) B.zellen++; else if (pf[i] === 0) B.flaeche++;
    if (pd[i] > B.d) { B.d = pd[i]; B.x = px[i]; B.y = py[i]; }
  }
  return [...liste.values()];
}

// Wandstärke: von jedem Eckpunkt und jeder Streckenmitte des Umrisses der kleinste Abstand durchs Material zur gegenüberliegenden
// Fläche (Normalen höchstens 30° von gegenläufig – Kanten und Grate sind keine Wand). Für das Vieleck des Schnitts ist das genau.
// eben = dieser Abstand in der Schichtebene. raum = senkrecht zur Haut: zuerst geschätzt als Abstand des Punkts zur Ebene der
// Gegenfläche (eben · waagerechter Anteil ihrer räumlichen Normalen; nie größer als eben, an kleinen Schrägflächen zu klein);
// ist die Schätzung auffällig (unter der Regel oder neuer Kleinstwert), wird im Raum nachgemessen (gegenseite) – das gilt dann. E.wand / E.flanke: Fläche schaut zur Achse hin oder von ihr weg = Wand, sonst Flanke (Falte, Lochrand).
// Gewertet wird nur am Umriss der Vereinigung: Flächen, die in einem anderen Körper stecken, zählen nicht.
const COS30 = Math.cos(30 * GRAD), COS35 = Math.cos(35 * GRAD), WAND_WEIT = 5, GENAU_HOECHSTENS = 30000;
function messeWand(S, Z, G, n, z, E, RG) {
  const { x0, y0, g, nx, ny, start, inhalt } = G, kMax = Math.ceil(WAND_WEIT / g), aus = [];
  let best = 0, bo = -1, bqx = 0, bqy = 0, bt = 0;
  const suche = (px, py, ux, uy) => { // nächste gegenüberliegende Fläche durchs Material, ohne die Strecken in „aus“
    const cx = Math.floor((px - x0) / g), cy = Math.floor((py - y0) / g);
    best = WAND_WEIT * WAND_WEIT; bo = -1;
    for (let k = 0; k <= kMax; k++) {
      for (let j = cy - k; j <= cy + k; j++) {
        if (j < 0 || j >= ny) continue;
        const rand = j === cy - k || j === cy + k;
        for (let i = cx - k; i <= cx + k; i += (rand || k === 0 ? 1 : 2 * k)) {
          if (i < 0 || i >= nx) continue;
          for (let q = start[j * nx + i], e = start[j * nx + i + 1]; q < e; q++) {
            const o = inhalt[q]; if (ux * S.ux[o] + uy * S.uy[o] > -COS30 || aus.includes(o)) continue;
            const ax = S.x1[o], ay = S.y1[o], ex = S.x2[o] - ax, ey = S.y2[o] - ay;
            let t = ((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey); if (t < 0) t = 0; else if (t > 1) t = 1;
            const dx = ax + t * ex - px, dy = ay + t * ey - py, d2 = dx * dx + dy * dy;
            if (d2 >= best || d2 < 1e-12) continue;
            if (dx * ux + dy * uy >= 0 || dx * S.ux[o] + dy * S.uy[o] <= 0) continue; // nicht durchs Material bzw. Rückseite
            best = d2; bo = o; bqx = px + dx; bqy = py + dy; bt = t;
          }
        }
      }
      if (best <= k * g * k * g) break;
    }
  };
  for (let s = 0; s < S.n; s++) {
    const ux = S.ux[s], uy = S.uy[s], lx = S.x2[s] - S.x1[s], ly = S.y2[s] - S.y1[s], len = Math.hypot(lx, ly);
    if (len < 1e-9) continue;
    for (let teil = 0; teil < 2; teil++) {
      // Messpunkt: Streckenmitte bzw. knapp hinter dem Anfang (genau auf der Ecke wäre „außen“ nicht eindeutig)
      const tp = teil ? 0.5 : Math.min(0.25, 0.004 / len), px = S.x1[s] + tp * lx, py = S.y1[s] + tp * ly;
      aus.length = 0;
      let eben = 0, raum = 0, K = null, zaehlt = false, genau = false;
      for (let versuch = 0; versuch < 5 && !zaehlt; versuch++) {
        suche(px, py, ux, uy); if (bo < 0) break;
        eben = Math.sqrt(best); raum = eben * Math.hypot(S.vx[bo], S.vy[bo]); // Schätzung = Abstand zur Ebene der Gegenfläche
        const r = Math.hypot(px, py) || 1, flanke = Math.abs(ux * px + uy * py) / r < 0.7071; K = flanke ? E.flanke : E.wand;
        const auff = raum < K.raum - 0.004 || eben < K.ebenMin || raum < REGEL.wandMin - TOL.wand;
        if (!auff) { zaehlt = true; break; }
        // Gegenprobe am Umriss der Vereinigung: hinter beiden Flächen Luft, dazwischen Material
        if (windung(Z, G, px + 1e-4 * ux, py + 1e-4 * uy) !== 0) break;
        const ox = S.x2[bo] - S.x1[bo], oy = S.y2[bo] - S.y1[bo], ol = Math.hypot(ox, oy) || 1, tr = Math.min(0.25, 0.004 / ol);
        const tq = bt < tr ? tr : bt > 1 - tr ? 1 - tr : bt, qx = S.x1[bo] + tq * ox, qy = S.y1[bo] + tq * oy;
        if (windung(Z, G, qx + 1e-4 * S.ux[bo], qy + 1e-4 * S.uy[bo]) !== 0) { aus.push(bo); continue; } // steckt in einem anderen Körper
        if (windung(Z, G, (px + qx) / 2, (py + qy) / 2) === 0) { aus.push(bo); continue; }
        // die Schätzung ist auffällig: im Raum nachmessen (Punkt → nächstes Dreieck der Gegenseite); das gilt
        if (raum < K.raum - 0.004 || RG.abfragen < GENAU_HOECHSTENS) { const gg = gegenseite(RG, px, py, z, S.t[s], eben + 0.01); raum = gg ? Math.min(eben, gg.mm) : eben; genau = true; }
        zaehlt = true;
      }
      if (!zaehlt) continue;
      K.messungen++;
      if (genau && raum < K.raum) { K.raum = raum; K.eben = eben; K.x = (px + bqx) / 2; K.y = (py + bqy) / 2; K.z = z; K.n = n; K.neigung = Math.acos(Math.min(1, Math.hypot(S.vx[s], S.vy[s]))) / GRAD; }
      if (eben < K.ebenMin) K.ebenMin = eben;
      if (!genau && raum < REGEL.wandMin - TOL.wand) K.duennGeschaetzt++; // Kontingent der Raummessungen erschöpft und kein neuer Kleinstwert
      else if (raum < REGEL.wandMin - TOL.wand) { K.duenn++; if (z < K.duennVon) K.duennVon = z; if (z > K.duennBis) K.duennBis = z; }
      if (raum < REGEL.stegMin - TOL.steg) K.schmal++;
    }
  }
}
// Gegenprobe im Raum für die dünnste Stelle: kleinster Abstand vom Punkt P auf der Haut zu einem Dreieck der Gegenseite
// (Normale mehr als 120° gegen die Normale bei P gedreht, durchs Material hindurch) – ohne Umrechnung, einmal über alle Dreiecke.
function naechsterPunktDreieck(P, A, B, C, aus) {
  const abx = B[0] - A[0], aby = B[1] - A[1], abz = B[2] - A[2], acx = C[0] - A[0], acy = C[1] - A[1], acz = C[2] - A[2];
  const apx = P[0] - A[0], apy = P[1] - A[1], apz = P[2] - A[2];
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let v = 0, w = 0;
  if (d1 <= 0 && d2 <= 0) { v = 0; w = 0; } else {
    const bpx = P[0] - B[0], bpy = P[1] - B[1], bpz = P[2] - B[2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { v = 1; w = 0; } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); w = 0; } else {
        const cpx = P[0] - C[0], cpy = P[1] - C[1], cpz = P[2] - C[2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { v = 0; w = 1; } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { v = 0; w = d2 / (d2 - d6); } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); v = 1 - w; }
            else { const n = 1 / (va + vb + vc); v = vb * n; w = vc * n; }
          }
        }
      }
    }
  }
  aus[0] = A[0] + abx * v + acx * w; aus[1] = A[1] + aby * v + acy * w; aus[2] = A[2] + abz * v + acz * w;
  return (aus[0] - P[0]) ** 2 + (aus[1] - P[1]) ** 2 + (aus[2] - P[2]) ** 2;
}
// Raumgitter über die Dreiecke (Zelle 1,5 mm; sehr große Dreiecke in einer eigenen Liste) für zwei Fragen im Raum:
// gegenseite() = nächstes Dreieck der Gegenseite durchs Material, windungRaum() = liegt ein Punkt im Material (Strahl nach +z)?
function baueRaumgitter(netz, pruef) {
  const { nT, pos, tri } = netz, g = 1.5, x0 = pruef.xMin - 0.01, y0 = pruef.yMin - 0.01, z0 = pruef.zMin - 0.01;
  const nx = Math.max(1, Math.ceil((pruef.xMax - x0 + 0.01) / g)), ny = Math.max(1, Math.ceil((pruef.yMax - y0 + 0.01) / g)), nz = Math.max(1, Math.ceil((pruef.zMax - z0 + 0.01) / g));
  const start = new Int32Array(nx * ny * nz + 1), gross = [], b = new Int32Array(6);
  const kasten = (t) => { for (let k = 0; k < 3; k++) { const p = pos[3 * tri[3 * t] + k], q = pos[3 * tri[3 * t + 1] + k], r = pos[3 * tri[3 * t + 2] + k], u = k === 0 ? x0 : k === 1 ? y0 : z0;
    b[2 * k] = Math.floor((Math.min(p, q, r) - u) / g); b[2 * k + 1] = Math.floor((Math.max(p, q, r) - u) / g); }
    return (b[1] - b[0] + 1) * (b[3] - b[2] + 1) * (b[5] - b[4] + 1); };
  const istGross = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) { if (kasten(t) > 600) { istGross[t] = 1; gross.push(t); continue; }
    for (let k = b[4]; k <= b[5]; k++) for (let j = b[2]; j <= b[3]; j++) for (let i = b[0]; i <= b[1]; i++) start[(k * ny + j) * nx + i + 1]++; }
  for (let i = 0; i < nx * ny * nz; i++) start[i + 1] += start[i];
  const inhalt = new Int32Array(start[nx * ny * nz]), lauf = start.slice(0, nx * ny * nz);
  for (let t = 0; t < nT; t++) { if (istGross[t]) continue; kasten(t);
    for (let k = b[4]; k <= b[5]; k++) for (let j = b[2]; j <= b[3]; j++) for (let i = b[0]; i <= b[1]; i++) inhalt[lauf[(k * ny + j) * nx + i]++] = t; }
  return { netz, norm: pruef.norm, g, x0, y0, z0, nx, ny, nz, start, inhalt, gross, marke: new Int32Array(nT), zaehler: 0, abfragen: 0 };
}
function windungRaum(RG, x, y, z) {
  const { netz: { pos, tri }, norm, g, nx, ny, nz, start, inhalt, gross, marke } = RG;
  x += 1.3e-7; y += 2.7e-7; // nie genau auf einer Kante
  const i = Math.floor((x - RG.x0) / g), j = Math.floor((y - RG.y0) / g); let k0 = Math.floor((z - RG.z0) / g); if (k0 < 0) k0 = 0;
  const stempel = ++RG.zaehler; let w = 0;
  const pruefe = (t) => {
    if (marke[t] === stempel) return; marke[t] = stempel;
    const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2];
    const e1 = (pos[b] - pos[a]) * (y - pos[a + 1]) - (pos[b + 1] - pos[a + 1]) * (x - pos[a]);
    const e2 = (pos[c] - pos[b]) * (y - pos[b + 1]) - (pos[c + 1] - pos[b + 1]) * (x - pos[b]);
    const e3 = (pos[a] - pos[c]) * (y - pos[c + 1]) - (pos[a + 1] - pos[c + 1]) * (x - pos[c]);
    if (!((e1 > 0 && e2 > 0 && e3 > 0) || (e1 < 0 && e2 < 0 && e3 < 0))) return;
    const f = e1 + e2 + e3, zt = (e2 * pos[a + 2] + e3 * pos[b + 2] + e1 * pos[c + 2]) / f;
    if (zt > z) w += f > 0 ? 1 : -1; // Dreieck schaut nach oben: der Strahl tritt aus
  };
  if (i >= 0 && i < nx && j >= 0 && j < ny) for (let k = k0; k < nz; k++) for (let q = start[(k * ny + j) * nx + i], e = start[(k * ny + j) * nx + i + 1]; q < e; q++) pruefe(inhalt[q]);
  for (const t of gross) pruefe(t);
  return w;
}
// Nächster Punkt der Gegenseite im Raum: Normale höchstens 35° von gegenläufig zur Normalen N bei P (Kanten, Grate und der Übergang
// zur Boden- oder Randfläche sind keine Wand), P und der Punkt liegen jeweils
// hinter der Fläche des anderen, hinter dem Punkt ist Luft und in der Mitte Material (sonst steckt die Fläche in einem anderen Körper).
function gegenseite(RG, px, py, pz, tP, weit) {
  const { netz: { pos, tri }, norm, g, nx, ny, nz, start, inhalt, gross, marke } = RG;
  const P = [px, py, pz], A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], Q = [0, 0, 0], N0 = norm[3 * tP], N1 = norm[3 * tP + 1], N2 = norm[3 * tP + 2], aus = [];
  const i0 = Math.max(0, Math.floor((px - weit - RG.x0) / g)), i1 = Math.min(nx - 1, Math.floor((px + weit - RG.x0) / g));
  const j0 = Math.max(0, Math.floor((py - weit - RG.y0) / g)), j1 = Math.min(ny - 1, Math.floor((py + weit - RG.y0) / g));
  const k0 = Math.max(0, Math.floor((pz - weit - RG.z0) / g)), k1 = Math.min(nz - 1, Math.floor((pz + weit - RG.z0) / g));
  RG.abfragen++;
  for (let versuch = 0; versuch < 6; versuch++) {
    let best = weit * weit, bt = -1, bx = 0, by = 0, bz = 0;
    const stempel = ++RG.zaehler;
    const pruefe = (t) => {
      if (marke[t] === stempel) return; marke[t] = stempel;
      const n0 = norm[3 * t], n1 = norm[3 * t + 1], n2 = norm[3 * t + 2];
      if (n0 * N0 + n1 * N1 + n2 * N2 > -COS35 || n2 > 0.985 || n2 < -0.985 || aus.includes(t)) return; // waagerechte Flächen (Bett, Rand) sind keine Gegenseite
      for (let k = 0; k < 3; k++) { A[k] = pos[3 * tri[3 * t] + k]; B[k] = pos[3 * tri[3 * t + 1] + k]; C[k] = pos[3 * tri[3 * t + 2] + k]; }
      const d = naechsterPunktDreieck(P, A, B, C, Q); if (d >= best || d < 1e-10) return;
      const vx = Q[0] - px, vy = Q[1] - py, vz = Q[2] - pz;
      if (vx * N0 + vy * N1 + vz * N2 >= 0 || vx * n0 + vy * n1 + vz * n2 <= 0) return;
      best = d; bt = t; bx = Q[0]; by = Q[1]; bz = Q[2];
    };
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let q = start[(k * ny + j) * nx + i], e = start[(k * ny + j) * nx + i + 1]; q < e; q++) pruefe(inhalt[q]);
    for (const t of gross) pruefe(t);
    if (bt < 0) return null;
    // Aufpunkt fürs „dahinter“: ein Stück zur Dreiecksmitte gerückt (auf einer Kante wäre außen nicht eindeutig)
    const a = 3 * tri[3 * bt], b = 3 * tri[3 * bt + 1], c = 3 * tri[3 * bt + 2], f = 0.02;
    const hx = bx + f * ((pos[a] + pos[b] + pos[c]) / 3 - bx), hy = by + f * ((pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - by), hz = bz + f * ((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - bz);
    const e = 2e-4;
    if (windungRaum(RG, hx + e * norm[3 * bt], hy + e * norm[3 * bt + 1], hz + e * norm[3 * bt + 2]) !== 0) { aus.push(bt); continue; }
    if (windungRaum(RG, (px + bx) / 2, (py + by) / 2, (pz + bz) / 2) === 0) { aus.push(bt); continue; }
    return { mm: Math.sqrt(best), x: bx, y: by, z: bz };
  }
  return null;
}
const neueWandKlasse = () => ({ raum: Infinity, eben: Infinity, ebenMin: Infinity, x: 0, y: 0, z: 0, n: -1, messungen: 0, duenn: 0, duennGeschaetzt: 0, duennVon: Infinity, duennBis: -Infinity, schmal: 0 });

// Winkelfenster: Welche Richtungen um die Achse sind in dieser Schicht frei von Material? Abschnitte aus Zeilen und Spalten
// decken Winkelbereiche; was übrig bleibt, sind Durchbrüche (oder die Schicht ist kein geschlossener Ring).
const WINKEL_N = 14400;
function deckeWinkel(Z, quer, deck, rAussen) {
  const { a, b, aStart, nv } = Z, F = WINKEL_N / (2 * Math.PI);
  for (let j = 0; j < nv; j++) {
    let v = Z.v0 + (j + 0.5) * Z.dv; if (Math.abs(v) < 1e-9) v = 1e-9;
    for (let i = aStart[j]; i < aStart[j + 1]; i++) {
      const w0 = quer ? Math.atan2(a[i], v) : Math.atan2(v, a[i]), w1 = quer ? Math.atan2(b[i], v) : Math.atan2(v, b[i]);
      const r = Math.min(Math.hypot(a[i], v), Math.hypot(b[i], v)); // innen ist ein Durchbruch am engsten
      let lo = Math.floor((Math.min(w0, w1) + Math.PI) * F), hi = Math.floor((Math.max(w0, w1) + Math.PI) * F);
      if (lo < 0) lo = 0; if (hi >= WINKEL_N) hi = WINKEL_N - 1;
      if (Math.abs(w0 - w1) > Math.PI) { // über die Naht bei ±180°
        for (let k = hi; k < WINKEL_N; k++) { deck[k] = 1; if (r < rAussen[k]) rAussen[k] = r; }
        for (let k = 0; k <= lo; k++) { deck[k] = 1; if (r < rAussen[k]) rAussen[k] = r; }
      } else for (let k = lo; k <= hi; k++) { deck[k] = 1; if (r < rAussen[k]) rAussen[k] = r; }
    }
  }
}
// → freie Fenster [{ von, laenge (in Winkelschritten), weite (mm), winkel (Grad), r }]
function freieFenster(deck, rAussen) {
  let erste = -1; for (let k = 0; k < WINKEL_N; k++) if (deck[k]) { erste = k; break; }
  if (erste < 0) return [];
  const aus = [];
  for (let q = 1; q <= WINKEL_N; q++) {
    const k = (erste + q) % WINKEL_N;
    if (deck[k]) continue;
    let laenge = 0; const von = k, vor = (k + WINKEL_N - 1) % WINKEL_N;
    while (!deck[(von + laenge) % WINKEL_N]) laenge++;
    const nach = (von + laenge) % WINKEL_N, r = (rAussen[vor] + rAussen[nach]) / 2;
    aus.push({ von, laenge, weite: laenge * 2 * Math.PI / WINKEL_N * r, winkel: ((von + laenge / 2) / WINKEL_N * 360 - 180), r });
    q += laenge - 1;
  }
  return aus;
}
// überlappen sich zwei Fenster auf dem Kreis? Mit Spiel von zwei Schichthöhen Bogen: Ein schräger Schlitz läuft oben spitz zu und
// wandert dabei je Schicht weiter, als er noch breit ist – ohne Spiel zählte seine Spitze als eigenes, winziges Loch.
const fensterTreffen = (p, q, spielMm = 0) => {
  const spiel = Math.ceil(spielMm / (2 * Math.PI * Math.max(1, Math.min(p.r, q.r)) / WINKEL_N));
  for (const versatz of [0, WINKEL_N, -WINKEL_N]) if (p.von + versatz < q.von + q.laenge + spiel && q.von < p.von + versatz + p.laenge + spiel) return true;
  return false;
};

// kleinster Abstand der Strecken einer Schicht von der Achse
function achsAbstand(S) {
  let best = Infinity;
  for (let s = 0; s < S.n; s++) {
    const ax = S.x1[s], ay = S.y1[s], dx = S.x2[s] - ax, dy = S.y2[s] - ay;
    let t = -(ax * dx + ay * dy) / (dx * dx + dy * dy); if (t < 0) t = 0; else if (t > 1) t = 1;
    const d2 = (ax + t * dx) ** 2 + (ay + t * dy) ** 2; if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

// Fläche des Kreisrings rI … rA, die in dieser Schicht NICHT gefüllt ist (mm²)
function ringLuecke(Z, rI, rA) {
  let frei = 0;
  for (let j = 0; j < Z.nv; j++) {
    const y = Z.v0 + (j + 0.5) * Z.dv; if (Math.abs(y) >= rA) continue;
    const X = Math.sqrt(rA * rA - y * y), xi = Math.abs(y) < rI ? Math.sqrt(rI * rI - y * y) : 0;
    for (const [u0, u1] of xi > 0 ? [[-X, -xi], [xi, X]] : [[-X, X]]) {
      let gedeckt = 0;
      for (let i = Z.aStart[j]; i < Z.aStart[j + 1]; i++) { const o = Math.min(u1, Z.b[i]) - Math.max(u0, Z.a[i]); if (o > 0) gedeckt += o; }
      frei += Math.max(0, u1 - u0 - gedeckt);
    }
  }
  return frei * Z.dv;
}

// Umriss der ersten Schicht: Länge aller Streckenstücke, an deren Außenseite kein Material liegt (Vereinigung der Körper)
function umrissLaenge(S, Z, G) {
  let summe = 0;
  for (let s = 0; s < S.n; s++) {
    const dx = S.x2[s] - S.x1[s], dy = S.y2[s] - S.y1[s], l = Math.hypot(dx, dy), k = Math.max(1, Math.ceil(l / 0.5));
    for (let i = 0; i < k; i++) {
      const t = (i + 0.5) / k, x = S.x1[s] + t * dx + 1e-4 * S.ux[s], y = S.y1[s] + t * dy + 1e-4 * S.uy[s];
      if (windung(Z, G, x, y) !== 0) continue;
      // deckungsgleiche Strecken (zwei Körper mit gemeinsamer Außenfläche) nur einmal zählen
      let gleiche = 0; const { x0, y0, g, nx, ny, start, inhalt } = G, ci = Math.floor((x - x0) / g), cj = Math.floor((y - y0) / g);
      if (ci >= 0 && cj >= 0 && ci < nx && cj < ny) for (let q = start[cj * nx + ci]; q < start[cj * nx + ci + 1]; q++) {
        const o = inhalt[q]; if (S.ux[o] * S.ux[s] + S.uy[o] * S.uy[s] < 0.9999) continue;
        const ex = S.x2[o] - S.x1[o], ey = S.y2[o] - S.y1[o], tt = ((x - S.x1[o]) * ex + (y - S.y1[o]) * ey) / (ex * ex + ey * ey);
        if (tt >= 0 && tt <= 1 && Math.abs((x - S.x1[o]) * S.ux[o] + (y - S.y1[o]) * S.uy[o]) < 1e-3) gleiche++;
      }
      summe += l / k / Math.max(1, gleiche);
    }
  }
  return summe;
}

// ---------------------------------------------------------------------------
// Die Prüfung einer Datei
// ---------------------------------------------------------------------------
function pruefeDatei(pfad, opt) {
  const t0 = performance.now();
  const netz = liesStl(pfad), pruef = pruefeNetz(netz), h = opt.schicht, zelle = opt.zelle, plan = planeSchichten(netz, h), N = plan.N;
  const rahmen = 1 + zelle, rr = REGEL.ringD / 2;
  const x0 = Math.min(pruef.xMin, -rr) - rahmen, y0 = Math.min(pruef.yMin, -rr) - rahmen;
  const breite = Math.max(pruef.xMax, rr) + rahmen - x0, hoehe = Math.max(pruef.yMax, rr) + rahmen - y0;
  const nZeilen = Math.ceil(hoehe / zelle), nSpalten = Math.ceil(breite / zelle), nK = pruef.koerper.length;
  const neu = () => ({ S: neuerSpeicher(plan.meiste + 8), Z: neueZeilen(nZeilen, nK), G: neuesGitter(x0, y0, breite, hoehe, 0.5), teil: new Int32Array(0), fenster: [] });
  let alt = neu(), jetzt = neu();
  const Sp = neueZeilen(nSpalten, nK);
  const grenze = h * Math.tan(REGEL.ueberhangGrad * GRAD) + TOL.abstand;
  const R = { // Ergebnis
    datei: pfad, name: basename(pfad).replace(/\.stl$/i, ''), kopf: netz.name, dreiecke: netz.nT, punkte: netz.nP, schicht: h, zelle, schichten: N,
    koerper: pruef.koerper.map((k) => ({ dreiecke: k.dreiecke, volumenMm3: +k.vol.toFixed(1), zVon: +k.zMin.toFixed(3), zBis: +k.zMax.toFixed(3), rMax: +k.rMax.toFixed(3), geschlossen: k.geschlossen, offeneKanten: k.offen, mehrfachKanten: k.mehrfach })),
    entartet: pruef.entartet, masse: { d: +(2 * pruef.rMax).toFixed(3), h: +(pruef.zMax - pruef.zMin).toFixed(3), zMin: +pruef.zMin.toFixed(4) },
    auflage: { grenzeMm: +grenze.toFixed(4), randMax: 0, randMaxGrad: 0, randBei: null, flaecheMax: 0, ohneMm2: 0, schichtenOhne: 0 },
    arten: {}, erste: null, wand: null, loecher: null, fassung: null, teile: 0, teileOhneBett: 0, selbst: 0, selbstBei: null, offeneZeilen: 0,
    maengel: [], bilder: [],
  };
  const art = (name) => (R.arten[name] ||= { stellen: 0, schichten: 0, mm2: 0, zVon: Infinity, zBis: -Infinity, dMax: 0, schlimmste: [] });
  const W = { wand: neueWandKlasse(), flanke: neueWandKlasse() }, RG = baueRaumgitter(netz, pruef);
  const rMin = new Float32Array(N), mitteVoll = new Uint8Array(N), lueckeKlemm = [];
  const flaecheJe = new Float32Array(N), flaechenJe = new Int32Array(N);
  const gVater = [], gBett = [];
  const gW = (i) => { while (gVater[i] !== i) { gVater[i] = gVater[gVater[i]]; i = gVater[i]; } return i; };
  const deck = new Uint8Array(WINKEL_N), rAussen = new Float32Array(WINKEL_N);
  const lochVater = [], lochLauf = []; // je Fenster: { loch, weite, z, winkel, r }
  const lW = (i) => { while (lochVater[i] !== i) { lochVater[i] = lochVater[lochVater[i]]; i = lochVater[i]; } return i; };
  let wurzelPuffer = new Int32Array(1024), gedecktPuffer = new Uint8Array(1024), vieleFlaechen = 0;

  for (let n = 0; n < N; n++) {
    const z = plan.zVon(n), { S, Z, G } = jetzt;
    schneide(netz, pruef, plan, n, S);
    baueZeilen(S, false, y0, zelle, Z); baueZeilen(S, true, x0, zelle, Sp); baueGitter(S, G);
    R.selbst += Z.selbst; if (Z.selbstBei && !R.selbstBei) R.selbstBei = { x: +Z.selbstBei[0].toFixed(2), y: +Z.selbstBei[1].toFixed(2), z: +z.toFixed(2) };
    R.offeneZeilen += Z.offen + Sp.offen;
    // Flächen dieser Schicht
    const nA = Z.nA;
    if (wurzelPuffer.length < nA) { wurzelPuffer = new Int32Array(2 * nA); gedecktPuffer = new Uint8Array(2 * nA); }
    const wurzel = wurzelPuffer, gedeckt = gedecktPuffer;
    flaechenJe[n] = flaechenVon(Z, wurzel);
    let fl = 0; for (let i = 0; i < nA; i++) fl += Z.b[i] - Z.a[i];
    flaecheJe[n] = fl * zelle;
    if (z > REGEL.ringDicke + 1 && flaechenJe[n] >= 6) vieleFlaechen++;
    // räumlicher Zusammenhang: jede Fläche bekommt einen Knoten; Überlappung mit der Schicht darunter verbindet
    const teil = jetzt.teil.length >= nA ? jetzt.teil : (jetzt.teil = new Int32Array(2 * nA + 16));
    for (let i = 0; i < nA; i++) { gedeckt[i] = 0; if (wurzel[i] === i) { teil[i] = gVater.length; gVater.push(gVater.length); gBett.push(n === 0 ? 1 : 0); } }
    for (let i = 0; i < nA; i++) teil[i] = teil[wurzel[i]];
    if (n > 0) {
      const ZA = alt.Z;
      for (let j = 0; j < nZeilen; j++) {
        let p = Z.aStart[j], q = ZA.aStart[j]; const pe = Z.aStart[j + 1], qe = ZA.aStart[j + 1];
        while (p < pe && q < qe) {
          if (Math.min(Z.b[p], ZA.b[q]) > Math.max(Z.a[p], ZA.a[q])) { gedeckt[wurzel[p]] = 1; const a = gW(teil[p]), b = gW(alt.teil[q]); if (a !== b) { gVater[a] = b; gBett[b] |= gBett[a]; } }
          if (Z.b[p] < ZA.b[q]) p++; else q++;
        }
      }
      // Für die Zahl der Teile gilt auch als verbunden, was nach der Regel getragen ist, ohne genau übereinander zu liegen
      // (ein schmaler, schräg wandernder Steg): Abstand ≤ Grenze, geprüft in derselben und den beiden Nachbarzeilen.
      const schraeg = Math.sqrt(Math.max(0, grenze * grenze - zelle * zelle));
      for (let j = 0; j < nZeilen; j++) for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj; if (jj < 0 || jj >= nZeilen) continue;
        const spiel = dj === 0 ? grenze : schraeg, pe = Z.aStart[j + 1], qe = ZA.aStart[jj + 1];
        let p = Z.aStart[j], q = ZA.aStart[jj];
        while (p < pe && q < qe) {
          if (Math.min(Z.b[p], ZA.b[q]) + spiel >= Math.max(Z.a[p], ZA.a[q])) { const a = gW(teil[p]), b = gW(alt.teil[q]); if (a !== b) { gVater[a] = b; gBett[b] |= gBett[a]; } }
          if (Z.b[p] < ZA.b[q]) p++; else q++;
        }
      }
    }
    // --- erste Schicht: liegt auf dem Bett
    if (n === 0) {
      R.erste = { z: +z.toFixed(3), flaecheMm2: +flaecheJe[0].toFixed(1), umrissMm: +umrissLaenge(S, Z, G).toFixed(1), flaechen: flaechenJe[0], bettEbenMm2: +pruef.bettFlaeche.toFixed(1) };
    } else {
      // --- Auflage: Rand (genau) …
      const px = [], py = [], pd = [], pf = [], ZA = alt.Z, GA = alt.G;
      let randMax = 0, rx = 0, ry = 0;
      for (let s = 0; s < S.n; s++) {
        const dx = S.x2[s] - S.x1[s], dy = S.y2[s] - S.y1[s], k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.2));
        for (let i = 0; i < k; i++) {
          const x = S.x1[s] + dx * i / k, y = S.y1[s] + dy * i / k, d = naechste(GA, x, y);
          if (d <= randMax && d <= grenze) continue;
          if (windung(ZA, GA, x, y) !== 0) continue; // liegt über Material
          if (d > randMax) { randMax = d; rx = x; ry = y; }
          // 0 = die Fläche selbst hängt über; 2 = nur die Kante: senkrecht zur Fläche gemessen liegt der Versatz in der Regel
          if (d > grenze) { px.push(x); py.push(y); pd.push(d); pf.push(d < WEIT_WEG && (x - AUS.qx) * S.ux[s] + (y - AUS.qy) * S.uy[s] <= grenze ? 2 : 0); }
        }
      }
      if (randMax > R.auflage.randMax) { R.auflage.randMax = randMax; R.auflage.randBei = { x: rx, y: ry, z, n }; }
      // … und Fläche: Zellmitten in „diese Schicht ohne die darunter“
      let flMax = 0;
      const probe = (u0, u1, y, lA, rA) => {
        const l = u1 - u0;
        if (l <= grenze && (lA || rA)) return;
        for (let x = l < zelle ? (u0 + u1) / 2 : u0 + zelle / 2; x < u1; x += zelle) {
          const d = naechste(GA, x, y);
          if (d > flMax) flMax = d;
          if (d > grenze) { px.push(x); py.push(y); pd.push(d); pf.push(1); }
        }
      };
      for (let j = 0; j < nZeilen; j++) {
        const y = y0 + (j + 0.5) * zelle, qe = ZA.aStart[j + 1]; let q = ZA.aStart[j];
        for (let p = Z.aStart[j]; p < Z.aStart[j + 1]; p++) {
          let x = Z.a[p], lA = false; const ende = Z.b[p];
          while (q < qe && ZA.b[q] <= x) q++;
          for (let k = q; k < qe && ZA.a[k] < ende; k++) {
            if (ZA.a[k] > x) probe(x, ZA.a[k], y, lA, true);
            if (ZA.b[k] > x) x = ZA.b[k]; lA = true;
          }
          if (x < ende) probe(x, ende, y, lA, false);
        }
      }
      if (flMax > R.auflage.flaecheMax) R.auflage.flaecheMax = flMax;
      if (px.length) {
        R.auflage.schichtenOhne++;
        const gesehen = new Set();
        for (const B of ballen(px, py, pd, pf, x0, y0, 2 * zelle)) {
          // Art: Insel (Fläche ohne Berührung nach unten), Brücke (dahinter wieder getragen) oder Überhang (freies Ende)
          let name = 'ueberhang', spann = null;
          const ab = abschnittBei(Z, B.x, B.y, 0.1); let d = naechste(GA, B.x, B.y);
          if (ab >= 0 && !gedeckt[wurzel[ab]]) name = 'insel';
          else if (!B.flaeche && B.zellen <= 4 && B.d < WEIT_WEG) name = 'kante'; // keine Fläche über der Regel, höchstens 4 Zellen
          else if (d >= WEIT_WEG && (d = naechste(GA, B.x, B.y, 300)) >= WEIT_WEG) name = 'insel';
          else if (d > 1e-9) {
            const ex = (B.x - AUS.qx) / d, ey = (B.y - AUS.qy) / d;
            for (let t = zelle / 2; t <= 120; t += zelle / 2) {
              const x = B.x + ex * t, y = B.y + ey * t;
              if (windung(ZA, GA, x, y) !== 0) { name = 'bruecke'; spann = d + t; break; }
              if (windung(Z, G, x, y) === 0) break;
            }
          }
          const A = art(name), mm2 = B.zellen * zelle * zelle;
          A.stellen++; A.mm2 += mm2; if (!gesehen.has(name)) { gesehen.add(name); A.schichten++; }
          if (z < A.zVon) A.zVon = z; if (z > A.zBis) A.zBis = z; if (B.d > A.dMax) A.dMax = B.d;
          R.auflage.ohneMm2 += mm2;
          const e = { n, z: +z.toFixed(3), x: +B.x.toFixed(3), y: +B.y.toFixed(3), d: +Math.min(B.d, WEIT_WEG).toFixed(4), mm2: +mm2.toFixed(3), ...(spann ? { spannweite: +spann.toFixed(2) } : {}) };
          // die schlimmsten Stellen merken (nach Fläche, dann Abstand), höchstens eine je Millimeter Höhe
          const L = A.schlimmste, gleich = L.findIndex((v) => Math.abs(v.z - e.z) < 1 && Math.hypot(v.x - e.x, v.y - e.y) < 3);
          const besser = (p, q) => p.mm2 > q.mm2 || (p.mm2 === q.mm2 && p.d > q.d);
          if (gleich >= 0) { if (besser(e, L[gleich])) L[gleich] = e; } else L.push(e);
          L.sort((p, q) => (besser(p, q) ? -1 : 1)); if (L.length > 8) L.length = 8;
        }
      }
    }
    // --- Wandstärke, Winkelfenster
    messeWand(S, Z, G, n, z, W, RG);
    deck.fill(0); rAussen.fill(1e9); deckeWinkel(Z, false, deck, rAussen); deckeWinkel(Sp, true, deck, rAussen);
    const fenster = freieFenster(deck, rAussen);
    for (const f of fenster) {
      f.nr = lochVater.length; lochVater.push(f.nr); lochLauf.push({ weite: f.weite, z, winkel: f.winkel, r: f.r, n });
      for (const g of alt.fenster) if (fensterTreffen(f, g, 2 * h)) { const a = lW(f.nr), b = lW(g.nr); if (a !== b) lochVater[a] = b; }
    }
    jetzt.fenster = fenster;
    // --- Fassung: wie nah kommt Material der Achse?
    mitteVoll[n] = windung(Z, G, 0, 0) !== 0 ? 1 : 0;
    rMin[n] = mitteVoll[n] ? 0 : (S.n ? achsAbstand(S) : Infinity);
    if (opt.fassung && z < REGEL.ringDicke) lueckeKlemm.push(ringLuecke(Z, REGEL.lochD / 2 + 0.1, REGEL.ringD / 2 - 0.1));
    const tausch = alt; alt = jetzt; jetzt = tausch;
  }
  return werteAus(R, { netz, pruef, plan, W, rMin, mitteVoll, lueckeKlemm, flaecheJe, flaechenJe, gVater, gBett, gW, lochVater, lW, lochLauf, vieleFlaechen, t0, opt, grenze, raster: { x0, y0, breite, hoehe, nZeilen, nK } });
}

// ---------------------------------------------------------------------------
// Auswertung: aus den Messungen werden Mängel (jeder mit Zahlen und Ort)
// ---------------------------------------------------------------------------
const ART_NAME = { insel: 'Insel in der Luft', bruecke: 'Brücke (nur seitlich getragen)', ueberhang: 'Überhang ohne Auflage', kante: 'Kante steiler als 45°' };
function werteAus(R, M) {
  const { netz, pruef, plan, W, rMin, mitteVoll, opt } = M, h = plan.h, N = plan.N, mangel = (art, beleg, ort) => R.maengel.push({ art, beleg, ...(ort || {}) });
  const polar = (x, y) => `r ${Math.hypot(x, y).toFixed(1)} mm, Winkel ${(Math.atan2(y, x) / GRAD).toFixed(0)}°`;
  // a) Netz
  const offene = R.koerper.map((k, i) => ({ k, i })).filter((e) => !e.k.geschlossen), verkehrt = R.koerper.map((k, i) => ({ k, i })).filter((e) => !(e.k.volumenMm3 > 0));
  if (offene.length) mangel('Körper offen', `${offene.length} von ${R.koerper.length} Körpern: ${offene.slice(0, 4).map((e) => `Körper ${e.i + 1} (z ${e.k.zVon} … ${e.k.zBis} mm) ${e.k.offeneKanten} Kanten ohne Gegenkante`).join('; ')}${offene.length > 4 ? ' …' : ''}`);
  if (verkehrt.length) mangel('Körper verkehrt orientiert', verkehrt.slice(0, 4).map((e) => `Körper ${e.i + 1}: Volumen ${e.k.volumenMm3} mm³`).join('; '));
  if (R.offeneZeilen) mangel('Schnitt nicht geschlossen', `${R.offeneZeilen} Rasterzeilen, in denen die Umrisse nicht aufgehen`);
  if (R.masse.d > REGEL.bauraumD + TOL.mass || pruef.zMax > REGEL.bauraumH + TOL.mass) mangel('größer als der Bauraum', `Ø ${R.masse.d} × ${pruef.zMax.toFixed(2)} mm (um die Achse gemessen), erlaubt Ø ${REGEL.bauraumD} × ${REGEL.bauraumH}`);
  if (Math.abs(pruef.zMin) > 0.01) mangel('steht nicht auf dem Bett', `tiefster Punkt bei z = ${pruef.zMin.toFixed(3)} mm`);
  if (!(R.erste && R.erste.flaecheMm2 > 0)) mangel('erste Schicht leer', 'in der ersten Schicht liegt kein Material');
  // c) Auflage
  const A = R.auflage;
  A.randMaxGrad = +(Math.atan(A.randMax / h) / GRAD).toFixed(2); A.randMax = +A.randMax.toFixed(4); A.flaecheMax = +Math.min(A.flaecheMax, WEIT_WEG).toFixed(4); A.ohneMm2 = +A.ohneMm2.toFixed(2);
  if (A.randBei) A.randBei = { z: +A.randBei.z.toFixed(2), r: +Math.hypot(A.randBei.x, A.randBei.y).toFixed(2), winkel: +(Math.atan2(A.randBei.y, A.randBei.x) / GRAD).toFixed(1), n: A.randBei.n };
  for (const [name, a] of Object.entries(R.arten)) {
    a.mm2 = +a.mm2.toFixed(2); a.zVon = +a.zVon.toFixed(2); a.zBis = +a.zBis.toFixed(2); a.dMax = +Math.min(a.dMax, WEIT_WEG).toFixed(4);
    const s = a.schlimmste[0], weit = a.dMax >= WEIT_WEG ? 'mehr als 12 mm' : `${a.dMax.toFixed(3)} mm (entspricht ${(Math.atan(a.dMax / h) / GRAD).toFixed(1)}°)`;
    mangel(ART_NAME[name], `${a.stellen} Stellen in ${a.schichten} Schichten, z ${a.zVon} … ${a.zBis} mm, zusammen ${a.mm2} mm² ohne Auflage, größter Abstand zum Material darunter ${weit}; `
      + `schlimmste Stelle z ${s.z} mm, ${polar(s.x, s.y)}, ${s.mm2} mm²${s.spannweite ? `, Spannweite ≈ ${s.spannweite} mm` : ''}`, { stellen: a.schlimmste, schluessel: name });
  }
  // räumlicher Zusammenhang
  const wurzeln = new Map(); for (let i = 0; i < M.gVater.length; i++) { const w = M.gW(i); wurzeln.set(w, (wurzeln.get(w) || 0) | M.gBett[w] | M.gBett[i]); }
  R.teile = wurzeln.size; R.teileOhneBett = [...wurzeln.values()].filter((b) => !b).length;
  if (R.teile > 1) mangel('nicht aus einem Stück', `${R.teile} getrennte Teile, davon ${R.teileOhneBett} ohne Verbindung zum Bett`);
  // d) Wand, Stege, Löcher
  const durchbrochen = M.vieleFlaechen >= 5, kl = (K) => ({ raum: +K.raum.toFixed(3), eben: +K.eben.toFixed(3), ebenMin: +K.ebenMin.toFixed(3), z: +K.z.toFixed(2), r: +Math.hypot(K.x, K.y).toFixed(2), winkel: +(Math.atan2(K.y, K.x) / GRAD).toFixed(1), x: K.x, y: K.y, n: K.n, neigung: +(K.neigung ?? 0).toFixed(1), messungen: K.messungen, duenn: K.duenn, duennVon: K.duennVon, duennBis: K.duennBis, schmal: K.schmal });
  const wand = durchbrochen || W.flanke.raum >= W.wand.raum ? W.wand : W.flanke, nDuenn = durchbrochen ? W.wand.duenn : W.wand.duenn + W.flanke.duenn, nGesch = durchbrochen ? W.wand.duennGeschaetzt : W.wand.duennGeschaetzt + W.flanke.duennGeschaetzt;
  R.durchbrochen = durchbrochen;
  R.wand = wand.messungen ? { ...kl(wand), duenn: nDuenn, ebenMin: +Math.min(durchbrochen ? Infinity : W.flanke.ebenMin, W.wand.ebenMin, wand.ebenMin).toFixed(3) } : null;
  if (R.wand && R.wand.raum < REGEL.wandMin - TOL.wand) {
    mangel('Wand zu dünn', `dünnste Stelle ${R.wand.raum} mm senkrecht zur Haut (im Raum gemessen; in der Schichtebene ${R.wand.eben} mm; Haut dort ${R.wand.neigung}° gegen die Senkrechte geneigt) bei z ${R.wand.z} mm, ${polar(wand.x, wand.y)}; ${nDuenn} Messstellen unter ${REGEL.wandMin} mm${nGesch ? ` (dazu ${nGesch} nur geschätzt)` : ''}`
      + `, z ${Math.min(W.wand.duennVon, durchbrochen ? Infinity : W.flanke.duennVon).toFixed(1)} … ${Math.max(W.wand.duennBis, durchbrochen ? -Infinity : W.flanke.duennBis).toFixed(1)} mm`,
    { stellen: [{ n: wand.n, z: R.wand.z, x: wand.x, y: wand.y }], schluessel: 'wand' });
  }
  if (durchbrochen && W.flanke.messungen) {
    R.steg = kl(W.flanke);
    if (R.steg.raum < REGEL.stegMin - TOL.steg) mangel('Steg zu schmal', `schmalster Steg ${R.steg.raum} mm zwischen zwei Lochflanken (im Raum gemessen; in der Schichtebene ${R.steg.eben} mm) bei z ${R.steg.z} mm, ${polar(W.flanke.x, W.flanke.y)}; ${W.flanke.schmal} Messstellen unter ${REGEL.stegMin} mm (geschätzt)`,
      { stellen: [{ n: W.flanke.n, z: R.steg.z, x: W.flanke.x, y: W.flanke.y }], schluessel: 'steg' });
  }
  // Durchbrüche: Fenster über die Schichten zu Löchern verbunden. Was bis in die oberste Schicht reicht, ist eine Kerbe im Rand.
  const loecher = new Map(), zOben = plan.zVon(N - 1);
  M.lochLauf.forEach((f, i) => { const w = M.lW(i); let L = loecher.get(w); if (!L) { L = { weite: 0, zVon: f.z, zBis: f.z, z: f.z, winkel: f.winkel, r: f.r, n: f.n }; loecher.set(w, L); } if (f.weite > L.weite) { L.weite = f.weite; L.z = f.z; L.winkel = f.winkel; L.r = f.r; L.n = f.n; } if (f.z < L.zVon) L.zVon = f.z; if (f.z > L.zBis) L.zBis = f.z; });
  const alleLoecher = [...loecher.values()], kerben = alleLoecher.filter((l) => l.zBis >= zOben - 1e-9), lochListe = alleLoecher.filter((l) => l.zBis < zOben - 1e-9).sort((p, q) => p.weite - q.weite);
  R.loecher = { anzahl: lochListe.length, kerbenAmRand: kerben.length };
  if (opt.loecher && lochListe.length) {
    const k = lochListe[0], zuKlein = lochListe.filter((l) => l.weite < REGEL.lochMin - TOL.loch), ort = (l) => ({ stellen: [{ n: l.n, z: +l.z.toFixed(2), x: l.r * Math.cos(l.winkel * GRAD), y: l.r * Math.sin(l.winkel * GRAD) }], schluessel: 'loch' });
    Object.assign(R.loecher, { kleinsteWeite: +k.weite.toFixed(2), kleinsteBei: { z: +k.z.toFixed(2), winkel: +k.winkel.toFixed(1), hoehe: +(k.zBis - k.zVon + h).toFixed(1) }, groessteWeite: +lochListe.at(-1).weite.toFixed(2),
      kleinsteHoehe: +(Math.min(...lochListe.map((l) => l.zBis - l.zVon)) + h).toFixed(1), zVon: +Math.min(...lochListe.map((l) => l.zVon)).toFixed(1), zBis: +Math.max(...lochListe.map((l) => l.zBis)).toFixed(1), unterRegel: zuKlein.length });
    if (!durchbrochen) { const g = lochListe.at(-1); mangel('Wand unterbrochen', `${lochListe.length} Öffnung${lochListe.length === 1 ? '' : 'en'} in einer sonst geschlossenen Wand; größte ${g.weite.toFixed(2)} mm weit, ${(g.zBis - g.zVon + h).toFixed(1)} mm hoch, bei z ${g.z.toFixed(1)} mm, Winkel ${g.winkel.toFixed(0)}°`, ort(g)); }
    else if (zuKlein.length) mangel('Loch nicht frei', `${zuKlein.length} von ${lochListe.length} Durchbrüchen sind an ihrer weitesten Stelle schmaler als ${REGEL.lochMin} mm; kleinster ${k.weite.toFixed(2)} mm weit, ${(k.zBis - k.zVon + h).toFixed(1)} mm hoch, bei z ${k.z.toFixed(1)} mm, Winkel ${k.winkel.toFixed(0)}°`, ort(k));
  }
  if (opt.loecher && kerben.length && !durchbrochen) mangel('Rand unterbrochen', `${kerben.length} Kerbe${kerben.length === 1 ? '' : 'n'} im oberen Rand, größte ${Math.max(...kerben.map((l) => l.weite)).toFixed(2)} mm weit`);
  // e) Fassung
  if (opt.fassung) {
    const F = R.fassung = {}, bereich = (zA, zB, offenA) => { let m = Infinity, zBei = null, voll = false; for (let n = 0; n < N; n++) { const z = plan.zVon(n); if ((offenA ? z > zA : z >= zA) && z <= zB) { if (rMin[n] < m) { m = rMin[n]; zBei = z; } if (mitteVoll[n]) voll = true; } } return { m, zBei, voll }; };
    const loch = bereich(0, REGEL.ringDicke - 1e-9), frei = bereich(REGEL.ringDicke, REGEL.ringFreiH, true), lampe = bereich(REGEL.lampeVon, REGEL.lampeBis);
    F.lochD = +(2 * loch.m).toFixed(3); F.ringFreiD = +(2 * frei.m).toFixed(3); F.lampeFreiD = lampe.zBei === null ? null : +(2 * lampe.m).toFixed(3); F.oeffnungD = +(2 * rMin[N - 1]).toFixed(3);
    if (loch.voll || loch.m < REGEL.lochD / 2 - TOL.mass) mangel('Loch nicht frei', loch.voll ? `im Fassungsloch liegt Material auf der Achse (unterhalb z ${REGEL.ringDicke} mm)` : `im Fassungsloch (Ø ${REGEL.lochD} mm) liegt Material: frei nur Ø ${F.lochD} mm bei z ${loch.zBei.toFixed(1)} mm`, { stellen: [{ n: Math.max(0, Math.round((loch.zBei ?? h / 2) / h - 0.5)), z: loch.zBei ?? h / 2, x: 0, y: 0 }], schluessel: 'fassung', weit: 80 });
    if (frei.voll || frei.m < REGEL.ringFreiD / 2 - TOL.mass) mangel('Freiraum über dem Ring belegt', `zwischen z ${REGEL.ringDicke} und ${REGEL.ringFreiH} mm soll Ø ${REGEL.ringFreiD} mm frei sein, frei ist Ø ${F.ringFreiD} mm (z ${frei.zBei.toFixed(1)} mm)`, { stellen: [{ n: Math.round(frei.zBei / h - 0.5), z: frei.zBei, x: 0, y: 0 }], schluessel: 'fassung', weit: 80 });
    if (lampe.zBei !== null && (lampe.voll || lampe.m < REGEL.lampeR - TOL.mass)) mangel('Freiraum ums Leuchtmittel belegt', `zwischen z ${REGEL.lampeVon} und ${REGEL.lampeBis} mm soll Ø ${2 * REGEL.lampeR} mm frei sein, frei ist Ø ${F.lampeFreiD} mm (z ${lampe.zBei.toFixed(1)} mm)`, { stellen: [{ n: Math.round(lampe.zBei / h - 0.5), z: lampe.zBei, x: 0, y: 0 }], schluessel: 'fassung', weit: 130 });
    if (F.oeffnungD < REGEL.oeffnungD - TOL.mass) mangel('Lichtöffnung zu eng', `oberste Schicht: lichte Weite Ø ${F.oeffnungD} mm, verlangt Ø ${REGEL.oeffnungD} mm`);
    // Klemmfläche: am Bett eben (Schnitt 0,02 mm über dem Bett ist im Ring voll) und über die ganze Ringdicke voll
    const S0 = neuerSpeicher(netz.nT), Z0 = neueZeilen(Math.ceil((2 * REGEL.ringD / 2 + 4) / opt.zelle), pruef.koerper.length);
    schneide(netz, pruef, plan, -1, S0, 0.02); baueZeilen(S0, false, -REGEL.ringD / 2 - 2, opt.zelle, Z0);
    F.klemmLueckeBettMm2 = +ringLuecke(Z0, REGEL.lochD / 2 + 0.1, REGEL.ringD / 2 - 0.1).toFixed(3);
    F.klemmLueckeMaxMm2 = +Math.max(0, ...M.lueckeKlemm).toFixed(3);
    const ringMm2 = Math.PI * ((REGEL.ringD / 2 - 0.1) ** 2 - (REGEL.lochD / 2 + 0.1) ** 2);
    if (F.klemmLueckeBettMm2 > TOL.flaeche || Math.abs(pruef.zMin) > 0.01) mangel('Klemmfläche nicht eben', `0,02 mm über dem Bett fehlen im Ring Ø ${REGEL.lochD} … ${REGEL.ringD} mm ${F.klemmLueckeBettMm2} von ${ringMm2.toFixed(0)} mm²`, { stellen: [{ n: 0, z: h / 2, x: 0, y: 0 }], schluessel: 'fassung', weit: 80 });
    if (F.klemmLueckeMaxMm2 > TOL.flaeche) { const n = M.lueckeKlemm.indexOf(Math.max(...M.lueckeKlemm)); mangel('Klemmfläche nicht voll', `im Ring Ø ${REGEL.lochD} … ${REGEL.ringD} mm fehlen bei z ${plan.zVon(n).toFixed(1)} mm ${F.klemmLueckeMaxMm2} von ${ringMm2.toFixed(0)} mm²`, { stellen: [{ n, z: plan.zVon(n), x: 0, y: 0 }], schluessel: 'fassung', weit: 80 }); }
  }
  // Übersicht je Höhe (für das Protokoll): Fläche und Zahl der Flächen in 10 gleichmäßig verteilten Schichten
  R.profil = Array.from({ length: Math.min(10, N) }, (_, i) => { const n = Math.round(i * (N - 1) / Math.max(1, Math.min(10, N) - 1)); return { z: +plan.zVon(n).toFixed(1), mm2: +M.flaecheJe[n].toFixed(1), flaechen: M.flaechenJe[n], freiD: Number.isFinite(rMin[n]) ? +(2 * rMin[n]).toFixed(1) : null }; });
  R.bestanden = R.maengel.length === 0;
  // Bilder der Mängel mit Ort
  if (opt.bild) for (const m of R.maengel) for (const s of (m.stellen || []).slice(0, opt.bilder)) {
    const datei = join(opt.bild, `${R.name}-${m.schluessel}-z${s.z.toFixed(2).replace('.', 'k')}${s.x || s.y ? `-w${Math.round(Math.atan2(s.y, s.x) / GRAD)}` : ''}.png`);
    zeichne(M, R, m, s, m.weit || (m.schluessel === 'wand' || m.schluessel === 'steg' ? 8 : 14), datei);
    s.bild = datei; R.bilder.push(datei);
  }
  R.sekunden = +((performance.now() - M.t0) / 1000).toFixed(1);
  return R;
}

// ---------------------------------------------------------------------------
// f) Bilder: eigener kleiner PNG-Schreiber (RGB, 8 Bit) und das Bild einer Schicht mit markierter Stelle
// ---------------------------------------------------------------------------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function schreibePng(pfad, b, h, rgb) {
  const stueck = (typ, daten) => { const kopf = Buffer.alloc(8), ende = Buffer.alloc(4), td = Buffer.concat([Buffer.from(typ, 'latin1'), daten]); kopf.writeUInt32BE(daten.length, 0); td.copy(kopf, 4, 0, 4); ende.writeUInt32BE(crc32(td), 0); return Buffer.concat([kopf.subarray(0, 4), td, ende]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(b, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const roh = Buffer.alloc(h * (3 * b + 1)); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * 3 * b, 3 * b).copy(roh, y * (3 * b + 1) + 1);
  writeFileSync(pfad, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), stueck('IHDR', ihdr), stueck('IDAT', deflateSync(roh, { level: 6 })), stueck('IEND', Buffer.alloc(0))]));
}
// Schrift 5 × 7 (Ziffern, Großbuchstaben, ein paar Zeichen); je Zeichen 7 Zeilen zu 5 Bit
const SCHRIFT = (() => {
  const roh = {
    0: '0e11131519110e', 1: '040c040404040e', 2: '0e11010204081f', 3: '1e01010e01011e', 4: '02060a121f0202', 5: '1f101e0101110e', 6: '0608101e11110e', 7: '1f010204080808', 8: '0e11110e11110e', 9: '0e11110f01020c',
    A: '0e11111f111111', B: '1e11111e11111e', C: '0e11101010110e', D: '1e11111111111e', E: '1f10101e10101f', F: '1f10101e101010', G: '0e11101711110f', H: '1111111f111111', I: '0e04040404040e', J: '0702020202120c',
    K: '11121418141211', L: '1010101010101f', M: '111b1515111111', N: '11191513111111', O: '0e11111111110e', P: '1e11111e101010', Q: '0e11111115120d', R: '1e11111e141211', S: '0f10100e01011e', T: '1f040404040404',
    U: '1111111111110e', V: '11111111110a04', W: '11111115151b11', X: '11110a040a1111', Y: '11110a04040404', Z: '1f01020408101f',
    '.': '00000000000c0c', ',': '00000000000408', '-': '0000001f000000', '=': '00001f001f0000', ':': '000c0c000c0c00', '°': '0c12120c000000', '/': '01020204080810', '>': '08040201020408', '<': '02040810080402', '(': '02040808080402', ')': '08040202020408',
  };
  const aus = {}; for (const [k, v] of Object.entries(roh)) aus[k] = Array.from({ length: 7 }, (_, i) => parseInt(v.slice(2 * i, 2 * i + 2), 16));
  return aus;
})();
const klartext = (t) => String(t).toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS').replace(/Ø/g, 'D').replace(/[––]/g, '-').replace(/≈/g, '=').replace(/²/g, '2');
function neuesBild(b, h) {
  const rgb = new Uint8Array(3 * b * h).fill(255);
  const B = { b, h, rgb,
    punkt(x, y, f) { if (x >= 0 && y >= 0 && x < b && y < h) { const o = 3 * (y * b + x); rgb[o] = f[0]; rgb[o + 1] = f[1]; rgb[o + 2] = f[2]; } },
    rechteck(x0, y0, w, hh, f) { for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + w; x++) B.punkt(x, y, f); },
    rahmen(x0, y0, w, hh, f, d = 1) { B.rechteck(x0, y0, w, d, f); B.rechteck(x0, y0 + hh - d, w, d, f); B.rechteck(x0, y0, d, hh, f); B.rechteck(x0 + w - d, y0, d, hh, f); },
    kreis(cx, cy, r, f, d = 2) { for (let w = 0; w < 720; w++) for (let q = 0; q < d; q++) B.punkt(Math.round(cx + (r + q) * Math.cos(w * Math.PI / 360)), Math.round(cy + (r + q) * Math.sin(w * Math.PI / 360)), f); },
    text(x, y, t, f, gr = 2) { let cx = x; for (const z of klartext(t)) { const g = SCHRIFT[z]; if (g) for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (16 >> c)) B.rechteck(cx + c * gr, y + r * gr, gr, gr, f); cx += 6 * gr; } return cx; },
  };
  return B;
}
const FARBE = { darunter: [170, 205, 240], getragen: [125, 125, 125], luft: [245, 165, 40], ohne: [215, 25, 25], marke: [225, 0, 200], schrift: [20, 20, 20], linie: [200, 200, 200] };
const schnittLager = new Map(); // Schicht → { S, Z, G } der zuletzt gezeichneten Schichten dieser Datei
function schichtFuerBild(M, n) {
  const key = `${M.netz.name}|${M.netz.nT}|${n}`;
  if (schnittLager.has(key)) return schnittLager.get(key);
  const { x0, y0, breite, hoehe, nZeilen, nK } = M.raster, S = neuerSpeicher(M.plan.start[n + 1] - M.plan.start[n] + 8);
  schneide(M.netz, M.pruef, M.plan, n, S);
  const e = { S, Z: baueZeilen(S, false, y0, M.opt.zelle, neueZeilen(nZeilen, nK)), G: baueGitter(S, neuesGitter(x0, y0, breite, hoehe, 0.5)) };
  if (schnittLager.size >= 6) schnittLager.delete(schnittLager.keys().next().value);
  schnittLager.set(key, e);
  return e;
}
// Links die ganze Schicht, rechts der Ausschnitt um die Stelle (Kantenlänge „weit“ mm); Stelle magenta eingekreist.
function zeichne(M, R, m, s, weit, datei) {
  const P = 620, RAND = 10, KOPF = 44, FUSS = 30, b = 2 * P + 3 * RAND, hh = P + KOPF + FUSS, B = neuesBild(b, hh), n = s.n, z = M.plan.zVon(n);
  const oben = schichtFuerBild(M, n), unten = n > 0 ? schichtFuerBild(M, n - 1) : null;
  const halb = Math.max(M.pruef.rMax, REGEL.ringD / 2) + 3;
  const feld = (px0, cx, cy, kante) => { // Mitte (cx, cy), Kantenlänge in mm
    const mm = kante / P;
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
      const x = cx + (i + 0.5 - P / 2) * mm, y = cy - (j + 0.5 - P / 2) * mm;
      const inN = windung(oben.Z, oben.G, x, y) !== 0, inA = unten ? windung(unten.Z, unten.G, x, y) !== 0 : inN;
      if (!inN && !inA) continue;
      let f = inN ? FARBE.getragen : FARBE.darunter;
      if (inN && !inA) f = naechste(unten.G, x, y, 3) > M.grenze ? FARBE.ohne : FARBE.luft;
      B.punkt(px0 + i, KOPF + j, f);
    }
    B.rahmen(px0 - 1, KOPF - 1, P + 2, P + 2, FARBE.linie);
    // Maßstab
    let stab = 1; for (const v of [0.5, 1, 2, 5, 10, 20, 50, 100]) if (v / mm <= P / 4) stab = v;
    B.rechteck(px0 + 12, KOPF + P - 16, Math.round(stab / mm), 3, FARBE.schrift); B.text(px0 + 12, KOPF + P - 34, `${stab} MM`, FARBE.schrift);
    return (x, y) => [Math.round(px0 + (x - cx) / mm + P / 2), Math.round(KOPF + (cy - y) / mm + P / 2)];
  };
  const zuL = feld(RAND, 0, 0, 2 * halb), zuR = feld(2 * RAND + P, s.x, s.y, weit);
  const [lx, ly] = zuL(s.x, s.y), [rx, ry] = zuR(s.x, s.y), q = Math.max(6, Math.round(weit / (2 * halb) * P / 2));
  B.rahmen(lx - q, ly - q, 2 * q, 2 * q, FARBE.marke, 2); B.kreis(rx, ry, 26, FARBE.marke, 2);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let t = 30; t < 44; t++) for (let d = -1; d <= 0; d++) B.punkt(rx + dx * t + dy * d, ry + dy * t + dx * d, FARBE.marke);
  B.text(RAND, 6, `${R.name}:  ${m.art}`, FARBE.schrift, 2);
  B.text(RAND, 24, `Z ${z.toFixed(2)} MM (SCHICHT ${n + 1})  R ${Math.hypot(s.x, s.y).toFixed(1)} MM  WINKEL ${(Math.atan2(s.y, s.x) / GRAD).toFixed(0)}°${s.d ? `  ABSTAND ${s.d >= WEIT_WEG ? '> 12' : s.d.toFixed(3)} MM` : ''}${s.mm2 ? `  ${s.mm2} MM2` : ''}`, FARBE.schrift, 2);
  B.text(2 * RAND + P + 12, KOPF + 8, `AUSSCHNITT ${weit} MM`, FARBE.schrift, 2);
  let x = RAND; const yF = KOPF + P + 9;
  for (const [f, t] of [[FARBE.getragen, 'SCHICHT, GETRAGEN'], [FARBE.luft, 'UEBER LUFT, IN DER REGEL'], [FARBE.ohne, 'OHNE AUFLAGE (> 45°)'], [FARBE.darunter, 'NUR SCHICHT DARUNTER']]) { B.rechteck(x, yF, 14, 14, f); x = B.text(x + 20, yF, t, FARBE.schrift, 2) + 24; }
  schreibePng(datei, b, hh, B.rgb);
}

// ---------------------------------------------------------------------------
// Aufruf
// ---------------------------------------------------------------------------
const de = (x, stellen = 1) => (Number.isFinite(x) ? x.toFixed(stellen).replace('.', ',') : '–');
function zeile(R) {
  const A = R.auflage, t = [];
  t.push(`Ø ${de(R.masse.d)} × ${de(R.masse.h)} mm`);
  t.push(`${R.koerper.length} Körper${R.koerper.every((k) => k.geschlossen) ? ' (alle dicht)' : ' (OFFEN)'}, ${R.teile === 1 ? 'ein Teil' : `${R.teile} Teile`}`);
  t.push(`${R.schichten} Schichten`);
  t.push(`Auflage: Rand höchstens ${de(A.randMax, 3)} mm = ${de(A.randMaxGrad, 1)}°${A.randBei ? ` (z ${de(A.randBei.z)})` : ''}, Fläche ${de(A.flaecheMax, 3)} mm, ohne Auflage ${de(A.ohneMm2, 2)} mm²`);
  if (R.wand) t.push(`Wand ≥ ${de(R.wand.raum, 2)} mm (z ${de(R.wand.z)}; in der Ebene ≥ ${de(R.wand.ebenMin, 2)})`);
  if (R.durchbrochen) t.push(`durchbrochen: ${R.loecher.anzahl} Löcher${R.loecher.kleinsteWeite ? `, Weite ${de(R.loecher.kleinsteWeite, 2)} … ${de(R.loecher.groessteWeite, 2)} mm` : ''}${R.steg ? `, Steg ≥ ${de(R.steg.raum, 2)} mm` : `, Steg > ${WAND_WEIT} mm`}`);
  if (R.erste) t.push(`erste Schicht ${de(R.erste.flaecheMm2, 0)} mm², Umriss ${de(R.erste.umrissMm, 0)} mm, ${R.erste.flaechen} Fläche${R.erste.flaechen === 1 ? '' : 'n'}`);
  if (R.fassung) t.push(`Fassung: Loch Ø ${de(R.fassung.lochD, 2)}, über dem Ring Ø ${de(R.fassung.ringFreiD, 1)}, ums Leuchtmittel Ø ${R.fassung.lampeFreiD === null ? '–' : de(R.fassung.lampeFreiD, 1)}, Öffnung Ø ${de(R.fassung.oeffnungD, 1)}, Klemmfläche fehlt ${de(Math.max(R.fassung.klemmLueckeBettMm2, R.fassung.klemmLueckeMaxMm2), 2)} mm²`);
  if (R.selbst) t.push(`Mehrfachdeckung in ${R.selbst} Zeilenstellen (ein Körper überdeckt sich selbst – etwa zwei, die sich in Punkten berühren; wird wie im Slicer vereinigt, kein Mangel)`);
  t.push(`${de(R.sekunden)} s`);
  return `${R.bestanden ? 'bestanden ' : 'AUFFÄLLIG '} ${R.name}: ${t.join('; ')}`;
}

function haupt(argv) {
  const opt = { schicht: 0.2, zelle: 0.15, bild: null, bilder: 3, protokoll: null, fassung: true, loecher: true, leise: false }, dateien = [];
  for (const a of argv) {
    const m = /^--([a-z]+)(?:=(.*))?$/.exec(a);
    if (!m) { dateien.push(a); continue; }
    const [, k, v] = m;
    if (k === 'schicht' || k === 'zelle') { opt[k] = Number(String(v).replace(',', '.')); if (!(opt[k] > 0.01 && opt[k] <= 2)) return 2; }
    else if (k === 'bild' || k === 'protokoll') { if (!v) return 2; opt[k] = v; }
    else if (k === 'bilder') { opt.bilder = Math.max(1, Math.min(8, Number(v) | 0)); }
    else if (k === 'fassung') opt.fassung = v !== 'aus';
    else if (k === 'loecher') opt.loecher = v !== 'aus';
    else if (k === 'leise') opt.leise = true;
    else return 2;
  }
  if (!dateien.length) return 2;
  if (opt.bild) mkdirSync(opt.bild, { recursive: true });
  let auffaellig = 0;
  for (const pfad of dateien) {
    let R;
    try { R = pruefeDatei(pfad, opt); } catch (e) {
      console.log(`AUFFÄLLIG  ${basename(pfad)}: nicht prüfbar – ${e.message}`);
      if (opt.protokoll) appendFileSync(opt.protokoll, `${JSON.stringify({ datei: pfad, bestanden: false, fehler: e.message })}\n`);
      auffaellig++; continue;
    }
    console.log(zeile(R));
    if (!opt.leise) for (const m of R.maengel) console.log(`    ✗ ${m.art}: ${m.beleg}${(m.stellen || []).some((s) => s.bild) ? `\n      Bild: ${m.stellen.filter((s) => s.bild).map((s) => s.bild).join(', ')}` : ''}`);
    if (opt.protokoll) appendFileSync(opt.protokoll, `${JSON.stringify({ zeit: new Date().toISOString(), ...R })}\n`);
    if (!R.bestanden) auffaellig++;
  }
  return auffaellig ? 1 : 0;
}

const code = haupt(process.argv.slice(2));
if (code === 2) {
  console.error('Aufruf: node tools/lampen-schichten.mjs <datei.stl> … [--schicht=0.2] [--zelle=0.15] [--bild=<ordner>] [--bilder=3] [--protokoll=<datei.jsonl>] [--fassung=aus] [--loecher=aus] [--leise]');
}
process.exit(code);
