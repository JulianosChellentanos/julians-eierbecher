#!/usr/bin/env node
// formsam — Prüfung Admin-Benutzer, Rollen, Sitzungen, Einladungen und Passkeys (WebAuthn).
//   node tools/test-admins.mjs   → Exit 0/1
//
// Teil 1 ohne Server: lib/webauthn.js (CBOR lesen, COSE → JWK).
// Teil 2 mit eigener Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/test-admins/, freier Port, TRUST_PROXY=1 für die Bremsen je IP,
// öffentliche Adresse https://shop.example → Passkey-Domain „shop.example“), Mails an einen Fake-SMTP in diesem Prozess.
// Passkeys OHNE Browser: ein in Node nachgebauter Authenticator (Schlüsselpaare ES256/EdDSA/RS256, attestationObject mit eigenem
// CBOR-Encoder, Assertions signiert) — dazu Fehlerfälle (Challenge, Herkunft, rpId, Flags, Signatur, fremder userHandle, Zähler-Rückschritt,
// Wiederverwendung, clientData nicht typstreng, Felder als Objekt). Außerdem: Einladung verfällt nach E-Mail-Korrektur/Deaktivieren,
// Anmelde-POSTs nur als JSON aus der eigenen Seite (fremde Seite sperrt nicht), Passkey-Antwort ohne Challenge zählt nicht, Widerruf
// beendet Sitzungen, Zähler 0 nach > 0 wird gemeldet. Teil 3: Neustarts (Ablauf von Sitzungen/Einladungen, frische Sitzung für neue
// Zugänge mit Bestätigung, Passwort aus settings.json, tools/admin-passwort.mjs, kaputte Dateien), eine zweite Instanz direkt über
// localhost (Passkey-Domain „localhost“). Alle Namen und Adressen sind erfunden.
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-admins');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const PW = 'test-admins-inhaber';
const ORIGIN = 'https://shop.example', RPID = 'shop.example';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700) : ''}`);
  return false;
}
const W = await import(path.join(ROOT, 'lib/webauthn.js'));
const b64u = (b) => Buffer.from(b).toString('base64url');
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();

// ---------------------------------------------------------------------------
// CBOR-Encoder (nur im Test — der Server liest nur): Zahlen, Bytes, Text, Array, Map (Reihenfolge wie eingefügt), Objekte, true/false/null
// ---------------------------------------------------------------------------
function cborKopf(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  if (n < 65536) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b; }
  if (n < 2 ** 32) { const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b; }
  const b = Buffer.alloc(9); b[0] = (major << 5) | 27; b.writeBigUInt64BE(BigInt(n), 1); return b;
}
function cbor(v) {
  if (v === false) return Buffer.from([0xf4]);
  if (v === true) return Buffer.from([0xf5]);
  if (v === null) return Buffer.from([0xf6]);
  if (typeof v === 'number') return v >= 0 ? cborKopf(0, v) : cborKopf(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([cborKopf(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v, 'utf8'); return Buffer.concat([cborKopf(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([cborKopf(4, v.length), ...v.map(cbor)]);
  const eintraege = v instanceof Map ? [...v.entries()] : Object.entries(v);
  return Buffer.concat([cborKopf(5, eintraege.length), ...eintraege.flatMap(([k, x]) => [cbor(k), cbor(x)])]);
}

// ---------------------------------------------------------------------------
// Nachgebauter Authenticator: auffindbarer Passkey (merkt sich userHandle), Nutzerprüfung (UV) und Zähler
// ---------------------------------------------------------------------------
class Authenticator {
  constructor(alg, { zaehler = true } = {}) {
    this.alg = alg;
    this.credId = crypto.randomBytes(32);
    this.signCount = 0;
    this.zaehler = zaehler;
    const kp = alg === -7 ? crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }) : alg === -8 ? crypto.generateKeyPairSync('ed25519') : crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    this.privateKey = kp.privateKey;
    const jwk = kp.publicKey.export({ format: 'jwk' });
    const d = (s) => Buffer.from(s, 'base64url');
    this.cose = alg === -7 ? new Map([[1, 2], [3, -7], [-1, 1], [-2, d(jwk.x)], [-3, d(jwk.y)]])
      : alg === -8 ? new Map([[1, 1], [3, -8], [-1, 6], [-2, d(jwk.x)]])
        : new Map([[1, 3], [3, -257], [-1, d(jwk.n)], [-2, d(jwk.e)]]);
  }
  get id() { return b64u(this.credId); }
  /** extra: Felder ergänzen/überschreiben — oder eine Funktion, die das ganze clientData-Objekt umbaut */
  clientData(type, challenge, origin, extra = {}) {
    const basis = { type, challenge, origin, crossOrigin: false };
    return Buffer.from(JSON.stringify(typeof extra === 'function' ? extra(basis) : { ...basis, ...extra }));
  }
  /** navigator.credentials.create — o = Optionen vom Server; f = Fehler einbauen */
  create(o, origin = ORIGIN, f = {}) {
    this.userHandle = o.user.id;
    if (this.zaehler) this.signCount = 1;
    const cd = this.clientData(f.type || 'webauthn.create', f.challenge || o.challenge, f.origin || origin, f.cd || {});
    const flags = f.flags ?? 0x45;   // UP | UV | AT
    const cnt = Buffer.alloc(4); cnt.writeUInt32BE(this.signCount);
    const len = Buffer.alloc(2); len.writeUInt16BE(this.credId.length);
    const cose = f.cose || this.cose;
    const authData = Buffer.concat([sha256(f.rpId || o.rp.id), Buffer.from([flags]), cnt, Buffer.alloc(16), len, this.credId, cbor(cose)]);
    const att = cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]));
    return { id: this.id, rawId: this.id, type: 'public-key', response: { clientDataJSON: b64u(cd), attestationObject: b64u(att), transports: ['internal', 'hybrid'] } };
  }
  /** navigator.credentials.get — f.zaehler setzt den Zähler (Rückschritt), f.signatur verfälscht die Signatur */
  get(o, origin = ORIGIN, f = {}) {
    if (this.zaehler) this.signCount = f.zaehler ?? this.signCount + 1;
    const cd = this.clientData(f.type || 'webauthn.get', f.challenge || o.challenge, f.origin || origin, f.cd || {});
    const cnt = Buffer.alloc(4); cnt.writeUInt32BE(this.signCount);
    const authData = Buffer.concat([sha256(f.rpId || o.rpId), Buffer.from([f.flags ?? 0x05]), cnt]);
    let sig = crypto.sign(this.alg === -8 ? null : 'sha256', Buffer.concat([authData, sha256(cd)]), this.privateKey);
    if (f.signatur) { sig = Buffer.from(sig); sig[sig.length - 5] ^= 0x41; }
    const uh = f.userHandle !== undefined ? f.userHandle : this.userHandle;
    return { id: this.id, rawId: this.id, type: 'public-key', response: { clientDataJSON: b64u(cd), authenticatorData: b64u(authData), signature: b64u(sig), userHandle: uh } };
  }
}

// ---------------------------------------------------------------------------
// Teil 1: lib/webauthn.js ohne Server
// ---------------------------------------------------------------------------
console.log('\n— CBOR und COSE (lib/webauthn.js)');
{
  const v = W.cborGanz(cbor(new Map([['a', 1], [-3, Buffer.from([1, 2])], [7, [true, false, null, 'ü', -300, 70000, 2 ** 33]]])));
  check(v instanceof Map && v.get('a') === 1 && v.get(-3).equals(Buffer.from([1, 2])) && JSON.stringify(v.get(7)) === JSON.stringify([true, false, null, 'ü', -300, 70000, 2 ** 33]),
    'CBOR: Map mit Text-/Zahl-Schlüsseln, Bytes, Text, Array, true/false/null, negative und große Zahlen');
  const wirft = (buf) => { try { W.cborGanz(buf); return false; } catch (e) { return e instanceof W.WebAuthnFehler; } };
  check(wirft(Buffer.from([0x5f, 0x41, 0x00, 0xff])) && wirft(Buffer.from([0xc1, 0x00])) && wirft(Buffer.from([0xf9, 0x3c, 0x00])) && wirft(Buffer.from([0x01, 0x02]))
    && wirft(Buffer.from([0x45, 0x00])) && wirft(Buffer.from([0xa2, 0x01, 0x01, 0x01, 0x02])),
  'CBOR: unbestimmte Länge, Tag, Gleitkommazahl, überzählige Bytes, zu kurz, doppelter Schlüssel → Fehler');
  for (const alg of [-7, -8, -257]) {
    const a = new Authenticator(alg);
    const { jwk } = W.coseZuJwk(a.cose);
    const daten = Buffer.from('formsam');
    const sig = crypto.sign(alg === -8 ? null : 'sha256', daten, a.privateKey);
    check(crypto.verify(alg === -8 ? null : 'sha256', daten, crypto.createPublicKey({ key: jwk, format: 'jwk' }), sig), `COSE → JWK (${alg === -7 ? 'ES256' : alg === -8 ? 'EdDSA' : 'RS256'}) prüft eine Signatur des Schlüssels`);
  }
  const falsch = (m) => { try { W.coseZuJwk(m); return false; } catch (e) { return e instanceof W.WebAuthnFehler; } };
  const es = new Authenticator(-7).cose;
  check(falsch(new Map([...es, [3, -35]])) && falsch(new Map([...es, [-1, 2]])) && falsch(new Map([...es, [-3, Buffer.alloc(31)]])) && falsch(new Map([...es, [-3, Buffer.alloc(32, 7)]])),
    'COSE: fremder Algorithmus (ES384), falsche Kurve, falsche Länge, Punkt nicht auf der Kurve → Fehler');
  const rsaKlein = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({ format: 'jwk' });
  check(falsch(new Map([[1, 3], [3, -257], [-1, Buffer.from(rsaKlein.n, 'base64url')], [-2, Buffer.from(rsaKlein.e, 'base64url')]])), 'COSE: RSA mit 1024 Bit → Fehler');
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

let child = null, port = 0, smtp = null, logText = '';
const ALLE_LOGS = [];   // Protokolle aller Läufe (Prüfung am Ende: keine TypeErrors)
async function start({ trustProxy = '1', dataDir = DATA, ordersDir = ORDERS, erwarteStart = true } = {}) {
  if (logText) ALLE_LOGS.push(logText);
  logText = '';
  const c = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, ORDERS_DIR: ordersDir, TRUST_PROXY: trustProxy } });
  child = c;
  let exit = null;
  c.on('exit', (code) => { exit = code ?? -1; });
  c.stdout.on('data', (d) => { logText += d; });
  c.stderr.on('data', (d) => { logText += d; if (/TypeError|ReferenceError|SyntaxError/.test(d)) console.log('   [server]', String(d).trim().slice(0, 400)); });
  for (let i = 0; i < 150 && exit === null; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/pricing`); if (r.ok) return { exit }; } catch { /* startet noch */ } await sleep(100); }
  if (erwarteStart) throw new Error(`Shop startet nicht (exit ${exit}): ${logText.slice(-500)}`);
  return { get exit() { return exit; } };
}
async function stop() { if (child) { const c = child; child = null; if (c.exitCode === null) { c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); } } }
/** Anfrage an die Instanz (http.request statt fetch: der Host-Kopf lässt sich setzen — Passkey-Domain „localhost“) */
function req(method, p, body, headers = {}) {
  return new Promise((ok, fehl) => {
    const h = { 'x-forwarded-for': '203.0.113.7', ...headers }; let data;
    // Content-Type application/json, außer der Aufruf setzt selbst einen (null = ohne) — Prüfung der Herkunftsregeln
    if (body !== undefined) { data = typeof body === 'string' ? body : JSON.stringify(body); if (!('content-type' in h)) h['content-type'] = 'application/json'; }
    for (const [k, v] of Object.entries(h)) if (v === null) delete h[k];
    if (data !== undefined) h['content-length'] = Buffer.byteLength(data);
    const q = http.request({ host: '127.0.0.1', port, path: p, method, headers: h, agent: false }, (res) => {
      const teile = [];
      res.on('data', (c) => teile.push(c));
      res.on('end', () => {
        const text = Buffer.concat(teile).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
        ok({ status: res.statusCode, text, json, setCookie: res.headers['set-cookie'] || [] });
      });
    });
    q.on('error', fehl);
    q.end(data);
  });
}
let ipNr = 10;
const neueIp = () => `198.51.100.${(ipNr++ % 240) + 10}`;
/** Anfrage mit Admin-Kopf (Passwort oder Sitzung „s.…“) */
const mit = (key, ip = '203.0.113.7') => ({ 'x-admin-key': key, 'x-forwarded-for': ip });
const A = (key, method, p, body, ip) => req(method, p, body, mit(key, ip));
const leseJson = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));
const admins = () => leseJson('admins.json').admins;
const warte = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(100); } return false; };
/**
 * Oberfläche ohne Browser: die echten Funktionen fillMail/mailForm und fillCompany/companyForm aus public/js/admin/admin.js in einer VM
 * mit Attrappen-Feldern (value wie ein <input>: null → '', sonst Text) — Einstellungen laden und unverändert zurückschicken, wie
 * saveSettings es bei jedem Speichern tut. → { mail, company } für den Patch
 */
function formularRunde(settings) {
  const aj = readFileSync(path.join(ROOT, 'public/js/admin/admin.js'), 'utf8');
  const stueck = (von, bis) => { const a = aj.indexOf(von), b = aj.indexOf(bis, a); if (a < 0 || b < 0) throw new Error(`admin.js: ${von} nicht gefunden`); return aj.slice(a, b); };
  const felder = new Map();
  const feld = () => { let v = ''; return { get value() { return v; }, set value(x) { v = x === null ? '' : String(x); }, checked: false, placeholder: '', title: '' }; };
  const ctx = { $: (sel) => { if (!felder.has(sel)) felder.set(sel, feld()); return felder.get(sel); }, DATA: { settings }, renderPflicht: () => {} };
  vm.runInNewContext(`${stueck('function mailForm() {', 'async function mailTest(')}\n${stueck('function fillCompany() {', '/** Rechtstexte-Felder')}
${stueck('const ALTER_HOSTER_STANDARD =', '\n')}\n${stueck('function companyForm() {', 'const PLATZHALTER =')}
fillCompany(); fillMail(DATA.settings.mail); this.ergebnis = { mail: mailForm(), company: companyForm() };`, ctx);
  return ctx.ergebnis;
}
/** Protokollzeilen kommen über stdout/stderr und können nach der HTTP-Antwort eintreffen → kurz warten */
const imLog = (...res) => warte(() => res.every((re) => re.test(logText)), 3000);
async function anmelden(email, passwort, ip = neueIp()) { return req('POST', '/api/admin/anmelden', { email, passwort }, { 'x-forwarded-for': ip }); }
/** Einladungslink aus der letzten Mail an diese Adresse */
async function einladungsLink(an) {
  let m = null;
  await warte(() => (m = smtp.got.filter((x) => x.rcpts.includes(an)).at(-1)));
  return { mail: m, token: (m?.text.match(/admin\?einladung=([A-Za-z0-9_-]{43})/) || [])[1] || null };
}
/** Passkey registrieren über einen Start-/Fertig-Weg (Mein Zugang oder Einladung) */
async function registriere(auth, { start, fertig, key, extra = {}, f = {}, name = 'Test-Passkey', origin = ORIGIN, ip }) {
  const s = await req('POST', start, extra, key ? mit(key, ip) : { 'x-forwarded-for': ip || '203.0.113.7' });
  if (!s.json?.ok) return { start: s };
  const antwort = auth.create(s.json.optionen, origin, f);
  const r = await req('POST', fertig, { ...extra, challengeId: s.json.challengeId, antwort, name }, key ? mit(key, ip) : { 'x-forwarded-for': ip || '203.0.113.7' });
  return { start: s, r, challengeId: s.json.challengeId, antwort };
}
async function passkeyAnmelden(auth, { f = {}, origin = ORIGIN, ip = neueIp(), ueberschreib } = {}) {
  const s = await req('POST', '/api/admin/passkey/start', {}, { 'x-forwarded-for': ip });
  if (!s.json?.ok) return { start: s, r: s };
  const antwort = auth.get(s.json.optionen, origin, f);
  if (ueberschreib) ueberschreib(antwort);
  return { start: s, r: await req('POST', '/api/admin/passkey/anmelden', { challengeId: s.json.challengeId, antwort }, { 'x-forwarded-for': ip }), challengeId: s.json.challengeId, antwort, ip };
}

const ORDER = (id, extra = {}) => ({ orderId: id, accessKey: 'k-' + id, createdAt: new Date(Date.now() - 864e5).toISOString(), status: 'neu', payment: 'vorkasse', paymentStatus: 'offen', paidAt: null,
  customer: { name: 'Erika Beispiel', email: 'kundin@example.invalid', street: 'Weg 1', zip: '12345', city: 'Stadt', note: '' },
  lines: [{ product: 'vase', qty: 1, saucer: false, config: { product: 'vase', preset: 'flasche', height: 150 }, color: 'elfenbein', colorName: 'Elfenbein', unit: 24.9, line: 24.9 }],
  subtotal: 24.9, shipping: 4.9, total: 29.8, invoiceNo: `RE-2026-${id.slice(-4)}`, completedAt: new Date(Date.now() - 864e5).toISOString(), filesComplete: true, trackingNo: '', adminNote: '', history: [], ...extra });

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true });
  for (const id of ['FS-261128-ADM001', 'FS-261128-ADM002']) { mkdirSync(path.join(ORDERS, id), { recursive: true }); writeFileSync(path.join(ORDERS, id, 'order.json'), JSON.stringify(ORDER(id))); }
  smtp = await fakeSmtp();
  port = await freePort();
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
    adminKey: PW, wartung: { aktiv: false },
    // Bank und BIC wie von einem älteren Stand geschrieben (doppeltes Leerzeichen, klein mit Leerzeichen) — unverändert zurückgeschickt keine Änderung
    company: { name: 'formsam', owner: 'Paula Probe', email: 'Chef@Shop.example', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', bank: 'Sparkasse  Probstadt', bic: 'dresde ff' },
    paypal: { enabled: false, sandbox: true, clientId: 'PPCLIENT', secret: 'PPSECRET' },
    mail: { enabled: true, host: '127.0.0.1', port: smtp.port, secure: 'none', user: 'shop', pass: 'smtp-geheim', from: 'shop@shop.example', fromName: 'formsam',
      replyTo: '', adminTo: 'admin@shop.example', adminCopy: false, autoStatusMails: false, publicUrl: ORIGIN, allowSelfSigned: false },
  }));
  await start();

  console.log('\n— Migration: bisheriges Admin-Passwort = Inhaber');
  const st0 = leseJson('settings.json');
  let liste = admins();
  const inh = liste[0];
  check(liste.length === 1 && inh.name === 'Inhaber' && inh.rolle === 'inhaber' && inh.aktiv && inh.email === 'chef@shop.example' && inh.pwHash === st0.adminKeyHash && st0.adminsSync === st0.adminKeyHash
    && /^[A-Za-z0-9_-]{22}$/.test(inh.userHandle) && !JSON.stringify(liste).includes(PW), 'admins.json: ein Inhaber „Inhaber“ mit E-Mail aus den Firmendaten und dem bisherigen Hash (kein Klartext)', liste);
  check(await imLog(/Inhaber-Konto „Inhaber“ \(chef@shop\.example\) angelegt/), 'Startprotokoll meldet die Migration');
  let r = await A(PW, 'GET', '/api/admin/data');
  check(r.status === 200, 'Kopf x-admin-key mit bisherigem Passwort → 200 (Werkzeuge, alte Tabs)');
  r = await A(PW, 'GET', '/api/admin/ich');
  check(r.json?.ich?.rolle === 'inhaber' && r.json.via === 'kopf' && r.json.haupt === true && r.json.passkey?.rpId === RPID, 'GET ich über den Kopf: Inhaber, Haupt-Inhaber, Passkey-Domain shop.example', r.json);
  check(!/pwHash|userHandle|publicKey|adminsSync/.test(JSON.stringify((await A(PW, 'GET', '/api/admin/data')).json?.settings)), 'Admin-Daten ohne Hashes/Abgleich');
  r = await anmelden('chef@shop.example', PW);
  const sInh = r.json?.sitzung;
  check(r.status === 200 && /^s\.[A-Za-z0-9_-]{43}$/.test(sInh || '') && r.json.ich?.name === 'Inhaber', 'Anmeldung mit E-Mail + Passwort → Sitzung „s.<Token>“', r.json);
  r = await anmelden('', PW);
  check(r.status === 200 && r.json?.ich?.rolle === 'inhaber', 'Anmeldung ohne E-Mail mit dem Inhaber-Passwort (wie bisher) → Sitzung');
  r = await anmelden('CHEF@shop.example ', PW);
  check(r.status === 200, 'E-Mail ohne Rücksicht auf Groß-/Kleinschreibung und Leerzeichen');
  check((await A(sInh, 'GET', '/api/admin/data')).status === 200 && (await A(sInh, 'GET', '/api/admin/ich')).json?.via === 'sitzung', 'Sitzung im Kopf x-admin-key → 200 (via sitzung)');
  check((await A('s.' + 'A'.repeat(43), 'GET', '/api/admin/data')).status === 401, 'unbekannte Sitzung → 401');
  const sitz = leseJson('admin-sitzungen.json');
  check(Object.keys(sitz).every((k) => /^[0-9a-f]{64}$/.test(k)) && !JSON.stringify(sitz).includes(sInh.slice(2)), 'admin-sitzungen.json: nur SHA-256 der Tokens');
  r = await anmelden('chef@shop.example', 'falsch-falsch');
  const r2 = await anmelden('niemand@shop.example', PW);
  check(r.status === 401 && r2.status === 401 && r.json.error === r2.json.error, 'falsches Passwort und unbekannte E-Mail → gleiche 401-Meldung');
  check(await imLog(/Admin-Anmeldung: „Inhaber“ \(inhaber\) per Passwort/, /Admin-Anmeldung fehlgeschlagen \(Passwort: unbekannte E-Mail\)/)
    && !logText.includes(PW) && !logText.includes('falsch-falsch') && !logText.includes('niemand@shop.example') && !logText.includes(sInh.slice(2)), 'Protokoll: Anmeldungen ohne Passwörter, Tokens und eingetippte fremde Adressen');

  console.log('\n— Einladung');
  r = await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Anna Admin', email: 'Anna@Shop.example', rolle: 'admin' });
  check(r.status === 200 && r.json.benutzer?.rolle === 'admin' && r.json.benutzer.eingerichtet === false && /^https:\/\/shop\.example\/admin\?einladung=[A-Za-z0-9_-]{43}$/.test(r.json.link || ''),
    'Benutzer einladen → 200, Link auf die Einrichtungsseite', r.json);
  let { mail: m, token: tAnna } = await einladungsLink('anna@shop.example');
  check(!!tAnna && m.subject === 'Einladung in den Admin-Bereich von formsam' && /Inhaber hat dich in den Admin-Bereich/.test(m.text) && /48 Stunden/.test(m.text) && m.html.includes('Zugang einrichten') && r.json.link.endsWith(tAnna),
    'Einladungsmail mit einmaligem Link (48 Stunden) an die eingeladene Adresse', m?.subject);
  check(!JSON.stringify(admins()).includes(tAnna) && admins()[1].einladung?.hash === sha256(tAnna).toString('hex'), 'admins.json: Token nur als SHA-256');
  check((await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Anna Zwei', email: 'anna@shop.example', rolle: 'admin' })).status === 400, 'gleiche E-Mail noch einmal → 400');
  check((await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'X', email: 'x@shop.example', rolle: 'admin' })).status === 400
    && (await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Xaver', email: 'kein-mail', rolle: 'admin' })).status === 400
    && (await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Xaver', email: 'x@shop.example', rolle: 'chef' })).status === 400, 'Name zu kurz, E-Mail ungültig, unbekannte Rolle → 400');
  r = await req('POST', '/api/admin/einladung', { token: tAnna });
  check(r.status === 200 && r.json.name === 'Anna Admin' && r.json.email === 'anna@shop.example' && r.json.passkey?.rpId === RPID, 'Einrichtungsseite: Einladung gültig (Name, E-Mail, Passkey-Domain)');
  check((await req('POST', '/api/admin/einladung', { token: 'A'.repeat(43) })).status === 400 && (await req('POST', '/api/admin/einladung', { token: 'kurz' })).status === 400, 'falsches Token → 400');
  check((await req('POST', '/api/admin/einladung/passwort', { token: tAnna, passwort: 'kurz' })).status === 400
    && (await req('POST', '/api/admin/einladung/passwort', { token: tAnna, passwort: 'formsam-admin' })).status === 400, 'Passwort zu kurz bzw. altes Standard-Passwort → 400');
  r = await req('POST', '/api/admin/einladung/passwort', { token: tAnna, passwort: 'anna-passwort-1' });
  let sAnna = r.json?.sitzung;
  check(r.status === 200 && /^s\./.test(sAnna || '') && r.json.ich?.hatPasswort === true, 'Passwort über die Einladung gesetzt → angemeldet');
  check((await req('POST', '/api/admin/einladung/passwort', { token: tAnna, passwort: 'anna-passwort-2' })).status === 400 && (await req('POST', '/api/admin/einladung', { token: tAnna })).status === 400, 'Einladung danach verbraucht → 400');
  check((await anmelden('anna@shop.example', 'anna-passwort-1')).status === 200, 'Anna meldet sich mit E-Mail + Passwort an');
  // erneut einladen: alter Link ungültig, neuer gilt
  r = await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Carl Cutter', email: 'carl@shop.example', rolle: 'admin' });
  const idCarl = r.json?.benutzer?.id;
  const tCarl1 = (await einladungsLink('carl@shop.example')).token;
  r = await A(sInh, 'POST', '/api/admin/benutzer/erneut', { id: idCarl });
  await warte(() => smtp.got.filter((x) => x.rcpts.includes('carl@shop.example')).length >= 2);
  const tCarl2 = (await einladungsLink('carl@shop.example')).token;
  check(r.status === 200 && tCarl2 && tCarl2 !== tCarl1 && (await req('POST', '/api/admin/einladung', { token: tCarl1 })).status === 400 && (await req('POST', '/api/admin/einladung', { token: tCarl2 })).status === 200,
    'neue Einladung: alter Link ungültig, neuer gilt');
  // Tippfehler in der Adresse: Korrektur (und Deaktivieren) lässt den alten Link verfallen
  r = await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Emil Eintipp', email: 'emil@exmaple.test', rolle: 'inhaber' });
  const idEmil = r.json?.benutzer?.id;
  const tEmil1 = (await einladungsLink('emil@exmaple.test')).token;
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idEmil, email: 'emil@example.test' });
  check(r.status === 200 && r.json.einladungVerworfen === true && r.json.benutzer.einladungBis === null && admins().find((a) => a.id === idEmil).einladung === null,
    'E-Mail korrigiert: offene Einladung verworfen (Antwort, Liste, Datei)', r.json);
  check((await req('POST', '/api/admin/einladung', { token: tEmil1 })).status === 400 && (await req('POST', '/api/admin/einladung/passwort', { token: tEmil1, passwort: 'fremder-zugang-1' })).status === 400,
    'Link an die alte (vertippte) Adresse → 400, kein Passwort setzbar');
  r = await A(sInh, 'POST', '/api/admin/benutzer/erneut', { id: idEmil });
  const tEmil2 = (await einladungsLink('emil@example.test')).token;
  check(r.status === 200 && !!tEmil2 && (await req('POST', '/api/admin/einladung', { token: tEmil2 })).json?.email === 'emil@example.test', 'neue Einladung an die korrigierte Adresse gilt');
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idEmil, aktiv: false });
  check(r.status === 200 && r.json.einladungVerworfen === true, 'Deaktivieren verwirft die offene Einladung');
  await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idEmil, aktiv: true });
  check((await req('POST', '/api/admin/einladung', { token: tEmil2 })).status === 400, 'nach erneutem Aktivieren gilt der alte Link nicht wieder');
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idEmil, name: 'Emil Eintipp' });
  check(r.status === 200 && r.json.einladungVerworfen === false, 'Änderung ohne neue Adresse: nichts verworfen');
  check(await imLog(/Admin-Benutzer „Emil Eintipp“: E-Mail geändert, offene Einladung verworfen/), 'Protokoll: Einladung verworfen');
  check((await A(sInh, 'POST', '/api/admin/benutzer/loeschen', { id: idEmil })).status === 200, 'Emil wieder gelöscht');
  // noch eine offene Einladung (Ablauf prüft Teil 3 nach dem Neustart)
  r = await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Erik Eilig', email: 'erik@shop.example', rolle: 'admin' });
  const tErik = (await einladungsLink('erik@shop.example')).token;
  r = await A(sInh, 'GET', '/api/admin/benutzer');
  check(r.status === 200 && r.json.benutzer.length === 4 && !/pwHash|userHandle|publicKey|"hash"/.test(r.text), 'Benutzerliste ohne Hashes, Schlüssel und Kennungen', r.json?.benutzer?.length);

  console.log('\n— Rollen je Route (Admin darf keine Benutzer/Zugangsdaten/Komplett-Export)');
  check((await A(sAnna, 'GET', '/api/admin/data')).status === 200 && (await A(sAnna, 'GET', '/api/admin/ich')).json?.ich?.rolle === 'admin', 'Admin: Daten 200, Rolle admin');
  for (const [m2, p2, b2] of [['GET', '/api/admin/benutzer'], ['POST', '/api/admin/benutzer/einladen', { name: 'Xaver', email: 'x@shop.example', rolle: 'inhaber' }],
    ['POST', '/api/admin/benutzer/aendern', { id: inh.id, rolle: 'admin' }], ['POST', '/api/admin/benutzer/loeschen', { id: inh.id }], ['POST', '/api/admin/benutzer/erneut', { id: idCarl }],
    ['POST', '/api/admin/benutzer/passkey-widerrufen', { id: inh.id, passkeyId: 'x' }], ['GET', '/api/admin/export'], ['GET', '/api/admin/orders.csv'],
    // unklaren PayPal-Einzug ohne Nachfrage als „nicht abgebucht“ freigeben: nur der Inhaber (prüfen darf jeder Admin)
    ['POST', '/api/admin/paypal-pruefen', { id: 'PPUNKLARTEST0001', freigeben: true }]]) {
    r = await A(sAnna, m2, p2, b2);
    check(r.status === 403 && r.json?.code === 'rolle', `Admin: ${m2} ${p2} → 403`, r.status);
  }
  check((await A(sInh, 'GET', '/api/admin/export')).status === 200 && (await A(sInh, 'GET', '/api/admin/orders.csv')).status === 200, 'Inhaber: Export und CSV → 200');
  r = await A(sAnna, 'POST', '/api/admin/paypal-pruefen', { id: 'PPUNKLARTEST0001' });
  check(r.status === 200 && r.json?.ergebnis === 'erledigt' && (await A(sInh, 'POST', '/api/admin/paypal-pruefen', { id: 'PPUNKLARTEST0001', freigeben: true })).json?.ergebnis === 'erledigt',
    'Admin: „Bei PayPal prüfen“ → 200 (nichts offen: erledigt); Inhaber darf freigeben', r.json);
  const st = (await A(sAnna, 'GET', '/api/admin/data')).json.settings;
  const ui = (extra = {}) => ({ baseRev: (st.rev ?? 0), mail: { ...st.mail, pass: '' }, paypal: { enabled: st.paypal.enabled, sandbox: st.paypal.sandbox, clientId: st.paypal.clientId, secret: '' }, ...extra });
  const speicher = async (key, patch) => { const cur = (await A(key, 'GET', '/api/admin/data')).json.settings; return A(key, 'POST', '/api/admin/settings', { ...patch, baseRev: cur.rev }); };
  r = await speicher(sAnna, { ...ui(), shop: { lieferzeit: '6–9 Werktage' } });
  check(r.status === 200, 'Admin: Einstellungen mit unveränderten Zugangsdaten (wie die Oberfläche sie mitschickt) → 200', r.json);
  for (const [label, patch] of [['SMTP-Host', { mail: { ...st.mail, pass: '', host: 'smtp.boese.example' } }], ['SMTP-Passwort', { mail: { ...st.mail, pass: 'neu' } }],
    ['SMTP-Benutzer', { mail: { ...st.mail, pass: '', user: 'anderer' } }], ['öffentliche Adresse', { mail: { ...st.mail, pass: '', publicUrl: 'https://boese.example' } }],
    ['PayPal-Client-ID', { paypal: { ...ui().paypal, clientId: 'ANDERS' } }], ['PayPal-Secret', { paypal: { ...ui().paypal, secret: 'neu' } }], ['PayPal-Sandbox', { paypal: { ...ui().paypal, sandbox: false } }],
    ['Wartungs-Kennwort', { wartung: { aktiv: false, kennwort: 'wartung-neu' } }],
    ['SMTP-Host als Objekt {"toString":1}', { mail: { ...st.mail, pass: '', host: { toString: 1 } } }], ['SMTP-Port als Objekt', { mail: { ...st.mail, pass: '', port: { valueOf: 1 } } }]]) {
    r = await speicher(sAnna, patch);
    check(r.status === 403 && r.json?.code === 'rolle', `Admin: ${label} ändern → 403, nichts gespeichert`, r.json);
  }
  // Bankverbindung (Ziel jeder Vorkasse-Überweisung) und Absender-/Meldeadressen: nur der Inhaber — sonst ließen sich Zahlungen und
  // Bestellmeldungen still umleiten (auch nach dem Deaktivieren des Zugangs, die Einstellung bliebe)
  const firma = { ...st.company };
  for (const [label, patch] of [['IBAN', { company: { ...firma, iban: 'DE89 3704 0044 0532 0130 00' } }], ['BIC', { company: { ...firma, bic: 'COBADEFFXXX' } }],
    ['Bank', { company: { ...firma, bank: 'Fremdbank' } }], ['Inhaber:in (Empfänger)', { company: { ...firma, owner: 'Fremdes Konto' } }],
    ['IBAN als Objekt', { company: { ...firma, iban: { toString: 1 } } }], ['E-Mail-Adresse des Shops (Ersatz für die Admin-Adresse, Widerruf)', { company: { ...firma, email: 'kontakt@boese.example' } }],
    ['Admin-Adresse', { mail: { ...st.mail, pass: '', adminTo: 'mitarbeiter@boese.example' } }], ['Admin-Adresse zusätzlich', { mail: { ...st.mail, pass: '', adminTo: 'admin@shop.example, mitlesen@boese.example' } }],
    ['Reply-To', { mail: { ...st.mail, pass: '', replyTo: 'antwort@boese.example' } }], ['Absender-Adresse', { mail: { ...st.mail, pass: '', from: 'shop@boese.example' } }],
    ['Absender-Name', { mail: { ...st.mail, pass: '', fromName: 'Fremdshop' } }]]) {
    r = await speicher(sAnna, patch);
    check(r.status === 403 && r.json?.code === 'rolle' && /nur der Inhaber/.test(r.json.error), `Admin: ${label} ändern → 403, nichts gespeichert`, r.json);
  }
  r = await speicher(sAnna, { ...ui(), company: { ...firma, iban: String(firma.iban).toLowerCase().replace(/\s+/g, ''), name: 'formsam Werkstatt' } });
  check(r.status === 200 && leseJson('settings.json').company.name === 'formsam Werkstatt' && leseJson('settings.json').company.bank === 'Sparkasse Probstadt',
    'Admin: übrige Firmenangaben mit unveränderter Bankverbindung (IBAN anders geschrieben, Bank/BIC wie ein älterer Stand) → 200', r.json);
  r = await speicher(sAnna, { ...ui(), mail: { ...st.mail, pass: '', adminTo: ' admin@shop.example ', adminCopy: true } });
  check(r.status === 200 && leseJson('settings.json').mail.adminCopy === true, 'Admin: „Kopie an mich“ umschalten mit derselben Adresse (mit Leerzeichen) → 200', r.json);
  const st1 = leseJson('settings.json');
  check(st1.mail.host === '127.0.0.1' && st1.mail.pass === 'smtp-geheim' && st1.paypal.clientId === 'PPCLIENT' && st1.mail.publicUrl === ORIGIN && !st1.wartung?.hash, 'Zugangsdaten unverändert');
  check(st1.company.iban === firma.iban && st1.company.owner === 'Paula Probe' && st1.company.email === 'chef@shop.example' && st1.mail.adminTo === 'admin@shop.example' && !st1.mail.replyTo && st1.mail.from === 'shop@shop.example' && st1.mail.fromName === 'formsam',
    'Bankverbindung und Mail-Adressen unverändert', { c: st1.company, m: st1.mail });
  // Inhaber (frische Sitzung): IBAN und Admin-Adresse ändern → Hinweis an alle Inhaber und an die BISHERIGE Admin-Adresse
  const vorHinweis = smtp.got.length;
  r = await speicher(sInh, { company: { ...firma, iban: 'de89 3704 0044 0532 0130 00' }, mail: { ...st.mail, pass: '', adminTo: 'neu@shop.example' } });
  check(r.status === 200 && leseJson('settings.json').company.iban === 'DE89 3704 0044 0532 0130 00' && leseJson('settings.json').mail.adminTo === 'neu@shop.example', 'Inhaber: IBAN und Admin-Adresse ändern → 200', r.json);
  let hinweis = null;
  await warte(() => (hinweis = smtp.got.slice(vorHinweis).find((m) => /geändert/.test(m.subject))));
  check(hinweis && hinweis.rcpts.includes('chef@shop.example') && hinweis.rcpts.includes('admin@shop.example') && !hinweis.rcpts.includes('neu@shop.example')
    && /IBAN: DE00 … 0000 → DE89 … 3000/.test(hinweis.text) && /admin@shop\.example → neu@shop\.example/.test(hinweis.text) && /Inhaber/.test(hinweis.text) && !/0532 0130/.test(hinweis.text + hinweis.html),
    'Hinweis-Mail an den Inhaber und die bisherige Admin-Adresse (nicht die neue): alt → neu, IBAN maskiert, wer', hinweis && { rcpts: hinweis.rcpts, subject: hinweis.subject, text: hinweis.text.slice(0, 600) });
  check(await imLog(/🏦 Einstellungen: IBAN, Admin-Adresse \(Kopien und Meldungen\) geändert von „Inhaber“/), 'Protokoll: Bankverbindung/Admin-Adresse geändert, ohne Werte');
  r = await speicher(sInh, { mail: { ...st.mail, pass: '' } });
  check(r.status === 200 && leseJson('settings.json').mail.adminTo === 'admin@shop.example', 'Inhaber: Admin-Adresse zurück → 200');
  // Absender-Name leer gespeichert (der Mailer versendet dann als „formsam“): die Oberfläche zeigte dafür „formsam“ und schickte es bei
  // jedem Speichern mit — das ist keine Änderung (sonst 403 für Mitarbeiter bei jedem Speichern und eine falsche Hinweis-Mail)
  const vorLeer = smtp.got.length;
  r = await speicher(sInh, { mail: { ...st.mail, pass: '', fromName: '' } });
  check(r.status === 200 && leseJson('settings.json').mail.fromName === '', 'Inhaber: Absender-Name leeren → 200, gespeichert leer', r.json);
  const stLeer = (await A(sAnna, 'GET', '/api/admin/data')).json.settings;
  const { fromName: _ohneName, ...mailOhneName } = stLeer.mail;
  for (const [label, mail] of [['„formsam“ (wie die bisherige Oberfläche ihn für leer anzeigte)', { ...stLeer.mail, fromName: 'formsam' }], ['leer', { ...stLeer.mail, fromName: '' }],
    ['„ formsam “ mit Leerzeichen', { ...stLeer.mail, fromName: ' formsam ' }], ['ohne das Feld', mailOhneName]]) {
    r = await speicher(sAnna, { mail: { ...mail, pass: '' }, shop: { lieferzeit: '6–9 Werktage' } });
    check(r.status === 200, `Admin: Einstellungen speichern mit Absender-Name ${label}, gespeichert ist er leer → 200`, r.json);
  }
  r = await speicher(sInh, { mail: { ...stLeer.mail, pass: '', fromName: 'formsam' } });
  await sleep(1200);
  check(r.status === 200 && !smtp.got.slice(vorLeer).some((m) => /Absender-Name/.test(`${m.subject}${m.text}`)) && !(await imLog(/🏦 Einstellungen: Absender-Name/)),
    'Inhaber: leer ↔ „formsam“ → 200 ohne Hinweis-Mail und ohne Protokollzeile (der Versand ändert sich nicht)', smtp.got.slice(vorLeer).map((m) => m.subject));
  r = await speicher(sAnna, { mail: { ...stLeer.mail, pass: '', fromName: 'Fremdshop' } });
  check(r.status === 403 && r.json?.code === 'rolle', 'Admin: ein wirklich anderer Absender-Name → weiterhin 403', r.json);
  const stFirma = (await A(sAnna, 'GET', '/api/admin/data')).json.settings.company;
  r = await speicher(sAnna, { company: { ...stFirma, iban: ` ${String(stFirma.iban).toLowerCase()} `, bic: String(stFirma.bic).toLowerCase(), email: String(stFirma.email).toUpperCase(), bank: ` ${stFirma.bank}  ` } });
  check(r.status === 200, 'Admin: Bankverbindung und Shop-Adresse unverändert, nur anders geschrieben (Groß/Klein, Leerzeichen) → 200', r.json);
  // Die Oberfläche selbst: Einstellungen laden und unverändert speichern (saveSettings schickt mail und company immer ganz mit) — mit
  // Reply-To und leerem Absender-Namen. Ein Feld, das fillMail/fillCompany nicht füllt, ginge leer zurück (Gegenprüfung: Reply-To)
  const vorReply = smtp.got.length;
  r = await speicher(sInh, { mail: { ...(await A(sInh, 'GET', '/api/admin/data')).json.settings.mail, pass: '', replyTo: 'Antwort@Shop.example', fromName: '' } });
  check(r.status === 200 && leseJson('settings.json').mail.replyTo === 'Antwort@Shop.example' && await warte(() => smtp.got.slice(vorReply).some((m) => /Reply-To/.test(m.subject))),
    'Inhaber: Reply-To setzen, Absender-Name leer → 200 (mit Hinweis-Mail)', r.json);
  const vorRunde = leseJson('settings.json'), vorRundeMails = smtp.got.length;
  const stRunde = (await A(sAnna, 'GET', '/api/admin/data')).json.settings;
  const runde = formularRunde(stRunde);
  const GESCHUETZT = { mail: ['adminTo', 'replyTo', 'from', 'fromName', 'host', 'user', 'publicUrl'], company: ['iban', 'bic', 'bank', 'owner', 'email'] };
  const abweichend = Object.entries(GESCHUETZT).flatMap(([b, ks]) => ks.filter((k) => runde[b][k] !== String(stRunde[b][k] ?? '')).map((k) => [b, k, stRunde[b][k], runde[b][k]]));
  check(!abweichend.length && /<input id="m-fromname" placeholder="formsam"/.test(readFileSync(path.join(ROOT, 'public/admin.html'), 'utf8')),
    'admin.js fillMail/fillCompany → mailForm/companyForm: jedes geschützte Feld kommt unverändert zurück (Reply-To, Absender-Name leer mit Platzhalter „formsam“, IBAN …)', abweichend);
  const ppUi = { enabled: !!stRunde.paypal.enabled, sandbox: !!stRunde.paypal.sandbox, clientId: stRunde.paypal.clientId || '', secret: '' };
  r = await speicher(sAnna, { mail: runde.mail, company: runde.company, paypal: ppUi, shop: { lieferzeit: '6–9 Werktage' } });
  check(r.status === 200, 'Mitarbeiterin: Oberfläche geladen und unverändert gespeichert (mit Reply-To) → 200, kein 403', r.json);
  r = await speicher(sInh, { mail: formularRunde((await A(sInh, 'GET', '/api/admin/data')).json.settings).mail, company: runde.company, paypal: ppUi });
  await sleep(1200);
  const nachRunde = leseJson('settings.json');
  check(r.status === 200 && nachRunde.mail.replyTo === vorRunde.mail.replyTo && nachRunde.mail.fromName === '' && nachRunde.mail.adminTo === vorRunde.mail.adminTo
    && nachRunde.mail.from === vorRunde.mail.from && nachRunde.company.iban === vorRunde.company.iban && !smtp.got.slice(vorRundeMails).some((m) => /geändert/.test(m.subject)),
  'Inhaber: Oberfläche unverändert gespeichert → Reply-To und Absender bleiben, keine Hinweis-Mail', { m: nachRunde.mail, mails: smtp.got.slice(vorRundeMails).map((m) => m.subject) });
  check((await speicher(sAnna, { adminKey: 'admin-passwort-neu' })).status === 400, 'adminKey über die Einstellungen mit einer Sitzung → 400 (Mein Zugang)');
  r = await speicher(sInh, { mail: { ...st.mail, pass: '', fromName: 'formsam Shop' }, paypal: { ...ui().paypal, clientId: 'PPCLIENT2' } });
  check(r.status === 200 && leseJson('settings.json').paypal.clientId === 'PPCLIENT2', 'Inhaber: PayPal-Client-ID ändern → 200');
  check(await imLog(/Einstellungen gespeichert von „Anna Admin“/, /Einstellungen gespeichert von „Inhaber“/), 'Protokoll: Einstellungen mit Namen des Benutzers');

  console.log('\n— Historie: wer hat was getan');
  r = await A(sAnna, 'POST', '/api/admin/order-update', { orderId: 'FS-261128-ADM001', paymentStatus: 'bezahlt', status: 'bezahlt' });
  const h1 = r.json?.order?.history?.at(-1);
  r = await A(PW, 'POST', '/api/admin/order-update', { orderId: 'FS-261128-ADM002', paymentStatus: 'bezahlt', status: 'bezahlt' });
  const h2 = r.json?.order?.history?.at(-1);
  check(h1?.by === 'admin' && h1.wer === 'Anna Admin' && h2?.wer === 'Inhaber', 'Statuswechsel: Historie mit „wer“ (Sitzung bzw. Kopf-Passwort)', [h1, h2]);
  r = await A(sAnna, 'GET', '/admin/druckzettel/FS-261128-ADM001');
  check(r.status === 200 && /<html/i.test(r.text), 'Druckzettel mit Sitzung im Kopf → 200');

  console.log('\n— Letzter Inhaber, eigene Rolle');
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: inh.id, rolle: 'admin' });
  check(r.status === 400 && r.json.code === 'letzter-inhaber', 'einziger Inhaber herabstufen → 400');
  check((await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: inh.id, aktiv: false })).json?.code === 'letzter-inhaber' && (await A(sInh, 'POST', '/api/admin/benutzer/loeschen', { id: inh.id })).json?.code === 'letzter-inhaber',
    'einziger Inhaber deaktivieren / löschen → 400');
  const idAnna = admins().find((a) => a.email === 'anna@shop.example').id;
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idAnna, rolle: 'inhaber' });
  check(r.status === 200 && r.json.benutzer.rolle === 'inhaber', 'Anna zur Inhaberin → 200 (wirkt sofort)');
  check((await A(sAnna, 'GET', '/api/admin/benutzer')).status === 200, 'Anna darf jetzt die Benutzerliste sehen');
  check((await A(sAnna, 'POST', '/api/admin/benutzer/aendern', { id: idAnna, rolle: 'admin' })).json?.code === 'selbst', 'eigene Rolle ändern → 400 (selbst)');
  r = await A(sAnna, 'POST', '/api/admin/benutzer/aendern', { id: inh.id, rolle: 'admin' });
  await warte(() => leseJson('settings.json').adminKeyHash === admins().find((a) => a.id === idAnna).pwHash, 3000);
  check(r.status === 200 && (await A(PW, 'GET', '/api/admin/data')).status === 401 && leseJson('settings.json').adminKeyHash === admins().find((a) => a.id === idAnna).pwHash,
    'Inhaber herabgestuft: Haupt-Inhaberin ist Anna, ihr Hash steht in settings.adminKeyHash, das alte Kopf-Passwort gilt nicht mehr');
  check((await A('anna-passwort-1', 'GET', '/api/admin/data', undefined, neueIp())).json?.settings !== undefined, 'Kopf x-admin-key mit Annas Passwort → Haupt-Inhaberin');
  r = await A(sAnna, 'POST', '/api/admin/benutzer/aendern', { id: inh.id, rolle: 'inhaber' });
  check(r.status === 200 && (await A(PW, 'GET', '/api/admin/data', undefined, neueIp())).status === 200, 'wieder Inhaber (erster in der Liste) → altes Kopf-Passwort gilt wieder');
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idAnna, rolle: 'admin' });
  check(r.status === 200, 'Anna wieder Admin');

  console.log('\n— Sitzungen: Abmelden, Passwortwechsel, Deaktivieren, alle beenden');
  const sAnna2 = (await anmelden('anna@shop.example', 'anna-passwort-1')).json?.sitzung;
  r = await A(sAnna, 'POST', '/api/admin/ich/passwort', { alt: 'falsch-falsch', neu: 'anna-passwort-2' });
  check(r.status === 400 && r.json.feld === 'alt', 'Passwort ändern mit falschem altem Passwort → 400');
  r = await A(sAnna, 'POST', '/api/admin/ich/passwort', { neu: 'anna-passwort-2' });
  check(r.status === 400, 'ohne altes Passwort/Passkey → 400');
  r = await A(sAnna, 'POST', '/api/admin/ich/passwort', { alt: 'anna-passwort-1', neu: 'anna-passwort-2' });
  check(r.status === 200 && r.json.beendet >= 1 && (await A(sAnna2, 'GET', '/api/admin/data')).status === 401 && (await A(sAnna, 'GET', '/api/admin/data')).status === 200,
    'Passwort geändert: andere Sitzungen beendet, eigene bleibt', r.json);
  check((await anmelden('anna@shop.example', 'anna-passwort-1')).status === 401 && (await anmelden('anna@shop.example', 'anna-passwort-2')).status === 200, 'altes Passwort 401, neues 200');
  r = await A(sAnna, 'POST', '/api/admin/abmelden', {});
  check(r.status === 200 && (await A(sAnna, 'GET', '/api/admin/data')).status === 401, 'Abmelden beendet die Sitzung');
  sAnna = (await anmelden('anna@shop.example', 'anna-passwort-2')).json?.sitzung;
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idAnna, aktiv: false });
  check(r.status === 200 && (await A(sAnna, 'GET', '/api/admin/data')).status === 401 && (await anmelden('anna@shop.example', 'anna-passwort-2')).status === 403, 'deaktiviert: Sitzung endet sofort, Anmeldung → 403');
  await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: idAnna, aktiv: true });
  sAnna = (await anmelden('anna@shop.example', 'anna-passwort-2')).json?.sitzung;
  const sAnna3 = (await anmelden('anna@shop.example', 'anna-passwort-2')).json?.sitzung;
  r = await A(sAnna, 'POST', '/api/admin/ich/sitzungen-beenden', {});
  check(r.status === 200 && r.json.beendet === 2 && (await A(sAnna, 'GET', '/api/admin/data')).status === 401 && (await A(sAnna3, 'GET', '/api/admin/data')).status === 401, 'alle eigenen Sitzungen beenden');
  sAnna = (await anmelden('anna@shop.example', 'anna-passwort-2')).json?.sitzung;
  check(await imLog(/hat das eigene Passwort geändert/, /hat alle eigenen Sitzungen beendet/), 'Protokoll: Passwortwechsel und Sitzungsende');

  console.log('\n— Bremsen');
  const ipB = '192.0.2.50';
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await anmelden('anna@shop.example', `falsch-${i}`, ipB)).status);
  check(codes.slice(0, 10).every((c) => c === 401) && codes[10] === 429, '10 falsche Anmeldungen je IP → 11. Versuch 429', codes);
  check((await anmelden('anna@shop.example', 'anna-passwort-2', ipB)).status === 429 && (await A(PW, 'GET', '/api/admin/data', undefined, ipB)).status === 429, 'gebremste IP: auch richtiges Passwort und Kopf-Passwort → 429');
  check((await A(sAnna, 'GET', '/api/admin/data', undefined, ipB)).status === 200, 'gültige Sitzung aus der gebremsten IP → 200 (Token nicht zu erraten)');
  check((await anmelden('anna@shop.example', 'anna-passwort-2', '192.0.2.51')).status === 200, 'andere IP → 200');
  check(await imLog(/Admin: 10 Fehlversuche \(Passwort\/Passkey\) von 192\.0\.2\.50/), 'Protokoll: Sperre nach 10 Fehlversuchen');
  // fremde Webseite (no-cors-POST, text/plain bzw. Sec-Fetch-Site cross-site): wird abgewiesen, zählt nicht, sperrt nicht
  const ipF = '192.0.2.80', fc = [];
  for (let i = 0; i < 12; i++) fc.push((await req('POST', '/api/admin/passkey/anmelden', '{}', { 'x-forwarded-for': ipF, 'content-type': 'text/plain;charset=UTF-8', origin: 'https://boese.example' })).status);
  for (let i = 0; i < 12; i++) fc.push((await req('POST', '/api/admin/anmelden', JSON.stringify({ email: 'anna@shop.example', passwort: 'x'.repeat(9) }), { 'x-forwarded-for': ipF, 'content-type': null })).status);
  for (let i = 0; i < 12; i++) fc.push((await req('POST', '/api/admin/anmelden', { email: 'anna@shop.example', passwort: `falsch-${i}` }, { 'x-forwarded-for': ipF, 'sec-fetch-site': 'cross-site' })).status);
  check(fc.slice(0, 24).every((c) => c === 415) && fc.slice(24).every((c) => c === 403), 'POST ohne JSON-Content-Type → 415, Sec-Fetch-Site cross-site → 403', fc);
  check((await req('POST', '/api/admin/einladung', 'x', { 'x-forwarded-for': ipF, 'content-type': 'application/x-www-form-urlencoded' })).status === 415
    && (await req('POST', '/api/admin/passkey/start', {}, { 'x-forwarded-for': ipF, 'sec-fetch-site': 'same-site' })).status === 403, 'auch Einladung (Formular) und Passkey-Start (same-site) abgewiesen');
  const pcF = [];
  for (let i = 0; i < 12; i++) pcF.push((await req('POST', '/api/admin/passkey/anmelden', { challengeId: crypto.randomBytes(18).toString('base64url'), antwort: {} }, { 'x-forwarded-for': ipF })).status);
  check(pcF.every((c) => c === 401), 'Passkey-Antwort ohne gültige Challenge → 401', pcF);
  check((await anmelden('anna@shop.example', 'anna-passwort-2', ipF)).status === 200
    && (await req('POST', '/api/admin/anmelden', { email: 'anna@shop.example', passwort: 'anna-passwort-2' }, { 'x-forwarded-for': ipF, 'sec-fetch-site': 'same-origin' })).status === 200,
  'danach von dieser IP: richtiges Passwort → 200 (nichts gezählt; same-origin geht)');
  const ipO = '192.0.2.90';
  const obj = { toString: 1 };
  r = await req('POST', '/api/admin/anmelden', { email: obj, passwort: 'irgendwas-1' }, { 'x-forwarded-for': ipO });
  const r3 = await req('POST', '/api/admin/einladung', { token: obj }, { 'x-forwarded-for': ipO });
  const r4 = await req('POST', '/api/admin/anmelden', { email: ['a'], passwort: 'irgendwas-1' }, { 'x-forwarded-for': ipO });
  check(r.status === 400 && r3.status === 400 && r4.status === 400, 'Eingaben als Objekt/Liste ({"toString":1}) → 400 statt 500', [r.status, r3.status, r4.status]);
  const ipE = '192.0.2.60', ec = [];
  for (let i = 0; i < 21; i++) ec.push((await req('POST', '/api/admin/einladung', { token: crypto.randomBytes(32).toString('base64url') }, { 'x-forwarded-for': ipE })).status);
  check(ec.slice(0, 20).every((c) => c === 400) && ec[20] === 429, 'Einladungs-Token raten: 20 Fehlgriffe je IP → 429', ec.slice(-3));

  console.log('\n— Passkeys: Registrierung (Mein Zugang)');
  r = await A(sInh, 'POST', '/api/admin/ich/passkey/start', {});
  const o = r.json?.optionen;
  check(r.status === 200 && o.rp.id === RPID && o.user.id === inh.userHandle && o.user.name === 'chef@shop.example' && o.authenticatorSelection.residentKey === 'required'
    && o.authenticatorSelection.userVerification === 'required' && JSON.stringify(o.pubKeyCredParams.map((x) => x.alg)) === '[-7,-8,-257]' && o.attestation === 'none' && o.excludeCredentials.length === 0
    && /^[A-Za-z0-9_-]{43}$/.test(o.challenge), 'Optionen: rp.id = Shop-Domain, user.id = Benutzerkennung (keine E-Mail), residentKey/UV required, ES256/EdDSA/RS256', o);
  const pkInh = { es: new Authenticator(-7), ed: new Authenticator(-8), rs: new Authenticator(-257) };
  const reg = (auth, f, extra = {}) => registriere(auth, { start: '/api/admin/ich/passkey/start', fertig: '/api/admin/ich/passkey/fertig', key: sInh, f, ...extra });
  for (const [k, auth] of Object.entries(pkInh)) {
    const x = await reg(auth, {}, { name: `Gerät ${k}` });
    check(x.r?.status === 200 && x.r.json.passkey?.name === `Gerät ${k}`, `Registrierung ${k === 'es' ? 'ES256' : k === 'ed' ? 'EdDSA' : 'RS256'} → 200`, x.r?.json || x.start?.json);
  }
  const gespeichert = admins()[0].passkeys;
  check(gespeichert.length === 3 && gespeichert.every((p) => p.publicKey && !p.publicKey.d && [-7, -8, -257].includes(p.alg) && p.rpId === RPID && p.signCount === 1), 'drei Passkeys gespeichert (nur öffentliche Schlüssel, Zähler 1)', gespeichert);
  r = await A(sInh, 'POST', '/api/admin/ich/passkey/start', {});
  check(r.json?.optionen?.excludeCredentials?.length === 3, 'excludeCredentials nennt die vorhandenen Passkeys');
  let x = await reg(pkInh.es);
  check(x.r?.status === 400 && x.r.json.grund === 'doppelt', 'gleicher Passkey noch einmal → 400');
  const fehlerReg = [
    ['falsche Challenge', { challenge: b64u(crypto.randomBytes(32)) }, 'challenge'], ['falsche Herkunft', { origin: 'https://boese.example' }, 'herkunft'],
    ['crossOrigin', { cd: { crossOrigin: true } }, 'herkunft'], ['falscher Typ', { type: 'webauthn.get' }, 'typ'], ['falsche rpId', { rpId: 'boese.example' }, 'rpid'],
    ['ohne UV', { flags: 0x41 }, 'flags'], ['ohne UP', { flags: 0x44 }, 'flags'], ['Algorithmus ES384', { cose: new Map([...new Authenticator(-7).cose, [3, -35]]) }, 'algorithmus'],
    ['challenge als Liste', { cd: (c) => ({ ...c, challenge: [c.challenge] }) }, 'challenge'], ['crossOrigin als Text "true"', { cd: { crossOrigin: 'true' } }, 'herkunft'],
    ['crossOrigin 1', { cd: { crossOrigin: 1 } }, 'herkunft'], ['origin als Liste', { cd: (c) => ({ ...c, origin: [c.origin] }) }, 'herkunft'],
  ];
  for (const [label, f, grund] of fehlerReg) {
    x = await reg(new Authenticator(-7), f);
    check(x.r?.status === 400 && x.r.json.grund === grund, `Registrierung mit ${label} → 400`, x.r?.json);
  }
  const extraAuth = new Authenticator(-7);
  x = await reg(extraAuth);
  r = await A(sInh, 'POST', '/api/admin/ich/passkey/fertig', { challengeId: x.challengeId, antwort: new Authenticator(-7).create((await A(sInh, 'POST', '/api/admin/ich/passkey/start', {})).json.optionen), name: 'x' });
  check(x.r?.status === 200 && r.status === 400 && r.json.grund === 'challenge', 'Challenge wiederverwendet → 400');
  for (const [label, umbau] of [['rawId', (a) => { a.rawId = { toString: 1 }; }], ['clientDataJSON', (a) => { a.response.clientDataJSON = { toString: 1 }; }],
    ['attestationObject', (a) => { a.response.attestationObject = [1]; }], ['Name', (a, b) => { b.name = { toString: 1 }; }]]) {
    const s0 = await A(sInh, 'POST', '/api/admin/ich/passkey/start', {});
    const neuAuth = new Authenticator(-7), antwort = neuAuth.create(s0.json.optionen), body = { challengeId: s0.json.challengeId, antwort, name: 'x' };
    umbau(antwort, body);
    r = await A(sInh, 'POST', '/api/admin/ich/passkey/fertig', body);
    check(label === 'Name' ? r.status === 200 && r.json.passkey.name === 'Passkey' : r.status === 400 && r.json.grund === 'format', `Registrierung: ${label} als Objekt → ${label === 'Name' ? '200 (Standardname)' : '400'}`, r.json);
    if (label === 'Name') await A(sInh, 'POST', '/api/admin/ich/passkey/loeschen', { id: neuAuth.id });
  }
  r = await A(sAnna, 'POST', '/api/admin/ich/passkey/start', {});
  const fremd = await A(sInh, 'POST', '/api/admin/ich/passkey/fertig', { challengeId: r.json.challengeId, antwort: new Authenticator(-7).create(r.json.optionen), name: 'x' });
  check(fremd.status === 400, 'Challenge eines anderen Benutzers → 400');
  // den zusätzlichen Passkey aus dem Wiederverwendungs-Test wieder entfernen
  const extraId = admins()[0].passkeys.at(-1).id;
  const sExtra = (await passkeyAnmelden(extraAuth)).r.json?.sitzung, sPwInh = (await anmelden('chef@shop.example', PW)).json?.sitzung;
  check(extraId === extraAuth.id && (await A(sInh, 'POST', '/api/admin/ich/passkey/loeschen', { id: extraId })).status === 200 && admins()[0].passkeys.length === 3, 'Passkey löschen → 200');
  check((await A(sExtra, 'GET', '/api/admin/data')).status === 401 && (await A(sPwInh, 'GET', '/api/admin/data')).status === 200 && (await A(sInh, 'GET', '/api/admin/data')).status === 200,
    'gelöschter Passkey: damit geöffnete Sitzung endet, andere bleiben');
  r = await A(sInh, 'POST', '/api/admin/ich/passkey/umbenennen', { id: pkInh.es.id, name: 'Mein Mac' });
  check(r.status === 200 && admins()[0].passkeys.find((p) => p.id === pkInh.es.id).name === 'Mein Mac', 'Passkey umbenennen');

  console.log('\n— Passkeys: Anmeldung');
  r = await req('POST', '/api/admin/passkey/start', {});
  check(r.status === 200 && r.json.optionen.rpId === RPID && r.json.optionen.userVerification === 'required' && r.json.optionen.allowCredentials.length === 0, 'Anmelde-Optionen: rpId, UV required, keine Liste (auffindbar)');
  for (const [k, auth] of Object.entries(pkInh)) {
    x = await passkeyAnmelden(auth);
    check(x.r.status === 200 && /^s\./.test(x.r.json.sitzung) && x.r.json.ich.id === inh.id, `Anmeldung mit Passkey ${k === 'es' ? 'ES256' : k === 'ed' ? 'EdDSA' : 'RS256'} → Sitzung als Inhaber`, x.r.json);
  }
  const sPk = x.r.json.sitzung;
  check((await A(sPk, 'GET', '/api/admin/data')).status === 200, 'Passkey-Sitzung gilt');
  const pkNachher = admins()[0].passkeys.find((p) => p.id === pkInh.es.id);
  check(pkNachher.signCount === 2 && !!pkNachher.lastUsedAt && !!admins()[0].lastLoginAt, 'Zähler und letzte Benutzung gespeichert');
  const fehlerAnm = [
    ['falsche Challenge', { challenge: b64u(crypto.randomBytes(32)) }, 'challenge'], ['falsche Herkunft', { origin: 'https://boese.example' }, 'herkunft'], ['http statt https', { origin: 'http://shop.example' }, 'herkunft'],
    ['falscher Typ', { type: 'webauthn.create' }, 'typ'], ['falsche rpId', { rpId: 'boese.example' }, 'rpid'], ['ohne UV', { flags: 0x01 }, 'flags'], ['ohne UP', { flags: 0x04 }, 'flags'],
    ['verfälschte Signatur', { signatur: true }, 'signatur'], ['fremder userHandle', { userHandle: admins()[1].userHandle }, 'benutzer'], ['ohne userHandle', { userHandle: null }, 'benutzer'],
    ['challenge als Liste', { cd: (c) => ({ ...c, challenge: [c.challenge] }) }, 'challenge'], ['crossOrigin als Text "true"', { cd: { crossOrigin: 'true' } }, 'herkunft'],
    ['crossOrigin true', { cd: { crossOrigin: true } }, 'herkunft'], ['userHandle als Zahl', { userHandle: 5 }, 'format'],
  ];
  for (const [label, f, grund] of fehlerAnm) {
    x = await passkeyAnmelden(pkInh.es, { f });
    check(x.r.status === 401 && x.r.json.grund === grund, `Anmeldung mit ${label} → 401`, x.r.json);
  }
  x = await passkeyAnmelden(pkInh.es, { f: { cd: (c) => ({ type: c.type, challenge: c.challenge, origin: c.origin }) } });
  check(x.r.status === 200, 'clientData ohne crossOrigin (ältere Browser) → 200', x.r.json);
  for (const [label, umbau] of [['rawId', (a) => { a.rawId = { toString: 1 }; a.id = undefined; }], ['clientDataJSON', (a) => { a.response.clientDataJSON = { toString: 1 }; }], ['signature', (a) => { a.response.signature = [1, 2]; }]]) {
    x = await passkeyAnmelden(pkInh.es, { ueberschreib: umbau });
    check(x.r.status === 401 && ['unbekannt', 'format'].includes(x.r.json?.grund), `Anmeldung: ${label} als Objekt → 401 statt 500`, x.r.json);
  }
  pkInh.es.signCount = admins()[0].passkeys.find((p) => p.id === pkInh.es.id).signCount;
  const vorRueck = admins()[0].passkeys.find((p) => p.id === pkInh.es.id).signCount;
  x = await passkeyAnmelden(pkInh.es, { f: { zaehler: 1 } });
  check(x.r.status === 401 && x.r.json.grund === 'zaehler' && await imLog(/Zähler-Rückschritt/), 'Zähler-Rückschritt (geklonter Schlüssel?) → 401 + Protokoll', [vorRueck, x.r.json]);
  x = await passkeyAnmelden(pkInh.es, { f: { zaehler: 0 } });
  check(x.r.status === 200 && await imLog(/meldet den Zähler 0 \(gespeichert \d+\)/) && admins()[0].passkeys.find((p) => p.id === pkInh.es.id).signCount === vorRueck,
    'Zähler 0 nach gespeichertem Zähler > 0 → angenommen, Warnung im Protokoll, gespeicherter Zähler bleibt', x.r.json);
  pkInh.es.signCount = vorRueck;
  x = await passkeyAnmelden(pkInh.es);
  r = await req('POST', '/api/admin/passkey/anmelden', { challengeId: x.challengeId, antwort: pkInh.es.get({ challenge: x.antwort && JSON.parse(Buffer.from(x.antwort.response.clientDataJSON, 'base64url')).challenge, rpId: RPID }) }, { 'x-forwarded-for': x.ip });
  check(x.r.status === 200 && r.status === 401 && r.json.grund === 'challenge', 'Challenge ein zweites Mal → 401');
  x = await passkeyAnmelden(new Authenticator(-7));
  check(x.r.status === 401 && x.r.json.grund === 'unbekannt', 'unbekannter Passkey → 401');
  const ohneZaehler = new Authenticator(-8, { zaehler: false });   // z. B. synchronisierte Passkeys melden immer 0
  check((await reg(ohneZaehler)).r?.status === 200 && (await passkeyAnmelden(ohneZaehler)).r.status === 200 && (await passkeyAnmelden(ohneZaehler)).r.status === 200, 'Passkey ohne Zähler (immer 0) → mehrfach 200');
  check(await imLog(/Admin-Anmeldung: „Inhaber“ \(inhaber\) per Passkey/, /Admin-Anmeldung fehlgeschlagen \(Passkey: signatur\)/), 'Protokoll: Passkey-Anmeldungen (erfolgreich/fehlgeschlagen)');
  const ipP = '192.0.2.70', pc = [];
  for (let i = 0; i < 11; i++) pc.push((await passkeyAnmelden(pkInh.ed, { f: { signatur: true }, ip: ipP })).r.status);
  check(pc.slice(0, 10).every((c) => c === 401) && pc[10] === 429 && (await passkeyAnmelden(pkInh.ed, { ip: ipP })).r.status === 429, 'Passkey-Fehlversuche bremsen wie Passwörter (11. → 429, auch richtig)', pc);
  const ipS = '192.0.2.71', sc = [];
  for (let i = 0; i < 61; i++) sc.push((await req('POST', '/api/admin/passkey/start', {}, { 'x-forwarded-for': ipS })).status);
  check(sc.slice(0, 60).every((c) => c === 200) && sc[60] === 429, 'Passkey-Start: 60 je IP in 15 Minuten, der 61. → 429', sc.slice(-3));

  console.log('\n— Einladung mit Passkey, Passwort per Passkey-Bestätigung');
  r = await A(sInh, 'POST', '/api/admin/benutzer/einladen', { name: 'Dora Druck', email: 'dora@shop.example', rolle: 'admin' });
  const tDora = (await einladungsLink('dora@shop.example')).token;
  const dora = new Authenticator(-7);
  x = await registriere(dora, { start: '/api/admin/einladung/passkey/start', fertig: '/api/admin/einladung/passkey/fertig', extra: { token: tDora }, name: 'Doras iPhone' });
  check(x.start.json?.optionen?.user?.name === 'dora@shop.example' && x.start.json.optionen.user.id !== 'dora@shop.example' && x.r?.status === 200 && /^s\./.test(x.r.json.sitzung) && x.r.json.ich.passkeys.length === 1 && !x.r.json.ich.hatPasswort,
    'Einladung → Passkey angelegt → angemeldet (ohne Passwort)', x.r?.json || x.start?.json);
  let sDora = x.r?.json?.sitzung;
  check((await req('POST', '/api/admin/einladung', { token: tDora })).status === 400, 'Einladung danach verbraucht');
  check((await A(sDora, 'POST', '/api/admin/ich/passkey/loeschen', { id: dora.id })).status === 400, 'einzige Anmeldung (Passkey ohne Passwort) löschen → 400');
  check((await A(sDora, 'POST', '/api/admin/ich/passwort', { neu: 'dora-passwort-1', alt: 'egal-egal' })).status === 400, 'ohne Passwort: Bestätigung nur mit Passkey');
  r = await A(sDora, 'POST', '/api/admin/ich/bestaetigen/start', {});
  check(r.status === 200 && r.json.optionen.allowCredentials.length === 1 && r.json.optionen.allowCredentials[0].id === dora.id, 'Bestätigung: nur eigene Passkeys erlaubt');
  let best = { challengeId: r.json.challengeId, antwort: dora.get(r.json.optionen) };
  r = await A(sDora, 'POST', '/api/admin/ich/passwort', { neu: 'dora-passwort-1', bestaetigung: best });
  check(r.status === 200 && r.json.ich.hatPasswort, 'Passwort mit frischer Passkey-Bestätigung festgelegt');
  check((await A(sDora, 'POST', '/api/admin/ich/passwort', { neu: 'dora-passwort-2', bestaetigung: best })).status === 400, 'Bestätigung ein zweites Mal → 400');
  r = await A(sDora, 'POST', '/api/admin/ich/bestaetigen/start', {});
  best = { challengeId: r.json.challengeId, antwort: pkInh.es.get(r.json.optionen) };
  check((await A(sDora, 'POST', '/api/admin/ich/passwort', { neu: 'dora-passwort-2', bestaetigung: best })).status === 400, 'Bestätigung mit dem Passkey eines anderen → 400');
  const sDoraPw = (await anmelden('dora@shop.example', 'dora-passwort-1')).json?.sitzung, xDora = await passkeyAnmelden(dora);
  check(!!sDoraPw && xDora.r.status === 200, 'Dora: Passwort und Passkey funktionieren');
  check(await warte(() => Object.values(leseJson('admin-sitzungen.json')).some((s) => s.passkeyId === dora.id && s.via === 'Passkey'), 3000), 'Passkey-Sitzung merkt sich den Passkey');
  r = await A(sInh, 'POST', '/api/admin/benutzer/passkey-widerrufen', { id: admins().find((a) => a.email === 'dora@shop.example').id, passkeyId: dora.id });
  check(r.status === 200 && (await passkeyAnmelden(dora)).r.status === 401, 'Inhaber widerruft Doras Passkey → Anmeldung damit 401');
  check(r.json.beendet >= 3 && (await A(xDora.r.json.sitzung, 'GET', '/api/admin/data')).status === 401 && (await A(sDoraPw, 'GET', '/api/admin/data')).status === 401 && (await A(sDora, 'GET', '/api/admin/data')).status === 401,
    'Widerruf beendet alle offenen Sitzungen von Dora (verlorenes Gerät)', r.json);
  r = await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: admins().find((a) => a.email === 'dora@shop.example').id, aktiv: false });
  const doraNeu = new Authenticator(-7);
  check((await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: admins().find((a) => a.email === 'dora@shop.example').id, aktiv: true })).status === 200, 'Dora wieder aktiv');
  sDora = (await anmelden('dora@shop.example', 'dora-passwort-1')).json?.sitzung;
  check((await registriere(doraNeu, { start: '/api/admin/ich/passkey/start', fertig: '/api/admin/ich/passkey/fertig', key: sDora })).r?.status === 200, 'Dora legt einen neuen Passkey an');
  await A(sInh, 'POST', '/api/admin/benutzer/aendern', { id: admins().find((a) => a.email === 'dora@shop.example').id, aktiv: false });
  check((await passkeyAnmelden(doraNeu)).r.status === 403, 'deaktivierter Benutzer: richtiger Passkey → 403');
  r = await A(sInh, 'POST', '/api/admin/benutzer/loeschen', { id: admins().find((a) => a.email === 'dora@shop.example').id });
  check(r.status === 200 && !admins().some((a) => a.email === 'dora@shop.example') && (await passkeyAnmelden(doraNeu)).r.status === 401, 'Benutzer löschen → weg, Passkey unbekannt');

  console.log('\n— Wartungsmodus: Admin hinter dem Tor, Anmeldung erneuert die Freigabe');
  r = await speicher(sInh, { wartung: { aktiv: true, kennwort: 'wartung-123' } });
  const keks = (r.setCookie.find((c) => c.startsWith('fs_zugang=')) || '').split(';')[0];
  check(r.status === 200 && !!keks, 'Wartung eingeschaltet, Freigabe-Cookie für den schaltenden Browser');
  check((await req('POST', '/api/admin/anmelden', { email: 'chef@shop.example', passwort: PW })).status === 503, 'ohne Freigabe: Admin-Anmeldung → 503 (Tor)');
  r = await req('POST', '/api/admin/anmelden', { email: 'chef@shop.example', passwort: PW }, { cookie: keks, 'x-forwarded-for': neueIp() });
  check(r.status === 200 && r.setCookie.some((c) => /^fs_zugang=\d+\./.test(c)), 'mit Freigabe: Anmeldung → 200 und erneuertes Freigabe-Cookie');
  check((await A(r.json.sitzung, 'GET', '/api/admin/data')).status === 503, 'Sitzung ohne Cookie im Wartungsmodus → 503 (Tor bleibt)');
  r = await req('POST', '/api/admin/settings', { wartung: { aktiv: false }, baseRev: (await req('GET', '/api/admin/data', undefined, { ...mit(sInh), cookie: keks })).json.settings.rev }, { ...mit(sInh), cookie: keks });
  check(r.status === 200, 'Wartung wieder aus');

  // Zustand für Teil 3 festhalten
  const sFrisch = (await anmelden('chef@shop.example', PW)).json?.sitzung;
  const sAlt = (await anmelden('chef@shop.example', PW)).json?.sitzung;
  const sLeer = (await anmelden('anna@shop.example', 'anna-passwort-2')).json?.sitzung;
  const sAlt20 = (await anmelden('chef@shop.example', PW)).json?.sitzung, sAlt20b = (await anmelden('chef@shop.example', PW)).json?.sitzung;
  await sleep(300);   // Sitzungen werden im Hintergrund gespeichert
  await stop();

  console.log('\n— Neustart: Ablauf von Sitzungen (12 h / 2 h Leerlauf) und Einladungen (48 h)');
  {
    const s = leseJson('admin-sitzungen.json');
    const h = (t) => crypto.createHash('sha256').update(t.slice(2)).digest('hex');
    s[h(sAlt)].createdAt = Date.now() - 13 * 3600e3;
    s[h(sLeer)].lastUsedAt = Date.now() - 2.5 * 3600e3;
    s[h(sAlt20)].createdAt = s[h(sAlt20b)].createdAt = Date.now() - 20 * 60e3;   // angemeldet vor 20 Minuten, gerade benutzt
    writeFileSync(path.join(DATA, 'admin-sitzungen.json'), JSON.stringify(s));
    const l = admins();
    l.find((a) => a.email === 'erik@shop.example').einladung.exp = Date.now() - 1000;
    writeFileSync(path.join(DATA, 'admins.json'), JSON.stringify({ admins: l }));
  }
  await start();
  check((await A(sFrisch, 'GET', '/api/admin/data')).status === 200, 'Sitzung übersteht den Neustart');
  check((await A(sAlt, 'GET', '/api/admin/data')).status === 401 && (await A(sLeer, 'GET', '/api/admin/data')).status === 401, 'Sitzung älter als 12 h bzw. 2 h ohne Anfrage → 401');
  check((await req('POST', '/api/admin/einladung', { token: tErik })).status === 400, 'Einladung nach 48 h abgelaufen → 400');
  check((await passkeyAnmelden(pkInh.rs)).r.status === 200, 'Passkeys gelten nach dem Neustart');

  console.log('\n— Frische Sitzung für neue Zugänge (Passkey hinzufügen, einladen, neue Einladung)');
  r = await A(sAlt20, 'POST', '/api/admin/ich/passkey/start', {});
  const r5 = await A(sAlt20, 'POST', '/api/admin/benutzer/einladen', { name: 'Fritz Frisch', email: 'fritz@shop.example', rolle: 'inhaber' });
  const r6 = await A(sAlt20, 'POST', '/api/admin/benutzer/erneut', { id: idCarl });
  check([r, r5, r6].every((x2) => x2.status === 403 && x2.json?.code === 'bestaetigen') && r.json.hatPasswort === true && r.json.passkeys >= 3 && !admins().some((a) => a.email === 'fritz@shop.example'),
    'Sitzung 20 Minuten alt: Passkey hinzufügen, einladen, neue Einladung → 403 „bestätigen“', [r.status, r5.status, r6.status]);
  check((await A(sAlt20, 'GET', '/api/admin/data')).status === 200 && (await A(sAlt20, 'POST', '/api/admin/ich/passkey/umbenennen', { id: pkInh.rs.id, name: 'RSA-Schlüssel' })).status === 200,
    'sonst arbeitet die Sitzung normal');
  check((await A(PW, 'POST', '/api/admin/ich/passkey/start', {}, neueIp())).status === 200, 'Kopf-Passwort gilt immer als frisch (Werkzeuge)');
  // Bankverbindung und Meldeadressen wie Zugangsdaten: ein älteres Token (gestohlen?) kann sie nicht still umstellen
  {
    const cur = (await A(sAlt20, 'GET', '/api/admin/data')).json.settings;
    const rIban = await A(sAlt20, 'POST', '/api/admin/settings', { baseRev: cur.rev, company: { ...cur.company, iban: 'DE02 1203 0000 0000 2020 51' } });
    const rMail = await A(sAlt20, 'POST', '/api/admin/settings', { baseRev: cur.rev, mail: { ...cur.mail, pass: '', adminTo: 'weg@boese.example', replyTo: 'weg@boese.example' } });
    const rSonst = await A(sAlt20, 'POST', '/api/admin/settings', { baseRev: cur.rev, shop: { lieferzeit: '5–8 Werktage' }, company: { ...cur.company }, mail: { ...cur.mail, pass: '' } });
    check(rIban.status === 403 && rIban.json?.code === 'bestaetigen' && /Bankverbindung/.test(rIban.json.error) && rMail.status === 403 && rMail.json?.code === 'bestaetigen'
      && leseJson('settings.json').company.iban !== 'DE02 1203 0000 0000 2020 51' && leseJson('settings.json').mail.adminTo !== 'weg@boese.example' && rSonst.status === 200,
    'Inhaber-Sitzung 20 Minuten alt: IBAN bzw. Admin-Adresse ändern → 403 „bestätigen“, übrige Einstellungen → 200', [rIban.json, rMail.json, rSonst.status]);
  }
  r = await A(sAlt20, 'POST', '/api/admin/ich/bestaetigen', { alt: 'falsch-falsch' });
  check(r.status === 400 && r.json.feld === 'alt' && (await A(sAlt20, 'POST', '/api/admin/ich/passkey/start', {})).status === 403, 'Bestätigung mit falschem Passwort → 400, bleibt gesperrt');
  r = await A(sAlt20, 'POST', '/api/admin/ich/bestaetigen', { alt: PW });
  const r7 = await A(sAlt20, 'POST', '/api/admin/ich/passkey/start', {});
  check(r.status === 200 && r7.status === 200 && r7.json.optionen?.challenge && (await A(sAlt20, 'POST', '/api/admin/benutzer/einladen', { name: 'Fritz Frisch', email: 'fritz@shop.example', rolle: 'admin' })).status === 200,
    'nach Bestätigung mit Passwort: Passkey hinzufügen und einladen → 200', r.json);
  r = await A(sAlt20b, 'POST', '/api/admin/ich/bestaetigen/start', {});
  const r8 = await A(sAlt20b, 'POST', '/api/admin/ich/bestaetigen', { bestaetigung: { challengeId: r.json.challengeId, antwort: pkInh.rs.get(r.json.optionen) } });
  check(r8.status === 200 && (await A(sAlt20b, 'POST', '/api/admin/ich/passkey/start', {})).status === 200, 'Bestätigung mit eigenem Passkey → Sitzung frisch', r8.json);
  check(!!leseJson('admin-sitzungen.json')[crypto.createHash('sha256').update(sAlt20b.slice(2)).digest('hex')]?.bestaetigtAt || await warte(() => !!leseJson('admin-sitzungen.json')[crypto.createHash('sha256').update(sAlt20b.slice(2)).digest('hex')]?.bestaetigtAt, 2000),
    'Bestätigung steht in der Sitzung (übersteht einen Neustart)');
  await stop();

  console.log('\n— Passwort aus settings.json (ältere Fassung/Klartext) und tools/admin-passwort.mjs');
  {
    const st2 = leseJson('settings.json');
    writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ ...st2, adminKey: 'aus-alter-fassung-1' }));
  }
  await start();
  check(await imLog(/Admin-Passwort aus settings\.json übernommen – es gilt jetzt für den Inhaber „Inhaber“/), 'Start meldet die Übernahme');
  check((await A('aus-alter-fassung-1', 'GET', '/api/admin/data', undefined, neueIp())).status === 200 && (await anmelden('chef@shop.example', 'aus-alter-fassung-1')).status === 200
    && (await anmelden('chef@shop.example', PW)).status === 401 && (await A(sFrisch, 'GET', '/api/admin/data')).status === 401, 'neues Passwort gilt (Kopf und Anmeldung), altes nicht, Sitzungen des Inhabers beendet');
  check((await anmelden('anna@shop.example', 'anna-passwort-2')).status === 200, 'andere Benutzer unberührt');
  await stop();
  const tool = execFileSync(process.execPath, [path.join(ROOT, 'tools/admin-passwort.mjs'), 'werkzeug-pw-1'], { env: { ...process.env, DATA_DIR: DATA }, encoding: 'utf8' });
  check(/Admin-Passwort gesetzt für den Inhaber „Inhaber“ \(chef@shop\.example\)/.test(tool) && admins()[0].pwHash === leseJson('settings.json').adminKeyHash && leseJson('settings.json').adminsSync === admins()[0].pwHash, 'Werkzeug setzt das Passwort des ersten Inhabers (admins.json + settings)', tool);
  await start();
  check(!/übernommen/.test(logText) && (await anmelden('chef@shop.example', 'werkzeug-pw-1')).status === 200 && (await A('werkzeug-pw-1', 'GET', '/api/admin/data', undefined, neueIp())).status === 200, 'nach dem Werkzeug: Anmeldung und Kopf mit neuem Passwort');
  await stop();

  console.log('\n— Kaputte Dateien');
  {
    const heil = readFileSync(path.join(DATA, 'admins.json'), 'utf8');
    const kaputt = '{"admins": [{"id": "abgeschn';
    writeFileSync(path.join(DATA, 'admins.json'), kaputt);
    const s = await start({ erwarteStart: false });
    for (let i = 0; i < 40 && s.exit === null; i++) await sleep(100);
    check(s.exit === 1 && /Start abgebrochen/.test(logText) && logText.includes('admins.json') && readFileSync(path.join(DATA, 'admins.json'), 'utf8') === kaputt, 'kaputte admins.json: Start abgebrochen, Datei unverändert', logText.slice(-300));
    await stop();
    writeFileSync(path.join(DATA, 'admins.json'), heil);
    writeFileSync(path.join(DATA, 'admin-sitzungen.json'), '{"abc": {"adminId"');
    await start();
    check(readdirSync(DATA).some((f) => f.startsWith('admin-sitzungen.json.defekt-')) && /admin-sitzungen\.json beschädigt/.test(logText) && (await anmelden('chef@shop.example', 'werkzeug-pw-1')).status === 200,
      'kaputte admin-sitzungen.json: beiseitegelegt, Shop läuft, neu anmelden geht');
    await stop();
  }

  console.log('\n— Direkt über localhost (Passkey-Domain „localhost“, ohne Proxy)');
  {
    const L = path.join(DIR, 'lokal');
    mkdirSync(path.join(L, 'data'), { recursive: true }); mkdirSync(path.join(L, 'orders'), { recursive: true });
    writeFileSync(path.join(L, 'data', 'settings.json'), JSON.stringify({ adminKey: PW, mail: { enabled: false, publicUrl: 'http://127.0.0.1:4488' } }));
    await start({ trustProxy: '0', dataDir: path.join(L, 'data'), ordersDir: path.join(L, 'orders') });
    const host = { host: `localhost:${port}` };
    const sl = (await req('POST', '/api/admin/anmelden', { passwort: PW }, host)).json?.sitzung;
    r = await req('POST', '/api/admin/ich/passkey/start', {}, { ...host, 'x-admin-key': sl });
    check(r.json?.optionen?.rp?.id === 'localhost', 'Host localhost → rp.id „localhost“', r.json);
    const lok = new Authenticator(-7);
    let rr = await req('POST', '/api/admin/ich/passkey/fertig', { challengeId: r.json.challengeId, antwort: lok.create(r.json.optionen, ORIGIN), name: 'x' }, { ...host, 'x-admin-key': sl });
    check(rr.status === 400 && rr.json.grund === 'herkunft', 'fremde Herkunft für localhost → 400');
    r = await req('POST', '/api/admin/ich/passkey/start', {}, { ...host, 'x-admin-key': sl });
    rr = await req('POST', '/api/admin/ich/passkey/fertig', { challengeId: r.json.challengeId, antwort: lok.create(r.json.optionen, `http://localhost:${port}`), name: 'Lokal' }, { ...host, 'x-admin-key': sl });
    check(rr.status === 200, `Registrierung mit Herkunft http://localhost:${port} → 200`, rr.json);
    r = await req('POST', '/api/admin/passkey/start', {}, host);
    rr = await req('POST', '/api/admin/passkey/anmelden', { challengeId: r.json.challengeId, antwort: lok.get(r.json.optionen, `http://localhost:${port}`) }, host);
    check(rr.status === 200, 'Anmeldung über localhost → 200');
    r = await req('POST', '/api/admin/passkey/start', {});
    check(r.status === 400 && r.json.code === 'kein-passkey' && /Passkeys gehen nur über/.test(r.json.error), 'über 127.0.0.1 und http-Adresse: keine Passkeys (Hinweis)', r.json);
    check((await req('GET', '/api/admin/anmeldung-info')).json?.passkey === null && (await req('GET', '/api/admin/anmeldung-info', undefined, host)).json?.passkey?.rpId === 'localhost', 'anmeldung-info je Adresse');
    await stop();
  }
  ALLE_LOGS.push(logText);
  check(!ALLE_LOGS.some((t) => /Cannot convert object to primitive|TypeError/.test(t)), 'kein TypeError im Server-Protokoll (alle Läufe)');
}

try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
finally {
  await stop();
  if (smtp) await smtp.close();
  if (fail) console.log('\n--- Server-Protokoll (Ende) ---\n' + logText.split('\n').slice(-30).join('\n'));
  else rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
