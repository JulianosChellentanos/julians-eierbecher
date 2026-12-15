// formsam — Lampenschirme: gezeichnete Bilder (SVG als Text) für die Bedienung des Konfigurators auf /lampen
//   formBild(punkte, opt)        Silhouette einer Form für die Kachel (hängend: Fassung oben, Öffnung unten)
//   musterBild(id)               kleines Musterbild einer Oberfläche (13 Kennungen aus der Spezifikation, sonst ein neutrales Bild)
//   massSkizze(…), ersatzBild(…) siehe unten (Maßskizze; gezeichnete Vorschau ohne 3D — mit klasse „ls-idee-zeichnung“ auch das Bild der Ideen-Karten)
// Rein: kein DOM, kein three.js, keine Importe — die Funktionen bekommen Punkte [{ z, r }] aus profil() der Geometrie (Drucklage:
// z = 0 Fassungsebene, z = h Lichtöffnung, mm) und geben Text zurück. Farben und Linien der Kachelbilder kommen aus lampen.css
// (.ls-kachel-bild: Fläche hell, Linie in Tinte); hier stehen nur Abweichungen davon als Attribute.

/** Zahl für Pfade: eine Nachkommastelle, ohne „-0“ */
const z = (n) => { const v = Math.round(n * 10) / 10; return (Object.is(v, -0) ? 0 : v).toString(); };
const klemme = (x, a, b) => Math.min(b, Math.max(a, x));

/* ---------- Farben ---------- */
/** '#rrggbb' → [r, g, b] (0–255); alles andere → helles Grau */
export function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return [204, 204, 204];
  const n = parseInt(m[1], 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
/** Zwei Farben mischen (t = 0 → a, t = 1 → b) → '#rrggbb' */
export function mische(a, b, t) {
  const p = rgb(a), q = rgb(b), k = klemme(t, 0, 1);
  return `#${p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
}
/** Relative Helligkeit nach WCAG (0 = schwarz, 1 = weiß) */
export function helligkeit(hex) {
  const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/**
 * Wie stark scheint Licht durch eine Wand in dieser Farbe? Eine Einschätzung aus Farbe und Finish (kein Messwert): helle matte
 * Farben lassen viel Licht durch, dunkle kaum; kräftige Farben glühen in ihrem Ton (deshalb zählt neben der Helligkeit der stärkste
 * Farbkanal); Metallic-Pigmente decken stark. Dieselbe Rechnung wie durchlass() der Bühne (lampen-3d.js) — der Hinweis an den
 * Farbfeldern und das Glühen in der 3D-Ansicht sollen dasselbe sagen; hier ohne three.js, damit der Hinweis nicht auf die Bühne wartet.
 * → { wert: 0 … 1, stufe: 'stark' | 'sanft' | 'kaum' }
 */
export function leuchtkraft(hex, finish = 'matt') {
  const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  let wert = (0.55 * (0.2126 * r + 0.7152 * g + 0.0722 * b) + 0.45 * Math.max(r, g, b, 1e-4)) ** 0.8;
  if (finish === 'metall') wert *= 0.32; else if (finish === 'glanz') wert *= 0.85;
  wert = klemme(wert, 0, 1);
  return { wert, stufe: wert >= 0.5 ? 'stark' : wert >= 0.16 ? 'sanft' : 'kaum' };
}

/* ---------- Form-Kacheln ---------- */
/**
 * Silhouette einer Form, hängend, mit kleiner Fassung obenauf. punkte = profil(cfg) der Geometrie; mm = gemeinsamer Maßstab in
 * Bildeinheiten je Millimeter (formMassstab: die breiteste und die höchste Form passen damit gerade ins Feld). Damit auch flache und
 * schmale Formen das Bildfeld gut füllen, wächst jede Silhouette ein Stück auf ihr eigenes Höchstmaß zu (fuellen: 0 = alle streng im
 * selben Maßstab, 1 = jede so groß wie möglich) — die Verhältnisse bleiben erkennbar: Ein Pilz ist weiter breiter und flacher als ein
 * Tropfen. Die Zeichnung steht senkrecht mittig. Das Feld ist höher als das der Musterbilder (Klasse .ls-kachel-form in lampen.css).
 */
export const FORM_FELD = { breite: 76, hoehe: 56, fassung: 4, rand: 2 };
/** Gemeinsamer Maßstab für formBild: formen = [{ d, h }] in Millimetern (Standardmaße aller Formen) */
export function formMassstab(formen, { breite = FORM_FELD.breite, hoehe = FORM_FELD.hoehe } = {}) {
  const maxD = Math.max(1, ...formen.map((f) => f.d)), maxH = Math.max(1, ...formen.map((f) => f.h));
  return Math.min((breite - 2 * FORM_FELD.rand) / maxD, (hoehe - FORM_FELD.fassung - 2 * FORM_FELD.rand) / maxH);
}
export function formBild(punkte, { mm = 0.23, breite = FORM_FELD.breite, hoehe = FORM_FELD.hoehe, fuellen = 0.6 } = {}) {
  const { fassung, rand } = FORM_FELD, cx = breite / 2;
  const d = 2 * Math.max(1, ...punkte.map((p) => p.r)), z0 = Math.min(...punkte.map((p) => p.z)), h = Math.max(1, Math.max(...punkte.map((p) => p.z)) - z0);
  const passt = Math.min((breite - 2 * rand) / d, (hoehe - fassung - 2 * rand) / h);            // größter Maßstab, mit dem diese Form ins Feld passt
  const s = Math.min(passt, mm * Math.pow(Math.max(1, passt / mm), klemme(fuellen, 0, 1)));
  const oben = (hoehe - fassung - h * s) / 2 + fassung;                                          // Fassung und Schirm zusammen mittig
  const li = punkte.map((p) => `${z(cx - p.r * s)} ${z(oben + (p.z - z0) * s)}`);
  const re = [...punkte].reverse().map((p) => `${z(cx + p.r * s)} ${z(oben + (p.z - z0) * s)}`);
  return `<svg class="ls-kachel-bild ls-kachel-form" viewBox="0 0 ${breite} ${hoehe}" aria-hidden="true" focusable="false">`
    + `<path d="M${li.join('L')}L${re.join('L')}Z"/>`
    + `<rect x="${z(cx - 3.4)}" y="${z(oben - fassung)}" width="6.8" height="${z(fassung + 0.6)}" rx=".8" fill="currentColor" stroke="none"/></svg>`;
}

/* ---------- Musterbilder der Oberflächen ----------
 * Ein Stück Wand, 56 × 34 Einheiten (x 8 … 64, y 6 … 40) in einem Bild von 72 × 46. Bei den gefalteten Oberflächen zeigt die obere
 * Kante den Querschnitt (Welle, Zickzack, Sägezahn) — so erkennt man die Art der Falte, ohne dass Schatten nötig wären. Relief: feine
 * Linien auf der Fläche. Durchbrochen: Löcher in Weiß (man sieht „hindurch“). */
const X0 = 8, X1 = 64, Y0 = 6, Y1 = 40, B = X1 - X0, H = Y1 - Y0;
const FEIN = 'fill="none" stroke-width=".9"';
const LOCH = 'fill="#fff" stroke-width=".9"';
const SCHATTEN = 'fill="#1c1b19" fill-opacity=".13" stroke="none"';
const stueck = (kante = `M${X0} ${Y0}H${X1}`) => `<path d="${kante}V${Y1}H${X0}Z"/>`;
const reihe = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

function gefaltet(art) {
  // Querschnitt an der Oberkante: n Perioden; „tal“ sind die x-Werte der Knicke bzw. Täler, von dort laufen die Linien nach unten
  const n = art === 'rippen' ? 5 : art === 'duene' ? 4 : 7, p = B / n, a = art === 'plissee' ? 3.4 : art === 'lamellen' ? 3.6 : 2.6;
  let kante = `M${X0} ${Y0}`, linien = '', flaechen = '';
  for (let i = 0; i < n; i++) {
    const x = X0 + i * p;
    if (art === 'plissee') {
      kante += `L${z(x + p / 2)} ${z(Y0 - a)}L${z(x + p)} ${Y0}`;
      flaechen += `<path ${SCHATTEN} d="M${z(x + p / 2)} ${z(Y0 - a)}L${z(x + p)} ${Y0}V${Y1}H${z(x + p / 2)}Z"/>`;
      linien += `M${z(x + p / 2)} ${z(Y0 - a)}V${Y1}${i ? `M${z(x)} ${Y0}V${Y1}` : ''}`;
    } else if (art === 'lamellen') {
      kante += `L${z(x + p)} ${z(Y0 - a)}V${Y0}`;
      flaechen += `<path ${SCHATTEN} d="M${z(x + p * 0.55)} ${z(Y0 - a * 0.55)}L${z(x + p)} ${z(Y0 - a)}V${Y1}H${z(x + p * 0.55)}Z"/>`;
      if (i < n - 1) linien += `M${z(x + p)} ${z(Y0 - a)}V${Y1}`;
    } else {
      kante += `Q${z(x + p / 4)} ${z(Y0 - a * 1.9)} ${z(x + p / 2)} ${z(Y0 - a / 2)}T${z(x + p)} ${Y0}`;
      if (i) linien += art === 'duene'
        ? `M${z(x)} ${Y0}C${z(x + 7)} ${z(Y0 + H * 0.3)} ${z(x - 7)} ${z(Y0 + H * 0.7)} ${z(x)} ${Y1}`
        : `M${z(x)} ${Y0}V${Y1}`;
    }
  }
  if (art === 'duene') linien += reihe(n, (i) => { const x = X0 + (i + 0.5) * p; return `M${z(x)} ${z(Y0 - a / 2)}C${z(x + 7)} ${z(Y0 + H * 0.3)} ${z(x - 7)} ${z(Y0 + H * 0.7)} ${z(x)} ${Y1}`; });
  return `${stueck(kante)}${flaechen}<path ${FEIN} d="${linien}"${art === 'duene' ? ' stroke-opacity=".75"' : ''}/>`;
}

function ringe() {
  // Waagrechte Wellen: der Querschnitt steht an den Seitenkanten
  const n = 5, p = H / n, a = 2.6;
  let re = '', li = '', linien = '';
  for (let i = 0; i < n; i++) {
    const y = Y0 + i * p;
    re += `Q${z(X1 + a * 1.9)} ${z(y + p / 4)} ${z(X1 + a / 2)} ${z(y + p / 2)}T${X1} ${z(y + p)}`;
    li = `Q${z(X0 - a * 1.9)} ${z(y + p * 3 / 4)} ${z(X0 - a / 2)} ${z(y + p / 2)}T${X0} ${z(y)}${li}`;
    if (i) linien += `M${X0} ${z(y)}H${X1}`;
  }
  return `<path d="M${X0} ${Y0}H${X1}${re}H${X0}${li}Z"/><path ${FEIN} d="${linien}"/>`;
}

function facetten() {
  // Bänder aus Dreiecken, je Lage um eine halbe Teilung versetzt (wie ein Antiprisma); Dreiecke mit der Spitze unten liegen im Schatten
  const ze = 3, bw = 14, bh = H / ze;
  let schatten = '', linien = '';
  for (let j = 0; j < ze; j++) {
    const yo = Y0 + j * bh, yu = yo + bh;
    for (let i = -1; i < 6; i++) {
      const u = X0 + ((j + 1) % 2) * bw / 2 + i * bw;                        // Ecke auf dem unteren Ring dieses Bands
      schatten += `<path ${SCHATTEN} d="M${z(u)} ${z(yu)}L${z(u - bw / 2)} ${z(yo)}H${z(u + bw / 2)}Z"/>`;
      linien += `M${z(u - bw / 2)} ${z(yo)}L${z(u)} ${z(yu)}L${z(u + bw / 2)} ${z(yo)}`;
    }
    if (j) linien += `M${X0} ${z(yo)}H${X1}`;
  }
  return beschnitten('facetten', `${schatten}<path ${FEIN} d="${linien}"/>`);
}

/** Ausschnitt: alles, was über das Wandstück hinausragt, wird abgeschnitten (eigene Kennung je Bild) */
const beschnitten = (id, inhalt) => `<clipPath id="ls-mb-${id}"><rect x="${X0}" y="${Y0}" width="${B}" height="${H}"/></clipPath>${stueck()}<g clip-path="url(#ls-mb-${id})">${inhalt}</g>`
  + `<rect x="${X0}" y="${Y0}" width="${B}" height="${H}" fill="none"/>`;

function waben() {
  // Sechsecke auf der Spitze, Reihen versetzt
  const r = 6.2, w = r * Math.sqrt(3), d = [];
  for (let j = -1; j < 5; j++) for (let i = -1; i < 7; i++) {
    const cx = X0 + i * w + (j % 2 ? w / 2 : 0) + 2, cy = Y0 + j * r * 1.5 + 3;
    d.push(`M${z(cx)} ${z(cy - r)}l${z(w / 2)} ${z(r / 2)}v${z(r)}l${z(-w / 2)} ${z(r / 2)}l${z(-w / 2)} ${z(-r / 2)}v${z(-r)}Z`);
  }
  return beschnitten('waben', `<path ${FEIN} d="${d.join('')}"/>`);
}

function zellen() {
  // Organische Zellen: von Hand gesetzte Knoten eines Voronoi-Netzes
  const d = 'M8 17l7 2 5-6 9 1 4-8M20 13l-3-7M29 14l3 8 9 1 5-7-4-10M46 16l9 2 3-12M55 18l9-1M41 23l3 9 10 1 4-9-3-6M58 24l6 3'
    + 'M32 22l-8 5-9-8M24 27l1 8-9 5M25 35l8 2 11-5M33 37l1 3M54 33l1 7M15 19l-7 5M16 40l-2-7-6-2M14 33l10-6';
  return beschnitten('zellen', `<path ${FEIN} d="${d}"/>`);
}

function flechtwerk() {
  // Gekreuzte Bänder: eine Schar liegt oben (durchgezogen), die andere taucht darunter weg (unterbrochen)
  const t = 14;
  const a = reihe(8, (i) => { const x = X0 - H + i * t; return `M${z(x)} ${Y1}L${z(x + H)} ${Y0}M${z(x + 5)} ${Y1}L${z(x + H + 5)} ${Y0}`; });
  const b = reihe(8, (i) => { const x = X0 - 5 + i * t; return `M${z(x)} ${Y0}L${z(x + H)} ${Y1}M${z(x + 5)} ${Y0}L${z(x + H + 5)} ${Y1}`; });
  return beschnitten('flechtwerk', `<path ${FEIN} d="${a}"/><path ${FEIN} stroke-dasharray="5.4 4.5" stroke-dashoffset="2.2" d="${b}"/>`);
}

/** Raute mit Mittelpunkt (cx, cy), halbe Breite a, halbe Höhe b */
const raute = (cx, cy, a, b) => `M${z(cx)} ${z(cy - b)}L${z(cx + a)} ${z(cy)}L${z(cx)} ${z(cy + b)}L${z(cx - a)} ${z(cy)}Z`;

function netz() {
  // Zwei gegenläufige Wendelscharen → Rautenlöcher mit schmalen Stegen
  const d = [], a = 4.6, b = 6.6, tx = 11.2, ty = 8.5;
  for (let j = -1; j < 6; j++) for (let i = -1; i < 7; i++) d.push(raute(X0 + i * tx + (j % 2 ? tx / 2 : 0), Y0 + j * ty, a, b));
  return beschnitten('netz', `<path ${LOCH} d="${d.join('')}"/>`);
}

function sterne() {
  // Kleine Rautenlöcher, versetzt; nach unten (zum Rand des Schirms) werden sie größer
  const d = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) {
    const g = 1.3 + j * 0.45, cx = X0 + 6 + i * 11 + (j % 2 ? 5.5 : 0), cy = Y0 + 5 + j * 8;
    if (cx < X1 - 3) d.push(raute(cx, cy, g, g * 1.45));
  }
  return `${stueck()}<path ${LOCH} d="${d.join('')}"/>`;
}

function schlitze() {
  // Lange schmale Schlitze mit Spitzdach (druckbar ohne Stützen), zwei versetzte Reihen
  const d = [], s = (x, y, l) => `M${z(x)} ${z(y)}l1.7 2.6v${z(l)}h-3.4v${z(-l)}Z`;
  for (let i = 0; i < 7; i++) { const x = X0 + 4 + i * 8; d.push(i % 2 ? s(x, Y0 + 15, 14) : s(x, Y0 + 3, 14)); if (i % 2) d.push(s(x, Y0 - 9, 14)); else d.push(s(x, Y0 + 26, 14)); }
  return beschnitten('schlitze', `<path ${LOCH} d="${d.join('')}"/>`);
}

const MUSTER = {
  glatt: () => `${stueck()}<path ${FEIN} stroke-opacity=".28" d="M${X0 + 9} ${Y0 + 5}v${H - 10}"/>`,
  rippen: () => gefaltet('rippen'), plissee: () => gefaltet('plissee'), lamellen: () => gefaltet('lamellen'), duene: () => gefaltet('duene'),
  ringe, facetten, waben, zellen, flechtwerk, netz, sterne, schlitze,
  // Unbekannte Kennung: neutrales Stück Wand mit drei Punkten
  '': () => `${stueck()}<path fill="currentColor" stroke="none" fill-opacity=".45" d="${[26, 36, 46].map((x) => `M${x - 1.6} 23a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0Z`).join('')}"/>`,
};
/** Kennungen, für die es ein eigenes Musterbild gibt */
export const MUSTER_KENNUNGEN = Object.freeze(Object.keys(MUSTER).filter(Boolean));

/** Musterbild einer Oberfläche (unbekannte Kennung → neutrales Bild) */
export function musterBild(id) {
  const bild = Object.prototype.hasOwnProperty.call(MUSTER, id) && id ? MUSTER[id] : MUSTER[''];
  return `<svg class="ls-kachel-bild" viewBox="0 0 72 46" aria-hidden="true" focusable="false">${bild()}</svg>`;
}

/* ---------- Gezeichnete Vorschau (ohne 3D) ----------
 * Der Schirm als Zeichnung in seiner Farbe: hängend leicht von unten gesehen (man schaut in die Öffnung), stehend leicht von oben.
 * Waagrechte Kreise werden zu Ellipsen (Seitenverhältnis E); ein Punkt der Wand auf Höhe z unter dem Winkel θ (0 = vorn) liegt bei
 *   x = CX + r(z)·sin θ,   y = Y(z) + v·E·r(z)·cos θ      (v = −1 hängend: die nahe Kante liegt höher · v = +1 stehend)
 * Darauf liegen Linien, die die Oberfläche andeuten (Falten als Meridiane mit Drall, Ringe, Rauten, Löcher). Bildfläche 800 × 800,
 * der Maßstab ist fest — größer eingestellte Schirme werden im Bild größer. Kabel und Lichtkegel laufen über die Bildfläche hinaus
 * (overflow: visible), damit sie in breiten oder hohen Rahmen nicht abreißen. */
const CX = 400, E = 0.13;
const WARM = '#ffd9a0', NACHT = '#17110d';

/** Linien der Oberfläche auf der sichtbaren Vorderseite → Pfad-Text. P(z, θ) → [x, y] oder null (Rückseite) */
function musterLinien(cfg, familie, h, P) {
  const N = klemme(Math.round(cfg.anzahl ?? 24), 3, 120), drall = (cfg.drall || 0) * Math.PI / 180, id = cfg.oberflaeche;
  const fuss = Math.min(8, h * 0.08), schritte = 28, d = [];
  // Linienzug θ(t) für t = 0 … 1 über die Höhe; Stücke auf der Rückseite werden ausgelassen
  const zug = (theta, von = 0, bis = 1) => {
    let offen = false;
    for (let i = 0; i <= schritte; i++) {
      const t = von + (bis - von) * i / schritte, p = P(fuss + (h - fuss) * t, theta(t));
      if (!p) { offen = false; continue; }
      d.push(`${offen ? 'L' : 'M'}${z(p[0])} ${z(p[1])}`);
      offen = true;
    }
  };
  const gerade = ['rippen', 'plissee', 'lamellen', 'duene', 'schlitze'].includes(id) || (familie === 'gefaltet' && !['ringe', 'facetten', 'glatt'].includes(id));
  if (id === 'glatt') return '';
  if (id === 'ringe') {
    const n = klemme(Math.round(cfg.anzahl ?? 8), 2, 40);
    for (let k = 1; k < n; k++) { const zz = fuss + (h - fuss) * k / n; let offen = false;
      for (let i = 0; i <= 24; i++) { const p = P(zz, -Math.PI / 2 + Math.PI * i / 24); if (p) { d.push(`${offen ? 'L' : 'M'}${z(p[0])} ${z(p[1])}`); offen = true; } } }
  } else if (gerade) {
    const welle = id === 'duene' ? 0.5 * 2 * Math.PI / N : 0;
    for (let i = 0; i < N; i++) {
      const t0 = 2 * Math.PI * i / N;
      if (id === 'schlitze') { zug((t) => t0 + drall * t, 0.12, 0.47); zug((t) => t0 + Math.PI / N + drall * t, 0.55, 0.9); }
      else zug((t) => t0 + drall * t + welle * Math.sin(t * Math.PI * 2.5 + i));
    }
  } else if (['sterne', 'zellen', 'waben'].includes(id)) {
    // Versetzte kurze Striche bzw. Punkte: Reihen über die Höhe, jede zweite um eine halbe Teilung gedreht
    const reihen = klemme(Math.round(N * h / (Math.PI * cfg.d) * 1.2), 3, 30);
    for (let j = 0; j < reihen; j++) for (let i = 0; i < N; i++) {
      const t = (j + 0.5) / reihen, t0 = 2 * Math.PI * (i + (j % 2) / 2) / N + drall * t, dt = 0.32 / reihen;
      zug(() => t0, t - dt, t + dt);
    }
  } else {
    // Zwei gegenläufige Wendelscharen (Rauten): Facetten, Netz, Flechtwerk und alles Unbekannte
    const zellen = klemme(Math.round(N * h / (Math.PI * cfg.d)), 1, 30), dreh = zellen * Math.PI / N;
    for (let i = 0; i < N; i++) { const t0 = 2 * Math.PI * i / N; zug((t) => t0 + (drall + dreh) * t); zug((t) => t0 + (drall - dreh) * t); }
  }
  return d.join('');
}

/**
 * Vorschau-Zeichnung. punkte = profil(cfg), familie = Familie der Oberfläche, hex/finish = Farbe, licht, modus ('haengend' | 'stehend'),
 * kennung = Vorsatz für die Kennungen der Verläufe (je Bild auf der Seite eine eigene), lampeBis = Ende des Leuchtmittels ab Fassungsebene.
 */
export function ersatzBild({ punkte, cfg, familie = 'gefaltet', hex = '#efe9dc', finish = 'matt', licht = false, modus = 'haengend', kennung = 'e', lampeBis = 155, klasse = 'ls-ersatz' }) {
  const haengt = modus !== 'stehend', v = haengt ? -1 : 1, s = haengt ? 1.9 : 1.55;
  const h = punkte[punkte.length - 1].z, r0 = punkte[0].r, rO = punkte[punkte.length - 1].r;
  const fassung = 46 * s, fuss = 118 * s, ganz = (haengt ? fassung : fuss) + h * s;
  // Lage: Schirm samt Fassung bzw. Fuß mittig, etwas über der Mitte (unten liegt die Schalterleiste über dem Bild)
  const yF = haengt ? Math.max(30, 372 - ganz / 2) + fassung : Math.min(716, 372 + ganz / 2) - fuss;
  const Y = (zz) => (haengt ? yF + zz * s : yF - zz * s), yO = Y(h);
  const R = (zz) => { const t = klemme(zz / h, 0, 1) * (punkte.length - 1), i = Math.min(punkte.length - 2, Math.floor(t)); return (punkte[i].r + (punkte[i + 1].r - punkte[i].r) * (t - i)) * s; };
  const P = (zz, th) => { const c = Math.cos(th); return c < 0.02 ? null : [CX + R(zz) * Math.sin(th), Y(zz) + v * E * R(zz) * c]; };
  const id = (n) => `ls-${kennung}-${n}`;
  const { wert: k } = leuchtkraft(hex, finish);

  // Umriss: linke Flanke, ferne Kante der Öffnung, rechte Flanke, nahe Kante am Fassungsende
  const sw = haengt ? 0 : 1;
  const li = punkte.map((p) => `${z(CX - p.r * s)} ${z(Y(p.z))}`), re = [...punkte].reverse().map((p) => `${z(CX + p.r * s)} ${z(Y(p.z))}`);
  const koerper = `M${li.join('L')}A${z(rO * s)} ${z(rO * s * E)} 0 0 ${sw} ${re[0].replace(' ', ' ')}L${re.join('L')}A${z(r0 * s)} ${z(r0 * s * E)} 0 0 ${sw} ${li[0]}Z`;

  // Farben: bei Tageslicht ein Verlauf quer (Licht von links oben), bei Licht an glüht die Wand je nach Leuchtkraft der Farbe
  const dunkel = mische(hex, NACHT, 0.74), hell = mische(hex, '#fff1cf', 0.5), glut = (t) => mische(dunkel, hell, klemme(t, 0, 1) ** 0.8);
  const stopps = licht
    ? [[0, glut(k * 0.62)], [0.42, glut(k)], [1, glut(k * 0.8)]]
    : finish === 'metall' ? [[0, mische(hex, '#fff', 0.42)], [0.3, hex], [0.62, mische(hex, '#000', 0.24)], [1, mische(hex, '#fff', 0.16)]]
      : [[0, mische(hex, '#fff', finish === 'glanz' ? 0.34 : 0.2)], [0.42, hex], [1, mische(hex, '#000', 0.2)]];
  const verlauf = `<linearGradient id="${id('wand')}" ${licht ? (haengt ? 'x1="0" y1="0" x2="0" y2="1"' : 'x1="0" y1="1" x2="0" y2="0"') : 'x1="0" y1="0" x2="1" y2="0"'}>`
    + `${stopps.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const innen = licht
    ? `<radialGradient id="${id('innen')}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fffdf3"/><stop offset=".6" stop-color="#ffeab5"/><stop offset="1" stop-color="${mische('#f3bb62', hex, 0.25)}"/></radialGradient>`
    : `<linearGradient id="${id('innen')}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${mische(hex, '#000', 0.3)}"/><stop offset="1" stop-color="${mische(hex, '#000', 0.12)}"/></linearGradient>`;
  const schein = licht ? `<radialGradient id="${id('hof')}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${WARM}" stop-opacity="${z(0.3 + 0.25 * k)}"/><stop offset=".5" stop-color="#ffb866" stop-opacity=".12"/><stop offset="1" stop-color="#ffb866" stop-opacity="0"/></radialGradient>`
    + `<linearGradient id="${id('kegel')}" x1="0" y1="${haengt ? 0 : 1}" x2="0" y2="${haengt ? 1 : 0}"><stop offset="0" stop-color="${WARM}" stop-opacity=".36"/><stop offset="1" stop-color="${WARM}" stop-opacity="0"/></linearGradient>` : '';

  const tinte = licht ? '#0d0907' : '#1c1b19', teil = licht ? '#2b2019' : '#2a2724', rand = licht ? mische(hex, NACHT, 0.5) : mische(hex, '#000', 0.36);
  const aus = [];
  // Lichthof und Lichtkegel (hinter allem)
  if (licht) {
    const w = rO * s, weit = haengt ? 900 : -500, breit = w + Math.abs(weit - yO) * 0.62;
    aus.push(`<circle cx="${CX}" cy="${z(Y(h * 0.7))}" r="${z(Math.max(300, R(h * 0.6) * 2.1))}" fill="url(#${id('hof')})"/>`);
    aus.push(`<path d="M${z(CX - w)} ${z(yO)}L${z(CX - breit)} ${weit}H${z(CX + breit)}L${z(CX + w)} ${z(yO)}Z" fill="url(#${id('kegel')})"/>`);
  }
  // Aufhängung bzw. Leuchtenfuß (hinter dem Schirm)
  const fb = 21 * s;
  if (haengt) {
    aus.push(`<path d="M${CX} -2400V${z(yF - fassung - 16)}" stroke="${tinte}" stroke-width="3.4" fill="none"/>`);
    aus.push(`<path d="M${z(CX - fb)} ${z(yF + 2)}V${z(yF - fassung + 12)}Q${z(CX - fb)} ${z(yF - fassung)} ${z(CX - fb * 0.55)} ${z(yF - fassung - 6)}L${z(CX - 5)} ${z(yF - fassung - 20)}H${z(CX + 5)}L${z(CX + fb * 0.55)} ${z(yF - fassung - 6)}Q${z(CX + fb)} ${z(yF - fassung)} ${z(CX + fb)} ${z(yF - fassung + 12)}V${z(yF + 2)}Z" fill="${teil}"/>`);
  } else {
    const yT = yF + fuss, rf = 62 * s;
    aus.push(`<path d="M-2400 ${z(yT + 4)}H3200" stroke="${licht ? '#f4efe7' : '#1c1b19'}" stroke-opacity="${licht ? 0.14 : 0.16}" stroke-width="1.5"/>`);
    aus.push(`<ellipse cx="${CX}" cy="${z(yT + 6)}" rx="${z(rf * 1.5)}" ry="${z(rf * 0.2)}" fill="${licht ? WARM : '#1c1b19'}" fill-opacity="${licht ? 0.1 : 0.07}"/>`);
    aus.push(`<path d="M${z(CX - rf)} ${z(yT - 4)}A${z(rf)} ${z(rf * E)} 0 0 0 ${z(CX + rf)} ${z(yT - 4)}L${z(CX + 9)} ${z(yT - 30)}V${z(yF + fassung)}H${z(CX + fb)}V${z(yF - 2)}H${z(CX - fb)}V${z(yF + fassung)}H${z(CX - 9)}V${z(yT - 30)}Z" fill="${teil}"/>`);
  }
  // Schirm, Oberfläche, Öffnung
  const linien = musterLinien(cfg, familie, h, P);
  const offen = familie === 'durchbrochen';
  aus.push(`<path d="${koerper}" fill="url(#${id('wand')})" stroke="${rand}" stroke-width="1.5" stroke-linejoin="round"/>`);
  if (linien) {
    const staerke = klemme(0.9 + (cfg.tiefe ?? 2) * 0.22, 0.9, 2.6);
    const farbe = offen ? (licht ? '#fff3cf' : mische(hex, '#000', 0.62)) : (licht ? mische(dunkel, '#000', 0.2) : mische(hex, '#000', 0.5));
    const deck = offen ? (licht ? 0.9 : 0.6) : klemme(0.2 + (cfg.tiefe ?? 2) * 0.05, 0.2, 0.55);
    aus.push(`<clipPath id="${id('form')}"><path d="${koerper}"/></clipPath><path clip-path="url(#${id('form')})" d="${linien}" fill="none" stroke="${farbe}" stroke-opacity="${z(deck)}" stroke-width="${z(offen ? staerke + 1.2 : staerke)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  aus.push(`<ellipse cx="${CX}" cy="${z(yO)}" rx="${z(rO * s)}" ry="${z(rO * s * E)}" fill="url(#${id('innen')})" stroke="${rand}" stroke-width="1.5"/>`);
  // Leuchtmittel: zu sehen, wenn es aus einem kurzen Schirm herausschaut
  if (lampeBis > h + 2) {
    const rb = 30 * s, yb = Y(lampeBis - 30), weiter = haengt ? `y="${z(yO)}" height="2000"` : `y="${z(yO - 2000)}" height="2000"`;
    aus.push(`<clipPath id="${id('birne')}"><ellipse cx="${CX}" cy="${z(yO)}" rx="${z(rO * s)}" ry="${z(rO * s * E)}"/><rect x="0" ${weiter} width="800"/></clipPath>`
      + `<g clip-path="url(#${id('birne')})"><path d="M${z(CX - rb * 0.5)} ${z(Y(lampeBis - 100))}L${z(CX - rb * 0.93)} ${z(yb - v * rb * 0.3)}A${z(rb)} ${z(rb)} 0 1 ${haengt ? 0 : 1} ${z(CX + rb * 0.93)} ${z(yb - v * rb * 0.3)}L${z(CX + rb * 0.5)} ${z(Y(lampeBis - 100))}Z" fill="${licht ? '#fffbe6' : '#f6f3ec'}" stroke="${licht ? '#ffe7ae' : '#b9b2a6'}" stroke-width="1.5"/></g>`);
  }
  return `<svg class="${klasse}" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid meet" overflow="visible" aria-hidden="true" focusable="false"><defs>${verlauf}${innen}${schein}</defs>${aus.join('')}</svg>`;
}

/* ---------- Maßskizze ----------
 * Kleiner Schnitt neben den Größen-Reglern: Umriss hängend, Fassung und Leuchtmittel (Hüllkörper, gestrichelt) maßstäblich darin,
 * Maßlinien für Durchmesser und Höhe. Fester Maßstab (der Bauraum füllt das Bild) — beim Ziehen sieht man den Schirm wachsen und
 * ob das Leuchtmittel noch hineinpasst. Farben über Klassen in lampen.css (.ls-mass-…). */
export function massSkizze({ punkte, d, h, lampeBis = 155, lampeD = 60, fassungRagt = 45, bauraum = 240 }) {
  const B0 = 300, H0 = 196, mm = 0.56, cx = 128, oben = 26;
  const hh = punkte[punkte.length - 1].z, rMax = Math.max(...punkte.map((p) => p.r)), rO = punkte[punkte.length - 1].r;
  const Y = (zz) => oben + zz * mm;
  const li = punkte.map((p) => `${z(cx - p.r * mm)} ${z(Y(p.z))}`), re = [...punkte].reverse().map((p) => `${z(cx + p.r * mm)} ${z(Y(p.z))}`);
  // Fassung (ragt in den Schirm) und Leuchtmittel: Hals, dann Kugel
  const rf = 20 * mm, rb = lampeD / 2 * mm, yK = Y(lampeBis - lampeD / 2), yH = Y(fassungRagt);
  const birne = `M${z(cx - rf * 0.66)} ${z(yH)}C${z(cx - rf * 0.66)} ${z(yH + 14)} ${z(cx - rb)} ${z(yK - rb * 0.9)} ${z(cx - rb)} ${z(yK)}A${z(rb)} ${z(rb)} 0 0 0 ${z(cx + rb)} ${z(yK)}C${z(cx + rb)} ${z(yK - rb * 0.9)} ${z(cx + rf * 0.66)} ${z(yH + 14)} ${z(cx + rf * 0.66)} ${z(yH)}Z`;
  // Maßlinien: Höhe rechts neben der breitesten Stelle, Durchmesser unter der Öffnung (bzw. unter dem Leuchtmittel, wenn es herausschaut)
  const xH = cx + rMax * mm + 14, yD = Math.max(Y(hh), hh < lampeBis ? Y(lampeBis) : 0) + 15, xa = cx - rMax * mm, xb = cx + rMax * mm;
  const pfeil = (x, y, dx, dy) => `M${z(x - dy * 3 + dx * 5)} ${z(y - dx * 3 + dy * 5)}L${z(x)} ${z(y)}L${z(x + dy * 3 + dx * 5)} ${z(y + dx * 3 + dy * 5)}`;
  return `<svg class="ls-mass" viewBox="0 0 ${B0} ${H0}" role="img" aria-label="Maßskizze: Durchmesser ${d} Millimeter, Höhe ${h} Millimeter">`
    + `<path class="ls-mass-kabel" d="M${cx} 0V${z(oben - 12)}"/>`
    + `<path class="ls-mass-schirm" d="M${li.join('L')}L${re.join('L')}Z"/>`
    + `<path class="ls-mass-birne" d="${birne}"/>`
    + `<path class="ls-mass-teil" d="M${z(cx - rf * 0.7)} ${z(oben - 12)}H${z(cx + rf * 0.7)}V${z(oben)}H${z(cx + rf)}V${z(yH)}H${z(cx - rf)}V${z(oben)}H${z(cx - rf * 0.7)}Z"/>`
    + `<path class="ls-mass-wand" d="M${li.join('L')}M${re.join('L')}"/>`
    + `<path class="ls-mass-linie" d="M${z(xH)} ${z(Y(0))}V${z(Y(hh))}M${z(xH - 4)} ${z(Y(0))}h8M${z(xH - 4)} ${z(Y(hh))}h8${pfeil(xH, Y(0), 0, 1)}${pfeil(xH, Y(hh), 0, -1)}`
    + `M${z(xa)} ${z(yD)}H${z(xb)}M${z(xa)} ${z(yD - 4)}v8M${z(xb)} ${z(yD - 4)}v8${pfeil(xa, yD, 1, 0)}${pfeil(xb, yD, -1, 0)}"/>`
    + `<text class="ls-mass-zahl" x="${z(xH + 8)}" y="${z(Y(hh / 2) + 4)}">${h} mm</text>`
    + `<text class="ls-mass-zahl" x="${cx}" y="${z(yD + 16)}" text-anchor="middle">Ø ${d} mm</text>`
    + `</svg>`;
}
