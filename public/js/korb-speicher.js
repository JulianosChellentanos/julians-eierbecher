// formsam — Warenkorb im Browser (localStorage): Schlüssel, Aufbau und Grenzen der Positionen an einer Stelle. Den Speicher teilen sich der
// Warenkorb der Startseite (cart.js) und die Seite /lampen (public/lampen/js/seite.js), die cart.js nicht lädt.
//   Position: { sig, product, config, color, colorName, colorHex, thumb, code, saucer, qty, galerieId? } — sig (zeilenSig) = gleiche
//   Gestaltung in gleicher Farbe, dann steigt die Menge statt einer zweiten Zeile
// Reines Modul ohne DOM und ohne Importe (auch aus Node-Tests nutzbar); der Speicher lässt sich mitgeben.

export const KORB_KEY = 'ovju-cart-v1';
/** Höchstens so viele verschiedene Positionen je Bestellung — der Server nimmt nicht mehr an (MAX_POSITIONEN) */
export const MAX_POSITIONEN = 20;
/** Höchstmenge je Position (wie im Server) */
export const MAX_MENGE = 50;
export const KORB_VOLL = `Höchstens ${MAX_POSITIONEN} verschiedene Designs pro Bestellung – bitte teil deine Bestellung auf.`;
/** Speichern ging nicht: Speicher voll oder vom Browser gesperrt (privater Modus, Website-Daten blockiert) */
export const KORB_GESPERRT = 'Dein Browser lässt gerade keinen Warenkorb zu – bitte erlaube Website-Daten für diese Seite oder schließ andere Tabs und versuch es noch einmal.';

const objekt = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x) => (typeof x === 'string' ? x : '');
/** Menge als ganze Zahl von 1 bis MAX_MENGE */
export const menge = (n) => Math.max(1, Math.min(MAX_MENGE, Math.round(Number(n)) || 1));
/** Kennung einer Position: gleiche Konfiguration in gleicher Farbe */
export const zeilenSig = (config, colorName) => JSON.stringify({ ...config, colorName });

/** Gespeicherte Position → Position mit brauchbaren Feldern; null, wenn sie keine Konfiguration hat (beschädigter Eintrag) */
function zeileLesen(it) {
  if (!objekt(it) || !objekt(it.config)) return null;
  return { ...it, product: text(it.product) || text(it.config.product) || 'vase', colorName: text(it.colorName), thumb: text(it.thumb),
    sig: text(it.sig) || zeilenSig(it.config, text(it.colorName)), qty: menge(it.qty) };
}
const speicherVon = (s) => s || globalThis.localStorage;   // Zugriff kann werfen (Website-Daten gesperrt) — nur in try aufrufen

/** Positionen aus dem Speicher — [] ohne, mit unlesbarem oder gesperrtem Speicher; beschädigte Einträge fallen weg */
export function korbLesen(speicher) {
  try {
    const roh = JSON.parse(speicherVon(speicher).getItem(KORB_KEY) || '[]');
    return Array.isArray(roh) ? roh.map(zeileLesen).filter(Boolean) : [];
  } catch { return []; }
}
/** Positionen speichern → true; false, wenn der Speicher voll oder gesperrt ist (dann bleibt der alte Stand) */
export function korbSchreiben(korb, speicher) {
  try { speicherVon(speicher).setItem(KORB_KEY, JSON.stringify(korb)); return true; } catch { return false; }
}
/** Position in den Korb legen (Liste wird geändert): gleiche sig → Menge dazu, sonst neue Zeile. → { zeile, neu } | null bei vollem Korb */
export function korbDazu(korb, zeile) {
  const da = korb.find((it) => it.sig === zeile.sig);
  if (da) { da.qty = Math.min(MAX_MENGE, da.qty + zeile.qty); return { zeile: da, neu: false }; }
  if (korb.length >= MAX_POSITIONEN) return null;
  korb.push(zeile);
  return { zeile, neu: true };
}
/** Stück im Warenkorb (Zahl am Warenkorb-Symbol) */
export const korbStueck = (korb) => korb.reduce((s, it) => s + it.qty, 0);
