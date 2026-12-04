// formsam — Prüfung Datenhaltung, Admin-Passwort, Bremsen, Uploads, Aufräumen und Konto-Funktionen (Paket „daten“).
// Startet eigene Shop-Instanzen (DATA_DIR/ORDERS_DIR unter tmp-tests/test-daten, freier Port, TRUST_PROXY=1, Mail aus) — der echte
// Shop und seine Daten bleiben unberührt. Aufruf: node tools/test-daten.mjs   → Exit 0 = alles in Ordnung, 1 = Abweichung
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, utimesSync } from 'node:fs';
import crypto from 'node:crypto';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BASE = path.resolve(process.env.TEST_DIR || path.join(ROOT, 'tmp-tests', 'test-daten'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefe = (name, ok, detail = '') => { if (!ok) fehler++; console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 500) : ''}`); };
const freierPort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

// --- Instanz: frische Ordner, optional vorbereitete Dateien
function ordner(name, dateien = {}) {
  const dir = path.join(BASE, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, 'data'), { recursive: true });
  mkdirSync(path.join(dir, 'orders'), { recursive: true });
  for (const [f, inhalt] of Object.entries(dateien)) {
    const ziel = path.join(dir, f);
    mkdirSync(path.dirname(ziel), { recursive: true });
    writeFileSync(ziel, typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt, null, 2));
  }
  return dir;
}
const SETTINGS = (extra = {}) => ({ adminKey: 'test-admin-123', company: { name: 'formsam', email: 'shop@example.invalid', owner: 'Test' }, mail: { enabled: false, adminTo: 'admin@example.invalid', adminCopy: true }, ...extra });
async function starte(dir) {
  const port = Number(process.env.PORT) || await freierPort();
  const proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: path.join(dir, 'data'), ORDERS_DIR: path.join(dir, 'orders'), TRUST_PROXY: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '', exit = null;
  proc.stdout.on('data', (c) => { log += c; });
  proc.stderr.on('data', (c) => { log += c; });
  proc.on('exit', (code) => { exit = code ?? -1; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150 && exit === null; i++) {
    try { if ((await fetch(`${base}/api/pricing`)).ok) break; } catch { /* startet noch */ }
    await sleep(100);
  }
  const inst = {
    base, proc, get log() { return log; }, get exit() { return exit; },
    async req(method, pfad, body, headers = {}) {
      const h = { ...headers };
      let data;
      if (Buffer.isBuffer(body)) { data = body; h['content-type'] ||= 'application/octet-stream'; } else if (body !== undefined && body !== null) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
      const r = await fetch(base + pfad, { method, headers: h, body: data });
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
      return { status: r.status, json, text };
    },
    async stop() { if (exit === null) { proc.kill('SIGTERM'); for (let i = 0; i < 50 && exit === null; i++) await sleep(50); } },
  };
  return inst;
}
const von = (ip) => ({ 'x-forwarded-for': ip });
const admin = (key, ip = '192.0.2.1') => ({ 'x-admin-key': key, ...von(ip) });
const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3, text: '', textSize: 7, textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, color: 'elfenbein' };
const KUNDE = { name: 'Erika Test', email: 'kunde@example.invalid', street: 'Teststraße 1', zip: '12345', city: 'Teststadt', note: '' };
function stl(n = 1) { const b = Buffer.alloc(84 + 50 * n); b.write('formsam test', 0, 'ascii'); b.writeUInt32LE(n, 80); return b; }
async function kasse(s, ip, extra = {}, headers = {}) {
  const items = [{ product: 'vase', qty: 1, saucer: false, config: VASE, color: VASE.color, colorName: 'Elfenbein', code: null }];
  const q = await s.req('POST', '/api/quote', { items }, von(ip));
  return s.req('POST', '/api/checkout', { customer: { ...KUNDE, ...extra }, items, payment: 'vorkasse', beschaffenheit: true, mitSchluessel: true, expectedTotal: q.json?.total }, { ...von(ip), ...headers });
}
const mails = async (s, key) => (await s.req('GET', '/api/admin/mail-log?limit=500', null, admin(key, '192.0.2.250'))).json?.entries || [];
const zaehle = (l) => l.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});
/** adminKey in settings.json ist der Platzhalter (kein Passwort; eine ältere Fassung sperrt damit, statt „formsam-admin“ zu nehmen) */
const platzhalter = (st) => typeof st.adminKey === 'string' && st.adminKey.length >= 24 && st.adminKeyPlatzhalter === crypto.createHash('sha256').update(st.adminKey).digest('hex');
/** viele Anfragen wirklich gleichzeitig (eigene Verbindungen) → Statuscodes in Reihenfolge */
const agent = new http.Agent({ keepAlive: false, maxSockets: 1000 });
function parallel(s, n, f) {
  return Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok) => {
    const { method = 'GET', pfad, headers = {}, body } = f(i);
    const data = body ? JSON.stringify(body) : null;
    const t0 = Date.now();
    const q = http.request(`${s.base}${pfad}`, { method, agent, headers: { ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => { res.resume(); res.on('end', () => ok({ st: res.statusCode, ms: Date.now() - t0 })); });
    q.on('error', () => ok({ st: 'ERR', ms: Date.now() - t0 }));
    q.end(data);
  })));
}

try {
  // 1. Neuinstallation: zufälliges Admin-Passwort einmal im Protokoll, kein bekanntes Standard-Passwort
  {
    const dir = ordner('neu');
    const s = await starte(dir);
    const pw = (s.log.match(/neues Admin-Passwort[^:]*: (\S+)/) || [])[1];
    const st = JSON.parse(readFileSync(path.join(dir, 'data/settings.json'), 'utf8'));
    pruefe('Neuinstallation: zufälliges Passwort im Protokoll, nur Hash (+ Platzhalter) in settings.json', !!pw && /^scrypt\$/.test(st.adminKeyHash) && platzhalter(st) && st.adminKey !== pw, s.log.slice(-400));
    pruefe('Neuinstallation: „formsam-admin“ gilt nicht', (await s.req('GET', '/api/admin/data', null, admin('formsam-admin'))).status === 401);
    pruefe('Neuinstallation: das ausgegebene Passwort gilt', (await s.req('GET', '/api/admin/data', null, admin(pw))).status === 200);
    await s.stop();
  }

  // 2. Kaputte Datendateien: Start bricht ab, Datei bleibt unverändert; sessions.json wird beiseitegelegt
  for (const f of ['settings.json', 'users.json', 'designs.json', 'lists.json', 'paypal-captures.json']) {
    const kaputt = '{"users": [{"id": "abgeschnitten';
    const dir = ordner(`kaputt-${f}`, { 'data/settings.json': SETTINGS(), [`data/${f}`]: kaputt });
    const s = await starte(dir);
    for (let i = 0; i < 40 && s.exit === null; i++) await sleep(100);
    pruefe(`kaputte ${f}: Start abgebrochen mit Meldung, Datei unverändert`, s.exit === 1 && /Start abgebrochen/.test(s.log) && s.log.includes(f) && readFileSync(path.join(dir, 'data', f), 'utf8') === kaputt, `exit ${s.exit} ${s.log.slice(-300)}`);
    await s.stop();
  }
  {
    const dir = ordner('kaputt-sessions', { 'data/settings.json': SETTINGS(), 'data/sessions.json': '{"abc": {"userId"' });
    const s = await starte(dir);
    const beiseite = readdirSync(path.join(dir, 'data')).filter((x) => x.startsWith('sessions.json.defekt-'));
    pruefe('kaputte sessions.json: Shop startet, Datei als .defekt-… gesichert, Warnung', s.exit === null && beiseite.length === 1 && /sessions\.json beschädigt/.test(s.log), s.log.slice(-300));
    await s.stop();
  }

  // 3. Hauptinstanz: Klartext-Passwort wird umgestellt; Bremsen; Konto; Uploads; Aufräumen
  const tage = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const alt = (id, extra = {}) => ({ orderId: id, createdAt: tage(15), status: 'neu', payment: 'vorkasse', paymentStatus: 'offen', paidAt: null, customer: KUNDE, lines: [], invoiceNo: null, filesComplete: false, trackingNo: '', adminNote: '', accessKey: 'x', ...extra });
  const dir = ordner('haupt', {
    'data/settings.json': SETTINGS(),
    'orders/FS-261101-AAAA01/order.json': alt('FS-261101-AAAA01'),                                              // abgebrochen → weg
    'orders/FS-261101-AAAA01/modell-1-vase.stl': stl(),
    'orders/FS-261101-AAAA02/order.json': alt('FS-261101-AAAA02', { invoiceNo: 'RE-2026-0001', completedAt: tage(15) }), // Rechnung
    'orders/FS-261101-AAAA03/order.json': alt('FS-261101-AAAA03', { paymentStatus: 'bezahlt', paidAt: tage(14) }),       // bezahlt
    'orders/FS-261101-AAAA04/order.json': alt('FS-261101-AAAA04', { payment: 'paypal', paypalOrderId: 'PAYPAL123456' }), // PayPal
    'orders/FS-261101-AAAA05/order.json': alt('FS-261101-AAAA05', { createdAt: tage(3) }),                               // jung
    'orders/FS-261101-AAAA06/order.json': alt('FS-261101-AAAA06', { adminNote: 'Kundin ruft an' }),                     // Notiz
    'orders/FS-261101-AAAA07/order.json': alt('FS-261101-AAAA07', { status: 'storniert' }),                             // Status
    'orders/FS-261101-AAAA08/order.json': (({ invoiceNo, ...o }) => o)(alt('FS-261101-AAAA08')),                        // Altbestand
    'orders/FS-261101-AAAA09/order.json': '{"orderId": "FS-261101-AAAA09", "createdAt": "2026-',                       // kaputt
    'orders/FS-261101-AAAA02/modell-1-vase.stl': stl(),                                                                 // mit Rechnung → bleibt
    'orders/FS-261101-AAAA10/order.json': alt('FS-261101-AAAA10', { createdAt: tage(3) }),                               // 3 Tage → Dateien weg
    'orders/FS-261101-AAAA10/modell-1-vase.stl': stl(),
    'orders/FS-261101-AAAA10/modell-2-vase.stl.upload-1-a.tmp': stl(),
    'orders/FS-261101-AAAA11/order.json': alt('FS-261101-AAAA11', { createdAt: tage(1 / 24) }),                          // 1 Stunde → bleibt
    'orders/FS-261101-AAAA11/modell-1-vase.stl': stl(),
    // per PayPal bezahlt, Kasse nie abgeschlossen (Upload abgebrochen) — mit einer Position für den Druckstatus
    'orders/FS-261101-AAAA12/order.json': alt('FS-261101-AAAA12', { createdAt: tage(1), payment: 'paypal', paypalOrderId: 'PAYPAL999999', paymentStatus: 'bezahlt', paidAt: tage(1),
      lines: [{ product: 'vase', qty: 1, saucer: false, config: { product: 'vase', preset: 'flasche', height: 150 }, color: 'elfenbein', colorName: 'Elfenbein', unit: 24.9, line: 24.9, stlFile: 'modell-1-vase.stl' }] }),
  });
  utimesSync(path.join(dir, 'orders/FS-261101-AAAA10/modell-2-vase.stl.upload-1-a.tmp'), new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
  const s = await starte(dir);
  const st = JSON.parse(readFileSync(path.join(dir, 'data/settings.json'), 'utf8'));
  pruefe('Klartext-adminKey beim Start in Hash umgestellt (adminKey nur noch Platzhalter), Passwort gilt weiter', platzhalter(st) && !JSON.stringify(st).includes('test-admin-123') && /^scrypt\$/.test(st.adminKeyHash) && (await s.req('GET', '/api/admin/data', null, admin('test-admin-123'))).status === 200);
  const d = (await s.req('GET', '/api/admin/data', null, admin('test-admin-123'))).json;
  pruefe('Admin-Daten ohne adminKey/adminKeyHash/adminKeyPlatzhalter', d && !/adminKey/.test(JSON.stringify(d.settings)));
  pruefe('beschädigte order.json als Hinweis im Admin', (d?.hinweise || []).some((h) => h.includes('FS-261101-AAAA09')), d?.hinweise);
  pruefe('Druckzettel nicht mehr mit ?k=<Admin-Passwort>', (await s.req('GET', '/admin/druckzettel/FS-261101-AAAA02?k=test-admin-123')).status === 401);

  // Aufräumen läuft 5 s nach dem Start
  for (let i = 0; i < 80 && !/Abgebrochene Kasse FS-261101-AAAA01/.test(s.log); i++) await sleep(100);
  await sleep(300);
  const da = (id) => existsSync(path.join(dir, 'orders', id));
  pruefe('abgebrochene Kasse nach 14 Tagen samt Ordner gelöscht, Protokollzeile', !da('FS-261101-AAAA01') && /Abgebrochene Kasse FS-261101-AAAA01/.test(s.log), s.log.slice(-400));
  pruefe('Rechnung, Zahlung, PayPal, jung, Notiz, Status, Altbestand, kaputt: bleiben', ['02', '03', '04', '05', '06', '07', '08', '09'].every((n) => da(`FS-261101-AAAA${n}`)));
  let r0;
  const inOrdner = (id) => (da(id) ? readdirSync(path.join(dir, 'orders', id)).sort().join() : '–');
  pruefe('nie abgeschlossene Kasse nach 48 h: Druck- und Temp-Dateien weg, order.json bleibt, Protokollzeile', inOrdner('FS-261101-AAAA10') === 'order.json' && /Druckdateien der nie abgeschlossenen Kasse FS-261101-AAAA10/.test(s.log), inOrdner('FS-261101-AAAA10'));
  r0 = await s.req('POST', '/api/admin/order-update', { orderId: 'FS-261101-AAAA05', paymentStatus: 'bezahlt', status: 'bezahlt' }, admin('test-admin-123'));
  const r0b = await s.req('POST', '/api/admin/order-status', { orderId: 'FS-261101-AAAA05', status: 'im-druck' }, admin('test-admin-123'));
  pruefe('nie abgeschlossene Kasse: „bezahlt“ bzw. weiterer Status → 409 (keine Rechnung), Bestellung unverändert', r0.status === 409 && r0.json?.code === 'kasse-offen' && r0b.status === 409
    && JSON.parse(readFileSync(path.join(dir, 'orders/FS-261101-AAAA05/order.json'), 'utf8')).paymentStatus === 'offen', [r0.status, r0b.status]);
  // Per PayPal bezahlte, nie abgeschlossene Kasse: der Druckstatus der Position wird vermerkt, der Bestellstatus bleibt (keine Rechnung,
  // kein „Im Druck“/„Gedruckt“, keine Statusmail) — wie order-update (409)
  const lp1 = await s.req('POST', '/api/admin/line-print', { orderId: 'FS-261101-AAAA12', idx: 0, status: 'druckt', vorher: 'offen' }, admin('test-admin-123'));
  const lp2 = await s.req('POST', '/api/admin/line-print', { orderId: 'FS-261101-AAAA12', idx: 0, status: 'fertig', vorher: 'druckt' }, admin('test-admin-123'));
  const o12 = JSON.parse(readFileSync(path.join(dir, 'orders/FS-261101-AAAA12/order.json'), 'utf8'));
  pruefe('nie abgeschlossene PayPal-Kasse: Druckstatus der Position gespeichert, Bestellstatus bleibt „neu“ (kein Automatik-Wechsel)',
    lp1.status === 200 && lp2.status === 200 && o12.status === 'neu' && o12.lines[0].print?.status === 'fertig' && !(o12.history || []).some((h) => h.by === 'system' && /Automatisch/.test(h.note || '')), { lp: [lp1.status, lp2.status], status: o12.status });
  // Storno einer nie abgeschlossenen, unbezahlten Kasse: keine Stornomail (die Kundschaft hat nie eine Bestätigung bekommen)
  const sto = await s.req('POST', '/api/admin/order-update', { orderId: 'FS-261101-AAAA05', status: 'storniert' }, admin('test-admin-123'));
  await sleep(300);
  const stoMails = (await mails(s, 'test-admin-123')).filter((m) => m.orderId === 'FS-261101-AAAA05');
  pruefe('Storno einer nie abgeschlossenen, unbezahlten Kasse: 200, keine Mail an die Kundschaft', sto.status === 200 && sto.json?.order?.status === 'storniert' && stoMails.length === 0, { status: sto.status, mails: stoMails.map((m) => m.kind) });
  pruefe('Druckdateien einer jungen Kasse und einer Bestellung mit Rechnung bleiben', inOrdner('FS-261101-AAAA11') === 'modell-1-vase.stl,order.json' && inOrdner('FS-261101-AAAA02') === 'modell-1-vase.stl,order.json', [inOrdner('FS-261101-AAAA11'), inOrdner('FS-261101-AAAA02')]);

  // Admin-Bremse: IPv6 /64 teilt sich einen Zähler, andere Netze kommen durch; IPv4-mapped = IPv4
  const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await s.req('GET', '/api/admin/data', null, admin(`falsch-${i}`, `2001:db8:1:2::${i + 1}`))).status);
  pruefe('Admin: 10 Fehlversuche aus einem /64 → 401', codes.every((c) => c === 401), codes);
  pruefe('Admin: 11. Versuch aus demselben /64 (andere Adresse) → 429', (await s.req('GET', '/api/admin/data', null, admin('falsch-x', '2001:db8:1:2:ffff::7'))).status === 429);
  pruefe('Admin: richtiges Passwort aus dem gesperrten /64 → 429', (await s.req('GET', '/api/admin/data', null, admin('test-admin-123', '2001:0db8:0001:0002::99'))).status === 429);
  pruefe('Admin: richtiges Passwort aus anderem Netz → 200', (await s.req('GET', '/api/admin/data', null, admin('test-admin-123', '2001:db8:9:9::1'))).status === 200);
  for (let i = 0; i < 10; i++) await s.req('GET', '/api/admin/data', null, admin(`falsch-${i}`, '::ffff:198.51.100.7'));
  pruefe('Admin: ::ffff:198.51.100.7 und 198.51.100.7 teilen den Zähler', (await s.req('GET', '/api/admin/data', null, admin('falsch', '198.51.100.7'))).status === 429);
  // Parallel: Fehlversuche zählen schon beim Start der Prüfung — aus einer IP höchstens 10 Prüfungen, das richtige Passwort im Schub → 429;
  // eine einzelne IP kann die Gesamtbremse nicht einschalten
  let par = (await parallel(s, 60, (i) => ({ pfad: '/api/admin/data', headers: admin(i === 59 ? 'test-admin-123' : `schub-${i}`, '198.51.100.60') }))).map((x) => x.st);
  pruefe('Admin parallel: 60 Versuche aus einer IP → höchstens 10× 401, Rest 429, richtiges Passwort am Ende → 429', (zaehle(par)[401] || 0) <= 10 && par.every((c) => c === 401 || c === 429) && par[59] === 429, zaehle(par));
  par = (await parallel(s, 150, (i) => ({ pfad: '/api/admin/data', headers: admin(`schub-${i}`, '198.51.100.61') }))).map((x) => x.st);
  const tipp = await s.req('GET', '/api/admin/data', null, admin('vertippt', '198.51.100.62'));
  pruefe('Admin parallel: 150 Fehlversuche aus einer IP schalten die Gesamtbremse nicht ein (Tippfehler, dann richtig → 200)', tipp.status === 401 && (await s.req('GET', '/api/admin/data', null, admin('test-admin-123', '198.51.100.62'))).status === 200, zaehle(par));
  // Gesamtbremse: insgesamt 100 Fehlversuche → jede IP nur noch ein Fehlversuch; wer das Passwort kennt, kommt durch
  for (let i = 0; i < 90; i++) await s.req('GET', '/api/admin/data', null, admin('falsch', `203.0.113.${i + 1}`));
  await s.req('GET', '/api/admin/data', null, admin('falsch', '198.18.0.1'));
  pruefe('Admin-Gesamtbremse: zweiter Versuch derselben IP → 429', (await s.req('GET', '/api/admin/data', null, admin('test-admin-123', '198.18.0.1'))).status === 429);
  pruefe('Admin-Gesamtbremse: neue IP mit richtigem Passwort → 200', (await s.req('GET', '/api/admin/data', null, admin('test-admin-123', '198.18.0.2'))).status === 200);
  const K = (ip = '192.0.2.200') => admin('test-admin-123', ip);

  // Admin-Passwort ändern: nur Hash, altes gilt sofort nicht mehr
  let r = await s.req('POST', '/api/admin/settings', { adminKey: 'kurz' }, K());
  pruefe('Admin-Passwort unter 8 Zeichen → 400', r.status === 400);
  r = await s.req('POST', '/api/admin/settings', { adminKey: 'neues-admin-456' }, K());
  const st2 = JSON.parse(readFileSync(path.join(dir, 'data/settings.json'), 'utf8'));
  pruefe('Admin-Passwort geändert: altes 401, neues 200, kein Klartext', r.status === 200 && (await s.req('GET', '/api/admin/data', null, K('192.0.2.201'))).status === 401
    && (await s.req('GET', '/api/admin/data', null, admin('neues-admin-456', '192.0.2.202'))).status === 200 && !JSON.stringify(st2).includes('neues-admin-456') && platzhalter(st2));
  const KEY = 'neues-admin-456';
  const A = (ip = '192.0.2.210') => admin(KEY, ip);

  // Registrierung: je Empfänger 3 Konten am Tag, auch über wechselnde IPs
  r = await s.req('POST', '/api/auth/register', { name: 'Kurt Kurz', email: 'kurz@example.invalid', password: '1234567' }, von('10.1.0.1'));
  pruefe('Registrierung: Passwort unter 8 Zeichen → 400', r.status === 400);
  const regCodes = [];
  for (let i = 0; i < 4; i++) {
    r = await s.req('POST', '/api/auth/register', { name: 'Rita Mehrfach', email: 'rita@example.invalid', password: 'rita-passwort' }, von(`10.2.0.${i + 1}`));
    regCodes.push(r.status);
    if (r.json?.token) await s.req('POST', '/api/auth/delete', { passwort: 'rita-passwort' }, { 'x-auth': r.json.token, ...von(`10.2.0.${i + 1}`) });
  }
  pruefe('Registrierung: 4. Konto für dieselbe Adresse am Tag → 429', regCodes.join() === '200,200,200,429', regCodes);
  const ipCodes = [];
  for (let i = 0; i < 6; i++) ipCodes.push((await s.req('POST', '/api/auth/register', { name: 'Ina IP', email: `ip${i}@example.invalid`, password: 'ina-passwort' }, von('2001:db8:5:5::1'))).status);
  pruefe('Registrierung: 6. Versuch je IP und Stunde → 429', ipCodes.slice(0, 5).every((c) => c === 200) && ipCodes[5] === 429, ipCodes);

  // Anmeldung: je IP + Konto 10 Fehlversuche, das Konto selbst bleibt von anderer IP erreichbar
  const lc = [];
  for (let i = 0; i < 11; i++) lc.push((await s.req('POST', '/api/auth/login', { email: 'ip0@example.invalid', password: `falsch${i}` }, von('10.3.0.1'))).status);
  pruefe('Anmeldung: 11. Fehlversuch je IP + Konto → 429', lc.slice(0, 10).every((c) => c === 401) && lc[10] === 429, lc);
  r = await s.req('POST', '/api/auth/login', { email: 'ip0@example.invalid', password: 'ina-passwort' }, von('10.3.0.2'));
  pruefe('Anmeldung: Inhaberin von anderer IP → 200 (kein Aussperren)', r.status === 200);
  const tok = r.json?.token;
  const lc2 = [];
  for (let i = 0; i < 31; i++) lc2.push((await s.req('POST', '/api/auth/login', { email: `x${i}@example.invalid`, password: 'egal-egal' }, von('10.3.0.9'))).status);
  pruefe('Anmeldung: 31. Fehlversuch je IP (verschiedene Konten) → 429', lc2[29] === 401 && lc2[30] === 429, lc2.slice(-3));
  par = (await parallel(s, 60, (i) => ({ method: 'POST', pfad: '/api/auth/login', headers: von('10.3.1.1'), body: { email: 'ip1@example.invalid', password: i === 59 ? 'ina-passwort' : `schub-${i}` } }))).map((x) => x.st);
  pruefe('Anmeldung parallel: 60 Versuche aus einer IP → höchstens 10× 401, richtiges Passwort am Ende → 429', (zaehle(par)[401] || 0) <= 10 && par[59] === 429, zaehle(par));
  pruefe('Anmeldung parallel: Inhaberin von anderer IP → 200', (await s.req('POST', '/api/auth/login', { email: 'ip1@example.invalid', password: 'ina-passwort' }, von('10.3.1.2'))).status === 200);

  // Konto: Passwort ändern (andere Sitzungen enden, Mail), überall abmelden, Datenexport, löschen (Bestellungen bleiben ohne Kontobezug)
  const tok2 = (await s.req('POST', '/api/auth/login', { email: 'ip0@example.invalid', password: 'ina-passwort' }, von('10.4.0.1'))).json?.token;
  const co = await kasse(s, '10.4.0.1', { email: 'ip0@example.invalid' }, { 'x-auth': tok2 });
  r = await s.req('POST', '/api/auth/password', { altesPasswort: 'falsch-falsch', neuesPasswort: 'ina-neu-12345' }, { 'x-auth': tok2, ...von('10.4.0.1') });
  pruefe('Passwort ändern mit falschem altem Passwort → 400', r.status === 400);
  r = await s.req('POST', '/api/auth/password', { altesPasswort: 'ina-passwort', neuesPasswort: 'ina-neu-12345' }, { 'x-auth': tok2, ...von('10.4.0.1') });
  pruefe('Passwort ändern → 200, andere Sitzung beendet, eigene bleibt', r.status === 200 && (await s.req('GET', '/api/auth/me', null, { 'x-auth': tok })).status === 401 && (await s.req('GET', '/api/auth/me', null, { 'x-auth': tok2 })).status === 200);
  await sleep(200);
  pruefe('Mail „Passwort geändert“ im Protokoll', (await mails(s, KEY)).some((m) => m.kind === 'passwort-geaendert' && m.to === 'ip0@example.invalid'));
  const users = (await s.req('GET', '/api/admin/users', null, A())).json?.users || [];
  const ina = users.find((u) => u.email === 'ip0@example.invalid');
  r = await s.req('GET', `/api/admin/user-export?id=${ina?.id}`, null, A());
  pruefe('Admin: Datenexport ohne Passwort-Hash, mit Bestellung', r.status === 200 && r.json?.konto?.email === 'ip0@example.invalid' && r.json.bestellungen?.some((o) => o.orderId === co.json?.orderId) && !/"(hash|salt|accessKey)"/.test(r.text), r.text.slice(0, 300));
  const gast = await kasse(s, '10.4.6.1', { email: 'olga@example.invalid', street: 'Geheimweg 7' });
  await s.req('POST', '/api/auth/register', { name: 'Mallory Fremd', email: 'olga@example.invalid', password: 'mallory-pw-1' }, von('10.4.6.2'));
  const mallory = ((await s.req('GET', '/api/admin/users', null, A())).json?.users || []).find((u) => u.email === 'olga@example.invalid');
  r = await s.req('GET', `/api/admin/user-export?id=${mallory?.id}`, null, A());
  pruefe('Admin: Datenexport eines Kontos mit unbestätigter Adresse ohne fremde Gastbestellung', r.status === 200 && !!gast.json?.orderId && !r.text.includes(gast.json.orderId) && !r.text.includes('Geheimweg'), r.text.slice(0, 300));
  const tok3 = (await s.req('POST', '/api/auth/login', { email: 'ip0@example.invalid', password: 'ina-neu-12345' }, von('10.4.0.2'))).json?.token;
  r = await s.req('POST', '/api/auth/logout-all', null, { 'x-auth': tok3 });
  pruefe('Auf allen Geräten abmelden → alle Sitzungen weg', r.status === 200 && (await s.req('GET', '/api/auth/me', null, { 'x-auth': tok2 })).status === 401 && (await s.req('GET', '/api/auth/me', null, { 'x-auth': tok3 })).status === 401);
  r = await s.req('POST', '/api/admin/user-delete', { id: ina?.id }, A());
  const order = JSON.parse(readFileSync(path.join(dir, 'orders', co.json?.orderId || 'x', 'order.json'), 'utf8'));
  pruefe('Admin: Konto löschen → Anmeldung 401, Bestellung bleibt ohne Kontobezug', r.status === 200 && (await s.req('POST', '/api/auth/login', { email: 'ip0@example.invalid', password: 'ina-neu-12345' }, von('10.4.0.3'))).status === 401
    && order.userId === null && order.history.some((h) => /Kundenkonto gelöscht/.test(h.note || '')));

  // Passwortwechsel: je Konto 5 je Stunde; Hinweis-Mail an eine unbestätigte Adresse höchstens 1 am Tag; Name nur, wenn er wie ein Name aussieht
  r = await s.req('POST', '/api/auth/register', { name: 'Gewinn⠀abholen:⠀https://phish.example/preis Nachname', email: 'pw-flut@example.invalid', password: 'flut-0-passwort' }, von('10.4.5.1'));
  const pwc = [];
  for (let i = 0, n = 0; i < 6; i++) {
    const x = await s.req('POST', '/api/auth/password', { altesPasswort: `flut-${n}-passwort`, neuesPasswort: `flut-${n + 1}-passwort` }, { 'x-auth': r.json?.token, ...von('10.4.5.1') });
    pwc.push(x.status); if (x.status === 200) n++;
  }
  await sleep(200);
  pruefe('Passwort ändern: 6. Wechsel je Konto und Stunde → 429', pwc.join() === '200,200,200,200,200,429', pwc);
  pruefe('„Passwort geändert“ an eine unbestätigte Adresse höchstens 1 am Tag', (await mails(s, KEY)).filter((m) => m.kind === 'passwort-geaendert' && m.to === 'pw-flut@example.invalid').length === 1);
  const outbox = readFileSync(path.join(dir, 'data/mail-outbox.json'), 'utf8');
  pruefe('Mails an die Kontoadresse ohne fremden Text aus dem Kontonamen (Willkommen, Passwort geändert)', outbox.includes('pw-flut@example.invalid') && !/phish\.example/.test(outbox));

  // Passwortwechsel-Bremse zählt gelungene Wechsel, nicht Versuche: Tippfehler und zu kurze neue Passwörter sperren nicht
  r = await s.req('POST', '/api/auth/register', { name: 'Tina Tipp', email: 'tipp@example.invalid', password: 'tipp-0-passwort' }, von('10.4.7.1'));
  const tpc = [];
  for (let i = 0; i < 3; i++) tpc.push((await s.req('POST', '/api/auth/password', { altesPasswort: `vertippt-${i}`, neuesPasswort: 'tipp-1-passwort' }, { 'x-auth': r.json?.token, ...von('10.4.7.1') })).status);
  for (let i = 0; i < 2; i++) tpc.push((await s.req('POST', '/api/auth/password', { altesPasswort: 'tipp-0-passwort', neuesPasswort: 'kurz' }, { 'x-auth': r.json?.token, ...von('10.4.7.1') })).status);
  tpc.push((await s.req('POST', '/api/auth/password', { altesPasswort: 'tipp-0-passwort', neuesPasswort: 'tipp-1-passwort' }, { 'x-auth': r.json?.token, ...von('10.4.7.1') })).status);
  pruefe('Passwort ändern: 3 falsche alte + 2 zu kurze neue, danach der erste echte Wechsel → 200', tpc.join() === '400,400,400,400,400,200', tpc);


  // Schlüsselflut aus einer IP verdrängt keine fremden Zähler: IP X ist nach 10 falschen Admin-Passwörtern gesperrt, IP Y meldet sich
  // 11000-mal mit immer neuer Adresse an (früher: LRU mit 5000 Schlüsseln → alle Sperren weg) — X bleibt gesperrt, Y ist nach 30 gebremst
  for (let i = 0; i < 12; i++) await s.req('GET', '/api/admin/data', null, admin(`flut-${i}`, '192.0.2.88'));
  pruefe('Flut: IP X nach 12 falschen Admin-Passwörtern gesperrt (richtiges → 429)', (await s.req('GET', '/api/admin/data', null, admin(KEY, '192.0.2.88'))).status === 429);
  const flut = {};
  for (let runde = 0; runde < 22; runde++) {
    const st = await parallel(s, 500, (i) => ({ method: 'POST', pfad: '/api/auth/login', headers: von('198.51.100.99'), body: { email: `flut-${runde}-${i}@example.invalid`, password: 'egal-egal' } }));
    for (const x of st) flut[x.st] = (flut[x.st] || 0) + 1;
  }
  pruefe('Flut: 11000 Anmeldungen mit neuer Adresse aus IP Y → höchstens 30× 401, sonst 429', (flut[401] || 0) <= 30 && (flut[429] || 0) >= 10970, flut);
  pruefe('Flut: IP X bleibt gesperrt (richtiges Admin-Passwort → 429)', (await s.req('GET', '/api/admin/data', null, admin(KEY, '192.0.2.88'))).status === 429);
  pruefe('Flut: Konto-Bremse anderer IPs bleibt (11. Fehlversuch 10.3.0.1 / ip0 → 429)', (await s.req('POST', '/api/auth/login', { email: 'ip0@example.invalid', password: 'falsch-11' }, von('10.3.0.1'))).status === 429);
  pruefe('Flut: Admin von anderer IP weiter erreichbar → 200', (await s.req('GET', '/api/admin/data', null, admin(KEY, '192.0.2.89'))).status === 200);

  // Passwort vergessen: 4. Anforderung → 200 ohne Mail; die bisherigen Links bleiben gültig
  await s.req('POST', '/api/auth/register', { name: 'Vera V', email: 'vera@example.invalid', password: 'vera-passwort' }, von('10.5.0.1'));
  const fc = [];
  for (let i = 0; i < 4; i++) fc.push((await s.req('POST', '/api/auth/forgot', { email: 'vera@example.invalid' }, von(`10.5.1.${i}`))).status);
  await sleep(200);
  pruefe('Passwort vergessen: 4. Anforderung → 200, nur 3 Mails', fc.every((c) => c === 200) && (await mails(s, KEY)).filter((m) => m.kind === 'passwort-reset' && m.to === 'vera@example.invalid').length === 3, fc);

  // Widerruf: über der Gesamtgrenze gespeichert, Shop informiert, aber keine Kundenmail
  for (let i = 0; i < 31; i++) await s.req('POST', '/api/widerruf', { name: 'Willi Widerruf', email: `w${i}@example.invalid`, nachricht: 'Test' }, von(`10.6.0.${i + 1}`));
  await sleep(300);
  const ml = await mails(s, KEY);
  const wr = (await s.req('GET', '/api/admin/widerrufe', null, A())).json?.widerrufe || [];
  pruefe('Widerruf: 31. Eingang gespeichert und gemeldet, Eingangsbestätigung entfällt', wr.length === 31 && wr.filter((w) => w.bestaetigungGebremst).length === 1
    && ml.filter((m) => m.kind === 'widerruf').length === 30 && ml.filter((m) => m.kind === 'admin-widerruf').length === 31);
  r = await s.req('POST', '/api/widerruf', { name: 'Ina IP', email: 'ip0@example.invalid', orderId: co.json?.orderId, nachricht: 'Ich widerrufe.' }, von('10.6.1.1'));
  await sleep(300);
  pruefe('Widerruf mit passender Bestellnummer und Adresse: Eingangsbestätigung trotz Gesamtbremse', r.status === 200 && (await mails(s, KEY)).some((m) => m.kind === 'widerruf' && m.to === 'ip0@example.invalid'));

  // Designs: neue Codes je IP gebremst, bekannte nicht; Abrufzähler schreibt nicht bei jedem Abruf
  let d429 = 0;
  for (let i = 0; i < 305; i++) if ((await s.req('POST', '/api/design', { config: { ...VASE, height: 100 + i * 0.2 } }, von('10.7.0.1'))).status === 429) d429++;
  r = await s.req('POST', '/api/design', { config: VASE }, von('10.7.0.1'));
  pruefe('Design-Codes: 301. neuer Code je IP und Stunde → 429, bekannter weiter 200', d429 === 5 && r.status === 200, `${d429} × 429`);

  // Kasse: 21. Kasse je IP und Stunde → 429
  const kc = [];
  for (let i = 0; i < 21; i++) kc.push((await kasse(s, '10.8.0.1')).status);
  pruefe('Kasse: 21. Kasse je IP und Stunde → 429', kc.slice(0, 20).every((c) => c === 200) && kc[20] === 429, kc.slice(-3));

  // Druckdateien: Die Kasse lädt seit 04.12.2026 nichts mehr hoch — Abschluss ohne Datei; ein Upload (Shop-Tab von vorher) wird gelesen und
  // verworfen (200, nichts gespeichert, auch nach dem Abschluss), nur mit Schlüssel, Größe weiter begrenzt
  const b = (await kasse(s, '10.9.0.1')).json;
  const OK = { 'x-order-key': b.accessKey, ...von('10.9.0.1') };
  const nurOrder = () => readdirSync(path.join(dir, 'orders', b.orderId)).filter((f) => /^modell-/.test(f));   // .tmp: Rechnung wird gerade geschrieben
  pruefe('Upload ohne Schlüssel → 404', (await s.req('PUT', `/api/order/${b.orderId}/stl/0`, stl(5), von('10.9.0.1'))).status === 404);
  pruefe('Upload (alter Shop-Tab): HTML statt STL → 200, verworfen', (await s.req('PUT', `/api/order/${b.orderId}/stl/0`, Buffer.from('<html>'.padEnd(300, 'x')), OK)).status === 200 && !nurOrder().length);
  pruefe('Upload (alter Shop-Tab): gültige STL → 200, verworfen', (await s.req('PUT', `/api/order/${b.orderId}/stl/0`, stl(5), OK)).status === 200 && !nurOrder().length, nurOrder());
  const gross = await new Promise((ok) => {   // Kopf kündigt 200 MB an, gesendet wird nur der Anfang — der Server lehnt vorher ab
    const q = http.request(`${s.base}/api/order/${b.orderId}/stl/0`, { method: 'PUT', headers: { ...OK, 'content-type': 'model/stl', 'content-length': 200_000_000 } }, (res) => { res.resume(); ok(res.statusCode); });
    q.on('error', () => ok('abgebrochen'));
    q.write(Buffer.alloc(64 * 1024));
  });
  pruefe('angekündigte Größe über der Grenze → 413', gross === 413, gross);
  r = await s.req('POST', `/api/order/${b.orderId}/complete`, {}, OK);
  pruefe('Abschluss ohne Druckdatei → 200 mit Rechnung', r.status === 200 && !!r.json?.invoiceNo);
  r = await s.req('PUT', `/api/order/${b.orderId}/stl/0`, stl(5), OK);
  pruefe('Upload nach dem Abschluss → 200, verworfen', r.status === 200 && !nurOrder().length, [r.status, r.json, nurOrder()]);
  await sleep(200);
  const om = (await mails(s, KEY)).filter((m) => m.ref === b.orderId).map((m) => m.kind).sort().join();
  pruefe('Abschluss: Bestätigung und Admin-Kopie im Mail-Protokoll', om === 'admin-neu,bestaetigung', om);

  // Upload-Bremse (4 GB je IP und Stunde): die angekündigte Größe zählt ab dem Start — 23 gleichzeitige Uploads à 180 MB → der 23. sofort 429;
  // abgebrochene geben ihren Anteil wieder frei, keine Temp-Dateien
  const zwoelf = async (ip) => {
    const items = Array.from({ length: 12 }, (_, i) => ({ product: 'vase', qty: 1, saucer: false, config: { ...VASE, height: 120 + i * 5 }, color: VASE.color, colorName: 'Elfenbein', code: null }));
    const q = await s.req('POST', '/api/quote', { items }, von(ip));
    return (await s.req('POST', '/api/checkout', { customer: KUNDE, items, payment: 'vorkasse', beschaffenheit: true, mitSchluessel: true, expectedTotal: q.json?.total }, von(ip))).json;
  };
  const kassen = [await zwoelf('10.9.1.1'), await zwoelf('10.9.1.1')];
  const offen = [], antwort = [];
  for (let j = 0; j < 23; j++) {
    const k = kassen[j < 12 ? 0 : 1];
    const q = http.request(`${s.base}/api/order/${k.orderId}/stl/${j % 12}`, { method: 'PUT', agent, headers: { ...von('10.9.1.1'), 'x-order-key': k.accessKey, 'content-type': 'model/stl', 'content-length': 84 + 50 * 3_600_000 } }, (res) => { res.resume(); antwort[j] = res.statusCode; });
    q.on('error', () => { antwort[j] ??= 'abgebrochen'; });
    q.write(stl(1).subarray(0, 84));
    offen.push(q);
    await sleep(20);
  }
  await sleep(700);
  pruefe('Upload-Bremse: 23. gleichzeitiger Upload à 180 MB → sofort 429, die anderen laufen', antwort[22] === 429 && antwort.slice(0, 22).every((x) => x === undefined), antwort);
  for (const q of offen) q.destroy();
  await sleep(500);
  pruefe('Upload-Bremse: abgebrochene Uploads geben ihren Anteil frei, keine Dateien', (await s.req('PUT', `/api/order/${kassen[0].orderId}/stl/0`, stl(5), { 'x-order-key': kassen[0].accessKey, ...von('10.9.1.1') })).status === 200
    && !kassen.some((k) => readdirSync(path.join(dir, 'orders', k.orderId)).some((f) => /\.tmp$|^modell-/.test(f))));

  // Last: 400 falsche Admin-Passwörter gleichzeitig aus 400 Netzen — scrypt belegt höchstens 2 Threads, Dateien kommen weiter schnell
  const schub = parallel(s, 400, (i) => ({ pfad: '/api/admin/data', headers: admin(`last-${i}`, `10.${100 + Math.floor(i / 200)}.${i % 200}.1`) }));
  await sleep(100);
  const t0 = Date.now();
  const app = await s.req('GET', '/js/app.js');
  const appMs = Date.now() - t0;
  const sz = zaehle((await schub).map((x) => x.st));
  pruefe('Last: /js/app.js während 400 gleichzeitiger Admin-Rateversuche schnell (< 1 s), Überzahl → 503 „sehr viel los“ (kein Fehlversuch)', app.status === 200 && appMs < 1000 && (sz[503] || 0) > 0, { appMs, ...sz });
  await s.stop();
  // Neustart: Hash bleibt (Platzhalter erkannt, keine neue Umstellung), geänderte Daten sind lesbar
  const s2 = await starte(dir);
  pruefe('Neustart: Daten lesbar, neues Admin-Passwort gilt, Platzhalter nicht umgestellt', s2.exit === null && (await s2.req('GET', '/api/admin/data', null, A('192.0.2.220'))).status === 200 && !/Klartext/.test(s2.log));
  await s2.stop();
  // Ältere Fassung (nach Rückkehr per git) setzt adminKey im Klartext → die neue übernimmt es beim nächsten Start als Passwort
  const st3 = JSON.parse(readFileSync(path.join(dir, 'data/settings.json'), 'utf8'));
  writeFileSync(path.join(dir, 'data/settings.json'), JSON.stringify({ ...st3, adminKey: 'aus-alter-fassung-1' }));
  const s3 = await starte(dir);
  pruefe('adminKey von einer älteren Fassung geändert → wird übernommen und wieder zum Platzhalter', (await s3.req('GET', '/api/admin/data', null, admin('aus-alter-fassung-1', '192.0.2.221'))).status === 200
    && (await s3.req('GET', '/api/admin/data', null, A('192.0.2.222'))).status === 401 && platzhalter(JSON.parse(readFileSync(path.join(dir, 'data/settings.json'), 'utf8'))));
  await s3.stop();

  // Gleichzeitige Anfragen mit dem richtigen Admin-Passwort teilen sich die laufende Prüfung (frische Instanz, ohne Gesamtbremse):
  // nach 9 eigenen Tippfehlern und bei aktiver Gesamtbremse ohne Tippfehler → 200 + 200 (früher 200 + 429)
  {
    const dir = ordner('admin-parallel', { 'data/settings.json': SETTINGS() });
    const s = await starte(dir);
    for (let i = 0; i < 9; i++) await s.req('GET', '/api/admin/data', null, admin(`tipp-${i}`, '192.0.2.77'));
    let par = (await parallel(s, 2, () => ({ pfad: '/api/admin/data', headers: admin('test-admin-123', '192.0.2.77') }))).map((x) => x.st);
    pruefe('Admin: nach 9 Tippfehlern zwei gleichzeitige Anfragen mit richtigem Passwort → 200 + 200', par.join() === '200,200', par);
    for (let i = 0; i < 100; i++) await s.req('GET', '/api/admin/data', null, admin('falsch', `203.0.${113 + (i % 10)}.${i + 1}`));
    par = (await parallel(s, 2, () => ({ pfad: '/api/admin/data', headers: admin('test-admin-123', '198.18.5.5') }))).map((x) => x.st);
    pruefe('Admin: Gesamtbremse aktiv, Inhaber ohne Tippfehler, zwei gleichzeitige Anfragen → 200 + 200', par.join() === '200,200', par);
    await s.stop();
  }

  // Früher veröffentlichtes Standard-Passwort nach dem Update: laut gemeldet, Admin-Hinweis bis zum Wechsel; als neues Passwort abgelehnt.
  // Auch nach einer früheren Umstellung (Hash + Platzhalter) erkennt der Start es wieder.
  {
    const dir = ordner('standard-pw', { 'data/settings.json': SETTINGS({ adminKey: 'formsam-admin' }) });
    let s = await starte(dir);
    const hinw = async (pw, ip) => ((await s.req('GET', '/api/admin/data', null, admin(pw, ip))).json?.hinweise || []).filter((h) => /Standard-Passwort/.test(h));
    pruefe('Standard-Passwort „formsam-admin“ nach dem Update: Warnung im Protokoll und Admin-Hinweis', /ACHTUNG: Das Admin-Passwort ist noch ein früher bekanntes Standard-Passwort/.test(s.log) && (await hinw('formsam-admin', '192.0.2.30')).length === 1, s.log.slice(-300));
    await s.stop();
    s = await starte(dir);
    pruefe('Standard-Passwort: nach dem Neustart (schon als Hash) weiter erkannt', (await hinw('formsam-admin', '192.0.2.31')).length === 1);
    const neu = await s.req('POST', '/api/admin/settings', { adminKey: 'ovju-admin' }, admin('formsam-admin', '192.0.2.32'));
    const neu2 = await s.req('POST', '/api/admin/settings', { adminKey: 'eigenes-passwort-1' }, admin('formsam-admin', '192.0.2.33'));
    pruefe('Standard-Passwort als neues abgelehnt (400), eigenes angenommen → Hinweis weg', neu.status === 400 && neu2.status === 200 && (await hinw('eigenes-passwort-1', '192.0.2.34')).length === 0, [neu.status, neu2.status]);
    await s.stop();
  }

  // Grenzen, die wenige Adressen nicht für alle ausschöpfen dürfen (frische Instanz)
  {
    const dir = ordner('grenzen', { 'data/settings.json': SETTINGS() });
    const s = await starte(dir);
    // Passwortprüfungen fair verteilt: 4 Adressen × 30 gleichzeitige RICHTIGE Anmeldungen; derweil meldet sich eine Kundin von einer
    // anderen Adresse an und der Admin mit (noch nicht gemerktem) Passwort — beide kommen durch (früher 503 bzw. 429)
    for (let i = 0; i < 3; i++) await s.req('POST', '/api/auth/register', { name: 'Lisa Last', email: `last${i}@example.invalid`, password: 'last-passwort' }, von(`10.20.0.${i + 1}`));
    await s.req('POST', '/api/auth/register', { name: 'Kim Kundin', email: 'kim@example.invalid', password: 'kim-passwort' }, von('10.20.1.1'));
    const angriff = parallel(s, 120, (i) => ({ method: 'POST', pfad: '/api/auth/login', headers: von(`10.21.0.${(i % 4) + 1}`), body: { email: `last${i % 3}@example.invalid`, password: 'last-passwort' } }));
    await sleep(60);
    const [kim, adm] = await Promise.all([
      s.req('POST', '/api/auth/login', { email: 'kim@example.invalid', password: 'kim-passwort' }, von('10.20.1.1')),
      s.req('GET', '/api/admin/data', null, admin('test-admin-123', '192.0.2.40')),
    ]);
    const az = zaehle((await angriff).map((x) => x.st));
    pruefe('scrypt fair: 4 Adressen × 30 gleichzeitige richtige Anmeldungen — Kundin von anderer Adresse 200, Admin 200', kim.status === 200 && adm.status === 200, { kim: kim.status, admin: adm.status, angriff: az });
    pruefe('scrypt fair: die Anmeldungen der 4 Adressen warten beim eigenen Anschluss statt die Warteschlange zu füllen (kein 503)', !az[503] && az[200] === 120, az);
    await parallel(s, 120, (i) => ({ method: 'POST', pfad: '/api/auth/login', headers: von(`10.21.0.${(i % 4) + 1}`), body: { email: `last${i % 3}@example.invalid`, password: 'last-passwort' } }));
    const dritte = await s.req('POST', '/api/auth/login', { email: 'last0@example.invalid', password: 'last-passwort' }, von('10.21.0.1'));
    pruefe('Anmeldung: nach 60 gelungenen je Adresse in 15 Minuten → 429 „Sehr viele Anmeldungen“', dritte.status === 429 && /Sehr viele Anmeldungen/.test(dritte.json?.error || ''), dritte.json);

    // Registrierung: Die Grenze insgesamt (30/Stunde) deckelt nur Willkommensmails — darüber entsteht das Konto trotzdem
    const reg = [];
    for (let i = 0; i < 35; i++) reg.push((await s.req('POST', '/api/auth/register', { name: 'Gina Grenze', email: `grenze${i}@example.invalid`, password: 'grenze-passwort' }, von(`10.22.${Math.floor(i / 5)}.1`))).json);
    await sleep(300);
    const willkommen = (await mails(s, 'test-admin-123')).filter((m) => m.kind === 'willkommen').length;
    pruefe('Registrierung über der Grenze insgesamt: alle Konten angelegt, 30 Willkommensmails (4 vorher + 26), danach ohneMail', reg.every((x) => x?.ok) && willkommen === 30 && reg.filter((x) => x.ohneMail).length === 9 && reg.slice(0, 26).every((x) => !x.ohneMail), { willkommen, ohne: reg.filter((x) => x?.ohneMail).length });
    const spaet = reg.at(-1);
    const vr = await s.req('POST', '/api/auth/verify-resend', {}, { 'x-auth': spaet?.token, ...von('10.22.6.1') });
    await sleep(300);
    pruefe('Registrierung ohne Willkommensmail: Bestätigungslink lässt sich im Konto anfordern', vr.status === 200 && (await mails(s, 'test-admin-123')).some((m) => m.kind === 'email-bestaetigung' && m.to === 'grenze34@example.invalid'), vr.json);
    // „Link erneut senden“: Gesamtgrenze 30 je Stunde — über viele Konten und Adressen wächst die Mailmenge nicht mit (1 eben + 29)
    const vrs = [];
    for (let i = 0; i < 34; i++) vrs.push((await s.req('POST', '/api/auth/verify-resend', {}, { 'x-auth': reg[i]?.token, ...von(`10.23.${i}.1`) })).status);
    await sleep(300);
    const bestaetigt = (await mails(s, 'test-admin-123')).filter((m) => m.kind === 'email-bestaetigung').length;
    pruefe('„Link erneut senden“: höchstens 30 insgesamt je Stunde, darüber 429 (aus wechselnden Adressen)', vrs.slice(0, 29).every((c) => c === 200) && vrs.slice(29).every((c) => c === 429) && bestaetigt === 30, { vrs: zaehle(vrs), bestaetigt });
    const meld = await s.req('POST', '/api/auth/register', { name: 'Gina Grenze', email: 'grenze0@example.invalid', password: 'grenze-passwort' }, von('10.22.9.1'));
    pruefe('Registrierung: bestehende Adresse weiter 400 (keine irreführende „dein Anschluss“-Meldung)', meld.status === 400, meld.json);

    // Voller Bremsen-Speicher (20 000 Zähler je Art) sperrt keine neuen Adressen: 20 050 Adressen fordern je einmal „Passwort vergessen“
    // an; danach bekommt eine neue Adresse für ein echtes Konto ihre Mail, eine vorher gesperrte Adresse bleibt gesperrt
    for (let i = 0; i < 10; i++) await s.req('POST', '/api/auth/forgot', { email: `niemand${i}@example.invalid` }, von('192.0.2.77'));
    for (let runde = 0; runde < 41; runde++) {
      await parallel(s, 500, (i) => { const n = runde * 500 + i; return { method: 'POST', pfad: '/api/auth/forgot', headers: von(`100.${64 + (n >> 16)}.${(n >> 8) & 255}.${n & 255}`), body: { email: 'flut@example.invalid' } }; });
    }
    await s.req('POST', '/api/auth/forgot', { email: 'kim@example.invalid' }, von('192.0.2.77'));
    await s.req('POST', '/api/auth/forgot', { email: 'last1@example.invalid' }, von('198.51.100.201'));
    await sleep(400);
    const resets = (await mails(s, 'test-admin-123')).filter((m) => m.kind === 'passwort-reset').map((m) => m.to);
    pruefe('Bremsen-Speicher voll (20 500 Adressen): neue Adresse bekommt die Reset-Mail, gesperrte Adresse bleibt gesperrt', resets.includes('last1@example.invalid') && !resets.includes('kim@example.invalid') && !/Speicher voll/.test(s.log), { resets, log: s.log.match(/.*Speicher voll.*/)?.[0] });
    await s.stop();
  }
} catch (err) {
  fehler++;
  console.error('❌ Abbruch:', err);
}
if (!process.env.TEST_BEHALTEN) rmSync(BASE, { recursive: true, force: true });
console.log(fehler ? `\n${fehler} Abweichung(en)` : '\nAlles in Ordnung.');
process.exit(fehler ? 1 : 0);
