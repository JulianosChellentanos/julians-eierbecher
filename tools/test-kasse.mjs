#!/usr/bin/env node
// test-kasse.mjs — Prüft Kasse, Preise, Belege und Einstellungs-Prüfung gegen eine eigene, frische Shop-Instanz
//
//   node tools/test-kasse.mjs            startet server.js mit eigenem DATA_DIR/ORDERS_DIR unter tmp-tests/ (freier Port,
//                                        Mail aus — es geht keine Mail hinaus, PayPal aus) und räumt danach auf
//
// Geprüft: Versandfreigrenze vor Gutschein/Guthaben, Aktion nie teurer als ohne (Gutschein-Sperre nur mit Ersparnis), Browser- und
// Server-Preis gleich (pricing.js ⇔ /api/quote), Null-Betrag (bezahlt erst mit dem Abschluss), Rechnung (Steuerstatus,
// Leistungszeitpunkt, Zahlungshinweis), Steuerwechsel bei Gutschrift/Storno (auch Altbestand ohne order.steuer),
// Storno-Aufheben-Sperre, Storno einer 0-€-Rechnung, Reklamationsgrenzen, Einstellungs-Prüfung (400 statt 500, nichts
// gespeichert), CSV-Spalten, Design-Code, Gutschein-Grenzen (Höchstzahl: eigene abgebrochene Kasse sperrt nicht, Nachprüfung
// beim Abschluss), gemeinsamer Preisstand (preisRegelStand): Bezugspreis an der Bestellung und /api/colors wie vor dem Umbau (Golden),
// vaseDaten = Kasse und Browser. Lampenschirme (Produkt 'lampe'): Preis, getrennte Zustimmungen, Belege, CSV, Gutschein, keine Aktion und
// kein Mengenrabatt, fremde oder veränderte Konfiguration, Produktschalter. Exit 0 = alles bestanden.
import { spawn } from 'node:child_process';
import net from 'node:net';
import vm from 'node:vm';
import { mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../public/js/pricing.js';
import { ohneFinish, pruefePositionen } from '../lib/eingaben.js';
import { lieferzeitText } from '../lib/lieferfrist.js';
import { lampenPreis, LAMPEN_PREIS_VORGABE } from '../public/js/lampen-produkt.js';
import { INSPIRATIONEN } from '../public/lampen/js/lampen-geometrie.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, 'tmp-tests', `test-kasse-${process.pid}`);
const DATA = path.join(TMP, 'data'), ORDERS = path.join(TMP, 'orders');
// Admin-Passwort vorab in settings.json (Klartext) — gilt mit dem alten Standard wie mit der Hash-Umstellung (neuere Stände
// würfeln bei einer Neuinstallation ein zufälliges Passwort und stellen einen Klartext-adminKey beim Start auf einen Hash um)
const ADMIN = 'test-kasse-admin';
let pass = 0, fail = 0;
const check = (cond, label, extra) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
};
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005;
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.unref(); s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3,
  text: '', textSize: 7, textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein' };
const KUNDE = { name: 'Erika Mustermann', email: 'kunde@example.test', street: 'Teststraße 12', zip: '12345', city: 'Teststadt', note: '' };
const V = (qty = 1, cfg = {}, rest = {}) => ({ product: 'vase', qty, saucer: false, color: 'elfenbein', colorName: 'Elfenbein', code: null, config: { ...VASE, ...cfg }, ...rest });
const stl = () => { const b = Buffer.alloc(134); b.writeUInt32LE(1, 80); return b; };

let base = '', child = null, ipNr = 0;
// Jede Anfrage aus einem eigenen Netz (TRUST_PROXY=1): die Missbrauchsbremsen (z. B. 20 Kassen je IP und Stunde) prüft test-daten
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
const daten = async () => (await admin('GET', '/api/admin/data')).json;
const setze = (patch) => admin('POST', '/api/admin/settings', patch);
const quote = async (items, couponCode = null) => (await req('POST', '/api/quote', { items, couponCode })).json;
const lies = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const beleg = (id, f) => { const p = path.join(ORDERS, id, f); return existsSync(p) ? readFileSync(p, 'utf8').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ') : ''; };
const status = (orderId, st, extra = {}) => admin('POST', '/api/admin/order-update', { orderId, status: st, notify: false, ...extra });
const rekla = (body) => admin('POST', '/api/admin/reklamation', { notify: false, ...body });
/** Vollständige Vorkasse-Bestellung: Angebot → Kasse (expectedTotal, kasseStand 3) → Modelle → Abschluss */
async function bestelle(items, couponCode = null, { abschliessen = true, extra = {}, kunde = {} } = {}) {
  const q = await quote(items, couponCode);
  const co = await req('POST', '/api/checkout', { customer: { ...KUNDE, ...kunde }, items, payment: 'vorkasse', couponCode, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: q.total, ...extra });
  if (!co.json?.ok) return { fehler: co, quote: q };
  const { orderId, accessKey } = co.json;
  if (!abschliessen) return { orderId, accessKey, total: co.json.total };
  return { orderId, accessKey, total: co.json.total, ...(await abschluss(orderId, accessKey, items.length)) };
}
/** Modelle hochladen und die Kasse abschließen (auch für eine vorher nur angelegte Kasse) */
async function abschluss(orderId, accessKey, n = 1) {
  for (let i = 0; i < n; i++) await req('PUT', `/api/order/${orderId}/stl/${i}`, stl(), { 'x-order-key': accessKey });
  const c = await req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey });
  return { invoiceNo: c.json?.invoiceNo, complete: c };
}
/** Guthaben über eine erledigte Reklamation („Gutschein“) erzeugen → Code */
async function guthaben(betrag, menge = 3) {
  const b = await bestelle([V(menge)]);
  await status(b.orderId, 'bezahlt');
  await rekla({ orderId: b.orderId, action: 'anlegen', art: 'gutschein', betrag, grund: 'Test' });
  const r = await rekla({ orderId: b.orderId, action: 'erledigen' });
  return r.json?.order?.reklamation?.gutscheinCode;
}

/** Server starten — frisch: leere Instanz; sonst Neustart mit den Daten des Laufs (DATA_DIR und ORDERS_DIR bleiben) */
async function start({ frisch = true } = {}) {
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
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server startet nicht:\n${log}`);
}
/** Server beenden und auf das Ende warten (vor einem Neustart mit veränderten Dateien) */
async function stopp() {
  const c = child;
  child = null;
  if (c && c.exitCode === null) await new Promise((r) => { c.once('exit', r); c.kill(); });
}

let serverLog = () => '';
try {
  serverLog = await start();
  const d0 = await daten();
  // feste Preise für nachvollziehbare Beträge: Vase 24,90 (−10 % ab 2, −15 % ab 3), Größenaufschlag 100 %, Versand 4,90 ab 39 €
  const pricing0 = { ...structuredClone(d0.settings.pricing), volumen: { prozent: 100, euro: 0 }, muster: { lamellen: 3 }, gravur: 3, shipping: { flat: 4.9, freeFrom: 39 } };
  check((await setze({ pricing: pricing0 })).status === 200, 'Preise wie im Shop speichern → 200');
  check(d0.settings.mail.enabled === false && d0.settings.paypal.enabled === false, 'frische Instanz: Mail und PayPal aus');
  // Gutscheine für die Tests (gleich die Gutschein-Prüfung beim Speichern mit)
  const coupons0 = [
    { code: 'P10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: false },
    { code: 'F5', type: 'fixed', value: 5, minOrder: 0, active: true, mitAktion: false },
    { code: 'G100', type: 'percent', value: 100, minOrder: 0, active: true, mitAktion: true },
    { code: 'ALT', type: 'percent', value: 5, minOrder: 0, active: true, mitAktion: false, gueltigBis: '2020-01-31' },
    { code: 'EINMAL', type: 'fixed', value: 2, minOrder: 0, active: true, mitAktion: false, maxEinloesungen: 1 },
    { code: 'EINS', type: 'fixed', value: 3, minOrder: 0, active: true, mitAktion: false, maxEinloesungen: 1 },
    ...['RACEA', 'RACEB', 'RACEC'].map((code) => ({ code, type: 'fixed', value: 2, minOrder: 0, active: true, mitAktion: false, maxEinloesungen: 1 })),
    { code: 'GEWINN', type: 'percent', value: 100, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 1 },
  ];
  check((await setze({ coupons: coupons0 })).status === 200, 'Gutscheine (inkl. „gültig bis“ und Höchstzahl) speichern → 200');

  console.log('1) Versandfreigrenze vor Gutschein und Guthaben');
  const v39 = V(1, { height: 200, text: 'Hallo', pattern: 'lamellen' });   // 39,20 € Warenwert
  const q0 = await quote([v39]), qP = await quote([v39], 'P10'), qF = await quote([v39], 'F5');
  check(near(q0.total, 39.2) && q0.shipping === 0, 'ohne Gutschein: 39,20 versandfrei', q0.total);
  check(qP.shipping === 0 && near(qP.total, 35.28), 'mit 10 %: Versand bleibt frei → 35,28 (vorher 40,18)', [qP.shipping, qP.total]);
  check(qF.shipping === 0 && near(qF.total, 34.2), 'mit 5 €: Versand bleibt frei → 34,20 (vorher 39,10)', [qF.shipping, qF.total]);
  const gh = await guthaben(10);
  check(/^GH-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(gh || ''), 'Guthaben-Code mit eigenem Präfix GH- (nicht wie Belegnummer GS-…)', gh);
  const qG = await quote([V(2)], gh);
  check(qG.shipping === 0 && near(qG.coupon?.off, 10) && near(qG.total, 34.82), 'Guthaben 10 € auf 44,82: versandfrei, zu zahlen 34,82 (vorher 39,72)', [qG.shipping, qG.total]);
  const bG = await bestelle([V(2)], gh);
  const reG = beleg(bG.orderId, 'rechnung.html');
  check(/Gesamtbetrag 44,82/.test(reG) && /Zu zahlen 34,82/.test(reG) && /weder den Gesamtbetrag noch die Versandkostenfreiheit/.test(reG), 'Rechnung: Gesamtbetrag 44,82, Zu zahlen 34,82, Satz zum Guthaben', reG.match(/Zwischensumme.{0,200}/)?.[0]);

  console.log('2) Aktion nie teurer als ohne, Gutschein-Sperre nur mit Ersparnis');
  const jetzt = Date.now();
  const aktion = (prozent, mengenrabatt, muster = []) => setze({ aktionen: [{ name: 'Testaktion', prozent, start: new Date(jetzt - 3600e3).toISOString(), ende: new Date(jetzt + 3600e3).toISOString(), produkte: 'alle', muster, mengenrabatt, aktiv: true }] });
  check((await aktion(10, false)).status === 200, 'Aktion −10 % ohne Mengenrabatt anlegen');
  const a1 = await quote([V(1)]), a3 = await quote([V(3)]), a3p = await quote([V(3)], 'P10');
  check(near(a1.total, 27.31) && a1.lines[0].aktionProzent === 10, '1 Vase: Aktionspreis (27,31)', a1.total);
  check(near(a3.total, 63.49) && a3.lines[0].aktionProzent === 0 && a3.aktion === null, '3 Vasen: Normalpreis mit −15 % (63,49 statt 67,23), keine Aktion', [a3.total, a3.lines[0]]);
  check(a3p.coupon && !a3p.couponError && near(a3p.total, 57.14), '3 Vasen + P10 (nicht mit Aktion kombinierbar): Aktion spart nichts → Gutschein gilt', [a3p.couponError, a3p.total]);
  check((await quote([V(1)], 'P10')).couponError?.includes('nicht mit der Aktion'), '1 Vase + P10: Aktion spart → Gutschein gesperrt (wie bisher)');
  await aktion(10, false, ['wellen']);
  const mix = await quote([V(1), V(3, { pattern: 'wellen' })], 'P10');
  check(mix.coupon && !mix.couponError, 'Aktion nur auf Wellen, Wellen ×3 ohne Ersparnis → Gutschein gilt für den Korb', mix.couponError);
  // Browser (pricing.js) und Server rechnen gleich — auch mit Aktion, Mengenrabatt, Gutschein und Guthaben
  for (const [proz, mr] of [[10, false], [15, true], [5, false]]) {
    await aktion(proz, mr);
    P.setPricing((await req('GET', '/api/pricing')).json); P.setColors((await req('GET', '/api/colors')).json);
    let abw = 0, n = 0, bsp = null;
    for (const qty of [1, 2, 3, 4]) for (const pattern of ['rippen', 'lamellen']) for (const text of ['', 'A']) for (const code of [null, 'P10', 'F5', gh]) {
      const it = V(qty, { pattern, text }); const q = await quote([it], code);
      const lp = P.linePrice(it); const sub = Math.round(lp.line * 100) / 100;
      const t = P.summen(sub, q.coupon?.off || 0, 1); n++;
      if (!near(sub, q.subtotal) || !near(t.shipping, q.shipping) || !near(t.total, q.total) || lp.aktionProzent !== q.lines[0].aktionProzent) { abw++; bsp ||= { qty, pattern, text, code, browser: [sub, t.shipping, t.total], server: [q.subtotal, q.shipping, q.total] }; }
    }
    check(abw === 0, `Aktion −${proz} % (Mengenrabatt ${mr ? 'zusätzlich' : 'nein'}): ${n} Warenkörbe, Browser = Server`, bsp);
  }
  await setze({ aktionen: [] });

  console.log('3) Null-Betrag, Rechnung, Design-Code');
  const zOffen = await bestelle([V(2, {}, { code: 'abc-def' })], 'G100', { abschliessen: false });
  const ozo = lies(zOffen.orderId);
  check(zOffen.total === 0 && ozo.paymentStatus === 'offen' && !ozo.paidAt, '0-€-Kasse vor dem Abschluss: noch offen (nicht in der Druckwarteschlange, wird wie jede abgebrochene Kasse aufgeräumt)', [ozo.paymentStatus, ozo.paidAt]);
  const z = { orderId: zOffen.orderId, total: zOffen.total, ...(await abschluss(zOffen.orderId, zOffen.accessKey)) };
  const oz = lies(z.orderId), rz = beleg(z.orderId, 'rechnung.html');
  check(z.total === 0 && oz.paymentStatus === 'bezahlt' && oz.paidAt === oz.invoiceAt && oz.history.some((h) => /Nichts zu zahlen/.test(h.note || '')), '100-%-Gutschein bei 44,82 (versandfrei): mit dem Abschluss bezahlt („Nichts zu zahlen“)', [z.total, oz.paymentStatus, oz.paidAt, oz.invoiceAt]);
  check(/Nichts zu zahlen/.test(rz) && !/überweise/.test(rz), 'Rechnung: „Nichts zu zahlen“ statt Überweisungsaufforderung', rz.match(/Gesamtbetrag.{0,160}/)?.[0]);
  check(oz.lines[0].code === 'ABCDEF', 'Design-Code der Zeile gespeichert (Normalform)', oz.lines[0].code);
  check(oz.steuer?.kleinunternehmer === true && oz.invoiceAt && oz.completedAt === oz.invoiceAt, 'Steuerstatus und Rechnungsdatum an der Bestellung', [oz.steuer, oz.invoiceAt, oz.completedAt]);
  const n0 = await bestelle([V(1)]);
  const r0 = beleg(n0.orderId, 'rechnung.html');
  check(n0.invoiceNo && r0.includes(n0.invoiceNo) && /Bitte überweise/.test(r0) && /§ 19 Abs\. 1 UStG/.test(r0), 'normale Vorkasse-Bestellung: Rechnung mit Nummer, Überweisung, § 19-Hinweis', n0.invoiceNo);
  // alter Kassen-Tab (ohne kasseStand) mit abweichendem Betrag → Bitte ums Neuladen statt Schleife
  const alt = await req('POST', '/api/checkout', { customer: KUNDE, items: [V(1, { height: 200, text: 'Hallo', pattern: 'lamellen' })], payment: 'vorkasse', couponCode: 'P10', beschaffenheit: true, mitSchluessel: true, expectedTotal: 40.18 });
  check(alt.status === 409 && /lade die Seite neu/.test(alt.json?.error || ''), 'alter Kassen-Tab (alte Versandregel) → 409 „bitte lade die Seite neu“', alt.json);
  const plz = await req('POST', '/api/checkout', { customer: { ...KUNDE, zip: 'abc' }, items: [V(1)], payment: 'bar', beschaffenheit: true, kasseStand: 3, expectedTotal: 29.8 });
  check(plz.status === 400, 'PLZ „abc“ → 400', plz.json?.error);
  const bar = await req('POST', '/api/checkout', { customer: KUNDE, items: [V(1)], payment: 'bar', beschaffenheit: true, kasseStand: 3, expectedTotal: 29.8 });
  check(bar.status === 400 && /Zahlungsart/.test(bar.json?.error || ''), 'Zahlart „bar“ → 400', bar.json?.error);

  console.log('4) Gutschein-Grenzen (gültig bis, Höchstzahl)');
  check(/abgelaufen/.test((await quote([V(1)], 'ALT')).couponError || ''), 'abgelaufener Code → Meldung „abgelaufen“');
  const e1 = await bestelle([V(1)], 'EINMAL');
  check(!e1.fehler && lies(e1.orderId).coupon?.code === 'EINMAL', 'Code mit Höchstzahl 1: erste Einlösung klappt');
  check(/bereits vergeben/.test((await quote([V(1)], 'EINMAL')).couponError || ''), 'zweite Einlösung → „bereits vergeben“');
  // eigene abgebrochene Kasse sperrt nicht, fremde Reservierung schon; doppelt bekommt ihn niemand (Nachprüfung beim Abschluss)
  const h1 = await bestelle([V(1)], 'EINS', { abschliessen: false });
  const h2 = await bestelle([V(1)], 'EINS', { abschliessen: false, kunde: { email: 'KUNDE@example.test', street: 'Andere Straße 3' } });
  check(!h1.fehler && !h2.fehler, 'Höchstzahl 1: zweite Kasse derselben Kundin (erste abgebrochen) → angelegt', h2.fehler?.json);
  const h3 = await bestelle([V(1)], 'EINS', { abschliessen: false, kunde: { email: 'andere@example.test' } });
  check(h3.fehler?.status === 400 && /bereits vergeben/.test(h3.fehler.json?.error || ''), 'andere Kundin während der Reservierung → 400 „bereits vergeben“', h3.fehler?.json);
  check(h3.fehler?.json?.code === 'gutschein', 'Kasse: Gutschein-Ablehnung mit code „gutschein“ (die Kasse prüft das Gutscheinfeld neu)', h3.fehler?.json);
  const qOhne = (await req('POST', '/api/quote', { items: [V(1)], couponCode: 'EINS' })).json;
  const qAndere = (await req('POST', '/api/quote', { items: [V(1)], couponCode: 'EINS', email: 'andere@example.test' })).json;
  const qSelbst = (await req('POST', '/api/quote', { items: [V(1)], couponCode: 'EINS', email: 'kunde@example.test' })).json;
  check(qOhne.coupon && !qAndere.coupon && /bereits vergeben/.test(qAndere.couponError || '') && qSelbst.coupon, 'Vorschau mit E-Mail: reservierter Einmal-Code gilt für die andere Kundin schon als vergeben, für die eigene nicht', { qOhne: !!qOhne.coupon, qAndere: qAndere.couponError, qSelbst: !!qSelbst.coupon });
  const c2 = await abschluss(h2.orderId, h2.accessKey);
  check(c2.complete.status === 200 && c2.invoiceNo, 'zweite Kasse abschließen → Rechnung', c2.complete.json);
  const c1 = await abschluss(h1.orderId, h1.accessKey);
  check(c1.complete.status === 409 && c1.complete.json?.code === 'gutschein' && lies(h1.orderId).status === 'storniert' && !lies(h1.orderId).invoiceNo, 'erste Kasse danach abschließen → 409, storniert, keine Rechnung', c1.complete.json);

  // Gleichzeitiger Abschluss zweier Kassen derselben Kundin mit einem Einmal-Code: nur eine bekommt eine Rechnung
  for (const code of ['RACEA', 'RACEB', 'RACEC']) {
    const ka = await bestelle([V(1)], code, { abschliessen: false }), kb = await bestelle([V(1)], code, { abschliessen: false });
    for (const k of [ka, kb]) await req('PUT', `/api/order/${k.orderId}/stl/0`, stl(), { 'x-order-key': k.accessKey });
    const [ca, cb] = await Promise.all([ka, kb].map((k) => req('POST', `/api/order/${k.orderId}/complete`, {}, { 'x-order-key': k.accessKey })));
    const st = [ca.status, cb.status].sort().join('/');
    const rechnungen = [ka, kb].filter((k) => lies(k.orderId).invoiceNo).length;
    check(st === '200/409' && rechnungen === 1 && [ca, cb].some((c) => c.json?.code === 'gutschein'), `${code}: zwei gleichzeitige Abschlüsse (max. 1) → 200 + 409 „gutschein“, genau eine Rechnung`, { st, rechnungen });
  }

  // Guthaben: eine eigene, nie abgeschlossene Kasse (Abschluss ohne Antwort, danach in der Kasse geändert) sperrt es nicht — die
  // einer anderen Kundin schon; doppelt eingelöst wird es nie (Nachprüfung beim Abschluss, fest im selben Schritt)
  const g20 = await guthaben(20);
  const qMail = async (items, email) => (await req('POST', '/api/quote', { items, couponCode: g20, email })).json;
  const kasseMit = async (items, kunde) => {
    const q = await qMail(items, kunde.email);
    return (await req('POST', '/api/checkout', { customer: kunde, items, payment: 'vorkasse', couponCode: g20, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: q.total })).json;
  };
  const ga = await kasseMit([V(1)], KUNDE);
  check(ga?.ok && near(lies(ga.orderId).coupon?.off, 20), 'Guthaben 20 €: erste Kasse angelegt (nicht abgeschlossen)', ga);
  check(/vollständig eingelöst/.test((await qMail([V(1)], 'andere@example.test')).couponError || ''), 'andere Kundin während der Reservierung: Guthaben gilt als eingelöst');
  const gb = await kasseMit([V(1)], { ...KUNDE, note: 'Bitte als Geschenk verpacken' });
  check(gb?.ok && near(lies(gb.orderId).coupon?.off, 20), 'dieselbe Kundin, geänderte Kasse (erste nie abgeschlossen) → neue Kasse mit vollem Guthaben', gb);
  const gbFertig = await abschluss(gb.orderId, gb.accessKey);
  check(gbFertig.complete.status === 200 && gbFertig.invoiceNo, 'neue Kasse abschließen → Rechnung', gbFertig.complete.json);
  const gaFertig = await abschluss(ga.orderId, ga.accessKey);
  check(gaFertig.complete.status === 409 && gaFertig.complete.json?.code === 'guthaben' && !lies(ga.orderId).invoiceNo,
    'erste Kasse danach abschließen → 409 „guthaben“, keine Rechnung (nie doppelt eingelöst)', gaFertig.complete.json);

  console.log('5) Storno aufheben, Reklamationsgrenzen');
  const g60 = await guthaben(60);
  const k1 = await bestelle([V(1)], g60), k2 = await bestelle([V(1)], g60);   // 29,80 + 29,80 = 59,60 (Guthaben deckt Ware + Versand)
  check(lies(k1.orderId).total === 0 && near(lies(k1.orderId).coupon.off, 29.8), 'Guthaben deckt auch den Versand (29,80 → 0 € zu zahlen)', lies(k1.orderId).coupon);
  check((await status(k1.orderId, 'storniert')).status === 200 && lies(k1.orderId).storno?.nr, 'K1 storniert → Stornorechnung');
  const sb = beleg(k1.orderId, 'storno.html');
  check(/Es war nichts zu zahlen|steht dir wieder zur Verfügung/.test(sb) && !/erstatten wir dir per Überweisung/.test(sb), 'Storno einer 0-€-Bestellung: keine Erstattung von Geld, Guthaben wieder frei', sb.match(/Stornobetrag.{0,240}/)?.[0]);
  const auf = await status(k1.orderId, 'neu');
  check(auf.status === 409 && /Stornorechnung/.test(auf.json?.error || '') && lies(k1.orderId).status === 'storniert', '„Storno aufheben“ nach Stornorechnung → 409', auf.json?.error);
  const auf2 = await admin('POST', '/api/admin/order-status', { orderId: k1.orderId, status: 'neu' });
  check(auf2.status === 409, 'auch über den alten Kurz-Endpoint → 409');
  // Rechnung über 0,00 € (100-%-Gutschein, keine Gutschrift): keine Stornorechnung, Vermerk ohne „gutgeschrieben“, Aufheben möglich
  const g0 = await bestelle([V(2)], 'G100');
  check((await status(g0.orderId, 'storniert')).status === 200 && !lies(g0.orderId).storno, 'Rechnung über 0,00 € storniert → keine Stornorechnung');
  const g0n = lies(g0.orderId).history.at(-1)?.note || '';
  check(/lautet über 0,00/.test(g0n) && !/gutgeschrieben/.test(g0n), 'Vermerk „Rechnung … lautet über 0,00 €“ (nicht „vollständig gutgeschrieben“)', g0n);
  const g0a = await status(g0.orderId, 'neu');
  check(g0a.status === 200 && lies(g0.orderId).status === 'neu' && lies(g0.orderId).paymentStatus === 'bezahlt', '„Storno aufheben“ bei 0-€-Rechnung → 200 (wieder neu, bezahlt)', g0a.json);
  // Einmal-Code über 0,00 €: Storno gibt ihn frei; ist er danach anderweitig vergeben, lässt sich das Storno nicht mehr aufheben
  const gwA = await bestelle([V(2)], 'GEWINN');   // 44,82 € Warenwert: versandfrei, 100 % → 0 €
  check(gwA.invoiceNo && lies(gwA.orderId).total === 0 && (await status(gwA.orderId, 'storniert')).status === 200, 'GEWINN (100 %, max. 1): Rechnung über 0 €, storniert');
  const gwB = await bestelle([V(2)], 'GEWINN', { kunde: { email: 'zweite@example.test' } });
  check(!!gwB.invoiceNo, 'nach dem Storno löst eine andere Kundin GEWINN ein');
  const gwAuf = await status(gwA.orderId, 'neu');
  check(gwAuf.status === 409 && /inzwischen anderweitig eingelöst/.test(gwAuf.json?.error || '') && lies(gwA.orderId).status === 'storniert', '„Storno aufheben“ der ersten → 409 (Höchstzahl erreicht), bleibt storniert', gwAuf.json);
  const ohne = await bestelle([V(1)], null, { abschliessen: false });
  await status(ohne.orderId, 'storniert');
  check((await status(ohne.orderId, 'neu')).status === 200, 'ohne Rechnung (nie abgeschlossene Kasse) bleibt Aufheben als Korrekturweg');
  check((await rekla({ orderId: ohne.orderId, action: 'anlegen', art: 'gutschein', betrag: 5, grund: 'x' })).status === 400, 'Gutschrift ohne Rechnung → 400');
  check((await rekla({ orderId: k1.orderId, action: 'anlegen', art: 'ueberweisung', betrag: 5, grund: 'x', iban: 'DE89370400440532013000' })).status === 400, 'Reklamation nach Storno → 400');
  const unbez = await bestelle([V(1)]);
  check((await rekla({ orderId: unbez.orderId, action: 'anlegen', art: 'ueberweisung', betrag: 5, grund: 'x' })).status === 400, 'Erstattung ohne Zahlung → 400');
  const rk2 = await rekla({ orderId: k2.orderId, action: 'anlegen', art: 'gutschein', betrag: 29.8, grund: 'defekt' });
  check(rk2.status === 200, 'Guthaben-Bestellung (0 € zu zahlen): Gutschrift bis zum Rechnungsbetrag 29,80 möglich', rk2.json?.error);
  await rekla({ orderId: k2.orderId, action: 'zuruecknehmen' });
  check((await rekla({ orderId: k2.orderId, action: 'anlegen', art: 'gutschein', betrag: 29.81, grund: 'x' })).status === 400, 'über dem bezahlten Betrag (29,81) → 400');
  const bezRe = await bestelle([V(1)]); await status(bezRe.orderId, 'bezahlt');
  check((await admin('POST', '/api/admin/order-update', { orderId: bezRe.orderId, paymentStatus: 'offen' })).status === 400, 'Status „Bezahlt“ mit Zahlung „offen“ → 400');

  console.log('6) Steuerstatus: Gutschrift und Storno folgen der Rechnung');
  await setze({ company: { kleinunternehmer: false } });
  const ra = await bestelle([V(2)]), rb = await bestelle([V(1)]);
  await status(rb.orderId, 'bezahlt');
  await rekla({ orderId: rb.orderId, action: 'anlegen', art: 'gutschein', betrag: 10, grund: 'x' });
  const reA = beleg(ra.orderId, 'rechnung.html');
  check(/darin Umsatzsteuer 19 % 7,16/.test(reA) && /Leistungszeitpunkt voraussichtlich/.test(reA) && !/Lieferdatum/.test(reA), 'Regel-Rechnung: USt 7,16, „Leistungszeitpunkt voraussichtlich …“', reA.match(/Rechnungsnummer.{0,160}/)?.[0]);
  await setze({ company: { kleinunternehmer: true } });
  await status(ra.orderId, 'storniert');
  await rekla({ orderId: rb.orderId, action: 'erledigen' });
  check(/Umsatzsteuer 19 % −7,16/.test(beleg(ra.orderId, 'storno.html')) && !/§ 19/.test(beleg(ra.orderId, 'storno.html')), 'nach Wechsel zu Kleinunternehmer: Storno berichtigt die ausgewiesene USt (−7,16)');
  check(/enthaltene USt \(19 %\): 1,60/.test(beleg(rb.orderId, 'gutschrift.html')) && /Rechnungskorrektur/.test(beleg(rb.orderId, 'gutschrift.html')), 'Gutschrift zur Regel-Rechnung mit USt 1,60, Titel „Gutschrift (Rechnungskorrektur)“');
  const rc = await bestelle([V(2)]);
  // Altbestand: Bestellung ohne order.steuer (wie vor dem Update) — der Status kommt aus der gespeicherten rechnung.html
  // Der Abschluss vermerkt die (bei Mail aus nicht gesendeten) Mails kurz danach selbst an der Bestellung — solange wiederholen, bis
  // das Entfernen nicht mehr überschrieben wird (sonst gelegentlich ein Wettlauf zwischen Test und Server)
  for (let i = 0; i < 20; i++) {
    const oc = lies(rc.orderId); delete oc.steuer; writeFileSync(path.join(ORDERS, rc.orderId, 'order.json'), JSON.stringify(oc, null, 2));
    await new Promise((r) => setTimeout(r, 150));
    if (!lies(rc.orderId).steuer) break;
  }
  await setze({ company: { kleinunternehmer: false } });
  await status(rc.orderId, 'storniert');
  const sc = beleg(rc.orderId, 'storno.html');
  check(/§ 19 Abs\. 1 UStG/.test(sc) && !/Umsatzsteuer 19 %/.test(sc) && lies(rc.orderId).steuer?.quelle === 'rechnung.html', 'Altbestand ohne order.steuer: Storno folgt der KU-Rechnung (aus rechnung.html)', lies(rc.orderId).steuer);
  // USt-Abgleich: Rechnung − Gutschrift − Storno = 0 (auch bei Rundung)
  const rd = await bestelle([V(1, { pattern: 'lamellen' })]); await status(rd.orderId, 'bezahlt');
  await rekla({ orderId: rd.orderId, action: 'anlegen', art: 'ueberweisung', betrag: 16.81, grund: 'x', iban: 'DE89370400440532013000' });
  await rekla({ orderId: rd.orderId, action: 'erledigen' });
  await status(rd.orderId, 'storniert');
  const usd = (t, re) => Number((re.exec(t)?.[1] || 'NaN').replace(',', '.'));
  const uR = usd(beleg(rd.orderId, 'rechnung.html'), /Umsatzsteuer 19 % (\d+,\d{2})/), uG = usd(beleg(rd.orderId, 'gutschrift.html'), /USt \(19 %\): (\d+,\d{2})/), uS = usd(beleg(rd.orderId, 'storno.html'), /Umsatzsteuer 19 % −(\d+,\d{2})/);
  check(near(uR, uG + uS), `USt: Rechnung ${uR} = Gutschrift ${uG} + Storno ${uS}`);
  await setze({ company: { kleinunternehmer: true } });

  console.log('7) Einstellungen: Fehleingaben → 400, nichts gespeichert');
  const vorher = readFileSync(path.join(DATA, 'settings.json'), 'utf8');
  const MAIL_OK = { enabled: false, host: 'smtp.example.de', port: 465, secure: 'ssl', user: 'u', pass: '', from: 'shop@example.de', fromName: 'formsam', replyTo: '', adminTo: '', adminCopy: true, autoStatusMails: true, publicUrl: 'https://www.formsam.example' };
  const falsch = [
    ['Gutschein 150 %', { coupons: [{ code: 'X150', type: 'percent', value: 150, minOrder: 0, active: true }] }],
    ['Gutschein −5 €', { coupons: [{ code: 'NEG', type: 'fixed', value: -5, minOrder: 0, active: true }] }],
    ['Gutschein Wert Text', { coupons: [{ code: 'TXT', type: 'fixed', value: 'abc', minOrder: 0, active: true }] }],
    ['Gutschein ohne Code', { coupons: [{ code: '', type: 'fixed', value: 5 }] }],
    ['Gutschein doppelt', { coupons: [{ code: 'DOP', type: 'fixed', value: 5 }, { code: 'dop', type: 'fixed', value: 5 }] }],
    ['Grundpreis leer (0)', { pricing: { ...pricing0, vase: { ...pricing0.vase, single: 0 } } }],
    ['Grundpreis 3 Nachkommastellen', { pricing: { ...pricing0, vase: { ...pricing0.vase, single: 24.999 } } }],
    ['Versand negativ', { pricing: { ...pricing0, shipping: { flat: -1, freeFrom: 39 } } }],
    ['Staffel 150 %', { pricing: { ...pricing0, vase: { ...pricing0.vase, discounts: [{ qty: 2, off: 150 }] } } }],
    ['Währung XYZ', { pricing: { ...pricing0, currency: 'XYZ1' } }],
    ['Grundpreis als leerer Text', { pricing: { ...pricing0, vase: { ...pricing0.vase, single: '' } } }],
    ['Farbe ohne Hex', { colors: [{ id: 'x', name: 'X', hex: 'rot', active: true }] }],
    ['Mail: Absender ohne @', { mail: { ...MAIL_OK, from: 'kein-at-zeichen' } }],
    ['Mail: Port 99999', { mail: { ...MAIL_OK, port: 99999 } }],
    ['Mail: Host mit Schema', { mail: { ...MAIL_OK, host: 'smtp://127.0.0.1' } }],
    ['Mail: publicUrl ohne Schema', { mail: { ...MAIL_OK, publicUrl: 'www.formsam.example' } }],
    ['Mail: publicUrl mit Pfad', { mail: { ...MAIL_OK, publicUrl: 'https://www.formsam.example/shop' } }],
    ['Mail: aktiv ohne publicUrl', { mail: { ...MAIL_OK, enabled: true, publicUrl: '' } }],
    ['Mail: secure falsch', { mail: { ...MAIL_OK, secure: 'tls' } }],
    ['Mail: adminTo kaputt', { mail: { ...MAIL_OK, adminTo: 'a@b.de; kaputt' } }],
    ['PayPal an ohne Client-ID', { paypal: { enabled: true, sandbox: true, clientId: '', secret: '' } }],
    ['gleiches Präfix', { creditPrefix: 'RE-2026-' }],
    ['W-IdNr. falsch', { company: { wIdNr: 'DE123-1' } }],
  ];
  for (const [name, patch] of falsch) {
    const r = await setze(patch);
    check(r.status === 400 && typeof r.json?.error === 'string', `${name} → 400 (${r.json?.error || r.status})`);
  }
  check(readFileSync(path.join(DATA, 'settings.json'), 'utf8') === vorher, 'settings.json nach allen Fehleingaben unverändert');
  // Gültige Eingaben, wie sie der Admin schickt
  const ok = await setze({ pricing: pricing0, mail: { ...MAIL_OK, adminTo: 'a@example.de ; b@example.de', publicUrl: 'https://www.formsam.example/' }, company: { ustId: 'DE123456789-00001' } });
  const s1 = (await daten()).settings;
  check(ok.status === 200 && s1.mail.publicUrl === 'https://www.formsam.example' && s1.mail.adminTo === 'a@example.de, b@example.de', 'gültige Mail-Angaben: publicUrl ohne „/“, Admin-Adressen sauber getrennt', s1.mail);
  check(s1.company.wIdNr === 'DE123456789-00001' && s1.company.ustId === '', 'W-IdNr. im USt-IdNr.-Feld → ins eigene Feld verschoben', s1.company);
  check((await setze({ company: { ustId: 'DE123456789', wIdNr: 'DE123456789-00002' } })).status === 200, 'USt-IdNr. und W-IdNr. zusammen speicherbar');
  const imp = await req('GET', '/impressum');
  check(/Wirtschafts-Identifikationsnummer[^<]*DE123456789-00002/.test(imp.text), 'Impressum nennt die W-IdNr.');
  await setze({ company: { ustId: '', wIdNr: '' } });
  const hinw = (await daten()).hinweise.join(' | ');
  check(/Steuernummer fehlt: Auch als Kleinunternehmer/.test(hinw) && /Platzhalter „DE00/.test(hinw), 'Hinweise: Steuernummer auch als Kleinunternehmer, Platzhalter-IBAN', hinw);
  const pr = (await req('GET', '/api/pricing')).json;
  check(pr.shipping && pr.products.vase.single === 24.9, '/api/pricing danach weiter vollständig');

  console.log('8) CSV und Kennzahlen-Grundlage');
  const csv = await admin('GET', '/api/admin/orders.csv');
  const kopf = csv.text.replace(/^﻿/, '').split('\n')[0].split(';');
  const zeileG = csv.text.split('\n').find((l) => l.startsWith(`"${bG.orderId}"`))?.split(';') || [];
  check(kopf.slice(-4).join('|') === 'Rechnungsbetrag|davon Guthaben|Gutschriftbetrag|Set-Rabatt' && kopf[13] === 'Summe', 'CSV: neue Spalten hinten (zuletzt „Set-Rabatt“), „Summe“ an alter Stelle', kopf.slice(-5));
  check(zeileG[13] === '"34,82"' && zeileG.at(-4) === '"44,82"' && zeileG.at(-3) === '"10,00"' && zeileG.at(-1) === '""', 'CSV Guthaben-Bestellung: Summe 34,82, Rechnungsbetrag 44,82, davon Guthaben 10,00, ohne Set-Rabatt', [zeileG[13], zeileG.at(-4), zeileG.at(-3), zeileG.at(-1)]);

  console.log('9) Golden: Bezugspreis an der Bestellung und /api/colors wie vor dem gemeinsamen Preisstand (preisRegelStand)');
  // Feste Preise und Farben (Aufpreis, eigene Lieferzeit, „auf Anfrage“, inaktiv), drei laufende Aktionen auf Vasen: Wellen −20 % seit
  // 40 Tagen, Lamellen −10 % mit Mengenrabatt und Rippen −10 % seit 12 Tagen. Neustart mit einer Preis-Historie, die 100 Tage vorher
  // beginnt — dieselben Preise, dazu zwei kurze Vor-Aktionen vor 25 bis 20 Tagen (Lamellen −5 %, Rippen −15 %). Alle Bezugsfenster
  // liegen so vor dem Testlauf: Die Zahlen hängen weder von den Standardpreisen noch von den Abschnitten oben ab.
  // Erwartet: Wellen mit Bezugspreis und Prozentzahl (prozentOk), Lamellen mit kleinerem Bezugspreis (−5 % davor) ohne Prozentzahl,
  // Rippen ohne Bezugspreis (aktionRef null, davor −15 %), Glatt ohne Aktion (kein aktionRef). Die Werte stammen aus dem Stand vor dem
  // Umbau (aktionsBezug mit eigenem setPricing/setColors) — der gemeinsame Preisstand muss genau dasselbe festhalten.
  const tage = (n) => new Date(Date.now() + n * 864e5).toISOString();
  const aenderung9 = { graphit: { aufpreis: 2 }, senf: { lieferzeit: '10–14 Werktage' }, lavendel: { aufAnfrage: true, aufpreis: 1.5 }, kirschrot: { active: false } };
  const farben9 = d0.settings.colors.map((c) => ({ ...c, ...(aenderung9[c.id] || {}) }));
  const pricing9 = { ...pricing0, vase: { ...pricing0.vase, single: 24.9, discounts: [{ qty: 2, off: 10 }, { qty: 3, off: 15 }] }, farbschrift: 2 };
  const ak9 = (id, name, prozent, start, muster, mengenrabatt) => ({ id, name, prozent, start: tage(start), ende: tage(1), produkte: 'vase', muster, mengenrabatt, hinweis: '', aktiv: true });
  const aktionen9 = [ak9('gold-wellen', 'Wellen-Wochen', 20, -40, ['wellen'], false), ak9('gold-lamellen', 'Lamellen-Tage', 10, -12, ['lamellen'], true), ak9('gold-rippen', 'Rippen-Tage', 10, -12, ['rippen'], false)];
  check((await setze({ pricing: pricing9, colors: farben9, aktionen: aktionen9 })).status === 200, 'Preise, Farben und drei laufende Aktionen gespeichert');
  await stopp();
  const s9 = JSON.parse(readFileSync(path.join(DATA, 'settings.json'), 'utf8')), pr9 = s9.pricing;
  const histDatei = path.join(DATA, 'preis-historie.json'), hist = JSON.parse(readFileSync(histDatei, 'utf8'));
  const vor9 = (id, prozent, muster) => ({ id, name: id, prozent, start: tage(-25), ende: tage(-20), produkte: 'vase', muster, mengenrabatt: false });
  hist.eintraege.unshift({
    at: tage(-100),
    pricing: { products: { vase: { single: pr9.vase.single, discounts: pr9.vase.discounts }, eierbecher: { single: pr9.eierbecher.single, untersetzer: pr9.eierbecher.untersetzer, discounts: pr9.eierbecher.discounts } },
      gravur: pr9.gravur, farbschrift: pr9.farbschrift, muster: pr9.muster, volumen: pr9.volumen },
    colors: s9.colors.map((c) => ({ id: c.id, aufpreis: c.aufpreis })),
    aktionen: [vor9('vor-lamellen', 5, ['lamellen']), vor9('vor-rippen', 15, ['rippen'])],
  });
  writeFileSync(histDatei, JSON.stringify(hist));
  serverLog = await start({ frisch: false });
  const farbe9 = (id) => s9.colors.find((c) => c.id === id);
  const G9 = (qty, cfg, id = 'elfenbein') => V(qty, { ...cfg, color: id }, { color: id, colorName: farbe9(id).name });
  const posten9 = [G9(2, { pattern: 'wellen' }), G9(1, { pattern: 'wellen', height: 180 }, 'graphit'), G9(2, { pattern: 'lamellen', depth: 4 }), G9(1, { pattern: 'rippen' }), G9(1, { pattern: 'glatt' }, 'senf')];
  const b9 = await bestelle(posten9, null, { extra: { expectedLieferzeit: '10–14 Werktage' } });   // Senf hat eine eigene, längere Lieferzeit
  check(!!b9.invoiceNo, 'Aktionsbestellung nach dem Neustart abgeschlossen (mit Rechnung)', b9.fehler?.json || b9.complete?.json);
  const o9 = b9.orderId ? lies(b9.orderId) : { lines: [], aktionen: [] };
  // je Zeile [Muster, Menge, Zeilenpreis, Aktionsprozent, aktionRef] — Wellen ×2: 19,92 × 2 = 39,84 gegen 24,90 × 2 − 10 % = 44,82 (−11 %);
  // Wellen 18 cm in Graphit: 24,90 + 2 + 4,98 Größe = 31,88 → 25,50; Lamellen ×2: (24,90 + 3) − 10 % = 25,11, mit Mengenrabatt 45,20 gegen
  // 50,22 (die −5 % davor ohne Mengenrabatt: 53,02); Rippen: 22,41 liegt über den −15 % davor (21,17) → null; Glatt in Senf: keine Aktion
  const zeilen9 = JSON.stringify(o9.lines.map((l) => [l.config.pattern, l.qty, l.line, l.aktionProzent, 'aktionRef' in l ? l.aktionRef : 'ohne']));
  check(zeilen9 === JSON.stringify([['wellen', 2, 39.84, 20, { preis: 44.82, prozent: 11, ersparnis: 4.98 }], ['wellen', 1, 25.5, 20, { preis: 31.88, prozent: 20, ersparnis: 6.38 }],
    ['lamellen', 2, 45.2, 10, { preis: 50.22, prozent: 10, ersparnis: 5.02 }], ['rippen', 1, 22.41, 10, null], ['glatt', 1, 24.9, 0, 'ohne']]),
  'lines[].aktionRef wie vor dem Umbau (Wellen mit −11 % und −20 %, Lamellen −10 % gegen 50,22, Rippen null, Glatt ohne)', zeilen9);
  // je Aktion [id, prozent, ersparnis, ersparnisRef, prozentOk]: nur die Wellen-Aktion darf ihre Prozentzahl nennen
  const aktionen9Ist = JSON.stringify(o9.aktionen.map(({ id, prozent, ersparnis, ersparnisRef, prozentOk }) => [id, prozent, ersparnis, ersparnisRef, prozentOk]));
  check(aktionen9Ist === JSON.stringify([['gold-wellen', 20, 11.36, 11.36, true], ['gold-lamellen', 10, 5.02, 5.02, false], ['gold-rippen', 10, 2.49, 0, false]]),
    'aktionen[].ersparnisRef und prozentOk wie vor dem Umbau (Wellen 11,36 mit Prozentzahl, Lamellen 5,02 und Rippen 0 ohne)', aktionen9Ist);
  check(o9.lieferzeit === '10–14 Werktage' && near(o9.total, 157.85), 'Bestellung: Lieferzeit der Senf-Vase, Gesamt 157,85 (versandfrei)', [o9.lieferzeit, o9.total]);
  // /api/colors: Bytes wie das bisherige Mapping (nur aktive; finish fehlt → matt; Aufpreis auf Cent; Lieferzeit '' = allgemeine; aufAnfrage)
  const euro9 = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  const farbenBisher = JSON.stringify(s9.colors.filter((c) => c.active).map(({ id, name, hex, finish, aufpreis, lieferzeit, aufAnfrage }) => ({ id, name, hex, finish: finish || 'matt', aufpreis: euro9(aufpreis), lieferzeit: lieferzeit || '', aufAnfrage: aufAnfrage === true })));
  const colors9 = await req('GET', '/api/colors');
  check(colors9.status === 200 && colors9.text === farbenBisher, '/api/colors bytegleich zum bisherigen Mapping', colors9.text.slice(0, 300));
  const c9 = (id) => colors9.json?.find((c) => c.id === id);
  check(c9('graphit')?.aufpreis === 2 && c9('senf')?.lieferzeit === '10–14 Werktage' && c9('lavendel')?.aufAnfrage === true && !c9('kirschrot') && c9('elfenbein')?.finish === 'matt',
    '/api/colors: Aufpreis, eigene Lieferzeit, „auf Anfrage“, inaktive Farbe fehlt', [c9('graphit'), c9('senf'), c9('lavendel')]);

  console.log('10) vaseDaten (server.js-Auszug in einer VM) rechnet wie Kasse (/api/quote) und Browser (pricing.js)');
  // vaseDaten hat noch keinen Aufrufer (kommt mit Preisen in Seiten, die der Server schreibt): Die Funktion läuft hier mit ihren echten
  // Abhängigkeiten aus dem Quelltext von server.js auf dem Datenstand der laufenden Instanz (Abschnitt 9: drei Aktionen, Senf mit eigener
  // Lieferzeit, Lavendel auf Anfrage; Startbestand der Galerie) — pricing.js als eigene Modul-Instanz, damit ihr Stand nicht den des Tests überschreibt
  const SRC = readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  /** Top-Level-Definition aus server.js: function/const <name> … bis vor die nächste Zeile, die nicht eingerückt ist (außer }, ), ]) */
  const definition = (name) => {
    const m = new RegExp(`\\n(?:function ${name}\\(|const ${name} = )`).exec(SRC);
    if (!m) throw new Error(`server.js: ${name} fehlt`);
    let ende = SRC.indexOf('\n', m.index + 1);
    while (ende !== -1 && /^[\s})\]]/.test(SRC.slice(ende + 1, ende + 2))) ende = SRC.indexOf('\n', ende + 1);
    return SRC.slice(m.index + 1, ende === -1 ? undefined : ende);
  };
  const AUSZUG = ['euro', 'MUSTER_KEYS', 'EIERBECHER_GESPERRT', 'NORMAL_HEIGHT', 'TAG_MS', 'REF_TAGE', 'aktionScopeSize', 'aktiveAktionen', 'aktionFuer', 'publicAktion',
    'produktAktiv', 'produktSperre', 'galerieSichtbar', 'colorOfItem', 'farbSperre', 'LIEFER_FARBEN', 'lieferzeitDerZeilen', 'positionenFehler', 'volumeSurcharge',
    'discountFor', 'gravurSichtbar', 'gravurAllowed', 'priceItem', 'preisHistorieFuer', 'oeffentlicheFarben', 'preisRegelStand', 'vaseDaten'];
  const ctx10 = vm.createContext({ preisRegel: await import('../public/js/pricing.js?vaseDaten'), ohneFinish, pruefePositionen, lieferzeitText, console, settings: null, designs: null, preisHistorie: [] });
  vm.runInContext([...AUSZUG.map(definition), 'globalThis.vaseDaten = vaseDaten;'].join('\n'), ctx10, { filename: 'server.js (Auszug)' });
  const datei10 = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));
  ctx10.settings = datei10('settings.json'); ctx10.designs = datei10('designs.json'); ctx10.preisHistorie = datei10('preis-historie.json').eintraege;
  P.setPricing((await req('GET', '/api/pricing')).json); P.setColors((await req('GET', '/api/colors')).json);
  const sichtbar10 = (await req('GET', '/api/galerie?anzahl=24')).json?.eintraege || [];
  const farbName10 = (c) => (c ? (c.finish && c.finish !== 'matt' ? `${c.name} (${c.finish === 'metall' ? 'metallic' : 'glänzend'})` : c.name) : '');
  const galerie10 = datei10('galerie.json'), daten10 = [];
  const eur10 = (v) => `${v.toFixed(2).replace('.', ',')} €`;
  for (const e of galerie10) {
    const vd = ctx10.vaseDaten(e);
    if (!vd) continue;
    daten10.push(vd);
    // Position wie im Browser (galerie.js posten: Konfiguration aus /api/galerie, Farbe aus /api/colors)
    const cfg = sichtbar10.find((x) => x.id === e.id)?.config || {};
    const it = { product: cfg.product || 'vase', config: cfg, color: cfg.color || null, colorName: farbName10(P.colorByRef(cfg.color, null)), qty: 1, saucer: false };
    const q = await req('POST', '/api/quote', { items: [vd.item] });
    const ak = ctx10.settings.aktionen.find((a) => a.id === vd.preis.aktionId);
    const gleicheZeile = ['product', 'qty', 'saucer', 'color', 'colorName'].every((k) => vd.item[k] === it[k]) && JSON.stringify(vd.item.config) === JSON.stringify(cfg);
    const kasse = vd.bestellbar ? q.status === 200 && near(q.json.lines[0].unit, vd.preis.unit) && q.json.lines[0].aktionProzent === vd.preis.aktionProzent && near(q.json.shipping, vd.versand)
      : q.status === 400 && q.json?.error === vd.sperre;
    const browser = near(P.unitPrice(it), vd.preis.unit) && JSON.stringify(P.referenzpreis(it)) === JSON.stringify(vd.ref) && vd.anfrage === !!P.itemAnfrageFarbe(it)
      && vd.lieferzeit === P.warenkorbLieferzeit([it]).text && vd.versandText === P.versandText() && vd.ust === P.ustText() && (vd.farbe?.id ?? null) === (P.colorByRef(cfg.color, null)?.id ?? null);
    check(gleicheZeile && kasse && browser && vd.aktionEnde === (ak ? ak.ende : null),
      `„${e.titel}“ (${cfg.pattern}, ${cfg.color}): ${eur10(vd.preis.unit)}${vd.ref ? ` statt ${eur10(vd.ref.tiefst)} (−${vd.ref.prozent} %)` : ''}, ${vd.bestellbar ? 'bestellbar' : vd.anfrage ? 'auf Anfrage' : 'gesperrt'}, ${vd.lieferzeit} — wie Kasse und Browser`,
      { gleicheZeile, kasse, browser, vd: { preis: vd.preis.unit, ref: vd.ref, aktionEnde: vd.aktionEnde, sperre: vd.sperre, lieferzeit: vd.lieferzeit }, quote: q.json, browserRef: P.referenzpreis(it) });
  }
  check(daten10.length >= 6 && daten10.length === sichtbar10.length, `vaseDaten für alle ${sichtbar10.length} sichtbaren Entwürfe (wie /api/galerie)`, daten10.length);
  const wellen10 = daten10.find((d) => d.item.config.pattern === 'wellen'), rippen10 = daten10.find((d) => d.item.config.pattern === 'rippen' && d.bestellbar);
  check(wellen10?.ref?.prozent === 20 && wellen10.aktionEnde === aktionen9[0].ende && rippen10?.preis.aktionProzent === 10 && rippen10.ref === null
    && daten10.some((d) => d.anfrage && !d.bestellbar) && daten10.some((d) => d.lieferzeit === '10–14 Werktage' && d.bestellbar),
  'abgedeckt: Wellen mit Bezugspreis (−20 %) und Aktionsende, Rippen in Aktion ohne Bezugspreis, Farbe auf Anfrage, eigene Lieferzeit der Farbe');
  // Grundlage für Preise in Seiten, die der Server schreibt: nach preisRegelStand() rechnet pricing.js „ab …“ wie der Browser mit /api/pricing
  const stand10 = ctx10.preisRegelStand();
  const ab10 = [undefined, 'wellen', 'lamellen', 'rippen'].map((m) => [ctx10.preisRegel.abPreis('vase', m), P.abPreis('vase', m)]);
  check(stand10 === ctx10.preisRegel.getPricing() && ctx10.preisRegel.versandText(stand10) === P.versandText()
    && ab10.every(([s, b]) => JSON.stringify([s.unit, s.ref, s.item]) === JSON.stringify([b.unit, b.ref, b.item])) && ab10[1][0].ref?.prozent === 20,
  `preisRegelStand: „ab …“ (abPreis, alle und je Oberfläche) und Versandhinweis wie im Browser — Vasen ab ${eur10(ab10[0][0].unit)}, Wellen ab ${eur10(ab10[1][0].unit)} statt ${eur10(ab10[1][0].ref?.tiefst ?? 0)}`, ab10.map(([s, b]) => [s.unit, s.ref, b.unit, b.ref]));
  const e10 = galerie10.find((e) => ctx10.vaseDaten(e)?.bestellbar);
  check(ctx10.vaseDaten({ ...e10, status: 'wartet' }) === null && ctx10.vaseDaten({ ...e10, code: 'GIBTESNICHT' }) === null, 'nicht freigegeben oder ohne Design → null');
  const s10 = ctx10.settings;
  ctx10.settings = structuredClone(s10);
  ctx10.settings.colors.find((c) => c.id === ctx10.designs[e10.code].config.color).active = false;
  const aus10 = ctx10.vaseDaten(e10);
  check(aus10 && !aus10.bestellbar && aus10.farbe === null && !aus10.anfrage && /derzeit nicht verfügbar/.test(aus10.sperre), 'Farbe aus dem Shop genommen → nicht bestellbar, Meldung wie in der Kasse', aus10?.sperre);
  ctx10.settings = s10;

  console.log('11) Lampenschirme: Preis, Zustimmungen, Bestellung, Belege, Sperren');
  // Felder ausdrücklich zurück: Fehlt eins, behält der Server den Wert aus Abschnitt 9
  const farben11 = d0.settings.colors.map((c) => ({ ...c, aufpreis: 0, lieferzeit: '', aufAnfrage: false, active: true }));
  check((await setze({ pricing: pricing0, colors: farben11, aktionen: [] })).status === 200, 'Preise und Farben wie am Anfang');
  const idee = (id) => INSPIRATIONEN.find((i) => i.id === id).cfg;
  const L = (cfg, qty = 1, rest = {}) => ({ product: 'lampe', qty, saucer: false, color: cfg.farbe, colorName: farben11.find((c) => c.id === cfg.farbe)?.name || '', code: null, config: { ...cfg }, ...rest });
  const s11 = (await daten()).settings;
  check(s11.produkte.lampe === true && JSON.stringify(s11.pricing.lampe) === JSON.stringify(LAMPEN_PREIS_VORGABE), 'Lampenschirme sind bestellbar, Preise = Vorgabe', [s11.produkte, s11.pricing.lampe]);
  // Preise zur Kontrolle (Farbe ohne Aufpreis) — Server, Browser und feste Zahlen
  P.setPricing((await req('GET', '/api/pricing')).json); P.setColors((await req('GET', '/api/colors')).json);
  const soll11 = { faltenkegel: 54.9, wellenglocke: 49.9, windrad: 59.9, duenenkugel: 54.9, sanduhr: 54.9, kristall: 49.9, honigwabe: 64.9, zellenlaterne: 64.9, korbtrommel: 74.9, netzkuppel: 59.9, sternenhimmel: 74.9, lichtstreifen: 69.9 };
  const abw11 = [];
  for (const i of INSPIRATIONEN) {
    const q = await quote([L(i.cfg)]), auf = s11.colors.find((c) => c.id === i.cfg.farbe)?.aufpreis || 0;
    if (!near(q.lines?.[0]?.unit, soll11[i.id] + auf) || !near(P.unitPrice(L(i.cfg)), q.lines?.[0]?.unit) || q.shipping !== 0) abw11.push([i.id, q.lines?.[0]?.unit, P.unitPrice(L(i.cfg)), q.error]);
  }
  check(INSPIRATIONEN.length === 12 && !abw11.length, 'zwölf Ideen: Preis wie vorgegeben, Browser = Server, versandfrei', abw11);
  const kegel = { form: 'kegel', d: 220, h: 160, oberflaeche: 'glatt', farbe: 'elfenbein' };
  const kegelPreis = lampenPreis(kegel, LAMPEN_PREIS_VORGABE), q3 = await quote([L(kegel, 3)]);
  check(near(q3.total, Math.round(kegelPreis * 300) / 100) && near(P.linePrice(L(kegel, 3)).line, q3.total), `kein Mengenrabatt: 3 × ${kegelPreis} = ${q3.total}`, q3.lines?.[0]);
  await setze({ colors: farben11.map((c) => (c.id === 'graphit' ? { ...c, aufpreis: 2 } : c)) });
  const qFarbe = await quote([L({ ...kegel, farbe: 'graphit' })]);
  check(near(qFarbe.total, kegelPreis + 2), 'Farbaufpreis kommt dazu', qFarbe.total);
  await setze({ colors: farben11 });
  const qP11 = await quote([L(kegel)], 'P10');
  check(near(qP11.total, Math.round(kegelPreis * 90) / 100) && qP11.shipping === 0, 'Gutschein 10 % gilt auch für Lampenschirme', qP11.total);
  await aktion(30, true);
  const qAk = await quote([L(kegel), V(1)]), qAkP = await quote([L(kegel)], 'P10');
  P.setPricing((await req('GET', '/api/pricing')).json);
  check(qAk.lines[0].aktionProzent === 0 && near(qAk.lines[0].unit, kegelPreis) && qAk.lines[1].aktionProzent === 30 && near(P.unitPrice(L(kegel)), kegelPreis),
    'Aktion „auf alles“ −30 %: Vase ja, Lampenschirm nein (Server und Browser)', qAk.lines);
  check(!qAkP.couponError && near(qAkP.total, qP11.total), 'nur Lampenschirm im Korb: laufende Aktion sperrt den Gutschein nicht', qAkP.couponError);
  // gemischte Bestellung während der Aktion → Belege nennen „auf alles außer Lampenschirmen“
  const kasse11 = (items, extra = {}, total) => req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'vorkasse', mitSchluessel: true, kasseStand: 3, expectedTotal: total, ...extra });
  const korb = [L(idee('honigwabe'), 2), V(1)], qK = await quote(korb);
  let k11 = await kasse11(korb, { beschaffenheit: true }, qK.total);
  check(k11.status === 400 && /Lampenschirm.*LED bis 7 Watt/.test(k11.json?.error || ''), 'gemischt ohne Häkchen zum Lampenschirm → 400', k11.json);
  k11 = await kasse11(korb, { beschaffenheitLampe: true }, qK.total);
  check(k11.status === 400 && /Wasser und Standfestigkeit/.test(k11.json?.error || ''), 'gemischt ohne Häkchen zu den Vasen → 400', k11.json);
  k11 = await kasse11([L(kegel)], { beschaffenheit: true }, kegelPreis);
  check(k11.status === 400 && /Lampenschirm/.test(k11.json?.error || ''), 'nur Lampenschirm: Häkchen zu Vasen reicht nicht → 400', k11.json);
  k11 = await kasse11(korb, { beschaffenheit: true, beschaffenheitLampe: true }, qK.total - 1);
  check(k11.status === 409 && k11.json?.code === 'preis' && near(k11.json.total, qK.total), 'veralteter Preis → 409 mit dem neuen Betrag', k11.json);
  k11 = await kasse11(korb, { beschaffenheit: true, beschaffenheitLampe: true }, qK.total);
  const mId = k11.json?.orderId, mKey = k11.json?.accessKey;
  check(k11.status === 200 && near(k11.json.total, qK.total), `gemischt mit beiden Häkchen → angelegt (${qK.total})`, k11.json);
  await req('PUT', `/api/order/${mId}/stl/1`, stl(), { 'x-order-key': mKey });
  const cM = await req('POST', `/api/order/${mId}/complete`, {}, { 'x-order-key': mKey });
  const oM = lies(mId);
  check(cM.json?.ok && !!cM.json.invoiceNo, 'mit der Druckdatei der Vase abgeschlossen (für den Lampenschirm wird nichts hochgeladen)', cM.json);
  check(oM.lines[0].product === 'lampe' && JSON.stringify(oM.lines[0].config) === JSON.stringify(idee('honigwabe')) && oM.lines[0].qty === 2 && !oM.lines[0].code
    && !!oM.beschaffenheitFassung && !!oM.beschaffenheitLampe && !!oM.beschaffenheitBestaetigt, 'order.json: vollständige Konfiguration, beide Fassungen der Zustimmung', [oM.lines[0], oM.beschaffenheitFassung, oM.beschaffenheitLampe]);
  const reM = beleg(mId, 'rechnung.html');
  check(/Lampenschirm/.test(reM) && /Waben/.test(reM) && /Ø 180 × 220 mm/.test(reM) && !!korb[0].colorName && new RegExp(`Lampenschirm.{0,300}${korb[0].colorName.replace(/[()]/g, '\\$&')}`, 's').test(reM) && /nur LED bis 7 W/.test(reM) && /auf alles außer Lampenschirmen/.test(reM), 'Rechnung: Form, Oberfläche, Maße, LED-Grenze, Aktion „auf alles außer Lampenschirmen“', reM.match(/Lampenschirm.{0,300}/)?.[0]);
  await setze({ aktionen: [] });
  // nur ein Lampenschirm: ohne Häkchen zu Vasen, ohne Upload
  const qL = await quote([L(kegel, 2)]);
  k11 = await kasse11([L(kegel, 2)], { beschaffenheitLampe: true }, qL.total);
  const lId = k11.json?.orderId, cL = await req('POST', `/api/order/${lId}/complete`, {}, { 'x-order-key': k11.json?.accessKey });
  const oL = lies(lId), reL = beleg(lId, 'rechnung.html');
  check(cL.json?.ok && oL.beschaffenheitFassung === undefined && !!oL.beschaffenheitLampe && near(oL.total, qL.total) && oL.lieferzeit === lieferzeitText(s11.shop.lieferzeit), 'nur Lampenschirme: Bestellung ohne Häkchen zu Vasen und ohne Upload, Lieferzeit wie bei Vasen', [cL.json, oL.lieferzeit]);
  check(/Lampenschirm/.test(reL) && !/\bVasen?\b/.test(reL.replace(/Für Vasen[^.]*\./g, '')), 'Rechnung nur mit Lampenschirmen: nirgends „Vase“', reL.match(/.{0,80}\bVasen?\b.{0,80}/)?.[0]);
  const zettel = (await admin('GET', `/admin/druckzettel/${lId}`)).text.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  check(/Lampenschirm/.test(zettel) && /Kegel/.test(zettel) && /Ø 220 × 160 mm/.test(zettel) && /Elfenbein/.test(zettel) && !/Vase|undefined|NaN/.test(zettel), 'Druckzettel: Form, Maße, Farbe, kein „Vase“', zettel.slice(0, 600));
  const csv11 = (await admin('GET', '/api/admin/orders.csv')).text.split('\n');
  const csvM = csv11.find((l) => l.startsWith(`"${mId}"`)) || '', csvL = csv11.find((l) => l.startsWith(`"${lId}"`)) || '';
  check(/Lampenschirm/.test(csvM) && /Waben/.test(csvM) && /Vase/.test(csvM) && /außer Lampenschirmen/.test(csvM) && /Lampenschirm/.test(csvL) && !/Vase|undefined/.test(csvL), 'orders.csv: Lampenschirme benannt, gemischt mit Vase', [csvM.slice(0, 500), csvL.slice(0, 400)]);
  // Druck, Reklamation und Gutschrift laufen auch mit einem Lampenschirm
  await status(lId, 'bezahlt', { paymentStatus: 'bezahlt' });
  const druck = await admin('POST', '/api/admin/line-print', { orderId: lId, idx: 0, status: 'fertig' });
  check(druck.status === 200 && druck.json.order.lines[0].print.status === 'fertig' && druck.json.order.history.some((h) => /Lampenschirm/.test(JSON.stringify(h))) && !druck.json.order.history.some((h) => /Vase/.test(JSON.stringify(h))), 'Druckstatus: Verlauf nennt den Lampenschirm', druck.json?.order?.history?.slice(0, 3));
  await status(lId, 'versendet');
  await rekla({ orderId: lId, action: 'anlegen', art: 'gutschein', betrag: 10, grund: 'Kratzer' });
  const rk = await rekla({ orderId: lId, action: 'erledigen' });
  check(rk.status === 200 && /GS-\d{4}-\d+/.test(JSON.stringify(lies(lId))), 'Reklamation → Gutschrift', rk.json?.error);
  // veränderte oder fremde Konfiguration → 400 (nie ein 500, nie ein geratener Preis)
  const schlecht = { 'Form unbekannt': { form: 'wuerfel' }, 'Form aus der Prototypkette': { form: 'constructor' }, 'zu groß': { d: 900 }, 'zu klein': { h: 1 }, 'Zahl als Text': { d: '220' }, 'krummer Wert': { d: 221.37 }, 'Oberfläche unbekannt': { oberflaeche: 'gold' },
    'Farbe unbekannt': { farbe: 'gibtesnicht' }, 'fremder Schlüssel': { rabatt: 90 }, 'Regler ohne Oberfläche': { anzahl: 48 }, 'NaN': { h: null } };
  const falsch11 = [];
  for (const [name, teil] of Object.entries(schlecht)) {
    const it = L({ ...kegel, ...teil }, 1, { color: teil.farbe || 'elfenbein' });
    const a = await req('POST', '/api/quote', { items: [it] }), b = await kasse11([it], { beschaffenheitLampe: true }, 1);
    if (a.status !== 400 || b.status !== 400) falsch11.push([name, a.status, b.status, a.json?.total]);
  }
  const andereFarbe = await req('POST', '/api/quote', { items: [L(kegel, 1, { color: 'graphit' })] });
  check(!falsch11.length && andereFarbe.status === 400, `${Object.keys(schlecht).length} veränderte Konfigurationen und abweichende Farbe → 400`, [falsch11, andereFarbe.status]);
  const alsVase = await req('POST', '/api/quote', { items: [{ ...V(1), config: kegel }] }), alsLampe = await req('POST', '/api/quote', { items: [L(VASE)] });
  check(alsVase.status === 400 && alsLampe.status === 400, 'Schirm als Vase und Vase als Schirm → 400', [alsVase.status, alsLampe.status]);
  // „auf Anfrage“-Farbe und Produktschalter
  await setze({ colors: farben11.map((c) => (c.id === 'elfenbein' ? { ...c, aufAnfrage: true } : c)) });
  check((await kasse11([L(kegel)], { beschaffenheitLampe: true }, kegelPreis)).status === 400, 'Farbe nur auf Anfrage → nicht bestellbar');
  await setze({ colors: farben11, produkte: { eierbecher: false, lampe: false } });
  const aus = await req('POST', '/api/quote', { items: [L(kegel)] }), ausK = await kasse11([L(kegel)], { beschaffenheitLampe: true }, kegelPreis);
  check(aus.status === 400 && ausK.status === 400 && /Lampenschirme sind derzeit nicht bestellbar/.test(ausK.json?.error || '') && (await quote([V(1)])).total > 0, 'Schalter aus → „derzeit nicht bestellbar“, Vasen gehen weiter', [aus.json, ausK.json]);
  check((await admin('GET', `/admin/druckzettel/${lId}`)).status === 200 && (await admin('GET', '/api/admin/orders.csv')).status === 200, 'Schalter aus: bestehende Bestellung bleibt abrufbar');
  await setze({ produkte: { eierbecher: false, lampe: true } });
  check((await quote([L(kegel)])).total === kegelPreis, 'Schalter wieder an → bestellbar');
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
