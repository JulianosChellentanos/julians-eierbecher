#!/usr/bin/env node
// formsam — Prüfung Desktop-Startseite, Team vertrauen: Aktionsleiste/-block, Kundenstimmen (Einwilligung, Pflichthinweis § 5b Abs. 3 UWG,
// Anzahl/Schnitt über alle), Siegel/Presse (nur bestätigt, Logo-Kategorie), „Zuhause“, Kontakt, Fuß, Datenschutzerklärung.
//   node tools/test-startseite-vertrauen.mjs   → Exit 0/1
// Teil 1 ohne Server (lib/startseite.js, Anzeige-Helfer aus public/js/ss-vertrauen.js, Dateien), Teil 2 mit eigener Shop-Instanz
// (DATA_DIR/ORDERS_DIR unter tmp-tests/test-startseite-vertrauen/, freier Port, Mail aus). Alle Namen und Firmendaten sind erfunden.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-startseite-vertrauen');
const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
const ADMIN = 'test-vertrauen-admin';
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
const V = await import(pathToFileURL(path.join(ROOT, 'public/js/ss-vertrauen.js')).href);

// ---------------------------------------------------------------------------
console.log('\n— Regeln (lib/startseite.js)');
{
  const st = (o = {}) => ({ id: 'abc123', name: 'Probe', text: 'Probetext, gut verpackt.', sterne: 5, datum: '2026-11-01', quelle: 'mail', ...o });
  const b = S.bewertungenAus({ hinweis: 'Wir prüfen nicht, ob die Stimmen von Käufer:innen stammen.', liste: [
    st({ einwilligung: true }), st({ id: 'abc124', sterne: 2, einwilligung: false }), st({ id: 'abc125', sterne: 5, einwilligung: true, zeigen: false }),
  ] }, { heute: '2026-11-30' });
  check(b.liste[0].einwilligung === true && b.liste[1].einwilligung === false && S.bewertungenAus({ hinweis: 'x', liste: [st()] }).liste[0].einwilligung === false,
    'Einwilligung wird gespeichert, fehlt sie → nein');
  const pub = S.bewertungenOeffentlich(b);
  check(pub.anzahl === 3 && pub.schnitt === 4 && pub.liste.length === 1 && pub.liste[0].id === 'abc123',
    'öffentlich: Anzahl/Schnitt über ALLE (auch ohne Einwilligung/ohne „zeigen“), Zitat nur mit Einwilligung UND „zeigen“', pub);
  check(!('einwilligung' in pub.liste[0]) && !('bestellNr' in pub.liste[0]) && !('zeigen' in pub.liste[0]), 'öffentlich: keine internen Felder (Einwilligung, Bestellnummer, zeigen)');
  check(wirft(() => S.bewertungenAus({ hinweis: 'x', liste: [st({ einwilligung: 'ja' })] }), /Einwilligung ja oder nein/), 'Einwilligung kein Boolean → 400');
  const sg = S.siegelAus([{ id: 'sie001', name: 'Probe-Siegel', url: 'https://example.org/n', bild: '/img/gallery/logo-x-probe.png', bestaetigt: true },
    { id: 'sie002', name: 'Unbestätigt', url: 'https://example.org/u' }]);
  check(sg[0].bestaetigt === true && sg[1].bestaetigt === false && wirft(() => S.presseAus([{ id: 'pre001', name: 'Probe', bestaetigt: 1 }]), /bestätigt ja oder nein/),
    'Siegel/Presse: „bestätigt“ gespeichert (fehlt → nein), kein Boolean → 400');
  const ns = S.nachweiseOeffentlich(sg, { bildGibts: () => false });
  check(ns.length === 1 && ns[0].name === 'Probe-Siegel' && !('bild' in ns[0]) && !('bestaetigt' in ns[0]) && S.nachweiseOeffentlich(sg)[0].bild === '/img/gallery/logo-x-probe.png',
    'öffentlich nur bestätigte Einträge; fehlende Bilddatei fällt weg (die Seite zeigt den Namen)', ns);
  check(S.startseiteVorgabe().zuhause.kundenfotos === false && S.zuhauseAus({ kundenfotos: true }).kundenfotos === true && wirft(() => S.zuhauseAus({ kundenfotos: 'ja' }), /^Zuhause:/)
    && wirft(() => S.zuhauseAus(null), /^Zuhause:/) && S.startseiteLaden({}).zuhause.kundenfotos === false && S.zuhauseOeffentlich(undefined).kundenfotos === false,
  '„Zuhause“: Vorgabe eigene Fotos, Kundenfotos nur ausdrücklich, falsches Format → 400 mit Präfix „Zuhause“');
  check(S.startseiteAus({ zuhause: { kundenfotos: true } }, S.startseiteVorgabe()).zuhause.kundenfotos === true, 'Patch mit Teil „zuhause“ wird angenommen');
  // Julian: „Zuhause bei formsam – aktuell nicht aussagekräftig“ → Abschnitt aus, im Admin einschaltbar; alte Daten ohne das Feld bleiben aus
  check(S.startseiteVorgabe().zuhause.zeigen === false && S.zuhauseAus({ kundenfotos: true }).zeigen === false && S.zuhauseAus({ zeigen: true }).zeigen === true
    && S.startseiteLaden({ zuhause: { kundenfotos: true } }).zuhause.zeigen === false && S.startseiteLaden({ zuhause: { zeigen: true, kundenfotos: false } }).zuhause.zeigen === true
    && wirft(() => S.zuhauseAus({ zeigen: 'ja' }), /^Zuhause: Abschnitt zeigen ja oder nein/) && S.zuhauseOeffentlich({ kundenfotos: true }).zeigen === false
    && S.zuhauseOeffentlich({ zeigen: true }).zeigen === true && S.startseiteLaden({ zuhause: { zeigen: 'x' } }).zuhause.zeigen === false,
  '„Zuhause“ zeigen: Vorgabe aus, gespeicherte Daten ohne Feld aus, nur true schaltet ein, falsches Format → 400 (beim Start: Vorgabe)');
  const an = S.startseiteAus({ zuhause: { zeigen: true } }, S.startseiteVorgabe());
  check(S.startseiteAus({ zuhause: { kundenfotos: true } }, an).zuhause.zeigen === true && S.startseiteAus({ zuhause: { zeigen: false } }, an).zuhause.zeigen === false
    && S.startseiteAus({ zuhause: { kundenfotos: true } }, S.startseiteVorgabe()).zuhause.zeigen === false,
  'Patch ohne zeigen (Admin-Tab von vor dem Schalter): gespeicherter Stand bleibt; zeigen: false schaltet aus');
}

// ---------------------------------------------------------------------------
console.log('\n— Anzeige-Helfer (public/js/ss-vertrauen.js)');
{
  check(V.schnittText(4.8) === '4,8' && V.schnittText(5) === '5,0', 'Schnitt deutsch mit einer Nachkommastelle');
  const s = V.sterneHTML(4.8, '4,8 von 5 Sternen');
  check(/role="img" aria-label="4,8 von 5 Sternen"/.test(s) && /width:96%/.test(s) && (s.match(/<path /g) || []).length === 10, 'Sterne: Grafik mit Textalternative, gefüllt genau bis 96 % (4,8 von 5)', s.slice(0, 200));
  check(V.sterneHTML(9, 'x').includes('width:100%') && V.sterneHTML(-1, 'x').includes('width:0%') && /&quot;/.test(V.sterneHTML(3, '"')), 'Sterne: Wert begrenzt, Beschriftung maskiert');
  check(V.datumText('2026-11-12') === '12. November 2026' && V.datumText('kaputt') === '' && /^Montag, 30\. November um 23:59 Uhr$/.test(V.endeText('2026-11-30T22:59:00Z')),
    'Datum („12. November 2026“) und Aktionsende in deutscher Zeit', V.endeText('2026-11-30T22:59:00Z'));
  const c = { code: 'PROBE10', art: 'prozent', wert: 10, mindestwert: 40, gueltigBis: '2026-12-31', mitAktion: false };
  const bed = V.codeBedingungen(c);
  check(V.codeWert(c) === '10 %' && /Mindestbestellwert 40,00\s€/.test(bed) && /Nicht mit Aktionspreisen kombinierbar/.test(bed) && /Code in der Kasse eingeben/.test(bed) && /nicht für den Versand/.test(bed),
    'Gutschein: Wert und Bedingungen wie beim Einlösen (Mindestbestellwert, nicht mit Aktionen, Warenwert ohne Versand)', bed);
  const bed2 = V.codeBedingungen({ ...c, art: 'euro', wert: 5, mindestwert: 0, mitAktion: true });
  check(!/Mindestbestellwert|kombinierbar/.test(bed2) && /höchstens bis zu dessen Höhe/.test(bed2) && /5,00\s€/.test(V.codeWert({ art: 'euro', wert: 5 })), 'Euro-Gutschein ohne Mindestwert, kombinierbar: nur, was stimmt', bed2);
  const ab = V.aktionBedingungen({ id: 'a', name: 'Probe-Aktion', prozent: 15, produkte: 'vase', muster: ['rippen'], mengenrabatt: false, hinweis: 'Nur solange die Aktion läuft.' });
  check(/^Der Rabatt ist im angezeigten Preis schon abgezogen, ein Code ist nicht nötig\./.test(ab) && !/30 Tage/.test(ab) && /Nur solange/.test(ab) && !/Mengenrabatt/.test(ab),
    'Aktion: im Preis abgezogen, Hinweis des Inhabers; ohne belegte Prozentzahl kein Bezugspreis-Satz (§ 11 PAngV), ohne Staffel kein Mengenrabatt-Satz', ab);
  check(V.aktionAngebot({ id: 'a', name: 'X', prozent: 15, produkte: 'alle', muster: [] }) === 'Aktionspreise auf alles', 'Aktion ohne belegte Prozentzahl: „Aktionspreise …“ statt „−15 %“');
}

// ---------------------------------------------------------------------------
console.log('\n— Dateien (index.html, CSS, Modul, Admin, Datenschutz)');
{
  const html = lies('public/index.html'), css = lies('public/css/startseite-vertrauen.css'), js = lies('public/js/ss-vertrauen.js');
  const adm = lies('public/js/admin/startseite-vertrauen.js'), admBasis = lies('public/js/admin/startseite.js');
  const kontakt = html.slice(html.indexOf('<section class="ss-abschnitt ss-greige-band ss-kontakt'), html.indexOf('</section>', html.indexOf('id="ss-kontakt"')));
  check(/data-kontakt-mail/.test(kontakt) && /data-anfrage="angebot"/.test(kontakt) && /Individuelles Angebot anfragen/.test(kontakt) && /data-lieferzeit="dativ"/.test(kontakt)
    && /id="ss-t-telefon" hidden/.test(kontakt) && /id="ss-t-erreichbar" hidden/.test(kontakt) && /href="\/datenschutz#anfrage"/.test(kontakt),
  'Kontakt: E-Mail aus den Einstellungen, Telefon/Erreichbarkeit erst mit Daten, Anfrageformular, Lieferzeit aus den Einstellungen');
  check(!/Newsletter|Öffnungszeit|Anmelden|E-Mail-Adresse eingeben|type="email"/i.test(kontakt) && (kontakt.match(/<li>/g) || []).length === 3, 'Kontakt: kein Newsletter, keine Öffnungszeiten, drei Vorteile');
  check(/<h2 class="ss-t-marke" id="ss-kontakt-titel">formsam<span class="ss-unsichtbar"> – Kontakt<\/span><\/h2>/.test(html) && /<h3 class="ss-t-kontakt-titel">/.test(kontakt), 'Kontakt: Überschriften h2 (formsam – Kontakt) und h3');
  check(/id="ss-t-fuss-bewertungen" hidden/.test(html) && /id="ss-t-fuss-siegel" hidden/.test(html) && /id="ss-t-fuss-bewertung" hidden/.test(html), 'Fuß: Kundenstimmen, Siegel/Presse und Bewertungszeile erst mit Daten');
  for (const id of ['ss-bewertungen', 'ss-siegel', 'ss-aktion', 'ss-zuhause']) check(new RegExp(`id="${id}"[^>]*hidden>`).test(html), `#${id} ist ohne Daten ausgeblendet (hidden im HTML)`);
  check(/id="ss-hero-bewertung" hidden/.test(html), 'Hero-Bewertung ohne Daten ausgeblendet');
  // sichtbare Texte im Modul: keine Platzhalter, keine Ausrufezeichen, keine Superlative/Umwelt-Schlagworte, keine erfundenen Zahlen
  const strings = [...js.replace(/^\s*\/\/.*$/gm, '').matchAll(/(['`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2]).join(' | ');
  const sichtbar = strings.replace(/<[^>]+>/g, ' ');
  check(!/\[[A-Za-zÄÖÜäöü][^\]]*\]/.test(sichtbar.replace(/\[data-[^\]]+\]|\[hidden\]|\[\w+="[^"]*"\]/g, '')), 'Modul: keine Platzhalter in eckigen Klammern');
  check(!/!(?!=)/.test(sichtbar.replace(/!==?|!\w|!\(|!\$|!\[|!\.|!\s*\w/g, '')) && !/\b(beste[nrs]?|einzigartig\w*|nachhaltig\w*|umweltfreundlich\w*|klimaneutral\w*|OVJU|Newsletter|Apple Pay|Klarna|Öffnungszeit\w*)\b/i.test(sichtbar),
    'Modul: Tonalität (keine Ausrufezeichen, Superlative, Umwelt-Schlagworte, kein Newsletter, keine fremden Zahlarten)');
  check(!/\b(zufriedene|Bestseller|Kundenfavorit|Bestbewertet)\b/.test(sichtbar) && !/Kundenfoto\b/.test(sichtbar), 'keine ungeprüften Behauptungen („zufriedene“, „Bestseller“, „Kundenfoto“)');
  // „von Kund:innen“ nur, wenn alle Stimmen über eine Bestellung geprüft sind (UWG Anhang zu § 3 Abs. 3 Nr. 23b), sonst neutral
  check(V.bewertungenTitel({ geprueft: true }) === 'Das sagen Kund:innen.' && V.bewertungenTitel({ geprueft: false }) === 'Stimmen zu formsam.' && V.bewertungenTitel({}) === 'Stimmen zu formsam.'
    && /\$\{esc\(bewertungenTitel\(b\)\)\}/.test(js) && !/unsere Kund/.test(js), 'Überschrift der Bewertungen: „Kund:innen“ nur mit geprüften Stimmen, sonst „Stimmen zu formsam.“');
  check(/<span><span class="nm">formsam<\/span> auf Instagram<\/span>/.test(js) && !/\b(Unsere|unsere)\b/.test(sichtbar), '„formsam auf Instagram“ klein, keine „unsere“-Texte (Sprecherrolle „ich“)');
  check(/aktionProzentGueltig\(a\)/.test(js) && /class="aktion-countdown" data-aktion-id=/.test(js) && /onAktionEnde\(/.test(js), 'Aktion: Prozent nur mit gültigem Bezugspreis, Countdown über aktion.js, neu zeichnen bei Ablauf');
  check(/b\.hinweis && Number\(b\.anzahl\) > 0/.test(js) && /Hinweis zu den Bewertungen:/.test(js) && /ss-t-hero-bewertung" href="#ss-bewertungen"/.test(js), 'Bewertungen nur mit Pflichthinweis; Hinweis sichtbar; Hero-Sterne führen zum Hinweis');
  check(/target="_blank" rel="noopener"/.test(js) && /sichereUrl\(e\.url\)/.test(js) && /sichereUrl\(\(daten\?\.social/.test(js), 'fremde Links nur https (sichereUrl), neues Fenster mit noopener');
  check(/body\.ss\.has-aktion \.ss-leiste \{ display: flex; \}/.test(css) && /body\.ss #aktion-bar \{ display: none !important; \}/.test(css), 'Desktop: eine Aktionsleiste (#ss-leiste), Handy-Leiste #aktion-bar ab 701 px aus');
  check(/grid-template-columns: 2fr 1fr 1fr; grid-template-rows: repeat\(2, 252px\)/.test(css) && /min-height: 44px/.test(css), '„Zuhause“ 2fr 1fr 1fr, zwei Zeilen à 252 px; Ziele ≥ 44 px');
  check(!/--ss-(?!t-|wisch-breite)[a-z-]+\s*:/.test(css) && !/\.ss-(?!t-|leiste|btn|h2|eyebrow|link|text|klein|kopfzeile|unsichtbar|fuss|hero|aktion|bewertungen|siegel|zuhause|kontakt|raster|greige|wischreihe)/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')),
    'CSS: eigene Klassen nur mit Präfix ss-t-, keine neuen gemeinsamen Variablen (Wischreihe und --ss-wisch-breite sind Bausteine des Gerüsts)');
  check(/if \(daten\?\.zuhause\?\.zeigen !== true\) \{ sec\.hidden = true; box\.innerHTML = ''; return; \}/.test(js) && js.indexOf('zuhause?.zeigen !== true') < js.indexOf("fetch('/api/gallery'")
    && /id="st-v-zuhause-zeigen"> Abschnitt auf der Startseite zeigen<\/label>/.test(adm) && /zuhause: \{ zeigen: !!stV\.zuhauseZeigen, kundenfotos: !!stV\.kundenfotos \}/.test(adm)
    && /zuhauseZeigen: st\.zuhause\?\.zeigen === true/.test(adm) && /\$\('#st-v-zuhause-zeigen'\)\.checked = !!stV\.zuhauseZeigen;/.test(adm)
    && !/href="#ss-zuhause"/.test(html) && !/ss-zuhause/.test(lies('public/js/ss-suche.js')),
    '„Zuhause“ nur mit Häkchen „Abschnitt auf der Startseite zeigen“ (vor dem Laden der Fotos), Admin-Häkchen speichert zeigen; kein Link/Suchtreffer dorthin');
  check(/startseiteTeil\(\{\s*schluessel: \['bewertungen', 'siegel', 'presse', 'aktion', 'zuhause'\]/.test(adm) && /Einwilligung zur Veröffentlichung liegt vor/.test(adm) && /bestätigt:/.test(adm)
    && /cat=logo/.test(adm) && /\|Zuhause\)\\b/.test(admBasis), 'Admin: Kundenstimmen mit Einwilligung, Siegel/Presse mit Bestätigung und Logo-Upload, Code, Zuhause; Fehler springen in den Bereich');
  check(/Anzahl und Durchschnitt zählen alle Einträge/.test(adm) && /§ 5b Abs\. 3 UWG/.test(adm), 'Admin: Hinweis „alle Einträge zählen“ und Pflichthinweis erklärt');
}

// ---------------------------------------------------------------------------
console.log('\n— Handy (bis 700 px): Aktionsleiste in Kurzform, Bewertungen, Siegel, Aktion, Zuhause, Kontakt, Fuß (Team b)');
{
  const css = lies('public/css/startseite-vertrauen.css'), js = lies('public/js/ss-vertrauen.js'), adm = lies('public/js/admin/admin.js');
  const i = css.lastIndexOf('/*', css.indexOf('Handy (bis 700 px) — Team b'));
  const block = i > 0 ? css.slice(i).replace(/\/\*[\s\S]*?\*\//g, '') : '';
  const oben = []; let tiefe = 0, start = 0;
  for (let k = 0; k < block.length; k++) { if (block[k] === '{') { if (!tiefe) oben.push(block.slice(start, k).trim()); tiefe++; } else if (block[k] === '}' && !--tiefe) start = k + 1; }
  check(i > 0 && oben.length === 1 && oben[0] === '@media (max-width: 700px)' && !tiefe && !/!important/.test(block), 'Team-b-Block am Dateiende: nur Regeln bis 700 px, ohne !important — ab 701 px unverändert', oben);
  // Aktionsleiste am Handy: Kurzform (Name ohne Ausrufezeichen, entfällt, wenn er nur den Geltungsbereich wiederholt), Countdown kurz, höchstens zwei Zeilen
  const a = { id: 'ak1', name: 'Black Week!!!', prozent: 15, produkte: 'alle', muster: [], start: '2026-11-01T00:00:00Z', ende: '2099-12-03T03:00:00Z' };
  check(V.kurzName(a) === 'Black Week' && V.kurzName({ ...a, name: 'Auf alles!' }) === '' && V.kurzName({ ...a, name: '!!!' }) === '', 'Kurzname: ohne Ausrufezeichen, leer, wenn er nur den Geltungsbereich wiederholt');
  const ta = V.leisteTeileHandy(a, null), tc = V.leisteTeileHandy(null, { code: 'HERBST10', art: 'prozent', wert: 10, mindestwert: 30, gueltigBis: '2026-12-31' });
  check(ta.map(([, r]) => r).join() === '2,0,1' && /^<b>Black Week<\/b>$/.test(ta[0][0]) && /class="aktion-countdown" data-aktion-id="ak1" data-kurz>noch /.test(ta[2][0]) && /auf alles/.test(ta[1][0])
    && tc.map(([h, r]) => `${r}:${h.replace(/<[^>]+>/g, '')}`).join('|').replace(/\u00a0/g, ' ') === '0:10 % mit Code HERBST10|1:ab 30,00 €|2:bis 31.12.2026',
  'Kurzform-Teile mit Rang (Name 2, Countdown 1, Angebot 0 bleibt; Code 0, Mindestwert 1, Gültigkeit 2)', [ta, tc]);
  check(/while \(rang > 0 && !passt\(rang\)\) rang--;/.test(js) && /return zeilen\(\) <= 1; \};/.test(js) && /cd\.textContent = 'noch 00 Tage 00 Std'/.test(js) && /el\.classList\.add\('ss-t-eng'\)/.test(js)
    && /\.ss-leiste \.ss-t-leiste-angebot\.ss-t-eng \{ letter-spacing: \.06em; \}/.test(block) && /<a href="#ss-aktion">Details<\/a>/.test(js) && /document\.fonts\?\.ready/.test(js) && /matchMedia\('\(max-width: 700px\)'\)/.test(js)
    && /\.ss-leiste\.ss-t-mit-angebot \{ padding-block: 7px; white-space: normal; line-height: 1\.35; \}/.test(block) && /\.ss-t-leiste-angebot a \{ display: inline-block; padding-block: 15px; margin-block: -15px;/.test(block),
  'Handy-Leiste: kürzt, bis sie in EINE Zeile passt (gemessen mit dem längsten Countdown, auch nach dem Laden der Schrift; so hoch wie die neutrale Leiste — kein Rutschen), sonst enger gesetzt, „Details“ → Aktionsblock mit 44-px-Treffer; Desktop-Leiste unverändert');
  check(/body\.ss \.ss-hero-meta \.ss-t-hero-bewertung \{ min-height: 0; padding-block: 13px; margin-block: -13px; \}/.test(block)
    && /const tagMonat = \(t\) => \(handy\(\) \?/.test(js),
    'Handy: Hero-Bewertung mit 44-px-Treffer ohne höhere Zeile (kein Rutschen beim Laden), Tag und Monat ohne Umbruch dazwischen (nur bis 700 px)');
  check(/class="ss-t-stimmen ss-wischreihe/.test(js) && /\.ss-t-stimmen\.ss-wischreihe \{ display: flex;[^}]*--ss-wisch-breite: 85%; \}/.test(block) && /\.ss-t-hinweis \{ margin-top: 12px; text-align: left; \}/.test(block),
    'Bewertungen am Handy: Wischreihe aus 85-%-Karten, Schnitt, Anzahl und Pflichthinweis sichtbar darunter');
  check(/\.ss-t-logos \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/.test(block) && /\.ss-t-aktion \.ss-btn \{ width: 100%; \}/.test(block)
    && /\.ss-t-kontakt \{ grid-template-columns: minmax\(0, 1fr\); gap: 32px; \}/.test(block) && /\.ss-t-kontakt-angebot \.ss-btn \{ width: 100%; \}/.test(block)
    && /\.ss-fuss \.ss-t-fuss-bewertung a \{ display: block; padding-block: 12px 10px; \}/.test(block),
  'Siegel/Presse zweispaltig, Aktionsblock und Kontakt mit Knopf über die volle Breite, Kontakt einspaltig, Bewertungszeile im Fuß mit 44-px-Treffer');
  check(/\.ss-t-fotos > \.ss-t-foto:nth-child\(n\) \{ grid-row: auto; grid-column: auto; aspect-ratio: 1; \}/.test(block) && /\.ss-t-fotos > \.ss-t-foto:first-child \{ grid-column: 1 \/ -1; aspect-ratio: 4 \/ 3; \}/.test(block)
    && /\.ss-t-fotos > \.ss-t-foto:nth-child\(even\):last-child \{ grid-column: 1 \/ -1; aspect-ratio: 2 \/ 1; \}/.test(block), 'Zuhause am Handy: Mosaik — erstes Foto 4:3 über die volle Breite, darunter Quadrate zu zweit, ein übriges 2:1');
  // Handy-Fassung der Fotos (700 px): srcset/sizes nur, wenn es sie gibt; ab 701 px immer das Original (1200px)
  const g = { file: '/img/gallery/galerie-a.jpg', klein: '/img/gallery/galerie-a-700.webp' };
  check(V.fotoQuellen({ file: g.file }, 0, 3) === '' && V.fotoQuellen({ ...g, klein: '/x.webp' }, 0, 3) === ''
    && V.fotoQuellen(g, 0, 3) === ' srcset="/img/gallery/galerie-a-700.webp 700w, /img/gallery/galerie-a.jpg 1200w" sizes="(max-width: 700px) calc(100vw - 40px), 1200px"'
    && /calc\(50vw - 24px\)/.test(V.fotoQuellen(g, 1, 3)) && /calc\(100vw - 40px\)/.test(V.fotoQuellen(g, 1, 2)) && /calc\(100vw - 40px\)/.test(V.fotoQuellen(g, 3, 4)) && /calc\(50vw - 24px\)/.test(V.fotoQuellen(g, 4, 5)),
  'Zuhause: Handy-Fassung (700w) mit sizes je Kachel, nur wenn vorhanden; ab 701 px das Original');
  check(/async function kleineFassung\(quelle, name\)/.test(adm) && /c\.toBlob\(ok, 'image\/webp', 0\.82\)/.test(adm) && /\/api\/admin\/gallery\/\$\{encodeURIComponent\(name\)\}\/klein/.test(adm)
    && /if \(cat === 'galerie' && j\?\.file\) await kleineFassung\(f,/.test(adm) && /kleinNachgeholt/.test(adm),
  'Admin: Handy-Fassung beim Hochladen (700 px, WebP, im Browser verkleinert), ältere Fotos werden einmal je Sitzung nachgeholt');
}

// ---------------------------------------------------------------------------
console.log('\n— Shop-Instanz: Admin-Speichern, /api/startseite, Logo-Kategorie, Datenschutz');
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
  if (body instanceof Uint8Array) data = body;
  else if (body !== undefined) { data = typeof body === 'string' ? body : JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: data, redirect: 'manual' });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, headers: Object.fromEntries(r.headers), text, json };
}
const admin = (method, p, body, h = {}) => req(method, p, body, { 'x-admin-key': ADMIN, ...h });
const rev = async () => (await admin('GET', '/api/admin/data')).json?.settings?.rev;
const speichern = async (startseite) => admin('POST', '/api/admin/settings', { baseRev: await rev(), startseite });
// 1×1-PNG (gültige Datei, > 100 Bytes mit Füllung im Textblock)
const PNG = Uint8Array.from(Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201a2a3f3e00000000049454e44ae426082', 'hex'), Buffer.alloc(120)]));
const GALERIE = path.join(ROOT, 'public', 'img', 'gallery');
const vorher = existsSync(GALERIE) ? new Set(readdirSync(GALERIE)) : null;

async function main() {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: ADMIN, wartung: { aktiv: false },
    company: { name: 'formsam', owner: 'Paula Probe', street: 'Probeweg 7', zip: '54321', city: 'Probstadt', country: 'Deutschland', email: 'firma@formsam.example', phone: '+49 30 1234567', kleinunternehmer: true },
    mail: { enabled: false, replyTo: 'hallo@formsam.example' } }, null, 2));
  port = await freePort();
  await start();
  const neu = [];
  try {
    let d = (await req('GET', '/api/startseite')).json;
    check(d?.ok && d.zuhause?.kundenfotos === false && d.zuhause?.zeigen === false && !d.siegel.length && !d.presse.length && d.bewertungen === null, 'Bestand: „Zuhause“ mit Vorgabe (aus), keine Siegel/Presse/Bewertungen');
    // Logo hochladen (Kategorie logo) — taucht als „logo“ auf, nicht als Galerie-Foto
    let r = await admin('PUT', '/api/admin/gallery?cat=logo&name=probe-siegel.png', PNG, { 'content-type': 'image/png' });
    const logo = r.json?.file;
    if (logo) neu.push(logo.split('/').pop());
    const gal = (await req('GET', '/api/gallery')).json || [];
    check(r.status === 200 && /^\/img\/gallery\/logo-[a-z0-9]+-probe-siegel\.png$/.test(logo || '') && gal.find((g) => g.file === logo)?.cat === 'logo', 'Logo-Upload: Kategorie „logo“ (Dateiname logo-…), /api/gallery meldet cat logo', r.json);
    check((await req('PUT', '/api/admin/gallery?cat=logo&name=x.png', PNG, { 'content-type': 'image/png' })).status === 401, 'Logo-Upload ohne Admin → 401');
    const stimme = (o = {}) => ({ id: 'prb00001', name: 'Probe "A" & Co', text: 'Probetext: gut verpackt, wie in der Vorschau.', sterne: 5, datum: '2026-11-01', quelle: 'mail', ...o });
    r = await speichern({
      bewertungen: { hinweis: 'Wir prüfen nicht, ob die Stimmen von Käufer:innen stammen.', liste: [stimme({ einwilligung: true }), stimme({ id: 'prb00002', sterne: 1, einwilligung: false })] },
      siegel: [{ id: 'sie00001', name: 'Probe-Siegel', url: 'https://example.org/n', bild: logo, bestaetigt: true }, { id: 'sie00002', name: 'Offen', url: 'https://example.org/o', bestaetigt: false }],
      presse: [{ id: 'pre00001', name: 'Probe-Zeitung', bestaetigt: true }],
      zuhause: { zeigen: true, kundenfotos: true },
    });
    check(r.status === 200, 'Admin speichert Kundenstimmen, Siegel/Presse und „Zuhause“', r.json?.error);
    d = (await req('GET', '/api/startseite')).json;
    check(d.bewertungen?.anzahl === 2 && d.bewertungen.schnitt === 3 && d.bewertungen.liste.length === 1 && d.bewertungen.liste[0].name === 'Probe "A" & Co',
      'öffentlich: Schnitt 3,0 aus 2 (auch ohne Einwilligung gezählt), nur das eingewilligte Zitat', d.bewertungen);
    check(d.siegel.length === 1 && d.siegel[0].bild === logo && !('bestaetigt' in d.siegel[0]) && d.presse.length === 1 && d.presse[0].url === '' && d.zuhause.kundenfotos === true && d.zuhause.zeigen === true,
      'öffentlich: nur bestätigte Siegel (mit Logo), Presse ohne Link, „Zuhause“ eingeschaltet mit Kundenfotos-Angabe', { siegel: d.siegel, presse: d.presse });
    r = await speichern({ bewertungen: { hinweis: 'x', liste: [stimme({ einwilligung: 'ja' })] } });
    check(r.status === 400 && /^Kundenstimme 1: Einwilligung/.test(r.json?.error || ''), 'Einwilligung als Text → 400 mit Meldung', r.json);
    r = await speichern({ zuhause: { kundenfotos: 'ja' } });
    check(r.status === 400 && /^Zuhause:/.test(r.json?.error || ''), '„Zuhause“ falsches Format → 400 (Präfix für den Sprung in den Bereich)', r.json);
    r = await speichern({ zuhause: { zeigen: 'ja' } });
    const z = (await req('GET', '/api/startseite')).json?.zuhause;
    check(r.status === 400 && /^Zuhause: Abschnitt zeigen/.test(r.json?.error || '') && z?.zeigen === true, '„Zuhause“ zeigen als Text → 400, gespeicherter Stand bleibt', r.json);
    // Admin-Tab von vor dem Schalter (schickt zuhause ohne zeigen): der gespeicherte Stand bleibt — nur ein ausdrückliches zeigen: false schaltet aus
    r = await speichern({ zuhause: { kundenfotos: true } });
    check(r.status === 200 && (await req('GET', '/api/startseite')).json?.zuhause?.zeigen === true, '„Zuhause“ ohne zeigen gespeichert (alter Admin-Tab) → bleibt an');
    r = await speichern({ zuhause: { zeigen: false, kundenfotos: true } });
    check(r.status === 200 && (await req('GET', '/api/startseite')).json?.zuhause?.zeigen === false, '„Zuhause“ mit zeigen: false → aus');
    r = await speichern({ siegel: [{ id: 'sie00001', name: 'Probe-Siegel', url: 'http://example.org/n', bestaetigt: true }] });
    check(r.status === 400 && /^Siegel 1 – Nachweis: nur https/.test(r.json?.error || ''), 'Siegel mit http-Nachweis → 400', r.json);
    // Logo gelöscht → öffentlich ohne Bild (die Seite zeigt den Namen)
    r = await admin('DELETE', `/api/admin/gallery/${logo.split('/').pop()}`);
    d = (await req('GET', '/api/startseite')).json;
    check(r.status === 200 && d.siegel.length === 1 && !('bild' in d.siegel[0]), 'gelöschtes Logo: Siegel bleibt, ohne Bild', d.siegel);
    // Handy-Fassung eines „Zuhause“-Fotos (E11): nur WebP, nur für ein vorhandenes galerie-Foto, nur Admin; /api/gallery meldet sie als „klein“
    // (statt als eigenes Foto), Löschen des Originals nimmt sie mit
    r = await admin('PUT', '/api/admin/gallery?cat=galerie&name=probe-zuhause.png', PNG, { 'content-type': 'image/png' });
    const foto = r.json?.file, fname = foto?.split('/').pop();
    if (fname) neu.push(fname, fname.replace(/\.png$/, '-700.webp'));
    const WEBP = Uint8Array.from(Buffer.concat([Buffer.from('RIFF'), Buffer.from([120, 0, 0, 0]), Buffer.from('WEBPVP8L'), Buffer.alloc(110)]));
    const kleinUrl = `/api/admin/gallery/${fname}/klein`;
    check((await req('PUT', kleinUrl, WEBP, { 'content-type': 'image/webp' })).status === 401 && (await admin('PUT', kleinUrl, PNG, { 'content-type': 'image/webp' })).status === 400
      && (await admin('PUT', '/api/admin/gallery/galerie-gibtsnicht.jpg/klein', WEBP, { 'content-type': 'image/webp' })).status === 404
      && (await admin('PUT', `/api/admin/gallery/${logo ? logo.split('/').pop() : 'logo-x.png'}/klein`, WEBP, { 'content-type': 'image/webp' })).status === 404,
    'Handy-Fassung: ohne Admin 401, kein WebP 400, unbekanntes oder fremdes Foto (logo) 404');
    r = await admin('PUT', kleinUrl, WEBP, { 'content-type': 'image/webp' });
    let gl = (await req('GET', '/api/gallery')).json || [];
    check(r.status === 200 && r.json?.klein === `/img/gallery/${fname.replace(/\.png$/, '-700.webp')}` && gl.find((x) => x.file === foto)?.klein === r.json.klein && !gl.some((x) => /-700\.webp$/.test(x.file)),
      '/api/gallery: Foto mit „klein“ (Handy-Fassung), die Fassung selbst erscheint nicht als eigenes Foto', gl.find((x) => x.file === foto));
    await admin('DELETE', `/api/admin/gallery/${fname}`);
    check(!existsSync(path.join(GALERIE, fname.replace(/\.png$/, '-700.webp'))) && !existsSync(path.join(GALERIE, fname)), 'Foto löschen entfernt auch die Handy-Fassung');
    // Ein Foto, dessen Name selbst auf „-700.webp“ endet, ist keine Handy-Fassung (es gibt kein Original dazu): Es erscheint als eigenes Foto
    // (galerie wie vase), bekommt eine eigene Handy-Fassung, Löschen nimmt nur diese mit
    const f700 = [];
    for (const [cat, name] of [['galerie', 'wohnzimmer-700.webp'], ['vase', 'produkt-700.webp']]) {
      r = await admin('PUT', `/api/admin/gallery?cat=${cat}&name=${name}`, WEBP, { 'content-type': 'image/webp' });
      if (r.json?.file) { f700.push(r.json.file); neu.push(r.json.file.split('/').pop()); }
    }
    const g700 = f700[0]?.split('/').pop() || 'x', g700klein = g700.replace(/\.webp$/, '-700.webp');
    neu.push(g700klein);
    r = await admin('PUT', `/api/admin/gallery/${g700}/klein`, WEBP, { 'content-type': 'image/webp' });
    gl = (await req('GET', '/api/gallery')).json || [];
    check(f700.length === 2 && f700.every((f) => gl.some((x) => x.file === f)) && r.status === 200 && gl.find((x) => x.file === f700[0])?.klein === `/img/gallery/${g700klein}`
      && !gl.some((x) => x.file === `/img/gallery/${g700klein}`) && (await admin('PUT', `/api/admin/gallery/${g700klein}/klein`, WEBP, { 'content-type': 'image/webp' })).status === 404,
    'Foto „…-700.webp“ (galerie und vase) bleibt ein eigenes Foto mit eigener Handy-Fassung; die Fassung selbst bekommt keine', gl.filter((x) => /-700/.test(x.file)));
    for (const f of f700) await admin('DELETE', `/api/admin/gallery/${f.split('/').pop()}`);
    check(![g700, g700klein, f700[1]?.split('/').pop() || 'x'].some((f) => existsSync(path.join(GALERIE, f))), 'Löschen eines Fotos „…-700.webp“ nimmt seine Handy-Fassung mit');
    // Datenschutzerklärung nennt Kundenstimmen (Einwilligung, Zählung, Speicherdauer)
    const ds = (await req('GET', '/datenschutz')).text;
    check(/id="kundenstimmen"/.test(ds) && /Art\.(&nbsp;| )6 Abs\.(&nbsp;| )1 lit\.(&nbsp;| )a DSGVO \(Einwilligung\)/.test(ds) && /<dt>Kundenstimmen und Fotos auf der Startseite<\/dt>/.test(ds) && /Galerie, Kundenstimmen und Empfehlungsprogramm/.test(ds),
      'Datenschutz: Abschnitt Kundenstimmen (Einwilligung, Zählung ohne Einwilligung), Speicherdauer, Kurzfassung');
    const home = (await req('GET', '/')).text;
    check(/id="ss-kontakt-inhalt"/.test(home) && /css\/startseite-vertrauen\.css/.test(home), 'Startseite enthält Kontakt-Bereich und die Vertrauen-Styles');
  } finally {
    await stop();
    // nur die selbst hochgeladenen Testdateien entfernen (Foto-Galerie sonst unberührt)
    for (const f of neu) { const p = path.join(GALERIE, f); if (existsSync(p) && !(vorher && vorher.has(f))) rmSync(p); }
  }
}
try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
