// formsam — Produktseiten, vom Server geschrieben (SEO, Teilen, Besuch ohne JavaScript): /vasen (alle formsam-Entwürfe und Sets),
// /vasen/<slug> (ein kuratierter Entwurf: Vase in genau dieser Gestaltung und Farbe) und /sets/<slug> (ein Set der Startseite) — im Look
// der Seiten /faq und /uhren (lib/seiten.js rahmen: Kopf, Fuß, Tokens). Reine Hilfen ohne Dateizugriff: server.js (Abschnitt
// „Produktseiten“) rechnet Preise, Lieferzeit, Maße und Adressen und reicht fertige Werte herein — Preise aus derselben Rechnung wie
// Warenkorb und Kasse (vaseDaten: priceItem und pricing.js), Maße aus dem 3D-Modell (lib/vasen-masse-worker.js).
// Pflichtangaben je Angebot: Endpreis mit Steuerhinweis, Versand (Link /versand), Lieferzeit, bei einem Streichpreis sichtbar der niedrigste
// Preis der letzten 30 Tage (§ 11 PAngV) und nie der Name einer Aktion; Hersteller (Art. 19 GPSR) und die Produkthinweise. Eine Farbe nur
// auf Anfrage: kein Bestellknopf und kein Offer im JSON-LD. KI-Bilder sind sichtbar gekennzeichnet, der echte Render steht zuerst.
// Alle Texte aus Einstellungen und Galerie laufen über esc(); JSON-LD wird mit \u003c maskiert.
'use strict';
import { rahmen } from './seiten.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ld = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/**
 * Adressteil aus einem Text: klein, ä→ae, ö→oe, ü→ue, ß→ss, Akzente weg, alles andere → „-“, höchstens 60 Zeichen (nicht mitten im
 * Bindestrich). „Twist Terrakotta“ → twist-terrakotta, „Matte White“ → matte-white. Leer bleibt leer.
 */
export function slugAus(t) {
  const s = String(t ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 60).replace(/-+$/, '');
}
/** Gültiger Adressteil (so, wie slugAus ihn bildet; mit angehängter Kennung höchstens 69 Zeichen) */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** mm → „18 cm“ bzw. „9,2 cm“ */
export const cm = (mm) => `${String(Math.round(mm) / 10).replace('.', ',')}\u00a0cm`;

// ---------------------------------------------------------------------------
// Stile: nur die Tokens und Klassen von lib/seiten.js (--grund, --tinte, --linie, Jost/Inter, .raster, .abschnitt, .btn …)
// Desktop: Die Infospalte (≈ 800 px hoch, gemessen 1440 px mit Aktion) bleibt neben den Bildern (≈ 1800 px) stehen — sticky unter dem Kopf
// (84 px + Linie, .kopf in lib/seiten.js) nur in Fenstern ab 940 px Höhe, in die sie ganz passt, und nicht mit aufgeklappter Preisaufstellung
// (sonst wäre ihr unteres Ende erst am Ende der Bilder zu sehen). Werden die Texte deutlich länger, die Schwelle neu messen.
// ---------------------------------------------------------------------------
export const PRODUKT_CSS = `
.brot{padding-block:28px 0}
.brot ol{display:flex;flex-wrap:wrap;gap:4px 10px;margin:0;padding:0;list-style:none;font:500 12px/1.4 var(--jost);letter-spacing:.14em;text-transform:uppercase;color:var(--band)}
.brot li+li::before{content:'›';margin-right:10px;color:var(--gedaempft)}
.brot a{color:var(--band);text-decoration:none}.brot a:hover{text-decoration:underline;text-underline-offset:4px}
.produkt{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:56px;align-items:start;padding-block:32px 80px}
.p-bilder{display:grid;gap:16px}
.p-bilder:focus-visible{outline:2px solid var(--tinte);outline-offset:4px}
.p-bild{position:relative;margin:0;background:#fff;border:1px solid var(--linie);border-radius:2px;overflow:hidden}
.p-bild img{display:block;width:100%;height:auto}
.p-render{display:flex;align-items:flex-end;justify-content:center;aspect-ratio:4/5;padding:9% 0 7%;background:linear-gradient(180deg,#f1ebe1 0%,#e9e0d2 78%,#ddd2c1 78%,#d5c8b5 100%)}
.p-render.p-gruppe{gap:2%;padding-inline:6%}.p-render.p-gruppe img{max-width:34%;min-width:0;flex:0 1 auto}
.p-render img{width:auto;height:100%;max-width:80%;object-fit:contain;filter:drop-shadow(0 18px 22px rgba(60,45,30,.18))}
.p-bild figcaption{padding:10px 14px;font-size:13px;color:var(--gedaempft);border-top:1px solid var(--linie);background:#fff}
.ki-tag{position:absolute;top:12px;right:12px;z-index:2;pointer-events:none;margin:0;padding:5px 9px;border-radius:999px;background:#211d18a3;color:#f4efe7;font:500 11px/1 var(--inter);letter-spacing:.03em;white-space:nowrap}
.p-text h1{margin-bottom:12px}
.p-unter{font-size:18px;line-height:1.5;margin-bottom:28px}
.p-preis{padding:24px 0;border-top:1px solid var(--linie);border-bottom:1px solid var(--linie)}
.p-betrag{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;margin:0 0 6px;color:var(--tinte)}
.p-betrag .preis{font:400 36px/1.1 var(--jost);letter-spacing:-.01em}
.p-betrag s{font-size:18px;color:var(--gedaempft)}
.p-klein{font-size:14px;margin:0 0 4px;color:var(--sek)}
.p-ref{font-size:14px;margin:0 0 8px;color:var(--tinte)}
.p-hinweis{background:var(--greige);padding:14px 16px;border-radius:2px;font-size:14px;margin:20px 0 0;color:var(--tinte)}
.p-text .knopfreihe{margin-top:28px}
.p-aufstellung{margin:28px 0 0;font-size:14px}
.p-aufstellung summary{cursor:pointer;font:500 13px/1.4 var(--jost);letter-spacing:.12em;text-transform:uppercase}
.p-aufstellung ul{margin:12px 0 0;padding:0;list-style:none}
.p-aufstellung li{display:flex;justify-content:space-between;gap:16px;padding:6px 0;border-bottom:1px solid var(--linie);color:var(--sek)}
.merkmale{display:grid;grid-template-columns:max-content 1fr;gap:10px 28px;margin:32px 0 0;font-size:15px}
.merkmale dt{color:var(--gedaempft)}.merkmale dd{margin:0;color:var(--tinte)}
.p-zwei{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:48px}
.p-zwei h2{font:400 22px/1.3 var(--jost);margin:0 0 12px}
.p-zwei ul{margin:0;padding-left:20px;color:var(--sek)}.p-zwei li{margin-bottom:10px}
.p-zwei address{font-style:normal;color:var(--sek)}
.karten{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:28px;margin:0;padding:0;list-style:none}
.karte{position:relative;display:flex;flex-direction:column;background:#fff;border:1px solid var(--linie);border-radius:2px;overflow:hidden}
.karte-bild{position:relative;display:block;aspect-ratio:4/5;overflow:hidden;background:#efe8dd}
.karte-bild img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover}
.karte-bild.render{background:linear-gradient(180deg,#f1ebe1 0%,#e9e0d2 80%,#ddd2c1 80%,#d5c8b5 100%)}
.karte-gruppe{display:flex;align-items:flex-end;justify-content:center;gap:3%;padding:9% 6% 6%}
.karte-bild.karte-gruppe img{position:static;width:auto;max-width:34%;padding:0;object-fit:contain;flex:0 1 auto;filter:drop-shadow(0 10px 12px rgba(60,45,30,.16))}
.karte-bild.render img{object-fit:contain;padding:9% 0 6%;filter:drop-shadow(0 12px 14px rgba(60,45,30,.16))}
.karte-text{display:flex;flex-direction:column;gap:4px;padding:18px 20px 22px}
.karte h2,.karte h3{font:400 24px/1.2 var(--jost);margin:0}
.karte h2 a,.karte h3 a{text-decoration:none}
.karte h2 a::after,.karte h3 a::after{content:'';position:absolute;inset:0}
.karte h2 a:hover,.karte h3 a:hover{text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:1px}
.karte p{margin:0;font-size:14px}
.karte .karte-preis{margin-top:8px;color:var(--tinte);font-size:16px}
.karte .karte-preis s{color:var(--gedaempft);font-size:14px;margin-left:6px}
.karte .karte-ref{font-size:12px;color:var(--sek)}
.karten-kopf{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:16px 32px;margin-bottom:36px}
.karten-kopf h2{margin:0}
.karten-kopf p{max-width:640px;margin:0;font-size:18px;line-height:1.55}
.liste-kopf{padding-block:56px 8px}
.abschnitt.liste{padding-top:40px}
.liste-kopf p{max-width:680px;font-size:18px;line-height:1.55}
.fussnote{font-size:13px;color:var(--gedaempft);margin-top:28px}
.set-vasen{margin:28px 0 0;padding:0;list-style:none;border-top:1px solid var(--linie)}
.set-vasen li{display:flex;align-items:center;gap:16px;padding:12px 0;border-bottom:1px solid var(--linie)}
.set-vasen img{width:56px;height:70px;object-fit:cover;border-radius:2px;background:#efe8dd;flex:none}
.set-vasen .sv-text{flex:1;min-width:0}.set-vasen .sv-text small{display:block;color:var(--gedaempft);font-size:13px}
.set-vasen .sv-preis{white-space:nowrap;color:var(--tinte)}
.set-vasen .sv-preis s{margin-left:6px;font-size:13px;color:var(--gedaempft)}
.set-vasen .sv-text small.sv-ref{color:var(--sek)}
.weg{padding-block:80px 120px}.weg p{max-width:620px;font-size:18px}
@media (min-width:1024px) and (min-height:940px){.produkt>.p-text{position:sticky;top:112px}.produkt>.p-text:has(details[open]){position:static}}
@media (max-width:1023px){.produkt{grid-template-columns:1fr;gap:28px;padding-block:20px 64px}
  .p-bilder{grid-auto-flow:column;grid-auto-columns:min(82%,460px);overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;padding-bottom:6px}
  .p-bilder:has(> :only-child){grid-auto-columns:min(100%,520px)}.p-bild{scroll-snap-align:start}.p-zwei{grid-template-columns:1fr;gap:32px}}
@media (max-width:700px){.p-render{aspect-ratio:1/1;padding-block:7% 5%}.p-bild>img{aspect-ratio:1/1;object-fit:cover;object-position:50% 35%}
  .p-bild figcaption{font-size:12px;padding:8px 12px}.p-text h1{margin-bottom:8px}.p-unter{margin-bottom:20px}
  .brot{padding-block:20px 0}.p-unter{font-size:16px}.p-betrag .preis{font-size:30px}.merkmale{grid-template-columns:1fr;gap:2px}.merkmale dd{margin-bottom:10px}
  .karten{grid-template-columns:1fr 1fr;gap:14px}.karte-text{padding:12px 12px 16px}.karte h2,.karte h3{font-size:19px}.karte p{font-size:13px}.liste-kopf{padding-block:36px 0}.liste-kopf p{font-size:16px}}
@media (max-width:339px){.karten{grid-template-columns:1fr}}`;

// ---------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------
function brotkrumen(liste) {
  return `<nav class="raster brot" aria-label="Brotkrumen"><ol>${liste.map((x, i) => (i < liste.length - 1
    ? `<li><a href="${esc(x.pfad)}">${esc(x.name)}</a></li>` : `<li aria-current="page">${esc(x.name)}</li>`)).join('')}</ol></nav>`;
}
/** Anbieter als Knoten im selben Graph (Hersteller und Verkäufer verweisen per @id darauf) — gleicher Typ wie #organisation der Startseite (OnlineStore, server.js startseiteJsonLd) */
const orgLd = (base, h) => ({ '@type': 'OnlineStore', '@id': `${base}/#organisation`, name: String(h?.name || 'formsam'), url: `${base}/` });
const brotLd = (base, liste) => ({ '@type': 'BreadcrumbList', itemListElement: liste.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: `${base}${x.pfad}` })) });
/** Bild einer Vase: { src, srcset?, w, h, alt, ki, render } → <figure> (Render auf heller Wand, KI-Bild mit Marke und Hinweis) */
function bildHTML(b, { erstes = false } = {}) {
  const lade = erstes ? 'fetchpriority="high"' : 'loading="lazy"';
  const img = `<img src="${esc(b.src)}"${b.srcset ? ` srcset="${esc(b.srcset)}"${b.sizes ? ` sizes="${esc(b.sizes)}"` : ''}` : ''} width="${b.w | 0}" height="${b.h | 0}" alt="${esc(b.alt)}" ${lade} decoding="async">`;
  if (b.render) return `<figure class="p-bild"><div class="p-render">${img}</div><figcaption>Ansicht aus dem 3D-Modell des Konfigurators</figcaption></figure>`;
  return `<figure class="p-bild">${img}${b.ki ? '<span class="ki-tag" aria-hidden="true">KI-Inszenierung</span>' : ''}${b.ki
    ? '<figcaption>KI-Inszenierung: Oberfläche und Details können abweichen, maßgeblich ist die 3D-Vorschau im Konfigurator.</figcaption>' : ''}</figure>`;
}
/** Bilderleiste: bis 1023 px ein waagrecht scrollender Streifen — mit mehr als einem Bild fokussierbar (Pfeiltasten, auch in Safari) */
const bilderLeiste = (inhalt, anzahl) => `<div class="p-bilder"${anzahl > 1 ? ' tabindex="0" role="region" aria-label="Bilder"' : ''}>${inhalt}</div>`;
/** Preisblock einer Vase (Werte von server.js produktDaten: alle Texte schon formatiert) */
function preisHTML(p, { klein = false } = {}) {
  if (!p) return '';
  if (klein) {
    return `<p class="karte-preis"><b>${esc(p.betrag)}</b>${p.ref ? `<s aria-hidden="true">${esc(p.ref)}</s>` : ''}</p>${p.ref ? `<p class="karte-ref">${esc(p.refText)}</p>` : ''}`;
  }
  return `<div class="p-preis">
<p class="p-betrag"><span class="preis">${esc(p.betrag)}</span>${p.ref ? ` <s aria-hidden="true">${esc(p.ref)}</s>` : ''}</p>
${p.ref ? `<p class="p-ref">${esc(p.refText)}${p.bis ? ` · Aktionspreis bis ${esc(p.bis)}` : ''}</p>\n` : ''}<p class="p-klein">${esc(p.ust)} · <a href="/versand">${esc(p.versandText)}</a></p>
<p class="p-klein">Lieferzeit: ${esc(p.lieferzeit)} – wir drucken jede Vase nach deiner Bestellung einzeln.</p>
</div>`;
}
function herstellerHTML(h) {
  if (!h) return '';
  const zeilen = [h.name, h.owner, h.street, [h.zip, h.city].filter(Boolean).join(' '), h.land].map((x) => String(x || '').trim()).filter(Boolean);
  return `<div><h2>Hersteller</h2>
<address>${zeilen.map(esc).join('<br>')}${h.email ? `<br>E-Mail: ${esc(h.email)}` : ''}</address>
<p class="p-klein" style="margin-top:12px">Mehr im <a href="/impressum">Impressum</a>.</p></div>`;
}
function hinweiseHTML(hinweise, hersteller) {
  return `<section class="abschnitt weiss" aria-labelledby="gut-titel">
<div class="raster p-zwei">
<div><h2 id="gut-titel">Gut zu wissen</h2>
<ul>${hinweise.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>
${herstellerHTML(hersteller)}
</div>
</section>`;
}
/** Karte einer Vase (Liste /vasen, „Weitere Entwürfe“): Preis nur, wenn bestellbar; sonst „Farbe nur auf Anfrage“ bzw. (gesperrt) „Derzeit nicht bestellbar“ */
function karteHTML(v, { ebene = 'h2' } = {}) {
  const b = v.karte;
  const bild = b ? `<span class="karte-bild${b.render ? ' render' : ''}"><img src="${esc(b.src)}" width="${b.w | 0}" height="${b.h | 0}" alt="" loading="lazy" decoding="async">${b.ki ? '<span class="ki-tag">KI-Inszenierung</span>' : ''}</span>` : '<span class="karte-bild" aria-hidden="true"></span>';
  return `<li class="karte">${bild}<div class="karte-text"><${ebene}><a href="${esc(v.pfad)}">${esc(v.titel)}</a></${ebene}>
<p>${esc([v.farbeName ? `in ${v.farbeName}` : '', v.beschreibung].filter(Boolean).join(' · '))}</p>
<p>${esc([cm(v.masse.h), v.masse.d ? `Ø ${cm(v.masse.d)}` : ''].filter(Boolean).join(' · '))}</p>
${v.preis ? preisHTML(v.preis, { klein: true }) : ''}${v.anfrage ? '<p class="karte-ref">Farbe nur auf Anfrage</p>' : v.gesperrt ? '<p class="karte-ref">Derzeit nicht bestellbar</p>' : ''}</div></li>`;
}

// ---------------------------------------------------------------------------
// /vasen/<slug>
// ---------------------------------------------------------------------------
/**
 * d (server.js vasenSeiteDaten): { base, zeichen, jahr, mitSets, pfad, id, code, codeText, titel, beschreibung, farbeName, form, oberflaeche,
 *   masse { h, d|null, o|null } (mm), preis { betrag, zahl, ref, refText, bis, bisIso, ust, versandText, versandZahl, lieferzeit } | null (nur,
 *   wenn bestellbar — sonst „Derzeit nicht bestellbar“ bzw. bei Farbe auf Anfrage „Preis auf Anfrage“),
 *   aufstellung [{ text, betrag }], bestellbar, anfrage, sperre, links { warenkorb, anpassen, anfrage }, bilder [...], hinweise [...],
 *   hersteller, sets [{ name, pfad }], weitere [Karten], liefergebietDE (bool), material }
 */
export function vaseSeite(d) {
  const base = d.base || '';
  const farbe = d.farbeName ? ` in ${d.farbeName}` : '';
  const titel = `${d.titel} – Vase${farbe}, ${cm(d.masse.h).replace('\u00a0', ' ')} · formsam`;
  const mass = [`${cm(d.masse.h)} hoch`, d.masse.d ? `Ø ${cm(d.masse.d)}` : ''].filter(Boolean).join(', ').replace(/\u00a0/g, ' ');
  const beschreibung = `${d.titel}${d.beschreibung ? `: ${d.beschreibung}` : ''}. Vase${farbe}, ${mass}, aus PLA – einzeln für dich im 3D-Druck gefertigt. ${d.bestellbar ? 'So bestellen oder im Konfigurator anpassen.' : 'Im Konfigurator anpassen.'}`;
  const brot = [{ name: 'Startseite', pfad: '/' }, { name: 'Vasen', pfad: '/vasen' }, { name: d.titel, pfad: d.pfad }];
  const knoepfe = d.bestellbar
    ? `<a class="btn btn-primaer" href="${esc(d.links.warenkorb)}">In den Warenkorb</a><a class="btn btn-umriss" href="${esc(d.links.anpassen)}">Im Konfigurator anpassen</a>`
    : d.anfrage
      ? `<a class="btn btn-primaer" href="${esc(d.links.anfrage)}">Farbe anfragen</a><a class="btn btn-umriss" href="${esc(d.links.anpassen)}">Im Konfigurator anpassen</a>`
      : `<a class="btn btn-primaer" href="${esc(d.links.anpassen)}">Im Konfigurator anpassen</a>`;
  const hinweis = d.anfrage
    ? `<p class="p-hinweis">${esc(d.farbeName || 'Diese Farbe')} gibt es gerade nur auf Anfrage – im Konfigurator kannst du dieselbe Form in einer bestellbaren Farbe gestalten.</p>`
    : !d.bestellbar ? `<p class="p-hinweis">${esc(d.sperre || 'Diesen Entwurf kannst du gerade so nicht bestellen.')} Im Konfigurator kannst du den Entwurf anpassen.</p>` : '';
  const merkmale = [
    ['Form', d.form], ['Oberfläche', d.oberflaeche], ['Höhe', `${cm(d.masse.h)} (${d.masse.h} mm)`],
    ...(d.masse.d ? [['Größte Breite', `Ø ${cm(d.masse.d)} (${d.masse.d} mm)`]] : []),
    ...(d.masse.o ? [['Öffnung', `Ø ${cm(d.masse.o)} (${d.masse.o} mm)`]] : []),
    ['Farbe', d.farbeName || '–'], ['Material', 'PLA, im 3D-Druck gefertigt'], ['Design-Code', d.codeText],
  ].filter(([, w]) => w);
  const inhalt = `${brotkrumen(brot)}
<section class="raster produkt" aria-labelledby="p-titel">
${bilderLeiste(d.bilder.map((b, i) => bildHTML(b, { erstes: i === 0 })).join('\n'), d.bilder.length)}
<div class="p-text">
<p class="eyebrow">formsam-Entwurf</p>
<h1 id="p-titel">${esc(d.titel)}</h1>
<p class="p-unter">${esc([`Vase${farbe}`, d.beschreibung].filter(Boolean).join(' · '))}</p>
${d.anfrage ? `<div class="p-preis"><p class="p-klein">Preis auf Anfrage – ${esc(d.farbeName || 'diese Farbe')} drucken wir gerade nur nach Absprache.</p></div>`
    : d.preis ? preisHTML(d.preis) : '<div class="p-preis"><p class="p-klein">Derzeit nicht bestellbar.</p></div>'}
${hinweis}
<div class="knopfreihe">${knoepfe}</div>
${!d.anfrage && d.aufstellung?.length ? `<details class="p-aufstellung"><summary>So setzt sich der Preis zusammen</summary><ul>${d.aufstellung.map((z) => `<li><span>${esc(z.text)}</span><span>${esc(z.betrag)}</span></li>`).join('')}</ul></details>` : ''}
<dl class="merkmale">${merkmale.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
${d.sets?.length ? `<p class="p-klein" style="margin-top:24px">Teil des Sets ${d.sets.map((s) => `<a href="${esc(s.pfad)}">${esc(s.name)}</a>`).join(', ')}.</p>` : ''}
</div>
</section>
${hinweiseHTML(d.hinweise, d.hersteller)}
${d.weitere?.length ? `<section class="abschnitt" aria-labelledby="weitere-titel">
<div class="raster">
<div class="karten-kopf"><h2 id="weitere-titel">Weitere Entwürfe</h2><a class="btn btn-umriss" href="/vasen">Alle Vasen</a></div>
<ul class="karten">${d.weitere.map((v) => karteHTML(v, { ebene: 'h3' })).join('\n')}</ul>
</div>
</section>` : ''}`;

  // JSON-LD: Brotkrumen + Product (Offer nur, wenn bestellbar — nie bei Farbe auf Anfrage; ohne Bewertungen und Rückgaberegel)
  const url = `${base}${d.pfad}`;
  const produkt = {
    '@type': 'Product', '@id': `${url}#produkt`, url, name: `${d.titel} – Vase${farbe}`, description: beschreibung, sku: d.code,
    brand: { '@type': 'Brand', name: 'formsam' }, manufacturer: { '@id': `${base}/#organisation` }, material: 'PLA', category: 'Vasen',
    ...(d.farbeName ? { color: d.farbeName } : {}),
    height: { '@type': 'QuantitativeValue', value: d.masse.h, unitCode: 'MMT' },
    ...(d.masse.d ? { width: { '@type': 'QuantitativeValue', value: d.masse.d, unitCode: 'MMT' } } : {}),
    image: d.bilder.map((b) => (/^https?:/.test(b.src) ? b.src : `${base}${b.src}`)),
  };
  if (d.bestellbar && d.preis) produkt.offers = offerLd(d.preis, url, base, d.liefergebietDE);
  const jsonLd = ld({ '@context': 'https://schema.org', '@graph': [brotLd(base, brot), produkt, orgLd(base, d.hersteller)] });
  const og = d.ogBild ? { url: /^https?:/.test(d.ogBild.src) ? d.ogBild.src : `${base}${d.ogBild.src}`, w: d.ogBild.w, h: d.ogBild.h, alt: d.ogBild.alt } : null;
  return rahmen({ slug: d.pfad.slice(1), titel, beschreibung, base, zeichen: d.zeichen, jsonLd, css: PRODUKT_CSS, inhalt, jahr: d.jahr || new Date().getFullYear(), mitSets: d.mitSets, bild: og, ogTyp: 'product', navAktiv: 'vasen' });
}
/** Offer: Preis als Text mit zwei Nachkommastellen (= Seite), auf Bestellung gefertigt, Versand nach Deutschland; priceValidUntil nur mit Aktion */
function offerLd(p, url, base, liefergebietDE) {
  return {
    '@type': 'Offer', url, price: p.zahl.toFixed(2), priceCurrency: 'EUR', availability: 'https://schema.org/MadeToOrder',
    itemCondition: 'https://schema.org/NewCondition', seller: { '@id': `${base}/#organisation` },
    ...(p.bisIso ? { priceValidUntil: p.bisIso } : {}),
    ...(liefergebietDE ? { shippingDetails: { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: p.versandZahl, currency: 'EUR' },
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'DE' } } } : {}),
  };
}

// ---------------------------------------------------------------------------
// /vasen — alle formsam-Entwürfe (Reihenfolge wie auf der Startseite) und die Sets
// ---------------------------------------------------------------------------
/** d: { base, zeichen, jahr, mitSets, vasen [Karten wie karteHTML], sets [{ name, pfad, beschreibung, anzahl, preisText, bild }], kiFussnote } */
export function vasenListe(d) {
  const base = d.base || '';
  const brot = [{ name: 'Startseite', pfad: '/' }, { name: 'Vasen', pfad: '/vasen' }];
  const inhalt = `${brotkrumen(brot)}
<div class="raster liste-kopf">
<p class="eyebrow">formsam-Entwürfe</p>
<h1>Vasen</h1>
<p>Fertige Entwürfe zum Bestellen oder Anpassen. Wir drucken jede Vase nach deiner Bestellung einzeln aus PLA – Form, Oberfläche und Farbe kannst du im Konfigurator ändern.</p>
<div class="knopfreihe"><a class="btn btn-primaer" href="/#gestalten">Eigene Vase gestalten</a></div>
</div>
<section class="abschnitt liste" aria-label="Alle Entwürfe">
<div class="raster">
${d.vasen.length ? `<ul class="karten">${d.vasen.map((v) => karteHTML(v)).join('\n')}</ul>` : '<p>Gerade sind keine Entwürfe zu sehen – im Konfigurator kannst du deine eigene Vase gestalten.</p>'}
${d.kiFussnote ? '<p class="fussnote">Bilder mit „KI-Inszenierung“: KI-Inszenierungen der formsam-Entwürfe – Oberfläche und Details können abweichen, maßgeblich ist die 3D-Vorschau im Konfigurator.</p>' : ''}
<p class="fussnote">${d.ust === 'inkl. MwSt.' ? 'Alle Preise inkl. MwSt.' : 'Alle Preise sind Endpreise (keine USt. nach § 19 UStG)'}, ${esc(d.versandText.charAt(0).toLowerCase() + d.versandText.slice(1))} (<a href="/versand">Versand &amp; Zahlung</a>). Lieferzeit: ${esc(d.lieferzeit)}.</p>
</div>
</section>
${d.sets.length ? `<section class="abschnitt weiss" id="sets" aria-labelledby="sets-titel">
<div class="raster">
<div class="karten-kopf"><h2 id="sets-titel">Sets</h2><p>Zwei bis vier Vasen, die zusammenpassen.</p></div>
<ul class="karten">${d.sets.map((s) => `<li class="karte">${s.bild ? `<span class="karte-bild"><img src="${esc(s.bild.src)}" width="${s.bild.w | 0}" height="${s.bild.h | 0}" alt="" loading="lazy" decoding="async">${s.bild.ki ? '<span class="ki-tag">KI-Inszenierung</span>' : ''}</span>`
    : s.gruppe ? `<span class="karte-bild render karte-gruppe">${s.gruppe.map((g) => `<img src="${esc(g.src)}" width="${g.w | 0}" height="${g.h | 0}" alt="" style="height:${g.hoehe}%" loading="lazy" decoding="async">`).join('')}</span>` : ''}<div class="karte-text"><h3><a href="${esc(s.pfad)}">${esc(`Set „${s.name}“`)}</a></h3>
<p>${esc([s.beschreibung, `${s.anzahl} Vasen`].filter(Boolean).join(' · '))}</p>${s.preisText ? `<p class="karte-preis">${esc(s.preisText)}</p>` : ''}</div></li>`).join('\n')}</ul>
</div>
</section>` : ''}`;
  const jsonLd = ld({ '@context': 'https://schema.org', '@graph': [brotLd(base, brot), {
    '@type': 'CollectionPage', '@id': `${base}/vasen#seite`, url: `${base}/vasen`, name: 'Vasen von formsam',
    mainEntity: { '@type': 'ItemList', itemListElement: [...d.vasen, ...d.sets.map((s) => ({ pfad: s.pfad, titel: `Set „${s.name}“` }))].map((v, i) => ({ '@type': 'ListItem', position: i + 1, url: `${base}${v.pfad}`, name: v.titel })) },
  }] });
  return rahmen({ slug: 'vasen', titel: 'Vasen aus dem 3D-Drucker – fertige Entwürfe · formsam', beschreibung: 'Vasen von formsam: fertige Entwürfe zum Bestellen oder Anpassen, einzeln für dich im 3D-Druck aus PLA gefertigt – mit Preis, Maßen und Lieferzeit.',
    base, zeichen: d.zeichen, jsonLd, css: PRODUKT_CSS, inhalt, jahr: d.jahr || new Date().getFullYear(), mitSets: d.mitSets, navAktiv: 'vasen' });
}

// ---------------------------------------------------------------------------
// /sets/<slug>
// ---------------------------------------------------------------------------
/**
 * d: { base, zeichen, jahr, mitSets, pfad, id (Set-ID: „Set im Shop ansehen“ → /?set=<id>#sets klappt es auf), name, beschreibung,
 *   foto { src, srcset, w, h, alt } | null, vasen [{ titel, pfad, farbeName, merkmale, betrag, ref { ref, refText, bis } | null, bild }], preis { art: 'set'|'summe', setpreis, einzeln, ersparnis, zahl } | null, ust, versandText, lieferzeit, versandfrei, bestellbar,
 *   anfrage, hersteller, hinweise, liefergebietDE, versandZahl }
 */
export function setSeite(d) {
  const base = d.base || '';
  const brot = [{ name: 'Startseite', pfad: '/' }, { name: 'Vasen', pfad: '/vasen' }, { name: `Set „${d.name}“`, pfad: d.pfad }];
  const titelVasen = d.vasen.map((v) => v.titel).join(', ');
  const beschreibung = [`Set „${d.name}“ von formsam: ${titelVasen}.`, d.beschreibung ? String(d.beschreibung).trim().replace(/([^.!?])$/, '$1.') : '',
    'Jede Vase wird einzeln für dich im 3D-Druck aus PLA gefertigt.'].filter(Boolean).join(' ');
  const p = d.preis;
  // Aktion wie auf /vasen/<slug>: je Vase Streichpreis und 30-Tage-Satz; das Ende einmal am Preis (bei verschiedenen Enden je Vase)
  const mitRef = d.vasen.filter((v) => v.ref), enden = [...new Set(mitRef.map((v) => v.ref.bis).filter(Boolean))];
  const preisBlock = d.anfrage
    ? '<div class="p-preis"><p class="p-klein">Mindestens eine Farbe des Sets gibt es gerade nur auf Anfrage – den Preis nennen wir dir dann.</p></div>'
    : p && !d.bestellbar ? '<div class="p-preis"><p class="p-klein">Derzeit nicht bestellbar.</p></div>'
    : p ? `<div class="p-preis">
${p.art === 'set' ? `<p class="p-betrag"><span class="preis">${esc(p.setpreis)}</span></p><p class="p-ref">Setpreis · einzeln zusammen ${esc(p.einzeln)} · Du sparst ${esc(p.ersparnis)}</p>`
    : `<p class="p-betrag"><span class="preis">${esc(p.einzeln)}</span></p><p class="p-ref">zusammen für alle ${d.vasen.length} Vasen</p>`}
${enden.length === 1 ? `<p class="p-klein">${mitRef.length > 1 ? 'Aktionspreise' : 'Aktionspreis'} bis ${esc(enden[0])}</p>\n` : ''}<p class="p-klein">${esc(d.ust)} · <a href="/versand">${esc(d.versandfrei ? 'Versandkostenfrei' : d.versandText)}</a></p>
<p class="p-klein">Lieferzeit: ${esc(d.lieferzeit)} – wir drucken jede Vase nach deiner Bestellung einzeln.</p>
</div>` : '';
  const bild = d.foto
    ? `<figure class="p-bild"><img src="${esc(d.foto.src)}" srcset="${esc(d.foto.srcset)}" sizes="(max-width: 1023px) 100vw, 50vw" width="${d.foto.w | 0}" height="${d.foto.h | 0}" alt="${esc(d.foto.alt)}" fetchpriority="high" decoding="async"><span class="ki-tag" aria-hidden="true">KI-Inszenierung</span><figcaption>KI-Inszenierung: Oberfläche und Details können abweichen, maßgeblich ist die 3D-Vorschau. Pflanzen und Deko gehören nicht zum Set.</figcaption></figure>`
    : d.gruppe ? `<figure class="p-bild"><div class="p-render p-gruppe" role="img" aria-label="${esc(`Set „${d.name}“: ${titelVasen}`)}">${d.gruppe.map((g, i) => `<img src="${esc(g.src)}" srcset="${esc(g.srcset)}" width="${g.w | 0}" height="${g.h | 0}" alt="" style="height:${g.hoehe}%" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">`).join('')}</div><figcaption>Ansicht aus den 3D-Modellen des Konfigurators, maßstäblich</figcaption></figure>`
      : d.vasen.map((v, i) => (v.bild ? bildHTML(v.bild, { erstes: i === 0 }) : '')).join('\n');
  const bilderZahl = d.foto || d.gruppe ? 1 : d.vasen.filter((v) => v.bild).length;
  const inhalt = `${brotkrumen(brot)}
<section class="raster produkt" aria-labelledby="p-titel">
${bilderLeiste(bild, bilderZahl)}
<div class="p-text">
<p class="eyebrow">Set aus ${d.vasen.length} Vasen</p>
<h1 id="p-titel">${esc(`Set „${d.name}“`)}</h1>
${d.beschreibung ? `<p class="p-unter">${esc(d.beschreibung)}</p>` : ''}
${preisBlock}
<ul class="set-vasen">${d.vasen.map((v) => `<li>${v.mini ? `<img src="${esc(v.mini)}" alt="" width="56" height="70" loading="lazy" decoding="async">` : ''}<span class="sv-text"><a href="${esc(v.pfad)}">${esc(v.titel)}</a><small>${esc([v.farbeName, v.merkmale].filter(Boolean).join(' · '))}</small>${v.ref
    ? `<small class="sv-ref">${esc(v.ref.refText)}${enden.length > 1 && v.ref.bis ? ` · Aktionspreis bis ${esc(v.ref.bis)}` : ''}</small>` : ''}</span><span class="sv-preis">${esc(v.betrag || '')}${v.ref ? `<s aria-hidden="true">${esc(v.ref.ref)}</s>` : ''}</span></li>`).join('')}</ul>
<div class="knopfreihe"><a class="btn btn-primaer" href="${esc(d.id ? `/?set=${encodeURIComponent(d.id)}#sets` : '/#sets')}">Set im Shop ansehen</a><a class="btn btn-umriss" href="/vasen">Alle Vasen</a></div>
<p class="p-klein" style="margin-top:20px">Jede Vase ist ein eigener formsam-Entwurf – du kannst sie auch einzeln bestellen oder im Konfigurator anpassen.${p?.art === 'set' ? ' Den Setpreis rechnet der Warenkorb, solange alle Vasen des Sets unverändert darin liegen.' : ''}</p>
</div>
</section>
${hinweiseHTML(d.hinweise, d.hersteller)}`;
  const url = `${base}${d.pfad}`;
  const sammlung = {
    '@type': 'ProductCollection', '@id': `${url}#set`, url, name: `Set „${d.name}“`, description: beschreibung, brand: { '@type': 'Brand', name: 'formsam' },
    manufacturer: { '@id': `${base}/#organisation` }, material: 'PLA',
    // Vasen mit eigener Produktseite per @id, Kundenentwürfe im Set (nur /e/<id>, noindex) mit Namen
    includesObject: d.vasen.map((v) => ({ '@type': 'TypeAndQuantityNode', amountOfThisGood: 1,
      typeOfGood: v.produktSeite === false ? { '@type': 'Product', name: v.titel } : { '@id': `${base}${v.pfad}#produkt` } })),
    image: d.foto ? [`${base}${d.foto.src}`] : d.vasen.filter((v) => v.bild).map((v) => `${base}${v.bild.src}`),
  };
  if (d.bestellbar && p) sammlung.offers = offerLd({ zahl: p.zahl, versandZahl: d.versandZahl }, url, base, d.liefergebietDE);
  const jsonLd = ld({ '@context': 'https://schema.org', '@graph': [brotLd(base, brot), sammlung, orgLd(base, d.hersteller)] });
  const og = d.foto ? { url: `${base}${d.foto.src}`, w: d.foto.w, h: d.foto.h, alt: d.foto.alt } : null;
  return rahmen({ slug: d.pfad.slice(1), titel: `Set „${d.name}“ – ${d.vasen.length} Vasen · formsam`, beschreibung, base, zeichen: d.zeichen, jsonLd, css: PRODUKT_CSS, inhalt,
    jahr: d.jahr || new Date().getFullYear(), mitSets: d.mitSets, bild: og, ogTyp: 'product', navAktiv: 'vasen' });
}

// ---------------------------------------------------------------------------
// 410: Entwurf bzw. Set gibt es nicht mehr (Adresse war bekannt) — noindex, Weg zur Liste
// ---------------------------------------------------------------------------
export function wegSeite({ base = '', zeichen = '', jahr = new Date().getFullYear(), mitSets = true, pfad, set = false } = {}) {
  const inhalt = `<div class="raster weg">
<p class="eyebrow">Nicht mehr im Shop</p>
<h1>${set ? 'Dieses Set gibt es nicht mehr.' : 'Diesen Entwurf gibt es nicht mehr.'}</h1>
<p>${set ? 'Das Set haben wir aus dem Shop genommen.' : 'Den Entwurf haben wir aus dem Shop genommen.'} Andere Vasen findest du in der Übersicht – oder du gestaltest deine eigene im Konfigurator.</p>
<div class="knopfreihe"><a class="btn btn-primaer" href="/vasen">Alle Vasen</a><a class="btn btn-umriss" href="/#gestalten">Vase gestalten</a></div>
</div>`;
  return rahmen({ slug: String(pfad || '/vasen').slice(1), titel: `${set ? 'Set' : 'Entwurf'} nicht mehr verfügbar · formsam`, beschreibung: 'Dieser Entwurf ist nicht mehr im Shop.',
    base, zeichen, css: PRODUKT_CSS, inhalt, jahr, mitSets, navAktiv: 'vasen', robots: 'noindex, follow' });
}
