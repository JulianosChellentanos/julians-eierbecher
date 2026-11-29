#!/usr/bin/env node
// formsam — Prüfung der Entwürfe-Galerie („Entwürfe zum Nachbestellen“): Startbestand, Einreichen (Prüfungen, Bremsen, nur bestätigte
// Konten), Moderation samt Mails, Herzen, Liste/Sortierung, öffentliche Felder, Teilen-Seite (og-Tags, Maskierung), line.galerie in der
// Bestellung (nur unverändert und freigegeben), Zähler „bestellt“, Zurückziehen, Konto löschen, beschädigte Datei.
//   node tools/test-galerie.mjs   → Exit 0/1
//
// Teil 1 ohne Server: public/js/galerie-regel.js (Vergleich), lib/galerie.js (Texte, öffentliche Felder, Sortierung, Teilen-Seite),
// Mail-Vorlagen. Teil 2 mit eigener Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/test-galerie/, freier Port, TRUST_PROXY=1 für die
// Bremsen je Anschluss) und Mails an einen Fake-SMTP in diesem Prozess — es verlässt keine Mail den Rechner. Kundschaft ist erfunden.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-galerie');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-galerie-admin';
const BASE = 'https://shop.example.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700) : ''}`);
  return false;
}

const R = await import(path.join(ROOT, 'public/js/galerie-regel.js'));
const G = await import(path.join(ROOT, 'lib/galerie.js'));
const T = await import(path.join(ROOT, 'lib/mail-templates.js'));

// ---------------------------------------------------------------------------
// Teil 1: ohne Server
// ---------------------------------------------------------------------------
console.log('\n— Vergleichsregel (public/js/galerie-regel.js)');
{
  const kurz = { product: 'vase', preset: 'flasche', height: 180, width: 1, pattern: 'rippen', ribs: 64, depth: 1.1, twist: 0.6, color: 'terrakotta' };
  // so speichert der Konfigurator dasselbe Design (alle Felder, Standardwerte, interne Zusätze)
  const voll = { ...kurz, rim: 'glatt', flow: 'spirale', flowWaves: 3, text: '', textSize: 7, textPos: 0.55, textStyle: 'gestanzt', font: 'helvetiker', textColor: 'tiefschwarz',
    saucer: false, customPoints: [[0, 0.7], [0.5, 0.9], [1, 0.8]], colorFinish: 'matt', quality: 0.55, studioTab: 'form' };
  check(R.galerieSig(voll) === R.galerieSig(kurz), 'gleiche Vase: Standardwerte, Gravur-Einstellungen ohne Text, Schriftfarbe, Silhouette bei fester Form zählen nicht');
  check(R.galerieSig({ ...voll, color: undefined }, 'terrakotta') === R.galerieSig(kurz) && R.galerieSig(voll, 'salbei') !== R.galerieSig(kurz), 'Farbe der Position (item.color) zählt');
  for (const [was, cfg] of [['Höhe', { height: 181 }], ['Breite', { width: 1.05 }], ['Muster', { pattern: 'wellen' }], ['Rippen', { ribs: 63 }], ['Tiefe', { depth: 1.2 }],
    ['Verlauf', { twist: 0.5 }], ['Rand', { rim: 'wulst' }], ['Form', { preset: 'kugel' }], ['Gravur', { text: 'Anna' }], ['Farbe', { color: 'salbei' }]]) {
    check(R.galerieSig({ ...voll, ...cfg }) !== R.galerieSig(kurz), `geändert: ${was} → andere Vase`);
  }
  const mitText = { ...kurz, text: 'Anna', textStyle: 'gepraegt', font: 'helvetiker', textSize: 7, textPos: 0.55 };
  check(R.galerieSig({ ...mitText, textColor: 'gold' }) === R.galerieSig({ ...mitText, textColor: 'salbei' }) && R.galerieSig({ ...mitText, textSize: 8 }) !== R.galerieSig(mitText),
    'mit Gravur: Schriftgröße zählt, Schriftfarbe nur bei Farbschrift');
  check(R.galerieSig({ ...mitText, textStyle: 'farbe', textColor: 'gold' }) !== R.galerieSig({ ...mitText, textStyle: 'farbe', textColor: 'salbei' }), 'Farbschrift: Schriftfarbe zählt');
  const eigene = { ...kurz, preset: 'eigene', customPoints: [[0, 0.7], [0.5, 0.9], [1, 0.8]] };
  check(R.galerieSig({ ...eigene, customPoints: [[0, 0.7], [0.5, 0.91], [1, 0.8]] }) !== R.galerieSig(eigene) && R.galerieSig({ ...eigene, customPoints: [{ t: 0, r: 0.7 }, { t: 0.5, r: 0.9 }, { t: 1, r: 0.8 }] }) === R.galerieSig(eigene),
    'eigene Form: Silhouette zählt (Punkte als Paar oder {t, r})');
  check(R.galerieSig({ ...kurz, flow: 'fluss', flowWaves: 4 }) !== R.galerieSig({ ...kurz, flow: 'fluss', flowWaves: 5 }), 'Wellenfluss: Richtungswechsel zählen');
  check(R.galerieSig(null) !== R.galerieSig(kurz) && R.galerieSig('x') === R.galerieSig({}), 'Unsinn ergibt nie den Schlüssel einer Vase');
}

console.log('\n— Hilfen (lib/galerie.js)');
{
  check(G.titelAus('  Sommer‮ wiese ​ ').text === 'Sommer wiese', 'Titel: Bidi-/Null-Breiten-Zeichen und Leerraum weg');
  for (const t of ['x', 'a'.repeat(61), 'Vase <b>', 'Mehr auf www.example.org', 'https://x.example', 'Shop.de/rabatt', 42, ['Vase']]) check(!!G.titelAus(t).error, `Titel abgelehnt: ${JSON.stringify(t).slice(0, 30)}`);
  check(G.beschreibungAus('').text === '' && G.beschreibungAus(undefined).text === '' && !!G.beschreibungAus('a'.repeat(201)).error && G.beschreibungAus('Für Trockenblumen, mit Liebe.').text, 'Beschreibung: optional, höchstens 200 Zeichen');
  check(!!G.aliasAus('A').error && !!G.aliasAus('a'.repeat(31)).error && G.aliasAus('Anna B.').text === 'Anna B.', 'Anzeigename 2–30 Zeichen');
  check(G.GALERIE_ID_RE.test('ABCDEFGH') && !G.GALERIE_ID_RE.test('ABCDEFG0') && !G.GALERIE_ID_RE.test('abcdefgh') && !G.GALERIE_ID_RE.test('ABCDEFGHJ'), 'Kennung: 8 Zeichen aus dem Code-Alphabet');
  const e = { id: 'ABCDEFGH', code: 'K7P3QX', titel: 'Vase', beschreibung: '', alias: 'Anna', ownerUserId: 'konto-1', status: 'frei', ablehnGrund: 'geheim', likes: 3, bestellt: 1, email: 'x@example.invalid' };
  const o = G.galerieOeffentlich(e, { config: { product: 'vase' } });
  check(!('ownerUserId' in o) && !('status' in o) && !('ablehnGrund' in o) && !JSON.stringify(o).includes('konto-1') && !JSON.stringify(o).includes('@') && o.von === 'Anna' && o.kuratiert === false
    && o.bild === '/api/design/K7P3QX/thumb' && !('geliked' in o), 'öffentliche Felder: ohne Konto-ID, E-Mail, Status, Grund; Bild = Vorschaubild des Codes');
  const ok = G.galerieOeffentlich({ ...e, ownerUserId: null, alias: 'Shop', bild: '/img/studio/fdm-card-twist-700.webp' }, { viewerId: 'konto-2', geliked: true });
  check(ok.von === null && ok.kuratiert && ok.ki && ok.geliked === true && ok.eigener === false, 'Shop-Entwurf: von null (formsam-Entwurf), KI-Bild gekennzeichnet; angemeldet mit geliked/eigener');
  const L = [
    { id: 'A1', likes: 5, bestellt: 0, freigegebenAt: '2026-01-01T00:00:00Z' }, { id: 'B2', likes: 5, bestellt: 2, freigegebenAt: '2026-01-02T00:00:00Z' },
    { id: 'C3', likes: 0, bestellt: 0, freigegebenAt: '2026-03-01T00:00:00Z' }, { id: 'D4', likes: 1, bestellt: 0, hervorgehoben: true, sort: 2, freigegebenAt: '2025-01-01T00:00:00Z' },
    { id: 'E5', likes: 0, bestellt: 0, hervorgehoben: true, sort: 1, freigegebenAt: '2025-01-01T00:00:00Z' }];
  check(G.galerieSortieren(L, 'beliebt').map((x) => x.id).join() === 'E5,D4,B2,A1,C3', 'beliebt: hervorgehobene (nach Reihenfolge), dann Herzen, dann bestellt', G.galerieSortieren(L).map((x) => x.id));
  check(G.galerieSortieren(L, 'neu').map((x) => x.id).join() === 'E5,D4,C3,B2,A1', 'neu: hervorgehobene, dann neueste Freigabe');
  const boese = { id: 'ABCDEFGH', titel: '</title><script>alert(1)</script>', alias: '"><img src=x onerror=alert(2)>', ownerUserId: 'k', beschreibung: "Anna's \"Vase\" & Co" };
  const html = G.teilenSeite(boese, { base: 'https://shop.example', bild: 'https://shop.example/api/design/K7P3QX/thumb', bildLokal: '/api/design/K7P3QX/thumb' });
  check(!html.includes('<script>alert') && !html.includes('<img src=x') && html.includes('&lt;/title&gt;&lt;script&gt;') && html.includes('Anna&#39;s &quot;Vase&quot; &amp; Co'),
    'Teilen-Seite: Titel, Anzeigename und Beschreibung maskiert (auch aus handbearbeiteten Daten)');
  check(/<script>location\.replace\("\/\?entwurf=ABCDEFGH"\);<\/script>/.test(html) && html.includes('<meta name="robots" content="noindex, follow">') && html.includes('<meta name="twitter:card" content="summary_large_image">'),
    'Teilen-Seite: sofortige Weiterleitung, noindex, große Twitter-Karte');
}

console.log('\n— Mail-Vorlagen');
{
  const SET = { company: { name: 'formsam', owner: 'Paula Probe', email: 'hallo@formsam.example' }, pricing: { currency: 'EUR' } };
  const e = { id: 'ABCDEFGH', code: 'K7P3QX', titel: 'Wiese <b>', alias: 'Anna & <i>', beschreibung: 'schön', ablehnGrund: 'Bitte ohne <Markenname>', createdAt: '2026-11-29T10:00:00Z' };
  const a = T.adminGalerieEintrag({ eintrag: e, konto: { name: 'Anna Beispiel', email: 'anna@example.invalid' }, settings: SET, baseUrl: 'https://formsam.example' });
  check(a.subject.startsWith('Neuer Entwurf für die Galerie · ') && a.html.includes('Wiese &lt;b&gt;') && !a.html.includes('Wiese <b>') && a.text.includes('https://formsam.example/?d=K7P3QX') && a.html.includes('/admin#galerie'),
    'Meldung an den Shop: Titel maskiert, Design-Link, Admin-Link', a.subject);
  const f = T.galerieEntscheidung({ eintrag: e, user: { name: 'Anna' }, ergebnis: 'frei', settings: SET, baseUrl: 'https://formsam.example', teilenLink: 'https://formsam.example/e/ABCDEFGH' });
  check(f.subject === 'Dein Entwurf ist jetzt in der formsam-Galerie' && f.text.startsWith('Hallo Anna,') && f.text.includes('https://formsam.example/?entwurf=ABCDEFGH') && f.text.includes('https://formsam.example/e/ABCDEFGH')
    && f.html.includes('Anna &amp; &lt;i&gt;') && !f.html.includes('<i>'), 'Freigabe: Betreff ohne eingegebenen Text, Link zum Entwurf und Teilen-Adresse, maskiert', f.subject);
  const n = T.galerieEntscheidung({ eintrag: e, user: { name: '' }, ergebnis: 'abgelehnt', settings: SET, baseUrl: 'https://formsam.example' });
  check(n.subject === 'Zu deinem Entwurf für die formsam-Galerie' && n.text.startsWith('Hallo!') && n.text.includes('Grund: Bitte ohne <Markenname>') && n.html.includes('Bitte ohne &lt;Markenname&gt;'),
    'Ablehnung: Grund im Text, im HTML maskiert, ohne Namen „Hallo!“');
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

const FIRMA = { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example',
  phone: '+49 30 1234567', kleinunternehmer: true, iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX', bank: 'Probebank' };
const FARBEN = [
  ['elfenbein', 'Elfenbein', '#efe9dc', 'matt'], ['graphit', 'Graphit', '#4a4a48', 'matt'], ['salbei', 'Salbei', '#9caf88', 'matt'], ['terrakotta', 'Terrakotta', '#c86f4a', 'matt'],
  ['staubblau', 'Staubblau', '#7d9bb0', 'matt'], ['senf', 'Senf', '#d4a940', 'matt'], ['lavendel', 'Lavendel', '#a58fb8', 'matt'], ['kupfer', 'Kupfer', '#b87333', 'metall'],
  ['tiefschwarz', 'Tiefschwarz', '#111111', 'glanz'],
].map(([id, name, hex, finish]) => ({ id, name, hex, finish, active: true, aufpreis: id === 'kupfer' ? 2 : 0 }))
  .concat([{ id: 'perlmutt', name: 'Perlmutt', hex: '#eeeae2', finish: 'metall', active: true, aufAnfrage: true }, { id: 'alt', name: 'Alt', hex: '#777777', finish: 'matt', active: false }]);
const SETTINGS = (smtpPort) => ({
  adminKey: ADMIN, wartung: { aktiv: false }, company: FIRMA, shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' }, colors: FARBEN,
  legal: { hoster: 'Probe-Hosting GmbH, Serverweg 1, 10115 Berlin', serverOrt: 'Berlin (Deutschland)', avVertrag: true, mailVersand: 'eigen' },
  paypal: { enabled: false, sandbox: true, clientId: '', secret: '' },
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
  const h = { 'x-forwarded-for': headers['x-forwarded-for'] || '203.0.113.7', ...headers }; let data;
  if (Buffer.isBuffer(body)) { data = body; h['content-type'] = 'application/octet-stream'; } else if (typeof body === 'string') { data = body; h['content-type'] = 'application/json'; }
  else if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), text, json };
}
const admin = (method, p, body, headers = {}) => req(method, p, body, { 'x-admin-key': ADMIN, ...headers });
const als = (konto, ip) => (method, p, body, headers = {}) => req(method, p, body, { 'x-auth': konto.token, ...(ip ? { 'x-forwarded-for': ip } : {}), ...headers });
const lies = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));
const order = (id) => JSON.parse(readFileSync(path.join(ORDERS, id, 'order.json'), 'utf8'));
const warte = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(80); } return false; };
const mailsAn = (adr) => smtp.got.filter((m) => m.rcpts.includes(adr));
function miniStl() {
  const b = Buffer.alloc(134); b.write('test-stl', 0, 'ascii'); b.writeUInt32LE(1, 80);
  [0, 0, 1, 0, 0, 0, 10, 0, 0, 0, 10, 0].forEach((v, i) => b.writeFloatLE(v, 84 + i * 4));
  return b;
}
const KUNDE = { name: 'Erika Beispiel', email: 'kunde@formsam.example', street: 'Beispielweg 3', zip: '12345', city: 'Beispielstadt', note: '' };
/** Konto anlegen und (bestaetigt) die Adresse über den Link aus der Willkommensmail bestätigen → { id, token, email, name, pw } */
async function konto(name, email, { bestaetigt = true } = {}) {
  const pw = 'geheim-pruef-123';
  const r = await req('POST', '/api/auth/register', { name, email, password: pw }, { 'x-forwarded-for': neueIp() });
  if (!r.json?.ok) throw new Error(`Registrierung ${email}: ${r.status} ${r.text}`);
  const k = { token: r.json.token, email, name, pw };
  k.id = lies('users.json').users.find((u) => u.email === email)?.id;
  if (bestaetigt) {
    await warte(() => mailsAn(email).some((m) => /verify=/.test(m.text)));
    const t = mailsAn(email).map((m) => m.text.match(/verify=([A-Za-z0-9_-]+)/)?.[1]).find(Boolean);
    const v = await req('POST', '/api/auth/verify', { token: t }, { 'x-auth': k.token });
    if (!v.json?.ok) throw new Error(`Bestätigung ${email}: ${v.text}`);
  }
  return k;
}
const VASE = { product: 'vase', preset: 'tropfen', height: 160, width: 1, rim: 'glatt', pattern: 'wellen', ribs: 30, depth: 1, twist: 0.3, flow: 'spirale', flowWaves: 3, text: '',
  textSize: 7, textPos: 0.55, textStyle: 'gestanzt', font: 'helvetiker', textColor: 'tiefschwarz', saucer: false, customPoints: null, color: 'salbei', colorFinish: 'matt' };
const einreichen = (k, cfg = {}, extra = {}, ip) => als(k, ip)('POST', '/api/galerie/einreichen', { config: { ...VASE, ...cfg }, titel: 'Sommerwiese', beschreibung: 'Für Trockenblumen vom Feldrand.', alias: k.name.split(' ')[0], einverstanden: true, ...extra });
const farbName = (id) => FARBEN.find((f) => f.id === id)?.name || id;
const position = (e, extra = {}) => ({ product: 'vase', qty: 1, saucer: false, config: { ...e.config }, color: e.config.color, colorName: farbName(e.config.color), code: e.code, galerieId: e.id, ...extra });
async function bestellung(items, { kontoHeader = {}, abschliessen = true } = {}) {
  const q = await req('POST', '/api/quote', { items });
  const co = await req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'vorkasse', paypalOrderId: null, couponCode: null, beschaffenheit: true, mitSchluessel: true,
    expectedTotal: q.json?.total, expectedLieferzeit: '5–8 Werktage', kasseStand: 2 }, kontoHeader);
  if (!co.json?.ok) throw new Error(`Kasse: ${co.status} ${co.text.slice(0, 300)}`);
  const { orderId, accessKey, itemCount } = co.json;
  if (!abschliessen) return { orderId, accessKey };
  for (let i = 0; i < itemCount; i++) await req('PUT', `/api/order/${orderId}/stl/${i}`, miniStl(), { 'x-order-key': accessKey });
  const c = await req('POST', `/api/order/${orderId}/complete`, {}, { 'x-order-key': accessKey });
  if (c.status !== 200) throw new Error(`Abschluss: ${c.status} ${c.text.slice(0, 200)}`);
  return { orderId, accessKey, complete: c };
}
const oeffentlich = async (q = '') => (await req('GET', `/api/galerie${q}`)).json;

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  smtp = await fakeSmtp();
  port = await freePort();
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(SETTINGS(smtp.port), null, 2));
  await start();

  console.log('\n— Startbestand');
  let l = await oeffentlich('?anzahl=24');
  const designs = lies('designs.json');
  check(l?.ok && l.gesamt === 9 && l.eintraege.every((e) => e.kuratiert && e.von === null && /^\/img\/studio\/[\w-]+-700\.webp$/.test(e.bild) && e.ki && designs[e.code])
    && /Startbestand mit 9 Entwürfen/.test(logText), 'fehlende galerie.json → 9 freigegebene Shop-Entwürfe der Formenwelt mit Formenkarten (700 px), Design-Codes angelegt', l?.eintraege?.[0]);
  const twist = l.eintraege.find((e) => e.titel === 'Twist');
  check(twist && JSON.stringify(designs[twist.code].config) === JSON.stringify({ product: 'vase', preset: 'flasche', height: 180, width: 1, pattern: 'rippen', ribs: 64, depth: 1.1, twist: 0.6, flow: 'spirale', flowWaves: 3,
    textSize: 7, textPos: 0.55, font: 'helvetiker', textStyle: 'gestanzt', textColor: 'tiefschwarz', color: 'terrakotta' }), 'Design-Code wie im Konfigurator: vollständige Konfiguration samt Standardwerten und Schriftfarbe „tiefschwarz“', designs[twist?.code]?.config);
  check(l.eintraege.map((e) => e.titel).join() === 'Twist,Orbit,Flow,Drop,Column,Freiform,Hammerschlag,Voronoi,Fjordwelle', 'Reihenfolge des Startbestands wie die Formenwelt');
  await stop(); await start();
  check((await oeffentlich()).gesamt === 9 && !/Startbestand/.test(logText), 'Neustart: kein zweiter Startbestand');
  const ersteIds = lies('galerie.json').map((e) => e.id);

  console.log('\n— Konten');
  const A = await konto('Anna Beispiel', 'anna@formsam.example');
  const B = await konto('Bernd Probe', 'bernd@formsam.example');
  const C = await konto('Cara Unbestätigt', 'cara@formsam.example', { bestaetigt: false });
  check(!!(A.id && B.id && C.id), 'drei Konten (zwei mit bestätigter Adresse)');

  console.log('\n— Einreichen: Prüfungen');
  let r = await req('POST', '/api/galerie/einreichen', { config: VASE, titel: 'X1', alias: 'Anna', einverstanden: true });
  check(r.status === 401 && r.json?.code === 'anmelden', 'ohne Anmeldung → 401', r.json);
  r = await einreichen(C);
  check(r.status === 403 && r.json?.code === 'bestaetigen' && /bestätige zuerst deine E-Mail-Adresse/.test(r.json.error), 'unbestätigte Adresse → 403 mit Hinweis', r.json);
  r = await einreichen(A, {}, { einverstanden: undefined });
  check(r.status === 400 && r.json?.feld === 'einverstanden', 'ohne Häkchen (Teilnahmebedingungen) → 400', r.json);
  r = await einreichen(A, {}, { einverstanden: 'ja' });
  check(r.status === 400 && r.json?.feld === 'einverstanden', 'Häkchen muss true sein', r.json);
  for (const [t, was] of [['S', 'zu kurz'], ['a'.repeat(61), 'zu lang'], ['Vase <script>', 'spitze Klammern'], ['Schau auf www.example.org', 'Link']]) {
    r = await einreichen(A, {}, { titel: t });
    check(r.status === 400 && r.json?.feld === 'titel', `Titel ${was} → 400`, r.json);
  }
  r = await einreichen(A, {}, { beschreibung: 'b'.repeat(201) });
  check(r.status === 400 && r.json?.feld === 'beschreibung', 'Beschreibung > 200 → 400');
  r = await einreichen(A, {}, { alias: '' });
  check(r.status === 400 && r.json?.feld === 'alias', 'Anzeigename leer → 400');
  r = await einreichen(A, { pattern: 'gibtsnicht' });
  check(r.status === 400 && /lässt sich so nicht zeigen/.test(r.json?.error || ''), 'unbekanntes Muster → 400 (Prüfung wie Design-Codes)', r.json);
  r = await einreichen(A, { height: 9999 });
  check(r.status === 400, 'Höhe außerhalb der Regler → 400');
  r = await einreichen(A, { color: 'alt' });
  check(r.status === 400, 'inaktive Farbe → 400');
  r = await einreichen(A, { product: 'eierbecher', preset: 'kelch', height: 58 });
  check(r.status === 400 && /nur Vasen/.test(r.json?.error || ''), 'Eierbecher → 400 (nur Vasen)');
  r = await als(A)('POST', '/api/galerie/einreichen', '{kaputt');
  check(r.status === 400 && r.json?.error === 'Ungültige Anfrage', 'kaputtes JSON → 400');
  r = await als(A)('POST', '/api/galerie/einreichen', JSON.stringify({ config: VASE, titel: 'x'.repeat(70 * 1024) }));
  check(r.status === 413, 'zu großer Body → 413', r.status);
  check((await req('GET', '/api/galerie/einreichen')).status === 405 && (await req('POST', '/api/galerie')).status === 405 && (await req('DELETE', '/api/galerie/ABCDEFGH')).status === 405, 'falsche Methode → 405');
  check(!lies('galerie.json').some((e) => e.ownerUserId), 'nichts davon wurde gespeichert');

  console.log('\n— Einreichen: gültig, Meldung an den Shop');
  const vorher = smtp.got.length;
  r = await einreichen(A, {}, { titel: '  Sommer​wiese  ', alias: 'Anna B.' });
  const ea = r.json?.eintrag;
  check(r.status === 200 && ea?.status === 'wartet' && ea.titel === 'Sommerwiese' && ea.alias === 'Anna B.' && ea.teilenUrl === null && G.GALERIE_ID_RE.test(ea.id),
    'gültig → wartet auf Freigabe, Texte bereinigt, noch kein Teilen-Link', r.json);
  const gespeichert = lies('galerie.json').find((e) => e.id === ea?.id);
  check(gespeichert?.ownerUserId === A.id && gespeichert.einverstandenAt && lies('designs.json')[gespeichert.code], 'gespeichert mit Konto-ID, Zeitpunkt des Häkchens und Design-Code');
  await warte(() => smtp.got.length > vorher && mailsAn('admin@formsam.example').some((m) => m.subject.includes('Sommerwiese')));
  const am = mailsAn('admin@formsam.example').find((m) => m.subject.includes('Sommerwiese'));
  check(am && am.subject === 'Neuer Entwurf für die Galerie · Sommerwiese' && am.headers['auto-submitted'] === 'auto-generated' && 'reply-to' in am.headers && am.text.includes('anna@formsam.example') && am.text.includes('/admin#galerie'),
    'Mail an den Shop (Auto-Submitted, Reply-To Kundin, Konto, Admin-Link)', am?.subject);
  r = await einreichen(A, {}, { titel: 'Nochmal' });
  check(r.status === 400 && r.json?.code === 'doppelt', 'derselbe Entwurf noch einmal → 400 (schon eingereicht)', r.json);
  check(!(await oeffentlich('?anzahl=24')).eintraege.some((e) => e.id === ea.id) && (await req('GET', `/api/galerie/${ea.id}`)).status === 404 && (await req('GET', `/e/${ea.id}`)).status === 404,
    'vor der Freigabe nicht öffentlich (Liste, Einzelabruf, Teilen-Seite)');
  r = await als(A)('GET', '/api/galerie/meine');
  check(r.json?.eintraege?.length === 1 && r.json.eintraege[0].statusText === 'wartet auf Freigabe', 'Konto: „Meine Entwürfe“ zeigt den wartenden Eintrag');
  check((await req('GET', '/api/galerie/meine')).status === 401, '„Meine Entwürfe“ ohne Anmeldung → 401');

  console.log('\n— Einreichen: Bremsen');
  const ipA = neueIp();
  const extra = [];
  for (let i = 1; i <= 4; i++) { r = await einreichen(A, { height: 160 + i }, { titel: `Variante ${i}` }, ipA); extra.push(r.json?.eintrag); }
  check(extra.every((e) => e?.status === 'wartet'), '4 weitere am selben Tag → angenommen (5 je Konto und Tag)');
  r = await einreichen(A, { height: 170 }, { titel: 'Zu viel' }, neueIp());
  check(r.status === 429 && /höchstens 5 Entwürfe am Tag/.test(r.json?.error || ''), '6. Einreichung am Tag → 429', r.json);

  console.log('\n— Moderation');
  check((await req('GET', '/api/admin/galerie')).status === 401 && (await req('POST', '/api/admin/galerie', { id: ea.id, aktion: 'freigeben' })).status === 401, 'Admin-API nur mit Passwort');
  let ad = await admin('GET', '/api/admin/galerie');
  check(ad.json?.ok && ad.json.eintraege[0].status === 'wartet' && ad.json.eintraege.find((e) => e.id === ea.id)?.konto?.email === 'anna@formsam.example'
    && ad.json.bilder.includes('/img/studio/fdm-card-twist-700.webp'), 'Admin-Liste: wartende zuerst, mit Konto und Bildauswahl');
  const mailsVorFreigabe = mailsAn('anna@formsam.example').length;
  r = await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'freigeben' });
  check(r.json?.ok && r.json.eintrag.status === 'frei' && r.json.eintrag.freigegebenAt, 'Freigeben → frei');
  await warte(() => mailsAn('anna@formsam.example').length > mailsVorFreigabe);
  const fm = mailsAn('anna@formsam.example').at(-1);
  check(fm?.subject === 'Dein Entwurf ist jetzt in der formsam-Galerie' && fm.headers['auto-submitted'] === 'auto-generated' && fm.text.startsWith('Hallo Anna,')
    && fm.text.includes(`${BASE}/e/${ea.id}`) && fm.text.includes(`${BASE}/?entwurf=${ea.id}`), 'Mail an die Einreicherin: freigegeben, mit Teilen-Link (Auto-Submitted)', fm?.subject);
  r = await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'verstecken' });
  check(r.json?.eintrag?.status === 'versteckt' && !(await oeffentlich('?anzahl=24')).eintraege.some((e) => e.id === ea.id), 'Verstecken → nicht mehr öffentlich');
  await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'freigeben' });
  await sleep(400);
  check(mailsAn('anna@formsam.example').length === mailsVorFreigabe + 1, 'erneut zeigen → keine zweite Freigabe-Mail');
  r = await admin('POST', '/api/admin/galerie', { id: extra[0].id, aktion: 'ablehnen', grund: '' });
  check(r.status === 400 && r.json?.feld === 'grund', 'Ablehnen ohne Grund → 400');
  r = await admin('POST', '/api/admin/galerie', { id: extra[0].id, aktion: 'ablehnen', grund: 'Bitte ohne Markennamen im Titel' });
  check(r.json?.eintrag?.status === 'abgelehnt', 'Ablehnen mit Grund → abgelehnt');
  await warte(() => mailsAn('anna@formsam.example').some((m) => m.subject === 'Zu deinem Entwurf für die formsam-Galerie'));
  const nm = mailsAn('anna@formsam.example').find((m) => m.subject === 'Zu deinem Entwurf für die formsam-Galerie');
  check(nm && nm.text.includes('Grund: Bitte ohne Markennamen im Titel') && nm.headers['auto-submitted'] === 'auto-generated', 'Mail an die Einreicherin: abgelehnt mit Grund');
  check((await als(A)('GET', '/api/galerie/meine')).json.eintraege.find((e) => e.id === extra[0].id)?.ablehnGrund === 'Bitte ohne Markennamen im Titel', 'Konto zeigt den Ablehnungsgrund');
  r = await einreichen(A, { height: 161 }, { titel: 'Variante 1 neu' }, neueIp());
  check(r.status === 429, 'abgelehnten Entwurf neu einreichen zählt zur Tagesgrenze (hier schon erreicht)');
  for (const [b, was] of [[{ titel: 'x' }, 'Titel zu kurz'], [{ bild: '/img/studio/gibtsnicht-700.webp' }, 'unbekanntes Bild'], [{ bild: '../../data/users.json' }, 'Pfad'], [{ sort: 1.5 }, 'Reihenfolge keine ganze Zahl'], [{ hervorgehoben: 'ja' }, 'hervorgehoben kein Wahrheitswert']]) {
    r = await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'bearbeiten', ...b });
    check(r.status === 400, `Bearbeiten: ${was} → 400`, r.json);
  }
  r = await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'bearbeiten', titel: 'Sommerwiese', beschreibung: 'Neu beschrieben', alias: 'Anna', bild: '/img/studio/fdm-card-orbit-700.webp', sort: 3 });
  check(r.json?.ok && r.json.eintrag.alias === 'Anna' && r.json.eintrag.bild === '/img/studio/fdm-card-orbit-700.webp' && r.json.eintrag.sort === 3 && r.json.eintrag.beschreibung === 'Neu beschrieben', 'Bearbeiten: Texte, Anzeigename, Bild, Reihenfolge');
  r = await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'bearbeiten', bild: null });
  check(r.json?.eintrag?.bild === null && r.json.eintrag.bildUrl === `/api/design/${ea.code}/thumb`, 'Bild zurück auf das Vorschaubild des Codes');
  r = await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'gibtsnicht' });
  check(r.status === 400, 'unbekannte Aktion → 400');
  r = await admin('POST', '/api/admin/galerie-neu', { code: 'ZZZZZZ', titel: 'Gibt es nicht' });
  check(r.status === 404 && r.json?.feld === 'code', 'Shop-Entwurf mit unbekanntem Code → 404');
  const codeNeu = (await req('POST', '/api/design', { config: { ...VASE, preset: 'zylinder', pattern: 'lamellen', depth: 3, color: 'graphit' } })).json?.code;
  r = await admin('POST', '/api/admin/galerie-neu', { code: codeNeu.toLowerCase(), titel: 'Lamelle in Graphit', beschreibung: '', bild: '/img/studio/fdm-card-flow-700.webp', hervorgehoben: true });
  const ek = r.json?.eintrag;
  check(r.json?.ok && ek.status === 'frei' && ek.ownerUserId === null && ek.code === codeNeu && ek.hervorgehoben, 'Shop-Entwurf per Design-Code (Kleinschreibung egal) → sofort frei, hervorgehoben', r.json);

  console.log('\n— Öffentliche Liste, Sortierung, Felder');
  l = await oeffentlich('?anzahl=24');
  check(l.eintraege[0].id === ek.id && l.gesamt === 11, 'hervorgehobener Eintrag steht vorn; 9 + Annas + Shop-Entwurf', l.eintraege.map((e) => e.titel));
  const roh = JSON.stringify(l);
  check(!roh.includes(A.id) && !roh.includes('@') && !roh.includes('ownerUserId') && !roh.includes('ablehnGrund') && !roh.includes('einverstandenAt'), 'öffentlich: keine Konto-ID, keine E-Mail, kein Grund, kein Zeitpunkt des Häkchens');
  const eaOff = l.eintraege.find((e) => e.id === ea.id);
  check(eaOff?.von === 'Anna' && eaOff.kuratiert === false && eaOff.config?.color === 'salbei' && !('geliked' in eaOff), 'Annas Entwurf: „von Anna“, mit Konfiguration, ohne Anmeldung kein geliked');
  const s1 = await oeffentlich('?anzahl=4');
  const s2 = await oeffentlich('?anzahl=4&von=4');
  check(s1.eintraege.length === 4 && s1.mehr === true && s2.von === 4 && !s2.eintraege.some((x) => s1.eintraege.some((y) => y.id === x.id)), 'seitenweise: anzahl/von, mehr');
  check((await oeffentlich('?anzahl=999')).eintraege.length <= 24 && (await oeffentlich('?von=-5')).von === 0, 'anzahl höchstens 24, von nicht negativ');
  const neu = await oeffentlich('?sort=neu&anzahl=3');
  check(neu.sort === 'neu' && neu.eintraege[0].id === ek.id && neu.eintraege[1].id === ea.id, 'neu: hervorgehoben, dann zuletzt freigegeben', neu.eintraege.map((e) => e.titel));

  console.log('\n— Herzen');
  r = await req('POST', `/api/galerie/${ea.id}/like`, {});
  check(r.status === 401 && r.json?.code === 'anmelden', 'Herz ohne Anmeldung → 401');
  r = await als(B)('POST', `/api/galerie/${ea.id}/like`, { an: true });
  check(r.json?.ok && r.json.likes === 1 && r.json.geliked === true, 'Bernd gibt ein Herz → 1');
  r = await als(B)('POST', `/api/galerie/${ea.id}/like`, { an: true });
  check(r.json?.likes === 1, 'je Konto höchstens ein Herz (noch einmal an → bleibt 1)');
  r = await als(B)('POST', `/api/galerie/${ea.id}/like`);
  check(r.json?.likes === 0 && r.json.geliked === false, 'erneuter Klick (ohne Angabe) nimmt es zurück → 0');
  await als(B)('POST', `/api/galerie/${ea.id}/like`, { an: true });
  await als(C)('POST', `/api/galerie/${ea.id}/like`, { an: true });
  r = await als(A)('POST', `/api/galerie/${ea.id}/like`, { an: true });
  check(r.status === 400 && r.json?.code === 'eigener', 'eigenen Entwurf liken → 400');
  r = await als(B)('POST', `/api/galerie/${extra[1].id}/like`, { an: true });
  check(r.status === 404, 'wartenden Entwurf liken → 404');
  r = await als(B)('POST', `/api/galerie/${ea.id}/like`, '[1]');
  check(r.status === 400, 'Herz mit kaputtem Body → 400');
  const likes = lies('galerie-likes.json');
  check(JSON.stringify(likes[ea.id]) === JSON.stringify([B.id, C.id]) && !JSON.stringify(likes).includes('198.51') && !JSON.stringify(likes).includes('203.0'), 'gespeichert je Konto-ID, keine IP-Adressen', likes);
  l = (await als(B)('GET', '/api/galerie?anzahl=24')).json;
  check(l.eintraege.find((e) => e.id === ea.id)?.geliked === true && l.eintraege.find((e) => e.id === ea.id).likes === 2 && l.eintraege.find((e) => e.id === ea.id).eigener === false, 'angemeldet: geliked, Zahl 2');
  check((await als(A)('GET', `/api/galerie/${ea.id}`)).json?.eintrag?.eigener === true, 'Anna sieht ihren Entwurf als eigenen');
  l = await oeffentlich('?anzahl=3');
  check(l.eintraege[1].id === ea.id, 'beliebt: nach dem hervorgehobenen der Entwurf mit den meisten Herzen');
  const ipFlut = neueIp();
  let gebremst = 0;
  for (let i = 0; i < 125; i++) { const x = await als(B, ipFlut)('POST', `/api/galerie/${ersteIds[0]}/like`); if (x.status === 429) gebremst++; }
  check(gebremst >= 5, `Bremse gegen Massenklicks: 120 je Konto und Stunde (${gebremst} × 429)`);

  console.log('\n— Teilen-Seite und /entwuerfe');
  r = await req('GET', `/e/${ea.id}`);
  const og = (n) => r.text.match(new RegExp(`<meta (?:property|name)="${n}" content="([^"]*)"`))?.[1];
  check(r.status === 200 && og('og:title') === 'Sommerwiese – Vase von Anna | formsam' && og('og:image') === `${BASE}/api/design/${ea.code}/thumb` && og('twitter:card') === 'summary_large_image'
    && r.text.includes(`<link rel="canonical" href="${BASE}/e/${ea.id}">`) && og('og:url') === `${BASE}/e/${ea.id}` && og('og:description')?.startsWith('Neu beschrieben'),
  'og:title, og:image (absolut, https), og:url, Canonical, Twitter-Karte', [og('og:title'), og('og:image')]);
  check(r.headers['x-content-type-options'] === 'nosniff' && r.headers['x-frame-options'] === 'SAMEORIGIN' && /frame-ancestors/.test(r.headers['content-security-policy'] || '') && /noindex/.test(r.headers['x-robots-tag'] || '')
    && r.text.includes(`location.replace("/?entwurf=${ea.id}")`), 'Schutz-Kopfzeilen, noindex, Weiterleitung zum Entwurf im Shop');
  check((await req('GET', `/e/${ea.id.toLowerCase()}`)).status === 200 && (await req('HEAD', `/e/${ea.id}`)).status === 200 && (await req('GET', '/e/ABCDEFGH')).status === 404 && (await req('GET', '/e/zu-kurz')).status === 404,
    'Kleinschreibung geht, HEAD geht, unbekannt → 404');
  r = await req('GET', `/e/${ersteIds[0]}`);
  check(r.text.includes('Twist – Vase von formsam | formsam') && r.text.includes(`${BASE}/img/studio/fdm-card-twist-700.webp`), 'Shop-Entwurf: „Vase von formsam“, Formenkarte als Bild');
  // Handbearbeitete Daten mit Markup: auch dann maskiert
  await stop();
  const gal = lies('galerie.json');
  gal.find((e) => e.id === ea.id).titel = '</title><script>alert(1)</script>';
  gal.find((e) => e.id === ea.id).alias = '"><img src=x onerror=alert(2)>';
  writeFileSync(path.join(DATA, 'galerie.json'), JSON.stringify(gal, null, 2));
  await start();
  r = await req('GET', `/e/${ea.id}`);
  check(r.status === 200 && !r.text.includes('<script>alert(1)') && !r.text.includes('<img src=x') && r.text.includes('&lt;/title&gt;'), 'XSS im Titel/Anzeigenamen: maskiert');
  check(JSON.parse(JSON.stringify((await oeffentlich('?anzahl=24')).eintraege.find((e) => e.id === ea.id))).titel === '</title><script>alert(1)</script>', 'API liefert den Text roh (JSON) — der Browser maskiert (esc/textContent)');
  await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'bearbeiten', titel: 'Sommerwiese', alias: 'Anna' });
  r = await req('GET', '/entwuerfe');
  check(r.status === 200 && r.text.includes('id="entwuerfe"') && r.text.includes('Entwürfe zum Nachbestellen') && r.headers['x-frame-options'] === 'SAMEORIGIN', '/entwuerfe liefert die Startseite mit dem Bereich');
  r = await req('GET', '/entwuerfe/?x=1');
  check(r.status === 301 && r.headers.location === '/entwuerfe?x=1', '/entwuerfe/ → 301 auf /entwuerfe');
  const start1 = (await req('GET', '/')).text;
  check(start1.includes('id="ew-ein-modal"') && start1.includes('href="/mitmachen"') && start1.includes('data-galerie-einreichen') && start1.includes('href="/entwuerfe"') && start1.includes('id="acc-galerie"'),
    'Startseite: Einreichen-Dialog (Teilnahmebedingungen /mitmachen), Knopf im Design-Code-Dialog, Link in der Fußzeile, Konto-Bereich');

  console.log('\n— Bestellung: line.galerie und „bestellt“');
  const eaVoll = (await oeffentlich('?anzahl=24')).eintraege.find((e) => e.id === ea.id);
  const twistVoll = (await oeffentlich('?anzahl=24')).eintraege.find((e) => e.id === ersteIds[0]);
  // wie der Konfigurator nach „Anpassen“: alle Felder des Zustands (designConfig) — dasselbe Design
  const konfiguratorStand = { ...VASE, ...eaVoll.config, quality: 0.55, colorFinish: 'matt', textSize: 9, customPoints: [[0, 0.7], [0.5, 0.8], [1, 0.75]] };
  const b1 = await bestellung([
    position(eaVoll, { qty: 2 }),                                                           // direkt aus der Galerie
    position(twistVoll),                                                                    // Shop-Entwurf
    position(eaVoll, { config: { ...eaVoll.config, height: eaVoll.config.height + 2 } }),   // geändert (Höhe)
    position(eaVoll, { config: { ...eaVoll.config, text: 'Oma', textStyle: 'gepraegt' } }), // geändert (Gravur)
    position(twistVoll, { galerieId: ea.id }),                                              // manipuliert: fremde galerieId
    position(eaVoll, { galerieId: extra[1].id }),                                           // wartender Eintrag
    position(eaVoll, { galerieId: '<script>' }),                                            // Unsinn
    position(eaVoll, { config: konfiguratorStand, color: undefined, galerieId: ea.id.toLowerCase() }), // aus dem Konfigurator, unverändert
    position(eaVoll, { color: 'graphit', colorName: 'Graphit' }),                           // andere Farbe
  ]);
  const lines = order(b1.orderId).lines;
  check(JSON.stringify(lines[0].galerie) === JSON.stringify({ id: ea.id, ownerUserId: A.id }), 'unverändert aus der Galerie → line.galerie { id, ownerUserId }', lines[0].galerie);
  check(JSON.stringify(lines[1].galerie) === JSON.stringify({ id: ersteIds[0], ownerUserId: null }), 'Shop-Entwurf → ownerUserId null', lines[1].galerie);
  check(!lines[2].galerie && !lines[3].galerie && !lines[8].galerie, 'geänderte Höhe, Gravur oder Farbe → kein line.galerie');
  check(!lines[4].galerie && !lines[5].galerie && !lines[6].galerie, 'manipulierte, wartende oder unsinnige galerieId → kein line.galerie');
  check(lines[7].galerie?.id === ea.id, 'aus dem Konfigurator (alle Felder, Schriftgröße ohne Gravur, Silhouette bei fester Form) → gilt als unverändert');
  check(!JSON.stringify(lines).includes('galerieId'), 'die mitgeschickte galerieId selbst wird nicht gespeichert');
  await warte(() => lies('galerie.json').find((e) => e.id === ea.id).bestellt === 1);   // gespeichert wird im Hintergrund (Schreibkette)
  let g = lies('galerie.json');
  check(g.find((e) => e.id === ea.id).bestellt === 1 && g.find((e) => e.id === ersteIds[0]).bestellt === 1, '„bestellt“ je Bestellung einmal (+1, auch bei mehreren Positionen)', g.find((e) => e.id === ea.id).bestellt);
  await req('POST', `/api/order/${b1.orderId}/complete`, {}, { 'x-order-key': b1.accessKey });
  check(lies('galerie.json').find((e) => e.id === ea.id).bestellt === 1, 'wiederholter Abschluss zählt nicht noch einmal');
  const offenB = await bestellung([position(eaVoll)], { abschliessen: false });
  check(order(offenB.orderId).lines[0].galerie?.id === ea.id && lies('galerie.json').find((e) => e.id === ea.id).bestellt === 1, 'nie abgeschlossene Kasse: line.galerie gesetzt, „bestellt“ unverändert');
  check((await oeffentlich('?anzahl=24')).eintraege.find((e) => e.id === ea.id).bestellt === 1, 'öffentlich: „1-mal bestellt“');
  await warte(() => mailsAn(KUNDE.email).some((m) => m.subject.includes(b1.orderId)));
  check(mailsAn(KUNDE.email).some((m) => m.subject.includes(b1.orderId)), 'Bestellbestätigung geht wie immer raus');
  await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'verstecken' });
  const b2 = await bestellung([position(eaVoll)]);
  check(!order(b2.orderId).lines[0].galerie, 'versteckter Eintrag → kein line.galerie');
  await admin('POST', '/api/admin/galerie', { id: ea.id, aktion: 'freigeben' });

  console.log('\n— Höchstzahl offener Einträge je Konto');
  await stop();
  g = lies('galerie.json');
  for (let i = 0; i < 20; i++) g.push({ id: `QQQQQQ${'23456789ABCDEFGHJKMN'[i]}${'2'}`, code: twist.code, titel: `Viel ${i}`, beschreibung: '', alias: 'Bernd', ownerUserId: B.id, status: i % 2 ? 'frei' : 'wartet', ablehnGrund: '', hervorgehoben: false, sort: 0, bild: null, likes: 0, bestellt: 0, createdAt: new Date().toISOString(), freigegebenAt: null });
  writeFileSync(path.join(DATA, 'galerie.json'), JSON.stringify(g, null, 2));
  await start();
  r = await einreichen(B, { color: 'senf' }, { titel: 'Einundzwanzig' }, neueIp());
  check(r.status === 400 && r.json?.code === 'voll', '20 wartende/freigegebene je Konto → 400 (erst einen zurückziehen)', r.json);

  console.log('\n— Zurückziehen, Konto löschen, Datenauskunft');
  r = await als(B)('POST', `/api/galerie/${ea.id}/zurueckziehen`, {});
  check(r.status === 404, 'fremden Entwurf zurückziehen → 404');
  const exp = await admin('GET', `/api/admin/user-export?id=${A.id}`);
  check(exp.json?.galerie?.eintraege?.some((e) => e.id === ea.id) && Array.isArray(exp.json.galerie.herzen), 'Datenauskunft enthält eigene Einträge und Herzen');
  r = await als(A)('POST', `/api/galerie/${ea.id}/zurueckziehen`, {});
  await warte(() => !lies('galerie.json').some((e) => e.id === ea.id) && !lies('galerie-likes.json')[ea.id]);
  check(r.json?.ok && !lies('galerie.json').some((e) => e.id === ea.id) && !lies('galerie-likes.json')[ea.id] && order(b1.orderId).lines[0].galerie?.id === ea.id,
    'Zurückziehen löscht Eintrag und Herzen; Bestellungen behalten line.galerie');
  check((await req('GET', `/e/${ea.id}`)).status === 404, 'zurückgezogen → Teilen-Seite 404');
  await als(C)('POST', `/api/galerie/${ersteIds[1]}/like`, { an: true });
  await warte(() => lies('galerie.json').find((e) => e.id === ersteIds[1]).likes === 1);
  check(lies('galerie.json').find((e) => e.id === ersteIds[1]).likes === 1, 'Cara gibt Orbit ein Herz');
  r = await als(C)('POST', '/api/auth/delete', { passwort: C.pw });
  await warte(() => lies('galerie.json').find((e) => e.id === ersteIds[1]).likes === 0);
  check(r.json?.ok && lies('galerie.json').find((e) => e.id === ersteIds[1]).likes === 0 && !JSON.stringify(lies('galerie-likes.json')).includes(C.id), 'Konto gelöscht → seine Herzen weg, Zahl angepasst');
  const annasRest = lies('galerie.json').filter((e) => e.ownerUserId === A.id).length;
  r = await als(A)('POST', '/api/auth/delete', { passwort: A.pw });
  await warte(() => !lies('galerie.json').some((e) => e.ownerUserId === A.id));
  check(r.json?.ok && annasRest > 0 && !lies('galerie.json').some((e) => e.ownerUserId === A.id) && order(b1.orderId).lines[0].galerie?.ownerUserId === A.id, 'Konto gelöscht → seine Einträge weg (Bestellungen unverändert)');

  console.log('\n— Beschädigte und leere Datei');
  await stop();
  writeFileSync(path.join(DATA, 'galerie.json'), '{kaputt');
  await start();
  check((await oeffentlich()).gesamt === 0 && readdirSync(DATA).some((f) => /^galerie\.json\.defekt-\d+$/.test(f)) && /galerie\.json beschädigt/.test(logText) && !/Startbestand/.test(logText),
    'beschädigt → beiseitegelegt, Shop läuft ohne Galerie, kein neuer Startbestand', logText.slice(-300));
  await stop();
  writeFileSync(path.join(DATA, 'galerie.json'), '[]');
  await start();
  check((await oeffentlich()).gesamt === 0 && !/Startbestand/.test(logText), 'leere Liste [] (alles gelöscht) bleibt leer');
  await stop();
  writeFileSync(path.join(DATA, 'galerie.json'), '');
  await start();
  check((await oeffentlich()).gesamt === 9 && /Startbestand mit 9/.test(logText), 'leere Datei → Startbestand');

  console.log('\n— Wartungsmodus');
  const rev = (await admin('GET', '/api/admin/data')).json.settings.rev;
  await admin('POST', '/api/admin/settings', { baseRev: rev, wartung: { kennwort: 'pruef-kennwort-1', aktiv: true } });
  check((await req('GET', '/api/galerie')).status === 503 && (await req('GET', `/e/${lies('galerie.json')[0].id}`)).status === 503, 'Wartung: API und Teilen-Seite gesperrt');
}

try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
finally { await stop(); await smtp?.close(); rmSync(DIR, { recursive: true, force: true }); }
console.log(`\n${fail ? '❌' : '✓'} ${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
