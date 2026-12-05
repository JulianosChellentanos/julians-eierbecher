#!/usr/bin/env node
// formsam — Prüfung Desktop-Startseite, Team designs: „Beliebte Designs“ (Karussell), Sets (Datenmodell, Admin, Preis, Warenkorb),
// Entdecken-Menü, Suche, Seiten /uhren („Coming soon“) und /faq, Anfrage-Anlass „uhren“, Label an Galerie-Entwürfen.
//   node tools/test-startseite-designs.mjs   → Exit 0/1
// Teil 1 ohne Server (lib/seiten.js, lib/galerie.js, lib/startseite.js, Dateien), Teil 2 mit eigener Shop-Instanz (DATA_DIR/ORDERS_DIR unter
// tmp-tests/test-startseite-designs/, freier Port, Mail aus). Firmendaten sind erfunden. Die Browser-Logik (Karussell, Suche, Set in den
// Warenkorb) prüft dieser Test über die Quelltexte und die Daten, die sie bekommt; das Verhalten im Browser steht im README (Bildschirmfotos).
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-startseite-designs');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-designs-admin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700) : ''}`);
  return false;
}
const lies = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const sichtbarerText = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
const TON = /\b(beste[nrs]?|einzigartig\w*|perfekt\w*|meistgeliebt\w*|nachhaltig\w*|umweltfreundlich\w*|klimaneutral\w*|OVJU)\b/i;

const Seiten = await import(path.join(ROOT, 'lib/seiten.js'));
const G = await import(path.join(ROOT, 'lib/galerie.js'));
const S = await import(path.join(ROOT, 'lib/startseite.js'));
const T = await import(path.join(ROOT, 'lib/mail-templates.js'));

// ---------------------------------------------------------------------------
console.log('\n— Seiten /uhren und /faq (lib/seiten.js)');
{
  const werte = { lieferzeit: '6–9 Werktage', liefergebiet: 'Deutschland', kontaktMail: 'hallo@formsam.example' };
  const a = Seiten.faqHtml('Es dauert <span data-lieferzeit>5–8 Werktage</span>. Frag über das <button type="button" class="linkbtn" data-anfrage="angebot">Anfrageformular</button> oder an <span data-kontakt-mail>die Adresse</span>. <a href="/widerruf">Widerruf</a> <a href="https://evil.example">x</a> <img src=x onerror=alert(1)> &amp; <b>fett</b>', werte);
  check(a.includes('6–9 Werktage') && a.includes('<a href="/#angebot">Anfrageformular</a>') && a.includes('hallo@formsam.example') && a.includes('<a href="/widerruf">Widerruf</a>')
    && !/<button|<img|onerror|https:\/\/evil|data-/.test(a) && a.includes('&amp;') && a.includes('<b>fett</b>'), 'FAQ-Antwort: Platzhalter wie im Shop, Anfrage-Knopf → Link, nur eigene Links, sonst kein HTML', a);
  check(Seiten.faqText('<b>A</b> &amp; <a href="/x">B</a>', werte) === 'A & B', 'FAQ als reiner Text (JSON-LD)');
  const u = Seiten.uhrenSeite({ base: 'https://www.formsam.example', zeichen: 'M0 0h10v10z', jahr: 2026 });
  const ut = sichtbarerText(u);
  check(/<h1[^>]*>Uhren\.<br><span lang="en">Coming soon\.<\/span><\/h1>/.test(u) && u.includes(Seiten.UHREN_SATZ) && u.includes('href="/#uhren-bescheid"') && /Gib mir Bescheid/.test(ut),
    '/uhren: „Uhren – Coming soon“ (englisch ausgezeichnet), ein wahrer Satz, „Gib mir Bescheid“ → Anfrageformular');
  // Sprecherrolle „wir“ (Julian, 05.12.2026: Julian und Chris) wie im Formular — „Gib mir Bescheid“ spricht die Kundin; das Versprechen
  // „sobald es sie gibt“ nennt die Aufbewahrung (Anfragen: höchstens 12 Monate)
  const ft = sichtbarerText(Seiten.faqSeite({ faq: [], schritte: [], werte, jahr: 2026 }));
  const ichForm = /\b(ich|Ich|mich|mir|Mir|meine?[mnrs]?|Meine?[mnrs]?)\b/;
  check(!ichForm.test((ut + ' ' + ft).replace(/Gib mir Bescheid/g, '')) && /sagen wir dir Bescheid/.test(ut) && /bis zu 12 Monate/.test(ut) && Seiten.ANFRAGE_MONATE === 12
    && /heben wir dafür bis zu 12 Monate auf/.test(lies('public/js/anfrage.js')) && /const ANFRAGE_MONATE = seitenLib\.ANFRAGE_MONATE/.test(lies('server.js')),
    '/uhren, /faq und Uhren-Formular: „wir“, Aufbewahrung des Wunsches (bis zu 12 Monate) genannt', (ut + ft).replace(/Gib mir Bescheid/g, '').match(/.{0,30}\b(ich|Ich|mich|mir|Mir|meine?[mnrs]?|Meine?[mnrs]?)\b.{0,30}/)?.[0]);
  check(!Seiten.uhrenSeite({ mitSets: false, jahr: 2026 }).includes('/#sets') && Seiten.uhrenSeite({ jahr: 2026 }).includes('/#sets'), '/uhren: „Sets“ im Kopf nur mit Sets');
  check(!/€|in den warenkorb|bestellen\b(?! kannst du sie noch nicht)/i.test(ut.replace('Bestellen kannst du sie noch nicht', '')) && !/<form|<img/.test(u), '/uhren: kein Preis, kein Kauf, keine Bilder von Uhren, die es nicht gibt');
  check(/<title>Uhren – Coming soon · formsam<\/title>/.test(u) && u.includes('<link rel="canonical" href="https://www.formsam.example/uhren">') && u.includes('<meta name="robots" content="noindex, follow">')
    && !u.includes('content="index, follow"'), '/uhren: Titel, Canonical, noindex (nicht verlinkt, Adresse bleibt für geteilte Links)');
  const fs0 = Seiten.faqSeite({ faq: [], schritte: [], werte, jahr: 2026 });
  check(![u, fs0].some((h) => /href="\/uhren"|Coming soon<\/span><\/a>/.test(h)) && fs0.includes('<meta name="robots" content="index, follow">'), 'Kopf von /faq und /uhren ohne Menüpunkt „Uhren“; /faq weiter index');
  const content = JSON.parse(lies('public/content.json'));
  const f = Seiten.faqSeite({ faq: content.faq, schritte: content.steps, werte, base: 'https://www.formsam.example', zeichen: 'M0 0z', jahr: 2026 });
  const ld = JSON.parse(f.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] || 'null');
  check(ld?.['@type'] === 'FAQPage' && ld.mainEntity.length === content.faq.length && ld.mainEntity.every((q) => q.name && !/[<>]/.test(q.acceptedAnswer.text)), '/faq: FAQPage-JSON-LD mit allen Fragen, ohne HTML');
  check(f.includes('id="so-gehts"') && content.faq.every((_, i) => f.includes(`id="frage-${i + 1}"`)) && f.includes('6–9 Werktage') && !/data-(lieferzeit|anfrage|kontakt)/.test(f),
    '/faq: „So funktioniert es“ (#so-gehts), Anker je Frage (#frage-N), Lieferzeit eingesetzt, keine Shop-Platzhalter mehr');
  // Tonalität: eigene Texte (die Antworten der FAQ kommen unverändert aus content.json, z. B. „am besten mit einem feuchten Tuch“)
  const ohneAntworten = (html) => html.replace(/<div class="fragen">[\s\S]*?<\/section>/, '</section>');
  for (const [name, html] of [['/uhren', u], ['/faq', f]]) {
    const t = sichtbarerText(ohneAntworten(html));
    check(!/\[[^\]]*\]/.test(t) && !TON.test(t) && /href="\/impressum"/.test(html) && /href="\/datenschutz"/.test(html) && /<html lang="de">/.test(html) && /color-scheme:light/.test(html)
      && /url\(\/fonts\/jost-latin\.woff2\)/.test(html) && !/fonts\.googleapis|gstatic|cdn\./.test(html) && /<h1/.test(html) && (html.match(/<h1\b/g) || []).length === 1,
    `${name}: eine h1, keine Platzhalter, Tonalität, Rechtliches im Fuß, hell, Jost selbst gehostet`);
  }
  const eigen = sichtbarerText(u) + sichtbarerText(ohneAntworten(f));
  check(!/!/.test(eigen.replace(/&[a-z#0-9]+;/g, '')), 'eigene Texte der Seiten ohne Ausrufezeichen (Antworten der FAQ stammen aus content.json)');
}

// ---------------------------------------------------------------------------
console.log('\n— Label, Sets, Anfrage-Anlass (lib/galerie.js, lib/startseite.js, lib/mail-templates.js)');
{
  check(G.labelAus('Signature').text === 'Signature' && G.labelAus('').text === '' && G.labelAus('x'.repeat(25)).error && G.labelAus('<b>').error && G.labelAus('www.x.de').error, 'Label: höchstens 24 Zeichen, ohne < > und Links, leer = keins');
  const e = { id: 'AB34F6BB', code: 'X1', titel: 'T', ownerUserId: null, likes: 1, bestellt: 0, status: 'frei' };
  check(!('label' in G.galerieOeffentlich(e)) && G.galerieOeffentlich({ ...e, label: 'Signature' }).label === 'Signature', 'öffentlich: label nur, wenn gesetzt');
  const kur = [{ id: 'C', sort: 3 }, { id: 'A', sort: 1 }, { id: 'E', sort: 5 }, { id: 'B', sort: 2 }, { id: 'D', sort: 4 }];
  check(S.startbestandSets(kur).map((s) => s.eintraege.join('')).join('|') === 'ABC|DE', 'Startbestand nach Reihenfolge des Admins (stabil, wechselt nicht mit Herzen)');
  check(S.setsAus([{ id: 'set001', name: 'Duo', beschreibung: '', label: 'Neue Farben', eintraege: ['AB34F6BB', 'ZAZ4D599'] }])[0].label === 'Neue Farben'
    && /Label/.test((() => { try { S.setsAus([{ id: 'set001', name: 'Duo', label: 'x'.repeat(31), eintraege: ['AB34F6BB', 'ZAZ4D599'] }]); return ''; } catch (err) { return err.message; } })()), 'Set: Label optional, höchstens 30 Zeichen');
  const m = T.adminAnfrage({ anfrage: { id: 'AF-261129-AB12', at: '2026-11-29T10:00:00Z', anlass: 'uhren', farbe: null, name: 'Erika', email: 'erika@example.invalid', nachricht: 'Bitte Bescheid geben', code: null },
    settings: { company: { name: 'formsam' }, mail: {} }, baseUrl: 'https://www.formsam.example' });
  check(/Uhren/.test(m.subject) && /Bescheid geben, sobald es Uhren/.test(m.text), 'Meldung an den Shop nennt den Anlass „Uhren“');
}

// ---------------------------------------------------------------------------
console.log('\n— Startseite (index.html, ss-designs.js, ss-suche.js, CSS, Admin, Service Worker)');
{
  const html = lies('public/index.html'), js = lies('public/js/ss-designs.js'), su = lies('public/js/ss-suche.js'), css = lies('public/css/startseite-designs.css');
  const menue = html.slice(html.indexOf('id="ss-entdecken-menue"'), html.indexOf('</div>', html.indexOf('id="ss-entdecken-menue"')));
  check(['href="/vasen" data-ss-alle-designs>Alle Entwürfe</a>', 'href="#gestalten">Formen &amp; Oberflächen', 'href="/faq#so-gehts">So funktioniert es', 'href="/faq">Häufige Fragen',
    'href="#ss-story">Über formsam', '<li id="ss-d-menue-geld" hidden><a href="#geld-verdienen">Mit formsam Geld verdienen', 'data-open-lists', 'data-open-code="enter"', 'data-anfrage="angebot"'].every((x) => menue.includes(x)),
  'Entdecken: Entwürfe, Formen & Oberflächen, So funktioniert es, FAQ, Über formsam, Geld verdienen (erst bei laufendem Programm), Listen, Code, Angebot');
  check(!/Community/.test(sichtbarerText(html)) && /titel: 'Alle Entwürfe'/.test(su) && /worte: 'community entwuerfe/.test(su) && !/\/uhren|titel: 'Uhren'/.test(su),
    'kein „Community“ im sichtbaren Text, solange es kaum Kunden-Entwürfe gibt („Alle Entwürfe“; Suchwort bleibt); Suche ohne Uhren (Audit 12/2026)');
  const cssMitCommunity = readdirSync(path.join(ROOT, 'public/css')).filter((f) => f.endsWith('.css') && /content:\s*(['"])[^'"]*Community/i.test(lies(`public/css/${f}`)));
  check(cssMitCommunity.length === 0 && /#entwuerfe \.section-title::before \{ content: 'Alle Entwürfe'/.test(css),
    'auch per CSS-content kein „Community“ (Überzeile über „Alle Designs“ heißt „Alle Entwürfe“ wie der Menüpunkt)', cssMitCommunity);
  const designs = html.slice(html.indexOf('<section class="ss-abschnitt ss-designs'), html.indexOf('</section>', html.indexOf('<section class="ss-abschnitt ss-designs')));
  check(/id="ss-d-zurueck"[^>]*aria-label="Vorherige Designs"/.test(designs) && /id="ss-d-weiter"[^>]*aria-label="Weitere Designs"/.test(designs) && /href="\/vasen" data-ss-alle-designs>Alle Designs ansehen/.test(designs)
    && !TON.test(sichtbarerText(designs)), 'Karussell: Pfeile mit Namen, „Alle Designs ansehen“ → /vasen (ohne JavaScript die Produktliste; mit JavaScript fängt js/startseite.js den Klick ab), kein Superlativ („Beliebte Designs“ statt „Meistgeliebte“)');
  check(/aria-roledescription="Karussell"/.test(js) && /aria-roledescription="Folie"/.test(js) && /ArrowLeft/.test(js) && /scroll-snap-type: x mandatory/.test(css) && /\/api\/galerie\?sort=beliebt/.test(js),
    'Karussell: Rolle/Folien benannt, Pfeiltasten, Wischen (scroll-snap), Daten aus /api/galerie?sort=beliebt');
  check(!/sterne|★/i.test(js.replace(/keine Sterne|Keine Sterne/g, '')) && /bestsellerMin: 5/.test(js) && /neuTage: 30/.test(js) && /e\.label/.test(js) && /'Empfohlen'/.test(js),
    'Karten: keine Sterne; Badges nur aus echten Zahlen (Bestseller ≥ 5 Bestellungen + Rang, Neu ≤ 30 Tage) oder vom Inhaber (Label, hervorgehoben)');
  check(/galerieHerz\(/.test(js) && /galerieDetail\(/.test(js) && /galerieZeile/.test(js) && /addToCart\(z\.zeile, \{ silent: true \}\)/.test(js) && /MAX_POSITIONEN/.test(js) && /linePrice/.test(js),
    'Herz/Detail/Warenkorb über galerie.js (galerieId → Provision), Set-Preis über pricing.js linePrice, Platz im Warenkorb geprüft');
  check(/role="option"/.test(su) && /aria-activedescendant/.test(su) && /aria-live/.test(su) && /'Escape'/.test(su) && /STUDIO_DESIGNS/.test(su) && /MUSTER_LABEL/.test(su) && /content\.json/.test(su) && /galerie\?\.\(\)/.test(su),
    'Suche: combobox mit Optionen, aktivem Eintrag, Live-Anzahl, Escape; Formen, Oberflächen, Entwürfe, FAQ');
  check(!/innerHTML = [^;]*\$\{(?!esc\(|t\.|i\b|treffer)/.test(su) && /esc\(t\.titel\)/.test(su), 'Suche: Titel aus Konten nur maskiert');
  const gal = lies('public/js/galerie.js');
  check(/export function galerieAnmelden/.test(gal) && /export function galerieZeile/.test(gal) && /'ovju:galerie-herz'/.test(gal) && /angemeldet\.get\(id\)/.test(gal), 'galerie.js: nur ergänzt (Anmelden fremder Einträge, Warenkorb-Zeile, Herz-Ereignis)');
  check(/id: e\.id|galerieId: e\.id/.test(gal) && /galerieId: e\.id \} \};/.test(gal), 'Warenkorb-Zeile trägt galerieId wie eine Einzelbestellung aus der Galerie');
  const ad = lies('public/js/admin/startseite-sets.js');
  check(/startseiteTeil\(\{\s*schluessel: \['sets'\]/.test(ad) && /return \{ sets: null \}/.test(ad) && /return \{ sets: \[\] \}/.test(ad) && /esc\(e\.titel\)/.test(ad), 'Admin Sets: Startbestand (null), keine ([]), eigene; Titel maskiert');
  const aj = lies('public/js/admin/admin.js');
  check(/uhren: '⌚ Uhren: Bescheid geben'/.test(aj) && /id="ga-l-\$\{id\}" maxlength="24"/.test(aj), 'Admin: Anlass „Uhren“ in der Anfrageliste, Label im Galerie-Editor');
  const an = lies('public/js/anfrage.js');
  check(/anlass === 'uhren' \? 'uhren'/.test(an) && /#uhren-bescheid/.test(an) && /codeHolen = codeFest \|\| a === 'uhren' \? null/.test(an), 'Anfrageformular: Anlass „uhren“ über #uhren-bescheid, ohne Design-Code');
  const sw = lies('public/sw.js');
  check(/PAGE_PATHS = \[[^\]]*'\/uhren', '\/faq'\]/.test(sw) && /const VERSION = 'formsam-v7'/.test(sw), 'Service Worker: /uhren und /faq wie Rechtsseiten, VERSION v7');
  check(/\.ss-d-herz \{[^}]*min-width: 44px; height: 44px/.test(css) && /\.ss-d-pfeil \{[^}]*width: 48px; height: 48px/.test(css), 'Ziele: Herz 44 px, Pfeile 48 px');
}

// ---------------------------------------------------------------------------
console.log('\n— Handy (bis 700 px): Beliebte Designs, Alle Entwürfe, Sets, Geld verdienen (Team b, Block am Ende von startseite-designs.css)');
{
  const css = lies('public/css/startseite-designs.css'), gal = lies('public/js/galerie.js'), js = lies('public/js/ss-designs.js');
  const i = css.lastIndexOf('/*', css.indexOf('Handy (bis 700 px) — Team b'));
  const block = i > 0 ? css.slice(i).replace(/\/\*[\s\S]*?\*\//g, '') : '';
  const oben = []; let tiefe = 0, start = 0;
  for (let k = 0; k < block.length; k++) { if (block[k] === '{') { if (!tiefe) oben.push(block.slice(start, k).trim()); tiefe++; } else if (block[k] === '}' && !--tiefe) start = k + 1; }
  check(i > 0 && oben.length >= 2 && oben.every((x) => /^@media \(max-width: (700|359)px\)$/.test(x)) && !tiefe && !/!important/.test(block),
    'Team-b-Block am Dateiende: nur Regeln bis 700 px (bzw. 359 px), ohne !important — ab 701 px unverändert', oben);
  check(/\.ss-d-pfeile \{ display: none; \}/.test(block) && /\.ss-d-spur \{ margin: 0 calc\(-1 \* var\(--ss-rand\)\); padding: 0 var\(--ss-rand\); scroll-padding-inline: var\(--ss-rand\); \}/.test(block)
    && /\.ss-d-folie \{ flex: 0 0 max\(230px, 72%\); \}/.test(block) && /\.ss-d-bild \{ aspect-ratio: 4 \/ 5; \}/.test(block) && /\.ss-d-reihe::after \{ content: ''; flex: 0 0 calc\(var\(--ss-rand\) - var\(--ss-kacheln\)\); \}/.test(block)
    && /scroll-snap-type: x mandatory/.test(css) && /tabindex="0"/.test(js) && /ArrowLeft/.test(js),
  'Beliebte Designs am Handy: ohne Pfeile (Wischen, Tastatur über die fokussierbare Spur), Karte 72 % (mindestens 230 px), Bild 4:5, randlos mit Rand nach der letzten Karte');
  check(/\.ss-d-name button \{ position: relative; z-index: 1; display: inline-block; min-width: var\(--ss-ziel\); padding-block: 11px; margin-block: -11px; \}/.test(block) && /\.ss-d-versand, \.ss-d-set-fuss small\) a \{ display: inline-block; padding-block: 14px; margin-block: -14px; \}/.test(block)
    && /\.ss-d-inhalt \{ min-height: calc\(max\(230px, \.72 \* \(100vw - 2 \* var\(--ss-rand\)\)\) \* 1\.25 \+ 128px\); \}/.test(block),
  'Karten: Name (über der Zeile „formsam-Entwurf“) und „Versand“ mit Treffer ≥ 44 px (ohne höhere Zeilen), Platz für die Karten während des Ladens (kein Sprung)');
  check(/const setLuecke = \(\) => \(matchMedia\('\(max-width: 700px\)'\)\.matches \? '\\u00a0' : ' '\);/.test(js) && /\$\{n\}\$\{setLuecke\(\)\}Vasen/.test(js) && /join\(`\$\{setLuecke\(\)\}·\$\{setLuecke\(\)\}`\)/.test(js),
    'Set-Zeile am Handy: „passen. · 2 Vasen“ mit geschützten Leerzeichen (kein „·“ am Zeilenrand, kein „2 | Vasen“), ab 701 px unverändert');
  check(/#entwuerfe \.ew-grid \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*overflow: visible; scroll-snap-type: none; --ew-spalten: 2; \}/.test(block)
    && /@media \(max-width: 359px\) \{\s*body\.ss #entwuerfe \.ew-grid \{ grid-template-columns: minmax\(0, 1fr\); --ew-spalten: 1; \}/.test(css)
    && /#entwuerfe \.ew-sort \.pattern-btn \{ flex: 0 0 auto; min-height: var\(--ss-ziel\); \}/.test(block) && /#entwuerfe \.ew-btns \{ flex-direction: column; align-items: stretch; \}/.test(block)
    && /#entwuerfe \.ew-herz::after \{ content: ''; position: absolute; inset: -4px; \}/.test(block) && !/ew-phone|IS_PHONE/.test(gal),
  'Alle Entwürfe am Handy: zwei Spalten statt der Wischreihe aus style.css (unter 360 px eine), Sortierung als Chips, Herz/Teilen mit 44-px-Treffer, Knöpfe untereinander; .ew-phone entfällt');
  // klebende Szene aus erst unter 1024 px (einspaltig, auch iPad hochkant) — nicht nur am Handy
  const tablet = css.slice(css.indexOf('@media (max-width: 1023px) {'), css.indexOf('\n}\n', css.indexOf('@media (max-width: 1023px) {')));
  check(/\.ss-d-sets\.ss-d-offen \.ss-d-sets-bild \{ position: static; \}/.test(tablet) && !/ss-d-offen \.ss-d-sets-bild \{ position: static/.test(block),
    'Sets ab 1023 px einspaltig: aufgeklapptes Set ohne klebende Szene (verdeckte am iPad Setpreis und Knopf)', tablet);
  check(/:is\(\.ss-d-sets-szene, \.ss-d-collage\) \{ aspect-ratio: 4 \/ 3; \}/.test(block)
    && /\.ss-d-mini \{ grid-row: 1 \/ span 3; width: 72px; height: 72px; \}/.test(block) && /\.ss-d-set-fuss \.ss-btn \{ width: 100%; \}/.test(block) && /\.ss-d-vorteile \{ grid-template-columns: minmax\(0, 1fr\);/.test(block)
    && /set\.label \? `<p class="ss-d-set-label">/.test(js) && /openAnfrage\(a\.anfrage\)/.test(js),
  'Sets am Handy: Szene 4:3 oben, Vorteile als Liste, Mini 72 px, Label nur wenn gesetzt, „Set in den Warenkorb“ über die volle Breite, Farbe auf Anfrage → Anfrage');
  check(/#geld-verdienen #geld-steps \{ display: grid; grid-template-columns: minmax\(0, 1fr\);[^}]*background: none; border: 0; border-radius: 0; \}/.test(block) && /#geld-verdienen \.geld-fuss a \{ display: inline-block; padding-block: 12px; margin-block: -12px; \}/.test(block),
    'Geld verdienen am Handy: eine Spalte (überstimmt #geld-steps aus style.css), Links mit 44-px-Treffer');
  // FAQ-Ergänzung: die STL-Frage der früheren Handy-Seite steht jetzt in content.json (für /faq und die Suche)
  const content = JSON.parse(lies('public/content.json'));
  const stl = content.faq.findIndex((f) => f.q === 'Bekomme ich eine Vase oder eine Datei?');
  const werte = { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland', kontaktMail: 'a@b.example' };
  const an = Seiten.faqHtml(content.faq[stl]?.a, werte), aus = Seiten.faqHtml(content.faq[stl]?.a, { ...werte, stlDownload: false });
  check(stl === 4 && /^Bekomme ich eine Vase/.test(content.faq[stl - 1 + 1].q) && /^Was ist, wenn mir meine Vase/.test(content.faq[3].q) && /<span data-stl-download> Wer selbst einen 3D-Drucker hat[^<]*<\/span>$/.test(content.faq[stl].a)
    && an === 'Eine echte Vase: Wir drucken sie nach deinem Design und schicken sie dir. Wer selbst einen 3D-Drucker hat, kann sein Design im Konfigurator zusätzlich als STL-Datei herunterladen – ohne Aufpreis.'
    && aus === 'Eine echte Vase: Wir drucken sie nach deinem Design und schicken sie dir.' && Seiten.faqText(content.faq[stl].a, { stlDownload: false }) === aus,
  'FAQ: „Bekomme ich eine Vase oder eine Datei?“ (nach Frage 4 wie früher am Handy); der Satz zum STL-Download nur, solange er erlaubt ist', [an, aus]);
  check(/stlDownload: settings\.shop\?\.stlDownload !== false \};/.test(lies('server.js')) && /getPricing\(\)\?\.stlDownload === false \? String\(a \?\? ''\)\.replace\(\/<span data-stl-download>/.test(lies('public/js/ss-suche.js')),
    '/faq bekommt den Download-Schalter (server.js), die Suche lässt den Satz bei abgeschaltetem Download weg');
}

// ---------------------------------------------------------------------------
console.log('\n— Entwürfe zum Nachbestellen eingeklappt (Julian: „nur ein paar zeigen und dann Fläche zum Ausklappen“), Teilen-Symbol');
{
  const html = lies('public/index.html'), gal = lies('public/js/galerie.js'), css = lies('public/css/startseite-designs.css');
  check(/<p class="ew-fuss"><button type="button" class="btn btn-ghost" id="ew-auf" aria-expanded="false" aria-controls="ew-grid" hidden><span class="ew-auf-text">Alle Entwürfe zeigen<\/span><svg class="ss-i" aria-hidden="true" focusable="false"><use href="#ss-i-pfeil-unten"\/><\/svg><\/button><button type="button" class="btn btn-ghost" id="ew-mehr" hidden>Mehr zeigen<\/button><\/p>/.test(html),
    'Markup: „Alle n Entwürfe zeigen“ (#ew-auf, aria-expanded/-controls, Pfeil) vor „Mehr zeigen“');
  check(/body\.ss #entwuerfe \.ew-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); gap: 32px 20px; --ew-spalten: 4; \}/.test(css) && /\.ew-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); --ew-spalten: 3; \}/.test(css)
    && /body\.ss #entwuerfe \.ew-grid \{ --ew-spalten: 2; \}/.test(css) && /\.ew-card\.ew-vorschau \{ position: relative; height: 150px; overflow: hidden; pointer-events: none; \}/.test(css)
    && /\.ew-card\.ew-vorschau::after \{ content: ''; position: absolute; inset: 0; background: linear-gradient\(/.test(css) && /\.ew-card\.ew-vorschau > \* \{ flex-shrink: 0; \}/.test(css)
    && /#entwuerfe #ew-auf \{ display: flex;[^}]*width: 100%; \}/.test(css) && /#entwuerfe :is\(#ew-mehr, #ew-auf\) \{ width: 100%;/.test(css),
    'CSS: Spaltenzahl je Breite als --ew-spalten (4/3/2/1), angeschnittene Reihe mit Verlauf, Knopf über die ganze Breite');
  check(/\$\('#ew-auf'\)\?\.addEventListener\('click', aufklappen\);/.test(gal) && /const zu = !!sp && !aufgeklappt && !filterVon && liste\.length > erst;/.test(gal)
    && /klappe\(\);\n\s*\$\$\('\[data-ew-sort\]'\)/.test(gal) && !/m\.textContent = `Mehr zeigen/.test(gal.slice(gal.indexOf('function render()'), gal.indexOf('function spalten()'))),
    'galerie.js: render() klappt ein (nicht auf Ersteller-Seiten), „Mehr zeigen“ nur aufgeklappt');

  // Logik von klappe()/aufklappen() mit einer kleinen DOM-Attrappe
  const quelle = gal.slice(gal.indexOf('function spalten()'), gal.indexOf('async function laden('));
  const vm = await import('node:vm');
  const el = (name) => { const cls = new Set(); const e = { name, hidden: false, inert: false, attrs: {}, textContent: '', classList: { toggle: (c, an) => (an ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; }, removeAttribute(k) { delete this.attrs[k]; } }; return e; };
  // laden() wie in galerie.js: hängt die nächste Seite an (anzahl je Abruf) und zeichnet neu; netz: false → Abruf scheitert (nichts kommt dazu)
  const lauf = async ({ spalten, n, gesamt, mehr = gesamt > n, filter = null, netz = true }) => {
    const grid = el('grid'), auf = el('auf'), text = el('text'), m = el('mehr'), fuss = el('fuss'), sek = { querySelector: () => fuss };
    const karte = (i) => { const k = el(`k${i}`); const bild = { focus: () => { ctx.fokus = i; } }; k.querySelector = () => bild; return k; };
    const karten = Array.from({ length: n }, (_, i) => karte(i));
    const abrufe = [];
    grid.closest = () => sek;
    auf.hidden = true; m.hidden = true;
    const $ = (s, r) => (s === '#ew-grid' ? grid : s === '#ew-auf' ? auf : s === '#ew-mehr' ? m : s === '.ew-auf-text' && r === auf ? text : null);
    const $$ = (s, r) => ((s === '.ew-card' && r === grid) || s === '#ew-grid .ew-card' ? karten : []);
    const ctx = { $, $$, liste: karten.map((_, i) => ({ id: `E${i}` })), gesamt, mehr, filterVon: filter, aufgeklappt: false, fokus: null,
      getComputedStyle: () => ({ getPropertyValue: (k) => (k === '--ew-spalten' && spalten ? ` ${spalten}` : '') }),
      laden: async ({ anzahl = 12 } = {}) => {
        abrufe.push(anzahl);
        if (!netz) return;
        const neu = Math.min(anzahl, ctx.gesamt - karten.length);
        for (let i = 0; i < neu; i++) karten.push(karte(karten.length));
        ctx.liste = karten.map((_, i) => ({ id: `E${i}` })); ctx.mehr = karten.length < ctx.gesamt;
        ctx.klappe();
      } };
    vm.createContext(ctx);
    vm.runInContext(`${quelle}; this.klappe = klappe; this.aufklappen = aufklappen;`, ctx);
    ctx.klappe();
    const stand = () => ({ ganz: karten.filter((k) => !k.hidden && !k.inert).length, vorschau: karten.filter((k) => k.inert && !k.hidden && k.classList.contains('ew-vorschau') && k.attrs['aria-hidden'] === 'true').length,
      versteckt: karten.filter((k) => k.hidden).length, auf: auf.hidden ? null : text.textContent, exp: auf.attrs['aria-expanded'], mehr: m.hidden ? null : m.textContent, zu: grid.classList.contains('ew-zu'), fuss: fuss.classList.contains('ew-fuss-zu'), fokus: ctx.fokus });
    const vorher = stand();
    await ctx.aufklappen();
    return { vorher, nachher: stand(), abrufe, disabled: auf.disabled, busy: auf.attrs['aria-busy'] };
  };
  // „Alle 23 Entwürfe zeigen“ zeigt alle 23 (vorher nur die geladene Seite mit 12 und darunter „Mehr zeigen (11)“)
  let r = await lauf({ spalten: 2, n: 12, gesamt: 23 });
  check(r.vorher.ganz === 4 && r.vorher.vorschau === 2 && r.vorher.versteckt === 6 && r.vorher.auf === 'Alle 23 Entwürfe zeigen' && r.vorher.exp === 'false' && r.vorher.mehr === null && r.vorher.zu && r.vorher.fuss,
    'Handy (2 Spalten, 23 Entwürfe): 4 Karten ganz, 2 angeschnitten (inert, aria-hidden), Rest verborgen, „Alle 23 Entwürfe zeigen“', r.vorher);
  check(r.nachher.ganz === 23 && !r.nachher.vorschau && !r.nachher.versteckt && r.nachher.auf === null && r.nachher.exp === 'true' && r.nachher.mehr === null && !r.nachher.zu && r.nachher.fokus === 4
    && r.abrufe.join() === '24' && r.disabled === false && r.busy === undefined,
  'aufgeklappt: fehlende Seite nachgeladen (24 je Abruf), alle 23 Karten, Fokus auf die erste neue (5.), kein „Mehr zeigen“; Knopf wieder frei', r);
  r = await lauf({ spalten: 2, n: 12, gesamt: 23, netz: false });
  check(r.nachher.ganz === 12 && r.nachher.mehr === 'Mehr zeigen (11)' && r.abrufe.length === 1, 'Nachladen scheitert (Netz): aufgeklappt mit dem, was da ist, darunter „Mehr zeigen (11)“', r);
  r = await lauf({ spalten: 4, n: 12, gesamt: 150 });
  check(r.vorher.auf === 'Weitere Entwürfe zeigen' && r.nachher.ganz === 96 && r.nachher.mehr === 'Mehr zeigen (54)' && r.abrufe.length === 4,
    'sehr große Galerie (150): „Weitere Entwürfe zeigen“, lädt bis 96 nach, danach „Mehr zeigen (54)“', r);
  check(/if \(t\.hasAttribute\('data-ew-alle'\)\) \{ aufgeklappt = true; return filterSetzen\(null\); \}/.test(gal)
    && /aufgeklappt = true;\n\s*klappe\(\);\n\s*detailOeffnen\(e\);/.test(gal.slice(gal.indexOf('async function ausAdresse()'))),
  '„Alle Entwürfe zeigen“ (Ersteller-Seite) und ein geteilter Entwurf (/?entwurf=) klappen auf — die Karte steht nach dem Schließen im Raster');
  r = await lauf({ spalten: 4, n: 9, gesamt: 9, mehr: false });
  check(r.vorher.ganz === 4 && r.vorher.vorschau === 4 && r.vorher.versteckt === 1 && r.vorher.auf === 'Alle 9 Entwürfe zeigen' && r.nachher.ganz === 9 && r.nachher.mehr === null,
    'Desktop (4 Spalten, 9 Entwürfe): eine Reihe ganz, eine angeschnitten; aufgeklappt alle 9, ohne „Mehr zeigen“', r);
  r = await lauf({ spalten: 3, n: 12, gesamt: 12, mehr: false });
  check(r.vorher.ganz === 3 && r.vorher.vorschau === 3, 'Laptop (3 Spalten): eine Reihe (3) ganz', r.vorher);
  r = await lauf({ spalten: 1, n: 12, gesamt: 12, mehr: false });
  check(r.vorher.ganz === 2 && r.vorher.vorschau === 1, 'unter 360 px (1 Spalte): zwei Karten ganz', r.vorher);
  r = await lauf({ spalten: 2, n: 4, gesamt: 4, mehr: false });
  check(r.vorher.ganz === 4 && !r.vorher.vorschau && r.vorher.auf === null && !r.vorher.zu, 'nicht mehr Entwürfe als die erste Reihe: kein Ausklappen', r.vorher);
  r = await lauf({ spalten: 2, n: 12, gesamt: 15, filter: { kennung: 'ABCDEFGH' } });
  check(r.vorher.ganz === 12 && r.vorher.auf === null && r.vorher.mehr === 'Mehr zeigen (3)', 'Ersteller-Seite (/von/…, „Mehr von …“): alle Entwürfe der Person, wie bisher mit „Mehr zeigen“', r.vorher);
  r = await lauf({ spalten: 0, n: 12, gesamt: 23 });
  check(r.vorher.ganz === 12 && r.vorher.auf === null && r.vorher.mehr === 'Mehr zeigen (11)', 'ohne --ew-spalten (fremde Gestaltung): nichts eingeklappt', r.vorher);

  // Teilen-Symbol statt „↗“ (Julian: anderes Symbol; iOS-Teilen-Zeichen, die meisten kommen mit dem iPhone)
  const dc = lies('public/js/designcode.js'), em = lies('public/js/empfehlung.js'), ls = lies('public/js/lists.js'), st = lies('public/css/style.css');
  const sym = html.match(/<symbol id="ss-i-teilen" viewBox="0 0 24 24">([\s\S]*?)<\/symbol>/)?.[1] || '';
  check(/stroke="currentColor" stroke-width="1\.5" stroke-linecap="round" stroke-linejoin="round"/.test(sym) && /M12 3\.5v11\.5/.test(sym) && /M8\.3 7\.2 12 3\.5l3\.7 3\.7/.test(sym),
    'index.html: Symbol #ss-i-teilen (24 × 24, Strich 1,5, runde Enden — Kasten oben offen, Pfeil nach oben)');
  const ICON = `'<svg class="teilen-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#ss-i-teilen"/></svg>'`;
  check(dc.includes(`export const TEILEN_ICON = ${ICON};`) && em.includes(`const TEILEN_ICON = ${ICON};`) && /import \{ esc, copyText, formatCode, TEILEN_ICON \} from '\.\/designcode\.js';/.test(gal)
    && /TEILEN_ICON \} from '\.\/designcode\.js';/.test(ls) && /id="ls-sharebtn">\$\{TEILEN_ICON\}Teilen<\/button>/.test(ls) && /id="empf-share">\$\{TEILEN_ICON\}Teilen<\/button>/.test(em) && !/📤/.test(ls),
    'Teilen-Symbol einmal definiert (designcode.js; empfehlung.js ohne Import gleich) — Galerie, Listen, Empfehlungslink');
  check(!/↗ Teilen|<span aria-hidden="true">↗<\/span>|teilen! ↗/.test(gal) && (gal.match(/\$\{TEILEN_ICON\}/g) || []).length === 5 && /„↗ Design-Code“/.test(gal)
    && /class="ew-herz ew-share" data-ew-share="\$\{esc\(e\.id\)\}" aria-label="\$\{esc\(`„\$\{e\.titel\}“ teilen`\)\}" title="Teilen">\$\{TEILEN_ICON\}<\/button>/.test(gal),
    'galerie.js: Karte (Name „… teilen“), Detail, Ersteller-Seite, Konto ×2 mit dem Symbol; „↗ Design-Code“ bleibt');
  check(/function knopfQuittung\(btn, text\) \{[\s\S]*?btn\.dataset\.ewAlt = btn\.innerHTML;[\s\S]*?btn\.innerHTML = btn\.dataset\.ewAlt;/.test(gal) && (gal.match(/knopfQuittung\(btn, ok \?/g) || []).length === 2 && !/const alt = btn\.textContent; btn\.textContent = ok/.test(gal),
    'Kopieren-Quittung („✓“) stellt den Knopf samt Symbol wieder her (innerHTML statt textContent)');
  check(/\.teilen-i \{ width: 1\.15em; height: 1\.15em; flex: none;/.test(st) && /\.ew-share \.teilen-i \{ width: 18px; height: 18px; margin: 0; vertical-align: 0; \}/.test(st),
    'style.css: Symbol in Textknöpfen 1,15 em vor dem Wort, im runden Knopf 18 px wie das Herz');
}

console.log('\n— Ehrliche Karten (Audit 12/2026): 30-Tage-Bezug sichtbar, nur bestellbare Farben vorn, Herz ohne 0, Karussell-Markup, Sprung zu #sets');
{
  const js = lies('public/js/ss-designs.js'), gal = lies('public/js/galerie.js'), css = lies('public/css/startseite-designs.css');
  const { kartenAuswahl, formSig } = await import(path.join(ROOT, 'public/js/galerie-regel.js'));
  // Prod-ähnlich (05.12.2026): Drop in Staubblau und Column in Senf nur auf Anfrage; Matte White bzw. Matte Black derselben Form bestellbar,
  // weiter hinten in der Galerie-Reihenfolge
  const form = (preset, height, extra = {}) => ({ product: 'vase', preset, height, width: 1, pattern: 'rippen', ribs: 24, depth: 1.2, ...extra });
  const E = (id, cfg, color) => ({ id, titel: id, config: { ...cfg, color } });
  const twist = E('TWIST', form('flasche', 180, { twist: 1 }), 'terrakotta'), orbit = E('ORBIT', form('kugel', 130), 'elfenbein'), flow = E('FLOW', form('kurve', 180), 'salbei');
  const dropBlau = E('DROPBLAU', form('tropfen', 170), 'staubblau'), columnSenf = E('COLSENF', form('zylinder', 170, { pattern: 'lamellen' }), 'senf');
  const frei = E('FREI', form('eigene', 160), 'lavendel'), hammer = E('HAMMER', form('kurve', 160, { pattern: 'gehaemmert' }), 'sand'), voronoi = E('VORONOI', form('tropfen', 150, { pattern: 'skelett' }), 'mokka');
  const extra = E('EXTRA', form('kugel', 120, { pattern: 'glatt' }), 'gold'), colSchwarz = E('COLSCHWARZ', columnSenf.config, 'matte-black'), dropWeiss = E('DROPWEISS', dropBlau.config, 'matte-white');
  const galerieListe = [twist, orbit, flow, dropBlau, columnSenf, frei, hammer, voronoi, extra, colSchwarz, E('X2', form('kurve', 150), 'elfenbein'), dropWeiss];
  const anfrage = new Set(['staubblau', 'senf', 'mokka', 'sand']);
  const bestellbar = (e) => !anfrage.has(e.config.color);
  const ids = (l) => l.map((e) => e.id).join(',');
  const acht = kartenAuswahl(galerieListe, 8, bestellbar);
  check(formSig(colSchwarz.config) === formSig(columnSenf.config) && formSig(dropWeiss.config) !== formSig(colSchwarz.config), 'Vergleich nur der Form (ohne Farbe)');
  check(ids(acht) === 'TWIST,ORBIT,FLOW,DROPWEISS,COLSCHWARZ,FREI,EXTRA,X2' && acht.every(bestellbar),
    'Karussell: Drop Staubblau → Drop Matte White, Column Senf → Column Matte Black an derselben Stelle; Gehämmert/Voronoi (auf Anfrage, ohne Variante) rücken ans Ende', ids(acht));
  check(ids(kartenAuswahl(galerieListe, 20, bestellbar)) === 'TWIST,ORBIT,FLOW,DROPWEISS,COLSCHWARZ,FREI,EXTRA,X2,HAMMER,VORONOI',
    'genug Platz: nicht bestellbare ohne Variante hinten; ersetzte nicht noch einmal (dieselbe Form zweimal), keine Karte doppelt');
  check(ids(kartenAuswahl(galerieListe, 8, () => false)) === ids(galerieListe.slice(0, 8)) && ids(kartenAuswahl(galerieListe.slice(0, 3), 8, bestellbar)) === 'TWIST,ORBIT,FLOW' && kartenAuswahl(null, 8, bestellbar).length === 0,
    'nichts bestellbar (Farben noch nicht geladen) → Reihenfolge unverändert; kurze Liste, leere Liste');
  check(/const karten = kartenAuswahl\(galerie\.alle, KARTEN, \(e\) => !!galerieZeile\(e\)\.zeile\);/.test(js), 'ss-designs.js: Karten über kartenAuswahl, bestellbar = galerieZeile liefert eine Warenkorb-Zeile (gleiche Regel wie „In den Warenkorb“)');
  // § 11 PAngV: Bezug sichtbar unter dem Kartenpreis, der durchgestrichene Betrag nicht doppelt vorgelesen
  const preis = js.slice(js.indexOf('function preisHTML(e)'), js.indexOf('function farbenHTML(e)'));
  check(/<s class="ss-d-streich" title="\$\{t\}" aria-hidden="true">\$\{fmt\(ref\.tiefst\)\}<\/s>\$\{zzgl\}<small class="ss-d-ref">\$\{t\}<\/small>/.test(preis) && /const t = esc\(referenzText\(ref\.tiefst\)\);/.test(preis)
    && !/ss-unsichtbar/.test(preis) && /body\.ss \.ss-d-ref \{ display: block; margin-top: 2px; font: 400 12px\/1\.4 var\(--ss-inter\); color: var\(--ss-gedaempft\); \}/.test(css),
  'Kartenpreis bei Aktion: „Niedrigster Preis der letzten 30 Tage: …“ sichtbar als eigene Zeile, Streichpreis für Screenreader aus (nicht doppelt)');
  check(/<s class="uvp" title="\$\{esc\(referenzText\(ref\.tiefst\)\)\}" aria-hidden="true">/.test(gal) && /<small class="ref-zeile">/.test(gal) && !/`ab <b/.test(gal),
    'Galerie: Bezugszeile wie bisher, Streichpreis nicht doppelt vorgelesen; genauer Preis ohne „ab“ (wie die Karten der Startseite)');
  // Karussell: gültiges Markup (kein li role=group in ul)
  check(/<div class="ss-d-reihe">\$\{karten\.map/.test(js) && /<div class="ss-d-folie" role="group" aria-roledescription="Folie"/.test(js) && !/<li class="ss-d-folie"|<ul class="ss-d-reihe"/.test(js) && /<\/article>\n  <\/div>`;/.test(js),
    'Karussell: div-Reihe mit Folien (role=group, „Folie“) statt ul/li');
  // Herzen: keine „0“ (sichtbar wie vorgelesen)
  const herzGal = gal.slice(gal.indexOf('const herzKnopf = (e)'), gal.indexOf('/** Platzhalter ohne Bild'));
  check(/\$\{n \? `<b>\$\{n\}<\/b>` : ''\}/.test(herzGal) && /“\$\{n \? ` \(\$\{n\} \$\{n === 1 \? 'Herz' : 'Herzen'\}\)` : ''\}/.test(herzGal)
    && /“\$\{n \? ` \(\$\{n\} \$\{n === 1 \? 'Herz' : 'Herzen'\}\)` : ''\}/.test(js.slice(js.indexOf('function herzKnopf(e)'), js.indexOf('function kartenBild(e)'))),
  'Herz: Zahl und „(n Herzen)“ nur bei mindestens einem Herz — Galerie, Detail-Dialog und Karten');
  // Bildknopf der Galerie: sichtbare Marken im Namen (Label im Namen); Karte der Startseite: KI-Kennzeichnung auch im Namen des Titelknopfs
  check(/const bildKnopfName = \(e\) => `Entwurf „\$\{e\.titel\}“ ansehen\$\{e\.ki \? ', KI-Inszenierung' : ''\}\$\{e\.hervorgehoben \? ', Empfohlen' : ''\}`;/.test(gal)
    && /class="ew-bild" data-ew-open="\$\{esc\(e\.id\)\}" aria-label="\$\{esc\(bildKnopfName\(e\)\)\}"/.test(gal) && /const ki = !renderName\(e\) && e\.bild && e\.ki \? ', Bild: KI-Inszenierung' : '';/.test(js),
  'Bildknöpfe: „KI-Inszenierung“ und „Empfohlen“ auch im Namen');
  // Sprung /#sets (Abschnitt beim Laden verborgen → der Browser findet den Anker nicht)
  const sr = js.slice(js.indexOf('function setsRender()'), js.indexOf('function setUmschalten('));
  check(/if \(location\.hash === '#sets' && !setsGesprungen\) \{\s*setsGesprungen = true;\s*if \(scrollY < 40\) nachDemScrollen\(\(\) => \{ if \(scrollY < 40 && location\.hash === '#sets'\) sek\.scrollIntoView\(\{ block: 'start' \}\); \}\);/.test(sr)
    && /import \{ \$, \$\$, esc, nachDemScrollen \} from '\.\/startseite-daten\.js';/.test(js), '/#sets von anderen Seiten: einmal zum Abschnitt springen, sobald er steht (nicht nach eigenem Scrollen)');
}

console.log('\n— Shop-Instanz: /uhren, /faq, Anfrage „uhren“, Label, Sets');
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
const admin = (method, p, body, h = {}) => req(method, p, body, { 'x-admin-key': ADMIN, ...h });
const rev = async () => (await admin('GET', '/api/admin/data')).json?.settings?.rev;
let ipN = 10;
const neueIp = () => `198.51.100.${ipN++}`;

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: ADMIN, wartung: { aktiv: false },
    company: { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example', kleinunternehmer: true },
    mail: { enabled: false, replyTo: 'hallo@formsam.example', publicUrl: 'https://www.formsam.example' }, shop: { lieferzeit: '6–9 Werktage', liefergebiet: 'Deutschland' } }, null, 2));
  port = await freePort();
  await start();
  try {
    let r = await req('GET', '/uhren', undefined, { accept: 'text/html' });
    check(r.status === 200 && /text\/html/.test(r.headers['content-type']) && r.text.includes('Coming soon') && r.text.includes('href="/#uhren-bescheid"') && r.headers['x-content-type-options'] === 'nosniff'
      && /frame-ancestors/.test(r.headers['content-security-policy'] || '') && r.headers.etag && r.text.includes('<link rel="canonical" href="https://www.formsam.example/uhren">'),
    'GET /uhren: Seite mit Schutz-Kopfzeilen, ETag und Canonical der öffentlichen Adresse', { status: r.status, h: r.headers });
    check(r.text.includes('<meta name="robots" content="noindex, follow">') && !/href="\/uhren"/.test(r.text), 'GET /uhren: noindex, follow; nirgends verlinkt (auch nicht im eigenen Kopf)');
    const etag = r.headers.etag;
    check((await req('GET', '/uhren', undefined, { 'if-none-match': etag })).status === 304, '/uhren: 304 bei gleichem ETag');
    r = await req('GET', '/uhren/');
    check(r.status === 301 && r.headers.location === '/uhren', '/uhren/ → 301 /uhren');
    check((await req('POST', '/uhren', {})).status === 405 && (await req('HEAD', '/faq')).status === 200, 'POST /uhren → 405, HEAD /faq → 200');
    r = await req('GET', '/faq', undefined, { 'accept-encoding': 'gzip' });
    check(r.status === 200 && r.text.includes('6–9 Werktage') && r.text.includes('hallo@formsam.example') && /"@type":"FAQPage"/.test(r.text) && !/data-anfrage/.test(r.text), 'GET /faq: Lieferzeit und Kontaktadresse aus den Einstellungen, FAQPage-JSON-LD');
    const sm = (await req('GET', '/sitemap.xml')).text;
    check(sm.includes('<loc>https://www.formsam.example/faq</loc>') && !sm.includes('/uhren'), 'Sitemap: /faq ja, /uhren (Coming soon) nicht');
    check((await req('GET', '/uhrenx', undefined, { accept: 'text/html' })).status === 404 && (await req('GET', '/faq/x', undefined, { accept: 'text/html' })).status === 404, 'ähnliche Adressen bleiben 404');

    // Anfrage „uhren“: ohne Farbe/Code gespeichert, Admin-Liste zeigt den Anlass
    r = await req('POST', '/api/anfrage', { anlass: 'uhren', farbe: 'perlmutt', code: 'IRGENDWAS', name: 'Erika Beispiel', email: 'erika@example.invalid', nachricht: 'Bitte gib mir Bescheid.', benachrichtigen: true, website: '' }, { 'x-forwarded-for': neueIp() });
    check(r.status === 200 && r.json?.ok, 'POST /api/anfrage mit Anlass „uhren“ → 200', r.json);
    const liste = (await admin('GET', '/api/admin/anfragen')).json;
    const u = (liste?.anfragen || liste?.liste || liste?.eintraege || []).find?.((x) => x.anlass === 'uhren');
    check(u && u.farbe === null && u.code === null && u.benachrichtigen === false, 'Anfrage „uhren“ ohne Farbe und Design-Code in der Anfrageliste', liste);
    check((await req('POST', '/api/anfrage', { anlass: 'uhrwerk', name: 'Erika', email: 'e@example.invalid', nachricht: 'x' }, { 'x-forwarded-for': neueIp() })).status === 400, 'unbekannter Anlass → 400');

    // Label an Galerie-Entwürfen: Admin setzt/löscht, öffentlich nur gesetzt
    const g = (await admin('GET', '/api/admin/galerie')).json;
    const frei = (g?.eintraege || []).filter((x) => x.status === 'frei');
    check(frei.length >= 5, 'Startbestand der Galerie vorhanden', frei.length);
    r = await admin('POST', '/api/admin/galerie', { id: frei[0].id, aktion: 'bearbeiten', label: 'Signature' });
    let pub = (await req('GET', '/api/galerie?anzahl=24')).json.eintraege;
    check(r.status === 200 && pub.find((x) => x.id === frei[0].id)?.label === 'Signature' && pub.filter((x) => x.label).length === 1, 'Admin setzt Label → öffentlich nur an diesem Entwurf');
    check((await admin('POST', '/api/admin/galerie', { id: frei[0].id, aktion: 'bearbeiten', label: '<b>' })).status === 400, 'Label mit < > → 400');
    await admin('POST', '/api/admin/galerie', { id: frei[0].id, aktion: 'bearbeiten', label: '' });
    pub = (await req('GET', '/api/galerie?anzahl=24')).json.eintraege;
    check(!('label' in pub.find((x) => x.id === frei[0].id)), 'leeres Label entfernt es wieder');
    await admin('POST', '/api/admin/galerie', { id: frei[1].id, aktion: 'bearbeiten', label: 'Signature' });
    await stop(); await start();
    pub = (await req('GET', '/api/galerie?anzahl=24')).json.eintraege;
    check(pub.find((x) => x.id === frei[1].id)?.label === 'Signature', 'Label übersteht einen Neustart (galerie.json)');

    // Sets: eigene speichern (2–4 Entwürfe), öffentlich mit Label und config; inaktiv/[] aus; null = Startbestand
    const ids = frei.map((x) => x.id);
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), startseite: { sets: [
      { id: 'set00001', name: 'Paar', beschreibung: 'Zwei Vasen.', label: 'Neue Farben', eintraege: [ids[0], ids[1]], aktiv: true },
      { id: 'set00002', name: 'Doppelt', beschreibung: '', label: '', eintraege: [ids[2], ids[2]], aktiv: true },
      { id: 'set00003', name: 'Aus', beschreibung: '', label: '', eintraege: [ids[3], ids[4]], aktiv: false }] } });
    let st = (await req('GET', '/api/startseite')).json;
    check(r.status === 200 && st.sets.map((s) => `${s.name}:${s.eintraege.length}:${s.label}`).join('|') === 'Paar:2:Neue Farben|Doppelt:2:' && st.sets[0].eintraege.every((e) => e.config && e.code),
      'eigene Sets: aktiv öffentlich mit Label und Konfiguration (Preis rechnet der Browser über pricing.js), inaktiv nicht', r.json?.error || st.sets);
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), startseite: { sets: [{ id: 'set00001', name: 'Zu viel', eintraege: ids.slice(0, 5) }] } });
    check(r.status === 400 && /^Set 1: 2 bis 4/.test(r.json?.error || ''), 'Set mit 5 Entwürfen → 400', r.json);
    await admin('POST', '/api/admin/galerie', { id: ids[1], aktion: 'verstecken' });
    st = (await req('GET', '/api/startseite')).json;
    check(st.sets.length === 1 && st.sets[0].name === 'Doppelt', 'Set mit versteckt gesetztem Entwurf (nur noch 1) entfällt öffentlich', st.sets.map((s) => s.name));
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), startseite: { sets: null } });
    st = (await req('GET', '/api/startseite')).json;
    check(r.status === 200 && st.sets.map((s) => s.name).join(',') === 'Trio,Duo' && st.sets.every((s) => s.label === ''), 'zurück zum Startbestand (null): Trio und Duo ohne Label');

    // STL-Frage auf /faq: Satz zum Download nur, solange er erlaubt ist (Admin → System „Druckdatei-Download“)
    r = await req('GET', '/faq');
    const ldStl = (t) => JSON.parse(t.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] || '{}').mainEntity?.find((q) => /Vase oder eine Datei/.test(q.name))?.acceptedAnswer?.text || '';
    check(/<h3>Bekomme ich eine Vase oder eine Datei\?<\/h3><p>Eine echte Vase: [^<]*als STL-Datei herunterladen – ohne Aufpreis\.<\/p>/.test(r.text) && /STL-Datei/.test(ldStl(r.text)) && !/data-stl-download/.test(r.text),
      '/faq: STL-Frage mit Satz zum Download (Schalter an)');
    r = await admin('POST', '/api/admin/settings', { baseRev: await rev(), shop: { lieferzeit: '6–9 Werktage', liefergebiet: 'Deutschland', stlDownload: false } });
    const ohne = (await req('GET', '/faq')).text;
    check(r.status === 200 && /<h3>Bekomme ich eine Vase oder eine Datei\?<\/h3><p>Eine echte Vase: Wir drucken sie nach deinem Design und schicken sie dir\.<\/p>/.test(ohne) && !/STL/.test(ldStl(ohne)) && ldStl(ohne),
      '/faq: bei abgeschaltetem Download ohne den Satz (Seite und JSON-LD)', r.json);
    await admin('POST', '/api/admin/settings', { baseRev: await rev(), shop: { lieferzeit: '6–9 Werktage', liefergebiet: 'Deutschland', stlDownload: true } });

    // Wartungsmodus: /uhren und /faq hinter dem Tor wie die Startseite
    r = await admin('POST', '/api/admin/settings', { wartung: { kennwort: 'pruef-kennwort-1', aktiv: true } });
    const w1 = await req('GET', '/uhren', undefined, { accept: 'text/html' }), w2 = await req('GET', '/faq', undefined, { accept: 'text/html' });
    check(r.status === 200 && w1.status === 503 && w2.status === 503, 'Wartungsmodus: /uhren und /faq → 503 (Wartungsseite)', [r.status, w1.status, w2.status]);
  } finally { await stop(); }
}
try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
