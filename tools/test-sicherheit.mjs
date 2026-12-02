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
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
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
];

let srv = null, log = '', BASE = '';
async function starte({ neu = false, vorher = null } = {}) {
  if (srv) { const weg = new Promise((r) => srv.once('exit', r)); srv.kill('SIGTERM'); await weg; srv = null; }
  if (neu) {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
    writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: 'test-sicherheit-admin', mail: { enabled: false }, coupons: COUPONS,
      empfehlung: { aktiv: false } }));
  }
  if (vorher) vorher();
  const port = await freierPort();
  log = '';
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1' } });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  BASE = `http://127.0.0.1:${port}`;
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
} catch (err) {
  fail++;
  console.log('❌ Abbruch:', err?.stack || err);
} finally {
  if (srv) { const weg = new Promise((r) => srv.once('exit', r)); srv.kill('SIGTERM'); await Promise.race([weg, sleep(3000)]); }
  rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
