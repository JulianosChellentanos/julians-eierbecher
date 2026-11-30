#!/usr/bin/env node
// formsam — Prüfung Desktop-Startseite, Abschnitt 5 „Konfigurator“ (Team konfigurator): Markup in public/index.html (#konfigurator),
// css/startseite-konfigurator.css, js/ss-konfigurator.js (Form-Kacheln, „Vorschau vereinfacht“, Lieferzeit am Preis) und die zwei kleinen
// Haken in app.js („ovju:form“, „ovju:zustand“). Ohne Server, ohne Browser (Bildschirmfotos: Abnahme im Bericht).
//   node tools/test-startseite-konfigurator.mjs   → Exit 0/1
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700) : ''}`);
  return false;
}
const lies = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const html = lies('public/index.html'), css = lies('public/css/startseite-konfigurator.css'), js = lies('public/js/ss-konfigurator.js'), app = lies('public/js/app.js');
const von = html.indexOf('<section id="konfigurator"'), bis = html.indexOf('<!-- ===== Desktop-Startseite: Abschnitte nach');
const konf = html.slice(von, bis);

// ---------------------------------------------------------------------------
console.log('\n— Markup (#konfigurator)');
{
  check(von > 0 && bis > von && /<div class="ss-anker" id="gestalten" aria-hidden="true"><\/div>\s*<section id="konfigurator"/.test(html), 'Sprungziel #gestalten direkt vor #konfigurator');
  check(/<div class="ss-k-kopf nur-desktop">\s*<p class="ss-eyebrow">Dein Konfigurator<\/p>\s*<h2 class="ss-h2">Gestalte deine eigene Vase\.<\/h2>\s*<p class="ss-text">Wähle Form, Oberfläche, Gravur und Farbe\./.test(konf),
    'Kopf mittig: Eyebrow, H2 „Gestalte deine eigene Vase.“, Satz mit „Form, Oberfläche, Gravur und Farbe“');
  // neue Desktop-Bausteine sind am Handy aus (.nur-desktop) — Ausnahme: die neutralen Hüllen der Feinregler (.ss-k-fein, gewöhnlicher Block)
  const info = konf.slice(konf.indexOf('<div class="ss-k-info nur-desktop">'), konf.indexOf('<div class="viewer-heading">'));
  const neu = [...konf.matchAll(/<(\w+)\b[^>]*class="([^"]*\bss-k-[^"]*)"/g)].map((m) => m[2]);
  // innerhalb eines .nur-desktop-Bausteins (Infoleiste, Knopf „Mehr Optionen“) braucht es die Klasse nicht noch einmal
  const ohne = neu.filter((c) => !/\bnur-desktop\b/.test(c) && !/^ss-k-fein$/.test(c) && !/^ss-k-mehr-was$/.test(c) && !info.includes(`class="${c}"`));
  check(neu.length >= 15 && !ohne.length, `neue Elemente mit .nur-desktop (${neu.length}; Hüllen .ss-k-fein neutral)`, ohne);
  // alle Elemente, die app.js/mobile.js/galerie.js … brauchen, sind noch da (je genau einmal)
  const ids = ['viewer', 'loading', 'dim-info', 'open-warn', 'print-badge', 'stage-build', 'color-name', 'scene-chips', 'btn-fullscreen', 'stage-hint', 'btn-foto',
    'btn-random', 'btn-code', 'btn-reset', 'product-tabs', 'vase-note', 'draft-note', 'draft-note-btn', 'mtabs', 'preset-row', 'shape-editor', 'profile-svg', 'eigene-note',
    's-height', 's-width', 'rim-row', 'rim-note', 'skeleton-note', 'surface-sliders', 's-ribs', 's-depth', 'depth-note', 's-twist', 'flowwaves-row', 's-flowwaves',
    'c-gravur', 'gravur-price', 'gravur-options', 'i-text', 'text-arc', 'text-busy', 'text-count', 'text-warn', 'font-row', 'style-row', 'style-hint', 'text-color-box',
    'text-swatches', 's-textsize', 's-textpos', 'farbe-name', 'farbe-lieferzeit', 'swatches', 'extras-section', 'c-saucer', 'price', 'price-uvp', 'price-badge',
    'price-hint', 'price-aktion', 'price-ref', 'price-aktion-hint', 'price-size', 'price-ship', 'btn-order', 'btn-download', 'cta-mini', 'cta-mini-price', 'cta-mini-ship', 'cta-mini-order'];
  const fehlt = ids.filter((id) => (konf.match(new RegExp(`\\bid="${id}"`, 'g')) || []).length !== 1);
  check(!fehlt.length, `alle ${ids.length} vorhandenen Konfigurator-Elemente unverändert da (je einmal)`, fehlt);
  check(/<p class="eyebrow">05 \/ Dein Konfigurator<\/p>/.test(konf) && /<h2>Mach es zu deinem\.<\/h2>/.test(konf), 'Handy-Kopf und Panel-Kopf bleiben (am Desktop ausgeblendet)');
  // „Mehr Optionen“: Aufklapp-Knöpfe mit Zustand und Ziel
  const mehr = [...konf.matchAll(/<button type="button" class="ss-k-mehr nur-desktop" aria-expanded="false" aria-controls="([^"]+)">Mehr Optionen<span class="ss-k-mehr-was"><span class="ss-unsichtbar">: <\/span>([^<]+)<\/span><\/button>/g)];
  check(mehr.map((m) => m[1]).join(',') === 'ss-k-fein-form,surface-sliders,ss-k-fein-gravur' && mehr.every((m) => konf.includes(`id="${m[1]}"`)),
    '„Mehr Optionen“ je Schritt (Form, Oberfläche, Gravur): type=button, aria-expanded, aria-controls auf ein vorhandenes Ziel', mehr.map((m) => m[1]));
  const block = (id) => { const i = konf.indexOf(`id="${id}"`); let tiefe = 0, j = konf.lastIndexOf('<div', i); const re = /<\/?div\b/g; re.lastIndex = j; let m;
    while ((m = re.exec(konf))) { tiefe += m[0] === '<div' ? 1 : -1; if (!tiefe) return konf.slice(j, m.index); } return ''; };
  const imBlock = (id, inhalt) => inhalt.every((x) => block(id).includes(`id="${x}"`));
  check(imBlock('ss-k-fein-form', ['s-height', 's-width', 'rim-row']) && imBlock('surface-sliders', ['s-ribs', 's-depth', 's-twist', 's-flowwaves'])
    && imBlock('ss-k-fein-gravur', ['font-row', 'style-row', 'style-hint', 'text-color-box', 's-textsize', 's-textpos']), 'Feinregler stecken in den aufklappbaren Bereichen (Höhe/Breite/Rand, Anzahl/Tiefe/Verlauf, Schrift/Stil/Farbschrift/Größe/Position)');
  check(!/ss-k-fein-form[\s\S]*id="preset-row"/.test(block('ss-k-fein-form')) && block('ss-k-fein-gravur').indexOf('id="i-text"') < 0, 'Gravurfeld und Formwahl bleiben außerhalb (immer sichtbar)');
  check(['01', '02', '03', '04'].every((n) => konf.includes(`<span class="ss-k-nr nur-desktop" aria-hidden="true">${n}</span>`)) && ['form', 'muster', 'gravur', 'farbe'].every((k) => konf.includes(`data-ss-k-wert="${k}"`)),
    'Schritte 01–04 mit Nummer und Wert rechts');
  // Gerenderte Mini-Vasen (Team bilder) nur mit data-bilder="an" — dann müssen alle sechs Dateien (2× und 1×) da sein, sonst gäbe es 404
  const mitBildern = /id="ss-k-formen" data-bilder="an"/.test(konf);
  const formBilder = ['twist', 'orbit', 'flow', 'drop', 'column', 'own'].flatMap((id) => [`form-${id}.webp`, `form-${id}-1x.webp`]).filter((f) => !existsSync(path.join(ROOT, 'public/img/startseite', f)));
  check(/<div class="ss-k-formen nur-desktop" id="ss-k-formen" (?:data-bilder="an" )?role="group" aria-label="Form"><\/div>/.test(konf) && (!mitBildern || !formBilder.length),
    `Form-Kacheln als Gruppe; ${mitBildern ? 'gerenderte Mini-Vasen an, alle 12 Dateien vorhanden' : 'Silhouetten (gerenderte Mini-Vasen erst mit data-bilder="an" nach Zusammenführung mit Team bilder)'}`, formBilder);
  check(/<p class="ss-k-live nur-desktop" aria-hidden="true">Live-Vorschau<\/p>/.test(konf) && /<p class="ss-k-vereinfacht" id="ss-k-vereinfacht" hidden>Vorschau vereinfacht<\/p>/.test(konf)
    && /<div class="ss-szene ss-k-szene nur-desktop" aria-hidden="true"><\/div>/.test(konf), 'Bühne: Szene (Wand/Strahl/Tisch), „Live-Vorschau“, Infoleiste, „Vorschau vereinfacht“ zunächst aus');
  check(/<p class="ss-k-preis-titel nur-desktop">Dein Preis<\/p>\s*<div class="price-row">/.test(konf), 'Preisblock: „Dein Preis“ über dem Preis');
  const sichtbar = konf.replace(/<!--[\s\S]*?-->/g, '').match(/<[^>]*class="[^"]*\bss-k-[^"]*"[^>]*>[^<]*/g)?.map((t) => t.replace(/<[^>]+>/g, ' ')).join(' ') || '';
  check(!/\[[^\]]*\]/.test(sichtbar) && !/!/.test(sichtbar) && !/\b(beste[nrs]?|einzigartig\w*|nachhaltig\w*|perfekt\w*|OVJU)\b/i.test(sichtbar) && !/\bMuster\b/.test(sichtbar),
    'neue Texte: keine Platzhalter, Ausrufezeichen, Superlative; „Oberfläche“ statt „Muster“');
  check(/maxlength="30"/.test(konf) && !/id="i-text"[^>]*value="/.test(konf), 'Gravur: echte Grenze 30 Zeichen, nicht vorbefüllt');
  // Handy-Gerüst: eine Gestaltung für alle Breiten — die Datei lädt ohne media, ihr Handy-Block (bis 700 px) steht am Dateiende (Team a)
  check(/<link rel="stylesheet" href="css\/startseite-konfigurator\.css">/.test(html), 'Stil für alle Breiten eingebunden (ohne media; Handy im Block bis 700 px)');
}

// ---------------------------------------------------------------------------
console.log('\n— Stil (css/startseite-konfigurator.css)');
{
  const regeln = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{').at(-2)?.trim() ?? '').filter((s) => s && !s.startsWith('@'));
  // Selektorliste an Kommas der obersten Ebene teilen (nicht in :is(…)/:has(…))
  const teile = (sel) => { const out = []; let t = '', tiefe = 0; for (const ch of sel) { if (ch === '(') tiefe++; if (ch === ')') tiefe--; if (ch === ',' && !tiefe) { out.push(t); t = ''; } else t += ch; } return [...out, t]; };
  const offen = regeln.filter((sel) => teile(sel).some((t) => !/^(body\.ss\b|html:has\(body\.ss\b)/.test(t.trim())));
  check(!offen.length, `alle Regeln nur auf der Desktop-Startseite (body.ss) — ${regeln.length} Regeln`, offen.slice(0, 5));
  check(/aspect-ratio: 608 \/ 700/.test(css) && /position: sticky; top: calc\(var\(--ss-kopf-oben\) \+ 24px\)/.test(css) && /--ss-tisch: 18%/.test(css), 'Vorschau 608 : 700, klebt unter dem Kopf (--ss-kopf-oben: in niedrigen Fenstern klebt der Kopf nicht), Tischband');
  // Zweite Nachprüfung: schmale Vorschau (Handy quer) — Zusammenfassung mit „…“, Szenen-Chips angeschnitten
  check(/\.stage \.scene-chips \{[^}]*flex-wrap: wrap; overflow: visible; -webkit-mask-image: none; mask-image: none;/.test(css)
    && /\.stage \.stage-print \{\s*top: calc\(var\(--ss-k-szenen-h, 36px\) \+ 40px\) !important;/.test(css) && /\.stage \.stage-foto \{\s*top: calc\(var\(--ss-k-szenen-h, 36px\) \+ 40px\) !important;/.test(css)
    && /stage\.style\.setProperty\('--ss-k-szenen-h', `\$\{chips\.offsetHeight\}px`\)/.test(js) && /szenenHoehe\(\$\('\.stage', sek\)\);/.test(js),
  'Szenen-Chips brechen um statt angeschnitten/ausgeblendet; Druck-Ampel und Szenenbilder folgen ihrer Höhe (--ss-k-szenen-h)');
  check(!/(#ss-k-zusammen|\.ss-k-masse) \{[^}]*(white-space: nowrap|text-overflow: ellipsis)/.test(css) && /@container ss-k-buehne \(max-width: 559px\) \{[^@]*\.ss-k-info \{ flex-flow: row wrap;[^@]*\.ss-k-zusammen \{ display: contents; \}[^@]*#ss-k-zusammen \{ flex: 1 0 100%; \}/.test(css)
    && /@container ss-k-buehne \(max-width: 399px\) \{[^@]*\.stage \.stage-foto::before \{ content: '▧';/.test(css) && css.lastIndexOf('@container ss-k-buehne (max-width: 399px)') > css.indexOf('@media (max-width: 860px) and (max-height: 500px)'),
  'Infoleiste: Zusammenfassung und Maße brechen um (kein „…“), unter 560 px eigene Zeile; unter 400 px Szenenbilder als Symbol (Regel nach den niedrigen Fenstern)');
  check(/\$\('\.stage-hint \.sh-mob', sek\)\]\) ohneEmoji\(el\)/.test(js), 'Bedien-Hinweis auf Tablets ohne „☝️“');
  check(/@container ss-k-panel \(min-width: 560px\) \{[^}]*repeat\(6, minmax\(0, 1fr\)\)/.test(css) && /\.ss-k-formen \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(css),
    'Form-Kacheln: eine Reihe wie im Entwurf, bei schmaler Spalte 3 × 2');
  check(/#i-text \{[^}]*height: var\(--ss-knopf\)/.test(css) && /\.cta-btns \.btn \{[^}]*min-height: var\(--ss-knopf\)/.test(css) && /\.cta-mini \.btn-primary \{[^}]*min-height: var\(--ss-knopf\)/.test(css),
    'Gravurfeld und Kaufknöpfe 52 px hoch');
  check(/\.panel-cta \.price \{ font: 400 40px\/1\.05 var\(--ss-jost\)/.test(css) && /#price-ship::after \{ content: attr\(data-ss-k-liefer\); \}/.test(css), 'Preis Jost 40 px, Lieferzeit am Versandhinweis');
  check(/\.cta-mini \{ display: block; position: sticky; bottom: 0;/.test(css) && /\.cta-mini\.ss-k-an \.cta-mini-in \{[^}]*visibility: visible/.test(css), 'Preis und Kaufknopf immer im Blick (klebende Preisleiste)');
  check(/:is\(\.ss-k-fein, #surface-sliders\):not\(\.ss-k-offen\) \{ display: none; \}/.test(css), 'Feinregler zu, bis „Mehr Optionen“ aufgeklappt ist');
  check(!/\.dark\b|prefers-color-scheme/.test(css) && !/https?:\/\//.test(css), 'kein Dunkelmodus, keine fremden Adressen');
  // Kontraste der eigenen Textfarben (Bühne: auf Weiß 92–94 %, Preis/Hinweise auf #f6f3ee)
  const lum = (h) => { const c = [0, 2, 4].map((i) => parseInt(h.slice(1).slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const k = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const eigene = [...new Set([...css.matchAll(/color: (#[0-9a-f]{6})\b/g)].map((m) => m[1]))];
  const schwach = eigene.filter((f) => k(f, '#f6f3ee') < 4.5 || k(f, '#ffffff') < 4.5);
  check(eigene.length >= 2 && !schwach.length, `eigene Textfarben ≥ 4,5:1 auf Grund und Weiß (${eigene.join(', ')})`, schwach);
  // Druck-Ampel: Text in Tinte (keine zusätzliche Akzentfarbe), der Stand im Statuspunkt — Grafik ≥ 3:1 auf der weißen Plakette
  const ampel = [...css.matchAll(/--ss-k-ampel: (#[0-9a-f]{6})/g)].map((m) => m[1]);
  check(ampel.length === 3 && ampel.every((f) => k(f, '#ffffff') >= 3) && /\.stage-print \{ color: var\(--ss-tinte\)/.test(css) && !/\.stage-print\.p-(ok|warn|bad) \{ color:/.test(css),
    `Druck-Ampel: Text in Tinte, Statuspunkt ≥ 3:1 (${ampel.join(', ')})`);
}

// ---------------------------------------------------------------------------
console.log('\n— Verhalten (js/ss-konfigurator.js, app.js-Haken)');
{
  const M = await import(pathToFileURL(path.join(ROOT, 'public/js/ss-konfigurator.js')).href);
  const { STUDIO_DESIGNS } = await import(pathToFileURL(path.join(ROOT, 'public/js/studio-designs.js')).href);
  const { PRODUCTS } = await import(pathToFileURL(path.join(ROOT, 'public/js/geometry.js')).href);
  const P = await import(pathToFileURL(path.join(ROOT, 'public/js/pricing.js')).href);
  const kacheln = M.formKachelDaten();
  check(kacheln.map((x) => `${x.name} ${x.mass.replace(/ /g, ' ')}`).join(', ') === 'Flasche 18 cm, Kugel 13 cm, Kurve 18 cm, Tropfen 17 cm, Zylinder 17 cm, Freiform Eigene Linie',
    'Kacheln: Reihenfolge des Entwurfs, Namen der Grundformen aus dem Shop, echte Höhen der formsam-Entwürfe', kacheln.map((x) => x.name + x.mass));
  const [hMin, hMax] = PRODUCTS.vase.heightRange;
  check(kacheln.filter((x) => x.preset !== 'eigene').every((x) => PRODUCTS.vase.presets[x.detail.preset] && x.detail.height >= hMin && x.detail.height <= hMax && x.detail.width >= 0.85 && x.detail.width <= 1.15
    && x.detail.height === STUDIO_DESIGNS.find((d) => d.id === x.id).config.height) && Object.keys(kacheln[0].detail).sort().join() === 'height,preset,width',
  'Klick übernimmt nur Grundform, Höhe, Breite (im Reglerbereich) — keine Oberfläche, Farbe oder Gravur');
  const frei = kacheln.find((x) => x.preset === 'eigene');
  check(frei && !('height' in frei.detail) && Array.isArray(frei.detail.customPoints) && frei.detail.customPoints.length >= 3, 'Freiform: Linie des formsam-Entwurfs, Höhe bleibt');
  check(M.vorschauVereinfacht('skelett', false) && M.vorschauVereinfacht('gehaemmert', false) && !M.vorschauVereinfacht('rippen', false) && !M.vorschauVereinfacht('lamellen', false) && M.vorschauVereinfacht('glatt', true),
    '„Vorschau vereinfacht“ nur, wenn zutreffend (Tablet-Qualität, Gehämmert/Voronoi mit feinerem Druck-Raster)');
  check(/exportRes\?0\.38:0\.55/.test(lies('public/js/voronoi-shell.js')) && /fineExport \? HAM_ROW_EXPORT : q >= 0\.9/.test(lies('public/js/geometry.js')) && /quality: IS_SMALL \? 0\.55 : 1/.test(app),
    'Grundlage der Regel: Voronoi/Gehämmert und Tablet rechnen die Vorschau gröber als die Druckdatei');
  // Lieferzeit am Preis = dieselbe Regel wie Warenkorb und Server (pricing.js)
  P.setPricing({ shop: { lieferzeit: '5–8 Werktage' }, products: { vase: { single: 24.9, discounts: [] } }, muster: {}, gravur: 3, farbschrift: 2 });
  P.setColors([{ id: 'elfenbein', name: 'Elfenbein' }, { id: 'mokka', name: 'Mokka', lieferzeit: '10–14 Werktage' }, { id: 'salbei', name: 'Salbei', aufAnfrage: true },
    { id: 'gold', name: 'Gold', lieferzeit: '12–15 Werktage' }]);
  const lt = (color, config = {}) => M.lieferText({ product: 'vase', config: { pattern: 'rippen', depth: 0.9, ...config }, color, colorName: '' }).replace(/[ ]/g, ' ').replace(/⁠/g, '');
  check(lt('elfenbein') === ' · Lieferung in 5–8 Werktagen' && lt('mokka') === ' · Lieferung in 10–14 Werktagen' && lt('salbei') === ' · Lieferzeit auf Anfrage'
    && lt('elfenbein', { text: 'Mia', textStyle: 'farbe', textColor: 'gold' }) === ' · Lieferung in 12–15 Werktagen' && lt('elfenbein', { text: 'Mia', textStyle: 'farbe', textColor: 'salbei' }) === ' · Lieferzeit auf Anfrage',
  'Lieferzeit am Preis: allgemein, je Farbe, Farbschrift (längere), „auf Anfrage“', [lt('elfenbein'), lt('mokka'), lt('salbei')]);
  check(!/ /.test(M.lieferText({ product: 'vase', config: {}, color: 'elfenbein' }).slice(3)) && /–⁠/.test(M.lieferText({ product: 'vase', config: {}, color: 'elfenbein' })), 'Angabe bricht nicht mitten in „5–8 Werktagen“');
  check(/new CustomEvent\('ovju:form', \{ detail: k\.detail \}\)/.test(js) && /addEventListener\('ovju:zustand'/.test(js) && /import \{[^}]*itemLieferzeit[^}]*\} from '\.\/pricing\.js'/.test(js),
    'Modul: Form über „ovju:form“, Stand über „ovju:zustand“, Lieferzeit aus pricing.js');
  check(!/onerror=|onclick=|onload=/.test(js) && /aria-label="\$\{esc\(k\.label\)\}"/.test(js) && /\$\{esc\(k\.name\)\}/.test(js), 'keine Inline-Handler, Texte maskiert');
  check(/inert = !an/.test(js) && /setAttribute\('aria-hidden', String\(!an\)\)/.test(js), 'Preisleiste ausgeblendet nicht bedienbar (inert, aria-hidden)');
  // app.js: zwei kleine, benannte Haken; Handy-Verhalten unverändert
  const haken = app.slice(app.indexOf("window.addEventListener('ovju:form'"), app.indexOf('// Modell (neu) bauen') > 0 ? app.indexOf("// Modell neu berechnen") : undefined);
  check(/if \(!studioReady\) return;/.test(haken) && /prod\.heightRange\[1\]/.test(haken) && /Math\.min\(1\.15, Math\.max\(0\.85, w\)\)/.test(haken)
    && /d\.preset === 'eigene' && !customByProduct\[state\.product\]/.test(haken) && /selectPreset\(d\.preset\)/.test(haken),
  'app.js „ovju:form“: erst nach dem Start, Höhe/Breite geklemmt, eigene Linie bleibt erhalten, ein Neuaufbau über selectPreset');
  check(/renderVerfuegbarkeit\(item\);\s*\/\/[^\n]*\n[^\n]*\n\s*window\.dispatchEvent\(new CustomEvent\('ovju:zustand', \{ detail: \{ item, anfrage: !!anfrageFarbe \} \}\)\);/.test(app),
    'app.js „ovju:zustand“ mit derselben Position wie Preis und Lieferzeit');
  check((app.match(/ovju:form|ovju:zustand/g) || []).length === 2, 'app.js: genau die zwei Haken, nichts sonst geändert an Ereignissen');
}

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
