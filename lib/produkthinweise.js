// formsam — Produkthinweise und gesonderte Vereinbarung (Wasser/Standfestigkeit) aus einer Quelle
//
//   import { produktHinweise, BESCHAFFENHEIT_FASSUNG, BESCHAFFENHEIT_TEXTE } from './lib/produkthinweise.js';
//
// Rechnung (server.js invoiceHTML) und Bestellung (order.beschaffenheitFassung) nehmen die Texte von hier. Die Kasse zeigt
// dieselben Sätze aus public/content.json (hinweise.checkout) und das Häkchen aus public/index.html (#co-beschaffenheit) —
// tools/test-recht.mjs prüft, dass beide wörtlich zu diesem Modul passen. Wird der Häkchentext geändert: neue Fassung
// (Datum) in BESCHAFFENHEIT_TEXTE ergänzen, alte stehen lassen — order.json verweist mit beschaffenheitFassung darauf.

import { LAMPEN_LED_WATT } from '../public/js/lampen-produkt.js';

/** Einzelsätze (Wir-Form wie im Shop) — Reihenfolge = Reihenfolge auf der Rechnung */
export const HINWEIS = {
  material: 'Jede Vase besteht aus PLA, einem Kunststoff auf Pflanzenbasis. Nicht spülmaschinengeeignet und keinen Temperaturen über 50\u00a0°C aussetzen (heißes Wasser, Heizung, Auto im Sommer).',
  wasser: 'Vasen sind für Trockenblumen gedacht (imprägniert, in der Regel wasserfest – eine Wasserdichtigkeit sagen wir aber nicht zu).',
  voronoi: 'Offene Muster (Voronoi) halten kein Wasser – nur mit passendem Einsatz.',
  standfest: 'Für frei gestaltete Formen sagen wir keine Standfestigkeit zu.',
  // Lampenschirme (nur, wenn einer in der Bestellung ist)
  lampeUmfang: 'Lampenschirm: Geliefert wird nur der Schirm, ohne Fassung, Kabel und Leuchtmittel. Er ist für E27-Fassungen mit Außengewinde und Schraubring gedacht, einzelne Fassungen können abweichen.',
  lampeLicht: `Lampenschirm: Nur LED-Leuchtmittel bis ${LAMPEN_LED_WATT}\u00a0Watt verwenden, höchstens 60\u00a0mm dick und 110\u00a0mm lang – keine Glüh- oder Halogenlampen. Das Leuchtmittel darf den Schirm nicht berühren.`,
  lampeMaterial: 'Lampenschirm: Er besteht aus PLA, einem Kunststoff auf Pflanzenbasis. Er ist nicht flammhemmend und kann sich ab etwa 50\u00a0°C verformen. Nur in trockenen Innenräumen verwenden, bei ausgeschalteter Lampe trocken abstauben.',
};

/**
 * Wortlaut des Pflicht-Häkchens in der Kasse je Fassung (Schlüssel = gültig ab). Die jüngste Fassung steht im Shop;
 * die Bestellung speichert ihren Schlüssel als beschaffenheitFassung (Nachweis nach § 476 Abs. 1 Satz 2 BGB).
 */
export const BESCHAFFENHEIT_TEXTE = {
  '2026-09-27': 'Ich bin ausdrücklich einverstanden: Meine Vase ist für Trockenblumen gedacht, ihre Wasserdichtigkeit ist nicht vereinbart, und offene Muster (Voronoi) halten kein Wasser. Bei einer frei gestalteten Form ist die Standfestigkeit nicht vereinbart (AGB § 13).',
};
export const BESCHAFFENHEIT_FASSUNG = Object.keys(BESCHAFFENHEIT_TEXTE).sort().at(-1);
/**
 * Eigenes Häkchen für Lampenschirme (#co-lampe, nur mit einem Schirm im Warenkorb): Grenzen des Leuchtmittels und des Kunststoffs.
 * Die Bestellung speichert die Fassung als beschaffenheitLampe; gleiche Regeln wie oben (geänderter Text = neue Fassung).
 */
export const BESCHAFFENHEIT_LAMPE_TEXTE = {
  '2026-12-31': `Ich bin ausdrücklich einverstanden: Mein Lampenschirm ist nur für LED-Leuchtmittel bis ${LAMPEN_LED_WATT} Watt gedacht. Er besteht aus Kunststoff (PLA), der nicht flammhemmend ist und sich ab etwa 50 °C verformen kann. Fassung und Leuchtmittel gehören nicht dazu (AGB § 13).`,
};
export const BESCHAFFENHEIT_LAMPE_FASSUNG = Object.keys(BESCHAFFENHEIT_LAMPE_TEXTE).sort().at(-1);
const istLampe = (l) => l?.product === 'lampe';
/** Welche Häkchen braucht diese Bestellung? { vase, lampe } — vase gilt für alles außer Lampenschirmen (auch Eierbecher, wie bisher) */
export const beschaffenheitNoetig = (lines) => ({ vase: (lines || []).some((l) => !istLampe(l)), lampe: (lines || []).some(istLampe) });
/** Wortlaut, dem die Kundschaft zugestimmt hat → Liste (0–2 Texte); ältere Bestellungen ohne Fassung: der erste Text */
export function vereinbarteTexte(order) {
  const n = beschaffenheitNoetig(order?.lines);
  const fassung = order?.beschaffenheitFassung || (n.vase && order?.beschaffenheitBestaetigt ? '2026-09-27' : '');
  return [n.vase ? BESCHAFFENHEIT_TEXTE[fassung] : '', n.lampe ? BESCHAFFENHEIT_LAMPE_TEXTE[order?.beschaffenheitLampe] : ''].filter(Boolean);
}

const istVoronoi = (l) => l?.config?.pattern === 'skelett';
const istEigeneForm = (l) => l?.config?.preset === 'eigene';
/** „Pos. 1, 3“ für die Zeilen, auf die eine Bedingung zutrifft (Nummern wie auf der Rechnung, ab 1) */
const positionen = (lines, test) => lines.map((l, i) => (test(l) ? i + 1 : 0)).filter(Boolean);

/**
 * Produkthinweise zu einer Bestellung als Sätze (Text, nicht maskiert). Immer: Material, Wasser, Standfestigkeit;
 * der Voronoi-Satz nur, wenn eine Position ein offenes Muster hat — dann mit den Positionsnummern, ebenso die freie Form.
 * Lampenschirme haben eigene Sätze; die Vasen-Sätze entfallen, wenn die Bestellung nur aus Schirmen besteht.
 * Ohne Positionen (z. B. Kurzfassung für eine Mail) stehen alle vier Sätze ohne Nummern da.
 */
export function produktHinweise(lines) {
  const ls = Array.isArray(lines) ? lines : null;
  if (!ls) return [HINWEIS.material, HINWEIS.wasser, HINWEIS.voronoi, HINWEIS.standfest];
  const vor = positionen(ls, istVoronoi), eig = positionen(ls, istEigeneForm);
  const nurLampen = ls.length > 0 && ls.every(istLampe);
  return [
    ...(nurLampen ? [] : [
      HINWEIS.material,
      HINWEIS.wasser,
      vor.length ? HINWEIS.voronoi.replace('(Voronoi)', `(Voronoi, Pos. ${vor.join(', ')})`) : '',
      eig.length ? HINWEIS.standfest.replace('Formen', `Formen (Pos. ${eig.join(', ')})`) : HINWEIS.standfest,
    ]),
    ...(ls.some(istLampe) ? [HINWEIS.lampeUmfang, HINWEIS.lampeLicht, HINWEIS.lampeMaterial] : []),
  ].filter(Boolean);
}
