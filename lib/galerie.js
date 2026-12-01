// formsam — Entwürfe-Galerie („Entwürfe zum Nachbestellen“): reine Hilfen ohne Dateizugriff — Eingaben prüfen, öffentliche Felder,
// Sortierung, Teilen- und Ersteller-Seite. Daten (data/galerie.json, data/galerie-likes.json), Routen, Bremsen und Mails stehen in server.js
// (Abschnitt „Entwürfe-Galerie“); tools/test-galerie.mjs prüft beides.

export const GALERIE_STATUS = ['wartet', 'frei', 'abgelehnt', 'versteckt'];
export const STATUS_LABEL = { wartet: 'wartet auf Freigabe', frei: 'freigegeben', abgelehnt: 'abgelehnt', versteckt: 'versteckt' };
/** Kennung eines Eintrags: 8 Zeichen aus dem Code-Alphabet (ohne I/L/O/0/1) — auch Teil der Teilen-Adresse /e/<id> */
export const GALERIE_ID_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
/** Öffentliche Kennung einer Ersteller-Seite (/von/<Kennung>): gleiches Format, zufällig je Konto — verrät weder Konto-ID noch E-Mail */
export const ERSTELLER_RE = GALERIE_ID_RE;
/** Empfehlungscode in Teilen-Links (Normalform wie lib/empfehlung.js codeNorm: 4–20 Zeichen A–Z/0–9 — Zufallscodes und eigene wie „MIA10“) */
export const REF_RE = /^[A-Z0-9]{4,20}$/;
export const TITEL_MIN = 2, TITEL_MAX = 60, BESCHREIBUNG_MAX = 200, ALIAS_MIN = 2, ALIAS_MAX = 30, GRUND_MIN = 3, GRUND_MAX = 300;

/**
 * Eine Zeile Text aus dem Browser: nur Zeichenketten, vor jedem Ausdruck begrenzt (linear), ohne Steuer-, Format- und Bidi-Zeichen
 * (sie verdrehten auf der Seite die Leserichtung), Leerraum zusammengefasst; spitze Klammern und Links sind nicht erlaubt (öffentliche
 * Anzeige, Teilen-Vorschau in sozialen Netzwerken). → { text } oder { error }
 */
export function galerieText(raw, { min = 0, max, fehler }) {
  if (raw === undefined || raw === null) raw = '';
  if (typeof raw !== 'string' || raw.length > max * 4 + 50) return { error: fehler };
  const text = raw.replace(/\p{Cf}+/gu, '').replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (text.length < min || text.length > max || /[<>]/.test(text)) return { error: fehler };
  if (/https?:\/\/|www\.|\.(de|com|net|org|io|shop)(\/|\b)/i.test(text)) return { error: `${fehler.replace(/\.$/, '')} – ohne Links und Webadressen.` };
  return { text };
}
export const titelAus = (v) => galerieText(v, { min: TITEL_MIN, max: TITEL_MAX, fehler: `Bitte gib deinem Entwurf einen Titel (${TITEL_MIN} bis ${TITEL_MAX} Zeichen, ohne < und >).` });
export const beschreibungAus = (v) => galerieText(v, { max: BESCHREIBUNG_MAX, fehler: `Die Beschreibung darf höchstens ${BESCHREIBUNG_MAX} Zeichen lang sein (ohne < und >).` });
export const aliasAus = (v) => galerieText(v, { min: ALIAS_MIN, max: ALIAS_MAX, fehler: `Bitte gib einen Anzeigenamen an (${ALIAS_MIN} bis ${ALIAS_MAX} Zeichen, ohne < und >).` });
/** Label einer Karte auf der Desktop-Startseite (Admin → Galerie-Entwürfe → Bearbeiten), z. B. „Signature“ — '' = keins. Nur setzen, was stimmt:
 *  „Bestseller“ und „Neu“ setzt die Startseite selbst aus echten Zahlen (js/ss-designs.js). */
export const LABEL_MAX = 24;
export const labelAus = (v) => galerieText(v, { max: LABEL_MAX, fehler: `Label: höchstens ${LABEL_MAX} Zeichen, ohne < und >.` });
/** Grund einer Einschränkung (Ablehnen, Ausblenden, Entfernen eines Kunden-Entwurfs — geht per Mail an die Einreicherin, Art. 17 DSA) */
export const grundAus = (v, wofuer = 'für die Ablehnung') => galerieText(v, { min: GRUND_MIN, max: GRUND_MAX, fehler: `Bitte nenn einen Grund ${wofuer} (${GRUND_MIN} bis ${GRUND_MAX} Zeichen).` });

/**
 * Bild eines Eintrags: gewähltes Bild (Formenkarte oder Foto der Foto-Galerie) oder das eigene Bild des Eintrags
 * (data/galerie-bilder/<ID>.jpg: beim Einreichen im Browser gerendert bzw. beim Anlegen aus dem Vorschaubild des Codes kopiert — fest
 * mit dem Eintrag verbunden, niemand kann es danach über /api/design/<CODE>/thumb austauschen); ohne beides null (die Seite zeigt dann
 * das formsam-Zeichen in der Farbe der Vase; freigeben lässt sich so ein Eintrag nicht). ?v= ändert sich mit jedem neuen eigenen Bild.
 */
export const galerieBild = (e) => (typeof e?.bild === 'string' && e.bild ? e.bild
  : e?.bildAt && e?.id ? `/api/galerie/${encodeURIComponent(e.id)}/bild?v=${(Date.parse(e.bildAt) || 0).toString(36)}` : null);
/** Eigenes Bild eines Eintrags: quadratisches JPEG zwischen BILD_MIN und BILD_MAX Pixeln Kantenlänge, höchstens BILD_BYTES groß */
export const BILD_MIN = 200, BILD_MAX = 1600, BILD_BYTES = 400 * 1024;

/**
 * Breite und Höhe eines Bildes aus seinem Kopf (JPEG: SOF-Segment, PNG: IHDR, WebP: VP8/VP8L/VP8X) → { w, h, typ } oder null —
 * ohne Fremdpakete, für die Prüfung eingereichter Bilder und og:image:width/height der Teilen-Seite
 */
export function bildMasse(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m === 0xd9 || m === 0xda) return null;   // Bildende/Bilddaten vor den Maßen
      const len = buf.readUInt16BE(i + 2);
      if (len < 2) return null;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const h = buf.readUInt16BE(i + 5), w = buf.readUInt16BE(i + 7);
        return w && h ? { w, h, typ: 'image/jpeg' } : null;
      }
      i += 2 + len;
    }
    return null;
  }
  if (buf.readUInt32BE(0) === 0x89504e47 && buf.toString('latin1', 12, 16) === 'IHDR') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), typ: 'image/png' };
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' && buf.length >= 30) {
    const art = buf.toString('latin1', 12, 16);
    if (art === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3), typ: 'image/webp' };
    if (art === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, typ: 'image/webp' };
    if (art === 'VP8L' && buf[20] === 0x2f) { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, typ: 'image/webp' }; }
  }
  return null;
}

/**
 * Eigenes Bild aus dem Browser (data:image/jpeg;base64,…) → { jpeg, masse } oder { error }. Fehlt es (undefined/null/''), → {} — der
 * Server nimmt dann das Vorschaubild des Design-Codes (falls vorhanden).
 */
export function galerieBildAus(raw) {
  if (raw === undefined || raw === null || raw === '') return {};
  const fehler = { error: 'Das Bild deines Entwurfs ließ sich nicht übernehmen – bitte lade die Seite neu und versuch es noch einmal.' };
  if (typeof raw !== 'string' || raw.length > Math.ceil(BILD_BYTES / 3) * 4 + 30) return fehler;
  const m = raw.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) return fehler;
  const jpeg = Buffer.from(m[1], 'base64');
  const masse = bildMasse(jpeg);
  if (!masse || masse.typ !== 'image/jpeg' || jpeg[2] !== 0xff || masse.w < BILD_MIN || masse.h < BILD_MIN || masse.w > BILD_MAX || masse.h > BILD_MAX
    || Math.abs(masse.w - masse.h) > masse.w * 0.05) return fehler;
  return { jpeg, masse };
}

/**
 * Einwilligung beim Einreichen (Häkchen im Dialog, public/index.html #ew-ein-ok): Fassung wird mit dem Eintrag gespeichert
 * (einverstandenFassung), damit sich später zeigen lässt, welchem Wortlaut zugestimmt wurde. Neue Fassung = neues Datum hier UND im Dialog.
 */
export const EINWILLIGUNG_FASSUNG = '2026-11-29';
export const EINWILLIGUNG_TEXT = 'Ich habe die Teilnahmebedingungen gelesen und bin einverstanden, dass formsam diesen Entwurf mit Titel, Anzeigenamen und allen Merkmalen – auch einer Gravur – öffentlich zeigt und auf Bestellung druckt. Es ist mein eigener Entwurf.';
/** KI-Inszenierung (Formenkarten und Kampagnenbilder unter /img/studio/) — wird wie auf der Startseite gekennzeichnet */
export const kiBild = (bild) => typeof bild === 'string' && bild.startsWith('/img/studio/');

/**
 * Öffentliche Felder eines freigegebenen Eintrags (Liste, Einzelabruf, Teilen-Seite): nie die Konto-ID, nie eine E-Mail-Adresse, kein
 * Status, kein Ablehnungsgrund. label = optionales Label des Inhabers (nur wenn gesetzt). von = Anzeigename bei Entwürfen aus einem Kundenkonto, null bei Entwürfen des Shops („formsam-Entwurf“).
 * Angemeldet zusätzlich geliked (dieses Konto hat ein Herz gegeben) und eigener (eigener Entwurf: kein Herz möglich).
 * ersteller = öffentliche Kennung der Ersteller-Seite (/von/<Kennung>, „Mehr von …“) bei Kundenentwürfen — nie die Konto-ID; ref = Empfehlungs-
 * code des Erstellers (nur Einzelabruf und nur, wenn sein persönlicher Empfehlungslink gilt; der Shop gibt ihn wie einen ?ref-Link weiter).
 */
export function galerieOeffentlich(e, { config = null, viewerId = null, geliked = false, ersteller = null, ref = null } = {}) {
  return {
    id: e.id, code: e.code, titel: e.titel, beschreibung: e.beschreibung || '',
    von: e.ownerUserId ? (e.alias || null) : null, kuratiert: !e.ownerUserId,
    ...(e.ownerUserId && ERSTELLER_RE.test(ersteller || '') ? { ersteller } : {}),
    ...(e.ownerUserId && REF_RE.test(ref || '') ? { ref } : {}),
    hervorgehoben: !!e.hervorgehoben, likes: Math.max(0, e.likes | 0), bestellt: Math.max(0, e.bestellt | 0),
    bild: galerieBild(e), ki: kiBild(e.bild), freigegebenAt: e.freigegebenAt || null, config,
    ...(typeof e.label === 'string' && e.label ? { label: e.label } : {}),
    ...(viewerId ? { geliked: !!geliked, eigener: !!e.ownerUserId && e.ownerUserId === viewerId } : {}),
  };
}

/**
 * Reihenfolge der öffentlichen Liste: hervorgehobene zuerst (untereinander nach der Reihenfolge-Zahl „sort“ des Admins), dann je nach
 * Sortierung „beliebt“ (Herzen, dann Bestellungen) bzw. „neu“ (Zeitpunkt der Freigabe); bei Gleichstand sort, Freigabe, Kennung.
 */
export function galerieSortieren(liste, sort = 'beliebt') {
  const t = (x) => Date.parse(x.freigegebenAt || x.createdAt || '') || 0;
  const s = (x) => (Number.isFinite(+x.sort) ? +x.sort : 0);
  return [...liste].sort((a, b) => (!!b.hervorgehoben - !!a.hervorgehoben)
    || (a.hervorgehoben && b.hervorgehoben ? s(a) - s(b) : 0)
    || (sort === 'neu' ? t(b) - t(a) : ((b.likes | 0) - (a.likes | 0)) || ((b.bestellt | 0) - (a.bestellt | 0)))
    || s(a) - s(b) || t(b) - t(a) || String(a.id).localeCompare(String(b.id)));
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Titel der Teilen-Vorschau: „<Titel> – Vase von <Anzeigename> | formsam“ (Entwürfe des Shops: „… – Vase von formsam | formsam“) */
export const teilenTitel = (e) => `${e.titel} – Vase von ${e.ownerUserId && e.alias ? e.alias : 'formsam'} | formsam`;
export function teilenBeschreibung(e) {
  const b = String(e.beschreibung || '').trim();
  return b ? `${b} – im formsam-Konfigurator gestaltet, einzeln für dich gedruckt.` : 'Im formsam-Konfigurator gestaltet und einzeln für dich in 3D gedruckt – so bestellen oder nach deinem Geschmack anpassen.';
}

/**
 * Teilen-Seite /e/<id>: kleine HTML-Seite nur für die Vorschau in Messengern und sozialen Netzwerken (Open Graph, Twitter Card) mit
 * sofortiger Weiterleitung in den Shop (/?entwurf=<id>) — kein Ersatz für den Shop, nicht zum Indexieren gedacht (noindex). Alle Texte
 * maskiert; base = öffentliche Shop-Adresse (https://…), bild = absolute Bildadresse, masse = { w, h, typ } des Bildes (og:image:width/height/
 * type: Facebook zeigt die Vorschau damit schon beim ersten Teilen, ohne das Bild erst zu laden) oder null. ref = Empfehlungscode, den die
 * Weiterleitung mitgibt (/?entwurf=<id>&ref=<CODE>: aus der aufgerufenen Adresse /e/<id>?ref=…, sonst der des Erstellers, falls sein
 * persönlicher Empfehlungslink gilt) — der Shop prüft und merkt ihn wie jeden ?ref-Link.
 */
const refTeil = (ref) => (REF_RE.test(ref || '') ? `&ref=${encodeURIComponent(ref)}` : '');
export function teilenSeite(e, { base, bild, bildLokal = bild, masse = null, ref = null }) {
  const ziel = `/?entwurf=${encodeURIComponent(e.id)}${refTeil(ref)}`;
  const url = `${base}/e/${encodeURIComponent(e.id)}`;
  return vorschauSeite({ titel: teilenTitel(e), beschreibung: teilenBeschreibung(e), url, bild, bildLokal, masse, ziel, bildAlt: `Vase „${e.titel}“`, ueberschrift: e.titel, linkText: 'Zum Entwurf im formsam-Shop' });
}

/**
 * Ersteller-Seite /von/<Kennung>: Vorschau für Messenger und soziale Netzwerke („Entwürfe von <Anzeigename> | formsam“, Bild des ersten
 * Entwurfs) mit sofortiger Weiterleitung in den Shop (/?von=<Kennung>, ggf. &ref=<CODE> wie bei der Teilen-Seite), wo der Bereich
 * „Entwürfe zum Nachbestellen“ nur die Entwürfe dieser Person zeigt. name = öffentlicher Anzeigename, anzahl = freigegebene Entwürfe.
 */
export const erstellerTitel = (name) => `Entwürfe von ${name} | formsam`;
export const erstellerBeschreibung = (name, anzahl) => `${anzahl === 1 ? 'Eine Vase' : `${anzahl} Vasen`} von ${name}, im formsam-Konfigurator gestaltet und einzeln für dich in 3D gedruckt – so bestellen oder nach deinem Geschmack anpassen.`;
export function erstellerSeite({ kennung, name, anzahl }, { base, bild, bildLokal = bild, masse = null, ref = null }) {
  const ziel = `/?von=${encodeURIComponent(kennung)}${refTeil(ref)}`;
  const url = `${base}/von/${encodeURIComponent(kennung)}`;
  return vorschauSeite({ titel: erstellerTitel(name), beschreibung: erstellerBeschreibung(name, anzahl), url, bild, bildLokal, masse, ziel, bildAlt: `Vasen von ${name}`, ueberschrift: `Entwürfe von ${name}`, linkText: 'Zu den Entwürfen im formsam-Shop' });
}

/** Gemeinsame kleine Vorschau-Seite (Teilen- und Ersteller-Seite): og-/Twitter-Tags, noindex, Canonical, sofortige Weiterleitung — alles maskiert */
function vorschauSeite({ titel, beschreibung, url, bild, bildLokal, masse, ziel, bildAlt, ueberschrift, linkText }) {
  const t = escHtml(titel), d = escHtml(beschreibung), u = escHtml(url), b = escHtml(bild), z = escHtml(ziel);
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t}</title>
<meta name="description" content="${d}">
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${u}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="formsam">
<meta property="og:locale" content="de_DE">
<meta property="og:url" content="${u}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${b}">
${masse?.w > 0 && masse?.h > 0 ? `<meta property="og:image:width" content="${masse.w | 0}">
<meta property="og:image:height" content="${masse.h | 0}">
${/^image\/(jpeg|png|webp)$/.test(masse.typ || '') ? `<meta property="og:image:type" content="${masse.typ}">\n` : ''}` : ''}<meta property="og:image:alt" content="${escHtml(bildAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${b}">
<style>body{margin:0;background:#f4efe7;color:#211d18;font:16px/1.6 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
main{max-width:520px;margin:48px auto;padding:28px;text-align:center}img{max-width:260px;width:100%;border-radius:16px}a{color:#9e4f2c}</style>
<script>location.replace(${JSON.stringify(ziel).replace(/</g, '\\u003c')});</script>
</head><body><main><img src="${escHtml(bildLokal)}" alt=""><h1 style="font-family:Georgia,serif;font-weight:500">${escHtml(ueberschrift)}</h1>
<p><a href="${z}">${escHtml(linkText)}</a></p></main></body></html>`;
}
