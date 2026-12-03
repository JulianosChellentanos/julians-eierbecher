#!/usr/bin/env node
// formsam — Prüfung der Bremsen gegen Code-Raten und Platzhalten (Sicherheitsprüfung 12/2026), eigene Instanz ohne Mail:
//   node tools/test-sicherheit.mjs   → Exit 0 = alles in Ordnung, 1 = Abweichung
// Startet server.js mit eigenem DATA_DIR/ORDERS_DIR unter tmp-tests/test-sicherheit/ (freier Port, TRUST_PROXY=1 — Anschlüsse über
// X-Forwarded-For, Empfehlungsprogramm aus wie auf dem Testserver). Geprüft:
//   1) Gutschein-Raten: unbekannte Codes zählen auch ohne Empfehlungsprogramm (/api/quote und Checkout), ein inaktiver Gutschein
//      wie ein unbekannter; ab der Grenze wertet die Kasse gar keinen Code mehr aus (auch keinen gültigen) — andere Anschlüsse nicht
//   2) Design- und Listen-Codes: Fehlgriffe je Anschluss (dann 429), bekannte Codes gehen weiter; neue Listen-Codes L + 9 Zeichen,
//      alte mit 6 Zeichen bleiben lesbar
//   3) Gutschein mit Höchstzahl: höchstens 3 neue Kassen (E-Mail-Adressen) je Anschluss und Code; eine offene Vorkasse-Kasse hält ihren
//      Platz 30 Minuten
//   4) … per PayPal (Attrappe statt PayPal, node --import — es geht nie eine Anfrage an PayPal): doppelte Einlösung wird beim Einzug
//      verhindert (409 „gutschein“, nichts abgebucht, kein Aufruf bei PayPal), nicht beim Anlegen — wiederholte Klicks derselben Kundin
//      zählen in der Bremse nicht (Vorkasse und Mitbewohner bleiben möglich); zwei Tabs (nacheinander und gleichzeitig eingezogen);
//      eigene eingezogene Zahlung zählt; letzter Platz an zwei Kassen gleichzeitig (angelegt bzw. eingezogen); Gerätewechsel mit
//      Gutschein und Guthaben (eigene, nicht eingezogene Zahlung sperrt nicht); gescheiterte Anlage gibt den Platz frei
//   5) … mit vorgestellter Uhr (PP_UHR): erneuter Klick spät im Fenster und eine fremde Kasse danach (Gutschein bzw. Guthaben nur einmal),
//      Zahlung jenseits ihres 2-Stunden-Fensters gegen eine neue (beim Einzug entschieden), Bremse zählt E-Mail-Adressen (auch nach einer
//      Stunde), eine fremde Anfrage mit E-Mail-Adresse und Code ändert an einer laufenden Zahlung nichts
//   6) … Einzug einer zweiten Zahlung, während der Checkout der ersten noch schreibt (Gutschein und Guthaben: 409, kein Einzug bei PayPal);
//      eine liegen gebliebene Zahlung neben einer bezahlten derselben Adresse hält keinen zweiten Platz bzw. kein Guthaben darüber hinaus
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-sicherheit');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freierPort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
let pass = 0, fail = 0;
const check = (ok, l, d) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '❌'} ${l}${!ok && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 600)}` : ''}`); };

const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3, text: '', textSize: 7,
  textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein' };
const items = [{ product: 'vase', qty: 1, saucer: false, config: VASE, color: VASE.color, colorName: 'Elfenbein', code: null }];
const kunde = (email) => ({ name: 'Klara Kasse', email, street: 'Teststraße 1', zip: '12345', city: 'Teststadt', note: '' });
const COUPONS = [
  { code: 'OSTERN10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: true },
  { code: 'GEHEIM', type: 'percent', value: 90, minOrder: 0, active: false, mitAktion: true },
  { code: 'ERSTE3', type: 'percent', value: 20, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 50 },
  { code: 'ERSTE1', type: 'fixed', value: 5, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 1 },
  { code: 'PAYPAL50', type: 'percent', value: 20, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 50 },
  { code: 'FREMD50', type: 'percent', value: 20, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 50 },
  { code: 'UHR50', type: 'percent', value: 20, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 50 },
  ...['TABS1', 'GLEICH1', 'EINGEZOGEN1', 'LETZTER1', 'LUECKE1', 'ABLAUF1', 'GERAET1', 'SPAET1', 'FEHLER1', 'FEST1'].map((code) => ({ code, type: 'fixed', value: 5, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 1 })),
  { code: 'ZWEI', type: 'fixed', value: 5, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 2 },
  ...['GUTHABEN15', 'GUTHABEN16', 'GERAETG15', 'FESTG15'].map((code) => ({ code, type: 'fixed', value: 15, minOrder: 0, active: true, mitAktion: true, guthaben: true })),
  { code: 'REST40', type: 'fixed', value: 40, minOrder: 0, active: true, mitAktion: true, guthaben: true },
];
// PayPal-Attrappe: ersetzt fetch für *.paypal.com (Zugriffstoken, Anlegen — mit PP_CREATE_DELAY verzögert —, Einzug — mit PP_CAPTURE_DELAY
// verzögert —, Nachfrage), je Aufruf eine Zeile in PP_LOG; PP_MODUS=token: das Zugriffstoken scheitert (Anlage ohne PayPal-Order). Uhr:
// PP_UHR (Datei mit Millisekunden) stellt Date.now() und new Date() im Server so weit vor — „2 Stunden später“ ohne zu warten.
// PP_MKDIR_DELAY (ms): mkdir unter ORDERS_DIR (der Checkout legt so den Ordner der Bestellung an) wartet so lange — nur, damit ein Test
// das Zeitfenster zwischen Checkout-Beginn und writeOrder sicher trifft; der Servercode bleibt unverändert
const ATTRAPPE = `import { appendFileSync, readFileSync } from 'node:fs';
import { syncBuiltinESMExports, createRequire } from 'node:module';
const mkVerz = Number(process.env.PP_MKDIR_DELAY || 0), ORDERS_DIR = process.env.ORDERS_DIR || '';
if (mkVerz && ORDERS_DIR) {
  const fsp = createRequire(import.meta.url)('node:fs/promises'), mkdirEcht = fsp.mkdir;
  fsp.mkdir = async (p, o) => { if (String(p).startsWith(ORDERS_DIR + '/')) await new Promise((r) => setTimeout(r, mkVerz)); return mkdirEcht(p, o); };
  syncBuiltinESMExports();
}
const EchtDate = Date, UHR = process.env.PP_UHR;
let vor = 0;
if (UHR) setInterval(() => { try { vor = Number(readFileSync(UHR, 'utf8')) || 0; } catch { /* noch keine Datei */ } }, 20).unref();
globalThis.Date = class extends EchtDate { constructor(...a) { if (a.length) super(...a); else super(EchtDate.now() + vor); } static now() { return EchtDate.now() + vor; } };
const echt = globalThis.fetch, LOG = process.env.PP_LOG, verzoegerung = Number(process.env.PP_CREATE_DELAY || 0), einzugVerz = Number(process.env.PP_CAPTURE_DELAY || 0), modus = process.env.PP_MODUS || '';
const angelegt = new Map(), eingezogen = new Set();
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!/^https:\\/\\/[^/]*paypal\\.com\\//.test(u)) return echt(url, opts);
  appendFileSync(LOG, (opts.method || 'GET') + ' ' + u.replace(/^https:\\/\\/[^/]+/, '') + '\\n');
  if (/\\/v1\\/oauth2\\/token$/.test(u)) return modus === 'token' ? json(500, {}) : json(200, { access_token: 'TOKEN', expires_in: 32400 });
  if (/\\/v2\\/checkout\\/orders$/.test(u)) {
    if (verzoegerung) await new Promise((r) => setTimeout(r, verzoegerung));
    const id = 'PPSICHER' + Math.random().toString(36).slice(2, 10).toUpperCase();
    angelegt.set(id, JSON.parse(opts.body || '{}').purchase_units?.[0]?.amount?.value);
    return json(201, { id, status: 'CREATED' });
  }
  let m = u.match(/\\/v2\\/checkout\\/orders\\/([A-Z0-9]+)\\/capture$/);
  const einzug = (id) => ({ captures: [{ id: 'CAP' + id, status: 'COMPLETED', amount: { value: angelegt.get(id), currency_code: 'EUR' } }] });
  if (m) {
    if (einzugVerz) await new Promise((r) => setTimeout(r, einzugVerz));
    eingezogen.add(m[1]);
    return json(201, { id: m[1], status: 'COMPLETED', purchase_units: [{ payments: einzug(m[1]) }] });
  }
  m = u.match(/\\/v2\\/checkout\\/orders\\/([A-Z0-9]+)$/);
  if (m) return json(200, { id: m[1], status: eingezogen.has(m[1]) ? 'COMPLETED' : 'APPROVED', purchase_units: [{ amount: { value: angelegt.get(m[1]), currency_code: 'EUR' }, ...(eingezogen.has(m[1]) ? { payments: einzug(m[1]) } : {}) }] });
  return json(404, {});
};
console.log('PAYPAL-ATTRAPPE AKTIV');
`;
const PP_LOG = path.join(DIR, 'paypal-aufrufe.log'), PP_UHR = path.join(DIR, 'uhr.txt');
/** Uhr des Servers (Attrappe) um ms vorstellen — absolut ab dem Start; die Attrappe liest die Datei alle 20 ms */
const uhr = async (ms) => { writeFileSync(PP_UHR, String(ms)); await sleep(150); };
const ppAufrufe = () => (existsSync(PP_LOG) ? readFileSync(PP_LOG, 'utf8').trim().split('\n').filter(Boolean) : []);

let srv = null, log = '', BASE = '';
async function starte({ neu = false, vorher = null, paypal = false, ppEnv = {} } = {}) {
  if (srv) { const weg = new Promise((r) => srv.once('exit', r)); srv.kill('SIGTERM'); await weg; srv = null; }
  if (neu) {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
    writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: 'test-sicherheit-admin', mail: { enabled: false }, coupons: COUPONS,
      empfehlung: { aktiv: false }, ...(paypal ? { paypal: { enabled: true, sandbox: true, clientId: 'ATTRAPPE-CLIENT', secret: 'ATTRAPPE-SECRET' } } : {}) }));
  }
  if (vorher) vorher();
  if (paypal) { writeFileSync(path.join(DIR, 'paypal-attrappe.mjs'), ATTRAPPE); writeFileSync(PP_LOG, ''); writeFileSync(PP_UHR, '0'); }
  const port = await freierPort();
  log = '';
  srv = spawn(process.execPath, [...(paypal ? ['--import', path.join(DIR, 'paypal-attrappe.mjs')] : []), 'server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1', PP_LOG, PP_UHR, ...ppEnv } });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  BASE = `http://127.0.0.1:${port}`;
  if (paypal) {
    for (let i = 0; i < 100 && !/PAYPAL-ATTRAPPE AKTIV/.test(log); i++) await sleep(50);
    if (!/PAYPAL-ATTRAPPE AKTIV/.test(log)) { srv.kill('SIGKILL'); throw new Error('PayPal-Attrappe nicht geladen – Abbruch vor der ersten Anfrage'); }
  }
  for (let i = 0; i < 150; i++) { try { if ((await fetch(`${BASE}/api/pricing`)).ok) return; } catch { /* startet noch */ } await sleep(100); }
  throw new Error(`Server startet nicht:\n${log.slice(-1500)}`);
}
async function req(method, pfad, body, headers = {}) {
  const r = await fetch(BASE + pfad, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* kein JSON */ }
  return { status: r.status, json };
}
const von = (ip) => ({ 'x-forwarded-for': ip });
const quote = (code, ip, extra = {}) => req('POST', '/api/quote', { items, couponCode: code, ...extra }, von(ip));
const kasse = (code, ip, email, expectedTotal) => req('POST', '/api/checkout', { customer: kunde(email), items, payment: 'vorkasse', couponCode: code, beschaffenheit: true,
  mitSchluessel: true, kasseStand: 3, expectedTotal }, von(ip));
// PayPal: „Jetzt kaufen“ (create), Einzug nach der Freigabe, Kasse mit der eingezogenen Zahlung
const ppKasse = (code, ip, email, expectedTotal, extra = {}) => req('POST', '/api/paypal/create', { customer: kunde(email), items, payment: 'paypal', paypalOrderId: null, couponCode: code,
  beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal, ...extra }, von(ip));
const einziehen = (id, ip) => req('POST', `/api/paypal/capture/${id}`, null, von(ip));
const ppCheckout = (code, ip, email, expectedTotal, paypalOrderId) => req('POST', '/api/checkout', { customer: kunde(email), items, payment: 'paypal', paypalOrderId, couponCode: code,
  beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal }, von(ip));
// Bestellung abschließen (Druckdateien hochladen, /complete) — Antwort von /complete
async function abschliessen(co, ip) {
  const { orderId, accessKey, itemCount } = co.json || {};
  const stl = Buffer.alloc(134); stl.writeUInt32LE(1, 80);
  for (let i = 0; i < (itemCount || 0); i++) await fetch(`${BASE}/api/order/${orderId}/stl/${i}`, { method: 'PUT', headers: { 'content-type': 'model/stl', 'x-order-key': accessKey, ...von(ip) }, body: stl });
  return req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey, ...von(ip) });
}
const einzuegeVon = (id) => ppAufrufe().filter((l) => l === `POST /v2/checkout/orders/${id}/capture`).length;
const NICHTS_ABGEBUCHT = /inzwischen (vergeben|anderweitig eingelöst) – es wurde nichts abgebucht/;
const mitCode = (code) => readdirSync(ORDERS).filter((d) => existsSync(path.join(ORDERS, d, 'order.json')))
  .map((d) => JSON.parse(readFileSync(path.join(ORDERS, d, 'order.json'), 'utf8'))).filter((o) => o.coupon?.code === code);

try {
  await starte({ neu: true });

  console.log('1) Gutschein-Raten ohne Empfehlungsprogramm');
  const ipA = '203.0.113.10', ipB = '203.0.113.11', ipC = '203.0.113.12';
  let q = (await quote('OSTERN10', ipA)).json;
  check(q.couponValid === true && q.coupon?.code === 'OSTERN10', 'gültiger Gutschein → couponValid true', q);
  const inaktiv = (await quote('GEHEIM', ipA)).json, unbekannt = (await quote('GIBTSNICHT', ipA)).json;
  check(inaktiv.couponValid === false && !inaktiv.couponError && unbekannt.couponValid === false && !unbekannt.couponError && inaktiv.total === unbekannt.total,
    'inaktiver Gutschein antwortet wie ein unbekannter Code (verrät nichts)', { inaktiv, unbekannt });
  for (let i = 0; i < 58; i++) await quote(`WORT${String(i).padStart(3, '0')}`, ipA);   // + GEHEIM + GIBTSNICHT = 60 Fehlversuche
  q = (await quote('OSTERN10', ipA)).json;
  check(q.couponValid === false && q.coupon === null && /Zu viele ungültige Codes/.test(q.couponError || ''), 'nach 60 ungültigen Codes: auch der gültige Gutschein wird nicht mehr ausgewertet (Meldung)', q);
  const q2 = (await quote('NOCHEINWORT', ipA)).json;
  check(q2.couponError === q.couponError && q2.couponValid === false && q2.total === q.total, 'gleiche Antwort für gültige und ungültige Codes — kein Orakel mehr', q2);
  q = (await quote('OSTERN10', ipB)).json;
  check(q.couponValid === true, 'anderer Anschluss: Gutschein gilt weiter', q);
  const ohneCode = (await quote(null, ipA)).json;
  const kA = await kasse('OSTERN10', ipA, 'a@example.test', ohneCode.total);
  check(kA.status === 400 && kA.json?.code === 'gutschein' && /Zu viele ungültige Codes/.test(kA.json.error || ''), 'Kasse vom gebremsten Anschluss mit gültigem Gutschein → 400 „gutschein“ (kein Orakel über den Gesamtbetrag)', kA.json);
  // Auch der Checkout zählt unbekannte Codes (409 „preis“ verriete sonst über den Gesamtbetrag, ob ein Code gilt)
  for (let i = 0; i < 60; i++) await kasse(`KASSE${String(i).padStart(3, '0')}`, ipC, 'c@example.test', 1);
  q = (await quote('OSTERN10', ipC)).json;
  check(/Zu viele ungültige Codes/.test(q.couponError || ''), 'Checkout mit 60 unbekannten Codes (jeweils 409 preis) → Anschluss gebremst', q);

  console.log('2) Design- und Listen-Codes');
  const ipD = '203.0.113.20';
  const d = await req('POST', '/api/design', { config: VASE }, von('203.0.113.21'));
  check(d.status === 200 && /^[A-Z0-9]{6,}$/.test(d.json?.code || ''), 'Design speichern → Code', d.json);
  const misses = [];
  for (let i = 0; i < 60; i++) misses.push((await req('GET', `/api/design/ZZ${String(i).padStart(4, '0')}`, null, von(ipD))).status);
  const gebremst = await req('GET', '/api/design/ZZZZZZ', null, von(ipD));
  const bekannt = await req('GET', `/api/design/${d.json.code}`, null, von(ipD));
  check(misses.every((s) => s === 404) && gebremst.status === 429 && bekannt.status === 200 && bekannt.json?.config?.pattern === 'rippen',
    '60 unbekannte Design-Codes → 404, danach 429; ein bekannter Code lädt weiter', { misses: [...new Set(misses)], g: gebremst.status, b: bekannt.status });
  const thumbMiss = await fetch(`${BASE}/api/design/YYYYYY/thumb`, { headers: von(ipD) });
  check(thumbMiss.status === 429, 'Vorschaubild eines unbekannten Codes zählt mit (429)', thumbMiss.status);
  const thumbBekannt = await fetch(`${BASE}/api/design/${d.json.code}/thumb`, { headers: von('203.0.113.22') });
  check(thumbBekannt.status === 404, 'fehlendes Vorschaubild eines bekannten Codes → 404 (zählt nicht)', thumbBekannt.status);
  const l = await req('POST', '/api/list', { name: 'Hochzeit Lea & Ben', note: 'Tischdeko', items: [{ code: d.json.code, qty: 2 }] }, von('203.0.113.23'));
  check(l.status === 200 && /^L[A-Z0-9]{9}$/.test(l.json?.code || ''), `neue Liste: Code L + 9 Zeichen (${l.json?.code})`, l.json);
  const lm = [];
  for (let i = 0; i < 60; i++) lm.push((await req('GET', `/api/list/LQ${String(i).padStart(5, '0')}`, null, von(ipD))).status);
  const lg = await req('GET', '/api/list/LQQQQQQ', null, von(ipD));
  const lb = await req('GET', `/api/list/${l.json.code}`, null, von(ipD));
  check(lm.every((s) => s === 404) && lg.status === 429 && lb.status === 200 && lb.json?.list?.name === 'Hochzeit Lea & Ben',
    'Listen: 60 unbekannte Codes → 404, danach 429; eine bekannte Liste lädt weiter (eigene Bremse neben der für Designs)', { lm: [...new Set(lm)], lg: lg.status, lb: lb.status });
  check((await req('GET', `/api/list/${l.json.code.slice(0, 4)}-${l.json.code.slice(4)}`, null, von('203.0.113.24'))).status === 200, 'Listen-Code mit Bindestrichen (L-ABC-DEF-GHI) → 200');

  console.log('3) Gutschein mit Höchstzahl');
  const qE = (await quote('ERSTE3', '203.0.113.30', { email: 'x1@example.test' })).json;
  const st = [];
  for (let i = 0; i < 4; i++) st.push(await kasse('ERSTE3', '203.0.113.30', `wegwerf${i}@example.test`, qE.total));
  check(st.slice(0, 3).every((x) => x.status === 200) && st[3].status === 429 && /ERSTE3/.test(st[3].json?.error || ''), 'Höchstzahl-Gutschein: 3 neue Kassen je Anschluss und Stunde, die vierte → 429 mit Hinweis', st.map((x) => [x.status, x.json?.error]));
  const anderer = await kasse('ERSTE3', '203.0.113.31', 'echt@example.test', qE.total);
  check(anderer.status === 200, 'anderer Anschluss bestellt mit dem Gutschein weiter', anderer.json);
  const ohneHz = [];
  for (let i = 0; i < 4; i++) ohneHz.push((await kasse('OSTERN10', '203.0.113.32', `normal${i}@example.test`, (await quote('OSTERN10', '203.0.113.32')).json.total)).status);
  check(ohneHz.every((s) => s === 200), 'Gutschein ohne Höchstzahl: keine eigene Bremse', ohneHz);

  // Reservierung einer nie abgeschlossenen Vorkasse-Kasse: 30 Minuten (Neustart liest die Bestellungen; createdAt zurückgesetzt)
  const qE1 = (await quote('ERSTE1', '203.0.113.40', { email: 'erste@example.test' })).json;
  const k1 = await kasse('ERSTE1', '203.0.113.40', 'erste@example.test', qE1.total);
  check(k1.status === 200, 'ERSTE1 (max. 1): Kasse angelegt, nicht abgeschlossen', k1.json);
  const fremd = (await quote('ERSTE1', '203.0.113.41', { email: 'zweite@example.test' })).json;
  check(fremd.couponValid === false && /bereits vergeben/.test(fremd.couponError || ''), 'andere Kundin während der Reservierung: „bereits vergeben“', fremd);
  const setzeAlter = (min) => () => {
    const datei = path.join(ORDERS, k1.json.orderId, 'order.json');
    const o = JSON.parse(readFileSync(datei, 'utf8'));
    o.createdAt = new Date(Date.now() - min * 60e3).toISOString();
    writeFileSync(datei, JSON.stringify(o));
  };
  await starte({ vorher: setzeAlter(25) });
  check(/bereits vergeben/.test((await quote('ERSTE1', '203.0.113.41', { email: 'zweite@example.test' })).json.couponError || ''), 'nach 25 Minuten hält die offene Kasse den Platz noch');
  await starte({ vorher: setzeAlter(31) });
  const frei = (await quote('ERSTE1', '203.0.113.41', { email: 'zweite@example.test' })).json;
  check(frei.couponValid === true, 'nach 31 Minuten ist der Platz wieder frei (vorher 2 Stunden)', frei);

  console.log('4) Gutschein mit Höchstzahl per PayPal — doppelte Einlösung wird beim Einzug verhindert');
  await starte({ neu: true, paypal: true, ppEnv: { PP_CAPTURE_DELAY: '300' } });
  {
    // Z2: Kundin schließt das PayPal-Fenster viermal und klickt wieder (falsches Konto, Login …) — die Bremse zählt E-Mail-Adressen, nicht Klicks
    const ipW = '203.0.113.50', qW = (await quote('PAYPAL50', ipW)).json;
    const klicks = [];
    for (let i = 0; i < 5; i++) klicks.push(await ppKasse('PAYPAL50', ipW, 'kundin@example.test', qW.total));
    check(klicks.every((x) => x.status === 200 && /^PPSICHER/.test(x.json?.id || '')) && new Set(klicks.map((x) => x.json?.id)).size === 5,
      'dieselbe Kundin klickt 5× auf „Jetzt kaufen“ (Fenster jeweils geschlossen) → jedes Mal 200, keine 429', klicks.map((x) => [x.status, x.json?.error]));
    const vk = await kasse('PAYPAL50', ipW, 'kundin@example.test', qW.total), mb = await kasse('PAYPAL50', ipW, 'mitbewohner@example.test', qW.total);
    const dritte = await ppKasse('PAYPAL50', ipW, 'dritte@example.test', qW.total);
    check(vk.status === 200 && mb.status === 200 && dritte.status === 200, 'danach Vorkasse derselben Kundin, ein Mitbewohner und eine dritte Adresse am selben Anschluss → 200 (die Klicks zählten als eine)', [vk.json, mb.json, dritte.json]);
    const vierte = await ppKasse('PAYPAL50', ipW, 'vierte@example.test', qW.total), vierteVk = await kasse('PAYPAL50', ipW, 'vierte@example.test', qW.total);
    const nochmal = await ppKasse('PAYPAL50', ipW, 'kundin@example.test', qW.total), nochmalVk = await kasse('PAYPAL50', ipW, 'kundin@example.test', qW.total);
    check(vierte.status === 429 && vierteVk.status === 429 && nochmal.status === 200 && nochmalVk.status === 200,
      'eine vierte Adresse am selben Anschluss (PayPal wie Vorkasse) → 429; dieselbe Kundin wird nie gebremst (PayPal und Vorkasse → 200)', [vierte, vierteVk, nochmal.status, nochmalVk.status]);
    const jung = await einziehen(klicks[4].json.id, ipW), jungK = await ppCheckout('PAYPAL50', ipW, 'kundin@example.test', qW.total, klicks[4].json.id);
    check(jung.status === 200 && jungK.status === 200 && mitCode('PAYPAL50').filter((o) => o.payment === 'paypal').length === 1, 'eine ihrer PayPal-Zahlungen lässt sich einziehen und wird zur Bestellung', [jung.json, jungK.json]);

    // Z3: zwei Tabs derselben Kundin (max. 1), nacheinander eingezogen — der zweite Einzug sieht den ersten
    const ipT = '203.0.113.51', qT = (await quote('TABS1', ipT)).json;
    const tab1 = await ppKasse('TABS1', ipT, 'carla@example.test', qT.total), tab2 = await ppKasse('TABS1', ipT, 'carla@example.test', qT.total);
    const e2 = await einziehen(tab2.json?.id, ipT);
    const vorTab1 = ppAufrufe().length;
    const e1 = await einziehen(tab1.json?.id, ipT);
    const nachTab1 = ppAufrufe().slice(vorTab1);
    const k2T = await ppCheckout('TABS1', ipT, 'carla@example.test', qT.total, tab2.json?.id), k1T = await ppCheckout('TABS1', ipT, 'carla@example.test', qT.total, tab1.json?.id);
    check(tab1.status === 200 && tab2.status === 200 && e2.status === 200 && e1.status === 409 && e1.json?.code === 'gutschein' && NICHTS_ABGEBUCHT.test(e1.json?.error || '')
      && /Bitte starte die Bezahlung ohne ihn neu/.test(e1.json?.error || '') && !nachTab1.some((l) => l.includes(tab1.json?.id)) && k2T.status === 200 && k1T.status === 400 && mitCode('TABS1').length === 1,
    'TABS1 (max. 1), zwei Tabs derselben Kundin: beide angelegt, Tab 2 eingezogen → Tab 1 beim Einzug 409 „gutschein … es wurde nichts abgebucht“ ohne Aufruf bei PayPal; genau eine Bestellung',
    [tab1.status, tab2.status, e2.status, e1, k2T.json, k1T.json, mitCode('TABS1').length]);
    const e1b = await einziehen(tab1.json?.id, ipT), tab3 = await ppKasse('TABS1', ipT, 'carla@example.test', qT.total);
    check(e1b.status === 404 && tab3.status === 400 && tab3.json?.code === 'gutschein', 'die abgewiesene Zahlung ist verbraucht (404); ein dritter Klick derselben Kundin → 400 „gutschein“ (vergeben)', [e1b.status, tab3.json]);

    // Z3 gleichzeitig: zwei Tabs, beide Einzüge zur selben Zeit (PayPal antwortet nach 300 ms) — nur einer wird eingezogen
    const ipZ = '203.0.113.53', qZ = (await quote('GLEICH1', ipZ)).json;
    const z1 = await ppKasse('GLEICH1', ipZ, 'zoe@example.test', qZ.total), z2 = await ppKasse('GLEICH1', ipZ, 'zoe@example.test', qZ.total);
    const [ez1, ez2] = await Promise.all([einziehen(z1.json?.id, ipZ), einziehen(z2.json?.id, ipZ)]);
    const zOk = [ez1, ez2].filter((x) => x.status === 200), zNein = [ez1, ez2].filter((x) => x.status === 409);
    check(z1.status === 200 && z2.status === 200 && zOk.length === 1 && zNein.length === 1 && zNein[0].json?.code === 'gutschein' && einzuegeVon(z1.json?.id) + einzuegeVon(z2.json?.id) === 1,
      'GLEICH1 (max. 1), zwei Tabs gleichzeitig eingezogen: einer 200, der andere 409 „gutschein“ — bei PayPal genau ein Einzug', [ez1, ez2, einzuegeVon(z1.json?.id), einzuegeVon(z2.json?.id)]);

    // Eigene Zahlung schon eingezogen, die Kasse dazu läuft noch: zählt mit — ein weiterer Tab bekommt den Gutschein nicht noch einmal
    const ipG = '203.0.113.52', qG = (await quote('EINGEZOGEN1', ipG)).json;
    const g1 = await ppKasse('EINGEZOGEN1', ipG, 'dora@example.test', qG.total);
    const gCap = await einziehen(g1.json?.id, ipG);
    const g2 = await ppKasse('EINGEZOGEN1', ipG, 'dora@example.test', qG.total);
    const gK = await ppCheckout('EINGEZOGEN1', ipG, 'dora@example.test', qG.total, g1.json?.id);
    check(g1.status === 200 && gCap.status === 200 && g2.status === 400 && g2.json?.code === 'gutschein' && /bereits vergeben/.test(g2.json?.error || '') && gK.status === 200 && mitCode('EINGEZOGEN1').length === 1,
      'eigene PayPal-Zahlung schon eingezogen (Kasse läuft noch): weiterer Klick → 400 „gutschein“, die eingezogene wird zur Bestellung', [g1.status, gCap.status, g2.json, gK.json]);

    // Gerätewechsel (B1): Handy legt an, die Kundin lädt am Laptop neu (anderer Anschluss) — ihre eigene, nie eingezogene Zahlung sperrt
    // ihren Gutschein nicht; sie bestellt per Vorkasse, die alte PayPal-Zahlung lässt sich danach nicht mehr einziehen
    const ip1 = '192.0.2.10', ip2 = '198.18.0.20', qD = (await quote('GERAET1', ip1)).json;
    const hx = await ppKasse('GERAET1', ip1, 'erna@example.test', qD.total);
    const ly = await ppKasse('GERAET1', ip2, 'erna@example.test', qD.total);
    const lq = (await quote('GERAET1', ip2, { email: 'erna@example.test' })).json;
    const lv = await kasse('GERAET1', ip2, 'erna@example.test', qD.total);
    const lvFertig = lv.json?.orderId ? await abschliessen(lv, ip2) : null;
    const fremdQ = (await quote('GERAET1', '198.18.0.21', { email: 'fremd@example.test' })).json;
    const vorD = ppAufrufe().length;
    const hxCap = await einziehen(hx.json?.id, ip1), lyCap = await einziehen(ly.json?.id, ip2);
    check(hx.status === 200 && ly.status === 200 && lq.couponValid === true && lv.status === 200 && lvFertig?.status === 200 && /bereits vergeben/.test(fremdQ.couponError || ''),
      'GERAET1 (max. 1), Gerätewechsel: Laptop legt mit derselben E-Mail-Adresse an (200, nicht „bereits vergeben“), Vorkasse vom Laptop abgeschlossen; für andere vergeben',
      [hx.status, ly.status, ly.json, lq, lv.json, lvFertig?.json, fremdQ]);
    check(hxCap.status === 409 && lyCap.status === 409 && NICHTS_ABGEBUCHT.test(hxCap.json?.error || '') && !ppAufrufe().slice(vorD).some((l) => /\/capture$/.test(l)) && mitCode('GERAET1').length === 1,
      '… danach beide PayPal-Zahlungen beim Einzug 409 „nichts abgebucht“ (kein Aufruf bei PayPal) — genau eine Bestellung mit GERAET1', [hxCap, lyCap.status, ppAufrufe().slice(vorD)]);

    // Gerätewechsel mit Guthaben (B5): Laptop legt an (200), zieht ein und bestellt; die Handy-Zahlung bekommt das Guthaben nicht noch einmal
    const qGu = (await quote('GERAETG15', ip1)).json;
    const gx = await ppKasse('GERAETG15', ip1, 'lena@example.test', qGu.total);
    const gy = await ppKasse('GERAETG15', ip2, 'lena@example.test', qGu.total);
    const gq = (await quote('GERAETG15', ip2, { email: 'lena@example.test' })).json;
    const gyCap = await einziehen(gy.json?.id, ip2), gyK = await ppCheckout('GERAETG15', ip2, 'lena@example.test', qGu.total, gy.json?.id);
    const gxCap = await einziehen(gx.json?.id, ip1);
    const gRest = (await req('GET', '/api/admin/data', null, { 'x-admin-key': 'test-sicherheit-admin' })).json?.couponRest?.GERAETG15;
    check(qGu.coupon?.off === 15 && gx.status === 200 && gy.status === 200 && gq.couponValid === true && gq.coupon?.off === 15 && gyCap.status === 200 && gyK.status === 200
      && gxCap.status === 409 && gxCap.json?.code === 'gutschein' && NICHTS_ABGEBUCHT.test(gxCap.json?.error || '') && mitCode('GERAETG15').length === 1 && gRest === 0,
    'GERAETG15 (Guthaben 15 €), Gerätewechsel: Laptop legt an (200, Guthaben 15 €), zieht ein, bestellt; Handy-Zahlung beim Einzug 409 „nichts abgebucht“; Rest 0',
    [gx.status, gy.status, gy.json, gq, gyCap.status, gyK.json, gxCap, gRest]);
  }

  // Letzter Platz: zwei Kundinnen gleichzeitig angelegt (PayPal antwortet erst nach 400 ms) — die Reservierung entsteht vor der Antwort
  await starte({ paypal: true, ppEnv: { PP_CREATE_DELAY: '400' } });
  const qL = (await quote('LETZTER1', '203.0.113.60')).json;
  const [lA, lB] = await Promise.all([ppKasse('LETZTER1', '203.0.113.60', 'anna@example.test', qL.total), ppKasse('LETZTER1', '203.0.113.61', 'berta@example.test', qL.total)]);
  const lOk = [lA, lB].filter((x) => x.status === 200), lNein = [lA, lB].filter((x) => x.status === 400);
  check(lOk.length === 1 && lNein.length === 1 && lNein[0].json?.code === 'gutschein' && /bereits vergeben/.test(lNein[0].json?.error || ''),
    'LETZTER1 (max. 1), zwei Kassen gleichzeitig angelegt: nur eine bekommt den Platz, die andere 400 „gutschein“', [lA.status, lA.json, lB.status, lB.json]);
  // Anlage scheitert (Zugriffstoken bei PayPal) → vorläufige Reservierung gelöst, der Platz ist sofort wieder frei
  await starte({ paypal: true, ppEnv: { PP_MODUS: 'token' } });
  const qF = (await quote('FEHLER1', '203.0.113.70')).json;
  const fA = await ppKasse('FEHLER1', '203.0.113.70', 'fiona@example.test', qF.total);
  const fQ = (await quote('FEHLER1', '203.0.113.71', { email: 'gustav@example.test' })).json;
  check(fA.status === 500 && fQ.couponValid === true && fQ.coupon?.code === 'FEHLER1', 'PayPal-Anlage scheitert (Zugriffstoken) → Platz von FEHLER1 wieder frei', [fA.status, fA.json, fQ]);

  console.log('5) PayPal mit vorgestellter Uhr: Reservierungen mit eigenem Zeitpunkt, Bremse je E-Mail-Adresse');
  // B2: Erna klickt erneut spät im Fenster (115 Minuten) — die neue Zahlung reserviert ab jetzt, nicht ab dem ersten Klick: Berta
  // bekommt den Gutschein 6 Minuten später nicht; die alte Zahlung bucht ihn nach Ernas Bestellung nicht noch einmal
  await starte({ neu: true, paypal: true });
  {
    const ipE = '192.0.2.30', ipB = '198.18.0.31', q = (await quote('SPAET1', ipE)).json;
    const x = await ppKasse('SPAET1', ipE, 'erna@example.test', q.total);
    await uhr(115 * 60e3);
    const y = await ppKasse('SPAET1', ipE, 'erna@example.test', q.total);
    await uhr(121 * 60e3);
    const z = await ppKasse('SPAET1', ipB, 'berta@example.test', q.total);
    const cY = await einziehen(y.json?.id, ipE), kY = await ppCheckout('SPAET1', ipE, 'erna@example.test', q.total, y.json?.id);
    const fY = kY.json?.orderId ? await abschliessen(kY, ipE) : null;
    const cX = await einziehen(x.json?.id, ipE);
    check(x.status === 200 && y.status === 200 && z.status === 400 && z.json?.code === 'gutschein' && /bereits vergeben/.test(z.json?.error || '')
      && cY.status === 200 && kY.status === 200 && fY?.status === 200 && cX.status === 409 && mitCode('SPAET1').length === 1,
    'SPAET1 (max. 1): erneuter Klick nach 115 Minuten, Berta 6 Minuten später → 400 „vergeben“; Erna bestellt, ihre alte Zahlung → 409 beim Einzug; genau eine Bestellung',
    [x.status, y.status, z.json, cY.status, kY.json, fY?.status, cX.json, mitCode('SPAET1').length]);

    // B3: dasselbe mit einem Guthaben (15 €) — eine zweite Kasse mit anderer Adresse bekommt es nicht doppelt
    const qg = (await quote('GUTHABEN15', ipE)).json;
    await uhr(0);
    const gx = await ppKasse('GUTHABEN15', ipE, 'gerda@example.test', qg.total);
    await uhr(117 * 60e3);
    const gy = await ppKasse('GUTHABEN15', ipE, 'gerda@example.test', qg.total);
    await uhr(121 * 60e3);
    const gz = await ppKasse('GUTHABEN15', ipB, 'gerda2@example.test', qg.total);
    const gyCap = await einziehen(gy.json?.id, ipE), gyK = await ppCheckout('GUTHABEN15', ipE, 'gerda@example.test', qg.total, gy.json?.id);
    const gxCap = await einziehen(gx.json?.id, ipE);
    const rest = (await req('GET', '/api/admin/data', null, { 'x-admin-key': 'test-sicherheit-admin' })).json?.couponRest?.GUTHABEN15;
    check(qg.coupon?.off === 15 && gx.status === 200 && gy.status === 200 && gz.status === 400 && gz.json?.code === 'gutschein' && /vollständig eingelöst/.test(gz.json?.error || '')
      && gyCap.status === 200 && gyK.status === 200 && gxCap.status === 409 && mitCode('GUTHABEN15').length === 1 && rest === 0,
    'GUTHABEN15: erneuter Klick nach 117 Minuten, zweite Kasse (andere Adresse) 4 Minuten später → 400 „vollständig eingelöst“; einmal bestellt, alte Zahlung 409; Rest 0',
    [gx.status, gy.status, gz.json, gyCap.status, gyK.json, gxCap.json, rest]);
  }
  // Zahlung jenseits ihres 2-Stunden-Fensters (Preisgarantie gilt 3 Stunden) gegen eine neue Kasse — der letzte Platz bzw. das Guthaben
  // wird beim Einzug entschieden, auch gleichzeitig (PayPal antwortet nach 300 ms)
  await starte({ paypal: true, ppEnv: { PP_CAPTURE_DELAY: '300' } });
  {
    for (const [code, art] of [['LUECKE1', 'Gutschein'], ['GUTHABEN16', 'Guthaben']]) {
      await uhr(0);
      const q = (await quote(code, '192.0.2.40')).json;
      const a = await ppKasse(code, '192.0.2.40', 'olga@example.test', q.total);
      await uhr(127 * 60e3);
      const b = await ppKasse(code, '198.18.0.41', 'paula@example.test', q.total);
      const [ca, cb] = await Promise.all([einziehen(a.json?.id, '192.0.2.40'), einziehen(b.json?.id, '198.18.0.41')]);
      const ok = [[ca, a, 'olga@example.test', '192.0.2.40'], [cb, b, 'paula@example.test', '198.18.0.41']].filter(([c]) => c.status === 200);
      const nein = [ca, cb].filter((c) => c.status === 409);
      const k = ok.length === 1 ? await ppCheckout(code, ok[0][3], ok[0][2], q.total, ok[0][1].json?.id) : null;
      check(a.status === 200 && b.status === 200 && ok.length === 1 && nein.length === 1 && nein[0].json?.code === 'gutschein' && NICHTS_ABGEBUCHT.test(nein[0].json?.error || '')
        && einzuegeVon(a.json?.id) + einzuegeVon(b.json?.id) === 1 && k?.status === 200 && mitCode(code).length === 1,
      `${code} (${art}): Zahlung von vor 127 Minuten und eine neue Kasse gleichzeitig eingezogen → eine 200, die andere 409 „nichts abgebucht“, bei PayPal ein Einzug, eine Bestellung`,
      [a.status, b.status, ca, cb, k?.json, mitCode(code).length]);
    }
    // Eingezogene Zahlung: ihre Reservierung zählt ab dem Einzug fest — auch wenn der Checkout erst nach ihrem 2-Stunden-Fenster kommt
    // (die Preisgarantie gilt 3 Stunden, der Checkout bucht ohne neue Gutschein-Prüfung)
    await uhr(0);
    const qA = (await quote('ABLAUF1', '192.0.2.50')).json;
    const ia = await ppKasse('ABLAUF1', '192.0.2.50', 'ida@example.test', qA.total);
    const iaCap = await einziehen(ia.json?.id, '192.0.2.50');
    await uhr(125 * 60e3);
    const jq = (await quote('ABLAUF1', '198.18.0.51', { email: 'jana@example.test' })).json;
    const jb = await ppKasse('ABLAUF1', '198.18.0.51', 'jana@example.test', qA.total);
    const iaK = await ppCheckout('ABLAUF1', '192.0.2.50', 'ida@example.test', qA.total, ia.json?.id);
    check(ia.status === 200 && iaCap.status === 200 && /bereits vergeben/.test(jq.couponError || '') && jb.status === 400 && iaK.status === 200 && mitCode('ABLAUF1').length === 1,
      'ABLAUF1 (max. 1): eingezogen, Checkout erst nach 125 Minuten — der Platz bleibt bis dahin belegt (andere Kundin: vergeben), dann eine Bestellung', [ia.status, iaCap.status, jq, jb.json, iaK.json]);
  }
  // Bremse je Anschluss und Code: verschiedene E-Mail-Adressen in der Stunde, nicht Klicks; eine fremde Anfrage mit Veras Adresse und
  // Code ändert nichts an ihrer laufenden Zahlung
  await starte({ neu: true, paypal: true });
  {
    const ipU = '203.0.113.80', qU = (await quote('UHR50', ipU)).json;
    const u = async (n) => (await ppKasse('UHR50', ipU, `u${n}@example.test`, qU.total)).status;
    const vorher = [await u(1), await u(2), await u(3), await u(4), await u(1), await u(2), await u(3), (await kasse('UHR50', ipU, 'u1@example.test', qU.total)).status];
    check(vorher.join() === '200,200,200,429,200,200,200,200', 'UHR50: 3 Adressen, die vierte → 429; erneute Klicks der drei und die Vorkasse von u1 → 200, zählen nicht', vorher);
    await uhr(61 * 60e3);
    const nachher = [await u(4), await u(5), await u(6), await u(7), await u(4)];
    check(nachher.join() === '200,200,200,429,200', 'eine Stunde später: wieder 3 neue Adressen, die nächste → 429, die schon gezählte → 200', nachher);
    const ipV = '192.0.2.201', ipX = '198.18.0.9', qV = (await quote('FREMD50', ipV)).json;
    const vera = await ppKasse('FREMD50', ipV, 'vera@example.test', qV.total);
    const nurMail = await req('POST', '/api/paypal/create', { customer: { email: 'vera@example.test' }, couponCode: 'FREMD50' }, von(ipX));
    const fremdVoll = await ppKasse('FREMD50', ipX, 'vera@example.test', qV.total);
    const veraCap = await einziehen(vera.json?.id, ipV);
    check(vera.status === 200 && nurMail.status === 400 && fremdVoll.status === 200 && veraCap.status === 200 && veraCap.json?.ok === true,
      'fremder Anschluss mit Veras E-Mail-Adresse und Code (ungültige Anfrage bzw. vollständige Kasse) ändert nichts — ihr Einzug → 200', [vera.status, nurMail.json, fremdVoll.status, veraCap]);
  }

  console.log('6) PayPal: Einzug einer zweiten Zahlung während des Checkouts der ersten; liegen gebliebene Zahlung neben einer bezahlten');
  // Ella legt X am Handy und Y am Laptop an (beides 200 — eigene, nicht eingezogene Zahlungen sperren nicht), X wird eingezogen; dann laufen
  // der Checkout von X und der Einzug von Y gleichzeitig. Die Reservierung von X ist dabei schon gelöst — die Einlösung der Bestellung muss
  // vom ersten Moment an fest zählen, nicht erst ab writeOrder (das Anlegen ist hier mit PP_MKDIR_DELAY um 400 ms verzögert, der Einzug
  // kommt 150 ms nach dem Checkout) → Y 409 „nichts abgebucht“, kein Aufruf bei PayPal; mit Gutschein und mit Guthaben
  await starte({ neu: true, paypal: true, ppEnv: { PP_MKDIR_DELAY: '400' } });
  for (const [code, art] of [['FEST1', 'Gutschein'], ['FESTG15', 'Guthaben']]) {
    const ipH = '192.0.2.60', ipL = '198.18.0.60', email = `ella-${code.toLowerCase()}@example.test`, q = (await quote(code, ipH)).json;
    const x = await ppKasse(code, ipH, email, q.total), y = await ppKasse(code, ipL, email, q.total);
    const xCap = await einziehen(x.json?.id, ipH);
    const [xK, yCap] = await Promise.all([ppCheckout(code, ipH, email, q.total, x.json?.id), sleep(150).then(() => einziehen(y.json?.id, ipL))]);
    check(x.status === 200 && y.status === 200 && xCap.status === 200 && xK.status === 200 && yCap.status === 409 && yCap.json?.code === 'gutschein'
      && NICHTS_ABGEBUCHT.test(yCap.json?.error || '') && einzuegeVon(y.json?.id) === 0 && mitCode(code).length === 1,
    `${code} (${art}): X eingezogen, Checkout von X und Einzug von Y gleichzeitig → Y 409 „nichts abgebucht“ ohne Aufruf bei PayPal, genau eine Bestellung`,
    [x.status, y.status, xCap.status, xK.json, yCap, einzuegeVon(y.json?.id), mitCode(code).length]);
  }
  // Anja legt X an und schließt das PayPal-Fenster, bezahlt dann mit Y und bestellt — X hält neben ihrer festen Einlösung keinen zweiten
  // Platz: Bea bekommt den zweiten von ZWEI sofort (Quote, PayPal, Vorkasse — nicht erst nach 2 Stunden); X danach beim Einzug 409
  {
    const ipA = '192.0.2.70', ipB = '198.18.0.70', q = (await quote('ZWEI', ipA)).json;
    const x = await ppKasse('ZWEI', ipA, 'anja@example.test', q.total), y = await ppKasse('ZWEI', ipA, 'anja@example.test', q.total);
    const yCap = await einziehen(y.json?.id, ipA), yK = await ppCheckout('ZWEI', ipA, 'anja@example.test', q.total, y.json?.id);
    const yFertig = yK.json?.orderId ? await abschliessen(yK, ipA) : null;
    const bQ = (await quote('ZWEI', ipB, { email: 'bea@example.test' })).json;
    const bP = await ppKasse('ZWEI', ipB, 'bea@example.test', q.total), bV = await kasse('ZWEI', ipB, 'bea@example.test', q.total);
    const bCap = await einziehen(bP.json?.id, ipB), bK = await ppCheckout('ZWEI', ipB, 'bea@example.test', q.total, bP.json?.id);
    const xCap = await einziehen(x.json?.id, ipA);
    const bezahlt = mitCode('ZWEI').filter((o) => o.paymentStatus === 'bezahlt');
    check(x.status === 200 && yCap.status === 200 && yK.status === 200 && yFertig?.status === 200 && bQ.couponValid === true && bP.status === 200 && bV.status === 200
      && bCap.status === 200 && bK.status === 200 && xCap.status === 409 && NICHTS_ABGEBUCHT.test(xCap.json?.error || '') && bezahlt.length === 2,
    'ZWEI (max. 2): Anja ließ X liegen und bestellte mit Y — Bea sofort Quote/PayPal/Vorkasse 200 (nicht „bereits vergeben“), zieht ein und bestellt; Anjas X danach 409',
    [x.status, yCap.status, yK.json, yFertig?.status, bQ, bP.json, bV.json, bCap.status, bK.json, xCap.json, bezahlt.length]);
  }
  // Dasselbe beim Guthaben (40 €): Anja löst 29,80 € fest ein (Vorkasse, nichts zu zahlen) und legt danach X über den Rest an — für Bea zählt
  // von X nur, was über Anjas feste Einlösung hinausgeht (nichts), sie bekommt den Rest; wer zuerst einzieht, hat ihn, X danach 409
  {
    const ipA = '192.0.2.71', ipB = '198.18.0.71';
    const q0 = (await quote('REST40', ipA, { email: 'anja@example.test' })).json;
    const v = await kasse('REST40', ipA, 'anja@example.test', q0.total);
    const vFertig = v.json?.orderId ? await abschliessen(v, ipA) : null;
    const qx = (await quote('REST40', ipA, { email: 'anja@example.test' })).json;
    const x = await ppKasse('REST40', ipA, 'anja@example.test', qx.total);
    const bq = (await quote('REST40', ipB, { email: 'bea@example.test' })).json;
    const bp = await ppKasse('REST40', ipB, 'bea@example.test', bq.total);
    const bCap = await einziehen(bp.json?.id, ipB), bK = await ppCheckout('REST40', ipB, 'bea@example.test', bq.total, bp.json?.id);
    const xCap = await einziehen(x.json?.id, ipA);
    const rest = (await req('GET', '/api/admin/data', null, { 'x-admin-key': 'test-sicherheit-admin' })).json?.couponRest?.REST40;
    const restVorher = Math.round((40 - q0.coupon?.off) * 100) / 100;
    check(q0.total === 0 && v.status === 200 && vFertig?.status === 200 && qx.coupon?.off === restVorher && x.status === 200 && bq.couponValid === true && bq.coupon?.off === restVorher
      && bp.status === 200 && bCap.status === 200 && bK.status === 200 && xCap.status === 409 && xCap.json?.code === 'gutschein' && rest === 0,
    `REST40 (Guthaben 40 €): Anja ${q0.coupon?.off} € fest + liegen gebliebenes X über ${restVorher} € — Bea bekommt die ${restVorher} € (nicht „vollständig eingelöst“), zieht ein; X danach 409; Rest 0`,
    [q0.total, q0.coupon, v.json, vFertig?.json, qx.coupon, x.status, bq.coupon, bq.couponError, bp.json, bCap.status, bK.json, xCap.json, rest]);
  }
} catch (err) {
  fail++;
  console.log('❌ Abbruch:', err?.stack || err);
} finally {
  if (srv) { const weg = new Promise((r) => srv.once('exit', r)); srv.kill('SIGTERM'); await Promise.race([weg, sleep(3000)]); }
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
