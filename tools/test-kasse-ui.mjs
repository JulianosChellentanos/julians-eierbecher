#!/usr/bin/env node
// test-kasse-ui.mjs — Server-Teil der Kassen-/Konto-Oberfläche gegen eine eigene, frische Shop-Instanz
//
//   node tools/test-kasse-ui.mjs        startet server.js mit eigenem DATA_DIR/ORDERS_DIR unter tmp-tests/ (freier Port, Mail und
//                                       PayPal aus — es geht keine Mail hinaus) und räumt danach auf. Exit 0 = alles bestanden.
//
// Geprüft: Farbschrift (Schriftfarbe mit Namen an der Bestellung, auf der Rechnung, in den Mails — ohne interne Kennung und ohne
// „3MF, 2 Filamente“), Kassen-Meldungen je Feld (feld für die Markierung) und PLZ nach dem Liefergebiet (Browser- und Server-Wortlaut
// gleich), Konto-Adresse (vollständig oder leer, PLZ), Bezugspreis der Aktionen (Rechnung/Mail = Kasse: pricing.js aus /api/pricing ⇔
// gespeicherte aktionRef/ersparnisRef/prozentOk, auch nach einer früheren Aktion), ältere Bestellungen unverändert, Danke-Angaben aus
// /complete (Betrag, Bankverbindung, Verwendungszweck; 0 €), Widerrufe im Konto, Texte/Attribute der Kasse in index.html, verlorene
// Antworten (GET /api/order/<ID>/stand nach einem Abschluss ohne Antwort; PayPal-Checkout mit derselben Zahlung → dieselbe offene
// Bestellung), Warenkorb und Kasse mit Lampenschirmen (Hinweise und Häkchen je nach Inhalt, /#warenkorb, Änderungen aus einem anderen
// Tab oder von /lampen — die Funktionen aus cart.js mit nachgestellter Seite). PayPal wird dabei nie angesprochen: Client-ID ohne Secret, die Zahlungen stehen vorab im Capture-Speicher.
// Die Bedienung im Browser (Enter, PayPal-Auswahl, Meldungen statt alert) prüft ein Puppeteer-Lauf, siehe README „Kasse“.
import { spawn } from 'node:child_process';
import net from 'node:net';
import { mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../public/js/pricing.js';
import { lineParts, aktionText, aktionSummary } from '../lib/mail-templates.js';
import { BESCHAFFENHEIT_TEXTE, BESCHAFFENHEIT_FASSUNG, BESCHAFFENHEIT_LAMPE_TEXTE, BESCHAFFENHEIT_LAMPE_FASSUNG } from '../lib/produkthinweise.js';
import { KORB_KEY } from '../public/js/korb-speicher.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, 'tmp-tests', `test-kasse-ui-${process.pid}`);
const DATA = path.join(TMP, 'data'), ORDERS = path.join(TMP, 'orders');
const ADMIN = 'test-kasse-ui-admin';
let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ''); }
};
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005;
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.unref(); s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3,
  text: '', textSize: 7, textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein', textColor: 'tiefschwarz' };
const KUNDE = { name: 'Erika Mustermann', email: 'kunde@example.test', street: 'Teststraße 12', zip: '12345', city: 'Teststadt', note: '' };
const V = (qty = 1, cfg = {}, rest = {}) => ({ product: 'vase', qty, saucer: false, color: 'elfenbein', colorName: 'Elfenbein', code: null, config: { ...VASE, ...cfg }, ...rest });
const stl = () => { const b = Buffer.alloc(134); b.writeUInt32LE(1, 80); return b; };
// Farbschrift = 3MF: kleinste „ZIP“ mit Kopf- und Endsatz-Signatur (wie modellPruefen sie verlangt)
const mini3mf = () => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(100), Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.alloc(18)]);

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
const lies = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const beleg = (id, f = 'rechnung.html') => { const p = path.join(ORDERS, id, f); return existsSync(p) ? readFileSync(p, 'utf8').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ') : ''; };
const kasse = (items, { kunde = {}, couponCode = null, expectedTotal, headers = {} } = {}) =>
  req('POST', '/api/checkout', { customer: { ...KUNDE, ...kunde }, items, payment: 'vorkasse', couponCode, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal }, headers);
/** Vollständige Vorkasse-Bestellung → { orderId, accessKey, complete } */
async function bestelle(items, { couponCode = null, kunde = {}, headers = {} } = {}) {
  const q = await quote(items, couponCode);
  const co = await kasse(items, { kunde, couponCode, expectedTotal: q.total, headers });
  if (!co.json?.ok) return { fehler: co };
  const { orderId, accessKey } = co.json;
  for (let i = 0; i < items.length; i++) {
    const farbe = String(items[i].config.text || '').trim() && items[i].config.textStyle === 'farbe';
    await req('PUT', `/api/order/${orderId}/stl/${i}`, farbe ? mini3mf() : stl(), { 'x-order-key': accessKey });
  }
  const complete = await req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey });
  return { orderId, accessKey, complete: complete.json };
}

async function start(frisch = true) {
  if (frisch) {
    rmSync(TMP, { recursive: true, force: true });
    mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
    writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: ADMIN }));
  }
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/api/pricing`)).ok) return () => log; } catch { /* startet noch */ }
    await sleep(150);
  }
  throw new Error(`Server startet nicht:\n${log}`);
}

let serverLog = () => '';
try {
  serverLog = await start();
  const d0 = (await admin('GET', '/api/admin/data')).json;
  // Preise bleiben auf dem Stand der Neuinstallation (sonst läge ein anderer Preis im 30-Tage-Fenster der Aktionen unten)
  check((await setze({ company: { owner: 'Julian Test', iban: 'DE02 1203 0000 0000 2020 51', bic: 'BYLADEM1001', bank: 'Testbank' } })).status === 200, 'Bankverbindung speichern → 200');

  console.log('1) Farbschrift: Schriftfarbe mit Namen');
  const farb = V(1, { text: 'Für Oma', textStyle: 'farbe', textColor: 'tiefschwarz', pattern: 'lamellen', depth: 2 }, { color: 'terrakotta', colorName: 'Terrakotta' });
  const bF = await bestelle([farb]);
  check(!!bF.complete?.ok, 'Farbschrift-Bestellung abgeschlossen', bF.fehler?.json || bF.complete);
  const oF = lies(bF.orderId);
  check(oF.lines[0].textColorName === 'Tiefschwarz', 'order.lines[].textColorName = „Tiefschwarz“', oF.lines[0].textColorName);
  const rF = beleg(bF.orderId);
  check(rF.includes('Gravur „Für Oma“ (Farbschrift, Schriftfarbe Tiefschwarz)') && !rF.includes('3MF') && !rF.includes('Filament'), 'Rechnung: „(Farbschrift, Schriftfarbe Tiefschwarz)“ ohne 3MF/Filamente', rF.match(/Gravur[^)]*\)/)?.[0]);
  const lp = lineParts(oF.lines[0]).join(' · ');
  check(lp.includes('Schriftfarbe Tiefschwarz') && !/tiefschwarz/.test(lp), 'Mail-Zeile: „Schriftfarbe Tiefschwarz“ (nicht die Kennung)', lp);
  const alt = { ...oF.lines[0] }; delete alt.textColorName;   // Bestellung von vor dem Feld
  check(lineParts(alt, { colors: [{ id: 'tiefschwarz', name: 'Tiefschwarz' }] }).join().includes('Schriftfarbe Tiefschwarz') && !lineParts(alt).join().includes('tiefschwarz'),
    'Mail-Zeile älterer Bestellung: Name über die Farbliste, nie die Kennung');
  const druck = await admin('GET', `/admin/druckzettel/${bF.orderId}`);
  check(druck.status === 200 && druck.text.includes('3MF') && druck.text.includes('Tiefschwarz'), 'Druckzettel nennt weiter 3MF und die Schriftfarbe');

  console.log('2) Kassen-Meldungen je Feld, PLZ nach dem Liefergebiet');
  const it1 = [V(1)];
  const q1 = await quote(it1);
  const F = async (kunde) => { const r = await kasse(it1, { kunde, expectedTotal: q1.total }); return { status: r.status, feld: r.json?.feld, error: r.json?.error, ok: r.json?.ok }; };
  const auth = await import('../public/js/auth.js');   // Browser-Wortlaut (plzFehler) — muss dem Server gleichen
  P.setPricing((await req('GET', '/api/pricing')).json);
  for (const [name, kunde, feld, muster] of [
    ['E-Mail anna@localhost', { email: 'anna@localhost' }, 'email', /E-Mail-Adresse/],
    ['Name nur Leerzeichen', { name: '   ' }, 'name', /Namen/],
    ['Straße leer', { street: ' ' }, 'street', /Straße/],
    ['Ort leer', { city: '' }, 'city', /Ort/],
    ['PLZ 1234', { zip: '1234' }, 'zip', /5 Ziffern – fehlt vorne eine 0/],
    ['PLZ ABCDE', { zip: 'ABCDE' }, 'zip', /5 Ziffern/],
    ['PLZ 00000', { zip: '00000' }, 'zip', /5 Ziffern/],
  ]) {
    const r = await F(kunde);
    check(r.status === 400 && r.feld === feld && muster.test(r.error || ''), `${name} → 400, feld ${feld}: „${r.error}“`, r);
    if (feld === 'zip') check(auth.plzFehler(kunde.zip) === r.error, `${name}: Browser (auth.js plzFehler) meldet denselben Text`, auth.plzFehler(kunde.zip));
  }
  check(auth.plzFehler('01067') === '' && (await F({ zip: '01067' })).ok === true, 'PLZ 01067 → Browser und Server nehmen sie an');
  await setze({ shop: { liefergebiet: 'Deutschland und Österreich' } });
  P.setPricing((await req('GET', '/api/pricing')).json);
  check((await F({ zip: '1010' })).ok === true && auth.plzFehler('1010') === '', 'Liefergebiet „Deutschland und Österreich“: PLZ 1010 (4 Ziffern) gilt');
  await setze({ shop: { liefergebiet: 'Deutschland' } });
  P.setPricing((await req('GET', '/api/pricing')).json);

  console.log('3) Konto-Adresse');
  const reg = await req('POST', '/api/auth/register', { name: 'Konto Tester', email: 'konto@example.test', password: 'geheim12345' });
  const tok = reg.json?.token;
  const xa = { 'x-auth': tok };
  const adr = async (a) => { const r = await req('POST', '/api/auth/address', a, xa); const me = await req('GET', '/api/auth/me', undefined, xa); return { status: r.status, json: r.json, address: me.json?.user?.address }; };
  let a = await adr({ street: 'Kontoweg 7', zip: 'ABCDE', city: 'Kontostadt' });
  check(a.status === 400 && a.json.feld === 'zip' && !a.address, 'PLZ „ABCDE“ → 400, nichts gespeichert', a);
  a = await adr({ street: '   ', zip: '12345', city: '' });
  check(a.status === 400 && /vollständig/.test(a.json.error) && !a.address, 'unvollständig (Straße nur Leerzeichen, Ort leer) → 400', a);
  a = await adr({ street: 'Kontoweg 7', zip: '12345', city: 'Kontostadt' });
  check(a.status === 200 && a.address?.zip === '12345', 'vollständige Adresse → gespeichert', a);
  a = await adr({ street: '', zip: '', city: '' });
  check(a.status === 200 && a.address?.street === '' && a.address?.zip === '', 'alle Felder leer → Adresse entfernt', a);
  check((await req('POST', '/api/auth/address', { street: 'X 1', zip: '12345', city: 'Y' })).status === 401, 'ohne Anmeldung → 401');

  console.log('4) Aktion: Rechnung und Mail mit dem Bezugspreis der Kasse');
  const pruefeAktion = async (titel, items) => {
    const pr = (await req('GET', '/api/pricing')).json;
    P.setPricing(pr); P.setColors((await req('GET', '/api/colors')).json);
    const kasseZeilen = items.map((it) => P.linePrice(it));
    const b = await bestelle(items);
    check(!!b.complete?.ok, `${titel}: Bestellung abgeschlossen`, b.fehler?.json || b.complete);
    const o = lies(b.orderId);
    const rech = beleg(b.orderId);
    check(!rech.includes('Normalpreis'), `${titel}: Rechnung ohne „Normalpreis“`);
    o.lines.forEach((l, i) => {
      const k = kasseZeilen[i];
      if (!(l.aktionProzent > 0)) { check(!('aktionRef' in l), `${titel} Zeile ${i + 1} ohne Aktion: kein aktionRef`); return; }
      const erwartet = k.lineRef != null ? { preis: k.lineRef, prozent: k.refProzent, ersparnis: k.ersparnisRef } : null;
      check(JSON.stringify(l.aktionRef) === JSON.stringify(erwartet), `${titel} Zeile ${i + 1} (${l.config.pattern}×${l.qty}): aktionRef = Kasse ${JSON.stringify(erwartet)}`, l.aktionRef);
      const text = aktionText(l, d0.settings);
      check(rech.includes(text.replace(/ /g, ' ')) && (erwartet ? text.includes(`−${erwartet.prozent} %`) : !/%/.test(text)), `${titel} Zeile ${i + 1}: Rechnung „${text}“`);
    });
    for (const ak of o.aktionen) {
      const zeilen = items.map((it, i) => [it, kasseZeilen[i]]).filter(([, k]) => k.aktionId === ak.id);
      const sum = Math.round(zeilen.reduce((s, [, k]) => s + k.ersparnisRef, 0) * 100) / 100;
      const pa = P.aktionenActive().find((x) => x.id === ak.id);
      check(near(ak.ersparnisRef, sum) && ak.prozentOk === P.aktionProzentGueltig(pa), `${titel} Aktion „${ak.name}“: Ersparnis ${ak.ersparnisRef} = Kasse ${sum}, Prozent nennen ${ak.prozentOk}`, ak);
      const zeile = aktionSummary({ aktionen: [ak] }, d0.settings)[0];
      if (sum > 0) check(!!zeile && rech.includes(zeile.value.replace(/ /g, ' ')) && zeile.label.includes('niedrigsten Preis der letzten 30 Tage') && (ak.prozentOk ? zeile.label.includes(`−${ak.prozent} %`) : !zeile.label.includes('%')), `${titel}: Ersparniszeile „${zeile?.label} ${zeile?.value}“`);
      else check(!zeile, `${titel} Aktion „${ak.name}“ ohne Bezugspreis: keine Ersparniszeile`);
    }
    return o;
  };
  const jetzt = Date.now();
  const AKT = (start) => [
    { name: 'Herbstaktion', prozent: 20, start: new Date(start).toISOString(), ende: new Date(start + 86400e3).toISOString(), produkte: 'vase', muster: ['wellen'], mengenrabatt: false, hinweis: '', aktiv: true },
    { name: 'Lamellen-Tage', prozent: 10, start: new Date(start).toISOString(), ende: new Date(start + 86400e3).toISOString(), produkte: 'vase', muster: ['lamellen'], mengenrabatt: true, hinweis: '', aktiv: true },
  ];
  const posten = [V(2, { pattern: 'wellen' }), V(2, { pattern: 'lamellen', depth: 4 }), V(1, { pattern: 'rippen' }), V(1, { pattern: 'wellen', height: 180 })];
  check((await setze({ aktionen: AKT(jetzt - 1000) })).status === 200, 'Aktionen ohne Vorgeschichte gesetzt');
  const oA = await pruefeAktion('ohne Vorlauf', posten);
  check(oA.lines.filter((l) => l.aktionProzent > 0).every((l) => l.aktionRef?.prozent >= 1) && oA.aktionen.every((x) => x.prozentOk === true && x.ersparnisRef > 0),
    'ohne Vorlauf: jede Aktionszeile mit Bezugspreis, die Aktionen dürfen ihre Prozentzahl nennen', { lines: oA.lines.map((l) => l.aktionRef), aktionen: oA.aktionen });
  // Vorlauf: eine kurze −15-%-Aktion liegt im 30-Tage-Fenster → kleinere Bezugspreise, keine Prozentzahl der Aktion
  await setze({ aktionen: [] }); await sleep(30);
  await setze({ aktionen: [{ name: 'Vorlauf', prozent: 15, start: new Date(Date.now() - 120e3).toISOString(), ende: new Date(Date.now() + 86400e3).toISOString(), produkte: 'vase', muster: [], mengenrabatt: false, hinweis: '', aktiv: true }] });
  await sleep(30); await setze({ aktionen: [] }); await sleep(30);
  await setze({ aktionen: AKT(Date.now()) });
  const oB = await pruefeAktion('nach −15-%-Vorlauf', posten);
  check(oB.aktionen.every((x) => x.prozentOk === false), 'nach Vorlauf: keine Aktion nennt ihre Prozentzahl', oB.aktionen.map((x) => x.prozentOk));
  await setze({ aktionen: [] });
  // Ältere Bestellung (ohne aktionRef/ersparnisRef): Text wie bisher
  const altL = { qty: 2, aktionProzent: 20, uvp: 24.9, aktionName: 'Herbstaktion' };
  check(aktionText(altL, d0.settings).startsWith('Normalpreis 24,90') && aktionSummary({ aktionen: [{ id: 'x', name: 'Herbstaktion', prozent: 20, ersparnis: 4.98 }] }, d0.settings)[0]?.label === 'Aktion „Herbstaktion“ −20 %: Ersparnis',
    'ältere Bestellung ohne Bezugspreis-Felder: Mail-/Rechnungstext unverändert');

  console.log('5) Danke-Angaben aus /complete');
  const bD = await bestelle([V(1)]);
  const c = bD.complete || {};
  check(c.ok && near(c.zuZahlen, lies(bD.orderId).total) && near(c.gesamtbetrag, c.zuZahlen) && c.zahlungsfristTage === 14, 'Vorkasse: zuZahlen = Rechnungsbetrag, Zahlungsfrist 14 Tage', c);
  check(c.bank?.iban === 'DE02 1203 0000 0000 2020 51' && c.bank?.verwendungszweck === bD.orderId && c.bank?.empfaenger === 'Julian Test' && c.bank?.bic === 'BYLADEM1001', 'Bankverbindung wie auf der Rechnung, Verwendungszweck = Bestellnummer', c.bank);
  const rD = beleg(bD.orderId);
  check(rD.includes('DE02 1203 0000 0000 2020 51') && rD.includes(bD.orderId), 'Rechnung nennt dieselbe IBAN und Bestellnummer');
  const nochmal = await req('POST', `/api/order/${bD.orderId}/complete`, {}, { 'x-order-key': bD.accessKey });
  check(nochmal.json?.ok && nochmal.json?.bank?.verwendungszweck === bD.orderId, 'erneuter Abschluss (Antwort verloren) liefert dieselben Angaben');
  check((await req('POST', `/api/order/${bD.orderId}/complete`, {})).status === 404, 'ohne Schlüssel keine Angaben (404)');
  await setze({ coupons: [{ code: 'GANZ', type: 'percent', value: 100, minOrder: 0, active: true, mitAktion: true }] });
  const b0 = await bestelle([V(2)], { couponCode: 'GANZ' });
  check(b0.complete?.ok && b0.complete.zuZahlen === 0 && !b0.complete.bank, '0 €: zuZahlen 0, keine Bankverbindung', b0.complete);

  console.log('6) Widerruf im Konto');
  const reg2 = await req('POST', '/api/auth/register', { name: 'Wider Ruf', email: 'widerruf@example.test', password: 'geheim12345' });
  const xa2 = { 'x-auth': reg2.json?.token };
  const bW = await bestelle([V(1)], { kunde: { email: 'widerruf@example.test', name: 'Wider Ruf' }, headers: xa2 });
  let me = await req('GET', '/api/auth/me', undefined, xa2);
  check(Array.isArray(me.json?.orders?.[0]?.widerrufe) && me.json.orders[0].widerrufe.length === 0, 'Konto: Bestellung ohne Widerruf → widerrufe []');
  const w = await req('POST', '/api/widerruf', { name: 'Wider Ruf', email: 'widerruf@example.test', orderId: bW.orderId, nachricht: '' });
  check(w.status === 200, 'Widerruf abgeschickt → 200', w.json);
  me = await req('GET', '/api/auth/me', undefined, xa2);
  const wr = me.json?.orders?.find((o) => o.orderId === bW.orderId)?.widerrufe || [];
  check(wr.length === 1 && /^WR-\d{6}-/.test(wr[0].ref) && !!Date.parse(wr[0].at) && Object.keys(wr[0]).sort().join() === 'at,ref', 'Konto zeigt den Widerruf (nur Referenz und Zeitpunkt)', wr);

  console.log('7) Kasse im HTML (Attribute, Meldezeile, Danke-Bereich)');
  const html = readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const tag = (id) => html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`))?.[0] || '';
  check(['co-name', 'co-email', 'co-street', 'co-zip', 'co-city', 'co-note'].every((id) => /enterkeyhint="next"/.test(tag(id))) && /enterkeyhint="done"/.test(tag('co-coupon')), 'Kassenfelder mit enterkeyhint (next, Gutschein done)');
  check(/autocomplete="address-line1"/.test(tag('co-street')) && /pattern="\[0-9\]\{5\}"/.test(tag('co-zip')), 'Kasse: Straße address-line1, PLZ 5 Ziffern');
  check(/autocomplete="address-line1"/.test(tag('acc-street')) && /inputmode="numeric"/.test(tag('acc-zip')) && /autocomplete="postal-code"/.test(tag('acc-zip')) && /autocomplete="address-level2"/.test(tag('acc-city')), 'Konto-Adresse mit autocomplete/inputmode');
  check(/role="alert"/.test(tag('co-error')) && /hidden/.test(tag('co-error')) && !!tag('confirm-zahlung') && /role="alert"/.test(tag('acc-addr-err')), 'Meldezeilen #co-error/#acc-addr-err (role=alert) und Danke-Bereich #confirm-zahlung vorhanden');
  const cartJs = readFileSync(path.join(ROOT, 'public', 'js', 'cart.js'), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  check(!/\balert\(/.test(cartJs.replace(/if \(text\) alert\(text\)/, '')) && /addEventListener\('keydown'/.test(cartJs) && /pay-paypal'\)\?\.checked\) return/.test(cartJs),
    'cart.js: kein alert() (außer Rückfall ohne Meldezeile), Enter abgefangen, kein Absenden bei PayPal');
  check(/knopf\.addEventListener\('pointerdown'/.test(cartJs) && /!direkt && Date\.now\(\) - enterImFeld < 1000\) return kassenMeldung\(/.test(cartJs),
    'cart.js: Sperre nach Enter gilt nicht für einen echten Klick auf den Bestellknopf und meldet sich sonst');
  check(/\/stand`/.test(cartJs) && /offeneKasse\?\.paypalOrderId\) return submitOrder\('paypal'/.test(cartJs),
    'cart.js: nach verlorenem Abschluss erst nachfragen (…/stand), bezahlte PayPal-Kasse auch über den Bestellknopf fortsetzen');

  console.log('8) Verlorene Antworten: Stand einer offenen Kasse, PayPal-Checkout mit derselben Zahlung');
  const it8 = [V(1, { pattern: 'wellen' })];
  const q8 = await quote(it8);
  const st8 = (id, key) => req('GET', `/api/order/${id}/stand`, undefined, key ? { 'x-order-key': key } : {});
  const o8 = (await kasse(it8, { expectedTotal: q8.total })).json;
  const vorStand = readFileSync(path.join(ORDERS, o8.orderId, 'order.json'), 'utf8');
  let s8 = await st8(o8.orderId, o8.accessKey);
  check(s8.status === 200 && s8.json?.abgeschlossen === false && s8.json?.storniert === false, 'Stand einer offenen Kasse: abgeschlossen false', s8.json);
  check(readFileSync(path.join(ORDERS, o8.orderId, 'order.json'), 'utf8') === vorStand, 'Stand-Abfrage ändert die Bestellung nicht');
  check((await st8(o8.orderId)).status === 404 && (await st8(o8.orderId, 'falsch')).status === 404 && (await st8('FS-000000-0000', 'x')).status === 404, 'Stand ohne/mit falschem Schlüssel bzw. unbekannte Nummer → 404');
  await req('PUT', `/api/order/${o8.orderId}/stl/0`, stl(), { 'x-order-key': o8.accessKey });
  await req('POST', `/api/order/${o8.orderId}/complete`, {}, { 'x-order-key': o8.accessKey });
  s8 = await st8(o8.orderId, o8.accessKey);
  check(s8.status === 200 && s8.json?.abgeschlossen === true, 'Stand nach dem Abschluss: abgeschlossen true', s8.json);
  // PayPal „an“ ohne Secret (der Server kann PayPal nie erreichen) und zwei eingezogene Zahlungen im Capture-Speicher → Neustart
  check((await setze({ paypal: { enabled: true, sandbox: true, clientId: 'test-ohne-verbindung' } })).status === 200, 'PayPal mit Client-ID ohne Secret eingeschaltet');
  const exit = new Promise((r) => child.once('exit', r)); child.kill(); await exit;
  const PP1 = 'PPTESTWIEDER00001', PP2 = 'PPTESTWIEDER00002';
  const cap = { amount: q8.total.toFixed(2), currency: 'EUR', capturedAt: new Date().toISOString(), usedBy: null };
  writeFileSync(path.join(DATA, 'paypal-captures.json'), JSON.stringify({ [PP1]: cap, [PP2]: cap }));
  serverLog = await start(false);
  const pp = (id, kunde = {}) => req('POST', '/api/checkout', { customer: { ...KUNDE, email: 'paypal@example.test', ...kunde }, items: it8, payment: 'paypal', paypalOrderId: id, couponCode: null, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: q8.total });
  const p1 = await pp(PP1);
  check(p1.status === 200 && p1.json?.ok && !p1.json.wiederholt, 'PayPal-Checkout: Bestellung angelegt', p1.json);
  const p2 = await pp(PP1, { note: 'später geändert' });
  check(p2.status === 200 && p2.json?.orderId === p1.json.orderId && p2.json?.accessKey === p1.json.accessKey && p2.json?.wiederholt === true && near(p2.json?.total, p1.json.total),
    'Antwort verloren, dieselbe Zahlung noch einmal → dieselbe offene Bestellung (Schlüssel, Betrag)', p2.json);
  check(lies(p1.json.orderId).customer.note === '', 'die Wiederholung ändert die Bestellung nicht (Anmerkung wie beim ersten Mal)');
  const p3 = await pp(PP1, { email: 'jemand.anderes@example.test' });
  check(p3.status === 400 && /bereits einer Bestellung zugeordnet/.test(p3.json?.error || '') && !p3.json?.orderId, 'andere E-Mail-Adresse → 400, keine Bestellnummer', p3.json);
  await req('PUT', `/api/order/${p1.json.orderId}/stl/0`, stl(), { 'x-order-key': p1.json.accessKey });
  const c8 = await req('POST', `/api/order/${p1.json.orderId}/complete`, {}, { 'x-order-key': p1.json.accessKey });
  check(c8.json?.ok && lies(p1.json.orderId).payment === 'paypal' && lies(p1.json.orderId).paymentStatus === 'bezahlt', 'PayPal-Bestellung abgeschlossen (bezahlt)', c8.json);
  const p4 = await pp(PP1);
  check(p4.status === 400 && !p4.json?.orderId, 'nach dem Abschluss: dieselbe Zahlung → 400 (nie eine zweite Bestellung)', p4.json);
  const mitPP1 = readdirSync(ORDERS).filter((d) => existsSync(path.join(ORDERS, d, 'order.json')) && lies(d).paypalOrderId === PP1);
  check(mitPP1.length === 1, 'genau eine Bestellung zur Zahlung', mitPP1);
  const p5 = await pp(PP2);
  check(p5.status === 200 && p5.json?.orderId && p5.json.orderId !== p1.json.orderId, 'zweite Zahlung → eigene Bestellung', p5.json);

  console.log('9) Lampenschirme in Warenkorb und Kasse');
  const zeileText = (id) => (html.match(new RegExp(`<label[^>]*id="${id}-row"[^>]*>([\\s\\S]*?)</label>`))?.[1] || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '\u00a0').replace(/\s*\n\s*/g, ' ').trim();
  check(/hidden/.test(tag('co-lampe-row')) && !/required/.test(tag('co-lampe')) && !/hidden/.test(tag('co-beschaffenheit-row')) && /required/.test(tag('co-beschaffenheit')) && /hidden/.test(tag('checkout-note-lampe')),
    'zwei Häkchen: das zum Lampenschirm samt Hinweis ist verborgen und nicht Pflicht, bis ein Schirm in der Bestellung ist');
  check(zeileText('co-lampe') === BESCHAFFENHEIT_LAMPE_TEXTE[BESCHAFFENHEIT_LAMPE_FASSUNG] && zeileText('co-beschaffenheit') === BESCHAFFENHEIT_TEXTE[BESCHAFFENHEIT_FASSUNG],
    'Wortlaut beider Häkchen wie in lib/produkthinweise.js (jüngste Fassung)', [zeileText('co-lampe'), zeileText('co-beschaffenheit')]);

  // cart.js braucht die ganze Startseite — die einzelnen Funktionen laufen hier mit nachgestellten Elementen
  const roh = readFileSync(path.join(ROOT, 'public', 'js', 'cart.js'), 'utf8');
  const fn = (name) => roh.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n\\}\\n`))?.[0] || `throw new Error('cart.js: ${name} fehlt');`;
  const istLampe = (it) => it?.product === 'lampe', schirm = { product: 'lampe', qty: 1 }, vase = { product: 'vase', qty: 1 };
  const seite = (ids) => { const el = Object.fromEntries(ids.map((id) => [`#${id}`, { hidden: null, required: null, checked: true, open: false, value: '' }])); return { el, $: (sel) => el[sel] || null }; };
  const H = ['co-beschaffenheit', 'co-beschaffenheit-row', 'co-lampe', 'co-lampe-row', 'checkout-note', 'checkout-note-lampe'];
  const zeigen = (cart, ids = H) => { const s = seite(ids); new Function('$', 'cart', 'istLampe', `${fn('vereinbarungenZeigen')}\nvereinbarungenZeigen();`)(s.$, cart, istLampe); return s.el; };
  const bild = (e) => [['co-beschaffenheit', 'checkout-note'], ['co-lampe', 'checkout-note-lampe']].map(([h, n]) => {
    const [box, zeile, hinweis] = [e[`#${h}`], e[`#${h}-row`], e[`#${n}`]];
    if (!zeile.hidden && !hinweis.hidden && box.required && box.checked) return 'an';
    return zeile.hidden && hinweis.hidden && !box.required && !box.checked ? 'aus' : 'gemischt';
  }).join(' ');
  check(bild(zeigen([vase])) === 'an aus' && bild(zeigen([{ product: 'eierbecher', qty: 6 }])) === 'an aus', 'nur Vasen oder Eierbecher: Häkchen und Hinweis zur Vase, keins zum Lampenschirm');
  check(bild(zeigen([schirm])) === 'aus an', 'nur Lampenschirm: Häkchen und Hinweis zum Schirm; das zur Vase ist weg, nicht Pflicht und nicht angehakt');
  check(bild(zeigen([vase, schirm])) === 'an an', 'beides im Warenkorb: beide Häkchen und beide Hinweise, gesetzte Häkchen bleiben');
  check(zeigen([vase], ['co-beschaffenheit', 'co-beschaffenheit-row', 'checkout-note'])['#co-beschaffenheit'].required === true, 'index.html von vor den Lampenschirmen (noch im Cache): läuft ohne Fehler');

  const daten = (an) => {
    const s = seite(['co-name', 'co-email', 'co-street', 'co-zip', 'co-city', 'co-note', 'co-beschaffenheit', 'co-lampe']);
    for (const [k, v] of Object.entries(an)) s.el[k].checked = v;
    return new Function('$', 'cart', 'cartPayload', 'gueltigerCoupon', 'checkoutTotals', 'warenkorbLieferzeit', 'empfehlungFuerKasse', 'empfehlungQuelleFuerKasse', `${fn('kassenDaten')}\nreturn kassenDaten('vorkasse');`)(
      s.$, [schirm], () => [schirm], () => null, () => ({ total: 50 }), () => ({ text: '' }), () => null, () => null);
  };
  const [d1, d2] = [daten({ '#co-beschaffenheit': false, '#co-lampe': true }), daten({ '#co-beschaffenheit': true, '#co-lampe': false })];
  check(d1.beschaffenheit === false && d1.beschaffenheitLampe === true && d2.beschaffenheit === true && d2.beschaffenheitLampe === false, 'die Kasse schickt beide Häkchen getrennt (beschaffenheit, beschaffenheitLampe)');
  check(/for \(const id of \['#co-beschaffenheit', '#co-lampe'\]\) if \(\$\(id\)\) \$\(id\)\.checked = false;/.test(cartJs), 'nach der Bestellung sind beide Häkchen wieder leer');

  // /#warenkorb: der Block aus initCart samt Ereignissen
  const block = roh.match(/\n  const perAdresse = \(\) => \{[\s\S]*?\n  perAdresse\(\);\n/)?.[0] || '';
  const adresse = (hash, { offen = '' } = {}) => {
    const s = seite(['cart-modal', 'checkout-modal']), ruf = { auf: 0, neu: 0, ersetzt: [] }, hoerer = {};
    if (offen) s.el[offen].open = true;
    const location = { hash, pathname: '/', search: '?ref=x' };
    new Function('$', 'location', 'history', 'window', 'openCart', 'korbNeuLesen', 'KORB_KEY', block)(s.$, location,
      { state: null, replaceState: (_s, _t, url) => { ruf.ersetzt.push(url); location.hash = ''; } }, { addEventListener: (typ, f) => { hoerer[typ] = f; } }, () => { ruf.auf++; }, () => { ruf.neu++; }, KORB_KEY);
    return { ruf, hoerer, location };
  };
  const a1 = adresse('#warenkorb'), a2 = adresse(''), a3 = adresse('#warenkorb', { offen: '#checkout-modal' });
  check(block && a1.ruf.auf === 1 && a1.ruf.ersetzt.join() === '/?ref=x' && a2.ruf.auf === 0 && a2.ruf.ersetzt.length === 0, '/#warenkorb öffnet beim Laden den Warenkorb, danach ist die Adresse sauber (Suchteil bleibt); ohne die Marke passiert nichts', [a1.ruf, a2.ruf]);
  a2.location.hash = '#warenkorb'; a2.hoerer.hashchange();
  check(a2.ruf.auf === 1 && a3.ruf.auf === 0, 'Link innerhalb der Startseite (hashchange) öffnet ihn auch; eine offene Kasse bleibt vorn', [a2.ruf, a3.ruf]);
  a1.hoerer.storage({ key: 'anderes' }); a1.hoerer.pageshow({ persisted: false });
  const still = a1.ruf.neu;
  a1.hoerer.storage({ key: KORB_KEY }); a1.hoerer.storage({ key: null }); a1.hoerer.pageshow({ persisted: true });
  check(still === 0 && a1.ruf.neu === 3, 'Warenkorb in anderem Tab oder auf /lampen geändert, geleerter Speicher, „Zurück“ aus dem Seitenspeicher → neu einlesen; fremde Schlüssel nicht', a1.ruf);

  // korbNeuLesen: der neue Stand gilt, offene Dialoge ziehen nach
  const lesen = (vorher, nachher, { laeuft = false, offen = '', kaputt = false } = {}) => {
    const s = seite(['cart-modal', 'checkout-modal', 'co-coupon']), ruf = [];
    if (offen) s.el[offen].open = true;
    s.el['#checkout-modal'].close = () => { s.el['#checkout-modal'].open = false; ruf.push('zu'); };
    const merke = (n) => () => { ruf.push(n); };
    const cart = new Function('$', 'start', 'nachher', 'kasseLaeuft', 'lampeUngueltig', 'openCart', 'renderBadge', 'renderCart', 'vereinbarungenZeigen', 'applyCoupon', 'renderCheckoutSummary',
      `let cart = start; const cartSig = () => JSON.stringify(cart); const loadCart = () => { cart = nachher; };\n${fn('korbNeuLesen')}\nkorbNeuLesen(); return cart;`)(
      s.$, vorher, nachher, laeuft, () => kaputt, merke('korb'), merke('zahl'), merke('zeilen'), merke('haekchen'), async () => { ruf.push('gutschein'); }, merke('summe'));
    return { cart, ruf: ruf.join() };
  };
  const l1 = lesen([vase], [vase, schirm]), l2 = lesen([vase], [vase, schirm], { offen: '#cart-modal' }), l3 = lesen([vase], [vase, schirm], { offen: '#checkout-modal' });
  check(l1.cart.length === 2 && l1.ruf === 'zahl' && l2.ruf === 'zahl,zeilen' && l3.ruf === 'zahl,haekchen,summe', 'neu einlesen: Schirm von /lampen dazu — Zahl, offener Warenkorb, in der offenen Kasse Häkchen und Summe', [l1, l2, l3]);
  check(lesen([vase], [], { offen: '#checkout-modal' }).ruf === 'zahl,zu,korb' && lesen([vase], [schirm], { offen: '#checkout-modal', kaputt: true }).ruf === 'zahl,zu,korb', 'Kasse offen, Warenkorb inzwischen leer oder nicht bestellbar → zurück zum Warenkorb');
  const l4 = lesen([vase], [], { laeuft: true, offen: '#checkout-modal' });
  check(l4.cart.length === 1 && l4.ruf === '', 'während eine Bestellung läuft, bleibt der gesendete Stand');
} catch (err) {
  fail++;
  console.log('  ✗ Abbruch:', err?.stack || err);
} finally {
  if (child) child.kill();
  if (fail) console.log('\n--- Server-Protokoll (Ende) ---\n' + serverLog().split('\n').slice(-25).join('\n'));
  rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
