// formsam — Finanzen (Admin → 📈 Financial Deep Dive): P&L je Bestellposition („Produktebene“) und konsolidiert je Tag, ISO-Woche, Monat,
// Jahr und YTD. Reine Rechnung ohne Server-Zustand und ohne Ein-/Ausgabe — server.js liefert Bestellungen, Kostensätze (settings.finanzen),
// Druck-Schätzwerte (settings.printing) und die Rückfragen (Steuerstatus, Guthaben, Provision) und schickt das Ergebnis an den Admin.
//
// Grundsätze
//   • Gerechnet wird in ganzen Cent. Jede Summe (Zeitraum, Woche, Monat, KPI, CSV) ist die Summe der Positionszeilen — die Tabelle je
//     Position und die konsolidierte P&L stimmen so auf den Cent überein. Beträge, die zur ganzen Bestellung gehören (Verpackung, Versand,
//     Zahlungsgebühr, Gutschein, Erstattung, Netto-Umrechnung), verteilt verteile() nach dem größten Rest: erst jeder Position ihren
//     abgerundeten Anteil, die übrigen Cent nacheinander an die Positionen mit dem größten Nachkommarest (bei Gleichstand die frühere).
//   • Welche Bestellungen zählen (bestellArt): Rechnung ausgestellt (Kasse abgeschlossen), bezahlt (PayPal, Überweisung erst mit
//     „Zahlung eingegangen“, 0-€-Bestellung mit dem Abschluss), nicht storniert, nicht „nicht in der Auswertung“ (order.finanzenAus,
//     z. B. Testbestellungen). Offene Rechnungen stehen getrennt als „offen (noch nicht bezahlt)“ mit ihrem möglichen Umsatz/Gewinn.
//   • Bestelldatum = order.createdAt, Tagesgrenzen in deutscher Zeit (Europe/Berlin, mit Sommerzeit); Woche = ISO-Woche (Mo–So, die Woche
//     gehört zum Jahr ihres Donnerstags). Eine Erstattung zählt zur Bestellung (also zu deren Bestelldatum), nicht zum Tag der Erstattung.
//   • Umsatzsteuer: Bestellungen mit Rechnung nach Regelbesteuerung (order.steuer.kleinunternehmer === false) rechnet die Auswertung netto
//     — Netto des Rechnungsbetrags wie auf der Rechnung (ustAus), verteilt auf Positionen und Versand; Rabatte und Erstattung je für sich
//     netto. Kleinunternehmer (§ 19 UStG): Brutto = Netto. Kostensätze gelten so, wie sie eingetragen sind (Kleinunternehmer: brutto).
//   • Zerlegung einer Position (Preisregel wie server.js priceItem/computeTotals): Listenpreis = Normalpreis (uvp) × Menge; − Aktion
//     (uvp − Aktionspreis je Stück) × Menge; − Mengenrabatt (lineFull − line); − Set-Rabatt (setOff); − Anteil Rabatt-Gutschein bzw.
//     Empfehlungs-/Partnercode (order.coupon, coupon.empfehlung) nach dem Positionspreis nach Set-Rabatt = Verkaufspreis. Ein Guthaben
//     (Gutschrift-Code, coupon.guthaben) ist ein Zahlungsmittel, kein Rabatt — der Rechnungsbetrag zählt dann voll (die Gutschrift hat den
//     Umsatz der Bestellung gemindert, in der sie entstand).
//   • Kosten (Schätzungen aus den Kostensätzen): Material = Gramm × €/kg, Druck = Minuten × €/h (Gramm und Minuten aus
//     public/js/druck-schaetzung.js — dieselbe Schätzung wie die Druckwarteschlange), Arbeit je Stück, Gravur-Aufwand je Stück mit Gravur;
//     je Bestellung Verpackung, Versandkosten, Zahlungsgebühr (PayPal: % vom gezahlten Betrag + fix; Überweisung: fix) und die Provision
//     (order.provisionen, wirksam nach provisionStatus — storniert oder voll erstattet = 0) der Position.
//   Gewinn = Gewinn vor Steuern (Deckungsbeitrag): Umsatz nach Erstattungen − diese Kosten. Fixkosten je Monat (Server, Software …) zieht
//   die P&L auf Monats-, Jahres- und YTD-Ebene ab („Ergebnis nach Fixkosten“), anteilig nach Tagen für angebrochene Monate (bis heute).
import { druckSchaetzung } from '../public/js/druck-schaetzung.js';
import { lampenTitel, lampenMasse } from '../public/js/lampen-produkt.js';
import { provisionStatus } from './empfehlung.js';

// ---------------------------------------------------------------------------
// Kostensätze (settings.finanzen)
// ---------------------------------------------------------------------------
/**
 * Standardwerte — Schätzungen, bis der Inhaber eigene Sätze speichert (gespeichertAt). PayPal: Satz für Zahlungen mit PayPal im Inland laut
 * Händler-Preisliste von PayPal Deutschland (2,99 % + 0,39 € je Zahlung, Stand 12/2026) — eher vorsichtig gerechnet; die echte Gebühr steht
 * je Zahlung im PayPal-Konto (Aktivitäten → Transaktion → „Gebühr“), Vorzugskonditionen gibt es erst bei größerem Umsatz.
 */
export const FINANZ_STANDARD = Object.freeze({
  filamentKg: 25, druckStunde: 0.3, arbeitStueck: 0, gravurStueck: 0, verpackung: 1.5, versand: 5.49,
  paypalProzent: 2.99, paypalFix: 0.39, ueberweisung: 0, fixkostenMonat: 0, fixkostenAb: '',
});
/** Felder der Kostensätze (Reihenfolge = Formular im Admin, CSV-Kopf der Einstellungen) — max = Obergrenze gegen Tippfehler */
export const FINANZ_FELDER = Object.freeze([
  { key: 'filamentKg', label: 'Filament', einheit: '€ je kg', max: 1000 },
  { key: 'druckStunde', label: 'Druck (Strom + Verschleiß)', einheit: '€ je Stunde', max: 100 },
  { key: 'arbeitStueck', label: 'Arbeit', einheit: '€ je Stück', max: 1000 },
  { key: 'gravurStueck', label: 'Gravur-Aufwand', einheit: '€ je Stück mit Gravur', max: 1000 },
  { key: 'verpackung', label: 'Verpackung', einheit: '€ je Bestellung', max: 100 },
  { key: 'versand', label: 'Versandkosten', einheit: '€ je Bestellung', max: 100 },
  { key: 'paypalProzent', label: 'PayPal-Gebühr', einheit: '% vom gezahlten Betrag', max: 20 },
  { key: 'paypalFix', label: 'PayPal-Gebühr fix', einheit: '€ je Zahlung', max: 10 },
  { key: 'ueberweisung', label: 'Überweisung', einheit: '€ je Zahlung', max: 10 },
  { key: 'fixkostenMonat', label: 'Fixkosten', einheit: '€ je Monat', max: 100000 },
]);
const err400 = (message, feld) => Object.assign(new Error(message), { httpCode: 400 }, feld ? { feld } : {});
const DATUM_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** 'YYYY-MM-DD' und ein echtes Kalenderdatum? */
export function datumOk(v) {
  const m = typeof v === 'string' ? DATUM_RE.exec(v) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
// ohne Tausenderpunkt — so, wie die Eingabe aussehen soll (die Meldung zu „1.200“ darf nicht selbst „100.000“ schreiben)
const zahlFmt = (n) => n.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
/** Gespeicherte Kostensätze beim Start bzw. für die Auswertung: fehlende/kaputte Werte → Standard (Bestand läuft ohne Handarbeit) */
export function einstellungenLaden(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const f of FINANZ_FELDER) {
    const n = typeof s[f.key] === 'number' ? s[f.key] : NaN;
    out[f.key] = Number.isFinite(n) && n >= 0 && n <= f.max ? Math.round(n * 100) / 100 : FINANZ_STANDARD[f.key];
  }
  out.fixkostenAb = datumOk(s.fixkostenAb) ? s.fixkostenAb : '';
  out.gespeichertAt = typeof s.gespeichertAt === 'string' && Number.isFinite(Date.parse(s.gespeichertAt)) ? s.gespeichertAt : null;
  out.gespeichertVon = typeof s.gespeichertVon === 'string' ? s.gespeichertVon.slice(0, 80) : '';
  return out;
}
/**
 * Betrag aus einer Eingabe (Zahl oder Text „0,30“ / „0.30“) → Zahl mit höchstens zwei Nachkommastellen, sonst Fehler (400, mit feld =
 * Schlüssel des Felds — der Admin markiert es). Text mit Tausenderpunkt („1.000“, „1.200,50“) ist ein Fehler, nicht 1 € — die zweite
 * Nachkommastelle ist die letzte; die Meldung sagt dann ausdrücklich „ohne Tausenderpunkt“.
 */
function betragAus(v, f) {
  const bsp = f.max > 1000 ? '1200 oder 1200,50' : '2,50';
  const fehler = `${f.label}: ${f.einheit} von 0 bis ${zahlFmt(f.max)} – Zahl ohne Tausenderpunkt mit höchstens zwei Nachkommastellen (z. B. ${bsp}; 0 = keine Kosten).`;
  if (typeof v === 'string' && /^\s*[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?\s*$/.test(v)) {
    throw err400(`${f.label}: „${v.trim()}“ bitte ohne Tausenderpunkt eintragen (z. B. ${v.trim().replace(/\./g, '')}) – ${f.einheit} von 0 bis ${zahlFmt(f.max)}, höchstens zwei Nachkommastellen.`, f.key);
  }
  let n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\s*\d{1,7}(?:[.,]\d{1,2})?\s*$/.test(v)) n = Number(v.trim().replace(',', '.'));
  else throw err400(fehler, f.key);
  if (!Number.isFinite(n) || n < 0 || n > f.max || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) throw err400(fehler, f.key);
  return Math.round(n * 100) / 100;
}
/**
 * Kostensätze aus dem Admin streng prüfen (nichts wird geraten): unbekannte Felder und ungültige Werte → Fehler (400, deutsche Meldung,
 * nichts gespeichert); fehlende Felder behalten den bisherigen Wert. meta = { jetzt, von } (gespeichertAt/-Von) → neues Objekt
 */
export function einstellungenAus(patch, bisher, { jetzt = new Date().toISOString(), von = '' } = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw err400('Kostensätze: ungültiges Format');
  const erlaubt = new Set([...FINANZ_FELDER.map((f) => f.key), 'fixkostenAb']);
  const fremd = Object.keys(patch).find((k) => !erlaubt.has(k));
  if (fremd !== undefined) throw err400(`Kostensätze: unbekanntes Feld „${String(fremd).slice(0, 40)}“`);
  const out = einstellungenLaden(bisher);
  for (const f of FINANZ_FELDER) if (patch[f.key] !== undefined) out[f.key] = betragAus(patch[f.key], f);
  if (patch.fixkostenAb !== undefined) {
    const d = patch.fixkostenAb === null ? '' : typeof patch.fixkostenAb === 'string' ? patch.fixkostenAb.trim() : undefined;
    if (d === undefined || (d !== '' && !datumOk(d))) throw err400('Fixkosten ab: Datum als JJJJ-MM-TT oder leer (leer = ab dem Monat der ersten Bestellung).', 'fixkostenAb');
    out.fixkostenAb = d;
  }
  out.gespeichertAt = jetzt;
  out.gespeichertVon = String(von || '').slice(0, 80);
  return out;
}

// ---------------------------------------------------------------------------
// Datum (deutsche Zeit) und Zeiträume
// ---------------------------------------------------------------------------
const FMT_TAG = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const FMT_ZEIT = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
/** Kalendertag in deutscher Zeit ('YYYY-MM-DD') eines Zeitpunkts (ISO-Text, Zahl oder Date) — null bei ungültiger Zeit */
export function berlinTag(zeit) {
  const t = zeit instanceof Date ? zeit : new Date(typeof zeit === 'number' ? zeit : String(zeit ?? ''));
  return Number.isFinite(t.getTime()) ? FMT_TAG.format(t) : null;
}
const utc = (ymd) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const ymdAus = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Tag ± n Tage ('YYYY-MM-DD', reine Kalenderrechnung — keine Zeitzone im Spiel) */
export const tagPlus = (ymd, n) => ymdAus(utc(ymd) + n * 864e5);
/** Wochentag 0 = Montag … 6 = Sonntag */
const wochentag = (ymd) => (new Date(utc(ymd)).getUTCDay() + 6) % 7;
/** Montag der Woche */
export const wochenStart = (ymd) => tagPlus(ymd, -wochentag(ymd));
/** ISO-Woche { jahr, woche } — die Woche gehört zum Jahr ihres Donnerstags (31.12.2026 → KW 53/2026, 04.01.2027 → KW 1/2027) */
export function isoWoche(ymd) {
  const don = tagPlus(ymd, 3 - wochentag(ymd));
  const jahr = +don.slice(0, 4);
  return { jahr, woche: 1 + Math.floor((utc(don) - Date.UTC(jahr, 0, 1)) / (7 * 864e5)) };
}
const tageImMonat = (j, m) => new Date(Date.UTC(j, m, 0)).getUTCDate();   // m = 1…12
const pad = (n) => String(n).padStart(2, '0');
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const tm = (ymd) => `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.`;
const tmj = (ymd) => `${tm(ymd)}${ymd.slice(0, 4)}`;
export const PERIODEN_ARTEN = ['tag', 'woche', 'monat', 'jahr'];
/** Zeitraum (tag | woche | monat | jahr), in dem ein Tag liegt → { art, key, von, bis, label, kurz } */
export function periodeVon(ymd, art) {
  if (art === 'tag') return { art, key: ymd, von: ymd, bis: ymd, label: `${WT[wochentag(ymd)]}, ${tmj(ymd)}`, kurz: tm(ymd) };
  if (art === 'woche') {
    const von = wochenStart(ymd), bis = tagPlus(von, 6), w = isoWoche(ymd);
    return { art, key: `${w.jahr}-W${pad(w.woche)}`, von, bis, label: `KW ${w.woche}/${w.jahr} (${tm(von)}–${tm(bis)})`, kurz: `KW ${w.woche}` };
  }
  const j = +ymd.slice(0, 4);
  if (art === 'monat') {
    const m = +ymd.slice(5, 7);
    return { art, key: ymd.slice(0, 7), von: `${ymd.slice(0, 7)}-01`, bis: `${ymd.slice(0, 7)}-${pad(tageImMonat(j, m))}`, label: `${MONATE[m - 1]} ${j}`, kurz: `${MONATE[m - 1].slice(0, 3)} ${String(j).slice(2)}` };
  }
  return { art: 'jahr', key: String(j), von: `${j}-01-01`, bis: `${j}-12-31`, label: String(j), kurz: String(j) };
}
/** Vorgaben des Filters im Admin (deutsche Zeit): Heute, Diese Woche (ab Montag), Dieser Monat, YTD und Vorjahr — bis heute bzw. Jahresende */
export const ZEITRAUM_VORGABEN = ['heute', 'woche', 'monat', 'ytd', 'vorjahr', 'gesamt'];
/** Vorgabe + heute ('YYYY-MM-DD') → { von, bis } ('' = offen: „gesamt“) bzw. null bei unbekannter Vorgabe */
export function zeitraumVorgabe(name, heute) {
  const j = +heute.slice(0, 4);
  return { heute: { von: heute, bis: heute }, woche: { von: wochenStart(heute), bis: heute }, monat: { von: `${heute.slice(0, 7)}-01`, bis: heute },
    ytd: { von: `${j}-01-01`, bis: heute }, vorjahr: { von: `${j - 1}-01-01`, bis: `${j - 1}-12-31` }, gesamt: { von: '', bis: '' } }[name] || null;
}
/** Höchstens so viele Zeiträume je Art (neueste zuerst) — ältere zeigt ein engerer Filter */
export const PERIODEN_MAX = Object.freeze({ tag: 400, woche: 260, monat: 120, jahr: 50 });
/** Lückenlose Zeiträume einer Art, die [von, bis] berühren, neueste zuerst → { liste, gekuerzt } */
function periodenListe(von, bis, art) {
  const liste = [];
  let p = periodeVon(bis, art);
  while (p.bis >= von) {
    if (liste.length >= PERIODEN_MAX[art]) return { liste, gekuerzt: true };
    liste.push(p);
    p = periodeVon(tagPlus(p.von, -1), art);
  }
  return { liste, gekuerzt: false };
}

// ---------------------------------------------------------------------------
// Cent-Rechnung
// ---------------------------------------------------------------------------
/** Euro → ganze Cent (kaufmännisch, mit Ausgleich für Gleitkomma-Reste wie 1,005) */
export const ct = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100 + Math.sign(n) * 1e-7) : 0; };
const eur = (c) => c / 100;
/**
 * summe (ganze Cent) nach gewichte verteilen — Verfahren des größten Rests: jeder bekommt seinen abgerundeten Anteil, die übrigen Cent
 * gehen nacheinander an die größten Nachkommareste (Gleichstand: die frühere Position). Ergebnis summiert sich exakt zu summe.
 * Gewichte ≤ 0 zählen nicht; sind alle ≤ 0, wird gleichmäßig verteilt.
 */
export function verteile(summe, gewichte) {
  const n = gewichte.length;
  if (!n) return [];
  let w = gewichte.map((g) => (Number.isFinite(g) && g > 0 ? Math.round(g) : 0));
  let W = w.reduce((a, b) => a + b, 0);
  if (W <= 0) { w = w.map(() => 1); W = n; }
  const vz = summe < 0 ? -1 : 1, abs = Math.abs(Math.round(summe));
  const out = w.map((g) => Math.floor((abs * g) / W));
  const rest = abs - out.reduce((a, b) => a + b, 0);
  const folge = w.map((g, i) => [(abs * g) % W, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; k < rest; k++) out[folge[k][1]]++;
  return out.map((x) => x * vz);
}
/** Brutto → Netto in Cent wie ustAus() der Rechnung (Netto = gerundet Brutto ÷ (1 + Satz)) */
const nettoCt = (bruttoCt, satz) => (satz > 0 ? Math.round(bruttoCt / (1 + satz / 100)) : bruttoCt);

// ---------------------------------------------------------------------------
// Bestellung → Positionszeilen
// ---------------------------------------------------------------------------
const PRODUKT = { vase: 'Vase', eierbecher: 'Eierbecher' };
const FORMEN = { flasche: 'Flasche', kugel: 'Kugel', tropfen: 'Tropfen', zylinder: 'Zylinder', kurve: 'Kurve', kelch: 'Kelch', schale: 'Schale', tulpe: 'Tulpe', eigene: 'Eigene Form' };
const MUSTER = { glatt: 'Glatt', rippen: 'Rippen', wellen: 'Wellen', zickzack: 'Zickzack', querwellen: 'Querwellen', lamellen: 'Lamellen', gehaemmert: 'Gehämmert', skelett: 'Voronoi', koralle: 'Fjordwelle' };
/** Kurze Bezeichnung einer Position: „Vase · Flasche · Rippen · 150 mm“, „Lampenschirm Kuppel · Zellen · Ø 220 × 160 mm“ */
export function kurzBezeichnung(l) {
  const c = l?.config && typeof l.config === 'object' ? l.config : {};
  if (l?.product === 'lampe') return [lampenTitel(c), lampenMasse(c)].filter(Boolean).join(' · ').slice(0, 120);
  const teile = [PRODUKT[l?.product] || String(l?.product || 'Position'), FORMEN[c.preset] || (c.preset ? String(c.preset) : ''), MUSTER[c.pattern] || (c.pattern ? String(c.pattern) : '')];
  if (Number(c.height) > 0) teile.push(`${Math.round(Number(c.height))} mm`);
  return teile.filter(Boolean).join(' · ').slice(0, 120);
}
/**
 * Art einer Bestellung für die Auswertung:
 *   'aus'        „nicht in der Auswertung“ (order.finanzenAus, z. B. Testbestellung) — zählt nie, steht in eigener Liste
 *   'storniert'  storniert bzw. Stornorechnung — zählt nicht
 *   'kasse'      Kasse nie abgeschlossen (keine Rechnung, kein Vertrag) — zählt nicht
 *   'offen'      Rechnung, aber noch nicht bezahlt (Überweisung, oder PayPal prüft den Einzug noch) — eigene Liste „offen“
 *   'gezaehlt'   Rechnung, bezahlt, nicht storniert
 */
export function bestellArt(o) {
  if (o?.finanzenAus === true) return 'aus';
  if (o?.status === 'storniert' || o?.storno?.nr) return 'storniert';
  if (!o?.invoiceNo) return 'kasse';
  return o.paymentStatus === 'bezahlt' ? 'gezaehlt' : 'offen';
}
/** Erstatteter Betrag (erledigte Gutschrift/Erstattung, kein Nachdruck) — wie refundAmount() in server.js und admin.js */
const erstattetCt = (o) => (o?.reklamation?.status === 'erledigt' && o.reklamation.art !== 'nachdruck' ? Math.max(0, ct(o.reklamation.betrag)) : 0);
const hatGravur = (l) => (l?.parts && typeof l.parts === 'object' ? Number(l.parts.gravur) > 0 : !!String(l?.config?.text ?? '').trim());

/**
 * Positionszeilen einer Bestellung in Cent → { zeilen, hinweis? }. ctx: { k (Kostensätze in Cent), printing, normalHeight, steuerVon,
 * kleinunternehmer, guthabenVon, provisionVon, bezeichnung }.
 */
export function bestellungZeilen(o, ctx) {
  const lines = (Array.isArray(o?.lines) ? o.lines : []).filter((l) => l && typeof l === 'object');
  if (!lines.length) return { zeilen: [], hinweis: `${o?.orderId || '?'}: ohne Positionen – nicht ausgewertet` };
  const k = ctx.k;
  const st = ctx.steuerVon(o);
  const ku = st && typeof st.kleinunternehmer === 'boolean' ? st.kleinunternehmer : !!ctx.kleinunternehmer;
  const satz = ku ? 0 : (Number(st?.satz) > 0 ? Number(st.satz) : 19);
  const guthCt = Math.max(0, ct(ctx.guthabenVon(o)));
  const shCt = Math.max(0, ct(o.shipping));
  const entgeltCt = Math.max(0, ct(o.total)) + guthCt;   // Rechnungsbetrag (Guthaben zählt als Zahlung)
  const n = lines.length;
  const qty = lines.map((l) => Math.max(1, Math.round(Number(l.qty)) || 1));
  let hinweis = '';
  // Brutto-Bestandteile je Position
  let liste, aktion, menge, set, vorGutschein;
  const preiseOk = lines.every((l) => Number.isFinite(Number(l.line)));
  if (preiseOk) {
    const lineCt = lines.map((l) => ct(l.line));
    const unitCt = lines.map((l, i) => (Number.isFinite(Number(l.unit)) ? ct(Number(l.unit) * qty[i]) : lineCt[i]));
    const uvpCt = lines.map((l, i) => (Number(l.uvp) > 0 ? ct(Number(l.uvp) * qty[i]) : unitCt[i]));
    liste = uvpCt;
    aktion = uvpCt.map((u, i) => u - unitCt[i]);
    menge = unitCt.map((u, i) => u - lineCt[i]);
    set = lines.map((l) => Math.max(0, ct(l.setOff)));
    vorGutschein = lineCt.map((c, i) => c - set[i]);
  } else {
    // Altbestellung ohne Positionspreise: Warenwert (Rechnungsbetrag − Versand) nach Menge verteilt, ohne Rabatt-Aufschlüsselung
    vorGutschein = verteile(Math.max(0, entgeltCt - shCt), qty);
    liste = vorGutschein.slice(); aktion = vorGutschein.map(() => 0); menge = aktion.slice(); set = aktion.slice();
    hinweis = `${o.orderId}: ältere Bestellung ohne Positionspreise – Warenwert nach Stückzahl verteilt, Rabatte nicht aufgeschlüsselt`;
  }
  // Rabatt-Gutschein bzw. Empfehlungs-/Partnercode (kein Guthaben): nach dem Positionspreis nach Set-Rabatt
  const c = o.coupon && typeof o.coupon === 'object' ? o.coupon : null;
  const summeVor = vorGutschein.reduce((a, b) => a + b, 0);
  const rabattCt = preiseOk && c && !guthCt && c.guthaben !== true && ct(c.off) > 0 ? Math.min(ct(c.off), Math.max(0, summeVor)) : 0;
  const coupAnteil = verteile(rabattCt, vorGutschein);
  const partner = c?.empfehlung === true;
  const gutschein = coupAnteil.map((x) => (partner ? 0 : x)), empfehlung = coupAnteil.map((x) => (partner ? x : 0));
  const verkaufBr = vorGutschein.map((v, i) => v - coupAnteil[i]);
  if (preiseOk && verkaufBr.reduce((a, b) => a + b, 0) + shCt !== entgeltCt) {
    hinweis = `${o.orderId}: Positionen + Versand (${eur(verkaufBr.reduce((a, b) => a + b, 0) + shCt).toFixed(2)} €) weichen vom Rechnungsbetrag (${eur(entgeltCt).toFixed(2)} €) ab – gerechnet wird mit den Positionen`;
  }
  // Netto: Rechnungsbetrag netto wie ustAus(), verteilt auf Positionen und Versand; Rabatte je für sich netto
  let verkauf = verkaufBr, versandErloes = shCt;
  const net = (x) => nettoCt(x, satz);
  if (satz > 0) {
    const bruttoTeile = [...verkaufBr, shCt];
    const t = verteile(net(bruttoTeile.reduce((a, b) => a + Math.max(0, b), 0)), bruttoTeile);
    verkauf = t.slice(0, n); versandErloes = t[n];
  }
  const rA = aktion.map(net), rM = menge.map(net), rS = set.map(net), rG = gutschein.map(net), rE = empfehlung.map(net);
  // Gewicht für alles, was zur ganzen Bestellung gehört: Verkaufspreis (netto) der Position, ohne Umsatz nach Stückzahl
  const gewicht = verkauf.some((v) => v > 0) ? verkauf : qty;
  const erstattung = verteile(net(erstattetCt(o)), gewicht);
  const verpackung = verteile(k.verpackung, gewicht);
  const versandK = verteile(k.versand, gewicht);
  const versandE = verteile(versandErloes, gewicht);
  const zahlBetrag = Math.max(0, ct(o.total));   // per PayPal bzw. Überweisung gezahlt (ein Guthaben-Anteil kostet keine Gebühr)
  const zahlungCt = zahlBetrag <= 0 ? 0 : o.payment === 'paypal' ? Math.round((zahlBetrag * k.paypalProzentHundertstel) / 10000) + k.paypalFix : k.ueberweisung;
  const zahlung = verteile(zahlungCt, gewicht);
  // Provision je Position (order.provisionen[].zeile; ohne passende Position nach Gewicht verteilt)
  const provision = lines.map(() => 0);
  let provRest = 0;
  for (const p of Array.isArray(o.provisionen) ? o.provisionen : []) {
    if (!p || typeof p !== 'object') continue;
    const b = Math.max(0, ct(ctx.provisionVon(o, p)));
    if (Number.isInteger(p.zeile) && p.zeile >= 0 && p.zeile < n) provision[p.zeile] += b; else provRest += b;
  }
  if (provRest) verteile(provRest, gewicht).forEach((x, i) => { provision[i] += x; });
  const datum = berlinTag(o.createdAt);
  const zeilen = lines.map((l, i) => {
    const e = druckSchaetzung({ ...l, qty: qty[i] }, ctx.printing, ctx.normalHeight);
    const material = Math.round((e.grams * k.filamentKg) / 1000);
    const druck = Math.round((e.minutes * k.druckStunde) / 60);
    const gravur = hatGravur(l) ? qty[i] * k.gravurStueck : 0;
    const arbeit = qty[i] * k.arbeitStueck + gravur;
    const listeN = verkauf[i] + rA[i] + rM[i] + rS[i] + rG[i] + rE[i];
    const produktion = material + druck + arbeit;
    const sonstige = verpackung[i] + versandK[i] - versandE[i] + zahlung[i] + provision[i];
    return {
      orderId: o.orderId, datum, zeit: o.createdAt, pos: i + 1, code: typeof l.code === 'string' ? l.code : '', produkt: ctx.bezeichnung(l),
      menge: qty[i], zahlart: o.payment === 'paypal' ? 'paypal' : 'ueberweisung', ust: satz > 0, gutscheinCode: rabattCt > 0 ? String(c.code || '') : '',
      liste: listeN, aktion: rA[i], mengenrabatt: rM[i], set: rS[i], gutschein: rG[i], empfehlung: rE[i], verkauf: verkauf[i],
      material, druck, arbeit, gravur, produktion, verpackung: verpackung[i], versandkosten: versandK[i], versanderloes: versandE[i],
      zahlung: zahlung[i], provision: provision[i], sonstige, erstattung: erstattung[i], profit: verkauf[i] - produktion - sonstige - erstattung[i],
      gramm: Math.round(e.grams), minuten: Math.round(e.minutes),
    };
  });
  return { zeilen, ...(hinweis ? { hinweis } : {}) };
}

// ---------------------------------------------------------------------------
// Summen
// ---------------------------------------------------------------------------
const SUMMEN_FELDER = ['menge', 'liste', 'aktion', 'mengenrabatt', 'set', 'gutschein', 'empfehlung', 'verkauf', 'versanderloes', 'erstattung',
  'material', 'druck', 'arbeit', 'verpackung', 'versandkosten', 'zahlung', 'provision', 'profit'];
function summieren(zeilen) {
  const s = Object.fromEntries(SUMMEN_FELDER.map((f) => [f, 0]));
  const ids = new Set();
  for (const z of zeilen) { for (const f of SUMMEN_FELDER) s[f] += z[f]; ids.add(z.orderId); }
  s.bestellungen = ids.size;
  return s;
}
const marge = (gewinnCt, basisCt) => (basisCt > 0 ? Math.round((gewinnCt / basisCt) * 10000) / 10000 : null);
/** Summen (Cent) → Euro-Ansicht der P&L; fixCt = anteilige Fixkosten (nur Monat/Jahr/YTD/Zeitraum) */
function pnl(s, fixCt = null) {
  const rabatte = s.aktion + s.mengenrabatt + s.set + s.gutschein + s.empfehlung;
  const gesamt = s.verkauf + s.versanderloes, umsatz = gesamt - s.erstattung;
  const kosten = s.material + s.druck + s.arbeit + s.verpackung + s.versandkosten + s.zahlung + s.provision;
  const gewinn = umsatz - kosten;   // = Σ Profit der Positionen (gleiche Cent)
  return {
    bestellungen: s.bestellungen, stueck: s.menge, listenumsatz: eur(s.liste),
    rabatte: { aktion: eur(s.aktion), menge: eur(s.mengenrabatt), set: eur(s.set), gutschein: eur(s.gutschein), empfehlung: eur(s.empfehlung), summe: eur(rabatte) },
    warenumsatz: eur(s.verkauf), versanderloese: eur(s.versanderloes), gesamtumsatz: eur(gesamt), erstattungen: eur(s.erstattung), umsatz: eur(umsatz),
    material: eur(s.material), druck: eur(s.druck), arbeit: eur(s.arbeit), verpackung: eur(s.verpackung), versandkosten: eur(s.versandkosten),
    zahlung: eur(s.zahlung), provision: eur(s.provision), kosten: eur(kosten), gewinn: eur(gewinn), marge: marge(gewinn, umsatz),
    ...(fixCt !== null ? { fixkosten: eur(fixCt), ergebnis: eur(gewinn - fixCt) } : {}),
  };
}
/**
 * Fixkosten (Cent) für [von, bis]: je Kalendermonat fix × (Tage im Zeitraum ∩ [ab, heute]) ÷ Tage des Monats, je Monat gerundet —
 * ein abgelaufener Monat zählt voll, der laufende bis heute anteilig, nichts vor „ab“ und nichts nach heute.
 */
export function fixkostenCt(von, bis, { fixCt, ab, heute }) {
  if (!(fixCt > 0) || !ab) return 0;
  const a = von > ab ? von : ab, b = bis < heute ? bis : heute;
  if (a > b) return 0;
  let summe = 0;
  for (let m = `${a.slice(0, 7)}-01`; m <= b; m = tagPlus(`${m.slice(0, 7)}-${pad(tageImMonat(+m.slice(0, 4), +m.slice(5, 7)))}`, 1)) {
    const tage = tageImMonat(+m.slice(0, 4), +m.slice(5, 7));
    const mEnde = `${m.slice(0, 7)}-${pad(tage)}`;
    const x = a > m ? a : m, y = b < mEnde ? b : mEnde;
    const t = Math.round((utc(y) - utc(x)) / 864e5) + 1;
    summe += t >= tage ? fixCt : Math.round((fixCt * t) / tage);
  }
  return summe;
}

// ---------------------------------------------------------------------------
// Auswertung
// ---------------------------------------------------------------------------
/** Zeile (Cent) → Euro-Ansicht für Admin und CSV */
const zeileEuro = (z) => ({
  orderId: z.orderId, datum: z.datum, zeit: z.zeit, pos: z.pos, code: z.code, produkt: z.produkt, menge: z.menge, zahlart: z.zahlart, ust: z.ust,
  gutscheinCode: z.gutscheinCode, listenpreis: eur(z.liste),
  rabatte: { menge: eur(z.mengenrabatt), aktion: eur(z.aktion), set: eur(z.set), gutschein: eur(z.gutschein), empfehlung: eur(z.empfehlung),
    summe: eur(z.aktion + z.mengenrabatt + z.set + z.gutschein + z.empfehlung) },
  verkaufspreis: eur(z.verkauf), material: eur(z.material), druck: eur(z.druck), arbeit: eur(z.arbeit), gravur: eur(z.gravur), produktion: eur(z.produktion),
  verpackung: eur(z.verpackung), versandkosten: eur(z.versandkosten), versanderloes: eur(z.versanderloes), zahlung: eur(z.zahlung), provision: eur(z.provision),
  sonstige: eur(z.sonstige), erstattung: eur(z.erstattung), umsatz: eur(z.verkauf + z.versanderloes - z.erstattung), profit: eur(z.profit),
  // Marge wie in der P&L: Profit ÷ Umsatz der Position nach Erstattung (Verkaufspreis + Versanderlös − Erstattung) — Σ der Positionen
  // ergibt so genau die Marge der P&L (dort Gewinn ÷ Umsatz nach Erstattungen)
  marge: marge(z.profit, z.verkauf + z.versanderloes - z.erstattung), gramm: z.gramm, minuten: z.minuten,
});
/** Kostensätze in Cent (Rechengrundlage) */
function kostenCt(e) {
  return {
    filamentKg: ct(e.filamentKg), druckStunde: ct(e.druckStunde), arbeitStueck: ct(e.arbeitStueck), gravurStueck: ct(e.gravurStueck),
    verpackung: ct(e.verpackung), versand: ct(e.versand), paypalProzentHundertstel: ct(e.paypalProzent), paypalFix: ct(e.paypalFix),
    ueberweisung: ct(e.ueberweisung), fixkostenMonat: ct(e.fixkostenMonat),
  };
}

/**
 * Auswertung aller Bestellungen → {
 *   heute, zeitraum: { von, bis }, einstellungen, zeilen (Positionen im Zeitraum, neueste zuerst), summe (P&L des Zeitraums),
 *   perioden: { tag, woche, monat, jahr } (lückenlos im Zeitraum bis heute, neueste zuerst: { key, von, bis, label, kurz, teil?, …P&L }), gekuerzt,
 *   ytd: { von, bis, …P&L, vorjahr: { von, bis, …P&L } }, kpi: { heute, woche, monat, ytd } (unabhängig vom Zeitraum),
 *   offen: [{ orderId, datum, zeit, zahlart, umsatz, gewinn, tage }], offenSumme, ausgeschlossen: [{ orderId, datum, zeit, status, bezahlt, betrag }],
 *   nichtGezaehlt: { storniert, kasse }, hinweise }
 * opts: einstellungen (settings.finanzen), printing, normalHeight, jetzt, von/bis ('YYYY-MM-DD', einschließlich; ohne = alles bis heute),
 *   steuerVon(o) → { kleinunternehmer, satz } | null, kleinunternehmer (aktuelle Einstellung, wenn steuerVon nichts weiß),
 *   guthabenVon(o) → € Guthaben-Anteil, provisionVon(o, p) → € wirksame Provision, halteTage, bezeichnung(l) → Text
 */
export function finanzAuswertung(orders, opts = {}) {
  const einstellungen = einstellungenLaden(opts.einstellungen);
  const k = kostenCt(einstellungen);
  const heute = berlinTag(opts.jetzt || new Date());
  const ctx = {
    k, printing: opts.printing, normalHeight: opts.normalHeight, kleinunternehmer: opts.kleinunternehmer !== false,
    steuerVon: opts.steuerVon || ((o) => (o?.steuer && typeof o.steuer.kleinunternehmer === 'boolean' ? o.steuer : null)),
    guthabenVon: opts.guthabenVon || ((o) => (o?.coupon?.guthaben === true ? o.coupon.off : 0)),
    provisionVon: opts.provisionVon || ((o, p) => provisionStatus(o, p, { halteTage: opts.halteTage }).betrag),
    bezeichnung: opts.bezeichnung || kurzBezeichnung,
  };
  const alle = [], offen = [], ausgeschlossen = [], hinweise = [];
  const nichtGezaehlt = { storniert: 0, kasse: 0 };
  const von0 = datumOk(opts.von) ? opts.von : null, bis0 = datumOk(opts.bis) ? opts.bis : null;
  const imZeitraum = (d) => !!d && (!von0 || d >= von0) && (!bis0 || d <= bis0);
  let erste = null;   // erster Bestelltag einer gezählten Bestellung (Beginn der Fixkosten ohne eigenes Datum)
  for (const o of Array.isArray(orders) ? orders : []) {
    if (!o || typeof o !== 'object') continue;
    const art = bestellArt(o), datum = berlinTag(o.createdAt);
    if (!datum) { hinweise.push(`${o.orderId || '?'}: ohne gültiges Bestelldatum – nicht ausgewertet`); continue; }
    if (art === 'aus') {
      if (imZeitraum(datum)) ausgeschlossen.push({ orderId: o.orderId, datum, zeit: o.createdAt, status: o.status || 'neu', bezahlt: o.paymentStatus === 'bezahlt', betrag: eur(Math.max(0, ct(o.total)) + Math.max(0, ct(ctx.guthabenVon(o)))) });
      continue;
    }
    if (art === 'storniert' || art === 'kasse') { if (imZeitraum(datum)) nichtGezaehlt[art]++; continue; }
    const r = bestellungZeilen(o, ctx);
    if (r.hinweis && imZeitraum(datum)) hinweise.push(r.hinweis);
    if (art === 'offen') {
      if (!imZeitraum(datum)) continue;
      const s = pnl(summieren(r.zeilen));
      offen.push({ orderId: o.orderId, datum, zeit: o.createdAt, zahlart: o.payment === 'paypal' ? 'paypal' : 'ueberweisung', umsatz: s.umsatz, gewinn: s.gewinn,
        tage: Math.max(0, Math.round((utc(heute) - utc(datum)) / 864e5)) });
      continue;
    }
    if (!erste || datum < erste) erste = datum;
    alle.push(...r.zeilen);
  }
  alle.sort((a, b) => (Date.parse(b.zeit) || 0) - (Date.parse(a.zeit) || 0) || String(b.orderId).localeCompare(String(a.orderId)) || a.pos - b.pos);
  const fix = { fixCt: k.fixkostenMonat, ab: einstellungen.fixkostenAb || (erste ? `${erste.slice(0, 7)}-01` : ''), heute };
  const imBereich = (zs, a, b) => zs.filter((z) => z.datum >= a && z.datum <= b);
  // Zeitraum: ohne Angabe („Gesamt“) vom ersten Bestelltag (gezählt) bis heute — laufen Fixkosten schon früher („Fixkosten ab“ bzw. der
  // 1. des Monats der ersten Bestellung), ab dort: der erste Monat trägt so dieselben Fixkosten wie mit „Vorjahr“, „YTD“ und den Kennzahlen
  const zeilen = alle.filter((z) => imZeitraum(z.datum));
  const bis = bis0 || heute;
  const ersteImZeitraum = zeilen.length ? zeilen.reduce((m, z) => (z.datum < m ? z.datum : m), zeilen[0].datum) : heute;
  const von1 = von0 || (fix.fixCt > 0 && fix.ab && fix.ab < ersteImZeitraum ? fix.ab : ersteImZeitraum);
  const von = von1 > bis ? bis : von1;   // nur „bis“ vor der ersten Bestellung: leerer Zeitraum, nicht „heute–bis“
  const perioden = {}, gekuerzt = {};
  for (const art of PERIODEN_ARTEN) {
    const ende = bis < heute ? bis : heute;
    const { liste, gekuerzt: g } = von <= ende ? periodenListe(von, ende, art) : { liste: [], gekuerzt: false };
    gekuerzt[art] = g;
    perioden[art] = liste.map((p) => {
      // Zeitraum auf den Filter gekürzt; ohne eigenes „von“ (Gesamt) liegt vor „von“ nichts — der erste Zeitraum zählt dann ganz
      const a = von0 && von > p.von ? von : p.von, b = p.bis < bis ? p.bis : bis;
      const s = summieren(imBereich(zeilen, a, b));
      // teil: vom Filter angeschnitten (z. B. „Diese Woche“ als Monat, KW 53 im YTD ab 01.01.) — der laufende Zeitraum bis heute nicht
      const teil = a > p.von || (b < p.bis && b < heute);
      return { ...p, ...(teil ? { teil: { von: a, bis: b } } : {}), ...pnl(s, art === 'monat' || art === 'jahr' ? fixkostenCt(a, b, fix) : null) };
    });
  }
  const bereich = (a, b) => pnl(summieren(imBereich(alle, a, b)), fixkostenCt(a, b, fix));
  const jahr = +heute.slice(0, 4);
  const vjBis = `${jahr - 1}-${heute.slice(5, 7)}-${pad(Math.min(+heute.slice(8, 10), tageImMonat(jahr - 1, +heute.slice(5, 7))))}`;
  const ytd = { von: `${jahr}-01-01`, bis: heute, ...bereich(`${jahr}-01-01`, heute), vorjahr: { von: `${jahr - 1}-01-01`, bis: vjBis, ...bereich(`${jahr - 1}-01-01`, vjBis) } };
  const kpi = {
    heute: { label: 'Heute', von: heute, bis: heute, ...pnl(summieren(imBereich(alle, heute, heute))) },
    woche: { label: 'Diese Woche', von: wochenStart(heute), bis: heute, ...pnl(summieren(imBereich(alle, wochenStart(heute), heute))) },
    monat: { label: 'Dieser Monat', von: `${heute.slice(0, 7)}-01`, bis: heute, ...bereich(`${heute.slice(0, 7)}-01`, heute) },
    ytd: { label: `YTD ${jahr}`, ...ytd },
  };
  if (zeilen.some((z) => z.ust)) hinweise.unshift('Bestellungen mit Umsatzsteuer sind netto gerechnet (Rechnungsbetrag ohne USt, wie auf der Rechnung).');
  return {
    heute, zeitraum: { von, bis }, einstellungen, standard: FINANZ_STANDARD,
    zeilen: zeilen.map(zeileEuro), summe: pnl(summieren(zeilen), fixkostenCt(von, bis, fix)), perioden, gekuerzt, ytd, kpi,
    offen: offen.sort((a, b) => String(b.zeit).localeCompare(String(a.zeit))),
    offenSumme: { umsatz: eur(offen.reduce((s, x) => s + ct(x.umsatz), 0)), gewinn: eur(offen.reduce((s, x) => s + ct(x.gewinn), 0)) },
    ausgeschlossen: ausgeschlossen.sort((a, b) => String(b.zeit).localeCompare(String(a.zeit))),
    nichtGezaehlt, fixkostenAb: fix.ab, hinweise: [...new Set(hinweise)].slice(0, 50),
  };
}

// ---------------------------------------------------------------------------
// CSV (Admin → „⬇ CSV“): Semikolon, Dezimalkomma, UTF-8 mit BOM — wie die Bestell-CSV
// ---------------------------------------------------------------------------
/** Textzelle: Formel-Injection (Excel/Calc) abwehren — beginnt sie mit = + - @ Tab/CR, kommt ein Hochkomma davor (OWASP) */
export const csvText = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};
/** Zahlzelle (vom Shop berechnet, nie Eingabe): Dezimalkomma, ohne Anführungszeichen — Tabellen erkennen sie als Zahl (auch negativ) */
const csvZahl = (v, stellen = 2) => (Number.isFinite(v) ? v.toFixed(stellen).replace('.', ',') : '');
// „Sonstige Kosten“ = Verpackung + Versandkosten − Versanderlös + Zahlungsgebühr + Provision; „Umsatz nach Erstattung“ = Verkaufspreis +
// Versanderlös − Erstattung; Profit = Verkaufspreis − Produktionskosten − Sonstige Kosten − Erstattung; Marge % = Profit ÷ Umsatz nach Erstattung
export const CSV_KOPF = ['Bestelldatum', 'Bestellung', 'Position', 'Design-Code', 'Produkt', 'Menge', 'Zahlart', 'Listenpreis', 'Mengenrabatt', 'Aktion',
  'Set-Rabatt', 'Gutschein', 'Empfehlungscode', 'Rabatte gesamt', 'Gutschein-Code', 'Verkaufspreis', 'Material', 'Druck', 'Arbeit', 'Produktionskosten',
  'Verpackung', 'Versandkosten', 'Versanderlös', 'Zahlungsgebühr', 'Provision', 'Sonstige Kosten', 'Erstattung', 'Umsatz nach Erstattung', 'Profit', 'Marge %',
  'Filament g', 'Druckzeit min', 'Netto (USt herausgerechnet)'];
/** Positionszeilen (Euro-Ansicht aus finanzAuswertung) → CSV-Text mit BOM */
export function finanzenCsv(zeilen) {
  const zeit = (iso) => { const t = new Date(iso); return Number.isFinite(t.getTime()) ? FMT_ZEIT.format(t).replace(',', '') : ''; };
  const rows = [CSV_KOPF.join(';')];
  for (const z of Array.isArray(zeilen) ? zeilen : []) {
    rows.push([
      csvText(zeit(z.zeit)), csvText(z.orderId), String(z.pos), csvText(z.code), csvText(z.produkt), String(z.menge), csvText(z.zahlart === 'paypal' ? 'PayPal' : 'Überweisung'),
      csvZahl(z.listenpreis), csvZahl(z.rabatte.menge), csvZahl(z.rabatte.aktion), csvZahl(z.rabatte.set), csvZahl(z.rabatte.gutschein), csvZahl(z.rabatte.empfehlung),
      csvZahl(z.rabatte.summe), csvText(z.gutscheinCode), csvZahl(z.verkaufspreis), csvZahl(z.material), csvZahl(z.druck), csvZahl(z.arbeit), csvZahl(z.produktion),
      csvZahl(z.verpackung), csvZahl(z.versandkosten), csvZahl(z.versanderloes), csvZahl(z.zahlung), csvZahl(z.provision), csvZahl(z.sonstige), csvZahl(z.erstattung),
      csvZahl(z.umsatz), csvZahl(z.profit), z.marge === null ? '' : csvZahl(z.marge * 100, 1), String(z.gramm), String(z.minuten), csvText(z.ust ? 'ja' : 'nein'),
    ].join(';'));
  }
  return '\ufeff' + rows.join('\n');
}
