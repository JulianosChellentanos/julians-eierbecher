#!/usr/bin/env node
// formsam — Prüfung Startseite (Neugestaltung, eine Gestaltung für alle Breiten): Datenmodell settings.startseite (lib/startseite.js),
// Prüfung in POST /api/admin/settings, Auslieferung GET /api/startseite, Gerüst in public/index.html und den Startseiten-Dateien
// (Ladeweg, Desktop unverändert, Handy-Gerüst: Token, Leiste, Kopf mit Menü-Blatt und Suche, statisches Hero-Foto, USP, Fuß).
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
  // Prüfungsbefund: Ein gelöschter Entwurf in einem gespeicherten Set (bzw. eine verschwundene Bestellung an einer Stimme) blockierte jedes Speichern
  const set1 = [{ id: 'set001', name: 'Duo', eintraege: ['AB34F6BB', 'QQQQQQQQ'] }];
  check(S.setsAus(set1, { galerieIdGibts: gal, vorher: set1 })[0].eintraege.join() === 'AB34F6BB,QQQQQQQQ' && wirft(() => S.setsAus([{ ...set1[0], eintraege: ['AB34F6BB', 'RRRRRRRR'] }], { galerieIdGibts: gal, vorher: set1 }), /RRRRRRRR gibt es nicht/)
    && S.startseiteAus({ sets: set1, kontakt: { telefonZeigen: true } }, { ...v, sets: set1 }, { galerieIdGibts: gal }).sets.length === 1,
  'Sets: gelöschter Entwurf aus dem gespeicherten Stand blockiert das Speichern nicht (fällt öffentlich weg); neu gewählte unbekannte → 400');
  const mitNr = { hinweis: 'x', liste: [st({ bestellNr: 'FS-261101-ABC123' })] };
  check(S.bewertungenAus(mitNr, { bestellungGibts: () => false, vorher: mitNr }).liste[0].bestellNr === 'FS-261101-ABC123'
    && wirft(() => S.bewertungenAus({ hinweis: 'x', liste: [st({ bestellNr: 'FS-261101-ABC124' })] }, { bestellungGibts: () => false, vorher: mitNr }), /nie abgeschlossen/),
  'Kundenstimmen: schon geprüfte Bestellnummer derselben Stimme bleibt erlaubt; neue unbekannte bzw. nie abgeschlossene → 400');
  check(S.bewertungenOeffentlich(S.bewertungenAus(mitNr)).geprueft === true && pub.geprueft === false,
    'öffentlich: geprueft nur, wenn jede Stimme eine Bestellnummer hat (Überschrift „Kund:innen“ nur dann, UWG Anhang Nr. 23b)');
}

// ---------------------------------------------------------------------------
console.log('\n— Auslieferung (lib/startseite.js ohneHtmlKommentare, kerninfoEinsetzen, sameAsAdressen)');
{
  const roh = '<p>a</p>\n  <!-- ganz\n       zeilig -->\n<div>x</div><!-- inline --> <b>y</b>\n<script>var a = "<!-- bleibt -->"; // Kommentar\n</script>\n'
    + '<style>/* <!-- */ .x{}</style>\n<!--[if IE]>alt<![endif]-->\n  <!-- a --><i>bleibt</i>\n  <!-- b -->\n<em>z</em>';
  const ohne = S.ohneHtmlKommentare(roh);
  check(ohne === '<p>a</p>\n<div>x</div> <b>y</b>\n<script>var a = "<!-- bleibt -->"; // Kommentar\n</script>\n<style>/* <!-- */ .x{}</style>\n<!--[if IE]>alt<![endif]-->\n  <i>bleibt</i>\n<em>z</em>',
    'ohneHtmlKommentare: ganzzeilige samt Zeile, eingebettete nur selbst; <script>/<style> und <!--[ unberührt; kein Markup zwischen zwei Kommentaren geht verloren', ohne);
  const datei = lies('public/index.html'), ohneDatei = S.ohneHtmlKommentare(datei);
  const skripte = (h) => [...h.matchAll(/<script\b[\s\S]*?<\/script>/g)].map((m) => m[0]);
  check(!ohneDatei.includes('<!--') && skripte(ohneDatei).join('\n') === skripte(datei).join('\n') && ohneDatei.replace(/\s+/g, '').length > 0.8 * datei.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, '').length,
    'index.html: ohne Kommentare, alle <script>-Blöcke (Import-Map, Inline-Skripte) bytegleich');
  const tpl = '<body class="ss"><span data-kontakt-mail></span><p data-kontakt-zeile hidden>x</p><li data-kontakt-zeile hidden>E-Mail: <a class="ss-t-mail" id="ss-t-mail" data-kontakt-mail></a></li>'
    + '<span data-lieferzeit>5–8 Werktage</span><span data-lieferzeit="kurz">5–8 Werktage</span><span data-lieferzeit="dativ">5–8 Werktagen</span><span data-liefergebiet>Deutschland</span>'
    + '<span class="ss-b-hero-preis" id="ss-hero-preis" hidden></span><span id="ss-fuss-steuer">Preise inkl. MwSt.</span><li id="ss-zahl-paypal" hidden>PayPal</li>'
    + '<li id="ss-t-telefon" hidden>Telefon: <a id="ss-t-telefon-link"></a></li><li id="ss-t-erreichbar" hidden></li><span class="stl-an">STL</span><span class="stl-aus" hidden>Druck</span></body>';
  const w = { mail: 'hallo@formsam.example', lieferzeit: { lang: '5–8 Werktage, einzelne Farben länger', kurz: '5–12 Werktage', dativ: '5–8 Werktagen, einzelne Farben länger' }, liefergebiet: 'Deutschland',
    heroPreis: 'Vasen ab <span class="ss-preis">22,41 €</span>', steuer: 'Endpreise, keine USt. nach § 19 UStG', paypal: true, telefon: { text: '+49 30 1234567', nr: '+49 30 1234567' },
    erreichbarkeit: 'Antwort <meist> am selben Tag', stlAus: true };
  const k = S.kerninfoEinsetzen(tpl, w);
  check(k.includes('<span data-kontakt-mail>hallo@formsam.example</span>') && k.includes('<p data-kontakt-zeile>x</p>')
    && k.includes('<a class="ss-t-mail" id="ss-t-mail" data-kontakt-mail href="mailto:hallo@formsam.example">hallo@formsam.example</a>')
    && k.includes('<span data-lieferzeit>5–8 Werktage, einzelne Farben länger</span><span data-lieferzeit="kurz">5–12 Werktage</span><span data-lieferzeit="dativ">5–8 Werktagen, einzelne Farben länger</span>')
    && k.includes('<span class="ss-b-hero-preis" id="ss-hero-preis">Vasen ab <span class="ss-preis">22,41 €</span></span>') && k.includes('<span id="ss-fuss-steuer">Endpreise, keine USt. nach § 19 UStG</span>')
    && k.includes('<li id="ss-zahl-paypal">PayPal</li>') && k.includes('<li id="ss-t-telefon">Telefon: <a id="ss-t-telefon-link" href="tel:+49301234567">+49 30 1234567</a></li>')
    && k.includes('<li id="ss-t-erreichbar">Antwort &lt;meist&gt; am selben Tag</li>') && k.startsWith('<body class="ss stl-aus">') && k.includes('<span class="stl-an" hidden>STL</span><span class="stl-aus">Druck</span>'),
    'kerninfoEinsetzen: Mail (Text und mailto), Kontaktzeilen sichtbar, Lieferzeit lang/kurz/Dativ, Hero-Preis, Steuerzeile, PayPal, Telefon, Erreichbarkeit (maskiert), Download aus', k);
  const leer = S.kerninfoEinsetzen(tpl, { mail: '', lieferzeit: null, heroPreis: '', steuer: '', paypal: false, telefon: null, erreichbarkeit: '', stlAus: false });
  check(leer === tpl && S.kerninfoEinsetzen(tpl, null) === tpl, 'kerninfoEinsetzen: ohne Werte bleibt alles wie in der Datei (verborgen, Platzhalter)');
  check(S.kerninfoEinsetzen(tpl, { ...w, mail: 'x" onmouseover="y@z' }).includes('<span data-kontakt-mail>x&quot; onmouseover=&quot;y@z</span>') && !S.kerninfoEinsetzen(tpl, { ...w, mail: 'x" onmouseover="y@z' }).includes('mailto:x'),
    'kerninfoEinsetzen: Mail maskiert, mailto nur mit gültiger Adresse');
  // Preis des Konfigurators (#price, #cta-mini-price, #mb-price): ohne JS nicht mehr fest „24,90 €“ (falsch während einer Aktion)
  const preisTpl = '<span class="price" id="price">24,90&nbsp;€</span><s id="price-uvp" hidden></s><span class="price" id="cta-mini-price">24,90&nbsp;€</span><b id="mb-price">24,90 €</b>';
  const mitStart = S.kerninfoEinsetzen(preisTpl, { startPreis: '18,67 €' });
  check(mitStart === '<span class="price" id="price">18,67 €</span><s id="price-uvp" hidden></s><span class="price" id="cta-mini-price">18,67 €</span><b id="mb-price">18,67 €</b>'
    && S.kerninfoEinsetzen(preisTpl, { startPreis: '' }) === preisTpl && (datei.match(/<span class="price" id="(?:price|cta-mini-price)">[^<]*<\/span>/g) || []).length === 2 && /<b id="mb-price">[^<]*<\/b>/.test(datei),
  'kerninfoEinsetzen: Preis der Startgestaltung in #price, #cta-mini-price und #mb-price (ohne Wert wie in der Datei)', mitStart);
  check(JSON.stringify(S.sameAsAdressen({ pinterest: 'https://pin.it/7uo9qf9oR', instagram: 'https://www.instagram.com/formsam', youtube: 'https://youtu.be/x', facebook: 'https://fb.com/x', tiktok: 'https://www.tiktok.com/@formsam' }))
    === JSON.stringify(['https://www.instagram.com/formsam', 'https://www.tiktok.com/@formsam']) && S.sameAsAdressen(undefined).length === 0,
    'sameAs: nur volle https-Profiladressen, keine Kurzlinks (pin.it, youtu.be, fb.com)');
}

// ---------------------------------------------------------------------------
console.log('\n— Gerüst (index.html, CSS, Schrift, Service Worker)');
{
  const html = lies('public/index.html'), style = lies('public/css/style.css'), ss = lies('public/css/startseite.css'), sw = lies('public/sw.js');
  // Block „Dialoge“ liegt seit dem Handy-Gerüst in einer eigenen Datei (direkt nach startseite.css geladen)
  const sdl = lies('public/css/startseite-dialoge.css');
  // Desktop-Container (eingerückt in <main>, .nur-desktop) in der Reihenfolge des Entwurfs; die alten Abschnitte (Spalte 0) bleiben für das Handy
  const ids = [...html.matchAll(/<(?:section|div|footer|header)\b[^>]*\bid="(ss-[a-z-]+|sets|gestalten|konfigurator)"/g)].map((m) => m[1]);
  const soll = ['ss-leiste', 'ss-kopf', 'ss-hero', 'gestalten', 'konfigurator', 'ss-kacheln', 'ss-designs', 'ss-alle-designs-platz', 'sets', 'ss-bewertungen', 'ss-siegel', 'ss-banner', 'ss-story', 'ss-geld-platz', 'ss-aktion', 'ss-zuhause', 'ss-kontakt', 'ss-fuss'];
  const reihe = ids.filter((x) => soll.includes(x));
  check(reihe.join(',') === soll.join(','), 'Desktop-Abschnitte in der festen Reihenfolge des Entwurfs (Konfigurator an Position 5 nach Leiste, Kopf, Hero, USP)', reihe);
  check(/<section class="ss-usp nur-desktop"/.test(html) && html.indexOf('class="ss-usp') < html.indexOf('id="gestalten"') && html.indexOf('id="ss-hero"') < html.indexOf('class="ss-usp'), 'USP-Leiste zwischen Hero und Konfigurator');
  // Handy-Gerüst: die neue Gestaltung gilt auf allen Breiten — Umstellung der früheren Prüfungen „Handy unverändert“ (gewollt, handy-plan.md)
  check(!/\.nur-desktop \{ display: none/.test(style) && /@media \(min-width: 701px\) \{ body\.ss \.ss-nur-handy \{ display: none !important; \} \}/.test(ss)
    && /@media \(max-width: 700px\) \{[\s\S]*body\.ss \.ss-ab-701 \{ display: none !important; \}/.test(ss),
  'Bausteine der neuen Gestaltung auch am Handy sichtbar (keine .nur-desktop-Sperre mehr); .ss-nur-handy ab 701 px aus, .ss-ab-701 bis 700 px aus');
  const links = [...html.matchAll(/<link rel="stylesheet" href="css\/([^"]+)"([^>]*)>/g)].map((m) => [m[1], m[2]]);
  const ssLinks = links.filter(([f]) => f.startsWith('startseite'));
  check(ssLinks.map(([f]) => f).join(',') === 'startseite.css,startseite-dialoge.css,startseite-szenen.css,startseite-konfigurator.css,startseite-designs.css,startseite-vertrauen.css'
    && ssLinks.every(([, a]) => !/media=/.test(a)) && !links.some(([f]) => f === 'mobile.css'),
  'Startseiten-Styles ohne media für alle Breiten, startseite-dialoge.css direkt nach startseite.css; mobile.css nicht mehr verlinkt', links);
  const kopfHtml = html.slice(0, html.indexOf('</head>'));
  check(/<link rel="preload" href="fonts\/jost-latin\.woff2" as="font" type="font\/woff2" crossorigin>/.test(kopfHtml) && /<link rel="modulepreload" href="\/js\/startseite\.js">/.test(kopfHtml)
    && /<link rel="modulepreload" href="\/js\/ss-bilder\.js">/.test(kopfHtml) && !/modulepreload" href="\/js\/(studio|mobile-home)\.js"/.test(kopfHtml)
    && !/fraunces/i.test(kopfHtml),
  'Vorladen für alle Breiten: Jost, startseite.js, ss-bilder.js; keine Preloads der alten Handy-Seite; kein Fraunces-Preload mehr (Audit 12/2026, C4)');
  // Leichte Ladeschritte (Audit 12/2026, C6/C3): Preise und Farben schon im Kopf anfordern; ohne gültige Antwort (Netz, 503 im Wartungsmodus)
  // laden cart.js und app.js wie bisher selbst. Holz-Textur erst mit der ersten Holz-Szene (auch am Desktop)
  {
    const korb = lies('public/js/cart.js'), app = lies('public/js/app.js');
    const init = korb.slice(korb.indexOf('export async function initPricing()'), korb.indexOf('function loadCart()'));
    const lc = app.slice(app.indexOf('async function loadContent()'), app.indexOf('// Matt zuerst, dann Glanz/Metallic'));
    check(/preise: json\('\/api\/pricing'\)\.then\(\(p\) => \(p && typeof p === 'object' \? \{ p, t: Date\.now\(\) \} : null\)\)\.catch\(\(\) => null\),/.test(kopfHtml)
      && /farben: json\('\/api\/colors'\)\.catch\(\(\) => null\),/.test(kopfHtml) && /const json = \(u\) => fetch\(u\)\.then\(\(r\) => \(r\.ok \? r\.json\(\) : null\)\);/.test(kopfHtml)
      && /const v = await \(globalThis\.__vorab\?\.preise \|\| null\);/.test(init) && /\} else setPricing\(await \(await fetch\('\/api\/pricing'\)\)\.json\(\)\);/.test(init)
      && /serverNow: new Date\(sn \+ Math\.max\(0, Date\.now\(\) - v\.t\)\)\.toISOString\(\)/.test(init)
      && /await Promise\.all\(\[\s*fetch\('content\.json'\)\.then\(\(r\) => r\.json\(\)\),\s*Promise\.resolve\(globalThis\.__vorab\?\.farben\)\.then\(\(f\) => f \|\| fetch\('\/api\/colors'\)\.then\(\(r\) => r\.json\(\)\)\)\.catch\(\(\) => null\),\s*\]\);/.test(lc)
      && (lc.match(/\/api\/colors/g) || []).length === 1 && !/await \(await fetch\('\/api\/colors'\)\)/.test(lc),
    'Preise und Farben aus dem Kopf (window.__vorab, Server-Uhr ab Empfang), content.json parallel; Rückfall: selbst laden wie bisher (Wartung 503)');
    check(/let woodRequested = false;/.test(app) && /new THREE\.MeshStandardMaterial\(\{ color: 0x9c7652, roughness: 0\.72 \}\)/.test(app) && !/IS_PHONE \? null : loadWoodMap\(\)/.test(app)
      && /if \(!woodRequested && cfg\.surface === 'wood'\) \{/.test(app), 'Holz-Textur auf allen Breiten erst mit der ersten Holz-Szene (Start-Szene Studio braucht sie nicht)');
  }
  // C4: Altregeln aus style.css mit var(--serif) (Preise, Aktionsleiste, Countdown) setzen auf der Startseite Jost — Fraunces lädt dort nicht mehr
  {
    const ssCss = lies('public/css/startseite.css'), ssBlock = ssCss.slice(ssCss.indexOf('body.ss {'), ssCss.indexOf('\n}\n', ssCss.indexOf('body.ss {')));
    check(/--serif: var\(--ss-jost\);/.test(ssBlock) && !/Fraunces/.test(ssCss.replace(/\/\*[\s\S]*?\*\//g, '')), 'Startseite: --serif = Jost im body.ss-Block, keine Fraunces-Regel in startseite.css');
  }
  check(/<meta name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover, interactive-widget=resizes-visual">/.test(kopfHtml)
    && ![ss, sdl, lies('public/css/startseite-konfigurator.css'), lies('public/css/startseite-szenen.css'), lies('public/css/startseite-designs.css'), lies('public/css/startseite-vertrauen.css')]
      .some((c) => /@media[^{]*max-height: 500px/.test(c.replace(/@media \(min-width: 701px\)[^{]*max-height: 500px/g, ''))),
  'Handy-Weiche nur über die Breite: Regeln für niedrige Fenster erst ab 701 px (die Bildschirmtastatur kippt ein Handy nicht), interactive-widget=resizes-visual');
  // Eine Gestaltung: der Lader importiert immer startseite.js; überschreitet die Breite die 701-px-Grenze, lädt die Seite trotzdem neu —
  // die Bedienung des Konfigurators (Reiter am Handy, alle Schritte ab 701 px) und die Vorschau-Einstellungen werden beim Laden gewählt
  const lader = html.slice(html.indexOf("import('/js/startseite.js');"), html.indexOf('</script>', html.indexOf("import('/js/startseite.js');")));
  check(/^import\('\/js\/startseite\.js'\);\s*const handy = matchMedia\('\(max-width: 700px\)'\), handyBeimLaden = handy\.matches;/.test(lader)
    && !/<script[^>]+src="\/?js\/(studio|startseite|mobile-home|surface-story)\.js"/.test(html) && !/import\([^)]*studio\.js/.test(html),
  'ein Modul für alle Breiten: startseite.js (kein studio.js, mobile-home.js, surface-story.js mehr in index.html)');
  check(/if \(handy\.matches === handyBeimLaden \|\| druck \|\| document\.querySelector\('dialog\[open\], \.stage-full'\)\) return;/.test(lader) && /location\.reload\(\);/.test(lader)
    && /\}, 300\);/.test(lader) && /addEventListener\('resize', pruefen\)/.test(lader) && /document\.addEventListener\('close', pruefen, true\)/.test(lader) && /addEventListener\('afterprint'/.test(lader)
    && !/import\('\/js\/studio\.js'\); \}/.test(lader),
  'Wechsel über 701 px: Seite lädt neu (300 ms nach der letzten Änderung, nicht bei offenem Dialog/Vollbild — dann beim Schließen —, nicht beim Drucken)');
  check(/sessionStorage\.setItem\('ovju-fassungswechsel', JSON\.stringify\(\{ t: Date\.now\(\), ziel \}\)\)/.test(lader)
    && /const ZIELE = \['ss-hero', 'konfigurator', 'ss-kacheln', 'ss-designs', 'entwuerfe', 'sets', 'ss-bewertungen', 'ss-siegel', 'ss-banner', 'ss-story',\s*'geld-verdienen', 'ss-aktion', 'ss-zuhause', 'ss-kontakt', 'ss-fuss'\];/.test(lader)
    && /if \(handy\.matches !== handyBeimLaden\) return;/.test(lader) && /sessionStorage\.getItem\('ovju-fassungswechsel'\)/.test(html.slice(0, html.indexOf('</head>')))
    && /scrollIntoView\(\{ block: 'start', behavior: 'instant' \}\)/.test(lader),
  'nach dem Neuladen zurück an den Abschnitt (jetzt jeder Abschnitt — es gibt alle in beiden Fassungen), gemerkt solange die Seite noch in ihrer Fassung stand');
  const app = lies('public/js/app.js');
  check(/addEventListener\('pagehide', \(\) => \{ if \(entwurfOffen\) entwurfSichern\(\); \}\);/.test(app) && /const entwurfMerkenJetzt = debounce\(entwurfSichern, 600\);/.test(app)
    && /if \(window\.__fassungswechsel\) return;\s*if \(code\) zeigeEntwurfHinweis/.test(app),
  'Entwurf übersteht das Neuladen (beim Verlassen sofort gesichert), danach ohne „Dein letzter Entwurf ist wieder da.“');
  const sj = lies('public/js/startseite.js');
  const plaetzeFn = sj.slice(sj.indexOf('function plaetze()'), sj.indexOf('\n}\n', sj.indexOf('function plaetze()')));
  check(/platz\.append\(el\)/.test(plaetzeFn) && !/matchMedia|createComment/.test(plaetzeFn),
    '#entwuerfe/#geld-verdienen stehen auf allen Breiten an ihrem Platz der Startseite (plaetze() ohne Breitenabfrage)');
  const frueh = kopfHtml.slice(kopfHtml.indexOf('<script>'), kopfHtml.indexOf('</script>'));
  check(!/classList\.add\('dark'\)|prefers-color-scheme/.test(frueh) && /localStorage\.removeItem\('ovju-theme'\)/.test(frueh) && /color-scheme: light/.test(ss)
    && [...kopfHtml.matchAll(/<meta name="theme-color" content="([^"]+)"/g)].every((m) => m[1] === '#ffffff') && (kopfHtml.match(/name="theme-color"/g) || []).length === 2
    && !/ohneEmoji[\s\S]{0,200}DESKTOP\.matches/.test(lies('public/js/startseite-daten.js')) && !/const DESKTOP/.test(lies('public/js/startseite-daten.js')),
  'kein Dunkelmodus auf der Startseite (kein html.dark, beide theme-color hell); gespeicherte Hell/Dunkel-Wahl wird einmal entfernt (Rechtsseiten folgen dann dem System); Texte ohne Emoji auf allen Breiten');
  const h1 = [...html.matchAll(/<h1\b[^>]*>/g)].map((m) => m[0]);
  check(h1.length === 1 && /class="ss-h1"/.test(h1[0]) && /<section class="ss-hero nur-desktop"/.test(html)
    && !/class="hero form-hero"|<header class="topbar"|id="hero-headline"|class="studio-strip"|id="(sogehts|formen|formlabor|produkte|oberflaechen|neue-muster|galerie|story|faq|theme-btn)"|class="scene-journal|class="usps-band"|class="announcement"/.test(html)
    && !/<footer>/.test(html) && (html.match(/<footer\b/g) || []).length === 1
    && /<div class="ss-alt-knoepfe" hidden><button type="button" id="account-btn">Anmelden<\/button><button type="button" id="cart-btn" aria-label="Warenkorb, 0 Artikel"><span id="cart-count">0<\/span><\/button><\/div>/.test(html)
    && !/body\.ss \.form-hero|body\.ss header\.topbar|body\.ss #story\b/.test(ss),
    'genau eine h1 (.ss-h1): die alten Abschnitte (zweite h1, Story-, FAQ-Kopie, alter Kopf und Fuß) sind aus dem HTML entfernt; nur die unsichtbaren Stellvertreter #account-btn/#cart-btn/#cart-count bleiben');
  check(/@media \(min-width: 701px\) \{ body\.ss \.mobile-bar \{ display: none !important; \} \}/.test(ss),
    'Preisleiste des Handys (#mobile-bar) nur ab 701 px aus');
  const neu = html.slice(html.indexOf('<svg class="svg-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>\n  <symbol id="ss-i-suche"'), html.indexOf('<div class="ss-alt-knoepfe"'))
    + html.slice(html.indexOf('<section class="ss-hero'), html.indexOf('<div class="ss-anker" id="gestalten"')) + html.slice(html.indexOf('<!-- ===== Desktop-Startseite: Abschnitte nach'), html.indexOf('<section id="entwuerfe"'))
    + html.slice(html.indexOf('<footer class="ss-fuss'), html.indexOf('</footer>', html.indexOf('<footer class="ss-fuss')));
  const sichtbar = neu.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
  check(neu.length > 3000 && !/\[[^\]]*\]/.test(sichtbar), 'kein Platzhalter in eckigen Klammern im sichtbaren Text der neuen Abschnitte');
  check(!/!/.test(sichtbar.replace(/&[a-z]+;/g, '')) && !/\b(beste[nrs]?|einzigartig\w*|nachhaltig\w*|umweltfreundlich\w*|klimaneutral\w*|OVJU)\b/i.test(sichtbar), 'Tonalität: keine Ausrufezeichen, Superlative, Umwelt-Schlagworte, kein „OVJU“');
  check(!/Newsletter|Apple Pay|Klarna|Mastercard|Visa|Amex|Öffnungszeiten/i.test(sichtbar) && /Überweisung \(Vorkasse\)/.test(sichtbar) && /id="ss-zahl-paypal" hidden/.test(html), 'Fuß: nur angebotene Zahlarten (PayPal erst, wenn aktiv), kein Newsletter, keine Öffnungszeiten');
  check(/<a href="\/widerruf#widerrufen">Vertrag widerrufen<\/a>/.test(neu) && ['/impressum', '/datenschutz', '/agb', '/widerruf', '/versand', '/mitmachen'].every((u) => neu.includes(`href="${u}"`)), 'Fuß: alle Rechtsseiten und „Vertrag widerrufen“');
  check(/Nicht spülmaschinengeeignet, nicht über 50&nbsp;°C/.test(neu) && /Voronoi hält kein Wasser/.test(neu) && /keine Standfestigkeit/.test(neu) && /id="ss-hersteller"/.test(neu), 'Fuß: Produkthinweise und Hersteller (GPSR)');
  check(!/Coming soon/.test(html) && !/href="\/uhren"/.test(html), 'kein Menüpunkt „Uhren – Coming soon“ in Kopf und Fuß (Audit 12/2026; /uhren bleibt erreichbar, noindex)');
  // Lampen (/lampen) — beworben: „Lampen · Neu“ im Kopf (und damit im Menü-Blatt am Handy), Hinweis „Neu · Lampenschirme aus dem
  // 3D-Drucker“ im Hero, Abschnitt „Neu bei formsam“ gleich nach den Kategorie-Kacheln, „Lampenschirme · Neu“ im Fuß; die Suche findet die
  // Seite. Der „ab“-Preis steht nur im Abschnitt, aus den Preisdaten und mit Versandhinweis; die festen Texte nennen keinen Preis und keine
  // Lieferzeit und stimmen auch, wenn Lampenschirme gerade nicht bestellbar sind.
  // Die Prüfungen gelten mit und ohne den Eintrag „Uhren“ (auf Prod gibt es ihn nicht)
  {
    const suche = lies('public/js/ss-suche.js');   // eigener Block: liest die Suche selbst (auf Prod fehlt die Uhren-Prüfung davor)
    const ohneKomm = html.replace(/<!--[\s\S]*?-->/g, '');
    const kopfL = ohneKomm.slice(ohneKomm.indexOf('<nav class="ss-nav"'), ohneKomm.indexOf('<div class="ss-entdecken">', ohneKomm.indexOf('<nav class="ss-nav"')));
    const fussL = ohneKomm.slice(ohneKomm.indexOf('id="ss-fuss-navigation"'), ohneKomm.indexOf('</ul></nav>', ohneKomm.indexOf('id="ss-fuss-navigation"')));
    const teaser = ohneKomm.slice(ohneKomm.indexOf('<section class="ss-abschnitt ss-weiss ss-lampen nur-desktop" id="ss-lampen"'), ohneKomm.indexOf('</section>', ohneKomm.indexOf('id="ss-lampen"')));
    const heroL = ohneKomm.slice(ohneKomm.indexOf('id="ss-hero"'), ohneKomm.indexOf('</section>', ohneKomm.indexOf('id="ss-hero"')));
    check(/<a href="#sets" data-ss-sets-link>Sets<\/a>\n\s*(<a href="\/uhren">[^\n]*<\/a>\n\s*)?<a href="\/lampen">Lampen <span class="ss-neu">Neu<\/span><\/a>\s*$/.test(kopfL)
      && (ohneKomm.slice(ohneKomm.indexOf('<header'), ohneKomm.indexOf('</header>')).match(/href="\/lampen"/g) || []).length === 1,
    'Lampen: Kopf „Lampen · Neu“ (.ss-neu) → /lampen, einmal, hinter „Sets“ (bzw. „Uhren“), vor „Entdecken“ — dieselbe Navigation steht am Handy im Menü-Blatt', kopfL.slice(-260));
    check(/<li><a href="\/lampen">Lampenschirme <span class="ss-neu">Neu<\/span><\/a><\/li>\n\s*<li><a href="#ss-story">/.test(fussL) && (fussL.match(/href="\/lampen"/g) || []).length === 1
      && !/Lampe[^<]*<span class="ss-bald"/.test(ohneKomm),
    'Lampen: Fuß „Lampenschirme · Neu“ vor „Über formsam“; nirgends mehr „Coming soon“ bei den Lampen');
    check(/<div class="ss-hero-text">\s*<a class="ss-hero-neu" href="\/lampen"><span class="ss-neu">Neu<\/span><span class="ss-hero-neu-text">Lampenschirme aus dem 3D-Drucker<\/span><svg class="ss-i" aria-hidden="true" focusable="false"><use href="#ss-i-pfeil"\/><\/svg><\/a>\s*<p class="ss-eyebrow">3D-gedruckt in Deutschland<\/p>\s*<h1 class="ss-h1" id="ss-hero-titel">Deine Idee\.<br>Deine Form\.<\/h1>/.test(heroL)
      && (heroL.match(/href="\/lampen"/g) || []).length === 1,
    'Lampen: Hinweis im Hero über der Dachzeile (Schild „Neu“, „Lampenschirme aus dem 3D-Drucker“, Pfeil) → /lampen; Titel und Foto bleiben Vase');
    const stelle = (x) => ohneKomm.indexOf(x);
    check(stelle('id="ss-lampen"') > stelle('id="ss-kacheln"') && stelle('id="ss-lampen"') < stelle('id="ss-designs"') && stelle('id="ss-lampen"') > stelle('id="konfigurator"')
      && stelle('id="ss-lampen"') < stelle('id="sets"') && ohneKomm.split('id="ss-lampen"').length === 2,
    'Lampen: der Abschnitt steht gleich nach den Kategorie-Kacheln (nach Hero und Konfigurator, vor „Beliebte Designs“ und Sets)');
    check(/<p class="ss-eyebrow">Neu bei <span class="nm">formsam<\/span><\/p>\s*<h2 class="ss-h2" id="ss-lampen-titel">Lampenschirme<\/h2>\s*<p class="ss-text">[^<]{60,220}<\/p>\s*<p class="ss-lampen-ab" data-lampen-ab hidden><\/p>\s*<a class="ss-btn ss-btn-primaer" href="\/lampen">Schirm gestalten<\/a>/.test(teaser)
      && (teaser.match(/<p class="ss-text">/g) || []).length === 1 && /aria-labelledby="ss-lampen-titel"/.test(teaser),
    'Lampen: Zeile „Neu bei formsam“, Titel, EIN Absatz, Preiszeile (leer und verborgen, bis die Preise da sind), Knopf „Schirm gestalten“ → /lampen');
    const bilder = [...teaser.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    check(bilder.length === 3 && bilder.every((b, i) => b.includes(`src="/lampen/img/teaser-${i + 1}-800.webp"`)
      && b.includes(`srcset="/lampen/img/teaser-${i + 1}-400.webp 400w, /lampen/img/teaser-${i + 1}-800.webp 800w"`) && / sizes="[^"]+"/.test(b)
      && b.includes('width="800" height="1000"') && b.includes('loading="lazy"') && b.includes('decoding="async"') && /alt="3D-Darstellung: [^"]{20,}"/.test(b)
      && existsSync(path.join(ROOT, `public/lampen/img/teaser-${i + 1}-800.webp`)) && existsSync(path.join(ROOT, `public/lampen/img/teaser-${i + 1}-400.webp`)))
      && /<p class="ss-lampen-hinweis">3D-Darstellungen, keine Fotos\.<\/p>/.test(teaser),
    'Lampen: drei Bilder mit srcset (400/800), festen Maßen, lazy und „3D-Darstellung“ im Alternativtext; Zeile „3D-Darstellungen, keine Fotos.“; Dateien da', bilder);
    const lampenText = (teaser + heroL.slice(heroL.indexOf('ss-hero-neu'), heroL.indexOf('</a>', heroL.indexOf('ss-hero-neu'))) + kopfL + fussL).replace(/<[^>]+>/g, ' ');
    check(!/€|Preis|Lieferzeit|Werktag|lieferbar|jetzt bestell|Bewertung|\d\s*(W|Watt)\b|genormt|jede Fassung|hitzebeständig|geprüft|sicher|\bCE\b|Foto(?!s\.)/i.test(lampenText.replace('3D-Darstellungen, keine Fotos.', ''))
      && !/noch nicht|bald|(?<!3D-)Vorschau/i.test(lampenText) && /ohne Fassung und Leuchtmittel/.test(teaser) && /3D-Vorschau/.test(teaser),
    'Lampen: in den festen Texten kein Preis, keine Lieferzeit, keine Wattzahl, keine verbotenen Wörter, kein „noch nicht bestellbar“ — der Absatz sagt: ohne Fassung und Leuchtmittel', lampenText.replace(/\s+/g, ' ').slice(0, 300));
    const szenen = lies('public/css/startseite-szenen.css');
    check(/body\.ss \.ss-lampen-in \{ display: grid; grid-template-columns: minmax\(0, 5fr\) minmax\(0, 11fr\);/.test(szenen)
      && /body\.ss \.ss-lampen-reihe \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/.test(szenen)
      && /body\.ss \.ss-lampen-bild \{ display: block; aspect-ratio: 4 \/ 5;/.test(szenen)
      && /@media \(max-width: 1023px\) \{\n  body\.ss \.ss-lampen-in \{ grid-template-columns: minmax\(0, 1fr\);/.test(szenen),
    'Lampen (CSS): Text links, drei Bilder 4:5 rechts; bis 1023 px Text über den Bildern');
    // „ab“-Preis: kleinster bestellbarer Schirm aus den Preisdaten (lampen-ab.js), mit Versandhinweis; Produkt aus → „Derzeit nicht bestellbar …“
    const { lampenAb } = await import(path.join(ROOT, 'public/js/lampen-ab.js'));
    const sb = lies('public/js/ss-bilder.js'), abFn = sb.match(/\nfunction lampenPreisAb\(\) \{[\s\S]*?\n\}/)?.[0] || '';
    const zeile = (preise, farben = []) => {
      const el = { hidden: true, innerHTML: '' };
      new Function('document', 'lampenAb', 'getPricing', 'getColors', 'fmt', 'versandHTML', `${abFn}\nlampenPreisAb();`)({ querySelectorAll: (x) => (x === '[data-lampen-ab]' ? [el] : []) }, lampenAb, () => preise, () => farben,
        (v) => `${v.toFixed(2).replace('.', ',')} €`, (o) => (o?.preis >= 39 ? 'Versandkostenfrei' : o?.kurz ? 'zzgl. Versand' : 'lang'));
      return el;
    };
    const { LAMPEN_PREIS_VORGABE } = await import(path.join(ROOT, 'public/js/lampen-produkt.js'));
    const an = zeile({ produkte: { lampe: true }, products: { lampe: LAMPEN_PREIS_VORGABE } }), aus = zeile({ produkte: { lampe: false }, products: { lampe: LAMPEN_PREIS_VORGABE } });
    check(an.hidden === false && an.innerHTML === 'ab <span class="ss-preis">44,90 €</span> <span class="ss-b-versand">Versandkostenfrei</span>' && zeile({}).hidden === true && zeile(null).hidden === true
      && aus.hidden === false && aus.innerHTML === 'Derzeit nicht bestellbar – anfragen kannst du trotzdem.'
      && (sb.match(/lampenPreisAb\(\)/g) || []).length >= 2, 'Lampen: Preiszeile „ab 44,90 € · Versandkostenfrei“ aus den Preisdaten; ohne Preisdaten verborgen, abgeschaltet „Derzeit nicht bestellbar“', [an, aus]);
    const lampenCss = ss.slice(ss.indexOf('/* ---------- Lampen (/lampen)'));
    check(ss.includes('/* ---------- Lampen (/lampen)') && /body\.ss \{ --ss-neu: #a4532f; \}/.test(lampenCss)
      && /body\.ss \.ss-neu \{ display: inline-block;[^}]*background: var\(--ss-neu\);[^}]*color: #fff;/.test(lampenCss) && /body\.ss \.ss-nav \.ss-neu \{ clip-path: inset\(-1px\); \}/.test(lampenCss)
      && /body\.ss #ss-menue-blatt \.ss-neu \{ margin-left: auto; \}/.test(lampenCss) && /body\.ss \.ss-hero-neu \{ display: inline-flex;/.test(lampenCss)
      && /@media \(min-width: 701px\) and \(max-width: 1023px\) \{[^@]*body\.ss \.ss-menue \{ left: auto; right: 0; transform: none; \}/.test(lampenCss)
      && /body\.ss \.ss-nav:has\(> a:nth-of-type\(5\)\) \{ gap: 20px; \}/.test(lampenCss),
    'Lampen (CSS): eigener Block am Ende von startseite.css — Schild .ss-neu gefüllt (#a4532f, Weiß), ohne Hover-Strich im Kopf, rechts im Menü-Blatt; Hero-Hinweis; Entdecken-Menü bis 1023 px rechtsbündig; enger bei fünf Links');
    // Kontrast des Schilds: Weiß auf #a4532f ≥ 4,5:1 (10-px-Schrift)
    const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const L = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
    const kontrast = 1.05 / (L('#a4532f') + 0.05);
    check(kontrast >= 4.5, `Lampen: Schild „Neu“ — Weiß auf #a4532f ${kontrast.toFixed(2)}:1 (≥ 4,5:1)`);
    check(suche.includes("    { titel: 'Lampenschirme', zusatz: 'Neu – Form, Oberfläche und Farbe selbst gestalten', worte: 'lampe lampen lampenschirm lampenschirme schirm schirme leuchte leuchten pendelleuchte haengelampe licht fassung e27 led neu', tun: seite('/lampen') },")
      && !/titel: 'Lampenschirme', zusatz: 'Coming soon'/.test(suche),
      'Suche: Eintrag „Lampenschirme · Neu – Form, Oberfläche und Farbe selbst gestalten“ → /lampen');
  }
  check(/<a href="#sets" data-ss-sets-link>Sets<\/a>/.test(html) && /<li data-ss-sets-link><a href="#sets">Sets<\/a><\/li>/.test(html)
    && /for \(const el of \$\$\('\[data-ss-sets-link\]'\)\) el\.hidden = !sets\.length;/.test(lies('public/js/ss-designs.js')), '„Sets“ in Kopf und Fuß nur, wenn es Sets gibt (sonst kein toter Link)');
  // Sprecherrolle (Julian, 05.12.2026): der Shop spricht als „wir“ (Julian und Chris, beide Gründer) — kein „ich/mich/mir/mein“ des Shops
  check(!/\b(ich|Ich|mich|mir|Mir|meine?[mnrs]?|Meine?[mnrs]?)\b/.test(sichtbar) && /Wir drucken deine Vase einzeln für dich/.test(sichtbar) && /Du entwirfst, wir drucken\./.test(sichtbar),
    'Sprecherrolle: der Shop spricht als „wir“ (kein „ich/mich/mir/mein“ in den neuen Abschnitten)', (sichtbar.match(/.{0,30}\b(ich|Ich|mich|mir|Mir|meine?[mnrs]?|Meine?[mnrs]?)\b.{0,30}/) || [])[0]);
  check(/body\.ss \.ss-hero-sub \{ max-width: 490px;/.test(ss) && /body\.ss \.ss-hero-text \{ max-width: min\(560px, 46vw\);/.test(ss),
    'Hero-Unterzeile 490 px breit: „Wir drucken …“ bleibt ab 1024 px zweizeilig (bei 460 px drei Zeilen, Hero bei 1024 px 27 px höher); die Textspalte begrenzt weiter 46vw');
  check(/id="ss-banner-titel">Mit persönlicher Gravur\.<\/h2>/.test(html) && !/Jetzt auch/.test(sichtbar), 'Banner ohne „Jetzt auch“ (die Gravur ist keine Neuheit)');
  check(/@media \(min-width: 1400px\) \{\s*body\.ss \.ss-kopf-in \{ grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/.test(ss) && /body\.ss \.ss-suche input \{ width: 100%; \}/.test(ss),
    'Kopf: Navigation ab 1400 px in der Seitenmitte, die Suche gibt nach');
  check(/body\.ss \.ss-kacheln:has\(\+ \.ss-designs:not\(\[hidden\]\)\) \{ padding-bottom: 8px; \}/.test(ss), 'gleicher Grund hintereinander: ein Abstand statt zweier (Kacheln → Beliebte Designs)');
  check(/body\.ss dialog \{ --serif: var\(--ss-jost\);[^}]*border-radius: var\(--ss-radius\)/.test(sdl) && /body\.ss dialog :is\(\.btn-primary, \.btn-lg\) \{ min-height: var\(--ss-knopf\)/.test(sdl)
    && !/body\.ss dialog/.test(ss.replace(/body\.ss dialog::backdrop|\/\*[\s\S]*?\*\//g, ''))
    && /^dialoge\(\);$/m.test(sj) && /for \(const root of \[\.\.\.\$\$\('dialog'\), \$\('#toast'\)\]\.filter\(Boolean\)\)/.test(sj), 'Dialoge am Desktop im Designsystem (Jost, 2 px, Knöpfe 52 px; Texte über dialoge())');
  // Prüfungsbefund: innen blieben Emoji, Pillen, Terrakotta-Links, „Bestellung eingegangen!“/„SUPER!“
  check(/body\.ss dialog \*:not\(input\[type="radio"\], input\[type="checkbox"\], \.dot\) \{ border-radius: var\(--ss-radius\); \}/.test(sdl)
    && /body\.ss dialog \{ --accent: var\(--ss-tinte\);/.test(sdl) && /body\.ss dialog :is\(a:not\(\.btn\), \.linkbtn\) \{ color: var\(--ss-tinte\);/.test(sdl)
    && /body\.ss dialog \.ci-code \{ border: 1px solid var\(--ss-rahmen\)/.test(sdl) && /body\.ss #toast \{ border-radius: var\(--ss-radius\); box-shadow: none;/.test(sdl)
    && /if \(zu\) zu\.textContent = 'Schließen';/.test(sj) && /'🗑': '<svg class="ss-i"/.test(sj),
  'Dialoge innen: alle Ecken 2 px (Bilder 0), Links und Akzent in Tinte, Code-Pille als Linie, Toast eckig, „Schließen“ statt „Super!“, Linien-Icon statt 🗑');
  const D = await import(path.join(ROOT, 'public/js/startseite-daten.js'));
  const dt = (x, knopf) => D.textOhneAusruf(D.textOhneEmoji(x), knopf);
  const faelle = [['🔖 UNX-5HB', 'UNX-5HB'], ['Noch keine Liste – leg oben deine erste an. 🎉', 'Noch keine Liste – leg oben deine erste an.'], ['Hallo, Erika! 👋', 'Hallo, Erika.'],
    ['Vase · 🍽️ Untersetzer', 'Vase · Untersetzer'], ['ℹ️ Hersteller: formsam', 'Hersteller: formsam'], ['Bestellung eingegangen!', 'Bestellung eingegangen.'], ['🕊️ Taufe', 'Taufe'],
    ['✅ Willkommen! Dein Link ist bereit.', 'Willkommen. Dein Link ist bereit.'], ['Danke! „Party!“ wartet jetzt auf meine Freigabe.', 'Danke. „Party!“ wartet jetzt auf meine Freigabe.'],
    ['↗ Teilen · ♥ 3 · ⬇ STL · © 2026', '↗ Teilen · ♥ 3 · ⬇ STL · © 2026'], ['👁 Ansehen', 'Ansehen'], [' 🔖 ', ' ']];
  const falsch = faelle.filter(([a, soll]) => dt(a) !== soll).map(([a]) => `${a} → ${dt(a)}`);
  check(!falsch.length && dt('Super!', true) === 'Super' && dt('🗑') === '', 'Dialog-Texte: Emoji weg (auch 👁/🗑 ohne FE0F, Leerraum richtig), „!“ → „.“ (Knopf: entfällt), Text in „…“ und ↗ ♥ ⬇ © bleiben', falsch);
  // Prüfungsbefund: Handy quer / niedrige Fenster — Kopf, klebende Vorschau und Preisleiste verdeckten den ganzen Konfigurator
  const sk2 = lies('public/css/startseite-konfigurator.css'), sd = lies('public/css/startseite-designs.css'), sv = lies('public/css/startseite-vertrauen.css');
  check(/--ss-kopf-oben: var\(--ss-kopf-ist, var\(--ss-kopf-hoehe\)\);/.test(ss) && /@media \(min-width: 701px\) and \(max-height: 500px\) \{\s*body\.ss \{ --ss-kopf-oben: 0px; \}\s*body\.ss \.ss-kopf \{ position: relative; \}/.test(ss)
    && ![ss, sk2, sd, sv].some((c) => /(top|scroll-margin(-top)?): [^;]*var\(--ss-kopf-h\)|100vh - var\(--ss-kopf-h\)/.test(c)),
  'niedrige Fenster ab 701 px (≤ 500 px hoch): Kopf klebt nicht; klebende Teile und Sprungziele rechnen mit --ss-kopf-oben');
  check(/@media \(min-width: 701px\) and \(max-width: 860px\) and \(max-height: 500px\) \{\s*body\.ss #konfigurator \.config-grid \{ grid-template-columns: auto minmax\(0, 1fr\);/.test(sk2)
    && /top: 24px; z-index: auto; width: calc\(\(100vh - 48px\) \* 608 \/ 700\); height: auto; aspect-ratio: 608 \/ 700;/.test(sk2)
    && /matchMedia\('\(max-width: 860px\) and \(min-height: 501px\)'\)/.test(lies('public/js/ss-konfigurator.js')) && /getPropertyValue\('--ss-kopf-oben'\)/.test(lies('public/js/ss-konfigurator.js')),
  'Handy quer ab 701 px: Vorschau (Fensterhöhe − 48 px) neben den Schritten statt klebend darüber; Preisleiste rechnet mit der neuen Lage');
  // Zweite Nachprüfung: 5-px-Streifen zwischen klebendem Kopf (111/115 px) und klebender Vorschau (116/124 px) — Kopfhöhe stimmt und wird gemessen
  check(/--ss-kopf-hoehe: 85px;/.test(ss) && /body\.ss \{[^}]*--ss-kopf-hoehe: 115px; \}/.test(ss) && /body\.ss \{[^}]*--ss-kopf-hoehe: 111px; \}/.test(ss) && !/--ss-kopf-h: 1[12][46]px/.test(ss)
    && /^function kopfHoehe\(\) \{/m.test(sj) && /document\.body\.style\.setProperty\('--ss-kopf-ist', wert\);/.test(sj) && /new ResizeObserver\(/.test(sj)
    && /addEventListener\('ss:kopf', beobachten\);/.test(lies('public/js/ss-konfigurator.js')),
  'Kopfhöhe samt Unterkante (85/115/111 px), gemessen per ResizeObserver (--ss-kopf-ist): klebende Vorschau und Sprungziele schließen ohne Streifen an');
  // Zweite Nachprüfung: Dialoge 701–980 px als Bottom-Sheet am linken Rand (style.css) — am Desktop mittig wie ab 981 px
  check(/@media \(min-width: 701px\) and \(max-width: 980px\) \{\s*body\.ss dialog \{ margin: auto; max-height: calc\(100dvh - 32px\); padding-bottom: 0; animation: none; \}\s*body\.ss dialog:not\(\.scene-lightbox\) \{ width: calc\(100vw - 48px[^}]*max-width: 440px; \}\s*body\.ss dialog::before \{ content: none; \}\s*body\.ss #foto-modal \{ max-width: 780px; \}/.test(sdl),
    'Dialoge 701–980 px mittig in ihrer Breite (kein Bottom-Sheet am linken Rand, kein Griff), 24 px vom Rand');
  // Zweite Nachprüfung: Umriss-Knöpfe in Dialogen 52 px („sonst wie Primärbutton“), auch das Schließen-Kreuz (52 × 52)
  check(/body\.ss dialog \.btn-ghost \{ min-height: var\(--ss-knopf\);/.test(sdl) && /body\.ss dialog \.btn-ghost\[id\$="-close"\] \{ min-width: var\(--ss-knopf\); padding: 0; \}/.test(sdl)
    && !/body\.ss dialog \.btn-ghost[^{]*\{[^}]*min-height: 44px/.test(sdl), 'Umriss-Knöpfe in Dialogen 52 px hoch, Schließen-Kreuz 52 × 52');
  check(/@media \(min-width: 1280px\) and \(max-width: 1399px\) \{\s*body\.ss \.ss-kopf-in \{ column-gap: 24px; \}\s*body\.ss \.ss-suche \{ width: clamp\(150px, calc\(14vw - 30px\), 200px\); \}/.test(ss),
    'Kopf 1280–1399 px: 24 px Spaltenabstand, Suche ab 150 px — der Warenkorb hält den 40-px-Rand');
  check(/@media \(max-width: 1279px\) \{[^}]*\}?\s*[^@]*body\.ss \.ss-d-sets \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); \}/.test(sd.slice(sd.indexOf('@media (max-width: 1279px)'))),
    'Sets unter 1280 px: zwei gleich breite Spalten (Text nicht mehr 304 px schmal)');
  check(/<div class="ss-b-druck" aria-hidden="true"><svg class="fs-build"/.test(html) && !/class="story-mark ss-b-druck"/.test(html)
    && /\.ss-b-druck\.ss-b-drucken > svg > use \{ animation: sm-l5 2\.68s linear \.3s backwards; \}/.test(lies('public/css/startseite-szenen.css'))
    && /@keyframes sm-l5\{/.test(lies('public/css/studio.css')) && /function druckZeichen\(\)/.test(lies('public/js/ss-bilder.js')),
    'Story: Bildzeichen wird gedruckt (Keyframes sm-* aus studio.css, Dauer 2.68s, ohne .story-mark)');
  {
    // Feinschliff: das Bildzeichen GROSS über Eyebrow und Überschrift, in Terrakotta, nur einmal in der Desktop-Story; Handy-Story unverändert
    const sz = lies('public/css/startseite-szenen.css'), story = html.slice(html.indexOf('id="ss-story"'), html.indexOf('</section>', html.indexOf('id="ss-story"')));
    check((story.match(/class="ss-b-druck"/g) || []).length === 1 && (html.match(/class="ss-b-druck"/g) || []).length === 1
      && /<div class="ss-b-story-text">\s*<!--[\s\S]*?-->\s*<div class="ss-b-druck"[^]*?<\/svg><\/div>\s*<p class="ss-eyebrow">Die Vase neu gedacht<\/p>\s*<h2 class="ss-h2" id="ss-story-titel">Schicht für Schicht, nur für dich\.<\/h2>/.test(story)
      && /body\.ss \.ss-b-druck \{ --ss-b-druck-h: clamp\(112px, 9vw, 128px\); width: calc\(var\(--ss-b-druck-h\) \* \.7899\);/.test(sz)
      && /body\.ss \.ss-b-druck svg \{ display: block; width: 100%; height: var\(--ss-b-druck-h\); fill: #c86f4a; \}/.test(sz) && /\.fs-build\{fill:#c86f4a/.test(lies('public/css/studio.css'))
      && /body\.ss \.ss-b-druck \.sm-nozzle \{ transform: scale\(1\.5\); \}/.test(sz) && !/class="story-mark/.test(html),
    'Story: Bildzeichen groß (112–128 px hoch) direkt über „Die Vase neu gedacht“, Terrakotta wie das Logo, Druckkopf zurückhaltend; nur einmal (die alte Handy-Story mit .story-mark ist entfernt)');
  }
  check(/aria-expanded="false" aria-controls="ss-entdecken-menue"/.test(html) && /role="combobox"[^>]*aria-controls="ss-suche-liste"/.test(html) && /id="ss-korb" aria-label=/.test(html), 'Kopf: Entdecken-Menü, Suche (combobox) und Warenkorb mit Namen');
  const jost = path.join(ROOT, 'public/fonts/jost-latin.woff2');
  check(existsSync(jost) && statSync(jost).size < 40000 && readFileSync(jost).subarray(0, 4).toString('latin1') === 'wOF2' && /SIL OPEN FONT LICENSE/i.test(lies('public/fonts/jost-OFL.txt')),
    'Jost selbst gehostet (woff2, < 40 KB) mit Lizenztext');
  check(!/fonts\.googleapis|fonts\.gstatic|cdn\./i.test(html + ss + lies('public/css/startseite-szenen.css')), 'keine fremden Schrift- oder CDN-Adressen');
  check(/font-family: 'Jost'[\s\S]*font-weight: 300 500/.test(ss) && /--ss-breite: 1360px/.test(ss) && /--ss-knopf: 52px/.test(ss) && /:focus-visible/.test(ss) && /prefers-reduced-motion/.test(ss), 'Designsystem: Jost 300–500, Raster 1360 px, Knöpfe 52 px, Fokus, reduzierte Bewegung');
  check(/const VERSION = 'formsam-v7'/.test(sw) && /SWR_IMAGE_PREFIXES = \[[^\]]*'\/img\/startseite\/'/.test(sw), 'Service Worker: VERSION v7 (Handy im neuen Design), /img/startseite/ stale-while-revalidate');
  {
    // Offline-Seite im neuen Design: Jost aus /fonts, Farben der Startseite, 2-px-Ecken, 52-px-Knopf in Tinte, immer hell, ohne Ausrufezeichen
    const off = (sw.match(/const OFFLINE_HTML = `([\s\S]*?)`;/) || [])[1] || '';
    check(/@font-face\{font-family:'Jost';src:url\('\/fonts\/jost-latin\.woff2'\)/.test(off) && /background:#f6f3ee/.test(off) && /color:#1c1b19/.test(off)
      && /border-radius:2px/.test(off) && /min-height:52px/.test(off) && /background:#1c1b19/.test(off) && /fill:#c86f4a/.test(off),
      'Offline-Seite im Design der Startseite (Jost, #f6f3ee/#1c1b19, 2 px, Knopf 52 px in Tinte, Bildzeichen Terrakotta)');
    check(/color-scheme:light/.test(off) && !/prefers-color-scheme/.test(off) && !/999px/.test(off) && !/Georgia|Fraunces/.test(off)
      && !/!</.test(off.replace(/<!doctype/i, '')) && /Du bist offline/.test(off) && /Erneut versuchen/.test(off),
      'Offline-Seite immer hell, ohne Pillen-Knopf und Serifenschrift, ohne Ausrufezeichen');
  }
  // Kontraste der Text-Tokens (≥ 4,5:1)
  const lum = (h) => { const c = [0, 2, 4].map((i) => parseInt(h.slice(1).slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const k = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const t = (n) => ss.match(new RegExp(`--ss-${n}: (#[0-9a-f]{6})`))?.[1];
  const paare = [['gedaempft', 'grund'], ['gedaempft', 'weiss'], ['gedaempft-band', 'greige'], ['gedaempft-band', 'wand-mitte'], ['gedaempft-band', 'studio-unten'], ['sekundaer', 'wand-dunkel'], ['tinte', 'grund']];
  const schwach = paare.filter(([a, b]) => !(t(a) && t(b) && k(t(a), t(b)) >= 4.5));
  check(!schwach.length, 'Text-Tokens ≥ 4,5:1 auf ihren Flächen', schwach);
  // Zusammenführung der vier Bereiche
  // (Handy: die Kapsel „Für Trockenblumen“ setzt seit der Handy-Fassung js/ss-handy-konfigurator.js — geprüft in test-startseite-konfigurator)
  const hk = lies('public/js/ss-handy-konfigurator.js'), sk = lies('public/js/ss-konfigurator.js'), srv = lies('server.js');
  check(/panel\.insertBefore\(det, panel\.querySelector\(':scope > \.m-angebot'\)\)/.test(hk) && !/panel\.appendChild\(det\)/.test(hk),
    'Handy: „Für Trockenblumen“ steht vor „Sonderwunsch?“, egal ob es vor oder nach initMobileShell läuft (ss-handy-konfigurator.js; „Zurücksetzen“ steht oben)');
  // Julian: die Kachel „Beliebte Designs“ führte zur Community-Galerie statt zum Karussell wie Kopf und Hero
  check(/id="ss-k-formen" data-bilder="an"/.test(html) && /<li id="ss-b-kachel-designs"><a class="ss-b-kachel" href="#ss-designs">/.test(html) && /<a class="ss-btn ss-btn-umriss" href="#ss-designs">Beliebte Designs<\/a>/.test(html)
    && /<nav class="ss-nav"[^>]*>\s*<a href="#gestalten">Vasen gestalten<\/a>\s*<a href="#ss-designs">Beliebte Designs<\/a>/.test(html),
    'Form-Kacheln mit gerenderten Mini-Vasen; Kachel „Beliebte Designs“, Hero-Knopf und Kopf → Karussell #ss-designs');
  check(/export function ohneEmoji\(el\)/.test(lies('public/js/startseite-daten.js')) && /ohneEmoji \} from '\.\/startseite-daten\.js'/.test(sk) && /\$\('#print-badge'\)/.test(sk)
    && /stage-print::before \{[^}]*background: var\(--ss-k-ampel\)/.test(lies('public/css/startseite-konfigurator.css')) && /stage-print \{ color: var\(--ss-tinte\)/.test(lies('public/css/startseite-konfigurator.css')),
    'Konfigurator am Desktop ohne farbige Emoji (Druck-Ampel: Text in Tinte, Stand im Statuspunkt)');
  // Prüfungsbefunde Konfigurator: Kachel-Höhe, Mausrad über der klebenden Vorschau, Preisleiste am Panel-Ende
  check(/const h = an && s\.hoehe \? s\.hoehe : k\.config\.height;/.test(sk) && /if \(knopf\.getAttribute\('aria-pressed'\) === 'true'\) return;/.test(sk),
    'Form-Kacheln: die gewählte zeigt die aktuelle Höhe, ein zweiter Klick darauf ändert nichts');
  check(/stage\.addEventListener\('wheel', \(e\) => \{\s*if \(e\.ctrlKey \|\| e\.metaKey \|\| stage\.classList\.contains\('stage-full'\)\) return;\s*e\.stopPropagation\(\);\s*\}, \{ capture: true, passive: true \}\)/.test(sk)
    && /Strg \+ Mausrad zum Zoomen/.test(sk), 'Mausrad über der Live-Vorschau scrollt die Seite; Zoomen mit Strg/⌘ + Rad (Hinweis angepasst)');
  check(/const an = gridSichtbar && !kaufSichtbar && endeUnten;/.test(sk) && /\.panel \.ss-k-panel-ende \{ order: 2; height: 0; margin: -36px 0 0; \}/.test(lies('public/css/startseite-konfigurator.css')),
    'Preisleiste nur, solange das Panel-Ende unter dem Bildschirm liegt (verdeckt den Produkthinweis nicht)');
  check(/if \(!spur \|\| document\.activeElement !== spur \|\| \(ev\.key !== 'Home' && ev\.key !== 'End'\)\) return;/.test(lies('public/js/ss-designs.js')), 'Karussell: Pos1/Ende auch mit Fokus auf der Spur');
  check(/!\/\^logo-\/\.test\(f\)/.test(srv.slice(srv.indexOf('async function galerieBildAuswahl'), srv.indexOf('async function galerieBildAuswahl') + 900)),
    'Bildauswahl der Galerie-Entwürfe ohne Logos von Siegeln/Presse (Kategorie logo)');
}

// ---------------------------------------------------------------------------
console.log('\n— Handy-Gerüst (bis 700 px): Token, Leiste, Kopf, Menü-Blatt, Suche, Hero, USP, Fuß');
{
  const html = lies('public/index.html'), ss = lies('public/css/startseite.css'), sz = lies('public/css/startseite-szenen.css'), sj = lies('public/js/startseite.js');
  const handy = ss.slice(ss.indexOf('Handy (bis 700 px, hoch und quer)'));
  const block = handy.slice(handy.indexOf('@media (max-width: 700px) {'));
  check(/--ss-rand: 20px; --ss-abstand: 56px;/.test(block) && /--ss-kopf-h: 56px;/.test(block) && /--ss-kopf-hoehe: 57px;/.test(block) && /--ss-leiste-h: 36px;/.test(block)
    && /--ss-ziel: 44px;/.test(block) && /@media \(max-width: 359px\) \{\s*body\.ss \{ --ss-rand: 16px; --ss-abstand: 48px; \}/.test(handy),
  'Handy-Token: Rand 20/16 px, Abstand 56/48 px, Kopf 56 (+1) px, Leiste 36 px, Ziel 44 px');
  check(/body\.ss \.ss-h1 \{ font-size: clamp\(38px, 11\.5vw, 52px\);/.test(block) && /body\.ss \.ss-h2 \{ font-size: clamp\(28px, 8\.2vw, 34px\);/.test(block)
    && /body\.ss \.ss-eyebrow \{ font-size: 11px;/.test(block) && /body\.ss \.ss-knopfreihe \{ flex-direction: column;/.test(block) && /body\.ss \.ss-chip \{ min-height: var\(--ss-ziel\); \}/.test(block)
    && /textarea\) \{ font-size: 16px; \}/.test(block) && /body\.ss \.ss-kopfzeile \{ flex-direction: column;/.test(block),
  'Grundstile Handy: H1/H2/Eyebrow, Knöpfe untereinander, Chips 44 px, Felder 16 px (kein iOS-Zoom), Kopfzeile einspaltig');
  check(/body\.ss \.ss-wischreihe \{[^}]*overflow-x: auto;[^}]*scroll-snap-type: x mandatory;[^}]*scroll-padding-inline: var\(--ss-rand\);[^}]*scrollbar-width: none;/.test(block)
    && /margin: 0 calc\(-1 \* var\(--ss-rand\)\)/.test(block) && /body\.ss \.ss-wischreihe > \* \{ flex: 0 0 var\(--ss-wisch-breite, 78%\);[^}]*scroll-snap-align: start; \}/.test(block),
  'Hilfsklasse .ss-wischreihe: waagerecht im eigenen Behälter, rastet ein, randlos, nächste Karte lugt hervor');
  check(/<span class="ss-leiste-vorn">3D-gedruckt in Deutschland <\/span><span class="ss-leiste-vorn" aria-hidden="true">·<\/span> Lieferung in <span data-lieferzeit="dativ">/.test(html)
    && /body\.ss \.ss-leiste \{ min-height: var\(--ss-leiste-h\);[^}]*white-space: nowrap; \}/.test(block) && /@media \(max-width: 499px\) \{ body\.ss \.ss-leiste-vorn \{ display: none; \} \}/.test(ss),
  'Leiste am Handy: eine Zeile (36 px); der erste Teil entfällt, wo beide nicht in eine Zeile passen (gemessen ≈ 485 px)');
  const kopf = html.slice(html.indexOf('<header class="ss-kopf'), html.indexOf('</header>', html.indexOf('<header class="ss-kopf')));
  check(/<button type="button" class="ss-icon-knopf ss-nur-handy ss-h-menue-knopf" id="ss-menue-knopf" aria-label="Menü" aria-haspopup="dialog" aria-expanded="false" aria-controls="ss-menue-blatt">/.test(kopf)
    && /<button type="button" class="ss-icon-knopf ss-nur-handy" id="ss-suche-knopf" aria-label="Suchen" aria-expanded="false" aria-controls="ss-suche-feld">/.test(kopf)
    && /<button type="button" class="ss-nur-handy ss-h-suche-zu" id="ss-suche-zu">Abbrechen<\/button>/.test(kopf) && kopf.indexOf('id="ss-menue-knopf"') < kopf.indexOf('class="ss-logo"'),
  'Kopf am Handy: Menü-Knopf (aria-haspopup/-expanded/-controls) vor dem Logo, Such-Knopf und „Abbrechen“ — alle .ss-nur-handy');
  const blatt = html.slice(html.indexOf('<dialog class="ss-h-blatt" id="ss-menue-blatt"'), html.indexOf('</dialog>', html.indexOf('id="ss-menue-blatt"')));
  check(blatt.length > 200 && html.indexOf('id="ss-menue-blatt"') > html.indexOf('</header>', html.indexOf('<header class="ss-kopf')) && /aria-labelledby="ss-menue-titel"/.test(blatt)
    && /id="ss-menue-zu" aria-label="Menü schließen"/.test(blatt) && /<div class="ss-h-blatt-nav" id="ss-menue-platz"><\/div>/.test(blatt) && /id="ss-menue-konto"/.test(blatt)
    && (html.match(/class="ss-nav"/g) || []).length === 1 && (html.match(/id="ss-entdecken-menue"/g) || []).length === 1,
  'Menü-Blatt: eigener <dialog> nach dem Kopf (Top Layer über allen Leisten), Navigation nur einmal im HTML (wird beim Öffnen hineingehängt), Konto-Zeile');
  const nav = html.slice(html.indexOf('<nav class="ss-nav"'), html.indexOf('</nav>', html.indexOf('<nav class="ss-nav"')));
  check(/<button type="button" data-open-lists>Design-Listen<\/button>/.test(nav) && /<button type="button" data-open-code="enter">Design-Code eingeben<\/button>/.test(nav)
    && !/\/uhren|Coming soon/.test(nav) && /<ul aria-label="Entdecken">/.test(nav),
  'Menü: ohne Uhren, Entdecken-Liste (benannt), data-open-lists/-code statisch im HTML (werden beim Start gebunden)');
  const fn = (name) => sj.slice(sj.indexOf(`function ${name}()`), sj.indexOf('\n}\n', sj.indexOf(`function ${name}()`)));
  const mb = fn('menueBlatt');
  check(/blatt\.showModal\(\)/.test(mb) && /platz\.append\(nav\)/.test(mb) && /heim\.insertBefore\(nav, nachbar\)/.test(mb) && /history\.pushState\(\{ \.\.\.\(history\.state \|\| \{\}\), ssMenue: 1 \}, ''\)/.test(mb)
    && /addEventListener\('popstate'/.test(mb) && /history\.back\(\)/.test(mb) && /ev\.stopImmediatePropagation\(\);/.test(mb) && /danach = \(\) => z\.click\(\)/.test(mb)
    && /classList\.add\('ss-menue-offen'\)/.test(mb) && /ev\.target === blatt/.test(mb) && /matchMedia\('\(min-width: 701px\)'\)/.test(mb),
  'Menü-Blatt: modal, Navigation hinein und zurück, Zurück-Taste über eigenen Verlaufseintrag, Abdunklung schließt, Aktion erst nach dem Schließen, ab 701 px zu');
  check(/#ss-menue-blatt #ss-entdecken-menue\[hidden\] \{ display: block !important; \}/.test(block) && /body\.ss #ss-menue-blatt \.ss-entdecken-knopf \{ display: none; \}/.test(block)
    && /body\.ss #ss-menue-blatt \{[^}]*position: fixed;[^}]*width: min\(88vw, 360px\);/.test(block) && /body\.ss\.ss-menue-offen \{ overflow: hidden; \}/.test(block)
    && /html:has\(> body\.ss:is\(\.ss-menue-offen, \.no-scroll\)\) \{ overflow: hidden; \}/.test(block)
    && /@media \(max-width: 700px\) \{\s*html:has\(> body\.ss dialog\[open\]:modal\) \{ overflow: hidden; \}/.test(lies('public/css/startseite-dialoge.css').replace(/\/\*[\s\S]*?\*\//g, ''))
    && /body\.ss \.ss-h-blatt-fuss \{\s*position: sticky; bottom: 0;/.test(block) && !/#ss-konto \{ display: none; \}/.test(ss),
  'Menü-Blatt: von links, höchstens 360 px breit, Entdecken-Liste immer offen (ihr hidden bleibt für den Desktop), Seite scrollt nicht mit (Sperre an <html>, auch hinter Bottom-Sheets und Vollbild), Konto-Zeile klebt unten, Konto auch unter 360 px im Kopf');
  const su = fn('sucheHandy');
  check(/classList\.toggle\('ss-suche-offen', an\)/.test(su) && /feld\.focus\(\)/.test(su) && /ev\.key === 'Escape'/.test(su) && /addEventListener\('blur'/.test(su)
    && /body\.ss:not\(\.ss-suche-offen\) \.ss-kopf \.ss-suche \{ display: none; \}/.test(block) && /body\.ss \.ss-suche \{\s*position: absolute; top: 100%; left: 0; right: 0;/.test(block)
    && !/ss-suche-offen|ss-menue/.test(lies('public/js/ss-suche.js')),
  'Suche am Handy: Lupe öffnet ein Feld über die volle Breite unter dem Kopf, Abbrechen/Escape/Verlassen schließen; js/ss-suche.js unverändert');
  const kw = fn('kopfWeg');
  check(/matchMedia\('\(max-width: 700px\)'\)/.test(kw) && /classList\.contains\('konf-stuck'\)/.test(kw) && /classList\.toggle\('ss-kopf-weg', neu\)/.test(kw) && /new Event\('ss:kopf'\)/.test(kw)
    && /body\.ss\.ss-kopf-weg \{ --ss-kopf-oben: 0px; \}/.test(block) && /body\.ss\.ss-kopf-weg \.ss-kopf \{ transform: translateY\(-100%\); visibility: hidden;/.test(block),
  'Kopf gleitet im angedockten Konfigurator weg (nur bis 700 px, nicht bei offenem Menü/Suche), dann unsichtbar und --ss-kopf-oben 0; meldet ss:kopf');
  check(/classList\.contains\('m-konf-out'\)/.test(kw) && /b\.classList\.toggle\('m-konf-out'/.test(lies('public/js/ss-handy-konfigurator.js')),
    'Kopf kommt unterhalb des Konfigurators zurück (body.m-konf-out, gesetzt von ss-handy-konfigurator.js) — konf-stuck bleibt dort stehen');
  // Hero: Foto statisch im HTML (LCP-Bild schon beim Lesen des HTML gefunden), am Handy eigener Ausschnitt; KI-Inszenierung gekennzeichnet
  const heroSzene = html.match(/<div class="ss-hero-szene ss-b-foto" id="ss-hero-szene">(.*?)<\/div>\n/)?.[1] || '';
  check(/^<picture><source media="\(max-width: 860px\)" srcset="\/img\/startseite\/foto-hero-schmal-480\.webp 480w, [^"]*foto-hero-schmal-1560\.webp 1560w" sizes="100vw" width="1170" height="878">/.test(heroSzene)
    && /<img class="ss-b-foto-bild" src="\/img\/startseite\/foto-hero-1440\.webp" srcset="[^"]*foto-hero-960\.webp 960w, [^"]*foto-hero-2880\.webp 2880w" sizes="\(min-width: 1441px\) 1351px, \(min-width: 1024px\) 100vw, 1000px" width="1440" height="810" alt="Drei Vasen von formsam – Twist, Fjordwelle und Voronoi – auf einem Sideboard \(KI-Inszenierung\)" fetchpriority="high" decoding="async">/.test(heroSzene)
    && !/loading="lazy"/.test(heroSzene) && /<\/picture><mark class="ki-tag ss-b-ki" aria-hidden="true">KI-Inszenierung<\/mark>$/.test(heroSzene) && !/data-ss-szene="hero"/.test(html),
    'Hero-Foto statisch im HTML (fetchpriority="high", nicht lazy, feste Maße, 960–2880 w; bis 860 px eigener 4:3-Ausschnitt 480–1560 w), gekennzeichnet „KI-Inszenierung“', heroSzene.slice(0, 300));
  check(/body\.ss \.ss-hero \{ display: block; min-height: 0; \}/.test(block) && !/\.ss-hero-szene \{/.test(block)
    && /@media \(max-width: 860px\) \{\s*body\.ss \.ss-hero-szene \{ position: relative; inset: auto; width: 100%; height: auto; aspect-ratio: 4 \/ 3; max-height: 50vh; max-height: 50svh; \}[^@]*\.ss-hero-szene \.ss-b-ki \{ inset: 12px 12px auto auto; \}/.test(sz)
    && /@media \(min-width: 701px\) and \(max-width: 860px\) \{\s*body\.ss \.ss-hero \{ display: block; min-height: 0; \}/.test(ss),
  'Hero am Handy und bis 860 px: erst das Foto als 4:3-Band (höchstens die halbe Fensterhöhe, Kennzeichnung oben rechts), dann der Text');
  check(/body\.ss \.ss-usp-liste \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/.test(block) && /body\.ss \.ss-usp-liste li \{\s*flex-direction: column;/.test(block),
    'USP am Handy: drei gleich breite Spalten, Icon über dem Text');
  check(/body\.ss \.ss-fuss-spalten \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/.test(block) && /li > :is\(a, button, \[data-kontakt-mail\]\) \{[^}]*min-height: var\(--ss-ziel\);/.test(block)
    && /body\.ss \.ss-fuss \{ padding-block: 40px calc\(24px \+ var\(--ss-unten-h, 0px\) \+ env\(safe-area-inset-bottom, 0px\)\); \}/.test(block),
  'Fuß am Handy: zwei Spalten, Zeilen ≥ 44 px, unten Platz für die feste Leiste (--ss-unten-h) und die Safe-Area');
  check(/body\.ss \.ss-fuss-spalten li > a:has\(\.ss-bald\) \{ flex-wrap: wrap;[^}]*overflow-wrap: normal;/.test(block) && /body\.ss \.ss-fuss-spalten \.ss-bald \{ margin-left: 0; white-space: nowrap; \}/.test(block),
    'Fuß am Handy: „Uhren“ und „Coming soon“ werden nicht mitten im Wort getrennt (320 px), der Hinweis rückt ganz in die nächste Zeile');
  check(/body\.ss \.ss-hero-meta \{ flex-wrap: wrap; gap: 4px 25px;[^}]*clip-path: inset\(-24px 0 -24px 0\); \}/.test(block)
    && /body\.ss \.ss-hero-meta > span:not\(\[hidden\]\) \+ span::before \{ position: absolute; left: -13px;/.test(block)
    && /body\.ss \.ss-hero-meta \.ss-b-hero-preis a \{ display: inline-block; padding-block: 14px; margin-block: -14px; \}/.test(block) && !/body\.ss \.ss-hero-meta a \{/.test(block)
    && /body\.ss \.ss-hero \.ss-hero-meta \{ display: grid; grid-template-rows: minmax\(22px, auto\) auto;/.test(block) && /body\.ss \.ss-hero-meta > :last-child \{ grid-row: 2; \}/.test(block),
    'Hero-Zeile am Handy: zwei feste Zeilen (Preis bzw. Bewertung, darunter „Made in Germany“ — kein Rutschen beim Laden), kein Trennstrich am Zeilenanfang; der 44-px-Treffer gilt nur „Versand“, nicht der Bewertungszeile');
  check(/<p class="ss-fuss-recht"><span>© <span id="ss-jahr">2026<\/span> formsam<\/span> <span class="ss-fuss-punkt" aria-hidden="true">·<\/span>/.test(html)
    && /body\.ss \.ss-fuss-recht \{ display: flex; flex-wrap: wrap; gap: 4px 22px; clip-path: inset\(-24px 0 -24px 0\); \}/.test(block) && /body\.ss \.ss-fuss-recht > \.ss-fuss-punkt \{ display: none; \}/.test(block),
    'Fuß-Zeile am Handy: „© … · Preise … · Versandinformationen“ ohne Trennpunkt am Zeilenanfang (Punkt in der Lücke, am Rand abgeschnitten)');
  check(!/theme-color|syncThemeBtn|#theme-btn/.test(lies('public/js/app.js'))
    && (html.match(/<meta name="theme-color" content="#ffffff"/g) || []).length === 2,
    'theme-color bleibt zur Laufzeit Weiß (app.js hat keinen Hell/Dunkel-Schalter mehr und fasst theme-color nicht an)');
  check(/body\.ss \.ss-unsichtbar \{ font-family: var\(--ss-inter\); \}/.test(block), 'Unsichtbare Überschriften am Handy ohne Serifenschrift — Fraunces wird dort nicht geladen');
  check(!/hero-fallback|fdm-collection\.webp|\/img\/gallery\//.test(html) && !/loadGallery|renderShowcase|productShot|\/api\/gallery/.test(lies('public/js/app.js')),
    'alte Bilder (Hero 190 KB, Showcase-Foto 186 KB) sind mit ihren Abschnitten entfernt; app.js holt keine Galerie-Fotos mehr');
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
    // Eigenes Set, dann wird einer seiner Entwürfe gelöscht: Speichern anderer Einstellungen (die Admin-Seite schickt sets immer mit) geht weiter
    const kur = d.sets[0].eintraege.map((e) => e.id);
    const eigen = [{ id: 'set002', name: 'Mein Trio', beschreibung: '', label: '', eintraege: kur, aktiv: true }];
    r = await speichern({ sets: eigen });
    check(r.status === 200, 'eigenes Set aus drei Entwürfen gespeichert', r.json?.error);
    r = await admin('POST', '/api/admin/galerie', { id: kur[0], aktion: 'loeschen' });
    check(r.status === 200, 'Galerie-Entwurf aus dem Set gelöscht', r.json);
    r = await speichern({ sets: eigen, kontakt: { telefonZeigen: false, erreichbarkeit: '' } });
    const nachLoeschen = (await req('GET', '/api/startseite')).json.sets;
    check(r.status === 200 && nachLoeschen.length === 1 && nachLoeschen[0].eintraege.length === 2, 'gelöschter Entwurf im Set blockiert das Speichern nicht; öffentlich fällt er weg (Set mit 2 Entwürfen)', [r.status, r.json?.error, nachLoeschen?.map((x) => x.eintraege.length)]);
    // „Kauf geprüft“ nur mit abgeschlossener Bestellung
    const best = (nr, abgeschlossen) => { mkdirSync(path.join(ORDERS, nr), { recursive: true }); writeFileSync(path.join(ORDERS, nr, 'order.json'), JSON.stringify({ orderId: nr, createdAt: new Date().toISOString(), status: 'neu', invoiceNo: abgeschlossen ? 'RE-2026-0001' : null, completedAt: abgeschlossen ? new Date().toISOString() : null, lines: [] })); };
    best('FS-261101-ABC124', false); best('FS-261101-ABC125', true);
    const stimme = (nr) => ({ bewertungen: { hinweis: 'Ich zeige nur Kundenstimmen, die ich anhand der Bestellnummer einer Bestellung bei formsam zugeordnet habe.', liste: [{ id: 'abc123', name: 'Anna', text: 'Schöne Vase, gut verpackt.', sterne: 4, datum: '2026-11-01', quelle: 'bestellung', bestellNr: nr, einwilligung: true }] } });
    r = await speichern(stimme('FS-261101-ABC124'));
    check(r.status === 400 && /nie abgeschlossen/.test(r.json?.error || ''), 'Kundenstimme mit nie abgeschlossener Kasse → 400 (kein Kauf)', r.json);
    r = await speichern(stimme('FS-261101-ABC125'));
    check(r.status === 200 && (await req('GET', '/api/startseite')).json.bewertungen?.geprueft === true, 'Kundenstimme mit abgeschlossener Bestellung: „Kauf geprüft“, alle geprüft', r.json?.error);
    rmSync(path.join(ORDERS, 'FS-261101-ABC125'), { recursive: true, force: true });
    r = await speichern({ ...stimme('FS-261101-ABC125'), kontakt: { telefonZeigen: false, erreichbarkeit: '' } });
    check(r.status === 200, 'Bestellung einer schon geprüften Stimme fehlt inzwischen: Speichern geht weiter', r.json?.error);
    const mitSets = await req('GET', '/uhren');
    check(mitSets.text.includes('href="/#sets"'), '/uhren: „Sets“ im Kopf, solange es Sets gibt');
    r = await speichern({ sets: [] });
    check(r.status === 200 && (await req('GET', '/api/startseite')).json.sets.length === 0 && (await req('GET', '/api/startseite')).json.social.length === 1, 'Sets [] = bewusst keine; andere Teile bleiben');
    check(!(await req('GET', '/uhren')).text.includes('href="/#sets"') && !(await req('GET', '/faq')).text.includes('href="/#sets"'), '/uhren und /faq: ohne Sets kein „Sets“ im Kopf (kein toter Link)');
    r = await speichern({ gibtsnicht: true });
    check(r.status === 400 && /unbekannter Teil/.test(r.json?.error || ''), 'unbekannter Teil → 400');
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), startseite: '{"toString":1}' });
    check(r.status === 400, 'Startseite als Text statt Objekt → 400');
    const home = await req('GET', '/');
    check(home.status === 200 && home.text.includes('id="ss-hero"') && /<link rel="canonical"/.test(home.text), 'Startseite wird ausgeliefert (mit Kopf-Ersetzungen)');
    // Auslieferung: ohne HTML-Kommentare, Skripte bytegleich, Kerninfos schon im HTML (dieselben Module wie im Browser)
    const quelle = lies('public/index.html'), skripte = (h) => [...h.matchAll(/<script\b(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/g)].map((m) => m[0]);
    const ew = await req('GET', '/entwuerfe');
    check(!home.text.includes('<!--') && !ew.text.includes('<!--') && skripte(home.text).join('\n') === skripte(quelle).join('\n') && skripte(quelle).length >= 3
      && home.text.includes('<script type="importmap">\n    { "imports": { "three": "./vendor/three.module.js" } }\n  </script>'),
      'GET / und /entwuerfe ohne HTML-Kommentare; Import-Map und Inline-Skripte bytegleich zur Quelle');
    const P = await import(path.join(ROOT, 'public/js/pricing.js'));
    P.setPricing((await req('GET', '/api/pricing')).json); P.setColors((await req('GET', '/api/colors')).json);
    const heroErwartet = `Vasen ab <span class="ss-preis">${P.fmt(P.abPreis('vase').unit)}</span> <span class="ss-b-versand">${P.versandHTML({ kurz: true })}</span>`;
    // Preis des Konfigurators ohne JS = app.js renderPrices für die Startgestaltung (geometry.js DEFAULTS, erste Form und Standardhöhe der
    // Vase, erste Farbe der Farbleiste: /api/colors, matt zuerst) — server.js KONFIGURATOR_START muss dazu passen
    const G = await import(path.join(ROOT, 'public/js/geometry.js'));
    const startPreis = async () => {
      const farben = (await req('GET', '/api/colors')).json, reihe = { matt: 0, glanz: 1, metall: 2 };
      const c = [...farben].sort((a, b) => (reihe[a.finish || 'matt'] ?? 0) - (reihe[b.finish || 'matt'] ?? 0))[0];
      const cfg = { ...G.DEFAULTS, product: 'vase', preset: Object.keys(G.PRODUCTS.vase.presets)[0], height: G.PRODUCTS.vase.defaultHeight };
      return P.fmt(P.unitPrice({ product: 'vase', saucer: false, config: cfg, color: c?.id || null, colorName: c?.name || '' }));
    };
    const konfPreisOk = (html, preis) => html.includes(`<span class="price" id="price">${preis}</span>`) && html.includes(`<span class="price" id="cta-mini-price">${preis}</span>`) && html.includes(`<b id="mb-price">${preis}</b>`);
    const preis0 = await startPreis();
    check(konfPreisOk(home.text, preis0) && /KONFIGURATOR_START = Object\.freeze\(\{ product: 'vase', preset: 'flasche', height: NORMAL_HEIGHT\.vase, width: 1, pattern: 'rippen'/.test(lies('server.js')),
      `Preis des Konfigurators ohne JS (#price, #cta-mini-price, #mb-price) = Startgestaltung wie im Browser (${preis0})`, home.text.match(/<span class="price" id="price">[^<]*<\/span>/)?.[0]);
    check(home.text.includes(`<span class="ss-b-hero-preis" id="ss-hero-preis">${heroErwartet}</span>`) && home.text.includes('<span id="ss-fuss-steuer">Endpreise, keine USt. nach § 19 UStG</span>') && !home.text.includes('Preise inkl. MwSt.')
      && home.text.includes('<span data-kontakt-mail>hallo@formsam.example</span>') && home.text.includes('href="mailto:hallo@formsam.example">hallo@formsam.example</a>') && !/data-kontakt-zeile hidden/.test(home.text)
      && /<span data-lieferzeit="dativ">5–8 Werktagen<\/span>/.test(home.text) && /<li id="ss-zahl-paypal" hidden>/.test(home.text) && /<li id="ss-t-telefon" hidden>/.test(home.text),
      'Kerninfos ohne JS: Hero „Vasen ab …“ wie pricing.js im Browser, Kleinunternehmer-Zeile (kein „inkl. MwSt.“), Kontaktadresse, Lieferzeit; PayPal und Telefon nur, wenn an', heroErwartet);
    const ldAus = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] || 'null');
    let org = ldAus(home.text)?.['@graph']?.find((x) => x['@type'] === 'OnlineStore');
    check(org && /\/#organisation$/.test(org['@id']) && org.founder?.[0]?.name === 'Paula Probe' && org.founder.length === 1 && org.contactPoint?.[0]?.email === 'hallo@formsam.example' && !org.contactPoint[0].telephone
      && JSON.stringify(org.sameAs) === '["https://www.instagram.com/formsam"]' && org.areaServed?.name === 'Deutschland' && !JSON.stringify(ldAus(home.text)).includes('"Product"'),
      'JSON-LD: OnlineStore mit founder (Inhaber laut Impressum), contactPoint (Kontaktadresse, Telefon nur mit Häkchen), sameAs (volle https-Adresse), areaServed', org);
    r = await speichern({ kontakt: { telefonZeigen: true, erreichbarkeit: 'Antwort per E-Mail meist innerhalb von zwei Werktagen' }, social: { instagram: 'https://www.instagram.com/formsam', pinterest: 'https://pin.it/7uo9qf9oR' } });
    const home2 = await req('GET', '/');
    org = ldAus(home2.text)?.['@graph']?.find((x) => x['@type'] === 'OnlineStore');
    check(r.status === 200 && home2.text.includes('<li id="ss-t-telefon">Telefon: <a id="ss-t-telefon-link" href="tel:+49301234567">+49 30 1234567</a></li>') && home2.text.includes('<li id="ss-t-erreichbar">Antwort per E-Mail meist innerhalb von zwei Werktagen</li>')
      && org?.contactPoint?.[0]?.telephone === '+49 30 1234567' && JSON.stringify(org.sameAs) === '["https://www.instagram.com/formsam"]' && home2.headers.etag !== home.headers.etag,
      'mit „Telefon zeigen“: Telefon und Erreichbarkeit im HTML und im contactPoint; Pinterest-Kurzlink nicht in sameAs; neues ETag', [r.json?.error, org?.sameAs]);
    // Aktion: Hero-Preis sinkt im HTML (gleich pricing.js), ETag wechselt; danach wieder zurück
    const jetzt = Date.now();
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), aktionen: [{ name: 'Exklusiv für Neukunden', prozent: 25, start: new Date(jetzt - 3600e3).toISOString(), ende: new Date(jetzt + 3600e3).toISOString(), produkte: 'alle', muster: [], mengenrabatt: false, aktiv: true }] });
    const home3 = await req('GET', '/');
    P.setPricing((await req('GET', '/api/pricing')).json);
    const mitAktion = `Vasen ab <span class="ss-preis">${P.fmt(P.abPreis('vase').unit)}</span>`;
    check(r.status === 200 && home3.text.includes(`id="ss-hero-preis">${mitAktion}`) && P.abPreis('vase').unit < 24.9 && home3.headers.etag !== home2.headers.etag && !/Neukunden/.test(home3.text),
      'laufende Aktion: Hero-Preis im HTML = pricing.js (reduziert), neues ETag; kein Aktionsname im HTML', [r.json?.error, mitAktion]);
    const preis3 = await startPreis();
    check(preis3 !== preis0 && konfPreisOk(home3.text, preis3) && !home3.text.includes(`id="price">${preis0}`), `laufende Aktion: Preis des Konfigurators im HTML ist der Aktionspreis (${preis3} statt ${preis0})`, home3.text.match(/<span class="price" id="price">[^<]*<\/span>/)?.[0]);
    const llms = await req('GET', '/llms.txt');
    check(llms.status === 200 && /^text\/plain; charset=utf-8/.test(llms.headers['content-type']) && /no-cache/.test(llms.headers['cache-control'] || '') && /^# formsam\n/.test(llms.text)
      && llms.text.includes(`Vasen ab ${P.fmt(24.9)} (Standardgröße 15 cm hoch`) && /Zurzeit (Aktionspreise: Vasen ab|gibt es Aktionspreise)/.test(llms.text) && !/Neukunden|Exklusiv/.test(llms.text)
      && llms.text.includes(`- Versand: ${P.versandText()}`) && /zzgl\. 4,90\s€ Versand · ab 39\s€ versandfrei/.test(llms.text) && llms.text.includes('- Preise: Endpreise, keine USt. nach § 19 UStG') && llms.text.includes('- E-Mail: hallo@formsam.example')
      && llms.text.includes('- Telefon: +49 30 1234567') && llms.text.includes('- Lieferzeit: 5–8 Werktage') && llms.text.includes('- Zahlung: Überweisung (Vorkasse)\n') && /maßgeblich sind die Angaben im Shop/.test(llms.text)
      && llms.text.includes('(https://www.formsam.com/faq)') && llms.text.includes('(https://www.formsam.com/vasen)') && !/Bewertung|Made in/.test(llms.text),
      '/llms.txt: text/plain, Preise, Versand, Steuer, Lieferzeit, Kontakt aus den Einstellungen; Aktion ohne Namen; Startseite, /vasen und FAQ verlinkt', llms.text);
    check(/^- Mengenrabatt: ab 2 gleichen Vasen −\d+ % · ab 3 −\d+ % \(nicht zusätzlich zu Aktionspreisen\)$/m.test(llms.text)
      && /^- Größe: Bis zum Volumen einer 15 cm hohen Vase mit 100 % Breite kein Größenaufschlag, darüber anteilig für das zusätzliche Material/m.test(llms.text) && !/Mehrvolumen|höher als 15 cm oder breiter/.test(llms.text),
      '/llms.txt: Aktion ohne „Mengenrabatt zusätzlich“ → Mengenrabatt „nicht zusätzlich zu Aktionspreisen“; Größenaufschlag im Wortlaut des Konfigurators (erst über dem Volumen der Standardvase)', llms.text.match(/^- (Mengenrabatt|Größe).*$/gm));
    check((await req('HEAD', '/llms.txt')).status === 200 && (await req('POST', '/llms.txt')).status !== 200, '/llms.txt: HEAD geht, POST nicht');
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), aktionen: [] });
    const home4 = await req('GET', '/');
    check(r.status === 200 && home4.headers.etag !== home3.headers.etag && home4.text.includes(`id="ss-hero-preis">Vasen ab <span class="ss-preis">${P.fmt(24.9)}</span>`), 'Aktion vorbei: Hero-Preis wieder normal, neues ETag');
    P.setPricing((await req('GET', '/api/pricing')).json);
    const llms4 = (await req('GET', '/llms.txt')).text;
    check(konfPreisOk(home4.text, preis0) && /^- Mengenrabatt: ab 2 gleichen Vasen −\d+ % · ab 3 −\d+ %$/m.test(llms4), 'Aktion vorbei: Konfigurator-Preis im HTML wieder normal; llms.txt nennt den Mengenrabatt ohne Einschränkung', llms4.match(/^- Mengenrabatt.*$/m)?.[0]);
    check(!/<loc>[^<]*\/entwuerfe<\/loc>/.test((await req('GET', '/sitemap.xml')).text), 'sitemap.xml ohne /entwuerfe (Canonical /)');
    check((await req('GET', '/fonts/jost-latin.woff2')).headers['content-type'] === 'font/woff2', 'Jost wird als font/woff2 ausgeliefert');
  } finally { await stop(); }
}
try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
