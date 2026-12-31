// formsam Studio — Admin-Oberfläche (klassisches Skript, wird von /admin geladen)
// Bereiche: Übersicht (+ Pflichtangaben, Widerrufe) · Bestellungen (+ Drawer) · Financial Deep Dive (Inhaber, js/admin/finanzen.js) · Druck · Kunden · Anfragen · Farben · Bilder · Preise · Aktionen · Firma · PayPal · E-Mail · Mein Zugang · Benutzer (Inhaber) · System
// Anmeldung: Passkey (WebAuthn) oder E-Mail + Passwort → der Server gibt eine Admin-Sitzung aus („s.<Token>“, 12 h, 2 h Leerlauf).
// Das Token liegt nur für diesen Tab im sessionStorage „ovju-admin-key“ (interne Kennung mit altem Präfix) und geht im Kopf x-admin-key
// mit. Steht dort noch ein Passwort (Tab von vor dem Update, älterer localStorage-Eintrag), gilt es weiter (Haupt-Inhaber) und wird nach
// dem Laden gegen eine Sitzung getauscht. Rollen: „inhaber“ alles, „admin“ ohne Benutzer, Zugangsdaten und Komplett-Export.
'use strict';

try {
  const alt = localStorage.getItem('ovju-admin-key');
  if (alt !== null) { if (!sessionStorage.getItem('ovju-admin-key')) sessionStorage.setItem('ovju-admin-key', alt); localStorage.removeItem('ovju-admin-key'); }
} catch { /* Speicher gesperrt */ }
const KEY = () => { try { return sessionStorage.getItem('ovju-admin-key') || ''; } catch { return ''; } };
const setKey = (k) => { try { if (k) sessionStorage.setItem('ovju-admin-key', k); else sessionStorage.removeItem('ovju-admin-key'); } catch { /* Speicher gesperrt */ } };
let ICH = null;           // angemeldeter Admin-Benutzer { id, name, email, rolle, hatPasswort, passkeys, sitzungen, … } (GET /api/admin/ich)
let ANMELDE_INFO = null;  // { passkey: { rpId } | null, adresse } — gehen Passkeys über diese Adresse?
const istInhaber = () => ICH?.rolle === 'inhaber';
let DATA = null;          // { settings, orders, statuses, statusLabels, carriers, normalHeight, info, aktionen, aktion, serverNow }
let USERS = [];           // Kundenkonten (ohne Hash/Salt)
let tiers = { egg: [], vase: [] };
let colors = [];
let coupons = [];         // [{ code, type, value, minOrder, active, mitAktion, guthaben? }] — mitAktion: mit laufender Aktion kombinierbar
let couponsLoeschen = []; // per 🗑 entfernte Guthaben-Codes — der Server löscht Guthaben nur, wenn sie hier ausdrücklich stehen
let aktionen = [];        // Vertrag „Aktionen“: [{ id, name, prozent, start, ende (ISO-UTC), produkte, muster [Muster-Keys, leer = alle Oberflächen], mengenrabatt, hinweis, aktiv }]
let dirty = false;        // ungespeicherte Einstellungen
let CUR = null;           // geöffnete Bestellnummer (Drawer)
let HIST_ALL = false;     // Verlauf im Drawer komplett ausgeklappt
let PANE = 'dash';
const F = { q: '', status: '', pay: '', period: '', email: '', rekla: false };   // Bestell-Filter (rekla = nur offene Reklamationen)
const LISTE_SCHRITT = 200;   // Bestellliste: so viele Zeilen je „Weitere … zeigen“ (hunderte Zeilen machen die Seite zäh)
let LISTE_MAX = LISTE_SCHRITT, LISTE_SIG = '';
let pqColor = '';         // Filter der Druckwarteschlange

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const money = (v) => (+v || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Farbwert für style-Attribute: nur #rgb/#rrggbb — config.colorHex kommt aus der Kasse (Kundschaft) und könnte sonst CSS wie
 *  url(…) einschleusen (esc() maskiert ; ( ) : nicht); alles andere → neutrales Grau */
const cssHex = (h) => (typeof h === 'string' && h.length <= 7 && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(h) ? h : '#cccccc');
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—');
const fmtDT = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const ageDays = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
const ageText = (iso, short = false) => { const d = ageDays(iso); return d <= 0 ? 'heute' : short ? `${d} T` : d === 1 ? '1 Tag' : `${d} Tagen`; };   // „offen seit …“ / Kurzform
const fmtDur = (min) => (min >= 60 ? `${(Math.round(min / 60 * 10) / 10).toLocaleString('de-DE')} h` : `${Math.round(min)} min`);
const STATUS_FLOW = ['neu', 'bezahlt', 'im-druck', 'gedruckt', 'versendet', 'abgeschlossen'];
const CARRIERS = { dhl: 'DHL', hermes: 'Hermes', dpd: 'DPD', gls: 'GLS', post: 'Deutsche Post', sonstige: 'Sonstige' };
const PATTERNS = { glatt: 'Glatt', rippen: 'Rippen', wellen: 'Wellen', lamellen: 'Lamellen', zickzack: 'Zickzack', querwellen: 'Querwellen', gehaemmert: 'Gehämmert', skelett: 'Voronoi', koralle: 'Fjordwelle' };
const MUSTER_KEYS = Object.keys(PATTERNS);   // Aufpreis-Felder #s-muster-<key> (Vertrag „Aufpreise“)
/** Betrag in € ≥ 0 auf 2 Nachkommastellen — leer/Unsinn/negativ wird 0 (gleiche Regel wie euro() im Server) */
const euro = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
/** Feldwert für Aufpreis-Eingaben: 0 bleibt leer (Platzhalter „0“), sonst der Betrag */
const euroField = (v) => (euro(v) > 0 ? euro(v) : '');
/** Kleines Badge „+3 €“ für Aufpreise > 0, sonst leer */
const plusBadge = (v) => (euro(v) > 0 ? `<span class="badge plus" title="Aufpreis je Stück">+${euro(v).toLocaleString('de-DE', { maximumFractionDigits: 2 })} €</span>` : '');
const PRESETS = { flasche: 'Flasche', kugel: 'Kugel', tropfen: 'Tropfen', zylinder: 'Zylinder', kurve: 'Kurve', kelch: 'Kelch', schale: 'Schale', tulpe: 'Tulpe', eigene: 'Eigene Form' };
const FONTS = { helvetiker: 'Modern', optimer: 'Soft', gentilis: 'Fein', droid_sans: 'Kräftig', droid_serif: 'Klassisch', marcellus: 'Edel', greatvibes: 'Kalligrafie' };
const TEXT_STYLES = { gestanzt: 'Gestanzt', gepraegt: 'Geprägt', gehaemmert: 'Gehämmert', kissen: 'Kissen', farbe: 'Farbschrift' };
const FINISHES = { matt: 'Matt', glanz: 'Glänzend', metall: 'Metallic/Silk' };
const RIM_LABELS = { glatt: 'Glatter Rand', muster: 'Musterkante', wulst: 'Wulstrand' };   // Oberer Rand (config.rim) — „glatt“ ist Standard und wird nicht genannt
// Reklamation (order.reklamation): Labels kommen mit /api/admin/data (reklaStatus/reklaArt), Fallback = lib/mail-templates.js
const REKLA_STATUS = { offen: 'Reklamation offen', ruecksendung: 'Rücksendung erwartet', eingegangen: 'Ware eingegangen', erledigt: 'Erledigt', abgelehnt: 'Abgelehnt' };
const REKLA_ART = { nachdruck: 'Nachdruck', gutschein: 'Gutschrift als Gutschein-Code', ueberweisung: 'Erstattung per Überweisung', paypal: 'Erstattung per PayPal' };
const REKLA_OPEN = ['offen', 'ruecksendung', 'eingegangen'];   // noch in Bearbeitung
const RK_PHASE_LABEL = { angelegt: 'Bestätigung', eingegangen: 'Ware eingegangen', erledigt: 'Erledigt', abgelehnt: 'Abgelehnt' };   // Mail-Phasen (kind 'reklamation')
const rkStLabel = (s) => DATA?.reklaStatus?.[s] || REKLA_STATUS[s] || s;
const rkArtLabel = (a) => DATA?.reklaArt?.[a] || REKLA_ART[a] || a;
const reklaOpen = (o) => REKLA_OPEN.includes(o.reklamation?.status);
/** Erstatteter Betrag (erledigte Gutschrift/Erstattung, kein Nachdruck) — gleiche Regel wie refundAmount() im Server */
const refundAmount = (o) => (o.reklamation?.status === 'erledigt' && o.reklamation.art !== 'nachdruck' ? euro(o.reklamation.betrag) : 0);
const r2c = (v) => Math.round((Number(v) || 0) * 100) / 100;
/** Guthaben-Anteil einer Bestellung (Gutschrift-Code als Zahlungsmittel) — neue Bestellungen: coupon.guthaben, ältere über die Gutschein-Liste */
function guthabenOff(o) {
  const c = o?.coupon;
  if (!c || !(Number(c.off) > 0)) return 0;
  const k = String(c.code || '').trim().toUpperCase();
  const gc = (DATA?.settings?.coupons || []).find((x) => String(x?.code || '').trim().toUpperCase() === k);
  return c.guthaben === true || (gc?.guthaben && gc.type === 'fixed') ? euro(c.off) : 0;
}
/** Rechnungsbetrag (Gesamtbetrag der Rechnung): zu zahlen + Guthaben-Anteil — Guthaben ist eine Zahlung, kein Rabatt */
const rechnungsbetrag = (o) => r2c(euro(o.total) + guthabenOff(o));
/**
 * Rechnung ausgestellt und bezahlt (Vorkasse nach Zahlungseingang, PayPal, 0-€-Bestellung), nicht storniert — zählt zum Umsatz. Eine
 * Bestellung „nicht in der Auswertung“ (order.finanzenAus, z. B. Testbestellung; Schalter des Inhabers im Drawer) zählt wie im
 * 📈 Financial Deep Dive nicht — Übersicht, Kopfzeile und Kunden-Umsatz zeigen so dieselben Bestellungen (dort aber brutto)
 */
const umsatzBezahlt = (o) => !!o.invoiceNo && o.paymentStatus === 'bezahlt' && st(o) !== 'storniert' && o.finanzenAus !== true;
/**
 * Umsatz einer Bestellung für Kennzahlen: nur bezahlte Rechnungen (umsatzBezahlt — nie abgeschlossene Kassen und offene
 * Vorkasse-Rechnungen zählen nicht), sonst Rechnungsbetrag minus erledigte Gutschrift/Erstattung — ein eingelöstes Guthaben
 * mindert den Umsatz nur einmal (beim Ausstellen der Gutschrift), nicht noch einmal bei der Bestellung, in der es eingelöst wird
 */
const umsatz = (o) => (umsatzBezahlt(o) ? Math.max(0, r2c(rechnungsbetrag(o) - refundAmount(o))) : 0);
/** Datum, an dem der Umsatz entsteht: Rechnungsdatum (Abschluss der Kasse), ältere Bestellungen: Bestelldatum */
const umsatzDatum = (o) => o.completedAt || o.invoiceAt || o.createdAt;
/**
 * Höchstbetrag einer Gutschrift/Erstattung wie reklaMax() im Server: bezahlter Betrag (bezahlt: Rechnungsbetrag samt Guthaben,
 * sonst nur der Guthaben-Anteil) minus frühere Gutschriften; per PayPal höchstens der per PayPal gezahlte Betrag; ohne Rechnung
 * oder nach Storno 0
 */
function reklaMax(o, art) {
  if (!o.invoiceNo || st(o) === 'storniert' || o.storno?.nr) return 0;
  const bezahlt = o.paymentStatus === 'bezahlt';
  let max = bezahlt ? rechnungsbetrag(o) : guthabenOff(o);
  if (art === 'paypal') max = Math.min(max, bezahlt ? euro(o.total) : 0);
  const r = o.reklamation;
  const frueher = r?.status === 'erledigt' && r.art !== 'nachdruck' && r.gutschriftNo ? euro(r.betrag) : 0;
  return Math.max(0, r2c(max - frueher));
}
/** Storno nicht mehr umkehrbar (wie stornoAufhebenSperre() im Server) → Erklärung, sonst '' */
function stornoEndgueltig(o) {
  if (o.storno?.nr) return `Stornorechnung ${o.storno.nr} ausgestellt – die Rechnung ${o.invoiceNo || ''} ist aufgehoben, das Storno lässt sich nicht zurücknehmen. Für einen neuen Auftrag bitte eine neue Bestellung anlegen.`;
  const r = o.reklamation, gs = r?.status === 'erledigt' && r.art !== 'nachdruck' && r.gutschriftNo ? euro(r.betrag) : 0;
  if (o.invoiceNo && gs > 0 && r2c(rechnungsbetrag(o) - gs) <= 0) return `Die Rechnung ${o.invoiceNo} ist mit Gutschrift ${r.gutschriftNo} vollständig gutgeschrieben – das Storno lässt sich nicht zurücknehmen. Für einen neuen Auftrag bitte eine neue Bestellung anlegen.`;
  const g = guthabenOff(o), rest = DATA?.couponRest?.[String(o.coupon?.code || '').trim().toUpperCase()];
  if (g > 0 && rest != null && rest + 0.005 < g) return `Das Guthaben „${o.coupon.code}“ ist inzwischen anderweitig eingelöst – das Storno lässt sich nicht zurücknehmen.`;
  // Gutschein mit Höchstzahl (wie server.js stornoAufhebenSperre, hier nur die festen Einlösungen aus den geladenen Bestellungen)
  const code = String(o.coupon?.code || '').trim().toUpperCase();
  const gc = code && (DATA?.settings?.coupons || []).find((c) => c && !c.guthaben && String(c.code || '').trim().toUpperCase() === code);
  if (gc && Number(gc.maxEinloesungen) > 0) {
    const fest = (DATA.orders || []).filter((x) => x.orderId !== o.orderId && x.status !== 'storniert' && String(x.coupon?.code || '').trim().toUpperCase() === code
      && (x.invoiceNo || x.completedAt || (x.paymentStatus === 'bezahlt' && Number(x.total) > 0))).length;
    if (fest >= Number(gc.maxEinloesungen)) return `Der Gutschein „${o.coupon.code}“ ist inzwischen anderweitig eingelöst (höchstens ${Number(gc.maxEinloesungen)}-mal) – das Storno lässt sich nicht zurücknehmen.`;
  }
  return '';
}
/** Mail-Phase zur aktuellen Reklamation: offen/ruecksendung → angelegt, sonst = Status */
const reklaPhase = (r) => ({ offen: 'angelegt', ruecksendung: 'angelegt', eingegangen: 'eingegangen', erledigt: 'erledigt', abgelehnt: 'abgelehnt' }[r?.status] || 'angelegt');
/** IBAN bis auf die letzten 4 Zeichen maskiert, in Vierergruppen */
const maskIban = (s) => { const c = String(s || '').replace(/\s+/g, ''); return c ? ('•'.repeat(Math.max(0, c.length - 4)) + c.slice(-4)).replace(/(.{4})/g, '$1 ').trim() : ''; };
let RK_NEW = false;       // Drawer: Formular „neue Reklamation“ trotz vorhandener (abgelehnter/erledigter Nachdruck-)Reklamation zeigen
const stLabel = (s) => DATA?.statusLabels?.[s] || s;
// Status, für die es eine Kunden-Mail-Vorlage gibt („neu“ bekommt die Bestellbestätigung); Wahrheit auf dem Server, Fallback = lib/mail-templates.js
const MAIL_STATUSES = ['bezahlt', 'im-druck', 'gedruckt', 'versendet', 'storniert', 'abgeschlossen'];
const canStatusMail = (s) => (DATA?.mailStatuses || MAIL_STATUSES).includes(s);

// ---------------------------------------------------------------------------
// API, Login, Toasts
// ---------------------------------------------------------------------------
/** Druckzettel per Header-Authentifizierung laden und als Blob-Seite öffnen — der Admin-Key landet so nicht in URL, Verlauf oder Proxy-Logs. */
async function openDruckzettel(orderId) {
  const win = window.open('', '_blank');   // synchron öffnen, sonst blockt der Popup-Blocker
  try {
    const r = await fetch(`/admin/druckzettel/${encodeURIComponent(orderId)}`, { headers: { 'x-admin-key': KEY() } });
    if (!r.ok) throw new Error(r.status === 401 ? 'Nicht angemeldet' : istWartung(r) ? wartungFehler(false) : 'Druckzettel nicht verfügbar (' + r.status + ')');
    const html = await r.text();
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  } catch (e) {
    if (win) win.close();
    toast('❌ ' + (e instanceof TypeError ? 'Keine Verbindung zum Server – bitte noch einmal versuchen.' : e.message), 'err');
  }
}

const KEINE_VERBINDUNG = 'Keine Verbindung zum Server';
/** Meldung für eine Antwort ohne JSON (z. B. nginx-Fehlerseite) — schreibt = die Anfrage sollte etwas ändern */
const serverFehler = (status, schreibt) => `${status >= 502 && status <= 504 ? 'Server gerade nicht erreichbar' : 'Serverantwort ungültig'} (${status})${schreibt ? ' – nichts gespeichert' : ''}`;
/**
 * 503 vom Wartungstor (Kopfzeile X-Formsam-Wartung, code 'wartung'): Die Wartung wurde eingeschaltet, während diese Seite offen war, und
 * dieser Browser hat noch kein Freigabe-Cookie (das bekommt nur der Browser, der sie einschaltet). Statt des Kundentexts sagen, was zu tun ist.
 */
const istWartung = (r, j) => r.status === 503 && (r.headers.get('x-formsam-wartung') === '1' || j?.code === 'wartung');
const wartungFehler = (schreibt) => `Wartungsmodus ist an – dieser Browser ist dafür noch nicht freigeschaltet${schreibt ? ', nichts gespeichert' : ''}. Bitte die Seite neu laden und das Zugangskennwort eingeben${schreibt ? ' (Eingaben vorher kopieren)' : ''}.`;
async function api(path, opts = {}) {
  const schreibt = /^(POST|PUT|DELETE|PATCH)$/i.test(opts.method || 'GET');
  let r;
  try {
    r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', 'x-admin-key': KEY(), ...(opts.headers || {}) } });
  } catch {
    // Netz weg / Server aus: lesbare Meldung statt „Failed to fetch“ — die Aufrufer zeigen r.error als roten Toast
    return { ok: false, offline: true, error: `${KEINE_VERBINDUNG}${schreibt ? ' – nichts gespeichert' : ''}. Bitte Netz prüfen und noch einmal versuchen.` };
  }
  // Abgewiesenes Passwort nicht behalten — sonst ginge es bei jedem Neuladen wieder raus und zählte jedes Mal als Fehlversuch
  if (r.status === 401) { setKey(''); showLogin('auth'); throw new Error('auth'); }
  if (r.status === 429 && /^\/api\/admin\//.test(path)) { setKey(''); showLogin('gebremst'); throw new Error('gebremst'); }   // zu viele falsche Passwörter
  // JSON-Antworten unverändert durchreichen (auch 404 „Bestellung unbekannt“); nur ein 404 ohne JSON heißt „Endpoint fehlt noch“
  const j = await r.json().catch(() => null);
  if (istWartung(r, j)) return { ok: false, code: 'wartung', error: wartungFehler(schreibt) };
  if (j && typeof j === 'object') return j;
  if (r.status === 404) return { ok: false, notReady: true, error: 'Noch nicht eingerichtet' };
  return { ok: false, error: serverFehler(r.status, schreibt) };
}
// Abgewiesenes Passwort bzw. Bremse: api() zeigt schon die Anmeldung — der Abbruch der laufenden Aktion ist kein Fehler
window.addEventListener('unhandledrejection', (e) => { if (e.reason?.message === 'auth' || e.reason?.message === 'gebremst') e.preventDefault(); });
const LOGIN_TEXT = 'Bitte anmelden.';
let NACH_LOGIN = null;    // { orderId, eingaben } — bei einer Abmeldung mitten in der Arbeit offener Drawer samt getippter Eingaben
let ABGEMELDET = false;   // selbst abgemeldet (kein Hinweis „Passwort geändert“)
/**
 * Anmeldung zeigen. Mitten in der Arbeit (401 nach Passwortwechsel auf einem anderen Gerät, 429): Drawer und Dialoge schließen
 * (die Anmeldung läge sonst darunter, auf dem Handy ganz verdeckt), getippte Eingaben im Drawer merken und nach der Anmeldung
 * wiederherstellen; ungespeicherte Einstellungen bleiben ohnehin im Formular. grund: 'auth' | 'gebremst' | 'abgemeldet' | Text
 */
function showLogin(grund = '') {
  const mitten = !!DATA && !$('#app').hidden;
  if (mitten && grund !== 'abgemeldet') {
    if (CUR) NACH_LOGIN = { orderId: CUR, eingaben: drawerEingaben() };
    for (const d of $$('dialog[open]')) d.close();
  }
  if (CUR) closeOrder();
  const hint = $('#login-hint');
  if (hint) {
    hint.textContent = grund === 'gebremst' ? 'Zu viele falsche Versuche – bitte in 15 Minuten noch einmal.'
      : grund === 'ueberlast' ? 'Gerade ist sehr viel los – bitte gleich noch einmal versuchen.'   // 503 beim Start (load)
      : grund === 'abgemeldet' ? 'Abgemeldet.'
        : grund === 'auth' && DATA && !ABGEMELDET ? 'Abgemeldet – die Sitzung ist abgelaufen oder beendet (z. B. Passwort geändert). Bitte neu anmelden; deine Eingaben bleiben erhalten.'
          : grund && grund !== 'auth' ? grund : LOGIN_TEXT;
    // Hervorgehoben nur, was die Anmeldung erklärt (Bremse, Abmeldung mitten in der Arbeit, keine Verbindung) — der normale Text bleibt grau
    hint.classList.toggle('warn', hint.textContent !== LOGIN_TEXT && grund !== 'abgemeldet');
  }
  $('#pw').value = '';   // nach dem Abmelden steht das Passwort nicht mehr im Feld
  $('#login').hidden = false; $('#app').hidden = true;
  $('#login-card').hidden = false; $('#einrichtung').hidden = true;
  anmeldeInfoLaden();
}
/** Anfragen ohne Anmeldung (Anmeldung, Passkey, Einladung): JSON rein, JSON raus — ohne x-admin-key, ohne Abmelde-Automatik */
async function oeffentlich(path, body) {
  let r;
  try {
    r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch { return { ok: false, status: 0, error: `${KEINE_VERBINDUNG}. Bitte Netz prüfen und noch einmal versuchen.` }; }
  const j = await r.json().catch(() => null);
  if (istWartung(r, j)) return { ok: false, status: r.status, error: wartungFehler(false) };
  return j && typeof j === 'object' ? { ...j, status: r.status } : { ok: false, status: r.status, error: serverFehler(r.status, false) };
}
/** Passkey-Knopf nur, wenn der Browser es kann (sicherer Kontext) und die Seite unter der Passkey-Adresse läuft — sonst ein Hinweis */
let ANMELDE_INFO_LAEUFT = null;
async function anmeldeInfoLaden() {
  if (!ANMELDE_INFO) {
    ANMELDE_INFO_LAEUFT ||= oeffentlich('/api/admin/anmeldung-info').finally(() => { ANMELDE_INFO_LAEUFT = null; });
    const r = await ANMELDE_INFO_LAEUFT;
    if (r.ok) ANMELDE_INFO = r;
  }
  const geht = passkeyGeht(ANMELDE_INFO);
  $('#pk-login').hidden = !geht; $('#login-oder').hidden = !geht;
  const hint = $('#pk-hint');
  hint.hidden = geht || !ANMELDE_INFO;
  hint.textContent = geht ? '' : passkeyHinweis(ANMELDE_INFO, 'anmelden');
}
/** Sitzung übernehmen und die Oberfläche aufbauen (bzw. nach einer Abmeldung mitten in der Arbeit nur nachladen) */
async function sitzungStarten(sitzung) {
  setKey(sitzung);
  $('#pw').value = '';
  if (DATA) await nachLoginWeiter(); else await load();
}
async function login() {
  const err = $('#login-err');
  err.textContent = '';
  const pw = $('#pw').value;
  if (!pw) { err.textContent = 'Bitte das Passwort eingeben.'; return $('#pw').focus(); }
  $('#login-btn').disabled = true;
  try {
    const r = await oeffentlich('/api/admin/anmelden', { email: $('#login-email').value.trim(), passwort: pw });
    if (!r.ok) {
      err.textContent = r.status === 429 ? 'Zu viele falsche Versuche – bitte in 15 Minuten noch einmal.' : (r.error || 'Anmeldung fehlgeschlagen');
      return;
    }
    await sitzungStarten(r.sitzung);
  } catch (e) {
    setKey('');
    err.textContent = e?.message === 'ueberlast' ? 'Gerade ist sehr viel los – bitte gleich noch einmal versuchen.' : (e?.message === 'auth' ? 'Anmeldung fehlgeschlagen' : (e?.message || 'Anmeldung fehlgeschlagen'));
  } finally { $('#login-btn').disabled = false; }
}
async function passkeyLogin() {
  const err = $('#login-err');
  err.textContent = '';
  $('#pk-login').disabled = true;
  try {
    const s = await oeffentlich('/api/admin/passkey/start', {});
    if (!s.ok) { err.textContent = s.error || 'Passkey-Anmeldung nicht möglich'; return; }
    let cred;
    try { cred = await navigator.credentials.get({ publicKey: holOptionen(s.optionen) }); } catch (e) { err.textContent = passkeyAbbruch(e); return; }
    const r = await oeffentlich('/api/admin/passkey/anmelden', { challengeId: s.challengeId, antwort: credZuJson(cred) });
    if (!r.ok) { err.textContent = r.status === 429 ? 'Zu viele Fehlversuche – bitte in 15 Minuten noch einmal.' : (r.error || 'Passkey nicht erkannt'); return; }
    await sitzungStarten(r.sitzung);
  } catch (e) {
    setKey('');
    err.textContent = e?.message || 'Anmeldung fehlgeschlagen';
  } finally { $('#pk-login').disabled = false; }
}
async function nachLoginWeiter() {
  await aktualisieren();   // prüft die Anmeldung (401 → 'auth') und holt den neuesten Stand
  // angemeldet ist vielleicht ein anderer Benutzer (andere Rolle) → Zugang, Rolle und Bereiche neu
  const ich = await api('/api/admin/ich');
  if (ich.ok) { ICH = ich.ich; ANMELDE_INFO = { passkey: ich.passkey, adresse: ich.adresse }; }
  rolleAnwenden(); renderZugang(); renderNav();
  show(navListe().some(([id]) => id === PANE) ? PANE : 'dash');
  $('#pw').value = '';     // angenommen (liegt jetzt nur im sessionStorage) — nicht im Feld stehen lassen
  $('#login').hidden = true; $('#app').hidden = false;
  ABGEMELDET = false;
  const n = NACH_LOGIN;
  NACH_LOGIN = null;
  if (n && DATA.orders.some((o) => o.orderId === n.orderId)) { openOrder(n.orderId); drawerEingabenSetzen(n.eingaben); }
}
// Abmelden beendet die Sitzung auf dem Server und leert auch das Passwortfeld (showLogin)
function logout() {
  if (KEY().startsWith('s.')) api('/api/admin/abmelden', { method: 'POST', body: '{}' }).catch(() => {});
  setKey(''); NACH_LOGIN = null; ABGEMELDET = true; ICH = null; showLogin('abgemeldet');
}

// ---------------------------------------------------------------------------
// Passkeys im Browser (WebAuthn): Optionen vom Server kommen mit base64url-Zeichenketten, der Browser braucht ArrayBuffer — und zurück
// ---------------------------------------------------------------------------
const b64uZuBuf = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(s).length / 4) * 4, '=')); return Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer; };
const bufZuB64u = (buf) => { let t = ''; for (const x of new Uint8Array(buf)) t += String.fromCharCode(x); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const erstellOptionen = (o) => ({ ...o, challenge: b64uZuBuf(o.challenge), user: { ...o.user, id: b64uZuBuf(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64uZuBuf(c.id) })) });
const holOptionen = (o) => ({ ...o, challenge: b64uZuBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: b64uZuBuf(c.id) })) });
function credZuJson(c) {
  const r = c.response;
  const out = { id: c.id, rawId: bufZuB64u(c.rawId), type: c.type, response: { clientDataJSON: bufZuB64u(r.clientDataJSON) } };
  if (r.attestationObject) { out.response.attestationObject = bufZuB64u(r.attestationObject); out.response.transports = r.getTransports?.() || []; }
  if (r.authenticatorData) {
    out.response.authenticatorData = bufZuB64u(r.authenticatorData);
    out.response.signature = bufZuB64u(r.signature);
    out.response.userHandle = r.userHandle ? bufZuB64u(r.userHandle) : null;
  }
  return out;
}
/** Passkeys gehen hier: Browser kann WebAuthn, sicherer Kontext (https oder localhost), Seite läuft unter der Passkey-Adresse */
function passkeyGeht(info) {
  const rp = info?.passkey?.rpId;
  return !!(window.PublicKeyCredential && window.isSecureContext && rp && (location.hostname === rp || location.hostname.endsWith(`.${rp}`)));
}
/** Hinweis, wenn Passkeys hier nicht gehen — je Ort: 'anmelden' (Anmeldeseite), 'einrichtung' (Einladung), 'zugang' (Mein Zugang), '' (allgemein) */
function passkeyHinweis(info, wo = '') {
  const adresse = info?.adresse || 'https://www.formsam.com';
  const grund = window.PublicKeyCredential ? `Passkeys gehen nur über ${adresse}` : 'Dieser Browser kann keine Passkeys';
  if (wo === 'anmelden') return `${grund} – hier bitte mit Passwort anmelden.`;
  if (wo === 'einrichtung') return window.PublicKeyCredential ? `${grund} – einen Passkey legst du dort später unter „Mein Zugang“ an.` : `${grund} – einen Passkey legst du später in einem aktuellen Browser unter „Mein Zugang“ an.`;
  if (wo === 'zugang') return window.PublicKeyCredential ? `Passkeys anlegen und damit anmelden geht nur über ${adresse}.` : `${grund} – anlegen und damit anmelden geht in einem aktuellen Browser über ${adresse}.`;
  return `${grund}.`;
}
/** Meldung, wenn navigator.credentials abbricht (Nutzer bricht ab, kein passender Passkey, schon vorhanden …) */
function passkeyAbbruch(e) {
  if (e?.name === 'InvalidStateError') return 'Dieser Passkey ist für dein Konto schon auf dem Gerät hinterlegt.';
  if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return 'Abgebrochen – oder kein passender Passkey gefunden. Bitte noch einmal versuchen.';
  if (e?.name === 'SecurityError') return passkeyHinweis(ANMELDE_INFO);   // allgemein (Anmeldung, Mein Zugang, Einrichtung)
  return `Passkey nicht möglich (${e?.name || e?.message || 'Fehler'}).`;
}
/** Vorschlag für den Namen eines neuen Passkeys (Gerät) */
function passkeyNameVorschlag(vorhanden = []) {
  const ua = navigator.userAgent;
  const basis = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Passkey';
  const namen = new Set(vorhanden.map((p) => p.name));
  let name = basis, i = 2;
  while (namen.has(name)) name = `${basis} ${i++}`;
  return name;
}
function toast(msg, type = '', ms = 3200) {
  const box = $('#toasts');
  // Gleicher Text ersetzt den alten Toast; höchstens drei gleichzeitig (der älteste weicht)
  [...box.children].filter((t) => t.textContent === msg).forEach((t) => t.remove());
  while (box.children.length >= 3) box.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 320); }, ms);
}
const notReady = () => toast('E-Mail-Versand ist noch nicht eingerichtet (Bereich E-Mail).', 'info');

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
const NAV = [
  ['dash', '📊', 'Übersicht'], ['orders', '📦', 'Bestellungen'],
  ['finanzen', '📈', 'Financial Deep Dive', 'inhaber'],   // P&L je Position und Zeitraum (js/admin/finanzen.js) — nur Inhaber, der Server prüft selbst
  ['print', '🖨️', 'Druck'], ['customers', '👥', 'Kunden'], ['anfragen', '💬', 'Anfragen'],
  ['galerie', '🌟', 'Galerie-Entwürfe'],   // Entwürfe-Galerie (Abschnitt „Galerie-Entwürfe“ unten)
  ['colors', '🎨', 'Farben'], ['images', '🖼️', 'Bilder'], ['pricing', '💰', 'Preise & Gutscheine'], ['aktionen', '🔥', 'Aktionen'], ['company', '🏢', 'Firma'],
  ['paypal', '💙', 'PayPal'], ['mail', '✉️', 'E-Mail'], ['zugang', '🔑', 'Mein Zugang'], ['benutzer', '👤', 'Benutzer', 'inhaber'], ['system', '⚙️', 'System'],
];
/** Bereiche für die Rolle des angemeldeten Benutzers (4. Feld = nur für diese Rolle; der Server prüft ohnehin selbst) */
const navListe = () => NAV.filter(([, , , rolle]) => !rolle || ICH?.rolle === rolle);
const SETTINGS_PANES = ['colors', 'pricing', 'aktionen', 'company', 'paypal', 'mail', 'system'];
function renderNav() {
  $('#nav').innerHTML = navListe().map(([id, ic, l]) => `<button data-pane="${id}" onclick="show('${id}')"><span class="ic">${ic}</span>${l}<span class="cnt" id="nav-cnt-${id}"></span></button>`).join('');
  $('#tabbar').innerHTML = navListe().map(([id, ic, l]) => `<button data-pane="${id}" onclick="show('${id}')">${ic} ${l}</button>`).join('');
}
function show(pane) {
  if (!navListe().some(([id]) => id === pane)) pane = 'dash';
  PANE = pane;
  for (const [id] of NAV) $(`#pane-${id}`).hidden = id !== pane;
  $$('[data-pane]').forEach((b) => b.classList.toggle('on', b.dataset.pane === pane));
  $('#save-bar').hidden = !SETTINGS_PANES.includes(pane);
  if (pane === 'dash') loadWiderrufe();   // Widerrufe frisch vom Server (kommen jederzeit über die Shop-Seite herein)
  if (pane === 'company') renderPflicht();
  if (pane === 'print') renderPrint();
  if (pane === 'customers') renderCustomers();
  if (pane === 'anfragen') loadAnfragen();   // Anfragen frisch vom Server (kommen jederzeit über den Shop herein)
  if (pane === 'galerie') loadGalerieAdmin();   // Galerie-Entwürfe frisch vom Server (Einreichungen kommen jederzeit)
  if (pane === 'finanzen' && typeof finLaden === 'function') finLaden();   // Auswertung frisch vom Server (js/admin/finanzen.js)
  if (pane === 'colors') renderColors();
  if (pane === 'pricing') lampenVorschauLaden();   // Ideen und Kostensätze für die Karte „Lampenschirme – Verkaufspreise“
  if (pane === 'aktionen') aktionen.forEach((_, i) => akRefresh(i));   // Status-Chips/Countdown sofort frisch (Ticker läuft sonst nur sekündlich)
  if (pane === 'mail') loadMailLog();
  if (pane === 'zugang') ichLaden();
  if (pane === 'benutzer') loadBenutzer();
  if (pane === 'dash' || pane === 'mail') loadMailProbleme();   // nicht zugestellte Mails: Hinweis in der Übersicht + Zähler
  if (location.hash.replace('#', '').split('/')[0] !== pane) history.replaceState(null, '', `#${pane}`);
  const tab = $(`#tabbar [data-pane="${pane}"]`);
  if (tab) tab.scrollIntoView({ block: 'nearest', inline: 'center' });
  window.scrollTo({ top: 0 });
}
function updateCounters() {
  const open = DATA.orders.filter((o) => ['neu', 'bezahlt', 'im-druck', 'gedruckt'].includes(st(o))).length;
  const q = queueItems().reduce((s, it) => s + it.l.qty, 0);
  $('#cnt-open').textContent = open;
  $('#cnt-queue').textContent = q;
  $('#nav-cnt-orders').textContent = open || '';
  $('#nav-cnt-print').textContent = q || '';
  const rev = DATA.orders.reduce((s, o) => s + umsatz(o), 0);   // Rechnungen abzüglich Gutschriften/Erstattungen (umsatz())
  const rk = DATA.orders.filter(reklaOpen).length;
  const wr = wrOffenCount();   // offene Widerrufe: Zähler an „Übersicht“ (dort steht die Karte)
  $('#nav-cnt-dash').textContent = wr || '';
  $('#nav-cnt-anfragen').textContent = afOffenCount() || '';
  $('#subline').textContent = `${DATA.orders.length} Bestellungen · ${open} offen${rk ? ` · ${rk} Reklamation${rk === 1 ? '' : 'en'}` : ''}${wr ? ` · ${wr} Widerruf${wr === 1 ? '' : 'e'} offen` : ''} · ${money(rev)} Umsatz gesamt`;
}

// ---------------------------------------------------------------------------
// Bestell-Helfer
// ---------------------------------------------------------------------------
const st = (o) => o.status || 'neu';
/** Bestellnummer ohne Präfix für knappe Listen: „FS-260927-A1B2C3“ → „260927-A1B2C3“ (alte Bestellungen „OV-…“ ebenso) */
const shortId = (id) => String(id || '').replace(/^(OV|FS)-/, '');
const custName = (o) => o.customer?.name || o.name || '';
const custEmail = (o) => (o.customer?.email || o.email || '').trim().toLowerCase();
const isPaid = (o) => st(o) === 'bezahlt' || (st(o) === 'neu' && o.paymentStatus === 'bezahlt');
// Nie abgeschlossene Kassen (kasseAbgebrochen, z. B. per PayPal bezahlt, Upload abgebrochen) gehören nicht in die Druckwarteschlange
const inQueue = (o) => ['bezahlt', 'im-druck'].includes(st(o)) || (st(o) === 'neu' && o.paymentStatus === 'bezahlt' && !kasseAbgebrochen(o));
const pieces = (o) => (o.lines || []).reduce((s, l) => s + (l.qty || 0), 0);
function progress(o) {
  const ls = o.lines || [];
  return { done: ls.filter((l) => l.print?.status === 'fertig').length, printing: ls.filter((l) => l.print?.status === 'druckt').length, total: ls.length };
}
function colorOf(id, name) {
  const cols = DATA.settings.colors || [];
  const plain = String(name || '').replace(/\s*\(.*\)$/, '').trim();   // „Gold (Metallic)“ → „Gold“
  return (id && cols.find((c) => c.id === id)) || (plain && cols.find((c) => c.name === plain)) || null;
}
const lineColor = (l) => { const id = l.product === 'lampe' ? l.config?.farbe : l.config?.color, c = colorOf(id, l.colorName) || { id: id || l.colorName || '?', name: l.colorName || '?', hex: l.config?.colorHex }; return { ...c, hex: cssHex(c.hex) }; };
const textColorOf = (l) => { if (l.config?.textStyle !== 'farbe') return null; const c = colorOf(l.config.textColor, l.textColorName) || { name: l.textColorName || l.config.textColor || '?', hex: '#222222' }; return { ...c, hex: cssHex(c.hex) }; };
const prodLabel = (l) => ({ vase: 'Vase', lampe: 'Lampenschirm' }[l.product] || 'Eierbecher');   // Bestellhistorie: alte Eierbecher-Bestellungen heißen weiterhin so
// Produktschalter (settings.produkte, Vertrag „Nur Vasen“): Vasen sind immer an, Eierbecher und Lampenschirme nach ihrem Schalter unter
// System (Lampenschirme: fehlt → an).
// Eierbecher sind vorerst deaktiviert — Produktcode, Bestellungen und Designs bleiben erhalten, damit das Produkt später
// wieder aktiviert werden kann. Die Eierbecher-Felder (Preise, Staffeln, Druck-Schätzwerte) bleiben im Formular und werden
// nur per Klasse ausgeblendet (applyProduktSchalter) — ihre Werte gehen beim Speichern unverändert mit.
const produktAn = (p) => p === 'vase' || (p === 'lampe' ? DATA?.settings?.produkte?.lampe !== false : DATA?.settings?.produkte?.[p] === true);
/** Stand des Schalters in der Oberfläche (auch ungespeichert); ohne Formular = gespeicherter Stand */
const eierbecherAn = () => { const cb = $('#s-prod-eierbecher'); return cb ? !!cb.checked : produktAn('eierbecher'); };
const lampeAn = () => { const cb = $('#s-prod-lampe'); return cb ? !!cb.checked : produktAn('lampe'); };
// Lampenschirme: Beschriftung, Preis und Gewicht aus public/js/lampen-produkt.js (admin.html: window.lampenProdukt, vor DOMContentLoaded geladen)
const lineTitle = (l) => (l.product === 'lampe' ? window.lampenProdukt?.lampenTitel(l.config) || prodLabel(l) : `${prodLabel(l)} „${PRESETS[l.config?.preset] || l.config?.preset || ''}“`);
function lineMeta(l) {
  const c = l.config || {};
  if (l.product === 'lampe') return window.lampenProdukt ? [window.lampenProdukt.lampenMasse(c), ...window.lampenProdukt.lampenDetails(c)].filter(Boolean).join(' · ') : '';
  const patt = PATTERNS[c.pattern] || c.pattern || '';
  const rim = c.rim && c.rim !== 'glatt' && RIM_LABELS[c.rim] ? ` · ${RIM_LABELS[c.rim]}` : '';   // Vertrag „Oberer Rand“: nur ≠ glatt
  return `${patt}${c.pattern && c.pattern !== 'glatt' && c.depth != null ? ` ${String(c.depth).replace('.', ',')} mm` : ''}${rim} · ${c.height} mm${c.width && c.width !== 1 ? ` · Breite ${Math.round(c.width * 100)} %` : ''}${l.saucer ? ' · 🍽️ Untersetzer' : ''}`;
}
function gravurText(l) {
  const c = l.config || {};
  if (!String(c.text || '').trim()) return '';
  const tc = textColorOf(l);
  return `„${c.text}“ · ${TEXT_STYLES[c.textStyle] || 'Gestanzt'} · ${FONTS[c.font] || c.font || 'Modern'}${tc ? ` · Schrift ${tc.name}` : ''}`;
}
/** Aufpreise einer Bestellzeile aus der Server-Aufschlüsselung l.parts — nur Teile > 0; Grundpreis ist kein Aufpreis,
 *  Untersetzer steht schon in lineMeta (🍽️), Größe dagegen nirgends separat → mit aufführen. Ältere Zeilen ohne parts: leer. */
function surchargeLine(l) {
  const parts = l.parts;
  if (!parts || typeof parts !== 'object') return '';
  const c = l.config || {};
  const list = [['Gravur', parts.gravur], [PATTERNS[c.pattern] || 'Muster', parts.muster], ['Farbschrift', parts.farbschrift], ['Farbe', parts.farbe], ['Größe', parts.groesse]]
    .filter(([, v]) => euro(v) > 0);
  return list.length ? `Aufpreise: ${list.map(([k, v]) => `${k} ${money(v)}`).join(' · ')}` : '';
}
/** Aktionszeile einer Bestellposition „Normalpreis 24,90 € · Aktion −16 % (Sommer)“ (wie aktionText() in lib/mail-templates.js) — leer ohne Aktion.
 *  Der Name kommt je Zeile aus l.aktionName: bei mehreren gleichzeitigen Aktionen (z. B. −30 % nur auf Gehämmert) gilt je Position eine andere. */
function aktionLine(l) {
  const p = Math.round(Number(l?.aktionProzent) || 0);
  if (p <= 0) return '';
  const name = String(l.aktionName || '').trim();
  return `${euro(l.uvp) > 0 ? `Normalpreis ${money(l.uvp)} · ` : ''}Aktion −${p} %${name ? ` (${name})` : ''}`;
}
/** Alle Aktionen einer Bestellung [{ id, name, prozent, ersparnis, produkte?, muster? }] — order.aktionen, ältere Bestellungen nur order.aktion (wie orderAktionen() im Server) */
function orderAktionen(o) {
  if (Array.isArray(o?.aktionen) && o.aktionen.length) return o.aktionen.filter((a) => a && typeof a === 'object');
  return o?.aktion && typeof o.aktion === 'object' ? [o.aktion] : [];
}
/** Geltungsbereich einer Bestell-Aktion als Zusatz „ auf Gehämmert“ — nur wenn die Bestellung ihn kennt (neuere Bestellungen speichern produkte/muster mit);
 *  „außer Lampenschirmen“ steht nur bei Bestellungen mit einem Schirm (wie Rechnung und CSV) */
const orderAktionScope = (a, o) => (a.produkte !== undefined || a.muster !== undefined ? ` ${aktionScopeLabel(a, (o?.lines || []).some((l) => l.product === 'lampe'))}` : '');
/** Widerrufe einer Bestellung [{ ref, at }] — order.widerrufe bekommt nur Erklärungen, deren E-Mail zur Bestellung passte (Server) */
const orderWiderrufe = (o) => (Array.isArray(o?.widerrufe) ? o.widerrufe.filter((w) => w && typeof w === 'object' && w.ref) : []);
/** Druckzeit/Filament einer Position { minutes, grams } — eine Rechnung mit den Finanzen: public/js/druck-schaetzung.js (admin.html lädt sie als
 *  Modul nach window.druckSchaetzung, vor DOMContentLoaded), Grundlage settings.printing (System → Druck-Schätzwerte) */
const estimate = (l) => window.druckSchaetzung(l, DATA.settings.printing, DATA.normalHeight);
function queueItems() {
  const items = [];
  for (const o of DATA.orders) {
    if (!inQueue(o)) continue;
    (o.lines || []).forEach((l, i) => { if (l.print?.status !== 'fertig') items.push({ o, l, i }); });
  }
  return items;
}
/**
 * Link auf eine Datei der Bestellung (Rechnung, Gutschrift, Modell) — mit ?k=<accessKey>, sobald die Bestellung einen
 * Zugriffsschlüssel hat (kommt über /api/admin/data); ohne Schlüssel (Altbestand) wie bisher. Wie orderFileUrl() im Server.
 */
/**
 * Kasse nie abgeschlossen (angelegt, aber kein /complete: Upload fehlgeschlagen, Tab geschlossen) — keine Rechnung, keine
 * Bestätigungsmail. Nach 30 Minuten gilt sie als abgebrochen; „Stornieren“ räumt sie auf (gibt auch ein Guthaben frei).
 */
const kasseAbgebrochen = (o) => !o.completedAt && !o.invoiceNo && (o.status || 'neu') === 'neu';   // bearbeitete Altbestellungen nicht
const kasseOffenBadge = (o) => (!kasseAbgebrochen(o) ? ''
  : Date.now() - Date.parse(o.createdAt) > 30 * 60e3
    ? '<br><span class="badge" title="Die Kasse wurde nie abgeschlossen: keine Rechnung, keine Bestätigungsmail, Druckdateien evtl. unvollständig — am besten stornieren">⚠️ Kasse abgebrochen</span>'
    : '<br><span class="badge" title="Die Kundschaft ist gerade in der Kasse (Druckdateien werden hochgeladen)">⏳ Kasse läuft</span>');
/**
 * Per PayPal bezahlt, aber PayPal prüft den Einzug noch (o.paypalAusstehend, Einzug PENDING) — Zahlung offen, nicht in der Druckwarteschlange,
 * bis „Zahlung eingegangen“ gebucht ist (Spiegel von paypalPrueft/PAYPAL_PRUEFT_ADMIN in lib/mail-templates.js)
 */
const paypalPrueft = (o) => o.payment === 'paypal' && !!o.paypalAusstehend && o.paymentStatus !== 'bezahlt';
const PAYPAL_PRUEFT = 'PayPal prüft die Zahlung noch – erst drucken, wenn sie in deinem PayPal-Konto als abgeschlossen steht, dann „Zahlung eingegangen“ markieren.';
const paypalPrueftBadge = (o) => (paypalPrueft(o) ? `<br><span class="badge" title="${esc(PAYPAL_PRUEFT)}">⚠️ PayPal prüft noch</span>` : '');
const docUrl = (o, file) => `/orders/${encodeURIComponent(o.orderId)}/${encodeURIComponent(file)}${o.accessKey ? `?k=${encodeURIComponent(o.accessKey)}` : ''}`;
// Druckdatei: Seit dem 04.12.2026 lädt die Kasse keine Dateien mehr hoch — „STL erzeugen“ rechnet sie hier im Browser aus der
// Gestaltung der Position (l.config, vom Server geprüft; derselbe Code wie Konfigurator und frühere Kasse: model-builder.js exportModel).
// So kommt keine Datei aus fremder Hand auf den Druck-Rechner. Nur Positionen ohne Gestaltung (Altbestand) laden die damals hochgeladene
// Datei — mit dem Admin-Kopf (adminDatei); download="<Dateiname>": der Name kommt so nicht aus der Adresse mit ?k=
// Lampenschirme rechnet das Modul von /lampen (lampeStl) — die Datei ist groß (bis etwa 125 MB), die Berechnung dauert einen Moment.
const fileLink = (o, l, i) => {
  const art = /\.3mf$/i.test(l.stlFile || '') ? '3MF (2 Filamente)' : 'STL';
  if (l.config && typeof l.config === 'object') return `<button type="button" class="mini ghost" onclick="druckdateiErzeugen(this, '${esc(o.orderId)}', ${Number(i)})" title="Druckdatei aus der Gestaltung dieser Position erzeugen (in deinem Browser)">⬇ ${art} erzeugen</button>`;
  return l.stlFile
    ? `<a href="${esc(docUrl(o, l.stlFile))}" download="${esc(l.stlFile)}" onclick="return adminDatei(event, this)">⬇ ${art}</a>`
    : '<span class="muted">keine Datei</span>';
};
/** Druckdatei einer Position im Browser erzeugen und speichern: „<Bestellnummer>-modell-<n>-<produkt>.stl“ bzw. „.3mf“, bei Lampenschirmen mit der
 *  Kurzform dahinter („…-modell-1-lampe_kuppel_220x160_zellen_t1k3_q3_elfenbein.stl“) */
async function druckdateiErzeugen(btn, orderId, i) {
  const o = DATA.orders.find((x) => x.orderId === orderId), l = o?.lines?.[i];
  if (!l?.config) { toast('❌ Zu dieser Position fehlt die Gestaltung.', 'err'); return; }
  const vorher = btn.textContent;
  btn.disabled = true; btn.textContent = '⏳ wird berechnet …';
  try {
    let basis = String(l.stlFile || `modell-${i + 1}-${l.product || 'vase'}`).replace(/\.(stl|3mf)$/i, ''), ex;
    if (l.product === 'lampe') {
      const kode = String(window.lampenProdukt?.lampenKode(l.config) || '').replace(/[^a-z0-9-]+/gi, '_');
      if (kode) basis += `_${kode}`;
      ex = { buffer: await lampeStl(l.config, basis), mime: 'model/stl', ext: 'stl' };
    } else ex = await (await import('/js/model-builder.js')).exportModel(l.config);
    const url = URL.createObjectURL(new Blob([ex.buffer], { type: ex.mime || 'application/octet-stream' }));
    const dl = Object.assign(document.createElement('a'), { href: url, download: `${orderId}-${basis}.${ex.ext || 'stl'}` });
    document.body.appendChild(dl); dl.click(); dl.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
  } catch (err) {
    console.error('Druckdatei', err);
    toast('❌ Die Druckdatei ließ sich nicht erzeugen – bitte die Seite neu laden und noch einmal versuchen.', 'err');
  } finally { btn.disabled = false; btn.textContent = vorher; }
}
/**
 * STL eines Lampenschirms in Druck-Qualität → ArrayBuffer: im Worker von /lampen (schirm-arbeiter.js), damit der Admin solange bedienbar
 * bleibt; geht das nicht (kein Modul-Worker, meldet sich nicht), rechnet die Seite selbst
 */
function lampeStl(cfg, name) {
  const selbst = async () => {
    const G = await import('/lampen/js/lampen-geometrie.js');
    const b = G.stlBinaer(G.baueSchirm(cfg, { qualitaet: 'druck' }), name);
    return b.byteLength === b.buffer.byteLength ? b.buffer : b.slice().buffer;
  };
  return new Promise((gut, schlecht) => {
    let w;
    try { w = new Worker('/lampen/js/schirm-arbeiter.js', { type: 'module' }); } catch { selbst().then(gut, schlecht); return; }
    const ende = (fn) => { clearTimeout(start); clearTimeout(zeit); w.onmessage = w.onerror = null; w.terminate(); fn(); };
    const start = setTimeout(() => ende(() => selbst().then(gut, schlecht)), 5000);
    const zeit = setTimeout(() => ende(() => schlecht(new Error('Zeit abgelaufen'))), 120e3);
    w.onmessage = (e) => {
      const m = e.data || {};
      if (m.bereit) { clearTimeout(start); w.postMessage({ nr: 1, art: 'stl', cfg, name }); return; }
      ende(() => (m.ok && m.stl ? gut(m.stl) : schlecht(new Error(m.fehler || 'unbekannt'))));
    };
    w.onerror = (e) => { e.preventDefault?.(); ende(() => selbst().then(gut, schlecht)); };
  });
}
/** Druckdatei mit Admin-Passwort im Kopf laden und als Download speichern (Passwort nie in der Adresse) */
async function adminDatei(e, a) {
  e.preventDefault(); e.stopPropagation();
  try {
    const r = await fetch(a.getAttribute('href'), { headers: { 'x-admin-key': KEY() } });
    if (!r.ok) throw new Error(r.status === 404 ? 'Druckdatei nicht gefunden' : `Druckdatei nicht verfügbar (${r.status})`);
    const url = URL.createObjectURL(await r.blob());
    const dl = Object.assign(document.createElement('a'), { href: url, download: a.getAttribute('download') || 'modell.stl' });
    document.body.appendChild(dl); dl.click(); dl.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
  } catch (err) { toast('❌ ' + (err instanceof TypeError ? 'Keine Verbindung zum Server – bitte noch einmal versuchen.' : err.message), 'err'); }
  return false;
}
function applyOrder(order) {
  const i = DATA.orders.findIndex((o) => o.orderId === order.orderId);
  if (i >= 0) DATA.orders[i] = order; else DATA.orders.unshift(order);
  updateCounters();
  renderDash();
  renderOrders();
  if (PANE === 'print') renderPrint();
  if (PANE === 'customers') renderCustomers();
  if (PANE === 'colors') renderColors();
  if (PANE === 'finanzen' && typeof finLaden === 'function') finLaden(true);   // Zahlung, Storno, Erstattung ändern die Auswertung
  if (CUR === order.orderId) renderDrawer();
}
/** Neueste zuerst (Bestellzeit), wie der Server die Liste liefert — unabhängig von Nummer bzw. Ordnernamen */
const sortiereBestellungen = () => DATA.orders.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) || String(b.orderId).localeCompare(String(a.orderId)));

// ---------------------------------------------------------------------------
// Veraltete Tabs (Handy und Rechner gleichzeitig): Bestelländerungen schicken den Stand mit, auf dem sie beruhen; der Server
// antwortet bei Abweichung 409 „Inzwischen geändert – bitte neu laden“. Der Drawer zeigt dann einen Hinweis mit „↻ Neu laden“;
// getippte Eingaben (Notiz, Sendungsnummer, Reklamation) bleiben dabei stehen. Kehrt der Tab nach einer Weile in den
// Vordergrund zurück, lädt er selbst nach (aktualisieren) — ungespeicherte Einstellungen bleiben unangetastet.
// ---------------------------------------------------------------------------
/** Stand einer Bestellung, wie dieser Tab sie zeigt (Gegenstück: standPasst() im Server) */
const standVon = (o) => ({ status: st(o), paymentStatus: o.paymentStatus === 'bezahlt' ? 'bezahlt' : 'offen', trackingNo: o.trackingNo || '', carrier: o.carrier || '', adminNote: o.adminNote || '' });
let KONFLIKT = null;      // { orderId, order } nach einem 409 — Drawer-Hinweis „Inzwischen geändert – bitte neu laden“
/** Bestellung ändern (order-update) mit dem Stand dieses Tabs → Antwort bei Erfolg, sonst null (Fehler/Konflikt schon angezeigt) */
async function bestellAendern(id, body) {
  const o = DATA.orders.find((x) => x.orderId === id);
  const r = await api('/api/admin/order-update', { method: 'POST', body: JSON.stringify({ orderId: id, ...body, ...(o ? { stand: standVon(o) } : {}) }) });
  if (r.ok) return r;
  bestellFehler(r, id);
  return null;
}
/** Fehler einer Bestelländerung: 409 (veralteter Stand / Status inzwischen weiter) → Hinweis im Drawer, sonst Toast */
function bestellFehler(r, id) {
  if ((r.code === 'stand' || r.code === 'status') && r.order) {
    KONFLIKT = { orderId: id, order: r.order };
    toast(r.error || 'Inzwischen geändert – bitte neu laden', 'err', 7000);
    if (CUR === id) renderDrawer(); else openOrder(id);
    return;
  }
  toast(r.error || 'Fehler', 'err', r.offline ? 6000 : 3200);
}
/** „↻ Neu laden“ im Drawer: aktuellen Stand der Bestellung übernehmen (getippte Eingaben bleiben stehen) */
async function konfliktLaden() {
  const k = KONFLIKT;
  if (!k) return;
  const rr = await api(`/api/admin/order/${encodeURIComponent(k.orderId)}`);
  KONFLIKT = null;
  applyOrder(rr.ok && rr.order ? rr.order : k.order);
  toast('Aktueller Stand geladen – bitte prüfen und bei Bedarf noch einmal ausführen.', 'ok', 5000);
}
// Eingaben im Drawer, die ein Neuzeichnen (Nachladen, Konflikt, neue Anmeldung) überstehen — samt Art und Häkchen der Reklamation
const DRAWER_FELDER = ['d-note', 'd-tracking', 'd-carrier', 'rk-grund', 'rk-art', 'rk-betrag', 'rk-iban', 'rk-ruecksendung', 'rk-notify'];
const DRAWER_GESPEICHERT = ['d-note', 'd-tracking'];   // Werte der Bestellung: anders gespeichert → Hinweis unter dem Feld
/** Wert und Standard (= geladener Stand) eines Drawer-Felds; Häkchen als true/false, die Reklamationsart als Radio-Gruppe */
function drawerFeld(id) {
  if (id === 'rk-art') {
    const r = $$('#drawer-body input[name="rk-art"]');
    return r.length ? { radios: r, wert: r.find((x) => x.checked)?.value ?? '', standard: r.find((x) => x.defaultChecked)?.value ?? '' } : null;
  }
  const el = document.getElementById(id);
  if (!el) return null;
  if (el.type === 'checkbox') return { el, wert: el.checked, standard: el.defaultChecked };
  return { el, wert: el.value, standard: el.tagName === 'SELECT' ? ([...el.options].find((x) => x.defaultSelected) || el.options[0])?.value ?? '' : el.defaultValue };
}
/** Getippte bzw. gewählte, noch nicht gespeicherte Eingaben im Drawer: { id: { wert, basis } } (nur Abweichungen vom geladenen Stand) */
function drawerEingaben() {
  const out = {};
  for (const id of DRAWER_FELDER) {
    const f = drawerFeld(id);
    if (f && f.wert !== f.standard) out[id] = { wert: f.wert, basis: f.standard };
  }
  return out;
}
/**
 * Eingaben wieder einsetzen; hat sich der gespeicherte Wert inzwischen geändert, steht er als Hinweis unter dem Feld. Entspricht der
 * neue Stand der Eingabe (gerade selbst gespeichert, Sendungsnummer ohne Leerzeichen), ist sie kein Entwurf mehr — dann kein Hinweis.
 */
function drawerEingabenSetzen(e) {
  for (const [id, { wert, basis }] of Object.entries(e || {})) {
    const f = drawerFeld(id);
    if (!f || String(f.standard).trim() === String(wert).trim()) continue;
    if (f.radios) { const r = f.radios.find((x) => x.value === wert && !x.disabled); if (r) r.checked = true; continue; }
    if (f.el.type === 'checkbox') f.el.checked = wert; else f.el.value = wert;
    if (DRAWER_GESPEICHERT.includes(id) && f.standard !== basis) {
      const p = document.createElement('p');
      p.className = 'muted entwurf';
      p.textContent = `Inzwischen gespeichert: „${f.standard || '(leer)'}“ – im Feld steht noch deine Eingabe.`;
      f.el.after(p);
    }
  }
  if ($('#rk-form')) reklaFormSync();   // Betrag/IBAN und Kachel-Markierung zur wiederhergestellten Art
}
let GELADEN_AM = 0;       // Zeitpunkt des letzten vollständigen Ladens (Nachladen beim Zurückkehren in den Tab)
/**
 * Neuesten Stand holen, ohne Eingaben zu verwerfen: Bestellungen, Zähler, Hinweise immer; die Einstellungen nur, wenn nichts
 * ungespeichert ist — sonst bleibt der Stand, auf dem die Eingaben beruhen (das Speichern meldet dann ggf. „Inzwischen geändert“)
 */
async function aktualisieren() {
  const d = await api('/api/admin/data');
  if (!d.ok) throw new Error(d.error || 'Laden fehlgeschlagen');
  GELADEN_AM = Date.now();
  const settingsAlt = DATA.settings;
  Object.assign(DATA, d);
  sortiereBestellungen();
  KONFLIKT = null;
  if (dirty) DATA.settings = settingsAlt; else fillSettings();
  try { const u = await api('/api/admin/users'); if (Array.isArray(u.users)) USERS = u.users; } catch { /* Login ist offen */ }
  updateCounters();
  renderDash();
  renderOrders();
  if (PANE === 'print') renderPrint();
  if (PANE === 'customers') renderCustomers();
  if (PANE === 'finanzen' && typeof finLaden === 'function') finLaden(true);
  if (CUR) renderDrawer();
}

// ---------------------------------------------------------------------------
// Übersicht
// ---------------------------------------------------------------------------
function renderDash() {
  const all = DATA.orders;
  const orders = all.filter((o) => st(o) !== 'storniert');
  const now = Date.now(), d30 = 30 * 864e5;
  // Umsatz = bezahlte Rechnungen (Guthaben zählt als Zahlung) abzüglich Gutschriften/Erstattungen (umsatz()); Kennzahl, Diagramm,
  // Kopfzeile und Kunden-Umsatz rechnen gleich. Offene Vorkasse-Rechnungen stehen als Zusatzzeile darunter.
  const mitRechnung = orders.filter(umsatzBezahlt);
  const in30 = (o) => now - new Date(umsatzDatum(o)) < d30;
  const rev = mitRechnung.reduce((s, o) => s + umsatz(o), 0);
  const rev30 = mitRechnung.filter(in30).reduce((s, o) => s + umsatz(o), 0);
  // Erledigte Erstattungen/Gutschriften (kein Nachdruck) sind darin schon abgezogen — die Zeile darunter nennt sie
  const refunds = mitRechnung.reduce((s, o) => s + refundAmount(o), 0);
  const refunds30 = mitRechnung.filter(in30).reduce((s, o) => s + refundAmount(o), 0);
  const offen = orders.filter((o) => o.invoiceNo && o.paymentStatus !== 'bezahlt' && o.finanzenAus !== true);
  const offen30 = offen.filter(in30);
  const refundLine = (v, off) => (v > 0 ? `<small class="kpi-sub">− ${money(v)} Erstattungen</small>` : '') +
    (off.length ? `<small class="kpi-sub" title="Rechnungen, deren Zahlung noch aussteht — zählen erst nach dem Zahlungseingang">+ ${money(off.reduce((s, o) => s + rechnungsbetrag(o), 0))} offen</small>` : '');
  const open = all.filter((o) => ['neu', 'bezahlt', 'im-druck', 'gedruckt'].includes(st(o))).length;
  const printed = all.flatMap((o) => o.lines || []).filter((l) => l.print?.status === 'fertig').reduce((s, l) => s + (l.qty || 0), 0);
  const avg = mitRechnung.length ? mitRechnung.reduce((s, o) => s + rechnungsbetrag(o), 0) / mitRechnung.length : 0;   // Rechnungsbetrag vor Erstattungen
  // Inhaber: Hinweis auf den Financial Deep Dive — dort netto (Rechnungen mit USt ohne Umsatzsteuer), mit Kosten und Gewinn
  const finLink = istInhaber() ? `<small class="kpi-note">brutto · <button class="link" onclick="show('finanzen')">netto &amp; Gewinn: 📈</button></small>` : '';
  $('#kpis').innerHTML = `
    <div class="kpi"><span>Umsatz gesamt</span><b>${money(rev)}</b>${refundLine(refunds, offen)}${finLink}</div>
    <div class="kpi"><span>Umsatz 30 Tage</span><b>${money(rev30)}</b>${refundLine(refunds30, offen30)}</div>
    <div class="kpi"><span>Bestellungen</span><b>${all.length}</b></div>
    <div class="kpi"><span>Offen</span><b>${open}</b></div>
    <div class="kpi"><span>Ø Bestellwert</span><b>${money(avg)}</b></div>
    <div class="kpi"><span>Gedruckte Stücke</span><b>${printed}</b></div>`;
  $('#dash-date').textContent = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  // Heute zu tun
  const item = (o, extra = '') => `<div class="todo-item"><a href="#orders/${esc(o.orderId)}" onclick="event.preventDefault();openOrder('${esc(o.orderId)}')"><b>${esc(shortId(o.orderId))}</b></a><span class="who">${esc(custName(o))}</span>${extra}</div>`;
  // Nie abgeschlossene Kassen (kasseAbgebrochen) gehören nicht dazu: keine Rechnung, keine Zahlungspflicht — der Server lehnt
  // „bezahlt“ für sie ab; sie stehen mit Abzeichen in der Bestell-Liste (dort stornieren)
  // PayPal nur, solange PayPal die Zahlung noch prüft (paypalPrueft) — sonst ist sie mit dem Einzug bezahlt
  const unpaid = all.filter((o) => st(o) === 'neu' && (o.payment !== 'paypal' || paypalPrueft(o)) && o.paymentStatus !== 'bezahlt' && !kasseAbgebrochen(o));
  const toPrint = all.filter((o) => inQueue(o) && progress(o).done === 0 && progress(o).printing === 0);
  const printing = all.filter((o) => st(o) === 'im-druck' || (inQueue(o) && progress(o).printing > 0));
  const toShip = all.filter((o) => st(o) === 'gedruckt');
  const reklas = all.filter(reklaOpen).sort((a, b) => (b.reklamation.updatedAt || '').localeCompare(a.reklamation.updatedAt || ''));
  const col = (title, list, fn) => `<div class="todo-col"><h3>${title} <span class="badge">${list.length}</span></h3>${list.slice(0, 8).map(fn).join('') || '<p class="muted">Nichts offen.</p>'}${list.length > 8 ? `<p class="muted" style="margin-top:6px">+ ${list.length - 8} weitere</p>` : ''}</div>`;
  $('#todo').innerHTML =
    col('💶 Zahlung ausstehend', unpaid, (o) => item(o, `${paypalPrueft(o) ? `<span class="age" title="${esc(PAYPAL_PRUEFT)}">PayPal prüft</span>` : ''}<span class="age ${ageDays(o.createdAt) > 7 ? 'old' : ''}">${ageText(o.createdAt, true)}</span><button class="mini acc" onclick="markPaid('${esc(o.orderId)}')" title="Zahlung eingegangen">✓ bezahlt</button>`)) +
    col('🧱 Zu drucken', toPrint, (o) => item(o, `<span class="age">${pieces(o)} Stk.</span>`)) +
    col('🔥 Im Druck', printing, (o) => { const p = progress(o); return item(o, `<span class="age">${p.done}/${p.total}</span>`); }) +
    col('📮 Zu versenden', toShip, (o) => item(o, `<button class="mini ghost" onclick="openOrder('${esc(o.orderId)}')">Versand</button>`)) +
    col('↩️ Reklamationen', reklas, (o) => item(o, `<span class="badge rk-${esc(o.reklamation.status)}" title="${esc(rkArtLabel(o.reklamation.art))}">${esc(rkStLabel(o.reklamation.status))}</span><button class="mini ghost" onclick="openOrder('${esc(o.orderId)}')">Öffnen</button>`));

  // Umsatz 30 Tage (Inline-SVG-Balken, eine Serie)
  const days = [];
  for (let i = 29; i >= 0; i--) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push({ d, sum: 0, n: 0 }); }
  for (const o of mitRechnung) {
    const t = new Date(umsatzDatum(o)); t.setHours(0, 0, 0, 0);
    const day = days.find((x) => x.d.getTime() === t.getTime());
    if (day) { day.sum += umsatz(o); day.n++; }   // wie die Kennzahl: abzüglich Erstattungen
  }
  const W = 440, H = 160, padL = 44, padB = 22, padT = 10, bw = (W - padL - 6) / 30;
  const max = Math.max(10, ...days.map((x) => x.sum));
  const y = (v) => padT + (H - padT - padB) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Umsatz je Tag, letzte 30 Tage">
    ${ticks.map((t) => `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}"></line><text x="${padL - 6}" y="${y(t) + 3}" text-anchor="end">${Math.round(t)} €</text>`).join('')}
    ${days.map((x, i) => {
      const h = Math.max(x.sum > 0 ? 3 : 0, y(0) - y(x.sum));
      const label = `${x.d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}: ${money(x.sum)} (${x.n} Best.)`;
      return `<rect class="bar" x="${padL + i * bw + 2}" y="${y(0) - h}" width="${bw - 4}" height="${h}" rx="3"><title>${esc(label)}</title></rect>` +
        (i % 5 === 4 ? `<text x="${padL + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${x.d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</text>` : '');
    }).join('')}
  </svg>`;
  $('#chart').innerHTML = svg;
  $('#chart-sum').textContent = `— ${money(rev30)} · ${days.reduce((s, x) => s + x.n, 0)} Bestellungen`;

  const count = (fn) => {
    const m = {};
    for (const o of orders) for (const l of (o.lines || [])) { const k = fn(l); if (k) m[k] = (m[k] || 0) + (l.qty || 0); }
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6);
  };
  const toplist = (entries, swatch) => {
    const mx = entries[0]?.[1] || 1;
    return entries.map(([n, c]) => `<div><span class="n">${swatch ? `<span class="sw sm" style="background:${cssHex(colorOf(null, n)?.hex)}"></span>` : ''}${esc(n)}</span><div class="bar" style="width:${Math.round(c / mx * 130)}px"></div><b>${c}</b></div>`).join('') || '<p class="muted">Noch keine Daten.</p>';
  };
  $('#top-colors').innerHTML = toplist(count((l) => l.colorName), true);
  $('#top-products').innerHTML = toplist(count((l) => prodLabel(l)));
  renderDashAktion();
  $('#recent').innerHTML = all.slice(0, 6).map((o) => `
    <div onclick="openOrder('${esc(o.orderId)}')">
      <span><b>${esc(o.orderId)}</b> · ${esc(custName(o))}<br><small class="muted">${fmtDT(o.createdAt)}</small></span>
      <span style="text-align:right">${o.total != null ? money(o.total) : '—'}<br><span class="badge st-${st(o)}">${esc(stLabel(st(o)))}</span></span>
    </div>`).join('') || '<p class="muted">Noch keine Bestellungen.</p>';
}

// ---------------------------------------------------------------------------
// Bestellungen — Liste & Filter
// ---------------------------------------------------------------------------
function orderMatches(o) {
  if (F.status && st(o) !== F.status) return false;
  if (F.pay && (o.payment || 'vorkasse') !== F.pay) return false;
  if (F.email && custEmail(o) !== F.email) return false;
  if (F.rekla && !reklaOpen(o)) return false;
  if (F.period) {
    const t = new Date(o.createdAt).getTime();
    if (F.period === 'year') { if (new Date(o.createdAt).getFullYear() !== new Date().getFullYear()) return false; }
    else if (Date.now() - t > (+F.period) * 864e5) return false;
  }
  if (F.q) {
    const hay = [o.orderId, o.invoiceNo, custName(o), custEmail(o), o.customer?.city, o.customer?.zip, o.trackingNo, o.paypalOrderId,
      o.coupon?.code,   // eingelöster Gutschein- bzw. Guthaben-Code (findet die einlösende Bestellung)
      // Empfehlungscode (Link oder Kasse) — auch in der lesbaren Form „7DY-6VTW“ der Zufallscodes
      o.empfehlung?.code, o.empfehlung?.code && /^[A-Z0-9]{7}$/.test(o.empfehlung.code) ? `${o.empfehlung.code.slice(0, 3)}-${o.empfehlung.code.slice(3)}` : '',
      o.reklamation?.gutscheinCode, o.reklamation?.gutschriftNo, o.reklamation?.refundId,   // Gutscheincode / Gutschriftnummer / PayPal-Erstattung
      ...orderAktionen(o).map((a) => a.name),   // Bestellungen aus einer Aktion („Sommer“) — auch mehrere je Bestellung
      ...orderWiderrufe(o).map((w) => w.ref), orderWiderrufe(o).length ? 'widerruf' : '',   // Widerruf-Referenz „WR-…“ bzw. Stichwort „Widerruf“
      ...(o.lines || []).map((l) => (l.product === 'lampe' ? `${l.colorName} ${lineTitle(l)}` : `${l.colorName} ${l.config?.text || ''} ${PRESETS[l.config?.preset] || ''} ${PATTERNS[l.config?.pattern] || ''}`))].join(' ').toLowerCase();
    if (!hay.includes(F.q)) return false;
  }
  return true;
}
function renderOrders() {
  F.pay = $('#f-pay').value; F.period = $('#f-period').value;
  // Status-Chips mit Zählern (Zähler über alle anderen Filter)
  const base = DATA.orders.filter((o) => { const s = F.status; F.status = ''; const ok = orderMatches(o); F.status = s; return ok; });
  const counts = {};
  for (const o of base) counts[st(o)] = (counts[st(o)] || 0) + 1;
  // Reklamations-Chip zählt offene Reklamationen (offen/ruecksendung/eingegangen) mit allen anderen Filtern — auch dem Status-Chip,
  // mit dem er zusammen filtert (sonst „2“ am Chip und nach dem Klick „0 von …“); „Alle“ hebt ihn mit auf
  const rkBase = DATA.orders.filter((o) => { const r = F.rekla; F.rekla = false; const ok = orderMatches(o) && reklaOpen(o); F.rekla = r; return ok; }).length;
  $('#f-status').innerHTML = [['', 'Alle', base.length], ...DATA.statuses.map((s) => [s, stLabel(s), counts[s] || 0])]
    .filter(([s, , n]) => !s || n || s === F.status)
    .map(([s, l, n]) => `<button class="chip ${F.status === s ? 'on' : ''}" onclick="F.status='${s}';${s ? '' : 'F.rekla=false;'}renderOrders()">${esc(l)}<span class="n">${n}</span></button>`).join('') +
    (rkBase || F.rekla ? `<button class="chip rk ${F.rekla ? 'on' : ''}" id="f-rekla" onclick="F.rekla=!F.rekla;renderOrders()" title="Nur Bestellungen mit offener Reklamation">↩️ Reklamation<span class="n">${rkBase}</span></button>` : '');
  const act = [];
  if (F.q) act.push(`Suche „${esc(F.q)}“`);
  if (F.email) act.push(`Kunde ${esc(F.email)}`);
  $('#f-active').innerHTML = act.length ? `<span class="active-q">${act.join(' · ')}<button class="link" onclick="clearFilters()">✕</button></span>` : '';

  const list = DATA.orders.filter(orderMatches);
  // Blättern: die neuesten LISTE_SCHRITT Treffer, darunter „Weitere … zeigen“ (neue Filter beginnen wieder vorn)
  const sig = JSON.stringify([F, $('#f-pay').value, $('#f-period').value]);
  if (sig !== LISTE_SIG) { LISTE_SIG = sig; LISTE_MAX = LISTE_SCHRITT; }
  const mehr = list.length - LISTE_MAX;
  $('#orders-sub').textContent = `${list.length} von ${DATA.orders.length} Bestellungen${mehr > 0 ? ` · die neuesten ${LISTE_MAX} angezeigt` : ''}`;
  $('#orders-table').innerHTML = `<thead><tr><th>Bestellung</th><th>Datum</th><th>Kunde</th><th>Positionen</th><th class="num">Summe</th><th>Status</th><th>Druck</th></tr></thead><tbody>` +
    (list.slice(0, LISTE_MAX).map((o) => {
      const p = progress(o);
      const lines = (o.lines || []).map((l) => `<span class="sw sm" style="background:${esc(lineColor(l).hex)}"></span> ${l.qty}× ${esc(lineTitle(l))}`).join('<br>') || '<span class="muted">—</span>';
      return `<tr class="click" onclick="openOrder('${esc(o.orderId)}')">
        <td data-l="Bestellung"><b class="nowrap">${esc(o.orderId)}</b>${o.invoiceNo ? `<br><small class="muted nowrap">🧾 ${esc(o.invoiceNo)}</small>` : ''}</td>
        <td data-l="Datum"><small class="nowrap">${fmtDate(o.createdAt)}</small><br><small class="muted">${new Date(o.createdAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</small></td>
        <td data-l="Kunde">${esc(custName(o))}<br><small class="muted mail" title="${esc(custEmail(o))}">${esc(custEmail(o))}</small></td>
        <td data-l="Positionen"><span class="lines-short">${lines}</span></td>
        <td data-l="Summe" class="num">${o.total != null ? money(o.total) : '—'}<br><small class="muted">${o.payment === 'paypal' ? 'PayPal' : 'Vorkasse'} ${o.paymentStatus === 'bezahlt' ? '<span title="bezahlt">✅</span>' : '<span title="offen">⏳</span>'}</small>${paypalPrueftBadge(o)}${o.coupon ? `<br><small class="muted">🎟️ ${esc(o.coupon.code)}</small>` : ''}${Number(o.setRabatt) > 0 ? `<br><small class="muted" title="Set-Rabatt ${esc(money(o.setRabatt))}">🧺 ${esc((o.sets || []).map((x) => x.name).join(', '))}</small>` : ''}${orderAktionen(o).map((a) => `<br><small class="muted" title="Aktion${esc(orderAktionScope(a))} · Ersparnis ${esc(money(a.ersparnis))}">🔥 ${esc(a.name)} −${esc(a.prozent)} %</small>`).join('')}</td>
        <td data-l="Status"><span class="badge st-${st(o)}">${esc(stLabel(st(o)))}</span>${kasseOffenBadge(o)}${o.storno?.nr ? `<br><small class="muted" title="Stornorechnung zu ${esc(o.invoiceNo)}">↩ ${esc(o.storno.nr)}</small>` : ''}${o.reklamation ? `<br><span class="badge rk-${esc(o.reklamation.status)}" title="${esc(rkStLabel(o.reklamation.status))} · ${esc(rkArtLabel(o.reklamation.art))}">↩️ Reklamation</span>` : ''}${orderWiderrufe(o).length ? `<br><span class="badge wr-${orderWrOffen(o) ? 'offen' : 'erledigt'}" title="Widerruf über „Vertrag widerrufen“ eingegangen${orderWrOffen(o) ? '' : ' — erledigt'}">↩️ Widerruf</span>` : ''}${o.trackingNo ? `<br><small class="muted trk">📮 ${esc(o.trackingNo)}</small>` : ''}</td>
        <td data-l="Druck">${p.total ? `<span class="prog"><i style="--w:${Math.round(p.done / p.total * 100)}%"></i>${p.done}/${p.total}</span>` : '—'}</td>
      </tr>`;
    }).join('') || '<tr><td colspan="7" class="empty">Keine Treffer.</td></tr>') +
    (mehr > 0 ? `<tr><td colspan="7" class="empty"><button class="ghost mini" onclick="LISTE_MAX+=LISTE_SCHRITT;renderOrders()">Weitere ${Math.min(LISTE_SCHRITT, mehr)} von ${mehr} zeigen</button></td></tr>` : '') + '</tbody>';
}
function clearFilters() { F.q = ''; F.email = ''; F.rekla = false; $('#g-search').value = ''; renderOrders(); }
function filterByEmail(email) { F.email = email; F.q = ''; F.status = ''; $('#g-search').value = ''; show('orders'); renderOrders(); }

// ---------------------------------------------------------------------------
// Bestellung — Drawer
// ---------------------------------------------------------------------------
let DRAWER_FUER = null;   // Bestellung, die der Drawer gerade zeigt (getippte Eingaben überstehen nur deren Neuzeichnen)
function openOrder(id) {
  if (!DATA.orders.some((o) => o.orderId === id)) return toast('Bestellung nicht gefunden', 'err');
  if (CUR !== id) $('#drawer').scrollTop = 0;   // eine andere Bestellung beginnt oben, nicht an der Scrollposition der vorigen
  CUR = id;
  HIST_ALL = false;
  RK_NEW = false;
  renderDrawer();
  $('#drawer').classList.add('open'); $('#drawer-bg').classList.add('open');
  document.body.style.overflow = 'hidden';
  history.replaceState(null, '', `#${PANE}/${id}`);
}
function closeOrder() {
  CUR = null;
  DRAWER_FUER = null;   // Schließen verwirft nicht gespeicherte Eingaben
  $('#drawer').classList.remove('open'); $('#drawer-bg').classList.remove('open');
  document.body.style.overflow = '';
  history.replaceState(null, '', `#${PANE}`);
}
function renderDrawer() {
  const o = DATA.orders.find((x) => x.orderId === CUR);
  if (!o) return closeOrder();
  const s = st(o), cu = o.customer || {};
  const entwurf = DRAWER_FUER === o.orderId ? drawerEingaben() : null;   // getippt, noch nicht gespeichert — bleibt beim Neuzeichnen
  const fokus = entwurf && $('#drawer-body').contains(document.activeElement) ? document.activeElement : null;   // Cursor bleibt im Feld
  $('#drawer-title').innerHTML = `${esc(o.orderId)} <span class="badge st-${s}" style="vertical-align:middle;margin-left:6px">${esc(stLabel(s))}</span>`;

  // Status-Stepper
  const idx = STATUS_FLOW.indexOf(s);
  const stepper = s === 'storniert'
    ? `<span class="step cur">✕ Storniert</span>${stornoEndgueltig(o) ? `<span class="muted" style="font-size:.8rem">${esc(stornoEndgueltig(o))}</span>` : `<button class="ghost mini" onclick="setStatus('${esc(o.orderId)}','neu')">Storno aufheben → Neu</button>`}`
    : STATUS_FLOW.map((x, i) => {
      const cls = i < idx ? 'done' : i === idx ? 'cur' : i === idx + 1 ? 'next' : '';
      const click = cls === 'next' && !kasseAbgebrochen(o) ? ` onclick="setStatus('${esc(o.orderId)}','${x}')" title="Weiter zu „${esc(stLabel(x))}“"` : '';
      return `<span class="step ${cls}"${click}>${i < idx ? '✓ ' : ''}${esc(stLabel(x))}</span>`;
    }).join('<span class="step-arrow">›</span>');
  const hist = [...(o.history || [])].reverse().map((h) => `<li class="${h.by === 'system' ? 'sys' : ''}"><time>${fmtDT(h.at)} · ${esc(h.by)}${h.wer ? ` · ${esc(h.wer)}` : ''}</time><span class="badge st-${esc(h.status)}" style="margin-right:6px">${esc(stLabel(h.status))}</span>${esc(h.note || '')}</li>`).join('');

  // Positionen
  const lines = (o.lines || []).map((l, i) => {
    const col = lineColor(l), tc = textColorOf(l), pr = l.print || { status: 'offen' }, g = gravurText(l), e = estimate(l), sur = surchargeLine(l), ak = aktionLine(l);
    return `<div class="line-card">
      <div class="lc-head">
        <div class="lc-qty">${l.qty}×</div>
        <div class="lc-main"><b>${esc(lineTitle(l))}</b>${l.off ? ` <span class="badge">−${l.off} %</span>` : ''}
          <div class="lc-meta">${esc(lineMeta(l))}${l.code ? ` · Code ${esc(l.code)}` : ''} · ≈ ${fmtDur(e.minutes)} / ${Math.round(e.grams)} g</div>
          ${g ? `<div class="lc-meta">✒️ ${esc(g)}</div>` : ''}
          <div class="lc-color"><span><span class="sw" style="background:${esc(col.hex)}"></span>${esc(col.name)}${col.finish && col.finish !== 'matt' ? ` <small class="muted">(${esc(FINISHES[col.finish] || col.finish)})</small>` : ''}</span>
            ${tc ? `<span><span class="sw" style="background:${esc(tc.hex)}"></span>Schrift: ${esc(tc.name)}</span>` : ''}</div>
          ${sur ? `<div class="lc-sur">💶 ${esc(sur)}</div>` : ''}
          ${ak ? `<div class="lc-ak">🔥 ${esc(ak)}</div>` : ''}
        </div>
        <div style="text-align:right">${l.unit != null ? `<b>${money(l.line)}</b><br><small class="muted">${ak ? `<s class="uvp" title="Normalpreis (Preis vor der Aktion)">${money(l.uvp)}</s>` : ''}${money(l.unit)}/Stk.</small>` : ''}</div>
      </div>
      <div class="lc-actions">
        <span class="badge pr-${esc(pr.status)}">${{ offen: '⏳ offen', druckt: '🔥 druckt', fertig: '✅ gedruckt' }[pr.status] || pr.status}</span>
        ${pr.status !== 'druckt' && pr.status !== 'fertig' ? `<button class="mini" onclick="linePrint('${esc(o.orderId)}',${i},'druckt')">▶ Start</button>` : ''}
        ${pr.status !== 'fertig' ? `<button class="mini acc" onclick="linePrint('${esc(o.orderId)}',${i},'fertig')">✓ Fertig</button>` : ''}
        ${pr.status !== 'offen' ? `<button class="mini ghost" onclick="linePrint('${esc(o.orderId)}',${i},'offen')">↺ Zurücksetzen</button>` : ''}
        <span class="right">${fileLink(o, l, i)}</span>
      </div>
      ${pr.startedAt || pr.note ? `<div class="muted" style="margin-top:6px;font-size:.76rem">${pr.startedAt ? `Start ${fmtDT(pr.startedAt)}` : ''}${pr.doneAt ? ` · fertig ${fmtDT(pr.doneAt)}` : ''}${pr.note ? ` · ${esc(pr.note)}` : ''}</div>` : ''}
    </div>`;
  }).join('') || '<p class="muted">Keine Positionen.</p>';

  // Fehlklick auf „bezahlt“ rückgängig: solange kein Druck läuft, in einem Schritt zurück auf „Neu“ + Zahlung offen (ohne Storno-Umweg)
  const undoable = s === 'bezahlt' && !(o.lines || []).some((l) => l.print?.status && l.print.status !== 'offen');
  // Verwendungszweck wie auf Rechnung, Bestätigungsmail, AGB und Versandseite: die Bestellnummer. Altbestand (OV-…): dessen
  // alte Rechnung verlangte die Rechnungsnummer — dort kann die Überweisung also auch die RE-Nummer tragen
  const vzweck = `<code>${esc(o.orderId)}</code>${/^OV-/.test(o.orderId || '') && o.invoiceNo ? ` <small class="muted">oder <code style="white-space:nowrap">${esc(o.invoiceNo)}</code> (alte Rechnung)</small>` : ''}`;
  // Lieferzeit, die die Bestellung beim Anlegen festgehalten hat (längste Position je nach Farbe; ältere Bestellungen ohne Feld: allgemeine)
  const lzZeile = o.lieferzeit ? `<dt>Lieferzeit</dt><dd>${esc(o.lieferzeit)}</dd>` : '';
  // PayPal: „Zahlung eingegangen“ nur, solange PayPal die Zahlung noch prüft (paypalPrueft) — sonst ist sie mit dem Einzug bezahlt;
  // danach (Fehlklick) zurück wie bei Vorkasse
  const ppPruefung = paypalPrueft(o), ppGeprueft = o.payment === 'paypal' && !!o.paypalAusstehend && o.paymentStatus === 'bezahlt';
  const payBlock = o.payment === 'paypal'
    ? `<dl class="kv"><dt>Zahlart</dt><dd>PayPal ${o.paymentStatus === 'bezahlt' ? '✅ bezahlt' : ppPruefung ? '⏳ offen – PayPal prüft noch' : '⏳ offen'}${ppPruefung && !kasseAbgebrochen(o) ? ` <button class="mini acc" style="margin-left:8px" onclick="markPaid('${esc(o.orderId)}')">✓ Zahlung eingegangen</button>` : ''}${ppGeprueft && undoable ? ` <button class="link mini" onclick="undoPaid('${esc(o.orderId)}')">↩ zurück auf Neu (Zahlung offen)</button>` : ''}</dd><dt>PayPal-ID</dt><dd><code>${esc(o.paypalOrderId || '—')}</code></dd>${o.paidAt ? `<dt>Bezahlt am</dt><dd>${fmtDT(o.paidAt)}</dd>` : ''}${o.paypalAusstehend?.grund ? `<dt>Grund (PayPal)</dt><dd><code>${esc(o.paypalAusstehend.grund)}</code></dd>` : ''}${lzZeile}</dl>`
    : `<dl class="kv"><dt>Zahlart</dt><dd>Vorkasse (Überweisung)</dd><dt>Betrag</dt><dd><b>${o.total != null ? money(o.total) : '—'}</b></dd><dt>Verwendungszweck</dt><dd>${vzweck}</dd>
       <dt>Status</dt><dd>${o.paymentStatus === 'bezahlt' ? `✅ bezahlt${o.paidAt ? ' am ' + fmtDT(o.paidAt) : ''} ${undoable ? `<button class="link mini" onclick="undoPaid('${esc(o.orderId)}')">↩ zurück auf Neu (Zahlung offen)</button>` : `<button class="link mini" onclick="setPayment('${esc(o.orderId)}','offen')">zurücksetzen</button>`}` : `⏳ offen seit ${ageText(o.createdAt)} ${kasseAbgebrochen(o) ? '' : `<button class="mini acc" style="margin-left:8px" onclick="markPaid('${esc(o.orderId)}')">✓ Zahlung eingegangen</button>`}${undoable ? ` <button class="link mini" onclick="undoPaid('${esc(o.orderId)}')">↩ zurück auf Neu</button>` : ''}`}</dd>${lzZeile}</dl>`;

  const account = o.userId ? '<span class="badge">👤 Kundenkonto</span>' : (USERS.some((u) => u.email === custEmail(o)) ? '<span class="badge">👤 hat Konto</span>' : '<span class="badge">Gast</span>');
  const tel = cu.phone ? `<br><a href="tel:${esc(cu.phone)}">${esc(cu.phone)}</a>` : '';
  const konflikt = KONFLIKT?.orderId === o.orderId
    ? `<div class="hint konflikt">⚠️ <b>Inzwischen geändert</b> (anderer Tab oder anderes Gerät) – bitte neu laden. <button class="mini acc" onclick="konfliktLaden()">↻ Neu laden</button></div>` : '';
  $('#drawer-body').innerHTML = `${konflikt}${widerrufCard(o)}
    <div class="sect">
      <h3>Status <span class="right">${fmtDT(o.createdAt)}${o.invoiceNo ? ` · <a href="${esc(docUrl(o, 'rechnung.html'))}" target="_blank">🧾 ${esc(o.invoiceNo)}</a> <a href="${esc(docUrl(o, 'rechnung.pdf'))}" target="_blank" title="Rechnung als PDF">PDF</a>` : ''}${o.storno?.nr ? ` · <a href="${esc(docUrl(o, 'storno.html'))}" target="_blank" title="Stornorechnung">↩ ${esc(o.storno.nr)}</a> <a href="${esc(docUrl(o, 'storno.pdf'))}" target="_blank" title="Stornorechnung als PDF">PDF</a>` : ''}</span></h3>
      ${kasseAbgebrochen(o) ? `<p class="hint">${Date.now() - Date.parse(o.createdAt) > 30 * 60e3 ? `⚠️ Kasse abgebrochen: Die Bestellung wurde angelegt, aber nie abgeschlossen — keine Rechnung, keine Bestätigungsmail an die Kundschaft. ${o.paymentStatus === 'bezahlt' ? 'Sie ist schon bezahlt (PayPal): bitte stornieren und die Zahlung erstatten.' : paypalPrueft(o) ? 'Sie ist per PayPal bezahlt, PayPal prüft die Zahlung aber noch: bitte stornieren und die Zahlung in PayPal erstatten, sobald sie dort abgeschlossen ist.' : 'Nichts zu tun: Der Shop löscht sie nach 14 Tagen selbst (Druckdateien nach 48 Stunden). Stornieren ist nicht nötig — es ginge ohne Mail an die Kundschaft, die Bestellung bliebe dann aber als Storno stehen.'}` : '⏳ Die Kundschaft ist gerade in der Kasse — die Druckdateien werden hochgeladen.'}</p>` : ''}
      ${paypalPrueft(o) && !kasseAbgebrochen(o) && s !== 'storniert' ? `<p class="hint">⚠️ <b>${esc(PAYPAL_PRUEFT)}</b>${o.paypalAusstehend.grund ? ` <small>(Grund laut PayPal: <code>${esc(o.paypalAusstehend.grund)}</code>)</small>` : ''}</p>` : ''}
      <div class="stepper">${stepper}</div>
      <div class="row" style="margin-top:10px">
        <button class="ghost mini" onclick="openDruckzettel('${esc(o.orderId)}')">🖨️ Druckzettel</button>
        ${o.invoiceNo ? `<button class="ghost mini" onclick="window.open('${esc(docUrl(o, 'rechnung.html'))}','_blank')">🧾 Rechnung</button>` : ''}
        ${s !== 'storniert' && s !== 'abgeschlossen' ? `<button class="danger mini right" onclick="cancelOrder('${esc(o.orderId)}')">✕ Stornieren</button>` : ''}
      </div>
    </div>
    <div class="sect ${HIST_ALL ? 'all' : ''}"><h3>Verlauf</h3><ul class="tl">${hist || '<li class="muted">Keine Einträge.</li>'}</ul>
      ${(o.history || []).length > 3 ? `<button class="link mini" onclick="toggleHist()">${HIST_ALL ? 'Nur die letzten 3 zeigen' : `Alle ${o.history.length} Einträge zeigen`}</button>` : ''}</div>
    <div class="sect"><div class="grid2">
      <div><h3>Kunde ${account}</h3>
        <div class="addr"><b>${esc(cu.name)}</b><br>${esc(cu.street)}<br>${esc(cu.zip)} ${esc(cu.city)}<br>
        <a href="mailto:${esc(custEmail(o))}">${esc(custEmail(o))}</a>${tel}</div>
        ${cu.note ? `<p class="hint" style="margin-top:8px">📝 ${esc(cu.note)}</p>` : ''}
        <p style="margin-top:8px"><button class="link" data-act="filter-email" data-email="${esc(custEmail(o))}">Alle Bestellungen dieses Kunden</button></p>
      </div>
      <div><h3>Zahlung</h3>${payBlock}</div>
    </div></div>
    <div class="sect"><h3>Positionen <span class="right">${pieces(o)} Stück · ${o.total != null ? money(o.total) : '—'}${o.shipping != null ? ` (Versand ${o.shipping ? money(o.shipping) : 'frei'})` : ''}</span></h3>
      ${orderAktionen(o).map((a) => `<div class="row" style="margin-bottom:10px"><span class="badge ak">🔥 ${esc(a.name)} −${esc(a.prozent)} %${esc(orderAktionScope(a, o))}</span><small class="muted">Ersparnis ${money(a.ersparnis)} — Summen bereits aus den reduzierten Preisen</small></div>`).join('')}${lines}${summenHTML(o)}</div>
    <div class="sect"><h3>Versand</h3>
      <div class="row">
        <select id="d-carrier">${['', ...Object.keys(CARRIERS)].map((k) => `<option value="${k}" ${(o.carrier || '') === k ? 'selected' : ''}>${k ? CARRIERS[k] : 'Versender wählen'}</option>`).join('')}</select>
        <input type="text" id="d-tracking" placeholder="Sendungsnummer" value="${esc(o.trackingNo || '')}" style="flex:1;min-width:160px">
      </div>
      <div class="row" style="margin-top:8px">
        <button class="acc" onclick="ship('${esc(o.orderId)}')" ${s === 'storniert' ? 'disabled' : ''}>📮 Versendet &amp; Kunde benachrichtigen</button>
        <button class="ghost" onclick="saveShipping('${esc(o.orderId)}')">Nur speichern</button>
      </div>
      ${o.shippedAt ? `<p class="muted" style="margin-top:6px">Versendet am ${fmtDT(o.shippedAt)}${o.carrier ? ' mit ' + esc(CARRIERS[o.carrier] || o.carrier) : ''}</p>` : ''}
    </div>
    ${reklaCard(o)}
    ${typeof empfDrawerHTML === 'function' ? empfDrawerHTML(o) : ''}
    ${typeof finDrawerHTML === 'function' ? finDrawerHTML(o) : ''}
    <div class="sect"><h3>Interne Notiz</h3>
      <textarea id="d-note" rows="2" placeholder="Nur für dich sichtbar …">${esc(o.adminNote || '')}</textarea>
      <div class="row" style="margin-top:8px"><button class="ghost mini" onclick="saveNote('${esc(o.orderId)}')">💾 Notiz speichern</button></div>
    </div>
    <div class="sect"><h3>E-Mail an ${esc(cu.name || 'Kunde')}</h3>
      <div class="row">
        <button class="ghost mini" onclick="mailAction('${esc(o.orderId)}','bestaetigung')">📧 Bestellbestätigung senden</button>
        ${canStatusMail(s) ? `<button class="ghost mini" onclick="mailAction('${esc(o.orderId)}','status')">📧 Status-Mail (${esc(stLabel(s))})</button>` : ''}
        <button class="ghost mini" onclick="openFreitext('${esc(o.orderId)}')">✍️ Freitext-Mail</button>
        ${canStatusMail(s)
          ? `<button class="ghost mini" onclick="mailPreview('${esc(o.orderId)}','status')">👁 Vorschau Status-Mail</button>`
          : `<button class="ghost mini" onclick="mailPreview('${esc(o.orderId)}','bestaetigung')">👁 Vorschau Bestellbestätigung</button>`}
      </div>
      ${kannErinnern(o) ? `<div class="row" style="margin-top:8px">
        <button class="ghost mini" onclick="zahlungErinnern('${esc(o.orderId)}')">💶 Zahlungserinnerung senden</button>
        <button class="ghost mini" onclick="mailPreview('${esc(o.orderId)}','zahlungserinnerung')">👁 Vorschau</button>
        <small class="muted">${o.mailsSent?.zahlungserinnerung ? `zuletzt erinnert ${fmtDT(o.mailsSent.zahlungserinnerung)}` : erinnerungFrueh(o) ? `Zahlungsfrist läuft noch bis ${fmtDate(zahlungsfristBis(o))} – die Erinnerung nennt dieses Datum` : `mit Nachfrist von 7 Tagen · höchstens einmal am Tag`}</small>
      </div>` : ''}
    </div>`;
  DRAWER_FUER = o.orderId;
  if (entwurf) drawerEingabenSetzen(entwurf);
  if (fokus?.id) {
    const el = document.getElementById(fokus.id);
    el?.focus({ preventScroll: true });
    if (el && fokus.value === el.value && typeof fokus.selectionStart === 'number') try { el.setSelectionRange(fokus.selectionStart, fokus.selectionEnd); } catch { /* Feldtyp ohne Auswahl (number) */ }
  }
}
/**
 * Summen wie auf der Rechnung: Zwischensumme, Set-Rabatte (o.sets, Admin → Startseite → Sets), Gutschein (Code, −Betrag), Versand,
 * Gesamtbetrag; ein Guthaben (Gutschrift-Code) ist eine Zahlung und steht danach („abzüglich Guthaben“, „Zu zahlen“). Ältere Bestellungen
 * ohne subtotal: Summe der Positionen.
 */
function summenHTML(o) {
  if (o.total == null) return '';
  const sub = o.subtotal != null ? euro(o.subtotal) : r2c((o.lines || []).reduce((t, l) => t + (Number(l.line) || 0), 0));
  const c = o.coupon && Number(o.coupon.off) > 0 ? o.coupon : null, g = guthabenOff(o);
  const rows = [
    ['Zwischensumme', money(sub)],
    // Bezeichnung wie pricing.js setRabattText (Rechnung, Mails): „Set-Rabatt „Trio““, ab zwei Stück „(2×)“
    ...(Array.isArray(o.sets) ? o.sets : []).filter((x) => x && Number(x.off) > 0)
      .map((x) => [`🧺 Set-Rabatt „${esc(x.name)}“${Number(x.anzahl) > 1 ? ` (${esc(x.anzahl)}×)` : ''}`, `−${money(x.off)}`]),
    c && !g ? [`Gutschein „${esc(c.code)}“${c.type === 'percent' && Number(c.value) > 0 ? ` (−${esc(c.value)} %)` : ''}`, `−${money(c.off)}`] : null,
    o.shipping != null ? ['Versand', o.shipping ? money(o.shipping) : 'kostenlos'] : null,
    ['Gesamtbetrag', `<b>${money(rechnungsbetrag(o))}</b>`],
    g ? [`abzüglich Guthaben „${esc(c.code)}“`, `−${money(g)}`] : null,
    g ? ['Zu zahlen', `<b>${money(o.total)}</b>`] : null,
  ].filter(Boolean);
  return `<dl class="kv summen">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}

function toggleHist() { HIST_ALL = !HIST_ALL; renderDrawer(); }

async function setStatus(id, status) {
  const o = DATA.orders.find((x) => x.orderId === id);
  if (!o) return;
  if (!confirm(`Bestellung ${id} auf „${stLabel(status)}“ setzen?`)) return;
  const r = await bestellAendern(id, { status });
  if (!r) return;
  applyOrder(r.order);
  toast(`${id} → ${stLabel(status)}`, 'ok');
}
async function cancelOrder(id) {
  if (!confirm(`Bestellung ${id} wirklich stornieren?`)) return;
  const r = await bestellAendern(id, { status: 'storniert' });
  if (!r) return;
  applyOrder(r.order);
  toast(`${id} storniert`, 'ok');
}
async function markPaid(id) {
  const o = DATA.orders.find((x) => x.orderId === id);
  if (!o) return;
  // Rückfrage wie bei setStatus/cancelOrder — bucht Zahlung + Status und stößt die Bezahlt-Mail an
  const mailHint = st(o) === 'neu' && DATA.settings.mail?.enabled && DATA.settings.mail?.autoStatusMails !== false ? ' Der Kunde erhält eine Status-Mail.' : '';
  // PayPal in Prüfung: nur buchen, wenn PayPal die Zahlung im Konto als abgeschlossen zeigt (kann sonst noch abgelehnt werden)
  const ppHint = paypalPrueft(o) ? ' Nur, wenn die PayPal-Zahlung in deinem PayPal-Konto als abgeschlossen steht.' : '';
  if (!confirm(`Zahlung für ${id} (${o.total != null ? money(o.total) : '—'}) als eingegangen verbuchen?${ppHint}${mailHint}`)) return;
  const body = { paymentStatus: 'bezahlt' };
  if (st(o) === 'neu') body.status = 'bezahlt';
  const r = await bestellAendern(id, body);
  if (!r) return;
  applyOrder(r.order);
  toast(`Zahlung für ${id} verbucht`, 'ok');
}
async function setPayment(id, paymentStatus) {
  const r = await bestellAendern(id, { paymentStatus });
  if (!r) return;
  applyOrder(r.order);
  toast('Zahlungsstatus aktualisiert', 'ok');
}
/** Fehlklick auf „bezahlt“ rückgängig: Zahlung offen + Status „Neu“ in einem Aufruf, ohne Status-Mail */
async function undoPaid(id) {
  if (!confirm(`Bestellung ${id} zurück auf „Neu“ setzen und die Zahlung wieder als offen führen?`)) return;
  const r = await bestellAendern(id, { paymentStatus: 'offen', status: 'neu', notify: false });
  if (!r) return;
  applyOrder(r.order);
  toast(`${id} → Neu · Zahlung offen`, 'ok');
}
async function linePrint(id, idx, status) {
  // vorher: Druckstatus der Position, wie dieser Tab ihn zeigt — ein veralteter Tab bekommt 409 statt eine Position zurückzusetzen
  const vorher = DATA.orders.find((x) => x.orderId === id)?.lines?.[idx]?.print?.status || 'offen';
  const r = await api('/api/admin/line-print', { method: 'POST', body: JSON.stringify({ orderId: id, idx, status, vorher }) });
  if (!r.ok) return bestellFehler(r, id);
  const before = DATA.orders.find((x) => x.orderId === id)?.status;
  applyOrder(r.order);
  const auto = r.order.status !== before ? ` · Bestellung jetzt „${stLabel(r.order.status)}“` : '';
  toast(`Position ${idx + 1}: ${{ offen: 'zurückgesetzt', druckt: 'Druck gestartet', fertig: 'gedruckt' }[status]}${auto}`, 'ok');
}
async function ship(id) {
  const carrier = $('#d-carrier').value, trackingNo = $('#d-tracking').value.trim();
  if (!trackingNo && !confirm('Ohne Sendungsnummer als versendet markieren?')) return;
  const r = await bestellAendern(id, { status: 'versendet', carrier, trackingNo, notify: true });
  if (!r) return;
  applyOrder(r.order);
  toast(`${id} als versendet markiert`, 'ok');
  // Die Kunden-Mail verschickt der Server über hooks.statusChanged (E-Mail-Integration)
  if (!DATA.settings.mail?.enabled) toast('Hinweis: Der Kunde wird erst benachrichtigt, wenn der E-Mail-Versand eingerichtet ist (Bereich E-Mail).', 'info', 5000);
}
async function saveShipping(id) {
  const r = await bestellAendern(id, { carrier: $('#d-carrier').value, trackingNo: $('#d-tracking').value.trim() });
  if (!r) return;
  applyOrder(r.order);
  toast('Versanddaten gespeichert', 'ok');
}
async function saveNote(id) {
  const r = await bestellAendern(id, { adminNote: $('#d-note').value });
  if (!r) return;
  applyOrder(r.order);
  toast('Notiz gespeichert', 'ok');
}

// --- E-Mail-Aktionen (Endpoints kommen mit der E-Mail-Integration; bis dahin freundlicher Hinweis)
/** Nach einem Versand die Bestellung nachladen — der Server vermerkt Zustellung bzw. Fehler in Historie und mailsSent */
async function bestellungNachladen(id) {
  try { const rr = await api(`/api/admin/order/${encodeURIComponent(id)}`); if (rr.ok && rr.order) applyOrder(rr.order); } catch { /* Login ist offen */ }
}
/** Zahlungserinnerung: offene Vorkasse mit Betrag, Kasse abgeschlossen, nicht storniert (Server prüft dasselbe) */
const kannErinnern = (o) => o.payment !== 'paypal' && o.paymentStatus !== 'bezahlt' && st(o) !== 'storniert' && (o.total || 0) > 0 && !kasseAbgebrochen(o);
// Zahlungsfrist (AGB § 8): 14 Tage nach Vertragsschluss (Bestätigung = completedAt). Die Erinnerung nennt 7 Tage ab heute, aber nie
// ein Datum davor — wie zahlungserinnerungBis in lib/mail-templates.js
// In Kalendertagen nach deutschem Datum (12:00 UTC des Tages) — wie tagePlusBerlin in lib/mail-templates.js, auch über die Zeitumstellung
const tagePlusBerlin = (t, n) => { const d = new Date(t); if (isNaN(d)) return 0; const [y, m, x] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d).split('-').map(Number); return Date.UTC(y, m - 1, x + n, 12); };
const zahlungsfristBis = (o) => { const t = Date.parse(o.completedAt || o.createdAt); return Number.isFinite(t) ? tagePlusBerlin(t, 14) : 0; };
const erinnerungFrueh = (o) => zahlungsfristBis(o) > tagePlusBerlin(Date.now(), 7);
async function zahlungErinnern(id) {
  const o = DATA.orders.find((x) => x.orderId === id);
  if (!o) return;
  const frist = erinnerungFrueh(o) ? `die Zahlungsfrist bis ${fmtDate(zahlungsfristBis(o))} (sie läuft noch)` : 'eine Nachfrist von 7 Tagen';
  if (!confirm(`Zahlungserinnerung für ${id} (${money(o.total)}) an ${custEmail(o)} senden?\nSie nennt Bankverbindung und ${frist}.`)) return;
  const r = await api('/api/admin/mail-send', { method: 'POST', body: JSON.stringify({ orderId: id, kind: 'zahlungserinnerung' }) });
  if (r.notReady) return notReady();
  if (!r.ok) { toast(r.error || 'Senden fehlgeschlagen', 'err', 5000); return bestellungNachladen(id); }
  toast('Zahlungserinnerung gesendet', 'ok');
  bestellungNachladen(id);
}
async function mailAction(id, kind) {
  const o = DATA.orders.find((x) => x.orderId === id);
  if (kind === 'status' && !canStatusMail(st(o))) return toast(`Für den Status „${stLabel(st(o))}“ gibt es keine Mail-Vorlage — dafür gibt es die Bestellbestätigung.`, 'info');
  if (!confirm(`${kind === 'bestaetigung' ? 'Bestellbestätigung' : `Status-Mail „${stLabel(st(o))}“`} an ${custEmail(o)} senden?`)) return;
  const r = await api('/api/admin/mail-send', { method: 'POST', body: JSON.stringify({ orderId: id, kind, status: st(o) }) });
  if (r.notReady) return notReady();
  bestellungNachladen(id);
  if (!r.ok) return toast(r.error || 'Senden fehlgeschlagen', 'err', 5000);
  toast('E-Mail gesendet', 'ok');
}
async function mailPreview(id, kind, extra = {}) {
  const o = DATA.orders.find((x) => x.orderId === id);
  const r = await api('/api/admin/mail-preview', { method: 'POST', body: JSON.stringify({ orderId: id, kind, status: st(o), ...extra }) });
  if (r.notReady) return notReady();
  if (!r.ok) return toast(r.error || 'Vorschau fehlgeschlagen', 'err');
  $('#dlg-preview-title').textContent = `Vorschau · ${o.orderId}`;
  $('#dlg-preview-subject').textContent = `Betreff: ${r.subject || ''}`;
  $('#dlg-preview-frame').srcdoc = r.html || '';
  const sendBtn = $('#dlg-preview-send');
  sendBtn.hidden = false;
  sendBtn.onclick = async () => {
    const s = await api('/api/admin/mail-send', { method: 'POST', body: JSON.stringify({ orderId: id, kind, status: st(o), ...extra }) });
    if (s.notReady) return notReady();
    bestellungNachladen(id);
    if (!s.ok) return toast(s.error || 'Senden fehlgeschlagen', 'err');
    $('#dlg-preview').close(); $('#dlg-mail').close();
    if (kind === 'freitext') $('#dlg-mail-text').value = '';
    toast('E-Mail gesendet', 'ok');
  };
  $('#dlg-preview').showModal();
}
function openFreitext(id) {
  const o = DATA.orders.find((x) => x.orderId === id);
  // Entwurf zur selben Bestellung bleibt (z. B. nach einer Anmeldung mitten in der Arbeit), sonst frisch
  const gleich = $('#dlg-mail').dataset.order === id && $('#dlg-mail-text').value.trim();
  $('#dlg-mail').dataset.order = id;
  $('#dlg-mail-to').textContent = `An: ${custName(o)} <${custEmail(o)}>`;
  if (gleich) { $('#dlg-mail').showModal(); return; }
  $('#dlg-mail-subject').value = `Deine formsam-Bestellung ${id}`;
  // Anrede und Grußformel setzt die Vorlage (customMessage in lib/mail-templates.js) selbst — hier nur die Nachricht
  const vorname = String(DATA.settings.company?.owner || '').trim().split(/\s+/)[0];
  const gruss = vorname ? `${vorname} von formsam` : 'formsam';
  $('#dlg-mail-text').value = '';
  $('#dlg-mail-hint').textContent = 'Anrede („Hallo …,“ mit dem Vornamen) und Gruß („Viele Grüße, ' + gruss + '“) fügt die Vorlage selbst ein.';
  $('#dlg-mail').showModal();
}
async function mailFreitext(mode) {
  const id = $('#dlg-mail').dataset.order;
  const subject = $('#dlg-mail-subject').value.trim(), text = $('#dlg-mail-text').value;
  if (!subject || !text.trim()) return toast('Bitte Betreff und Text ausfüllen', 'err');
  if (mode === 'preview') return mailPreview(id, 'freitext', { subject, text });
  const r = await api('/api/admin/mail-send', { method: 'POST', body: JSON.stringify({ orderId: id, kind: 'freitext', subject, text }) });
  if (r.notReady) return notReady();
  bestellungNachladen(id);
  if (!r.ok) return toast(r.error || 'Senden fehlgeschlagen', 'err', 5000);
  $('#dlg-mail').close();
  $('#dlg-mail-text').value = '';   // gesendet — kein Entwurf mehr
  toast('E-Mail gesendet', 'ok');
}

// ---------------------------------------------------------------------------
// Reklamation & Rückversand (Drawer-Karte) — Endpoint POST /api/admin/reklamation { orderId, action, notify?, … } → { ok, order }
// ---------------------------------------------------------------------------
const RK_TILES = [
  ['nachdruck', '🖨️', 'Nachdruck', 'neu drucken & senden'], ['gutschein', '🎟️', 'Gutschein-Code', 'Gutschrift als Code'],
  ['ueberweisung', '🏦', 'Überweisung', 'Erstattung aufs Konto'], ['paypal', '💙', 'PayPal', 'Erstattung über PayPal'],
];
const RK_DONE_LABEL = { gutschein: 'Erledigen: Gutschrift + Gutschein-Code erstellen', ueberweisung: 'Erledigen: Gutschrift erstellen (Überweisung selbst ausführen)', paypal: 'Erledigen: PayPal-Erstattung auslösen', nachdruck: 'Erledigen: Nachdruck bestätigen' };
/** Kunde informieren? Default = Versand aktiv und Auto-Status-Mails an */
const rkNotifyDefault = () => !!DATA.settings.mail?.enabled && DATA.settings.mail?.autoStatusMails !== false;
const rkNotifyBox = () => `<label class="inline"><input type="checkbox" id="rk-notify" ${rkNotifyDefault() ? 'checked' : ''}> Kunde per E-Mail informieren</label>`;
/** Formular „Reklamation anlegen“ (Art als Radio-Kacheln; PayPal nur bei PayPal-Bestellungen) */
function reklaForm(o, cancel) {
  const id = esc(o.orderId), total = reklaMax(o);   // Obergrenze: bezahlter Betrag minus frühere Gutschriften (wie im Server)
  const tiles = RK_TILES.map(([a, ic, tt, sub]) => {
    const off = a === 'paypal' && o.payment !== 'paypal';
    return `<label class="rk-tile ${off ? 'off' : ''} ${a === 'nachdruck' ? 'on' : ''}" ${off ? 'title="Nur bei Bestellungen, die per PayPal bezahlt wurden"' : ''}><input type="radio" name="rk-art" value="${a}" ${a === 'nachdruck' ? 'checked' : ''} ${off ? 'disabled' : ''} onchange="reklaFormSync()"><span class="ic">${ic}</span><span class="tt">${tt}</span><small>${sub}</small></label>`;
  }).join('');
  return `<div id="rk-form">
      <label>Grund der Reklamation<textarea id="rk-grund" rows="2" placeholder="z. B. Riss im Boden, falsche Farbe, Gravur unleserlich …"></textarea></label>
      <div class="rk-tiles" id="rk-tiles">${tiles}</div>
      <div class="row" style="margin-top:10px">
        <label id="rk-betrag-wrap" hidden>Betrag (€) <small>${total > 0 ? `max. ${money(total)} (bezahlt)` : o.invoiceNo ? 'noch nichts bezahlt – nur Nachdruck möglich' : 'ohne Rechnung nur Nachdruck möglich'}</small><input type="number" id="rk-betrag" min="0" max="${total}" step="0.01" value="${total}" style="width:120px"></label>
        <label id="rk-iban-wrap" hidden>IBAN des Kunden <small>optional — spätestens beim Erledigen</small><input id="rk-iban" placeholder="DE00 0000 0000 0000 0000 00" autocomplete="off" style="min-width:260px"></label>
      </div>
      <div class="row" style="margin-top:8px;gap:18px">
        <label class="inline"><input type="checkbox" id="rk-ruecksendung"> Rücksendung der Ware nötig</label>
        ${rkNotifyBox()}
      </div>
      <div class="row" style="margin-top:10px">
        <button class="acc" onclick="reklaAnlegen('${id}')">↩️ Reklamation anlegen</button>
        ${cancel ? '<button class="ghost" onclick="RK_NEW=false;renderDrawer()">Abbrechen</button>' : ''}
      </div>
    </div>`;
}
/** Sichtbarkeit von Betrag/IBAN je gewählter Art (Fallback zu :has() für die Kachel-Markierung) */
function reklaFormSync() {
  const art = $('input[name="rk-art"]:checked')?.value || 'nachdruck';
  $('#rk-betrag-wrap').hidden = art === 'nachdruck';
  $('#rk-iban-wrap').hidden = art !== 'ueberweisung';
  $$('#rk-tiles .rk-tile').forEach((t) => t.classList.toggle('on', t.querySelector('input')?.value === art));
}
/** Karte „↩️ Reklamation & Rückversand“: Formular (ohne Reklamation) oder Stepper + Details + Aktionen */
function reklaCard(o) {
  const r = o.reklamation, id = esc(o.orderId);
  const head = (extra = '') => `<div class="sect" id="rk-card"><h3>↩️ Reklamation &amp; Rückversand ${extra}</h3>`;
  // Nach einem Storno hebt die Stornorechnung die Rechnung auf — keine Reklamation mehr (der Server lehnt sie ab)
  if (!r && st(o) === 'storniert') return head() + '<p class="muted">Die Bestellung ist storniert – eine Reklamation ist nicht mehr möglich.</p></div>';
  if (!r) return head() + reklaForm(o, false) + '</div>';
  const open = REKLA_OPEN.includes(r.status);
  // Stepper: Angelegt → (Rücksendung erwartet → Ware eingegangen) → Erledigt; Abgelehnt separat
  const needRet = r.ruecksendung || r.status === 'ruecksendung';
  const flow = ['offen', ...(needRet ? ['ruecksendung'] : []), ...(needRet || r.status === 'eingegangen' ? ['eingegangen'] : []), 'erledigt'];
  const label = (s) => (s === 'offen' ? 'Angelegt' : rkStLabel(s));
  const idx = flow.indexOf(r.status);
  const stepper = r.status === 'abgelehnt'
    ? `<span class="step cur">✕ ${esc(rkStLabel('abgelehnt'))}</span>${r.note ? `<span class="muted" style="font-size:.8rem">${esc(r.note)}</span>` : ''}`
    : flow.map((s, i) => `<span class="step ${i < idx ? 'done' : i === idx ? 'cur' : ''}">${i < idx ? '✓ ' : ''}${esc(label(s))}</span>`).join('<span class="step-arrow">›</span>');
  const phase = reklaPhase(r), sentAt = o.mailsSent?.[`reklamation:${phase}`];
  const kv = [
    ['Art', esc(rkArtLabel(r.art))],
    r.art !== 'nachdruck' ? ['Betrag', `<b>${money(r.betrag)}</b>`] : null,
    ['Grund', esc(r.grund || '—')],
    ['Rücksendung', r.ruecksendung ? 'ja — Ware wird zurückgeschickt' : 'nein'],
    ['Angelegt', fmtDT(r.createdAt) + (r.resolvedAt ? ` · ${r.status === 'abgelehnt' ? 'abgelehnt' : 'erledigt'} ${fmtDT(r.resolvedAt)}` : '')],
    r.art === 'ueberweisung' ? ['IBAN', r.iban ? `<code title="nur die letzten 4 Zeichen sichtbar">${esc(maskIban(r.iban))}</code>` : (open ? '<input id="rk-iban" placeholder="IBAN des Kunden — nötig zum Erledigen" autocomplete="off" style="min-width:260px">' : '—')] : null,
    r.gutscheinCode ? ['Gutschein-Code', `<span class="rk-code"><code>${esc(r.gutscheinCode)}</code><button class="ghost mini" data-copy="${esc(r.gutscheinCode)}">📋 Kopieren</button></span>`] : null,
    r.gutschriftNo ? ['Gutschrift', `<a href="${esc(docUrl(o, 'gutschrift.html'))}" target="_blank">🧾 ${esc(r.gutschriftNo)}</a> <a href="${esc(docUrl(o, 'gutschrift.pdf'))}" target="_blank" title="Gutschrift als PDF">PDF</a>`] : null,
    r.refundId ? ['PayPal-Erstattung', `<code>${esc(r.refundId)}</code>`] : null,
    r.note && r.status !== 'abgelehnt' ? ['Notiz', esc(r.note)] : null,
  ].filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const again = r.status === 'abgelehnt' || (r.status === 'erledigt' && r.art === 'nachdruck');   // Server erlaubt dann eine neue Reklamation
  const actions = open ? `
      ${['offen', 'ruecksendung'].includes(r.status) ? `<button class="mini" onclick="reklaEingegangen('${id}')">📥 Ware eingegangen</button>` : ''}
      <button class="mini acc" onclick="reklaErledigen('${id}')">✅ ${RK_DONE_LABEL[r.art] || 'Erledigen'}</button>
      <button class="danger mini" onclick="reklaAblehnen('${id}')">✕ Ablehnen</button>
      ${['offen', 'ruecksendung'].includes(r.status) ? `<button class="ghost mini" onclick="reklaZurueck('${id}')">↶ Zurücknehmen</button>` : ''}` :
    (again ? `<button class="ghost mini" onclick="RK_NEW=true;renderDrawer()">+ Neue Reklamation anlegen</button>` : '');
  return head(`<span class="badge rk-${esc(r.status)}">${esc(rkStLabel(r.status))}</span>`) + `
      <div class="stepper">${stepper}</div>
      <dl class="kv" style="margin-top:10px">${kv}</dl>
      ${open ? `<div class="row" style="margin-top:10px">${rkNotifyBox()}</div>` : ''}
      <div class="row" style="margin-top:8px">${actions}</div>
      <div class="row" style="margin-top:10px">
        <span class="muted">Mail „${esc(RK_PHASE_LABEL[phase])}“${sentAt ? ` · ✅ gesendet ${fmtDT(sentAt)}` : ''}</span>
        <button class="ghost mini" onclick="reklaMail('${id}','preview')">👁 Vorschau</button>
        <button class="ghost mini" onclick="reklaMail('${id}','send')">📧 Senden</button>
      </div>
      ${RK_NEW && again ? `<div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)"><b style="font-size:.9rem">Neue Reklamation</b>${reklaForm(o, true)}</div>` : ''}
    </div>`;
}
/** POST /api/admin/reklamation — Fehler lesbar (z. B. PayPal), 404 = Server noch ohne Endpoint */
async function reklaApi(body) {
  const r = await api('/api/admin/reklamation', { method: 'POST', body: JSON.stringify(body) });
  if (r.notReady) { toast('Reklamationen sind auf dem Server noch nicht eingerichtet — bitte später noch einmal versuchen.', 'info', 5000); return null; }
  if (!r.ok) { toast('❌ ' + (r.error || 'Fehler'), 'err', 7000); return null; }
  if (r.info) toast(r.info, 'info', 5000);
  return r;
}
const rkNotify = () => { const el = $('#rk-notify'); return el ? !!el.checked : rkNotifyDefault(); };
async function reklaAnlegen(id) {
  const o = DATA.orders.find((x) => x.orderId === id);
  if (!o) return;
  const grund = $('#rk-grund').value.trim();
  const art = $('input[name="rk-art"]:checked')?.value || 'nachdruck';
  if (!grund) return toast('Bitte einen Grund angeben', 'err');
  if (!REKLA_ART[art]) return toast('Bitte eine Art wählen', 'err');
  const total = reklaMax(o, art);
  const betrag = art === 'nachdruck' ? undefined : euro($('#rk-betrag').value);
  if (betrag !== undefined && total <= 0) return toast(o.invoiceNo ? 'Für diese Bestellung ist noch nichts bezahlt – eine Gutschrift/Erstattung gibt es erst nach Zahlungseingang.' : 'Ohne Rechnung (Kasse nie abgeschlossen) ist nur ein Nachdruck möglich – sonst bitte stornieren.', 'err', 6000);
  if (betrag !== undefined && (betrag <= 0 || betrag > total + 1e-9)) return toast(`Betrag muss zwischen 0,01 € und ${money(total)} (bezahlter Betrag) liegen`, 'err');
  const ruecksendung = !!$('#rk-ruecksendung').checked, notify = rkNotify();
  const iban = art === 'ueberweisung' ? $('#rk-iban').value.trim() : '';
  const what = art === 'nachdruck' ? 'Nachdruck — alle Positionen gehen zurück in die Druckwarteschlange' : `${rkArtLabel(art)} über ${money(betrag)}`;
  if (!confirm(`Reklamation für ${id} anlegen?\n${what}${ruecksendung ? '\nRücksendung der Ware wird erwartet.' : ''}${notify ? '\nDer Kunde wird per E-Mail informiert.' : ''}`)) return;
  const body = { orderId: id, action: 'anlegen', art, grund, ruecksendung, notify };
  if (betrag !== undefined) body.betrag = betrag;
  if (iban) body.iban = iban;
  const r = await reklaApi(body);
  if (!r) return;
  RK_NEW = false;
  // Formular vor dem Neuzeichnen entfernen: seine Felder gälten sonst als Entwurf für die neue Reklamationskarte — dort trägt das
  // Häkchen „Kunde per E-Mail informieren“ dieselbe id, und „aus“ beim Anlegen schaltete die Mail beim Erledigen still ab
  $('#rk-form')?.remove();
  applyOrder(r.order);
  toast(`Reklamation für ${id} angelegt${art === 'nachdruck' ? ' — Positionen wieder in der Druckwarteschlange' : ''}`, 'ok');
}
async function reklaEingegangen(id) {
  const note = prompt('Ware eingegangen — Notiz zum Zustand (optional):', '');
  if (note === null) return;
  const r = await reklaApi({ orderId: id, action: 'eingegangen', note: note.trim(), notify: rkNotify() });
  if (!r) return;
  applyOrder(r.order);
  toast(`${id}: Ware eingegangen`, 'ok');
}
async function reklaErledigen(id) {
  const o = DATA.orders.find((x) => x.orderId === id), r0 = o?.reklamation;
  if (!r0) return;
  const body = { orderId: id, action: 'erledigen', notify: rkNotify() };
  if (r0.art === 'ueberweisung' && !r0.iban) {
    const iban = ($('#rk-iban')?.value || '').trim();
    if (!iban) return toast('Für die Erstattung per Überweisung fehlt die IBAN des Kunden', 'err');
    body.iban = iban;
  }
  const what = { gutschein: `Gutschrift über ${money(r0.betrag)} erstellen und einen Gutschein-Code anlegen`, ueberweisung: `Gutschrift über ${money(r0.betrag)} erstellen — die Überweisung führst du selbst aus`,
    paypal: `${money(r0.betrag)} über PayPal erstatten (Geld geht sofort raus)`, nachdruck: 'Nachdruck als erledigt bestätigen' }[r0.art] || 'Reklamation erledigen';
  if (!confirm(`${id}: ${what}?${body.notify ? '\nDer Kunde wird per E-Mail informiert.' : ''}`)) return;
  const r = await reklaApi(body);
  if (!r) return;
  applyOrder(r.order);
  const rr = r.order.reklamation || {};
  // Neuer Guthaben-Code in die Gutschein-Liste dieses Tabs — sonst fehlt er beim nächsten Speichern der Einstellungen
  if (r.coupon?.code) couponUebernehmen(r.coupon, r.couponRest);
  toast(`${id} erledigt${rr.gutscheinCode ? ` · Gutschein ${rr.gutscheinCode}` : ''}${rr.gutschriftNo ? ` · Gutschrift ${rr.gutschriftNo}` : ''}${rr.refundId ? ' · PayPal erstattet' : ''}`, 'ok', 6000);
}
async function reklaAblehnen(id) {
  const grund = prompt('Reklamation ablehnen — Begründung für den Kunden:', '');
  if (grund === null) return;
  if (!grund.trim()) return toast('Bitte eine Begründung angeben', 'err');
  const r = await reklaApi({ orderId: id, action: 'ablehnen', grund: grund.trim(), notify: rkNotify() });
  if (!r) return;
  applyOrder(r.order);
  toast(`${id}: Reklamation abgelehnt`, 'ok');
}
async function reklaZurueck(id) {
  if (!confirm(`Reklamation zu ${id} zurücknehmen? Sie wird gelöscht, als wäre sie nie angelegt worden.`)) return;
  const r = await reklaApi({ orderId: id, action: 'zuruecknehmen' });
  if (!r) return;
  applyOrder(r.order);
  toast(`${id}: Reklamation zurückgenommen`, 'ok');
}
/** Reklamations-Mail der aktuellen Phase: Vorschau (Dialog mit „Jetzt senden“) oder direkt senden */
async function reklaMail(id, mode) {
  const o = DATA.orders.find((x) => x.orderId === id);
  if (!o?.reklamation) return;
  const phase = reklaPhase(o.reklamation);
  if (mode === 'preview') return mailPreview(id, 'reklamation', { phase });
  if (!confirm(`Reklamations-Mail „${RK_PHASE_LABEL[phase]}“ an ${custEmail(o)} senden?`)) return;
  const r = await api('/api/admin/mail-send', { method: 'POST', body: JSON.stringify({ orderId: id, kind: 'reklamation', phase }) });
  if (r.notReady) return notReady();
  if (!r.ok) return toast(r.error || 'Senden fehlgeschlagen', 'err', 5000);
  toast('E-Mail gesendet', 'ok');
  const rr = await api(`/api/admin/order/${encodeURIComponent(id)}`);   // mailsSent nachladen („✅ gesendet …“)
  if (rr.ok && rr.order) applyOrder(rr.order);
}
/** Text in die Zwischenablage (Fallback execCommand für http://) */
async function copyText(text) {
  let ok = false;
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch { ok = false; }
  if (!ok) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    ($$('dialog[open]').pop() || document.body).appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  toast(ok ? `📋 Kopiert: ${text}` : 'Kopieren nicht möglich — bitte markieren und kopieren', ok ? 'ok' : 'err');
}

// ---------------------------------------------------------------------------
// Widerrufe (elektronische Widerrufsfunktion „Vertrag widerrufen“, Seite /widerruf#widerrufen)
//   GET  /api/admin/widerrufe → { ok, widerrufe: [neueste zuerst] }
//        Eintrag { ref: 'WR-YYMMDD-XXXX', at, orderId, name, email, nachricht, orderMatched, status: 'offen'|'erledigt', notiz }
//   POST /api/admin/widerruf-status { ref, status, notiz } → { ok } — bei zugeordneter Bestellung schreibt der Server auch deren Historie
// Fehlt der Endpoint (404 ohne JSON), bleibt die Karte ausgeblendet; der Bestell-Drawer zeigt dann nur order.widerrufe.
// ---------------------------------------------------------------------------
let WIDERRUFE = null;     // null = nicht geladen bzw. Endpoint fehlt
let WR_ERR = '';          // Ladefehler (Karte zeigt ihn statt der Liste)
let WR_ALL = false;       // erledigte Widerrufe ausgeklappt
let WR_FLASH = '';        // kurz hervorgehobener Eintrag (Sprung aus dem Drawer) — übersteht das Neuladen der Liste
const wrOffen = () => (WIDERRUFE || []).filter((w) => w.status !== 'erledigt');
/** Offene Widerrufe — vor dem ersten Laden die Zahl aus /api/admin/data */
const wrOffenCount = () => (WIDERRUFE ? wrOffen().length : Math.max(0, Math.round(Number(DATA?.widerrufeOffen) || 0)));
/** Erstattung spätestens 14 Tage nach Eingang der Erklärung (§ 355 Abs. 3, § 357 Abs. 1 BGB) — nur, falls das Widerrufsrecht greift */
/** Hat die Bestellung einen noch nicht erledigten Widerruf? (ohne geladene Liste: jeder zählt als offen) */
const orderWrOffen = (o) => orderWiderrufe(o).some((x) => (WIDERRUFE || []).find((y) => y.ref === x.ref)?.status !== 'erledigt');
const wrFrist = (iso) => { const d = new Date(iso); d.setDate(d.getDate() + 14); return d.toISOString(); };
async function loadWiderrufe() {
  let r;
  try { r = await api('/api/admin/widerrufe'); } catch { return; }   // 401 → Login ist schon offen
  if (r.notReady) { WIDERRUFE = null; WR_ERR = ''; }
  else if (!r.ok) WR_ERR = `Widerrufe konnten nicht geladen werden: ${r.error || 'Fehler'}`;
  else { WIDERRUFE = (Array.isArray(r.widerrufe) ? r.widerrufe : []).filter((w) => w && typeof w === 'object' && w.ref); WR_ERR = ''; }
  renderWiderrufe();
  updateCounters();
  renderOrders();            // Badge „↩️ Widerruf“ offen/erledigt in der Liste
  // Status in der Drawer-Karte aktualisieren — nur wenn die offene Bestellung Widerrufe hat (sonst keine Eingaben überschreiben)
  if (CUR && orderWiderrufe(DATA.orders.find((o) => o.orderId === CUR)).length) renderDrawer();
}
/** Bestellbezug eines Widerrufs: Nummer (öffnet den Drawer, wenn bekannt) + „passt“/„passt nicht“ */
function wrBestellung(w) {
  if (!w.orderId) return '<span class="muted">ohne Bestellnummer</span>';
  const o = DATA.orders.find((x) => x.orderId === w.orderId);
  const nr = o ? `<button class="link" onclick="openOrder('${esc(o.orderId)}')">${esc(o.orderId)}</button>` : `<code>${esc(w.orderId)}</code>`;
  const passt = w.orderMatched
    ? '<span class="badge wr-passt" title="Bestellung gefunden und E-Mail stimmt überein — in der Bestellung vermerkt">✓ passt</span>'
    : `<span class="badge wr-nicht" title="${o ? 'Die E-Mail stimmt nicht mit der Bestellung überein' : 'Diese Bestellnummer gibt es nicht'}">✕ passt nicht</span>`;
  return `${nr} ${passt}`;
}
function wrItemHTML(w) {
  const ref = esc(w.ref), done = w.status === 'erledigt';
  const msg = String(w.nachricht || '').trim();
  return `<div class="wr-item ${done ? 'erledigt' : 'offen'}${WR_FLASH === w.ref ? ' flash' : ''}" id="wr-${ref}">
      <div class="wr-head"><span class="badge wr-${done ? 'erledigt' : 'offen'}">${done ? '✓ erledigt' : 'offen'}</span><b class="ref">${ref}</b><span class="muted">${fmtDT(w.at)} Uhr</span>
        ${done ? '' : `<span class="wr-frist" title="Greift das Widerrufsrecht, erstattest du spätestens 14 Tage nach Eingang der Erklärung (§ 357 BGB).">Erstattung ggf. bis ${fmtDate(wrFrist(w.at))}</span>`}</div>
      <div class="wr-who"><b>${esc(w.name)}</b> · <a href="mailto:${esc(w.email)}">${esc(w.email)}</a><br><span class="muted">Bestellung:</span> ${wrBestellung(w)}</div>
      ${msg ? `<div class="wr-msg">${esc(msg)}</div>` : '<p class="muted" style="margin-top:6px;font-size:.8rem">Keine Nachricht.</p>'}
      ${w.bestaetigungGebremst ? '<p class="muted" style="margin-top:6px;font-size:.8rem" title="Schutz vor Mail-Flut: höchstens 3 Bestätigungen je Adresse am Tag und 30 je Stunde">⚠️ Eingangsbestätigung nicht per Mail verschickt (Bremse) – bei Bedarf selbst antworten.</p>' : ''}
      <div class="wr-foot">
        <input type="text" id="wr-notiz-${ref}" data-wr-notiz="${ref}" maxlength="1000" value="${esc(w.notiz || '')}" placeholder="Notiz (nur für dich), z. B. „Antwort geschickt am …“" aria-label="Notiz zu ${ref}">
        <button class="mini ghost" data-wr-ref="${ref}" data-wr-note>💾 Notiz</button>
        ${done ? `<button class="mini ghost" data-wr-ref="${ref}" data-wr-status="offen">↺ Wieder offen</button>` : `<button class="mini acc" data-wr-ref="${ref}" data-wr-status="erledigt">✓ Erledigt</button>`}
      </div>
    </div>`;
}
/** Karte „Widerrufe“ in der Übersicht: offene zuerst (alle), erledigte eingeklappt */
function renderWiderrufe() {
  const card = $('#wr-card');
  if (!card || !DATA) return;
  card.hidden = WIDERRUFE === null && !WR_ERR;
  if (card.hidden) return;
  const offen = wrOffen(), erledigt = (WIDERRUFE || []).filter((w) => w.status === 'erledigt');
  const cnt = $('#wr-count');
  cnt.textContent = offen.length ? `${offen.length} offen` : 'keine offen';
  cnt.className = `badge${offen.length ? ' wr-offen' : ''}`;
  card.classList.toggle('has-open', offen.length > 0);
  if (WR_ERR) { $('#wr-list').innerHTML = `<p class="empty">${esc(WR_ERR)}</p>`; return; }
  const leer = (WIDERRUFE || []).length ? '<p class="empty">Keine offenen Widerrufe.</p>' : '<p class="empty">Noch keine Widerrufe eingegangen.</p>';
  $('#wr-list').innerHTML = (offen.map(wrItemHTML).join('') || leer) +
    (erledigt.length ? `<div class="wr-more">${WR_ALL ? erledigt.map(wrItemHTML).join('') : ''}<button class="link mini" data-wr-toggle>${WR_ALL ? 'Erledigte ausblenden' : `Erledigte zeigen (${erledigt.length})`}</button></div>` : '');
}
/** Status setzen bzw. nur die Notiz speichern (status unverändert) */
async function wrSetStatus(ref, status) {
  const w = (WIDERRUFE || []).find((x) => x.ref === ref);
  if (!w) return;
  status = status || w.status || 'offen';
  const inp = document.getElementById(`wr-notiz-${ref}`);
  const notiz = (inp ? inp.value : String(w.notiz || '')).trim().slice(0, 1000);
  if (status === 'erledigt' && w.status !== 'erledigt' && !confirm(`Widerruf ${ref} von ${w.name} als erledigt markieren?`)) return;
  const r = await api('/api/admin/widerruf-status', { method: 'POST', body: JSON.stringify({ ref, status, notiz }) });
  if (r.notReady) return toast('Widerrufe sind auf dem Server noch nicht eingerichtet.', 'info');
  if (!r.ok) return toast(r.error || 'Fehler', 'err');
  const changed = w.status !== status;
  w.status = status; w.notiz = notiz;
  renderWiderrufe();
  updateCounters();
  renderOrders();
  toast(changed ? `${ref} ${status === 'erledigt' ? 'als erledigt markiert' : 'wieder offen'}` : `Notiz zu ${ref} gespeichert`, 'ok');
  // Zugeordnete Bestellung: der Server vermerkt den Wechsel in ihrer Historie → nachladen (Drawer-Verlauf aktuell)
  if (changed && w.orderMatched && w.orderId && DATA.orders.some((o) => o.orderId === w.orderId)) {
    const rr = await api(`/api/admin/order/${encodeURIComponent(w.orderId)}`);
    if (rr.ok && rr.order) return applyOrder(rr.order);
  }
  if (CUR) renderDrawer();
}
// ---------------------------------------------------------------------------
// Anfragen („Farbe anfragen“ / „Individuelles Angebot“ aus dem Shop, POST /api/anfrage)
//   GET  /api/admin/anfragen → { ok, anfragen: [neueste zuerst] }
//        Eintrag { id: 'AF-YYMMDD-XXXX', at, anlass: 'farbe'|'angebot', farbe: { id, name, schrift? } | null, name, email, nachricht,
//                  benachrichtigen, code, status: 'offen'|'erledigt', erledigtAt }
//   POST /api/admin/anfrage-status { id, status } · POST /api/admin/anfrage-loeschen { id }
// Antworten gehen von Hand per E-Mail (die Meldung an den Shop hat Reply-To = Kundin); der Shop schreibt der Kundschaft nicht selbst.
// ---------------------------------------------------------------------------
let ANFRAGEN = null;      // null = nicht geladen bzw. Endpoint fehlt
let AF_ERR = '';
let AF_ALL = false;       // erledigte Anfragen ausgeklappt
const AF_ANLASS = { farbe: 'Farbe anfragen', angebot: 'Individuelles Angebot', uhren: '⌚ Uhren: Bescheid geben' };   // uhren: Seite /uhren (Coming soon)
const afOffen = () => (ANFRAGEN || []).filter((a) => a.status !== 'erledigt');
/** Offene Anfragen — vor dem ersten Laden die Zahl aus /api/admin/data */
const afOffenCount = () => (ANFRAGEN ? afOffen().length : Math.max(0, Math.round(Number(DATA?.anfragenOffen) || 0)));
async function loadAnfragen() {
  let r;
  try { r = await api('/api/admin/anfragen'); } catch { return; }   // 401 → Login ist schon offen
  if (r.notReady) { ANFRAGEN = null; AF_ERR = 'Anfragen sind auf dem Server noch nicht eingerichtet.'; }
  else if (!r.ok) AF_ERR = `Anfragen konnten nicht geladen werden: ${r.error || 'Fehler'}`;
  else { ANFRAGEN = (Array.isArray(r.anfragen) ? r.anfragen : []).filter((a) => a && typeof a === 'object' && a.id); AF_ERR = ''; }
  renderAnfragen();
  updateCounters();
}
function afItemHTML(a) {
  const id = esc(a.id), done = a.status === 'erledigt';
  const code = String(a.code || '').trim();
  const codeTxt = code.replace(/(.{3})(?=.)/g, '$1-');
  return `<div class="wr-item ${done ? 'erledigt' : 'offen'}" id="af-${id}">
      <div class="wr-head"><span class="badge ${done ? 'wr-erledigt' : 'wr-offen'}">${done ? '✓ erledigt' : 'offen'}</span><b>${esc(AF_ANLASS[a.anlass] || 'Anfrage')}</b>${a.farbe?.name ? `<span>· ${a.farbe.schrift ? 'Schriftfarbe' : 'Farbe'} <b>${esc(a.farbe.name)}</b></span>` : ''}<span class="muted">${fmtDT(a.at)} Uhr</span><span class="muted ref">${id}</span></div>
      <div class="wr-who"><b>${esc(a.name)}</b> · <a href="mailto:${esc(a.email)}">${esc(a.email)}</a>${a.anlass === 'farbe' ? `<br><span class="muted">Benachrichtigen, sobald bestellbar:</span> ${a.benachrichtigen ? '<b>ja</b>' : 'nein'}` : ''}${a.anlass === 'uhren' ? '<br><span class="muted">Möchte Bescheid bekommen, sobald es Uhren gibt.</span>' : ''}${code ? `<br><span class="muted">Design-Code:</span> <a href="/?d=${encodeURIComponent(code)}" target="_blank" rel="noopener">${esc(codeTxt)}</a>` : ''}</div>
      <div class="wr-msg">${esc(String(a.nachricht || '').trim())}</div>
      <div class="wr-foot">
        ${done ? `<button class="mini ghost" data-af-id="${id}" data-af-status="offen">↺ Wieder offen</button>` : `<button class="mini acc" data-af-id="${id}" data-af-status="erledigt">✓ Erledigt</button>`}
        <button class="mini danger" data-af-id="${id}" data-af-del>🗑 Löschen</button>
      </div>
    </div>`;
}
/** Liste „Anfragen“: offene zuerst (neueste oben), erledigte eingeklappt */
function renderAnfragen() {
  const box = $('#anfragen-list');
  if (!box) return;
  if (AF_ERR) { box.innerHTML = `<p class="empty">${esc(AF_ERR)}</p>`; return; }
  if (!ANFRAGEN) { box.innerHTML = '<p class="empty">Lade …</p>'; return; }
  const offen = afOffen(), erledigt = ANFRAGEN.filter((a) => a.status === 'erledigt');
  const leer = ANFRAGEN.length ? '<p class="empty">Keine offenen Anfragen.</p>' : '<p class="empty">Noch keine Anfragen eingegangen.</p>';
  box.innerHTML = (offen.map(afItemMitLampen).join('') || leer) +
    (erledigt.length ? `<div class="wr-more">${AF_ALL ? erledigt.map(afItemMitLampen).join('') : ''}<button class="link mini" data-af-toggle>${AF_ALL ? 'Erledigte ausblenden' : `Erledigte zeigen (${erledigt.length})`}</button></div>` : '');
}
async function afSetStatus(id, status) {
  const a = (ANFRAGEN || []).find((x) => x.id === id);
  if (!a || !['offen', 'erledigt'].includes(status)) return;
  const r = await api('/api/admin/anfrage-status', { method: 'POST', body: JSON.stringify({ id, status }) });
  if (!r.ok) return toast(r.error || 'Fehler', 'err');
  a.status = status; a.erledigtAt = status === 'erledigt' ? new Date().toISOString() : null;
  renderAnfragen(); updateCounters();
  toast(`${id} ${status === 'erledigt' ? 'als erledigt markiert' : 'wieder offen'}`, 'ok');
}
async function afLoeschen(id) {
  const a = (ANFRAGEN || []).find((x) => x.id === id);
  if (!a || !confirm(`Anfrage ${id} von ${a.name} endgültig löschen?`)) return;
  const r = await api('/api/admin/anfrage-loeschen', { method: 'POST', body: JSON.stringify({ id }) });
  if (!r.ok) return toast(r.error || 'Fehler', 'err');
  ANFRAGEN = ANFRAGEN.filter((x) => x.id !== id);
  renderAnfragen(); updateCounters();
  toast(`Anfrage ${id} gelöscht`, 'ok');
}
/** Aus dem Drawer zum Eintrag in der Übersicht springen (erledigte dafür ausklappen) */
function wrGoto(ref) {
  const w = (WIDERRUFE || []).find((x) => x.ref === ref);
  if (w?.status === 'erledigt') WR_ALL = true;
  WR_FLASH = ref;
  closeOrder();
  show('dash');
  renderWiderrufe();
  document.getElementById(`wr-${ref}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  setTimeout(() => { WR_FLASH = ''; document.getElementById(`wr-${ref}`)?.classList.remove('flash'); }, 1800);
}
/** Karte „Widerruf eingegangen am …“ oben im Bestell-Drawer (order.widerrufe); Status, Nachricht und Notiz aus der Widerrufsliste */
function widerrufCard(o) {
  const list = orderWiderrufe(o);
  if (!list.length) return '';
  return `<div class="sect">${list.map((x) => {
    const w = (WIDERRUFE || []).find((y) => y.ref === x.ref);
    const done = w?.status === 'erledigt', ref = esc(x.ref);
    const msg = String(w?.nachricht || '').trim();
    return `<div class="wr-alert${done ? ' erledigt' : ''}">
        <h3>↩️ Widerruf eingegangen am ${fmtDT(x.at)} Uhr <span class="badge">${ref}</span>${w ? ` <span class="badge wr-${done ? 'erledigt' : 'offen'}">${done ? '✓ erledigt' : 'offen'}</span>` : ''}</h3>
        <p class="muted">Über „Vertrag widerrufen“ auf der Widerrufsseite — die E-Mail passt zu dieser Bestellung. Die Eingangsbestätigung ging automatisch raus.${done ? '' : ` Greift das Widerrufsrecht, erstattest du bis ${fmtDate(wrFrist(x.at))}.`}</p>
        ${msg ? `<div class="wr-msg">${esc(msg)}</div>` : ''}
        ${w?.notiz ? `<p style="margin-top:6px;font-size:.82rem">📝 ${esc(w.notiz)}</p>` : ''}
        ${w ? `<div class="row" style="margin-top:10px">${done ? `<button class="mini ghost" data-wr-ref="${ref}" data-wr-status="offen">↺ Wieder offen</button>` : `<button class="mini acc" data-wr-ref="${ref}" data-wr-status="erledigt">✓ Erledigt</button>`}<button class="mini ghost" data-wr-goto="${ref}">Zur Übersicht &amp; Notiz</button></div>` : ''}
      </div>`;
  }).join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Galerie-Entwürfe („Entwürfe zum Nachbestellen“ im Shop, server.js Abschnitt „Entwürfe-Galerie“)
//   GET  /api/admin/galerie → { ok, eintraege: [{ id, code, titel, beschreibung, alias, ownerUserId, status, ablehnGrund, hervorgehoben, sort, bild,
//        bildAt, bildUrl (null = kein Bild → nicht freigebbar), ki, likes, bestellt, createdAt, freigegebenAt, konto: { name, email, bestaetigt }
//        | { geloescht } | null, config (config.text = Gravur, wird öffentlich), teilenUrl, gleich: [{ id, titel, status, wer }], gleicheForm (andere
//        Farbe, sonst gleich) }], bilder: [Pfade] }
//   POST /api/admin/galerie { id, aktion: freigeben | ablehnen (grund) | verstecken | bearbeiten (titel, beschreibung, alias, bild: null = eigenes
//        Bild | '#code' = Vorschaubild des Codes übernehmen | Pfad, sort, hervorgehoben, label = Badge der Karte auf der Desktop-Startseite, '' = keins) | loeschen } · POST /api/admin/galerie-neu { code, titel, beschreibung, bild }
// Texte aus Kundenkonten (Titel, Beschreibung, Anzeigename, Konto) nur maskiert; Aktionen über data-Attribute (eigener Klick-Hörer unten).
// ---------------------------------------------------------------------------
let GALERIE = null;       // null = nicht geladen
let GA_BILDER = [];       // wählbare Bilder (Formenkarten, Fotos der Foto-Galerie)
let GA_ERR = '';
let GA_FILTER = 'wartet';
let GA_OFFEN = { id: '', was: '' };   // geöffnetes Formular: was = 'ablehnen' | 'verstecken' | 'loeschen' | 'bearbeiten'
// Einschränkung eines Kunden-Entwurfs nur mit Grund — er geht per Mail an die Einreicherin (/mitmachen § 7, Art. 17 DSA; Server prüft ebenso)
const GA_GRUND = {
  ablehnen: { knopf: '✖ Ablehnen und Mail senden', erfolg: 'abgelehnt' },
  verstecken: { knopf: '🙈 Verstecken und Mail senden', erfolg: 'versteckt' },
  loeschen: { knopf: '🗑 Endgültig löschen und Mail senden', erfolg: 'gelöscht', hinweis: 'Löschen ist endgültig: Herzen gehen verloren, Bestellungen bleiben. ' },
};
/** Braucht diese Aktion an diesem Eintrag einen Grund (Kunden-Entwurf; Löschen einer schon abgelehnten Einreichung nicht — sie hat ihren Grund) */
const gaMitGrund = (e, akt) => !!e?.ownerUserId && (akt === 'ablehnen' || (akt === 'verstecken' && e.status !== 'versteckt') || (akt === 'loeschen' && e.status !== 'abgelehnt'));
const GA_STATUS = { wartet: 'Wartet', frei: 'Freigegeben', versteckt: 'Versteckt', abgelehnt: 'Abgelehnt' };
const gaWartet = () => (GALERIE || []).filter((e) => e.status === 'wartet').length;
const gaCode = (c) => String(c || '').replace(/(.{3})(?=.)/g, '$1-');
const gaBildName = (p) => String(p).replace(/^\/img\/(studio|gallery)\//, '').replace(/-700\.webp$/, '');
async function loadGalerieAdmin() {
  let r;
  try { r = await api('/api/admin/galerie'); } catch { return; }   // 401 → Login ist schon offen
  if (r.notReady) { GALERIE = null; GA_ERR = 'Die Galerie ist auf dem Server noch nicht eingerichtet.'; }
  else if (!r.ok) GA_ERR = `Galerie-Entwürfe konnten nicht geladen werden: ${r.error || 'Fehler'}`;
  else { GALERIE = (Array.isArray(r.eintraege) ? r.eintraege : []).filter((e) => e && e.id); GA_BILDER = Array.isArray(r.bilder) ? r.bilder : []; GA_ERR = ''; }
  if (GALERIE && GA_FILTER === 'wartet' && !gaWartet()) GA_FILTER = 'alle';
  renderGalerieAdmin();
}
/** Bildauswahl: e = Eintrag (Bearbeiten: „Eigenes Bild“ bzw. „kein Bild“ und „Vorschaubild des Codes übernehmen“), ohne e = neuer Shop-Entwurf */
// Freigegeben ohne eigenes Bild: keine Option „— noch kein Bild —“ (der Server lehnt ein Speichern ohne Bild ab — freigegeben heißt mit Bild)
const gaBildOptionen = (wahl, e = null) => (e
  ? [...(e.bildAt || e.status !== 'frei' || !wahl ? [`<option value=""${!wahl ? ' selected' : ''}>${e.bildAt ? 'Eigenes Bild des Entwurfs' : '— noch kein Bild —'}</option>`] : []), '<option value="#code">Vorschaubild des Design-Codes übernehmen (Kopie)</option>']
  : ['<option value="" selected>Vorschaubild des Design-Codes (Kopie)</option>'])
  .concat(GA_BILDER.map((p) => `<option value="${esc(p)}"${p === wahl ? ' selected' : ''}>${p.startsWith('/img/gallery/') ? 'Foto' : 'Formenkarte'}: ${esc(gaBildName(p))}</option>`)).join('');
function gaItemHTML(e) {
  const id = esc(e.id), k = e.konto;
  const wer = !e.ownerUserId ? '<b>formsam-Entwurf</b>' : k?.geloescht ? `<b>${esc(e.alias || '')}</b> <span class="muted">(Konto gelöscht)</span>`
    : `<b>${esc(e.alias || '')}</b> <span class="muted">· Konto ${esc(k?.name || '')} · </span>${k?.email ? `<a href="mailto:${esc(k.email)}">${esc(k.email)}</a>` : ''}${k && !k.bestaetigt ? ' <span class="muted">(unbestätigt)</span>' : ''}`;
  const offen = GA_OFFEN.id === e.id ? GA_OFFEN.was : '';
  const formular = GA_GRUND[offen]
    ? `<div class="ga-form"><label class="wide">${esc(GA_GRUND[offen].hinweis || '')}Grund (geht mit Verweis auf /mitmachen § 7 per Mail an die Einreicherin – konkret, z. B. welcher Teil gegen welche Regel verstößt) <input type="text" id="ga-grund-${id}" maxlength="300" placeholder="z. B. Titel enthält einen Markennamen"></label>
        <div class="row"><button class="mini danger" data-ga-id="${id}" data-ga-akt="${offen}-senden">${GA_GRUND[offen].knopf}</button><button class="mini ghost" data-ga-id="${id}" data-ga-akt="zu">Abbrechen</button></div></div>`
    : offen === 'bearbeiten'
      ? `<div class="ga-form">
          <label>Titel <input type="text" id="ga-t-${id}" maxlength="60" value="${esc(e.titel)}"></label>
          ${e.ownerUserId ? `<label>Anzeigename <input type="text" id="ga-a-${id}" maxlength="30" value="${esc(e.alias || '')}"></label>` : ''}
          <label>Reihenfolge <input type="number" id="ga-s-${id}" min="-999" max="999" step="1" value="${Number(e.sort) || 0}"></label>
          <label>Bild <select id="ga-b-${id}">${gaBildOptionen(e.bild, e)}</select></label>
          <label>Label auf der Startseite <small>optional, z. B. „Signature“ – nur, wenn es stimmt („Bestseller“ und „Neu“ setzt der Shop selbst)</small><input type="text" id="ga-l-${id}" maxlength="24" value="${esc(e.label || '')}"></label>
          <label class="wide">Beschreibung <input type="text" id="ga-d-${id}" maxlength="200" value="${esc(e.beschreibung || '')}"></label>
          <div class="row wide"><button class="mini acc" data-ga-id="${id}" data-ga-akt="speichern">💾 Speichern</button><button class="mini ghost" data-ga-id="${id}" data-ga-akt="zu">Abbrechen</button></div></div>`
      : '';
  // Gravur wird mit dem Entwurf öffentlich (Namen/Daten Dritter → ablehnen); gleiche Vase in einem anderen Eintrag (fremdes Design?)
  const gravur = String(e.config?.text ?? '').trim();
  const gleich = (Array.isArray(e.gleich) ? e.gleich : []).map((x) => `„${esc(x.titel)}“ (${esc(x.wer)}, ${esc(GA_STATUS[x.status] || x.status)})`).join(', ');
  const gleicheForm = (Array.isArray(e.gleicheForm) ? e.gleicheForm : []).map((x) => `„${esc(x.titel)}“ (${esc(x.wer)}, ${esc(GA_STATUS[x.status] || x.status)})`).join(', ');
  // Merkmale zum Abgleich mit dem Bild (das eigene Bild kommt aus dem Browser der Einreicherin und kann etwas anderes zeigen)
  const c = e.config || {};
  const farbe = (colors || []).find((x) => x.id === c.color)?.name || c.color || '';
  const merkmale = [PRESETS[c.preset] || c.preset, PATTERNS[c.pattern] || c.pattern, c.height ? `${String(Math.round(c.height) / 10).replace('.', ',')}\u00a0cm` : '', farbe].filter(Boolean).map(esc).join(' · ');
  return `<div class="wr-item ga-item ${esc(e.status)}" id="ga-${id}">
      ${e.bildUrl ? `<img src="${esc(e.bildUrl)}" alt="" loading="lazy">` : '<div class="ga-ohne-bild">⚠️ kein Bild</div>'}
      <div>
        <div class="wr-head"><span class="badge ga-${esc(e.status)}">${esc(GA_STATUS[e.status] || e.status)}</span>${e.hervorgehoben ? '<span class="badge">★ hervorgehoben</span>' : ''}${e.label ? `<span class="badge">🏷 ${esc(e.label)}</span>` : ''}<b>${esc(e.titel)}</b>
          <span class="muted">· ♥ ${Number(e.likes) || 0} · ${Number(e.bestellt) || 0}× bestellt · Reihenfolge ${Number(e.sort) || 0}</span><span class="muted ref">${id}</span></div>
        <div class="wr-who">${wer}<br><span class="muted">Design-Code:</span> <a href="/?d=${encodeURIComponent(e.code)}" target="_blank" rel="noopener">${esc(gaCode(e.code))}</a>
          · <span class="muted">eingereicht ${fmtDT(e.createdAt)}${e.freigegebenAt ? ` · freigegeben ${fmtDT(e.freigegebenAt)}` : ''}</span>${e.ki ? ' · <span class="muted">Bild: KI-Inszenierung</span>' : ''}
          ${e.status === 'frei' ? ` · <a href="${esc(e.teilenUrl)}" target="_blank" rel="noopener">Teilen-Seite</a>` : ''}</div>
        ${merkmale ? `<div class="ga-merkmale"><b>${merkmale}</b>${e.ownerUserId && e.bildAt && !e.bild ? ' <span class="muted">– das Bild stammt aus dem Browser der Einreicherin: bitte mit dem Design vergleichen (Design-Code öffnen)</span>' : ''}</div>` : ''}
        ${e.beschreibung ? `<div class="wr-msg">${esc(e.beschreibung)}</div>` : ''}
        ${gravur ? `<div class="ga-gravur${e.status === 'wartet' ? ' pruefen' : ''}">✒️ Gravur (wird öffentlich gezeigt und mitbestellt): <b>„${esc(gravur)}“</b>${e.status === 'wartet' ? ' – vor der Freigabe prüfen: nur allgemeine Texte, keine Namen, Datumsangaben, Kontaktangaben, Werbung oder Botschaften an bestimmte Personen (/mitmachen § 7)' : ''}</div>` : ''}
        ${!e.bildUrl ? '<div class="ga-warn">⚠️ Noch kein Bild – vor der Freigabe unter „Bearbeiten“ eines wählen oder das Vorschaubild des Design-Codes übernehmen.</div>' : ''}
        ${gleich ? `<div class="ga-warn">⚠️ Gleicher Entwurf wie ${gleich} – ein Design steht nur einmal in der Galerie; ist es ein fremdes Design, ablehnen.</div>` : ''}
        ${gleicheForm ? `<div class="ga-warn">⚠️ Gleiche Form wie ${gleicheForm}, nur in anderer Farbe – ein bloß umgefärbter fremder oder formsam-Entwurf ist kein eigener Entwurf (ablehnen).</div>` : ''}
        ${(e.status === 'abgelehnt' || e.status === 'versteckt') && e.ablehnGrund ? `<p class="muted" style="margin-top:6px;font-size:.82rem">${e.status === 'abgelehnt' ? 'Abgelehnt' : 'Versteckt'}: ${esc(e.ablehnGrund)}</p>` : ''}
        <div class="wr-foot">
          ${e.status !== 'frei' ? `<button class="mini acc" data-ga-id="${id}" data-ga-akt="freigeben"${e.bildUrl ? '' : ' disabled title="Erst ein Bild wählen (Bearbeiten)"'}>✓ ${e.status === 'versteckt' ? 'Wieder zeigen' : 'Freigeben'}</button>` : `<button class="mini ghost" data-ga-id="${id}" data-ga-akt="verstecken">🙈 Verstecken</button>`}
          ${e.ownerUserId && e.status !== 'abgelehnt' ? `<button class="mini ghost" data-ga-id="${id}" data-ga-akt="ablehnen">✖ Ablehnen …</button>` : ''}
          <button class="mini ghost" data-ga-id="${id}" data-ga-akt="hervorheben">${e.hervorgehoben ? '☆ Nicht mehr hervorheben' : '★ Hervorheben'}</button>
          <button class="mini ghost" data-ga-id="${id}" data-ga-akt="bearbeiten">✎ Bearbeiten</button>
          <button class="mini danger" data-ga-id="${id}" data-ga-akt="loeschen">🗑 Löschen</button>
        </div>
        ${formular}
      </div>
    </div>`;
}
function renderGalerieAdmin() {
  const cnt = $('#nav-cnt-galerie');
  if (cnt) cnt.textContent = gaWartet() || '';
  const box = $('#ga-list');
  if (!box) return;
  const sel = $('#ga-neu-bild');
  if (sel && GALERIE) { const w = sel.value; sel.innerHTML = gaBildOptionen(w); sel.value = w || ''; }
  if (GA_ERR) { box.innerHTML = `<p class="empty">${esc(GA_ERR)}</p>`; return; }
  if (!GALERIE) { box.innerHTML = '<p class="empty">Lade …</p>'; return; }
  const zahl = (s) => GALERIE.filter((e) => s === 'alle' || e.status === s).length;
  $('#ga-filter').innerHTML = ['wartet', 'frei', 'versteckt', 'abgelehnt', 'alle'].map((s) =>
    `<button class="chip${GA_FILTER === s ? ' on' : ''}" data-ga-filter="${s}">${s === 'alle' ? 'Alle' : GA_STATUS[s]} (${zahl(s)})</button>`).join('');
  const liste = GALERIE.filter((e) => GA_FILTER === 'alle' || e.status === GA_FILTER);
  box.innerHTML = liste.map(gaItemHTML).join('') || `<p class="empty">${GA_FILTER === 'wartet' ? 'Nichts wartet auf Freigabe.' : 'Keine Einträge.'}</p>`;
}
async function gaAktion(id, aktion, extra = {}) {
  const r = await api('/api/admin/galerie', { method: 'POST', body: JSON.stringify({ id, aktion, ...extra }) });
  if (!r.ok) { toast(r.error || 'Fehler', 'err'); return false; }
  if (r.geloescht) GALERIE = GALERIE.filter((x) => x.id !== id);
  else GALERIE = GALERIE.map((x) => (x.id === id ? r.eintrag : x));
  GA_OFFEN = { id: '', was: '' };
  renderGalerieAdmin();
  return true;
}
async function gaKlick(id, akt) {
  const e = (GALERIE || []).find((x) => x.id === id);
  if (!e) return;
  if (akt === 'zu') { GA_OFFEN = { id: '', was: '' }; return renderGalerieAdmin(); }
  // Ablehnen sowie Verstecken/Löschen eines Kunden-Entwurfs: erst das Formular mit dem Grund (gaMitGrund), gesendet über „…-senden“
  if (akt === 'bearbeiten' || GA_GRUND[akt] && gaMitGrund(e, akt)) { GA_OFFEN = { id, was: akt }; renderGalerieAdmin(); return $(`#${akt === 'bearbeiten' ? 'ga-t' : 'ga-grund'}-${CSS.escape(id)}`)?.focus(); }
  if (akt === 'freigeben') { if (await gaAktion(id, 'freigeben')) toast(`„${e.titel}“ ist in der Galerie${e.ownerUserId && e.status === 'wartet' ? ' – Mail an die Einreicherin ist unterwegs' : ''}`, 'ok'); return; }
  if (akt === 'verstecken') { if (await gaAktion(id, 'verstecken')) toast(`„${e.titel}“ ist versteckt`, 'ok'); return; }
  if (akt === 'hervorheben') { if (await gaAktion(id, 'bearbeiten', { hervorgehoben: !e.hervorgehoben })) toast(e.hervorgehoben ? 'Nicht mehr hervorgehoben' : 'Hervorgehoben – steht im Shop vorn', 'ok'); return; }
  const senden = /^(ablehnen|verstecken|loeschen)-senden$/.exec(akt)?.[1];
  if (senden) {
    const grund = $(`#ga-grund-${CSS.escape(id)}`)?.value.trim() || '';
    if (grund.length < 3) { toast('Bitte einen Grund angeben (mindestens 3 Zeichen) – er geht per Mail an die Einreicherin.', 'err'); return; }
    if (await gaAktion(id, senden, { grund })) toast(`„${e.titel}“ ${GA_GRUND[senden].erfolg} – Mail ist unterwegs`, 'ok');
    return;
  }
  if (akt === 'speichern') {
    const v = (k) => $(`#ga-${k}-${CSS.escape(id)}`);
    const werte = { titel: v('t').value, beschreibung: v('d').value, sort: Number(v('s').value), bild: v('b').value || null, ...(v('a') ? { alias: v('a').value } : {}), ...(v('l') ? { label: v('l').value } : {}) };
    if (await gaAktion(id, 'bearbeiten', werte)) toast('Gespeichert', 'ok');
    return;
  }
  if (akt === 'loeschen') {
    if (!confirm(`„${e.titel}“ endgültig aus der Galerie löschen? Herzen gehen verloren, Bestellungen bleiben.`)) return;
    if (await gaAktion(id, 'loeschen')) toast('Gelöscht', 'ok');
  }
}
async function galerieNeu() {
  const code = $('#ga-neu-code').value.trim(), titel = $('#ga-neu-titel').value.trim();
  if (!code || titel.length < 2) return toast('Bitte Design-Code und Titel (mindestens 2 Zeichen) eintragen', 'err');
  const r = await api('/api/admin/galerie-neu', { method: 'POST', body: JSON.stringify({ code, titel, beschreibung: $('#ga-neu-beschr').value.trim(), bild: $('#ga-neu-bild').value || null }) });
  if (!r.ok) return toast(r.error || 'Fehler', 'err');
  for (const id of ['#ga-neu-code', '#ga-neu-titel', '#ga-neu-beschr']) $(id).value = '';
  GALERIE = [r.eintrag, ...(GALERIE || [])];
  GA_FILTER = 'frei';
  renderGalerieAdmin();
  toast(`„${r.eintrag.titel}“ steht jetzt in der Galerie`, 'ok');
}
document.addEventListener('click', (ev) => {
  const f = ev.target.closest?.('[data-ga-filter]');
  if (f) { GA_FILTER = f.dataset.gaFilter; GA_OFFEN = { id: '', was: '' }; return renderGalerieAdmin(); }
  const b = ev.target.closest?.('[data-ga-id]');
  if (b) gaKlick(b.dataset.gaId, b.dataset.gaAkt);
});

// ---------------------------------------------------------------------------
// Druckwarteschlange
// ---------------------------------------------------------------------------
function renderPrint() {
  const items = queueItems();
  const groups = {};
  for (const it of items) {
    const c = lineColor(it.l);
    const k = c.id || c.name;
    (groups[k] ||= { color: c, items: [], qty: 0, minutes: 0, grams: 0 });
    const e = estimate(it.l);
    groups[k].items.push(it); groups[k].qty += it.l.qty; groups[k].minutes += e.minutes; groups[k].grams += e.grams;
  }
  const tot = Object.values(groups).reduce((a, g) => ({ qty: a.qty + g.qty, minutes: a.minutes + g.minutes, grams: a.grams + g.grams }), { qty: 0, minutes: 0, grams: 0 });
  const pqAnzahl = (n, eins, mehr) => `${n} ${n === 1 ? eins : mehr}`;   // „1 Position aus 1 Bestellung“
  $('#pq-head').innerHTML = `<span><b>${tot.qty}</b> Stücke offen</span><span class="muted">·</span><span>≈ <b>${fmtDur(tot.minutes)}</b> Druckzeit</span><span class="muted">·</span><span>≈ <b>${Math.round(tot.grams)} g</b> Filament</span><span class="muted right">${pqAnzahl(items.length, 'Position', 'Positionen')} aus ${pqAnzahl(new Set(items.map((i) => i.o.orderId)).size, 'Bestellung', 'Bestellungen')}</span>`;
  const keys = Object.keys(groups).sort((a, b) => groups[b].qty - groups[a].qty);
  if (pqColor && !groups[pqColor]) pqColor = '';
  // Der Farbschlüssel kann aus Kundendaten stammen (Fallback in lineColor) → nur als data-Attribut, Klick per Delegation
  $('#pq-filter').innerHTML = [`<button class="chip ${!pqColor ? 'on' : ''}" data-pq="">Alle Farben<span class="n">${tot.qty}</span></button>`,
    ...keys.map((k) => `<button class="chip ${pqColor === k ? 'on' : ''}" data-pq="${esc(k)}"><span class="sw sm" style="background:${esc(groups[k].color.hex)};margin-right:6px"></span>${esc(groups[k].color.name)}<span class="n">${groups[k].qty}</span></button>`)].join('');
  const itemHTML = (it, showState = true) => {
    const { o, l, i } = it, pr = l.print || { status: 'offen' }, tc = textColorOf(l), g = gravurText(l), e = estimate(l);
    return `<div class="pq-item">
      <div class="q">${l.qty}×</div>
      <div class="t"><b>${esc(lineTitle(l))} <button class="link" style="font-size:.8rem" onclick="openOrder('${esc(o.orderId)}')">${esc(o.orderId)}</button></b>
        ${esc(lineMeta(l))} · ≈ ${fmtDur(e.minutes)} / ${Math.round(e.grams)} g<br>
        <small>${esc(custName(o))}${g ? ` · ✒️ ${esc(g)}` : ''}${tc ? ` <span class="sw sm" style="background:${esc(tc.hex)}"></span>` : ''}${pr.startedAt ? ` · Start ${fmtDT(pr.startedAt)}` : ''}${pr.doneAt ? ` · fertig ${fmtDT(pr.doneAt)}` : ''}</small></div>
      <div class="a">${fileLink(o, l, i)}
        ${showState ? `<span class="badge pr-${esc(pr.status)}">${{ offen: '⏳ offen', druckt: '🔥 druckt', fertig: '✅ fertig' }[pr.status]}</span>` : ''}
        ${pr.status === 'offen' ? `<button class="mini" onclick="linePrint('${esc(o.orderId)}',${i},'druckt')">▶ Start</button>` : ''}
        ${pr.status !== 'fertig' ? `<button class="mini acc" onclick="linePrint('${esc(o.orderId)}',${i},'fertig')">✓ Fertig</button>` : `<button class="mini ghost" onclick="linePrint('${esc(o.orderId)}',${i},'offen')">↺</button>`}
      </div></div>`;
  };
  $('#pq-groups').innerHTML = keys.filter((k) => !pqColor || k === pqColor).map((k) => {
    const g = groups[k];
    return `<div class="card pq-group" style="--c:${esc(g.color.hex)}"><h2><span class="sw" style="background:${esc(g.color.hex)}"></span>${esc(g.color.name)}${g.color.finish && g.color.finish !== 'matt' ? ` <small>${esc(FINISHES[g.color.finish] || '')}</small>` : ''}
      <span class="meta">${g.qty} Stück · ≈ ${fmtDur(g.minutes)} · ≈ ${Math.round(g.grams)} g${g.color.stock ? ` · Bestand ${esc(g.color.stock)} g${g.grams > g.color.stock ? ' ⚠️ reicht nicht' : ''}` : ''}</span></h2>
      ${g.items.map((it) => itemHTML(it)).join('')}</div>`;
  }).join('') || '<div class="card"><p class="empty">🎉 Nichts zu drucken — alle bezahlten Bestellungen sind fertig.</p></div>';

  const printing = [];
  const done = [];
  for (const o of DATA.orders) (o.lines || []).forEach((l, i) => {
    if (l.print?.status === 'druckt') printing.push({ o, l, i });
    if (l.print?.status === 'fertig') done.push({ o, l, i });
  });
  done.sort((a, b) => new Date(b.l.print.doneAt || 0) - new Date(a.l.print.doneAt || 0));
  $('#pq-printing').innerHTML = printing.map((it) => itemHTML(it, false)).join('') || '<p class="empty">Gerade läuft kein Druck.</p>';
  $('#pq-done').innerHTML = done.slice(0, 10).map((it) => itemHTML(it, false)).join('') || '<p class="empty">Noch nichts gedruckt.</p>';
}

// ---------------------------------------------------------------------------
// Kunden
// ---------------------------------------------------------------------------
function renderCustomers() {
  const m = {};
  for (const u of USERS) {
    m[u.email] = { id: u.id, name: u.name, email: u.email, city: u.address?.city || '', orders: 0, rev: 0, last: null, account: true, since: u.createdAt,
      verified: !!u.emailVerifiedAt, empf: u.empfehlung || null };
  }
  for (const o of DATA.orders) {
    const e = custEmail(o);
    if (!e) continue;
    const c = (m[e] ||= { name: custName(o), email: e, city: '', orders: 0, rev: 0, last: null, account: false });
    c.orders++;
    c.rev += umsatz(o);   // wie „Umsatz gesamt“: nur mit Rechnung, abzüglich Gutschriften
    if (!c.last || o.createdAt > c.last) { c.last = o.createdAt; if (o.customer?.city) c.city = o.customer.city; if (!c.account) c.name = custName(o); }
  }
  const list = Object.values(m).sort((a, b) => (b.last || b.since || '').localeCompare(a.last || a.since || ''));
  $('#customers-table').innerHTML = `<thead><tr><th>Kunde</th><th>Ort</th><th class="num">Bestellungen</th><th class="num">Umsatz</th><th>Letzte Bestellung</th><th>Konto</th></tr></thead><tbody>` +
    list.map((c) => `<tr class="click" data-email="${esc(c.email)}">
      <td data-l="Kunde"><b>${esc(c.name)}</b><br><a href="mailto:${esc(c.email)}" onclick="event.stopPropagation()">${esc(c.email)}</a></td>
      <td data-l="Ort">${esc(c.city || '—')}</td>
      <td data-l="Bestellungen" class="num">${c.orders}</td>
      <td data-l="Umsatz" class="num">${money(c.rev)}</td>
      <td data-l="Zuletzt">${c.last ? fmtDate(c.last) : '—'}</td>
      <td data-l="Konto">${c.account ? `<span class="badge">👤 Konto</span> <button class="ghost mini" data-user-export="${esc(c.id)}" title="Alle Daten zu diesem Konto als JSON herunterladen (Datenauskunft)">JSON</button> <button class="ghost mini del" data-user-del="${esc(c.id)}" title="Konto löschen – Bestellungen bleiben (Aufbewahrungspflicht), aber ohne Kontobezug">🗑</button>${kundeEmpfHTML(c)}` : '<span class="muted">Gast</span>'}</td>
    </tr>`).join('') + '</tbody>';
}
/**
 * Empfehlungsprogramm in der Kunden-Liste: Badge „🤝 Partner“ (freigeschaltet) bzw. „nimmt teil“; der Inhaber schaltet direkt hier frei
 * oder ändert (Dialog aus js/admin/empfehlung.js, data-empf-frei — Klick vor dem Zeilenklick [data-email]). Unbestätigte Adresse: Knopf
 * gesperrt mit Grund. Rolle Admin sieht nur das Badge.
 */
function kundeEmpfHTML(c) {
  const e = c.empf;
  // gesperrt zuerst: eine gesperrte Partnerin hat keinen gültigen Link/Code (erst entsperren, Admin → Empfehlungen)
  const badge = e?.gesperrt ? ` <span class="badge wr-nicht" title="Empfehlungsprogramm: gesperrt${e.partner ? ' – freigeschaltet, Link und Code gelten bis zum Entsperren nicht' : ''}">🤝 gesperrt</span>`
    : e?.partner ? ' <span class="badge ga-frei" title="Persönlicher Link und Code (Admin → Empfehlungen)">🤝 Partner</span>'
      : e?.aktiv ? ' <span class="badge" title="Empfehlungsprogramm: Provision auf eigene Galerie-Entwürfe, kein persönlicher Link">🤝 nimmt teil</span>' : '';
  if (!istInhaber() || typeof empfPartnerOeffnen !== 'function' || e?.gesperrt) return badge;
  if (e?.partner) return `${badge} <button class="ghost mini" data-empf-frei="${esc(c.id)}" title="Code, Rabatt, Satz ändern">Ändern</button>`;
  return `${badge} <button class="ghost mini" data-empf-frei="${esc(c.id)}"${c.verified ? ' title="Persönlichen Empfehlungslink und Code vergeben"' : ' disabled title="E-Mail-Adresse nicht bestätigt"'}>🤝 Freischalten</button>`;
}
/** Datenauskunft zu einem Kundenkonto als JSON-Datei (Konto, Anmeldungen, Bestellungen, Widerrufe, Mails) */
async function userExport(id) {
  let r;
  try { r = await fetch(`/api/admin/user-export?id=${encodeURIComponent(id)}`, { headers: { 'x-admin-key': KEY() } }); } catch {
    return toast(`${KEINE_VERBINDUNG} – keine Datei gespeichert.`, 'err', 6000);
  }
  if (r.status === 401) { setKey(''); return showLogin('auth'); }
  if (istWartung(r)) return toast(`${wartungFehler(false)} Keine Datei gespeichert.`, 'err', 8000);
  if (r.ok && !/json/i.test(r.headers.get('content-type') || '')) return toast(`Export fehlgeschlagen (${r.status}) – keine Datei gespeichert.`, 'err');
  if (!r.ok) return toast((await r.json().catch(() => null))?.error || `Export fehlgeschlagen (${r.status})`, 'err');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = `formsam-konto-${String(id).slice(0, 8)}.json`;
  a.click();
  toast('Datenexport heruntergeladen', 'ok');
}
/** Kundenkonto löschen (Konto + Anmeldungen) — Bestellungen bleiben wegen der Aufbewahrungspflicht, verlieren aber den Kontobezug */
async function userDelete(id) {
  const u = USERS.find((x) => x.id === id);
  if (!u || !confirm(`Kundenkonto „${u.name}“ (${u.email}) endgültig löschen?\n\nBestellungen und Rechnungen bleiben wegen der Aufbewahrungspflicht erhalten, aber ohne Verbindung zum Konto.`)) return;
  const r = await api('/api/admin/user-delete', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => null);
  if (!r?.ok) return toast(r?.error || 'Löschen fehlgeschlagen', 'err');
  USERS = USERS.filter((x) => x.id !== id);
  for (const o of DATA.orders) if (o.userId === id) o.userId = null;
  renderCustomers();
  updateCounters();
  toast(`Konto gelöscht${r.bestellungen ? ` – ${r.bestellungen} Bestellung(en) bleiben ohne Kontobezug` : ''}`, 'ok');
}

// ---------------------------------------------------------------------------
// Farben (Filament-Verwaltung)
// ---------------------------------------------------------------------------
function renderColors() {
  // Platzhalter im Feld „Lieferzeit“: die allgemeine Lieferzeit (Firma → Shop-Angaben; auch ungespeichert, wie sie gerade im Formular steht)
  const allgLz = String($('#sh-lieferzeit')?.value || DATA?.settings?.shop?.lieferzeit || '').trim() || '5–8 Werktage';
  const need = {};
  for (const it of queueItems()) { const c = lineColor(it.l); need[c.id || c.name] = (need[c.id || c.name] || 0) + estimate(it.l).grams; }
  const maxNeed = Math.max(1, ...Object.values(need));
  $('#colors-list').innerHTML = colors.map((c, i) => {
    const n = need[c.id] || need[c.name] || 0;
    const over = c.stock && n > c.stock;
    return `<div class="color-row">
      <label class="f-sw"><span class="sw" style="background:${cssHex(c.hex)}"></span><input type="color" value="${esc(c.hex)}" onchange="colors[${i}].hex=this.value;renderColors()" title="${esc(c.hex)}">${plusBadge(c.aufpreis)}</label>
      <label>Name<input type="text" value="${esc(c.name)}" onchange="colors[${i}].name=this.value" style="width:130px"></label>
      <label>Finish<select onchange="colors[${i}].finish=this.value">${Object.entries(FINISHES).map(([k, l]) => `<option value="${k}" ${(c.finish || 'matt') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="grow">Notiz<input type="text" value="${esc(c.note || '')}" onchange="colors[${i}].note=this.value" placeholder="z. B. Bambu PLA Silk"></label>
      <label>Bestand (g)<input type="number" min="0" step="10" value="${esc(c.stock ?? '')}" placeholder="—" onchange="colors[${i}].stock=this.value===''?null:+this.value;renderColors()" style="width:88px"></label>
      <label>Aufpreis (€)<input type="number" min="0" step="0.5" value="${euroField(c.aufpreis)}" placeholder="0" title="Aufpreis je Stück für diese Körperfarbe (leer = 0)" onchange="colors[${i}].aufpreis=euro(this.value);renderColors()" style="width:88px"></label>
      <label>Lieferzeit<input type="text" maxlength="40" value="${esc(c.lieferzeit || '')}" placeholder="${esc(allgLz)}" title="Eigene Lieferzeit dieser Farbe in Werktagen, z. B. „10–14 Werktage“ oder „7 Werktage“ – leer = allgemeine Lieferzeit (Firma → Shop-Angaben). Im Warenkorb gilt die längste aller Positionen." onchange="colors[${i}].lieferzeit=this.value.trim()" style="width:104px;padding-left:8px;padding-right:8px"${c.aufAnfrage ? ' disabled' : ''}></label>
      <label>Offener Bedarf<div class="need-wrap"><div class="need ${over ? 'over' : ''}" style="width:80px"><i style="--w:${Math.round(n / maxNeed * 100)}%"></i></div><small>${n ? `${Math.round(n)} g${over ? ' ⚠️' : ''}` : '—'}</small></div></label>
      <div class="col-checks"><label class="inline"><input type="checkbox" ${c.active ? 'checked' : ''} onchange="colors[${i}].active=this.checked"> Im Shop</label>
      <label class="inline" title="Die Farbe bleibt im Konfigurator sichtbar und wählbar, lässt sich aber nicht bestellen: statt „In den Warenkorb“ steht „Farbe anfragen“ (Anfrage kommt per E-Mail und unter Anfragen)"><input type="checkbox" ${c.aufAnfrage ? 'checked' : ''} onchange="colors[${i}].aufAnfrage=this.checked;renderColors()"> Auf Anfrage</label></div>
      <button class="ghost mini del" data-del-color="${i}" title="Farbe löschen">🗑</button>
    </div>`;
  }).join('') || '<p class="empty">Noch keine Farben angelegt.</p>';
}
function deleteColor(i) {
  if (!colors[i] || !confirm(`Farbe „${colors[i].name}“ löschen?`)) return;
  colors.splice(i, 1); setDirty(true); renderColors();
}
function addColor() {
  colors.push({ id: 'farbe-' + Date.now().toString(36), name: 'Neue Farbe', hex: '#a0a0a0', finish: 'matt', note: '', stock: null, aufpreis: 0, active: true });
  setDirty(true); renderColors();
  show('colors');
}

// ---------------------------------------------------------------------------
// Bilder (Galerie & Produktfotos)
// ---------------------------------------------------------------------------
/**
 * Handy-Fassung eines „Zuhause“-Fotos (Kategorie galerie): im Browser auf 700 px Breite verkleinert und als WebP neben das Original gelegt
 * (PUT /api/admin/gallery/<name>/klein) — der Server kommt ohne Bildbibliothek aus. Die Startseite lädt sie am Handy (srcset/sizes); fehlt sie
 * (Browser ohne WebP-Ausgabe, Fehler), nimmt sie das Original. quelle = Datei bzw. Blob, name = Dateiname auf dem Server.
 */
async function kleineFassung(quelle, name) {
  try {
    const bmp = await createImageBitmap(quelle);
    if (bmp.width <= 760) return;
    const c = document.createElement('canvas');
    c.width = 700; c.height = Math.round((bmp.height * 700) / bmp.width);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.82));
    if (!blob || blob.type !== 'image/webp') return;
    await fetch(`/api/admin/gallery/${encodeURIComponent(name)}/klein`, { method: 'PUT', headers: { 'x-admin-key': KEY(), 'Content-Type': 'image/webp' }, body: blob });
  } catch { /* ohne Handy-Fassung — die Seite nimmt das Original */ }
}
let kleinNachgeholt = false;
async function loadImages() {
  let imgs = [];
  try { imgs = await (await fetch('/api/gallery')).json(); } catch { imgs = []; }
  // Fotos von vor der Handy-Fassung: einmal je Sitzung im Hintergrund nachholen
  if (!kleinNachgeholt && Array.isArray(imgs)) {
    kleinNachgeholt = true;
    (async () => { for (const g of imgs.filter((x) => x.cat === 'galerie' && !x.klein)) { try { await kleineFassung(await (await fetch(g.file)).blob(), g.file.split('/').pop()); } catch { /* weiter */ } } })();
  }
  $('#img-list').innerHTML = imgs.map((g) => `
    <div class="it">
      <img src="${esc(g.file)}" alt="" loading="lazy">
      <div style="margin-top:6px"><span class="badge">${esc(g.cat)}</span>
        <button class="ghost mini" onclick="deleteImage('${esc(g.file.split('/').pop())}')">🗑</button></div>
    </div>`).join('') || '<p class="empty">Noch keine Fotos — lade deine Produktbilder hoch!</p>';
}
async function uploadImages() {
  const files = $('#img-file').files;
  if (!files.length) return toast('Bitte Datei(en) wählen', 'err');
  const cat = $('#img-cat').value;
  let done = 0;
  const fehler = [];
  for (const f of files) {
    let r;
    try { r = await fetch(`/api/admin/gallery?cat=${cat}&name=${encodeURIComponent(f.name)}`, { method: 'PUT', headers: { 'x-admin-key': KEY(), 'Content-Type': f.type }, body: f }); } catch {
      fehler.push(`${f.name}: keine Verbindung`); continue;
    }
    if (r.status === 401) { setKey(''); return showLogin('auth'); }
    const j = await r.json().catch(() => null);
    if (r.ok && j?.ok !== false) { done++; if (cat === 'galerie' && j?.file) await kleineFassung(f, j.file.split('/').pop()); }
    else if (istWartung(r, j)) { fehler.push(wartungFehler(true)); break; }
    else fehler.push(`${f.name}: ${j?.error || serverFehler(r.status)}`);
  }
  if (done) toast(`${done} Foto(s) hochgeladen — live auf der Seite`, 'ok');
  if (fehler.length) toast(`❌ Nicht hochgeladen: ${fehler.join(' · ')}`, 'err', 8000);
  if (!fehler.length) $('#img-file').value = '';   // bei Fehlern bleibt die Auswahl für einen zweiten Versuch
  if (done) loadImages();
}
async function deleteImage(name) {
  if (!confirm('Foto löschen?')) return;
  const r = await api(`/api/admin/gallery/${encodeURIComponent(name)}`, { method: 'DELETE' });
  if (!r.ok) return toast(`❌ Foto nicht gelöscht: ${r.error || 'Fehler'}`, 'err', 6000);
  toast('Foto gelöscht', 'ok');
  loadImages();
}

// Vorschaubild eines Design-Codes: anzeigen und bei Bedarf entfernen (der Server behält sonst immer das erste Bild)
let thumbCode = null;
function thumbZeigen() {
  const code = String($('#thumb-code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^OVJU/, '').slice(0, 40);
  const box = $('#thumb-vorschau');
  thumbCode = null; $('#thumb-reset').disabled = true; box.textContent = ''; box.hidden = true;
  if (code.length < 4) return toast('Bitte einen Design-Code eingeben', 'err');
  const it = document.createElement('div'); it.className = 'it';
  const img = document.createElement('img'); img.alt = `Vorschaubild ${code}`;
  const p = document.createElement('p'); p.className = 'muted'; p.textContent = '…';
  img.onload = () => { thumbCode = code; $('#thumb-reset').disabled = false; p.textContent = `Code ${code}`; };
  img.onerror = () => { img.remove(); p.textContent = `Zu Code ${code} gibt es kein Vorschaubild.`; };
  img.src = `/api/design/${code}/thumb?v=${Date.now()}`;   // am Browser-Cache vorbei: zeigt, was wirklich auf dem Server liegt
  it.append(img, p); box.append(it); box.hidden = false;
}
async function thumbEntfernen() {
  if (!thumbCode || !confirm(`Vorschaubild für Code ${thumbCode} entfernen?\nDas nächste Speichern des Designs im Shop erzeugt ein neues.`)) return;
  const r = await api(`/api/design/${thumbCode}/thumb`, { method: 'DELETE' });
  if (!r.ok) return toast('❌ ' + (r.error || 'Entfernen fehlgeschlagen'), 'err');
  toast(r.entfernt ? `Vorschaubild für ${thumbCode} entfernt` : 'Es gab kein Vorschaubild', 'ok');
  thumbZeigen();
}

// ---------------------------------------------------------------------------
// Preise, Rabatte, Gutscheine
// ---------------------------------------------------------------------------
function renderTiers() {
  for (const [k, sel] of [['egg', '#tiers-egg'], ['vase', '#tiers-vase']]) {
    $(sel).innerHTML = tiers[k].map((t, i) => `<div class="row" style="margin:6px 0;flex-wrap:nowrap">
      ab <input type="number" min="2" value="${t.qty}" onchange="tiers['${k}'][${i}].qty=+this.value" style="width:70px">
      Stück → <input type="number" min="0" max="90" value="${t.off}" onchange="tiers['${k}'][${i}].off=+this.value" style="width:70px"> %
      <button class="ghost mini" onclick="tiers['${k}'].splice(${i},1);setDirty(true);renderTiers()">✕</button></div>`).join('') || '<p class="muted" style="margin:6px 0">Keine Staffel.</p>';
  }
}
function addTier(k) { tiers[k].push({ qty: 2, off: 10 }); setDirty(true); renderTiers(); }
function renderCoupons() {
  // Spalte „mit Aktion kombinierbar“ (coupons[i].mitAktion, Vertrag „Aktionen“): ohne Haken lehnt der Server den Code ab, solange eine Aktion läuft
  $('#coupons-table').innerHTML = `<thead><tr><th>Code</th><th>Art</th><th>Wert</th><th>Mindestbestellwert (€)</th><th>Aktiv</th><th title="Gilt der Gutschein auch, während eine Aktion läuft? Ohne Haken wird er dann abgelehnt.">mit Aktion kombinierbar</th><th title="Optional: letzter Gültigkeitstag und Höchstzahl an Bestellungen, die den Code einlösen dürfen (leer = unbegrenzt). Nicht für Guthaben.">Gültig bis / max.</th><th></th></tr></thead><tbody>` +
    coupons.map((c, i) => {
      // Guthaben (Gutschrift aus einer Reklamation): Code, Art und Wert stehen so auf dem Beleg; es gilt immer ohne Mindestbestellwert
      // und auch während einer Aktion (der Server erzwingt das, gutscheineAus) — änderbar ist nur „aktiv“
      const fest = c.guthaben ? ` readonly title="Guthaben aus einer Gutschrift — Code, Art und Wert stehen so auf dem Beleg"` : '';
      return `<tr>
      <td data-l="Code"><input type="text" value="${esc(c.code)}" onchange="coupons[${i}].code=this.value.toUpperCase();renderCoupons()" style="width:140px;text-transform:uppercase"${fest}>${c.guthaben ? '' : ` <button type="button" class="ghost mini" onclick="couponEndung(${i})" title="Zufällige Endung anhängen (z. B. FREUNDE-7KQ2) – so lässt sich der Code nicht erraten">🎲</button>`}${couponErratbar(c) ? '<br><small class="muted" title="Codes aus Wörtern findet ein Wörterbuch schnell – für hohe Rabatte, Höchstzahl oder private Codes besser eine zufällige Endung (🎲)">⚠️ leicht zu erraten</small>' : ''}</td>
      <td data-l="Art"><select onchange="coupons[${i}].type=this.value"${c.guthaben ? ' disabled title="Guthaben: immer € Betrag"' : ''}><option value="percent" ${c.type === 'percent' ? 'selected' : ''}>% Rabatt</option><option value="fixed" ${c.type === 'fixed' ? 'selected' : ''}>€ Betrag</option></select></td>
      <td data-l="Wert"><input type="number" min="0" value="${c.value}" onchange="coupons[${i}].value=+this.value"${fest}>${couponRestHTML(c)}</td>
      <td data-l="Mindestwert">${c.guthaben ? '<span class="muted" title="Guthaben gilt ohne Mindestbestellwert">—</span>' : `<input type="number" min="0" value="${c.minOrder || 0}" onchange="coupons[${i}].minOrder=+this.value">`}</td>
      <td data-l="Aktiv" style="text-align:center"><input type="checkbox" ${c.active ? 'checked' : ''} onchange="coupons[${i}].active=this.checked"></td>
      <td data-l="mit Aktion" style="text-align:center">${c.guthaben ? '<input type="checkbox" checked disabled title="Guthaben gilt immer, auch während einer Aktion">' : `<input type="checkbox" ${c.mitAktion ? 'checked' : ''} onchange="coupons[${i}].mitAktion=this.checked" title="Mit laufender Aktion kombinierbar">`}</td>
      <td data-l="Grenzen">${c.guthaben ? '<span class="muted" title="Guthaben ist Geld der Kundschaft – ohne Ablauf und Mindestbestellwert">—</span>' : `<input type="date" value="${/^\d{4}-\d{2}-\d{2}$/.test(c.gueltigBis || '') ? c.gueltigBis : ''}" onchange="coupons[${i}].gueltigBis=this.value||null" title="letzter Gültigkeitstag (leer = unbegrenzt)" style="width:112px;padding:7px 6px;font-size:.8rem;display:block;margin-bottom:4px"><input type="number" min="1" step="1" value="${Number(c.maxEinloesungen) > 0 ? Number(c.maxEinloesungen) : ''}" placeholder="max. ∞" onchange="coupons[${i}].maxEinloesungen=this.value===''?null:Math.round(+this.value)" title="höchstens so viele Bestellungen (leer = unbegrenzt)" style="width:90px">`}</td>
      <td><button class="ghost mini" onclick="delCoupon(${i})">🗑</button></td>
    </tr>`;
    }).join('') + (coupons.length ? '' : '<tr><td colspan="8" class="empty">Noch keine Gutscheine.</td></tr>') + '</tbody>';
}
/** Guthaben-Gutschein (Gutschrift aus einer Reklamation): Restwert laut Server (Wert − Einlösungen in nicht stornierten Bestellungen) */
function couponRestHTML(c) {
  if (!c?.guthaben || c.type !== 'fixed') return '';
  const rest = DATA?.couponRest?.[String(c.code || '').trim().toUpperCase()];
  return `<br><small class="muted" title="Gutschrift aus einer Reklamation: wird über mehrere Bestellungen aufgebraucht, gilt auch während einer Aktion">Guthaben · Rest ${rest != null ? money(rest) : '—'}</small>`;
}
function addCoupon() { coupons.push({ code: 'OSTERN10', type: 'percent', value: 10, minOrder: 0, active: true, mitAktion: false }); setDirty(true); renderCoupons(); }
/**
 * Gutschein leicht zu erraten? Hoher Rabatt (ab 30 % bzw. 30 €) oder Höchstzahl, und der Code endet nicht auf eine zufällige Endung
 * aus Buchstaben und Ziffern (mind. 4 Zeichen nach - oder _) — der Server bremst das Raten (60 Fehlversuche je Anschluss und Stunde),
 * ein Wörterbuch mit wenigen tausend Wörtern kommt über viele Anschlüsse trotzdem durch
 */
function couponErratbar(c) {
  if (!c || c.guthaben) return false;
  const hoch = (c.type === 'percent' && Number(c.value) >= 30) || (c.type === 'fixed' && Number(c.value) >= 30) || Number(c.maxEinloesungen) > 0;
  const endung = /[-_](?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{4,}$/.test(String(c.code || '').toUpperCase());
  return hoch && !endung;
}
/** Zufällige Endung (4 Zeichen ohne verwechselbare, mind. eine Ziffer und ein Buchstabe) an den Code hängen bzw. eine vorhandene ersetzen */
function couponEndung(i) {
  const c = coupons[i];
  if (!c || c.guthaben) return;
  const zeichen = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let endung = '';
  do {
    endung = Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) => zeichen[x % zeichen.length]).join('');
  } while (!/\d/.test(endung) || !/[A-Z]/.test(endung));
  const basis = String(c.code || '').toUpperCase().replace(/[-_][A-Z0-9]{4}$/, '').slice(0, 35) || 'CODE';
  c.code = `${basis}-${endung}`;
  setDirty(true); renderCoupons();
}
/** Gutschein entfernen; Guthaben nur nach Rückfrage und ausdrücklich (couponsLoeschen) — sonst behält der Server sie beim Speichern */
function delCoupon(i) {
  const c = coupons[i];
  if (!c) return;
  if (c.guthaben) {
    if (!confirm(`Guthaben-Code ${c.code} löschen?\nDie Kundschaft kann das Guthaben dann nicht mehr einlösen — die Gutschrift bleibt bestehen.`)) return;
    couponsLoeschen.push(String(c.code || '').trim().toUpperCase());
  }
  coupons.splice(i, 1); setDirty(true); renderCoupons();
}
/** Vom Server angelegten Guthaben-Code übernehmen (Reklamation erledigt), ohne ungespeicherte Gutschein-Änderungen zu verwerfen */
function couponUebernehmen(c, rest) {
  const k = String(c.code || '').trim().toUpperCase();
  const neu = { ...c, mitAktion: !!c.mitAktion };
  if (!coupons.some((x) => String(x?.code || '').trim().toUpperCase() === k)) coupons.push(structuredClone(neu));
  const gespeichert = DATA.settings.coupons ||= [];
  if (!gespeichert.some((x) => String(x?.code || '').trim().toUpperCase() === k)) gespeichert.push(structuredClone(neu));
  if (rest != null) (DATA.couponRest ||= {})[k] = rest;
  renderCoupons();
}

// ---------------------------------------------------------------------------
// Aktionen (Vertrag „Aktionen“, Punkt 8): Karten mit Formular, Status-Chip + Countdown, Schnellwahl der Dauer, Banner-Vorschau.
// Oberflächen (Vertrag „Aktionen auf Oberflächen“, Punkt 10): je Karte 9 Chips + Schalter „Alle Oberflächen“ → aktionen[i].muster
// (Array der Muster-Keys, [] = alle). Mehrere Aktionen dürfen gleichzeitig laufen; je Konfiguration gilt die erste passende
// der sortierten Liste (akLaufende: Prozent absteigend, dann engerer Bereich, dann früherer Start — wie aktiveAktionen() im Server).
// Zeit: akNow() = Rechnerzeit + Versatz zur Serverzeit (DATA.serverNow beim Laden) — der Server entscheidet, was im Shop gilt.
// datetime-local ↔ ISO-UTC: toLocalInput() zeigt Ortszeit, fromLocalInput() speichert new Date(local).toISOString().
// ---------------------------------------------------------------------------
// Lampenschirme nehmen an Aktionen nie teil (Server: aktionFuer, Shop: pricing.js aktionMatches) — sie stehen deshalb nicht zur Wahl
const AK_PRODUKTE = { alle: 'Alle Produkte', eierbecher: 'Nur Eierbecher', vase: 'Nur Vasen' };
const AK_PRODUKT_LABEL = { vase: 'Vasen', eierbecher: 'Eierbecher' };   // Geltungsbereich „auf Vasen“ (wie AKTION_PRODUKT_LABEL in lib/mail-templates.js)
const AK_MUSTER = PATTERNS;   // Oberflächen-Chips: Muster-Key → Label (gleiche Tabelle wie die Aufpreise)
/**
 * Oberflächen einer Aktion wie sanitizeAktionMuster() im Server: nur bekannte Muster-Keys, ohne Duplikate, in der Reihenfolge
 * von MUSTER_KEYS; leer = alle Oberflächen — sind alle neun gewählt, ebenfalls []. Ein einzelner String zählt als ein Key.
 */
function akMusterNorm(v) {
  const raw = Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? v.split(',') : []);
  const set = new Set(raw.map((k) => String(k ?? '').trim()).filter((k) => k in AK_MUSTER));
  return set.size >= MUSTER_KEYS.length ? [] : MUSTER_KEYS.filter((k) => set.has(k));
}
/**
 * Geltungsbereich als Text — identisch mit aktionScopeLabel() in lib/mail-templates.js (Server: Rechnung, CSV, Mail; Client: pricing.js):
 * „auf alles“ · „auf Vasen“ · „auf Gehämmert“ · „auf Vasen mit Gehämmert“ · „auf Rippen, Wellen und Lamellen“
 * (bis 3 Oberflächen ausgeschrieben, ab 4: „auf 4 Oberflächen“; mit Produkt: „auf Eierbecher mit Rippen oder Wellen“).
 * ohneLampen: „auf alles außer Lampenschirmen“ (Standard: solange Lampenschirme bestellbar sind).
 */
function aktionScopeLabel(a, ohneLampen = produktAn('lampe')) {
  const prod = AK_PRODUKT_LABEL[a?.produkte] || '';
  const names = akMusterNorm(a?.muster).map((k) => AK_MUSTER[k]);
  let flaechen = '';
  if (names.length >= 4) flaechen = `${names.length} Oberflächen`;
  else if (names.length === 1) flaechen = names[0];
  else if (names.length) flaechen = `${names.slice(0, -1).join(', ')} ${prod ? 'oder' : 'und'} ${names[names.length - 1]}`;
  if (prod && flaechen) return `auf ${prod} mit ${flaechen}`;
  if (prod) return `auf ${prod}`;
  if (flaechen) return `auf ${flaechen}`;
  return ohneLampen ? 'auf alles außer Lampenschirmen' : 'auf alles';
}
const AK_STATUS_LABEL = { laeuft: 'läuft', geplant: 'geplant', beendet: 'beendet', pausiert: 'pausiert' };
const AK_QUICK = { '24h': '24 h', '3d': '3 Tage', '1w': '1 Woche', we: 'Wochenende (bis So 23:59)' };
let AK_OFFSET = 0;        // Serverzeit − Rechnerzeit (ms), aus DATA.serverNow
let AK_TIMER = null;      // sekündlicher Countdown-Ticker
const akNow = () => Date.now() + AK_OFFSET;
const newAktionId = () => `ak-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
/** ISO-UTC → Wert für <input type="datetime-local"> in Ortszeit („2026-09-14T08:00“), leer wenn ungültig */
function toLocalInput(iso) {
  const d = new Date(iso || NaN);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** datetime-local (Ortszeit) → ISO-UTC, null wenn leer/ungültig */
function fromLocalInput(v) {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
/** Restzeit-Text (Vertrag Punkt 5): „1 Tag 3 Std“ · unter 24 h „3 Std 12 Min“ · unter 1 h „12:34 Min“ · unter 1 Min „gleich“ */
function restText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return 'gleich';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d >= 1) return `${d} ${d === 1 ? 'Tag' : 'Tage'} ${h} Std`;
  if (h >= 1) return `${h} Std ${m} Min`;
  return `${m}:${String(sec).padStart(2, '0')} Min`;
}
/** „endet in 3 Std 12 Min“ / „endet gleich“ (Präfix: endet · beginnt) */
const inText = (prefix, ms) => (ms < 60e3 ? `${prefix} gleich` : `${prefix} in ${restText(ms)}`);
/** Status einer Aktion zum Zeitpunkt now: pausiert (nicht aktiv/ungültige Zeiten) · geplant · läuft · beendet */
function akStatus(a, now = akNow()) {
  if (!a?.aktiv) return 'pausiert';
  const s = Date.parse(a.start), e = Date.parse(a.ende);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 'pausiert';
  if (now < s) return 'geplant';
  if (now >= e) return 'beendet';
  return 'laeuft';
}
/** Größe des Geltungsbereichs (Produkte × Oberflächen) — kleiner = enger; Reihenfolge bei gleichem Prozentsatz (wie aktionScopeSize() im Server) */
const akScopeSize = (a) => (a.produkte === 'alle' || !AK_PRODUKT_LABEL[a.produkte] ? 2 : 1) * (akMusterNorm(a.muster).length || MUSTER_KEYS.length);
/**
 * Alle gerade laufenden Aktionen in Shop-Reihenfolge (wie aktiveAktionen() im Server): Prozent absteigend, bei Gleichstand
 * engerer Geltungsbereich zuerst, dann frühere Startzeit. aktionen[0] ist die primäre (Banner); je Konfiguration gilt die erste passende.
 */
function akLaufende(list, now = akNow()) {
  return (list || []).filter((a) => akStatus(a, now) === 'laeuft')
    .sort((x, y) => (Number(y.prozent) || 0) - (Number(x.prozent) || 0) || akScopeSize(x) - akScopeSize(y) || Date.parse(x.start) - Date.parse(y.start));
}
/** Überschneiden sich die Geltungsbereiche zweier Aktionen (gemeinsames Produkt UND gemeinsame Oberfläche)? Dann gilt dort der höhere Rabatt. */
function akOverlap(a, b) {
  const pa = a.produkte || 'alle', pb = b.produkte || 'alle';
  if (pa !== 'alle' && pb !== 'alle' && pa !== pb) return false;
  const ma = akMusterNorm(a.muster), mb = akMusterNorm(b.muster);
  return !ma.length || !mb.length || ma.some((k) => mb.includes(k));
}
/** Formularprüfung (wie sanitizeAktion() im Server) — Meldung oder leer */
function akError(a) {
  if (!String(a.name || '').trim()) return 'Bitte einen Namen angeben.';
  const p = Number(a.prozent);
  if (!Number.isInteger(p) || p < 1 || p > 90) return 'Rabatt muss eine ganze Zahl zwischen 1 und 90 % sein.';
  const s = Date.parse(a.start), e = Date.parse(a.ende);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 'Bitte Start und Ende angeben.';
  if (e <= s) return 'Das Ende muss nach dem Start liegen.';
  if (a.musterWahl && !akMusterNorm(a.muster).length) return 'Bitte mindestens eine Oberfläche wählen — oder „Alle Oberflächen“ einschalten.';
  return '';
}
/** Zweite Zeile im Kartenkopf: Countdown bzw. Zeitraum je Status; bei laufenden Aktionen Platz im Banner und Überschneidungen mit anderen laufenden */
function akCdText(a, now = akNow()) {
  const stt = akStatus(a, now), s = Date.parse(a.start), e = Date.parse(a.ende);
  if (stt === 'laeuft') {
    const run = akLaufende(aktionen, now), rank = run.indexOf(a);
    let t = inText('endet', e - now);
    if (rank > 0) t += ` · im Banner hinter „${String(run[0].name || '').trim() || 'Aktion'}“`;
    // Überschneidung: gleiche Konfiguration von beiden erfasst — im Shop gilt dort die vordere der Liste (höherer Rabatt bzw. engerer Bereich)
    const ov = run.filter((o) => o !== a && akOverlap(a, o));
    for (const o of ov) t += run.indexOf(o) < rank ? ` · bei Überschneidung gilt „${String(o.name || '').trim() || 'Aktion'}“ (−${Math.round(Number(o.prozent) || 0)} %)` : ` · geht bei Überschneidung vor „${String(o.name || '').trim() || 'Aktion'}“`;
    return t;
  }
  if (stt === 'geplant') return `ab ${fmtDT(a.start)} · ${inText('beginnt', s - now)}`;
  if (stt === 'beendet') return `endete am ${fmtDT(a.ende)}`;
  return Number.isFinite(s) && Number.isFinite(e) ? `nicht im Shop · ${fmtDT(a.start)} – ${fmtDT(a.ende)}` : 'nicht im Shop';
}
// § 11 PAngV (30-Tage-Regel): Als Streichpreis zeigt der Shop den niedrigsten Preis der letzten 30 Tage vor dem Start einer Aktion
// (pricing.js referenzpreis, aus der Preis-Historie des Servers); die Prozentzahl im Banner steht nur, wenn sie für den ganzen
// Geltungsbereich stimmt. Der Admin warnt, wenn eine andere Aktion mit überschneidendem Geltungsbereich weniger als 30 Tage vor
// dem Start endet(e) — aus der Liste (auch ungespeicherte Änderungen) und aus DATA.aktionenHistorie (auch gelöschte Aktionen).
const AK_REF_TAGE = 30;
const AK_PANGV_TEXT = 'Innerhalb von 30 Tagen nach einer Aktion zeigt der Shop als Streichpreis den Aktionspreis der Vor-Aktion; die Prozentzahl im Banner entfällt.';
/**
 * Aussagen in Name bzw. Hinweis einer Aktion, die der Shop nicht einhält (irreführend nach § 5 UWG): nur ein Hinweis unter der Karte,
 * Speichern bleibt möglich (wie der Hinweis zu § 11 PAngV). [Muster, Text] — „nur heute“ nur, wenn die Aktion nicht heute endet.
 */
const AK_IRREFUEHREND = [
  [/neu\s*-?\s*kund|erst\s*-?\s*bestell|erste[nr]? bestellung|nur f(?:ü|ue)r neue/i, 'Die Aktion gilt für alle – der Shop prüft nicht, ob jemand zum ersten Mal bestellt. „Neukunden“ bzw. „Erstbestellung“ im Namen oder Hinweis wäre irreführend.'],
  [/vorrat|solange\b.*\breich|restposten|limitiert|nur noch \d+|wenige st(?:ü|ue)ck/i, 'Jedes Stück wird erst nach der Bestellung gedruckt, es gibt keinen Vorrat – ein Hinweis auf knappe Ware trifft nicht zu.'],
  [/nur (?:noch )?heute|heute letzter tag/i, '„Nur heute“ stimmt nur, wenn die Aktion heute endet – das Ende dieser Aktion liegt an einem anderen Tag.', (a, now) => !akEndetHeute(a, now)],
];
/** Endet die Aktion am heutigen Kalendertag (Ortszeit) und noch nicht vorbei? */
function akEndetHeute(a, now) {
  const e = new Date(a?.ende), n = new Date(now);
  return Number.isFinite(e.getTime()) && e.getTime() > now && e.toDateString() === n.toDateString();
}
/** Hinweise zu irreführenden Aussagen in Name bzw. Hinweis einer Aktion → [Text] (leer = nichts auffällig) */
function akIrrefuehrend(a, now = akNow()) {
  const text = `${String(a?.name || '')} ${String(a?.hinweis || '')}`;
  return AK_IRREFUEHREND.filter(([re, , gilt]) => re.test(text) && (!gilt || gilt(a, now))).map(([, t]) => t);
}
/** Vor-Aktion im 30-Tage-Fenster vor dem Start von a (überschneidender Geltungsbereich, Start vor a, Ende nach start − 30 Tage) — die zuletzt endende, sonst null */
function akVorAktion(a, now = akNow()) {
  const s = Date.parse(a?.start);
  if (!Number.isFinite(s)) return null;
  const von = s - AK_REF_TAGE * 864e5;
  const liste = aktionen.filter((b) => b !== a && b.aktiv).concat(DATA?.aktionenHistorie || []);
  let best = null;
  for (const b of liste) {
    const bs = Date.parse(b.start), be = Date.parse(b.ende);
    if (!(bs < s) || !(be > von)) continue;
    // dieselbe Aktion aus der Historie zählt nur, wenn sie mit früherem Start schon lief (z. B. Start nachträglich verschoben)
    if (String(b.id) === String(a.id) && (b.start === a.start || !(bs < now))) continue;
    if (!akOverlap(a, b)) continue;
    if (!best || be > Date.parse(best.ende)) best = b;
  }
  return best;
}
/** Kurzform einer weiteren laufenden Aktion für den Desktop-Banner: „Winter −16 % auf alles“ (ohne gültige Zahl: „Aktionspreise auf alles“) */
const akKurz = (a) => `${esc(String(a.name || '').trim() || 'Aktion')} ${akVorAktion(a) ? 'Aktionspreise' : `<b>−${Math.round(Number(a.prozent) || 0)} %</b>`} ${esc(aktionScopeLabel(a))}`;
/**
 * Bannerzeile wie im Shop (Vertrag 6a / Oberflächen 7): „🔥 Sommer: −30 % auf Gehämmert · endet in 1 Tag 3 Std · Hinweis“ — als HTML
 * mit Fraunces-Zahlen. Läuft die Aktion als primäre und noch eine zweite, hängt der Desktop-Banner „ · außerdem: Winter −16 % auf alles“ an.
 */
function akBannerHTML(a, now = akNow(), list = aktionen) {
  const s = Date.parse(a.start), e = Date.parse(a.ende);
  const ref = Number.isFinite(s) ? Math.max(now, s) : now;   // geplant: Countdown ab dem Start gerechnet
  // beendet: „· beendet“ statt „endet gleich“ (inText kennt keine negative Restzeit)
  const cd = !Number.isFinite(e) ? 'endet —' : e <= now ? 'beendet' : inText('endet', e - ref);
  const run = akLaufende(list, now);
  const zweite = run[0] === a ? run[1] : null;
  // Vor-Aktion im 30-Tage-Fenster → der Shop nennt keine Prozentzahl, nur „Aktionspreise“ (§ 11 PAngV)
  const angebot = akVorAktion(a, now) ? 'Aktionspreise' : `<b>−${Math.round(Number(a.prozent) || 0)} %</b>`;
  return `🔥 <b>${esc(String(a.name || '').trim() || 'Aktion')}</b>: ${angebot} ${esc(aktionScopeLabel(a))} · ${cd}${String(a.hinweis || '').trim() ? ` · ${esc(String(a.hinweis).trim())}` : ''}${zweite ? ` · außerdem: ${akKurz(zweite)}` : ''}`;
}
/** Oberflächen-Block einer Karte: Schalter „Alle Oberflächen“ (muster []) + 9 Chips (Mehrfachauswahl); Chips gedämpft, solange „Alle“ gilt */
function akMusterHTML(a, i) {
  const sel = akMusterNorm(a.muster), alle = !sel.length && !a.musterWahl;
  return `<div class="ak-muster${alle ? ' alle' : ''}" id="ak-muster-${i}">
        <div class="ak-muster-head"><span class="lbl">Oberflächen <small>Rabatt nur auf diese Muster, z. B. „nur Gehämmert“</small></span>
          <label class="inline"><span class="switch"><input type="checkbox" id="ak-alle-${i}" ${alle ? 'checked' : ''} onchange="akMusterAlle(${i},this.checked)"><span></span></span> Alle Oberflächen</label></div>
        <div class="ak-chips">${MUSTER_KEYS.map((k) => `<label class="ak-mchip${alle || sel.includes(k) ? ' on' : ''}" data-muster="${k}"><input type="checkbox" value="${k}" ${sel.includes(k) ? 'checked' : ''} onchange="akMusterToggle(${i},'${k}',this.checked)">${esc(AK_MUSTER[k])}</label>`).join('')}</div>
      </div>`;
}
function akCardHTML(a, i) {
  const id = esc(a.id);
  return `<div class="card ak-card" id="ak-card-${i}">
      <div class="ak-head">
        <span class="ak-title" id="ak-title-${i}">${esc(String(a.name || '').trim() || 'Aktion')}</span>
        <span class="ak-pct" id="ak-pct-${i}">−${Math.round(Number(a.prozent) || 0)} %</span>
        <span class="badge" id="ak-chip-${i}"></span>
        <span class="ak-cd" id="ak-cd-${i}"></span>
        <label class="inline right"><span class="switch"><input type="checkbox" ${a.aktiv ? 'checked' : ''} onchange="akSet(${i},'aktiv',this.checked)"><span></span></span> Aktiv</label>
      </div>
      <div class="grid">
        <label>Name <small>im Banner, ≤ 60 Zeichen</small><input type="text" id="ak-name-${i}" maxlength="60" value="${esc(a.name || '')}" placeholder="z. B. Sommeraktion" oninput="akSet(${i},'name',this.value)"></label>
        <label>Rabatt (%) <small>1–90, auf den Stückpreis</small><input type="number" min="1" max="90" step="1" value="${Number.isFinite(Number(a.prozent)) ? a.prozent : ''}" oninput="akSet(${i},'prozent',this.value)"></label>
        <label>Start <small>Ortszeit</small><input type="datetime-local" id="ak-start-${i}" value="${toLocalInput(a.start)}" onchange="akSet(${i},'start',this.value)"></label>
        <label>Ende <small>Ortszeit</small><input type="datetime-local" id="ak-ende-${i}" value="${toLocalInput(a.ende)}" onchange="akSet(${i},'ende',this.value)"></label>
        <label>Produkte<select onchange="akSet(${i},'produkte',this.value)">${Object.entries(AK_PRODUKTE).map(([k, l]) => `<option value="${k}" ${(a.produkte || 'alle') === k ? 'selected' : ''}${k === 'eierbecher' ? ` data-produkt="eierbecher"${!eierbecherAn() && (a.produkte || 'alle') !== k ? ' hidden disabled' : ''}` : ''}>${l}</option>`).join('')}</select></label>
        <label>Hinweis <small>optional, Zusatz im Banner, ≤ 120</small><input type="text" maxlength="120" value="${esc(a.hinweis || '')}" placeholder="z. B. gilt auch für Sets" oninput="akSet(${i},'hinweis',this.value)"></label>
      </div>
      ${akMusterHTML(a, i)}
      <div class="ak-quick"><span class="lbl">Dauer ab jetzt:</span>${Object.entries(AK_QUICK).map(([k, l]) => `<button class="ghost mini" onclick="akQuick(${i},'${k}')">${l}</button>`).join('')}</div>
      <label class="inline" style="margin-top:12px"><input type="checkbox" ${a.mengenrabatt ? 'checked' : ''} onchange="akSet(${i},'mengenrabatt',this.checked)"> Mengenrabatt zusätzlich gewähren <small class="muted">— sonst entfällt die Mengenstaffel, solange die Aktion läuft</small></label>
      <div class="ak-banner-l">Vorschau der Bannerzeile im Shop</div>
      <div class="ak-banner" id="ak-banner-${i}"></div>
      <div class="hint ak-pangv" id="ak-pangv-${i}" hidden></div>
      <div class="hint ak-uwg" id="ak-uwg-${i}" role="status" hidden></div>
      <div class="ak-err" id="ak-err-${i}"></div>
      <div class="ak-foot"><small class="muted">ID <code>${id}</code></small><button class="danger mini right" onclick="deleteAktion(${i})">🗑 Aktion löschen</button></div>
    </div>`;
}
function renderAktionen() {
  $('#aktionen-list').innerHTML = aktionen.map(akCardHTML).join('') || '<div class="card"><p class="empty">Noch keine Aktion — mit „+ Neue Aktion“ legst du einen zeitlich begrenzten Rabatt an, z. B. −15 % übers Wochenende.</p></div>';
  aktionen.forEach((_, i) => akRefresh(i));
}
/** Dynamische Teile einer Karte (Status-Chip, Countdown, Vorschau, Fehler) — ohne Formular-Neuaufbau, damit der Fokus bleibt */
function akRefresh(i) {
  const a = aktionen[i];
  const card = $(`#ak-card-${i}`);
  if (!a || !card) return;
  const now = akNow(), stt = akStatus(a, now), err = akError(a);
  card.className = `card ak-card ${stt}${err ? ' invalid' : ''}`;
  $(`#ak-title-${i}`).textContent = String(a.name || '').trim() || 'Aktion';
  $(`#ak-pct-${i}`).textContent = `−${Math.round(Number(a.prozent) || 0)} %`;
  const chip = $(`#ak-chip-${i}`);
  chip.className = `badge ak-${stt}`; chip.textContent = AK_STATUS_LABEL[stt];
  $(`#ak-cd-${i}`).textContent = akCdText(a, now);
  const banner = $(`#ak-banner-${i}`);
  const rank = stt === 'laeuft' ? akLaufende(aktionen, now).indexOf(a) : -1;
  banner.innerHTML = akBannerHTML(a, now); banner.className = `ak-banner${stt === 'laeuft' ? '' : ' off'}`;
  banner.title = stt === 'laeuft'
    ? (rank > 0 ? 'Läuft gerade — im Shop steht diese Zeile als „außerdem: …“ hinter der primären Aktion (auf dem Handy nur die primäre)' : 'So erscheint die Leiste gerade im Shop')
    : `Erscheint im Shop, sobald die Aktion läuft (${AK_STATUS_LABEL[stt]})`;
  // 30-Tage-Regel (§ 11 PAngV): Hinweis bei einer Vor-Aktion mit überschneidendem Geltungsbereich (nicht für beendete Aktionen)
  const pangv = $(`#ak-pangv-${i}`), vor = stt !== 'beendet' ? akVorAktion(a, now) : null;
  if (pangv) {
    const txt = vor ? `⚖️ ${AK_PANGV_TEXT} Vor-Aktion: „${String(vor.name || '').trim() || 'Aktion'}“ −${Math.round(Number(vor.prozent) || 0)} % ${aktionScopeLabel(vor)}, ${Date.parse(vor.ende) > Date.parse(a.start) ? 'läuft beim Start noch' : `endet${Date.parse(vor.ende) <= now ? 'e' : ''} am ${fmtDT(vor.ende)}`}.` : '';
    if (pangv.textContent !== txt) pangv.textContent = txt;
    pangv.hidden = !vor;
  }
  // Irreführende Aussagen (Neukunden, Vorrat, „nur heute“): Hinweis, kein Speicherverbot — der Shop setzt keine davon um
  const uwg = $(`#ak-uwg-${i}`), uwgTexte = akIrrefuehrend(a, now);
  if (uwg) {
    const txt = uwgTexte.length ? `⚠️ ${uwgTexte.join(' ')}` : '';
    if (uwg.textContent !== txt) uwg.textContent = txt;
    uwg.hidden = !uwgTexte.length;
  }
  $(`#ak-err-${i}`).textContent = err;
}
/** Oberflächen-Chips und „Alle“-Schalter einer Karte mit dem Zustand abgleichen (nach Klick; nie beim Sekunden-Ticker) */
function akMusterRefresh(i) {
  const a = aktionen[i], box = $(`#ak-muster-${i}`);
  if (!a || !box) return;
  const sel = akMusterNorm(a.muster), alle = !sel.length && !a.musterWahl;
  box.classList.toggle('alle', alle);
  const sw = $(`#ak-alle-${i}`);
  if (sw) sw.checked = alle;
  for (const chip of $$('.ak-mchip', box)) {
    const k = chip.dataset.muster, on = sel.includes(k);
    chip.classList.toggle('on', alle || on);
    const cb = $('input', chip);
    if (cb) cb.checked = on;
  }
}
/**
 * Chip an/aus. musterWahl (nur im Admin, nicht im Payload) = „Schalter aus, aber noch kein Chip gewählt“ — dann meldet akError,
 * bis eine Oberfläche gewählt ist. Sind alle neun gewählt (oder der letzte Chip abgewählt), wird muster [] gespeichert:
 * bei allen neun gilt wieder „Alle Oberflächen“, beim Abwählen des letzten bleibt die Auswahl offen (Fehlermeldung).
 */
function akMusterToggle(i, key, on) {
  const a = aktionen[i];
  if (!a || !(key in AK_MUSTER)) return;
  const set = new Set(akMusterNorm(a.muster));
  if (on) set.add(key); else set.delete(key);
  const alleNeun = set.size >= MUSTER_KEYS.length;
  a.muster = alleNeun ? [] : MUSTER_KEYS.filter((k) => set.has(k));
  a.musterWahl = !a.muster.length && !alleNeun;
  setDirty(true);
  akMusterRefresh(i); akRefresh(i);
}
/** Schalter „Alle Oberflächen“: an → muster [] (alle); aus → Auswahl beginnt leer, bis mindestens ein Chip gewählt ist (akError) */
function akMusterAlle(i, on) {
  const a = aktionen[i];
  if (!a) return;
  a.muster = [];
  a.musterWahl = !on;
  setDirty(true);
  akMusterRefresh(i); akRefresh(i);
}
/** Feldänderung aus dem Formular (Werte kommen aus this.value/this.checked, nie aus dem Markup) */
function akSet(i, field, value) {
  const a = aktionen[i];
  if (!a) return;
  if (field === 'prozent') a.prozent = value === '' ? NaN : Number(value);
  else if (field === 'start' || field === 'ende') a[field] = fromLocalInput(value);
  else if (field === 'aktiv' || field === 'mengenrabatt') a[field] = !!value;
  else if (field === 'produkte') a.produkte = AK_PRODUKTE[value] ? value : 'alle';
  else if (field === 'name' || field === 'hinweis') a[field] = String(value ?? '');
  else return;
  setDirty(true);
  akRefresh(i);
}
/** Schnellwahl der Dauer: Start = jetzt (volle Minute; ein noch nicht erreichter Start bleibt), Ende = Start + Dauer bzw. Sonntag 23:59 */
function akQuick(i, kind) {
  const a = aktionen[i];
  if (!a || !AK_QUICK[kind]) return;
  const now = akNow();
  const s = Date.parse(a.start);
  const start = Number.isFinite(s) && s > now ? s : Math.floor(now / 60e3) * 60e3;
  let end;
  if (kind === 'we') {
    const d = new Date(start);
    d.setDate(d.getDate() + (7 - d.getDay()) % 7);   // nächster Sonntag (heute, wenn Sonntag)
    d.setHours(23, 59, 0, 0);
    if (d.getTime() <= start) d.setDate(d.getDate() + 7);
    end = d.getTime();
  } else end = start + { '24h': 864e5, '3d': 3 * 864e5, '1w': 7 * 864e5 }[kind];
  a.start = new Date(start).toISOString(); a.ende = new Date(end).toISOString();
  const si = $(`#ak-start-${i}`), ei = $(`#ak-ende-${i}`);
  if (si) si.value = toLocalInput(a.start);
  if (ei) ei.value = toLocalInput(a.ende);
  setDirty(true);
  akRefresh(i);
}
function addAktion() {
  const start = Math.floor(akNow() / 60e3) * 60e3;
  aktionen.unshift({ id: newAktionId(), name: 'Neue Aktion', prozent: 15, start: new Date(start).toISOString(), ende: new Date(start + 3 * 864e5).toISOString(), produkte: 'alle', muster: [], mengenrabatt: false, hinweis: '', aktiv: true });
  setDirty(true); renderAktionen();
  show('aktionen');
  $('#ak-name-0')?.focus?.();
}
function deleteAktion(i) {
  const a = aktionen[i];
  if (!a) return;
  const stt = akStatus(a);
  if (!confirm(`Aktion „${String(a.name || '').trim() || 'Aktion'}“ löschen?${stt === 'laeuft' ? '\nSie läuft gerade — nach dem Speichern verschwinden Banner und Streichpreise im Shop.' : ''}`)) return;
  aktionen.splice(i, 1); setDirty(true); renderAktionen();
}
/**
 * Übersicht: ALLE laufenden Aktionen „🔥 2 Aktionen laufen: Sommer −30 % auf Gehämmert · endet in … | Winter −16 % auf alles · endet in …“
 * (Shop-Reihenfolge; Hinweis bei Überschneidung) bzw. „Aktion geplant: … ab …“ — aus den gespeicherten Aktionen (Server-Stand)
 */
function renderDashAktion() {
  const el = $('#dash-aktion');
  if (!el || !DATA) return;
  const now = akNow(), list = DATA.settings.aktionen || [];
  const run = akLaufende(list, now);
  const next = list.filter((a) => akStatus(a, now) === 'geplant').sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  let html = '';
  if (run.length) {
    const items = run.map((a) => `<span class="dash-ak-it">${esc(a.name)} <b class="ak-pct">−${Math.round(Number(a.prozent) || 0)} %</b> ${esc(aktionScopeLabel(a))} · ${esc(inText('endet', Date.parse(a.ende) - now))}${a.mengenrabatt ? '' : ' · ohne Mengenrabatt'}</span>`);
    const overlap = run.some((a, i) => run.slice(i + 1).some((b) => akOverlap(a, b)));
    html = `🔥 <b>${run.length === 1 ? 'Aktion läuft:' : `${run.length} Aktionen laufen:`}</b> ${items.join('<span class="dash-ak-sep">|</span>')}${overlap ? '<small class="dash-ak-note">Bei Überschneidung gilt je Konfiguration der höhere Rabatt</small>' : ''}`;
  } else if (next) html = `🔥 <b>Aktion geplant:</b> ${esc(next.name)} <b class="ak-pct">−${Math.round(Number(next.prozent) || 0)} %</b> ${esc(aktionScopeLabel(next))} · ab ${fmtDT(next.start)} (${esc(inText('beginnt', Date.parse(next.start) - now))})`;
  el.hidden = !html;
  el.classList.toggle('geplant', !run.length && !!next);
  if (html !== el.dataset.last) { el.innerHTML = html; el.dataset.last = html; }   // nur schreiben, wenn sich der Text ändert
}
/** Sekündlicher Ticker: Countdown in Karten (nur im Bereich Aktionen) und in der Übersicht */
function akTick() {
  if (!DATA || $('#app').hidden) return;
  if (PANE === 'aktionen') aktionen.forEach((_, i) => akRefresh(i));
  if (PANE === 'dash') renderDashAktion();
}
function akStartTicker() {
  if (AK_TIMER || typeof setInterval !== 'function') return;
  AK_TIMER = setInterval(akTick, 1000);
}

// ---------------------------------------------------------------------------
// E-Mail-Einstellungen
// ---------------------------------------------------------------------------
const MAIL_PRESETS = {
  gmail: { host: 'smtp.gmail.com', port: 465, secure: 'ssl', hint: 'Gmail: Bitte ein <b>App-Passwort</b> verwenden (Google-Konto → Sicherheit → 2-Faktor → App-Passwörter), nicht das normale Konto-Passwort. Benutzername = deine Gmail-Adresse.' },
  strato: { host: 'smtp.strato.de', port: 465, secure: 'ssl', hint: 'Strato: Benutzername ist die vollständige E-Mail-Adresse.' },
  ionos: { host: 'smtp.ionos.de', port: 465, secure: 'ssl', hint: 'IONOS: Benutzername ist die vollständige E-Mail-Adresse.' },
  gmx: { host: 'mail.gmx.net', port: 587, secure: 'starttls', hint: 'GMX: In den GMX-Einstellungen muss „POP3/IMAP-Abruf“ aktiviert sein.' },
  webde: { host: 'smtp.web.de', port: 587, secure: 'starttls', hint: 'WEB.DE: In den Einstellungen muss „POP3/IMAP“ freigeschaltet sein.' },
  allinkl: { host: '', port: 465, secure: 'ssl', hint: 'All-Inkl: Host ist dein KAS-Server, z. B. <code>w01234ab.kasserver.com</code> — steht im KAS unter „E-Mail“. Benutzername = Postfachname (m01234ab) oder E-Mail-Adresse.' },
};
function mailPreset(k) {
  const p = MAIL_PRESETS[k];
  $('#m-host').value = p.host; $('#m-port').value = p.port; $('#m-secure').value = p.secure;
  $('#m-host').placeholder = k === 'allinkl' ? 'w01234ab.kasserver.com' : 'smtp.example.de';
  // Das gespeicherte Passwort geht nur an den gespeicherten Server (Server prüft das) — für den neuen bitte eintragen
  $('#m-hint').innerHTML = p.hint + (DATA?.settings?.mail?.passSet && !$('#m-pass').value ? ' <b>Bitte das Passwort für diesen Server eintragen</b> — das gespeicherte gilt nur für den bisherigen.' : '');
  $('#m-hint').hidden = false;
  setDirty(true);
}
function mailForm() {
  return {
    enabled: $('#m-enabled').checked, host: $('#m-host').value.trim(), port: +$('#m-port').value || 465, secure: $('#m-secure').value,
    user: $('#m-user').value.trim(), pass: $('#m-pass').value, from: $('#m-from').value.trim(), fromName: $('#m-fromname').value.trim(),
    replyTo: $('#m-replyto').value.trim(), adminTo: $('#m-adminto').value.trim(), adminCopy: $('#m-admincopy').checked,
    autoStatusMails: $('#m-autostatus').checked, publicUrl: $('#m-publicurl').value.trim().replace(/\/$/, ''),
  };
}
// Passwort-/Secret-Felder: gespeicherter Wert wird nie ausgeliefert — kurzer Platzhalter (passt ins Feld), Erklärung im Tooltip
const GESPEICHERT_PLATZHALTER = '•••••• gespeichert';
const GESPEICHERT_TITEL = 'Gespeichert — leer lassen, um es zu behalten';
function fillMail(m = {}) {
  $('#m-enabled').checked = !!m.enabled; $('#m-host').value = m.host || ''; $('#m-port').value = m.port || 465;
  $('#m-secure').value = m.secure || 'ssl'; $('#m-user').value = m.user || ''; $('#m-pass').value = m.pass || '';
  // Der Server liefert das SMTP-Passwort nie aus (pass leer, passSet) — leer lassen = gespeichertes behalten
  $('#m-pass').placeholder = m.passSet ? GESPEICHERT_PLATZHALTER : '';
  $('#m-pass').title = m.passSet ? GESPEICHERT_TITEL : '';
  // Absender-Name: leer bleibt leer (Platzhalter „formsam“, so versendet auch der Mailer). saveSettings schickt alle Felder bei jedem
  // Speichern zurück — was hier fehlt, ginge leer an den Server (Mitarbeiter: 403, Inhaber: Reply-To still gelöscht); test-admins prüft
  // fillMail → mailForm mit allen geschützten Feldern
  $('#m-from').value = m.from || ''; $('#m-fromname').value = m.fromName ?? 'formsam'; $('#m-replyto').value = m.replyTo || '';
  $('#m-adminto').value = m.adminTo || ''; $('#m-admincopy').checked = m.adminCopy !== false; $('#m-autostatus').checked = m.autoStatusMails !== false;
  $('#m-publicurl').value = m.publicUrl || '';
}
async function mailTest(btn) {
  const to = $('#m-testto').value.trim();
  if (!to) return toast('Bitte Empfänger-Adresse eingeben', 'err');
  // SMTP-Timeouts liegen bei 15 s (Verbinden) / 30 s (Befehl): Knopf sperren und beschriften, kein zweiter Versuch parallel
  btn = btn || $('#pane-mail button[onclick^="mailTest"]');
  if (btn?.disabled) return;
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Sende Testmail … (bis zu 30 s)'; }
  try {
    const r = await api('/api/admin/mail-test', { method: 'POST', body: JSON.stringify({ to, settings: mailForm() }) });
    if (r.notReady) { $('#mail-notready').hidden = false; return notReady(); }
    $('#dlg-log-title').textContent = 'Testmail — SMTP-Protokoll';
    $('#dlg-log-state').textContent = r.ok ? `✅ Testmail an ${to} gesendet` : `❌ Fehler: ${r.error || 'unbekannt'}`;
    $('#dlg-log-state').style.color = r.ok ? 'var(--green)' : 'var(--red)';
    $('#dlg-log-pre').textContent = (r.log || []).join('\n') || '(kein Protokoll)';
    if (!$('#dlg-log').open) $('#dlg-log').showModal();
  } catch (e) {
    if (e.message !== 'auth') toast(e.message || 'Senden fehlgeschlagen', 'err', 5000);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}
async function loadMailLog() {
  const r = await api('/api/admin/mail-log');
  if (r.notReady) { $('#mail-notready').hidden = false; $('#mail-log').innerHTML = '<tr><td class="empty">Das Versandprotokoll ist verfügbar, sobald der E-Mail-Versand eingerichtet ist.</td></tr>'; return; }
  if (!r.ok) { $('#mail-log').innerHTML = `<tr><td class="empty">${esc(r.error || 'Fehler')}</td></tr>`; return; }
  $('#mail-notready').hidden = true;
  const entries = r.entries || [];
  const mailOn = r.config ? !!r.config.active : !!DATA.settings.mail?.enabled;
  // Zustände aus lib/mailer.js (gesendet/fehler/wartet/deaktiviert) — Fehler mit Meldung, Rest mit Erklärung
  const state = (e) => (e.status === 'failed' || e.status === 'fehler' ? `❌ ${e.endgueltig ? 'nicht zugestellt: ' : ''}${esc(e.error || 'Fehler')}`
    : e.status === 'wartet' ? `⏳ nächster Versuch ${e.nextAt ? fmtDT(e.nextAt) : 'gleich'}`
      : { sent: '✅ gesendet', gesendet: '✅ gesendet', deaktiviert: '⏸ nicht gesendet — Versand aus' }[e.status] || esc(e.status || ''));
  // „Erneut“ nur, wo es klappt: nicht Zugestelltes aus dem Speicher (wartend: ohne die Wartezeit), Zugestelltes nur, wenn der Server
  // es neu erzeugen kann (resendable) — nicht bei ausgeschaltetem Versand. Sonst der Weg über die Bestellung.
  const canResend = (e) => e.resendable && !(e.status === 'deaktiviert' && !mailOn);
  const knopf = (e) => {
    if (canResend(e)) return `<button class="ghost mini" onclick="mailResend('${esc(e.id)}','${esc(e.status)}')">${e.status === 'wartet' ? '↻ Jetzt senden' : '↻ Erneut'}</button>`;
    const oid = e.orderId || e.ref;
    return DATA.orders.some((o) => o.orderId === oid) && e.status !== 'deaktiviert' && !/^admin-/.test(e.kind || '')
      ? `<button class="link" onclick="openOrder('${esc(oid)}')" title="Mail in der Bestellung neu senden">→ Bestellung</button>` : '';
  };
  $('#mail-log').innerHTML = `<thead><tr><th>Zeit</th><th>An</th><th>Betreff</th><th>Art</th><th>Bezug</th><th>Status</th><th></th></tr></thead><tbody>` +
    entries.map((e) => `<tr>
      <td data-l="Zeit"><small>${fmtDT(e.sentAt || e.createdAt)}</small></td>
      <td data-l="An">${esc(e.to)}</td>
      <td data-l="Betreff">${esc(e.subject)}</td>
      <td data-l="Art"><span class="badge">${esc(e.kind || '')}</span></td>
      <td data-l="Bezug">${mailRef(e.ref)}</td>
      <td data-l="Status"><span title="${esc(e.error || '')}">${state(e)}</span>${e.attempts > 1 ? ` <small class="muted">(${e.attempts}×)</small>` : ''}</td>
      <td>${knopf(e)}</td>
    </tr>`).join('') + '</tbody>' + (!entries.length ? '<tr><td colspan="7" class="empty">Noch keine E-Mails versendet.</td></tr>' : '');
}
/** Bezug eines Protokolleintrags: Bestellnummer (öffnet den Drawer) oder Kundenkonto (Willkommen/Passwort) */
function mailRef(ref) {
  if (!ref) return '—';
  if (DATA.orders.some((o) => o.orderId === ref)) return `<button class="link" onclick="openOrder('${esc(ref)}')">${esc(ref)}</button>`;
  const u = USERS.find((x) => x.id === ref);
  return u ? `<small>👤 ${esc(u.name)}</small>` : `<small class="muted">${esc(ref)}</small>`;
}
async function mailResend(id, status) {
  if (status === 'gesendet' && !confirm('Diese E-Mail ist schon zugestellt. Noch einmal senden? (Sie wird aus der Bestellung neu erzeugt.)')) return;
  const r = await api('/api/admin/mail-resend', { method: 'POST', body: JSON.stringify({ id }) });
  if (r.notReady) return notReady();
  toast(r.ok ? 'E-Mail gesendet' : (r.error || 'Fehler'), r.ok ? 'ok' : 'err', r.ok ? 3200 : 6000);
  if (PANE === 'mail') loadMailLog();
  loadMailProbleme();
  if (CUR) bestellungNachladen(CUR);
}
// ---------------------------------------------------------------------------
// Nicht zugestellte Mails — Hinweis in der Übersicht (wie Pflichtangaben) und Zähler am Bereich E-Mail
//   GET /api/admin/mail-probleme → { fehler: [Einträge, endgültig gescheitert, 30 Tage], wartet: n }; „Ausblenden“ quittiert
// ---------------------------------------------------------------------------
let MAIL_PROBLEME = null;
async function loadMailProbleme() {
  let r;
  try { r = await api('/api/admin/mail-probleme'); } catch { return; }
  MAIL_PROBLEME = r.ok ? r : null;
  renderMailProbleme();
}
function renderMailProbleme() {
  const box = $('#dash-mail'), cnt = $('#nav-cnt-mail');
  const f = MAIL_PROBLEME?.fehler || [], w = MAIL_PROBLEME?.wartet || 0;
  if (cnt) cnt.textContent = f.length || '';
  if (!box) return;
  box.hidden = !f.length && !w;
  if (box.hidden) { box.innerHTML = ''; return; }
  const ref = (e) => (DATA.orders.some((o) => o.orderId === (e.orderId || e.ref)) ? ` · <button class="link" onclick="openOrder('${esc(e.orderId || e.ref)}')">${esc(e.orderId || e.ref)}</button>` : '');
  const items = f.slice(0, 6).map((e) => `<li><b>${esc(e.subject)}</b> an ${esc(e.to)}${ref(e)}<br><small>${fmtDT(e.createdAt)} · ${esc(e.error || 'Fehler')}</small>
      ${e.resendable ? `<button class="ghost mini" onclick="mailResend('${esc(e.id)}','${esc(e.status)}')">↻ Erneut</button>` : ''}
      <button class="ghost mini" onclick="mailQuittieren('${esc(e.id)}')" title="Aus der Übersicht nehmen — im Versandprotokoll bleibt sie">Ausblenden</button></li>`).join('');
  box.innerHTML = `<div class="pf-text"><span class="pf-title">✉️ ${f.length ? `${f.length === 1 ? 'Eine E-Mail' : `${f.length} E-Mails`} nicht zugestellt` : 'E-Mails warten auf Zustellung'}</span>
      ${items ? `<ul>${items}</ul>` : ''}${f.length > 6 ? `<p class="pf-why">+ ${f.length - 6} weitere im Versandprotokoll</p>` : ''}
      ${w ? `<p class="pf-why">⏳ ${w === 1 ? 'Eine Mail wartet' : `${w} Mails warten`} auf einen weiteren Versuch — der Mailserver war nicht erreichbar. Der Shop versucht es bis zu 31 Stunden lang automatisch.</p>` : ''}
      ${f.length ? '<p class="pf-why">Diese Mails sind nicht angekommen. „Erneut“ schickt sie noch einmal — oder in der Bestellung neu senden.</p>' : ''}</div>
    <button class="acc" onclick="show('mail')">Zum Versandprotokoll</button>`;
}
async function mailQuittieren(id) {
  const r = await api('/api/admin/mail-quittieren', { method: 'POST', body: JSON.stringify({ id }) });
  if (!r.ok) return toast(r.error || 'Fehler', 'err');
  loadMailProbleme();
}

// ---------------------------------------------------------------------------
// Firma, Shop-Angaben, Rechtstexte (settings.company / .shop / .legal) + Pflichtangaben-Check
// Der Hinweis erscheint in der Übersicht (gespeicherter Stand) und oben im Bereich Firma (Formular, live beim Tippen),
// solange Pflichtangaben fehlen oder noch Platzhalter sind. Weitere Server-Hinweise (DATA.hinweise, u. a. aus lib/legal.js)
// kommen dazu, wenn der eigene Check sie nicht schon abdeckt.
// ---------------------------------------------------------------------------
/** Früherer stiller Hoster-Standard: ältere Server haben ihn ungefragt gespeichert → muss je Server geprüft werden (wie server.js) */
const ALTER_HOSTER_STANDARD = 'IONOS SE, Elgendorfer Str. 57, 56410 Montabaur';
function fillCompany() {
  const s = DATA.settings, c = s.company || {}, sh = s.shop || {}, lg = s.legal || {};
  $('#c-name').value = c.name || ''; $('#c-owner').value = c.owner || ''; $('#c-street').value = c.street || '';
  $('#c-zip').value = c.zip || ''; $('#c-city').value = c.city || ''; $('#c-country').value = c.country || 'Deutschland';
  $('#c-email').value = c.email || ''; $('#c-phone').value = c.phone || '';
  $('#c-steuernr').value = c.steuerNr || ''; $('#c-ustid').value = c.ustId || ''; $('#c-widnr').value = c.wIdNr || ''; $('#c-iban').value = c.iban || '';
  $('#c-bic').value = c.bic || ''; $('#c-bank').value = c.bank || ''; $('#c-prefix').value = s.invoicePrefix || '';
  $('#c-credit-prefix').value = s.creditPrefix || '';   // Gutschriftnummern (Reklamation): Präfix + nextCredit
  $('#c-klein').checked = !!c.kleinunternehmer;
  $('#sh-lieferzeit').value = sh.lieferzeit || ''; $('#sh-liefergebiet').value = sh.liefergebiet || '';
  $('#lg-hoster').value = lg.hoster || ''; $('#lg-serverort').value = lg.serverOrt || '';
  // Ältere Server ohne die Felder: Hoster eingetragen = AV bestätigt (außer dem früheren Standard), Mail-Versand über Anbieter (wie sanitizeLegal im Server)
  $('#lg-av').checked = lg.avVertrag === undefined ? !!lg.hoster && lg.hoster !== ALTER_HOSTER_STANDARD : lg.avVertrag === true;
  $('#lg-mailversand').value = lg.mailVersand === 'eigen' ? 'eigen' : 'anbieter'; $('#lg-mailanbieter').value = lg.mailAnbieter || '';
  renderPflicht();
}
/** Rechtstexte-Felder für den Patch (legal) — leer bleibt leer, der Server prüft */
const legalForm = () => ({
  hoster: $('#lg-hoster').value, serverOrt: $('#lg-serverort').value, avVertrag: $('#lg-av').checked,
  mailVersand: $('#lg-mailversand').value, mailAnbieter: $('#lg-mailanbieter').value,
});
/** Deutlicher Hinweis direkt in der Karte Rechtstexte, solange Hoster, Standort oder AV-Bestätigung fehlen (live beim Tippen) */
function renderLegalWarn() {
  const f = legalForm(), t = (v) => String(v || '').trim();
  const fehlt = [
    !t(f.hoster) && 'Hoster fehlt — die Datenschutzerklärung nennt dann nur „einen Hosting-Anbieter“.',
    t(f.hoster) === ALTER_HOSTER_STANDARD && !f.avVertrag && 'Hoster ist noch der frühere Standardwert (IONOS) — bitte prüfen, ob dieser Server wirklich dort läuft; sonst den richtigen Hoster samt Serverstandort eintragen.',
    !t(f.serverOrt) && 'Serverstandort fehlt.',
    t(f.hoster) && !f.avVertrag && 'AV-Vertrag mit dem Hoster nicht bestätigt — die Datenschutzerklärung erwähnt ihn dann nicht. Vertrag abschließen (meist online im Kundenkonto des Hosters) und das Häkchen setzen.',
  ].filter(Boolean);
  const box = $('#lg-warn');
  box.hidden = !fehlt.length;
  box.innerHTML = fehlt.length ? `<div class="pf-text"><span class="pf-title">⚠️ Rechtstexte unvollständig</span><ul>${fehlt.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  $('#lg-mailanbieter-row').hidden = f.mailVersand === 'eigen';
}
/** Firmendaten aus dem Formular — vollständig wie bisher (der Server prüft, trimmt und kürzt; S1) */
function companyForm() {
  const v = (id) => $(id).value;
  return {
    name: v('#c-name'), owner: v('#c-owner'), street: v('#c-street'), zip: v('#c-zip'), city: v('#c-city'), country: v('#c-country'),
    email: v('#c-email'), phone: v('#c-phone'), ustId: v('#c-ustid'), wIdNr: v('#c-widnr'), steuerNr: v('#c-steuernr'), kleinunternehmer: $('#c-klein').checked,
    iban: v('#c-iban'), bic: v('#c-bic'), bank: v('#c-bank'),
  };
}
const PLATZHALTER = { street: /musterstra(ß|ss)e/i, zip: /^0{5}$/, city: /musterstadt/i };   // wie PLATZHALTER_RE in lib/legal.js
/** Fehlende Pflichtangaben bzw. Platzhalter → [{ feld: Input-ID, text, adresse? }] */
function pflichtLuecken(c = {}) {
  const t = (v) => String(v ?? '').trim();
  const out = [];
  const platz = (k, label) => {
    const v = t(c[k]);
    if (!v) out.push({ feld: `c-${k}`, text: `${label} fehlt`, adresse: true });
    else if (PLATZHALTER[k].test(v)) out.push({ feld: `c-${k}`, text: `${label} ist noch der Platzhalter „${v}“`, adresse: true });
  };
  if (!t(c.owner)) out.push({ feld: 'c-owner', text: 'Inhaber:in fehlt (Vor- und Nachname)' });
  platz('street', 'Straße'); platz('zip', 'PLZ'); platz('city', 'Ort');
  if (!t(c.email)) out.push({ feld: 'c-email', text: 'E-Mail-Adresse fehlt' });
  // Telefon: steht in Art. 246a § 1 Abs. 1 Nr. 2 EGBGB neben Anschrift und E-Mail (wie legalWarnings() in lib/legal.js)
  if (!t(c.phone)) out.push({ feld: 'c-phone', text: 'Telefonnummer fehlt — Pflichtinformation für Online-Verträge (Art. 246a EGBGB)' });
  // IBAN: nur relevant, weil Vorkasse angeboten wird — „DE00 …“ ist der Platzhalter aus der Grundeinstellung
  const iban = t(c.iban).replace(/\s+/g, '').toUpperCase();
  if (!iban) out.push({ feld: 'c-iban', text: 'IBAN fehlt — Vorkasse-Kundschaft überweist dorthin' });
  else if (iban.startsWith('DE00')) out.push({ feld: 'c-iban', text: 'IBAN ist noch der Platzhalter „DE00 …“ — Vorkasse-Kundschaft überweist dorthin' });
  else if (!ibanOk(iban)) out.push({ feld: 'c-iban', text: 'IBAN-Prüfziffer stimmt nicht — bitte auf Tippfehler prüfen' });
  // § 34a UStDV: auch Kleinunternehmer-Rechnungen (über 250 €) tragen Steuernummer oder USt-IdNr. — wie settingsHinweise() im Server
  if (!t(c.steuerNr) && !t(c.ustId)) out.push({ feld: 'c-steuernr', text: c.kleinunternehmer ? 'Steuernummer fehlt — auch als Kleinunternehmer Pflicht auf Rechnungen über 250 € (§ 34a UStDV)' : 'Steuernummer oder USt-IdNr. fehlt — ohne Kleinunternehmerregelung Pflicht auf jeder Rechnung' });
  return out;
}
/** IBAN-Prüfziffer (mod 97) wie ibanPruefzifferOk() im Server — nur Hinweis, gespeichert wird trotzdem */
function ibanOk(iban) {
  const c = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(c)) return false;
  let rest = 0;
  for (const ch of c.slice(4) + c.slice(0, 4)) for (const d of (/\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55))) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}
/** Server-Hinweise, die der eigene Check nicht schon abdeckt (Inhaber, Anschrift, E-Mail, Telefon, Steuer stehen dort bzw. im Formular) */
const HINWEIS_DOPPELT = /inhaber|anschrift|e-mail|telefon|steuernummer|ust-idnr|iban/i;
const serverHinweise = () => (Array.isArray(DATA?.hinweise) ? DATA.hinweise : []).map((h) => String(h || '').trim()).filter((h) => h && !HINWEIS_DOPPELT.test(h));
function pflichtHTML(list, extra, inForm) {
  const items = list.map((l) => `<li>${inForm ? `<button class="link" data-pf-focus="${esc(l.feld)}">${esc(l.text)}</button>` : esc(l.text)}</li>`)
    .concat(extra.map((h) => `<li>${esc(h)}${inForm ? '' : paypalPruefenHTML(h)}</li>`)).join('');
  const nurIban = list.length && list.every((l) => l.feld === 'c-iban');
  const why = nurIban ? 'Bestellbestätigung und Rechnung nennen die IBAN für die Überweisung.'
    : ['Impressum und Rechnungen zeigen diese Daten.', list.some((l) => l.adresse) ? 'Rechnungen ohne vollständige Anschrift sind nicht ordnungsgemäß.' : ''].filter(Boolean).join(' ');
  return `<div class="pf-text"><span class="pf-title">⚠️ ${list.length ? 'Pflichtangaben fehlen' : 'Bitte prüfen'}</span>
      <ul>${items}</ul>${list.length ? `<p class="pf-why">${why}</p>` : ''}</div>
    ${inForm ? '' : '<button class="acc" data-pf-go>Jetzt ergänzen</button>'}`;
}
/**
 * Hinweis „PayPal-Einzug unklar bzw. unterbrochen“ (DATA.paypalUnklar = IDs, die in den Hinweisen stehen): Knopf „Bei PayPal prüfen“
 * und Platz für das Ergebnis (paypalPruefen)
 */
function paypalPruefenHTML(h) {
  const id = (Array.isArray(DATA?.paypalUnklar) ? DATA.paypalUnklar : []).find((x) => h.includes(x));
  return id ? ` <button class="link" data-pp-pruefen="${esc(id)}">Bei PayPal prüfen</button><span data-pp-ergebnis="${esc(id)}"></span>` : '';
}
/**
 * „Bei PayPal prüfen“: dieselbe Nachfrage wie alle 10 Minuten im Server — geklärt → Meldung, Hinweise neu; noch offen (auch 'frueh':
 * kein Einzug, aber der letzte Versuch ist keine 10 Minuten her) → Text in der Zeile. Ist PayPal nicht erreichbar, darf der Inhaber
 * nach einem Blick in sein PayPal-Konto freigeben, mit Bestätigung hier in der Zeile (schritt 'frei' → 'frei-ja')
 */
async function paypalPruefen(id, schritt = 'pruefen') {
  const box = [...document.querySelectorAll('[data-pp-ergebnis]')].find((el) => el.dataset.ppErgebnis === id);
  if (!box) return;
  if (schritt === 'abbrechen') { box.textContent = ''; return; }
  if (schritt === 'frei') {
    box.innerHTML = `<br><b>Wirklich freigeben?</b> Nur, wenn die Zahlung ${esc(id)} in deinem PayPal-Konto <b>nicht</b> abgebucht ist – ein Gutschein bzw. Guthaben daran zählt dann nicht mehr fest. `
      + `<button class="link" data-pp-frei-ja="${esc(id)}">Ja, nicht abgebucht – freigeben</button> · <button class="link" data-pp-abbrechen="${esc(id)}">Abbrechen</button>`;
    return;
  }
  box.textContent = ' … frage bei PayPal nach';
  const r = await api('/api/admin/paypal-pruefen', { method: 'POST', body: JSON.stringify({ id, freigeben: schritt === 'frei-ja' }) });
  if (!r.ok) { box.textContent = ''; toast(r.error || 'Prüfen hat nicht geklappt', 'err', 6000); return; }
  if (['unklar', 'laeuft', 'frueh'].includes(r.ergebnis)) {   // offen — „freigeben“ nur, wenn PayPal nicht erreichbar ist
    box.innerHTML = `<br>${esc(r.text)}${r.ergebnis === 'unklar' && istInhaber() ? ` <button class="link" data-pp-frei="${esc(id)}">In meinem PayPal-Konto nachgesehen: nicht abgebucht – freigeben</button>` : ''}`;
    return;
  }
  toast(r.text, 'ok', 8000);
  try { const d = await api('/api/admin/data'); if (d.ok) { DATA.hinweise = d.hinweise; DATA.paypalUnklar = d.paypalUnklar; } } catch { /* 401 → Anmeldung */ }
  renderPflicht();
}
function renderPflicht() {
  if (!DATA) return;
  const extra = serverHinweise();
  const saved = pflichtLuecken(DATA.settings.company || {});
  const dash = $('#dash-pflicht');
  dash.hidden = !saved.length && !extra.length;
  dash.innerHTML = dash.hidden ? '' : pflichtHTML(saved, extra, false);
  const live = pflichtLuecken(companyForm());   // Formular: wird beim Tippen kürzer
  const comp = $('#company-pflicht');
  comp.hidden = !live.length && !extra.length;
  comp.innerHTML = comp.hidden ? '' : pflichtHTML(live, extra, true);
  const miss = new Set(live.map((l) => l.feld));
  if (miss.has('c-steuernr')) miss.add('c-ustid');
  for (const id of ['c-owner', 'c-street', 'c-zip', 'c-city', 'c-email', 'c-phone', 'c-iban', 'c-steuernr', 'c-ustid']) $(`#${id}`).classList.toggle('miss', miss.has(id));
  // Telefon: Punkt im Hinweis (Art. 246a EGBGB) und zusätzlich eine erklärende Zeile unter dem Feld, solange es leer ist
  $('#c-phone-hint').hidden = !!$('#c-phone').value.trim();
  renderLegalWarn();
}
/** „Jetzt ergänzen“ / Klick auf einen Punkt: Bereich Firma, erstes fehlendes (bzw. angeklicktes) Feld fokussieren */
function pflichtFocus(feld) {
  if (PANE !== 'company') show('company');
  const id = feld || pflichtLuecken(companyForm())[0]?.feld;
  const el = id && $(`#${id}`);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.focus({ preventScroll: true });
}
/**
 * Nach dem Speichern: vom Server geprüfte Angaben übernehmen (IBAN in Vierergruppen, USt-IdNr. groß, leere Shop-/Rechtsfelder
 * = Standardwerte) und die Hinweise neu berechnen. Schlägt das Nachladen fehl, bleibt der gesendete Stand stehen.
 */
async function reloadCompany() {
  try {
    const d = await api('/api/admin/data');
    if (d.ok && d.settings) {
      const prefixVorher = { invoicePrefix: DATA.settings.invoicePrefix, creditPrefix: DATA.settings.creditPrefix };
      for (const k of ['company', 'shop', 'legal', 'invoicePrefix', 'creditPrefix', 'nextInvoice', 'nextCredit']) if (d.settings[k] !== undefined) DATA.settings[k] = d.settings[k];
      DATA.hinweise = d.hinweise;
      if (!dirty) fillCompany();
      else {
        // Präfix-Felder, die niemand angefasst hat, auch bei ungespeicherten Änderungen auf den Server-Stand (Jahreswechsel)
        if ($('#c-prefix').value === String(prefixVorher.invoicePrefix || '')) $('#c-prefix').value = DATA.settings.invoicePrefix || '';
        if ($('#c-credit-prefix').value === String(prefixVorher.creditPrefix || '')) $('#c-credit-prefix').value = DATA.settings.creditPrefix || '';
      }
    }
  } catch { /* 401 → Login; sonst bleibt der gesendete Stand */ }
  renderPflicht();
}

// ---------------------------------------------------------------------------
// Einstellungen befüllen & speichern
// ---------------------------------------------------------------------------
function fillSettings() {
  const s = DATA.settings;
  $('#s-prod-eierbecher').checked = s.produkte?.eierbecher === true;   // Produktschalter (fehlt → aus), vor renderAktionen (Option „Nur Eierbecher“)
  if ($('#s-prod-lampe')) $('#s-prod-lampe').checked = s.produkte?.lampe !== false;   // Lampenschirme bestellbar (fehlt → an)
  if ($('#s-stl-download')) $('#s-stl-download').checked = s.shop?.stlDownload !== false;   // Druckdatei-Download (fehlt → an)
  $('#s-egg-single').value = s.pricing.eierbecher.single;
  $('#s-egg-saucer').value = s.pricing.eierbecher.untersetzer;
  $('#s-vase-single').value = s.pricing.vase.single;
  $('#s-gravur').value = s.pricing.gravur ?? 3;
  // Aufpreise (Vertrag): Farbschrift zusätzlich zur Gravur, Muster je Key — fehlender Key = 0 (leeres Feld)
  $('#s-farbschrift').value = euroField(s.pricing.farbschrift ?? 0);
  for (const k of MUSTER_KEYS) $(`#s-muster-${k}`).value = euroField(s.pricing.muster?.[k] ?? 0);
  $('#s-vol-pct').value = s.pricing.volumen?.prozent ?? 60;
  $('#s-vol-eur').value = s.pricing.volumen?.euro ?? 0;
  $('#s-ship-flat').value = s.pricing.shipping.flat;
  $('#s-ship-free').value = s.pricing.shipping.freeFrom;
  tiers.egg = structuredClone(s.pricing.eierbecher.discounts || []);
  tiers.vase = structuredClone(s.pricing.vase.discounts || []);
  colors = structuredClone(s.colors || []);
  coupons = structuredClone(s.coupons || []);
  couponsLoeschen = [];
  for (const c of coupons) c.mitAktion = !!c.mitAktion;   // Migration: fehlt → nicht mit Aktion kombinierbar
  aktionen = structuredClone(Array.isArray(s.aktionen) ? s.aktionen : []);
  for (const a of aktionen) a.muster = akMusterNorm(a.muster);   // Migration: fehlt/unbekannt → [] (= alle Oberflächen)
  AK_OFFSET = DATA.serverNow ? (Date.parse(DATA.serverNow) - Date.now()) || 0 : 0;   // Countdown nach Serverzeit
  renderTiers(); renderColors(); renderCoupons(); renderAktionen(); renderDashAktion();
  fillCompany();
  $('#pp-id').value = s.paypal?.clientId || ''; $('#pp-secret').value = s.paypal?.secret || '';
  // Der Server liefert das Secret nie aus (secret leer, secretSet) — leer lassen = gespeichertes behalten (wie beim SMTP-Passwort)
  $('#pp-secret').placeholder = s.paypal?.secretSet ? GESPEICHERT_PLATZHALTER : '';
  $('#pp-secret').title = s.paypal?.secretSet ? GESPEICHERT_TITEL : '';
  $('#pp-enabled').checked = !!s.paypal?.enabled; $('#pp-sandbox').checked = !!s.paypal?.sandbox;
  fillMail(s.mail);
  const p = s.printing || {};
  $('#p-min-egg').value = p.minutesEgg ?? 75; $('#p-g-egg').value = p.gramsEgg ?? 22;
  $('#p-min-vase').value = p.minutesVase ?? 210; $('#p-g-vase').value = p.gramsVase ?? 110;
  $('#s-wartung').checked = !!s.wartung?.aktiv; $('#s-wartung-kw').value = '';
  $('#s-wartung-hint').textContent = s.wartung?.kennwortGesetzt
    ? 'Besucher sehen eine Wartungsseite — Rechtsseiten, „Vertrag widerrufen“ und Rechnungslinks bleiben erreichbar; mit dem Kennwort sieht man den Shop 30 Tage lang normal. Ein neues Kennwort sperrt alle bisherigen Freigaben.'
    : 'Noch kein Zugangskennwort gesetzt — zum Einschalten bitte eines eintragen.';
  const info = DATA.info || {};
  $('#sys-info').innerHTML = `<dt>Node</dt><dd>${esc(info.node || '—')}</dd><dt>Läuft seit</dt><dd>${info.startedAt ? fmtDT(info.startedAt) : '—'} (${info.uptime != null ? fmtDur(info.uptime / 60) : '—'})</dd><dt>Bestellungen</dt><dd>${DATA.orders.length}</dd><dt>Kundenkonten</dt><dd>${USERS.length}</dd><dt>Nächste Rechnung</dt><dd>${esc(naechsteBelegNr(s.invoicePrefix || 'RE-2026-', s.nextInvoice))}</dd><dt>Nächste Gutschrift</dt><dd>${esc(naechsteBelegNr(s.creditPrefix || 'GS-2026-', s.nextCredit))}</dd><dt>Produkte im Shop</dt><dd>${['Vasen', produktAn('eierbecher') && 'Eierbecher', produktAn('lampe') && 'Lampenschirme'].filter(Boolean).join(', ')}</dd>`;
  $('#side-foot').textContent = `Node ${info.node || ''} · seit ${info.startedAt ? fmtDT(info.startedAt) : '—'}`;
  applyProduktSchalter();
  if (typeof startseiteFuellen === 'function') startseiteFuellen();   // Bereich „Startseite“ (js/admin/startseite.js)
  lampenPreisFuellen();   // Lampenschirme – Verkaufspreise (Preise & Gutscheine)
  setDirty(false);
  if ($('#reload-btn')) $('#reload-btn').hidden = true;
}
/**
 * Produktschalter anwenden (Vertrag „Nur Vasen“, Punkt 4): <body class="eierbecher-aus"> blendet alle Elemente mit
 * data-produkt="eierbecher" aus — Grundpreis, Untersetzer, Eierbecher-Staffeln, Druck-Schätzwerte, Bilder-Kategorie,
 * Aktions-Option. Die Felder bleiben im Formular, ihre Werte werden beim Speichern unverändert mitgeschickt.
 * Ohne Argument gilt der Schalter im System-Bereich: Umschalten wirkt sofort in der Oberfläche, im Shop erst nach dem Speichern.
 * Der Schalter „Lampenschirme bestellbar“ blendet nichts aus — er ändert hier nur seinen Hinweistext.
 */
function applyProduktSchalter(on = eierbecherAn()) {
  on = !!on;
  document.body.classList.toggle('eierbecher-aus', !on);
  const hint = $('#s-prod-eierbecher-hint');
  if (hint) hint.textContent = on
    ? 'Aktiv: Eierbecher und Untersetzer sind im Shop bestellbar; Preise, Staffeln und Druck-Schätzwerte sind wieder sichtbar. Wirkt nach dem Speichern.'
    : 'Derzeit deaktiviert. Bestehende Bestellungen und Design-Codes bleiben erhalten; das Produkt kann jederzeit wieder eingeschaltet werden.';
  const lampeHint = $('#s-prod-lampe-hint');
  if (lampeHint) lampeHint.textContent = lampeAn()
    ? 'An: Lampenschirme lassen sich auf /lampen gestalten und bestellen; die Preise stehen unter „Preise & Gutscheine“. Wirkt nach dem Speichern.'
    : 'Aus: /lampen bleibt erreichbar, zeigt aber keinen Preis und nimmt nur Anfragen an (nicht in Suchmaschinen). Bestehende Bestellungen bleiben. Wirkt nach dem Speichern.';
  // Bilder-Kategorie: steht der Upload noch auf „Eierbecher“, auf Galerie zurück, bevor die Option verschwindet
  const cat = $('#img-cat');
  if (cat && !on && cat.value === 'eierbecher') cat.value = 'galerie';
  // <option>-Elemente: display:none greift nicht in jedem Browser (Safari) → zusätzlich hidden + disabled; eine gewählte Option bleibt (Historie)
  for (const o of $$('option[data-produkt="eierbecher"]')) { const keep = on || o.selected; o.hidden = !keep; o.disabled = !keep; }
}
/**
 * Vorschau der nächsten Belegnummer mit automatischem Jahreswechsel (wie belegJahreswechsel() im Server): steht im Präfix
 * eine Jahreszahl vor dem aktuellen Jahr, gilt das aktuelle Jahr und der Zähler beginnt bei 1. Vergebene Nummern bleiben.
 */
function naechsteBelegNr(prefix, next) {
  const p = String(prefix ?? ''), year = new Date().getFullYear();
  let n = Math.max(1, Math.round(Number(next)) || 1), out = p;
  const m = p.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/);
  if (m && Number(m[0]) < year) { out = p.slice(0, m.index) + year + p.slice(m.index + 4); n = 1; }
  return out + String(n).padStart(4, '0');
}
let AENDERUNGEN = 0;      // zählt jede Eingabe in den Einstellungen (Speichern füllt die Felder nur ohne neue Eingaben neu)
function setDirty(v) {
  if (v) AENDERUNGEN++;
  dirty = v;
  const el = $('#save-state');
  el.textContent = v ? 'Ungespeicherte Änderungen' : 'Alles gespeichert';
  el.classList.toggle('dirty', v);
}
/** Aktion so, wie der Server sie erwartet (Vertrag Punkt 1/8 + Oberflächen 1): getrimmte Texte, ganze Prozent, ISO-UTC, echte Booleans, muster als Key-Liste ([] = alle; musterWahl bleibt UI-intern) */
const akPayload = (a) => ({
  id: String(a.id || newAktionId()), name: String(a.name || '').trim().slice(0, 60), prozent: Math.round(Number(a.prozent)),
  start: a.start, ende: a.ende, produkte: AK_PRODUKTE[a.produkte] ? a.produkte : 'alle', muster: akMusterNorm(a.muster),
  mengenrabatt: !!a.mengenrabatt, hinweis: String(a.hinweis || '').trim().slice(0, 120), aktiv: !!a.aktiv,
});
/** Preisfelder, die nicht leer sein dürfen: [id, Bezeichnung, Hinweis zur 0] */
const PFLICHT_ZAHLEN = [
  ['s-vase-single', 'Vase (€/Stück)'], ['s-egg-single', 'Eierbecher (€/Stück)'], ['s-egg-saucer', 'Untersetzer (€/Stück)'],
  ['s-gravur', 'Gravur-Aufpreis (€/Stück)', '0 = ohne Aufpreis'], ['s-vol-pct', 'Größenaufschlag %', '0 = ohne'], ['s-vol-eur', 'Größenaufschlag €', '0 = ohne'],
  ['s-ship-flat', 'Versand pauschal (€)', '0 = Versand immer kostenlos'], ['s-ship-free', 'Versandfrei ab (€)', '0 = immer versandkostenfrei'],
];
async function saveSettings() {
  // Aktionen vor dem Senden prüfen (der Server lehnt mit 400 ab, ohne etwas zu übernehmen) — zur fehlerhaften Karte springen
  const bad = aktionen.findIndex((a) => akError(a));
  if (bad >= 0) {
    show('aktionen');
    akRefresh(bad);
    $(`#ak-card-${bad}`)?.scrollIntoView?.({ block: 'center' });
    return toast(`Aktion „${String(aktionen[bad].name || '').trim() || bad + 1}“: ${akError(aktionen[bad])}`, 'err', 5000);
  }
  // Pflicht-Zahlen: Ein leeres Feld ergäbe sonst still 0 (+'' === 0) — z. B. „Versandfrei ab“ leer = immer versandkostenfrei,
  // „Versand pauschal“ leer = Versand umsonst. 0 gilt nur, wenn sie dasteht (Aufpreise je Muster/Farbschrift: leer = 0, wie angezeigt)
  const leer = PFLICHT_ZAHLEN.find(([id]) => { const el = $(`#${id}`); return el && (el.value.trim() === '' || !Number.isFinite(Number(el.value))); });
  if (leer) {
    show('pricing');
    $(`#${leer[0]}`).focus();
    return toast(`Preise: „${leer[1]}“ ist leer – bitte eine Zahl eintragen${leer[2] ? ` (${leer[2]})` : ''}. Gespeichert wurde nichts.`, 'err', 7000);
  }
  // Lampenschirme – Verkaufspreise: dieselbe Prüfung wie im Server (lampen-produkt.js) — Fehler am Feld, nichts wird gesendet
  const lpFehler = lampenPreisFehler();
  if (lpFehler) {
    show('pricing');
    $(`#lp-${lpFehler.feld || 'grund'}`)?.focus();
    return toast(`${lpFehler.fehler}. Gespeichert wurde nichts.`, 'err', 7000);
  }
  // Farbaufpreis je Farbe immer als Zahl ≥ 0 mitschicken (ältere Farben ohne Feld → 0)
  for (const c of colors) c.aufpreis = euro(c.aufpreis);
  for (const c of coupons) c.mitAktion = !!c.mitAktion;   // Gutscheine: mitAktion als echter Boolean
  aktionen = aktionen.map(akPayload);
  const patch = {
    pricing: {
      currency: 'EUR',
      eierbecher: { single: +$('#s-egg-single').value, untersetzer: +$('#s-egg-saucer').value, discounts: tiers.egg },
      vase: { single: +$('#s-vase-single').value, discounts: tiers.vase },
      ...($('#lp-karte') ? { lampe: lampenPreisForm() } : {}),   // Lampenschirme — fehlt das Feld (Tab von früher), behält der Server seine Werte
      gravur: +$('#s-gravur').value,
      // Aufpreise: pricing wird serverseitig als Ganzes ersetzt → alle Muster-Keys explizit (0 = kein Aufpreis)
      farbschrift: euro($('#s-farbschrift').value),
      muster: Object.fromEntries(MUSTER_KEYS.map((k) => [k, euro($(`#s-muster-${k}`).value)])),
      volumen: { prozent: +$('#s-vol-pct').value, euro: +$('#s-vol-eur').value },
      shipping: { flat: +$('#s-ship-flat').value, freeFrom: +$('#s-ship-free').value },
    },
    company: companyForm(),
    // Shop-Angaben und Rechtstexte als eigene Wurzel-Schlüssel (S1) — leer = Standardwert des Servers
    shop: { lieferzeit: $('#sh-lieferzeit').value, liefergebiet: $('#sh-liefergebiet').value, ...($('#s-stl-download') ? { stlDownload: $('#s-stl-download').checked } : {}) },
    legal: legalForm(),
    paypal: { enabled: $('#pp-enabled').checked, sandbox: $('#pp-sandbox').checked, clientId: $('#pp-id').value, secret: $('#pp-secret').value },
    mail: mailForm(),
    printing: { minutesEgg: +$('#p-min-egg').value || 75, gramsEgg: +$('#p-g-egg').value || 22, minutesVase: +$('#p-min-vase').value || 210, gramsVase: +$('#p-g-vase').value || 110 },
    // Nummernkreise nur mitschicken, wenn das Feld wirklich geändert wurde: Der Server stellt das Präfix beim ersten Beleg eines
    // neuen Jahres selbst um — ein vorher geladener Tab trüge sonst beim nächsten Speichern das alte Jahr zurück (doppelte Nummern)
    ...($('#c-prefix').value.trim() !== String(DATA.settings.invoicePrefix || '') ? { invoicePrefix: $('#c-prefix').value } : {}),
    ...($('#c-credit-prefix').value.trim() !== String(DATA.settings.creditPrefix || '') ? { creditPrefix: $('#c-credit-prefix').value } : {}),
    // Produktschalter (Vasen sind immer an): Eierbecher- und Lampenpreise oben gehen auch bei „aus“ unverändert mit
    produkte: { eierbecher: $('#s-prod-eierbecher').checked, ...($('#s-prod-lampe') ? { lampe: $('#s-prod-lampe').checked } : {}) },
    colors, coupons, aktionen,
    // Desktop-Startseite (js/admin/startseite.js): nur die Teile, deren Formular geladen ist — fehlt der Bereich, bleibt settings.startseite unverändert
    ...(typeof startseitePatch === 'function' && startseitePatch() ? { startseite: startseitePatch() } : {}),
    // Guthaben-Codes löscht der Server nur, wenn sie hier stehen (fehlen sie bloß in coupons, bleiben sie — z. B. aus einem älteren Tab)
    ...(couponsLoeschen.length ? { couponsLoeschen: [...couponsLoeschen] } : {}),
  };
  const produktWechsel = patch.produkte.eierbecher !== produktAn('eierbecher');
  const lampeWechsel = patch.produkte.lampe !== undefined && patch.produkte.lampe !== produktAn('lampe');
  // Das eigene Passwort ändert jeder unter „Mein Zugang“ (mit aktuellem Passwort oder Passkey) — nicht mehr über die Einstellungen
  // Stand, auf dem die Eingaben beruhen — der Server lehnt mit 409 ab, wenn inzwischen anderswo gespeichert wurde
  if (Number.isInteger(DATA.settings.rev)) patch.baseRev = DATA.settings.rev;
  // Wartungsmodus nur mitschicken, wenn sich etwas geändert hat (Kennwort nie zurück an die Oberfläche)
  if ($('#s-wartung').checked !== !!DATA.settings.wartung?.aktiv || $('#s-wartung-kw').value) {
    patch.wartung = { aktiv: $('#s-wartung').checked, ...($('#s-wartung-kw').value ? { kennwort: $('#s-wartung-kw').value } : {}) };
  }
  $('#save-btn').disabled = true;
  const aenderungenVorher = AENDERUNGEN;
  try {
    // Zugangsdaten (SMTP, öffentliche Adresse, PayPal-Zugang, Wartungs-Kennwort), Bankverbindung und Absender-/Meldeadressen ändert der
    // Inhaber nur mit frischer Anmeldung — sonst fragt der Server nach (code 'bestaetigen'): kurz Passwort oder Passkey bestätigen, dann
    // wird derselbe Stand noch einmal gesendet
    const r = await mitBestaetigung('Zugangsdaten, Bankverbindung oder Mail-Adressen ändern', () => api('/api/admin/settings', { method: 'POST', body: JSON.stringify(patch) }));
    if (!r.ok && r.abgebrochen) { toast(r.error, 'info'); return; }
    if (!r.ok && r.code === 'stand') return einstellungenKonflikt(r);
    if (!r.ok) throw new Error(r.error || 'Speichern fehlgeschlagen');
    delete patch.baseRev;
    if (patch.wartung) {
      const neuesKw = !!patch.wartung.kennwort;
      $('#s-wartung-kw').value = '';
      patch.wartung = { aktiv: patch.wartung.aktiv, kennwortGesetzt: neuesKw || !!DATA.settings.wartung?.kennwortGesetzt };
      if (neuesKw) toast('Neues Zugangskennwort gesetzt — dieser Browser ist schon freigeschaltet, alle anderen brauchen das neue Kennwort.', 'info', 7000);
    }
    // Gutscheine: gespeicherter Stand des Servers (enthält auch Guthaben-Codes, die dieser Tab noch nicht kannte)
    if (Array.isArray(r.coupons)) { coupons = structuredClone(r.coupons); for (const c of coupons) c.mitAktion = !!c.mitAktion; }
    if (r.couponRest && typeof r.couponRest === 'object') DATA.couponRest = r.couponRest;
    couponsLoeschen = [];
    if (r.settings && typeof r.settings === 'object') {
      // Gespeicherter, geprüfter Stand vom Server (z. B. ein negativer Aufpreis als 0, getrimmte Texte) samt neuem rev —
      // die Felder zeigen ihn, sofern seit dem Absenden nichts mehr getippt wurde (sonst bleiben die neuen Eingaben stehen)
      DATA.settings = r.settings;
      if (AENDERUNGEN === aenderungenVorher) fillSettings();
    } else {
      DATA.settings = { ...DATA.settings, ...patch, colors: structuredClone(colors), coupons: structuredClone(coupons), aktionen: structuredClone(aktionen) };
      delete DATA.settings.couponsLoeschen;
    }
    renderCoupons();
    if (AENDERUNGEN === aenderungenVorher) setDirty(false);
    if ($('#reload-btn')) $('#reload-btn').hidden = true;
    const run = akLaufende(aktionen);
    toast(run.length > 1 ? `Einstellungen gespeichert — ${run.length} Aktionen laufen jetzt im Shop (${run.map((a) => `„${a.name}“ −${a.prozent} % ${aktionScopeLabel(a)}`).join(', ')})`
      : run.length ? `Einstellungen gespeichert — Aktion „${run[0].name}“ (−${run[0].prozent} % ${aktionScopeLabel(run[0])}) läuft jetzt im Shop` : 'Einstellungen gespeichert — wirken sofort im Shop', 'ok');
    if (r.hinweis) toast(r.hinweis, 'info', 7000);   // z. B. Präfix aus einem Tab von vor dem Jahreswechsel nicht übernommen
    if (produktWechsel) toast(patch.produkte.eierbecher ? 'Eierbecher sind jetzt im Shop bestellbar.' : 'Eierbecher sind im Shop ausgeblendet — Bestellungen und Designs bleiben erhalten.', 'info', 5000);
    if (lampeWechsel) toast(patch.produkte.lampe ? 'Lampenschirme sind jetzt bestellbar.' : 'Lampenschirme sind nicht mehr bestellbar — auf /lampen geht nur noch eine Anfrage.', 'info', 5000);
    applyProduktSchalter();
    renderDashAktion();
    if (PANE === 'colors') renderColors();
    if (PANE === 'aktionen') aktionen.forEach((_, i) => akRefresh(i));
    reloadCompany();   // geprüfte Firmen-/Shop-/Rechtsangaben vom Server + Pflichtangaben-Hinweis neu
  } catch (e) {
    if (e.message === 'auth') return;
    toast(e.message, 'err', 6000);
    if (/^Lampenschirme – /.test(e.message) && PANE !== 'pricing') show('pricing');
    // Meldungen zu Firma, Shop-Angaben oder Rechtsangaben (z. B. „Firma: Steuernummer ungültig …“) → dorthin wechseln
    if (/^(Firma|Shop-Angaben|Rechtsangaben)\b/.test(e.message) && PANE !== 'company') show('company');
    else if (typeof startseiteFehler === 'function' && startseiteFehler(e.message) && PANE !== 'startseite') show('startseite');
  } finally { $('#save-btn').disabled = false; }
}

/** 409 beim Speichern: Einstellungen wurden inzwischen anderswo gespeichert — Eingaben bleiben, „↻ Neu laden“ holt den neuen Stand */
function einstellungenKonflikt(r) {
  toast(r.error || 'Inzwischen geändert – bitte neu laden', 'err', 8000);
  $('#save-state').textContent = 'Inzwischen geändert – bitte neu laden';
  $('#save-state').classList.add('dirty');
  if ($('#reload-btn')) $('#reload-btn').hidden = false;
}
async function einstellungenNeuLaden() {
  if (dirty && !confirm('Neu laden zeigt die inzwischen gespeicherten Einstellungen – deine ungespeicherten Änderungen hier gehen dabei verloren. Neu laden?')) return;
  setDirty(false);
  try { await aktualisieren(); } catch (e) { if (e?.message !== 'auth') toast(e?.message || 'Laden fehlgeschlagen', 'err', 6000); return; }
  toast('Einstellungen neu geladen', 'ok');
}

// ---------------------------------------------------------------------------
// Export & Backup
// ---------------------------------------------------------------------------
// Dateien nur speichern, wenn der Server wirklich geliefert hat — sonst lag eine Fehlerseite als „Backup“ im Download-Ordner
async function downloadCSV() {
  let r;
  try { r = await fetch('/api/admin/orders.csv', { headers: { 'x-admin-key': KEY() } }); } catch {
    return toast(`${KEINE_VERBINDUNG} – CSV nicht erstellt, keine Datei gespeichert.`, 'err', 6000);
  }
  if (r.status === 401) { setKey(''); return showLogin('auth'); }
  if (istWartung(r)) return toast(`${wartungFehler(false)} Keine Datei gespeichert.`, 'err', 8000);
  if (!r.ok || !/text\/csv/i.test(r.headers.get('content-type') || '')) return toast(`CSV-Export fehlgeschlagen (${r.status}) – keine Datei gespeichert.`, 'err', 6000);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = 'formsam-bestellungen.csv';
  a.click();
  toast('CSV-Export gestartet', 'ok');
}
async function downloadBackup() {
  const data = await api('/api/admin/export');
  if (!data || data.ok === false || !Array.isArray(data.orders)) return toast(`Backup fehlgeschlagen, keine Datei gespeichert: ${data?.error || 'unerwartete Antwort vom Server'}`, 'err', 6000);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `formsam-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  toast('Backup heruntergeladen', 'ok');
}

// ---------------------------------------------------------------------------
// Mein Zugang (jeder Benutzer): Passkeys, Passwort, Sitzungen — und Rolle in der Oberfläche
// ---------------------------------------------------------------------------
/** Rolle anwenden: Bereiche/Knöpfe nur für den Inhaber ausblenden, Zugangsdaten-Felder für Admins sperren (der Server prüft selbst) */
function rolleAnwenden() {
  const admin = !istInhaber();
  document.body.classList.toggle('rolle-admin', admin);
  for (const el of $$('[data-zugang]')) el.disabled = admin;
  $('#ich-name').textContent = ICH?.name || '';
  $('#ich-chip').title = ICH ? `Mein Zugang – ${ICH.name}${ICH.email ? ` (${ICH.email})` : ''}, ${ICH.rolle === 'inhaber' ? 'Inhaber' : 'Admin'}` : 'Mein Zugang';
}
async function ichLaden() {
  const r = await api('/api/admin/ich');
  if (!r.ok) return toast(r.error || 'Zugang nicht geladen', 'err');
  ICH = r.ich;
  ANMELDE_INFO = { passkey: r.passkey, adresse: r.adresse };
  rolleAnwenden();
  renderZugang();
}
const datumKurz = (iso) => (iso ? fmtDT(iso) : 'noch nie');
function renderZugang() {
  if (!ICH) return;
  $('#zg-sub').textContent = `${ICH.name}${ICH.email ? ` · ${ICH.email}` : ''} · ${ICH.rolle === 'inhaber' ? 'Inhaber (alle Rechte)' : 'Admin'}`;
  const pk = ICH.passkeys || [];
  const einzig = !ICH.hatPasswort && pk.length === 1;
  $('#zg-pk-liste').innerHTML = pk.length ? pk.map((x) => `<div class="pk-item">
      <span class="pk-name">🔑 ${esc(x.name)}</span>
      <span class="pk-aktionen"><button class="ghost mini" data-pk-umbenennen="${esc(x.id)}">Umbenennen</button>
      <button class="ghost mini del" data-pk-loeschen="${esc(x.id)}" ${einzig ? 'disabled title="Deine einzige Anmeldung – erst ein Passwort oder einen weiteren Passkey anlegen"' : ''}>Löschen</button></span>
      <span class="pk-meta">angelegt ${fmtDT(x.createdAt)} · zuletzt benutzt ${datumKurz(x.lastUsedAt)}${x.rpId && x.rpId !== ANMELDE_INFO?.passkey?.rpId ? ` · für ${esc(x.rpId)}` : ''}</span>
    </div>`).join('') : `<p class="muted">Noch kein Passkey${passkeyGeht(ANMELDE_INFO) ? ' – leg einen an, dann meldest du dich ohne Passwort an' : ''}.</p>`;
  const geht = passkeyGeht(ANMELDE_INFO);
  $('#zg-pk-neu').hidden = !geht;
  $('#zg-pk-hint').hidden = geht;
  $('#zg-pk-hint').textContent = geht ? '' : passkeyHinweis(ANMELDE_INFO, 'zugang');
  if (geht && !$('#zg-pk-name').value) $('#zg-pk-name').value = passkeyNameVorschlag(pk);
  // Bestätigung mit Passkey nur anbieten, wo Passkeys gehen
  const pkBest = !!pk.length && geht;
  $('#zg-pw-info').textContent = ICH.hatPasswort
    ? `Zum Ändern das aktuelle Passwort eingeben${pkBest ? ' – oder mit deinem Passkey bestätigen' : ''}. Deine anderen Sitzungen enden dabei.`
    : pkBest ? 'Du hast noch kein Passwort (Anmeldung nur mit Passkey). Ein Passwort ist der Ausweg, falls der Passkey einmal fehlt – zum Festlegen mit dem Passkey bestätigen.'
      : `Du hast noch kein Passwort (Anmeldung nur mit Passkey). Festlegen geht mit Passkey-Bestätigung über ${ANMELDE_INFO?.adresse || 'https://www.formsam.com'}.`;
  $('#zg-pw-alt-l').hidden = !ICH.hatPasswort;
  $('#zg-pw-btn').hidden = !ICH.hatPasswort;
  $('#zg-pw-pk').hidden = !pkBest;
  const n = ICH.sitzungen || 0;
  $('#zg-sitz').textContent = `${n} aktive Sitzung${n === 1 ? '' : 'en'} (je Gerät bzw. Browser eine). Eine Sitzung gilt 12 Stunden, nach 2 Stunden ohne Klick ist Schluss. Zuletzt angemeldet: ${datumKurz(ICH.lastLoginAt)}.`;
  $('#s-meinpw-text').textContent = `Angemeldet als ${ICH.name} (${ICH.rolle === 'inhaber' ? 'Inhaber' : 'Admin'}). Passwort, Passkeys und Sitzungen verwaltest du unter „Mein Zugang“.`;
}
async function passkeyHinzufuegen() {
  const name = $('#zg-pk-name').value.trim() || passkeyNameVorschlag(ICH?.passkeys);
  const btn = $('#zg-pk-btn');
  btn.disabled = true;
  try {
    let s = await api('/api/admin/ich/passkey/start', { method: 'POST', body: '{}' });
    // länger als 10 Minuten nach der Anmeldung: erst bestätigen — danach ein eigener Klick, denn der Browser verlangt für den neuen
    // Passkey eine frische Nutzeraktion (nach einer Passkey-Bestätigung wäre sie schon verbraucht)
    if (s.code === 'bestaetigen') {
      if (!await bestaetigen('Ein neuer Passkey ist ein weiterer Zugang zu deinem Konto', 'Passkey jetzt anlegen')) return;
      s = await api('/api/admin/ich/passkey/start', { method: 'POST', body: '{}' });
    }
    if (!s.ok) return toast(s.error || 'Passkey nicht möglich', 'err', 6000);
    let cred;
    try { cred = await navigator.credentials.create({ publicKey: erstellOptionen(s.optionen) }); } catch (e) { return toast(passkeyAbbruch(e), 'err', 6000); }
    const r = await api('/api/admin/ich/passkey/fertig', { method: 'POST', body: JSON.stringify({ challengeId: s.challengeId, antwort: credZuJson(cred), name }) });
    if (!r.ok) return toast(r.error || 'Passkey nicht gespeichert', 'err', 6000);
    ICH = r.ich;
    $('#zg-pk-name').value = '';
    renderZugang();
    toast(`Passkey „${r.passkey.name}“ angelegt – ab jetzt geht „Mit Passkey anmelden“.`, 'ok', 5000);
  } catch (e) { if (e?.message !== 'auth') toast(e?.message || 'Passkey nicht möglich', 'err'); } finally { btn.disabled = false; }
}
/**
 * Frische Bestätigung (Server: 403 code 'bestaetigen', die Sitzung ist älter als 10 Minuten): mit dem Passwort oder einem eigenen
 * Passkey — danach ist die Sitzung wieder 10 Minuten „frisch“. weiter = Text eines Knopfs, über den es danach weitergeht (für
 * navigator.credentials.create, das einen eigenen Klick braucht). → Promise<boolean> (true = bestätigt)
 */
function bestaetigen(zweck, weiter = '') {
  return new Promise((fertig) => {
    const d = $('#dlg-bestaetigen'), err = $('#dlg-best-err'), pw = $('#dlg-best-pw'), ok = $('#dlg-best-ok'), pkBtn = $('#dlg-best-pk');
    const mitPw = !!ICH?.hatPasswort, mitPk = !!ICH?.passkeys?.length && passkeyGeht(ANMELDE_INFO);
    let erledigt = false;
    const ende = (v) => { if (erledigt) return; erledigt = true; if (d.open) d.close(); pw.value = ''; fertig(v); };
    $('#dlg-best-titel').textContent = '🔐 Kurz bestätigen';
    $('#dlg-best-text').textContent = mitPw || mitPk
      ? `${zweck}. Bitte bestätige kurz, dass du es bist – ${mitPw && mitPk ? 'mit deinem Passwort oder Passkey' : mitPw ? 'mit deinem Passwort' : 'mit deinem Passkey'}. Danach fragt der Admin 10 Minuten lang nicht noch einmal.`
      : `${zweck}. Bitte bestätige kurz, dass du es bist: Melde dich dazu ab und neu an (mit Passkey über ${ANMELDE_INFO?.adresse || 'https://www.formsam.com'}) – danach geht es 10 Minuten lang ohne Nachfrage.`;
    err.textContent = ''; pw.value = '';
    $('#dlg-best-pw-l').hidden = !mitPw; ok.hidden = !mitPw; pkBtn.hidden = !mitPk;
    ok.textContent = 'Bestätigen'; ok.disabled = false; pkBtn.disabled = false;
    /** bestätigt: gleich fertig — oder (weiter) noch ein Klick auf den Weiter-Knopf */
    const bestaetigt = () => {
      if (!weiter) return ende(true);
      $('#dlg-best-titel').textContent = '✓ Bestätigt';
      $('#dlg-best-text').textContent = 'Danke – jetzt geht es weiter.';
      $('#dlg-best-pw-l').hidden = true; pkBtn.hidden = true;
      ok.hidden = false; ok.disabled = false; ok.textContent = weiter;
      ok.onclick = () => ende(true);
      ok.focus();
    };
    const senden = async (body, knopf) => {
      knopf.disabled = true; err.textContent = '';
      try {
        const r = await api('/api/admin/ich/bestaetigen', { method: 'POST', body: JSON.stringify(body) });
        if (!r.ok) { err.textContent = r.error || 'Nicht bestätigt'; if (r.feld === 'alt') pw.focus(); return; }
        bestaetigt();
      } finally { knopf.disabled = false; }
    };
    ok.onclick = () => { if (!pw.value) { err.textContent = 'Bitte dein Passwort eingeben.'; return pw.focus(); } senden({ alt: pw.value }, ok); };
    pw.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } };
    pkBtn.onclick = async () => {
      err.textContent = '';
      const s = await api('/api/admin/ich/bestaetigen/start', { method: 'POST', body: '{}' });
      if (!s.ok) { err.textContent = s.error || 'Bestätigung nicht möglich'; return; }
      let cred;
      try { cred = await navigator.credentials.get({ publicKey: holOptionen(s.optionen) }); } catch (e) { err.textContent = passkeyAbbruch(e); return; }
      await senden({ bestaetigung: { challengeId: s.challengeId, antwort: credZuJson(cred) } }, pkBtn);
    };
    for (const b of d.querySelectorAll('[data-best-abbruch]')) b.onclick = () => ende(false);
    // geschlossen von außen (Esc, Abmeldung mitten in der Arbeit) → nicht bestätigt
    d.addEventListener('close', () => ende(false), { once: true });
    d.showModal();
    if (mitPw) pw.focus(); else if (mitPk) pkBtn.focus();
  });
}
/** Aufruf, der eine frische Sitzung braucht: bei 403 'bestaetigen' erst bestätigen, dann noch einmal */
async function mitBestaetigung(zweck, aufruf) {
  const r = await aufruf();
  if (r?.code !== 'bestaetigen') return r;
  return (await bestaetigen(zweck)) ? aufruf() : { ok: false, abgebrochen: true, error: 'Nicht bestätigt – nichts geändert.' };
}
/** Kleiner Eingabedialog (die Admin-Seite nutzt sonst keine Browser-prompts) — Name eines Passkeys */
function nameAbfragen(titel, wert) {
  return new Promise((ok) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<div class="dlg-head"><h2></h2></div><div class="dlg-body"><input maxlength="60"></div><div class="dlg-foot"><button class="ghost" value="">Abbrechen</button><button value="ok">Speichern</button></div>`;
    d.querySelector('h2').textContent = titel;
    const inp = d.querySelector('input');
    inp.value = wert;
    document.body.appendChild(d);
    const fertig = (v) => { d.close(); d.remove(); ok(v); };
    d.addEventListener('cancel', () => fertig(null));
    d.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => fertig(b.value ? inp.value.trim() : null)));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fertig(inp.value.trim()); } });
    d.showModal();
    inp.select();
  });
}
async function passkeyUmbenennen(id) {
  const pk = ICH?.passkeys?.find((x) => x.id === id);
  if (!pk) return;
  const name = await nameAbfragen('Passkey umbenennen', pk.name);
  if (!name || name === pk.name) return;
  const r = await api('/api/admin/ich/passkey/umbenennen', { method: 'POST', body: JSON.stringify({ id, name }) });
  if (!r.ok) return toast(r.error || 'Nicht gespeichert', 'err');
  ICH = r.ich; renderZugang(); toast('Passkey umbenannt', 'ok');
}
async function passkeyLoeschen(id) {
  const pk = ICH?.passkeys?.find((x) => x.id === id);
  if (!pk || !confirm(`Passkey „${pk.name}“ löschen? Mit ihm kannst du dich danach nicht mehr anmelden, und damit geöffnete Sitzungen auf anderen Geräten enden (auf dem Gerät bleibt er liegen – dort bei Bedarf selbst entfernen).`)) return;
  const r = await api('/api/admin/ich/passkey/loeschen', { method: 'POST', body: JSON.stringify({ id }) });
  if (!r.ok) return toast(r.error || 'Nicht gelöscht', 'err', 6000);
  ICH = r.ich; renderZugang(); toast('Passkey gelöscht', 'ok');
}
/** Eigenes Passwort ändern — mit dem aktuellen Passwort oder (mitPasskey) einer frischen Passkey-Bestätigung */
async function passwortAendern(mitPasskey) {
  const neu = $('#zg-pw-neu').value, neu2 = $('#zg-pw-neu2').value;
  if (neu.trim().length < 8 || neu.trim().length > 200) { $('#zg-pw-neu').focus(); return toast('Neues Passwort: 8 bis 200 Zeichen.', 'err'); }
  if (neu !== neu2) { $('#zg-pw-neu2').focus(); return toast('Die beiden neuen Passwörter stimmen nicht überein.', 'err'); }
  const body = { neu };
  if (mitPasskey) {
    const s = await api('/api/admin/ich/bestaetigen/start', { method: 'POST', body: '{}' });
    if (!s.ok) return toast(s.error || 'Bestätigung nicht möglich', 'err', 6000);
    let cred;
    try { cred = await navigator.credentials.get({ publicKey: holOptionen(s.optionen) }); } catch (e) { return toast(passkeyAbbruch(e), 'err', 6000); }
    body.bestaetigung = { challengeId: s.challengeId, antwort: credZuJson(cred) };
  } else {
    body.alt = $('#zg-pw-alt').value;
    if (!body.alt) { $('#zg-pw-alt').focus(); return toast('Bitte das aktuelle Passwort eingeben (oder mit Passkey bestätigen).', 'err'); }
  }
  const r = await api('/api/admin/ich/passwort', { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) { if (r.feld === 'alt') $('#zg-pw-alt').focus(); return toast(r.error || 'Passwort nicht geändert', 'err', 6000); }
  for (const id of ['#zg-pw-alt', '#zg-pw-neu', '#zg-pw-neu2']) $(id).value = '';
  ICH = r.ich; renderZugang();
  toast(`Passwort geändert${r.beendet ? ` – ${r.beendet} andere Sitzung${r.beendet === 1 ? '' : 'en'} beendet` : ''}.`, 'ok', 5000);
}
async function sitzungenBeenden() {
  if (!confirm('Alle deine Sitzungen beenden – auf allen Geräten, auch hier? Du meldest dich danach neu an.')) return;
  const r = await api('/api/admin/ich/sitzungen-beenden', { method: 'POST', body: '{}' });
  if (!r.ok) return toast(r.error || 'Nicht beendet', 'err');
  setKey(''); NACH_LOGIN = null; ABGEMELDET = true; ICH = null;
  showLogin(`Alle Sitzungen beendet (${r.beendet}). Bitte neu anmelden.`);
}

// ---------------------------------------------------------------------------
// Benutzer (nur Inhaber): Liste, einladen, Rolle/aktiv/Name/E-Mail ändern, neue Einladung, löschen, Passkeys widerrufen
// ---------------------------------------------------------------------------
let BENUTZER = null;      // { benutzer: [...], mailAktiv, wartung, einladungStunden }
let BN_CUR = null;        // im Dialog geöffneter Benutzer (id)
async function loadBenutzer() {
  if (!istInhaber()) return;
  const r = await api('/api/admin/benutzer');
  if (!r.ok) return toast(r.error || 'Benutzer nicht geladen', 'err');
  BENUTZER = r;
  renderBenutzer();
}
const rolleBadge = (r) => `<span class="badge rolle-${r === 'inhaber' ? 'inhaber' : 'admin'}">${r === 'inhaber' ? 'Inhaber' : 'Admin'}</span>`;
function bnStatus(b) {
  if (!b.aktiv) return '<span class="badge bn-aus">deaktiviert</span>';
  if (!b.eingerichtet) return b.einladungBis ? `<span class="badge bn-offen">eingeladen bis ${fmtDT(b.einladungBis)}</span>` : '<span class="badge bn-offen">Einladung abgelaufen</span>';
  return `<span class="badge wr-erledigt">aktiv</span>${b.einladungBis ? ` <span class="badge bn-offen">neue Einladung bis ${fmtDT(b.einladungBis)}</span>` : ''}`;
}
function renderBenutzer() {
  if (!BENUTZER) return;
  const liste = BENUTZER.benutzer;
  $('#bn-hinweis').textContent = `Die Einladung kommt per E-Mail mit einem Link, der ${BENUTZER.einladungStunden || 48} Stunden und nur einmal gilt. Darüber legt die Person ein Passwort fest oder richtet gleich einen Passkey ein.`
    + (BENUTZER.mailAktiv ? '' : ' Der E-Mail-Versand ist aus – den Link zeigt der Admin nach dem Einladen zum Weitergeben an.')
    + (BENUTZER.wartung ? ' Der Wartungsmodus ist an: Gib der Person zusätzlich das Zugangskennwort.' : '');
  $('#bn-liste').innerHTML = `<thead><tr><th>Benutzer</th><th>Rolle</th><th>Status</th><th>Anmeldung</th><th>Letzte Anmeldung</th><th></th></tr></thead><tbody>` +
    liste.map((b) => `<tr>
      <td data-l="Benutzer"><b>${esc(b.name)}</b>${b.ich ? ' <span class="muted">(du)</span>' : ''}<br><span class="muted">${esc(b.email || '– keine E-Mail –')}</span></td>
      <td data-l="Rolle">${rolleBadge(b.rolle)}</td>
      <td data-l="Status">${bnStatus(b)}</td>
      <td data-l="Anmeldung">${b.passkeys.length ? `🔑 ${b.passkeys.length} Passkey${b.passkeys.length === 1 ? '' : 's'}` : '<span class="muted">kein Passkey</span>'}${b.hatPasswort ? ' · Passwort' : ''}</td>
      <td data-l="Zuletzt">${b.lastLoginAt ? fmtDT(b.lastLoginAt) : '—'}</td>
      <td data-l=""><div class="bn-aktionen"><button class="ghost mini" data-bn-edit="${esc(b.id)}">Bearbeiten</button></div></td>
    </tr>`).join('') + '</tbody>';
}
/** Einladungslink nach dem Einladen zeigen (zum Weitergeben, falls die Mail nicht ankommt oder der Versand aus ist) */
function einladungslinkZeigen(r) {
  const box = $('#bn-link');
  const mailOk = ['gesendet', 'eingereiht', 'wartet', 'queued'].includes(r.mail?.status);
  box.hidden = false;
  box.className = `hint ${mailOk ? 'info' : ''}`;
  box.innerHTML = `<b></b><div class="bn-link"><input readonly><button class="ghost mini">Link kopieren</button></div><p class="muted" style="margin-top:6px">Der Link gilt nur einmal – gib ihn nur der eingeladenen Person.</p>`;
  box.querySelector('b').textContent = mailOk ? `Einladung an ${r.benutzer.email} ist unterwegs.` : `E-Mail nicht verschickt (${r.mail?.error || r.mail?.status || 'Versand aus'}) – gib den Link selbst weiter:`;
  box.querySelector('input').value = r.link;
  box.querySelector('button').addEventListener('click', () => copyText(r.link));
}
async function benutzerEinladen(btn) {
  const body = { name: $('#bn-name').value.trim(), email: $('#bn-email').value.trim(), rolle: $('#bn-rolle').value };
  if (body.name.length < 2) { $('#bn-name').focus(); return toast('Bitte einen Namen eingeben.', 'err'); }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) { $('#bn-email').focus(); return toast('Bitte eine gültige E-Mail-Adresse eingeben.', 'err'); }
  if (body.rolle === 'inhaber' && !confirm(`${body.name} als Inhaber einladen? Inhaber dürfen alles – auch Benutzer verwalten und Zugangsdaten ändern.`)) return;
  btn.disabled = true;
  try {
    const r = await mitBestaetigung('Eine Einladung ist ein neuer Zugang zum Admin', () => api('/api/admin/benutzer/einladen', { method: 'POST', body: JSON.stringify(body) }));
    if (!r.ok) { if (r.feld) $(`#bn-${r.feld}`)?.focus(); return toast(r.error || 'Nicht eingeladen', 'err', 6000); }
    $('#bn-name').value = ''; $('#bn-email').value = ''; $('#bn-rolle').value = 'admin';
    einladungslinkZeigen(r);
    toast(`${r.benutzer.name} eingeladen`, 'ok');
    await loadBenutzer();
  } finally { btn.disabled = false; }
}
function benutzerOeffnen(id) {
  const b = BENUTZER?.benutzer?.find((x) => x.id === id);
  if (!b) return;
  BN_CUR = id;
  $('#dlg-bn-titel').textContent = b.ich ? `${b.name} (du)` : b.name;
  $('#dlg-bn-name').value = b.name; $('#dlg-bn-email').value = b.email;
  $('#dlg-bn-rolle').value = b.rolle; $('#dlg-bn-aktiv').checked = b.aktiv;
  $('#dlg-bn-rolle').disabled = b.ich; $('#dlg-bn-aktiv').disabled = b.ich;
  $('#dlg-bn-del').hidden = b.ich;
  $('#dlg-bn-hinweis').textContent = b.ich ? 'Deine eigene Rolle und deinen Zugang änderst du nicht selbst – so sperrst du dich nicht versehentlich aus. Passkeys und Passwort: „Mein Zugang“.'
    : `Angelegt ${fmtDT(b.createdAt)} · ${b.hatPasswort ? 'mit Passwort' : 'ohne Passwort'} · ${bnStatus(b).replace(/<[^>]+>/g, '')}. „Neue Einladung“ schickt einen frischen Link (ältere gelten nicht mehr) – auch der Weg zurück, wenn Passkey und Passwort fehlen.`;
  $('#dlg-bn-pk').innerHTML = b.passkeys.length ? b.passkeys.map((x) => `<div class="pk-item"><span class="pk-name">🔑 ${esc(x.name)}</span>
      <button class="ghost mini del" data-bn-pk-widerruf="${esc(x.id)}">Widerrufen</button>
      <span class="pk-meta">angelegt ${fmtDT(x.createdAt)} · zuletzt benutzt ${datumKurz(x.lastUsedAt)}</span></div>`).join('') : '<p class="muted">Keine Passkeys.</p>';
  $('#dlg-benutzer').showModal();
}
async function benutzerAktion(pfad, body, okText) {
  // neue Einladung verlangt eine frische Sitzung (Server 403 'bestaetigen') — die übrigen Aktionen nie
  const r = await mitBestaetigung('Ein neuer Einladungslink ist ein Zugang zum Admin', () => api(pfad, { method: 'POST', body: JSON.stringify(body) }));
  if (!r.ok) { toast(r.error || 'Nicht gespeichert', 'err', 6000); return null; }
  if (okText) toast(okText, 'ok');
  await loadBenutzer();
  if (BN_CUR && BENUTZER?.benutzer?.some((x) => x.id === BN_CUR) && $('#dlg-benutzer').open) benutzerOeffnen(BN_CUR);
  return r;
}
async function benutzerSpeichern() {
  const b = BENUTZER?.benutzer?.find((x) => x.id === BN_CUR);
  if (!b) return;
  const body = { id: b.id, name: $('#dlg-bn-name').value.trim(), email: $('#dlg-bn-email').value.trim() };
  if (!b.ich) { body.rolle = $('#dlg-bn-rolle').value; body.aktiv = $('#dlg-bn-aktiv').checked; }
  if (!b.ich && b.aktiv && !body.aktiv && !confirm(`Zugang von ${b.name} deaktivieren? Alle Sitzungen enden sofort; Passkeys und Passwort bleiben gespeichert${b.einladungBis ? ', die offene Einladung verfällt' : ''}.`)) return;
  const r = await benutzerAktion('/api/admin/benutzer/aendern', body, '');
  if (r) $('#dlg-benutzer').close();
  if (r && !r.einladungVerworfen) toast('Gespeichert', 'ok');
  // Die offene Einladung ging an die bisherige Adresse und gilt nicht mehr (Server) → gleich eine neue an die neue Adresse anbieten
  if (r?.einladungVerworfen) {
    if (r.benutzer.aktiv && confirm(`Gespeichert. Die offene Einladung ging an die bisherige Adresse und gilt nicht mehr.\n\nJetzt eine neue Einladung an ${r.benutzer.email} schicken?`)) {
      const n = await benutzerAktion('/api/admin/benutzer/erneut', { id: r.benutzer.id }, 'Neue Einladung verschickt');
      if (n) einladungslinkZeigen(n);
    } else toast('Gespeichert – die offene Einladung gilt nicht mehr.', 'ok', 5000);
  }
  if (b.ich) await ichLaden().then(renderNav);
}
async function benutzerErneut() {
  const b = BENUTZER?.benutzer?.find((x) => x.id === BN_CUR);
  if (!b || !confirm(`${b.name} einen neuen Einladungslink an ${b.email} schicken? Ältere Links gelten dann nicht mehr.`)) return;
  const r = await benutzerAktion('/api/admin/benutzer/erneut', { id: b.id }, 'Neue Einladung verschickt');
  if (r) { $('#dlg-benutzer').close(); einladungslinkZeigen(r); }
}
async function benutzerLoeschen() {
  const b = BENUTZER?.benutzer?.find((x) => x.id === BN_CUR);
  if (!b || !confirm(`Zugang von ${b.name} endgültig löschen? Passkeys, Passwort und Sitzungen sind dann weg (Einträge in Bestellhistorien bleiben).`)) return;
  if (await benutzerAktion('/api/admin/benutzer/loeschen', { id: b.id }, 'Benutzer gelöscht')) $('#dlg-benutzer').close();
}
async function benutzerPasskeyWiderrufen(passkeyId) {
  const b = BENUTZER?.benutzer?.find((x) => x.id === BN_CUR);
  const pk = b?.passkeys?.find((x) => x.id === passkeyId);
  if (!pk || !confirm(`Passkey „${pk.name}“ von ${b.name} widerrufen? Damit ist keine Anmeldung mehr möglich, und ${b.ich ? 'damit geöffnete Sitzungen auf anderen Geräten' : `alle offenen Sitzungen von ${b.name}`} enden sofort.`)) return;
  const r = await benutzerAktion('/api/admin/benutzer/passkey-widerrufen', { id: b.id, passkeyId }, '');
  if (r) toast(`Passkey widerrufen${r.beendet ? ` – ${r.beendet} Sitzung${r.beendet === 1 ? '' : 'en'} beendet` : ''}`, 'ok');
}

// ---------------------------------------------------------------------------
// Einrichtung über den Einladungslink (/admin?einladung=…): Passkey anlegen und/oder Passwort festlegen → angemeldet
// ---------------------------------------------------------------------------
let EINLADUNG = null;     // Token aus dem Link (verlässt die Adresszeile sofort, siehe einrichtungStarten)
function einrichtungStarten(token) {
  EINLADUNG = token;
  history.replaceState(null, '', '/admin');   // Token nicht in Verlauf/Lesezeichen behalten
  $('#login').hidden = false; $('#app').hidden = true;
  $('#login-card').hidden = true; $('#einrichtung').hidden = false;
  oeffentlich('/api/admin/einladung', { token }).then((r) => {
    if (!r.ok) {
      $('#er-titel').textContent = 'Link nicht (mehr) gültig';
      $('#er-text').textContent = r.status === 429 ? 'Zu viele Versuche – bitte in 15 Minuten noch einmal.' : (r.error || 'Diese Einladung gilt nicht.');
      return;
    }
    ANMELDE_INFO = { passkey: r.passkey, adresse: r.adresse };
    $('#er-titel').textContent = `Willkommen, ${r.name}!`;
    const geht = passkeyGeht(ANMELDE_INFO);
    $('#er-text').textContent = `Richte deinen Zugang zum formsam-Admin ein (${r.email}, Rolle: ${r.rolle === 'inhaber' ? 'Inhaber' : 'Admin'}). `
      + (geht ? 'Am bequemsten mit einem Passkey – ein Passwort ist der Ausweg, falls der Passkey einmal fehlt.' : 'Leg dafür ein Passwort fest.');
    $('#er-pk-block').hidden = !geht;
    $('#er-pk-hint').hidden = geht;
    $('#er-pk-hint').textContent = geht ? '' : passkeyHinweis(ANMELDE_INFO, 'einrichtung');
    $('#er-pk-name').value = passkeyNameVorschlag();
    $('#er-form').hidden = false;
  });
}
function einrichtungAbbrechen(e) {
  e?.preventDefault?.();
  EINLADUNG = null;
  showLogin();
}
async function einrichtungFertig(r, wie) {
  EINLADUNG = null;
  await sitzungStarten(r.sitzung);
  show('zugang');
  toast(wie === 'passkey' ? 'Passkey angelegt – du bist angemeldet.' : 'Passwort festgelegt – du bist angemeldet.', 'ok', 5000);
  if (wie !== 'passkey' && passkeyGeht(ANMELDE_INFO)) toast('Tipp: Unter „Mein Zugang“ legst du jetzt noch einen Passkey an.', 'info', 7000);
}
async function einrichtungPasswort() {
  const err = $('#er-err'), pw = $('#er-pw').value;
  err.textContent = '';
  if (pw.trim().length < 8 || pw.trim().length > 200) { err.textContent = 'Passwort: 8 bis 200 Zeichen.'; return $('#er-pw').focus(); }
  if (pw !== $('#er-pw2').value) { err.textContent = 'Die beiden Passwörter stimmen nicht überein.'; return $('#er-pw2').focus(); }
  $('#er-pw-btn').disabled = true;
  try {
    const r = await oeffentlich('/api/admin/einladung/passwort', { token: EINLADUNG, passwort: pw });
    if (!r.ok) { err.textContent = r.error || 'Nicht gespeichert'; return; }
    $('#er-pw').value = ''; $('#er-pw2').value = '';
    await einrichtungFertig(r, 'passwort');
  } finally { $('#er-pw-btn').disabled = false; }
}
async function einrichtungPasskey() {
  const err = $('#er-err');
  err.textContent = '';
  $('#er-pk').disabled = true;
  try {
    const s = await oeffentlich('/api/admin/einladung/passkey/start', { token: EINLADUNG });
    if (!s.ok) { err.textContent = s.error || 'Passkey nicht möglich'; return; }
    let cred;
    try { cred = await navigator.credentials.create({ publicKey: erstellOptionen(s.optionen) }); } catch (e) { err.textContent = passkeyAbbruch(e); return; }
    const r = await oeffentlich('/api/admin/einladung/passkey/fertig', { token: EINLADUNG, challengeId: s.challengeId, antwort: credZuJson(cred), name: $('#er-pk-name').value.trim() });
    if (!r.ok) { err.textContent = r.error || 'Passkey nicht gespeichert'; return; }
    await einrichtungFertig(r, 'passkey');
  } finally { $('#er-pk').disabled = false; }
}

// ---------------------------------------------------------------------------
// Start, Tastatur, Routing
// ---------------------------------------------------------------------------
async function load() {
  const d = await api('/api/admin/data');   // 401 → api() wirft 'auth'
  // 503 (code 'ueberlast'): Server ausgelastet, kein falsches Passwort; sonst z. B. keine Verbindung — nicht „Falsches Passwort“
  if (!d.ok) throw new Error(d.code === 'ueberlast' ? 'ueberlast' : (d.error || 'Laden fehlgeschlagen'));
  $('#pw').value = '';   // angenommen (liegt jetzt nur im sessionStorage) — nicht im Feld stehen lassen
  DATA = d;
  GELADEN_AM = Date.now();
  sortiereBestellungen();
  DATA.statuses ||= ['neu', 'bezahlt', 'im-druck', 'gedruckt', 'versendet', 'abgeschlossen', 'storniert'];
  try { USERS = (await api('/api/admin/users')).users || []; } catch { USERS = []; }
  const ich = await api('/api/admin/ich');
  if (ich.ok) { ICH = ich.ich; ANMELDE_INFO = { passkey: ich.passkey, adresse: ich.adresse }; }
  // Passwort im Tab (vor dem Update geöffnet bzw. Kopf-Anmeldung): gegen eine Sitzung tauschen — dann liegt kein Passwort mehr im Tab
  const k = KEY();
  if (k && !k.startsWith('s.')) {
    const r = await oeffentlich('/api/admin/anmelden', { email: '', passwort: k });
    if (r.ok && r.sitzung) setKey(r.sitzung);
  }
  $('#login').hidden = true;
  $('#app').hidden = false;
  rolleAnwenden();
  renderZugang();
  renderNav();
  fillSettings();
  updateCounters();
  renderDash();
  renderOrders();
  loadImages();
  akStartTicker();
  const [pane, id] = location.hash.replace('#', '').split('/');
  show(pane || 'dash');
  if (PANE !== 'dash') loadWiderrufe();   // Übersicht lädt sie selbst (show) — sonst für Zähler und Drawer-Karte
  if (PANE !== 'dash' && PANE !== 'mail') loadMailProbleme();   // Zähler „E-Mail“ (nicht zugestellte Mails)
  if (PANE !== 'galerie') loadGalerieAdmin();   // Zähler „Galerie-Entwürfe“ (wartende)
  if (id) openOrder(id);
}
document.addEventListener('DOMContentLoaded', () => {
  $('#g-search').addEventListener('input', (e) => {
    F.q = e.target.value.trim().toLowerCase();
    if (F.q && PANE !== 'orders') show('orders');
    renderOrders();
  });
  // Klick-Delegation: Kundendaten (E-Mail, Farbschlüssel, Farbname) stehen nur in data-Attributen, nie in Inline-Handlern
  document.addEventListener('click', (e) => {
    const ux = e.target.closest?.('[data-user-export]');
    if (ux) return userExport(ux.dataset.userExport);
    const ud = e.target.closest?.('[data-user-del]');
    if (ud) return userDelete(ud.dataset.userDel);
    // Empfehlungsprogramm: „🤝 Freischalten“ / „Ändern“ in der Kunden-Liste (vor dem Zeilenklick, der sonst die Bestellungen filtert)
    const ef = e.target.closest?.('[data-empf-frei]');
    if (ef) { if (!ef.disabled && typeof empfPartnerOeffnen === 'function') empfPartnerOeffnen(ef.dataset.empfFrei); return; }
    const em = e.target.closest?.('[data-email]');
    if (em) { if (em.dataset.act === 'filter-email') closeOrder(); return filterByEmail(em.dataset.email); }
    const pq = e.target.closest?.('[data-pq]');
    if (pq) { pqColor = pq.dataset.pq; return renderPrint(); }
    const del = e.target.closest?.('[data-del-color]');
    if (del) return deleteColor(+del.dataset.delColor);
    const cp = e.target.closest?.('[data-copy]');
    if (cp) return copyText(cp.dataset.copy);
    // Hinweis „PayPal-Einzug unklar“: bei PayPal prüfen, freigeben (mit Bestätigung), abbrechen
    const pp = e.target.closest?.('[data-pp-pruefen], [data-pp-frei], [data-pp-frei-ja], [data-pp-abbrechen]');
    if (pp) {
      const d = pp.dataset;
      return paypalPruefen(d.ppPruefen || d.ppFrei || d.ppFreiJa || d.ppAbbrechen, d.ppFrei ? 'frei' : d.ppFreiJa ? 'frei-ja' : d.ppAbbrechen ? 'abbrechen' : 'pruefen');
    }
    // Pflichtangaben: „Jetzt ergänzen“ bzw. Klick auf einen fehlenden Punkt
    const pf = e.target.closest?.('[data-pf-go], [data-pf-focus]');
    if (pf) return pflichtFocus(pf.dataset.pfFocus);
    // Widerrufe: Status/Notiz, Erledigte ein-/ausklappen, aus dem Drawer zum Eintrag springen
    const wr = e.target.closest?.('[data-wr-ref]');
    if (wr) return wrSetStatus(wr.dataset.wrRef, wr.dataset.wrStatus || '');
    if (e.target.closest?.('[data-wr-toggle]')) { WR_ALL = !WR_ALL; return renderWiderrufe(); }
    const wg = e.target.closest?.('[data-wr-goto]');
    if (wg) return wrGoto(wg.dataset.wrGoto);
    // Anfragen: erledigt / wieder offen / löschen, Erledigte ein-/ausklappen
    const af = e.target.closest?.('[data-af-id]');
    if (af) return af.dataset.afDel !== undefined ? afLoeschen(af.dataset.afId) : afSetStatus(af.dataset.afId, af.dataset.afStatus);
    if (e.target.closest?.('[data-af-toggle]')) { AF_ALL = !AF_ALL; return renderAnfragen(); }
    // Mein Zugang und Benutzer (Kennungen nur in data-Attributen)
    const pu = e.target.closest?.('[data-pk-umbenennen]');
    if (pu) return passkeyUmbenennen(pu.dataset.pkUmbenennen);
    const pl = e.target.closest?.('[data-pk-loeschen]');
    if (pl) return passkeyLoeschen(pl.dataset.pkLoeschen);
    const be = e.target.closest?.('[data-bn-edit]');
    if (be) return benutzerOeffnen(be.dataset.bnEdit);
    const bw = e.target.closest?.('[data-bn-pk-widerruf]');
    if (bw) return benutzerPasskeyWiderrufen(bw.dataset.bnPkWiderruf);
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    if (e.key === '/' && !typing && !$('#app').hidden) { e.preventDefault(); $('#g-search').focus(); $('#g-search').select(); }
    if (e.key === 'Escape' && CUR && !document.querySelector('dialog[open]')) closeOrder();
    // Notiz zu einem Widerruf: Enter speichert
    if (e.key === 'Enter' && e.target.dataset?.wrNotiz) { e.preventDefault(); wrSetStatus(e.target.dataset.wrNotiz, ''); }
  });
  // Ungespeicherte Änderungen in Einstellungs-Bereichen erkennen
  for (const ev of ['input', 'change']) {
    document.addEventListener(ev, (e) => {
      if (e.target.closest?.('.pane[data-settings]') && !e.target.closest('#m-testto')) setDirty(true);
      // Anderer Hoster eingetragen → die AV-Bestätigung galt dem alten: Häkchen zurücksetzen (bewusst neu setzen)
      if (ev === 'input' && e.target.id === 'lg-hoster' && $('#lg-av').checked && e.target.value.trim() !== String(DATA?.settings?.legal?.hoster || '').trim()) $('#lg-av').checked = false;
      if (e.target.closest?.('#pane-company') && DATA) renderPflicht();   // Pflichtangaben-Hinweis live
    });
  }
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('hashchange', () => {
    const [pane, id] = location.hash.replace('#', '').split('/');
    if (!DATA) return;
    if (pane && pane !== PANE) show(pane);
    if (id && id !== CUR) openOrder(id); else if (!id && CUR) closeOrder();
  });
  // Zurück im Tab (Handy entsperrt, anderer Tab war vorn): nach einer Minute selbst nachladen — ungespeicherte Eingaben bleiben
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !DATA || $('#app').hidden || Date.now() - GELADEN_AM < 60e3) return;
    aktualisieren().catch(() => { /* 401 → Anmeldung (api); keine Verbindung → beim nächsten Mal */ });
  });
  // Einladungslink (/admin?einladung=…): Einrichtung statt Anmeldung
  const einladung = new URLSearchParams(location.search).get('einladung');
  if (einladung) return einrichtungStarten(einladung);
  load().catch((e) => showLogin(e?.message));
});

// ---------------------------------------------------------------------------
// Lampenschirme – Verkaufspreise (Preise & Gutscheine, settings.pricing.lampe)
//   Felder #lp-<Schlüssel> je Eintrag in LAMPEN_PREIS_FELDER (grund, je100g, relief, durchbrochen, mindest). Rechnung und Prüfung:
//   window.lampenProdukt = public/js/lampen-produkt.js (dieselbe Datei wie Shop und Server). Tabelle #lp-vorschau mit den Ideen von /lampen
//   (INSPIRATIONEN aus lampen-geometrie.js, erst beim Öffnen des Bereichs geladen); für den Inhaber dazu, was nach den Kostensätzen aus
//   📈 Financial Deep Dive etwa übrig bleibt (#lp-beispiel zerlegt einen Schirm). Gespeichert wird mit den übrigen Preisen (patch.pricing.lampe).
// ---------------------------------------------------------------------------
let LP_IDEEN = null, LP_LAEDT = false, LP_FEHLER = '', LP_VERDRAHTET = false;
let LP_SAETZE = null;   // { wer, saetze } Kostensätze (nur Inhaber) — ist der Deep Dive offen, gelten die dort geladenen
const lampenFelder = () => Object.keys(window.lampenProdukt?.LAMPEN_PREIS_FELDER || {});
function lampenPreisFuellen() {
  if (!$('#lp-karte')) return;
  const p = DATA?.settings?.pricing?.lampe || {};
  for (const k of lampenFelder()) $(`#lp-${k}`).value = Number.isFinite(p[k]) ? String(p[k]) : '';
  if (!LP_VERDRAHTET) { LP_VERDRAHTET = true; $('#lp-karte').addEventListener('input', lampenPreisVorschau); }
  lampenPreisVorschau();
  if (PANE === 'pricing') lampenVorschauLaden();
}
/** Werte aus dem Formular — ein leeres Feld wird NaN (die Prüfung meldet es, statt still 0 zu nehmen) */
function lampenPreisForm() {
  const zahl = (k) => { const v = String($(`#lp-${k}`).value ?? '').trim().replace(',', '.'); return v === '' ? NaN : Number(v); };
  return Object.fromEntries(lampenFelder().map((k) => [k, zahl(k)]));
}
/** → { fehler, feld } oder null */
function lampenPreisFehler() {
  if (!$('#lp-karte') || !window.lampenProdukt) return null;   // ohne Modul geht {} mit — der Server behält dann seine Werte
  const r = window.lampenProdukt.lampenPreisPruefen(lampenPreisForm());
  return r.fehler ? r : null;
}
/** Ideen und (nur Inhaber) Kostensätze einmal nachladen, dann neu zeichnen */
async function lampenVorschauLaden() {
  if (!$('#lp-karte')) return;
  const wer = typeof finWer === 'function' && istInhaber() ? finWer() : '';
  if (LP_LAEDT) return;
  LP_LAEDT = true;
  try {
    if (!LP_IDEEN) {
      try { LP_IDEEN = (await import('/lampen/js/lampen-geometrie.js')).INSPIRATIONEN; LP_FEHLER = ''; } catch { LP_FEHLER = 'Ideen nicht geladen – bitte die Seite neu laden.'; }
    }
    if (wer && !lampenSaetze()) {
      const r = await api('/api/admin/finanzen?zeitraum=heute').catch(() => null);   // ohne Kostensätze bleibt die Preistabelle
      if (r?.ok && r.einstellungen && wer === finWer()) LP_SAETZE = { wer, saetze: r.einstellungen };
    }
  } finally { LP_LAEDT = false; }
  lampenPreisVorschau();
}
function lampenSaetze() {
  if (typeof finWer !== 'function' || !istInhaber()) return null;
  if (typeof FIN !== 'undefined' && FIN?.einstellungen && FIN_FUER === finWer()) return FIN.einstellungen;
  return LP_SAETZE?.wer === finWer() ? LP_SAETZE.saetze : null;
}
/** Kostensätze des Inhabers vergessen (finanzen.js finVergessen: abgemeldet, anderer Benutzer im selben Tab) */
function lampenSaetzeVergessen() { LP_SAETZE = null; if (DATA && $('#lp-karte')) lampenPreisVorschau(); }
/**
 * Was von einem einzeln bestellten Schirm nach den Kostensätzen etwa bleibt (Zahlung mit PayPal) — dieselben Posten wie die P&L
 * (lib/finanzen.js bestellungZeilen), ohne Fixkosten, Provision und Rabatte: { umsatz, posten: [[Name, €]], bleibt }
 */
function lampenRechnung(cfg, preis, k) {
  const e = window.druckSchaetzung({ product: 'lampe', config: cfg, qty: 1 }), s = DATA.settings;
  const sh = s.pricing.shipping || {}, versandErloes = preis >= Number(sh.freeFrom) ? 0 : euro(sh.flat);
  const brutto = preis + versandErloes, ku = s.company?.kleinunternehmer !== false;
  const umsatz = ku ? brutto : brutto / 1.19;
  const posten = [['Filament', (e.grams * k.filamentKg) / 1000], ['Druck (Strom + Verschleiß)', (e.minutes * k.druckStunde) / 60], ['Arbeit', k.arbeitStueck],
    ['Verpackung', k.verpackung], ['Versand', k.versand], ['PayPal-Gebühr', (brutto * k.paypalProzent) / 100 + k.paypalFix]].map(([n, v]) => [n, Number(v) || 0]);
  return { umsatz, ku, versandErloes, minuten: e.minutes, gramm: e.grams, posten, bleibt: umsatz - posten.reduce((a, [, v]) => a + v, 0) };
}
/** Preistabelle der Ideen — rechnet mit den Feldern, wie sie gerade dastehen (auch ungespeichert) */
function lampenPreisVorschau() {
  const tb = $('#lp-vorschau tbody'), hinweis = $('#lp-hinweis'), beispiel = $('#lp-beispiel');
  if (!tb) return;
  const L = window.lampenProdukt, k = lampenSaetze();
  $('#lp-vorschau').classList.toggle('ohne-kosten', !k);
  beispiel.hidden = true;
  if (!L || !LP_IDEEN) { tb.innerHTML = `<tr><td colspan="5" class="muted">${esc(LP_FEHLER || 'Lade die Ideen …')}</td></tr>`; hinweis.textContent = ''; return; }
  const geprueft = L.lampenPreisPruefen(lampenPreisForm()), werte = geprueft.werte || null;
  const farbe = (c) => euro(colorOf(c.farbe)?.aufpreis);
  const zeilen = LP_IDEEN.map((i) => { const preis = werte ? L.lampenPreis(i.cfg, werte) : null; return { i, preis, r: preis !== null && k ? lampenRechnung(i.cfg, preis, k) : null }; });
  tb.innerHTML = zeilen.map(({ i, preis, r }) => `<tr><td>${esc(i.name)}<br><small class="muted">${esc(L.lampenMasse(i.cfg))}${farbe(i.cfg) > 0 ? ` · Farbe + ${money(farbe(i.cfg))}` : ''}</small></td>
    <td>${esc(L.LAMPEN_OBERFLAECHEN[i.cfg.oberflaeche]?.name || '–')}</td><td class="num">≈ ${Math.round(L.lampenGewicht(i.cfg))} g</td><td class="num"><b>${preis === null ? '–' : money(preis)}</b></td><td class="num lp-kosten">${r ? `≈ ${money(r.bleibt)}` : '–'}</td></tr>`).join('');
  const klein = werte ? Math.min(...L.lampenKleinste().map((c) => L.lampenPreis(c, werte))) : 0;
  hinweis.textContent = geprueft.fehler ? `Eingabe prüfen: ${geprueft.fehler}.` : `Günstigster Schirm: ${money(klein)}. Preise ohne Farbaufpreis.`;
  const b = zeilen[0];
  if (!b?.r) return;
  beispiel.hidden = false;
  beispiel.innerHTML = `<b>Rechenbeispiel „${esc(b.i.name)}“ (Schätzung):</b> einzeln bestellt, mit PayPal bezahlt. ${money(b.preis)}${b.r.versandErloes ? ` + ${money(b.r.versandErloes)} Versand` : ' (versandfrei)'}${b.r.ku ? '' : ` = ${money(b.r.umsatz)} netto`}`
    + b.r.posten.filter(([, v]) => v > 0).map(([n, v]) => ` − ${money(v)} ${esc(n)}`).join('')
    + ` ≈ <b>${money(b.r.bleibt)}</b> vor Fixkosten und Steuern. Gerechnet mit ≈ ${Math.round(b.r.gramm)} g und ≈ ${fmtDur(b.r.minuten)} Druckzeit (Näherung, kein Slicer-Wert) und deinen Kostensätzen aus <button type="button" class="link" onclick="show('finanzen')">📈 Financial Deep Dive</button>${k.gespeichertAt ? '' : ' – dort stehen noch Standardwerte'}.`;
}
/** Anfragen-Liste: Eintrag wie afItemHTML; ältere Anfragen von /lampen (bis Ende 2026) tragen die damalige unverbindliche Preisschätzung
 *  (lampenSchaetzung { von, bis, text }) — sie steht über den Knöpfen */
function afItemMitLampen(a) {
  const html = afItemHTML(a), t = String(a?.lampenSchaetzung?.text || '').trim();
  if (!t) return html;
  return html.replace('<div class="wr-foot">', `<div class="muted" style="margin:6px 0 0">Preisschätzung im Konfigurator: <b>${esc(t)}</b></div>\n      <div class="wr-foot">`);
}
