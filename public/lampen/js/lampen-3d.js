// formsam — Lampenschirme aus dem 3D-Drucker: die Bühne des Schirm-Konfigurators (three.js r160, Vorschau auf dem Testsystem)
//
//   const buehne = await erzeugeBuehne(behaelter, { vereinfacht: false });
//   buehne.zeige(netz, { hex: '#efe9dc', finish: 'matt' });   // netz von baueSchirm (Drucklage, mm)
//   buehne.licht(true); buehne.modus('stehend'); const blob = await buehne.foto({ breite: 1200, hoehe: 1200 });
//
// Was man sieht: den Schirm an der Einheitsfassung — HÄNGEND (Kabel, Fassung oben, Schirm umgedreht, Wand dahinter) oder STEHEND
// (eine Tischleuchte: gedrungener Holzsockel, obenauf die dunkle Fassung, Textilkabel über den Tisch; Schirm wie gedruckt, Öffnung
// oben — das Licht fällt nach oben an Wand und Decke). LICHT AUS: helles Studio wie im Vasen-Konfigurator
// (RoomEnvironment, ACES, weiche Schatten, Material je Finish). LICHT AN: der Raum wird dunkel und warm, das Leuchtmittel leuchtet,
// der Schirm GLÜHT im Durchlicht, die Innenhaut ist hell, aus der Öffnung fällt ein Lichtkegel auf die Wand, und durchbrochene
// Schirme werfen ihr Muster als Schatten (Würfel-Schattenkarte des Punktlichts — nur neu gerechnet, wenn Netz oder Modus wechseln).
//
// Das Glühen ist KEIN physikalisches Durchlicht-Material (zu langsam, unberechenbar), sondern eine Emission je Punkt, im
// Vertex-Shader gerechnet aus: dem Attribut „dicke“ (Wandstärke dort in mm — dünn = hell, Ring und Speichen mit 99 = dunkel; so
// zeigt ein Relief sein Muster wie eine Lithophanie), der Lage zum Leuchtmittel (nah und frontal = heller) und der Farbe
// (durchlass(): helle Farben lassen viel Licht durch, dunkle fast keines, Metall weniger als Matt). Siehe schirmMaterial().
//
// Koordinaten: Die Szene rechnet in Millimetern, y zeigt nach oben. Die Gruppe „leuchte“ trägt Schirm, Fassung und Leuchtmittel
// in DRUCKLAGE mit y = Drucklage-z (Ringebene y = 0, Schirm wächst nach +y); stehend bleibt sie so, hängend wird sie umgedreht.
//
// Gerendert wird nur bei Bedarf (bestelle()); solange Dämpfung, Überblendung oder Einblenden laufen, läuft die Schleife weiter.
// Steht die Bühne still, folgt auf Bildschirmen mit einfacher Pixeldichte ein RUHEBILD in doppelter Auflösung (zustand.scharf; siehe
// ruhebild()). ruhe() meldet sich, sobald nichts mehr läuft — also VOR dem Ruhebild.

import * as THREE from '../../vendor/three.module.js';
import * as G from './lampen-geometrie.js';

const K = G.KENNWERTE;

// OrbitControls und RoomEnvironment aus public/vendor importieren three.js als 'three' — das löst nur eine Import-Map auf. /lampen hat
// eine (lib/lampen-seite.js, wie die Startseite: { "imports": { "three": "/vendor/three.module.js" } }) — sie zeigt auf dieselbe Adresse wie
// der Import oben, three.js wird also genau einmal geladen. Fehlt sie auf einer Seite, wird der Quelltext geholt und der Verweis auf
// dieselbe three.js-Datei umgeschrieben, die auch dieses Modul benutzt (eine einzige three.js-Instanz, kein zweites Laden).
let zusatz = null;
function ladeZusatz() {
  const eins = async (datei) => {
    const adresse = new URL('../../vendor/' + datei, import.meta.url).href;
    try { return await import(adresse); } catch { /* keine Import-Map → umschreiben */ }
    const antwort = await fetch(adresse); if (!antwort.ok) throw new Error('Bühne: ' + datei + ' fehlt');
    const text = (await antwort.text()).replace(/from\s*['"]three['"]/g, `from '${new URL('../../vendor/three.module.js', import.meta.url).href}'`);
    const blob = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    try { return await import(blob); } finally { URL.revokeObjectURL(blob); }
  };
  return zusatz || (zusatz = Promise.all([eins('OrbitControls.js'), eins('RoomEnvironment.js')])
    .then(([a, b]) => ({ OrbitControls: a.OrbitControls, RoomEnvironment: b.RoomEnvironment }), (e) => { zusatz = null; throw e; }));
}
const GRAD = Math.PI / 180;
const klemme = (x, a, b) => Math.min(b, Math.max(a, x));
const mische = (a, b, t) => a + (b - a) * t;
const weich = (t) => { const u = klemme(t, 0, 1); return u * u * (3 - 2 * u); };

// Finishes wie im Vasen-Konfigurator (FINISH_PROPS in public/js/app.js)
const FINISH = {
  matt: { roughness: 0.62, metalness: 0.0, clearcoat: 0.0, clearcoatRoughness: 0.5 },
  glanz: { roughness: 0.16, metalness: 0.04, clearcoat: 0.75, clearcoatRoughness: 0.18 },
  metall: { roughness: 0.35, metalness: 0.86, clearcoat: 0.0, clearcoatRoughness: 0.5 },   // etwas rauer und nicht ganz Metall: breite Glanzbänder statt schwarzer Gürtel
};

// Maße der Bühne (mm)
const LAMPE_Y = K.FASSUNG_RAGT + K.LEUCHTMITTEL.l - K.LEUCHTMITTEL.d / 2 - 6; // Lichtschwerpunkt: knapp unter der Mitte der Glaskugel
const LAMPE_ENDE = K.FASSUNG_RAGT + K.LEUCHTMITTEL.l;                          // ≈ 155 mm ab Ringebene
const WAND_Z = -230;          // Wand hinter der Leuchte (Abstand von der Achse)
const SOCKEL_H = 104;         // stehend: Höhe des Sockels der Tischleuchte
const SOCKEL_OBEN = 20;       // so weit unter der Ringebene endet der Sockel — dazwischen sieht man die dunkle Fassung
const FUSS_H = SOCKEL_H + SOCKEL_OBEN;   // stehend: Ringebene über der Tischfläche
const HAENG_Y = 1000;         // hängend: Höhe der Ringebene (die Tischfläche ist dann ausgeblendet)
const WARM = new THREE.Color(1.0, 0.63, 0.33);   // warmweiß ≈ 2700 K (linear)
const kuehlFilter = (kuehl) => { const k = 1 - 0.63 * kuehl; return new THREE.Color(Math.pow(WARM.r, k), Math.pow(WARM.g, k), Math.pow(WARM.b, k)); };   // siehe durchlass()
const RAND_AN = 0.32;          // glühendes Leuchtmittel: so viel vom Glühen bleibt am Rand der Kugel (Rot; Grün und Blau fallen stärker)
// Leuchtmittel (mattes LED-Leuchtmittel): Glühen in der Mitte bei Licht an / aus (linear, vor ACES), wie schnell es zum Rand abfällt, und
// der Sockel: unter GLAS_HALS[0] mm (ab Ringebene) ist es weißer Kunststoff, der kaum leuchtet (GLAS_HALS[2]), ab GLAS_HALS[1] das Glas
const GLAS_AN = [3.1, 2.15, 1.2], GLAS_AUS = 0.1, GLAS_ABFALL = 1.7, GLAS_HALS = [K.FASSUNG_RAGT + 7, K.FASSUNG_RAGT + 27, 0.2];
const HINTEN_MM = 24, PROFIL_N = 16;   // „Innenhaut nach hinten“ (schirmMaterial): Versatz im Tiefenpuffer, Stützstellen der Grundform
const KNICK_GRAD = 28;        // Kanten schärfer als dieser Winkel bleiben scharf (Plissee, Facetten, Lochränder), flachere werden weich

/**
 * Wie viel Licht eine Farbe durch die Wand lässt (0 … 1) und in welchem Ton sie glüht.
 * Auch für den Hinweis an den Farbfeldern gedacht („leuchtet stark / sanft / kaum“): stufe = 'stark' | 'sanft' | 'kaum'.
 */
export function durchlass(hex, finish = 'matt') {
  const c = new THREE.Color(hex);                                   // linear
  const hell = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, spitze = Math.max(c.r, c.g, c.b, 1e-4);
  // kräftige Farben leuchten in ihrem Ton erstaunlich gut (rotes PLA glüht rot) — deshalb zählt neben der Helligkeit der stärkste Kanal
  let wert = Math.pow(0.55 * hell + 0.45 * spitze, 0.8);
  if (finish === 'metall') wert *= 0.32;                            // Metallic-/Silk-Filament ist dicht pigmentiert
  else if (finish === 'glanz') wert *= 0.85;
  wert = klemme(wert, 0, 1);
  // Ton: warmweißes Licht, gefiltert durch die Farbe (Farbton der Farbe, entsättigt bei hellen Tönen). KÜHLE Farben (Blau über Rot)
  // verlören dabei ihren Ton — das warme Licht nimmt Blau weg, aus Staubblau würde Graugrün. Das Auge stellt sich aber auf das warme
  // Licht ein, und Licht, das viele Male in der Wand gestreut wird, nimmt den Ton der Farbe kräftiger an: Je kühler die Farbe, desto
  // weniger zählt der warme Filter und desto satter wird ihr Ton (kuehl = 0 für warme und graue Farben — dort bleibt alles wie zuvor).
  const kuehl = klemme(((c.b - c.r) / spitze - 0.12) * 2.2, 0, 1), hoch = 1.25 + 0.42 * kuehl, filter = kuehlFilter(kuehl);
  const ton = new THREE.Color(Math.pow(c.r / spitze, hoch), Math.pow(c.g / spitze, hoch), Math.pow(c.b / spitze, hoch)).multiply(filter);
  return { wert, ton, filter, stufe: wert >= 0.5 ? 'stark' : wert >= 0.16 ? 'sanft' : 'kaum' };
}

// ---------------------------------------------------------------------------
// Netz → Zeichenpuffer. Aus dem Dreiecksnetz (geteilte Punkte) wird ein ungeteiltes (3 Ecken je Dreieck) mit Normalen nach
// KNICKWINKEL: Eine Ecke mittelt die Flächennormalen der Nachbarn am selben Punkt, die höchstens KNICK_GRAD von der eigenen
// Fläche abweichen — glatte Formen werden weich, Falten, Facetten und Lochränder bleiben scharf. Die Puffer werden wiederverwendet,
// solange sie reichen (zeige() kommt beim Ziehen an Reglern oft).
//
// VIERECKE: Die Wand ist ein Gitter aus Vierecken, je zwei Dreiecke hintereinander. Wo ein Muster in einen Kreis ausläuft (Fuß,
// Rand), sind diese Vierecke verdreht — ihre beiden Dreiecke stehen bis ≈ 65° zueinander, obwohl die Fläche dort glatt gemeint
// ist. Nach Dreiecken verglichen bliebe die Diagonale als Kante stehen (ein Karomuster am Rand, „perlig“). Deshalb zählen zwei
// aufeinanderfolgende Dreiecke mit gemeinsamer Kante als EINE Fläche: verglichen wird die Normale des Vierecks (VIERECK_GRAD
// begrenzt das — ein echter Falz zwischen zwei Dreiecken bleibt scharf).
//
// Ein Körper kann einen eigenen Knickwinkel mitbringen (netz.koerper[i].knick, z. B. das Relief: seine Stegflanken knicken auf
// dem feinen Raster stärker als 28° und sind doch weich gemeint — sonst zeichnet sich das Raster als Treppe ab).
// ---------------------------------------------------------------------------
const VIERECK_GRAD = 80;
function erzeugePuffer() {
  let kap = 0, geo = null, P = null, N = null, D = null;
  let fn = null, gn = null, vStart = null, vListe = null, vFuell = null;   // Arbeitsfelder (wachsen mit)
  function fuelle(netz, knickGrad = KNICK_GRAD) {
    const { pos, idx, dicke } = netz, nT = Math.floor(idx.length / 3), nV = Math.floor(pos.length / 3), cosKnick = Math.cos(knickGrad * GRAD);
    let neu = false;
    if (nT > kap || !geo) {
      geo?.dispose();
      kap = Math.max(1024, Math.ceil(nT * 1.2));
      P = new Float32Array(kap * 9); N = new Float32Array(kap * 9); D = new Float32Array(kap * 3);
      geo = new THREE.BufferGeometry();
      for (const [name, feld, n] of [['position', P, 3], ['normal', N, 3], ['dicke', D, 1]]) {
        const a = new THREE.BufferAttribute(feld, n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a);
      }
      neu = true;
    }
    if (!fn || fn.length < nT * 3) { fn = new Float32Array(Math.ceil(nT * 1.2) * 3); gn = new Float32Array(fn.length); }
    if (!vStart || vStart.length < nV + 2) { vStart = new Uint32Array(Math.ceil(nV * 1.2) + 2); vFuell = new Uint32Array(vStart.length); }
    if (!vListe || vListe.length < nT * 3) vListe = new Uint32Array(Math.ceil(nT * 1.2) * 3);
    // 1. Flächennormalen (Länge = doppelte Fläche → größere Dreiecke zählen mehr) und Nachbarschaft Punkt → Dreiecke
    vStart.fill(0, 0, nV + 2);
    for (let t = 0; t < nT; t++) {
      const a = idx[3 * t] * 3, b = idx[3 * t + 1] * 3, c = idx[3 * t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      fn[3 * t] = uy * vz - uz * vy; fn[3 * t + 1] = uz * vx - ux * vz; fn[3 * t + 2] = ux * vy - uy * vx;
      vStart[idx[3 * t] + 2]++; vStart[idx[3 * t + 1] + 2]++; vStart[idx[3 * t + 2] + 2]++;
    }
    // 1b. Vergleichsnormalen: die eigene Fläche, bei einem Gitter-Viereck die Summe seiner beiden Dreiecke (je Körper ab dessen Beginn gezählt)
    gn.set(fn.subarray(0, nT * 3));
    const cosVier = Math.cos(VIERECK_GRAD * GRAD);
    for (const { von, bis } of (netz.koerper?.length ? netz.koerper : [{ von: 0, bis: nT }])) {
      for (let t = Math.max(0, von | 0), e = Math.min(nT, bis ?? nT); t + 1 < e; t += 2) {
        const a = idx[3 * t], b = idx[3 * t + 1], c = idx[3 * t + 2], o = 3 * t, p = o + 3;
        let gemeinsam = 0;
        for (let k = 0; k < 3; k++) { const v = idx[p + k]; if (v === a || v === b || v === c) gemeinsam++; }
        if (gemeinsam !== 2) continue;
        const l1 = Math.hypot(fn[o], fn[o + 1], fn[o + 2]), l2 = Math.hypot(fn[p], fn[p + 1], fn[p + 2]);
        if (!(fn[o] * fn[p] + fn[o + 1] * fn[p + 1] + fn[o + 2] * fn[p + 2] > cosVier * l1 * l2)) continue;
        gn[o] = gn[p] = fn[o] + fn[p]; gn[o + 1] = gn[p + 1] = fn[o + 1] + fn[p + 1]; gn[o + 2] = gn[p + 2] = fn[o + 2] + fn[p + 2];
      }
    }
    for (let v = 0; v < nV; v++) vStart[v + 2] += vStart[v + 1];     // vStart[v + 1] = Beginn der Liste von Punkt v
    vFuell.set(vStart.subarray(1, nV + 1), 0);
    for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) vListe[vFuell[idx[3 * t + k]]++] = t;
    // 2. Ecken schreiben (Drucklage x, y, z → Szene x, z, −y: z wird zur Hochachse, ohne zu spiegeln)
    const eigene = (netz.koerper || []).filter((k) => k.knick > 0).map((k) => ({ von: k.von, bis: k.bis, cos: Math.cos(k.knick * GRAD) }));
    let r2 = 0, yMax = 0;
    for (let t = 0; t < nT; t++) {
      const fx = gn[3 * t], fy = gn[3 * t + 1], fz = gn[3 * t + 2], fl = Math.hypot(fx, fy, fz) || 1;
      let cosT = cosKnick;
      for (const k of eigene) if (t >= k.von && t < k.bis) { cosT = k.cos; break; }
      for (let k = 0; k < 3; k++) {
        const v = idx[3 * t + k], o = (3 * t + k) * 3;
        let nx = 0, ny = 0, nz = 0;
        for (let i = vStart[v + 1], e = vStart[v + 2]; i < e; i++) {
          const g = vListe[i] * 3, gx = gn[g], gy = gn[g + 1], gz = gn[g + 2];
          const gl = Math.hypot(gx, gy, gz);
          if (gl > 0 && (fx * gx + fy * gy + fz * gz) >= cosT * fl * gl) { nx += fn[g]; ny += fn[g + 1]; nz += fn[g + 2]; }
        }
        let nl = Math.hypot(nx, ny, nz);
        if (!(nl > 0)) { nx = fn[3 * t]; ny = fn[3 * t + 1]; nz = fn[3 * t + 2]; nl = Math.hypot(nx, ny, nz) || 1; }
        const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2];
        P[o] = x; P[o + 1] = z; P[o + 2] = -y;
        N[o] = nx / nl; N[o + 1] = nz / nl; N[o + 2] = -ny / nl;
        D[3 * t + k] = dicke ? dicke[v] : K.WAND;
        const q = x * x + y * y; if (q > r2) r2 = q; if (z > yMax) yMax = z;
      }
    }
    for (const name of ['position', 'normal', 'dicke']) {
      const a = geo.getAttribute(name);
      if (!neu) { a.clearUpdateRanges(); a.addUpdateRange(0, nT * 3 * a.itemSize); }   // nur den benutzten Teil hochladen
      a.needsUpdate = true;
    }
    geo.setDrawRange(0, nT * 3);
    const r = Math.sqrt(r2);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-r, 0, -r), new THREE.Vector3(r, yMax, r));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, yMax / 2, 0), Math.hypot(r, yMax / 2));
    return { geo, neu, radius: r, hoehe: yMax, dreiecke: nT };
  }
  return { fuelle, entsorgen() { geo?.dispose(); geo = null; kap = 0; P = N = D = fn = gn = vStart = vListe = vFuell = null; } };
}

// ---------------------------------------------------------------------------
// Material des Schirms: MeshPhysicalMaterial je Finish + Glühen (Emission je Punkt, siehe Kopf).
//   uniforms.lsGlut   Farbe × Stärke des Durchlichts an der AUSSENHAUT (0 bei Licht aus)
//   uniforms.lsInnen  Farbe × Stärke des Streulichts an der INNENHAUT (das Licht, das im Schirm hin- und hergeworfen wird)
//   uniforms.lsLampe  Lichtschwerpunkt in Objektkoordinaten (auf der Achse)
//   uniforms.lsDirekt x: so viel vom direkten Licht nimmt die INNENHAUT an (1 bei Licht aus; bei Licht an weniger für helle Farben —
//                     sonst brennt sie neben dem Leuchtmittel weiß aus —, mehr für dunkle), y: Zeichnung der Innenhaut bei Licht an
//                     (0 … 1): Flächen, auf die man schräg schaut, sind dunkler — das Leuchtmittel sitzt auf der Achse und
//                     beleuchtet beide Flanken einer Falte gleich, ohne das verschwänden die Falten im Licht
//   uniforms.lsProfil INNENHAUT NACH HINTEN. Plissee, Lamellen und Rippen zerfielen nahe der Silhouette in gepunktete dunkle Linien.
//                     Ursache: Dort schaut man fast in der Fläche auf eine Außenflanke — sie ist im Bild schmaler als ein Bildpunkt,
//                     ihre Tiefe ändert sich über diese Breite um Millimeter. Die Rasterung rechnet die Tiefe an den Proben der
//                     Kantenglättung dann nicht mehr genau genug, und hier und da gewinnt die Flanke der INNENHAUT, die 1 mm dahinter
//                     liegt und (dunkel bei Licht aus, hell bei Licht an) zur Kamera zeigt. Solche Flanken kann man nie wirklich
//                     sehen: Die Kamera steht vor der Außenseite dieser Wand. Genau dort — Innenhaut UND Außennormale der
//                     Grundform zeigt zur Kamera — rückt die Innenhaut im Tiefenpuffer um HINTEN_MM nach hinten (nur die Tiefe, der
//                     Ort im Bild bleibt). Die Grundform kommt als Profil: PROFIL_N + 1 Radien von der Ringebene bis zur Öffnung
//                     (grundform()). Wo man wirklich in den Schirm schaut (ferne Wand, von unten/oben hinein), bleibt alles, wie es ist.
// ---------------------------------------------------------------------------
// Profil der Grundform für lsProfil: mittlerer Radius der Wand in PROFIL_N + 1 Höhen (Falten, Relief und Löcher mitteln sich heraus)
function grundform(netz, h, ziel) {
  const { pos, dicke } = netz, n = ziel.length - 1, summe = new Float64Array(n + 1), zahl = new Uint32Array(n + 1);
  for (let v = 0, k = 0; k < pos.length; v++, k += 3) {
    if (dicke && dicke[v] > 50) continue;                                 // Ring und Speichen gehören nicht zur Wand
    const i = Math.round(klemme(pos[k + 2] / h, 0, 1) * n);
    summe[i] += Math.hypot(pos[k], pos[k + 1]); zahl[i]++;
  }
  let zuletzt = -1;
  for (let i = 0; i <= n; i++) if (zahl[i]) { ziel[i] = summe[i] / zahl[i]; for (let j = zuletzt + 1; j < i; j++) ziel[j] = zuletzt < 0 ? ziel[i] : ziel[zuletzt] + (ziel[i] - ziel[zuletzt]) * (j - zuletzt) / (i - zuletzt); zuletzt = i; }
  for (let j = zuletzt + 1; j <= n; j++) ziel[j] = zuletzt < 0 ? 60 : ziel[zuletzt];
  return ziel;
}

function schirmMaterial() {
  const u = { lsGlut: { value: new THREE.Color(0, 0, 0) }, lsInnen: { value: new THREE.Color(0, 0, 0) }, lsLampe: { value: new THREE.Vector3(0, LAMPE_Y, 0) },
    lsWand: { value: new THREE.Vector2(K.WAND, 1.15) },                   // x: Wandstärke mit vollem Durchlicht, y: Abklinglänge in mm
    lsHoehe: { value: 140 },                                              // Höhe des Schirms (Ringebene → Öffnung)
    lsDirekt: { value: new THREE.Vector2(1, 0) }, lsProfil: { value: new Float32Array(PROFIL_N + 1).fill(60) } };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xefe9dc, ...FINISH.matt });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float dicke;
uniform vec3 lsGlut; uniform vec3 lsInnen; uniform vec3 lsLampe; uniform vec2 lsWand; uniform float lsHoehe; uniform vec2 lsDirekt; uniform float lsProfil[${PROFIL_N + 1}];
varying vec3 vLsGlut; varying float vLsTief; float lsInnenhaut;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 lsL = lsLampe - position; float lsR = max(length(lsL), 1.0);
  vec3 lsN = normalize(normal);
  float lsCos = dot(lsN, lsL / lsR);                                      // > 0: Fläche schaut zum Leuchtmittel (Innenhaut)
  float lsNah = min(pow(70.0 / lsR, 1.5), 2.2);                           // nah am Leuchtmittel heller (weicher als 1/r²)
  // Flächen, auf die man fast streifend schaut (die Flanke einer Lamelle nahe der Silhouette), zählen wie ihre Nachbarn: Sonst blieben
  // sie — schmaler als ein Bildpunkt — als haarfeine dunkle, gestrichelte Linie stehen. Frontal gesehene Flanken bleiben dunkler (Relief).
  float lsStreif = 1.0 - smoothstep(0.06, 0.34, abs(dot(normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz), normalize(mat3(modelMatrix) * lsN))));
  float lsE = 0.10 + 0.90 * lsNah * (0.25 + 0.75 * max(abs(lsCos), lsStreif));   // Streulicht im Schirm + direktes Licht
  float lsT = exp(-max(dicke - lsWand.x, 0.0) / lsWand.y);                // dünn = hell; Ring/Speichen (99) = 0
  float lsAussen = smoothstep(0.12, -0.12, lsCos);
  lsInnenhaut = smoothstep(0.2, 0.5, lsCos) * step(dicke, 50.0);            // klar dem Leuchtmittel zugewandt, nicht Ring/Speichen, nicht die Lochwände
  // Die Wand streut nicht ganz gleichmäßig: Wo man durch sie hindurch zum Leuchtmittel schaut, ist sie heller (weicher Lichtkern),
  // zum Rand der Silhouette hin dunkler — das gibt dem glühenden Schirm seine Form zurück.
  vec3 lsPw = (modelMatrix * vec4(position, 1.0)).xyz, lsLw = (modelMatrix * vec4(lsLampe, 1.0)).xyz;
  vec3 lsV = normalize(cameraPosition - lsPw);
  float lsKern = pow(max(dot(lsV, normalize(lsPw - lsLw)), 0.0), 2.4);
  float lsBlick = abs(dot(lsV, normalize(mat3(modelMatrix) * lsN)));
  float lsRicht = (0.50 + 0.80 * lsKern) * (0.72 + 0.28 * lsBlick);
  float lsFalte = mix(1.0, 0.42 + 0.58 * pow(lsBlick, 0.8), lsDirekt.y);
  vLsGlut = mix(lsInnen * (0.5 + 0.5 * min(lsNah, 1.2)) * lsFalte, lsGlut * lsT * lsE * lsRicht, lsAussen);
  // Innenhaut: je tiefer im Schirm, desto weniger Raumlicht kommt hin (statt eines Schattens des Schirms auf sich selbst)
  vLsTief = mix(1.0, mix(0.46, 1.0, pow(clamp(position.y / lsHoehe, 0.0, 1.0), 1.6)) * lsDirekt.x * lsFalte, 1.0 - lsAussen);
}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  // Innenhaut nach hinten (siehe Kopf): Außennormale der GRUNDFORM aus dem Profil (Radius je Höhe), ohne Falten und Relief
  float lsF = clamp(position.y / lsHoehe, 0.0, 0.999) * ${PROFIL_N}.0; int lsI = int(lsF);
  float lsSteig = (lsProfil[lsI + 1] - lsProfil[lsI]) * ${PROFIL_N}.0 / lsHoehe;                       // dr/dy
  vec3 lsGrund = normalize(normalMatrix * vec3(position.x, -lsSteig * length(position.xz), position.z));
  float lsVonAussen = smoothstep(0.03, 0.2, dot(lsGrund, normalize(-mvPosition.xyz)));               // die Kamera steht vor der Außenseite dieser Wand
  vec4 lsP = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - ${HINTEN_MM}.0 * lsInnenhaut * lsVonAussen, 1.0);
  gl_Position.z = lsP.z * gl_Position.w / lsP.w;                                                      // nur die Tiefe, das Bild bleibt gleich
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLsGlut; varying float vLsTief;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vLsTief;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLsGlut;');
  };
  m.customProgramCacheKey = () => 'ls-schirm-6';
  m.userData.u = u;
  return m;
}

// ---------------------------------------------------------------------------
// Wand und Tisch: MeshStandardMaterial mit WEICHEM Schatten des Leuchtmittels. three.js tastet die Würfel-Schattenkarte eines
// Punktlichts nur 9-mal im Würfel ab (harte Kanten, bei größerem Radius Geisterbilder). Ein mattes Leuchtmittel ist aber eine
// Fläche von 60 mm — sein Schatten ist weich. Hier: 20 Proben auf einer Scheibe quer zur Lichtrichtung (Sonnenblumen-Muster),
// der Winkel der Scheibe kommt aus shadow.radius. Passt der Baustein nicht (andere three.js-Version), bleibt der von three.js.
// ---------------------------------------------------------------------------
const WEICH_PROBEN = 20;
function weicherPunktschatten(shader) {
  const alt = THREE.ShaderChunk.shadowmap_pars_fragment;
  const neu = alt.replace(/vec2 offset = vec2\( - 1, 1 \) \* shadowRadius \* texelSize\.y;[\s\S]*?\* \( 1\.0 \/ 9\.0 \);/, `
      float lsWinkel = shadowRadius * texelSize.y;
      vec3 lsT1 = normalize(cross(bd3D, abs(bd3D.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), lsT2 = cross(bd3D, lsT1);
      float lsSumme = 0.0;
      for (int k = 0; k < ${WEICH_PROBEN}; k++) {
        float lsA = float(k) * 2.39996323, lsRr = sqrt((float(k) + 0.5) / ${WEICH_PROBEN}.0) * lsWinkel;
        lsSumme += texture2DCompare(shadowMap, cubeToUV(bd3D + (lsT1 * cos(lsA) + lsT2 * sin(lsA)) * lsRr, texelSize.y), dp);
      }
      return lsSumme / ${WEICH_PROBEN}.0;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', neu);
}

// Ohne Schattenkarten (vereinfacht): Der Lichtkegel wird gerechnet statt abgetastet — ein Punkt von Wand oder Tisch bekommt das
// Licht des Leuchtmittels nur, wenn der Strahl dorthin durch die Öffnung des Schirms passt (Kreis mit Radius r um „offen“, quer
// zur Achse). Schaut das Leuchtmittel aus einem kurzen Schirm heraus, ist es umgekehrt: frei ist alles außer dem Weg zurück in den
// Schirm. „durch“ ist der Anteil, der überall durch die Wand fällt (durchbrochene Schirme). Gilt nur für das erste Punktlicht
// (three.js sortiert das mit castShadow nach vorn — das Leuchtmittel), nicht für das Glimmen des Schirms.
function rechneLichtkegel(shader, u) {
  Object.assign(shader.uniforms, u);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLsWelt;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLsWelt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
varying vec3 vLsWelt;
uniform vec3 lsKegelLampe; uniform vec3 lsKegelOffen; uniform vec3 lsKegelAchse; uniform vec2 lsKegelMass;   // Mass: x Radius der Öffnung, y Anteil „durch“
float lsKegel() {
  vec3 d = vLsWelt - lsKegelLampe;
  float da = dot(d, lsKegelAchse), oa = dot(lsKegelOffen - lsKegelLampe, lsKegelAchse), frei = oa > 0.0 ? 0.0 : 1.0;
  float t = oa / (abs(da) < 1e-4 ? 1e-4 : da);
  if (t > 0.0) {
    float ab = length(lsKegelLampe + d * t - lsKegelOffen) / lsKegelMass.x;
    float passt = (1.0 - smoothstep(0.84, 1.12, ab)) * (oa > 0.0 ? step(t, 1.0) : 1.0);   // t > 1: der Punkt liegt noch vor der Öffnung — dazwischen steht die Schirmwand
    frei = oa > 0.0 ? passt : 1.0 - passt;
  }
  return max(frei, lsKegelMass.y);
}`)
    .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
      .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tif ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= lsKegel();'));
}

// ---------------------------------------------------------------------------
// Requisiten: Fassung mit Schraubring, Leuchtmittel, Kabel, Leuchtenfuß, Lichthof. Alles Drehkörper um die Achse der Leuchte
// (y = Drucklage-z, Ringebene y = 0). Die Fassung steckt von außen (y < 0) durch den Ring des Schirms und ragt FASSUNG_RAGT
// hinein; der Schraubring klemmt den Ring von innen gegen den Kragen — genau so wird der echte Schirm montiert.
// ---------------------------------------------------------------------------
// Drehkörper aus einem Profil [[r, y], …]: außen von unten nach oben, innen wieder hinunter (dann zeigen die Flächen nach außen).
// Läuft durch dieselbe Kanten-Rechnung wie der Schirm — Knicke im Profil bleiben scharf, Rundungen weich.
function dreh(punkte, seg = 48) {
  const pos = [], idx = [], n = punkte.length;
  for (const [r, y] of punkte) for (let i = 0; i < seg; i++) { const w = i / seg * 2 * Math.PI; pos.push(r * Math.cos(w), r * Math.sin(w), y); }
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i < seg; i++) {
    const k = (i + 1) % seg, p = (jj, ii) => jj * seg + (punkte[jj][0] > 0 ? ii : 0);            // Punkte auf der Achse: einer für alle
    const a = p(j, i), b = p(j, k), c = p(j + 1, k), d = p(j + 1, i);
    if (punkte[j][0] > 0) idx.push(a, b, c); if (punkte[j + 1][0] > 0) idx.push(a, c, d);
  }
  return erzeugePuffer().fuelle({ pos: new Float32Array(pos), idx: new Uint32Array(idx) }, 32).geo;
}

function erzeugeRequisiten() {
  const lochR = K.LOCH_D / 2, gewR = lochR - 0.6, ragt = K.FASSUNG_RAGT, kragenR = lochR + 4.5, ringD = K.RING_DICKE;
  const mat = {
    fassung: new THREE.MeshStandardMaterial({ color: 0x1d1c1b, roughness: 0.48, metalness: 0.0 }),
    kabel: new THREE.MeshStandardMaterial({ color: 0x191817, roughness: 0.85 }),
    glas: new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.42, metalness: 0.0, emissive: new THREE.Color(GLAS_AUS, GLAS_AUS, GLAS_AUS * 0.95), emissiveIntensity: 1 }),
    holz: new THREE.MeshStandardMaterial({ color: 0xc8a277, roughness: 0.6 }),
    textil: new THREE.MeshStandardMaterial({ color: 0x2b2927, roughness: 0.95 }),
  };
  // Holz: eine ruhige Maserung aus dem Shader (breite Bänder längs der Faser, auf der Stirnfläche Jahresringe) — ohne Textur
  mat.holz.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLsOrt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLsOrt = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLsOrt;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float lsW = atan(vLsOrt.z, vLsOrt.x), lsR = length(vLsOrt.xz);
  float lsBand = sin(lsW * 7.0 + 1.6 * sin(vLsOrt.y * 0.021 + lsW * 2.0) + vLsOrt.y * 0.012);
  float lsFein = sin(lsW * 31.0 + 2.2 * sin(vLsOrt.y * 0.05 + lsW * 5.0));
  float lsRing = sin(lsR * 1.15 + 0.8 * sin(lsW * 3.0));
  float lsStirn = step(-${(SOCKEL_OBEN + 0.5).toFixed(1)}, vLsOrt.y);                 // Stirnfläche oben
  diffuseColor.rgb *= mix(1.0 + 0.07 * lsBand + 0.03 * lsFein, 0.97 + 0.05 * lsRing, lsStirn);
}`);
  };
  mat.holz.customProgramCacheKey = () => 'ls-holz-1';
  // Fassung: Kappe mit Kabeleinführung (außen), Kragen, Gewinde durch den Ring bis FASSUNG_RAGT; innen hohl (dort sitzt der Sockel)
  const f = [[0, -34], [4.6, -34], [5.6, -32.5], [8, -31], [15.5, -26.5], [gewR + 0.6, -19], [gewR + 1, -6.5], [kragenR - 0.8, -5.6], [kragenR, -4.6], [kragenR, -0.05], [gewR, -0.05]];
  for (let y = ringD + 9.5; y < ragt - 3; y += 2.2) f.push([gewR, y], [gewR - 0.75, y + 0.55], [gewR - 0.75, y + 1.4], [gewR, y + 1.95]); // Gewindegänge
  f.push([gewR, ragt - 1], [gewR - 1, ragt], [gewR - 3.4, ragt], [gewR - 4.2, ragt - 6], [0, ragt - 6]);
  const fassung = new THREE.Mesh(dreh(f, 64), mat.fassung);
  // Schraubring: breiter Ring mit Griffrippen, liegt innen auf dem Ring des Schirms
  const srR = Math.min(K.RING_FREI.d / 2 - 2.5, 28.5), y0 = ringD + 0.05, y1 = ringD + 9;
  const schraubring = new THREE.Mesh(dreh([[gewR - 0.2, y0], [srR, y0], [srR, y0 + 1.2], [srR - 1.4, y0 + 2.4], [srR - 1.4, y1 - 1.2], [srR - 2.6, y1], [gewR - 0.2, y1]], 64), mat.fassung);
  // Leuchtmittel A60, matt: Hals aus der Fassung, Kugel Ø 60, Ende bei LAMPE_ENDE
  const g = [], rK = K.LEUCHTMITTEL.d / 2, yK = LAMPE_ENDE - rK, yH = ragt - 5, rH = gewR - 4.6;
  for (let i = 0; i <= 14; i++) { const t = i / 14; g.push([rH + (rK - rH) * Math.pow(Math.sin(t * Math.PI / 2), 1.7), yH + (yK - yH) * t]); }
  for (let i = 1; i <= 16; i++) { const a = i / 16 * Math.PI / 2; g.push([Math.max(rK * Math.cos(a), 0), yK + rK * Math.sin(a)]); }
  const birne = new THREE.Mesh(dreh(g, 48), mat.glas);
  // Glühendes Glas (ein mattes LED-Leuchtmittel): Wäre es überall gleich hell, bliebe nur eine flache, ausgebrannte weiße Fläche. Das
  // Glühen liegt deshalb im Bereich, den die Tonwertkurve noch abstuft (GLAS_AN), fällt zum Rand hin weich ab und wird dabei wärmer
  // (lsRand: 1 = kein Abfall bei Licht aus … RAND_AN bei Licht an), und der Sockel unter dem Glas leuchtet kaum — so bleibt die Form der
  // Birne lesbar: heller warmer Kern, Rand und Hals dunkler.
  mat.glas.userData.u = { lsRand: { value: 1 } };
  mat.glas.onBeforeCompile = (shader) => {
    shader.uniforms.lsRand = mat.glas.userData.u.lsRand;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLsY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLsY = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float lsRand; varying float vLsY;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float lsMitte = pow(clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${GLAS_ABFALL.toFixed(2)});
  float lsGlas = mix(${GLAS_HALS[2].toFixed(2)}, 1.0, smoothstep(${GLAS_HALS[0].toFixed(1)}, ${GLAS_HALS[1].toFixed(1)}, vLsY));
  totalEmissiveRadiance *= mix(vec3(lsRand, pow(lsRand, 1.5), lsRand * lsRand), vec3(1.0), lsMitte) * mix(1.0, lsGlas, clamp((1.0 - lsRand) / ${(1 - RAND_AN).toFixed(3)}, 0.0, 1.0)); }`);
  };
  mat.glas.customProgramCacheKey = () => 'ls-glas-2';
  // Kabel (hängend): von der Kappe aus dem Bild hinaus; Baldachin liegt außerhalb
  const kabel = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 2400, 12), mat.kabel); kabel.position.y = -34 - 1200 + 1;
  // Leuchtenfuß (stehend): eine TISCHLEUCHTE — gedrungener, massiver Sockel, obenauf sitzt die dunkle Fassung (ihre Kappe steckt in
  // einer flachen Mulde), hinten läuft ein Textilkabel aus dem Sockel über den Tisch.
  // Sockel: helles Holz, leicht konisch (Ø 90 unten → 76 oben), Kanten sauber gefast; oben eine flache Mulde um die Fassung
  const F = FUSS_H, o = -SOCKEL_OBEN, rUnten = 45;
  const fuss = new THREE.Mesh(dreh([[0, -F], [rUnten - 2, -F], [rUnten, -F + 2], [38.2, o - 2.2], [36, o], [gewR + 2.2, o], [gewR + 2.2, o - 1.6], [0, o - 1.6]], 72), mat.holz);
  // Textilkabel: tritt hinten knapp über dem Tisch aus dem Sockel, legt sich in einem weichen Bogen ab und läuft nach links aus dem Bild
  const kR = 3.1, yT = -F + kR + 0.2;
  const weg = new THREE.CatmullRomCurve3([[0, -F + 9, -rUnten + 14], [0, -F + 8.6, -rUnten - 3], [-3, -F + 6, -rUnten - 16], [-14, yT, -rUnten - 34], [-44, yT, -rUnten - 58], [-98, yT, -rUnten - 70],
    [-170, yT, -rUnten - 60], [-250, yT, -rUnten - 44], [-340, yT, -rUnten - 52], [-450, yT, -rUnten - 84], [-600, yT, -rUnten - 104], [-900, yT, -rUnten - 96], [-1500, yT, -rUnten - 110]].map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const tischkabel = new THREE.Mesh(new THREE.TubeGeometry(weg, 150, kR, 10, false), mat.textil);
  fuss.add(tischkabel);
  for (const m of [fassung, schraubring, fuss]) m.castShadow = true;         // die dünnen Kabel werfen keinen (die grobe Karte würde ihn zerstückeln)
  birne.castShadow = false; birne.receiveShadow = false;                       // das Punktlicht sitzt IN der Birne
  // Lichthof: weiche Scheibe, immer zur Kamera gedreht, additiv — einmal eng ums Leuchtmittel, einmal weit um die Leuchte
  const lw = document.createElement('canvas'); lw.width = lw.height = 128;
  const lx = lw.getContext('2d'), gr = lx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, a] of [[0, 1], [0.12, 0.62], [0.3, 0.24], [0.55, 0.07], [0.8, 0.015], [1, 0]]) gr.addColorStop(o, `rgba(255,255,255,${a})`);
  lx.fillStyle = gr; lx.fillRect(0, 0, 128, 128);
  const hofTex = new THREE.CanvasTexture(lw); hofTex.colorSpace = THREE.SRGBColorSpace;
  const hofMat = (farbe) => new THREE.SpriteMaterial({ map: hofTex, color: farbe, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: true });
  const hof = new THREE.Sprite(hofMat(new THREE.Color(1, 0.74, 0.46))); hof.position.y = LAMPE_Y; hof.scale.setScalar(230); hof.renderOrder = 5;
  const schein = new THREE.Sprite(hofMat(new THREE.Color(1, 0.62, 0.34))); schein.position.y = LAMPE_Y; schein.scale.setScalar(900); schein.renderOrder = 4;
  return { mat, fassung, schraubring, birne, kabel, fuss, hof, schein, hofTex,
    entsorgen() { for (const m of [fassung, schraubring, birne, kabel, fuss, tischkabel]) m.geometry.dispose(); for (const k in mat) mat[k].dispose(); hofTex.dispose(); hof.material.dispose(); schein.material.dispose(); } };
}

// ---------------------------------------------------------------------------
// Die Bühne
// ---------------------------------------------------------------------------
const ANSICHTEN = {            // Blickrichtung: seite = Grad um die Hochachse (0 = frontal vor der Wand), hoch = Grad über der Waagrechten
  haengend: { standard: { seite: 22, hoch: -9 }, vorn: { seite: 0, hoch: 0 }, innen: { seite: 14, hoch: -32 } },
  stehend: { standard: { seite: 22, hoch: 13 }, vorn: { seite: 0, hoch: 4 }, innen: { seite: 14, hoch: 42 } },
};
const BLICKFELD = 30;
// Studiolicht (Licht aus): ein klares Führungslicht von links vorn oben gibt Falten und Rippen Tiefe, die Umgebung hellt nur auf
const STUDIO = { hemi: 0.34, key: 2.3, fill: 0.5, umgebung: 0.5, umgebungMetall: 1.75, raum: 1.5 };   // Metallic lebt von Spiegelungen
const INNEN = { streu: 0.26, direkt: 0.42, min: 0.36, max: 1.5, falte: 1 };   // Innenhaut bei Licht an, siehe schirmMaterial()
const ABEND = { hemi: 0.065, umgebung: 0.07, umgebungMetall: 0.14, umgebungHolz: 0.2, raum: 0.16 };                      // Licht an: ein Rest Raumlicht, sonst säuft der Fuß ab

// Durchbrochene Oberfläche? Die Liste der Oberflächen wird zur Laufzeit gelesen (nichts fest verdrahtet); ohne Auskunft: nein.
function lochAnteil(netz) {
  const i = netz?.info ?? {};
  if (typeof i.lochAnteil === 'number') return klemme(i.lochAnteil, 0, 0.8);
  try {
    const cfg = i.cfg ?? (i.kode && typeof G.dekodiere === 'function' ? G.dekodiere(i.kode) : null);
    const o = cfg && Array.isArray(G.OBERFLAECHEN) ? G.OBERFLAECHEN.find((x) => x.id === cfg.oberflaeche) : null;
    return o?.familie === 'durchbrochen' ? 0.38 : 0;
  } catch { return 0; }
}

export async function erzeugeBuehne(behaelter, { vereinfacht = false, unten = null } = {}) {
  if (!behaelter) throw new Error('Bühne: Behälter fehlt');
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Bühne: kein WebGL 2');                        // die Seite zeigt dann die vorgerenderten Bilder
  const { OrbitControls, RoomEnvironment } = await ladeZusatz();
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !vereinfacht;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;                         // Studiolicht: weich über die grobe Karte; Leuchtmittel: eigene Abtastung
  renderer.shadowMap.autoUpdate = false;                                  // Schattenkarten nur, wenn Netz oder Modus wechseln
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', opacity: '0', touchAction: 'pan-y pinch-zoom' });
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', '3D-Ansicht des Lampenschirms');
  canvas.tabIndex = 0;                                                    // mit der Tastatur erreichbar: Pfeiltasten drehen (aufTaste), den Fokusrahmen zeichnet lampen.css
  // Decke: hält beim Wechsel hängend ↔ stehend das alte Bild fest und blendet es aus (weiches Überblenden ohne zweite Szene)
  const decke = document.createElement('canvas');
  Object.assign(decke.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'none', pointerEvents: 'none' });
  decke.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(behaelter).position === 'static') behaelter.style.position = 'relative';
  behaelter.append(canvas, decke);
  const ruhig = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---- Szene
  const scene = new THREE.Scene();
  const HELL = new THREE.Color(0xe4ddd3), DUNKEL = new THREE.Color(0x15110e);
  scene.background = HELL.clone();
  let umgebung = null;
  const baueUmgebung = () => { const p = new THREE.PMREMGenerator(renderer); umgebung?.dispose(); umgebung = p.fromScene(new RoomEnvironment(), 0.04).texture; p.dispose(); scene.environment = umgebung; };
  baueUmgebung();
  const camera = new THREE.PerspectiveCamera(BLICKFELD, 1, 20, 9000);

  // Wand: in der Mitte eine Spur heller, zum Rand hin dunkler (wie eine Hohlkehle im Fotostudio) — gibt dem Bild Tiefe
  const fleck = document.createElement('canvas'); fleck.width = fleck.height = 512;
  { const x = fleck.getContext('2d'), g = x.createRadialGradient(256, 256, 0, 256, 256, 256);
    for (const [o, v] of [[0, 255], [0.07, 250], [0.16, 232], [0.3, 212], [0.6, 196], [1, 188]]) g.addColorStop(o, `rgb(${v},${v},${v})`);
    x.fillStyle = g; x.fillRect(0, 0, 512, 512); }
  const fleckTex = new THREE.CanvasTexture(fleck); fleckTex.colorSpace = THREE.SRGBColorSpace;
  // Wand und Tisch füllen fast das ganze Bild: matt (Lambert) statt physikalisch — spart je Bildpunkt die Umgebungskarte samt Glanzrechnung.
  // Ihr Raumlicht kommt als fester Anteil lsRaum dazu (im Studio hell, bei Licht an fast nichts).
  const matWand = new THREE.MeshLambertMaterial({ color: 0xdcd5ca, map: fleckTex });
  const matTisch = new THREE.MeshLambertMaterial({ color: 0xc9bba8 });
  const raum = { lsRaum: { value: STUDIO.raum } };
  const kegel = { lsKegelLampe: { value: new THREE.Vector3() }, lsKegelOffen: { value: new THREE.Vector3() }, lsKegelAchse: { value: new THREE.Vector3(0, 1, 0) }, lsKegelMass: { value: new THREE.Vector2(100, 0) } };
  for (const m of [matWand, matTisch]) {
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, raum);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float lsRaum;')
        .replace('#include <lights_fragment_end>', 'irradiance += vec3( lsRaum );\n#include <lights_fragment_end>');
      if (vereinfacht) rechneLichtkegel(shader, kegel); else weicherPunktschatten(shader);
    };
    m.customProgramCacheKey = () => (vereinfacht ? 'ls-raum-kegel-2' : 'ls-raum-weich-2');
  }
  const wand = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), matWand); wand.position.set(0, 0, WAND_Z); wand.receiveShadow = true;
  const tisch = new THREE.Mesh(new THREE.PlaneGeometry(9000, 4500).rotateX(-Math.PI / 2), matTisch); tisch.position.set(0, 0, WAND_Z + 2250); tisch.receiveShadow = true;
  scene.add(wand, tisch);

  const leuchte = new THREE.Group(); scene.add(leuchte);
  const req = erzeugeRequisiten();
  const puffer = erzeugePuffer(), matSchirm = schirmMaterial();
  const schirm = new THREE.Mesh(new THREE.BufferGeometry(), matSchirm); schirm.castShadow = true; schirm.visible = false;   // Schatten nur auf Wand und Tisch (Innenhaut: siehe vLsTief)
  leuchte.add(schirm, req.fassung, req.schraubring, req.birne, req.kabel, req.fuss, req.hof, req.schein);
  // ohne Schattenkarten steht der Fuß sonst haltlos auf dem Tisch: ein weicher dunkler Fleck unter ihm
  const bodenschatten = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x2a211a, alphaMap: req.hofTex, transparent: true, opacity: 0.42, depthWrite: false }));
  bodenschatten.position.set(8, 0.4, -4); bodenschatten.scale.set(250, 1, 210); bodenschatten.visible = false; scene.add(bodenschatten);
  const umgebungsMat = [req.mat.fassung, req.mat.kabel, req.mat.glas, req.mat.holz, req.mat.textil];

  // ---- Licht
  const hemi = new THREE.HemisphereLight(0xfff6ea, 0xcbbfae, STUDIO.hemi);
  const key = new THREE.DirectionalLight(0xfff2e0, STUDIO.key), fill = new THREE.DirectionalLight(0xdce8ff, STUDIO.fill);
  key.castShadow = true; key.shadow.mapSize.set(176, 176); key.shadow.bias = -0.002;               // bewusst grob: PCF-Soft verwischt über ≈ 2 Texel → weicher Studioschatten
  Object.assign(key.shadow.camera, { near: 50, far: 2200 });
  const lampe = new THREE.PointLight(new THREE.Color(1, 0.74, 0.47), 0, 0, 1.25); lampe.position.y = LAMPE_Y;
  lampe.castShadow = true; lampe.shadow.mapSize.set(1024, 1024); lampe.shadow.radius = 14; lampe.shadow.bias = -0.0012;
  lampe.shadow.camera.near = 6; lampe.shadow.camera.far = 5200;
  const glimmen = new THREE.PointLight(new THREE.Color(1, 0.7, 0.42), 0, 0, 1.25);     // Streulicht des glühenden Schirms auf Wand und Tisch (ohne Schatten)
  glimmen.position.y = LAMPE_Y;
  leuchte.add(lampe, glimmen);
  scene.add(hemi, key, key.target, fill);

  // ---- Zustand
  let modusJetzt = 'haengend', anSoll = 0, anIst = 0, masse = { r: 110, h: 140 }, hatNetz = false, farbe = { hex: '#efe9dc', finish: 'matt' }, dl = durchlass('#efe9dc', 'matt');
  let raf = 0, schmutzig = true, verloren = false, entsorgt = false, zuletzt = 0, sichtbar = false, breite = 0, hoehe = 0, zoom = 1, fitAbstand = 900;
  const warter = [];
  let bereitJa; const bereit = new Promise((r) => { bereitJa = r; });
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.09, enablePan: false, rotateSpeed: 0.7, zoomSpeed: 0.7 });
  controls.addEventListener('change', () => bestelle());
  // Tastatur: Pfeiltasten drehen wie das Ziehen mit der Maus (links/rechts rundum, hoch/runter kippen), in denselben Grenzen
  const aufTaste = (e) => {
    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if ((!dx && !dy) || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const v = camera.position.clone().sub(controls.target), l = v.length() || 1;
    const rund = klemme(Math.atan2(v.x, v.z) - dx * 8 * GRAD, controls.minAzimuthAngle, controls.maxAzimuthAngle);
    const hoch = klemme(Math.acos(klemme(v.y / l, -1, 1)) - dy * 6 * GRAD, controls.minPolarAngle, controls.maxPolarAngle);
    camera.position.set(Math.sin(hoch) * Math.sin(rund), Math.cos(hoch), Math.sin(hoch) * Math.cos(rund)).multiplyScalar(l).add(controls.target);
    controls.update(); bestelle();
  };
  canvas.addEventListener('keydown', aufTaste);

  // Platz, den die Schalterleiste unten über der Bühne belegt (px) — das Modell wird darüber eingepasst
  function leisteUnten() {
    if (typeof unten === 'number') return unten;
    const l = behaelter.parentElement?.querySelector('.ls-buehne-leiste'); if (!l) return 0;
    const a = behaelter.getBoundingClientRect(), b = l.getBoundingClientRect();
    return klemme(a.bottom - b.top, 0, a.height * 0.4);
  }

  // Licht an/aus anwenden (a = 0 … 1)
  function wendeLichtAn() {
    const a = weich(anIst), c = matSchirm.color;
    hemi.intensity = mische(STUDIO.hemi, ABEND.hemi, a); key.intensity = mische(STUDIO.key, 0, a); fill.intensity = mische(STUDIO.fill, 0, a);
    for (const m of umgebungsMat) m.envMapIntensity = mische(STUDIO.umgebung, ABEND.umgebung, a);
    req.mat.holz.envMapIntensity = mische(STUDIO.umgebung, ABEND.umgebungHolz, a);   // der Sockel steht bei Licht an im Schatten des Schirms
    matSchirm.envMapIntensity = mische(farbe.finish === 'metall' ? STUDIO.umgebungMetall : STUDIO.umgebung, farbe.finish === 'metall' ? ABEND.umgebungMetall : ABEND.umgebung, a);
    bodenschatten.material.opacity = 0.42 * (1 - a); raum.lsRaum.value = mische(STUDIO.raum, ABEND.raum, a);
    scene.background.copy(HELL).lerp(DUNKEL, a);
    renderer.toneMappingExposure = mische(1.05, 1.0, a);
    lampe.intensity = 1750 * a * a; glimmen.intensity = 560 * a * dl.wert; glimmen.color.copy(dl.ton);
    req.mat.glas.emissive.setRGB(mische(GLAS_AUS, GLAS_AN[0], a * a), mische(GLAS_AUS, GLAS_AN[1], a * a), mische(GLAS_AUS * 0.95, GLAS_AN[2], a * a));   // aus: mattes Glas, an: leuchtend
    req.mat.glas.userData.u.lsRand.value = mische(1, RAND_AN, a);
    req.hof.material.opacity = 0.6 * a; req.schein.material.opacity = (0.05 + 0.2 * dl.wert) * a; req.schein.material.color.copy(dl.ton);
    matSchirm.userData.u.lsGlut.value.copy(dl.ton).multiplyScalar(2.3 * dl.wert * a);
    matSchirm.userData.u.lsInnen.value.set(c.r, c.g, c.b).multiply(dl.filter).multiplyScalar(INNEN.streu * a * (farbe.finish === 'metall' ? 0.5 : 1));
    // Innenhaut: helle Farben nehmen nur einen Teil des direkten Lichts (sonst ein weißer Fleck ohne Zeichnung), dunkle mehr
    matSchirm.userData.u.lsDirekt.value.set(mische(1, klemme(INNEN.direkt / (0.25 + Math.max(c.r, c.g, c.b)), INNEN.min, INNEN.max), a), INNEN.falte * a);
  }

  // Modus anwenden: Lage der Leuchte, Requisiten, Studio-Licht, Grenzen der Kamera
  function wendeModusAn() {
    const h = modusJetzt === 'haengend';
    leuchte.rotation.x = h ? Math.PI : 0; leuchte.position.y = h ? HAENG_Y : FUSS_H;
    req.kabel.visible = h; req.fuss.visible = !h; tisch.visible = !h; bodenschatten.visible = !h && vereinfacht;
    const ra = rahmen(), m = ra.mitte;
    key.target.position.copy(m); key.position.set(m.x - 430, m.y + 400, m.z + 600); fill.position.set(m.x + 380, m.y + 60, m.z + 300);
    const halb = Math.hypot(ra.hoch, 2 * ra.r) / 2 + 24;                   // Schattenkarte des Studiolichts eng um die Leuchte
    Object.assign(key.shadow.camera, { left: -halb, right: halb, top: halb, bottom: -halb }); key.shadow.camera.updateProjectionMatrix();
    wand.position.y = m.y;
    controls.minPolarAngle = (h ? 52 : 30) * GRAD; controls.maxPolarAngle = (h ? 128 : 87) * GRAD;
    controls.minAzimuthAngle = -72 * GRAD; controls.maxAzimuthAngle = 72 * GRAD;
    setzeKegel(); schattenNeu();
  }

  // Lichtkegel für die vereinfachte Darstellung nachführen (Weltkoordinaten)
  let oeffnungR = 100, ringR = 0, durchbrochen = 0;   // ringR: Radius der offenen Ringseite (0 = geschlossen bis zum Fassungsring)
  function setzeKegel() {
    leuchte.updateMatrixWorld(true);
    kegel.lsKegelLampe.value.set(0, LAMPE_Y, 0).applyMatrix4(leuchte.matrixWorld);
    kegel.lsKegelOffen.value.set(0, masse.h, 0).applyMatrix4(leuchte.matrixWorld);
    kegel.lsKegelAchse.value.set(0, 1, 0).transformDirection(leuchte.matrixWorld);
    kegel.lsKegelMass.value.set(oeffnungR, durchbrochen);
  }

  // Was im Bild sein soll: Schirm samt Fassung, hängend ein Stück Kabel, stehend der Fuß bis zur Tischfläche
  function rahmen() {
    const lang = Math.max(masse.h, hatNetz && masse.h >= LAMPE_ENDE ? 0 : LAMPE_ENDE + 3), r = Math.max(masse.r, 58);
    // hängend bleibt unter dem Schirm Platz für den Lichtschein auf der Wand, stehend über ihm
    // Weite, kurze Schirme (Trommel, flache Kuppel) werfen ihren Lichtfächer nah an der Öffnung auf die Wand: »fern« = so weit jenseits
    // der Öffnung beginnt dort der Lichtrand. Liegt er nah, bekommt das Bild auf dieser Seite Luft dafür — sonst klebt der Schirm am
    // Bildrand und der Fächer ist abgeschnitten. Schlanke Formen bleiben, wie sie waren (ihr Lichtrand liegt weit außerhalb).
    const fern = -WAND_Z * Math.max(masse.h - LAMPE_Y, 10) / Math.max(oeffnungR, 20), luft = hatNetz ? klemme((170 - fern) * 0.6, 0, 55) : 0;
    // Dasselbe am Ring: Ist der Schirm dort weit offen (Speichen, Trommel), fällt hängend auch nach oben ein Lichtfleck auf die Wand
    const luftRing = ringR > 0 ? klemme((330 + WAND_Z * LAMPE_Y / ringR) * 0.8, 0, 60) : 0;
    const h = modusJetzt === 'haengend', [y0, y1] = h ? [HAENG_Y - lang * 1.15 - 18 - luft, HAENG_Y + 60 + luftRing] : [-4, FUSS_H + lang * 1.08 + 12 + luft];
    // Ringe [y, Radius], die im Bild liegen müssen: Schirm an Ring und Öffnung, Ende des Leuchtmittels, Kabel bzw. Fuß, Platz für den Schein
    const ringe = h
      ? [[HAENG_Y, masse.r], [HAENG_Y - masse.h, masse.r], [HAENG_Y - lang, 30], [y1, 12], [y0, masse.r * 0.55]]
      : [[FUSS_H, masse.r], [FUSS_H + masse.h, masse.r], [FUSS_H + lang, 30], [0, 54], [y1, masse.r * 0.55]];
    return { mitte: new THREE.Vector3(0, (y0 + y1) / 2, 0), hoch: y1 - y0, r, ringe };
  }
  // Kleinster Abstand, bei dem alle Ringe des Rahmens ins Bild passen (b × h Pixel, unten frei für die Leiste, rundum etwas Rand):
  // die Ringpunkte werden wirklich projiziert (Perspektive: der nahe Rand eines Schirms ist größer als der ferne), der Abstand per
  // Halbierung gesucht — so füllt jede Form von 100 bis 240 mm die Bühne, ohne anzustoßen.
  function passAbstand(b, h, frei, seiteGrad, hochGrad) {
    const ra = rahmen(), t = Math.tan(BLICKFELD / 2 * GRAD), s = seiteGrad * GRAD, e = hochGrad * GRAD;
    const dx = Math.sin(s) * Math.cos(e), dy = Math.sin(e), dz = Math.cos(s) * Math.cos(e);        // Richtung Ziel → Kamera
    const rx = Math.cos(s), rz = -Math.sin(s);                                                       // rechts (waagrecht)
    const ux = dy * rz, uy = dz * rx - dx * rz, uz = -dy * rx;                                      // oben = Richtung × rechts
    const rand = Math.max(10, 0.035 * Math.min(b, h)), oben = rand, unten = Math.max(h - frei - rand, h * 0.5);
    const punkte = [];
    for (const [y, r] of ra.ringe) for (let i = 0; i < 16; i++) { const w = i / 16 * 2 * Math.PI; punkte.push(r * Math.cos(w), y - ra.mitte.y, r * Math.sin(w)); }
    const passt = (d) => {
      for (let i = 0; i < punkte.length; i += 3) {
        const x = punkte[i], y = punkte[i + 1], z = punkte[i + 2];
        const tief = d - (x * dx + y * dy + z * dz); if (tief < 30) return false;
        const px = (0.5 + (x * rx + z * rz) / (tief * t * 2) * (h / b)) * b;                          // Pixel ohne Versatz
        const py = (0.5 - (x * ux + y * uy + z * uz) / (tief * t * 2)) * h - frei / 2;               // der Versatz schiebt das Bild um frei / 2 hoch
        if (px < rand || px > b - rand || py < oben || py > unten) return false;
      }
      return true;
    };
    let nah = 120, fern = 12000;
    for (let i = 0; i < 22; i++) { const m = (nah + fern) / 2; if (passt(m)) fern = m; else nah = m; }
    return fern;
  }
  // Kamera neu einpassen; die Blickrichtung und der Zoom des Menschen bleiben (außer bei zurueck)
  function einpassen(zurueck = null) {
    if (!breite || !hoehe) return;
    const frei = leisteUnten(), ra = rahmen(), std = ANSICHTEN[modusJetzt].standard;
    fitAbstand = passAbstand(breite, hoehe, frei, std.seite, std.hoch);
    let seite, hoch;
    if (zurueck) { ({ seite, hoch } = zurueck); zoom = zurueck.zoom > 0 ? zurueck.zoom : 1; } else {
      const v = camera.position.clone().sub(controls.target), l = v.length() || 1;
      seite = Math.atan2(v.x, v.z) / GRAD; hoch = Math.asin(klemme(v.y / l, -1, 1)) / GRAD;
    }
    const d = fitAbstand * zoom, s = seite * GRAD, e = hoch * GRAD;
    controls.target.copy(ra.mitte);
    camera.position.set(ra.mitte.x + d * Math.sin(s) * Math.cos(e), ra.mitte.y + d * Math.sin(e), ra.mitte.z + d * Math.cos(s) * Math.cos(e));
    controls.minDistance = fitAbstand * 0.55; controls.maxDistance = fitAbstand * 1.45;
    camera.aspect = breite / hoehe;
    if (frei > 0) camera.setViewOffset(breite, hoehe, 0, frei / 2, breite, hoehe); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    controls.update();
  }

  // ---- Ruhebild: Steht die Bühne still, wird sie einmal mit doppelter Auflösung gerechnet (der Browser verkleinert die Fläche
  // wieder — 16 statt 4 Proben je Bildpunkt). Das hilft auf Bildschirmen mit einfacher Pixeldichte: Die Flanken von Plissee und
  // Rippen sind nahe der Silhouette schmaler als ein Bildpunkt und werden so ruhiger. (Die gepunkteten Linien, die es dort in
  // Bewegung gab, hatten eine andere Ursache und sind am Material behoben — „Innenhaut nach hinten“ in schirmMaterial(); das
  // Ruhebild ist seither nur noch Feinschliff, keine Reparatur.) Sobald sich etwas bewegt, gilt wieder die normale Auflösung.
  // Schwache Geräte (vereinfacht, oder ein Bild dauert länger als RUHE_GRENZE Millisekunden — das Ruhebild kostet rund das
  // Vierfache und hielte die Seite spürbar an) lassen es; auf Bildschirmen ab Pixeldichte 1,75 ist es unnötig.
  const RUHE_PIXEL = 5.6e6, RUHE_GRENZE = 200;
  let prBasis = Math.min(2, window.devicePixelRatio || 1), scharf = false, ruheZeit = 0, bildMs = -1, ruheAus = vereinfacht;
  const fertig = () => { const g = renderer.getContext(), px = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return performance.now(); };
  const ruheFaktor = () => (prBasis >= 1.75 || !breite || !hoehe ? 1 : Math.min(2, Math.sqrt(RUHE_PIXEL / (breite * hoehe * prBasis * prBasis))));
  function ruheEnde() {                                                   // zurück zur normalen Auflösung (leert die Fläche — danach sofort zeichnen)
    if (ruheZeit) { clearTimeout(ruheZeit); ruheZeit = 0; }
    if (scharf) { scharf = false; renderer.setPixelRatio(prBasis); renderer.setSize(breite, hoehe, false); }
  }
  function ruhePlanen() {
    if (ruheZeit || scharf || ruheAus || entsorgt || verloren || !sichtbar || document.hidden || ruheFaktor() < 1.3) return;
    ruheZeit = setTimeout(ruhebild, bildMs < 0 ? 240 : klemme(bildMs * 3, 240, 1400));
  }
  function ruhebild() {
    ruheZeit = 0; if (raf || schmutzig || scharf || ruheAus || entsorgt || verloren || deckeAlpha > 0) return;
    if (bildMs < 0) {                                                      // einmal messen, wie lange ein normales Bild dauert
      let t = performance.now(); zeichne(); bildMs = fertig() - t;
      if (bildMs > RUHE_GRENZE) { t = performance.now(); zeichne(); bildMs = Math.min(bildMs, fertig() - t); }   // das erste Bild misst oft Einmaliges mit
      if (bildMs > RUHE_GRENZE) { ruheAus = true; return; }
      if (bildMs > 80) { ruhePlanen(); return; }                           // langsames Gerät: erst nach längerer Ruhe
    }
    renderer.setPixelRatio(prBasis * ruheFaktor()); renderer.setSize(breite, hoehe, false); scharf = true; zeichne();
  }

  // ---- Zeichnen nur bei Bedarf
  let deckeAlpha = 0, ersterFrame = false, schattenKey = true, schattenLampe = true, bilder = 0;
  key.shadow.autoUpdate = false; lampe.shadow.autoUpdate = false;
  function schattenNeu() { schattenKey = schattenLampe = true; }
  function zeichne() {
    // Schattenkarten: jede nur, wenn sie veraltet ist UND ihr Licht gerade etwas beiträgt (die Würfelkarte des Punktlichts kostet 6 Durchgänge)
    if (renderer.shadowMap.enabled) {
      if (schattenKey && (anIst < 1 || !key.shadow.map)) { key.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true; schattenKey = false; }
      if (schattenLampe && (anIst > 0 || !lampe.shadow.map)) { lampe.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true; schattenLampe = false; }
    }
    renderer.render(scene, camera); bilder++;
  }
  function bestelle() { schmutzig = true; if (ruheZeit) { clearTimeout(ruheZeit); ruheZeit = 0; } if (!raf && !entsorgt && !verloren) raf = requestAnimationFrame(tick); }
  function tick(t) {
    raf = 0; if (entsorgt || verloren) return;
    const dt = klemme(zuletzt ? (t - zuletzt) / 1000 : 0.016, 0.001, 0.1); zuletzt = t;
    let laeuft = false;
    if (anIst !== anSoll) {                                                // Licht an/aus: weich in ≈ 0,5 s
      const s = ruhig.matches ? 1 : dt / 0.5;
      anIst = anSoll > anIst ? Math.min(anSoll, anIst + s) : Math.max(anSoll, anIst - s);
      wendeLichtAn(); schmutzig = true; laeuft = anIst !== anSoll;
    }
    if (deckeAlpha > 0) {                                                  // altes Bild des vorigen Modus ausblenden
      deckeAlpha = Math.max(0, deckeAlpha - dt / 0.42); decke.style.opacity = String(weich(deckeAlpha));
      if (deckeAlpha <= 0) decke.style.display = 'none'; else laeuft = true;
    }
    controls.update();                                                     // Dämpfung: meldet sich über „change“ → bestelle()
    if (schmutzig && breite && hoehe) {
      schmutzig = false; ruheEnde(); zeichne();
      if (!ersterFrame) { ersterFrame = true; bereitJa(); }
      if (!sichtbar && hatNetz) { sichtbar = true; canvas.style.transition = ruhig.matches ? 'none' : 'opacity .35s ease'; canvas.style.opacity = '1'; }
    }
    if (laeuft && !raf) raf = requestAnimationFrame(tick);
    if (!raf) { zuletzt = 0; for (const r of warter.splice(0)) r(); ruhePlanen(); }
  }

  // ---- Größe
  function groesseGeaendert() {
    const b = Math.round(behaelter.clientWidth), h = Math.round(behaelter.clientHeight), pr = Math.min(2, window.devicePixelRatio || 1);
    if (!b || !h || entsorgt) return;
    if (b === breite && h === hoehe && pr === prBasis) { einpassen(); bestelle(); return; }   // z. B. Leiste umgebrochen
    ruheEnde(); breite = b; hoehe = h; prBasis = pr; renderer.setPixelRatio(pr); renderer.setSize(b, h, false);
    einpassen(erstesMal ? ANSICHTEN[modusJetzt].standard : null); erstesMal = false;
    if (ersterFrame && !verloren) { schmutzig = false; zeichne(); ruhePlanen(); } else bestelle();   // sofort — setSize leert die Fläche
  }
  let erstesMal = true;
  const beobachter = new ResizeObserver(() => groesseGeaendert()); beobachter.observe(behaelter);

  // ---- Kontextverlust (Handy im Hintergrund, Treiber-Neustart)
  const aufVerlust = (e) => { e.preventDefault(); verloren = true; if (raf) cancelAnimationFrame(raf); raf = 0; if (ruheZeit) { clearTimeout(ruheZeit); ruheZeit = 0; } };
  const aufRueckkehr = () => { verloren = false; baueUmgebung(); schattenNeu(); bestelle(); };
  canvas.addEventListener('webglcontextlost', aufVerlust); canvas.addEventListener('webglcontextrestored', aufRueckkehr);

  // ---- Schnittstelle
  let netzJetzt = null;
  function zeige(netz, { hex = farbe.hex, finish = farbe.finish, knick = KNICK_GRAD } = {}) {
    if (entsorgt) return;
    if (netz && netz.pos && netz.idx && (netz !== netzJetzt)) {
      netzJetzt = netz;
      const e = puffer.fuelle(netz, knick);
      if (schirm.geometry !== e.geo) schirm.geometry = e.geo;
      schirm.visible = true;
      const r = (netz.info?.d ?? e.radius * 2) / 2, h = netz.info?.h ?? e.hoehe;
      const oR = (netz.info?.oeffnungD ?? r * 2) / 2, rR = netz.info?.speichen > 0 ? netz.info.r0 || 0 : 0;
      const anders = !hatNetz || Math.abs(r - masse.r) > 0.25 || Math.abs(h - masse.h) > 0.25 || Math.abs(oR - oeffnungR) > 0.25 || Math.abs(rR - ringR) > 0.25;   // die Öffnung zählt für den Rahmen (Lichtfächer)
      masse = { r, h }; hatNetz = true; schattenNeu(); matSchirm.userData.u.lsHoehe.value = h; grundform(netz, h, matSchirm.userData.u.lsProfil.value);
      oeffnungR = oR; ringR = rR; durchbrochen = lochAnteil(netz); setzeKegel();
      if (anders) { einpassen(); wendeModusAn(); }
    }
    if (FINISH[finish] && (hex !== farbe.hex || finish !== farbe.finish || !farbe.gesetzt)) {
      farbe = { hex, finish, gesetzt: true };
      matSchirm.color.set(hex); Object.assign(matSchirm, FINISH[finish]);
      dl = durchlass(hex, finish); wendeLichtAn();
    }
    bestelle();
  }
  function licht(an) {
    anSoll = an ? 1 : 0;
    if (ruhig.matches || !sichtbar) { anIst = anSoll; wendeLichtAn(); }
    bestelle();
  }
  function modus(neu) {
    if (!ANSICHTEN[neu] || neu === modusJetzt || entsorgt) return;
    if (sichtbar && !verloren && !ruhig.matches && breite && hoehe) {       // altes Bild festhalten und darüberlegen
      zeichne();
      if (decke.width !== canvas.width || decke.height !== canvas.height) { decke.width = canvas.width; decke.height = canvas.height; }
      decke.getContext('2d').drawImage(canvas, 0, 0);
      deckeAlpha = 1; decke.style.opacity = '1'; decke.style.display = 'block';
    }
    modusJetzt = neu; wendeModusAn(); einpassen(ANSICHTEN[neu].standard); bestelle();
  }
  function ansicht(name = 'standard') {
    einpassen(ANSICHTEN[modusJetzt][name] || ANSICHTEN[modusJetzt].standard); bestelle();
    return Object.keys(ANSICHTEN[modusJetzt]);
  }
  /** Wird erfüllt, sobald nichts mehr läuft (Überblenden, Dämpfung) und das Bild aktuell ist — für Tests und Fotos. */
  function ruhe() { return new Promise((r) => { if (entsorgt || verloren) return r(); warter.push(r); bestelle(); }); }

  wendeModusAn(); wendeLichtAn(); groesseGeaendert(); bestelle();

  return {
    zeige, licht, modus, ansicht, groesseGeaendert, ruhe, bereit,
    foto, messen,
    get zustand() { return { modus: modusJetzt, licht: anSoll === 1, vereinfacht, bilder, breite, hoehe, scharf, dreiecke: renderer.info.render.triangles, durchlass: dl.stufe,
      speicher: { geometrien: renderer.info.memory.geometries, texturen: renderer.info.memory.textures, programme: renderer.info.programs?.length ?? 0 } }; },
    entsorgen() {
      if (entsorgt) return; entsorgt = true;
      if (raf) cancelAnimationFrame(raf); raf = 0; if (ruheZeit) clearTimeout(ruheZeit); ruheZeit = 0; beobachter.disconnect(); controls.dispose();
      canvas.removeEventListener('webglcontextlost', aufVerlust); canvas.removeEventListener('webglcontextrestored', aufRueckkehr); canvas.removeEventListener('keydown', aufTaste);
      puffer.entsorgen(); req.entsorgen(); matSchirm.dispose(); matWand.dispose(); matTisch.dispose(); fleckTex.dispose(); bodenschatten.geometry.dispose(); bodenschatten.material.dispose(); wand.geometry.dispose(); tisch.geometry.dispose();
      key.shadow.map?.dispose(); lampe.shadow.map?.dispose(); umgebung?.dispose(); renderer.dispose();
      canvas.remove(); decke.remove(); for (const r of warter.splice(0)) r();
    },
  };

  // ---- Foto: festes Format, unabhängig vom Fenster, ohne Bedienelemente
  async function foto({ breite: fb = 1200, hoehe: fh = 1200, ansicht: fa = 'standard', typ = 'image/webp', qualitaet = 0.92 } = {}) {
    if (entsorgt || verloren) throw new Error('Bühne: kein Bild möglich');
    fb = Math.round(klemme(fb, 16, 4096)); fh = Math.round(klemme(fh, 16, 4096));
    anIst = anSoll; wendeLichtAn(); deckeAlpha = 0; decke.style.display = 'none'; ruheEnde();
    const grenze = Math.min(4096, renderer.capabilities.maxTextureSize), s = fb * 2 <= grenze && fh * 2 <= grenze && fb * fh <= 2.6e6 ? 2 : 1;   // doppelt rechnen, halbieren: ruhige Kanten
    const alt = { pr: renderer.getPixelRatio(), b: breite, h: hoehe, pos: camera.position.clone(), ziel: controls.target.clone(), zoom, fit: fitAbstand, un: unten };
    const bild = document.createElement('canvas'); bild.width = fb; bild.height = fh;
    try {
      renderer.setPixelRatio(1); renderer.setSize(fb * s, fh * s, false);
      breite = fb; hoehe = fh; unten = 0;
      // fa: Name einer Ansicht, 'aktuell' oder ein freier Blick { seite, hoch, zoom } (Grad wie ANSICHTEN; zoom > 1 = weiter weg) — tools/lampen-bilder.mjs
      einpassen(fa === 'aktuell' ? null : fa && typeof fa === 'object' && Number.isFinite(fa.seite) && Number.isFinite(fa.hoch) ? fa : (ANSICHTEN[modusJetzt][fa] || ANSICHTEN[modusJetzt].standard));
      zeichne();
      const cx = bild.getContext('2d'); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
      cx.drawImage(canvas, 0, 0, fb * s, fh * s, 0, 0, fb, fh);            // gleich nach dem Zeichnen, sonst ist der Puffer leer
    } finally {
      unten = alt.un; breite = alt.b; hoehe = alt.h; zoom = alt.zoom;
      renderer.setPixelRatio(alt.pr); if (breite && hoehe) renderer.setSize(breite, hoehe, false);
      camera.position.copy(alt.pos); controls.target.copy(alt.ziel); einpassen(); zoom = alt.zoom;
      if (breite && hoehe) { schmutzig = false; zeichne(); ruhePlanen(); }
    }
    const alsBlob = (t, q) => new Promise((r) => bild.toBlob(r, t, q));
    let blob = await alsBlob(typ, qualitaet);
    if (!blob || (typ !== 'image/png' && blob.type !== typ)) blob = await alsBlob('image/png');
    if (!blob) throw new Error('Bühne: Bild ließ sich nicht erzeugen');
    return blob;
  }

  // ---- Messen (für Tests): mittlere Zeit je Bild in ms, einmal mit und einmal ohne neue Schattenkarten
  function messen(n = 4) {
    const px = new Uint8Array(4), g = renderer.getContext();
    const einmal = (mitSchatten) => { if (mitSchatten) schattenNeu(); const t = performance.now(); zeichne(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return performance.now() - t; };
    ruheEnde(); einmal(true); let a = 0, b = 0;
    for (let i = 0; i < n; i++) a += einmal(false);
    for (let i = 0; i < n; i++) b += einmal(true);
    return { bildMs: a / n, mitSchattenMs: b / n, dreiecke: schirm.geometry.drawRange.count / 3, breite: canvas.width, hoehe: canvas.height };
  }
}
