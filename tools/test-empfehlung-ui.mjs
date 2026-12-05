#!/usr/bin/env node
// formsam — Oberfläche der Partner-Links und -Codes („Empfehlen & verdienen“, zwei Stufen, Fassung 2026-12-01).
//   node tools/test-empfehlung-ui.mjs   → Exit 0/1
//
// 1. Statisch: Startseite #geld-verdienen in der Entwürfe-Fassung (Wir-Form, „als Werbung“, /mitmachen), public/js/empfehlung.js (Codes
//    4–20, Exporte, Ereignisse, Konto in drei Stufen, Startseite mit „Link für alle“), public/js/cart.js (Konto an /api/quote und
//    /api/paypal/create, Feld mit dem Code des Servers, Auto-Einsetzen nur ins leere Feld, Entfernen), Admin (#dlg-partner, Routen,
//    Inhaber-Sperre, Kunden-Knopf vor dem Zeilenklick, Suche nach dem Empfehlungscode), CSS, README.
// 2. Logik von public/js/empfehlung.js im Node-Prozess (Importe und Browser-Objekte durch Attrappen ersetzt): gemerkter Code mit Rabatt,
//    Herkunft, „entfernt“, Nachprüfung alter Einträge, Hinweise in Warenkorb/Kasse, Ereignisse.
// 3. Admin-Ansichten aus public/js/admin/empfehlung.js in einer VM: Teilnehmer-Tabelle (Inhaber/Admin), Status, Drawer mit Herkunft.
// 4. Eigene Shop-Instanz (DATA_DIR/ORDERS_DIR unter tmp-tests/test-empfehlung-ui/, freier Port, Fake-SMTP in diesem Prozess, PayPal
//    nie angesprochen): die Felder, auf die sich Shop und Admin verlassen (Prüfroute, /api/quote mit normalisiertem Code, Rabatt 0,
//    eigener Code, Konto, Zustimmung, Freischalten/Ändern/Beenden, Kundenliste, Herkunft im Bestell-Drawer, „Link für alle“).
// Alle Personen und Firmendaten sind erfunden.
import net from 'node:net';
import vm from 'node:vm';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-empfehlung-ui');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-empfehlung-ui-admin';
const BASE = 'https://shop.example.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 900) : ''}`);
  return false;
}
const datei = (p) => readFileSync(path.join(ROOT, p), 'utf8');

// ---------------------------------------------------------------------------
// 1. Statisch
// ---------------------------------------------------------------------------
console.log('\n— Startseite: „Mit formsam Geld verdienen“ (Entwürfe-Fassung als Vorgabe)');
const index = datei('public/index.html');
const geld = index.slice(index.indexOf('<section id="geld-verdienen"'), index.indexOf('</section>', index.indexOf('<section id="geld-verdienen"')));
check(/<section id="geld-verdienen" class="[^"]*geld-band[^"]*"[^>]*hidden>/.test(index) && index.indexOf('id="entwuerfe"') < index.indexOf('id="geld-verdienen"')
  && index.indexOf('id="geld-verdienen"') < index.indexOf('</main>'), 'Abschnitt bis zum Laden verborgen, nach den Entwürfen, im Hauptteil');
check(geld.includes('<h3>Konto anlegen und mitmachen</h3><p>Registrieren, E-Mail-Adresse bestätigen und im Konto bei „Empfehlen &amp; verdienen“ mitmachen.</p>')
  && geld.includes('<h3>Entwurf einreichen</h3><p>Gestalte deine Vase und zeig sie bei den „Entwürfen zum Nachbestellen“ – teilen kannst du sie mit Freunden, im Blog oder in sozialen Netzwerken.</p>')
  && geld.includes('<h3>Bei Bestellungen Anteil bekommen</h3><p>Wird dein Entwurf bestellt, bekommst du deinen Anteil – als Guthaben für den Shop oder per Überweisung bzw. PayPal.</p>'),
'drei Schritte der Entwürfe-Fassung (kein Link-Versprechen)');
check(!/persönlichen Link\./.test(geld) && !/Link teilen/.test(geld), 'Vorgabe ohne „du bekommst deinen persönlichen Link“ / „Link teilen“');
check(geld.includes('<span id="geld-fuss-satz">Für Bestellungen deiner Entwürfe ändert sich am Preis nichts. Teilst du deine Entwürfe in sozialen Netzwerken, kennzeichne den Beitrag bitte als Werbung (z. B. „Anzeige“).</span>')
  && geld.includes('<a href="/mitmachen">Teilnahmebedingungen</a>') && geld.includes('data-geld-konto'), 'Fuß: Preis-Satz nur für Entwürfe, „als Werbung“, /mitmachen, Zum Konto');

console.log('\n— public/js/empfehlung.js');
const ej = datei('public/js/empfehlung.js');
check(/const CODE_RE = \/\^\[A-Z0-9\]\{4,20\}\$\/;/.test(ej) && /\.slice\(0, 60\)\.toUpperCase\(\)\.replace\(\/\[\\s-\]\+\/g, ''\)/.test(ej), 'Codes 4–20 Zeichen, Eingabe auf 60 Zeichen gekürzt, Groß/Klein, Leerzeichen und Striche egal');
check(['empfehlungRabattCode', 'empfehlungAusCode', 'rabattEntfernt', 'empfehlungQuelleFuerKasse', 'empfehlungFuerKasse', 'empfehlungAusLink', 'empfehlungVergessen'].every((f) => new RegExp(`export (async )?function ${f}\\(`).test(ej)),
  'Exporte für Kasse und Galerie');
check(/addEventListener\('ovju:gutschein'/.test(ej) && /new CustomEvent\('ovju:empfehlung-weg'\)/.test(ej), 'Ereignisse: ovju:gutschein (von cart.js), ovju:empfehlung-weg (an cart.js)');
check(/typeof r\.rabatt !== 'number'/.test(ej) && /NACHPRUEFEN_MS = 864e5/.test(ej) && /vorlaeufig: true/.test(ej), 'Eintrag ohne rabatt (von vor den Partner-Codes) wird einmal nachgeprüft');
check(/rabatt, mitAktion|rabatt: rabattVon\(/.test(ej) && /quelle: 'link'/.test(ej) && /rabattWeg: true/.test(ej), 'gemerkt: rabatt, mitAktion, quelle, rabattWeg');
check(/Persönliche Empfehlungslinks und -codes vergeben wir an ausgewählte Partnerinnen und Partner\./.test(ej) && /else if \(!t\.linkOk\)/.test(ej)
  && /\/api\/auth\/empfehlung\/zustimmen/.test(ej) && /Auszahlen können wir, sobald du oben den Teilnahmebedingungen zugestimmt hast/.test(ej),
'Konto: drei Stufen (Galerie ohne Link, Wir-Form), Zustimmung, Auszahlung erst danach');
check(/id="empf-code-copy">Code kopieren</.test(ej) && /Wir haben dich als Partnerin bzw\. Partner freigeschaltet – dein Link und dein Code gelten schon\./.test(ej), 'Konto: Code kopieren, Zustimmungs-Kasten');
check(/Notier dir dafür deine Kennung/.test(ej), 'Lösch-Hinweis ohne Link: „Kennung“ statt „Code“');
check(/s\.linkFuerAlle === true/.test(ej) && /Entwurf einreichen oder Link teilen/.test(ej) && /#geld-fuss-satz/.test(ej), 'geldAbschnitt: Link-Fassung nur mit „Link für alle“');
check(!/🤝 Empfohlen von \$\{w\.alias[^`]*Rabatt/.test(ej), 'Ankunfts-Toast ohne Rabattversprechen');

console.log('\n— public/js/cart.js');
const cj = datei('public/js/cart.js');
check(/kassenAnfrage\('\/api\/quote', \{\s*method: 'POST', headers: \{ 'Content-Type': 'application\/json', \.\.\.getAuthHeaders\(\) \}/.test(cj), '/api/quote mit Konto (eigener Code)');
check(/kassenAnfrage\('\/api\/paypal\/create', \{[\s\S]{0,160}headers: \{ 'Content-Type': 'application\/json', \.\.\.getAuthHeaders\(\) \}/.test(cj), '/api/paypal/create mit Konto');
check(/\$\('#co-coupon'\)\.value = r\.coupon\.code;/.test(cj), 'Gutscheinfeld bekommt immer den Code in der Form des Servers');
check(/const rabattCode = !\$\('#co-coupon'\)\.value\.trim\(\) && !coupon \? empfehlungRabattCode\(\) : null;/.test(cj), 'Rabatt-Code nur ins leere Feld ohne eingelösten Gutschein');
check(/empfehlungQuelle: empfehlungQuelleFuerKasse\(\)/.test(cj) && /rabattEntfernt\(coupon\.code\)/.test(cj) && /addEventListener\('ovju:empfehlung-weg'/.test(cj)
  && /ergebnis = 'zuordnung'/.test(cj) && /eigener Empfehlungscode/.test(cj), 'Herkunft an den Checkout, Entfernen, Rabatt 0 / Aktion als Zuordnung, eigener Code');

console.log('\n— Admin');
const ah = datei('public/admin.html'), ae = datei('public/js/admin/empfehlung.js'), aj = datei('public/js/admin/admin.js');
check(['dlg-partner', 'dlg-pa-code', 'dlg-pa-alias', 'dlg-pa-prozent', 'dlg-pa-rabatt', 'dlg-pa-aktion', 'dlg-pa-mail', 'dlg-pa-ergebnis', 'dlg-pa-err'].every((id) => ah.includes(`id="${id}"`)),
  'admin.html: Dialog #dlg-partner mit allen Feldern und Ergebnis');
check(/Persönliche Links und Codes \(mit Rabatt für Bestellende nach deiner Wahl\) bekommen nur Personen, die du freischaltest\./.test(ah) && /Kein voller Name: Der Code steht auf der Rechnung/.test(ah), 'Kopftext und Hinweis gegen Namen im Code');
check(['/api/admin/empfehlung/freischalten', '/api/admin/empfehlung/freischaltung-ende', '/api/admin/empfehlung/partner-mail', '/api/admin/empfehlung/teilnehmer'].every((r) => ae.includes(`'${r}'`)), 'admin/empfehlung.js: Routen');
check(/id="empf-link-alle"/.test(ae) && /linkFuerAlle: \$\('#empf-link-alle'\)\.checked/.test(ae), 'Schalter „Empfehlungslink für alle Teilnehmer“');
check(/if \(!empfInhaber\(\)\) return '<div class="card"><h2>🤝 Person freischalten<\/h2><p class="muted">🔒 Freischalten kann nur der Inhaber\.<\/p><\/div>';/.test(ae)
  && /async function empfPartnerOeffnen\(userId\) \{\s*if \(!empfInhaber\(\)\)/.test(ae), 'Freischalten nur Inhaber (Karte und Dialog)');
check(/data-copy="\$\{esc\(p\.link\)\}">Link kopieren/.test(ae) && /Code kopieren/.test(ae) && /ist unterwegs\./.test(ae) && /gib Link und Code selbst weiter/.test(ae), 'Ergebnis: Link/Code kopieren, Mailstatus');
check(/Gilt für Link\/Code und Galerie-Entwürfe/.test(ae) && /selbst beendet – frag sie bitte vorher/.test(ae) && /\/mitmachen § 10/.test(ae), 'Hinweise: ein Satz für beides, Wiederaufnahme, § 10 beim Bestand');
check(/em\.quelle === 'code'/.test(ae) && /Über Link oder Teilen-Link/.test(ae), 'Drawer: Herkunft Code bzw. Link');
{ // Standardsatz im Hinweis von Dialog und Tabelle: bei gleichem Satz einmal („10 % für beides“)
  const q = ae.slice(ae.indexOf('const empfPct = '), ae.indexOf('Galerie`);', ae.indexOf('const empfStandard = ')) + 'Galerie`);'.length);
  const std = vm.runInNewContext(`${q}\nempfStandard`);
  check(std({ prozent: 10, prozentGalerie: 10 }) === '10 % für beides' && std({ prozent: 12.5, prozentGalerie: 15 }) === '12,5 % Link/Code, 15 % Galerie'
    && /Standard \$\{empfStandard\(e\)\}/.test(ae) && /leer = Standard \(\$\{esc\(empfStandard\(e\)\)\}\)/.test(ae), 'Admin: Standardsatz „10 % für beides“, verschieden beide', [std({ prozent: 10, prozentGalerie: 10 }), std({ prozent: 12.5, prozentGalerie: 15 })]);
}
const iFrei = aj.indexOf("closest?.('[data-empf-frei]')"), iMail = aj.indexOf("const em = e.target.closest?.('[data-email]')");
check(iFrei > 0 && iMail > 0 && iFrei < iMail, 'admin.js: data-empf-frei vor dem Zeilenklick [data-email]');
check(/o\.empfehlung\?\.code, o\.empfehlung\?\.code && /.test(aj) && /function kundeEmpfHTML\(c\)/.test(aj) && /if \(!istInhaber\(\) \|\| typeof empfPartnerOeffnen !== 'function'/.test(aj),
  'admin.js: Suche nach dem Empfehlungscode, Kunden-Spalte (Rolle Admin nur Badge)');

console.log('\n— CSS, README');
const st = datei('public/css/style.css'), sd = datei('public/css/startseite-dialoge.css'), rd = datei('README.md');
check(/\.auth-wrap \.empf \.empf-zustimmung \{/.test(st) && /\.empf-code-zeile \{/.test(st) && /body\.ss dialog \.empf \.empf-zustimmung \{[^}]*border-radius: var\(--ss-radius\)/.test(sd), 'Zustimmungs-Kasten und Code-Zeile (auch im neuen Design)');
check(['Empfehlungslink für alle Teilnehmer', 'Person freischalten', '#dlg-partner', 'test-empfehlung-ui', 'empfehlung-codes-alt.json', 'Rabatt für Bestellende', 'Zustimmung'].every((w) => rd.includes(w)), 'README nennt Schalter, Freischalten, Dialog, Test, Prüfsummen-Datei, Rabatt, Zustimmung');

// ---------------------------------------------------------------------------
// 2. Logik von public/js/empfehlung.js mit Attrappen
// ---------------------------------------------------------------------------
console.log('\n— empfehlung.js im Node-Prozess (Attrappen für Browser und Importe)');
const speicher = new Map();
const fenster = { listener: {}, gesendet: [], addEventListener(t, f) { (this.listener[t] ||= []).push(f); }, dispatchEvent(e) { this.gesendet.push(e.type); (this.listener[e.type] || []).forEach((f) => f(e)); return true; } };
const el = () => ({ hidden: true, innerHTML: '', open: false, querySelector: () => null, querySelectorAll: () => [] });
const elemente = { '#cart-empfehlung': el(), '#co-empfehlung': el(), '#acc-empfehlung': el() };
const klicks = [];
const abrufe = [];
let antwort = null;   // nächste Antwort der Prüfroute
const toasts = [];
// Dialoge (Warenkorb, Kasse, Konto) mit MutationObserver: öffnen(id) setzt open und ruft die Beobachter wie der Browser
const dialoge = { 'cart-modal': el(), 'checkout-modal': el(), 'account-modal': el() };
const beobachter = new Map();
const oeffnen = (id) => { dialoge[id].open = true; for (const f of beobachter.get(dialoge[id]) || []) f([]); };
let angemeldet = null;
const fetchEcht = globalThis.fetch;   // die Instanz unten braucht das echte fetch wieder
Object.assign(globalThis, {
  localStorage: { getItem: (k) => (speicher.has(k) ? speicher.get(k) : null), setItem: (k, v) => speicher.set(k, String(v)), removeItem: (k) => speicher.delete(k) },
  window: fenster, location: { search: '', href: 'https://shop.example.test/' }, history: { state: null, replaceState() {} },
  document: { querySelector: (s) => elemente[s] || null, querySelectorAll: () => [], getElementById: (id) => dialoge[id] || null, addEventListener: (t, f) => { if (t === 'click') klicks.push(f); }, body: {} },
  MutationObserver: class { constructor(f) { this.f = f; } observe(ziel) { if (!beobachter.has(ziel)) beobachter.set(ziel, []); beobachter.get(ziel).push(this.f); } disconnect() {} },
  fetch: async (url) => { abrufe.push(String(url)); return { ok: true, json: async () => antwort }; },
  __stub: {
    getAuthHeaders: () => ({}), getUser: () => angemeldet, showToast: (t) => toasts.push(t),
    getPricing: () => ({ empfehlung: true, empfehlungSaetze: { galerie: 10, link: 10, linkFuerAlle: false } }),
  },
});
const LS = 'ovju-empfehlung';
const eintrag = () => JSON.parse(speicher.get(LS) || 'null');
// Eintrag von vor den Partner-Codes (ohne rabatt, heute geprüft): wird beim Start trotzdem einmal nachgeprüft
const heute = new Date().toISOString();
speicher.set(LS, JSON.stringify({ code: 'ALT2345', alias: 'Alt', at: heute, geprueft: heute }));
antwort = { ok: true, gueltig: true, code: 'ALT2345', alias: 'Alt', rabatt: 5, mitAktion: true };
let src = ej.replace("import { getAuthHeaders, getUser } from './auth.js';", 'const { getAuthHeaders, getUser } = globalThis.__stub;')
  .replace("import { getPricing } from './pricing.js';", 'const { getPricing } = globalThis.__stub;')
  .replace("import { showToast } from './mobile.js';", 'const { showToast } = globalThis.__stub;');
check(!/^import /m.test(src), 'Importe ersetzt (Attrappen)');
const M = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
for (let i = 0; i < 100 && eintrag()?.rabatt === undefined; i++) await sleep(20);
check(abrufe.includes('/api/empfehlung/ALT2345') && eintrag()?.rabatt === 5 && eintrag()?.mitAktion === true && eintrag()?.quelle === 'link', 'alter Eintrag ohne rabatt: sofort nachgeprüft, Rabatt und Herkunft ergänzt', eintrag());
check(M.empfehlungRabattCode() === 'ALT2345' && M.empfehlungFuerKasse() === 'ALT2345' && M.empfehlungQuelleFuerKasse() === undefined, 'Rabatt-Code für die Kasse, Herkunft Link');
check(/mit dem Code <b>ALT2345<\/b> bekommst du in der Kasse 5 % Rabatt auf deine Vasen\./.test(elemente['#cart-empfehlung'].innerHTML) && !/nicht zusammen/.test(elemente['#cart-empfehlung'].innerHTML)
  && /am Preis ändert das nichts/.test(elemente['#co-empfehlung'].innerHTML), 'Warenkorb nennt Code und Rabatt (mit Aktion kombinierbar), Kasse ohne eingelösten Code: „am Preis ändert das nichts“', elemente['#cart-empfehlung'].innerHTML);
// Partner-Gutschein in der Kasse (Ereignis aus cart.js)
fenster.dispatchEvent({ type: 'ovju:gutschein', detail: { code: 'ALT2345', partner: true } });
check(/Empfohlen von <b>Alt<\/b> \(Code <b>ALT2345<\/b>\)\./.test(elemente['#co-empfehlung'].innerHTML), 'Kasse mit eingelöstem Partner-Code: „Empfohlen von Alt (Code ALT2345)“');
// entfernt (über den Link gekommen): Zuordnung bleibt, nicht wieder einsetzen
M.rabattEntfernt('alt-2345');
check(eintrag()?.rabattWeg === true && M.empfehlungRabattCode() === null && M.empfehlungFuerKasse() === 'ALT2345', 'Code entfernt (Link): rabattWeg, Zuordnung bleibt');
// derselbe Code getippt: Herkunft bleibt Link, „entfernt“ aufgehoben
M.empfehlungAusCode({ code: 'alt 2345', alias: 'Alt', rabatt: 5, mitAktion: true, quelle: 'code' });
check(eintrag()?.quelle === 'link' && !eintrag()?.rabattWeg && M.empfehlungRabattCode() === 'ALT2345', 'derselbe Code getippt: Herkunft Link, wieder einsetzbar');
// anderer Code getippt (Rabatt 0): ersetzt, Herkunft Code
M.empfehlungAusCode({ code: 'mia-10', alias: 'Mia', rabatt: 0, mitAktion: false });
check(eintrag()?.code === 'MIA10' && eintrag()?.quelle === 'code' && M.empfehlungRabattCode() === null && M.empfehlungQuelleFuerKasse() === 'code', 'anderer Code (Rabatt 0): ersetzt, Herkunft Code, kein Auto-Einsetzen');
M.rabattEntfernt('MIA10');
check(eintrag() === null, 'getippter Code entfernt: Empfehlung damit auch weg');
// ungültige Codes werden nicht gemerkt
M.empfehlungAusCode({ code: 'ABC', alias: 'x', rabatt: 10 });
M.empfehlungAusCode({ code: 'A'.repeat(21), alias: 'x', rabatt: 10 });
M.empfehlungAusCode({ code: 'MIA_10', alias: 'x', rabatt: 10 });
check(eintrag() === null, 'zu kurz, zu lang, Unterstrich: nicht gemerkt');
M.empfehlungAusCode({ code: 'ANNA', alias: 'Anna', rabatt: 10, mitAktion: false, quelle: 'link' });
check(eintrag()?.code === 'ANNA' && M.empfehlungRabattCode() === 'ANNA' && /\(nicht zusammen mit einer Aktion\)/.test(elemente['#cart-empfehlung'].innerHTML), '4 Zeichen gültig; Warenkorb: „nicht zusammen mit einer Aktion“');
// vorläufig gemerkt (keine Antwort der Prüfroute): Rabatt unbekannt → nichts einsetzen
speicher.set(LS, JSON.stringify({ code: 'MIA10', alias: '', at: heute, vorlaeufig: true, quelle: 'link', rabatt: 10 }));
check(M.empfehlungRabattCode() === null, 'vorläufig gemerkt: kein Auto-Einsetzen');
// „entfernen“ an der Empfehlung, während ihr Code als Gutschein in der Kasse steht → Ereignis an cart.js
M.empfehlungAusCode({ code: 'LEA2026', alias: 'Lea', rabatt: 15, mitAktion: true, quelle: 'link' });
fenster.dispatchEvent({ type: 'ovju:gutschein', detail: { code: 'LEA2026', partner: true } });
fenster.gesendet.length = 0;
klicks.forEach((f) => f({ target: { closest: (s) => (s === '[data-empf-weg]' ? {} : null) } }));
check(eintrag() === null && fenster.gesendet.includes('ovju:empfehlung-weg') && /der Code ist damit auch weg/.test(toasts.at(-1) || ''), '„entfernen“ mit Partner-Code im Feld: Empfehlung weg, Kasse nimmt den Code mit heraus', { gesendet: fenster.gesendet, toast: toasts.at(-1) });
M.empfehlungAusCode({ code: 'LEA2026', alias: 'Lea', rabatt: 15, mitAktion: true });
M.empfehlungVergessen('lea2026');
check(eintrag() === null, 'empfehlungVergessen (eigener Code)');

console.log('\n— empfehlung.js: Herkunft, Nachprüfung beim Öffnen, Aktion im Warenkorb, ohne Anzeigename (Gegenprüfung)');
// getippter Code (quelle 'code'), den die Kasse später von selbst wieder einsetzt (quelle 'link' beim Auto-Einsetzen) → bleibt 'code'
M.empfehlungAusCode({ code: 'MIA10', alias: 'Mia', rabatt: 10, mitAktion: false, quelle: 'code' });
M.empfehlungAusCode({ code: 'MIA10', alias: 'Mia', rabatt: 10, mitAktion: false, quelle: 'link' });
check(eintrag()?.quelle === 'code', 'derselbe Code von selbst wieder eingesetzt: getippte Herkunft bleibt „code“', eintrag());
M.rabattEntfernt('MIA10');
check(eintrag() === null, '… und „entfernen“ nimmt die getippte Empfehlung damit mit');
// Nachprüfung beim Öffnen von Warenkorb/Kasse: geprüft vor 1 h → fällig (Code inzwischen geändert → ungültig → vergessen, kein Rabattversprechen)
const vorStunde = new Date(Date.now() - 36e5).toISOString();
speicher.set(LS, JSON.stringify({ code: 'PAUL15', alias: 'Paul', at: vorStunde, geprueft: vorStunde, rabatt: 15, mitAktion: false, quelle: 'link' }));
antwort = { ok: true, gueltig: false };
abrufe.length = 0;
oeffnen('cart-modal');
for (let i = 0; i < 100 && eintrag(); i++) await sleep(10);
check(abrufe.includes('/api/empfehlung/PAUL15') && eintrag() === null && elemente['#cart-empfehlung'].hidden === true && !/15 %/.test(elemente['#cart-empfehlung'].innerHTML),
  'Warenkorb geöffnet, letzte Prüfung vor 1 h: Code nachgeprüft, ungültig → vergessen, kein Rabatt-Hinweis mehr', { abrufe, html: elemente['#cart-empfehlung'].innerHTML });
// frisch geprüft (vor 2 min): keine zweite Anfrage beim Öffnen
const vorZwei = new Date(Date.now() - 12e4).toISOString();
speicher.set(LS, JSON.stringify({ code: 'PAUL20', alias: 'Paul', at: vorZwei, geprueft: vorZwei, rabatt: 20, mitAktion: false, quelle: 'link' }));
abrufe.length = 0;
dialoge['checkout-modal'].open = false; oeffnen('checkout-modal');
await sleep(30);
check(!abrufe.length && eintrag()?.code === 'PAUL20', 'geprüft vor 2 Minuten: beim Öffnen keine Anfrage (höchstens alle 10 Minuten)', abrufe);
// gültig mit neuem Rabatt: übernommen
speicher.set(LS, JSON.stringify({ code: 'PAUL20', alias: 'Paul', at: vorStunde, geprueft: vorStunde, rabatt: 20, mitAktion: false, quelle: 'link' }));
antwort = { ok: true, gueltig: true, code: 'PAUL20', alias: 'Paul', rabatt: 5, mitAktion: false };
dialoge['cart-modal'].open = false; oeffnen('cart-modal');
for (let i = 0; i < 100 && eintrag()?.rabatt !== 5; i++) await sleep(10);
check(eintrag()?.rabatt === 5 && /5\s% Rabatt/.test(elemente['#cart-empfehlung'].innerHTML) && eintrag()?.quelle === 'link', 'Nachprüfung gültig: neuer Rabatt (5 %) im Hinweis, Herkunft bleibt', eintrag());
// laufende Aktion spart im Warenkorb etwas, Code nicht kombinierbar → kein Rabattversprechen
M.empfehlungAktionImKorb(true);
check(/den Rabatt über den Code <b>PAUL20<\/b> gibt es nicht zusammen mit der laufenden Aktion, die deinen Warenkorb schon günstiger macht\./.test(elemente['#cart-empfehlung'].innerHTML)
  && !/bekommst du in der Kasse/.test(elemente['#cart-empfehlung'].innerHTML), 'Aktion spart im Warenkorb, Code nicht kombinierbar: „gibt es nicht zusammen mit der laufenden Aktion“', elemente['#cart-empfehlung'].innerHTML);
M.empfehlungAusCode({ code: 'PAUL20', alias: 'Paul', rabatt: 5, mitAktion: true, quelle: 'link' });
check(/bekommst du in der Kasse 5\s% Rabatt auf deine Vasen\./.test(elemente['#cart-empfehlung'].innerHTML), 'kombinierbarer Code während der Aktion: Rabatt wird genannt');
M.empfehlungAktionImKorb(false);
// ohne Anzeigenamen (Person hat noch nicht zugestimmt): nur der Code, kein „einem Kunden“
M.empfehlungVergessen();
M.empfehlungAusCode({ code: 'MIA10', alias: '', rabatt: 10, mitAktion: false, quelle: 'link' });
check(/🤝 Empfohlen über den Code <b>MIA10<\/b> – damit bekommst du in der Kasse 10\s% Rabatt auf deine Vasen \(nicht zusammen mit einer Aktion\)\./.test(elemente['#cart-empfehlung'].innerHTML)
  && !/einem Kunden/.test(elemente['#cart-empfehlung'].innerHTML), 'ohne Anzeigename: „Empfohlen über den Code MIA10 – damit bekommst du …“', elemente['#cart-empfehlung'].innerHTML);
fenster.dispatchEvent({ type: 'ovju:gutschein', detail: { code: 'MIA10', partner: true } });
check(/🤝 Empfohlen über den Code <b>MIA10<\/b>\. /.test(elemente['#co-empfehlung'].innerHTML) && !/\(Code/.test(elemente['#co-empfehlung'].innerHTML), 'Kasse mit eingelöstem Code ohne Anzeigename: Code nicht doppelt', elemente['#co-empfehlung'].innerHTML);
fenster.dispatchEvent({ type: 'ovju:gutschein', detail: { code: null, partner: false } });
M.empfehlungVergessen();
// Ankunft über ?ref ohne Anzeigename: Toast mit dem Code
toasts.length = 0;
antwort = { ok: true, gueltig: true, code: '7DY6VTW', alias: '', rabatt: 0, mitAktion: false };
await M.empfehlungAusLink('7DY6VTW');
for (let i = 0; i < 300 && !toasts.length; i++) await sleep(10);
check(toasts.at(-1) === '🤝 Empfehlungscode 7DY-6VTW', 'Ankunft ohne Anzeigename: Toast nennt den Code (lesbar)', toasts);
M.empfehlungVergessen();

console.log('\n— empfehlung.js: Konto – Zustimmungs-Kasten');
angemeldet = { name: 'Klara Klein', email: 'klara@example.test' };
const kontoStand = (teil, summen = {}) => ({ ok: true, programm: { aktiv: true, prozent: 10, prozentGalerie: 10, halteTage: 30, mindestAuszahlung: 25, bedingungen: '/mitmachen', linkFuerAlle: false },
  emailBestaetigt: true, vorschlagAlias: 'Klara', teilnahme: { aktiv: true, gesperrt: false, alias: 'Klara', linkOk: true, code: 'KLARA8', codeAnzeige: 'KLARA8', link: 'https://shop.example.test/?ref=KLARA8',
    partner: { seit: heute, rabatt: 8, mitAktion: false }, zustimmung: { offen: true, at: null, fassung: '', aktuell: '2026-12-01' }, satz: 10, satzGalerie: 10, kennung: 'KLARA8', ...teil },
  summen: { bestellungen: 0, vorgemerkt: 0, wartet: 0, auszahlbar: 0, verfuegbar: 0, angefordert: 0, ausgezahlt: 0, entfaellt: 0, ...summen }, auszahlung: { moeglich: false, offen: false, zustimmungFehlt: true }, auszahlungen: [] });
const kontoZeigenMit = async (r) => { antwort = r; dialoge['account-modal'].open = false; oeffnen('account-modal'); for (let i = 0; i < 100 && !elemente['#acc-empfehlung'].innerHTML.includes('Empfehlen'); i++) await sleep(10); await sleep(20); return elemente['#acc-empfehlung'].innerHTML; };
let kh = await kontoZeigenMit(kontoStand({}));
check(/id="empf-zustimmung"/.test(kh) && /bitte bestätigen/.test(kh) && /Bis dahin sehen Bestellende statt deines Anzeigenamens „Klara“ nur deinen Code\./.test(kh), 'aktiv, Zustimmung offen: Kasten oben, Kopf „bitte bestätigen“, Hinweis „nur dein Code“', kh.slice(0, 500));
check(/Reichst du Entwürfe in der Galerie ein, tragen auch ihr Teilen-Link und deine Seite unter „Meine Entwürfe“ deinen Code\./.test(kh), 'Teilen-Link-Satz ohne Annahme eigener Entwürfe');
elemente['#acc-empfehlung'].innerHTML = '';
kh = await kontoZeigenMit(kontoStand({ aktiv: false, linkOk: false, code: null, codeAnzeige: null, link: null, partner: null, beendetAt: heute }));
check(!/id="empf-zustimmung"/.test(kh) && !/bitte bestätigen/.test(kh) && /Wieder mitmachen\?/.test(kh) && !/sobald du oben den Teilnahmebedingungen zugestimmt hast/.test(kh),
  'selbst beendet, nichts offen (0 €): kein Zustimmungs-Kasten, kein „bitte bestätigen“, kein Verweis „oben zustimmen“ – nur „Wieder mitmachen?“', kh.slice(0, 900));
elemente['#acc-empfehlung'].innerHTML = '';
kh = await kontoZeigenMit(kontoStand({ aktiv: false, linkOk: false, code: null, codeAnzeige: null, link: null, partner: null, beendetAt: heute }, { wartet: 2.4 }));
check(/id="empf-zustimmung"/.test(kh) && /bitte bestätigen/.test(kh) && !/Bis dahin sehen Bestellende/.test(kh) && /sobald du oben den Teilnahmebedingungen zugestimmt hast/.test(kh),
  'beendet mit offener Provision: Kasten bleibt (Auszahlung braucht die Zustimmung)', kh.slice(0, 600));

console.log('\n— empfehlung.js: Provisionssatz nur einmal, wenn Link- und Galerie-Satz gleich sind (Konto, Startseite)');
const pz = (n) => `${n} %`;
elemente['#acc-empfehlung'].innerHTML = '';
kh = await kontoZeigenMit(kontoStand({}));
check(kh.includes(`Du bekommst <b>${pz(10)}</b> vom Preis der Vasen – für jede Bestellung über deinen Link oder Code (nach dem Rabatt) ebenso wie für jede bestellte Vase deiner Galerie-Entwürfe, jeweils ohne Versand.`)
  && !kh.includes(`und <b>${pz(10)}</b> für jede bestellte Vase`), 'Konto mit Link, Satz 10/10: einmal genannt', kh.match(/Du bekommst[^.]*\./)?.[0]);
elemente['#acc-empfehlung'].innerHTML = '';
kh = await kontoZeigenMit(kontoStand({ satz: 12.5, satzGalerie: 15, partner: { seit: heute, rabatt: 0, mitAktion: false } }));
check(kh.includes(`Du bekommst <b>${pz('12,5')}</b> vom Preis der Vasen jeder Bestellung über deinen Link oder Code und <b>${pz(15)}</b> für jede bestellte Vase deiner Galerie-Entwürfe – jeweils ohne Versand.`),
  'Konto mit Link, verschiedene Sätze (12,5/15, ohne Rabatt): beide genannt', kh.match(/Du bekommst[^.]*\./)?.[0]);
const nichtDabei = (prozent, prozentGalerie, linkFuerAlle) => { const r = kontoStand({}); return { ...r, teilnahme: null, programm: { ...r.programm, prozent, prozentGalerie, linkFuerAlle } }; };
elemente['#acc-empfehlung'].innerHTML = '';
kh = await kontoZeigenMit(nichtDabei(10, 10, true));
check(kh.includes(`Du bekommst <b>${pz(10)}</b> vom Preis der Vasen (ohne Versand), wenn jemand deine Entwürfe aus der Galerie bestellt – und ebenso für alles andere, was über deinen persönlichen Link oder den Teilen-Link deiner Entwürfe bestellt wird.`)
  && (kh.match(/<b>10 %<\/b>/g) || []).length === 1, 'Konto, nicht dabei, „Link für alle“, 10/10: ein Satz für Entwürfe und Link', kh.slice(0, 700));
elemente['#acc-empfehlung'].innerHTML = '';
kh = await kontoZeigenMit(nichtDabei(8, 10, true));
check(/bekommst du <b>10 %<\/b> vom Preis dieser Vasen/.test(kh) && /deiner Entwürfe –, bekommst du <b>8 %<\/b>\./.test(kh), 'Konto, nicht dabei, „Link für alle“, 8/10: beide Sätze', kh.slice(0, 700));
elemente['#acc-empfehlung'].innerHTML = '';
kh = await kontoZeigenMit(nichtDabei(10, 10, false));
check(/bekommst du <b>10 %<\/b> vom Preis dieser Vasen/.test(kh) && /Persönliche Empfehlungslinks und -codes vergeben wir an ausgewählte Partnerinnen und Partner\./.test(kh), 'Konto, nicht dabei, ohne „Link für alle“: nur der Galerie-Satz', kh.slice(0, 500));
// Startseite (geldAbschnitt) in einer VM — Hilfen als einzeilige Konstanten aus empfehlung.js, $ und getPricing als Attrappen
const einzeiler = (name) => ej.match(new RegExp(`^const ${name} = .*$`, 'm'))?.[0] || '';
const geldQuelle = ej.slice(ej.indexOf('const GELD_LINK_SCHRITTE'), ej.indexOf("document.addEventListener('click', (e) => {\n  const a = e.target.closest?.('[data-geld-konto]')"));
const geld3 = (saetze) => {
  const els = { '#geld-verdienen': { hidden: true }, '#geld-saetze': { innerHTML: '' }, '#geld-steps': { innerHTML: '' }, '#geld-fuss-satz': { textContent: '' } };
  vm.runInNewContext(`${['esc', 'prozent', 'pzB', 'gleicherSatz'].map(einzeiler).join('\n')}\nconst programmAn = () => getPricing()?.empfehlung === true;\n${geldQuelle}\ngeldAbschnitt();`,
    { $: (s) => els[s] || null, getPricing: () => ({ empfehlung: true, empfehlungSaetze: saetze }) });
  return els;
};
let gs = geld3({ galerie: 10, link: 10, linkFuerAlle: true });
check(gs['#geld-saetze'].innerHTML === `<b>${pz(10)}</b> Provision – auf deine Entwürfe und auf alles, was über deinen Link bestellt wird. Vom Preis der Vasen, ohne Versand.` && gs['#geld-verdienen'].hidden === false,
  'Startseite, „Link für alle“, 10/10: „10 % Provision – auf deine Entwürfe und auf alles, was über deinen Link bestellt wird“', gs['#geld-saetze'].innerHTML);
gs = geld3({ galerie: 15, link: 10, linkFuerAlle: true });
check(gs['#geld-saetze'].innerHTML === `<b>${pz(15)}</b> auf deine Entwürfe, <b>${pz(10)}</b> auf alles andere, was über deinen Link bestellt wird – vom Preis der Vasen, ohne Versand.`,
  'Startseite, „Link für alle“, 15/10: beide Sätze', gs['#geld-saetze'].innerHTML);
gs = geld3({ galerie: 10, link: 10, linkFuerAlle: false });
check(gs['#geld-saetze'].innerHTML.startsWith(`<b>${pz(10)}</b> vom Preis jeder bestellten Vase deiner Entwürfe – ohne Versand.`) && gs['#geld-steps'].innerHTML === '',
  'Startseite ohne „Link für alle“: nur der Galerie-Satz, Schritte aus index.html', gs['#geld-saetze'].innerHTML);
angemeldet = null;
elemente['#acc-empfehlung'].innerHTML = '';
globalThis.fetch = fetchEcht;

// ---------------------------------------------------------------------------
// 2b. Gutscheinfeld der Kasse (public/js/cart.js) in einer VM: applyCoupon, Eingabe, „✕ entfernen“, Öffnen der Kasse — mit dem echten
//     empfehlung.js von oben (gemerkter Code im Attrappen-Speicher) und einer Attrappe für /api/quote
// ---------------------------------------------------------------------------
console.log('\n— cart.js (VM): Partner-Code überschreiben, entfernen, wieder einsetzen');
/** Quelltext einer Funktion auf oberster Ebene (endet mit „}“ am Zeilenanfang) bzw. einer einzeiligen Konstante */
const fnQuelle = (src, name) => {
  const m = new RegExp(`\\n(?:async )?function ${name}\\(`).exec(src);
  if (!m) throw new Error(`cart.js: Funktion ${name} fehlt`);
  const ende = src.indexOf('\n}\n', m.index + 1);
  return src.slice(m.index + 1, ende + 2);
};
const zeileQuelle = (src, anfang) => {
  const i = src.indexOf(`\n${anfang}`);
  if (i < 0) throw new Error(`cart.js: ${anfang} fehlt`);
  return src.slice(i + 1, src.indexOf('\n', i + 1));
};
const feld = { value: '', focus() {} }, meldung = { textContent: '', innerHTML: '', className: '' };
const quoteAntwort = {};   // Code (groß) → Antwort von /api/quote
const quoteAbrufe = [];
const ctxK = {
  cart: [], $: (sel) => ({ '#co-coupon': feld, '#co-coupon-msg': meldung }[sel] || null), getAuthHeaders: () => ({}), cartPayload: () => [], renderCheckoutSummary() {}, kassenMeldung() {},
  esc: ctx0Esc(), fmt: (v) => `${(+v).toFixed(2).replace('.', ',')} €`, KEINE_VERBINDUNG: 'Keine Verbindung',
  kassenAnfrage: async (url, o) => { const c = String(JSON.parse(o.body).couponCode || '').toUpperCase().replace(/[\s-]+/g, ''); quoteAbrufe.push(c); return quoteAntwort[c] || { ok: true, coupon: null, couponError: null, empfehlung: null }; },
  empfehlungRabattCode: M.empfehlungRabattCode, empfehlungAusCode: M.empfehlungAusCode, rabattEntfernt: M.rabattEntfernt, empfehlungVergessen: M.empfehlungVergessen,
  window: fenster, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } }, JSON, String, Number, Promise, RegExp,
};
function ctx0Esc() { return (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
vm.createContext(ctxK);
vm.runInContext([
  'let coupon = null;', 'let partnerUeberschrieben = null;',
  zeileQuelle(cj, 'const cartSig = '), zeileQuelle(cj, 'const gueltigerCoupon = '), zeileQuelle(cj, 'const gutscheinMelden = '), zeileQuelle(cj, 'const codeGleich = '),
  ...['gutscheinWeg', 'applyCoupon', 'gutscheinBeimOeffnen', 'gutscheinEingabe', 'gutscheinEntfernen'].map((n) => fnQuelle(cj, n)),
  'function __zustand() { return { coupon, partnerUeberschrieben }; }', 'function __neu() { coupon = null; partnerUeberschrieben = null; }',
].join('\n'), ctxK, { filename: 'cart.js (Auszug)' });
const MIA = { ok: true, coupon: { code: 'MIA10', type: 'percent', value: 10, off: 2.49, empfehlung: true }, couponError: null, empfehlung: { code: 'MIA10', alias: 'Mia', rabatt: 10, mitAktion: false } };
quoteAntwort.MIA10 = MIA;
quoteAntwort.ZEHN = { ok: true, coupon: { code: 'ZEHN', type: 'percent', value: 10, off: 2.49 }, couponError: null, empfehlung: null };
const tippe = (v) => { feld.value = v; ctxK.gutscheinEingabe(); };
const neu = () => { ctxK.__neu(); feld.value = ''; meldung.textContent = ''; meldung.innerHTML = ''; M.empfehlungVergessen(); };
// 1. getippt, mit einem Gutschein überschrieben → Empfehlung weg, kommt nicht als „Link“ zurück (Befund der Gegenprüfung)
neu();
tippe('mia10');
check(await ctxK.applyCoupon() === true && eintrag()?.code === 'MIA10' && eintrag().quelle === 'code' && feld.value === 'MIA10', 'Partner-Code getippt: eingelöst, gemerkt (Herkunft „code“), Feld in der Form des Servers', eintrag());
tippe('ZEHN');
check(ctxK.__zustand().coupon === null && ctxK.__zustand().partnerUeberschrieben === 'MIA10' && eintrag()?.code === 'MIA10', 'überschrieben: Gutschein verworfen, Partner-Code vorgemerkt (noch nicht entfernt)');
check(await ctxK.applyCoupon() === true && eintrag() === null && ctxK.__zustand().partnerUeberschrieben === null, 'anderen Gutschein eingelöst: getippte Empfehlung ist weg (keine Link-Provision für Mia)', eintrag());
tippe('');
await ctxK.gutscheinBeimOeffnen();
check(feld.value === '' && eintrag() === null, 'Feld geleert, Kasse neu geöffnet: MIA10 kommt nicht von selbst zurück');
// 2. über den Link gekommen (Rabatt-Code von selbst im Feld), mit einem Gutschein überschrieben → Zuordnung bleibt, Code nicht wieder einsetzen
neu();
M.empfehlungAusCode({ code: 'MIA10', alias: 'Mia', rabatt: 10, mitAktion: false, quelle: 'link' });
await ctxK.gutscheinBeimOeffnen();
check(feld.value === 'MIA10' && ctxK.__zustand().coupon?.partner && ctxK.__zustand().coupon.auto === true && eintrag()?.quelle === 'link', 'über den Link: Kasse setzt MIA10 von selbst ein', ctxK.__zustand().coupon);
tippe('ZEHN');
await ctxK.applyCoupon();
check(eintrag()?.code === 'MIA10' && eintrag().rabattWeg === true && M.empfehlungFuerKasse() === 'MIA10' && M.empfehlungRabattCode() === null, 'über den Link, durch ZEHN ersetzt: Zuordnung bleibt, Rabatt-Code nicht wieder einsetzen', eintrag());
tippe('');
await ctxK.gutscheinBeimOeffnen();
check(feld.value === '', '… auch nach dem Leeren und erneuten Öffnen nicht');
// 3. getippt und später von selbst wieder eingesetzt (neue Seite, leeres Feld): Herkunft bleibt „code“, „✕ entfernen“ nimmt die Empfehlung mit
neu();
M.empfehlungAusCode({ code: 'MIA10', alias: 'Mia', rabatt: 10, mitAktion: false, quelle: 'code' });
await ctxK.gutscheinBeimOeffnen();
check(feld.value === 'MIA10' && eintrag()?.quelle === 'code', 'getippter Code von selbst wieder eingesetzt: Herkunft bleibt „code“ (wird nicht zu „link“)', eintrag());
ctxK.gutscheinEntfernen();
check(eintrag() === null && feld.value === '', '„✕ entfernen“: getippte Empfehlung mit weg');
// 4. überschrieben mit einem ungültigen Code, dann geleert → entfernt; derselbe Code wieder getippt → nichts entfernt
neu();
tippe('MIA10'); await ctxK.applyCoupon();
tippe('FALSCH'); await ctxK.applyCoupon();
check(eintrag()?.code === 'MIA10' && /❌/.test(meldung.textContent), 'mit ungültigem Code überschrieben: Fehler am Feld, MIA10 bleibt vorgemerkt', meldung.textContent);
tippe('');
check(eintrag() === null, '… Feld geleert: MIA10 gilt als entfernt (getippt → Empfehlung weg)');
neu();
tippe('MIA10'); await ctxK.applyCoupon();
tippe('MIA1'); tippe('mia-10');
check(ctxK.__zustand().partnerUeberschrieben === null && eintrag()?.code === 'MIA10', 'Code verschrieben und wieder hergestellt: nichts entfernt');
await ctxK.applyCoupon();
check(eintrag()?.code === 'MIA10' && ctxK.__zustand().coupon?.partner, '… und wieder eingelöst');
// 5. von selbst eingesetzter Code gilt nicht mehr (geändert, beendet, gesperrt): Feld leer, Empfehlung vergessen, kurze Meldung
neu();
M.empfehlungAusCode({ code: 'PAUL15', alias: 'Paul', rabatt: 15, mitAktion: false, quelle: 'link' });
await ctxK.gutscheinBeimOeffnen();
check(feld.value === '' && eintrag() === null && meldung.textContent === 'ℹ️ Der Code „PAUL15“ gilt nicht mehr.', 'gemerkter Code gilt nicht mehr: Feld leer, Empfehlung weg, „Der Code „PAUL15“ gilt nicht mehr.“', meldung.textContent);
// keine Antwort (Netz): still heraus, bleibt gemerkt
neu();
M.empfehlungAusCode({ code: 'MIA10', alias: 'Mia', rabatt: 10, mitAktion: false, quelle: 'link' });
quoteAntwort.MIA10 = { ok: false, netz: true };
await ctxK.gutscheinBeimOeffnen();
check(feld.value === '' && eintrag()?.code === 'MIA10' && meldung.textContent === '', 'ohne Antwort: still heraus, Code bleibt gemerkt', meldung.textContent);
quoteAntwort.MIA10 = MIA;
neu();

// ---------------------------------------------------------------------------
// 3. Admin-Ansichten in einer VM
// ---------------------------------------------------------------------------
console.log('\n— admin/empfehlung.js (VM): Teilnehmer, Status, Drawer');
const ctx = {
  NAV: [['anfragen', '💬', 'Anfragen']], DATA: { settings: { mail: { enabled: true }, company: {} } }, USERS: [{ id: 'u-lea', name: 'Lea Lang', email: 'lea@example.test' }],
  ICH: { id: 'i1', rolle: 'inhaber' }, esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  money: (v) => (+v || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }), fmtDate: (iso) => (iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—'),
  fmtDT: (iso) => String(iso || ''), toast() {}, api: async () => ({ ok: false, error: 'aus' }), $: () => null, $$: () => [], document: { addEventListener() {} }, CSS: { escape: (s) => s }, console,
};
ctx.istInhaber = () => ctx.ICH.rolle === 'inhaber';
vm.createContext(ctx);
vm.runInContext(ae, ctx, { filename: 'admin/empfehlung.js' });
const E0 = { aktiv: true, prozent: 10, prozentGalerie: 15, linkFuerAlle: false };
const summen = { bestellungen: 0, vorgemerkt: 0, wartet: 0, verfuegbar: 0, ausgezahlt: 0 };
const T = [
  { userId: 'u-lea', name: 'Lea Lang', email: 'lea@example.test', emailVerified: true, code: 'LEA2026', codeEigen: true, codeAnzeige: 'LEA2026', alias: 'Lea', aktiv: true, gesperrt: false, prozent: null,
    beigetretenAt: heute, zustimmungAt: null, partner: { seit: heute, von: 'Paula', rabatt: 15, mitAktion: true, mailAt: null }, partnerBeendet: null, linkGueltig: true, link: `${BASE}/?ref=LEA2026`, summen },
  { userId: 'u-nora', name: 'Nora Nolte', email: 'nora@example.test', emailVerified: true, code: 'ZUXEYJV', codeEigen: false, codeAnzeige: 'ZUX-EYJV', alias: 'Nora', aktiv: true, gesperrt: false, prozent: null,
    beigetretenAt: heute, zustimmungAt: heute, partner: null, partnerBeendet: null, linkGueltig: false, link: null, summen },
  { userId: 'u-anna', name: 'Anna Alt', email: 'anna@example.test', emailVerified: true, code: '7DY6VTW', codeEigen: false, codeAnzeige: '7DY-6VTW', alias: 'Anna', aktiv: true, gesperrt: false, prozent: null,
    beigetretenAt: heute, zustimmungAt: heute, partner: { seit: heute, von: '', rabatt: 0, mitAktion: false, mailAt: null, bestand: true }, partnerBeendet: null, linkGueltig: true, link: `${BASE}/?ref=7DY6VTW`, summen },
];
let html = ctx.empfTeilnehmerHTML(T, E0);
const zeile = (h, name) => h.split('<tr').find((z) => z.includes(name)) || '';
check(/Rabatt <b>15\s%/.test(zeile(html, 'Lea Lang')) && /freigeschaltet/.test(zeile(html, 'Lea Lang')) && /Zustimmung offen/.test(zeile(html, 'Lea Lang')) && /Mail noch nicht verschickt/.test(zeile(html, 'Lea Lang'))
  && /Link kopieren/.test(zeile(html, 'Lea Lang')) && /Ändern …/.test(zeile(html, 'Lea Lang')) && /Freischaltung beenden/.test(zeile(html, 'Lea Lang')) && /Mail senden/.test(zeile(html, 'Lea Lang')),
'Inhaber: Partnerin mit Rabatt, Status-Badges, Kopieren, Ändern/Beenden/Mail', zeile(html, 'Lea Lang').slice(0, 600));
check(/nur Galerie/.test(zeile(html, 'Nora Nolte')) && /\(Kennung\)/.test(zeile(html, 'Nora Nolte')) && !/Link kopieren/.test(zeile(html, 'Nora Nolte')) && /Freischalten …/.test(zeile(html, 'Nora Nolte')), 'Teilnehmerin ohne Link: „nur Galerie“, Kennung, Freischalten');
check(/Link von vor dem 01\.12\.2026/.test(zeile(html, 'Anna Alt')) && /nur Zuordnung/.test(zeile(html, 'Anna Alt')), 'Bestand: „freigeschaltet (Link von vor dem 01.12.2026)“, Rabatt 0 = nur Zuordnung');
check(/Link für alle/.test(ctx.empfTeilnehmerHTML(T, { ...E0, linkFuerAlle: true }).split('<tr').find((z) => z.includes('Nora Nolte'))), 'mit „Link für alle“: Status „Link für alle“');
ctx.empfEndeFrage('u-anna');
check(true, 'Rückfrage Beenden (Zustand gesetzt)');
html = ctx.empfTeilnehmerHTML(T, E0);
check(/Sag der Person Bescheid \(\/mitmachen § 9\)/.test(html) && /<input type="checkbox" id="empf-ende-mail" checked> Mail an die Person senden/.test(html) && /\/mitmachen § 10/.test(html),
  'Rückfrage Beenden: „Sag der Person Bescheid (§ 9)“, Haken „Mail an die Person senden“ (Vorgabe an), beim Bestand § 10', html.match(/empf-frage[\s\S]{0,900}/)?.[0]);
ctx.DATA.settings.mail.enabled = false;
check(/id="empf-ende-mail" disabled> Mail an die Person senden <small class="muted">\(E-Mail-Versand ist aus – sag ihr selbst Bescheid\)/.test(ctx.empfTeilnehmerHTML(T, E0)), 'Versand aus: Haken gesperrt, Hinweis „selbst Bescheid sagen“');
ctx.DATA.settings.mail.enabled = true;
ctx.empfEndeFrage('');
// Karte „Person freischalten“: Stand aus der frischen Übersicht (EMPF) vor der Kundenliste (USERS) — nach dem Freischalten sofort richtig
vm.runInContext('EMPF_SUCHE = "le"; EMPF = { teilnehmer: [], einstellungen: {} };', ctx);
ctx.USERS[0].empfehlung = { aktiv: true, gesperrt: false, partner: false };
ctx.USERS[0].emailVerifiedAt = heute;
check(/nimmt teil/.test(ctx.empfTrefferHTML()) && /🤝 Freischalten …/.test(ctx.empfTrefferHTML()), 'Suche (vor dem Freischalten): „nimmt teil · Freischalten …“');
vm.runInContext('EMPF.teilnehmer = TT;', Object.assign(ctx, { TT: [T[0]] }));
check(/freigeschaltet/.test(ctx.empfTrefferHTML()) && /Ändern …/.test(ctx.empfTrefferHTML()) && !/Freischalten …/.test(ctx.empfTrefferHTML()), 'Suche nach dem Freischalten (EMPF frisch, USERS noch alt): „freigeschaltet · Ändern …“', ctx.empfTrefferHTML());
vm.runInContext('EMPF.teilnehmer = TT;', Object.assign(ctx, { TT: [{ ...T[0], gesperrt: true }] }));
check(/badge wr-nicht">gesperrt/.test(ctx.empfTrefferHTML()) && /freigeschaltet \(ruht\)/.test(ctx.empfTrefferHTML()) && /erst entsperren/.test(ctx.empfTrefferHTML()) && !/Ändern …/.test(ctx.empfTrefferHTML()),
  'gesperrte Partnerin in der Suche: „gesperrt · freigeschaltet (ruht) · erst entsperren“ (Sperre vor Freischaltung)', ctx.empfTrefferHTML());
vm.runInContext('EMPF = null; EMPF_SUCHE = "";', ctx);
delete ctx.USERS[0].empfehlung;
// Admin → Kunden (admin.js kundeEmpfHTML): Sperre vor „Partner“
const ctxKu = { esc: ctx.esc, istInhaber: () => true, empfPartnerOeffnen() {} };
vm.createContext(ctxKu);
vm.runInContext(fnQuelle(aj, 'kundeEmpfHTML'), ctxKu);
const kuGesperrt = ctxKu.kundeEmpfHTML({ id: 'u-g', verified: true, empf: { aktiv: true, gesperrt: true, partner: true } });
check(/🤝 gesperrt/.test(kuGesperrt) && !/🤝 Partner/.test(kuGesperrt) && !/data-empf-frei/.test(kuGesperrt) && /Link und Code gelten bis zum Entsperren nicht/.test(kuGesperrt),
  'Kunden: gesperrte Partnerin → „🤝 gesperrt“ (kein „Partner“, kein Knopf)', kuGesperrt);
check(/🤝 Partner/.test(ctxKu.kundeEmpfHTML({ id: 'u-p', verified: true, empf: { aktiv: true, gesperrt: false, partner: true } })), 'Kunden: freigeschaltet → „🤝 Partner“ mit „Ändern“');
ctx.ICH.rolle = 'admin';
html = ctx.empfTeilnehmerHTML(T, E0);
const verboten = html.match(/>Ändern …<|>Freischaltung beenden<|>✉️ Mail senden<|Freischalten …<|>Sperren</g) || [];
check(!verboten.length && /Satz Standard/.test(html) && /Link kopieren/.test(html), 'Rolle Admin: nur ansehen (Kopieren ja, Ändern/Beenden/Freischalten nein)', verboten);
check(/Freischalten kann nur der Inhaber/.test(ctx.empfFreischaltenHTML()), 'Rolle Admin: Karte „Person freischalten“ gesperrt');
ctx.ICH.rolle = 'inhaber';
const dr = ctx.empfDrawerHTML({ orderId: 'FS-1', completedAt: heute, coupon: { code: 'LEA2026', type: 'percent', value: 15, off: 3.36, empfehlung: true },
  empfehlung: { code: 'LEA2026', userId: 'u-lea', quelle: 'code' }, provisionen: [{ zeile: 0, userId: 'u-lea', art: 'link', prozent: 10, basis: 19.05, betrag: 1.91 }] });
check(/Über den Code <code>LEA2026<\/code> in der Kasse \(Rabatt 15\s%: −3,36\s€\) – Konto Lea Lang/.test(dr) && /Link\/Code · Lea Lang/.test(dr), 'Drawer: „Über den Code … in der Kasse (Rabatt …)“', dr);
const dr2 = ctx.empfDrawerHTML({ orderId: 'FS-2', empfehlung: { code: 'ZUXEYJV', userId: 'u-lea' }, provisionen: [] });
check(/Über Link oder Teilen-Link von Lea Lang · Code <code>ZUX-EYJV<\/code>/.test(dr2), 'Drawer: ältere Bestellung ohne quelle → „Über Link oder Teilen-Link“, Zufallscode lesbar', dr2);

// ---------------------------------------------------------------------------
// 4. Eigene Instanz: Felder, auf die sich die Oberfläche verlässt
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
function mailText(raw) {
  const t = allParts(parseMime(raw)).find((p) => /^text\/plain/.test(p.headers['content-type'] || ''));
  if (!t) return '';
  return /base64/i.test(t.headers['content-transfer-encoding'] || '') ? Buffer.from(t.body.replace(/\s+/g, ''), 'base64').toString('utf8') : qp(t.body);
}
function listen(srv, p = 0) { return new Promise((r, j) => { srv.once('error', j); srv.listen(p, '127.0.0.1', () => r(srv.address().port)); }); }
async function freePort() { const s = net.createServer(); const p = await listen(s); await new Promise((r) => s.close(r)); return p; }
async function fakeSmtp() {
  const got = [], socks = new Set();
  const srv = net.createServer((sock) => {
    socks.add(sock); sock.on('close', () => socks.delete(sock)); sock.on('error', () => {});
    let buf = '', inData = false, lines = [], rcpts = [];
    sock.on('data', (d) => {
      buf += d.toString('latin1');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') { inData = false; got.push({ rcpts, text: mailText(Buffer.from(lines.join('\r\n'), 'latin1').toString('utf8')) }); lines = []; rcpts = []; sock.write('250 ok\r\n'); } else lines.push(line.startsWith('..') ? line.slice(1) : line);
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
  const p = await listen(srv);
  return { port: p, got, close: () => new Promise((r) => { srv.close(() => r()); for (const s of socks) s.destroy(); }) };
}
const FIRMA = { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example',
  phone: '+49 30 1234567', kleinunternehmer: true, iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX', bank: 'Probebank' };
const VASE = { product: 'vase', preset: 'flasche', height: 150, width: 1, pattern: 'rippen', ribs: 48, depth: 0.9, twist: 0, flow: 'spirale', flowWaves: 3, text: '', textSize: 7,
  textPos: 0.55, textStyle: 'gepraegt', font: 'helvetiker', customPoints: null, saucer: false, colorFinish: 'matt', color: 'elfenbein' };
const ITEM = { product: 'vase', qty: 1, saucer: false, config: VASE, color: 'elfenbein', colorName: 'Elfenbein', code: null };
const SETTINGS = (smtpPort) => ({
  adminKey: ADMIN, wartung: { aktiv: false }, company: FIRMA, shop: { lieferzeit: '5–8 Werktage', liefergebiet: 'Deutschland' },
  colors: [{ id: 'elfenbein', name: 'Elfenbein', hex: '#efe9dc', finish: 'matt', active: true, aufpreis: 0 }, { id: 'salbei', name: 'Salbei', hex: '#a7b39a', finish: 'matt', active: true, aufpreis: 0.2 }],
  legal: { hoster: 'Probe-Hosting GmbH, Serverweg 1, 10115 Berlin', serverOrt: 'Berlin (Deutschland)', avVertrag: true, mailVersand: 'eigen' },
  pricing: { currency: 'EUR', vase: { single: 24.9, discounts: [{ qty: 2, off: 10 }] }, eierbecher: { single: 9.9, untersetzer: 4.9, discounts: [] }, shipping: { flat: 4.9, freeFrom: 60 },
    gravur: 3, muster: {}, farbschrift: 2, volumen: { prozent: 60, euro: 0 } },
  coupons: [{ code: 'ZEHN', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: true }, { code: 'FUENF', type: 'percent', value: 5, minOrder: 0, active: true, mitAktion: true }],
  paypal: { enabled: false, sandbox: true, clientId: '', secret: '' },
  empfehlung: { aktiv: true, prozent: 10, prozentGalerie: 15, halteTage: 30, mindestAuszahlung: 25 },
  mail: { enabled: true, host: '127.0.0.1', port: smtpPort, secure: 'none', user: 'shop', pass: 'pw', from: 'shop@formsam.example', fromName: 'formsam',
    replyTo: 'hallo@formsam.example', adminTo: 'admin@formsam.example', adminCopy: false, autoStatusMails: false, publicUrl: BASE },
});
let child = null, port = 0, smtp = null, logText = '';
async function start() {
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS, TRUST_PROXY: '1' } });
  child.stdout.on('data', (d) => { logText += d; });
  child.stderr.on('data', (d) => { logText += d; });
  for (let i = 0; i < 160; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/pricing`); if (r.ok) return; } catch { /* startet noch */ } await sleep(150); }
  throw new Error(`Shop startet nicht:\n${logText.slice(-1500)}`);
}
async function stop() { if (child) { const c = child; child = null; c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); } }
let ipNr = 1;
async function req(method, p, body, headers = {}) {
  const h = { 'x-forwarded-for': `198.51.100.${(ipNr++ % 250) + 1}`, ...headers }; let data;
  if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, text, json };
}
const admin = (method, p, body) => req(method, p, body, { 'x-admin-key': ADMIN });
const als = (k) => (method, p, body) => req(method, p, body, { 'x-auth': k.token });
const warte = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(80); } return false; };
async function konto(name, email, { mitmachen = '' } = {}) {
  const r = await req('POST', '/api/auth/register', { name, email, password: 'geheim-pruef-123' });
  if (!r.json?.ok) throw new Error(`Registrierung ${email}: ${r.status} ${r.text}`);
  const k = { token: r.json.token, email, name };
  let link = '';
  await warte(() => { link = smtp.got.filter((m) => m.rcpts.includes(email)).map((m) => m.text.match(/verify=([A-Za-z0-9_-]+)/)?.[1]).find(Boolean) || ''; return !!link; });
  const v = await req('POST', '/api/auth/verify', { token: link }, { 'x-auth': k.token });
  if (!v.json?.ok) throw new Error(`Bestätigung ${email}: ${v.text}`);
  k.id = (await admin('GET', '/api/admin/users')).json.users.find((u) => u.email === email)?.id;
  if (mitmachen) await als(k)('POST', '/api/auth/empfehlung/start', { alias: mitmachen, bedingungen: true });
  return k;
}
const MAIL_OK = ['gesendet', 'eingereiht', 'wartet', 'queued'];

async function instanz() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  smtp = await fakeSmtp();
  port = await freePort();
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify(SETTINGS(smtp.port), null, 2));
  await start();

  console.log('\n— Instanz: Startseite und Preise');
  let r = await req('GET', '/');
  check(r.text.includes('<h3>Entwurf einreichen</h3>') && r.text.includes('id="geld-fuss-satz"'), 'ausgeliefert: Entwürfe-Fassung');
  check((await req('GET', '/api/pricing')).json?.empfehlungSaetze?.linkFuerAlle === false, '/api/pricing: linkFuerAlle false (geldAbschnitt bleibt bei der Entwürfe-Fassung)');
  r = await req('GET', '/admin');
  check(r.status === 200 && r.text.includes('id="dlg-partner"'), '/admin enthält den Dialog #dlg-partner');
  // Prozent-Rabatt kaufmännisch auf den Cent (computeTotals prozentAbzug): 25,10 € × 5 % = 1,255 € → 1,26 € (früher 1,25 € durch den Gleitkomma-Rest)
  const SALBEI = { ...ITEM, config: { ...VASE, color: 'salbei' }, color: 'salbei', colorName: 'Salbei' };
  r = await req('POST', '/api/quote', { items: [SALBEI], couponCode: 'FUENF' });
  check(r.json?.subtotal === 25.1 && r.json.coupon?.off === 1.26 && r.json.total === 28.74, '5-%-Gutschein auf 25,10 €: −1,26 € (kaufmännisch gerundet, nicht 1,25 €), Gesamt 28,74 €', { subtotal: r.json?.subtotal, coupon: r.json?.coupon, total: r.json?.total });

  console.log('\n— Instanz: Konten, Kundenliste, Konto ohne Link');
  const mia = await konto('Mia Muster', 'mia@kunden.example');
  const nora = await konto('Nora Nolte', 'nora@kunden.example', { mitmachen: 'Nora' });
  const bernd = await konto('Bernd Becker', 'bernd@kunden.example');
  const kurz = (await admin('GET', '/api/admin/users')).json.users;
  check(kurz.find((u) => u.id === mia.id)?.empfehlung === null && !!kurz.find((u) => u.id === mia.id)?.emailVerifiedAt
    && kurz.find((u) => u.id === nora.id)?.empfehlung?.aktiv === true && kurz.find((u) => u.id === nora.id)?.empfehlung?.partner === false,
  'Kundenliste: emailVerifiedAt und empfehlung { aktiv, partner } für Knopf bzw. Badge');
  let k = (await als(nora)('GET', '/api/auth/empfehlung')).json;
  check(k.teilnahme?.aktiv === true && k.teilnahme.linkOk === false && k.teilnahme.code === null && k.teilnahme.link === null && !!k.teilnahme.kennung && k.teilnahme.zustimmung?.offen === false
    && k.teilnahme.satzGalerie === 15 && k.programm.linkFuerAlle === false, 'Konto ohne Freischaltung: kein Link/Code, Kennung, Galerie-Satz, zugestimmt', k.teilnahme);

  console.log('\n— Instanz: Freischalten (Dialog-Antwort), Prüfroute, Kasse');
  r = await admin('POST', '/api/admin/empfehlung/freischalten', { userId: mia.id, code: 'mia-10', alias: 'Mia', prozent: '', rabatt: 10, mitAktion: false, mail: true });
  check(r.status === 200 && r.json.partner?.code === 'MIA10' && r.json.partner.codeAnzeige === 'MIA10' && r.json.partner.link === `${BASE}/?ref=MIA10` && MAIL_OK.includes(r.json.mail?.status) && Array.isArray(r.json.teilnehmer),
    'freischalten: partner { code, codeAnzeige, link }, Mailstatus, Übersicht', r.json);
  check(await warte(() => smtp.got.some((m) => m.rcpts.includes(mia.email) && /MIA10/.test(m.text))), 'Mail mit dem Code an Mia');
  const tMia = r.json.teilnehmer.find((t) => t.userId === mia.id);
  check(tMia?.partner?.rabatt === 10 && tMia.partner.mitAktion === false && tMia.zustimmungAt === null && tMia.linkGueltig === true && tMia.link && tMia.codeAnzeige === 'MIA10' && tMia.codeEigen === true,
    'Übersicht: partner, Zustimmung offen, Link gültig, codeAnzeige', tMia);
  r = await req('GET', '/api/empfehlung/mia-10');
  check(r.json?.gueltig === true && r.json.code === 'MIA10' && r.json.alias === '' && r.json.rabatt === 10 && r.json.mitAktion === false && !('userId' in r.json),
    'Prüfroute: code, rabatt, mitAktion (für den gemerkten Eintrag) — Anzeigename erst nach der Zustimmung (Shop zeigt dann „Empfohlen über den Code …“)', r.json);
  r = await req('POST', '/api/quote', { items: [ITEM], couponCode: 'mia-10' });
  check(r.json?.coupon?.code === 'MIA10' && r.json.coupon.empfehlung === true && r.json.coupon.value === 10 && r.json.empfehlung?.alias === '' && !('userId' in (r.json.empfehlung || {})),
    'quote: Code in Normalform (Feld wird darauf gesetzt), coupon.empfehlung, empfehlung ohne userId und (vor der Zustimmung) ohne Anzeigename', r.json?.coupon);
  r = await req('POST', '/api/quote', { items: [ITEM], couponCode: 'MIA10' }, { 'x-auth': mia.token });
  check(r.json?.coupon === null && /eigener Empfehlungscode/.test(r.json?.couponError || '') && !r.json.empfehlung, 'quote mit Konto: eigener Code → Meldung „eigener Empfehlungscode“ (cart.js erkennt sie daran)', r.json?.couponError);

  console.log('\n— Instanz: Rabatt 0 (nur Zuordnung), Herkunft am Checkout');
  r = await admin('POST', '/api/admin/empfehlung/freischalten', { userId: nora.id, code: 'NORA7', rabatt: 0, mail: false });
  check(r.status === 200 && r.json.mail === null, 'Nora freigeschaltet (Rabatt 0, ohne Mail)');
  r = await req('POST', '/api/quote', { items: [ITEM], couponCode: 'nora7' });
  check(r.json?.coupon === null && r.json.couponError === null && r.json.empfehlung?.code === 'NORA7' && r.json.empfehlung.rabatt === 0, 'quote Rabatt 0: kein Gutschein, kein Fehler, nur empfehlung (Kasse: „übernommen“)', r.json);
  const q = (await req('POST', '/api/quote', { items: [ITEM], couponCode: 'MIA10' })).json;
  const kasse = (extra) => ({ customer: { name: 'Bernd Becker', email: bernd.email, street: 'Teststraße 1', zip: '12345', city: 'Teststadt', note: '' }, items: [ITEM], payment: 'vorkasse', beschaffenheit: true,
    mitSchluessel: true, kasseStand: 3, expectedLieferzeit: '5–8 Werktage', ...extra });
  r = await req('POST', '/api/checkout', kasse({ couponCode: 'MIA10', expectedTotal: q.total, empfehlung: 'NORA7' }), { 'x-auth': bernd.token });
  check(r.json?.ok === true, 'Checkout mit Partner-Code', r.json);
  const idCode = r.json?.orderId;
  const q0 = (await req('POST', '/api/quote', { items: [ITEM] })).json;
  r = await req('POST', '/api/checkout', kasse({ couponCode: null, expectedTotal: q0.total, empfehlung: 'NORA7', empfehlungQuelle: 'code' }));
  check(r.json?.ok === true, 'Checkout mit getipptem Rabatt-0-Code (empfehlungQuelle)', r.json);
  const idNull = r.json?.orderId;
  const ue = (await admin('GET', '/api/admin/empfehlung')).json;
  check(ue.bestellungen?.[idCode]?.empfehlung?.quelle === 'code' && ue.bestellungen[idCode].empfehlung.code === 'MIA10' && ue.bestellungen[idCode].rabatt?.prozent === 10 && ue.bestellungen[idCode].rabatt.code === 'MIA10',
    'Übersicht: Herkunft „code“ und Rabatt für den Drawer (Partner-Code geht vor dem gemerkten Link)', ue.bestellungen?.[idCode]);
  check(ue.bestellungen?.[idNull]?.empfehlung?.quelle === 'code' && !ue.bestellungen[idNull].rabatt, 'Rabatt 0 getippt: Herkunft „code“, ohne Rabatt', ue.bestellungen?.[idNull]);

  console.log('\n— Instanz: Konto der Partnerin, Zustimmung');
  k = (await als(mia)('GET', '/api/auth/empfehlung')).json;
  check(k.teilnahme?.linkOk === true && k.teilnahme.codeAnzeige === 'MIA10' && k.teilnahme.link === `${BASE}/?ref=MIA10` && k.teilnahme.partner?.rabatt === 10 && k.teilnahme.partner.mitAktion === false
    && k.teilnahme.zustimmung?.offen === true && k.auszahlung?.zustimmungFehlt === true && k.auszahlung.moeglich === false, 'Konto: Link, Code, Rabatt, Zustimmung offen, Auszahlung gesperrt', k.teilnahme);
  r = await als(mia)('POST', '/api/auth/empfehlung/auszahlung', { art: 'guthaben' });
  check(r.status === 409 && r.json?.code === 'zustimmung', 'Auszahlung ohne Zustimmung → 409 zustimmung (Konto lädt neu)');
  r = await als(mia)('POST', '/api/auth/empfehlung/zustimmen', { bedingungen: true });
  check(r.json?.teilnahme?.zustimmung?.offen === false && r.json.auszahlung?.zustimmungFehlt === false, 'zustimmen → Kasten weg');
  check((await req('GET', '/api/empfehlung/MIA10')).json?.alias === 'Mia', 'nach der Zustimmung: Prüfroute nennt den Anzeigenamen');

  console.log('\n— Instanz: Ändern, Beenden, „Link für alle“');
  r = await admin('POST', '/api/admin/empfehlung/teilnehmer', { userId: mia.id, code: 'mia-12', rabatt: 12.5, mitAktion: true, mail: true, prozent: null });
  check(r.status === 200 && r.json.partner?.code === 'MIA12' && MAIL_OK.includes(r.json.mail?.status), 'Ändern mit neuem Code: partner (für die Ergebnis-Ansicht) und Mailstatus', r.json?.partner);
  let mAend = null;
  await warte(() => { mAend = smtp.got.find((m) => m.rcpts.includes(mia.email) && /MIA12/.test(m.text)); return !!mAend; });
  check(/Dein bisheriger Code „MIA10“ und Links damit gelten nicht mehr – bitte ersetze sie überall, wo du sie geteilt hast\./.test(mAend?.text || ''), 'Mail beim Code-Wechsel: der bisherige Code gilt nicht mehr', mAend?.text?.slice(0, 700));
  r = await admin('POST', '/api/admin/empfehlung/freischaltung-ende', { userId: nora.id, mail: true });
  const tN = r.json?.teilnehmer?.find((t) => t.userId === nora.id);
  check(r.status === 200 && tN?.partner === null && !!tN.partnerBeendet?.at && tN.link === null && tN.linkGueltig === false && MAIL_OK.includes(r.json.mail?.status) && !r.json.hinweis,
    'Beenden mit Mail: Freischaltung weg, partnerBeendet, kein Link (Tabelle zeigt die Kennung), Mail unterwegs, kein Hinweis', { tN, mail: r.json?.mail, hinweis: r.json?.hinweis });
  let mEnde = null;
  await warte(() => { mEnde = smtp.got.find((m) => m.rcpts.includes(nora.email) && /gilt nicht mehr|gelten ab sofort nicht mehr/.test(m.text)); return !!mEnde; });
  check(/dein Code „NORA7“ gelten ab sofort nicht mehr/.test(mEnde?.text || '') && /Provisionen, die du schon verdient hast, bleiben dir erhalten/.test(mEnde?.text || '') && /\/mitmachen/.test(mEnde?.text || '')
    && !/neuen Link ohne Rabatt/.test(mEnde?.text || ''), 'Mail „Dein Empfehlungslink gilt nicht mehr“: Code, verdiente Provisionen bleiben, /mitmachen', mEnde?.text?.slice(0, 900));
  r = await admin('POST', '/api/admin/empfehlung/freischaltung-ende', { userId: mia.id, mail: false });
  check(r.status === 200 && r.json.mail === null && /Sag der Person bitte selbst Bescheid, dass ihr Link und Code MIA12 nicht mehr gelten \(\/mitmachen § 9\)/.test(r.json.hinweis || ''), 'Beenden ohne Mail: Hinweis „selbst Bescheid sagen“ (§ 9)', r.json?.hinweis);
  check((await admin('POST', '/api/admin/empfehlung/freischaltung-ende', { userId: mia.id, mail: 'ja' })).status === 409, 'zweites Beenden → 409 (nicht freigeschaltet)');
  check((await req('GET', '/api/empfehlung/NORA7')).json?.gueltig === false, 'beendeter Code gilt nicht mehr');
  const est = (await admin('GET', '/api/admin/empfehlung')).json.einstellungen;
  r = await admin('POST', '/api/admin/empfehlung/einstellungen', { einstellungen: { ...est, linkFuerAlle: true } });
  check(r.json?.einstellungen?.linkFuerAlle === true && (await req('GET', '/api/pricing')).json?.empfehlungSaetze?.linkFuerAlle === true, '„Link für alle“ an: /api/pricing für die Link-Fassung der Startseite');
  k = (await als(nora)('GET', '/api/auth/empfehlung')).json;
  check(k.teilnahme?.linkOk === true && k.teilnahme.partner === null && !!k.teilnahme.link, 'Konto mit „Link für alle“: Link ohne Freischaltung (ohne Rabatt)');
  r = await admin('POST', '/api/admin/empfehlung/einstellungen', { einstellungen: { ...est, linkFuerAlle: false } });
  check(/§ 10/.test(r.json?.hinweis || ''), '„Link für alle“ aus: Hinweis (§ 10) für den Toast', r.json?.hinweis);
}

try { await instanz(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
finally { await stop(); await smtp?.close(); rmSync(DIR, { recursive: true, force: true }); }
console.log(`\n${fail ? '❌' : '✓'} ${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
