// formsam — eigene Seiten im Look der Desktop-Startseite (Jost, warme Neutraltöne, hell): /uhren („Uhren – Coming soon“) und /faq
// („So funktioniert es“ + häufige Fragen aus content.json). Reine Hilfen ohne Dateizugriff — server.js liest content.json, Einstellungen
// und das Bildzeichen und reicht alles herein (Routen, Wartungstor, Kompression: server.js, Abschnitt „Seiten Uhren und FAQ“).
// Beide Seiten funktionieren auch auf dem Handy (geteilte Links) und brauchen kein Skript. Alle Werte aus Einstellungen und Dateien
// werden maskiert; Antworten der FAQ kommen aus content.json (eigene Datei) und laufen trotzdem durch faqHtml (nur bekannte Bausteine).
'use strict';
import { LAMPEN_LED_WATT } from '../public/js/lampen-produkt.js';

export const SEITEN = ['uhren', 'faq'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Uhren: der einzige wahre Satz — mehr gibt es noch nicht (keine Bilder, keine Preise, kein Termin) */
export const UHREN_SATZ = 'formsam arbeitet an Uhren aus dem 3D-Drucker.';
/** „Gib mir Bescheid“: Startseite öffnet das Anfrageformular mit Anlass „uhren“ (public/js/anfrage.js) */
/** So lange bleibt eine Anfrage höchstens in der Anfrageliste (server.js ANFRAGE_MONATE, Datenschutzerklärung „Anfrageformular“) */
export const ANFRAGE_MONATE = 12;
export const UHREN_BESCHEID = '/#uhren-bescheid';

/**
 * Antwort einer Frage aus content.json → HTML: Platzhalter wie im Shop ersetzt (data-lieferzeit, data-liefergebiet, data-kontakt-mail),
 * der Knopf „Anfrageformular“ (data-anfrage) wird zum Link /#angebot (hier läuft kein Shop-Skript); erlaubt bleiben nur Links auf eigene
 * Seiten (href="/…") und b/strong/em — alles andere wird zu Text. <span data-stl-download>…</span> (Satz zum Druckdatei-Download) steht nur
 * da, solange der Download erlaubt ist (stlDownload, Admin → System; fehlt der Wert: an — wie /api/pricing).
 */
export function faqHtml(roh, { lieferzeit = '', liefergebiet = '', kontaktMail = '', stlDownload = true } = {}) {
  const teile = [];
  const tok = (html) => `\u0001${teile.push(html) - 1}\u0002`;
  const s = String(roh ?? '').replace(/[\u0001\u0002]/g, '')
    .replace(/<span data-lieferzeit(?:="[a-z]*")?>([^<]*)<\/span>/g, (_, t) => tok(esc(lieferzeit || ent(t))))
    .replace(/<span data-liefergebiet>([^<]*)<\/span>/g, (_, t) => tok(esc(liefergebiet || ent(t))))
    .replace(/<span data-kontakt-mail>([^<]*)<\/span>/g, (_, t) => tok(esc(kontaktMail || ent(t))))
    .replace(/<span data-stl-download>([^<]*)<\/span>/g, (_, t) => (stlDownload === false ? '' : tok(esc(ent(t)))))
    .replace(/<button\b[^>]*\bdata-anfrage="angebot"[^>]*>([^<]*)<\/button>/g, (_, t) => tok(`<a href="/#angebot">${esc(ent(t))}</a>`))
    .replace(/<a href="(\/[A-Za-z0-9/#_-]*)">([^<]*)<\/a>/g, (_, h, t) => tok(`<a href="${esc(h)}">${esc(ent(t))}</a>`))
    .replace(/<(\/?)(b|strong|em)>/g, (_, z, t) => tok(`<${z}${t}>`));
  // übrige Tags fallen weg (content.json enthält keine), Rest maskiert, dann die erlaubten Bausteine zurück
  return esc(ent(s.replace(/<[^>]*>/g, ''))).replace(/\u0001(\d+)\u0002/g, (_, i) => teile[+i] ?? '');
}
const ent = (t) => String(t).replace(/&nbsp;/g, '\u00a0').replace(/&shy;/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** Dieselbe Antwort als reiner Text (FAQPage-JSON-LD) */
export const faqText = (roh, werte) => faqHtml(roh, werte).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// Gemeinsamer Rahmen: Kopf (Bildzeichen + „formsam“, Navigation wie die Startseite), Fuß (Rechtliches), Stile inline (eine Anfrage)
// ---------------------------------------------------------------------------
// Lampen (/lampen): Schild „Neu“ hinter „Lampen“ im Kopf und „Lampenschirme“ im Fuß — Maße und Schrift wie ein kleines Kästchen,
// gefüllt in Terrakotta dunkel (#a4532f, Weiß darauf 5,4:1; auch auf dem dunklen Kopf von /uhren deutlich). Im Kopf ist der Link ein
// Flex-Container: der Zuschnitt hält die Hover-Unterstreichung vom Schild fern.
// Platz für den zusätzlichen Eintrag (gemessen 320–1440 px, mit und ohne „Uhren“): 701–1023 px Schrift 12 px und 20 px Abstand wie am Handy
// (sonst rutschte die Navigation unter das Logo, der klebende Kopf wüchse von 85 auf 97 px); mit sechs Links (auch „Uhren“) dort 16 px,
// bis 1099 px 24 px Abstand. Am Handy (bis 700 px) steht „Lampen · Neu“ rechts in der Logo-Zeile, die übrigen Links darunter — so wird der Kopf nicht
// höher als vorher (eine zusätzliche Zeile wären 44 px; nur zwischen ≈ 460 und 700 px, wo die Links bisher neben dem Logo Platz hatten,
// wird er 16 px höher).
const NEU_CSS = `
.neu{display:inline-block;margin-left:6px;padding:3px 6px;border:1px solid #a4532f;border-radius:2px;background:#a4532f;font:500 10px/1 var(--jost);letter-spacing:.1em;text-transform:uppercase;color:#fff;vertical-align:1px}
.nav .neu{clip-path:inset(-1px)}
@media (min-width:701px) and (max-width:1023px){.kopf .nav{column-gap:20px}.kopf .nav:has(>a:nth-of-type(6)){column-gap:16px}.kopf .nav a{font-size:12px;letter-spacing:.1em}}
@media (min-width:1024px) and (max-width:1099px){.kopf .nav:has(>a:nth-of-type(6)){column-gap:24px}}
@media (max-width:700px){.kopf-in{position:relative}.kopf .nav{flex-basis:100%}.kopf .nav>a[href="/lampen"]{position:absolute;top:2px;right:var(--rand)}}`;
const CSS = `
@font-face{font-family:'Jost';src:url(/fonts/jost-latin.woff2) format('woff2');font-weight:300 500;font-display:swap}
@font-face{font-family:'Inter';src:url(/fonts/inter-latin.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{color-scheme:light;--grund:#f6f3ee;--tinte:#1c1b19;--gedaempft:#6c675f;--band:#5e5951;--sek:#3a3834;--linie:#e3ddd2;--rahmen:#cfc7b9;--greige:#e6dccd;
  --jost:'Jost','Inter',system-ui,sans-serif;--inter:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--rand:40px}
*{box-sizing:border-box}
html{scroll-padding-top:100px}
body{margin:0;background:var(--grund);color:var(--tinte);font:400 15px/1.6 var(--inter)}
a{color:var(--tinte)}
:focus-visible{outline:2px solid var(--tinte);outline-offset:3px}
.skip{position:absolute;left:-999px;top:8px;background:#fff;padding:8px 14px;z-index:9}.skip:focus{left:8px}
.raster{max-width:calc(1360px + 2*var(--rand));margin:0 auto;padding:0 var(--rand)}
.kopf{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid var(--linie)}
.kopf-in{display:flex;align-items:center;justify-content:space-between;gap:24px;min-height:84px;flex-wrap:wrap}
.logo{display:inline-flex;align-items:center;gap:12px;color:var(--tinte);text-decoration:none}
.logo svg{width:17px;height:22px;fill:var(--tinte)}
.logo span{font:400 28px/1 var(--jost)}
.nav{display:flex;align-items:center;flex-wrap:wrap;gap:6px 36px}
.nav a{display:inline-flex;align-items:center;min-height:44px;font:500 13px/1 var(--jost);letter-spacing:.16em;text-transform:uppercase;text-decoration:none;color:var(--tinte)}
.nav a:hover,.nav a[aria-current]{text-decoration:underline;text-underline-offset:8px;text-decoration-thickness:1px}
.eyebrow{font:500 12px/1.4 var(--jost);letter-spacing:.22em;text-transform:uppercase;color:var(--band);margin:0 0 18px}
h1{font:300 clamp(44px,6.4vw,92px)/1 var(--jost);letter-spacing:-.02em;margin:0 0 28px}
h2{font:300 clamp(30px,3.2vw,46px)/1.1 var(--jost);letter-spacing:-.01em;margin:0 0 24px}
h3{font:400 22px/1.3 var(--jost);margin:0 0 10px}
p{margin:0 0 14px;color:var(--sek)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:0 36px;border:1px solid var(--tinte);border-radius:2px;
  font:500 13px/1.2 var(--jost);letter-spacing:.16em;text-transform:uppercase;text-decoration:none;cursor:pointer}
.btn-primaer{background:var(--tinte);color:#fff}.btn-primaer:hover{background:var(--sek);border-color:var(--sek)}
.btn-umriss{background:transparent;color:var(--tinte)}.btn-umriss:hover{background:var(--tinte);color:#fff}
.knopfreihe{display:flex;flex-wrap:wrap;gap:16px;margin-top:32px}
.abschnitt{padding:80px 0}
.weiss{background:#fff}
.fuss{background:#fff;border-top:1px solid var(--linie);padding:48px 0 32px;font-size:14px}
.fuss nav{display:flex;flex-wrap:wrap;gap:8px 28px;margin-bottom:20px}
.fuss nav a{text-decoration:none}.fuss nav a:hover{text-decoration:underline;text-underline-offset:4px}
.fuss p{font-size:13px;color:var(--gedaempft);margin:0}${NEU_CSS}
@media (max-width:1023px){:root{--rand:24px}.abschnitt{padding:64px 0}}
@media (max-width:700px){:root{--rand:20px}.kopf{position:static}.kopf-in{padding-block:12px;gap:8px 24px}.logo span{font-size:24px}
  .nav{gap:0 20px}.nav a{font-size:12px;letter-spacing:.1em}.nav .gross{display:none}.btn{width:100%;padding:0 20px}.abschnitt{padding:48px 0}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}`;

/**
 * Seitenrahmen (auch für die Produktseiten, lib/produktseiten.js). Optional: bild = { url (absolut), w, h, alt } fürs Teilen (og:image samt
 * Maßen, große Twitter-Karte; sonst das allgemeine og.jpg), ogTyp ('product' auf Produktseiten), navAktiv = Pfad, dessen Navigationspunkt
 * aria-current bekommt (Vorgabe: slug — die Produktseiten markieren „Beliebte Designs“ mit 'vasen'), robots = Inhalt von meta robots
 * (Vorgabe 'index, follow'; /uhren: 'noindex, follow').
 */
export function rahmen({ slug, titel, beschreibung, base, zeichen, jsonLd = '', css = '', inhalt, jahr, mitSets = true, bild = null, ogTyp = 'website', navAktiv = slug, robots = 'index, follow',
  kopf = '' }) {   // kopf (Lampen): zusätzliches Markup im <head> nach den Stilen (/lampen: lampen.css, Import-Map)
  const kanon = base ? `${base}/${slug}` : '';
  const ogBild = bild?.url ? `<meta property="og:image" content="${esc(bild.url)}">${bild.w > 0 && bild.h > 0 ? `
<meta property="og:image:width" content="${bild.w | 0}">
<meta property="og:image:height" content="${bild.h | 0}">` : ''}${bild.alt ? `
<meta property="og:image:alt" content="${esc(bild.alt)}">` : ''}
<meta name="twitter:card" content="summary_large_image">` : `<meta property="og:image" content="${esc(base)}/img/brand/og.jpg">`;
  const meta = kanon ? `
<link rel="canonical" href="${esc(kanon)}">
<meta property="og:type" content="${esc(ogTyp)}">
<meta property="og:site_name" content="formsam">
<meta property="og:locale" content="de_DE">
<meta property="og:url" content="${esc(kanon)}">
<meta property="og:title" content="${esc(titel)}">
<meta property="og:description" content="${esc(beschreibung)}">
${ogBild}` : '';
  const aktuell = (s) => (s === navAktiv ? ' aria-current="page"' : '');
  const zeichenSvg = zeichen ? `<svg viewBox="0 0 78.99 100" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="${esc(zeichen)}"/></svg>` : '';
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titel)}</title>
<meta name="description" content="${esc(beschreibung)}">
<meta name="robots" content="${esc(robots)}">${meta}
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="/img/brand/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/img/brand/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/img/icons/apple-touch-icon.png">
<link rel="preload" href="/fonts/jost-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}${css}</style>${kopf ? `\n${kopf}` : ''}${jsonLd ? `\n<script type="application/ld+json">${jsonLd}</script>` : ''}
</head>
<body>
<a class="skip" href="#inhalt">Zum Inhalt</a>
<header class="kopf">
<div class="raster kopf-in">
<a class="logo" href="/" aria-label="formsam – Startseite">${zeichenSvg}<span>formsam</span></a>
<nav class="nav" aria-label="Hauptnavigation">
<a href="/#gestalten">Vasen gestalten</a>
<a href="/vasen"${aktuell('vasen')}>Beliebte Designs</a>
${mitSets ? '<a class="gross" href="/#sets">Sets</a>\n' : ''}<a href="/lampen"${aktuell('lampen')}>Lampen <span class="neu">Neu</span></a>
<a href="/faq"${aktuell('faq')}>FAQ</a>
</nav>
</div>
</header>
<main id="inhalt">
${inhalt}
</main>
<footer class="fuss">
<div class="raster">
<nav aria-label="Rechtliches"><a href="/">Zum Shop</a><a href="/faq">Häufige Fragen</a><a href="/lampen"${aktuell('lampen')}>Lampenschirme <span class="neu">Neu</span></a><a href="/versand">Versand &amp; Zahlung</a><a href="/agb">AGB</a><a href="/datenschutz">Datenschutz</a><a href="/impressum">Impressum</a><a href="/widerruf">Widerrufsbelehrung</a><a href="/widerruf#widerrufen">Vertrag widerrufen</a></nav>
<p>© ${esc(jahr)} formsam</p>
</div>
</footer>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// /uhren — „Uhren – Coming soon“: ein wahrer Satz, „Gib mir Bescheid“ über das Anfrageformular, kein Bestellen. Szene nur Wand,
// Lichtstrahl und Sideboard (es gibt noch keine Uhren — nichts zeigen, was es nicht gibt). Nicht verlinkt (weder Kopf noch Fuß noch Suche)
// und noindex — die Adresse bleibt für geteilte Links und „Gib mir Bescheid“ (Anfrage-Anlass 'uhren').
// ---------------------------------------------------------------------------
const UHREN_CSS = `
.uhren{position:relative;display:flex;align-items:center;min-height:clamp(460px,52.8vw,760px);overflow:hidden;
  background:linear-gradient(90deg,#efe7db 0%,#e3d8c7 55%,#d3c5b1 100%)}
.uhren::before{content:'';position:absolute;inset:0 0 19% 0;pointer-events:none;clip-path:polygon(52% 0,80% 0,70% 100%,36% 100%);
  background:linear-gradient(180deg,rgba(255,255,255,.55) 0%,rgba(255,255,255,.22) 62%,rgba(255,255,255,0) 100%)}
.uhren::after{content:'';position:absolute;left:0;right:0;bottom:0;height:19%;pointer-events:none;
  background:linear-gradient(180deg,rgba(255,255,255,.3) 0,rgba(255,255,255,0) 2px),linear-gradient(180deg,#cdbda8 0%,#b8a68f 100%)}
.uhren .raster{position:relative;z-index:1;width:100%;padding-block:48px 160px}
.uhren-text{max-width:560px;margin-left:var(--rand)}
.uhren-text p.satz{font:400 18px/1.55 var(--inter);color:var(--sek);max-width:460px}
.uhren-text .hinweis{font-size:13px;color:var(--band);margin-top:20px}
@media (max-width:1023px){.uhren-text{margin-left:0}.uhren .raster{padding-bottom:130px}}
@media (max-width:700px){.uhren{min-height:0}.uhren::before{clip-path:polygon(62% 0,92% 0,86% 100%,52% 100%)}.uhren::after{height:56px}
  .uhren .raster{padding-block:40px 96px}.uhren-text p.satz{font-size:16px}}`;
export function uhrenSeite({ base = '', zeichen = '', jahr = new Date().getFullYear(), mitSets = true } = {}) {
  const inhalt = `<section class="uhren" aria-labelledby="uhren-titel">
<div class="raster">
<div class="uhren-text">
<p class="eyebrow">In Arbeit</p>
<h1 id="uhren-titel">Uhren.<br><span lang="en">Coming soon.</span></h1>
<p class="satz">${esc(UHREN_SATZ).replace('3D-Drucker', '<span style="white-space:nowrap">3D-Drucker</span>')}</p>
<p>Bestellen kannst du sie noch nicht. Auf Wunsch sagen wir dir Bescheid, sobald es sie gibt – deinen Wunsch heben wir dafür bis zu ${ANFRAGE_MONATE} Monate auf.</p>
<div class="knopfreihe"><a class="btn btn-primaer" href="${UHREN_BESCHEID}">Gib mir Bescheid</a><a class="btn btn-umriss" href="/#gestalten">Vasen gestalten</a></div>
<p class="hinweis">„Gib mir Bescheid“ öffnet das Anfrageformular im Shop. Deine Angaben nutzen wir nur dafür – mehr in der <a href="/datenschutz#anfrage">Datenschutzerklärung</a>.</p>
</div>
</div>
</section>`;
  return rahmen({ slug: 'uhren', titel: 'Uhren – Coming soon · formsam', beschreibung: `${UHREN_SATZ} Noch nicht bestellbar – auf Wunsch sagen wir dir Bescheid.`, base, zeichen, css: UHREN_CSS, inhalt, jahr, mitSets, robots: 'noindex, follow' });
}

// ---------------------------------------------------------------------------
// /faq — „So funktioniert es“ (drei Schritte aus content.json steps) und die häufigen Fragen (content.json faq), dazu FAQPage-JSON-LD.
// werte = { lieferzeit, liefergebiet, kontaktMail } wie im Shop (server.js: Lieferzeit inkl. „einzelne Farben länger“).
// ---------------------------------------------------------------------------
const FAQ_CSS = `
.faq-kopf{padding-block:72px 8px}
.faq-kopf p{max-width:640px;font-size:18px;line-height:1.55}
.schritte{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin:0;padding:0;list-style:none}
.schritte li{background:#fff;border:1px solid var(--linie);border-radius:2px;padding:32px}
.schritte .nr{display:block;font:300 40px/1 var(--jost);color:var(--gedaempft);margin-bottom:18px}
.fragen{max-width:880px}
.frage{padding:28px 0;border-top:1px solid var(--linie)}
.frage:last-child{border-bottom:1px solid var(--linie)}
.frage h3{font-size:22px;margin-bottom:12px}
.frage p{margin:0}
.noch{background:var(--greige)}
.noch p{max-width:640px}
@media (max-width:1023px){.schritte{grid-template-columns:1fr}}
@media (max-width:700px){.faq-kopf{padding-block:40px 0}.faq-kopf p{font-size:16px}.schritte li{padding:24px}.frage h3{font-size:19px}}`;
export function faqSeite({ faq = [], schritte = [], werte = {}, base = '', zeichen = '', jahr = new Date().getFullYear(), mitSets = true } = {}) {
  const fragen = (Array.isArray(faq) ? faq : []).filter((f) => f && typeof f.q === 'string' && typeof f.a === 'string');
  const steps = (Array.isArray(schritte) ? schritte : []).filter((s) => s && typeof s.title === 'string' && typeof s.text === 'string').slice(0, 3);
  const inhalt = `<div class="raster faq-kopf">
<p class="eyebrow">Hilfe</p>
<h1>Häufige Fragen</h1>
<p>Wie formsam funktioniert, wie lange die Lieferung dauert und was du bei deiner Vase beachten solltest.</p>
</div>
${steps.length ? `<section class="abschnitt" id="so-gehts" aria-labelledby="so-gehts-titel">
<div class="raster">
<h2 id="so-gehts-titel">So funktioniert es</h2>
<ol class="schritte">${steps.map((s, i) => `<li><span class="nr" aria-hidden="true">0${i + 1}</span><h3>${esc(s.title)}</h3><p>${faqHtml(s.text, werte)}</p></li>`).join('')}</ol>
</div>
</section>` : ''}
<section class="abschnitt weiss" id="fragen" aria-labelledby="fragen-titel">
<div class="raster">
<h2 id="fragen-titel">Fragen und Antworten</h2>
<div class="fragen">${fragen.map((f, i) => `<div class="frage" id="frage-${i + 1}"><h3>${esc(faqText(f.q, werte))}</h3><p>${faqHtml(f.a, werte)}</p></div>`).join('\n')}</div>
</div>
</section>
<section class="abschnitt noch" aria-labelledby="noch-titel">
<div class="raster">
<h2 id="noch-titel">Noch eine Frage?</h2>
<p>Andere Größe, Stückzahl, Farbe oder eine eigene Form: Schreib uns über das Anfrageformular${werte.kontaktMail ? ` oder an ${esc(werte.kontaktMail)}` : ''}.</p>
<div class="knopfreihe"><a class="btn btn-primaer" href="/#angebot">Individuelles Angebot anfragen</a><a class="btn btn-umriss" href="/#gestalten">Vasen gestalten</a></div>
</div>
</section>`;
  const ld = fragen.length ? JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', ...(base ? { '@id': `${base}/faq#fragen`, url: `${base}/faq` } : {}),
    mainEntity: fragen.map((f) => ({ '@type': 'Question', name: faqText(f.q, werte), acceptedAnswer: { '@type': 'Answer', text: faqText(f.a, werte) } })) }).replace(/</g, '\\u003c') : '';
  return rahmen({ slug: 'faq', titel: 'Häufige Fragen · formsam', beschreibung: 'So funktioniert formsam: Vase gestalten, bestellen, gedruckt geliefert – und Antworten zu Lieferzeit, Material, Pflege und Gravur.',
    base, zeichen, jsonLd: ld, css: FAQ_CSS, inhalt, jahr, mitSets });
}

/**
 * /llms.txt — Kurzbeschreibung des Shops für Sprachmodelle (Markdown nach llmstxt.org): nur wahre Angaben, alle Zahlen live aus den
 * Einstellungen und der Preisregel (server.js llmsDaten — dieselben Werte wie /api/pricing), mit Datum und dem Satz, dass der Shop
 * maßgeblich ist (Crawler speichern die Datei womöglich länger). Kein Aktionsname, Aktionspreise nur mit dem niedrigsten Preis der letzten
 * 30 Tage (§ 11 PAngV), keine Bewertungen, keine Herkunftsangabe. Text, nicht maskiert (text/plain). d:
 *   base, stand (Datum/Uhrzeit), anbieter { name, owner, city }, abPreis (ohne Aktion), hoeheCm, aktion null | { ab, ref | '' },
 *   groessenaufschlag (bool), aufpreise [Text], mengenrabatt, ust, versand, liefergebiet, lieferzeit, paypal (bool), mail, telefon,
 *   lampen null | { ab } (Lampenschirme bestellbar: „ab“-Preis als Text),
 *   produkte null | { vasen [{ name, pfad }], sets [{ name, anzahl, pfad }] } (Produktseiten, lib/produktseiten.js; ohne Preise — die stehen
 *   auf den Seiten und wechseln mit Aktionen)
 */
export function llmsText(d) {
  const b = d.base || '';
  const mdText = (t) => String(t ?? '').replace(/[\[\]\r\n]/g, ' ').replace(/\s+/g, ' ').trim();   // Linktext ohne Klammern und Umbrüche
  const anbieter = [d.anbieter?.name, d.anbieter?.owner, d.anbieter?.city].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
  const zeilen = [
    '# formsam',
    '',
    `> Vasen selbst gestalten: Im 3D-Konfigurator auf ${b}/ werden Form, Höhe, Breite, Oberfläche, Farbe und auf Wunsch eine Gravur gewählt; jede Vase wird nach der Bestellung einzeln aus PLA im 3D-Druck gefertigt.${d.lampen ? ` Lampenschirme für E27-Fassungen lassen sich auf ${b}/lampen genauso gestalten und bestellen.` : ''}`,
    '',
    anbieter ? `Anbieter: ${anbieter} (Impressum: ${b}/impressum).` : null,
    `Stand: ${d.stand} – maßgeblich sind die Angaben im Shop.`,
    '',
    '## Preise und Lieferung',
    '',
    d.abPreis ? `- Vasen ab ${d.abPreis} (Standardgröße ${d.hoeheCm} cm hoch, ohne Aufpreise)` : null,
    d.aktion ? (d.aktion.ref ? `- Zurzeit Aktionspreise: Vasen ab ${d.aktion.ab} (niedrigster Preis der letzten 30 Tage: ${d.aktion.ref})` : '- Zurzeit gibt es Aktionspreise – die aktuellen Preise stehen im Shop') : null,
    d.groessenaufschlag ? `- Größe: Bis zum Volumen einer ${d.hoeheCm} cm hohen Vase mit 100 % Breite kein Größenaufschlag, darüber anteilig für das zusätzliche Material; den genauen Preis zeigt der Konfigurator` : null,
    d.aufpreise?.length ? `- Aufpreise: ${d.aufpreise.join(', ')}` : null,
    d.mengenrabatt ? `- Mengenrabatt: ${d.mengenrabatt}` : null,
    d.lampen ? `- Lampenschirme ab ${d.lampen.ab} – der Preis hängt von Form, Größe und Oberfläche ab, einzelne Farben mit Aufpreis; kein Mengenrabatt` : null,
    d.ust ? `- Preise: ${d.ust}` : null,
    d.versand ? `- Versand: ${d.versand}` : null,
    d.liefergebiet ? `- Lieferung nach: ${d.liefergebiet}` : null,
    d.lieferzeit ? `- Lieferzeit: ${d.lieferzeit}` : null,
    `- Zahlung: Überweisung (Vorkasse)${d.paypal ? ' oder PayPal' : ''}`,
    '',
    '## Material und Pflege',
    '',
    '- Material: PLA, ein Kunststoff auf Pflanzenbasis; nicht spülmaschinengeeignet, nicht über 50 °C',
    '- Gedacht für Trockenblumen: imprägniert und in der Regel wasserfest, Wasserdichtigkeit wird nicht zugesagt; offene Muster (Voronoi) halten kein Wasser',
    '- Für frei gestaltete Formen wird keine Standfestigkeit zugesagt',
    d.lampen ? `- Lampenschirme: nur der Schirm, ohne Fassung und Leuchtmittel; nur LED-Leuchtmittel bis ${LAMPEN_LED_WATT} Watt, nur trockene Innenräume; PLA ist nicht flammhemmend und kann sich ab etwa 50 °C verformen` : null,
    '',
    '## Kontakt',
    '',
    d.mail ? `- E-Mail: ${d.mail}` : null,
    d.telefon ? `- Telefon: ${d.telefon}` : null,
    `- Individuelles Angebot (andere Größe, Stückzahl, Farbe, eigene Form): ${b}/#angebot`,
    '',
    ...(d.produkte ? [
      '## Fertige Entwürfe',
      '',
      `- [Alle Vasen und Sets mit Preis, Maßen und Lieferzeit](${b}/vasen)`,
      ...d.produkte.vasen.map((v) => `- [Vase ${mdText(v.name)}](${b}${v.pfad})`),
      ...d.produkte.sets.map((x) => `- [Set „${mdText(x.name)}“ (${x.anzahl} Vasen)](${b}${x.pfad})`),
      '',
    ] : []),
    '## Seiten',
    '',
    `- [Startseite mit 3D-Konfigurator](${b}/)`,
    d.lampen ? `- [Lampenschirme gestalten](${b}/lampen)` : null,
    `- [Häufige Fragen](${b}/faq)`,
    `- [Versand & Zahlung](${b}/versand)`,
    `- [AGB](${b}/agb)`,
    `- [Widerrufsbelehrung](${b}/widerruf)`,
    `- [Datenschutz](${b}/datenschutz)`,
    `- [Impressum](${b}/impressum)`,
    '',
  ].filter((x) => x != null);
  // Leerzeilen nicht doppelt (fehlt eine Zeile, bleibt ein Abschnitt trotzdem sauber)
  return zeilen.filter((x, i) => !(x === '' && zeilen[i - 1] === '')).join('\n') + '\n';
}
