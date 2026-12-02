#!/usr/bin/env node
// formsam — Prüfung Desktop-Startseite, Team bilder: Bildbestand public/img/startseite/ (WebP mit Alpha, Maße = js/ss-bilder.js BILDER,
// 1×/2×, Größen), Herkunft (jede gerenderte Vase ist eine gültige, baubare Konfigurator-Konfiguration; design-<id> = kuratierte Entwürfe),
// Zuordnung bildFuerKonfig, Szenen und Markup (Hero, Kacheln, Banner, Story) in index.html, CSS (Hero-Komposition laut Entwurf), Kontraste,
// SVG-Deko ohne Skript/Fremdadressen und aus der Vasenöffnung (OEFFNUNG, dekoLage), Banner-Gravur (baubar mit Schrift); Teil 2 mit eigener
// Shop-Instanz: Auslieferung der Bilder und der Startseite.
//   node tools/test-startseite-bilder.mjs   → Exit 0/1
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync, readdirSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'tmp-tests', 'test-startseite-bilder');
const BILDDIR = path.join(ROOT, 'public', 'img', 'startseite');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(ok, label, detail) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); return true; }
  fail++; console.log(`❌ ${label}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700) : ''}`);
  return false;
}
const lies = (f) => readFileSync(path.join(ROOT, f), 'utf8');

const { BILDER, bildFuerKonfig, SZENEN_NAMEN, SZENEN, OEFFNUNG, DEKO, dekoLage } = await import(path.join(ROOT, 'public/js/ss-bilder.js'));
const { Font } = await import(path.join(ROOT, 'public/js/font.js'));
const { STUDIO_DESIGNS, designConfig } = await import(path.join(ROOT, 'public/js/studio-designs.js'));
const { buildModel } = await import(path.join(ROOT, 'public/js/geometry.js'));
const { pruefeKonfig } = await import(path.join(ROOT, 'lib/eingaben.js'));

/** WebP-Kopf lesen: { breite, hoehe, alpha } (VP8X: Leinwand + Alpha-Flag; VP8L: Alpha-Hinweis-Bit) */
function webpKopf(buf) {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null;
  const art = buf.toString('latin1', 12, 16);
  if (art === 'VP8X') return { alpha: !!(buf[20] & 0x10), breite: 1 + buf.readUIntLE(24, 3), hoehe: 1 + buf.readUIntLE(27, 3) };
  if (art === 'VP8L') { const b = buf.readUInt32LE(21); return { alpha: !!((b >> 28) & 1), breite: 1 + (b & 0x3fff), hoehe: 1 + ((b >> 14) & 0x3fff) }; }
  return { alpha: false, breite: buf.readUInt16LE(26) & 0x3fff, hoehe: buf.readUInt16LE(28) & 0x3fff };
}

// Herkunft der Szenen-Vasen (docs/startseite-bilder.md) — Konfigurationen, aus denen die Renders entstanden sind
const HERKUNFT = {
  'hero-voronoi': { product: 'vase', preset: 'flasche', height: 180, width: 1, pattern: 'skelett', ribs: 48, depth: 1.4, twist: 0, color: 'elfenbein' },
  'hero-orbit': { product: 'vase', preset: 'kugel', height: 115, width: 1, pattern: 'rippen', ribs: 72, depth: 0.9, twist: 0, color: 'sand' },
  'hero-twist': { product: 'vase', preset: 'flasche', height: 160, width: 0.85, pattern: 'wellen', ribs: 28, depth: 1.1, twist: 0.3, color: 'mokka' },
  'banner-gravur': { product: 'vase', preset: 'tropfen', height: 200, width: 1, pattern: 'gehaemmert', ribs: 72, depth: 1.1, twist: 0, text: 'Für Mia', font: 'helvetiker',
    textStyle: 'gepraegt', textSize: 12, textPos: 0.58, color: 'terrakotta' },
  'story-flow': { product: 'vase', preset: 'kurve', height: 200, width: 1, pattern: 'glatt', ribs: 64, depth: 0.9, twist: 0, color: 'salbei' },
};
for (const d of STUDIO_DESIGNS) {
  HERKUNFT[`design-${d.id}`] = { ...d.config, color: d.color };
  if (BILDER[`form-${d.id}`]) {
    const c = d.config;
    HERKUNFT[`form-${d.id}`] = { product: 'vase', preset: c.preset, height: c.height, width: c.width, pattern: 'glatt', ribs: 64, depth: 0.9, twist: 0, color: 'sand', ...(c.customPoints ? { customPoints: c.customPoints } : {}) };
  }
}
// Filamente des Shops (Admin-Vorgabe): nur echte Farben in den Bildern
const FARBEN = ['elfenbein', 'graphit', 'salbei', 'terrakotta', 'mokka', 'sand', 'staubblau', 'senf', 'lavendel', 'kirschrot', 'gold', 'silber', 'kupfer', 'feuerrot', 'tiefschwarz', 'perlmutt'];

// ---------------------------------------------------------------------------
console.log('\n— Bildbestand (public/img/startseite/)');
{
  const namen = Object.keys(BILDER);
  const fehlt = [], falsch = [], ohneAlpha = [], gross = [];
  for (const n of namen) {
    const [b, h] = BILDER[n];
    for (const [datei, eb, eh] of [[`${n}.webp`, b, h], [`${n}-1x.webp`, Math.round(b / 2), Math.round(h / 2)]]) {
      const f = path.join(BILDDIR, datei);
      if (!existsSync(f)) { fehlt.push(datei); continue; }
      const buf = readFileSync(f), k = webpKopf(buf);
      if (!k || Math.abs(k.breite - eb) > 1 || Math.abs(k.hoehe - eh) > 1) falsch.push(`${datei} ${k?.breite}x${k?.hoehe} statt ${eb}x${eh}`);
      if (!k?.alpha) ohneAlpha.push(datei);
      if (buf.length > 80 * 1024) gross.push(`${datei} ${Math.round(buf.length / 1024)} KB`);
    }
  }
  check(!fehlt.length, `alle ${namen.length} Bilder als 2× und 1× vorhanden`, fehlt);
  check(!falsch.length, 'Maße der Dateien = BILDER in js/ss-bilder.js (1× = halbe Größe)', falsch);
  check(!ohneAlpha.length, 'WebP mit Alpha (freigestellt)', ohneAlpha);
  check(!gross.length, 'jede Datei ≤ 80 KB', gross);
  const hero1x = ['hero-voronoi', 'hero-orbit', 'hero-twist'].reduce((s, n) => s + statSync(path.join(BILDDIR, `${n}-1x.webp`)).size, 0);
  check(hero1x < 64 * 1024, `Hero lädt am Laptop (1×) zusammen < 64 KB Vasenbilder (${Math.round(hero1x / 1024)} KB)`);
  const vereinbart = ['twist', 'orbit', 'flow', 'drop', 'column', 'own'].map((x) => `form-${x}`).concat(['twist', 'orbit', 'flow', 'drop', 'column', 'own', 'hammer', 'voronoi', 'fjord'].map((x) => `design-${x}`));
  check(vereinbart.every((n) => BILDER[n]) && STUDIO_DESIGNS.every((d) => BILDER[`design-${d.id}`]), 'vereinbarte Namen: form-* (6) und design-<studioId> für alle kuratierten Entwürfe');
  const ueberzaehlig = readdirSync(BILDDIR).filter((f) => !/\.svg$/.test(f) && !BILDER[f.replace(/(-1x)?\.webp$/, '')]);
  check(!ueberzaehlig.length, 'keine Dateien ohne Eintrag in BILDER', ueberzaehlig);
  const svgs = ['pampas.svg', 'zweige.svg'].map((f) => readFileSync(path.join(BILDDIR, f), 'utf8'));
  const b1 = statSync(path.join(BILDDIR, 'banner-gravur-1x.webp')).size, b2 = statSync(path.join(BILDDIR, 'banner-gravur.webp')).size;
  check(b1 < 16 * 1024 && b2 < 48 * 1024, `Banner mit Gravur in der Größe der übrigen Szenenbilder (1× ${Math.round(b1 / 1024)} KB, 2× ${Math.round(b2 / 1024)} KB)`);
  check(svgs.every((s) => /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"/.test(s) && !/<script|on\w+=|href=|url\((?!#)|https?:\/\/(?!www\.w3\.org)/i.test(s)),
    'Deko-SVG (Pampasgras, Zweige): eigene Zeichnung ohne Skript, Ereignisse oder fremde Adressen');
}

// ---------------------------------------------------------------------------
console.log('\n— Herkunft: echte, bestellbare Konfigurationen');
{
  const ohne = Object.keys(BILDER).filter((n) => !HERKUNFT[n]);
  check(!ohne.length, 'jede Vase hat eine dokumentierte Konfiguration', ohne);
  const ungueltig = Object.entries(HERKUNFT).map(([n, c]) => [n, pruefeKonfig(c, { farbeBekannt: (id) => FARBEN.includes(id) })]).filter(([, k]) => k);
  check(!ungueltig.length, 'alle Konfigurationen sind im Konfigurator erlaubt (lib/eingaben.js pruefeKonfig, echte Filamentfarben)', ungueltig);
  const masse = [];
  for (const [n, c] of Object.entries(HERKUNFT)) {
    try {
      const { info } = buildModel({ ...c, quality: 0.4 });
      if (Math.abs(info.height - c.height) > 0.01 || BILDER[n][2] !== c.height) masse.push(`${n}: ${info.height} mm / BILDER ${BILDER[n][2]} mm`);
    } catch (err) { masse.push(`${n}: ${err.message}`); }
  }
  check(!masse.length, 'jede Konfiguration baut mit geometry.js (wie Konfigurator und Druckdatei); mm-Höhe = BILDER', masse);
  check(JSON.stringify(HERKUNFT['hero-voronoi']) === JSON.stringify(HERKUNFT['design-voronoi']), 'hohe Hero-Vase = kuratierter Entwurf „Voronoi“ in Elfenbein');
  // Banner: echte Gravur — mit der Schrift des Konfigurators gebaut (ohne textFont übergeht buildModel den Text), nicht gesperrt, in voller Größe
  {
    const schrift = (f) => new Font(JSON.parse(readFileSync(path.join(ROOT, 'public/fonts', f), 'utf8')));
    const c = HERKUNFT['banner-gravur'];
    const { info } = buildModel({ ...c, quality: 0.5, textFont: schrift('helvetiker_bold.typeface.json'), fallbackFont: schrift('droid_sans_bold.typeface.json') });
    const t = info.text;
    check(c.text === 'Für Mia' && !t.disabled && t.style === 'gepraegt' && Math.abs(t.size - 12) < 1e-6 && !t.warn && t.arcDeg > 40 && t.arcDeg < 130,
      'Banner-Vase: Gravur „Für Mia“ baubar wie im Konfigurator (geprägt, 12 mm, ohne Hinweis, von vorn lesbar)', t);
  }
  const doku = lies('docs/startseite-bilder.md');
  check(['hero-voronoi', 'hero-orbit', 'hero-twist', 'banner-gravur', 'story-flow', 'design-<id>', 'form-<id>', 'pampas.svg', 'zweige.svg', 'Neu rendern'].every((x) => doku.includes(x))
    && /keine KI-Bilder/.test(lies('docs/LICENSES.md')) && /startseite-bilder\.md/.test(lies('README.md')), 'Doku: docs/startseite-bilder.md (alle Bilder, Neu rendern), LICENSES.md, README');
}

// ---------------------------------------------------------------------------
console.log('\n— Zuordnung Entwurf → Bild (bildFuerKonfig)');
{
  check(STUDIO_DESIGNS.every((d) => bildFuerKonfig(designConfig(d)) === `design-${d.id}`), 'jeder kuratierte Entwurf (designConfig) bekommt sein Bild');
  const twist = designConfig(STUDIO_DESIGNS[0]);
  check(bildFuerKonfig({ ...twist, text: 'Mia' }) === null && bildFuerKonfig({ ...twist, color: 'salbei' }) === null && bildFuerKonfig({ ...twist, height: 181 }) === null
    && bildFuerKonfig({ ...twist, rim: 'wulst' }) === null && bildFuerKonfig({ ...twist, flow: 'gegen' }) === null && bildFuerKonfig({ ...twist, product: 'eierbecher' }) === null
    && bildFuerKonfig(null) === null && bildFuerKonfig('x') === null, 'mit Gravur, anderer Farbe, Höhe, Rand, Verlauf oder Produkt: kein Bild (nie etwas anderes zeigen)');
  const own = designConfig(STUDIO_DESIGNS.find((d) => d.id === 'own'));
  check(bildFuerKonfig(own) === 'design-own' && bildFuerKonfig({ ...own, customPoints: [[0, 0.6], [0.5, 0.9], [1, 0.7], [0.8, 0.8]] }) === null, 'Freiform nur mit genau ihren Silhouettenpunkten');
  check(['hero', 'banner', 'story', 'kachel-gestalten', 'kachel-designs', 'kachel-sets', 'sets', 'karte', 'uhren'].every((n) => SZENEN_NAMEN.includes(n)), 'Szenen-Namen der Vereinbarung');
}

// ---------------------------------------------------------------------------
console.log('\n— Deko (Pampasgras, Zweige) kommt aus der Öffnung');
{
  const mitDeko = Object.entries(SZENEN).flatMap(([n, sz]) => sz.vasen.filter((v) => v.deko).map((v) => ({ szene: n, ...v })));
  check(mitDeko.length >= 4 && mitDeko.every((v) => OEFFNUNG[v.bild] && DEKO[v.deko]), 'jede Vase mit Deko hat eine gemessene Öffnung (Hero: Voronoi, Twist; Kacheln: Voronoi, Flow)',
    mitDeko.map((v) => `${v.szene}/${v.bild}`));
  // gemessene lichte Weite passt zur Geometrie: innen/außen = Öffnung innen / Rand außen (geometry.js)
  const schief = Object.entries(OEFFNUNG).filter(([n, o]) => {
    const { info } = buildModel({ ...HERKUNFT[n], quality: 0.4 });
    return !(o[2] < o[3] && Math.abs(o[2] / o[3] - info.openingDiameter / (2 * info.outerRadiusAt(1))) < 0.005 && o[0] > 0.45 && o[0] < 0.55 && o[1] > 0 && o[1] < 0.03);
  }).map(([n]) => n);
  check(!schief.length, 'OEFFNUNG: Mitte, Oberkante und Weiten plausibel; innen/außen = Öffnung/Rand aus geometry.js', schief);
  const falsch = [];
  for (const v of mitDeko) {
    const l = dekoLage(v.bild, v.deko, v.ueber), o = OEFFNUNG[v.bild], d = DEKO[v.deko];
    if (!l) { falsch.push(`${v.szene}/${v.bild}: keine Lage`); continue; }
    const rand = l.unten + l.hoehe * (1 - d.rand / d.h);                 // Bund-Linie (Anteil der Bildhöhe von unten)
    if (Math.abs(rand - (1 - o[1])) > 1e-9) falsch.push(`${v.szene}/${v.bild}: Bund nicht auf dem Rand`);
    if (l.bund > 0.8 * o[2] + 1e-9) falsch.push(`${v.szene}/${v.bild}: Bund ${l.bund.toFixed(3)} breiter als 80 % der Öffnung ${o[2]}`);
    if (Math.abs(l.x - o[0]) > 1e-9) falsch.push(`${v.szene}/${v.bild}: nicht mittig in der Öffnung`);
    if (l.unten + l.hoehe * l.clip < 0.05 - 1e-9 || l.clip < 0 || l.clip >= 1) falsch.push(`${v.szene}/${v.bild}: reicht unter den Boden (Tisch)`);
  }
  check(!falsch.length, 'dekoLage: Bund genau auf der Oberkante des Rands, mittig, höchstens 80 % der lichten Weite, unter dem Boden abgeschnitten', falsch);
  check(dekoLage('hero-orbit', 'pampas') === null, 'ohne gemessene Öffnung keine Deko (nie geraten)');
  // Zeichnungen: alles, was den Rand kreuzt, liegt im Bund; was nicht am Rand beginnt, liegt ganz darüber
  const zeichnungFalsch = [];
  for (const [name, d] of Object.entries(DEKO)) {
    const svg = readFileSync(path.join(BILDDIR, `${name}.svg`), 'utf8');
    if (!svg.includes(`viewBox="0 0 ${d.w} ${d.h}"`)) zeichnungFalsch.push(`${name}: viewBox`);
    for (const [, pfad] of svg.matchAll(/ d="([^"]+)"/g)) {
      const z = pfad.match(/-?\d*\.?\d+/g).map(Number), pts = [];
      for (let i = 0; i + 1 < z.length; i += 2) pts.push([z[i], z[i + 1]]);
      const amRand = Math.abs(pts[0][1] - d.rand) < 1e-9;
      for (const [x, y] of pts) {
        if (amRand && y >= d.rand && Math.abs(x - d.w / 2) > d.bund) zeichnungFalsch.push(`${name}: ${pfad.slice(0, 30)} unter dem Rand außerhalb des Bunds`);
        if (!amRand && y >= d.rand) zeichnungFalsch.push(`${name}: ${pfad.slice(0, 30)} reicht unter den Rand, ohne durch den Bund zu laufen`);
      }
    }
    const amRand = [...svg.matchAll(/ d="M(-?[\d.]+) (-?[\d.]+)/g)].filter((m) => +m[2] === d.rand).map((m) => +m[1]);
    if (!amRand.length || amRand.some((x) => Math.abs(x - d.w / 2) > d.bund - 1)) zeichnungFalsch.push(`${name}: Halme am Rand ${amRand.join(',')}`);
  }
  check(!zeichnungFalsch.length, 'Deko-SVG: am Rand alle Halme/Äste im Bund (x = Mitte ± bund samt Strich), darunter nur im Bund, nichts sonst unter dem Rand', zeichnungFalsch.slice(0, 6));
  const css = lies('public/css/startseite-szenen.css');
  check(/body\.ss \.ss-b-bild \{ position: relative; z-index: 2;/.test(css) && /body\.ss \.ss-b-deko \{ position: absolute; z-index: 1; left: var\(--d-x, 50%\); bottom: var\(--d-u, 0%\); height: var\(--d-h, 100%\);[^}]*clip-path: inset\(0 0 var\(--d-clip, 0%\) 0\);/.test(css)
    && !/\.ss-b-(pampas|zweige) \{/.test(css), 'Deko-Ebene hinter dem Vasenbild (z-index 1 < 2), Lage nur aus dekoLage (keine festen Werte je Deko)');
}

// ---------------------------------------------------------------------------
console.log('\n— Markup (index.html) und Gestaltung (startseite-szenen.css)');
{
  const html = lies('public/index.html'), css = lies('public/css/startseite-szenen.css'), ss = lies('public/css/startseite.css');
  const abschnitt = (id) => { const i = html.indexOf(`id="${id}"`); return html.slice(html.lastIndexOf('<section', i), html.indexOf('</section>', i)); };
  const hero = abschnitt('ss-hero'), kacheln = abschnitt('ss-kacheln'), banner = abschnitt('ss-banner'), story = abschnitt('ss-story');
  check(/data-ss-szene="hero" aria-hidden="true"/.test(hero) && /<h1 class="ss-h1" id="ss-hero-titel">Deine Idee\.<br>Deine Form\.<\/h1>/.test(hero)
    && /id="ss-hero-bewertung" hidden><\/span><span class="ss-b-hero-preis" id="ss-hero-preis" hidden><\/span><span>Made in Germany<\/span>/.test(hero),
  'Hero: Szene, h1 „Deine Idee. Deine Form.“, Preiszeile (erst mit Preisen) neben der Bewertungszeile (nur mit Daten)');
  check(/\.ss-hero-bewertung:not\(\[hidden\]\) ~ \.ss-b-hero-preis \{ display: none; \}/.test(css), 'mit echter Bewertungszeile entfällt die Preiszeile');
  // Handy-Gerüst (Planprüfung E1): der alte Hero ist auf allen Breiten ausgeblendet — die Platzhalter-Quelle gilt jetzt überall
  check(/<picture><source srcset="data:image\/gif;base64,[A-Za-z0-9+/=]+"><img class="hero-fallback" src="\/img\/studio\/fdm-collection\.webp"/.test(html),
    'altes Hero-Bild (KI, 190 KB) lädt auf keiner Breite (Platzhalter ohne Leerzeichen im srcset, ohne media)');
  const links = [...kacheln.matchAll(/<a class="ss-b-kachel" href="([^"]+)"([^>]*)>/g)].map((m) => m[1] + (m[2].includes('data-ss-alle-designs') ? '+alle' : ''));
  const titel = [...kacheln.matchAll(/<h3 class="ss-b-kachel-titel">([^<]+)<\/h3>/g)].map((m) => m[1]);
  check(links.join(',') === '#gestalten,#ss-designs,#sets' && titel.join(',') === 'Vasen gestalten,Beliebte Designs,Sets' && /<h2 class="ss-unsichtbar" id="ss-kacheln-titel">/.test(kacheln)
    && ['kachel-gestalten', 'kachel-designs', 'kachel-sets'].every((n) => kacheln.includes(`data-ss-szene="${n}" aria-hidden="true"`)) && /<li id="ss-b-kachel-sets">/.test(kacheln) && /<li id="ss-b-kachel-designs">/.test(kacheln),
  'Kacheln: Vasen gestalten → #gestalten, Beliebte Designs → Karussell #ss-designs (wie Kopf und Hero), Sets → #sets; Überschriften h2 → h3; Szenen');
  // Rückfall: ohne Karussell (keine freigegebenen Entwürfe) bzw. ohne Sets führen die Kacheln zu allen Entwürfen — über den ersten Link mit
  // data-ss-alle-designs (js/startseite.js: ohne Einträge normal zu /entwuerfe), nicht mehr über die Kachel selbst
  const sbJs = lies('public/js/ss-bilder.js');
  check(/\$\('#ss-b-kachel-designs a'\)\?\.addEventListener\('click', \(ev\) => \{\s*if \(\$\('#ss-designs'\) && !\$\('#ss-designs'\)\.hidden\) return;\s*ev\.preventDefault\(\);\s*zuAllenEntwuerfen\(\);/.test(sbJs)
    && /if \(\$\('#sets'\) && !\$\('#sets'\)\.hidden\) return;\s*ev\.preventDefault\(\);\s*zuAllenEntwuerfen\(\);/.test(sbJs)
    && /const alle = \$\('a\[data-ss-alle-designs\]'\);\s*if \(alle\) alle\.click\(\); else location\.href = '\/entwuerfe';/.test(sbJs) && !/#ss-kacheln \[data-ss-alle-designs\]/.test(sbJs),
  'Kachel „Beliebte Designs“ ohne Karussell bzw. „Sets“ ohne Sets → alle Entwürfe (sonst /entwuerfe)');
  check(/id="ss-banner-titel">Mit persönlicher Gravur\.<\/h2>/.test(banner) && /href="#gestalten" data-ss-gravur>Jetzt gestalten<\/a>/.test(banner)
    && /data-ss-szene="banner"/.test(banner) && /class="ss-szene ss-szene-dunkel/.test(banner), 'Banner: dunkle Szene, Überschrift, Knopf zum Konfigurator (Fokus ins Gravurfeld)');
  check(/data-ss-szene="banner" role="img" aria-label="[^"]*Gravur „Für Mia“[^"]*"/.test(banner) && !/data-ss-szene="banner"[^>]*aria-hidden/.test(banner)
    && SZENEN.banner.vasen[0].bild === 'banner-gravur', 'Banner-Szene zeigt die Vase mit Gravur und nennt sie im Namen (role="img", „Für Mia“)');
  check(/Eierbechern aus dem/.test(story) && /<span class="ss-b-name">Julian<\/span><span class="ss-b-rolle">Gründer<\/span>/.test(story) && /<span class="ss-b-name">Chris<\/span><span class="ss-b-rolle">Gründer<\/span>/.test(story) && (story.match(/<li class="ss-tag">/g) || []).length === 3
    && (story.match(/<li><b>/g) || []).length === 3 && /<details class="ss-b-mehr">\s*<summary class="ss-link">Mehr über <span class="nm">formsam<\/span><\/summary>/.test(story)
    && /data-ss-szene="story" role="img" aria-label="[^"]+"/.test(story) && /<span data-liefergebiet>/.test(story), 'Story: Eierbecher-Geschichte, drei Fakten, Julian und Chris · Gründer, drei Tags, „Mehr über formsam“, Szene mit Namen');
  const sichtbar = (hero + kacheln + banner + story).replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
  check(!/\[[^\]]*\]/.test(sichtbar) && !/!/.test(sichtbar.replace(/&[a-z]+;/g, '')) && !/\b(beste[nrs]?|einzigartig\w*|perfekt\w*|nachhaltig\w*|umweltfreundlich\w*|klimaneutral\w*|OVJU|Manufaktur|Muster)\b/i.test(sichtbar)
    && !/\b(Bestseller|Kundenfavorit|Neu|NEU)\b|★|☆|Bewertungen\b/.test(sichtbar), 'Texte: keine Platzhalter, Ausrufezeichen, Superlative, Umwelt-Schlagworte, erfundene Labels oder Sterne; „Oberfläche“ statt „Muster“');
  check(/\.ss-b-hero \.ss-b-v1 \{ --x: 63%; --y: 11\.5%; --h: 50%;/.test(css) && /\.ss-b-hero \.ss-b-v2 \{ --x: 77%; [^}]*--h: 32%;/.test(css) && /\.ss-b-hero \.ss-b-v3 \{ --x: 89%; [^}]*--h: 44%;/.test(css)
    && /\.ss-szene\.ss-hero-szene \{[^}]*--ss-tisch: 19%/.test(ss) && /clip-path: polygon\(52% 0, 80% 0, 70% 100%, 36% 100%\)/.test(css) && /rgba\(255, 255, 255, \.55\) 0%/.test(css),
  'Hero-Komposition laut Entwurf: Vasen bei 63/77/89 % mit 50/32/44 % Höhe, Tisch 19 %, Strahl 52–80 % → 36–70 %, 55 % Deckkraft');
  check(/\.ss-b-banner \.ss-b-v1 \{ --x: 74%;/.test(css) && /max-width: 1440px/.test(css) && /aspect-ratio: 410 \/ 480/.test(css) && /aspect-ratio: 600 \/ 560/.test(css),
    'Banner-Vase bei 74 %, Bühne auf 1440 px begrenzt, Kacheln 410 × 480, Story-Szene 600 × 560');
  check(!/https?:\/\/|@import|url\((?!#)/i.test(css), 'Szenen-CSS ohne fremde Adressen und ohne Bilder per url() (alles lazy über <img>)');
  const js = lies('public/js/ss-bilder.js');
  check(/img\.loading = 'lazy'/.test(js) && /fetchPriority = 'high'/.test(js) && /img\.width = Math\.round\(b \/ 2\); img\.height = Math\.round\(h \/ 2\);/.test(js) && /alt = ''/.test(js)
    && !/innerHTML = [^;]*\$\{(?!fmt\(|versandHTML\()/.test(js), 'Bilder lazy (Hero sofort, große Vase priorisiert), feste Maße, dekorativ; kein ungeprüftes innerHTML');
  // Kontraste der eigenen Texte (≥ 4,5:1)
  const lum = (h) => { const c = [0, 2, 4].map((i) => parseInt(h.slice(1).slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const k = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const misch = (vorn, hinten, a) => `#${[0, 2, 4].map((i) => Math.round(parseInt(vorn.slice(1 + i, 3 + i), 16) * a + parseInt(hinten.slice(1 + i, 3 + i), 16) * (1 - a)).toString(16).padStart(2, '0')).join('')}`;
  const paare = [
    ['Kachel-Eyebrow auf Verlauf (86 %) über Terrakotta', '#5e5951', misch('#f6f3ee', '#c86f4a', 0.86)],
    ['Kachel-Titel auf Verlauf über Staubblau', '#1c1b19', misch('#f6f3ee', '#7d9bb0', 0.86)],
    ['Banner-Text (weiß 88 %) auf hellster Bannerwand', misch('#ffffff', '#6a5844', 0.88), '#6a5844'],
    ['Hero-Preiszeile auf Wand dunkel', '#3a3834', '#d3c5b1'],
    ['Story „Gründer“ auf Grund', '#6c675f', '#f6f3ee'],
  ];
  const schwach = paare.filter(([, a, b]) => k(a, b) < 4.5).map(([n, a, b]) => `${n}: ${k(a, b).toFixed(2)}`);
  check(!schwach.length, 'eigene Texte ≥ 4,5:1 (Kacheln, Banner, Hero-Preis, Story)', schwach);
}

// ---------------------------------------------------------------------------
console.log('\n— Handy (bis 700 px): Kacheln, Banner, Story (Team b, Block am Ende von startseite-szenen.css)');
{
  const html = lies('public/index.html'), css = lies('public/css/startseite-szenen.css'), js = lies('public/js/ss-bilder.js');
  const i = css.lastIndexOf('/*', css.indexOf('Handy (bis 700 px) — Team b'));
  const block = i > 0 ? css.slice(i).replace(/\/\*[\s\S]*?\*\//g, '') : '';
  // oberste Ebene des Blocks: nur @media (max-width: N px) mit N ≤ 700 — ab 701 px gilt nichts davon (Desktop pixelgleich)
  const oben = []; let tiefe = 0, start = 0;
  for (let k = 0; k < block.length; k++) { if (block[k] === '{') { if (!tiefe) oben.push(block.slice(start, k).trim()); tiefe++; } else if (block[k] === '}' && !--tiefe) start = k + 1; }
  check(i > css.indexOf('Ende Hero am Handy') && oben.length >= 1 && oben.every((x) => /^@media \(max-width: (700|359)px\)$/.test(x)) && !tiefe,
    'Team-b-Block steht nach dem Gerüst-Abschnitt „Hero am Handy“ am Dateiende und enthält nur Regeln bis 700 px', oben);
  check(/<ul class="ss-b-kacheln ss-wischreihe">/.test(html) && /\.ss-b-kacheln\.ss-wischreihe \{ display: flex; gap: var\(--ss-kacheln\); margin: 0 calc\(-1 \* var\(--ss-rand\)\); padding: 0 var\(--ss-rand\); --ss-wisch-breite: min\(78%, 300px\); \}/.test(block)
    && /\.ss-b-kachel \{ aspect-ratio: 4 \/ 5; \}/.test(block) && /\.ss-b-kachel-titel \{ margin-bottom: 14px; font-size: 24px; \}/.test(block),
  'Kacheln am Handy: Wischreihe des Gerüsts (.ss-wischreihe), Kachel 78 % (höchstens 300 px), 4:5, Titel Jost 24 px, Pfeil-Link');
  check(!/--d-(x|h|u|clip)\s*:/.test(block) && /dekoLage\(bild, name, ueber\)/.test(js), 'Deko auch am Handy aus der gemessenen Öffnung (dekoLage in % der Vasen-Box, keine eigenen Deko-Werte im Handy-Block)');
  check(/\.ss-banner \{ display: block; min-height: 0; \}/.test(block) && /\.ss-banner-in \{ padding-block: 44px 340px; \}/.test(block) && /\.ss-banner-in \.ss-btn \{ width: 100%; \}/.test(block)
    && /\.ss-b-banner \.ss-b-buehne \{ top: auto; height: 360px; \}/.test(block) && /\.ss-b-banner \.ss-b-v1 \{ --x: 60%; --y: 6\.5%; --h: 80%; \}/.test(block) && /mask-image: linear-gradient/.test(block),
  'Banner am Handy: Text oben mit weißem Knopf über die volle Breite, darunter die Tropfen-Vase (80 % von 360 px ≈ 288 px), Strahl nur hinter der Vase');
  check(/setTimeout\(versuch, 100\)/.test(js) && /\.mtab\[data-tab="gravur"\]/.test(js) && /\$\('#i-text'\), \$\('#c-gravur'\)/.test(js) && /fokusSelbst\(ev\.detail === 0\)/.test(js),
    'Banner-Knopf öffnet den Gravur-Reiter und führt zum Feld, sobald es sichtbar ist (bis 1,5 s): Fokus mit Maus/Tastatur, am Touchgerät hervorheben');
  check(/\.ss-b-druck \{ --ss-b-druck-h: 96px; margin-bottom: 24px; \}/.test(block) && /\.ss-b-story-szene \{ max-width: none; aspect-ratio: 4 \/ 5; max-height: 420px; \}/.test(block)
    && /\.ss-b-mehr summary \{ padding-block: 15px 14px; \}/.test(block) && /intersectionRatio >= 0\.9/.test(js) && /prefers-reduced-motion: reduce/.test(js),
  'Story am Handy: Bildzeichen 96 px (druckt einmal bei ≥ 90 % Sichtbarkeit, bei reduzierter Bewegung ruhig), „Mehr über formsam“ 44 px, Szene 4:5 höchstens 420 px');
  check(!/max-height:\s*\d+px\)/.test(block) && !/!important/.test(block), 'Handy-Block ohne Höhen-Weichen und ohne !important');
}

// ---------------------------------------------------------------------------
console.log('\n— Shop-Instanz: Auslieferung');
const listen = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));
async function freePort() { const s = net.createServer(); const p = await listen(s); await new Promise((r) => s.close(r)); return p; }
async function main() {
  rmSync(DIR, { recursive: true, force: true });
  const DATA = path.join(DIR, 'data'), ORDERS = path.join(DIR, 'orders');
  mkdirSync(DATA, { recursive: true }); mkdirSync(ORDERS, { recursive: true });
  writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ adminKey: 'test-bilder-admin', wartung: { aktiv: false }, mail: { enabled: false } }, null, 2));
  const port = await freePort();
  let log = '';
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: DATA, ORDERS_DIR: ORDERS } });
  child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  try {
    let bereit = false;
    for (let i = 0; i < 120 && !bereit; i++) { try { bereit = (await fetch(`http://127.0.0.1:${port}/api/pricing`)).ok; } catch { /* startet */ } if (!bereit) await sleep(150); }
    if (!bereit) throw new Error(`Shop startet nicht:\n${log.slice(-600)}`);
    const r1 = await fetch(`http://127.0.0.1:${port}/img/startseite/hero-voronoi-1x.webp`);
    const r2 = await fetch(`http://127.0.0.1:${port}/img/startseite/pampas.svg`);
    check(r1.status === 200 && r1.headers.get('content-type') === 'image/webp' && r2.status === 200 && r2.headers.get('content-type') === 'image/svg+xml', 'Bilder werden als image/webp bzw. image/svg+xml ausgeliefert');
    const r3 = await fetch(`http://127.0.0.1:${port}/img/startseite/gibtsnicht.webp`);
    check(r3.status === 404, 'unbekanntes Bild → 404');
    const home = await (await fetch(`http://127.0.0.1:${port}/`)).text();
    check(/data-ss-szene="kachel-gestalten"/.test(home) && /id="ss-hero-preis"/.test(home) && /class="ss-b-story-text"/.test(home), 'Startseite enthält Kacheln, Hero-Preiszeile und Story');
    const sets = (await (await fetch(`http://127.0.0.1:${port}/api/startseite`)).json()).sets || [];
    check(sets.length >= 1 && sets.every((s) => s.eintraege.every((e) => bildFuerKonfig(e.config))), 'Startbestand der Sets: alle Einträge haben ein Bild (Szene „sets“ zeigt genau diese Vasen)', sets.map((s) => s.eintraege.map((e) => e.titel)));
  } finally { child.kill('SIGTERM'); await new Promise((r) => child.once('exit', r)); rmSync(DIR, { recursive: true, force: true }); }
}
try { await main(); } catch (err) { fail++; console.log('❌ Abbruch:', err?.stack || err); }
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
