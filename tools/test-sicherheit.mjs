#!/usr/bin/env node
// formsam — Prüfung der Bremsen gegen Code-Raten und Platzhalten (Sicherheitsprüfung 12/2026), eigene Instanz ohne Mail:
//   node tools/test-sicherheit.mjs   → Exit 0 = alles in Ordnung, 1 = Abweichung
// Startet server.js mit eigenem DATA_DIR/ORDERS_DIR unter tmp-tests/test-sicherheit/ (freier Port, TRUST_PROXY=1 — Anschlüsse über
// X-Forwarded-For, Empfehlungsprogramm aus wie auf dem Testserver). Geprüft:
//   1) Gutschein-Raten: unbekannte Codes zählen auch ohne Empfehlungsprogramm (/api/quote und Checkout), ein inaktiver Gutschein
//      wie ein unbekannter; ab der Grenze wertet die Kasse gar keinen Code mehr aus (auch keinen gültigen) — andere Anschlüsse nicht
//   2) Design- und Listen-Codes: Fehlgriffe je Anschluss (dann 429), bekannte Codes gehen weiter; neue Listen-Codes L + 9 Zeichen,
//      alte mit 6 Zeichen bleiben lesbar
//   3) Gutschein mit Höchstzahl: höchstens 3 neue Kassen je Anschluss und Code; eine offene Vorkasse-Kasse hält ihren Platz 30 Minuten
//   4) … per PayPal (Attrappe statt PayPal, node --import — es geht nie eine Anfrage an PayPal): wiederholte Klicks derselben Kundin
//      lösen ihre ältere Zahlung (Einzug → 404) und zählen nicht als neue Kasse — Vorkasse und Mitbewohner bleiben möglich; zwei Tabs
//      derselben Kundin bekommen den Gutschein nicht doppelt; zwei gleichzeitige Kassen nicht beide den letzten Platz; scheitert die
//      Anlage bei PayPal, ist der Platz wieder frei
//   5) … nur dieselbe Kasse löst ihre ältere Zahlung (gleiche E-Mail und derselbe Anschluss oder die ersetzte ID): E-Mail-Adresse und
//      Code von einem fremden Anschluss oder eine ungültige Anfrage lösen nichts; ohne neue Zählung hält eine Kasse ihren Platz höchstens
//      2 Stunden ab dem ersten Klick, danach zählt ein erneuter Klick wieder (Uhr der Attrappe vorgestellt, PP_UHR)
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
  ...['TABS1', 'EINGEZOGEN1', 'LETZTER1', 'FEHLER1', 'UHR1'].map((code) => ({ code, type: 'fixed', value: 5, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 1 })),
];
// PayPal-Attrappe: ersetzt fetch für *.paypal.com (Zugriffstoken, Anlegen — mit PP_CREATE_DELAY verzögert —, Einzug, Nachfrage), je Aufruf
// eine Zeile in PP_LOG; PP_MODUS=token: das Zugriffstoken scheitert (Anlage ohne PayPal-Order). Uhr: PP_UHR (Datei mit Millisekunden)
// stellt Date.now() und new Date() im Server so weit vor — „2 Stunden später“ ohne zu warten (Bremsen und Reservierungen laufen ab)
const ATTRAPPE = `import { appendFileSync, readFileSync } from 'node:fs';
const EchtDate = Date, UHR = process.env.PP_UHR;
let vor = 0;
if (UHR) setInterval(() => { try { vor = Number(readFileSync(UHR, 'utf8')) || 0; } catch { /* noch keine Datei */ } }, 20).unref();
globalThis.Date = class extends EchtDate { constructor(...a) { if (a.length) super(...a); else super(EchtDate.now() + vor); } static now() { return EchtDate.now() + vor; } };
const echt = globalThis.fetch, LOG = process.env.PP_LOG, verzoegerung = Number(process.env.PP_CREATE_DELAY || 0), modus = process.env.PP_MODUS || '';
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
  if (m) { eingezogen.add(m[1]); return json(201, { id: m[1], status: 'COMPLETED', purchase_units: [{ payments: einzug(m[1]) }] }); }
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

  console.log('4) Gutschein mit Höchstzahl per PayPal');
  await starte({ neu: true, paypal: true });
  // Kundin schließt das PayPal-Fenster viermal und klickt wieder (falsches Konto, Login …) — jede Anlage löst ihre ältere Zahlung
  const ipW = '203.0.113.50', qW = (await quote('PAYPAL50', ipW)).json;
  const klicks = [];
  for (let i = 0; i < 5; i++) klicks.push(await ppKasse('PAYPAL50', ipW, 'kundin@example.test', qW.total));
  check(klicks.every((x) => x.status === 200 && /^PPSICHER/.test(x.json?.id || '')) && new Set(klicks.map((x) => x.json?.id)).size === 5,
    'dieselbe Kundin klickt 5× auf „Jetzt kaufen“ (Fenster jeweils geschlossen) → jedes Mal 200, keine 429', klicks.map((x) => [x.status, x.json?.error]));
  const vorAlt = ppAufrufe().length;
  const alt = await einziehen(klicks[0].json.id, ipW), alt2 = await einziehen(klicks[3].json.id, ipW);
  check(alt.status === 404 && alt2.status === 404 && /nichts abgebucht/.test(alt.json?.error || '') && ppAufrufe().length === vorAlt,
    'ältere PayPal-Zahlungen derselben Kundin sind gelöst: Einzug → 404 „nichts abgebucht“, ohne Aufruf bei PayPal', [alt, alt2, ppAufrufe().slice(vorAlt)]);
  const vk = await kasse('PAYPAL50', ipW, 'kundin@example.test', qW.total), mb = await kasse('PAYPAL50', ipW, 'mitbewohner@example.test', qW.total);
  check(vk.status === 200 && mb.status === 200, 'danach Vorkasse derselben Kundin und ein Mitbewohner am selben Anschluss → 200 (die PayPal-Klicks zählten als eine Kasse)', [vk.json, mb.json]);
  const neueKundin = await ppKasse('PAYPAL50', ipW, 'dritte@example.test', qW.total), neueVk = await kasse('PAYPAL50', ipW, 'vierte@example.test', qW.total);
  check(neueKundin.status === 429 && neueVk.status === 429, 'jede weitere neue Kundin am selben Anschluss (PayPal wie Vorkasse) → 429 — die Bremse greift weiter', [neueKundin, neueVk]);
  const jung = await einziehen(klicks[4].json.id, ipW);
  const jungK = await ppCheckout('PAYPAL50', ipW, 'kundin@example.test', qW.total, klicks[4].json.id);
  check(jung.status === 200 && jungK.status === 200 && mitCode('PAYPAL50').filter((o) => o.payment === 'paypal').length === 1, 'die jüngste PayPal-Zahlung der Kundin lässt sich einziehen und wird zur Bestellung', [jung.json, jungK.json]);

  // Zwei Tabs derselben Kundin, nacheinander „Jetzt kaufen“ (max. 1): nur die jüngste Zahlung ist einziehbar
  const ipT = '203.0.113.51', qT = (await quote('TABS1', ipT)).json;
  const tab1 = await ppKasse('TABS1', ipT, 'carla@example.test', qT.total), tab2 = await ppKasse('TABS1', ipT, 'carla@example.test', qT.total);
  const e1 = await einziehen(tab1.json?.id, ipT), e2 = await einziehen(tab2.json?.id, ipT);
  const k1T = await ppCheckout('TABS1', ipT, 'carla@example.test', qT.total, tab1.json?.id), k2T = await ppCheckout('TABS1', ipT, 'carla@example.test', qT.total, tab2.json?.id);
  check(tab1.status === 200 && tab2.status === 200 && e1.status === 404 && e2.status === 200 && k1T.status === 400 && k2T.status === 200 && mitCode('TABS1').length === 1,
    'TABS1 (max. 1), zwei Tabs derselben Kundin: Tab 1 → Einzug 404 (nichts abgebucht), Tab 2 → bezahlt; genau eine Bestellung mit dem Gutschein', [tab1.status, tab2.status, e1.status, e2.status, k1T.json, k2T.json, mitCode('TABS1').length]);
  const tab3 = await ppKasse('TABS1', ipT, 'carla@example.test', qT.total);
  check(tab3.status === 400 && tab3.json?.code === 'gutschein', 'danach ein dritter Klick derselben Kundin → 400 „gutschein“ (vergeben)', tab3.json);
  // Eigene Zahlung schon eingezogen, die Kasse dazu läuft noch: zählt mit — ein zweiter Tab bekommt den Gutschein nicht noch einmal
  const ipG = '203.0.113.52', qG = (await quote('EINGEZOGEN1', ipG)).json;
  const g1 = await ppKasse('EINGEZOGEN1', ipG, 'dora@example.test', qG.total);
  const gCap = await einziehen(g1.json?.id, ipG);
  const g2 = await ppKasse('EINGEZOGEN1', ipG, 'dora@example.test', qG.total);
  const gK = await ppCheckout('EINGEZOGEN1', ipG, 'dora@example.test', qG.total, g1.json?.id);
  check(g1.status === 200 && gCap.status === 200 && g2.status === 400 && g2.json?.code === 'gutschein' && /bereits vergeben/.test(g2.json?.error || '') && gK.status === 200 && mitCode('EINGEZOGEN1').length === 1,
    'eigene PayPal-Zahlung schon eingezogen (Kasse läuft noch): zweiter Tab → 400 „gutschein“, die eingezogene wird zur Bestellung', [g1.status, gCap.status, g2.json, gK.json]);

  // Letzter Platz: zwei Kundinnen gleichzeitig (PayPal antwortet erst nach 400 ms) — die Reservierung entsteht vor der Antwort
  await starte({ paypal: true, ppEnv: { PP_CREATE_DELAY: '400' } });
  const qL = (await quote('LETZTER1', '203.0.113.60')).json;
  const [lA, lB] = await Promise.all([ppKasse('LETZTER1', '203.0.113.60', 'anna@example.test', qL.total), ppKasse('LETZTER1', '203.0.113.61', 'berta@example.test', qL.total)]);
  const lOk = [lA, lB].filter((x) => x.status === 200), lNein = [lA, lB].filter((x) => x.status === 400);
  check(lOk.length === 1 && lNein.length === 1 && lNein[0].json?.code === 'gutschein' && /bereits vergeben/.test(lNein[0].json?.error || ''),
    'LETZTER1 (max. 1), zwei Kassen gleichzeitig: nur eine bekommt den Platz, die andere 400 „gutschein“', [lA.status, lA.json, lB.status, lB.json]);
  // Anlage scheitert (Zugriffstoken bei PayPal) → vorläufige Reservierung gelöst, der Platz ist sofort wieder frei
  await starte({ paypal: true, ppEnv: { PP_MODUS: 'token' } });
  const qF = (await quote('FEHLER1', '203.0.113.70')).json;
  const fA = await ppKasse('FEHLER1', '203.0.113.70', 'fiona@example.test', qF.total);
  const fQ = (await quote('FEHLER1', '203.0.113.71', { email: 'gustav@example.test' })).json;
  check(fA.status === 500 && fQ.couponValid === true && fQ.coupon?.code === 'FEHLER1', 'PayPal-Anlage scheitert (Zugriffstoken) → Platz von FEHLER1 wieder frei', [fA.status, fA.json, fQ]);

  console.log('5) PayPal: nur dieselbe Kasse löst ihre ältere Zahlung');
  await starte({ neu: true, paypal: true });
  {
    // Vera zahlt per PayPal; ein fremder Anschluss kennt ihre E-Mail-Adresse und den Code — weder die bloße Anfrage (ungültig) noch eine
    // vollständige Kasse mit ihrer Adresse noch die ID ihrer Zahlung mit einer anderen Adresse löst ihre Zahlung; vom eigenen Anschluss
    // auch keine ungültige Anfrage
    const ipV = '192.0.2.201', ipX = '198.18.0.9', qV = (await quote('FREMD50', ipV)).json;
    const vera = await ppKasse('FREMD50', ipV, 'vera@example.test', qV.total);
    const nurMail = await req('POST', '/api/paypal/create', { customer: { email: 'vera@example.test' }, couponCode: 'FREMD50' }, von(ipX));
    const nurMailEigen = await req('POST', '/api/paypal/create', { customer: { email: 'vera@example.test' }, couponCode: 'FREMD50', ersetzt: vera.json?.id }, von(ipV));
    const fremdVoll = await ppKasse('FREMD50', ipX, 'vera@example.test', qV.total);
    const fremdId = await ppKasse('FREMD50', ipX, 'mallory@example.test', qV.total, { ersetzt: vera.json?.id });
    const veraCap = await einziehen(vera.json?.id, ipV);
    check(vera.status === 200 && nurMail.status === 400 && nurMailEigen.status === 400 && fremdVoll.status === 200 && fremdId.status === 200 && veraCap.status === 200 && veraCap.json?.ok === true,
      'fremder Anschluss mit Veras E-Mail-Adresse und Code (nur so, als vollständige Kasse, mit der ID ihrer Zahlung) und eine ungültige Anfrage lösen nichts — ihr Einzug → 200',
      [vera.status, nurMail.json, nurMailEigen.json, fremdVoll.status, fremdId.status, veraCap]);
    // Anschluss gewechselt (WLAN → Mobilfunk): die Kasse schickt die ID der ersetzten Zahlung mit (cart.js) → gelöst; die Zahlung des fremden
    // Anschlusses mit Veras Adresse bleibt
    const vera2 = await ppKasse('FREMD50', ipV, 'vera@example.test', qV.total);
    const vera3 = await ppKasse('FREMD50', '192.0.2.202', 'vera@example.test', qV.total, { ersetzt: vera2.json?.id });
    const v2Cap = await einziehen(vera2.json?.id, ipV), v3Cap = await einziehen(vera3.json?.id, '192.0.2.202'), fvCap = await einziehen(fremdVoll.json?.id, ipX);
    check(vera2.status === 200 && vera3.status === 200 && v2Cap.status === 404 && v3Cap.status === 200 && fvCap.status === 200,
      'anderer Anschluss mit der ersetzten ID (gleiche E-Mail) → ältere gelöst (Einzug 404), die neue 200; fremde Zahlungen bleiben', [v2Cap.status, v3Cap.status, fvCap.status]);

    // Bremse: erneute Klicks derselben Kassen zählen nur, solange ihre ältere Zahlung noch im Fenster (2 Stunden) liegt
    const ipU = '203.0.113.80', qU = (await quote('UHR50', ipU)).json;
    const u = async (n) => (await ppKasse('UHR50', ipU, `u${n}@example.test`, qU.total)).status;
    const vorher = [await u(1), await u(2), await u(3), await u(4), await u(1), await u(2), await u(3)];
    check(vorher.join() === '200,200,200,429,200,200,200', 'UHR50: 3 neue Kassen, die vierte → 429; erneute Klicks der drei (ältere Zahlung im Fenster) → 200, zählen nicht', vorher);
    await uhr(2 * 3600e3 + 60e3);
    const nachher = [await u(1), await u(2), await u(3), await u(4)];
    check(nachher.join() === '200,200,200,429', '2 Stunden später (Bremse und Reservierungen abgelaufen): erneute Klicks zählen wieder als neue Kassen — die vierte → 429', nachher);
    // Platz ohne neue Zählung höchstens 2 Stunden ab dem ersten Klick: der erneute Klick übernimmt den Zeitpunkt der ersetzten Zahlung
    const ipE = '203.0.113.81', qU1 = (await quote('UHR1', ipE)).json;
    const e1 = await ppKasse('UHR1', ipE, 'erna@example.test', qU1.total);
    await uhr(2 * 3600e3 + 60e3 + 110 * 60e3);
    const e2 = await ppKasse('UHR1', ipE, 'erna@example.test', qU1.total);
    const bVorher = (await quote('UHR1', '203.0.113.82', { email: 'berta@example.test' })).json;
    await uhr(2 * 3600e3 + 60e3 + 121 * 60e3);
    const bNachher = (await quote('UHR1', '203.0.113.82', { email: 'berta@example.test' })).json;
    check(e1.status === 200 && e2.status === 200 && /bereits vergeben/.test(bVorher.couponError || '') && bNachher.couponValid === true,
      'UHR1 (max. 1): erneuter Klick nach 110 Minuten → 200, der Platz bleibt nur bis 2 Stunden nach dem ersten Klick belegt (nach 121 Minuten frei)', [e1.status, e2.status, bVorher, bNachher]);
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
