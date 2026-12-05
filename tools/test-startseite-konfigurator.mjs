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
  const info = konf.slice(konf.indexOf('<div class="ss-k-info nur-desktop">'), konf.indexOf('<div id="loading"'));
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
  check(/<h2>Mach es zu deinem\.<\/h2>/.test(konf) && !/studio-heading|viewer-heading|viewer-watermark/.test(konf + css), 'Panel-Kopf bleibt (am Desktop ausgeblendet); die versteckten Altreste (.studio-heading, .viewer-heading, .viewer-watermark) sind samt CSS entfernt');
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
  check(!/onerror=|onclick=|onload=/.test(js) && /<span class="ss-k-form-zahl">\$\{esc\(k\.mass\)\}<\/span>/.test(js) && /\$\{esc\(k\.name\)\}/.test(js), 'keine Inline-Handler, Texte maskiert');
  // Label im Namen (Audit 12/2026, Lighthouse label-content-name-mismatch): kein aria-label an den Kacheln, der Name entsteht aus dem
  // sichtbaren Text („Flasche“, „18 cm“) und unsichtbaren Ergänzungen („, “ … „ hoch“) — die Zahl wechselt allein (.ss-k-form-zahl)
  const kachelMarkup = js.slice(js.indexOf('box.innerHTML = kacheln.map('), js.indexOf("box.addEventListener('click'"));
  check(!/aria-label=/.test(kachelMarkup) && /<span class="ss-k-form-name">\$\{esc\(k\.name\)\}<span class="ss-unsichtbar">,<\/span><\/span>/.test(kachelMarkup)
    && /<span class="ss-k-form-mass"><span class="ss-k-form-zahl">\$\{esc\(k\.mass\)\}<\/span><span class="ss-unsichtbar">\$\{nach\}<\/span><\/span><\/button>/.test(kachelMarkup)
    && /const nach = k\.preset === 'eigene' \? ' ziehen' : ' hoch';/.test(kachelMarkup)
    && /setzeText\(\$\('\.ss-k-form-zahl', b\), cm\(h\)\);/.test(js) && !/setAttribute\('aria-label', label\)/.test(js)
    && kacheln.every((x) => x.label === `${x.name}, ${x.mass}${x.preset === 'eigene' ? ' ziehen' : ' hoch'}`),
  'Form-Kacheln: Name aus dem sichtbaren Text (kein aria-label): „Flasche, 18 cm hoch“, „Freiform, Eigene Linie ziehen“', kacheln.map((x) => x.label));
  // Größenaufschlag ehrlich benannt (Audit 12/2026): kein „XL-Format“, Grund aus pricing.js groesseGrund, Hinweis unter dem Breite-Regler
  const korb = lies('public/js/cart.js');
  check(!/XL-Format/.test(app) && !/XL-Format/.test(korb) && /Größenaufschlag\$\{groesseHinweis\(item\)\}/.test(app) && /groesseGrund\(item\.product, item\.config, getPricing\(\)\)/.test(app)
    && /– mehr Material\)/.test(app) && /` · Größenaufschlag\$\{plus\(q\.groesse\)\}`/.test(korb),
  'Größenaufschlag: „inkl. 1,21 € Größenaufschlag (breiter als 100 % – mehr Material)“ statt „XL-Format“, im Warenkorb „Größenaufschlag +…“');
  check(/<input type="range" id="s-width"[^>]*>\s*<\/label>\s*<p class="tiny left groesse-note" id="groesse-note" hidden><\/p>/.test(konf) && /function groesseNotiz\(\)/.test(app)
    && /\(Number\(v\.prozent\) \|\| 0\) > 0 \|\| \(Number\(v\.euro\) \|\| 0\) > 0/.test(app) && /\.panel \.groesse-note/.test(css),
  'Hinweis unter dem Breite-Regler, wann der Größenaufschlag anfällt (nur, wenn der Shop einen erhebt)');
  // „Inspiration“ (Zufallsdesign) wählt nur bestellbare Farben (Audit 12/2026: keine Farbe „auf Anfrage“ als Vorschlag)
  const zufall = app.slice(app.indexOf("$('#btn-random').addEventListener"), app.indexOf("$('#btn-download').addEventListener"));
  check(/content\.colors\.filter\(\(f\) => f && f\.aufAnfrage !== true && f\.active !== false\)/.test(zufall) && /const wahl = bestellbar\.length \? bestellbar : content\.colors;/.test(zufall)
    && /wahl\[Math\.floor\(Math\.random\(\) \* wahl\.length\)\]/.test(zufall), '„Inspiration“: nur bestellbare Farben (Rückfall: alle, falls keine)');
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

// ---------------------------------------------------------------------------
// Handy (Team a, tmp-tests/redesign/handy-plan.md 4.1/4.2/10): neues Aussehen, bewährte Bedienung — Block am Ende der Datei
// ---------------------------------------------------------------------------
console.log('\n— Handy: Konfigurator, Preis- und Gestalten-Leiste, Dialoge (Team a)');
{
  const hk = lies('public/js/ss-handy-konfigurator.js'), dl = lies('public/css/startseite-dialoge.css'), mob = lies('public/js/mobile.js');
  const ohneKommentar = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
  const start = css.indexOf('@media (max-width: 700px) {', css.indexOf('Handy (bis 700 px, hoch und quer) — Team a'));
  const block = ohneKommentar(css.slice(start));
  const davor = ohneKommentar(css.slice(0, start));
  // Block am Dateiende, nur bis 700 px; keine Höhen-Weiche unter 701 px (Planprüfung E2/E3: Tastatur, Drehen) — Container-Abfragen der
  // Bühne/Leisten richten sich nach deren eigener Größe, nicht nach dem Fenster
  check(start > 0 && !/@media[^{]*max-width: 700px/.test(davor.replace(/@media \(min-width: 701px\) and \(max-height: 500px\)|@media \(min-width: 701px\) and \(max-width: 860px\) and \(max-height: 500px\)/g, ''))
    && !/@media[^{]*(max|min)-height/.test(block) && /^@media \(max-width: 700px\) \{/.test(block.trim()) && /@media \(max-width: 359px\) \{/.test(block),
  'Handy-Block am Dateiende (@media (max-width: 700px), unter 360 px eigener Teil), keine Fensterhöhen-Abfrage darin; Desktop-Regeln davor unverändert');
  check(/body\.ss #konfigurator \.config-grid > \.mtabs, body\.ss #konfigurator \.panel \.mtabs \{ display: none !important; \}/.test(davor)
    && /body\.ss #konfigurator \.config-grid > \.mtabs \{\s*display: grid !important;[^}]*position: sticky; top: calc\(var\(--ss-ka-oben\) \+ var\(--stage-h\)\)/.test(block)
    && /body\.ss #konfigurator \.panel \.ctrl:not\(\.active\) \{ display: none; \}/.test(block),
  'Reiter am Handy wieder sichtbar (überstimmt die Desktop-Sperre), kleben unter der Bühne; nur der aktive Schritt ist sichtbar');
  check(/\.mtab-ic \{ font: 500 11px\/1 var\(--ss-jost\)/.test(block) && /\.mtabs \.mtab \{[^}]*min-height: 52px;[^}]*font: 400 13px\/1\.2 var\(--ss-inter\)/.test(block)
    && /\.mtab\.active::after \{[^}]*height: 2px; background: var\(--ss-tinte\)/.test(block) && /@container ss-ka-reiter \(min-width: 560px\)[^@]*min-height: 44px/.test(block),
  'Reiter: Nummer Jost 11 px über dem Namen (Inter 13 px), 52 px hoch, aktiv 2-px-Unterstrich in Tinte; breit (quer) einzeilig 44 px');
  // Vertrag mit dem Kopf (Plan 10.3): Bühne/Reiter unter dem Kopf, gleiten mit ihm weg (gleicher Takt 0,2 s), Höhen wie bisher
  check(/\.stage:not\(\.stage-full\) \{\s*position: sticky; top: var\(--ss-ka-oben\);[^}]*height: var\(--stage-h\);[^}]*margin: 0 0 var\(--ss-ka-reiter-h, 53px\);[^}]*transform \.2s ease;/.test(block)
    && /body\.ss\.ss-kopf-weg #konfigurator \.stage:not\(\.stage-full\), body\.ss\.ss-kopf-weg #konfigurator \.config-grid > \.mtabs \{\s*transform: translateY\(calc\(env\(safe-area-inset-top, 0px\) - var\(--ss-ka-oben\)\)\);/.test(block)
    && /body\.ss \{ --ss-ka-oben: var\(--ss-kopf-ist, var\(--ss-kopf-hoehe\)\); \}/.test(block)
    && /body\.ss\.ss-kopf-weg \.ss-kopf \{ transform: translateY\(-100%\); visibility: hidden; transition: transform \.2s ease/.test(lies('public/css/startseite.css'))
    && /body\.ss\.konf-stuck #konfigurator \.panel \{ margin-top: calc\(var\(--stage-h-full\) - var\(--stage-h\)\); \}/.test(block),
  'Bühne und Reiter kleben unter dem Kopf und gleiten mit ihm weg (transform im Takt des Kopfs, 0,2 s); angedockt springt der Inhalt nicht (Panel-Rand)');
  check(/--stage-h-stuck: clamp\(240px, 32vh, 290px\)/.test(lies('public/css/style.css')) && /--stage-h-full: clamp\(300px, 42vh, 420px\)/.test(lies('public/css/style.css')),
    'Bühnenhöhen wie bisher (voll 42vh, angedockt 270 px bei 390 × 844)');
  // Bühne: Bedienelemente, Ziele ≥ 44 px, ohne Emoji
  check(/:is\(#btn-fullscreen, #btn-foto\), body\.ss #konfigurator \.config-grid #btn-fullscreen ~ \.stage-dice-btn \{[^}]*width: 40px; height: 40px;/.test(block)
    && /:is\(\.stage-full-btn, \.stage-foto, \.stage-dice-btn\)::after \{ content: ''; position: absolute; inset: -2px;/.test(block)
    && /#scene-chips \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/.test(block) && /\.scene-chip \{[^}]*min-height: 36px;/.test(block) && /\.scene-chip::after \{[^}]*top: -4px; bottom: -4px;/.test(block)
    && /\.m-chip-guard \{[^}]*touch-action: pan-y;/.test(block) && (block.match(/--ss-ka-icon: url\("data:image\/svg\+xml/g) || []).length === 4,
  'Bühne: Symbol-Knöpfe 40 px (Treffer 44), Linien-Icons als Maske, Szenen-Chips in einer wischbaren Zeile (36 px, Treffer 44), Schutzstreifen');
  check(/body\.ss\.konf-stuck #konfigurator \.stage:not\(\.stage-full\) \.ss-k-info,\s*body\.ss #konfigurator \.stage:is\(\.is-building, :has\(\.stage-hint\.ss-ka-zeigen\)\) \.ss-k-info/.test(block)
    && /@container ss-k-buehne \(max-height: 299px\) \{ body\.ss #konfigurator \.ss-k-info \{ display: none; \} \}/.test(block)
    && /body\.ss #konfigurator \.stage:not\(\.stage-full\), body\.ss #konfigurator \.stage\.stage-full \{ container: ss-k-buehne \/ size; \}/.test(block),
  'Infozeile mit „Vorschau vereinfacht“ nur im vollen Zustand; unten steht immer nur eines (Info, Dreh-Hinweis, Rechnen, Toast)');
  check(/\.stage \.stage-hint\.ss-ka-zeigen \{ opacity: 1;/.test(block) && /body\.ss\.ss-ka-toast #konfigurator \.stage \.stage-hint \{ opacity: 0 !important;/.test(block)
    && /hint\.classList\.add\('ss-ka-zeigen'\)/.test(hk) && /e\.intersectionRatio < 0\.6/.test(hk) && /}, 900\);/.test(hk) && /setTimeout\(weg, 4000\)/.test(hk) && /setTimeout\(zeigen, 2400\)/.test(hk),
  'Dreh-Hinweis wie bisher: nach 0,9 s mit ≥ 60 % Bühne im Bild, 4 s, nach einer Übergabe hinter dem Toast, weicht dem Toast');
  // Panel: Weiter-Knöpfe, Hinweis-Kapsel, Felder 16 px
  check(/body\.ss #konfigurator \.m-next \{[^}]*min-height: var\(--ss-knopf\);[^}]*border: 1px solid var\(--ss-tinte\);[^}]*text-transform: uppercase;/.test(block)
    && /\.m-next\.m-next-done \{ background: var\(--ss-tinte\); color: #fff; \}/.test(block)
    && /b\.className = 'm-next ss-ka-weiter'/.test(hk) && /`Weiter: \$\{naechster\[1\]\} →`/.test(hk) && /'Fertig · Farbe anfragen' : 'Fertig · In den Warenkorb'/.test(hk)
    && /b\.classList\.toggle\('m-next-done', !naechster\)/.test(hk) && /for \(const b of \$\$\('\.m-next-done'\)\)/.test(app),
  'Weiter-Knöpfe (Umriss 52 px) am Ende jedes Reiters, im letzten gefüllt „Fertig · In den Warenkorb“ bzw. „… Farbe anfragen“ (app.js schreibt .m-next-done um)');
  check(/activateTab\(naechster, 'right', false, \{ springen: false \}\)/.test(hk) && /reiterAngedocktUnten\(\) - 12/.test(hk) && /behavior: 'instant'/.test(hk) && /}, 600\);/.test(hk)
    && /height:calc\(env\(safe-area-inset-top, 0px\) \+ var\(--stage-h-stuck\)\)/.test(hk) && /return h \+ leiste\.offsetHeight;/.test(hk)
    && /export function activateTab\(key, dir, byUser = false, \{ springen = true \} = \{\}\)/.test(mob),
  '„Weiter“: Reiterwechsel ohne eigenen Sprung, EIN Ziel 12 px unter den angedockten Reitern (Zielwert: Safe-Area + --stage-h-stuck + Reiter), Nachkontrolle nach 0,6 s');
  check(/function weiterZiel\(oben\)/.test(hk) && /const angedockt = unten < -48 \|\| \(document\.body\.classList\.contains\('konf-stuck'\) && unten <= -20\);/.test(hk)
    && /return angedockt \? yA : Math\.max\(0, Math\.round\(oben - reiterVollUnten\(\) - 12\)\);/.test(hk) && /height:var\(--stage-h-full\)/.test(hk)
    && /return kopfHoehe\(\) \+ h \+ tabs\.offsetHeight;/.test(hk) && /c \? weiterZiel\(c\.getBoundingClientRect\(\)\.top \+ scrollY\) : null/.test(hk)
    && /const stuck = bottom < -48 \? true : bottom > -20 \? false : was;/.test(mob),
  '„Weiter“ rechnet nur dann mit den angedockten Reitern, wenn die Bühne beim Ziel auch andockt (Schwellen von mobile.js: −48/−20 px) — sonst unter Kopf + voller Bühne + Reitern (320 × 568)');
  check(/panel\.insertBefore\(det, panel\.querySelector\(':scope > \.m-angebot'\)\)/.test(hk) && /Für Trockenblumen · i\. d\. R\. wasserfest/.test(hk)
    && /note\.hidden = false;/.test(hk) && /\.panel > \.ss-ka-hinweis \{ order: 1; \}/.test(block) && /\.panel > \.angebot-zeile \{ order: 2;/.test(block),
  'Nach dem Schritt: Hinweis-Kapsel „Für Trockenblumen“ (Volltext), Sonderwunsch — Reihenfolge unabhängig vom Ladezeitpunkt');
  // Julian (iPhone): „Zurücksetzen“ wirkte am Panel-Ende verloren → am Handy oben rechts direkt unter den Reitern, „Rückgängig“ gleich darunter;
  // Tablet und Desktop behalten es im Panel-Kopf (neben Inspiration und Design-Code)
  check(/if \(reset && matchMedia\('\(max-width: 700px\)'\)\.matches\) \{/.test(mob) && /panel\.insertBefore\(row, \$\('#draft-note'\)\?\.parentElement === panel \? \$\('#draft-note'\) : panel\.firstChild\);/.test(mob)
    && !/\.panel'\)\.appendChild\(row\)/.test(mob)
    && /\.panel > \.m-reset-row \{ order: 0; margin: -14px 0 -22px; text-align: right; \}/.test(block) && /\.panel > \.draft-note \{ order: 0; \}/.test(block)
    && /\.m-reset-row \.linkbtn \{ display: inline-flex; align-items: center; min-height: 44px;/.test(block) && !/m-reset-row/.test(davor),
  'Handy: „↺ Zurücksetzen“ oben rechts unter den Reitern (Treffer 44 px), Entwurf-Hinweis mit „Rückgängig“ direkt darunter; ab 701 px im Panel-Kopf');
  check(/body\.ss #konfigurator #i-text \{ font-size: 16px; \}/.test(block) && /:is\(\.flow-btn, \.rim-btn, \.font-chip, \.style-chip\) \{ min-height: 44px; \}/.test(block)
    && /\.style-chip \.sc-ic \{ display: none; \}/.test(block) && /\.swatch::after \{[^}]*text-overflow: clip;[^}]*hyphens: auto;/.test(block)
    && /body\.ss #konfigurator :is\(\.panel-head, \.panel-cta, \.cta-mini, \.ss-k-panel-ende\) \{ display: none; \}/.test(block),
  'Schritte: Gravurfeld 16 px, Chips 44 px, Stil-Chips ohne Emoji, Farbnamen ohne „…“; Preisblock und #cta-mini am Handy aus (Preisleiste)');
  check(/offenHalten\(el, bedingung\) \{\s*if \(!el\) return;\s*const pruefen = \(\) => \{ if \(el\.hidden && bedingung\(el\)\) el\.hidden = false; \};/.test(js)
    && /if \(HANDY\) import\('\.\/ss-handy-konfigurator\.js'\)\.then\(\(m\) => m\.init\(\)\)/.test(js) && /const HANDY = typeof matchMedia === 'function' && matchMedia\('\(max-width: 700px\)'\)\.matches;/.test(js),
  'ss-konfigurator.js: offenHalten ohne 701-Grenze (Gravurfeld immer offen), Handy-Modul nur beim Laden bis 700 px per import()');
  // Preisleiste und Gestalten-Leiste
  const bar = html.slice(html.indexOf('<div class="mobile-bar" id="mobile-bar" hidden>'), html.indexOf('<div id="toast"'));
  check(/<button class="mb-dl mb-code" data-open-code="show" title="Design-Code" aria-label="Design-Code anzeigen"><svg class="ss-i"/.test(bar)
    && /<button class="mb-dl" id="mb-download" title="Druckdatei \(STL\) herunterladen" aria-label="Druckdatei herunterladen"><svg class="ss-i"/.test(bar)
    && /<button class="mb-cart" id="mb-cart">In den Warenkorb<\/button>/.test(bar) && !/\p{Extended_Pictographic}/u.test(bar.replace(/<!--[\s\S]*?-->/g, '')),
  'Preisleiste: Code und Download als benannte Linien-Icons, Kaufknopf ohne Emoji/Pfeil');
  check(/\.mobile-bar \.mb-price small \.aktion-countdown \{ font: inherit; white-space: nowrap; \}/.test(block) && /\.mobile-bar \.mb-price small \.aktion-badge \{ display: none; \}/.test(block)
    && /\.mobile-bar:has\(#mb-price\.aktion\) \.mb-cart \{ width: min-content; min-width: 104px; white-space: normal;/.test(block),
  'Preisleiste mit Aktion: Countdown in der Schrift der Leiste und am Stück, kein Badge (wie früher am Handy), Kaufknopf zweizeilig — 99 statt 137 px hoch');
  check(/body\.ss \.mobile-bar \{\s*display: flex;[^}]*border-top: 1px solid var\(--ss-linie\); border-radius: 0; background: #fff; box-shadow: none;/.test(block)
    && /\.mb-cart \{[^}]*height: 48px;[^}]*text-overflow: clip; white-space: nowrap;/.test(block) && /\.mb-ref \{[^}]*white-space: normal; overflow: visible; text-overflow: clip;/.test(block)
    && !/text-overflow: ellipsis/.test(block) && /\.mb-ship a::after \{[^}]*top: -14px; bottom: -16px;/.test(block)
    && /body\.ss\.m-konf-out \.mobile-bar\.show \{ transform:/.test(block) && /@media \(max-width: 359px\) \{\s*body\.ss #mobile-bar #mb-download \{ display: none; \}\s*body\.ss:not\(\.stl-aus\) #konfigurator \.ss-ka-download \{ display: block; \}/.test(block),
  'Preisleiste weiß/eckig, Kaufknopf 48 px, nichts mit „…“ gekürzt, „zzgl. Versand“ mit 44-px-Treffer; fährt unterhalb aus; Download unter 360 px als Textlink');
  const leiste = html.slice(html.indexOf('<div class="ss-ka-leiste'), html.indexOf('<div id="toast"'));
  check(/<div class="ss-ka-leiste ss-nur-handy" id="ss-gestalten-leiste" hidden>/.test(leiste) && /id="ss-gestalten-knopf" data-richtung="runter">Jetzt gestalten<svg class="ss-i"/.test(leiste)
    && html.indexOf('id="ss-gestalten-leiste"') < html.indexOf('<div id="toast"') && /@media \(min-width: 701px\) \{ body\.ss \.ss-nur-handy \{ display: none !important; \} \}/.test(lies('public/css/startseite.css')),
  'Gestalten-Leiste vor #toast, nur am Handy (.ss-nur-handy), mit „Jetzt gestalten“ und Pfeil');
  check(/const zeigen = heroWeg && !konfNah && !barAn && !fussDa && !anders && !bannerDa;/.test(hk) && /\['ss-menue-offen', 'ss-suche-offen', 'no-scroll'\]/.test(hk) && /offenerDialog\(\)/.test(hk)
    && /grid\.getBoundingClientRect\(\)\.bottom < H \* 0\.55/.test(hk) && /sperreBis = Date\.now\(\) \+ 340/.test(hk) && /leiste\.inert = !zeigen;/.test(hk)
    && /b\.style\.setProperty\('--ss-unten-h', `\$\{h\}px`\)/.test(hk) && /document\.documentElement\.style\.scrollPaddingBottom/.test(hk) && /quelle\.innerHTML/.test(hk) && /#ss-hero-preis/.test(hk),
  'Gestalten-Leiste: erst nach dem Hero-Knopf, weg im Konfigurator (erst nach Ausfahrt der Preisleiste), bei Dialog, Menü, Suche, Vollbild, über dem Fuß; Preis aus dem Hero; --ss-unten-h und scroll-padding-bottom');
  // Ankunft, Toast, Barrierefreiheit
  check(/el\.style\.scrollMarginTop = `\$\{Math\.round\(k - d\)\}px`/.test(hk) && /\[\$\('#gestalten'\), sek\]/.test(hk) && /closest\?\.\('\[data-ss-gravur\]'\)/.test(hk)
    && /activateTab\('gravur', undefined, false, \{ springen: false \}\)/.test(hk) && /focus\(\{ preventScroll: true \}\)/.test(hk) && !/m-arrive/.test(hk),
  'Ankunft (Hero, Kacheln, Suche, Galerie, Banner) landet auf der Bühne unter dem Kopf; Banner: Reiter Gravur, dann das Feld; kein Puls');
  // Julian (iPhone, iOS 18): Banner „Mit persönlicher Gravur“ → Seite stand danach verschoben. Am Touchgerät kein focus() nach einer Wartezeit
  // (holte die Tastatur mitten in den Sprung) — nach der Landung ein kurzer Ring um das Feld; Tastatur (ev.detail 0) und Maus: Fokus wie bisher
  {
    const sd = lies('public/js/startseite-daten.js'), sb = lies('public/js/ss-bilder.js'), st = lies('public/css/style.css');
    const banner = hk.slice(hk.indexOf("const a = ev.target.closest?.('[data-ss-gravur]');"), hk.indexOf('}, true);', hk.indexOf("const a = ev.target.closest?.('[data-ss-gravur]');")));
    check(/if \(!fokusSelbst\(ev\.detail === 0\)\) \{ nachDemScrollen\(\(\) => hervorheben\(feld\(\)\)\); return; \}/.test(banner)
      && banner.indexOf('nachDemScrollen') < banner.indexOf('setTimeout(fokus, 650)') && /import \{ \$, \$\$, ohneEmoji, fokusSelbst, hervorheben, nachDemScrollen \} from '\.\/startseite-daten\.js';/.test(hk),
    'Banner am Handy: am Touchgerät kein Fokus nach der Wartezeit, sondern Hervorheben nach dem Sprung (Tastatur/Maus: Fokus)');
    check(/export const fokusSelbst = \(tastatur = false\) => tastatur \|\| !matchMedia\('\(pointer: coarse\)'\)\.matches;/.test(sd)
      && /if \(!el \|\| matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\) return;/.test(sd) && /el\.classList\.add\('ss-hervor'\)/.test(sd)
      && /if \(ruhig >= 8 \|\| \(ruhig >= 2 && jetzt - seit >= 200\) \|\| jetzt - t0 > max\) fn\(\);/.test(sd),
    'startseite-daten.js: fokusSelbst (Tastatur oder Feinzeiger), hervorheben (nicht bei reduzierter Bewegung), nachDemScrollen (Ende des weichen Sprungs)');
    check(/const selbst = fokusSelbst\(ev\.detail === 0\);\s*if \(!selbst\) ev\.preventDefault\(\);/.test(sb) && /if \(selbst\) \{ ziel\.focus\(\); return; \}/.test(sb)
      && /ziel\.scrollIntoView\(\{ block: 'center',/.test(sb) && /nachDemScrollen\(\(\) => hervorheben\(ziel\)\);/.test(sb) && /setTimeout\(versuch, selbst \? 450 : 50\);/.test(sb),
      'Banner ab 701 px (ss-bilder.js): Maus/Tastatur Anker und Fokus wie bisher; Touchgerät (iPad, Handy quer) ein Sprung direkt zum Feld, dann Hervorheben');
    check(/body\.ss #konfigurator \.ss-hervor \{ animation: ss-hervor 1\.8s ease-out 1; \}/.test(css) && /@media \(prefers-reduced-motion: reduce\) \{ body\.ss #konfigurator \.ss-hervor \{ animation: none; \} \}/.test(css)
      && /@keyframes ss-hervor \{/.test(st) && /@media \(pointer: coarse\) \{ body\.ss #konfigurator #i-text \{ font-size: 16px; \} \}/.test(css)
      && /@media \(pointer: coarse\) \{ body\.ss \.ss-suche input \{ font-size: 16px; \} \}/.test(lies('public/css/startseite.css')),
    'Ring-Puls am Gravurfeld (ohne bei reduzierter Bewegung); Gravur- und Suchfeld am Touchgerät auch ab 701 px 16 px (kein iOS-Zoom)');
  }
  check(/UEBERGABE = 'Dein Entwurf ist im Konfigurator bereit'/.test(hk) && /BEREIT = 'Im Konfigurator bereit'/.test(hk) && /setTimeout\(weg, 1800\)/.test(hk) && /Math\.abs\(scrollY - y0\) > 150/.test(hk)
    && /body\.ss\.has-mbar:not\(\.m-konf-out\) #toast \{ top: calc\(var\(--ss-ka-oben\) \+ var\(--stage-h\) - 98px\);/.test(block),
  'Toast: Übergabe kurz („Im Konfigurator bereit“, 1,8 s), weg nach eigenem Scrollen; im Konfigurator über den Szenen-Chips');
  check(/matchMedia\('\(pointer: coarse\)'\)/.test(hk) && /mit einem Finger drehen, mit zwei Fingern zoomen/.test(hk), '3D-Fläche benannt je Eingabeart (Finger/Maus)');
  check(/\.mobile-bar \.mb-price small \{ max-width: none; overflow: visible; text-overflow: clip;/.test(block) && /\.mb-price small \{ overflow: hidden; text-overflow: ellipsis; max-width: min\(220px, calc\(100vw - 260px\)\); \}/.test(lies('public/css/style.css')),
    'Preisleiste: „pro Stück“/„zzgl. Versand“ ohne Kürzung (überstimmt die alte Begrenzung samt „…“ aus style.css)');
  check(/zu\.id = 'foto-x-close'/.test(hk) && /fertig \? fertig\.click\(\) : d\.close\(\)/.test(hk) && /kopf\.className = 'cart-head ss-ka-kopf'/.test(hk),
    'Szenenbilder am Handy mit Kopf und Schließen (löst „Fertig“ aus)');
  // Dialoge als Bottom-Sheets
  const dstart = dl.indexOf('@media (max-width: 700px) {'), dblock = ohneKommentar(dl.slice(dstart));
  check(dstart > 0 && /body\.ss dialog:not\(#ss-menue-blatt\):not\(\.scene-lightbox\) \{\s*width: 100%; max-width: none; max-height: 92dvh; margin: auto 0 0;[^}]*border-radius: var\(--ss-radius\) var\(--ss-radius\) 0 0;/.test(dblock)
    && /::before \{\s*content: ''; display: block; width: 36px; height: 4px;/.test(dblock) && /:is\(\.cart-head, \.co-head\) \{\s*position: sticky; top: 0;/.test(dblock)
    && /:is\(\.cart-head, \.co-head\) h2 \{[^}]*font: 300 24px\/1\.2 var\(--ss-jost\)/.test(dblock) && /> \.btn\[id\$="-close"\] \{[^}]*width: 44px; min-width: 44px; height: 44px; min-height: 44px;/.test(dblock)
    && /:is\(\.btn-primary, \.btn-lg\) \{ min-height: var\(--ss-knopf\); \}/.test(dblock) && /select, textarea\) \{ width: 100%; min-width: 0; font-size: 16px; \}/.test(dblock)
    && /body\.ss dialog label \{ font: 500 13px\/1\.4 var\(--ss-inter\);/.test(dblock),
  'Dialoge am Handy: Bottom-Sheet (volle Breite, ≤ 92dvh, 2 px oben, Griff 36 × 4), Kopf klebt (Jost 300 24 px, Schließen 44 × 44), Hauptknopf 52 px, Felder 16 px, Beschriftung Inter 13/500');
  check(/\.ci-qty button, body\.ss dialog \.ls-item-row \.ci-step button \{ width: 44px; height: 44px; \}/.test(dblock) && /\.ci-del \{ width: 44px; height: 44px;/.test(dblock)
    && /\.ls-occ \.occ-chip \{ min-height: 44px; \}/.test(dblock) && /\.auth-forgot-link \{[^}]*min-height: 44px;/.test(dblock),
  'Dialoge am Handy: Stepper, Papierkorb, Anlass-Chips, Textknöpfe ≥ 44 px');
  check(/body\.ss #cart-modal #cart-checkout:not\(:disabled\) \{ position: sticky; bottom: 12px; z-index: 1; box-shadow: 0 0 0 var\(--ss-rand\) #fff; \}/.test(dblock)
    && /body\.ss #cart-modal #cart-checkout ~ \.tiny \{ position: relative; z-index: 2; \}/.test(dblock),
    'Warenkorb am Handy: „Zur Kasse“ klebt unten im Blatt (weißer Rand ringsum), die Zeile darunter bleibt lesbar; gesperrt klebt er nicht');
  // Nachbesserung nach der Gegenprüfung: Randstreifen der Bühne, Code-Landung, Leiste am Banner, Stil-Chips
  check(/\.ss-ka-rand \{ position: absolute; top: 0; bottom: 0; z-index: 2; width: 24px; touch-action: pan-y; \}/.test(block) && /\.stage\.stage-full \.ss-ka-rand \{ display: none; \}/.test(block)
    && /r\.className = `ss-ka-rand ss-ka-rand-\$\{seite\}`/.test(hk) && /flaeche\.after\(r\)/.test(hk),
    'Bühne randlos, aber links und rechts je 24 px Randstreifen (pan-y): senkrechtes Wischen am Rand scrollt die Seite wie früher der Rand neben der Bühne');
  check(/addEventListener\('ovju:code-geladen'/.test(hk) && /window\.dispatchEvent\(new CustomEvent\('ovju:code-geladen'/.test(lies('public/js/designcode.js')),
    'Design-Code eingetippt (z. B. aus dem Menü-Blatt): Landung auf der Bühne, wenn der Konfigurator nicht im Bild ist');
  check(/const bannerDa = /.test(hk) && /!fussDa && !anders && !bannerDa/.test(hk), 'Gestalten-Leiste weg, solange „Jetzt gestalten“ des Gravur-Banners im Bild ist (nicht zweimal dieselbe Aufforderung)');
  check(/body\.ss #konfigurator \.panel \.style-chip \{ justify-content: center; \}/.test(block), 'Gravur-Stil-Chips am Handy: Name mittig im 44-px-Chip');
  check(/@media \(min-width: 701px\) and \(max-width: 980px\) \{\s*body\.ss dialog \{ margin: auto;/.test(dl) && dl.indexOf('@media (min-width: 701px) and (max-width: 980px)') < dstart,
    'Dialoge 701–980 px unverändert mittig (Regel vor dem Handy-Block)');
  // Modul ohne Fenster ladbar (node), Konstanten
  // mobile.js (Reiter der App-Shell) liest beim Laden window.matchMedia — eine kleine Attrappe genügt; das Handy-Modul selbst greift erst in init() aufs DOM
  const altFenster = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: false, addEventListener() {} }) };
  const H = await import(pathToFileURL(path.join(ROOT, 'public/js/ss-handy-konfigurator.js')).href).catch((e) => ({ fehler: e }));
  globalThis.window = altFenster;
  check(!H.fehler && typeof H.init === 'function' && typeof H.reiterAngedocktUnten === 'function' && H.BEREIT === 'Im Konfigurator bereit' && /<svg class="ss-i"/.test(H.ICON?.download || ''),
    'ss-handy-konfigurator.js lädt ohne Fenster (kein DOM-Zugriff beim Import), init/reiterAngedocktUnten exportiert', H.fehler?.message);
}

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
