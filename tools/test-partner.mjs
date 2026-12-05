#!/usr/bin/env node
// formsam — Prüfung Partner-Links und -Codes im Empfehlungsprogramm („Empfehlen & verdienen“, zwei Stufen, Fassung 2026-12-01).
//   node tools/test-partner.mjs   → Exit 0/1
//
// Eigene Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/test-partner/, freier Port, TRUST_PROXY=1 — jede Anfrage mit eigener
// erfundener Absenderadresse, außer bei den Bremsen) und Fake-SMTP in diesem Prozess. PayPal wird nie angesprochen: Client-ID ohne
// Secret, die Zahlungen stehen vorab im Capture-Speicher (wie test-kasse-ui), /api/paypal/* wird nie aufgerufen.
// Geprüft: Migration (Bestand mit aktivem Link → freigeschaltet mit Rabatt 0, idempotent, kaputte Felder, Überlauf alter Codes als
// Prüfsumme), neue Teilnahme ohne Link (auch nach Neustart), Freischalten (alle Fehler, eigener/zufälliger Code, Groß/Klein/Strich,
// eigener alter Code, Code eines gelöschten Kontos, Gutschein ⇄ Code in beide Richtungen), Mail (Fake-SMTP, Versand aus, Programm aus),
// Kasse (quote/checkout/complete: Rabatt wie %-Gutschein, Versand vor Gutschein, order.coupon.empfehlung, quelle, Rechnung und Mail ohne
// Namen, Provision nach Rabatt, Rabatt 0, Gutschein + Link, Selbst-Empfehlung über Konto/Mailbox, Aktion, nie userId), Abschluss nach
// „Freischaltung beenden“ (auch mit „Link für alle“) → 409 storniert, Storno aufheben gesperrt, PayPal (bezahlt: nie gebremst, kein
// Abbruch, Provision nur bei gültigem Link), Bremse, Konto (Zustimmung, Auszahlung, Teilnahme beenden, Link für alle), Ändern, Beenden,
// Mail senden, Datenauskunft, Kontolöschung, CSV, Admin-Übersicht und Kundenliste. Alle Personen und Firmendaten sind erfunden.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-partner');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-partner-admin';
const BASE = 'https://shop.example.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 900) : ''}`);
  return false;
}
const cent = (v) => Math.round((Number(v) + Math.sign(Number(v)) * 1e-9) * 100) / 100;
const E = await import(path.join(ROOT, 'lib/empfehlung.js'));

// ---------------------------------------------------------------------------
// Fake-SMTP und Mails lesen (wie test-mitmachen)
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
  const dec = (p) => (/base64/i.test(p.headers['content-transfer-encoding'] || '') ? Buffer.from(p.body.replace(/\s+/g, ''), 'base64').toString('utf8') : qp(p.body));
  const t = ps.find((p) => /^text\/plain/.test(p.headers['content-type'] || '') && !p.headers['content-disposition']);
  const h = ps.find((p) => /^text\/html/.test(p.headers['content-type'] || '') && !p.headers['content-disposition']);
  return { headers: top.headers, subject: decodeWords(top.headers.subject), text: t ? dec(t) : '', html: h ? dec(h) : '' };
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

// ---------------------------------------------------------------------------
// Shop-Instanz
// ---------------------------------------------------------------------------
const FIRMA = { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example',
  phone: '+49 30 1234567', kleinunternehmer: true, iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX', bank: 'Probebank' };
const FARBEN = [['elfenbein', 'Elfenbein', '#efe9dc', 'matt'], ['salbei', 'Salbei', '#9caf88', 'matt']].map(([id, name, hex, finish]) => ({ id, name, hex, finish, active: true, aufpreis: 0 }));
const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3, text: '', textSize: 7,
  textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein' };
const item = (qty = 1, cfg = {}) => ({ product: 'vase', qty, saucer: false, config: { ...VASE, ...cfg }, color: cfg.color || 'elfenbein', colorName: 'Elfenbein', code: null });
const settingsStart = (smtpPort) => ({
  adminKey: ADMIN, wartung: { aktiv: false }, company: FIRMA, shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' }, colors: FARBEN,
  legal: { hoster: 'Probe-Hosting GmbH, Serverweg 1, 10115 Berlin', serverOrt: 'Berlin (Deutschland)', avVertrag: true, mailVersand: 'eigen' },
  // Versandfrei ab 60 €: drei Vasen (Staffel) liegen knapp darüber — mit Partner-Rabatt darunter (Versandfreigrenze vor dem Gutschein)
  pricing: { currency: 'EUR', vase: { single: 24.9, discounts: [{ qty: 2, off: 10 }, { qty: 3, off: 15 }] }, eierbecher: { single: 9.9, untersetzer: 4.9, discounts: [] },
    shipping: { flat: 4.9, freeFrom: 60 }, gravur: 3, muster: { lamellen: 3 }, farbschrift: 2, volumen: { prozent: 60, euro: 0 } },
  coupons: [{ code: 'ZEHN', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: true },
    { code: 'ZWOELF', type: 'percent', value: 12.5, minOrder: 0, active: true, mitAktion: true },
    { code: 'GH-TEST-AAAA', type: 'fixed', value: 500, minOrder: 0, active: true, mitAktion: true, guthaben: true, note: 'Guthaben zum Testen' }],
  paypal: { enabled: true, sandbox: true, clientId: 'test-ohne-verbindung', secret: '' },
  empfehlung: { aktiv: true, prozent: 10, prozentGalerie: 15, halteTage: 0, mindestAuszahlung: 1 },   // linkFuerAlle fehlt → aus (Vorgabe)
  mail: { enabled: true, host: '127.0.0.1', port: smtpPort, secure: 'none', user: 'shop', pass: 'pw', from: 'shop@formsam.example', fromName: 'formsam',
    replyTo: 'hallo@formsam.example', adminTo: 'admin@formsam.example', adminCopy: false, autoStatusMails: false, publicUrl: BASE },
});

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
const neueIp = () => `198.51.${100 + ((ipNr >> 8) & 63)}.${(ipNr++ & 255)}`;
async function req(method, p, body, headers = {}) {
  const h = { 'x-forwarded-for': headers['x-forwarded-for'] || neueIp(), ...headers }; let data;
  if (Buffer.isBuffer(body)) { data = body; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), text, json };
}
const admin = (method, p, body, headers = {}) => req(method, p, body, { 'x-admin-key': ADMIN, ...headers });
const als = (k) => (method, p, body, headers = {}) => req(method, p, body, { 'x-auth': k.token, ...headers });
const lies = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));
const order = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const warte = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(80); } return false; };
const imLog = (re) => warte(() => re.test(logText), 4000);
const mailsAn = (adr) => smtp.got.filter((m) => m.rcpts.includes(adr));
const empfVon = (id) => lies('users.json').users.find((u) => u.id === id)?.empfehlung;
const rev = async () => (await admin('GET', '/api/admin/data')).json.settings.rev;
const einstellen = async (e) => admin('POST', '/api/admin/empfehlung/einstellungen', { baseRev: await rev(), einstellungen: e });
const setze = async (patch) => admin('POST', '/api/admin/settings', { baseRev: await rev(), ...patch });
function miniStl() {
  const b = Buffer.alloc(134); b.write('test-stl', 0, 'ascii'); b.writeUInt32LE(1, 80);
  [0, 0, 1, 0, 0, 0, 10, 0, 0, 0, 10, 0].forEach((v, i) => b.writeFloatLE(v, 84 + i * 4));
  return b;
}
let kundeNr = 1;
const kunde = (extra = {}) => ({ name: 'Erika Beispiel', email: `kunde${kundeNr++}@example.test`, street: 'Beispielweg 3', zip: '12345', city: 'Beispielstadt', note: '', ...extra });
const quote = (items, couponCode, headers = {}) => req('POST', '/api/quote', { items, couponCode }, headers);
/** Kasse (Vorkasse) → Antwort; expectedTotal aus /api/quote mit derselben IP und demselben Konto */
async function kasse(items, { couponCode = null, customer = kunde(), headers = {}, extra = {} } = {}) {
  const q = await quote(items, couponCode, headers);
  return req('POST', '/api/checkout', { customer, items, payment: 'vorkasse', paypalOrderId: null, couponCode, beschaffenheit: true, mitSchluessel: true, kasseStand: 3,
    expectedTotal: q.json?.total, expectedLieferzeit: '5–8 Werktage', ...extra }, headers);
}
async function hochladen(co) { for (let i = 0; i < co.itemCount; i++) await req('PUT', `/api/order/${co.orderId}/stl/${i}`, miniStl(), { 'x-order-key': co.accessKey }); }
const abschliessen = (co) => req('POST', `/api/order/${co.orderId}/complete`, {}, { 'x-order-key': co.accessKey });
async function bestellung(items, opts = {}) {
  const co = await kasse(items, opts);
  if (!co.json?.ok) throw new Error(`Kasse: ${co.status} ${co.text.slice(0, 300)}`);
  await hochladen(co.json);
  const c = await abschliessen(co.json);
  if (c.status !== 200) throw new Error(`Abschluss: ${c.status} ${c.text.slice(0, 300)}`);
  return co.json;
}
/** Konto anlegen und (optional) die E-Mail-Adresse bestätigen → { token, email, id, name } */
async function konto(name, email, { bestaetigen = true } = {}) {
  const r = await req('POST', '/api/auth/register', { name, email, password: 'geheim-pruef-123' });
  if (!r.json?.ok) throw new Error(`Registrierung ${email}: ${r.status} ${r.text}`);
  const k = { token: r.json.token, email, name };
  k.id = lies('users.json').users.find((u) => u.email === email)?.id;
  if (bestaetigen) {
    let link = '';
    await warte(() => { link = mailsAn(email).map((m) => m.text.match(/verify=([A-Za-z0-9_-]+)/)?.[1]).find(Boolean) || ''; return !!link; }, 10000);
    const v = await req('POST', '/api/auth/verify', { token: link }, { 'x-auth': k.token });
    if (!v.json?.ok) throw new Error(`Bestätigung ${email}: ${v.text}`);
  }
  return k;
}
const mitmachen = async (k, alias) => (await als(k)('POST', '/api/auth/empfehlung/start', { alias, bedingungen: true })).json;
const freischalten = (body) => admin('POST', '/api/admin/empfehlung/freischalten', body);
const pruef = (code, headers = {}) => req('GET', `/api/empfehlung/${encodeURIComponent(code)}`, undefined, headers);

// ---------------------------------------------------------------------------
// Bestand von vor den Partner-Links (users.json einer älteren Fassung)
// ---------------------------------------------------------------------------
const ALT = '2026-11-29T10:00:00.000Z';
const altKonto = (id, name, email, empfehlung) => ({ id, name, email, salt: 'x', hash: 'x', address: null, createdAt: ALT, emailVerifiedAt: ALT, ...(empfehlung ? { empfehlung } : {}) });
const UEBERLAUF = Array.from({ length: 55 }, (_, i) => `ALT${String(i).padStart(4, '0')}X`);
const BESTAND = [
  altKonto('u-alt-aktiv', 'Alma Altbestand', 'alma@example.test', { code: 'AKTVQR2', aktiv: true, prozent: null, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', alias: 'Alma', gesperrt: false }),
  altKonto('u-alt-ende', 'Bea Beendet', 'bea@example.test', { code: 'ENDEQR2', aktiv: false, prozent: null, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', alias: 'Bea', gesperrt: false, beendetAt: ALT }),
  altKonto('u-alt-sperre', 'Gero Gesperrt', 'gero@example.test', { code: 'SPRRQR2', aktiv: true, prozent: 12, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', alias: 'Gero', gesperrt: true, gesperrtAt: ALT }),
  altKonto('u-kaputt', 'Kai Kaputt', 'kai@example.test', { code: 'KPTTQR2', aktiv: true, prozent: null, beigetretenAt: ALT, bedingungenFassung: '', alias: 'Kai', gesperrt: false,
    partner: 'kaputt', alteCodes: ['x', 'ABCDEFG', 'abcdefg', 123], zustimmungAt: 'irgendwann', codeEigen: 'ja' }),
  altKonto('u-ueberlauf', 'Uwe Überlauf', 'uwe@example.test', { code: 'UEBRQR2', aktiv: false, prozent: null, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', alias: 'Uwe', gesperrt: false, beendetAt: ALT, alteCodes: UEBERLAUF }),
  // beschädigte Freischaltungen und Teilnahmen (Gegenprüfung 01.12.2026): Rabatt außerhalb 0–50, partner {}, Liste/Text statt Objekt,
  // aktiv ohne Code
  altKonto('u-j-rabatt', 'Jana Rabatt', 'jana@example.test', { code: 'JFNFQR2', aktiv: true, prozent: null, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', zustimmungAt: ALT, alias: 'Jana', gesperrt: false,
    partner: { seit: ALT, von: 'Inhaber', rabatt: 1e9, mitAktion: true, mailAt: null } }),
  altKonto('u-j-leer', 'Jo Leer', 'jo@example.test', { code: 'JVIERQ2', aktiv: true, prozent: null, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', zustimmungAt: ALT, alias: 'Jo', gesperrt: false, partner: {} }),
  altKonto('u-j-liste', 'Jens Liste', 'jens@example.test', []),
  altKonto('u-j-text', 'Jule Text', 'jule@example.test', 'kaputt'),
  altKonto('u-j-ohne', 'Jakob Ohnecode', 'jakob@example.test', { code: null, aktiv: true, prozent: null, beigetretenAt: ALT, bedingungenFassung: '2026-11-29', alias: 'Jakob', gesperrt: false }),
];
const SESSIONS = { 'tok-alma': { userId: 'u-alt-aktiv', createdAt: Date.now() }, 'tok-kai': { userId: 'u-kaputt', createdAt: Date.now() } };
const ALMA = { token: 'tok-alma', id: 'u-alt-aktiv', email: 'alma@example.test' }, KAI = { token: 'tok-kai', id: 'u-kaputt', email: 'kai@example.test' };

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  smtp = await fakeSmtp();
  port = await freePort();
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(settingsStart(smtp.port), null, 2));
  writeFileSync(path.join(DATA, 'users.json'), JSON.stringify({ users: BESTAND }, null, 2));
  writeFileSync(path.join(DATA, 'sessions.json'), JSON.stringify(SESSIONS));
  await start();

  console.log('\n— Migration: Bestand von vor den Partner-Links');
  check(await imLog(/2 Teilnahme\(n\) von vor den Partner-Links übernommen – ihr Link bleibt/), 'Protokoll: 2 aktive Teilnahmen übernommen (auch die gesperrte)', logText.slice(-600));
  let alma = empfVon('u-alt-aktiv'), bea = empfVon('u-alt-ende'), gero = empfVon('u-alt-sperre'), kai = empfVon('u-kaputt'), uwe = empfVon('u-ueberlauf');
  check(alma?.partner?.bestand === true && alma.partner.rabatt === 0 && alma.partner.mitAktion === false && alma.partner.seit === ALT && alma.zustimmungAt === ALT && alma.code === 'AKTVQR2',
    'aktive Teilnahme → freigeschaltet (Bestand, Rabatt 0), gilt als zugestimmt (Zeitpunkt der Teilnahme)', alma);
  check(bea?.partner === null && bea.zustimmungAt === ALT && gero?.partner?.bestand === true && gero.gesperrt === true, 'beendete → partner null; gesperrte aktive → freigeschaltet (Entsperren gibt den Link zurück)', { bea, gero });
  check(kai?.partner === null && kai.zustimmungAt === null && JSON.stringify(kai.alteCodes) === '["ABCDEFG"]' && !('codeEigen' in kai) && /Konto u-kaputt: Freischaltung unlesbar/.test(logText),
    'kaputte Felder normalisiert (partner, zustimmungAt, alteCodes, codeEigen) mit Warnung — Start klappt', kai);
  const altHashes = existsSync(path.join(DATA, 'empfehlung-codes-alt.json')) ? lies('empfehlung-codes-alt.json') : null;
  check(uwe?.alteCodes?.length === 50 && uwe.alteCodes[0] === 'ALT0005X' && altHashes?.hashes?.length === 5 && altHashes.schluessel.length >= 16 && !JSON.stringify(altHashes).includes('ALT0000X'),
    'mehr als 50 alte Codes: die ältesten 5 als Prüfsumme (HMAC, kein Klartext) gesperrt', { n: uwe?.alteCodes?.length, h: altHashes?.hashes?.length });
  check((await pruef('AKTVQR2')).json?.gueltig === true && (await pruef('akt-vqr2')).json?.gueltig === true && (await pruef('SPRRQR2')).json?.gueltig === false && (await pruef('ENDEQR2')).json?.gueltig === false,
    'Prüfroute: Bestand-Link gilt weiter (auch klein mit Strich), gesperrt/beendet nicht');
  // Beschädigte Daten: nie der Höchstrabatt, {} ist keine Freischaltung, Liste/Text ist keine Teilnahme, ohne Code kein Bestand
  const jana = empfVon('u-j-rabatt'), jo = empfVon('u-j-leer');
  const pJana = (await pruef('JFNFQR2')).json, qJana = (await quote([item(1)], 'JFNFQR2')).json;
  check(jana?.partner?.rabatt === 0 && jana.partner.mitAktion === false && jana.partner.seit === ALT && /Konto u-j-rabatt: Rabatt der Freischaltung unlesbar \(1000000000\) – auf 0 % gesetzt/.test(logText)
    && pJana?.gueltig === true && pJana.rabatt === 0 && pJana.mitAktion === false && qJana?.coupon === null && qJana.empfehlung?.code === 'JFNFQR2' && qJana.empfehlung.rabatt === 0,
  'Rabatt 1e9 → 0 % mit Warnung (Kasse: nur Zuordnung, kein Abzug — nie 50 %)', { jana: jana?.partner, pJana, coupon: qJana?.coupon });
  check(jo?.partner === null && /Konto u-j-leer: Freischaltung unlesbar/.test(logText) && (await pruef('JVIERQ2')).json?.gueltig === false, 'partner {} → keine Freischaltung (Warnung), Code ungültig', jo);
  check(empfVon('u-j-liste') === null && empfVon('u-j-text') === null && /Konto u-j-liste: Teilnahme unlesbar \(Liste\) – entfernt/.test(logText) && /Konto u-j-text: Teilnahme unlesbar \(string\) – entfernt/.test(logText),
    'empfehlung als Liste bzw. Text → null mit Warnung (keine Teilnahme)');
  const ueb = (await admin('GET', '/api/admin/empfehlung')).json;
  check(!ueb.teilnehmer.some((t) => ['u-j-liste', 'u-j-text'].includes(t.userId)), 'Admin: Liste/Text erscheinen nicht als Teilnehmer');
  check(empfVon('u-j-ohne')?.partner === null && (await pruef('JAKOB')).json?.gueltig === false, 'aktiv ohne Code → kein Bestand (hatte nie einen Link)', empfVon('u-j-ohne'));
  let rj = await freischalten({ userId: 'u-j-liste', code: 'janzwei', mail: false });
  check(rj.status === 200 && empfVon('u-j-liste')?.code === 'JANZWEI' && empfVon('u-j-liste')?.partner?.seit && (await pruef('JANZWEI')).json?.gueltig === true, 'Freischalten auf einem Konto mit beschädigter Teilnahme: wird ein Objekt und gespeichert', rj.json?.partner);
  let k = (await als(ALMA)('GET', '/api/auth/empfehlung')).json;
  check(k?.teilnahme?.linkOk === true && k.teilnahme.code === 'AKTVQR2' && k.teilnahme.codeAnzeige === 'AKT-VQR2' && k.teilnahme.partner?.rabatt === 0 && k.teilnahme.zustimmung?.offen === false && k.programm.linkFuerAlle === false,
    'Konto Bestand: Link und Code wie bisher (AKT-VQR2), Rabatt 0, Zustimmung erledigt', k?.teilnahme);
  // Neue Teilnahme vor dem Neustart: bleibt ohne Link (partner: null ausdrücklich)
  const nora = await konto('Nora Neu', 'nora@example.test');
  const n1 = await mitmachen(nora, 'Nora');
  check(n1?.teilnahme?.aktiv === true && n1.teilnahme.linkOk === false && n1.teilnahme.code === null && n1.teilnahme.link === null && /^[A-HJKMNP-Z2-9]{7}$/.test(n1.teilnahme.kennung)
    && empfVon(nora.id).partner === null && !!empfVon(nora.id).zustimmungAt, 'neue Teilnahme (Vorgabe): nur Galerie-Teil — kein Link, kein Code, Kennung, partner null, zugestimmt', n1?.teilnahme);
  check((await pruef(n1.teilnahme.kennung)).json?.gueltig === false, 'Kennung einer Teilnahme ohne Freischaltung gilt nicht als Code');
  const vorher = JSON.stringify(lies('users.json').users.map((u) => u.empfehlung || null));
  await stop(); await start();
  await sleep(300);
  check(!/von vor den Partner-Links übernommen/.test(logText) && !/beim Start vervollständigt/.test(logText) && JSON.stringify(lies('users.json').users.map((u) => u.empfehlung || null)) === vorher,
    'Neustart: Migration idempotent — nichts geändert, keine Protokollzeile');
  check((await als(nora)('GET', '/api/auth/empfehlung')).json?.teilnahme?.linkOk === false, 'neue Teilnahme bleibt nach dem Neustart ohne Link (wird nie „Bestand“)');
  check((await pruef('JANZWEI')).json?.gueltig === true && !/Teilnahme unlesbar|Freischaltung unlesbar|Rabatt der Freischaltung unlesbar/.test(logText),
    'nach dem Neustart: Freischaltung des vorher beschädigten Kontos gilt weiter, keine neuen Warnungen');

  console.log('\n— Freischalten: Fehler');
  const mia = await konto('Mia Muster', 'mia.muster@gmail.com');
  const ute = await konto('Ute Unbestätigt', 'ute@example.test', { bestaetigen: false });
  const paul = await konto('Paul Partner', 'paul@example.test');
  const lena = await konto('Lena Code', 'lena@example.test');
  await mitmachen(paul, 'Paul');
  const paulKennung = empfVon(paul.id).code;
  const fehler = [
    [{ userId: 'gibt-es-nicht' }, 404, null, null],
    [{ userId: ute.id }, 409, 'email', /noch nicht bestätigt/],
    [{ userId: 'u-alt-sperre' }, 409, 'gesperrt', /gesperrt/],
    [{ userId: 'u-alt-aktiv' }, 409, 'schon', /Schon freigeschaltet/],
    [{ userId: mia.id, code: 'MIA_10' }, 400, null, /4 bis 20 Zeichen/],
    [{ userId: mia.id, code: 'GH12' }, 400, null, /reserviert/],
    [{ userId: mia.id, code: '12345' }, 400, null, /mindestens ein Buchstabe/],
    [{ userId: mia.id, code: 'akt-vqr2' }, 409, 'belegt', /hatte oder hat schon jemand/],
    [{ userId: mia.id, code: 'ALT0001X' }, 409, 'belegt', /hatte oder hat schon jemand/],   // nur noch als Prüfsumme (Überlauf)
    [{ userId: mia.id, code: 'abcdefg' }, 409, 'belegt', /hatte oder hat schon jemand/],    // alter Code eines anderen Kontos
    [{ userId: mia.id, code: 'zehn' }, 409, 'belegt', /gibt es schon als Gutschein/],
    [{ userId: mia.id, code: 'gh-test-aaaa' }, 400, null, /reserviert/],
    [{ userId: mia.id, alias: 'formsam Team' }, 400, null, /geht hier nicht/],
    [{ userId: mia.id, prozent: 60 }, 400, null, /Provision: Prozent zwischen 0 und 50/],
    [{ userId: mia.id, rabatt: 51 }, 400, null, /Rabatt für Besteller: Prozent zwischen 0 und 50/],
    [{ userId: mia.id, mitAktion: 'ja' }, 400, null, /Mit Aktion kombinierbar/],
  ];
  const falsch = [];
  for (const [body, status, code, re] of fehler) {
    const r = await freischalten(body);
    if (r.status !== status || (code && r.json?.code !== code && r.json?.feld !== code) || (re && !re.test(r.json?.error || ''))) falsch.push([body, r.status, r.json]);
  }
  check(!falsch.length && !empfVon(mia.id), 'Freischalten: 404, unbestätigt, gesperrt, schon, Code (Form, GH/GS, Ziffern, belegt aktuell/Überlauf/alt, Gutschein), Anzeigename, Provision, Rabatt, Aktion → Fehler, nichts gespeichert', falsch);
  check(empfVon('u-alt-sperre').partner?.bestand === true && (await freischalten({ userId: mia.id, code: 'zehn' })).json?.feld === 'code', 'Fehler nennen das Feld (für die Markierung im Dialog)');

  console.log('\n— Freischalten: neue Teilnahme mit eigenem Code und Rabatt, Mail');
  let r = await freischalten({ userId: mia.id, code: ' mia-10 ', alias: 'Mia Partnerin', rabatt: 10, mitAktion: false });
  const pm = r.json?.partner;
  check(r.status === 200 && pm?.code === 'MIA10' && pm.codeAnzeige === 'MIA10' && pm.link === `${BASE}/?ref=MIA10` && pm.rabatt === 10 && pm.mitAktion === false && pm.linkGueltig === true
    && ['wartet', 'gesendet'].includes(r.json.mail?.status), 'Mia freigeschaltet: Code MIA10 (Normalform), Link, Rabatt 10 %, Mail unterwegs', [r.status, pm, r.json?.mail]);
  let em = empfVon(mia.id);
  check(em?.aktiv === true && em.codeEigen === true && em.code === 'MIA10' && em.zustimmungAt === null && em.bedingungenFassung === '' && em.partner?.von === 'Inhaber' && em.partner.rabatt === 10
    && em.alias === 'Mia Partnerin' && em.prozent === null, 'users.json: Teilnahme angelegt (Zustimmung offen), Freischaltung mit Admin-Name', em);
  check(await imLog(new RegExp(`Konto ${mia.id} von „Inhaber“ freigeschaltet \\(neue Teilnahme, Code MIA10, Rabatt 10 %, Satz Standard, Mail (wartet|gesendet)\\)`)), 'Protokoll nennt Admin, Code, Rabatt, Satz, Mail');
  await warte(() => mailsAn('mia.muster@gmail.com').some((m) => /Empfehlungslink/.test(m.subject)), 8000);
  const mm = mailsAn('mia.muster@gmail.com').find((m) => /Empfehlungslink/.test(m.subject));
  check(mm && mm.subject === 'Dein persönlicher Empfehlungslink bei formsam' && mm.text.includes(`${BASE}/?ref=MIA10`) && mm.text.includes('Dein Code: MIA10') && /10 % Rabatt auf den Preis der Vasen/.test(mm.text.replace(/ /g, ' '))
    && /nicht zusammen mit einer laufenden Aktion/.test(mm.text) && /Bevor wir dir etwas auszahlen können/.test(mm.text) && mm.text.includes(`${BASE}/mitmachen`) && /„Anzeige“/.test(mm.text)
    && /30 Tage|sobald die Bestellung bezahlt und versendet ist/.test(mm.text) && mm.text.includes('1,00') && !/undefined|NaN/.test(mm.text + mm.html), 'Mail im Fake-SMTP: Link, Code, Rabatt, Aktion, Zustimmung, Haltefrist, Mindestbetrag, /mitmachen, Werbung', mm?.text?.slice(0, 900));
  check(!!empfVon(mia.id).partner.mailAt, 'partner.mailAt gesetzt');
  r = await pruef('mia-10');
  check(r.json?.gueltig === true && r.json.code === 'MIA10' && r.json.alias === '' && r.json.rabatt === 10 && r.json.mitAktion === false,
    'Prüfroute: MIA10 gültig mit Rabatt (sofort aktiv, ohne Zustimmung) — Anzeigename erst nach der Zustimmung (bis dahin nur der Code)', r.json);
  check(/Sobald du zugestimmt hast, sehen Bestellende in Warenkorb und Kasse „Empfohlen von Mia Partnerin“ – bis dahin nur deinen Code\./.test(mm?.text || ''), 'Mail: Anzeigename erst nach der Zustimmung', mm?.text?.slice(0, 1200));
  // Paul (nimmt teil, nur Galerie) — leer = behält seine Kennung als Code, Rabatt 0
  r = await freischalten({ userId: paul.id, mail: false });
  check(r.status === 200 && r.json.partner.code === paulKennung && r.json.mail === null && empfVon(paul.id).zustimmungAt && empfVon(paul.id).partner.rabatt === 0 && !empfVon(paul.id).codeEigen,
    'Paul (schon Teilnehmer): leerer Code → behält seinen Code, Rabatt 0, ohne Mail, Zustimmung bleibt', r.json?.partner);
  // Mail-Versand aus → Status „deaktiviert“, Link und Code stehen in der Antwort
  await setze({ mail: { ...lies('settings.json').mail, pass: '', enabled: false } });
  r = await freischalten({ userId: lena.id, code: 'LENA5', rabatt: 5, mitAktion: true });
  check(r.status === 200 && r.json.mail?.status === 'deaktiviert' && r.json.partner.link === `${BASE}/?ref=LENA5` && r.json.partner.code === 'LENA5' && !empfVon(lena.id).partner.mailAt,
    'Mail aus: Status „deaktiviert“, Link und Code in der Antwort (zum Weitergeben), mailAt leer', r.json?.mail);
  await setze({ mail: { ...lies('settings.json').mail, pass: '', enabled: true } });
  // Programm aus: Freischalten geht (vorbereiten), keine Mail, Hinweis; „Mail senden“ → 409
  const otto = await konto('Otto Offline', 'otto@example.test');
  await einstellen({ aktiv: false });
  const vorOtto = mailsAn('otto@example.test').length;
  r = await freischalten({ userId: otto.id, code: 'OTTO7' });
  const rm = await admin('POST', '/api/admin/empfehlung/partner-mail', { userId: otto.id });
  check(r.status === 200 && r.json.mail === null && /Programm ist gerade aus/.test(r.json.hinweis || '') && r.json.partner.linkGueltig === false && rm.status === 409 && rm.json?.code === 'aus',
    'Programm aus: Freischalten ohne Mail mit Hinweis, Link gilt noch nicht; „Mail senden“ → 409', [r.json?.hinweis, rm.json]);
  await einstellen({ aktiv: true });
  await sleep(300);
  check(mailsAn('otto@example.test').length === vorOtto, 'Programm aus: keine Mail an Otto');
  r = await admin('POST', '/api/admin/empfehlung/partner-mail', { userId: otto.id });
  check(r.status === 200 && ['wartet', 'gesendet'].includes(r.json?.mail?.status) && await warte(() => mailsAn('otto@example.test').some((m) => /Empfehlungslink/.test(m.subject))), '„Mail senden“ bei laufendem Programm', r.json);

  console.log('\n— Gutschein ⇄ Empfehlungscode (beide Richtungen)');
  const cps = lies('settings.json').coupons;
  r = await setze({ coupons: [...cps, { code: 'mia_10', type: 'percent', value: 5, minOrder: 0, active: true }] });
  const r2 = await setze({ coupons: [...cps, { code: 'ALT0002X', type: 'percent', value: 5, minOrder: 0, active: true }] });
  const r3 = await setze({ coupons: [...cps, { code: 'abcdefg', type: 'fixed', value: 5, minOrder: 0, active: false }] });
  check(r.status === 400 && /MIA_10.*gibt es schon als Empfehlungscode/.test(r.json?.error || '') && r2.status === 400 && r3.status === 400 && lies('settings.json').coupons.length === cps.length,
    'neuer Gutschein mit einem (auch früheren/gelöschten) Empfehlungscode → 400 (ohne -, _ und Groß/Klein verglichen)', [r.json?.error, r2.json?.error]);
  r = await setze({ coupons: [...cps, { code: 'SOMMER5', type: 'percent', value: 5, minOrder: 0, active: true }] });
  check(r.status === 200 && (await freischalten({ userId: nora.id, code: 'sommer-5' })).json?.code === 'belegt', 'freier Gutschein-Code geht; danach ist er für Partner belegt');
  r = await setze({ coupons: lies('settings.json').coupons });
  check(r.status === 200, 'bestehende Gutscheine werden beim Speichern nicht neu geprüft');

  console.log('\n— Kasse: Partner-Code mit Rabatt');
  const ip0 = neueIp();
  const q1 = await quote([item(1)], 'mia-10', { 'x-forwarded-for': ip0 });
  check(q1.json?.coupon?.code === 'MIA10' && q1.json.coupon.type === 'percent' && q1.json.coupon.value === 10 && q1.json.coupon.empfehlung === true && q1.json.coupon.off === 2.49 && q1.json.couponValid === true
    && q1.json.couponError === null && q1.json.empfehlung?.alias === '' && q1.json.empfehlung.rabatt === 10 && !q1.text.includes(mia.id) && !q1.text.includes('Mia Partnerin') && !('userId' in (q1.json.empfehlung || {})),
  'quote: Code „mia-10“ → Gutschein MIA10 −10 % (2,49 €), Zuordnung ohne Anzeigename (Zustimmung offen), nie die Konto-ID', q1.json);
  // Rundung wie ein normaler %-Gutschein (derselbe Zweig): 10 % und 12,5 % auf verschiedene Warenkörbe
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: lena.id, rabatt: 12.5 });
  const koerbe = [[item(1)], [item(2)], [item(3)], [item(1), item(2, { pattern: 'wellen' })], [item(1, { height: 210 })], [item(5, { pattern: 'lamellen' })], [item(1, { text: 'Hallo' }), item(3, { height: 120 })]];
  const abw = [];
  for (const kb of koerbe) {
    for (const [p, g] of [['MIA10', 'ZEHN'], ['LENA5', 'ZWOELF']]) {
      const a = (await quote(kb, p)).json, b = (await quote(kb, g)).json;
      if (a?.coupon?.off !== b?.coupon?.off || a.total !== b.total) abw.push([p, a?.coupon?.off, b?.coupon?.off, a?.subtotal]);
    }
  }
  check(!abw.length, 'Rundung: Partner-Rabatt = %-Gutschein mit gleichem Satz (10 % und 12,5 %, auch bei halben Cent)', abw);
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: lena.id, rabatt: 5 });
  const q3 = (await quote([item(3)], 'MIA10')).json;
  check(q3.subtotal >= 60 && cent(q3.subtotal - q3.coupon.off) < 60 && q3.shipping === 0 && q3.total === cent(q3.subtotal - q3.coupon.off), 'Versandfreigrenze vor dem Rabatt (wie bei Gutscheinen)', q3);
  const co1 = await kasse([item(1), item(2, { pattern: 'wellen' })], { couponCode: 'mia-10' });
  check(co1.status === 200, 'Kasse mit „mia-10“ angelegt', co1.json);
  await hochladen(co1.json);
  check((await abschliessen(co1.json)).status === 200, 'Abschluss (Vorkasse) mit Partner-Rabatt');
  let o = order(co1.json.orderId);
  check(o.coupon?.code === 'MIA10' && o.coupon.empfehlung === true && o.coupon.value === 10 && o.empfehlung?.code === 'MIA10' && o.empfehlung.userId === mia.id && o.empfehlung.quelle === 'code' && !o.coupon.guthaben,
    'Bestellung: coupon { MIA10, empfehlung: true }, empfehlung { code, userId, quelle: code }', { c: o.coupon, e: o.empfehlung });
  const summe = o.lines.reduce((s, l) => s + l.line, 0);
  check(o.provisionen?.length === 2 && o.provisionen.every((p) => p.art === 'link' && p.userId === mia.id && p.prozent === 10 && p.code === 'MIA10')
    && cent(o.provisionen.reduce((s, p) => s + p.basis, 0)) === cent(summe - o.coupon.off), 'Provision: Link-Satz auf den Preis nach dem Rabatt (Σ Grundlage = Vasen − Rabatt)', o.provisionen);
  const rech = readFileSync(path.join(ORDERS, o.orderId, 'rechnung.html'), 'utf8');
  check(rech.includes('MIA10') && !rech.includes('Mia Partnerin') && !/Empfohlen|Empfehl/i.test(rech), 'Rechnung: Zeile „Gutschein MIA10“, ohne Namen der empfehlenden Person');
  await warte(() => mailsAn(o.customer.email).length > 0, 8000);
  const best = mailsAn(o.customer.email)[0];
  check(best && best.text.includes('MIA10') && !/Mia Partnerin|Empfohlen|Empfehl/i.test(best.text + best.html), 'Bestellbestätigung: Gutschein MIA10, kein Name, keine Empfehlung', best?.subject);

  console.log('\n— Kasse: Rabatt 0, Gutschein + Link, Selbst-Empfehlung');
  const qP = (await quote([item(1)], paulKennung.toLowerCase())).json;
  check(qP.coupon === null && qP.couponValid === false && qP.couponError === null && qP.empfehlung?.code === paulKennung && qP.empfehlung.rabatt === 0 && qP.empfehlung.alias === 'Paul',
    'Rabatt 0: kein Gutschein, kein Fehler, nur Zuordnung (Feld frei für einen Gutschein)', qP);
  let b = await bestellung([item(1)], { couponCode: paulKennung });
  o = order(b.orderId);
  check(!o.coupon && o.empfehlung?.code === paulKennung && o.empfehlung.quelle === 'code' && o.provisionen?.[0]?.userId === paul.id, 'Rabatt-0-Code im Feld (älterer Tab): Bestellung ohne Gutschein, zugeordnet (quelle code)', o.empfehlung);
  b = await bestellung([item(1)], { extra: { empfehlung: paulKennung, empfehlungQuelle: 'code' } });
  check(order(b.orderId).empfehlung?.quelle === 'code' && !order(b.orderId).coupon, 'getippter Rabatt-0-Code als gemerkte Zuordnung (empfehlungQuelle code) → quelle code');
  b = await bestellung([item(1)], { couponCode: 'ZEHN', extra: { empfehlung: 'MIA10' } });
  o = order(b.orderId);
  check(o.coupon?.code === 'ZEHN' && !o.coupon.empfehlung && o.empfehlung?.code === 'MIA10' && o.empfehlung.quelle === 'link', 'normaler Gutschein + Link einer Person mit Rabatt → Gutschein gilt, Zuordnung über den Link (quelle link)', { c: o.coupon, e: o.empfehlung });
  const qS = (await quote([item(1)], 'MIA10', { 'x-auth': mia.token })).json;
  check(qS.coupon === null && /„MIA10“ ist dein eigener Empfehlungscode/.test(qS.couponError || '') && qS.empfehlung === null, 'eigener Code (angemeldet) in der Vorschau: Meldung, kein Rabatt, keine Zuordnung', qS);
  const qM = (await req('POST', '/api/quote', { items: [item(1)], couponCode: 'MIA10', email: 'mia.muster@gmail.com' })).json;
  check(qM.coupon?.code === 'MIA10' && !/eigener|gehört/.test(qM.couponError || ''), 'Vorschau ohne Konto: die E-Mail-Adresse verrät nicht, wem der Code gehört (kein Orakel)', qM);
  const selbst = [];
  for (const email of ['mia.muster@gmail.com', 'miamuster+geschenk@googlemail.com', 'M.I.A.Muster@gmail.com']) {
    const x = await kasse([item(1)], { couponCode: 'MIA10', customer: kunde({ email }) });
    if (x.status !== 400 || x.json?.code !== 'gutschein' || !/gilt nicht für Bestellungen der Person, der er gehört/.test(x.json?.error || '')) selbst.push([email, x.status, x.json]);
  }
  const xk = await kasse([item(1)], { couponCode: 'MIA10', headers: { 'x-auth': mia.token }, customer: kunde() });
  check(!selbst.length && xk.status === 400 && /dein eigener Empfehlungscode/.test(xk.json?.error || ''), 'Kasse: eigener Code über Mailbox (+Zusatz, Gmail-Punkte) bzw. Konto → 400 gutschein, keine Bestellung', [selbst, xk.json]);

  console.log('\n— Kasse: Aktion');
  const jetzt = Date.now();
  await setze({ aktionen: [{ name: 'Wellenwoche', prozent: 20, start: new Date(jetzt - 3600e3).toISOString(), ende: new Date(jetzt + 3600e3).toISOString(), produkte: 'alle', muster: ['wellen'], mengenrabatt: false, aktiv: true }] });
  const qA = (await quote([item(1, { pattern: 'wellen' })], 'MIA10')).json;
  check(qA.coupon === null && qA.couponError === 'Der Rabatt von „MIA10“ gilt nicht zusammen mit der Aktion „Wellenwoche“.' && qA.empfehlung?.code === 'MIA10', 'Aktion spart etwas, nicht kombinierbar → Meldung, Zuordnung bleibt', qA);
  const xA = await kasse([item(1, { pattern: 'wellen' })], { couponCode: 'MIA10' });
  check(xA.status === 400 && xA.json?.code === 'gutschein', 'älterer Tab schickt den Code trotzdem → 400 gutschein (wie Gutschein ohne Aktion)', xA.json);
  const qA2 = (await quote([item(1)], 'MIA10')).json;
  check(qA2.coupon?.empfehlung === true && qA2.coupon.off > 0, 'Aktion ohne Ersparnis in dieser Bestellung (anderes Muster) → Rabatt gilt', qA2.coupon);
  check((await quote([item(1, { pattern: 'wellen' })], 'LENA5')).json?.coupon?.empfehlung === true, 'mit Aktion kombinierbar (Lena) → Rabatt gilt auch in der Aktion');
  await setze({ aktionen: [] });

  console.log('\n— Abschluss nach „Freischaltung beenden“');
  const coE = await kasse([item(1)], { couponCode: 'LENA5' });
  await hochladen(coE.json);
  await einstellen({ linkFuerAlle: true });   // auch mit „Link für alle“ zählt die Freischaltung (die neue Kennung gilt dann als normaler Link)
  r = await admin('POST', '/api/admin/empfehlung/freischaltung-ende', { userId: lena.id });
  const el = empfVon(lena.id);
  check(r.status === 200 && el.partner === null && el.partnerBeendet?.von === 'Inhaber' && el.alteCodes?.includes('LENA5') && el.code !== 'LENA5' && !el.codeEigen && el.aktiv === true,
    'Freischaltung beendet: Code zu den alten, neue Kennung, Teilnahme bleibt', el);
  const cE = await abschliessen(coE.json);
  check(cE.status === 409 && cE.json?.code === 'gutschein' && /„LENA5“ gilt inzwischen nicht mehr/.test(cE.json.error) && order(coE.json.orderId).status === 'storniert',
    'Abschluss danach (auch mit „Link für alle“) → 409 gutschein, Kasse storniert', cE.json);
  r = await admin('POST', '/api/admin/order-update', { orderId: coE.json.orderId, status: 'neu' });
  check(r.status === 409 && /Empfehlungscode „LENA5“ dieser Kasse gilt inzwischen nicht mehr/.test(r.json?.error || ''), 'Storno aufheben einer solchen Kasse → 409 (sonst gälte der Rabatt wieder)', r.json);
  check((await pruef('LENA5')).json?.gueltig === false && (await pruef(el.code)).json?.gueltig === true && (await pruef(el.code)).json?.rabatt === 0, 'alter Code ungültig; mit „Link für alle“ gilt die neue Kennung ohne Rabatt');
  await einstellen({ linkFuerAlle: false });
  check((await pruef(el.code)).json?.gueltig === false, '„Link für alle“ wieder aus → die Kennung gilt nicht mehr');

  console.log('\n— PayPal: bezahlt wird nie gebremst und nie abgebrochen (ohne PayPal anzusprechen)');
  const ipPP = '203.0.113.77';
  for (let i = 0; i < 61; i++) await quote([item(1)], `RATEN${String(i).padStart(3, '0')}`, { 'x-forwarded-for': ipPP });
  const qG = (await quote([item(1)], 'MIA10', { 'x-forwarded-for': ipPP })).json;
  const qZ = (await quote([item(1)], 'ZEHN', { 'x-forwarded-for': ipPP })).json;
  check(qG.coupon === null && /Zu viele ungültige Codes/.test(qG.couponError || '') && qZ?.coupon === null && qZ.couponValid === false && qZ.couponError === qG.couponError,
    'Bremse: nach 60 ungültigen Codes wertet die Kasse gar keinen Code mehr aus – auch einen gültigen Gutschein nicht (gleiche Meldung, verrät nichts)', { qG, qZ });
  const qOk = (await quote([item(2)], 'MIA10')).json;
  await stop();
  const caps = existsSync(path.join(DATA, 'paypal-captures.json')) ? lies('paypal-captures.json') : {};
  caps.PPTESTPARTNER0001 = { amount: qOk.total.toFixed(2), currency: 'EUR', capturedAt: new Date().toISOString(), usedBy: null };
  caps.PPTESTPARTNER0002 = { amount: qOk.total.toFixed(2), currency: 'EUR', capturedAt: new Date().toISOString(), usedBy: null };
  writeFileSync(path.join(DATA, 'paypal-captures.json'), JSON.stringify(caps));
  await start();
  for (let i = 0; i < 61; i++) await quote([item(1)], `RATEN${String(i).padStart(3, '0')}`, { 'x-forwarded-for': ipPP });   // nach dem Neustart wieder gebremst
  const pp = (id, extra = {}) => req('POST', '/api/checkout', { customer: kunde(), items: [item(2)], payment: 'paypal', paypalOrderId: id, couponCode: 'MIA10', beschaffenheit: true, mitSchluessel: true,
    kasseStand: 3, expectedTotal: qOk.total, expectedLieferzeit: '5–8 Werktage', ...extra }, { 'x-forwarded-for': ipPP });
  const p1 = await pp('PPTESTPARTNER0001');
  const capNach = lies('paypal-captures.json').PPTESTPARTNER0001;
  check(p1.status === 200 && p1.json?.ok && !capNach.erstattet && !capNach.problem && order(p1.json.orderId).coupon?.code === 'MIA10' && order(p1.json.orderId).paymentStatus === 'bezahlt',
    'bezahlte PayPal-Kasse (Neustart, ohne Preisgarantie) aus gebremster IP: Partner-Code gilt, keine Erstattung', [p1.status, p1.json, capNach]);
  await hochladen(p1.json);
  check((await abschliessen(p1.json)).status === 200 && order(p1.json.orderId).provisionen?.[0]?.userId === mia.id, 'Abschluss: Link-Provision an Mia');
  const p2 = await pp('PPTESTPARTNER0002');
  await hochladen(p2.json);
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: mia.id, gesperrt: true });
  const c2 = await abschliessen(p2.json);
  const o2 = order(p2.json.orderId);
  check(p2.status === 200 && c2.status === 200 && o2.status !== 'storniert' && o2.coupon?.code === 'MIA10' && Array.isArray(o2.provisionen) && o2.provisionen.length === 0,
    'PayPal bezahlt, Person inzwischen gesperrt: Abschluss mit Rabatt (Preisgarantie), keine Provision', [c2.status, o2.provisionen]);
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: mia.id, gesperrt: false });
  const ipCo = '203.0.113.78';
  for (let i = 0; i < 60; i++) await quote([item(1)], `RATE2${String(i).padStart(3, '0')}`, { 'x-forwarded-for': ipCo });
  const xG = await kasse([item(1)], { couponCode: 'MIA10', headers: { 'x-forwarded-for': ipCo } });
  check(xG.status === 400 && xG.json?.code === 'gutschein' && /Zu viele ungültige Codes/.test(xG.json.error), 'Vorkasse aus gebremster IP mit Partner-Code → 400', xG.json);

  console.log('\n— Konto: Zustimmung, Auszahlung, Link für alle, Teilnahme beenden');
  k = (await als(mia)('GET', '/api/auth/empfehlung')).json;
  check(k.teilnahme.linkOk === true && k.teilnahme.code === 'MIA10' && k.teilnahme.codeAnzeige === 'MIA10' && k.teilnahme.link === `${BASE}/?ref=MIA10` && k.teilnahme.partner?.rabatt === 10
    && k.teilnahme.partner.mitAktion === false && k.teilnahme.zustimmung.offen === true && k.auszahlung.zustimmungFehlt === true && k.auszahlung.moeglich === false,
  'Konto Mia: Link, Code, Rabatt, Zustimmung offen → keine Auszahlung', k.teilnahme);
  await admin('POST', '/api/admin/order-update', { orderId: co1.json.orderId, status: 'bezahlt', paymentStatus: 'bezahlt' });
  await admin('POST', '/api/admin/order-update', { orderId: co1.json.orderId, status: 'versendet' });
  await sleep(300);
  r = await als(mia)('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' });
  check(r.status === 409 && r.json?.code === 'zustimmung' && /stimm zuerst oben den Teilnahmebedingungen zu/.test(r.json.error), 'Auszahlung ohne Zustimmung → 409 zustimmung', r.json);
  r = await als(mia)('POST', '/api/auth/empfehlung/zustimmen', {});
  check(r.status === 400 && r.json?.feld === 'bedingungen', 'Zustimmen ohne Häkchen → 400', r.json);
  r = await als(mia)('POST', '/api/auth/empfehlung/zustimmen', { bedingungen: true });
  check(r.status === 200 && r.json.teilnahme.zustimmung.offen === false && empfVon(mia.id).bedingungenFassung === E.BEDINGUNGEN_FASSUNG && r.json.auszahlung.moeglich === true, 'Zustimmen: gespeichert mit Fassung, Auszahlung jetzt möglich', r.json?.auszahlung);
  r = await pruef('MIA10');
  const qz = await quote([item(1)], 'MIA10', { 'x-forwarded-for': neueIp() });
  check(r.json?.alias === 'Mia Partnerin' && qz.json?.empfehlung?.alias === 'Mia Partnerin', 'nach der Zustimmung: Prüfroute und Kasse nennen den Anzeigenamen („Empfohlen von Mia Partnerin“)', { pruef: r.json, quote: qz.json?.empfehlung });
  r = await als(mia)('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' });
  check(r.status === 200 && r.json.auszahlung.offen === true, 'Auszahlung angefordert');
  check((await als(ute)('POST', '/api/auth/empfehlung/zustimmen', { bedingungen: true })).status === 409, 'Zustimmen ohne Teilnahme → 409');
  k = (await als(nora)('GET', '/api/auth/empfehlung')).json;
  await einstellen({ linkFuerAlle: true });
  const kAlle = (await als(nora)('GET', '/api/auth/empfehlung')).json;
  check(k.teilnahme.linkOk === false && kAlle.teilnahme.linkOk === true && kAlle.teilnahme.partner === null && kAlle.teilnahme.code === k.teilnahme.kennung && kAlle.programm.linkFuerAlle === true
    && (await pruef(kAlle.teilnahme.code)).json?.rabatt === 0, 'Link für alle: Nora bekommt ihren Link (ohne Rabatt)', kAlle.teilnahme);
  r = await einstellen({ linkFuerAlle: false });
  check(/Teilnehmende ohne Freischaltung haben jetzt keinen persönlichen Link mehr/.test(r.json?.hinweis || ''), 'Link für alle aus: Hinweis auf § 10 (vorher Bescheid sagen)', r.json?.hinweis);
  r = await als(paul)('POST', '/api/auth/empfehlung/ende', {});
  const ep = empfVon(paul.id);
  check(r.status === 200 && ep.aktiv === false && ep.partner === null && ep.partnerBeendet?.von === 'selbst' && r.json.teilnahme.linkOk === false && (await pruef(paulKennung)).json?.gueltig === false,
    'Teilnahme beenden (Konto) beendet auch die Freischaltung', ep);
  r = await mitmachen(paul, 'Paul');
  check(r.teilnahme.aktiv === true && r.teilnahme.linkOk === false && empfVon(paul.id).alteCodes?.includes(paulKennung) && empfVon(paul.id).partner === null, 'wieder dabei: nur Galerie-Teil, alter Code gesperrt');

  console.log('\n— Ändern, eigener alter Code, Mail senden');
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: mia.id, code: 'mia-20', mail: true });
  em = empfVon(mia.id);
  check(r.status === 200 && em.code === 'MIA20' && em.alteCodes?.includes('MIA10') && em.partner.geaendertVon === 'Inhaber' && r.json.partner?.link === `${BASE}/?ref=MIA20` && ['wartet', 'gesendet'].includes(r.json.mail?.status),
    'Code geändert: MIA20, MIA10 zu den alten, Mail „geändert“', em);
  check((await pruef('MIA10')).json?.gueltig === false && (await quote([item(1)], 'MIA10')).json?.coupon === null && (await pruef('MIA20')).json?.gueltig === true, 'alter Code sofort ungültig (Prüfroute und Kasse)');
  await warte(() => mailsAn('mia.muster@gmail.com').some((m) => /haben sich geändert/.test(m.subject)), 8000);
  const mg = mailsAn('mia.muster@gmail.com').find((m) => /haben sich geändert/.test(m.subject));
  check(mg && mg.text.includes('Dein Code: MIA20') && !/Bevor wir dir etwas auszahlen können/.test(mg.text), 'Mail „Deine Empfehlungsangaben … geändert“ (ohne Zustimmungssatz, sie ist erledigt)', mg?.subject);
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: mia.id, code: 'MIA10' });
  check(r.status === 200 && empfVon(mia.id).code === 'MIA10' && !empfVon(mia.id).alteCodes.includes('MIA10') && empfVon(mia.id).alteCodes.includes('MIA20'), 'eigener alter Code darf wieder vergeben werden');
  check((await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: nora.id, rabatt: 5 })).status === 409, 'Rabatt ändern ohne Freischaltung → 409');
  check((await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: mia.id, code: 'AKTVQR2' })).json?.code === 'belegt', 'Code ändern auf einen belegten → 409 belegt');
  check((await admin('POST', '/api/admin/empfehlung/freischaltung-ende', { userId: nora.id })).status === 409 && (await admin('POST', '/api/admin/empfehlung/partner-mail', { userId: nora.id })).status === 409,
    'Beenden bzw. Mail senden ohne Freischaltung → 409');
  r = await admin('POST', '/api/admin/empfehlung/freischaltung-ende', { userId: 'u-alt-aktiv' });
  check(r.status === 200 && /vor dem 01\.12\.2026.*§ 10/.test(r.json?.hinweis || ''), 'Bestand-Freischaltung beenden: Hinweis auf § 10', r.json?.hinweis);
  // beendete Freischaltung wieder freischalten: Zustimmung bleibt (Teilnahme lief weiter), Paul (beendet + neu dabei) bekommt Rabatt
  r = await freischalten({ userId: 'u-alt-ende', code: 'BEA2026', mail: false });
  const eb = empfVon('u-alt-ende');
  check(r.status === 200 && eb.aktiv === true && eb.code === 'BEA2026' && eb.alteCodes?.includes('ENDEQR2') && eb.zustimmungAt === null && eb.bedingungenFassung === '' && !eb.beendetAt,
    'beendete Teilnahme freigeschaltet: wieder aktiv, neuer Code, alter gesperrt, Zustimmung neu nötig', eb);

  console.log('\n— Admin-Übersicht, Kundenliste, Datenauskunft, CSV');
  const ad = (await admin('GET', '/api/admin/empfehlung')).json;
  const tm = ad.teilnehmer.find((t) => t.userId === mia.id), tb = ad.teilnehmer.find((t) => t.userId === 'u-alt-aktiv');
  check(ad.einstellungen.linkFuerAlle === false && tm?.codeEigen === true && tm.codeAnzeige === 'MIA10' && tm.partner?.rabatt === 10 && tm.partner.von === 'Inhaber' && tm.linkGueltig === true
    && tm.link === `${BASE}/?ref=MIA10` && !!tm.zustimmungAt && tb?.partner === null && tb.partnerBeendet?.von === 'Inhaber' && tb.linkGueltig === false && ad.bestellungen[co1.json.orderId]?.rabatt?.code === 'MIA10',
  'Admin-Übersicht: Code, Anzeige, Freischaltung (mit wem), Link, Zustimmung, Beendet; Bestellung mit Rabatt-Angabe', { tm, tb });
  const us = (await admin('GET', '/api/admin/users')).json.users;
  check(us.find((u) => u.id === mia.id)?.empfehlung?.partner === true && us.find((u) => u.id === ute.id)?.empfehlung === null && us.find((u) => u.id === nora.id)?.empfehlung?.partner === false
    && us.find((u) => u.id === paul.id)?.empfehlung?.partnerBeendet?.von === 'selbst', 'Kundenliste: Kurzfassung je Konto (Partner, nimmt teil, beendet selbst)', us.find((u) => u.id === mia.id)?.empfehlung);
  const exM = (await admin('GET', `/api/admin/user-export?id=${mia.id}`)).json;
  check(exM.konto.empfehlung.partner && !('von' in exM.konto.empfehlung.partner) && !('geaendertVon' in exM.konto.empfehlung.partner) && exM.konto.empfehlung.partner.rabatt === 10,
    'Datenauskunft der Partnerin: Freischaltung ohne Namen der Mitarbeitenden', exM.konto.empfehlung.partner);
  const exP = (await admin('GET', `/api/admin/user-export?id=${paul.id}`)).json;
  check(exP.konto.empfehlung.partnerBeendet?.selbst === true && !('von' in exP.konto.empfehlung.partnerBeendet), 'Datenauskunft: „selbst beendet“ ohne von-Feld', exP.konto.empfehlung);
  const kaeufer = await konto('Karl Käufer', 'karl@example.test');
  const bk = await bestellung([item(1)], { couponCode: 'MIA10', headers: { 'x-auth': kaeufer.token }, customer: kunde({ email: 'karl@example.test' }) });
  const exK = (await admin('GET', `/api/admin/user-export?id=${kaeufer.id}`)).json;
  const ok = exK.bestellungen.find((x) => x.orderId === bk.orderId);
  check(ok && JSON.stringify(ok.empfehlung) === '{"code":"MIA10"}' && ok.coupon?.code === 'MIA10' && ok.provisionen === undefined && !JSON.stringify(exK).includes(mia.id) && !JSON.stringify(exK).includes('Mia Partnerin'),
    'Datenauskunft der Bestellerin: Empfehlung nur mit Code, Gutschein-Code, keine Daten der Partnerin', ok && { e: ok.empfehlung, c: ok.coupon });
  const csv = await admin('GET', '/api/admin/empfehlung/auszahlungen.csv');
  check(csv.status === 200 && csv.text.includes('"MIA10"'), 'CSV: Spalte „Code“ = Code zum Zeitpunkt der Anforderung', csv.text.slice(0, 300));

  console.log('\n— Kontolöschung: Codes bleiben gesperrt (Prüfsumme)');
  const vera = await konto('Vera Weg', 'vera@example.test');
  await freischalten({ userId: vera.id, code: 'VERA77', mail: false });
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: vera.id, code: 'VERA88' });
  r = await admin('POST', '/api/admin/user-delete', { id: vera.id });
  const alt2 = lies('empfehlung-codes-alt.json');
  check(r.status === 200 && !JSON.stringify(alt2).includes('VERA') && alt2.hashes.length >= 7, 'Konto gelöscht: Codes nur als Prüfsumme gespeichert', alt2.hashes.length);
  const belegtV = [];
  for (const c of ['VERA77', 'vera-88']) { const x = await freischalten({ userId: nora.id, code: c }); if (x.json?.code !== 'belegt') belegtV.push([c, x.status, x.json]); }
  const cv = await setze({ coupons: [...lies('settings.json').coupons, { code: 'VERA_77', type: 'percent', value: 5, minOrder: 0, active: true }] });
  check(!belegtV.length && cv.status === 400, 'Codes des gelöschten Kontos (aktuell und alt) bleiben belegt — für Partner und Gutscheine', [belegtV, cv.json?.error]);
  await stop();
  writeFileSync(path.join(DATA, 'empfehlung-codes-alt.json'), '{ kaputt');
  await start();
  check(/Prüfsummen der Codes gelöschter Konten unbekannt/.test(logText) && (await pruef('MIA10')).json?.gueltig === true, 'beschädigte Prüfsummen-Datei → beiseite, Warnung, Shop läuft weiter');
}

try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); if (logText) console.log(logText.slice(-1500)); }
finally { await stop(); await smtp?.close(); if (!fail) rmSync(DIR, { recursive: true, force: true }); }
console.log(`\n${fail ? '❌' : '✓'} ${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
