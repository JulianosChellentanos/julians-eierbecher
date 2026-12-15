#!/usr/bin/env node
// formsam — Lampenschirme: alle Bilder des Moduls aus der echten 3D-Bühne rendern (public/lampen/js/lampen-3d.js, per Chrome).
//
//   PATH=/opt/node-v24.23.0-linux-x64/bin:$PATH bash tmp-tests/review/chrome-run.sh lampen-bilder tools/lampen-bilder.mjs [was …] [Schalter]
//
//   was:      alle (Vorgabe) | ideen | titel | teaser | <Kennung einer Idee> …   (mehrere möglich, z. B. „titel teaser“ oder „faltenkegel“)
//             probe <datei.mjs>   eigene Aufnahmen zum Ausprobieren (Liste wie TITELBILD unten, dazu name/b/h) → tmp-tests/lampen/bilder/probe/
//   Schalter: --aufraeumen        Ideen-Bilder wegräumen, deren Kennung es in INSPIRATIONEN nicht mehr gibt (nur das Muster
//                                 <Kennung>-[an-]600|1200.webp; Titel- und Teaserbilder bleiben immer), und sie nennen. Gelöscht
//                                 wird nichts: Die Bilder wandern nach tmp-tests/lampen/bilder/papierkorb/<Zeitpunkt>/ (sie sind
//                                 nicht im Git). Ist die Ideenliste leer, wird gar nicht aufgeräumt.
//             --neue              nur rendern, was fehlt oder sich geändert hat (Stand: tmp-tests/lampen/bilder/stand.json)
//             --qualitaet=vorschau|druck   Feinheit des Netzes (Vorgabe: NETZ unten)
//             --farben=<datei.json>   Farben aus dieser Liste statt aus data/settings.json (wie /api/colors: [{ id, name, hex, finish }]).
//                                 Für die Bilder, die live gehen, die Farben des Produktivservers nehmen — Töne unterscheiden sich
//                                 je Server (Test: Elfenbein #efe9dc, Graphit #3a3b3c; Prod: #ffffff, #2e2e2e), und jede Karte soll
//                                 genau den Schirm zeigen, den der Konfigurator dort lädt. Stand Dezember 2026:
//                                 --farben=tmp-tests/lampen/live/prod-colors.json
//
// Was entsteht (public/lampen/img/):
//   <Kennung>-600.webp, -1200.webp          je Idee aus INSPIRATIONEN (zur Laufzeit gelesen): hängend, Licht AUS — hell wie ein Produktfoto
//   <Kennung>-an-600.webp, -an-1200.webp    dasselbe Bild (gleicher Blick, gleicher Ausschnitt), Licht AN — die Karte blendet darauf über
//   hero-1600.webp (1600 × 1200), hero-800.webp          Titelbild der Seite /lampen (TITELBILD)
//   teaser-<1|2|3>-800.webp (800 × 1000), -400.webp      drei Bilder für den Teaser der Startseite (TEASER)
// Dazu eine Übersicht (Datei, Maße, KB) und Kontaktbögen als PNG unter tmp-tests/lampen/bilder/ — ansehen!
//
// Ablauf: eigene Shop-Instanz (freier Port, DATA_DIR/ORDERS_DIR unter tmp-tests/lampen/bilder/instanz, PayPal ersetzt, nur die Farben
// aus data/settings.json übernommen), eine leere Seite derselben Herkunft, darin Geometrie und Bühne. Je Aufnahme: Netz bauen, Bühne
// einstellen, foto() in doppelter Größe als PNG, im Browser zuschneiden, in Halbschritten verkleinern und als WebP kodieren — die
// Qualität sinkt in kleinen Schritten, bis das Größenziel hält (nie unter WEBP.min; hält es dann nicht, steht es in der Übersicht).
// Ein einzelner Fehlschlag bricht nichts ab: Fehler werden gesammelt und am Ende gemeldet (Exit-Code 1). Chrome läuft hier als
// SwiftShader und chrome-run.sh erlaubt 12 Minuten — wird die Zeit knapp, hört das Werkzeug sauber auf, nennt den Rest (Exit-Code 2)
// und macht mit „--neue“ dort weiter.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync, unlinkSync, renameSync, copyFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------------------------------------------------------------
// AUSWAHL — hier ändern, dann „… lampen-bilder.mjs titel“ bzw. „teaser“ laufen lassen.
//   kode     Kurzcode des Schirms, wie er in der Adresse steht (/lampen?s=<kode>) — unabhängig von den Kennungen der Ideen
//   modus    'haengend' | 'stehend'            licht    true = an, false = aus
//   ansicht  'standard' | 'vorn' | 'innen' oder frei { seite, hoch, zoom }: Grad um die Hochachse (0 = frontal), Grad über der
//            Waagrechten (hängend negativ = von unten), zoom > 1 = weiter weg (0,55 … 1,45)
//   ausschnitt { zoom, x, y }: Das Bild zeigt 1/zoom der Aufnahme; x/y von −1 … 1 schieben den SCHIRM nach rechts/unten
//            (0 = mittig). Für „kleiner im Bild und aus der Mitte“: ansicht.zoom und ausschnitt.zoom gleich groß wählen.
// ---------------------------------------------------------------------------------------------------------------------------------
// Titelbild: Lichtstreifen in Kupfer als Tischleuchte, Licht an — die schrägen Schlitze werfen Streifen an die Wand und einen
// Strahlenkranz auf den Tisch; der Schirm sitzt rechts der Mitte (gewählt aus 11 Kandidaten und 4 Ausschnitten, darunter Netzkuppel
// und Lichtstreifen hängend, Honigwabe, Zellenlaterne, Korbtrommel stehend: tmp-tests/lampen/bilder/schluss/proben/s1.mjs, s2.mjs).
const TITELBILD = { kode: 'tulpe.200x200.schlitze.a28.d15.q2.kupfer', modus: 'stehend', licht: true,
  ansicht: { seite: 20, hoch: 9, zoom: 1.35 }, ausschnitt: { zoom: 1.2, x: 0.6, y: -0.3 } };

// Teaser der Startseite: je ein Schirm aus den drei Familien — gefaltet (Faltenkegel), Relief (Honigwabe), durchbrochen (Netzkuppel) —
// im selben Blick; nur der mittlere leuchtet. WICHTIG: Jedes Bild verlinkt in public/index.html (#ss-lampen) genau seinen Schirm,
// so wie er hier abgebildet ist — href="/lampen?s=<kode>", bei modus 'stehend' mit „&m=stehend“, bei licht: true mit „&l=an“ (im HTML
// „&amp;“) — und beschreibt ihn im Alternativtext. Wer hier etwas ändert, ändert dort die drei Links und Texte mit;
// tools/test-lampen.mjs liest diese Liste aus der Quelle und vergleicht (Zeilenform „{ kode: '…', modus: '…', licht: true|false, …“).
const TEASER_BLICK = { seite: 20, hoch: -8 };
const TEASER = [
  { kode: 'kegel.220x160.plissee.a48.t4.d0.salbei', modus: 'haengend', licht: false, ansicht: { ...TEASER_BLICK, zoom: 1.15 } },
  { kode: 'tropfen.180x220.waben.a16.t1k3.senf', modus: 'haengend', licht: true, ansicht: { ...TEASER_BLICK, zoom: 1.12 } },
  { kode: 'kuppel.240x170.netz.a20.q3.graphit', modus: 'haengend', licht: false, ansicht: { ...TEASER_BLICK, zoom: 1.2 } },
];

// Ideen-Karten: quadratisch (.ls-idee-bild in public/lampen/lampen.css), hängend, Licht aus + Licht an in genau derselben Einstellung
const IDEEN = { modus: 'haengend', ansicht: 'standard', ausschnitt: { zoom: 1, x: 0, y: 0 } };
// Eigene Ansicht einzelner Ideen (Kennung → was von IDEEN abweicht), eine Zeile je Idee — nur wo die gemeinsame Einstellung nicht trägt:
const IDEEN_EIGEN = {
  korbtrommel: { ansicht: { seite: 22, hoch: -9, zoom: 1.22 }, ausschnitt: { zoom: 1.22, x: 0, y: -1 } },    // oben offen: der Lichtfleck über dem Schirm war angeschnitten → Schirm nach oben, dafür der Lichtbogen darunter
  sanduhr: { ansicht: { seite: 22, hoch: -18, zoom: 1.15 }, ausschnitt: { zoom: 1.15, x: 0, y: -1 } },       // von tiefer: mit Licht sieht man in den hellen Schirm; ohne Lichtfleck am oberen Rand
  wellenglocke: { ansicht: { seite: 22, hoch: -16, zoom: 1 } },                                              // von tiefer: Blick in die Glocke, kein angeschnittener Lichtsaum am unteren Rand
};

const NETZ = 'druck';                 // Feinheit des Netzes für die Bilder ('vorschau' rechnet schneller, zeigt aber gröbere Falten)
const WEBP = { start: 0.93, schritt: 0.03, min: 0.72, korn: 2 };   // Qualität: von start abwärts, bis das Ziel hält; korn = feines Rauschen (± Stufen) gegen Flecken in glatten Verläufen
const ZIEL_KB = { idee600: 45, idee1200: 140, hero1600: 220, hero800: 80, teaser800: 110, teaser400: 40 };
const ZEIT_GRENZE_MS = 10.3 * 60 * 1000;   // chrome-run.sh bricht nach 12 Minuten hart ab — vorher sauber aufhören
// ---------------------------------------------------------------------------------------------------------------------------------

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ZIEL = path.join(ROOT, 'public/lampen/img');
const HIER = path.join(ROOT, 'tmp-tests/lampen/bilder'), INST = path.join(HIER, 'instanz'), PROBE = path.join(HIER, 'probe');
const DATA = path.join(INST, 'data'), ORDERS = path.join(INST, 'orders');
const PP_LOG = path.join(INST, 'paypal-aufrufe.log'), STUB = path.join(INST, 'paypal-attrappe.mjs'), STAND = path.join(HIER, 'stand.json');
const PROFIL = path.join(ROOT, 'tmp-tests/review/lampen-bilder/chrome-profile');
const CHROME = process.env.CHROME || '/root/.cache/puppeteer/chrome/linux-148.0.7778.97/chrome-linux64/chrome';
const PUPPETEER = process.env.PUPPETEER || '/root/hws-rechnungen/node_modules/puppeteer/lib/esm/puppeteer/puppeteer.js';
const GEOMETRIE = path.join(ROOT, 'public/lampen/js/lampen-geometrie.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const beginn = Date.now();
const fehler = [], hinweise = [];

/* ---------- Aufruf ---------- */
const args = process.argv.slice(2), schalter = new Set(args.filter((a) => a.startsWith('--'))), worte = args.filter((a) => !a.startsWith('--'));
const aufraeumen = schalter.has('--aufraeumen'), nurNeue = schalter.has('--neue');
const qualitaetNetz = [...schalter].find((s) => s.startsWith('--qualitaet='))?.slice(12) || NETZ;
for (const s of schalter) if (!/^--(aufraeumen|neue|qualitaet=(vorschau|druck)|farben=.+)$/.test(s)) { console.error(`Unbekannter Schalter: ${s}`); process.exit(1); }
const farbenDatei = [...schalter].find((s) => s.startsWith('--farben='))?.slice(9) || null;
const probeDatei = worte[0] === 'probe' ? worte[1] : null;
if (worte[0] === 'probe' && !probeDatei) { console.error('probe braucht eine Datei: probe <datei.mjs>'); process.exit(1); }

/* ---------- Geometrie-Modul (Listen zur Laufzeit; es wird nebenher noch daran gearbeitet → bei einem Fehler warten und noch einmal) ---------- */
async function ladeGeometrie() {
  let letzter = null;
  for (let versuch = 0; versuch < 4; versuch++) {
    if (versuch) { console.log(`  Geometrie-Modul ließ sich nicht laden (${String(letzter?.message || letzter).slice(0, 160)}) — neuer Versuch in 45 s`); await sleep(45000); }
    try {
      const G = await import(pathToFileURL(GEOMETRIE).href + '?t=' + Date.now());
      for (const n of ['INSPIRATIONEN', 'kodiere', 'dekodiere', 'baueSchirm']) if (!G[n]) throw new Error(`Export ${n} fehlt`);
      return G;
    } catch (e) { letzter = e; }
  }
  throw new Error('Geometrie-Modul nicht ladbar: ' + String(letzter?.message || letzter));
}

/* ---------- eigene Shop-Instanz ---------- */
const ATTRAPPE = `import { appendFileSync } from 'node:fs';
const echt = globalThis.fetch, LOG = process.env.PP_LOG;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!/^https:\\/\\/[^/]*paypal\\.com\\//.test(u)) return echt(url, opts);
  appendFileSync(LOG, (opts.method || 'GET') + ' ' + u.replace(/^https:\\/\\/[^/]+/, '') + '\\n');
  return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
};
`;
let child = null, port = 0, serverLog = '';
function lausche(srv) { return new Promise((r, j) => { srv.once('error', j); srv.listen(0, '127.0.0.1', () => r(srv.address().port)); }); }
async function starteInstanz() {
  rmSync(INST, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  writeFileSync(STUB, ATTRAPPE); writeFileSync(PP_LOG, '');
  const s = net.createServer(); port = await lausche(s); await new Promise((r) => s.close(r));
  // Farben wie im Shop dieses Rechners (Admin kann Töne ändern) — sonst gelten die Vorgaben des Servers; nichts anderes wird übernommen
  const einst = { adminKey: 'lampen-bilder-werkzeug', wartung: { aktiv: false }, mail: { enabled: false } };
  if (farbenDatei) {   // --farben=<datei>: genau diese Farben (alle aktiv) — z. B. die des Produktivservers
    const liste = JSON.parse(readFileSync(path.resolve(ROOT, farbenDatei), 'utf8'));
    if (!Array.isArray(liste) || !liste.length) throw new Error(`--farben: ${farbenDatei} enthält keine Farbliste`);
    einst.colors = liste.map((c) => ({ ...c, active: true, note: c.note || '' })); einst.colorsV2 = true;
  } else try { const echt = JSON.parse(readFileSync(path.join(ROOT, 'data/settings.json'), 'utf8')); if (Array.isArray(echt.colors) && echt.colors.length) { einst.colors = echt.colors; if ('colorsV2' in echt) einst.colorsV2 = echt.colorsV2; } } catch { /* Vorgaben */ }
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(einst, null, 2));
  child = spawn(process.execPath, ['--import', STUB, path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, PP_LOG } });
  child.stdout.on('data', (d) => { serverLog += d; }); child.stderr.on('data', (d) => { serverLog += d; });
  for (let i = 0; i < 200; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/lampen/js/lampen-3d.js`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(150);
  }
  throw new Error('Shop-Instanz startet nicht: ' + serverLog.slice(-600));
}
async function stoppeInstanz() { if (child) { const c = child; child = null; c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); } }

/* ---------- im Browser: eine Aufnahme (läuft per page.evaluate in der leeren Seite der eigenen Instanz) ---------- */
const SEITE = `<!doctype html><html lang="de"><meta charset="utf-8"><title>Lampen-Bilder</title>
<script type="importmap">{ "imports": { "three": "/vendor/three.module.js" } }</script>
<style>html,body{margin:0;background:#f6f3ee}#b{position:fixed;left:0;top:0;width:320px;height:320px;overflow:hidden}</style>
<div id="b"></div>`;

async function aufnahmeImBrowser(a) {
  const w = window, zeiten = {}, warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const lade = async (name, adresse) => {
    if (w[name]) return w[name];
    try { return (w[name] = await import(adresse)); } catch (e) { await warte(45000); return (w[name] = await import(adresse + '?t=' + Date.now())); }   // wird gerade geschrieben? einmal warten
  };
  const G = await lade('__G', '/lampen/js/lampen-geometrie.js'), B = await lade('__B', '/lampen/js/lampen-3d.js');
  if (!w.__buehne) {
    const t = performance.now();
    w.__buehne = await B.erzeugeBuehne(document.getElementById('b'), { unten: 0 }); await w.__buehne.bereit;
    zeiten.buehne = Math.round(performance.now() - t);
  }
  const b = w.__buehne;
  const cfg = G.dekodiere(a.kode);
  if (!cfg) throw new Error('Kurzcode ungültig: ' + a.kode);
  const kodeIst = G.kodiere(cfg), schluessel = kodeIst + '|' + a.qualitaet;
  let t = performance.now();
  if (w.__netz?.schluessel !== schluessel) { w.__netz = { schluessel, netz: G.baueSchirm(cfg, { qualitaet: a.qualitaet }) }; zeiten.netz = Math.round(performance.now() - t); }
  const netz = w.__netz.netz;
  b.modus(a.modus); b.licht(!!a.licht); b.zeige(netz, { hex: a.hex, finish: a.finish });
  t = performance.now(); await b.ruhe(); zeiten.ruhe = Math.round(performance.now() - t);

  // Aufnahme in doppelter Größe (ruhige Kanten), so groß, dass der Ausschnitt noch doppelt so viele Bildpunkte hat wie das größte Ziel
  const gross = a.ziele.reduce((m, z) => (z.b > m.b ? z : m), a.ziele[0]);
  const zoom = Math.max(1, Number(a.ausschnitt?.zoom) || 1), vx = Math.max(-1, Math.min(1, Number(a.ausschnitt?.x) || 0)), vy = Math.max(-1, Math.min(1, Number(a.ausschnitt?.y) || 0));
  const fach = Math.min(2, 4096 / (gross.b * zoom), 4096 / (gross.h * zoom));
  const cb = Math.round(gross.b * fach), ch = Math.round(gross.h * fach), mb = Math.round(cb * zoom), mh = Math.round(ch * zoom);
  t = performance.now();
  const blob = await b.foto({ breite: mb, hoehe: mh, ansicht: a.ansicht, typ: 'image/png' });
  zeiten.foto = Math.round(performance.now() - t);
  const bild = await createImageBitmap(blob);
  if (bild.width !== mb || bild.height !== mh) throw new Error(`Aufnahme hat ${bild.width} × ${bild.height} statt ${mb} × ${mh}`);
  const flaeche = (bb, hh) => { const c = document.createElement('canvas'); c.width = bb; c.height = hh; const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; return [c, x]; };
  const [roh, rx] = flaeche(cb, ch);
  rx.drawImage(bild, Math.round((mb - cb) / 2 * (1 - vx)), Math.round((mh - ch) / 2 * (1 - vy)), cb, ch, 0, 0, cb, ch); bild.close();
  // in Halbschritten verkleinern (ein großer Sprung würde flimmernde Falten ergeben)
  const verkleinere = (quelle, bb, hh) => {
    let q = quelle;
    while (q.width >= bb * 2.5) { const [c, x] = flaeche(Math.round(q.width / 2), Math.round(q.height / 2)); x.drawImage(q, 0, 0, c.width, c.height); q = c; }
    const [c, x] = flaeche(bb, hh); x.drawImage(q, 0, 0, bb, hh); return c;
  };
  const alsBlob = (c, typ, q) => new Promise((r) => c.toBlob(r, typ, q));
  const b64 = async (bl) => { const buf = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192)); return btoa(s); };
  const aus = [];
  t = performance.now();
  for (const z of a.ziele) {
    const c = verkleinere(roh, z.b, z.h);
    if (a.webp.korn > 0) {               // feines Korn (± korn Stufen, alle drei Kanäle gleich): WebP macht aus glatten Wandverläufen sonst Flecken
      const x = c.getContext('2d'), d = x.getImageData(0, 0, z.b, z.h), p = d.data; let s = (z.b * 73856093) ^ (z.h * 19349663);
      const zufall = () => { s = (s + 0x6d2b79f5) | 0; let u = Math.imul(s ^ (s >>> 15), 1 | s); u = (u + Math.imul(u ^ (u >>> 7), 61 | u)) ^ u; return ((u ^ (u >>> 14)) >>> 0) / 4294967296; };
      for (let i = 0; i < p.length; i += 4) { const k = (zufall() + zufall() - 1) * a.webp.korn; p[i] += k; p[i + 1] += k; p[i + 2] += k; }   // Uint8ClampedArray rundet und klemmt
      x.putImageData(d, 0, 0);
    }
    let q = a.webp.start, bl = null;
    for (;;) {
      bl = await alsBlob(c, 'image/webp', q);
      if (!bl || bl.type !== 'image/webp') throw new Error('Der Browser liefert kein WebP');
      if (!z.kb || bl.size <= z.kb * 1024 || q - a.webp.schritt < a.webp.min - 1e-9) break;
      q = Math.round((q - a.webp.schritt) * 1000) / 1000;
    }
    aus.push({ q, bytes: bl.size, b64: await b64(bl) });
  }
  zeiten.webp = Math.round(performance.now() - t);
  return { ziele: aus, zeiten, kodeIst, dreiecke: netz.info?.dreiecke ?? netz.idx.length / 3, aufnahme: `${mb} × ${mh}` };
}

/* ---------- im Browser: Kontaktbogen (lädt die geschriebenen Dateien wieder — prüft so zugleich, dass sie sich öffnen lassen) ---------- */
async function bogenImBrowser({ titel, kacheln, spalten, kb, kh }) {
  const rand = 14, text = 34, kopf = 44, zeilen = Math.ceil(kacheln.length / spalten);
  const c = document.createElement('canvas'); c.width = rand + spalten * (kb + rand); c.height = kopf + zeilen * (kh + text + rand) + rand;
  const x = c.getContext('2d'); x.fillStyle = '#c9c9c9'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#111'; x.font = '600 18px sans-serif'; x.textBaseline = 'middle'; x.fillText(titel, rand, kopf / 2 + 2);
  x.imageSmoothingQuality = 'high';
  const masse = [];
  for (let i = 0; i < kacheln.length; i++) {
    const k = kacheln[i], x0 = rand + (i % spalten) * (kb + rand), y0 = kopf + Math.floor(i / spalten) * (kh + text + rand);
    x.fillStyle = '#b4b4b4'; x.fillRect(x0, y0, kb, kh);
    let m = null;
    try {
      const img = new Image(); img.src = k.url; await img.decode();
      m = { b: img.naturalWidth, h: img.naturalHeight };
      const f = Math.min(kb / m.b, kh / m.h), bb = Math.round(m.b * f), hh = Math.round(m.h * f);
      x.drawImage(img, x0 + Math.round((kb - bb) / 2), y0 + Math.round((kh - hh) / 2), bb, hh);
    } catch { x.fillStyle = '#a00'; x.font = '14px sans-serif'; x.fillText('nicht lesbar', x0 + 10, y0 + 20); }
    masse.push(m);
    x.fillStyle = '#111'; x.font = '13px sans-serif'; x.fillText(k.text + (m ? ` · ${m.b} × ${m.h}` : ''), x0 + 2, y0 + kh + text / 2, kb - 4);
  }
  const bl = await new Promise((r) => c.toBlob(r, 'image/png'));
  const buf = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
  return { b64: btoa(s), masse };
}

/* ---------- Aufnahmen planen ---------- */
const IDEE_KENNUNG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const hash = (x) => createHash('sha1').update(typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)).digest('hex').slice(0, 16);
function plane(G, farben) {
  const liste = [], farbeVon = (kode, wo) => {
    const cfg = G.dekodiere(kode); if (!cfg) return null;
    const f = farben.find((c) => c.id === cfg.farbe) || farben[0];
    if (f && f.id !== cfg.farbe) hinweise.push(`${wo}: Farbe „${cfg.farbe}“ gibt es im Shop nicht — genommen wurde „${f.id}“`);
    return f || { hex: '#efe9dc', finish: 'matt' };
  };
  const dazu = (gruppe, name, e, ziele) => {
    const f = farbeVon(e.kode, name);
    if (!f) { fehler.push(`${name}: Kurzcode „${e.kode}“ lässt sich nicht lesen`); return; }
    const ist = G.kodiere(G.dekodiere(e.kode));
    if (ist !== e.kode) hinweise.push(`${name}: Kurzcode „${e.kode}“ wird als „${ist}“ gelesen`);
    liste.push({ gruppe, name, kode: e.kode, modus: e.modus === 'stehend' ? 'stehend' : 'haengend', licht: e.licht === true, ansicht: e.ansicht ?? 'standard',
      ausschnitt: e.ausschnitt ?? { zoom: 1, x: 0, y: 0 }, qualitaet: e.qualitaet || qualitaetNetz, hex: f.hex, finish: f.finish || 'matt', webp: WEBP, ziele });
  };
  const genannt = (Array.isArray(G.INSPIRATIONEN) ? G.INSPIRATIONEN : []).filter((i) => i && i.id != null);
  const ideen = genannt.filter((i) => i.cfg);
  const kennungen = ideen.map((i) => String(i.id));
  // Eine Idee ohne cfg wird nicht still übergangen: Sie steht als Fehler in der Übersicht, und ihre Bilder gelten nicht als verwaist
  for (const i of genannt) if (!i.cfg) fehler.push(`Idee „${i.id}“: ohne cfg – kein Bild gerendert, vorhandene Bilder bleiben liegen`);
  let wahl = worte.length ? worte : ['alle'];
  if (probeDatei) wahl = [];
  for (const wort of wahl) if (!['alle', 'ideen', 'titel', 'teaser'].includes(wort) && !kennungen.includes(wort)) fehler.push(`„${wort}“: weder alle/ideen/titel/teaser noch die Kennung einer Idee (${kennungen.join(', ') || 'keine'})`);
  const will = (w) => wahl.includes('alle') || wahl.includes(w);
  for (const i of ideen) {
    const id = String(i.id);
    if (!(will('ideen') || wahl.includes(id))) continue;
    if (!IDEE_KENNUNG.test(id)) { fehler.push(`Idee „${id}“: Kennung passt nicht ins Dateimuster (a–z, 0–9, -)`); continue; }
    if (id.endsWith('-an') && kennungen.includes(id.slice(0, -3))) { fehler.push(`Idee „${id}“: Ihre Bilder hießen wie die „Licht an“-Bilder der Idee „${id.slice(0, -3)}“ — bitte anders nennen`); continue; }
    let kode; try { kode = G.kodiere(G.normalisiere(i.cfg)); } catch (e) { fehler.push(`Idee ${id}: ${e.message}`); continue; }
    for (const licht of [false, true]) {
      dazu('ideen', `${id} (${licht ? 'an' : 'aus'})`, { ...IDEEN, ...IDEEN_EIGEN[id], kode, licht }, [1200, 600].map((n) => ({ datei: path.join(ZIEL, `${id}${licht ? '-an' : ''}-${n}.webp`), b: n, h: n, kb: ZIEL_KB['idee' + n] })));
    }
  }
  if (will('titel')) dazu('titel', 'Titelbild', TITELBILD, [{ datei: path.join(ZIEL, 'hero-1600.webp'), b: 1600, h: 1200, kb: ZIEL_KB.hero1600 }, { datei: path.join(ZIEL, 'hero-800.webp'), b: 800, h: 600, kb: ZIEL_KB.hero800 }]);
  if (will('teaser')) TEASER.forEach((t, n) => dazu('teaser', `Teaser ${n + 1}`, t, [{ datei: path.join(ZIEL, `teaser-${n + 1}-800.webp`), b: 800, h: 1000, kb: ZIEL_KB.teaser800 }, { datei: path.join(ZIEL, `teaser-${n + 1}-400.webp`), b: 400, h: 500, kb: ZIEL_KB.teaser400 }]));
  return { liste, kennungen, bekannt: genannt.map((i) => String(i.id)) };
}
async function planeProbe(G, farben) {
  const eintraege = (await import(pathToFileURL(path.resolve(probeDatei)).href)).default, liste = [];
  mkdirSync(PROBE, { recursive: true });
  for (const e of eintraege) {
    const cfg = G.dekodiere(e.kode); if (!cfg) { fehler.push(`Probe ${e.name}: Kurzcode „${e.kode}“ lässt sich nicht lesen`); continue; }
    const f = farben.find((c) => c.id === cfg.farbe) || farben[0] || { hex: '#efe9dc', finish: 'matt' };
    liste.push({ gruppe: 'probe', name: e.name, kode: e.kode, modus: e.modus === 'stehend' ? 'stehend' : 'haengend', licht: e.licht === true, ansicht: e.ansicht ?? 'standard',
      ausschnitt: e.ausschnitt ?? { zoom: 1, x: 0, y: 0 }, qualitaet: e.qualitaet || qualitaetNetz, hex: f.hex, finish: f.finish || 'matt', webp: e.webp || WEBP,
      ziele: [{ datei: path.join(PROBE, `${String(e.name).replace(/[^a-z0-9-]/gi, '_')}.webp`), b: e.b || 800, h: e.h || 800, kb: e.kb || 0 }] });
  }
  return liste;
}

/* ---------- Aufräumen: Ideen-Bilder ohne Idee ---------- */
function verwaiste(kennungen) {
  if (!existsSync(ZIEL)) return [];
  const da = new Set(kennungen);
  return readdirSync(ZIEL).filter((n) => {
    const m = /^([a-z0-9][a-z0-9-]{0,39})-(600|1200)\.webp$/.exec(n); if (!m) return false;       // hero-1600, hero-800, teaser-*-800/-400 passen nie
    const kennung = m[1];                                                                           // „x-an-600“ gehört zu x (Licht an) oder zur Idee „x-an“
    return !(da.has(kennung) || (kennung.endsWith('-an') && da.has(kennung.slice(0, -3))));
  }).sort();
}
// Weggeräumt wird in einen Papierkorb neben den Arbeitsdateien – die Bilder sind nicht im Git und kosten sonst einen neuen Lauf.
function inPapierkorb(namen, zeit = new Date()) {
  if (!namen.length) return null;
  const korb = path.join(HIER, 'papierkorb', zeit.toISOString().replace(/[:.]/g, '-'));
  mkdirSync(korb, { recursive: true });
  for (const n of namen) {
    const von = path.join(ZIEL, n), nach = path.join(korb, n);
    try { renameSync(von, nach); } catch { copyFileSync(von, nach); unlinkSync(von); }        // anderes Laufwerk: kopieren, dann erst entfernen
  }
  return korb;
}

/* ---------- Ablauf ---------- */
const rel = (d) => path.relative(ROOT, d);
const kb = (bytes) => (bytes / 1024).toFixed(1).replace('.', ',');
let browser = null, liste = [], kennungen = [], bekannt = [], uebersprungen = 0, rest = [];
const neu = new Map();                       // Datei → { q, bytes } aus diesem Lauf
try {
  const G = await ladeGeometrie();
  await starteInstanz();
  const eigen = `http://127.0.0.1:${port}/`;
  const farben = await (await fetch(eigen + 'api/colors')).json();
  if (!Array.isArray(farben) || !farben.length) throw new Error('Die Instanz nennt keine Farben (/api/colors)');
  if (probeDatei) liste = await planeProbe(G, farben); else ({ liste, kennungen, bekannt } = plane(G, farben));
  liste.sort((a, b) => (a.gruppe === b.gruppe ? 0 : ['ideen', 'titel', 'teaser', 'probe'].indexOf(a.gruppe) - ['ideen', 'titel', 'teaser', 'probe'].indexOf(b.gruppe)));
  console.log(`${liste.length} Aufnahmen (${[...new Set(liste.map((a) => a.gruppe))].join(', ') || 'nichts'}) · Netz „${qualitaetNetz}“ · ${farben.length} Farben · ${kennungen.length} Ideen: ${kennungen.join(', ')}`);

  // Stand für --neue: je Datei eine Prüfsumme aus Einstellung, Bühne und Geometrie
  const quellen = hash(readFileSync(GEOMETRIE)) + hash(readFileSync(path.join(ROOT, 'public/lampen/js/lampen-3d.js')));
  const merk = (a, z) => hash({ k: a.kode, m: a.modus, l: a.licht, a: a.ansicht, s: a.ausschnitt, q: a.qualitaet, x: a.hex, f: a.finish, w: a.webp, b: z.b, h: z.h, kb: z.kb, quellen });
  let stand = {}; try { stand = JSON.parse(readFileSync(STAND, 'utf8')); } catch { /* noch keiner */ }

  const dateien = [];                        // was die Seite über /__lb/<n> wieder laden darf (Kontaktbogen, Maße)
  const adresse = (datei) => { let n = dateien.indexOf(datei); if (n < 0) n = dateien.push(datei) - 1; return `${eigen}__lb/${n}?t=${Date.now()}`; };
  let page = null;
  const oeffne = async () => {
    if (!browser) {
      const puppeteer = (await import(PUPPETEER)).default;
      browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', userDataDir: PROFIL, protocolTimeout: 600000,
        args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--lang=de-DE', '--hide-scrollbars'] });
    }
    await page?.close().catch(() => {});
    page = await browser.newPage();
    await page.setViewport({ width: 640, height: 480, deviceScaleFactor: 1 });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);   // keine Überblendungen abwarten
    await page.setRequestInterception(true);
    page.on('request', (rq) => {
      const u = rq.url();
      if (u === eigen + '__lampen-bilder') return rq.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: SEITE });
      const m = u.startsWith(eigen + '__lb/') ? /^(\d+)/.exec(u.slice((eigen + '__lb/').length)) : null;
      if (m) { const d = dateien[Number(m[1])]; return d && existsSync(d) ? rq.respond({ status: 200, contentType: d.endsWith('.png') ? 'image/png' : 'image/webp', body: readFileSync(d) }) : rq.respond({ status: 404, body: '' }); }
      if (u.startsWith(eigen) || u.startsWith('data:') || u.startsWith('blob:')) rq.continue(); else rq.abort();   // nichts Fremdes
    });
    page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/GPU stall|Automatic fallback to software|__lb\//.test(t)) hinweise.push('Konsole: ' + t.slice(0, 300)); });
    page.on('pageerror', (e) => { fehler.push('Fehler in der Seite: ' + String(e?.message || e).slice(0, 400)); });
    await page.goto(eigen + '__lampen-bilder', { waitUntil: 'load' });
  };

  if (liste.length) mkdirSync(probeDatei ? PROBE : ZIEL, { recursive: true });
  let seiteOk = false;
  for (const [n, a] of liste.entries()) {
    if (Date.now() - beginn > ZEIT_GRENZE_MS) { rest = liste.slice(n); break; }
    if (nurNeue && a.ziele.every((z) => existsSync(z.datei) && stand[rel(z.datei)] === merk(a, z))) { uebersprungen++; continue; }
    const t = Date.now();
    try {
      if (!seiteOk) { await oeffne(); seiteOk = true; }
      const r = await page.evaluate(aufnahmeImBrowser, a);
      a.ziele.forEach((z, i) => {
        const e = r.ziele[i]; writeFileSync(z.datei, Buffer.from(e.b64, 'base64'));
        neu.set(z.datei, { q: e.q, bytes: e.bytes }); stand[rel(z.datei)] = merk(a, z);
      });
      console.log(`  ✓ ${a.name}: ${r.kodeIst} · ${r.dreiecke} Dreiecke · Aufnahme ${r.aufnahme} · ${JSON.stringify(r.zeiten)} · ${((Date.now() - t) / 1000).toFixed(1)} s`);
    } catch (e) {
      fehler.push(`${a.name}: ${String(e?.message || e).split('\n')[0].slice(0, 400)}`);
      console.log(`  ✗ ${a.name}: ${String(e?.message || e).split('\n')[0].slice(0, 400)}`);
      seiteOk = false;                       // mit frischer Seite (und frischer Bühne) weitermachen
    }
  }
  // Signatur je Bild (stand.__quellen): aus welchem Stand von Geometrie und Bühne es stammt — tools/test-lampen.mjs vergleicht sie
  // mit den Quellen von jetzt. Ein Bild, dessen Prüfsumme zur Einstellung passt, ist aus diesen Quellen (die Prüfsumme enthält sie).
  const sig = (stand.__quellen && typeof stand.__quellen === 'object') ? stand.__quellen : (stand.__quellen = {});
  let sigNeu = false;
  if (!probeDatei) for (const a of liste) for (const z of a.ziele) if (existsSync(z.datei) && stand[rel(z.datei)] === merk(a, z) && sig[rel(z.datei)] !== quellen) { sig[rel(z.datei)] = quellen; sigNeu = true; }
  if (neu.size || sigNeu) { mkdirSync(HIER, { recursive: true }); writeFileSync(STAND, JSON.stringify(stand, null, 1)); }

  // Aufräumen
  if (!probeDatei) {
    const alt = verwaiste(bekannt);
    // Eine leere Ideenliste hieße „alles verwaist“ – das ist fast sicher ein halbfertiger Stand des Geometrie-Moduls, kein Wunsch
    if (aufraeumen && !bekannt.length) fehler.push(`Aufräumen ausgelassen: INSPIRATIONEN ist leer – ${alt.length} Ideen-Bilder bleiben liegen`);
    else if (aufraeumen) { const korb = inPapierkorb(alt); for (const n of alt) { delete stand[rel(path.join(ZIEL, n))]; if (stand.__quellen) delete stand.__quellen[rel(path.join(ZIEL, n))]; } console.log(alt.length ? `Aufgeräumt (${alt.length}, verschoben nach ${rel(korb)}): ${alt.join(', ')}` : 'Aufgeräumt: nichts zu entfernen'); }
    else if (alt.length) hinweise.push(`Bilder ohne Idee (mit --aufraeumen wegräumen): ${alt.join(', ')}`);
  }

  // Übersicht und Kontaktbögen — aus den Dateien, wie sie jetzt auf der Platte liegen
  const erwartet = liste.flatMap((a) => a.ziele.map((z) => ({ ...z, gruppe: a.gruppe, name: a.name })));
  if (erwartet.some((z) => existsSync(z.datei))) {
    try {
      if (!seiteOk) { await oeffne(); seiteOk = true; }
      mkdirSync(HIER, { recursive: true });
      const text = (z) => `${path.basename(z.datei)} · ${kb(statSync(z.datei).size)} KB`;
      const boegen = probeDatei
        ? [{ datei: 'kontaktbogen-probe.png', titel: `Probe ${path.basename(probeDatei)}`, z: erwartet, spalten: Math.min(4, erwartet.length), kb: 440, kh: Math.round(440 * Math.max(...erwartet.map((z) => z.h / z.b))) }]
        : [{ datei: 'kontaktbogen-ideen.png', titel: 'Ideen — je Paar: Licht aus | Licht an (600er)', z: erwartet.filter((z) => z.gruppe === 'ideen' && z.b === 600), spalten: 6, kb: 300, kh: 300 },
          { datei: 'kontaktbogen-ideen-gross.png', titel: 'Ideen — 1200er in voller Größe', z: erwartet.filter((z) => z.gruppe === 'ideen' && z.b === 1200), spalten: 2, kb: 1200, kh: 1200, nurBis: 8 },
          { datei: 'kontaktbogen-titel.png', titel: 'Titelbild hero-1600 (volle Größe) und hero-800', z: erwartet.filter((z) => z.gruppe === 'titel'), spalten: 1, kb: 1600, kh: 1200 },
          { datei: 'kontaktbogen-teaser.png', titel: 'Teaser der Startseite (800er)', z: erwartet.filter((z) => z.gruppe === 'teaser' && z.b === 800), spalten: 3, kb: 480, kh: 600 }];
      const masse = new Map();
      for (const bg of boegen) {
        const z = bg.z.filter((e) => existsSync(e.datei)).slice(0, bg.nurBis || 999); if (!z.length) continue;
        const r = await page.evaluate(bogenImBrowser, { titel: `${bg.titel} — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, kacheln: z.map((e) => ({ url: adresse(e.datei), text: text(e) })), spalten: bg.spalten, kb: bg.kb, kh: bg.kh });
        writeFileSync(path.join(HIER, bg.datei), Buffer.from(r.b64, 'base64'));
        z.forEach((e, i) => masse.set(e.datei, r.masse[i]));
        console.log(`Kontaktbogen: ${rel(path.join(HIER, bg.datei))} (${z.length} Bilder)`);
      }
      const offen = erwartet.filter((z) => existsSync(z.datei) && !masse.has(z.datei));
      if (offen.length) { const r = await page.evaluate(bogenImBrowser, { titel: '', kacheln: offen.map((e) => ({ url: adresse(e.datei), text: '' })), spalten: 8, kb: 8, kh: 8 }); offen.forEach((e, i) => masse.set(e.datei, r.masse[i])); }
      console.log('\nDatei'.padEnd(34) + 'Maße'.padEnd(14) + 'KB'.padStart(8) + '  Ziel'.padEnd(9) + 'Güte'.padEnd(7) + 'Stand');
      for (const z of erwartet) {
        if (!existsSync(z.datei)) { console.log(path.basename(z.datei).padEnd(33) + 'FEHLT'); if (!rest.length) fehler.push(`${path.basename(z.datei)} fehlt`); continue; }
        const m = masse.get(z.datei), bytes = statSync(z.datei).size, n = neu.get(z.datei), zuGross = z.kb && bytes > z.kb * 1024;
        if (!m) fehler.push(`${path.basename(z.datei)} lässt sich nicht öffnen`); else if (m.b !== z.b || m.h !== z.h) fehler.push(`${path.basename(z.datei)} hat ${m.b} × ${m.h} statt ${z.b} × ${z.h}`);
        if (zuGross) hinweise.push(`${path.basename(z.datei)}: ${kb(bytes)} KB liegt über dem Ziel von ${z.kb} KB (Qualität schon am unteren Rand ${WEBP.min})`);
        console.log(path.basename(z.datei).padEnd(33) + (m ? `${m.b} × ${m.h}` : '?').padEnd(14) + kb(bytes).padStart(8) + `  ${z.kb ? '≤ ' + z.kb : '–'}`.padEnd(9) + (n ? n.q.toFixed(2) : '–').padEnd(7) + (n ? 'neu' : 'unverändert') + (zuGross ? '  ÜBER ZIEL' : ''));
      }
    } catch (e) { fehler.push('Übersicht/Kontaktbogen: ' + String(e?.message || e).split('\n')[0].slice(0, 400)); }
  }
} catch (e) {
  fehler.push(String(e?.stack || e?.message || e).slice(0, 900));
} finally {
  await browser?.close().catch(() => {});
  await stoppeInstanz();
}
if (uebersprungen) console.log(`\n${uebersprungen} Aufnahmen übersprungen (--neue: unverändert)`);
if (hinweise.length) console.log('\nHinweise:\n' + [...new Set(hinweise)].map((h) => '  · ' + h).join('\n'));
if (rest.length) console.log(`\nZEIT UM — nicht mehr gerendert (${rest.length}): ${rest.map((a) => a.name).join(', ')}\n  Weiter mit: bash tmp-tests/review/chrome-run.sh lampen-bilder tools/lampen-bilder.mjs ${worte.join(' ') || 'alle'} --neue`);
if (fehler.length) console.log(`\n${fehler.length} FEHLER:\n` + fehler.map((f) => '  ✗ ' + f).join('\n'));
console.log(`\n${neu.size} Dateien geschrieben in ${((Date.now() - beginn) / 1000).toFixed(0)} s${fehler.length ? '' : rest.length ? ' — unvollständig' : ' — alles in Ordnung'}`);
process.exit(fehler.length ? 1 : rest.length ? 2 : 0);
