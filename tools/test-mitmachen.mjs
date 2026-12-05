#!/usr/bin/env node
// formsam — Prüfung des Zusammenspiels „Mit formsam Geld verdienen“: Galerie („Entwürfe zum Nachbestellen“) × Empfehlungsprogramm
// („Empfehlen & verdienen“) × Admin-Benutzer mit Rollen. Geprüft:
//   • Teilen-Link eines Galerie-Entwurfs (/e/<id>) und Ersteller-Seite (/von/<Kennung>) geben den Empfehlungscode des Erstellers weiter — nur
//     bei aktiver, nicht gesperrter Teilnahme und laufendem Programm; ein ?ref an der Adresse geht vor; Einzelabruf /api/galerie/<id> mit ref
//   • Ersteller-Seiten: öffentliche Kennung statt Konto-ID, nur Anzeigename, Filter ?ersteller=, og-Tags, noindex, 404 ohne Entwürfe, Konto
//     „Deine Seite“, Freigabe-Mail mit Link
//   • Provision: unveränderter Entwurf → Galerie-Satz (X), andere Positionen derselben Bestellung → Link-Satz (Y), Ersteller ohne Teilnahme →
//     Position zählt für den Link, Code in jeder Provision (auch reine Galerie-Provision → Admin-Zeile „Konto gelöscht“ mit Code und Sperre)
//   • Rollen: Programm-Einstellungen, Sätze, Sperren, Auszahlungen, CSV nur Inhaber (403 für „admin“), Anzeigename und Galerie-Moderation
//     für beide, Admin sieht IBAN nur maskiert, Protokoll und Auszahlung nennen den Admin-Benutzer
//   • Inhaber ändert Zugangsdaten nur mit frischer Sitzung (403 'bestaetigen', nach Bestätigung 200)
//   • Offene Punkte der Nachprüfungen: Auszahlungsart nur eigene Schlüssel, Bild eines freigegebenen Eintrags nicht entfernbar, „gleiche Form,
//     andere Farbe“ im Admin, Anzeigename der Galerie ohne Shopnamen, Startseiten-Sätze (/api/pricing), Sitemap, Service Worker
//   node tools/test-mitmachen.mjs   → Exit 0/1
// Eigene Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/test-mitmachen/, freier Port, TRUST_PROXY=1) und Fake-SMTP in diesem Prozess —
// keine Mail verlässt den Rechner, kein PayPal. Kundschaft ist erfunden.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-mitmachen');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-mitmachen-admin';
const BASE = 'https://shop.example.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 900) : ''}`);
  return false;
}
/** Kleines „JPEG“ mit gültigem Kopf (SOI, APP0, Kommentar, SOF0 mit Maßen, EOI) — der Server prüft Kennung und Maße, dekodiert nicht */
function fakeJpeg(w, h, kennung = 1) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x06]), Buffer.from([kennung & 255, 0x4d, 0x49, 0x54])]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, com, sof, Buffer.alloc(64, 0x55), Buffer.from([0xff, 0xd9])]);
}
let bildNr = 1;
const R = await import(path.join(ROOT, 'public/js/galerie-regel.js'));
const G = await import(path.join(ROOT, 'lib/galerie.js'));
const E = await import(path.join(ROOT, 'lib/empfehlung.js'));

// ---------------------------------------------------------------------------
// Teil 1: ohne Server
// ---------------------------------------------------------------------------
console.log('\n— Regeln ohne Server');
{
  const a = { product: 'vase', preset: 'flasche', height: 180, pattern: 'rippen', color: 'terrakotta', text: 'Mia', textStyle: 'farbe', textColor: 'gold' };
  check(R.formSig(a) === R.formSig({ ...a, color: 'salbei', textColor: 'kupfer' }) && R.galerieSig(a) !== R.galerieSig({ ...a, color: 'salbei' })
    && R.formSig(a) !== R.formSig({ ...a, height: 181 }) && R.formSig(a) !== R.formSig({ ...a, text: 'Mio' }), 'formSig: gleich ohne Farbe/Schriftfarbe, sonst wie galerieSig');
  const e = { id: 'ABCDEFGH', titel: 'Wiese', alias: 'Anna', ownerUserId: 'konto-1', status: 'frei', likes: 0, bestellt: 0 };
  const o = G.galerieOeffentlich(e, { ersteller: 'QRSTUVWX', ref: 'ANNA234' });
  check(o.ersteller === 'QRSTUVWX' && o.ref === 'ANNA234' && !JSON.stringify(o).includes('konto-1'), 'öffentliche Felder: Ersteller-Kennung und ref, nie die Konto-ID');
  const k = G.galerieOeffentlich({ ...e, ownerUserId: null }, { ersteller: 'QRSTUVWX', ref: 'ANNA234' });
  check(!('ersteller' in k) && !('ref' in k) && !('ref' in G.galerieOeffentlich(e, { ref: '<x>' })), 'formsam-Entwurf ohne Ersteller/ref; ungültiger Code fällt weg');
  const t = G.teilenSeite(e, { base: BASE, bild: `${BASE}/x.jpg`, ref: 'ANNA234' });
  check(t.includes('location.replace("/?entwurf=ABCDEFGH&ref=ANNA234")') && G.teilenSeite(e, { base: BASE, bild: 'x', ref: 'x"><b' }).includes('location.replace("/?entwurf=ABCDEFGH")'),
    'Teilen-Seite: Weiterleitung mit &ref=CODE, ungültiger Code wird nicht angehängt');
  // Partner-Codes (eigene Codes des Inhabers): 4–20 Zeichen A–Z/0–9 wie lib/empfehlung.js codeNorm
  const codes = ['ANNA', 'MIA10', 'SOMMERMIA2026', 'X'.repeat(20)], falsch = ['ABC', 'X'.repeat(21), 'mia10', 'MIA_10', 'MIA-10'];
  check(codes.every((c) => G.galerieOeffentlich(e, { ref: c }).ref === c && G.teilenSeite(e, { base: BASE, bild: 'x', ref: c }).includes(`location.replace("/?entwurf=ABCDEFGH&ref=${c}")`)
    && G.erstellerSeite({ kennung: 'QRSTUVWX', name: 'A', anzahl: 1 }, { base: BASE, bild: 'x', ref: c }).includes(`location.replace("/?von=QRSTUVWX&ref=${c}")`))
    && falsch.every((c) => !('ref' in G.galerieOeffentlich(e, { ref: c })) && G.teilenSeite(e, { base: BASE, bild: 'x', ref: c }).includes('location.replace("/?entwurf=ABCDEFGH")')),
  'Partner-Codes mit 4, 5, 13 und 20 Zeichen in API, Teilen- und Ersteller-Seite; 3/21 Zeichen, klein, _ und - (keine Normalform) nicht', codes.map((c) => G.galerieOeffentlich(e, { ref: c }).ref));
  const v = G.erstellerSeite({ kennung: 'QRSTUVWX', name: 'Anna <b>', anzahl: 2 }, { base: BASE, bild: `${BASE}/x.jpg`, ref: 'ANNA234' });
  check(v.includes('<title>Entwürfe von Anna &lt;b&gt; | formsam</title>') && v.includes('content="2 Vasen von Anna &lt;b&gt;') && v.includes(`<link rel="canonical" href="${BASE}/von/QRSTUVWX">`)
    && v.includes('location.replace("/?von=QRSTUVWX&ref=ANNA234")') && v.includes('noindex') && !v.includes('<b>'), 'Ersteller-Seite: Titel, Beschreibung, Canonical, Weiterleitung mit ref, maskiert');
  check(E.auszahlungsArt('paypal') === 'paypal' && ['toString', '__proto__', 'constructor', 'hasOwnProperty', '', null, 42].every((x) => E.auszahlungsArt(x) === null), 'Auszahlungsart: nur eigene Schlüssel');
  const ok = (x) => E.aliasAus(x).alias === x, nein = (x) => !!E.aliasAus(x).error;
  check(['Uniformsammler', 'Max M.Sc.', 'Dr.Med Anna', 'St.Pauli', 'St. Pauli', 'Anna B.'].every(ok), 'Anzeigename: keine Fehlalarme mehr (Wortanfang, Abkürzungen)', ['Uniformsammler', 'Max M.Sc.', 'Dr.Med Anna', 'St.Pauli'].map((x) => E.aliasAus(x)));
  check(['fоrmsam', 'f0rmsam', 'TeamFormsam', 'meinshop . de', 'meinshop(.)de', 'ab.de', 'Form Sam'].every(nein) && /„formsam“ geht hier nicht/.test(E.aliasAus('f0rmsam').error),
    'Anzeigename: Doppelgänger, „ . “ und „(.)“ abgelehnt, eigene Meldung für den Shopnamen');
  const p = E.provisionenBerechnen({ lines: [{ line: 30, galerie: { id: 'g1', ownerUserId: 'u-a' } }, { line: 20 }], empfehlung: { code: 'ANNA234', userId: 'u-a' }, customer: { email: 'b@example.test' } },
    { empfaenger: (id) => (id === 'u-a' ? { userId: 'u-a', email: 'a@example.test', code: 'ANNA234', prozent: null } : null), prozentLink: 10, prozentGalerie: 20, halteTage: 0 });
  check(p.length === 2 && p[0].art === 'galerie' && p[0].betrag === 6 && p[0].code === 'ANNA234' && p[1].art === 'link' && p[1].betrag === 2 && p[1].code === 'ANNA234', 'Provision: Entwurf 20 %, andere Vase 10 %, beide mit Code', p);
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
  const dec = (p) => (/base64/i.test(p.headers['content-transfer-encoding'] || '') ? Buffer.from(p.body.replace(/\s+/g, ''), 'base64').toString('utf8') : qp(p.body));
  const t = ps.find((p) => /^text\/plain/.test(p.headers['content-type'] || '') && !p.headers['content-disposition']);
  return { headers: top.headers, subject: decodeWords(top.headers.subject), text: t ? dec(t) : '' };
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

const FIRMA = { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'chefin@formsam.example',
  phone: '+49 30 1234567', kleinunternehmer: true, iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX', bank: 'Probebank' };
const FARBEN = [['elfenbein', 'Elfenbein', '#efe9dc', 'matt'], ['salbei', 'Salbei', '#9caf88', 'matt'], ['terrakotta', 'Terrakotta', '#c86f4a', 'matt'], ['graphit', 'Graphit', '#4a4a48', 'matt'],
  ['tiefschwarz', 'Tiefschwarz', '#111111', 'glanz']].map(([id, name, hex, finish]) => ({ id, name, hex, finish, active: true, aufpreis: 0 }));
const SETTINGS = (smtpPort) => ({
  adminKey: ADMIN, wartung: { aktiv: false }, company: FIRMA, shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' }, colors: FARBEN,
  legal: { hoster: 'Probe-Hosting GmbH, Serverweg 1, 10115 Berlin', serverOrt: 'Berlin (Deutschland)', avVertrag: true, mailVersand: 'eigen' },
  paypal: { enabled: false, sandbox: true, clientId: '', secret: '' },
  // Bestand der Abläufe: „Empfehlungslink für alle“ an (wie vor den Partner-Links); die Vorgabe aus prüft der Block „Zwei Stufen“
  empfehlung: { aktiv: true, prozent: 10, prozentGalerie: 20, halteTage: 0, mindestAuszahlung: 1, linkFuerAlle: true },
  mail: { enabled: true, host: '127.0.0.1', port: smtpPort, secure: 'none', user: 'shop', pass: 'pw', from: 'shop@formsam.example', fromName: 'formsam',
    replyTo: 'hallo@formsam.example', adminTo: 'admin@formsam.example', adminCopy: true, autoStatusMails: false, publicUrl: BASE },
});

let child = null, port = 0, smtp = null, logText = '';
async function start() {
  logText = '';
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1' } });
  child.stdout.on('data', (d) => { logText += d; });
  child.stderr.on('data', (d) => { logText += d; if (/TypeError|ReferenceError|SyntaxError/.test(d)) console.log('   [server]', String(d).trim().slice(0, 400)); });
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/pricing`); if (r.ok) return; } catch { /* startet noch */ } await sleep(150); }
  throw new Error(`Shop startet nicht:\n${logText.slice(-800)}`);
}
async function stop() { if (child) { const c = child; child = null; c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); } }
let ipNr = 1;
const neueIp = () => `198.51.100.${(ipNr++ % 250) + 1}`;
async function req(method, p, body, headers = {}) {
  const h = { 'x-forwarded-for': headers['x-forwarded-for'] || '203.0.113.9', ...headers }; let data;
  if (Buffer.isBuffer(body)) { data = body; h['content-type'] = 'application/octet-stream'; } else if (typeof body === 'string') { data = body; h['content-type'] = 'application/json'; }
  else if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), text, json };
}
const admin = (method, p, body, headers = {}) => req(method, p, body, { 'x-admin-key': ADMIN, ...headers });
const mit = (key) => (method, p, body, headers = {}) => req(method, p, body, { 'x-admin-key': key, ...headers });
const als = (konto) => (method, p, body, headers = {}) => req(method, p, body, { 'x-auth': konto.token, ...headers });
const lies = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));
const order = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const warte = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(80); } return false; };
const imLog = (re) => warte(() => re.test(logText), 3000);
const mailsAn = (adr) => smtp.got.filter((m) => m.rcpts.includes(adr));
function miniStl() {
  const b = Buffer.alloc(134); b.write('test-stl', 0, 'ascii'); b.writeUInt32LE(1, 80);
  [0, 0, 1, 0, 0, 0, 10, 0, 0, 0, 10, 0].forEach((v, i) => b.writeFloatLE(v, 84 + i * 4));
  return b;
}
async function konto(name, email) {
  const pw = 'geheim-pruef-123';
  const r = await req('POST', '/api/auth/register', { name, email, password: pw }, { 'x-forwarded-for': neueIp() });
  if (!r.json?.ok) throw new Error(`Registrierung ${email}: ${r.status} ${r.text}`);
  const k = { token: r.json.token, email, name, pw };
  k.id = lies('users.json').users.find((u) => u.email === email)?.id;
  await warte(() => mailsAn(email).some((m) => /verify=/.test(m.text)));
  const t = mailsAn(email).map((m) => m.text.match(/verify=([A-Za-z0-9_-]+)/)?.[1]).find(Boolean);
  const v = await req('POST', '/api/auth/verify', { token: t }, { 'x-auth': k.token });
  if (!v.json?.ok) throw new Error(`Bestätigung ${email}: ${v.text}`);
  return k;
}
const mitmachen = async (k, alias) => { const r = await als(k)('POST', '/api/auth/empfehlung/start', { alias, bedingungen: true }, { 'x-forwarded-for': neueIp() }); return r.json?.teilnahme?.code || null; };
const VASE = { product: 'vase', preset: 'tropfen', height: 160, width: 1, rim: 'glatt', pattern: 'wellen', ribs: 30, depth: 1, twist: 0.3, flow: 'spirale', flowWaves: 3, text: '',
  textSize: 7, textPos: 0.55, textStyle: 'gestanzt', font: 'helvetiker', textColor: 'tiefschwarz', saucer: false, customPoints: null, color: 'salbei', colorFinish: 'matt' };
const einreichen = (k, cfg = {}, extra = {}) => als(k)('POST', '/api/galerie/einreichen', { config: { ...VASE, ...cfg }, titel: `Entwurf ${k.name.split(' ')[0]}`, alias: k.name.split(' ')[0], einverstanden: true,
  bild: `data:image/jpeg;base64,${fakeJpeg(640, 640, bildNr++).toString('base64')}`, ...extra }, { 'x-forwarded-for': neueIp() });
const farbName = (id) => FARBEN.find((f) => f.id === id)?.name || id;
const position = (e) => ({ product: 'vase', qty: 1, saucer: false, config: { ...e.config }, color: e.config.color, colorName: farbName(e.config.color), code: e.code, galerieId: e.id });
const andereVase = () => ({ product: 'vase', qty: 1, saucer: false, config: { ...VASE, preset: 'kugel', height: 140, pattern: 'rippen', color: 'elfenbein' }, color: 'elfenbein', colorName: 'Elfenbein', code: null });
const KUNDE = { name: 'Bernd Besteller', email: 'bernd@formsam.example', street: 'Beispielweg 3', zip: '12345', city: 'Beispielstadt', note: '' };
async function bestellung(items, { empfehlung = null, kontoHeader = {} } = {}) {
  const q = await req('POST', '/api/quote', { items });
  const co = await req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'vorkasse', paypalOrderId: null, couponCode: null, beschaffenheit: true, mitSchluessel: true,
    expectedTotal: q.json?.total, expectedLieferzeit: '5–8 Werktage', kasseStand: 3, ...(empfehlung ? { empfehlung } : {}) }, kontoHeader);
  if (!co.json?.ok) throw new Error(`Kasse: ${co.status} ${co.text.slice(0, 300)}`);
  const { orderId, accessKey, itemCount } = co.json;
  for (let i = 0; i < itemCount; i++) await req('PUT', `/api/order/${orderId}/stl/${i}`, miniStl(), { 'x-order-key': accessKey });
  const c = await req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey });
  if (c.status !== 200) throw new Error(`Abschluss: ${c.status} ${c.text.slice(0, 200)}`);
  return { orderId, accessKey };
}
const refAus = (html) => (html.match(/location\.replace\("([^"]*)"\)/) || [])[1] || '';

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  smtp = await fakeSmtp();
  port = await freePort();
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(SETTINGS(smtp.port), null, 2));
  await start();

  console.log('\n— Startseite, Sitemap, Service Worker');
  let r = await req('GET', '/api/pricing');
  check(r.json?.empfehlung === true && r.json.empfehlungSaetze?.galerie === 20 && r.json.empfehlungSaetze?.link === 10 && r.json.empfehlungSaetze?.linkFuerAlle === true,
    '/api/pricing: Sätze für „Mit formsam Geld verdienen“ (mit linkFuerAlle)', r.json?.empfehlungSaetze);
  r = await req('GET', '/');
  // Texte des Abschnitts prüft test-empfehlung-ui (Partner-Links: Entwürfe- bzw. Link-Fassung) — hier nur Bestand: Abschnitt, hidden, Reihenfolge
  check(/<section id="geld-verdienen" class="[^"]*geld-band[^"]*"[^>]*hidden>/.test(r.text) && /Geld verdienen/.test(r.text)
    && r.text.includes('href="/mitmachen"') && /als Werbung/.test(r.text)
    && r.text.indexOf('id="entwuerfe"') < r.text.indexOf('id="geld-verdienen"') && r.text.indexOf('id="geld-verdienen"') < r.text.indexOf('</main>'),
  'Startseite: Abschnitt „Mit formsam Geld verdienen“ (bis zum Laden verborgen) nach den Entwürfen, im Hauptteil, mit Werbe-Hinweis und /mitmachen');
  const locs = [...(await req('GET', '/sitemap.xml')).text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(BASE, ''));
  check(!locs.includes('/entwuerfe') && locs.includes('/mitmachen') && !locs.some((l) => l.startsWith('/e/') || l.startsWith('/von/')), 'Sitemap mit /mitmachen, ohne /entwuerfe (Canonical /) und ohne Einzelseiten', locs);
  const sw = readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  check(/const PAGE_PATHS = \[[^\]]*'\/mitmachen'/.test(sw) && /const VERSION = 'formsam-v7'/.test(sw) && !/PAGE_PATHS = \[[^\]]*'\/(entwuerfe|e\/|von)/.test(sw), 'Service Worker: /mitmachen wie Rechtsseiten, VERSION v7 (seit der Desktop-Startseite v5, Deko-Zeichnungen v6, Handy im neuen Design v7), Galerie-Seiten nur übers Netz');

  console.log('\n— Konten, Teilnahme, Admin-Benutzer mit Rolle „admin“');
  const A = await konto('Anna Ersteller', 'anna@formsam.example');
  const B = await konto('Bernd Besteller', 'bernd@formsam.example');
  const C = await konto('Cora Ohneprogramm', 'cora@formsam.example');
  const D = await konto('Dora Galerie', 'dora@formsam.example');
  const P = await konto('Paul Teiler', 'paul@formsam.example');
  const codeA = await mitmachen(A, 'Anna'), codeD = await mitmachen(D, 'Dora'), codeP = await mitmachen(P, 'Paul');
  check(!!(codeA && codeD && codeP), 'Anna, Dora und Paul machen mit, Cora nicht');
  r = await admin('POST', '/api/admin/benutzer/einladen', { name: 'Mia Moderation', email: 'mia@formsam.example', rolle: 'admin' });
  check(r.status === 200, 'Inhaber lädt Mia mit Rolle „admin“ ein', r.json);
  await warte(() => mailsAn('mia@formsam.example').some((m) => /einladung=/.test(m.text)));
  const tMia = (mailsAn('mia@formsam.example').at(-1)?.text.match(/admin\?einladung=([A-Za-z0-9_-]{43})/) || [])[1];
  r = await req('POST', '/api/admin/einladung/passwort', { token: tMia, passwort: 'mia-passwort-123' });
  const MIA = mit(r.json?.sitzung || 'x');
  check(r.status === 200 && /^s\./.test(r.json?.sitzung || '') && (await MIA('GET', '/api/admin/ich')).json?.ich?.rolle === 'admin', 'Mia richtet ihren Zugang ein (Sitzung, Rolle admin)');

  console.log('\n— Einreichen und Moderation (Rolle admin)');
  r = await einreichen(A, {}, { alias: 'f0rmsam' });
  check(r.status === 400 && r.json?.feld === 'alias' && /geht hier nicht/.test(r.json.error), 'Galerie-Anzeigename „f0rmsam“ → 400 (wie im Empfehlungsprogramm)', r.json);
  r = await einreichen(A, {}, { titel: 'Sommerwiese' });
  const eA = r.json?.eintrag;
  const eC = (await einreichen(C, { color: 'terrakotta', height: 170 }, { titel: 'Coras Krug' })).json?.eintrag;
  const eD = (await einreichen(D, { color: 'graphit', height: 150 }, { titel: 'Doras Turm' })).json?.eintrag;
  const twist = (await req('GET', '/api/galerie?anzahl=24')).json.eintraege.find((e) => e.titel === 'Twist');
  const eUmgefaerbt = (await einreichen(P, { ...(await req('GET', `/api/galerie/${twist.id}`)).json.eintrag.config, color: 'salbei' }, { titel: 'Pauls Twist' })).json?.eintrag;
  check(!!(eA && eC && eD && eUmgefaerbt), 'Anna, Cora, Dora reichen ein; Paul reicht einen umgefärbten formsam-Entwurf ein');
  const users = lies('users.json').users;
  const kA = users.find((u) => u.id === A.id)?.erstellerKennung, kC = users.find((u) => u.id === C.id)?.erstellerKennung;
  check(G.ERSTELLER_RE.test(kA || '') && G.ERSTELLER_RE.test(kC || '') && kA !== kC && !users.some((u) => u.id === B.id && u.erstellerKennung), 'Ersteller-Kennung (8 Zeichen) mit der ersten Einreichung, nur für Einreichende');
  const gaAdmin = (await MIA('GET', '/api/admin/galerie')).json?.eintraege || [];
  const pt = gaAdmin.find((x) => x.id === eUmgefaerbt.id);
  check(pt?.gleicheForm?.some((x) => x.id === twist.id && x.wer === 'formsam-Entwurf') && !pt.gleich?.length && gaAdmin.find((x) => x.id === eA.id)?.gleicheForm?.length === 0,
    'Admin: „gleiche Form, andere Farbe“ beim umgefärbten Twist, nicht bei eigenen Entwürfen', pt?.gleicheForm);
  for (const e of [eA, eC, eD]) {
    r = await MIA('POST', '/api/admin/galerie', { id: e.id, aktion: 'freigeben' });
    if (!check(r.status === 200 && r.json?.eintrag?.status === 'frei', `Mia (Rolle admin) gibt „${e.titel}“ frei`, r.json)) break;
  }
  check(await imLog(new RegExp(`Galerie: Eintrag ${eA.id} von „Mia Moderation“ freigegeben`)), 'Protokoll nennt den Admin-Benutzer bei der Freigabe');
  await warte(() => mailsAn('anna@formsam.example').some((m) => /Galerie/.test(m.subject)));
  const frei = mailsAn('anna@formsam.example').find((m) => /jetzt in der formsam-Galerie/.test(m.subject));
  check(frei && frei.text.includes(`${BASE}/e/${eA.id}`) && frei.text.includes(`${BASE}/von/${kA}`) && /über deinen Teilen-Link auch für alles andere/.test(frei.text), 'Freigabe-Mail: Teilen-Link und Ersteller-Seite, Provision auch für andere Positionen', frei?.text);
  r = await MIA('POST', '/api/admin/galerie', { id: twist.id, aktion: 'bearbeiten', bild: '' });
  check(r.status === 400 && r.json?.feld === 'bild', 'freigegebenem Eintrag ohne eigenes Bild lässt sich das Bild nicht nehmen (400)', r.json);
  r = await MIA('POST', '/api/admin/galerie', { id: eUmgefaerbt.id, aktion: 'ablehnen', grund: 'Nur umgefärbter formsam-Entwurf' });
  check(r.status === 200 && r.json?.eintrag?.status === 'abgelehnt', 'Mia lehnt den umgefärbten Entwurf ab');

  console.log('\n— Teilen-Link und Ersteller-Seite geben den Code weiter');
  r = await req('GET', `/api/galerie/${eA.id}`);
  check(r.json?.eintrag?.ref === codeA && r.json.eintrag.ersteller === kA && r.json.eintrag.von === 'Anna' && !r.text.includes(A.id) && !r.text.includes('anna@'), 'Einzelabruf: ref = Code der Erstellerin, Ersteller-Kennung, nie Konto-ID/E-Mail', r.json?.eintrag);
  check(!('ref' in ((await req('GET', `/api/galerie/${eC.id}`)).json?.eintrag || {})), 'Erstellerin ohne Teilnahme → kein ref');
  const liste = (await req('GET', '/api/galerie?anzahl=24')).json;
  check(liste.eintraege.every((e) => !('ref' in e)) && liste.eintraege.find((e) => e.id === eA.id)?.ersteller === kA && liste.eintraege.filter((e) => e.kuratiert).every((e) => !('ersteller' in e)),
    'Liste: Ersteller-Kennung an Kundenentwürfen, kein ref in der Liste, formsam-Entwürfe ohne Ersteller');
  r = await req('GET', `/e/${eA.id}`);
  check(r.status === 200 && refAus(r.text) === `/?entwurf=${eA.id}&ref=${codeA}` && /noindex/.test(r.headers['x-robots-tag'] || ''), '/e/<id> leitet mit &ref=<Code der Erstellerin> weiter', refAus(r.text));
  check(refAus((await req('GET', `/e/${eC.id}`)).text) === `/?entwurf=${eC.id}`, '/e/<id> ohne Teilnahme der Erstellerin: kein ref');
  check(refAus((await req('GET', `/e/${eA.id}?ref=${codeP}`)).text) === `/?entwurf=${eA.id}&ref=${codeP}` && refAus((await req('GET', `/e/${eA.id}?ref=%22%3E`)).text) === `/?entwurf=${eA.id}&ref=${codeA}`,
    '?ref an /e/<id> geht vor (eigener Link einer anderen Person), ungültiger fällt auf den der Erstellerin zurück');
  check(refAus((await req('GET', `/e/${eA.id}?ref=ZZZZZZZ`)).text) === `/?entwurf=${eA.id}&ref=${codeA}`, 'unbekannter Code an /e/<id> fällt ebenfalls auf den der Erstellerin zurück');
  r = await req('GET', `/von/${kA}`);
  check(r.status === 200 && r.text.includes('<title>Entwürfe von Anna | formsam</title>') && refAus(r.text) === `/?von=${kA}&ref=${codeA}` && r.text.includes(`<link rel="canonical" href="${BASE}/von/${kA}">`)
    && r.text.includes('og:image') && /noindex/.test(r.headers['x-robots-tag'] || '') && !r.text.includes(A.id) && !r.text.includes('anna@'), '/von/<Kennung>: og-Tags, noindex, Weiterleitung mit ref, keine Kontodaten');
  check(refAus((await req('GET', `/von/${kC}/`)).text) === `/?von=${kC}` && (await req('GET', '/von/ABCDEFGH')).status === 404 && (await req('GET', `/von/${kA.toLowerCase()}`)).status === 200,
    'Ersteller-Seite ohne Teilnahme ohne ref, unbekannte Kennung 404, Kleinschreibung geht');
  r = await req('GET', `/api/galerie?ersteller=${kA}`);
  check(r.json?.ersteller?.kennung === kA && r.json.ersteller.name === 'Anna' && r.json.ersteller.ref === codeA && r.json.ersteller.anzahl === 1 && r.json.eintraege.length === 1 && r.json.eintraege[0].id === eA.id,
    'API ?ersteller=: nur ihre Entwürfe, Name, Anzahl, ref', r.json?.ersteller);
  check((await req('GET', '/api/galerie?ersteller=ABCDEFGH')).status === 404 && (await req('GET', `/api/galerie?ersteller=${kA}`, undefined, { 'x-auth': A.token })).json?.ersteller?.eigene === true, 'unbekannter Ersteller → 404; eigene Seite erkennt die Erstellerin');
  r = await als(A)('GET', '/api/galerie/meine');
  check(r.json?.seite?.url === `/von/${kA}` && r.json.seite.name === 'Anna' && r.json.empfehlung === true, 'Konto: „Deine Seite“ mit Adresse, Hinweis auf Empfehlungslink');
  check((await als(C)('GET', '/api/galerie/meine')).json?.empfehlung === false && (await als(B)('GET', '/api/galerie/meine')).json?.seite === null, 'Konto ohne Teilnahme: Seite ohne Empfehlung; ohne Entwürfe keine Seite');
  const freiC = mailsAn('cora@formsam.example').find((m) => /jetzt in der formsam-Galerie/.test(m.subject));
  check(freiC && !/Teilen-Link auch für alles andere/.test(freiC.text) && /bekommst du für Bestellungen deines Entwurfs eine Provision\./.test(freiC.text), 'Freigabe-Mail ohne persönlichen Link: kein Versprechen für andere Vasen', freiC?.text?.slice(-500));

  console.log('\n— Bestellung über den Teilen-Link: Galerie-Satz und Link-Satz');
  const ganzA = (await req('GET', `/api/galerie/${eA.id}`)).json.eintrag, ganzC = (await req('GET', `/api/galerie/${eC.id}`)).json.eintrag;
  const b1 = await bestellung([position(ganzA), andereVase()], { empfehlung: codeA });
  let o = order(b1.orderId);
  check(o.lines[0].galerie?.ownerUserId === A.id && !o.lines[1].galerie && o.empfehlung?.code === codeA, 'Bestellung: Entwurf als Galerie-Position, Empfehlung über Annas Code');
  const pv = o.provisionen || [];
  check(pv.length === 2 && pv[0].art === 'galerie' && pv[0].prozent === 20 && pv[0].userId === A.id && pv[0].code === codeA && pv[1].art === 'link' && pv[1].prozent === 10 && pv[1].userId === A.id
    && Math.abs(pv[0].betrag - pv[0].basis * 0.2) < 0.011 && Math.abs(pv[1].betrag - pv[1].basis * 0.1) < 0.011, 'Provision: Entwurf X = 20 %, andere Vase Y = 10 %, beide an Anna mit Code', pv);
  const b2 = await bestellung([position(ganzC), andereVase()], { empfehlung: codeA });
  o = order(b2.orderId);
  check(o.lines[0].galerie?.ownerUserId === C.id && (o.provisionen || []).length === 2 && o.provisionen.every((p) => p.art === 'link' && p.userId === A.id),
    'Entwurf einer Erstellerin ohne Teilnahme: zählt für den Link (beide Positionen 10 % an Anna)', o.provisionen);
  const ganzD = (await req('GET', `/api/galerie/${eD.id}`)).json.eintrag;
  const b3 = await bestellung([position(ganzD)]);
  o = order(b3.orderId);
  check((o.provisionen || []).length === 1 && o.provisionen[0].art === 'galerie' && o.provisionen[0].code === codeD && !o.empfehlung, 'reine Galerie-Provision (ohne Link) trägt den Code der Erstellerin', o.provisionen);
  const b4 = await bestellung([{ ...position(ganzA), color: 'elfenbein', colorName: 'Elfenbein', config: { ...ganzA.config, color: 'elfenbein' } }], { empfehlung: codeP });
  o = order(b4.orderId);
  check(!o.lines[0].galerie && o.provisionen?.length === 1 && o.provisionen[0].art === 'link' && o.provisionen[0].userId === P.id, 'umgefärbt bestellt: keine Galerie-Position, Link-Provision an Paul');

  console.log('\n— Rollen im Empfehlungsprogramm');
  for (const [m, p, body, was] of [['POST', '/api/admin/empfehlung/einstellungen', { einstellungen: { prozent: 12 } }, 'Einstellungen'],
    ['GET', '/api/admin/empfehlung/auszahlungen.csv', undefined, 'CSV'], ['POST', '/api/admin/empfehlung/anlegen', { userId: A.id, betrag: 1, art: 'guthaben' }, 'Auszahlung anlegen'],
    ['POST', '/api/admin/empfehlung/auszahlung', { id: 'AZ-261129-ABCD', aktion: 'guthaben' }, 'Auszahlung erledigen'],
    ['POST', '/api/admin/empfehlung/teilnehmer', { userId: A.id, prozent: 30 }, 'eigener Satz'], ['POST', '/api/admin/empfehlung/teilnehmer', { userId: A.id, gesperrt: true }, 'Sperre']]) {
    r = await MIA(m, p, body);
    check(r.status === 403 && r.json?.code === 'rolle', `Rolle admin: ${was} → 403`, [r.status, r.json]);
  }
  check(lies('settings.json').empfehlung.prozent === 10 && !lies('users.json').users.find((u) => u.id === A.id).empfehlung.gesperrt, 'nichts davon gespeichert');
  r = await MIA('POST', '/api/admin/empfehlung/teilnehmer', { userId: P.id, alias: 'Paul P.' });
  check(r.status === 200 && r.json?.teilnehmer?.find((t) => t.userId === P.id)?.alias === 'Paul P.' && await imLog(/Anzeigename von Teilnehmer .* von „Mia Moderation“ geändert/), 'Rolle admin darf den Anzeigenamen ändern (Protokoll nennt sie)');
  check((await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: A.id, prozent: 15 })).status === 200 && (await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: A.id, prozent: null })).status === 200,
    'Inhaber darf eigene Sätze setzen und zurücknehmen');
  r = await admin('POST', '/api/admin/empfehlung/anlegen', { userId: A.id, betrag: 1, art: '__proto__' });
  check(r.status === 400, 'Auszahlungsart „__proto__“ (Admin) → 400', r.json);

  console.log('\n— Auszahlung: Bankdaten nur für den Inhaber, „erledigt von“');
  r = await admin('POST', '/api/admin/order-update', { orderId: b1.orderId, status: 'versendet', paymentStatus: 'bezahlt', notify: false });
  check(r.status === 200, 'Bestellung 1 bezahlt und versendet (Haltefrist 0 Tage)', r.json);
  const s = (await als(A)('GET', '/api/auth/empfehlung')).json;
  check(s?.summen?.verfuegbar > 0 && s.auszahlung?.moeglich === true, 'Anna: Provision auszahlbar', s?.summen);
  r = await als(A)('POST', '/api/auth/empfehlung/auszahlung', { art: 'toString' }, { 'x-forwarded-for': neueIp() });
  check(r.status === 400 && r.json?.feld === 'art', 'Auszahlungsart „toString“ (Konto) → 400');
  r = await als(A)('POST', '/api/auth/empfehlung/auszahlung', { art: 'ueberweisung', iban: 'DE89 3704 0044 0532 0130 00', kontoinhaber: 'Anna Ersteller' }, { 'x-forwarded-for': neueIp() });
  check(r.status === 200 && r.json?.auszahlung?.offen === true, 'Anna fordert die Auszahlung per Überweisung an', r.json);
  const azMia = (await MIA('GET', '/api/admin/empfehlung')).json;
  const azI = (await admin('GET', '/api/admin/empfehlung')).json;
  const aM = azMia?.auszahlungen?.[0], aI = azI?.auszahlungen?.[0];
  check(aM && !('ziel' in aM) && !('kontoinhaber' in aM) && /^DE•• /.test(aM.zielMaskiert) && !JSON.stringify(azMia).includes('0532 0130') && aI?.ziel === 'DE89 3704 0044 0532 0130 00' && aI.kontoinhaber === 'Anna Ersteller',
    'Übersicht: Rolle admin sieht IBAN nur maskiert ohne Kontoinhaber, der Inhaber vollständig', [aM, aI?.ziel]);
  // Datenauskunft (Art. 15): dieselbe Regel wie in der Übersicht — volle Bankdaten nur für den Inhaber
  const exM = await MIA('GET', `/api/admin/user-export?id=${encodeURIComponent(A.id)}`), exI = await admin('GET', `/api/admin/user-export?id=${encodeURIComponent(A.id)}`);
  const xM = exM.json?.empfehlungAuszahlungen?.find((a) => a.id === aI.id), xI = exI.json?.empfehlungAuszahlungen?.find((a) => a.id === aI.id);
  check(exM.status === 200 && xM && !('ziel' in xM) && !('kontoinhaber' in xM) && /^DE•• /.test(xM.zielMaskiert) && /Inhaber/.test(xM.bankdaten || '')
    && !/0532\s?0130/.test(exM.text) && /0532\s?0130/.test(exI.text) && xI?.kontoinhaber === 'Anna Ersteller',
    'Datenauskunft: Rolle admin bekommt IBAN nur maskiert ohne Kontoinhaber (mit Hinweis), der Inhaber vollständig', [xM, xI?.ziel]);
  r = await MIA('POST', '/api/admin/empfehlung/auszahlung', { id: aI.id, aktion: 'ausgezahlt', art: 'ueberweisung' });
  check(r.status === 403, 'Rolle admin markiert keine Auszahlung (403)');
  r = await admin('POST', '/api/admin/empfehlung/auszahlung', { id: aI.id, aktion: 'ausgezahlt', art: 'ueberweisung', notiz: 'Überweisung 29.11.' });
  const erledigt = lies('auszahlungen.json').find((a) => a.id === aI.id);
  check(r.status === 200 && erledigt?.status === 'ausgezahlt' && erledigt.erledigtVon === 'Inhaber' && await imLog(new RegExp(`Auszahlung ${aI.id} von „Inhaber“ als ausgezahlt markiert`)), 'Inhaber markiert als ausgezahlt — gespeichert und protokolliert mit Benutzer', erledigt);
  const csv = await admin('GET', '/api/admin/empfehlung/auszahlungen.csv');
  check(csv.status === 200 && csv.text.split('\n')[0].endsWith(';Erledigt von') && csv.text.includes('"Inhaber"'), 'CSV mit Spalte „Erledigt von“');

  console.log('\n— Gelöschtes Konto mit reiner Galerie-Provision: Code und Sperre bleiben sichtbar');
  check((await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: D.id, gesperrt: true })).status === 200, 'Dora wird gesperrt');
  r = await als(D)('POST', '/api/auth/delete', { passwort: D.pw });
  check(r.status === 200, 'Dora löscht ihr Konto', r.json);
  const zeile = (await admin('GET', '/api/admin/empfehlung')).json?.teilnehmer?.find((t) => t.userId === D.id);
  check(zeile?.geloescht === true && zeile.code === codeD && zeile.gesperrt === true && !!zeile.gesperrtAt && lies('empfehlung-sperren.json').some((x) => x.userId === D.id && x.code === codeD && !('email' in x)),
    'Admin-Zeile „Konto gelöscht“ mit Code und Sperrvermerk (ohne Kontodaten gespeichert)', zeile);
  check((await req('GET', `/e/${eD.id}`)).status === 404 && !lies('users.json').users.some((u) => u.id === D.id), 'mit dem Konto sind Entwurf und Ersteller-Seite weg');

  console.log('\n— Programm aus: keine Codes in Links');
  r = await admin('POST', '/api/admin/empfehlung/einstellungen', { einstellungen: { aktiv: false } });
  check(r.status === 200 && await imLog(/Empfehlungsprogramm: Einstellungen von „Inhaber“ gespeichert – aus/), 'Inhaber schaltet aus (Protokoll nennt ihn)');
  check(refAus((await req('GET', `/e/${eA.id}?ref=${codeP}`)).text) === `/?entwurf=${eA.id}` && !('ref' in (await req('GET', `/api/galerie/${eA.id}`)).json.eintrag)
    && refAus((await req('GET', `/von/${kA}`)).text) === `/?von=${kA}` && (await req('GET', '/api/pricing')).json?.empfehlungSaetze === null, 'aus: Teilen-/Ersteller-Seite ohne ref, keine Sätze für die Startseite');
  await admin('POST', '/api/admin/empfehlung/einstellungen', { einstellungen: { aktiv: true } });
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: A.id, gesperrt: true });
  check(refAus((await req('GET', `/e/${eA.id}`)).text) === `/?entwurf=${eA.id}`, 'gesperrte Teilnehmerin: Teilen-Link ohne Code');
  await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: A.id, gesperrt: false });

  console.log('\n— Zwei Stufen (Vorgabe): Link und Code nur nach Freischaltung durch den Inhaber');
  r = await admin('POST', '/api/admin/empfehlung/einstellungen', { einstellungen: { linkFuerAlle: false } });
  check(r.status === 200 && r.json.einstellungen.linkFuerAlle === false && (await req('GET', '/api/pricing')).json?.empfehlungSaetze?.linkFuerAlle === false, '„Empfehlungslink für alle“ aus (Vorgabe)');
  r = await als(C)('POST', '/api/auth/empfehlung/start', { alias: 'Cora', bedingungen: true }, { 'x-forwarded-for': neueIp() });
  check(r.status === 200 && r.json.teilnahme?.aktiv === true && r.json.teilnahme.linkOk === false && r.json.teilnahme.code === null && r.json.teilnahme.link === null, 'Cora macht mit: Konto ohne Link und Code (nur Galerie-Teil)', r.json?.teilnahme);
  check(refAus((await req('GET', `/e/${eC.id}`)).text) === `/?entwurf=${eC.id}` && refAus((await req('GET', `/von/${kC}`)).text) === `/?von=${kC}` && !('ref' in (await req('GET', `/api/galerie/${eC.id}`)).json.eintrag)
    && !('ref' in ((await req('GET', `/api/galerie?ersteller=${kC}`)).json?.ersteller || {})) && (await als(C)('GET', '/api/galerie/meine')).json?.empfehlung === false,
  'ohne Freischaltung: Teilen-Link, Ersteller-Seite, Einzelabruf und ?ersteller= ohne ref; Konto ohne Hinweis auf den Link');
  check(refAus((await req('GET', `/e/${eA.id}`)).text) === `/?entwurf=${eA.id}` && (await req('GET', `/api/empfehlung/${codeA}`)).json?.gueltig === false, 'Anna (Teilnahme von vorhin, nicht freigeschaltet): Code gilt nicht mehr als Link');
  const bC = await bestellung([position((await req('GET', `/api/galerie/${eC.id}`)).json.eintrag)]);
  o = order(bC.orderId);
  check(!o.empfehlung && o.provisionen?.length === 1 && o.provisionen[0].art === 'galerie' && o.provisionen[0].userId === C.id && o.provisionen[0].prozent === 20, 'Galerie-Provision bleibt ohne Freischaltung (20 % an Cora)', o.provisionen);
  for (const [pfad, body, was] of [['/api/admin/empfehlung/freischalten', { userId: C.id, code: 'CORA10' }, 'freischalten'], ['/api/admin/empfehlung/freischaltung-ende', { userId: C.id }, 'Freischaltung beenden'],
    ['/api/admin/empfehlung/partner-mail', { userId: C.id }, 'Mail senden'], ['/api/admin/empfehlung/teilnehmer', { userId: C.id, rabatt: 5 }, 'Rabatt'],
    ['/api/admin/empfehlung/teilnehmer', { userId: C.id, code: 'CORA10' }, 'Code'], ['/api/admin/empfehlung/teilnehmer', { userId: C.id, mitAktion: true }, 'mit Aktion'],
    ['/api/admin/empfehlung/teilnehmer', { userId: C.id, mail: true }, 'Mail'], ['/api/admin/empfehlung/einstellungen', { einstellungen: { linkFuerAlle: true } }, 'Link für alle']]) {
    r = await MIA('POST', pfad, body);
    check(r.status === 403 && r.json?.code === 'rolle', `Rolle admin: ${was} → 403`, [r.status, r.json]);
  }
  check(!lies('users.json').users.find((u) => u.id === C.id).empfehlung.partner && lies('settings.json').empfehlung.linkFuerAlle === false, 'nichts davon gespeichert');
  r = await admin('POST', '/api/admin/empfehlung/freischalten', { userId: C.id, code: 'cora-10', rabatt: 10, mail: false });
  check(r.status === 200 && r.json.partner?.code === 'CORA10' && await imLog(new RegExp(`Konto ${C.id} von „Inhaber“ freigeschaltet \\(Code CORA10, Rabatt 10 %`)), 'Inhaber schaltet Cora frei (eigener Code CORA10, Rabatt 10 %), Protokoll nennt ihn', r.json?.partner);
  r = await admin('POST', '/api/admin/empfehlung/freischalten', { userId: A.id, code: 'anna', mail: false });
  check(r.status === 200 && r.json.partner?.code === 'ANNA' && r.json.partner.codeAnzeige === 'ANNA', 'Anna freigeschaltet mit dem 4-Zeichen-Code ANNA (ihr bisheriger Code kommt zu den alten)', r.json?.partner);
  check(refAus((await req('GET', `/e/${eC.id}`)).text) === `/?entwurf=${eC.id}&ref=CORA10` && refAus((await req('GET', `/von/${kC}`)).text) === `/?von=${kC}&ref=CORA10`
    && (await req('GET', `/api/galerie/${eC.id}`)).json.eintrag.ref === 'CORA10' && (await req('GET', `/api/galerie?ersteller=${kC}`)).json.ersteller.ref === 'CORA10'
    && (await als(C)('GET', '/api/galerie/meine')).json?.empfehlung === true && refAus((await req('GET', `/e/${eA.id}`)).text) === `/?entwurf=${eA.id}&ref=ANNA`,
  'nach der Freischaltung: ref=CORA10 bzw. ref=ANNA in Teilen-Link, Ersteller-Seite und API');
  check(refAus((await req('GET', `/e/${eA.id}?ref=cora-10`)).text) === `/?entwurf=${eA.id}&ref=CORA10` && refAus((await req('GET', `/e/${eA.id}?ref=${codeA}`)).text) === `/?entwurf=${eA.id}&ref=ANNA`,
    '?ref einer anderen Partnerin geht vor (auch klein mit Strich); Annas alter Code fällt auf ihren neuen zurück');
  const tC = (await MIA('GET', '/api/admin/empfehlung')).json?.teilnehmer?.find((t) => t.userId === C.id);
  r = await MIA('POST', '/api/admin/empfehlung/teilnehmer', { userId: C.id, alias: 'Cora C.' });
  check(tC?.partner?.rabatt === 10 && tC.codeAnzeige === 'CORA10' && tC.linkGueltig === true && r.status === 200 && (await req('GET', '/api/empfehlung/CORA10')).json?.alias === 'Cora C.',
    'Rolle admin sieht die Freischaltung und darf den Anzeigenamen ändern', tC?.partner);
  // Bremse gegen Code-Raten über ?ref an Teilen-Seiten: nach 60 ungültigen wird ?ref nicht mehr geprüft (gültig = ungültig)
  const ipRaten = '203.0.113.201';
  for (let i = 0; i < 60; i++) await req('GET', `/e/${eC.id}?ref=RATE${String(i).padStart(3, '0')}`, undefined, { 'x-forwarded-for': ipRaten });
  const gebremst = refAus((await req('GET', `/e/${eA.id}?ref=CORA10`, undefined, { 'x-forwarded-for': ipRaten })).text);
  const andere = refAus((await req('GET', `/e/${eA.id}?ref=CORA10`, undefined, { 'x-forwarded-for': neueIp() })).text);
  check(gebremst === `/?entwurf=${eA.id}&ref=ANNA` && andere === `/?entwurf=${eA.id}&ref=CORA10` && (await req('GET', '/api/empfehlung/CORA10', undefined, { 'x-forwarded-for': ipRaten })).status === 429,
    '61. Versuch von derselben IP: ?ref=CORA10 wird nicht mehr geprüft (Erstellerin gilt), Prüfroute 429; andere IP unverändert', [gebremst, andere]);
  await admin('POST', '/api/admin/empfehlung/einstellungen', { einstellungen: { linkFuerAlle: true } });

  console.log('\n— Zugangsdaten nur mit frischer Inhaber-Sitzung');
  r = await req('POST', '/api/admin/anmelden', { email: 'chefin@formsam.example', passwort: ADMIN }, { 'x-forwarded-for': neueIp() });
  const sInh = r.json?.sitzung;
  check(r.status === 200 && /^s\./.test(sInh || ''), 'Inhaber meldet sich mit E-Mail + Passwort an', r.json);
  const INH = mit(sInh);
  const speichern = async (k, patch) => { const cur = (await k('GET', '/api/admin/data')).json.settings; return k('POST', '/api/admin/settings', { ...patch, baseRev: cur.rev }); };
  r = await speichern(INH, { mail: { ...lies('settings.json').mail, pass: '', publicUrl: 'https://neu.example.test' } });
  check(r.status === 200, 'frische Sitzung: öffentliche Adresse ändern geht', r.json);
  await stop();
  const sitz = lies('admin-sitzungen.json');
  for (const v of Object.values(sitz)) { v.createdAt -= 20 * 60e3; delete v.bestaetigtAt; }
  writeFileSync(path.join(DATA, 'admin-sitzungen.json'), JSON.stringify(sitz));
  await start();
  r = await speichern(INH, { mail: { ...lies('settings.json').mail, pass: '', publicUrl: 'https://boese.example' } });
  check(r.status === 403 && r.json?.code === 'bestaetigen' && /Öffentliche Shop-Adresse/.test(r.json.error) && lies('settings.json').mail.publicUrl === 'https://neu.example.test',
    '20 Minuten alte Inhaber-Sitzung: öffentliche Adresse ändern → 403 „bestätigen“, nichts gespeichert', r.json);
  r = await speichern(INH, { shop: { ...lies('settings.json').shop, lieferzeit: '6–9 Werktage' } });
  check(r.status === 200, 'andere Einstellungen gehen ohne Nachfrage', r.json);
  r = await INH('POST', '/api/admin/ich/bestaetigen', { alt: ADMIN });
  check(r.status === 200, 'Inhaber bestätigt mit dem Passwort', r.json);
  r = await speichern(INH, { mail: { ...lies('settings.json').mail, pass: '', publicUrl: BASE } });
  check(r.status === 200 && lies('settings.json').mail.publicUrl === BASE, 'nach der Bestätigung: Zugangsdaten gespeichert', r.json);
  r = await speichern(admin, { mail: { ...lies('settings.json').mail, pass: '', publicUrl: 'https://werkzeug.example.test' } });
  check(r.status === 200, 'Werkzeuge mit dem Passwort im Kopf (x-admin-key) bleiben unverändert', r.json);
  r = await speichern(MIA, { mail: { ...lies('settings.json').mail, pass: '', publicUrl: BASE } });
  check(r.status === 403 && r.json?.code === 'rolle', 'Rolle admin: Zugangsdaten weiter nur für den Inhaber (403 rolle)', r.json);

  console.log('\n— Eingaben als Objekt ({"toString":1}): Eingabefehler bzw. ignoriert, nie 500');
  const obj = { toString: 1, valueOf: 1 };
  const posObj = { ...position((await req('GET', `/api/galerie/${eA.id}`)).json.eintrag), galerieId: obj };
  const qObj = await req('POST', '/api/quote', { items: [posObj] });
  r = await req('POST', '/api/checkout', { customer: KUNDE, items: [posObj], payment: 'vorkasse', paypalOrderId: null, couponCode: null, beschaffenheit: true, mitSchluessel: true,
    expectedTotal: qObj.json?.total, expectedLieferzeit: lies('settings.json').shop.lieferzeit, kasseStand: 3 });
  check(r.status === 200 && r.json?.orderId && !order(r.json.orderId).lines[0].galerie, 'Kasse: galerieId als Objekt → gewöhnliche Position ohne line.galerie (kein 500)', r.json);
  const nicht500 = [];
  for (const [k, pfad, body] of [[MIA, '/api/admin/galerie', { id: obj, aktion: 'verstecken' }], [MIA, '/api/admin/galerie', { id: eA.id, aktion: 'bearbeiten', sort: obj }],
    [MIA, '/api/admin/galerie-neu', { code: obj, titel: 'Objekt' }], [admin, '/api/admin/empfehlung/auszahlung', { id: obj, aktion: 'ausgezahlt', art: 'ueberweisung' }],
    [req, '/api/auth/login', { email: obj, password: obj }]]) {
    const x = k === req ? await req('POST', pfad, body, { 'x-forwarded-for': neueIp() }) : await k('POST', pfad, body);
    if (x.status >= 500 || ![400, 401, 404].includes(x.status)) nicht500.push([pfad, x.status, x.json?.error]);
  }
  check(!nicht500.length && !/TypeError: Cannot convert object to primitive/.test(logText), 'Admin-Galerie (id, sort, code), Auszahlung (id) und Anmeldung mit Objekt → 400/401/404', nicht500);

  console.log('\n— Konto während eines Rückwegs gelöscht: Einträge und Herzen verschwinden beim nächsten Start');
  r = await als(B)('POST', `/api/galerie/${eC.id}/like`, { an: true });
  check(r.status === 200 && r.json?.likes >= 1, 'Bernd gibt Coras Entwurf ein Herz', r.json);
  const herzenVorher = r.json?.likes;
  await stop();
  // die ältere Fassung kennt die Galerie nicht: Konto löschen entfernt dort nur den Eintrag in users.json
  const uj = lies('users.json');
  uj.users = uj.users.filter((u) => u.id !== A.id && u.id !== B.id);
  writeFileSync(path.join(DATA, 'users.json'), JSON.stringify(uj, null, 2));
  await start();
  const geloggt = await imLog(/Galerie: 1 Eintrag\/Einträge und 1 Herz\(en\) gelöschter Konten entfernt/);
  await warte(() => !lies('galerie.json').some((e) => e.ownerUserId === A.id) && !Object.values(lies('galerie-likes.json')).some((l) => l.includes(B.id)), 3000);   // Speichern läuft im Hintergrund
  const gal = lies('galerie.json'), herzen = lies('galerie-likes.json');
  check(geloggt && (await req('GET', `/api/galerie/${eA.id}`)).status === 404 && (await req('GET', `/e/${eA.id}`)).status === 404 && !gal.some((e) => e.ownerUserId === A.id)
    && !Object.values(herzen).some((l) => l.includes(B.id)) && gal.find((e) => e.id === eC.id)?.likes === herzenVorher - 1,
    'Start: Entwurf der gelöschten Erstellerin und Herz des gelöschten Kontos entfernt (Protokollzeile), Coras Eintrag bleibt', { gal: gal.map((e) => [e.id, e.ownerUserId, e.likes]) });
}

try {
  await main();
} catch (err) {
  fail++;
  console.log(`❌ Abbruch: ${err?.stack || err}`);
  if (logText) console.log(logText.slice(-1500));
} finally {
  await stop();
  await smtp?.close();
  if (!fail) rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${fail ? '❌' : '✓'} ${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
