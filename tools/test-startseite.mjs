#!/usr/bin/env node
// formsam — Prüfung Desktop-Startseite (Neugestaltung ab 701 px): Datenmodell settings.startseite (lib/startseite.js), Prüfung in
// POST /api/admin/settings, Auslieferung GET /api/startseite, Gerüst in public/index.html und den Startseiten-Dateien.
//   node tools/test-startseite.mjs   → Exit 0/1
// Teil 1 ohne Server (Regeln in lib/startseite.js, Dateien), Teil 2 mit eigener Shop-Instanz (DATA_DIR/ORDERS_DIR unter
// tmp-tests/test-startseite/, freier Port, Mail aus). Firmendaten sind erfunden.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-startseite');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-startseite-admin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700) : ''}`);
  return false;
}
const lies = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const wirft = (fn, re) => { try { fn(); return false; } catch (e) { return e.httpCode === 400 && re.test(e.message); } };

const S = await import(path.join(ROOT, 'lib/startseite.js'));

// ---------------------------------------------------------------------------
console.log('\n— Regeln (lib/startseite.js)');
{
  const v = S.startseiteVorgabe();
  check(Object.values(v.social).every((x) => x === '') && v.bewertungen.hinweis === '' && !v.bewertungen.liste.length && !v.siegel.length && !v.presse.length
    && v.sets === null && v.aktion.code === '' && v.kontakt.telefonZeigen === false, 'Vorgaben: alles leer, Sets = Startbestand (null)');
  check(S.startseiteLaden(undefined).sets === null && S.startseiteLaden({ social: 'kaputt' }, () => {}).social.instagram === '', 'Laden: fehlt → Vorgabe, unlesbarer Teil → Vorgabe (kein Abbruch)');
  check(S.socialAus({ instagram: 'https://www.instagram.com/formsam' }).instagram === 'https://www.instagram.com/formsam', 'Social: https-Adresse der Plattform');
  check(wirft(() => S.socialAus({ instagram: 'https://evil.example/instagram.com' }), /^Instagram: .*instagram\.com/) && wirft(() => S.socialAus({ youtube: 'http://youtube.com/x' }), /^YouTube: nur https/)
    && wirft(() => S.socialAus({ facebook: 'javascript:alert(1)' }), /^Facebook/) && wirft(() => S.socialAus({ tiktok: 'https://user:pw@tiktok.com/' }), /^TikTok/),
  'Social: fremde Domain, http, javascript:, Anmeldedaten → 400 mit Plattformnamen');
  // einwilligung: true — als Zitat erscheint eine Stimme nur mit Einwilligung (Team vertrauen; geprüft in test-startseite-vertrauen.mjs)
  const st = (o = {}) => ({ id: 'abc123', name: 'Anna', text: 'Schöne Vase, gut verpackt.', sterne: 5, datum: '2026-11-01', quelle: 'mail', einwilligung: true, ...o });
  const b = S.bewertungenAus({ hinweis: 'Wir prüfen nicht, ob die Stimmen von Kund:innen stammen, die die Vase gekauft haben.', liste: [st(), st({ id: 'abc124', sterne: 3, zeigen: false })] }, { heute: '2026-11-29' });
  const pub = S.bewertungenOeffentlich(b);
  check(pub.anzahl === 2 && pub.schnitt === 4 && pub.liste.length === 1 && pub.liste[0].id === 'abc123' && !('bestellNr' in pub.liste[0]),
    'Kundenstimmen: Anzahl/Schnitt über alle Einträge, Zitate nur „zeigen“ (mit Einwilligung), ohne Bestellnummer');
  check(S.bewertungenOeffentlich({ hinweis: '', liste: b.liste }) === null && S.bewertungenOeffentlich({ hinweis: 'x', liste: [] }) === null, 'ohne Pflichthinweis oder ohne Einträge: keine Bewertungen (null)');
  check(wirft(() => S.bewertungenAus({ hinweis: 'x', liste: [st({ datum: '2026-12-24' })] }, { heute: '2026-11-29' }), /Zukunft/)
    && wirft(() => S.bewertungenAus({ hinweis: 'x', liste: [st({ sterne: 6 })] }), /Sterne 1 bis 5/)
    && wirft(() => S.bewertungenAus({ hinweis: 'x', liste: [st({ text: 'Mehr auf www.beispiel.de lesen' })] }), /Links/)
    && wirft(() => S.bewertungenAus({ hinweis: 'x', liste: [st({ bestellNr: 'FS-261101-ABC123' })] }, { bestellungGibts: () => false }), /gibt es nicht/)
    && wirft(() => S.bewertungenAus({ hinweis: 'x', liste: [st(), st()] }), /doppelt/), 'Kundenstimmen: Zukunftsdatum, Sterne, Links, unbekannte Bestellung, doppelte Kennung → 400');
  check(wirft(() => S.siegelAus([{ id: 'sie001', name: 'Probe-Siegel' }]), /Nachweis/) && S.presseAus([{ id: 'pre001', name: 'Probe-Zeitung' }])[0].url === ''
    && wirft(() => S.siegelAus([{ id: 'sie001', name: 'X-Siegel', url: 'https://a.example', bild: '/img/../server.js' }]), /Bild nur/), 'Siegel brauchen einen Nachweis-Link, Presse nicht; Bild nur aus /img/gallery');
  const gal = (id) => ['AB34F6BB', 'ZAZ4D599', 'MPZ5886G'].includes(id);
  check(wirft(() => S.setsAus([{ id: 'set001', name: 'Duo', eintraege: ['AB34F6BB'] }]), /2 bis 4/) && wirft(() => S.setsAus([{ id: 'set001', name: 'Duo', eintraege: ['AB34F6BB', 'QQQQQQQQ'] }], { galerieIdGibts: gal }), /gibt es nicht/)
    && S.setsAus(null) === null && S.setsAus([]).length === 0, 'Sets: 2–4 vorhandene Entwürfe; null = Startbestand, [] = keine');
  const kur = ['A', 'B', 'C', 'D', 'E'].map((x) => ({ id: x }));
  check(S.startbestandSets(kur).map((s) => `${s.name}:${s.eintraege.join('')}:${s.label}`).join('|') === 'Trio:ABC:|Duo:DE:' && S.startbestandSets(kur.slice(0, 2)).length === 0,
    'Startbestand: Trio + Duo aus kuratierten Entwürfen, ohne Label; zu wenige → keine');
  const eintragVon = (id) => (['A', 'B', 'C'].includes(id) ? { id } : null);
  check(S.setsOeffentlich([{ id: 's1', name: 'X', beschreibung: '', label: '', eintraege: ['A', 'Z'], aktiv: true }], { eintragVon }).length === 0
    && S.setsOeffentlich([{ id: 's1', name: 'X', beschreibung: '', label: '', eintraege: ['A', 'B'], aktiv: false }], { eintragVon }).length === 0, 'Set mit < 2 freigegebenen Entwürfen oder inaktiv entfällt');
  const C = [{ code: 'HERBST10', type: 'percent', value: 10, active: true, minOrder: 0, gueltigBis: '2026-12-31' }, { code: 'GH-ABCD-EFGH', type: 'fixed', value: 5, active: true, guthaben: true },
    { code: 'ALT', type: 'percent', value: 10, active: true, gueltigBis: '2026-01-01' }, { code: 'KNAPP', type: 'percent', value: 10, active: true, maxEinloesungen: 5 }, { code: 'AUS', type: 'percent', value: 10, active: false }];
  check(S.aktionCodeOeffentlich('HERBST10', C, '2026-11-29')?.wert === 10 && ['GH-ABCD-EFGH', 'ALT', 'KNAPP', 'AUS', 'GIBTSNICHT'].every((c) => S.aktionCodeOeffentlich(c, C, '2026-11-29') === null),
    'beworbener Code: nur aktiver, gültiger Rabatt-Gutschein (kein Guthaben, nicht abgelaufen, ohne Einlösegrenze)');
  check(wirft(() => S.startseiteAus({ gibtsnicht: 1 }, v), /unbekannter Teil/) && S.startseiteAus({ kontakt: { telefonZeigen: true } }, v).social.instagram === '', 'Patch: unbekannter Teil → 400, sonst nur enthaltene Teile ersetzt');
}

// ---------------------------------------------------------------------------
console.log('\n— Gerüst (index.html, CSS, Schrift, Service Worker)');
{
  const html = lies('public/index.html'), style = lies('public/css/style.css'), ss = lies('public/css/startseite.css'), sw = lies('public/sw.js');
  // Desktop-Container (eingerückt in <main>, .nur-desktop) in der Reihenfolge des Entwurfs; die alten Abschnitte (Spalte 0) bleiben für das Handy
  const ids = [...html.matchAll(/<(?:section|div|footer|header)\b[^>]*\bid="(ss-[a-z-]+|sets|gestalten|konfigurator)"/g)].map((m) => m[1]);
  const soll = ['ss-leiste', 'ss-kopf', 'ss-hero', 'gestalten', 'konfigurator', 'ss-kacheln', 'ss-designs', 'ss-alle-designs-platz', 'sets', 'ss-bewertungen', 'ss-siegel', 'ss-banner', 'ss-story', 'ss-geld-platz', 'ss-aktion', 'ss-zuhause', 'ss-kontakt', 'ss-fuss'];
  const reihe = ids.filter((x) => soll.includes(x));
  check(reihe.join(',') === soll.join(','), 'Desktop-Abschnitte in der festen Reihenfolge des Entwurfs (Konfigurator an Position 5 nach Leiste, Kopf, Hero, USP)', reihe);
  check(/<section class="ss-usp nur-desktop"/.test(html) && html.indexOf('class="ss-usp') < html.indexOf('id="gestalten"') && html.indexOf('id="ss-hero"') < html.indexOf('class="ss-usp'), 'USP-Leiste zwischen Hero und Konfigurator');
  check(/@media \(max-width: 700px\) \{ \.nur-desktop \{ display: none !important; \} \}/.test(style), 'Desktop-Bausteine auf dem Handy aus (style.css)');
  check([...html.matchAll(/<link rel="stylesheet" href="css\/startseite[^"]*\.css"([^>]*)>/g)].every((m) => /media="\(min-width: 701px\)"/.test(m[1])) && /startseite-konfigurator\.css/.test(html), 'Startseiten-Styles nur ab 701 px');
  check(/if \(matchMedia\('\(max-width: 700px\)'\)\.matches\) import\('\/js\/studio\.js'\)/.test(html) && !/<script type="module" src="\/js\/studio\.js">/.test(html), '3D-Formenwelt (studio.js) nur auf dem Handy');
  check(/if \(matchMedia\('\(min-width: 701px\)'\)\.matches\) import\('\/js\/startseite\.js'\)/.test(html), 'Desktop-Modul nur ab 701 px');
  check(/matchMedia\('\(max-width: 700px\)'\)\.matches && \(t === 'dark'/.test(html) && /color-scheme: light/.test(ss), 'kein Dunkelmodus ab 701 px (Früh-Skript nur bis 700 px)');
  const h1 = [...html.matchAll(/<h1\b[^>]*>/g)].map((m) => m[0]);
  check(h1.length === 2 && h1.some((t) => /id="hero-headline"/.test(t)) && h1.some((t) => /class="ss-h1"/.test(t)) && /<section class="ss-hero nur-desktop"/.test(html) && /body\.ss \.form-hero/.test(ss),
    'je Bildschirmbreite genau eine sichtbare h1 (Handy: #hero-headline, Desktop: .ss-h1 — die andere ist ausgeblendet)');
  const neu = html.slice(html.indexOf('<svg class="svg-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>\n  <symbol id="ss-i-suche"'), html.indexOf('<header class="topbar">'))
    + html.slice(html.indexOf('<section class="ss-hero'), html.indexOf('<section class="hero form-hero">')) + html.slice(html.indexOf('<!-- ===== Desktop-Startseite: Abschnitte nach'), html.indexOf('<section class="scene-journal'))
    + html.slice(html.indexOf('<footer class="ss-fuss'), html.indexOf('</footer>', html.indexOf('<footer class="ss-fuss')));
  const sichtbar = neu.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
  check(neu.length > 3000 && !/\[[^\]]*\]/.test(sichtbar), 'kein Platzhalter in eckigen Klammern im sichtbaren Text der neuen Abschnitte');
  check(!/!/.test(sichtbar.replace(/&[a-z]+;/g, '')) && !/\b(beste[nrs]?|einzigartig\w*|nachhaltig\w*|umweltfreundlich\w*|klimaneutral\w*|OVJU)\b/i.test(sichtbar), 'Tonalität: keine Ausrufezeichen, Superlative, Umwelt-Schlagworte, kein „OVJU“');
  check(!/Newsletter|Apple Pay|Klarna|Mastercard|Visa|Amex|Öffnungszeiten/i.test(sichtbar) && /Überweisung \(Vorkasse\)/.test(sichtbar) && /id="ss-zahl-paypal" hidden/.test(html), 'Fuß: nur angebotene Zahlarten (PayPal erst, wenn aktiv), kein Newsletter, keine Öffnungszeiten');
  check(/<a href="\/widerruf#widerrufen">Vertrag widerrufen<\/a>/.test(neu) && ['/impressum', '/datenschutz', '/agb', '/widerruf', '/versand', '/mitmachen'].every((u) => neu.includes(`href="${u}"`)), 'Fuß: alle Rechtsseiten und „Vertrag widerrufen“');
  check(/Nicht spülmaschinengeeignet, nicht über 50&nbsp;°C/.test(neu) && /Voronoi hält kein Wasser/.test(neu) && /keine Standfestigkeit/.test(neu) && /id="ss-hersteller"/.test(neu), 'Fuß: Produkthinweise und Hersteller (GPSR)');
  check(/<span class="ss-bald">Coming soon<\/span>/.test(html) && /href="\/uhren"/.test(html), 'Navigation „Uhren“ mit Hinweis „Coming soon“');
  check(/aria-expanded="false" aria-controls="ss-entdecken-menue"/.test(html) && /role="combobox"[^>]*aria-controls="ss-suche-liste"/.test(html) && /id="ss-korb" aria-label=/.test(html), 'Kopf: Entdecken-Menü, Suche (combobox) und Warenkorb mit Namen');
  const jost = path.join(ROOT, 'public/fonts/jost-latin.woff2');
  check(existsSync(jost) && statSync(jost).size < 40000 && readFileSync(jost).subarray(0, 4).toString('latin1') === 'wOF2' && /SIL OPEN FONT LICENSE/i.test(lies('public/fonts/jost-OFL.txt')),
    'Jost selbst gehostet (woff2, < 40 KB) mit Lizenztext');
  check(!/fonts\.googleapis|fonts\.gstatic|cdn\./i.test(html + ss + lies('public/css/startseite-szenen.css')), 'keine fremden Schrift- oder CDN-Adressen');
  check(/font-family: 'Jost'[\s\S]*font-weight: 300 500/.test(ss) && /--ss-breite: 1360px/.test(ss) && /--ss-knopf: 52px/.test(ss) && /:focus-visible/.test(ss) && /prefers-reduced-motion/.test(ss), 'Designsystem: Jost 300–500, Raster 1360 px, Knöpfe 52 px, Fokus, reduzierte Bewegung');
  check(/const VERSION = 'formsam-v5'/.test(sw) && /SWR_IMAGE_PREFIXES = \[[^\]]*'\/img\/startseite\/'/.test(sw), 'Service Worker: VERSION v5, /img/startseite/ stale-while-revalidate');
  // Kontraste der Text-Tokens (≥ 4,5:1)
  const lum = (h) => { const c = [0, 2, 4].map((i) => parseInt(h.slice(1).slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const k = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const t = (n) => ss.match(new RegExp(`--ss-${n}: (#[0-9a-f]{6})`))?.[1];
  const paare = [['gedaempft', 'grund'], ['gedaempft', 'weiss'], ['gedaempft-band', 'greige'], ['gedaempft-band', 'wand-mitte'], ['gedaempft-band', 'studio-unten'], ['sekundaer', 'wand-dunkel'], ['tinte', 'grund']];
  const schwach = paare.filter(([a, b]) => !(t(a) && t(b) && k(t(a), t(b)) >= 4.5));
  check(!schwach.length, 'Text-Tokens ≥ 4,5:1 auf ihren Flächen', schwach);
  // Zusammenführung der vier Bereiche
  const mh = lies('public/js/mobile-home.js'), sk = lies('public/js/ss-konfigurator.js'), srv = lies('server.js');
  check(/panel\.insertBefore\(det, panel\.querySelector\(':scope > \.m-angebot, :scope > \.m-reset-row'\)\)/.test(mh) && !/panel\.appendChild\(det\)/.test(mh),
    'Handy: „Für Trockenblumen“ steht vor „Sonderwunsch?“/„Zurücksetzen“, egal ob studio.js (import()) vor oder nach initMobileShell läuft');
  check(/id="ss-k-formen" data-bilder="an"/.test(html) && /<a class="ss-b-kachel" href="\/entwuerfe" data-ss-alle-designs>/.test(html) && /<a class="ss-btn ss-btn-umriss" href="#ss-designs">Beliebte Designs<\/a>/.test(html),
    'Form-Kacheln mit gerenderten Mini-Vasen; Kachel „Beliebte Designs“ → alle Entwürfe, Hero-Knopf → Karussell');
  check(/function ohneEmoji\(el\)/.test(sk) && /\['#print-badge'\]|\$\('#print-badge'\)/.test(sk) && /stage-print::before/.test(lies('public/css/startseite-konfigurator.css')),
    'Konfigurator am Desktop ohne farbige Emoji (Druck-Ampel mit Statuspunkt)');
  check(/!\/\^logo-\/\.test\(f\)/.test(srv.slice(srv.indexOf('async function galerieBildAuswahl'), srv.indexOf('async function galerieBildAuswahl') + 900)),
    'Bildauswahl der Galerie-Entwürfe ohne Logos von Siegeln/Presse (Kategorie logo)');
}

// ---------------------------------------------------------------------------
console.log('\n— Shop-Instanz: /api/startseite und Admin-Speichern');
const listen = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));
async function freePort() { const s = net.createServer(); const p = await listen(s); await new Promise((r) => s.close(r)); return p; }
let child = null, port = 0, logText = '';
async function start() {
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS } });
  child.stdout.on('data', (d) => { logText += d; });
  child.stderr.on('data', (d) => { logText += d; if (/TypeError|ReferenceError|SyntaxError/.test(d)) console.log('   [server]', String(d).trim().slice(0, 400)); });
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/pricing`); if (r.ok) return; } catch { /* startet noch */ } await sleep(150); }
  throw new Error(`Shop startet nicht:\n${logText.slice(-800)}`);
}
async function stop() { if (child) { const c = child; child = null; c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); } }
async function req(method, p, body, headers = {}) {
  const h = { ...headers }; let data;
  if (body !== undefined) { data = typeof body === 'string' ? body : JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), text, json };
}
const admin = (method, p, body) => req(method, p, body, { 'x-admin-key': ADMIN });
const rev = async () => (await admin('GET', '/api/admin/data')).json?.settings?.rev;
const speichern = async (startseite) => admin('POST', '/api/admin/settings', { baseRev: await rev(), startseite });

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  // Bestand wie vor dem Update: settings.json ohne „startseite“
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: ADMIN, wartung: { aktiv: false },
    company: { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example', phone: '+49 30 1234567', kleinunternehmer: true },
    mail: { enabled: false, replyTo: 'hallo@formsam.example' },
    coupons: [{ code: 'HERBST10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: false }] }, null, 2));
  port = await freePort();
  await start();
  try {
    let r = await req('GET', '/api/startseite');
    const d = r.json;
    check(r.status === 200 && /no-store/.test(r.headers['cache-control'] || '') && d?.ok && !d.social.length && d.bewertungen === null && !d.siegel.length && !d.presse.length && d.aktionCode === null
      && d.kontakt.email === 'hallo@formsam.example' && d.kontakt.telefon === '', 'Bestand ohne Pflege: alles leer (Abschnitte bleiben aus), Kontakt-Adresse wie /api/pricing, kein Telefon', d && { ...d, sets: d.sets?.length });
    check(d?.sets?.map((s) => `${s.name}:${s.eintraege.length}:${s.label}`).join('|') === 'Trio:3:|Duo:2:' && d.sets[0].eintraege.every((e) => e.kuratiert && e.config && e.bild && !('ownerUserId' in e)),
      'Sets ohne Pflege: Startbestand aus kuratierten Entwürfen (öffentliche Felder mit config, ohne Label)', d?.sets);
    check((await req('POST', '/api/startseite', {})).status === 405, 'POST /api/startseite → 405');
    const stand = JSON.parse(readFileSync(path.join(DATA, 'settings.json'), 'utf8')).startseite;
    check(stand && stand.sets === null && stand.social?.instagram === '', 'Start ergänzt settings.startseite mit Vorgaben (Bestand läuft ohne Handarbeit)');

    r = await speichern({ social: { instagram: 'https://evil.example/x' } });
    check(r.status === 400 && /^Instagram/.test(r.json?.error || ''), 'Admin: falsche Instagram-Adresse → 400 mit Meldung', r.json);
    r = await speichern({ social: { instagram: 'https://www.instagram.com/formsam' }, kontakt: { telefonZeigen: true, erreichbarkeit: 'Antwort per E-Mail meist innerhalb von zwei Werktagen' }, aktion: { code: 'herbst10' } });
    check(r.status === 200 && r.json?.settings?.startseite?.social?.instagram === 'https://www.instagram.com/formsam', 'Admin: Social, Kontakt, Code gespeichert (adminSettingsView enthält startseite)', r.json?.error);
    const d2 = (await req('GET', '/api/startseite')).json;
    check(d2.social[0]?.name === 'Instagram' && d2.kontakt.telefon === '+49 30 1234567' && /zwei Werktagen/.test(d2.kontakt.erreichbarkeit) && d2.aktionCode?.code === 'HERBST10' && d2.aktionCode.wert === 10,
      'öffentlich: Instagram-Link, Telefon mit Häkchen, Erreichbarkeit, beworbener Code', d2);
    r = await speichern({ bewertungen: { hinweis: '', liste: [{ id: 'abc123', name: 'Anna', text: 'Schöne Vase, gut verpackt.', sterne: 5, datum: '2026-11-01', quelle: 'mail' }] } });
    check(r.status === 200 && (await req('GET', '/api/startseite')).json.bewertungen === null, 'Kundenstimmen ohne Pflichthinweis: gespeichert, aber nicht öffentlich');
    r = await speichern({ bewertungen: { hinweis: 'Wir prüfen nicht, ob die Stimmen von Käufer:innen stammen.', liste: [{ id: 'abc123', name: 'Anna', text: 'Schöne Vase, gut verpackt.', sterne: 4, datum: '2026-11-01', quelle: 'bestellung', bestellNr: 'FS-261101-ABC123' }] } });
    check(r.status === 400 && /Bestellung FS-261101-ABC123 gibt es nicht/.test(r.json?.error || ''), 'Kundenstimme mit unbekannter Bestellnummer → 400', r.json);
    r = await speichern({ sets: [{ id: 'set001', name: 'Duo', eintraege: ['QQQQQQQQ', 'RRRRRRRR'] }] });
    check(r.status === 400 && /^Set 1/.test(r.json?.error || ''), 'Set mit unbekannten Entwürfen → 400', r.json);
    r = await speichern({ sets: [] });
    check(r.status === 200 && (await req('GET', '/api/startseite')).json.sets.length === 0 && (await req('GET', '/api/startseite')).json.social.length === 1, 'Sets [] = bewusst keine; andere Teile bleiben');
    r = await speichern({ gibtsnicht: true });
    check(r.status === 400 && /unbekannter Teil/.test(r.json?.error || ''), 'unbekannter Teil → 400');
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), startseite: '{"toString":1}' });
    check(r.status === 400, 'Startseite als Text statt Objekt → 400');
    const home = await req('GET', '/');
    check(home.status === 200 && home.text.includes('id="ss-hero"') && /<link rel="canonical"/.test(home.text), 'Startseite wird ausgeliefert (mit Kopf-Ersetzungen)');
    check((await req('GET', '/fonts/jost-latin.woff2')).headers['content-type'] === 'font/woff2', 'Jost wird als font/woff2 ausgeliefert');
  } finally { await stop(); }
}
try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
