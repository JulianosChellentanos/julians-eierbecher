#!/usr/bin/env node
// formsam — Prüfung der Seite /lampen (Lampenschirme aus dem 3D-Drucker: gestalten und kaufen): Gerüst aus lib/lampen-seite.js (Kennungen
// des DOM-Vertrags, Daten als JSON, Ersatz ohne JavaScript, ehrliche Texte — mit kauf und, bei abgeschaltetem Produkt, ohne), Preis,
// Menge und „In den Warenkorb“ (public/lampen/js/seite.js, public/js/korb-speicher.js, public/js/lampen-ab.js), Formular „Fragen zu
// deinem Schirm?“ (public/lampen/js/anfrage.js: Prüfungen am Feld, kein doppeltes Absenden, schirmEintragen), Adressen (/lampen,
// Kurzadressen, Dateien unter /lampen/), Sitemap und der Weg einer Anfrage bis zur Meldung an den Shop.
//   node tools/test-lampen.mjs   → Exit 0/1
// Rechnung und Tabellen des Produkts prüft tools/test-lampen-produkt.mjs, Warenkorb und Kasse der Startseite tools/test-kasse-ui.mjs.
//
// Teil 1 ohne Server: lib/lampen-seite.js. Teil 2 ohne Server: anfrage.js mit einem kleinen Ersatz-DOM (nur was das Formular anfasst).
// Teil 3 mit eigener Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/test-lampen/, freier Port, TRUST_PROXY=1 für die Bremse je IP),
// Mails an einen Fake-SMTP in diesem Prozess, fetch für *.paypal.com ersetzt (es geht nie eine Anfrage an PayPal); das Formular aus
// Teil 2 sendet dort an die echte Schnittstelle. Firmendaten sind erfunden.
// Die Dateien der anderen Lampen-Pakete (Geometrie, Bühne, Bilder) dürfen fehlen: geprüft wird für sie nur, dass der Server sie mit dem
// richtigen Typ ausliefert, sobald sie da sind.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, renameSync, copyFileSync, unlinkSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-lampen');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const PP_LOG = path.join(DIR, 'paypal-aufrufe.log'), STUB = path.join(DIR, 'paypal-attrappe.mjs');
const ADMIN = 'test-lampen-admin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700) : ''}`);
  return false;
}

const L = await import(path.join(ROOT, 'lib/lampen-seite.js'));
const P = await import(path.join(ROOT, 'public/js/lampen-produkt.js'));
const quelle = (f) => readFileSync(path.join(ROOT, f), 'utf8');

// DOM-Vertrag (Spezifikation 4.3): Regler je mit Ausgabe „-wert“ und Zeile „-zeile“
const REGLER = ['d', 'h', 'stufen', 'anzahl', 'tiefe', 'drall', 'dichte'];
const KENNUNGEN = ['ls-konfigurator', 'ls-buehne', 'ls-licht', 'ls-modus', 'ls-formen', 'ls-oberflaechen', 'ls-farben', ...REGLER.flatMap((x) => [`ls-${x}`, `ls-${x}-wert`, `ls-${x}-zeile`]),
  'ls-zusammen', 'ls-masse', 'ls-check', 'ls-teilen', 'ls-anfragen', 'ls-meldung', 'ls-kauf-hinweis', 'ls-inspiration', 'ls-formular', 'ls-daten'];
// … und was nur da ist, solange der Schirm zu kaufen ist (kauf)
const KENNUNGEN_KAUF = ['ls-kauf', 'ls-preis-wert', 'ls-preis-summe', 'ls-preis-zusatz', 'ls-preis-klein', 'ls-lieferzeit', 'ls-mengenwahl', 'ls-weniger', 'ls-menge', 'ls-mehr', 'ls-kaufen', 'ls-kauf-grund',
  'ls-frage', 'ls-korb', 'ls-korb-zahl', 'ls-ideen-preis'];
const wieOft = (html, id) => html.split(`id="${id}"`).length - 1;
const fehlendeKennungen = (html, ids = KENNUNGEN) => ids.filter((id) => wieOft(html, id) !== 1);
const datenAus = (html) => { const m = html.match(/<script type="application\/json" id="ls-daten">([\s\S]*?)<\/script>/); return m ? { roh: m[1], wert: JSON.parse(m[1]) } : null; };
/** Sichtbarer Text des Inhalts (ohne Kopf/Fuß des Rahmens, ohne Skripte) */
const inhaltText = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>')).replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const FARBEN = [
  { id: 'salbei', name: 'Salbei', hex: '#9CAF88', finish: 'matt', aufpreis: 2.5, lieferzeit: '3 Wochen', aufAnfrage: true },
  { id: 'gold', name: 'Gold', hex: '#cba', finish: 'metall', aufpreis: 0, lieferzeit: '', aufAnfrage: false },
  { id: 'boese', name: 'A</script><img src=x onerror=alert(1)>&\u2028', hex: '#ffffff', finish: 'glanz' },
  { id: 'kaputt"><b>', name: 'Kaputte Kennung', hex: '#000000' },
  { id: 'ohnehex', name: 'Ohne Farbwert', hex: 'rot' },
];
/** kauf wie lampenKauf() im Server; die Preiswerte sind die Vorgabe */
const KAUF = { werte: { ...P.LAMPEN_PREIS_VORGABE }, lieferzeit: '5–7 Werktage', ust: 'inkl. MwSt.', versandHtml: 'zzgl. <a href="/versand" target="_blank" rel="noopener">4,90 € Versand</a> · ab 39 € versandfrei',
  hersteller: { name: 'Lampentest <GmbH>', owner: 'Test Inhaber', street: 'Teststraße 1', zip: '12345', city: 'Teststadt', land: 'Deutschland', email: 'hallo@formsam.example' } };
/** Seite wie bei abgeschaltetem Produkt (kauf fehlt); mit { kauf: KAUF } die Kaufseite */
const seite = (o = {}) => L.lampenSeite({ base: 'https://www.formsam.example', zeichen: 'M0 0h8v8z', jahr: 2026, mitSets: true, kontaktMail: 'hallo@formsam.example', farben: FARBEN, stl: true, ...o });

// ---------------------------------------------------------------------------
// Teil 1: lib/lampen-seite.js
// ---------------------------------------------------------------------------
console.log('\n— lib/lampen-seite.js: Kopf, Kennungen, Daten');
{
  const h = seite();
  const kopf = h.slice(0, h.indexOf('</head>'));
  check(kopf.includes('<meta name="robots" content="noindex, follow">') && kopf.includes('<link rel="canonical" href="https://www.formsam.example/lampen">')
    && /<title>Lampenschirme aus dem 3D-Drucker[^<]*formsam<\/title>/.test(kopf) && /<meta name="description" content="[^"]*Derzeit nicht bestellbar\."/.test(kopf), 'Kopf ohne kauf: noindex, follow · Canonical /lampen · Titel · „Derzeit nicht bestellbar“', kopf.slice(0, 600));
  const kopfK = seite({ kauf: KAUF }).split('</head>')[0];
  check(kopfK.includes('<meta name="robots" content="index, follow">') && kopfK.includes('<link rel="canonical" href="https://www.formsam.example/lampen">')
    && /<title>Lampenschirm selbst gestalten[^<]*formsam<\/title>/.test(kopfK) && /<meta name="description" content="[^"]*bestellen[^"]*"/.test(kopfK) && !/nicht bestellbar|Vorschau|noindex/.test(kopfK)
    && [...kopfK.matchAll(/<meta (?:property|name)="(?:og|twitter):[^"]*" content="([^"]*)"/g)].length > 2, 'Kopf mit kauf: index, follow · Canonical · Titel und Beschreibung ohne „Vorschau“ und „nicht bestellbar“', kopfK.slice(0, 600));
  check(kopf.includes('<link rel="stylesheet" href="/lampen/lampen.css">') && !/modulepreload|<script[^>]*\ssrc=/i.test(kopf), 'Kopf: lampen.css, three.js wird nicht vorab geladen');
  // Import-Map: genau eine, im Kopf (also vor jedem Modul), und 'three' zeigt auf dieselbe Datei, die die Bühne lädt — sonst lädt der Browser three.js doppelt
  const karten = h.match(/<script type="importmap">[\s\S]*?<\/script>/g) || [];
  let karte = null; try { karte = JSON.parse(karten[0].replace(/^<script type="importmap">|<\/script>$/g, '')); } catch { /* unten gemeldet */ }
  const ersterModul = h.search(/<script[^>]*type="module"/);
  check(karten.length === 1 && kopf.includes(karten[0]) && ersterModul > h.indexOf(karten[0])
    && karte && Object.keys(karte).join() === 'imports' && Object.keys(karte.imports).join() === 'three' && karte.imports.three === '/vendor/three.module.js'
    && existsSync(path.join(ROOT, 'public/vendor/three.module.js')), 'Kopf: Import-Map vor dem ersten Modul, three → /vendor/three.module.js', karten);
  check((h.match(/<main\b/g) || []).length === 1 && (h.match(/<h1\b/g) || []).length === 1, 'ein <main>, eine H1');
  check(fehlendeKennungen(h).length === 0 && wieOft(h, 'ls-stl') === 1, 'alle Kennungen des DOM-Vertrags genau einmal (mit STL auch #ls-stl)', fehlendeKennungen(h));
  check(REGLER.every((x) => new RegExp(`<div class="ls-regler" id="ls-${x}-zeile">\\s*<div class="ls-regler-kopf"><label for="ls-${x}">[^<]+</label><output id="ls-${x}-wert" for="ls-${x}">[^<]*</output></div>\\s*<input type="range" id="ls-${x}">\\s*</div>`).test(h)),
    'Regler: Zeile, Beschriftung, Ausgabe und input[type=range] gehören zusammen');
  check(/<button type="button" class="ls-schalter" id="ls-licht" aria-pressed="false">/.test(h)
    && /id="ls-modus" role="group" aria-label="[^"]+">\s*<button type="button" data-modus="haengend" aria-pressed="true">Hängend<\/button>\s*<button type="button" data-modus="stehend" aria-pressed="false">Stehend<\/button>/.test(h),
  'Bühne: Schalter „Licht“ (aus) und Wahl „Hängend / Stehend“ als echte Knöpfe');
  check(/<a class="btn btn-primaer" id="ls-anfragen" href="#ls-anfrage">Schirm anfragen<\/a>/.test(h) && /<section[^>]* id="ls-anfrage"/.test(h) && /<button type="button"[^>]* id="ls-teilen">/.test(h)
    && /<button type="button"[^>]* id="ls-stl">/.test(h), 'ohne kauf: „Schirm anfragen“ führt auch ohne Skript zum Formular; „Link teilen“ und „STL laden“ sind Knöpfe');
  check(/<section[^>]* id="ls-konfigurator"[^>]* data-stl="1"/.test(h), 'mit STL: data-stl="1" am Konfigurator');
  check(h.trimEnd().includes('<script type="module" src="/lampen/js/seite.js"></script>') && (h.match(/<script\b[^>]*\bsrc="[^"]*"/g) || []).filter((x) => x.includes('/lampen/')).length === 1,
    'ein Modul-Skript /lampen/js/seite.js');

  const d = datenAus(h);
  check(!!d && d.wert.stl === true && JSON.stringify(Object.keys(d.wert).sort()) === '["bilder","bilderAn","farben","kauf","stl"]' && d.wert.kauf === null, '#ls-daten: { farben, stl, bilder, bilderAn, kauf }; ohne kauf null', d?.wert);
  check(Array.isArray(d?.wert.bilder) && d.wert.bilder.every((id) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(id) && existsSync(new URL(`../public/lampen/img/${id}-600.webp`, import.meta.url))
    && existsSync(new URL(`../public/lampen/img/${id}-1200.webp`, import.meta.url))), '#ls-daten.bilder: nur Ideen, deren Bilder (-600 und -1200) wirklich bereitliegen', d?.wert.bilder);
  check(Array.isArray(d?.wert.bilderAn) && d.wert.bilderAn.every((id) => d.wert.bilder.includes(id) && existsSync(new URL(`../public/lampen/img/${id}-an-600.webp`, import.meta.url))
    && existsSync(new URL(`../public/lampen/img/${id}-an-1200.webp`, import.meta.url))) && !d.wert.bilder.some((id) => id.endsWith('-an') && d.wert.bilder.includes(id.slice(0, -3))),
    '#ls-daten.bilderAn: nur Ideen aus „bilder“, deren „Licht an“-Bilder (-an-600 und -an-1200) bereitliegen; ein „Licht an“-Bild gilt nie als eigene Idee', d?.wert.bilderAn);
  check(JSON.stringify(d?.wert.farben.map((f) => f.id)) === '["salbei","gold","boese"]', 'Farben: nur mit brauchbarer Kennung und Farbwert', d?.wert.farben);
  check(JSON.stringify(d?.wert.farben[0]) === '{"id":"salbei","name":"Salbei","hex":"#9caf88","finish":"matt"}' && d?.wert.farben[1].hex === '#ccbbaa' && d?.wert.farben[1].finish === 'metall'
    && d?.wert.farben[2].finish === 'glanz', 'Farben ohne kauf: nur id, name, hex (#rrggbb klein), finish — ohne Aufpreis, Lieferzeit, „auf Anfrage“', d?.wert.farben);
  check(d?.wert.farben[2].name === 'A</script><img src=x onerror=alert(1)>&\u2028' && !/[<>&\u2028\u2029]/.test(d.roh) && (h.match(/<\/script>/g) || []).length === (h.match(/<script\b/g) || []).length,
    'JSON im Skript maskiert (< > & U+2028): Name bleibt nach dem Lesen gleich, kein vorzeitiges </script>', d?.roh.slice(0, 300));

  const ohne = seite({ stl: false, farben: [] });
  const d2 = datenAus(ohne);
  check(wieOft(ohne, 'ls-stl') === 0 && !/data-stl=/.test(ohne) && d2?.wert.stl === false && d2.wert.farben.length === 0 && fehlendeKennungen(ohne).length === 0 && !ohne.includes('Selbst drucken'),
    'ohne STL: kein #ls-stl, kein data-stl, kein Hinweis „Selbst drucken“; alles andere bleibt', fehlendeKennungen(ohne));
  check(datenAus(L.lampenSeite())?.wert.stl === false && fehlendeKennungen(L.lampenSeite()).length === 0, 'ohne Angaben: Seite entsteht trotzdem (keine Farben, kein STL)');
}

console.log('\n— lib/lampen-seite.js: ohne JavaScript, Formular, Texte');
{
  const h = seite();
  const kopf = h.slice(0, h.indexOf('</head>'));
  const ns = h.match(/<noscript>[\s\S]*?<\/noscript>/g) || [];
  check(/<noscript><style>\.ls-nur-js\{display:none!important\}\.ls-konf>\.raster\{display:block!important\}<\/style><\/noscript>/.test(kopf), 'ohne JavaScript: .ls-nur-js ausgeblendet, Konfigurator-Abschnitt einspaltig (Stil im Kopf)');
  const konf = h.slice(h.indexOf('id="ls-konfigurator"'), h.indexOf('id="ls-ideen"'));
  check(/<noscript><div class="ls-ohne-js"><p><strong>Der Konfigurator braucht JavaScript\.<\/strong>/.test(konf) && /<div class="ls-werkbank ls-nur-js">/.test(konf),
    'Konfigurator: Hinweis im <noscript>, die leere Werkbank verschwindet');
  const anf = h.slice(h.indexOf('<section class="ls-abschnitt weiss" id="ls-anfrage"'));
  check(/<noscript><div class="ls-ohne-js"><p><strong>Das Formular braucht JavaScript\.<\/strong>[^<]*<a href="mailto:hallo@formsam\.example">hallo@formsam\.example<\/a>/.test(anf)
    && /<form class="ls-formular ls-nur-js" id="ls-formular" novalidate>/.test(anf), 'Formular: ohne JavaScript ausgeblendet, stattdessen die Kontaktadresse', ns.at(-1));
  const ohneMail = seite({ kontaktMail: '' });
  check(!ohneMail.includes('mailto:') && /Das Formular braucht JavaScript\.<\/strong>[^<]*<a href="\/impressum">/.test(ohneMail) && !ohneMail.includes('Lieber direkt?'),
    'ohne Kontaktadresse: Verweis aufs Impressum, kein leerer mailto-Link');
  check(/<input type="text" id="ls-name" name="name" required minlength="2" maxlength="80" autocomplete="name"/.test(anf)
    && /<input type="email" id="ls-email" name="email" required maxlength="254" autocomplete="email"/.test(anf)
    && /<textarea id="ls-nachricht" name="nachricht" required maxlength="3000"/.test(anf)
    && /<div class="ls-falle" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"><\/label><\/div>/.test(anf)
    && ['ls-name', 'ls-email', 'ls-nachricht'].every((id) => anf.includes(`<label for="${id}">`)), 'Felder name, email, nachricht mit Beschriftung und Grenzen wie am Server; Fallen-Feld website');
  // Datenschutz-Zeile im Wortlaut des Anfrage-Dialogs der Startseite (#anfrage-modal in public/index.html)
  const zeile = 'Wir nutzen deine Angaben nur, um deine Anfrage zu beantworten – mehr dazu in der <a href="/datenschutz#anfrage" target="_blank" rel="noopener">Datenschutzerklärung</a>.';
  check(anf.includes(zeile) && quelle('public/index.html').includes(zeile), 'Datenschutz-Zeile wortgleich mit dem Anfrage-Dialog der Startseite');
  check(/<p class="ls-form-meldung" id="ls-form-meldung" role="alert" hidden><\/p>/.test(anf) && /<div class="ls-fertig" id="ls-fertig" tabindex="-1" hidden>/.test(anf) && /<p id="ls-fertig-text" role="status"><\/p>/.test(anf)
    && /<button type="submit" class="btn btn-primaer">Anfrage senden<\/button>/.test(anf), 'Meldung (role=alert) und Bestätigung (versteckt) stehen bereit');

  const hk = seite({ kauf: KAUF }), t = inhaltText(h), tk = inhaltText(hk);
  check(/<p class="eyebrow ls-marke">Derzeit nicht bestellbar<\/p>/.test(h) && t.includes('Bestellen kannst du die Schirme gerade nicht.') && /<h2 id="ls-anfrage-titel">Schirm anfragen\.<\/h2>/.test(h),
    'Produkt aus: „Derzeit nicht bestellbar“ als Eyebrow, „Bestellen kannst du … gerade nicht“, unten „Schirm anfragen.“');
  check(/<p class="eyebrow">Lampenschirme aus dem 3D-Drucker<\/p>/.test(hk) && !/nicht bestellbar|gerade nicht|ls-marke/.test(hk) && /<h2 id="ls-anfrage-titel">Fragen zu deinem Schirm\?<\/h2>/.test(hk),
    'bestellbar: Eyebrow „Lampenschirme aus dem 3D-Drucker“, kein „nicht bestellbar“, unten „Fragen zu deinem Schirm?“');
  const tabu = [/\bCE\b|TÜV|\bVDE\b|\bGS\b|Prüfzeichen|zertifizier|geprüfte Sicherheit|\bNorm\b|genormt|normgerecht|\bDIN\b|\bEN \d/,
    /Bewertung|Sterne\b|Kundenstimm/i, /brandsicher|feuerfest|hitzebeständig|unbedenklich|\bgarantier/i, /passt auf jede/i, /\bE14\b/, /\bLumen\b|\blm\b|\bgünstig/i];
  check([t, tk].every((x) => tabu.every((re) => !re.test(x))), 'keine Prüfzeichen-/Norm-/Sicherheitsaussage, keine Bewertungen, keine Lichtmenge, kein E14 — mit und ohne kauf', tabu.filter((re) => re.test(t) || re.test(tk)).map(String));
  const geld = [/€|\bEUR\b|\bEuro\b/, /\bPreis|\bkostet\b/i, /Lieferzeit|Werktag|\bVersand/i, /Warenkorb/i];
  check(geld.every((re) => !re.test(t)), 'Produkt aus: kein Preis, keine Lieferzeit, kein Versand, kein Warenkorb', geld.filter((re) => re.test(t)).map(String));
  check([t, tk].every((x) => /\b(ich|mein|meine|meinen|mir|mich)\b/i.test(x) === false && /\bwir\b/i.test(x) && /\b(du|dir|dein|deine|deiner)\b/i.test(x) && !/\b(Sie|Ihnen|Ihr|Ihre)\b/.test(x)),
    'Wir-Form und Du-Anrede');
  check([t, tk].every((x) => x.includes('E27-Fassung mit Außengewinde') && x.includes('Schraubring') && /LED-Leuchtmittel/.test(x) && /Fassungen mit glattem Mantel passen nicht/.test(x)
    && /Die Maße haben wir von gängigen E27-Fassungen abgeleitet, einzelne Fassungen können abweichen\. Miss vor der Bestellung am besten kurz nach\. Du bist unsicher\? Frag uns , am liebsten/.test(x)),
    'Fassung und Leuchtmittel: E27 mit Außengewinde und Schraubring, nur LED, Maße abgeleitet — nachmessen oder fragen', tk.match(/Die Maße haben wir[^?]*\?[^,]*,/)?.[0]);

  // Verbotene Wörter (tmp-tests/lampen/recherche.md, „Nicht schreiben“) — im GANZEN HTML der Seite, also auch in Alternativtexten, Titeln,
  // der Skizze, Kopf und Fuß; nur Stile und Skripte (samt der Farbliste #ls-daten) bleiben außen vor. „geprüft“ und „sicher“ auch als
  // Wortteil („ungeprüft“, „Sicherheit“, „sicherlich“) — nur „unsicher“ („Du bist unsicher? Frag uns“) und „nicht sicher, ob“ bleiben frei.
  // Eine Wattzahl ist jede Zahl vor „W“ oder „Watt“ außer der Grenze des Produkts (LAMPEN_LED_WATT). „Vorschau“ gibt es nicht mehr: Der
  // Schirm ist zu kaufen (oder „derzeit nicht bestellbar“); von Probedrucken steht nichts da, weil es keine gab.
  const VERBOTEN = [['hitzebeständig', /hitzebest[aä]ndig|w[aä]rmebest[aä]ndig|hitzefest|feuerfest/i], ['geprüft', /gepr[uü]ft|getestet/i], ['sicher', /(?<!un)(?<!nicht )sicher|nicht sicher(?!, ob)/i], ['für alle LED geeignet', /f[uü]r alle LED|alle LED-/i],
    ['Wattzahl', new RegExp(`\\b(?!${P.LAMPEN_LED_WATT}\\s*(?:W|Watt)\\b)\\d+(?:[.,]\\d+)?\\s*(?:W|Watt)\\b`)], ['CE', /\bCE\b/], ['Norm als erfüllt', /genormt|normgerecht|\bNorm\b|\bDIN\b|\bIEC\b|\bEN \d/], ['passt auf jede Fassung', /passt auf (jede|alle)|jede Fassung|alle Fassungen/i],
    ['Markenname', /IKEA|HEMMA|Philips|Osram|Signify|Vossloh|Vimar|Orbitec|Bambu|Prusa|Ultimaker|Polymaker|HueForge/i], ['Geviertstrich', /—/], ['E14', /\bE14\b/],
    ['Vorschau', /(?<!3D-)Vorschau/], ['noch nicht bestellbar', /noch nicht (?:bestellbar|kaufen)|noch nicht bestellen/i], ['Preis offen', /Preis (?:noch )?offen|Preisschätzung|unverbindliche Schätzung/i], ['Material offen', /Material (?:ist )?noch offen|PETG/i],
    ['probegedruckt', /probegedruckt|Probedruck|Dauertest/i]];
  const sichtbar = (html) => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script[\s\S]*?<\/script>/g, ' ');
  for (const [name, html] of [['Kaufseite', hk], ['Kaufseite ohne STL und Kontaktadresse', seite({ kauf: KAUF, stl: false, kontaktMail: '' })], ['Kaufseite ohne Kennwerte', seite({ kauf: KAUF, masse: null })],
    ['Produkt aus', h], ['Produkt aus, ohne STL und Kontaktadresse', seite({ stl: false, kontaktMail: '' })], ['Produkt aus, ohne Kennwerte', seite({ masse: null })]]) {
    const roh = sichtbar(html), treffer = VERBOTEN.filter(([, re]) => re.test(roh)).map(([wort, re]) => `${wort}: „…${roh.slice(Math.max(0, roh.search(re) - 40), roh.search(re) + 40).replace(/\s+/g, ' ')}…“`);
    check(roh.length > 5000 && treffer.length === 0, `keines der verbotenen Wörter im HTML (${name}): ${VERBOTEN.map(([wort]) => wort).join(', ')}`, treffer);
  }
  check(VERBOTEN.every(([wort, re]) => re.test({ hitzebeständig: 'hitzebeständiger Kunststoff', geprüft: 'von uns geprüft', sicher: 'Sicherheit', 'für alle LED geeignet': 'für alle LED geeignet', Wattzahl: 'bis 9 W', CE: 'mit CE-Zeichen',
    'Norm als erfüllt': 'genormtes Maß', 'passt auf jede Fassung': 'passt auf jede Fassung', Markenname: 'wie bei IKEA', Geviertstrich: 'Licht — Schatten', E14: 'auch E14', Vorschau: 'Vorschau · bald',
    'noch nicht bestellbar': 'noch nicht bestellbar', 'Preis offen': 'Preis noch offen', 'Material offen': 'Material noch offen', probegedruckt: 'probegedruckt haben wir' }[wort]))
    && ['du bist unsicher', 'nicht sicher, ob deine Fassung passt', `höchstens ${P.LAMPEN_LED_WATT} Watt`, 'in der 3D-Vorschau'].every((x) => VERBOTEN.every(([, re]) => !re.test(x)))
    && ['sicher ist sicher', 'nicht sicher', '17 Watt', '7,5 W'].every((x) => VERBOTEN.some(([, re]) => re.test(x))),
  'Gegenprobe: jede Regel der Liste schlägt bei ihrem Beispiel an, die erlaubten Wendungen bleiben frei');

  // Kennwerte: Die Zahlen im Text kommen zur Laufzeit aus KENNWERTE der Geometrie (kein zweiter Ort im Code) — ändert sich dort ein Maß,
  // ändert sich der Text. Ohne Kennwerte (Geometrie nicht ladbar) erscheint die Seite mit denselben Sätzen ohne Zahl.
  const src = quelle('lib/lampen-seite.js');
  const GM = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href), K = GM.KENNWERTE;
  const kw = L.kennwerte();
  // dickste Wand = Wand mit dem tiefsten Relief, das eine Oberfläche wirklich anbietet (nicht die Grenze RELIEF_MAX, die keine erreicht)
  const reliefMax = Math.max(0, ...GM.OBERFLAECHEN.filter((o) => o.familie === 'relief').map((o) => o.regler?.tiefe?.max || 0));
  const wandDick = Math.max(K.WAND, reliefMax > 0 ? Math.min(K.RELIEF_MAX, K.WAND + reliefMax) : K.RELIEF_MAX, K.WAND_GITTER);
  const de = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
  check(kw && kw.loch === de(K.LOCH_D) && kw.ringD === de(K.RING_AUSSEN_D) && kw.ringDicke === de(K.RING_DICKE) && kw.bauD === de(K.BAURAUM.d) && kw.bauH === de(K.BAURAUM.h) && kw.ueberhang === de(K.UEBERHANG_MAX)
    && kw.lampeD === de(K.LEUCHTMITTEL.d) && kw.lampenEnde === de(K.FASSUNG_RAGT + K.LEUCHTMITTEL.l) && kw.wandVon === de(Math.min(K.WAND, K.RELIEF_MIN, K.WAND_GITTER)) && kw.wandBis === de(wandDick),
  'kennwerte(): Lochmaß, Ring, Bauraum, Überhang, Wandstärke und Leuchtmittel stammen aus KENNWERTE der Geometrie', kw);
  {
    // Die Spanne gilt für alle Oberflächen: Jede liegt mit ihrer dünnsten und dicksten Wand darin, und beide Enden kommen wirklich vor
    const spannen = GM.OBERFLAECHEN.map((o) => o.familie === 'durchbrochen' ? [K.WAND_GITTER, K.WAND_GITTER]
      : o.familie === 'relief' ? [K.WAND, Math.min(K.RELIEF_MAX, K.WAND + (o.regler?.tiefe?.max || 0))] : [K.WAND, K.WAND]);
    const von = Number(kw?.wandVon.replace(',', '.')), bis = Number(kw?.wandBis.replace(',', '.'));
    check(kw && L.reliefTiefe(GM.OBERFLAECHEN) === reliefMax && reliefMax > 0 && spannen.every(([a, b]) => a >= von - 1e-9 && b <= bis + 0.005)
      && spannen.some(([a]) => Math.abs(a - von) < 0.005) && spannen.some(([, b]) => Math.abs(b - bis) < 0.006)
      && L.kennwerte(K, 0).wandBis === de(Math.max(K.WAND, K.RELIEF_MAX, K.WAND_GITTER)) && L.reliefTiefe(null) === 0 && L.reliefTiefe([{ familie: 'gefaltet', regler: { tiefe: { max: 8 } } }]) === 0,
    `Wandstärke ${kw?.wandVon}–${kw?.wandBis} mm gilt für alle ${GM.OBERFLAECHEN.length} Oberflächen (dickste = Wand + tiefstes Relief ${de(reliefMax)} mm; ohne Angabe zum Relief die Grenze RELIEF_MAX)`, { von, bis, reliefMax, spannen });
  }
  const fass = inhaltText('<main' + h.slice(h.indexOf('id="ls-fassung"'), h.indexOf('id="ls-wissen"')) + '</main>'), wiss = inhaltText('<main' + h.slice(h.indexOf('id="ls-wissen"'), h.indexOf('id="ls-anfrage"')) + '</main>');
  const dl = h.match(/<dl class="ls-ringmasse">[\s\S]*?<\/dl>/)?.[0] || '';
  check(kw && (dl.match(/<div><dt>[^<]+<\/dt><dd>[^<]+ mm<\/dd><\/div>/g) || []).length === 3 && dl.includes(`<dt>Loch, glatt</dt><dd>${kw.loch} mm</dd>`) && dl.includes(`<dt>Ring außen</dt><dd>${kw.ringD} mm</dd>`)
    && dl.includes(`<dt>Ringdicke</dt><dd>${kw.ringDicke} mm</dd>`) && h.indexOf(dl) > h.indexOf('id="ls-fassung-titel"') && h.indexOf(dl) < h.indexOf('<ol class="ls-schritte"'),
  `Fassung: Maße des Rings als Liste (Loch ${kw?.loch} mm, außen ${kw?.ringD} mm, ${kw?.ringDicke} mm dick) zwischen Einleitung und Schritten`, dl);
  check(kw && fass.includes(`Das Gewinde misst außen etwa ${kw.gewinde} mm, das Loch im Ring ${kw.loch} mm.`) && Number(kw.loch.replace(',', '.')) > Number(kw.gewinde) && /etwa \d+ mm/.test(fass),
    'Fassung: Gewinde „etwa“ und Lochmaß stehen nebeneinander — das Loch ist größer als das Gewinde');
  check(kw && wiss.includes(`bis ${kw.lampeD} mm dick und ${kw.lampeL} mm lang`) && kw.lampeL === de(K.LEUCHTMITTEL.l) && wiss.includes(`unter etwa ${kw.lampenEnde} mm Höhe`) && wiss.includes(`je nach Oberfläche etwa ${kw.wandVon} bis ${kw.wandBis} mm stark`)
    && wiss.includes(`Keine Fläche und keine Kante hängt mehr als ${kw.ueberhang}° über.`) && wiss.includes(`Mehr als ${kw.bauD} mm Durchmesser und ${kw.bauH} mm Höhe gehen nicht`),
  `Gut zu wissen: Leuchtmittel (${kw?.lampeD} × ${kw?.lampeL} mm, ab ${kw?.lampenEnde} mm Schirmhöhe verdeckt), Wand ${kw?.wandVon}–${kw?.wandBis} mm, Überhang ${kw?.ueberhang}°, größte Maße ${kw?.bauD} × ${kw?.bauH} mm`, wiss);
  // andere Kennwerte → anderer Text (nichts ist fest eingetragen); unbrauchbare Kennwerte → keine halben Angaben
  const anders = L.kennwerte({ ...K, LOCH_D: 41.5, BAURAUM: { d: 200, h: 180 }, UEBERHANG_MAX: 40 }), hAnders = inhaltText(seite({ masse: anders }));
  check(anders && anders.loch === '41,5' && hAnders.includes('<dd>') === false && hAnders.includes('Loch im Ring 41,5 mm') && hAnders.includes('Mehr als 200 mm Durchmesser und 180 mm Höhe gehen nicht') && hAnders.includes('mehr als 40° über')
    && !new RegExp(`\\b${kw.bauD} mm`).test(hAnders), 'geänderte Kennwerte erscheinen im Text (Probe: Loch 41,5 mm, Bauraum 200 × 180 mm, 40°)', anders);
  check(L.kennwerte(null) === null && L.kennwerte({}) === null && L.kennwerte({ ...K, LOCH_D: undefined }) === null && L.kennwerte({ ...K, LOCH_D: 39 }) === null && L.kennwerte({ ...K, BAURAUM: { d: 240 } }) === null,
    'kennwerte(): fehlt ein Wert oder passt er nicht (Loch nicht größer als das Gewinde) → null, also keine halben Angaben');
  // „50 °C“ ist eine Angabe zum Material (PLA), kein Maß des Schirms — sie bleibt auch ohne Kennwerte stehen
  const hOhne = seite({ masse: null }), tOhne = inhaltText(hOhne).replace('etwa 50 °C', '');
  check(fehlendeKennungen(hOhne).length === 0 && !/\d\s*(mm|cm|°)/.test(tOhne.replace(/\b3D\b/g, '')) && !hOhne.includes('ls-ringmasse') && !/glattes Loch,/.test(hOhne)
    && tOhne.includes('In niedrigen Schirmen schaut es unten ein Stück heraus') && tOhne.includes('Nichts hängt zu weit über') && (hOhne.match(/<div class="ls-wissen-punkt">/g) || []).length === (h.match(/<div class="ls-wissen-punkt">/g) || []).length,
  'ohne Kennwerte: dieselbe Seite ohne Maße (keine Zahl mit mm, cm oder Grad), keine leere Maßliste', tOhne.match(/\d\s*(mm|cm|°)/)?.[0]);
  check((src.match(/KENNWERT/g) || []).length >= 3 && !/\b\d{2,3}(,\d+)?\s*(mm|°(?!C)|Watt)/.test(src.slice(src.indexOf('export function lampenSeite')).replace('etwa 50 °C', '')) && /await import\('\.\.\/public\/lampen\/js\/lampen-geometrie\.js'\)/.test(src),
    'Quelle: Stellen mit „KENNWERT“ markiert, im Text der Seite steht keine Zahl fest (alles aus der Geometrie, zur Laufzeit geladen)', src.slice(src.indexOf('export function lampenSeite')).replace('etwa 50 °C', '').match(/\b\d{2,3}(,\d+)?\s*(mm|°(?!C)|Watt)/)?.[0]);
  // Gut zu wissen: Inhalt nach der Recherche („Für die Texte“) — nur der Schirm, nur LED bis zur Grenze, PLA nur für drinnen, nicht flammhemmend
  const titelVon = (html) => [...html.matchAll(/<div class="ls-wissen-punkt"><h3>([^<]+)<\/h3><p>/g)].map((m) => m[1]);
  const wissK = inhaltText('<main' + hk.slice(hk.indexOf('id="ls-wissen"'), hk.indexOf('id="ls-anfrage"')) + '</main>');
  const titel = titelVon(h), titelK = titelVon(hk);
  check(titel.join(' · ') === `Nur der Schirm · Nur LED bis ${P.LAMPEN_LED_WATT} Watt · PLA, nur für drinnen · Platz und Luft · Hell leuchtet, dunkel lenkt · Offene Muster · Schicht für Schicht · Ohne Stützen druckbar · Selbst drucken`
    && titelVon(seite({ stl: false })).length === titel.length - 1, 'Gut zu wissen, Produkt aus: neun Punkte, ohne STL acht', titel);
  check(titelK.join(' · ') === titel.join(' · ').replace('Nur der Schirm · ', 'Nur der Schirm · Was er kostet · ').replace('Selbst drucken', 'Für dich gedruckt · Selbst drucken')
    && titelVon(seite({ kauf: KAUF, stl: false })).length === titelK.length - 1, 'Gut zu wissen, bestellbar: dazu „Was er kostet“ und „Für dich gedruckt“', titelK);
  // Bleibt in der letzten Zeile ein Punkt allein (3 bzw. 2 Spalten), nimmt er die ganze Breite ein — die Regeln dafür stehen in lampen.css
  check(/@media \(min-width:1024px\)\{\.ls-wissen-punkt:last-child:nth-child\(3n\+1\)\{grid-column:1\/-1\}/.test(quelle('public/lampen/lampen.css'))
    && /@media \(min-width:641px\) and \(max-width:1023px\)\{\.ls-wissen-punkt:last-child:nth-child\(odd\)\{grid-column:1\/-1\}/.test(quelle('public/lampen/lampen.css')),
  'Gut zu wissen: ein einzelner letzter Punkt läuft über die ganze Breite (3 und 2 Spalten)');
  const WISSEN = ['Du bekommst den Lampenschirm. Fassung, Kabel und Leuchtmittel gehören nicht dazu.', `ein LED-Leuchtmittel mit E27-Sockel und höchstens ${P.LAMPEN_LED_WATT} Watt`, 'Glüh- und Halogenlampen werden für gedruckten Kunststoff zu heiß.',
    'Die Grenze haben wir bewusst niedrig angesetzt.', 'Das Leuchtmittel darf den Schirm nicht berühren.', 'Dein Schirm besteht aus PLA', 'Er ist nicht flammhemmend und kann sich ab etwa 50 °C verformen.', 'nur in trockenen Innenräumen',
    'Jeder Schirm bleibt unten offen, viele auch oben neben der Fassung.', 'ohne Stützen drucken lässt', 'ist unsere Einschätzung, keine Messung.'];
  check([wiss, wissK].every((x) => WISSEN.every((w) => x.includes(w)) && !/warme Luft|abziehen|wärmefest|hitzebeständig|ausprobiert|gemessen/i.test(x)),
    'Gut zu wissen: nur der Schirm, LED-Grenze ohne Messbehauptung, PLA nur für drinnen, nicht flammhemmend, „ohne Stützen“ als Rechnung', WISSEN.filter((x) => !wissK.includes(x)));
  {
    // Kaufseite: was der Preis abbildet, Lieferzeit samt „einzelne Farben können abweichen“, Widerruf als Verweis auf die Belehrung
    const fuerDich = hk.match(/<h3>Für dich gedruckt<\/h3><p>([\s\S]*?)<\/p>/)?.[1] || '';
    check(/Der Preis richtet sich nach Form, Größe und Oberfläche/.test(wissK) && /Manche Farben kosten etwas mehr/.test(wissK) && fuerDich.includes('erst nach deiner Bestellung') && fuerDich.includes('Lieferzeit: 5–7 Werktage. Bei einzelnen Farben kann sie abweichen')
      && /in der Regel vom Widerrufsrecht ausgenommen/.test(fuerDich) && fuerDich.includes('<a href="/widerruf">Widerrufsbelehrung</a>') && !/\d+,\d\d/.test(wissK),
    'Kaufseite: „Was er kostet“ ohne Betrag, „Für dich gedruckt“ mit Lieferzeit und Verweis auf die Widerrufsbelehrung', fuerDich);
  }
  // Dunkle Farben: Licht fällt „nur aus der Öffnung“ — gibt es durchbrochene Oberflächen (zur Laufzeit aus OBERFLAECHEN gelesen), auch durch die Lücken
  {
    const O = (await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href)).OBERFLAECHEN || [];
    const offen = O.some((o) => o?.familie === 'durchbrochen'), satz = (x) => inhaltText(x).match(/Dunkle Farben[^.]*\./)?.[0];
    check(satz(seite({ durchbrochen: false })) === 'Dunkle Farben lassen kaum Licht durch – es fällt dann nur aus der Öffnung.'
      && satz(seite({ durchbrochen: true })) === 'Dunkle Farben lassen kaum Licht durch – es fällt dann nur aus der Öffnung und bei durchbrochenen Mustern durch die Lücken.'
      && satz(h) === satz(seite({ durchbrochen: offen })) && satz(hk) === satz(h), `Gut zu wissen: Satz zu dunklen Farben folgt dem Katalog (durchbrochene Oberflächen: ${offen ? 'ja' : 'nein'})`, satz(h));
  }
  const skizze = h.match(/<svg class="ls-skizze-bild"[\s\S]*?<\/svg>/)?.[0] || '';
  check(/role="img"/.test(skizze) && /aria-labelledby="ls-skizze-titel ls-skizze-text"/.test(skizze) && /<title id="ls-skizze-titel">/.test(skizze) && /<desc id="ls-skizze-text">/.test(skizze)
    && ['Schraubring', 'Ring des Schirms', 'Fassung E27', `<text x="238" y="190">glattes Loch, ${kw?.loch} mm</text>`, `dem glatten Loch von ${kw?.loch} mm`].every((x) => skizze.includes(x)),
    'Skizze der Fassung: SVG mit Titel, Beschreibung und Beschriftung, das Lochmaß unter „Ring des Schirms“ und in der Beschreibung');
  check((h.match(/<ol class="ls-schritte"[\s\S]*?<\/ol>/)?.[0].match(/<li>/g) || []).length === 3 && ['Schraubring ab', 'Schirm aufsetzen', 'Schraubring fest'].every((x) => h.includes(`<h3>${x}</h3>`)), 'drei Schritte: Schraubring ab · Schirm aufsetzen · Schraubring fest');
  // Bild im Einstieg: das vorgerenderte, sobald es da ist — bis dahin die Zeichnung (nie ein kaputtes Bild)
  const heroDa = existsSync(path.join(ROOT, 'public/lampen/img/hero-1600.webp'));
  const heroKlein = existsSync(path.join(ROOT, 'public/lampen/img/hero-800.webp'));
  const bild = h.match(/<figure class="ls-einstieg-bild">([\s\S]*?)<\/figure>/)?.[1] || '';
  check(!heroDa || (/<img src="\/lampen\/img\/hero-1600\.webp"[^>]* alt="3D-Darstellung: [^"]+"[^>]* fetchpriority="high"/.test(bild) && !/\bFoto\b/.test(bild.match(/alt="([^"]*)"/)?.[1] || '')
    && /<figcaption class="ls-bildhinweis">3D-Darstellung<\/figcaption>/.test(bild) && !/loading="lazy"/.test(bild)
    && (heroKlein ? /srcset="\/lampen\/img\/hero-800\.webp 800w, \/lampen\/img\/hero-1600\.webp 1600w" sizes="[^"]+"/.test(bild) : !/srcset=/.test(bild))),
    'Einstieg: Bild ehrlich als 3D-Darstellung benannt (alt und sichtbarer Hinweis), mit Vorrang geladen, kleine Fassung im srcset nur, wenn sie da ist', bild.slice(0, 500));
  check(heroDa ? /<img src="\/lampen\/img\/hero-1600\.webp"[^>]* alt="[^"]+"[^>]* width="1600" height="1200"/.test(bild) && h.includes('og:image" content="https://www.formsam.example/lampen/img/hero-1600.webp')
    : /^\s*<svg[^>]* aria-hidden="true"/.test(bild) && !bild.includes('<img'), `Einstieg: ${heroDa ? 'vorgerendertes Bild mit festen Maßen (auch als og:image)' : 'Zeichnung, solange hero-1600.webp fehlt'}`, bild.slice(0, 200));
}

console.log('\n— public/lampen/lampen.css');
{
  const css = quelle('public/lampen/lampen.css');
  const h = seite({ kauf: KAUF });
  const klassen = [...new Set((h.slice(h.indexOf('<main'), h.indexOf('</main>')).match(/class="[^"]*"/g) || []).flatMap((c) => c.slice(7, -1).split(/\s+/)).filter((c) => c.startsWith('ls-')))];
  // Klassen ohne eigene Regel sind erlaubt, wenn sie nur als Anker dienen
  const nurAnker = new Set(['ls-konf', 'ls-einstieg-text', 'ls-anfrage-text', 'ls-anfrage-form', 'ls-familien', 'ls-buehne-spalte', 'ls-bedienung', 'ls-nur-js', 'ls-formular', 'ls-fassung-text', 'ls-form-knopf']);
  const ohneRegel = klassen.filter((c) => !new RegExp(`\\.${c}(?![\\w-])`).test(css));
  check(klassen.length > 40 && ohneRegel.every((c) => nurAnker.has(c)), 'jede Klasse des Gerüsts ist gestaltet', ohneRegel.filter((c) => !nurAnker.has(c)));
  const bausteine = ['.ls-kachel', '.ls-kachel-bild', '.ls-kachel-name', '.ls-kachel[aria-pressed="true"]', '.ls-familie', '.ls-farbe', '.ls-farbe-feld', '.ls-farbe-name', '.ls-farbe[aria-pressed="true"]', '.ls-regler-hinweis',
    '.ls-check[data-zustand="gut"]', '.ls-check[data-zustand="hinweis"]', '.ls-check-titel', '.ls-idee', '.ls-idee-bild', '.ls-idee-an', '.ls-idee-name', '.ls-idee-satz', '.ls-bildhinweis', '.ls-kachel-form', '.ls-feld-fehler', '.ls-schalter[aria-pressed="true"]',
    '.ls-wahl button[aria-pressed="true"]', '.ls-buehne-rahmen[data-licht="an"]', '.ls-buehne > canvas', '--ls-fuell', '--sw'];
  check(bausteine.every((x) => css.includes(x)), 'Bausteine für die Bedienung (Kacheln, Familien, Farbfelder, Regler, Druck-Check, Ideen, Schalter) sind gestaltet', bausteine.filter((x) => !css.includes(x)));
  // Ideen-Karten: „Licht an“ nur mit Maus (hover: hover) oder sichtbarem Tastaturfokus, weich überblendet — ohne Bewegung, wenn das System darum bittet
  check(/\.ls-idee-bild img\.ls-idee-an\{opacity:0;transition:opacity [^}]*\}/.test(css) && /@media \(hover:hover\)\{[^@]*\.ls-idee:hover \.ls-idee-an\.ist-da\{opacity:1\}/.test(css)
    && /\.ls-idee:focus-visible \.ls-idee-an\.ist-da\{opacity:1\}/.test(css) && !/(^|[},])\s*\.ls-idee:hover \.ls-idee-an[^{]*\{opacity:1\}/m.test(css.replace(/@media \(hover:hover\)\{[^@]*?\}\}/g, ''))
    && /@media \(prefers-reduced-motion:reduce\)\{[^@]*\.ls-idee-bild img\.ls-idee-an\{transition:none\}/.test(css),
    'Ideen-Karten: „Licht an“-Bild liegt unsichtbar darüber, erscheint nur bei (hover: hover) oder :focus-visible; mit „weniger Bewegung“ ohne Überblendung');
  const kopfKommentar = css.slice(0, css.indexOf('*/'));
  check(['ls-kachel', 'ls-kachel-bild', 'ls-familie', 'ls-farbe', 'ls-farbe-feld', '--sw', 'data-finish', '--ls-fuell', 'data-zustand', 'ls-idee', 'ls-idee-bild', 'ls-regler-hinweis', 'aria-pressed'].every((x) => kopfKommentar.includes(x)),
    'Kopfkommentar beschreibt Markup und Zustände für das Skript');
  check(css.includes('main [hidden]{display:none!important}') && /prefers-reduced-motion/.test(quelle('lib/seiten.js')) && !/@import|url\(\s*["']?https?:/.test(css), '[hidden] blendet sicher aus; keine fremden Adressen im CSS');
  check(/max-height:50vh/.test(css) && /--ls-bh:46vh/.test(css) && /@media \(min-width:1024px\)[^{]*\{[\s\S]*?grid-template-columns:minmax\(0,1fr\) clamp\(420px,32vw,460px\)/.test(css),
    'Bühne: am Handy 46 % der Fensterhöhe und nie mehr als die Hälfte; ab 1024 px Bedienung 420–460 px breit');
  const auf = (css.match(/\{/g) || []).length, zu = (css.match(/\}/g) || []).length;
  check(auf === zu && auf > 150, 'Klammern ausgeglichen', [auf, zu]);
}

// ---------------------------------------------------------------------------
// Kaufen, ohne Server: Kaufkasten der Seite (kauf), Preis je Reglerstufe, Ideen, Position im Warenkorb, Farbe auf Anfrage, Produkt aus
// ---------------------------------------------------------------------------
console.log('\n— Kaufen: Kaufkasten, Steuer und Versand, Hersteller (lib/lampen-seite.js)');
{
  const h = seite({ kauf: KAUF }), d = datenAus(h)?.wert, t = inhaltText(h);
  check(fehlendeKennungen(h, [...KENNUNGEN, ...KENNUNGEN_KAUF, 'ls-stl']).length === 0 && KENNUNGEN_KAUF.every((id) => wieOft(seite(), id) === 0),
    `Kaufseite: dazu ${KENNUNGEN_KAUF.length} Kennungen des DOM-Vertrags genau einmal — bei abgeschaltetem Produkt keine davon`, fehlendeKennungen(h, [...KENNUNGEN, ...KENNUNGEN_KAUF]));
  check(JSON.stringify(d.kauf) === JSON.stringify({ werte: KAUF.werte, lieferzeit: KAUF.lieferzeit }) && !datenAus(h).roh.includes('Teststraße'), '#ls-daten.kauf = { werte, lieferzeit } — mehr geht nicht an den Browser', d.kauf);
  check(JSON.stringify(d.farben[0]) === '{"id":"salbei","name":"Salbei","hex":"#9caf88","finish":"matt","aufpreis":2.5,"aufAnfrage":true,"lieferzeit":"3 Wochen"}'
    && JSON.stringify(d.farben[1]) === '{"id":"gold","name":"Gold","hex":"#ccbbaa","finish":"metall","aufpreis":0,"aufAnfrage":false,"lieferzeit":""}' && d.farben[2].aufpreis === 0 && d.farben[2].aufAnfrage === false,
  'Farben mit kauf: dazu aufpreis, aufAnfrage, lieferzeit', d.farben);

  // „Ab“-Preis im Einstieg = günstigster bestellbarer Schirm (lampen-ab.js), mit Steuer und Versand
  const { lampenAb } = await import(pathToFileURL(path.join(ROOT, 'public/js/lampen-ab.js')).href);
  const p = { produkte: { lampe: true }, products: { lampe: KAUF.werte } }, preise = P.lampenKleinste().map((c) => P.lampenPreis(c, KAUF.werte));
  check(lampenAb(p, FARBEN) === Math.min(...preise) && lampenAb(p) === Math.min(...preise) && Math.min(...preise) === 44.9, '„ab“: kleinster Preis über alle Formen und Oberflächen = 44,90 €', lampenAb(p, FARBEN));
  check(lampenAb(p, [{ id: 'a', aufpreis: 3 }, { id: 'b', aufpreis: 1.5 }, { id: 'c', aufpreis: 0, aufAnfrage: true }, { id: 'd', aufpreis: 0, active: false }]) === 46.4,
    '„ab“: mit dem kleinsten Aufpreis der Farben, die sich gleich bestellen lassen (auf Anfrage und inaktiv zählen nicht)');
  check([[null], [{}], [{ ...p, produkte: { lampe: false } }], [{ ...p, produkte: {} }], [{ ...p, products: {} }], [{ ...p, products: { lampe: {} } }]].every(([x]) => lampenAb(x, FARBEN) === null), '„ab“: Produkt aus oder ohne Preiswerte → null');
  const ab = h.match(/<p class="ls-ab">[\s\S]*?<\/p>/)?.[0] || '';
  check(ab.replace(/\u00a0/g, ' ') === `<p class="ls-ab">Ab <strong>44,90 €</strong> <span class="ls-klein">inkl. MwSt. · ${KAUF.versandHtml}</span></p>`, 'Einstieg: „Ab 44,90 €“ mit Steuer und Versand daneben', ab);
  const nurAnfrage = seite({ kauf: KAUF, farben: [FARBEN[0]] });
  check(fehlendeKennungen(nurAnfrage, KENNUNGEN_KAUF).length === 0 && /class="ls-ab"/.test(nurAnfrage), 'gibt es nur Farben auf Anfrage, entsteht die Seite trotzdem');

  // Kaufkasten: Reihenfolge, Hinweise, Menge, kein Live-Bereich am Preis
  const fazit = h.slice(h.indexOf('<div class="ls-fazit"'), h.indexOf('</section>', h.indexOf('<div class="ls-fazit"')));
  const folge = ['ls-check', 'ls-kauf', 'ls-preis-wert', 'ls-preis-summe', 'ls-preis-zusatz', 'ls-preis-klein', 'ls-lieferzeit', 'ls-mengenwahl', 'ls-kaufen', 'ls-anfragen', 'ls-kauf-grund', 'ls-kauf-hinweis', 'ls-meldung', 'ls-teilen', 'ls-frage'];
  check(folge.every((id, n) => fazit.includes(`id="${id}"`) && (!n || fazit.indexOf(`id="${id}"`) > fazit.indexOf(`id="${folge[n - 1]}"`))), `Reihenfolge: ${folge.join(' → ')}`, folge.map((id) => fazit.indexOf(`id="${id}"`)));
  check(fazit.includes(`<p class="ls-preis-klein" id="ls-preis-klein">inkl. MwSt. · ${KAUF.versandHtml}</p>`) && fazit.includes('Lieferzeit: <span id="ls-lieferzeit">5–7 Werktage</span>')
    && h.includes(`<p class="ls-klein ls-nur-js" id="ls-ideen-preis">Preise je Schirm, inkl. MwSt. · ${KAUF.versandHtml}</p>`), 'Steuer und Versand im Wortlaut der Vasen am Preis und unter den Ideen, dazu die Lieferzeit');
  check(!/<[^>]*(?:role="(?:status|alert)"|aria-live)[^>]*>(?:(?!<\/p>)[\s\S])*id="ls-preis/.test(fazit) && !/id="ls-(?:kauf|preis-[a-z]+|kauf-grund)"[^>]*(?:role="status"|aria-live)/.test(fazit),
    'Preis und Grund sind keine Live-Bereiche (am Regler wäre jede Stufe eine Ansage)');
  check(/<button type="button" class="btn btn-primaer" id="ls-kaufen" aria-disabled="true" aria-describedby="ls-kauf-grund ls-kauf-hinweis">In den Warenkorb<\/button>/.test(fazit)
    && /<a class="btn btn-primaer" id="ls-anfragen" href="#ls-anfrage" hidden>Farbe anfragen<\/a>/.test(fazit), 'Knopf „In den Warenkorb“ startet gesperrt und nennt Grund und Pflichthinweis; „Farbe anfragen“ ist bis dahin versteckt');
  check(/<input type="number" id="ls-menge" value="1" min="1" max="50" step="1" inputmode="numeric" autocomplete="off" aria-label="[^"]+">/.test(fazit) && /id="ls-weniger" aria-label="[^"]+"/.test(fazit) && /id="ls-mehr" aria-label="[^"]+"/.test(fazit), 'Menge 1–50 mit beschrifteten Knöpfen');
  const hinweis = `<p class="ls-kauf-hinweis" id="ls-kauf-hinweis">${P.LAMPEN_HINWEIS.replace(/&/g, '&amp;')}</p>`;
  check(h.includes(hinweis) && seite().includes(hinweis) && P.LAMPEN_HINWEIS.includes(`${P.LAMPEN_LED_WATT} Watt`), 'LAMPEN_HINWEIS (LED-Grenze) steht wörtlich am Knopf, auch bei abgeschaltetem Produkt', h.match(/id="ls-kauf-hinweis">[^<]*/)?.[0]);
  check(/<a class="ls-korb ls-nur-js" id="ls-korb" href="\/#warenkorb" hidden>Warenkorb<span class="ls-korb-zahl" id="ls-korb-zahl"><\/span><\/a>/.test(h), 'Link zum Warenkorb: führt nach /#warenkorb, versteckt, bis etwas darin liegt');
  check(!/<del\b|<s>|statt \d|UVP|Rabatt|Aktion\b/i.test(h.slice(h.indexOf('<main'), h.indexOf('</main>')).replace(/<script[\s\S]*?<\/script>/g, '')), 'kein Streichpreis und kein Rabatt (Lampenschirme nehmen an Aktionen nicht teil)');

  // Werte von außen
  check(/<h3>Hersteller<\/h3>\n<address>Lampentest &lt;GmbH&gt;<br>Test Inhaber<br>Teststraße 1<br>12345 Teststadt<br>Deutschland<br>E-Mail: hallo@formsam\.example<\/address>/.test(h) && t.includes('Hersteller'), 'Hersteller (Art. 19 GPSR): Name, Anschrift, E-Mail, maskiert', h.match(/<address>[\s\S]*?<\/address>/)?.[0]);
  const fremd = seite({ kauf: { ...KAUF, ust: 'Endpreis <b>', lieferzeit: '1 Woche "<i>', hersteller: null } });
  check(fremd.includes('Endpreis &lt;b&gt; · zzgl.') && fremd.includes('<span id="ls-lieferzeit">1 Woche &quot;&lt;i&gt;</span>') && !fremd.includes('ls-hersteller"') && !/<b>|<i>/.test(fremd.slice(fremd.indexOf('<main')).replace(/<script[\s\S]*?<\/script>/g, '')),
    'Steuertext und Lieferzeit maskiert; ohne Herstellerdaten kein leerer Block');
  check(wieOft(seite({ kauf: { ...KAUF, lieferzeit: '' } }), 'ls-lieferzeit') === 0 && !inhaltText(seite({ kauf: { ...KAUF, lieferzeit: '' } })).includes('Lieferzeit:'), 'ohne Lieferzeit keine leere Angabe');
  const wieAus = seite();
  check([null, undefined, false, {}, { werte: null }, { werte: 'x' }, 'ja'].every((k) => seite({ kauf: k }) === wieAus), 'kauf null, leer oder ohne Preiswerte → dieselbe Seite wie bei abgeschaltetem Produkt');
}

console.log('\n— Kaufen: Warenkorb-Speicher (public/js/korb-speicher.js)');
const K = await import(pathToFileURL(path.join(ROOT, 'public/js/korb-speicher.js')).href);
/** localStorage-Ersatz; voll = setItem wirft (Speicher voll), zu = jeder Zugriff wirft (Website-Daten gesperrt) */
const speicher = ({ start = null, voll = false, zu = false } = {}) => {
  const m = new Map(start === null ? [] : [[K.KORB_KEY, start]]);
  const s = { voll, zu, getItem: (k) => { if (s.zu) throw new Error('SecurityError'); return m.has(k) ? m.get(k) : null; }, setItem: (k, v) => { if (s.zu || s.voll) throw new Error('QuotaExceededError'); m.set(k, String(v)); } };
  return s;
};
{
  check(K.KORB_KEY === 'ovju-cart-v1' && K.MAX_POSITIONEN === 20 && K.MAX_MENGE === 50 && new RegExp(`const MAX_POSITIONEN = ${K.MAX_POSITIONEN}\\b`).test(quelle('server.js') + quelle('lib/eingaben.js')),
    'Schlüssel wie der Warenkorb der Startseite; Grenzen wie im Server (20 Positionen, 50 Stück)');
  check(['public/js/cart.js', 'public/lampen/js/seite.js'].every((f) => /from '(?:\.\.\/\.\.\/js|\.)\/korb-speicher\.js'/.test(quelle(f)) && !quelle(f).includes("'ovju-cart-v1'")), 'cart.js und /lampen lesen und schreiben über dasselbe Modul (Schlüssel nur dort)');
  const code = quelle('public/js/korb-speicher.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check(!/^\s*import\s/m.test(code) && !/document|window/.test(code), 'ohne Importe und ohne DOM');
  check([[0, 1], [-3, 1], [1.4, 1], ['7', 7], [51, 50], [1e9, 50], ['x', 1], [null, 1], [NaN, 1]].every(([a, b]) => K.menge(a) === b), 'Menge: ganze Zahl von 1 bis 50');
  const s = speicher(), z = (name, qty = 1, extra = {}) => ({ sig: K.zeilenSig({ form: 'kegel', d: 200 }, name), product: 'lampe', config: { form: 'kegel', d: 200 }, colorName: name, thumb: '', qty, ...extra });
  const korb = K.korbLesen(s);
  const a = K.korbDazu(korb, z('Rot')), b = K.korbDazu(korb, z('Rot', 2)), c = K.korbDazu(korb, z('Blau'));
  check(a.neu && !b.neu && c.neu && korb.length === 2 && korb[0].qty === 3 && K.korbStueck(korb) === 4 && K.korbSchreiben(korb, s) && JSON.stringify(K.korbLesen(s)) === JSON.stringify(korb), 'gleicher Schirm in gleicher Farbe → Menge dazu, andere Farbe → eigene Zeile; Lesen = Geschriebenes', korb);
  K.korbDazu(korb, z('Rot', 50));
  check(korb[0].qty === 50, 'Zusammenführen endet bei 50 Stück');
  while (korb.length < K.MAX_POSITIONEN) K.korbDazu(korb, z(`F${korb.length}`));
  check(K.korbDazu(korb, z('Zuviel')) === null && korb.length === 20 && K.korbDazu(korb, z('Blau'))?.zeile.qty === 2, 'voller Warenkorb (20 Positionen): nichts Neues, vorhandene Zeilen lassen sich erhöhen');
  const kaputt = K.korbLesen(speicher({ start: JSON.stringify([null, 'x', {}, { config: 'nein' }, { config: { form: 'kegel' }, qty: 'abc', thumb: 5 }, { config: { product: 'eggcup' }, qty: 99, colorName: 'Rot', sig: 'eigene' }]) }));
  check(kaputt.length === 2 && kaputt[0].product === 'vase' && kaputt[0].qty === 1 && kaputt[0].thumb === '' && kaputt[0].sig === K.zeilenSig({ form: 'kegel' }, '') && kaputt[1].product === 'eggcup' && kaputt[1].qty === 50 && kaputt[1].sig === 'eigene',
    'beschädigte Einträge fallen weg oder bekommen brauchbare Felder', kaputt);
  check(['{', '"text"', '{"a":1}', 'null'].every((start) => K.korbLesen(speicher({ start })).length === 0) && K.korbLesen(speicher({ zu: true })).length === 0, 'unlesbarer oder gesperrter Speicher → leerer Warenkorb statt Absturz');
  check(K.korbSchreiben([z('Rot')], speicher({ voll: true })) === false && K.korbSchreiben([z('Rot')], speicher({ zu: true })) === false && /Website-Daten/.test(K.KORB_GESPERRT), 'Speicher voll oder gesperrt → false (die Seite sagt es)');
}

console.log('\n— Kaufen: Preis je Reglerstufe, Farbe auf Anfrage, „In den Warenkorb“ (seite.js)');
{
  const G = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
  const E = await import(path.join(ROOT, 'lib/eingaben.js'));
  const js = quelle('public/lampen/js/seite.js');
  const stueckCode = (von, bis) => js.slice(js.indexOf(von), js.indexOf(bis, js.indexOf(von)));
  const kaufCode = stueckCode('/* ---------- Preis, Menge, Warenkorb', '/* ---------- Link teilen, Anfrage');
  const meldeCode = stueckCode('let meldungZeit = 0', '/** Angaben zum Schirm') || '';
  const fnMelde = js.match(/^let meldungZeit = 0[^\n]*\n[\s\S]*?^function melde\([\s\S]*?^\}/m)?.[0] || meldeCode;
  const farbVon = js.match(/^const farbeVon = [^\n]+$/m)?.[0] || '', formKode = js.match(/^const formKode = [^\n]+$/m)?.[0] || '';
  /** Element mit dem, was der Kaufkasten anfasst */
  const teil = () => ({ textContent: '', hidden: false, disabled: false, value: '1', attr: {}, dataset: {}, href: '', dran: [], setAttribute(k, v) { this.attr[k] = String(v); }, removeAttribute(k) { delete this.attr[k]; }, addEventListener() {}, append(...x) { this.dran.push(...x); } });
  /** Der echte Abschnitt aus seite.js mit gestellter Seite: Farben, Speicher und Druck-Check gibt der Test vor */
  const kasse = ({ kauf = { werte: KAUF.werte, lieferzeit: KAUF.lieferzeit }, farben, ls = speicher(), bild = '' } = {}) => {
    const el = new Map([...KENNUNGEN_KAUF, 'ls-meldung', 'ls-anfragen'].map((id) => [id, teil()]));
    el.get('ls-lieferzeit').parentElement = teil();
    const uhr = [];
    const api = new Function('G', 'P', 'K', 'farben', 'localStorage', '$', 'document', 'setTimeout', 'clearTimeout', 'addEventListener', 'korbBildErsatz', `
      const { lampenPreis } = P, { KORB_GESPERRT, KORB_KEY, KORB_VOLL, MAX_MENGE, korbDazu, korbStueck, menge, zeilenSig } = K;
      const korbLesen = () => K.korbLesen(localStorage), korbSchreiben = (k) => K.korbSchreiben(k, localStorage);
      let cfg = null, info = null, infoKode = '', fehlerKode = '', licht = false, modus = 'haengend', buehne = null, buehneZeigt = false;
      const kannBauen = () => true;
      ${farbVon}
      ${formKode}
      ${kaufCode.replace('async function korbBild() {', 'async function korbBild() { return korbBildErsatz(); }\nasync function korbBildEcht() {')}
      ${fnMelde}
      return { liesKauf, stueckpreis, preisAndereFarbe, preisAnsage, kaufSperre, setzeMenge, inDenWarenkorb, zeigeKorb,
        setze(c, i = { druckbar: true }) { cfg = G.normalisiere(c); info = i; infoKode = i ? formKode(cfg) : ''; fehlerKode = ''; zeigeKauf(); return cfg; },
        fehler() { info = null; infoKode = ''; fehlerKode = formKode(cfg); zeigeKauf(); } };`)(G, P, K, farben, ls, (id) => el.get(id) || null, { createElement: teil },
      (fn, ms) => { uhr.push({ fn, ms }); return uhr.length; }, (n) => { if (uhr[n - 1]) uhr[n - 1].fn = null; }, () => {}, async () => bild);
    api.liesKauf({ kauf });
    return { ...api, ls, el: (id) => el.get(id), text: (id) => el.get(id).textContent.replace(/\u00a0/g, ' '), korb: () => K.korbLesen(ls), uhr, tick: () => { const l = uhr.splice(0); for (const u of l) u.fn?.(); } };
  };
  const SHOP = [{ id: 'elfenbein', name: 'Elfenbein', hex: '#efe9dc', finish: 'matt', aufpreis: 0, aufAnfrage: false, lieferzeit: '' }, { id: 'gold', name: 'Gold', hex: '#c9a24b', finish: 'metall', aufpreis: 2.5, aufAnfrage: false, lieferzeit: '3 Wochen' },
    { id: 'mokka', name: 'Mokka', hex: '#5b4636', finish: 'matt', aufpreis: 1, aufAnfrage: true, lieferzeit: '' }];
  const eur = (v) => `${v.toFixed(2).replace('.', ',')} €`;
  try {
    // Jede Stufe von Durchmesser und Höhe, jede Form und Oberfläche: Der Kasten zeigt sofort genau lampenPreis() — auch ohne fertiges Netz
    const k = kasse({ farben: SHOP });
    let stufen = 0; const falsch = [], preise = new Set();
    for (const f of G.FORMEN) for (const o of G.OBERFLAECHEN) for (const [d, h] of [[f.d.min, f.h.min], [f.d.std ?? 220, f.h.std ?? 180], [f.d.max, f.h.max]]) {
      const c = k.setze({ form: f.id, oberflaeche: o.id, d, h, farbe: 'elfenbein' }, null), soll = P.lampenPreis(c, KAUF.werte);
      stufen++; preise.add(soll); if (soll === null || k.text('ls-preis-wert') !== eur(soll)) falsch.push([G.kodiere(c), k.text('ls-preis-wert'), soll]);
    }
    const f0 = G.FORMEN.find((f) => f.id === 'kuppel') || G.FORMEN[0];
    for (let d = f0.d.min; d <= f0.d.max; d += 5) { const c = k.setze({ form: f0.id, d, h: f0.h.max, oberflaeche: 'glatt', farbe: 'elfenbein' }, null); stufen++; if (k.text('ls-preis-wert') !== eur(P.lampenPreis(c, KAUF.werte))) falsch.push([d, k.text('ls-preis-wert')]); }
    check(falsch.length === 0 && preise.size > 5 && Math.min(...preise) >= 44.9 && Math.max(...preise) <= 99.9, `Preis je Reglerstufe: ${stufen} Einstellungen (alle Formen × Oberflächen), Anzeige = lampenPreis(), ${preise.size} verschiedene Preise von ${eur(Math.min(...preise))} bis ${eur(Math.max(...preise))}, auch solange noch gerechnet wird`, falsch.slice(0, 4));

    // Die zwölf Ideen (Preise ohne Farbaufpreis) — Karte und Kasten zeigen dasselbe
    const IDEEN = { faltenkegel: 54.9, wellenglocke: 49.9, windrad: 59.9, duenenkugel: 54.9, sanduhr: 54.9, kristall: 49.9, honigwabe: 64.9, zellenlaterne: 64.9, korbtrommel: 74.9, netzkuppel: 59.9, sternenhimmel: 74.9, lichtstreifen: 69.9 };
    const alleFarben = [...new Set(G.INSPIRATIONEN.map((i) => i.cfg.farbe))].map((id) => ({ id, name: id, hex: '#888888', finish: 'matt', aufpreis: 0, aufAnfrage: false, lieferzeit: '' }));
    const ki = kasse({ farben: alleFarben }), ist = Object.fromEntries(G.INSPIRATIONEN.map((i) => [i.id, ki.stueckpreis(G.normalisiere(i.cfg))]));
    check(JSON.stringify(Object.entries(ist).sort()) === JSON.stringify(Object.entries(IDEEN).sort()), 'Ideen-Karten: feste Preise 49,90–74,90 €, wie vorgegeben', ist);
    const karte = js.slice(js.indexOf('function baueIdeen('), js.indexOf('async function ladeGeometrie('));
    check(/const p = stueckpreis\(i\.cfg\)/.test(karte) && karte.includes('Farbe auf Anfrage') && karte.includes('class="ls-idee-preis"') && !/schaetz/i.test(js), 'Ideen-Karten: Preis aus stueckpreis(), Farbe auf Anfrage steht dabei; nirgends mehr eine Schätzung');

    // Farbaufpreis, eigene Lieferzeit, Menge
    const c = { ...G.standard(), farbe: 'gold' }, grund = P.lampenPreis(G.normalisiere(c), KAUF.werte);
    k.setze(c);
    check(k.text('ls-preis-wert') === eur(grund + 2.5) && k.text('ls-preis-zusatz') === 'inklusive 2,50 € Aufpreis für Gold' && k.text('ls-lieferzeit') === '3 Wochen' && !k.el('ls-preis-klein').hidden && k.el('ls-anfragen').hidden && !k.el('ls-kaufen').hidden,
      'Farbe mit Aufpreis: im Preis enthalten und benannt; eigene Lieferzeit der Farbe', [k.text('ls-preis-wert'), k.text('ls-preis-zusatz')]);
    check(k.preisAnsage().replace(/\u00a0/g, ' ') === ` Preis ${eur(grund + 2.5)}.`, 'Sammelansage für Screenreader nennt den Preis');
    k.setzeMenge(3);
    check(k.text('ls-preis-wert') === eur(grund + 2.5) && k.text('ls-preis-summe') === `3 Stück: ${eur((grund + 2.5) * 3)}` && !k.el('ls-weniger').disabled, 'Menge 3: Stückpreis bleibt, Summe daneben (kein Mengenrabatt)', k.text('ls-preis-summe'));
    k.setzeMenge(99); const oben = [k.el('ls-menge').value, k.el('ls-mehr').disabled]; k.setzeMenge('');
    check(oben.join() === '50,true' && k.el('ls-menge').value === '1' && k.el('ls-weniger').disabled && k.text('ls-preis-summe') === '', 'Menge bleibt zwischen 1 und 50');

    // Knopf: wartet auf den Druck-Check, gesperrt bei nicht druckbar oder Rechenfehler — mit Grund, auch wenn man trotzdem tippt
    k.setze({ ...G.standard(), farbe: 'elfenbein' }, null);
    const sofort = k.text('ls-kauf-grund'); k.tick();
    check(k.el('ls-kaufen').attr['aria-disabled'] === 'true' && sofort === '' && /rechnen noch nach/.test(k.text('ls-kauf-grund')), 'solange gerechnet wird: Knopf wartet, den Grund nennt die Seite erst nach 0,7 s', k.text('ls-kauf-grund'));
    k.inDenWarenkorb();
    const gewartet = k.text('ls-meldung'); k.setze({ ...G.standard(), farbe: 'elfenbein' });
    check(/rechnen noch nach/.test(gewartet) && k.korb().length === 0 && k.el('ls-kaufen').attr['aria-disabled'] === undefined && k.text('ls-meldung') === '' && k.text('ls-kauf-grund') === '', 'zu früh getippt: nichts im Warenkorb, die Meldung verschwindet, sobald der Schirm fertig gerechnet ist');
    k.setze({ ...G.standard(), farbe: 'elfenbein' }, { druckbar: false }); k.inDenWarenkorb();
    check(k.el('ls-kaufen').attr['aria-disabled'] === 'true' && /können wir den Schirm nicht drucken/.test(k.text('ls-kauf-grund')) && k.korb().length === 0, 'nicht druckbar: gesperrt mit Grund', k.text('ls-kauf-grund'));
    k.fehler(); k.inDenWarenkorb();
    check(/konnten wir nicht berechnen/.test(k.text('ls-kauf-grund')) && k.korb().length === 0, 'Netz ließ sich nicht bauen: gesperrt mit Grund');

    // Farbe auf Anfrage: kein Preis, „Farbe anfragen“ statt des Kaufknopfs
    k.setze({ ...G.standard(), farbe: 'mokka' }); k.inDenWarenkorb();
    check(k.text('ls-preis-wert') === 'Preis auf Anfrage' && k.el('ls-kaufen').hidden && k.el('ls-mengenwahl').hidden && !k.el('ls-anfragen').hidden && k.el('ls-preis-klein').hidden && k.el('ls-lieferzeit').parentElement.hidden && k.preisAnsage() === ''
      && /Mokka drucken wir gerade nur nach Absprache/.test(k.text('ls-preis-zusatz')) && k.korb().length === 0 && k.preisAndereFarbe(G.normalisiere({ ...G.standard(), farbe: 'mokka' })) === P.lampenPreis(G.normalisiere(G.standard()), KAUF.werte),
    'Farbe auf Anfrage: „Preis auf Anfrage“ und „Farbe anfragen“, kein Weg in den Warenkorb; Vergleichspreis = günstigste bestellbare Farbe', k.text('ls-preis-zusatz'));

    // Position im Warenkorb = Vertrag, und der Server nimmt sie an
    const kb = kasse({ farben: SHOP, bild: 'data:image/jpeg;base64,AAAA' });
    const wahl = kb.setze({ form: 'kuppel', d: 223, h: 158, oberflaeche: 'plissee', farbe: 'gold', product: 'vase', fremd: 1 });
    kb.setzeMenge(2); kb.inDenWarenkorb();
    const roh = kb.korb()[0];
    check(kb.korb().length === 1 && roh.product === 'lampe' && JSON.stringify(roh.config) === JSON.stringify(G.normalisiere(wahl)) && !('product' in roh.config) && roh.color === 'gold' && roh.config.farbe === 'gold' && roh.colorName === 'Gold (metallic)' && roh.colorHex === '#c9a24b'
      && roh.code === null && roh.saucer === false && roh.qty === 2 && Object.keys(roh).sort().join() === 'code,color,colorHex,colorName,config,product,qty,saucer,sig,thumb',
    'Position: product „lampe“, config genau normalisiere(cfg) ohne product, color = config.farbe, code null, saucer false', roh);
    const fehlerServer = E.pruefePositionen([roh], { farbe: (it) => SHOP.find((f) => f.id === it.color), schriftfarbe: () => null });
    check(fehlerServer === null, 'dieselbe Position besteht die Prüfung des Servers (lib/eingaben.js pruefePositionen)', fehlerServer);
    check(roh.thumb === '', 'die Position liegt sofort, noch ohne Bild (wer gleich weitergeht, verliert nichts)');
    await sleep(0); await sleep(0);
    check(kb.korb()[0].thumb === 'data:image/jpeg;base64,AAAA' && kb.korb()[0].qty === 2, '… das Bild kommt gleich danach dazu');
    const link = kb.el('ls-meldung').dran.find((x) => x?.href);
    check(kb.text('ls-meldung') === 'Im Warenkorb – 2 Stück von diesem Schirm.' && link?.href === '/#warenkorb' && link.textContent === 'Zum Warenkorb' && kb.el('ls-menge').value === '1' && !kb.el('ls-korb').hidden && kb.text('ls-korb-zahl') === '2'
      && kb.el('ls-korb').attr['aria-label'] === 'Zum Warenkorb, 2 Stück', 'Bestätigung mit „Zum Warenkorb“, Menge wieder 1, Warenkorb-Link mit Zahl', [kb.text('ls-meldung'), link?.href]);
    kb.inDenWarenkorb();
    check(kb.korb().length === 1 && kb.korb()[0].qty === 3 && kb.text('ls-meldung') === 'Im Warenkorb – jetzt 3 Stück von diesem Schirm.', 'gleicher Schirm noch einmal: eine Zeile, Menge 3', kb.text('ls-meldung'));
    kb.setze({ ...wahl, farbe: 'elfenbein' }); kb.inDenWarenkorb(); kb.setze({ ...wahl, farbe: 'elfenbein', d: 230 }); kb.inDenWarenkorb();
    check(kb.korb().length === 3 && kb.korb()[1].colorName === 'Elfenbein', 'andere Farbe und andere Größe: eigene Zeilen');
    kb.setze({ ...wahl, farbe: 'gold' }); kb.setzeMenge(50); kb.inDenWarenkorb();
    check(kb.korb()[0].qty === 50 && /Mehr als 50 Stück von einem Schirm gehen nicht/.test(kb.text('ls-meldung')), 'über 50 Stück: 50 bleiben, die Seite sagt es', kb.text('ls-meldung'));
    // voller Warenkorb, gesperrter Speicher
    const voll = speicher(); K.korbSchreiben(Array.from({ length: 20 }, (_, n) => ({ sig: `s${n}`, product: 'vase', config: { n }, colorName: '', thumb: '', qty: 1 })), voll);
    const kv = kasse({ farben: SHOP, ls: voll }); kv.setze({ ...G.standard(), farbe: 'elfenbein' }); kv.inDenWarenkorb();
    check(kv.korb().length === 20 && kv.text('ls-meldung') === K.KORB_VOLL && kv.el('ls-meldung').dataset.art === 'fehler', 'voller Warenkorb: Meldung, nichts verändert', kv.text('ls-meldung'));
    const kz = kasse({ farben: SHOP, ls: speicher({ voll: true }) }); kz.setze({ ...G.standard(), farbe: 'elfenbein' }); kz.inDenWarenkorb();
    check(kz.text('ls-meldung') === K.KORB_GESPERRT && kz.el('ls-meldung').dataset.art === 'fehler', 'Browser lässt nichts speichern: Meldung statt falscher Bestätigung');
    // Produkt aus
    const ka = kasse({ kauf: null, farben: SHOP }); ka.setze({ ...G.standard(), farbe: 'gold' }); ka.inDenWarenkorb();
    check(ka.korb().length === 0 && ka.text('ls-preis-wert') === '' && ka.preisAnsage() === '' && ka.stueckpreis(G.normalisiere(G.standard())) === null, 'Produkt aus (kauf null): kein Preis, nichts geht in den Warenkorb');
  } catch (e) { check(false, 'der Kaufteil aus seite.js ließ sich nicht ausführen', String(e?.stack || e).slice(0, 600)); }
}

// ---------------------------------------------------------------------------
// Teil 2: public/lampen/js/anfrage.js mit Ersatz-DOM
// ---------------------------------------------------------------------------
/** Gerade so viel DOM, wie anfrage.js anfasst: Elemente nach Kennung, Wert, hidden, Attribute, Ereignisse, after()/remove() */
function ersatzDom() {
  const nachId = new Map();
  class El {
    constructor(id = '') { this._id = ''; this.value = ''; this.hidden = false; this.textContent = ''; this.className = ''; this.disabled = false; this.attr = {}; this.h = {}; this.fokus = 0; this.nach = null; if (id) this.id = id; }
    get id() { return this._id; }
    set id(v) { this._id = v; if (this.imBaum !== false) nachId.set(v, this); }
    setAttribute(k, v) { this.attr[k] = String(v); }
    removeAttribute(k) { delete this.attr[k]; }
    getAttribute(k) { return k in this.attr ? this.attr[k] : null; }
    addEventListener(typ, fn) { (this.h[typ] ||= []).push(fn); }
    focus() { this.fokus++; dom.fokus = this.id; }
    scrollIntoView() {}
    after(el) { this.nach = el; el.imBaum = true; nachId.set(el.id, el); }
    remove() { nachId.delete(this.id); for (const e of nachId.values()) if (e.nach === this) e.nach = null; }
    async feuere(typ, ev = {}) { const e = { preventDefault() { e.verhindert = true; }, ...ev }; for (const fn of this.h[typ] || []) await fn(e); return e; }
  }
  const knopf = new El(); knopf.textContent = 'Anfrage senden';
  const falle = new El();
  const form = new El('ls-formular');
  form.elements = { website: falle };
  form.querySelector = (s) => (s === 'button[type="submit"]' ? knopf : null);
  for (const id of ['ls-name', 'ls-email', 'ls-nachricht', 'ls-form-meldung', 'ls-fertig', 'ls-fertig-text']) new El(id);
  nachId.get('ls-form-meldung').hidden = true; nachId.get('ls-fertig').hidden = true;
  const dom = { fokus: '', knopf, falle, form, el: (id) => nachId.get(id) || null,
    document: { getElementById: (id) => nachId.get(id) || null, createElement: () => { const e = new El(); e.imBaum = false; return e; } } };
  return dom;
}
let lauf = 0;
/** Frisches Modul (eigener Zustand) über einem frischen Ersatz-DOM; fetchErsatz bekommt (url, opts) */
async function formular(fetchErsatz) {
  const dom = ersatzDom();
  globalThis.document = dom.document;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  dom.aufrufe = [];
  dom.fetch = fetchErsatz;
  const A = await import(`${pathToFileURL(path.join(ROOT, 'public/lampen/js/anfrage.js')).href}?lauf=${++lauf}`);
  return { dom, A };
}
const echtesFetch = globalThis.fetch;
const antwort = (status, json) => new Response(typeof json === 'string' ? json : JSON.stringify(json), { status, headers: { 'content-type': typeof json === 'string' ? 'text/html' : 'application/json' } });
/** Formular absenden und warten, bis die Antwort verarbeitet ist (der Handler gibt sein Versprechen nicht zurück — wie im Browser) */
async function sende(dom) {
  const e = await dom.form.feuere('submit');
  for (let i = 0; i < 800 && dom.knopf.disabled; i++) await sleep(10);
  await sleep(0);
  return e;
}
const fuelle = (dom, { name = 'Erika Muster', email = 'erika@example.invalid', nachricht = 'Hallo, der gefällt mir.' } = {}) => {
  dom.el('ls-name').value = name; dom.el('ls-email').value = email; dom.el('ls-nachricht').value = nachricht;
};

console.log('\n— Bilder: Ideen-Karten, Titelbild, Form-Kacheln');
{
  // Maße einer WebP-Datei aus dem Kopf (VP8, VP8L, VP8X) — ohne Bibliothek
  const webpMasse = (datei) => {
    const b = readFileSync(datei);
    if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
    const art = b.toString('latin1', 12, 16);
    if (art === 'VP8 ') return { b: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, kb: b.length / 1024 };
    if (art === 'VP8L') { const n = b.readUInt32LE(21); return { b: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1, kb: b.length / 1024 }; }
    if (art === 'VP8X') return { b: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1, kb: b.length / 1024 };
    return null;
  };
  const img = (n) => path.join(ROOT, 'public/lampen/img', n);
  const G = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
  const B = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/schirm-bilder.js')).href);
  const d = datenAus(seite()).wert;
  // Dateien: Maße und Gewicht wie vereinbart (600er ≤ 45 KB, 1200er ≤ 140 KB, Titelbild ≤ 220 KB)
  const falsch = [];
  const pruefe = (n, b, h, kb) => { if (!existsSync(img(n))) return; const m = webpMasse(img(n)); if (!m || m.b !== b || m.h !== h || m.kb > kb) falsch.push(`${n}: ${m ? `${m.b}×${m.h}, ${m.kb.toFixed(1)} KB` : 'kein WebP'}`); };
  for (const id of d.bilder) { pruefe(`${id}-600.webp`, 600, 600, 45); pruefe(`${id}-1200.webp`, 1200, 1200, 140); }
  for (const id of d.bilderAn) { pruefe(`${id}-an-600.webp`, 600, 600, 45); pruefe(`${id}-an-1200.webp`, 1200, 1200, 140); }
  pruefe('hero-1600.webp', 1600, 1200, 220); pruefe('hero-800.webp', 800, 600, 110);
  for (const n of [1, 2, 3]) { pruefe(`teaser-${n}-800.webp`, 800, 1000, 110); pruefe(`teaser-${n}-400.webp`, 400, 500, 45); }
  check(falsch.length === 0, `vorgerenderte Bilder: Maße und Dateigröße stimmen (${d.bilder.length} Ideen aus, ${d.bilderAn.length} an)`, falsch);
  const kennungen = G.INSPIRATIONEN.map((i) => i.id);
  const fehlen = kennungen.filter((id) => !d.bilder.includes(id) || !d.bilderAn.includes(id));
  check(fehlen.length === 0, `zu jeder der ${kennungen.length} Ideen liegen Bilder „Licht aus“ und „Licht an“ bereit (sonst: tools/lampen-bilder.mjs laufen lassen)`, fehlen);
  // Signatur: Jedes Bild stammt aus dem jetzigen Stand von Geometrie (lampen-geometrie.js) und Bühne (lampen-3d.js) — so wie
  // tools/lampen-bilder.mjs es in tmp-tests/lampen/bilder/stand.json (__quellen) vermerkt. Ohne diese Datei (frischer Checkout) entfällt die Prüfung.
  {
    const STAND = path.join(ROOT, 'tmp-tests/lampen/bilder/stand.json');
    if (!existsSync(STAND)) console.log('  · Bilder-Signatur nicht geprüft: tmp-tests/lampen/bilder/stand.json fehlt (Bilder auf diesem Rechner nie gerendert)');
    else {
      const { createHash } = await import('node:crypto');
      const h16 = (f) => createHash('sha1').update(readFileSync(path.join(ROOT, f))).digest('hex').slice(0, 16);
      const jetzt = h16('public/lampen/js/lampen-geometrie.js') + h16('public/lampen/js/lampen-3d.js');
      let sig = {}; try { sig = JSON.parse(readFileSync(STAND, 'utf8')).__quellen || {}; } catch { /* unlesbar → alles veraltet */ }
      const namen = [...kennungen.flatMap((id) => [600, 1200].flatMap((n) => [`${id}-${n}.webp`, `${id}-an-${n}.webp`])), 'hero-1600.webp', 'hero-800.webp', ...[1, 2, 3].flatMap((n) => [`teaser-${n}-800.webp`, `teaser-${n}-400.webp`])];
      const veraltet = namen.filter((n) => sig['public/lampen/img/' + n] !== jetzt);
      check(veraltet.length === 0, `Bilder-Signatur: alle ${namen.length} Bilder stammen aus der jetzigen Geometrie und Bühne (sonst: tools/lampen-bilder.mjs alle --neue)`, veraltet);
    }
  }

  // Skript: „Licht an“ erst beim ersten Überfahren mit der Maus oder beim Tastaturfokus, nie schon im Markup der Karte
  const js = quelle('public/lampen/js/seite.js');
  const karte = js.match(/return `<button type="button" class="ls-idee"[^\n]*/)?.[0] || '';
  check(karte.includes(`\${bild && bilderAn.has(i.id) ? ' data-an="1"' : ''}`) && !karte.includes('-an-') && /new Set\(Array\.isArray\(daten\.bilderAn\) \? daten\.bilderAn : \[\]\)/.test(js), 'Ideen-Karte: data-an="1" nur mit „Licht an“-Bild; das Bild selbst steht nicht im Markup');
  check(/addEventListener\('pointerover', \(e\) => \{ if \(e\.pointerType === 'mouse' && mitMaus\(\)\) lichtAn\(/.test(js) && /matchMedia\('\(hover: hover\)'\)/.test(js)
    && /addEventListener\('focusin',[^\n]*matches\(':focus-visible'\)\) lichtAn\(k\)/.test(js) && /knopf\.dataset\.an !== '1'\) return;/.test(js) && /knopf\.dataset\.an = '2';/.test(js)
    && /img\.className = 'ls-idee-an'; img\.alt = '';/.test(js) && /-an-600\.webp 600w, \/lampen\/img\/\$\{id\}-an-1200\.webp 1200w/.test(js) && /addEventListener\('error', \(\) => img\.remove\(\)/.test(js),
    'Ideen-Karte: „Licht an“-Bild wird einmal, erst bei Maus (hover: hover) oder sichtbarem Tastaturfokus geladen; ohne alt (Schmuck), verschwindet bei Ladefehler');

  // Form-Kacheln: jede Silhouette liegt ganz im Feld, füllt es gut — und Breites bleibt breiter, Hohes höher
  const { breite, hoehe, rand } = B.FORM_FELD;
  const mm = B.formMassstab(G.FORMEN.map((f) => ({ d: f.d.std, h: f.h.std })));
  const formen = G.FORMEN.map((f) => {
    const svg = B.formBild(G.profil({ form: f.id, d: f.d.std, h: f.h.std, oberflaeche: 'glatt' }, 40), { mm });
    const p = (svg.match(/<path d="M([^"]*)Z"/)?.[1] || '').split('L').map((s) => s.split(' ').map(Number));
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const kasten = svg.match(/<rect x="[^"]*" y="([^"]*)"/);
    return { id: f.id, d: f.d.std, h: f.h.std, svg, b: Math.max(...xs) - Math.min(...xs), hh: Math.max(...ys) - Math.min(...ys), li: Math.min(...xs), re: Math.max(...xs), ob: Number(kasten?.[1]), un: Math.max(...ys) };
  });
  check(formen.length >= 9 && formen.every((f) => f.svg.startsWith(`<svg class="ls-kachel-bild ls-kachel-form" viewBox="0 0 ${breite} ${hoehe}" aria-hidden="true"`) && f.li >= rand - 0.01 && f.re <= breite - rand + 0.01
    && f.ob >= rand - 0.01 && f.un <= hoehe - rand + 0.01), `Form-Kacheln: alle ${formen.length} Silhouetten liegen samt Fassung im Feld ${breite} × ${hoehe}`, formen.filter((f) => !(f.li >= rand - 0.01 && f.re <= breite - rand + 0.01 && f.ob >= rand - 0.01 && f.un <= hoehe - rand + 0.01)).map((f) => f.id));
  const fuellung = formen.map((f) => ({ id: f.id, anteil: Math.max(f.b / (breite - 2 * rand), (f.un - f.ob) / (hoehe - 2 * rand)) }));
  check(fuellung.every((f) => f.anteil >= 0.8), `Form-Kacheln füllen das Feld: größte Ausdehnung je Form ≥ 80 % (kleinste ${Math.round(Math.min(...fuellung.map((f) => f.anteil)) * 100)} %)`, fuellung.filter((f) => f.anteil < 0.8));
  const verdreht = [];
  for (const a of formen) for (const b of formen) {
    if (a.d > b.d * 1.08 && a.h >= b.h && a.b < b.b - 0.01) verdreht.push(`${a.id} schmaler als ${b.id}`);
    if (a.h > b.h * 1.08 && a.d >= b.d && a.hh < b.hh - 0.01) verdreht.push(`${a.id} niedriger als ${b.id}`);
    if (a.d / a.h > (b.d / b.h) * 1.08 && a.b / a.hh <= b.b / b.hh) verdreht.push(`${a.id} nicht gedrungener als ${b.id}`);
  }
  check(verdreht.length === 0, 'Form-Kacheln: Größenverhältnisse bleiben erkennbar (breiter bleibt breiter, höher bleibt höher, gedrungen bleibt gedrungen)', verdreht.slice(0, 8));
  check(/\.ls-kachel-form\{max-width:84px;height:auto;aspect-ratio:76\/56\}/.test(quelle('public/lampen/lampen.css')) && breite === 76 && hoehe === 56, 'Form-Kacheln: Bildfeld im Verhältnis des viewBox (76 : 56), größer als die Musterbilder');
}

console.log('\n— anfrage.js: schirmEintragen');
{
  const { dom, A } = await formular();
  const msg = dom.el('ls-nachricht');
  check(typeof A.initAnfrage === 'function' && typeof A.schirmEintragen === 'function' && Object.keys(A).sort().join() === 'initAnfrage,schirmEintragen', 'Exporte: initAnfrage, schirmEintragen');
  // läuft auch ohne vorheriges initAnfrage()
  check(A.schirmEintragen({ zusammenfassung: 'Kuppel · Plissee · Salbei · Ø 220 × 160 mm', link: 'https://www.formsam.example/lampen?s=AbC-12_x' }) === true
    && msg.value === 'Mein Schirm: Kuppel · Plissee · Salbei · Ø 220 × 160 mm\nhttps://www.formsam.example/lampen?s=AbC-12_x\n\n', 'leeres Feld: Zeile „Mein Schirm: …“, Link, Leerzeile zum Weiterschreiben', msg.value);
  msg.value += 'Ich hätte ihn gern fürs Esszimmer.\nGeht auch größer?';
  A.schirmEintragen({ zusammenfassung: 'Kegel · Glatt · Weiß', link: 'https://www.formsam.example/lampen?s=ZZZ' });
  check(msg.value === 'Mein Schirm: Kegel · Glatt · Weiß\nhttps://www.formsam.example/lampen?s=ZZZ\n\nIch hätte ihn gern fürs Esszimmer.\nGeht auch größer?', 'zweiter Schirm ersetzt den ersten, Getipptes bleibt', msg.value);
  msg.value = `Hallo ihr,\n\n${msg.value}\n\nViele Grüße\nErika`;
  A.schirmEintragen({ zusammenfassung: 'Tropfen · Waben · Sand', link: '' });
  check(msg.value === 'Hallo ihr,\n\nMein Schirm: Tropfen · Waben · Sand\n\nIch hätte ihn gern fürs Esszimmer.\nGeht auch größer?\n\nViele Grüße\nErika', 'Eintrag mitten im Text: an Ort und Stelle ersetzt (ohne Link: nur die Zeile)', msg.value);
  check((msg.value.match(/Mein Schirm: /g) || []).length === 1, 'nie zwei Einträge');
  // von Hand bearbeitete Zeile: der Vorsatz reicht zum Wiederfinden
  msg.value = 'Mein Schirm: Tropfen (bitte etwas höher)\nhttps://alt.example/lampen?s=1\nDanke!';
  A.schirmEintragen({ zusammenfassung: 'Kugel · Rillen · Schwarz', link: 'https://www.formsam.example/lampen?s=N' });
  check(msg.value === 'Mein Schirm: Kugel · Rillen · Schwarz\nhttps://www.formsam.example/lampen?s=N\nDanke!', 'bearbeitete Zeile samt altem Link ersetzt, die Zeile danach bleibt', msg.value);
  msg.value = 'Nur Text, kein Schirm.';
  A.schirmEintragen({ zusammenfassung: '  Kuppel\n·  Plissee  ', link: ' https://www.formsam.example/lampen?s=Q ' });
  check(msg.value === 'Mein Schirm: Kuppel · Plissee\nhttps://www.formsam.example/lampen?s=Q\n\nNur Text, kein Schirm.', 'vorhandener Text ohne Eintrag: Schirm kommt davor; Zusammenfassung einzeilig', msg.value);
  const vorher = msg.value;
  check(A.schirmEintragen({ zusammenfassung: '   ', link: 'https://x.example' }) === false && A.schirmEintragen() === false && msg.value === vorher, 'ohne Zusammenfassung: nichts eingetragen, false');
  msg.value = '';
  A.schirmEintragen({ zusammenfassung: 'x'.repeat(500), link: `https://www.formsam.example/lampen?s=${'a'.repeat(700)}` });
  check([...msg.value.split('\n')[0]].length === 'Mein Schirm: '.length + 240 && msg.value.split('\n')[0].endsWith('…') && !msg.value.includes('https://'), 'überlange Zusammenfassung gekürzt (240 Zeichen), überlanger Link weggelassen statt abgeschnitten');
  msg.value = '';
  A.schirmEintragen({ zusammenfassung: 'Kuppel', link: 'https://x.example/a b' });
  check(msg.value === 'Mein Schirm: Kuppel\n\n', 'Link mit Leerraum: weggelassen', msg.value);

  // Neu geladen (neues Modul, der Browser hat das Feld wiederhergestellt): alter Eintrag wird am Vorsatz erkannt
  const zwei = await formular();
  zwei.dom.el('ls-nachricht').value = 'Mein Schirm: Kegel · Glatt · Weiß\nhttps://www.formsam.example/lampen?s=ZZZ\n\nFürs Esszimmer.';
  zwei.A.schirmEintragen({ zusammenfassung: 'Kuppel · Plissee · Salbei', link: '/lampen?s=AbC' });
  check(zwei.dom.el('ls-nachricht').value === 'Mein Schirm: Kuppel · Plissee · Salbei\n/lampen?s=AbC\n\nFürs Esszimmer.', 'nach dem Neuladen: Eintrag ersetzt statt verdoppelt', zwei.dom.el('ls-nachricht').value);
  // ohne Formular auf der Seite: kein Fehler
  globalThis.document = { getElementById: () => null, createElement: () => ({}) };
  const drei = await import(`${pathToFileURL(path.join(ROOT, 'public/lampen/js/anfrage.js')).href}?lauf=${++lauf}`);
  let wurf = null; try { drei.initAnfrage(); wurf = drei.schirmEintragen({ zusammenfassung: 'Kuppel' }); } catch (err) { wurf = err; }
  check(wurf === false, 'ohne Formular: initAnfrage tut nichts, schirmEintragen → false', String(wurf));
}

console.log('\n— anfrage.js: Prüfungen am Feld, Absenden');
{
  const gesendet = [];
  let naechste = () => antwort(200, { ok: true, id: 'AF-261214-TEST', antwortVon: 'hallo@formsam.example' });
  globalThis.fetch = async (url, opts) => { gesendet.push({ url, opts }); return naechste(); };
  const { dom, A } = await formular();
  A.initAnfrage(); A.initAnfrage();
  check(dom.form.h.submit?.length === 1, 'initAnfrage zweimal: nur ein Absende-Handler');
  const fehlerAn = (feld) => dom.el(`ls-${feld}-fehler`);
  const absenden = () => sende(dom);

  let e = await absenden();
  check(e.verhindert === true && gesendet.length === 0 && fehlerAn('name')?.textContent === 'Bitte gib deinen Namen an.' && fehlerAn('name').className === 'ls-feld-fehler'
    && dom.el('ls-name').attr['aria-invalid'] === 'true' && dom.el('ls-name').attr['aria-describedby'] === 'ls-name-fehler' && dom.el('ls-name').nach === fehlerAn('name') && dom.fokus === 'ls-name',
  'leer: kein Seitenwechsel, nichts gesendet, Fehler am Namen (aria-invalid, aria-describedby, Fokus)');
  dom.el('ls-name').value = 'Erika';
  await dom.el('ls-name').feuere('input');
  check(!fehlerAn('name') && !('aria-invalid' in dom.el('ls-name').attr) && !('aria-describedby' in dom.el('ls-name').attr), 'Tippen im Feld nimmt den Fehler weg');
  dom.el('ls-name').value = 'Erika <b>';
  await absenden();
  check(/ohne < und >/.test(fehlerAn('name')?.textContent || '') && gesendet.length === 0, 'Name mit < >: abgelehnt');
  for (const [mail, text] of [['', 'Bitte gib eine gültige E-Mail-Adresse an – dorthin bekommst du unsere Antwort.'], ['erika@', 'Bitte gib eine gültige E-Mail-Adresse an – dorthin bekommst du unsere Antwort.'],
    ['erika example@x.de', 'Bitte gib eine gültige E-Mail-Adresse an – dorthin bekommst du unsere Antwort.']]) {
    fuelle(dom, { email: mail }); await absenden();
    check(fehlerAn('email')?.textContent === text && !fehlerAn('name') && dom.fokus === 'ls-email' && gesendet.length === 0, `E-Mail „${mail}“: Fehler am Feld`, fehlerAn('email')?.textContent);
  }
  fuelle(dom, { email: 'jürgen@example.invalid' }); await absenden();
  const lokalText = quelle('public/js/auth.js').match(/'(Vor dem @ gehen leider[^']+)'/)?.[1] || quelle('lib/eingaben.js').match(/'(Vor dem @ gehen leider[^']+)'/)?.[1];
  check(!!lokalText && fehlerAn('email')?.textContent === lokalText && gesendet.length === 0, 'Umlaut vor dem @: derselbe Hinweis wie im Shop', fehlerAn('email')?.textContent);
  fuelle(dom, { email: 'erika@münchen.example' }); dom.el('ls-nachricht').value = '   ';
  await absenden();
  check(!fehlerAn('email') && fehlerAn('nachricht')?.textContent === 'Bitte schreib uns kurz, was du dir wünschst.' && dom.fokus === 'ls-nachricht' && gesendet.length === 0, 'Umlaut in der Domain erlaubt; leere Nachricht: Fehler am Feld');
  fuelle(dom, { nachricht: '😀'.repeat(3001) }); await absenden();
  check(fehlerAn('nachricht')?.textContent === 'Die Nachricht ist zu lang (höchstens 3000 Zeichen).' && gesendet.length === 0, 'zu lange Nachricht (gezählt in Zeichen, nicht in UTF-16-Einheiten)');
  fuelle(dom, { nachricht: '😀'.repeat(3000) }); A.schirmEintragen({ zusammenfassung: 'Kuppel' }); await absenden();
  check(fehlerAn('nachricht')?.textContent === 'Die Nachricht ist zu lang (höchstens 3000 Zeichen).' && gesendet.length === 0, 'Schirm eingetragen und dadurch zu lang: Hinweis statt stillem Kürzen');

  // Erfolg: genau eine Anfrage, auch bei Doppelklick
  fuelle(dom, { name: '  Erika Muster ', email: ' Erika@Example.invalid ', nachricht: '' });
  A.schirmEintragen({ zusammenfassung: 'Kuppel · Plissee · Salbei', link: 'https://www.formsam.example/lampen?s=AbC' });
  dom.el('ls-nachricht').value += 'Fürs Esszimmer.  ';
  let freigabe; const haengt = new Promise((r) => { freigabe = r; });
  let waehrend = null;
  naechste = async () => { waehrend = { disabled: dom.knopf.disabled, busy: dom.knopf.attr['aria-busy'], text: dom.knopf.textContent }; await haengt; return antwort(200, { ok: true, id: 'AF-261214-TEST', antwortVon: 'hallo@formsam.example' }); };
  const p1 = absenden(), p2 = absenden();
  await sleep(20); const p3 = absenden();
  freigabe(); await Promise.all([p1, p2, p3]);
  const koerper = gesendet.length === 1 ? JSON.parse(gesendet[0].opts.body) : null;
  check(gesendet.length === 1 && gesendet[0].url === '/api/anfrage' && gesendet[0].opts.method === 'POST' && gesendet[0].opts.headers['Content-Type'] === 'application/json', 'drei Absende-Versuche während des Sendens: genau ein POST /api/anfrage', gesendet.length);
  check(JSON.stringify(koerper) === JSON.stringify({ anlass: 'angebot', name: 'Erika Muster', email: 'Erika@Example.invalid', nachricht: 'Mein Schirm: Kuppel · Plissee · Salbei\nhttps://www.formsam.example/lampen?s=AbC\n\nFürs Esszimmer.', website: '' }),
    'Körper: { anlass: "angebot", name, email, nachricht, website: "" } — getrimmt, sonst unverändert', koerper);
  check(waehrend?.disabled === true && waehrend.busy === 'true' && waehrend.text === 'Wird gesendet …' && dom.knopf.disabled === false && !('aria-busy' in dom.knopf.attr) && dom.knopf.textContent === 'Anfrage senden',
    'Knopf während des Sendens gesperrt („Wird gesendet …“), danach wieder wie vorher', waehrend);
  check(dom.form.hidden === true && dom.el('ls-fertig').hidden === false && dom.el('ls-fertig-text').textContent === 'Danke! Wir melden uns per E-Mail bei dir (von hallo@formsam.example).' && dom.fokus === 'ls-fertig',
    'Erfolg: Formular weg, Bestätigung mit Antwortadresse, Fokus dort', dom.el('ls-fertig-text').textContent);
  check(dom.el('ls-nachricht').value === '' && dom.el('ls-name').value.trim() === 'Erika Muster', 'Nachricht geleert, Name bleibt für die nächste Anfrage');
  // nächster Schirm nach dem Senden: Formular kommt zurück
  check(A.schirmEintragen({ zusammenfassung: 'Kegel · Glatt · Weiß', link: 'https://www.formsam.example/lampen?s=ZZZ' }) && dom.form.hidden === false && dom.el('ls-fertig').hidden === true
    && dom.el('ls-nachricht').value === 'Mein Schirm: Kegel · Glatt · Weiß\nhttps://www.formsam.example/lampen?s=ZZZ\n\n', 'weiterer Schirm nach dem Senden: Formular wieder da, neue Nachricht');

  // Antworten des Servers
  const fall = async (antw, vorher) => { gesendet.length = 0; naechste = antw; fuelle(dom); vorher?.(); await absenden(); };
  await fall(() => antwort(400, { ok: false, error: 'Bitte gib eine gültige E-Mail-Adresse an – dorthin bekommst du unsere Antwort.', feld: 'email' }));
  check(gesendet.length === 1 && fehlerAn('email')?.textContent.startsWith('Bitte gib eine gültige') && dom.el('ls-form-meldung').hidden === true && dom.form.hidden === false && dom.fokus === 'ls-email', '400 mit Feld: Fehler am Feld, Formular bleibt');
  await fall(() => antwort(429, { ok: false, error: 'Zu viele Anfragen – bitte versuch es später noch einmal.' }));
  check(dom.el('ls-form-meldung').hidden === false && dom.el('ls-form-meldung').textContent === 'Zu viele Anfragen – bitte versuch es später noch einmal.' && !fehlerAn('email'), '429: Meldung des Servers über dem Knopf, alter Feldfehler weg');
  await fall(() => antwort(400, { ok: false, error: 'Unbekanntes Feld.', feld: 'wunschfarbe' }));
  check(dom.el('ls-form-meldung').textContent === 'Unbekanntes Feld.', 'Fehler zu einem Feld, das es hier nicht gibt: als Meldung');
  await fall(() => antwort(503, '<html>Wartung</html>'));
  check(dom.el('ls-form-meldung').textContent === 'Der Shop antwortet gerade nicht – bitte versuch es gleich noch einmal.' && dom.form.hidden === false, 'keine JSON-Antwort: „Der Shop antwortet gerade nicht …“');
  await fall(() => antwort(500, { ok: false }));
  check(dom.el('ls-form-meldung').textContent === 'Das hat gerade nicht geklappt – bitte versuch es noch einmal.', 'Fehler ohne Text: allgemeine Meldung');
  await fall(() => { throw new TypeError('fetch failed'); });
  check(dom.el('ls-form-meldung').textContent === 'Keine Verbindung zum Shop – bitte prüf deine Internetverbindung und versuch es noch einmal.' && dom.knopf.disabled === false, 'kein Netz: Meldung, Knopf wieder frei');
  await dom.el('ls-nachricht').feuere('input');
  check(dom.el('ls-form-meldung').hidden === true && dom.el('ls-form-meldung').textContent === '', 'Tippen nimmt die Meldung weg');
  await fall(() => antwort(200, { ok: true, antwortVon: '' }), () => { dom.falle.value = 'https://spam.example'; });
  check(JSON.parse(gesendet[0].opts.body).website === 'https://spam.example' && dom.el('ls-fertig-text').textContent === 'Danke! Wir melden uns per E-Mail bei dir.', 'Fallen-Feld geht unverändert mit (der Server verwirft still); ohne Antwortadresse kein leeres „(von )“');
  globalThis.fetch = echtesFetch;
}

// ---------------------------------------------------------------------------
// Robustheit (Gegenprüfung „Sicherheit“): Farbkennungen, stummer Worker, Maskieren im Browser, Aufräumen der Bilder
// ---------------------------------------------------------------------------
console.log('\n— Robustheit: Farbkennungen, stummer Worker, Maskieren im Browser, Bilder aufräumen');
{
  const G = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
  const js = quelle('public/lampen/js/seite.js');

  // Farben: Der Shop erlaubt mehr Kennungen als die Kurzform des Konfigurators. Was seite.js ohnehin herausfiltert, gibt der Server
  // nicht aus — und sagt es einmal im Protokoll, statt die Farbe still verschwinden zu lassen.
  const fremd = [{ id: 'Mint_Gruen', name: 'Mint', hex: '#aaffcc' }, { id: 'GROSS', name: 'Groß', hex: '#aaffcc' }, { id: 'x'.repeat(30), name: 'Lang', hex: '#aaffcc' }, { id: 'farbe-m1x2y3z4', name: 'Neu', hex: '#112233' }];
  const gewarnt = [], warnAlt = console.warn;
  console.warn = (...a) => gewarnt.push(a.join(' '));
  let ids = [];
  try { for (let n = 0; n < 2; n++) ids = datenAus(seite({ farben: [...FARBEN, ...fremd] }))?.wert.farben.map((f) => f.id) || []; } finally { console.warn = warnAlt; }
  const traegt = (id) => G.normalisiere({ ...G.standard(), farbe: id }).farbe === id;
  check(ids.length > 0 && ids.every(traegt) && ids.includes('farbe-m1x2y3z4') && ids.includes('salbei') && fremd.filter((f) => !traegt(f.id)).length === 3 && fremd.every((f) => traegt(f.id) === ids.includes(f.id)),
    'Farben: #ls-daten nennt nur Kennungen, die die Kurzform trägt (dieselbe Probe wie seite.js) — „_“, Großbuchstaben, Überlänge fallen schon im Server heraus', ids);
  check(fremd.filter((f) => !traegt(f.id)).every((f) => gewarnt.filter((w) => w.includes(`„${f.id}“`) && w.includes('/lampen')).length === 1) && !gewarnt.some((w) => w.includes('„salbei“') || w.includes('„farbe-m1x2y3z4“')),
    'Farben: eine ausgelassene Farbe steht genau einmal im Protokoll (nicht bei jedem Seitenabruf)', gewarnt);

  // Worker: Meldet er sich und antwortet dann nicht (oder meldet sich nie), rechnet die Seite nach wenigen Sekunden selbst weiter.
  // Der Abschnitt aus seite.js läuft hier mit einer gestellten Uhr und einem gestellten Worker.
  const von = js.indexOf('/* ---------- Dreiecksnetz'), bis = js.indexOf('function nimmNetz(');
  const abschnitt = von > 0 && bis > von ? js.slice(von, bis).replaceAll('import.meta.url', '"http://test.invalid/lampen/js/seite.js"') : '';
  const lauf = ({ bereitNach, antwortNach, stummZuerst = 0, versteckt = () => false }) => {
    let jetzt = 0, nr = 0;
    const termine = new Map(), netze = [], arbeiter = [];
    const uhr = { setTimeout: (fn, ms = 0) => { termine.set(++nr, { t: jetzt + ms, fn }); return nr; }, clearTimeout: (id) => { termine.delete(id); } };
    const vor = (t) => { for (;;) { let n = null; for (const [id, e] of termine) if (e.t <= t && (!n || e.t < n[1].t)) n = [id, e]; if (!n) break; termine.delete(n[0]); jetzt = Math.max(jetzt, n[1].t); n[1].fn(); } jetzt = Math.max(jetzt, t); };
    class Worker {
      // stummZuerst: so viele zuerst gestartete Worker melden sich nie (Chrome lässt einen frischen Modul-Worker gelegentlich hängen)
      constructor() { const still = arbeiter.length < stummZuerst; arbeiter.push(this); this.beendet = false; this.post = []; this.bereitUm = bereitNach == null || still ? Infinity : jetzt + bereitNach; if (this.bereitUm < Infinity) uhr.setTimeout(() => this.sag({ bereit: true, kann: true }), bereitNach); }
      sag(data) { if (!this.beendet) this.onmessage?.({ data }); }
      postMessage(m) { this.post.push({ nr: m.nr, um: jetzt }); if (antwortNach != null && this.bereitUm < Infinity) uhr.setTimeout(() => this.sag({ nr: m.nr, ok: true, netz: { pos: [0], idx: [0], von: 'worker', nr: m.nr } }), Math.max(this.bereitUm - jetzt, 0) + antwortNach); }
      terminate() { this.beendet = true; }
    }
    // Uhr und Sichtbarkeit des Tabs sind gestellt: document.hidden und Date.now() gehören zur Wache (zu spät klingelnder Wecker)
    const teil = new Function('G', 'cfg', 'formKode', 'nimmNetz', 'Worker', 'setTimeout', 'clearTimeout', 'console', 'document', 'Date', `${abschnitt}\nreturn { planeNetz };`)(
      { baueSchirm: () => ({ pos: [0], idx: [0], von: 'seite' }) }, { form: 'kuppel' }, () => 'kode', (netz) => netze.push({ von: netz.von, um: jetzt, nr: netz.nr }), Worker, uhr.setTimeout, uhr.clearTimeout, { info() {} },
      { get hidden() { return !!versteckt(jetzt); } }, { now: () => jetzt });
    teil.planeNetz(false);
    return { vor, netze, arbeiter, planeNetz: teil.planeNetz, schlaf: (ms) => { jetzt += ms; } };
  };
  try {
    const stumm = lauf({ bereitNach: 200, antwortNach: null });
    stumm.vor(10000);
    check(stumm.netze.length === 1 && stumm.netze[0].von === 'seite' && stumm.netze[0].um <= 10000 && stumm.arbeiter.length === 1 && stumm.arbeiter[0].beendet,
      'Worker meldet sich und antwortet dann nie: nach höchstens 10 s beendet, die Seite baut das Netz selbst', stumm.netze);
    stumm.planeNetz(false); stumm.vor(10100);
    check(stumm.netze.length === 2 && stumm.netze[1].von === 'seite' && stumm.arbeiter.length === 1, '… und es bleibt dabei: kein zweiter Worker, der nächste Bau läuft gleich auf der Seite', stumm.netze);
    const tot = lauf({ bereitNach: null, antwortNach: null });
    tot.vor(10000);
    check(tot.netze.length === 1 && tot.netze[0].von === 'seite' && tot.arbeiter[0].beendet, 'Worker meldet sich gar nicht: ebenfalls nach höchstens 10 s auf der Seite gebaut', tot.netze);
    const langsam = lauf({ bereitNach: 3000, antwortNach: 3000 });
    langsam.vor(30000);
    check(langsam.netze.length === 1 && langsam.netze[0].von === 'worker' && !langsam.arbeiter[0].beendet, 'Langsamer, aber gesunder Worker (3 s Laden, 3 s Bau) wird nicht abgeschossen', langsam.netze);
    check(langsam.arbeiter.length === 2 && langsam.arbeiter[1].beendet, '… der nach 2,5 s daneben gestartete zweite Worker wird beendet, sobald sich der erste meldet', langsam.arbeiter.map((w) => w.beendet));
    check(tot.arbeiter.length === 3 && tot.arbeiter.every((w) => w.beendet) && tot.netze[0].um >= 8000 && tot.netze[0].um <= 8400, `… dabei höchstens zwei Anstöße (drei Worker), alle beendet; die Seite übernimmt nach ${tot.netze[0]?.um} ms`, tot.arbeiter.length);
    // Anstoß: der erste Worker bleibt stumm, der zweite (nach 2,5 s daneben gestartet) meldet sich — er übernimmt samt offenem Auftrag
    const anstoss = lauf({ bereitNach: 20, antwortNach: 50, stummZuerst: 1 });
    anstoss.vor(2400); const vorAnstoss = anstoss.arbeiter.length;
    anstoss.vor(20000);
    check(vorAnstoss === 1 && anstoss.arbeiter.length === 2 && anstoss.arbeiter[0].beendet && !anstoss.arbeiter[1].beendet && anstoss.netze.length === 1 && anstoss.netze[0].von === 'worker' && anstoss.netze[0].um === 2570
      && anstoss.arbeiter[1].post.length === 1 && anstoss.arbeiter[1].post[0].nr === 1,
    `Anstoß: bleibt der erste Worker stumm, startet nach 2,5 s ein zweiter; der bekommt den offenen Auftrag, der erste wird beendet (Netz aus dem Worker nach ${anstoss.netze[0]?.um} ms statt nach 8 s von der Seite)`, [anstoss.netze, anstoss.arbeiter.map((w) => w.beendet)]);
    anstoss.planeNetz(false); anstoss.vor(20100);
    check(anstoss.netze.length === 2 && anstoss.netze[1].von === 'worker' && anstoss.arbeiter.length === 2, '… danach rechnet der zweite Worker weiter, kein dritter entsteht', anstoss.netze);
    const anstoss2 = lauf({ bereitNach: 20, antwortNach: 50, stummZuerst: 2 });
    anstoss2.vor(20000);
    check(anstoss2.arbeiter.length === 3 && anstoss2.arbeiter[0].beendet && anstoss2.arbeiter[1].beendet && !anstoss2.arbeiter[2].beendet && anstoss2.netze.length === 1 && anstoss2.netze[0].von === 'worker' && anstoss2.netze[0].um === 5070,
      '… bleiben die ersten beiden stumm, rettet der dritte (nach 5 s) – immer noch vor der Frist von 8 s', [anstoss2.netze, anstoss2.arbeiter.map((w) => w.beendet)]);
    const gesund = lauf({ bereitNach: 200, antwortNach: 50 });
    gesund.vor(20000);
    check(gesund.arbeiter.length === 1 && !gesund.arbeiter[0].beendet && gesund.netze.length === 1 && gesund.netze[0].von === 'worker', 'Gesunder Worker (meldet sich nach 0,2 s): kein Anstoß, kein zweiter Worker', gesund.arbeiter.length);
    // Wache ohne Fehlalarm: Tab im Hintergrund, Rechner im Ruhezustand, Antwort liegt schon bereit
    const hinten = lauf({ bereitNach: 200, antwortNach: 9000, versteckt: (t) => t < 8000 });
    hinten.vor(30000);
    const vorn = lauf({ bereitNach: 200, antwortNach: 9000 });
    vorn.vor(30000);
    check(hinten.netze.length === 1 && hinten.netze[0].von === 'worker' && !hinten.arbeiter[0].beendet && vorn.netze.length === 1 && vorn.netze[0].von === 'seite' && vorn.netze[0].um >= 6500 && vorn.netze[0].um <= 6540 && vorn.arbeiter[0].beendet,
      'Wache: klingelt der Wecker, während der Tab im Hintergrund ist, wird er neu gestellt (Antwort nach 9 s kommt aus dem Worker) – im Vordergrund übernimmt die Seite nach 6 s + 0,3 s Nachfrist', [hinten.netze, vorn.netze]);
    const ruhe = lauf({ bereitNach: 200, antwortNach: 7000 });
    ruhe.vor(1000); ruhe.schlaf(20000); ruhe.vor(22000);
    check(ruhe.netze.length === 1 && ruhe.netze[0].von === 'worker' && !ruhe.arbeiter[0].beendet, 'Wache: nach dem Ruhezustand des Rechners (Wecker klingelt 15 s zu spät) wird der gesunde Worker nicht abgeschaltet', ruhe.netze);
    const knapp = lauf({ bereitNach: 200, antwortNach: 6100 }), zuSpaet = lauf({ bereitNach: 200, antwortNach: 6400 });
    knapp.vor(30000); zuSpaet.vor(30000);
    check(knapp.netze.length === 1 && knapp.netze[0].von === 'worker' && !knapp.arbeiter[0].beendet && zuSpaet.netze.length === 1 && zuSpaet.netze[0].von === 'seite' && zuSpaet.arbeiter[0].beendet,
      'Wache: eine Antwort in der Nachfrist (0,1 s nach dem Wecker) zählt noch; 0,4 s danach übernimmt die Seite', [knapp.netze, zuSpaet.netze]);
    // Ziehen am Regler: gedrosselt (alle 40 ms), nie zwei Aufträge zugleich, der neueste Stand gewinnt
    const zug = lauf({ bereitNach: 10, antwortNach: 30 });
    zug.vor(100);
    for (let t = 100; t < 400; t += 8) { zug.vor(t); zug.planeNetz(true); }
    const letzter = 1 + Math.ceil(300 / 8);
    zug.vor(2000);
    const post = zug.arbeiter[0].post, antwortUm = new Map(zug.netze.map((n) => [n.nr, n.um]));
    const ueberlappt = post.filter((p, i) => i > 0 && !(antwortUm.get(post[i - 1].nr) <= p.um));
    check(zug.arbeiter.length === 1 && post.length >= 5 && post.length <= 12 && ueberlappt.length === 0 && post.every((p, i) => i === 0 || p.nr > post[i - 1].nr) && post.at(-1).nr === letzter && zug.netze.at(-1).nr === letzter && zug.netze.at(-1).um <= 400 + 80,
      `Ziehen: ${letzter - 1} Reglerschritte in 0,3 s geben ${post.length - 1} Aufträge an den Worker (erst nach 40 ms, dann im Takt seiner Antworten – gedrosselt, nicht entprellt), nie zwei zugleich; das letzte Netz ist der letzte Stand, ${zug.netze.at(-1)?.um - 396} ms nach dem letzten Schritt`, [post, zug.netze.slice(-2)]);
  } catch (e) { check(false, 'Worker-Wache: Abschnitt „Dreiecksnetz“ aus seite.js ließ sich nicht ausführen', String(e?.message || e)); }

  // Maskieren im Browser: Jede Einsetzung in eine HTML-Vorlage von seite.js geht durch esc(…) oder ist ein bekannter, selbst gebauter
  // Baustein. Ein vergessenes esc() (Farbname, Hinweistext, Name einer Idee) macht diese Prüfung rot.
  const vorlagen = (src) => {
    const aus = []; let i = 0;
    const kode = (inEinsetzung) => {
      let text = '', tiefe = 0, letztes = '';
      while (i < src.length) {
        const z = src[i];
        if (z === '`') { vorlage(); text += '§'; letztes = '§'; continue; }
        if (z === "'" || z === '"') { const a = i++; while (i < src.length && src[i] !== z) i += src[i] === '\\' ? 2 : 1; i++; text += src.slice(a, i); letztes = z; continue; }
        if (z === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
        if (z === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
        if (z === '/' && (letztes === '' || '(,=:[!&|?{};>+'.includes(letztes))) {                  // regulärer Ausdruck
          const a = i++; let klasse = false;
          while (i < src.length && (src[i] !== '/' || klasse)) { if (src[i] === '\\') i++; else if (src[i] === '[') klasse = true; else if (src[i] === ']') klasse = false; i++; }
          i++; text += src.slice(a, i); letztes = '/'; continue;
        }
        if (z === '{') tiefe++;
        if (z === '}') { if (inEinsetzung && tiefe === 0) { i++; return text; } tiefe--; }
        text += z; if (!/\s/.test(z)) letztes = z; i++;
      }
      return text;
    };
    const vorlage = () => {
      const start = i++; let roh = ''; const ausdruecke = [];
      while (i < src.length && src[i] !== '`') {
        if (src[i] === '\\') { roh += src.slice(i, i + 2); i += 2; continue; }
        if (src[i] === '$' && src[i + 1] === '{') { i += 2; ausdruecke.push(kode(true).trim()); roh += '${}'; continue; }
        roh += src[i++];
      }
      i++;
      aus.push({ zeile: src.slice(0, start).split('\n').length, roh, ausdruecke });
    };
    kode(false);
    return aus;
  };
  // Ein ganzer Aufruf name(…): die Klammer hinter dem Namen schließt erst am Ende des Ausdrucks
  const ganzerAufruf = (a, name) => {
    if (!a.startsWith(`${name}(`) || !a.endsWith(')')) return false;
    let tiefe = 0;
    for (let n = name.length; n < a.length; n++) { if (a[n] === '(') tiefe++; else if (a[n] === ')' && --tiefe === 0) return n === a.length - 1; }
    return false;
  };
  const FEST = "(?:§|'[^'<>]*')";                                    // verschachtelte Vorlage (wird selbst geprüft) oder fester Text ohne Tags
  const erlaubt = (a) => ganzerAufruf(a, 'esc') || ganzerAufruf(a, 'B.formBild') || ganzerAufruf(a, 'B.musterBild')
    || ['kopf', 'tid', 'id', 'zeichnung', 'bild', 'px'].includes(a)       // in seite.js selbst gebaut: Vorlage mit esc, Zähler, encodeURIComponent, Zeichnung, <img> aus id, Bildgröße (Zahl)
    || new RegExp(`^[^?§'"]+ \\? ${FEST} : ${FEST}$`).test(a)        // Bedingung wählt zwischen festen Stücken
    || /^\w+\.map\(\((\w+)\) => §\)\.join\(''\)$/.test(a) || a === "liste.map(kachel).join('')";
  const offen = (src) => vorlagen(src).filter((v) => /<[a-z/!]|=\s*"/i.test(v.roh)).flatMap((v) => v.ausdruecke.filter((a) => !erlaubt(a)).map((a) => `Zeile ${v.zeile}: \${${a.slice(0, 80)}}`));
  const html = vorlagen(js).filter((v) => /<[a-z/!]|=\s*"/i.test(v.roh));
  const farbKnopf = html.find((v) => v.roh.includes('class="ls-farbe"'));
  check(html.length >= 10 && JSON.stringify(farbKnopf?.ausdruecke) === `["esc(f.id)","esc(f.hex)","esc(f.finish)","esc(f.name)","zusatz(f) ? § : ''"]` && offen(js).length === 0
    && /id = encodeURIComponent\(i\.id\)/.test(js) && /const zeichnung = B\.ersatzBild\(/.test(js) && /const px = \d+,/.test(js) && /const kachel = \(o\) => `<button/.test(js),
    `seite.js: jede Einsetzung in HTML (${html.length} Vorlagen) ist maskiert (esc) oder ein selbst gebauter Baustein`, offen(js));
  const vergessen = [['${esc(f.name)}', '${f.name}'], ['<li>${esc(p)}</li>', '<li>${p}</li>'], ['${esc(i.name || \'\')}', '${i.name || \'\'}'], ['title="${esc(strich(o.satz))}"', 'title="${strich(o.satz)}"'], ['data-farbe="${esc(f.id)}"', 'data-farbe="${f.id}"']];
  check(vergessen.every(([alt, neu]) => js.includes(alt) && offen(js.replace(alt, neu)).length === 1), 'Gegenprobe: ein vergessenes esc() bei Farbname, Hinweis, Ideen-Name, Titel oder Kennung fällt auf',
    vergessen.map(([alt, neu]) => (js.includes(alt) ? offen(js.replace(alt, neu)).length : 'Stelle fehlt')));
  const escQuelle = js.match(/^const esc = [^\n]+;$/m)?.[0] || '';
  const escTat = escQuelle ? new Function(`${escQuelle}\nreturn esc;`)() : () => '<';
  const andere = ['public/lampen/js/seite.js', 'public/lampen/js/anfrage.js'].map(quelle);
  check(escTat('<img src=x onerror=alert(1)>"&\'') === '&lt;img src=x onerror=alert(1)&gt;&quot;&amp;\'' && escTat(null) === '' && !andere.some((s) => /insertAdjacentHTML|outerHTML|document\.write|\beval\(|new Function/.test(s))
    && !/innerHTML/.test(andere[1]) && [...js.matchAll(/innerHTML = (?!sichtbar\.map|farben\.map|G\.FORMEN\.map|ideen\.map|html;|B\.massSkizze\(|B\.ersatzBild\()/g)].length === 0,
    'seite.js: esc() maskiert < > & "; HTML entsteht nur an den bekannten Stellen (kein insertAdjacentHTML, outerHTML, document.write; anfrage.js ganz ohne innerHTML)');

  // tools/lampen-bilder.mjs --aufraeumen: Bilder ohne Idee wandern in einen Papierkorb (sie sind nicht im Git), eine leere Ideenliste
  // räumt gar nichts weg. Die beiden Funktionen des Werkzeugs laufen hier gegen einen eigenen Ordner.
  const wz = quelle('tools/lampen-bilder.mjs');
  const fnVerwaiste = wz.match(/^function verwaiste\(kennungen\) \{[\s\S]*?\n\}/m)?.[0], fnKorb = wz.match(/^function inPapierkorb\(namen[^\n]*\) \{[\s\S]*?\n\}/m)?.[0];
  const WERK = path.join(ROOT, 'tmp-tests', 'test-lampen-werkzeug'), ZIEL = path.join(WERK, 'img'), HIER = path.join(WERK, 'bilder');
  rmSync(WERK, { recursive: true, force: true });
  try {
    mkdirSync(ZIEL, { recursive: true });
    const namen = ['alt-600.webp', 'alt-1200.webp', 'alt-an-600.webp', 'alt-an-1200.webp', 'bleibt-600.webp', 'bleibt-an-1200.webp', 'ohne-cfg-600.webp', 'hero-1600.webp', 'hero-800.webp', 'teaser-1-800.webp', 'teaser-1-400.webp', 'notiz.txt'];
    for (const n of namen) writeFileSync(path.join(ZIEL, n), `Bild ${n}`);
    const werkzeug = new Function('path', 'ZIEL', 'HIER', 'existsSync', 'readdirSync', 'mkdirSync', 'renameSync', 'copyFileSync', 'unlinkSync', `${fnVerwaiste || ''}\n${fnKorb || ''}\nreturn { verwaiste: typeof verwaiste === 'function' ? verwaiste : null, inPapierkorb: typeof inPapierkorb === 'function' ? inPapierkorb : null };`)(
      path, ZIEL, HIER, existsSync, readdirSync, mkdirSync, renameSync, copyFileSync, unlinkSync);
    const alt = werkzeug.verwaiste?.(['bleibt', 'ohne-cfg']) || [];
    const korb = werkzeug.inPapierkorb?.(alt, new Date(Date.UTC(2026, 11, 15, 3, 4, 5)));
    const imKorb = korb && existsSync(korb) ? readdirSync(korb).sort() : [];
    check(JSON.stringify(alt) === '["alt-1200.webp","alt-600.webp","alt-an-1200.webp","alt-an-600.webp"]' && typeof korb === 'string' && path.relative(HIER, korb) === path.join('papierkorb', '2026-12-15T03-04-05-000Z')
      && JSON.stringify(imKorb) === JSON.stringify(alt) && readFileSync(path.join(korb, 'alt-600.webp'), 'utf8') === 'Bild alt-600.webp'
      && JSON.stringify(readdirSync(ZIEL).sort()) === JSON.stringify(namen.filter((n) => !alt.includes(n)).sort()),
      'lampen-bilder --aufraeumen: Bilder ohne Idee liegen danach unversehrt im Papierkorb (tmp-tests/lampen/bilder/papierkorb/<Zeitpunkt>/); Titel, Teaser, Fremdes und Bilder bekannter Ideen bleiben', { alt, korb, imKorb });
    check(werkzeug.inPapierkorb?.([]) === null && !/unlinkSync\(path\.join\(ZIEL/.test(wz) && (wz.match(/unlinkSync\(/g) || []).length === 1
      && /if \(aufraeumen && !bekannt\.length\) fehler\.push\(/.test(wz) && /else if \(aufraeumen\) \{ const korb = inPapierkorb\(alt\);/.test(wz) && /const alt = verwaiste\(bekannt\);/.test(wz),
      'lampen-bilder --aufraeumen: kein Löschen ohne Sicherung; bei leerer Ideenliste wird nicht aufgeräumt, sondern ein Fehler gemeldet');
    check(/for \(const i of genannt\) if \(!i\.cfg\) fehler\.push\(/.test(wz) && /bekannt: genannt\.map\(\(i\) => String\(i\.id\)\)/.test(wz),
      'lampen-bilder: eine Idee ohne cfg wird als Fehler gemeldet, ihre Bilder gelten nicht als verwaist');
  } catch (e) { check(false, 'lampen-bilder --aufraeumen: Funktionen des Werkzeugs ließen sich nicht ausführen', String(e?.message || e)); }
  finally { rmSync(WERK, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------------------
// Texte und Bedienung (Gegenprüfung „Texte“): Druck-Check, STL-Hinweis, Ideen als 3D-Darstellungen, sichtbare Sätze, Tastatur
// ---------------------------------------------------------------------------
console.log('\n— Texte und Bedienung: Druck-Check, STL-Hinweis, 3D-Darstellungen, sichtbare Sätze, Tastatur');
{
  const G = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
  const js = quelle('public/lampen/js/seite.js'), drei = quelle('public/lampen/js/lampen-3d.js'), css = quelle('public/lampen/lampen.css');
  const h = seite(), ohne = seite({ stl: false });
  const de = (n, stellen = 1) => String(Math.round(n * 10 ** stellen) / 10 ** stellen).replace('.', ',');
  const zeile = (n) => js.match(new RegExp('^const ' + n + ' = [^\\n]+$', 'm'))?.[0] || '';
  const funktion = (n) => js.match(new RegExp('^function ' + n + '\\(\\) \\{[\\s\\S]*?\\n\\}', 'm'))?.[0] || '';
  const el = () => ({ textContent: '', innerHTML: '', dataset: {}, className: '', kinder: [], merkmale: {}, removeAttribute() {}, querySelector() { return this.kinder[0] || null; }, append(k) { this.kinder.push(k); },
    getAttribute(n) { return this.merkmale[n] ?? null; }, setAttribute(n, w) { this.merkmale[n] = String(w); } });

  // Druck-Check: zeigeInfo() aus seite.js läuft mit einem gestellten DOM und dem echten Geometrie-Modul
  const hilfen = ['strich', 'zahl', 'esc', 'oberflaecheVon', 'formKode', 'masseText'].map(zeile).join('\n');
  const druckCheck = (kode, aendern = (i) => i) => {
    const cfg = G.dekodiere(kode), info = aendern({ ...G.baueSchirm(cfg, { qualitaet: 'vorschau' }).info });
    const dom = { 'ls-check': el(), 'ls-tiefe-zeile': el(), 'ls-masse': el() };
    new Function('G', 'cfg', 'info', 'infoKode', '$', 'document', hilfen + '\n' + funktion('zeigeInfo') + '\nzeigeInfo();')(G, cfg, info, G.kodiere({ ...cfg, farbe: 'x' }), (id) => dom[id] || null, { createElement: el });
    const html = dom['ls-check'].innerHTML;
    return { titel: html.match(/<strong class="ls-check-titel">([^<]*)</)?.[1], punkte: [...html.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1]), regler: dom['ls-tiefe-zeile'].kinder[0]?.textContent || '', info };
  };
  try {
    const glatt = druckCheck('kuppel.220x160.plissee.a48.t4.d0.elfenbein');
    check(glatt.punkte.includes('Ring mit ' + de(G.KENNWERTE.LOCH_D) + '-mm-Loch für E27-Fassungen mit Außengewinde und Schraubring') && !/E27-Fassungen mit Schraubring/.test(js),
      'Druck-Check: der Ring passt auf „E27-Fassungen mit Außengewinde und Schraubring“ (nie ohne das Außengewinde)', glatt.punkte);
    const nein = druckCheck('kuppel.220x160.plissee.a48.t4.d0.elfenbein', (i) => ({ ...i, druckbar: false }));
    check(glatt.titel === 'Ohne Stützen druckbar' && glatt.punkte.some((p) => /^Berechneter Überhang höchstens etwa \d+° \(Grenze \d+°\)$/.test(p))
      && nein.titel === 'Diese Einstellung können wir nicht drucken' && ![glatt, nein].some((x) => [x.titel, ...x.punkte].some((p) => /geprüft|getestet|probegedruckt/.test(p))),
    'Druck-Check: „Ohne Stützen druckbar“ steht neben dem berechneten Überhang, ohne Aussage über einen Probedruck; sonst „können wir nicht drucken“', [glatt.titel, glatt.punkte, nein.titel]);
    // Begrenzte Tiefe: EIN Satz dazu, nicht zwei mit verschiedenen Wörtern und Zahlen. Der Hinweis des Geometrie-Moduls ist hier gestellt
    // (Wortlaut vom 15.12.2026), damit die Prüfung nicht an dessen Zahlen hängt.
    const reliefSatz = 'Relief an den schrägen Stellen nur 0,33 statt 1,3 mm hoch – höher ließe es sich dort nicht ohne Stützen drucken.';
    const relief = druckCheck('kuppel.220x160.waben.a36.t1k3.elfenbein', (i) => ({ ...i, tiefeBegrenzt: 0.33, hinweise: [reliefSatz] }));
    const reliefOhne = druckCheck('kuppel.220x160.waben.a36.t1k3.elfenbein', (i) => ({ ...i, tiefeBegrenzt: 0.33, hinweise: [] }));
    check(relief.punkte.filter((p) => /0,33/.test(p)).join('|') === reliefSatz && !relief.punkte.some((p) => p.startsWith('Tiefe des Musters'))
      && reliefOhne.punkte.includes('Tiefe des Musters auf 0,33 mm begrenzt'),
    'Druck-Check: begrenztes Relief steht einmal da (Hinweis der Geometrie), die eigene Zeile nur, wenn die Geometrie nichts sagt — mit derselben Zahl', relief.punkte);
    const falte = druckCheck('kuppel.220x160.rippen.a60.t6.d0.elfenbein', (i) => ({ ...i, tiefeBegrenzt: 4.03, hinweise: ['Tiefe hier höchstens 4,03 mm – bei dieser Anzahl würde das Muster sonst zu eng.'] }));
    check(relief.regler === 'An den schrägen Stellen wirksam: 0,33 mm – warum, steht unten im Druck-Check.' && falte.regler === 'Wirksam sind hier 4,03 mm – warum, steht unten im Druck-Check.'
      && !falte.punkte.some((p) => p.startsWith('Tiefe des Musters')), 'Regler „Tiefe“: gleiche Zahl wie im Druck-Check; beim Relief „an den schrägen Stellen“', [relief.regler, falte.regler]);
    // … und mit den echten Hinweisen der Geometrie: wo sie begrenzt, sagt die Seite es nicht ein zweites Mal
    const echt = ['kuppel.220x160.waben.a36.t1k3.elfenbein', 'kuppel.220x160.rippen.a60.t6.d0.elfenbein'].map((k) => druckCheck(k));
    check(echt.every((e) => !e.info.tiefeBegrenzt || (e.info.hinweise.some((x) => /tiefe|relief/i.test(x)) && !e.punkte.some((p) => p.startsWith('Tiefe des Musters')))),
      'Druck-Check mit den echten Hinweisen der Geometrie (Waben, Rippen): keine doppelte Zeile zur Tiefe', echt.map((e) => e.punkte));
  } catch (e) { check(false, 'Druck-Check: zeigeInfo() aus seite.js ließ sich nicht ausführen', String(e?.stack || e).slice(0, 400)); }

  // Zwischenüberschriften der Oberflächen beschreiben den Schirm, sie versprechen keine Lichtwirkung
  const familien = js.match(/^const FAMILIEN = \[[\s\S]*?^\];/m)?.[0] || '';
  check((familien.match(/^\s+\['/gm) || []).length === 3 && !/Licht|leucht|Schatten|strahl|Raum/i.test(familien), 'Oberflächen: Zwischenüberschriften ohne Aussage zu Licht und Schatten im Raum', familien);

  // „Gut zu wissen“ und STL: berechnet; nur LED. Die Karte verspricht nur, was der Konfigurator wirklich rechnet.
  const wissen = inhaltText('<main' + h.slice(h.indexOf('id="ls-wissen"'), h.indexOf('id="ls-anfrage"')) + '</main>');
  const imBrowser = ['seite.js', 'schirm-arbeiter.js', 'lampen-3d.js', 'schirm-bilder.js'].map((n) => quelle('public/lampen/js/' + n)).join('\n');
  check(wissen.includes('Ohne Stützen druckbar') && (/pruefeDruck\(/.test(imBrowser) || !wissen.includes('beginnt in der Luft')),
    'Gut zu wissen: „nichts beginnt in der Luft“ steht nur da, wenn der Konfigurator es auch nachrechnet (pruefeDruck läuft im Browser nicht)');
  const stlHin = h.match(/<p class="ls-klein" id="ls-stl-hinweis">([^<]+)<\/p>/)?.[1] || '';
  check(/<button type="button" class="btn btn-umriss" aria-describedby="ls-stl-hinweis" id="ls-stl">STL laden<\/button>/.test(h) && stlHin.includes('Druckdatei') && stlHin.includes('berechnet aus deinen Einstellungen')
    && stlHin.includes('nur für LED-Leuchtmittel') && !ohne.includes('ls-stl-hinweis') && !/voller Qualität/.test(js),
  'STL: dauerhafter Hinweis am Knopf (Druckdatei, berechnet, nur LED), ohne STL kein Hinweis; die Meldung verspricht keine „volle Qualität“', stlHin);
  const selbst = wissen.slice(wissen.lastIndexOf('Selbst drucken'));
  check(selbst.includes('berechnet aus deinen Einstellungen') && selbst.includes('nur für LED-Leuchtmittel gedacht') && selbst.includes('Glüh- und Halogenlampen werden für gedruckten Kunststoff zu heiß.'),
    'Gut zu wissen, „Selbst drucken“: Datei berechnet, auch der eigene Druck nur für LED', selbst);

  // Ideen: vorgerenderte Bilder heißen „3D-Darstellungen“ (wie Titelbild und Startseite) — nur, wenn es Bilder gibt
  const ideenTeil = h.slice(h.indexOf('id="ls-ideen"'), h.indexOf('id="ls-fassung"')), mitBildern = (datenAus(h)?.wert.bilder || []).length > 0;
  check(h.indexOf('id="ls-ideen"') > 0 && ideenTeil.includes('<p class="ls-hinweis ls-nur-js" id="ls-ideen-hinweis">3D-Darstellungen, keine Fotos.</p>') === mitBildern,
    'Ideen: Zeile „3D-Darstellungen, keine Fotos.“ über den Karten (Bilder vorhanden: ' + (mitBildern ? 'ja' : 'nein') + ')');

  // Satz zur gewählten Form und Oberfläche: sichtbar unter den Kacheln (nicht nur im title), mit der Gruppe verknüpft
  check(/<div class="ls-gruppe" role="group" aria-labelledby="ls-t-form" aria-describedby="ls-form-hinweis">[\s\S]*?<div class="ls-kacheln" id="ls-formen"><\/div>\n<p class="ls-hinweis" id="ls-form-hinweis"><\/p>/.test(h)
    && /<div class="ls-gruppe" role="group" aria-labelledby="ls-t-oberflaeche" aria-describedby="ls-oberflaeche-hinweis">[\s\S]*?<div class="ls-familien" id="ls-oberflaechen"><\/div>\n<p class="ls-hinweis" id="ls-oberflaeche-hinweis"><\/p>/.test(h),
  'Gerüst: Platz für den Satz zur gewählten Form und Oberfläche (#ls-form-hinweis, #ls-oberflaeche-hinweis), per aria-describedby an der Gruppe');
  try {
    const leinwand = el(), dom = { 'ls-zusammen': el(), 'ls-farbe-hinweis': el(), 'ls-form-hinweis': el(), 'ls-oberflaeche-hinweis': el(), 'ls-buehne': { querySelector: (q) => (q === 'canvas[role="img"]' ? leinwand : null) } };
    const cfg = G.dekodiere('kuppel.220x160.plissee.a48.t4.d0.elfenbein');
    const zeige = (licht, modus) => new Function('G', 'cfg', 'licht', 'modus', '$', 'farbeVon', 'farbHinweis', ['strich', 'formVon', 'oberflaecheVon'].map(zeile).join('\n') + '\n' + funktion('zeigeTexte') + '\n' + funktion('beschrifteBuehne') + '\nzeigeTexte();')(
      G, cfg, licht, modus, (id) => dom[id] || null, () => ({ name: 'Elfenbein' }), () => '');
    zeige(false, 'haengend');
    const form = G.FORMEN.find((x) => x.id === cfg.form), ob = G.OBERFLAECHEN.find((x) => x.id === cfg.oberflaeche), gedanke = (t) => t.replace(/\s*—\s*/g, ' – ');
    const aus = leinwand.merkmale['aria-label'];
    check(!!form?.satz && !!ob?.satz && dom['ls-form-hinweis'].textContent === gedanke(form.satz) && dom['ls-oberflaeche-hinweis'].textContent === gedanke(ob.satz),
      'seite.js: der Satz der gewählten Form und Oberfläche steht sichtbar unter den Kacheln', [dom['ls-form-hinweis'].textContent, dom['ls-oberflaeche-hinweis'].textContent]);
    zeige(true, 'stehend');
    check(aus === '3D-Ansicht: ' + form.name + ', ' + ob.name + ', Elfenbein, hängend, Licht aus' && leinwand.merkmale['aria-label'] === '3D-Ansicht: ' + form.name + ', ' + ob.name + ', Elfenbein, stehend, Licht an'
      && (js.match(/\bbeschrifteBuehne\(\);/g) || []).length >= 4, '3D-Leinwand: Beschriftung nennt Form, Oberfläche, Farbe, Aufstellung und Licht und folgt jeder Änderung', [aus, leinwand.merkmale['aria-label']]);
  } catch (e) { check(false, 'seite.js: zeigeTexte()/beschrifteBuehne() ließen sich nicht ausführen', String(e?.stack || e).slice(0, 400)); }

  // 3D-Leinwand mit der Tastatur: fokussierbar, Pfeiltasten drehen in den Grenzen der Maus, Fokusrahmen sichtbar
  try {
    const taste = drei.match(/^  const aufTaste = \(e\) => \{[\s\S]*?\n  \};/m)?.[0] || '';
    const V = (x, y, z) => ({ x, y, z, clone() { return V(this.x, this.y, this.z); }, sub(o) { this.x -= o.x; this.y -= o.y; this.z -= o.z; return this; }, add(o) { this.x += o.x; this.y += o.y; this.z += o.z; return this; },
      length() { return Math.hypot(this.x, this.y, this.z); }, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, multiplyScalar(k) { this.x *= k; this.y *= k; this.z *= k; return this; } });
    const GRAD = Math.PI / 180, camera = { position: V(0, 100, 600) }, controls = { target: V(0, 100, 0), minAzimuthAngle: -72 * GRAD, maxAzimuthAngle: 72 * GRAD, minPolarAngle: 52 * GRAD, maxPolarAngle: 128 * GRAD, neu: 0, update() { this.neu++; } };
    let bestellt = 0;
    const aufTaste = new Function('camera', 'controls', 'klemme', 'GRAD', 'bestelle', taste + '\nreturn aufTaste;')(camera, controls, (x, a, b) => Math.min(b, Math.max(a, x)), GRAD, () => { bestellt++; });
    const druck = (key, mehr = {}) => { let gehalten = false; aufTaste({ key, preventDefault() { gehalten = true; }, ...mehr }); return gehalten; };
    const lage = () => { const v = camera.position.clone().sub(controls.target); return { rund: Math.atan2(v.x, v.z) / GRAD, hoch: Math.acos(v.y / v.length()) / GRAD, weit: v.length() }; };
    const a = druck('ArrowLeft'), nachLinks = lage();
    for (let n = 0; n < 30; n++) druck('ArrowRight');
    const amRand = lage();
    for (let n = 0; n < 30; n++) druck('ArrowUp');
    const oben = lage(), fremd = druck('a'), mitStrg = druck('ArrowLeft', { ctrlKey: true }), danach = lage();
    check(a && Math.abs(nachLinks.rund - 8) < 1e-6 && Math.abs(nachLinks.hoch - 90) < 1e-6 && Math.abs(amRand.rund + 72) < 1e-6 && Math.abs(oben.hoch - 128) < 1e-6 && Math.abs(oben.weit - 600) < 1e-6
      && !fremd && !mitStrg && Math.abs(danach.rund - oben.rund) < 1e-9 && controls.neu === 61 && bestellt === 61,
    'lampen-3d.js: Pfeiltasten drehen die Kamera um den Schirm (Schritte, gleicher Abstand, Grenzen wie mit der Maus); andere Tasten bleiben dem Browser', [nachLinks, amRand, oben]);
  } catch (e) { check(false, 'lampen-3d.js: aufTaste ließ sich nicht ausführen', String(e?.stack || e).slice(0, 400)); }
  check(/canvas\.tabIndex = 0;/.test(drei) && /canvas\.addEventListener\('keydown', aufTaste\);/.test(drei) && /canvas\.removeEventListener\('keydown', aufTaste\);/.test(drei) && !/outline: 'none'/.test(drei)
    && /\.ls-buehne > canvas:focus-visible\{outline-offset:-\d+px\}/.test(css) && inhaltText(h).includes('dreh den Schirm mit Maus, Finger oder Pfeiltasten'),
  '3D-Leinwand: per Tastatur erreichbar (tabindex 0, Fokusrahmen nicht abgeschaltet), der Einleitungssatz nennt die Pfeiltasten');

  // Fassungsskizze am schmalen Handy: die Beschriftung skaliert mit dem Bild (viewBox 420 breit) — bei 360 px Fensterbreite noch ≥ 11 px
  const schmal = css.match(/@media \(max-width:420px\)\{\s*\.ls-skizze\{padding:(\d+)px\}\s*\.ls-sk-schrift\{font-size:(\d+)px\}\s*\}/);
  const randSeite = Number(quelle('lib/seiten.js').match(/@media \(max-width:700px\)\{:root\{--rand:(\d+)px\}/)?.[1] || NaN);   // Seitenrand des Rahmens am Handy
  const schriftBei = (fenster) => (schmal ? Number(schmal[2]) * (fenster - 2 * randSeite - 2 * Number(schmal[1])) / 420 : 0);
  check(/viewBox="0 0 420 396"/.test(h) && schriftBei(360) >= 11 && schriftBei(420) >= 11, 'Fassungsskizze: Beschriftung bei 360 px Fensterbreite ≥ 11 px (weniger Rand, größere Schrift bis 420 px)', [randSeite, schriftBei(360), schriftBei(420)]);

  // Formular: Pflichtangaben stehen vor dem Absenden da; Suche: „Coming soon“ mit Sprachangabe
  const formular = h.slice(h.indexOf('<form class="ls-formular'), h.indexOf('</form>'));
  check(formular.indexOf('<p class="ls-hinweis" id="ls-pflicht">Wir brauchen alle drei Angaben: Name, E-Mail und Nachricht.</p>') > 0
    && formular.indexOf('id="ls-pflicht"') < formular.search(/<(input|textarea)\b/) && /\.ls-formular > \.ls-hinweis\{margin:0\}/.test(css),
  'Formular: Hinweis auf die drei Pflichtangaben steht vor den Feldern');
  // Lampenschirme tragen seit 15.12.2026 „Neu“; „Coming soon“ hat nur noch ein anderer Eintrag (z. B. Uhren) — die Regel gilt, wenn es ihn gibt
  const sucheQ = quelle('public/js/ss-suche.js');
  check(!sucheQ.includes("zusatz: 'Coming soon'") || sucheQ.includes("${t.zusatz === 'Coming soon' ? '<span lang=\"en\">Coming soon</span>' : esc(t.zusatz)}"),
    'Suche: Zusatz „Coming soon“ (falls vorhanden) wird mit lang="en" ausgegeben (wie in Kopf und Fuß), alles andere maskiert');
}

// ---------------------------------------------------------------------------
// Bedienung mit dem vollen Katalog: Regler je Oberfläche, Wechsel von Oberfläche und Form, Raster der Kacheln, Rollen zum Konfigurator
// ---------------------------------------------------------------------------
console.log('\n— Bedienung mit dem vollen Katalog: Regler je Oberfläche, Wechsel, Raster, Rollen');
{
  const G = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
  const js = quelle('public/lampen/js/seite.js'), css = quelle('public/lampen/lampen.css');
  const zeile = (n) => js.match(new RegExp('^const ' + n + ' = [^\\n]+$', 'm'))?.[0] || '';
  const block = (n) => js.match(new RegExp('^const ' + n + ' = \\{\\n[\\s\\S]*?\\n\\};', 'm'))?.[0] || '';
  const fn = (n) => js.match(new RegExp('^function ' + n + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}', 'm'))?.[0] || '';
  const MUSTER = ['anzahl', 'tiefe', 'drall', 'dichte'], ALLE = ['d', 'h', 'stufen', ...MUSTER];
  const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // Bedienfeld: waehleForm, waehleOberflaeche, merke, setze und zeigeRegler aus seite.js laufen mit gestelltem DOM und der echten Geometrie
  const feld = () => {
    const dom = new Map();
    const neu = (id) => {
      const e = { hidden: false, textContent: '', min: '', max: '', step: '', value: '', disabled: false, merkmale: {}, klassen: new Set(), offsetWidth: 0, label: id.endsWith('-zeile') ? { textContent: '' } : null,
        style: { setProperty() {} }, setAttribute(n, w) { this.merkmale[n] = String(w); }, querySelector() { return this.label; } };
      e.classList = { add: (k) => e.klassen.add(k), remove: (k) => e.klassen.delete(k) };
      return e;
    };
    const $ = (id) => { if (!/^ls-(d|h|stufen|anzahl|tiefe|drall|dichte)(-zeile|-wert)?$/.test(id)) return null; if (!dom.has(id)) dom.set(id, neu(id)); return dom.get(id); };
    const namen = ['REGLER_GROESSE', 'REGLER_MUSTER', 'zahl', 'formVon', 'oberflaecheVon', 'formKode', 'STUFEN_NAMEN', 'REGLER_NAME', 'wertText'], funktionen = ['waehleForm', 'waehleOberflaeche', 'merke', 'zeigeRegler', 'setze'];
    const teile = [...namen.map(zeile), block('EINHEIT'), ...funktionen.map(fn)];
    const fehlt = [...namen, 'EINHEIT', ...funktionen].filter((n, i) => !teile[i]);
    if (fehlt.length) throw new Error(`Bausteine in seite.js nicht gefunden: ${fehlt.join(', ')}`);
    const api = new Function('G', '$', 'document', `let cfg = G.normalisiere(G.standard()), nachgezogen = [], groesseBeruehrt = false, drallBewegt = false, ansageZusatz = '', korbMeldung = false;
      const melde = () => {};
      const gemerkt = new Map(), gueltig = (c) => G.normalisiere(c), zeigeAlles = () => zeigeRegler(), schreibeAdresse = () => {}, planeNetz = () => {}, zeigeNetz = () => {}, sage = () => {};
      ${teile.join('\n')}
      zeigeRegler();
      return { waehleForm, waehleOberflaeche, setze, cfg: () => cfg, ansage: () => ansageZusatz, nachgezogen: () => nachgezogen, beruehrt: (w) => { groesseBeruehrt = w; } };`)(G, $, { activeElement: null });
    const sicht = () => Object.fromEntries(ALLE.filter((k) => !$(`ls-${k}-zeile`).hidden).map((k) => { const e = $(`ls-${k}`); return [k, { name: $(`ls-${k}-zeile`).label.textContent, min: +e.min, max: +e.max, schritt: +e.step, wert: +e.value,
      aus: $(`ls-${k}-wert`).textContent, lang: e.merkmale['aria-valuetext'], blitzt: $(`ls-${k}-wert`).klassen.has('ls-nachgezogen') }]; }));
    const stelle = (k, v) => api.setze({ ...api.cfg(), [k]: v }, { grund: 'regler' });
    const aufMax = () => { for (const k of MUSTER) { const r = G.bereiche(api.cfg()).regler?.[k]; if (r && api.cfg()[k] !== undefined) stelle(k, r.max); } return { ...api.cfg() }; };
    return { ...api, sicht, stelle, aufMax, klar: () => { for (const e of dom.values()) e.klassen.clear(); } };
  };
  const sollStandard = (c, id) => G.normalisiere({ form: c.form, d: c.d, h: c.h, stufen: c.stufen, oberflaeche: id, farbe: c.farbe });
  const drallWandert = (a, b) => { const da = a.regler?.drall, db = b.regler?.drall; return !!da && !!db && da.name === db.name && da.min === db.min && da.max === db.max; };

  try {
    // 1. Jede Oberfläche: genau ihre Regler, mit ihren Namen, Bereichen und Schritten aus bereiche() — und keiner, den sie nicht hat
    const falsch = [], namenJe = [];
    for (const o of G.OBERFLAECHEN) {
      const f = feld();
      if (f.cfg().oberflaeche === o.id) f.waehleOberflaeche(G.OBERFLAECHEN.find((x) => x.id !== o.id).id);
      f.waehleOberflaeche(o.id);
      const s = f.sicht(), b = G.bereiche(f.cfg()), soll = sollStandard(f.cfg(), o.id);
      const da = MUSTER.filter((k) => s[k]), erwartet = MUSTER.filter((k) => o.regler?.[k]);
      if (!gleich(da, erwartet)) falsch.push(`${o.id}: Regler ${da.join('+') || '–'} statt ${erwartet.join('+') || '–'}`);
      for (const k of da) {
        const r = b.regler[k];
        if (s[k].name !== o.regler[k].name || s[k].min !== r.min || s[k].max !== r.max || s[k].schritt !== (r.schritt || 1) || s[k].wert !== soll[k]) falsch.push(`${o.id}.${k}: ${JSON.stringify(s[k])} statt ${o.regler[k].name} ${r.min}…${r.max}/${r.schritt} = ${soll[k]}`);
      }
      if (!gleich(f.cfg(), soll)) falsch.push(`${o.id}: ${G.kodiere(f.cfg())} statt ${G.kodiere(soll)}`);
      namenJe.push(`${o.name}: ${da.map((k) => s[k].name).join(', ') || 'keine'}`);
    }
    check(G.OBERFLAECHEN.length >= 13 && falsch.length === 0, `Bedienfeld: jede der ${G.OBERFLAECHEN.length} Oberflächen zeigt genau ihre Regler mit Namen, Bereich, Schritt und Standardwert aus der Geometrie (${namenJe.join(' · ')})`, falsch.slice(0, 6));

    // 2. Wechsel von jeder Oberfläche zu jeder anderen: Standard der neuen (nie Werte der alten); zurück gilt wieder, was dort eingestellt war.
    //    Einzige Ausnahme: ein verstellter Drall wandert zwischen Oberflächen mit gleichem Drall-Regler mit — zu einer schon besuchten
    //    (auch der vom Start) nur direkt nach dem Verstellen.
    const wechselFalsch = []; let wechsel = 0, mitDrall = 0;
    for (const a of G.OBERFLAECHEN) {
      const f = feld();
      if (f.cfg().oberflaeche !== a.id) f.waehleOberflaeche(a.id);
      const hoch = f.aufMax(), besucht = new Set([G.normalisiere(G.standard()).oberflaeche, a.id]);
      let bewegt = !!a.regler?.drall;
      for (const b of G.OBERFLAECHEN) {
        if (b.id === a.id) continue;
        f.waehleOberflaeche(b.id); wechsel++;
        const soll = sollStandard(hoch, b.id), traegt = drallWandert(a, b) && hoch.drall !== a.regler.drall.std && (bewegt || !besucht.has(b.id));
        bewegt = false; besucht.add(b.id);
        if (traegt) { soll.drall = hoch.drall; mitDrall++; }
        if (!gleich(f.cfg(), G.normalisiere(soll))) wechselFalsch.push(`${a.id} → ${b.id}: ${G.kodiere(f.cfg())} statt ${G.kodiere(G.normalisiere(soll))}`);
        // zurück: genau das, was hier eingestellt war — auch der Drall (drüben wurde er nicht angefasst, höchstens geklemmt)
        f.waehleOberflaeche(a.id);
        if (!gleich(f.cfg(), hoch)) wechselFalsch.push(`${b.id} → ${a.id} (zurück): ${G.kodiere(f.cfg())} statt ${G.kodiere(hoch)}`);
      }
    }
    check(wechsel === G.OBERFLAECHEN.length * (G.OBERFLAECHEN.length - 1) && wechselFalsch.length === 0 && mitDrall > 0,
      `Wechsel der Oberfläche: ${wechsel} Wechsel (jede → jede, Regler vorher am Anschlag) geben die Standardwerte der neuen; zurück gilt das Gemerkte; nur ein verstellter Drall wandert mit (${mitDrall} Fälle)`, wechselFalsch.slice(0, 6));
    // unverstellter Drall wandert nicht: Lamellen (schräg) → Rippen bleibt gerade, Rippen → Lamellen bekommt deren Schräge
    {
      const f = feld(), lam = G.OBERFLAECHEN.find((o) => o.id === 'lamellen'), rip = G.OBERFLAECHEN.find((o) => o.id === 'rippen');
      f.waehleOberflaeche('lamellen'); const dLam = f.cfg().drall; f.waehleOberflaeche('rippen'); const dRip = f.cfg().drall; f.waehleOberflaeche('lamellen');
      check(!!lam && !!rip && dLam === lam.regler.drall.std && dRip === rip.regler.drall.std && f.cfg().drall === lam.regler.drall.std && dLam !== dRip, `Drall auf Standard wandert nicht mit: Lamellen ${dLam}° → Rippen ${dRip}° → Lamellen ${f.cfg().drall}°`, [dLam, dRip]);
    }

    // Der Drall gehört der Familie – aber nur, wer ihn hier verstellt, nimmt ihn zu einer schon besuchten Oberfläche mit
    {
      const f = feld(), d = () => f.cfg().drall, weg = [];
      f.waehleOberflaeche('rippen'); f.stelle('drall', 40); weg.push(d());
      f.waehleOberflaeche('duene'); const duene = d(), dMax = G.bereiche(f.cfg()).regler.drall.max; weg.push(duene);
      f.waehleOberflaeche('rippen'); const zurueck = d(); weg.push(zurueck);                    // Blick auf die Düne kürzt die Rippen nicht
      f.waehleOberflaeche('lamellen'); const neuBesucht = d(); weg.push(neuBesucht);               // noch nie offen: der Drall kommt mit
      f.stelle('drall', 10); f.waehleOberflaeche('rippen'); const verstellt = d(); weg.push(verstellt);   // hier verstellt: wandert auch zu Besuchtem
      f.stelle('drall', 0); f.waehleOberflaeche('lamellen'); const gerade = d(); weg.push(gerade);        // auf Standard gestellt: drüben gilt deren Standard
      f.waehleOberflaeche('duene'); const dueneBleibt = d(); weg.push(dueneBleibt);
      f.waehleOberflaeche('plissee'); const start = d(); weg.push(start);                          // die Oberfläche vom Start gilt als besucht
      const lamStd = G.OBERFLAECHEN.find((o) => o.id === 'lamellen').regler.drall.std;
      check(dMax < 40 && duene === dMax && zurueck === 40 && neuBesucht === 40 && verstellt === 10 && gerade === lamStd && lamStd !== 0 && dueneBleibt === dMax && start === 0,
        `Drall: Rippen 40° → Düne ${duene}° (mehr kann sie nicht) → zurück bei den Rippen wieder ${zurueck}°; zu einer neuen Oberfläche wandert er mit (Lamellen ${neuBesucht}°), zu einer besuchten nur direkt nach dem Verstellen (${verstellt}°; Rippen gerade gestellt → Lamellen wieder ${gerade}°)`, weg);
    }

    // 3. Ausgaben: Stufen ohne Einheit, „gerade“ bei 0, Richtung nur, wo es eine gibt, Kommazahlen deutsch
    {
      const f = feld(), t = {};
      f.waehleOberflaeche('zellen'); t.zellen = f.sicht().dichte;
      f.waehleOberflaeche('rippen'); t.gerade = f.sicht().drall; f.stelle('drall', -20); t.links = f.sicht().drall;
      f.waehleOberflaeche('flechtwerk'); t.flecht = f.sicht().drall;
      f.waehleOberflaeche('duene'); f.stelle('dichte', 2.5); t.duene = f.sicht().dichte; t.tiefe = f.sicht().tiefe;
      check(t.zellen.aus === `Stufe ${t.zellen.wert}` && t.zellen.lang === `Stufe ${t.zellen.wert} von ${t.zellen.max}` && t.gerade.aus === 'gerade' && /^gerade, ohne /.test(t.gerade.lang) && t.links.aus === '−20°' && t.links.lang === '20 Grad nach links'
        && /^\d+°$/.test(t.flecht.aus) && /^\d+ Grad$/.test(t.flecht.lang) && t.duene.aus === '2,5' && / mm$/.test(t.tiefe.aus) && / Millimeter$/.test(t.tiefe.lang),
      `Ausgaben der Regler: „${t.zellen.aus}“ (vorgelesen „${t.zellen.lang}“), „${t.gerade.aus}“, „${t.links.aus}“ = „${t.links.lang}“, ${t.flecht.name} „${t.flecht.aus}“ ohne Richtung, ${t.duene.name} „${t.duene.aus}“, Tiefe „${t.tiefe.aus}“`, t);
    }

    // 4. Wechsel der Form: was im neuen Bereich nicht mehr geht, wird nachgezogen — sichtbar (Ausgabe blitzt) und angesagt
    const formFalsch = []; let gezogen = 0, formWechsel = 0, beispiel = '';
    for (const o of G.OBERFLAECHEN) {
      for (const a of G.FORMEN) {
        const f = feld();
        if (f.cfg().form !== a.id) f.waehleForm(a.id);
        if (f.cfg().oberflaeche !== o.id) f.waehleOberflaeche(o.id);
        const hoch = f.aufMax();
        for (const b of G.FORMEN) {
          if (b.id === a.id) continue;
          f.setze({ ...hoch }, { grund: 'idee' }); f.beruehrt(false);
          f.klar(); f.waehleForm(b.id); formWechsel++;
          const s = f.sicht(), c = f.cfg(), ber = G.bereiche(c), nach = f.nachgezogen();
          for (const k of Object.keys(s)) { const r = MUSTER.includes(k) ? ber.regler[k] : ber[k]; if (!r || s[k].wert < r.min || s[k].wert > r.max || s[k].wert !== c[k]) formFalsch.push(`${o.id} ${a.id} → ${b.id}: ${k} = ${s[k].wert} außerhalb ${r?.min}…${r?.max}`); }
          const soll = MUSTER.filter((k) => hoch[k] !== undefined && c[k] !== undefined && hoch[k] !== c[k]);
          if (!gleich(nach.filter((k) => MUSTER.includes(k)), soll)) formFalsch.push(`${o.id} ${a.id} → ${b.id}: nachgezogen ${nach.join('+')} statt ${soll.join('+')}`);
          if (nach.length) {
            gezogen++;
            if (!nach.every((k) => s[k]?.blitzt) || !f.ansage().startsWith(' Angepasst: ') || !nach.every((k) => f.ansage().includes(s[k].name || '') )) formFalsch.push(`${o.id} ${a.id} → ${b.id}: Nachziehen nicht gezeigt/angesagt (${f.ansage()})`);
            if (!beispiel) beispiel = `${o.name}, ${a.name} → ${b.name}:${f.ansage()}`;
          }
        }
      }
    }
    check(formFalsch.length === 0 && gezogen > 0, `Wechsel der Form: ${formWechsel} Wechsel mit Reglern am Anschlag – jeder Wert liegt danach im neuen Bereich; ${gezogen}-mal nachgezogen, jedes Mal blitzt die Ausgabe und die Ansage nennt den Regler (z. B. ${beispiel || '–'})`, formFalsch.slice(0, 6));
  } catch (e) { check(false, 'Bedienfeld aus seite.js ließ sich nicht ausführen', String(e?.stack || e).slice(0, 400)); }

  // 5. Raster der Kacheln: setzeSpalten wählt je Breite die erste Spaltenzahl, bei der keine Kachel allein in der letzten Reihe steht
  try {
    const { setzeSpalten, SPALTEN } = new Function(`${zeile('SPALTEN')}\n${fn('setzeSpalten')}\nreturn { setzeSpalten, SPALTEN };`)();
    const wahl = (anzahlen, wunsch) => { const w = {}; setzeSpalten({ style: { setProperty: (k, v) => { w[k.replace('--ls-sp-', '')] = +v; } } }, anzahlen, wunsch); return w; };
    const familien = [...new Set(G.OBERFLAECHEN.map((o) => o.familie || 'gefaltet'))].map((fam) => G.OBERFLAECHEN.filter((o) => (o.familie || 'gefaltet') === fam).length);
    const f = wahl([G.FORMEN.length], SPALTEN.formen), o = wahl(familien, SPALTEN.oberflaechen);
    const allein = (anzahlen, w) => Object.values(w).some((c) => anzahlen.some((n) => n > c && n % c === 1));
    check(['a', 'b', 'c'].every((k) => f[k] && o[k]) && !allein([G.FORMEN.length], f) && !allein(familien, o),
      `Raster: ${G.FORMEN.length} Formen in ${f.a}/${f.b}/${f.c} Spalten, Oberflächen (${familien.join(' + ')}) in ${o.a}/${o.b}/${o.c} (neben der Bühne / eine Spalte / Handy) – nirgends eine einzelne Kachel in der letzten Reihe`, [f, o]);
    // Farben: die Zahl kommt aus dem Shop — für 1 bis 24 Farben bleibt nie eine allein, solange eine der Wunsch-Spaltenzahlen aufgeht
    const farbFalsch = [];
    for (let n = 1; n <= 24; n++) { const w = wahl([n], SPALTEN.farben); for (const k of ['a', 'b', 'c']) { const geht = SPALTEN.farben[k].some((c) => n <= c || n % c !== 1); if (!SPALTEN.farben[k].includes(w[k]) || (geht && n > w[k] && n % w[k] === 1)) farbFalsch.push(`${n} Farben, ${k}: ${w[k]} Spalten`); } }
    check(farbFalsch.length === 0, 'Raster: 1 bis 24 Farben – in keiner der drei Stufen bleibt eine Farbe allein in der letzten Reihe', farbFalsch.slice(0, 6));
    const probe = wahl([6], { a: [5, 4, 6] }), probe2 = wahl([11, 3], { a: [5, 4, 6] }), probe3 = wahl([13, 9], { a: [4, 5, 3] });
    check(probe.a === 4 && probe2.a === 4 && probe3.a === 5 && wahl([21], { a: [5, 4] }).a === 5, 'Raster: 6 Kacheln → 4 Spalten statt 5 + 1, 11 → 4 statt 5 + 5 + 1, 13 und 9 → 5 (4 ließe je eine übrig); geht keine Zahl auf, gilt der erste Wunsch', [probe, probe2, probe3]);
  } catch (e) { check(false, 'setzeSpalten aus seite.js ließ sich nicht ausführen', String(e?.message || e)); }
  check(/\.ls-kacheln\{display:grid;grid-template-columns:repeat\(var\(--ls-sp-a,5\),minmax\(0,1fr\)\)/.test(css) && /\.ls-farben\{display:grid;grid-template-columns:repeat\(var\(--ls-sp-a,6\),minmax\(0,1fr\)\)/.test(css)
    && /\.ls-kacheln\{grid-template-columns:repeat\(var\(--ls-sp-b,7\),minmax\(0,1fr\)\)\}/.test(css) && /\.ls-kacheln\{grid-template-columns:repeat\(var\(--ls-sp-c,4\),minmax\(0,1fr\)\)/.test(css)
    && /setzeSpalten\(el, \[G\.FORMEN\.length\], SPALTEN\.formen\)/.test(js) && /setzeSpalten\(el, [^\n;]*, SPALTEN\.oberflaechen\);/.test(js) && /setzeSpalten\(el, \[farben\.length\], SPALTEN\.farben\);/.test(js),
  'Raster: lampen.css liest --ls-sp-a/-b/-c (Vorgaben 5/7/4, Farben 6/8/4), seite.js setzt sie für Formen, Oberflächen und Farben', (js.match(/setzeSpalten\([^\n;]*;/g) || []).slice(0, 5));
  check(/@media \(max-width:640px\),\(max-width:1023px\) and \(max-height:520px\) and \(min-aspect-ratio:1\/1\)\{\s*\.ls-kacheln\{grid-template-columns:repeat\(var\(--ls-sp-c,4\)/.test(css)
    && /@media \(max-width:374px\)\{\.ls-kachel\{padding-inline:1px;font-size:11px;letter-spacing:-\.02em\}\}/.test(css) && /\.ls-farbe-name\{display:block;margin-inline:-4px;max-width:calc\(100% \+ 8px\)/.test(css),
  'Raster: Handy-Stufe bis 640 px (und Handy quer), unter 375 px engere Schrift, Farbnamen dürfen in die Lücke reichen – damit „Flechtwerk“, „Trommel“ und „Tiefschwarz“ einzeilig bleiben');
  check(/\.ls-regler-kopf output\.ls-nachgezogen\{animation:ls-nachgezogen [\d.]+s/.test(css) && /@keyframes ls-nachgezogen\{/.test(css), 'Nachgezogener Regler: die Ausgabe blitzt kurz auf (.ls-nachgezogen)');

  // 6. Rollen zum Konfigurator (Idee geladen): weich hin, nach der Ruhe ein Nachsetzen ohne Bewegung – außer der Mensch rollt selbst
  try {
    const rolle = ({ bis = 608, stoerung = null, ziel2Um = null, pause = 0 } = {}) => {
      let jetzt = 0, y = 4000; const bilder = [], horcher = new Map(), aufrufe = [], anker = { overflowAnchor: '' };
      const ziel = (name) => ({ scrollIntoView: (o) => aufrufe.push({ name, art: o.behavior, um: jetzt }) });
      const welt = { get scrollY() { return y; }, document: { documentElement: { style: anker } }, performance: { now: () => jetzt }, ruhig: () => false,
        requestAnimationFrame: (f) => bilder.push(f), addEventListener: (g, f) => horcher.set(g, f), removeEventListener: (g, f) => { if (horcher.get(g) === f) horcher.delete(g); } };
      const rolleZu = new Function('welt', `with (welt) { let rollNr = 0;\n${fn('rolleZu')}\nreturn rolleZu; }`)(welt);
      rolleZu(ziel('eins'));
      const ankerAmStart = anker.overflowAnchor, horcherAmStart = [...horcher.keys()];
      for (jetzt = pause || 16; jetzt <= 6000 && bilder.length; jetzt += 16) {
        if (jetzt > pause && jetzt <= bis) y -= 40;                                   // die Seite rollt bis „bis“
        if (stoerung && jetzt >= stoerung.um && !stoerung.war) { stoerung.war = true; horcher.get(stoerung.art)?.({}); y += 300; }
        if (ziel2Um && jetzt >= ziel2Um && aufrufe.every((a) => a.name !== 'zwei')) { rolleZu(ziel('zwei')); bis = jetzt + 400; }
        for (const f of bilder.splice(0)) f();
      }
      return { aufrufe, anker: anker.overflowAnchor, ankerAmStart, horcherAmStart, horcher: [...horcher.keys()], ende: jetzt };
    };
    const normal = rolle(), spaet = rolle({ pause: 900, bis: 1508 }), rad = rolle({ stoerung: { art: 'wheel', um: 200 } }), finger = rolle({ stoerung: { art: 'touchstart', um: 700 } }), zwei = rolle({ ziel2Um: 300 }), endlos = rolle({ bis: 99999 });
    const nachsetzen = (r) => r.aufrufe.filter((a) => a.art === 'instant');
    check(normal.ankerAmStart === 'none' && ['wheel', 'touchstart', 'keydown', 'pointerdown'].every((g) => normal.horcherAmStart.includes(g)) && normal.aufrufe[0]?.art === 'smooth' && nachsetzen(normal).length === 1
      && nachsetzen(normal)[0].um >= 608 + 220 && nachsetzen(normal)[0].um <= 608 + 260 && normal.anker === '' && normal.horcher.length === 0,
    `Idee geladen: weich zum Konfigurator, ${nachsetzen(normal)[0]?.um - 608} ms nach dem Stillstand einmal ohne Bewegung nachgesetzt; Scroll-Anker dabei aus und danach wieder frei, keine Horcher bleiben`, normal);
    check(nachsetzen(spaet).length === 1 && nachsetzen(spaet)[0].um >= 1508 + 220 && nachsetzen(spaet)[0].um <= 1508 + 260 && spaet.anker === '', `… hält der Neubau die Seite zuerst 0,9 s an, zählt das nicht als Stillstand (nachgesetzt erst bei ${nachsetzen(spaet)[0]?.um} ms)`, spaet.aufrufe);
    check(nachsetzen(rad).length === 0 && rad.anker === '' && rad.horcher.length === 0 && nachsetzen(finger).length === 0 && finger.anker === '', '… rollt der Mensch selbst (Mausrad, Finger), setzt die Seite nicht nach und gibt den Anker frei', [rad.aufrufe, finger.aufrufe]);
    check(zwei.aufrufe.filter((a) => a.art === 'smooth').length === 2 && nachsetzen(zwei).length === 1 && nachsetzen(zwei)[0].name === 'zwei' && zwei.anker === '' && zwei.horcher.length === 0, '… eine zweite Idee während des Rollens übernimmt: nachgesetzt wird nur zum neuen Ziel', zwei.aufrufe);
    check(nachsetzen(endlos).length === 1 && nachsetzen(endlos)[0].um > 4000 && nachsetzen(endlos)[0].um < 4200 && endlos.anker === '', '… kommt die Seite nicht zur Ruhe, ist nach 4 s Schluss (einmal nachgesetzt, Anker frei)', endlos.aufrufe);
  } catch (e) { check(false, 'rolleZu aus seite.js ließ sich nicht ausführen', String(e?.stack || e).slice(0, 300)); }
  check(/function ladeIdee\(idee\) \{[\s\S]*?rolleZu\(ziel\);[\s\S]*?focus\(\{ preventScroll: true \}\)/.test(js) && /gemerkt\.clear\(\); drallBewegt = false;\n\s*setze\(\{ \.\.\.idee\.cfg \}, \{ grund: 'idee' \}\)/.test(js),
    'Idee laden: setzt alle Werte der Idee (Gemerktes je Oberfläche verworfen), rollt mit rolleZu, Fokus ohne zweites Springen');

  // 7. Texte zu durchbrochenen Mustern: ehrlich, kurz, nach den Textregeln
  {
    const t = inhaltText(seite());
    const satz = 'Bei durchbrochenen Mustern siehst du das Leuchtmittel durch die Öffnungen. Wie scharf das Lichtmuster an Wand und Decke wird, hängt vom Leuchtmittel ab: Klare LED-Leuchtmittel (Filament) zeichnen deutlich, matte weich.';
    const hat = G.OBERFLAECHEN.some((o) => o.familie === 'durchbrochen');
    check(hat ? t.includes(`Offene Muster ${satz}`) : !t.includes('Offene Muster'), `Gut zu wissen „Offene Muster“${hat ? '' : ' fehlt, solange es keine durchbrochene Oberfläche gibt'}: Leuchtmittel durch die Öffnungen sichtbar, Schärfe des Lichtmusters hängt vom Leuchtmittel ab (zwei Sätze, nur LED)`);
    check(!/hitzebeständig|geprüft|\bsicher\b|für alle LED|\bCE\b|genormt|jede Fassung|—|\d\s*W(att)?\b/i.test(satz) && /LED/.test(satz) && satz.split(/(?<=[.])\s/).length === 2, '„Offene Muster“ hält die Textregeln ein (kein Versprechen, keine Wattzahl, kein Geviertstrich)');
    check(/const offen = o\?\.familie === 'durchbrochen' \? ' Durch die Öffnungen siehst du auch das Leuchtmittel\.' : '';/.test(js), 'Konfigurator: unter den Kacheln steht bei durchbrochenen Oberflächen „Durch die Öffnungen siehst du auch das Leuchtmittel.“ – bei den anderen nicht');
  }

  // 8. STL: meldet sich der Worker nach dem Start gar nicht, rechnet die Seite nach 5 s selbst — rechneStl läuft mit gestellter Uhr und gestelltem Worker
  try {
    const stlLauf = async ({ bereitNach = null, antwortNach = null, wirft = false } = {}) => {
      let jetzt = 0, nr = 0; const termine = new Map(), arbeiter = [];
      const uhr = { setTimeout: (f, ms = 0) => { termine.set(++nr, { t: jetzt + ms, f }); return nr; }, clearTimeout: (id) => { termine.delete(id); } };
      const vor = (t) => { for (;;) { let n = null; for (const [id, e] of termine) if (e.t <= t && (!n || e.t < n[1].t)) n = [id, e]; if (!n) break; termine.delete(n[0]); jetzt = n[1].t; n[1].f(); } jetzt = t; };
      class Worker {
        constructor() { if (wirft) throw new Error('kein Worker'); arbeiter.push(this); this.beendetUm = null; this.post = []; if (bereitNach != null) uhr.setTimeout(() => this.sag({ bereit: true, kann: true }), bereitNach); }
        sag(data) { if (this.beendetUm === null) this.onmessage?.({ data }); }
        postMessage(m) { this.post.push(m); if (antwortNach != null) uhr.setTimeout(() => this.sag({ nr: m.nr, ok: true, stl: new ArrayBuffer(84) }), antwortNach); }
        terminate() { if (this.beendetUm === null) this.beendetUm = jetzt; }
      }
      const gebaut = [];
      const Gs = { baueSchirm: (c, o) => { gebaut.push({ um: jetzt, qualitaet: o?.qualitaet }); return G.baueSchirm(c, o); }, stlBinaer: G.stlBinaer };
      const rechneStl = new Function('G', 'Worker', 'setTimeout', 'clearTimeout', `${fn('rechneStl').replaceAll('import.meta.url', '"http://test.invalid/lampen/js/seite.js"')}\nreturn rechneStl;`)(Gs, Worker, uhr.setTimeout, uhr.clearTimeout);
      let ergebnis = null, fehler = null;
      const p = rechneStl(G.normalisiere(G.standard()), 'probe').then((b) => { ergebnis = b; }, (e) => { fehler = e; });
      return { vor, arbeiter, gebaut, offen: () => termine.size, stand: async () => { await Promise.resolve(); await p.constructor.resolve(); await new Promise((r) => setImmediate(r)); return { ergebnis, fehler }; } };
    };
    const dreiecke = G.baueSchirm(G.normalisiere(G.standard()), { qualitaet: 'druck' }).idx.length / 3;
    const stumm = await stlLauf();
    stumm.vor(4999); const vorFrist = { beendet: stumm.arbeiter[0]?.beendetUm, gebaut: stumm.gebaut.length };
    stumm.vor(5100); const s1 = await stumm.stand();
    check(stumm.arbeiter.length === 1 && vorFrist.beendet === null && vorFrist.gebaut === 0 && stumm.arbeiter[0].beendetUm === 5000 && stumm.gebaut.length === 1 && stumm.gebaut[0].qualitaet === 'druck'
      && s1.ergebnis instanceof ArrayBuffer && s1.ergebnis.byteLength === 84 + 50 * dreiecke && stumm.offen() === 0,
    `„STL laden“: bleibt der Worker nach dem Start stumm, wird er nach 5 s beendet und die Seite rechnet selbst – die Datei ist vollständig (${dreiecke} Dreiecke, ${s1.ergebnis?.byteLength} Bytes), kein Zeitgeber bleibt offen`, [vorFrist, stumm.arbeiter[0]?.beendetUm, String(s1.fehler || '')]);
    const gesund = await stlLauf({ bereitNach: 3000, antwortNach: 4000 });
    gesund.vor(20000); const s2 = await gesund.stand();
    check(gesund.arbeiter.length === 1 && gesund.arbeiter[0].post.length === 1 && gesund.arbeiter[0].post[0].art === 'stl' && gesund.arbeiter[0].beendetUm === 7000 && gesund.gebaut.length === 0 && s2.ergebnis?.byteLength === 84 && gesund.offen() === 0,
      '… ein gesunder Worker (3 s Laden, 4 s Rechnen) liefert die Datei selbst: die erste Meldung hebt die 5-s-Frist auf, die Seite rechnet nicht doppelt', [gesund.arbeiter[0]?.beendetUm, gesund.gebaut.length, String(s2.fehler || '')]);
    const ohne = await stlLauf({ wirft: true });
    ohne.vor(100); const s3 = await ohne.stand();
    check(ohne.arbeiter.length === 0 && ohne.gebaut.length === 1 && s3.ergebnis?.byteLength === 84 + 50 * dreiecke, '… ganz ohne Worker rechnet die Seite gleich selbst', String(s3.fehler || ''));
  } catch (e) { check(false, 'rechneStl aus seite.js ließ sich nicht ausführen', String(e?.stack || e).slice(0, 300)); }
}

// ---------------------------------------------------------------------------
// Adresse „Licht an“ (&l=an), Rahmen der geladenen Idee, Namen der drei Familien
// ---------------------------------------------------------------------------
console.log('\n— Adresse „&l=an“, Rahmen der Idee, Familien');
{
  const G = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
  const js = quelle('public/lampen/js/seite.js');
  const zeile = (n) => js.match(new RegExp('^const ' + n + ' = [^\\n]+$', 'm'))?.[0] || '';
  const fn = (n) => js.match(new RegExp('^function ' + n + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}', 'm'))?.[0] || '';
  try {
    // ausAdresse und adresse aus seite.js laufen mit gestellter Adresszeile und der echten Geometrie
    const lies = (suche, vorher = {}) => new Function('G', 'location', 'vorher', `let cfg = null, licht = !!vorher.licht, lichtStart = false, modus = vorher.modus || 'haengend';
      const gueltig = (c) => G.normalisiere(c);
      ${fn('ausAdresse')}
      ${zeile('adresse')}
      if (vorher.cfg) cfg = vorher.cfg; else { cfg = ausAdresse(); licht = lichtStart; }
      return { cfg, licht, lichtStart, modus, adresse: cfg ? adresse() : null };`)(G, { search: suche }, vorher);
    if (!fn('ausAdresse') || !zeile('adresse')) throw new Error('ausAdresse/adresse in seite.js nicht gefunden');
    const K = 'tropfen.180x220.waben.a16.t1k3.senf';
    const an = lies(`?s=${K}&l=an`), aus = lies(`?s=${K}`), beides = lies(`?s=${K}&m=stehend&l=an`);
    check(an.licht === true && G.kodiere(an.cfg) === K && an.modus === 'haengend' && an.adresse === `/lampen?s=${K}&l=an`, '„&l=an“ schaltet beim Laden das Licht ein; die Adresse führt es weiter mit', an.adresse);
    check(aus.licht === false && aus.adresse === `/lampen?s=${K}`, 'ohne „l“ bleibt das Licht aus, die Adresse trägt keinen Zusatz', aus.adresse);
    check(beides.licht === true && beides.modus === 'stehend' && beides.adresse === `/lampen?s=${K}&m=stehend&l=an`, '„&m=stehend&l=an“: stehend und Licht an, in dieser Reihenfolge wieder ausgegeben', beides.adresse);
    const andere = ['l=aus', 'l=1', 'l=AN', 'l=An', 'l=true', 'l=', 'l=an1', 'l=%20an', 'licht=an', 'L=an', 'l=on'].map((x) => [x, lies(`?s=${K}&${x}`)]);
    check(andere.every(([, r]) => r.licht === false && G.kodiere(r.cfg) === K && r.adresse === `/lampen?s=${K}`), 'nur genau „l=an“ zählt — alles andere (aus, 1, AN, true, leer, on, licht=an …) wird übergangen, der Schirm bleibt',
      andere.filter(([, r]) => r.licht !== false).map(([x]) => x));
    const ohneS = lies('?l=an'), kaputt = lies('?s=%%%&l=an');
    check(ohneS.cfg === null && ohneS.lichtStart === true && kaputt.cfg === null, '„?l=an“ ohne Schirm: Licht an, der Startschirm bleibt (ungültige Kurzform → kein Schirm aus der Adresse)');
    // Teilen: link() baut auf adresse(); Licht an → „&l=an“, wieder aus → Zusatz weg
    const c = G.dekodiere(K);
    check(lies('', { cfg: c, licht: true }).adresse === `/lampen?s=${K}&l=an` && lies('', { cfg: c, licht: false }).adresse === `/lampen?s=${K}` && lies('', { cfg: c, licht: true, modus: 'stehend' }).adresse === `/lampen?s=${K}&m=stehend&l=an`
      && /^const link = \(\) => `\$\{location\.origin\}\$\{adresse\(\)\}`;$/m.test(js) && /^async function teile\(\) \{\n  const url = link\(\);/m.test(js) && /schirmEintragen\(\{ zusammenfassung: zusammenfassung\(\), link: link\(\) \}\)/.test(js),
    '„Link kopieren“/Teilen: der Link ist die Adresse — mit Licht an trägt er „&l=an“ (wie „&m=stehend“)');
    const sl = fn('setzeLicht');
    check(/^function setzeLicht\(an, \{ start = false \} = \{\}\) \{/.test(sl) && /if \(!start\) schreibeAdresse\(\);/.test(sl) && /^\s*setzeLicht\(lichtStart, \{ start: true \}\);$/m.test(js)
      && /\$\('ls-licht'\)\?\.addEventListener\('click', \(\) => \{ setzeLicht\(!licht\); ladeBuehne\(\); \}\);/.test(js) && /b\.licht\?\.\(licht\)/.test(js),
    'Licht-Schalter zieht die Adresszeile nach (nicht beim Start ohne Schirm in der Adresse); die Bühne übernimmt das Licht beim Laden');
  } catch (e) { check(false, 'ausAdresse/adresse aus seite.js ließen sich nicht ausführen', String(e?.stack || e).slice(0, 300)); }

  try {
    // zeigeIdeenWahl aus seite.js: Der Rahmen (aria-pressed) gilt nur, solange der Zustand genau der Idee entspricht
    if (!fn('zeigeIdeenWahl')) throw new Error('zeigeIdeenWahl in seite.js nicht gefunden');
    const ideen = G.INSPIRATIONEN.map((i) => { const cfg = G.normalisiere(i.cfg); return { id: i.id, cfg, kode: G.kodiere(cfg) }; });
    const knoepfe = ideen.map((i) => ({ dataset: { idee: i.id }, gedrueckt: 'false', setAttribute(n, w) { if (n === 'aria-pressed') this.gedrueckt = w; } }));
    const api = new Function('G', '$', 'ideen', `let cfg = null; ${fn('zeigeIdeenWahl')}
      return (c) => { cfg = c; zeigeIdeenWahl(); };`)(G, (id) => (id === 'ls-inspiration' ? { querySelectorAll: () => knoepfe } : null), ideen);
    const gewaehlt = (c) => { api(c); return knoepfe.filter((k) => k.gedrueckt === 'true').map((k) => k.dataset.idee); };
    const falsch = []; let proben = 0;
    const andereFarbe = (f) => ['salbei', 'senf', 'graphit', 'kupfer'].find((x) => x !== f && G.normalisiere({ ...G.standard(), farbe: x }).farbe === x);
    for (const i of ideen) {
      const da = gewaehlt({ ...i.cfg });
      if (da.length !== 1 || da[0] !== i.id) falsch.push(`${i.id}: geladen → Rahmen an ${da.join('+') || 'keiner'}`);
      const b = G.bereiche(i.cfg), wechsel = [];
      for (const k of ['d', 'h']) if (b[k]) wechsel.push([k, i.cfg[k] + (i.cfg[k] + b[k].schritt <= b[k].max ? b[k].schritt : -b[k].schritt)]);
      for (const [k, r] of Object.entries(b.regler || {})) if (i.cfg[k] !== undefined) wechsel.push([k, i.cfg[k] + ((i.cfg[k] + (r.schritt || 1) <= r.max) ? (r.schritt || 1) : -(r.schritt || 1))]);
      wechsel.push(['farbe', andereFarbe(i.cfg.farbe)], ['form', G.FORMEN.find((f) => f.id !== i.cfg.form).id], ['oberflaeche', G.OBERFLAECHEN.find((o) => o.id !== i.cfg.oberflaeche).id]);
      for (const [k, v] of wechsel) {
        const neu = G.normalisiere({ ...i.cfg, [k]: v });
        if (G.kodiere(neu) === i.kode) continue;                               // die Geometrie hat den Wert zurückgezogen: kein Wechsel
        proben++;
        if (gewaehlt(neu).includes(i.id)) falsch.push(`${i.id}: nach ${k} → ${v} bleibt der Rahmen`);
      }
      const zurueck = gewaehlt({ ...i.cfg });
      if (zurueck.length !== 1 || zurueck[0] !== i.id) falsch.push(`${i.id}: zurückgestellt → Rahmen fehlt`);
    }
    check(ideen.length >= 8 && proben >= ideen.length * 5 && falsch.length === 0, `Ideen: der Rahmen steht nur, solange der Zustand genau der Idee entspricht (${ideen.length} Ideen, ${proben} Änderungen an Form, Maßen, Oberfläche, Reglern, Farbe → Rahmen weg; zurückgestellt → wieder da)`, falsch.slice(0, 6));
    check(/^function zeigeAlles\(\) \{[\s\S]*?zeigeIdeenWahl\(\);\n\}/m.test(js) && /cfg = gueltig\(neu\);[\s\S]*?\n  zeigeAlles\(\);/.test(fn('setze')) && !/aria-pressed', 'true'|aria-current/.test(fn('ladeIdee')),
      'Ideen: jeder Wechsel läuft über setze() → zeigeAlles() → zeigeIdeenWahl(); ladeIdee setzt den Rahmen nicht selbst');
  } catch (e) { check(false, 'zeigeIdeenWahl aus seite.js ließ sich nicht ausführen', String(e?.stack || e).slice(0, 300)); }

  // Familien: Kennungen wie in der Geometrie, Namen und Unterzeilen passen zu allen Oberflächen der Familie
  const fam = [...(js.match(/^const FAMILIEN = \[\n([\s\S]*?)\n\];/m)?.[1] || '').matchAll(/\['([a-z]+)', '([^']+)', '([^']+)'\]/g)].map((m) => m.slice(1));
  check(fam.length === 3 && fam.map((f) => f[0]).join() === 'gefaltet,relief,durchbrochen' && G.OBERFLAECHEN.every((o) => fam.some((f) => f[0] === o.familie))
    && fam.map((f) => f[1]).join() === 'Geformt,Relief,Durchbrochen' && !/Falte|gefaltet/i.test(fam[0][1] + fam[0][2]) && fam.every((f) => /\bWand\b/.test(f[2]) && !/[.—]/.test(f[2])),
  'Familien: „Geformt“ (Kennung gefaltet bleibt), „Relief“, „Durchbrochen“ — jede Unterzeile sagt, was mit der Wand geschieht; kein „Falten“ für Glatt, Ringe, Facetten', fam);
}

// ---------------------------------------------------------------------------
// Teil 3: Shop-Instanz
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
// PayPal-Attrappe (wie tools/test-anfrage.mjs): fetch für *.paypal.com ersetzt — dieser Test ruft PayPal nie, das Netz bleibt trotzdem zu
const ATTRAPPE = `import { appendFileSync } from 'node:fs';
const echt = globalThis.fetch, LOG = process.env.PP_LOG;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!/^https:\\/\\/[^/]*paypal\\.com\\//.test(u)) return echt(url, opts);
  appendFileSync(LOG, (opts.method || 'GET') + ' ' + u.replace(/^https:\\/\\/[^/]+/, '') + '\\n');
  return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
};
console.log('PAYPAL-ATTRAPPE AKTIV');
`;

let child = null, port = 0, smtp = null, logText = '';
async function start() {
  child = spawn(process.execPath, ['--import', STUB, path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1', PP_LOG } });
  child.stdout.on('data', (d) => { logText += d; });
  child.stderr.on('data', (d) => { logText += d; if (/TypeError|ReferenceError|SyntaxError/.test(d)) console.log('   [server]', String(d).trim().slice(0, 300)); });
  for (let i = 0; i < 100 && !/PAYPAL-ATTRAPPE AKTIV/.test(logText); i++) await sleep(50);
  if (!/PAYPAL-ATTRAPPE AKTIV/.test(logText)) throw new Error('PayPal-Attrappe nicht geladen – Abbruch vor der ersten Anfrage');
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/pricing`); if (r.ok) return; } catch { /* startet noch */ } await sleep(150); }
  throw new Error('Shop startet nicht');
}
async function stop() { if (child) { const c = child; child = null; c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); } }
let ipNr = 1;
const neueIp = () => `198.51.100.${(ipNr++ % 250) + 1}`;
async function req(method, p, body, headers = {}) {
  const h = { 'x-forwarded-for': headers['x-forwarded-for'] || neueIp(), ...headers }; let data;
  if (typeof body === 'string') { data = body; h['content-type'] = 'application/json'; } else if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), text, json };
}
const admin = (method, p, body, headers = {}) => req(method, p, body, { 'x-admin-key': ADMIN, ...headers });
const liste = () => (existsSync(path.join(DATA, 'anfragen.json')) ? JSON.parse(readFileSync(path.join(DATA, 'anfragen.json'), 'utf8')) : []);
const warte = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(100); } return false; };
const ppAufrufeLeer = () => !existsSync(PP_LOG) || !readFileSync(PP_LOG, 'utf8').trim();

const FIRMA = { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example',
  phone: '+49 30 1234567', kleinunternehmer: true };
const ANTWORT = 'hallo@formsam.example';

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  writeFileSync(STUB, ATTRAPPE); writeFileSync(PP_LOG, '');
  smtp = await fakeSmtp();
  port = await freePort();
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({
    adminKey: ADMIN, wartung: { aktiv: false }, company: FIRMA, shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' },
    pricing: { lampe: { grund: -5, je100g: 'viel' } },   // unbrauchbare Lampenpreise → Vorgabe beim Start
    legal: { hoster: 'Probe-Hosting GmbH, Serverweg 1, 10115 Berlin', serverOrt: 'Berlin (Deutschland)', avVertrag: true, mailVersand: 'eigen' },
    mail: { enabled: true, host: '127.0.0.1', port: smtp.port, secure: 'none', user: 'shop', pass: 'pw', from: 'shop@formsam.example', fromName: 'formsam',
      replyTo: ANTWORT, adminTo: 'admin@formsam.example', adminCopy: false, autoStatusMails: false, publicUrl: 'https://www.formsam.example' },
  }, null, 2));
  await start();

  console.log('\n— Seite /lampen');
  let r = await req('GET', '/lampen');
  const html = r.text;
  check(r.status === 200 && /^text\/html; charset=utf-8/.test(r.headers['content-type'] || '') && r.headers['cache-control'] === 'no-cache' && !!r.headers.etag, 'GET /lampen: 200, HTML, no-cache, ETag', [r.status, r.headers]);
  check(html.includes('<meta name="robots" content="index, follow">') && html.includes('<link rel="canonical" href="https://www.formsam.example/lampen">'), 'index, follow · Canonical auf die öffentliche Adresse');
  check(fehlendeKennungen(html, [...KENNUNGEN, ...KENNUNGEN_KAUF]).length === 0, 'Seite enthält alle Kennungen des DOM-Vertrags genau einmal, auch die des Kaufkastens', fehlendeKennungen(html, [...KENNUNGEN, ...KENNUNGEN_KAUF]));
  check(html.includes(`<a href="mailto:${ANTWORT}">${ANTWORT}</a>`), 'Kontaktadresse = Antwortadresse des Shops');
  const r304 = await req('GET', '/lampen', undefined, { 'if-none-match': r.headers.etag });
  check(r304.status === 304 && r304.text === '', 'If-None-Match → 304');
  const kopf = await req('HEAD', '/lampen');
  check(kopf.status === 200 && kopf.text === '' && /^text\/html/.test(kopf.headers['content-type'] || ''), 'HEAD /lampen: 200 ohne Körper', [kopf.status, kopf.headers['content-type']]);
  const mitS = await req('GET', '/lampen?s=AbC-12_x.y');
  check(mitS.status === 200 && mitS.text === html, 'GET /lampen?s=… liefert dieselbe Seite (den Schirm liest das Skript aus der Adresse)', mitS.status);
  for (const m of ['POST', 'PUT', 'DELETE']) {
    const x = await req(m, '/lampen', m === 'DELETE' ? undefined : {});
    check(x.status === 405 && /GET, HEAD/.test(x.headers.allow || ''), `${m} /lampen → 405 (Allow: GET, HEAD)`, [x.status, x.headers.allow]);
  }

  console.log('\n— Daten der Seite: Farben und STL wie im Shop');
  const farbenApi = (await req('GET', '/api/colors')).json;
  const farbenShop = Array.isArray(farbenApi) ? farbenApi : farbenApi?.colors;
  const d = datenAus(html);
  const norm = (hex) => { const x = String(hex).toLowerCase(); return /^#[0-9a-f]{3}$/.test(x) ? `#${x[1]}${x[1]}${x[2]}${x[2]}${x[3]}${x[3]}` : x; };
  check(Array.isArray(farbenShop) && farbenShop.length > 0 && JSON.stringify(d?.wert.farben) === JSON.stringify(farbenShop.map((f) => ({ id: f.id, name: f.name, hex: norm(f.hex), finish: f.finish, aufpreis: f.aufpreis, aufAnfrage: f.aufAnfrage, lieferzeit: f.lieferzeit }))),
    `#ls-daten.farben = die ${farbenShop?.length} Farben aus /api/colors (gleiche Reihenfolge; dazu Aufpreis, „auf Anfrage“ und Lieferzeit)`, [d?.wert.farben?.length, farbenShop?.length]);
  const preise = (await req('GET', '/api/pricing')).json;
  check(JSON.stringify(d?.wert.kauf) === JSON.stringify({ werte: P.LAMPEN_PREIS_VORGABE, lieferzeit: '5–8 Werktage' }) && P.LAMPEN_PREIS_FELDER && Object.entries(P.LAMPEN_PREIS_VORGABE).every(([k, v]) => preise?.products?.lampe?.[k] === v),
    '#ls-daten.kauf = dieselben Preiswerte wie /api/pricing (unbrauchbare in der settings.json → Vorgabe), Lieferzeit des Shops', d?.wert.kauf);
  check(html.includes('id="ls-preis-klein">Endpreis, keine USt. nach § 19 UStG · <a href="/versand" target="_blank" rel="noopener">Versandkostenfrei</a></p>'),
    'Steuer und Versand im Wortlaut des Vasen-Konfigurators (Kleinunternehmer); schon der günstigste Schirm ist versandkostenfrei', html.match(/id="ls-preis-klein">[\s\S]*?<\/p>/)?.[0]);
  check(/<h3>Hersteller<\/h3>\n<address>formsam<br>Paula Probe<br>Probeweg 7<br>54321 Probstadt<br>/.test(html), 'Hersteller aus den Firmendaten', html.match(/<address>[\s\S]*?<\/address>/)?.[0]);
  check(preise?.stlDownload === true && d?.wert.stl === true && wieOft(html, 'ls-stl') === 1 && /id="ls-konfigurator"[^>]* data-stl="1"/.test(html), 'STL erlaubt (Standard): stl true, #ls-stl und data-stl="1"');
  let rev = (await admin('GET', '/api/admin/data')).json.settings.rev;
  r = await admin('POST', '/api/admin/settings', { baseRev: rev, shop: { stlDownload: false } });
  const ohneStl = (await req('GET', '/lampen')).text;
  check(r.status === 200 && datenAus(ohneStl)?.wert.stl === false && wieOft(ohneStl, 'ls-stl') === 0 && !/data-stl=/.test(ohneStl) && fehlendeKennungen(ohneStl).length === 0,
    'STL im Admin abgeschaltet: stl false, kein #ls-stl, kein data-stl', [r.status, r.json?.error]);
  rev = (await admin('GET', '/api/admin/data')).json.settings.rev;
  r = await admin('POST', '/api/admin/settings', { baseRev: rev, shop: { stlDownload: true } });
  check(r.status === 200 && (await req('GET', '/lampen')).text === html, 'wieder eingeschaltet: Seite wie zuvor');

  console.log('\n— Kurzadressen und Schrägstrich');
  for (const [von, nach] of [['/lampen/', '/lampen'], ['/lampen/?s=AbC', '/lampen?s=AbC'], ['/lampenschirme', '/lampen'], ['/lampenschirme/', '/lampen'], ['/lampenschirm', '/lampen'], ['/lampenschirm/?s=x&y=1', '/lampen?s=x&y=1'],
    ['/lampe', '/lampen'], ['/lampe?s=AbC-12_x', '/lampen?s=AbC-12_x'], ['/lampe/', '/lampen']]) {
    const x = await req('GET', von);
    check(x.status === 301 && x.headers.location === nach, `${von} → 301 ${nach}`, [x.status, x.headers.location]);
  }
  const kopfKurz = await req('HEAD', '/lampenschirme?s=1');
  check(kopfKurz.status === 301 && kopfKurz.headers.location === '/lampen?s=1', 'HEAD /lampenschirme?s=1 → 301 /lampen?s=1');
  for (const p of ['/lampenx', '/lampen-neu', '/lampenschirmchen', '/Lampen']) {
    const x = await req('GET', p);
    check(x.status === 404 || (x.status === 301 && !/^\/lampen(\?|$)/.test(x.headers.location || '')), `${p} ist keine Kurzadresse (${x.status})`, [x.status, x.headers.location]);
  }

  console.log('\n— Dateien unter /lampen/ (Ordner public/lampen/ neben der Seite /lampen)');
  const erwartet = [['/lampen/lampen.css', /^text\/css/], ['/lampen/js/seite.js', /^(text|application)\/javascript/], ['/lampen/js/anfrage.js', /^(text|application)\/javascript/]];
  for (const [p, typ] of erwartet) {
    const x = await req('GET', p);
    check(x.status === 200 && typ.test(x.headers['content-type'] || '') && x.text === quelle(`public${p}`), `GET ${p}: 200, ${x.headers['content-type']}`, [x.status, x.headers['content-type']]);
  }
  const kopfCss = await req('HEAD', '/lampen/lampen.css');
  check(kopfCss.status === 200 && kopfCss.text === '', 'HEAD /lampen/lampen.css: 200 ohne Körper');
  // alles, worauf die Seite unter /lampen/ zeigt, gibt es auch (Stil, Skript, ggf. Bild im Einstieg)
  const verweise = [...new Set([...html.matchAll(/(?:href|src)="(\/lampen\/[^"#?]+)"/g)].map((m) => m[1]))];
  const antworten = await Promise.all(verweise.map((p) => req('GET', p)));
  check(verweise.length >= 2 && antworten.every((x) => x.status === 200), `alle ${verweise.length} Verweise der Seite nach /lampen/… antworten mit 200`, verweise.map((p, i) => `${p} ${antworten[i].status}`));
  // was seite.js und anfrage.js importieren, wird ausgeliefert (relative Importe)
  const importe = [];
  for (const f of ['seite.js', 'anfrage.js']) for (const m of quelle(`public/lampen/js/${f}`).matchAll(/^\s*import\s[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) importe.push(path.posix.join('/lampen/js', m[1]));
  const impAntw = await Promise.all(importe.map((p) => req('GET', p)));
  check(importe.includes('/lampen/js/anfrage.js') && impAntw.every((x) => x.status === 200 && /javascript/.test(x.headers['content-type'] || '')), `Importe der Skripte (${importe.join(', ')}) werden als JavaScript ausgeliefert`, importe.map((p, i) => `${p} ${impAntw[i].status}`));
  // Dateien der anderen Pakete: keine Annahme, ob es sie schon gibt — nur: wenn ja, dann als JavaScript bzw. Bild
  for (const [p, typ] of [['/lampen/js/lampen-geometrie.js', /javascript/], ['/lampen/js/lampen-3d.js', /javascript/], ['/lampen/img/hero-1600.webp', /^image\/webp/]]) {
    const da = existsSync(path.join(ROOT, 'public', p));
    const x = await req('GET', p);
    check(da ? x.status === 200 && typ.test(x.headers['content-type'] || '') : x.status === 404, `${p}: ${da ? `da → 200 als ${x.headers['content-type']}` : 'noch nicht da → 404'}`, [x.status, x.headers['content-type']]);
  }
  for (const p of ['/lampen/gibt-es-nicht.js', '/lampen/js', '/lampen/js/', '/lampen/../server.js', '/lampen/%2e%2e/%2e%2e/server.js', '/lampen/lampen.css/']) {
    const x = await req('GET', p);
    check((x.status === 404 || x.status === 400 || x.status === 301 || x.status === 403) && !x.text.includes('lampenSeite'), `${p} → ${x.status} (kein Inhalt von außerhalb, kein Serverfehler)`, x.status);
  }

  console.log('\n— Sitemap und llms.txt');
  const sm = (await req('GET', '/sitemap.xml')).text, llms = (await req('GET', '/llms.txt')).text;
  check(sm.includes('<loc>https://www.formsam.example/faq</loc>') && (sm.match(/<loc>https:\/\/www\.formsam\.example\/lampen<\/loc>/g) || []).length === 1 && (sm.match(/lampe/g) || []).length === 1, '/sitemap.xml nennt /lampen einmal (ohne Kurzadressen)');
  check(/\/lampen\b/.test(llms) && /Lampenschirme ab 44,90\s€/.test(llms), '/llms.txt nennt /lampen mit dem „ab“-Preis', llms.match(/.*[Ll]ampenschirm.*/g));

  console.log('\n— Einbau im Shop: Kopf, Hero, Abschnitt und Fuß der Startseite, Kopf und Fuß der Unterseiten');
  const startHtml = (await req('GET', '/')).text;
  const kopfStart = startHtml.slice(startHtml.indexOf('<header'), startHtml.indexOf('</header>'));
  // beworben (seit 15.12.2026): „Lampen · Neu“ im Kopf (dieselbe Navigation steht am Handy im Menü-Blatt), Hinweis im Hero, Abschnitt gleich
  // nach den Kategorie-Kacheln, „Lampenschirme · Neu“ im Fuß — mit und ohne den Eintrag „Uhren“
  const kopfNavStart = kopfStart.slice(kopfStart.indexOf('<nav class="ss-nav"'), kopfStart.indexOf('<div class="ss-entdecken">'));
  check(/<a href="\/lampen">Lampen <span class="ss-neu">Neu<\/span><\/a>\s*$/.test(kopfNavStart) && (kopfStart.match(/href="\/lampen"/g) || []).length === 1,
    'Startseite: Kopf „Lampen · Neu“ → /lampen, einmal, vor „Entdecken“ (am Handy im Menü-Blatt)', kopfNavStart.slice(-200));
  check(/<li><a href="\/lampen">Lampenschirme <span class="ss-neu">Neu<\/span><\/a><\/li>\s*<li><a href="#ss-story">/.test(startHtml) && !/Lampenschirme <span class="ss-bald"/.test(startHtml),
    'Startseite: Fuß-Link „Lampenschirme · Neu“ (nicht mehr „Coming soon“)');
  check(/<a class="ss-hero-neu" href="\/lampen"><span class="ss-neu">Neu<\/span><span class="ss-hero-neu-text">Lampenschirme aus dem 3D-Drucker<\/span>/.test(startHtml)
    && startHtml.indexOf('class="ss-hero-neu"') > startHtml.indexOf('id="ss-hero"') && startHtml.indexOf('class="ss-hero-neu"') < startHtml.indexOf('id="ss-hero-titel"'),
    'Startseite: Hinweis „Neu · Lampenschirme aus dem 3D-Drucker“ im Hero über dem Titel → /lampen');
  const abschnitt = startHtml.slice(startHtml.indexOf('id="ss-lampen"'), startHtml.indexOf('</section>', startHtml.indexOf('id="ss-lampen"')));
  check(startHtml.indexOf('id="ss-lampen"') > startHtml.indexOf('id="ss-kacheln"') && startHtml.indexOf('id="ss-lampen"') < startHtml.indexOf('id="ss-designs"')
    && /Neu bei <span class="nm">formsam<\/span>/.test(abschnitt) && /<a class="ss-btn ss-btn-primaer" href="\/lampen">Schirm gestalten<\/a>/.test(abschnitt) && (abschnitt.match(/<img /g) || []).length === 3,
    'Startseite: Abschnitt „Neu bei formsam: Lampenschirme“ gleich nach den Kategorie-Kacheln, mit Knopf „Schirm gestalten“ → /lampen und drei Bildern');
  // jedes Bild öffnet genau seinen Schirm: die Kurzform muss das Geometrie-Modul unverändert wieder ausgeben (sonst landete man beim Startschirm)
  const hrefs = [...abschnitt.matchAll(/<a class="ss-lampen-bild" href="([^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&'));
  const kurz = hrefs.map((x) => new URLSearchParams(x.split('?')[1] || '').get('s') || '');
  {
    // … und zeigt ihn so, wie er abgebildet ist: Die Links folgen aus TEASER in tools/lampen-bilder.mjs (Kurzform, Aufstellung, Licht)
    const wz = quelle('tools/lampen-bilder.mjs');
    const teaser = [...(wz.match(/^const TEASER = \[\n([\s\S]*?)\n\];/m)?.[1] || '').matchAll(/\{ kode: '([^']+)', modus: '(haengend|stehend)', licht: (true|false),/g)].map((m) => ({ kode: m[1], modus: m[2], licht: m[3] === 'true' }));
    const soll = teaser.map((x) => `/lampen?s=${x.kode}${x.modus === 'stehend' ? '&m=stehend' : ''}${x.licht ? '&l=an' : ''}`);
    check(teaser.length === 3 && JSON.stringify(hrefs) === JSON.stringify(soll) && teaser.some((x) => x.licht) && hrefs.filter((x) => /&l=an$/.test(x)).length === teaser.filter((x) => x.licht).length,
      'Startseite: die drei Bild-Links folgen aus TEASER (tools/lampen-bilder.mjs) — Kurzform, „&m=stehend“ bei stehenden und „&l=an“ bei leuchtenden Bildern', { hrefs, soll });
    const alt = [...abschnitt.matchAll(/<a class="ss-lampen-bild"[^>]*><img [^>]*alt="([^"]*)"/g)].map((m) => m[1]);
    check(alt.length === 3 && teaser.every((x, n) => /das Licht ist an/.test(alt[n] || '') === x.licht), 'Startseite: der Alternativtext nennt „das Licht ist an“ genau bei den leuchtenden Bildern', alt);
  }
  const GT = await import(pathToFileURL(path.join(ROOT, 'public/lampen/js/lampen-geometrie.js')).href);
  check(kurz.length === 3 && kurz.every((k) => { const c = GT.dekodiere(k); return c && GT.kodiere(GT.normalisiere(c)) === k; }), 'Startseite: die drei Bild-Links tragen gültige Kurzformen (?s=…)', kurz);
  for (const [n, k] of kurz.entries()) {
    const bild = await req('GET', `/lampen/img/teaser-${n + 1}-800.webp`), klein = await req('GET', `/lampen/img/teaser-${n + 1}-400.webp`);
    check(bild.status === 200 && klein.status === 200 && /image\/webp/.test(bild.headers['content-type'] || '') , `Teaserbild ${n + 1} wird ausgeliefert (800 und 400) — ${k}`);
  }
  for (const pfad of ['/faq', '/uhren', '/vasen', '/lampen']) {   // Seiten aus rahmen() (lib/seiten.js); die Rechtsseiten haben einen eigenen Rahmen (lib/legal.js) ohne Shop-Links
    const s = (await req('GET', pfad)).text;
    const fuss = s.slice(s.indexOf('<footer class="fuss">'));
    const kopfU = s.slice(s.indexOf('<header'), s.indexOf('</header>'));
    const aktiv = pfad === '/lampen' ? ' aria-current="page"' : '';
    check(fuss.includes(`<a href="/faq">Häufige Fragen</a><a href="/lampen"${aktiv}>Lampenschirme <span class="neu">Neu</span></a>`) && (fuss.match(/href="\/lampen"/g) || []).length === 1
      && kopfU.includes(`<a href="/lampen"${aktiv}>Lampen <span class="neu">Neu</span></a>\n<a href="/faq"`) && (kopfU.match(/href="\/lampen"/g) || []).length === 1
      && (pfad === '/lampen' || !/aria-current="page">Lampen/.test(s)) && /\.neu\{display:inline-block;/.test(s),
    `${pfad}: Kopf „Lampen · Neu“ vor „FAQ“ und Fuß „Lampenschirme · Neu“${aktiv ? ' (beide mit aria-current)' : ''}`);
  }

  console.log('\n— Formular → POST /api/anfrage (Anlass „angebot“) → Liste und Meldung an den Shop');
  // dasselbe Formular-Skript wie in Teil 2, jetzt gegen die echte Schnittstelle der Instanz
  const ip = neueIp();
  globalThis.fetch = (url, opts = {}) => echtesFetch(new URL(url, `http://127.0.0.1:${port}`), { ...opts, headers: { ...opts.headers, 'x-forwarded-for': ip } });
  const { dom, A } = await formular();
  A.initAnfrage();
  fuelle(dom, { name: 'Erika Muster', email: 'Erika@Example.invalid', nachricht: 'Passt der auch über einen Esstisch?\nViele Grüße' });
  A.schirmEintragen({ zusammenfassung: 'Kuppel · Plissee · Salbei · Ø 220 × 160 mm', link: 'https://www.formsam.example/lampen?s=AbC-12_x' });
  const vorher = smtp.got.length;
  await sende(dom);
  const text = 'Mein Schirm: Kuppel · Plissee · Salbei · Ø 220 × 160 mm\nhttps://www.formsam.example/lampen?s=AbC-12_x\n\nPasst der auch über einen Esstisch?\nViele Grüße';
  const e = liste().find((x) => x.email === 'erika@example.invalid');
  check(dom.form.hidden === true && dom.el('ls-fertig').hidden === false && dom.el('ls-fertig-text').textContent === `Danke! Wir melden uns per E-Mail bei dir (von ${ANTWORT}).`, 'Formular: Erfolg mit der Antwortadresse des Shops', [dom.el('ls-form-meldung').textContent, dom.el('ls-fertig-text').textContent]);
  check(!!e && e.anlass === 'angebot' && /^AF-\d{6}-[A-Z0-9]{4}$/.test(e.id) && e.name === 'Erika Muster' && e.nachricht === text && e.status === 'offen' && e.farbe === null && e.code === null && e.benachrichtigen === false,
    'Anfrage gespeichert: Anlass „angebot“, Name, Nachricht samt Schirm und Link (Zeilenumbrüche bleiben), offen', e);
  check(await warte(() => smtp.got.length > vorher), 'Meldung an den Shop kommt an');
  const m = smtp.got.at(-1);
  check(!!m && smtp.got.length === vorher + 1 && JSON.stringify(m.rcpts) === '["admin@formsam.example"]' && m.subject === 'Individuelles Angebot · Erika Muster' && /erika@example\.invalid/i.test(m.headers['reply-to'] || ''),
    'genau eine Mail, nur an den Shop, Betreff „Individuelles Angebot · Erika Muster“, Antwort-an = Kundin (keine Mail an die Kundin)', [m?.rcpts, m?.subject, m?.headers['reply-to']]);
  check(!!m && m.text.includes('Mein Schirm: Kuppel · Plissee · Salbei · Ø 220 × 160 mm') && m.text.includes('https://www.formsam.example/lampen?s=AbC-12_x') && m.text.includes('Passt der auch über einen Esstisch?'),
    'Mail nennt Schirm, Link und Nachricht', m?.text.slice(0, 400));
  r = await admin('GET', '/api/admin/anfragen');
  check(r.status === 200 && (r.json?.anfragen || []).some((x) => x.id === e?.id && x.anlass === 'angebot'), 'Anfrage steht in der Admin-Liste');

  // Fallen-Feld: Antwort wie Erfolg, aber nichts gespeichert und nichts verschickt
  const n = liste().length, mails = smtp.got.length;
  const bot = await formular();
  bot.A.initAnfrage(); fuelle(bot.dom, { email: 'bot@example.invalid' }); bot.dom.falle.value = 'https://spam.example';
  await sende(bot.dom);
  await sleep(400);
  check(bot.dom.el('ls-fertig').hidden === false && liste().length === n && smtp.got.length === mails && !liste().some((x) => x.email === 'bot@example.invalid'), 'ausgefülltes Fallen-Feld: wirkt wie gesendet, nichts gespeichert, keine Mail');
  // Server prüft selbst: Fehler kommen mit Feld zurück und landen am Feld
  const kaputt = await formular();
  kaputt.A.initAnfrage(); fuelle(kaputt.dom, { name: 'Erika\u200b\u200b', email: 'erika@example.invalid' });   // am Server bleibt nach dem Entfernen unsichtbarer Zeichen „Erika“ → gültig
  await sende(kaputt.dom);
  check(kaputt.dom.el('ls-fertig').hidden === false && liste().some((x) => x.name === 'Erika' && x.nachricht === 'Hallo, der gefällt mir.'), 'unsichtbare Zeichen im Namen: der Server bereinigt, Anfrage landet');
  globalThis.fetch = echtesFetch;
  for (const [body, feld] of [[{ name: 'E', email: 'e@example.invalid', nachricht: 'x' }, 'name'], [{ name: 'Erika', email: 'e@', nachricht: 'x' }, 'email'], [{ name: 'Erika', email: 'e@example.invalid', nachricht: ' ' }, 'nachricht'],
    [{ name: 'Erika', email: 'e@example.invalid', nachricht: 'x'.repeat(3001) }, 'nachricht']]) {
    const x = await req('POST', '/api/anfrage', { anlass: 'angebot', website: '', ...body });
    check(x.status === 400 && x.json?.ok === false && x.json.feld === feld && typeof x.json.error === 'string', `Server lehnt ab (${feld}): 400 mit Feld — das Formular zeigt den Text am Feld`, x.json);
  }

  console.log('\n— Kaufen über die Instanz: Position von /lampen → Kasse; Farbe auf Anfrage; Produktschalter');
  {
    const wahl = GT.normalisiere(GT.INSPIRATIONEN.find((i) => i.id === 'faltenkegel').cfg);
    const farbeOk = d.wert.farben.find((f) => !f.aufAnfrage), cfg = GT.normalisiere({ ...wahl, farbe: farbeOk.id });
    const position = { product: 'lampe', config: cfg, color: cfg.farbe, colorName: farbeOk.name, colorHex: farbeOk.hex, thumb: '', code: null, saucer: false, qty: 2 };
    const quote = () => req('POST', '/api/quote', { items: [position] });
    let q = await quote();
    const soll = P.lampenPreis(cfg, d.wert.kauf.werte) + farbeOk.aufpreis;
    check(q.status === 200 && Math.abs(q.json.lines[0].unit - soll) < 0.005 && Math.abs(q.json.total - 2 * soll) < 0.005, `Position wie von der Seite: Die Kasse rechnet denselben Preis (${soll} € × 2, versandfrei)`, [q.status, q.json?.error, q.json?.lines?.[0]?.unit, q.json?.total]);
    // Farbe auf Anfrage im Admin → /lampen verkauft sie nicht mehr
    const stand = async () => (await admin('GET', '/api/admin/data')).json.settings;
    let st = await stand();
    r = await admin('POST', '/api/admin/settings', { baseRev: st.rev, colors: st.colors.map((c) => (c.id === farbeOk.id ? { ...c, aufAnfrage: true } : c)) });
    const anfrageSeite = datenAus((await req('GET', '/lampen')).text)?.wert;
    check(r.status === 200 && anfrageSeite?.farben.find((f) => f.id === farbeOk.id)?.aufAnfrage === true, 'Farbe im Admin „auf Anfrage“ → so steht sie auch auf /lampen', [r.status, r.json?.error]);
    st = await stand();
    await admin('POST', '/api/admin/settings', { baseRev: st.rev, colors: st.colors.map((c) => (c.id === farbeOk.id ? { ...c, aufAnfrage: false } : c)) });
    // Aufpreis auf alle Farben: der „ab“-Preis nennt den kleinsten mit
    st = await stand();
    const farbenVorher = st.colors;
    r = await admin('POST', '/api/admin/settings', { baseRev: st.rev, colors: st.colors.map((c) => ({ ...c, aufpreis: Math.max(3, c.aufpreis || 0) })) });
    const teurer = await req('GET', '/lampen'), teurerLlms = (await req('GET', '/llms.txt')).text;
    check(r.status === 200 && /class="ls-ab">Ab <strong>47,90\s€<\/strong>/.test(teurer.text) && /Lampenschirme ab 47,90\s€/.test(teurerLlms), 'alle Farben mit 3 € Aufpreis: „ab 47,90 €“ auf /lampen und in llms.txt', [r.status, r.json?.error, teurer.text.match(/class="ls-ab">.{0,60}/)?.[0]]);
    st = await stand();
    await admin('POST', '/api/admin/settings', { baseRev: st.rev, colors: farbenVorher });
    // Produkt aus: Seite bleibt offen, ohne Preis und Warenkorb, noindex, nicht in Sitemap und llms.txt
    st = await stand();
    r = await admin('POST', '/api/admin/settings', { baseRev: st.rev, produkte: { eierbecher: false, lampe: false } });
    const aus = await req('GET', '/lampen'), ausSm = (await req('GET', '/sitemap.xml')).text, ausLlms = (await req('GET', '/llms.txt')).text;
    check(r.status === 200 && aus.status === 200 && aus.text.includes('<meta name="robots" content="noindex, follow">') && datenAus(aus.text)?.wert.kauf === null && KENNUNGEN_KAUF.every((id) => wieOft(aus.text, id) === 0)
      && fehlendeKennungen(aus.text).length === 0 && !/€/.test(inhaltText(aus.text)) && /<a class="btn btn-primaer" id="ls-anfragen" href="#ls-anfrage">Schirm anfragen<\/a>/.test(aus.text), 'Produkt aus: /lampen ohne Preis und Warenkorb, „Schirm anfragen“ bleibt, noindex', [r.status, aus.status, aus.text.match(/<a[^>]*id="ls-anfragen"[^<]*/)?.[0]]);
    check(!/lampe/i.test(ausSm) && !/\/lampen\b/.test(ausLlms) && !/Lampenschirm/.test(ausLlms), 'Produkt aus: nicht in Sitemap und llms.txt');
    q = await quote();
    check(q.status === 400 && /Lampenschirme/.test(q.json?.error || ''), 'Produkt aus: Die Kasse lehnt die Position ab', [q.status, q.json?.error]);
    st = await stand();
    r = await admin('POST', '/api/admin/settings', { baseRev: st.rev, produkte: { eierbecher: false, lampe: true } });
    check(r.status === 200 && (await req('GET', '/lampen')).text === html, 'wieder an: Seite wie zuvor');
  }

  console.log('\n— Wartungsmodus');
  rev = (await admin('GET', '/api/admin/data')).json.settings.rev;
  r = await admin('POST', '/api/admin/settings', { baseRev: rev, wartung: { kennwort: 'pruef-kennwort-1', aktiv: true } });
  const w = await Promise.all(['/lampen', '/lampen?s=AbC', '/lampenschirme', '/lampe', '/lampen/lampen.css', '/lampen/js/seite.js'].map((p) => req('GET', p, undefined, { accept: 'text/html' })));
  check(r.status === 200 && w.every((x) => x.status === 503), 'Wartungsmodus: Seite, Kurzadressen und Dateien hinter dem Tor (503)', w.map((x) => x.status));
  check(ppAufrufeLeer(), 'kein Aufruf an PayPal');
  check(!/TypeError|ReferenceError|SyntaxError|UnhandledPromiseRejection/.test(logText), 'Server-Protokoll ohne Fehler', logText.match(/.*(TypeError|ReferenceError|SyntaxError|UnhandledPromiseRejection).*/)?.[0]);
}

try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
finally {
  globalThis.fetch = echtesFetch;
  await stop(); await smtp?.close(); rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n${fail ? '❌' : '✓'} ${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
