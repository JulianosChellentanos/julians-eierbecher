#!/usr/bin/env node
// test-finanzen.mjs — Financial Deep Dive (Admin → 📈): Rechnung in lib/finanzen.js und gemeinsame Druck-Schätzung (ohne Server), danach
// die Routen gegen eine eigene, frische Shop-Instanz (Mail und PayPal aus — es geht nichts hinaus) und die Admin-Oberfläche (Quelltext).
//
//   node tools/test-finanzen.mjs
//
// Geprüft: Zerlegung je Position (Listenpreis, Aktion, Mengenrabatt, Set-Rabatt, Gutschein, Empfehlungscode, Verkaufspreis) mit
// Verteilung nach dem größten Rest, Guthaben als Zahlung, Kosten (Material, Druck, Arbeit, Gravur, Verpackung, Versand, PayPal/Überweisung,
// Provision je Position), Erstattung, Netto bei Umsatzsteuer, welche Bestellungen zählen (bezahlt, offen, storniert, nie abgeschlossen,
// „nicht in der Auswertung“), Tagesgrenzen in deutscher Zeit samt Sommerzeit, ISO-Wochen über Neujahr, YTD und Vorjahr, Fixkosten anteilig,
// Abgleich Positionen = Zeiträume auf den Cent (auch mit Zufallsbestellungen), Kostensätze (strenge Prüfung), CSV; Server: Rollen (ohne
// Anmeldung 401, Admin 403, Inhaber 200), Zeitraum, echte Bestellungen (Set + Gutschein + Mengenrabatt, Aktion, Erstattung, Storno, offen,
// Umsatzsteuer), Schalter „nicht in der Auswertung“, Kostensätze speichern (400/409/200), CSV. Nachbesserung nach der Gegenprüfung:
// Fixkosten bei „Gesamt“ wie bei „Vorjahr“/„YTD“ (erster Monat voll), eine Marge für Positionen, P&L und CSV, Kostensätze nicht in
// /api/admin/data (Mitarbeiter), angeschnittene Zeiträume („nur …“), Meldung ohne Tausenderpunkt mit Feld, Steuerstatus älterer Rechnungen
// einmal je Serverlauf, PayPal-Standard 2,99 % + 0,39 €, Testbestellungen auch in der Übersicht nicht im Umsatz. Exit 0 = alles bestanden.
import { spawn } from 'node:child_process';
import net from 'node:net';
import { mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as F from '../lib/finanzen.js';
import { druckSchaetzung, DRUCK_STANDARD } from '../public/js/druck-schaetzung.js';
import { lampenGewicht, lampenDruckMinuten } from '../public/js/lampen-produkt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, 'tmp-tests', `test-finanzen-${process.pid}`);
const DATA = path.join(TMP, 'data'), ORDERS = path.join(TMP, 'orders');
const ADMIN = 'test-finanzen-admin';
let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ''); }
};
const lies = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const ct = (v) => Math.round((Number(v) || 0) * 100);
const r2 = (v) => Math.round(v * 100) / 100;
const SCHIRM = { form: 'kegel', d: 220, h: 160, oberflaeche: 'glatt', farbe: 'elfenbein' };

// ---------------------------------------------------------------------------
console.log('1) Druck-Schätzung: eine Rechnung für Druckwarteschlange und Finanzen');
{
  // bisherige Rechnung aus public/js/admin/admin.js estimate() (vor dem Umzug) — die Warteschlange zeigt dieselben Zahlen
  const alt = (l, printing, normalHeight) => {
    const pr = printing || { minutesEgg: 75, minutesVase: 210, gramsEgg: 22, gramsVase: 110 };
    const h0 = normalHeight?.[l.product] || (l.product === 'vase' ? 150 : 58);
    const h = +l.config?.height || h0, w = +l.config?.width || 1;
    const k = Math.pow(h / h0, 1.5) * w * w;
    const isV = l.product === 'vase';
    let min = (isV ? pr.minutesVase : pr.minutesEgg) * k, g = (isV ? pr.gramsVase : pr.gramsEgg) * k;
    if (l.saucer && !isV) { min += pr.minutesEgg * 0.35; g += pr.gramsEgg * 0.4; }
    return { minutes: min * (l.qty || 1), grams: g * (l.qty || 1) };
  };
  const NH = { eierbecher: 58, vase: 150 }, PR = { minutesEgg: 80, minutesVase: 190, gramsEgg: 25, gramsVase: 120 };
  const faelle = [{ product: 'vase', qty: 1, config: { height: 150 } }, { product: 'vase', qty: 3, config: { height: 210, width: 1.2 } }, { product: 'vase', qty: 2, config: {} },
    { product: 'eierbecher', qty: 4, saucer: true, config: { height: 70, width: 0.9 } }, { product: 'eierbecher', qty: 1, config: { height: 58 } }, { product: 'vase', config: { height: 95, width: 0.8 } }];
  check(faelle.every((l) => JSON.stringify(druckSchaetzung(l, PR, NH)) === JSON.stringify(alt(l, PR, NH)) && JSON.stringify(druckSchaetzung(l, { ...DRUCK_STANDARD }, NH)) === JSON.stringify(alt(l, null, NH))),
    'gleiche Minuten und Gramm wie die bisherige Schätzung der Druckwarteschlange (Größe, Breite, Untersetzer, Menge)');
  // Lampenschirme: Gewicht und Druckzeit aus der Schirm-Konfiguration (lampen-produkt.js), nicht aus den Vasen-Schätzwerten
  const SL = { product: 'lampe', qty: 3, config: SCHIRM }, dL = druckSchaetzung(SL, PR, NH);
  check(dL.grams === lampenGewicht(SCHIRM) * 3 && dL.minutes === lampenDruckMinuten(SCHIRM) * 3 && dL.grams > 0 && JSON.stringify(dL) === JSON.stringify(druckSchaetzung(SL, { ...PR, gramsVase: 999, minutesVase: 999 }, NH)),
    'Lampenschirm: Gramm und Minuten aus der Konfiguration, unabhängig von den Schätzwerten für Vasen und Eierbecher', dL);
  const aj = lies('public/js/admin/admin.js'), ah = lies('public/admin.html');
  check(/const estimate = \(l\) => window\.druckSchaetzung\(l, DATA\.settings\.printing, DATA\.normalHeight\);/.test(aj) && !/Math\.pow\(h \/ h0, 1\.5\)/.test(aj),
    'admin.js: estimate() ruft die gemeinsame Schätzung (keine eigene Formel mehr)');
  const iMod = ah.indexOf("import { druckSchaetzung } from '/js/druck-schaetzung.js'; window.druckSchaetzung = druckSchaetzung;"), iAdmin = ah.indexOf('<script src="/js/admin/admin.js">');
  check(iMod > 0 && iMod < iAdmin && /<script type="module">import \{ druckSchaetzung \}/.test(ah), 'admin.html: Modul vor admin.js (läuft vor DOMContentLoaded, also vor dem ersten Anzeigen)');
  check(/import \{ druckSchaetzung \} from '\.\.\/public\/js\/druck-schaetzung\.js';/.test(lies('lib/finanzen.js')) && /public\/js\/druck-schaetzung\.js/.test(lies('deploy/prod-update.sh')),
    'lib/finanzen.js nutzt dieselbe Datei; das Update-Skript prüft ihre Syntax mit');
}

// ---------------------------------------------------------------------------
console.log('\n2) Verteilung nach dem größten Rest');
{
  check(JSON.stringify(F.verteile(1189, [6350, 2295, 3240])) === '[635,230,324]', '11,89 € nach 63,50/22,95/32,40: 6,35 / 2,30 / 2,24+1 Rest an den größten Rest', F.verteile(1189, [6350, 2295, 3240]));
  check(JSON.stringify(F.verteile(100, [1, 1, 1])) === '[34,33,33]' && JSON.stringify(F.verteile(2, [0, 0])) === '[1,1]' && JSON.stringify(F.verteile(-5, [1, 1])) === '[-3,-2]',
    'Gleichstand → frühere Position; alle Gewichte 0 → gleichmäßig; negative Summe');
  let ok = true;
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 2000 && ok; i++) {
    const g = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => Math.floor(rnd() * 10000));
    const s = Math.floor(rnd() * 50000);
    const v = F.verteile(s, g);
    const W = g.reduce((a, b) => a + b, 0);
    ok = v.reduce((a, b) => a + b, 0) === s && v.every((x) => Number.isInteger(x) && x >= 0) && (W === 0 || v.every((x, k) => Math.abs(x - (s * g[k]) / W) < 1));
  }
  check(ok, '2000 Zufallsfälle: Summe exakt, ganze Cent, jeder Anteil < 1 Cent vom genauen Wert');
}

// ---------------------------------------------------------------------------
console.log('\n3) Datum: deutsche Zeit, Sommerzeit, ISO-Wochen, Zeiträume');
{
  const b = F.berlinTag;
  check(b('2026-03-28T23:30:00Z') === '2026-03-29' && b('2026-03-29T00:30:00Z') === '2026-03-29' && b('2026-03-29T21:30:00Z') === '2026-03-29' && b('2026-03-29T22:30:00Z') === '2026-03-30',
    'Sommerzeit-Beginn (29.03.2026): 23:30 UTC am Vortag = 00:30 MEZ; ab dann UTC+2 (22:30 UTC = 00:30 MESZ des Folgetags)');
  check(b('2026-10-24T22:30:00Z') === '2026-10-25' && b('2026-10-25T22:30:00Z') === '2026-10-25' && b('2026-10-25T23:30:00Z') === '2026-10-26',
    'Sommerzeit-Ende (25.10.2026): vorher UTC+2, danach UTC+1');
  check(b('2026-12-31T22:59:59Z') === '2026-12-31' && b('2026-12-31T23:00:00Z') === '2027-01-01' && b('kaputt') === null, 'Silvester: 23:00 UTC ist schon Neujahr; ungültige Zeit → null');
  const w = (d) => { const x = F.isoWoche(d); return `${x.jahr}-W${x.woche}`; };
  check(w('2026-12-31') === '2026-W53' && w('2027-01-01') === '2026-W53' && w('2027-01-03') === '2026-W53' && w('2027-01-04') === '2027-W1'
    && w('2025-12-29') === '2026-W1' && w('2024-12-30') === '2025-W1' && w('2021-01-03') === '2020-W53' && w('2026-06-15') === '2026-W25',
  'ISO-Wochen über Neujahr: Woche gehört zum Jahr ihres Donnerstags (KW 53/2026 bis So 03.01.2027, 29.12.2025 = KW 1/2026)');
  const p = F.periodeVon('2027-01-01', 'woche');
  check(p.key === '2026-W53' && p.von === '2026-12-28' && p.bis === '2027-01-03' && p.label === 'KW 53/2026 (28.12.–03.01.)', 'Wochenzeitraum über Neujahr', p);
  const m = F.periodeVon('2028-02-10', 'monat');
  check(m.key === '2028-02' && m.bis === '2028-02-29' && m.label === 'Februar 2028' && F.periodeVon('2026-12-02', 'tag').label === 'Mi, 02.12.2026', 'Monat mit Schalttag, Tagesbezeichnung', m);
  const zv = (n) => JSON.stringify(F.zeitraumVorgabe(n, '2027-01-01'));
  check(zv('woche') === '{"von":"2026-12-28","bis":"2027-01-01"}' && zv('monat') === '{"von":"2027-01-01","bis":"2027-01-01"}' && zv('ytd') === '{"von":"2027-01-01","bis":"2027-01-01"}'
    && zv('vorjahr') === '{"von":"2026-01-01","bis":"2026-12-31"}' && zv('gesamt') === '{"von":"","bis":""}' && F.zeitraumVorgabe('quatsch', '2027-01-01') === null, 'Vorgaben des Filters (Woche ab Montag, auch über Neujahr)');
  const fx = (von, bis, ab, heute = '2026-12-02') => F.fixkostenCt(von, bis, { fixCt: 3000, ab, heute });
  check(fx('2026-01-01', '2026-12-02', '2026-01-01') === 11 * 3000 + Math.round(3000 * 2 / 31) && fx('2026-01-01', '2026-12-31', '2026-09-15') === 1600 + 3000 + 3000 + 194
    && fx('2026-11-01', '2026-11-30', '2026-01-01') === 3000 && fx('2026-11-10', '2026-11-19', '2026-01-01') === 1000 && fx('2027-01-01', '2027-01-31', '2026-01-01') === 0 && fx('2026-01-01', '2026-03-31', '') === 0,
  'Fixkosten: volle Monate voll, angebrochene nach Tagen, nichts vor „ab“, nichts nach heute, ohne Beginn nichts');
}

// ---------------------------------------------------------------------------
console.log('\n4) Positionen: Rabatte, Kosten, Erstattung, Umsatzsteuer');
const KOSTEN = { filamentKg: 25, druckStunde: 0.3, arbeitStueck: 1, gravurStueck: 2, verpackung: 1.5, versand: 5.49, paypalProzent: 2.49, paypalFix: 0.35, ueberweisung: 0.1, fixkostenMonat: 30, fixkostenAb: '' };
const VASE = (height = 150, extra = {}) => ({ product: 'vase', preset: 'flasche', pattern: 'rippen', height, width: 1, ...extra });
/** Bestellung wie aus der Kasse: total = Σ line − Σ setOff − Gutschein + Versand (Guthaben: total = … − Guthaben) */
function bestellung(id, createdAt, lines, { coupon = null, shipping = 0, ...rest } = {}) {
  const sub = r2(lines.reduce((s, l) => s + l.line, 0)), set = r2(lines.reduce((s, l) => s + (l.setOff || 0), 0));
  return { orderId: id, createdAt, status: 'bezahlt', paymentStatus: 'bezahlt', payment: 'vorkasse', invoiceNo: `RE-${id}`, lines, subtotal: sub, coupon, shipping,
    total: r2(sub - set - (coupon?.off || 0) + shipping), steuer: { kleinunternehmer: true, satz: 19 }, ...rest };
}
const JETZT = '2026-12-02T15:00:00Z';
const opts = (o = {}) => ({ einstellungen: KOSTEN, printing: DRUCK_STANDARD, normalHeight: { eierbecher: 58, vase: 150 }, jetzt: JETZT, ...o });
const zeileVon = (a, id, pos) => a.zeilen.find((z) => z.orderId === id && z.pos === pos);
const PERIODEN_OHNE_TEIL = (a) => F.PERIODEN_ARTEN.every((art) => a.perioden[art].every((p) => !p.teil));
{
  // A: Mengenrabatt (3 Stück −15 %, mit Gravur), Aktion (−15 %) + Set-Rabatt, Mengenrabatt + Set-Rabatt; Gutschein 10 % am Warenwert; PayPal; Provision auf Position 3
  const A = bestellung('FS-261201-AAAAAA', '2026-12-01T10:00:00Z', [
    { product: 'vase', qty: 3, config: VASE(150, { text: 'Oma' }), code: 'K7P3QX', uvp: 24.9, unit: 24.9, off: 15, line: 63.5, parts: { gravur: 3 } },
    { product: 'vase', qty: 1, config: VASE(150), code: 'AB34F6', uvp: 30, unit: 25.5, off: 0, line: 25.5, setOff: 2.55, aktionProzent: 15 },
    { product: 'vase', qty: 2, config: VASE(120), code: 'ZZ99XY', uvp: 20, unit: 20, off: 10, line: 36, setOff: 3.6 },
  ], { coupon: { code: 'P10', type: 'percent', value: 10, off: 11.89 }, payment: 'paypal', provisionen: [{ zeile: 2, userId: 'u1', art: 'galerie', prozent: 10, basis: 25, betrag: 2.5, halteTage: 30 }] });
  // B: Empfehlungs-/Partnercode (coupon.empfehlung) + Versand, Überweisung
  const B = bestellung('FS-261201-BBBBBB', '2026-12-01T11:00:00Z', [{ product: 'vase', qty: 1, config: VASE(), code: 'K7P3QX', uvp: 24.9, unit: 24.9, off: 0, line: 24.9 }],
    { coupon: { code: 'MIA10', type: 'percent', value: 10, off: 2.49, empfehlung: true }, shipping: 4.9 });
  // C: Umsatzsteuer (Regelbesteuerung), Aktion, Versand, Erstattung 11,90 € brutto
  const C = bestellung('FS-261201-CCCCCC', '2026-12-01T12:00:00Z', [{ product: 'vase', qty: 1, config: VASE(), code: 'ST3UER', uvp: 35, unit: 29.75, off: 0, line: 29.75, aktionProzent: 15 }],
    { shipping: 4.9, steuer: { kleinunternehmer: false, satz: 19 }, reklamation: { status: 'erledigt', art: 'ueberweisung', betrag: 11.9 } });
  // D: Guthaben (Gutschrift-Code, Zahlungsmittel) — kein Rabatt, Rechnungsbetrag zählt voll; PayPal-Gebühr nur auf den gezahlten Rest
  const D = bestellung('FS-261201-DDDDDD', '2026-12-01T13:00:00Z', [{ product: 'vase', qty: 1, config: VASE(), uvp: 24.9, unit: 24.9, off: 0, line: 24.9 }],
    { coupon: { code: 'GH-AAAA-BBBB', type: 'fixed', value: 20, off: 20, guthaben: true }, shipping: 4.9, payment: 'paypal' });
  // E–I: offen, storniert, Kasse nie abgeschlossen, Testbestellung, Altbestellung ohne Positionspreise
  const E = bestellung('FS-261201-EEEEEE', '2026-12-01T14:00:00Z', [{ product: 'vase', qty: 1, config: VASE(), uvp: 24.9, unit: 24.9, off: 0, line: 24.9 }], { paymentStatus: 'offen', status: 'neu', shipping: 4.9 });
  const Fo = bestellung('FS-261201-FFFFFF', '2026-12-01T14:10:00Z', [{ product: 'vase', qty: 1, config: VASE(), uvp: 24.9, unit: 24.9, off: 0, line: 24.9 }], { status: 'storniert' });
  const G = bestellung('FS-261201-AAAAA1', '2026-12-01T14:20:00Z', [{ product: 'vase', qty: 1, config: VASE(), uvp: 24.9, unit: 24.9, off: 0, line: 24.9 }], { invoiceNo: null, status: 'neu', paymentStatus: 'offen' });
  const H = bestellung('FS-261201-AAAAA2', '2026-12-01T14:30:00Z', [{ product: 'vase', qty: 1, config: VASE(), uvp: 24.9, unit: 24.9, off: 0, line: 24.9 }], { finanzenAus: true });
  const I = { orderId: 'OV-250101-ABCD', createdAt: '2026-11-20T10:00:00Z', status: 'abgeschlossen', paymentStatus: 'bezahlt', payment: 'vorkasse', invoiceNo: 'RE-1', total: 50, shipping: 0,
    lines: [{ product: 'vase', qty: 1, config: VASE() }, { product: 'vase', qty: 1, config: VASE() }] };
  const a = F.finanzAuswertung([A, B, C, D, E, Fo, G, H, I], opts());
  const a1 = zeileVon(a, A.orderId, 1), a2 = zeileVon(a, A.orderId, 2), a3 = zeileVon(a, A.orderId, 3);
  check(a1.listenpreis === 74.7 && a1.rabatte.menge === 11.2 && a1.rabatte.aktion === 0 && a1.rabatte.set === 0 && a1.rabatte.gutschein === 6.35 && a1.verkaufspreis === 57.15 && a1.gutscheinCode === 'P10',
    'Position 1: Listenpreis 74,70, Mengenrabatt 11,20, Gutschein-Anteil 6,35 → Verkaufspreis 57,15', a1);
  check(a2.listenpreis === 30 && a2.rabatte.aktion === 4.5 && a2.rabatte.set === 2.55 && a2.rabatte.gutschein === 2.3 && a2.verkaufspreis === 20.65 && a3.rabatte.menge === 4 && a3.rabatte.set === 3.6 && a3.rabatte.gutschein === 3.24 && a3.verkaufspreis === 29.16,
    'Position 2: Aktion 4,50 + Set 2,55 + Gutschein 2,30; Position 3: Mengenrabatt 4,00 + Set 3,60 + Gutschein 3,24 (Rest-Cent an den größten Rest)', [a2, a3]);
  check(r2(a1.verkaufspreis + a2.verkaufspreis + a3.verkaufspreis) === A.total && [a1, a2, a3].every((z) => r2(z.listenpreis - z.rabatte.summe) === z.verkaufspreis),
    'Σ Verkaufspreise = Rechnungsbetrag (versandfrei); je Position Listenpreis − Rabatte = Verkaufspreis');
  // Kosten: 110 g/210 min je 150-mm-Vase, 120 mm: × (0,8)^1,5; Filament 25 €/kg, Druck 0,30 €/h, Arbeit 1 €/Stück, Gravur 2 €/Stück mit Gravur
  check(a1.material === 8.25 && a1.druck === 3.15 && a1.arbeit === 9 && a1.gravur === 6 && a1.produktion === 20.4 && a2.material === 2.75 && a2.druck === 1.05 && a2.arbeit === 1
    && a3.material === 3.94 && a3.druck === 1.5 && a3.gramm === 157 && a3.minuten === 301, 'Produktionskosten: Material = g × €/kg, Druck = min × €/h, Arbeit je Stück + Gravur-Aufwand', [a1, a3]);
  const sum = (zs, f) => r2(zs.reduce((s, z) => s + f(z), 0));
  const za = [a1, a2, a3];
  check(sum(za, (z) => z.zahlung) === r2(Math.round(10696 * 249 / 10000) / 100 + 0.35) && sum(za, (z) => z.verpackung) === 1.5 && sum(za, (z) => z.versandkosten) === 5.49 && sum(za, (z) => z.versanderloes) === 0
    && JSON.stringify(za.map((z) => z.verpackung)) === '[0.8,0.29,0.41]', 'je Bestellung: PayPal 2,49 % + 0,35 € auf 106,96 €, Verpackung und Versand nach Verkaufspreis verteilt', za.map((z) => [z.verpackung, z.zahlung]));
  check(za.every((z) => z.umsatz === r2(z.verkaufspreis + z.versanderloes - z.erstattung) && z.marge === Math.round((ct(z.profit) / ct(z.umsatz)) * 10000) / 10000),
    'Marge je Position = Profit ÷ Umsatz nach Erstattung (Verkaufspreis + Versanderlös − Erstattung) — dieselbe Definition wie die P&L', za.map((z) => [z.umsatz, z.marge]));
  check(a3.provision === 2.5 && a1.provision === 0 && za.every((z) => r2(z.verkaufspreis - z.produktion - z.sonstige - z.erstattung) === z.profit)
    && za.every((z) => z.sonstige === r2(z.verpackung + z.versandkosten - z.versanderloes + z.zahlung + z.provision)), 'Provision an ihrer Position; Profit = Verkaufspreis − Produktion − sonstige − Erstattung');
  const b1 = zeileVon(a, B.orderId, 1);
  check(b1.rabatte.empfehlung === 2.49 && b1.rabatte.gutschein === 0 && b1.verkaufspreis === 22.41 && b1.versanderloes === 4.9 && b1.zahlung === 0.1, 'Partnercode als „Empfehlungscode“, nicht als Gutschein; Versanderlös; Überweisung 0,10 €', b1);
  const c1 = zeileVon(a, C.orderId, 1);
  check(c1.ust === true && c1.verkaufspreis === 25 && c1.versanderloes === 4.12 && c1.rabatte.aktion === 4.41 && c1.listenpreis === 29.41 && c1.erstattung === 10,
    'Umsatzsteuer: Netto des Rechnungsbetrags 34,65 € → 29,12 € (wie ustAus), verteilt 25,00 + 4,12; Aktion netto 4,41; Erstattung 11,90 € → 10,00 € netto', c1);
  const d1 = zeileVon(a, D.orderId, 1);
  check(d1.verkaufspreis === 24.9 && d1.rabatte.summe === 0 && d1.versanderloes === 4.9 && d1.zahlung === r2(Math.round(980 * 249 / 10000) / 100 + 0.35),
    'Guthaben: kein Rabatt, Rechnungsbetrag 29,80 € zählt voll; PayPal-Gebühr nur auf die gezahlten 9,80 €', d1);
  check(!a.zeilen.some((z) => [E, Fo, G, H].some((o) => o.orderId === z.orderId)) && a.offen.length === 1 && a.offen[0].orderId === E.orderId && a.offen[0].umsatz === 29.8
    && a.ausgeschlossen.length === 1 && a.ausgeschlossen[0].orderId === H.orderId && a.nichtGezaehlt.storniert === 1 && a.nichtGezaehlt.kasse === 1,
  'gezählt nur bezahlt + Rechnung + nicht storniert; offen eigene Liste (mit möglichem Umsatz), Testbestellung ausgenommen, Storno und nie abgeschlossene Kasse gezählt', [a.offen, a.ausgeschlossen, a.nichtGezaehlt]);
  const i1 = zeileVon(a, I.orderId, 1), i2 = zeileVon(a, I.orderId, 2);
  check(i1.verkaufspreis === 25 && i2.verkaufspreis === 25 && i1.rabatte.summe === 0 && a.hinweise.some((h) => h.includes('ohne Positionspreise')), 'Altbestellung ohne Positionspreise: nach Stückzahl verteilt, mit Hinweis');
  check(F.bestellArt({ invoiceNo: 'x', paymentStatus: 'bezahlt', status: 'versendet', storno: { nr: 'GS-1' } }) === 'storniert' && F.bestellArt({ invoiceNo: 'x', paymentStatus: 'bezahlt', status: 'abgeschlossen' }) === 'gezaehlt',
    'Stornorechnung zählt als storniert; abgeschlossen + bezahlt zählt');
  const p = a.summe;
  const margeSumme = a.zeilen.reduce((s, z) => s + ct(z.profit), 0) / a.zeilen.reduce((s, z) => s + ct(z.umsatz), 0);
  check(Math.round(margeSumme * 10000) / 10000 === p.marge && a.zeilen.reduce((s, z) => s + ct(z.umsatz), 0) === ct(p.umsatz) && c1.marge === Math.round((ct(c1.profit) / ct(c1.umsatz)) * 10000) / 10000,
    'Σ Profit ÷ Σ Umsatz der Positionen = Marge der P&L (Fußzeile der Tabelle = P&L, auch mit Versanderlös und Erstattung)', [margeSumme, p.marge]);
  check(ct(p.gewinn) === a.zeilen.reduce((s, z) => s + ct(z.profit), 0) && ct(p.umsatz) === ct(p.gesamtumsatz) - ct(p.erstattungen)
    && ct(p.gewinn) === ct(p.umsatz) - ct(p.kosten) && ct(p.warenumsatz) === ct(p.listenumsatz) - ct(p.rabatte.summe) && p.bestellungen === 5,
  'P&L: Gewinn = Σ Profit = Umsatz nach Erstattungen − Kosten; Warenumsatz = Listenumsatz − Rabatte', p);
  check(p.rabatte.set === 6.15 && p.rabatte.gutschein === 11.89 && p.rabatte.empfehlung === 2.49 && p.rabatte.aktion === r2(4.5 + 4.41) && p.provision === 2.5, 'Rabatt-Aufschlüsselung im Zeitraum (Set, Gutschein, Empfehlungscode, Aktion), Provision');
  // Kostensätze 0 → Gewinn = Umsatz; Provision über provisionVon (z. B. entfallen) = 0
  const n = F.finanzAuswertung([A, B, C, D], opts({ einstellungen: Object.fromEntries(Object.keys(KOSTEN).map((k) => [k, k === 'fixkostenAb' ? '' : 0])), provisionVon: () => 0 }));
  check(n.summe.gewinn === n.summe.umsatz && n.summe.kosten === 0, 'alle Kostensätze 0, Provision entfallen → Gewinn = Umsatz nach Erstattungen');
  // Standard-Provision: provisionStatus — storniert entfällt, Teilgutschrift mindert
  const st = F.finanzAuswertung([{ ...A, reklamation: { status: 'erledigt', art: 'gutschein', betrag: r2(A.total / 2) } }], opts());
  check(zeileVon(st, A.orderId, 3).provision === 1.25, 'Provision wirksam wie im Empfehlungsprogramm (Teilgutschrift über den halben Preis → halbe Provision)', zeileVon(st, A.orderId, 3));
}

// ---------------------------------------------------------------------------
console.log('\n5) Zeiträume, KPI und Abgleich auf den Cent');
{
  const o = (id, at, line, extra = {}) => bestellung(id, at, [{ product: 'vase', qty: 1, config: VASE(), uvp: line, unit: line, off: 0, line }], { shipping: 4.9, ...extra });
  const L = [o('FS-261231-000001', '2026-12-31T22:30:00Z', 30), o('FS-261231-000002', '2026-12-31T23:30:00Z', 40), o('FS-270104-000003', '2027-01-04T08:00:00Z', 50),
    o('FS-260330-000004', '2026-03-29T22:30:00Z', 25), o('FS-260329-000005', '2026-03-29T21:30:00Z', 26), o('FS-260105-000006', '2026-01-05T10:00:00Z', 27)];
  const a = F.finanzAuswertung(L, opts({ jetzt: '2027-01-05T10:00:00Z' }));
  const tag = (id) => a.zeilen.find((z) => z.orderId === id)?.datum;
  check(tag('FS-261231-000001') === '2026-12-31' && tag('FS-261231-000002') === '2027-01-01' && tag('FS-260330-000004') === '2026-03-30' && tag('FS-260329-000005') === '2026-03-29',
    'Bestelldatum in deutscher Zeit (Silvester 23:30 vs. Neujahr 00:30, Sommerzeit-Beginn)');
  const wo = a.perioden.woche.find((p) => p.key === '2026-W53'), mo = (k) => a.perioden.monat.find((p) => p.key === k), ja = (k) => a.perioden.jahr.find((p) => p.key === k);
  check(wo && wo.bestellungen === 2 && wo.von === '2026-12-28' && wo.bis === '2027-01-03' && mo('2026-12').bestellungen === 1 && mo('2027-01').bestellungen === 2 && ja('2026').bestellungen === 4 && ja('2027').bestellungen === 2,
    'KW 53/2026 umfasst Silvester und Neujahr; Monat und Jahr trennen sie', [wo?.bestellungen, mo('2026-12')?.bestellungen]);
  check(a.kpi.ytd.von === '2027-01-01' && a.kpi.ytd.bestellungen === 2 && a.kpi.woche.von === '2027-01-04' && a.kpi.woche.bestellungen === 1 && a.kpi.heute.bestellungen === 0
    && a.ytd.vorjahr.von === '2026-01-01' && a.ytd.vorjahr.bis === '2026-01-05' && a.ytd.vorjahr.bestellungen === 1, 'YTD 2027, Woche ab Montag 04.01., Vorjahr bis zum gleichen Tag (05.01.2026)', a.kpi);
  check(a.perioden.tag.length === 370 && a.perioden.tag[0].key === '2027-01-05' && a.perioden.tag.at(-1).key === '2026-01-01' && a.perioden.monat.length === 13 && a.zeitraum.von === '2026-01-01',
    'lückenlose Tage/Monate bis heute (neueste zuerst) — mit Fixkosten ab dem 1. des Monats der ersten Bestellung', [a.perioden.tag.length, a.zeitraum]);
  const a0 = F.finanzAuswertung(L, opts({ jetzt: '2027-01-05T10:00:00Z', einstellungen: { ...KOSTEN, fixkostenMonat: 0 } }));
  check(a0.perioden.tag.length === 366 && a0.perioden.tag.at(-1).key === '2026-01-05' && a0.zeitraum.von === '2026-01-05', 'ohne Fixkosten: vom ersten Bestelltag an', a0.zeitraum);
  // Abgleich mit Zufallsbestellungen über zwei Jahre (Rabatte aller Art, Umsatzsteuer, Guthaben, Erstattung, PayPal, Provision, Altbestand)
  let seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = (l) => l[Math.floor(rnd() * l.length)];
  const viele = [];
  for (let i = 0; i < 300; i++) {
    const n = 1 + Math.floor(rnd() * 4);
    const lines = Array.from({ length: n }, () => {
      const qty = 1 + Math.floor(rnd() * 4), uvp = r2(15 + rnd() * 30), akt = rnd() < 0.2 ? 0.15 : 0, unit = r2(uvp * (1 - akt)), off = qty >= 3 ? 15 : qty === 2 ? 10 : 0;
      const line = r2(unit * qty * (1 - off / 100));
      return { product: 'vase', qty, config: VASE(100 + Math.floor(rnd() * 120), { width: pick([0.8, 1, 1.2]), text: rnd() < 0.3 ? 'Hallo' : '' }), code: rnd() < 0.8 ? `C${i}X${n}` : null,
        uvp, unit, off, line, setOff: rnd() < 0.2 ? r2(line * 0.1) : 0, parts: { gravur: rnd() < 0.3 ? 3 : 0 } };
    });
    const warenwert = r2(lines.reduce((s, l) => s + l.line - l.setOff, 0));
    const art = rnd();
    const coupon = art < 0.15 ? { code: 'P10', type: 'percent', value: 10, off: r2(warenwert * 0.1) } : art < 0.25 ? { code: 'MIA10', type: 'percent', value: 10, off: r2(warenwert * 0.1), empfehlung: true }
      : art < 0.3 ? { code: 'GH-X', type: 'fixed', value: 10, off: Math.min(10, warenwert), guthaben: true } : null;
    const shipping = warenwert >= 39 ? 0 : 4.9;
    const at = new Date(Date.parse('2025-01-01T00:00:00Z') + rnd() * 730 * 864e5).toISOString();
    const ob = bestellung(`FS-R${String(i).padStart(5, '0')}`, at, lines, { coupon, shipping, payment: rnd() < 0.5 ? 'paypal' : 'vorkasse',
      steuer: { kleinunternehmer: rnd() < 0.6, satz: 19 }, paymentStatus: rnd() < 0.9 ? 'bezahlt' : 'offen',
      ...(rnd() < 0.1 ? { reklamation: { status: 'erledigt', art: pick(['ueberweisung', 'gutschein', 'nachdruck']), betrag: r2(warenwert * 0.3) } } : {}),
      ...(rnd() < 0.2 ? { provisionen: [{ zeile: Math.floor(rnd() * (n + 1)), userId: 'u', betrag: r2(warenwert * 0.05) }] } : {}),
      ...(rnd() < 0.05 ? { status: 'storniert' } : {}) });
    if (coupon?.guthaben) ob.total = r2(warenwert + shipping - coupon.off);
    viele.push(ob);
  }
  const felder = (p) => [p.bestellungen, p.stueck, ...[p.listenumsatz, p.rabatte.aktion, p.rabatte.menge, p.rabatte.set, p.rabatte.gutschein, p.rabatte.empfehlung, p.warenumsatz, p.versanderloese,
    p.erstattungen, p.material, p.druck, p.arbeit, p.verpackung, p.versandkosten, p.zahlung, p.provision, p.gewinn].map(ct)];
  let ok = true, wo2 = '';
  for (const [von, bis] of [['', ''], ['2025-03-15', '2026-02-10'], ['2026-03-29', '2026-03-29'], ['2025-12-29', '2026-01-04']]) {
    const r = F.finanzAuswertung(viele, opts({ jetzt: '2026-12-31T12:00:00Z', von, bis }));
    const zs = felder(r.summe);
    const zeilenSumme = [new Set(r.zeilen.map((z) => z.orderId)).size, r.zeilen.reduce((s, z) => s + z.menge, 0), ...['listenpreis'].map((f) => r.zeilen.reduce((s, z) => s + ct(z[f]), 0)),
      ...['aktion', 'menge', 'set', 'gutschein', 'empfehlung'].map((f) => r.zeilen.reduce((s, z) => s + ct(z.rabatte[f]), 0)),
      ...['verkaufspreis', 'versanderloes', 'erstattung', 'material', 'druck', 'arbeit', 'verpackung', 'versandkosten', 'zahlung', 'provision', 'profit'].map((f) => r.zeilen.reduce((s, z) => s + ct(z[f]), 0))];
    if (JSON.stringify(zs) !== JSON.stringify(zeilenSumme)) { ok = false; wo2 = `Positionen ${von}–${bis}`; }
    if (!von && !(r.gekuerzt.tag && !r.gekuerzt.woche && !r.gekuerzt.monat && !r.gekuerzt.jahr && r.perioden.tag.length === F.PERIODEN_MAX.tag)) { ok = false; wo2 = 'gekürzt'; }
    for (const art of F.PERIODEN_ARTEN) {
      if (r.gekuerzt[art]) continue;   // zwei Jahre in Tagen: nur die neuesten 400 Tage (die Oberfläche sagt es; die Spalte „Zeitraum“ zählt alle)
      const ps = r.perioden[art].map(felder).reduce((acc, f) => acc.map((x, k) => x + (k === 0 ? 0 : f[k])), zs.map(() => 0));
      ps[0] = zs[0];   // Bestellungen zählen je Zeitraum einzeln (eine Bestellung liegt immer in genau einem Zeitraum: gleiche Summe)
      const bestellungen = r.perioden[art].reduce((s, p) => s + p.bestellungen, 0);
      if (JSON.stringify(ps) !== JSON.stringify(zs) || bestellungen !== r.summe.bestellungen) { ok = false; wo2 = `${art} ${von}–${bis}: ${JSON.stringify(ps)} ≠ ${JSON.stringify(zs)} (${bestellungen})`; }
      if ((art === 'monat' || art === 'jahr') && r.perioden[art].reduce((s, p) => s + ct(p.fixkosten), 0) !== ct(r.summe.fixkosten)) { ok = false; wo2 = `Fixkosten ${art} ${von}–${bis}`; }
    }
    for (const z of r.zeilen) {
      if (ct(z.listenpreis) - ct(z.rabatte.summe) !== ct(z.verkaufspreis) || ct(z.profit) !== ct(z.verkaufspreis) - ct(z.produktion) - ct(z.sonstige) - ct(z.erstattung)) { ok = false; wo2 = `Zeile ${z.orderId}`; }
      if (ct(z.umsatz) !== ct(z.verkaufspreis) + ct(z.versanderloes) - ct(z.erstattung)) { ok = false; wo2 = `Umsatz ${z.orderId}`; }
    }
    // eine Marge: Σ Profit ÷ Σ Umsatz der Positionen (Fußzeile, CSV) = Marge der P&L
    const uS = r.zeilen.reduce((s, z) => s + ct(z.umsatz), 0);
    if (uS !== ct(r.summe.umsatz) || (uS > 0 && Math.round((r.zeilen.reduce((s, z) => s + ct(z.profit), 0) / uS) * 10000) / 10000 !== r.summe.marge)) { ok = false; wo2 = `Marge ${von}–${bis}`; }
  }
  check(ok, '300 Zufallsbestellungen, vier Zeiträume: Σ Positionen = P&L = Σ Tage = Σ Wochen = Σ Monate = Σ Jahre (jedes Feld, ganze Cent), Fixkosten Σ Monate = Zeitraum, Marge der Positionen = P&L; zwei Jahre in Tagen: als gekürzt gemeldet', wo2);
  const r = F.finanzAuswertung(viele, opts({ jetzt: '2026-12-31T12:00:00Z' }));
  const ku = viele.filter((x) => F.bestellArt(x) === 'gezaehlt' && x.steuer.kleinunternehmer);
  check(ku.every((x) => { const zs = r.zeilen.filter((z) => z.orderId === x.orderId); return ct(x.total) + (x.coupon?.guthaben ? ct(x.coupon.off) : 0) === zs.reduce((s, z) => s + ct(z.verkaufspreis) + ct(z.versanderloes), 0); }),
    'Kleinunternehmer: je Bestellung Σ Verkaufspreise + Versanderlöse = Rechnungsbetrag (Guthaben als Zahlung)');
  const ust = viele.filter((x) => F.bestellArt(x) === 'gezaehlt' && !x.steuer.kleinunternehmer);
  check(ust.every((x) => { const zs = r.zeilen.filter((z) => z.orderId === x.orderId); const e = ct(x.total) + (x.coupon?.guthaben ? ct(x.coupon.off) : 0); return Math.round(e / 1.19) === zs.reduce((s, z) => s + ct(z.verkaufspreis) + ct(z.versanderloes), 0); }),
    'Umsatzsteuer: je Bestellung Σ netto = Netto des Rechnungsbetrags wie auf der Rechnung (auf den Cent)');
}

// ---------------------------------------------------------------------------
console.log('\n5b) Fixkosten bei „Gesamt“ wie bei „Vorjahr“ und „YTD“; angeschnittene Zeiträume');
{
  // Gegenprüfung: Fixkosten 300 €/Monat, „Fixkosten ab“ leer, erste bezahlte Bestellung am 02.12.2025 — „Gesamt“ zählte den Dezember 2025
  // nur ab dem 02.12. (290,32 €), „Vorjahr“ voll (300 €)
  const o = (id, at, line) => bestellung(id, at, [{ product: 'vase', qty: 1, config: VASE(), uvp: line, unit: line, off: 0, line }], { shipping: 4.9 });
  const L = [o('FS-251202-000001', '2025-12-02T10:00:00Z', 30), o('FS-260310-000002', '2026-03-10T10:00:00Z', 40), o('FS-261130-000003', '2026-11-30T10:00:00Z', 25),
    o('FS-261202-000004', '2026-12-02T09:00:00Z', 35)];
  const K = { ...KOSTEN, fixkostenMonat: 300 };
  const mit = (o2) => F.finanzAuswertung(L, opts({ einstellungen: K, ...o2 }));
  const g = mit({}), vj = mit({ von: '2025-01-01', bis: '2025-12-31' }), ytd = mit({ von: '2026-01-01', bis: '2026-12-02' });
  const mon = (a, k) => a.perioden.monat.find((p) => p.key === k);
  check(g.fixkostenAb === '2025-12-01' && g.zeitraum.von === '2025-12-01' && mon(g, '2025-12').fixkosten === 300 && mon(vj, '2025-12').fixkosten === 300
    && g.perioden.jahr.find((p) => p.key === '2025').fixkosten === 300, '„Gesamt“: Dezember 2025 mit vollen 300 € Fixkosten wie bei „Vorjahr“ (Zeitraum ab 01.12.2025)', [g.zeitraum, mon(g, '2025-12')?.fixkosten]);
  check(ct(g.summe.fixkosten) === ct(vj.summe.fixkosten) + ct(ytd.summe.fixkosten) && ct(g.summe.ergebnis) === ct(vj.summe.ergebnis) + ct(ytd.summe.ergebnis)
    && g.perioden.monat.reduce((s, p) => s + ct(p.fixkosten), 0) === ct(g.summe.fixkosten) && ct(ytd.summe.fixkosten) === ct(ytd.kpi.ytd.fixkosten),
  'Fixkosten „Gesamt“ = „Vorjahr“ + „YTD“ (und = Σ Monate, = Kennzahl YTD); Ergebnis nach Fixkosten ebenso', [g.summe.fixkosten, vj.summe.fixkosten, ytd.summe.fixkosten]);
  const ab = F.finanzAuswertung(L, opts({ einstellungen: { ...K, fixkostenAb: '2025-10-15' } }));
  const abVj = F.finanzAuswertung(L, opts({ einstellungen: { ...K, fixkostenAb: '2025-10-15' }, von: '2025-01-01', bis: '2025-12-31' }));
  check(ab.zeitraum.von === '2025-10-15' && mon(ab, '2025-10').fixkosten === r2(Math.round(30000 * 17 / 31) / 100) && mon(ab, '2025-10').fixkosten === mon(abVj, '2025-10').fixkosten
    && ct(ab.summe.fixkosten) === ct(abVj.summe.fixkosten) + ct(F.finanzAuswertung(L, opts({ einstellungen: { ...K, fixkostenAb: '2025-10-15' }, von: '2026-01-01', bis: '2026-12-02' })).summe.fixkosten),
  '„Fixkosten ab“ vor der ersten Bestellung: „Gesamt“ beginnt dort (Oktober anteilig wie bei „Vorjahr“)', [ab.zeitraum, mon(ab, '2025-10')]);
  check(PERIODEN_OHNE_TEIL(g) && PERIODEN_OHNE_TEIL(ab), '„Gesamt“: kein Zeitraum als angeschnitten markiert (vor dem Beginn liegt nichts)');
  // angeschnitten: „Diese Woche“ (30.11.–02.12.) als Monat → November nur 30.11.; der laufende Dezember (bis heute) ist nicht „angeschnitten“
  const w = mit({ von: '2026-11-30', bis: '2026-12-02' });
  check(JSON.stringify(mon(w, '2026-11').teil) === '{"von":"2026-11-30","bis":"2026-11-30"}' && mon(w, '2026-11').label === 'November 2026' && mon(w, '2026-11').bestellungen === 1
    && !mon(w, '2026-12').teil && mon(w, '2026-11').fixkosten === 10, 'Filter „Diese Woche“ als Monat: „November 2026“ mit teil 30.11.–30.11. (1 Bestellung, 10 € Fixkosten); Dezember bis heute ohne', [mon(w, '2026-11'), mon(w, '2026-12')?.teil]);
  const y27 = F.finanzAuswertung([o('FS-270102-000001', '2027-01-02T10:00:00Z', 30)], opts({ jetzt: '2027-01-05T10:00:00Z', von: '2027-01-01', bis: '2027-01-05' }));
  const kw53 = y27.perioden.woche.find((p) => p.key === '2026-W53');
  check(kw53 && JSON.stringify(kw53.teil) === '{"von":"2027-01-01","bis":"2027-01-03"}' && kw53.label === 'KW 53/2026 (28.12.–03.01.)' && !y27.perioden.woche.find((p) => p.key === '2027-W01').teil,
    'YTD 2027 in Wochen: KW 53/2026 nur 01.–03.01. (teil), KW 1/2027 läuft bis heute', kw53);
  const v25 = mit({ von: '2025-01-01', bis: '2025-12-31' }).perioden.woche.find((p) => p.key === '2026-W01');
  check(v25 && JSON.stringify(v25.teil) === '{"von":"2025-12-29","bis":"2025-12-31"}', 'Vorjahr 2025 in Wochen: KW 1/2026 nur 29.–31.12.2025 (teil)', v25);
  const fj = lies('public/js/admin/finanzen.js'), ah = lies('public/admin.html');
  check(/const finTeil = \(p\) => \(p\?\.teil \? `nur \$\{finZr\(p\.teil\.von, p\.teil\.bis\)\}` : ''\);/.test(fj) && /sub: finTeil\(p\) \|\|/.test(fj) && /label: p\.teil \? `\$\{p\.label\} – \$\{finTeil\(p\)\}` : p\.label/.test(fj)
    && /\.fin-pnl th small\.fin-teil/.test(ah), 'Admin: Spaltenkopf „nur …“ (hervorgehoben) und Tooltip/Bezeichnung des Diagramms mit dem gezählten Teil');
}

// ---------------------------------------------------------------------------
console.log('\n6) Kostensätze: strenge Prüfung');
{
  const alt = F.einstellungenLaden(null);
  check(JSON.stringify({ ...alt, gespeichertAt: undefined, gespeichertVon: undefined }) === JSON.stringify({ ...F.FINANZ_STANDARD, gespeichertAt: undefined, gespeichertVon: undefined }) && alt.gespeichertAt === null,
    'ohne gespeicherte Sätze: Standard-Schätzwerte (Filament 25 €/kg, Druck 0,30 €/h, Verpackung 1,50 €, Versand 5,49 €, PayPal 2,99 % + 0,39 €), noch nicht gespeichert');
  check(F.FINANZ_STANDARD.paypalProzent === 2.99 && F.FINANZ_STANDARD.paypalFix === 0.39, 'PayPal-Standard wie die Händler-Preisliste von PayPal Deutschland: 2,99 % + 0,39 € (vorsichtig gerechnet)');
  check(F.einstellungenLaden({ filamentKg: -3, druckStunde: 'x', verpackung: 2, fixkostenAb: '2026-02-30' }).filamentKg === 25 && F.einstellungenLaden({ verpackung: 2 }).verpackung === 2
    && F.einstellungenLaden({ fixkostenAb: '2026-02-30' }).fixkostenAb === '', 'beim Laden: kaputte Werte → Standard');
  const neu = F.einstellungenAus({ filamentKg: '22,5', druckStunde: '0.45', arbeitStueck: 2, fixkostenMonat: '19,99', fixkostenAb: '2026-09-01' }, alt, { jetzt: '2026-12-02T10:00:00.000Z', von: 'Julian' });
  check(neu.filamentKg === 22.5 && neu.druckStunde === 0.45 && neu.arbeitStueck === 2 && neu.fixkostenMonat === 19.99 && neu.fixkostenAb === '2026-09-01' && neu.versand === 5.49
    && neu.gespeichertAt === '2026-12-02T10:00:00.000Z' && neu.gespeichertVon === 'Julian', 'gültig: „22,5“, „0.45“, Zahlen; fehlende Felder bleiben; gespeichert am/von');
  const fehler = (patch) => { try { F.einstellungenAus(patch, alt); return null; } catch (e) { return e.httpCode === 400 ? e.message : `kein 400: ${e.message}`; } };
  const feldVon = (patch) => { try { F.einstellungenAus(patch, alt); return null; } catch (e) { return e.feld; } };
  check(fehler({ filamentKg: '1.000' }) === 'Filament: „1.000“ bitte ohne Tausenderpunkt eintragen (z. B. 1000) – € je kg von 0 bis 1000, höchstens zwei Nachkommastellen.'
    && fehler({ fixkostenMonat: '1.200' }) === 'Fixkosten: „1.200“ bitte ohne Tausenderpunkt eintragen (z. B. 1200) – € je Monat von 0 bis 100000, höchstens zwei Nachkommastellen.'
    && fehler({ fixkostenMonat: '1.200,50' })?.includes('(z. B. 1200,50)')
    && fehler({ fixkostenMonat: 'abc' }) === 'Fixkosten: € je Monat von 0 bis 100000 – Zahl ohne Tausenderpunkt mit höchstens zwei Nachkommastellen (z. B. 1200 oder 1200,50; 0 = keine Kosten).'
    && !/\d\.\d{3}/.test(fehler({ fixkostenMonat: 100001 }) || '') && fehler({ filamentKg: '0.300' })?.startsWith('Filament: € je kg von 0 bis 1000 – Zahl ohne Tausenderpunkt'),
  'Tausenderpunkt: Meldung sagt „ohne Tausenderpunkt“ (mit Beispiel) und schreibt die Obergrenze selbst ohne Punkt („100000“)', [fehler({ filamentKg: '1.000' }), fehler({ fixkostenMonat: 'abc' })]);
  check(feldVon({ fixkostenMonat: '1.200' }) === 'fixkostenMonat' && feldVon({ versand: -1 }) === 'versand' && feldVon({ fixkostenAb: '2026-02-30' }) === 'fixkostenAb' && feldVon({ quatsch: 1 }) === undefined,
    'Fehler nennen das Feld (der Admin markiert es)');
  check(/^Filament:/.test(fehler({ filamentKg: 1001 }) || '')
    && /^Druck \(Strom \+ Verschleiß\):/.test(fehler({ druckStunde: -1 }) || '') && /^Versandkosten:/.test(fehler({ versand: '' }) || '') && /^PayPal-Gebühr:/.test(fehler({ paypalProzent: 2.499 }) || '')
    && /^Arbeit:/.test(fehler({ arbeitStueck: true }) || '') && /^Verpackung:/.test(fehler({ verpackung: 'abc' }) || '') && /^Fixkosten:/.test(fehler({ fixkostenMonat: null }) || ''),
  'ungültig → 400 mit deutscher Meldung: Tausenderpunkt, über der Grenze, negativ, leer, drei Nachkommastellen, kein Betrag');
  check(fehler({ quatsch: 1 }) === 'Kostensätze: unbekanntes Feld „quatsch“' && fehler([]) === 'Kostensätze: ungültiges Format' && /^Fixkosten ab:/.test(fehler({ fixkostenAb: '2026-02-30' }) || '')
    && fehler({ fixkostenAb: '' }) === null && fehler({ fixkostenAb: null }) === null, 'unbekanntes Feld, falsches Format, ungültiges Datum → 400; leeres Datum erlaubt');
}

// ---------------------------------------------------------------------------
console.log('\n7) CSV');
{
  const a = F.finanzAuswertung([bestellung('FS-261201-CSV001', '2026-12-01T10:00:00Z', [{ product: 'vase', qty: 1, config: VASE(), code: '=HYPER', uvp: 2, unit: 2, off: 0, line: 2 }], { shipping: 0 })], opts());
  const csv = F.finanzenCsv(a.zeilen);
  const [kopf, zeile] = csv.slice(1).split('\n');
  check(csv.startsWith('\ufeff') && kopf === F.CSV_KOPF.join(';') && kopf.startsWith('Bestelldatum;Bestellung;Position;Design-Code;Produkt;Menge') && kopf.includes('Mengenrabatt;Aktion;Set-Rabatt;Gutschein;Empfehlungscode')
    && kopf.includes(';Erstattung;Umsatz nach Erstattung;Profit;Marge %;'), 'UTF-8 mit BOM, Semikolon, Kopf mit Rabatt-Aufschlüsselung und „Umsatz nach Erstattung“ (Grundlage der Marge)');
  {
    // Marge % der CSV = Profit ÷ Umsatz nach Erstattung (wie die P&L) — Bestellung mit Versanderlös und Erstattung
    const b = F.finanzAuswertung([bestellung('FS-261201-CSV002', '2026-12-01T10:00:00Z', [{ product: 'vase', qty: 1, config: VASE(), code: 'MARGE1', uvp: 30, unit: 30, off: 0, line: 30 }],
      { shipping: 4.9, reklamation: { status: 'erledigt', art: 'ueberweisung', betrag: 5 } })], opts());
    const k = F.CSV_KOPF, z = F.finanzenCsv(b.zeilen).slice(1).split('\n')[1].split(';');
    const zahl = (name) => Number(z[k.indexOf(name)].replace(',', '.'));
    check(zahl('Umsatz nach Erstattung') === 29.9 && zahl('Marge %') === Math.round((zahl('Profit') / 29.9) * 1000) / 10 && zahl('Marge %') === Math.round(b.summe.marge * 1000) / 10,
      'CSV: Umsatz nach Erstattung 30 + 4,90 − 5 = 29,90; Marge % = Profit ÷ Umsatz nach Erstattung = Marge der P&L', z);
  }
  check(zeile.startsWith('"01.12.2026 11:00";"FS-261201-CSV001";1;"\'=HYPER";') && /;-?\d+,\d\d;/.test(zeile) && zeile.includes(';-') && !zeile.includes("'-"),
    'Datum in deutscher Zeit, Formel-Schutz für Text („\'=HYPER“), Zahlen mit Dezimalkomma — auch negative ohne Hochkomma', zeile);
}

// ---------------------------------------------------------------------------
console.log('\n8) Admin-Oberfläche und Server (Quelltext)');
{
  const aj = lies('public/js/admin/admin.js'), fj = lies('public/js/admin/finanzen.js'), ah = lies('public/admin.html'), sj = lies('server.js');
  check(/\['orders', '📦', 'Bestellungen'\],\s*\['finanzen', '📈', 'Financial Deep Dive', 'inhaber'\]/.test(aj), 'NAV: „📈 Financial Deep Dive“ direkt nach „Bestellungen“, nur Inhaber');
  check(/<section id="pane-finanzen" class="pane" hidden>/.test(ah) && ah.indexOf('<script src="/js/admin/finanzen.js">') > ah.indexOf('<script src="/js/admin/admin.js">')
    && /Produktionskosten sind Schätzungen aus deinen Kostensätzen/.test(ah) && /Gewinn vor Steuern/.test(ah), 'admin.html: Bereich mit ehrlichen Angaben, finanzen.js nach admin.js');
  check(/\/\^\\\/api\\\/admin\\\/finanzen\(\\\.csv\|\\\/\.\*\)\?\$\//.test(sj) && /if \(!isInhaber\(req\)\) return send\(res, 403, NUR_INHABER_FEHLER\);/.test(sj), 'server.js: Routen in NUR_INHABER, in der Route noch einmal geprüft');
  check(/esc\(z\.code\)/.test(fj) && /esc\(z\.produkt\)/.test(fj) && /esc\(shortId\(z\.orderId\)\)/.test(fj) && /esc\(h\)/.test(fj) && /textContent = d\.label/.test(fj) && !/innerHTML = [^;]*\$\{z\.(code|produkt|orderId)\}/.test(fj),
    'finanzen.js: Texte aus Bestellungen nur maskiert (esc), Tooltip über textContent');
  check(/\.fin-kpis \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/.test(ah) && /#pane-finanzen \.chip, #pane-finanzen button:not\(\.fin-sort\):not\(\.link\), #pane-finanzen input, #pane-finanzen select \{ min-height: 44px; \}/.test(ah)
    && /<div class="tbl-wrap"><table class="fin fin-pnl">/.test(fj), 'Handy: Kennzahlen untereinander, Bedienelemente ≥ 44 px, Tabellen scrollen in ihrer Karte');
  check(/finDrawerHTML\(o\)/.test(aj) && /data-fin-aus-order/.test(fj), 'Bestell-Drawer: Schalter „nicht in der Auswertung“');
  // Nachbesserung: eine Marge, Erklärungen sichtbar (Touch), feste erste Spalte, Versand-Detail, Feld-Fehler, keine Kostensätze in DATA
  check(/if \(s\.key === 'marge'\) \{ const u = summe\(\(z\) => z\.umsatz\); return `<td class="num">\$\{finPct\(u > 0 \? summe\(\(z\) => z\.profit\) \/ u : null\)\}<\/td>`; \}/.test(fj)
    && /key: 'umsatz', label: 'Umsatz nach Erstattung'/.test(fj) && !/Profit ÷ Verkaufspreis/.test(fj), 'Positions-Tabelle: Fußzeile „Marge“ = Σ Profit ÷ Σ Umsatz nach Erstattung (wie P&L), Spalte „Umsatz nach Erstattung“ unter „Alle Spalten“');
  const pnlBlock = fj.slice(fj.indexOf('const FIN_PNL = ['), fj.indexOf('/** Erklärungen als aufklappbare Liste'));
  const pnlZeilen = pnlBlock.split('\n').filter((l) => /^\s*\{ l: '/.test(l));
  check(pnlZeilen.length === 26 && pnlZeilen.every((l) => /, t: '[^']{8,}'/.test(l)) && /\$\{finErklaert\('Alle Posten erklärt', zeilen\)\}/.test(fj) && /finErklaert\('Alle Spalten erklärt'/.test(fj)
    && /<p class="fin-lesen"><b>So liest du die P&amp;L:<\/b> Listenumsatz − Rabatte = <b>Warenumsatz<\/b>/.test(fj) && /<small>Umsatz nach Erstattungen<\/small>/.test(fj)
    && /#pane-finanzen summary \{ min-height: 44px; padding-block: 12px; \}/.test(ah), 'Erklärungen auch ohne Hover: jede P&L-Zeile erklärt, „So liest du die P&L“ sichtbar, „Alle Posten/Spalten erklärt“ zum Aufklappen (44 px), Kennzahl „Umsatz nach Erstattungen“', pnlZeilen.length);
  check(/\.fin-zeilen th:first-child, \.fin-zeilen td:first-child \{ position: sticky; left: 0;/.test(ah) && /\.fin-zeilen tfoot td:first-child \{ background: #f6f0e6; \}/.test(ah),
    'Positions-Tabelle: erste Spalte (Datum, Bestellnummer) bleibt beim Wischen stehen');
  check(/\['Versand', z\.versandkosten\]\]\), \.\.\.\(z\.versanderloes \? \[`− Erlös \$\{finBetrag\(z\.versanderloes\)\}`\] : \[\]\)/.test(fj) && /kopfSub: 'Versand nach Erlös'/.test(fj)
    && !/\['Versand', z\.versandkosten - z\.versanderloes\]/.test(fj), 'Sonstige Kosten: Detail „Versand 5,49“ + „− Erlös 4,90“ statt „Versand 0,59“, Kopf „Versand nach Erlös“');
  check(/const feld = r\.feld \? document\.getElementById\(`fin-k-\$\{r\.feld\}`\) : null;/.test(fj) && /feld\.classList\.add\('fin-fehler'\)/.test(fj) && /input\.fin-fehler \{ border-color: var\(--red\)/.test(ah),
    'Kostensätze: ungültiges Feld rot markiert, Cursor darin');
  check(!/DATA\.settings\.finanzen/.test(fj) && !/DATA\.settings\.finanzen/.test(aj), 'finanzen.js/admin.js: keine Kostensätze in DATA.settings (kommen nur aus /api/admin/finanzen)');
  check(/const umsatzBezahlt = \(o\) => !!o\.invoiceNo && o\.paymentStatus === 'bezahlt' && st\(o\) !== 'storniert' && o\.finanzenAus !== true;/.test(aj)
    && /const offen = orders\.filter\(\(o\) => o\.invoiceNo && o\.paymentStatus !== 'bezahlt' && o\.finanzenAus !== true\);/.test(aj) && /istInhaber\(\) \? `<small class="kpi-note">brutto · <button class="link" onclick="show\('finanzen'\)">/.test(aj),
  'Übersicht: Testbestellungen („nicht in der Auswertung“) zählen wie im Financial Deep Dive nicht zum Umsatz; „brutto“ und Weg zu netto & Gewinn (Inhaber)');
  check(/2,99 % \+ 0,39 €/.test(fj) && /Aktivitäten → Zahlung öffnen → „Gebühr“/.test(fj), 'Kostensätze: PayPal-Hinweis nennt Standard und wo die echte Gebühr steht');
}

// ---------------------------------------------------------------------------
// Teil 2: eigene Shop-Instanz
// ---------------------------------------------------------------------------
let base = '', child = null, ipNr = 0;
async function req(method, pfad, body, headers = {}) {
  ipNr++;
  const h = { 'x-forwarded-for': `10.${(ipNr >> 8) & 255}.${ipNr & 255}.1`, ...headers };
  let data;
  if (Buffer.isBuffer(body)) { data = body; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(base + pfad, { method, headers: h, body: data });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, json, text, headers: r.headers };
}
const admin = (method, pfad, body) => req(method, pfad, body, { 'x-admin-key': ADMIN });
const als = (key, method, pfad, body) => req(method, pfad, body, { 'x-admin-key': key });
const setze = (patch) => admin('POST', '/api/admin/settings', patch);
const quote = async (items, couponCode = null) => (await req('POST', '/api/quote', { items, couponCode })).json;
const liesOrder = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const schreibOrder = (o) => writeFileSync(path.join(ORDERS, o.orderId, 'order.json'), JSON.stringify(o, null, 2));
const stl = () => { const b = Buffer.alloc(134); b.writeUInt32LE(1, 80); return b; };
const KUNDE = { name: 'Erika Mustermann', email: 'kunde@example.test', street: 'Teststraße 12', zip: '12345', city: 'Teststadt', note: '' };
const VCFG = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3,
  text: '', textSize: 7, textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein' };
const V = (qty = 1, cfg = {}) => ({ product: 'vase', qty, saucer: false, color: cfg.color || 'elfenbein', colorName: 'Elfenbein', code: null, config: { ...VCFG, ...cfg } });
async function bestelle(items, couponCode = null) {
  const q = await quote(items, couponCode);
  const co = await req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'vorkasse', couponCode, beschaffenheit: true, beschaffenheitLampe: true, mitSchluessel: true, kasseStand: 3, expectedTotal: q.total });
  if (!co.json?.ok) throw new Error(`Kasse: ${co.text}`);
  const { orderId, accessKey } = co.json;
  for (let i = 0; i < items.length; i++) if (items[i].product !== 'lampe') await req('PUT', `/api/order/${orderId}/stl/${i}`, stl(), { 'x-order-key': accessKey });
  const c = await req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey });
  if (!c.json?.ok) throw new Error(`Abschluss: ${c.text}`);
  return orderId;
}
const bezahlt = (id) => admin('POST', '/api/admin/order-update', { orderId: id, status: 'bezahlt', paymentStatus: 'bezahlt', notify: false });
const fin = async (qs = 'zeitraum=gesamt') => (await admin('GET', `/api/admin/finanzen?${qs}`)).json;
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.unref(); s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
async function start() {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  // Kostensätze wie von einer früheren Fassung beim Start mitgeschrieben (alter PayPal-Standard, nie vom Inhaber gespeichert)
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: ADMIN, finanzen: { ...F.FINANZ_STANDARD, paypalProzent: 2.49, paypalFix: 0.35, gespeichertAt: null } }));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/api/pricing`)).ok) return () => log; } catch { /* startet noch */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server startet nicht:\n${log}`);
}
/** Abgleich einer Antwort: Σ Positionen = P&L des Zeitraums = Σ Zeiträume jeder Art (Gewinn, Umsatz, Rabatte, Kosten) */
function abgleich(a) {
  const s = a.summe;
  const zeilen = [a.zeilen.reduce((t, z) => t + ct(z.profit), 0), a.zeilen.reduce((t, z) => t + ct(z.verkaufspreis) + ct(z.versanderloes) - ct(z.erstattung), 0), a.zeilen.reduce((t, z) => t + ct(z.rabatte.summe), 0)];
  const soll = [ct(s.gewinn), ct(s.umsatz), ct(s.rabatte.summe)];
  return JSON.stringify(zeilen) === JSON.stringify(soll) && ['tag', 'woche', 'monat', 'jahr'].every((art) => JSON.stringify([
    a.perioden[art].reduce((t, p) => t + ct(p.gewinn), 0), a.perioden[art].reduce((t, p) => t + ct(p.umsatz), 0), a.perioden[art].reduce((t, p) => t + ct(p.rabatte.summe), 0)]) === JSON.stringify(soll));
}

let serverLog = () => '';
try {
  serverLog = await start();
  console.log('\n9) Rollen: ohne Anmeldung 401, Admin 403, Inhaber 200');
  const ROUTEN = [['GET', '/api/admin/finanzen'], ['GET', '/api/admin/finanzen.csv'], ['POST', '/api/admin/finanzen/einstellungen', { einstellungen: { filamentKg: 20 } }], ['POST', '/api/admin/finanzen/auswertung', { orderId: 'FS-000000-AAAA', aus: true }]];
  const ohne = await Promise.all(ROUTEN.map(([m, p, b]) => req(m, p, b)));
  check(ohne.every((r) => r.status === 401), 'ohne Anmeldung: alle Finanz-Routen 401', ohne.map((r) => r.status));
  let r = await admin('POST', '/api/admin/benutzer/einladen', { name: 'Anna Admin', email: 'anna@shop.example', rolle: 'admin' });
  const token = (r.json?.link || '').match(/einladung=([A-Za-z0-9_-]{43})/)?.[1];
  r = await req('POST', '/api/admin/einladung/passwort', { token, passwort: 'anna-passwort-123' });
  const sAnna = r.json?.sitzung;
  check(/^s\./.test(sAnna || ''), 'Mitarbeiterin (Rolle „admin“) eingeladen und angemeldet', r.json);
  const anna = await Promise.all(ROUTEN.map(([m, p, b]) => als(sAnna, m, p, b)));
  check(anna.every((x) => x.status === 403 && x.json?.code === 'rolle') && (await als(sAnna, 'GET', '/api/admin/data')).status === 200, 'Rolle „admin“: alle Finanz-Routen 403 (der übrige Admin geht)', anna.map((x) => x.status));
  const sInh = (await req('POST', '/api/admin/anmelden', { email: '', passwort: ADMIN })).json?.sitzung;
  const leer = await als(sInh, 'GET', '/api/admin/finanzen');
  check(leer.status === 200 && leer.json.ok && leer.json.zeilen.length === 0 && leer.json.summe.gewinn === 0 && leer.json.einstellungen.gespeichertAt === null && leer.json.felder.length === 10,
    'Inhaber (Sitzung): 200, leerer Shop = leere Auswertung mit Standard-Kostensätzen', leer.json);
  const fin0 = JSON.parse(readFileSync(path.join(DATA, 'settings.json'), 'utf8')).finanzen;
  check(fin0?.filamentKg === 25 && fin0.paypalProzent === 2.99 && fin0.paypalFix === 0.39 && leer.json.einstellungen.paypalProzent === 2.99,
    'settings.json: Standardwerte beim Start — nie gespeicherte Sätze bekommen den aktuellen Standard (PayPal 2,99 % + 0,39 € statt der mitgeschriebenen 2,49 % + 0,35 €)', fin0);
  const dAnna = (await als(sAnna, 'GET', '/api/admin/data')).json, dInh = (await als(sInh, 'GET', '/api/admin/data')).json;
  check(dAnna?.ok && dAnna.settings && !('finanzen' in dAnna.settings) && dInh?.ok && !('finanzen' in dInh.settings),
    'GET /api/admin/data ohne Kostensätze (Fixkosten, Material-, Versand-, Gebührensätze) — auch eine Mitarbeiterin bekommt sie dort nicht', Object.keys(dAnna?.settings || {}));

  console.log('\n10) Echte Bestellungen: Set + Gutschein + Mengenrabatt, Aktion, Erstattung, Storno, offen, Umsatzsteuer');
  const d0 = (await admin('GET', '/api/admin/data')).json;
  check((await setze({ pricing: { ...structuredClone(d0.settings.pricing), shipping: { flat: 4.9, freeFrom: 200 } },
    coupons: [{ code: 'P10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: false }] })).status === 200, 'Preise (Versand 4,90 € bis 200 €) und Gutschein P10 speichern');
  const gal = (await req('GET', '/api/galerie?sort=beliebt&anzahl=24')).json?.eintraege || [];
  const farben = (await req('GET', '/api/colors')).json || [];
  const [GA, GB, GC] = gal;
  const I = (e, qty = 1) => ({ product: e.config.product || 'vase', qty, saucer: false, config: { ...e.config }, color: e.config.color, colorName: farben.find((c) => c.id === e.config.color)?.name || e.config.color, code: e.code || null, galerieId: e.id });
  check((await setze({ startseite: { sets: [{ id: 'trio0001', name: 'Trio', beschreibung: '', label: '', eintraege: [GA.id, GB.id, GC.id], aktiv: true, preis: { art: 'prozent', wert: 10 } }] } })).status === 200, 'Set „Trio“ −10 % speichern');
  const idSet = await bestelle([I(GA, 2), I(GB, 2), I(GC, 2)], 'P10');
  const jetzt = Date.now();
  check((await setze({ aktionen: [{ name: 'Testaktion', prozent: 10, start: new Date(jetzt - 3600e3).toISOString(), ende: new Date(jetzt + 3600e3).toISOString(), produkte: 'alle', muster: ['gehaemmert'], mengenrabatt: true, aktiv: true }] })).status === 200, 'Aktion −10 % auf Gehämmert (Mengenrabatt zusätzlich)');
  const idAktion = await bestelle([V(2, { pattern: 'gehaemmert', depth: 1.5 })]);
  await setze({ aktionen: [] });
  const idOffen = await bestelle([V(1)]), idStorno = await bestelle([V(1)]), idRekla = await bestelle([V(1, { text: 'Hallo' })]), idTest = await bestelle([V(1)]);
  for (const id of [idSet, idAktion, idStorno, idRekla, idTest]) await bezahlt(id);
  await admin('POST', '/api/admin/order-update', { orderId: idStorno, status: 'storniert', notify: false });
  await admin('POST', '/api/admin/reklamation', { notify: false, orderId: idRekla, action: 'anlegen', art: 'ueberweisung', betrag: 5, grund: 'Test', iban: 'DE02120300000000202051' });
  r = await admin('POST', '/api/admin/reklamation', { notify: false, orderId: idRekla, action: 'erledigen' });
  check(r.json?.order?.reklamation?.status === 'erledigt', 'Reklamation mit Erstattung 5 € erledigt');
  check((await setze({ company: { kleinunternehmer: false } })).status === 200, 'Firma auf Regelbesteuerung (USt 19 %)');
  const idUst = await bestelle([V(1)]);
  await bezahlt(idUst);
  let a = await fin();
  const zeilenVon = (id) => a.zeilen.filter((z) => z.orderId === id);
  const oSet = liesOrder(idSet), oAkt = liesOrder(idAktion), oRek = liesOrder(idRekla), oUst = liesOrder(idUst);
  const zs = zeilenVon(idSet);
  check(zs.length === 3 && ct(oSet.setRabatt) > 0 && zs.reduce((s, z) => s + ct(z.rabatte.set), 0) === ct(oSet.setRabatt) && zs.reduce((s, z) => s + ct(z.rabatte.gutschein), 0) === ct(oSet.coupon.off)
    && zs.every((z) => z.rabatte.menge > 0) && zs.reduce((s, z) => s + ct(z.verkaufspreis) + ct(z.versanderloes), 0) === ct(oSet.total) && zs.every((z) => z.code && z.code === oSet.lines[z.pos - 1].code),
  'Set-Bestellung: Set-Rabatt und Gutschein auf den Cent wie an der Bestellung, Mengenrabatt je Position, Σ = Rechnungsbetrag, Design-Codes', zs);
  const za = zeilenVon(idAktion)[0];
  check(za && za.rabatte.aktion === r2(oAkt.lines[0].uvp * 2 - oAkt.lines[0].unit * 2) && za.rabatte.menge > 0 && za.rabatte.aktion > 0 && r2(za.listenpreis) === r2(oAkt.lines[0].uvp * 2),
    'Aktion und Mengenrabatt aus der echten Bestellung (uvp, unit, off)', za);
  const zr = zeilenVon(idRekla)[0];
  check(zr && zr.erstattung === 5 && zr.arbeit === 0 && zr.gramm === 110 && zr.minuten === 210, 'Erstattung 5 € an der Position; Schätzung aus den Druck-Schätzwerten (110 g, 210 min)', zr);
  const zu = zeilenVon(idUst)[0];
  check(oUst.steuer?.kleinunternehmer === false && zu.ust === true && ct(zu.verkaufspreis) + ct(zu.versanderloes) === Math.round(ct(oUst.total) / 1.19), 'Bestellung mit USt: netto wie auf der Rechnung', zu);
  check(!zeilenVon(idOffen).length && a.offen.some((x) => x.orderId === idOffen) && !zeilenVon(idStorno).length && a.nichtGezaehlt.storniert === 1 && zeilenVon(idTest).length === 1,
    'offen eigene Liste, Storno nicht gezählt, Testbestellung (noch) gezählt');
  check(abgleich(a) && a.kpi.heute.bestellungen === 5 && ct(a.kpi.heute.gewinn) === ct(a.summe.gewinn), 'Abgleich Positionen = P&L = Σ Tag/Woche/Monat/Jahr; KPI „Heute“ = alles (alle Bestellungen von heute)');

  // Lampenschirm neben einer Vase: Gutschein zählt für beide, Gewicht/Druckzeit aus der Konfiguration, Bezeichnung in Tabelle und CSV
  const vorL = ct(a.summe.gewinn);
  const idLampe = await bestelle([{ product: 'lampe', qty: 2, saucer: false, color: SCHIRM.farbe, colorName: 'Elfenbein', code: null, config: SCHIRM }, V(1)], 'P10');
  await bezahlt(idLampe);
  a = await fin();
  const zl = zeilenVon(idLampe), oL = liesOrder(idLampe), kF = a.einstellungen;
  check(zl.length === 2 && zl[0].rabatte.menge === 0 && zl[0].rabatte.aktion === 0 && zl[0].rabatte.gutschein > 0 && ct(zl[0].rabatte.gutschein) + ct(zl[1].rabatte.gutschein) === Math.round(ct(oL.coupon.off) / 1.19)
    && Math.abs(zl[0].gramm - lampenGewicht(SCHIRM) * 2) <= 1 && Math.abs(zl[0].minuten - lampenDruckMinuten(SCHIRM) * 2) <= 1 && Math.abs(zl[0].material - zl[0].gramm / 1000 * kF.filamentKg) < 0.02,
  'Lampenschirm in der Auswertung: kein Mengenrabatt, Gutschein anteilig (netto), Material aus dem eigenen Gewicht', zl[0]);
  check(abgleich(a) && ct(a.summe.gewinn) !== vorL && /Lampenschirm/.test(JSON.stringify(zl[0])) && !/Vase/.test(JSON.stringify(zl[0])), 'Abgleich stimmt auch mit Lampenschirm; Bezeichnung „Lampenschirm …“', zl[0]);
  const csvL = (await admin('GET', '/api/admin/finanzen.csv?zeitraum=gesamt')).text.split('\n').filter((z) => z.includes(idLampe));
  check(csvL.length === 2 && /Lampenschirm/.test(csvL.find((z) => /Lampenschirm/.test(z)) || '') && csvL.filter((z) => /Lampenschirm/.test(z)).length === 1, 'CSV: Lampenschirm und Vase je eine Zeile', csvL);
  await admin('POST', '/api/admin/finanzen/auswertung', { orderId: idLampe, aus: true });
  a = await fin();

  console.log('\n11) Schalter „nicht in der Auswertung“');
  check((await admin('POST', '/api/admin/finanzen/auswertung', { orderId: idTest, aus: 'ja' })).status === 400 && (await admin('POST', '/api/admin/finanzen/auswertung', { orderId: 'FS-000000-ABCDEF', aus: true })).status === 404,
    'ungültig → 400, unbekannte Bestellung → 404');
  r = await admin('POST', '/api/admin/finanzen/auswertung', { orderId: idTest, aus: true });
  const ot = liesOrder(idTest);
  check(r.status === 200 && r.json.order.finanzenAus === true && ot.finanzenAus === true && ot.history.at(-1).note === 'Nicht in der Finanzauswertung (z. B. Testbestellung)', 'aus der Auswertung genommen: gespeichert, im Verlauf', ot.history.at(-1));
  const vorher = a;
  a = await fin();
  check(!zeilenVon(idTest).length && a.ausgeschlossen.some((x) => x.orderId === idTest && x.bezahlt) && a.summe.bestellungen === vorher.summe.bestellungen - 1 && abgleich(a), 'zählt nicht mehr, steht unter „Nicht in der Auswertung“');
  r = await admin('POST', '/api/admin/finanzen/auswertung', { orderId: idTest, aus: false });
  check(r.status === 200 && !('finanzenAus' in liesOrder(idTest)) && (await fin()).summe.bestellungen === vorher.summe.bestellungen, 'wieder aufgenommen (Feld entfernt)');
  await admin('POST', '/api/admin/finanzen/auswertung', { orderId: idTest, aus: true });

  console.log('\n12) Zeitraum, Sommerzeit über die Route, CSV');
  check((await admin('GET', '/api/admin/finanzen?von=2026-13-01')).status === 400 && (await admin('GET', '/api/admin/finanzen?von=2026-02-01&bis=2026-01-01')).status === 400
    && (await admin('GET', '/api/admin/finanzen?zeitraum=quatsch')).status === 400, 'ungültiges Datum, von > bis, unbekannte Vorgabe → 400');
  const alt = liesOrder(idAktion);
  schreibOrder({ ...alt, createdAt: '2025-03-30T22:30:00.000Z' });   // Sonntag der Zeitumstellung 2025: 00:30 MESZ am 31.03.
  let x = (await admin('GET', '/api/admin/finanzen?von=2025-03-31&bis=2025-03-31')).json;
  check(x.zeilen.length === 1 && x.zeilen[0].orderId === idAktion && x.zeilen[0].datum === '2025-03-31' && (await admin('GET', '/api/admin/finanzen?von=2025-03-30&bis=2025-03-30')).json.zeilen.length === 0
    && x.perioden.tag.length === 1 && x.perioden.woche[0].key === '2025-W14', 'Bestellung 30.03.2025 22:30 UTC = 31.03. 00:30 MESZ: im Zeitraum 31.03., nicht 30.03.; KW 14/2025', x.zeilen[0]?.datum);
  x = (await admin('GET', '/api/admin/finanzen?zeitraum=vorjahr')).json;
  const vj = String(new Date().getFullYear() - 1);
  check(x.zeitraum.von === `${vj}-01-01` && x.zeitraum.bis === `${vj}-12-31` && (vj !== '2025' || x.zeilen.some((z) => z.orderId === idAktion)), 'Vorgabe „Vorjahr“ in deutscher Zeit');
  a = await fin('zeitraum=ytd');
  check(!a.zeilen.some((z) => z.orderId === idAktion) && abgleich(a) && a.ytd.vorjahr.bestellungen >= (vj === '2025' ? 1 : 0), 'YTD ohne die Vorjahres-Bestellung, Abgleich stimmt');
  schreibOrder(alt);
  // Steuerstatus älterer Rechnungen (ohne order.steuer): rechnung.html einmal je Serverlauf lesen, Warnung höchstens einmal
  const oU = liesOrder(idUst), oR = liesOrder(idRekla);
  delete oU.steuer; delete oR.steuer;
  schreibOrder(oU); schreibOrder(oR);
  writeFileSync(path.join(ORDERS, idRekla, 'rechnung.html'), '<html><body><p>Rechnung ohne Angaben zur Umsatzsteuer</p></body></html>');
  for (let i = 0; i < 3; i++) x = await fin();
  const warn = serverLog().split('\n').filter((l) => l.includes(`${idRekla}: Steuerstatus der Rechnung`)).length;
  check(warn === 1 && x.zeilen.find((z) => z.orderId === idUst)?.ust === true && x.zeilen.find((z) => z.orderId === idRekla)?.ust === true && !('steuer' in liesOrder(idUst)),
    'ältere Rechnung ohne order.steuer: Status aus rechnung.html (USt erkannt), nicht feststellbar → aktuelle Einstellung (seit Abschnitt 10 Regelbesteuerung), Warnung nur einmal bei drei Abrufen', warn);
  r = await admin('GET', '/api/admin/finanzen.csv?zeitraum=gesamt');
  const csvZeilen = r.text.replace(/^\ufeff/, '').split('\n');
  // BOM als Bytes prüfen (fetch().text() entfernt ihn)
  const roh = Buffer.from(await (await fetch(`${base}/api/admin/finanzen.csv?zeitraum=gesamt`, { headers: { 'x-admin-key': ADMIN } })).arrayBuffer());
  a = await fin();
  check(r.status === 200 && /text\/csv/.test(r.headers.get('content-type')) && roh.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])) && csvZeilen[0].startsWith('Bestelldatum;Bestellung;Position;Design-Code') && csvZeilen.length === a.zeilen.length + 1
    && /attachment; filename="formsam-finanzen-\d{4}-\d{2}-\d{2}-bis-\d{4}-\d{2}-\d{2}\.csv"/.test(r.headers.get('content-disposition')), 'CSV: BOM, Kopf, eine Zeile je Position, Dateiname mit Zeitraum',
  [r.status, r.headers.get('content-type'), r.headers.get('content-disposition'), csvZeilen.length, a.zeilen.length, csvZeilen[0]]);
  const code = a.zeilen.find((z) => z.code)?.code;
  const q = await admin('GET', `/api/admin/finanzen.csv?zeitraum=gesamt&q=${encodeURIComponent(code.slice(0, 3).toLowerCase() + '-' + code.slice(3))}`);
  check(q.text.replace(/^\ufeff/, '').split('\n').length - 1 === a.zeilen.filter((z) => z.code === code).length, 'CSV-Suche nach Design-Code (Groß-/Kleinschreibung, Bindestrich egal)');

  console.log('\n13) Kostensätze speichern');
  const settingsVorher = readFileSync(path.join(DATA, 'settings.json'), 'utf8');
  r = await admin('POST', '/api/admin/finanzen/einstellungen', { einstellungen: { filamentKg: '1.000' } });
  check(r.status === 400 && /^Filament: „1\.000“ bitte ohne Tausenderpunkt/.test(r.json?.error || '') && r.json.feld === 'filamentKg' && readFileSync(path.join(DATA, 'settings.json'), 'utf8') === settingsVorher,
    'ungültig → 400 mit Meldung und Feld, nichts gespeichert', r.json);
  check((await admin('POST', '/api/admin/finanzen/einstellungen', { einstellungen: { filamentKg: 20, quatsch: 1 } })).status === 400, 'unbekanntes Feld → 400');
  check((await admin('POST', '/api/admin/finanzen/einstellungen', { stand: '2020-01-01T00:00:00.000Z', einstellungen: { filamentKg: 20 } })).status === 409, 'veralteter Stand → 409');
  const NULL = { filamentKg: '0', druckStunde: '0', arbeitStueck: '0', gravurStueck: '0', verpackung: '0', versand: '0', paypalProzent: '0', paypalFix: '0', ueberweisung: '0', fixkostenMonat: '0', fixkostenAb: '' };
  r = await als(sInh, 'POST', '/api/admin/finanzen/einstellungen', { stand: null, einstellungen: NULL });
  const gespeichert = JSON.parse(readFileSync(path.join(DATA, 'settings.json'), 'utf8')).finanzen;
  check(r.status === 200 && r.json.einstellungen.filamentKg === 0 && gespeichert.versand === 0 && gespeichert.gespeichertVon === 'Inhaber' && !!gespeichert.gespeichertAt, 'gültig → 200, in settings.json mit Zeitpunkt und Benutzer', gespeichert);
  a = await fin();
  check(a.summe.material === 0 && a.summe.versandkosten === 0 && ct(a.summe.gewinn) === ct(a.summe.umsatz) && abgleich(a), 'Kostensätze 0 → Gewinn = Umsatz nach Erstattungen (keine Provision im Test)');
  r = await admin('POST', '/api/admin/finanzen/einstellungen', { stand: gespeichert.gespeichertAt, einstellungen: { ...NULL, filamentKg: '30', fixkostenMonat: '10' } });
  a = await fin();
  check(r.status === 200 && a.summe.material === r2(a.zeilen.reduce((s, z) => s + z.material, 0)) && a.summe.material > 0 && a.einstellungen.filamentKg === 30 && a.summe.fixkosten > 0
    && ct(a.summe.ergebnis) === ct(a.summe.gewinn) - ct(a.summe.fixkosten), 'mit aktuellem Stand gespeichert → wirkt sofort; Ergebnis nach Fixkosten');
  const ex = (await admin('GET', '/api/admin/export')).json, dat = (await admin('GET', '/api/admin/data')).json;
  r = await setze({ baseRev: dat.settings.rev, shop: dat.settings.shop });
  check(ex.settings.finanzen?.filamentKg === 30 && ex.settings.finanzen.gespeichertAt === a.einstellungen.gespeichertAt && !('finanzen' in dat.settings)
    && r.status === 200 && !('finanzen' in r.json.settings) && JSON.parse(readFileSync(path.join(DATA, 'settings.json'), 'utf8')).finanzen.filamentKg === 30,
  'Kostensätze im Export (nur Inhaber) mit gesichert, nicht in /api/admin/data und nicht in der Antwort der Einstellungen; Speichern dort lässt sie stehen', [ex.settings.finanzen, r.status]);
} catch (err) {
  fail++;
  console.log('  ✗ Abbruch:', err?.stack || err);
  console.log(serverLog().slice(-3000));
} finally {
  if (child) child.kill();
  rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${pass} bestanden, ${fail} Fehler`);
process.exit(fail ? 1 : 0);
