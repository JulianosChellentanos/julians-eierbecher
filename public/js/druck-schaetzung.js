// formsam — Druck-Schätzung je Bestellposition (Druckzeit in Minuten, Filament in Gramm): EINE Rechnung für den Admin (Druckwarteschlange,
// Bestell-Drawer, Filamentbedarf je Farbe) und die Finanzen (lib/finanzen.js: Material- und Druckkosten). Reine Rechnung ohne DOM
// (einziger Import: lampen-produkt.js, ebenso rein), damit server.js bzw. lib/ die Datei wie public/js/pricing.js mitbenutzen kann; der Admin lädt sie als Modul
// (admin.html: window.druckSchaetzung).
//
// Grundlage: settings.printing (Admin → System → Druck-Schätzwerte: Minuten und Gramm je Stück bei Normalhöhe). Skalierung mit der Größe
// ≈ (Höhe / Normalhöhe)^1,5 × Breite²; Untersetzer (nur Eierbecher) +35 % Zeit / +40 % Material eines Eierbechers. Ergebnis für die ganze
// Position (× Menge), ungerundet — die Anzeige rundet selbst. Lampenschirme rechnen mit der Gewichts-Näherung ihres Preises.

import { lampenGewicht, lampenDruckMinuten } from './lampen-produkt.js';

/** Standardwerte (wie server.js DEFAULT_SETTINGS.printing) — gelten für fehlende Felder */
export const DRUCK_STANDARD = Object.freeze({ minutesEgg: 75, minutesVase: 210, gramsEgg: 22, gramsVase: 110 });
/** Normalhöhe je Produkt in mm (wie server.js NORMAL_HEIGHT) — gilt, wenn keine mitgegeben wird */
export const NORMAL_HOEHE = Object.freeze({ eierbecher: 58, vase: 150 });

/**
 * Schätzung einer Position → { minutes, grams } (für qty Stück).
 *   l = Bestellposition bzw. Warenkorb-Zeile { product, qty, saucer, config: { height, width } }
 *   printing = settings.printing, normalHeight = { eierbecher, vase } (aus /api/admin/data)
 */
export function druckSchaetzung(l, printing, normalHeight) {
  if (l?.product === 'lampe') return { minutes: lampenDruckMinuten(l.config) * (l.qty || 1), grams: lampenGewicht(l.config) * (l.qty || 1) };
  const pr = { ...DRUCK_STANDARD, ...(printing && typeof printing === 'object' ? printing : {}) };
  const isV = l?.product === 'vase';
  const h0 = normalHeight?.[l?.product] || NORMAL_HOEHE[l?.product] || (isV ? 150 : 58);
  const h = +l?.config?.height || h0, w = +l?.config?.width || 1;
  const k = Math.pow(h / h0, 1.5) * w * w;
  let min = (isV ? pr.minutesVase : pr.minutesEgg) * k, g = (isV ? pr.gramsVase : pr.gramsEgg) * k;
  if (l?.saucer && !isV) { min += pr.minutesEgg * 0.35; g += pr.gramsEgg * 0.4; }
  return { minutes: min * (l?.qty || 1), grams: g * (l?.qty || 1) };
}
