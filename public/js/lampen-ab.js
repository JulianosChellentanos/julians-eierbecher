// formsam — Lampenschirme: „ab“-Preis der Startseite. Rein, ohne DOM (rechnet wie lampenAb() im Server).
import { lampenKleinste, lampenPreis } from './lampen-produkt.js';

/**
 * Günstigster bestellbarer Schirm: kleinster Preis über alle Formen und Oberflächen, dazu der kleinste Aufpreis der Farben, die ohne Anfrage
 * bestellbar sind. null, solange das Produkt nicht bestellbar ist oder die Preise fehlen.
 * @param {{ produkte?: object, products?: object }} p Antwort von /api/pricing   @param {Array} farben Antwort von /api/colors
 */
export function lampenAb(p, farben = []) {
  if (p?.produkte?.lampe !== true || !p.products?.lampe) return null;
  const preise = lampenKleinste().map((c) => lampenPreis(c, p.products.lampe)).filter((v) => v !== null);
  if (!preise.length) return null;
  const auf = (Array.isArray(farben) ? farben : []).filter((c) => c?.id && c.active !== false && c.aufAnfrage !== true).map((c) => Number(c.aufpreis) || 0);
  return Math.round((Math.min(...preise) + (auf.length ? Math.min(...auf) : 0)) * 100) / 100;
}
