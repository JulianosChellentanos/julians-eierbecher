// formsam — Lampenschirme: unverbindliche Preisschätzung (Vorschau; die Schirme sind noch nicht bestellbar)
//
// Reine Rechnung ohne DOM und ohne Importe: dieselbe Datei rechnet im Konfigurator (public/lampen/js/seite.js), in der Live-Vorschau
// des Admin-Bereichs (public/admin.html lädt sie als Modul, window.lampenPreis) und im Server (lib/lampen-seite.js: Einstellungen laden
// und prüfen, Plausibilität einer mitgeschickten Schätzung).
//
// Einstellung settings.lampen.preis = { zeigen, grundpreis, jeHundertGramm, aufschlagRelief, aufschlagDurchbrochen, mindestpreis,
// runden, spanne } — Beträge in Euro, spanne in Prozent. Vorgabe auf jedem Server: zeigen = false (niemand sieht einen Preis, bis der
// Inhaber die Schätzung im Admin einschaltet).
//
// Rechnung: mitte = grundpreis + jeHundertGramm × Gewicht / 100 g + Aufschlag der Oberflächen-Familie (Relief bzw. Durchbrochen;
// „gefaltet“ = Geformt ohne Aufschlag), mindestens der Mindestpreis. spanne = 0 → ein Wert („etwa 64 €“), sonst von–bis = mitte ∓ spanne %
// („etwa 58–70 €“); beide Enden gerundet auf runden (1 oder 5 €) und nie unter dem (aufgerundeten) Mindestpreis.
// Gewicht = info.gewichtG des gebauten Netzes (lampen-geometrie.js: Volumen × KENNWERTE.DICHTE, PLA ≈ 1,24 g/cm³ als Rechenwert) —
// im Konfigurator aus dem Netz in Vorschau-Qualität, im Server für die Ideen genauso gebaut. Die Dichte steht nur dort; das Material ist
// noch offen (PLA oder PETG), deshalb ist auch das Gewicht nur ein „ca.“-Wert.

/** Vorgabewerte (Begründung: README, Abschnitt „Lampenschirme“ → Preisschätzung) */
export const PREIS_VORGABE = Object.freeze({
  zeigen: false, grundpreis: 20, jeHundertGramm: 15, aufschlagRelief: 5, aufschlagDurchbrochen: 8, mindestpreis: 35, runden: 5, spanne: 10,
});
/** Zahlenfelder mit Grenzen (einschließlich) und Namen für Meldungen; ganz = nur ganze Zahlen */
export const PREIS_FELDER = Object.freeze({
  grundpreis: { min: 0, max: 500, name: 'Grundpreis', einheit: '€' },
  jeHundertGramm: { min: 0, max: 100, name: 'Je 100 g', einheit: '€' },
  aufschlagRelief: { min: 0, max: 200, name: 'Aufschlag Relief', einheit: '€' },
  aufschlagDurchbrochen: { min: 0, max: 200, name: 'Aufschlag Durchbrochen', einheit: '€' },
  mindestpreis: { min: 0, max: 1000, name: 'Mindestpreis', einheit: '€' },
  spanne: { min: 0, max: 50, name: 'Spanne', einheit: '%', ganz: true },
});
export const RUNDEN = Object.freeze([1, 5]);
/** Schwerer kann kein Schirm im Bauraum werden (gemessen: höchstens etwa 400 g) — Grenze für die Plausibilität einer Schätzung */
export const GEWICHT_MAX = 1000;
/** Familien mit Aufschlag (Kennungen aus lampen-geometrie.js OBERFLAECHEN[].familie) */
const AUFSCHLAG = { relief: 'aufschlagRelief', durchbrochen: 'aufschlagDurchbrochen' };

const cent = (x) => Math.round(x * 100) / 100;
/** Felder immer in der Reihenfolge von PREIS_VORGABE (gleiches JSON in settings.json, Admin und Seite) */
const geordnet = (w) => Object.fromEntries(Object.keys(PREIS_VORGABE).map((k) => [k, w[k]]));
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Einstellung streng prüfen (Admin-Speichern): roh = { zeigen, grundpreis, … } — jedes Feld muss da sein, Zahlen als Zahl (keine Texte),
 * im Bereich, Beträge auf den Cent gerundet. → { werte } oder { fehler, feld }
 */
export function preisWertePruefen(roh) {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return { fehler: 'ungültiges Format' };
  if (typeof roh.zeigen !== 'boolean') return { fehler: '„Preisschätzung zeigen“ muss an oder aus sein', feld: 'zeigen' };
  const werte = { zeigen: roh.zeigen };
  for (const [k, f] of Object.entries(PREIS_FELDER)) {
    const x = roh[k];
    if (!istZahl(x) || x < f.min || x > f.max || (f.ganz && !Number.isInteger(x))) {
      return { fehler: `${f.name}: bitte eine ${f.ganz ? 'ganze ' : ''}Zahl von ${f.min} bis ${f.max} ${f.einheit}`, feld: k };
    }
    werte[k] = f.ganz ? x : cent(x);
  }
  if (!RUNDEN.includes(roh.runden)) return { fehler: 'Runden: auf 1 € oder auf 5 €', feld: 'runden' };
  werte.runden = roh.runden;
  // Eingeschaltet, aber alles 0: die Seite zeigte nie eine Schätzung — lieber gleich sagen
  if (werte.zeigen && !(werte.grundpreis > 0 || werte.jeHundertGramm > 0 || werte.mindestpreis > 0)) {
    return { fehler: 'Mit Grundpreis, „Je 100 g“ und Mindestpreis 0 gäbe es keine Schätzung – bitte Werte eintragen oder die Schätzung ausschalten', feld: 'grundpreis' };
  }
  return { werte: geordnet(werte) };
}

/**
 * Einstellung nachsichtig laden (Serverstart, ältere oder von Hand geänderte settings.json): jedes unbrauchbare Feld bekommt seinen
 * Vorgabewert, zeigen nur mit echtem true. → vollständige Werte
 */
export function preisWerteLaden(roh) {
  const r = roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {};
  const werte = { zeigen: r.zeigen === true };
  for (const [k, f] of Object.entries(PREIS_FELDER)) {
    const x = r[k];
    werte[k] = istZahl(x) && x >= f.min && x <= f.max && (!f.ganz || Number.isInteger(x)) ? (f.ganz ? x : cent(x)) : PREIS_VORGABE[k];
  }
  werte.runden = RUNDEN.includes(r.runden) ? r.runden : PREIS_VORGABE.runden;
  return geordnet(werte);
}

/**
 * Schätzung für einen Schirm: gewichtG (g, > 0), familie ('gefaltet' | 'relief' | 'durchbrochen' | …) → { von, bis } in ganzen Euro
 * (von === bis bei spanne 0) oder null (kein Gewicht, unplausibles Gewicht, oder die Werte ergeben weniger als 1 €).
 */
export function schaetzung(werte, { gewichtG, familie } = {}) {
  if (!werte || typeof werte !== 'object' || !istZahl(gewichtG) || gewichtG <= 0 || gewichtG > GEWICHT_MAX) return null;
  const zahl = (k) => (istZahl(werte[k]) && werte[k] >= 0 ? werte[k] : 0);
  const auf = AUFSCHLAG[familie] ? zahl(AUFSCHLAG[familie]) : 0;
  const mitte = Math.max(zahl('grundpreis') + (zahl('jeHundertGramm') * gewichtG) / 100 + auf, zahl('mindestpreis'));
  if (!(mitte >= 1)) return null;
  const r = werte.runden === 5 ? 5 : 1, s = Math.min(zahl('spanne'), 50) / 100;
  const rund = (x) => Math.round(x / r) * r;
  const unten = Math.max(Math.ceil(zahl('mindestpreis') / r - 1e-9) * r, r);
  const von = Math.max(rund(mitte * (1 - s)), unten);
  return { von, bis: Math.max(rund(mitte * (1 + s)), von) };
}

/** „etwa 64 €“ bzw. „etwa 58–70 €“ (geschütztes Leerzeichen vor €, Tausenderpunkt) */
export function schaetzungText({ von, bis } = {}) {
  const z = (n) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 0 });
  return `etwa ${von === bis ? z(von) : `${z(von)}–${z(bis)}`} €`;
}

/**
 * Plausibilität einer mitgeschickten Schätzung (Anfrage aus dem Konfigurator): roh = { von, bis } — ganze, auf runden gerundete
 * Euro, von ≤ bis (bei spanne 0 gleich), beides zwischen der kleinsten möglichen Schätzung (leichtester Schirm, ohne Aufschlag) und der
 * größten (GEWICHT_MAX mit dem höheren Aufschlag). → { von, bis, text } oder null (dann bleibt sie weg)
 */
export function schaetzungPruefen(werte, roh) {
  if (!werte || !roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const { von, bis } = roh;
  const r = werte.runden === 5 ? 5 : 1;
  if (!Number.isInteger(von) || !Number.isInteger(bis) || von <= 0 || von > bis || von % r || bis % r) return null;
  if (!(werte.spanne > 0) && von !== bis) return null;
  const klein = schaetzung(werte, { gewichtG: 1, familie: 'gefaltet' });
  const gross = schaetzung(werte, { gewichtG: GEWICHT_MAX, familie: (werte.aufschlagRelief || 0) >= (werte.aufschlagDurchbrochen || 0) ? 'relief' : 'durchbrochen' });
  if (!klein || !gross || von < klein.von || bis > gross.bis) return null;
  return { von, bis, text: schaetzungText({ von, bis }) };
}
