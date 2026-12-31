// formsam — E-Mail-Vorlagen (deutsch, ruhig, warm, knapp) im formsam-Look. Julian schreibt als „ich“.
// Jede Vorlage liefert { subject, text, html }. HTML ist E-Mail-tauglich: Tabellenlayout,
// Inline-CSS, max. 560 px, keine externen Fonts. Einziges Bild ist das Logo von der eigenen Domain
// (baseUrl/img/brand/formsam-mail.png) — ohne öffentliche Adresse steht die Wortmarke als Text. Alle Kundenstrings werden escaped.
//
//   Farben: Hintergrund #f4efe7 · Karte #fbf8f2 · Text #211d18 · Akzent #c86f4a (Text-Akzent #9e4f2c) · gedämpft #6b6257
// Lieferzeit, Fristbeginn und Zahlungsfrist kommen aus lib/lieferfrist.js — derselbe Wortlaut wie AGB § 7/§ 8 und Versandseite.
import { lieferzeitText, bestellLieferzeitText, fristBeginnKurz, ZAHLUNGSFRIST_TAGE, NACHFRIST_TAGE } from './lieferfrist.js';
// Produkthinweise und Wortlaut der gesonderten Vereinbarung (Kassen-Häkchen) aus einer Quelle — wie Rechnung und Kasse
import { produktHinweise, vereinbarteTexte } from './produkthinweise.js';
// Provisionssatz wie im Konto: bei gleichen Sätzen für Link und Galerie nur einmal genannt
import { provisionSatz } from './empfehlung.js';
import { setRabattText } from '../public/js/pricing.js';
import { lampenTitel, lampenMasse, lampenDetails, LAMPEN_HINWEIS_KURZ } from '../public/js/lampen-produkt.js';
export { lieferzeitText, bestellLieferzeitText, fristBeginnKurz, ZAHLUNGSFRIST_TAGE, NACHFRIST_TAGE };

const BG = '#f4efe7', CARD = '#fbf8f2', INK = '#211d18', SOFT = '#6b6257', ACCENT = '#c86f4a', ACCENT_TEXT = '#9e4f2c', LINE = '#e6ddd0';
const SANS = "Helvetica,Arial,sans-serif";
const SERIF = "Fraunces,Georgia,'Times New Roman',serif";   // Fraunces nur, wenn lokal installiert — sonst Georgia
// Marke & Claim (immer klein geschrieben, ein Wort)
export const BRAND = 'formsam';
export const CLAIM = 'Sorgsam geformt. Auf dich zugeschnitten.';
// Rechtsseiten (Routen in server.js) — Links in der Fußzeile jeder Mail
export const LEGAL_LINKS = [['Impressum', '/impressum'], ['Datenschutz', '/datenschutz'], ['AGB', '/agb'], ['Widerruf', '/widerruf']];
const TZ = 'Europe/Berlin';   // Datum/Uhrzeit immer in deutscher Zeit, unabhängig von der Server-Zeitzone

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function money(v, settings) {
  const cur = settings?.pricing?.currency || 'EUR';
  return (Number(v) || 0).toLocaleString('de-DE', { style: 'currency', currency: cur });
}
const dateDE = (iso) => { const d = new Date(iso || Date.now()); return isNaN(d) ? '' : d.toLocaleDateString('de-DE', { timeZone: TZ }); };
/** „27. September 2026 um 14:28 Uhr“ (deutsche Zeit) — Eingangszeitpunkt in Bestätigungen */
export const dateTimeDE = (iso) => {
  const d = new Date(iso || Date.now());
  if (isNaN(d)) return '';
  return `${d.toLocaleDateString('de-DE', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' })} um ${d.toLocaleTimeString('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })} Uhr`;
};
// Anrede: Vorname = erstes Wort nach Anrede und Titeln („Frau Dr. Anna Schmidt“ → „Anna“). Bleibt nur ein Wort (Nachname), steht
// der Name, wie er eingegeben wurde („Hallo Frau Müller,“, „Hallo Familie Meier,“). Kein Name oder etwas, das nach Link/Adresse
// aussieht → „Hallo!“.
const ANREDE_RE = /^(herr|herrn|frau|fr\.?|hr\.?|familie|fam\.?|dr\.?(-ing\.?)?|prof\.?|dipl\.?-?\S*|ing\.?|mag\.?|h\.?\s?c\.?|mr\.?|mrs\.?|ms\.?)$/i;
// Zusatz zum Doktorgrad („Dr. phil.“, „Dr. rer. nat.“, „Dr. jur.“, „Dr. med. dent.“, „Dr. rer.nat.“, „Dr. med“): nur direkt nach „Dr.“
// bzw. einem weiteren Zusatz — mit Punkt (kurzes Wort, auch mit inneren Punkten) oder einer der bekannten klein geschriebenen
// Zusätze. „Phil Collins“, „Nat King“, „Med Ali“ und „Dr. Phil Meier“ behalten ihren Vornamen.
const grad = (w) => /^(med|rer|nat|phil)\.$/i.test(w) || /^(med|rer|nat|phil)$/.test(w) || /^(\p{Ll}{2,5}\.)+$/u.test(w);
const istTitel = (w, i, words) => ANREDE_RE.test(w) || (i > 0 && grad(w) && (/^dr\.?$/i.test(words[i - 1]) || grad(words[i - 1])));
function anredeName(name) {
  const s = String(name || '').replace(/\b(dr|prof|hr|fr|fam)\.(?=\p{L})/giu, '$1. ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!s) return '';
  const words = s.split(' ');
  const rest = words.filter((w, i) => !(istTitel(w, i, words) && words.slice(0, i).every((x, j) => istTitel(x, j, words))));
  if (!rest.length) return '';
  const n = rest.length === 1 && rest.length < words.length ? s : rest[0];
  // Nur, was wie ein Name aussieht (Buchstaben, Bindestrich, Apostroph, Punkt) — kein Link, keine Domain, keine Satzzeichen-Tricks
  // (z. B. „Gewinn⠀abholen:⠀phish.example/preis“ mit U+2800 statt Leerzeichen); sonst „Hallo!“
  return n.split(' ').every((w) => /^\p{L}[\p{L}\p{M}'’.-]*$/u.test(w)) ? n : '';
}
const firstName = (name) => anredeName(name) || 'du';
const greeting = (name) => { const f = anredeName(name); return f ? `Hallo ${f},` : 'Hallo!'; };
/** Text-Fassung eines HTML-Satzes aus den Vorlagen: Tags weg, <br> → Zeilenumbruch, Entities zurück (sonst „&amp;“ im Text-Teil) */
function htmlText(h) {
  return String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&zwnj;/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
/** „ %“ in HTML nicht allein umbrechen lassen („Mengenrabatt −10 %“ auf dem Handy) */
const nbspPct = (html) => String(html).replace(/ %/g, '&nbsp;%');

// Bezeichnungen (Spiegel von geometry.js — Mails laufen ohne Browser-Module)
const PRODUCT_LABEL = { vase: 'Vase', eierbecher: 'Eierbecher' };   // Lampenschirme: lampenTitel()
const istLampe = (l) => l?.product === 'lampe';
const PRESET_LABEL = {
  flasche: 'Flasche', kugel: 'Kugel', tropfen: 'Tropfen', zylinder: 'Zylinder', kurve: 'Kurve',
  kelch: 'Kelch', schale: 'Schale', tulpe: 'Tulpe', eigene: 'Eigene Form',
};
const PATTERN_LABEL = {
  glatt: 'Glatt', rippen: 'Rippen', wellen: 'Wellen', lamellen: 'Lamellen', zickzack: 'Zickzack',
  querwellen: 'Querwellen', gehaemmert: 'Gehämmert', skelett: 'Voronoi', koralle: 'Fjordwelle',
};
const TEXT_STYLE_LABEL = { gestanzt: 'gestanzt', gepraegt: 'geprägt', gehaemmert: 'gehämmert', kissen: 'Kissen', farbe: 'Farbschrift' };
const FONT_LABEL = {
  helvetiker: 'Modern', optimer: 'Soft', gentilis: 'Fein', droid_sans: 'Kräftig', droid_serif: 'Klassisch', marcellus: 'Edel', greatvibes: 'Kalligrafie',
};
const PAYMENT_LABEL = { paypal: 'PayPal', vorkasse: 'Vorkasse (Überweisung)' };
// Oberer Rand (config.rim) — „glatt“ ist der Standard und wird nicht genannt
export const RIM_LABELS = { glatt: 'Glatter Rand', muster: 'Musterkante', wulst: 'Wulstrand' };

// Aktionen: Geltungsbereich (produkte 'alle'|'eierbecher'|'vase', muster = Liste der Muster-Keys, leer = alle Oberflächen)
const AKTION_PRODUKT_LABEL = { vase: 'Vasen', eierbecher: 'Eierbecher' };
/**
 * Geltungsbereich einer Aktion als Text — Server (Rechnung, CSV, Mail) und Client (pricing.js) formulieren identisch:
 * „auf alles“ · „auf Vasen“ · „auf Gehämmert“ · „auf Vasen mit Gehämmert“ · „auf Rippen, Wellen und Lamellen“
 * (bis 3 Oberflächen ausgeschrieben, ab 4: „auf 4 Oberflächen“; mit Produkt: „auf Eierbecher mit Rippen oder Wellen“).
 * Unbekannte Muster-Keys zählen nicht; sind alle Oberflächen gewählt, gilt die Aktion für alle. Lampenschirme nehmen an Aktionen nicht
 * teil: ohneLampen = true (Bestellung mit Schirm) schreibt „auf alles außer Lampenschirmen“ statt „auf alles“.
 */
export function aktionScopeLabel(a, ohneLampen = false) {
  const prod = AKTION_PRODUKT_LABEL[a?.produkte] || '';
  const raw = Array.isArray(a?.muster) ? a.muster : (typeof a?.muster === 'string' && a.muster ? [a.muster] : []);
  const keys = Object.keys(PATTERN_LABEL).filter((k) => raw.includes(k));
  const names = keys.length >= Object.keys(PATTERN_LABEL).length ? [] : keys.map((k) => PATTERN_LABEL[k]);
  let flaechen = '';
  if (names.length >= 4) flaechen = `${names.length} Oberflächen`;
  else if (names.length === 1) flaechen = names[0];
  else if (names.length) flaechen = `${names.slice(0, -1).join(', ')} ${prod ? 'oder' : 'und'} ${names[names.length - 1]}`;
  if (prod && flaechen) return `auf ${prod} mit ${flaechen}`;
  if (prod) return `auf ${prod}`;
  if (flaechen) return `auf ${flaechen}`;
  return ohneLampen ? 'auf alles außer Lampenschirmen' : 'auf alles';
}
/**
 * Set-Rabatte einer Bestellung (order.sets, Admin → Startseite → Sets) → [{ label: 'Set-Rabatt „Trio“ (2×)', off }] — eine Zeile je Set
 * zwischen Zwischensumme und Gutschein (Rechnung, Mails, Admin); leer bei Bestellungen ohne Set-Rabatt
 */
export function setRabattZeilen(order) {
  return (Array.isArray(order?.sets) ? order.sets : []).filter((x) => x && Number(x.off) > 0)
    .map((x) => ({ label: setRabattText(x), off: Math.round(Number(x.off) * 100) / 100 }));
}
/** Betroffene Aktionen einer Bestellung: order.aktionen (mehrere) — ältere Bestellungen kennen nur order.aktion (eine) */
export function orderAktionen(order) {
  if (Array.isArray(order?.aktionen) && order.aktionen.length) return order.aktionen.filter((a) => a && typeof a === 'object');
  return order?.aktion && typeof order.aktion === 'object' ? [order.aktion] : [];
}

// Reklamation (order.reklamation): Status und Art der Erledigung — Labels für Admin, Konto, CSV und Mails
export const REKLA_STATUS = {
  offen: 'Reklamation offen', ruecksendung: 'Rücksendung erwartet', eingegangen: 'Ware eingegangen',
  erledigt: 'Erledigt', abgelehnt: 'Abgelehnt',
};
export const REKLA_ART = {
  nachdruck: 'Nachdruck', gutschein: 'Gutschrift als Gutschein-Code',
  ueberweisung: 'Erstattung per Überweisung', paypal: 'Erstattung per PayPal',
};
export const REKLA_PHASES = ['angelegt', 'eingegangen', 'erledigt', 'abgelehnt'];

// Paketverfolgung je Versender
export const CARRIERS = {
  dhl: { label: 'DHL', url: (n) => `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${encodeURIComponent(n)}` },
  hermes: { label: 'Hermes', url: (n) => `https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#${encodeURIComponent(n)}` },
  dpd: { label: 'DPD', url: (n) => `https://tracking.dpd.de/status/de_DE/parcel/${encodeURIComponent(n)}` },
  gls: { label: 'GLS', url: (n) => `https://gls-group.eu/DE/de/paketverfolgung?match=${encodeURIComponent(n)}` },
  post: { label: 'Deutsche Post', url: (n) => `https://www.deutschepost.de/de/s/sendungsverfolgung.html?piececode=${encodeURIComponent(n)}` },
  sonstige: { label: '', url: null },
};
export function trackingUrl(carrier, trackingNo) {
  const c = CARRIERS[String(carrier || '').toLowerCase()];
  const n = String(trackingNo || '').trim();
  return c && c.url && n ? c.url(n) : '';
}
export function carrierLabel(carrier) {
  return CARRIERS[String(carrier || '').toLowerCase()]?.label || '';
}

// Status-Mails (neu bekommt keine Status-Mail — dafür gibt es die Bestellbestätigung)
export const STATUS_MAIL = {
  bezahlt: { label: 'Zahlung eingegangen', subjectSuffix: '– Zahlung eingegangen, dein Druck startet' },
  'im-druck': { label: 'Im Druck', subjectSuffix: 'liegt gerade auf dem Druckbett' },
  gedruckt: { label: 'Fertig gedruckt', subjectSuffix: 'ist fertig gedruckt und geht in den Versand' },
  versendet: { label: 'Versendet', subjectSuffix: 'ist unterwegs zu dir' },
  storniert: { label: 'Storniert', subjectSuffix: 'wurde storniert' },
  abgeschlossen: { label: 'Abgeschlossen', subjectSuffix: '– danke dir!' },
};
export const statusMailAllowed = (status) => Object.prototype.hasOwnProperty.call(STATUS_MAIL, String(status || ''));

// ---------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------
/**
 * Beschreibung einer Bestellzeile als Teile (für „ · “-Verkettung). Farbschrift: Schriftfarbe mit Namen — l.textColorName (neue
 * Bestellungen), sonst über settings.colors (ältere Bestellungen), nie die interne Kennung. Lampenschirme: Form, Maße und Einstellungen
 * aus lampen-produkt.js, Farbe und der Hinweis „nur Schirm …“.
 */
export function lineParts(l, settings) {
  const c = l?.config || {};
  if (istLampe(l)) return [lampenTitel(c), lampenMasse(c), ...lampenDetails(c), l.colorName || '', LAMPEN_HINWEIS_KURZ].filter(Boolean);
  const parts = [
    `${PRODUCT_LABEL[l?.product] || 'Unikat'} „${PRESET_LABEL[c.preset] || c.preset || 'Form'}“`,
    PATTERN_LABEL[c.pattern] || c.pattern || 'Glatt',
    c.height ? `${c.height} mm` : '',
    l?.colorName || '',
  ];
  const text = String(c.text || '').trim();
  if (text) {
    const style = TEXT_STYLE_LABEL[c.textStyle] || '';
    const font = FONT_LABEL[c.font] || '';
    const color = c.textStyle === 'farbe' ? (l.textColorName || (settings?.colors || []).find((x) => x && x.id === c.textColor)?.name || '') : '';
    const extra = [style, font ? `Schrift ${font}` : '', color ? `Schriftfarbe ${color}` : ''].filter(Boolean).join(', ');
    parts.push(`Gravur „${text}“${extra ? ` (${extra})` : ''}`);
  }
  if (c.rim && c.rim !== 'glatt' && RIM_LABELS[c.rim]) parts.push(RIM_LABELS[c.rim]);
  if (l?.saucer) parts.push('mit Untersetzer');
  if (l?.code) parts.push(`Design-Code ${l.code}`);
  return parts.filter(Boolean);
}

/**
 * Aufpreise einer Bestellzeile aus l.parts (vom Server: priceItem), nur Teile > 0 — Gravur, Muster, Farbschrift, Farbe.
 * Untersetzer und Größe stehen schon in der Bezeichnung bzw. im Einzelpreis und werden nicht doppelt ausgewiesen.
 * Ältere Bestellungen ohne parts liefern eine leere Liste. Wird auch von Rechnung und CSV-Label (server.js) genutzt.
 */
export function surchargeList(l) {
  const parts = l?.parts;
  if (!parts || typeof parts !== 'object') return [];
  const c = l?.config || {};
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  return [
    { key: 'gravur', label: 'Gravur', value: num(parts.gravur) },
    { key: 'muster', label: PATTERN_LABEL[c.pattern] || 'Muster', value: num(parts.muster) },
    { key: 'farbschrift', label: 'Farbschrift', value: num(parts.farbschrift) },
    { key: 'farbe', label: 'Farbe', value: num(parts.farbe) },
  ].filter((x) => x.value > 0);
}
/** „inkl. Aufpreise: Lamellen 3,00 €, Farbschrift 2,00 €, Farbe 1,00 €“ — leer, wenn keine Aufpreise */
export function surchargeText(l, settings) {
  const list = surchargeList(l);
  return list.length ? `inkl. Aufpreise: ${list.map((x) => `${x.label} ${money(x.value, settings)}`).join(', ')}` : '';
}
/**
 * Aktionszeile einer Position: „Normalpreis 24,90 € · Aktion −16 % (Sommer-Sale)“ — nur wenn die Zeile mit aktionProzent > 0 bestellt wurde
 * („Normalpreis“ statt „UVP“: formsam ist selbst Hersteller, eine unverbindliche Preisempfehlung Dritter gibt es nicht)
 * (l.uvp = Stückpreis vor der Aktion, l.unit = reduzierter Einzelpreis, l.aktionName = Name der Aktion, die für diese Zeile galt —
 * bei mehreren gleichzeitigen Aktionen je Zeile verschieden). Ältere Bestellungen ohne die Felder: leer bzw. ohne Namen.
 * Bestellungen mit l.aktionRef (Bezugspreis der Kasse): „Aktionspreis (Name): −6 % gegenüber dem niedrigsten Preis der letzten
 * 30 Tage (für 2 Stück: 42,34 €)“ bzw. nur „Aktionspreis (Name)“ — ohne „Normalpreis“. Wird auch von der Rechnung (server.js) genutzt.
 */
export function aktionText(l, settings) {
  const p = Math.round(Number(l?.aktionProzent) || 0);
  if (p <= 0) return '';
  const uvp = Number(l?.uvp);
  const name = String(l?.aktionName || '').trim();
  // Bestellungen mit Bezugspreis (server.js aktionsBezug, Feld aktionRef auch als null): wie die Kasse — Prozent nur gegenüber dem
  // niedrigsten Preis der letzten 30 Tage (§ 11 PAngV), ohne gültigen Bezugspreis nur „Aktionspreis (Name)“
  if (l && Object.prototype.hasOwnProperty.call(l, 'aktionRef')) {
    const r = l.aktionRef;
    const basis = `Aktionspreis${name ? ` (${name})` : ''}`;
    if (!r || !(Number(r.preis) > 0) || !(Math.round(Number(r.prozent)) >= 1)) return basis;
    const qty = Math.round(Number(l.qty) || 1);
    return `${basis}: −${Math.round(Number(r.prozent))} % gegenüber dem niedrigsten Preis der letzten 30 Tage (${qty > 1 ? `für ${qty} Stück: ` : ''}${money(Number(r.preis), settings)})`;
  }
  return `${Number.isFinite(uvp) && uvp > 0 ? `Normalpreis ${money(uvp, settings)} · ` : ''}Aktion −${p} %${name ? ` (${name})` : ''}`;
}
/**
 * Ersparnis-Zeilen unter den Summen, eine je betroffener Aktion (order.aktionen, ältere Bestellungen: order.aktion):
 * [{ id, label: 'Aktion „Gehämmert-Woche“ −30 % auf Gehämmert: Ersparnis', value: '−7,47 €' }] — leer ohne Aktion; mit ersparnisRef
 * (neue Bestellungen) „…: Ersparnis gegenüber dem niedrigsten Preis der letzten 30 Tage“, nur Zeilen mit Bezugspreis.
 * Der Geltungsbereich steht nur bei Einträgen, die ihn kennen (produkte/muster); ältere Bestellungen zeigen die Zeile ohne.
 */
export function aktionSummary(order, settings) {
  return orderAktionen(order).map((a) => {
    const pct = Math.round(Number(a.prozent) || 0);
    const scope = a.produkte !== undefined || a.muster !== undefined ? ` ${aktionScopeLabel(a, (order?.lines || []).some(istLampe))}` : '';
    // Bestellungen mit Bezugspreis (ersparnisRef/prozentOk, server.js aktionsBezug): dieselben Zahlen wie die Kasse — Ersparnis gegenüber
    // dem niedrigsten Preis der letzten 30 Tage, die Prozentzahl der Aktion nur, wenn sie für ihren ganzen Geltungsbereich stimmt
    if (Object.prototype.hasOwnProperty.call(a, 'ersparnisRef')) {
      const e = Math.round((Number(a.ersparnisRef) || 0) * 100) / 100;
      if (e <= 0) return null;
      return { id: a.id ?? null, label: `Aktion „${String(a.name || '').trim()}“${a.prozentOk === true && pct > 0 ? ` −${pct} %` : ''}${scope}: Ersparnis gegenüber dem niedrigsten Preis der letzten 30 Tage`, value: `−${money(e, settings)}` };
    }
    const ersparnis = Math.round((Number(a.ersparnis) || 0) * 100) / 100;
    if (ersparnis <= 0) return null;
    return { id: a.id ?? null, label: `Aktion „${String(a.name || '').trim()}“${pct > 0 ? ` −${pct} %` : ''}${scope}: Ersparnis`, value: `−${money(ersparnis, settings)}` };
  }).filter(Boolean);
}

const p = (html, extra = '') => `<p style="margin:0 0 12px;${extra}">${html}</p>`;
const h2 = (txt) => `<h2 style="margin:22px 0 8px;font-family:${SERIF};font-weight:normal;font-size:18px;line-height:1.3;color:${INK};">${esc(txt)}</h2>`;
const small = (html) => `<p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:${SOFT};">${html}</p>`;
const box = (html) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 14px;"><tr><td style="background:${BG};border-radius:12px;padding:14px 16px;font-family:${SANS};font-size:14px;line-height:1.55;color:${INK};">${html}</td></tr></table>`;
const link = (href, label) => `<a href="${esc(href)}" style="color:${ACCENT_TEXT};text-decoration:underline;">${esc(label)}</a>`;
/** Zweispaltige Angaben (Bezeichnung · Wert) für Boxen — Werte werden escaped, Zeilenumbrüche bleiben */
const kvTable = (rows) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:2px 0 0;">` +
  rows.map(([k, v]) => `<tr><td style="padding:3px 14px 3px 0;color:${SOFT};font-size:13px;vertical-align:top;white-space:nowrap;">${esc(k)}</td><td style="padding:3px 0;font-size:14px;vertical-align:top;">${esc(v).replace(/\r?\n/g, '<br>')}</td></tr>`).join('') + `</table>`;
// Innenabstand liegt auf dem <td>, nicht auf dem <a> — Outlook (Word-Engine) ignoriert padding/display auf Links
export function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 18px;"><tr><td style="background:${ACCENT};border-radius:999px;padding:12px 24px;">` +
    `<a href="${esc(href)}" style="display:inline-block;font-family:${SANS};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table>`;
}
// Preheader-Auffüllung: verhindert, dass Gmail/Apple Mail in der Posteingangs-Vorschau den Kopf-/Anredetext anhängen
const PREHEADER_PAD = '&zwnj;&nbsp;'.repeat(100);
/** Firmenname, Inhaber, Anschrift (Land nur außerhalb Deutschlands), E-Mail, Telefon — für Fußzeilen */
function companyLines(settings) {
  const co = settings?.company || {};
  const land = String(co.country || '').trim();
  const ort = [[co.zip, co.city].filter(Boolean).join(' '), land && land !== 'Deutschland' ? land : ''].filter(Boolean).join(', ');
  return [co.name || BRAND, co.owner, [co.street, ort].filter(Boolean).join(', '), co.email, co.phone]
    .map((x) => String(x || '').trim()).filter(Boolean);
}
/** Links nur mit echter Web-Adresse; das Logo-Bild nur, wenn die Adresse auch von außen erreichbar ist (nicht localhost) */
const isWeb = (baseUrl) => /^https?:\/\//i.test(String(baseUrl || ''));
const isPublicWeb = (baseUrl) => isWeb(baseUrl) && !/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(String(baseUrl));
/** Rechtslinks [Label, URL] für die Fußzeile — leer ohne Web-Adresse */
function legalLinks(baseUrl) {
  return isWeb(baseUrl) ? LEGAL_LINKS.map(([label, pfad]) => [label, `${baseUrl}${pfad}`]) : [];
}
/** Grußformel „Viele Grüße / Julian von formsam“ — Vorname aus company.owner; ohne Inhaber nur „formsam“ */
export function signoff(settings) {
  const vorname = String(settings?.company?.owner || '').trim().split(/\s+/)[0] || '';
  const wer = vorname ? `${vorname} von ${BRAND}` : BRAND;
  return { html: p(`Viele Grüße<br><span style="color:${ACCENT_TEXT};">${esc(wer)}</span>`), text: `Viele Grüße\n${wer}` };
}
/** Startseite (Konfigurator) */
function orderLink(baseUrl) { return `${baseUrl}/`; }
/** Startseite mit geöffnetem Konto (public/js/auth.js wertet ?konto aus; abgemeldet erscheint erst die Anmeldung) */
function kontoLink(baseUrl) { return `${baseUrl}/?konto`; }
/**
 * Link auf einen Beleg der Bestellung — mit ?k=<accessKey>, sobald die Bestellung einen Zugriffsschlüssel hat (ohne ihn
 * liefert der Server 404); ältere Bestellungen ohne Schlüssel wie bisher nur mit der Bestellnummer. Wie orderFileUrl() in server.js.
 */
function belegLink(baseUrl, order, file) {
  const u = `${baseUrl}/orders/${encodeURIComponent(order.orderId)}/${file}`;
  return order.accessKey ? `${u}?k=${encodeURIComponent(order.accessKey)}` : u;
}
function invoiceLink(baseUrl, order) { return belegLink(baseUrl, order, 'rechnung.html'); }
function creditNoteLink(baseUrl, order) { return belegLink(baseUrl, order, 'gutschrift.html'); }
/**
 * Knopf „zur Bestellung“: Bestellungen aus einem Kundenkonto (order.userId) → Konto; Gastbestellungen haben kein Konto → Rechnung
 * (Link mit Zugriffsschlüssel); ohne Rechnung (Kasse nie abgeschlossen) kein Knopf. → { href, label } | null
 */
function bestellKnopf(baseUrl, order) {
  if (order?.userId) return { href: kontoLink(baseUrl), label: 'Bestellung im Konto ansehen' };
  if (order?.invoiceNo) return { href: invoiceLink(baseUrl, order), label: 'Rechnung ansehen' };
  return null;
}
/**
 * Kleinunternehmer (§ 19 UStG) für diese Bestellung: Stand an der Bestellung, sobald es ihn gibt (order.kleinunternehmer bzw.
 * order.steuer.kleinunternehmer), sonst die Einstellung (Mails entstehen direkt nach der Rechnung, also mit demselben Stand)
 */
function istKleinunternehmer(order, settings) {
  if (typeof order?.kleinunternehmer === 'boolean') return order.kleinunternehmer;
  if (typeof order?.steuer?.kleinunternehmer === 'boolean') return order.steuer.kleinunternehmer;
  return !!settings?.company?.kleinunternehmer;
}
/** Preis-Hinweis unter dem Gesamtbetrag (wie Rechnung und AGB § 6) — „§ 19“ und „19 %“ mit geschütztem Leerzeichen */
export function steuerHinweis(order, settings) {
  const satz = Number(order?.steuer?.satz) > 0 ? Number(order.steuer.satz) : 19;
  return istKleinunternehmer(order, settings)
    ? 'Endpreise – nach §\u00a019 UStG (Kleinunternehmerregelung) wird keine Umsatzsteuer berechnet.'
    : `Alle Preise inkl. ${String(satz).replace('.', ',')}\u00a0% MwSt.`;
}
/** Nichts mehr zu zahlen (Guthaben/Gutschein deckt alles)? */
const nichtsZuZahlen = (order) => !(Math.round((Number(order?.total) || 0) * 100) > 0);
/**
 * Per PayPal bezahlt, aber PayPal prüft den Einzug noch (PENDING, order.paypalAusstehend) und der Admin hat ihn noch nicht als
 * eingegangen gebucht — die Kundschaft bekommt dann nie eine Überweisungsaufforderung, sondern „PayPal prüft deine Zahlung noch“
 */
export const paypalPrueft = (order) => order?.payment === 'paypal' && !!order.paypalAusstehend && order.paymentStatus !== 'bezahlt';
/** Hinweis für den Shop (Admin-Mail, Verlauf; Spiegel in public/js/admin/admin.js PAYPAL_PRUEFT) */
export const PAYPAL_PRUEFT_ADMIN = 'PayPal prüft die Zahlung noch – erst drucken, wenn sie in deinem PayPal-Konto als abgeschlossen steht, dann „Zahlung eingegangen“ markieren.';
/**
 * Guthaben (Gutschrift-Code) an der Bestellung — wie server.js guthabenDerBestellung: Kennzeichen am Gutschein der Bestellung,
 * bei älteren Bestellungen der gespeicherte Guthaben-Code. Guthaben ist eine Anrechnung wie eine Zahlung, kein Rabatt:
 * Gesamtbetrag ohne Abzug, danach „abzüglich Guthaben“ und „Zu zahlen“ (wie auf der Rechnung).
 */
function guthabenAnteil(order, settings) {
  const c = order?.coupon;
  if (!c || !(Number(c.off) > 0)) return 0;
  const gc = (settings?.coupons || []).find((x) => x && String(x.code || '').toUpperCase() === String(c.code || '').toUpperCase());
  return c.guthaben === true || (gc?.guthaben && gc.type === 'fixed') ? Math.round(Number(c.off) * 100) / 100 : 0;
}
/**
 * Betrag für Status-Mails: der Gesamtbetrag wie auf Rechnung und Stornorechnung (bei Guthaben vor dessen Abzug) und — bei
 * Guthaben — der damit beglichene Teil. → { label, wert, zusatz } (zusatz '' ohne Guthaben)
 */
function betragKurz(order, settings) {
  const guth = guthabenAnteil(order, settings);
  const gesamt = guth ? Math.round(((Number(order.total) || 0) + guth) * 100) / 100 : order.total;
  return {
    label: 'Gesamtbetrag', wert: money(gesamt, settings),
    zusatz: guth ? `davon ${money(guth, settings)} mit Guthaben ${String(order.coupon?.code || '').trim()} beglichen`.replace(/ {2,}/g, ' ') : '',
  };
}

/**
 * Grundlayout (Kopf mit Logo, Karte, Fußzeile mit Anbieter und Rechtslinks) — bodyHtml kommt in die Karte.
 * Kopf: Logo-Bild von der eigenen Domain (440 px, angezeigt 220 px), ohne öffentliche Adresse die Wortmarke als Text.
 */
export function renderLayout({ title, preheader = '', bodyHtml, settings, baseUrl }) {
  const foot = companyLines(settings);
  const links = legalLinks(baseUrl);
  const logo = isPublicWeb(baseUrl)
    ? `<img src="${esc(baseUrl)}/img/brand/formsam-mail.png" width="220" height="59" alt="${BRAND}" style="display:block;width:220px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;font-family:${SERIF};font-size:28px;color:${INK};">`
    : `<span style="font-family:${SERIF};font-size:30px;line-height:1.1;color:${INK};">${BRAND}</span>`;
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${BG};-webkit-text-size-adjust:100%;">
<div style="display:none!important;visibility:hidden;opacity:0;font-size:1px;line-height:1px;color:${BG};max-height:0;max-width:0;overflow:hidden;mso-hide:all;">${esc(preheader)}${PREHEADER_PAD}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG};">
<tr><td align="center" style="padding:28px 12px 32px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">
<tr><td style="padding:0 10px 16px;">${logo}<div style="margin-top:8px;font-family:${SANS};font-size:12px;letter-spacing:0.02em;color:${SOFT};">${esc(CLAIM)}</div></td></tr>
<tr><td style="background:${CARD};border-radius:18px;padding:30px 30px 24px;font-family:${SANS};font-size:15px;line-height:1.55;color:${INK};">
<h1 style="margin:0 0 16px;font-family:${SERIF};font-weight:normal;font-size:25px;line-height:1.25;color:${INK};">${esc(title)}</h1>
${bodyHtml}
</td></tr>
<tr><td style="padding:18px 12px 0;font-family:${SANS};font-size:12px;line-height:1.7;color:${SOFT};text-align:center;">
${foot.map(esc).join(' &nbsp;·&nbsp; ')}<br>
${links.length ? links.map(([label, href]) => `<a href="${esc(href)}" style="color:${SOFT};text-decoration:underline;">${esc(label)}</a>`).join(' &nbsp;·&nbsp; ') + '<br>' : ''}
Diese E-Mail kommt automatisch aus dem Shop von ${BRAND}${isWeb(baseUrl) ? ` &nbsp;·&nbsp; <a href="${esc(baseUrl)}/" style="color:${SOFT};">${esc(String(baseUrl).replace(/^https?:\/\//, ''))}</a>` : ''}
</td></tr>
</table></td></tr></table>
</body></html>`;
}
/** Textversion der Fußzeile: Anbieter, Rechtslinks, Shop-Adresse */
function textFooter(settings, baseUrl) {
  const links = legalLinks(baseUrl);
  return `\n\n— ${companyLines(settings).join(' · ')}` +
    (links.length ? `\n${links.map(([label, href]) => `${label}: ${href}`).join(' · ')}` : '') +
    (isWeb(baseUrl) ? `\n${baseUrl}/` : '');
}

/**
 * Bezeichnung des Abzugs: Guthaben (Gutschrift aus einer Reklamation, order.coupon.guthaben) ist eine Anrechnung von Geld der
 * Kundschaft, kein Rabatt — „Guthaben GS-…“; sonst „Gutschein CODE“
 */
const couponLabel = (order) => `${order.coupon?.guthaben ? 'Guthaben' : 'Gutschein'} ${order.coupon?.code || ''}`.trim();
/** Positionsliste + Summen als HTML-Tabelle und Textzeilen */
function orderSummary(order, settings) {
  const lines = order.lines || [];
  const rowsHtml = lines.map((l) => {
    const parts = lineParts(l, settings);
    const sur = surchargeText(l, settings);
    const ak = aktionText(l, settings);   // „Normalpreis 24,90 € · Aktion −16 %“ bei Aktionspreis
    return `<tr><td style="padding:9px 0;border-bottom:1px solid ${LINE};font-size:14px;line-height:1.5;vertical-align:top;">` +
      `<b>${esc(parts[0])}</b><br><span style="color:${SOFT};">${parts.slice(1).map(esc).join(' &nbsp;·&nbsp; ')}</span><br>` +
      (ak ? `<span style="color:${ACCENT};font-size:13px;">${nbspPct(esc(ak))}</span><br>` : '') +
      (sur ? `<span style="color:${SOFT};font-size:13px;">${esc(sur)}</span><br>` : '') +
      `<span style="color:${SOFT};">${l.qty} × ${esc(money(l.unit, settings))}${l.off ? ` &nbsp;·&nbsp; Mengenrabatt −${esc(l.off)}&nbsp;%` : ''}</span></td>` +
      `<td align="right" style="padding:9px 0 9px 12px;border-bottom:1px solid ${LINE};font-size:14px;white-space:nowrap;vertical-align:top;"><b>${esc(money(l.line, settings))}</b></td></tr>`;
  }).join('');
  const sum = (label, value, bold) => `<tr><td style="padding:6px 0;font-size:14px;${bold ? 'font-weight:bold;font-size:16px;padding-top:10px;' : `color:${SOFT};`}">${esc(label)}</td>` +
    `<td align="right" style="padding:6px 0 6px 12px;font-size:14px;white-space:nowrap;${bold ? 'font-weight:bold;font-size:16px;padding-top:10px;' : ''}">${esc(value)}</td></tr>`;
  const cLabel = couponLabel(order);
  // Guthaben wie auf der Rechnung: Gesamtbetrag ohne Abzug, danach „abzüglich Guthaben“ und „Zu zahlen“; ein Rabatt-Gutschein
  // mindert dagegen den Gesamtbetrag (Zeile vor dem Versand)
  const guth = guthabenAnteil(order, settings);
  const rabatt = order.coupon && order.coupon.off && !guth;
  const gesamtbetrag = guth ? Math.round((Number(order.total) + guth) * 100) / 100 : order.total;
  const coupon = rabatt ? sum(cLabel, `−${money(order.coupon.off, settings)}`) : '';
  // Set-Rabatte (vor dem Gutschein, wie auf der Rechnung)
  const setz = setRabattZeilen(order);
  // Ersparnis je Aktion — informativ unter den Summen (die Summen entstehen aus den bereits reduzierten Zeilen)
  const aks = aktionSummary(order, settings);
  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px;">${rowsHtml}` +
    sum('Zwischensumme', money(order.subtotal, settings)) + setz.map((z) => sum(z.label, `−${money(z.off, settings)}`)).join('') + coupon +
    sum('Versand', order.shipping ? money(order.shipping, settings) : 'kostenlos') +
    sum('Gesamtbetrag', money(gesamtbetrag, settings), true) +
    (guth ? sum(`abzüglich ${cLabel}`, `−${money(guth, settings)}`) + sum('Zu zahlen', money(order.total, settings), true) : '') +
    aks.map((a) => sum(a.label.replace(/ %/g, '\u00a0%'), a.value)).join('') + `</table>`;
  const text = lines.map((l) => `• ${lineParts(l, settings).join(' · ')}${aktionText(l, settings) ? `\n  ${aktionText(l, settings)}` : ''}${surchargeText(l, settings) ? `\n  ${surchargeText(l, settings)}` : ''}\n  ${l.qty} × ${money(l.unit, settings)}${l.off ? ` · Mengenrabatt −${l.off} %` : ''} = ${money(l.line, settings)}`).join('\n') +
    `\n\nZwischensumme: ${money(order.subtotal, settings)}` +
    setz.map((z) => `\n${z.label}: −${money(z.off, settings)}`).join('') +
    (rabatt ? `\n${cLabel}: −${money(order.coupon.off, settings)}` : '') +
    `\nVersand: ${order.shipping ? money(order.shipping, settings) : 'kostenlos'}` +
    `\nGesamtbetrag: ${money(gesamtbetrag, settings)}` +
    (guth ? `\nabzüglich ${cLabel}: −${money(guth, settings)}\nZu zahlen: ${money(order.total, settings)}` : '') +
    aks.map((a) => `\n${a.label} ${a.value}`).join('');
  return { html, text };
}
function addressBlock(order) {
  const c = order.customer || {};
  const lines = [c.name, c.street, [c.zip, c.city].filter(Boolean).join(' ')].map((x) => String(x || '').trim()).filter(Boolean);
  return { html: lines.map(esc).join('<br>'), text: lines.join('\n') };
}
function paymentBlock(order, settings) {
  if (paypalPrueft(order)) {
    const satz = 'PayPal prüft deine Zahlung noch – sobald sie bestätigt ist, legen wir los. Du musst nichts weiter tun und nichts überweisen.';
    return { html: box(`<b>Zahlung per PayPal</b> – ${esc(satz)}`), text: `Zahlung: per PayPal – ${satz}` };
  }
  if (order.payment === 'paypal') {
    const am = dateDE(order.paidAt || order.createdAt);
    return {
      html: box(`<b>Bezahlt via PayPal</b> am ${esc(am)} – der Druck kann direkt starten.`),
      text: `Zahlung: bezahlt via PayPal am ${am} – der Druck kann direkt starten.`,
    };
  }
  // Guthaben/Gutschein deckt alles: keine Zahlungsaufforderung (die Bestellung ist mit dem Abschluss der Kasse bezahlt)
  const guth = guthabenAnteil(order, settings);
  if (nichtsZuZahlen(order)) {
    const satz = `${guth ? 'Dein Guthaben' : 'Dein Gutschein'} deckt den Gesamtbetrag. Wir starten jetzt den Druck.`;
    return { html: box(`<b>Nichts zu zahlen</b> – ${esc(satz)}`), text: `Nichts zu zahlen – ${satz}` };
  }
  const rows = bankRows(order, settings);
  const kopf = `Bitte überweise ${guth ? 'den zu zahlenden Betrag' : 'den Gesamtbetrag'} innerhalb von ${ZAHLUNGSFRIST_TAGE} Tagen per Vorkasse:`;
  return {
    html: box(`<b>${esc(kopf)}</b><br>` + bankTable(rows) +
      `<p style="margin:10px 0 0;font-size:13px;color:${SOFT};">Der Druck startet, sobald deine Zahlung eingegangen ist – du bekommst dann Bescheid.</p>`),
    text: `${kopf}\n` + rows.map(([k, v]) => `  ${k}: ${v}`).join('\n') +
      `\nDer Druck startet, sobald deine Zahlung eingegangen ist – du bekommst dann Bescheid.`,
  };
}
/** Bankverbindung für die Überweisung (Vorkasse) — wie auf der Rechnung, Verwendungszweck = Bestellnummer */
function bankRows(order, settings) {
  const co = settings?.company || {};
  return [
    ['Empfänger', co.owner || co.name || ''], ['IBAN', co.iban || ''], ['BIC', co.bic || ''], ['Bank', co.bank || ''],
    ['Betrag', money(order.total, settings)], ['Verwendungszweck', order.orderId],
  ].filter(([, v]) => String(v || '').trim());
}
const bankTable = (rows) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">` +
  rows.map(([k, v]) => `<tr><td style="padding:2px 14px 2px 0;color:${SOFT};font-size:13px;">${esc(k)}</td><td style="padding:2px 0;font-size:14px;"><b>${esc(v)}</b></td></tr>`).join('') + `</table>`;
/**
 * „Wir drucken deine Vase … einzeln für dich“ + Lieferzeit der Bestellung (order.lieferzeit = längste ihrer Positionen je nach Farbe,
 * ältere Bestellungen: settings.shop.lieferzeit) für die Bestellbestätigung.
 * Ehrlich je Zahlart: PayPal → „jetzt“, Vorkasse → „sobald deine Zahlung da ist“. Die Lieferfrist steht wie in
 * AGB § 7: verbindlich (ohne „ca.“), Beginn bei Vorkasse am Tag nach dem Überweisungsauftrag, bei PayPal am Tag nach Vertragsschluss.
 * Nur Vasen → „deine Vase(n)“, nur Lampenschirme → „deinen Lampenschirm / deine Lampenschirme“, beides → „deine Vase und deinen
 * Lampenschirm“ (je nach Stückzahl), sonst neutral „dein Stück / deine Stücke“ (Bestellungen mit Eierbechern).
 */
function productionNote(order, settings) {
  const lines = order.lines || [];
  const stueck = (test) => lines.filter(test).reduce((s, l) => s + (Number(l.qty) || 1), 0);
  const vasen = stueck((l) => l.product === 'vase'), schirme = stueck(istLampe), alle = stueck(() => true);
  const was = alle > 0 && vasen + schirme === alle
    ? [vasen > 1 ? 'deine Vasen' : vasen ? 'deine Vase' : '', schirme > 1 ? 'deine Lampenschirme' : schirme ? 'deinen Lampenschirm' : ''].filter(Boolean).join(' und ')
    : (alle > 1 ? 'deine Stücke' : 'dein Stück');
  // Vorkasse ohne offenen Betrag (Guthaben deckt alles): es gibt keine Überweisung, auf die der Druck warten könnte. PayPal in Prüfung:
  // der Druck wartet auf PayPal, die Lieferfrist beginnt wie bei PayPal (AGB § 7)
  const wartetAufZahlung = order.payment !== 'paypal' && !nichtsZuZahlen(order);
  const satz = paypalPrueft(order) ? `Wir drucken ${was} einzeln für dich, sobald PayPal deine Zahlung bestätigt hat.`
    : wartetAufZahlung ? `Wir drucken ${was} einzeln für dich, sobald deine Zahlung da ist.` : `Wir drucken ${was} jetzt einzeln für dich.`;
  const lz = `Lieferzeit: ${bestellLieferzeitText(order, settings)}. ${fristBeginnKurz(wartetAufZahlung ? order.payment : 'paypal')}`;
  return { html: box(`${esc(satz)}<br><span style="color:${SOFT};">${esc(lz)}</span>`), text: `${satz}\n${lz}` };
}

/**
 * Kurzfassung der Produkthinweise (lib/produkthinweise.js, wie auf der Rechnung) und der Wortlaut, dem die Kundschaft in der
 * Kasse gesondert zugestimmt hat (Fassung an der Bestellung; § 476 Abs. 1 Satz 2 BGB) — nur bei Vasen und Lampenschirmen.
 */
function gutZuWissen(order) {
  const lines = order?.lines || [];
  if (!lines.some((l) => l?.product === 'vase' || l?.product === 'lampe')) return { html: '', text: '' };
  const hinweise = produktHinweise(lines).join(' ');
  const vereinbart = vereinbarteTexte(order).join('“ und „');
  return {
    html: small(`<b>Gut zu wissen:</b> ${esc(hinweise)}`) + (vereinbart ? small(`Du hast in der Kasse zugestimmt: „${esc(vereinbart)}“`) : ''),
    text: `Gut zu wissen: ${hinweise}\n` + (vereinbart ? `Du hast in der Kasse zugestimmt: „${vereinbart}“\n` : ''),
  };
}

// ---------------------------------------------------------------------------
// Vorlagen
// ---------------------------------------------------------------------------
/** Dateinamen der Anhänge (server.js mailAnhaenge) → Belege (formsam-Rechnung-….pdf …) und Rechtstexte (AGB, Widerrufsbelehrung) */
function anhangListe(anhaenge) {
  const namen = (Array.isArray(anhaenge) ? anhaenge : []).map((n) => String(n || '').trim()).filter(Boolean);
  const beleg = (art) => namen.filter((n) => new RegExp(`^formsam-${art}-.*\\.pdf$`, 'i').test(n));
  return { rechnung: beleg('Rechnung'), gutschrift: beleg('Gutschrift'), storno: beleg('Stornorechnung'), recht: namen.filter((n) => /AGB|Widerruf/i.test(n)) };
}
/**
 * Hinweis auf die Anhänge der Bestellbestätigung — nennt nur, was wirklich anhängt: die Rechnung als PDF (fehlt sie, bleibt es
 * beim Knopf „Rechnung ansehen“) und die Rechtstexte (PDF, sonst HTML), damit die Kundschaft sie aufbewahrt (dauerhafter Datenträger)
 */
function anhangHinweis(anhaenge) {
  const a = anhangListe(anhaenge);
  const agb = a.recht.some((n) => /AGB/i.test(n)), wr = a.recht.some((n) => /Widerruf/i.test(n));
  const recht = agb && wr ? 'Die AGB und die Widerrufsbelehrung (mit Muster-Widerrufsformular) hängen'
    : agb ? 'Die AGB hängen' : wr ? 'Die Widerrufsbelehrung (mit Muster-Widerrufsformular) hängt' : '';
  return [
    a.rechnung.length ? `Deine Rechnung hängt als PDF an dieser E-Mail: ${a.rechnung.join(', ')}.` : '',
    recht ? `${recht} an dieser E-Mail – zum Aufbewahren: ${a.recht.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}
/**
 * Bestellbestätigung. anhaenge = Dateinamen der Anhänge (server.js: Rechnung als PDF, AGB und Widerrufsbelehrung als PDF oder
 * HTML); die Mail nennt nur, was wirklich dabei ist, damit die Kundschaft es aufbewahrt (dauerhafter Datenträger).
 * Nach AGB § 3 ist diese Mail die Annahme des Angebots — das sagt sie ausdrücklich; Zahlungsfrist wie AGB § 8, Preis-Hinweis wie § 6.
 */
export function orderConfirmation({ order, settings, baseUrl, anhaenge = [] }) {
  const name = order.customer?.name;
  const anh = anhangHinweis(anhaenge);
  const sum = orderSummary(order, settings);
  const pay = paymentBlock(order, settings);
  const addr = addressBlock(order);
  const prod = productionNote(order, settings);
  const sig = signoff(settings);
  const inv = order.invoiceNo ? invoiceLink(baseUrl, order) : '';
  const note = String(order.customer?.note || '').trim();
  // Rechnung im Konto nur bei Bestellungen, die angemeldet aufgegeben wurden (order.userId) — über die E-Mail-Adresse
  // zugeordnete Gastbestellungen zeigen im Konto keinen Beleg-Link (server.js /api/auth/me), dann ist diese Mail der Weg dorthin
  const imKonto = !!order.userId;
  const kontoHtml = imKonto
    ? small(`Den aktuellen Stand deiner Bestellung siehst du jederzeit unter ${link(kontoLink(baseUrl), 'Mein Konto')} im Shop – dort liegt auch die Rechnung.`)
    : (inv ? small('Bewahre diese E-Mail gut auf: Über den Knopf „Rechnung ansehen“ kommst du jederzeit an deine Rechnung.') : '') +
      small(`Legst du dir mit dieser E-Mail-Adresse ein Konto an und bestätigst die Adresse, siehst du unter ${link(kontoLink(baseUrl), 'Mein Konto')} auch den Stand dieser Bestellung.`);
  const kontoText = imKonto
    ? `\nDen Stand deiner Bestellung siehst du jederzeit unter „Mein Konto“ im Shop: ${kontoLink(baseUrl)}\n`
    : `\nLegst du dir mit dieser E-Mail-Adresse ein Konto an und bestätigst die Adresse, siehst du unter „Mein Konto“ auch den Stand dieser Bestellung: ${kontoLink(baseUrl)}\n`;
  const annahme = 'Mit dieser Bestätigung nehmen wir dein Angebot an – der Vertrag ist damit geschlossen.';
  const steuer = steuerHinweis(order, settings);
  const gut = gutZuWissen(order);
  const bodyHtml =
    p(`${esc(greeting(name))}`) +
    p(`danke für deine Bestellung <b>${esc(order.orderId)}</b> vom ${esc(dateDE(order.createdAt))}! ${esc(annahme)} Dein Design ist bei uns angekommen – wir drucken es Schicht für Schicht für dich. Hier ist alles auf einen Blick:`) +
    h2('Deine Bestellung') + sum.html + small(esc(steuer)) + prod.html + gut.html +
    h2('Zahlung') + pay.html +
    h2('Lieferadresse') + p(addr.html) +
    (note ? h2('Deine Anmerkung') + p(esc(note), `color:${SOFT};`) : '') +
    (inv ? button(inv, 'Rechnung ansehen') : '') +
    kontoHtml +
    (anh ? small(esc(anh)) : '') +
    p('Fragen? Antworte einfach auf diese E-Mail.', 'margin-top:14px;') + sig.html;
  const text = `${greeting(name)}\n\ndanke für deine Bestellung ${order.orderId} vom ${dateDE(order.createdAt)}! ${annahme} Dein Design ist bei uns angekommen – wir drucken es Schicht für Schicht für dich.\n\n` +
    `DEINE BESTELLUNG\n${sum.text}\n${steuer}\n\n${prod.text}\n${gut.text}\nZAHLUNG\n${pay.text}\n\nLIEFERADRESSE\n${addr.text}\n` +
    (note ? `\nDEINE ANMERKUNG\n${note}\n` : '') +
    (inv ? `\nRechnung: ${inv}\n${imKonto ? '' : '(Link bitte aufbewahren – damit kommst du jederzeit an deine Rechnung.)\n'}` : '') +
    kontoText +
    (anh ? `\n${anh}\n` : '') +
    `\nFragen? Antworte einfach auf diese E-Mail.\n\n${sig.text}` +
    textFooter(settings, baseUrl);
  return {
    subject: `Deine Bestellung ${order.orderId} bei ${BRAND} – danke!`,
    text,
    html: renderLayout({ title: 'Danke für deine Bestellung!', preheader: `Bestellung ${order.orderId} ist eingegangen – ${money(order.total, settings)}`, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Status-Mail. storno (nur bei „storniert“, von server.js aus stornoBetraege()): { gutschrift, gutschriftNo, guthaben: { code, off } }
 * — die Erstattung ist das Gezahlte abzüglich einer schon erledigten Gutschrift (wie auf der Stornorechnung); ohne Angabe wie früher.
 */
export function orderStatus({ order, status, settings, baseUrl, storno = null, anhaenge = [] }) {
  const st = String(status || order.status || '');
  const meta = STATUS_MAIL[st];
  if (!meta) throw new Error(`Für den Status „${st}“ gibt es keine Mail-Vorlage`);
  const name = order.customer?.name;
  const sig = signoff(settings);
  const items = (order.lines || []).map((l) => `${l.qty} × ${lineParts(l).slice(0, 2).join(' ')}`);
  const trackNo = String(order.trackingNo || '').trim();
  const trackUrl = trackingUrl(order.carrier, trackNo);
  const carrier = carrierLabel(order.carrier);
  let title, lead, extraHtml = '', extraText = '';
  switch (st) {
    case 'bezahlt':
      title = 'Zahlung eingegangen – dein Druck startet';
      // PayPal, das die Zahlung erst geprüft hat (order.paypalAusstehend): „bestätigt“ statt „ist da“ — nie ein Wort zur Überweisung
      lead = order.payment === 'paypal' && order.paypalAusstehend
        ? `PayPal hat deine Zahlung für die Bestellung <b>${esc(order.orderId)}</b> bestätigt – danke! Das Filament ist eingelegt, dein Design geht jetzt in die Druckwarteschlange.`
        : `deine Zahlung für die Bestellung <b>${esc(order.orderId)}</b> ist da – danke! Das Filament ist eingelegt, dein Design geht jetzt in die Druckwarteschlange.`;
      break;
    case 'im-druck':
      title = 'Deine Bestellung liegt auf dem Druckbett';
      lead = `gerade entsteht deine Bestellung <b>${esc(order.orderId)}</b> Schicht für Schicht – je nach Größe und Oberfläche dauert ein Druck einige Stunden. Wir melden uns, sobald alles fertig ist.`;
      break;
    case 'gedruckt':
      title = 'Fertig gedruckt – geht in den Versand';
      lead = `dein Design aus Bestellung <b>${esc(order.orderId)}</b> ist fertig gedruckt, geprüft und wird jetzt sorgfältig verpackt. Die Sendungsnummer bekommst du, sobald das Paket unterwegs ist.`;
      break;
    case 'versendet':
      title = 'Dein Paket ist unterwegs';
      lead = `deine Bestellung <b>${esc(order.orderId)}</b> hat die Werkstatt verlassen und ist auf dem Weg zu dir.`;
      if (trackNo) {
        extraHtml = box(`<b>Sendungsnummer${carrier ? ` (${esc(carrier)})` : ''}:</b> ${esc(trackNo)}` +
          (trackUrl ? `<br><a href="${esc(trackUrl)}" style="color:${ACCENT_TEXT};">Paket verfolgen →</a>` : ''));
        extraText = `Sendungsnummer${carrier ? ` (${carrier})` : ''}: ${trackNo}${trackUrl ? `\nPaket verfolgen: ${trackUrl}` : ''}\n\n`;
      }
      break;
    case 'storniert': {
      title = 'Deine Bestellung wurde storniert';
      // Erstattung = Gezahltes abzüglich einer schon erledigten Gutschrift (Reklamation) — derselbe Betrag wie auf der Stornorechnung
      const gut = Math.max(0, Math.round((Number(storno?.gutschrift) || 0) * 100) / 100);
      const erstattung = Math.max(0, Math.round(((Number(order.total) || 0) - gut) * 100) / 100);
      const gutNr = String(storno?.gutschriftNo || '').trim();
      const abzueglich = gut > 0 ? ` (${esc(money(order.total, settings))} abzüglich der Gutschrift${gutNr ? ` ${esc(gutNr)}` : ''} über ${esc(money(gut, settings))}, die du schon bekommen hast)` : '';
      const iban = order.reklamation?.iban ? ibanTail(order.reklamation.iban) : '';
      const bezahlt = order.paymentStatus === 'bezahlt';
      let erst;
      if (bezahlt && gut > 0 && erstattung <= 0) erst = ` Den gezahlten Betrag hast du mit der Gutschrift${gutNr ? ` ${esc(gutNr)}` : ''} bereits vollständig zurückbekommen – es ist nichts weiter zu erstatten.`;
      else if (bezahlt && order.payment === 'paypal') erst = ` Den bereits gezahlten Betrag erstatten wir dir über PayPal zurück: <b>${esc(money(erstattung, settings))}</b>${abzueglich} – das dauert je nach Bank ein paar Tage.`;
      else if (bezahlt) {
        // Vorkasse mit bestätigtem Zahlungseingang: Rückerstattung steht an, dafür brauche ich die IBAN (bekannt aus einer Reklamation: maskiert)
        erst = ` Den bereits überwiesenen Betrag erstatten wir dir zurück: <b>${esc(money(erstattung, settings))}</b>${abzueglich}` +
          (iban ? ` – auf dein Konto (IBAN ${esc(iban)}).` : ' – antworte bitte kurz auf diese E-Mail mit deiner IBAN.');
      } else if (order.payment === 'paypal') erst = ' Falls du schon per PayPal bezahlt hast, erstatten wir dir den Betrag zurück.';
      else erst = nichtsZuZahlen(order) ? '' : ' Falls du bereits überwiesen hast, melde dich kurz bei uns – wir überweisen den Betrag umgehend zurück.';
      const guth = storno?.guthaben && Number(storno.guthaben.off) > 0
        ? ` Dein Guthaben „${esc(storno.guthaben.code || '')}“ über ${esc(money(storno.guthaben.off, settings))} steht dir wieder zur Verfügung.` : '';
      lead = `deine Bestellung <b>${esc(order.orderId)}</b> haben wir storniert.${erst}${guth}` +
        ' Schade, dass es diesmal nicht geklappt hat. Im Konfigurator kannst du jederzeit ein neues Design gestalten.';
      // War schon eine Rechnung ausgestellt, hebt die Stornorechnung (server.js stornoBeleg) sie auf — Link mit Zugriffsschlüssel
      if (order.storno?.nr && order.invoiceNo) {
        const sl = belegLink(baseUrl, order, 'storno.html');
        // hängt die Stornorechnung als PDF an (server.js mailAnhaenge), sagt die Mail das dazu
        const pdf = anhangListe(anhaenge).storno.length ? ' Sie hängt auch als PDF an dieser E-Mail.' : '';
        extraHtml = small(`Die Rechnung ${esc(order.invoiceNo)} ist damit aufgehoben – hier ist deine ${link(sl, `Stornorechnung ${order.storno.nr}`)}.${pdf}`);
        extraText = `Die Rechnung ${order.invoiceNo} ist damit aufgehoben. Stornorechnung ${order.storno.nr}: ${sl}${pdf ? `\n${pdf.trim()}` : ''}\n\n`;
      }
      break;
    }
    case 'abgeschlossen':
      title = 'Danke – viel Freude mit deiner Bestellung!';
      lead = `deine Bestellung <b>${esc(order.orderId)}</b> ist abgeschlossen. Wir hoffen, dein Design gefällt dir genauso gut wie uns beim Drucken!`;
      extraHtml = p(`Magst du uns ein Foto schicken oder kurz erzählen, wie es dir gefällt? Antworte einfach auf diese Mail – wir freuen uns über jede Rückmeldung.`);
      extraText = `Magst du uns ein Foto schicken oder kurz erzählen, wie es dir gefällt? Antworte einfach auf diese Mail.\n\n`;
      break;
    default:
      title = meta.label; lead = '';
  }
  // Knopf: Konto-Bestellung → Konto, Gast → Rechnung (mit Schlüssel); nach dem Storno zurück zum Konfigurator
  const knopf = st === 'storniert' ? { href: orderLink(baseUrl), label: 'Zurück zum Konfigurator' } : bestellKnopf(baseUrl, order);
  const b = betragKurz(order, settings);   // Gesamtbetrag wie auf Rechnung/Stornorechnung (bei Guthaben samt beglichenem Teil)
  const bodyHtml =
    p(esc(greeting(name))) + p(lead) + extraHtml +
    (items.length ? box(`<span style="color:${SOFT};">Inhalt:</span><br>${items.map(esc).join('<br>')}<br><span style="color:${SOFT};">${b.label}:</span> <b>${esc(b.wert)}</b>${b.zusatz ? ` <span style="color:${SOFT};">(${esc(b.zusatz)})</span>` : ''}`) : '') +
    (knopf ? button(knopf.href, knopf.label) : '') +
    sig.html;
  const text = `${greeting(name)}\n\n${htmlText(lead)}\n\n${extraText}` +
    (items.length ? `Inhalt:\n${items.map((i) => `  ${i}`).join('\n')}\n${b.label}: ${b.wert}${b.zusatz ? ` (${b.zusatz})` : ''}\n\n` : '') +
    (knopf ? `${knopf.label}: ${knopf.href}\n\n` : '') + sig.text + textFooter(settings, baseUrl);
  return {
    subject: `Deine Bestellung ${order.orderId} ${meta.subjectSuffix}`,
    text,
    html: renderLayout({ title, preheader: `${meta.label}: Bestellung ${order.orderId}`, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Willkommensmail nach der Registrierung. verifyLink (optional): Link zum Bestätigen der E-Mail-Adresse — erst danach ordnet das
 * Konto Bestellungen zu, die ohne Anmeldung mit dieser Adresse aufgegeben wurden (server.js /api/auth/me).
 * Rechnungen liegen im Konto nur für Bestellungen, die angemeldet aufgegeben wurden — so steht es auch hier.
 */
export function welcome({ user, settings, baseUrl, verifyLink = '' }) {
  const name = user?.name;
  const sig = signoff(settings);
  const bestaetigen = verifyLink
    ? h2('Eine Bitte noch') +
      p('Bestätige kurz deine E-Mail-Adresse. Erst dann zeigen wir dir im Konto auch Bestellungen, die du ohne Anmeldung mit dieser Adresse aufgegeben hast.') +
      button(verifyLink, 'E-Mail-Adresse bestätigen') +
      small(`Der Link ist ${VERIFY_TAGE} Tage gültig und klappt, während du in deinem Konto angemeldet bist. Falls der Button nicht funktioniert, kopiere ihn in deinen Browser:<br>${link(verifyLink, verifyLink)}`) +
      small('Du hast dieses Konto nicht angelegt? Dann klick bitte nicht auf den Link – ohne Bestätigung sieht niemand Bestellungen zu deiner Adresse.')
    : '';
  const bodyHtml =
    p(esc(greeting(name))) +
    p(`schön, dass du da bist! Dein ${BRAND}-Konto ist angelegt (<b>${esc(user?.email || '')}</b>). Ab jetzt findest du unter „Mein Konto“:`) +
    `<ul style="margin:0 0 14px;padding-left:20px;"><li>den Status deiner Bestellungen – vom Druckbett bis zum Paket</li><li>die Rechnungen zu Bestellungen, die du angemeldet aufgibst</li><li>deine Lieferadresse, damit die Kasse schneller geht</li></ul>` +
    bestaetigen +
    (verifyLink ? p(link(orderLink(baseUrl), 'Jetzt ein Design entwerfen →')) : button(orderLink(baseUrl), 'Jetzt ein Design entwerfen')) +
    sig.html;
  const text = `${greeting(name)}\n\nschön, dass du da bist! Dein ${BRAND}-Konto ist angelegt (${user?.email || ''}). Ab jetzt findest du unter „Mein Konto“:\n  • den Status deiner Bestellungen\n  • die Rechnungen zu Bestellungen, die du angemeldet aufgibst\n  • deine Lieferadresse\n\n` +
    (verifyLink ? `EINE BITTE NOCH\nBestätige kurz deine E-Mail-Adresse. Erst dann zeigen wir dir im Konto auch Bestellungen, die du ohne Anmeldung mit dieser Adresse aufgegeben hast. Der Link ist ${VERIFY_TAGE} Tage gültig und klappt, während du in deinem Konto angemeldet bist:\n\n${verifyLink}\n\nDu hast dieses Konto nicht angelegt? Dann klick bitte nicht auf den Link – ohne Bestätigung sieht niemand Bestellungen zu deiner Adresse.\n\n` : '') +
    `Jetzt ein Design entwerfen: ${orderLink(baseUrl)}\n\n${sig.text}` + textFooter(settings, baseUrl);
  return {
    // Kein Name im Betreff: eingegebene Namen sind ungeprüft (Titel, Links …) — die Anrede steht in der Mail
    subject: `Willkommen bei ${BRAND} – schön, dass du da bist!`,
    text,
    html: renderLayout({ title: `Willkommen bei ${BRAND}!`, preheader: verifyLink ? 'Dein Konto ist angelegt – bitte bestätige noch kurz deine E-Mail-Adresse.' : 'Dein Konto ist angelegt – Bestellstatus und Adresse an einem Ort.', bodyHtml, settings, baseUrl }),
  };
}

/** Gültigkeit des Bestätigungslinks in Tagen (server.js VERIFY_TTL rechnet damit) */
export const VERIFY_TAGE = 7;
/** E-Mail-Adresse bestätigen (erneut angefordert im Konto) — derselbe Link wie in der Willkommensmail */
export function emailBestaetigung({ user, link: verifyLink, settings, baseUrl }) {
  const name = user?.name;
  const sig = signoff(settings);
  const base = baseUrl || String(verifyLink || '').replace(/\/[^/]*$/, '');
  const bodyHtml =
    p(esc(greeting(name))) +
    p(`bitte bestätige, dass <b>${esc(user?.email || '')}</b> deine E-Mail-Adresse für dein ${BRAND}-Konto ist. Danach zeigen wir dir im Konto auch Bestellungen, die du ohne Anmeldung mit dieser Adresse aufgegeben hast.`) +
    button(verifyLink, 'E-Mail-Adresse bestätigen') +
    small(`Der Link ist ${VERIFY_TAGE} Tage gültig und klappt, während du in deinem Konto angemeldet bist. Falls der Button nicht funktioniert, kopiere ihn in deinen Browser:<br>${link(verifyLink, verifyLink)}`) +
    small('Du hast das nicht angefordert? Dann klick bitte nicht auf den Link – ohne Bestätigung passiert nichts.') +
    sig.html;
  const text = `${greeting(name)}\n\nbitte bestätige, dass ${user?.email || ''} deine E-Mail-Adresse für dein ${BRAND}-Konto ist. Danach zeigen wir dir im Konto auch Bestellungen, die du ohne Anmeldung mit dieser Adresse aufgegeben hast. Öffne dazu diesen Link (${VERIFY_TAGE} Tage gültig, während du in deinem Konto angemeldet bist):\n\n${verifyLink}\n\nDu hast das nicht angefordert? Dann klick bitte nicht auf den Link – ohne Bestätigung passiert nichts.\n\n${sig.text}` + textFooter(settings, base);
  return {
    subject: `Bitte bestätige deine E-Mail-Adresse für ${BRAND}`,
    text,
    html: renderLayout({ title: 'E-Mail-Adresse bestätigen', preheader: `Ein Klick, und dein Konto zeigt alle Bestellungen zu ${user?.email || 'deiner Adresse'}.`, bodyHtml, settings, baseUrl: base }),
  };
}

export function passwordReset({ user, link: resetLink, settings, baseUrl }) {
  const name = user?.name;
  const sig = signoff(settings);
  const base = baseUrl || String(resetLink || '').replace(/\/[^/]*$/, '');
  const bodyHtml =
    p(esc(greeting(name))) +
    p(`du möchtest ein neues Passwort für dein ${BRAND}-Konto (<b>${esc(user?.email || '')}</b>) setzen? Klick auf den Button – der Link ist <b>60 Minuten</b> gültig.`) +
    button(resetLink, 'Neues Passwort setzen') +
    small(`Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:<br>${link(resetLink, resetLink)}`) +
    small(`Du hast das nicht angefordert? Dann ignoriere diese E-Mail einfach – dein Passwort bleibt unverändert.`) +
    sig.html;
  const text = `${greeting(name)}\n\ndu möchtest ein neues Passwort für dein ${BRAND}-Konto (${user?.email || ''}) setzen? Öffne diesen Link – er ist 60 Minuten gültig:\n\n${resetLink}\n\nDu hast das nicht angefordert? Dann ignoriere diese E-Mail einfach – dein Passwort bleibt unverändert.\n\n${sig.text}` + textFooter(settings, base);
  return {
    subject: `Dein neues Passwort für ${BRAND}`,
    text,
    html: renderLayout({ title: 'Neues Passwort setzen', preheader: 'Dein Link ist 60 Minuten gültig.', bodyHtml, settings, baseUrl: base }),
  };
}

export function adminNewOrder({ order, settings, baseUrl, anhaenge = [] }) {
  const c = order.customer || {};
  const re = anhangListe(anhaenge).rechnung;
  const anh = re.length ? `Rechnung als PDF im Anhang: ${re.join(', ')}` : '';
  const sum = orderSummary(order, settings);
  const pruefung = paypalPrueft(order);
  const pay = `${PAYMENT_LABEL[order.payment] || order.payment || '–'}${pruefung ? ' (PayPal prüft noch)' : order.paymentStatus ? ` (${order.paymentStatus})` : ''}`;
  const note = String(c.note || '').trim();
  const adminUrl = `${baseUrl}/admin`;
  // Erste Zeile wie die Rechnung: bei Guthaben Gesamtbetrag (vor Abzug) und der zu zahlende Rest
  const guth = guthabenAnteil(order, settings);
  const betrag = guth
    ? `Gesamtbetrag ${money(Math.round(((Number(order.total) || 0) + guth) * 100) / 100, settings)} · abzüglich Guthaben −${money(guth, settings)} · zu zahlen ${money(order.total, settings)}`
    : `Gesamtbetrag ${money(order.total, settings)}`;
  const bodyHtml =
    p(`<b>${esc(order.orderId)}</b> · ${esc(dateDE(order.createdAt))} · <b>${esc(betrag)}</b> · ${esc(pay)}`) +
    box(`<b>${esc(c.name || '')}</b><br>${esc(c.email || '')}<br>${esc([c.street, [c.zip, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', '))}` +
      (order.userId ? `<br><span style="color:${SOFT};">Kundenkonto</span>` : `<br><span style="color:${SOFT};">Gastbestellung</span>`)) +
    sum.html +
    (note ? h2('Anmerkung des Kunden') + p(esc(note)) : '') +
    (order.payment === 'vorkasse' ? small('Vorkasse: Druck erst nach Zahlungseingang – Status im Admin auf „bezahlt“ setzen, sobald das Geld da ist.') : '') +
    (pruefung ? box(`⚠️ <b>${esc(PAYPAL_PRUEFT_ADMIN)}</b>${order.paypalAusstehend.grund ? `<br><span style="color:${SOFT};">Grund laut PayPal: ${esc(order.paypalAusstehend.grund)}</span>` : ''}`) : '') +
    (anh ? small(esc(anh)) : '') +
    button(adminUrl, 'Im Admin öffnen');
  const text = `Neue Bestellung ${order.orderId} (${dateDE(order.createdAt)})\n${betrag} · Zahlung: ${pay}\n` +
    (pruefung ? `\n⚠️ ${PAYPAL_PRUEFT_ADMIN}${order.paypalAusstehend.grund ? ` (Grund laut PayPal: ${order.paypalAusstehend.grund})` : ''}\n` : '') +
    `\nKunde: ${c.name || ''} <${c.email || ''}>\n${[c.street, [c.zip, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}\n\n${sum.text}\n` +
    (note ? `\nAnmerkung: ${note}\n` : '') + (anh ? `\n${anh}\n` : '') + `\nAdmin: ${adminUrl}`;
  return {
    subject: `Neue Bestellung ${order.orderId} · ${money(order.total, settings)} · ${PAYMENT_LABEL[order.payment] || order.payment || ''}`,
    text,
    html: renderLayout({ title: 'Neue Bestellung 🎉', preheader: `${c.name || ''} · ${money(order.total, settings)} · ${pay}`, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Meldung an den Shop: PayPal hat Geld eingezogen, die Kasse konnte daraus aber keine Bestellung anlegen (z. B. Betrag passt
 * nicht mehr, Warenkorb/Adresse ungültig). erstattet = automatische Erstattung über PayPal hat geklappt; sonst bitte von Hand.
 * p = { id, amount, currency, capturedAt, grund, erstattet, fehler, customer: { name, email } }
 */
export function adminPaypalKasse({ p: x, settings, baseUrl }) {
  const cu = x?.customer || {};
  const betrag = `${String(x?.amount || '?')} ${String(x?.currency || '')}`.trim();
  const rows = [
    ['PayPal-Zahlung', String(x?.id || '')], ['Betrag', betrag], ['Eingezogen am', dateTimeDE(x?.capturedAt)],
    ['Grund der Ablehnung', String(x?.grund || '')],
    ...(cu.name || cu.email ? [['Kundschaft', [cu.name, cu.email].filter(Boolean).join(' · ')]] : []),
    ['Erstattung', x?.erstattet ? 'automatisch über PayPal veranlasst' : `NICHT erfolgt${x?.fehler ? ` (${x.fehler})` : ''} – bitte in PayPal von Hand erstatten`],
  ];
  const adminUrl = `${baseUrl}/admin`;
  const bodyHtml =
    p(x?.erstattet
      ? 'Eine PayPal-Zahlung ist eingegangen, die Kasse konnte daraus aber keine Bestellung anlegen. Die Zahlung ist bereits automatisch erstattet – zur Info:'
      : '<b>Bitte handeln:</b> Eine PayPal-Zahlung ist eingegangen, die Kasse konnte daraus aber keine Bestellung anlegen, und die automatische Erstattung hat nicht geklappt.') +
    box(kvTable(rows)) + button(adminUrl, 'Admin öffnen');
  const text = (x?.erstattet ? 'PayPal-Zahlung ohne Bestellung – bereits automatisch erstattet.\n\n' : 'BITTE HANDELN: PayPal-Zahlung ohne Bestellung – automatische Erstattung fehlgeschlagen.\n\n') +
    rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\nAdmin: ${adminUrl}`;
  return {
    subject: `${x?.erstattet ? 'PayPal-Zahlung erstattet' : '⚠️ PayPal-Zahlung ohne Bestellung'} · ${betrag} · ${x?.id || ''}`,
    text,
    html: renderLayout({ title: x?.erstattet ? 'PayPal-Zahlung erstattet' : 'PayPal-Zahlung ohne Bestellung', preheader: `${betrag} · ${x?.grund || ''}`, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Meldung an den Shop: Einzug einer PayPal-Zahlung unklar (PayPal antwortete mit einem Serverfehler bzw. gar nicht, und auch die
 * Nachfrage klärte es nicht) — die Kasse zieht dieselbe Zahlung noch einmal ein; der Inhaber sieht mit der ID in PayPal nach.
 * eingezogen: der unklare (bzw. durch einen Neustart unterbrochene) Einzug hat sich bei einer späteren Nachfrage geklärt — PayPal hat
 * abgebucht, eine Bestellung gibt es dazu (noch) nicht
 */
export function adminPaypalUnklar({ p: x, settings, baseUrl }) {
  const cu = x?.customer || {};
  const betrag = `${String(x?.amount || '?')} ${String(x?.currency || '')}`.trim();
  const rows = [
    ['PayPal-Zahlung', String(x?.id || '')], ['Betrag', betrag], ['Einzug versucht am', dateTimeDE(x?.seit)],
    ...(cu.name || cu.email ? [['Kundschaft', [cu.name, cu.email].filter(Boolean).join(' · ')]] : []),
  ];
  const adminUrl = `${baseUrl}/admin`;
  const hinweis = x?.eingezogen
    ? 'Der Einzug dieser Zahlung war unklar bzw. wurde durch einen Neustart des Shops unterbrochen. Die Nachfrage bei PayPal zeigt jetzt: Sie ist abgebucht – ' +
      'eine Bestellung dazu gibt es aber (noch) nicht. Hat die Kundschaft die Kasse noch offen, schließt sie über „Zahlung prüfen“ ab; sonst steht die Zahlung ' +
      'in der Übersicht unter „gehört zu keiner Bestellung“. Entsteht keine Bestellung, erstatte sie bitte in PayPal oder schreib der Kundschaft.'
    : 'PayPal hat beim Einzug nicht eindeutig geantwortet (Serverfehler bzw. keine Antwort), und auch die Nachfrage hat es nicht geklärt. ' +
      'Die Kasse hat der Kundschaft gesagt, keine neue Zahlung zu beginnen, und zieht dieselbe Zahlung noch einmal ein. Bitte sieh in deinem PayPal-Konto nach dieser Zahlung: ' +
      'Ist sie abgebucht und entsteht keine Bestellung dazu, erstatte sie oder schreib der Kundschaft.';
  const titel = x?.eingezogen ? 'PayPal-Zahlung ohne Bestellung' : 'PayPal-Einzug unklar';
  const bodyHtml = p(`<b>Bitte prüfen:</b> ${esc(hinweis)}`) + box(kvTable(rows)) + button(adminUrl, 'Admin öffnen');
  const text = `BITTE PRÜFEN: ${titel}.\n\n${hinweis}\n\n` + rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\nAdmin: ${adminUrl}`;
  return {
    subject: `${x?.eingezogen ? '⚠️ PayPal-Zahlung ohne Bestellung (Einzug geklärt)' : '❓ PayPal-Einzug unklar'} · ${betrag} · ${x?.id || ''}`,
    text,
    html: renderLayout({ title: titel, preheader: `${betrag} · ${x?.eingezogen ? 'abgebucht, ohne Bestellung' : 'bitte in PayPal nachsehen'}`, bodyHtml, settings, baseUrl }),
  };
}

/** Freitext (vom Admin) im Layout: Absätze durch Leerzeilen, Zeilenumbrüche bleiben erhalten */
export function customMessage({ order, subject, text, settings, baseUrl }) {
  const name = order?.customer?.name;
  const sig = signoff(settings);
  const raw = String(text || '').replace(/\r\n?/g, '\n').trim();
  const paras = raw.split(/\n{2,}/).map((para) => p(esc(para).replace(/\n/g, '<br>')));
  // Konto-Bestellung: Stand im Konto; Gast: Rechnung (ein Konto gibt es nicht)
  const k = order?.orderId ? bestellKnopf(baseUrl, order) : null;
  const bezug = !k ? null : order.userId
    ? { html: `den Stand siehst du unter ${link(k.href, 'Mein Konto')}`, text: `Stand unter „Mein Konto“: ${k.href}` }
    : { html: `deine Rechnung findest du ${link(k.href, 'hier')}`, text: `Rechnung: ${k.href}` };
  const bodyHtml =
    p(esc(greeting(name))) + paras.join('') +
    (order?.orderId ? small(`Zu deiner Bestellung <b>${esc(order.orderId)}</b>${bezug ? ` – ${bezug.html}` : ''}.`) : '') +
    sig.html;
  const plain = `${greeting(name)}\n\n${raw}\n\n` + (order?.orderId ? `Zu deiner Bestellung ${order.orderId}${bezug ? ` – ${bezug.text}` : ''}\n\n` : '') +
    sig.text + textFooter(settings, baseUrl);
  const subj = String(subject || '').trim() || (order?.orderId ? `Zu deiner Bestellung ${order.orderId}` : `Nachricht von ${BRAND}`);
  return {
    subject: subj,
    text: plain,
    html: renderLayout({ title: subj, preheader: raw.slice(0, 110), bodyHtml, settings, baseUrl }),
  };
}

/**
 * Kalendertag in deutscher Zeit plus n Tage → Date (12:00 UTC dieses Tages). Fristen zählen in Kalendertagen — mit festen 24 h
 * landete eine Bestellung zwischen 0 und 1 Uhr kurz vor dem Ende der Sommerzeit einen Tag zu früh.
 */
export function tagePlusBerlin(datum, n = 0) {
  const d = new Date(datum);
  if (isNaN(d)) return null;
  const [y, m, t] = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(d).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, t + n, 12));
}
/** Ende der Zahlungsfrist (AGB § 8: ZAHLUNGSFRIST_TAGE nach Vertragsschluss = Bestätigung, also completedAt; ältere Bestellungen: Bestelldatum) */
export function zahlungsfristBis(order) {
  const t = Date.parse(order?.completedAt || order?.createdAt || '');
  return Number.isFinite(t) ? tagePlusBerlin(t, ZAHLUNGSFRIST_TAGE) : null;
}
/** Frist in der Zahlungserinnerung: NACHFRIST_TAGE ab heute, aber nie vor dem Ende der Zahlungsfrist (frühe Erinnerung → deren Ende) */
export function zahlungserinnerungBis(order, heute = new Date()) {
  return new Date(Math.max(tagePlusBerlin(heute, NACHFRIST_TAGE).getTime(), zahlungsfristBis(order)?.getTime() || 0));
}
/** Läuft die reguläre Zahlungsfrist heute noch (deutsches Datum ≤ letzter Tag der Frist)? */
export function zahlungsfristLaeuft(order, heute = new Date()) {
  const f = zahlungsfristBis(order);
  return !!f && tagePlusBerlin(heute, 0).getTime() <= f.getTime();
}
/**
 * Zahlungserinnerung (Vorkasse, Admin-Knopf im Bestell-Drawer — keine Automatik): Betrag, Bankverbindung, Verwendungszweck und
 * eine Nachfrist (zahlungserinnerungBis). AGB § 8: „Geht die Zahlung auch nach einer Erinnerung mit Nachfrist nicht ein, kann
 * ich vom Vertrag zurücktreten.“ — das steht hier freundlich, aber klar. heute = Zeitpunkt der Erinnerung (Tests).
 */
export function zahlungserinnerung({ order, settings, baseUrl, heute = new Date() }) {
  const name = order.customer?.name;
  const sig = signoff(settings);
  const bis = zahlungserinnerungBis(order, heute)
    .toLocaleDateString('de-DE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const rows = bankRows(order, settings);
  const betrag = money(order.total, settings);
  const knopf = bestellKnopf(baseUrl, order);
  const lead = `zu deiner Bestellung <b>${esc(order.orderId)}</b> vom ${esc(dateDE(order.createdAt))} ist bei uns noch keine Zahlung eingegangen. Vielleicht ist sie schon unterwegs – dann hat sich diese E-Mail erledigt.`;
  const bitte = `Sonst überweise bitte <b>${esc(betrag)}</b> bis spätestens <b>${esc(bis)}</b>:`;
  // Rücktritt erst nach Ablauf der Zahlungsfrist und einer Erinnerung mit Nachfrist (AGB § 8) — eine frühe Erinnerung droht ihn nicht an
  const folge = zahlungsfristLaeuft(order, heute)
    ? 'Gedruckt wird, sobald das Geld da ist. Deine Zahlungsfrist läuft noch – diese E-Mail ist nur eine freundliche Erinnerung, damit nichts untergeht.'
    : `Gedruckt wird, sobald das Geld da ist. Ist bis dahin nichts eingegangen, stornieren wir die Bestellung (AGB §\u00a08) – du musst dann nichts weiter tun.`;
  const frage = 'Hast du es dir anders überlegt oder klappt etwas nicht? Antworte einfach auf diese E-Mail.';
  const bodyHtml =
    p(esc(greeting(name))) + p(lead) +
    box(`${bitte}<br>${bankTable(rows)}`) +
    p(esc(folge)) + p(esc(frage)) +
    (knopf ? button(knopf.href, knopf.label) : '') + sig.html;
  const text = `${greeting(name)}\n\n${htmlText(lead)}\n\n${htmlText(bitte)}\n` + rows.map(([k, v]) => `  ${k}: ${v}`).join('\n') +
    `\n\n${folge}\n\n${frage}\n\n` + (knopf ? `${knopf.label}: ${knopf.href}\n\n` : '') + sig.text + textFooter(settings, baseUrl);
  return {
    subject: `Erinnerung: Zahlung für deine Bestellung ${order.orderId}`,
    text,
    html: renderLayout({ title: 'Kleine Erinnerung an deine Zahlung', preheader: `${betrag} für Bestellung ${order.orderId} – bitte bis ${bis} überweisen`, bodyHtml, settings, baseUrl }),
  };
}

// ---------------------------------------------------------------------------
// Widerruf (elektronische Widerrufsfunktion, POST /api/widerruf) — Eingangsbestätigung an die Kundschaft
// und Meldung an den Shop. w = { ref, at, orderId, name, email, nachricht, orderMatched }
// ---------------------------------------------------------------------------
/** Inhalt der Erklärung als Zeilen [Bezeichnung, Wert] — Bestätigung und Admin-Meldung zeigen dasselbe */
function widerrufRows(w) {
  const order = String(w?.orderId || '').trim();
  return [
    ['Erklärung', order ? `Widerruf des Vertrags zu Bestellung ${order}` : 'Widerruf des Vertrags'],
    ['Eingegangen am', dateTimeDE(w?.at)],
    ['Referenz', String(w?.ref || '')],
    ['Bestellnummer', order || 'keine angegeben'],
    ['Name', String(w?.name || '')],
    ['E-Mail', String(w?.email || '')],
    ...(String(w?.nachricht || '').trim() ? [['Deine Nachricht', String(w.nachricht).trim()]] : []),
  ];
}
// Ehrlich schon in der Eingangsbestätigung: individuell gestaltete Vasen und Lampenschirme sind vom Widerrufsrecht ausgenommen (wie AGB/Widerrufsbelehrung)
const WIDERRUF_AUSSCHLUSS = 'Gut zu wissen: Für Vasen und Lampenschirme, die nach deinem Design gefertigt werden, ist das Widerrufsrecht in der Regel ausgeschlossen (§\u00a0312g Abs.\u00a02 Nr.\u00a01 BGB). Wir prüfen jeden Widerruf und sagen dir ehrlich, was möglich ist.';
/** Eingangsbestätigung (dauerhafter Datenträger): Inhalt der Erklärung, Datum + Uhrzeit des Eingangs, Referenz */
export function widerrufEingang({ widerruf: w, settings, baseUrl }) {
  const name = w?.name;
  const sig = signoff(settings);
  const rows = widerrufRows(w);
  const when = dateTimeDE(w?.at);
  const belehrung = isWeb(baseUrl) ? `${baseUrl}/widerruf` : '';
  const bodyHtml =
    p(esc(greeting(name))) +
    p(`hiermit bestätigen wir: Dein Widerruf ist am <b>${esc(when)}</b> bei uns eingegangen. Das hast du uns geschickt:`) +
    box(kvTable(rows)) +
    h2('Wie es weitergeht') +
    p(`Wir prüfen deinen Widerruf und melden uns in den nächsten Tagen bei dir – auch dazu, ob und wie es weitergeht. Bei Rückfragen nenn uns bitte die Referenz <b>${esc(w?.ref || '')}</b>.`) +
    small(esc(WIDERRUF_AUSSCHLUSS)) +
    small(`Bewahre diese E-Mail gern auf – sie ist deine Eingangsbestätigung.${belehrung ? ` Die Widerrufsbelehrung findest du unter ${link(belehrung, belehrung.replace(/^https?:\/\//, ''))}.` : ''}`) +
    sig.html;
  const text = `${greeting(name)}\n\nhiermit bestätigen wir: Dein Widerruf ist am ${when} bei uns eingegangen. Das hast du uns geschickt:\n\n` +
    rows.map(([k, v]) => `${k}: ${String(v).replace(/\r?\n/g, '\n  ')}`).join('\n') +
    `\n\nWIE ES WEITERGEHT\nWir prüfen deinen Widerruf und melden uns in den nächsten Tagen bei dir – auch dazu, ob und wie es weitergeht. Bei Rückfragen nenn uns bitte die Referenz ${w?.ref || ''}.\n${WIDERRUF_AUSSCHLUSS}\n\n` +
    `Bewahre diese E-Mail gern auf – sie ist deine Eingangsbestätigung.${belehrung ? ` Widerrufsbelehrung: ${belehrung}` : ''}\n\n${sig.text}` + textFooter(settings, baseUrl);
  return {
    subject: `Dein Widerruf ist eingegangen (${w?.ref || ''})`,
    text,
    html: renderLayout({ title: 'Dein Widerruf ist eingegangen', preheader: `Eingang am ${when} · Referenz ${w?.ref || ''}`, bodyHtml, settings, baseUrl }),
  };
}
/** Meldung an den Shop: neuer Widerruf (mit Hinweis, ob Bestellnummer und E-Mail zusammenpassen) */
export function adminWiderruf({ widerruf: w, settings, baseUrl }) {
  const rows = widerrufRows(w).map(([k, v]) => [k === 'Deine Nachricht' ? 'Nachricht' : k, v]);
  const order = String(w?.orderId || '').trim();
  const zuordnung = w?.orderMatched ? `Bestellung ${order} zugeordnet (E-Mail passt)` : order ? `Bestellung ${order} nicht zugeordnet – Bestellnummer unbekannt oder E-Mail passt nicht` : 'ohne Bestellnummer';
  const adminUrl = `${baseUrl}/admin`;
  const bodyHtml =
    p(`<b>${esc(w?.ref || '')}</b> · ${esc(dateTimeDE(w?.at))}`) +
    box(kvTable(rows)) +
    p(esc(zuordnung), w?.orderMatched ? '' : `color:${ACCENT_TEXT};`) +
    small('Die Eingangsbestätigung ist automatisch an die angegebene E-Mail-Adresse gegangen. Bitte prüfen und der Kundschaft antworten.') +
    button(adminUrl, 'Im Admin öffnen');
  const text = `Neuer Widerruf ${w?.ref || ''} (${dateTimeDE(w?.at)})\n\n` + rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
    `\n\n${zuordnung}\n\nAdmin: ${adminUrl}`;
  return {
    subject: `Widerruf ${w?.ref || ''}${order ? ` · ${order}` : ''} · ${w?.orderMatched ? 'zugeordnet' : 'bitte prüfen'}`,
    text,
    html: renderLayout({ title: 'Widerruf eingegangen', preheader: `${w?.name || ''} · ${zuordnung}`, bodyHtml, settings, baseUrl }),
  };
}

// ---------------------------------------------------------------------------
// Anfrage aus dem Shop („Farbe anfragen“ / „Individuelles Angebot“) — nur als Meldung an den Shop (Reply-To = Kundin). Eine Mail an die
// angegebene Adresse gibt es bewusst nicht: Sonst ließe sich das Formular nutzen, um beliebigen Adressen Mails zu schicken.
// anfrage = { id, at, anlass: 'farbe'|'angebot'|'uhren', farbe: { id, name, schrift? } | null, name, email, nachricht, benachrichtigen, code }
//   farbe.schrift = true: angefragt ist die Schriftfarbe einer Farbschrift (nicht die Farbe der Vase)
// ---------------------------------------------------------------------------
export const ANFRAGE_ANLASS_LABEL = { farbe: 'Farbe anfragen', angebot: 'Individuelles Angebot', uhren: 'Uhren: Bescheid geben' };   // uhren: Seite /uhren (Coming soon)
/** Design-Code in Lesefassung „K7P-3QX“ (wie im Shop) */
const codeLesbar = (c) => String(c || '').replace(/(.{3})(?=.)/g, '$1-');
export function adminAnfrage({ anfrage: a, settings, baseUrl }) {
  const anlass = ANFRAGE_ANLASS_LABEL[a?.anlass] || 'Anfrage';
  const farbe = String(a?.farbe?.name || '').trim();
  const schrift = !!farbe && a?.farbe?.schrift === true;
  const code = String(a?.code || '').trim();
  const designUrl = code && isWeb(baseUrl) ? `${baseUrl}/?d=${encodeURIComponent(code)}` : '';
  const rows = [
    ['Anlass', anlass],
    ...(farbe ? [[schrift ? 'Schriftfarbe' : 'Farbe', schrift ? `${farbe} (Farbschrift der Gravur)` : farbe]] : []),
    ['Name', String(a?.name || '')],
    ['E-Mail', String(a?.email || '')],
    ...(a?.anlass === 'farbe' ? [['Benachrichtigen', a?.benachrichtigen ? 'ja – sobald die Farbe bestellbar ist' : 'nein']] : []),
    ...(a?.anlass === 'uhren' ? [['Wunsch', 'Bescheid geben, sobald es Uhren von formsam gibt']] : []),
    ...(code ? [['Design-Code', codeLesbar(code)]] : []),
    ...lampenSchaetzungZeilen(a),
    ['Eingegangen', dateTimeDE(a?.at)],
  ];
  const nachricht = String(a?.nachricht || '').trim();
  const adminUrl = `${baseUrl}/admin#anfragen`;
  const antwort = `Antworte einfach auf diese Mail – die Antwort geht an ${a?.email || 'die Absenderin'}.`;
  const bodyHtml =
    p(`<b>${esc(anlass)}</b>${farbe ? ` · ${schrift ? 'Schriftfarbe ' : ''}${esc(farbe)}` : ''} · ${esc(a?.id || '')}`) +
    box(kvTable(rows)) +
    h2('Nachricht') +
    box(esc(nachricht).replace(/\r?\n/g, '<br>')) +
    (designUrl ? p(`Design ansehen: ${link(designUrl, codeLesbar(code))}`) : '') +
    small(esc(antwort) + ' Die Anfrage steht auch im Admin unter „Anfragen“.') +
    button(adminUrl, 'Im Admin öffnen');
  const text = `${anlass}${farbe ? ` – ${schrift ? 'Schriftfarbe ' : ''}${farbe}` : ''} (${a?.id || ''})\n\n` + rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
    `\n\nNachricht:\n${nachricht}\n` + (designUrl ? `\nDesign: ${designUrl}\n` : '') + `\n${antwort}\nAdmin: ${adminUrl}`;
  return {
    subject: `${anlass}${farbe ? ` ${schrift ? 'Schriftfarbe ' : ''}„${farbe}“` : ''} · ${String(a?.name || '').slice(0, 80)}`,
    text,
    html: renderLayout({ title: anlass, preheader: `${a?.name || ''}: ${nachricht.slice(0, 90)}`, bodyHtml, settings, baseUrl }),
  };
}

// ---------------------------------------------------------------------------
// Reklamation — vier Phasen (angelegt · eingegangen · erledigt · abgelehnt) × vier Arten
// (nachdruck · gutschein · ueberweisung · paypal). Nutzt order.reklamation; IBAN erscheint nur maskiert.
// ---------------------------------------------------------------------------
const ibanTail = (iban) => { const c = String(iban || '').replace(/\s+/g, ''); return c.length >= 4 ? `…${c.slice(-4)}` : ''; };
/** Rücksendeadresse (Firmendaten) als Zeilen */
function returnAddress(settings) {
  const co = settings?.company || {};
  const land = String(co.country || '').trim();
  return [co.name || BRAND, co.owner, co.street, [co.zip, co.city].filter(Boolean).join(' '), land && land !== 'Deutschland' ? land : '']
    .map((x) => String(x || '').trim()).filter(Boolean);
}
export function reklamationMail({ order, phase, settings, baseUrl, anhaenge = [] }) {
  const r = order?.reklamation;
  if (!r || typeof r !== 'object') throw new Error('Zu dieser Bestellung gibt es keine Reklamation');
  const ph = String(phase || '');
  if (!REKLA_PHASES.includes(ph)) throw new Error(`Unbekannte Reklamationsphase „${ph}“ (angelegt | eingegangen | erledigt | abgelehnt)`);
  const name = order.customer?.name;
  const sig = signoff(settings);
  const id = order.orderId;
  const art = REKLA_ART[r.art] ? r.art : 'nachdruck';
  const betrag = money(r.betrag ?? order.total, settings);
  const addr = returnAddress(settings);
  const credit = r.gutschriftNo ? creditNoteLink(baseUrl, order) : '';
  // „Was als Nächstes passiert“ je Art — Satz ohne Anfang (wird an einen Kontext gehängt)
  const NEXT = {
    nachdruck: `drucken wir dein Design neu – kostenlos, in der bestellten Farbe. Du bekommst wie gewohnt Bescheid, sobald der Nachdruck fertig und unterwegs ist.`,
    gutschein: `bekommst du von uns eine Gutschrift über <b>${esc(betrag)}</b> als Gutschein-Code, den du bei deiner nächsten Bestellung in der Kasse einlöst.`,
    ueberweisung: `überweisen wir dir <b>${esc(betrag)}</b> zurück` + (r.iban ? ` auf dein Konto (IBAN ${esc(ibanTail(r.iban))}).` : ` – dafür brauchen wir noch deine IBAN: antworte einfach kurz auf diese E-Mail.`),
    paypal: `erstatten wir dir <b>${esc(betrag)}</b> über PayPal auf das Konto, mit dem du bezahlt hast.`,
  };
  // Knopf wie bei den Status-Mails: Konto-Bestellung → Konto, Gast → Rechnung; Gutschein-Code → neues Design
  let knopf = bestellKnopf(baseUrl, order);
  let title, lead, extraHtml = '', extraText = '', preheader, subjectTail;
  const strip = htmlText;
  switch (ph) {
    case 'angelegt': {
      title = 'Deine Reklamation ist bei uns';
      subjectTail = 'Reklamation eingegangen';
      preheader = `Wir kümmern uns um Bestellung ${id}.`;
      lead = `danke für deine Nachricht zu Bestellung <b>${esc(id)}</b> – das tut uns leid, und wir kümmern uns darum. ` +
        (r.grund ? `Notiert haben wir: <i>„${esc(String(r.grund).trim())}“</i>. ` : '') +
        `Vereinbart ist: <b>${esc(REKLA_ART[art])}</b>.`;
      if (r.ruecksendung) {
        extraHtml = box(`<b>Bitte schick uns den Artikel zurück:</b><br>${addr.map(esc).join('<br>')}` +
          `<p style="margin:10px 0 0;font-size:13px;color:${SOFT};">Verpacke das Stück bitte gut gepolstert und antworte auf diese E-Mail kurz mit der <b>Sendungsnummer</b>, sobald das Paket unterwegs ist.</p>`) +
          p(`Sobald die Rücksendung bei uns ist, ${NEXT[art]}`);
        extraText = `BITTE ZURÜCKSCHICKEN AN\n${addr.join('\n')}\n\nVerpacke das Stück bitte gut gepolstert und antworte auf diese E-Mail kurz mit der Sendungsnummer, sobald das Paket unterwegs ist.\n\nSobald die Rücksendung bei uns ist, ${strip(NEXT[art])}\n\n`;
      } else {
        extraHtml = p(`Du musst nichts zurückschicken. In den nächsten Tagen ${NEXT[art]}`);
        extraText = `Du musst nichts zurückschicken. In den nächsten Tagen ${strip(NEXT[art])}\n\n`;
      }
      break;
    }
    case 'eingegangen': {
      title = 'Deine Rücksendung ist angekommen';
      subjectTail = 'Rücksendung eingegangen';
      preheader = `Das Paket zu Bestellung ${id} ist da – so geht es weiter.`;
      lead = `dein Paket zu Bestellung <b>${esc(id)}</b> ist bei uns eingetroffen – danke fürs Zurückschicken!`;
      extraHtml = p(`Als Nächstes ${NEXT[art]}`) + (r.note ? small(esc(String(r.note).trim())) : '');
      extraText = `Als Nächstes ${strip(NEXT[art])}\n\n` + (r.note ? `${String(r.note).trim()}\n\n` : '');
      break;
    }
    case 'erledigt': {
      preheader = `Bestellung ${id}: ${REKLA_ART[art]}`;
      switch (art) {
        case 'gutschein':
          title = 'Dein Gutschein-Code';
          subjectTail = 'dein Gutschein-Code';
          lead = `deine Reklamation zu Bestellung <b>${esc(id)}</b> ist erledigt: Hier ist deine Gutschrift über <b>${esc(betrag)}</b> als Gutschein-Code.`;
          extraHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 14px;"><tr><td align="center" style="background:${BG};border:2px dashed ${ACCENT};border-radius:12px;padding:18px 16px;">` +
            `<div style="font-family:${SANS};font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:${SOFT};margin-bottom:6px;">Gutschein-Code · ${esc(betrag)}</div>` +
            `<div style="font-family:${SANS};font-size:26px;font-weight:bold;letter-spacing:0.12em;color:${INK};">${esc(r.gutscheinCode || '')}</div></td></tr></table>` +
            p(`Gib den Code bei deiner nächsten Bestellung in der Kasse im Feld <b>„Gutscheincode“</b> ein – der Betrag wird direkt abgezogen. Der Code ist nicht an einen Mindestbestellwert gebunden und gilt auch während einer Aktion. Ist deine Bestellung kleiner, bleibt der Rest auf dem Code.`);
          extraText = `GUTSCHEIN-CODE (${betrag}): ${r.gutscheinCode || ''}\n\nGib den Code bei deiner nächsten Bestellung in der Kasse im Feld „Gutscheincode“ ein – der Betrag wird direkt abgezogen. Kein Mindestbestellwert, gilt auch während einer Aktion; ist deine Bestellung kleiner, bleibt der Rest auf dem Code.\n\n`;
          knopf = { href: orderLink(baseUrl), label: 'Neues Design entwerfen' };
          break;
        case 'ueberweisung':
          title = 'Deine Erstattung ist unterwegs';
          subjectTail = 'Erstattung per Überweisung';
          lead = `deine Reklamation zu Bestellung <b>${esc(id)}</b> ist erledigt: Wir überweisen dir <b>${esc(betrag)}</b>` +
            (r.iban ? ` auf dein Konto (IBAN ${esc(ibanTail(r.iban))})` : '') + ` – das Geld ist <b>innerhalb von 5 Werktagen</b> bei dir.`;
          break;
        case 'paypal':
          title = 'Erstattung über PayPal';
          subjectTail = 'Erstattung per PayPal';
          lead = `deine Reklamation zu Bestellung <b>${esc(id)}</b> ist erledigt: Wir haben dir <b>${esc(betrag)}</b> über PayPal erstattet – der Betrag ist in <b>1–3 Tagen</b> auf deinem PayPal-Konto sichtbar` +
            (r.refundId ? ` (Referenz ${esc(r.refundId)})` : '') + '.';
          break;
        default:
          title = 'Wir drucken dein Design neu';
          subjectTail = 'Nachdruck läuft an';
          lead = `deine Reklamation zu Bestellung <b>${esc(id)}</b> ist angenommen: Wir drucken dein Design neu – kostenlos, in der bestellten Farbe. Du bekommst wie gewohnt Bescheid, sobald der Nachdruck fertig und unterwegs ist.`;
      }
      if (credit) {
        // hängt die Gutschrift als PDF an (server.js mailAnhaenge), sagt die Mail das dazu
        const pdf = anhangListe(anhaenge).gutschrift.length ? ' Sie hängt auch als PDF an dieser E-Mail.' : '';
        extraHtml += p(`Die Gutschrift <b>${esc(r.gutschriftNo)}</b> zu deiner Rechnung findest du hier: ${link(credit, 'Gutschrift ansehen')}${pdf ? `.${pdf}` : ''}`);
        extraText += `Gutschrift ${r.gutschriftNo}: ${credit}${pdf ? `\n${pdf.trim()}` : ''}\n\n`;
      }
      if (r.note) { extraHtml += small(esc(String(r.note).trim())); extraText += `${String(r.note).trim()}\n\n`; }
      break;
    }
    case 'abgelehnt': {
      title = 'Zu deiner Reklamation';
      subjectTail = 'Rückmeldung zu deiner Reklamation';
      preheader = `Bestellung ${id}: Leider können wir die Reklamation nicht annehmen.`;
      lead = `wir haben uns deine Reklamation zu Bestellung <b>${esc(id)}</b> genau angesehen. Leider können wir sie in diesem Fall nicht annehmen – das tut uns wirklich leid.`;
      extraHtml = (r.note ? box(`<b>Unsere Begründung:</b><br>${esc(String(r.note).trim())}`) : '') +
        p(`Wenn du das anders siehst oder noch Fragen hast, antworte einfach auf diese E-Mail – wir finden gemeinsam eine Lösung.`);
      extraText = (r.note ? `Unsere Begründung: ${String(r.note).trim()}\n\n` : '') + `Wenn du das anders siehst oder noch Fragen hast, antworte einfach auf diese E-Mail – wir finden gemeinsam eine Lösung.\n\n`;
      break;
    }
  }
  const bodyHtml = p(esc(greeting(name))) + p(lead) + extraHtml + (knopf ? button(knopf.href, knopf.label) : '') + sig.html;
  const text = `${greeting(name)}\n\n${strip(lead)}\n\n${extraText}` +
    (knopf ? `${knopf.label}: ${knopf.href}\n\n` : '') + sig.text + textFooter(settings, baseUrl);
  return {
    subject: `Deine Bestellung ${id} – ${subjectTail}`,
    text,
    html: renderLayout({ title, preheader, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Passwort im Kundenkonto geändert (Hinweis an die Kontoadresse) — alle anderen Anmeldungen wurden dabei beendet.
 * Wer das nicht selbst war, setzt über „Passwort vergessen?“ sofort ein neues Passwort.
 */
export function passwortGeaendert({ user, settings, baseUrl }) {
  const name = user?.name;
  const sig = signoff(settings);
  const lead = (mail) => `das Passwort für dein ${BRAND}-Konto (${mail}) wurde gerade geändert. Alle anderen Anmeldungen sind damit beendet.`;
  const warnung = `Warst du das nicht? Dann setz bitte sofort über „Passwort vergessen?“ in der Anmeldung ein neues Passwort und antworte kurz auf diese E-Mail.`;
  const bodyHtml = p(esc(greeting(name))) + p(lead(`<b>${esc(user?.email || '')}</b>`)) + small(warnung) + button(orderLink(baseUrl), 'Zum Shop') + sig.html;
  const text = `${greeting(name)}\n\n${lead(user?.email || '')}\n\n${warnung}\n\n${sig.text}` + textFooter(settings, baseUrl);
  return {
    subject: `Dein Passwort bei ${BRAND} wurde geändert`,
    text,
    html: renderLayout({ title: 'Passwort geändert', preheader: 'Alle anderen Anmeldungen sind beendet.', bodyHtml, settings, baseUrl }),
  };
}

// ---------------------------------------------------------------------------
// Empfehlungsprogramm „Empfehlen & verdienen“ (lib/empfehlung.js): Meldung an den Shop, wenn ein Teilnehmer eine Auszahlung
// anfordert (IBAN bzw. PayPal-Adresse nur maskiert — vollständig steht sie im Admin), und die Mail an den Teilnehmer mit dem
// Guthaben-Code, wenn die Auszahlung als Guthaben erfolgt. Kundenmails und Belege erwähnen Empfehlungen nicht.
// ---------------------------------------------------------------------------
const EMPF_ART = { guthaben: 'Guthaben-Code für den Shop', ueberweisung: 'Überweisung', paypal: 'PayPal' };
/** Auszahlung angefordert → Meldung an den Shop (Admin-Adresse) */
export function adminEmpfehlungAuszahlung({ auszahlung: a, teilnehmer: t, settings, baseUrl }) {
  const art = Object.hasOwn(EMPF_ART, String(a?.art)) ? EMPF_ART[a.art] : '';   // nur bekannte Arten (nie Funktionen wie „toString“)
  const rows = [
    ['Betrag', money(a?.betrag, settings)],
    ['Gewünscht als', art],
    ...(a?.zielMaskiert ? [[a.art === 'paypal' ? 'PayPal' : 'IBAN', `${a.zielMaskiert} (vollständig im Admin)`]] : []),
    ...(a?.kontoinhaber ? [['Kontoinhaber', a.kontoinhaber]] : []),
    ['Konto', `${t?.name || ''} · ${t?.email || ''}`],
    ['Code', String(t?.code || '')],
    ['Angefordert', dateTimeDE(a?.at)],
  ];
  const adminUrl = `${baseUrl}/admin#empfehlung`;
  const bodyHtml = p(`<b>Auszahlung angefordert</b> · ${esc(a?.id || '')}`) + box(kvTable(rows)) +
    small('Bitte im Admin unter „Empfehlungen“ prüfen und als ausgezahlt markieren – bei „Guthaben“ erzeugt der Knopf dort den Code und schickt ihn an den Teilnehmer.') +
    button(adminUrl, 'Im Admin öffnen');
  const text = `Auszahlung angefordert (${a?.id || ''})\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nAdmin: ${adminUrl}`;
  return {
    subject: `Auszahlung angefordert: ${money(a?.betrag, settings)} · ${String(t?.alias || t?.name || '').slice(0, 60)}`,
    text,
    html: renderLayout({ title: 'Auszahlung angefordert', preheader: `${money(a?.betrag, settings)} als ${art}`, bodyHtml, settings, baseUrl }),
  };
}
/** Auszahlung als Guthaben → Mail an den Teilnehmer (Kontoadresse) mit dem Code; name nur, wenn er wie ein Name aussieht (server.js kontoMailName) */
export function empfehlungGuthaben({ user, betrag, code, settings, baseUrl }) {
  const sig = signoff(settings);
  const name = user?.name;
  const lead = `deine Provision aus „Empfehlen & verdienen“ ist da: <b>${esc(money(betrag, settings))}</b> als Guthaben für den Shop.`;
  const so = 'Gib den Code in der Kasse im Feld „Gutscheincode“ ein. Er gilt ohne Mindestbestellwert und auch während einer Aktion, deckt auch die Versandkosten, und was du nicht verbrauchst, bleibt für die nächste Bestellung auf dem Code.';
  const bodyHtml = p(esc(greeting(name))) + p(lead) +
    box(`<div style="font-size:13px;color:${SOFT};">Dein Guthaben-Code</div><div style="font-size:22px;letter-spacing:0.06em;font-weight:bold;margin-top:2px;">${esc(code)}</div>`) +
    p(esc(so)) + button(orderLink(baseUrl), 'Zum Shop') +
    small('Behandle den Code wie Bargeld – wer ihn kennt, kann ihn einlösen.') + sig.html;
  const text = `${greeting(name)}\n\ndeine Provision aus „Empfehlen & verdienen“ ist da: ${money(betrag, settings)} als Guthaben für den Shop.\n\nDein Guthaben-Code: ${code}\n\n${so}\n\nBehandle den Code wie Bargeld – wer ihn kennt, kann ihn einlösen.\n\n${sig.text}` + textFooter(settings, baseUrl);
  return {
    subject: `Dein Guthaben über ${money(betrag, settings)} bei ${BRAND}`,
    text,
    html: renderLayout({ title: 'Dein Guthaben ist da', preheader: `${money(betrag, settings)} – einlösbar in der Kasse.`, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Freischaltung im Empfehlungsprogramm (Admin → Empfehlungen/Kunden, „Mail senden“): persönlicher Link und Code, Rabatt für Bestellende,
 * Sätze, Haltefrist, Mindestbetrag, Hinweis auf die Zustimmung im Konto (nur wenn sie noch fehlt) und auf die Teilnahmebedingungen.
 * Zahlen nur aus Einstellungen und Freischaltung; alles aus Eingaben maskiert. geaendert = Code/Rabatt wurden geändert (anderer Betreff).
 */
export function empfehlungFreigeschaltet({ user, alias = '', code, codeAnzeige = '', link: adresse = '', rabatt = 0, mitAktion = false, satzLink, satzGalerie, halteTage, mindestAuszahlung, zustimmungOffen = false, geaendert = false, alterCode = '', settings, baseUrl }) {
  const sig = signoff(settings);
  const name = user?.name;
  const pz = (n) => `${String(Math.round((Number(n) || 0) * 100) / 100).replace('.', ',')} %`;
  const tage = Math.max(0, Math.round(Number(halteTage) || 0));
  const codeZeige = String(codeAnzeige || code || '');
  const r = Math.round((Number(rabatt) || 0) * 100) / 100;
  const lead = geaendert
    ? 'wir haben deine Angaben für „Empfehlen & verdienen“ geändert. So gelten sie ab sofort:'
    : 'wir haben dich für „Empfehlen & verdienen“ freigeschaltet: Ab sofort hast du einen persönlichen Link und einen Code für deine Empfehlungen.';
  const rabattSatz = r > 0
    ? `Wer über deinen Link kommt oder deinen Code in der Kasse ins Feld „Gutscheincode“ eingibt, bekommt ${pz(r)} Rabatt auf den Preis der Vasen (ohne Versand)${mitAktion ? '' : '; nicht zusammen mit einer laufenden Aktion, die die Bestellung günstiger macht'}. Je Bestellung gilt ein Code – ein weiterer Gutschein geht dann nicht.`
    : 'Wer über deinen Link kommt oder deinen Code in der Kasse ins Feld „Gutscheincode“ eingibt, wird dir zugeordnet – am Preis ändert das für die Bestellenden nichts.';
  const provision = provisionSatz({ link: satzLink, galerie: satzGalerie, nachRabatt: r > 0, pz });
  const frist = tage > 0
    ? `Auszahlbar wird eine Provision ${tage === 1 ? '1 Tag' : `${tage} Tage`} nach dem Versand, wenn die Bestellung bezahlt ist`
    : 'Auszahlbar wird eine Provision, sobald die Bestellung bezahlt und versendet ist';
  const auszahlung = `${frist}; auszahlen können wir ab ${money(Number(mindestAuszahlung) || 0, settings)} – als Guthaben für den Shop oder per Überweisung bzw. PayPal.`;
  const zustimmung = 'Bevor wir dir etwas auszahlen können, bestätige bitte einmal in deinem Konto unter „Empfehlen & verdienen“, dass du die Teilnahmebedingungen gelesen hast und mindestens 18 Jahre alt bist.';
  const bedingungen = `${isWeb(baseUrl) ? `${baseUrl}` : ''}/mitmachen`;
  const werbung = 'Weil du für Empfehlungen Geld bekommst, ist das Werbung: Kennzeichne Beiträge bitte deutlich, zum Beispiel mit „Anzeige“. Nenne einen Rabatt nur so, wie er hier steht.';
  // Anzeigename öffentlich erst nach der Zustimmung (server.js empfehlerVon) — bis dahin sehen Bestellende nur den Code
  const aliasSatz = !alias ? '' : zustimmungOffen
    ? `Sobald du zugestimmt hast, sehen Bestellende in Warenkorb und Kasse „Empfohlen von ${alias}“ – bis dahin nur deinen Code.`
    : `Bestellende sehen in Warenkorb und Kasse „Empfohlen von ${alias}“.`;
  // Code geändert: der bisherige gilt sofort nicht mehr (/mitmachen § 9) — geteilte Links und Beiträge damit ersetzen
  const alt = geaendert && alterCode && String(alterCode) !== codeZeige ? String(alterCode) : '';
  const altSatz = alt ? `Dein bisheriger Code „${alt}“ und Links damit gelten nicht mehr – bitte ersetze sie überall, wo du sie geteilt hast.` : '';
  const bodyHtml = p(esc(greeting(name))) + p(esc(lead)) +
    box(`<div style="font-size:13px;color:${SOFT};">Dein Link</div><div style="font-size:15px;margin:2px 0 10px;word-break:break-all;">${adresse && isWeb(adresse) ? `<a href="${esc(adresse)}" style="color:${ACCENT_TEXT};">${esc(adresse)}</a>` : esc(adresse)}</div>` +
      `<div style="font-size:13px;color:${SOFT};">Dein Code</div><div style="font-size:22px;letter-spacing:0.06em;font-weight:bold;margin-top:2px;">${esc(codeZeige)}</div>`) +
    (altSatz ? p(`<b>${esc(altSatz)}</b>`) : '') +
    p(esc(rabattSatz)) + (aliasSatz ? p(esc(aliasSatz)) : '') + p(esc(provision)) + p(esc(auszahlung)) +
    (zustimmungOffen ? p(`<b>${esc(zustimmung)}</b>`) : '') +
    p(`${esc(werbung)} Alle Regeln stehen in den ${isWeb(baseUrl) ? link(bedingungen, 'Teilnahmebedingungen') : `Teilnahmebedingungen (${esc(bedingungen)})`}.`) +
    (isWeb(baseUrl) ? button(kontoLink(baseUrl), 'Zu meinem Konto') : '') + sig.html;
  const text = `${greeting(name)}\n\n${lead}\n\nDein Link: ${adresse}\nDein Code: ${codeZeige}\n\n${altSatz ? `${altSatz}\n\n` : ''}${rabattSatz}\n${aliasSatz ? `\n${aliasSatz}\n` : ''}\n${provision}\n\n${auszahlung}\n` +
    (zustimmungOffen ? `\n${zustimmung}\n` : '') +
    `\n${werbung} Alle Regeln stehen in den Teilnahmebedingungen: ${bedingungen}\n` +
    (isWeb(baseUrl) ? `\nZu meinem Konto: ${kontoLink(baseUrl)}\n` : '') + `\n${sig.text}` + textFooter(settings, baseUrl);
  return {
    subject: geaendert ? `Deine Empfehlungsangaben bei ${BRAND} haben sich geändert` : `Dein persönlicher Empfehlungslink bei ${BRAND}`,
    text,
    html: renderLayout({ title: geaendert ? 'Deine Empfehlungsangaben' : 'Dein Empfehlungslink', preheader: 'Link und Code für „Empfehlen & verdienen“', bodyHtml: nbspPct(bodyHtml), settings, baseUrl }),
  };
}
/**
 * Freischaltung beendet (Admin → Empfehlungen → „Freischaltung beenden“, Haken „Mail an die Person senden“; /mitmachen § 9 „ich sage dir
 * Bescheid“): bisheriger Link und Code gelten nicht mehr, Galerie-Teil und verdiente Provisionen bleiben. neuerLink: Link der Teilnahme,
 * wenn „Empfehlungslink für alle“ an ist (dann ohne Rabatt) — sonst ''.
 */
export function empfehlungFreischaltungBeendet({ user, codeAnzeige = '', neuerLink = '', settings, baseUrl }) {
  const sig = signoff(settings);
  const name = user?.name;
  const code = String(codeAnzeige || '');
  const lead = `wir haben deine Freischaltung für „Empfehlen & verdienen“ beendet: Dein persönlicher Link und dein Code${code ? ` „${code}“` : ''} gelten ab sofort nicht mehr. Bitte entferne sie dort, wo du sie geteilt hast.`;
  const bleibt = 'Provisionen, die du schon verdient hast, bleiben dir erhalten – du siehst sie in deinem Konto unter „Empfehlen & verdienen“ und kannst sie dir dort auszahlen lassen. Deine Teilnahme mit Galerie-Entwürfen bleibt bestehen: Wird einer deiner Entwürfe bestellt, bekommst du weiter deinen Anteil.';
  const linkSatz = neuerLink ? `Solange persönliche Links für alle Teilnehmenden gelten, hast du einen neuen Link ohne Rabatt für Bestellende: ${neuerLink}` : '';
  const bedingungen = `${isWeb(baseUrl) ? `${baseUrl}` : ''}/mitmachen`;
  const bodyHtml = p(esc(greeting(name))) + p(`<b>${esc(lead)}</b>`) + p(esc(bleibt)) +
    (linkSatz ? p(esc(linkSatz)) : '') +
    p(`Alle Regeln stehen in den ${isWeb(baseUrl) ? link(bedingungen, 'Teilnahmebedingungen') : `Teilnahmebedingungen (${esc(bedingungen)})`}. Bei Fragen antworte einfach auf diese E-Mail.`) +
    (isWeb(baseUrl) ? button(kontoLink(baseUrl), 'Zu meinem Konto') : '') + sig.html;
  const text = `${greeting(name)}\n\n${lead}\n\n${bleibt}\n${linkSatz ? `\n${linkSatz}\n` : ''}\nAlle Regeln stehen in den Teilnahmebedingungen: ${bedingungen}\nBei Fragen antworte einfach auf diese E-Mail.\n` +
    (isWeb(baseUrl) ? `\nZu meinem Konto: ${kontoLink(baseUrl)}\n` : '') + `\n${sig.text}` + textFooter(settings, baseUrl);
  return {
    subject: `Dein Empfehlungslink bei ${BRAND} gilt nicht mehr`,
    text,
    html: renderLayout({ title: 'Dein Empfehlungslink', preheader: 'Link und Code für „Empfehlen & verdienen“ gelten nicht mehr', bodyHtml: nbspPct(bodyHtml), settings, baseUrl }),
  };
}

// ---------------------------------------------------------------------------
// Entwürfe-Galerie („Entwürfe zum Nachbestellen“, server.js Abschnitt „Entwürfe-Galerie“): Meldung an den Shop, wenn ein Kundenkonto
// einen Entwurf einreicht, und eine kurze Nachricht an die Konto-Adresse der Einreicherin bei Freigabe bzw. Ablehnung. Alle Texte aus
// dem Konto (Titel, Beschreibung, Anzeigename, Grund) nur maskiert; im Betreff der Kundenmail steht kein eingegebener Text.
// ---------------------------------------------------------------------------
/** Meldung an den Shop: neuer Entwurf wartet auf Freigabe (Admin → Galerie-Entwürfe) */
export function adminGalerieEintrag({ eintrag: e, konto = {}, settings, baseUrl, gravur = '' }) {
  const code = String(e?.code || '');
  const designUrl = code && isWeb(baseUrl) ? `${baseUrl}/?d=${encodeURIComponent(code)}` : '';
  const adminUrl = `${baseUrl}/admin#galerie`;
  const rows = [
    ['Titel', String(e?.titel || '')],
    ...(e?.beschreibung ? [['Beschreibung', String(e.beschreibung)]] : []),
    ['Anzeigename', String(e?.alias || '')],
    // Gravurtext wird mit dem Entwurf öffentlich — bei Namen/Daten Dritter ablehnen
    ...(gravur ? [['Gravur (wird öffentlich)', `„${String(gravur).slice(0, 80)}“`]] : []),
    ['Konto', `${String(konto.name || '').slice(0, 80)} <${String(konto.email || '')}>`],
    ['Design-Code', codeLesbar(code)],
    ['Eingereicht', dateTimeDE(e?.createdAt)],
  ];
  const bodyHtml =
    p(`<b>Neuer Entwurf für die Galerie</b> · ${esc(e?.id || '')}`) +
    box(kvTable(rows)) +
    (designUrl ? p(`Design ansehen: ${link(designUrl, codeLesbar(code))}`) : '') +
    small('Er erscheint erst nach deiner Freigabe im Shop. Freigabe oder Ablehnung (mit Grund) geht automatisch als kurze Mail an die Konto-Adresse.') +
    button(adminUrl, 'Im Admin ansehen');
  const text = `Neuer Entwurf für die Galerie (${e?.id || ''})\n\n` + rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
    (designUrl ? `\n\nDesign: ${designUrl}` : '') + `\n\nEr erscheint erst nach deiner Freigabe im Shop.\nAdmin: ${adminUrl}`;
  return {
    subject: `Neuer Entwurf für die Galerie · ${String(e?.titel || '').slice(0, 60)}`,
    text,
    html: renderLayout({ title: 'Neuer Galerie-Entwurf', preheader: `${e?.alias || ''}: „${e?.titel || ''}“ wartet auf Freigabe`, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Nachricht an die Einreicherin: ergebnis 'frei' (mit Link zum Entwurf und Teilen-Adresse) oder eine Einschränkung mit Grund (eintrag.ablehnGrund):
 * 'abgelehnt' (Einreichung nicht freigegeben), 'versteckt' (freigegebener Entwurf ausgeblendet) bzw. 'entfernt' (aus der Galerie gelöscht).
 * Begründung nach Art. 17 Abs. 3 DSA: was eingeschränkt ist, der Grund, die vertragliche Grundlage (/mitmachen § 7), keine automatische
 * Entscheidung und der Rechtsbehelf (Antwort auf die Mail, Weg zu den Gerichten). Anrede nur mit einem Namen, der wie ein Name aussieht
 * (server.js kontoMailName) — sonst „Hallo!“. mitLink: Die Einreicherin hat einen gültigen persönlichen Empfehlungslink (freigeschaltet
 * oder „Link für alle“) — nur dann trägt der Teilen-Link ihren Code und bringt auch für andere Vasen derselben Bestellung Provision.
 */
export function galerieEntscheidung({ eintrag: e, user, ergebnis, settings, baseUrl, teilenLink = '', erstellerLink = '', mitLink = false }) {
  const sig = signoff(settings);
  const titel = String(e?.titel || '');
  const frei = ergebnis === 'frei';
  const ansehen = `${baseUrl}/?entwurf=${encodeURIComponent(e?.id || '')}`;
  const konto = kontoLink(baseUrl);
  const kontoSatz = 'Im Konto unter „Meine Entwürfe in der Galerie“ siehst du Herzen und Bestellungen und kannst den Entwurf jederzeit zurückziehen.';
  const provision = mitLink
    ? 'Du bekommst über „Empfehlen & verdienen“ für Bestellungen deines Entwurfs eine Provision – und über deinen Teilen-Link auch für alles andere, was dabei bestellt wird.'
    : 'Wenn du am Programm „Empfehlen & verdienen“ in deinem Konto teilnimmst, bekommst du für Bestellungen deines Entwurfs eine Provision.';
  const grund = String(e?.ablehnGrund || '').trim();
  // Einschränkung: was passiert ist (Satz mit Titel als Platzhalter) und wie es weitergeht
  const art = ergebnis === 'versteckt' || ergebnis === 'entfernt' ? ergebnis : 'abgelehnt';
  const was = {
    abgelehnt: ['danke, dass du deinen Entwurf ', ' eingereicht hast. Leider können wir ihn so nicht in der Galerie zeigen.'],
    versteckt: ['deinen Entwurf ', ' zeigen wir ab sofort nicht mehr in der Galerie – auch seine Teilen-Seite und deine Ersteller-Seite zeigen ihn nicht mehr.'],
    entfernt: ['deinen Entwurf ', ' haben wir aus der Galerie entfernt – auch seine Teilen-Seite und deine Ersteller-Seite zeigen ihn nicht mehr.'],
  }[art];
  const weiter = {
    abgelehnt: 'Du kannst ihn gern anpassen und noch einmal einreichen. Dein Design-Code bleibt gültig – bestellen kannst du die Vase natürlich trotzdem.',
    versteckt: 'Dein Design-Code bleibt gültig – bestellen kannst du die Vase natürlich trotzdem. Bestellungen, die schon aufgegeben sind, bleiben unberührt.',
    entfernt: 'Dein Design-Code bleibt gültig – bestellen kannst du die Vase natürlich trotzdem. Bestellungen, die schon aufgegeben sind, bleiben unberührt.',
  }[art];
  const bedingungen = `${isWeb(baseUrl) ? baseUrl : ''}/mitmachen#galerie`;
  const rechtText = ['Grundlage ist § 7 der Teilnahmebedingungen (', '). Die Entscheidung haben wir selbst getroffen, ohne automatische Filter. Bist du anderer Meinung, antworte einfach auf diese E-Mail – wir sehen sie uns noch einmal an. Unabhängig davon steht dir der Weg zu den Gerichten offen.'];
  const bodyHtml = frei
    ? p(esc(greeting(user?.name))) +
      p(`gute Nachricht: Dein Entwurf <b>„${esc(titel)}“</b> steht jetzt bei den „Entwürfen zum Nachbestellen“ – mit deinem Anzeigenamen <b>„${esc(e?.alias || '')}“</b>. Andere können ihm ein Herz geben und ihn direkt bestellen.`) +
      button(ansehen, 'Entwurf ansehen') +
      (teilenLink ? small(`Zum Teilen (z. B. in sozialen Netzwerken): ${link(teilenLink, teilenLink)}`) : '') +
      (erstellerLink ? small(`Alle deine Entwürfe auf einer Seite: ${link(erstellerLink, erstellerLink)}`) : '') +
      small(esc(kontoSatz) + ' ' + esc(provision)) + sig.html
    : p(esc(greeting(user?.name))) +
      p(`${esc(was[0])}<b>„${esc(titel)}“</b>${esc(was[1])}`) +
      (grund ? box(`<b>Grund:</b> ${esc(grund)}`) : '') +
      p(esc(weiter)) +
      small(`${esc(rechtText[0])}${link(bedingungen, 'Teilnahmebedingungen § 7')}${esc(rechtText[1])}`) +
      p(link(konto, 'Zu deinem Konto →')) + sig.html;
  const text = frei
    ? `${greeting(user?.name)}\n\ngute Nachricht: Dein Entwurf „${titel}“ steht jetzt bei den „Entwürfen zum Nachbestellen“ – mit deinem Anzeigenamen „${e?.alias || ''}“. Andere können ihm ein Herz geben und ihn direkt bestellen.\n\nEntwurf ansehen: ${ansehen}\n` +
      (teilenLink ? `Zum Teilen: ${teilenLink}\n` : '') + (erstellerLink ? `Alle deine Entwürfe: ${erstellerLink}\n` : '') + `\n${kontoSatz} ${provision}\n\n${sig.text}` + textFooter(settings, baseUrl)
    : `${greeting(user?.name)}\n\n${was[0]}„${titel}“${was[1]}\n` +
      (grund ? `\nGrund: ${grund}\n` : '') + `\n${weiter}\n\n${rechtText[0]}${bedingungen}${rechtText[1]}\n\nDein Konto: ${konto}\n\n${sig.text}` + textFooter(settings, baseUrl);
  const vorschau = { abgelehnt: 'Leider können wir ihn so nicht zeigen – hier der Grund.', versteckt: 'Wir zeigen ihn nicht mehr in der Galerie – hier der Grund.', entfernt: 'Wir haben ihn aus der Galerie entfernt – hier der Grund.' }[art];
  return {
    subject: frei ? `Dein Entwurf ist jetzt in der ${BRAND}-Galerie` : art === 'abgelehnt' ? `Zu deinem Entwurf für die ${BRAND}-Galerie` : `Zu deinem Entwurf in der ${BRAND}-Galerie`,
    text,
    html: renderLayout({ title: frei ? 'Dein Entwurf ist freigegeben' : 'Zu deinem Galerie-Entwurf', preheader: frei ? 'Ab jetzt können andere ihn sehen, liken und bestellen.' : vorschau, bodyHtml, settings, baseUrl }),
  };
}

/**
 * Einladung in den Admin-Bereich (Benutzerverwaltung im Admin, nur Inhaber): einmaliger Link auf die Einrichtungsseite
 * (/admin?einladung=…), 48 Stunden gültig — dort setzt die eingeladene Person ein Passwort und/oder legt gleich einen Passkey an.
 * name/von sind von Admins eingetragene Namen (maskiert); wartung: Shop im Wartungsmodus → Hinweis auf das Zugangskennwort.
 */
/**
 * Hinweis an die Inhaber (und die bisherige Admin-Adresse): Bankverbindung des Shops oder Absender-/Meldeadressen der Shop-Mails
 * wurden geändert. aenderungen = [[Bezeichnung, alt, neu]] (IBAN schon maskiert), wer = Admin-Benutzer, am = ISO-Zeitpunkt.
 * Geht bewusst auch an die bisherige Adresse — eine stille Umleitung von Überweisungen oder Bestellmeldungen fällt so auf.
 */
export function adminZielGeaendert({ aenderungen = [], wer = '', am, settings, baseUrl }) {
  const rows = [...aenderungen.map(([k, alt, neu]) => [k, `${String(alt || '—')} → ${String(neu || '—')}`]), ['Geändert von', String(wer || 'unbekannt')], ['Zeitpunkt', dateTimeDE(am)]];
  const adminUrl = `${baseUrl}/admin#company`;
  const warnung = 'Warst du das nicht oder kennst du die Änderung nicht? Dann melde dich bitte sofort im Admin an, prüf unter „Mein Unternehmen“ und „E-Mail“ die Angaben, ändere dein Passwort und beende unter „Benutzer“ die Zugänge, die du nicht kennst.';
  const bodyHtml = p('<b>Im Admin wurden Angaben geändert, an die Geld oder Meldungen des Shops gehen.</b>') + box(kvTable(rows)) + small(esc(warnung)) + button(adminUrl, 'Admin öffnen');
  const text = `Im Admin wurden Angaben geändert, an die Geld oder Meldungen des Shops gehen.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${warnung}\n\nAdmin: ${adminUrl}`;
  return {
    subject: `⚠️ ${BRAND}: ${aenderungen.map(([k]) => k).join(', ').slice(0, 120)} geändert`,
    text,
    html: renderLayout({ title: 'Bankverbindung oder Mail-Adressen geändert', preheader: `Geändert von ${String(wer || 'unbekannt')}`, bodyHtml, settings, baseUrl }),
  };
}
export const EINLADUNG_STUNDEN = 48;
export function adminEinladung({ name, email, von, rolle, link: einladungsLink, wartung = false, settings, baseUrl }) {
  const sig = signoff(settings);
  const wer = String(von || '').trim();
  const rolleText = rolle === 'inhaber' ? 'Inhaber (alle Rechte, auch Benutzer und Zugangsdaten)' : 'Admin (Bestellungen, Druck, Farben, Preise, Inhalte)';
  const leadText = wer ? `${wer} hat dich in den Admin-Bereich von ${BRAND} eingeladen` : `du wurdest in den Admin-Bereich von ${BRAND} eingeladen`;
  const schritt = `Über den Button legst du dein Passwort fest oder richtest gleich einen Passkey ein (Anmeldung mit Fingerabdruck, Gesicht oder Geräte-PIN). Der Link gilt ${EINLADUNG_STUNDEN} Stunden und nur einmal.`;
  const wartungText = 'Der Shop ist gerade im Wartungsmodus: Gib zuerst das Zugangskennwort ein (bekommst du von der Person, die dich eingeladen hat) und öffne danach diesen Link noch einmal, falls die Einrichtung nicht gleich erscheint.';
  const fremd = 'Du erwartest keine Einladung? Dann ignoriere diese E-Mail einfach – ohne den Link entsteht kein Zugang.';
  const bodyHtml =
    p(esc(greeting(name))) +
    p(`${esc(leadText)} – für <b>${esc(email || '')}</b>, Rolle: ${esc(rolleText)}.`) +
    p(esc(schritt)) +
    button(einladungsLink, 'Zugang einrichten') +
    (wartung ? small(esc(wartungText)) : '') +
    small(`Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:<br>${link(einladungsLink, einladungsLink)}`) +
    small(esc(fremd)) +
    sig.html;
  const text = `${greeting(name)}\n\n${leadText} – für ${email || ''}, Rolle: ${rolleText}.\n\n${schritt}\n\n${einladungsLink}\n\n` +
    (wartung ? `${wartungText}\n\n` : '') + `${fremd}\n\n${sig.text}` + textFooter(settings, baseUrl);
  return {
    subject: `Einladung in den Admin-Bereich von ${BRAND}`,
    text,
    html: renderLayout({ title: 'Einladung in den Admin-Bereich', preheader: `Zugang einrichten – der Link gilt ${EINLADUNG_STUNDEN} Stunden.`, bodyHtml, settings, baseUrl }),
  };
}

// ---------------------------------------------------------------------------
// Ältere Anfragen von /lampen (bis Ende 2026) tragen die damalige unverbindliche Schätzung: anfrage.lampenSchaetzung = { von, bis,
// text: 'etwa 64 €' | 'etwa 58–70 €' } → Zeile in der Anfrage-Mail (adminAnfrage). Neue Anfragen haben das Feld nicht.
// ---------------------------------------------------------------------------
function lampenSchaetzungZeilen(a) {
  const t = String(a?.lampenSchaetzung?.text || '').trim();
  return t ? [['Preisschätzung im Konfigurator', t.slice(0, 40)]] : [];
}
