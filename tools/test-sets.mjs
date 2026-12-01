#!/usr/bin/env node
// test-sets.mjs — Set-Preise (Admin → Startseite → Sets): Preisregel je Set und Set-Rabatt in Warenkorb, Kasse, Bestellung, Belegen, Mails,
// CSV, Provision und Admin-Vorschau.
//
//   node tools/test-sets.mjs     Teil 1 ohne Server (lib/startseite.js, public/js/pricing.js, lib/empfehlung.js, Quelltexte), Teil 2 gegen
//                                eine eigene, frische Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/, freier Port, Mail und PayPal aus)
//                                — räumt danach auf. Exit 0 = alles bestanden.
//
// Geprüft: Preisregel (streng; ältere Daten → Summe; unlesbar beim Start → Summe statt aller Sets; „1.000“ abgelehnt; alter Admin-Tab ohne
// preis behält die Regel), Set-Rabatt nur für vollständige, unveränderte Sets (auch einzeln hineingelegt), zwei Stück, derselbe Entwurf
// zweimal im Set, ein Stück zählt für ein Set, überlappende Sets (die günstigste Aufteilung), Stückpreise in ganzen Cent (n × Festpreis
// genau), Festpreis höchstens 50 % Rabatt, geänderte Farbe/Form, ohne Galerie-ID, Entwurf nicht mehr freigegeben, fester Setpreis ≥ Summe
// (wirkt nicht), kaufmännische Rundung, Set + %-Gutschein (am Warenwert nach Set-Rabatt), Set + fester Gutschein (Mindestbestellwert vor dem
// Set-Rabatt), Kassen-Tab von vor den Set-Preisen (kasseStand 2 → neu laden), Liste aus dem Warenkorb (galerieId bleibt), Set + Aktion (vom Aktionspreis),
// Versandfreigrenze vor dem Set-Rabatt, Browser = Server (pricing.js mit /api/pricing ⇔ /api/quote; Warenkorb aus cart.js in einer VM;
// Setpreis im Abschnitt „Sets“), Bestellung (sets, setRabatt, setOff je Zeile), Rechnung (HTML und PDF-Text), Bestätigungsmail, CSV,
// Provision (Grundlage nach Set-Rabatt), Admin-Vorschau (/api/admin/set-vorschau), öffentliche Daten (/api/pricing, /api/startseite).
import { spawn } from 'node:child_process';
import net from 'node:net';
import vm from 'node:vm';
import { mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../public/js/pricing.js';
import * as S from '../lib/startseite.js';
import * as E from '../lib/empfehlung.js';
import { orderConfirmation, setRabattZeilen } from '../lib/mail-templates.js';
import { galerieSig } from '../public/js/galerie-regel.js';
import { htmlToPdf } from '../lib/html-pdf.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, 'tmp-tests', `test-sets-${process.pid}`);
const DATA = path.join(TMP, 'data'), ORDERS = path.join(TMP, 'orders');
const ADMIN = 'test-sets-admin';
let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ''); }
};
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005;
const r2 = (v) => Math.round(v * 100) / 100;
const lies = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const fehlerVon = (fn) => { try { fn(); return ''; } catch (err) { return err.message; } };
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.unref(); s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// ---------------------------------------------------------------------------
console.log('1) Preisregel prüfen (lib/startseite.js setsAus)');
{
  const basis = { id: 'set001', name: 'Trio', beschreibung: '', label: '', eintraege: ['AB34F6BB', 'ZAZ4D599'] };
  const preis = (p) => S.setsAus([{ ...basis, preis: p }])[0].preis;
  check(S.setsAus([basis])[0].preis.art === 'summe' && preis(null).art === 'summe', 'ältere Daten ohne preis → Summe der Entwürfe');
  check(JSON.stringify(preis({ art: 'summe', wert: 12 })) === '{"art":"summe"}', 'Summe: ein mitgeschickter Wert fällt weg');
  check(JSON.stringify(preis({ art: 'prozent', wert: 10 })) === '{"art":"prozent","wert":10}' && preis({ art: 'prozent', wert: '15' }).wert === 15, 'Set-Rabatt 10 % (auch als Text „15“)');
  check(JSON.stringify(preis({ art: 'fest', wert: '79,00' })) === '{"art":"fest","wert":79}' && preis({ art: 'fest', wert: 49.9 }).wert === 49.9
    && preis({ art: 'fest', wert: '1000,00 €' }).wert === 1000 && preis({ art: 'fest', wert: '12.50' }).wert === 12.5, 'fester Setpreis „79,00“ → 79, 49.9 → 49,90, „1000,00 €“, „12.50“ (Punkt vor den Cent)');
  const meld = (p) => fehlerVon(() => S.setsAus([{ ...basis, preis: p }]));
  for (const [p, muster] of [
    [{ art: 'prozent', wert: 0 }, /^Set 1 – Preis: Set-Rabatt als ganze Zahl von 1 bis 50 %\.$/],
    [{ art: 'prozent', wert: 51 }, /1 bis 50 %/], [{ art: 'prozent', wert: 7.5 }, /ganze Zahl/], [{ art: 'prozent' }, /ganze Zahl/],
    [{ art: 'fest', wert: 0 }, /größer als 0 €/], [{ art: 'fest', wert: -5 }, /größer als 0 €/], [{ art: 'fest', wert: 'abc' }, /größer als 0 €/],
    [{ art: 'fest', wert: 79.001 }, /ganzen Cent/], [{ art: 'fest', wert: 20000 }, /höchstens 10\.000 €/],
    [{ art: 'fest', wert: '1.000' }, /^Set 1 – Preis: fester Setpreis ohne Tausenderpunkt \(z\. B\. 1000,00\)\.$/], [{ art: 'fest', wert: '1.000,00' }, /ohne Tausenderpunkt/],
    [{ art: 'fest', wert: '79,001' }, /ganzen Cent/],
    [{ art: 'rabatt', wert: 10 }, /^Set 1 – Preis: Preis wählen \(Summe der Entwürfe, Set-Rabatt in %, Fester Setpreis in €\)\.$/], ['prozent', /Preis wählen/],
  ]) check(muster.test(meld(p)), `${JSON.stringify(p)} → „${meld(p)}“`);
  const warn = [];
  const st = S.startseiteLaden({ sets: [{ ...basis, preis: { art: 'prozent', wert: 99 } }, { ...basis, id: 'set002', name: 'Duo', preis: { art: 'fest', wert: 50 } }] }, (m) => warn.push(m));
  check(st.sets?.length === 2 && st.sets[0].preis.art === 'summe' && st.sets[1].preis.wert === 50 && warn.some((m) => /Set 1 – Preis: .*Summe der Entwürfe eingesetzt/.test(m)),
    'Start mit unlesbarer Preisregel: dieses Set → Summe (mit Meldung), die übrigen Sets bleiben', { sets: st.sets, warn });
  // Admin-Tab von vor den Set-Preisen (sein Skript kennt preis nicht): gespeicherte Regel derselben Set-ID bleibt; ausdrücklich „summe“ setzt zurück
  const vorher = S.startseiteAus({ sets: [{ ...basis, preis: { art: 'prozent', wert: 10 } }] }, S.startseiteVorgabe());
  const alterTab = S.startseiteAus({ sets: [{ ...basis, name: 'Trio neu' }, { ...basis, id: 'set009', name: 'Neu' }] }, vorher);
  check(alterTab.sets[0].preis.wert === 10 && alterTab.sets[0].name === 'Trio neu' && alterTab.sets[1].preis.art === 'summe'
    && S.startseiteAus({ sets: [{ ...basis, preis: { art: 'summe' } }] }, vorher).sets[0].preis.art === 'summe',
  'Speichern ohne Feld preis (alter Admin-Tab): Regel der Set-ID bleibt, neues Set → Summe, ausdrücklich „Summe“ setzt zurück', alterTab.sets);
  const daten = (id) => ({ id, titel: id });
  const sets = [{ ...basis, aktiv: true, preis: { art: 'prozent', wert: 10 } }, { ...basis, id: 'set002', name: 'Duo', aktiv: true, eintraege: ['AB34F6BB', 'ZAZ4D599', 'QQQQ2222'], preis: { art: 'fest', wert: 40 } }];
  const oe = S.setsOeffentlich(sets, { eintragVon: (id) => (id === 'QQQQ2222' ? null : daten(id)) });
  check(oe[0].preis.art === 'prozent' && oe[1].eintraege.length === 2 && oe[1].preis.art === 'summe',
    '/api/startseite: Preisregel nur, solange alle Entwürfe freigegeben sind (sonst Summe — der Warenkorb gäbe keinen Set-Rabatt)', oe);
  check(S.setsOeffentlich(null, { eintragVon: daten, kuratiert: ['AAAA1111', 'BBBB2222', 'CCCC3333'].map((id, i) => ({ id, sort: i })) }).every((s) => s.preis.art === 'summe'), 'Startbestand: Preis = Summe');
  const mp = S.setsMitPreis([...sets, { ...basis, id: 'set003', aktiv: false, preis: { art: 'prozent', wert: 5 } }, { ...basis, id: 'set004', aktiv: true, preis: { art: 'summe' } }], (id) => id !== 'QQQQ2222');
  check(mp.length === 1 && mp[0].id === 'set001' && S.setsMitPreis(null, () => true).length === 0, 'Preisrechnung: nur aktive Sets mit Regel und lauter freigegebenen Entwürfen; Startbestand ohne', mp);
}

// ---------------------------------------------------------------------------
console.log('2) Set-Rabatt rechnen (public/js/pricing.js setRabatte)');
{
  const Z = (gid, qty, line) => ({ gid, qty, line });
  const trio = (preis) => [{ id: 't', name: 'Trio', preis, eintraege: ['A', 'B', 'C'] }];
  const zehn = { art: 'prozent', wert: 10 };
  let r = P.setRabatte(trio(zehn), [Z('A', 1, 29.88), Z('B', 1, 26.11), Z('C', 1, 32.88)]);
  check(r.summe === 8.89 && r.sets.length === 1 && r.sets[0].anzahl === 1 && near(r.anteile.reduce((a, b) => a + b, 0), 8.89) && r.namen.every((n) => n[0] === 'Trio'),
    'vollständiges Set: 10 % von 88,87 € = 8,89 € (kaufmännisch), anteilig auf die Zeilen verteilt', r);
  check(near(r.anteile[0], r2(8.89 * 29.88 / 88.87)) && near(r.anteile[1], r2(8.89 * 26.11 / 88.87)), 'Anteile nach Stückpreis, Rest an die letzte Zeile', r.anteile);
  check(P.setRabatte(trio(zehn), [Z('A', 1, 29.88), Z('B', 1, 26.11)]).summe === 0, 'unvollständig (2 von 3) → kein Set-Rabatt');
  check(P.setRabatte(trio(zehn), [Z('A', 1, 29.88), Z('B', 1, 26.11), Z(null, 1, 32.88)]).summe === 0, 'eine Vase geändert (keine Galerie-ID) → kein Set-Rabatt');
  r = P.setRabatte(trio(zehn), [Z('A', 2, 53.78), Z('B', 2, 47), Z('C', 3, 83.84)]);
  check(r.sets[0].anzahl === 2 && r.summe === r2(2 * P.prozentAbzug(r2(26.89 + 23.5 + 83.84 / 3), 10)) && r.anteile[2] > 0,
    'zwei Stück (Mengenrabatt je Zeile): je Stück 10 % der Stückpreise (Zeile ÷ Menge), die dritte C bleibt übrig', r);
  r = P.setRabatte([{ id: 'd', name: 'Doppel', preis: { art: 'prozent', wert: 20 }, eintraege: ['F', 'F'] }], [Z('F', 1, 25)]);
  const r2x = P.setRabatte([{ id: 'd', name: 'Doppel', preis: { art: 'prozent', wert: 20 }, eintraege: ['F', 'F'] }], [Z('F', 3, 63.75)]);
  check(r.summe === 0 && r2x.sets[0].anzahl === 1 && r2x.summe === 8.5, 'derselbe Entwurf zweimal im Set: 1 Stück reicht nicht, 3 Stück = ein Set (20 % von 2 × 21,25 €)', [r, r2x]);
  check(P.setRabatte(trio({ art: 'fest', wert: 90 }), [Z('A', 1, 29.88), Z('B', 1, 26.11), Z('C', 1, 32.88)]).summe === 0
    && P.setRabatte(trio({ art: 'fest', wert: 88.87 }), [Z('A', 1, 29.88), Z('B', 1, 26.11), Z('C', 1, 32.88)]).summe === 0
    && P.setRabatte(trio({ art: 'fest', wert: 79 }), [Z('A', 1, 29.88), Z('B', 1, 26.11), Z('C', 1, 32.88)]).summe === 9.87, 'fester Setpreis: 79 € → 9,87 € Rabatt; ≥ Summe (88,87/90 €) wirkt nicht');
  check(P.setRabatte([{ id: 'r', name: 'R', preis: { art: 'prozent', wert: 5 }, eintraege: ['A', 'B'] }], [Z('A', 1, 12.55), Z('B', 1, 12.55)]).summe === 1.26
    && P.setRabatte([{ id: 'r', name: 'R', preis: { art: 'prozent', wert: 10 }, eintraege: ['A', 'B'] }], [Z('A', 2, 53.91), Z('B', 1, 10)]).summe === P.prozentAbzug(26.96 + 10, 10),
  'Rundung: 5 % von 25,10 € = 1,26 € (in ganzen Cent); Stückpreise in ganzen Cent (53,91 € ÷ 2 = 26,96 + 26,95 — das erste Stück trägt den Rest)');
  // Stückpreise cent-genau: n feste Setpreise ergeben genau n × Festpreis (vorher ab dem 4. Set 1 Cent zu viel, line ÷ qty je Set gerundet)
  const duo40 = [{ id: 'd', name: 'Duo', preis: { art: 'fest', wert: 40 }, eintraege: ['D', 'C'] }];
  for (const [n, d, c] of [[4, 101.62, 79.0], [8, 203.25, 158.0], [7, 177.83, 138.25]]) {
    const r = P.setRabatte(duo40, [Z('D', n, d), Z('C', n, c)]);
    check(r.sets[0]?.anzahl === n && near(r2(d + c - r.summe), 40 * n) && near(r.anteile[0] + r.anteile[1], r.summe), `Duo fest 40 € × ${n} (Zeilen ${d} € + ${c} €): Vasen genau ${40 * n},00 €`, r);
  }
  // Fester Setpreis spart höchstens 50 % (Tippfehler-Bremse wie beim Set-Rabatt in %)
  check(P.setAbzug({ art: 'fest', wert: 4 }, 53.12) === 26.56 && P.setAbzug({ art: 'fest', wert: 30 }, 53.12) === 23.12 && P.setFestGedeckelt({ art: 'fest', wert: 4 }, 53.12)
    && !P.setFestGedeckelt({ art: 'fest', wert: 30 }, 53.12) && !P.setFestGedeckelt({ art: 'prozent', wert: 50 }, 53.12),
  'fester Setpreis 4,00 € bei 53,12 € Summe → nur 50 % Rabatt (26,56 €), 30 € wirkt voll; setFestGedeckelt meldet die Bremse');
  const ueber = [{ id: 's1', name: 'Eins', preis: zehn, eintraege: ['A', 'B'] }, { id: 's2', name: 'Zwei', preis: zehn, eintraege: ['A', 'C'] }];
  r = P.setRabatte(ueber, [Z('A', 1, 20), Z('B', 1, 20), Z('C', 1, 20)]);
  const rb = P.setRabatte(ueber, [Z('A', 2, 40), Z('B', 1, 20), Z('C', 1, 20)]);
  check(r.sets.map((x) => x.id).join() === 's1' && r.summe === 4 && rb.sets.map((x) => x.id).join() === 's1,s2' && rb.summe === 8, 'eine Vase zählt nur für ein Set (bei Gleichstand die Reihenfolge im Admin); zwei Stück → beide Sets', [r.sets, rb.sets]);
  // Überlappende Sets: die Aufteilung, die insgesamt am meisten spart — nicht das erste Set im Admin (Prüfer: Duo vor Paar, Column dazu → Duo statt Paar)
  const geld1 = [{ id: 'duo', name: 'Duo', preis: { art: 'fest', wert: 40 }, eintraege: ['DROP', 'COL'] }, { id: 'paar', name: 'Paar', preis: { art: 'prozent', wert: 30 }, eintraege: ['TW', 'DROP'] }];
  r = P.setRabatte(geld1, [Z('COL', 1, 24.9), Z('TW', 1, 29.88), Z('DROP', 1, 28.22)]);
  check(r.sets.map((x) => x.id).join() === 'paar' && r.summe === 17.43 && r.namen[0].length === 0 && r.namen[2][0] === 'Paar', 'Column + Paar: Paar-Rabatt 17,43 € (nicht Duo 13,12 €), Column bleibt ohne Set', r);
  const teil = [{ id: 'duo', name: 'Duo', preis: { art: 'fest', wert: 55 }, eintraege: ['A', 'B'] }, { id: 'trio', name: 'Trio', preis: zehn, eintraege: ['A', 'B', 'C'] }];
  r = P.setRabatte(teil, [Z('A', 1, 29.88), Z('B', 1, 26.11), Z('C', 1, 32.88)]);
  const pvT = P.setPreisVon({ id: 'trio', name: 'Trio', preis: zehn, eintraege: ['A', 'B', 'C'] }, [Z('A', 1, 29.88), Z('B', 1, 26.11), Z('C', 1, 32.88)]);
  check(r.sets.map((x) => x.id).join() === 'trio' && r.summe === 8.89 && r2(88.87 - r.summe) <= pvT.setpreis, 'Duo (fest 55 €) vor Trio (10 %), Trio im Warenkorb: Trio-Rabatt 8,89 € — nie teurer als der beworbene Setpreis', r.sets);
  r = P.setRabatte(teil, [Z('A', 2, 59.76), Z('B', 2, 52.22), Z('C', 1, 32.88)]);
  check(r.sets.map((x) => `${x.id}:${x.anzahl}`).join() === 'duo:1,trio:1' && r.summe === r2(8.89 + 0.99), 'zwei A, zwei B und ein C: Duo und Trio je einmal (Ausgabe in Admin-Reihenfolge)', r.sets);
  const sechs = Array.from({ length: 6 }, (_, k) => ({ id: `s${k}`, name: `S${k}`, preis: { art: 'prozent', wert: 10 + k }, eintraege: ['A', 'B', 'C', 'D'].slice(0, 2 + (k % 3)) }));
  const t0 = Date.now();
  r = P.setRabatte(sechs, ['A', 'B', 'C', 'D'].flatMap((g) => Array.from({ length: 5 }, () => Z(g, 50, 1000))));
  check(r.summe > 0 && Date.now() - t0 < 2000, `schlimmster Fall (6 überlappende Sets, 20 Zeilen × 50 Stück): ${Date.now() - t0} ms`);
  r = P.setRabatte([{ id: 's1', name: 'Eins', preis: { art: 'fest', wert: 100 }, eintraege: ['A', 'B'] }, ueber[1]], [Z('A', 1, 20), Z('B', 1, 20), Z('C', 1, 20)]);
  check(r.sets.map((x) => x.id).join() === 's2', 'ein Set, dessen Festpreis nicht wirkt, belegt keine Vasen (das nächste Set gilt)', r.sets);
  check(P.setRabatte([{ id: 'x', name: 'X', preis: { art: 'summe' }, eintraege: ['A', 'B'] }], [Z('A', 1, 20), Z('B', 1, 20)]).summe === 0 && P.setAbzug({ art: 'fest', wert: 'x' }, 50) === 0
    && P.setPreisRegel({ art: 'prozent', wert: 70 }).art === 'summe', 'Summe bzw. unbrauchbare Regel → kein Abzug');
  const pv = P.setPreisVon({ id: 't', name: 'Trio', preis: zehn, eintraege: [{ id: 'A' }, { id: 'B' }, { id: 'C' }] }, [Z('A', 1, 29.88), Z('B', 1, 26.11), Z('C', 1, 32.88)]);
  check(pv.einzeln === 88.87 && pv.setpreis === 79.98 && pv.ersparnis === 8.89, 'setPreisVon (Abschnitt „Sets“): einzeln 88,87 → Setpreis 79,98, Ersparnis 8,89', pv);
  check(P.setRabattText({ name: 'Trio', anzahl: 2 }) === 'Set-Rabatt „Trio“ (2×)' && P.setRabattText({ name: 'Duo', anzahl: 1 }) === 'Set-Rabatt „Duo“', 'Bezeichnung „Set-Rabatt „Trio“ (2×)“');
  const sh = { shipping: { flat: 4.9, freeFrom: 39 } };
  check(JSON.stringify(P.summen(40, 0, 1, sh, 5)) === '{"shipping":0,"total":35}' && JSON.stringify(P.summen(30, 2, 1, sh, 5)) === '{"shipping":4.9,"total":27.9}',
    'Versandfreigrenze am Warenwert VOR dem Set-Rabatt (40 € − 5 € Set: versandfrei); Gesamt = Zwischensumme − Set − Gutschein + Versand');
}

// ---------------------------------------------------------------------------
console.log('3) Provision und Erstattung nach Set-Rabatt (lib/empfehlung.js)');
{
  const lines = [
    { line: 29.88, setOff: 2.99, galerie: { id: 'AAAA1111', ownerUserId: 'ersteller' } },
    { line: 26.11, setOff: 2.61 },
    { line: 32.88, setOff: 3.29 },
  ];
  const summe = r2(29.88 + 26.11 + 32.88 - 8.89);
  const order = { lines, coupon: { code: 'P10', type: 'percent', value: 10, off: P.prozentAbzug(summe, 10) }, empfehlung: { userId: 'mia' }, customer: { email: 'kunde@example.test' }, userId: null };
  const w = E.warenwertVon(order);
  check(w.summe === summe && w.rabatt === order.coupon.off && w.rabatt === 8 && near(w.warenwert, r2(summe - w.rabatt)), 'Preis der Vasen: Zeilen nach Set-Rabatt (79,98 €), Gutschein am Warenwert nach Set-Rabatt (8,00 €)', w);
  const prov = E.provisionenBerechnen(order, { empfaenger: (id) => ({ userId: id, email: `${id}@example.test`, code: 'MIA10', prozent: null }), prozentLink: 10, prozentGalerie: 10 });
  check(prov.length === 3 && prov[0].art === 'galerie' && prov[1].art === 'link' && near(prov.reduce((s, p) => s + p.basis, 0), w.warenwert),
    'Grundlage je Position = was die Kundschaft für die Vase zahlt (Zeile − Set-Anteil − Gutschein-Anteil); Σ Grundlagen = Warenwert', prov);
  check(near(prov[0].basis, r2(29.88 - 2.99 - r2(w.rabatt * (29.88 - 2.99) / summe))) && near(prov[0].betrag, r2(prov[0].basis * 0.1)), 'Galerie-Provision 10 % der Grundlage nach Set-Rabatt', prov[0]);
  const st = E.provisionStatus({ ...order, status: 'abgeschlossen', reklamation: { status: 'erledigt', art: 'ueberweisung', betrag: w.warenwert } }, prov[0]);
  check(st.status === 'entfaellt', 'Erstattung in Höhe des Warenwerts nach Set-Rabatt → Provision entfällt ganz', st);
}

// ---------------------------------------------------------------------------
console.log('4) Quelltexte: Anzeige, Warenkorb, Admin, PayPal');
{
  const sd = lies('public/js/ss-designs.js'), cj = lies('public/js/cart.js'), ad = lies('public/js/admin/startseite-sets.js'), sv = lies('server.js');
  check(/\['Einzeln für dich gedruckt', 'Auf Bestellung, Schicht für Schicht\.'\]/.test(sd) && !/Erst, wenn du bestellst/.test(sd) && !/Unikat/.test(sd),
    'Sets-Vorteil: „Einzeln für dich gedruckt – Auf Bestellung, Schicht für Schicht.“ (kein „Unikat“: Sets aus Galerie-Entwürfen sind baugleich)');
  const anzeige = sd.slice(sd.indexOf('function setZeilenPreisHTML'), sd.indexOf('function setZeileHTML'));
  check(/einzeln zusammen \$\{fmt\(preis\.einzeln\)\}/.test(anzeige) && /Du sparst \$\{fmt\(preis\.ersparnis\)\}/.test(anzeige) && /<span>Setpreis<\/span>/.test(anzeige)
    && !/<s\b|statt|%|reduziert/i.test(anzeige) && /setPreisVon\(set, zeilen\)/.test(sd),
  'Abschnitt „Sets“: „Setpreis …“, „einzeln zusammen …“, „Du sparst …“ — ohne Streichpreis, „statt“ oder Prozentangabe; Rechnung über pricing.js setPreisVon');
  check(/function setRabatteKorb\(lines\)/.test(cj) && /galerieSig\(\{ \.\.\.it\.config, product: it\.product \|\| it\.config\?\.product \}, it\.color \|\| it\.config\?\.color\) === soll/.test(cj)
    && /\$\{setRowHTML\(t, 'ct-set'\)\}/.test(cj) && /\$\{setRowHTML\(t, 'co-set'\)\}/.test(cj) && /summen\(t\.subtotal, coupon\.off, cart\.length, pricing\(\), t\.setRabatt\)/.test(cj),
  'Warenkorb/Kasse: Set-Rabatt aus /api/pricing (nur unveränderte Entwürfe), Zeile in Warenkorb und Kasse, Gesamt mit Gutschein');
  check(/data-st-feld="preisart"/.test(ad) && /Summe der Entwürfe/.test(ad) && /Set-Rabatt in %/.test(ad) && /Fester Setpreis in €/.test(ad) && /\/api\/admin\/set-vorschau/.test(ad)
    && /preis: preis \|\| \{ art: 'summe' \}/.test(ad) && /du sparst/.test(ad) && /wirkt nicht/.test(ad), 'Admin: Preis je Set (Summe | Rabatt in % | fester Setpreis), Vorschau mit Ersparnis bzw. „wirkt nicht“');
  check(/preisRegel\.setRabatte\(setListe \|\| setsFuerPreise\(\)/.test(sv) && /const prozentAbzug = preisRegel\.prozentAbzug;/.test(sv) && /l\.setOff = sr\.anteile\[i\] > 0 \? sr\.anteile\[i\] : 0;/.test(sv),
    'Server: eine Rechnung mit dem Browser (pricing.js), setOff je Zeile immer vom Server');
  check(/purchase_units: \[\{ amount: \{ currency_code: settings\.pricing\.currency, value: t\.total\.toFixed\(2\) \}/.test(sv) && !/breakdown/.test(sv),
    'PayPal: Betrag = Gesamt nach Set-Rabatt (ohne Aufschlüsselung, die aufgehen müsste)');
}

// ---------------------------------------------------------------------------
// Teil 2: eigene Shop-Instanz
// ---------------------------------------------------------------------------
const KUNDE = { name: 'Erika Mustermann', email: 'kunde@example.test', street: 'Teststraße 12', zip: '12345', city: 'Teststadt', note: '' };
let base = '', child = null, ipNr = 0;
async function req(method, pfad, body, headers = {}) {
  ipNr++;
  const h = { 'x-forwarded-for': `10.${(ipNr >> 8) & 255}.${ipNr & 255}.1`, ...headers };
  let data;
  if (Buffer.isBuffer(body)) { data = body; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(base + pfad, { method, headers: h, body: data });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, json, text };
}
const admin = (method, pfad, body) => req(method, pfad, body, { 'x-admin-key': ADMIN });
const setze = (patch) => admin('POST', '/api/admin/settings', patch);
const quote = async (items, couponCode = null) => (await req('POST', '/api/quote', { items, couponCode })).json;
const order = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const stl = () => { const b = Buffer.alloc(134); b.writeUInt32LE(1, 80); return b; };
const text = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const euroText = (v) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
async function bestelle(items, couponCode = null) {
  const q = await quote(items, couponCode);
  const co = await req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'vorkasse', couponCode, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: q.total });
  if (!co.json?.ok) return { fehler: co, quote: q };
  const { orderId, accessKey } = co.json;
  for (let i = 0; i < items.length; i++) await req('PUT', `/api/order/${orderId}/stl/${i}`, stl(), { 'x-order-key': accessKey });
  const c = await req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey });
  return { orderId, accessKey, quote: q, complete: c.json };
}
async function start() {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: ADMIN }));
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

let serverLog = () => '';
try {
  serverLog = await start();
  const d0 = (await admin('GET', '/api/admin/data')).json;
  // Versand 4,90 € ab 200 € (Freigrenze unten eigens geprüft); Gutscheine: P10 (10 %), F5 (5 €, Mindestbestellwert setzt der Test), G10 (mit Aktion)
  const pricing0 = { ...structuredClone(d0.settings.pricing), shipping: { flat: 4.9, freeFrom: 200 } };
  check((await setze({ pricing: pricing0, coupons: [
    { code: 'P10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: false },
    { code: 'G10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: true },
  ] })).status === 200, 'Preise und Gutscheine speichern → 200');
  const gal = (await req('GET', '/api/galerie?sort=beliebt&anzahl=24')).json?.eintraege || [];
  const farben = (await req('GET', '/api/colors')).json || [];
  const farbName = (id) => farben.find((c) => c.id === id)?.name || id;
  check(gal.length >= 6 && gal.every((e) => e.config && e.id), 'frische Instanz: Galerie-Startbestand mit Konfigurationen', gal.length);
  const [A, B, C, D, Ee, F] = gal;
  // Position wie „In den Warenkorb“ aus der Galerie (galerie.js galerieZeile → cart.js addToCart): Konfiguration des Entwurfs, Farbe, Galerie-ID
  const I = (e, qty = 1, aend = {}, ohneId = false) => ({ product: e.config.product || 'vase', qty, saucer: false, config: { ...e.config, ...aend }, color: aend.color || e.config.color,
    colorName: farbName(aend.color || e.config.color), code: e.code || null, ...(ohneId ? {} : { galerieId: e.id }) });
  const SETS = [
    { id: 'trio0001', name: 'Trio', beschreibung: 'Drei Vasen.', label: '', eintraege: [A.id, B.id, C.id], aktiv: true, preis: { art: 'prozent', wert: 10 } },
    { id: 'duo00001', name: 'Duo', beschreibung: '', label: '', eintraege: [D.id, Ee.id], aktiv: true, preis: { art: 'summe' } },
    { id: 'doppel01', name: 'Doppel', beschreibung: '', label: '', eintraege: [F.id, F.id], aktiv: true, preis: { art: 'prozent', wert: 20 } },
  ];

  console.log('5) Einstellungen und öffentliche Daten');
  let r = await setze({ startseite: { sets: [{ ...SETS[0], preis: { art: 'prozent', wert: 60 } }] } });
  check(r.status === 400 && r.json?.error === 'Set 1 – Preis: Set-Rabatt als ganze Zahl von 1 bis 50 %.', 'Set-Rabatt 60 % → 400 mit Meldung', r.json);
  r = await setze({ startseite: { sets: [{ ...SETS[1], preis: { art: 'fest', wert: '0,00' } }] } });
  check(r.status === 400 && /fester Setpreis größer als 0 €/.test(r.json?.error || ''), 'fester Setpreis 0 → 400', r.json);
  check((await admin('GET', '/api/admin/data')).json.settings.startseite?.sets === null, 'nach den Fehlern nichts gespeichert (Startbestand)');
  r = await setze({ startseite: { sets: SETS } });
  check(r.status === 200, 'drei Sets mit Preisregeln speichern → 200', r.json);
  const gespeichert = (await admin('GET', '/api/admin/data')).json.settings.startseite.sets;
  check(gespeichert.map((s) => s.preis.art).join() === 'prozent,summe,prozent', 'gespeichert: Preisregeln je Set', gespeichert);
  let pr = (await req('GET', '/api/pricing')).json;
  check(pr.sets?.map((s) => s.id).join() === 'trio0001,doppel01' && pr.sets[0].eintraege.join() === [A.id, B.id, C.id].join()
    && Object.keys(pr.setEntwuerfe || {}).length === 4 && pr.setEntwuerfe[A.id] === galerieSig(A.config), '/api/pricing: Sets mit Preisregel (ohne Summe) und Vergleichsschlüssel je Entwurf', { sets: pr.sets, sig: pr.setEntwuerfe });
  let ss = (await req('GET', '/api/startseite')).json.sets;
  check(ss.map((s) => `${s.name}:${s.preis.art}`).join() === 'Trio:prozent,Duo:summe,Doppel:prozent' && ss[0].preis.wert === 10, '/api/startseite: Sets mit Preisregel', ss.map((s) => s.preis));

  console.log('6) Set-Rabatt im Angebot (/api/quote)');
  const trio = [I(A), I(B), I(C)];
  let q = await quote(trio);
  const sub = r2(q.lines.reduce((s, l) => s + l.line, 0));
  const off3 = P.prozentAbzug(sub, 10);
  check(q.subtotal === sub && q.setRabatt === off3 && q.sets?.length === 1 && q.sets[0].name === 'Trio' && q.sets[0].anzahl === 1 && q.shipping === 4.9 && near(q.total, r2(sub - off3 + 4.9)),
    `Trio einzeln hineingelegt: Zwischensumme ${sub}, Set-Rabatt 10 % = ${off3}, Gesamt = Zwischensumme − Set + Versand`, q);
  check(near(q.lines.reduce((s, l) => s + l.setOff, 0), off3) && q.lines.every((l) => l.setOff > 0), 'Anteile je Zeile (setOff) ergeben den Set-Rabatt', q.lines.map((l) => l.setOff));
  check((await quote([I(A), I(B)])).setRabatt === 0, 'zwei von drei → kein Set-Rabatt');
  check((await quote([I(A), I(B), I(C, 1, { color: C.config.color === 'senf' ? 'salbei' : 'senf' })])).setRabatt === 0, 'eine Vase in anderer Farbe → kein Set-Rabatt');
  check((await quote([I(A), I(B), I(C, 1, { height: (Number(C.config.height) || 150) + 10 })])).setRabatt === 0, 'eine Vase in anderer Höhe → kein Set-Rabatt');
  check((await quote([I(A), I(B), I(C, 1, {}, true)])).setRabatt === 0, 'eine Vase ohne Galerie-ID (aus dem Konfigurator) → kein Set-Rabatt (wie Galerie-Provision)');
  check((await quote([I(A), I(B), { ...I(C), galerieId: D.id }])).setRabatt === 0, 'falsche Galerie-ID an einer Vase → kein Set-Rabatt');
  q = await quote([I(A, 2), I(B, 2), I(C, 2)]);
  // Stückpreise in ganzen Cent: erstes Stück je Zeile mit dem Rest-Cent, zweites ohne
  const stueck = (l, k) => { const c = Math.round(l.line * 100), b = Math.floor(c / l.qty); return b + (k < c - b * l.qty ? 1 : 0); };
  const off2 = r2([0, 1].reduce((t, k) => t + P.prozentAbzug(q.lines.reduce((s, l) => s + stueck(l, k), 0) / 100, 10), 0));
  check(q.sets?.[0]?.anzahl === 2 && near(q.setRabatt, off2) && q.lines.every((l) => l.off > 0), `zwei Sets (mit Mengenrabatt je Zeile): je Set 10 % der Stückpreise (in ganzen Cent) = ${off2}`, q.sets);
  q = await quote([I(A, 3), I(B, 2), I(C, 2)]);
  check(q.sets?.[0]?.anzahl === 2, 'drei A, je zwei B und C → zwei Sets');
  q = await quote([I(F)]);
  const qF2 = await quote([I(F, 2)]);
  check(q.setRabatt === 0 && qF2.sets?.[0]?.name === 'Doppel' && qF2.setRabatt === P.prozentAbzug(qF2.lines[0].line, 20), 'derselbe Entwurf zweimal im Set: eine Vase → nichts, zwei (Mengenrabatt) → 20 % der Zeile', qF2);
  check((await quote([I(D), I(Ee)])).setRabatt === 0, 'Set mit „Summe der Entwürfe“ → kein Set-Rabatt');

  console.log('7) Fester Setpreis, Gutscheine, Versand');
  const duoSumme = (await quote([I(D), I(Ee)])).subtotal;
  await setze({ startseite: { sets: [SETS[0], { ...SETS[1], preis: { art: 'fest', wert: duoSumme } }, SETS[2]] } });
  check((await quote([I(D), I(Ee)])).setRabatt === 0, `fester Setpreis = Summe (${duoSumme}) → wirkt nicht`);
  await setze({ startseite: { sets: [SETS[0], { ...SETS[1], preis: { art: 'fest', wert: r2(duoSumme - 7.5) } }, SETS[2]] } });
  q = await quote([I(D), I(Ee)]);
  check(q.setRabatt === 7.5 && near(q.total, r2(duoSumme - 7.5 + 4.9)), `fester Setpreis ${r2(duoSumme - 7.5)} → Set-Rabatt 7,50 €`, q);
  ss = (await req('GET', '/api/startseite')).json.sets;
  check(ss[1].preis.art === 'fest' && ss[1].preis.wert === r2(duoSumme - 7.5), '/api/startseite nennt den festen Setpreis');
  q = await quote(trio, 'P10');
  check(q.coupon?.off === P.prozentAbzug(r2(sub - off3), 10) && near(q.total, r2(sub - off3 - q.coupon.off + 4.9)), 'Set + 10-%-Gutschein: Gutschein am Warenwert nach Set-Rabatt (kombinierbar)', q);
  await setze({ coupons: [{ code: 'P10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: false }, { code: 'G10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: true },
    { code: 'F5', type: 'fixed', value: 5, minOrder: r2(sub - 1), active: true, mitAktion: false }] });
  // Mindestbestellwert wie die Versandfreigrenze VOR dem Set-Rabatt (AGB § 14): Zwischensumme ≥ Mindestwert, Warenwert nach Set darunter → gilt
  q = await quote(trio, 'F5');
  check(q.coupon?.off === 5 && !q.couponError && q.setRabatt === off3 && near(q.total, r2(sub - off3 - 5 + 4.9)) && r2(sub - off3) < r2(sub - 1),
    'fester Gutschein mit Mindestbestellwert zwischen Setpreis und Summe: gilt (gemessen an der Zwischensumme vor dem Set-Rabatt — ein Set verdrängt keinen Gutschein)', q);
  await setze({ coupons: [{ code: 'P10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: false }, { code: 'G10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: true },
    { code: 'F5', type: 'fixed', value: 5, minOrder: r2(sub + 1), active: true, mitAktion: false }] });
  q = await quote(trio, 'F5');
  check(!q.coupon && q.couponError === `Gutschein „F5“ gilt erst ab einem Bestellwert von ${euroText(r2(sub + 1))} €.`, 'Zwischensumme unter dem Mindestbestellwert → Meldung (ohne „nach Set-Rabatt“)', q.couponError);
  q = await quote([...trio, I(D)], 'F5');
  check(q.coupon?.off === 5 && q.setRabatt === off3, 'mit einer weiteren Vase über dem Mindestbestellwert: Set-Rabatt und 5 € Gutschein');
  await setze({ pricing: { ...pricing0, shipping: { flat: 4.9, freeFrom: r2(sub - 1) } } });
  q = await quote(trio);
  check(q.shipping === 0 && near(q.total, r2(sub - off3)), 'Versandfreigrenze vor dem Set-Rabatt: Zwischensumme ≥ Grenze → versandfrei, auch wenn der Setpreis darunter liegt', q);
  await setze({ pricing: pricing0 });

  console.log('7b) Alter Kassen-Tab, Liste aus dem Warenkorb, Festpreis-Bremse, überlappende Sets');
  // Kassen-Tab von vor den Set-Preisen (cart.js mit kasseStand 2) rechnet ohne Set-Rabatt → Bitte ums Neuladen statt einer 409-Schleife
  const ohneSet = r2(sub + 4.9);
  for (const [stand, muster] of [[2, /^Die Kasse ist nicht mehr aktuell – bitte lade die Seite neu/], [3, /^Der Preis hat sich gerade geändert: Gesamt jetzt/]]) {
    const co = await req('POST', '/api/checkout', { customer: KUNDE, items: trio, payment: 'vorkasse', couponCode: null, beschaffenheit: true, mitSchluessel: true, kasseStand: stand, expectedTotal: ohneSet });
    check(co.status === 409 && co.json?.code === 'preis' && muster.test(co.json.error || ''), `kasseStand ${stand}, Betrag ohne Set-Rabatt (${ohneSet}) → 409 „${(co.json?.error || '').slice(0, 50)}…“`, co.json);
  }
  // „Warenkorb als Liste speichern“ → „Alle in den Warenkorb“: Galerie-ID bleibt (nur für einen freigegebenen Entwurf mit demselben Code)
  const li = await req('POST', '/api/list', { name: 'Trio-Liste', occasion: 'sonstiges', items: [...trio.map((it) => ({ code: it.code, qty: 1, galerieId: it.galerieId })), { code: D.code, qty: 1, galerieId: A.id }] });
  const lItems = li.json?.list?.items || [];
  check(li.status === 200 && lItems.length === 4 && lItems.slice(0, 3).every((it, i) => it.galerieId === trio[i].galerieId) && !('galerieId' in lItems[3]),
    'Liste aus dem Warenkorb: galerieId je Position gespeichert (fremde Galerie-ID zu anderem Code fällt weg)', lItems.map((it) => [it.code, it.galerieId]));
  const geladen = (await req('GET', `/api/list/${li.json?.code}`)).json?.list?.items || [];
  const ausListe = geladen.slice(0, 3).map((it) => ({ product: it.config.product || 'vase', qty: it.qty, saucer: false, config: it.config, color: it.config.color, colorName: farbName(it.config.color), code: it.code, ...(it.galerieId ? { galerieId: it.galerieId } : {}) }));
  q = await quote(ausListe);
  check(q.setRabatt === off3 && q.sets?.[0]?.name === 'Trio', 'aus der Liste zurück in den Warenkorb (lists.js toCart mit galerieId): Set-Rabatt bleibt', q.sets);
  const lj = lies('public/js/lists.js');
  check(/const listenPosten = \(it\) => \(\{ code: it\.code, qty: it\.qty \|\| 1, \.\.\.\(it\.galerieId \? \{ galerieId: it\.galerieId \} : \{\}\) \}\);/.test(lj)
    && /cartItems\.filter\(\(it\) => it\.code\)\.map\(listenPosten\)/.test(lj) && /\.\.\.\(it\.galerieId \? \{ galerieId: it\.galerieId \} : \{\}\),\s+\/\/ aus der Galerie gespeichert/.test(lj)
    && (lj.match(/\.map\(listenPosten\)/g) || []).length === 4, 'lists.js: Galerie-ID beim Speichern, Ändern, Kopieren und zurück in den Warenkorb');
  // Festpreis-Bremse am Server: „4,00“ statt „40,00“ → höchstens 50 % Set-Rabatt (Vorschau rot)
  const duoSub = (await quote([I(D), I(Ee)])).subtotal;
  check((await setze({ startseite: { sets: [SETS[0], { ...SETS[1], preis: { art: 'fest', wert: '4,00' } }, SETS[2]] } })).status === 200, 'fester Setpreis „4,00“ speichern (Tippfehler)');
  q = await quote([I(D), I(Ee)]);
  check(q.setRabatt === P.prozentAbzug(duoSub, 50) && near(q.total, r2(duoSub - q.setRabatt + 4.9)), `Duo fest 4,00 € bei ${duoSub} €: nur 50 % Set-Rabatt (${q.setRabatt})`, q);
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [D.id, Ee.id], preis: { art: 'fest', wert: '4,00' } });
  check(r.json?.gedeckelt === 50 && r.json.ersparnis === q.setRabatt, 'Vorschau meldet die Bremse (gedeckelt: 50)', r.json);
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [D.id, Ee.id], preis: { art: 'fest', wert: r2(duoSub - 1) } });
  check(r.json?.ok && !('gedeckelt' in r.json), 'Vorschau ohne Bremse bei einem üblichen Festpreis', r.json);
  r = await setze({ startseite: { sets: [SETS[0], { ...SETS[1], preis: { art: 'fest', wert: '1.000' } }, SETS[2]] } });
  check(r.status === 400 && r.json?.error === 'Set 2 – Preis: fester Setpreis ohne Tausenderpunkt (z. B. 1000,00).', 'fester Setpreis „1.000“ → 400 statt 1,00 €', r.json);
  // Überlappende Sets am Server: Duo (fest) vor Trio mit denselben zwei Entwürfen — der Trio-Warenkorb bekommt den Trio-Rabatt
  const abSumme = (await quote([I(A), I(B)])).subtotal;
  check((await setze({ startseite: { sets: [{ ...SETS[1], eintraege: [A.id, B.id], preis: { art: 'fest', wert: r2(abSumme - 1) } }, SETS[0], SETS[2]] } })).status === 200, 'Duo (A+B, fest Summe − 1 €) vor Trio speichern');
  q = await quote(trio);
  check(q.sets?.map((s) => s.name).join() === 'Trio' && q.setRabatt === off3 && near(q.total, r2(sub - off3 + 4.9)),
    'Duo (A+B) vor Trio (A+B+C, 10 %): Trio-Warenkorb → „Set-Rabatt „Trio““ wie beworben, nicht Duo', q.sets);
  const qBeide = await quote([I(A), I(A), I(B), I(B), I(C)]);   // getrennte Zeilen: ohne Mengenrabatt (der senkte die Summe unter den Festpreis)
  check(qBeide.sets?.map((s) => `${s.name}:${s.anzahl}`).join() === 'Duo:1,Trio:1', 'zwei A, zwei B, ein C: Duo und Trio je einmal (Admin-Reihenfolge)', qBeide.sets);
  P.setPricing((await req('GET', '/api/pricing')).json);
  const pr2 = P.getPricing(), lp2 = trio.map((it) => P.linePrice(it).line);
  check(near(P.setRabatte(pr2.sets, trio.map((it, i) => ({ gid: it.galerieId, qty: 1, line: lp2[i] }))).summe, q.setRabatt), 'Browser (pricing.js mit /api/pricing) rechnet dieselbe Aufteilung');
  await setze({ startseite: { sets: SETS } });
  await setze({ startseite: { sets: [SETS[0], { ...SETS[1], preis: { art: 'fest', wert: r2(duoSumme - 7.5) } }, SETS[2]] } });

  console.log('8) Browser = Server (pricing.js, cart.js in einer VM, Abschnitt „Sets“)');
  P.setPricing((await req('GET', '/api/pricing')).json); P.setColors(farben);
  const browser = (items) => {
    const lp = items.map((it) => P.linePrice(it)), sigs = P.getPricing().setEntwuerfe;
    return P.setRabatte(P.getPricing().sets, items.map((it, i) => ({ gid: it.galerieId && galerieSig({ ...it.config, product: it.product }, it.color) === sigs[it.galerieId] ? it.galerieId : null, qty: it.qty, line: lp[i].line })));
  };
  for (const [name, items] of [['Trio', trio], ['zwei Trios', [I(A, 2), I(B, 2), I(C, 2)]], ['Duo fest', [I(D), I(Ee)]], ['Doppel', [I(F, 2)]], ['Trio mit anderer Farbe', [I(A), I(B), I(C, 1, { color: 'senf' === C.config.color ? 'salbei' : 'senf' })]]]) {
    const s = (await quote(items)).setRabatt, b = browser(items).summe;
    check(near(s, b), `${name}: Browser ${b} = Server ${s}`);
  }
  // cart.js: totals(), setRabatteKorb(), setRowHTML() und checkoutTotals() aus dem echten Quelltext
  const cj = lies('public/js/cart.js');
  const fnQuelle = (src, name) => { const m = new RegExp(`\\n(?:async )?function ${name}\\(`).exec(src); if (!m) throw new Error(`cart.js: ${name} fehlt`); return src.slice(m.index + 1, src.indexOf('\n}\n', m.index + 1) + 2); };
  const zeile = (src, anfang) => { const i = src.indexOf(`\n${anfang}`); if (i < 0) throw new Error(`cart.js: ${anfang} fehlt`); return src.slice(i + 1, src.indexOf('\n', i + 1)); };
  const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ctx = { cart: [], coupon: null, pricing: () => P.getPricing(), gueltigerCoupon: () => ctx.coupon, esc, galerieSig, Math, Map, JSON, String, Number };
  for (const k of ['linePrice', 'summen', 'setRabatte', 'setRabattText', 'aktionFor', 'aktionScopeLabel', 'aktionProzentGueltig', 'fmt']) ctx[k] = P[k];
  vm.createContext(ctx);
  vm.runInContext([fnQuelle(cj, 'setRabatteKorb'), fnQuelle(cj, 'totals'), zeile(cj, 'const setRowHTML = '), fnQuelle(cj, 'checkoutTotals'), 'globalThis.setRowHTML = setRowHTML;'].join('\n'), ctx, { filename: 'cart.js (Auszug)' });
  ctx.cart = trio.map((it) => ({ ...it, sig: 'x' }));
  let t = ctx.totals();
  const qT = await quote(trio);
  check(near(t.setRabatt, qT.setRabatt) && near(t.total, qT.total) && t.sets[0].name === 'Trio' && t.setNamen.every((n) => n[0] === 'Trio'), `Warenkorb (cart.js totals): Set-Rabatt ${t.setRabatt}, Gesamt ${t.total} wie /api/quote`, t);
  const row = ctx.setRowHTML(t, 'ct-set');
  check(row.includes('<div class="ct-set"><span>🧺 Set-Rabatt „Trio“</span><b>−') && row.includes(P.fmt(qT.setRabatt)), 'Warenkorb-Zeile „🧺 Set-Rabatt „Trio“ −…“', row);
  ctx.cart = [...ctx.cart, { ...I(A), sig: 'y', galerieId: undefined }];
  check(ctx.totals().setNamen[3].length === 0, 'Vase ohne Galerie-ID im Warenkorb: ohne Set-Hinweis');
  ctx.cart = trio.map((it) => ({ ...it, sig: 'x' }));
  const qP = await quote(trio, 'P10');
  ctx.coupon = { code: 'P10', off: qP.coupon.off };
  t = ctx.checkoutTotals();
  check(near(t.total, qP.total), `Kasse (checkoutTotals) mit Gutschein: ${t.total} = Server ${qP.total}`);
  ctx.coupon = null;
  ss = (await req('GET', '/api/startseite')).json.sets;
  const setAnzeige = (set) => {   // wie ss-designs.js setPreis: gleiche Entwürfe zusammengefasst, linePrice der Galerie-Position
    const g = new Map();
    for (const e of set.eintraege) { const x = g.get(e.id); if (x) x.qty++; else g.set(e.id, { e, qty: 1 }); }
    return P.setPreisVon(set, [...g.values()].map(({ e, qty }) => ({ gid: e.id, qty, line: P.linePrice(I(e, qty)).line })));
  };
  for (const set of ss) {
    const items = [...new Map(set.eintraege.map((e) => [e.id, I(e, set.eintraege.filter((x) => x.id === e.id).length)])).values()];
    const qs = await quote(items), a = setAnzeige(set);
    check(near(a.setpreis, r2(qs.subtotal - qs.setRabatt)) && near(a.einzeln, qs.subtotal), `Abschnitt „Sets“ „${set.name}“: Setpreis ${a.setpreis} (einzeln ${a.einzeln}) = Warenkorb`, [a, qs.subtotal, qs.setRabatt]);
  }

  console.log('9) Set + Aktion');
  const jetzt = Date.now();
  check((await setze({ aktionen: [{ name: 'Testaktion', prozent: 20, start: new Date(jetzt - 3600e3).toISOString(), ende: new Date(jetzt + 3600e3).toISOString(), produkte: 'alle', muster: [], mengenrabatt: false, aktiv: true }] })).status === 200, 'Aktion −20 % auf alles anlegen');
  q = await quote(trio);
  const subA = r2(q.lines.reduce((s, l) => s + l.line, 0));
  check(q.lines.every((l) => l.aktionProzent === 20) && subA < sub && q.setRabatt === P.prozentAbzug(subA, 10), `Set-Rabatt vom Aktionspreis: 10 % von ${subA} = ${q.setRabatt}`, q);
  check((await quote(trio, 'P10')).couponError?.includes('nicht mit der Aktion') && (await quote(trio, 'G10')).coupon?.off === P.prozentAbzug(r2(subA - q.setRabatt), 10),
    'während der Aktion: nicht kombinierbarer Gutschein abgelehnt, kombinierbarer am Warenwert nach Set-Rabatt');
  P.setPricing((await req('GET', '/api/pricing')).json);
  check(near(browser(trio).summe, q.setRabatt), 'Browser = Server auch während der Aktion');
  const aAnz = setAnzeige(ss[0]);
  check(near(aAnz.setpreis, r2(subA - q.setRabatt)), `Abschnitt „Sets“ während der Aktion: Setpreis ${aAnz.setpreis} wie im Warenkorb`);
  await setze({ aktionen: [] });
  P.setPricing((await req('GET', '/api/pricing')).json);

  console.log('10) Admin-Vorschau (/api/admin/set-vorschau)');
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [A.id, B.id, C.id], preis: { art: 'prozent', wert: 10 } });
  check(r.json?.ok && r.json.einzeln === sub && r.json.ersparnis === off3 && r.json.setpreis === r2(sub - off3) && r.json.aktion === null, 'Vorschau 10 %: wie die Kasse', r.json);
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [A.id, B.id, C.id], preis: { art: 'fest', wert: '79,00' } });
  check(r.json?.ok && r.json.ersparnis === Math.max(0, r2(sub - 79)) && r.json.setpreis === Math.min(sub, 79), 'Vorschau fester Setpreis 79,00 (auch ungespeichert)', r.json);
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [A.id, B.id], preis: { art: 'fest', wert: 9999 } });
  check(r.json?.ok && r.json.ersparnis === 0 && r.json.setpreis === r.json.einzeln, 'Vorschau: fester Setpreis über der Summe → keine Ersparnis (wirkt nicht)', r.json);
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [F.id, F.id], preis: { art: 'prozent', wert: 20 } });
  check(r.json?.ok && r.json.ersparnis === qF2.setRabatt, 'Vorschau Doppel (derselbe Entwurf zweimal, Mengenrabatt) wie die Kasse', r.json);
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [A.id, B.id], preis: { art: 'prozent', wert: 0 } });
  check(r.status === 200 && r.json?.ungueltig === 'Set-Rabatt als ganze Zahl von 1 bis 50 %.', 'Vorschau mit ungültiger Regel → Meldung wie beim Speichern (200: die Vorschau läuft beim Tippen)', r.json);
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [A.id], preis: { art: 'prozent', wert: 10 } });
  check(r.json?.ok && /zwei Entwürfe/.test(r.json.fehlt || ''), 'Vorschau mit einem Entwurf → Hinweis', r.json);
  r = await req('POST', '/api/admin/set-vorschau', { eintraege: [A.id, B.id], preis: { art: 'prozent', wert: 10 } });
  check(r.status === 401, 'Vorschau ohne Anmeldung → 401');

  console.log('11) Bestellung, Rechnung, Mail, CSV');
  const b = await bestelle(trio, 'P10');
  check(!!b.complete?.ok, 'Trio mit P10 bestellt und abgeschlossen', b.fehler?.json || b.complete);
  const o = order(b.orderId);
  check(o.setRabatt === off3 && o.sets?.length === 1 && o.sets[0].name === 'Trio' && near(o.lines.reduce((s, l) => s + (l.setOff || 0), 0), off3) && o.total === b.quote.total
    && o.coupon.off === P.prozentAbzug(r2(sub - off3), 10), 'order.json: sets, setRabatt, setOff je Zeile, Gutschein und Gesamt wie die Kasse', { sets: o.sets, setRabatt: o.setRabatt, total: o.total });
  const rechnung = readFileSync(path.join(ORDERS, b.orderId, 'rechnung.html'), 'utf8');
  const rt = text(rechnung);
  check(rt.includes(`Set-Rabatt „Trio“ −${euroText(off3)} €`) && rt.indexOf('Set-Rabatt') < rt.indexOf('Gutschein „P10“') && rt.includes(`Gesamtbetrag ${euroText(o.total)} €`),
    'Rechnung: Zeile „Set-Rabatt „Trio““ vor dem Gutschein, Gesamtbetrag = Bestellung', rt.slice(rt.indexOf('Zwischensumme'), rt.indexOf('Zwischensumme') + 220));
  const pdfText = (() => { try { return htmlToPdf(rechnung).text; } catch (err) { return `Fehler: ${err.message}`; } })();
  const pdf = await req('GET', `/orders/${b.orderId}/rechnung.pdf?k=${b.accessKey}`);
  check(pdf.status === 200 && pdf.text.startsWith('%PDF') && existsSync(path.join(ORDERS, b.orderId, 'rechnung.pdf')) && /Set-Rabatt „Trio“\n−/.test(pdfText),
    'Rechnung als PDF (aus derselben HTML-Fassung gesetzt): Set-Rabatt steht im Text', pdfText.slice(pdfText.indexOf('Zwischensumme') - 10, pdfText.indexOf('Zwischensumme') + 200));
  const d1 = (await admin('GET', '/api/admin/data')).json;
  const m = orderConfirmation({ order: o, settings: d1.settings, baseUrl: base });
  check(m.text.includes(`Set-Rabatt „Trio“: −${euroText(off3)} €`) && text(m.html).includes('Set-Rabatt „Trio“') && setRabattZeilen(o)[0].off === off3, 'Bestätigungsmail: Set-Rabatt in HTML und Text', m.text.slice(m.text.indexOf('Zwischensumme'), m.text.indexOf('Zwischensumme') + 160));
  const o2 = { ...o, sets: [{ ...o.sets[0], anzahl: 2 }] };
  check(setRabattZeilen(o2)[0].label === 'Set-Rabatt „Trio“ (2×)' && setRabattZeilen({ lines: [] }).length === 0, 'mehrere Stück: „(2×)“; Bestellungen ohne Set: keine Zeile');
  check(d1.orders.find((x) => x.orderId === b.orderId)?.setRabatt === off3, 'Admin-Daten: Bestellung mit setRabatt (Summen im Admin)');
  const csv = await admin('GET', '/api/admin/orders.csv');
  const zeileCsv = csv.text.split('\n').find((l) => l.startsWith(`"${b.orderId}"`))?.split(';') || [];
  check(zeileCsv.at(-1) === `"${euroText(off3)}"`, 'CSV: Spalte „Set-Rabatt“', zeileCsv.at(-1));
  const bOhne = await bestelle([I(A), I(B)]);
  check(!('sets' in order(bOhne.orderId)) && !order(bOhne.orderId).lines.some((l) => 'setOff' in l), 'Bestellung ohne Set: weder sets noch setOff (ältere Struktur)');
  // Ein mitgeschicktes setOff zählt nie
  q = await quote([{ ...I(A), setOff: 20 }, I(B)]);
  check(q.setRabatt === 0 && q.lines[0].setOff === 0, 'setOff aus dem Browser wird überschrieben');

  console.log('12) Entwurf nicht mehr freigegeben');
  check((await admin('POST', '/api/admin/galerie', { id: C.id, aktion: 'verstecken' })).json?.ok, 'Entwurf C verstecken');
  check((await quote(trio)).setRabatt === 0, 'Trio mit verstecktem Entwurf → kein Set-Rabatt');
  pr = (await req('GET', '/api/pricing')).json;
  ss = (await req('GET', '/api/startseite')).json.sets;
  check(!pr.sets.some((s) => s.id === 'trio0001') && ss[0].eintraege.length === 2 && ss[0].preis.art === 'summe', '/api/pricing ohne das Trio, /api/startseite zeigt es mit zwei Vasen und ohne Setpreis', { sets: pr.sets, trio: ss[0].preis });
  r = await admin('POST', '/api/admin/set-vorschau', { eintraege: [A.id, B.id, C.id], preis: { art: 'prozent', wert: 10 } });
  check(/Nicht \(mehr\) freigegeben/.test(r.json?.fehlt || ''), 'Vorschau nennt den nicht freigegebenen Entwurf', r.json);
  check((await admin('POST', '/api/admin/galerie', { id: C.id, aktion: 'freigeben' })).json?.ok && (await quote(trio)).setRabatt === off3, 'wieder freigegeben → Set-Rabatt gilt wieder');
} catch (err) {
  fail++;
  console.log('  ✗ Abbruch:', err?.stack || err);
  console.log(serverLog().slice(-3000));
} finally {
  if (child) child.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 300));
  rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
