#!/usr/bin/env node
// formsam — Prüfung Empfehlungsprogramm „Empfehlen & verdienen“ und abschaltbarer Druckdatei-Download.
//   node tools/test-empfehlung.mjs   → Exit 0/1
//
// Teil 1 ohne Server: lib/empfehlung.js (Code, Anzeigename, Einstellungen, Provision je Position, Status aus der Bestellung, Summen,
// Maskierung), Mail-Vorlagen und Rechtstexte (/mitmachen, Datenschutz-Abschnitte, Download-Sätze nach Einstellung).
// Teil 2 mit eigener Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/test-empfehlung/, freier Port, TRUST_PROXY=1 — jede Anfrage
// mit eigener erfundener Absenderadresse) und Fake-SMTP in diesem Prozess: Teilnahme, ?ref-Prüfroute, Selbstempfehlung, Provisionen
// (Link, Galerie über von Hand gesetztes line.galerie, Vorrang Galerie, Satz-Schnappschuss, Grundlage mit Gutschein/Guthaben/Versand,
// Regelbesteuerung netto), Status je Bestellzustand samt Haltefrist (Datum in der Bestellung, Haltefrist festgehalten), Storno/
// Teilgutschrift (Bezug: Preis der Vasen), Auszahlung (Mindestbetrag, Guthaben-Code, Markieren, Löschfrist der Bankdaten nach Neustart),
// Programm aus (verdiente Provision bleibt auszahlbar), Sperre und gelöschtes Konto (Auszahlung vom Admin angelegt), Datenauskunft ohne
// Daten Dritter, Anzeigename (Marke, Domains, Admin ändert), Plus-Adresse, STL-Einstellung (Route, Texte), Rechtsseite /mitmachen.
// Es geht nie eine Mail nach draußen; alle Personen und Firmendaten sind erfunden.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-empfehlung');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-empfehlung-admin';
const PUBLIC = 'https://shop.example.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 900) : ''}`);
  return false;
}
const cent = (v) => Math.round((Number(v) + Math.sign(Number(v)) * 1e-9) * 100) / 100;
/** Beträge kommen mit geschütztem Leerzeichen vor dem € (toLocaleString) — für Vergleiche einfache Leerzeichen */
const sp = (t) => String(t ?? '').replace(/\u00a0/g, ' ');

const E = await import(path.join(ROOT, 'lib/empfehlung.js'));
const T = await import(path.join(ROOT, 'lib/mail-templates.js'));
const L = await import(path.join(ROOT, 'lib/legal.js'));
const P = await import(path.join(ROOT, 'public/js/pricing.js'));

// ---------------------------------------------------------------------------
// Teil 1: Regeln ohne Server
// ---------------------------------------------------------------------------
console.log('\n— Code, Anzeigename, Einstellungen (lib/empfehlung.js)');
{
  check(E.codeNorm('abc-2345') === 'ABC2345' && E.codeNorm(' K7P 3QXA ') === 'K7P3QXA' && E.codeNorm('mia-10') === 'MIA10' && E.codeNorm('Mia 10') === 'MIA10'
    && E.codeNorm('ANNA') === 'ANNA' && E.codeNorm('ABC1234') === 'ABC1234' && E.codeNorm('7DY-6VTW') === '7DY6VTW' && E.codeNorm('X'.repeat(20)) === 'X'.repeat(20)
    && E.codeNorm('ABC') === '' && E.codeNorm('X'.repeat(21)) === '' && E.codeNorm('MIA_10') === '' && E.codeNorm('MÜLLER') === '' && E.codeNorm('<script>') === '' && E.codeNorm(null) === '',
  'Code: Normalform 4–20 Zeichen A–Z/0–9 (Groß/Klein, Leerzeichen, Bindestriche zählen nicht; 7-Zeichen-Codes bleiben gültig; _, Umlaute → ungültig)');
  check(E.codeEigenAus('mia-10').code === 'MIA10' && E.codeEigenAus(' Sommer Mia 2026 ').code === 'SOMMERMIA2026' && E.codeEigenAus('ANNA').code === 'ANNA'
    && ['12345', 'GH-1234', 'GS2026', 'gh12', 'MIA_10', 'Müller', 'Straße', 'ABC', 'X'.repeat(21), 'MIA.10', 42, null].every((v) => !!E.codeEigenAus(v).error)
    && /reserviert/.test(E.codeEigenAus('GS2026').error) && /mindestens ein Buchstabe/.test(E.codeEigenAus('12345').error), 'eigener Code: 4–20, mindestens ein Buchstabe, nicht GH/GS, andere Zeichen → Fehler statt still entfernt');
  check(E.codeSchluessel('mia-10') === 'MIA10' && E.codeSchluessel('MIA_10') === 'MIA10' && E.codeSchluessel(' Mia 10 ') === 'MIA10' && E.codeSchluessel('GH-ABCD-EFGH') === 'GHABCDEFGH',
    'Schlüssel für den Vergleich mit Gutscheinen: ohne Leerzeichen, - und _');
  let n = 0;
  const c = E.neuerCode((x) => x === 'AAAAAAA', () => (n++ < 7 ? 0 : 1));
  check(c.length === 7 && c !== 'AAAAAAA' && [...c].every((ch) => E.CODE_ZEICHEN.includes(ch)), 'neuer Code: 7 Zeichen, belegter Code wird übersprungen', c);
  const zug = (folge, rest) => { const z = [...folge]; return () => (z.length ? z.shift() : rest); };
  const ohneGH = E.neuerCode(() => false, zug([6, 7, 0, 0, 0, 0, 0, 6, 15, 0, 0, 0, 0, 0], 2));
  check(E.CODE_ZEICHEN[6] === 'G' && E.CODE_ZEICHEN[7] === 'H' && E.CODE_ZEICHEN[15] === 'S' && ohneGH === 'CCCCCCC', 'neuer Code beginnt nie mit GH/GS (Guthaben-/Gutschrift-Form) – „GHAAAAA“ und „GSAAAAA“ übersprungen', ohneGH);
  check(E.codeLesbar('ABC2345') === 'ABC-2345' && E.codeLesbar('MIA10') === 'MIA10' && E.codeLesbar('ABC2345', { eigen: true }) === 'ABC2345' && E.codeLesbar('ABC1234') === 'ABC1234',
    'Code lesbar: Zufallscode ABC-2345, eigener Code wie gespeichert');
  check(E.aliasAus('  Anna   Beispiel ').alias === 'Anna Beispiel' && E.aliasAus('Jo').alias === 'Jo', 'Anzeigename: Leerraum zusammengefasst, 2 Zeichen reichen');
  check(['A', 'x'.repeat(31), '<b>Anna</b>', 'anna@example.de', 'www.spam.de', 'http://x.de', 42, '​​'].every((v) => E.aliasAus(v).error), 'Anzeigename: zu kurz/lang, < >, @, Links, kein Text → Fehler');
  check(E.aliasAus('Anna‮Tom').alias === 'Anna Tom', 'Anzeigename ohne Bidi-/Formatzeichen');
  check(['formsam', 'formsam Team', 'Form Sam', 'f.o.r.m.s.a.m', 'Team FORMSAM', 'formsam.com', 'meinshop.de', 'shop.example'].every((v) => E.aliasAus(v).error)
    && E.aliasAus('Paula', { marken: ['Paula Probe'] }).alias === 'Paula' && !!E.aliasAus('Paula Probe', { marken: ['formsam', 'Paula Probe'] }).error,
  'Anzeigename: nicht der Name des Shops (auch getrennt geschrieben), keine Domains wie „meinshop.de“; weitere Marken übergebbar');
  check(['St. Pauli', 'Anna B.', 'Paula 2.0', 'Café Ella', 'Jo'].every((v) => E.aliasAus(v).alias === v), 'Anzeigename: Punkt mit Leerzeichen, Abkürzung, Zahl bleiben erlaubt');
  check(E.mailKern(' Anna+Shop@Example.TEST ') === 'anna@example.test' && E.mailKern('a.n.na+x@googlemail.com') === 'anna@gmail.com' && E.mailKern('a.nna@example.test') === 'a.nna@example.test'
    && E.mailKern('+a@b.de') === '+a@b.de', 'mailKern: ohne +Zusatz, Gmail ohne Punkte (nur dort), klein');
  const st = E.einstellungenLaden(undefined);
  check(st.aktiv === false && st.prozent === 10 && st.prozentGalerie === 10 && st.halteTage === 30 && st.mindestAuszahlung === 25 && st.linkFuerAlle === false, 'Standard: aus, 10 %, 10 %, 30 Tage, 25 €, Link nur für Freigeschaltete', st);
  check(E.einstellungenLaden({ linkFuerAlle: 'ja' }).linkFuerAlle === false && E.einstellungenLaden({ linkFuerAlle: true }).linkFuerAlle === true
    && E.einstellungenAus({ linkFuerAlle: true }, {}).linkFuerAlle === true && E.einstellungenAus({ prozent: 12 }, { linkFuerAlle: true }).linkFuerAlle === true,
  'linkFuerAlle: nur true zählt, fehlendes Feld behält den Stand');
  check(E.BEDINGUNGEN_FASSUNG === '2026-12-01' && E.rabattAus('12,5') === 12.5 && E.rabattAus(0) === 0 && [51, -1, 'x', 1.234, true].every((v) => { try { E.rabattAus(v); return false; } catch (err) { return err.httpCode === 400 && /Rabatt für Besteller/.test(err.message); } }),
    'Fassung 2026-12-01; Rabatt für Besteller 0–50 % (Komma, zwei Nachkommastellen)');
  check(E.einstellungenLaden({ aktiv: 'ja', prozent: 99, halteTage: -3, mindestAuszahlung: 'x' }).aktiv === false && E.einstellungenLaden({ prozent: 99 }).prozent === 50
    && E.einstellungenLaden({ halteTage: -3 }).halteTage === 0 && E.einstellungenLaden({ mindestAuszahlung: 'x' }).mindestAuszahlung === 25, 'Laden: geklemmt bzw. Standard (Bestand läuft ohne Handarbeit)');
  const fehler = (p) => { try { E.einstellungenAus(p, {}); return null; } catch (e) { return e; } };
  check([{ aktiv: 'ja' }, { prozent: 51 }, { prozent: -1 }, { prozent: 10.123 }, { prozentGalerie: 'zehn' }, { halteTage: 1.5 }, { halteTage: 400 }, { mindestAuszahlung: 1000.01 }, { mindestAuszahlung: 2.555 }, { linkFuerAlle: 'ja' }]
    .every((p) => fehler(p)?.httpCode === 400), 'Admin: ungültige Werte → 400');
  const ok = E.einstellungenAus({ aktiv: true, prozent: '12,5', halteTage: 14 }, { prozentGalerie: 7 });
  check(ok.aktiv && ok.prozent === 12.5 && ok.prozentGalerie === 7 && ok.halteTage === 14 && ok.mindestAuszahlung === 25, 'Admin: Komma-Zahl, fehlende Felder behalten den Stand', ok);
  check(E.ibanGueltig('DE89 3704 0044 0532 0130 00') && !E.ibanGueltig('DE89 3704 0044 0532 0130 01') && !E.ibanGueltig('XX'), 'IBAN-Prüfziffer');
  check(E.maskIban('DE89370400440532013000') === 'DE•• •••• •••• 3000' && E.maskEmail('anna@example.de') === 'an•••@example.de', 'Maskierung IBAN / PayPal-Adresse');
}

console.log('\n— Provision je Position');
{
  const tn = { a: { userId: 'u-a', email: 'anna@example.test', prozent: null }, g: { userId: 'u-g', email: 'greta@example.test', prozent: null }, s: { userId: 'u-s', email: 's@example.test', prozent: 20 } };
  const empfaenger = (id) => ({ 'u-a': tn.a, 'u-g': tn.g, 'u-s': tn.s }[id] || null);
  const basisOrder = (extra = {}) => ({
    userId: null, customer: { email: 'kunde@example.test' }, steuer: { kleinunternehmer: true, satz: 19 },
    lines: [{ line: 30 }, { line: 10 }], subtotal: 40, shipping: 4.9, total: 44.9, coupon: null, empfehlung: { code: 'AAAAAAA', userId: 'u-a' }, ...extra,
  });
  let p = E.provisionenBerechnen(basisOrder(), { empfaenger, prozentLink: 10, prozentGalerie: 15 });
  check(p.length === 2 && p[0].art === 'link' && p[0].basis === 30 && p[0].betrag === 3 && p[1].betrag === 1 && p.every((x) => x.userId === 'u-a' && x.prozent === 10),
    'Link: 10 % je Position, ohne Versand', p);
  p = E.provisionenBerechnen(basisOrder({ coupon: { code: 'ZEHN', type: 'percent', value: 10, off: 4 } }), { empfaenger, prozentLink: 10 });
  check(p[0].basis === 27 && p[1].basis === 9 && p[0].betrag === 2.7 && p[1].betrag === 0.9, 'Rabatt-Gutschein anteilig nach Positionspreis', p);
  p = E.provisionenBerechnen(basisOrder({ lines: [{ line: 10 }, { line: 10 }, { line: 10 }], subtotal: 30, coupon: { off: 1, type: 'fixed' } }), { empfaenger, prozentLink: 10 });
  check(cent(p.reduce((s, x) => s + (10 * 3 - x.basis * 3) / 3, 0)) === 1 && p[2].basis === 9.66, 'Rabatt-Rest des Rundens auf der letzten Position (Σ = Gutschein)', p.map((x) => x.basis));
  p = E.provisionenBerechnen(basisOrder({ coupon: { code: 'GH-AAAA-BBBB', type: 'fixed', off: 40, guthaben: true }, total: 4.9 }), { empfaenger, prozentLink: 10 });
  check(p[0].basis === 30 && p[1].basis === 10, 'Guthaben mindert die Grundlage nicht (Zahlungsmittel)', p);
  p = E.provisionenBerechnen(basisOrder({ steuer: { kleinunternehmer: false, satz: 19 } }), { empfaenger, prozentLink: 10 });
  check(p[0].basis === 25.21 && p[0].betrag === 2.52 && p[1].basis === 8.4 && p[1].betrag === 0.84, 'Regelbesteuerung: Grundlage netto (÷ 1,19)', p);
  p = E.provisionenBerechnen(basisOrder({ lines: [{ line: 30, galerie: { id: 'g1', ownerUserId: 'u-g' } }, { line: 10 }] }), { empfaenger, prozentLink: 10, prozentGalerie: 15 });
  check(p[0].art === 'galerie' && p[0].userId === 'u-g' && p[0].prozent === 15 && p[0].betrag === 4.5 && p[1].art === 'link' && p[1].userId === 'u-a',
    'Galerie-Position an den Ersteller (Galerie-Satz) vor dem Link, übrige an den Empfehler', p);
  p = E.provisionenBerechnen(basisOrder({ empfehlung: null, lines: [{ line: 30, galerie: { id: 'g1', ownerUserId: 'u-g' } }, { line: 10 }] }), { empfaenger, prozentGalerie: 15 });
  check(p.length === 1 && p[0].art === 'galerie', 'nur Galerie, ohne Link: eine Provision', p);
  p = E.provisionenBerechnen(basisOrder({ lines: [{ line: 30, galerie: { id: 'g1', ownerUserId: 'u-unbekannt' } }] }), { empfaenger, prozentLink: 10, prozentGalerie: 15 });
  check(p.length === 1 && p[0].art === 'link', 'Ersteller kein aktiver Teilnehmer → Position zählt für den Link', p);
  p = E.provisionenBerechnen(basisOrder({ userId: 'u-g', lines: [{ line: 30, galerie: { id: 'g1', ownerUserId: 'u-g' } }] }), { empfaenger, prozentLink: 10, prozentGalerie: 15 });
  check(p.length === 1 && p[0].art === 'link' && p[0].userId === 'u-a', 'eigener Entwurf des Bestellers: keine Galerie-Provision, Link zählt', p);
  check(E.provisionenBerechnen(basisOrder({ customer: { email: 'ANNA@example.test' } }), { empfaenger }).length === 0
    && E.provisionenBerechnen(basisOrder({ userId: 'u-a' }), { empfaenger }).length === 0, 'Selbstempfehlung (gleiche E-Mail oder gleiches Konto) → keine Provision');
  check(E.provisionenBerechnen(basisOrder({ customer: { email: 'anna+zweit@example.test' } }), { empfaenger }).length === 0, 'Selbstempfehlung über Plus-Adresse derselben Mailbox → keine Provision');
  p = E.provisionenBerechnen(basisOrder(), { empfaenger, halteTage: 21 });
  check(p.every((x) => x.halteTage === 21) && E.provisionenBerechnen(basisOrder(), { empfaenger }).every((x) => x.halteTage === 30), 'Haltefrist wird je Provision festgehalten (Standard 30)', p);
  p = E.provisionenBerechnen(basisOrder({ empfehlung: { userId: 'u-s' } }), { empfaenger, prozentLink: 10 });
  check(p[0].prozent === 20 && p[0].betrag === 6, 'eigener Satz des Teilnehmers vor dem Standard', p);
  check(E.provisionenBerechnen(basisOrder({ lines: [{ line: 0 }] }), { empfaenger }).length === 0, 'Betrag 0 → keine Provision (nie negativ)');
}

console.log('\n— Zwei Stufen: Freischaltung, Bestand, Link-Provision (lib/empfehlung.js)');
{
  const JETZT = '2026-12-01T08:00:00.000Z', ALT = '2026-11-29T10:00:00.000Z';
  const bestand = { code: 'ABC2345', aktiv: true, prozent: null, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', alias: 'Anna', gesperrt: false };
  let r = E.teilnahmeLaden(bestand, { jetzt: JETZT });
  check(r.geaendert && r.uebernommen === 1 && JSON.stringify(r.e.partner) === JSON.stringify({ seit: ALT, von: '', rabatt: 0, mitAktion: false, mailAt: null, bestand: true }) && r.e.zustimmungAt === ALT,
    'Bestand aktiv → freigeschaltet (bestand, Rabatt 0), zugestimmt zum Zeitpunkt der Teilnahme', r.e);
  check(!E.teilnahmeLaden(r.e, { jetzt: JETZT }).geaendert, 'zweiter Lauf ändert nichts (idempotent)');
  r = E.teilnahmeLaden({ ...bestand, aktiv: false, beendetAt: ALT, beigetretenAt: 'kaputt' }, { jetzt: JETZT });
  check(r.e.partner === null && r.uebernommen === 0 && r.e.zustimmungAt === JETZT, 'beendete Teilnahme → partner null (Zustimmung ohne gültige Zeit → jetzt)', r.e);
  r = E.teilnahmeLaden({ ...bestand, bedingungenFassung: '' }, { jetzt: JETZT });
  check(r.e.zustimmungAt === null, 'ohne gespeicherte Fassung → keine Zustimmung');
  const schon = { ...bestand, partner: { seit: JETZT, von: 'Inhaber', rabatt: 10, mitAktion: true, mailAt: null }, zustimmungAt: null };
  check(!E.teilnahmeLaden(schon).geaendert && !E.teilnahmeLaden({ ...bestand, partner: null, zustimmungAt: null }).geaendert, 'vorhandene Freischaltung bzw. partner null bleibt unverändert');
  r = E.teilnahmeLaden({ ...bestand, partner: { seit: JETZT, von: 'A'.repeat(200), rabatt: 99, mitAktion: 'ja', mailAt: 5, bestand: 'ja' }, alteCodes: ['abc-2345', 'x', 'ABC2345', 7], codeEigen: 1, partnerBeendet: { at: 'nie' } });
  check(r.e.partner.seit === JETZT && r.e.partner.von.length === 80 && r.e.partner.rabatt === 0 && r.e.partner.mitAktion === false && r.e.partner.mailAt === null && !('bestand' in r.e.partner)
    && JSON.stringify(r.e.alteCodes) === '["ABC2345"]' && !('codeEigen' in r.e) && !('partnerBeendet' in r.e) && !E.teilnahmeLaden(r.e).geaendert,
  'kaputte Felder normalisiert (Rabatt außerhalb 0–50 → 0 %, nie der Höchstwert; Zeiten, alte Codes, Flags), danach stabil', r.e);
  check(r.warnungen.some((w) => /Rabatt der Freischaltung unlesbar \(99\)/.test(w)), 'Rabatt 99 → Warnung im Protokoll', r.warnungen);
  for (const [roh, wort] of [[1e9, '1e9'], [-5, '−5'], ['10', 'Text „10“'], [NaN, 'NaN'], [null, 'null']]) {
    const x = E.teilnahmeLaden({ ...bestand, partner: { seit: JETZT, rabatt: roh } });
    check(x.e.partner?.rabatt === 0 && x.warnungen.length === 1 && E.kaeuferRabatt(x.e) === 0, `Rabatt ${wort} → 0 % mit Warnung (kein Käufer-Rabatt)`, x);
  }
  check(E.teilnahmeLaden({ ...bestand, partner: { seit: JETZT, rabatt: 12.5 } }).warnungen.length === 0 && E.teilnahmeLaden({ ...bestand, partner: { seit: JETZT, rabatt: 0 } }).warnungen.length === 0
    && E.teilnahmeLaden({ ...bestand, partner: { seit: JETZT } }).warnungen.length === 0, 'gültiger Rabatt (12,5 / 0 / ohne Feld): keine Warnung');
  r = E.teilnahmeLaden({ ...bestand, partner: 'kaputt' });
  check(r.e.partner === null && r.warnungen.length === 1, 'unlesbare Freischaltung → null mit Warnung');
  r = E.teilnahmeLaden({ ...bestand, partner: {} });
  check(r.e.partner === null && r.warnungen.length === 1 && !E.linkErlaubt(r.e, { aktiv: true }), 'partner {} (ohne Zeitpunkt) → null mit Warnung, kein Link', r.e);
  r = E.teilnahmeLaden({ ...bestand, partner: { seit: 'nie', rabatt: 10 } });
  check(r.e.partner === null && r.warnungen.length === 1, 'partner ohne gültiges seit und ohne bestand → null mit Warnung');
  r = E.teilnahmeLaden({ ...bestand, partner: { seit: null, bestand: true, rabatt: 0 } });
  check(r.e.partner?.bestand === true && r.warnungen.length === 0, 'Bestand ohne seit bleibt (Migration von vor den Partner-Links)', r.e);
  check(E.partnerNorm({}) === null && E.partnerNorm([]) === null && E.partnerNorm({ seit: JETZT })?.rabatt === 0, 'partnerNorm: {} und [] sind keine Freischaltung');
  check(E.partnerNorm({ seit: JETZT, rabatt: 0, mitAktion: true }).mitAktion === false && E.partnerNorm({ seit: JETZT, rabatt: 10, mitAktion: true }).mitAktion === true
    && E.partnerNorm({ seit: JETZT, rabatt: 1e9, mitAktion: true }).mitAktion === false, 'partnerNorm: „mit Aktion kombinierbar“ nur mit Rabatt (auch nach einem auf 0 % gesetzten Rabatt)');
  r = E.teilnahmeLaden({ ...bestand, code: null }, { jetzt: JETZT });
  check(r.e.partner === null && r.uebernommen === 0, 'aktive Teilnahme ohne gültigen Code (hatte nie einen Link) → kein Bestand', r.e);
  r = E.teilnahmeLaden({ ...bestand, code: 'x' }, { jetzt: JETZT });
  check(r.e.partner === null && r.uebernommen === 0, 'aktive Teilnahme mit ungültigem Code → kein Bestand');
  r = E.teilnahmeLaden({ ...bestand, alteCodes: Array.from({ length: 53 }, (_, i) => `CODE${String(i).padStart(3, '0')}`) });
  check(r.e.alteCodes.length === 50 && r.ueberlauf.join() === 'CODE000,CODE001,CODE002' && r.e.alteCodes[0] === 'CODE003', 'mehr als 50 alte Codes: die ältesten als Überlauf (Prüfsumme im Server)', r.ueberlauf);
  check(E.teilnahmeLaden(null).e === null && E.teilnahmeLaden('x').geaendert === false, 'kein Objekt → unverändert');
  const s = { aktiv: true, linkFuerAlle: false }, p = { ...bestand, partner: { seit: JETZT, rabatt: 10 } };
  check(E.linkErlaubt(p, s) && !E.linkErlaubt({ ...p, partner: null }, s) && E.linkErlaubt({ ...p, partner: null }, { ...s, linkFuerAlle: true }) && !E.linkErlaubt(p, { ...s, aktiv: false })
    && !E.linkErlaubt({ ...p, gesperrt: true }, s) && !E.linkErlaubt({ ...p, aktiv: false }, s) && !E.linkErlaubt({ ...p, code: 'x' }, s), 'linkErlaubt: freigeschaltet oder „Link für alle“; nie bei Programm aus, gesperrt, beendet, ohne gültigen Code');
  check(E.kaeuferRabatt(p) === 10 && E.kaeuferRabatt({ ...p, partner: null }) === 0 && E.kaeuferRabatt({ partner: { rabatt: '10' } }) === 0 && E.kaeuferRabatt(null) === 0, 'kaeuferRabatt: nur Freigeschaltete');
  const arten = [];
  const prov = E.provisionenBerechnen({ customer: { email: 'k@example.test' }, lines: [{ line: 30, galerie: { id: 'g', ownerUserId: 'u-g' } }, { line: 10 }], empfehlung: { code: 'ABC2345', userId: 'u-l' } },
    { empfaenger: (id, art) => { arten.push(`${id}:${art}`); return art === 'link' ? null : { userId: id, email: `${id}@example.test`, prozent: null }; }, prozentLink: 10, prozentGalerie: 15 });
  check(prov.length === 1 && prov[0].art === 'galerie' && arten.includes('u-g:galerie') && arten.includes('u-l:link'), 'provisionenBerechnen fragt empfaenger(id, art): ohne gültigen Link keine Link-Provision, Galerie bleibt', { prov, arten });
}

console.log('\n— Status aus der Bestellung');
{
  const now = Date.parse('2026-12-01T12:00:00Z');
  const o = (extra = {}) => ({ status: 'neu', paymentStatus: 'offen', lines: [{ line: 40 }], total: 40, completedAt: '2026-11-01T10:00:00Z', history: [], ...extra });
  const prov = { betrag: 4, userId: 'u-a' };
  const s = (x, opts = {}) => E.provisionStatus(x, prov, { halteTage: 30, now, ...opts });
  check(s(o()).status === 'vorgemerkt' && s(o({ status: 'bezahlt', paymentStatus: 'bezahlt' })).status === 'vorgemerkt', 'abgeschlossen bzw. bezahlt, nicht versendet → vorgemerkt');
  check(s(o({ status: 'versendet', shippedAt: '2026-11-20T10:00:00Z' })).status === 'vorgemerkt', 'versendet, aber nicht bezahlt → vorgemerkt');
  const w = s(o({ status: 'versendet', paymentStatus: 'bezahlt', shippedAt: '2026-11-20T10:00:00Z' }));
  check(w.status === 'wartet' && w.frei === '2026-12-20T10:00:00.000Z' && w.betrag === 4, 'versendet + bezahlt → wartet bis Versand + 30 Tage', w);
  check(s(o({ status: 'abgeschlossen', paymentStatus: 'bezahlt', shippedAt: '2026-10-20T10:00:00Z' })).status === 'auszahlbar', 'Haltefrist vorbei → auszahlbar');
  check(s(o({ status: 'abgeschlossen', paymentStatus: 'bezahlt', shippedAt: null, history: [{ at: '2026-10-20T10:00:00Z', status: 'abgeschlossen' }] })).status === 'auszahlbar', 'ohne shippedAt: Zeitpunkt aus der Historie');
  check(s(o({ status: 'versendet', paymentStatus: 'bezahlt', shippedAt: '2026-11-30T10:00:00Z' }), { halteTage: 0 }).status === 'auszahlbar', 'Haltefrist 0 Tage → gleich auszahlbar');
  const st = s(o({ status: 'storniert' }));
  check(st.status === 'entfaellt' && st.betrag === 0 && st.entfallen === 4, 'storniert → entfällt');
  const teil = s(o({ status: 'abgeschlossen', paymentStatus: 'bezahlt', shippedAt: '2026-10-20T10:00:00Z', reklamation: { status: 'erledigt', art: 'ueberweisung', betrag: 10 } }));
  check(teil.status === 'auszahlbar' && teil.betrag === 3 && teil.entfallen === 1, 'Teilgutschrift (10 von 40 €) mindert anteilig', teil);
  check(s(o({ status: 'versendet', paymentStatus: 'bezahlt', shippedAt: '2026-10-20T10:00:00Z', reklamation: { status: 'erledigt', art: 'gutschein', betrag: 40 } })).status === 'entfaellt', 'voll erstattet → entfällt');
  check(s(o({ status: 'versendet', paymentStatus: 'bezahlt', shippedAt: '2026-10-20T10:00:00Z', reklamation: { status: 'erledigt', art: 'nachdruck', betrag: 40 } })).status === 'auszahlbar', 'Nachdruck mindert nichts');
  const versendet = { status: 'versendet', paymentStatus: 'bezahlt', shippedAt: '2026-10-20T10:00:00Z' };
  const voll = s(o({ ...versendet, lines: [{ line: 24.9 }], shipping: 4.9, total: 29.8, reklamation: { status: 'erledigt', art: 'ueberweisung', betrag: 24.9 } }));
  check(voll.status === 'entfaellt' && voll.betrag === 0, 'Preis der Vasen voll erstattet (Versand nicht) → entfällt (Bezug ohne Versand)', voll);
  check(s(o({ ...versendet, lines: [{ line: 24.9 }], shipping: 4.9, total: 29.8, reklamation: { status: 'erledigt', art: 'paypal', betrag: 29.8 } })).status === 'entfaellt',
    'Erstattung samt Versand → entfällt (Gutschrift höchstens bis zum Preis der Vasen)');
  check(s(o({ ...versendet, lines: [{ line: 40 }], coupon: { code: 'GH-AAAA-BBBB', guthaben: true, off: 20 }, total: 20, reklamation: { status: 'erledigt', art: 'ueberweisung', betrag: 20 } })).betrag === 2,
    'Guthaben ändert den Bezug nicht (20 von 40 € erstattet → halbe Provision)');
  check(s(o({ ...versendet, lines: [{ line: 40 }], coupon: { code: 'ZEHN', off: 8 }, total: 32, reklamation: { status: 'erledigt', art: 'ueberweisung', betrag: 16 } })).betrag === 2,
    'Rabatt-Gutschein: Bezug ist der Preis nach Gutschein (16 von 32 € → halbe Provision)');
  const halte = E.provisionStatus(o({ ...versendet }), { ...prov, halteTage: 30 }, { halteTage: 60, now });
  const halteAlt = E.provisionStatus(o({ ...versendet }), prov, { halteTage: 60, now });
  check(halte.status === 'auszahlbar' && halteAlt.status === 'wartet', 'festgehaltene Haltefrist gilt (spätere Änderung wirkt nicht rückwirkend); Einträge ohne sie nehmen die Einstellung', { halte, halteAlt });
  const orders = [
    { ...o({ status: 'abgeschlossen', paymentStatus: 'bezahlt', shippedAt: '2026-10-20T10:00:00Z' }), provisionen: [{ userId: 'u-a', betrag: 4 }, { userId: 'u-x', betrag: 9 }] },
    { ...o({ status: 'versendet', paymentStatus: 'bezahlt', shippedAt: '2026-11-25T10:00:00Z' }), provisionen: [{ userId: 'u-a', betrag: 2 }] },
    { ...o(), provisionen: [{ userId: 'u-a', betrag: 1.5 }] },
    { ...o({ status: 'storniert' }), provisionen: [{ userId: 'u-a', betrag: 7 }] },
    { ...o(), provisionen: [{ userId: 'u-x', betrag: 7 }] },
  ];
  const sum = E.teilnehmerSummen('u-a', orders, [{ userId: 'u-a', status: 'ausgezahlt', betrag: 1 }, { userId: 'u-a', status: 'offen', betrag: 2 }, { userId: 'u-a', status: 'abgelehnt', betrag: 50 }, { userId: 'u-x', status: 'offen', betrag: 3 }], { halteTage: 30, now });
  check(sum.bestellungen === 4 && sum.auszahlbar === 4 && sum.wartet === 2 && sum.vorgemerkt === 1.5 && sum.entfaellt === 7 && sum.ausgezahlt === 1 && sum.angefordert === 2 && sum.verfuegbar === 1
    && sum.naechsteFreigabe === '2026-12-25T10:00:00.000Z', 'Summen je Status, Auszahlungen (abgelehnte zählen nicht), verfügbar = auszahlbar − angefordert − ausgezahlt', sum);
}

console.log('\n— Mail-Vorlagen und Rechtstexte');
{
  const SET = { company: { name: 'formsam', owner: 'Paula Probe', email: 'hallo@formsam.example', kleinunternehmer: true }, pricing: { currency: 'EUR' } };
  const m = T.adminEmpfehlungAuszahlung({ auszahlung: { id: 'AZ-261129-AB12', at: '2026-11-29T10:00:00Z', betrag: 27.4, art: 'ueberweisung', ziel: 'DE89370400440532013000', zielMaskiert: 'DE•• •••• •••• 3000', kontoinhaber: 'Anna <b>Beispiel</b>' },
    teilnehmer: { name: 'Anna Beispiel', email: 'anna@example.test', code: 'ABC2345', alias: 'Anna' }, settings: SET, baseUrl: 'https://formsam.example' });
  check(sp(m.subject) === 'Auszahlung angefordert: 27,40 € · Anna' && !m.text.includes('DE89370400440532013000') && !m.html.includes('0532013000') && m.text.includes('DE•• •••• •••• 3000')
    && m.html.includes('Anna &lt;b&gt;Beispiel&lt;/b&gt;') && m.text.includes('https://formsam.example/admin#empfehlung'), 'Meldung „Auszahlung angefordert“: IBAN nur maskiert, Texte maskiert, Link in den Admin', m.subject);
  const g = T.empfehlungGuthaben({ user: { name: 'Anna', email: 'anna@example.test' }, betrag: 27.4, code: 'GH-ABCD-EFGH', settings: SET, baseUrl: 'https://formsam.example' });
  check(sp(g.subject) === 'Dein Guthaben über 27,40 € bei formsam' && g.text.includes('GH-ABCD-EFGH') && g.text.startsWith('Hallo Anna,') && g.html.includes('GH-ABCD-EFGH'), 'Mail „Dein Guthaben ist da“ mit Code', g.subject);
  check(L.LEGAL_SLUGS.includes('mitmachen') && /^\d{4}-\d{2}-\d{2}$/.test(L.LEGAL_STAND) && L.LEGAL_STAND >= '2026-11-29', 'Rechtstexte: /mitmachen dabei, Stand angehoben', L.LEGAL_STAND);
  const S2 = { ...SET, empfehlung: { aktiv: true, prozent: 12.5, prozentGalerie: 15, halteTage: 21, mindestAuszahlung: 30 } };
  const mm = L.renderLegalPage('mitmachen', { settings: S2, baseUrl: 'https://formsam.example' });
  check(typeof mm === 'string' && mm.includes('Mitmachen: Galerie und Empfehlungsprogramm') && mm.includes('12,5&nbsp;%') && mm.includes('15&nbsp;%') && mm.includes('21 Tage') && /30,00\s€/.test(mm)
    && mm.includes('„Anzeige“') && mm.includes('Gutschein-, Rabatt- oder Cashback') && mm.includes('mindestens 18 Jahre') && mm.includes('Steuern') && mm.includes('Galerie') && !mm.includes('derzeit pausiert'),
  '/mitmachen: Sätze, Haltefrist und Mindestbetrag aus den Einstellungen; Kennzeichnung, Spam, Portale, 18+, Steuern, Galerie');
  check(mm.includes('Satz, Grundlage und Haltefrist stehen fest') && mm.includes('Preis der Vasen ganz erstattet') && mm.includes('im Verhältnis des erstatteten Betrags zum Preis der Vasen')
    && mm.includes('Während einer Sperre kannst du keine Auszahlung selbst anfordern') && mm.includes('du forderst sie weiter in deinem Konto an') && mm.includes('der Name „formsam“ sind nicht erlaubt')
    && mm.includes('„name+shop@…“'), '/mitmachen: Haltefrist festgehalten, Bezug der Erstattung, Sperre, Auszahlung bei Pause, Anzeigename, Plus-Adressen');
  const aus = L.renderLegalPage('mitmachen', { settings: SET, baseUrl: '' });
  check(aus.includes('derzeit pausiert') && aus.includes('10&nbsp;%'), '/mitmachen bei ausgeschaltetem Programm: Hinweis „pausiert“, Standardsätze');
  check(typeof L.renderLegalPage('mitmachen', { settings: S2, baseUrl: 'https://formsam.example', forPdf: true }) === 'string', '/mitmachen hat eine Druckfassung (PDF-fähig)');
  // Zwei Stufen (Fassung 2026-12-01): Galerie für alle, persönlicher Link/Code nur nach Freischaltung (bzw. für alle mit linkFuerAlle)
  const flach = (t) => t.replace(/<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ');
  const mmF = flach(mm), mmA = flach(L.renderLegalPage('mitmachen', { settings: { ...S2, empfehlung: { ...S2.empfehlung, linkFuerAlle: true } }, baseUrl: '' }));
  check(/Einen persönlichen Link und einen Code für deine Empfehlungen bekommst du, wenn ich dich als Partnerin oder Partner freischalte/.test(mmF)
    && /Persönliche Links und Codes, gegebenenfalls mit einem Rabatt für Bestellende \(§ 3\), vergebe ich an Personen, die ich als Partnerin oder Partner auswähle – nach Absprache mit ihnen; einen Anspruch darauf gibt es nicht/.test(mmF)
    && /sie stehen mit den Angaben dazu in deinem Konto, und in der Regel schicke ich sie dir auch per E-Mail/.test(mmF) && /Bis dahin sehen Bestellende statt deines Anzeigenamens nur deinen Code/.test(mmF)
    && /Bevor ich dir etwas auszahle, bestätigst du in deinem Konto einmal/.test(mmF) && /Voraussetzung ist, dass du diesen Bedingungen in deinem Konto zugestimmt hast/.test(mmF)
    && /Rabatt für Bestellende:/.test(mmF) && /setzt die Kasse deinen Code ins Gutscheinfeld; die Person kann ihn entfernen/.test(mmF) && /je Bestellung ein Code \(kein weiterer Gutschein und kein Guthaben dazu\)/.test(mmF)
    && /Ohne Rabatt ordnet der Code die Bestellung nur dir zu/.test(mmF) && /Dein eigener Code gilt nicht für deine eigenen Bestellungen/.test(mmF)
    && /auf der Rechnung wie ein Gutschein; weitere Angaben zu dir stehen dort nicht\. Enthält der Code deinen Vornamen, ist er dort also zu lesen/.test(mmF) && /auch des Rabatts über deinen Code/.test(mmF)
    && /nenn mir dafür deinen Code bzw\. die Kennung aus deinem Konto/.test(mmF) && /Ich sage dir dann Bescheid, in der Regel per E-Mail/.test(mmF) && !/Derzeit gebe ich persönliche Links für alle/.test(mmF)
    && /Hast du einen persönlichen Link und kommt jemand über den Teilen-Link/.test(mmF) && /Ohne persönlichen Link bekommst du nur die Provision für deinen Entwurf/.test(mmF)
    && /Nenne einen Rabatt nur so, wie er in deinem Konto steht/.test(mmF) && /Gutschein-, Rabatt- oder Cashback/.test(mmF) && /„Anzeige“/.test(mmF)
    && /Ich kann eine Freischaltung jederzeit für die Zukunft beenden oder deinen Code ändern/.test(mmF) && /er gilt dann für beides/.test(mmF),
  '/mitmachen (Vorgabe): Link/Code nur nach Freischaltung, Zustimmung vor Auszahlung, Rabatt wie Gutschein, eigener Code, Rechnung ohne Namen, § 4-Beispiel nur mit Link, § 6, § 9', mmF.slice(0, 400));
  // Eine Textfassung für beide Stellungen von „Link für alle“ (die gespeicherte Fassung sagt, welchem Text jemand zugestimmt hat) — der
  // Schalter ändert nur den Hinweis zum aktuellen Stand in § 1
  const STAND_ALLE = 'Derzeit gebe ich persönliche Links für alle Teilnehmenden frei: Mit der Teilnahme bekommst du einen Link und einen Code, ohne Rabatt für Bestellende (§ 3).';
  const mmRohF = L.renderLegalPage('mitmachen', { settings: S2, baseUrl: '' });
  const mmRohA = L.renderLegalPage('mitmachen', { settings: { ...S2, empfehlung: { ...S2.empfehlung, linkFuerAlle: true } }, baseUrl: '' });
  check(mmA.includes(STAND_ALLE.replace(/&nbsp;|\u00a0/g, ' ')) && mmRohA.replace(/<li>Derzeit gebe ich persönliche Links für alle Teilnehmenden frei:[^<]*<\/li>/, '') === mmRohF && /oder ohne Freischaltung, solange ich persönliche Links für alle Teilnehmenden freigebe/.test(mmF)
    && /bekommst du auch ohne Freischaltung einen Link und einen zufälligen Code – ohne Rabatt für Bestellende/.test(mmF),
  '/mitmachen: eine Textfassung für beide Stellungen von „Link für alle“ – nur der Hinweis in § 1 wechselt');
  const dsF = flach(L.renderLegalPage('datenschutz', { settings: S2, baseUrl: '' }));
  const dsA = flach(L.renderLegalPage('datenschutz', { settings: { ...S2, empfehlung: { ...S2.empfehlung, linkFuerAlle: true } }, baseUrl: '' }));
  check(/Einen persönlichen Link und Code bekommen sie, wenn ich sie als Partnerin oder Partner freischalte oder solange ich persönliche Links für alle Teilnehmenden freigebe/.test(dsF) && dsA === dsF
    && /Freischaltung: Ich schalte nur nach Absprache mit dir frei\. Dann speichere ich zusätzlich Zeitpunkt, deinen Code, den Rabatt für Bestellende/.test(dsF)
    && /Bis du den Teilnahmebedingungen in deinem Konto zugestimmt hast, sehen Bestellende statt deines Anzeigenamens nur deinen Code/.test(dsF) && !/auch bevor du den Bedingungen zugestimmt hast/.test(dsF)
    && /Nach einer Freischaltung, bevor du zugestimmt hast: Art\. 6 Abs\. 1 lit\. b DSGVO, weil die Freischaltung auf unsere Absprache hin erfolgt \(Maßnahme vor dem Vertrag\), hilfsweise Art\. 6 Abs\. 1 lit\. f DSGVO/.test(dsF)
    && /Du kannst jederzeit widersprechen – mit „Teilnahme beenden“ in deinem Konto oder einer kurzen Nachricht/.test(dsF) && /dem Anzeigenamen \(sobald die Person den Teilnahmebedingungen zugestimmt hat\)/.test(dsF)
    && /Öffnest du später Warenkorb oder Kasse, fragt dein Browser erneut nach, ob der Code noch gilt/.test(dsF) && /wenn ich die Freischaltung beende, eine kurze Nachricht darüber/.test(dsF)
    && /nur eine Prüfsumme auf – mit einem geheimen Schlüssel gebildet/.test(dsF)
    && /Wenn du über einen Empfehlungslink kommst oder einen Code eingibst/.test(dsF) && /Einen Code kannst du auch selbst in der Kasse ins Feld „Gutscheincode“ eingeben/.test(dsF)
    && /wie ein Gutschein mit dem Code – den Namen der empfehlenden Person erwähnen sie nicht/.test(dsF) && /Art\. 6 Abs\. 1 lit\. b DSGVO \(er ist Teil deiner Bestellung\)/.test(dsF)
    && /eine Mail mit deinem Link, deinem Code und den Bedingungen/.test(dsF) && /Hast du im Empfehlungsprogramm einen persönlichen Empfehlungslink, geben die Teilen-Seite/.test(dsF)
    && /ob du ihn in der Kasse entfernt hast/.test(dsF) && /Prüfsumme der Codes gelöschter Konten \(ohne Namen und E-Mail-Adresse\), solange der Shop Empfehlungscodes vergibt/.test(dsF)
    && /ungültige Empfehlungs- und Gutscheincodes/.test(dsF) && L.LEGAL_STAND >= '2026-12-01',
  'Datenschutz: zwei Stufen (eine Fassung), Freischaltung nach Absprache, Anzeigename erst nach der Zustimmung, Rechtsgrundlage davor, Prüfsumme (lit. f, Dauer), Code in der Kasse, Rechnung ohne Namen, Browser-Speicher, Bremse; Stand 01.12.2026');
  const agbF = flach(L.renderLegalPage('agb', { settings: S2, baseUrl: '' }));
  check(agbF.includes('Gutscheine und Aktionen') && !/Partnerin|Empfehlungscode|freischalt/i.test(agbF), 'AGB unverändert ohne Partner-Codes (AGB § 14 als offener Punkt in docs/rechtstexte.md)');
  const ds = L.renderLegalPage('datenschutz', { settings: SET, baseUrl: '' });
  check(ds.includes('id="empfehlung"') && ds.includes('id="galerie"') && ds.includes('<dt>Empfehlung</dt>') && ds.includes('höchstens 30 Tage') && ds.includes('30 Tage nach der Auszahlung')
    && ds.includes('Ich zähle keine Klicks') && ds.includes('nur die Zahl') && ds.includes('zurückziehen') && ds.includes('Druckdatei herunterladen'), 'Datenschutz: Abschnitte Empfehlungsprogramm und Galerie, Browser-Speicher, Fristen; Download-Absatz bei an');
  check(ds.includes('Nur im Zugriffsprotokoll des Webservers steht der Aufruf') && !ds.includes('speichere auf dem Server nicht, wer einen Link geöffnet hat') && ds.includes('Löschst du dein Konto, bleiben die Provisionen'),
    'Datenschutz: Zugriffsprotokoll des Webservers genannt, Provisionen nach dem Löschen des Kontos');
  const ohne = { ...SET, shop: { stlDownload: false } };
  check(!L.renderLegalPage('datenschutz', { settings: ohne }).includes('Druckdatei herunterladen') && !L.renderLegalPage('agb', { settings: ohne }).includes('herunterladen')
    && L.renderLegalPage('agb', { settings: SET }).includes('kostenlos als STL- bzw. 3MF-Datei herunterladen'), 'Download aus: AGB § 5 und Datenschutz nennen ihn nicht');
}

// ---------------------------------------------------------------------------
// Teil 2: Shop-Instanz
// ---------------------------------------------------------------------------
function parseMime(raw) {
  const [head, ...rest] = raw.split('\r\n\r\n');
  const body = rest.join('\r\n\r\n');
  const headers = {};
  for (const line of head.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) { const i = line.indexOf(':'); if (i > 0) headers[line.slice(0, i).toLowerCase()] = line.slice(i + 1).trim(); }
  const parts = [];
  const b = (headers['content-type'] || '').match(/boundary="?([^";]+)"?/)?.[1];
  if (b) for (const seg of body.split(`--${b}`).slice(1)) { if (seg.startsWith('--')) break; parts.push(parseMime(seg.replace(/^\r\n/, ''))); }
  return { headers, body, parts };
}
const allParts = (m) => (m.parts.length ? m.parts.flatMap(allParts) : [m]);
const qp = (s) => Buffer.from(s.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
const decodeWords = (v) => String(v || '').replace(/=\?UTF-8\?B\?([^?]*)\?=(\s+(?==\?))?/gi, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
function mail(raw) {
  const top = parseMime(raw);
  const ps = allParts(top);
  const t = ps.find((p) => /^text\/plain/.test(p.headers['content-type'] || '') && !p.headers['content-disposition']);
  const h = ps.find((p) => /^text\/html/.test(p.headers['content-type'] || '') && !p.headers['content-disposition']);
  return { headers: top.headers, subject: decodeWords(top.headers.subject), text: t ? qp(t.body) : '', html: h ? qp(h.body) : '' };
}
function listen(srv, port = 0) { return new Promise((r, j) => { srv.once('error', j); srv.listen(port, '127.0.0.1', () => r(srv.address().port)); }); }
async function freePort() { const s = net.createServer(); const p = await listen(s); await new Promise((r) => s.close(r)); return p; }
async function fakeSmtp() {
  const got = [];
  const socks = new Set();
  const srv = net.createServer((sock) => {
    socks.add(sock); sock.on('close', () => socks.delete(sock)); sock.on('error', () => {});
    let buf = '', inData = false, lines = [], rcpts = [];
    sock.on('data', (d) => {
      buf += d.toString('latin1');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') { inData = false; got.push({ rcpts, ...mail(Buffer.from(lines.join('\r\n'), 'latin1').toString('utf8')) }); lines = []; rcpts = []; sock.write('250 ok\r\n'); } else lines.push(line.startsWith('..') ? line.slice(1) : line);
          continue;
        }
        if (/^EHLO/i.test(line)) sock.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (/^AUTH/i.test(line)) sock.write('235 ok\r\n');
        else if (/^RCPT TO:/i.test(line)) { rcpts.push(line.slice(8).replace(/^\s*<|>\s*$/g, '')); sock.write('250 ok\r\n'); }
        else if (/^DATA/i.test(line)) { inData = true; sock.write('354 los\r\n'); }
        else if (/^QUIT/i.test(line)) sock.end('221 tschüss\r\n');
        else sock.write('250 ok\r\n');
      }
    });
    sock.write('220 fake ESMTP\r\n');
  });
  const port = await listen(srv);
  return { port, got, close: () => new Promise((r) => { srv.close(() => r()); for (const s of socks) s.destroy(); }) };
}

const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3, text: '', textSize: 7,
  textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein' };
const FIRMA = { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example',
  phone: '+49 30 1234567', kleinunternehmer: true, steuerNr: '12/345/67890', iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX', bank: 'Probebank' };
const IBAN = 'DE89 3704 0044 0532 0130 00';
function miniStl() {
  const b = Buffer.alloc(134); b.write('test-stl', 0, 'ascii'); b.writeUInt32LE(1, 80);
  [0, 0, 1, 0, 0, 0, 10, 0, 0, 0, 10, 0].forEach((v, i) => b.writeFloatLE(v, 84 + i * 4));
  return b;
}

let child = null, port = 0, smtp = null, logText = '';
async function start() {
  logText = '';
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1' } });
  child.stdout.on('data', (d) => { logText += d; });
  child.stderr.on('data', (d) => { logText += d; if (/TypeError|ReferenceError|SyntaxError/.test(d)) console.log('   [server]', String(d).trim().slice(0, 400)); });
  for (let i = 0; i < 160; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/pricing`); if (r.ok) return; } catch { /* startet noch */ } await sleep(150); }
  throw new Error(`Shop startet nicht:\n${logText.slice(-1500)}`);
}
async function stop() { if (child) { const c = child; child = null; c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); } }
let ipNr = 1;
const neueIp = () => `198.51.100.${(ipNr++ % 250) + 1}`;
async function req(method, p, body, headers = {}) {
  const h = { 'x-forwarded-for': headers['x-forwarded-for'] || neueIp(), ...headers }; let data;
  if (Buffer.isBuffer(body)) { data = body; h['content-type'] = 'application/octet-stream'; } else if (typeof body === 'string') { data = body; h['content-type'] = 'application/json'; }
  else if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), text, json };
}
const admin = (method, p, body, headers = {}) => req(method, p, body, { 'x-admin-key': ADMIN, ...headers });
const order = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const orderSchreiben = (o) => writeFileSync(path.join(ORDERS, o.orderId, 'order.json'), JSON.stringify(o, null, 2));
const warte = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(100); } return false; };
/**
 * Versanddatum einer Bestellung um `tage` zurückdatieren → gespeicherte Bestellung. Wiederholt, bis es steht: ein Mail-Hook des Servers
 * (Bestätigung, Admin-Meldung) kann order.json kurz nach dem Abschluss noch einmal mit dem älteren Stand schreiben.
 */
async function versandVor(id, tage) {
  const at = new Date(Date.now() - tage * 864e5).toISOString();
  for (let i = 0; i < 25; i++) {
    const o = order(id); o.shippedAt = at; orderSchreiben(o);
    await sleep(200);
    if (order(id).shippedAt === at) { await sleep(200); if (order(id).shippedAt === at) return order(id); }
  }
  throw new Error(`Versanddatum von ${id} ließ sich nicht setzen`);
}
const item = (qty = 1, cfg = {}) => ({ product: 'vase', qty, saucer: false, config: { ...VASE, ...cfg }, color: cfg.color || 'elfenbein', colorName: 'Elfenbein', code: null });
async function kassenLieferzeit(items) {
  const cols = (await req('GET', '/api/colors')).json || [], pr = (await req('GET', '/api/pricing')).json;
  const f = (id) => cols.find((c) => c.id === id) || null;
  return P.bestellLieferzeit(items, { farbe: (it) => f(it.color), schriftfarbe: f, standard: String(pr?.shop?.lieferzeit || '').trim() || '5–8 Werktage' }).text;
}
let kundeNr = 1;
/** Bestellung per Vorkasse: Angebot → Kasse (mit empfehlung) → [vorAbschluss(order)] → Druckdateien → Abschluss */
async function bestellung(items, { kunde = {}, couponCode = null, auth = null, empfehlung, vorAbschluss = null } = {}) {
  const customer = { name: 'Erika Beispiel', email: `kunde${kundeNr++}@example.test`, street: 'Beispielweg 3', zip: '12345', city: 'Beispielstadt', note: '', ...kunde };
  const hdr = auth ? { 'x-auth': auth } : {};
  const q = await req('POST', '/api/quote', { items, couponCode, email: customer.email });
  const co = await req('POST', '/api/checkout', { customer, items, payment: 'vorkasse', paypalOrderId: null, couponCode, beschaffenheit: true, mitSchluessel: true, kasseStand: 3,
    expectedTotal: q.json?.total, expectedLieferzeit: await kassenLieferzeit(items), ...(empfehlung !== undefined ? { empfehlung } : {}) }, hdr);
  if (!co.json?.ok) throw new Error(`Kasse: ${co.status} ${co.text.slice(0, 300)}`);
  const { orderId, accessKey, itemCount } = co.json;
  if (vorAbschluss) { const o = order(orderId); vorAbschluss(o); orderSchreiben(o); }
  for (let i = 0; i < itemCount; i++) await req('PUT', `/api/order/${orderId}/stl/${i}`, miniStl(), { 'x-order-key': accessKey });
  const complete = await req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey });
  if (complete.status !== 200) throw new Error(`Abschluss: ${complete.status} ${complete.text.slice(0, 300)}`);
  return { orderId, accessKey, customer };
}
/** Konto anlegen, optional E-Mail bestätigen (Link aus der Willkommensmail) → { token, email, id? } */
async function konto(name, email, { bestaetigen = true } = {}) {
  const r = await req('POST', '/api/auth/register', { name, email, password: 'geheim-12345' });
  if (!r.json?.ok) throw new Error(`Registrierung ${email}: ${r.status} ${r.text}`);
  const token = r.json.token;
  if (bestaetigen) {
    let link = '';
    await warte(() => { const m = smtp.got.find((x) => x.rcpts.includes(email) && /verify=/.test(x.text)); link = m?.text.match(/verify=([A-Za-z0-9_-]+)/)?.[1] || ''; return !!link; }, 10000);
    const v = await req('POST', '/api/auth/verify', { token: link }, { 'x-auth': token });
    if (!v.json?.ok) throw new Error(`Bestätigung ${email}: ${v.status} ${v.text}`);
  }
  const users = JSON.parse(readFileSync(path.join(DATA, 'users.json'), 'utf8')).users;
  return { token, email, id: users.find((u) => u.email === email)?.id };
}
const kontoEmpf = async (k) => (await req('GET', '/api/auth/empfehlung', undefined, { 'x-auth': k.token })).json;
const rev = async () => (await admin('GET', '/api/admin/data')).json.settings.rev;
async function einstellen(e) { return admin('POST', '/api/admin/empfehlung/einstellungen', { baseRev: await rev(), einstellungen: e }); }
/** erwartete Provisionen aus der gespeicherten Bestellung (wie lib/empfehlung.js, unabhängig nachgerechnet) */
function erwartet(o, prozente, { netto = false } = {}) {
  const sub = o.lines.reduce((s, l) => s + l.line, 0);
  const rabatt = o.coupon && !o.coupon.guthaben ? o.coupon.off : 0;
  let vert = 0;
  return o.lines.map((l, i) => {
    let anteil = 0;
    if (rabatt) { anteil = i === o.lines.length - 1 ? cent(rabatt - vert) : cent(rabatt * l.line / sub); vert = cent(vert + anteil); }
    let basis = cent(l.line - anteil);
    if (netto) basis = cent(basis / 1.19);
    return { basis, betrag: cent(basis * prozente[i] / 100) };
  });
}
const gleich = (prov, erw) => prov.length === erw.length && prov.every((p, i) => p.basis === erw[i].basis && p.betrag === erw[i].betrag);

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  smtp = await fakeSmtp();
  port = await freePort();
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
    adminKey: ADMIN, wartung: { aktiv: false }, company: FIRMA, shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' },
    legal: { hoster: 'Probe-Hosting GmbH, Serverweg 1, 10115 Berlin', serverOrt: 'Berlin (Deutschland)', avVertrag: true, mailVersand: 'eigen' },
    // Versandfrei erst ab 150 € — so haben auch Bestellungen mit mehreren Vasen Versandkosten (Grundlage ohne Versand)
    pricing: { currency: 'EUR', vase: { single: 24.9, discounts: [{ qty: 2, off: 10 }, { qty: 3, off: 15 }] }, eierbecher: { single: 9.9, untersetzer: 4.9, discounts: [] },
      shipping: { flat: 4.9, freeFrom: 150 }, gravur: 3, muster: { lamellen: 3 }, farbschrift: 2, volumen: { prozent: 60, euro: 0 } },
    coupons: [{ code: 'ZEHN', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: true },
      { code: 'GH-TEST-AAAA', type: 'fixed', value: 500, minOrder: 0, active: true, mitAktion: true, guthaben: true, note: 'Guthaben zum Testen' }],
    mail: { enabled: true, host: '127.0.0.1', port: smtp.port, secure: 'none', user: 'shop', pass: 'pw', from: 'shop@formsam.example', fromName: 'formsam',
      replyTo: 'hallo@formsam.example', adminTo: 'admin@formsam.example', adminCopy: false, autoStatusMails: false, publicUrl: PUBLIC },
  }, null, 2));
  await start();

  console.log('\n— Programm aus (Neuinstallation/Bestand)');
  let pr = (await req('GET', '/api/pricing')).json;
  check(pr.empfehlung === false && pr.stlDownload === true, '/api/pricing: empfehlung false, stlDownload true (Standard)', { e: pr.empfehlung, s: pr.stlDownload });
  const anna = await konto('Anna Empfehlerin', 'anna@example.test');
  const greta = await konto('Greta Gestalterin', 'greta@example.test');
  const bernd = await konto('Bernd Besteller', 'bernd@example.test');
  const ute = await konto('Ute Unbestätigt', 'ute@example.test', { bestaetigen: false });
  const carl = await konto('Carl Codeprüfer', 'carl@example.test');
  check((await kontoEmpf(anna))?.programm?.aktiv === false, 'Konto: Programm aus → Abschnitt verborgen (programm.aktiv false)');
  let r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Anna', bedingungen: true }, { 'x-auth': anna.token });
  check(r.status === 409 && r.json?.code === 'aus', 'Teilnahme bei ausgeschaltetem Programm → 409', r.json);
  check((await req('GET', '/api/empfehlung/ABCDEFG')).json?.gueltig === false, 'Code-Prüfung bei aus: ungültig');
  check((await req('GET', '/api/auth/empfehlung')).status === 401 && (await req('GET', '/api/admin/empfehlung')).status === 401, 'Konto- und Admin-Routen nur angemeldet');

  console.log('\n— Admin: Einstellungen');
  r = await admin('POST', '/api/admin/empfehlung/einstellungen', { baseRev: await rev(), einstellungen: { prozent: 60 } });
  check(r.status === 400 && /Prozent zwischen 0 und 50/.test(r.json?.error || ''), 'Satz 60 % → 400', r.json);
  r = await admin('POST', '/api/admin/empfehlung/einstellungen', { baseRev: (await rev()) - 1, einstellungen: { aktiv: true } });
  check(r.status === 409 && r.json?.code === 'stand', 'veralteter Tab (baseRev) → 409', r.json);
  const rev0 = await rev();
  // Bestand der Abläufe unten: „Empfehlungslink für alle“ an (wie vor den Partner-Links) — die Vorgabe „aus“ prüft der Block „Zwei Stufen“
  r = await einstellen({ aktiv: true, prozent: 10, prozentGalerie: 15, halteTage: 30, mindestAuszahlung: 25, linkFuerAlle: true });
  check(r.json?.ok && r.json.einstellungen.aktiv && r.json.einstellungen.linkFuerAlle === true && r.json.rev === rev0 + 1, 'Programm an, 10 % / 15 %, 30 Tage, 25 €, Link für alle (rev zählt)', r.json);
  pr = (await req('GET', '/api/pricing')).json;
  check(pr.empfehlung === true, '/api/pricing: empfehlung true');
  r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' } });
  check(r.json?.ok && r.json.settings.empfehlung?.aktiv === true && r.json.settings.shop.stlDownload === true, 'normales Speichern im Admin lässt Empfehlung und Download unverändert', r.json?.settings?.shop);

  console.log('\n— Teilnahme');
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Ute', bedingungen: true }, { 'x-auth': ute.token });
  check(r.status === 403 && r.json?.code === 'email', 'unbestätigte E-Mail → 403', r.json);
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Anna' }, { 'x-auth': anna.token });
  check(r.status === 400 && r.json?.feld === 'bedingungen', 'ohne Häkchen (Bedingungen, 18+) → 400', r.json);
  for (const alias of ['A', 'anna@example.test', 'www.anna.de', '<i>Anna</i>', 'x'.repeat(31), 'formsam Team', 'annas-shop.de']) {
    r = await req('POST', '/api/auth/empfehlung/start', { alias, bedingungen: true }, { 'x-auth': anna.token });
    check(r.status === 400 && r.json?.feld === 'alias', `Anzeigename „${alias.slice(0, 12)}…“ → 400`, r.json);
  }
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Anna Empfehlerin', bedingungen: true }, { 'x-auth': anna.token });
  const annaCode = r.json?.teilnahme?.code;
  check(r.json?.ok && /^[A-HJKMNP-Z2-9]{7}$/.test(annaCode || '') && r.json.teilnahme.link === `${PUBLIC}/?ref=${annaCode}` && r.json.teilnahme.satz === 10 && r.json.teilnahme.satzGalerie === 15,
    'Anna nimmt teil: Code (7 Zeichen, gut lesbar), Link mit öffentlicher Adresse, Sätze', r.json?.teilnahme);
  let users = JSON.parse(readFileSync(path.join(DATA, 'users.json'), 'utf8')).users;
  const ue = users.find((u) => u.email === 'anna@example.test')?.empfehlung;
  check(ue?.code === annaCode && ue.aktiv === true && ue.prozent === null && ue.alias === 'Anna Empfehlerin' && ue.bedingungenFassung === E.BEDINGUNGEN_FASSUNG && ue.beigetretenAt,
    'users.json: user.empfehlung = { code, aktiv, prozent null, alias, Fassung der Bedingungen, beigetretenAt }', ue);
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Anna Zwei', bedingungen: true }, { 'x-auth': anna.token });
  check(r.json?.teilnahme?.code === annaCode, 'zweites „Mitmachen“ (Doppelklick) ändert nichts');
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Greta', bedingungen: true }, { 'x-auth': greta.token });
  const gretaCode = r.json?.teilnahme?.code;
  check(gretaCode && gretaCode !== annaCode, 'Greta nimmt teil (eigener Code)');

  console.log('\n— Code-Prüfroute (?ref)');
  r = await req('GET', `/api/empfehlung/${annaCode.toLowerCase().slice(0, 3)}-${annaCode.slice(3).toLowerCase()}`);
  check(r.json?.ok && r.json.gueltig === true && r.json.alias === 'Anna Empfehlerin' && r.json.code === annaCode && r.json.rabatt === 0 && r.json.mitAktion === false
    && Object.keys(r.json).sort().join() === 'alias,code,gueltig,mitAktion,ok,rabatt', 'gültig (auch klein/mit Strich): nur gültig + Anzeigename (+ Normalform, Rabatt 0 ohne Freischaltung)', r.json);
  check((await req('GET', `/api/empfehlung/${annaCode}`, undefined, { 'x-auth': anna.token })).json?.eigener === true, 'eigener Code des angemeldeten Kontos: ungültig, eigener');
  check((await req('GET', '/api/empfehlung/ZZZZZZZ')).json?.gueltig === false && (await req('GET', '/api/empfehlung/<x>')).status === 404, 'unbekannter Code → ungültig; Unsinn → 404');
  const ip = '203.0.113.99';
  let letzte = null;
  const stati = [];
  for (let i = 0; i < 301; i++) { letzte = await req('GET', `/api/empfehlung/${annaCode}`, undefined, { 'x-forwarded-for': ip }); stati.push(letzte.status); }
  check(stati.slice(0, 300).every((x) => x === 200) && letzte.status === 429, 'Bremse: 300 Prüfungen je IP und Stunde (geteilte Mobilfunk-IP), danach 429', [stati.filter((x) => x === 200).length, letzte.status]);
  const ipRaten = '203.0.113.98', stR = [];
  for (let i = 0; i < 61; i++) stR.push((await req('GET', `/api/empfehlung/RATE${String(i).padStart(3, '0')}`, undefined, { 'x-forwarded-for': ipRaten })).status);
  const gueltigGebremst = await req('GET', `/api/empfehlung/${annaCode}`, undefined, { 'x-forwarded-for': ipRaten });
  check(stR.slice(0, 60).every((x) => x === 200) && stR[60] === 429 && gueltigGebremst.status === 429, 'Bremse gegen Code-Raten: 60 ungültige Codes je IP und Stunde, danach 429 – auch für gültige Codes', [stR.filter((x) => x === 200).length, stR[60], gueltigGebremst.status]);

  console.log('\n— Bestellung über den Link (Grundlage, Gutschein, Versand, Selbstempfehlung)');
  const b1 = await bestellung([item(1), item(2, { pattern: 'wellen' })], { couponCode: 'ZEHN', empfehlung: annaCode.toLowerCase() });
  let o1 = order(b1.orderId);
  check(o1.empfehlung?.code === annaCode && o1.empfehlung.userId === anna.id && Array.isArray(o1.provisionen) && o1.provisionen.length === 2
    && o1.provisionen.every((p) => p.art === 'link' && p.userId === anna.id && p.prozent === 10 && p.halteTage === 30), 'order.empfehlung = { code, userId }, je Position eine Link-Provision 10 % (Haltefrist 30 festgehalten)', { e: o1.empfehlung, p: o1.provisionen });
  check(o1.shipping > 0 && gleich(o1.provisionen, erwartet(o1, [10, 10])) && cent(o1.provisionen.reduce((s, p) => s + p.basis, 0)) === cent(o1.subtotal - o1.coupon.off),
    'Grundlage: Positionspreis − anteiliger Gutschein, ohne Versand (Σ Grundlage = Zwischensumme − Gutschein)', { p: o1.provisionen, sub: o1.subtotal, off: o1.coupon.off, ship: o1.shipping });
  const bestaetigung = await warte(() => smtp.got.some((m) => m.rcpts.includes(b1.customer.email)), 10000) && smtp.got.find((m) => m.rcpts.includes(b1.customer.email));
  const rechnung = readFileSync(path.join(ORDERS, b1.orderId, 'rechnung.html'), 'utf8');
  check(bestaetigung && !/Empfehl|Empfohlen|Provision/i.test(bestaetigung.text + bestaetigung.html) && !bestaetigung.text.includes(annaCode) && !/Empfehl|Empfohlen|Provision|Anna/i.test(rechnung),
    'Bestellbestätigung und Rechnung erwähnen die Empfehlung nicht', bestaetigung?.subject);
  const b2 = await bestellung([item(1)], { auth: anna.token, kunde: { email: 'anna@example.test' }, empfehlung: annaCode });
  check(!order(b2.orderId).empfehlung && !order(b2.orderId).provisionen, 'Selbstempfehlung (angemeldet mit eigenem Code) → keine Zuordnung');
  const b3 = await bestellung([item(1)], { kunde: { email: 'ANNA@example.test' }, empfehlung: annaCode });
  check(!order(b3.orderId).empfehlung, 'Selbstempfehlung als Gast mit derselben E-Mail-Adresse → keine Zuordnung');
  const b3b = await bestellung([item(1)], { kunde: { email: 'Anna+Geschenk@example.test' }, empfehlung: annaCode });
  check(!order(b3b.orderId).empfehlung && !order(b3b.orderId).provisionen, 'Selbstempfehlung über Plus-Adresse derselben Mailbox → keine Zuordnung');
  const b4 = await bestellung([item(1)], { empfehlung: 'ZZZZZZZ' });
  const b4b = await bestellung([item(1)], { empfehlung: { code: annaCode } });
  check(!order(b4.orderId).empfehlung && !order(b4b.orderId).empfehlung, 'unbekannter bzw. falsch geformter Code: Bestellung geht durch, ohne Zuordnung');
  const b5 = await bestellung([item(1), item(1, { pattern: 'glatt' })], { couponCode: 'GH-TEST-AAAA', empfehlung: annaCode });
  const o5 = order(b5.orderId);
  check(o5.coupon?.guthaben === true && o5.total === 0 && gleich(o5.provisionen, erwartet(o5, [10, 10])) && o5.provisionen[0].basis === o5.lines[0].line, 'Guthaben (deckt alles) mindert die Grundlage nicht', o5.provisionen);

  console.log('\n— Galerie (line.galerie von Hand gesetzt), Vorrang, Satz-Schnappschuss, eigener Satz, netto');
  const galerie = (i, owner) => (o) => { o.lines[i].galerie = { id: `g-test-${i}`, ownerUserId: owner }; };
  const b6 = await bestellung([item(1), item(1, { pattern: 'glatt' })], { empfehlung: annaCode, vorAbschluss: galerie(0, greta.id) });
  const o6 = order(b6.orderId);
  check(o6.provisionen.length === 2 && o6.provisionen[0].art === 'galerie' && o6.provisionen[0].userId === greta.id && o6.provisionen[0].prozent === 15
    && o6.provisionen[1].art === 'link' && o6.provisionen[1].userId === anna.id && gleich(o6.provisionen, erwartet(o6, [15, 10])), 'Galerie-Position an Greta (15 %) vor dem Link, zweite Position an Anna (10 %)', o6.provisionen);
  const b7 = await bestellung([item(1)], { vorAbschluss: galerie(0, greta.id) });
  check(order(b7.orderId).provisionen?.length === 1 && order(b7.orderId).provisionen[0].art === 'galerie', 'Galerie-Entwurf ohne Empfehlungslink: Provision an den Ersteller');
  const b8 = await bestellung([item(1)], { auth: bernd.token, kunde: { email: 'bernd@example.test' }, empfehlung: annaCode, vorAbschluss: galerie(0, bernd.id) });
  check(order(b8.orderId).provisionen?.[0]?.art === 'link' && order(b8.orderId).provisionen[0].userId === anna.id, 'Galerie-Ersteller ist kein Teilnehmer → Position zählt für den Link');
  const b9 = await bestellung([item(1)], { auth: greta.token, kunde: { email: 'greta@example.test' }, vorAbschluss: galerie(0, greta.id) });
  check(Array.isArray(order(b9.orderId).provisionen) && order(b9.orderId).provisionen.length === 0, 'eigener Galerie-Entwurf des Bestellers → keine Provision');
  r = await einstellen({ prozent: 20 });
  check(r.json?.einstellungen?.prozent === 20 && order(b1.orderId).provisionen.every((p) => p.prozent === 10), 'Standard auf 20 %: schon abgeschlossene Bestellung behält 10 % (Schnappschuss)');
  const b10 = await bestellung([item(1)], { empfehlung: annaCode });
  check(order(b10.orderId).provisionen[0].prozent === 20, 'neue Bestellung: 20 %');
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: anna.id, prozent: 12.5 });
  check(r.json?.ok && r.json.teilnehmer.find((t) => t.userId === anna.id)?.prozent === 12.5, 'eigener Satz für Anna: 12,5 %');
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: anna.id, prozent: 51 });
  check(r.status === 400, 'eigener Satz über 50 % → 400');
  const b11 = await bestellung([item(1)], { empfehlung: annaCode });
  check(order(b11.orderId).provisionen[0].prozent === 12.5 && (await kontoEmpf(anna)).teilnahme.satz === 12.5, 'eigener Satz gilt für neue Bestellungen und steht im Konto');
  r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), company: { kleinunternehmer: false, ustId: 'DE123456789' } });
  check(r.json?.ok, 'Regelbesteuerung eingeschaltet', r.json);
  const b12 = await bestellung([item(1), item(2)], { couponCode: 'ZEHN', empfehlung: annaCode });
  const o12 = order(b12.orderId);
  check(o12.steuer?.kleinunternehmer === false && gleich(o12.provisionen, erwartet(o12, [12.5, 12.5], { netto: true })), 'Regelbesteuerung: Grundlage netto (nach Gutschein, ohne Versand)', o12.provisionen);
  r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), company: { kleinunternehmer: true } });

  console.log('\n— Status je Bestellzustand, Haltefrist, Storno, Teilgutschrift');
  let s = (await kontoEmpf(anna)).summen;
  const alle = (await admin('GET', '/api/admin/empfehlung')).json;
  const st1 = alle.bestellungen[b1.orderId]?.provisionen;
  check(st1?.every((p) => p.status === 'vorgemerkt') && s.vorgemerkt > 0 && s.auszahlbar === 0, 'abgeschlossen, unbezahlt → vorgemerkt', s);
  const upd = (body) => admin('POST', '/api/admin/order-update', body);
  await upd({ orderId: b1.orderId, status: 'bezahlt', paymentStatus: 'bezahlt' });
  check((await admin('GET', '/api/admin/empfehlung')).json.bestellungen[b1.orderId].provisionen.every((p) => p.status === 'vorgemerkt'), 'bezahlt, nicht versendet → vorgemerkt');
  await upd({ orderId: b1.orderId, status: 'versendet', trackingNo: 'T1', carrier: 'dhl' });
  let p1 = (await admin('GET', '/api/admin/empfehlung')).json.bestellungen[b1.orderId].provisionen;
  const frei = Date.parse(order(b1.orderId).shippedAt) + 30 * 864e5;
  check(p1.every((p) => p.status === 'wartet' && Date.parse(p.frei) === frei), 'versendet → wartet (Haltefrist 30 Tage ab Versand)', p1);
  o1 = await versandVor(b1.orderId, 31);
  p1 = (await admin('GET', '/api/admin/empfehlung')).json.bestellungen[b1.orderId].provisionen;
  check(p1.every((p) => p.status === 'auszahlbar'), 'Haltefrist vorbei (Versanddatum in der Bestellung) → auszahlbar', p1);
  r = await einstellen({ halteTage: 60 });
  p1 = (await admin('GET', '/api/admin/empfehlung')).json.bestellungen[b1.orderId].provisionen;
  const bH = await bestellung([item(1)], { empfehlung: annaCode });
  check(r.json?.einstellungen?.halteTage === 60 && p1.every((p) => p.status === 'auszahlbar') && order(bH.orderId).provisionen.every((p) => p.halteTage === 60),
    'Haltefrist auf 60 Tage: ältere Bestellung bleibt auszahlbar (festgehalten), neue hält 60 fest', p1);
  await einstellen({ halteTage: 30 });
  // Storno
  await upd({ orderId: b10.orderId, status: 'storniert' });
  check((await admin('GET', '/api/admin/empfehlung')).json.bestellungen[b10.orderId].provisionen.every((p) => p.status === 'entfaellt' && p.betrag === 0), 'storniert → entfällt');
  // Teilgutschrift (Reklamation, Erstattung per Überweisung über die Hälfte)
  await upd({ orderId: b11.orderId, status: 'bezahlt', paymentStatus: 'bezahlt' });
  await upd({ orderId: b11.orderId, status: 'versendet' });
  const o11 = await versandVor(b11.orderId, 40);
  const haelfte = cent(o11.total / 2);
  r = await admin('POST', '/api/admin/reklamation', { orderId: b11.orderId, action: 'anlegen', art: 'ueberweisung', grund: 'Kratzer', betrag: haelfte, iban: IBAN, notify: false });
  r = await admin('POST', '/api/admin/reklamation', { orderId: b11.orderId, action: 'erledigen', notify: false });
  const p11 = (await admin('GET', '/api/admin/empfehlung')).json.bestellungen[b11.orderId].provisionen[0];
  const ww11 = o11.lines.reduce((x, l) => x + l.line, 0);
  check(r.json?.ok && p11.status === 'auszahlbar' && p11.betrag === cent(p11.voll * (1 - Math.min(haelfte, ww11) / ww11)) && p11.betrag < p11.voll,
    'Teilgutschrift (halber Rechnungsbetrag) → Provision im Verhältnis zum Preis der Vasen gemindert', { p11, haelfte, ww11 });
  // Preis der Vase ganz erstattet, Versand nicht → Provision entfällt ganz
  const bV = await bestellung([item(1)], { empfehlung: annaCode });
  await upd({ orderId: bV.orderId, status: 'bezahlt', paymentStatus: 'bezahlt' });
  await upd({ orderId: bV.orderId, status: 'versendet' });
  const oV = await versandVor(bV.orderId, 40);
  await admin('POST', '/api/admin/reklamation', { orderId: bV.orderId, action: 'anlegen', art: 'ueberweisung', grund: 'Bruch', betrag: oV.lines[0].line, iban: IBAN, notify: false });
  r = await admin('POST', '/api/admin/reklamation', { orderId: bV.orderId, action: 'erledigen', notify: false });
  const pV = (await admin('GET', '/api/admin/empfehlung')).json.bestellungen[bV.orderId].provisionen[0];
  check(r.json?.ok && oV.shipping > 0 && pV.status === 'entfaellt' && pV.betrag === 0, 'Preis der Vase erstattet (Versand nicht) → Provision entfällt', { pV, ship: oV.shipping });
  s = (await kontoEmpf(anna)).summen;
  const ka = (await kontoEmpf(anna));
  check(s.bestellungen >= 6 && s.auszahlbar > 0 && s.entfaellt > 0 && s.verfuegbar === s.auszahlbar, 'Konto: Anzahl Bestellungen und Beträge je Status', s);
  const roh = JSON.stringify(ka);
  check(!/kunde\d+@example\.test|Beispielweg|Erika|bernd@/.test(roh) && !roh.includes(b1.orderId), 'Konto zeigt keine Daten der Besteller (keine Namen, Adressen, Bestellnummern)');

  console.log('\n— Auszahlung');
  const auszahlbarAnna = s.verfuegbar;
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' }, { 'x-auth': anna.token });
  check(auszahlbarAnna < 25 ? r.status === 409 && /ab 25,00 €/.test(sp(r.json?.error)) : r.status === 200, 'unter dem Mindestbetrag (25 €) → 409 mit Hinweis', [auszahlbarAnna, r.json]);
  if (auszahlbarAnna >= 25) { console.log('   (Hinweis: Betrag schon über 25 € – Mindestbetrag-Prüfung übersprungen)'); }
  r = await einstellen({ mindestAuszahlung: 1 });
  check(r.json?.einstellungen?.mindestAuszahlung === 1, 'Mindestbetrag auf 1 € gesenkt');
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'ueberweisung', iban: 'DE89 3704 0044 0532 0130 01', kontoinhaber: 'Anna Empfehlerin' }, { 'x-auth': anna.token });
  check(r.status === 400 && r.json?.feld === 'iban', 'falsche IBAN-Prüfziffer → 400', r.json);
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'ueberweisung', iban: IBAN, kontoinhaber: 'A' }, { 'x-auth': anna.token });
  check(r.status === 400 && r.json?.feld === 'kontoinhaber', 'Kontoinhaber fehlt → 400');
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'bar' }, { 'x-auth': anna.token });
  check(r.status === 400 && r.json?.feld === 'art', 'unbekannte Art → 400');
  const vorher = smtp.got.length;
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'ueberweisung', iban: IBAN, kontoinhaber: 'Anna Empfehlerin' }, { 'x-auth': anna.token });
  const az = r.json?.auszahlungen?.[0];
  check(r.json?.ok && az?.status === 'offen' && az.betrag === auszahlbarAnna && az.zielMaskiert === 'DE•• •••• •••• 3000' && !JSON.stringify(r.json).includes('0532013000')
    && r.json.auszahlung.offen === true && r.json.summen.angefordert === auszahlbarAnna && r.json.summen.verfuegbar === 0, 'Anforderung: ganzer Betrag, IBAN im Konto nur maskiert', r.json?.auszahlungen);
  const liste = JSON.parse(readFileSync(path.join(DATA, 'auszahlungen.json'), 'utf8'));
  check(liste.length === 1 && liste[0].ziel === 'DE89370400440532013000' && liste[0].kontoinhaber === 'Anna Empfehlerin' && /^AZ-\d{6}-[A-F0-9]{4}$/.test(liste[0].id), 'data/auszahlungen.json: Anforderung mit IBAN (nur hier)', liste[0]);
  await warte(() => smtp.got.length > vorher && smtp.got.slice(vorher).some((m) => m.rcpts.includes('admin@formsam.example')), 8000);
  const am = smtp.got.slice(vorher).find((m) => m.rcpts.includes('admin@formsam.example'));
  check(am && /^Auszahlung angefordert: /.test(am.subject) && !am.text.includes('0532013000') && am.text.includes('3000'), 'Mail an die Admin-Adresse, IBAN nur maskiert', am?.subject);
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' }, { 'x-auth': anna.token });
  check(r.status === 409 && /schon eine Auszahlung angefordert/.test(r.json?.error || ''), 'zweite Anforderung, solange eine offen ist → 409');
  const ad = (await admin('GET', '/api/admin/empfehlung')).json;
  check(ad.auszahlungen[0].ziel === 'DE89 3704 0044 0532 0130 00' && ad.auszahlungen[0].name === 'Anna Empfehlerin', 'Admin sieht die vollständige IBAN (zum Überweisen)');
  r = await admin('POST', '/api/admin/empfehlung/auszahlung', { id: az.id, aktion: 'ablehnen' });
  check(r.status === 400, 'Ablehnen ohne Grund → 400');
  r = await admin('POST', '/api/admin/empfehlung/auszahlung', { id: az.id, aktion: 'ausgezahlt', art: 'ueberweisung', datum: '2099-01-01' });
  check(r.status === 400, 'Auszahlungsdatum in der Zukunft → 400');
  r = await admin('POST', '/api/admin/empfehlung/auszahlung', { id: az.id, aktion: 'ausgezahlt', art: 'ueberweisung', notiz: 'Online-Banking' });
  check(r.json?.ok && r.json.auszahlungen.find((a) => a.id === az.id)?.status === 'ausgezahlt', 'als ausgezahlt markiert (Art, Datum, Notiz)');
  r = await admin('POST', '/api/admin/empfehlung/auszahlung', { id: az.id, aktion: 'ausgezahlt', art: 'ueberweisung' });
  check(r.status === 409, 'zweites Markieren → 409');
  s = (await kontoEmpf(anna)).summen;
  check(s.ausgezahlt === auszahlbarAnna && s.verfuegbar === 0 && s.angefordert === 0, 'Konto: ausgezahlt, nichts mehr verfügbar', s);
  // Greta: Auszahlung als Guthaben-Code
  for (const id of [b6.orderId, b7.orderId]) {
    await upd({ orderId: id, status: 'bezahlt', paymentStatus: 'bezahlt' }); await upd({ orderId: id, status: 'versendet' });
    await versandVor(id, 31);
  }
  const gs = (await kontoEmpf(greta)).summen;
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' }, { 'x-auth': greta.token });
  const gaz = r.json?.auszahlungen?.[0];
  check(r.json?.ok && gaz?.art === 'guthaben' && gaz.betrag === gs.verfuegbar && gs.verfuegbar > 0, 'Greta fordert ihr Guthaben an', gaz);
  const vorG = smtp.got.length;
  r = await admin('POST', '/api/admin/empfehlung/auszahlung', { id: gaz.id, aktion: 'guthaben' });
  const gzahl = r.json?.auszahlungen?.find((a) => a.id === gaz.id);
  check(r.json?.ok && gzahl?.status === 'ausgezahlt' && gzahl.ausgezahltArt === 'guthaben' && /^GH-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(gzahl.guthabenCode || ''), 'Admin: Guthaben-Code erzeugt, ausgezahlt', gzahl);
  const coupon = (await admin('GET', '/api/admin/data')).json.settings.coupons.find((c) => c.code === gzahl.guthabenCode);
  check(coupon?.guthaben === true && coupon.value === gaz.betrag && coupon.minOrder === 0 && coupon.mitAktion === true && coupon.active === true, 'Gutschein als Guthaben über den Betrag (vorhandene Guthaben-Logik)', coupon);
  const q = await req('POST', '/api/quote', { items: [item(1)], couponCode: gzahl.guthabenCode });
  check(q.json?.couponValid === true && q.json.coupon?.guthaben === true && q.json.coupon.off === Math.min(gaz.betrag, q.json.subtotal + q.json.shipping), 'Guthaben-Code ist in der Kasse einlösbar', q.json?.coupon);
  await warte(() => smtp.got.slice(vorG).some((m) => m.rcpts.includes('greta@example.test')), 8000);
  const gm = smtp.got.slice(vorG).find((m) => m.rcpts.includes('greta@example.test'));
  check(gm && gm.text.includes(gzahl.guthabenCode) && /^Dein Guthaben über /.test(gm.subject), 'Mail mit dem Code an Gretas Konto-E-Mail', gm?.subject);
  check((await kontoEmpf(greta)).auszahlungen[0].guthabenCode === gzahl.guthabenCode, 'Konto zeigt den Guthaben-Code der Auszahlung');
  // Bremse der Anforderung: 3 je Konto und Tag (Carl ohne Guthaben)
  await req('POST', '/api/auth/empfehlung/start', { alias: 'Carl', bedingungen: true }, { 'x-auth': carl.token });
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' }, { 'x-auth': carl.token })).status);
  check(codes.join() === '409,409,409,429', 'Bremse: 3 Anforderungen je Konto und Tag, danach 429', codes);
  const csv = await admin('GET', '/api/admin/empfehlung/auszahlungen.csv');
  check(csv.status === 200 && /^text\/csv/.test(csv.headers['content-type']) && csv.text.includes('"Auszahlung";"Angefordert am"') === false && csv.text.includes('Auszahlung;Angefordert am') && csv.text.includes(az.id) && csv.text.includes('"Überweisung"') && csv.text.includes(gzahl.guthabenCode),
    'CSV-Export der Auszahlungen', csv.text.slice(0, 300));
  const exp = await admin('GET', `/api/admin/user-export?id=${anna.id}`);
  check(exp.json?.konto?.empfehlung?.code === annaCode && exp.json.empfehlungAuszahlungen?.length === 1 && exp.json.empfehlungSummen?.ausgezahlt === auszahlbarAnna,
    'Datenauskunft des Teilnehmers enthält Teilnahme, Auszahlungen und Summen');
  const expB = await admin('GET', `/api/admin/user-export?id=${bernd.id}`);
  const ob8 = expB.json?.bestellungen?.find((o) => o.orderId === b8.orderId);
  check(ob8 && ob8.empfehlung?.code === annaCode && Object.keys(ob8.empfehlung).join() === 'code' && ob8.provisionen === undefined && ob8.lines[0].galerie?.id === 'g-test-0'
    && ob8.lines[0].galerie.ownerUserId === undefined && !JSON.stringify(expB.json).includes(anna.id) && order(b8.orderId).provisionen.length === 1,
  'Datenauskunft der Bestellerin: Empfehlung nur mit Code, ohne Konto-ID/Provision Dritter, Galerie ohne Ersteller-ID (Bestellung selbst unverändert)', ob8 && { e: ob8.empfehlung, g: ob8.lines[0].galerie });

  console.log('\n— Anzeigename im Admin ändern');
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: anna.id, alias: 'formsam Partner' });
  check(r.status === 400 && r.json?.feld === 'alias', 'Admin: Anzeigename mit „formsam“ → 400', r.json);
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: anna.id, alias: '  Anna  B. ' });
  check(r.json?.ok && r.json.teilnehmer.find((t) => t.userId === anna.id)?.alias === 'Anna B.' && (await req('GET', `/api/empfehlung/${annaCode}`)).json?.alias === 'Anna B.',
    'Admin ändert den Anzeigenamen (gleiche Prüfung) → Prüfroute zeigt den neuen', r.json?.teilnehmer?.find((t) => t.userId === anna.id)?.alias);

  console.log('\n— Öffentliche Adresse leer: Link auf die Hauptadresse');
  // Testserver ohne Mailversand und ohne Adresse bzw. mit lokaler Adresse: baseUrlFor ergäbe http://localhost:4488
  r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), mail: { enabled: false, publicUrl: '' } });
  const linkLeer = (await kontoEmpf(anna))?.teilnahme?.link;
  const r2 = await admin('POST', '/api/admin/settings', { baseRev: await rev(), mail: { enabled: true, publicUrl: 'http://localhost:4488' } });
  const linkLokal = (await kontoEmpf(anna))?.teilnahme?.link;
  await admin('POST', '/api/admin/settings', { baseRev: await rev(), mail: { enabled: true, publicUrl: PUBLIC } });
  check(r.json?.ok && r2.json?.ok && linkLeer === `https://www.formsam.com/?ref=${annaCode}` && linkLokal === linkLeer && (await kontoEmpf(anna)).teilnahme.link === `${PUBLIC}/?ref=${annaCode}`,
    'ohne bzw. mit lokaler öffentlicher Adresse zeigt der Link auf https://www.formsam.com (nicht localhost)', [r.status, r2.status, linkLeer, linkLokal]);

  console.log('\n— Sperre, Ende der Teilnahme, neuer Code');
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: greta.id, gesperrt: true });
  check(r.json?.teilnehmer?.find((t) => t.userId === greta.id)?.gesperrt === true && (await req('GET', `/api/empfehlung/${gretaCode}`)).json?.gueltig === false, 'gesperrt: Code ungültig');
  const b13 = await bestellung([item(1)], { vorAbschluss: galerie(0, greta.id) });
  check(order(b13.orderId).provisionen?.length === 0, 'gesperrt: keine neue Galerie-Provision');
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' }, { 'x-auth': greta.token });
  check(r.status === 403 && r.json?.code === 'gesperrt' && /nach Klärung/.test(r.json.error), 'gesperrt: keine Auszahlung selbst anfordern (Hinweis auf Klärung)', r.json);
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: greta.id, gesperrt: false });
  check((await req('GET', `/api/empfehlung/${gretaCode}`)).json?.gueltig === true, 'entsperrt: Code wieder gültig');
  r = await req('POST', '/api/auth/empfehlung/ende', {}, { 'x-auth': anna.token });
  check(r.json?.teilnahme?.aktiv === false && r.json.teilnahme.code === null && r.json.summen && (await req('GET', `/api/empfehlung/${annaCode}`)).json?.gueltig === false, 'Teilnahme beendet: Code ungültig, Summen bleiben');
  const b14 = await bestellung([item(1)], { empfehlung: annaCode });
  check(!order(b14.orderId).empfehlung, 'alter Code nach dem Ende → keine Zuordnung');
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Anna Neu', bedingungen: true }, { 'x-auth': anna.token });
  const annaNeu = r.json?.teilnahme?.code;
  users = JSON.parse(readFileSync(path.join(DATA, 'users.json'), 'utf8')).users;
  check(annaNeu && annaNeu !== annaCode && (await req('GET', `/api/empfehlung/${annaCode}`)).json?.gueltig === false && users.find((u) => u.id === anna.id).empfehlung.alteCodes?.includes(annaCode)
    && users.find((u) => u.id === anna.id).empfehlung.prozent === 12.5, 'wieder dabei: neuer Code, alter bleibt ungültig (alteCodes), eigener Satz bleibt', users.find((u) => u.id === anna.id).empfehlung);

  console.log('\n— Zwei Stufen: „Link für alle“ aus (Vorgabe) — Link nur nach Freischaltung');
  r = await einstellen({ linkFuerAlle: false });
  const kG = await kontoEmpf(greta);
  check(r.json?.einstellungen?.linkFuerAlle === false && /keinen persönlichen Link mehr/.test(r.json.hinweis || '') && kG.teilnahme.linkOk === false && kG.teilnahme.code === null
    && kG.teilnahme.link === null && kG.teilnahme.kennung === gretaCode && kG.teilnahme.satzGalerie === 15, 'aus: Greta (nicht freigeschaltet) hat keinen Link mehr, Kennung und Galerie-Satz bleiben; Hinweis auf § 10', kG.teilnahme);
  check((await req('GET', `/api/empfehlung/${gretaCode}`)).json?.gueltig === false && (await req('GET', `/api/empfehlung/${annaNeu}`)).json?.gueltig === false, 'Prüfroute: Codes ohne Freischaltung ungültig');
  const bZ = await bestellung([item(1), item(1, { pattern: 'glatt' })], { empfehlung: gretaCode, vorAbschluss: galerie(0, greta.id) });
  const oZ = order(bZ.orderId);
  check(!oZ.empfehlung && oZ.provisionen?.length === 1 && oZ.provisionen[0].art === 'galerie' && oZ.provisionen[0].userId === greta.id, 'ohne Freischaltung: keine Zuordnung über den Link, Galerie-Provision bleibt', oZ.provisionen);
  r = await admin('POST', '/api/admin/empfehlung/freischalten', { userId: greta.id, mail: false });
  check(r.status === 200 && r.json.partner?.code === gretaCode && r.json.mail === null && (await req('GET', `/api/empfehlung/${gretaCode}`)).json?.gueltig === true, 'Greta freigeschaltet (ohne Mail): derselbe Code gilt jetzt', r.json?.partner);
  const bZ2 = await bestellung([item(1)], { empfehlung: gretaCode });
  check(order(bZ2.orderId).empfehlung?.userId === greta.id && order(bZ2.orderId).empfehlung.quelle === 'link' && order(bZ2.orderId).provisionen?.[0]?.art === 'link', 'freigeschaltet: Bestellung über den Link zugeordnet (quelle link), Link-Provision');
  await einstellen({ linkFuerAlle: true });

  console.log('\n— Programm aus (verdiente Provision bleibt auszahlbar)');
  // Greta verdient vorher noch eine Galerie-Provision, die vor dem Ausschalten auszahlbar wird
  const bG = await bestellung([item(1)], { vorAbschluss: galerie(0, greta.id) });
  await upd({ orderId: bG.orderId, status: 'bezahlt', paymentStatus: 'bezahlt' }); await upd({ orderId: bG.orderId, status: 'versendet' });
  await versandVor(bG.orderId, 31);
  r = await einstellen({ aktiv: false });
  check(r.json?.einstellungen?.aktiv === false && (await req('GET', '/api/pricing')).json.empfehlung === false, 'Programm aus');
  const kAus = await kontoEmpf(greta);
  check((await req('GET', `/api/empfehlung/${annaNeu}`)).json?.gueltig === false && kAus?.programm?.aktiv === false && kAus.programm.mindestAuszahlung === 1 && kAus.teilnahme?.code === null
    && kAus.teilnahme.link === null && kAus.summen?.verfuegbar > 0 && kAus.auszahlung?.moeglich === true, 'aus: Code ungültig; Teilnehmer sieht Beträge weiter (ohne Link) und kann auszahlen lassen', kAus);
  const kBernd = await kontoEmpf(bernd);
  check(JSON.stringify(kBernd) === '{"ok":true,"programm":{"aktiv":false}}', 'aus: ohne Teilnahme kein Abschnitt', kBernd);
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Bernd', bedingungen: true }, { 'x-auth': bernd.token });
  check(r.status === 409 && r.json?.code === 'aus', 'aus: keine neue Teilnahme → 409');
  r = await req('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' }, { 'x-auth': greta.token });
  check(r.json?.ok && r.json.auszahlung?.offen === true && r.json.auszahlungen[0].status === 'offen' && r.json.auszahlungen[0].betrag === kAus.summen.verfuegbar,
    'aus: Auszahlung anfordern geht weiter (/mitmachen § 5)', r.json?.auszahlungen?.[0]);
  const b15 = await bestellung([item(1)], { empfehlung: annaNeu, vorAbschluss: galerie(0, greta.id) });
  check(!order(b15.orderId).empfehlung && order(b15.orderId).provisionen === undefined, 'aus: keine Zuordnung, keine Provision (auch nicht für Galerie)');
  const ad2 = (await admin('GET', '/api/admin/empfehlung')).json;
  check(ad2.teilnehmer.length === 3 && ad2.auszahlungen.length === 3 && order(b1.orderId).provisionen.length === 2, 'aus: gespeicherte Teilnahmen, Provisionen und Auszahlungen bleiben');
  await einstellen({ aktiv: true });

  console.log('\n— Sperre und gelöschtes Konto: Auszahlung vom Admin angelegt');
  const dora = await konto('Dora Doppel', 'dora@example.test');
  r = await req('POST', '/api/auth/empfehlung/start', { alias: 'Dora', bedingungen: true }, { 'x-auth': dora.token });
  const doraCode = r.json?.teilnahme?.code;
  const bD = await bestellung([item(2)], { empfehlung: doraCode });
  await upd({ orderId: bD.orderId, status: 'bezahlt', paymentStatus: 'bezahlt' }); await upd({ orderId: bD.orderId, status: 'versendet' });
  await versandVor(bD.orderId, 31);
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: dora.id, gesperrt: true });
  const kD = await kontoEmpf(dora);
  const dVerf = kD?.summen?.verfuegbar;
  check(kD?.teilnahme?.gesperrt === true && dVerf > 1 && kD.auszahlung.moeglich === false && kD.teilnahme.kennung === doraCode, 'Dora gesperrt: Beträge sichtbar, keine eigene Anforderung, Code als Kennung', kD);
  const anl = (body) => admin('POST', '/api/admin/empfehlung/anlegen', body);
  check((await anl({ userId: 'gibt-es-nicht', betrag: 1, art: 'ueberweisung' })).status === 404, 'anlegen: unbekannter Teilnehmer → 404');
  check((await anl({ userId: dora.id, betrag: cent(dVerf + 0.01), art: 'ueberweisung' })).status === 400 && (await anl({ userId: dora.id, betrag: 0, art: 'ueberweisung' })).status === 400
    && (await anl({ userId: dora.id, betrag: 1.005, art: 'ueberweisung' })).status === 400 && (await anl({ userId: dora.id, betrag: 1, art: 'bar' })).status === 400,
  'anlegen: mehr als verfügbar, 0 €, drei Nachkommastellen, unbekannte Art → 400');
  check((await req('POST', '/api/admin/empfehlung/anlegen', { userId: dora.id, betrag: 1, art: 'ueberweisung' })).status === 401, 'anlegen nur mit Admin-Anmeldung');
  r = await anl({ userId: dora.id, betrag: 1, art: 'ueberweisung', notiz: 'Teil ohne Verstoß' });
  const azD = r.json?.auszahlungen?.find((a) => a.userId === dora.id && a.status === 'offen');
  check(r.json?.ok && azD?.betrag === 1 && azD.angelegt === 'admin' && azD.code === doraCode && !azD.ziel && azD.notiz === 'Teil ohne Verstoß', 'Admin legt für die gesperrte Dora eine Teilauszahlung (1 €) an', azD);
  check((await anl({ userId: dora.id, betrag: 1, art: 'ueberweisung' })).status === 409, 'zweite, solange eine offen ist → 409');
  r = await admin('POST', '/api/admin/empfehlung/auszahlung', { id: azD.id, aktion: 'ausgezahlt', art: 'ueberweisung' });
  const dRest = cent(dVerf - 1);
  check(r.json?.ok && (await kontoEmpf(dora)).summen.verfuegbar === dRest, 'als ausgezahlt markiert, Rest bleibt verfügbar', dRest);
  r = await req('POST', '/api/auth/delete', { passwort: 'geheim-12345' }, { 'x-auth': dora.token });
  check(r.json?.ok, 'Dora löscht ihr Konto', r.json);
  let adD = (await admin('GET', '/api/admin/empfehlung')).json;
  const zeileD = adD.teilnehmer.find((t) => t.userId === dora.id);
  check(zeileD?.geloescht === true && zeileD.code === doraCode && zeileD.summen.verfuegbar === dRest && !zeileD.name && !zeileD.email, 'Admin: Zeile „Konto gelöscht“ mit Code und offener Provision', zeileD);
  check((await anl({ userId: dora.id, betrag: dRest, art: 'guthaben' })).status === 400, 'gelöschtes Konto: kein Guthaben-Code (niemand bekommt die Mail) → 400');
  r = await anl({ userId: dora.id, betrag: dRest, art: 'ueberweisung' });
  const azD2 = r.json?.auszahlungen?.find((a) => a.userId === dora.id && a.status === 'offen');
  check(r.json?.ok && azD2?.betrag === dRest && r.json.auszahlungen.find((a) => a.id === azD2.id)?.kontoGeloescht === true, 'gelöschtes Konto: Auszahlung per Überweisung angelegt', azD2);
  await admin('POST', '/api/admin/empfehlung/auszahlung', { id: azD2.id, aktion: 'ausgezahlt', art: 'ueberweisung', notiz: 'auf Nachricht mit Code' });
  adD = (await admin('GET', '/api/admin/empfehlung')).json;
  check(!adD.teilnehmer.some((t) => t.userId === dora.id), 'alles ausgezahlt → Zeile „Konto gelöscht“ verschwindet (Auszahlungen bleiben als Beleg)', adD.teilnehmer.map((t) => t.userId));

  console.log('\n— Druckdatei-Download abschaltbar');
  // Seit 04.12.2026 lädt die Kasse keine Druckdatei mehr hoch — hier liegt eine wie bei einer älteren Bestellung (Altbestand)
  writeFileSync(path.join(ORDERS, b1.orderId, 'modell-1-vase.stl'), Buffer.alloc(84 + 50, 0).fill(1, 80, 81));
  const stl = `/orders/${b1.orderId}/modell-1-vase.stl?k=${encodeURIComponent(b1.accessKey)}`;
  check((await req('GET', stl)).status === 200, 'Download an: Druckdatei mit Schlüssel abrufbar');
  r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), shop: { stlDownload: 'nein' } });
  check(r.status === 400, 'stlDownload kein Wahrheitswert → 400');
  r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland', stlDownload: false } });
  check(r.json?.ok && r.json.settings.shop.stlDownload === false && (await req('GET', '/api/pricing')).json.stlDownload === false, 'aus: gespeichert, /api/pricing stlDownload false');
  check((await req('GET', stl)).status === 404 && (await req('GET', `/orders/${b1.orderId}/modell-1-vase.stl`, undefined, { 'x-admin-key': ADMIN })).status === 200
    && (await req('GET', `/orders/${b1.orderId}/rechnung.html?k=${encodeURIComponent(b1.accessKey)}`)).status === 200, 'aus: Druckdatei nur mit Admin-Anmeldung, Beleg-Link bleibt');
  r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), shop: { lieferzeit: '6–9 Werktage' } });
  check(r.json?.settings?.shop?.stlDownload === false, 'älterer Admin-Tab ohne Feld: Einstellung bleibt aus');
  const agb = (await req('GET', '/agb')).text, dsx = (await req('GET', '/datenschutz')).text;
  check(!agb.includes('herunterladen') && !dsx.includes('Druckdatei herunterladen'), 'aus: AGB und Datenschutz ohne Download-Satz');
  const index = readFileSync(path.join(ROOT, 'public/index.html'), 'utf8'), appJs = readFileSync(path.join(ROOT, 'public/js/app.js'), 'utf8'), css = readFileSync(path.join(ROOT, 'public/css/style.css'), 'utf8');
  check(index.includes('id="btn-download"') && index.includes('id="mb-download"') && index.includes('class="stl-aus" hidden') && /body\.stl-aus #btn-download, body\.stl-aus #mb-download, body\.stl-aus \.hh-stl \{ display: none !important; \}/.test(css)
    && /if \(!downloadErlaubt\(\)\) return;/.test(appJs) && /applyDownloadSchalter\(\);/.test(appJs), 'Shop: Knöpfe per Klasse stl-aus weg, Klick löst nichts aus, Satz unter dem Kaufknopf getauscht');
  // Schon im ausgelieferten HTML (server.js startseite → lib/startseite.js kerninfoEinsetzen): ohne JS kein Download-Satz sichtbar
  const ausHtml = (await req('GET', '/')).text;
  const sichtbarAus = ausHtml.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<span class="stl-an" hidden>[^<]*<\/span>/g, '').replace(/\stitle="[^"]*"/g, '');
  check(/<body class="ss stl-aus">/.test(ausHtml) && !/<span class="stl-an">/.test(ausHtml) && !/<span class="stl-aus" hidden>/.test(ausHtml) && /<span class="stl-aus">Einzeln für dich gedruckt/.test(ausHtml)
    && !/Bambu Studio|3MF/.test(sichtbarAus), 'aus: ausgelieferte Startseite mit body.stl-aus, Download-Sätze nur noch versteckt (bzw. im title)');
  await admin('POST', '/api/admin/settings', { baseRev: await rev(), shop: { stlDownload: true } });
  check((await req('GET', stl)).status === 200, 'wieder an: Druckdatei mit Schlüssel abrufbar');
  const anHtml = (await req('GET', '/')).text;
  check(/<body class="ss">/.test(anHtml) && /<span class="stl-an">Druckfertige STL/.test(anHtml) && /<span class="stl-aus" hidden>/.test(anHtml), 'wieder an: ausgelieferte Startseite wie die Datei (Download-Sätze sichtbar)');

  console.log('\n— Rechtsseite /mitmachen, Startseite');
  r = await req('GET', '/mitmachen');
  check(r.status === 200 && r.text.includes('Mitmachen: Galerie und Empfehlungsprogramm') && r.text.includes('20&nbsp;%') && r.text.includes('15&nbsp;%') && r.text.includes('1,00') && r.text.includes('href="/mitmachen"'),
    '/mitmachen: Seite mit den Sätzen aus den Einstellungen, in der Navigation', r.status);
  check((await req('GET', '/mitmachen/')).status === 200 && (await req('GET', '/Mitmachen')).status === 301, '/mitmachen/ und /Mitmachen (301) wie die übrigen Rechtsseiten');
  check((await req('GET', '/sitemap.xml')).text.includes(`${PUBLIC}/mitmachen`), 'sitemap.xml enthält /mitmachen');
  check(index.includes('<a href="/mitmachen">Mitmachen</a>') && index.includes('id="acc-empfehlung"') && index.includes('id="cart-empfehlung"') && index.includes('id="co-empfehlung"')
    && index.includes('id="acc-del-empf"'), 'Startseite: Fußzeilen-Link, Platz für Konto-Abschnitt, „Empfohlen von“ in Warenkorb und Kasse, Hinweis im Lösch-Formular');
  check(/<span class="stl-an">Zweites Filament – die Druckdatei kommt als 3MF[^<]*<\/span><span class="stl-aus" hidden>Zweites Filament – die Schrift wird/.test(index),
    'Download aus: der Satz zur 3MF-Datei bei der Schriftfarbe wird getauscht');
  const empfJs = readFileSync(path.join(ROOT, 'public/js/empfehlung.js'), 'utf8');
  check(/NACHPRUEFEN_MS = 864e5/.test(empfJs) && /vorlaeufig: true/.test(empfJs) && /Date\.now\(\) - Date\.parse\(r\.geprueft/.test(empfJs),
    'Shop: gemerkter Code höchstens einmal am Tag nachgeprüft, ohne Antwort vorläufig gemerkt');
  const ds2 = (await req('GET', '/datenschutz')).text;
  check(ds2.includes('id="empfehlung"') && ds2.includes('id="galerie"'), '/datenschutz: Abschnitte Empfehlungsprogramm und Galerie');

  console.log('\n— Löschfrist der Auszahlungsangaben (Neustart)');
  await stop();
  const al = JSON.parse(readFileSync(path.join(DATA, 'auszahlungen.json'), 'utf8'));
  al.find((a) => a.id === az.id).ausgezahltAt = new Date(Date.now() - 31 * 864e5).toISOString();
  writeFileSync(path.join(DATA, 'auszahlungen.json'), JSON.stringify(al, null, 2));
  await start();
  await warte(() => /IBAN\/PayPal-Adresse in 1 Auszahlung\(en\) gelöscht/.test(logText), 10000);
  const nach = JSON.parse(readFileSync(path.join(DATA, 'auszahlungen.json'), 'utf8')).find((a) => a.id === az.id);
  check(!nach.ziel && !nach.kontoinhaber && nach.zielGeloeschtAt && nach.zielMaskiert === 'DE•• •••• •••• 3000' && nach.betrag === auszahlbarAnna, '30 Tage nach der Auszahlung: IBAN und Kontoinhaber gelöscht, Betrag und Maske bleiben', nach);
  check((await kontoEmpf(anna)).summen.ausgezahlt === auszahlbarAnna, 'nach dem Neustart: Summen unverändert (data/auszahlungen.json geladen)');
  writeFileSync(path.join(DATA, 'auszahlungen.json'), '{ kaputt');
  await stop().catch(() => {});
  logText = '';
  const kaputt = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS } });
  let ausgabe = ''; kaputt.stdout.on('data', (d) => { ausgabe += d; }); kaputt.stderr.on('data', (d) => { ausgabe += d; });
  const code = await new Promise((r) => kaputt.once('exit', r));
  check(code === 1 && /Start abgebrochen: .*auszahlungen\.json ist beschädigt/.test(ausgabe), 'beschädigte auszahlungen.json → Start abgebrochen (nichts wird überschrieben)', ausgabe.slice(-300));
}

try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
finally { await stop(); await smtp?.close(); rmSync(DIR, { recursive: true, force: true }); }
console.log(`\n${fail ? '❌' : '✓'} ${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
