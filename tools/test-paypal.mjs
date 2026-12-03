#!/usr/bin/env node
// formsam — Prüfung PayPal-Einzug (/api/paypal/create, /api/paypal/capture/<id>) gegen eine PayPal-Attrappe — ohne Netz.
//   node tools/test-paypal.mjs   → Exit 0 = alles in Ordnung, 1 = Abweichung
// Startet server.js mit eigenem DATA_DIR/ORDERS_DIR unter tmp-tests/test-paypal/ (freier Port, Mail aus) und lädt vorher
// (node --import) eine Attrappe, die fetch für *.paypal.com ersetzt: Token, Anlegen, Einzug, Nachfrage. Meldet sich die Attrappe
// nicht, bricht der Test vor der ersten Anfrage ab — es geht nie eine Anfrage an PayPal.
// Geprüft: PayPal aus → 400 ohne Aufruf; unbekannte/ungültige ID → 404 ohne Aufruf; gleichzeitige Einzüge derselben ID → ein
// Aufruf; schon eingezogen → 200 ohne Aufruf; Zugriffstoken wird wiederverwendet; jeder Aufruf mit Zeitlimit; Einzug ohne Antwort
// → nach dem Zeitlimit Nachfrage bei PayPal (COMPLETED → 200); Kasse mit eingezogener Zahlung legt die Bestellung an; mit Set-Rabatt
// (Admin → Startseite → Sets) bekommt PayPal genau den Gesamtbetrag nach Set-Rabatt (ohne Aufschlüsselung). Eine Zahlung gilt für genau
// eine Bestellung: verbrauchte und erstattete IDs bleiben nach 500 neueren Einzügen im Speicher, eine PayPal-ID einer vorhandenen
// Bestellung ohne Speicher-Eintrag wird ohne Nachfrage abgelehnt, eine bei PayPal erstattete (Order COMPLETED, Einzug REFUNDED) auch.
// Der Einzug bittet um die vollständige Antwort (Prefer: return=representation); kommt trotzdem eine kurze ohne Einzug (Order COMPLETED),
// fragt der Shop nach, statt „nichts abgebucht“ zu raten.
// Status des Einzugs (PP_CAP_STATUS der Attrappe): COMPLETED → bezahlt wie bisher; DECLINED/FAILED (Order trotzdem COMPLETED, z. B.
// Betrugsfilter) und INSTRUMENT_DECLINED → 502 „abgelehnt – nichts abgebucht“, nichts gespeichert, ID verbraucht, Gutschein-Platz frei;
// PENDING → Bestellung offen mit paypalAusstehend (Rechnung, Bestätigung, Danke-Ansicht ohne Überweisung, Druckzettel, Finanzen „offen“,
// Verlauf), „Zahlung eingegangen“ bucht sie; auch über die Nachfrage nach einem Einzug ohne Antwort.
// Unklarer Einzug (Gegenprüfung j14-int, Problem 3): PayPal zieht ein und antwortet 500 → Nachfrage → bezahlt; scheitert auch die
// Nachfrage (bzw. Zeitlimit + Nachfrage 503) → 502 code 'unklar' ohne „versuch es noch einmal“, Admin-Hinweis und Mail mit der
// PayPal-ID, derselbe Einzug noch einmal → 422 ORDER_ALREADY_CAPTURED → Nachfrage → bezahlt; anderer 4xx → 'fehler' ohne Nachfrage.
// Nach einem unklaren Einzug nie mehr „nichts abgebucht“ für diese ID: nach Ablauf der Preisgarantie (Uhr der Attrappe vorgestellt), bei
// 422/401 auf einen weiteren Versuch (Nachfrage, 'unklar'), nach einem Neustart (data/paypal-unklar.json; Reservierung bleibt fest).
// Kasse (cart.js paypalEinziehen in einer VM): bei 'unklar' bzw. ohne Antwort dieselbe ID noch einmal, „Zahlung prüfen“, nie eine
// neue Zahlung; eindeutige Ablehnungen geben die Kasse frei.
// Gegenprüfung j14-int5: Neustart mitten im Einzug (Lauf K, Vermerk „läuft“ in paypal-unklar.json) und Aufräumen mitten im Einzug
// (Lauf T) → nicht 404; unbekannte ID → Nachfrage bei PayPal (eingezogen → 200 und Checkout ohne Preisgarantie, sonst 404, gescheitert →
// unklar; Bremse nur für Fehlgriffe); Nachfrage im 10-Minuten-Aufräumen (PP_TAKT) mit und ohne Einzug (U9/U10); Admin „Bei PayPal
// prüfen“/„freigeben“; die Kasse merkt den offenen Einzug in sessionStorage (Neuladen) und gibt nach eigenem offenen Versuch nur mit
// Meldung des Servers frei.
// Gegenprüfung j14-int6: „Bei PayPal prüfen“, während PayPal noch bucht (Lauf RACE2, PP_MODUS=spaet) → „frueh“ statt „kein Einzug“ —
// erst 10 Minuten nach dem letzten Versuch frei, eingezogen gilt sofort; Kasse mit dem echten submitOrder: nach einem offenen Einzug
// dazugelegte Positionen bleiben im Warenkorb, die Danke-Ansicht sagt es.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, renameSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-paypal');
const LOG = path.join(DIR, 'paypal-aufrufe.log');
const STUB = path.join(DIR, 'paypal-attrappe.mjs');
const UHR = path.join(DIR, 'uhr.txt');
/** Datei für die Attrappe ersetzen — atomar: sie liest alle 20 ms und sähe sonst ab und zu eine gerade geleerte Datei (Uhr kurz
 * zurück auf 0, Takt doppelt: die 10-Minuten-Intervalle liefen zweimal) */
const ersetze = (f, v) => { writeFileSync(`${f}.tmp`, v); renameSync(`${f}.tmp`, f); };
/** Uhr des Servers (Attrappe) um ms vorstellen — absolut ab dem Start; die Attrappe liest die Datei alle 20 ms */
const uhr = async (ms) => { ersetze(UHR, String(ms)); await sleep(150); };
/** 10-Minuten-Intervalle des Servers einmal laufen lassen (Aufräumen, Nachfrage zu unklaren Einzügen) und kurz warten */
const TAKT = path.join(DIR, 'takt.txt');
let taktN = 0;
const tick = async () => { ersetze(TAKT, String(++taktN)); await sleep(400); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freierPort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
let pass = 0, fail = 0;
const check = (ok, l, d) => { if (ok) pass++; else fail++; console.log(`${ok ? '  ✓' : '❌'} ${l}${!ok && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 500)}` : ''}`); };
const aufrufe = () => (existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean) : []);

// Attrappe: ersetzt fetch für PayPal-Hosts (kein Netz), andere Ziele unverändert; je Aufruf eine Zeile in PP_LOG
const ATTRAPPE = `import { appendFileSync, readFileSync } from 'node:fs';
const echt = globalThis.fetch, LOG = process.env.PP_LOG, modus = process.env.PP_MODUS || '', haengt = modus === 'haengt';
// Uhr: PP_UHR (Datei mit Millisekunden) stellt Date.now() und new Date() im Server so weit vor — „3 Stunden später“ ohne zu warten
const EchtDate = Date, UHR = process.env.PP_UHR;
let vor = 0;
if (UHR) setInterval(() => { try { vor = Number(readFileSync(UHR, 'utf8')) || 0; } catch { /* noch keine Datei */ } }, 20).unref();
globalThis.Date = class extends EchtDate { constructor(...a) { if (a.length) super(...a); else super(EchtDate.now() + vor); } static now() { return EchtDate.now() + vor; } };
// Takt: PP_TAKT (Datei mit einer Zahl) — ändert sie sich, laufen die 10-Minuten-Intervalle des Servers einmal (Aufräumen, Nachfrage zu
// unklaren Einzügen), ohne 10 Minuten zu warten (die Uhr stellt PP_UHR)
const TAKT = process.env.PP_TAKT, zehnMin = [], echtInterval = globalThis.setInterval;
let takt = '0';
if (TAKT) {
  globalThis.setInterval = (f, ms, ...a) => { if (ms === 600000) zehnMin.push(f); return echtInterval(f, ms, ...a); };
  echtInterval(() => { let t = takt; try { t = readFileSync(TAKT, 'utf8'); } catch { /* noch keine Datei */ } if (t !== takt) { takt = t; for (const f of zehnMin) f(); } }, 20).unref();
}
// PP_MODUS=cap500: PayPal zieht ein und antwortet trotzdem 500; fehl500: 500 ohne Einzug; nichtfrei: 422 ORDER_NOT_APPROVED (nichts eingezogen);
// spaet: PayPal bucht erst PP_CAP_WARTE ms nach der Anfrage ab, die Anfrage läuft ins Zeitlimit — bis dahin zeigt die Nachfrage die
// Order APPROVED ohne Einzug, und ein weiterer Einzug bekommt 422 PREVIOUS_REQUEST_IN_PROGRESS (wie bei einer PayPal-Störung).
// PP_CAP_WARTE=ms: der Einzug antwortet so viel später (nach dem Einzug) — Zeit für einen Neustart bzw. ein Aufräumen mittendrin
// PP_GET_FEHLER=n: die ersten n Nachfragen (GET …/orders/<ID>) antworten 503
let getFehler = Number(process.env.PP_GET_FEHLER || 0);
// PP_WIEDER: Antworten auf den 2., 3. … Einzug derselben ID, vor allem anderen — „422:ISSUE“ bzw. „401“ (z. B. 422:PREVIOUS_REQUEST_IN_PROGRESS,401)
const wieder = String(process.env.PP_WIEDER || '').split(',').filter(Boolean), versuche = new Map();
// Status des Einzugs: COMPLETED (Standard), PENDING, DECLINED, FAILED (Order trotzdem COMPLETED) oder INSTRUMENT_DECLINED (422, kein Einzug).
// Antwort des Einzugs wie bei PayPal: vollständig nur mit „Prefer: return=representation“, sonst kurz (id, status, links — ohne
// purchase_units); PP_ANTWORT=minimal: immer kurz (darauf, dass PayPal den Kopf beachtet, verlässt sich der Shop nicht)
const kurz = process.env.PP_ANTWORT === 'minimal';
const capStatus = process.env.PP_CAP_STATUS || 'COMPLETED', capGrund = process.env.PP_CAP_GRUND || '';
const details = capGrund ? { status_details: { reason: capGrund } } : {};
const eingezogen = new Set(String(process.env.PP_EINGEZOGEN || '').split(',').filter(Boolean));
const erstattet = new Set(String(process.env.PP_ERSTATTET || '').split(',').filter(Boolean));
const angelegt = new Map();   // ID → angelegter Betrag (eingezogen wird genau der; vorgegebene IDs: PP_BETRAG)
const bucht = new Set();      // spaet: Einzüge, die PayPal gerade (noch) bucht
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!/^https:\\/\\/[^/]*paypal\\.com\\//.test(u)) return echt(url, opts);
  // Anlegen: Betrag und ob eine Aufschlüsselung (breakdown) mitkommt — sie müsste exakt aufgehen
  const anlage = /\\/v2\\/checkout\\/orders$/.test(u) ? JSON.parse(opts.body || '{}').purchase_units?.[0]?.amount : null;
  const prefer = String(opts.headers?.Prefer ?? opts.headers?.prefer ?? '');
  appendFileSync(LOG, (opts.method || 'GET') + ' ' + u.replace(/^https:\\/\\/[^/]+/, '') + ' signal=' + !!opts.signal + (anlage ? ' value=' + anlage.value + ' breakdown=' + !!anlage.breakdown : '')
    + (/\\/capture$/.test(u) ? ' prefer=' + prefer : '') + '\\n');
  if (/\\/v1\\/oauth2\\/token$/.test(u)) return json(200, { access_token: 'TOKEN-' + Date.now(), expires_in: 32400 });
  if (/\\/v2\\/checkout\\/orders$/.test(u)) {
    const id = 'PPTEST' + Math.random().toString(36).slice(2, 10).toUpperCase();
    angelegt.set(id, anlage?.value);
    return json(201, { id, status: 'CREATED' });
  }
  let m = u.match(/\\/v2\\/checkout\\/orders\\/([A-Z0-9]+)\\/capture$/);
  if (m) {
    const n = (versuche.get(m[1]) || 0) + 1, w = n > 1 ? wieder[n - 2] : null;
    versuche.set(m[1], n);
    if (w) { const [st, issue] = w.split(':'); return json(Number(st), issue ? { name: 'UNPROCESSABLE_ENTITY', details: [{ issue }] } : { error: 'invalid_token' }); }
    if (haengt) await new Promise((_, nein) => opts.signal?.addEventListener('abort', () => nein(new Error('Zeitlimit'))));
    if (eingezogen.has(m[1])) return json(422, { details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] });
    if (bucht.has(m[1])) return json(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'PREVIOUS_REQUEST_IN_PROGRESS' }] });
    if (modus === 'spaet') {
      bucht.add(m[1]);
      setTimeout(() => { eingezogen.add(m[1]); bucht.delete(m[1]); }, Number(process.env.PP_CAP_WARTE || 0));
      await new Promise((_, nein) => opts.signal?.addEventListener('abort', () => nein(new Error('Zeitlimit'))));
    }
    if (modus === 'nichtfrei') return json(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_NOT_APPROVED' }] });
    if (modus === 'inarbeit') return json(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'PREVIOUS_REQUEST_IN_PROGRESS' }] });
    if (modus === 'fehl500') return json(500, { name: 'INTERNAL_SERVER_ERROR', message: 'An internal server error has occurred.' });
    if (modus === 'cap500') { eingezogen.add(m[1]); await new Promise((r) => setTimeout(r, Number(process.env.PP_CAP_WARTE || 0))); return json(500, { name: 'INTERNAL_SERVER_ERROR', message: 'An internal server error has occurred.' }); }
    if (capStatus === 'INSTRUMENT_DECLINED') return json(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'INSTRUMENT_DECLINED' }] });
    eingezogen.add(m[1]);
    await new Promise((r) => setTimeout(r, 300 + Number(process.env.PP_CAP_WARTE || 0)));
    if (kurz || !/return=representation/.test(prefer)) return json(201, { id: m[1], status: 'COMPLETED', links: [{ rel: 'self', href: u.replace(/\\/capture$/, '') }] });
    return json(201, { id: m[1], status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ id: 'CAP' + m[1], status: capStatus, ...details, amount: { value: angelegt.get(m[1]) || process.env.PP_BETRAG, currency_code: 'EUR' } }] } }] });
  }
  m = u.match(/\\/v2\\/checkout\\/orders\\/([A-Z0-9]+)$/);
  // Nachfrage: eine erstattete Zahlung bleibt als Order COMPLETED, nur der Einzug steht auf REFUNDED (wie bei PayPal, Orders v2); nicht
  // eingezogen: Order APPROVED ohne Einzug (PayPal-IDs aus PP_UNBEKANNT: 404 — PayPal kennt sie nicht)
  const betragJ = { value: (m && angelegt.get(m[1])) || process.env.PP_BETRAG, currency_code: 'EUR' };
  if (m && getFehler > 0) { getFehler--; return json(503, { name: 'SERVICE_UNAVAILABLE' }); }
  if (m && String(process.env.PP_UNBEKANNT || '').split(',').includes(m[1])) return json(404, { name: 'RESOURCE_NOT_FOUND' });
  if (m && !eingezogen.has(m[1]) && !haengt) return json(200, { id: m[1], status: 'APPROVED', purchase_units: [{ amount: betragJ }] });
  if (m) return json(200, { id: m[1], status: 'COMPLETED', purchase_units: [{ amount: betragJ, payments: { captures: [{ id: 'CAP' + m[1], status: erstattet.has(m[1]) ? 'REFUNDED' : capStatus, ...details, amount: betragJ }],
    ...(erstattet.has(m[1]) ? { refunds: [{ id: 'REF' + m[1], status: 'COMPLETED', amount: betragJ }] } : {}) } }] });
  return json(404, {});
};
console.log('PAYPAL-ATTRAPPE AKTIV');
`;
const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3, text: '', textSize: 7,
  textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein' };
const KUNDE = { name: 'Paula PayPal', email: 'paula@example.invalid', street: 'Teststraße 1', zip: '12345', city: 'Teststadt', note: '' };
const items = [{ product: 'vase', qty: 1, saucer: false, config: VASE, color: VASE.color, colorName: 'Elfenbein', code: null }];

let srv = null;
// behalten: Neustart mit denselben Daten (Einstellungen, Bestellungen, data/*.json; die Attrappe beginnt neu — PP_EINGEZOGEN)
async function starte({ modus = 'ok', paypal = true, betrag = '29.80', eingezogen = [], erstattet = [], vorher = null, capStatus = 'COMPLETED', capGrund = '', coupons = undefined, antwort = '', getFehler = 0, shopMail = '', wieder = '', behalten = false, capWarte = 0, unbekannt = [] } = {}) {
  if (srv) { const weg = new Promise((r) => srv.once('exit', r)); srv.kill('SIGTERM'); await weg; }
  if (!behalten) {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(path.join(DIR, 'data'), { recursive: true }); mkdirSync(path.join(DIR, 'orders'), { recursive: true });
    writeFileSync(STUB, ATTRAPPE);
    writeFileSync(LOG, ''); writeFileSync(UHR, '0'); writeFileSync(TAKT, '0');
    writeFileSync(path.join(DIR, 'data', 'settings.json'), JSON.stringify({ adminKey: 'test-paypal-admin', mail: { enabled: false }, ...(coupons ? { coupons, empfehlung: { aktiv: false } } : {}),
      company: { iban: 'DE89 3704 0044 0532 0130 00', owner: 'Paula Probe', bic: 'COBADEFFXXX', bank: 'Probebank', ...(shopMail ? { email: shopMail } : {}) },
      paypal: { enabled: paypal, sandbox: true, clientId: 'ATTRAPPE-CLIENT', secret: 'ATTRAPPE-SECRET' } }));
  }
  if (vorher) vorher(path.join(DIR, 'data'), path.join(DIR, 'orders'));
  const port = await freierPort();
  let out = '';
  srv = spawn(process.execPath, ['--import', STUB, 'server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: path.join(DIR, 'data'), ORDERS_DIR: path.join(DIR, 'orders'), PP_LOG: LOG, PP_MODUS: modus, PP_BETRAG: betrag, PP_EINGEZOGEN: eingezogen.join(','), PP_ERSTATTET: erstattet.join(','), PP_CAP_STATUS: capStatus, PP_CAP_GRUND: capGrund, PP_ANTWORT: antwort, PP_GET_FEHLER: String(getFehler), PP_WIEDER: wieder, PP_UHR: UHR, PP_TAKT: TAKT, PP_CAP_WARTE: String(capWarte), PP_UNBEKANNT: unbekannt.join(','), PAYPAL_TIMEOUT_MS: '2000' } });
  srv.stdout.on('data', (d) => { out += d; }); srv.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 100 && !/PAYPAL-ATTRAPPE AKTIV/.test(out); i++) await sleep(50);
  if (!/PAYPAL-ATTRAPPE AKTIV/.test(out)) { srv.kill('SIGKILL'); throw new Error('PayPal-Attrappe nicht geladen – Abbruch vor der ersten Anfrage'); }
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/api/pricing`)).ok) break; } catch { /* startet noch */ } await sleep(100); }
  const req = async (method, pfad, body, headers = {}) => {
    const bin = Buffer.isBuffer(body);
    const r = await fetch(base + pfad, { method, headers: { ...(body ? { 'content-type': bin ? 'application/octet-stream' : 'application/json' } : {}), ...headers }, body: bin ? body : body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
    return { status: r.status, json, text };
  };
  return { req, log: () => out };
}
async function anlegen(s, { kunde = KUNDE, code = null } = {}) {
  const q = await s.req('POST', '/api/quote', { items, couponCode: code });
  return s.req('POST', '/api/paypal/create', { customer: kunde, items, payment: 'paypal', paypalOrderId: null, couponCode: code, beschaffenheit: true, mitSchluessel: true, expectedTotal: q.json?.total });
}
const stl = () => { const b = Buffer.alloc(134); b.writeUInt32LE(1, 80); return b; };
const ADMIN = { 'x-admin-key': 'test-paypal-admin' };
const EINER = [{ code: 'EINER', type: 'fixed', value: 5, minOrder: 0, active: true, mitAktion: true, maxEinloesungen: 1 }];
const lies = (...teile) => JSON.parse(readFileSync(path.join(DIR, ...teile), 'utf8'));
const capsDatei = () => (existsSync(path.join(DIR, 'data', 'paypal-captures.json')) ? lies('data', 'paypal-captures.json') : {});

try {
  let s = await starte({ paypal: false });
  let r = await s.req('POST', '/api/paypal/capture/ABCDEFGHIJ123456');
  check(r.status === 400 && aufrufe().length === 0, 'PayPal aus: Einzug → 400 ohne Aufruf bei PayPal', [r.status, aufrufe()]);

  const betrag = (await (await starte()).req('POST', '/api/quote', { items })).json?.total;
  s = await starte({ betrag: Number(betrag).toFixed(2) });
  r = await s.req('POST', '/api/paypal/capture/ABCDEFGHIJ123456');
  check(r.status === 404 && /nichts abgebucht/.test(r.json?.error || '') && aufrufe().some((l) => l.startsWith('GET /v2/checkout/orders/ABCDEFGHIJ123456 ')) && !aufrufe().some((l) => /\/capture /.test(l)),
    'unbekannte ID → erst Nachfrage bei PayPal (Order ohne Einzug), dann 404 „nichts abgebucht“ — nie ein Einzug', [r.status, r.json, aufrufe()]);
  const vorKurz = aufrufe().length;
  r = await s.req('POST', '/api/paypal/capture/kurz');
  check(r.status === 404 && aufrufe().length === vorKurz, 'ungültige ID → 404 ohne Aufruf', r.status);
  const c1 = await anlegen(s);
  check(c1.status === 200 && /^PPTEST/.test(c1.json?.id || ''), '/api/paypal/create legt die Zahlung an', c1.json);
  const id = c1.json?.id;
  const par = await Promise.all([1, 2, 3].map(() => s.req('POST', `/api/paypal/capture/${id}`)));
  const cap = aufrufe().filter((l) => /\/capture /.test(l));
  check(par.every((x) => x.status === 200) && cap.length === 1, '3 gleichzeitige Einzüge derselben ID → alle 200, ein Aufruf bei PayPal', { st: par.map((x) => x.status), cap });
  check(par.every((x) => JSON.stringify(x.json) === '{"ok":true}') && capsDatei()[id]?.status === 'COMPLETED' && capsDatei()[id]?.amount === Number(betrag).toFixed(2),
    'Einzug COMPLETED: Antwort { ok: true } wie bisher, gespeichert mit Status des Einzugs', { j: par.map((x) => x.json), c: capsDatei()[id] });
  check(cap.every((l) => / prefer=return=representation$/.test(l)) && !aufrufe().some((l) => l.startsWith(`GET /v2/checkout/orders/${id} `)),
    'Einzug mit „Prefer: return=representation“ (PayPal antwortet sonst ohne Einzug) — vollständige Antwort, keine Nachfrage nötig', aufrufe());
  const vorher = aufrufe().length;
  r = await s.req('POST', `/api/paypal/capture/${id}`);
  check(r.status === 200 && aufrufe().length === vorher, 'schon eingezogen → 200 ohne neuen Aufruf', aufrufe().slice(vorher));
  const c2 = await anlegen(s);
  await s.req('POST', `/api/paypal/capture/${c2.json?.id}`);
  check(aufrufe().filter((l) => /oauth2\/token/.test(l)).length === 1, 'Zugriffstoken wiederverwendet (ein Abruf für 2 Anlagen und 2 Einzüge)', aufrufe());
  check(aufrufe().length > 0 && aufrufe().every((l) => /signal=true/.test(l)), 'jeder PayPal-Aufruf mit Zeitlimit', aufrufe());
  const q = await s.req('POST', '/api/quote', { items });
  const co = await s.req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'paypal', paypalOrderId: id, couponCode: null, beschaffenheit: true, mitSchluessel: true, expectedTotal: q.json?.total });
  check(co.status === 200 && !!co.json?.orderId, 'Kasse mit eingezogener Zahlung legt die Bestellung an', co.json);
  const oBez = co.json?.orderId ? lies('orders', co.json.orderId, 'order.json') : {};
  check(oBez.payment === 'paypal' && oBez.paymentStatus === 'bezahlt' && oBez.paidAt === capsDatei()[id]?.capturedAt && oBez.paypalOrderId === id && !('paypalAusstehend' in oBez),
    'Einzug COMPLETED: Bestellung bezahlt (paidAt = Einzug), ohne paypalAusstehend — wie bisher', oBez);
  // Set mit 10 % Set-Rabatt aus drei Galerie-Entwürfen: PayPal bekommt den Gesamtbetrag nach Set-Rabatt, ohne Aufschlüsselung
  const gal = (await s.req('GET', '/api/galerie?sort=beliebt&anzahl=3')).json?.eintraege || [];
  const setR = await s.req('POST', '/api/admin/settings', { startseite: { sets: [{ id: 'trio0001', name: 'Trio', beschreibung: '', label: '', eintraege: gal.map((e) => e.id), aktiv: true, preis: { art: 'prozent', wert: 10 } }] } }, { 'x-admin-key': 'test-paypal-admin' });
  const setItems = gal.map((e) => ({ product: 'vase', qty: 1, saucer: false, config: e.config, color: e.config.color, colorName: e.config.color, code: e.code, galerieId: e.id }));
  const qs = (await s.req('POST', '/api/quote', { items: setItems })).json;
  const vorSet = aufrufe().length;
  const cs = await s.req('POST', '/api/paypal/create', { customer: KUNDE, items: setItems, payment: 'paypal', paypalOrderId: null, couponCode: null, beschaffenheit: true, mitSchluessel: true, expectedTotal: qs?.total });
  const anl = aufrufe().slice(vorSet).find((l) => /^POST \/v2\/checkout\/orders /.test(l)) || '';
  check(setR.status === 200 && gal.length === 3 && qs?.setRabatt > 0 && cs.status === 200 && anl.includes(` value=${qs.total.toFixed(2)} breakdown=false`)
    && Math.abs(qs.subtotal - qs.setRabatt + qs.shipping - qs.total) < 0.005, `Set-Rabatt: PayPal bekommt ${qs?.total} (Zwischensumme − Set-Rabatt + Versand, ohne Aufschlüsselung)`, { anl, qs, cs: cs.json });

  // Eine Zahlung, eine Bestellung — auch nach 500 neueren Einzügen und nach einer Erstattung (kein Bezahl-Umweg mit alten IDs)
  const ALT = 'PPALTERSTATTET01', VERBRAUCHT = 'PPALTVERBRAUCHT1', OHNE = 'PPALTOHNESPEICH1', ERST = 'PPALTREFUND00001';
  const b2 = Number(betrag).toFixed(2), capAt = new Date(Date.now() - 864e5).toISOString();
  s = await starte({ betrag: b2, eingezogen: [ALT, VERBRAUCHT, OHNE, ERST], erstattet: [ALT, ERST], vorher: (data, orders) => {
    const caps = { [ALT]: { amount: b2, currency: 'EUR', capturedAt: capAt, usedBy: null, erstattet: { at: capAt, refundId: 'R1', status: 'COMPLETED', grund: 'Test' } },
      [VERBRAUCHT]: { amount: b2, currency: 'EUR', capturedAt: capAt, usedBy: 'FS-261101-AAAAAA' } };
    for (let i = 0; i < 500; i++) caps[`PPNEU${String(i).padStart(8, '0')}`] = { amount: b2, currency: 'EUR', capturedAt: capAt, usedBy: `FS-261102-${(0xA00000 + i).toString(16).toUpperCase()}` };
    for (let i = 0; i < 520; i++) caps[`PPOFFEN${String(i).padStart(8, '0')}`] = { amount: b2, currency: 'EUR', capturedAt: capAt, usedBy: null };
    writeFileSync(path.join(data, 'paypal-captures.json'), JSON.stringify(caps));
    // Bestellung mit PayPal-ID, deren Speicher-Eintrag fehlt (vor dem Update gekürzt)
    mkdirSync(path.join(orders, 'FS-261101-BBBBBB'), { recursive: true });
    writeFileSync(path.join(orders, 'FS-261101-BBBBBB', 'order.json'), JSON.stringify({ orderId: 'FS-261101-BBBBBB', createdAt: capAt, completedAt: capAt, status: 'neu', payment: 'paypal',
      paymentStatus: 'bezahlt', paypalOrderId: OHNE, customer: KUNDE, lines: [], subtotal: Number(b2), shipping: 0, total: Number(b2), history: [] }));
  } });
  const neu = await anlegen(s);
  await s.req('POST', `/api/paypal/capture/${neu.json?.id}`);
  const capsNach = JSON.parse(readFileSync(path.join(DIR, 'data', 'paypal-captures.json'), 'utf8'));
  const ids = Object.keys(capsNach);
  check(capsNach[ALT]?.erstattet && capsNach[VERBRAUCHT]?.usedBy && ids.filter((k) => k.startsWith('PPNEU')).length === 500
    && ids.filter((k) => !capsNach[k].usedBy && !capsNach[k].erstattet).length === 500 && !capsNach.PPOFFEN00000000 && !!capsNach[neu.json?.id],
  'Kürzen des Speichers: verbrauchte und erstattete Zahlungen bleiben, nur Einzüge ohne Bestellung höchstens 500 (älteste zuerst)', { n: ids.length });
  const kasse = (id) => s.req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'paypal', paypalOrderId: id, couponCode: null, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: Number(b2) });
  const vorAlt = aufrufe().length;
  const kAlt = await kasse(ALT), kVerbr = await kasse(VERBRAUCHT), kOhne = await kasse(OHNE);
  check(kAlt.status === 400 && /bereits erstattet/.test(kAlt.json?.error || '') && kVerbr.status === 400 && /bereits einer Bestellung zugeordnet/.test(kVerbr.json?.error || '')
    && kOhne.status === 400 && /bereits einer Bestellung zugeordnet/.test(kOhne.json?.error || '') && !aufrufe().slice(vorAlt).some((l) => /orders\/PPALT/.test(l)),
  'alte IDs nach 500 neueren Einzügen: erstattet → 400, verbraucht → 400, an einer Bestellung ohne Speicher-Eintrag → 400 (ohne Nachfrage bei PayPal)', [kAlt.json, kVerbr.json, kOhne.json, aufrufe().slice(vorAlt)]);
  const kErst = await kasse(ERST);
  check(kErst.status === 400 && /Zahlung nicht bestätigt/.test(kErst.json?.error || '') && aufrufe().some((l) => l.startsWith(`GET /v2/checkout/orders/${ERST} `))
    && !JSON.parse(readFileSync(path.join(DIR, 'data', 'paypal-captures.json'), 'utf8'))[ERST],
  'bei PayPal erstattete Zahlung ohne Speicher-Eintrag (Order COMPLETED, Einzug REFUNDED) → 400, nicht als bezahlt angenommen', kErst.json);
  check(readdirSync(path.join(DIR, 'orders')).join() === 'FS-261101-BBBBBB', 'keine neue Bestellung aus alten Zahlungen', readdirSync(path.join(DIR, 'orders')));

  s = await starte({ modus: 'haengt', betrag: Number(betrag).toFixed(2) });
  const c3 = await anlegen(s);
  const t0 = Date.now();
  r = await s.req('POST', `/api/paypal/capture/${c3.json?.id}`);
  const ms = Date.now() - t0;
  check(r.status === 200 && ms >= 1900 && ms < 10000 && aufrufe().some((l) => /^GET \/v2\/checkout\/orders\/PPTEST/.test(l)) && /Einzug .* ohne Antwort/.test(s.log()),
    'Einzug ohne Antwort: nach dem Zeitlimit Nachfrage bei PayPal (COMPLETED → 200), Meldung im Protokoll', { st: r.status, ms, a: aufrufe() });

  // Einzug abgelehnt (Betrugsfilter): Order COMPLETED, Einzug DECLINED — nie bezahlt, nichts gespeichert; der Platz eines Gutscheins
  // mit Höchstzahl, den die Zahlung reserviert hatte, ist danach wieder frei
  const ANNA = { ...KUNDE, name: 'Anna Abgelehnt', email: 'anna@example.invalid' }, BERTA = { ...KUNDE, name: 'Berta Bestellt', email: 'berta@example.invalid' };
  s = await starte({ betrag: Number(betrag).toFixed(2), capStatus: 'DECLINED', capGrund: 'DECLINED_BY_RISK_FRAUD_FILTERS', coupons: EINER });
  const qE = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
  const dA = await anlegen(s, { kunde: ANNA, code: 'EINER' });
  const qB = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: BERTA.email })).json;
  check(qE?.coupon?.code === 'EINER' && dA.status === 200 && /bereits vergeben/.test(qB?.couponError || ''), 'EINER (max. 1): die laufende PayPal-Zahlung von Anna hält den Platz', { qE, dA: dA.json, qB });
  const vorD = aufrufe().length;
  const dCap = await s.req('POST', `/api/paypal/capture/${dA.json?.id}`);
  check(dCap.status === 502 && dCap.json?.code === 'abgelehnt' && /^PayPal hat die Zahlung abgelehnt – es wurde nichts abgebucht/.test(dCap.json?.error || '') && !capsDatei()[dA.json?.id]
    && /⛔ PayPal \S+: Einzug DECLINED \(DECLINED_BY_RISK_FRAUD_FILTERS\)/.test(s.log()),
  'Einzug DECLINED bei Order COMPLETED (Betrugsfilter) → 502 „PayPal hat die Zahlung abgelehnt – es wurde nichts abgebucht“, nichts in paypal-captures.json, Protokoll', { st: dCap.status, j: dCap.json, c: capsDatei() });
  const dNochmal = await s.req('POST', `/api/paypal/capture/${dA.json?.id}`);
  check(dNochmal.status === 404 && /nichts abgebucht/.test(dNochmal.json?.error || '') && aufrufe().slice(vorD).filter((l) => /\/capture /.test(l)).length === 1,
    'die abgelehnte Zahlung ist verbraucht: erneuter Einzug → 404 ohne Aufruf bei PayPal', [dNochmal, aufrufe().slice(vorD)]);
  const dKasse = await s.req('POST', '/api/checkout', { customer: ANNA, items, payment: 'paypal', paypalOrderId: dA.json?.id, couponCode: 'EINER', beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: qE?.total });
  check(dKasse.status === 400 && /Zahlung nicht bestätigt/.test(dKasse.json?.error || '') && readdirSync(path.join(DIR, 'orders')).length === 0 && !capsDatei()[dA.json?.id],
    'Kasse mit der abgelehnten Zahlung (Nachfrage: Einzug DECLINED) → 400, keine Bestellung, nichts gespeichert', dKasse.json);
  const qB2 = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: BERTA.email })).json;
  check(qB2?.couponValid === true && qB2?.coupon?.code === 'EINER', 'nach der Ablehnung ist der Platz von EINER wieder frei (Reservierung gelöst)', qB2);
  for (const st of ['FAILED', 'INSTRUMENT_DECLINED']) {
    s = await starte({ betrag: Number(betrag).toFixed(2), capStatus: st });
    const a = await anlegen(s);
    const c = await s.req('POST', `/api/paypal/capture/${a.json?.id}`), c2 = await s.req('POST', `/api/paypal/capture/${a.json?.id}`);
    check(c.status === 502 && c.json?.code === 'abgelehnt' && /nichts abgebucht/.test(c.json?.error || '') && !capsDatei()[a.json?.id] && c2.status === 404,
      `Einzug ${st === 'FAILED' ? 'FAILED' : 'abgelehnt (422 INSTRUMENT_DECLINED)'} → 502 „abgelehnt“, nichts gespeichert, danach 404`, [c.status, c.json, c2.status]);
  }

  // Einzug PENDING (PayPal prüft noch): Bestellung entsteht, bleibt aber unbezahlt — keine Überweisungsaufforderung, kein Druck, kein Umsatz
  s = await starte({ betrag: Number(betrag).toFixed(2), capStatus: 'PENDING', capGrund: 'PENDING_REVIEW', coupons: EINER });
  const qP = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
  const pA = await anlegen(s, { code: 'EINER' });
  const pCap = await s.req('POST', `/api/paypal/capture/${pA.json?.id}`), pCap2 = await s.req('POST', `/api/paypal/capture/${pA.json?.id}`);
  const pc = capsDatei()[pA.json?.id];
  check(pCap.status === 200 && pCap.json?.ausstehend === true && pCap2.status === 200 && pCap2.json?.ausstehend === true && pc?.status === 'PENDING' && pc.grund === 'PENDING_REVIEW' && pc.amount === qP?.total?.toFixed(2),
    'Einzug PENDING → 200 { ausstehend: true } (auch beim zweiten Aufruf), gespeichert mit Status und Grund', { pCap: pCap.json, pCap2: pCap2.json, pc });
  const pK = await s.req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'paypal', paypalOrderId: pA.json?.id, couponCode: 'EINER', beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: qP?.total });
  const pId = pK.json?.orderId, pKey = { 'x-order-key': pK.json?.accessKey };
  let pO = pId ? lies('orders', pId, 'order.json') : {};
  check(pK.status === 200 && pO.payment === 'paypal' && pO.paymentStatus === 'offen' && pO.paidAt === null && pO.paypalOrderId === pA.json?.id && pO.paypalAusstehend?.grund === 'PENDING_REVIEW'
    && pO.paypalAusstehend.seit === pc?.capturedAt && pO.coupon?.code === 'EINER',
  'Kasse mit PENDING-Einzug: Bestellung angelegt, Zahlung „offen“ mit paypalAusstehend { grund, seit }, Gutschein übernommen', pO);
  const pUp = await s.req('PUT', `/api/order/${pId}/stl/0`, stl(), pKey);
  const pFertig = await s.req('POST', `/api/order/${pId}/complete`, {}, pKey);
  check(pUp.status === 200 && pFertig.status === 200 && pFertig.json?.paypalPruefung === true && !pFertig.json?.bank && !!pFertig.json?.invoiceNo,
    'Abschluss (Gutschein mit Höchstzahl nicht abgebrochen): Rechnung, Danke-Ansicht mit paypalPruefung und ohne Bankverbindung', pFertig.json);
  const reP = readFileSync(path.join(DIR, 'orders', pId, 'rechnung.html'), 'utf8');
  check(/PayPal prüft deine Zahlung noch/.test(reP) && /Eine Überweisung ist nicht nötig/.test(reP) && !/Bitte überweise/.test(reP) && !/DE89|3704|Bezahlt per PayPal/.test(reP),
    'Rechnung: „PayPal prüft deine Zahlung noch“, keine Überweisungsaufforderung, keine IBAN, nicht „bezahlt“', reP.match(/PayPal[^<]{0,160}/g));
  const pMail = (await s.req('POST', '/api/admin/mail-preview', { orderId: pId, kind: 'bestaetigung' }, ADMIN)).json;
  check(/PayPal prüft deine Zahlung noch – sobald sie bestätigt ist, lege ich los/.test(pMail?.text || '') && /sobald PayPal deine Zahlung bestätigt hat/.test(pMail?.text || '')
    && /nichts überweisen/.test(pMail?.text || '') && !/Bitte überweise|IBAN|DE89|Verwendungszweck|bezahlt via PayPal/i.test(`${pMail?.text}${pMail?.html}`),
  'Bestellbestätigung: „PayPal prüft deine Zahlung noch – sobald sie bestätigt ist, lege ich los“, keine IBAN, kein „bezahlt“', pMail?.text?.match(/ZAHLUNG[\s\S]{0,240}/)?.[0]);
  const pAdmin = (await s.req('GET', '/api/admin/data', null, ADMIN)).json?.orders?.find((o) => o.orderId === pId);
  check(pAdmin?.paypalAusstehend?.grund === 'PENDING_REVIEW' && pAdmin.history?.some((h) => /PayPal prüft die Zahlung noch – erst drucken/.test(h.note || '')),
    'Admin: Bestellung mit paypalAusstehend, Eintrag im Verlauf „PayPal prüft die Zahlung noch – erst drucken …“', pAdmin?.history);
  const pZettel = await s.req('GET', `/admin/druckzettel/${pId}`, null, ADMIN);
  check(pZettel.status === 200 && /OFFEN – PayPal prüft noch, nicht drucken/.test(pZettel.text), 'Druckzettel: „OFFEN – PayPal prüft noch, nicht drucken“', pZettel.status);
  let pFin = (await s.req('GET', '/api/admin/finanzen', null, ADMIN)).json;
  check(pFin?.offen?.some((o) => o.orderId === pId && o.zahlart === 'paypal') && !pFin.zeilen.some((z) => z.orderId === pId), 'Finanzen: zählt nicht zum Umsatz, steht unter „Offen“ (PayPal)', { offen: pFin?.offen, n: pFin?.zeilen?.length });
  const qB3 = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: BERTA.email })).json;
  check(/bereits vergeben/.test(qB3?.couponError || ''), 'EINER ist mit der PayPal-Zahlung in Prüfung fest eingelöst (andere Kundin: vergeben)', qB3);
  const erinnern = await s.req('POST', '/api/admin/mail-preview', { orderId: pId, kind: 'zahlungserinnerung' }, ADMIN);
  check(erinnern.status === 400, 'keine Zahlungserinnerung (mit Bankverbindung) für eine PayPal-Zahlung in Prüfung', erinnern.json);
  const pBez = await s.req('POST', '/api/admin/order-update', { orderId: pId, paymentStatus: 'bezahlt', status: 'bezahlt' }, ADMIN);
  pO = lies('orders', pId, 'order.json');
  const pMail2 = (await s.req('POST', '/api/admin/mail-preview', { orderId: pId, kind: 'status', status: 'bezahlt' }, ADMIN)).json;
  pFin = (await s.req('GET', '/api/admin/finanzen', null, ADMIN)).json;
  check(pBez.status === 200 && pO.paymentStatus === 'bezahlt' && pO.status === 'bezahlt' && !!pO.paidAt && /PayPal hat deine Zahlung für die Bestellung/.test(pMail2?.text || '') && !/überweis/i.test(pMail2?.text || '')
    && pFin?.zeilen?.some((z) => z.orderId === pId) && !pFin.offen.some((o) => o.orderId === pId),
  '„Zahlung eingegangen“: bezahlt, Status-Mail „PayPal hat deine Zahlung … bestätigt“ (ohne Überweisung), zählt jetzt zum Umsatz', { st: pBez.status, o: [pO.paymentStatus, pO.status, pO.paidAt], m: pMail2?.text?.slice(0, 300) });

  // Kurze Antwort (Order COMPLETED ohne purchase_units, obwohl der Shop die vollständige erbittet): nie „abgelehnt – nichts abgebucht“
  // raten — Nachfrage bei PayPal entscheidet (COMPLETED → bezahlt; DECLINED → abgelehnt)
  s = await starte({ antwort: 'minimal', betrag: Number(betrag).toFixed(2) });
  const kA = await anlegen(s);
  const kCap = await s.req('POST', `/api/paypal/capture/${kA.json?.id}`), kCap2 = await s.req('POST', `/api/paypal/capture/${kA.json?.id}`);
  const kK = await s.req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'paypal', paypalOrderId: kA.json?.id, couponCode: null, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: Number(betrag) });
  const kO = kK.json?.orderId ? lies('orders', kK.json.orderId, 'order.json') : {};
  check(kCap.status === 200 && JSON.stringify(kCap.json) === '{"ok":true}' && kCap2.status === 200 && capsDatei()[kA.json?.id]?.status === 'COMPLETED' && capsDatei()[kA.json?.id]?.amount === Number(betrag).toFixed(2)
    && aufrufe().some((l) => l.startsWith(`GET /v2/checkout/orders/${kA.json?.id} `)) && /Order COMPLETED ohne Einzug in der Antwort – frage den Stand nach/.test(s.log())
    && kK.status === 200 && kO.paymentStatus === 'bezahlt' && kO.paypalOrderId === kA.json?.id,
  'Einzug: Order COMPLETED, Antwort ohne Einzug → Nachfrage bei PayPal, Einzug COMPLETED → 200, gespeichert, Bestellung bezahlt', { kCap: [kCap.status, kCap.json], kCap2: kCap2.status, c: capsDatei()[kA.json?.id], a: aufrufe(), kK: kK.json });
  s = await starte({ antwort: 'minimal', betrag: Number(betrag).toFixed(2), capStatus: 'DECLINED', capGrund: 'DECLINED_BY_RISK_FRAUD_FILTERS' });
  const kD = await anlegen(s);
  const kDCap = await s.req('POST', `/api/paypal/capture/${kD.json?.id}`);
  check(kDCap.status === 502 && kDCap.json?.code === 'abgelehnt' && !capsDatei()[kD.json?.id] && aufrufe().some((l) => l.startsWith(`GET /v2/checkout/orders/${kD.json?.id} `)),
    '… und ist der Einzug laut Nachfrage DECLINED → 502 „abgelehnt“, nichts gespeichert', { st: kDCap.status, j: kDCap.json, a: aufrufe() });

  // Einzug ohne Antwort, Nachfrage zeigt PENDING → 200 ausstehend (dieselbe Regel wie beim direkten Einzug)
  s = await starte({ modus: 'haengt', betrag: Number(betrag).toFixed(2), capStatus: 'PENDING', capGrund: 'ECHECK' });
  const hP = await anlegen(s);
  r = await s.req('POST', `/api/paypal/capture/${hP.json?.id}`);
  check(r.status === 200 && r.json?.ausstehend === true && capsDatei()[hP.json?.id]?.status === 'PENDING' && capsDatei()[hP.json?.id]?.grund === 'ECHECK',
    'Einzug ohne Antwort, Nachfrage: Einzug PENDING → 200 { ausstehend: true }, gespeichert mit Grund', { st: r.status, j: r.json, c: capsDatei()[hP.json?.id] });

  // Unklarer Einzug — die Kundin darf nie zu einer neuen Zahlung aufgefordert werden (Geld ohne Bestellung, doppelt bezahlt)
  const b3 = Number(betrag).toFixed(2);
  const kasseMit = (s2, id, code = null, expectedTotal = Number(betrag)) => s2.req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'paypal', paypalOrderId: id, couponCode: code, beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal });
  const hinweise = async (s2) => JSON.stringify((await s2.req('GET', '/api/admin/data', null, ADMIN)).json?.hinweise || []);
  // A10: PayPal zieht ein und antwortet 500 → Nachfrage → eingezogen (bisher: kein Nachfragen, „bitte versuch es noch einmal“)
  s = await starte({ modus: 'cap500', betrag: b3 });
  const u1 = await anlegen(s);
  r = await s.req('POST', `/api/paypal/capture/${u1.json?.id}`);
  check(r.status === 200 && JSON.stringify(r.json) === '{"ok":true}' && capsDatei()[u1.json?.id]?.status === 'COMPLETED' && aufrufe().some((l) => l.startsWith(`GET /v2/checkout/orders/${u1.json?.id} `))
    && /PayPal \S+: Einzug mit HTTP 500 – frage den Stand nach/.test(s.log()),
  'PayPal zieht ein und antwortet 500 → Nachfrage bei PayPal → 200, gespeichert', { st: r.status, j: r.json, a: aufrufe() });
  // … und auch die Nachfrage scheitert (503): unklar — Meldung ohne „versuch es noch einmal“, Admin-Hinweis und Mail mit der ID
  s = await starte({ modus: 'cap500', betrag: b3, getFehler: 1, shopMail: 'shop@example.invalid' });
  const u2 = await anlegen(s);
  const u2a = await s.req('POST', `/api/paypal/capture/${u2.json?.id}`);
  check(u2a.status === 502 && u2a.json?.code === 'unklar' && /nicht sicher feststellen, ob PayPal abgebucht hat/.test(u2a.json?.error || '') && /schau kurz in dein PayPal-Konto/.test(u2a.json?.error || '')
    && /nicht mit einer neuen Zahlung/.test(u2a.json?.error || '') && /„Zahlung prüfen“/.test(u2a.json?.error || '') && !/bitte versuch es noch einmal/i.test(u2a.json?.error || '')
    && !capsDatei()[u2.json?.id] && new RegExp(`❓ PayPal ${u2.json?.id}: Einzug unklar`).test(s.log()),
  'Einzug 500 und Nachfrage 503 → 502 code „unklar“: „nicht sicher feststellen … schau in dein PayPal-Konto … nicht mit einer neuen Zahlung … „Zahlung prüfen““, nichts gespeichert', { st: u2a.status, j: u2a.json });
  const h1 = await hinweise(s);
  await sleep(300);
  const outbox = existsSync(path.join(DIR, 'data', 'mail-outbox.json')) ? readFileSync(path.join(DIR, 'data', 'mail-outbox.json'), 'utf8') : '';
  check(h1.includes(u2.json?.id) && /Einzug unklar/.test(h1) && /in deinem PayPal-Konto nachsehen/.test(h1) && outbox.includes('PayPal-Einzug unklar') && outbox.includes(u2.json?.id),
    'Admin: Hinweis „Einzug unklar … bitte in deinem PayPal-Konto nachsehen“ mit der PayPal-ID, Mail „❓ PayPal-Einzug unklar“ an den Shop', { h1, outbox: outbox.slice(0, 400) });
  const capVorher = aufrufe().filter((l) => l.startsWith(`POST /v2/checkout/orders/${u2.json?.id}/capture`)).length;
  const u2b = await s.req('POST', `/api/paypal/capture/${u2.json?.id}`);
  const u2k = await kasseMit(s, u2.json?.id);
  const u2o = u2k.json?.orderId ? lies('orders', u2k.json.orderId, 'order.json') : {};
  const h2 = await hinweise(s);
  check(u2b.status === 200 && aufrufe().filter((l) => l.startsWith(`POST /v2/checkout/orders/${u2.json?.id}/capture`)).length === capVorher + 1 && capsDatei()[u2.json?.id]?.status === 'COMPLETED'
    && u2k.status === 200 && u2o.paymentStatus === 'bezahlt' && !/Einzug unklar/.test(h2),
  'dieselbe ID noch einmal einziehen („Zahlung prüfen“): 422 ORDER_ALREADY_CAPTURED → Nachfrage → 200, Bestellung bezahlt, Hinweis erledigt', { u2b: [u2b.status, u2b.json], u2k: u2k.json, h2 });
  // A9: Zeitlimit und die Nachfrage scheitert (503) → unklar; derselbe Einzug später → bezahlt
  s = await starte({ modus: 'haengt', betrag: b3, getFehler: 1 });
  const u3 = await anlegen(s);
  const u3a = await s.req('POST', `/api/paypal/capture/${u3.json?.id}`);
  const u3b = await s.req('POST', `/api/paypal/capture/${u3.json?.id}`);
  const u3k = await kasseMit(s, u3.json?.id);
  check(u3a.status === 502 && u3a.json?.code === 'unklar' && u3b.status === 200 && u3k.status === 200 && lies('orders', u3k.json.orderId, 'order.json').paymentStatus === 'bezahlt',
    'Zeitlimit beim Einzug, Nachfrage 503 → „unklar“; derselbe Einzug noch einmal → Nachfrage → 200, Bestellung bezahlt', [u3a.status, u3a.json, u3b.status, u3k.json]);
  // Nach einem unklaren Einzug sagt der Shop zu dieser ID nie mehr „es wurde nichts abgebucht“ (Gegenprüfung j14-int4, Problem 2) —
  // weder nach Ablauf der Preisgarantie (U1), noch wenn PayPal einen weiteren Versuch mit 4xx bzw. 401 ablehnt (U2), noch nach einem Neustart (U3)
  const unklarDatei = () => (existsSync(path.join(DIR, 'data', 'paypal-unklar.json')) ? lies('data', 'paypal-unklar.json') : null);
  /** paypal-unklar.json leer? Nach einer Klärung speichert der Server ohne auf die Datei zu warten — bis zu 1 s Zeit dafür */
  const unklarLeer = async () => { for (let i = 0; i < 100 && JSON.stringify(unklarDatei()) !== '{}'; i++) await sleep(10); return JSON.stringify(unklarDatei()) === '{}'; };
  const FREMD = { ...KUNDE, name: 'Frieda Fremd', email: 'frieda@example.invalid' };
  // U1: unklar, „Zahlung prüfen“ erst 3 Stunden 1 Minute nach der Anlage — die ID gilt weiter, ihre Reservierung bleibt fest
  s = await starte({ modus: 'cap500', betrag: b3, getFehler: 1, coupons: EINER });
  {
    const qE = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
    const a = await anlegen(s, { code: 'EINER' });
    const a1 = await s.req('POST', `/api/paypal/capture/${a.json?.id}`);
    await uhr((3 * 60 + 1) * 60e3);
    const fremd = await anlegen(s, { kunde: FREMD, code: 'EINER' });   // räumt dabei abgelaufene Preisgarantien auf
    const h = await hinweise(s);
    const a2 = await s.req('POST', `/api/paypal/capture/${a.json?.id}`);
    const ak = await kasseMit(s, a.json?.id, 'EINER', qE.total);
    const ao = ak.json?.orderId ? lies('orders', ak.json.orderId, 'order.json') : {};
    check(a1.json?.code === 'unklar' && fremd.status === 400 && fremd.json?.code === 'gutschein' && /bereits vergeben/.test(fremd.json?.error || '') && h.includes(a.json?.id)
      && a2.status === 200 && ak.status === 200 && ao.paymentStatus === 'bezahlt' && ao.coupon?.code === 'EINER' && !/Einzug unklar/.test(await hinweise(s)) && await unklarLeer(),
    'U1: unklar, nach 3 Stunden 1 Minute noch einmal eingezogen → nicht 404 „nichts abgebucht“, sondern 200 und bezahlt; bis dahin EINER für andere vergeben, Hinweis da, danach erledigt',
    { a1: a1.json, fremd: fremd.json, h, a2: [a2.status, a2.json], ak: ak.json, datei: unklarDatei() });
  }
  // U2: unklar, der nächste Versuch bekommt 422 PREVIOUS_REQUEST_IN_PROGRESS, der übernächste 401 — beides „unklar“ (Nachfrage), nie „fehler“
  s = await starte({ modus: 'cap500', betrag: b3, getFehler: 3, wieder: '422:PREVIOUS_REQUEST_IN_PROGRESS,401' });
  {
    const b = await anlegen(s);
    const cap = () => s.req('POST', `/api/paypal/capture/${b.json?.id}`);
    const r1 = await cap(), r2 = await cap(), h2 = await hinweise(s), r3 = await cap(), h3 = await hinweise(s);
    const gets = aufrufe().filter((l) => l.startsWith(`GET /v2/checkout/orders/${b.json?.id} `)).length;
    const r4 = await cap();
    const unklar = (r) => r.status === 502 && r.json?.code === 'unklar' && !/nichts abgebucht/.test(r.json?.error || '');
    check(unklar(r1) && unklar(r2) && unklar(r3) && gets === 3 && h2.includes(b.json?.id) && h3.includes(b.json?.id) && /der erste Versuch blieb unklar, frage den Stand nach/.test(s.log())
      && r4.status === 200 && capsDatei()[b.json?.id]?.status === 'COMPLETED',
    'U2: unklar → weiterer Einzug 422 PREVIOUS_REQUEST_IN_PROGRESS bzw. 401 → jeweils Nachfrage und 502 „unklar“ (nicht „fehler … nichts abgebucht“), Hinweis bleibt; der nächste Einzug → 200',
    { r1: r1.json, r2: [r2.status, r2.json], r3: [r3.status, r3.json], gets, r4: [r4.status, r4.json] });
  }
  // U3: unklar, dann Neustart — Hinweis, feste Reservierung und Preisgarantie stehen aus data/paypal-unklar.json wieder da
  s = await starte({ modus: 'cap500', betrag: b3, getFehler: 1, coupons: EINER });
  {
    const qE = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
    const c = await anlegen(s, { code: 'EINER' });
    const c1 = await s.req('POST', `/api/paypal/capture/${c.json?.id}`);
    const vorNeustart = unklarDatei();   // schon gespeichert, wenn die Antwort kommt (Neustart gleich danach)
    s = await starte({ behalten: true, betrag: Number(qE.total).toFixed(2), eingezogen: [c.json?.id] });
    const h = await hinweise(s);
    const fremd = await anlegen(s, { kunde: FREMD, code: 'EINER' });
    const c2 = await s.req('POST', `/api/paypal/capture/${c.json?.id}`);
    const ck = await kasseMit(s, c.json?.id, 'EINER', qE.total);
    const co = ck.json?.orderId ? lies('orders', ck.json.orderId, 'order.json') : {};
    await sleep(100);
    check(c1.json?.code === 'unklar' && vorNeustart?.[c.json?.id]?.pend?.totals?.coupon?.code === 'EINER' && h.includes(c.json?.id) && fremd.status === 400 && fremd.json?.code === 'gutschein'
      && c2.status === 200 && ck.status === 200 && co.paymentStatus === 'bezahlt' && co.coupon?.code === 'EINER' && !/Einzug unklar/.test(await hinweise(s)) && await unklarLeer(),
    'U3: unklar → Neustart → Hinweis noch da, EINER für andere weiter vergeben, derselbe Einzug → 200 (nicht 404 „nichts abgebucht“), Bestellung bezahlt mit Preisgarantie; Datei danach leer',
    { c1: c1.json, vorNeustart, h, fremd: fremd.json, c2: [c2.status, c2.json], ck: ck.json, datei: unklarDatei() });
  }
  // Gegenprüfung j14-int5, Problem 1 — Lauf K: Neustart mitten im Einzug (PayPal zieht ein, die Antwort kommt nie an; die Attrappe behält
  // den Einzug). Der Einzug ist vor dem Aufruf in data/paypal-unklar.json vermerkt → nach dem Neustart unterbrochen = unklar: Hinweis,
  // EINER bleibt fest, derselbe Einzug → 200 (nicht 404 „nichts abgebucht“, keine zweite Zahlung), Bestellung mit Preisgarantie
  const outboxText = () => (existsSync(path.join(DIR, 'data', 'mail-outbox.json')) ? readFileSync(path.join(DIR, 'data', 'mail-outbox.json'), 'utf8') : '');
  for (const kundinKommt of [true, false]) {
    s = await starte({ betrag: b3, coupons: EINER, capWarte: 1500, shopMail: 'shop@example.invalid' });
    const qE = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
    const k = await anlegen(s, { code: 'EINER' }), id = k.json?.id;
    const laufend = s.req('POST', `/api/paypal/capture/${id}`).catch(() => null);
    await sleep(600);
    const vermerk = unklarDatei()?.[id], hLaufend = await hinweise(s);
    s = await starte({ behalten: true, betrag: Number(qE.total).toFixed(2), eingezogen: [id] });   // SIGTERM mitten im Einzug
    await laufend;
    const h = await hinweise(s), daten = (await s.req('GET', '/api/admin/data', null, ADMIN)).json;
    const fremd = await anlegen(s, { kunde: FREMD, code: 'EINER' });
    const vorher = { vermerk: vermerk?.laeuft === true && vermerk.pend?.totals?.coupon?.code === 'EINER' && vermerk.kunde?.email === KUNDE.email && !!vermerk.versuch,
      laufendOhneHinweis: !hLaufend.includes(id), hinweis: h.includes(id) && /Einzug durch einen Neustart des Shops unterbrochen/.test(h) && daten?.paypalUnklar?.includes(id),
      fremd: fremd.status === 400 && fremd.json?.code === 'gutschein', log: new RegExp(`❓ PayPal ${id}: Einzug durch den Neustart unterbrochen`).test(s.log()) };
    if (kundinKommt) {
      const k2 = await s.req('POST', `/api/paypal/capture/${id}`);
      const kk = await kasseMit(s, id, 'EINER', qE.total);
      const ko = kk.json?.orderId ? lies('orders', kk.json.orderId, 'order.json') : {};
      await sleep(100);
      check(Object.values(vorher).every(Boolean) && k2.status === 200 && kk.status === 200 && ko.paymentStatus === 'bezahlt' && ko.coupon?.code === 'EINER' && !(await hinweise(s)).includes(id)
        && await unklarLeer() && aufrufe().filter((l) => /^POST \/v2\/checkout\/orders /.test(l)).length === 1,
      'Lauf K: Neustart mitten im Einzug → Vermerk „läuft“ in paypal-unklar.json, nach dem Neustart Hinweis „unterbrochen“, EINER fest; derselbe Einzug → 200 (nicht 404), Bestellung bezahlt mit Preisgarantie, keine neue Zahlung',
        { vorher, k2: [k2.status, k2.json], kk: kk.json, datei: unklarDatei() });
    } else {
      // … und die Kundin kommt nicht wieder: 10 Minuten nach dem Versuch fragt das Aufräumen bei PayPal nach → eingezogen, Mail an den
      // Shop, nach 15 Minuten der Hinweis „gehört zu keiner Bestellung“
      await uhr(11 * 60e3); await tick();
      const h2 = await hinweise(s);
      await uhr(27 * 60e3);
      const h3 = await hinweise(s);
      await sleep(200);
      check(Object.values(vorher).every(Boolean) && capsDatei()[id]?.status === 'COMPLETED' && !capsDatei()[id]?.usedBy && await unklarLeer() && !/unterbrochen/.test(h2)
        && new RegExp(`PayPal-Zahlung ${id} über [0-9.]+ EUR vom .* gehört zu keiner Bestellung`).test(h3) && /PayPal-Zahlung ohne Bestellung \(Einzug geklärt\)/.test(outboxText()) && outboxText().includes(id),
      'Lauf K ohne Rückkehr der Kundin: 10 Minuten später Nachfrage im Aufräumen → eingezogen (paypal-captures.json), Mail „PayPal-Zahlung ohne Bestellung“, Hinweis „gehört zu keiner Bestellung“',
        { vorher, c: capsDatei()[id], datei: unklarDatei(), h2, h3 });
    }
  }
  // Lauf T: Aufräumen, während der Einzug läuft (er beginnt kurz vor Ablauf der Preisgarantie; PayPal zieht ein, antwortet 500, die
  // Nachfrage scheitert) — die ID wird übersprungen: „Zahlung prüfen“ → 200 statt 404, EINER nie an eine andere Kundin
  s = await starte({ modus: 'cap500', betrag: b3, getFehler: 1, coupons: EINER, capWarte: 1500 });
  {
    const qE = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
    const t = await anlegen(s, { code: 'EINER' }), id = t.json?.id;
    await uhr(3 * 3600e3 - 2000);
    const tLauf = s.req('POST', `/api/paypal/capture/${id}`);
    await sleep(300);
    await uhr(3 * 3600e3 + 60e3);
    await tick();   // Aufräumen mitten im Einzug (Preisgarantie abgelaufen)
    const t1 = await tLauf;
    const fremd = await anlegen(s, { kunde: FREMD, code: 'EINER' });
    const t2 = await s.req('POST', `/api/paypal/capture/${id}`);
    const tk = await kasseMit(s, id, 'EINER', qE.total);
    const to = tk.json?.orderId ? lies('orders', tk.json.orderId, 'order.json') : {};
    check(t1.status === 502 && t1.json?.code === 'unklar' && fremd.status === 400 && fremd.json?.code === 'gutschein' && t2.status === 200 && tk.status === 200 && to.paymentStatus === 'bezahlt' && to.coupon?.code === 'EINER',
      'Lauf T: Aufräumen während des Einzugs lässt die ID stehen → „unklar“, EINER bleibt fest, „Zahlung prüfen“ → 200 (nicht 404), Bestellung bezahlt', { t1: t1.json, fremd: fremd.json, t2: [t2.status, t2.json], tk: tk.json });
  }

  // Problem 1c: Eine ID, die der Shop nicht (mehr) kennt, nie ungeprüft „nichts abgebucht“ — Nachfrage bei PayPal (je Anschluss gebremst)
  const ZU = 'PPUNBEKANNTEING1', ZU2 = 'PPUNBEKANNTEING2', ZU3 = 'PPUNBEKANNTEING3', WEG = 'PPPAYPALKENNTNIX';
  s = await starte({ betrag: b3, getFehler: 1, eingezogen: [ZU, ZU2, ZU3], unbekannt: [WEG], coupons: EINER });
  {
    const n = await s.req('POST', '/api/paypal/capture/PPNACHFRAGEWEG01');
    check(n.status === 502 && n.json?.code === 'unklar' && !/nichts abgebucht/.test(n.json?.error || '') && /nicht mit einer neuen Zahlung/.test(n.json?.error || ''),
      'unbekannte ID, Nachfrage bei PayPal scheitert (503) → 502 „unklar“ (nicht „nichts abgebucht“)', n.json);
    const z = await s.req('POST', `/api/paypal/capture/${ZU}`);
    const zk = await kasseMit(s, ZU);
    const zo = zk.json?.orderId ? lies('orders', zk.json.orderId, 'order.json') : {};
    check(z.status === 200 && JSON.stringify(z.json) === '{"ok":true}' && !aufrufe().some((l) => l.startsWith(`POST /v2/checkout/orders/${ZU}/capture`)) && zk.status === 200
      && zo.paymentStatus === 'bezahlt' && zo.paypalOrderId === ZU && capsDatei()[ZU]?.usedBy === zk.json?.orderId && /PayPal \S+: Einzug einer Zahlung, die der Shop nicht \(mehr\) kennt/.test(s.log()),
    'unbekannte ID, bei PayPal eingezogen (Neustart ohne Vermerk) → Nachfrage, 200 ohne neuen Einzug; der Checkout rechnet ohne Preisgarantie neu → Bestellung bezahlt', { z: z.json, zk: zk.json });
    const w = await s.req('POST', `/api/paypal/capture/${WEG}`);
    check(w.status === 404 && /nichts abgebucht/.test(w.json?.error || '') && aufrufe().some((l) => l.startsWith(`GET /v2/checkout/orders/${WEG} `)),
      'unbekannte ID, PayPal kennt sie nicht (404) → erst danach 404 „nichts abgebucht“', w.json);
    // ohne Preisgarantie wird nichts überbucht: EINER ist inzwischen fest an eine andere Kundin vergeben → Checkout lehnt ab, Zahlung wird erstattet
    const f = await anlegen(s, { kunde: FREMD, code: 'EINER' });
    const fc = await s.req('POST', `/api/paypal/capture/${f.json?.id}`);
    const z3 = await s.req('POST', `/api/paypal/capture/${ZU3}`);
    const z3k = await kasseMit(s, ZU3, 'EINER', Number(b3) - 5);
    check(fc.status === 200 && z3.status === 200 && z3k.status === 400 && z3k.json?.bezahlt === true && /bereits vergeben/.test(z3k.json?.error || '') && !capsDatei()[ZU3]?.usedBy,
      'unbekannte eingezogene ID mit EINER, der inzwischen fest vergeben ist → keine Bestellung (Höchstzahl nicht überbucht), Kasse meldet Erstattung', { fc: fc.status, z3: z3.status, z3k: z3k.json });
    // Bremse: nur Fehlgriffe zählen (eingezogene nicht) — 10 je Anschluss und Stunde, dann 429 ohne Nachfrage
    const zz = await s.req('POST', `/api/paypal/capture/${ZU2}`);   // eingezogen: zählt nicht
    const st = [];
    for (let i = 0; i < 8; i++) st.push((await s.req('POST', `/api/paypal/capture/PPFEHLGRIFF${String(i).padStart(5, '0')}`)).status);
    const vorG = aufrufe().length;
    const g = await s.req('POST', '/api/paypal/capture/PPFEHLGRIFF99999');
    check(zz.status === 200 && st.every((x) => x === 404) && g.status === 429 && !/nichts abgebucht/.test(g.json?.error || '') && aufrufe().length === vorG,
      'Bremse: 10 Fehlgriffe je Anschluss und Stunde (gescheiterte Nachfrage und „PayPal kennt sie nicht“ zählen, eingezogene nicht), danach 429 ohne Nachfrage bei PayPal', { zz: zz.status, st, g: [g.status, g.json] });
  }
  // Schlussprüfung j14-int6: Auch der Checkout fragt zu IDs, die der Shop nicht kennt, nur gebremst bei PayPal nach (sonst ließe sich
  // PayPal über /api/checkout beliebig oft mit dem Zugang des Shops abfragen); eine bezahlte Kasse vom selben Anschluss geht weiter
  s = await starte({ betrag: b3 });
  {
    const erfunden = (n) => s.req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'paypal', paypalOrderId: `PPCHECKOUTERF${n}` });
    const st = [];
    for (let i = 0; i < 10; i++) st.push((await erfunden(String(i).padStart(3, '0'))).status);
    const nachfragen = aufrufe().filter((l) => l.startsWith('GET /v2/checkout/orders/PPCHECKOUTERF')).length;
    const vorG = aufrufe().length;
    const g = await erfunden('999');
    const ohne = aufrufe().length === vorG;
    const a = await anlegen(s), id = a.json?.id;
    const e = await s.req('POST', `/api/paypal/capture/${id}`);
    const k = await kasseMit(s, id);
    check(st.every((x) => x === 400) && nachfragen === 10 && g.status === 429 && ohne && e.status === 200 && k.status === 200,
      'Checkout mit erfundenen PayPal-IDs: 10 Nachfragen je Anschluss und Stunde, dann 429 ohne Nachfrage; eingezogene Zahlung vom selben Anschluss → Bestellung', { st, nachfragen, g: [g.status, g.json], e: e.status, k: [k.status, k.json] });
  }
  // Schlussprüfung j14-int6: 422 PREVIOUS_REQUEST_IN_PROGRESS schon beim ersten Einzug (PayPal bucht diese Zahlung noch) heißt nie
  // „nichts abgebucht“ → Nachfrage; zeigt sie noch keinen Einzug → „unklar“ mit Vermerk (geklärt wird im 10-Minuten-Aufräumen)
  s = await starte({ modus: 'inarbeit', betrag: b3 });
  {
    const a = await anlegen(s), id = a.json?.id;
    const r1 = await s.req('POST', `/api/paypal/capture/${id}`);
    check(r1.status === 502 && r1.json?.code === 'unklar' && !/nichts abgebucht/.test(r1.json?.error || '') && aufrufe().some((l) => l.startsWith(`GET /v2/checkout/orders/${id} `)) && !!unklarDatei()?.[id],
      '422 PREVIOUS_REQUEST_IN_PROGRESS beim ersten Einzug → Nachfrage, noch kein Einzug → 502 „unklar“ mit Vermerk (nicht „fehler … nichts abgebucht“)', r1.json);
  }

  // Problem 2 — U10: unklar, PayPal hat NICHT abgebucht (500 ohne Einzug, Nachfrage 503); die Kundin schließt den Tab. Das Aufräumen fragt
  // frühestens 10 Minuten nach dem Versuch nach (scheitert → beim nächsten Lauf wieder) → kein Einzug: Hinweis weg, die Reservierung zählt
  // wieder wie vor dem Einzug (für die Kundin selbst frei, für andere bis 2 Stunden nach dem Klick); ein späterer Einzug derselben ID
  // prüft wieder normal (EINER inzwischen vergeben → 409 ohne Aufruf bei PayPal)
  s = await starte({ modus: 'fehl500', betrag: b3, getFehler: 2, coupons: EINER });
  {
    const qE = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
    const v = await anlegen(s, { code: 'EINER' }), id = v.json?.id;
    const v1 = await s.req('POST', `/api/paypal/capture/${id}`);
    const qSelbst = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: KUNDE.email })).json;
    const qFremd = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: FREMD.email })).json;
    const gets = () => aufrufe().filter((l) => l.startsWith(`GET /v2/checkout/orders/${id} `)).length;
    await uhr(5 * 60e3); await tick();
    const g5 = gets();
    await uhr(11 * 60e3); await tick();
    const g11 = gets(), datei11 = unklarDatei(), h11 = await hinweise(s);
    await uhr(22 * 60e3); await tick();
    const g22 = gets(), h22 = await hinweise(s);
    const qSelbst2 = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: KUNDE.email })).json;
    const qFremd2 = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: FREMD.email })).json;
    await uhr(2 * 3600e3 + 60e3);
    const qFremd3 = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: FREMD.email })).json;
    check(v1.json?.code === 'unklar' && /Deine PayPal-Zahlung mit „EINER“ wird gerade noch geklärt/.test(qSelbst?.couponError || '') && /bereits vergeben/.test(qFremd?.couponError || '')
      && g5 === 1 && g11 === 2 && !!datei11?.[id] && h11.includes(id) && g22 === 3 && await unklarLeer() && !h22.includes(id)
      && qSelbst2?.couponValid === true && /bereits vergeben/.test(qFremd2?.couponError || '') && qFremd3?.couponValid === true
      && new RegExp(`✅ PayPal ${id}: unklarer Einzug geklärt – laut PayPal nicht abgebucht`).test(s.log()),
    'U10: unklar ohne Einzug → eigene Kasse: „wird gerade noch geklärt“; Nachfrage erst ≥ 10 Minuten nach dem Versuch, gescheitert → nächster Lauf → kein Einzug: Datei leer, Hinweis weg, EINER für die Kundin gleich frei, für andere nach dem 2-Stunden-Fenster',
      { v1: v1.json, qSelbst: qSelbst?.couponError, g5, g11, g22, datei: unklarDatei(), qSelbst2: qSelbst2?.couponError, qFremd2: qFremd2?.couponError, qFremd3: qFremd3?.couponError });
    // FREMD löst EINER per Vorkasse fest ein, danach „Zahlung prüfen“ mit der alten ID → normale Prüfung beim Einzug: 409, PayPal nicht aufgerufen
    const qF = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: FREMD.email })).json;
    const fv = await s.req('POST', '/api/checkout', { customer: FREMD, items, payment: 'vorkasse', couponCode: 'EINER', beschaffenheit: true, mitSchluessel: true, kasseStand: 3, expectedTotal: qF?.total });
    const fKey = { 'x-order-key': fv.json?.accessKey };
    await s.req('PUT', `/api/order/${fv.json?.orderId}/stl/0`, stl(), fKey);
    const ff = await s.req('POST', `/api/order/${fv.json?.orderId}/complete`, {}, fKey);
    const capVor = aufrufe().filter((l) => l.startsWith(`POST /v2/checkout/orders/${id}/capture`)).length;
    const v2 = await s.req('POST', `/api/paypal/capture/${id}`);
    check(fv.status === 200 && ff.status === 200 && v2.status === 409 && v2.json?.code === 'gutschein' && aufrufe().filter((l) => l.startsWith(`POST /v2/checkout/orders/${id}/capture`)).length === capVor && qE?.coupon?.code === 'EINER',
      'U10: danach prüft ein Einzug derselben ID wieder normal — EINER inzwischen fest vergeben → 409 „gutschein“ ohne Aufruf bei PayPal', { fv: fv.json, ff: ff.status, v2: [v2.status, v2.json] });
  }
  // U9: unklar, PayPal HAT abgebucht (500 nach dem Einzug, Nachfrage 503) → die Nachfrage im Aufräumen findet den Einzug: Capture-Speicher,
  // Mail; mit offenem Tab schließt die Kundin danach über „Zahlung prüfen“ ab (Preisgarantie ab der Klärung)
  s = await starte({ modus: 'cap500', betrag: b3, getFehler: 1, coupons: EINER, shopMail: 'shop@example.invalid' });
  {
    const qE = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER' })).json;
    const u = await anlegen(s, { code: 'EINER' }), id = u.json?.id;
    const u1 = await s.req('POST', `/api/paypal/capture/${id}`);
    await uhr(4 * 3600e3); await tick();   // längst nach der Preisgarantie
    const fremd = await anlegen(s, { kunde: FREMD, code: 'EINER' });
    await sleep(200);
    const u2 = await s.req('POST', `/api/paypal/capture/${id}`);
    const uk = await kasseMit(s, id, 'EINER', qE.total);
    const uo = uk.json?.orderId ? lies('orders', uk.json.orderId, 'order.json') : {};
    check(u1.json?.code === 'unklar' && capsDatei()[id]?.usedBy === uk.json?.orderId && await unklarLeer() && /PayPal-Zahlung ohne Bestellung \(Einzug geklärt\)/.test(outboxText())
      && fremd.status === 400 && u2.status === 200 && uk.status === 200 && uo.paymentStatus === 'bezahlt' && uo.coupon?.code === 'EINER',
    'U9: unklar mit Einzug → Nachfrage im Aufräumen: eingezogen, Mail an den Shop, EINER bleibt fest; „Zahlung prüfen“ → 200 → Bestellung bezahlt mit Preisgarantie', { u1: u1.json, fremd: fremd.json, u2: u2.status, uk: uk.json });
  }
  // Problem 2b: Admin-Hinweis „Bei PayPal prüfen“ — PayPal nicht erreichbar → „unklar“; der Inhaber gibt nach Blick ins PayPal-Konto frei.
  // Erreichbar und kein Einzug → erst 10 Minuten nach dem letzten Versuch frei (vorher „frueh“, siehe RACE2 unten)
  s = await starte({ modus: 'fehl500', betrag: b3, getFehler: 2, coupons: EINER });
  {
    const a = await anlegen(s, { code: 'EINER' }), id = a.json?.id;
    const a1 = await s.req('POST', `/api/paypal/capture/${id}`);
    const d = (await s.req('GET', '/api/admin/data', null, ADMIN)).json;
    const p1 = await s.req('POST', '/api/admin/paypal-pruefen', { id }, ADMIN);
    const zwischen = !!unklarDatei()?.[id];
    const qS0 = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: KUNDE.email })).json;
    // Schlussprüfung j14-int6 (Lauf FREI): auch „freigeben“ erst 10 Minuten nach dem letzten Versuch — vorher kann PayPal noch buchen
    const p2f = await s.req('POST', '/api/admin/paypal-pruefen', { id, freigeben: true }, ADMIN);
    const nochDa = !!unklarDatei()?.[id];
    await uhr(11 * 60e3);
    const p2 = await s.req('POST', '/api/admin/paypal-pruefen', { id, freigeben: true }, ADMIN);
    const qF = (await s.req('POST', '/api/quote', { items, couponCode: 'EINER', email: KUNDE.email })).json;
    check(a1.json?.code === 'unklar' && d?.paypalUnklar?.includes(id) && p1.json?.ergebnis === 'unklar' && /nicht erreichbar/.test(p1.json?.text || '') && zwischen && /wird gerade noch geklärt/.test(qS0?.couponError || '')
      && p2f.json?.ergebnis === 'frueh' && /erst 10 Minuten nach dem letzten Einzugsversuch/.test(p2f.json?.text || '') && nochDa
      && p2.json?.ergebnis === 'kein' && await unklarLeer() && !(await hinweise(s)).includes(id) && qF?.couponValid === true
      && new RegExp(`💶 PayPal ${id}: als nicht abgebucht freigegeben von .* → kein`).test(s.log()),
    'Admin „Bei PayPal prüfen“: PayPal nicht erreichbar → „unklar“ (bleibt); Inhaber „nicht abgebucht – freigeben“ sofort → „frueh“ (bleibt), 11 Minuten nach dem Versuch → Hinweis weg, EINER für die Kundin wieder frei, Protokollzeile', { a1: a1.json, p1: p1.json, p2f: p2f.json, p2: p2.json, q: qF?.couponError });
    const b = await anlegen(s, { code: 'EINER' }), idB = b.json?.id;
    const b1 = await s.req('POST', `/api/paypal/capture/${idB}`);
    const p3f = await s.req('POST', '/api/admin/paypal-pruefen', { id: idB }, ADMIN);
    const frueh = !!unklarDatei()?.[idB];
    await uhr(22 * 60e3);   // die Uhr steht schon 11 Minuten vor (Freigeben oben) — 11 Minuten nach diesem Versuch
    const p3 = await s.req('POST', '/api/admin/paypal-pruefen', { id: idB }, ADMIN);
    const p4 = await s.req('POST', '/api/admin/paypal-pruefen', { id: idB }, ADMIN);
    const p5 = await s.req('POST', '/api/admin/paypal-pruefen', { id: 'kurz' }, ADMIN);
    const p6 = await s.req('POST', '/api/admin/paypal-pruefen', { id: idB });
    check(b1.json?.code === 'unklar' && p3f.json?.ergebnis === 'frueh' && frueh && p3.json?.ergebnis === 'kein' && /nichts abgebucht/.test(p3.json?.text || '') && await unklarLeer() && p4.json?.ergebnis === 'erledigt'
      && p5.status === 400 && p6.status === 401,
    'Admin „Bei PayPal prüfen“: PayPal erreichbar, Order ohne Einzug → sofort „frueh“ (bleibt), 11 Minuten nach dem Versuch frei; noch einmal → „schon geklärt“; ungültige ID 400, ohne Anmeldung 401',
      { b1: b1.json, p3f: p3f.json, p3: p3.json, p4: p4.json, p5: p5.status, p6: p6.status });
  }
  // Gegenprüfung j14-int6, Problem 1 (Lauf RACE2): PayPal bucht langsamer als unser Zeitlimit (Störung, 4 s > 2 s). „Bei PayPal prüfen“
  // direkt nach dem unklaren Einzug sieht die Order noch APPROVED → „frueh“, nicht „kein Einzug“: Hinweis und Vermerk bleiben, „Zahlung
  // prüfen“ der Kundin (422 PREVIOUS_REQUEST_IN_PROGRESS) → „unklar“, nie „nichts abgebucht“. Danach eingezogen: X über „Bei PayPal
  // prüfen“ sofort (vor den 10 Minuten), Y über das 10-Minuten-Aufräumen — beide mit „Zahlung prüfen“ → Bestellung bezahlt, keine zweite Zahlung
  s = await starte({ modus: 'spaet', betrag: b3, capWarte: 4000 });
  {
    const [x, y] = [await anlegen(s), await anlegen(s)], idX = x.json?.id, idY = y.json?.id;
    const [x1, y1] = await Promise.all([idX, idY].map((id) => s.req('POST', `/api/paypal/capture/${id}`)));
    const [rx1, ry1] = await Promise.all([idX, idY].map((id) => s.req('POST', '/api/admin/paypal-pruefen', { id }, ADMIN)));
    const datei1 = unklarDatei() || {}, h1 = await hinweise(s);
    const x2 = await s.req('POST', `/api/paypal/capture/${idX}`);
    const capsX2 = !!capsDatei()[idX];
    await sleep(2500);   // PayPal hat inzwischen gebucht
    const rx2 = await s.req('POST', '/api/admin/paypal-pruefen', { id: idX }, ADMIN);
    const x3 = await s.req('POST', `/api/paypal/capture/${idX}`);
    const xk = await kasseMit(s, idX);
    const bestellung = (k) => (k.json?.orderId ? lies('orders', k.json.orderId, 'order.json') : {});
    check(x1.json?.code === 'unklar' && y1.json?.code === 'unklar' && rx1.json?.ergebnis === 'frueh' && ry1.json?.ergebnis === 'frueh' && /in ein paar Minuten noch einmal prüfen/.test(rx1.json?.text || '')
      && !!datei1[idX] && !!datei1[idY] && h1.includes(idX) && h1.includes(idY)
      && x2.status === 502 && x2.json?.code === 'unklar' && !/nichts abgebucht/.test(x2.json?.error || '') && !capsX2
      && rx2.json?.ergebnis === 'eingezogen' && x3.status === 200 && xk.status === 200 && bestellung(xk).paymentStatus === 'bezahlt' && capsDatei()[idX]?.usedBy === xk.json?.orderId,
    'RACE2: PayPal bucht nach dem Zeitlimit — „Bei PayPal prüfen“ sofort → „frueh“ (Vermerk und Hinweis bleiben), „Zahlung prüfen“ → „unklar“ (nicht „fehler … nichts abgebucht“); gebucht → „Bei PayPal prüfen“ gleich „eingezogen“ → Bestellung bezahlt',
      { x1: x1.json, rx1: rx1.json, datei1: Object.keys(datei1), x2: [x2.status, x2.json], rx2: rx2.json, x3: x3.status, xk: xk.json });
    await uhr(11 * 60e3); await tick();
    const y2 = await s.req('POST', `/api/paypal/capture/${idY}`);
    const yk = await kasseMit(s, idY);
    check(!!capsDatei()[idY] && await unklarLeer() && !(await hinweise(s)).includes(idX) && y2.status === 200 && yk.status === 200 && bestellung(yk).paymentStatus === 'bezahlt'
      && aufrufe().filter((l) => l.startsWith('POST /v2/checkout/orders ')).length === 2,
    'RACE2: Y erst über das 10-Minuten-Aufräumen geklärt (eingezogen) → „Zahlung prüfen“ → Bestellung bezahlt; insgesamt nur die zwei angelegten Zahlungen', { y2: [y2.status, y2.json], yk: yk.json, datei: unklarDatei() });
  }
  // Anderer 4xx (ORDER_NOT_APPROVED): sicher nichts eingezogen → code 'fehler' ohne Nachfrage, die ID bleibt
  s = await starte({ modus: 'nichtfrei', betrag: b3 });
  const u4 = await anlegen(s);
  const u4a = await s.req('POST', `/api/paypal/capture/${u4.json?.id}`), u4b = await s.req('POST', `/api/paypal/capture/${u4.json?.id}`);
  check(u4a.status === 502 && u4a.json?.code === 'fehler' && /es wurde nichts abgebucht/.test(u4a.json?.error || '') && !aufrufe().some((l) => l.startsWith('GET /v2/checkout/orders/'))
    && u4b.status === 502 && aufrufe().filter((l) => /\/capture /.test(l)).length === 2,
  '422 ORDER_NOT_APPROVED → 502 code „fehler“ „es wurde nichts abgebucht“ ohne Nachfrage; die ID bleibt einziehbar', [u4a.json, u4b.status, aufrufe()]);

  // Kasse (cart.js): paypalEinziehen aus dem echten Quelltext in einer VM — Antworten des Shops vorgegeben, nichts geht ins Netz
  {
    const cj = readFileSync(path.join(ROOT, 'public', 'js', 'cart.js'), 'utf8');
    const fnQuelle = (src, name) => { const m = new RegExp(`\\n(?:async )?function ${name}\\(`).exec(src); if (!m) throw new Error(`cart.js: ${name} fehlt`); return src.slice(m.index + 1, src.indexOf('\n}\n', m.index + 1) + 2); };
    const zeile = (src, anfang) => { const i = src.indexOf(`\n${anfang}`); if (i < 0) throw new Error(`cart.js: ${anfang} fehlt`); return src.slice(i + 1, src.indexOf('\n', i + 1)); };
    let els = {};
    const el = (id) => (els[id] ||= { id, textContent: '', value: '', hidden: false, after(b) { els[b.id] = b; }, addEventListener(t, f) { this.klick = f; }, close() {}, showModal() { this.gezeigt = true; } });
    let antworten = [];
    const P = { anfragen: [], bestellt: [], daten: [], meldungen: [], gutschein: 0 };
    // sessionStorage des Tabs (übersteht das Neuladen = eine neue VM mit demselben Speicher); gesperrt: wirft wie im privaten Fenster
    const tabSpeicher = (gesperrt = false) => { const m = new Map(); return { m, getItem: (k) => { if (gesperrt) throw new Error('SecurityError'); return m.has(k) ? m.get(k) : null; },
      setItem: (k, v) => { if (gesperrt) throw new Error('SecurityError'); m.set(k, String(v)); }, removeItem: (k) => { if (gesperrt) throw new Error('SecurityError'); m.delete(k); } }; };
    /** Kasse aus dem echten cart.js laden (eine „Seite“) — mit sessionStorage speicher */
    const kasseLaden = (speicher) => {
      els = {};
      const c = {
        console, Promise, String, JSON, encodeURIComponent, setTimeout: (f) => setTimeout(f, 1), sessionStorage: speicher,
        $: (sel) => (sel === '#co-paypal-pruefen' ? els['co-paypal-pruefen'] || null : el(sel.slice(1))),
        document: { createElement: () => ({ hidden: false, addEventListener(t, f) { this.klick = f; } }) },
        kassenAnfrage: async (url) => { P.anfragen.push(url); return { ...(antworten.shift() || { ok: false, netz: true }) }; },
        submitOrder: async (payment, id, daten) => { P.bestellt.push([payment, id]); P.daten.push(daten); },
        kassenDaten: (payment, id) => ({ customer: { name: 'Feld Name', email: 'feld@example.invalid' }, items: [{ product: 'vase' }], payment, paypalOrderId: id, couponCode: 'EINER', expectedTotal: 24.8 }),
        kassenMeldung: (t) => { P.meldungen.push(t); },
        applyCoupon: async () => { P.gutschein++; return true; },
        offeneKasse: null, gutscheinOffen: () => false, gutscheinVorBestellen: async () => {},
      };
      vm.createContext(c);
      vm.runInContext([zeile(cj, 'const PAYPAL_OFFEN_KEY'), zeile(cj, 'const PAYPAL_PRUEFEN'), fnQuelle(cj, 'paypalOffenGemerkt'), zeile(cj, 'let { id: paypalEinzugOffen'),
        zeile(cj, 'let paypalPruefungLaeuft'), fnQuelle(cj, 'paypalOffenMerken'), fnQuelle(cj, 'paypalEinziehen'), fnQuelle(cj, 'zahlungPruefenKnopf'), fnQuelle(cj, 'bestellen'),
        'globalThis.offen = () => paypalEinzugOffen;'].join('\n'), c, { filename: 'cart.js (Auszug)' });
      return c;
    };
    const speicher = tabSpeicher();
    let ctx = kasseLaden(speicher);
    const lauf = async (resp, f) => { antworten = resp; P.anfragen = []; P.bestellt = []; P.daten = []; P.meldungen = []; await f(); };
    const UNKLAR = { ok: false, code: 'unklar', httpStatus: 502, error: 'Ich konnte nicht sicher feststellen, ob PayPal abgebucht hat … „Zahlung prüfen“' };
    await lauf([UNKLAR, { ok: true, httpStatus: 200 }], () => ctx.paypalEinziehen('PPKASSE0000001'));
    check(P.anfragen.length === 2 && P.anfragen.every((u) => u === '/api/paypal/capture/PPKASSE0000001') && JSON.stringify(P.bestellt) === '[["paypal","PPKASSE0000001"]]' && ctx.offen() === null,
      'Kasse: „unklar“ → nach kurzer Pause dieselbe ID noch einmal eingezogen → 200 → Bestellung mit dieser Zahlung', P);
    await lauf([UNKLAR, UNKLAR], () => ctx.paypalEinziehen('PPKASSE0000002'));
    const knopf = els['co-paypal-pruefen'];
    check(P.anfragen.length === 2 && P.bestellt.length === 0 && P.meldungen.at(-1) === UNKLAR.error && ctx.offen() === 'PPKASSE0000002' && knopf && !knopf.hidden && knopf.textContent === 'Zahlung prüfen',
      'Kasse: bleibt es unklar → Meldung des Shops, Knopf „Zahlung prüfen“, die Zahlung bleibt gemerkt (keine neue)', { P, offen: ctx.offen(), knopf });
    await lauf([{ ok: true, httpStatus: 200 }], () => ctx.bestellen());
    check(P.anfragen.length === 1 && P.anfragen[0] === '/api/paypal/capture/PPKASSE0000002' && JSON.stringify(P.bestellt) === '[["paypal","PPKASSE0000002"]]' && ctx.offen() === null && knopf.hidden,
      'Kasse: „Zahlungspflichtig bestellen“ prüft dann dieselbe Zahlung (keine Vorkasse daneben) → eingezogen → Bestellung, Knopf weg', P);
    await lauf([{ ok: false, netz: true }, { ok: false, kaputt: true, httpStatus: 504 }], () => ctx.paypalEinziehen('PPKASSE0000003'));
    check(P.anfragen.length === 2 && ctx.offen() === 'PPKASSE0000003' && /schau in dein PayPal-Konto/.test(P.meldungen.at(-1) || '') && /nicht mit einer neuen Zahlung/.test(P.meldungen.at(-1) || '') && !knopf.hidden,
      'Kasse: Verbindung zum Shop beim Einzug weg → derselbe Text-Weg („schau in dein PayPal-Konto … nicht mit einer neuen Zahlung“), Zahlung gemerkt', { P, offen: ctx.offen() });
    await lauf([{ ok: true, httpStatus: 200 }], () => knopf.klick());
    await sleep(20);
    check(JSON.stringify(P.bestellt) === '[["paypal","PPKASSE0000003"]]' && ctx.offen() === null, 'Kasse: Knopf „Zahlung prüfen“ zieht dieselbe ID ein → Bestellung', P);
    const GUT = { ok: false, code: 'gutschein', httpStatus: 409, error: 'Der Gutschein „EINER“ ist inzwischen vergeben – es wurde nichts abgebucht. Bitte starte die Bezahlung ohne ihn neu.' };
    els['co-coupon'] = { value: 'EINER' };
    const g0 = P.gutschein;
    await lauf([GUT], () => ctx.paypalEinziehen('PPKASSE0000004'));
    check(P.anfragen.length === 1 && P.meldungen.at(-1) === GUT.error && ctx.offen() === null && P.gutschein === g0 + 1 && P.bestellt.length === 0,
      'Kasse: 409 „gutschein“ (eindeutig, nichts abgebucht) → kein zweiter Versuch, Meldung, Gutschein neu geprüft, Kasse frei', P);
    await lauf([{ ok: false, code: 'fehler', httpStatus: 502, error: 'Die Zahlung wurde nicht abgeschlossen – es wurde nichts abgebucht.' }], () => ctx.paypalEinziehen('PPKASSE0000005'));
    check(P.anfragen.length === 1 && ctx.offen() === null && /nichts abgebucht/.test(P.meldungen.at(-1) || ''), 'Kasse: „fehler“ (sicher nichts abgebucht) → Meldung, Kasse frei für eine neue Zahlung', P);
    // Gegenprüfung j14-int5, Problem 2c: der offene Einzug übersteht ein Neuladen (sessionStorage) — samt den Kassendaten der Zahlung
    await lauf([UNKLAR, UNKLAR], () => ctx.paypalEinziehen('PPKASSE0000006'));
    const gemerkt = JSON.parse(speicher.getItem('formsam-paypal-einzug') || 'null');
    check(ctx.offen() === 'PPKASSE0000006' && gemerkt?.id === 'PPKASSE0000006' && gemerkt.daten?.paypalOrderId === 'PPKASSE0000006' && gemerkt.daten.couponCode === 'EINER',
      'Kasse: unklar → offener Einzug samt Kassendaten der Zahlung in sessionStorage', gemerkt);
    ctx = kasseLaden(speicher);   // Neuladen: neue Seite, derselbe Tab
    check(ctx.offen() === 'PPKASSE0000006', 'Kasse nach dem Neuladen: der offene Einzug ist wieder da (kein neuer PayPal-Einzug, keine Vorkasse daneben)', ctx.offen());
    await lauf([{ ok: true, httpStatus: 200 }], () => ctx.bestellen());
    check(P.anfragen.length === 1 && P.anfragen[0] === '/api/paypal/capture/PPKASSE0000006' && JSON.stringify(P.bestellt) === '[["paypal","PPKASSE0000006"]]'
      && P.daten[0]?.paypalOrderId === 'PPKASSE0000006' && P.daten[0]?.customer?.email === 'feld@example.invalid' && ctx.offen() === null && speicher.getItem('formsam-paypal-einzug') === null,
    'Kasse nach dem Neuladen: „Zahlungspflichtig bestellen“ prüft dieselbe Zahlung → eingezogen → Bestellung mit den gemerkten Kassendaten, sessionStorage geleert', { P });
    // 404 nach einem eigenen offenen Versuch: nur mit der (geprüften) Meldung des Servers frei — ohne Meldung bleibt die Zahlung offen
    const WEG = { ok: false, httpStatus: 404, error: 'Diese PayPal-Zahlung ist nicht (mehr) gültig – es wurde nichts abgebucht. Bitte starte die Bezahlung noch einmal.' };
    await lauf([{ ok: false, netz: true }, WEG], () => ctx.paypalEinziehen('PPKASSE0000007'));
    check(P.anfragen.length === 2 && ctx.offen() === null && P.meldungen.at(-1) === WEG.error && speicher.getItem('formsam-paypal-einzug') === null,
      'Kasse: Verbindung weg, dann 404 des Servers (bei PayPal nachgefragt) → genau seine Meldung, Kasse frei', P);
    await lauf([{ ok: false, netz: true }, { ok: false, httpStatus: 404 }], () => ctx.paypalEinziehen('PPKASSE0000008'));
    check(ctx.offen() === 'PPKASSE0000008' && /nicht sicher feststellen/.test(P.meldungen.at(-1) || '') && !/nichts abgebucht/.test(P.meldungen.at(-1) || '') && !!speicher.getItem('formsam-paypal-einzug'),
      'Kasse: Verbindung weg, dann 404 ohne Meldung → bleibt offen („Zahlung prüfen“), nie „nichts abgebucht“ geraten', P);
    // sessionStorage gesperrt (privates Fenster): die Kasse läuft weiter wie bisher (nur im Speicher)
    ctx = kasseLaden(tabSpeicher(true));
    await lauf([UNKLAR, UNKLAR], () => ctx.paypalEinziehen('PPKASSE0000009'));
    check(ctx.offen() === 'PPKASSE0000009' && P.meldungen.at(-1) === UNKLAR.error, 'Kasse mit gesperrtem sessionStorage: unklar → offen im Speicher, kein Fehler', P);
    await lauf([{ ok: true, httpStatus: 200 }], () => ctx.bestellen());
    check(JSON.stringify(P.bestellt) === '[["paypal","PPKASSE0000009"]]' && ctx.offen() === null, 'Kasse mit gesperrtem sessionStorage: „Bestellen“ → dieselbe Zahlung → Bestellung', P);
    // Gegenprüfung j14-int6, Problem 2: offener Einzug, danach eine zweite Vase in den Warenkorb, dann „Zahlung prüfen“ — mit dem echten
    // submitOrder: Die Bestellung entsteht mit der bezahlten Position, der Warenkorb behält die neue Vase und die Danke-Ansicht sagt es
    // (auch nach dem Neuladen); unverändert → Warenkorb leer, kein Hinweis
    const VASE_A = { product: 'vase', qty: 1, saucer: false, config: { hoehe: 150 }, color: 'elfenbein', colorName: 'Elfenbein', code: null };
    const VASE_B = { ...VASE_A, config: { hoehe: 180 } };
    const K = { bodies: [] };
    /** wie kasseLaden, aber mit dem echten submitOrder (Warenkorb korb; Anlegen, Upload und Abschluss über die vorgegebenen Antworten) */
    const kasseMitBestellung = (speicher, korb) => {
      els = {};
      const c = {
        console, Promise, String, JSON, encodeURIComponent, setTimeout: (f) => setTimeout(f, 1), sessionStorage: speicher, korbAnfang: korb,
        $: (sel) => (sel === '#co-paypal-pruefen' ? els['co-paypal-pruefen'] || null : el(sel.slice(1))),
        document: { createElement: () => ({ hidden: false, addEventListener(t, f) { this.klick = f; } }) },
        kassenAnfrage: async (url, opts) => { P.anfragen.push(url); if (url === '/api/checkout') K.bodies.push(JSON.parse(opts.body)); return { ...(antworten.shift() || { ok: false, netz: true }) }; },
        kassenMeldung: (t) => { P.meldungen.push(t); }, getAuthHeaders: () => ({}), emailLokalFehler: () => '', offeneKlaeren: async () => 'neu',
        exportModel: async () => ({ buffer: new ArrayBuffer(8) }), saveCart: () => {}, refreshOrders: () => {}, gutscheinMelden: () => {}, pricing: () => null,
        warenkorbLieferzeit: () => ({ text: '5–8 Werktage' }), dankeZahlung: () => false, nichtAbgeschlossen: (g) => g, grundVon: (r, g) => g, abschlussOffen: () => '',
        paypalOhneBestellung: (g) => g, KEINE_VERBINDUNG: '', ADRESSFELDER: [], preisNeu: async () => {}, applyCoupon: async () => true, gutscheinWeg: () => {},
        empfehlungVergessen: () => {}, gutscheinOffen: () => false, gutscheinVorBestellen: async () => {},
      };
      vm.createContext(c);
      vm.runInContext([zeile(cj, 'const PAYPAL_OFFEN_KEY'), zeile(cj, 'const PAYPAL_PRUEFEN'), fnQuelle(cj, 'paypalOffenGemerkt'), zeile(cj, 'let { id: paypalEinzugOffen'),
        zeile(cj, 'let paypalPruefungLaeuft'), fnQuelle(cj, 'paypalOffenMerken'), fnQuelle(cj, 'paypalEinziehen'), fnQuelle(cj, 'zahlungPruefenKnopf'), fnQuelle(cj, 'bestellen'),
        'let cart = korbAnfang, coupon = null, partnerUeberschrieben = null, offeneKasse = null, kasseLaeuft = 0;', zeile(cj, 'const cartSig'), zeile(cj, 'const AENDERUNG_NICHT_DRIN'),
        fnQuelle(cj, 'cartPayload'), fnQuelle(cj, 'submitOrder'), fnQuelle(cj, 'ohneBestellte'),
        "function kassenDaten(payment, paypalOrderId = null) { return { customer: { name: 'Feld Name', email: 'feld@example.invalid' }, items: cartPayload(), payment, paypalOrderId, couponCode: null, expectedTotal: 24.8 }; }",
        'globalThis.offen = () => paypalEinzugOffen; globalThis.korb = () => cart; globalThis.dazu = (it) => { cart = [...cart, it]; };'].join('\n'), c, { filename: 'cart.js (Auszug mit submitOrder)' });
      return c;
    };
    const BEZAHLT = (n) => [{ ok: true, httpStatus: 200 }, { ok: true, orderId: `FS-261203-00000${n}`, accessKey: 'k', total: 24.8 }, { ok: true }, { ok: true, invoiceUrl: '/rechnung' }];
    const danke = async () => { for (let i = 0; i < 50 && !els['confirm-modal']?.gezeigt; i++) await sleep(10); return els['confirm-pay-hint']?.textContent || ''; };
    const nurA = (b) => JSON.stringify(b?.items?.map((it) => it.config)) === JSON.stringify([VASE_A.config]);
    // im offenen Tab: unklar → Vase B dazu → Knopf „Zahlung prüfen“
    const sp1 = tabSpeicher();
    ctx = kasseMitBestellung(sp1, [VASE_A]);
    K.bodies = [];
    await lauf([UNKLAR, UNKLAR], () => ctx.paypalEinziehen('PPKORB00000001'));
    ctx.dazu(VASE_B);
    await lauf(BEZAHLT(1), () => els['co-paypal-pruefen'].klick());
    let hinweis = await danke();
    check(nurA(K.bodies[0]) && P.anfragen.join(' ') === '/api/paypal/capture/PPKORB00000001 /api/checkout /api/order/FS-261203-000001/stl/0 /api/order/FS-261203-000001/complete'
      && JSON.stringify(ctx.korb().map((it) => it.config)) === JSON.stringify([VASE_B.config]) && /Deine Zahlung ist eingegangen/.test(hinweis)
      && hinweis.includes('Hinweis: Deine Bestellung gilt so') && hinweis.includes('Was nicht in dieser Bestellung ist, liegt weiter in deinem Warenkorb.') && sp1.getItem('formsam-paypal-einzug') === null,
    'Kasse: offener Einzug, danach Vase dazu, „Zahlung prüfen“ → Bestellung nur mit der bezahlten Vase, die neue bleibt im Warenkorb, Danke-Ansicht mit Hinweis', { body: K.bodies[0]?.items, anfragen: P.anfragen, korb: ctx.korb(), hinweis, meldungen: P.meldungen });
    // nach dem Neuladen: der Warenkorb (localStorage) hat die neue Vase schon, die Felder der Kasse sind leer → „Zahlungspflichtig bestellen“
    const sp2 = tabSpeicher();
    ctx = kasseMitBestellung(sp2, [VASE_A]);
    K.bodies = [];
    await lauf([UNKLAR, UNKLAR], () => ctx.paypalEinziehen('PPKORB00000002'));
    ctx = kasseMitBestellung(sp2, [VASE_A, VASE_B]);
    await lauf(BEZAHLT(2), () => ctx.bestellen());
    hinweis = await danke();
    check(nurA(K.bodies[0]) && K.bodies[0]?.customer?.email === 'feld@example.invalid' && JSON.stringify(ctx.korb().map((it) => it.config)) === JSON.stringify([VASE_B.config])
      && hinweis.includes('Was nicht in dieser Bestellung ist, liegt weiter in deinem Warenkorb.'),
    'Kasse nach dem Neuladen mit geändertem Warenkorb: Bestellung mit den gemerkten Daten, die neue Vase bleibt im Warenkorb, Danke-Ansicht mit Hinweis', { body: K.bodies[0], korb: ctx.korb(), hinweis });
    // unverändert (auch nach dem Neuladen mit leeren Feldern): Warenkorb leer, kein Hinweis
    const sp3 = tabSpeicher();
    ctx = kasseMitBestellung(sp3, [VASE_A]);
    K.bodies = [];
    await lauf([UNKLAR, UNKLAR], () => ctx.paypalEinziehen('PPKORB00000003'));
    ctx = kasseMitBestellung(sp3, [VASE_A]);
    await lauf(BEZAHLT(3), () => ctx.bestellen());
    hinweis = await danke();
    check(nurA(K.bodies[0]) && ctx.korb().length === 0 && /Deine Zahlung ist eingegangen/.test(hinweis) && !hinweis.includes('Hinweis:'),
      'Kasse: offener Einzug, Warenkorb unverändert → nach „Zahlung prüfen“ leer, Danke-Ansicht ohne Hinweis', { korb: ctx.korb(), hinweis });
    check(!/letztePaypalId|ersetzt:/.test(cj) && /if \(paypalEinzugOffen\) \{ paypalEinziehen\(paypalEinzugOffen, \{ nochmal: false \}\); return actions\.reject\(\); \}/.test(cj)
      && /onApprove: \(data\) => paypalEinziehen\(data\.orderID\)/.test(cj),
    'cart.js: keine ersetzte ID mehr; PayPal-Knopf prüft bei offenem Einzug dieselbe Zahlung statt eine neue zu beginnen; onApprove → paypalEinziehen');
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
